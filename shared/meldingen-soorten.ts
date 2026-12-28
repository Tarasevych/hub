// SFEER VAN EEN MELDING: `prive` of `technisch` (22.10.2026).
// De zuivere tabel en hulpfuncties staan in `./meldingen-sfeer-kern` (zonder 285 KB beheer-journaal op koude start);
// dit bestand exporteert alles opnieuw samen met `activiteitNaamUitJournaal`.
import { ACTIE_LABELS, actieLabel, categorieNaam, categorieVan } from './beheer-journaal';
export * from './meldingen-sfeer-kern';

export function activiteitNaamUitJournaal(type: unknown, lang: 'uk' | 'nl', technisch: boolean): string | null {
  const t = String(type || '').slice(0, 120);
  if (Object.prototype.hasOwnProperty.call(ACTIE_LABELS, t)) return actieLabel(t, lang);
  if (!technisch) return null;
  const c = categorieVan(t);
  if (c === 'overig') return lang === 'uk' ? 'Дія в технічному просторі' : 'Actie in de technische ruimte';
  return lang === 'uk' ? `Дія в розділі «${categorieNaam(c, 'uk')}»` : `Actie in «${categorieNaam(c, 'nl')}»`;
}
