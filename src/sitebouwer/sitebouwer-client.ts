// SITEBOUWER-001 (Етап 1) — клієнт API конструктора `/api/owner/sitebouwer/*` із підтримкою tabContext.
import { api } from '../platform/client';
import type { SiteAiVoorstel } from '../../shared/sitebouwer-ai-patch';
import type {
  BouwerTaal,
  SiteDocument,
  SiteMeta,
  SitePagina,
  SiteRevisieInfo,
  SiteSectie,
  SiteThemaTokens,
} from '../../shared/sitebouwer-model';
import type { SiteSamenvatting } from '../../backend/sitebouwer-opslag';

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
    invoer: { titel: string; slug?: string; sjabloonId?: 'leeg' | 'zakelijk' | 'portfolio' | 'product'; merkId?: string; taal?: BouwerTaal },
  ) => post<{ ok: boolean; doc: SiteDocument }>('/api/owner/sitebouwer/site/maken', tabContext, invoer),

  laadSite: (tabContext: string, siteId: string) =>
    post<{ ok: boolean; doc: SiteDocument; revisies: SiteRevisieInfo[] }>('/api/owner/sitebouwer/site/laden', tabContext, { siteId }),

  bewaarSiteMeta: (
    tabContext: string,
    invoer: { siteId: string; verwachteVersie: number; titel?: string; beschrijving?: string; slug?: string; taal?: BouwerTaal; thema?: SiteThemaTokens },
  ) => post<{ ok: boolean; site: SiteMeta }>('/api/owner/sitebouwer/site/bewaren', tabContext, invoer),

  bewaarPagina: (
    tabContext: string,
    invoer: { siteId: string; paginaId: string; verwachteVersie: number; titel?: string; pad?: string; seo?: SitePagina['seo']; secties: SiteSectie[]; bron?: 'handmatig' | 'ai' },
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
};
