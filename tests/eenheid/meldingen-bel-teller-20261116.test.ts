// MELDINGEN-UX-001 (16.11.2026): één getal op de bel — hetzelfde als «Нові» in het gekozen paneel (venster of compact).
// Vroeger: bel 3 / lijst 2 (paginasignalen meegeteld die de compacte panel niet toont), bel 1 / «Нові» 2 terwijl de panel open stond,
// en het venster telde iets anders dan de bel. Єдине число на дзвіночку = кількість рядків у «Нові» вибраного вигляду.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { checker } from './hulp/nep-google';
import { belAantal } from '../../shared/meldingen-v2/bel-teller';

const lees = (rel: string) => readFileSync(resolve(rel), 'utf8');

export async function main(): Promise<number> {
  const { check, einde } = checker('meldingen-bel-teller-20261116');
  const basis = { vensterNieuw: 3, compactNieuw: 2, compactOpenNieuw: null, klassiekOngelezen: 5, tech: 1 } as const;

  check('venster: bel = «нових» in het venster (geen tech, geen groepen erbij)', belAantal({ ...basis, vorm: 'venster' }) === 3);
  check('compact dicht: bel = «Нові» + technische regel', belAantal({ ...basis, vorm: 'compact' }) === 3);
  check('compact open: bel = wat de panel in «Нові» toont (ook net gezien)', belAantal({ ...basis, vorm: 'compact', compactOpenNieuw: 4 }) === 5);
  check('compact open met 0 in «Нові»: 0 wint van de dichte telling', belAantal({ ...basis, vorm: 'compact', compactOpenNieuw: 0, tech: 0 }) === 0);
  check('klassiek: ongelezen regels + technische regel', belAantal({ ...basis, vorm: 'klassiek' }) === 6);
  check('onzin (negatief, NaN) wordt 0', belAantal({ vorm: 'venster', vensterNieuw: -2, compactNieuw: NaN, compactOpenNieuw: null, klassiekOngelezen: 0, tech: 0 }) === 0);

  const centrum = lees('src/CanoniekMeldingencentrum.tsx');
  const portaal = lees('src/meldingen/ecosysteem/MeldingenPortaal.tsx');
  check('centrum: de bel gebruikt berekenBelTeller — geen losse optelsom meer', centrum.includes('const belTellerInfo = useMemo(') && centrum.includes('berekenBelTeller(eco.stroom, eco.profiel.groepering') && centrum.includes('const unreadCount = belTellerInfo.belTeller;') && !centrum.includes('ecoExtraUnread') && !centrum.includes('unreadCountOud'));
  check('centrum: belTeller telt ongelezen groepen of meldingen uit eco.stroom volgens profiel.groepering', centrum.includes('berekenBelTeller(eco.stroom, eco.profiel.groepering, { lang: p.lang })'));
  check('portaal: gebruikt dezelfde berekenBelTeller-functie voor tab «Нові» en voettekst', portaal.includes('berekenBelTeller(stroom, effectieveGroepering, { lang })'));
  check('centrum: één verenigde MeldingenPortaal bij de bel (geen dubbele MeldingenV2-vertakking)', !centrum.includes('<MeldingenV2') && centrum.includes('<MeldingenPortaal'));
  check('centrum: venster krijgt dezelfde gefilterde bronnen (verborgen types weg, afgehandeld = gelezen)', centrum.includes('serverItems: ecoServerItems,') && centrum.includes('localRows: ecoLokaal,') && centrum.includes('activityRead: ecoActiviteitGelezen,') && /ecoServerItems = useMemo\(\(\) => server\.map\(/.test(centrum));
  check('centrum: stroom vooraf laden als het venster de gekozen vorm is', centrum.includes('telVooraf: ecosysteemActief,'));

  const opslag = lees('src/meldingen/ecosysteem/ecosysteem-opslag.ts');
  check('opslag: telVooraf laadt de stroom één keer (geen extra interval)', /if \(opties\.telVooraf\) void verversStroom\(\);\s*\}, \[opties\.telVooraf, verversStroom\]\);/.test(opslag));
  const kaart = lees('src/meldingen/ecosysteem/MeldingVeegKaart.tsx');
  const css = lees('src/meldingen/ecosysteem/meldingen-ecosysteem.css');
  check('ecosysteem-portaal: ongelezen en gelezen staten zijn duidelijk onderscheiden in kaart en CSS',
    portaal.includes('puls-voet-teller') && kaart.includes('is-ongelezen') && css.includes('.is-ongelezen'));

  return einde();
}
