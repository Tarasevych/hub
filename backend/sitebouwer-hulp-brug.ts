// HULPFORM-001 — міжслужбовий міст SiteBouwer ↔ CRM ↔ Пошта ↔ Центр сповіщень (FORCE RLS за (user_id, ruimte)).
// Підʼєднує публічні форми v4 і міні-довідку SiteBouwer до карток клієнтів CRM, графу екосистеми та Центру сповіщень,
// а також фіксує збої публікації сайту як системні сповіщення власника.
import { createHash, randomUUID } from 'node:crypto';
import { error, json } from '../server/platform';
import { auditToevoegen } from '../server/platform/audit';
import { rateLimit } from '../server/platform/beveiliging';
import { getPool } from '../server/platform/pg';
import type { Lade } from '../shared/ruimte-scheiding';
import { veiligeMrUriId } from '../shared/ecosysteem-uri';
import type { BouwerTaal } from '../shared/sitebouwer-model';
import {
  SITEBOUWER_HULP_CATEGORIEEN,
  SITEBOUWER_HULP_KAARTEN,
  genereerHulpAntwoord,
  klantHrefVoor,
  meldingHrefVoor,
  valideerHulpVraagInvoer,
  zoekHulpKaarten,
  type HulpCrmStatus,
  type HulpOnderwerpCategorie,
  type HulpVraagStatus,
  type SiteBouwerHulpVraag,
} from '../shared/sitebouwer-hulp-model';
import { alsGebruiker } from './ai-toestemmingen';
import { SERVICE_HOSTS } from './deployment-identiteit';
import { isEcosysteemKoppelingenAan, registreerEcosysteemKoppeling } from './ecosysteem-koppelingen';
import { leesKlantgegevens, schrijfKlantopdracht } from './klantrelatiebeheer-opslag';
import { meld as meldBasis, meldingVoorkeurenVan } from './melder';
import { slaGebeurtenisOp } from './meldingen-ecosysteem';
import { gegevensRuimteVeilig } from './ruimte-scheiding';
import { SiteBouwerFout } from './sitebouwer-opslag';
import { kluisStand } from './sleutelkluis';

type SessionOk = {
  user: { id: string; email?: string; role?: string; name?: string };
  service?: string;
};
type RequireSession = (event: Record<string, unknown>, body: unknown) => Promise<SessionOk | { errorCode: string }>;
type Ctx = { event: Record<string, unknown>; body: unknown };
type Q = (sql: string, params?: unknown[]) => Promise<{ rows: any[]; rowCount: number | null }>; // eslint-disable-line @typescript-eslint/no-explicit-any

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID_RE.test(v);
const bObj = (b: unknown): Record<string, unknown> => (b && typeof b === 'object' && !Array.isArray(b) ? (b as Record<string, unknown>) : {});
const schoon = (v: unknown, max = 300): string =>
  String(v ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, max);
const isRuimte = (v: string): Lade['ruimte'] => (v === 'technisch' ? 'technisch' : 'prive');

