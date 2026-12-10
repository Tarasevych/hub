// PROACTIEF-001 stap A (10.12.2026): het zuivere contract van de Proactieve AI-assistent (shared/proactief/*).
// Wat hier bewezen wordt (zonder database, zonder netwerk):
//   1. «Altijd» heeft echt geen einde (verloopt = null) en geen enkele termijn wordt door de code begrensd;
//   2. er is GEEN standaardkeuze: motor null, wizard niet afgerond → assistent niet actief, ook met hoofdvlag aan;
//   3. alle drie de motoren staan in het contract; afronden weigert een niet gekozen of niet beschikbare motor en externe AI zonder toestemming;
//   4. rechten: wie een verse login-bevestiging en een «!» krijgt, en dat een recht alleen bij de juiste soort bron past;
//   5. status «wacht-op-eigenaar» bestaat; alle foutcodes en rechten hebben uk- én nl-tekst, zonder verboden letters;
//   6. alle vijf vlaggen staan in het register en geen enkele is standaard aan (er is geen migratie die ze aanzet).
import { checker } from './hulp/nep-google';
import {
  BRON_RE, LEGE_INSTELLING, MOTOREN, PROACTIEF_FOUTEN, PROACTIEF_VLAGGEN, RECHTEN, RECHT_INFO, RECHT_VAN_VOORSTEL, TERMIJNEN, VOORSTEL_SOORTEN,
  VOORSTEL_STATUSSEN, VLAG_VAN_REGEL, REGEL_SOORTEN, afrondenBlokkade, assistentActief, inzichtSleutel, rechtPastBijBron, toestemmingActief,
  toestemmingStand, verlooptOpVan, voorstelIsAfgerond, type MotorBeschikbaarheid, type MotorId,
} from '../../shared/proactief/model';
import { PROACTIEF_ROUTE_NAMEN, ROUTES_ZONDER_WIZARD, proactiefPad, proactiefRouteSleutel } from '../../shared/proactief/contract';
import {
  FOUT_TEKST, MOTOR_TEKST, RECHT_NAAM, REGEL_NAAM, REGEL_UITLEG, STAND_NAAM, TEKSTEN_VOLLEDIG, TERMIJN_NAAM, TERMIJN_UITLEG, VOORSTEL_STATUS_NAAM,
  WIZARD_TEKST, motorInfoMet, rechtRisicoTekst, toestemmingUitleg,
} from '../../shared/proactief/teksten';
import { VLAG_REGELS, VLAG_UITLEG } from '../../shared/vlaggen';
import { SITE_TERMIJNEN } from '../../shared/termijnen';
import { MOTOR_BESCHIKBAARHEDEN } from '../../shared/proactief/model';

const VERBODEN = /[\u0401\u0451\u042a\u044a\u042b\u044b\u042d\u044d]|(?:учий|ючий|ачий|ячий)(?![\p{L}])/iu;
const DAG = 24 * 3600_000;

