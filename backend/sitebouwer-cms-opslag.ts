// SITEBOUWER-002 / SITEBOUWER-008 — сховище CMS-колекцій (16 полів), блогу (FORCE RLS), динамічних маршрутів,
// безлімітних форм Schemas v4 v2 і заявок у PostgreSQL (FORCE RLS за (user_id, ruimte)) + пам’яті.
import { randomUUID } from 'node:crypto';
import { alsGebruiker } from './ai-toestemmingen';
import { getPool } from '../server/platform/pg';
import { SiteBouwerFout } from './sitebouwer-opslag';
import type { Lade } from '../shared/ruimte-scheiding';
import { jsonbTekst } from '../shared/tekst-veilig';
import { normaliseerSlug, type BouwerTaal } from '../shared/sitebouwer-model';
import { klantHrefVoor, meldingHrefVoor } from '../shared/sitebouwer-hulp-model';
import {
  evalueerFormulierRegels,
  filterBlogBerichten,
  valideerBlogReactieInvoer,
  valideerEnNormaliseerBlogBericht,
  type BlogBericht,
  type BlogBerichtStatus,
  type BlogReactie,
  type BlogReactieStatus,
  type FormulierRegelEvaluatie,
  type FormulierVoorwaardelijkeRegel,
} from '../shared/sitebouwer-blog-en-formulieren-v2';
import {
  STANDAARD_CMS_RECHTEN,
  bouwVerticalCollectieEnItems,
  filterEnSorteerCmsItems,
  normaliseerCmsSleutel,
  normaliseerDynamischeRoute,
  parseerCmsCsv,
  parseerCmsJson,
  valideerCmsCollectie,
  valideerCmsItem,
  valideerFormulierInzending,
  valideerFormulierSchema,
  type CmsCollectie,
  type CmsFilterRegel,
  type CmsItem,
  type CmsItemStatus,
  type CmsRechten,
  type CmsVeld,
  type CmsVerticalId,
  type FormulierInstellingenV4,
  type FormulierInzending,
  type FormulierStapV4,
  type FormulierVeldV4,
  type SiteFormulierSchema,
} from '../shared/sitebouwer-cms';

export interface SiteBouwerCmsOpslag {
  lijstCollecties(lade: Lade, siteId: string): Promise<CmsCollectie[]>;
  laadCollectie(lade: Lade, siteId: string, collectieId: string): Promise<CmsCollectie | null>;
  maakCollectie(
    lade: Lade,
    invoer: {
      siteId: string;
      sleutel: string;
      naam: string;
      omschrijving?: string;
      verticalId?: CmsVerticalId | null;
      dynamischeRoute?: string;
      velden: CmsVeld[];
      rechten?: Partial<CmsRechten>;
    },
  ): Promise<CmsCollectie>;
  bewaarCollectie(
    lade: Lade,
    invoer: {
      siteId: string;
      collectieId: string;
      verwachteVersie: number;
      naam?: string;
      omschrijving?: string;
      dynamischeRoute?: string;
      velden?: CmsVeld[];
      rechten?: Partial<CmsRechten>;
    },
  ): Promise<CmsCollectie>;
  verwijderCollectie(lade: Lade, siteId: string, collectieId: string): Promise<boolean>;
  zaaiVerticalCollectie(
    lade: Lade,
    invoer: { siteId: string; verticalId: CmsVerticalId; taal?: BouwerTaal; overschrijf?: boolean },
  ): Promise<{ collectie: CmsCollectie; items: CmsItem[] }>;

  lijstItems(
    lade: Lade,
    invoer: {
      siteId: string;
      collectieId: string;
      status?: CmsItemStatus | 'alle';
      zoek?: string;
      filter?: CmsFilterRegel[];
      sorteer?: { veld: string; richting: 'asc' | 'desc' };
      pagina?: number;
      limiet?: number;
    },
  ): Promise<{ items: CmsItem[]; totaal: number }>;
  maakItem(
    lade: Lade,
    invoer: { siteId: string; collectieId: string; slug?: string; status?: CmsItemStatus; waarden: Record<string, unknown>; volgorde?: number },
  ): Promise<CmsItem>;
  bewaarItem(
    lade: Lade,
    invoer: {
      siteId: string;
      collectieId: string;
      itemId: string;
      verwachteVersie: number;
      slug?: string;
      waarden: Record<string, unknown>;
      volgorde?: number;
    },
  ): Promise<CmsItem>;
  publiceerCmsItems(
    lade: Lade,
    invoer: { siteId: string; collectieId: string; itemIds?: string[]; actie?: 'publiceer' | 'depubliceer' },
  ): Promise<{ bijgewerkt: number; items: CmsItem[] }>;
  verwijderItem(lade: Lade, siteId: string, collectieId: string, itemId: string): Promise<boolean>;
  importeerItemsBulk(
    lade: Lade,
    invoer: { siteId: string; collectieId: string; formaat: 'csv' | 'json'; inhoud: string; standaardStatus?: CmsItemStatus },
  ): Promise<{ aangemaakt: number; fouten: string[]; items: CmsItem[] }>;

  lijstFormulieren(lade: Lade, siteId: string): Promise<SiteFormulierSchema[]>;
  laadFormulier(lade: Lade, siteId: string, formulierId: string): Promise<SiteFormulierSchema | null>;
  maakFormulier(
    lade: Lade,
    invoer: {
      siteId: string;
      sleutel: string;
      titel: string;
      omschrijving?: string;
      velden: FormulierVeldV4[];
      stappen?: FormulierStapV4[];
      voorwaardelijkeRegels?: FormulierVoorwaardelijkeRegel[];
      voorbeeldModus?: boolean;
      instellingen?: Partial<FormulierInstellingenV4>;
      actief?: boolean;
    },
  ): Promise<SiteFormulierSchema>;
  bewaarFormulier(
    lade: Lade,
    invoer: {
      siteId: string;
      formulierId: string;
      verwachteVersie: number;
      titel?: string;
      omschrijving?: string;
      velden?: FormulierVeldV4[];
      stappen?: FormulierStapV4[];
      voorwaardelijkeRegels?: FormulierVoorwaardelijkeRegel[];
      voorbeeldModus?: boolean;
      instellingen?: Partial<FormulierInstellingenV4>;
      actief?: boolean;
    },
  ): Promise<SiteFormulierSchema>;
  verwijderFormulier(lade: Lade, siteId: string, formulierId: string): Promise<boolean>;

  lijstInzendingen(
    lade: Lade,
    invoer: { siteId: string; formulierId?: string; status?: FormulierInzending['status'] | 'alle' },
  ): Promise<FormulierInzending[]>;
  wijzigInzendingStatus(
    lade: Lade,
    invoer: { siteId: string; inzendingId: string; status: FormulierInzending['status'] },
  ): Promise<FormulierInzending | null>;
  verwijderInzending(lade: Lade, siteId: string, inzendingId: string): Promise<boolean>;
  koppelInzending?(
    lade: Lade,
    inzendingId: string,
    patch: { klantId?: string; meldingEventId?: string },
  ): Promise<FormulierInzending | null>;

  noteerPubliekeInzending(invoer: {
    siteId?: string;
    siteSlug?: string;
    formulierId?: string;
    formulierSleutel?: string;
    waarden: Record<string, unknown>;
    bronPad?: string;
    ipHash?: string;
    voorbeeldModus?: boolean;
  }): Promise<
    | {
        ok: true;
        inzending: FormulierInzending;
        formulier: SiteFormulierSchema;
        ownerUserId: string;
        ruimte: string;
        voorbeeldModus?: boolean;
        regelEvaluatie?: FormulierRegelEvaluatie;
      }
    | { ok: false; error: string; status: number; details?: unknown }
  >;
  valideerVoorbeeldFormulierInzending?(
    lade: Lade,
    invoer: { siteId: string; formulierId: string; waarden: Record<string, unknown>; bronPad?: string },
  ): Promise<
    | {
        ok: true;
        voorbeeldModus: true;
        inzending: FormulierInzending;
        formulier: SiteFormulierSchema;
        regelEvaluatie: FormulierRegelEvaluatie;
      }
    | { ok: false; error: string; status: number; details?: unknown }
  >;
  haalPubliekeCollectieItems(invoer: {
    siteSlug: string;
    collectieSleutel: string;
  }): Promise<{ collectie: CmsCollectie; items: CmsItem[] } | null>;
  haalPubliekeSiteGegevens?(siteId: string): Promise<{
    cmsCollecties: CmsCollectie[];
    cmsItems: CmsItem[];
    formulieren: SiteFormulierSchema[];
    blogBerichten?: BlogBericht[];
    blogReacties?: BlogReactie[];
  }>;

  // Вбудований двигун Блогу (SB-VNEXT-49)
  lijstBlogBerichten(
    lade: Lade,
    invoer: { siteId: string; status?: BlogBerichtStatus | 'alle'; categorie?: string; tag?: string; zoek?: string },
  ): Promise<BlogBericht[]>;
  bewaarBlogBericht(
    lade: Lade,
    invoer: {
      siteId: string;
      berichtId?: string;
      verwachteVersie?: number;
      slug?: string;
      titel: string;
      samenvatting?: string;
      inhoudHtml?: string;
      omslagMediaUrl?: string;
      auteurNaam?: string;
      categorie?: string;
      tags?: string[];
      leestijdMin?: number;
      status?: BlogBerichtStatus;
    },
  ): Promise<BlogBericht>;
  verwijderBlogBericht(lade: Lade, siteId: string, berichtId: string): Promise<boolean>;
  lijstBlogReacties?(
    lade: Lade,
    invoer: { siteId: string; berichtId?: string; status?: BlogReactieStatus | 'alle' },
  ): Promise<BlogReactie[]>;
  voegBlogReactieToe(invoer: {
    siteId?: string;
    siteSlug?: string;
    berichtId?: string;
    berichtSlug?: string;
    auteurNaam: string;
    auteurEmail?: string;
    inhoud: string;
    __hp_website?: string;
    directGoedgekeurd?: boolean;
  }): Promise<
    | { ok: true; reactie: BlogReactie; bericht: BlogBericht; ownerUserId: string; ruimte: string }
    | { ok: false; error: string; status: number; details?: unknown }
  >;
  modereerBlogReactie(
    lade: Lade,
    invoer: { siteId: string; reactieId: string; status: BlogReactieStatus },
  ): Promise<BlogReactie | null>;
  verhoogBlogTeller(invoer: {
    siteId?: string;
    siteSlug?: string;
    berichtId?: string;
    berichtSlug?: string;
    soort: 'weergave' | 'like';
  }): Promise<
    | { ok: true; weergaven: number; likes: number; bericht: BlogBericht }
    | { ok: false; error: string; status: number }
  >;
  haalPubliekeBlogGegevens?(invoer: {
    siteId?: string;
    siteSlug?: string;
    categorie?: string;
    tag?: string;
    zoek?: string;
  }): Promise<{
    siteId: string;
    siteTitel?: string;
    berichten: BlogBericht[];
    reactiesPerBericht: Record<string, BlogReactie[]>;
  } | null>;
}

const kloon = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const eigenaarSleutel = (l: Lade) => `${l.userId}::${l.ruimte}`;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID_RE.test(v);

function pgFout(err: unknown, bestaandCode = 'COLLECTIE_BESTAAT'): never {
  const code = (err as { code?: string })?.code;
  if (code === '23505') throw new SiteBouwerFout(bestaandCode, 409);
  if (code === '23503') throw new SiteBouwerFout('SITE_NIET_GEVONDEN', 404);
  if (code === '22P02') throw new SiteBouwerFout('ONGELDIG_ID', 400);
  throw err;
}

