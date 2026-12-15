// SITEBOUWER-001 / SITEBOUWER-008 — власні домени (vitrine), точні й префіксні перенаправлення 301/302,
// санітизовані слоти коду (head/bodyStart/bodyEnd), відкритий robots.txt, sitemap_index.xml, llms.txt, WebMCP (/.well-known/mcp.json),
// RSS, підмаршрути блогу (/blog, /bericht/:slug, /post/:slug) і динамічні CMS-сторінки, миттєвий пошук (/api/vitrine/zoek),
// приватна аналітика без cookie/IP та DSAR-експорт/видалення.
// Гарантує ізоляцію даних (user_id, ruimte) під FORCE RLS, суворий VITRINE_CSP та нуль реп’яшків порталу на публічних відповідях.
import { randomUUID } from 'node:crypto';
import { error, json } from '../server/platform';
import { auditToevoegen } from '../server/platform/audit';
import { rateLimit } from '../server/platform/beveiliging';
import { getPool } from '../server/platform/pg';
import { alsGebruiker } from './ai-toestemmingen';
import { gegevensRuimteVeilig } from './ruimte-scheiding';
import { SiteBouwerFout, pgSiteBouwerOpslag, type SiteBouwerOpslag } from './sitebouwer-opslag';
import { pgSiteBouwerCmsOpslag, type SiteBouwerCmsOpslag } from './sitebouwer-cms-opslag';
import { pgSiteBouwerAanbodOpslag, type SiteBouwerAanbodOpslag } from './sitebouwer-aanbod';
import {
  behandelVitrineMediaProxyVerzoek,
  pgSiteBouwerMediaOpslag,
  type SiteBouwerMediaOpslag,
} from './sitebouwer-media';
import { canoniekDomein } from '../shared/domein-idna';
import type { HostDoel } from '../shared/eigen-domeinen-model';
import type { Lade } from '../shared/ruimte-scheiding';
import type { AanbodKaartItem } from '../shared/sitebouwer-aanbod-model';
import { sanitiseerRijkTekst, type CmsCollectie, type CmsItem, type FormulierInzending } from '../shared/sitebouwer-cms';
import { vertaalBlogCategorie, type BlogReactie } from '../shared/sitebouwer-blog-en-formulieren-v2';
import { compileerSiteNaarStatisch, escHtml } from '../shared/sitebouwer-compiler';
import {
  berekenSeoGereedheidScore,
  bouwLlmsTxt,
  bouwRobotsTxt,
  bouwRssXml,
  bouwSitemapIndexXml,
  bouwSitemapXml,
  bouwWebMcpManifest,
  hashBezoekerSessieDag,
  herkenApparaatUitUserAgent,
  maakDsarExportBundel,
  normaliseerVerwijzerDomein,
  type BlogBerichtVoorGeo,
  type DsarExportBundel,
  type DynamischeRouteVoorGeo,
} from '../shared/sitebouwer-fotostudio-en-geo';
import {
  valideerPagina,
  veiligeAfbeeldingSrc,
  type BouwerTaal,
  type SiteDocument,
  type SiteElement,
  type SitePagina,
} from '../shared/sitebouwer-model';
import {
  bouwPaginaSeoMetaHtml,
  genereerSeoOptimalisatieVoorstellen,
  normaliseerRedirectPad,
  pasAlleSeoVoorstellenToe,
  sanitiseerAangepasteCode,
  veiligJsonLd,
  voegRedirectVeiligToe,
  zoekRedirectVoorPad,
  type AangepasteCodeSlots,
  type RedirectRegel,
  type SeoUitgebreid,
  type SeoVoorstel,
} from '../shared/sitebouwer-seo';

export const VITRINE_CSP =
  "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self'; frame-src blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'";

export interface DomeinKoppeling {
  id: string;
  siteId: string;
  domeinHost: string;
  isPrimair: boolean;
  status: 'actief' | 'wacht' | 'uit';
  aangemaaktOp: string;
  bijgewerktOp: string;
}

export interface VitrineSiteInstellingen {
  aangepasteCode: Required<AangepasteCodeSlots>;
  robotsTxt: string;
  privacyInstellingen: {
    analyticsAan: boolean;
    dntRespecteren: boolean;
  };
}

export interface BezoekStatistiekRij {
  dag: string;
  pad: string;
  apparaat: 'computer' | 'tablet' | 'telefoon';
  verwijzerDomein: string;
  weergaven: number;
  uniekeSessies: number;
}

export interface DsarVerzoekUitkomst {
  actie: 'exporteren' | 'wissen';
  email: string;
  gevondenAantal: number;
  verwijderdAantal: number;
  exportBundel?: DsarExportBundel;
}

export interface VitrineExtraGegevens {
  instellingen: VitrineSiteInstellingen;
  blogBerichten: BlogBerichtVoorGeo[];
  collectieRoutes: Record<string, string>;
}

export interface SiteBouwerVitrineOpslag {
  lijstRedirects(lade: Lade, siteId: string): Promise<RedirectRegel[]>;
  zetRedirect(lade: Lade, siteId: string, invoer: Partial<RedirectRegel>): Promise<RedirectRegel>;
  verwijderRedirect(lade: Lade, siteId: string, redirectId: string): Promise<boolean>;
  lijstDomeinen(lade: Lade, siteId: string): Promise<DomeinKoppeling[]>;
  koppelDomein(lade: Lade, siteId: string, invoer: { domeinHost: string; isPrimair?: boolean; status?: DomeinKoppeling['status'] }): Promise<DomeinKoppeling>;
  ontkoppelDomein(lade: Lade, siteId: string, koppelingId: string): Promise<boolean>;
  haalGepubliceerdeSiteOpHost(host: string): Promise<{ doc: SiteDocument; redirects: RedirectRegel[]; domeinHost: string } | null>;
  haalRedirectsVoorSiteId(siteId: string): Promise<RedirectRegel[]>;
  haalVitrineExtraVoorSite?(siteId: string): Promise<VitrineExtraGegevens>;
  haalVitrineInstellingen?(lade: Lade, siteId: string): Promise<VitrineSiteInstellingen>;
  slaVitrineInstellingenOp?(
    lade: Lade,
    siteId: string,
    invoer: {
      aangepasteCode?: AangepasteCodeSlots;
      robotsTxt?: string;
      privacyInstellingen?: Partial<VitrineSiteInstellingen['privacyInstellingen']>;
    },
  ): Promise<{ instellingen: VitrineSiteInstellingen; waarschuwingen: string[] }>;
  registreerBezoek?(invoer: {
    siteId: string;
    pad: string;
    apparaat: 'computer' | 'tablet' | 'telefoon';
    verwijzerDomein: string;
    sessieDagHash: string;
    dagIso?: string;
  }): Promise<void>;
  lijstBezoekStatistiek?(lade: Lade, siteId: string, dagen?: number): Promise<BezoekStatistiekRij[]>;
  dsarVerzoek?(
    lade: Lade,
    siteId: string,
    invoer: { email: string; actie: 'exporteren' | 'wissen' },
  ): Promise<DsarVerzoekUitkomst>;
}

const kloon = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

const STANDAARD_INSTELLINGEN: VitrineSiteInstellingen = {
  aangepasteCode: { head: '', bodyStart: '', bodyEnd: '' },
  robotsTxt: '',
  privacyInstellingen: { analyticsAan: true, dntRespecteren: true },
};

function normaliseerHost(raw: string): string {
  const zonderPoort = String(raw || '').trim().toLowerCase().split(':')[0];
  const c = canoniekDomein(zonderPoort, { minLabels: 2, systeemToestaan: true });
  return c.ok ? c.ascii : zonderPoort;
}

function normaliseerInstellingenInvoer(
  huidig: VitrineSiteInstellingen,
  invoer: {
    aangepasteCode?: AangepasteCodeSlots;
    robotsTxt?: string;
    privacyInstellingen?: Partial<VitrineSiteInstellingen['privacyInstellingen']>;
  },
): { instellingen: VitrineSiteInstellingen; waarschuwingen: string[] } {
  const codeSan = invoer.aangepasteCode !== undefined
    ? sanitiseerAangepasteCode(invoer.aangepasteCode)
    : { slots: huidig.aangepasteCode, waarschuwingen: [] };
  const robotsTxt = invoer.robotsTxt !== undefined
    ? String(invoer.robotsTxt || '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').slice(0, 8000)
    : huidig.robotsTxt;
  const privacyInstellingen = {
    analyticsAan: invoer.privacyInstellingen?.analyticsAan ?? huidig.privacyInstellingen.analyticsAan,
    dntRespecteren: invoer.privacyInstellingen?.dntRespecteren ?? huidig.privacyInstellingen.dntRespecteren,
  };
  return {
    instellingen: {
      aangepasteCode: codeSan.slots,
      robotsTxt,
      privacyInstellingen,
    },
    waarschuwingen: codeSan.waarschuwingen,
  };
}

export interface GeheugenVitrineExtraOpties {
  cmsOpslag?: Pick<SiteBouwerCmsOpslag, 'lijstInzendingen' | 'verwijderInzending'>;
  blogBerichtenBron?: (siteId: string) => BlogBerichtVoorGeo[];
  dsarReacties?: Array<{
    id: string;
    siteId: string;
    berichtId: string;
    auteurNaam: string;
    auteurEmail: string;
    inhoud: string;
    aangemaaktOp: string;
  }>;
}

