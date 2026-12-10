// ПАІ-БРАУЗЕР крок 6: налаштування Chrome як окремі дозволи в наявних ai_grants (capability 'browser.chrome', одна позиція на дозвіл).
import { readFileSync } from 'node:fs';
import { CHROME_INSTELLINGEN, NIET_BESTUURBAAR, chromeInstelling, chromeWaardeGeldig } from '../../shared/chrome-instellingen';
import { CHROME_INSTELLINGEN as EXT, valideerOpdracht, TYPE_CAPABILITY as EXT_TC } from '../../extension/shared.js';
import { CAPABILITIES, TYPE_CAPABILITY, chromeScope } from '../../backend/ai-toestemmingen';
import { TOOL_TO_COMMAND } from '../../backend/connectors-hulpmiddelen';
import { COMMAND_TYPES } from '../../backend/connectors-gateway';
import { BROWSER_TYPES, BROWSER_DEFAULT_ENABLED } from '../../backend/browser-mogelijkheden';
import { checker } from './hulp/nep-google';

export async function main(): Promise<number> {
  const { check, einde } = checker('chrome-instellingen-20261210');
  const kern = (l: readonly any[]) => JSON.stringify(l.map((i) => ({ id: i.id, api: i.api, recht: i.recht, soort: i.soort, waarden: i.waarden ?? null })));
  check('extensie en server: zelfde lijst instellingen (id, api, recht, soort, waarden)', kern(CHROME_INSTELLINGEN) === kern(EXT));
  check('elke instelling heeft uk+nl naam, uitleg en «!»-risico', CHROME_INSTELLINGEN.every((i) => i.naam.every(Boolean) && i.uitleg.every(Boolean) && i.risico.every(Boolean)));
  check('alleen API’s die MV3 opent (privacy.* of contentSettings.*)', CHROME_INSTELLINGEN.every((i) => /^privacy\.(network|services|websites)\.[A-Za-z]+$/.test(i.api) || /^contentSettings\.[a-z]+$/.test(i.api)));
  check('eerlijk: niet-bestuurbare zaken met reden (vlaggen, modeldownload, beleid …)', NIET_BESTUURBAAR.length >= 5 && NIET_BESTUURBAAR.every((n) => n.reden.every(Boolean)) && NIET_BESTUURBAAR.some((n) => n.id === 'chrome-vlaggen'));
  const dnt = chromeInstelling('sites.dnt')!; const cam = chromeInstelling('eigen-sites.camera')!;
  check('waarden: janee alleen boolean, keuze alleen uit de lijst', chromeWaardeGeldig(dnt, true) && !chromeWaardeGeldig(dnt, 'true') && chromeWaardeGeldig(cam, 'block') && !chromeWaardeGeldig(cam, 'session_only'));
  check('extensie valideert hetzelfde', valideerOpdracht('browser.chrome_instelling', { instelling: 'sites.dnt', waarde: true }).ok && !valideerOpdracht('browser.chrome_instelling', { instelling: 'sites.dnt', waarde: 'x' }).ok && !valideerOpdracht('browser.chrome_instelling', { instelling: 'chrome.flags', waarde: true }).ok);
  check('recht browser.chrome bestaat; wijzigen = handelen, lezen = lezen (server = extensie)', (CAPABILITIES as readonly string[]).includes('browser.chrome') && TYPE_CAPABILITY['browser.chrome_instelling'] === 'browser.interact' && TYPE_CAPABILITY['browser.chrome_lezen'] === 'browser.read' && (EXT_TC as any)['browser.chrome_instelling'] === 'browser.interact');
  const fout = (f: () => unknown) => { try { f(); return null; } catch (e) { return (e as Error).message; } };
  check('grant browser.chrome: precies één bekende instelling', JSON.stringify(chromeScope({ capability: 'browser.chrome', instellingen: ['sites.dnt'] })) === '["sites.dnt"]'
    && fout(() => chromeScope({ capability: 'browser.chrome', instellingen: [] })) === 'CHROME_INSTELLING_INVALID'
    && fout(() => chromeScope({ capability: 'browser.chrome', instellingen: ['sites.dnt', 'sites.topics'] })) === 'CHROME_INSTELLING_INVALID'
    && fout(() => chromeScope({ capability: 'browser.chrome', instellingen: ['onbekend'] })) === 'CHROME_INSTELLING_INVALID'
    && chromeScope({ capability: 'browser.read' }) === null);
  const bron = readFileSync('backend/ai-toestemmingen.ts', 'utf8');
  check('checkCommand: wijzigen vraagt een lopende grant voor DIE instelling (ook bij dispatch)', /type === 'browser\.chrome_instelling'/.test(bron) && /scope -> 'instellingen' \? \$3/.test(bron) && bron.indexOf("type === 'browser.chrome_instelling'") < bron.indexOf("if (!res.ok || stage === 'dispatch') return res;"));
  check('addGrants: browser.chrome alleen met verse bevestiging', /g\.capability === 'browser\.chrome' && !opts\.steppedUp\) throw new Error\('STEP_UP_REQUIRED'\)/.test(bron));
  check('MCP: lezen en wijzigen → opdrachten', TOOL_TO_COMMAND.browser_chrome_settings === 'browser.chrome_lezen' && TOOL_TO_COMMAND.browser_chrome_setting_set === 'browser.chrome_instelling');
  check('opdrachttypes overal bekend; standaard uit', ['browser.chrome_lezen', 'browser.chrome_instelling'].every((t) => (COMMAND_TYPES as readonly string[]).includes(t) && (BROWSER_TYPES as readonly string[]).includes(t) && !(BROWSER_DEFAULT_ENABLED as readonly string[]).includes(t)));
  const ont = readFileSync('backend/extensie-ontgrendeling.ts', 'utf8');
  check('server: alleen privéslot en extensie ≥ 0.9.8', /browser\.chrome_lezen' \|\| type === 'browser\.chrome_instelling'\) \{\s*if \(ruimte !== 'prive'\)/.test(ont) && /CHROME_INSTELLINGEN_MIN_EXTENSIE/.test(ont));
  const bg = readFileSync('extension/background.js', 'utf8');
  check('extensie: alleen van de server (ws), alleen privéslot, geen rechtaanvraag in de achtergrond', /if \(bron !== 'ws'\) throw new Error\('EXTENSIE_LOKAAL: the local agent cannot change Chrome settings/.test(bg) && /if \(r !== 'prive'\) throw new Error\('EXTENSIE_RUIMTE: Chrome settings/.test(bg) && !/chrome\.permissions\.request/.test(bg));
  check('extensie: geen recht → eerlijke weigering; beheerd door organisatie → niet wijzigen; siterechten alleen eigen sites', /EXTENSIE_RECHT_ONTBREEKT/.test(bg) && /not_controllable' \|\| voor\.beheer === 'controlled_by_other_extensions'/.test(bg) && /primaryPattern: CHROME_EIGEN_PATROON/.test(bg));
  const opt = readFileSync('extension/options.js', 'utf8'); const html = readFileSync('extension/options.html', 'utf8');
  check('opties: schakelaars privacy/contentSettings vragen het recht in de klik, uit = terug', /\['ci-privacy', 'privacy'\], \['ci-content', 'contentSettings'\]/.test(opt) && /const poging = vraagRecht\(recht\)/.test(opt) && /leverIn\(recht\)/.test(opt) && /id="ci-privacy"/.test(html) && /class="gevaar-teken"/.test(html));
  const mig = readFileSync('migrations/0392_chrome_instellingen.sql', 'utf8');
  check('migratie 0392: browser.chrome + één instelling per grant + opdrachttypes; llm blijft; geen nieuwe tabel', /'browser\.chrome'\)\);/.test(mig) && /jsonb_array_length\(scope -> 'instellingen'\) = 1/.test(mig) && /'browser\.chrome_lezen', 'browser\.chrome_instelling'/.test(mig) && /'llm\.models', 'llm\.chat'/.test(mig) && !/CREATE TABLE/i.test(mig));
  return einde();
}