export function geheugenSiteBouwerCmsOpslag(opties: {
  vindSiteOpSlug?: (slug: string) => Promise<{ id: string; userId: string; ruimte: string; status: string } | null>;
} = {}): SiteBouwerCmsOpslag {
  type ColRec = { eigenaar: string; userId: string; ruimte: string; data: CmsCollectie };
  type ItemRec = { eigenaar: string; userId: string; ruimte: string; data: CmsItem };
  type FormRec = { eigenaar: string; userId: string; ruimte: string; data: SiteFormulierSchema };
  type InzRec = { eigenaar: string; userId: string; ruimte: string; ipHash: string; data: FormulierInzending };
  type BlogRec = { eigenaar: string; userId: string; ruimte: string; data: BlogBericht };
  type BlogReactieRec = { eigenaar: string; userId: string; ruimte: string; data: BlogReactie };

  const collecties = new Map<string, ColRec>();
  const items = new Map<string, ItemRec>();
  const formulieren = new Map<string, FormRec>();
  const inzendingen = new Map<string, InzRec>();
  const blogBerichten = new Map<string, BlogRec>();
  const blogReacties = new Map<string, BlogReactieRec>();

  const mijnCol = (lade: Lade, siteId: string, collectieId: string) => {
    const r = collecties.get(collectieId);
    if (!r || r.eigenaar !== eigenaarSleutel(lade) || r.data.siteId !== siteId) return null;
    return r;
  };

  return {
    async lijstCollecties(lade, siteId) {
      const k = eigenaarSleutel(lade);
      return [...collecties.values()]
        .filter((r) => r.eigenaar === k && r.data.siteId === siteId)
        .map((r) => kloon(r.data));
    },

    async laadCollectie(lade, siteId, collectieId) {
      const r = mijnCol(lade, siteId, collectieId);
      return r ? kloon(r.data) : null;
    },

    async maakCollectie(lade, invoer) {
      const k = eigenaarSleutel(lade);
      const sleutel = normaliseerCmsSleutel(invoer.sleutel || invoer.naam);
      const kandidaat: CmsCollectie = {
        id: randomUUID(),
        siteId: invoer.siteId,
        sleutel,
        naam: String(invoer.naam || '').trim(),
        omschrijving: String(invoer.omschrijving || '').trim(),
        verticalId: invoer.verticalId ?? null,
        dynamischeRoute: normaliseerDynamischeRoute(invoer.dynamischeRoute),
        velden: kloon(invoer.velden || []),
        rechten: { ...STANDAARD_CMS_RECHTEN, ...(invoer.rechten || {}) },
        versie: 1,
        aangemaaktOp: new Date().toISOString(),
        bijgewerktOp: new Date().toISOString(),
      };
      const chk = valideerCmsCollectie(kandidaat);
      if (!chk.ok) throw new SiteBouwerFout('COLLECTIE_ONGELDIG', 400, chk.fouten);
      if ([...collecties.values()].some((r) => r.eigenaar === k && r.data.siteId === invoer.siteId && r.data.sleutel === sleutel)) {
        throw new SiteBouwerFout('COLLECTIE_BESTAAT', 409);
      }
      collecties.set(kandidaat.id, { eigenaar: k, userId: lade.userId, ruimte: lade.ruimte, data: kandidaat });
      return kloon(kandidaat);
    },

    async bewaarCollectie(lade, invoer) {
      const r = mijnCol(lade, invoer.siteId, invoer.collectieId);
      if (!r) throw new SiteBouwerFout('COLLECTIE_NIET_GEVONDEN', 404);
      if (r.data.versie !== invoer.verwachteVersie) {
        throw new SiteBouwerFout('SITEBOUWER_VEROUDERD', 409, r.data);
      }
      const volgend: CmsCollectie = {
        ...r.data,
        naam: invoer.naam !== undefined ? invoer.naam.trim() || r.data.naam : r.data.naam,
        omschrijving: invoer.omschrijving !== undefined ? invoer.omschrijving.trim() : r.data.omschrijving,
        dynamischeRoute: invoer.dynamischeRoute !== undefined
          ? normaliseerDynamischeRoute(invoer.dynamischeRoute)
          : (r.data.dynamischeRoute ?? ''),
        velden: invoer.velden ? kloon(invoer.velden) : r.data.velden,
        rechten: invoer.rechten ? { ...r.data.rechten, ...invoer.rechten } : r.data.rechten,
        versie: r.data.versie + 1,
        bijgewerktOp: new Date().toISOString(),
      };
      const chk = valideerCmsCollectie(volgend);
      if (!chk.ok) throw new SiteBouwerFout('COLLECTIE_ONGELDIG', 400, chk.fouten);
      r.data = volgend;
      return kloon(volgend);
    },

    async verwijderCollectie(lade, siteId, collectieId) {
      const r = mijnCol(lade, siteId, collectieId);
      if (!r) return false;
      collecties.delete(collectieId);
      for (const [id, it] of items.entries()) {
        if (it.data.collectieId === collectieId) items.delete(id);
      }
      return true;
    },

    async zaaiVerticalCollectie(lade, invoer) {
      const k = eigenaarSleutel(lade);
      const { collectie, items: demoItems } = bouwVerticalCollectieEnItems(invoer.verticalId, invoer.siteId, invoer.taal ?? 'uk');
      collectie.id = randomUUID();
      const bestaand = [...collecties.values()].find(
        (r) => r.eigenaar === k && r.data.siteId === invoer.siteId && r.data.sleutel === collectie.sleutel,
      );
      if (bestaand) {
        if (!invoer.overschrijf) throw new SiteBouwerFout('COLLECTIE_BESTAAT', 409, bestaand.data);
        collecties.delete(bestaand.data.id);
        for (const [id, it] of items.entries()) {
          if (it.data.collectieId === bestaand.data.id) items.delete(id);
        }
      }
      collecties.set(collectie.id, { eigenaar: k, userId: lade.userId, ruimte: lade.ruimte, data: kloon(collectie) });
      const opgeslagen: CmsItem[] = [];
      for (const it of demoItems) {
        const nieuw: CmsItem = { ...it, id: randomUUID(), collectieId: collectie.id, siteId: invoer.siteId };
        items.set(nieuw.id, { eigenaar: k, userId: lade.userId, ruimte: lade.ruimte, data: nieuw });
        opgeslagen.push(kloon(nieuw));
      }
      return { collectie: kloon(collectie), items: opgeslagen };
    },

    async lijstItems(lade, invoer) {
      const col = mijnCol(lade, invoer.siteId, invoer.collectieId);
      if (!col) throw new SiteBouwerFout('COLLECTIE_NIET_GEVONDEN', 404);
      const k = eigenaarSleutel(lade);
      const alle = [...items.values()]
        .filter((r) => r.eigenaar === k && r.data.siteId === invoer.siteId && r.data.collectieId === invoer.collectieId)
        .filter((r) => !invoer.status || invoer.status === 'alle' || r.data.status === invoer.status)
        .map((r) => kloon(r.data));
      return filterEnSorteerCmsItems(alle, {
        alleenGepubliceerd: invoer.status === 'gepubliceerd',
        filter: invoer.filter,
        zoek: invoer.zoek,
        sorteer: invoer.sorteer,
        pagina: invoer.pagina,
        limiet: invoer.limiet,
      });
    },

    async maakItem(lade, invoer) {
      const col = mijnCol(lade, invoer.siteId, invoer.collectieId);
      if (!col) throw new SiteBouwerFout('COLLECTIE_NIET_GEVONDEN', 404);
      const k = eigenaarSleutel(lade);
      const bestaande = [...items.values()]
        .filter((r) => r.eigenaar === k && r.data.collectieId === invoer.collectieId)
        .map((r) => r.data);
      const val = valideerCmsItem(col.data, invoer.waarden, { bestaandeItems: bestaande });
      if (!val.ok) throw new SiteBouwerFout('ITEM_ONGELDIG', 400, val.fouten);

      const nu = new Date().toISOString();
      const status: CmsItemStatus = invoer.status === 'gepubliceerd' ? 'gepubliceerd' : 'concept';
      const eersteTekst = String(Object.values(val.genormaliseerd).find((x) => typeof x === 'string' && x.trim()) || 'item');
      const nieuw: CmsItem = {
        id: randomUUID(),
        collectieId: invoer.collectieId,
        siteId: invoer.siteId,
        slug: invoer.slug ? normaliseerSlug(invoer.slug) : normaliseerSlug(eersteTekst),
        status,
        waarden: val.genormaliseerd,
        gepubliceerdeWaarden: status === 'gepubliceerd' ? kloon(val.genormaliseerd) : null,
        volgorde: invoer.volgorde ?? bestaande.length + 1,
        versie: 1,
        aangemaaktOp: nu,
        bijgewerktOp: nu,
        gepubliceerdOp: status === 'gepubliceerd' ? nu : null,
      };
      items.set(nieuw.id, { eigenaar: k, userId: lade.userId, ruimte: lade.ruimte, data: nieuw });
      return kloon(nieuw);
    },

    async bewaarItem(lade, invoer) {
      const col = mijnCol(lade, invoer.siteId, invoer.collectieId);
      if (!col) throw new SiteBouwerFout('COLLECTIE_NIET_GEVONDEN', 404);
      const k = eigenaarSleutel(lade);
      const rec = items.get(invoer.itemId);
      if (!rec || rec.eigenaar !== k || rec.data.collectieId !== invoer.collectieId || rec.data.siteId !== invoer.siteId) {
        throw new SiteBouwerFout('ITEM_NIET_GEVONDEN', 404);
      }
      if (rec.data.versie !== invoer.verwachteVersie) {
        throw new SiteBouwerFout('SITEBOUWER_VEROUDERD', 409, rec.data);
      }
      const bestaande = [...items.values()]
        .filter((r) => r.eigenaar === k && r.data.collectieId === invoer.collectieId)
        .map((r) => r.data);
      const val = valideerCmsItem(col.data, invoer.waarden, { bestaandeItems: bestaande, negeerItemId: rec.data.id });
      if (!val.ok) throw new SiteBouwerFout('ITEM_ONGELDIG', 400, val.fouten);

      // Збереження чернетки НЕ перезаписує gepubliceerdeWaarden до виклику publiceerCmsItems!
      rec.data = {
        ...rec.data,
        slug: invoer.slug ? normaliseerSlug(invoer.slug) : rec.data.slug,
        waarden: val.genormaliseerd,
        volgorde: invoer.volgorde ?? rec.data.volgorde,
        versie: rec.data.versie + 1,
        bijgewerktOp: new Date().toISOString(),
      };
      return kloon(rec.data);
    },

    async publiceerCmsItems(lade, invoer) {
      const col = mijnCol(lade, invoer.siteId, invoer.collectieId);
      if (!col) throw new SiteBouwerFout('COLLECTIE_NIET_GEVONDEN', 404);
      const k = eigenaarSleutel(lade);
      const nu = new Date().toISOString();
      const doelSet = invoer.itemIds?.length ? new Set(invoer.itemIds) : null;
      const depub = invoer.actie === 'depubliceer';
      const bijgewerkteLijst: CmsItem[] = [];

      for (const rec of items.values()) {
        if (rec.eigenaar !== k || rec.data.collectieId !== invoer.collectieId || rec.data.siteId !== invoer.siteId) continue;
        if (doelSet && !doelSet.has(rec.data.id)) continue;
        rec.data = {
          ...rec.data,
          status: depub ? 'concept' : 'gepubliceerd',
          gepubliceerdeWaarden: depub ? null : kloon(rec.data.waarden),
          gepubliceerdOp: depub ? null : nu,
          bijgewerktOp: nu,
          versie: rec.data.versie + 1,
        };
        bijgewerkteLijst.push(kloon(rec.data));
      }
      return { bijgewerkt: bijgewerkteLijst.length, items: bijgewerkteLijst };
    },

    async verwijderItem(lade, siteId, collectieId, itemId) {
      const k = eigenaarSleutel(lade);
      const rec = items.get(itemId);
      if (!rec || rec.eigenaar !== k || rec.data.siteId !== siteId || rec.data.collectieId !== collectieId) return false;
      items.delete(itemId);
      return true;
    },

    async importeerItemsBulk(lade, invoer) {
      const col = mijnCol(lade, invoer.siteId, invoer.collectieId);
      if (!col) throw new SiteBouwerFout('COLLECTIE_NIET_GEVONDEN', 404);
      const geparseerd = invoer.formaat === 'csv'
        ? parseerCmsCsv(invoer.inhoud, col.data)
        : parseerCmsJson(invoer.inhoud, col.data);
      const gemaakte: CmsItem[] = [];
      for (const rij of geparseerd.rijen) {
        try {
          const it = await this.maakItem(lade, {
            siteId: invoer.siteId,
            collectieId: invoer.collectieId,
            slug: rij.slug,
            status: invoer.standaardStatus ?? rij.status ?? 'concept',
            waarden: rij.waarden,
          });
          gemaakte.push(it);
        } catch (err) {
          geparseerd.fouten.push(err instanceof Error ? err.message : String(err));
        }
      }
      return { aangemaakt: gemaakte.length, fouten: geparseerd.fouten, items: gemaakte };
    },

    async lijstFormulieren(lade, siteId) {
      const k = eigenaarSleutel(lade);
      return [...formulieren.values()]
        .filter((r) => r.eigenaar === k && r.data.siteId === siteId)
        .map((r) => kloon(r.data));
    },

    async laadFormulier(lade, siteId, formulierId) {
      const k = eigenaarSleutel(lade);
      const r = formulieren.get(formulierId);
      if (!r || r.eigenaar !== k || r.data.siteId !== siteId) return null;
      return kloon(r.data);
    },

    async maakFormulier(lade, invoer) {
      const k = eigenaarSleutel(lade);
      const sleutel = normaliseerCmsSleutel(invoer.sleutel || invoer.titel, 'formulier');
      const nu = new Date().toISOString();
      const nieuw: SiteFormulierSchema = {
        id: randomUUID(),
        siteId: invoer.siteId,
        sleutel,
        titel: String(invoer.titel || '').trim(),
        omschrijving: String(invoer.omschrijving || '').trim(),
        schemaVersie: 4,
        velden: kloon(invoer.velden || []),
        stappen: kloon(invoer.stappen || []),
        voorwaardelijkeRegels: kloon(invoer.voorwaardelijkeRegels || []),
        voorbeeldModus: invoer.voorbeeldModus === true,
        instellingen: {
          knopTekst: invoer.instellingen?.knopTekst || 'Надіслати',
          succesBericht: invoer.instellingen?.succesBericht || 'Дякуємо! Заявку отримано.',
          doorstuurUrl: invoer.instellingen?.doorstuurUrl,
          honeypotVeld: invoer.instellingen?.honeypotVeld || '__hp_website',
          crmSync: invoer.instellingen?.crmSync !== false,
        },
        actief: invoer.actief !== false,
        versie: 1,
        aangemaaktOp: nu,
        bijgewerktOp: nu,
      };
      const chk = valideerFormulierSchema(nieuw);
      if (!chk.ok) throw new SiteBouwerFout('FORMULIER_ONGELDIG', 400, chk.fouten);
      if ([...formulieren.values()].some((r) => r.eigenaar === k && r.data.siteId === invoer.siteId && r.data.sleutel === sleutel)) {
        throw new SiteBouwerFout('FORMULIER_BESTAAT', 409);
      }
      formulieren.set(nieuw.id, { eigenaar: k, userId: lade.userId, ruimte: lade.ruimte, data: nieuw });
      return kloon(nieuw);
    },

    async bewaarFormulier(lade, invoer) {
      const k = eigenaarSleutel(lade);
      const r = formulieren.get(invoer.formulierId);
      if (!r || r.eigenaar !== k || r.data.siteId !== invoer.siteId) {
        throw new SiteBouwerFout('FORMULIER_NIET_GEVONDEN', 404);
      }
      if (r.data.versie !== invoer.verwachteVersie) {
        throw new SiteBouwerFout('SITEBOUWER_VEROUDERD', 409, r.data);
      }
      const volgend: SiteFormulierSchema = {
        ...r.data,
        titel: invoer.titel !== undefined ? invoer.titel.trim() || r.data.titel : r.data.titel,
        omschrijving: invoer.omschrijving !== undefined ? invoer.omschrijving.trim() : r.data.omschrijving,
        velden: invoer.velden ? kloon(invoer.velden) : r.data.velden,
        stappen: invoer.stappen ? kloon(invoer.stappen) : r.data.stappen,
        voorwaardelijkeRegels: invoer.voorwaardelijkeRegels
          ? kloon(invoer.voorwaardelijkeRegels)
          : (r.data.voorwaardelijkeRegels ?? []),
        voorbeeldModus: invoer.voorbeeldModus !== undefined ? invoer.voorbeeldModus : Boolean(r.data.voorbeeldModus),
        instellingen: invoer.instellingen ? { ...r.data.instellingen, ...invoer.instellingen } : r.data.instellingen,
        actief: invoer.actief !== undefined ? invoer.actief : r.data.actief,
        versie: r.data.versie + 1,
        bijgewerktOp: new Date().toISOString(),
      };
      const chk = valideerFormulierSchema(volgend);
      if (!chk.ok) throw new SiteBouwerFout('FORMULIER_ONGELDIG', 400, chk.fouten);
      r.data = volgend;
      return kloon(volgend);
    },

    async verwijderFormulier(lade, siteId, formulierId) {
      const k = eigenaarSleutel(lade);
      const r = formulieren.get(formulierId);
      if (!r || r.eigenaar !== k || r.data.siteId !== siteId) return false;
      formulieren.delete(formulierId);
      for (const [id, inz] of inzendingen.entries()) {
        if (inz.data.formulierId === formulierId) inzendingen.delete(id);
      }
      return true;
    },

    async lijstInzendingen(lade, invoer) {
      const k = eigenaarSleutel(lade);
      return [...inzendingen.values()]
        .filter(
          (r) =>
            r.eigenaar === k
            && r.data.siteId === invoer.siteId
            && (!invoer.formulierId || r.data.formulierId === invoer.formulierId)
            && (!invoer.status || invoer.status === 'alle' || r.data.status === invoer.status),
        )
        .map((r) => kloon(r.data))
        .sort((a, b) => b.aangemaaktOp.localeCompare(a.aangemaaktOp));
    },

    async wijzigInzendingStatus(lade, invoer) {
      const k = eigenaarSleutel(lade);
      const r = inzendingen.get(invoer.inzendingId);
      if (!r || r.eigenaar !== k || r.data.siteId !== invoer.siteId) return null;
      r.data = { ...r.data, status: invoer.status, bijgewerktOp: new Date().toISOString() };
      return kloon(r.data);
    },

    async verwijderInzending(lade, siteId, inzendingId) {
      const k = eigenaarSleutel(lade);
      const r = inzendingen.get(inzendingId);
      if (!r || r.eigenaar !== k || r.data.siteId !== siteId) return false;
      inzendingen.delete(inzendingId);
      return true;
    },

    async koppelInzending(lade, inzendingId, patch) {
      const k = eigenaarSleutel(lade);
      const r = inzendingen.get(inzendingId);
      if (!r || r.eigenaar !== k) return null;
      const klantId = patch.klantId !== undefined ? patch.klantId : r.data.klantId || '';
      const meldingEventId = patch.meldingEventId !== undefined ? patch.meldingEventId : r.data.meldingEventId || '';
      r.data = {
        ...r.data,
        klantId,
        klantHref: klantId ? klantHrefVoor(klantId) : '',
        meldingEventId,
        meldingHref: meldingHrefVoor(meldingEventId),
        bijgewerktOp: new Date().toISOString(),
      };
      return kloon(r.data);
    },

    async noteerPubliekeInzending(invoer) {
      let doelSiteId = invoer.siteId;
      if (invoer.siteSlug && opties.vindSiteOpSlug) {
        const site = await opties.vindSiteOpSlug(invoer.siteSlug);
        if (!site || site.status !== 'gepubliceerd') {
          return { ok: false, error: 'SITE_NIET_GEVONDEN', status: 404 };
        }
        if (doelSiteId && site.id !== doelSiteId) {
          return { ok: false, error: 'FORMULIER_NIET_GEVONDEN', status: 404 };
        }
        doelSiteId = site.id;
      }

      const rec = [...formulieren.values()].find((r) => {
        if (invoer.formulierId && r.data.id !== invoer.formulierId) return false;
        if (invoer.formulierSleutel && r.data.sleutel !== invoer.formulierSleutel) return false;
        if (doelSiteId && r.data.siteId !== doelSiteId) return false;
        return Boolean(invoer.formulierId || invoer.formulierSleutel);
      });

      if (!rec) return { ok: false, error: 'FORMULIER_NIET_GEVONDEN', status: 404 };
      if (!rec.data.actief) return { ok: false, error: 'FORMULIER_INACTIEF', status: 403 };

      const regelEvaluatie = evalueerFormulierRegels(
        rec.data.voorwaardelijkeRegels || [],
        invoer.waarden || {},
        rec.data.velden.map((v) => v.sleutel),
      );
      const val = valideerFormulierInzending(rec.data, invoer.waarden, { verborgenVelden: regelEvaluatie.verborgenVelden });
      if (val.isSpam) {
        return { ok: false, error: 'HONEYPOT_GETRIGGERD', status: 400, details: val.fouten };
      }
      if (!val.ok) {
        return { ok: false, error: 'INZENDING_ONGELDIG', status: 400, details: val.fouten };
      }

      const isVoorbeeld = invoer.voorbeeldModus === true || rec.data.voorbeeldModus === true;
      const nu = new Date().toISOString();
      const inzending: FormulierInzending = {
        id: isVoorbeeld ? `voorbeeld-${randomUUID()}` : randomUUID(),
        formulierId: rec.data.id,
        siteId: rec.data.siteId,
        status: 'nieuw',
        waarden: val.genormaliseerd,
        contact: val.contact,
        bronPad: String(invoer.bronPad || '/').slice(0, 240),
        aangemaaktOp: nu,
        bijgewerktOp: nu,
      };
      if (!isVoorbeeld) {
        inzendingen.set(inzending.id, {
          eigenaar: rec.eigenaar,
          userId: rec.userId,
          ruimte: rec.ruimte,
          ipHash: String(invoer.ipHash || ''),
          data: inzending,
        });
      }
      return {
        ok: true,
        inzending: kloon(inzending),
        formulier: kloon(rec.data),
        ownerUserId: rec.userId,
        ruimte: rec.ruimte,
        voorbeeldModus: isVoorbeeld,
        regelEvaluatie,
      };
    },

    async valideerVoorbeeldFormulierInzending(lade, invoer) {
      const k = eigenaarSleutel(lade);
      const rec = formulieren.get(invoer.formulierId);
      if (!rec || rec.eigenaar !== k || rec.data.siteId !== invoer.siteId) {
        return { ok: false, error: 'FORMULIER_NIET_GEVONDEN', status: 404 };
      }
      const regelEvaluatie = evalueerFormulierRegels(
        rec.data.voorwaardelijkeRegels || [],
        invoer.waarden || {},
        rec.data.velden.map((v) => v.sleutel),
      );
      const val = valideerFormulierInzending(rec.data, invoer.waarden, { verborgenVelden: regelEvaluatie.verborgenVelden });
      if (val.isSpam) {
        return { ok: false, error: 'HONEYPOT_GETRIGGERD', status: 400, details: val.fouten };
      }
      if (!val.ok) {
        return { ok: false, error: 'INZENDING_ONGELDIG', status: 400, details: val.fouten };
      }
      const nu = new Date().toISOString();
      return {
        ok: true,
        voorbeeldModus: true,
        inzending: {
          id: `voorbeeld-${randomUUID()}`,
          formulierId: rec.data.id,
          siteId: rec.data.siteId,
          status: 'nieuw',
          waarden: val.genormaliseerd,
          contact: val.contact,
          bronPad: String(invoer.bronPad || '/').slice(0, 240),
          aangemaaktOp: nu,
          bijgewerktOp: nu,
        },
        formulier: kloon(rec.data),
        regelEvaluatie,
      };
    },

    async haalPubliekeCollectieItems(invoer) {
      if (!invoer.siteSlug?.trim() || !invoer.collectieSleutel?.trim()) return null;
      let siteId: string | null = null;
      if (opties.vindSiteOpSlug) {
        const s = await opties.vindSiteOpSlug(invoer.siteSlug);
        if (!s || s.status !== 'gepubliceerd') return null;
        siteId = s.id;
      }
      const col = [...collecties.values()].find(
        (r) => r.data.sleutel === invoer.collectieSleutel && (!siteId || r.data.siteId === siteId),
      );
      if (!col || col.data.rechten.lezen !== 'iedereen') return null;
      const lijst = [...items.values()]
        .filter((it) => it.data.collectieId === col.data.id && it.data.status === 'gepubliceerd')
        .map((it) => kloon(it.data));
      const { items: pubItems } = filterEnSorteerCmsItems(lijst, {
        alleenGepubliceerd: true,
        gebruikGepubliceerdeWaarden: true,
      });
      return { collectie: kloon(col.data), items: pubItems };
    },

    async haalPubliekeSiteGegevens(siteId) {
      const pubCollecties = [...collecties.values()]
        .filter((r) => r.data.siteId === siteId && r.data.rechten.lezen === 'iedereen')
        .map((r) => kloon(r.data));
      const toegestaneIds = new Set(pubCollecties.map((c) => c.id));
      const ruweItems = [...items.values()]
        .filter((it) => it.data.siteId === siteId && toegestaneIds.has(it.data.collectieId) && it.data.status === 'gepubliceerd')
        .map((it) => kloon(it.data));
      const { items: pubItems } = filterEnSorteerCmsItems(ruweItems, {
        alleenGepubliceerd: true,
        gebruikGepubliceerdeWaarden: true,
      });
      const pubFormulieren = [...formulieren.values()]
        .filter((f) => f.data.siteId === siteId && f.data.actief)
        .map((f) => kloon(f.data));
      const pubBerichten = filterBlogBerichten(
        [...blogBerichten.values()].filter((b) => b.data.siteId === siteId).map((b) => kloon(b.data)),
        { alleenGepubliceerd: true },
      ).berichten;
      const pubBerichtIds = new Set(pubBerichten.map((b) => b.id));
      const pubReacties = [...blogReacties.values()]
        .filter((r) => r.data.siteId === siteId && pubBerichtIds.has(r.data.berichtId) && r.data.status === 'goedgekeurd')
        .map((r) => ({ ...kloon(r.data), auteurEmail: '' }));
      return {
        cmsCollecties: pubCollecties,
        cmsItems: pubItems,
        formulieren: pubFormulieren,
        blogBerichten: pubBerichten,
        blogReacties: pubReacties,
      };
    },

    async lijstBlogBerichten(lade, invoer) {
      const k = eigenaarSleutel(lade);
      const alle = [...blogBerichten.values()]
        .filter((r) => r.eigenaar === k && r.data.siteId === invoer.siteId)
        .filter((r) => !invoer.status || invoer.status === 'alle' || r.data.status === invoer.status)
        .map((r) => kloon(r.data));
      return filterBlogBerichten(alle, {
        alleenGepubliceerd: invoer.status === 'gepubliceerd',
        categorie: invoer.categorie,
        tag: invoer.tag,
        zoek: invoer.zoek,
      }).berichten;
    },

    async bewaarBlogBericht(lade, invoer) {
      const k = eigenaarSleutel(lade);
      const chk = valideerEnNormaliseerBlogBericht(invoer);
      if (!chk.ok) throw new SiteBouwerFout('BLOG_BERICHT_ONGELDIG', 400, chk.fouten);
      const g = chk.genormaliseerd;
      const nu = new Date().toISOString();

      if (invoer.berichtId) {
        const cur = blogBerichten.get(invoer.berichtId);
        if (!cur || cur.eigenaar !== k || cur.data.siteId !== invoer.siteId) {
          throw new SiteBouwerFout('BLOG_BERICHT_NIET_GEVONDEN', 404);
        }
        if (invoer.verwachteVersie !== undefined && cur.data.versie !== invoer.verwachteVersie) {
          throw new SiteBouwerFout('SITEBOUWER_VEROUDERD', 409, cur.data);
        }
        if ([...blogBerichten.values()].some((b) => b.data.id !== cur.data.id && b.data.siteId === invoer.siteId && b.data.slug === g.slug)) {
          throw new SiteBouwerFout('BLOG_SLUG_BESTAAT', 409);
        }
        const gepubliceerdOp = g.status === 'gepubliceerd' ? (cur.data.gepubliceerdOp || nu) : cur.data.gepubliceerdOp;
        cur.data = {
          ...cur.data,
          ...g,
          gepubliceerdOp,
          versie: cur.data.versie + 1,
          bijgewerktOp: nu,
        };
        return kloon(cur.data);
      }

      if ([...blogBerichten.values()].some((b) => b.data.siteId === invoer.siteId && b.data.slug === g.slug)) {
        throw new SiteBouwerFout('BLOG_SLUG_BESTAAT', 409);
      }
      const nieuw: BlogBericht = {
        id: randomUUID(),
        siteId: invoer.siteId,
        slug: g.slug,
        titel: g.titel,
        samenvatting: g.samenvatting,
        inhoudHtml: g.inhoudHtml,
        omslagMediaUrl: g.omslagMediaUrl,
        auteurNaam: g.auteurNaam,
        categorie: g.categorie,
        tags: g.tags,
        leestijdMin: g.leestijdMin,
        weergaven: 0,
        likes: 0,
        status: g.status,
        gepubliceerdOp: g.status === 'gepubliceerd' ? nu : null,
        versie: 1,
        aangemaaktOp: nu,
        bijgewerktOp: nu,
      };
      blogBerichten.set(nieuw.id, { eigenaar: k, userId: lade.userId, ruimte: lade.ruimte, data: nieuw });
      return kloon(nieuw);
    },

    async verwijderBlogBericht(lade, siteId, berichtId) {
      const k = eigenaarSleutel(lade);
      const rec = blogBerichten.get(berichtId);
      if (!rec || rec.eigenaar !== k || rec.data.siteId !== siteId) return false;
      blogBerichten.delete(berichtId);
      for (const [rid, rRec] of blogReacties.entries()) {
        if (rRec.data.berichtId === berichtId) blogReacties.delete(rid);
      }
      return true;
    },

    async lijstBlogReacties(lade, invoer) {
      const k = eigenaarSleutel(lade);
      return [...blogReacties.values()]
        .filter(
          (r) =>
            r.eigenaar === k
            && r.data.siteId === invoer.siteId
            && (!invoer.berichtId || r.data.berichtId === invoer.berichtId)
            && (!invoer.status || invoer.status === 'alle' || r.data.status === invoer.status),
        )
        .map((r) => kloon(r.data))
        .sort((a, b) => b.aangemaaktOp.localeCompare(a.aangemaaktOp));
    },

    async voegBlogReactieToe(invoer) {
      let doelSiteId = invoer.siteId;
      if (invoer.siteSlug && opties.vindSiteOpSlug) {
        const site = await opties.vindSiteOpSlug(invoer.siteSlug);
        if (!site || site.status !== 'gepubliceerd') {
          return { ok: false, error: 'SITE_NIET_GEVONDEN', status: 404 };
        }
        if (doelSiteId && site.id !== doelSiteId) {
          return { ok: false, error: 'BLOG_BERICHT_NIET_GEVONDEN', status: 404 };
        }
        doelSiteId = site.id;
      }

      const postRec = [...blogBerichten.values()].find((r) => {
        if (invoer.berichtId && r.data.id !== invoer.berichtId) return false;
        if (invoer.berichtSlug && r.data.slug !== invoer.berichtSlug) return false;
        if (doelSiteId && r.data.siteId !== doelSiteId) return false;
        return Boolean(invoer.berichtId || invoer.berichtSlug);
      });
      if (!postRec || postRec.data.status !== 'gepubliceerd') {
        return { ok: false, error: 'BLOG_BERICHT_NIET_GEVONDEN', status: 404 };
      }

      const val = valideerBlogReactieInvoer(invoer);
      if (val.isSpam) {
        return { ok: false, error: 'HONEYPOT_GETRIGGERD', status: 400, details: val.fouten };
      }
      if (!val.ok) {
        return { ok: false, error: 'REACTIE_ONGELDIG', status: 400, details: val.fouten };
      }

      const reactie: BlogReactie = {
        id: randomUUID(),
        siteId: postRec.data.siteId,
        berichtId: postRec.data.id,
        auteurNaam: val.genormaliseerd.auteurNaam,
        auteurEmail: val.genormaliseerd.auteurEmail,
        inhoud: val.genormaliseerd.inhoud,
        status: invoer.directGoedgekeurd ? 'goedgekeurd' : 'in_afwachting',
        aangemaaktOp: new Date().toISOString(),
      };
      blogReacties.set(reactie.id, {
        eigenaar: postRec.eigenaar,
        userId: postRec.userId,
        ruimte: postRec.ruimte,
        data: reactie,
      });
      return {
        ok: true,
        reactie: { ...kloon(reactie), auteurEmail: '' },
        bericht: kloon(postRec.data),
        ownerUserId: postRec.userId,
        ruimte: postRec.ruimte,
      };
    },

    async modereerBlogReactie(lade, invoer) {
      const k = eigenaarSleutel(lade);
      const rec = blogReacties.get(invoer.reactieId);
      if (!rec || rec.eigenaar !== k || rec.data.siteId !== invoer.siteId) return null;
      rec.data = { ...rec.data, status: invoer.status };
      return kloon(rec.data);
    },

    async verhoogBlogTeller(invoer) {
      let doelSiteId = invoer.siteId;
      if (invoer.siteSlug && opties.vindSiteOpSlug) {
        const site = await opties.vindSiteOpSlug(invoer.siteSlug);
        if (!site || site.status !== 'gepubliceerd') {
          return { ok: false, error: 'SITE_NIET_GEVONDEN', status: 404 };
        }
        doelSiteId = site.id;
      }
      const postRec = [...blogBerichten.values()].find((r) => {
        if (invoer.berichtId && r.data.id !== invoer.berichtId) return false;
        if (invoer.berichtSlug && r.data.slug !== invoer.berichtSlug) return false;
        if (doelSiteId && r.data.siteId !== doelSiteId) return false;
        return Boolean(invoer.berichtId || invoer.berichtSlug);
      });
      if (!postRec || postRec.data.status !== 'gepubliceerd') {
        return { ok: false, error: 'BLOG_BERICHT_NIET_GEVONDEN', status: 404 };
      }
      postRec.data = {
        ...postRec.data,
        weergaven: invoer.soort === 'weergave' ? postRec.data.weergaven + 1 : postRec.data.weergaven,
        likes: invoer.soort === 'like' ? postRec.data.likes + 1 : postRec.data.likes,
      };
      return {
        ok: true,
        weergaven: postRec.data.weergaven,
        likes: postRec.data.likes,
        bericht: kloon(postRec.data),
      };
    },

    async haalPubliekeBlogGegevens(invoer) {
      let doelSiteId = invoer.siteId || '';
      if (invoer.siteSlug && opties.vindSiteOpSlug) {
        const site = await opties.vindSiteOpSlug(invoer.siteSlug);
        if (!site || site.status !== 'gepubliceerd') return null;
        doelSiteId = site.id;
      }
      if (!doelSiteId) {
        const eerste = [...blogBerichten.values()].find((b) => b.data.status === 'gepubliceerd');
        if (!eerste) return null;
        doelSiteId = eerste.data.siteId;
      }
      const { berichten } = filterBlogBerichten(
        [...blogBerichten.values()].filter((b) => b.data.siteId === doelSiteId).map((b) => kloon(b.data)),
        {
          alleenGepubliceerd: true,
          categorie: invoer.categorie,
          tag: invoer.tag,
          zoek: invoer.zoek,
        },
      );
      const reactiesPerBericht: Record<string, BlogReactie[]> = {};
      for (const b of berichten) {
        reactiesPerBericht[b.id] = [...blogReacties.values()]
          .filter((r) => r.data.berichtId === b.id && r.data.status === 'goedgekeurd')
          .map((r) => ({ ...kloon(r.data), auteurEmail: '' }))
          .sort((a, z) => a.aangemaaktOp.localeCompare(z.aangemaaktOp));
      }
      return { siteId: doelSiteId, berichten, reactiesPerBericht };
    },
  };
}

