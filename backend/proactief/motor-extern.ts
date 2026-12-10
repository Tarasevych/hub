// PROACTIEF-002 (10.12.2026) — motor «Зовнішній AI»: de aanbieder die de mens koos, met de EIGEN sleutel van de mens uit de
// sleutelkluis (zoals backend/ai-vertaling-routes.ts: nooit de sleutel van de site of van een ander, geen stille wissel van aanbieder).
// Vóór elke aanroep: een actieve toestemming «analyse.extern» (de aanroeper controleert die opnieuw, bij elke ronde). Zonder: er
// gaat NIETS weg. Wat weggaat is het minimale pakket: onderwerp zonder geheimen (zonderGeheimen), domein van de afzender, bedragen.
// Nooit de tekst van de brief, nooit adressen. Het antwoord is onbetrouwbaar: alleen JSON volgens het schema, gecontroleerde getallen.
// Elke aanroep komt in het journaal (zonder inhoud) en in het auditjournaal (owner.proactief.extern.aanroep).
import { AI_AANBIEDER_BIJ_ID, type AiAanbiederId } from '../../shared/ai-aanbieders';
import { defaultChatDeps } from '../connectors-chat';
import { apiPlatformVaultItems } from '../api-platform-kluis';
import type { AnalyseMotor, AnalysePakket, AnalyseUitslag } from '../../shared/proactief/model';
import { analyseerOverlap } from './agenda-overlap';
import { leverancierVan } from './prijs-herkenning';
import { MotorNietBruikbaar, OLLAMA_SYSTEEM, leesModelAntwoord, pakketVoorModel } from './motor-ollama';
import { gebruikSleutelEigen } from '../../shared/ai-dienst-motor';
import { reserveerGebruik } from '../ai-dienst-motoren';

type ExternDeps = { fetch: typeof fetch; sleutel: (userId: string, a: AiAanbiederId) => Promise<string | null>; heeftSleutel: (userId: string, a: AiAanbiederId) => Promise<boolean> };
const standaard: ExternDeps = {
  fetch: (...a) => fetch(...a),
  sleutel: async (userId, a) => (defaultChatDeps.getApiKeyForPurpose ? defaultChatDeps.getApiKeyForPurpose(userId, a) : null),
  heeftSleutel: async (userId, a) => (await apiPlatformVaultItems(userId).catch(() => [] as Array<{ purpose?: string }>)).some((i: { purpose?: string }) => i.purpose === a),
};
let deps: ExternDeps = standaard;
/** Alleen voor tests. */
export function zetExternDeps(d: Partial<ExternDeps> | null): void { deps = d ? { ...standaard, ...d } : standaard; }
export const heeftEigenSleutel = (userId: string, a: AiAanbiederId): Promise<boolean> => deps.heeftSleutel(userId, a).catch(() => false);

/** Eén aanroep naar de gekozen aanbieder; geeft de ruwe tekst van het model of gooit MotorNietBruikbaar. */
async function vraagAanbieder(sleutel: string, a: AiAanbiederId, systeem: string, vraag: string): Promise<string> {
  const meta = AI_AANBIEDER_BIJ_ID[a];
  let res: Response;
  if (a === 'anthropic') {
    res = await deps.fetch(meta.eindpunt, {
      method: 'POST', signal: AbortSignal.timeout(30_000),
      headers: { 'x-api-key': sleutel, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model: meta.standaardVertaalModel, max_tokens: 200, system: systeem, messages: [{ role: 'user', content: vraag }] }),
    });
  } else if (a === 'gemini') {
    res = await deps.fetch(meta.eindpunt + '/' + encodeURIComponent(meta.standaardVertaalModel) + ':generateContent', {
      method: 'POST', signal: AbortSignal.timeout(30_000),
      headers: { 'x-goog-api-key': sleutel, 'content-type': 'application/json' },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: systeem }] }, contents: [{ role: 'user', parts: [{ text: vraag }] }], generationConfig: { maxOutputTokens: 200, responseMimeType: 'application/json' } }),
    });
  } else {
    res = await deps.fetch(meta.eindpunt, {
      method: 'POST', signal: AbortSignal.timeout(30_000),
      headers: { authorization: 'Bearer ' + sleutel, 'content-type': 'application/json' },
      body: JSON.stringify({ model: meta.standaardVertaalModel, max_tokens: 200, response_format: { type: 'json_object' }, messages: [{ role: 'system', content: systeem }, { role: 'user', content: vraag }] }),
    });
  }
  if (!res.ok) throw new MotorNietBruikbaar(res.status === 401 || res.status === 403 ? 'niet-ingericht' : 'onbereikbaar');
  const d: any = await res.json().catch(() => null);
  const tekst = a === 'anthropic' ? d?.content?.find?.((c: any) => c?.type === 'text')?.text
    : a === 'gemini' ? d?.candidates?.[0]?.content?.parts?.[0]?.text
      : d?.choices?.[0]?.message?.content;
  if (typeof tekst !== 'string') throw new MotorNietBruikbaar('antwoord-ongeldig');
  return tekst;
}

/**
 * De motor voor één mens. magVersturen() controleert ELKE keer opnieuw de toestemming «analyse.extern» (ingetrokken of verlopen →
 * er gaat niets weg). bijAanroep() schrijft het journaal; de aanroeper levert hem (opslag via RLS van de mens).
 */
export function externMotor(userId: string, aanbieder: AiAanbiederId | null, magVersturen: () => Promise<boolean>, bijAanroep: (a: AiAanbiederId, ok: boolean) => Promise<void>): AnalyseMotor {
  return {
    id: 'extern',
    async analyseer(p: AnalysePakket): Promise<AnalyseUitslag> {
      if (p.soort === 'agenda-overlap') return analyseerOverlap(p);
      if (!aanbieder) throw new MotorNietBruikbaar('niet-ingericht');
      if (!(await magVersturen())) throw new MotorNietBruikbaar('geen-toestemming');
      const sleutel = await deps.sleutel(userId, aanbieder).catch(() => null);
      if (!sleutel) throw new MotorNietBruikbaar('niet-ingericht');
      let tekst: string;
      try { tekst = await vraagAanbieder(sleutel, aanbieder, OLLAMA_SYSTEEM, pakketVoorModel(p)); }
      catch (e) { await bijAanroep(aanbieder, false); throw e instanceof MotorNietBruikbaar ? e : new MotorNietBruikbaar('onbereikbaar'); }
      await bijAanroep(aanbieder, true);
      // Zelfde teller als vertaling met een eigen sleutel («sleutel:<aanbieder>», zonder plafond van de site): het gebruik is zichtbaar.
      await reserveerGebruik(userId, gebruikSleutelEigen(aanbieder), null);
      const a = leesModelAntwoord(tekst);
      if (!a) throw new MotorNietBruikbaar('antwoord-ongeldig');
      return { soort: 'prijs-mail', leverancier: leverancierVan(p.afzenderDomein), ...a, gewijzigd: a.gewijzigd && a.nieuw != null };
    },
  };
}
