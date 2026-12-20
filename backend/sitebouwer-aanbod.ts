// AANBOD-001 — вітрина товарів та послуг у SiteBouwer без окремого магазину або кошика.
import { isTrustedProxyIp } from './aanmelden-methoden';
// Захищені маршрути власника `/api/owner/sitebouwer/aanbod/*` (FORCE RLS за (user_id, ruimte))
// та публічні маршрути `/api/vitrine/aanbod/{lijst,bestellen}` з прямим мостом у CRM і бронювання `/afspraak/<slug>`.
import { createHash, randomUUID } from 'node:crypto';
import { error, json } from '../server/platform';
import { auditToevoegen } from '../server/platform/audit';
import { rateLimit } from '../server/platform/beveiliging';
import { getPool } from '../server/platform/pg';
import { alsGebruiker } from './ai-toestemmingen';
import { SERVICE_HOSTS } from './deployment-identiteit';
import { registreerEcosysteemKoppeling } from './ecosysteem-koppelingen';
import { Klantfout } from './klantrelatiebeheer-invoer';
import { leesKlantgegevens, schrijfKlantopdracht } from './klantrelatiebeheer-opslag';
import { meld } from './melder';
import { slaGebeurtenisOp } from './meldingen-ecosysteem';
import { gegevensRuimteVeilig } from './ruimte-scheiding';
import { SiteBouwerFout, type SiteBouwerOpslag } from './sitebouwer-opslag';
import { canoniekDomein } from '../shared/domein-idna';
import { veiligeMrUriId, type EcosysteemRuimte } from '../shared/ecosysteem-uri';
import type { Lade } from '../shared/ruimte-scheiding';
import {
  bouwAfspraakHrefVoorAanbod,
  formatteerAanbodPrijs,
  valideerAanbodBestelling,
  valideerAanbodInvoer,
  type AanbodBestelDoel,
  type AanbodKaartInvoer,
  type AanbodKaartItem,
  type AanbodSoort,
} from '../shared/sitebouwer-aanbod-model';
import { normaliseerSlug } from '../shared/sitebouwer-model';

type SessionOk = {
  user: { id: string; email?: string; role?: string; name?: string };
  service?: string;
};
type RequireSession = (event: Record<string, unknown>, body: unknown) => Promise<SessionOk | { errorCode: string }>;
type Ctx = { event: Record<string, unknown>; body: unknown };
type Q = Parameters<Parameters<typeof alsGebruiker>[1]>[0];

export interface PubliekeAanbodContext {
  siteId: string;
  siteSlug: string;
  ownerUserId: string;
  ruimte: EcosysteemRuimte;
}

export interface SiteBouwerAanbodOpslag {
  lijstItems(lade: Lade, siteId: string): Promise<AanbodKaartItem[]>;
  haalItem(lade: Lade, siteId: string, itemId: string): Promise<AanbodKaartItem | null>;
  slaItemOp(lade: Lade, siteId: string, invoer: AanbodKaartInvoer & { id?: string }): Promise<AanbodKaartItem>;
  verwijderItem(lade: Lade, siteId: string, itemId: string): Promise<boolean>;
  haalPubliekeLijst(invoer: { siteId?: string; siteSlug?: string; host?: string }): Promise<(PubliekeAanbodContext & { items: AanbodKaartItem[] }) | null>;
  haalPubliekItemVoorBestelling(invoer: {
    siteId?: string;
    siteSlug?: string;
    host?: string;
    itemId?: string;
    itemSlug?: string;
  }): Promise<(PubliekeAanbodContext & { item: AanbodKaartItem }) | null>;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID_RE.test(v.trim());
const kloon = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const bObj = (b: unknown): Record<string, unknown> => (b && typeof b === 'object' && !Array.isArray(b) ? (b as Record<string, unknown>) : {});

function deterministischeUuid(zaad: string): string {
  const hex = createHash('sha256').update(zaad).digest('hex');
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `4${hex.slice(13, 16)}`,
    `8${hex.slice(17, 20)}`,
    hex.slice(20, 32),
  ].join('-');
}

function normaliseerHost(raw: unknown): string {
  const zonderPoort = String(raw || '').trim().toLowerCase().split(':')[0];
  const c = canoniekDomein(zonderPoort, { minLabels: 2, systeemToestaan: true });
  return c.ok ? c.ascii : zonderPoort;
}

function mapAanbodRij(r: Record<string, unknown>): AanbodKaartItem {
  return {
    id: String(r.id),
    siteId: String(r.site_id),
    slug: String(r.slug),
    titel: String(r.titel),
    samenvatting: String(r.samenvatting ?? ''),
    soort: (r.soort === 'product' ? 'product' : 'dienst') as AanbodSoort,
    prijsCent: Number(r.prijs_cent ?? 0),
    valuta: String(r.valuta ?? 'EUR'),
    bestelDoel: (r.bestel_doel === 'afspraak' ? 'afspraak' : 'crm') as AanbodBestelDoel,
    afspraakSlug: String(r.afspraak_slug ?? ''),
    actief: r.actief !== false,
    volgorde: Number(r.volgorde ?? 0),
    aangemaaktOp: r.aangemaakt_op instanceof Date ? r.aangemaakt_op.toISOString() : r.aangemaakt_op ? String(r.aangemaakt_op) : undefined,
    bijgewerktOp: r.bijgewerkt_op instanceof Date ? r.bijgewerkt_op.toISOString() : r.bijgewerkt_op ? String(r.bijgewerkt_op) : undefined,
  };
}

