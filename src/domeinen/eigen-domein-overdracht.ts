// DOMEIN-001, Віха 3, частина 3.4 — чисте ядро сторінки підтвердження (параметри адреси, перевірка адреси переходу, сховище вкладки).
// DOMEIN-001, mijlpaal 3, deel 3.4 — zuivere kern van de bevestigingspagina (adresparameters, controle van het doeladres, tabopslag).
import { canoniekDomein } from '../../shared/domein-idna';

const OPSLAG = 'tsv_domein_overdracht_v1';
const GELDIG_MS = 10 * 60 * 1000;
export const KAARTJE_PAD = '/api/owner/domeinen/aanmelden/kaartje';
const WISSEL_PAD = '/api/owner/domeinen/aanmelden/wissel';
export type Overdracht = { host: string; unicode: string; state: string; challenge: string; tot: number };

/** Чисте читання параметрів адреси; лише дійсний власний домен (не tarasevych.com). · Zuiver lezen van de parameters. */
export function overdrachtUitAdres(zoek: string, nu = Date.now()): Overdracht | null {
  const q = new URLSearchParams(zoek);
  const d = canoniekDomein(q.get('domein_overdracht') ?? '');
  const state = q.get('state') ?? '', challenge = q.get('challenge') ?? '';
  if (!d.ok || !/^[A-Za-z0-9_-]{22,64}$/.test(state) || !/^[A-Za-z0-9_-]{43}$/.test(challenge)) return null;
  return { host: d.ascii, unicode: d.unicode, state, challenge, tot: nu + GELDIG_MS };
}

/** Адреса переходу приймається лише на той самий хост і шлях wissel. · Alleen naar wissel op dezelfde host. */
export function veiligeWisselUrl(url: unknown, host: string): string | null {
  try {
    const u = new URL(String(url));
    return u.protocol === 'https:' && u.hostname === host && !u.port && u.pathname === WISSEL_PAD ? u.toString() : null;
  } catch { return null; }
}

/** Параметри зберігаються на 10 хв у цій вкладці (вхід на id.tarasevych.com може змінити адресу). · 10 min in deze tab. */
export function leesOverdracht(): Overdracht | null {
  if (typeof window === 'undefined' || location.hostname !== 'id.tarasevych.com') return null;
  const nieuw = overdrachtUitAdres(location.search);
  try {
    if (nieuw) { sessionStorage.setItem(OPSLAG, JSON.stringify(nieuw)); return nieuw; }
    const o = JSON.parse(sessionStorage.getItem(OPSLAG) || 'null') as Overdracht | null;
    if (o && o.tot > Date.now() && canoniekDomein(o.host).ok) return o;
    sessionStorage.removeItem(OPSLAG);
  } catch { /* geen opslag: alleen de huidige adresregel */ }
  return nieuw;
}
export const vergeetOverdracht = () => { try { sessionStorage.removeItem(OPSLAG); } catch { /* niets */ } };

