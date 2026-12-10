// Proefmodel van de server voor de samenhang: draait de ECHTE bouwSamenhang (backend/samenhang/kern.ts) over verzonnen feiten en doet
// de sleutelroute na zoals de echte server hem beschrijft (POST /api/mcp/tokens/vernieuwen met { id, termijn }, step-up, antwoord
// { ok, vervangen, token: { id, name, expiresAt, token } }). Alleen voor tests en schermafdrukken; nooit in src/.
// Verzonnen gegevens: geen echte sleutels, adressen of mail.
import { bouwSamenhang, type Feiten } from '../../../backend/samenhang/kern';
import type { SamenhangPlek } from '../../../shared/samenhang';
import { isSiteTermijn, termijnMinuten } from '../../../shared/termijnen';

export class SamenhangServerFout extends Error { constructor(public code: string) { super(code); } }

const DAG = 86_400_000;
const hosts = { hub: 'hub.tarasevych.com', mcp: 'mcp.tarasevych.com', admin: 'admin.tarasevych.com' };

export function maakSamenhangServer(start = Date.UTC(2026, 11, 10, 9, 0)) {
  const toestand = {
    sleutelTot: (start + 30 * DAG) as number | null, stapOpGedaan: false, telegramMetMeldingen: 0, stilAan: true, briefingTijd: '07:30',
    aanroepen: [] as Array<{ route: string; lichaam: Record<string, unknown> }>, geblokkeerd: false,
  };
  const feiten = (): Feiten => ({
    nu: start, isEigenaar: false,
    geblokkeerd: toestand.geblokkeerd ? { op: start - DAG, reden: 'voorbeeld' } : null,
    agenten: [{ id: 'apparaat-1', naam: 'Laptop', platform: 'machine', tokenTot: null, grants: [] }],
    sleutels: [{ id: 'voorbeeld-claude', naam: 'Claude · ноутбук', ruimte: 'prive', tot: toestand.sleutelTot, rechten: 3 }],
    verbindingen: [{ id: 'v1', naam: 'ChatGPT', tot: start + 7 * DAG, duur: null }],
    telegram: { koppelingen: toestand.telegramMetMeldingen, metMeldingen: toestand.telegramMetMeldingen },
    stil: { aan: toestand.stilAan, van: '22:00', tot: '08:00' },
    vlaggen: [
      { sleutel: 'proactief-v1', aan: true, vereist: [], functie: ['AI-асистент', 'AI-assistent'] },
      { sleutel: 'proactief-briefing-v1', aan: true, vereist: ['proactief-v1'], functie: ['Ранковий брифінг', 'Ochtendbriefing'] },
      { sleutel: 'proactief-briefing-telegram-v1', aan: true, vereist: ['proactief-briefing-v1'], functie: ['Брифінг у Telegram', 'Briefing in Telegram'] },
    ],
    pai: { ingesteld: true, motor: 'regels', briefingTijd: toestand.briefingTijd, motoren: [
      { motor: 'regels', code: 'werkt', instellenPad: null, gecontroleerdOp: start },
      { motor: 'ollama', code: 'geen-verbinding', detail: ['Власник сайту ще не дозволив спільному рушію працювати для асистента.', 'De eigenaar van de site liet de gedeelde motor nog niet voor de assistent werken.'], instellenPad: 'https://mcp.tarasevych.com/agents#technisch', gecontroleerdOp: start },
      { motor: 'extern', code: 'geen-sleutel', detail: ['У сейфі немає вашого ключа постачальника ШІ.', 'Er staat geen eigen sleutel van een AI-aanbieder in de kluis.'], instellenPad: 'https://hub.tarasevych.com/vault?doel=openai', gecontroleerdOp: start },
    ] },
  });
  const haal = async (plek: SamenhangPlek) => ({ ok: true, items: bouwSamenhang(feiten(), hosts).filter((i) => i.plekken.includes(plek)), gemetenOp: start });
  const actie = async (route: string, lichaam: Record<string, unknown>): Promise<unknown> => {
    if (route !== '/api/mcp/tokens/vernieuwen') throw new SamenhangServerFout('GEEN_ROUTE');
    if (!toestand.stapOpGedaan) throw new SamenhangServerFout('STEP_UP_STRONG_REQUIRED');
    if (!isSiteTermijn(lichaam.termijn)) throw new SamenhangServerFout('TERMIJN_KEUZE_NODIG');
    if (lichaam.id !== 'voorbeeld-claude') throw new SamenhangServerFout('TOKEN_NOT_FOUND');
    toestand.aanroepen.push({ route, lichaam });
    const min = termijnMinuten(lichaam.termijn);
    toestand.sleutelTot = min === null ? null : start + min * 60_000;
    return { ok: true, vervangen: 'voorbeeld-claude', token: { id: 'voorbeeld-claude-2', name: 'Claude · ноутбук', prefix: 'tvh_voorbeeld', expiresAt: toestand.sleutelTot === null ? null : new Date(toestand.sleutelTot).toISOString(), token: 'tvh_VOORBEELD-geen-echte-sleutel-0000000000000000' } };
  };
  return { haal, actie, toestand, bevestigStapOp: () => { toestand.stapOpGedaan = true; } };
}
