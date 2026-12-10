// ПАІ-БРАУЗЕР крок 5: стан вбудованого ШІ Chrome на сервері (capabilities.lokaleAi від розширення 0.9.8), «доступно за умов»
// з однією дією на умову, і два рушії на власному ПК для ПАІ (pc-ollama, chrome) — лише приватний простір.
import { readFileSync } from 'node:fs';
import { chromeModelStand, laiRapportVan } from '../../shared/lokale-ai-model';
import { pcModelStand } from '../../shared/pc-koppelen';
import { LOKALE_MOTOREN, MOTOREN, lokaleMotorStatus } from '../../shared/proactief/model';
import { LOKALE_MOTOR_TEKST } from '../../shared/proactief/teksten';
import { checker } from './hulp/nep-google';

export async function main(): Promise<number> {
  const { check, einde } = checker('chrome-lokaal-20261210');
  const ext = (o: Record<string, unknown> = {}) => ({ id: 'e1', platform: 'browser', status: 'connected' as const, agent_version: '0.9.8', ruimte: 'prive', capabilities: { lokaleAi: { aan: true, reden: 'klaar' } }, ...o });
  const open = (s: ReturnType<typeof chromeModelStand>) => s.voorwaarden.filter((v) => !v.vervuld).map((v) => v.id).join(',');
  check('geen extensie → niet-ingericht, actie #extensie', chromeModelStand([]).code === 'niet-ingericht' && chromeModelStand([]).voorwaarden[0].actie?.pad === '#extensie');
  check('alles klaar → werkt, geen open voorwaarden', chromeModelStand([ext()]).code === 'werkt' && open(chromeModelStand([ext()])) === '');
  check('model ontbreekt → model-ontbreekt met actie «Завантажити модель»', chromeModelStand([ext({ capabilities: { lokaleAi: { aan: true, reden: 'model-ontbreekt' } } })]).code === 'model-ontbreekt'
    && chromeModelStand([ext({ capabilities: { lokaleAi: { aan: true, reden: 'model-ontbreekt' } } })]).voorwaarden.find((v) => v.id === 'model')?.actie?.uk === 'Завантажити модель');
  check('pc ongeschikt → niet-ingericht, voorwaarde pc-geschikt open', open(chromeModelStand([ext({ capabilities: { lokaleAi: { aan: true, reden: 'niet-hier' } } })])).includes('pc-geschikt'));
  check('beheerder zette uit → voorwaarde beleid open', open(chromeModelStand([ext({ capabilities: { lokaleAi: { aan: true, reden: 'beleid-uit' } } })])).includes('beleid'));
  check('uit in de extensie → voorwaarde aan open', open(chromeModelStand([ext({ capabilities: { lokaleAi: { aan: false, reden: 'uit' } } })])).includes('aan'));
  check('oude extensie zonder rapport → versie open', open(chromeModelStand([ext({ agent_version: '0.9.7', capabilities: {} })])).includes('versie'));
  check('Chrome dicht → geen-verbinding', chromeModelStand([ext({ status: 'disconnected' })]).code === 'geen-verbinding');
  check('technische extensie telt niet (ruimtes gescheiden)', chromeModelStand([ext({ ruimte: 'technisch' })]).code === 'niet-ingericht');
  check('rapport: onbekende reden wordt null, geen verzonnen stand', laiRapportVan({ lokaleAi: { aan: true, reden: 'iets' } })?.reden === null && laiRapportVan({}) === null);

  check('ПАІ: lokale motoren staan apart van MOTOREN (achterkant blijft heel)', LOKALE_MOTOREN.every((m) => !(MOTOREN as readonly string[]).includes(m)));
  const cs = lokaleMotorStatus('chrome', chromeModelStand([ext({ capabilities: { lokaleAi: { aan: true, reden: 'model-ontbreekt' } } })]), 'https://mcp.voorbeeld.be/', 1);
  check('ПАІ chrome: instellenPad naar de eerste open plek, ruimte prive', cs.instellenPad === 'https://mcp.voorbeeld.be/agents#extensie' && cs.ruimte === 'prive' && cs.code === 'model-ontbreekt');
  const ps = lokaleMotorStatus('pc-ollama', pcModelStand([]), 'https://mcp.voorbeeld.be', 1);
  check('ПАІ pc-ollama: zonder pc → #apparaten', ps.instellenPad === 'https://mcp.voorbeeld.be/agents#apparaten' && ps.code === 'niet-ingericht' && !!ps.detail);
  const pw = lokaleMotorStatus('pc-ollama', { code: 'werkt', voorwaarden: [] }, 'https://x', 1);
  check('ПАІ: werkt → geen instellenPad', pw.instellenPad === null);
  check('teksten uk+nl voor beide lokale motoren', LOKALE_MOTOREN.every((m) => LOKALE_MOTOR_TEKST[m].naam[0] && LOKALE_MOTOR_TEKST[m].naam[1]));

  // Extensie: laiServerStand zuiver uit background.js (zelfde aanpak als andere extensietests: bron lezen).
  const bron = readFileSync('extension/background.js', 'utf8');
  const stuk = (re: RegExp) => { const m = bron.match(re); if (!m) throw new Error('niet gevonden: ' + re); return m[0]; };
  const code = [
    stuk(/const LAI_APIS = \[[^\]]*\];/),
    stuk(/const LAI_REDEN_VAN_STAND = \{[^}]*\};/),
    stuk(/const LAI_REDEN_RANG = \[[^\]]*\];/),
    stuk(/function laiRedenen\([\s\S]*?\n\}/),
    stuk(/function laiServerStand\([\s\S]*?\n\}/),
    'return laiServerStand;',
  ].join('\n');
  const laiServerStand = new Function(code)() as (k: unknown, b: unknown, t: number) => Record<string, unknown>;
  const klaar = laiServerStand({ aan: true, apis: ['prompt'], stand: { prompt: 'available' } }, null, 5);
  check('extensie: klaar ondanks site-uit (server gebruikt opdrachten, niet de site)', klaar.reden === 'klaar' && klaar.aan === true && klaar.gemeten === 5);
  check('extensie: beleid-uit gaat voor alles', laiServerStand({ aan: true, apis: ['prompt'] }, { aan: false, reden: 'x' }, 0).reden === 'beleid-uit');
  check('extensie: downloadable → model-ontbreekt', laiServerStand({ aan: true, apis: ['prompt'], stand: { prompt: 'downloadable' } }, null, 0).reden === 'model-ontbreekt');
  check('extensie: lokaleAi alleen in het privé-slot', /ruimte === 'prive' && laiVoorServer \? \{ lokaleAi: laiVoorServer \}/.test(bron));
  check('extensie: geen tekst of «!»-instellingen naar de server', !/laiVoorServer = [^\n]*(siteToegang|tabTekst|instellingen)/.test(bron));
  return einde();
}
