// SITEBOUWER-009 (Блок 5) — сховище та маршрути вбудованого блогу (`app.sitebouwer_blog_berichten`, `app.sitebouwer_blog_reacties`,
// `blog_instellingen_json`), модерація коментарів та публічні маршрути `/api/vitrine/blog/{interactie,reactie}`.
// Суворий FORCE RLS за (user_id, ruimte).
import { createHash, randomUUID } from 'node:crypto';
import { error, json } from '../server/platform';
import { auditToevoegen } from '../server/platform/audit';
import { rateLimit } from '../server/platform/beveiliging';
import { getPool } from '../server/platform/pg';
import type { Lade } from '../shared/ruimte-scheiding';
import { jsonbTekst } from '../shared/tekst-veilig';
import {
  STANDAARD_BLOG_INSTELLINGEN,
  normaliseerBlogInstellingen,
  normaliseerBlogSlug,
  valideerBlogBericht,
  valideerBlogReactie,
  type BlogBericht,
  type BlogBerichtStatus,
  type BlogInstellingen,
  type BlogReactie,
  type BlogReactieStatus,
} from '../shared/sitebouwer-blog';
import { alsGebruiker } from './ai-toestemmingen';
import { gegevensRuimteVeilig } from './ruimte-scheiding';
import { SiteBouwerFout } from './sitebouwer-opslag';

type SessionOk = {
  user: { id: string; email?: string; role?: string; name?: string };
  service?: string;
};
type RequireSession = (event: Record<string, unknown>, body: unknown) => Promise<SessionOk | { errorCode: string }>;
type Ctx = { event: Record<string, unknown>; body: unknown };
type Q = (sql: string, params?: unknown[]) => Promise<{ rows: any[]; rowCount: number | null }>; // eslint-disable-line @typescript-eslint/no-explicit-any

export interface SiteBouwerBlogOpslag {
  haalInstellingen(lade: Lade, siteId: string): Promise<BlogInstellingen>;
  bewaarInstellingen(lade: Lade, siteId: string, invoer: Partial<BlogInstellingen>): Promise<BlogInstellingen>;
  lijstBerichten(
    lade: Lade,
    siteId: string,
    filter?: { status?: BlogBerichtStatus | 'alle'; categorie?: string; zoek?: string },
  ): Promise<BlogBericht[]>;
  bewaarBericht(
    lade: Lade,
    invoer: {
      siteId: string;
      berichtId?: string;
      slug?: string;
      titel: string;
      samenvatting?: string;
      inhoudHtml: string;
      omslagUrl?: string;
      auteurNaam?: string;
      categorie?: string;
      tags?: string[];
      aanbodSlugs?: string[];
      afspraakSlug?: string;
      status?: BlogBerichtStatus;
    },
  ): Promise<BlogBericht>;
  publiceerBericht(
    lade: Lade,
    invoer: { siteId: string; berichtId: string; actie?: 'publiceer' | 'depubliceer' },
  ): Promise<BlogBericht | null>;
  verwijderBericht(lade: Lade, siteId: string, berichtId: string): Promise<boolean>;
  lijstReacties(
    lade: Lade,
    invoer: { siteId: string; berichtId?: string; status?: BlogReactieStatus | 'alle' },
  ): Promise<BlogReactie[]>;
  modereerReactie(
    lade: Lade,
    invoer: { siteId: string; reactieId: string; status: BlogReactieStatus },
  ): Promise<BlogReactie | null>;

  haalPubliekeBlogBerichten(
    siteId: string,
    opties?: { inclusiefConcept?: boolean; categorie?: string; tag?: string },
  ): Promise<{ berichten: BlogBericht[]; instellingen: BlogInstellingen }>;
  haalPubliekBlogBerichtOpSlug(
    siteId: string,
    postSlug: string,
    opties?: { inclusiefConcept?: boolean },
  ): Promise<{ bericht: BlogBericht; reacties: BlogReactie[]; instellingen: BlogInstellingen } | null>;
  noteerPubliekeInteractie(invoer: {
    siteId?: string;
    siteSlug?: string;
    berichtId?: string;
    postSlug?: string;
    actie: 'view' | 'like';
  }): Promise<{ ok: true; bericht: BlogBericht } | { ok: false; error: string; status: number }>;
  noteerPubliekeReactie(invoer: {
    siteId?: string;
    siteSlug?: string;
    berichtId?: string;
    postSlug?: string;
    waarden: Record<string, unknown>;
    ipHash?: string;
    isLid?: boolean;
  }): Promise<
    | { ok: true; reactie: BlogReactie; bericht: BlogBericht; ownerUserId: string; ruimte: string }
    | { ok: false; error: string; status: number; details?: unknown }
  >;
}

const kloon = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const eigenaarSleutel = (l: Lade) => `${l.userId}::${l.ruimte}`;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID_RE.test(v);
const bObj = (b: unknown): Record<string, unknown> => (b && typeof b === 'object' && !Array.isArray(b) ? (b as Record<string, unknown>) : {});

const metLade = <T>(lade: Lade, fn: (q: Q) => Promise<T>): Promise<T> =>
  alsGebruiker(lade.userId, async (q) => {
    await q(`SELECT set_config('app.ruimte', $1, true)`, [lade.ruimte]);
    return fn(q);
  });

function mapBerichtRow(r: Record<string, unknown>): BlogBericht {
  return {
    id: String(r.id),
    siteId: String(r.site_id),
    slug: String(r.slug),
    titel: String(r.titel),
    samenvatting: String(r.samenvatting || ''),
    inhoudHtml: String(r.inhoud_html || ''),
    omslagUrl: String(r.omslag_url || ''),
    auteurNaam: String(r.auteur_naam || ''),
    categorie: String(r.categorie || 'algemeen'),
    tags: Array.isArray(r.tags_json) ? r.tags_json.map(String) : [],
    aanbodSlugs: Array.isArray(r.aanbod_slugs_json) ? r.aanbod_slugs_json.map(String) : [],
    afspraakSlug: String(r.afspraak_slug || ''),
    status: r.status === 'gepubliceerd' ? 'gepubliceerd' : 'concept',
    leestijdMin: Math.max(1, Number(r.leestijd_min || 1)),
    weergaven: Math.max(0, Number(r.weergaven || 0)),
    likes: Math.max(0, Number(r.likes || 0)),
    gepubliceerdOp: r.gepubliceerd_op ? new Date(String(r.gepubliceerd_op)).toISOString() : null,
    aangemaaktOp: r.aangemaakt_op ? new Date(String(r.aangemaakt_op)).toISOString() : undefined,
    bijgewerktOp: r.bijgewerkt_op ? new Date(String(r.bijgewerkt_op)).toISOString() : undefined,
  };
}

