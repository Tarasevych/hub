import { api } from '../platform/client';
import type {
  GefedereerdeTaak,
  TaakBronOverzichtStatus,
  TaakBronSoort,
  TaakMutatieActie,
  TaakPrioriteitNorm,
  TaakStatusNorm,
} from '../../shared/taken-federatie-model';

const HOST_NAAR_DIENST: Readonly<Record<string, string>> = {
  hub: 'hub',
  ai: 'ai',
  mail: 'mail',
  cloud: 'cloud',
  github: 'github',
  crm: 'crm',
  huis: 'huis',
  id: 'identity',
  identity: 'identity',
  api: 'api',
  admin: 'admin',
  mcp: 'mcp',
};

function dienstUitLocatie(): string {
  try {
    const w = typeof window !== 'undefined'
      ? (window as Window & { __TSV_CANONICAL_SERVICE__?: { resolve?: () => { service?: string } } })
      : undefined;
    const resolved = w?.__TSV_CANONICAL_SERVICE__?.resolve?.()?.service;
    if (resolved) return resolved;
    const host = typeof location !== 'undefined' ? String(location.hostname || '').toLowerCase() : '';
    const sub = host.split('.')[0] || '';
    return HOST_NAAR_DIENST[sub] || 'hub';
  } catch {
    return 'hub';
  }
}

function leesTabContext(): string {
  try {
    if (typeof window !== 'undefined' && typeof window.name === 'string' && window.name.startsWith('tarasevych-tab:')) {
      const id = window.name.slice('tarasevych-tab:'.length).split('|')[0];
      if (/^[a-f0-9]{48}$/.test(id)) return id;
    }
    if (typeof sessionStorage !== 'undefined') {
      const a = sessionStorage.getItem('tsv-canonical-tab-v1') || sessionStorage.getItem('tsv_tab_context_id');
      if (a && a.trim()) return a.trim();
    }
    if (typeof document !== 'undefined' && typeof document.cookie === 'string') {
      const deel = document.cookie.split('; ').find((s) => s.startsWith('tsv_tab_ctx='));
      const val = deel ? decodeURIComponent(deel.slice('tsv_tab_ctx='.length)) : '';
      if (val) return val;
    }
  } catch { /* geen opslag */ }
  return '';
}

export function contextPayload(tabContext?: string | null): {
  service: string;
  tabContext: string;
  sourceOrigin: string;
} {
  const tab = tabContext && tabContext.trim() ? tabContext.trim() : leesTabContext();
  return {
    service: dienstUitLocatie(),
    tabContext: tab,
    sourceOrigin: typeof location !== 'undefined' ? location.origin : '',
  };
}

export interface TakenOverzichtAntwoord {
  ok: boolean;
  versie: number;
  items: GefedereerdeTaak[];
  bronnenStatus: TaakBronOverzichtStatus[];
  totaal: number;
  afgerondAantal: number;
  bijgewerktOp: string;
}

export interface TakenMutatieInvoer {
  bron: TaakBronSoort;
  actie: TaakMutatieActie;
  externId?: string;
  uri?: string;
  titel?: string;
  beschrijving?: string;
  status?: TaakStatusNorm;
  prioriteit?: TaakPrioriteitNorm;
  vervalOp?: string | null;
  begin?: string;
  einde?: string;
  agendaId?: string;
  caldavAccountId?: string;
  caldavAgendaUrl?: string;
  verwachteHash?: string | null;
  verwachteSha256?: string | null;
  huidigeTekst?: string | null;
  reactieTekst?: string | null;
  tabContext?: string | null;
  meta?: Record<string, unknown>;
}

export async function haalTakenFederatieOverzicht(params: {
  bronnen?: TaakBronSoort[];
  statussen?: TaakStatusNorm[];
  zoek?: string;
  inclusiefAfgerond?: boolean;
  tabContext?: string | null;
  signal?: AbortSignal;
}): Promise<TakenOverzichtAntwoord> {
  const res = await api.post(
    '/api/owner/taken/federatie/overzicht',
    {
      ...contextPayload(params.tabContext),
      ...(params.bronnen ? { bronnen: params.bronnen } : {}),
      ...(params.statussen ? { statussen: params.statussen } : {}),
      ...(params.zoek ? { zoek: params.zoek } : {}),
      ...(params.inclusiefAfgerond !== undefined
        ? { inclusiefAfgerond: params.inclusiefAfgerond }
        : {}),
    },
    { signal: params.signal },
  );
  const d = (res?.data ?? {}) as Record<string, unknown>;
  return {
    ok: Boolean(d.ok),
    versie: Number(d.versie ?? 1),
    items: Array.isArray(d.items) ? (d.items as GefedereerdeTaak[]) : [],
    bronnenStatus: Array.isArray(d.bronnenStatus)
      ? (d.bronnenStatus as TaakBronOverzichtStatus[])
      : [],
    totaal: Number(d.totaal ?? 0),
    afgerondAantal: Number(d.afgerondAantal ?? 0),
    bijgewerktOp: String(d.bijgewerktOp ?? ''),
  };
}

export async function muteerGefedereerdeTaak(
  invoer: TakenMutatieInvoer,
): Promise<{
  ok: boolean;
  taak?: GefedereerdeTaak;
  eventId?: string;
  eventUri?: string;
  error?: string;
}> {
  const res = await api.post('/api/owner/taken/federatie/muteren', {
    ...invoer,
    ...contextPayload(invoer.tabContext),
  });
  const d = (res?.data ?? {}) as Record<string, unknown>;
  return {
    ok: Boolean(d.ok),
    taak: d.taak as GefedereerdeTaak | undefined,
    eventId: typeof d.eventId === 'string' ? d.eventId : undefined,
    eventUri: typeof d.eventUri === 'string' ? d.eventUri : undefined,
    error: typeof d.error === 'string' ? d.error : undefined,
  };
}
