// PROACTIEF-002 (10.12.2026) — zuivere regel «накладки в календарі» (Proactieve AI-assistent).
// Rekent alleen met tijden (ms sinds 1970). Een overlap is exacte rekenkunde: geen motor hoeft hier iets te «begrijpen»,
// daarom gaan agendagegevens nooit naar Ollama of een externe AI (data-minimalisatie).
import type { AnalysePakket, AnalyseUitslag } from '../../shared/proactief/model';

export type Tijdvak = { id: string; start: number; einde: number; titel?: string };
const MIN = 60_000;

/** Alle paren die elkaar minstens 1 minuut overlappen (ongeldige tijden doen niet mee). */
export function overlappen(lijst: readonly Tijdvak[]): { a: string; b: string; minuten: number }[] {
  const geldig = lijst.filter((g) => Number.isFinite(g.start) && Number.isFinite(g.einde) && g.einde > g.start).slice().sort((x, y) => x.start - y.start || x.id.localeCompare(y.id));
  const uit: { a: string; b: string; minuten: number }[] = [];
  for (let i = 0; i < geldig.length; i += 1) {
    for (let j = i + 1; j < geldig.length && geldig[j].start < geldig[i].einde; j += 1) {
      const minuten = Math.floor((Math.min(geldig[i].einde, geldig[j].einde) - geldig[j].start) / MIN);
      if (minuten >= 1) uit.push({ a: geldig[i].id, b: geldig[j].id, minuten });
    }
  }
  return uit;
}

export function analyseerOverlap(pakket: Extract<AnalysePakket, { soort: 'agenda-overlap' }>): Extract<AnalyseUitslag, { soort: 'agenda-overlap' }> {
  return { soort: 'agenda-overlap', overlappen: overlappen(pakket.gebeurtenissen) };
}

/**
 * Een vrij tijdvak van dezelfde duur voor «verplaatsen», op dezelfde dag: het eerste moment na het einde van «na» waarop het hele
 * tijdvak vrij is, in stappen van 15 minuten, binnen [dagStart, dagEinde). null als er geen plek is (dan stelt de assistent niets voor).
 */
export function vrijTijdvak(lijst: readonly Tijdvak[], teVerplaatsen: Tijdvak, na: Tijdvak, dagStart: number, dagEinde: number): { start: number; einde: number } | null {
  const duur = teVerplaatsen.einde - teVerplaatsen.start;
  if (!(duur > 0)) return null;
  const anderen = lijst.filter((g) => g.id !== teVerplaatsen.id && g.einde > g.start);
  const stap = 15 * MIN;
  let start = Math.ceil(Math.max(na.einde, dagStart) / stap) * stap;
  for (let n = 0; n < 96 && start + duur <= dagEinde; n += 1, start += stap) {
    const einde = start + duur;
    if (!anderen.some((g) => g.start < einde && start < g.einde)) return { start, einde };
  }
  return null;
}