// ---------------------------------------------------------------------------
// PostgreSQL-реалізація під FORCE RLS за (user_id, ruimte)
// ---------------------------------------------------------------------------
type Q = (sql: string, params?: unknown[]) => Promise<{ rows: any[]; rowCount: number | null }>; // eslint-disable-line @typescript-eslint/no-explicit-any

const metLade = <T>(lade: Lade, fn: (q: Q) => Promise<T>): Promise<T> =>
  alsGebruiker(lade.userId, async (q) => {
    await q(`SELECT set_config('app.ruimte', $1, true)`, [lade.ruimte]);
    return fn(q);
  });

const mapCollectieRow = (r: Record<string, unknown>): CmsCollectie => ({
  id: String(r.id),
  siteId: String(r.site_id),
  sleutel: String(r.sleutel),
  naam: String(r.naam),
  omschrijving: String(r.omschrijving || ''),
  verticalId: r.vertical_id ? (String(r.vertical_id) as CmsVerticalId) : null,
  dynamischeRoute: String(r.dynamische_route || ''),
  velden: (Array.isArray(r.velden_json) ? r.velden_json : []) as CmsVeld[],
  rechten: { ...STANDAARD_CMS_RECHTEN, ...(r.rechten_json && typeof r.rechten_json === 'object' ? (r.rechten_json as Partial<CmsRechten>) : {}) },
  versie: Number(r.versie || 1),
  aangemaaktOp: r.aangemaakt_op ? new Date(String(r.aangemaakt_op)).toISOString() : undefined,
  bijgewerktOp: r.bijgewerkt_op ? new Date(String(r.bijgewerkt_op)).toISOString() : undefined,
});

