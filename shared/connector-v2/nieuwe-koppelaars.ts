// KOPPELAARS-001 (03.12.2026) — de koppelaars /antigravity (v2) en /zcode. Zuiver: geen React, DOM of Node.
//
// Mijlpaal B2 (03.12.2026): zcode staat in V2_AGENTEN, server/start.ts en deploy/mcp/server.mjs. Het adres antwoordt alleen met
// de vlag koppelaar-zcode-v1 aan (backend/connector-v2.ts → koppelaarDicht), en lijsten tonen zcode alleen dan (ACHTER_VLAG).
// Alles staat achter vlaggen die standaard UIT staan (migrations/0352_koppelaars_antigravity_zcode_vlaggen.sql, regel VLAG-001).
// Een vlag zet een functie aan, nooit een recht (shared/vlaggen.ts): rechten blijven bij backend/connector-v2.ts.
//
// Bronnen (gelezen op 03.12.2026):
//  - Antigravity, plug-ins:     https://antigravity.google/docs/build-plugins.md
//  - Antigravity, MCP:          https://antigravity.google/docs/mcp.md  (alleen Streamable HTTP via serverUrl; httpUrl niet ondersteund)
//  - ZCode, MCP:                https://zcode.z.ai/en/docs/mcp-services (~/.zcode/cli/config.json → mcp.servers; type http|sse)
//  - ZCode, plug-ins:           https://zcode.z.ai/en/docs/plugin
// Sleutels als mcpServers, serverUrl, type en url zijn verplichte velden van die vreemde formaten en blijven dus zoals ze zijn.
import { MCP_BASIS } from './agenten';

export const VLAG_ZCODE = 'koppelaar-zcode-v1';
export const VLAG_ANTIGRAVITY_V2 = 'koppelaar-antigravity-v2';
export const KOPPELAAR_VLAGGEN: readonly string[] = Object.freeze([VLAG_ZCODE, VLAG_ANTIGRAVITY_V2]);

export type NieuweKoppelaar = 'antigravity' | 'zcode';
export const NIEUWE_KOPPELAARS: readonly NieuweKoppelaar[] = Object.freeze(['antigravity', 'zcode'] as NieuweKoppelaar[]);
export const VLAG_VAN: Readonly<Record<NieuweKoppelaar, string>> = Object.freeze({ antigravity: VLAG_ANTIGRAVITY_V2, zcode: VLAG_ZCODE });
/** Agenten (en catalogusregels met dezelfde id) die alleen zichtbaar zijn als hun vlag aan staat. */
export const ACHTER_VLAG: Readonly<Record<string, string>> = Object.freeze({ zcode: VLAG_ZCODE });
/** Is dit id zichtbaar? `aan` leest de vlag (in de browser de vlaggencache, op de server de vlaggentabel). Onbekend id = altijd zichtbaar. */
export const zichtbaarMetVlag = (id: string, aan: (sleutel: string) => boolean): boolean => {
  const v = Object.prototype.hasOwnProperty.call(ACHTER_VLAG, id) ? ACHTER_VLAG[id] : '';
  return !v || aan(v);
};
/** Sleutel van de server in elke clientconfiguratie (zelfde naam als SERVER_NAAM in src/agenten/verbind-recepten.ts). */
export const SERVER_SLEUTEL = 'mijn-ruimte';
export const koppelaarUrl = (k: NieuweKoppelaar): string => `${MCP_BASIS}/${k}`;

/**
 * Antigravity: inhoud van mcp_config.json (globaal ~/.gemini/config/mcp_config.json, werkruimte .agents/mcp_config.json,
 * plug-in <wortel>/mcp_config.json). Alleen serverUrl: Antigravity vindt OAuth zelf via RFC 9728 en registreert dynamisch
 * (RFC 7591). Nooit httpUrl (vorm van Gemini CLI) en nooit een sleutel of clientSecret in het bestand.
 */
export function antigravityMcpConfig(): { mcpServers: Record<string, { serverUrl: string }> } {
  return { mcpServers: { [SERVER_SLEUTEL]: { serverUrl: koppelaarUrl('antigravity') } } };
}

/** ZCode, gebruikersniveau: ~/.zcode/cli/config.json → mcp.servers. Zonder Authorization-kop start ZCode zelf OAuth in de browser. */
export function zcodeMcpConfig(): { mcp: { servers: Record<string, { type: 'http'; url: string }> } } {
  return { mcp: { servers: { [SERVER_SLEUTEL]: { type: 'http', url: koppelaarUrl('zcode') } } } };
}

/** ZCode, compatibele vorm .agents/mcp.json → mcpServers (genegeerd zodra .zcode in hetzelfde bereik een server heeft). */
export function zcodeAgentsMcpJson(): { mcpServers: Record<string, { type: 'http'; url: string }> } {
  return { mcpServers: { [SERVER_SLEUTEL]: { type: 'http', url: koppelaarUrl('zcode') } } };
}

