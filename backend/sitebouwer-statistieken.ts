// SITEBOUWER-009 (Блок 6, SB-VNEXT-40) — приватна аналітика без cookie (щоденний ротаційний HMAC-хеш,
// без ПДн і без Set-Cookie) та центр конфіденційності DSAR (експорт JSON/CSV і стирання даних).
// Без прямого імпорту `vlaggen` — `vlagAan` / `vlagPubliekAan` передаються через `deps`.
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { alsGebruiker } from './ai-toestemmingen';
import { gegevensRuimteVeilig } from './ruimte-scheiding';
import { SiteBouwerFout } from './sitebouwer-opslag';
import { error, json } from '../server/platform';
import { auditToevoegen } from '../server/platform/audit';
import { rateLimit } from '../server/platform/beveiliging';
import { getPool } from '../server/platform/pg';
import type { Lade } from '../shared/ruimte-scheiding';
import { knipVeilig } from '../shared/tekst-veilig';

export type ViewportBucket = 'desktop' | 'tablet' | 'mobile';
export type DsarSoort = 'export_json' | 'export_csv' | 'wissen';

export interface StatistiekGebeurtenisInvoer {
  siteId?: string;
  siteSlug?: string;
  pad?: string;
  gebeurtenis?: string;
  viewportBucket?: string;
  viewportBreedte?: number;
  referrer?: string;
  taal?: string;
  bezoekerSleutel?: string;
}

export interface StatistiekOverzicht {
  dagen: number;
  totaalWeergaven: number;
  uniekeBezoekers: number;
  perDag: Array<{ dag: string; weergaven: number; bezoekers: number }>;
  topPaginas: Array<{ pad: string; weergaven: number }>;
  viewports: Record<ViewportBucket, number>;
  referrers: Array<{ domein: string; aantal: number }>;
  gebeurtenissen: Array<{ gebeurtenis: string; aantal: number }>;
}

export interface PrivacyVerzoekItem {
  id: string;
  siteId: string;
  soort: DsarSoort;
  onderwerpHash: string;
  status: 'open' | 'bezig' | 'voltooid' | 'geweigerd';
  samenvatting: Record<string, unknown>;
  aangemaaktOp: string;
  afgehandeldOp: string | null;
}

export interface DsarUitvoerResultaat {
  verzoek: PrivacyVerzoekItem;
  formaat?: 'json' | 'csv';
  bestandsnaam?: string;
  mime?: string;
  inhoud?: string;
  gegevens?: Record<string, unknown>;
  gewistAantal?: number;
}

export interface SiteBouwerStatistiekenOpslag {
  registreerPubliekeGebeurtenis(invoer: {
    siteId: string;
    userId: string;
    ruimte: Lade['ruimte'];
    dag: string;
    pad: string;
    gebeurtenis: string;
    bezoekerHash: string;
    viewportBucket: ViewportBucket;
    referrerDomein: string;
    taal: string;
  }): Promise<void>;
  haalOverzicht(lade: Lade, siteId: string, dagen?: number): Promise<StatistiekOverzicht>;
  lijstPrivacyVerzoeken(lade: Lade, siteId: string): Promise<{ verzoeken: PrivacyVerzoekItem[]; statistiekenRijen: number; inzendingenAantal: number }>;
  voerDsarUit(
    lade: Lade,
    invoer: { siteId: string; soort: DsarSoort; onderwerpEmail?: string; onderwerpHash?: string; wisStatistieken?: boolean },
  ): Promise<DsarUitvoerResultaat>;
  vindPubliekeSiteOpSlugOfId?(invoer: { siteId?: string; siteSlug?: string }): Promise<{ siteId: string; userId: string; ruimte: Lade['ruimte'] } | null>;
}

const PROCESS_GEHEIM = process.env.SITEBOUWER_ANALYTICS_SECRET || randomBytes(32).toString('hex');
const dagSleutelCache = new Map<string, string>();

/** Ротаційний щоденний HMAC-хеш відвідувача: не зберігає IP/PII і не дозволяє трекінг між днями. */
export function berekenDagBezoekerHash(siteId: string, ip: string, userAgent: string, dag = new Date().toISOString().slice(0, 10)): string {
  let dagSalt = dagSleutelCache.get(dag);
  if (!dagSalt) {
    dagSalt = createHmac('sha256', PROCESS_GEHEIM).update(`dag:${dag}`).digest('hex');
    dagSleutelCache.set(dag, dagSalt);
    if (dagSleutelCache.size > 7) {
      const oudste = dagSleutelCache.keys().next().value;
      if (oudste) dagSleutelCache.delete(oudste);
    }
  }
  return createHmac('sha256', dagSalt)
    .update(`${siteId}|${ip}|${userAgent.slice(0, 180)}`)
    .digest('hex')
    .slice(0, 24);
}

