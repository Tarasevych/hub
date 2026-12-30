// Легке спільне ядро для визначення служби за назвою хоста, кодів помилок читання файлів і фактів розгортання без важких довідників (170 КБ).
// Lichtgewicht hulpfuncties voor koude start; volledige her-export vanuit shared/foutuitleg.ts.

export function dienstVanHostnaam(hostnaam: string): string {
  const eerste = String(hostnaam || '')
    .toLowerCase()
    .split(':')[0]
    .split('.')[0];
  if (eerste === 'id') return 'identity';
  return ['mail', 'hub', 'admin', 'mcp', 'identity', 'cloud', 'github', 'ai', 'huis', 'api', 'crm', 'connect'].includes(eerste)
    ? eerste
    : 'hub';
}

export type UitrolFeit = {
  actief: boolean;
  versie?: string;
  stapUk?: string;
  stapNl?: string;
  stap?: string;
  pct?: number;
  bron?: string;
};

export const BESTAND_LEZEN = 'BESTAND_LEZEN';
const BESTAND_SCHEIDING = '|';

export function isBestandLeesfout(code: string): boolean {
  return String(code || '').startsWith(`${BESTAND_LEZEN}${BESTAND_SCHEIDING}`);
}

export function bestandLeesNaam(code: string): string {
  return isBestandLeesfout(code) ? String(code).slice(BESTAND_LEZEN.length + 1).trim() : '';
}

export function bestandFoutNaam(oorzaak: unknown): string {
  const v = oorzaak as { name?: unknown; message?: unknown } | null;
  const naam = String(v?.name || '').trim();
  if (naam && naam !== 'Error') return naam;
  const code = String(v?.message || '').trim();
  return isBestandLeesfout(code) ? bestandLeesNaam(code) : '';
}

export function bestandLeesfoutCode(oorzaak: unknown): string {
  const code = String((oorzaak as { message?: unknown } | null)?.message || '').trim();
  if (isBestandLeesfout(code)) return code;
  return `${BESTAND_LEZEN}${BESTAND_SCHEIDING}${bestandFoutNaam(oorzaak) || 'DOMException'}`;
}

export function uitrolFeitUitLive(antwoord: unknown): UitrolFeit | null {
  const run = (antwoord as { run?: { staat?: string; versie?: string; stap?: string; uk?: string; nl?: string; pct?: number } } | null)?.run;
  if (!run || typeof run !== 'object') return null;
  if (run.staat !== 'bezig') return { actief: false, versie: String(run.versie || ''), bron: 'POST /api/owner/uitrol/live' };
  return {
    actief: true,
    versie: String(run.versie || ''),
    stap: String(run.stap || ''),
    stapUk: String(run.uk || ''),
    stapNl: String(run.nl || ''),
    pct: Number.isFinite(Number(run.pct)) ? Number(run.pct) : undefined,
    bron: 'POST /api/owner/uitrol/live',
  };
}

export function uitrolFeitUitVersie(voor: string, nu: string): UitrolFeit | null {
  if (!nu || !voor || voor === nu) return null;
  return { actief: false, versie: nu, bron: 'GET /api/version' };
}