async function metLade<T>(lade: Lade, werk: (q: Q) => Promise<T>): Promise<T> {
  return alsGebruiker(lade.userId, async (q) => {
    await q("SELECT set_config('app.ruimte', $1, true)", [lade.ruimte]);
    return werk(q);
  });
}

/** Сховище карток вітрини в пам’яті з ізоляцією за (userId, ruimte) — для швидких модульних тестів. */
export function geheugenSiteBouwerAanbodOpslag(siteOpslag?: SiteBouwerOpslag): SiteBouwerAanbodOpslag {
  type OpgeslagenItem = AanbodKaartItem & { ownerUserId: string; ruimte: EcosysteemRuimte; siteSlug?: string };
  const items = new Map<string, OpgeslagenItem>();
  const sleutel = (l: Lade) => `${l.userId}::${l.ruimte}`;

  const controleerEigenaar = async (lade: Lade, siteId: string) => {
    if (!siteOpslag) return { siteSlug: '' };
    const geladen = await siteOpslag.laadSite(lade, siteId);
    if (!geladen) throw new SiteBouwerFout('SITE_NIET_GEVONDEN', 404);
    return { siteSlug: geladen.doc.site.slug };
  };

  const vindPubliekeSite = async (invoer: { siteId?: string; siteSlug?: string; host?: string }): Promise<PubliekeAanbodContext | null> => {
    if (siteOpslag && invoer.siteSlug) {
      const doc = await siteOpslag.haalGepubliceerdeSiteOpSlug(invoer.siteSlug).catch(() => null);
      if (doc) {
        const bestaand = [...items.values()].find((it) => it.siteId === doc.site.id);
        return {
          siteId: doc.site.id,
          siteSlug: doc.site.slug,
          ownerUserId: bestaand?.ownerUserId ?? 'eigenaar',
          ruimte: bestaand?.ruimte ?? 'prive',
        };
      }
      return null;
    }
    const opgeslagen = [...items.values()].find((it) =>
      (invoer.siteId && it.siteId === invoer.siteId) || (invoer.siteSlug && it.siteSlug === invoer.siteSlug),
    );
    if (!opgeslagen) return null;
    if (siteOpslag) {
      const pub = await siteOpslag.haalGepubliceerdeSiteOpSlug(opgeslagen.siteSlug || '').catch(() => null);
      if (!pub) return null;
    }
    return {
      siteId: opgeslagen.siteId,
      siteSlug: opgeslagen.siteSlug || '',
      ownerUserId: opgeslagen.ownerUserId,
      ruimte: opgeslagen.ruimte,
    };
  };

  return {
    async lijstItems(lade, siteId) {
      if (siteOpslag) await controleerEigenaar(lade, siteId);
      const k = sleutel(lade);
      return [...items.values()]
        .filter((it) => `${it.ownerUserId}::${it.ruimte}` === k && it.siteId === siteId)
        .sort((a, b) => a.volgorde - b.volgorde || (a.aangemaaktOp || '').localeCompare(b.aangemaaktOp || ''))
        .map(({ ownerUserId: _o, ruimte: _r, siteSlug: _sl, ...rest }) => kloon(rest));
    },

    async haalItem(lade, siteId, itemId) {
      const it = items.get(itemId);
      if (!it || it.ownerUserId !== lade.userId || it.ruimte !== lade.ruimte || it.siteId !== siteId) return null;
      const { ownerUserId: _o, ruimte: _r, siteSlug: _sl, ...rest } = it;
      return kloon(rest);
    },

    async slaItemOp(lade, siteId, invoer) {
      const { siteSlug } = await controleerEigenaar(lade, siteId);
      const val = valideerAanbodInvoer(invoer);
      if (!val.ok) throw new SiteBouwerFout(val.code, 400, val.fouten);

      const ruimte: EcosysteemRuimte = lade.ruimte === 'technisch' ? 'technisch' : 'prive';
      const nu = new Date().toISOString();

      if (invoer.id) {
        const bestaand = items.get(invoer.id);
        if (!bestaand || bestaand.ownerUserId !== lade.userId || bestaand.ruimte !== ruimte || bestaand.siteId !== siteId) {
          throw new SiteBouwerFout('AANBOD_ITEM_NIET_GEVONDEN', 404);
        }
        const dup = [...items.values()].some((x) => x.siteId === siteId && x.slug === val.waarde.slug && x.id !== bestaand.id);
        if (dup) throw new SiteBouwerFout('AANBOD_SLUG_BEZET', 409);
        const bijgewerkt: OpgeslagenItem = {
          ...bestaand,
          ...val.waarde,
          siteSlug: siteSlug || bestaand.siteSlug,
          bijgewerktOp: nu,
        };
        items.set(bestaand.id, bijgewerkt);
        const { ownerUserId: _o, ruimte: _r, siteSlug: _sl, ...uit } = bijgewerkt;
        return kloon(uit);
      }

      const dup = [...items.values()].some((x) => x.siteId === siteId && x.slug === val.waarde.slug);
      if (dup) throw new SiteBouwerFout('AANBOD_SLUG_BEZET', 409);
      const id = randomUUID();
      const nieuw: OpgeslagenItem = {
        id,
        siteId,
        ...val.waarde,
        ownerUserId: lade.userId,
        ruimte,
        siteSlug,
        aangemaaktOp: nu,
        bijgewerktOp: nu,
      };
      items.set(id, nieuw);
      const { ownerUserId: _o, ruimte: _r, siteSlug: _sl, ...uit } = nieuw;
      return kloon(uit);
    },

    async verwijderItem(lade, siteId, itemId) {
      const it = items.get(itemId);
      if (!it || it.ownerUserId !== lade.userId || it.ruimte !== lade.ruimte || it.siteId !== siteId) return false;
      items.delete(itemId);
      return true;
    },

    async haalPubliekeLijst(invoer) {
      const ctx = await vindPubliekeSite(invoer);
      if (!ctx) return null;
      const lijst = [...items.values()]
        .filter((it) => it.siteId === ctx.siteId && it.actief)
        .sort((a, b) => a.volgorde - b.volgorde)
        .map(({ ownerUserId: _o, ruimte: _r, siteSlug: _sl, ...rest }) => kloon(rest));
      return { ...ctx, items: lijst };
    },

    async haalPubliekItemVoorBestelling(invoer) {
      const lijstRes = await this.haalPubliekeLijst(invoer);
      if (!lijstRes) return null;
      const gevonden = lijstRes.items.find((it) =>
        (invoer.itemId && it.id === invoer.itemId) || (invoer.itemSlug && it.slug === invoer.itemSlug),
      );
      if (!gevonden) return null;
      return {
        siteId: lijstRes.siteId,
        siteSlug: lijstRes.siteSlug,
        ownerUserId: lijstRes.ownerUserId,
        ruimte: lijstRes.ruimte,
        item: gevonden,
      };
    },
  };
}

