// TERMIJN-001 (10.12.2026, besluit van de eigenaar t525u/t527u/t528u) — één set termijnen voor toestemmingen op de hele site.
// De mens kiest: 1 dag, 7 dagen, 30 dagen, 90 dagen of «Завжди». «Завжди» = geen einde (in de database NULL), geen verborgen grens,
// geen stille omzetting naar 30 of 90 dagen. Een toestemming eindigt alleen door het gekozen einde, door intrekken of door «Стоп».
// Zuiver: geen Node, geen DOM.
export const SITE_TERMIJNEN = ['1d', '7d', '30d', '90d', 'altijd'] as const;
export type SiteTermijn = (typeof SITE_TERMIJNEN)[number];
export const SITE_TERMIJN_DAGEN: Readonly<Record<Exclude<SiteTermijn, 'altijd'>, number>> = Object.freeze({ '1d': 1, '7d': 7, '30d': 30, '90d': 90 });
export const isSiteTermijn = (v: unknown): v is SiteTermijn => typeof v === 'string' && (SITE_TERMIJNEN as readonly string[]).includes(v);
const DAG_MS = 86_400_000;
/** Einde in ms; null = zonder einde. */
export const termijnEinde = (t: SiteTermijn, nu: number): number | null => (t === 'altijd' ? null : nu + SITE_TERMIJN_DAGEN[t] * DAG_MS);
/** Duur in minuten; null = zonder einde. */
export const termijnMinuten = (t: SiteTermijn): number | null => (t === 'altijd' ? null : SITE_TERMIJN_DAGEN[t] * 1440);
export const SITE_TERMIJN_NAAM: Readonly<Record<SiteTermijn, readonly [string, string]>> = Object.freeze({
  '1d': ['1 день', '1 dag'], '7d': ['7 днів', '7 dagen'], '30d': ['30 днів', '30 dagen'], '90d': ['90 днів', '90 dagen'],
  altijd: ['Завжди (без кінця, до відкликання або «Стоп»)', 'Altijd (zonder einde, tot intrekken of «Стоп»)'],
});
/** Nog geldig op tijdstip nu? null = altijd geldig (tot intrekken). */
export const nogGeldig = (einde: number | null | undefined, nu: number): boolean => einde === null || (typeof einde === 'number' && einde > nu);

// ------------------------------------------------------------------------------------------------ MCP-verbindingen (OAuth, /mcp en de deur :8091)
// Besluit van de eigenaar (10.12.2026): één lijst, overal dezelfde — 1 uur, 8 uur, 1 dag, 7 dagen, 30 dagen, 90 dagen, «Безстроково».
// accessSec = hoe lang één toegangssleutel geldt; vensterDagen = hoe lang de AI hem zelf mag vernieuwen. 0 = zonder einde.
// lang = vraagt bij het kiezen een verse aanmelding. De deur (deploy/mcp/server.mjs, los bestand zonder imports) heeft een kopie die
// tests/eenheid/termijnen-echt-20261210.test.ts gelijk houdt met deze lijst.
export const MCP_TERMIJNEN = Object.freeze([
  { id: '1u', accessSec: 3600, vensterDagen: 14, uk: '1 година, поновлюється до 14 днів', nl: '1 uur, vernieuwd tot 14 dagen', lang: false },
  { id: '8u', accessSec: 8 * 3600, vensterDagen: 30, uk: '8 годин, поновлюється до 30 днів', nl: '8 uur, vernieuwd tot 30 dagen', lang: false },
  { id: '1d', accessSec: 86400, vensterDagen: 30, uk: '1 доба, поновлюється до 30 днів', nl: '1 dag, vernieuwd tot 30 dagen', lang: false },
  { id: '7d', accessSec: 7 * 86400, vensterDagen: 90, uk: '7 днів, поновлюється до 90 днів', nl: '7 dagen, vernieuwd tot 90 dagen', lang: true },
  { id: '30d', accessSec: 30 * 86400, vensterDagen: 180, uk: '30 днів, поновлюється до 180 днів', nl: '30 dagen, vernieuwd tot 180 dagen', lang: true },
  { id: '90d', accessSec: 90 * 86400, vensterDagen: 365, uk: '90 днів, поновлюється до 365 днів', nl: '90 dagen, vernieuwd tot 365 dagen', lang: true },
  { id: 'altijd', accessSec: 0, vensterDagen: 0, uk: 'Безстроково — до відкликання або «Стоп»', nl: 'Zonder einde — tot intrekken of «Stop»', lang: true },
] as const);
export type McpTermijnId = (typeof MCP_TERMIJNEN)[number]['id'];
