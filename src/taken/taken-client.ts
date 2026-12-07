import { api } from '../platform/client';
import type {
  GefedereerdeTaak,
  TaakBronOverzichtStatus,
  TaakBronSoort,
  TaakMutatieActie,
  TaakPrioriteitNorm,
  TaakStatusNorm,
} from '../../shared/taken-federatie-model';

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
      ...(params.bronnen ? { bronnen: params.bronnen } : {}),
      ...(params.statussen ? { statussen: params.statussen } : {}),
      ...(params.zoek ? { zoek: params.zoek } : {}),
      ...(params.inclusiefAfgerond !== undefined
        ? { inclusiefAfgerond: params.inclusiefAfgerond }
        : {}),
      ...(params.tabContext ? { tabContext: params.tabContext } : {}),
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
  const res = await api.post('/api/owner/taken/federatie/muteren', invoer);
  const d = (res?.data ?? {}) as Record<string, unknown>;
  return {
    ok: Boolean(d.ok),
    taak: d.taak as GefedereerdeTaak | undefined,
    eventId: typeof d.eventId === 'string' ? d.eventId : undefined,
    eventUri: typeof d.eventUri === 'string' ? d.eventUri : undefined,
    error: typeof d.error === 'string' ? d.error : undefined,
  };
}