/** Сховище вітрини в пам’яті з ізоляцією за (userId, ruimte) — для швидких одиничних тестів. */
export function geheugenSiteBouwerVitrineOpslag(
  siteOpslag?: SiteBouwerOpslag,
  extraOpties: GeheugenVitrineExtraOpties = {},
): SiteBouwerVitrineOpslag {
  type OpgeslagenRedirect = RedirectRegel & { siteId: string; eigenaarKey: string };
  type OpgeslagenDomein = DomeinKoppeling & { eigenaarKey: string; siteSlug?: string; siteLade?: Lade };
  type StatEmmer = BezoekStatistiekRij & { sessies: Set<string> };

  const redirects = new Map<string, OpgeslagenRedirect>();
  const domeinen = new Map<string, OpgeslagenDomein>();
  const siteInstellingen = new Map<string, VitrineSiteInstellingen>();
  const statistiek = new Map<string, StatEmmer>();
  const sleutel = (l: Lade) => `${l.userId}::${l.ruimte}`;

  const controleerEigenaar = async (lade: Lade, siteId: string): Promise<SiteDocument | null> => {
    if (!siteOpslag) return null;
    const geladen = await siteOpslag.laadSite(lade, siteId);
    if (!geladen) throw new SiteBouwerFout('SITE_NIET_GEVONDEN', 404);
    return geladen.doc;
  };

  return {
    async lijstRedirects(lade, siteId) {
      if (siteOpslag) await controleerEigenaar(lade, siteId);
      const k = sleutel(lade);
      return [...redirects.values()]
        .filter((r) => r.eigenaarKey === k && r.siteId === siteId)
        .map(({ siteId: _s, eigenaarKey: _e, ...regel }) => kloon(regel));
    },

    async zetRedirect(lade, siteId, invoer) {
      if (siteOpslag) await controleerEigenaar(lade, siteId);
      const k = sleutel(lade);
      const bestaande = [...redirects.values()]
        .filter((r) => r.eigenaarKey === k && r.siteId === siteId)
        .map(({ siteId: _s, eigenaarKey: _e, ...regel }) => regel);
      const res = voegRedirectVeiligToe(bestaande, invoer);
      if (!res.ok) {
        throw new SiteBouwerFout(res.code, 400, res.fout);
      }
      for (const [bestaandeId, r] of redirects.entries()) {
        if (r.eigenaarKey === k && r.siteId === siteId && r.vanPad === res.regel.vanPad && bestaandeId !== res.regel.id) {
          redirects.delete(bestaandeId);
        }
      }
      const id = res.regel.id || randomUUID();
      const opgeslagen: OpgeslagenRedirect = { ...res.regel, id, siteId, eigenaarKey: k };
      redirects.set(id, opgeslagen);
      const { siteId: _s, eigenaarKey: _e, ...uit } = opgeslagen;
      return kloon(uit);
    },

    async verwijderRedirect(lade, siteId, redirectId) {
      const r = redirects.get(redirectId);
      if (!r || r.eigenaarKey !== sleutel(lade) || r.siteId !== siteId) return false;
      redirects.delete(redirectId);
      return true;
    },

    async lijstDomeinen(lade, siteId) {
      if (siteOpslag) await controleerEigenaar(lade, siteId);
      const k = sleutel(lade);
      return [...domeinen.values()]
        .filter((d) => d.eigenaarKey === k && d.siteId === siteId)
        .map(({ eigenaarKey: _e, siteSlug: _sl, ...info }) => kloon(info));
    },

    async koppelDomein(lade, siteId, invoer) {
      const doc = await controleerEigenaar(lade, siteId);
      const chk = canoniekDomein(invoer.domeinHost, { minLabels: 2 });
      if (!chk.ok) {
        throw new SiteBouwerFout(chk.code, 400, chk);
      }
      const host = chk.ascii;
      const k = sleutel(lade);
      for (const bestaand of domeinen.values()) {
        if (bestaand.domeinHost === host && bestaand.siteId !== siteId) {
          throw new SiteBouwerFout('DOMEIN_AL_GEKOPPELD', 409);
        }
      }
      const nu = new Date().toISOString();
      if (invoer.isPrimair) {
        for (const d of domeinen.values()) {
          if (d.eigenaarKey === k && d.siteId === siteId) d.isPrimair = false;
        }
      }
      const bestaandEigen = [...domeinen.values()].find((d) => d.eigenaarKey === k && d.siteId === siteId && d.domeinHost === host);
      if (bestaandEigen) {
        bestaandEigen.isPrimair = invoer.isPrimair ?? bestaandEigen.isPrimair;
        bestaandEigen.status = invoer.status ?? bestaandEigen.status;
        bestaandEigen.bijgewerktOp = nu;
        const { eigenaarKey: _e, siteSlug: _sl, ...uit } = bestaandEigen;
        return kloon(uit);
      }
      const nieuw: OpgeslagenDomein = {
        id: randomUUID(),
        siteId,
        domeinHost: host,
        isPrimair: invoer.isPrimair === true,
        status: invoer.status ?? 'actief',
        aangemaaktOp: nu,
        bijgewerktOp: nu,
        eigenaarKey: k,
        siteSlug: doc?.site.slug,
        siteLade: kloon(lade),
      };
      domeinen.set(nieuw.id, nieuw);
      const { eigenaarKey: _e, siteSlug: _sl, siteLade: _ld, ...uit } = nieuw;
      return kloon(uit);
    },

    async ontkoppelDomein(lade, siteId, koppelingId) {
      const d = domeinen.get(koppelingId);
      if (!d || d.eigenaarKey !== sleutel(lade) || d.siteId !== siteId) return false;
      domeinen.delete(koppelingId);
      return true;
    },

    async haalGepubliceerdeSiteOpHost(host) {
      const norm = normaliseerHost(host);
      const match = [...domeinen.values()].find((d) => d.domeinHost === norm && d.status === 'actief');
      if (!match || !siteOpslag) return null;
      let slug = match.siteSlug || '';
      if (match.siteLade) {
        const huidig = await siteOpslag.laadSite(match.siteLade, match.siteId).catch(() => null);
        if (huidig?.doc.site.slug) slug = huidig.doc.site.slug;
      }
      if (!slug) return null;
      const doc = await siteOpslag.haalGepubliceerdeSiteOpSlug(slug);
      if (!doc) return null;
      const rdrs = [...redirects.values()]
        .filter((r) => r.siteId === match.siteId && r.actief)
        .map(({ siteId: _s, eigenaarKey: _e, ...regel }) => kloon(regel));
      return { doc, redirects: rdrs, domeinHost: match.domeinHost };
    },

    async haalRedirectsVoorSiteId(siteId) {
      return [...redirects.values()]
        .filter((r) => r.siteId === siteId && r.actief)
        .map(({ siteId: _s, eigenaarKey: _e, ...regel }) => kloon(regel));
    },

    async haalVitrineExtraVoorSite(siteId) {
      const instellingen = siteInstellingen.get(siteId) ?? kloon(STANDAARD_INSTELLINGEN);
      const blogBerichten = extraOpties.blogBerichtenBron ? extraOpties.blogBerichtenBron(siteId) : [];
      return { instellingen: kloon(instellingen), blogBerichten, collectieRoutes: {} };
    },

    async haalVitrineInstellingen(lade, siteId) {
      if (siteOpslag) await controleerEigenaar(lade, siteId);
      return kloon(siteInstellingen.get(siteId) ?? STANDAARD_INSTELLINGEN);
    },

    async slaVitrineInstellingenOp(lade, siteId, invoer) {
      if (siteOpslag) await controleerEigenaar(lade, siteId);
      const huidig = siteInstellingen.get(siteId) ?? kloon(STANDAARD_INSTELLINGEN);
      const res = normaliseerInstellingenInvoer(huidig, invoer);
      siteInstellingen.set(siteId, res.instellingen);
      return { instellingen: kloon(res.instellingen), waarschuwingen: res.waarschuwingen };
    },

    async registreerBezoek(invoer) {
      const dag = (invoer.dagIso || new Date().toISOString()).slice(0, 10);
      const sleut = `${invoer.siteId}::${dag}::${invoer.pad}::${invoer.apparaat}::${invoer.verwijzerDomein}`;
      let emmer = statistiek.get(sleut);
      if (!emmer) {
        emmer = {
          dag,
          pad: invoer.pad,
          apparaat: invoer.apparaat,
          verwijzerDomein: invoer.verwijzerDomein,
          weergaven: 0,
          uniekeSessies: 0,
          sessies: new Set<string>(),
        };
        statistiek.set(sleut, emmer);
      }
      emmer.weergaven += 1;
      if (!emmer.sessies.has(invoer.sessieDagHash)) {
        emmer.sessies.add(invoer.sessieDagHash);
        emmer.uniekeSessies = emmer.sessies.size;
      }
    },

    async lijstBezoekStatistiek(lade, siteId, dagen = 30) {
      if (siteOpslag) await controleerEigenaar(lade, siteId);
      const grensDatum = new Date(Date.now() - Math.max(1, dagen) * 86_400_000).toISOString().slice(0, 10);
      const out: BezoekStatistiekRij[] = [];
      for (const [key, emmer] of statistiek.entries()) {
        if (!key.startsWith(`${siteId}::`)) continue;
        if (emmer.dag < grensDatum) continue;
        const { sessies: _s, ...pub } = emmer;
        out.push(kloon(pub));
      }
      return out.sort((a, b) => b.dag.localeCompare(a.dag) || b.weergaven - a.weergaven);
    },

    async dsarVerzoek(lade, siteId, invoer) {
      if (siteOpslag) await controleerEigenaar(lade, siteId);
      const normEmail = String(invoer.email || '').trim().toLowerCase();
      if (!normEmail || !normEmail.includes('@')) {
        throw new SiteBouwerFout('DSAR_EMAIL_ONGELDIG', 400);
      }
      const inzendingen: FormulierInzending[] = extraOpties.cmsOpslag
        ? await extraOpties.cmsOpslag.lijstInzendingen(lade, { siteId }).catch(() => [])
        : [];
      const reacties = (extraOpties.dsarReacties || []).filter((r) => r.siteId === siteId);
      const bundel = maakDsarExportBundel({ siteId, email: normEmail, inzendingen, reacties });

      if (invoer.actie === 'exporteren') {
        return {
          actie: 'exporteren',
          email: normEmail,
          gevondenAantal: bundel.gevondenAantal,
          verwijderdAantal: 0,
          exportBundel: bundel,
        };
      }

      let verwijderdAantal = 0;
      if (extraOpties.cmsOpslag) {
        for (const inz of bundel.inzendingen) {
          const ok = await extraOpties.cmsOpslag.verwijderInzending(lade, siteId, inz.id).catch(() => false);
          if (ok) verwijderdAantal += 1;
        }
      }
      if (extraOpties.dsarReacties) {
        for (let i = extraOpties.dsarReacties.length - 1; i >= 0; i -= 1) {
          const r = extraOpties.dsarReacties[i];
          if (r.siteId === siteId && r.auteurEmail.trim().toLowerCase() === normEmail) {
            extraOpties.dsarReacties.splice(i, 1);
            verwijderdAantal += 1;
          }
        }
      }
      return {
        actie: 'wissen',
        email: normEmail,
        gevondenAantal: bundel.gevondenAantal,
        verwijderdAantal,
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

const mapRedirectRow = (r: Record<string, unknown>): RedirectRegel => ({
  id: String(r.id),
  vanPad: String(r.van_pad),
  naarPad: String(r.naar_pad),
  statusCode: Number(r.status_code) === 302 ? 302 : 301,
  taalCode: String(r.taal_code || ''),
  actief: r.actief === true,
  isPrefix: r.is_prefix === true,
});

const mapDomeinRow = (r: Record<string, unknown>): DomeinKoppeling => ({
  id: String(r.id),
  siteId: String(r.site_id),
  domeinHost: String(r.domein_host),
  isPrimair: r.is_primair === true,
  status: (['actief', 'wacht', 'uit'].includes(String(r.status)) ? String(r.status) : 'actief') as DomeinKoppeling['status'],
  aangemaaktOp: new Date(String(r.aangemaakt_op)).toISOString(),
  bijgewerktOp: new Date(String(r.bijgewerkt_op)).toISOString(),
});

const parseJsonObj = <T>(raw: unknown, fallback: T): T => {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) return raw as T;
  if (typeof raw === 'string') {
    try { return JSON.parse(raw) as T; } catch { return fallback; }
  }
  return fallback;
};

export const pgSiteBouwerVitrineOpslag: SiteBouwerVitrineOpslag = {
  async lijstRedirects(lade, siteId) {
    return metLade(lade, async (q) => {
      const { rows } = await q(
        `SELECT id, van_pad, naar_pad, status_code, taal_code, actief, is_prefix
         FROM app.sitebouwer_redirects
         WHERE site_id = $1 AND user_id = $2 AND ruimte = $3
         ORDER BY aangemaakt_op ASC`,
        [siteId, lade.userId, lade.ruimte],
      );
      return rows.map(mapRedirectRow);
    });
  },

  async zetRedirect(lade, siteId, invoer) {
    return metLade(lade, async (q) => {
      const eigenaar = (await q(
        `SELECT 1 FROM app.sitebouwer_sites WHERE id = $1 AND user_id = $2 AND ruimte = $3 LIMIT 1`,
        [siteId, lade.userId, lade.ruimte],
      )).rows[0];
      if (!eigenaar) throw new SiteBouwerFout('SITE_NIET_GEVONDEN', 404);

      const bestaande = (await q(
        `SELECT id, van_pad, naar_pad, status_code, taal_code, actief, is_prefix
         FROM app.sitebouwer_redirects WHERE site_id = $1 AND user_id = $2 AND ruimte = $3`,
        [siteId, lade.userId, lade.ruimte],
      )).rows.map(mapRedirectRow);

      const val = voegRedirectVeiligToe(bestaande, invoer);
      if (!val.ok) throw new SiteBouwerFout(val.code, 400, val.fout);
      const isPrefix = Boolean(val.regel.isPrefix || val.regel.vanPad.endsWith('/*'));

      const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      if (typeof invoer.id === 'string' && uuidRe.test(invoer.id.trim())) {
        const upd = (await q(
          `UPDATE app.sitebouwer_redirects
           SET van_pad = $5,
               naar_pad = $6,
               status_code = $7,
               taal_code = $8,
               actief = $9,
               is_prefix = $10
           WHERE id = $1::uuid AND site_id = $2 AND user_id = $3 AND ruimte = $4
           RETURNING id, van_pad, naar_pad, status_code, taal_code, actief, is_prefix`,
          [invoer.id.trim(), siteId, lade.userId, lade.ruimte, val.regel.vanPad, val.regel.naarPad, val.regel.statusCode, val.regel.taalCode || '', val.regel.actief, isPrefix],
        )).rows[0];
        if (!upd) throw new SiteBouwerFout('REDIRECT_NIET_GEVONDEN', 404);
        return mapRedirectRow(upd);
      }

      const r = (await q(
        `INSERT INTO app.sitebouwer_redirects (user_id, ruimte, site_id, van_pad, naar_pad, status_code, taal_code, actief, is_prefix)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         ON CONFLICT (site_id, van_pad) DO UPDATE
           SET naar_pad = EXCLUDED.naar_pad,
               status_code = EXCLUDED.status_code,
               taal_code = EXCLUDED.taal_code,
               actief = EXCLUDED.actief,
               is_prefix = EXCLUDED.is_prefix
         WHERE app.sitebouwer_redirects.user_id = $1 AND app.sitebouwer_redirects.ruimte = $2
         RETURNING id, van_pad, naar_pad, status_code, taal_code, actief, is_prefix`,
        [lade.userId, lade.ruimte, siteId, val.regel.vanPad, val.regel.naarPad, val.regel.statusCode, val.regel.taalCode || '', val.regel.actief, isPrefix],
      )).rows[0];
      return mapRedirectRow(r);
    });
  },

  async verwijderRedirect(lade, siteId, redirectId) {
    return metLade(lade, async (q) => {
      const res = await q(
        `DELETE FROM app.sitebouwer_redirects WHERE id = $1 AND site_id = $2 AND user_id = $3 AND ruimte = $4`,
        [redirectId, siteId, lade.userId, lade.ruimte],
      );
      return (res.rowCount ?? 0) > 0;
    });
  },

  async lijstDomeinen(lade, siteId) {
    return metLade(lade, async (q) => {
      const { rows } = await q(
        `SELECT id, site_id, domein_host, is_primair, status, aangemaakt_op, bijgewerkt_op
         FROM app.sitebouwer_domein_koppelingen
         WHERE site_id = $1 AND user_id = $2 AND ruimte = $3
         ORDER BY is_primair DESC, aangemaakt_op ASC`,
        [siteId, lade.userId, lade.ruimte],
      );
      return rows.map(mapDomeinRow);
    });
  },

  async koppelDomein(lade, siteId, invoer) {
    const chk = canoniekDomein(invoer.domeinHost, { minLabels: 2 });
    if (!chk.ok) throw new SiteBouwerFout(chk.code, 400, chk);

    return metLade(lade, async (q) => {
      const eigenaar = (await q(
        `SELECT 1 FROM app.sitebouwer_sites WHERE id = $1 AND user_id = $2 AND ruimte = $3 LIMIT 1`,
        [siteId, lade.userId, lade.ruimte],
      )).rows[0];
      if (!eigenaar) throw new SiteBouwerFout('SITE_NIET_GEVONDEN', 404);

      if (invoer.isPrimair) {
        await q(
          `UPDATE app.sitebouwer_domein_koppelingen SET is_primair = false, bijgewerkt_op = now()
           WHERE site_id = $1 AND user_id = $2 AND ruimte = $3 AND is_primair = true`,
          [siteId, lade.userId, lade.ruimte],
        );
      }

      const status = invoer.status ?? 'actief';
      try {
        const r = (await q(
          `INSERT INTO app.sitebouwer_domein_koppelingen (user_id, ruimte, site_id, domein_host, is_primair, status)
           VALUES ($1, $2, $3, $4, $5, $6)
           ON CONFLICT (domein_host) DO UPDATE
             SET is_primair = EXCLUDED.is_primair,
                 status = EXCLUDED.status,
                 bijgewerkt_op = now()
           WHERE app.sitebouwer_domein_koppelingen.user_id = $1
             AND app.sitebouwer_domein_koppelingen.ruimte = $2
             AND app.sitebouwer_domein_koppelingen.site_id = $3
           RETURNING id, site_id, domein_host, is_primair, status, aangemaakt_op, bijgewerkt_op`,
          [lade.userId, lade.ruimte, siteId, chk.ascii, invoer.isPrimair === true, status],
        )).rows[0];
        if (!r) throw new SiteBouwerFout('DOMEIN_AL_GEKOPPELD', 409);
        return mapDomeinRow(r);
      } catch (err) {
        const code = String((err as { code?: string })?.code || '');
        if (code === '23505') throw new SiteBouwerFout('DOMEIN_AL_GEKOPPELD', 409);
        throw err;
      }
    });
  },

  async ontkoppelDomein(lade, siteId, koppelingId) {
    return metLade(lade, async (q) => {
      const res = await q(
        `DELETE FROM app.sitebouwer_domein_koppelingen WHERE id = $1 AND site_id = $2 AND user_id = $3 AND ruimte = $4`,
        [koppelingId, siteId, lade.userId, lade.ruimte],
      );
      return (res.rowCount ?? 0) > 0;
    });
  },

  async haalGepubliceerdeSiteOpHost(host) {
    const norm = normaliseerHost(host);
    if (!norm) return null;
    const sys = getPool('systeem');
    const row = (await sys.query(
      `SELECT k.site_id, k.domein_host, r.document_json
       FROM app.sitebouwer_domein_koppelingen k
       JOIN app.sitebouwer_sites s ON s.id = k.site_id
       JOIN app.sitebouwer_revisies r ON r.id = s.gepubliceerde_revisie_id
       WHERE k.domein_host = $1 AND k.status = 'actief' AND s.status = 'gepubliceerd'
       LIMIT 1`,
      [norm],
    )).rows[0];
    if (!row?.document_json) return null;
    const redirects = await pgSiteBouwerVitrineOpslag.haalRedirectsVoorSiteId(String(row.site_id));
    return {
      doc: row.document_json as SiteDocument,
      redirects,
      domeinHost: String(row.domein_host),
    };
  },

  async haalRedirectsVoorSiteId(siteId) {
    const sys = getPool('systeem');
    const { rows } = await sys.query(
      `SELECT id, van_pad, naar_pad, status_code, taal_code, actief, is_prefix
       FROM app.sitebouwer_redirects
       WHERE site_id = $1 AND actief = true
       ORDER BY aangemaakt_op ASC`,
      [siteId],
    );
    return rows.map(mapRedirectRow);
  },

  async haalVitrineExtraVoorSite(siteId) {
    const sys = getPool('systeem');
    const siteRow = (await sys.query(
      `SELECT aangepaste_code_json, robots_txt, privacy_instellingen_json
       FROM app.sitebouwer_sites WHERE id = $1::uuid LIMIT 1`,
      [siteId],
    )).rows[0];

    const rawCode = parseJsonObj<AangepasteCodeSlots>(siteRow?.aangepaste_code_json, {});
    const rawPriv = parseJsonObj<Partial<VitrineSiteInstellingen['privacyInstellingen']>>(siteRow?.privacy_instellingen_json, {});
    const instellingen: VitrineSiteInstellingen = {
      aangepasteCode: sanitiseerAangepasteCode(rawCode).slots,
      robotsTxt: String(siteRow?.robots_txt || ''),
      privacyInstellingen: {
        analyticsAan: rawPriv.analyticsAan !== false,
        dntRespecteren: rawPriv.dntRespecteren !== false,
      },
    };

    const blogRows = (await sys.query(
      `SELECT slug, titel, samenvatting, inhoud_html, omslag_media_url, auteur_naam, categorie, tags_json, leestijd_min, status, gepubliceerd_op, bijgewerkt_op
       FROM app.sitebouwer_blog_berichten
       WHERE site_id = $1::uuid AND status = 'gepubliceerd'
       ORDER BY gepubliceerd_op DESC NULLS LAST, aangemaakt_op DESC
       LIMIT 200`,
      [siteId],
    )).rows;

    const blogBerichten: BlogBerichtVoorGeo[] = blogRows.map((b: Record<string, unknown>) => ({
      slug: String(b.slug || ''),
      titel: String(b.titel || ''),
      samenvatting: String(b.samenvatting || ''),
      inhoudHtml: String(b.inhoud_html || ''),
      omslagMediaUrl: String(b.omslag_media_url || ''),
      auteurNaam: String(b.auteur_naam || ''),
      categorie: String(b.categorie || ''),
      tags: Array.isArray(b.tags_json) ? b.tags_json.map(String) : [],
      leestijdMin: Number(b.leestijd_min || 1),
      status: 'gepubliceerd',
      gepubliceerdOp: b.gepubliceerd_op ? new Date(String(b.gepubliceerd_op)).toISOString() : undefined,
      bijgewerktOp: b.bijgewerkt_op ? new Date(String(b.bijgewerkt_op)).toISOString() : undefined,
    }));

    const colRows = (await sys.query(
      `SELECT sleutel, dynamische_route FROM app.sitebouwer_cms_collecties
       WHERE site_id = $1::uuid AND dynamische_route <> ''`,
      [siteId],
    )).rows;
    const collectieRoutes: Record<string, string> = {};
    for (const c of colRows) {
      collectieRoutes[String(c.sleutel)] = String(c.dynamische_route);
    }

    return { instellingen, blogBerichten, collectieRoutes };
  },

  async haalVitrineInstellingen(lade, siteId) {
    return metLade(lade, async (q) => {
      const row = (await q(
        `SELECT aangepaste_code_json, robots_txt, privacy_instellingen_json
         FROM app.sitebouwer_sites WHERE id = $1::uuid AND user_id = $2 AND ruimte = $3 LIMIT 1`,
        [siteId, lade.userId, lade.ruimte],
      )).rows[0];
      if (!row) throw new SiteBouwerFout('SITE_NIET_GEVONDEN', 404);
      const rawCode = parseJsonObj<AangepasteCodeSlots>(row.aangepaste_code_json, {});
      const rawPriv = parseJsonObj<Partial<VitrineSiteInstellingen['privacyInstellingen']>>(row.privacy_instellingen_json, {});
      return {
        aangepasteCode: sanitiseerAangepasteCode(rawCode).slots,
        robotsTxt: String(row.robots_txt || ''),
        privacyInstellingen: {
          analyticsAan: rawPriv.analyticsAan !== false,
          dntRespecteren: rawPriv.dntRespecteren !== false,
        },
      };
    });
  },

  async slaVitrineInstellingenOp(lade, siteId, invoer) {
    return metLade(lade, async (q) => {
      const row = (await q(
        `SELECT aangepaste_code_json, robots_txt, privacy_instellingen_json
         FROM app.sitebouwer_sites WHERE id = $1::uuid AND user_id = $2 AND ruimte = $3 FOR UPDATE`,
        [siteId, lade.userId, lade.ruimte],
      )).rows[0];
      if (!row) throw new SiteBouwerFout('SITE_NIET_GEVONDEN', 404);
      const huidig: VitrineSiteInstellingen = {
        aangepasteCode: sanitiseerAangepasteCode(parseJsonObj<AangepasteCodeSlots>(row.aangepaste_code_json, {})).slots,
        robotsTxt: String(row.robots_txt || ''),
        privacyInstellingen: {
          analyticsAan: parseJsonObj<{ analyticsAan?: boolean }>(row.privacy_instellingen_json, {}).analyticsAan !== false,
          dntRespecteren: parseJsonObj<{ dntRespecteren?: boolean }>(row.privacy_instellingen_json, {}).dntRespecteren !== false,
        },
      };
      const next = normaliseerInstellingenInvoer(huidig, invoer);
      await q(
        `UPDATE app.sitebouwer_sites
         SET aangepaste_code_json = $4::jsonb,
             robots_txt = $5,
             privacy_instellingen_json = $6::jsonb,
             bijgewerkt_op = now()
         WHERE id = $1::uuid AND user_id = $2 AND ruimte = $3`,
        [
          siteId,
          lade.userId,
          lade.ruimte,
          JSON.stringify(next.instellingen.aangepasteCode),
          next.instellingen.robotsTxt,
          JSON.stringify(next.instellingen.privacyInstellingen),
        ],
      );
      return next;
    });
  },

  async registreerBezoek(invoer) {
    const sys = getPool('systeem');
    const siteRow = (await sys.query(
      `SELECT user_id, ruimte FROM app.sitebouwer_sites WHERE id = $1::uuid LIMIT 1`,
      [invoer.siteId],
    )).rows[0];
    if (!siteRow) return;
    const dag = (invoer.dagIso || new Date().toISOString()).slice(0, 10);
    const sessieHash = String(invoer.sessieDagHash || '').trim().slice(0, 64) || 'anon';
    await sys.query(
      `INSERT INTO app.sitebouwer_bezoeken_statistiek
         (user_id, ruimte, site_id, dag, pad, apparaat, verwijzer_domein, weergaven_teller, unieke_sessies_hash_teller, sessie_hashes_json)
       VALUES ($1, $2, $3::uuid, $4::date, $5, $6, $7, 1, 1, jsonb_build_array($8::text))
       ON CONFLICT (site_id, dag, pad, apparaat, verwijzer_domein) DO UPDATE
         SET weergaven_teller = app.sitebouwer_bezoeken_statistiek.weergaven_teller + 1,
             unieke_sessies_hash_teller = app.sitebouwer_bezoeken_statistiek.unieke_sessies_hash_teller
               + CASE
                   WHEN app.sitebouwer_bezoeken_statistiek.sessie_hashes_json ? $8::text THEN 0
                   ELSE 1
                 END,
             sessie_hashes_json = CASE
               WHEN app.sitebouwer_bezoeken_statistiek.sessie_hashes_json ? $8::text
                 THEN app.sitebouwer_bezoeken_statistiek.sessie_hashes_json
               WHEN jsonb_array_length(app.sitebouwer_bezoeken_statistiek.sessie_hashes_json) < 5000
                 THEN app.sitebouwer_bezoeken_statistiek.sessie_hashes_json || jsonb_build_array($8::text)
               ELSE app.sitebouwer_bezoeken_statistiek.sessie_hashes_json
             END`,
      [
        String(siteRow.user_id),
        String(siteRow.ruimte),
        invoer.siteId,
        dag,
        invoer.pad.slice(0, 200),
        invoer.apparaat,
        invoer.verwijzerDomein.slice(0, 120),
        sessieHash,
      ],
    );
  },

  async lijstBezoekStatistiek(lade, siteId, dagen = 30) {
    return metLade(lade, async (q) => {
      const { rows } = await q(
        `SELECT dag, pad, apparaat, verwijzer_domein, weergaven_teller, unieke_sessies_hash_teller
         FROM app.sitebouwer_bezoeken_statistiek
         WHERE site_id = $1::uuid AND user_id = $2 AND ruimte = $3
           AND dag >= CURRENT_DATE - ($4::int * INTERVAL '1 day')
         ORDER BY dag DESC, weergaven_teller DESC
         LIMIT 500`,
        [siteId, lade.userId, lade.ruimte, Math.max(1, Math.min(365, Math.round(dagen)))],
      );
      return rows.map((r: Record<string, unknown>) => ({
        dag: new Date(String(r.dag)).toISOString().slice(0, 10),
        pad: String(r.pad || '/'),
        apparaat: (['tablet', 'telefoon'].includes(String(r.apparaat)) ? String(r.apparaat) : 'computer') as BezoekStatistiekRij['apparaat'],
        verwijzerDomein: String(r.verwijzer_domein || ''),
        weergaven: Number(r.weergaven_teller || 0),
        uniekeSessies: Number(r.unieke_sessies_hash_teller || 0),
      }));
    });
  },

  async dsarVerzoek(lade, siteId, invoer) {
    const normEmail = String(invoer.email || '').trim().toLowerCase();
    if (!normEmail || !normEmail.includes('@')) {
      throw new SiteBouwerFout('DSAR_EMAIL_ONGELDIG', 400);
    }
    return metLade(lade, async (q) => {
      const siteOk = (await q(
        `SELECT 1 FROM app.sitebouwer_sites WHERE id = $1::uuid AND user_id = $2 AND ruimte = $3 LIMIT 1`,
        [siteId, lade.userId, lade.ruimte],
      )).rows[0];
      if (!siteOk) throw new SiteBouwerFout('SITE_NIET_GEVONDEN', 404);

      const inzRows = (await q(
        `SELECT id, formulier_id, site_id, status, waarden_json, contact_json, bron_pad, aangemaakt_op
         FROM app.sitebouwer_inzendingen
         WHERE site_id = $1::uuid AND user_id = $2 AND ruimte = $3
           AND lower(COALESCE(contact_json->>'email', '')) = $4`,
        [siteId, lade.userId, lade.ruimte, normEmail],
      )).rows;

      const reactieRows = (await q(
        `SELECT id, bericht_id, auteur_naam, auteur_email, inhoud, aangemaakt_op
         FROM app.sitebouwer_blog_reacties
         WHERE site_id = $1::uuid AND user_id = $2 AND ruimte = $3
           AND lower(auteur_email) = $4`,
        [siteId, lade.userId, lade.ruimte, normEmail],
      )).rows;

      const inzendingen: FormulierInzending[] = inzRows.map((r: Record<string, unknown>) => ({
        id: String(r.id),
        formulierId: String(r.formulier_id),
        siteId: String(r.site_id),
        status: (r.status as FormulierInzending['status']) || 'nieuw',
        waarden: parseJsonObj<Record<string, unknown>>(r.waarden_json, {}),
        contact: parseJsonObj<FormulierInzending['contact']>(r.contact_json, {}),
        bronPad: String(r.bron_pad || '/'),
        aangemaaktOp: new Date(String(r.aangemaakt_op)).toISOString(),
      }));
      const reacties = reactieRows.map((r: Record<string, unknown>) => ({
        id: String(r.id),
        berichtId: String(r.bericht_id),
        auteurNaam: String(r.auteur_naam || ''),
        auteurEmail: String(r.auteur_email || ''),
        inhoud: String(r.inhoud || ''),
        aangemaaktOp: new Date(String(r.aangemaakt_op)).toISOString(),
      }));

      const bundel = maakDsarExportBundel({ siteId, email: normEmail, inzendingen, reacties });
      if (invoer.actie === 'exporteren') {
        return {
          actie: 'exporteren',
          email: normEmail,
          gevondenAantal: bundel.gevondenAantal,
          verwijderdAantal: 0,
          exportBundel: bundel,
        };
      }

      const delInz = await q(
        `DELETE FROM app.sitebouwer_inzendingen
         WHERE site_id = $1::uuid AND user_id = $2 AND ruimte = $3
           AND lower(COALESCE(contact_json->>'email', '')) = $4`,
        [siteId, lade.userId, lade.ruimte, normEmail],
      );
      const delReact = await q(
        `DELETE FROM app.sitebouwer_blog_reacties
         WHERE site_id = $1::uuid AND user_id = $2 AND ruimte = $3
           AND lower(auteur_email) = $4`,
        [siteId, lade.userId, lade.ruimte, normEmail],
      );
      return {
        actie: 'wissen',
        email: normEmail,
        gevondenAantal: bundel.gevondenAantal,
        verwijderdAantal: (delInz.rowCount ?? 0) + (delReact.rowCount ?? 0),
      };
    });
  },
};

// ---------------------------------------------------------------------------
// Публічний обробник запитів вітрини (без реп’яшків порталу, із суворим VITRINE_CSP)
// ---------------------------------------------------------------------------

export interface VitrineVerzoekInvoer {
  host: string;
  pad: string;
  methode?: string;
  hostDoel?: HostDoel | null;
  slugFallback?: string | null;
  queryParams?: Record<string, string>;
  headers?: Record<string, string | string[] | undefined>;
  bezoekZaad?: string;
  body?: unknown;
}

export interface VitrineAntwoord {
  status: number;
  headers: Record<string, string>;
  body: string;
  bodyBuffer?: Buffer;
}

function injecteerSeoMeta(html: string, metaHtml: string): string {
  const markerRe = /<!-- sb:seo:begin -->[\s\S]*?<!-- sb:seo:end -->/i;
  if (markerRe.test(html)) {
    return html.replace(markerRe, () => `<!-- sb:seo:begin -->\n${metaHtml}\n<!-- sb:seo:end -->`);
  }
  const re = /<title>[\s\S]*?<\/title>\s*<meta name="description"[^>]*\/>/i;
  if (re.test(html)) {
    return html.replace(re, () => metaHtml);
  }
  return html.replace('</head>', () => `${metaHtml}\n</head>`);
}

function vitrineFoutHtml(titel: string, bericht: string): string {
  return `<!DOCTYPE html>\n<html lang="uk">\n<head>\n<meta charset="utf-8" />\n<meta name="viewport" content="width=device-width, initial-scale=1" />\n<title>${escHtml(titel)}</title>\n</head>\n<body style="font-family:system-ui,sans-serif;padding:48px 24px;text-align:center;color:#0f172a">\n<h1>${escHtml(titel)}</h1>\n<p>${escHtml(bericht)}</p>\n</body>\n</html>`;
}

function cmsItemsAlsBlogBerichten(
  collecties: readonly CmsCollectie[],
  items: readonly CmsItem[],
): BlogBerichtVoorGeo[] {
  const blogCol = collecties.find((c) => c.verticalId === 'blog' || c.sleutel === 'blog_artikelen' || c.sleutel === 'blog');
  if (!blogCol) return [];
  return items
    .filter((it) => it.collectieId === blogCol.id && it.status === 'gepubliceerd')
    .map((it) => {
      const w = it.gepubliceerdeWaarden ?? it.waarden;
      return {
        slug: it.slug,
        titel: String(w.titel ?? it.slug),
        samenvatting: String(w.samenvatting ?? ''),
        inhoudHtml: String(w.inhoud ?? w.beschrijving ?? ''),
        omslagMediaUrl: String(w.omslag ?? w.afbeelding ?? ''),
        auteurNaam: String(w.auteur ?? ''),
        categorie: String(w.categorie ?? ''),
        status: 'gepubliceerd',
        gepubliceerdOp: w.gepubliceerd_op ? String(w.gepubliceerd_op) : it.gepubliceerdOp ?? undefined,
        bijgewerktOp: it.bijgewerktOp,
      };
    });
}

function bouwDynamischeRoutes(
  collecties: readonly CmsCollectie[],
  items: readonly CmsItem[],
  routesMap: Record<string, string>,
): DynamischeRouteVoorGeo[] {
  const res: DynamischeRouteVoorGeo[] = [];
  for (const col of collecties) {
    if (col.rechten.lezen !== 'iedereen') continue;
    const rawPad = routesMap[col.sleutel] || `/${col.sleutel}`;
    const basisPad = normaliseerRedirectPad(rawPad) || `/${col.sleutel}`;
    const colItems = items
      .filter((it) => it.collectieId === col.id && it.status === 'gepubliceerd')
      .map((it) => {
        const w = it.gepubliceerdeWaarden ?? it.waarden;
        return {
          slug: it.slug,
          titel: String(w.titel ?? w.naam ?? w.vraag ?? it.slug),
          samenvatting: String(w.samenvatting ?? w.beschrijving ?? ''),
          bijgewerktOp: it.bijgewerktOp,
        };
      });
    res.push({
      collectieSleutel: col.sleutel,
      collectieNaam: col.naam,
      basisPad,
      items: colItems,
    });
  }
  return res;
}

function zoekInSite(invoer: {
  query: string;
  doc: SiteDocument;
  basisPad: string;
  blogBerichten: readonly BlogBerichtVoorGeo[];
  dynamischeRoutes: readonly DynamischeRouteVoorGeo[];
  aanbodItems: readonly AanbodKaartItem[];
}) {
  const q = invoer.query.trim().toLowerCase();
  const resultaten: Array<{ soort: 'pagina' | 'bericht' | 'cms' | 'aanbod'; titel: string; samenvatting: string; url: string; categorie?: string }> = [];
  if (!q) return resultaten;

  const extraheerTekst = (lijst: readonly SiteElement[]): string => {
    const delen: string[] = [];
    for (const el of lijst) {
      if (el.tekst) delen.push(el.tekst);
      if (el.subtekst) delen.push(el.subtekst);
      if (el.kinderen?.length) delen.push(extraheerTekst(el.kinderen));
    }
    return delen.join(' ');
  };

  for (const p of invoer.doc.paginas) {
    if (p.seo.noIndex || p.is404) continue;
    const pagTekst = p.secties.map((s) => extraheerTekst(s.kinderen)).join(' ');
    const bron = `${p.titel} ${p.seo.titel} ${p.seo.beschrijving} ${pagTekst}`.toLowerCase();
    if (bron.includes(q)) {
      resultaten.push({
        soort: 'pagina',
        titel: p.titel,
        samenvatting: p.seo.beschrijving || pagTekst.slice(0, 140),
        url: `${invoer.basisPad}${p.pad === '/' ? '/' : p.pad}`,
      });
    }
  }

  for (const b of invoer.blogBerichten) {
    if (b.status === 'concept') continue;
    const bron = `${b.titel} ${b.samenvatting || ''} ${b.categorie || ''} ${(b.tags || []).join(' ')} ${b.inhoudHtml || ''}`.toLowerCase();
    if (bron.includes(q)) {
      resultaten.push({
        soort: 'bericht',
        titel: b.titel,
        samenvatting: b.samenvatting || '',
        url: `${invoer.basisPad}/bericht/${encodeURIComponent(b.slug)}`,
        categorie: b.categorie,
      });
    }
  }

  for (const dyn of invoer.dynamischeRoutes) {
    for (const it of dyn.items) {
      if (`${it.titel} ${it.samenvatting || ''}`.toLowerCase().includes(q)) {
        resultaten.push({
          soort: 'cms',
          titel: it.titel,
          samenvatting: it.samenvatting || '',
          url: `${invoer.basisPad}${dyn.basisPad}/${encodeURIComponent(it.slug)}`,
          categorie: dyn.collectieNaam || dyn.collectieSleutel,
        });
      }
    }
  }

  for (const a of invoer.aanbodItems) {
    if (a.actief === false) continue;
    if (`${a.titel} ${a.samenvatting}`.toLowerCase().includes(q)) {
      resultaten.push({
        soort: 'aanbod',
        titel: a.titel,
        samenvatting: a.samenvatting,
        url: `${invoer.basisPad}/#${encodeURIComponent(a.slug)}`,
      });
    }
  }

  return resultaten.slice(0, 30);
}

function renderBlogLijstPaginaHtml(invoer: {
  doc: SiteDocument;
  posts: readonly BlogBerichtVoorGeo[];
  basisPad: string;
  basisUrl?: string;
}): string {
  const { doc, posts, basisPad, basisUrl } = invoer;
  const uk = doc.site.taal === 'uk';
  const cssHref = `${basisPad}/assets/site.css`;
  const canonical = basisUrl ? `${basisUrl}${basisPad}/blog` : '';
  const kaarten = posts.length
    ? posts.map((p) => {
        const img = veiligeAfbeeldingSrc(p.omslagMediaUrl);
        const href = `${basisPad}/bericht/${encodeURIComponent(p.slug)}`;
        const catLbl = vertaalBlogCategorie(p.categorie, doc.site.taal);
        return `<article class="sb-blog-kaart">${img ? `<img src="${escHtml(img)}" alt="${escHtml(p.titel)}" loading="lazy" />` : ''}${catLbl ? `<span class="sb-cms-badge">${escHtml(catLbl)}</span>` : ''}<h2><a href="${escHtml(href)}" style="color:inherit;text-decoration:none">${escHtml(p.titel)}</a></h2>${p.samenvatting ? `<p>${escHtml(p.samenvatting)}</p>` : ''}<a class="sb-cms-link" href="${escHtml(href)}">${escHtml(uk ? 'Читати далі' : 'Lees verder')}</a></article>`;
      }).join('\n')
    : `<p>${escHtml(uk ? 'Публікацій поки немає.' : 'Nog geen gepubliceerde berichten.')}</p>`;

  return `<!DOCTYPE html>
<html lang="${escHtml(doc.site.taal)}">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escHtml(uk ? 'Блог' : 'Blog')} — ${escHtml(doc.site.titel)}</title>
<meta name="description" content="${escHtml(doc.site.beschrijving || doc.site.titel)}" />
${canonical ? `<link rel="canonical" href="${escHtml(canonical)}" />` : ''}
<link rel="stylesheet" href="${escHtml(cssHref)}" />
</head>
<body>
<main style="max-width:1120px;margin:0 auto;padding:36px 24px">
<h1>${escHtml(uk ? 'Блог та новини' : 'Blog & nieuws')}</h1>
<p style="margin:8px 0 24px"><a href="${escHtml(basisPad || '/')}">${escHtml(uk ? '← На головну' : '← Terug naar start')}</a></p>
<div class="sb-blog-lijst">
${kaarten}
</div>
</main>
</body>
</html>`;
}

function renderBlogArtikelPaginaHtml(invoer: {
  doc: SiteDocument;
  post: BlogBerichtVoorGeo;
  reacties?: readonly BlogReactie[];
  basisPad: string;
  basisUrl?: string;
}): string {
  const { doc, post, reacties = [], basisPad, basisUrl } = invoer;
  const uk = doc.site.taal === 'uk';
  const cssHref = `${basisPad}/assets/site.css`;
  const canonical = basisUrl ? `${basisUrl}${basisPad}/bericht/${encodeURIComponent(post.slug)}` : '';
  const img = veiligeAfbeeldingSrc(post.omslagMediaUrl);
  const inhoud = sanitiseerRijkTekst(post.inhoudHtml || post.samenvatting || '');
  const catLbl = vertaalBlogCategorie(post.categorie, doc.site.taal);
  const goedgekeurd = reacties.filter((r) => r.status === 'goedgekeurd');
  const reactiesHtml = goedgekeurd.length
    ? goedgekeurd.map((r) => `<li class="sb-blog-reactie-item"><strong>${escHtml(r.auteurNaam)}</strong> <time datetime="${escHtml(r.aangemaaktOp)}">${escHtml(r.aangemaaktOp.slice(0, 10))}</time><p>${escHtml(r.inhoud)}</p></li>`).join('')
    : `<li class="sb-blog-reactie-leeg">${escHtml(uk ? 'Поки що немає схвалених коментарів.' : 'Nog geen goedgekeurde reacties.')}</li>`;
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    headline: post.titel,
    description: post.samenvatting || post.titel,
    inLanguage: doc.site.taal,
    ...(canonical ? { url: canonical } : {}),
    ...(post.gepubliceerdOp ? { datePublished: post.gepubliceerdOp } : {}),
    ...(post.auteurNaam ? { author: { '@type': 'Person', name: post.auteurNaam } } : {}),
    ...(img ? { image: img } : {}),
  };

  return `<!DOCTYPE html>
<html lang="${escHtml(doc.site.taal)}">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escHtml(post.titel)} — ${escHtml(doc.site.titel)}</title>
<meta name="description" content="${escHtml(post.samenvatting || post.titel)}" />
${canonical ? `<link rel="canonical" href="${escHtml(canonical)}" />` : ''}
<script type="application/ld+json">${veiligJsonLd(jsonLd)}</script>
<link rel="stylesheet" href="${escHtml(cssHref)}" />
</head>
<body>
<main style="max-width:860px;margin:0 auto;padding:36px 24px">
<p style="margin:0 0 18px"><a href="${escHtml(`${basisPad}/blog`)}">${escHtml(uk ? '← Усі статті блогу' : '← Alle blogartikelen')}</a></p>
<article class="sb-kaart">
${catLbl ? `<span class="sb-cms-badge">${escHtml(catLbl)}</span>` : ''}
<h1>${escHtml(post.titel)}</h1>
<small style="opacity:.75">${[post.auteurNaam, post.gepubliceerdOp?.slice(0, 10), post.leestijdMin ? `${post.leestijdMin} ${uk ? 'хв читання' : 'min lezen'}` : ''].filter(Boolean).map(escHtml).join(' · ')}</small>
${img ? `<img src="${escHtml(img)}" alt="${escHtml(post.titel)}" style="width:100%;max-height:420px;object-fit:cover;border-radius:12px" />` : ''}
<div class="sb-blog-inhoud">${inhoud}</div>
</article>
<section class="sb-blog-reacties" aria-live="polite" style="margin-top:24px">
<h2>${escHtml(uk ? 'Коментарі' : 'Reacties')} (${goedgekeurd.length})</h2>
<ul class="sb-blog-reacties-lijst">${reactiesHtml}</ul>
</section>
</main>
</body>
</html>`;
}

function renderDynamischeCmsPaginaHtml(invoer: {
  doc: SiteDocument;
  dyn: DynamischeRouteVoorGeo;
  item?: { slug: string; titel: string; samenvatting?: string };
  cmsItem?: CmsItem;
  collectie?: CmsCollectie;
  basisPad: string;
}): string {
  const { doc, dyn, item, cmsItem, basisPad } = invoer;
  const uk = doc.site.taal === 'uk';
  const cssHref = `${basisPad}/assets/site.css`;
  if (!item) {
    const kaarten = dyn.items.map((it) =>
      `<article class="sb-cms-kaart"><h2><a href="${escHtml(`${basisPad}${dyn.basisPad}/${encodeURIComponent(it.slug)}`)}" style="color:inherit;text-decoration:none">${escHtml(it.titel)}</a></h2>${it.samenvatting ? `<p>${escHtml(it.samenvatting)}</p>` : ''}</article>`,
    ).join('\n');
    return `<!DOCTYPE html>\n<html lang="${escHtml(doc.site.taal)}">\n<head>\n<meta charset="utf-8" />\n<meta name="viewport" content="width=device-width, initial-scale=1" />\n<title>${escHtml(dyn.collectieNaam || dyn.collectieSleutel)} — ${escHtml(doc.site.titel)}</title>\n<link rel="stylesheet" href="${escHtml(cssHref)}" />\n</head>\n<body>\n<main style="max-width:1120px;margin:0 auto;padding:36px 24px">\n<h1>${escHtml(dyn.collectieNaam || dyn.collectieSleutel)}</h1>\n<div class="sb-cms-rooster" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:16px">\n${kaarten}\n</div>\n</main>\n</body>\n</html>`;
  }
  const w = cmsItem ? (cmsItem.gepubliceerdeWaarden ?? cmsItem.waarden) : {};
  const extraVelden = Object.entries(w)
    .filter(([k, val]) => val !== null && val !== undefined && val !== '' && k !== 'titel' && k !== 'naam')
    .map(([k, val]) => {
      if (typeof val === 'string' && val.includes('<')) {
        return `<div class="sb-cms-veld">${sanitiseerRijkTekst(val)}</div>`;
      }
      return `<p><strong>${escHtml(k)}:</strong> ${escHtml(Array.isArray(val) ? val.join(', ') : val)}</p>`;
    })
    .join('\n');
  return `<!DOCTYPE html>\n<html lang="${escHtml(doc.site.taal)}">\n<head>\n<meta charset="utf-8" />\n<meta name="viewport" content="width=device-width, initial-scale=1" />\n<title>${escHtml(item.titel)} — ${escHtml(doc.site.titel)}</title>\n<link rel="stylesheet" href="${escHtml(cssHref)}" />\n</head>\n<body>\n<main style="max-width:860px;margin:0 auto;padding:36px 24px">\n<p><a href="${escHtml(`${basisPad}${dyn.basisPad}`)}">${escHtml(uk ? '← До колекції' : '← Terug naar overzicht')}</a></p>\n<article class="sb-kaart"><h1>${escHtml(item.titel)}</h1>${item.samenvatting ? `<p>${escHtml(item.samenvatting)}</p>` : ''}${extraVelden}</article>\n</main>\n</body>\n</html>`;
}

/** Обробляє вхідний HTTP-запит публічної вітрини (власний домен або /s/<slug>). Повертає 200 / 301 / 302 / 404 / 405 без жодних cookie порталу. */
export async function behandelVitrineVerzoek(
  invoer: VitrineVerzoekInvoer,
  deps: {
    vitrineOpslag?: SiteBouwerVitrineOpslag;
    siteOpslag?: SiteBouwerOpslag;
    cmsOpslag?: Pick<SiteBouwerCmsOpslag, 'haalPubliekeSiteGegevens'> & Partial<Pick<SiteBouwerCmsOpslag, 'haalPubliekeBlogGegevens'>>;
    aanbodOpslag?: Pick<SiteBouwerAanbodOpslag, 'haalPubliekeLijst'>;
    mediaOpslag?: Pick<SiteBouwerMediaOpslag, 'haalPubliekeMediaOpId'>;
    blogBerichten?: readonly BlogBerichtVoorGeo[];
  } = {},
): Promise<VitrineAntwoord> {
  const vitrineOpslag = deps.vitrineOpslag ?? pgSiteBouwerVitrineOpslag;
  const siteOpslag = deps.siteOpslag ?? pgSiteBouwerOpslag;
  const cmsOpslag = deps.cmsOpslag ?? (!deps.vitrineOpslag ? pgSiteBouwerCmsOpslag : undefined);
  const aanbodOpslag = deps.aanbodOpslag ?? (!deps.vitrineOpslag ? pgSiteBouwerAanbodOpslag : undefined);
  const mediaOpslag = deps.mediaOpslag ?? (!deps.vitrineOpslag ? pgSiteBouwerMediaOpslag : undefined);
  const methode = String(invoer.methode || 'GET').toUpperCase();
  const basisKoppen = {
    'Content-Security-Policy': VITRINE_CSP,
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
  };

  // Відокремлюємо query-рядок для пошуку та Image-Proxy
  const ruwVolPad = String(invoer.pad || '/');
  const qIdx = ruwVolPad.indexOf('?');
  const padZonderQ = qIdx >= 0 ? ruwVolPad.slice(0, qIdx) : ruwVolPad;
  const isStatistiekBeacon = padZonderQ === '/api/vitrine/statistieken/gebeurtenis' && methode === 'POST';

  if (methode !== 'GET' && methode !== 'HEAD' && !isStatistiekBeacon) {
    return {
      status: 405,
      headers: { ...basisKoppen, 'Content-Type': 'text/plain; charset=utf-8', Allow: 'GET, HEAD' },
      body: 'Method not allowed',
    };
  }

  const parsedQuery: Record<string, string> = { ...(invoer.queryParams || {}) };
  if (qIdx >= 0) {
    const sp = new URLSearchParams(ruwVolPad.slice(qIdx + 1));
    sp.forEach((v, k) => {
      if (!(k in parsedQuery)) parsedQuery[k] = v;
    });
  }

  // Прямий публічний Image-Proxy (/api/vitrine/media/:id/v1/fill/...)
  if (padZonderQ.startsWith('/api/vitrine/media/') && mediaOpslag?.haalPubliekeMediaOpId) {
    const hdr = invoer.headers || {};
    const proxyRes = await behandelVitrineMediaProxyVerzoek(
      {
        pad: ruwVolPad,
        methode,
        ifNoneMatch: String(hdr['if-none-match'] || hdr['If-None-Match'] || ''),
        accept: String(hdr.accept || hdr.Accept || ''),
        lqip: parsedQuery.lqip === '1',
      },
      { mediaOpslag },
    );
    return {
      status: proxyRes.status,
      headers: proxyRes.headers,
      body: proxyRes.body.toString('base64'),
      bodyBuffer: proxyRes.body,
    };
  }

  if (invoer.hostDoel && invoer.hostDoel.dienst !== 'vitrine' && !invoer.slugFallback) {
    return {
      status: 404,
      headers: { ...basisKoppen, 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
      body: methode === 'HEAD' ? '' : vitrineFoutHtml('404', 'Вітрину не налаштовано для цього хоста.'),
    };
  }

  const host = normaliseerHost(invoer.host);
  let gevonden = host ? await vitrineOpslag.haalGepubliceerdeSiteOpHost(host).catch(() => null) : null;

  if (!gevonden) {
    const slug = invoer.slugFallback || (invoer.hostDoel?.dienst === 'vitrine' ? invoer.hostDoel.doelPadCode : '');
    if (slug) {
      const doc = await siteOpslag.haalGepubliceerdeSiteOpSlug(slug).catch(() => null);
      if (doc) {
        const redirects = await vitrineOpslag.haalRedirectsVoorSiteId(doc.site.id).catch(() => []);
        gevonden = { doc, redirects, domeinHost: host };
      }
    }
  }

  if (!gevonden) {
    return {
      status: 404,
      headers: { ...basisKoppen, 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
      body: methode === 'HEAD' ? '' : vitrineFoutHtml('404', 'Сайт не знайдено або ще не опубліковано.'),
    };
  }

  const { doc, redirects } = gevonden;
  const normPad = normaliseerRedirectPad(padZonderQ);
  if (!normPad) {
    return {
      status: 404,
      headers: { ...basisKoppen, 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
      body: methode === 'HEAD' ? '' : vitrineFoutHtml('404', 'Некоректний шлях сторінки.'),
    };
  }

  const basisPad = invoer.slugFallback ? `/s/${doc.site.slug}` : '';
  const basisUrl = host ? `https://${host}` : undefined;
  const canonicalBasisUrl = basisUrl ? `${basisUrl}${basisPad}` : undefined;

  // 1) Перевіряємо точні та префіксні 301/302 перенаправлення
  const redirectHit = zoekRedirectVoorPad(redirects, normPad);
  if (redirectHit) {
    const schoonDoel = redirectHit.naarPad.replace(/[\r\n\u0000-\u001f\u007f]/g, '');
    const doelLocatie = basisPad && schoonDoel.startsWith('/')
      ? `${basisPad}${schoonDoel === '/' ? '' : schoonDoel}`
      : schoonDoel;
    return {
      status: redirectHit.statusCode,
      headers: {
        ...basisKoppen,
        Location: doelLocatie,
        'Cache-Control': redirectHit.statusCode === 301 ? 'public, max-age=60' : 'no-store',
        'Content-Type': 'text/plain; charset=utf-8',
      },
      body: methode === 'HEAD' ? '' : `Redirect ${redirectHit.statusCode} -> ${doelLocatie}`,
    };
  }

  const pubGegevens = cmsOpslag?.haalPubliekeSiteGegevens
    ? await cmsOpslag.haalPubliekeSiteGegevens(doc.site.id).catch(() => ({ cmsCollecties: [], cmsItems: [], formulieren: [] }))
    : { cmsCollecties: [], cmsItems: [], formulieren: [] };
  const pubAanbod = aanbodOpslag?.haalPubliekeLijst
    ? await aanbodOpslag.haalPubliekeLijst({ siteId: doc.site.id }).catch(() => null)
    : null;
  const extra = vitrineOpslag.haalVitrineExtraVoorSite
    ? await vitrineOpslag.haalVitrineExtraVoorSite(doc.site.id).catch(() => ({ instellingen: STANDAARD_INSTELLINGEN, blogBerichten: [], collectieRoutes: {} }))
    : { instellingen: STANDAARD_INSTELLINGEN, blogBerichten: [], collectieRoutes: {} };
  const cmsBlogRes = cmsOpslag?.haalPubliekeBlogGegevens
    ? await cmsOpslag.haalPubliekeBlogGegevens({ siteId: doc.site.id }).catch(() => null)
    : null;

  const blogOpSlug = new Map<string, BlogBerichtVoorGeo>();
  const voegBlogToe = (b: BlogBerichtVoorGeo) => {
    const sl = String(b.slug || '').trim();
    if (sl && !blogOpSlug.has(sl)) blogOpSlug.set(sl, b);
  };
  for (const b of deps.blogBerichten || []) voegBlogToe(b);
  for (const b of extra.blogBerichten || []) voegBlogToe(b);
  for (const b of cmsBlogRes?.berichten || []) {
    voegBlogToe({
      id: b.id,
      slug: b.slug,
      titel: b.titel,
      samenvatting: b.samenvatting || '',
      inhoudHtml: b.inhoudHtml || '',
      omslagMediaUrl: b.omslagMediaUrl ?? undefined,
      auteurNaam: b.auteurNaam ?? undefined,
      categorie: b.categorie ?? undefined,
      tags: b.tags,
      leestijdMin: b.leestijdMin,
      status: b.status,
      gepubliceerdOp: b.gepubliceerdOp ?? undefined,
      bijgewerktOp: b.bijgewerktOp ?? undefined,
    });
  }
  const blogBerichten: BlogBerichtVoorGeo[] = [...blogOpSlug.values()];
  if (blogBerichten.length === 0) {
    blogBerichten.push(...cmsItemsAlsBlogBerichten(pubGegevens.cmsCollecties, pubGegevens.cmsItems));
  }
  const pubBlog = blogBerichten.filter((b) => b.status !== 'concept' && b.slug);
  const reactieOpId = new Map<string, BlogReactie>();
  const pubGegevensReacties = 'blogReacties' in pubGegevens && Array.isArray(pubGegevens.blogReacties)
    ? pubGegevens.blogReacties
    : [];
  const cmsBlogReacties = cmsBlogRes?.reactiesPerBericht
    ? Object.values(cmsBlogRes.reactiesPerBericht).flat()
    : [];
  for (const r of [...pubGegevensReacties, ...cmsBlogReacties]) {
    if (r && r.status === 'goedgekeurd' && r.id && !reactieOpId.has(r.id)) {
      reactieOpId.set(r.id, r);
    }
  }
  const alleBlogReacties: BlogReactie[] = [...reactieOpId.values()];
  const dynamischeRoutes = bouwDynamischeRoutes(pubGegevens.cmsCollecties, pubGegevens.cmsItems, extra.collectieRoutes);

  if (isStatistiekBeacon) {
    const bodyObj = (invoer.body && typeof invoer.body === 'object' && !Array.isArray(invoer.body) ? invoer.body : {}) as Record<string, unknown>;
    const beaconPad = normaliseerRedirectPad(String(bodyObj.pad || '/')) || '/';
    const priv = extra.instellingen.privacyInstellingen;
    const hdr = invoer.headers || {};
    const dnt = String(hdr.dnt || hdr.DNT || '');
    if (priv.analyticsAan && !(priv.dntRespecteren && dnt === '1') && vitrineOpslag.registreerBezoek) {
      const ua = String(hdr['user-agent'] || hdr['User-Agent'] || '');
      const ref = String(bodyObj.referrer || hdr.referer || hdr.Referer || '');
      const dagIso = new Date().toISOString().slice(0, 10);
      await vitrineOpslag.registreerBezoek({
        siteId: doc.site.id,
        pad: beaconPad,
        apparaat: herkenApparaatUitUserAgent(ua),
        verwijzerDomein: normaliseerVerwijzerDomein(ref, host),
        sessieDagHash: hashBezoekerSessieDag({
          siteId: doc.site.id,
          dagIso,
          bezoekZaad: invoer.bezoekZaad || 'anoniem',
          userAgent: ua,
        }),
        dagIso,
      }).catch(() => undefined);
    }
    return {
      status: 202,
      headers: { ...basisKoppen, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
      body: JSON.stringify({ ok: true }),
    };
  }

  // 2) Миттєвий пошук (/api/vitrine/zoek)
  if (normPad === '/api/vitrine/zoek') {
    const q = String(parsedQuery.q || '');
    const resultaten = zoekInSite({
      query: q,
      doc,
      basisPad,
      blogBerichten: pubBlog,
      dynamischeRoutes,
      aanbodItems: pubAanbod?.items ?? [],
    });
    return {
      status: 200,
      headers: { ...basisKoppen, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=30' },
      body: methode === 'HEAD' ? '' : JSON.stringify({ ok: true, query: q, totaal: resultaten.length, resultaten }),
    };
  }

  const uitvoer = compileerSiteNaarStatisch(doc, {
    basisPad,
    basisUrl,
    actieUrlFormulieren: '/api/vitrine/inzending',
    actieUrlAanbod: '/api/vitrine/aanbod/bestellen',
    cmsCollecties: pubGegevens.cmsCollecties,
    cmsItems: pubGegevens.cmsItems,
    formulieren: pubGegevens.formulieren,
    aanbodItems: pubAanbod?.items ?? [],
    blogBerichten: pubBlog,
    blogReacties: alleBlogReacties,
    dynamischeRoutes,
    aangepasteCode: extra.instellingen.aangepasteCode,
    aangepasteRobotsTxt: extra.instellingen.robotsTxt,
    analyticsBeacon: Boolean(extra.instellingen?.privacyInstellingen?.analyticsAan),
  });

  // 3) Статичні й GEO/WebMCP файли відкритості
  if (normPad === '/assets/site.css') {
    return {
      status: 200,
      headers: { ...basisKoppen, 'Content-Type': 'text/css; charset=utf-8', 'Cache-Control': 'public, max-age=120' },
      body: methode === 'HEAD' ? '' : (uitvoer.bestanden['assets/site.css'] || ''),
    };
  }

  if (normPad === '/assets/site.js' && uitvoer.bestanden['assets/site.js']) {
    return {
      status: 200,
      headers: { ...basisKoppen, 'Content-Type': 'application/javascript; charset=utf-8', 'Cache-Control': 'public, max-age=120' },
      body: methode === 'HEAD' ? '' : uitvoer.bestanden['assets/site.js'],
    };
  }

  if (normPad === '/sitemap_index.xml') {
    const xml = bouwSitemapIndexXml({
      doc,
      basisUrl,
      basisPad,
      blogBerichten: pubBlog,
      dynamischeRoutes,
    });
    return {
      status: 200,
      headers: { ...basisKoppen, 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=120' },
      body: methode === 'HEAD' ? '' : xml,
    };
  }

  if (normPad === '/sitemap.xml' || normPad === '/sitemap-blog.xml' || normPad === '/sitemap-cms.xml') {
    const xml = normPad === '/sitemap-blog.xml'
      ? bouwSitemapXml({ doc: { ...doc, paginas: [] }, basisUrl, basisPad, blogBerichten: pubBlog })
      : normPad === '/sitemap-cms.xml'
        ? bouwSitemapXml({ doc: { ...doc, paginas: [] }, basisUrl, basisPad, dynamischeRoutes })
        : bouwSitemapXml({ doc, basisUrl, basisPad, blogBerichten: pubBlog, dynamischeRoutes });
    return {
      status: 200,
      headers: { ...basisKoppen, 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=120' },
      body: methode === 'HEAD' ? '' : xml,
    };
  }

  if (normPad === '/robots.txt') {
    const robots = bouwRobotsTxt({
      basisUrl,
      basisPad,
      aangepasteRobotsTxt: extra.instellingen.robotsTxt,
    });
    return {
      status: 200,
      headers: { ...basisKoppen, 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=120' },
      body: methode === 'HEAD' ? '' : robots,
    };
  }

  if (normPad === '/llms.txt') {
    const llms = bouwLlmsTxt(doc, {
      basisUrl,
      basisPad,
      blogBerichten: pubBlog,
      dynamischeRoutes,
      aanbodItems: pubAanbod?.items ?? [],
      cmsCollecties: pubGegevens.cmsCollecties,
      cmsItems: pubGegevens.cmsItems,
      formulieren: pubGegevens.formulieren,
    });
    return {
      status: 200,
      headers: { ...basisKoppen, 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=120' },
      body: methode === 'HEAD' ? '' : llms,
    };
  }

  if (normPad === '/.well-known/mcp.json') {
    const manifest = bouwWebMcpManifest(doc, {
      basisUrl,
      basisPad,
      heeftBlog: pubBlog.length > 0,
      heeftAanbod: Boolean(pubAanbod?.items?.length),
      formulieren: pubGegevens.formulieren,
    });
    return {
      status: 200,
      headers: { ...basisKoppen, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=120' },
      body: methode === 'HEAD' ? '' : `${JSON.stringify(manifest, null, 2)}\n`,
    };
  }

  if (normPad === '/rss.xml') {
    const rss = bouwRssXml(doc, { basisUrl, basisPad, blogBerichten: pubBlog });
    return {
      status: 200,
      headers: { ...basisKoppen, 'Content-Type': 'application/rss+xml; charset=utf-8', 'Cache-Control': 'public, max-age=120' },
      body: methode === 'HEAD' ? '' : rss,
    };
  }

  const noteerBezoek = async () => {
    if (methode !== 'GET' || !vitrineOpslag.registreerBezoek) return;
    const priv = extra.instellingen.privacyInstellingen;
    if (!priv.analyticsAan) return;
    const hdr = invoer.headers || {};
    const dnt = String(hdr.dnt || hdr.DNT || '');
    if (priv.dntRespecteren && dnt === '1') return;
    const ua = String(hdr['user-agent'] || hdr['User-Agent'] || '');
    const ref = String(hdr.referer || hdr.Referer || '');
    const dagIso = new Date().toISOString().slice(0, 10);
    await vitrineOpslag.registreerBezoek({
      siteId: doc.site.id,
      pad: normPad,
      apparaat: herkenApparaatUitUserAgent(ua),
      verwijzerDomein: normaliseerVerwijzerDomein(ref, host),
      sessieDagHash: hashBezoekerSessieDag({
        siteId: doc.site.id,
        dagIso,
        bezoekZaad: invoer.bezoekZaad || 'anoniem',
        userAgent: ua,
      }),
      dagIso,
    }).catch(() => undefined);
  };

  // 4) Статичні сторінки сайту (включно з мовними підшляхами /<taal>/...)
  const htmlKey = normPad === '/' ? 'index.html' : `${normPad.replace(/^\/+/, '')}/index.html`;
  const pagina = doc.paginas.find((p) => (normaliseerRedirectPad(p.pad) || '/') === normPad);
  const directUitvoerHtml = uitvoer.bestanden[htmlKey] || '';

  if (pagina || (directUitvoerHtml && !normPad.startsWith('/bericht/') && normPad !== '/blog')) {
    const ruweHtml = directUitvoerHtml;
    if (ruweHtml) {
      const verrijktHtml = pagina
        ? injecteerSeoMeta(
            ruweHtml,
            bouwPaginaSeoMetaHtml({
              doc,
              pagina,
              seo: { ...(pagina.seo as SeoUitgebreid), ...(pagina.seoUitgebreid || {}) },
              basisUrl: canonicalBasisUrl,
            }),
          )
        : ruweHtml;
      await noteerBezoek();
      return {
        status: 200,
        headers: { ...basisKoppen, 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' },
        body: methode === 'HEAD' ? '' : verrijktHtml,
      };
    }
  }

  // 5) Підмаршрути Блогу (/blog, /bericht/:slug, /post/:slug) без 404 на F5
  if (normPad === '/blog') {
    await noteerBezoek();
    const html = renderBlogLijstPaginaHtml({ doc, posts: pubBlog, basisPad, basisUrl });
    return {
      status: 200,
      headers: { ...basisKoppen, 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' },
      body: methode === 'HEAD' ? '' : html,
    };
  }

  const veiligDecodePad = (s: string): string | null => {
    try {
      return decodeURIComponent(s);
    } catch {
      return null;
    }
  };

  const blogMatch = /^\/(?:bericht|post)\/([^/]+)$/.exec(normPad);
  if (blogMatch) {
    const postSlug = veiligDecodePad(blogMatch[1]);
    const post = postSlug ? pubBlog.find((b) => b.slug === postSlug) : undefined;
    if (post) {
      await noteerBezoek();
      const postReacties = alleBlogReacties.filter((r) => Boolean(post.id && r.berichtId === post.id));
      const html = renderBlogArtikelPaginaHtml({ doc, post, reacties: postReacties, basisPad, basisUrl });
      return {
        status: 200,
        headers: { ...basisKoppen, 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' },
        body: methode === 'HEAD' ? '' : html,
      };
    }
  }

  // 6) Динамічні сторінки CMS (/:collectie, /:collectie/:slug) без 404 на F5
  for (const dyn of dynamischeRoutes) {
    if (normPad === dyn.basisPad) {
      await noteerBezoek();
      const col = pubGegevens.cmsCollecties.find((c) => c.sleutel === dyn.collectieSleutel);
      const html = renderDynamischeCmsPaginaHtml({ doc, dyn, collectie: col, basisPad });
      return {
        status: 200,
        headers: { ...basisKoppen, 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' },
        body: methode === 'HEAD' ? '' : html,
      };
    }
    if (normPad.startsWith(`${dyn.basisPad}/`)) {
      const restSlug = veiligDecodePad(normPad.slice(dyn.basisPad.length + 1));
      if (restSlug && !restSlug.includes('/')) {
        const matchItem = dyn.items.find((it) => it.slug === restSlug);
        if (matchItem) {
          await noteerBezoek();
          const col = pubGegevens.cmsCollecties.find((c) => c.sleutel === dyn.collectieSleutel);
          const cmsItem = pubGegevens.cmsItems.find((ci) => ci.collectieId === col?.id && ci.slug === restSlug);
          const html = renderDynamischeCmsPaginaHtml({ doc, dyn, item: matchItem, cmsItem, collectie: col, basisPad });
          return {
            status: 200,
            headers: { ...basisKoppen, 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' },
            body: methode === 'HEAD' ? '' : html,
          };
        }
      }
    }
  }

  // 7) Сторінка 404
  const pag404 = doc.paginas.find((p) => p.is404);
  if (pag404) {
    const key404 = pag404.pad === '/' ? 'index.html' : `${pag404.pad.replace(/^\/+/, '')}/index.html`;
    const html404 = injecteerSeoMeta(
      uitvoer.bestanden[key404] || vitrineFoutHtml('404', 'Сторінку не знайдено.'),
      bouwPaginaSeoMetaHtml({ doc, pagina: pag404, basisUrl: canonicalBasisUrl }),
    );
    return {
      status: 404,
      headers: { ...basisKoppen, 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
      body: methode === 'HEAD' ? '' : html404,
    };
  }
  return {
    status: 404,
    headers: { ...basisKoppen, 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
    body: methode === 'HEAD' ? '' : vitrineFoutHtml('404', 'Сторінку не знайдено / Pagina niet gevonden.'),
  };
}

// ---------------------------------------------------------------------------
// Захищені маршрути керування доменами, перенаправленнями, SEO/GEO та DSAR (/api/owner/sitebouwer/vitrine/*)
// ---------------------------------------------------------------------------

type SessionOk = {
  user: { id: string; email?: string; role?: string; name?: string };
  service?: string;
};
type RequireSession = (event: Record<string, unknown>, body: unknown) => Promise<SessionOk | { errorCode: string }>;
type Ctx = { event: Record<string, unknown>; body: unknown };

export interface SiteBouwerVitrineRouteDeps {
  requireSession: RequireSession;
  vlagAan: (user: { id: string }) => Promise<boolean>;
  opslag?: SiteBouwerOpslag;
  vitrineOpslag?: SiteBouwerVitrineOpslag;
  ladeFn?: (userId: string, body: unknown) => Promise<Lade>;
  auditFn?: typeof auditToevoegen;
  rateLimitFn?: typeof rateLimit;
}

const bObj = (b: unknown): Record<string, unknown> => (b && typeof b === 'object' ? (b as Record<string, unknown>) : {});

async function standaardLade(userId: string, body: unknown): Promise<Lade> {
  const tab = bObj(body).tabContext;
  try {
    return { userId, ruimte: await gegevensRuimteVeilig(userId, { tabContext: typeof tab === 'string' ? tab : '' }) };
  } catch {
    return { userId, ruimte: 'prive' };
  }
}

export function createSiteBouwerVitrineRoutes(deps: SiteBouwerVitrineRouteDeps) {
  const opslag = deps.opslag ?? pgSiteBouwerOpslag;
  const vitrineOpslag = deps.vitrineOpslag ?? pgSiteBouwerVitrineOpslag;
  const ladeFn = deps.ladeFn ?? standaardLade;
  const auditFn = deps.auditFn ?? auditToevoegen;
  const rlFn = deps.rateLimitFn ?? rateLimit;

  const toegang = async (ctx: Ctx, sleutel: string, maxPerMin = 60) => {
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
    const lim = await rlFn(`sitebouwer-vitrine:${sleutel}:${auth.user.id}`, maxPerMin, 60);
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
    'POST /api/owner/sitebouwer/vitrine/overzicht': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'overzicht', 90);
      if ('fout' in r) return r.fout;
      try {
        const siteId = String(r.body.siteId || '');
        const geladen = await opslag.laadSite(r.lade, siteId);
        if (!geladen) return json({ ok: false, error: 'SITE_NIET_GEVONDEN' }, 404);
        const [redirects, domeinen, instellingen, statistiek] = await Promise.all([
          vitrineOpslag.lijstRedirects(r.lade, siteId),
          vitrineOpslag.lijstDomeinen(r.lade, siteId),
          vitrineOpslag.haalVitrineInstellingen ? vitrineOpslag.haalVitrineInstellingen(r.lade, siteId).catch(() => STANDAARD_INSTELLINGEN) : Promise.resolve(STANDAARD_INSTELLINGEN),
          vitrineOpslag.lijstBezoekStatistiek ? vitrineOpslag.lijstBezoekStatistiek(r.lade, siteId, 30).catch(() => []) : Promise.resolve([]),
        ]);
        return json({ ok: true, ruimte: r.lade.ruimte, redirects, domeinen, instellingen, statistiek });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/vitrine/redirect/opslaan': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'redirect-opslaan', 40);
      if ('fout' in r) return r.fout;
      try {
        const siteId = String(r.body.siteId || '');
        const vanPad = String(r.body.vanPad || '');
        const regel = await vitrineOpslag.zetRedirect(r.lade, siteId, {
          id: typeof r.body.id === 'string' ? r.body.id : undefined,
          vanPad,
          naarPad: String(r.body.naarPad || ''),
          statusCode: Number(r.body.statusCode) === 302 ? 302 : 301,
          taalCode: typeof r.body.taalCode === 'string' ? r.body.taalCode : '',
          actief: r.body.actief !== false,
          isPrefix: r.body.isPrefix === true || vanPad.trim().endsWith('/*'),
        });
        await audit(r.auth.user.id, 'owner.sitebouwer.vitrine.redirect', r.lade, {
          siteId,
          vanPad: regel.vanPad,
          naarPad: regel.naarPad,
          statusCode: regel.statusCode,
          isPrefix: Boolean(regel.isPrefix),
        });
        return json({ ok: true, regel });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/vitrine/redirect/verwijderen': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'redirect-verwijderen', 40);
      if ('fout' in r) return r.fout;
      try {
        const siteId = String(r.body.siteId || '');
        const redirectId = String(r.body.redirectId || '');
        const gewist = await vitrineOpslag.verwijderRedirect(r.lade, siteId, redirectId);
        if (!gewist) return json({ ok: false, error: 'REDIRECT_NIET_GEVONDEN' }, 404);
        await audit(r.auth.user.id, 'owner.sitebouwer.vitrine.redirect.verwijderd', r.lade, { siteId, redirectId });
        return json({ ok: true });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/vitrine/domein/koppelen': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'domein-koppelen', 20);
      if ('fout' in r) return r.fout;
      try {
        const siteId = String(r.body.siteId || '');
        const koppeling = await vitrineOpslag.koppelDomein(r.lade, siteId, {
          domeinHost: String(r.body.domeinHost || ''),
          isPrimair: r.body.isPrimair === true,
          status: r.body.status === 'wacht' ? 'wacht' : r.body.status === 'uit' ? 'uit' : 'actief',
        });
        await audit(r.auth.user.id, 'owner.sitebouwer.vitrine.domein.gekoppeld', r.lade, { siteId, domeinHost: koppeling.domeinHost });
        return json({ ok: true, koppeling });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/vitrine/domein/ontkoppelen': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'domein-ontkoppelen', 20);
      if ('fout' in r) return r.fout;
      try {
        const siteId = String(r.body.siteId || '');
        const koppelingId = String(r.body.koppelingId || '');
        const gewist = await vitrineOpslag.ontkoppelDomein(r.lade, siteId, koppelingId);
        if (!gewist) return json({ ok: false, error: 'DOMEIN_NIET_GEVONDEN' }, 404);
        await audit(r.auth.user.id, 'owner.sitebouwer.vitrine.domein.ontkoppeld', r.lade, { siteId, koppelingId });
        return json({ ok: true });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/vitrine/instellingen/opslaan': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'instellingen-opslaan', 30);
      if ('fout' in r) return r.fout;
      try {
        const siteId = String(r.body.siteId || '');
        if (!siteId) return json({ ok: false, error: 'SITE_ID_ONTBREEKT' }, 400);
        if (!vitrineOpslag.slaVitrineInstellingenOp) {
          return json({ ok: false, error: 'NIET_ONDERSTEUND' }, 400);
        }
        const res = await vitrineOpslag.slaVitrineInstellingenOp(r.lade, siteId, {
          aangepasteCode: r.body.aangepasteCode && typeof r.body.aangepasteCode === 'object' ? (r.body.aangepasteCode as AangepasteCodeSlots) : undefined,
          robotsTxt: typeof r.body.robotsTxt === 'string' ? r.body.robotsTxt : undefined,
          privacyInstellingen: r.body.privacyInstellingen && typeof r.body.privacyInstellingen === 'object'
            ? (r.body.privacyInstellingen as Partial<VitrineSiteInstellingen['privacyInstellingen']>)
            : undefined,
        });
        await audit(r.auth.user.id, 'owner.sitebouwer.vitrine.instellingen', r.lade, { siteId, waarschuwingen: res.waarschuwingen });
        return json({ ok: true, instellingen: res.instellingen, waarschuwingen: res.waarschuwingen });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/vitrine/statistiek/overzicht': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'statistiek', 90);
      if ('fout' in r) return r.fout;
      try {
        const siteId = String(r.body.siteId || '');
        if (!siteId) return json({ ok: false, error: 'SITE_ID_ONTBREEKT' }, 400);
        const dagen = typeof r.body.dagen === 'number' ? r.body.dagen : 30;
        const rijen = vitrineOpslag.lijstBezoekStatistiek
          ? await vitrineOpslag.lijstBezoekStatistiek(r.lade, siteId, dagen)
          : [];
        const totaalWeergaven = rijen.reduce((acc, x) => acc + x.weergaven, 0);
        const totaalUniekeSessies = rijen.reduce((acc, x) => acc + x.uniekeSessies, 0);
        return json({ ok: true, dagen, totaalWeergaven, totaalUniekeSessies, rijen });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/vitrine/privacy/dsar': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'privacy-dsar', 20);
      if ('fout' in r) return r.fout;
      try {
        const siteId = String(r.body.siteId || '');
        const email = String(r.body.email || '');
        const actie = r.body.actie === 'wissen' ? 'wissen' : 'exporteren';
        if (!siteId || !email) return json({ ok: false, error: 'ONGELDIGE_INVOER' }, 400);
        if (!vitrineOpslag.dsarVerzoek) return json({ ok: false, error: 'NIET_ONDERSTEUND' }, 400);
        const uit = await vitrineOpslag.dsarVerzoek(r.lade, siteId, { email, actie });
        await audit(r.auth.user.id, 'owner.sitebouwer.vitrine.privacy_dsar', r.lade, {
          siteId,
          actie,
          gevondenAantal: uit.gevondenAantal,
          verwijderdAantal: uit.verwijderdAantal,
        });
        return json({ ok: true, ...uit });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/vitrine/seo/optimaliseren': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'seo-optimaliseren', 40);
      if ('fout' in r) return r.fout;
      try {
        const siteId = String(r.body.siteId || '');
        const paginaId = String(r.body.paginaId || '');
        const geladen = await opslag.laadSite(r.lade, siteId);
        if (!geladen) return json({ ok: false, error: 'SITE_NIET_GEVONDEN' }, 404);
        const opgeslagenPagina = geladen.doc.paginas.find((p) => p.id === paginaId);
        const bodyPagina = r.body.pagina && typeof r.body.pagina === 'object' && !Array.isArray(r.body.pagina)
          ? (r.body.pagina as SitePagina)
          : undefined;
        let pagina = opgeslagenPagina;
        if (bodyPagina) {
          const chk = valideerPagina(bodyPagina);
          if (!chk.ok) return json({ ok: false, error: 'PAGINA_ONGELDIG', details: chk.fouten }, 400);
          pagina = bodyPagina;
        }
        if (!pagina || !Array.isArray(pagina.secties)) {
          return json({ ok: false, error: 'PAGINA_NIET_GEVONDEN' }, 404);
        }
        const taal: BouwerTaal = r.body.taal === 'nl' ? 'nl' : r.body.taal === 'uk' ? 'uk' : geladen.doc.site.taal;
        const voorstellen: SeoVoorstel[] = genereerSeoOptimalisatieVoorstellen(geladen.doc, pagina, taal);
        const toegepast = r.body.toepassen === true
          ? pasAlleSeoVoorstellenToe(pagina, voorstellen)
          : { pagina, toegepastAantal: 0 };
        let resultaatPagina = toegepast.pagina;
        if (r.body.toepassen === true && toegepast.toegepastAantal > 0) {
          if (r.body.opslaan !== false && opgeslagenPagina && (!bodyPagina || r.body.opslaan === true)) {
            const bewaard = await opslag.bewaarPagina(r.lade, {
              siteId,
              paginaId: opgeslagenPagina.id,
              verwachteVersie: opgeslagenPagina.versie,
              titel: toegepast.pagina.titel,
              seo: toegepast.pagina.seo,
              secties: toegepast.pagina.secties,
              bron: 'ai',
            });
            resultaatPagina = bewaard.pagina;
          }
          await audit(r.auth.user.id, 'owner.sitebouwer.vitrine.seo', r.lade, { siteId, paginaId: resultaatPagina.id, toegepastAantal: toegepast.toegepastAantal });
        }
        const gereedheid = berekenSeoGereedheidScore(geladen.doc, resultaatPagina, taal);
        return json({
          ok: true,
          voorstellen,
          toegepastAantal: toegepast.toegepastAantal,
          voor: pagina.seo,
          na: resultaatPagina.seo,
          pagina: resultaatPagina,
          gereedheid,
        });
      } catch (e) { return afhandelen(e); }
    }],
  };
}
