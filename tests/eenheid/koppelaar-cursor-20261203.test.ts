// KOPPELAAR-CURSOR-001 (03.12.2026) — plug-in en koppelaar Cursor (/cursor) achter de vlag koppelaar-cursor-v1.
// Випробування: плагін за офіційною схемою Cursor, суворі адреси повернення лише за прапорцем, ключ tvh_ для cursor, рецепт, міграція.
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { checker } from './hulp/nep-google';
import { redirectPastBijAgent, agentUrl, v2Agent } from '../../shared/connector-v2/agenten';
import { CURSOR_TERUGKEER as TERUG_VERBINDING, redirectSoort } from '../../shared/ai-verbinding';
import {
  CURSOR_PLUGIN_REPO, CURSOR_TERUGKEER, CURSOR_SLEUTEL_VARIABELE, VLAG_CURSOR, cursorLokaleOpdracht, cursorPluginMcpJson,
  cursorPluginSleutelMcpJson, cursorSleutelMcpJson, cursorTerugkeerToegestaan,
} from '../../shared/connector-v2/koppelaar-cursor';
import { cursorReceptV1, recept } from '../../src/agenten/verbind-recepten';
import { SLEUTEL_RE, VLAG_UITLEG } from '../../shared/vlaggen';

const lees = (p: string) => readFileSync(p, 'utf8');
const json = (p: string) => JSON.parse(lees(p));
const PLUGIN = 'deploy/cursor-plugin';
/** Офіційна схема Cursor (cursor/plugins/schemas/plugin.schema.json @ ee0b0d82): дозволені поля верхнього рівня маніфесту. */
const SCHEMA_VELDEN = new Set(['name', 'displayName', 'description', 'version', 'minClientVersions', 'author', 'publisher', 'homepage', 'repository', 'license', 'logo', 'keywords', 'category', 'tags', 'commands', 'agents', 'skills', 'rules', 'hooks', 'variables', 'mcpServers']);
const MARKT_VELDEN = new Set(['name', 'owner', 'metadata', 'plugins']);
const NAAM_RE = /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/;

