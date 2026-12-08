// KOPPELAAR-CURSOR-001 (03.12.2026) — plug-in en koppelaar Cursor op https://mcp.tarasevych.com/cursor. Zuiver: geen React, DOM of Node.
//
// De agent `cursor` bestond al (shared/connector-v2/agenten.ts). Nieuw, en ALLES achter de vlag koppelaar-cursor-v1 (standaard UIT,
// migratie 0355, regel VLAG-001): (1) voor de agent cursor gelden alleen de twee GEDOCUMENTEERDE terugkeeradressen van Cursor als
// exacte tekenreeks; (2) een aan cursor gebonden tvh_-sleutel op /cursor; (3) knoppen en stappen voor de plug-in in het recept en een
// regel «Plug-in Cursor» op de kaart in Connectors. Zonder vlag gedraagt de site zich precies als in de vorige uitgave.
//
// Bronnen (gelezen op 03.12.2026; cursor.com/docs verwijst nu door naar docs.grok.com/build/agents-window/…):
//  - Plug-ins:             https://cursor.com/docs/plugins  en  https://cursor.com/docs/reference/plugins
//  - Officieel schema:     https://github.com/cursor/plugins/tree/main/schemas (commit ee0b0d82)
//  - MCP, OAuth:           https://cursor.com/docs/context/mcp («Static redirect URL»)
//  - Installatielink:      https://cursor.com/docs/context/mcp/install-links
// Sleutels als mcpServers, url en headers zijn verplichte velden van het vreemde formaat en blijven dus zoals ze zijn.
import { agentUrl } from './agenten';

export const VLAG_CURSOR = 'koppelaar-cursor-v1';

/** De twee vaste terugkeeradressen van Cursor staan in shared/ai-verbinding.ts (naast die van Antigravity), om een kringimport te vermijden. */
import { CURSOR_TERUGKEER } from '../ai-verbinding';
export { CURSOR_TERUGKEER };
/** Strikte toets voor de agent cursor met de vlag aan: alleen een gelijke tekenreeks, zonder URL-normalisatie. */
export const cursorTerugkeerToegestaan = (uri: string): boolean => typeof uri === 'string' && CURSOR_TERUGKEER.includes(uri);

/** Openbare repository met de plug-ins (tak voornaamst); .cursor-plugin/marketplace.json in de wortel. */
export const CURSOR_PLUGIN_REPO = 'https://github.com/Tarasevych/mijn-ruimte-cursor';
/** Het dashboard van Cursor waar de eigenaar het teamregister importeert (Dashboard → Plugins & MCPs). */
export const CURSOR_DASHBOARD_PLUGINS = 'https://cursor.com/dashboard/plugins';
/** Naam van de plug-ins in de markt; de servernaam in Cursor wordt plugin-<plug-in>-<server>. */
export const CURSOR_PLUGIN_NAAM = 'mijn-ruimte';
export const CURSOR_PLUGIN_SLEUTEL_NAAM = 'mijn-ruimte-sleutel';
/** Variabele van de sleutelplug-in: de waarde staat alleen in het dashboard van Cursor (Plugins → Configure), nooit in de repository. */
export const CURSOR_SLEUTEL_VARIABELE = 'MIJN_RUIMTE_SLEUTEL';
export const CURSOR_SLEUTEL_PLEK = 'tvh_ВСТАВТЕ_КЛЮЧ';
/** Map voor een lokale plug-in (docs «Test plugins locally»): ~/.cursor/plugins/local/<naam>. */
export const CURSOR_LOKALE_MAP = `~/.cursor/plugins/local/${CURSOR_PLUGIN_NAAM}`;
/** Eén opdracht (macOS, Linux, Git Bash op Windows) die alleen de map plugins/mijn-ruimte naar de lokale plug-inmap kopieert. */
export const cursorLokaleOpdracht = (): string =>
  `git clone --depth 1 ${CURSOR_PLUGIN_REPO}.git /tmp/mijn-ruimte-cursor && mkdir -p ~/.cursor/plugins/local && cp -R /tmp/mijn-ruimte-cursor/plugins/${CURSOR_PLUGIN_NAAM} ${CURSOR_LOKALE_MAP}`;

/** mcp.json van de plug-in mijn-ruimte: alleen url, Cursor vindt OAuth zelf (RFC 9728) en registreert dynamisch. */
export function cursorPluginMcpJson(): { mcpServers: Record<string, { url: string }> } {
  return { mcpServers: { [CURSOR_PLUGIN_NAAM]: { url: agentUrl('cursor') } } };
}
/** mcp.json met een aan cursor gebonden sleutel (voor ~/.cursor/mcp.json of .cursor/mcp.json); standaard met een plaatshouder. */
export function cursorSleutelMcpJson(sleutel: string = CURSOR_SLEUTEL_PLEK): string {
  return JSON.stringify({ mcpServers: { [CURSOR_PLUGIN_NAAM]: { url: agentUrl('cursor'), headers: { Authorization: `Bearer ${sleutel}` } } } }, null, 2);
}
/** mcp.json van de plug-in mijn-ruimte-sleutel: alleen de plaatshouder ${MIJN_RUIMTE_SLEUTEL}. */
export function cursorPluginSleutelMcpJson(): { mcpServers: Record<string, { url: string; headers: Record<string, string> }> } {
  return { mcpServers: { [CURSOR_PLUGIN_NAAM]: { url: agentUrl('cursor'), headers: { Authorization: `Bearer \${${CURSOR_SLEUTEL_VARIABELE}}` } } } };
}