export function normaliseerViewportBucket(rawBucket?: unknown, breedte?: unknown): ViewportBucket {
  const b = String(rawBucket || '').toLowerCase();
  if (b === 'mobile' || b === 'telefoon') return 'mobile';
  if (b === 'tablet') return 'tablet';
  if (b === 'desktop' || b === 'computer') return 'desktop';
  const w = Number(breedte);
  if (Number.isFinite(w) && w > 0) {
    if (w < 640) return 'mobile';
    if (w < 1024) return 'tablet';
  }
  return 'desktop';
}

export function extraheerReferrerDomein(raw: unknown): string {
  const s = String(raw ?? '').trim();
  if (!s) return '';
  try {
    const u = new URL(s);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    return u.hostname.toLowerCase().slice(0, 120);
  } catch {
    return '';
  }
}

export function schoneStatPad(raw: unknown): string {
  const s = String(raw ?? '/').split('?')[0].split('#')[0].trim();
  if (!s.startsWith('/')) return '/';
  return s.replace(/\/{2,}/g, '/').slice(0, 200) || '/';
}

const CSV_GEVAAR_RE = /^[=+\-@\t\r]/;

export function csvCelVeilig(waarde: unknown): string {
  const tekst = String(waarde ?? '').replace(/\r?\n/g, ' ');
  const beveiligd = CSV_GEVAAR_RE.test(tekst) ? `'${tekst}` : tekst;
  return `"${beveiligd.replace(/"/g, '""')}"`;
}

function maakCsvVanRijen(kolommen: string[], rijen: Array<Record<string, unknown>>): string {
  const kop = kolommen.map((k) => csvCelVeilig(k)).join(',');
  const regels = rijen.map((r) => kolommen.map((k) => csvCelVeilig(r[k] ?? '')).join(','));
  return [kop, ...regels].join('\n');
}

export function berekenOnderwerpHash(email: string): string {
  const norm = String(email || '').trim().toLowerCase();
  if (!norm) return '';
  return createHmac('sha256', PROCESS_GEHEIM).update(`dsar:${norm}`).digest('hex').slice(0, 24);
}

