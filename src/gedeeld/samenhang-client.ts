// Client voor de samenhang van instellingen (shared/samenhang.ts). Eén ingang voor alle pagina's: haalSamenhang(plek) en
// voerActieUit(actie) — die laatste roept de BESTAANDE route aan die de server meegaf; client.ts opent bij 403
// STEP_UP_STRONG_REQUIRED zelf «Підтвердіть доступ» en herhaalt het verzoek één keer.
// De server levert GET /api/owner/proactief/samenhang?plek= echt (SAMENHANG-002); er is geen macket meer in de app. Tests en schermafdrukken
// zetten een proefserver met zetSamenhangMacket (tests/eenheid/hulp/samenhang-server.ts).
import { leesSamenhang, veiligeRoute, type SamenhangActie, type SamenhangPlek, type SamenhangUit } from '../../shared/samenhang';

type Macket = { haal: (plek: SamenhangPlek) => Promise<unknown>; actie: (route: string, lichaam: Record<string, unknown>) => Promise<unknown> };
let macket: Macket | null = null;
let macketStapOp: (() => Promise<boolean>) | null = null;
export const zetSamenhangMacket = (m: Macket | null, stapOp: (() => Promise<boolean>) | null = null): void => { macket = m; macketStapOp = stapOp; };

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
