// PROACTIEF-003 (10.12.2026): zuivere logica van de ПАІ-schermen en de macket van de server.
// Bewezen (zonder netwerk, zonder database):
//   1. strijk → verzoek: elke van de vijf keuzes, «Завжди» = verlenen met termijn «altijd» (macket: verlooptOp = null), «uit» trekt in;
//   2. «!» en verse bevestiging alleen bij keuzes ≠ uit voor rechten met risico;
//   3. wizard: niets vooraf gekozen, «Далі» dicht zonder keuze, extern pas na akkoord, motor die niet werkt telt niet;
//   4. foutcodes → teksten in uk en nl, ook zonder verbinding;
//   5. macket: wizard nodig, step-up, hash, voorstel besluiten, alles stoppen, advertentieregel, motorstatus;
//   6. alle teksten van de voorkant zonder verboden letters of deelwoorden.
import { checker } from './hulp/nep-google';
import {
  LEGE_WIZARD_KEUZES, briefingZichtbaar, foutCodeUit, foutTekst, huidigeTermijnKeuze, proactiefAanroep, termijnNaarVerzoek, toonUitroepteken,
  vraagtStapOp, voorstelUitMeta, wizardVolgendeMag, zetProactiefMacket,
} from '../../src/proactief/proactief-client';
import { MacketFout, maakProactiefMacket } from '../../src/proactief/proactief-mock';
import * as TV from '../../shared/proactief/teksten';
import { TERMIJN_KEUZES, WIZARD_STAPPEN } from '../../shared/proactief/model';
import type { ProactiefToestemming } from '../../shared/proactief/contract';

const VERBODEN = /[\u0401\u0451\u042a\u044a\u042b\u044b\u042d\u044d]|(?:учий|ючий|ачий|ячий)(?![\p{L}])/iu;
const DAG = 86_400_000;