/** Сховище статистики та DSAR у пам’яті (для тестів та автономного прев’ю). */
export function geheugenSiteBouwerStatistiekenOpslag(
  siteResolver?: (invoer: { siteId?: string; siteSlug?: string }) => Promise<{ siteId: string; userId: string; ruimte: Lade['ruimte'] } | null>,
): SiteBouwerStatistiekenOpslag {
  type StatRij = {
    eigenaarKey: string;
    siteId: string;
    dag: string;
    pad: string;
    gebeurtenis: string;
    bezoekerHash: string;
    viewportBucket: ViewportBucket;
    referrerDomein: string;
    taal: string;
    aantal: number;
  };
  type VerzoekRij = PrivacyVerzoekItem & { eigenaarKey: string };

  const stats: StatRij[] = [];
  const verzoeken: VerzoekRij[] = [];
  const sleutel = (l: Lade) => `${l.userId}::${l.ruimte}`;

  return {
    async vindPubliekeSiteOpSlugOfId(invoer) {
      if (siteResolver) return siteResolver(invoer);
      return null;
    },

    async registreerPubliekeGebeurtenis(invoer) {
      const k = `${invoer.userId}::${invoer.ruimte}`;
      const bestaand = stats.find(
        (r) => r.eigenaarKey === k
          && r.siteId === invoer.siteId
          && r.dag === invoer.dag
          && r.pad === invoer.pad
          && r.gebeurtenis === invoer.gebeurtenis
          && r.bezoekerHash === invoer.bezoekerHash
          && r.viewportBucket === invoer.viewportBucket,
      );
      if (bestaand) {
        bestaand.aantal += 1;
      } else {
        stats.push({
          eigenaarKey: k,
          siteId: invoer.siteId,
          dag: invoer.dag,
          pad: invoer.pad,
          gebeurtenis: invoer.gebeurtenis,
          bezoekerHash: invoer.bezoekerHash,
          viewportBucket: invoer.viewportBucket,
          referrerDomein: invoer.referrerDomein,
          taal: invoer.taal,
          aantal: 1,
        });
      }
    },

    async haalOverzicht(lade, siteId, dagen = 30) {
      const k = sleutel(lade);
      const d = Math.min(365, Math.max(1, Math.round(dagen)));
      const vanaf = new Date(Date.now() - (d - 1) * 86_400_000).toISOString().slice(0, 10);
      const rijen = stats.filter((r) => r.eigenaarKey === k && r.siteId === siteId && r.dag >= vanaf);

      const dagMap = new Map<string, { weergaven: number; hashes: Set<string> }>();
      const padMap = new Map<string, number>();
      const refMap = new Map<string, number>();
      const gebMap = new Map<string, number>();
      const uniek = new Set<string>();
      const viewports: Record<ViewportBucket, number> = { desktop: 0, tablet: 0, mobile: 0 };
      let totaalWeergaven = 0;

      for (const r of rijen) {
        totaalWeergaven += r.aantal;
        if (r.bezoekerHash) uniek.add(`${r.dag}:${r.bezoekerHash}`);
        viewports[r.viewportBucket] += r.aantal;

        const dEntry = dagMap.get(r.dag) ?? { weergaven: 0, hashes: new Set<string>() };
        dEntry.weergaven += r.aantal;
        if (r.bezoekerHash) dEntry.hashes.add(r.bezoekerHash);
        dagMap.set(r.dag, dEntry);

        padMap.set(r.pad, (padMap.get(r.pad) ?? 0) + r.aantal);
        if (r.referrerDomein) refMap.set(r.referrerDomein, (refMap.get(r.referrerDomein) ?? 0) + r.aantal);
        gebMap.set(r.gebeurtenis, (gebMap.get(r.gebeurtenis) ?? 0) + r.aantal);
      }

      return {
        dagen: d,
        totaalWeergaven,
        uniekeBezoekers: uniek.size,
        perDag: [...dagMap.entries()]
          .sort((a, b) => a[0].localeCompare(b[0]))
          .map(([dag, v]) => ({ dag, weergaven: v.weergaven, bezoekers: v.hashes.size })),
        topPaginas: [...padMap.entries()]
          .sort((a, b) => b[1] - a[1])
          .slice(0, 20)
          .map(([pad, weergaven]) => ({ pad, weergaven })),
        viewports,
        referrers: [...refMap.entries()]
          .sort((a, b) => b[1] - a[1])
          .slice(0, 15)
          .map(([domein, aantal]) => ({ domein, aantal })),
        gebeurtenissen: [...gebMap.entries()]
          .sort((a, b) => b[1] - a[1])
          .map(([gebeurtenis, aantal]) => ({ gebeurtenis, aantal })),
      };
    },

    async lijstPrivacyVerzoeken(lade, siteId) {
      const k = sleutel(lade);
      return {
        verzoeken: verzoeken
          .filter((v) => v.eigenaarKey === k && v.siteId === siteId)
          .sort((a, b) => b.aangemaaktOp.localeCompare(a.aangemaaktOp))
          .map(({ eigenaarKey: _e, ...rest }) => ({ ...rest })),
        statistiekenRijen: stats.filter((s) => s.eigenaarKey === k && s.siteId === siteId).length,
        inzendingenAantal: 0,
      };
    },

    async voerDsarUit(lade, invoer) {
      const k = sleutel(lade);
      const onderwerpHash = invoer.onderwerpEmail
        ? berekenOnderwerpHash(invoer.onderwerpEmail)
        : String(invoer.onderwerpHash || '').slice(0, 64);
      const nu = new Date().toISOString();
      const siteStats = stats.filter((s) => s.eigenaarKey === k && s.siteId === invoer.siteId);

      if (invoer.soort === 'wissen') {
        let gewistAantal = 0;
        if (invoer.wisStatistieken !== false) {
          for (let i = stats.length - 1; i >= 0; i -= 1) {
            if (stats[i].eigenaarKey === k && stats[i].siteId === invoer.siteId) {
              stats.splice(i, 1);
              gewistAantal += 1;
            }
          }
        }
        const verzoek: VerzoekRij = {
          eigenaarKey: k,
          id: randomUUID(),
          siteId: invoer.siteId,
          soort: 'wissen',
          onderwerpHash,
          status: 'voltooid',
          samenvatting: { gewistAantal },
          aangemaaktOp: nu,
          afgehandeldOp: nu,
        };
        verzoeken.push(verzoek);
        const { eigenaarKey: _e, ...pub } = verzoek;
        return { verzoek: pub, gewistAantal };
      }

      const overzicht = await this.haalOverzicht(lade, invoer.siteId, 90);
      const payload = {
        siteId: invoer.siteId,
        gemaaktOp: nu,
        onderwerpHash,
        statistieken: overzicht,
        rijen: siteStats.map(({ eigenaarKey: _e, bezoekerHash: _h, ...pub }) => pub),
      };

      const verzoek: VerzoekRij = {
        eigenaarKey: k,
        id: randomUUID(),
        siteId: invoer.siteId,
        soort: invoer.soort,
        onderwerpHash,
        status: 'voltooid',
        samenvatting: { rijenAantal: siteStats.length },
        aangemaaktOp: nu,
        afgehandeldOp: nu,
      };
      verzoeken.push(verzoek);
      const { eigenaarKey: _e, ...pub } = verzoek;

      if (invoer.soort === 'export_csv') {
        const csv = maakCsvVanRijen(
          ['dag', 'pad', 'gebeurtenis', 'viewportBucket', 'referrerDomein', 'taal', 'aantal'],
          payload.rijen as unknown as Array<Record<string, unknown>>,
        );
        return {
          verzoek: pub,
          formaat: 'csv',
          bestandsnaam: `sitebouwer-dsar-${invoer.siteId.slice(0, 8)}.csv`,
          mime: 'text/csv; charset=utf-8',
          inhoud: csv,
        };
      }

      return {
        verzoek: pub,
        formaat: 'json',
        bestandsnaam: `sitebouwer-dsar-${invoer.siteId.slice(0, 8)}.json`,
        mime: 'application/json; charset=utf-8',
        inhoud: JSON.stringify(payload, null, 2),
        gegevens: payload,
      };
    },
  };
}

