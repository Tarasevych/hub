// DOMEIN-001, Віха 2, частина 2.1 — модульні випробування ядра IDNA 2008 (shared/domein-idna.ts).
// DOMEIN-001, mijlpaal 2, deel 2.1 — eenheidstests voor de IDNA 2008-kern.
// Еталон для Punycode — вбудований у Node перетворювач url.domainToASCII (WHATWG / UTS #46).
// Referentie voor Punycode is de ingebouwde Node-omzetter url.domainToASCII (WHATWG / UTS #46).
import { domainToASCII } from 'node:url';
import { readFileSync } from 'node:fs';
import {
  DOMEIN_ASCII_PATROON, canoniekDomein, canoniekMailAdres, canoniekSubdomein, domeinNaarAscii, domeinNaarUnicode,
  gemengdeTekens, naarPunycode, vanPunycodeStrikt,
} from '../../shared/domein-idna';

const resultaten: Array<{ naam: string; ok: boolean }> = [];
const check = (naam: string, ok: boolean, info = '') => { resultaten.push({ naam, ok }); console.log(`${ok ? 'OK  ' : 'FOUT'} ${naam}${info ? ` — ${info}` : ''}`); };

export async function main() {
  // 1. Зона .укр і кириличні домени збігаються з еталоном · zone .укр en cyrillische domeinen gelijk aan de referentie
  check('укр → xn--j1amh', naarPunycode('укр') === 'j1amh');
  const voorbeelden = ['мійдомен.укр', 'пошта.мійпростір.укр', 'ші.мійдомен.укр', 'налаштування.мійдомен.укр', 'хмара.мійдомен.укр',
    'bücher.de', 'пошта.company.com', 'mail.мійдомен.укр', 'voorbeeld.nl', 'київ.укр', 'їжак.укр', 'ґанок.укр', 'сім\u02bcя.укр'];
  for (const d of voorbeelden) {
    const verwacht = domainToASCII(d);
    const r = canoniekDomein(d);
    check(`${d} → ${verwacht}`, r.ok && r.ascii === verwacht, r.ok ? r.ascii : r.code);
    if (r.ok) check(`${d}: terugweg naar unicode`, domeinNaarUnicode(r.ascii) === d.normalize('NFC'), domeinNaarUnicode(r.ascii) ?? '');
    if (r.ok) check(`${d}: voldoet aan CHECK van migratie 0344`, DOMEIN_ASCII_PATROON.test(r.ascii));
  }

  // 2. Терези Punycode в обидва боки на випадкових рядках · Punycode heen en terug
  const reeks = ['а', 'ї', 'abc-їжак', 'ẞ', '日本語', 'éé', 'пошта'];
  for (const s of reeks) check(`punycode heen en terug: ${s}`, vanPunycodeStrikt(naarPunycode(s)) === s);
  check('beschadigde punycode → null', vanPunycodeStrikt('99999999999') === null && vanPunycodeStrikt('a-!') === null);

  // 3. NFC, великі літери та ідеографічні крапки · NFC, hoofdletters en ideografische punten
  check('NFC: ї als и + combinerend teken', domeinNaarAscii('\u0456\u0308жак.укр') === domainToASCII('їжак.укр'));
  check('hoofdletters: МійДомен.УКР', domeinNaarAscii('МійДомен.УКР') === domainToASCII('мійдомен.укр'));
  check('ideografische punt: мійдомен。укр', domeinNaarAscii('мійдомен\u3002укр') === domainToASCII('мійдомен.укр'));
  check('slotpunt: voorbeeld.nl.', domeinNaarAscii('voorbeeld.nl.') === 'voorbeeld.nl');
  check('punycode-invoer blijft canoniek: xn--d1acklche3q.xn--j1amh', domeinNaarAscii('xn--d1acklche3q.xn--j1amh') === 'xn--d1acklche3q.xn--j1amh');

  // 4. Змішані абетки (омографи) · gemengd schrift (homogliefen)
  const gemengd = canoniekDomein('пoштa.укр'); // латинські o та a
  check('пoштa.укр (Latijnse o, a) → DOMEIN_GEMENGD_SCHRIFT', !gemengd.ok && gemengd.code === 'DOMEIN_GEMENGD_SCHRIFT', JSON.stringify(gemengd));
  check('verdachte tekens zijn de Latijnse o en a (posities 1 en 4)', !gemengd.ok && JSON.stringify(gemengd.verdachteTekens) === '[1,4]');
  const homoglief = canoniekDomein('раураl.com');
  check('раураl.com (cyrillisch + l) → DOMEIN_GEMENGD_SCHRIFT', !homoglief.ok && homoglief.code === 'DOMEIN_GEMENGD_SCHRIFT');
  const puny = canoniekDomein(domainToASCII('пoштa.укр'));
  check('gemengd schrift ook via punycode-invoer geweigerd', !puny.ok && puny.code === 'DOMEIN_GEMENGD_SCHRIFT');
  check('verschillende schriften in VERSCHILLENDE labels toegestaan: mail.мійдомен.укр', canoniekDomein('mail.мійдомен.укр').ok);
  check('gemengdeTekens: zuiver label → []', gemengdeTekens('пошта').length === 0 && gemengdeTekens('post').length === 0);

  // 5. Відмови · weigeringen
  const fout = (inv: string) => { const r = canoniekDomein(inv); return r.ok ? 'ok' : r.code; };
  check('leeg → DOMEIN_LEEG', fout('  ') === 'DOMEIN_LEEG');
  check('één label → DOMEIN_TE_WEINIG_LABELS', fout('укр') === 'DOMEIN_TE_WEINIG_LABELS');
  check('IP-adres → DOMEIN_IP_ADRES', fout('192.168.1.1') === 'DOMEIN_IP_ADRES' && fout('[::1]') === 'DOMEIN_IP_ADRES');
  check('systeemdomein → DOMEIN_SYSTEEM', fout('tarasevych.com') === 'DOMEIN_SYSTEEM' && fout('hub.tarasevych.com') === 'DOMEIN_SYSTEEM');
  check('lijkt op systeem maar is het niet: nottarasevych.com toegestaan', fout('nottarasevych.com') === 'ok');
  check('koppelteken aan begin → DOMEIN_LABEL_ONGELDIG', fout('-abc.nl') === 'DOMEIN_LABEL_ONGELDIG' && fout('-пошта.укр') === 'DOMEIN_LABEL_ONGELDIG');
  check('leeg label → DOMEIN_LABEL_LEEG', fout('a..nl') === 'DOMEIN_LABEL_LEEG');
  check('te lang label → DOMEIN_LABEL_TE_LANG', fout(`${'a'.repeat(64)}.nl`) === 'DOMEIN_LABEL_TE_LANG');
  check('te lang domein → DOMEIN_TE_LANG', fout(`${Array(60).fill('abcd').join('.')}.nl`) === 'DOMEIN_TE_LANG');
  check('onzin-punycode → DOMEIN_PUNYCODE_ONGELDIG', fout('xn--zzzzzzzzzz9.nl') === 'DOMEIN_PUNYCODE_ONGELDIG' || fout('xn--zzzzzzzzzz9.nl') === 'DOMEIN_LABEL_ONGELDIG');
  check('xn-- met alleen ASCII → DOMEIN_PUNYCODE_ONGELDIG', fout('xn--abc-.nl') === 'DOMEIN_PUNYCODE_ONGELDIG');
  check('cijfer-TLD → DOMEIN_TLD_ONGELDIG', fout('voorbeeld.123') === 'DOMEIN_TLD_ONGELDIG');
  check('vreemde tekens (emoji) → DOMEIN_LABEL_ONGELDIG', fout('a😀b.nl') === 'DOMEIN_LABEL_ONGELDIG');
  check('underscore → DOMEIN_LABEL_ONGELDIG', fout('a_b.nl') === 'DOMEIN_LABEL_ONGELDIG');

  // 6. Піддомени режиму А · subdomeinen van modus A
  const sub = canoniekSubdomein('Пошта');
  check('subdomein «Пошта» → xn--80a1acn3a', sub.ok && sub.ascii === 'xn--80a1acn3a' && sub.unicode === 'пошта', sub.ok ? sub.ascii : sub.code);
  check('leeg subdomein = hoofddomein', (() => { const r = canoniekSubdomein(''); return r.ok && r.ascii === ''; })());
  check('subdomein met gemengd schrift geweigerd', !canoniekSubdomein('пoштa').ok);

  // 7. Пошта EAI · e-mail EAI
  const m = canoniekMailAdres('олена@мійдомен.укр');
  check('олена@мійдомен.укр → SMTPUTF8 nodig', m.ok && m.vereistSmtputf8 && m.domeinAscii === domainToASCII('мійдомен.укр'), JSON.stringify(m));
  const m2 = canoniekMailAdres('Info@Мійдомен.укр');
  check('Info@Мійдомен.укр → geen SMTPUTF8, naam behoudt hoofdletter', m2.ok && !m2.vereistSmtputf8 && m2.lokaal === 'Info' && m2.adresAscii === `Info@${domainToASCII('мійдомен.укр')}`);
  check('naam met gemengd schrift geweigerd: оlena@мійдомен.укр', !canoniekMailAdres('оlena@мійдомен.укр').ok);
  check('ongeldig adres geweigerd', !canoniekMailAdres('geen-at').ok && !canoniekMailAdres('a..b@x.nl').ok && !canoniekMailAdres('a b@x.nl').ok);

  // 8. Межа клієнт/сервер: жодного node:* у модулі · client/servergrens: geen node:* in de module
  const bron = readFileSync('shared/domein-idna.ts', 'utf8');
  check('shared/domein-idna.ts importeert niets uit node:*', !/from\s+['"]node:/.test(bron) && !/require\(/.test(bron));

  const mis = resultaten.filter((r) => !r.ok).length;
  console.log(`\n${resultaten.length - mis}/${resultaten.length} geslaagd (domein-001-idna)`);
  return mis ? 1 : 0;
}