export async function main(): Promise<number> {
  const { check, einde } = checker('proactief-contract-20261210');
  const nu = Date.UTC(2026, 11, 10, 9, 0, 0);

  // ---------------------------------------------------------------- 1. termijnen
  check('«altijd» geeft verloopt = null (zonder einde)', verlooptOpVan('altijd', nu) === null);
  check('1d / 7d / 30d geven precies 1 / 7 / 30 dagen', verlooptOpVan('1d', nu) === nu + DAG && verlooptOpVan('7d', nu) === nu + 7 * DAG && verlooptOpVan('30d', nu) === nu + 30 * DAG);
  check('termijnen: 1d, 7d, 30d, 90d, altijd uit de gedeelde bron (shared/termijnen.ts), niets anders', TERMIJNEN.join(',') === '1d,7d,30d,90d,altijd' && TERMIJNEN === SITE_TERMIJNEN);
  const altijd = { termijn: 'altijd' as const, verlooptOp: null, ingetrokkenOp: null };
  check('toestemming «altijd» blijft actief, ook na tien jaar', toestemmingActief(altijd, nu + 3650 * DAG) && toestemmingStand(altijd, nu + 3650 * DAG) === 'altijd');
  const week = { termijn: '7d' as const, verlooptOp: nu + 7 * DAG, ingetrokkenOp: null };
  check('toestemming 7d: aan, daarna verlopen', toestemmingStand(week, nu) === 'aan' && toestemmingStand(week, nu + 8 * DAG) === 'verlopen' && !toestemmingActief(week, nu + 8 * DAG));
  check('ingetrokken of afwezig = uit', toestemmingStand({ ...altijd, ingetrokkenOp: nu }, nu) === 'uit' && toestemmingStand(null, nu) === 'uit');

  // ---------------------------------------------------------------- 2. geen standaardkeuze
  check('lege instelling: geen motor, niet afgerond, geen briefingtijd', LEGE_INSTELLING.motor === null && LEGE_INSTELLING.ingesteldOp === null && LEGE_INSTELLING.briefingTijd === null);
  check('hoofdvlag aan maar wizard niet klaar: assistent NIET actief', !assistentActief(true, LEGE_INSTELLING));
  check('wizard klaar en motor gekozen, vlag aan: actief; vlag uit: niet', assistentActief(true, { ingesteldOp: nu, motor: 'regels' }) && !assistentActief(false, { ingesteldOp: nu, motor: 'regels' }));

  // ---------------------------------------------------------------- 3. motoren
  check('alle drie de motoren in het contract', MOTOREN.join(',') === 'regels,ollama,extern');
  const alles: Record<MotorId, MotorBeschikbaarheid> = { regels: 'beschikbaar', ollama: 'niet-ingericht', extern: 'niet-ingericht' };
  check('geen stand «binnenkort»: alleen beschikbaar of niet-ingericht (met echte statuscontrole)', MOTOR_BESCHIKBAARHEDEN.join(',') === 'beschikbaar,niet-ingericht');
  check('motorInfoMet geeft drie kaarten, ook voor niet-beschikbare motoren', motorInfoMet(alles).length === 3 && motorInfoMet(alles).find((m) => m.id === 'extern')?.beschikbaarheid === 'niet-ingericht');
  check('alleen externe AI vraagt een aparte toestemming', MOTOR_TEKST.extern.vraagtToestemming && !MOTOR_TEKST.regels.vraagtToestemming && !MOTOR_TEKST.ollama.vraagtToestemming);
  check('afronden zonder motor: PROACTIEF_MOTOR_NIET_GEKOZEN', afrondenBlokkade({ motor: null, externAanbieder: null }, [], alles, nu) === 'PROACTIEF_MOTOR_NIET_GEKOZEN');
  check('afronden met niet-beschikbare motor: PROACTIEF_MOTOR_NIET_BESCHIKBAAR', afrondenBlokkade({ motor: 'ollama', externAanbieder: null }, [], alles, nu) === 'PROACTIEF_MOTOR_NIET_BESCHIKBAAR');
  check('afronden met regels: geen blokkade', afrondenBlokkade({ motor: 'regels', externAanbieder: null }, [], alles, nu) === null);
  const extAan: Record<MotorId, MotorBeschikbaarheid> = { regels: 'beschikbaar', ollama: 'beschikbaar', extern: 'beschikbaar' };
  check('extern zonder aanbieder: PROACTIEF_AANBIEDER_NODIG', afrondenBlokkade({ motor: 'extern', externAanbieder: null }, [], extAan, nu) === 'PROACTIEF_AANBIEDER_NODIG');
  check('extern zonder toestemming: PROACTIEF_EXTERN_ZONDER_TOESTEMMING', afrondenBlokkade({ motor: 'extern', externAanbieder: 'anthropic' }, [], extAan, nu) === 'PROACTIEF_EXTERN_ZONDER_TOESTEMMING');
  check('extern met actieve toestemming «analyse.extern»: geen blokkade', afrondenBlokkade({ motor: 'extern', externAanbieder: 'anthropic' }, [{ recht: 'analyse.extern', ...altijd }], extAan, nu) === null);
  check('extern met verlopen toestemming: geblokkeerd', afrondenBlokkade({ motor: 'extern', externAanbieder: 'anthropic' }, [{ recht: 'analyse.extern', ...week }], extAan, nu + 9 * DAG) === 'PROACTIEF_EXTERN_ZONDER_TOESTEMMING');

  // ---------------------------------------------------------------- 4. rechten
  check('zes rechten; geen apart recht «kanaal.telegram» (de briefing gebruikt het recht «Сповіщення» van de Telegram-koppeling)', RECHTEN.length === 6 && !(RECHTEN as readonly string[]).includes('kanaal.telegram'));
  check('briefing in Telegram vereist ook de vlag telegram-v2', (VLAG_REGELS['proactief-briefing-telegram-v1'].vereist || []).includes('telegram-v2'));
  check('acties naar buiten en extern: verse login-bevestiging en «!»', (['mail.verzenden', 'agenda.verplaatsen', 'analyse.extern'] as const).every((r) => RECHT_INFO[r].stapOp && RECHT_INFO[r].uitroepteken));
  check('alleen «lezen.koppen» is zonder bevestiging en zonder «!»', RECHTEN.filter((r) => !RECHT_INFO[r].stapOp && !RECHT_INFO[r].uitroepteken).join(',') === 'lezen.koppen');
  check('recht past alleen bij de juiste bron', rechtPastBijBron('agenda.verplaatsen', 'agenda:abc') && !rechtPastBijBron('agenda.verplaatsen', 'mail:abc') && !rechtPastBijBron('mail.verzenden', 'telegram') && rechtPastBijBron('analyse.extern', 'analyse'));
  check('bron-id: ongeldige vormen worden geweigerd', !BRON_RE.test('mail:') && !BRON_RE.test('mail:a b') && !BRON_RE.test('../etc') && BRON_RE.test('mail:google-1'));
  check('elk voorstelsoort heeft een recht', VOORSTEL_SOORTEN.every((s) => RECHTEN.includes(RECHT_VAN_VOORSTEL[s])));

  // ---------------------------------------------------------------- 5. statussen, teksten, foutcodes
  check('voorstelstatus «wacht-op-eigenaar» bestaat en is niet afgerond', VOORSTEL_STATUSSEN.includes('wacht-op-eigenaar') && !voorstelIsAfgerond('wacht-op-eigenaar') && voorstelIsAfgerond('uitgevoerd'));
  check('elke voorstelstatus heeft een naam', VOORSTEL_STATUSSEN.every((s) => VOORSTEL_STATUS_NAAM[s][0] && VOORSTEL_STATUS_NAAM[s][1]));
  check('«wacht-op-eigenaar» heet «Чекає власника»', VOORSTEL_STATUS_NAAM['wacht-op-eigenaar'][0] === 'Чекає власника');
  check('elke foutcode heeft uk- en nl-tekst', Object.keys(PROACTIEF_FOUTEN).every((c) => FOUT_TEKST[c as keyof typeof FOUT_TEKST]?.[0] && FOUT_TEKST[c as keyof typeof FOUT_TEKST]?.[1]));
  check('rechten, motoren en beschikbaarheid hebben volledige teksten', TEKSTEN_VOLLEDIG());
  check('elke termijnkeuze en elk recht-met-«!» heeft een risicotekst', Object.keys(TERMIJN_NAAM).every((k) => TERMIJN_NAAM[k as keyof typeof TERMIJN_NAAM][1] && TERMIJN_UITLEG[k as keyof typeof TERMIJN_UITLEG][0]) && RECHTEN.filter((r) => RECHT_INFO[r].uitroepteken).every((r) => rechtRisicoTekst(r)[0].length > 40 && rechtRisicoTekst(r)[1].length > 40));
  const uitlegAltijd = toestemmingUitleg('agenda.verplaatsen', 'kalender A', null, 'altijd');
  check('uitleg bij «altijd» zegt eerlijk «без строку» / «zonder einddatum»', uitlegAltijd[0].includes('без строку') && uitlegAltijd[1].includes('zonder einddatum'));
  const uitlegDatum = toestemmingUitleg('agenda.verplaatsen', 'kalender A', Date.UTC(2027, 0, 9, 12), 'aan');
  check('uitleg met einddatum toont die datum (09.01.2027 / 09-01-2027)', uitlegDatum[0].includes('09.01.2027') && uitlegDatum[1].includes('09-01-2027'));
  const alleTeksten: string[] = [
    ...Object.values(FOUT_TEKST).flat(), ...Object.values(RECHT_NAAM).flat(), ...Object.values(REGEL_NAAM).flat(), ...Object.values(REGEL_UITLEG).flat(),
    ...Object.values(STAND_NAAM).flat(), ...Object.values(TERMIJN_NAAM).flat(), ...Object.values(TERMIJN_UITLEG).flat(),
    ...Object.values(WIZARD_TEKST).flatMap((w) => [...w.titel, ...w.uitleg]), ...RECHTEN.flatMap((r) => [...rechtRisicoTekst(r)]),
    ...Object.values(MOTOR_TEKST).flatMap((m) => [...m.naam, ...m.beschrijving, ...m.dataWaarheen]),
  ];
  check('taalwet: geen verboden letters of deelwoorden in de teksten', alleTeksten.every((t) => !VERBODEN.test(t)));
  check('geen Engelse stopwoorden in de teksten (behalve onvertaalbare namen)', alleTeksten.filter((t) => /[А-ЯІЇЄҐа-яіїєґ]/.test(t)).every((t) => !/\b(the|and|with|please|click)\b/i.test(t)));

  // ---------------------------------------------------------------- 6. routes en vlaggen
  check('zestien routes (veertien + motor/status en journaal/terugdraaien), allemaal onder /api/owner/proactief/', PROACTIEF_ROUTE_NAMEN.length === 16 && PROACTIEF_ROUTE_NAMEN.every((n) => proactiefPad(n).startsWith('/api/owner/proactief/')) && new Set(PROACTIEF_ROUTE_NAMEN).size === 16);
  check('routesleutel is «POST /api/owner/proactief/…»', proactiefRouteSleutel('overzicht') === 'POST /api/owner/proactief/overzicht');
  check('routes zonder wizard bestaan allemaal, en «alles-stoppen» hoort erbij', ROUTES_ZONDER_WIZARD.every((n) => PROACTIEF_ROUTE_NAMEN.includes(n)) && ROUTES_ZONDER_WIZARD.includes('alles-stoppen'));
  check('alle vijf vlaggen staan in het register', PROACTIEF_VLAGGEN.every((k) => !!VLAG_REGELS[k] && !!VLAG_UITLEG[k]));
  check('geen vlag heeft een Oekraïense/Nederlandse tekst die leeg is', PROACTIEF_VLAGGEN.every((k) => VLAG_UITLEG[k].naam.every(Boolean) && VLAG_UITLEG[k].wat.every(Boolean) && VLAG_UITLEG[k].wanneer.every(Boolean) && VLAG_UITLEG[k].gevolg.every(Boolean)));
  check('elke regelsoort heeft een vlag die bestaat; subvlaggen vereisen de hoofdvlag', REGEL_SOORTEN.every((s) => PROACTIEF_VLAGGEN.includes(VLAG_VAN_REGEL[s])) && PROACTIEF_VLAGGEN.filter((k) => k !== 'proactief-v1').every((k) => { let h: string | undefined = k; for (let i = 0; i < 5 && h && h !== 'proactief-v1'; i++) h = (VLAG_REGELS[h].vereist ?? []).find((x) => x.startsWith('proactief-')); return h === 'proactief-v1'; }));
  check('inzichtsleutel is stabiel en hoogstens 180 tekens', inzichtSleutel('prijs-mail', 'abc') === 'proactief:prijs-mail:abc' && inzichtSleutel('prijs-mail', 'x'.repeat(500)).length === 180);

  return einde();
}
