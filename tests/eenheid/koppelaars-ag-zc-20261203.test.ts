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

/** Віха В2 (03.12.2026): /zcode повністю — запис агента, маршрути, прапорець, ключ tvh_, рецепт, плагін, інтерфейс. */
async function віхаВ2(check: (назва: string, умова: boolean, деталі?: string) => void): Promise<void> {
  const { v2Agent, agentUitPadNaam, slugUitPad, agentPad } = await import('../../shared/connector-v2/agenten');
  const { klantVan, KLANTEN } = await import('../../shared/ai-verbinding');
  const { ACHTER_VLAG, zichtbaarMetVlag } = await import('../../shared/connector-v2/nieuwe-koppelaars');
  const { recept: рецепт, zcodeConfig, ZCODE_SLEUTEL_PLEK, ZCODE_MARKT } = await import('../../src/agenten/verbind-recepten');
  const { STANDAARD } = await import('../../shared/connector-v2/rechten');
  const { v2Optie } = await import('../../shared/connector-v2/catalogus');
  const { BORD_AGENTEN } = await import('../../shared/ai-agent-bord');
  const { INTEGRATIES } = await import('../../shared/integraties-catalogus');
  const { AGENT_NAAM, AGENT_ACCENT } = await import('../../shared/markering-agenten');

  // Запис агента.
  const z = v2Agent('zcode');
  check('В2: запис zcode — назва ZCode, клієнт zcode, лише loopback, без веб-адрес і власних схем', z.naam === 'ZCode' && z.klant === 'zcode' && z.loopback === true && z.webHosts.length === 0 && z.appSchemas.length === 0);
  check('В2: адреса /zcode; старої /ai/zcode не було й немає', agentPad('zcode') === '/zcode' && agentUitPadNaam('zcode') === 'zcode' && slugUitPad('/zcode') === 'zcode' && slugUitPad('/ai/zcode') === null);
  check('В2: клієнт «ZCode» і «Z.ai ZCode» → zcode, а AutoClaw лишився AutoClaw', klantVan('ZCode') === 'zcode' && klantVan('Z.ai ZCode') === 'zcode' && klantVan('z code') === 'zcode' && klantVan('AutoClaw') === 'autoclaw' && klantVan('Z.ai') === 'autoclaw' && KLANTEN.some((k) => k.id === 'zcode'));
  check('В2: назва й колір у спільних таблицях', AGENT_NAAM.zcode === 'ZCode' && typeof AGENT_ACCENT.zcode === 'string');

  // OAuth лише через loopback (RFC 8252), без вигаданих адрес повернення.
  check('В2: loopback 127.0.0.1 і [::1] з будь-яким портом проходять', redirectPastBijAgent('zcode', 'http://127.0.0.1:53682/callback') && redirectPastBijAgent('zcode', 'http://[::1]:8080/cb'));
  check('В2: localhost за назвою, https-адреси Z.ai і власні схеми — ні', !redirectPastBijAgent('zcode', 'https://zcode.z.ai/oauth/callback') && !redirectPastBijAgent('zcode', 'zcode://oauth/callback') && !redirectPastBijAgent('zcode', 'https://z.ai/callback') && !redirectPastBijAgent('zcode', 'https://antigravity.google/oauth-callback'));
  check('В2: адреса повернення Antigravity не діє для zcode', ANTIGRAVITY_TERUGKEER.every((u) => !redirectPastBijAgent('zcode', u)));

  // Прапорець: адреса закрита, коли прапорець вимкнено або нечитабельний (тут немає бази — отже вимкнено).
  const v2 = await import('../../backend/connector-v2');
  const дверіЗачинені = await v2.koppelaarDicht('zcode');
  const тіло = дверіЗачинені ? JSON.parse(String(дверіЗачинені.body)) : {};
  check('В2: без прапорця /zcode відповідає 404 з поясненням обома мовами', дверіЗачинені?.statusCode === 404 && тіло.error === 'koppelaar_uit' && тіло.vlag === VLAG_ZCODE && /koppelaar-zcode-v1/.test(тіло.error_description) && !!тіло.uitleg?.uk && !!тіло.uitleg?.nl);
  check('В2: інші агенти прапорця не питають', (await v2.koppelaarDicht('claude')) === null && (await v2.koppelaarDicht('antigravity')) === null);
  const prmДичт = await v2.prmMetVlag('zcode');
  check('В2: метадані /zcode теж закриті без прапорця', prmДичт.statusCode === 404);
  check('В2: без прапорця zcode зникає з переліку сервера', !(await v2.zichtbareV2Agenten()).some((a) => a.slug === 'zcode') && (await v2.zichtbareV2Agenten()).length === V2_AGENTEN.length - 1);
  const рпц = await v2.rpc('zcode', 'Bearer tvh_AAAAAAAAAAAAAAAAAAAAAAAA', '{}');
  check('В2: rpc на /zcode без прапорця — 404, а не 401 (ключ навіть не перевіряється)', рпц.statusCode === 404);
  const стартКод = lees('backend/connector-v2.ts'), стрім = lees('backend/connector-v2-stroom.ts'), маршрути = lees('backend/mcp-connector-routes.ts');
  check('В2: прапорець стоїть на rpc, DELETE, метаданих, потоці й видачі ключів',
    (стартКод.match(/const dicht = await koppelaarDicht\(slug\);/g) || []).length === 2 && /koppelaarDicht\(slug\)/.test(стрім)
    && /v2\.prmMetVlag\(a\)/.test(маршрути) && /zcode && \(await v2\.koppelaarDicht\('zcode'\)\)\) return deps\.fail\('KOPPELAAR_UIT', 404\)/.test(маршрути)
    && /BORD_AGENTEN\.filter\(\(a\) => a\.id !== 'zcode' \|\| zcodeOpen\)/.test(маршрути));
  check('В2: прапорець — вмикач функції, не право (не з backend/vlaggen.ts)', !/from '\.\/vlaggen'/.test(lees('backend/koppelaar-vlag.ts')) && /leesGecacheteVlagRij\(VLAG_ZCODE\)/.test(lees('backend/koppelaar-vlag.ts')));

  // Ключ tvh_, прив'язаний до zcode, з обмеженими правами.
  const конектор = lees('backend/mcp-connector.ts'), консоль = lees('backend/mcp-console.ts');
  check('В2: звичайна перевірка tvh_ приймає лише НЕприв\'язані ключі; для zcode — лише прив\'язані до zcode',
    /AND COALESCE\(to_jsonb\(t\)->>'agent', ''\) = \$2/.test(конектор) && /\[sha256\(token\), agent \?\? ''\]/.test(конектор) && /agentToken\(m\[1\], agent\)/.test(конектор));
  check('В2: консоль /api/mcp/agent відкидає прив\'язаний ключ', /AND to_jsonb\(t\)->>'agent' IS NULL/.test(консоль));
  check('В2: нові ключі для zcode пишуть agent = zcode і ruimte = prive', /ruimte, agent\) VALUES \(\$1, \$2, \$3, \$4, now\(\) \+ interval '\$\{MCP_CONSOLE_LIMITS\.tokenDays\} days', 'prive', \$5\)/.test(консоль));
  check('В2: ключ zcode завжди в приватному просторі', /ruimte: 'prive', agent, limietSleutel/.test(конектор));
  const права = v2.ZCODE_SLEUTEL_RECHTEN;
  check('В2: права ключів zcode = безпечна типова множина (лише читання, низький ризик, не чутливе, лише приватне)',
    права.kanten.join() === 'gebruiker' && права.sleutels.join() === STANDAARD(['gebruiker']).join() && права.sleutels.length > 0
    && права.sleutels.every((k) => { const o = v2Optie(k); return !!o && o.soort === 'lezen' && o.risico === 'laag' && !o.gevoelig && o.kant === 'gebruiker'; }));
  check('В2: на /zcode неприв\'язаний або чужий tvh_ дає 401', /if \(!sleutel\) return unauthorizedV2\(slug, true\);/.test(стартКод));
  const м0354 = lees('migrations/0354_zcode_agentsleutel.sql');
  check('0354: лише додає колонку agent з обмеженням на zcode, нічого не видаляє', /ADD COLUMN IF NOT EXISTS agent text;/.test(м0354) && /CHECK \(agent IS NULL OR agent IN \('zcode'\)\)/.test(м0354) && !/\b(DROP|DELETE|TRUNCATE|UPDATE|RENAME)\b/i.test(м0354));

  // Рецепт ZCode.
  const рz = рецепт('zcode');
  const конфіг = JSON.parse(zcodeConfig('zcode'));
  check('В2: рецепт — перша кнопка створює ключ, далі налаштування й ринок плагінів', рz.knoppen[0]?.soort === 'sleutel' && рz.knoppen.some((k) => k.soort === 'config') && рz.knoppen.some((k) => k.kopieer === ZCODE_MARKT));
  check('В2: налаштування — mcp.servers.mijn-ruimte: type http, url /zcode, Authorization Bearer', конфіг.mcp.servers['mijn-ruimte'].type === 'http' && конфіг.mcp.servers['mijn-ruimte'].url === 'https://mcp.tarasevych.com/zcode' && конфіг.mcp.servers['mijn-ruimte'].headers.Authorization === `Bearer ${ZCODE_SLEUTEL_PLEK}`);
  check('В2: у рецепті немає справжніх ключів, лише місце для нього', !/tvh_[A-Za-z0-9_-]{20,}/.test(JSON.stringify(рz)) && JSON.stringify(рz).includes(ZCODE_SLEUTEL_PLEK));
  check('В2: рецепт згадує ~/.zcode/cli/config.json, .zcode/config.json і кнопку «Trust»', /~\/\.zcode\/cli\/config\.json/.test(JSON.stringify(рz)) && /\.zcode\/config\.json/.test(JSON.stringify(рz)) && /«Trust»/.test(JSON.stringify(рz.stappen)));
  check('В2: рецепт чесно каже про OAuth лише через loopback і про прапорець', /loopback/.test(рz.grens?.[0] ?? '') && /RFC 8252/.test(рz.grens?.[0] ?? '') && /koppelaar-zcode-v1/.test(рz.vereist?.[0] ?? ''));

  // Плагін ZCode і ринок плагінів.
  const zman = JSON.parse(lees('deploy/antigravity-plugin/.zcode-plugin/plugin.json'));
  const ринок = JSON.parse(lees('deploy/antigravity-plugin/marketplace.json'));
  const назва = /^[a-z0-9][a-z0-9._-]{0,127}$/;
  check('плагін ZCode: назва за правилом ZCode, сервер /zcode з Authorization із прихованого поля', назва.test(zman.name) && zman.mcpServers['mijn-ruimte'].url === 'https://mcp.tarasevych.com/zcode' && zman.mcpServers['mijn-ruimte'].headers.Authorization === 'Bearer ${user_config.sleutel}');
  check('плагін ZCode: поле для ключів обов\'язкове й приховане (sensitive)', zman.userConfig?.sleutel?.sensitive === true && zman.userConfig?.sleutel?.required === true && zman.userConfig?.sleutel?.type === 'string');
  check('ринок плагінів: name, plugins[] з mijn-ruimte і source "./", та сама версія', назва.test(ринок.name) && ринок.plugins.length === 1 && ринок.plugins[0].name === zman.name && ринок.plugins[0].source === './' && ринок.plugins[0].version === zman.version);
  check('плагін ZCode і ринок без справжніх ключів', !/tvh_[A-Za-z0-9_-]{20,}/.test(JSON.stringify([zman, ринок])));

  // Інтерфейс: приховування за прапорцем.
  check('інтерфейс: zcode прихований за koppelaar-zcode-v1, інші агенти — ні', ACHTER_VLAG.zcode === VLAG_ZCODE && !zichtbaarMetVlag('zcode', () => false) && zichtbaarMetVlag('zcode', (s) => s === VLAG_ZCODE) && zichtbaarMetVlag('claude', () => false));
  check('інтерфейс: zcode є на дошці й у каталозі (з тим самим id для фільтра)', BORD_AGENTEN.some((a) => a.id === 'zcode') && INTEGRATIES.some((i) => i.id === 'zcode' && i.logo === 'zcode'));
  const zich = lees('src/connector-v2/zichtbare-agenten.ts');
  check('інтерфейс: списки беруть агентів через фільтр прапорця', /useVlag\(VLAG_ZCODE\)/.test(zich)
    && ['src/connector-v2/ConnectorsTab.tsx', 'src/agenten/AgentCatalogus.tsx', 'src/agenten/AgentBord.tsx', 'src/integraties/Integraties.tsx', 'src/integraties/CatalogusV2.tsx', 'src/McpDienstWeergave.tsx', 'src/AIDienstWeergave.tsx', 'src/agenten/SiteSchakelaars.tsx'].every((f) => /zichtbare-agenten/.test(lees(f))));
  check('інтерфейс: кнопка створення ключів лише для людини, сам ключ прихований від ШІ', /alleenMens\(\(\) => maak\(\)\)/.test(lees('src/agenten/AgentVerbinden.tsx')) && /verborgenVoorAi/.test(lees('src/agenten/AgentVerbinden.tsx')));
  const logo = JSON.parse(lees('src/merk/officieel/HERKOMST.json')).regels.find((r: { sleutel: string }) => r.sleutel === 'zcode');
  check('логотип: справжній знак із zcode.z.ai з джерелом і sha256', logo?.soort === 'officiele-site' && /^https:\/\/zcode\.z\.ai\//.test(logo.bronUrl) && /^[0-9a-f]{64}$/.test(logo.sha256));

  // Сценарій мосту: Verbind для Antigravity пише serverUrl у mcp_config.json; режим Gemini CLI без змін.
  const { mkdtempSync, mkdirSync, writeFileSync, existsSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { spawnSync } = await import('node:child_process');
  const дім = mkdtempSync(join(tmpdir(), 'mr-verbind-'));
  try {
    mkdirSync(join(дім, '.gemini', 'config'), { recursive: true });
    writeFileSync(join(дім, '.gemini', 'config', 'mcp_config.json'), JSON.stringify({ mcpServers: { ander: { serverUrl: 'https://voorbeeld.invalid/mcp' } } }));
    const запуск = (url: string, ...extra: string[]) => spawnSync(process.execPath, ['.agents/skills/mijn-ruimte/scripts/mijn-ruimte', 'Verbind', '--url', url, ...extra], { env: { ...process.env, HOME: дім, USERPROFILE: дім, MIJN_RUIMTE_URL: '' }, encoding: 'utf8' });
    const а = запуск('https://mcp.tarasevych.com/antigravity');
    const mcpCfg = JSON.parse(lees(join(дім, '.gemini', 'config', 'mcp_config.json')));
    check('Verbind: Antigravity — serverUrl у ~/.gemini/config/mcp_config.json, чужі сервери збережено', а.status === 0 && mcpCfg.mcpServers['mijn-ruimte'].serverUrl === 'https://mcp.tarasevych.com/antigravity' && !('httpUrl' in mcpCfg.mcpServers['mijn-ruimte']) && mcpCfg.mcpServers.ander?.serverUrl === 'https://voorbeeld.invalid/mcp');
    check('Verbind: Antigravity більше не пише httpUrl у ~/.gemini/settings.json', !existsSync(join(дім, '.gemini', 'settings.json')));
    const г = запуск('https://mcp.tarasevych.com/gemini');
    const налГ = JSON.parse(lees(join(дім, '.gemini', 'settings.json')));
    check('Verbind: режим Gemini CLI не змінено (httpUrl у settings.json)', г.status === 0 && налГ.mcpServers['mijn-ruimte'].httpUrl === 'https://mcp.tarasevych.com/gemini');
    check('Verbind: сценарій знає /zcode', /'opencode', 'zcode'\]\.includes\(pad\)/.test(lees('.agents/skills/mijn-ruimte/scripts/mijn-ruimte')));
  } finally { rmSync(дім, { recursive: true, force: true }); }
}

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

  // Віха В2 (03.12.2026): zcode під'єднано до живої маршрутизації; чи відповідає адреса, вирішує прапорець (нижче).
  check('В2: zcode у V2_AGENTEN і серед публічних адрес', V2_AGENTEN.some((a) => a.slug === 'zcode') && AGENT_PADNAMEN.includes('zcode'));
  check('В2: server/start.ts знає /zcode у V2_KORT, V2_KORT_PRM і V2_STROOM, але не в старому /ai/',
    /const V2_KORT = [^\n]*\|zcode\)/.test(lees('server/start.ts')) && /const V2_KORT_PRM = [^\n]*\|zcode\)/.test(lees('server/start.ts'))
    && /const V2_STROOM = [^\n]*\|zcode\)/.test(lees('server/start.ts')) && !/const V2_OUD[^\n]*zcode/.test(lees('server/start.ts')));
  check('В2: двері MCP знають /zcode і досі без child_process і sudo', /const AGENT_SLUGS = [^\n]*\|zcode\)\$/.test(lees('deploy/mcp/server.mjs')) && !/from "node:child_process"/.test(lees('deploy/mcp/server.mjs')) && !/\bsudo\b/.test(lees('deploy/mcp/server.mjs').replace(/\/\/.*$/gm, '')));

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
  check('рецепт: команда автоматичного підключення мосту Verbind і посилання на канонічне сховище Tarasevych/hub', r.knoppen.some((k) => k.kopieer === 'node .agents/skills/mijn-ruimte/scripts/mijn-ruimte Verbind --url https://mcp.tarasevych.com/antigravity') && r.knoppen.some((k) => k.href === 'https://github.com/Tarasevych/hub'));
  check('рецепт: згадує OAuth 2.1, /mr та mijn_ruimte_start_context і не спрямовує в settings.json', JSON.stringify(r.stappen).includes('OAuth 2.1') && JSON.stringify(r.stappen).includes('/mr') && JSON.stringify(r.stappen).includes('mijn_ruimte_start_context') && !r.knoppen.some((k) => /settings\.json/.test(k.kopieer ?? '')) && !JSON.stringify(r.stappen).includes('settings.json'));
  check('рецепт: Gemini CLI лишився на httpUrl (його формат не змінено)', geminiCliConfig('gemini').includes('httpUrl'));
  check('перевірка ловить погану назву і зайве поле', manifestFouten({ name: 'Mijn Ruimte', extra: 1 }).length === 2);

  // Віха В2 (підготовка): міграція 0353 розширює обмеження тими самими таблицями, що й 0297, лише додаючи zcode.
  const м0297 = lees('migrations/0297_agent_microsoft_copilot.sql'), м0353 = lees('migrations/0353_agent_zcode_beperkingen.sql');
  const таблиці = (t: string) => [...t.matchAll(/ALTER TABLE (app\.\w+)/g)].map((m) => m[1]).sort().join(',');
  check('0353: ті самі вісім таблиць, що й у 0297', таблиці(м0353) === таблиці(м0297) && таблиці(м0353).split(',').length === 8);
  check('0353: кожне обмеження містить zcode і всі попередні агенти (mscopilot теж)', (м0353.match(/CHECK \(/g) || []).length === 8 && (м0353.match(/CHECK \([^\n]*zcode/g) || []).length === 8 && (м0353.match(/CHECK \([^\n]*mscopilot/g) || []).length === 8);
  check('0353: нічого не видаляє, крім самих обмежень, і не торкається даних', !/\b(DROP TABLE|DROP COLUMN|DELETE FROM|TRUNCATE|UPDATE )/i.test(м0353));
  check('0353: обмеження бази знають zcode, бо В2 тепер у живій маршрутизації', /zcode/.test(lees('shared/connector-v2/agenten.ts')) && /zcode/.test(lees('server/start.ts')));

  await віхаВ2(check);
  return einde();
}