/** Основне сховище PostgreSQL (FORCE RLS для власника, системний пул для публічної вітрини). */
export const pgSiteBouwerAanbodOpslag: SiteBouwerAanbodOpslag = {
  async lijstItems(lade, siteId) {
    if (!isUuid(siteId)) return [];
    return metLade(lade, async (q) => {
      const { rows } = await q(
        `SELECT * FROM app.sitebouwer_aanbod_items
         WHERE site_id = $1::uuid AND user_id = $2 AND ruimte = $3
         ORDER BY volgorde ASC, aangemaakt_op ASC`,
        [siteId, lade.userId, lade.ruimte],
      );
      return rows.map(mapAanbodRij);
    });
  },

  async haalItem(lade, siteId, itemId) {
    if (!isUuid(siteId) || !isUuid(itemId)) return null;
    return metLade(lade, async (q) => {
      const row = (await q(
        `SELECT * FROM app.sitebouwer_aanbod_items
         WHERE id = $1::uuid AND site_id = $2::uuid AND user_id = $3 AND ruimte = $4
         LIMIT 1`,
        [itemId, siteId, lade.userId, lade.ruimte],
      )).rows[0];
      return row ? mapAanbodRij(row) : null;
    });
  },

  async slaItemOp(lade, siteId, invoer) {
    if (!isUuid(siteId)) throw new SiteBouwerFout('SITE_NIET_GEVONDEN', 404);
    const val = valideerAanbodInvoer(invoer);
    if (!val.ok) throw new SiteBouwerFout(val.code, 400, val.fouten);

    return metLade(lade, async (q) => {
      const eigenaar = (await q(
        `SELECT 1 FROM app.sitebouwer_sites WHERE id = $1::uuid AND user_id = $2 AND ruimte = $3 LIMIT 1`,
        [siteId, lade.userId, lade.ruimte],
      )).rows[0];
      if (!eigenaar) throw new SiteBouwerFout('SITE_NIET_GEVONDEN', 404);

      try {
        if (isUuid(invoer.id)) {
          const upd = (await q(
            `UPDATE app.sitebouwer_aanbod_items
             SET slug = $5,
                 titel = $6,
                 samenvatting = $7,
                 soort = $8,
                 prijs_cent = $9,
                 valuta = $10,
                 bestel_doel = $11,
                 afspraak_slug = $12,
                 actief = $13,
                 volgorde = $14,
                 bijgewerkt_op = now()
             WHERE id = $1::uuid AND site_id = $2::uuid AND user_id = $3 AND ruimte = $4
             RETURNING *`,
            [
              invoer.id.trim(),
              siteId,
              lade.userId,
              lade.ruimte,
              val.waarde.slug,
              val.waarde.titel,
              val.waarde.samenvatting,
              val.waarde.soort,
              val.waarde.prijsCent,
              val.waarde.valuta,
              val.waarde.bestelDoel,
              val.waarde.afspraakSlug,
              val.waarde.actief,
              val.waarde.volgorde,
            ],
          )).rows[0];
          if (!upd) throw new SiteBouwerFout('AANBOD_ITEM_NIET_GEVONDEN', 404);
          return mapAanbodRij(upd);
        }

        const ins = (await q(
          `INSERT INTO app.sitebouwer_aanbod_items (
            user_id, ruimte, site_id, slug, titel, samenvatting, soort, prijs_cent, valuta, bestel_doel, afspraak_slug, actief, volgorde
          ) VALUES ($1, $2, $3::uuid, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
          RETURNING *`,
          [
            lade.userId,
            lade.ruimte,
            siteId,
            val.waarde.slug,
            val.waarde.titel,
            val.waarde.samenvatting,
            val.waarde.soort,
            val.waarde.prijsCent,
            val.waarde.valuta,
            val.waarde.bestelDoel,
            val.waarde.afspraakSlug,
            val.waarde.actief,
            val.waarde.volgorde,
          ],
        )).rows[0];
        return mapAanbodRij(ins);
      } catch (err) {
        if ((err as { code?: string })?.code === '23505') {
          throw new SiteBouwerFout('AANBOD_SLUG_BEZET', 409);
        }
        throw err;
      }
    });
  },

  async verwijderItem(lade, siteId, itemId) {
    if (!isUuid(siteId) || !isUuid(itemId)) return false;
    return metLade(lade, async (q) => {
      const res = await q(
        `DELETE FROM app.sitebouwer_aanbod_items WHERE id = $1::uuid AND site_id = $2::uuid AND user_id = $3 AND ruimte = $4`,
        [itemId, siteId, lade.userId, lade.ruimte],
      );
      return (res.rowCount ?? 0) > 0;
    });
  },

  async haalPubliekeLijst(invoer) {
    const sys = getPool('systeem');
    let siteRow: Record<string, unknown> | undefined;
    if (isUuid(invoer.siteId)) {
      siteRow = (await sys.query(
        `SELECT id, slug, user_id, ruimte FROM app.sitebouwer_sites WHERE id = $1::uuid AND status = 'gepubliceerd' LIMIT 1`,
        [invoer.siteId.trim()],
      )).rows[0];
    } else if (invoer.siteSlug?.trim()) {
      siteRow = (await sys.query(
        `SELECT id, slug, user_id, ruimte FROM app.sitebouwer_sites WHERE slug = $1 AND status = 'gepubliceerd' LIMIT 1`,
        [normaliseerSlug(invoer.siteSlug)],
      )).rows[0];
    } else if (invoer.host?.trim()) {
      const host = normaliseerHost(invoer.host);
      if (host) {
        siteRow = (await sys.query(
          `SELECT s.id, s.slug, s.user_id, s.ruimte
           FROM app.sitebouwer_domein_koppelingen k
           JOIN app.sitebouwer_sites s ON s.id = k.site_id
           WHERE k.domein_host = $1 AND k.status = 'actief' AND s.status = 'gepubliceerd'
           LIMIT 1`,
          [host],
        )).rows[0];
      }
    }
    if (!siteRow) return null;

    const itemRows = (await sys.query(
      `SELECT * FROM app.sitebouwer_aanbod_items
       WHERE site_id = $1::uuid AND actief = true
       ORDER BY volgorde ASC, aangemaakt_op ASC
       LIMIT 200`,
      [siteRow.id],
    )).rows;

    return {
      siteId: String(siteRow.id),
      siteSlug: String(siteRow.slug),
      ownerUserId: String(siteRow.user_id),
      ruimte: siteRow.ruimte === 'technisch' ? 'technisch' : 'prive',
      items: itemRows.map(mapAanbodRij),
    };
  },

  async haalPubliekItemVoorBestelling(invoer) {
    const lijstRes = await this.haalPubliekeLijst(invoer);
    if (!lijstRes) return null;
    const item = lijstRes.items.find((it) =>
      (invoer.itemId && it.id === invoer.itemId) || (invoer.itemSlug && it.slug === invoer.itemSlug),
    );
    if (!item) return null;
    return {
      siteId: lijstRes.siteId,
      siteSlug: lijstRes.siteSlug,
      ownerUserId: lijstRes.ownerUserId,
      ruimte: lijstRes.ruimte,
      item,
    };
  },
};