function mapReactieRow(r: Record<string, unknown>): BlogReactie {
  const statusRuw = String(r.status || 'wacht');
  const status: BlogReactieStatus = ['wacht', 'goedgekeurd', 'geweigerd', 'spam'].includes(statusRuw)
    ? (statusRuw as BlogReactieStatus)
    : 'wacht';
  return {
    id: String(r.id),
    berichtId: String(r.bericht_id),
    siteId: String(r.site_id),
    auteurNaam: String(r.auteur_naam || ''),
    auteurEmail: r.auteur_email ? String(r.auteur_email) : undefined,
    inhoud: String(r.inhoud || ''),
    beoordeling: r.beoordeling !== null && r.beoordeling !== undefined ? Number(r.beoordeling) : null,
    status,
    aangemaaktOp: r.aangemaakt_op ? new Date(String(r.aangemaakt_op)).toISOString() : new Date().toISOString(),
  };
}

/** Сховище блогу в пам’яті з ізоляцією за (userId, ruimte) — для модульних тестів. */
export function geheugenSiteBouwerBlogOpslag(opties: {
  vindSiteOpSlug?: (slug: string) => Promise<{ id: string; userId: string; ruimte: string; status: string } | null>;
} = {}): SiteBouwerBlogOpslag {
  type BerichtRec = { eigenaar: string; userId: string; ruimte: string; data: BlogBericht };
  type ReactieRec = { eigenaar: string; userId: string; ruimte: string; ipHash: string; data: BlogReactie };

  const berichten = new Map<string, BerichtRec>();
  const reacties = new Map<string, ReactieRec>();
  const instellingen = new Map<string, BlogInstellingen>();

  const instKey = (eigenaar: string, siteId: string) => `${eigenaar}::${siteId}`;
  const vindInstVoorSite = (siteId: string): BlogInstellingen => {
    for (const [k, v] of instellingen.entries()) {
      if (k.endsWith(`::${siteId}`)) return kloon(v);
    }
    return kloon(STANDAARD_BLOG_INSTELLINGEN);
  };

  return {
    async haalInstellingen(lade, siteId) {
      const k = instKey(eigenaarSleutel(lade), siteId);
      return kloon(instellingen.get(k) ?? STANDAARD_BLOG_INSTELLINGEN);
    },

    async bewaarInstellingen(lade, siteId, invoer) {
      const k = instKey(eigenaarSleutel(lade), siteId);
      const huidig = instellingen.get(k) ?? STANDAARD_BLOG_INSTELLINGEN;
      const volgend = normaliseerBlogInstellingen({ ...huidig, ...invoer });
      instellingen.set(k, volgend);
      return kloon(volgend);
    },

    async lijstBerichten(lade, siteId, filter = {}) {
      const eig = eigenaarSleutel(lade);
      const q = String(filter.zoek || '').trim().toLowerCase();
      return [...berichten.values()]
        .filter((r) => {
          if (r.eigenaar !== eig || r.data.siteId !== siteId) return false;
          if (filter.status && filter.status !== 'alle' && r.data.status !== filter.status) return false;
          if (filter.categorie && r.data.categorie !== filter.categorie) return false;
          if (q && !`${r.data.titel} ${r.data.samenvatting} ${r.data.slug} ${r.data.tags.join(' ')}`.toLowerCase().includes(q)) {
            return false;
          }
          return true;
        })
        .map((r) => kloon(r.data))
        .sort((a, b) => (b.gepubliceerdOp || b.aangemaaktOp || '').localeCompare(a.gepubliceerdOp || a.aangemaaktOp || ''));
    },

    async bewaarBericht(lade, invoer) {
      const eig = eigenaarSleutel(lade);
      const val = valideerBlogBericht(invoer);
      if (!val.ok) throw new SiteBouwerFout('BLOG_BERICHT_ONGELDIG', 400, val.fouten);
      const nu = new Date().toISOString();

      if (invoer.berichtId) {
        const cur = berichten.get(invoer.berichtId);
        if (!cur || cur.eigenaar !== eig || cur.data.siteId !== invoer.siteId) {
          throw new SiteBouwerFout('BLOG_BERICHT_NIET_GEVONDEN', 404);
        }
        const dup = [...berichten.values()].some(
          (r) => r.eigenaar === eig && r.data.siteId === invoer.siteId && r.data.slug === val.genormaliseerd.slug && r.data.id !== cur.data.id,
        );
        if (dup) throw new SiteBouwerFout('BLOG_SLUG_BEZET', 409);

        const nextStatus = invoer.status ?? cur.data.status;
        cur.data = {
          ...cur.data,
          ...val.genormaliseerd,
          status: nextStatus,
          gepubliceerdOp: nextStatus === 'gepubliceerd' ? (cur.data.gepubliceerdOp || nu) : null,
          bijgewerktOp: nu,
        };
        return kloon(cur.data);
      }

      const dup = [...berichten.values()].some(
        (r) => r.eigenaar === eig && r.data.siteId === invoer.siteId && r.data.slug === val.genormaliseerd.slug,
      );
      if (dup) throw new SiteBouwerFout('BLOG_SLUG_BEZET', 409);

      const nieuw: BlogBericht = {
        id: randomUUID(),
        siteId: invoer.siteId,
        ...val.genormaliseerd,
        weergaven: 0,
        likes: 0,
        gepubliceerdOp: val.genormaliseerd.status === 'gepubliceerd' ? nu : null,
        aangemaaktOp: nu,
        bijgewerktOp: nu,
      };
      berichten.set(nieuw.id, { eigenaar: eig, userId: lade.userId, ruimte: lade.ruimte, data: nieuw });
      return kloon(nieuw);
    },

    async publiceerBericht(lade, invoer) {
      const eig = eigenaarSleutel(lade);
      const cur = berichten.get(invoer.berichtId);
      if (!cur || cur.eigenaar !== eig || cur.data.siteId !== invoer.siteId) return null;
      const depub = invoer.actie === 'depubliceer';
      const nu = new Date().toISOString();
      cur.data = {
        ...cur.data,
        status: depub ? 'concept' : 'gepubliceerd',
        gepubliceerdOp: depub ? null : (cur.data.gepubliceerdOp || nu),
        bijgewerktOp: nu,
      };
      return kloon(cur.data);
    },

    async verwijderBericht(lade, siteId, berichtId) {
      const eig = eigenaarSleutel(lade);
      const cur = berichten.get(berichtId);
      if (!cur || cur.eigenaar !== eig || cur.data.siteId !== siteId) return false;
      berichten.delete(berichtId);
      for (const [rid, rr] of reacties.entries()) {
        if (rr.data.berichtId === berichtId) reacties.delete(rid);
      }
      return true;
    },

    async lijstReacties(lade, invoer) {
      const eig = eigenaarSleutel(lade);
      return [...reacties.values()]
        .filter(
          (r) =>
            r.eigenaar === eig
            && r.data.siteId === invoer.siteId
            && (!invoer.berichtId || r.data.berichtId === invoer.berichtId)
            && (!invoer.status || invoer.status === 'alle' || r.data.status === invoer.status),
        )
        .map((r) => kloon(r.data))
        .sort((a, b) => b.aangemaaktOp.localeCompare(a.aangemaaktOp));
    },

    async modereerReactie(lade, invoer) {
      const eig = eigenaarSleutel(lade);
      const r = reacties.get(invoer.reactieId);
      if (!r || r.eigenaar !== eig || r.data.siteId !== invoer.siteId) return null;
      r.data = { ...r.data, status: invoer.status };
      return kloon(r.data);
    },

    async haalPubliekeBlogBerichten(siteId, optiesPub = {}) {
      const lijst = [...berichten.values()]
        .filter((r) => {
          if (r.data.siteId !== siteId) return false;
          if (!optiesPub.inclusiefConcept && r.data.status !== 'gepubliceerd') return false;
          if (optiesPub.categorie && r.data.categorie !== optiesPub.categorie) return false;
          if (optiesPub.tag && !r.data.tags.includes(optiesPub.tag)) return false;
          return true;
        })
        .map((r) => kloon(r.data))
        .sort((a, b) => (b.gepubliceerdOp || b.aangemaaktOp || '').localeCompare(a.gepubliceerdOp || a.aangemaaktOp || ''));
      return { berichten: lijst, instellingen: vindInstVoorSite(siteId) };
    },

    async haalPubliekBlogBerichtOpSlug(siteId, postSlug, optiesPub = {}) {
      const slugNorm = normaliseerBlogSlug(postSlug, '');
      const match = [...berichten.values()].find(
        (r) =>
          r.data.siteId === siteId
          && r.data.slug === slugNorm
          && (optiesPub.inclusiefConcept || r.data.status === 'gepubliceerd'),
      );
      if (!match) return null;
      const goedgekeurd = [...reacties.values()]
        .filter((r) => r.data.berichtId === match.data.id && r.data.status === 'goedgekeurd')
        .map((r) => kloon(r.data));
      return {
        bericht: kloon(match.data),
        reacties: goedgekeurd,
        instellingen: vindInstVoorSite(siteId),
      };
    },

    async noteerPubliekeInteractie(invoer) {
      let doelSiteId = invoer.siteId;
      if (invoer.siteSlug && opties.vindSiteOpSlug) {
        const site = await opties.vindSiteOpSlug(invoer.siteSlug);
        if (!site || site.status !== 'gepubliceerd') return { ok: false, error: 'SITE_NIET_GEVONDEN', status: 404 };
        doelSiteId = site.id;
      }
      const match = [...berichten.values()].find((r) => {
        if (doelSiteId && r.data.siteId !== doelSiteId) return false;
        if (invoer.berichtId && r.data.id === invoer.berichtId) return r.data.status === 'gepubliceerd';
        if (invoer.postSlug && r.data.slug === normaliseerBlogSlug(invoer.postSlug, '')) return r.data.status === 'gepubliceerd';
        return false;
      });
      if (!match) return { ok: false, error: 'BLOG_BERICHT_NIET_GEVONDEN', status: 404 };
      if (invoer.actie === 'like') match.data.likes += 1;
      else match.data.weergaven += 1;
      return { ok: true, bericht: kloon(match.data) };
    },

    async noteerPubliekeReactie(invoer) {
      let doelSiteId = invoer.siteId;
      if (invoer.siteSlug && opties.vindSiteOpSlug) {
        const site = await opties.vindSiteOpSlug(invoer.siteSlug);
        if (!site || site.status !== 'gepubliceerd') return { ok: false, error: 'SITE_NIET_GEVONDEN', status: 404 };
        doelSiteId = site.id;
      }
      const match = [...berichten.values()].find((r) => {
        if (doelSiteId && r.data.siteId !== doelSiteId) return false;
        if (invoer.berichtId && r.data.id === invoer.berichtId) return r.data.status === 'gepubliceerd';
        if (invoer.postSlug && r.data.slug === normaliseerBlogSlug(invoer.postSlug, '')) return r.data.status === 'gepubliceerd';
        return false;
      });
      if (!match) return { ok: false, error: 'BLOG_BERICHT_NIET_GEVONDEN', status: 404 };

      const inst = vindInstVoorSite(match.data.siteId);
      const val = valideerBlogReactie(invoer.waarden, inst, { isLid: invoer.isLid });
      if (val.isSpam) return { ok: false, error: 'HONEYPOT_GETRIGGERD', status: 400, details: val.fouten };
      if (!val.ok) return { ok: false, error: val.code, status: val.code === 'REACTIES_UITGESCHAKELD' || val.code === 'ALLEEN_LEDEN_REACTIES' ? 403 : 400, details: val.fouten };

      const reactie: BlogReactie = {
        id: randomUUID(),
        berichtId: match.data.id,
        siteId: match.data.siteId,
        auteurNaam: val.genormaliseerd.auteurNaam,
        auteurEmail: val.genormaliseerd.auteurEmail || undefined,
        inhoud: val.genormaliseerd.inhoud,
        beoordeling: val.genormaliseerd.beoordeling,
        status: 'wacht',
        aangemaaktOp: new Date().toISOString(),
      };
      reacties.set(reactie.id, {
        eigenaar: match.eigenaar,
        userId: match.userId,
        ruimte: match.ruimte,
        ipHash: String(invoer.ipHash || ''),
        data: reactie,
      });
      return {
        ok: true,
        reactie: kloon(reactie),
        bericht: kloon(match.data),
        ownerUserId: match.userId,
        ruimte: match.ruimte,
      };
    },
  };
}

