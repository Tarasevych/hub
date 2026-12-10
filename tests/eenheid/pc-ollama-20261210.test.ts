// ПАІ-БРАУЗЕР крок 4: власна модель Ollama на ПК через наявного pc-агента (llm.models, llm.chat; право llm.run в ai_grants).
// Перевіряє: справжній HTTP-обмін із підставним Ollama лише на 127.0.0.1, межі та відмови, і що всі реєстри сервера знають нові команди.
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { readFileSync } from 'node:fs';
import { handlers, llmUrlOk } from '../../deploy/agent/agent.mjs';
import { COMMAND_TYPES } from '../../backend/connectors-gateway';
import { CAPABILITIES, TYPE_CAPABILITY } from '../../backend/ai-toestemmingen';
import { TOOL_TO_COMMAND } from '../../backend/connectors-hulpmiddelen';
import { AUTO_APPROVABLE_MACHINE } from '../../backend/connectors-routes';
import { TOOL_TEXTS } from '../../src/mcp-teksten';
import { pcModelStand } from '../../shared/pc-koppelen';
import { integratie } from '../../shared/integraties-catalogus';
import { checker } from './hulp/nep-google';

export async function main(): Promise<number> {
  const { check, einde } = checker('pc-ollama-20261210');
  const h = handlers as any;
  const gezien: { pad: string; body: any }[] = [];
  const srv = createServer((req, res) => {
    let b = '';
    req.on('data', (c) => { b += c; });
    req.on('end', () => {
      const body = b ? JSON.parse(b) : null;
      gezien.push({ pad: req.url ?? '', body });
      res.setHeader('content-type', 'application/json');
      if (req.url === '/api/tags') return res.end(JSON.stringify({ models: [{ name: 'llama3.2:latest', size: 2000000000, details: { family: 'llama' } }, { name: 'bad name!', size: 1 }] }));
      if (req.url === '/api/chat') return res.end(JSON.stringify({ message: { role: 'assistant', content: 'Привіт! ' + body.messages.at(-1).content }, prompt_eval_count: 5, eval_count: 7 }));
      res.statusCode = 404; res.end('{}');
    });
  });
  await new Promise<void>((r) => srv.listen(0, '127.0.0.1', () => r()));
  const url = 'http://127.0.0.1:' + (srv.address() as AddressInfo).port;
  const geweigerd = async (fn: () => Promise<unknown>, re: RegExp) => { try { await fn(); return false; } catch (e) { return re.test(String((e as Error).message)); } };
  try {
    const uit = await h['llm.models']({ llm: { enabled: false, url } });
    check('uit: llm.models meldt aan=false zonder netwerk', uit.aan === false && uit.bereikbaar === false && gezien.length === 0);
    const lijst = await h['llm.models']({ llm: { enabled: true, url } });
    check('aan: modellen van Ollama, ongeldige namen eruit', lijst.bereikbaar === true && lijst.modellen.length === 1 && lijst.modellen[0].naam === 'llama3.2:latest' && lijst.modellen[0].grootte === 2000000000);
    const a = await h['llm.chat']({ llm: { enabled: true, url } }, { model: 'llama3.2:latest', berichten: [{ rol: 'system', tekst: 'kort' }, { rol: 'user', tekst: 'hoi' }], temperatuur: 9 });
    const laatste = gezien.at(-1)!;
    check('chat: antwoord terug, tokens geteld', a.antwoord === 'Привіт! hoi' && a.tokens.vraag === 5 && a.tokens.antwoord === 7 && a.ingekort === false);
    check('chat: stream uit, rollen vertaald, temperatuur begrensd', laatste.pad === '/api/chat' && laatste.body.stream === false && laatste.body.messages[0].role === 'system' && laatste.body.options.temperature === 2);
    check('chat: model buiten toegestane lijst geweigerd', await geweigerd(() => h['llm.chat']({ llm: { enabled: true, url, modellen: ['qwen2.5'] } }, { model: 'llama3.2:latest', berichten: [{ rol: 'user', tekst: 'x' }] }), /not allowed/));
    check('chat: te veel tekst geweigerd', await geweigerd(() => h['llm.chat']({ llm: { enabled: true, url } }, { model: 'llama3.2:latest', berichten: [{ rol: 'user', tekst: 'x'.repeat(200001) }] }), /te veel tekst/));
    check('chat: uit = geweigerd', await geweigerd(() => h['llm.chat']({ llm: { enabled: false, url } }, { model: 'llama3.2:latest', berichten: [{ rol: 'user', tekst: 'x' }] }), /switched off/));
    const nietLokaal = await h['llm.models']({ llm: { enabled: true, url: 'http://10.0.0.5:11434' } });
    check('niet-lokaal adres wordt genegeerd (standaard 127.0.0.1:11434)', /^http:\/\/127\.0\.0\.1:11434$/.test(nietLokaal.url) && !llmUrlOk('http://10.0.0.5:11434'));
    srv.close();
    const dicht = await h['llm.models']({ llm: { enabled: true, url } });
    check('Ollama niet actief: duidelijke fout, geen crash', dicht.bereikbaar === false && /not running|ECONNREFUSED|fetch/i.test(dicht.fout ?? ''));

    check('reeksen: COMMAND_TYPES kent llm.models en llm.chat', ['llm.models', 'llm.chat'].every((t) => (COMMAND_TYPES as readonly string[]).includes(t)));
    check('recht: llm.run bestaat en dekt beide opdrachten', (CAPABILITIES as readonly string[]).includes('llm.run') && TYPE_CAPABILITY['llm.models'] === 'llm.run' && TYPE_CAPABILITY['llm.chat'] === 'llm.run');
    check('MCP: machine_llm_models/machine_llm_chat → opdrachten', TOOL_TO_COMMAND.machine_llm_models === 'llm.models' && TOOL_TO_COMMAND.machine_llm_chat === 'llm.chat');
    check('MCP-teksten uk+nl voor beide', ['machine_llm_models', 'machine_llm_chat'].every((k) => !!TOOL_TEXTS[k]));
    check('goedkeuring: beide mogen onder bestaande «Завжди»-regel', ['llm.models', 'llm.chat'].every((t) => (AUTO_APPROVABLE_MACHINE as readonly string[]).includes(t)));
    const mig = readFileSync('migrations/0391_lokale_modellen_llm.sql', 'utf8');
    check('migratie 0391: llm.run + opdrachttypes, achterkant-rechten behouden', /'llm\.run'/.test(mig) && /'llm\.models', 'llm\.chat'/.test(mig) && /'ai\.extern'/.test(mig) && /'browser\.lokale_ai'/.test(mig) && !/CREATE TABLE/i.test(mig));
    const pc = (o: Record<string, unknown>) => ({ id: 'a1', name: 'T', platform: 'win32', status: 'connected' as const, agent_version: '0.9.0', ruimte: 'prive', capabilities: { llm: { aan: true, url: 'http://127.0.0.1:11434' } }, ...o });
    check('stand: geen pc → niet-ingericht met actie «Підключити ПК»', pcModelStand([]).code === 'niet-ingericht' && pcModelStand([]).voorwaarden[0].actie?.pad === '#apparaten');
    check('stand: oude agent → voorwaarde versie open', pcModelStand([pc({ agent_version: '0.8.9' })]).voorwaarden.find((v) => v.id === 'versie')?.vervuld === false);
    check('stand: llm uit → opdracht llm-config on', pcModelStand([pc({ capabilities: {} })]).voorwaarden.find((v) => v.id === 'llm-aan')?.actie?.opdracht === 'node agent.mjs llm-config on');
    check('stand: alles klaar en verbonden → werkt', pcModelStand([pc({})]).code === 'werkt');
    check('stand: klaar maar pc uit → geen-verbinding', pcModelStand([pc({ status: 'disconnected' })]).code === 'geen-verbinding');
    check('stand: technische ruimte en browser tellen niet', pcModelStand([pc({ ruimte: 'technisch' }), pc({ id: 'b', platform: 'browser' })]).code === 'niet-ingericht');
    check('stand: ingetrokken pc telt niet', pcModelStand([pc({ revoked_at: new Date() })]).code === 'niet-ingericht');
    const ol = integratie('ollama');
    check('catalogus: Ollama is «klaar» met echte status (geen «binnenkort»)', ol?.status === 'klaar' && ol?.levend === 'pc-llm' && ol?.doel?.soort === 'pagina');
  } finally { srv.close(); }
  return einde();
}