// ---------------------------------------------------------------------------
// Захищені маршрути власника: /api/owner/sitebouwer/aanbod/*
// ---------------------------------------------------------------------------

export interface SiteBouwerAanbodRouteDeps {
  requireSession: RequireSession;
  vlagAan: (user: { id: string }) => Promise<boolean>;
  opslag?: SiteBouwerAanbodOpslag;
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

export function createSiteBouwerAanbodRoutes(deps: SiteBouwerAanbodRouteDeps) {
  const opslag = deps.opslag ?? pgSiteBouwerAanbodOpslag;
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
            messageUk: 'Вітрину товарів і послуг (sitebouwer-aanbod-v1) ще не ввімкнено.',
            messageNl: 'Aanbodkaarten in SiteBouwer (sitebouwer-aanbod-v1) zijn nog niet ingeschakeld.',
          },
          403,
        ),
      };
    }
    const lim = await rlFn(`sitebouwer:aanbod:${sleutelLimiet}:${auth.user.id}`, maxPerMin, 60);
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
    'POST /api/owner/sitebouwer/aanbod/lijst': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'lijst', 120);
      if ('fout' in r) return r.fout;
      try {
        const siteId = String(r.body.siteId || '').trim();
        if (!siteId) return json({ ok: false, error: 'SITE_ID_ONTBREEKT' }, 400);
        const items = await opslag.lijstItems(r.lade, siteId);
        return json({ ok: true, ruimte: r.lade.ruimte, items });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/aanbod/opslaan': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'opslaan', 60);
      if ('fout' in r) return r.fout;
      try {
        const siteId = String(r.body.siteId || '').trim();
        if (!siteId) return json({ ok: false, error: 'SITE_ID_ONTBREEKT' }, 400);
        const item = await opslag.slaItemOp(r.lade, siteId, {
          id: typeof r.body.id === 'string' ? r.body.id : undefined,
          slug: typeof r.body.slug === 'string' ? r.body.slug : undefined,
          titel: String(r.body.titel || ''),
          samenvatting: typeof r.body.samenvatting === 'string' ? r.body.samenvatting : undefined,
          soort: r.body.soort === 'product' ? 'product' : 'dienst',
          prijsCent: typeof r.body.prijsCent === 'number' ? r.body.prijsCent : Number(r.body.prijsCent || 0),
          valuta: typeof r.body.valuta === 'string' ? r.body.valuta : 'EUR',
          bestelDoel: r.body.bestelDoel === 'afspraak' ? 'afspraak' : 'crm',
          afspraakSlug: typeof r.body.afspraakSlug === 'string' ? r.body.afspraakSlug : undefined,
          actief: r.body.actief !== false,
          volgorde: typeof r.body.volgorde === 'number' ? r.body.volgorde : Number(r.body.volgorde || 0),
        });
        await audit(r.auth.user.id, 'owner.sitebouwer.aanbod.opgeslagen', r.lade, {
          siteId,
          itemId: item.id,
          slug: item.slug,
          bestelDoel: item.bestelDoel,
        });
        return json({ ok: true, item });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/aanbod/verwijderen': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'verwijderen', 40);
      if ('fout' in r) return r.fout;
      try {
        const siteId = String(r.body.siteId || '').trim();
        const itemId = String(r.body.itemId || '').trim();
        if (!siteId || !itemId) return json({ ok: false, error: 'ONGELDIGE_INVOER' }, 400);
        const gewist = await opslag.verwijderItem(r.lade, siteId, itemId);
        if (gewist) {
          await audit(r.auth.user.id, 'owner.sitebouwer.aanbod.verwijderd', r.lade, { siteId, itemId });
        }
        return json({ ok: gewist });
      } catch (e) { return afhandelen(e); }
    }],
  };
}

