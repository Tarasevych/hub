// PROACTIEF-002 (10.12.2026) — bronnen «календар» voor de Proactieve AI-assistent: ALLEEN de bestaande spiegels.
//   • Google: de spiegel google_suite_calendar_events_v1 (backend/agenda-spiegel.ts, gevuld door googleSuiteSyncCron);
//   • ICS/CalDAV: app.agenda_externe_gebeurtenis (zelfde agendaItems()).
// Geen aanroep naar buiten bij het lezen. Bron-id's: «agenda:google» en «agenda:extern».
import { agendaItems } from '../agenda-spiegel';
import type { AgendaItem } from '../../shared/agenda-model';
import type { ProactiefBron } from '../../shared/proactief/contract';

export type AgendaVak = { id: string; start: number; einde: number; titel: string; bron: 'agenda:google' | 'agenda:extern'; agendaId: string; schrijfbaar: boolean; etag: string };

type AgendaDeps = { items: (userId: string) => Promise<AgendaItem[]> };
const echt: AgendaDeps = { items: async (userId) => (await agendaItems(userId, { schrijfbaar: true })).items };
let deps: AgendaDeps = echt;
/** Alleen voor tests. */
export function zetAgendaDeps(d: Partial<AgendaDeps> | null): void { deps = d ? { ...echt, ...d } : echt; }

const tijd = (s: string): number => (/^\d{4}-\d{2}-\d{2}$/.test(s) ? NaN : Date.parse(s));

/** Afspraken met een echte tijd (geen hele dag, niet geannuleerd) binnen [van, tot). */
export async function agendaVakken(userId: string, van: number, tot: number): Promise<AgendaVak[]> {
  const items = await deps.items(userId).catch(() => [] as AgendaItem[]);
  return items
    .filter((i) => !i.heleDag && i.status !== 'cancelled')
    .map((i) => ({ id: i.id, start: tijd(i.begin), einde: tijd(i.einde), titel: String(i.titel || '').slice(0, 200), bron: (i.bron === 'google' ? 'agenda:google' : 'agenda:extern') as AgendaVak['bron'], agendaId: i.agendaId, schrijfbaar: i.schrijfbaar === true, etag: i.etag || '' }))
    .filter((v) => Number.isFinite(v.start) && Number.isFinite(v.einde) && v.einde > v.start && v.einde > van && v.start < tot);
}

export async function agendaBronnen(userId: string): Promise<ProactiefBron[]> {
  const items = await deps.items(userId).catch(() => [] as AgendaItem[]);
  const google = items.some((i) => i.bron === 'google');
  const extern = items.some((i) => i.bron !== 'google');
  return [
    { id: 'agenda:google', soort: 'agenda', label: 'Google Calendar', bruikbaar: google, ...(google ? {} : { reden: ['Календар Google не підключено або ще не синхронізовано.', 'Google Agenda is niet gekoppeld of nog niet gesynchroniseerd.'] as const }) },
    { id: 'agenda:extern', soort: 'agenda', label: 'ICS / CalDAV', bruikbaar: extern, ...(extern ? {} : { reden: ['Немає підписок ICS чи CalDAV.', 'Geen ICS- of CalDAV-abonnementen.'] as const }) },
  ];
}
