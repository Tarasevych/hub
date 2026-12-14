// SITEBOUWER-005 + SITEBOUWER-009 — повний клієнт API конструктора `/api/owner/sitebouwer/*` із підтримкою tabContext.
import { api } from '../platform/client';
import type { AanbodBestelDoel, AanbodKaartItem, AanbodSoort } from '../../shared/sitebouwer-aanbod-model';
import type { SiteAiVoorstel } from '../../shared/sitebouwer-ai-patch';
import type {
  AutomatiseringRun,
  AutomatiseringTriggerSoort,
  SiteAutomatisering,
} from '../../shared/sitebouwer-automatisering';
import type {
  BlogBericht,
  BlogInstellingen,
  BlogReactie,
  BlogReactieStatus,
} from '../../shared/sitebouwer-blog';
import type { SiteBouwerBundelInhoud } from '../../shared/sitebouwer-bundel';
import type {
  CmsCollectie,
  CmsItem,
  FormulierInzending,
  SiteFormulierSchema,
} from '../../shared/sitebouwer-cms';
import type { FotoStudioRecept } from '../../shared/sitebouwer-foto-studio';
import type {
  HostRevisieInfo,
  HostSiteOntwerp,
} from '../../shared/sitebouwer-host-model';
import type { MeertaligConfig } from '../../shared/sitebouwer-meertalig';
import type { MerkOntwerpSysteem } from '../../shared/sitebouwer-merk';
import type {
  BouwerTaal,
  OverlayRoosterInstelling,
  PaginasGidsLijn,
  SiteDocument,
  SiteMeta,
  SitePagina,
  SiteRevisieInfo,
  SiteSectie,
  SiteThemaTokens,
} from '../../shared/sitebouwer-model';
import type { RedirectRegel, SeoVoorstel } from '../../shared/sitebouwer-seo';
import type { SiteSjabloonId } from '../../shared/sitebouwer-sjablonen';
import type { BlokInhoud } from '../../shared/werkblad-blokken';
import type { SiteSamenvatting } from '../../backend/sitebouwer-opslag';
import type { DomeinKoppeling } from '../../backend/sitebouwer-vitrine';
import type { MediaBestandItem, MediaMapItem, MediaVoorraadKaart } from '../../backend/sitebouwer-media';
import type { DsarSoort, PrivacyVerzoekItem, StatistiekOverzicht } from '../../backend/sitebouwer-statistieken';

export type { SiteSamenvatting };

export interface AiVoorstelAntwoord {
  ok: true;
  bron: 'byok' | 'ollama' | 'offline';
  voorstel: SiteAiVoorstel;
  voorbeeldPagina: SitePagina;
  voorbeeldThema: SiteThemaTokens;
}

const post = async <T>(pad: string, tabContext: string, lichaam: Record<string, unknown> = {}): Promise<T> => {
  const res = await api.post(pad, { ...lichaam, service: 'hub', tabContext });
  return res.data as T;
};

