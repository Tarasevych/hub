// SITEBOUWER-001..009 — сховище сайтів, сторінок і незмінних ревізій у PostgreSQL (FORCE RLS за (user_id, ruimte)) + копія в пам’яті для тестів.
import { createHash, randomUUID } from 'node:crypto';
import { alsGebruiker } from './ai-toestemmingen';
import { getPool } from '../server/platform/pg';
import type { Lade } from '../shared/ruimte-scheiding';
import { jsonbTekst } from '../shared/tekst-veilig';
import {
  SITEBOUWER_SCHEMA,
  normaliseerSlug,
  valideerPagina,
  valideerSiteDocument,
  type BouwerTaal,
  type SiteDocument,
  type SiteMeta,
  type SitePagina,
  type SiteRevisieInfo,
  type SiteThemaTokens,
} from '../shared/sitebouwer-model';
import type { MerkOntwerpSysteem } from '../shared/sitebouwer-merk';
import type { MeertaligConfig } from '../shared/sitebouwer-meertalig';
import { bouwStartSiteDocument, themaVoor, type SiteSjabloonId } from '../shared/sitebouwer-sjablonen';

export type RevisieInfoMetOorsprong = SiteRevisieInfo & {
  initiatorOrigin?: 'handmatig' | 'ai' | 'publicatie' | 'autosave';
};

export function berekenPaginaSignature(pagina: Pick<SitePagina, 'id' | 'pad' | 'titel' | 'versie' | 'secties' | 'seo'>): string {
  const payload = JSON.stringify({
    id: pagina.id,
    pad: pagina.pad,
    titel: pagina.titel,
    versie: pagina.versie,
    seo: pagina.seo,
    secties: pagina.secties,
  });
  const hash = createHash('sha256').update(payload).digest('hex').slice(0, 16);
  return `p-v${pagina.versie}-${hash}`;
}

export function berekenSiteSignature(site: Pick<SiteMeta, 'id' | 'slug' | 'titel' | 'versie' | 'thema'>): string {
  const payload = JSON.stringify({
    id: site.id,
    slug: site.slug,
    titel: site.titel,
    versie: site.versie,
    thema: site.thema,
  });
  const hash = createHash('sha256').update(payload).digest('hex').slice(0, 16);
  return `s-v${site.versie}-${hash}`;
}

export class SiteBouwerFout extends Error {
  constructor(public code: string, public status = 400, public details?: unknown) {
    super(code);
  }
}

export interface SiteSamenvatting {
  id: string;
  slug: string;
  titel: string;
  beschrijving: string;
  taal: BouwerTaal;
  status: SiteMeta['status'];
  versie: number;
  bijgewerktOp: string;
  heeftPublicatie: boolean;
}

export interface SiteBouwerOpslag {
  lijstSites(lade: Lade): Promise<SiteSamenvatting[]>;
  maakSite(lade: Lade, invoer: { titel: string; slug?: string; sjabloonId?: SiteSjabloonId; merkId?: string; taal?: BouwerTaal }): Promise<SiteDocument>;
  importeerSite?(lade: Lade, doc: SiteDocument): Promise<SiteDocument>;
  laadSite(lade: Lade, siteId: string): Promise<{ doc: SiteDocument; revisies: RevisieInfoMetOorsprong[]; signature?: string } | null>;
  laadSiteOpSlug?(lade: Lade, slug: string): Promise<{ doc: SiteDocument; revisies: RevisieInfoMetOorsprong[]; signature?: string } | null>;
  bewaarSiteMeta(lade: Lade, invoer: {
    siteId: string;
    verwachteVersie?: number;
    basedOnSignature?: string;
    titel?: string;
    beschrijving?: string;
    slug?: string;
    taal?: BouwerTaal;
    thema?: SiteThemaTokens;
    merkSysteem?: MerkOntwerpSysteem;
    talen?: MeertaligConfig;
  }): Promise<SiteMeta & { signature?: string }>;
  bewaarPagina(lade: Lade, invoer: {
    siteId: string;
    paginaId: string;
    verwachteVersie?: number;
    basedOnSignature?: string;
    titel?: string;
    pad?: string;
    seo?: SitePagina['seo'];
    seoUitgebreid?: SitePagina['seoUitgebreid'];
    lightboxen?: SitePagina['lightboxen'];
    toegang?: SitePagina['toegang'];
    gidsLijnen?: SitePagina['gidsLijnen'];
    overlayRooster?: SitePagina['overlayRooster'];
    secties: SitePagina['secties'];
    bron?: 'handmatig' | 'ai' | 'autosave';
    initiatorOrigin?: 'handmatig' | 'ai' | 'autosave';
  }): Promise<{ pagina: SitePagina; revisie?: RevisieInfoMetOorsprong; signature?: string }>;
  voegPaginaToe(lade: Lade, invoer: { siteId: string; titel: string; pad: string }): Promise<SitePagina>;
  verwijderPagina(lade: Lade, invoer: { siteId: string; paginaId: string }): Promise<boolean>;
  herstelRevisie(lade: Lade, invoer: { siteId: string; revisieId: string }): Promise<SiteDocument>;
  publiceerSite(lade: Lade, siteId: string, omschrijving?: string): Promise<{ site: SiteMeta; revisie: SiteRevisieInfo }>;
  verwijderSite(lade: Lade, siteId: string): Promise<boolean>;
  haalGepubliceerdeSiteOpSlug(slug: string): Promise<SiteDocument | null>;
}

const kloon = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const padNorm = (p: string) => {
  const s = '/' + String(p || '').toLowerCase().replace(/[^a-z0-9/-]+/g, '-').replace(/^\/+|\/+$/g, '');
  return s === '/' ? '/' : s;
};