type Q = (sql: string, params?: unknown[]) => Promise<{ rows: any[]; rowCount: number | null }>; // eslint-disable-line @typescript-eslint/no-explicit-any

const metLade = <T>(lade: Lade, fn: (q: Q) => Promise<T>): Promise<T> =>
  alsGebruiker(lade.userId, async (q) => {
    await q(`SELECT set_config('app.ruimte', $1, true)`, [lade.ruimte]);
    return fn(q);
  });

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const mapPrivacyRij = (r: Record<string, unknown>): PrivacyVerzoekItem => ({
  id: String(r.id),
  siteId: String(r.site_id),
  soort: String(r.soort) as DsarSoort,
  onderwerpHash: String(r.onderwerp_hash || ''),
  status: String(r.status || 'voltooid') as PrivacyVerzoekItem['status'],
  samenvatting: (r.samenvatting_json && typeof r.samenvatting_json === 'object' ? r.samenvatting_json : {}) as Record<string, unknown>,
  aangemaaktOp: new Date(String(r.aangemaakt_op)).toISOString(),
  afgehandeldOp: r.afgehandeld_op ? new Date(String(r.afgehandeld_op)).toISOString() : null,
});

export const pgSiteBouwerStatistiekenOpslag: SiteBouwerStatistiekenOpslag = {
  async vindPubliekeSiteOpSlugOfId(invoer) {
    const sys = getPool('systeem');
    if (invoer.siteId && UUID_RE.test(invoer.siteId)) {
      const r = (await sys.query(
        `SELECT id, user_id, ruimte FROM app.sitebouwer_sites WHERE id = $1 AND status = 'gepubliceerd' LIMIT 1`,
        [invoer.siteId],
      )).rows[0];
      if (r) return { siteId: String(r.id), userId: String(r.user_id), ruimte: r.ruimte === 'technisch' ? 'technisch' : 'prive' };
    }
    if (invoer.siteSlug) {
      const slug = knipVeilig(invoer.siteSlug, 80).toLowerCase();
      const r = (await sys.query(
        `SELECT id, user_id, ruimte FROM app.sitebouwer_sites WHERE slug = $1 AND status = 'gepubliceerd' LIMIT 1`,
        [slug],
      )).rows[0];
      if (r) return { siteId: String(r.id), userId: String(r.user_id), ruimte: r.ruimte === 'technisch' ? 'technisch' : 'prive' };
    }
    return null;
  },

  async registreerPubliekeGebeurtenis(invoer) {
    if (!UUID_RE.test(invoer.siteId)) return;
    const sys = getPool('systeem');
    await sys.query(
      `INSERT INTO app.sitebouwer_statistieken
         (user_id, ruimte, site_id, dag, pad, gebeurtenis, bezoeker_hash, viewport_bucket, referrer_domein, taal, aantal)
       VALUES ($1, $2, $3, $4::date, $5, $6, $7, $8, $9, $10, 1)`,
      [
        invoer.userId,
        invoer.ruimte,
        invoer.siteId,
        invoer.dag,
        invoer.pad,
        invoer.gebeurtenis,
        invoer.bezoekerHash,
        invoer.viewportBucket,
        invoer.referrerDomein,
        invoer.taal,
      ],
    );
  },

  async haalOverzicht(lade, siteId, dagen = 30) {
    const d = Math.min(365, Math.max(1, Math.round(dagen)));
    if (!UUID_RE.test(siteId)) {
      return {
        dagen: d,
        totaalWeergaven: 0,
        uniekeBezoekers: 0,
        perDag: [],
        topPaginas: [],
        viewports: { desktop: 0, tablet: 0, mobile: 0 },
        referrers: [],
        gebeurtenissen: [],
      };
    }
    return metLade(lade, async (q) => {
      const { rows } = await q(
        `SELECT dag::text AS dag, pad, gebeurtenis, bezoeker_hash, viewport_bucket, referrer_domein, aantal
         FROM app.sitebouwer_statistieken
         WHERE user_id = $1 AND ruimte = $2 AND site_id = $3
           AND dag >= (CURRENT_DATE - ($4::int - 1))
         ORDER BY dag ASC
         LIMIT 10000`,
        [lade.userId, lade.ruimte, siteId, d],
      );
      const dagMap = new Map<string, { weergaven: number; hashes: Set<string> }>();
      const padMap = new Map<string, number>();
      const refMap = new Map<string, number>();
      const gebMap = new Map<string, number>();
      const uniek = new Set<string>();
      const viewports: Record<ViewportBucket, number> = { desktop: 0, tablet: 0, mobile: 0 };
      let totaalWeergaven = 0;

      for (const r of rows) {
        const cnt = Number(r.aantal || 1);
        const dag = String(r.dag || '').slice(0, 10);
        const bh = String(r.bezoeker_hash || '');
        const vb = (['desktop', 'tablet', 'mobile'].includes(String(r.viewport_bucket)) ? String(r.viewport_bucket) : 'desktop') as ViewportBucket;
        totaalWeergaven += cnt;
        if (bh) uniek.add(`${dag}:${bh}`);
        viewports[vb] += cnt;

        const dEntry = dagMap.get(dag) ?? { weergaven: 0, hashes: new Set<string>() };
        dEntry.weergaven += cnt;
        if (bh) dEntry.hashes.add(bh);
        dagMap.set(dag, dEntry);

        const pad = String(r.pad || '/');
        padMap.set(pad, (padMap.get(pad) ?? 0) + cnt);
        const ref = String(r.referrer_domein || '');
        if (ref) refMap.set(ref, (refMap.get(ref) ?? 0) + cnt);
        const geb = String(r.gebeurtenis || 'pagina_weergave');
        gebMap.set(geb, (gebMap.get(geb) ?? 0) + cnt);
      }

      return {
        dagen: d,
        totaalWeergaven,
        uniekeBezoekers: uniek.size,
        perDag: [...dagMap.entries()].map(([dag, v]) => ({ dag, weergaven: v.weergaven, bezoekers: v.hashes.size })),
        topPaginas: [...padMap.entries()].sort((a, b) => b[1] - a[1]).slice(0, 20).map(([pad, weergaven]) => ({ pad, weergaven })),
        viewports,
        referrers: [...refMap.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15).map(([domein, aantal]) => ({ domein, aantal })),
        gebeurtenissen: [...gebMap.entries()].sort((a, b) => b[1] - a[1]).map(([gebeurtenis, aantal]) => ({ gebeurtenis, aantal })),
      };
    });
  },

  async lijstPrivacyVerzoeken(lade, siteId) {
    if (!UUID_RE.test(siteId)) return { verzoeken: [], statistiekenRijen: 0, inzendingenAantal: 0 };
    return metLade(lade, async (q) => {
      const [verzoekenRes, statCntRes, inzCntRes] = await Promise.all([
        q(
          `SELECT id, site_id, soort, onderwerp_hash, status, samenvatting_json, aangemaakt_op, afgehandeld_op
           FROM app.sitebouwer_privacy_verzoeken
           WHERE user_id = $1 AND ruimte = $2 AND site_id = $3
           ORDER BY aangemaakt_op DESC LIMIT 50`,
          [lade.userId, lade.ruimte, siteId],
        ),
        q(
          `SELECT COUNT(*)::int AS cnt FROM app.sitebouwer_statistieken WHERE user_id = $1 AND ruimte = $2 AND site_id = $3`,
          [lade.userId, lade.ruimte, siteId],
        ),
        q(
          `SELECT COUNT(*)::int AS cnt FROM app.sitebouwer_inzendingen WHERE user_id = $1 AND ruimte = $2 AND site_id = $3`,
          [lade.userId, lade.ruimte, siteId],
        ),
      ]);
      return {
        verzoeken: verzoekenRes.rows.map(mapPrivacyRij),
        statistiekenRijen: Number(statCntRes.rows[0]?.cnt || 0),
        inzendingenAantal: Number(inzCntRes.rows[0]?.cnt || 0),
      };
    });
  },

  async voerDsarUit(lade, invoer) {
    if (!UUID_RE.test(invoer.siteId)) throw new SiteBouwerFout('SITE_NIET_GEVONDEN', 404);
    const emailNorm = String(invoer.onderwerpEmail || '').trim().toLowerCase();
    const onderwerpHash = emailNorm
      ? berekenOnderwerpHash(emailNorm)
      : String(invoer.onderwerpHash || '').slice(0, 64);

    if (invoer.soort === 'wissen') {
      return metLade(lade, async (q) => {
        let gewistAantal = 0;
        if (emailNorm) {
          const delInz = await q(
            `DELETE FROM app.sitebouwer_inzendingen
             WHERE user_id = $1 AND ruimte = $2 AND site_id = $3
               AND lower(COALESCE(contact_json->>'email', '')) = $4`,
            [lade.userId, lade.ruimte, invoer.siteId, emailNorm],
          );
          gewistAantal += delInz.rowCount ?? 0;
        }
        if (invoer.wisStatistieken === true || !emailNorm) {
          const delStat = await q(
            `DELETE FROM app.sitebouwer_statistieken
             WHERE user_id = $1 AND ruimte = $2 AND site_id = $3`,
            [lade.userId, lade.ruimte, invoer.siteId],
          );
          gewistAantal += delStat.rowCount ?? 0;
        }
        const ins = (await q(
          `INSERT INTO app.sitebouwer_privacy_verzoeken (user_id, ruimte, site_id, soort, onderwerp_hash, status, samenvatting_json, afgehandeld_op)
           VALUES ($1, $2, $3, 'wissen', $4, 'voltooid', $5::jsonb, now())
           RETURNING id, site_id, soort, onderwerp_hash, status, samenvatting_json, aangemaakt_op, afgehandeld_op`,
          [lade.userId, lade.ruimte, invoer.siteId, onderwerpHash, JSON.stringify({ gewistAantal })],
        )).rows[0];
        return { verzoek: mapPrivacyRij(ins), gewistAantal };
      });
    }

    const overzicht = await this.haalOverzicht(lade, invoer.siteId, 90);
    return metLade(lade, async (q) => {
      const inzParams: unknown[] = [lade.userId, lade.ruimte, invoer.siteId];
      const emailClause = emailNorm ? `AND lower(COALESCE(contact_json->>'email', '')) = $4` : '';
      if (emailNorm) inzParams.push(emailNorm);
      const inzRes = await q(
        `SELECT id, formulier_id, status, waarden_json, contact_json, bron_pad, aangemaakt_op
         FROM app.sitebouwer_inzendingen
         WHERE user_id = $1 AND ruimte = $2 AND site_id = $3 ${emailClause}
         ORDER BY aangemaakt_op DESC LIMIT 500`,
        inzParams,
      );
      const inzendingen = inzRes.rows.map((r) => ({
        id: String(r.id),
        formulierId: String(r.formulier_id),
        status: String(r.status),
        waarden: r.waarden_json,
        contact: r.contact_json,
        bronPad: String(r.bron_pad || '/'),
        aangemaaktOp: new Date(String(r.aangemaakt_op)).toISOString(),
      }));
      const nu = new Date().toISOString();
      const payload = {
        siteId: invoer.siteId,
        gemaaktOp: nu,
        onderwerpHash,
        statistieken: overzicht,
        inzendingen,
      };
      const ins = (await q(
        `INSERT INTO app.sitebouwer_privacy_verzoeken (user_id, ruimte, site_id, soort, onderwerp_hash, status, samenvatting_json, afgehandeld_op)
         VALUES ($1, $2, $3, $4, $5, 'voltooid', $6::jsonb, now())
         RETURNING id, site_id, soort, onderwerp_hash, status, samenvatting_json, aangemaakt_op, afgehandeld_op`,
        [lade.userId, lade.ruimte, invoer.siteId, invoer.soort, onderwerpHash, JSON.stringify({ inzendingenAantal: inzendingen.length })],
      )).rows[0];
      const verzoek = mapPrivacyRij(ins);

      if (invoer.soort === 'export_csv') {
        const csv = maakCsvVanRijen(
          ['id', 'formulierId', 'status', 'bronPad', 'contact', 'waarden', 'aangemaaktOp'],
          inzendingen.map((it) => ({
            ...it,
            contact: JSON.stringify(it.contact ?? {}),
            waarden: JSON.stringify(it.waarden ?? {}),
          })),
        );
        return {
          verzoek,
          formaat: 'csv',
          bestandsnaam: `sitebouwer-dsar-${invoer.siteId.slice(0, 8)}.csv`,
          mime: 'text/csv; charset=utf-8',
          inhoud: csv,
        };
      }

      return {
        verzoek,
        formaat: 'json',
        bestandsnaam: `sitebouwer-dsar-${invoer.siteId.slice(0, 8)}.json`,
        mime: 'application/json; charset=utf-8',
        inhoud: JSON.stringify(payload, null, 2),
        gegevens: payload,
      };
    });
  },
};

