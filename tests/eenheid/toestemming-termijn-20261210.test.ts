// Gedeelde termijnkeuze (shared/toestemming-termijn.ts): opties alleen van de server, geen eigen plafond, echte vervaldatum.
import { optieUitId, optieVoorToestemming, resterendTekst, termijnNaam, termijnOptiesVanServer } from '../../shared/toestemming-termijn';

import { checker } from './hulp/nep-google';

export async function main(): Promise<number> {
  const { check, einde } = checker('toestemming-termijn-20261210');
  const nieuw = termijnOptiesVanServer({ termijnen: [{ id: 'altijd', minuten: null }, { id: '7d', minuten: 10080 }, { id: '1d', minuten: 1440 }, { id: 'x y', minuten: 5 }, { id: '2d', minuten: -1 }] });
  check('serverlijst: gesorteerd, «Завжди» laatst, ongeldige weg', nieuw.map((o) => o.id).join(',') === '1d,7d,altijd');
  const oud = termijnOptiesVanServer({ limits: { maxDays: 90 } });
  check('oude server met maxDays 90: geen «Завжди», wel 90 dagen', oud.map((o) => o.id).join(',') === '1d,7d,30d,90d');
  const oud30 = termijnOptiesVanServer({ limits: { maxDays: 30 } });
  check('server met grens 30: nooit een termijn die hij weigert', oud30.every((o) => o.minuten !== null && o.minuten <= 30 * 1440));
  const zonder = termijnOptiesVanServer({ limits: { maxDays: null } });
  check('server zonder grens (maxDays null): «Завжди» beschikbaar', zonder.some((o) => o.minuten === null));
  check('server met zonderEinde: «Завжди» beschikbaar', termijnOptiesVanServer({ limits: { maxDays: 90, zonderEinde: true } }).some((o) => o.minuten === null));
  check('namen uk', termijnNaam(1440, 'uk') === '1 день' && termijnNaam(2880, 'uk') === '2 дні' && termijnNaam(7 * 1440, 'uk') === '7 днів' && termijnNaam(null, 'uk') === 'Завжди');
  check('namen nl', termijnNaam(1440, 'nl') === '1 dag' && termijnNaam(30 * 1440, 'nl') === '30 dagen' && termijnNaam(null, 'nl') === 'Altijd' && termijnNaam(60, 'nl') === '1 uur');
  const nu = Date.UTC(2026, 11, 10, 10, 0);
  check('zonder einde = «безстроково»', resterendTekst(null, nu, 'uk') === 'безстроково' && resterendTekst(null, nu, 'nl') === 'zonder einde');
  check('verlopen', resterendTekst(nu - 1000, nu, 'uk') === 'строк минув');
  check('resterend met datum', /^ще 6 дн\. 3 год \(до \d\d\.12\.2026\)$/.test(resterendTekst(nu + (6 * 1440 + 3 * 60) * 60000, nu, 'uk')));
  check('optie voor toestemming: null → «Завжди», 7 dagen → 7d', optieVoorToestemming(nieuw, nu, null) === 'altijd' && optieVoorToestemming(nieuw, nu, nu + 10080 * 60000) === '7d');
  // Echte vorm van de server (TERMIJN-001): catalog.termijnen = ['1d','7d','30d','90d','altijd'].
  const echt = termijnOptiesVanServer({ termijnen: ['1d', '7d', '30d', '90d', 'altijd'] });
  check('echte servervorm: vijf keuzes, «Завжди» zonder einde als laatste', echt.length === 5 && echt[4].id === 'altijd' && echt[4].minuten === null && echt[3].minuten === 90 * 1440);
  check('echte servervorm via limits.termijnen werkt ook', termijnOptiesVanServer({ limits: { maxDays: 90, termijnen: ['7d', 'altijd'] } }).map((o) => o.id).join() === '7d,altijd');
  check('onbekende id wordt niet getoond', optieUitId('zomaar') === null && optieUitId('0d') === null && optieUitId('12u')?.minuten === 720);
  return einde();
}