/** PostgreSQL-сховище блогу під FORCE RLS за (user_id, ruimte). */
export const pgSiteBouwerBlogOpslag: SiteBouwerBlogOpslag = {
  async haalInstellingen(lade, siteId) {
    if (!isUuid(siteId)) return kloon(STANDAARD_BLOG_INSTELLINGEN);
    return metLade(lade, async (q) => {
      const row = (await q(
        `SELECT blog_instellingen_json FROM app.sitebouwer_sites WHERE id = $1 AND user_id = $2 AND ruimte = $3 LIMIT 1`,
        [siteId, lade.userId, lade.ruimte],
      )).rows[0];
      return normaliseerBlogInstellingen(row?.blog_instellingen_json);
    });
  },

  async bewaarInstellingen(lade, siteId, invoer) {
    if (!isUuid(siteId)) throw new SiteBouwerFout('SITE_NIET_GEVONDEN', 404);
    return metLade(lade, async (q) => {
      const cur = (await q(
        `SELECT blog_instellingen_json FROM app.sitebouwer_sites WHERE id = $1 AND user_id = $2 AND ruimte = $3 FOR UPDATE`,
        [siteId, lade.userId, lade.ruimte],
      )).rows[0];
      if (!cur) throw new SiteBouwerFout('SITE_NIET_GEVONDEN', 404);
      const huidig = normaliseerBlogInstellingen(cur.blog_instellingen_json);
      const volgend = normaliseerBlogInstellingen({ ...huidig, ...invoer });
      await q(
        `UPDATE app.sitebouwer_sites SET blog_instellingen_json = $4::jsonb, bijgewerkt_op = now()
         WHERE id = $1 AND user_id = $2 AND ruimte = $3`,
        [siteId, lade.userId, lade.ruimte, jsonbTekst(volgend)],
      );
      return volgend;
    });
  },

  async lijstBerichten(lade, siteId, filter = {}) {
    if (!isUuid(siteId)) return [];
    return metLade(lade, async (q) => {
      const params: unknown[] = [siteId, lade.userId, lade.ruimte];
      let where = `site_id = $1 AND user_id = $2 AND ruimte = $3`;
      if (filter.status && filter.status !== 'alle') {
        params.push(filter.status);
        where += ` AND status = $${params.length}`;
      }
      if (filter.categorie) {
        params.push(filter.categorie);
        where += ` AND categorie = $${params.length}`;
      }
      const { rows } = await q(
        `SELECT * FROM app.sitebouwer_blog_berichten WHERE ${where} ORDER BY gepubliceerd_op DESC NULLS LAST, aangemaakt_op DESC`,
        params,
      );
      const lijst = rows.map(mapBerichtRow);
      const zoek = String(filter.zoek || '').trim().toLowerCase();
      if (!zoek) return lijst;
      return lijst.filter((b) => `${b.titel} ${b.samenvatting} ${b.slug} ${b.tags.join(' ')}`.toLowerCase().includes(zoek));
    });
  },

  async bewaarBericht(lade, invoer) {
    if (!isUuid(invoer.siteId)) throw new SiteBouwerFout('SITE_NIET_GEVONDEN', 404);
    const val = valideerBlogBericht(invoer);
    if (!val.ok) throw new SiteBouwerFout('BLOG_BERICHT_ONGELDIG', 400, val.fouten);

    try {
      return await metLade(lade, async (q) => {
        const g = val.genormaliseerd;
        if (invoer.berichtId) {
          if (!isUuid(invoer.berichtId)) throw new SiteBouwerFout('BLOG_BERICHT_NIET_GEVONDEN', 404);
          const cur = (await q(
            `SELECT * FROM app.sitebouwer_blog_berichten WHERE id = $1 AND site_id = $2 AND user_id = $3 AND ruimte = $4 FOR UPDATE`,
            [invoer.berichtId, invoer.siteId, lade.userId, lade.ruimte],
          )).rows[0];
          if (!cur) throw new SiteBouwerFout('BLOG_BERICHT_NIET_GEVONDEN', 404);
          const nextStatus: BlogBerichtStatus = invoer.status ?? (cur.status === 'gepubliceerd' ? 'gepubliceerd' : 'concept');
          const upd = (await q(
            `UPDATE app.sitebouwer_blog_berichten
             SET slug = $5, titel = $6, samenvatting = $7, inhoud_html = $8, omslag_url = $9,
                 auteur_naam = $10, categorie = $11, tags_json = $12::jsonb, aanbod_slugs_json = $13::jsonb,
                 afspraak_slug = $14, status = $15, leestijd_min = $16,
                 gepubliceerd_op = CASE WHEN $15 = 'gepubliceerd' THEN COALESCE(gepubliceerd_op, now()) ELSE NULL END,
                 bijgewerkt_op = now()
             WHERE id = $1 AND site_id = $2 AND user_id = $3 AND ruimte = $4
             RETURNING *`,
            [
              invoer.berichtId,
              invoer.siteId,
              lade.userId,
              lade.ruimte,
              g.slug,
              g.titel,
              g.samenvatting,
              g.inhoudHtml,
              g.omslagUrl,
              g.auteurNaam,
              g.categorie,
              jsonbTekst(g.tags),
              jsonbTekst(g.aanbodSlugs),
              g.afspraakSlug,
              nextStatus,
              g.leestijdMin,
            ],
          )).rows[0];
          return mapBerichtRow(upd);
        }

        const ins = (await q(
          `INSERT INTO app.sitebouwer_blog_berichten (
             site_id, user_id, ruimte, slug, titel, samenvatting, inhoud_html, omslag_url,
             auteur_naam, categorie, tags_json, aanbod_slugs_json, afspraak_slug, status, leestijd_min, gepubliceerd_op
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12::jsonb, $13, $14, $15,
                     CASE WHEN $14 = 'gepubliceerd' THEN now() ELSE NULL END)
           RETURNING *`,
          [
            invoer.siteId,
            lade.userId,
            lade.ruimte,
            g.slug,
            g.titel,
            g.samenvatting,
            g.inhoudHtml,
            g.omslagUrl,
            g.auteurNaam,
            g.categorie,
            jsonbTekst(g.tags),
            jsonbTekst(g.aanbodSlugs),
            g.afspraakSlug,
            g.status,
            g.leestijdMin,
          ],
        )).rows[0];
        return mapBerichtRow(ins);
      });
    } catch (err) {
      if ((err as { code?: string })?.code === '23505') throw new SiteBouwerFout('BLOG_SLUG_BEZET', 409);
      throw err;
    }
  },

  async publiceerBericht(lade, invoer) {
    if (!isUuid(invoer.siteId) || !isUuid(invoer.berichtId)) return null;
    const depub = invoer.actie === 'depubliceer';
    return metLade(lade, async (q) => {
      const row = (await q(
        `UPDATE app.sitebouwer_blog_berichten
         SET status = $5,
             gepubliceerd_op = CASE WHEN $5 = 'gepubliceerd' THEN COALESCE(gepubliceerd_op, now()) ELSE NULL END,
             bijgewerkt_op = now()
         WHERE id = $1 AND site_id = $2 AND user_id = $3 AND ruimte = $4
         RETURNING *`,
        [invoer.berichtId, invoer.siteId, lade.userId, lade.ruimte, depub ? 'concept' : 'gepubliceerd'],
      )).rows[0];
      return row ? mapBerichtRow(row) : null;
    });
  },

  async verwijderBericht(lade, siteId, berichtId) {
    if (!isUuid(siteId) || !isUuid(berichtId)) return false;
    return metLade(lade, async (q) => {
      const r = await q(
        `DELETE FROM app.sitebouwer_blog_berichten WHERE id = $1 AND site_id = $2 AND user_id = $3 AND ruimte = $4`,
        [berichtId, siteId, lade.userId, lade.ruimte],
      );
      return (r.rowCount ?? 0) > 0;
    });
  },

  async lijstReacties(lade, invoer) {
    if (!isUuid(invoer.siteId)) return [];
    return metLade(lade, async (q) => {
      const params: unknown[] = [invoer.siteId, lade.userId, lade.ruimte];
      let where = `site_id = $1 AND user_id = $2 AND ruimte = $3`;
      if (invoer.berichtId && isUuid(invoer.berichtId)) {
        params.push(invoer.berichtId);
        where += ` AND bericht_id = $${params.length}`;
      }
      if (invoer.status && invoer.status !== 'alle') {
        params.push(invoer.status);
        where += ` AND status = $${params.length}`;
      }
      const { rows } = await q(
        `SELECT * FROM app.sitebouwer_blog_reacties WHERE ${where} ORDER BY aangemaakt_op DESC`,
        params,
      );
      return rows.map(mapReactieRow);
    });
  },

  async modereerReactie(lade, invoer) {
    if (!isUuid(invoer.siteId) || !isUuid(invoer.reactieId)) return null;
    return metLade(lade, async (q) => {
      const row = (await q(
        `UPDATE app.sitebouwer_blog_reacties SET status = $5, bijgewerkt_op = now()
         WHERE id = $1 AND site_id = $2 AND user_id = $3 AND ruimte = $4
         RETURNING *`,
        [invoer.reactieId, invoer.siteId, lade.userId, lade.ruimte, invoer.status],
      )).rows[0];
      return row ? mapReactieRow(row) : null;
    });
  },

  async haalPubliekeBlogBerichten(siteId, optiesPub = {}) {
    if (!isUuid(siteId)) return { berichten: [], instellingen: kloon(STANDAARD_BLOG_INSTELLINGEN) };
    const sys = getPool('systeem');
    const [siteRes, postRes] = await Promise.all([
      sys.query(`SELECT blog_instellingen_json FROM app.sitebouwer_sites WHERE id = $1 LIMIT 1`, [siteId]),
      sys.query(
        `SELECT * FROM app.sitebouwer_blog_berichten
         WHERE site_id = $1 ${optiesPub.inclusiefConcept ? '' : "AND status = 'gepubliceerd'"}
         ORDER BY gepubliceerd_op DESC NULLS LAST, aangemaakt_op DESC`,
        [siteId],
      ),
    ]);
    const instellingen = normaliseerBlogInstellingen(siteRes.rows[0]?.blog_instellingen_json);
    let berichten = postRes.rows.map(mapBerichtRow);
    if (optiesPub.categorie) berichten = berichten.filter((b) => b.categorie === optiesPub.categorie);
    if (optiesPub.tag) berichten = berichten.filter((b) => b.tags.includes(optiesPub.tag!));
    return { berichten, instellingen };
  },

  async haalPubliekBlogBerichtOpSlug(siteId, postSlug, optiesPub = {}) {
    if (!isUuid(siteId)) return null;
    const slugNorm = normaliseerBlogSlug(postSlug, '');
    if (!slugNorm) return null;
    const sys = getPool('systeem');
    const postRow = (await sys.query(
      `SELECT * FROM app.sitebouwer_blog_berichten
       WHERE site_id = $1 AND slug = $2 ${optiesPub.inclusiefConcept ? '' : "AND status = 'gepubliceerd'"}
       LIMIT 1`,
      [siteId, slugNorm],
    )).rows[0];
    if (!postRow) return null;
    const [siteRes, reactRes] = await Promise.all([
      sys.query(`SELECT blog_instellingen_json FROM app.sitebouwer_sites WHERE id = $1 LIMIT 1`, [siteId]),
      sys.query(
        `SELECT * FROM app.sitebouwer_blog_reacties WHERE bericht_id = $1 AND status = 'goedgekeurd' ORDER BY aangemaakt_op ASC`,
        [postRow.id],
      ),
    ]);
    return {
      bericht: mapBerichtRow(postRow),
      reacties: reactRes.rows.map(mapReactieRow),
      instellingen: normaliseerBlogInstellingen(siteRes.rows[0]?.blog_instellingen_json),
    };
  },

  async noteerPubliekeInteractie(invoer) {
    const sys = getPool('systeem');
    let postRow: Record<string, unknown> | undefined;
    if (invoer.berichtId && isUuid(invoer.berichtId)) {
      postRow = (await sys.query(
        `SELECT b.* FROM app.sitebouwer_blog_berichten b
         JOIN app.sitebouwer_sites s ON s.id = b.site_id
         WHERE b.id = $1 AND b.status = 'gepubliceerd' AND s.status = 'gepubliceerd' LIMIT 1`,
        [invoer.berichtId],
      )).rows[0];
    } else if (invoer.postSlug?.trim()) {
      const slugNorm = normaliseerBlogSlug(invoer.postSlug, '');
      const params: unknown[] = [slugNorm];
      let extra = '';
      if (invoer.siteId && isUuid(invoer.siteId)) {
        params.push(invoer.siteId);
        extra = ` AND b.site_id = $${params.length}`;
      } else if (invoer.siteSlug?.trim()) {
        params.push(invoer.siteSlug.trim().toLowerCase());
        extra = ` AND s.slug = $${params.length}`;
      }
      postRow = (await sys.query(
        `SELECT b.* FROM app.sitebouwer_blog_berichten b
         JOIN app.sitebouwer_sites s ON s.id = b.site_id
         WHERE b.slug = $1 AND b.status = 'gepubliceerd' AND s.status = 'gepubliceerd'${extra}
         LIMIT 1`,
        params,
      )).rows[0];
    }
    if (!postRow) return { ok: false, error: 'BLOG_BERICHT_NIET_GEVONDEN', status: 404 };

    const kolom = invoer.actie === 'like' ? 'likes' : 'weergaven';
    const upd = (await sys.query(
      `UPDATE app.sitebouwer_blog_berichten SET ${kolom} = ${kolom} + 1 WHERE id = $1 RETURNING *`,
      [postRow.id],
    )).rows[0];
    return { ok: true, bericht: mapBerichtRow(upd) };
  },

  async noteerPubliekeReactie(invoer) {
    const sys = getPool('systeem');
    let postRow: Record<string, unknown> | undefined;
    if (invoer.berichtId && isUuid(invoer.berichtId)) {
      postRow = (await sys.query(
        `SELECT b.*, s.blog_instellingen_json FROM app.sitebouwer_blog_berichten b
         JOIN app.sitebouwer_sites s ON s.id = b.site_id
         WHERE b.id = $1 AND b.status = 'gepubliceerd' AND s.status = 'gepubliceerd' LIMIT 1`,
        [invoer.berichtId],
      )).rows[0];
    } else if (invoer.postSlug?.trim()) {
      const slugNorm = normaliseerBlogSlug(invoer.postSlug, '');
      const params: unknown[] = [slugNorm];
      let extra = '';
      if (invoer.siteId && isUuid(invoer.siteId)) {
        params.push(invoer.siteId);
        extra = ` AND b.site_id = $${params.length}`;
      } else if (invoer.siteSlug?.trim()) {
        params.push(invoer.siteSlug.trim().toLowerCase());
        extra = ` AND s.slug = $${params.length}`;
      }
      postRow = (await sys.query(
        `SELECT b.*, s.blog_instellingen_json FROM app.sitebouwer_blog_berichten b
         JOIN app.sitebouwer_sites s ON s.id = b.site_id
         WHERE b.slug = $1 AND b.status = 'gepubliceerd' AND s.status = 'gepubliceerd'${extra}
         LIMIT 1`,
        params,
      )).rows[0];
    }
    if (!postRow) return { ok: false, error: 'BLOG_BERICHT_NIET_GEVONDEN', status: 404 };

    const inst = normaliseerBlogInstellingen(postRow.blog_instellingen_json);
    const val = valideerBlogReactie(invoer.waarden, inst, { isLid: invoer.isLid });
    if (val.isSpam) return { ok: false, error: 'HONEYPOT_GETRIGGERD', status: 400, details: val.fouten };
    if (!val.ok) {
      return {
        ok: false,
        error: val.code,
        status: val.code === 'REACTIES_UITGESCHAKELD' || val.code === 'ALLEEN_LEDEN_REACTIES' ? 403 : 400,
        details: val.fouten,
      };
    }

    const ownerUserId = String(postRow.user_id);
    const ruimte = String(postRow.ruimte);
    const ins = (await sys.query(
      `INSERT INTO app.sitebouwer_blog_reacties (
         bericht_id, site_id, user_id, ruimte, auteur_naam, auteur_email, inhoud, beoordeling, status, ip_hash
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'wacht', $9)
       RETURNING *`,
      [
        postRow.id,
        postRow.site_id,
        ownerUserId,
        ruimte,
        val.genormaliseerd.auteurNaam,
        val.genormaliseerd.auteurEmail,
        val.genormaliseerd.inhoud,
        val.genormaliseerd.beoordeling,
        String(invoer.ipHash || '').slice(0, 128),
      ],
    )).rows[0];

    return {
      ok: true,
      reactie: mapReactieRow(ins),
      bericht: mapBerichtRow(postRow),
      ownerUserId,
      ruimte,
    };
  },
};