// ---------------------------------------------------------------------------
// Публічний обробник подій аналітики без cookie (POST /api/vitrine/statistieken/gebeurtenis)
// ---------------------------------------------------------------------------

type Ctx = { event: Record<string, unknown>; body: unknown };
const bObj = (b: unknown): Record<string, unknown> => (b && typeof b === 'object' ? (b as Record<string, unknown>) : {});

export async function behandelVitrineStatistiekGebeurtenis(
  ctx: Ctx,
  deps: {
    vlagPubliekAan: () => Promise<boolean>;
    opslag?: SiteBouwerStatistiekenOpslag;
  },
) {
  const aan = await deps.vlagPubliekAan().catch(() => false);
  if (!aan) {
    return json({ ok: false, error: 'VLAG_UIT' }, 403);
  }
  const opslag = deps.opslag ?? pgSiteBouwerStatistiekenOpslag;
  const body = bObj(ctx.body) as StatistiekGebeurtenisInvoer;
  const siteId = typeof body.siteId === 'string' ? body.siteId.trim() : '';
  const siteSlug = typeof body.siteSlug === 'string' ? body.siteSlug.trim() : '';
  if (!siteId && !siteSlug) {
    return json({ ok: false, error: 'SITE_ONBEKEND' }, 400);
  }

  const doel = opslag.vindPubliekeSiteOpSlugOfId
    ? await opslag.vindPubliekeSiteOpSlugOfId({ siteId, siteSlug }).catch(() => null)
    : null;
  if (!doel) {
    return json({ ok: false, error: 'SITE_NIET_GEVONDEN' }, 404);
  }

  const headers = ((ctx.event.headers || {}) as Record<string, string | undefined>);
  const reqCtx = (ctx.event.requestContext || {}) as { http?: { sourceIp?: string; userAgent?: string } };
  const ip = String(headers['cf-connecting-ip'] || headers['x-forwarded-for'] || reqCtx.http?.sourceIp || '0.0.0.0').split(',')[0].trim();
  const ua = String(headers['user-agent'] || reqCtx.http?.userAgent || '');
  const dag = new Date().toISOString().slice(0, 10);
  const bezoekerHash = berekenDagBezoekerHash(doel.siteId, ip, ua, dag);

  const gebeurtenis = knipVeilig(String(body.gebeurtenis || 'pagina_weergave'), 60)
    .toLowerCase()
    .replace(/[^a-z0-9_.-]/g, '_') || 'pagina_weergave';

  await opslag.registreerPubliekeGebeurtenis({
    siteId: doel.siteId,
    userId: doel.userId,
    ruimte: doel.ruimte,
    dag,
    pad: schoneStatPad(body.pad),
    gebeurtenis,
    bezoekerHash,
    viewportBucket: normaliseerViewportBucket(body.viewportBucket, body.viewportBreedte),
    referrerDomein: extraheerReferrerDomein(body.referrer || headers.referer),
    taal: knipVeilig(String(body.taal || ''), 12).replace(/[^a-zA-Z0-9-]/g, ''),
  });

  // Нуль Set-Cookie, нуль персональних даних у відповіді
  return {
    statusCode: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
    body: JSON.stringify({ ok: true, dag, cookieFree: true }),
  };
}