export async function main(): Promise<number> {
  const { check, einde } = checker('proactief-ui-20261210');
  const nu = Date.UTC(2026, 11, 10, 9, 0, 0);
  const bron = 'mail:voorbeeld-gmail';
  const rij = (termijn: ProactiefToestemming['termijn'], verlooptOp: number | null, ingetrokkenOp: number | null = null): ProactiefToestemming => ({
    id: 't1', bron, recht: 'concept.mail', termijn, verleendOp: nu, verlooptOp, ingetrokkenOp, stapOpAt: nu, stand: 'aan', risico: 'midden', uitroepteken: true, uitleg: ['', ''],
  });

  // ---------------------------------------------------------------- 1. strijk → verzoek
  check('zes keuzes in de strijk, met 90 dagen en «altijd»', TERMIJN_KEUZES.join(',') === 'uit,1d,7d,30d,90d,altijd');
  for (const k of ['1d', '7d', '30d', 'altijd'] as const) {
    const v = termijnNaarVerzoek([], bron, 'concept.mail', k, nu);
    check('keuze ' + k + ' → verlenen met termijn ' + k, v?.naam === 'toestemming/verlenen' && v.invoer.termijn === k);
  }
  check('keuze uit zonder toestemming → niets', termijnNaarVerzoek([], bron, 'concept.mail', 'uit', nu) === null);
  check('keuze uit met actieve toestemming → intrekken die id', JSON.stringify(termijnNaarVerzoek([rij('altijd', null)], bron, 'concept.mail', 'uit', nu)) === JSON.stringify({ naam: 'toestemming/intrekken', invoer: { id: 't1' } }));
  check('zelfde keuze → niets', termijnNaarVerzoek([rij('7d', nu + 7 * DAG)], bron, 'concept.mail', '7d', nu) === null);
  check('«altijd» blijft «altijd» na tien jaar', huidigeTermijnKeuze([rij('altijd', null)], bron, 'concept.mail', nu + 3650 * DAG) === 'altijd');
  check('verlopen 7d telt als uit', huidigeTermijnKeuze([rij('7d', nu + 7 * DAG)], bron, 'concept.mail', nu + 8 * DAG) === 'uit');
  check('ingetrokken telt als uit', huidigeTermijnKeuze([rij('altijd', null, nu)], bron, 'concept.mail', nu) === 'uit');

  // ---------------------------------------------------------------- 2. «!» en step-up
  check('«!» bij verzenden 1d en altijd, niet bij uit', toonUitroepteken('mail.verzenden', '1d') && toonUitroepteken('mail.verzenden', 'altijd') && !toonUitroepteken('mail.verzenden', 'uit'));
  check('geen «!» bij koppen lezen', !toonUitroepteken('lezen.koppen', 'altijd'));
  check('«!» bij inhoud lezen en agenda verplaatsen', toonUitroepteken('lezen.inhoud', '30d') && toonUitroepteken('agenda.verplaatsen', '7d'));
  check('verse bevestiging bij acties, niet bij koppen of uit', vraagtStapOp('agenda.verplaatsen', 'altijd') && !vraagtStapOp('lezen.koppen', 'altijd') && !vraagtStapOp('agenda.verplaatsen', 'uit'));

  // ---------------------------------------------------------------- 3. wizard
  const werkt = (m: string) => m !== 'ollama';
  check('wizard: lege keuzes (niets vooraf)', LEGE_WIZARD_KEUZES.motor === null && LEGE_WIZARD_KEUZES.briefingTijd === null && !LEGE_WIZARD_KEUZES.externAkkoord);
  check('stap motor zonder keuze: «Далі» dicht', !wizardVolgendeMag('motor', LEGE_WIZARD_KEUZES, werkt));
  check('stap motor met regels: open', wizardVolgendeMag('motor', { ...LEGE_WIZARD_KEUZES, motor: 'regels' }, werkt));
  check('stap motor met ollama die niet werkt: dicht', !wizardVolgendeMag('motor', { ...LEGE_WIZARD_KEUZES, motor: 'ollama' }, werkt));
  check('extern zonder akkoord dicht, met akkoord open', !wizardVolgendeMag('motor', { ...LEGE_WIZARD_KEUZES, motor: 'extern' }, werkt) && wizardVolgendeMag('motor', { ...LEGE_WIZARD_KEUZES, motor: 'extern', externAkkoord: true }, werkt));
  check('stap briefing zonder tijd dicht; «geen» of 07:00 open', !wizardVolgendeMag('briefing', LEGE_WIZARD_KEUZES, werkt) && wizardVolgendeMag('briefing', { ...LEGE_WIZARD_KEUZES, briefingTijd: 'geen' }, werkt) && wizardVolgendeMag('briefing', { ...LEGE_WIZARD_KEUZES, briefingTijd: '07:00' }, werkt));
  check('zes wizardstappen', WIZARD_STAPPEN.length === 6);

  // ---------------------------------------------------------------- 4. fouten
  check('STEP_UP_STRONG_REQUIRED → tekst uk en nl', /підтвердження/i.test(foutTekst('STEP_UP_STRONG_REQUIRED', 'uk')) && /bevestig/i.test(foutTekst('STEP_UP_STRONG_REQUIRED', 'nl')));
  check('geen verbinding → eerlijke tekst', /зв\u2019язку/.test(foutTekst('GEEN_VERBINDING', 'uk')) && /verbinding/.test(foutTekst('GEEN_VERBINDING', 'nl')));
  check('foutCodeUit leest macketfout', foutCodeUit(new MacketFout('PROACTIEF_HASH_KLOPT_NIET')) === 'PROACTIEF_HASH_KLOPT_NIET' && foutCodeUit(new Error('x')) === 'ONBEKEND');
  check('voorstelUitMeta: alleen met id en hash van 64 hex', voorstelUitMeta({ voorstelId: 'v', voorstelHash: 'a'.repeat(64) })?.voorstelId === 'v' && voorstelUitMeta({ voorstelId: 'v', voorstelHash: 'xyz' }) === null && voorstelUitMeta(null) === null);

  // ---------------------------------------------------------------- 5. macket via de client
  const mk = maakProactiefMacket({ nu: () => nu });
  let stapOpGevraagd = 0;
  zetProactiefMacket(mk.aanroep, async () => { stapOpGevraagd++; mk.bevestigStapOp(); return true; });
  const o = await proactiefAanroep('overzicht', {});
  check('overzicht: wizard niet klaar, geen motor, drie motoren', o.ok && o.wizardStap === 'welkom' && o.instelling.motor === null && o.motoren.length === 3);
  check('briefing niet zichtbaar zolang de wizard niet klaar is', o.ok && !briefingZichtbaar(o));
  const j = await proactiefAanroep('journaal', {});
  check('journaal voor de wizard: PROACTIEF_INSTELLEN_NODIG', !j.ok && j.code === 'PROACTIEF_INSTELLEN_NODIG');
  const ms = await proactiefAanroep('motor/status', { opnieuw: true });
  check('motorstatus: drie motoren met echte code', ms.ok && ms.statussen.length === 3 && ms.statussen.some((s) => s.code === 'model-ontbreekt' && s.instellenPad));
  const ol = await proactiefAanroep('instellen/opslaan', { motor: 'ollama' });
  check('motor die niet beschikbaar is: weigering', !ol.ok && ol.code === 'PROACTIEF_MOTOR_NIET_BESCHIKBAAR');
  const af0 = await proactiefAanroep('instellen/afronden', {});
  check('afronden zonder motor: PROACTIEF_MOTOR_NIET_GEKOZEN', !af0.ok && af0.code === 'PROACTIEF_MOTOR_NIET_GEKOZEN');
  const t1 = await proactiefAanroep('toestemming/verlenen', { bron: 'agenda:voorbeeld-google', recht: 'agenda.verplaatsen', termijn: 'altijd' });
  check('altijd verlenen vraagt step-up en geeft verlooptOp null', t1.ok && stapOpGevraagd === 1 && t1.toestemming.verlooptOp === null && t1.toestemming.stand === 'altijd');
  check('uitleg van «altijd» zegt «без строку»', t1.ok && /без строку/.test(t1.toestemming.uitleg[0]) && /zonder einddatum/.test(t1.toestemming.uitleg[1]));
  const t2 = await proactiefAanroep('toestemming/verlenen', { bron: 'mail:voorbeeld-gmail', recht: 'agenda.verplaatsen', termijn: '7d' });
  check('recht bij verkeerde bron: PROACTIEF_TOESTEMMING_ONGELDIG', !t2.ok && t2.code === 'PROACTIEF_TOESTEMMING_ONGELDIG');
  await proactiefAanroep('instellen/opslaan', { motor: 'regels', briefingTijd: '07:00' });
  const af = await proactiefAanroep('instellen/afronden', {});
  check('afronden met regels lukt', af.ok && af.instelling.ingesteldOp === nu);
  const o2 = await proactiefAanroep('overzicht', {});
  check('na afronden: wizardStap null, briefing zichtbaar', o2.ok && o2.wizardStap === null && briefingZichtbaar(o2));
  const vs = await proactiefAanroep('voorstellen', { status: 'wacht-op-eigenaar' });
  const v = vs.ok ? vs.voorstellen.find((x) => x.risico === 'hoog') ?? null : null;
  const fout = v ? await proactiefAanroep('voorstel/besluit', { id: v.id, keuze: 'goedkeuren', hash: '0'.repeat(64) }) : null;
  check('besluit met verkeerde hash: PROACTIEF_HASH_KLOPT_NIET', !!fout && !fout.ok && fout.code === 'PROACTIEF_HASH_KLOPT_NIET');
  const goed = v ? await proactiefAanroep('voorstel/besluit', { id: v.id, keuze: 'goedkeuren', hash: v.hash }) : null;
  check('hoog risico goedgekeurd: bevestigingId voor de bestaande bevestiging', !!goed && goed.ok && goed.bevestigingId === 'macket-bevestiging');
  const nog = v ? await proactiefAanroep('voorstel/besluit', { id: v.id, keuze: 'afwijzen', hash: v.hash }) : null;
  check('tweede besluit: PROACTIEF_VOORSTEL_AL_BESLOTEN', !!nog && !nog.ok && nog.code === 'PROACTIEF_VOORSTEL_AL_BESLOTEN');
  const adv0 = await proactiefAanroep('regel/opslaan', { soort: 'advertenties', aan: true, bronnen: ['mail:voorbeeld-gmail'], criteria: { sites: [] } });
  check('advertentieregel zonder site: PROACTIEF_REGEL_ONGELDIG', !adv0.ok && adv0.code === 'PROACTIEF_REGEL_ONGELDIG');
  const adv = await proactiefAanroep('regel/opslaan', { soort: 'advertenties', aan: true, bronnen: ['mail:voorbeeld-gmail'], criteria: { sites: ['2dehands.be'], prijsMax: 300, plaats: 'Gent', trefwoorden: ['fiets'] } });
  check('advertentieregel met site, prijs, plaats: bewaard', adv.ok && adv.regel.criteria && (adv.regel.criteria as { plaats?: string }).plaats === 'Gent');
  const st = await proactiefAanroep('alles-stoppen', {});
  check('alles stoppen: regels gestopt en toestemming ingetrokken', st.ok && st.regelsGestopt >= 3 && st.toestemmingenIngetrokken === 1);
  zetProactiefMacket(null);

  // ---------------------------------------------------------------- 6. taal
  const alleTeksten: string[] = [];
  const verzamel = (x: unknown): void => { if (typeof x === 'string') alleTeksten.push(x); else if (typeof x === 'function') { try { verzamel((x as (a: number, b: number, c: number) => unknown)(1, 2, 3)); } catch { /* geen tekst */ } } else if (x && typeof x === 'object') Object.values(x).forEach(verzamel); };
  verzamel(TV);
  check('teksten van de voorkant: meer dan 100 regels', alleTeksten.length > 100);
  const slecht = alleTeksten.filter((s) => VERBODEN.test(s));
  check('geen verboden letters of deelwoorden in shared/proactief/teksten' + (slecht.length ? ': ' + slecht[0] : ''), slecht.length === 0);
  return einde();
}
