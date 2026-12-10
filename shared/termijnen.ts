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