const mapItemRow = (r: Record<string, unknown>): CmsItem => ({
  id: String(r.id),
  collectieId: String(r.collectie_id),
  siteId: String(r.site_id),
  slug: String(r.slug || ''),
  status: r.status === 'gepubliceerd' ? 'gepubliceerd' : 'concept',
  waarden: (r.waarden_json && typeof r.waarden_json === 'object' ? r.waarden_json : {}) as Record<string, unknown>,
  gepubliceerdeWaarden: r.gepubliceerde_waarden_json && typeof r.gepubliceerde_waarden_json === 'object'
    ? (r.gepubliceerde_waarden_json as Record<string, unknown>)
    : null,
  volgorde: Number(r.volgorde || 0),
  versie: Number(r.versie || 1),
  aangemaaktOp: r.aangemaakt_op ? new Date(String(r.aangemaakt_op)).toISOString() : undefined,
  bijgewerktOp: r.bijgewerkt_op ? new Date(String(r.bijgewerkt_op)).toISOString() : undefined,
  gepubliceerdOp: r.gepubliceerd_op ? new Date(String(r.gepubliceerd_op)).toISOString() : null,
});

const mapFormulierRow = (r: Record<string, unknown>): SiteFormulierSchema => ({
  id: String(r.id),
  siteId: String(r.site_id),
  sleutel: String(r.sleutel),
  titel: String(r.titel),
  omschrijving: String(r.omschrijving || ''),
  schemaVersie: 4,
  velden: (Array.isArray(r.velden_json) ? r.velden_json : []) as FormulierVeldV4[],
  stappen: (Array.isArray(r.stappen_json) ? r.stappen_json : []) as FormulierStapV4[],
  voorwaardelijkeRegels: (Array.isArray(r.voorwaardelijke_regels_json) ? r.voorwaardelijke_regels_json : []) as FormulierVoorwaardelijkeRegel[],
  voorbeeldModus: r.voorbeeld_modus === true,
  instellingen: {
    knopTekst: 'Надіслати',
    succesBericht: 'Дякуємо! Заявку отримано.',
    honeypotVeld: '__hp_website',
    crmSync: true,
    ...(r.instellingen_json && typeof r.instellingen_json === 'object' ? (r.instellingen_json as Partial<FormulierInstellingenV4>) : {}),
  },
  actief: r.actief !== false,
  versie: Number(r.versie || 1),
  aangemaaktOp: r.aangemaakt_op ? new Date(String(r.aangemaakt_op)).toISOString() : undefined,
  bijgewerktOp: r.bijgewerkt_op ? new Date(String(r.bijgewerkt_op)).toISOString() : undefined,
});