export async function haalPubliekeBlogBerichten(
  siteId: string,
  opties: { inclusiefConcept?: boolean; categorie?: string; tag?: string } = {},
  opslag: SiteBouwerBlogOpslag = pgSiteBouwerBlogOpslag,
): Promise<{ berichten: BlogBericht[]; instellingen: BlogInstellingen }> {
  return opslag.haalPubliekeBlogBerichten(siteId, opties);
}

export async function haalPubliekBlogBerichtOpSlug(
  siteId: string,
  postSlug: string,
  opties: { inclusiefConcept?: boolean } = {},
  opslag: SiteBouwerBlogOpslag = pgSiteBouwerBlogOpslag,
): Promise<{ bericht: BlogBericht; reacties: BlogReactie[]; instellingen: BlogInstellingen } | null> {
  return opslag.haalPubliekBlogBerichtOpSlug(siteId, postSlug, opties);
}

// ---------------------------------------------------------------------------
// Захищені маршрути власника: /api/owner/sitebouwer/blog/*
// ---------------------------------------------------------------------------

export interface SiteBouwerBlogRouteDeps {
  requireSession: RequireSession;
  vlagAan: (user: { id: string }) => Promise<boolean>;
  opslag?: SiteBouwerBlogOpslag;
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

export function createSiteBouwerBlogRoutes(deps: SiteBouwerBlogRouteDeps) {
  const opslag = deps.opslag ?? pgSiteBouwerBlogOpslag;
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
            messageUk: 'Функцію SiteBouwer (sitebouwer-v1) ще не ввімкнено.',
            messageNl: 'SiteBouwer (sitebouwer-v1) is nog niet ingeschakeld.',
          },
          403,
        ),
      };
    }
    const lim = await rlFn(`sitebouwer:blog:${sleutelLimiet}:${auth.user.id}`, maxPerMin, 60);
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
    'POST /api/owner/sitebouwer/blog/overzicht': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'overzicht', 120);
      if ('fout' in r) return r.fout;
      try {
        const siteId = String(r.body.siteId || '');
        const [berichten, instellingen, reacties] = await Promise.all([
          opslag.lijstBerichten(r.lade, siteId, {
            status: r.body.status === 'concept' || r.body.status === 'gepubliceerd' ? r.body.status : 'alle',
            categorie: typeof r.body.categorie === 'string' ? r.body.categorie : undefined,
            zoek: typeof r.body.zoek === 'string' ? r.body.zoek : undefined,
          }),
          opslag.haalInstellingen(r.lade, siteId),
          opslag.lijstReacties(r.lade, { siteId }),
        ]);
        return json({ ok: true, ruimte: r.lade.ruimte, berichten, instellingen, reacties });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/blog/bewaren': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'bewaren', 60);
      if ('fout' in r) return r.fout;
      try {
        const siteId = String(r.body.siteId || '').trim();
        if (!siteId) return json({ ok: false, error: 'SITE_ID_ONTBREEKT' }, 400);
        const bericht = await opslag.bewaarBericht(r.lade, {
          siteId,
          berichtId: typeof r.body.berichtId === 'string' ? r.body.berichtId : undefined,
          slug: typeof r.body.slug === 'string' ? r.body.slug : undefined,
          titel: String(r.body.titel || ''),
          samenvatting: typeof r.body.samenvatting === 'string' ? r.body.samenvatting : undefined,
          inhoudHtml: String(r.body.inhoudHtml || ''),
          omslagUrl: typeof r.body.omslagUrl === 'string' ? r.body.omslagUrl : undefined,
          auteurNaam: typeof r.body.auteurNaam === 'string' ? r.body.auteurNaam : undefined,
          categorie: typeof r.body.categorie === 'string' ? r.body.categorie : undefined,
          tags: Array.isArray(r.body.tags) ? r.body.tags.map(String) : undefined,
          aanbodSlugs: Array.isArray(r.body.aanbodSlugs) ? r.body.aanbodSlugs.map(String) : undefined,
          afspraakSlug: typeof r.body.afspraakSlug === 'string' ? r.body.afspraakSlug : undefined,
          status: r.body.status === 'gepubliceerd' ? 'gepubliceerd' : 'concept',
        });
        await audit(r.auth.user.id, 'owner.sitebouwer.blog.bewaren', r.lade, { siteId, berichtId: bericht.id, slug: bericht.slug });
        return json({ ok: true, bericht });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/blog/publiceren': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'publiceren', 40);
      if ('fout' in r) return r.fout;
      try {
        const siteId = String(r.body.siteId || '');
        const berichtId = String(r.body.berichtId || '');
        const actie = r.body.actie === 'depubliceer' ? 'depubliceer' : 'publiceer';
        const bericht = await opslag.publiceerBericht(r.lade, { siteId, berichtId, actie });
        if (!bericht) return json({ ok: false, error: 'BLOG_BERICHT_NIET_GEVONDEN' }, 404);
        await audit(r.auth.user.id, 'owner.sitebouwer.blog.publiceren', r.lade, { siteId, berichtId, actie });
        return json({ ok: true, bericht });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/blog/verwijderen': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'verwijderen', 40);
      if ('fout' in r) return r.fout;
      try {
        const siteId = String(r.body.siteId || '');
        const berichtId = String(r.body.berichtId || '');
        const gewist = await opslag.verwijderBericht(r.lade, siteId, berichtId);
        if (gewist) await audit(r.auth.user.id, 'owner.sitebouwer.blog.bewaren', r.lade, { siteId, berichtId, verwijderd: true });
        return json({ ok: gewist });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/blog/instellingen/bewaren': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'instellingen', 40);
      if ('fout' in r) return r.fout;
      try {
        const siteId = String(r.body.siteId || '');
        const instellingen = await opslag.bewaarInstellingen(r.lade, siteId, bObj(r.body.instellingen ?? r.body) as Partial<BlogInstellingen>);
        await audit(r.auth.user.id, 'owner.sitebouwer.blog.bewaren', r.lade, { siteId, instellingenGewijzigd: true });
        return json({ ok: true, instellingen });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/blog/reacties/overzicht': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'reacties-overzicht', 120);
      if ('fout' in r) return r.fout;
      try {
        const siteId = String(r.body.siteId || '');
        const reacties = await opslag.lijstReacties(r.lade, {
          siteId,
          berichtId: typeof r.body.berichtId === 'string' ? r.body.berichtId : undefined,
          status: (['wacht', 'goedgekeurd', 'geweigerd', 'spam', 'alle'].includes(String(r.body.status))
            ? String(r.body.status)
            : 'alle') as BlogReactieStatus | 'alle',
        });
        return json({ ok: true, reacties });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/blog/reacties/modereren': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'reacties-modereren', 60);
      if ('fout' in r) return r.fout;
      try {
        const siteId = String(r.body.siteId || '');
        const reactieId = String(r.body.reactieId || '');
        const status = String(r.body.status || '') as BlogReactieStatus;
        if (!['wacht', 'goedgekeurd', 'geweigerd', 'spam'].includes(status)) {
          return json({ ok: false, error: 'ONGELDIGE_STATUS' }, 400);
        }
        const reactie = await opslag.modereerReactie(r.lade, { siteId, reactieId, status });
        if (!reactie) return json({ ok: false, error: 'REACTIE_NIET_GEVONDEN' }, 404);
        await audit(r.auth.user.id, 'owner.sitebouwer.blog.reactie', r.lade, { siteId, reactieId, status });
        return json({ ok: true, reactie });
      } catch (e) { return afhandelen(e); }
    }],
  };
}

function haalClientIp(event: Record<string, unknown>): string {
  const headers = (event.headers || {}) as Record<string, string | undefined>;
  const h = (naam: string) => String(headers[naam] || headers[naam.toLowerCase()] || headers[naam.toUpperCase()] || '');
  const rc = (event.requestContext || {}) as { http?: { sourceIp?: string } };
  const sourceIp = String(rc.http?.sourceIp || '').trim();
  const cf = h('cf-connecting-ip').trim();
  const xff = h('x-forwarded-for').split(',')[0].trim();
  return sourceIp || cf || xff || 'onbekend';
}

/** Публічний обробник переглядів і вподобань `POST /api/vitrine/blog/interactie`. */
export async function behandelPubliekeBlogInteractie(
  ctx: Ctx,
  deps: {
    opslag?: SiteBouwerBlogOpslag;
    rateLimitFn?: typeof rateLimit;
    vlagPubliekAan?: () => Promise<boolean>;
  } = {},
) {
  if (deps.vlagPubliekAan) {
    const aan = await deps.vlagPubliekAan().catch(() => false);
    if (!aan) return json({ ok: false, error: 'VLAG_UIT' }, 403);
  }
  const opslag = deps.opslag ?? pgSiteBouwerBlogOpslag;
  const rlFn = deps.rateLimitFn ?? rateLimit;
  const body = bObj(ctx.body);
  const ipHash = createHash('sha256').update(haalClientIp(ctx.event)).digest('hex').slice(0, 24);
  const lim = await rlFn(`vitrine:blog-interactie:${ipHash}`, 60, 60);
  if (!lim.ok) return json({ ok: false, error: 'RATE_LIMITED', retryAfter: lim.retryAfter }, 429);

  const actie = body.actie === 'like' ? 'like' : 'view';
  const res = await opslag.noteerPubliekeInteractie({
    siteId: typeof body.siteId === 'string' ? body.siteId : undefined,
    siteSlug: typeof body.siteSlug === 'string' ? body.siteSlug : undefined,
    berichtId: typeof body.berichtId === 'string' ? body.berichtId : undefined,
    postSlug: typeof body.postSlug === 'string' ? body.postSlug : undefined,
    actie,
  });
  if (!res.ok) return json({ ok: false, error: res.error }, res.status);
  return json({ ok: true, weergaven: res.bericht.weergaven, likes: res.bericht.likes });
}

/** Публічний приймач коментарів `POST /api/vitrine/blog/reactie` (honeypot + rate limit + модерація). */
export async function behandelPubliekeBlogReactie(
  ctx: Ctx,
  deps: {
    opslag?: SiteBouwerBlogOpslag;
    rateLimitFn?: typeof rateLimit;
    auditFn?: typeof auditToevoegen;
    vlagPubliekAan?: () => Promise<boolean>;
  } = {},
) {
  if (deps.vlagPubliekAan) {
    const aan = await deps.vlagPubliekAan().catch(() => false);
    if (!aan) return json({ ok: false, error: 'VLAG_UIT' }, 403);
  }
  const opslag = deps.opslag ?? pgSiteBouwerBlogOpslag;
  const rlFn = deps.rateLimitFn ?? rateLimit;
  const auditFn = deps.auditFn ?? auditToevoegen;
  const body = bObj(ctx.body);
  const ipHash = createHash('sha256').update(haalClientIp(ctx.event)).digest('hex').slice(0, 24);
  const lim = await rlFn(`vitrine:blog-reactie:${ipHash}`, 15, 60);
  if (!lim.ok) return json({ ok: false, error: 'RATE_LIMITED', retryAfter: lim.retryAfter }, 429);

  const res = await opslag.noteerPubliekeReactie({
    siteId: typeof body.siteId === 'string' ? body.siteId : undefined,
    siteSlug: typeof body.siteSlug === 'string' ? body.siteSlug : undefined,
    berichtId: typeof body.berichtId === 'string' ? body.berichtId : undefined,
    postSlug: typeof body.postSlug === 'string' ? body.postSlug : undefined,
    waarden: body,
    ipHash,
    isLid: body.isLid === true,
  });
  if (!res.ok) return json({ ok: false, error: res.error, details: res.details ?? null }, res.status);

  await auditFn({
    ownerId: res.ownerUserId,
    actorId: 'vitrine-bezoeker',
    action: 'owner.sitebouwer.blog.reactie',
    type: 'sitebouwer',
    result: 'success',
    details: { siteId: res.bericht.siteId, berichtId: res.bericht.id, reactieId: res.reactie.id, ruimte: res.ruimte },
  }).catch(() => undefined);

  return json({
    ok: true,
    reactieId: res.reactie.id,
    status: res.reactie.status,
    bericht: 'Коментар надіслано на модерацію / Reactie wacht op goedkeuring.',
  });
}
