// Eén aanroep voor «sleutel opnieuw uitgeven» (POST /api/mcp/tokens/vernieuwen, met step-up): de knop op de sleutelpagina en de
// samenhangmelding gebruiken precies deze route, met dezelfde body { id, termijn } en dezelfde foutteksten.
// Перевипуск ключа: кнопка на сторінці ключів і сповіщення про конфлікт викликають один і той самий маршрут сервера.
import type { Taal } from '../../shared/toestemming-termijn';

export type VernieuwdeSleutel = { vervangen: string; token: { id: string; name: string; expiresAt: string | null; token: string } };

/** Leest het antwoord van de server: { ok, vervangen, token: { …, expiresAt: string|null, token } }. Iets anders → null. */
export function leesVernieuwd(raw: unknown): VernieuwdeSleutel | null {
  const r = raw as { ok?: unknown; vervangen?: unknown; token?: { id?: unknown; name?: unknown; expiresAt?: unknown; token?: unknown } } | null;
  const t = r?.token;
  if (!r || r.ok === false || !t || typeof t.token !== 'string' || !t.token) return null;
  const einde = t.expiresAt === null ? null : typeof t.expiresAt === 'string' && Number.isFinite(Date.parse(t.expiresAt)) ? t.expiresAt : undefined;
  if (einde === undefined) return null;
  return { vervangen: String(r.vervangen ?? ''), token: { id: String(t.id ?? ''), name: String(t.name ?? ''), expiresAt: einde, token: t.token } };
}

const FOUTEN: Record<string, readonly [string, string]> = {
  TERMIJN_KEUZE_NODIG: ['Оберіть строк дії нового ключа — стару дію не змінено.', 'Kies hoe lang de nieuwe sleutel geldt — er is niets gewijzigd.'],
  TERMIJN_ONGELDIG: ['Сервер не приймає такий строк. Нічого не змінено.', 'De server aanvaardt deze termijn niet. Er is niets gewijzigd.'],
  TOKEN_NOT_FOUND: ['Цього ключа вже немає або він відкликаний. Оновіть список.', 'Deze sleutel bestaat niet meer of is ingetrokken. Ververs de lijst.'],
  RUIMTE_ANDERS: ['Ключ належить іншому простору (звичайний чи технічний). Перемкніть простір і спробуйте ще раз.', 'De sleutel hoort bij een andere ruimte (gewoon of technisch). Wissel van ruimte en probeer opnieuw.'],
  JOURNAAL_NIET_BESCHIKBAAR: ['Журнал зараз недоступний, тому ключ не перевипущено: старий далі працює. Спробуйте за хвилину.', 'Het journaal is nu niet bereikbaar, dus er is niets vernieuwd: de oude sleutel werkt nog. Probeer het over een minuut opnieuw.'],
  STEP_UP_STRONG_REQUIRED: ['Ключ не перевипущено: вхід не підтверджено.', 'Sleutel niet vernieuwd: de aanmelding is niet bevestigd.'],
};
export const foutSleutelVernieuwen = (code: string, taal: Taal): string | null => { const t = FOUTEN[code]; return t ? t[taal === 'uk' ? 0 : 1] : null; };

export function codeVanFout(e: unknown): string {
  const a = e as { code?: unknown; status?: number; response?: { data?: { error?: unknown } }; message?: unknown };
  if (typeof a?.response?.data?.error === 'string') return a.response.data.error;
  if (typeof a?.code === 'string') return a.code;
  return typeof a?.message === 'string' && /^[A-Z_]{3,60}$/.test(a.message) ? a.message : a?.status ? 'HTTP_' + a.status : 'ONBEKEND';
}

export async function vernieuwSleutel(id: string, termijn: string, ruimte?: 'prive' | 'technisch'): Promise<{ ok: true; data: VernieuwdeSleutel } | { ok: false; code: string }> {
  try {
    const { api } = await import('../platform/client');
    const { sessionBody } = await import('../agenten-gegevens');
    const r = await api.post('/api/mcp/tokens/vernieuwen', { ...sessionBody(), id, termijn, ...(ruimte ? { ruimte } : {}) });
    const data = leesVernieuwd(r.data);
    return data ? { ok: true, data } : { ok: false, code: 'ONGELDIG' };
  } catch (e) { return { ok: false, code: codeVanFout(e) }; }
}