/** Повнофункціональне сховище в пам’яті з ізоляцією за (userId, ruimte) і оптимістичним блокуванням 409 — для одиничних тестів. */
export function geheugenSiteBouwerOpslag(): SiteBouwerOpslag {
  type OpgeslagenSite = {
    eigenaarKey: string;
    userId: string;
    ruimte: string;
    doc: SiteDocument;
    gepubliceerdeRevisieId: string | null;
    revisies: Array<RevisieInfoMetOorsprong & { doc: SiteDocument }>;
    bijgewerktOp: string;
  };
  const sites = new Map<string, OpgeslagenSite>();
  const sleutel = (l: Lade) => `${l.userId}::${l.ruimte}`;

  const vind = (l: Lade, siteId: string) => {
    const r = sites.get(siteId);
    if (!r || r.eigenaarKey !== sleutel(l)) return null;
    return r;
  };

  return {
    async lijstSites(lade) {
      const k = sleutel(lade);
      return [...sites.values()]
        .filter((s) => s.eigenaarKey === k)
        .sort((a, b) => b.bijgewerktOp.localeCompare(a.bijgewerktOp))
        .map((s) => ({
          id: s.doc.site.id,
          slug: s.doc.site.slug,
          titel: s.doc.site.titel,
          beschrijving: s.doc.site.beschrijving,
          taal: s.doc.site.taal,
          status: s.doc.site.status,
          versie: s.doc.site.versie,
          bijgewerktOp: s.bijgewerktOp,
          heeftPublicatie: Boolean(s.gepubliceerdeRevisieId),
        }));
    },
    async maakSite(lade, invoer) {
      const siteId = randomUUID();
      let slug = normaliseerSlug(invoer.slug || invoer.titel || 'mijn-site');
      while ([...sites.values()].some((s) => s.doc.site.slug === slug)) {
        slug = `${slug.slice(0, 40)}-${randomUUID().slice(0, 5)}`;
      }
      const doc = bouwStartSiteDocument({
        id: siteId,
        titel: invoer.titel,
        slug,
        sjabloonId: invoer.sjabloonId,
        merkId: invoer.merkId,
        taal: invoer.taal,
      });
      doc.paginas[0].id = randomUUID();
      const nu = new Date().toISOString();
      const revId = randomUUID();
      sites.set(siteId, {
        eigenaarKey: sleutel(lade),
        userId: lade.userId,
        ruimte: lade.ruimte,
        doc: kloon(doc),
        gepubliceerdeRevisieId: null,
        bijgewerktOp: nu,
        revisies: [{ id: revId, siteId, bron: 'handmatig', omschrijving: 'Початкова версія', aangemaaktOp: nu, doc: kloon(doc) }],
      });
      return kloon(doc);
    },
    async importeerSite(lade, invoerDoc) {
      const chk = valideerSiteDocument(invoerDoc);
      if (!chk.ok) throw new SiteBouwerFout('SITE_ONGELDIG', 400, chk.fouten);
      const doc = kloon(invoerDoc);
      const siteId = randomUUID();
      let slug = normaliseerSlug(doc.site.slug || doc.site.titel || 'geimporteerd');
      while ([...sites.values()].some((s) => s.doc.site.slug === slug)) {
        slug = `${slug.slice(0, 40)}-${randomUUID().slice(0, 5)}`;
      }
      doc.site = { ...doc.site, id: siteId, slug, status: 'concept', versie: 1 };
      doc.paginas = doc.paginas.map((p, idx) => ({ ...p, id: randomUUID(), volgorde: idx, versie: 1 }));
      const nu = new Date().toISOString();
      const revId = randomUUID();
      sites.set(siteId, {
        eigenaarKey: sleutel(lade),
        userId: lade.userId,
        ruimte: lade.ruimte,
        doc: kloon(doc),
        gepubliceerdeRevisieId: null,
        bijgewerktOp: nu,
        revisies: [{ id: revId, siteId, bron: 'handmatig', omschrijving: 'Імпортований сайт', aangemaaktOp: nu, doc: kloon(doc) }],
      });
      return kloon(doc);
    },
    async laadSite(lade, siteId) {
      const r = vind(lade, siteId);
      if (!r) return null;
      return {
        doc: kloon(r.doc),
        revisies: r.revisies.map(({ doc: _d, ...info }) => kloon(info)).reverse(),
        signature: berekenSiteSignature(r.doc.site),
      };
    },
    async laadSiteOpSlug(lade, slug) {
      const norm = normaliseerSlug(slug);
      const k = sleutel(lade);
      const r = [...sites.values()].find((s) => s.eigenaarKey === k && s.doc.site.slug === norm);
      if (!r) return null;
      return {
        doc: kloon(r.doc),
        revisies: r.revisies.map(({ doc: _d, ...info }) => kloon(info)).reverse(),
        signature: berekenSiteSignature(r.doc.site),
      };
    },
    async bewaarSiteMeta(lade, invoer) {
      const r = vind(lade, invoer.siteId);
      if (!r) throw new SiteBouwerFout('SITE_NIET_GEVONDEN', 404);
      const huidigeSig = berekenSiteSignature(r.doc.site);
      if (invoer.basedOnSignature && invoer.basedOnSignature !== huidigeSig) {
        throw new SiteBouwerFout('SITEBOUWER_VEROUDERD', 409, { ...r.doc.site, signature: huidigeSig });
      }
      if (invoer.verwachteVersie !== undefined && r.doc.site.versie !== invoer.verwachteVersie) {
        throw new SiteBouwerFout('SITEBOUWER_VEROUDERD', 409, { ...r.doc.site, signature: huidigeSig });
      }
      if (invoer.slug && invoer.slug !== r.doc.site.slug) {
        const sNorm = normaliseerSlug(invoer.slug);
        if ([...sites.values()].some((x) => x.doc.site.id !== r.doc.site.id && x.doc.site.slug === sNorm)) {
          throw new SiteBouwerFout('SLUG_BEZET', 409);
        }
        r.doc.site.slug = sNorm;
      }
      if (invoer.titel !== undefined) r.doc.site.titel = invoer.titel.trim() || r.doc.site.titel;
      if (invoer.beschrijving !== undefined) r.doc.site.beschrijving = invoer.beschrijving.trim();
      if (invoer.taal) r.doc.site.taal = invoer.taal;
      if (invoer.thema) r.doc.site.thema = kloon(invoer.thema);
      if (invoer.merkSysteem) r.doc.site.merkSysteem = kloon(invoer.merkSysteem);
      if (invoer.talen) r.doc.talen = kloon(invoer.talen);
      r.doc.site.versie += 1;
      r.bijgewerktOp = new Date().toISOString();
      return { ...kloon(r.doc.site), signature: berekenSiteSignature(r.doc.site) };
    },
    async bewaarPagina(lade, invoer) {
      const r = vind(lade, invoer.siteId);
      if (!r) throw new SiteBouwerFout('SITE_NIET_GEVONDEN', 404);
      const idx = r.doc.paginas.findIndex((p) => p.id === invoer.paginaId);
      if (idx < 0) throw new SiteBouwerFout('PAGINA_NIET_GEVONDEN', 404);
      const huidig = r.doc.paginas[idx];
      const huidigeSig = berekenPaginaSignature(huidig);
      if (invoer.basedOnSignature && invoer.basedOnSignature !== huidigeSig) {
        throw new SiteBouwerFout('SITEBOUWER_VEROUDERD', 409, { ...huidig, signature: huidigeSig });
      }
      if (invoer.verwachteVersie !== undefined && huidig.versie !== invoer.verwachteVersie) {
        throw new SiteBouwerFout('SITEBOUWER_VEROUDERD', 409, { ...huidig, signature: huidigeSig });
      }
      const volgend: SitePagina = {
        ...huidig,
        titel: invoer.titel?.trim() || huidig.titel,
        pad: invoer.pad ? padNorm(invoer.pad) : huidig.pad,
        seo: invoer.seo ? kloon(invoer.seo) : huidig.seo,
        ...(invoer.seoUitgebreid !== undefined ? { seoUitgebreid: kloon(invoer.seoUitgebreid) } : {}),
        ...(invoer.lightboxen !== undefined ? { lightboxen: kloon(invoer.lightboxen) } : {}),
        ...(invoer.toegang !== undefined ? { toegang: kloon(invoer.toegang) } : {}),
        ...(invoer.gidsLijnen !== undefined ? { gidsLijnen: kloon(invoer.gidsLijnen) } : {}),
        ...(invoer.overlayRooster !== undefined ? { overlayRooster: kloon(invoer.overlayRooster) } : {}),
        secties: kloon(invoer.secties),
        versie: huidig.versie + 1,
      };
      const chk = valideerPagina(volgend);
      if (!chk.ok) throw new SiteBouwerFout('PAGINA_ONGELDIG', 400, chk.fouten);
      r.doc.paginas[idx] = volgend;
      r.bijgewerktOp = new Date().toISOString();
      const oorsprong = invoer.initiatorOrigin ?? invoer.bron ?? 'handmatig';
      let revisie: RevisieInfoMetOorsprong | undefined;
      if (oorsprong === 'ai' || oorsprong === 'autosave' || r.revisies.length % 5 === 0) {
        const revId = randomUUID();
        const dbBron: SiteRevisieInfo['bron'] = oorsprong === 'ai' ? 'ai' : 'handmatig';
        const omschrijving = oorsprong === 'ai'
          ? 'Збережено після правки ШІ'
          : oorsprong === 'autosave'
            ? `autosave: Автозбереження ${volgend.titel}`
            : `Версія сторінки ${volgend.titel}`;
        const item: RevisieInfoMetOorsprong & { doc: SiteDocument } = {
          id: revId,
          siteId: r.doc.site.id,
          bron: dbBron,
          initiatorOrigin: oorsprong,
          omschrijving,
          aangemaaktOp: r.bijgewerktOp,
          doc: kloon(r.doc),
        };
        r.revisies.push(item);
        const { doc: _d, ...info } = item;
        revisie = info;
      }
      return { pagina: kloon(volgend), revisie, signature: berekenPaginaSignature(volgend) };
    },
    async voegPaginaToe(lade, invoer) {
      const r = vind(lade, invoer.siteId);
      if (!r) throw new SiteBouwerFout('SITE_NIET_GEVONDEN', 404);
      const pad = padNorm(invoer.pad || invoer.titel);
      if (r.doc.paginas.some((p) => p.pad === pad)) throw new SiteBouwerFout('PAD_BESTAAT', 409);
      const pag: SitePagina = {
        id: randomUUID(),
        pad,
        titel: invoer.titel.trim() || 'Нова сторінка',
        volgorde: r.doc.paginas.length,
        isHome: false,
        seo: { titel: invoer.titel.trim() || 'Нова сторінка', beschrijving: '' },
        secties: [],
        versie: 1,
      };
      r.doc.paginas.push(pag);
      r.bijgewerktOp = new Date().toISOString();
      return kloon(pag);
    },
    async verwijderPagina(lade, invoer) {
      const r = vind(lade, invoer.siteId);
      if (!r) throw new SiteBouwerFout('SITE_NIET_GEVONDEN', 404);
      const target = r.doc.paginas.find((p) => p.id === invoer.paginaId);
      if (!target || target.isHome) throw new SiteBouwerFout('KAN_STARTPAGINA_NIET_WISSEN', 400);
      r.doc.paginas = r.doc.paginas.filter((p) => p.id !== invoer.paginaId);
      r.bijgewerktOp = new Date().toISOString();
      return true;
    },
    async herstelRevisie(lade, invoer) {
      const r = vind(lade, invoer.siteId);
      if (!r) throw new SiteBouwerFout('SITE_NIET_GEVONDEN', 404);
      const rev = r.revisies.find((x) => x.id === invoer.revisieId);
      if (!rev) throw new SiteBouwerFout('REVISIE_NIET_GEVONDEN', 404);
      const hersteld = kloon(rev.doc);
      hersteld.site.versie = r.doc.site.versie + 1;
      hersteld.paginas = hersteld.paginas.map((p) => ({ ...p, versie: p.versie + 1 }));
      r.doc = hersteld;
      r.bijgewerktOp = new Date().toISOString();
      return kloon(r.doc);
    },
    async publiceerSite(lade, siteId, omschrijving = 'Публікація випуску') {
      const r = vind(lade, siteId);
      if (!r) throw new SiteBouwerFout('SITE_NIET_GEVONDEN', 404);
      const chk = valideerSiteDocument(r.doc);
      if (!chk.ok) throw new SiteBouwerFout('SITE_ONGELDIG', 400, chk.fouten);
      r.doc.site.status = 'gepubliceerd';
      r.doc.site.versie += 1;
      const nu = new Date().toISOString();
      const revId = randomUUID();
      const revItem = { id: revId, siteId, bron: 'publicatie' as const, omschrijving, aangemaaktOp: nu, doc: kloon(r.doc) };
      r.revisies.push(revItem);
      r.gepubliceerdeRevisieId = revId;
      r.bijgewerktOp = nu;
      const { doc: _d, ...info } = revItem;
      return { site: kloon(r.doc.site), revisie: info };
    },
    async verwijderSite(lade, siteId) {
      const r = vind(lade, siteId);
      if (!r) return false;
      sites.delete(siteId);
      return true;
    },
    async haalGepubliceerdeSiteOpSlug(slug) {
      const norm = normaliseerSlug(slug);
      for (const s of sites.values()) {
        if (s.doc.site.slug === norm && s.doc.site.status === 'gepubliceerd' && s.gepubliceerdeRevisieId) {
          const rev = s.revisies.find((x) => x.id === s.gepubliceerdeRevisieId);
          return rev ? kloon(rev.doc) : null;
        }
      }
      return null;
    },
  };
}

