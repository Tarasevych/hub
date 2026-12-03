// KOPPELAARS-001 (03.12.2026) — geraamte van de koppelaars /antigravity v2 en /zcode achter uitgezette vlaggen.
// Випробування каркаса: конфігурації за документацією Antigravity і ZCode, прапорці вимкнені, жива маршрутизація не змінена.
import { readFileSync } from 'node:fs';
import { checker } from './hulp/nep-google';
import { SLEUTEL_RE } from '../../shared/vlaggen';
import { V2_AGENTEN, AGENT_PADNAMEN } from '../../shared/connector-v2/agenten';
import { WEB_HOSTS, redirectSoort } from '../../shared/ai-verbinding';
import {
  ANTIGRAVITY_TERUGKEER, KOPPELAAR_VLAGGEN, NIEUWE_KOPPELAARS, VLAG_ANTIGRAVITY_V2, VLAG_ZCODE,
  antigravityMcpConfig, antigravityPluginManifest, koppelaarPadBesluit, koppelaarUrl, manifestFouten,
  zcodeAgentsMcpJson, zcodeMcpConfig,
} from '../../shared/connector-v2/nieuwe-koppelaars';

const lees = (p: string) => readFileSync(p, 'utf8');

export async function main(): Promise<number> {
  const { check, einde } = checker('koppelaars-ag-zc');

  // Прапорці: дійсні ключі, міграція вимикає обидва.
  check('ключі прапорців відповідають SLEUTEL_RE', KOPPELAAR_VLAGGEN.every((s) => SLEUTEL_RE.test(s)));
  const mig = lees('migrations/0352_koppelaars_antigravity_zcode_vlaggen.sql');
  check('міграція 0352 містить обидва прапорці', mig.includes(`'${VLAG_ZCODE}'`) && mig.includes(`'${VLAG_ANTIGRAVITY_V2}'`));
  check('міграція 0352: обидва прапорці вимкнені (false, false)', (mig.match(/false, false\)/g) || []).length === 2 && !/\btrue\b/i.test(mig));
  check('міграція 0352 не перезаписує стан власника (ON CONFLICT DO NOTHING)', /ON CONFLICT \(sleutel\) DO NOTHING/.test(mig));

  // Конфігурація Antigravity: лише serverUrl, без httpUrl і без ключів.
  const ag = antigravityMcpConfig();
  const agTekst = JSON.stringify(ag);
  check('Antigravity: serverUrl на /antigravity', ag.mcpServers['mijn-ruimte'].serverUrl === 'https://mcp.tarasevych.com/antigravity');
  check('Antigravity: без httpUrl (не підтримується за mcp.md)', !agTekst.includes('httpUrl'));
  check('Antigravity: жодних ключів чи секретів', !/authorization|bearer|secret|token|tvh_/i.test(agTekst));

  // Конфігурація ZCode: mcp.servers з type http.
  const zc = zcodeMcpConfig();
  check('ZCode: mcp.servers.mijn-ruimte має type http і url /zcode', zc.mcp.servers['mijn-ruimte'].type === 'http' && zc.mcp.servers['mijn-ruimte'].url === koppelaarUrl('zcode'));
  check('ZCode: сумісна форма .agents/mcp.json має mcpServers', zcodeAgentsMcpJson().mcpServers['mijn-ruimte'].url === 'https://mcp.tarasevych.com/zcode');
  check('ZCode: без заголовків із ключами', !/headers|authorization|secret|token/i.test(JSON.stringify(zc)));

  // Рішення про шлях: без прапорця нічого не вмикається; помилка перевірки = вимкнено.
  const uit = () => false, aan = () => true, kapot = () => { throw new Error('x'); };
  check('/zcode без прапорця неактивний', koppelaarPadBesluit('/zcode', uit)?.actief === false);
  check('/zcode з прапорцем активний', koppelaarPadBesluit('/zcode', aan)?.actief === true);
  check('помилка перевірки прапорця = вимкнено', koppelaarPadBesluit('/ZCode/', kapot)?.actief === false);
  check('метадані PRM розпізнано в обох формах', koppelaarPadBesluit('/zcode/.well-known/oauth-protected-resource', uit)?.prm === true && koppelaarPadBesluit('/.well-known/oauth-protected-resource/antigravity', uit)?.prm === true);
  check('чужі шляхи не належать модулю', koppelaarPadBesluit('/claude', aan) === null && koppelaarPadBesluit('/zcode/../claude', aan) === null && koppelaarPadBesluit('/zcodex', aan) === null);
  let gevraagd = '';
  koppelaarPadBesluit('/antigravity', (s) => { gevraagd = s; return false; });
  check('/antigravity питає саме свій прапорець', gevraagd === VLAG_ANTIGRAVITY_V2);
  check('перелік нових з\'єднувачів: antigravity і zcode', NIEUWE_KOPPELAARS.join(',') === 'antigravity,zcode');

  // Жива маршрутизація не змінена цим каркасом.
  check('zcode ще не в V2_AGENTEN (віха В2)', !V2_AGENTEN.some((a) => (a.slug as string) === 'zcode') && !AGENT_PADNAMEN.includes('zcode'));
  check('server/start.ts не знає /zcode', !/zcode/.test(lees('server/start.ts')));
  check('двері MCP не знають /zcode і досі без child_process', !/zcode/.test(lees('deploy/mcp/server.mjs')) && !/from "node:child_process"/.test(lees('deploy/mcp/server.mjs')));

  // OAuth Antigravity: адреси повернення ще не дозволені (рішення власника, віха В3).
  check('antigravity.google ще не в WEB_HOSTS', !WEB_HOSTS.some((h) => h.includes('antigravity')));
  check('адреса повернення Antigravity зараз відхиляється', ANTIGRAVITY_TERUGKEER.every((u) => redirectSoort(u) === null));
  check('з дозволом власника (oauthRedirects) адресу приймає наявний механізм', redirectSoort(ANTIGRAVITY_TERUGKEER[0], [ANTIGRAVITY_TERUGKEER[0]]) === 'web');

  // Маніфест плагіна за офіційною схемою.
  const man = antigravityPluginManifest();
  check('маніфест без помилок схеми', manifestFouten(man).length === 0);
  check('старий маніфест deploy/antigravity-plugin має поля поза схемою', manifestFouten(JSON.parse(lees('deploy/antigravity-plugin/plugin.json'))).some((f) => f.startsWith('VELD_ONBEKEND')));
  check('перевірка ловить погану назву і зайве поле', manifestFouten({ name: 'Mijn Ruimte', extra: 1 }).length === 2);
  return einde();
}
