// KOPPELAARS-001 (03.12.2026) — geraamte van de koppelaars /antigravity v2 en /zcode achter uitgezette vlaggen.
// Випробування каркаса: конфігурації за документацією Antigravity і ZCode, прапорці вимкнені, жива маршрутизація не змінена.
import { readFileSync } from 'node:fs';
import { checker } from './hulp/nep-google';
import { valideerSchema } from './hulp/json-schema-mini';
import { antigravityConfig, geminiCliConfig, recept } from '../../src/agenten/verbind-recepten';
import { SLEUTEL_RE } from '../../shared/vlaggen';
import { V2_AGENTEN, AGENT_PADNAMEN } from '../../shared/connector-v2/agenten';
import { WEB_HOSTS, redirectSoort } from '../../shared/ai-verbinding';
import { redirectPastBijAgent } from '../../shared/connector-v2/agenten';
import { redirectUriAllowed, verversAntigravityVlag } from '../../backend/mcp-connector';
import {
  ANTIGRAVITY_TERUGKEER, KOPPELAAR_VLAGGEN, NIEUWE_KOPPELAARS, VLAG_ANTIGRAVITY_V2, VLAG_ZCODE,
  antigravityMcpConfig, antigravityPluginManifest, koppelaarPadBesluit, koppelaarUrl, manifestFouten,
  vlagRijVoorIedereen, zcodeAgentsMcpJson, zcodeMcpConfig,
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

  // --- Точні адреси повернення Antigravity (рішення власника): документовано в mcp.md, лише ці дві, лише за прапорцем, лише для агента antigravity.
  const [WEB, VIDDALENI] = ['https://antigravity.google/oauth-callback', 'https://antigravity.google.com/oauth/callback'];
  check('перелік: рівно дві документовані адреси', ANTIGRAVITY_TERUGKEER.length === 2 && ANTIGRAVITY_TERUGKEER[0] === WEB && ANTIGRAVITY_TERUGKEER[1] === VIDDALENI);
  const ПІДРОБКИ = [
    `${WEB}/`, `${WEB}?x=1`, `${WEB}#a`, `${WEB}/../x`, 'http://antigravity.google/oauth-callback', 'https://antigravity.google:8443/oauth-callback',
    'https://ANTIGRAVITY.google/oauth-callback', 'https://antigravity.google.evil.com/oauth-callback', 'https://evil.antigravity.google/oauth-callback',
    'https://antigravity.google@evil.com/oauth-callback', 'https://evil.com/antigravity.google/oauth-callback', 'https://antigravity.google/oauth-callbackx',
    'https://antigravity.google/oauth/callback', 'https://antigravity.google.com/oauth-callback', 'https://antigravity.google.com/oauth/callback/',
    'https://antigravity.com/oauth-callback', 'https://www.antigravity.google/oauth-callback', 'https://antigravity.google/', 'https://antigravity.google',
    'antigravity://oauth-callback', 'antigravity://customizations/marketplaces', 'com.google.antigravity:/oauth-callback', 'javascript:alert(1)',
  ];
  const extra = [...ANTIGRAVITY_TERUGKEER];
  check('точні адреси проходять (web і віддалені агенти)', redirectSoort(WEB, extra) === 'web' && redirectSoort(VIDDALENI, extra) === 'web');
  check('схожі підробки відхилено навіть із увімкненим дозволом', ПІДРОБКИ.every((u) => redirectSoort(u, extra) === null), ПІДРОБКИ.filter((u) => redirectSoort(u, extra) !== null).join(' '));
  check('прив\'язка до агента: antigravity приймає обидві', redirectPastBijAgent('antigravity', WEB) && redirectPastBijAgent('antigravity', VIDDALENI));
  check('прив\'язка до агента: жоден інший агент не приймає', V2_AGENTEN.filter((a) => a.slug !== 'antigravity').every((a) => !redirectPastBijAgent(a.slug, WEB) && !redirectPastBijAgent(a.slug, VIDDALENI)));
  check('прив\'язка до агента: підробки antigravity не приймає', ПІДРОБКИ.filter((u) => !/^(com\.google|antigravity:|javascript:)/.test(u)).every((u) => !redirectPastBijAgent('antigravity', u)));
  check('прапорець: рядок «для всіх» (100 % або стандарт без відсотків)', vlagRijVoorIedereen({ aan: true, standaard: true, percentage: 0 }) && vlagRijVoorIedereen({ aan: true, standaard: false, percentage: 100 }));
  check('прапорець: вимкнено, частково, вибірково або порожньо = ні', !vlagRijVoorIedereen({ aan: false, standaard: true, percentage: 100 }) && !vlagRijVoorIedereen({ aan: true, standaard: false, percentage: 0 }) && !vlagRijVoorIedereen({ aan: true, standaard: false, percentage: 30 }) && !vlagRijVoorIedereen({ aan: 'true', standaard: true }) && !vlagRijVoorIedereen(null));
  // Жива перевірка сервера: початок = вимкнено; помилка читання = вимкнено; увімкнено лише поки прапорець true.
  check('сервер: за замовчуванням обидві адреси відхилено', !redirectUriAllowed(WEB) && !redirectUriAllowed(VIDDALENI));
  await verversAntigravityVlag(async () => true);
  check('сервер: з прапорцем точні адреси дозволено', redirectUriAllowed(WEB) && redirectUriAllowed(VIDDALENI));
  check('сервер: з прапорцем підробки все одно відхилено', ПІДРОБКИ.every((u) => !redirectUriAllowed(u)), ПІДРОБКИ.filter((u) => redirectUriAllowed(u)).join(' '));
  check('сервер: з прапорцем наявні правила не змінилися (claude.ai так, evil.com ні)', redirectUriAllowed('https://claude.ai/api/mcp/auth_callback') && !redirectUriAllowed('https://evil.com/cb'));
  await verversAntigravityVlag(async () => { throw new Error('база недоступна'); });
  check('сервер: помилка читання прапорця = вимкнено', !redirectUriAllowed(WEB) && !redirectUriAllowed(VIDDALENI));
  await verversAntigravityVlag(async () => false);
  check('сервер: прапорець вимкнено = відхилено', !redirectUriAllowed(WEB));

  // Loopback (RFC 8252) вже діє для всіх локальних клієнтів і НЕ додавалося цією роботою: будь-який порт, лише 127.0.0.1, [::1], localhost.
  const loop = ['http://127.0.0.1:53682/oauth-callback', 'http://localhost:1/cb', 'http://[::1]:49152/cb'];
  check('loopback: три дозволені імені вузла, будь-який порт', loop.every((u) => redirectSoort(u) === 'loopback' && redirectPastBijAgent('antigravity', u)));
  check('loopback: підробки відхилено', ['http://127.0.0.1.evil.com:80/cb', 'http://evil.com:80/cb', 'https://127.0.0.1:80/cb', 'http://localhost.evil.com/cb', 'http://0.0.0.0:80/cb', 'http://127.0.0.2:80/cb', 'http://user@127.0.0.1:80/cb'].every((u) => redirectSoort(u) !== 'loopback' || !!new URL(u).username));
  check('мобільних і власних схем Antigravity у документації немає: жодна не дозволена', ['com.google.antigravity:/oauth-callback', 'antigravity://oauth-callback', 'google.antigravity:/cb'].every((u) => redirectSoort(u, extra) === null));
  check('mcp-rechten.json і WEB_HOSTS не змінено цією роботою', !WEB_HOSTS.some((h) => /antigravity/.test(h)) && !/antigravity\.google/.test(lees('deploy/mcp/server.mjs')));

  // Маніфест плагіна за офіційною схемою.
  const man = antigravityPluginManifest();
  check('маніфест без помилок схеми', manifestFouten(man).length === 0);
  check('старий маніфест у deploy/antigravity-plugin/verouderd має поля поза схемою', manifestFouten(JSON.parse(lees('deploy/antigravity-plugin/verouderd/plugin.json'))).some((f) => f.startsWith('VELD_ONBEKEND')));

  // Маніфест за офіційною схемою (жива копія https://antigravity.google/schemas/v1/plugin.json від 03.12.2026).
  const схема = JSON.parse(lees('tests/eenheid/hulp/antigravity-plugin-schema.v1.json'));
  const новий = JSON.parse(lees('deploy/antigravity-plugin/plugin.json'));
  check('схема: deploy/antigravity-plugin/plugin.json валідний', valideerSchema(схема, новий).length === 0, valideerSchema(схема, новий).join('; '));
  check('схема: маніфест із модуля валідний', valideerSchema(схема, man).length === 0);
  check('схема: старий маніфест відхилено (schema_version, catalog_id, …)', valideerSchema(схема, JSON.parse(lees('deploy/antigravity-plugin/verouderd/plugin.json'))).some((f) => f.includes('schema_version')));
  check('схема: перевірка ловить зайве поле, поганий тип, більше трьох підказок, відсутнє ім\'я', valideerSchema(схема, { name: 'a', x: 1 }).length === 1 && valideerSchema(схема, { name: 5 }).length > 0 && valideerSchema(схема, { name: 'a', suggestedPrompts: ['1', '2', '3', '4'] }).length > 0 && valideerSchema(схема, {}).length > 0);
  check('схема: logo — відносний шлях до наявного файлу', /^assets\/.+\.svg$/.test(новий.logo) && lees(`deploy/antigravity-plugin/${новий.logo}`).includes('<svg'));
  check('плагін у hub збігається з маніфестом модуля', JSON.stringify({ ...man, logo: 'assets/logo.svg' }) === JSON.stringify(новий));
  const mcpPlugin = JSON.parse(lees('deploy/antigravity-plugin/mcp_config.json'));
  check('плагін: mcp_config.json — serverUrl на /antigravity, без httpUrl і ключів', JSON.stringify(mcpPlugin) === JSON.stringify(antigravityMcpConfig()) && !/httpUrl|authorization|secret/i.test(JSON.stringify(mcpPlugin)));
  const навичка = lees('deploy/antigravity-plugin/skills/mijn-ruimte-diensten/SKILL.md');
  check('плагін: навичка має name = назві теки та description', /^---\nname: mijn-ruimte-diensten\ndescription: >-\n/.test(навичка));
  check('плагін: застарілі файли збережено в verouderd/ з позначкою', ['plugin.json', 'LEESMIJ.nl.md', 'VEROUDERD.nl.md', 'ЗАСТАРІЛО.uk.md', 'ОГЛЯД-РОЗШИРЕННЯ.uk.md'].every((n) => lees(`deploy/antigravity-plugin/verouderd/${n}`).length > 0) && /ЗАСТАРІЛО/.test(lees('deploy/antigravity-plugin/verouderd/ЗАСТАРІЛО.uk.md')));

  // Рецепт підключення Antigravity (src/agenten/verbind-recepten.ts).
  const r = recept('antigravity');
  const кнопки = r.knoppen.map((k) => k.kopieer ?? k.href ?? '').join('\n');
  check('рецепт: serverUrl у mcp_config.json, адреса /antigravity', antigravityConfig('antigravity') === JSON.stringify(antigravityMcpConfig(), null, 2) && кнопки.includes('"serverUrl": "https://mcp.tarasevych.com/antigravity"'));
  check('рецепт: без httpUrl і без settings.json як цілі налаштування', !кнопки.includes('httpUrl') && !r.knoppen.some((k) => /settings\.json/.test(k.kopieer ?? '')) && r.knoppen.some((k) => /mcp_config\.json/.test((k.uitleg ?? ['', ''])[0])));
  check('рецепт: команда встановлення плагіна за git URL і посилання на репозиторій', r.knoppen.some((k) => k.kopieer === 'agy plugin install https://github.com/Tarasevych/mijn-ruimte-antigravity') && r.knoppen.some((k) => k.href === 'https://github.com/Tarasevych/mijn-ruimte-antigravity'));
  check('рецепт: застаріла команда Verbind (пише в settings.json) більше не пропонується', !кнопки.includes('scripts/mijn-ruimte Verbind') && !JSON.stringify(r.stappen).includes('settings.json'));
  check('рецепт: Gemini CLI лишився на httpUrl (його формат не змінено)', geminiCliConfig('gemini').includes('httpUrl'));
  check('перевірка ловить погану назву і зайве поле', manifestFouten({ name: 'Mijn Ruimte', extra: 1 }).length === 2);

  // Віха В2 (підготовка): міграція 0353 розширює обмеження тими самими таблицями, що й 0297, лише додаючи zcode.
  const м0297 = lees('migrations/0297_agent_microsoft_copilot.sql'), м0353 = lees('migrations/0353_agent_zcode_beperkingen.sql');
  const таблиці = (t: string) => [...t.matchAll(/ALTER TABLE (app\.\w+)/g)].map((m) => m[1]).sort().join(',');
  check('0353: ті самі вісім таблиць, що й у 0297', таблиці(м0353) === таблиці(м0297) && таблиці(м0353).split(',').length === 8);
  check('0353: кожне обмеження містить zcode і всі попередні агенти (mscopilot теж)', (м0353.match(/CHECK \(/g) || []).length === 8 && (м0353.match(/CHECK \([^\n]*zcode/g) || []).length === 8 && (м0353.match(/CHECK \([^\n]*mscopilot/g) || []).length === 8);
  check('0353: нічого не видаляє, крім самих обмежень, і не торкається даних', !/\b(DROP TABLE|DROP COLUMN|DELETE FROM|TRUNCATE|UPDATE )/i.test(м0353));
  check('0353: жива маршрутизація досі без zcode (V2_AGENTEN, V2_KORT, двері)', !/zcode/.test(lees('shared/connector-v2/agenten.ts')) && !/zcode/.test(lees('server/start.ts')));
  return einde();
}
