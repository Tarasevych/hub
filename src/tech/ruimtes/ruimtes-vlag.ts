// Vlag `tech-ruimtes-v2` voor de OPENBARE bundel: delegeert naar de gecentraliseerde cache in `functievlag-lezen.ts`
// (geen directe /api/ofrep/v1/evaluate/flags/* netwerkstorm en geen sessionStorage-wipe bij mr:vlaggen-vernieuwd).
// Standaard UIT: zonder antwoord of bij een fout blijft alles precies zoals vóór deze vlag.
import { laadVlaggen, useVlag, vlaggenBekend, vlagNu } from '../../functievlag-lezen';
import { RUIMTES_VLAG } from '../ruimtes-api';
import { techBody } from '../tech-opslag';
import { sessieDienst } from '../../canoniek-navigatie';
import { vlagDienst } from '../ruimtes-contract';
import { opGoogleTerugkeer } from '../../platform/google-terugkeer'; /* IDENTITEIT-015 (C2) */
// IDENTITEIT-015: C2 і E2 незалежно закрили ту саму ваду (401 на сторінці повернення з Google); обидві перевірки сумісні.
import { oauthTerugBezig } from '../../google-terug-markering';

// Integratiefix 27.10: techBody() valt vóór het laden van de zijbalk terug op serviceFromLocation(), dat op hub.* 'ai' geeft → 401
// OWNER_SESSION_CONTEXT_REQUIRED → vlag stil «uit». Hier altijd de sessiedienst van deze host (zoals hubAuthBody/ruimtes-api).
// Fix 28.10: zijbalkServerDienst() (eerste keus van techBody) kan een ANDERE dienst dan deze host zijn → 401 op admin.*/id.* → vlag «uit»
// → oude venster → server 409 GEBRUIK_RUIMTES_V2. De sessie-body moet altijd de dienst van deze host dragen.
export const vlagBody = () => { const b = techBody(); return { ...b, service: sessieDienst() || vlagDienst(b.service, sessieDienst()) }; };

export const ruimtesV2Nu = () => vlagNu(RUIMTES_VLAG);
// IDENTITEIT-015 (C2): сторінка повернення від Google (?state=v2.…&code=…) ще не має сесійного контексту вкладки — запит давав 401
// і одразу губився (сторінка переходить далі). Там прапорець не питаємо; на наступній сторінці він завантажиться звичайно.
// Terugkeerpagina van Google: nog geen tabcontext → geen vlagverzoek (gaf een nutteloze 401).
export function laadRuimtesVlag(opnieuw = false): Promise<boolean> {
  if (opGoogleTerugkeer()) return Promise.resolve(vlagNu(RUIMTES_VLAG));
  if (oauthTerugBezig()) return Promise.resolve(vlagNu(RUIMTES_VLAG));
  if (!opnieuw && vlaggenBekend()) return Promise.resolve(vlagNu(RUIMTES_VLAG));
  return laadVlaggen(opnieuw).then(() => vlagNu(RUIMTES_VLAG));
}
export function useRuimtesV2(): boolean {
  return useVlag(RUIMTES_VLAG);
}