function deterministischeUuid(zaad: string): string {
  const h = createHash('sha256').update(zaad).digest();
  h[6] = (h[6] & 0x0f) | 0x40;
  h[8] = (h[8] & 0x3f) | 0x80;
  const hex = h.subarray(0, 16).toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

function haalClientIp(event: Record<string, unknown>): string {
  const h = (event.headers || {}) as Record<string, unknown>;
  const xff = String(h['x-forwarded-for'] || h['X-Forwarded-For'] || '').split(',')[0].trim();
  return xff || String(event.ip || '127.0.0.1').slice(0, 64);
}

async function standaardLade(userId: string, body: unknown): Promise<Lade> {
  const tab = bObj(body).tabContext;
  try {
    return { userId, ruimte: await gegevensRuimteVeilig(userId, { tabContext: typeof tab === 'string' ? tab : '' }) };
  } catch {
    return { userId, ruimte: 'prive' };
  }
}

const metLade = <T>(lade: Lade, fn: (q: Q) => Promise<T>): Promise<T> =>
  alsGebruiker(lade.userId, async (q) => {
    await q(`SELECT set_config('app.ruimte', $1, true)`, [lade.ruimte]);
    return fn(q);
  });

export interface SiteEigenaarInfo {
  ownerUserId: string;
  ruimte: Lade['ruimte'];
  siteId: string;
  taal: BouwerTaal;
}

export interface SiteBouwerHulpOpslag {
  lijstVragen(
    lade: Lade,
    filter?: { siteId?: string; status?: HulpVraagStatus | 'alle'; zoek?: string },
  ): Promise<SiteBouwerHulpVraag[]>;
  haalVraagOp(lade: Lade, vraagId: string): Promise<SiteBouwerHulpVraag | null>;
  registreerPubliekeVraag(invoer: {
    ownerUserId: string;
    ruimte: Lade['ruimte'];
    siteId: string | null;
    afzenderNaam: string;
    afzenderEmail: string;
    onderwerp: string;
    vraagTekst: string;
    aiAntwoord: string;
    bronPad: string;
    klantId?: string;
    crmStatus?: HulpCrmStatus;
    meldingEventId?: string;
  }): Promise<SiteBouwerHulpVraag>;
  werkVraagKoppelingBij(
    lade: Lade,
    vraagId: string,
    patch: { klantId?: string; crmStatus?: HulpCrmStatus; meldingEventId?: string; status?: HulpVraagStatus },
  ): Promise<SiteBouwerHulpVraag | null>;
  zoekVraagOpEmail(lade: Lade, email: string): Promise<SiteBouwerHulpVraag | null>;
  vindGepubliceerdeSiteEigenaar(invoer: { siteId?: string; siteSlug?: string }): Promise<SiteEigenaarInfo | null>;
}

const mapHulpVraagRow = (r: Record<string, unknown>): SiteBouwerHulpVraag => {
  const klantId = typeof r.klant_id === 'string' ? r.klant_id.trim() : '';
  const meldingEventId = typeof r.melding_event_id === 'string' ? r.melding_event_id.trim() : '';
  const statusRuw = String(r.status || 'nieuw');
  const status: HulpVraagStatus = ['nieuw', 'gelezen', 'beantwoord', 'afgehandeld', 'spam'].includes(statusRuw)
    ? (statusRuw as HulpVraagStatus)
    : 'nieuw';
  const crmStatus: HulpCrmStatus = klantId ? 'gekoppeld' : 'niet_geprobeerd';
  return {
    id: String(r.id),
    siteId: r.site_id ? String(r.site_id) : null,
    klantId,
    klantHref: klantId ? klantHrefVoor(klantId) : '',
    afzenderNaam: String(r.afzender_naam || ''),
    afzenderEmail: String(r.afzender_email || ''),
    onderwerp: String(r.onderwerp || ''),
    vraagTekst: String(r.vraag_tekst || ''),
    aiAntwoord: String(r.ai_antwoord || ''),
    status,
    crmStatus,
    meldingEventId,
    meldingHref: meldingHrefVoor(meldingEventId),
    bronPad: String(r.bron_pad || '/'),
    aangemaaktOp: r.aangemaakt_op ? new Date(String(r.aangemaakt_op)).toISOString() : new Date().toISOString(),
    bijgewerktOp: r.bijgewerkt_op ? new Date(String(r.bijgewerkt_op)).toISOString() : new Date().toISOString(),
  };
};

/** Сховище звернень міні-довідки в пам’яті з ізоляцією за (userId, ruimte). */
export function geheugenSiteBouwerHulpOpslag(
  vindSiteFn?: (invoer: { siteId?: string; siteSlug?: string }) => Promise<SiteEigenaarInfo | null>,
): SiteBouwerHulpOpslag {
  const rijen = new Map<string, { ownerUserId: string; ruimte: Lade['ruimte']; data: SiteBouwerHulpVraag }>();
  const sleutel = (l: Lade) => `${l.userId}::${l.ruimte}`;

  return {
    async lijstVragen(lade, filter = {}) {
      const k = sleutel(lade);
      const q = String(filter.zoek || '').trim().toLowerCase();
      return [...rijen.values()]
        .filter((r) => {
          if (`${r.ownerUserId}::${r.ruimte}` !== k) return false;
          if (filter.siteId && r.data.siteId !== filter.siteId) return false;
          if (filter.status && filter.status !== 'alle' && r.data.status !== filter.status) return false;
          if (q) {
            const tekst = `${r.data.afzenderNaam} ${r.data.afzenderEmail} ${r.data.onderwerp} ${r.data.vraagTekst}`.toLowerCase();
            if (!tekst.includes(q)) return false;
          }
          return true;
        })
        .map((r) => ({ ...r.data }))
        .sort((a, b) => b.aangemaaktOp.localeCompare(a.aangemaaktOp));
    },

    async haalVraagOp(lade, vraagId) {
      const r = rijen.get(vraagId);
      if (!r || `${r.ownerUserId}::${r.ruimte}` !== sleutel(lade)) return null;
      return { ...r.data };
    },

    async registreerPubliekeVraag(invoer) {
      const nu = new Date().toISOString();
      const id = randomUUID();
      const klantId = String(invoer.klantId || '').trim();
      const meldingEventId = String(invoer.meldingEventId || '').trim();
      const item: SiteBouwerHulpVraag = {
        id,
        siteId: invoer.siteId || null,
        klantId,
        klantHref: klantId ? klantHrefVoor(klantId) : '',
        afzenderNaam: invoer.afzenderNaam,
        afzenderEmail: invoer.afzenderEmail,
        onderwerp: invoer.onderwerp,
        vraagTekst: invoer.vraagTekst,
        aiAntwoord: invoer.aiAntwoord,
        status: 'nieuw',
        crmStatus: invoer.crmStatus ?? (klantId ? 'gekoppeld' : 'niet_geprobeerd'),
        meldingEventId,
        meldingHref: meldingHrefVoor(meldingEventId),
        bronPad: invoer.bronPad || '/',
        aangemaaktOp: nu,
        bijgewerktOp: nu,
      };
      rijen.set(id, { ownerUserId: invoer.ownerUserId, ruimte: invoer.ruimte, data: item });
      return { ...item };
    },

    async werkVraagKoppelingBij(lade, vraagId, patch) {
      const r = rijen.get(vraagId);
      if (!r || `${r.ownerUserId}::${r.ruimte}` !== sleutel(lade)) return null;
      const klantId = patch.klantId !== undefined ? patch.klantId : r.data.klantId;
      const meldingEventId = patch.meldingEventId !== undefined ? patch.meldingEventId : r.data.meldingEventId;
      r.data = {
        ...r.data,
        klantId,
        klantHref: klantId ? klantHrefVoor(klantId) : '',
        crmStatus: patch.crmStatus ?? r.data.crmStatus,
        meldingEventId,
        meldingHref: meldingHrefVoor(meldingEventId),
        status: patch.status ?? r.data.status,
        bijgewerktOp: new Date().toISOString(),
      };
      return { ...r.data };
    },

    async zoekVraagOpEmail(lade, email) {
      const target = email.trim().toLowerCase();
      if (!target) return null;
      const k = sleutel(lade);
      const matches = [...rijen.values()]
        .filter((r) => `${r.ownerUserId}::${r.ruimte}` === k && r.data.afzenderEmail.trim().toLowerCase() === target)
        .sort((a, b) => b.data.aangemaaktOp.localeCompare(a.data.aangemaaktOp));
      return matches[0] ? { ...matches[0].data } : null;
    },

    async vindGepubliceerdeSiteEigenaar(invoer) {
      if (vindSiteFn) return vindSiteFn(invoer);
      return null;
    },
  };
}

/** PostgreSQL-сховище звернень міні-довідки під FORCE RLS за (user_id, ruimte). */
export const pgSiteBouwerHulpOpslag: SiteBouwerHulpOpslag = {
  async lijstVragen(lade, filter = {}) {
    return metLade(lade, async (q) => {
      const params: unknown[] = [lade.userId, lade.ruimte];
      let where = `user_id = $1 AND ruimte = $2`;
      if (filter.siteId && isUuid(filter.siteId)) {
        params.push(filter.siteId);
        where += ` AND site_id = $${params.length}`;
      }
      if (filter.status && filter.status !== 'alle') {
        params.push(filter.status);
        where += ` AND status = $${params.length}`;
      }
      const { rows } = await q(
        `SELECT * FROM app.sitebouwer_hulpvragen WHERE ${where} ORDER BY aangemaakt_op DESC LIMIT 300`,
        params,
      );
      const items = rows.map(mapHulpVraagRow);
      const zoek = String(filter.zoek || '').trim().toLowerCase();
      if (!zoek) return items;
      return items.filter((it) =>
        `${it.afzenderNaam} ${it.afzenderEmail} ${it.onderwerp} ${it.vraagTekst}`.toLowerCase().includes(zoek),
      );
    });
  },

  async haalVraagOp(lade, vraagId) {
    if (!isUuid(vraagId)) return null;
    return metLade(lade, async (q) => {
      const { rows } = await q(
        `SELECT * FROM app.sitebouwer_hulpvragen WHERE id = $1 AND user_id = $2 AND ruimte = $3 LIMIT 1`,
        [vraagId, lade.userId, lade.ruimte],
      );
      return rows[0] ? mapHulpVraagRow(rows[0]) : null;
    });
  },

  async registreerPubliekeVraag(invoer) {
    const sys = getPool('systeem');
    const siteId = invoer.siteId && isUuid(invoer.siteId) ? invoer.siteId : null;
    const { rows } = await sys.query(
      `INSERT INTO app.sitebouwer_hulpvragen
        (user_id, ruimte, site_id, klant_id, afzender_naam, afzender_email, onderwerp, vraag_tekst, ai_antwoord, status, melding_event_id, bron_pad)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'nieuw', $10, $11)
       RETURNING *`,
      [
        invoer.ownerUserId,
        invoer.ruimte,
        siteId,
        invoer.klantId || '',
        invoer.afzenderNaam,
        invoer.afzenderEmail,
        invoer.onderwerp,
        invoer.vraagTekst,
        invoer.aiAntwoord,
        invoer.meldingEventId || '',
        invoer.bronPad || '/',
      ],
    );
    const mapped = mapHulpVraagRow(rows[0]);
    if (invoer.crmStatus) mapped.crmStatus = invoer.crmStatus;
    return mapped;
  },

  async werkVraagKoppelingBij(lade, vraagId, patch) {
    if (!isUuid(vraagId)) return null;
    return metLade(lade, async (q) => {
      const sets: string[] = ['bijgewerkt_op = now()'];
      const params: unknown[] = [vraagId, lade.userId, lade.ruimte];
      if (patch.klantId !== undefined) {
        params.push(patch.klantId);
        sets.push(`klant_id = $${params.length}`);
      }
      if (patch.meldingEventId !== undefined) {
        params.push(patch.meldingEventId);
        sets.push(`melding_event_id = $${params.length}`);
      }
      if (patch.status !== undefined) {
        params.push(patch.status);
        sets.push(`status = $${params.length}`);
      }
      const { rows } = await q(
        `UPDATE app.sitebouwer_hulpvragen SET ${sets.join(', ')}
          WHERE id = $1 AND user_id = $2 AND ruimte = $3
          RETURNING *`,
        params,
      );
      const mapped = rows[0] ? mapHulpVraagRow(rows[0]) : null;
      if (mapped && patch.crmStatus) mapped.crmStatus = patch.crmStatus;
      return mapped;
    });
  },

  async zoekVraagOpEmail(lade, email) {
    const target = email.trim().toLowerCase();
    if (!target) return null;
    return metLade(lade, async (q) => {
      await q('SAVEPOINT hulp_email_zoek');
      try {
        const { rows } = await q(
          `SELECT * FROM app.sitebouwer_hulpvragen
            WHERE user_id = $1 AND ruimte = $2 AND lower(afzender_email) = $3
            ORDER BY aangemaakt_op DESC
            LIMIT 1`,
          [lade.userId, lade.ruimte, target],
        );
        await q('RELEASE SAVEPOINT hulp_email_zoek');
        return rows[0] ? mapHulpVraagRow(rows[0]) : null;
      } catch (err) {
        await q('ROLLBACK TO SAVEPOINT hulp_email_zoek');
        if ((err as { code?: string })?.code === '42P01') return null;
        throw err;
      }
    });
  },

  async vindGepubliceerdeSiteEigenaar(invoer) {
    const sys = getPool('systeem');
    if (invoer.siteId && isUuid(invoer.siteId)) {
      const { rows } = await sys.query(
        `SELECT id, user_id, ruimte, taal FROM app.sitebouwer_sites WHERE id = $1 AND status = 'gepubliceerd' LIMIT 1`,
        [invoer.siteId],
      );
      if (rows[0]) {
        return {
          ownerUserId: String(rows[0].user_id),
          ruimte: isRuimte(String(rows[0].ruimte)),
          siteId: String(rows[0].id),
          taal: rows[0].taal === 'nl' ? 'nl' : 'uk',
        };
      }
    }
    if (invoer.siteSlug?.trim()) {
      const slug = invoer.siteSlug.trim().toLowerCase();
      const { rows } = await sys.query(
        `SELECT id, user_id, ruimte, taal FROM app.sitebouwer_sites WHERE slug = $1 AND status = 'gepubliceerd' LIMIT 1`,
        [slug],
      );
      if (rows[0]) {
        return {
          ownerUserId: String(rows[0].user_id),
          ruimte: isRuimte(String(rows[0].ruimte)),
          siteId: String(rows[0].id),
          taal: rows[0].taal === 'nl' ? 'nl' : 'uk',
        };
      }
    }
    return null;
  },
};

export interface SiteBouwerCrmMeldingInvoer {
  ownerUserId: string;
  ruimte: Lade['ruimte'];
  bronSoort: 'formulier' | 'hulpvraag';
  bronId: string;
  siteId?: string | null;
  titel: string;
  contact: {
    naam?: string;
    email?: string;
    telefoon?: string;
    organisatie?: string;
  };
  berichtTekst: string;
  bronPad?: string;
  crmSync?: boolean;
  bestaandeKlantId?: string;
}

export interface SiteBouwerCrmMeldingUitkomst {
  klantId: string;
  klantHref: string;
  crmStatus: HulpCrmStatus;
  bestaandKlant: boolean;
  meldingEventId: string;
  meldingHref: string;
}

export interface SiteBouwerBrugDeps {
  kluisStandFn?: typeof kluisStand;
  leesKlantgegevensFn?: typeof leesKlantgegevens;
  schrijfKlantopdrachtFn?: typeof schrijfKlantopdracht;
  slaGebeurtenisOpFn?: typeof slaGebeurtenisOp;
  meldFn?: typeof meldBasis;
  meldingVoorkeurenFn?: typeof meldingVoorkeurenVan;
  registreerKoppelingFn?: typeof registreerEcosysteemKoppeling;
  ecosysteemAanFn?: typeof isEcosysteemKoppelingenAan;
  koppelInDbFn?: (patch: {
    ownerUserId: string;
    ruimte: Lade['ruimte'];
    bronSoort: 'formulier' | 'hulpvraag';
    bronId: string;
    klantId: string;
    meldingEventId: string;
  }) => Promise<void>;
}

async function bewaarKoppelingInDb(patch: {
  ownerUserId: string;
  ruimte: Lade['ruimte'];
  bronSoort: 'formulier' | 'hulpvraag';
  bronId: string;
  klantId: string;
  meldingEventId: string;
}): Promise<void> {
  if (!isUuid(patch.bronId)) return;
  try {
    const sys = getPool('systeem');
    const tabel = patch.bronSoort === 'formulier' ? 'app.sitebouwer_inzendingen' : 'app.sitebouwer_hulpvragen';
    await sys.query(
      `UPDATE ${tabel}
          SET klant_id = CASE WHEN $4 <> '' THEN $4 ELSE klant_id END,
              melding_event_id = CASE WHEN $5 <> '' THEN $5 ELSE melding_event_id END,
              bijgewerkt_op = now()
        WHERE id = $1 AND user_id = $2 AND ruimte = $3`,
      [patch.bronId, patch.ownerUserId, patch.ruimte, patch.klantId, patch.meldingEventId],
    );
  } catch {
    // Безпечне збереження: у середовищах без БД або під час часткового запуску не ламаємо основний потік.
  }
}

/**
 * Центральний міст SiteBouwer (форми v4 і міні-довідка) → CRM (безпечно при зачиненій Sleutelkluis)
 * → граф екосистеми (app.ecosysteem_koppelingen) → Центр сповіщень (slaGebeurtenisOp + meld).
 */
export async function verwerkSiteBouwerCrmEnMeldingBrug(
  invoer: SiteBouwerCrmMeldingInvoer,
  deps: SiteBouwerBrugDeps = {},
): Promise<SiteBouwerCrmMeldingUitkomst> {
  const kluisFn = deps.kluisStandFn ?? kluisStand;
  const leesKlantFn = deps.leesKlantgegevensFn ?? leesKlantgegevens;
  const schrijfKlantFn = deps.schrijfKlantopdrachtFn ?? schrijfKlantopdracht;
  const slaOpFn = deps.slaGebeurtenisOpFn ?? slaGebeurtenisOp;
  const meld = deps.meldFn ?? meldBasis;
  const voorkeurenFn = deps.meldingVoorkeurenFn ?? meldingVoorkeurenVan;
  const regKoppelingFn = deps.registreerKoppelingFn ?? registreerEcosysteemKoppeling;
  const ecoAanFn = deps.ecosysteemAanFn ?? isEcosysteemKoppelingenAan;
  const dbKoppelFn = deps.koppelInDbFn ?? bewaarKoppelingInDb;

  const lade: Lade = { userId: invoer.ownerUserId, ruimte: invoer.ruimte };
  const email = schoon(invoer.contact?.email, 254).toLowerCase();
  const geldigEmail = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email) ? email : '';
  const naam = schoon(invoer.contact?.naam, 180) || (geldigEmail ? geldigEmail.split('@')[0] : '') || 'Веб-відвідувач';
  const telefoon = schoon(invoer.contact?.telefoon, 80);
  const organisatie = schoon(invoer.contact?.organisatie, 200);
  const titel = schoon(invoer.titel, 220) || 'Звернення із SiteBouwer';
  const tekst = schoon(invoer.berichtTekst, 7500) || titel;

  let klantId = schoon(invoer.bestaandeKlantId, 120);
  let crmStatus: HulpCrmStatus = invoer.crmSync === false ? 'overgeslagen' : klantId ? 'gekoppeld' : 'niet_geprobeerd';
  let bestaandKlant = Boolean(klantId);

  if (invoer.crmSync !== false && !klantId) {
    try {
      const stand = await kluisFn(lade);
      if (stand !== 'open') {
        crmStatus = 'kluis_gesloten';
      } else {
        const gegevens = await leesKlantFn(lade);
        const gevonden = geldigEmail
          ? gegevens.klanten.find((k) => String(k.mail || '').trim().toLowerCase() === geldigEmail)
          : gegevens.klanten.find((k) => k.naam.trim().toLowerCase() === naam.toLowerCase());
        const opdrachtSleutel = deterministischeUuid(
          `sitebouwer|${invoer.ownerUserId}|${invoer.ruimte}|${invoer.bronSoort}|${invoer.bronId}`,
        );
        if (gevonden) {
          klantId = gevonden.id;
          bestaandKlant = true;
          crmStatus = 'gekoppeld';
          await schrijfKlantFn(lade, 'contact', {
            sleutel: opdrachtSleutel,
            klantId: gevonden.id,
            kanaal: 'formulier',
            richting: 'in',
            tekst,
            minuten: 0,
          }).catch(() => undefined);
        } else {
          const uitkomst = await schrijfKlantFn(lade, 'aanvraag', {
            sleutel: opdrachtSleutel,
            naam,
            organisatie,
            mail: geldigEmail,
            telefoon,
            kanaal: 'formulier',
            titel,
            tekst,
            datum: '',
          });
          klantId = uitkomst.id;
          crmStatus = 'gekoppeld';
        }
      }
    } catch {
      crmStatus = 'fout';
      klantId = '';
    }
  }

  const klantHref = klantId ? klantHrefVoor(klantId) : '';

  if (klantId) {
    try {
      const aan = await ecoAanFn(invoer.ownerUserId).catch(() => false);
      if (aan) {
        await regKoppelingFn(lade, {
          bron: {
            dienst: 'contacten',
            soort: 'sitebouwer_inzending',
            id: veiligeMrUriId(`${invoer.bronSoort}:${invoer.bronId}`),
          },
          doel: {
            dienst: 'crm',
            soort: 'klant',
            id: veiligeMrUriId(klantId),
          },
          relatie: 'gemaakt_uit',
          metadata: {
            herkomst: `sitebouwer.${invoer.bronSoort}`,
            siteId: invoer.siteId || '',
            onderwerp: titel.slice(0, 120),
          },
          idempotentieSleutel: `sb_klant:${invoer.bronSoort}:${invoer.bronId}:${klantId}`.slice(0, 200),
        });
      }
    } catch {
      // Граф зв’язків не повинен блокувати збереження заявки.
    }
  }

  let meldingEventId = '';
  const meldingSoort = invoer.bronSoort === 'hulpvraag' ? 'vitrine.hulp.ingezonden' : 'vitrine.formulier.ingezonden';
  const meldingTitel =
    invoer.bronSoort === 'hulpvraag'
      ? `Міні-довідка: ${naam} — ${titel}`
      : `Заявка з форми «${titel}»: ${naam}`;
  const meldingBericht = geldigEmail ? `${naam} (${geldigEmail}): ${tekst.slice(0, 240)}` : `${naam}: ${tekst.slice(0, 240)}`;
  const acties: Array<Record<string, unknown>> = [];
  if (klantHref) {
    acties.push({
      id: 'open-crm-klant',
      labelUk: 'Відкрити картку клієнта в CRM',
      labelNl: 'CRM-klantkaart openen',
      soort: 'navigeer',
      href: `https://${SERVICE_HOSTS.crm}${klantHref}`,
    });
  }
  acties.push({
    id: 'open-sitebouwer',
    labelUk: 'Відкрити SiteBouwer',
    labelNl: 'SiteBouwer openen',
    soort: 'navigeer',
    href: `https://${SERVICE_HOSTS.hub}/sites`,
  });

  const meldingDoelLink = klantId
    ? `https://${SERVICE_HOSTS.crm}/klanten?klant=${encodeURIComponent(klantId)}`
    : `https://${SERVICE_HOSTS.hub}/sites`;

  try {
    const geb = await slaOpFn(lade, {
      externeSleutel: `sitebouwer:${invoer.bronSoort}:${invoer.bronId}`,
      bron: 'sitebouwer',
      kanaal: 'app',
      subdomein: 'hub',
      soort: meldingSoort,
      ernst: 'info',
      titel: meldingTitel.slice(0, 220),
      bericht: meldingBericht.slice(0, 600),
      uitleg:
        crmStatus === 'kluis_gesloten'
          ? 'Сховище ключів було зачинене під час заявки — відкрийте його для синхронізації з CRM.'
          : 'Картку клієнта та запис у Центрі сповіщень пов’язано автоматично.',
      contextLabel: 'SiteBouwer',
      link: meldingDoelLink,
      acties,
      meta: {
        siteId: invoer.siteId || '',
        bronSoort: invoer.bronSoort,
        bronId: invoer.bronId,
        klantId,
        klantHref,
        crmStatus,
        afzenderEmail: geldigEmail,
      },
    });
    meldingEventId = geb?.id || '';
  } catch {
    meldingEventId = '';
  }

  try {
    const voorkeuren = await voorkeurenFn(invoer.ownerUserId).catch(() => undefined);
    const magMelden = voorkeuren?.aan !== false && voorkeuren?.soorten?.systeem?.tonen !== false;
    if (magMelden) {
      if (klantId) {
        await meld(
          invoer.ownerUserId,
          'sitebouwer_inzending',
          meldingTitel.slice(0, 160),
          meldingBericht.slice(0, 320),
          `https://${SERVICE_HOSTS.crm}/klanten?klant=${encodeURIComponent(klantId)}`,
        );
      } else {
        await meld(
          invoer.ownerUserId,
          'sitebouwer_inzending',
          meldingTitel.slice(0, 160),
          meldingBericht.slice(0, 320),
          `https://${SERVICE_HOSTS.hub}/sites`,
        );
      }
    }
  } catch {
    // Помилка каналу сповіщення не повинна ламати приймання заявки.
  }

  await dbKoppelFn({
    ownerUserId: invoer.ownerUserId,
    ruimte: invoer.ruimte,
    bronSoort: invoer.bronSoort,
    bronId: invoer.bronId,
    klantId,
    meldingEventId,
  });

  return {
    klantId,
    klantHref,
    crmStatus,
    bestaandKlant,
    meldingEventId,
    meldingHref: meldingHrefVoor(meldingEventId),
  };
}