const mapBlogBerichtRow = (r: Record<string, unknown>): BlogBericht => ({
  id: String(r.id),
  siteId: String(r.site_id),
  slug: String(r.slug || ''),
  titel: String(r.titel || ''),
  samenvatting: String(r.samenvatting || ''),
  inhoudHtml: String(r.inhoud_html || ''),
  omslagMediaUrl: String(r.omslag_media_url || ''),
  auteurNaam: String(r.auteur_naam || ''),
  categorie: String(r.categorie || ''),
  tags: Array.isArray(r.tags_json) ? r.tags_json.map(String) : [],
  leestijdMin: Number(r.leestijd_min ?? 1),
  weergaven: Number(r.weergaven ?? 0),
  likes: Number(r.likes ?? 0),
  status: r.status === 'gepubliceerd' ? 'gepubliceerd' : 'concept',
  gepubliceerdOp: r.gepubliceerd_op ? new Date(String(r.gepubliceerd_op)).toISOString() : null,
  versie: Number(r.versie || 1),
  aangemaaktOp: new Date(String(r.aangemaakt_op)).toISOString(),
  bijgewerktOp: new Date(String(r.bijgewerkt_op)).toISOString(),
});

const mapBlogReactieRow = (r: Record<string, unknown>, verbergEmail = false): BlogReactie => ({
  id: String(r.id),
  siteId: String(r.site_id),
  berichtId: String(r.bericht_id),
  auteurNaam: String(r.auteur_naam || ''),
  auteurEmail: verbergEmail ? '' : String(r.auteur_email || ''),
  inhoud: String(r.inhoud || ''),
  status: (['in_afwachting', 'goedgekeurd', 'spam'].includes(String(r.status)) ? String(r.status) : 'in_afwachting') as BlogReactieStatus,
  aangemaaktOp: new Date(String(r.aangemaakt_op)).toISOString(),
});

const mapInzendingRow = (r: Record<string, unknown>): FormulierInzending => {
  const klantId = typeof r.klant_id === 'string' ? r.klant_id.trim() : '';
  const meldingEventId = typeof r.melding_event_id === 'string' ? r.melding_event_id.trim() : '';
  return {
    id: String(r.id),
    formulierId: String(r.formulier_id),
    siteId: String(r.site_id),
    status: (['nieuw', 'gelezen', 'afgehandeld', 'spam'].includes(String(r.status)) ? String(r.status) : 'nieuw') as FormulierInzending['status'],
    waarden: (r.waarden_json && typeof r.waarden_json === 'object' ? r.waarden_json : {}) as Record<string, unknown>,
    contact: (r.contact_json && typeof r.contact_json === 'object' ? r.contact_json : {}) as FormulierInzending['contact'],
    bronPad: String(r.bron_pad || '/'),
    klantId,
    klantHref: klantId ? klantHrefVoor(klantId) : '',
    meldingEventId,
    meldingHref: meldingHrefVoor(meldingEventId),
    aangemaaktOp: new Date(String(r.aangemaakt_op)).toISOString(),
    bijgewerktOp: r.bijgewerkt_op ? new Date(String(r.bijgewerkt_op)).toISOString() : undefined,
  };
};

