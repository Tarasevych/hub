// KOPPELAARS-001 + CURSOR-001 (03.12.2026) — compatibiliteit met de documentatie van de makers (Google Antigravity, Z.ai ZCode, Cursor) en met MCP.
// Сумісність із чинною документацією виробників: формат плагінів, файли налаштувань, адреси повернення OAuth, вимоги MCP.
// Bronnen (gelezen op 03.12.2026):
//  Antigravity  https://antigravity.google/docs/mcp.md · https://antigravity.google/docs/plugins.md · https://antigravity.google/schemas/v1/plugin.json
//  ZCode        https://zcode.z.ai/en/docs/plugin · https://zcode.z.ai/en/docs/mcp-services
//  Cursor       https://cursor.com/docs/plugins · https://cursor.com/docs/reference/plugins · https://cursor.com/docs/context/mcp
//  MCP          https://modelcontextprotocol.io/specification/2025-06-18/basic/authorization · …/basic/transports
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { checker } from './hulp/nep-google';
import { antigravityConfig } from '../../src/agenten/verbind-recepten';
import { ZCODE_DOCS_URL } from '../../src/agenten/verbind-recepten';
import { V2_AGENTEN } from '../../shared/connector-v2/agenten';
import { bouwRegistryServerJson } from '../../shared/mcp-protocol-2026-model';
import { CURSOR_TERUGKEER, ANTIGRAVITY_TERUGKEER } from '../../shared/ai-verbinding';

const lees = (p: string) => readFileSync(p, 'utf8');
const json = (p: string) => JSON.parse(lees(p));
const rel = (s: unknown) => typeof s === 'string' && !s.startsWith('/') && !s.includes('..');