export interface PublicatieFoutMeldingInvoer {
  userId: string;
  ruimte?: Lade['ruimte'];
  bron: 'sitebouwer' | 'sitebouwer-host';
  siteId?: string;
  fout: unknown;
}

/**
 * Записує збій публікації / перевірки сайту SiteBouwer до журналу подій, Центру сповіщень (служба 'hub')
 * та каналу meld(...) з повагою до opt-in налаштувань користувача.
 */
export async function meldSiteBouwerPublicatieFout(
  invoer: PublicatieFoutMeldingInvoer,
  deps: {
    slaGebeurtenisOpFn?: typeof slaGebeurtenisOp;
    meldFn?: typeof meldBasis;
    meldingVoorkeurenFn?: typeof meldingVoorkeurenVan;
    auditFn?: typeof auditToevoegen;
  } = {},
): Promise<{ meldingEventId: string; foutCode: string }> {
  const slaOpFn = deps.slaGebeurtenisOpFn ?? slaGebeurtenisOp;
  const meld = deps.meldFn ?? meldBasis;
  const voorkeurenFn = deps.meldingVoorkeurenFn ?? meldingVoorkeurenVan;
  const auditFn = deps.auditFn ?? auditToevoegen;
  const ruimte: Lade['ruimte'] = invoer.ruimte === 'technisch' ? 'technisch' : 'prive';
  const foutCode =
    invoer.fout instanceof SiteBouwerFout
      ? invoer.fout.code
      : invoer.fout instanceof Error
        ? invoer.fout.message.slice(0, 120) || 'PUBLICATIE_MISLUKT'
        : 'PUBLICATIE_MISLUKT';
  const meldingTitel =
    invoer.bron === 'sitebouwer-host'
      ? `Помилка публікації живого оформлення (${foutCode})`
      : `Помилка публікації сайту SiteBouwer (${foutCode})`;
  const meldingBericht =
    invoer.bron === 'sitebouwer-host'
      ? `Не вдалося опублікувати зміни головного сайту Mijn Ruimte. Код: ${foutCode}`
      : `Не вдалося опублікувати сайт ${invoer.siteId || ''}. Код: ${foutCode}`.trim();

  await auditFn({
    ownerId: invoer.userId,
    actorId: invoer.userId,
    action: 'owner.sitebouwer.publicatie.fout',
    type: 'sitebouwer',
    result: 'failure',
    details: {
      bron: invoer.bron,
      siteId: invoer.siteId || '',
      foutCode,
      ruimte,
    },
  }).catch(() => undefined);

  let meldingEventId = '';
  try {
    const geb = await slaOpFn(
      { userId: invoer.userId, ruimte },
      {
        externeSleutel: `sitebouwer:publicatie-fout:${invoer.bron}:${invoer.siteId || 'host'}:${foutCode}`,
        bron: 'sitebouwer',
        kanaal: 'app',
        subdomein: 'hub',
        soort: 'owner.sitebouwer.publicatie.fout',
        ernst: 'hoog',
        titel: meldingTitel.slice(0, 220),
        bericht: meldingBericht.slice(0, 600),
        uitleg: 'Перевірте налаштування сторінок, аудит WCAG або обов’язкові поля перед повторною публікацією.',
        contextLabel: invoer.bron === 'sitebouwer-host' ? 'Живий редактор' : 'SiteBouwer',
        link: `https://${SERVICE_HOSTS.hub}/sites`,
        meta: {
          bron: invoer.bron,
          siteId: invoer.siteId || '',
          foutCode,
        },
      },
    );
    meldingEventId = geb?.id || '';
  } catch {
    meldingEventId = '';
  }

  try {
    const voorkeuren = await voorkeurenFn(invoer.userId).catch(() => undefined);
    const magMelden = voorkeuren?.aan !== false && voorkeuren?.soorten?.systeem?.tonen !== false;
    if (magMelden) {
      await meld(
        invoer.userId,
        'sitebouwer_publicatie_fout',
        meldingTitel.slice(0, 160),
        meldingBericht.slice(0, 320),
        `https://${SERVICE_HOSTS.hub}/sites`,
      );
    }
  } catch {
    // Без падіння при помилці доставки сповіщення.
  }

  return { meldingEventId, foutCode };
}