export const siteBouwerKlant = {
  overzicht: (tabContext: string) =>
    post<{ ok: boolean; ruimte: string; sites: SiteSamenvatting[] }>('/api/owner/sitebouwer/overzicht', tabContext),

  maakSite: (
    tabContext: string,
    invoer: { titel: string; slug?: string; sjabloonId?: SiteSjabloonId; merkId?: string; taal?: BouwerTaal },
  ) => post<{ ok: boolean; doc: SiteDocument }>('/api/owner/sitebouwer/site/maken', tabContext, invoer),

  importeerSite: (tabContext: string, doc: SiteDocument) =>
    post<{ ok: boolean; doc: SiteDocument }>('/api/owner/sitebouwer/site/importeren', tabContext, { doc }),

  laadSite: (tabContext: string, siteId: string) =>
    post<{ ok: boolean; doc: SiteDocument; revisies: SiteRevisieInfo[]; signature?: string }>(
      '/api/owner/sitebouwer/site/laden',
      tabContext,
      { siteId },
    ),

  bewaarSiteMeta: (
    tabContext: string,
    invoer: {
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
    },
  ) => post<{ ok: boolean; site: SiteMeta; signature?: string }>('/api/owner/sitebouwer/site/bewaren', tabContext, invoer),

  bewaarPagina: (
    tabContext: string,
    invoer: {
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
      gidsLijnen?: PaginasGidsLijn[];
      overlayRooster?: OverlayRoosterInstelling;
      secties: SiteSectie[];
      bron?: 'handmatig' | 'ai' | 'autosave';
      initiatorOrigin?: 'handmatig' | 'ai' | 'autosave';
    },
  ) => post<{ ok: boolean; pagina: SitePagina; revisie?: SiteRevisieInfo | null; signature?: string }>(
    '/api/owner/sitebouwer/pagina/bewaren',
    tabContext,
    invoer,
  ),

  autosavePagina: (
    tabContext: string,
    invoer: {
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
      gidsLijnen?: PaginasGidsLijn[];
      overlayRooster?: OverlayRoosterInstelling;
      secties: SiteSectie[];
    },
  ) => post<{ ok: boolean; pagina: SitePagina; revisie?: SiteRevisieInfo | null; signature?: string }>(
    '/api/owner/sitebouwer/pagina/autosave',
    tabContext,
    { ...invoer, bron: 'autosave', initiatorOrigin: 'autosave' },
  ),

  voorvertoning: (
    tabContext: string,
    invoer: { siteId?: string; slug?: string; doc?: SiteDocument; pad?: string },
  ) => post<{
    ok: boolean;
    status: number;
    pad: string;
    contentType: string;
    html: string;
    body: string;
    bestandenSleutels?: string[];
  }>('/api/owner/sitebouwer/voorvertoning', tabContext, invoer),

  bundelExporteren: (tabContext: string, siteId: string) =>
    post<{
      ok: boolean;
      siteId: string;
      slug: string;
      formaat: string;
      bestandsnaam: string;
      mime: string;
      bytes: number;
      dataBase64: string;
    }>('/api/owner/sitebouwer/bundel/exporteren', tabContext, { siteId }),

  bundelImporteren: (
    tabContext: string,
    invoer: { zipBase64?: string; bundel?: SiteBouwerBundelInhoud; nieuweSlug?: string; nieuweTitel?: string },
  ) => post<{ ok: boolean; doc: SiteDocument; geimporteerd?: Record<string, number> }>(
    '/api/owner/sitebouwer/bundel/importeren',
    tabContext,
    invoer,
  ),

  statischExporteren: (
    tabContext: string,
    invoer: { siteId: string; basisUrl?: string; basisPad?: string; inclusiefConcept?: boolean },
  ) => post<{
    ok: boolean;
    siteId: string;
    slug: string;
    bestandsnaam: string;
    mime: string;
    bytes: number;
    dataBase64: string;
  }>('/api/owner/sitebouwer/statisch/exporteren', tabContext, invoer),

  voegPaginaToe: (tabContext: string, invoer: { siteId: string; titel: string; pad: string }) =>
    post<{ ok: boolean; pagina: SitePagina }>('/api/owner/sitebouwer/pagina/toevoegen', tabContext, invoer),

  verwijderPagina: (tabContext: string, invoer: { siteId: string; paginaId: string }) =>
    post<{ ok: boolean }>('/api/owner/sitebouwer/pagina/verwijderen', tabContext, invoer),

  herstelRevisie: (tabContext: string, invoer: { siteId: string; revisieId: string }) =>
    post<{ ok: boolean; doc: SiteDocument }>('/api/owner/sitebouwer/revisie/herstellen', tabContext, invoer),

  publiceerSite: (tabContext: string, siteId: string, omschrijving?: string) =>
    post<{ ok: boolean; site: SiteMeta; revisie: SiteRevisieInfo; publiekeUrl: string }>('/api/owner/sitebouwer/site/publiceren', tabContext, { siteId, omschrijving }),

  verwijderSite: (tabContext: string, siteId: string) =>
    post<{ ok: boolean }>('/api/owner/sitebouwer/site/verwijderen', tabContext, { siteId }),

  aiVoorstel: (
    tabContext: string,
    invoer: {
      opdracht: string;
      pagina: SitePagina;
      thema: SiteThemaTokens;
      geselecteerdSectieId?: string | null;
      geselecteerdElementId?: string | null;
      modus?: 'blokken' | 'zandbak';
      motorVoorkeur?: 'auto' | 'byok' | 'ollama' | 'offline';
      taal: BouwerTaal;
    },
  ) => post<AiVoorstelAntwoord>('/api/owner/sitebouwer/ai/voorstel', tabContext, invoer),

  // CMS (Stage 2)
  cmsCollectiesOverzicht: (tabContext: string, siteId: string) =>
    post<{ ok: boolean; collecties: CmsCollectie[] }>('/api/owner/sitebouwer/cms/collecties/overzicht', tabContext, { siteId }),

  cmsItemsOverzicht: (tabContext: string, siteId: string, collectieId: string) =>
    post<{ ok: boolean; items: CmsItem[]; totaal: number }>('/api/owner/sitebouwer/cms/items/overzicht', tabContext, { siteId, collectieId }),

  // Formulieren v4 + Test Mode (Stage 2 + vNext)
  formulierenOverzicht: (tabContext: string, siteId: string) =>
    post<{ ok: boolean; formulieren: SiteFormulierSchema[] }>('/api/owner/sitebouwer/formulieren/overzicht', tabContext, { siteId }),

  inzendingenOverzicht: (tabContext: string, siteId: string, formulierId?: string) =>
    post<{ ok: boolean; inzendingen: FormulierInzending[] }>('/api/owner/sitebouwer/formulieren/inzendingen/overzicht', tabContext, { siteId, formulierId }),

  formulierTestInzending: (
    tabContext: string,
    invoer: { siteId: string; formulierId?: string; formulierSleutel?: string; waarden: Record<string, unknown>; bronPad?: string },
  ) => post<{
    ok: boolean;
    isTestModus: boolean;
    inzendingId: string;
    inzending: FormulierInzending;
    bericht: string;
    doorstuurUrl: null;
  }>('/api/owner/sitebouwer/formulieren/test-inzending', tabContext, invoer),

  // Blog (vNext)
  blogOverzicht: (tabContext: string, invoer: { siteId: string; status?: 'concept' | 'gepubliceerd' | 'alle'; categorie?: string; zoek?: string }) =>
    post<{ ok: boolean; ruimte: string; berichten: BlogBericht[]; instellingen: BlogInstellingen; reacties: BlogReactie[] }>(
      '/api/owner/sitebouwer/blog/overzicht',
      tabContext,
      invoer,
    ),

  blogBewaren: (
    tabContext: string,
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
      status?: 'concept' | 'gepubliceerd';
    },
  ) => post<{ ok: boolean; bericht: BlogBericht }>('/api/owner/sitebouwer/blog/bewaren', tabContext, invoer),

  blogPubliceren: (tabContext: string, invoer: { siteId: string; berichtId: string; actie?: 'publiceer' | 'depubliceer' }) =>
    post<{ ok: boolean; bericht: BlogBericht }>('/api/owner/sitebouwer/blog/publiceren', tabContext, invoer),

  blogVerwijderen: (tabContext: string, siteId: string, berichtId: string) =>
    post<{ ok: boolean }>('/api/owner/sitebouwer/blog/verwijderen', tabContext, { siteId, berichtId }),

  blogInstellingenBewaren: (tabContext: string, siteId: string, instellingen: Partial<BlogInstellingen>) =>
    post<{ ok: boolean; instellingen: BlogInstellingen }>('/api/owner/sitebouwer/blog/instellingen/bewaren', tabContext, { siteId, instellingen }),

  blogReactiesOverzicht: (tabContext: string, invoer: { siteId: string; berichtId?: string; status?: BlogReactieStatus | 'alle' }) =>
    post<{ ok: boolean; reacties: BlogReactie[] }>('/api/owner/sitebouwer/blog/reacties/overzicht', tabContext, invoer),

  blogReactiesModereren: (tabContext: string, invoer: { siteId: string; reactieId: string; status: BlogReactieStatus }) =>
    post<{ ok: boolean; reactie: BlogReactie }>('/api/owner/sitebouwer/blog/reacties/modereren', tabContext, invoer),

  // Automatisering DAG (vNext)
  automatiseringOverzicht: (tabContext: string, siteId: string) =>
    post<{ ok: boolean; ruimte: string; automatiseringen: SiteAutomatisering[]; runs: AutomatiseringRun[] }>(
      '/api/owner/sitebouwer/automatisering/overzicht',
      tabContext,
      { siteId },
    ),

  automatiseringOpslaan: (
    tabContext: string,
    invoer: Omit<SiteAutomatisering, 'id' | 'sleutel' | 'aangemaaktOp' | 'bijgewerktOp'> & { id?: string; sleutel?: string },
  ) => post<{ ok: boolean; automatisering: SiteAutomatisering }>('/api/owner/sitebouwer/automatisering/opslaan', tabContext, invoer),

  automatiseringVerwijderen: (tabContext: string, siteId: string, id: string) =>
    post<{ ok: boolean }>('/api/owner/sitebouwer/automatisering/verwijderen', tabContext, { siteId, id }),

  automatiseringUitvoeren: (
    tabContext: string,
    invoer: { siteId: string; id?: string; triggerSoort?: AutomatiseringTriggerSoort; context?: Record<string, unknown>; idempotentieSleutel?: string },
  ) => post<{ ok: boolean; runs: AutomatiseringRun[] }>('/api/owner/sitebouwer/automatisering/uitvoeren', tabContext, invoer),

  automatiseringRunsOverzicht: (tabContext: string, siteId: string, automatiseringId?: string) =>
    post<{ ok: boolean; runs: AutomatiseringRun[] }>('/api/owner/sitebouwer/automatisering/runs/overzicht', tabContext, { siteId, automatiseringId }),

  // Vitrine / SEO / Domeinen / Redirects (Stage 3)
  vitrineOverzicht: (tabContext: string, siteId: string) =>
    post<{ ok: boolean; redirects: RedirectRegel[]; domeinen: DomeinKoppeling[] }>('/api/owner/sitebouwer/vitrine/overzicht', tabContext, { siteId }),

  vitrineSeoOptimaliseren: (tabContext: string, invoer: { siteId: string; paginaId: string; pagina?: SitePagina; taal?: BouwerTaal; toepassen?: boolean; opslaan?: boolean }) =>
    post<{ ok: boolean; voorstellen: SeoVoorstel[]; toegepastAantal: number; pagina: SitePagina }>('/api/owner/sitebouwer/vitrine/seo/optimaliseren', tabContext, invoer),

  // Statistieken & Privacy DSAR (vNext)
  statistiekenOverzicht: (tabContext: string, siteId: string, dagen = 30) =>
    post<{ ok: boolean; ruimte: string } & StatistiekOverzicht>('/api/owner/sitebouwer/statistieken/overzicht', tabContext, { siteId, dagen }),

  privacyOverzicht: (tabContext: string, siteId: string) =>
    post<{ ok: boolean; ruimte: string; verzoeken: PrivacyVerzoekItem[] }>('/api/owner/sitebouwer/privacy/overzicht', tabContext, { siteId }),

  privacyUitvoeren: (
    tabContext: string,
    invoer: { siteId: string; soort: DsarSoort; onderwerpEmail?: string; onderwerpHash?: string; wisStatistieken?: boolean },
  ) => post<{ ok: boolean; verzoek: PrivacyVerzoekItem; exportTekst?: string }>('/api/owner/sitebouwer/privacy/uitvoeren', tabContext, invoer),

  // Werkblad v3 brug (Stage 3)
  werkbladSectieSturen: (tabContext: string, sectie: SiteSectie) =>
    post<{ ok: boolean; blok: BlokInhoud }>('/api/owner/sitebouwer/werkblad/sectie-sturen', tabContext, { sectie }),

  werkbladBlokImporteren: (tabContext: string, blok: BlokInhoud, taal: BouwerTaal) =>
    post<{ ok: boolean; sectie: SiteSectie }>('/api/owner/sitebouwer/werkblad/blok-importeren', tabContext, { blok, taal }),

  // Media + Mappen + Prullenbak + Photo Studio (Stage 4 + vNext)
  mediaLijst: (
    tabContext: string,
    siteId: string,
    opties?: { mapId?: string | null; prullenbak?: boolean; zoek?: string; soort?: string },
  ) => post<{
    ok: boolean;
    items: MediaBestandItem[];
    mappen?: MediaMapItem[];
    totaalBytes: number;
    maxBytes: number;
    maxAantal: number;
  }>('/api/owner/sitebouwer/media/lijst', tabContext, { siteId, ...(opties ?? {}) }),

  mediaUploaden: (
    tabContext: string,
    invoer: { siteId: string; bestandsnaam: string; dataBase64: string; altTekst?: string; breedte?: number | null; hoogte?: number | null; mapId?: string | null },
  ) => post<{ ok: boolean; item: MediaBestandItem }>('/api/owner/sitebouwer/media/uploaden', tabContext, invoer),

  mediaVerwijderen: (tabContext: string, siteId: string, mediaId: string, definitief = false) =>
    post<{ ok: boolean }>('/api/owner/sitebouwer/media/verwijderen', tabContext, { siteId, mediaId, definitief }),

  mediaHerstellen: (tabContext: string, siteId: string, mediaId: string) =>
    post<{ ok: boolean; item: MediaBestandItem }>('/api/owner/sitebouwer/media/herstellen', tabContext, { siteId, mediaId }),

  mediaStudioOpslaan: (
    tabContext: string,
    invoer: {
      siteId: string;
      mediaId: string;
      studioRecept: FotoStudioRecept;
      focalX: number;
      focalY: number;
      altTekst?: string;
      afgeleideBase64?: string;
      afgeleideNaam?: string;
      breedte?: number | null;
      hoogte?: number | null;
      variantSleutel?: string;
    },
  ) => post<{ ok: boolean; item: MediaBestandItem; variant?: MediaBestandItem }>('/api/owner/sitebouwer/media/studio/opslaan', tabContext, invoer),

  mediaMappenLijst: (tabContext: string, siteId: string) =>
    post<{ ok: boolean; mappen: MediaMapItem[] }>('/api/owner/sitebouwer/media/mappen/lijst', tabContext, { siteId }),

  mediaMappenMaken: (tabContext: string, siteId: string, naam: string, bovenMapId: string | null = null) =>
    post<{ ok: boolean; map: MediaMapItem }>('/api/owner/sitebouwer/media/mappen/maken', tabContext, { siteId, naam, bovenMapId }),

  mediaMappenVerwijderen: (tabContext: string, siteId: string, mapId: string) =>
    post<{ ok: boolean }>('/api/owner/sitebouwer/media/mappen/verwijderen', tabContext, { siteId, mapId }),

  mediaVerplaats: (tabContext: string, siteId: string, mediaId: string, mapId: string | null) =>
    post<{ ok: boolean; item: MediaBestandItem }>('/api/owner/sitebouwer/media/verplaats', tabContext, { siteId, mediaId, mapId }),

  mediaVoorraad: (tabContext: string) =>
    post<{ ok: boolean; kaarten: MediaVoorraadKaart[] }>('/api/owner/sitebouwer/media/voorraad', tabContext),

  hulpOverzicht: (tabContext: string, siteId?: string) =>
    post<{ ok: boolean; vragen: Array<Record<string, unknown>> }>('/api/owner/sitebouwer/hulp/overzicht', tabContext, { siteId }),

  inzendingNaarCrm: (tabContext: string, siteId: string, inzendingId: string) =>
    post<{ ok: boolean; inzending: Record<string, unknown> }>(
      '/api/owner/sitebouwer/formulieren/inzendingen/crm-sync',
      tabContext,
      { siteId, inzendingId },
    ),

  // Вітрина товарів та послуг (AANBOD-001)
  aanbodLijst: (tabContext: string, siteId: string) =>
    post<{ ok: boolean; items: AanbodKaartItem[] }>('/api/owner/sitebouwer/aanbod/lijst', tabContext, { siteId }),

  aanbodOpslaan: (
    tabContext: string,
    invoer: {
      siteId: string;
      id?: string;
      slug?: string;
      titel: string;
      samenvatting?: string;
      soort: AanbodSoort;
      prijsCent: number;
      valuta: string;
      bestelDoel: AanbodBestelDoel;
      afspraakSlug?: string;
      actief?: boolean;
      volgorde?: number;
    },
  ) => post<{ ok: boolean; item: AanbodKaartItem }>('/api/owner/sitebouwer/aanbod/opslaan', tabContext, invoer),

  aanbodVerwijderen: (tabContext: string, siteId: string, itemId: string) =>
    post<{ ok: boolean }>('/api/owner/sitebouwer/aanbod/verwijderen', tabContext, { siteId, itemId }),
};

