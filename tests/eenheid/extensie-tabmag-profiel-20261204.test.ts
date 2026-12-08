// Regressie (fix/ui-herhaly-20261204): verzamelen (tabMag) en uitvoeren (tabOk) moeten dezelfde profielregel hanteren,
// en na navigatie wacht de extensie op het profiel van de brug (geen vaste pauze, geen stil verlies van profiel).
import { readFileSync } from 'node:fs';
import { checker } from './hulp/nep-google';

export async function main(): Promise<number> {
  const { check, einde } = checker('extensie-tabmag-profiel');
  const bron = readFileSync('extension/background.js', 'utf8');
  const tabMag = bron.slice(bron.indexOf('function tabMag('), bron.indexOf('function verzamelRuimte('));
  check('tabMag eist het profiel voor elk slot (ook technisch)', tabMag.includes('profielToegestaan(r, profiel)') && !/r === 'technisch'\) return true/.test(tabMag));
  check('tabOk eist ook het profiel (zelfde regel als tabMag)', /const tabOk = \(t\) =>[\s\S]*?profielToegestaan\(r, profielVan\(t\.id\)\)/.test(bron));
  const nav = bron.slice(bron.indexOf('await waitComplete(t.id);'), bron.indexOf("if (type === 'browser.tabs')"));
  check('navigatie wacht op vers profiel via claimVan (met herhaling)', nav.includes('claimVan(t.id, true)') && nav.includes('poging < 5'));
  return einde();
}