/**
 * Публічний приймач звернень міні-довідки SiteBouwer (`POST /api/vitrine/hulp/inzending`).
 * Перевіряє honeypot і ліміт частоти, генерує відповідь довідки й одразу запускає міст CRM + Центр сповіщень.
 */
export async function behandelPubliekeHulpInzending(
  ctx: Ctx,
  deps: {
    vlagPubliekAan?: () => Promise<boolean>;
    opslag?: SiteBouwerHulpOpslag;
    rateLimitFn?: typeof rateLimit;
    auditFn?: typeof auditToevoegen;
    brugDeps?: SiteBouwerBrugDeps;
  } = {},
) {
  if (deps.vlagPubliekAan) {
    const aan = await deps.vlagPubliekAan().catch(() => false);
    if (!aan) {
      return json({ ok: false, error: 'VLAG_UIT' }, 403);
    }
  }

  const opslag = deps.opslag ?? pgSiteBouwerHulpOpslag;
  const rlFn = deps.rateLimitFn ?? rateLimit;
  const auditFn = deps.auditFn ?? auditToevoegen;
  const body = bObj(ctx.body);
  const ipHash = createHash('sha256').update(haalClientIp(ctx.event)).digest('hex').slice(0, 24);

  const ipLim = await rlFn(`vitrine:hulp-ip:${ipHash}`, 20, 60);
  if (!ipLim.ok) {
    return json({ ok: false, error: 'RATE_LIMITED', retryAfter: ipLim.retryAfter }, 429);
  }

  const val = valideerHulpVraagInvoer(body);
  if (!val.ok) {
    return json(
      { ok: false, error: val.isSpam ? 'HONEYPOT_GETRIGGERD' : 'HULPVRAAG_ONGELDIG', details: val.fouten },
      400,
    );
  }

  const eigenaar = await opslag.vindGepubliceerdeSiteEigenaar({
    siteId: typeof body.siteId === 'string' ? body.siteId : undefined,
    siteSlug: typeof body.siteSlug === 'string' ? body.siteSlug : undefined,
  });
  if (!eigenaar) {
    return json({ ok: false, error: 'SITE_NIET_GEVONDEN' }, 404);
  }

  const taal: BouwerTaal = body.taal === 'nl' ? 'nl' : eigenaar.taal;
  const aiAntwoord = genereerHulpAntwoord(
    val.genormaliseerd.onderwerp,
    val.genormaliseerd.vraagTekst,
    taal,
  );

  const vraag = await opslag.registreerPubliekeVraag({
    ownerUserId: eigenaar.ownerUserId,
    ruimte: eigenaar.ruimte,
    siteId: eigenaar.siteId,
    afzenderNaam: val.genormaliseerd.afzenderNaam,
    afzenderEmail: val.genormaliseerd.afzenderEmail,
    onderwerp: val.genormaliseerd.onderwerp,
    vraagTekst: val.genormaliseerd.vraagTekst,
    aiAntwoord,
    bronPad: val.genormaliseerd.bronPad,
  });

  const brug = await verwerkSiteBouwerCrmEnMeldingBrug(
    {
      ownerUserId: eigenaar.ownerUserId,
      ruimte: eigenaar.ruimte,
      bronSoort: 'hulpvraag',
      bronId: vraag.id,
      siteId: eigenaar.siteId,
      titel: val.genormaliseerd.onderwerp,
      contact: {
        naam: val.genormaliseerd.afzenderNaam,
        email: val.genormaliseerd.afzenderEmail,
      },
      berichtTekst: `${val.genormaliseerd.onderwerp}: ${val.genormaliseerd.vraagTekst}`,
      bronPad: val.genormaliseerd.bronPad,
      crmSync: true,
    },
    deps.brugDeps,
  );

  await opslag
    .werkVraagKoppelingBij(
      { userId: eigenaar.ownerUserId, ruimte: eigenaar.ruimte },
      vraag.id,
      { klantId: brug.klantId, crmStatus: brug.crmStatus, meldingEventId: brug.meldingEventId },
    )
    .catch(() => undefined);

  await auditFn({
    ownerId: eigenaar.ownerUserId,
    actorId: 'vitrine-bezoeker',
    action: 'vitrine.hulp.ingezonden',
    type: 'sitebouwer',
    result: 'success',
    details: {
      siteId: eigenaar.siteId,
      vraagId: vraag.id,
      ruimte: eigenaar.ruimte,
      crmStatus: brug.crmStatus,
    },
  }).catch(() => undefined);

  return json({
    ok: true,
    vraagId: vraag.id,
    status: vraag.status,
    aiAntwoord,
    meldingEventId: brug.meldingEventId,
  });
}