// ---------------------------------------------------------------------------
// Публічні маршрути вітрини: /api/vitrine/aanbod/lijst та POST /api/vitrine/aanbod/bestellen
// ---------------------------------------------------------------------------

function haalClientIp(event: Record<string, unknown>): string {
  const headers = (event.headers || {}) as Record<string, string | undefined>;
  const h = (naam: string) => String(headers[naam] || headers[naam.toLowerCase()] || headers[naam.toUpperCase()] || '');
  const rc = (event.requestContext || {}) as { http?: { sourceIp?: string } };
  const sourceIp = String(rc.http?.sourceIp || '').trim();
  if (isTrustedProxyIp(sourceIp)) {
    const cf = h('cf-connecting-ip').trim();
    if (cf) return cf.replace(/^::ffff:/, '');
    const xffParts = h('x-forwarded-for').split(',').map((s) => s.trim()).filter(Boolean);
    const rightMost = xffParts.length ? xffParts[xffParts.length - 1] : '';
    if (rightMost) return rightMost.replace(/^::ffff:/, '');
  }
  return sourceIp.replace(/^::ffff:/, '') || 'onbekend';
}

function haalHostUitEvent(event: Record<string, unknown>): string {
  const headers = (event.headers || {}) as Record<string, string | undefined>;
  return String(headers.host || headers.Host || '').trim();
}

export interface AanbodCrmVerbinding {
  maakOfKoppelBestelling: (params: {
    lade: Lade;
    item: AanbodKaartItem;
    siteId: string;
    siteSlug: string;
    klant: {
      naam: string;
      email: string;
      telefoon: string;
      organisatie: string;
      opmerking: string;
    };
    bestelSleutel: string;
  }) => Promise<{ klantId: string; kansId: string; bestaandKlant: boolean }>;
}

export function maakStandaardCrmVerbinding(
  crmDeps: {
    leesKlantgegevensFn?: typeof leesKlantgegevens;
    schrijfKlantopdrachtFn?: typeof schrijfKlantopdracht;
  } = {},
): AanbodCrmVerbinding {
  const leesGegevens = crmDeps.leesKlantgegevensFn ?? leesKlantgegevens;
  const schrijfOpdracht = crmDeps.schrijfKlantopdrachtFn ?? schrijfKlantopdracht;

  return {
    async maakOfKoppelBestelling({ lade, item, klant, bestelSleutel }) {
      const gegevens = await leesGegevens(lade);
      const mailNorm = klant.email.trim().toLowerCase();
      const naamNorm = klant.naam.trim().toLowerCase();
      const gevonden = mailNorm
        ? gegevens.klanten.find((k) => String(k.mail || '').trim().toLowerCase() === mailNorm)
        : gegevens.klanten.find((k) => k.naam.trim().toLowerCase() === naamNorm);

      let klantId: string;
      let bestaandKlant = false;
      if (gevonden) {
        klantId = gevonden.id;
        bestaandKlant = true;
      } else {
        const klantUitkomst = await schrijfOpdracht(lade, 'klant', {
          sleutel: deterministischeUuid(`aanbod:klant:${bestelSleutel}`),
          naam: klant.naam,
          organisatie: klant.organisatie,
          mail: klant.email,
          telefoon: klant.telefoon,
        });
        klantId = klantUitkomst.id;
      }

      const soortLabel = item.soort === 'product' ? 'Товар' : 'Послуга';
      const kansUitkomst = await schrijfOpdracht(lade, 'kans', {
        sleutel: deterministischeUuid(`aanbod:kans:${bestelSleutel}`),
        klantId,
        titel: `${item.titel} (${soortLabel})`.slice(0, 240),
        centen: Math.max(0, Math.round(item.prijsCent)),
        fase: 'aanvraag',
      });

      const notitieDelen = [
        `Замовлення з вітрини: ${item.titel} (${formatteerAanbodPrijs(item.prijsCent, item.valuta, 'uk')})`,
        klant.opmerking ? `Коментар: ${klant.opmerking}` : '',
      ].filter(Boolean).join('\n');

      await schrijfOpdracht(lade, 'contact', {
        sleutel: deterministischeUuid(`aanbod:contact:${bestelSleutel}`),
        klantId,
        kansId: kansUitkomst.id,
        kanaal: 'website',
        richting: 'in',
        tekst: notitieDelen,
        minuten: 0,
      });

      return { klantId, kansId: kansUitkomst.id, bestaandKlant };
    },
  };
}

