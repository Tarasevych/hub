// Client voor de samenhang van instellingen (shared/samenhang.ts). Eén ingang voor alle pagina's: haalSamenhang(plek) en
// voerActieUit(actie) — die laatste roept de BESTAANDE route aan die de server meegaf; client.ts opent bij 403
// STEP_UP_STRONG_REQUIRED zelf «Підтвердіть доступ» en herhaalt het verzoek één keer.
// In de ontwikkeling (?proactief-macket=1 of localStorage «proactief-macket»=1) doet samenhang-mock.ts het werk; in de
// productiebouw valt die tak weg (Vite vervangt import.meta.env.DEV door false).
import { leesSamenhang, veiligeRoute, type SamenhangActie, type SamenhangPlek, type SamenhangUit } from '../../shared/samenhang';

type Macket = { haal: (plek: SamenhangPlek) => Promise<unknown>; actie: (route: string, lichaam: Record<string, unknown>) => Promise<unknown> };
let macket: Macket | null = null;
let macketStapOp: (() => Promise<boolean>) | null = null;
export const zetSamenhangMacket = (m: Macket | null, stapOp: (() => Promise<boolean>) | null = null): void => { macket = m; macketStapOp = stapOp; };

let geladen: Promise<void> | null = null;
function laadMacketIndienGevraagd(): Promise<void> {
  if (geladen) return geladen;
  geladen = (async () => {
    try {
      // @ts-ignore -- import.meta.env komt van Vite
      if (import.meta.env.DEV) {
        if (typeof window === 'undefined' || macket) return;
        const wil = new URLSearchParams(window.location.search).get('proactief-macket') === '1' || window.localStorage.getItem('proactief-macket') === '1';
        if (!wil) return;
        const m = await import('./samenhang-mock');
        const mk = m.maakSamenhangMacket();
        zetSamenhangMacket({ haal: mk.haal, actie: mk.actie }, async () => { mk.bevestigStapOp(); return true; });
      }
    } catch { /* geen Vite: gewoon de server */ }
  })();
  return geladen;
}

export type SamenhangFout = 'GEEN_ROUTE' | 'GEEN_VERBINDING' | 'STEP_UP_STRONG_REQUIRED' | 'ONGELDIG' | string;
export type SamenhangUitkomst<T> = ({ ok: true } & T) | { ok: false; code: SamenhangFout };

function codeUit(e: unknown): SamenhangFout {
  const a = e as { message?: unknown; status?: number; code?: unknown; response?: { data?: { error?: unknown } } };
  if (typeof a?.code === 'string') return a.code;
  if (typeof a?.response?.data?.error === 'string') return a.response.data.error;
  if (a?.status === 404) return 'GEEN_ROUTE';
  if (a?.status === 0 || e instanceof TypeError) return 'GEEN_VERBINDING';
  return typeof a?.message === 'string' && /^[A-Z_]{3,60}$/.test(a.message) ? a.message : 'ONBEKEND';
}

async function context() {
  const { ecosystemTabContext } = await import('../tab-context');
  return { service: 'hub', tabContext: ecosystemTabContext(), sourceOrigin: typeof location !== 'undefined' ? location.origin : '' };
}

export async function haalSamenhang(plek: SamenhangPlek): Promise<SamenhangUitkomst<{ data: SamenhangUit }>> {
  await laadMacketIndienGevraagd();
  try {
    let raw: unknown;
    if (macket) raw = await macket.haal(plek);
    else {
      const { api } = await import('../platform/client');
      raw = (await api.get('/api/owner/proactief/samenhang?plek=' + encodeURIComponent(plek))).data;
    }
    const data = leesSamenhang(raw);
    return data ? { ok: true, data } : { ok: false, code: 'ONGELDIG' };
  } catch (e) { return { ok: false, code: codeUit(e) }; }
}

export async function voerActieUit(actie: SamenhangActie): Promise<SamenhangUitkomst<{ antwoord: unknown }>> {
  if (!veiligeRoute(actie.route)) return { ok: false, code: 'ONGELDIG' };
  await laadMacketIndienGevraagd();
  try {
    if (macket) {
      try { return { ok: true, antwoord: await macket.actie(actie.route, actie.lichaam) }; } catch (e) {
        if (codeUit(e) === 'STEP_UP_STRONG_REQUIRED' && macketStapOp && await macketStapOp()) return { ok: true, antwoord: await macket.actie(actie.route, actie.lichaam) };
        throw e;
      }
    }
    const { api } = await import('../platform/client');
    return { ok: true, antwoord: (await api.post(actie.route, { ...actie.lichaam, ...(await context()) })).data };
  } catch (e) { return { ok: false, code: codeUit(e) }; }
}
