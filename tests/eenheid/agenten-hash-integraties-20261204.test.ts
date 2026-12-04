// Регресія (fix/ui-herhaly-20261204): oude adres #integraties/apparaten viel stil terug op «overzicht»;
// de gebruiker moest daarna opnieuw klikken. Nu verwijst het naar het tabblad «apparaten».
import { leesHash } from '../../src/agenten/agenten-hash';
import { checker } from './hulp/nep-google';

export async function main(): Promise<number> {
  const { check, einde } = checker('agenten-hash-integraties');
  const p = leesHash('#integraties/apparaten');
  check('#integraties/apparaten opent tabblad apparaten', p.tab === 'apparaten' && p.oud === true);
  check('onbekende hash valt nog steeds terug op overzicht', leesHash('#onbekend-xyz').tab === 'overzicht');
  check('bestaand #apparaten blijft ongewijzigd', leesHash('#apparaten').tab === 'apparaten' && leesHash('#apparaten').oud === false);
  return einde();
}
