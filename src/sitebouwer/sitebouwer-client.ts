// SITEBOUWER-005 — повний клієнт API конструктора `/api/owner/sitebouwer/*` із підтримкою tabContext.
import { api } from '../platform/client';
import type { AanbodBestelDoel, AanbodKaartItem, AanbodSoort } from '../../shared/sitebouwer-aanbod-model';
import type { SiteAiVoorstel } from '../../shared/sitebouwer-ai-wijziging';
import type { SiteAutomatisering } from '../../shared/sitebouwer-automatiseringen';
import type { BlogBericht } from '../../shared/sitebouwer-blog-en-formulieren-v2';
import type {
  CmsCollectie,
  CmsItem,
  FormulierInzending,
  SiteFormulierSchema,
} from '../../shared/sitebouwer-cms';
import type { MeertaligConfig } from '../../shared/sitebouwer-meertalig';
import type { MerkSysteemTokens } from '../../shared/sitebouwer-merk';
import type { FocalPoint, FotoBewerkingSpec } from '../../shared/sitebouwer-fotostudio-en-geo';
import type {
  BouwerTaal,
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
import type { MediaBestandItem, MediaVoorraadKaart } from '../../backend/sitebouwer-media';
import type {
  HostRevisieInfo,
  HostSiteOntwerp,
} from '../../shared/sitebouwer-host-model';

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
    post<{ ok: boolean; doc: SiteDocument; revisies: SiteRevisieInfo[] }>('/api/owner/sitebouwer/site/laden', tabContext, { siteId }),

  bewaarSiteMeta: (
    tabContext: string,
    invoer: {
      siteId: string;
      verwachteVersie: number;
      titel?: string;
      beschrijving?: string;
      slug?: string;
      taal?: BouwerTaal;
      thema?: SiteThemaTokens;
      merkSysteem?: MerkSysteemTokens;
      talen?: MeertaligConfig;
    },
  ) => post<{ ok: boolean; site: SiteMeta }>('/api/owner/sitebouwer/site/bewaren', tabContext, invoer),

  bewaarPagina: (
    tabContext: string,
    invoer: {
      siteId: string;
      paginaId: string;
      verwachteVersie: number;
      titel?: string;
      pad?: string;
      seo?: SitePagina['seo'];
      seoUitgebreid?: SitePagina['seoUitgebreid'];
      lightboxen?: SitePagina['lightboxen'];
      toegang?: SitePagina['toegang'];
      secties: SiteSectie[];
      bron?: 'handmatig' | 'ai';
    },
  ) => post<{ ok: boolean; pagina: SitePagina; revisie?: SiteRevisieInfo | null }>('/api/owner/sitebouwer/pagina/bewaren', tabContext, invoer),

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

  // Formulieren v4 (Stage 2)
  formulierenOverzicht: (tabContext: string, siteId: string) =>
    post<{ ok: boolean; formulieren: SiteFormulierSchema[] }>('/api/owner/sitebouwer/formulieren/overzicht', tabContext, { siteId }),

  inzendingenOverzicht: (tabContext: string, siteId: string, formulierId?: string) =>
    post<{ ok: boolean; inzendingen: FormulierInzending[] }>('/api/owner/sitebouwer/formulieren/inzendingen/overzicht', tabContext, { siteId, formulierId }),

  // Vitrine / SEO / Domeinen / Redirects (Stage 3)
  vitrineOverzicht: (tabContext: string, siteId: string) =>
    post<{
      ok: boolean;
      redirects: RedirectRegel[];
      domeinen: DomeinKoppeling[];
      instellingen?: {
        aangepasteCode: { head?: string; bodyStart?: string; bodyEnd?: string };
        robotsTxt: string;
        privacyInstellingen: { analyticsAan: boolean; dntRespecteren: boolean };
      };
    }>('/api/owner/sitebouwer/vitrine/overzicht', tabContext, { siteId }),

  blogOverzicht: (tabContext: string, siteId: string) =>
    post<{ ok: boolean; berichten: BlogBericht[] }>('/api/owner/sitebouwer/cms/blog/overzicht', tabContext, { siteId }),

  automatiseringenOverzicht: (tabContext: string, siteId: string) =>
    post<{ ok: boolean; automatiseringen: SiteAutomatisering[] }>('/api/owner/sitebouwer/automatiseringen/overzicht', tabContext, { siteId }),

  vitrineSeoOptimaliseren: (tabContext: string, invoer: { siteId: string; paginaId: string; pagina?: SitePagina; taal?: BouwerTaal; toepassen?: boolean; opslaan?: boolean }) =>
    post<{ ok: boolean; voorstellen: SeoVoorstel[]; toegepastAantal: number; pagina: SitePagina }>('/api/owner/sitebouwer/vitrine/seo/optimaliseren', tabContext, invoer),

  // Werkblad v3 brug (Stage 3)
  werkbladSectieSturen: (tabContext: string, sectie: SiteSectie) =>
    post<{ ok: boolean; blok: BlokInhoud }>('/api/owner/sitebouwer/werkblad/sectie-sturen', tabContext, { sectie }),

  werkbladBlokImporteren: (tabContext: string, blok: BlokInhoud, taal: BouwerTaal) =>
    post<{ ok: boolean; sectie: SiteSectie }>('/api/owner/sitebouwer/werkblad/blok-importeren', tabContext, { blok, taal }),

  // Media (Stage 4)
  mediaLijst: (tabContext: string, siteId: string) =>
    post<{ ok: boolean; items: MediaBestandItem[]; totaalBytes: number; maxBytes: number; maxAantal: number; mappen?: string[] }>('/api/owner/sitebouwer/media/lijst', tabContext, { siteId }),

  mediaMapAanmaken: (tabContext: string, siteId: string, mapPad: string) =>
    post<{ ok: boolean; mappen: string[]; mapPad: string }>('/api/owner/sitebouwer/media/map-aanmaken', tabContext, { siteId, mapPad }),

  mediaUploaden: (
    tabContext: string,
    invoer: {
      siteId: string;
      bestandsnaam: string;
      dataBase64: string;
      altTekst?: string;
      breedte?: number | null;
      hoogte?: number | null;
      mapPad?: string;
      tags?: string[];
      focalPoint?: FocalPoint;
      bewerkingen?: FotoBewerkingSpec;
    },
  ) => post<{ ok: boolean; item: MediaBestandItem }>('/api/owner/sitebouwer/media/uploaden', tabContext, invoer),

  mediaBijwerken: (
    tabContext: string,
    invoer: {
      siteId: string;
      mediaId: string;
      altTekst?: string;
      mapPad?: string;
      tags?: string[];
      focalPoint?: FocalPoint;
      bewerkingen?: FotoBewerkingSpec;
    },
  ) => post<{ ok: boolean; item: MediaBestandItem }>('/api/owner/sitebouwer/media/bijwerken', tabContext, invoer),

  mediaNaarPrullenbak: (tabContext: string, siteId: string, mediaId: string) =>
    post<{ ok: boolean; item: MediaBestandItem }>('/api/owner/sitebouwer/media/prullenbak', tabContext, { siteId, mediaId }),

  mediaHerstellen: (tabContext: string, siteId: string, mediaId: string) =>
    post<{ ok: boolean; item: MediaBestandItem }>('/api/owner/sitebouwer/media/herstellen', tabContext, { siteId, mediaId }),

  mediaPrullenbakLegen: (tabContext: string, siteId: string) =>
    post<{ ok: boolean; verwijderdAantal: number }>('/api/owner/sitebouwer/media/prullenbak/legen', tabContext, { siteId }),

  mediaVerwijderen: (tabContext: string, siteId: string, mediaId: string) =>
    post<{ ok: boolean }>('/api/owner/sitebouwer/media/verwijderen', tabContext, { siteId, mediaId }),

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