// ---------------------------------------------------------------------------
// Захищені маршрути власника (/api/owner/sitebouwer/statistieken/* & /privacy/*)
// ---------------------------------------------------------------------------

type SessionOk = {
  user: { id: string; email?: string; role?: string; name?: string };
  service?: string;
};
type RequireSession = (event: Record<string, unknown>, body: unknown) => Promise<SessionOk | { errorCode: string }>;

export interface SiteBouwerStatistiekenRouteDeps {
  requireSession: RequireSession;
  vlagAan: (user: { id: string }) => Promise<boolean>;
  opslag?: SiteBouwerStatistiekenOpslag;
  ladeFn?: (userId: string, body: unknown) => Promise<Lade>;
  auditFn?: typeof auditToevoegen;
  rateLimitFn?: typeof rateLimit;
}

async function standaardLade(userId: string, body: unknown): Promise<Lade> {
  const tab = bObj(body).tabContext;
  try {
    return { userId, ruimte: await gegevensRuimteVeilig(userId, { tabContext: typeof tab === 'string' ? tab : '' }) };
  } catch {
    return { userId, ruimte: 'prive' };
  }
}

export function createSiteBouwerStatistiekenRoutes(deps: SiteBouwerStatistiekenRouteDeps) {
  const opslag = deps.opslag ?? pgSiteBouwerStatistiekenOpslag;
  const ladeFn = deps.ladeFn ?? standaardLade;
  const auditFn = deps.auditFn ?? auditToevoegen;
  const rlFn = deps.rateLimitFn ?? rateLimit;

  const toegang = async (ctx: Ctx, sleutelLimiet: string, maxPerMin = 60) => {
    const auth = await deps.requireSession(ctx.event, ctx.body);
    if ('errorCode' in auth) {
      return { fout: error(auth.errorCode, auth.errorCode.includes('FORBIDDEN') ? 403 : 401) };
    }
    const aan = await deps.vlagAan({ id: auth.user.id }).catch(() => false);
    if (!aan) {
      return {
        fout: json(
          {
            ok: false,
            error: 'VLAG_UIT',
            messageUk: 'Функцію SiteBouwer (sitebouwer-v1) ще не ввімкнено.',
            messageNl: 'SiteBouwer (sitebouwer-v1) is nog niet ingeschakeld.',
          },
          403,
        ),
      };
    }
    const lim = await rlFn(`sitebouwer-stat:${sleutelLimiet}:${auth.user.id}`, maxPerMin, 60);
    if (!lim.ok) {
      return { fout: json({ ok: false, error: 'RATE_LIMITED', retryAfter: lim.retryAfter }, 429) };
    }
    const lade = await ladeFn(auth.user.id, ctx.body);
    return { auth, lade, body: bObj(ctx.body) };
  };

  const afhandelen = (err: unknown) => {
    if (err instanceof SiteBouwerFout) {
      return json({ ok: false, error: err.code, details: err.details ?? null }, err.status);
    }
    throw err;
  };

  const audit = async (userId: string, action: string, lade: Lade, details: Record<string, unknown> = {}) => {
    await auditFn({
      ownerId: userId,
      actorId: userId,
      action,
      type: 'sitebouwer',
      result: 'success',
      details: { ...details, ruimte: lade.ruimte },
    }).catch(() => undefined);
  };

  return {
    'POST /api/owner/sitebouwer/statistieken/overzicht': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'overzicht', 90);
      if ('fout' in r) return r.fout;
      try {
        const siteId = String(r.body.siteId || '');
        if (!siteId) return json({ ok: false, error: 'SITE_ID_ONTBREEKT' }, 400);
        const dagen = Number(r.body.dagen || 30);
        const overzicht = await opslag.haalOverzicht(r.lade, siteId, dagen);
        await audit(r.auth.user.id, 'owner.sitebouwer.statistieken.lezen', r.lade, { siteId, dagen: overzicht.dagen });
        return json({ ok: true, ruimte: r.lade.ruimte, ...overzicht });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/privacy/overzicht': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'privacy-overzicht', 60);
      if ('fout' in r) return r.fout;
      try {
        const siteId = String(r.body.siteId || '');
        if (!siteId) return json({ ok: false, error: 'SITE_ID_ONTBREEKT' }, 400);
        const data = await opslag.lijstPrivacyVerzoeken(r.lade, siteId);
        return json({ ok: true, ruimte: r.lade.ruimte, ...data });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/privacy/uitvoeren': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'privacy-uitvoeren', 20);
      if ('fout' in r) return r.fout;
      try {
        const siteId = String(r.body.siteId || '');
        const soortRaw = String(r.body.soort || '');
        if (!siteId || !['export_json', 'export_csv', 'wissen'].includes(soortRaw)) {
          return json({ ok: false, error: 'ONGELDIGE_INVOER' }, 400);
        }
        const resultaat = await opslag.voerDsarUit(r.lade, {
          siteId,
          soort: soortRaw as DsarSoort,
          onderwerpEmail: typeof r.body.onderwerpEmail === 'string' ? r.body.onderwerpEmail : undefined,
          onderwerpHash: typeof r.body.onderwerpHash === 'string' ? r.body.onderwerpHash : undefined,
          wisStatistieken: r.body.wisStatistieken === true,
        });
        await audit(r.auth.user.id, 'owner.sitebouwer.privacy.dsar', r.lade, {
          siteId,
          soort: soortRaw,
          verzoekId: resultaat.verzoek.id,
        });
        return json({ ok: true, ...resultaat });
      } catch (e) { return afhandelen(e); }
    }],
  };
}
