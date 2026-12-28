// Punt 4 van de eigenaar (audit 19.10.2026): «Не показуй здогад „встановлюється оновлення“, якщо сайт цього не знає. Якщо справді
// йде розгортання — це можна перевірити фактом». Dit bestand is die controle, en niets meer:
//
//  - admin.* (eigenaar): POST /api/owner/uitrol/live geeft de LOPENDE run (backend/uitrol-goedkeuring.ts). Alleen staat 'bezig'
//    betekent «іде встановлення версії X, крок Y» (shared/foutuitleg.ts: uitrolFeitUitLive).
//  - elke andere host: die route is daar niet van deze gebruiker. Dan weet de site het NIET en zwijgt de plakkaat erover; wat wél
//    een feit is, is de versie die /api/version noemt (voor en na de storing: uitrolFeitUitVersie).
//
// Rechtstreeks met fetch, nooit via platform/client.ts: deze controle mag de storingsmelding zelf niet als nieuwe poging tellen.
import { dienstVanHostnaam, uitrolFeitUitLive, uitrolFeitUitVersie, type UitrolFeit } from '../../shared/dienst-hostnaam';

const TIJDSLIMIET_MS = 4_000;
const ACTIEF_FEIT_SLEUTEL = 'mr-actief-uitrol-feit';
const ACTIEF_FEIT_TTL_MS = 180_000;
let geheugenActiefFeit: { feit: UitrolFeit; ts: number } | null = null;

/** Onthoudt of wist het laatst gemeten lopende uitrolfeit voor snelle 502/NETWORK_ERROR-terugval tijdens systemctl restart. */
export function onthoudActieveUitrolFeit(info: {
  staat?: string;
  versie?: string;
  stap?: string;
  sub?: string;
  pct?: number;
  uk?: string;
  nl?: string;
} | null): void {
  if (!info || info.staat !== 'bezig' || !info.versie) {
    geheugenActiefFeit = null;
    try { typeof sessionStorage !== 'undefined' && sessionStorage.removeItem(ACTIEF_FEIT_SLEUTEL); } catch { /* privé */ }
    return;
  }
  const stapNu = String(info.sub || info.stap || ((info.pct ?? 0) >= 90 ? 'overschakelen' : 'installeren'));
  const opgeslagen = {
    ts: Date.now(),
    feit: {
      actief: true,
      versie: String(info.versie),
      stap: stapNu,
      stapUk: String(info.uk || ''),
      stapNl: String(info.nl || ''),
      pct: typeof info.pct === 'number' && Number.isFinite(info.pct) ? info.pct : undefined,
      bron: 'actieve-uitrol-cache',
    } satisfies UitrolFeit,
  };
  geheugenActiefFeit = opgeslagen;
  try { typeof sessionStorage !== 'undefined' && sessionStorage.setItem(ACTIEF_FEIT_SLEUTEL, JSON.stringify(opgeslagen)); } catch { /* privé */ }
}

/** Leest een nog vers gecacht actief uitrolfeit (TTL 3 min) of geeft null terug. */
export function leesActiefUitrolFeit(nu = Date.now()): UitrolFeit | null {
  if (geheugenActiefFeit) {
    if (nu - geheugenActiefFeit.ts <= ACTIEF_FEIT_TTL_MS) return geheugenActiefFeit.feit;
    geheugenActiefFeit = null;
  }
  try {
    if (typeof sessionStorage === 'undefined') return null;
    const raw = sessionStorage.getItem(ACTIEF_FEIT_SLEUTEL);
    if (!raw) return null;
    const obj = JSON.parse(raw) as { ts?: number; feit?: UitrolFeit } | null;
    if (!obj || typeof obj.ts !== 'number' || !obj.feit || nu - obj.ts > ACTIEF_FEIT_TTL_MS) {
      sessionStorage.removeItem(ACTIEF_FEIT_SLEUTEL);
      return null;
    }
    return obj.feit;
  } catch {
    return null;
  }
}

async function vraag(url: string, methode: 'GET' | 'POST'): Promise<unknown | null> {
  const afbreken = new AbortController();
  const klok = window.setTimeout(() => afbreken.abort(), TIJDSLIMIET_MS);
  try {
    const r = await fetch(url, {
      method: methode, credentials: 'same-origin', cache: 'no-store', signal: afbreken.signal,
      headers: methode === 'POST' ? { 'Content-Type': 'application/json', Accept: 'application/json' } : { Accept: 'application/json' },
      body: methode === 'POST' ? '{}' : undefined,
    });
    if (!r.ok) return null; // 401/403 = deze gebruiker mag de uitrolstand niet zien → de site WEET het niet
    return await r.json();
  } catch { return null; } finally { window.clearTimeout(klok); }
}

/** De versie die het draaiende proces zelf noemt (/api/version), of '' als dat nu niet lukt. */
export async function draaiendeVersie(): Promise<string> {
  const v = await vraag('/api/version', 'GET');
  return String((v as { versie?: unknown } | null)?.versie || '');
}

/**
 * Een GEMETEN uitrolstand, of null als de site het niet weet.
 * @param versieVoor de versie die vóór de storing draaide (uit de versie-poll); maakt «nieuwe versie geïnstalleerd» een feit.
 */
export async function uitrolFeit(versieVoor = ''): Promise<UitrolFeit | null> {
  if (typeof window === 'undefined') return null;
  if (dienstVanHostnaam(location.hostname) === 'admin') {
    const live = await vraag('/api/owner/uitrol/live', 'POST');
    const feit = uitrolFeitUitLive(live);
    if (feit) {
      if (feit.actief) onthoudActieveUitrolFeit({ staat: 'bezig', versie: feit.versie, stap: feit.stap, pct: feit.pct, uk: feit.stapUk, nl: feit.stapNl });
      else onthoudActieveUitrolFeit(null);
      return feit;
    }
  }
  const gecacht = leesActiefUitrolFeit();
  const nu = await draaiendeVersie();
  const versieFeit = uitrolFeitUitVersie(versieVoor, nu);
  if (versieFeit && !(gecacht && (gecacht.pct ?? 0) >= 85)) return versieFeit;
  if (gecacht) return gecacht;
  return versieFeit;
}