export const hostSiteKlant = {
  actief: (tabContext: string) =>
    post<{
      ok: boolean;
      actief: boolean;
      magBewerken: boolean;
      concept?: HostSiteOntwerp;
      gepubliceerd: HostSiteOntwerp | null;
      revisies?: HostRevisieInfo[];
      status?: 'concept' | 'gepubliceerd';
    }>('/api/sitebouwer/host/actief', tabContext, {}),

  bewaren: (
    tabContext: string,
    invoer: { doc: HostSiteOntwerp; verwachteVersie: number; bron?: 'handmatig' | 'ai'; omschrijving?: string },
  ) =>
    post<{ ok: boolean; concept: HostSiteOntwerp; revisie?: HostRevisieInfo }>(
      '/api/owner/sitebouwer/host/bewaren',
      tabContext,
      invoer,
    ),

  publiceren: (tabContext: string, omschrijving?: string) =>
    post<{ ok: boolean; concept: HostSiteOntwerp; gepubliceerd: HostSiteOntwerp; revisie: HostRevisieInfo }>(
      '/api/owner/sitebouwer/host/publiceren',
      tabContext,
      { omschrijving },
    ),

  herstelRevisie: (tabContext: string, revisieId: string) =>
    post<{ ok: boolean; concept: HostSiteOntwerp; revisie: HostRevisieInfo }>(
      '/api/owner/sitebouwer/host/revisie/herstellen',
      tabContext,
      { revisieId },
    ),

  reset: (tabContext: string, ookPublicatie = false) =>
    post<{ ok: boolean; concept: HostSiteOntwerp; gepubliceerd: HostSiteOntwerp | null; revisie: HostRevisieInfo }>(
      '/api/owner/sitebouwer/host/reset',
      tabContext,
      { ookPublicatie },
    ),

  ai: (
    tabContext: string,
    invoer: {
      opdracht: string;
      paginaSleutel: string;
      doc: HostSiteOntwerp;
      customPaginaId?: string | null;
      geselecteerdSectieId?: string | null;
      geselecteerdElementId?: string | null;
      plaats?: string;
      modus?: 'pagina' | 'widget' | 'thema';
      motorVoorkeur?: 'auto' | 'offline';
      taal: BouwerTaal;
    },
  ) =>
    post<{ ok: boolean; bron: string; samenvatting: string; voorbeeldDoc: HostSiteOntwerp }>(
      '/api/owner/sitebouwer/host/ai',
      tabContext,
      invoer,
    ),
};