type Q = (sql: string, params?: unknown[]) => Promise<{ rows: any[]; rowCount: number | null }>; // eslint-disable-line @typescript-eslint/no-explicit-any

const metLade = <T>(lade: Lade, fn: (q: Q) => Promise<T>): Promise<T> =>
  alsGebruiker(lade.userId, async (q) => {
    await q(`SELECT set_config('app.ruimte', $1, true)`, [lade.ruimte]);
    return fn(q);
  });

const parseJsonb = <T>(waarde: unknown, fallback: T): T => {
  if (waarde === null || waarde === undefined) return fallback;
  if (typeof waarde === 'string') {
    try {
      const parsed = JSON.parse(waarde);
      return (typeof parsed === 'string' ? JSON.parse(parsed) : parsed) as T;
    } catch {
      return fallback;
    }
  }
  return waarde as T;
};

const pgCode = (err: unknown): string => String((err as { code?: unknown } | null)?.code || '');

const isUuid = (v: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

const mapSiteRow = (r: Record<string, unknown>): SiteMeta => {
  const themaRaw = parseJsonb<Record<string, unknown>>(r.thema_json, {});
  const schoonThema = themaRaw && typeof themaRaw === 'object' ? { ...themaRaw } : {};
  const merkSysteem = schoonThema._merkSysteem as MerkOntwerpSysteem | undefined;
  delete schoonThema._merkSysteem;
  return {
    id: String(r.id),
    slug: String(r.slug),
    titel: String(r.titel),
    beschrijving: String(r.beschrijving || ''),
    taal: (r.taal === 'nl' ? 'nl' : 'uk') as BouwerTaal,
    status: (['concept', 'gepubliceerd', 'gearchiveerd'].includes(String(r.status)) ? String(r.status) : 'concept') as SiteMeta['status'],
    thema: (Object.keys(schoonThema).length ? schoonThema : themaVoor('harmony-warm')) as SiteThemaTokens,
    ...(merkSysteem ? { merkSysteem } : {}),
    versie: Number(r.versie || 1),
  };
};

const packThemaJson = (thema: SiteThemaTokens, merkSysteem?: MerkOntwerpSysteem): Record<string, unknown> => ({
  ...thema,
  ...(merkSysteem ? { _merkSysteem: merkSysteem } : {}),
});

const mapPaginaRow = (r: Record<string, unknown>): SitePagina => {
  const parsedSeo = parseJsonb<Record<string, unknown>>(r.seo_json, {});
  const rawSeo = (parsedSeo && typeof parsedSeo === 'object' ? { ...parsedSeo } : {}) as Record<string, unknown>;
  const seoUitgebreid = rawSeo._seoUitgebreid as SitePagina['seoUitgebreid'] | undefined;
  const lightboxen = Array.isArray(rawSeo._lightboxen) ? (rawSeo._lightboxen as SitePagina['lightboxen']) : undefined;
  const toegang = rawSeo._toegang as SitePagina['toegang'] | undefined;
  const gidsLijnen = Array.isArray(rawSeo._gidsLijnen) ? (rawSeo._gidsLijnen as SitePagina['gidsLijnen']) : undefined;
  const overlayRooster = rawSeo._overlayRooster as SitePagina['overlayRooster'] | undefined;
  delete rawSeo._seoUitgebreid;
  delete rawSeo._lightboxen;
  delete rawSeo._toegang;
  delete rawSeo._gidsLijnen;
  delete rawSeo._overlayRooster;
  const seo: SitePagina['seo'] = {
    titel: typeof rawSeo.titel === 'string' ? rawSeo.titel : String(r.titel),
    beschrijving: typeof rawSeo.beschrijving === 'string' ? rawSeo.beschrijving : '',
    ...(typeof rawSeo.noIndex === 'boolean' ? { noIndex: rawSeo.noIndex } : {}),
  };
  const parsedSecties = parseJsonb<unknown>(r.secties_json, []);
  return {
    id: String(r.id),
    pad: String(r.pad),
    titel: String(r.titel),
    volgorde: Number(r.volgorde || 0),
    isHome: r.is_home === true,
    is404: r.is_404 === true,
    seo,
    ...(seoUitgebreid ? { seoUitgebreid } : {}),
    ...(lightboxen ? { lightboxen } : {}),
    ...(toegang ? { toegang } : {}),
    ...(gidsLijnen ? { gidsLijnen } : {}),
    ...(overlayRooster ? { overlayRooster } : {}),
    secties: (Array.isArray(parsedSecties) ? parsedSecties : []) as SitePagina['secties'],
    versie: Number(r.versie || 1),
  };
};

const packSeoJson = (p: Pick<SitePagina, 'seo' | 'seoUitgebreid' | 'lightboxen' | 'toegang' | 'gidsLijnen' | 'overlayRooster'>): Record<string, unknown> => ({
  ...p.seo,
  ...(p.seoUitgebreid ? { _seoUitgebreid: p.seoUitgebreid } : {}),
  ...(p.lightboxen?.length ? { _lightboxen: p.lightboxen } : {}),
  ...(p.toegang ? { _toegang: p.toegang } : {}),
  ...(p.gidsLijnen?.length ? { _gidsLijnen: p.gidsLijnen } : {}),
  ...(p.overlayRooster ? { _overlayRooster: p.overlayRooster } : {}),
});

const leesTalenUitRow = (talenRaw: unknown): MeertaligConfig | undefined => {
  const parsed = parseJsonb<Record<string, unknown>>(talenRaw, {});
  return parsed && typeof parsed === 'object' && Array.isArray((parsed as { talen?: unknown }).talen)
    ? (parsed as unknown as MeertaligConfig)
    : undefined;
};

type MetLadeFn = <T>(lade: Lade, fn: (q: Q) => Promise<T>) => Promise<T>;
type GetSysPoolFn = () => { query: Q };

/** Фабрика PostgreSQL-сховища SiteBouwer (підтримує підміну транзакційного виконавця в одиничних SQL-тестах). */
export function maakPgSiteBouwerOpslag(
  metLadeExec: MetLadeFn = metLade,
  getSysPool: GetSysPoolFn = () => getPool('systeem') as unknown as { query: Q },
): SiteBouwerOpslag {
  async function laadSiteInTx(q: Q, lade: Lade, siteId: string): Promise<{ doc: SiteDocument; revisies: RevisieInfoMetOorsprong[]; signature?: string } | null> {
    if (!isUuid(siteId)) return null;
    const s = (await q(
      `SELECT id, slug, titel, beschrijving, taal, status, thema_json, talen_json, versie
       FROM app.sitebouwer_sites WHERE id = $1 AND user_id = $2 AND ruimte = $3`,
      [siteId, lade.userId, lade.ruimte],
    )).rows[0];
    if (!s) return null;
    const pags = (await q(
      `SELECT id, pad, titel, volgorde, is_home, is_404, seo_json, secties_json, versie
       FROM app.sitebouwer_paginas WHERE site_id = $1 AND user_id = $2 AND ruimte = $3 ORDER BY volgorde, aangemaakt_op`,
      [siteId, lade.userId, lade.ruimte],
    )).rows.map(mapPaginaRow);
    const revs = (await q(
      `SELECT id, site_id, bron, omschrijving, aangemaakt_op
       FROM app.sitebouwer_revisies WHERE site_id = $1 AND user_id = $2 AND ruimte = $3 ORDER BY aangemaakt_op DESC LIMIT 30`,
      [siteId, lade.userId, lade.ruimte],
    )).rows.map((r): RevisieInfoMetOorsprong => {
      const bron = String(r.bron) as SiteRevisieInfo['bron'];
      const omschrijving = String(r.omschrijving || '');
      const initiatorOrigin = omschrijving.startsWith('autosave:') ? 'autosave' : bron;
      return {
        id: String(r.id),
        siteId: String(r.site_id),
        bron,
        initiatorOrigin,
        omschrijving,
        aangemaaktOp: new Date(String(r.aangemaakt_op)).toISOString(),
      };
    });
    const talen = leesTalenUitRow(s.talen_json);
    const siteMeta = mapSiteRow(s);
    const doc: SiteDocument = { schema: SITEBOUWER_SCHEMA, site: siteMeta, paginas: pags, ...(talen ? { talen } : {}) };
    return { doc, revisies: revs, signature: berekenSiteSignature(siteMeta) };
  }

  async function insertSiteMetUniekSlug(
    q: Q,
    basisSlug: string,
    insertMetSlug: (kandidaatSlug: string) => Promise<Record<string, unknown>>,
  ): Promise<Record<string, unknown>> {
    const schoon = basisSlug.slice(0, 60) || 'mijn-site';
    let kandidaat = schoon;
    const bezet = (await q(`SELECT 1 FROM app.sitebouwer_sites WHERE slug = $1 LIMIT 1`, [kandidaat])).rows[0];
    if (bezet) kandidaat = `${schoon.slice(0, 40)}-${randomUUID().slice(0, 5)}`;

    for (let poging = 0; poging < 5; poging += 1) {
      await q('SAVEPOINT sb_site_slug');
      try {
        const rij = await insertMetSlug(kandidaat);
        await q('RELEASE SAVEPOINT sb_site_slug');
        return rij;
      } catch (err) {
        await q('ROLLBACK TO SAVEPOINT sb_site_slug');
        if (pgCode(err) === '23505' && poging < 4) {
          kandidaat = `${schoon.slice(0, 38)}-${randomUUID().slice(0, 6)}`;
          continue;
        }
        if (pgCode(err) === '23505') throw new SiteBouwerFout('SLUG_BEZET', 409);
        throw err;
      }
    }
    throw new SiteBouwerFout('SLUG_BEZET', 409);
  }

  return {
    async lijstSites(lade) {
      return metLadeExec(lade, async (q) => {
        const { rows } = await q(
          `SELECT id, slug, titel, beschrijving, taal, status, versie, bijgewerkt_op, gepubliceerde_revisie_id
           FROM app.sitebouwer_sites WHERE user_id = $1 AND ruimte = $2 ORDER BY bijgewerkt_op DESC LIMIT 100`,
          [lade.userId, lade.ruimte],
        );
        return rows.map((r) => ({
          id: String(r.id),
          slug: String(r.slug),
          titel: String(r.titel),
          beschrijving: String(r.beschrijving || ''),
          taal: (r.taal === 'nl' ? 'nl' : 'uk') as BouwerTaal,
          status: String(r.status) as SiteMeta['status'],
          versie: Number(r.versie || 1),
          bijgewerktOp: new Date(String(r.bijgewerkt_op)).toISOString(),
          heeftPublicatie: Boolean(r.gepubliceerde_revisie_id),
        }));
      });
    },

    async maakSite(lade, invoer) {
      const start = bouwStartSiteDocument({
        titel: invoer.titel,
        slug: invoer.slug,
        sjabloonId: invoer.sjabloonId,
        merkId: invoer.merkId,
        taal: invoer.taal,
      });
      return metLadeExec(lade, async (q) => {
        const siteR = await insertSiteMetUniekSlug(q, start.site.slug, async (slug) => (await q(
          `INSERT INTO app.sitebouwer_sites (user_id, ruimte, slug, titel, beschrijving, taal, thema_json)
           VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)
           RETURNING id, slug, titel, beschrijving, taal, status, thema_json, versie`,
          [lade.userId, lade.ruimte, slug, start.site.titel, start.site.beschrijving, start.site.taal, jsonbTekst(start.site.thema)],
        )).rows[0]);

        const siteMeta = mapSiteRow(siteR);
        const pagStart = start.paginas[0];
        const pagR = (await q(
          `INSERT INTO app.sitebouwer_paginas (site_id, user_id, ruimte, pad, titel, volgorde, is_home, seo_json, secties_json)
           VALUES ($1, $2, $3, $4, $5, 0, true, $6::jsonb, $7::jsonb)
           RETURNING id, pad, titel, volgorde, is_home, is_404, seo_json, secties_json, versie`,
          [siteMeta.id, lade.userId, lade.ruimte, pagStart.pad, pagStart.titel, jsonbTekst(packSeoJson(pagStart)), jsonbTekst(pagStart.secties)],
        )).rows[0];

        const doc: SiteDocument = { schema: SITEBOUWER_SCHEMA, site: siteMeta, paginas: [mapPaginaRow(pagR)] };
        await q(
          `INSERT INTO app.sitebouwer_revisies (site_id, user_id, ruimte, bron, omschrijving, document_json)
           VALUES ($1, $2, $3, 'handmatig', $4, $5::jsonb)`,
          [siteMeta.id, lade.userId, lade.ruimte, 'Початкова версія', jsonbTekst(doc)],
        );
        return doc;
      });
    },

    async importeerSite(lade, invoerDoc) {
      const chk = valideerSiteDocument(invoerDoc);
      if (!chk.ok) throw new SiteBouwerFout('SITE_ONGELDIG', 400, chk.fouten);
      return metLadeExec(lade, async (q) => {
        const basisSlug = normaliseerSlug(invoerDoc.site.slug || invoerDoc.site.titel || 'geimporteerd');
        const talenJson = invoerDoc.talen && typeof invoerDoc.talen === 'object' ? invoerDoc.talen : {};
        const siteR = await insertSiteMetUniekSlug(q, basisSlug, async (slug) => (await q(
          `INSERT INTO app.sitebouwer_sites (user_id, ruimte, slug, titel, beschrijving, taal, thema_json, talen_json)
           VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb)
           RETURNING id, slug, titel, beschrijving, taal, status, thema_json, talen_json, versie`,
          [
            lade.userId,
            lade.ruimte,
            slug,
            invoerDoc.site.titel,
            invoerDoc.site.beschrijving || '',
            invoerDoc.site.taal === 'nl' ? 'nl' : 'uk',
            jsonbTekst(packThemaJson(invoerDoc.site.thema, invoerDoc.site.merkSysteem)),
            jsonbTekst(talenJson),
          ],
        )).rows[0]);

        const siteMeta = mapSiteRow(siteR);
        const opgeslagenPaginas: SitePagina[] = [];
        for (let idx = 0; idx < invoerDoc.paginas.length; idx += 1) {
          const p = invoerDoc.paginas[idx];
          const pagR = (await q(
            `INSERT INTO app.sitebouwer_paginas (site_id, user_id, ruimte, pad, titel, volgorde, is_home, is_404, seo_json, secties_json)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10::jsonb)
             RETURNING id, pad, titel, volgorde, is_home, is_404, seo_json, secties_json, versie`,
            [
              siteMeta.id,
              lade.userId,
              lade.ruimte,
              padNorm(p.pad),
              p.titel,
              idx,
              p.isHome,
              Boolean(p.is404),
              jsonbTekst(packSeoJson(p)),
              jsonbTekst(p.secties),
            ],
          )).rows[0];
          opgeslagenPaginas.push(mapPaginaRow(pagR));
        }

        const talen = leesTalenUitRow(siteR.talen_json);
        const doc: SiteDocument = { schema: SITEBOUWER_SCHEMA, site: siteMeta, paginas: opgeslagenPaginas, ...(talen ? { talen } : {}) };
        await q(
          `INSERT INTO app.sitebouwer_revisies (site_id, user_id, ruimte, bron, omschrijving, document_json)
           VALUES ($1, $2, $3, 'handmatig', $4, $5::jsonb)`,
          [siteMeta.id, lade.userId, lade.ruimte, 'Імпортований сайт', jsonbTekst(doc)],
        );
        return doc;
      });
    },

    async laadSite(lade, siteId) {
      return metLadeExec(lade, (q) => laadSiteInTx(q, lade, siteId));
    },

    async laadSiteOpSlug(lade, slug) {
      const norm = normaliseerSlug(slug);
      return metLadeExec(lade, async (q) => {
        const s = (await q(
          `SELECT id FROM app.sitebouwer_sites WHERE slug = $1 AND user_id = $2 AND ruimte = $3 LIMIT 1`,
          [norm, lade.userId, lade.ruimte],
        )).rows[0];
        if (!s?.id) return null;
        return laadSiteInTx(q, lade, String(s.id));
      });
    },

    async bewaarSiteMeta(lade, invoer) {
      if (!isUuid(invoer.siteId)) throw new SiteBouwerFout('SITE_NIET_GEVONDEN', 404);
      return metLadeExec(lade, async (q) => {
        const cur = (await q(
          `SELECT id, slug, titel, beschrijving, taal, status, thema_json, talen_json, versie
           FROM app.sitebouwer_sites WHERE id = $1 AND user_id = $2 AND ruimte = $3 FOR UPDATE`,
          [invoer.siteId, lade.userId, lade.ruimte],
        )).rows[0];
        if (!cur) throw new SiteBouwerFout('SITE_NIET_GEVONDEN', 404);
        const curMapped = mapSiteRow(cur);
        const curSig = berekenSiteSignature(curMapped);
        if (invoer.basedOnSignature && invoer.basedOnSignature !== curSig) {
          throw new SiteBouwerFout('SITEBOUWER_VEROUDERD', 409, { ...curMapped, signature: curSig });
        }
        if (invoer.verwachteVersie !== undefined && Number(cur.versie) !== invoer.verwachteVersie) {
          throw new SiteBouwerFout('SITEBOUWER_VEROUDERD', 409, { ...curMapped, signature: curSig });
        }
        const nextTitel = invoer.titel !== undefined ? (invoer.titel.trim() || String(cur.titel)) : String(cur.titel);
        const nextBeschr = invoer.beschrijving !== undefined ? invoer.beschrijving.trim() : String(cur.beschrijving || '');
        const nextTaal = invoer.taal ?? (cur.taal === 'nl' ? 'nl' : 'uk');
        const nextThema = invoer.thema ?? curMapped.thema;
        const nextMerk = invoer.merkSysteem ?? curMapped.merkSysteem;
        const nextTalen = invoer.talen ?? parseJsonb(cur.talen_json, {});
        const nextSlug = invoer.slug ? normaliseerSlug(invoer.slug) : String(cur.slug);

        await q('SAVEPOINT sb_meta_upd');
        try {
          const upd = (await q(
            `UPDATE app.sitebouwer_sites
             SET titel = $4, beschrijving = $5, slug = $6, taal = $7, thema_json = $8::jsonb, talen_json = $9::jsonb, versie = versie + 1, bijgewerkt_op = now()
             WHERE id = $1 AND user_id = $2 AND ruimte = $3
             RETURNING id, slug, titel, beschrijving, taal, status, thema_json, talen_json, versie`,
            [invoer.siteId, lade.userId, lade.ruimte, nextTitel, nextBeschr, nextSlug, nextTaal, jsonbTekst(packThemaJson(nextThema, nextMerk)), jsonbTekst(nextTalen)],
          )).rows[0];
          await q('RELEASE SAVEPOINT sb_meta_upd');
          const mapped = mapSiteRow(upd);
          return { ...mapped, signature: berekenSiteSignature(mapped) };
        } catch (err) {
          await q('ROLLBACK TO SAVEPOINT sb_meta_upd');
          if (pgCode(err) === '23505') throw new SiteBouwerFout('SLUG_BEZET', 409);
          throw err;
        }
      });
    },

    async bewaarPagina(lade, invoer) {
      if (!isUuid(invoer.siteId) || !isUuid(invoer.paginaId)) throw new SiteBouwerFout('PAGINA_NIET_GEVONDEN', 404);
      return metLadeExec(lade, async (q) => {
        const cur = (await q(
          `SELECT id, pad, titel, volgorde, is_home, is_404, seo_json, secties_json, versie
           FROM app.sitebouwer_paginas WHERE id = $1 AND site_id = $2 AND user_id = $3 AND ruimte = $4 FOR UPDATE`,
          [invoer.paginaId, invoer.siteId, lade.userId, lade.ruimte],
        )).rows[0];
        if (!cur) throw new SiteBouwerFout('PAGINA_NIET_GEVONDEN', 404);
        const curMapped = mapPaginaRow(cur);
        const curSig = berekenPaginaSignature(curMapped);
        if (invoer.basedOnSignature && invoer.basedOnSignature !== curSig) {
          throw new SiteBouwerFout('SITEBOUWER_VEROUDERD', 409, { ...curMapped, signature: curSig });
        }
        if (invoer.verwachteVersie !== undefined && Number(cur.versie) !== invoer.verwachteVersie) {
          throw new SiteBouwerFout('SITEBOUWER_VEROUDERD', 409, { ...curMapped, signature: curSig });
        }
        const kandidaat: SitePagina = {
          ...curMapped,
          titel: invoer.titel?.trim() || curMapped.titel,
          pad: invoer.pad ? padNorm(invoer.pad) : curMapped.pad,
          seo: invoer.seo ?? curMapped.seo,
          seoUitgebreid: invoer.seoUitgebreid !== undefined ? invoer.seoUitgebreid : curMapped.seoUitgebreid,
          lightboxen: invoer.lightboxen !== undefined ? invoer.lightboxen : curMapped.lightboxen,
          toegang: invoer.toegang !== undefined ? invoer.toegang : curMapped.toegang,
          gidsLijnen: invoer.gidsLijnen !== undefined ? invoer.gidsLijnen : curMapped.gidsLijnen,
          overlayRooster: invoer.overlayRooster !== undefined ? invoer.overlayRooster : curMapped.overlayRooster,
          secties: invoer.secties,
          versie: curMapped.versie + 1,
        };
        const chk = valideerPagina(kandidaat);
        if (!chk.ok) throw new SiteBouwerFout('PAGINA_ONGELDIG', 400, chk.fouten);

        await q('SAVEPOINT sb_pag_upd');
        let upd: Record<string, unknown>;
        try {
          upd = (await q(
            `UPDATE app.sitebouwer_paginas
             SET titel = $5, pad = $6, seo_json = $7::jsonb, secties_json = $8::jsonb, versie = versie + 1, bijgewerkt_op = now()
             WHERE id = $1 AND site_id = $2 AND user_id = $3 AND ruimte = $4
             RETURNING id, pad, titel, volgorde, is_home, is_404, seo_json, secties_json, versie`,
            [invoer.paginaId, invoer.siteId, lade.userId, lade.ruimte, kandidaat.titel, kandidaat.pad, jsonbTekst(packSeoJson(kandidaat)), jsonbTekst(kandidaat.secties)],
          )).rows[0];
          await q('RELEASE SAVEPOINT sb_pag_upd');
        } catch (err) {
          await q('ROLLBACK TO SAVEPOINT sb_pag_upd');
          if (pgCode(err) === '23505') throw new SiteBouwerFout('PAD_BESTAAT', 409);
          throw err;
        }
        await q(`UPDATE app.sitebouwer_sites SET bijgewerkt_op = now() WHERE id = $1 AND user_id = $2 AND ruimte = $3`, [invoer.siteId, lade.userId, lade.ruimte]);

        const opgeslagen = mapPaginaRow(upd);
        let revisie: RevisieInfoMetOorsprong | undefined;
        const cntRow = (await q(
          `SELECT COUNT(*)::int AS c FROM app.sitebouwer_revisies WHERE site_id = $1 AND user_id = $2 AND ruimte = $3`,
          [invoer.siteId, lade.userId, lade.ruimte],
        )).rows[0];
        const revCount = Number(cntRow?.c || 0);
        const oorsprong = invoer.initiatorOrigin ?? invoer.bron ?? 'handmatig';
        if (oorsprong === 'ai' || oorsprong === 'autosave' || revCount % 5 === 0) {
          const vol = await laadSiteInTx(q, lade, invoer.siteId);
          if (vol) {
            const dbBron: SiteRevisieInfo['bron'] = oorsprong === 'ai' ? 'ai' : 'handmatig';
            const omschr = oorsprong === 'ai'
              ? 'Збережено після правки ШІ'
              : oorsprong === 'autosave'
                ? `autosave: Автозбереження ${opgeslagen.titel}`
                : `Версія сторінки ${opgeslagen.titel}`;
            const revR = (await q(
              `INSERT INTO app.sitebouwer_revisies (site_id, user_id, ruimte, bron, omschrijving, document_json)
               VALUES ($1, $2, $3, $4, $5, $6::jsonb)
               RETURNING id, site_id, bron, omschrijving, aangemaakt_op`,
              [invoer.siteId, lade.userId, lade.ruimte, dbBron, omschr.slice(0, 200), jsonbTekst(vol.doc)],
            )).rows[0];
            if (revR) {
              revisie = {
                id: String(revR.id),
                siteId: String(revR.site_id),
                bron: dbBron,
                initiatorOrigin: oorsprong,
                omschrijving: String(revR.omschrijving || omschr),
                aangemaaktOp: new Date(String(revR.aangemaakt_op)).toISOString(),
              };
            }
          }
        }
        return { pagina: opgeslagen, ...(revisie ? { revisie } : {}), signature: berekenPaginaSignature(opgeslagen) };
      });
    },

    async voegPaginaToe(lade, invoer) {
      if (!isUuid(invoer.siteId)) throw new SiteBouwerFout('SITE_NIET_GEVONDEN', 404);
      return metLadeExec(lade, async (q) => {
        const pad = padNorm(invoer.pad || invoer.titel);
        const titel = invoer.titel.trim() || 'Нова сторінка';
        const maxVolg = Number((await q(`SELECT COALESCE(MAX(volgorde), 0) AS m FROM app.sitebouwer_paginas WHERE site_id = $1 AND user_id = $2 AND ruimte = $3`, [invoer.siteId, lade.userId, lade.ruimte])).rows[0]?.m || 0);
        await q('SAVEPOINT sb_pag_ins');
        try {
          const ins = (await q(
            `INSERT INTO app.sitebouwer_paginas (site_id, user_id, ruimte, pad, titel, volgorde, is_home, seo_json, secties_json)
             VALUES ($1, $2, $3, $4, $5, $6, false, $7::jsonb, '[]'::jsonb)
             RETURNING id, pad, titel, volgorde, is_home, is_404, seo_json, secties_json, versie`,
            [invoer.siteId, lade.userId, lade.ruimte, pad, titel, maxVolg + 1, jsonbTekst({ titel, beschrijving: '' })],
          )).rows[0];
          await q('RELEASE SAVEPOINT sb_pag_ins');
          return mapPaginaRow(ins);
        } catch (err) {
          await q('ROLLBACK TO SAVEPOINT sb_pag_ins');
          if (pgCode(err) === '23505') throw new SiteBouwerFout('PAD_BESTAAT', 409);
          throw err;
        }
      });
    },

    async verwijderPagina(lade, invoer) {
      if (!isUuid(invoer.siteId) || !isUuid(invoer.paginaId)) return false;
      return metLadeExec(lade, async (q) => {
        const r = await q(
          `DELETE FROM app.sitebouwer_paginas WHERE id = $1 AND site_id = $2 AND user_id = $3 AND ruimte = $4 AND is_home = false`,
          [invoer.paginaId, invoer.siteId, lade.userId, lade.ruimte],
        );
        return (r.rowCount ?? 0) > 0;
      });
    },

    async herstelRevisie(lade, invoer) {
      if (!isUuid(invoer.siteId) || !isUuid(invoer.revisieId)) throw new SiteBouwerFout('REVISIE_NIET_GEVONDEN', 404);
      return metLadeExec(lade, async (q) => {
        const rev = (await q(
          `SELECT document_json FROM app.sitebouwer_revisies WHERE id = $1 AND site_id = $2 AND user_id = $3 AND ruimte = $4`,
          [invoer.revisieId, invoer.siteId, lade.userId, lade.ruimte],
        )).rows[0];
        if (!rev) throw new SiteBouwerFout('REVISIE_NIET_GEVONDEN', 404);
        const doc = parseJsonb<SiteDocument>(rev.document_json, null as unknown as SiteDocument);
        if (!doc || !doc.site || !Array.isArray(doc.paginas)) throw new SiteBouwerFout('REVISIE_ONGELDIG', 400);

        const talenJson = doc.talen && typeof doc.talen === 'object' ? doc.talen : {};
        await q(
          `UPDATE app.sitebouwer_sites
           SET titel = $4, beschrijving = $5, taal = $6, thema_json = $7::jsonb, talen_json = $8::jsonb, versie = versie + 1, bijgewerkt_op = now()
           WHERE id = $1 AND user_id = $2 AND ruimte = $3`,
          [invoer.siteId, lade.userId, lade.ruimte, doc.site.titel, doc.site.beschrijving || '', doc.site.taal === 'nl' ? 'nl' : 'uk', jsonbTekst(packThemaJson(doc.site.thema, doc.site.merkSysteem)), jsonbTekst(talenJson)],
        );

        const padenSet = doc.paginas.map((p) => padNorm(p.pad));
        await q(
          `DELETE FROM app.sitebouwer_paginas
           WHERE site_id = $1 AND user_id = $2 AND ruimte = $3 AND is_home = false AND NOT (pad = ANY($4::text[]))`,
          [invoer.siteId, lade.userId, lade.ruimte, padenSet],
        );

        for (let idx = 0; idx < doc.paginas.length; idx += 1) {
          const p = doc.paginas[idx];
          const pPad = padNorm(p.pad);
          const upd = await q(
            `UPDATE app.sitebouwer_paginas
             SET titel = $4, volgorde = $5, is_home = $6, is_404 = $7, seo_json = $8::jsonb, secties_json = $9::jsonb, versie = versie + 1, bijgewerkt_op = now()
             WHERE site_id = $1 AND user_id = $2 AND ruimte = $3 AND pad = $10`,
            [invoer.siteId, lade.userId, lade.ruimte, p.titel, idx, Boolean(p.isHome), Boolean(p.is404), jsonbTekst(packSeoJson(p)), jsonbTekst(p.secties), pPad],
          );
          if ((upd.rowCount ?? 0) === 0) {
            await q(
              `INSERT INTO app.sitebouwer_paginas (site_id, user_id, ruimte, pad, titel, volgorde, is_home, is_404, seo_json, secties_json)
               VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10::jsonb)`,
              [invoer.siteId, lade.userId, lade.ruimte, pPad, p.titel, idx, Boolean(p.isHome), Boolean(p.is404), jsonbTekst(packSeoJson(p)), jsonbTekst(p.secties)],
            );
          }
        }
        const res = await laadSiteInTx(q, lade, invoer.siteId);
        if (!res) throw new SiteBouwerFout('SITE_NIET_GEVONDEN', 404);
        return res.doc;
      });
    },

    async publiceerSite(lade, siteId, omschrijving = 'Публікація випуску') {
      if (!isUuid(siteId)) throw new SiteBouwerFout('SITE_NIET_GEVONDEN', 404);
      return metLadeExec(lade, async (q) => {
        const geladen = await laadSiteInTx(q, lade, siteId);
        if (!geladen) throw new SiteBouwerFout('SITE_NIET_GEVONDEN', 404);
        const doc = geladen.doc;
        const chk = valideerSiteDocument(doc);
        if (!chk.ok) throw new SiteBouwerFout('SITE_ONGELDIG', 400, chk.fouten);
        doc.site.status = 'gepubliceerd';
        doc.site.versie += 1;

        const revR = (await q(
          `INSERT INTO app.sitebouwer_revisies (site_id, user_id, ruimte, bron, omschrijving, document_json)
           VALUES ($1, $2, $3, 'publicatie', $4, $5::jsonb)
           RETURNING id, site_id, bron, omschrijving, aangemaakt_op`,
          [siteId, lade.userId, lade.ruimte, omschrijving.slice(0, 200), jsonbTekst(doc)],
        )).rows[0];
        const siteR = (await q(
          `UPDATE app.sitebouwer_sites SET status = 'gepubliceerd', gepubliceerde_revisie_id = $4, versie = versie + 1, bijgewerkt_op = now()
           WHERE id = $1 AND user_id = $2 AND ruimte = $3
           RETURNING id, slug, titel, beschrijving, taal, status, thema_json, talen_json, versie`,
          [siteId, lade.userId, lade.ruimte, revR.id],
        )).rows[0];
        return {
          site: mapSiteRow(siteR),
          revisie: {
            id: String(revR.id),
            siteId: String(revR.site_id),
            bron: 'publicatie',
            omschrijving: String(revR.omschrijving || ''),
            aangemaaktOp: new Date(String(revR.aangemaakt_op)).toISOString(),
          },
        };
      });
    },

    async verwijderSite(lade, siteId) {
      if (!isUuid(siteId)) return false;
      return metLadeExec(lade, async (q) => {
        const r = await q(`DELETE FROM app.sitebouwer_sites WHERE id = $1 AND user_id = $2 AND ruimte = $3`, [siteId, lade.userId, lade.ruimte]);
        return (r.rowCount ?? 0) > 0;
      });
    },

    async haalGepubliceerdeSiteOpSlug(slug) {
      const norm = normaliseerSlug(slug);
      const sys = getSysPool();
      const row = (await sys.query(
        `SELECT r.document_json
         FROM app.sitebouwer_sites s
         JOIN app.sitebouwer_revisies r ON r.id = s.gepubliceerde_revisie_id
         WHERE s.slug = $1 AND s.status = 'gepubliceerd'
         LIMIT 1`,
        [norm],
      )).rows[0];
      if (!row?.document_json) return null;
      return parseJsonb<SiteDocument | null>(row.document_json, null);
    },
  };
}

export const pgSiteBouwerOpslag: SiteBouwerOpslag = maakPgSiteBouwerOpslag();