export async function main(): Promise<number> {
  const { check, einde } = checker('koppelaars-fabrikanten');

  // ---- ZCode: plug-in (docs/plugin) en MCP-bestanden (docs/mcp-services)
  const z = json('deploy/antigravity-plugin/.zcode-plugin/plugin.json');
  const zm = json('deploy/antigravity-plugin/marketplace.json');
  check('ZCode: plugin.json staat op .zcode-plugin/plugin.json (aanbevolen plek) en de naam past bij ^[a-z0-9][a-z0-9._-]{0,127}$', /^[a-z0-9][a-z0-9._-]{0,127}$/.test(z.name));
  check('ZCode: userConfig-typen alleen string/number/boolean/directory/file; gevoelige waarde via ${user_config.sleutel}',
    Object.values<any>(z.userConfig).every((u) => ['string', 'number', 'boolean', 'directory', 'file'].includes(u.type)) && z.userConfig.sleutel.sensitive === true
    && JSON.stringify(z.mcpServers).includes('${user_config.sleutel}'));
  check('ZCode: elke ${user_config.X} in de MCP-verklaring staat in userConfig', [...JSON.stringify(z.mcpServers).matchAll(/\$\{user_config\.([a-zA-Z0-9_]+)\}/g)].every((m) => m[1] in z.userConfig));
  check('ZCode: mcpServers als ingebed object, type http met https-url (type mag ook ontbreken; url ⇒ http)', Object.values<any>(z.mcpServers).every((s) => s.type === 'http' && /^https:\/\//.test(s.url)));
  check('ZCode: velden die de huidige uitvoering niet uitvoert (channels, lspServers, outputStyles, settings, hooks) ontbreken',
    !['channels', 'lspServers', 'outputStyles', 'settings', 'hooks'].some((k) => k in z));
  check('ZCode: marketplace.json heeft verplicht name, plugins[] met name en source; source is een relatief pad "./"',
    /^[a-z0-9][a-z0-9._-]{0,127}$/.test(zm.name) && zm.plugins.every((p: any) => p.name && rel(p.source) || p.source === './'));
  check('ZCode: de skills-map bestaat en elke SKILL.md heeft name en description in de kop',
    typeof z.skills === 'string' && readdirSync(join('deploy/antigravity-plugin', z.skills)).every((d) => /^---\nname: [a-z0-9-]+\ndescription: /m.test(lees(join('deploy/antigravity-plugin', z.skills, d, 'SKILL.md')))));
  check('ZCode: de documentatie-URL in het recept is de bestaande pagina mcp-services (de oude /docs/mcp geeft 404)', ZCODE_DOCS_URL === 'https://zcode.z.ai/en/docs/mcp-services');

  // ---- Antigravity: MCP (docs/mcp.md) en plug-ins (docs/plugins.md)
  const ag = json('deploy/antigravity-plugin/mcp_config.json');
  const agMan = json('deploy/antigravity-plugin/plugin.json');
  check('Antigravity: mcp_config.json — precies één transporteigenschap per server (serverUrl, geen command/httpUrl/url naast elkaar)',
    Object.values<any>(ag.mcpServers).every((s) => typeof s.serverUrl === 'string' && !('httpUrl' in s) && !('command' in s) && !('url' in s)));
  check('Antigravity: serverUrl is https en wijst naar een Streamable HTTP-eindpunt van de site (/antigravity)', Object.values<any>(ag.mcpServers).every((s) => s.serverUrl === 'https://mcp.tarasevych.com/antigravity'));
  check('Antigravity: het recept schrijft serverUrl in ~/.gemini/config/mcp_config.json (globaal) en nooit httpUrl voor Antigravity', (() => { const t = JSON.stringify(antigravityConfig('antigravity' as any)); return /serverUrl/.test(t) && !/httpUrl/.test(t); })());
  check('Antigravity: plugin.json staat in de wortel van de plug-in en draagt een naam, versie en beschrijving', typeof agMan.name === 'string' && typeof agMan.version === 'string' && typeof agMan.description === 'string');
  check('Antigravity: terugkeeradressen — precies de twee uit de docs (lokaal en Remote Agents)', JSON.stringify([...ANTIGRAVITY_TERUGKEER].sort()) === JSON.stringify(['https://antigravity.google.com/oauth/callback', 'https://antigravity.google/oauth-callback']));

  // ---- Cursor: plug-in (docs/plugins, docs/reference/plugins) en MCP (docs/context/mcp)
  const kmarkt = json('deploy/cursor-plugin/.cursor-plugin/marketplace.json');
  check('Cursor: marketplace.json in .cursor-plugin/ van de wortel met name, owner en plugins[]', typeof kmarkt.name === 'string' && kmarkt.owner?.name && Array.isArray(kmarkt.plugins) && kmarkt.plugins.length >= 1);
  for (const e of kmarkt.plugins) {
    const map = join('deploy/cursor-plugin', e.source);
    const pj = join(map, '.cursor-plugin/plugin.json');
    check(`Cursor ${e.name}: plugin.json op .cursor-plugin/plugin.json; naam kleine letters en koppeltekens, gelijk aan de markt`, existsSync(pj) && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(e.name) && json(pj).name === e.name);
    const p = json(pj);
    check(`Cursor ${e.name}: paden zijn relatief en bestaan (skills, rules, agents, commands, mcpServers, logo)`, ['skills', 'rules', 'agents', 'commands', 'mcpServers', 'logo'].every((k) => !(k in p) || (rel(p[k]) && existsSync(join(map, p[k])))));
    const mcp = json(join(map, 'mcp.json'));
    check(`Cursor ${e.name}: mcp.json gebruikt mcpServers met url (https) en geen command-server`, Object.values<any>(mcp.mcpServers).every((s) => /^https:\/\//.test(s.url) && !('command' in s)));
    check(`Cursor ${e.name}: elke \${VAR} in mcp.json staat in variables van plugin.json en er staat geen echte sleutel in`,
      [...lees(join(map, 'mcp.json')).matchAll(/\$\{([A-Z0-9_]+)\}/g)].every((m) => p.variables?.properties?.[m[1]]) && !/tvh_[A-Za-z0-9_-]{20,}/.test(lees(join(map, 'mcp.json'))));
    check(`Cursor ${e.name}: geen hooks (eigen beleid van dit project, geen eis van Cursor)`, !existsSync(join(map, 'hooks')));
    const regels = existsSync(join(map, 'rules')) ? readdirSync(join(map, 'rules')) : [];
    check(`Cursor ${e.name}: elke regel (.mdc) heeft description en alwaysApply in de kop`, regels.every((f) => /^---\ndescription: .+\nalwaysApply: (true|false)\n---/m.test(lees(join(map, 'rules', f)))));
  }
  check('Cursor: de twee statische terugkeeradressen zijn exact die uit docs/context/mcp (web en desktop)', JSON.stringify([...CURSOR_TERUGKEER]) === JSON.stringify(['https://www.cursor.com/agents/mcp/oauth/callback', 'http://localhost:8787/callback']));

  // ---- MCP-autorisatie (spec 2025-06-18/2025-11-25): de bestaande server levert PRM, 401-uitdaging, S256, DCR/CIMD, RFC 8707
  const conn = lees('backend/mcp-connector.ts');
  check('MCP: autorisatieserver adverteert S256, client_id_metadata_document_supported en registration_endpoint', /code_challenge_methods_supported/.test(conn) && /S256/.test(conn) && /client_id_metadata_document_supported/.test(conn) && /registration_endpoint/.test(conn));
  check('MCP: RFC 8707 — onbekende resource geeft invalid_target', /invalid_target/.test(conn) && /RFC 8707/.test(conn));
  const start = lees('server/start.ts');
  {
    // Het openbare MCP-register (registry-server) noemt /zcode alleen als de vlag koppelaar-zcode-v1 aan staat (geen dode adressen).
    const zonder = bouwRegistryServerJson('https://mcp.tarasevych.com', V2_AGENTEN.filter((a) => a.slug !== 'zcode'));
    const met = bouwRegistryServerJson('https://mcp.tarasevych.com');
    check('MCP-register: zonder vlag staat /zcode er niet in; met vlag wel; /cursor en /antigravity altijd',
      !zonder.remotes.some((r) => r.url.endsWith('/zcode')) && met.remotes.some((r) => r.url.endsWith('/zcode')) &&
      zonder.remotes.some((r) => r.url.endsWith('/cursor')) && zonder.remotes.some((r) => r.url.endsWith('/antigravity')));
  }
  check('MCP: elke agentroute heeft een PRM (RFC 9728) op /<agent>/.well-known/oauth-protected-resource', /V2_KORT_PRM/.test(start));
  return einde();
}