/** De twee exacte terugkeeradressen van Antigravity staan in shared/ai-verbinding.ts (besluit van de eigenaar, 03.12.2026). */
export { ANTIGRAVITY_TERUGKEER } from '../ai-verbinding';

/** «Voor iedereen aan» voor een rij uit app.feature_flags: hoofdschakelaar aan en (100 % of standaard aan zonder procent-uitrol). Strenger dan «voor iemand aan». */
export function vlagRijVoorIedereen(r: { aan?: unknown; standaard?: unknown; percentage?: unknown } | null | undefined): boolean {
  if (!r || r.aan !== true) return false;
  const p = Number(r.percentage) || 0;
  return p >= 100 || (p === 0 && r.standaard === true);
}

const PAD_RE = /^\/(antigravity|zcode)(\/\.well-known\/oauth-protected-resource)?\/?$/i;
const PRM_RE = /^\/\.well-known\/oauth-protected-resource\/(antigravity|zcode)\/?$/i;
export interface PadBesluit { koppelaar: NieuweKoppelaar; prm: boolean; actief: boolean }

/**
 * Padbeslissing voor de nieuwe koppelaars. null = dit pad is niet van deze module. actief=false = het verzoek valt door naar de
 * bestaande routering (voor /zcode: 404 zoals vandaag; voor /antigravity: het bestaande pad van connector v2).
 * Een vlagcontrole die faalt of iets anders dan true geeft, telt als UIT.
 */
export function koppelaarPadBesluit(pathname: string, vlagAan: (sleutel: string) => boolean): PadBesluit | null {
  const p = String(pathname || '');
  const m = PAD_RE.exec(p);
  const mp = m ? null : PRM_RE.exec(p);
  if (!m && !mp) return null;
  const k = (m ? m[1] : mp![1]).toLowerCase() as NieuweKoppelaar;
  let aan = false;
  try { aan = vlagAan(VLAG_VAN[k]) === true; } catch { aan = false; }
  return { koppelaar: k, prm: m ? Boolean(m[2]) : true, actief: aan };
}

/** Velden die het officiële schema van Antigravity toelaat (additionalProperties: false). */
export const PLUGIN_VELDEN: readonly string[] = Object.freeze([
  '$schema', 'name', 'displayName', 'display_name', 'description', 'version', 'disabled', 'logo', 'suggestedPrompts', 'suggested_prompts',
  'skills', 'author', 'homepage', 'repository', 'license', 'keywords', 'extensions', 'source', 'sourcePath', 'source_path',
]);
export const PLUGIN_NAAM = 'mijn-ruimte';
/** Strenger dan het levende schema (^[a-zA-Z0-9_-]+$): de documentatie vraagt kebab-case in kleine letters (build-plugins.md). */
const NAAM_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** Manifest van de Antigravity-plug-in; zelfde inhoud als plugin.json in de repository Tarasevych/mijn-ruimte-antigravity. */
export function antigravityPluginManifest(versie = '0.1.0'): Record<string, unknown> {
  return {
    $schema: 'https://antigravity.google/schemas/v1/plugin.json',
    name: PLUGIN_NAAM,
    displayName: 'Mijn Ruimte',
    version: versie,
    description: 'Робота з Mijn Ruimte: пошта, календар, файли, дошка завдань і GitHub через власну адресу MCP з OAuth, без ключів у файлах.',
    suggestedPrompts: [
      'Покажи, які сервіси Mijn Ruimte мені зараз доступні',
      'Знайди в пошті й календарі все про завтрашню зустріч',
      'Створи завдання на дошці з цього листа',
    ],
    author: { name: 'Тарасевич Павло', url: 'https://tarasevych.com' },
    homepage: 'https://mcp.tarasevych.com/agenten#agent/antigravity',
    license: 'Proprietary',
    keywords: ['mijn-ruimte', 'tarasevych', 'mcp'],
  };
}

/** Eenvoudige controle volgens het schema (geen vervanging van «agy plugin validate --strict»). Lege lijst = in orde. */
export function manifestFouten(m: Record<string, unknown>): string[] {
  const fouten: string[] = [];
  if (typeof m.name !== 'string' || !NAAM_RE.test(m.name)) fouten.push('NAAM_ONGELDIG');
  for (const k of Object.keys(m)) if (!PLUGIN_VELDEN.includes(k)) fouten.push(`VELD_ONBEKEND:${k}`);
  if (m.suggestedPrompts !== undefined && (!Array.isArray(m.suggestedPrompts) || m.suggestedPrompts.length > 3)) fouten.push('VOORSTELLEN_TE_VEEL');
  for (const k of ['homepage', 'repository']) if (m[k] !== undefined && !/^https:\/\//.test(String(m[k]))) fouten.push(`GEEN_HTTPS:${k}`);
  return fouten;
}