export const pgSiteBouwerCmsOpslag: SiteBouwerCmsOpslag = {
  async lijstCollecties(lade, siteId) {
    if (!isUuid(siteId)) return [];
    return metLade(lade, async (q) => {
      const { rows } = await q(
        `SELECT * FROM app.sitebouwer_cms_collecties WHERE site_id = $1 AND user_id = $2 AND ruimte = $3 ORDER BY aangemaakt_op`,
        [siteId, lade.userId, lade.ruimte],
      );
      return rows.map(mapCollectieRow);
    });
  },

  async laadCollectie(lade, siteId, collectieId) {
    if (!isUuid(siteId) || !isUuid(collectieId)) return null;
    return metLade(lade, async (q) => {
      const row = (await q(
        `SELECT * FROM app.sitebouwer_cms_collecties WHERE id = $1 AND site_id = $2 AND user_id = $3 AND ruimte = $4`,
        [collectieId, siteId, lade.userId, lade.ruimte],
      )).rows[0];
      return row ? mapCollectieRow(row) : null;
    });
  },

  async maakCollectie(lade, invoer) {
    if (!isUuid(invoer.siteId)) throw new SiteBouwerFout('SITE_NIET_GEVONDEN', 404);
    const sleutel = normaliseerCmsSleutel(invoer.sleutel || invoer.naam);
    const rechten: CmsRechten = { ...STANDAARD_CMS_RECHTEN, ...(invoer.rechten || {}) };
    const dynamischeRoute = normaliseerDynamischeRoute(invoer.dynamischeRoute);
    const chk = valideerCmsCollectie({ sleutel, naam: invoer.naam, dynamischeRoute: invoer.dynamischeRoute, velden: invoer.velden, rechten });
    if (!chk.ok) throw new SiteBouwerFout('COLLECTIE_ONGELDIG', 400, chk.fouten);

    try {
      return await metLade(lade, async (q) => {
        const row = (await q(
          `INSERT INTO app.sitebouwer_cms_collecties (site_id, user_id, ruimte, sleutel, naam, omschrijving, vertical_id, dynamische_route, velden_json, rechten_json)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10::jsonb)
           RETURNING *`,
          [
            invoer.siteId,
            lade.userId,
            lade.ruimte,
            sleutel,
            invoer.naam.trim(),
            String(invoer.omschrijving || '').trim(),
            invoer.verticalId ?? null,
            dynamischeRoute,
            jsonbTekst(invoer.velden),
            jsonbTekst(rechten),
          ],
        )).rows[0];
        return mapCollectieRow(row);
      });
    } catch (err) {
      pgFout(err, 'COLLECTIE_BESTAAT');
    }
  },

  async bewaarCollectie(lade, invoer) {
    if (!isUuid(invoer.siteId) || !isUuid(invoer.collectieId)) {
      throw new SiteBouwerFout('COLLECTIE_NIET_GEVONDEN', 404);
    }
    return metLade(lade, async (q) => {
      const cur = (await q(
        `SELECT * FROM app.sitebouwer_cms_collecties WHERE id = $1 AND site_id = $2 AND user_id = $3 AND ruimte = $4 FOR UPDATE`,
        [invoer.collectieId, invoer.siteId, lade.userId, lade.ruimte],
      )).rows[0];
      if (!cur) throw new SiteBouwerFout('COLLECTIE_NIET_GEVONDEN', 404);
      if (Number(cur.versie) !== invoer.verwachteVersie) {
        throw new SiteBouwerFout('SITEBOUWER_VEROUDERD', 409, mapCollectieRow(cur));
      }
      const nextNaam = invoer.naam !== undefined ? invoer.naam.trim() || String(cur.naam) : String(cur.naam);
      const nextOmschr = invoer.omschrijving !== undefined ? invoer.omschrijving.trim() : String(cur.omschrijving || '');
      const nextRoute = invoer.dynamischeRoute !== undefined
        ? normaliseerDynamischeRoute(invoer.dynamischeRoute)
        : String(cur.dynamische_route || '');
      const nextVelden = invoer.velden ?? (cur.velden_json as CmsVeld[]);
      const nextRechten = invoer.rechten ? { ...(cur.rechten_json as CmsRechten), ...invoer.rechten } : (cur.rechten_json as CmsRechten);
      const chk = valideerCmsCollectie({
        sleutel: String(cur.sleutel),
        naam: nextNaam,
        dynamischeRoute: invoer.dynamischeRoute !== undefined ? invoer.dynamischeRoute : nextRoute,
        velden: nextVelden,
        rechten: nextRechten,
      });
      if (!chk.ok) throw new SiteBouwerFout('COLLECTIE_ONGELDIG', 400, chk.fouten);

      const upd = (await q(
        `UPDATE app.sitebouwer_cms_collecties
         SET naam = $5, omschrijving = $6, dynamische_route = $7, velden_json = $8::jsonb, rechten_json = $9::jsonb, versie = versie + 1, bijgewerkt_op = now()
         WHERE id = $1 AND site_id = $2 AND user_id = $3 AND ruimte = $4
         RETURNING *`,
        [invoer.collectieId, invoer.siteId, lade.userId, lade.ruimte, nextNaam, nextOmschr, nextRoute, jsonbTekst(nextVelden), jsonbTekst(nextRechten)],
      )).rows[0];
      return mapCollectieRow(upd);
    });
  },

  async verwijderCollectie(lade, siteId, collectieId) {
    if (!isUuid(siteId) || !isUuid(collectieId)) return false;
    return metLade(lade, async (q) => {
      const r = await q(
        `DELETE FROM app.sitebouwer_cms_collecties WHERE id = $1 AND site_id = $2 AND user_id = $3 AND ruimte = $4`,
        [collectieId, siteId, lade.userId, lade.ruimte],
      );
      return (r.rowCount ?? 0) > 0;
    });
  },

  async zaaiVerticalCollectie(lade, invoer) {
    if (!isUuid(invoer.siteId)) throw new SiteBouwerFout('SITE_NIET_GEVONDEN', 404);
    const { collectie, items: demoItems } = bouwVerticalCollectieEnItems(invoer.verticalId, invoer.siteId, invoer.taal ?? 'uk');
    try {
      return await metLade(lade, async (q) => {
        const bestaand = (await q(
          `SELECT * FROM app.sitebouwer_cms_collecties WHERE site_id = $1 AND user_id = $2 AND ruimte = $3 AND sleutel = $4`,
          [invoer.siteId, lade.userId, lade.ruimte, collectie.sleutel],
        )).rows[0];
        if (bestaand) {
          if (!invoer.overschrijf) throw new SiteBouwerFout('COLLECTIE_BESTAAT', 409, mapCollectieRow(bestaand));
          await q(`DELETE FROM app.sitebouwer_cms_collecties WHERE id = $1 AND user_id = $2 AND ruimte = $3`, [bestaand.id, lade.userId, lade.ruimte]);
        }
        const colRow = (await q(
          `INSERT INTO app.sitebouwer_cms_collecties (site_id, user_id, ruimte, sleutel, naam, omschrijving, vertical_id, velden_json, rechten_json)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb)
           RETURNING *`,
          [
            invoer.siteId,
            lade.userId,
            lade.ruimte,
            collectie.sleutel,
            collectie.naam,
            collectie.omschrijving,
            collectie.verticalId ?? null,
            jsonbTekst(collectie.velden),
            jsonbTekst(collectie.rechten),
          ],
        )).rows[0];
        const opgeslagenCol = mapCollectieRow(colRow);
        const opgeslagenItems: CmsItem[] = [];
        for (const it of demoItems) {
          const itRow = (await q(
            `INSERT INTO app.sitebouwer_cms_items (collectie_id, site_id, user_id, ruimte, slug, status, waarden_json, gepubliceerde_waarden_json, volgorde, gepubliceerd_op)
             VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9, $10)
             RETURNING *`,
            [
              opgeslagenCol.id,
              invoer.siteId,
              lade.userId,
              lade.ruimte,
              it.slug,
              it.status,
              jsonbTekst(it.waarden),
              it.gepubliceerdeWaarden ? jsonbTekst(it.gepubliceerdeWaarden) : null,
              it.volgorde,
              it.status === 'gepubliceerd' ? new Date().toISOString() : null,
            ],
          )).rows[0];
          opgeslagenItems.push(mapItemRow(itRow));
        }
        return { collectie: opgeslagenCol, items: opgeslagenItems };
      });
    } catch (err) {
      if (err instanceof SiteBouwerFout) throw err;
      pgFout(err, 'COLLECTIE_BESTAAT');
    }
  },

  async lijstItems(lade, invoer) {
    if (!isUuid(invoer.siteId) || !isUuid(invoer.collectieId)) {
      throw new SiteBouwerFout('COLLECTIE_NIET_GEVONDEN', 404);
    }
    return metLade(lade, async (q) => {
      const colOk = (await q(
        `SELECT 1 FROM app.sitebouwer_cms_collecties WHERE id = $1 AND site_id = $2 AND user_id = $3 AND ruimte = $4`,
        [invoer.collectieId, invoer.siteId, lade.userId, lade.ruimte],
      )).rows[0];
      if (!colOk) throw new SiteBouwerFout('COLLECTIE_NIET_GEVONDEN', 404);
      const { rows } = await q(
        `SELECT * FROM app.sitebouwer_cms_items WHERE collectie_id = $1 AND site_id = $2 AND user_id = $3 AND ruimte = $4 ORDER BY volgorde, aangemaakt_op DESC`,
        [invoer.collectieId, invoer.siteId, lade.userId, lade.ruimte],
      );
      const alle = rows.map(mapItemRow);
      const gefilterdStatus = invoer.status === 'concept'
        ? alle.filter((i) => i.status === 'concept')
        : invoer.status === 'gepubliceerd'
          ? alle.filter((i) => i.status === 'gepubliceerd')
          : alle;
      return filterEnSorteerCmsItems(gefilterdStatus, {
        filter: invoer.filter,
        zoek: invoer.zoek,
        sorteer: invoer.sorteer,
        pagina: invoer.pagina,
        limiet: invoer.limiet,
      });
    });
  },

  async maakItem(lade, invoer) {
    if (!isUuid(invoer.siteId) || !isUuid(invoer.collectieId)) {
      throw new SiteBouwerFout('COLLECTIE_NIET_GEVONDEN', 404);
    }
    return metLade(lade, async (q) => {
      const colRow = (await q(
        `SELECT * FROM app.sitebouwer_cms_collecties WHERE id = $1 AND site_id = $2 AND user_id = $3 AND ruimte = $4`,
        [invoer.collectieId, invoer.siteId, lade.userId, lade.ruimte],
      )).rows[0];
      if (!colRow) throw new SiteBouwerFout('COLLECTIE_NIET_GEVONDEN', 404);
      const col = mapCollectieRow(colRow);
      const bestaande = (await q(
        `SELECT * FROM app.sitebouwer_cms_items WHERE collectie_id = $1 AND site_id = $2 AND user_id = $3 AND ruimte = $4`,
        [invoer.collectieId, invoer.siteId, lade.userId, lade.ruimte],
      )).rows.map(mapItemRow);
      const val = valideerCmsItem(col, invoer.waarden, { bestaandeItems: bestaande });
      if (!val.ok) throw new SiteBouwerFout('ITEM_ONGELDIG', 400, val.fouten);

      const status: CmsItemStatus = invoer.status === 'gepubliceerd' ? 'gepubliceerd' : 'concept';
      const eersteTekst = String(Object.values(val.genormaliseerd).find((x) => typeof x === 'string' && x.trim()) || 'item');
      const slug = invoer.slug ? normaliseerSlug(invoer.slug) : normaliseerSlug(eersteTekst);
      const row = (await q(
        `INSERT INTO app.sitebouwer_cms_items (collectie_id, site_id, user_id, ruimte, slug, status, waarden_json, gepubliceerde_waarden_json, volgorde, gepubliceerd_op)
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9, $10)
         RETURNING *`,
        [
          invoer.collectieId,
          invoer.siteId,
          lade.userId,
          lade.ruimte,
          slug,
          status,
          jsonbTekst(val.genormaliseerd),
          status === 'gepubliceerd' ? jsonbTekst(val.genormaliseerd) : null,
          invoer.volgorde ?? bestaande.length + 1,
          status === 'gepubliceerd' ? new Date().toISOString() : null,
        ],
      )).rows[0];
      return mapItemRow(row);
    });
  },

  async bewaarItem(lade, invoer) {
    if (!isUuid(invoer.siteId) || !isUuid(invoer.collectieId)) {
      throw new SiteBouwerFout('COLLECTIE_NIET_GEVONDEN', 404);
    }
    if (!isUuid(invoer.itemId)) throw new SiteBouwerFout('ITEM_NIET_GEVONDEN', 404);
    return metLade(lade, async (q) => {
      const colRow = (await q(
        `SELECT * FROM app.sitebouwer_cms_collecties WHERE id = $1 AND site_id = $2 AND user_id = $3 AND ruimte = $4`,
        [invoer.collectieId, invoer.siteId, lade.userId, lade.ruimte],
      )).rows[0];
      if (!colRow) throw new SiteBouwerFout('COLLECTIE_NIET_GEVONDEN', 404);
      const col = mapCollectieRow(colRow);
      const cur = (await q(
        `SELECT * FROM app.sitebouwer_cms_items WHERE id = $1 AND collectie_id = $2 AND site_id = $3 AND user_id = $4 AND ruimte = $5 FOR UPDATE`,
        [invoer.itemId, invoer.collectieId, invoer.siteId, lade.userId, lade.ruimte],
      )).rows[0];
      if (!cur) throw new SiteBouwerFout('ITEM_NIET_GEVONDEN', 404);
      if (Number(cur.versie) !== invoer.verwachteVersie) {
        throw new SiteBouwerFout('SITEBOUWER_VEROUDERD', 409, mapItemRow(cur));
      }
      const bestaande = (await q(
        `SELECT * FROM app.sitebouwer_cms_items WHERE collectie_id = $1 AND site_id = $2 AND user_id = $3 AND ruimte = $4`,
        [invoer.collectieId, invoer.siteId, lade.userId, lade.ruimte],
      )).rows.map(mapItemRow);
      const val = valideerCmsItem(col, invoer.waarden, { bestaandeItems: bestaande, negeerItemId: invoer.itemId });
      if (!val.ok) throw new SiteBouwerFout('ITEM_ONGELDIG', 400, val.fouten);

      const nextSlug = invoer.slug ? normaliseerSlug(invoer.slug) : String(cur.slug);
      const nextVolgorde = invoer.volgorde ?? Number(cur.volgorde || 0);
      const upd = (await q(
        `UPDATE app.sitebouwer_cms_items
         SET slug = $6, waarden_json = $7::jsonb, volgorde = $8, versie = versie + 1, bijgewerkt_op = now()
         WHERE id = $1 AND collectie_id = $2 AND site_id = $3 AND user_id = $4 AND ruimte = $5
         RETURNING *`,
        [invoer.itemId, invoer.collectieId, invoer.siteId, lade.userId, lade.ruimte, nextSlug, jsonbTekst(val.genormaliseerd), nextVolgorde],
      )).rows[0];
      return mapItemRow(upd);
    });
  },

  async publiceerCmsItems(lade, invoer) {
    if (!isUuid(invoer.siteId) || !isUuid(invoer.collectieId)) {
      throw new SiteBouwerFout('COLLECTIE_NIET_GEVONDEN', 404);
    }
    return metLade(lade, async (q) => {
      const colOk = (await q(
        `SELECT 1 FROM app.sitebouwer_cms_collecties WHERE id = $1 AND site_id = $2 AND user_id = $3 AND ruimte = $4`,
        [invoer.collectieId, invoer.siteId, lade.userId, lade.ruimte],
      )).rows[0];
      if (!colOk) throw new SiteBouwerFout('COLLECTIE_NIET_GEVONDEN', 404);
      const depub = invoer.actie === 'depubliceer';
      const hasIds = Boolean(invoer.itemIds?.length);
      const geldigeIds = hasIds ? invoer.itemIds!.filter(isUuid) : [];
      if (hasIds && geldigeIds.length === 0) {
        return { bijgewerkt: 0, items: [] };
      }
      const sql = depub
        ? `UPDATE app.sitebouwer_cms_items
           SET status = 'concept', gepubliceerde_waarden_json = NULL, gepubliceerd_op = NULL, versie = versie + 1, bijgewerkt_op = now()
           WHERE collectie_id = $1 AND site_id = $2 AND user_id = $3 AND ruimte = $4
           ${hasIds ? 'AND id = ANY($5::uuid[])' : ''}
           RETURNING *`
        : `UPDATE app.sitebouwer_cms_items
           SET status = 'gepubliceerd', gepubliceerde_waarden_json = waarden_json, gepubliceerd_op = now(), versie = versie + 1, bijgewerkt_op = now()
           WHERE collectie_id = $1 AND site_id = $2 AND user_id = $3 AND ruimte = $4
           ${hasIds ? 'AND id = ANY($5::uuid[])' : ''}
           RETURNING *`;
      const params: unknown[] = hasIds
        ? [invoer.collectieId, invoer.siteId, lade.userId, lade.ruimte, geldigeIds]
        : [invoer.collectieId, invoer.siteId, lade.userId, lade.ruimte];
      const { rows } = await q(sql, params);
      return { bijgewerkt: rows.length, items: rows.map(mapItemRow) };
    });
  },

  async verwijderItem(lade, siteId, collectieId, itemId) {
    if (!isUuid(siteId) || !isUuid(collectieId) || !isUuid(itemId)) return false;
    return metLade(lade, async (q) => {
      const r = await q(
        `DELETE FROM app.sitebouwer_cms_items WHERE id = $1 AND collectie_id = $2 AND site_id = $3 AND user_id = $4 AND ruimte = $5`,
        [itemId, collectieId, siteId, lade.userId, lade.ruimte],
      );
      return (r.rowCount ?? 0) > 0;
    });
  },

  async importeerItemsBulk(lade, invoer) {
    const col = await this.laadCollectie(lade, invoer.siteId, invoer.collectieId);
    if (!col) throw new SiteBouwerFout('COLLECTIE_NIET_GEVONDEN', 404);
    const geparseerd = invoer.formaat === 'csv'
      ? parseerCmsCsv(invoer.inhoud, col)
      : parseerCmsJson(invoer.inhoud, col);
    const gemaakte: CmsItem[] = [];
    for (const rij of geparseerd.rijen) {
      try {
        const it = await this.maakItem(lade, {
          siteId: invoer.siteId,
          collectieId: invoer.collectieId,
          slug: rij.slug,
          status: invoer.standaardStatus ?? rij.status ?? 'concept',
          waarden: rij.waarden,
        });
        gemaakte.push(it);
      } catch (err) {
        geparseerd.fouten.push(err instanceof Error ? err.message : String(err));
      }
    }
    return { aangemaakt: gemaakte.length, fouten: geparseerd.fouten, items: gemaakte };
  },

  async lijstFormulieren(lade, siteId) {
    if (!isUuid(siteId)) return [];
    return metLade(lade, async (q) => {
      const { rows } = await q(
        `SELECT * FROM app.sitebouwer_formulieren WHERE site_id = $1 AND user_id = $2 AND ruimte = $3 ORDER BY aangemaakt_op DESC`,
        [siteId, lade.userId, lade.ruimte],
      );
      return rows.map(mapFormulierRow);
    });
  },

  async laadFormulier(lade, siteId, formulierId) {
    if (!isUuid(siteId) || !isUuid(formulierId)) return null;
    return metLade(lade, async (q) => {
      const row = (await q(
        `SELECT * FROM app.sitebouwer_formulieren WHERE id = $1 AND site_id = $2 AND user_id = $3 AND ruimte = $4`,
        [formulierId, siteId, lade.userId, lade.ruimte],
      )).rows[0];
      return row ? mapFormulierRow(row) : null;
    });
  },

  async maakFormulier(lade, invoer) {
    if (!isUuid(invoer.siteId)) throw new SiteBouwerFout('SITE_NIET_GEVONDEN', 404);
    const sleutel = normaliseerCmsSleutel(invoer.sleutel || invoer.titel, 'formulier');
    const instellingen: FormulierInstellingenV4 = {
      knopTekst: invoer.instellingen?.knopTekst || 'Надіслати',
      succesBericht: invoer.instellingen?.succesBericht || 'Дякуємо! Заявку отримано.',
      doorstuurUrl: invoer.instellingen?.doorstuurUrl,
      honeypotVeld: invoer.instellingen?.honeypotVeld || '__hp_website',
      crmSync: invoer.instellingen?.crmSync !== false,
    };
    const chk = valideerFormulierSchema({
      sleutel,
      titel: invoer.titel,
      velden: invoer.velden,
      stappen: invoer.stappen || [],
      voorwaardelijkeRegels: invoer.voorwaardelijkeRegels || [],
      instellingen,
    });
    if (!chk.ok) throw new SiteBouwerFout('FORMULIER_ONGELDIG', 400, chk.fouten);

    try {
      return await metLade(lade, async (q) => {
        const row = (await q(
          `INSERT INTO app.sitebouwer_formulieren (site_id, user_id, ruimte, sleutel, titel, omschrijving, velden_json, stappen_json, voorwaardelijke_regels_json, voorbeeld_modus, instellingen_json, actief)
           VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9::jsonb, $10, $11::jsonb, $12)
           RETURNING *`,
          [
            invoer.siteId,
            lade.userId,
            lade.ruimte,
            sleutel,
            invoer.titel.trim(),
            String(invoer.omschrijving || '').trim(),
            jsonbTekst(invoer.velden),
            jsonbTekst(invoer.stappen || []),
            jsonbTekst(invoer.voorwaardelijkeRegels || []),
            invoer.voorbeeldModus === true,
            jsonbTekst(instellingen),
            invoer.actief !== false,
          ],
        )).rows[0];
        return mapFormulierRow(row);
      });
    } catch (err) {
      pgFout(err, 'FORMULIER_BESTAAT');
    }
  },

  async bewaarFormulier(lade, invoer) {
    if (!isUuid(invoer.siteId) || !isUuid(invoer.formulierId)) {
      throw new SiteBouwerFout('FORMULIER_NIET_GEVONDEN', 404);
    }
    return metLade(lade, async (q) => {
      const cur = (await q(
        `SELECT * FROM app.sitebouwer_formulieren WHERE id = $1 AND site_id = $2 AND user_id = $3 AND ruimte = $4 FOR UPDATE`,
        [invoer.formulierId, invoer.siteId, lade.userId, lade.ruimte],
      )).rows[0];
      if (!cur) throw new SiteBouwerFout('FORMULIER_NIET_GEVONDEN', 404);
      if (Number(cur.versie) !== invoer.verwachteVersie) {
        throw new SiteBouwerFout('SITEBOUWER_VEROUDERD', 409, mapFormulierRow(cur));
      }
      const curMapped = mapFormulierRow(cur);
      const nextTitel = invoer.titel !== undefined ? invoer.titel.trim() || curMapped.titel : curMapped.titel;
      const nextOmschr = invoer.omschrijving !== undefined ? invoer.omschrijving.trim() : curMapped.omschrijving;
      const nextVelden = invoer.velden ?? curMapped.velden;
      const nextStappen = invoer.stappen ?? curMapped.stappen;
      const nextRegels = invoer.voorwaardelijkeRegels ?? (curMapped.voorwaardelijkeRegels || []);
      const nextVoorbeeld = invoer.voorbeeldModus !== undefined ? invoer.voorbeeldModus : Boolean(curMapped.voorbeeldModus);
      const nextInst = invoer.instellingen ? { ...curMapped.instellingen, ...invoer.instellingen } : curMapped.instellingen;
      const nextActief = invoer.actief !== undefined ? invoer.actief : curMapped.actief;

      const chk = valideerFormulierSchema({
        sleutel: curMapped.sleutel,
        titel: nextTitel,
        velden: nextVelden,
        stappen: nextStappen,
        voorwaardelijkeRegels: nextRegels,
        instellingen: nextInst,
      });
      if (!chk.ok) throw new SiteBouwerFout('FORMULIER_ONGELDIG', 400, chk.fouten);

      const upd = (await q(
        `UPDATE app.sitebouwer_formulieren
         SET titel = $5, omschrijving = $6, velden_json = $7::jsonb, stappen_json = $8::jsonb, voorwaardelijke_regels_json = $9::jsonb, voorbeeld_modus = $10, instellingen_json = $11::jsonb, actief = $12, versie = versie + 1, bijgewerkt_op = now()
         WHERE id = $1 AND site_id = $2 AND user_id = $3 AND ruimte = $4
         RETURNING *`,
        [
          invoer.formulierId,
          invoer.siteId,
          lade.userId,
          lade.ruimte,
          nextTitel,
          nextOmschr,
          jsonbTekst(nextVelden),
          jsonbTekst(nextStappen),
          jsonbTekst(nextRegels),
          nextVoorbeeld,
          jsonbTekst(nextInst),
          nextActief,
        ],
      )).rows[0];
      return mapFormulierRow(upd);
    });
  },

  async verwijderFormulier(lade, siteId, formulierId) {
    if (!isUuid(siteId) || !isUuid(formulierId)) return false;
    return metLade(lade, async (q) => {
      const r = await q(
        `DELETE FROM app.sitebouwer_formulieren WHERE id = $1 AND site_id = $2 AND user_id = $3 AND ruimte = $4`,
        [formulierId, siteId, lade.userId, lade.ruimte],
      );
      return (r.rowCount ?? 0) > 0;
    });
  },

  async lijstInzendingen(lade, invoer) {
    if (!isUuid(invoer.siteId)) return [];
    if (invoer.formulierId && !isUuid(invoer.formulierId)) return [];
    return metLade(lade, async (q) => {
      const params: unknown[] = [invoer.siteId, lade.userId, lade.ruimte];
      let where = `site_id = $1 AND user_id = $2 AND ruimte = $3`;
      if (invoer.formulierId) {
        params.push(invoer.formulierId);
        where += ` AND formulier_id = $${params.length}`;
      }
      if (invoer.status && invoer.status !== 'alle') {
        params.push(invoer.status);
        where += ` AND status = $${params.length}`;
      }
      const { rows } = await q(`SELECT * FROM app.sitebouwer_inzendingen WHERE ${where} ORDER BY aangemaakt_op DESC`, params);
      return rows.map(mapInzendingRow);
    });
  },

  async wijzigInzendingStatus(lade, invoer) {
    if (!isUuid(invoer.siteId) || !isUuid(invoer.inzendingId)) return null;
    return metLade(lade, async (q) => {
      const row = (await q(
        `UPDATE app.sitebouwer_inzendingen SET status = $4, bijgewerkt_op = now()
         WHERE id = $1 AND site_id = $2 AND user_id = $3 AND ruimte = $5
         RETURNING *`,
        [invoer.inzendingId, invoer.siteId, lade.userId, invoer.status, lade.ruimte],
      )).rows[0];
      return row ? mapInzendingRow(row) : null;
    });
  },

  async verwijderInzending(lade, siteId, inzendingId) {
    if (!isUuid(siteId) || !isUuid(inzendingId)) return false;
    return metLade(lade, async (q) => {
      const r = await q(
        `DELETE FROM app.sitebouwer_inzendingen WHERE id = $1 AND site_id = $2 AND user_id = $3 AND ruimte = $4`,
        [inzendingId, siteId, lade.userId, lade.ruimte],
      );
      return (r.rowCount ?? 0) > 0;
    });
  },

  async koppelInzending(lade, inzendingId, patch) {
    if (!isUuid(inzendingId)) return null;
    return metLade(lade, async (q) => {
      const row = (await q(
        `UPDATE app.sitebouwer_inzendingen
            SET klant_id = CASE WHEN $4 <> '' THEN $4 ELSE klant_id END,
                melding_event_id = CASE WHEN $5 <> '' THEN $5 ELSE melding_event_id END,
                bijgewerkt_op = now()
          WHERE id = $1 AND user_id = $2 AND ruimte = $3
          RETURNING *`,
        [inzendingId, lade.userId, lade.ruimte, patch.klantId || '', patch.meldingEventId || ''],
      )).rows[0];
      return row ? mapInzendingRow(row) : null;
    });
  },

  async noteerPubliekeInzending(invoer) {
    let formRow: Record<string, unknown> | undefined;

    if (invoer.formulierId) {
      if (!isUuid(invoer.formulierId)) {
        return { ok: false, error: 'FORMULIER_NIET_GEVONDEN', status: 404 };
      }
      if (invoer.siteId && !isUuid(invoer.siteId)) {
        return { ok: false, error: 'FORMULIER_NIET_GEVONDEN', status: 404 };
      }
      const sys = getPool('systeem');
      const params: unknown[] = [invoer.formulierId];
      let extra = '';
      if (invoer.siteSlug?.trim()) {
        params.push(normaliseerSlug(invoer.siteSlug));
        extra += ` AND s.slug = $${params.length}`;
      }
      if (invoer.siteId) {
        params.push(invoer.siteId);
        extra += ` AND f.site_id = $${params.length}`;
      }
      formRow = (await sys.query(
        `SELECT f.* FROM app.sitebouwer_formulieren f
         JOIN app.sitebouwer_sites s ON s.id = f.site_id
         WHERE f.id = $1 AND s.status = 'gepubliceerd'${extra}
         LIMIT 1`,
        params,
      )).rows[0];
    } else if (invoer.siteSlug?.trim() && invoer.formulierSleutel?.trim()) {
      const sys = getPool('systeem');
      formRow = (await sys.query(
        `SELECT f.* FROM app.sitebouwer_formulieren f
         JOIN app.sitebouwer_sites s ON s.id = f.site_id
         WHERE s.slug = $1 AND s.status = 'gepubliceerd' AND f.sleutel = $2
         LIMIT 1`,
        [normaliseerSlug(invoer.siteSlug), invoer.formulierSleutel.trim()],
      )).rows[0];
    } else {
      return { ok: false, error: 'FORMULIER_NIET_GEVONDEN', status: 404 };
    }

    if (!formRow) return { ok: false, error: 'FORMULIER_NIET_GEVONDEN', status: 404 };
    const form = mapFormulierRow(formRow);
    if (!form.actief) return { ok: false, error: 'FORMULIER_INACTIEF', status: 403 };

    const regelEvaluatie = evalueerFormulierRegels(
      form.voorwaardelijkeRegels || [],
      invoer.waarden || {},
      form.velden.map((v) => v.sleutel),
    );
    const val = valideerFormulierInzending(form, invoer.waarden, { verborgenVelden: regelEvaluatie.verborgenVelden });
    if (val.isSpam) {
      return { ok: false, error: 'HONEYPOT_GETRIGGERD', status: 400, details: val.fouten };
    }
    if (!val.ok) {
      return { ok: false, error: 'INZENDING_ONGELDIG', status: 400, details: val.fouten };
    }

    const ownerUserId = String(formRow.user_id);
    const ruimte = String(formRow.ruimte);
    const isVoorbeeld = invoer.voorbeeldModus === true || Boolean(form.voorbeeldModus);
    if (isVoorbeeld) {
      const nu = new Date().toISOString();
      return {
        ok: true,
        inzending: {
          id: `voorbeeld-${randomUUID()}`,
          formulierId: form.id,
          siteId: form.siteId,
          status: 'nieuw',
          waarden: val.genormaliseerd,
          contact: val.contact,
          bronPad: String(invoer.bronPad || '/').slice(0, 240),
          aangemaaktOp: nu,
          bijgewerktOp: nu,
        },
        formulier: form,
        ownerUserId,
        ruimte,
        voorbeeldModus: true,
        regelEvaluatie,
      };
    }

    const sys = getPool('systeem');
    const ins = (await sys.query(
      `INSERT INTO app.sitebouwer_inzendingen (formulier_id, site_id, user_id, ruimte, status, waarden_json, contact_json, bron_pad, ip_hash)
       VALUES ($1, $2, $3, $4, 'nieuw', $5::jsonb, $6::jsonb, $7, $8)
       RETURNING *`,
      [
        form.id,
        form.siteId,
        ownerUserId,
        ruimte,
        jsonbTekst(val.genormaliseerd),
        jsonbTekst(val.contact),
        String(invoer.bronPad || '/').slice(0, 240),
        String(invoer.ipHash || '').slice(0, 128),
      ],
    )).rows[0];

    return {
      ok: true,
      inzending: mapInzendingRow(ins),
      formulier: form,
      ownerUserId,
      ruimte,
      voorbeeldModus: false,
      regelEvaluatie,
    };
  },

  async valideerVoorbeeldFormulierInzending(lade, invoer) {
    const form = await this.laadFormulier(lade, invoer.siteId, invoer.formulierId);
    if (!form) {
      return { ok: false, error: 'FORMULIER_NIET_GEVONDEN', status: 404 };
    }
    const regelEvaluatie = evalueerFormulierRegels(
      form.voorwaardelijkeRegels || [],
      invoer.waarden || {},
      form.velden.map((v) => v.sleutel),
    );
    const val = valideerFormulierInzending(form, invoer.waarden, { verborgenVelden: regelEvaluatie.verborgenVelden });
    if (val.isSpam) {
      return { ok: false, error: 'HONEYPOT_GETRIGGERD', status: 400, details: val.fouten };
    }
    if (!val.ok) {
      return { ok: false, error: 'INZENDING_ONGELDIG', status: 400, details: val.fouten };
    }
    const nu = new Date().toISOString();
    return {
      ok: true,
      voorbeeldModus: true,
      inzending: {
        id: `voorbeeld-${randomUUID()}`,
        formulierId: form.id,
        siteId: form.siteId,
        status: 'nieuw',
        waarden: val.genormaliseerd,
        contact: val.contact,
        bronPad: String(invoer.bronPad || '/').slice(0, 240),
        aangemaaktOp: nu,
        bijgewerktOp: nu,
      },
      formulier: form,
      regelEvaluatie,
    };
  },

  async haalPubliekeCollectieItems(invoer) {
    if (!invoer.siteSlug?.trim() || !invoer.collectieSleutel?.trim()) return null;
    const sys = getPool('systeem');
    const colRow = (await sys.query(
      `SELECT c.* FROM app.sitebouwer_cms_collecties c
       JOIN app.sitebouwer_sites s ON s.id = c.site_id
       WHERE s.slug = $1 AND s.status = 'gepubliceerd' AND c.sleutel = $2
       LIMIT 1`,
      [normaliseerSlug(invoer.siteSlug), invoer.collectieSleutel.trim()],
    )).rows[0];
    if (!colRow) return null;
    const collectie = mapCollectieRow(colRow);
    if (collectie.rechten.lezen !== 'iedereen') return null;
    const itemRows = (await sys.query(
      `SELECT * FROM app.sitebouwer_cms_items
       WHERE collectie_id = $1 AND status = 'gepubliceerd'
       ORDER BY volgorde, gepubliceerd_op DESC`,
      [collectie.id],
    )).rows;
    const { items } = filterEnSorteerCmsItems(itemRows.map(mapItemRow), {
      alleenGepubliceerd: true,
      gebruikGepubliceerdeWaarden: true,
    });
    return { collectie, items };
  },

  async haalPubliekeSiteGegevens(siteId) {
    if (!isUuid(siteId)) return { cmsCollecties: [], cmsItems: [], formulieren: [], blogBerichten: [], blogReacties: [] };
    const sys = getPool('systeem');
    const [colRes, itemRes, formRes, blogRes, reactieRes] = await Promise.all([
      sys.query(`SELECT * FROM app.sitebouwer_cms_collecties WHERE site_id = $1 ORDER BY aangemaakt_op`, [siteId]),
      sys.query(
        `SELECT * FROM app.sitebouwer_cms_items WHERE site_id = $1 AND status = 'gepubliceerd' ORDER BY volgorde, gepubliceerd_op DESC`,
        [siteId],
      ),
      sys.query(`SELECT * FROM app.sitebouwer_formulieren WHERE site_id = $1 AND actief = true ORDER BY aangemaakt_op`, [siteId]),
      sys.query(
        `SELECT * FROM app.sitebouwer_blog_berichten WHERE site_id = $1 AND status = 'gepubliceerd' ORDER BY gepubliceerd_op DESC NULLS LAST, aangemaakt_op DESC`,
        [siteId],
      ),
      sys.query(
        `SELECT * FROM app.sitebouwer_blog_reacties WHERE site_id = $1 AND status = 'goedgekeurd' ORDER BY aangemaakt_op ASC`,
        [siteId],
      ),
    ]);
    const cmsCollecties = colRes.rows.map(mapCollectieRow).filter((c) => c.rechten.lezen === 'iedereen');
    const colIds = new Set(cmsCollecties.map((c) => c.id));
    const { items: cmsItems } = filterEnSorteerCmsItems(
      itemRes.rows.map(mapItemRow).filter((it) => colIds.has(it.collectieId)),
      { alleenGepubliceerd: true, gebruikGepubliceerdeWaarden: true },
    );
    const formulieren = formRes.rows.map(mapFormulierRow);
    const blogBerichten = blogRes.rows.map(mapBlogBerichtRow);
    const blogReacties = reactieRes.rows.map((r) => mapBlogReactieRow(r, true));
    return { cmsCollecties, cmsItems, formulieren, blogBerichten, blogReacties };
  },

  async lijstBlogBerichten(lade, invoer) {
    if (!isUuid(invoer.siteId)) return [];
    return metLade(lade, async (q) => {
      const { rows } = await q(
        `SELECT * FROM app.sitebouwer_blog_berichten WHERE site_id = $1 AND user_id = $2 AND ruimte = $3 ORDER BY gepubliceerd_op DESC NULLS LAST, aangemaakt_op DESC`,
        [invoer.siteId, lade.userId, lade.ruimte],
      );
      const alle = rows.map(mapBlogBerichtRow);
      return filterBlogBerichten(alle, {
        alleenGepubliceerd: invoer.status === 'gepubliceerd',
        categorie: invoer.categorie,
        tag: invoer.tag,
        zoek: invoer.zoek,
      }).berichten.filter((b) => !invoer.status || invoer.status === 'alle' || b.status === invoer.status);
    });
  },

  async bewaarBlogBericht(lade, invoer) {
    if (!isUuid(invoer.siteId)) throw new SiteBouwerFout('SITE_NIET_GEVONDEN', 404);
    const chk = valideerEnNormaliseerBlogBericht(invoer);
    if (!chk.ok) throw new SiteBouwerFout('BLOG_BERICHT_ONGELDIG', 400, chk.fouten);
    const g = chk.genormaliseerd;

    try {
      return await metLade(lade, async (q) => {
        if (invoer.berichtId) {
          if (!isUuid(invoer.berichtId)) throw new SiteBouwerFout('BLOG_BERICHT_NIET_GEVONDEN', 404);
          const cur = (await q(
            `SELECT * FROM app.sitebouwer_blog_berichten WHERE id = $1 AND site_id = $2 AND user_id = $3 AND ruimte = $4 FOR UPDATE`,
            [invoer.berichtId, invoer.siteId, lade.userId, lade.ruimte],
          )).rows[0];
          if (!cur) throw new SiteBouwerFout('BLOG_BERICHT_NIET_GEVONDEN', 404);
          if (invoer.verwachteVersie !== undefined && Number(cur.versie) !== invoer.verwachteVersie) {
            throw new SiteBouwerFout('SITEBOUWER_VEROUDERD', 409, mapBlogBerichtRow(cur));
          }
          const upd = (await q(
            `UPDATE app.sitebouwer_blog_berichten
             SET slug = $5, titel = $6, samenvatting = $7, inhoud_html = $8, omslag_media_url = $9,
                 auteur_naam = $10, categorie = $11, tags_json = $12::jsonb, leestijd_min = $13, status = $14,
                 gepubliceerd_op = CASE WHEN $14 = 'gepubliceerd' AND gepubliceerd_op IS NULL THEN now() ELSE gepubliceerd_op END,
                 versie = versie + 1, bijgewerkt_op = now()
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
              g.omslagMediaUrl,
              g.auteurNaam,
              g.categorie,
              jsonbTekst(g.tags),
              g.leestijdMin,
              g.status,
            ],
          )).rows[0];
          return mapBlogBerichtRow(upd);
        }

        const ins = (await q(
          `INSERT INTO app.sitebouwer_blog_berichten
             (user_id, ruimte, site_id, slug, titel, samenvatting, inhoud_html, omslag_media_url, auteur_naam, categorie, tags_json, leestijd_min, status, gepubliceerd_op)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12, $13, CASE WHEN $13 = 'gepubliceerd' THEN now() ELSE NULL END)
           RETURNING *`,
          [
            lade.userId,
            lade.ruimte,
            invoer.siteId,
            g.slug,
            g.titel,
            g.samenvatting,
            g.inhoudHtml,
            g.omslagMediaUrl,
            g.auteurNaam,
            g.categorie,
            jsonbTekst(g.tags),
            g.leestijdMin,
            g.status,
          ],
        )).rows[0];
        return mapBlogBerichtRow(ins);
      });
    } catch (err) {
      if (err instanceof SiteBouwerFout) throw err;
      pgFout(err, 'BLOG_SLUG_BESTAAT');
    }
  },

  async verwijderBlogBericht(lade, siteId, berichtId) {
    if (!isUuid(siteId) || !isUuid(berichtId)) return false;
    return metLade(lade, async (q) => {
      const r = await q(
        `DELETE FROM app.sitebouwer_blog_berichten WHERE id = $1 AND site_id = $2 AND user_id = $3 AND ruimte = $4`,
        [berichtId, siteId, lade.userId, lade.ruimte],
      );
      return (r.rowCount ?? 0) > 0;
    });
  },

  async lijstBlogReacties(lade, invoer) {
    if (!isUuid(invoer.siteId)) return [];
    if (invoer.berichtId && !isUuid(invoer.berichtId)) return [];
    return metLade(lade, async (q) => {
      const params: unknown[] = [invoer.siteId, lade.userId, lade.ruimte];
      let where = `site_id = $1 AND user_id = $2 AND ruimte = $3`;
      if (invoer.berichtId) {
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
      return rows.map((r) => mapBlogReactieRow(r, false));
    });
  },

  async voegBlogReactieToe(invoer) {
    const val = valideerBlogReactieInvoer(invoer);
    if (val.isSpam) {
      return { ok: false, error: 'HONEYPOT_GETRIGGERD', status: 400, details: val.fouten };
    }
    if (!val.ok) {
      return { ok: false, error: 'REACTIE_ONGELDIG', status: 400, details: val.fouten };
    }

    const sys = getPool('systeem');
    let postRow: Record<string, unknown> | undefined;
    if (invoer.berichtId) {
      if (!isUuid(invoer.berichtId)) return { ok: false, error: 'BLOG_BERICHT_NIET_GEVONDEN', status: 404 };
      const params: unknown[] = [invoer.berichtId];
      let extra = '';
      if (invoer.siteId && isUuid(invoer.siteId)) {
        params.push(invoer.siteId);
        extra += ` AND b.site_id = $${params.length}`;
      }
      if (invoer.siteSlug?.trim()) {
        params.push(normaliseerSlug(invoer.siteSlug));
        extra += ` AND s.slug = $${params.length}`;
      }
      postRow = (await sys.query(
        `SELECT b.* FROM app.sitebouwer_blog_berichten b
         JOIN app.sitebouwer_sites s ON s.id = b.site_id
         WHERE b.id = $1 AND b.status = 'gepubliceerd' AND s.status = 'gepubliceerd'${extra}
         LIMIT 1`,
        params,
      )).rows[0];
    } else if (invoer.berichtSlug?.trim() && invoer.siteSlug?.trim()) {
      postRow = (await sys.query(
        `SELECT b.* FROM app.sitebouwer_blog_berichten b
         JOIN app.sitebouwer_sites s ON s.id = b.site_id
         WHERE s.slug = $1 AND s.status = 'gepubliceerd' AND b.slug = $2 AND b.status = 'gepubliceerd'
         LIMIT 1`,
        [normaliseerSlug(invoer.siteSlug), invoer.berichtSlug.trim()],
      )).rows[0];
    } else {
      return { ok: false, error: 'BLOG_BERICHT_NIET_GEVONDEN', status: 404 };
    }

    if (!postRow) return { ok: false, error: 'BLOG_BERICHT_NIET_GEVONDEN', status: 404 };
    const bericht = mapBlogBerichtRow(postRow);
    const ownerUserId = String(postRow.user_id);
    const ruimte = String(postRow.ruimte);
    const status: BlogReactieStatus = invoer.directGoedgekeurd ? 'goedgekeurd' : 'in_afwachting';

    const ins = (await sys.query(
      `INSERT INTO app.sitebouwer_blog_reacties (user_id, ruimte, site_id, bericht_id, auteur_naam, auteur_email, inhoud, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING *`,
      [
        ownerUserId,
        ruimte,
        bericht.siteId,
        bericht.id,
        val.genormaliseerd.auteurNaam,
        val.genormaliseerd.auteurEmail,
        val.genormaliseerd.inhoud,
        status,
      ],
    )).rows[0];

    return {
      ok: true,
      reactie: mapBlogReactieRow(ins, true),
      bericht,
      ownerUserId,
      ruimte,
    };
  },

  async modereerBlogReactie(lade, invoer) {
    if (!isUuid(invoer.siteId) || !isUuid(invoer.reactieId)) return null;
    return metLade(lade, async (q) => {
      const row = (await q(
        `UPDATE app.sitebouwer_blog_reacties SET status = $4
         WHERE id = $1 AND site_id = $2 AND user_id = $3 AND ruimte = $5
         RETURNING *`,
        [invoer.reactieId, invoer.siteId, lade.userId, invoer.status, lade.ruimte],
      )).rows[0];
      return row ? mapBlogReactieRow(row, false) : null;
    });
  },

  async verhoogBlogTeller(invoer) {
    const sys = getPool('systeem');
    const kolom = invoer.soort === 'like' ? 'likes' : 'weergaven';
    let row: Record<string, unknown> | undefined;
    if (invoer.berichtId && isUuid(invoer.berichtId)) {
      row = (await sys.query(
        `UPDATE app.sitebouwer_blog_berichten b
         SET ${kolom} = b.${kolom} + 1
         FROM app.sitebouwer_sites s
         WHERE b.id = $1 AND b.site_id = s.id AND b.status = 'gepubliceerd' AND s.status = 'gepubliceerd'
         RETURNING b.*`,
        [invoer.berichtId],
      )).rows[0];
    } else if (invoer.siteSlug?.trim() && invoer.berichtSlug?.trim()) {
      row = (await sys.query(
        `UPDATE app.sitebouwer_blog_berichten b
         SET ${kolom} = b.${kolom} + 1
         FROM app.sitebouwer_sites s
         WHERE s.slug = $1 AND b.site_id = s.id AND b.slug = $2 AND b.status = 'gepubliceerd' AND s.status = 'gepubliceerd'
         RETURNING b.*`,
        [normaliseerSlug(invoer.siteSlug), invoer.berichtSlug.trim()],
      )).rows[0];
    } else {
      return { ok: false, error: 'BLOG_BERICHT_NIET_GEVONDEN', status: 404 };
    }
    if (!row) return { ok: false, error: 'BLOG_BERICHT_NIET_GEVONDEN', status: 404 };
    const bericht = mapBlogBerichtRow(row);
    return { ok: true, weergaven: bericht.weergaven, likes: bericht.likes, bericht };
  },

  async haalPubliekeBlogGegevens(invoer) {
    const sys = getPool('systeem');
    let siteRow: Record<string, unknown> | undefined;
    if (invoer.siteId && isUuid(invoer.siteId)) {
      siteRow = (await sys.query(
        `SELECT id, titel FROM app.sitebouwer_sites WHERE id = $1 AND status = 'gepubliceerd' LIMIT 1`,
        [invoer.siteId],
      )).rows[0];
    } else if (invoer.siteSlug?.trim()) {
      siteRow = (await sys.query(
        `SELECT id, titel FROM app.sitebouwer_sites WHERE slug = $1 AND status = 'gepubliceerd' LIMIT 1`,
        [normaliseerSlug(invoer.siteSlug)],
      )).rows[0];
    }
    if (!siteRow) return null;
    const siteId = String(siteRow.id);
    const siteTitel = String(siteRow.titel || '');
    const [blogRes, reactieRes] = await Promise.all([
      sys.query(
        `SELECT * FROM app.sitebouwer_blog_berichten WHERE site_id = $1 AND status = 'gepubliceerd' ORDER BY gepubliceerd_op DESC NULLS LAST, aangemaakt_op DESC`,
        [siteId],
      ),
      sys.query(
        `SELECT * FROM app.sitebouwer_blog_reacties WHERE site_id = $1 AND status = 'goedgekeurd' ORDER BY aangemaakt_op ASC`,
        [siteId],
      ),
    ]);
    const { berichten } = filterBlogBerichten(blogRes.rows.map(mapBlogBerichtRow), {
      alleenGepubliceerd: true,
      categorie: invoer.categorie,
      tag: invoer.tag,
      zoek: invoer.zoek,
    });
    const reactiesPerBericht: Record<string, BlogReactie[]> = {};
    for (const r of reactieRes.rows.map((row) => mapBlogReactieRow(row, true))) {
      if (!reactiesPerBericht[r.berichtId]) reactiesPerBericht[r.berichtId] = [];
      reactiesPerBericht[r.berichtId].push(r);
    }
    return { siteId, siteTitel, berichten, reactiesPerBericht };
  },
};