export interface SiteBouwerHulpRouteDeps {
  requireSession: RequireSession;
  vlagAan: (user: { id: string }) => Promise<boolean>;
  opslag?: SiteBouwerHulpOpslag;
  ladeFn?: (userId: string, body: unknown) => Promise<Lade>;
  auditFn?: typeof auditToevoegen;
  rateLimitFn?: typeof rateLimit;
  brugDeps?: SiteBouwerBrugDeps;
}

/** Захищені маршрути міні-довідки та зворотного зв’язку в кабінеті власника SiteBouwer. */
export function createSiteBouwerHulpRoutes(deps: SiteBouwerHulpRouteDeps) {
  const opslag = deps.opslag ?? pgSiteBouwerHulpOpslag;
  const ladeFn = deps.ladeFn ?? standaardLade;
  const auditFn = deps.auditFn ?? auditToevoegen;
  const rlFn = deps.rateLimitFn ?? rateLimit;

  const toegang = async (ctx: Ctx, sleutelLimiet: string, maxPerMin = 90) => {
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
            messageUk: 'Функцію міні-довідки SiteBouwer (sitebouwer-hulp-v1) ще не ввімкнено.',
            messageNl: 'SiteBouwer-minihulp (sitebouwer-hulp-v1) is nog niet ingeschakeld.',
          },
          403,
        ),
      };
    }
    const lim = await rlFn(`sitebouwer:hulp:${sleutelLimiet}:${auth.user.id}`, maxPerMin, 60);
    if (!lim.ok) {
      return { fout: json({ ok: false, error: 'RATE_LIMITED', retryAfter: lim.retryAfter }, 429) };
    }
    const lade = await ladeFn(auth.user.id, ctx.body);
    return { auth, lade, body: bObj(ctx.body) };
  };

  return {
    'POST /api/owner/sitebouwer/hulp/overzicht': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'overzicht', 120);
      if ('fout' in r) return r.fout;
      const categorieRuw = String(r.body.categorie || 'alle');
      const categorie: HulpOnderwerpCategorie | 'alle' =
        ['alle', 'publicatie', 'domein', 'formulieren', 'crm', 'algemeen'].includes(categorieRuw)
          ? (categorieRuw as HulpOnderwerpCategorie | 'alle')
          : 'alle';
      const zoek = schoon(r.body.zoek, 120);
      const statusRuw = String(r.body.status || 'alle');
      const status: HulpVraagStatus | 'alle' =
        ['alle', 'nieuw', 'gelezen', 'beantwoord', 'afgehandeld', 'spam'].includes(statusRuw)
          ? (statusRuw as HulpVraagStatus | 'alle')
          : 'alle';
      const siteId = typeof r.body.siteId === 'string' && r.body.siteId.trim() ? r.body.siteId.trim() : undefined;

      const kaarten = zoekHulpKaarten(zoek, categorie);
      const vragen = await opslag.lijstVragen(r.lade, { siteId, status, zoek });
      return json({
        ok: true,
        categorieen: SITEBOUWER_HULP_CATEGORIEEN,
        kaarten,
        totaalKaarten: SITEBOUWER_HULP_KAARTEN.length,
        vragen,
      });
    }],

    'POST /api/owner/sitebouwer/hulp/inzending': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'inzending', 30);
      if ('fout' in r) return r.fout;
      const val = valideerHulpVraagInvoer({
        ...r.body,
        afzenderEmail: r.body.afzenderEmail ?? r.body.email ?? r.auth.user.email,
        afzenderNaam: r.body.afzenderNaam ?? r.body.naam ?? r.auth.user.name,
      });
      if (!val.ok) {
        return json({ ok: false, error: 'HULPVRAAG_ONGELDIG', details: val.fouten }, 400);
      }

      const taal: BouwerTaal = r.body.taal === 'nl' ? 'nl' : 'uk';
      const siteId = typeof r.body.siteId === 'string' && r.body.siteId.trim() ? r.body.siteId.trim() : null;
      const aiAntwoord = genereerHulpAntwoord(
        val.genormaliseerd.onderwerp,
        val.genormaliseerd.vraagTekst,
        taal,
      );

      const opgeslagen = await opslag.registreerPubliekeVraag({
        ownerUserId: r.lade.userId,
        ruimte: r.lade.ruimte,
        siteId,
        afzenderNaam: val.genormaliseerd.afzenderNaam,
        afzenderEmail: val.genormaliseerd.afzenderEmail,
        onderwerp: val.genormaliseerd.onderwerp,
        vraagTekst: val.genormaliseerd.vraagTekst,
        aiAntwoord,
        bronPad: val.genormaliseerd.bronPad,
      });

      const brug = await verwerkSiteBouwerCrmEnMeldingBrug(
        {
          ownerUserId: r.lade.userId,
          ruimte: r.lade.ruimte,
          bronSoort: 'hulpvraag',
          bronId: opgeslagen.id,
          siteId,
          titel: val.genormaliseerd.onderwerp,
          contact: {
            naam: val.genormaliseerd.afzenderNaam,
            email: val.genormaliseerd.afzenderEmail,
          },
          berichtTekst: `${val.genormaliseerd.onderwerp}: ${val.genormaliseerd.vraagTekst}`,
          bronPad: val.genormaliseerd.bronPad,
          crmSync: true,
        },
        deps.brugDeps,
      );

      const vraag =
        (await opslag.werkVraagKoppelingBij(r.lade, opgeslagen.id, {
          klantId: brug.klantId,
          crmStatus: brug.crmStatus,
          meldingEventId: brug.meldingEventId,
        })) ?? {
          ...opgeslagen,
          klantId: brug.klantId,
          klantHref: brug.klantHref,
          crmStatus: brug.crmStatus,
          meldingEventId: brug.meldingEventId,
          meldingHref: brug.meldingHref,
        };

      await auditFn({
        ownerId: r.auth.user.id,
        actorId: r.auth.user.id,
        action: 'vitrine.hulp.ingezonden',
        type: 'sitebouwer',
        result: 'success',
        details: {
          siteId: siteId || '',
          vraagId: vraag.id,
          ruimte: r.lade.ruimte,
          crmStatus: brug.crmStatus,
        },
      }).catch(() => undefined);

      return json({ ok: true, vraag, brug });
    }],

    'POST /api/owner/sitebouwer/hulp/status': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'status', 60);
      if ('fout' in r) return r.fout;
      const vraagId = schoon(r.body.vraagId, 120);
      const statusRuw = String(r.body.status || '');
      if (!vraagId || !['nieuw', 'gelezen', 'beantwoord', 'afgehandeld', 'spam'].includes(statusRuw)) {
        return json({ ok: false, error: 'HULPVRAAG_STATUS_ONGELDIG' }, 400);
      }
      const bijgewerkt = await opslag.werkVraagKoppelingBij(r.lade, vraagId, {
        status: statusRuw as HulpVraagStatus,
      });
      if (!bijgewerkt) return json({ ok: false, error: 'HULPVRAAG_NIET_GEVONDEN' }, 404);
      await auditFn({
        ownerId: r.auth.user.id,
        actorId: r.auth.user.id,
        action: 'owner.sitebouwer.hulp.status',
        type: 'sitebouwer',
        result: 'success',
        details: { vraagId, status: statusRuw, ruimte: r.lade.ruimte },
      }).catch(() => undefined);
      return json({ ok: true, vraag: bijgewerkt });
    }],

    'POST /api/owner/sitebouwer/hulp/crm-sync': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'crm-sync', 30);
      if ('fout' in r) return r.fout;
      const vraagId = schoon(r.body.vraagId, 120);
      if (!vraagId) return json({ ok: false, error: 'HULPVRAAG_NIET_GEVONDEN' }, 404);
      const bestaand = await opslag.haalVraagOp(r.lade, vraagId);
      if (!bestaand) return json({ ok: false, error: 'HULPVRAAG_NIET_GEVONDEN' }, 404);

      const brug = await verwerkSiteBouwerCrmEnMeldingBrug(
        {
          ownerUserId: r.lade.userId,
          ruimte: r.lade.ruimte,
          bronSoort: 'hulpvraag',
          bronId: bestaand.id,
          siteId: bestaand.siteId,
          titel: bestaand.onderwerp,
          contact: {
            naam: bestaand.afzenderNaam,
            email: bestaand.afzenderEmail,
          },
          berichtTekst: `${bestaand.onderwerp}: ${bestaand.vraagTekst}`,
          bronPad: bestaand.bronPad,
          crmSync: true,
          bestaandeKlantId: bestaand.klantId || undefined,
        },
        deps.brugDeps,
      );

      const bijgewerkt =
        (await opslag.werkVraagKoppelingBij(r.lade, bestaand.id, {
          klantId: brug.klantId,
          crmStatus: brug.crmStatus,
          meldingEventId: brug.meldingEventId,
        })) ?? bestaand;

      await auditFn({
        ownerId: r.auth.user.id,
        actorId: r.auth.user.id,
        action: 'owner.sitebouwer.hulp.crm_sync',
        type: 'sitebouwer',
        result: 'success',
        details: { vraagId: bestaand.id, klantId: brug.klantId, crmStatus: brug.crmStatus, ruimte: r.lade.ruimte },
      }).catch(() => undefined);

      return json({ ok: true, vraag: bijgewerkt, brug });
    }],
  };
}
