import { api } from '../platform/client';
import { ecosystemTabContext } from '../tab-context';
import { canonicalNavigationUrl, sessieDienst, type CanonicalLang, type TargetService } from '../canoniek-navigatie';
import { zijbalkServerDienst } from '../zijbalk-voorkeuren';
import {
  mrUriNaarRoute,
  parseMrUri,
  type EcosysteemRelatie,
  type EcosysteemRuimte,
} from '../../shared/ecosysteem-uri';

export interface EcosysteemKoppelingItemClient {
  id: string;
  ruimte: EcosysteemRuimte;
  bronUri: string;
  bronDienst: string;
  bronSoort: string;
  bronId: string;
  doelUri: string;
  doelDienst: string;
  doelSoort: string;
  doelId: string;
  relatie: EcosysteemRelatie;
  titel: string;
  richting: 'uitgaand' | 'inkomend';
  tegenpartijUri: string;
  tegenpartijDienst: string;
  tegenpartijSoort: string;
  tegenpartijId: string;
  route: string | null;
  bijgewerktOp: string;
}

export interface LijstKoppelingenUitkomst {
  ok: boolean;
  gesloten?: boolean;
  ruimte?: EcosysteemRuimte;
  uri?: string;
  items: EcosysteemKoppelingItemClient[];
}

function resolveTabContext(tabContext?: string | null): string {
  return typeof tabContext === 'string' && tabContext.trim() ? tabContext : ecosystemTabContext();
}

// P1-26 (QA-004): stuur altijd service + sourceOrigin + tabContext mee, zodat ownerRequireSession ook in de persoonlijke ruimte slaagt.
function resolveAuthVelden(tabContext?: string | null): { service: string; tabContext: string; sourceOrigin: string } {
  return {
    service: zijbalkServerDienst() || sessieDienst(),
    tabContext: resolveTabContext(tabContext),
    sourceOrigin: typeof location !== 'undefined' ? location.origin : '',
  };
}

export async function lijstEcosysteemKoppelingenClient(params: {
  dienst: string;
  soort: string;
  id: string;
  tabContext?: string | null;
  limit?: number;
  signal?: AbortSignal;
}): Promise<LijstKoppelingenUitkomst> {
  const auth = resolveAuthVelden(params.tabContext);
  const res = await api.post(
    '/api/owner/ecosysteem/koppelingen/lijst',
    {
      ...auth,
      dienst: params.dienst,
      soort: params.soort,
      id: params.id,
      ...(params.limit ? { limit: params.limit } : {}),
    },
    { signal: params.signal, achtergrond: true },
  );
  const d = (res?.data ?? {}) as Record<string, unknown>;
  return {
    ok: d.ok === true,
    gesloten: d.gesloten === true,
    ruimte: d.ruimte === 'technisch' ? 'technisch' : d.ruimte === 'prive' ? 'prive' : undefined,
    uri: typeof d.uri === 'string' ? d.uri : undefined,
    items: Array.isArray(d.items) ? (d.items as EcosysteemKoppelingItemClient[]) : [],
  };
}

export async function voegEcosysteemKoppelingToeClient(params: {
  bron: { dienst: string; soort: string; id: string };
  doel: { dienst: string; soort: string; id: string };
  relatie: EcosysteemRelatie;
  titel?: string;
  tabContext?: string | null;
}): Promise<{ ok: boolean; item?: EcosysteemKoppelingItemClient }> {
  const auth = resolveAuthVelden(params.tabContext);
  const res = await api.post('/api/owner/ecosysteem/koppelingen/toevoegen', {
    ...auth,
    bron: params.bron,
    doel: params.doel,
    relatie: params.relatie,
    ...(params.titel ? { titel: params.titel } : {}),
  });
  const d = (res?.data ?? {}) as Record<string, unknown>;
  return {
    ok: d.ok === true,
    item: d.item as EcosysteemKoppelingItemClient | undefined,
  };
}

export async function verwijderEcosysteemKoppelingClient(params: {
  id: string;
  bronUri?: string;
  tabContext?: string | null;
}): Promise<boolean> {
  const auth = resolveAuthVelden(params.tabContext);
  const res = await api.post('/api/owner/ecosysteem/koppelingen/verwijderen', {
    ...auth,
    id: params.id,
    ...(params.bronUri ? { bronUri: params.bronUri } : {}),
  });
  return (res?.data as Record<string, unknown> | undefined)?.ok === true;
}

const DIENST_NAAR_CANONIEK: Readonly<Record<string, { service: TargetService; tab: string }>> = Object.freeze({
  mail: { service: 'mail', tab: '' },
  cloud: { service: 'cloud', tab: '' },
  github: { service: 'github', tab: '' },
  crm: { service: 'crm', tab: '' },
  huis: { service: 'huis', tab: '' },
  ai: { service: 'ai', tab: '' },
  notities: { service: 'hub', tab: 'notes' },
  agenda: { service: 'hub', tab: 'calendar' },
  bord: { service: 'hub', tab: 'tasks' },
  geheugen: { service: 'hub', tab: 'tasks' },
  afstemming: { service: 'api', tab: 'afstemming' },
});

export function veiligKoppelingDoelUrl(uri: string, lang: CanonicalLang): string | null {
  const delen = parseMrUri(uri);
  if (!delen) return null;
  const doel = DIENST_NAAR_CANONIEK[delen.dienst];
  if (doel) {
    try {
      const basis = canonicalNavigationUrl(doel.service, doel.tab, lang);
      const url = new URL(basis, typeof window !== 'undefined' ? window.location.origin : 'https://hub.tarasevych.com');
      url.searchParams.set('bron', delen.id);
      url.searchParams.set('soort', delen.soort);
      return url.toString();
    } catch {
      // val terug op relatief pad
    }
  }
  return mrUriNaarRoute(uri);
}