export async function main(): Promise<number> {
  const { check, einde } = checker('koppelaar-cursor');

  // ---- прапорець і міграція
  check('прапорець: назва за правилом і опис у VLAG_UITLEG обома мовами', SLEUTEL_RE.test(VLAG_CURSOR) && VLAG_CURSOR === 'koppelaar-cursor-v1'
    && ['naam', 'wat', 'wanneer', 'gevolg'].every((k) => { const v = (VLAG_UITLEG[VLAG_CURSOR] as any)?.[k]; return Array.isArray(v) && v[0] && v[1]; }));
  const м = lees('migrations/0355_koppelaar_cursor_vlag_en_sleutel.sql');
  check('0355: прапорець вимкнений (false, false) і не перезаписує стан власника', м.includes(`'${VLAG_CURSOR}'`) && /false, false\)/.test(м) && /ON CONFLICT \(sleutel\) DO NOTHING/.test(м));
  check('0355: опис прапорця не довший за 300 символів', (() => { const o = /'(Плагін Cursor[^']*)'/.exec(м)?.[1] ?? ''; return o.length > 0 && o.length <= 300; })());
  check('0355: обмеження ключів знає zcode і cursor, нічого не видаляє з даних', /CHECK \(agent IS NULL OR agent IN \('zcode', 'cursor'\)\)/.test(м) && !/\b(DROP TABLE|DROP COLUMN|DELETE FROM|TRUNCATE|UPDATE )/i.test(м));
  check('0355: наступний вільний номер після 0354, без двійника', readdirSync('migrations').filter((n) => n.startsWith('0355')).length === 1 && existsSync('migrations/0354_zcode_agentsleutel.sql'));

  // ---- адреси повернення
  check('адреси Cursor дослівно з документації (дві, без схеми cursor://)', CURSOR_TERUGKEER.length === 2 && CURSOR_TERUGKEER[0] === 'https://www.cursor.com/agents/mcp/oauth/callback' && CURSOR_TERUGKEER[1] === 'http://localhost:8787/callback' && TERUG_VERBINDING === CURSOR_TERUGKEER);
  check('без прапорця: обидві документовані адреси проходять (як і раніше)', CURSOR_TERUGKEER.every((u) => redirectPastBijAgent('cursor', u)));
  check('без прапорця: стара поведінка не змінена (інший шлях cursor.com, інший порт loopback, cursor://)',
    redirectPastBijAgent('cursor', 'https://cursor.com/oauth/elders') && redirectPastBijAgent('cursor', 'http://127.0.0.1:53111/cb') && redirectPastBijAgent('cursor', 'cursor://anysphere.cursor-mcp/oauth/callback'));
  const strikt = { cursorStrikt: true };
  check('з прапорцем: лише дві документовані адреси, точним збігом', CURSOR_TERUGKEER.every((u) => redirectPastBijAgent('cursor', u, [], strikt)));
  check('з прапорцем: усе інше для cursor відкинуто', [
    'https://cursor.com/agents/mcp/oauth/callback', 'https://www.cursor.com/agents/mcp/oauth/callback/', 'https://www.cursor.com/agents/mcp/oauth/callback?x=1',
    'https://evil.www.cursor.com/agents/mcp/oauth/callback', 'http://localhost:8788/callback', 'http://127.0.0.1:8787/callback', 'http://localhost:8787/callback/',
    'cursor://anysphere.cursor-mcp/oauth/callback', 'https://WWW.cursor.com/agents/mcp/oauth/callback',
  ].every((u) => !redirectPastBijAgent('cursor', u, [], strikt)));
  check('з прапорцем: власне повернення сайту й додаткові адреси власника діють і далі', redirectPastBijAgent('cursor', 'https://mcp.tarasevych.com/oauth-terug', ['https://mcp.tarasevych.com/oauth-terug'], strikt));
  check('суворість стосується лише cursor (інші агенти не змінені)', redirectPastBijAgent('claude', 'https://claude.ai/api/mcp/auth_callback', [], strikt) && !redirectPastBijAgent('claude', CURSOR_TERUGKEER[0], [], strikt));
  check('чиста перевірка без нормалізації', cursorTerugkeerToegestaan(CURSOR_TERUGKEER[0]) && !cursorTerugkeerToegestaan(' ' + CURSOR_TERUGKEER[0]) && !cursorTerugkeerToegestaan(undefined as unknown as string));
  check('загальний фільтр реєстрації пропускає обидві адреси', CURSOR_TERUGKEER.every((u) => redirectSoort(u) !== null));
  const конектор = lees('backend/mcp-connector.ts');
  check('авторизація читає прапорець лише для cursor і передає cursorStrikt', /const cursorStrikt = agent === 'cursor' && \(await cursorKoppelaarAan\(\)\);/.test(конектор) && /\{ cursorStrikt \}\)\) \{/.test(конектор));
  const vlagMod = lees('backend/koppelaar-vlag.ts');
  check('прапорець — вмикач функції з кешу прапорців, не з backend/vlaggen.ts; помилка = вимкнено', /leesGecacheteVlagRij\(VLAG_CURSOR\)\)\?\.aan === true; \} catch \{ return false; \}/.test(vlagMod) && !/from '\.\/vlaggen'/.test(vlagMod));
  const { cursorKoppelaarAan } = await import('../../backend/koppelaar-vlag');
  check('без бази даних прапорець читається як вимкнений', (await cursorKoppelaarAan()) === false);

  // ---- ключ tvh_, прив'язаний до cursor
  const v2 = await import('../../backend/connector-v2');
  const старт = lees('backend/connector-v2.ts'), маршрути = lees('backend/mcp-connector-routes.ts'), консоль = lees('backend/mcp-console.ts');
  check('на /cursor ключ tvh_ перевіряється лише з прапорцем і лише як прив\'язаний до cursor',
    /if \(slug === 'cursor' && \/\^Bearer\\s\+tvh_\/i\.test/.test(старт) && /if \(!\(await cursorKoppelaarAan\(\)\)\) return unauthorizedV2\(slug, true\);/.test(старт) && /authenticateGebondenSleutel\(authorization, 'cursor'\)/.test(старт));
  const відповідь = await v2.koppelingVan('cursor', 'Bearer tvh_AAAAAAAAAAAAAAAAAAAAAAAA');
  check('без прапорця tvh_ на /cursor дає 401 invalid_token (як і раніше)', 'statusCode' in відповідь && відповідь.statusCode === 401 && /invalid_token/.test(String((відповідь as any).headers?.['WWW-Authenticate'] ?? '')));
  check('права ключа cursor = ті самі безпечні права, що й у zcode', v2.GEBONDEN_SLEUTEL_RECHTEN === v2.ZCODE_SLEUTEL_RECHTEN && v2.ZCODE_SLEUTEL_RECHTEN.kanten.join() === 'gebruiker');
  check('видача ключа cursor лише на прохання gebonden і лише з прапорцем', /const cursor = body\.klant === 'cursor' && body\.gebonden === true;/.test(маршрути) && /if \(cursor && !\(await cursorKoppelaarAan\(\)\)\) return deps\.fail\('KOPPELAAR_UIT', 404\);/.test(маршрути) && /zcode \? 'zcode' : cursor \? 'cursor' : null/.test(маршрути));
  check('ключ cursor записується з agent = cursor у приватному просторі', /agent: 'zcode' \| 'cursor' \| null, termijn: SiteTermijn\)/.test(консоль));
  check('консоль /api/mcp/agent і далі відкидає будь-який прив\'язаний ключ', /AND to_jsonb\(t\)->>'agent' IS NULL/.test(консоль));
  check('тип прив\'язаних агентів: zcode і cursor', /export type GebondenAgent = 'zcode' \| 'cursor';/.test(конектор));

  // ---- рецепт і інтерфейс
  const старий = recept('cursor'), новий = recept('cursor', { cursorV1: true });
  check('без прапорця рецепт Cursor такий самий, як раніше (одна кнопка «Add to Cursor» першою)', старий.knoppen[0].soort === 'deeplink' && !старий.knoppen.some((k) => k.soort === 'sleutel') && JSON.stringify(старий) === JSON.stringify(recept('cursor', {})));
  check('з прапорцем: головна кнопка — кабінет Cursor (працює й на телефоні)', новий.knoppen[0].soort === 'web' && новий.knoppen[0].href === 'https://cursor.com/dashboard/plugins');
  check('з прапорцем: адреса репозиторію плагіна, сервер одним кліком, локальний плагін, ключ', новий.knoppen.some((k) => k.kopieer === CURSOR_PLUGIN_REPO) && новий.knoppen.some((k) => k.soort === 'deeplink' && /^cursor:\/\/anysphere\.cursor-deeplink\/mcp\/install\?/.test(k.href ?? '')) && новий.knoppen.some((k) => k.kopieer === cursorLokaleOpdracht()) && новий.knoppen.some((k) => k.soort === 'sleutel'));
  check('з прапорцем: чесна межа (Teams/Enterprise) і умова прапорця', /Teams/.test(новий.grens?.[0] ?? '') && /koppelaar-cursor-v1/.test(новий.vereist?.[0] ?? '') && JSON.stringify(новий) === JSON.stringify(cursorReceptV1()));
  check('прапорець не змінює рецепти інших агентів', JSON.stringify(recept('zcode', { cursorV1: true })) === JSON.stringify(recept('zcode')) && JSON.stringify(recept('claude', { cursorV1: true })) === JSON.stringify(recept('claude')));
  check('локальна команда кладе лише теку плагіна в ~/.cursor/plugins/local', /plugins\/mijn-ruimte ~\/\.cursor\/plugins\/local\/mijn-ruimte$/.test(cursorLokaleOpdracht()) && !/sudo|rm -rf|curl .*\| *sh/.test(cursorLokaleOpdracht()));
  check('налаштування з ключем — лише url і Authorization, без інших полів', (() => { const d = JSON.parse(cursorSleutelMcpJson('tvh_X')); const s = d.mcpServers['mijn-ruimte']; return Object.keys(s).join() === 'url,headers' && s.url === agentUrl('cursor') && s.headers.Authorization === 'Bearer tvh_X'; })());
  const вікно = lees('src/agenten/AgentVerbinden.tsx'), картка = lees('src/connector-v2/ConnectorsTab.tsx');
  check('сторінка агента читає прапорець і просить прив\'язаний ключ для cursor', /const cursorV1 = useVlag\(VLAG_CURSOR\);/.test(вікно) && /recept\(slug, \{ cursorV1 \}\)/.test(вікно) && /slug === 'cursor' \? \{ gebonden: true \} : \{\}/.test(вікно));
  check('рядок «Плагін Cursor» на картці лише з прапорцем і лише для cursor', /const cursorPlugin = useVlag\(VLAG_CURSOR\) && a\.slug === 'cursor';/.test(картка) && /data-v2-plugin='cursor'/.test(картка));
  check('стилі рядка лише на змінних теми', (() => { const css = lees('src/connector-v2/beheer.css').split('\n').filter((r) => r.startsWith('.v2b-kaart-plugin')).join('\n'); return css.length > 0 && !/#[0-9a-f]{3,8}\b|rgb\(/i.test(css); })());
  check('агент cursor — той самий запис (адреса /cursor не змінена)', agentUrl('cursor') === 'https://mcp.tarasevych.com/cursor' && v2Agent('cursor').klant === 'cursor');

  // ---- плагін (копія публічного репозиторію)
  const markt = json(`${PLUGIN}/.cursor-plugin/marketplace.json`);
  check('ринок: лише поля схеми, назва, власник, два плагіни з різними назвами', Object.keys(markt).every((k) => MARKT_VELDEN.has(k)) && NAAM_RE.test(markt.name) && !!markt.owner?.name && markt.plugins.length === 2 && new Set(markt.plugins.map((p: any) => p.name)).size === 2);
  for (const e of markt.plugins) {
    const dir = join(PLUGIN, e.source), pj = json(join(dir, '.cursor-plugin/plugin.json'));
    check(`${e.name}: маніфест лише з полів офіційної схеми, назва збігається`, Object.keys(pj).every((k) => SCHEMA_VELDEN.has(k)) && pj.name === e.name && NAAM_RE.test(pj.name) && /^\d+\.\d+\.\d+$/.test(pj.version));
    check(`${e.name}: шляхи відносні й існують`, ['skills', 'rules', 'agents', 'commands', 'mcpServers', 'logo'].every((k) => pj[k] === undefined || (typeof pj[k] === 'string' && !pj[k].includes('..') && !pj[k].startsWith('/') && existsSync(join(dir, pj[k])))));
    check(`${e.name}: без хуків`, pj.hooks === undefined && !existsSync(join(dir, 'hooks')));
    const mcp = lees(join(dir, 'mcp.json'));
    check(`${e.name}: сервер MCP лише на https://mcp.tarasevych.com/cursor`, JSON.parse(mcp).mcpServers['mijn-ruimte'].url === agentUrl('cursor'));
    check(`${e.name}: кожна змінна \${…} оголошена в variables`, [...mcp.matchAll(/\$\{([A-Z0-9_]+)\}/g)].every((m) => !!pj.variables?.properties?.[m[1]]));
  }
  check('плагін OAuth = cursorPluginMcpJson()', JSON.stringify(json(`${PLUGIN}/plugins/mijn-ruimte/mcp.json`)) === JSON.stringify(cursorPluginMcpJson()));
  check('плагін з ключем = cursorPluginSleutelMcpJson(), лише заповнювач', JSON.stringify(json(`${PLUGIN}/plugins/mijn-ruimte-sleutel/mcp.json`)) === JSON.stringify(cursorPluginSleutelMcpJson()) && json(`${PLUGIN}/plugins/mijn-ruimte-sleutel/.cursor-plugin/plugin.json`).variables.required[0] === CURSOR_SLEUTEL_VARIABELE);
  const усі = readdirSync(PLUGIN, { recursive: true }).map(String).filter((f) => !f.includes('/.git/')).map((f) => join(PLUGIN, f)).filter((f) => /\.(json|md|mdc)$/.test(f));
  check('у плагіні немає секретів', усі.every((f) => !/tvh_[A-Za-z0-9_-]{20,}|gh[pousr]_[A-Za-z0-9]{20,}|BEGIN [A-Z ]*PRIVATE KEY|sk-[A-Za-z0-9]{20,}/.test(lees(f))));
  check('передмова навичок, субагента, команди й правил', усі.filter((f) => /SKILL\.md$|\/agents\/|\/commands\//.test(f)).every((f) => /^---\nname: [a-z0-9-]+\ndescription: /.test(lees(f)))
    && усі.filter((f) => f.endsWith('.mdc')).every((f) => /^---\ndescription: .+\nalwaysApply: (true|false)\n---/.test(lees(f))));
  check('мова плагіна: без чужих літер і без дієприкметників на -учий/-ючий', усі.every((f) => !/[\u0401\u0451\u042A\u044A\u042B\u044B\u042D\u044D]/.test(lees(f)) && !/[а-яіїєґ]+(учий|ючий|ачий|ячий)\b/i.test(lees(f))));

  // ---- справжня база (лише коли задано DATABASE_URL): міграція 0355, прив'язка ключа й прапорець наживо
  if (process.env.DATABASE_URL) {
    const { getPool } = await import('../../server/platform/pg');
    const { issuePriveToken } = await import('../../backend/mcp-console');
    const { agentToken } = await import('../../backend/mcp-connector');
    const { wisVlagGeheugen } = await import('../../backend/vlaggen-geheugen');
    const pool = getPool('systeem');
    const рядок = (await pool.query(`SELECT aan, standaard FROM app.feature_flags WHERE sleutel = $1`, [VLAG_CURSOR])).rows[0];
    check('база: прапорець koppelaar-cursor-v1 є і вимкнений', !!рядок && рядок.aan === false && рядок.standaard === false);
    const id = `cursor-proef-${Date.now()}`;
    await pool.query(`INSERT INTO app.records (tbl, id, data) VALUES ('users', $1, $2::jsonb)`, [id, JSON.stringify({ status: 'approved', role: 'member', email: `${id}@voorbeeld.invalid`, entitlements: ['api-platform'] })]);
    try {
      const t = await issuePriveToken(id, 'Cursor', 'cursor', '30d');
      const сирий = String((t as any)?.token ?? '');
      check('база: ключ для cursor видано (agent = cursor)', /^tvh_/.test(сирий) && (await pool.query(`SELECT agent FROM app.mcp_console_tokens WHERE user_id = $1`, [id])).rows[0]?.agent === 'cursor');
      check('база: прив\'язаний ключ не діє як звичайний і не діє для zcode', (await agentToken(сирий)) === null && (await agentToken(сирий, 'zcode')) === null);
      check('база: прив\'язаний ключ діє лише для cursor', (await agentToken(сирий, 'cursor'))?.user_id === id);
      let відмова = false; try { await pool.query(`INSERT INTO app.mcp_console_tokens (user_id, name, prefix, token_hash, ruimte, agent) VALUES ($1, 'x', 'tvh_x', $2, 'prive', 'grok')`, [id, `h-${id}`]); } catch { відмова = true; }
      check('база: обмеження відкидає агента поза переліком (grok)', відмова);
      const v2 = await import('../../backend/connector-v2');
      const без = await v2.koppelingVan('cursor', `Bearer ${сирий}`);
      check('база: прапорець вимкнено → ключ cursor на /cursor дає 401', 'statusCode' in без && без.statusCode === 401);
      await pool.query(`UPDATE app.feature_flags SET aan = true WHERE sleutel = $1`, [VLAG_CURSOR]); wisVlagGeheugen();
      const з = await v2.koppelingVan('cursor', `Bearer ${сирий}`);
      check('база: прапорець увімкнено → ключ cursor на /cursor пускає з безпечними правами', !('statusCode' in з) && (з as any).koppeling?.agent === 'cursor' && (з as any).rechten?.kanten?.join() === 'gebruiker');
      const чужий = await v2.koppelingVan('zcode', `Bearer ${сирий}`);
      check('база: той самий ключ на /zcode не діє', 'statusCode' in чужий);
    } finally {
      await pool.query(`UPDATE app.feature_flags SET aan = false WHERE sleutel = $1`, [VLAG_CURSOR]); wisVlagGeheugen();
      await pool.query(`DELETE FROM app.mcp_console_tokens WHERE user_id = $1`, [id]);
      await pool.query(`DELETE FROM app.records WHERE tbl = 'users' AND id = $1`, [id]);
    }
  } else check('база: пропущено (немає DATABASE_URL) — перевіряється окремо', true);

  return einde();
}