const standaardCrmVerbinding: AanbodCrmVerbinding = maakStandaardCrmVerbinding();

export interface PubliekeAanbodDeps {
  opslag?: SiteBouwerAanbodOpslag;
  rateLimitFn?: typeof rateLimit;
  auditFn?: typeof auditToevoegen;
  vlagPubliekAan?: () => Promise<boolean>;
  crmVerbinding?: AanbodCrmVerbinding;
  koppelingFn?: typeof registreerEcosysteemKoppeling;
  gebeurtenisFn?: typeof slaGebeurtenisOp;
  meldFn?: typeof meld;
}

/** Публічний список активних карток вітрини (`GET` або `POST /api/vitrine/aanbod/lijst`). */
export async function behandelPubliekeAanbodLijst(
  ctx: Ctx,
  deps: Pick<PubliekeAanbodDeps, 'opslag' | 'rateLimitFn' | 'vlagPubliekAan'> = {},
) {
  if (deps.vlagPubliekAan) {
    const aan = await deps.vlagPubliekAan().catch(() => false);
    if (!aan) return json({ ok: false, error: 'VLAG_UIT' }, 403);
  }
  const rlFn = deps.rateLimitFn ?? rateLimit;
  const ipHash = createHash('sha256').update(haalClientIp(ctx.event)).digest('hex').slice(0, 24);
  const lim = await rlFn(`vitrine:aanbod-lijst:${ipHash}`, 90, 60);
  if (!lim.ok) {
    return json({ ok: false, error: 'RATE_LIMITED', retryAfter: lim.retryAfter }, 429);
  }

  const body = bObj(ctx.body);
  const qs = bObj(ctx.event.queryStringParameters);
  const siteId = typeof body.siteId === 'string' ? body.siteId : typeof qs.siteId === 'string' ? qs.siteId : undefined;
  const siteSlug = typeof body.siteSlug === 'string' ? body.siteSlug : typeof qs.siteSlug === 'string' ? qs.siteSlug : undefined;
  const host = typeof body.host === 'string' ? body.host : haalHostUitEvent(ctx.event);

  const opslag = deps.opslag ?? pgSiteBouwerAanbodOpslag;
  const res = await opslag.haalPubliekeLijst({ siteId, siteSlug, host });
  if (!res) {
    return json({ ok: false, error: 'AANBOD_SITE_NIET_GEVONDEN' }, 404);
  }
  return json({
    ok: true,
    siteId: res.siteId,
    siteSlug: res.siteSlug,
    items: res.items,
  });
}

/**
 * Публічна дія «Замовити / Bestellen» (`POST /api/vitrine/aanbod/bestellen`):
 * - для `bestelDoel = 'crm'`: створює/знаходить картку клієнта + угоду `verkoopkans` ('aanvraag'), фіксує зв’язок у `ecosysteem_koppelingen`,
 *   подію `vitrine.aanbod.bestelling` та `meld(...)` із переходом у `/klanten?klant=...`;
 * - для `bestelDoel = 'afspraak'`: повертає безпечний перехід `afspraakHref: '/afspraak/' + afspraakSlug + '?aanbod=' + item.slug`
 *   і попередньо фіксує зацікавленість/сповіщення.
 */
export async function behandelPubliekeAanbodBestelling(
  ctx: Ctx,
  deps: PubliekeAanbodDeps = {},
) {
  if (deps.vlagPubliekAan) {
    const aan = await deps.vlagPubliekAan().catch(() => false);
    if (!aan) return json({ ok: false, error: 'VLAG_UIT' }, 403);
  }

  const opslag = deps.opslag ?? pgSiteBouwerAanbodOpslag;
  const rlFn = deps.rateLimitFn ?? rateLimit;
  const auditFn = deps.auditFn ?? auditToevoegen;
  const crmVerbinding = deps.crmVerbinding ?? standaardCrmVerbinding;
  const koppelingFn = deps.koppelingFn ?? registreerEcosysteemKoppeling;
  const gebeurtenisFn = deps.gebeurtenisFn ?? slaGebeurtenisOp;

  const body = bObj(ctx.body);
  const ipHash = createHash('sha256').update(haalClientIp(ctx.event)).digest('hex').slice(0, 24);
  const sleutelLimiet = String(body.itemId || body.itemSlug || 'algemeen').slice(0, 64);

  const ipLim = await rlFn(`vitrine:aanbod-bestellen-ip:${ipHash}`, 30, 60);
  if (!ipLim.ok) {
    return json({ ok: false, error: 'RATE_LIMITED', retryAfter: ipLim.retryAfter }, 429);
  }
  const lim = await rlFn(`vitrine:aanbod-bestellen:${ipHash}:${sleutelLimiet}`, 15, 60);
  if (!lim.ok) {
    return json({ ok: false, error: 'RATE_LIMITED', retryAfter: lim.retryAfter }, 429);
  }

  const hp = String(body.honeypot ?? body.website ?? body._hp ?? '').trim();
  if (hp) {
    return json({ ok: false, error: 'HONEYPOT_GETRIGGERD' }, 400);
  }

  const gevonden = await opslag.haalPubliekItemVoorBestelling({
    siteId: typeof body.siteId === 'string' ? body.siteId : undefined,
    siteSlug: typeof body.siteSlug === 'string' ? body.siteSlug : undefined,
    host: typeof body.host === 'string' ? body.host : haalHostUitEvent(ctx.event),
    itemId: typeof body.itemId === 'string' ? body.itemId : undefined,
    itemSlug: typeof body.itemSlug === 'string' ? body.itemSlug : undefined,
  });

  if (!gevonden) {
    return json({ ok: false, error: 'AANBOD_ITEM_NIET_GEVONDEN' }, 404);
  }

  const { siteId, siteSlug, ownerUserId, ruimte, item } = gevonden;
  const lade: Lade = { userId: ownerUserId, ruimte };
  const bestelSleutel = typeof body.idempotentieSleutel === 'string' && body.idempotentieSleutel.trim()
    ? body.idempotentieSleutel.trim().slice(0, 120)
    : randomUUID();

  // 1) Гілка бронювання (підзадача A): безшовний 1-клік перехід на /afspraak/<slug>?aanbod=<item.slug>
  if (item.bestelDoel === 'afspraak') {
    const afspraakHref = bouwAfspraakHrefVoorAanbod(item);
    if (!afspraakHref) {
      return json({ ok: false, error: 'AFSPRAAK_SLUG_ONGELDIG' }, 400);
    }

    const titel = `Зацікавленість у записі: ${item.titel}`;
    const bericht = `Відвідувач перейшов до бронювання за позицією «${item.titel}» (${afspraakHref}).`;

    await gebeurtenisFn(lade, {
      externeSleutel: `vitrine:aanbod:afspraak:${item.id}:${bestelSleutel}`,
      kanaal: 'app',
      subdomein: 'hub',
      bron: 'vitrine.aanbod.bestelling',
      soort: 'vitrine.aanbod.bestelling',
      ernst: 'info',
      titel,
      bericht,
      contextLabel: 'SiteBouwer · Вітрина',
      link: `https://${SERVICE_HOSTS.hub}/sites`,
      acties: [
        {
          id: 'open-sites',
          labelUk: 'Відкрити сайти',
          labelNl: 'Sites openen',
          soort: 'navigeer',
          href: `https://${SERVICE_HOSTS.hub}/sites`,
        },
      ],
      meta: {
        siteId,
        siteSlug,
        itemId: item.id,
        itemSlug: item.slug,
        bestelDoel: 'afspraak',
        afspraakHref,
      },
    }).catch(() => undefined);

    await auditFn({
      ownerId: ownerUserId,
      actorId: 'vitrine-bezoeker',
      action: 'vitrine.aanbod.afspraak_doorverwezen',
      type: 'sitebouwer',
      result: 'success',
      details: { siteId, siteSlug, itemId: item.id, itemSlug: item.slug, afspraakHref, ruimte },
    }).catch(() => undefined);

    return json({
      ok: true,
      doel: 'afspraak',
      item: {
        id: item.id,
        slug: item.slug,
        titel: item.titel,
        soort: item.soort,
        prijsCent: item.prijsCent,
        valuta: item.valuta,
      },
      afspraakHref,
    });
  }

  // 2) Гілка CRM: перевіряємо дані замовника та створюємо/знаходимо клієнта + угоду verkoopkans ('aanvraag')
  const val = valideerAanbodBestelling(body);
  if (!val.ok) {
    return json({ ok: false, error: val.code, details: val.fouten }, 400);
  }

  let crmStatus: 'aangemaakt' | 'wacht_op_kluis' = 'aangemaakt';
  let klantId = '';
  let kansId = '';
  let bestaandKlant = false;

  try {
    const crmRes = await crmVerbinding.maakOfKoppelBestelling({
      lade,
      item,
      siteId,
      siteSlug,
      klant: {
        naam: val.waarde.klantNaam,
        email: val.waarde.klantEmail,
        telefoon: val.waarde.klantTelefoon,
        organisatie: val.waarde.organisatie,
        opmerking: val.waarde.opmerking,
      },
      bestelSleutel,
    });
    klantId = crmRes.klantId;
    kansId = crmRes.kansId;
    bestaandKlant = crmRes.bestaandKlant;
  } catch (err) {
    const code = err instanceof Klantfout ? err.code : String((err as { code?: string })?.code || '');
    if (code === 'SLEUTELKLUIS_GESLOTEN' || code === 'KLANT_SLEUTELKLUIS_NODIG') {
      crmStatus = 'wacht_op_kluis';
    } else if (err instanceof Klantfout) {
      return json({ ok: false, error: err.code }, err.status);
    } else {
      throw err;
    }
  }

  if (klantId) {
    await koppelingFn(lade, {
      bron: { dienst: 'crm', soort: 'aanbod', id: veiligeMrUriId(item.id) },
      doel: { dienst: 'crm', soort: 'klant', id: veiligeMrUriId(klantId) },
      relatie: 'gemaakt_uit',
      titel: item.titel,
      metadata: {
        siteId,
        siteSlug,
        itemSlug: item.slug,
        kansId,
        prijsCent: item.prijsCent,
        valuta: item.valuta,
      },
      idempotentieSleutel: `aanbod:${item.id}:klant:${klantId}:kans:${kansId || bestelSleutel}`,
    }).catch(() => undefined);
  }

  const klantHref = klantId ? `/klanten?klant=${encodeURIComponent(klantId)}` : '/klanten';
  const crmAbsUrl = `https://${SERVICE_HOSTS.crm}${klantHref}`;
  const prijsLabel = formatteerAanbodPrijs(item.prijsCent, item.valuta, 'uk');
  const contactSamenvatting = [
    val.waarde.klantEmail ? `Пошта: ${val.waarde.klantEmail}` : '',
    val.waarde.klantTelefoon ? `Тел.: ${val.waarde.klantTelefoon}` : '',
    val.waarde.organisatie ? `Орг.: ${val.waarde.organisatie}` : '',
    val.waarde.opmerking ? `Коментар: ${val.waarde.opmerking}` : '',
  ].filter(Boolean).join(' · ');
  const meldingTitel = `Нове замовлення з вітрини: ${item.titel}`;
  const meldingBericht = crmStatus === 'aangemaakt'
    ? `${val.waarde.klantNaam} замовив(ла) «${item.titel}» (${prijsLabel}). Картку та угоду створено в CRM.`
    : `${val.waarde.klantNaam} замовив(ла) «${item.titel}» (${prijsLabel}). Сховище ключів зачинене — відкрийте ключ, щоб зберегти в CRM.${contactSamenvatting ? ` ${contactSamenvatting}` : ''}`;

  await gebeurtenisFn(lade, {
    externeSleutel: `vitrine:aanbod:crm:${item.id}:${bestelSleutel}`,
    kanaal: 'app',
    subdomein: 'hub',
    bron: 'vitrine.aanbod.bestelling',
    soort: 'vitrine.aanbod.bestelling',
    ernst: 'info',
    titel: meldingTitel,
    bericht: meldingBericht,
    contextLabel: 'SiteBouwer · CRM',
    link: crmAbsUrl,
    acties: [
      {
        id: 'open-crm-klant',
        labelUk: 'Відкрити в CRM',
        labelNl: 'Openen in CRM',
        soort: 'navigeer',
        href: crmAbsUrl,
      },
    ],
    meta: {
      siteId,
      siteSlug,
      itemId: item.id,
      itemSlug: item.slug,
      bestelDoel: 'crm',
      crmStatus,
      klantId,
      kansId,
      klantHref,
      prijsCent: item.prijsCent,
      valuta: item.valuta,
      ...(crmStatus === 'wacht_op_kluis'
        ? {
            wachtendeAanvraag: {
              klantNaam: val.waarde.klantNaam,
              klantEmail: val.waarde.klantEmail,
              klantTelefoon: val.waarde.klantTelefoon,
              organisatie: val.waarde.organisatie,
              opmerking: val.waarde.opmerking,
              bronPad: val.waarde.bronPad,
            },
          }
        : {}),
    },
  }).catch(() => undefined);

  await (deps.meldFn
    ? deps.meldFn(
        ownerUserId,
        'vitrine.aanbod.bestelling',
        meldingTitel,
        meldingBericht,
        `https://${SERVICE_HOSTS.crm}/klanten?klant=${klantId}`,
      )
    : meld(
        ownerUserId,
        'vitrine.aanbod.bestelling',
        meldingTitel,
        meldingBericht,
        `https://${SERVICE_HOSTS.crm}/klanten?klant=${klantId}`,
      )
  ).catch(() => undefined);

  await auditFn({
    ownerId: ownerUserId,
    actorId: 'vitrine-bezoeker',
    action: 'vitrine.aanbod.bestelling',
    type: 'sitebouwer',
    result: 'success',
    details: {
      siteId,
      siteSlug,
      itemId: item.id,
      itemSlug: item.slug,
      klantId,
      kansId,
      crmStatus,
      bestaandKlant,
      ruimte,
    },
  }).catch(() => undefined);

  return json({
    ok: true,
    doel: 'crm',
    crmStatus,
    bestaandKlant,
    klantId: klantId || null,
    kansId: kansId || null,
    klantHref,
    crmUrl: crmAbsUrl,
    item: {
      id: item.id,
      slug: item.slug,
      titel: item.titel,
      soort: item.soort,
      prijsCent: item.prijsCent,
      valuta: item.valuta,
    },
  });
}
