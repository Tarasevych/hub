// DOMEIN-001, Віха 2, частина 2.3 — модульні випробування вхідного порога (server/platform/eigen-domein-poort.ts).
// DOMEIN-001, mijlpaal 2, deel 2.3 — eenheidstests voor de toegangspoort.
import { domainToASCII } from 'node:url';
import vm from 'node:vm';
import {
  EigenDomeinRegister, UitgifteLimiet, eigenDomeinAntwoord, mtaStsBeleid, standaardKaartAntwoord, tlsToestaanBeslissing, type RegisterInvoer,
} from '../../server/platform/eigen-domein-poort';

const resultaten: Array<{ naam: string; ok: boolean }> = [];
const check = (naam: string, ok: boolean, info = '') => { resultaten.push({ naam, ok }); console.log(`${ok ? 'OK  ' : 'FOUT'} ${naam}${info ? ` — ${info}` : ''}`); };
const A = (d: string) => domainToASCII(d);

const item = (o: Partial<RegisterInvoer['domein']> = {}, mail: RegisterInvoer['mail'] = null): RegisterInvoer => ({
  domein: { id: `d-${o.domein_ascii ?? 'x'}`, user_id: 'gebruiker-a', domein_ascii: A('мійдомен.укр'), domein_unicode: 'мійдомен.укр', routering_modus: 'A', taal_bundel: 'uk', status: 'actief', txt_bevestigd_op: '2026-11-30T10:00:00Z', ...o },
  routes: [], mail,
});

const verzoek = (domain: string, o: { remote?: string; headers?: Record<string, string>; methode?: string } = {}) => ({
  remoteAddress: o.remote ?? '127.0.0.1', headers: { host: '127.0.0.1:8080', ...(o.headers ?? {}) }, zoekParams: new URLSearchParams({ domain }), methode: o.methode ?? 'GET',
});

export async function main() {
  const reg = new EigenDomeinRegister();
  reg.vervang([
    item({}, { mta_sts_modus: 'enforce', mta_sts_mx: ['mx1.voorbeeld-post.nl', 'MX2.voorbeeld-post.nl.', 'kwaad mx', '*.mail.nl'], mta_sts_max_age: 604800 }),
    item({ domein_ascii: 'wacht.nl', domein_unicode: 'wacht.nl', status: 'wacht_op_txt', txt_bevestigd_op: null, user_id: 'gebruiker-b' }),
    item({ domein_ascii: 'zondertxt.nl', domein_unicode: 'zondertxt.nl', txt_bevestigd_op: null }),
  ]);
  check('register: niet-bevestigde domeinen niet opgenomen', reg.zoek('wacht.nl') === null && reg.zoek('zondertxt.nl') === null);
  check('register: fouten genoteerd zonder gebruikersgegevens', reg.fouten.length === 2 && reg.fouten.every((f) => f.code === 'KAART_DOMEIN_NIET_ACTIEF'));
  check('register: hoofddomein, subdomeinen en mta-sts aanwezig', reg.zoek(A('мійдомен.укр')) !== null && reg.zoek(A('пошта.мійдомен.укр')) !== null && reg.zoek(`mta-sts.${A('мійдомен.укр')}`) !== null);

  // tls-toestaan
  const lim = () => new UitgifteLimiet();
  const ok = tlsToestaanBeslissing(verzoek(A('пошта.мійдомен.укр')), reg, lim(), true);
  check('tls: bevestigd subdomein vanaf loopback → 200', ok.status === 200, JSON.stringify(ok));
  check('tls: Unicode in ?domain= werkt ook', tlsToestaanBeslissing(verzoek('пошта.мійдомен.укр'), reg, lim(), true).status === 200);
  check('tls: mta-sts-host → 200', tlsToestaanBeslissing(verzoek(`mta-sts.${A('мійдомен.укр')}`), reg, lim(), true).status === 200);
  check('tls: vlag uit → 403', tlsToestaanBeslissing(verzoek(A('мійдомен.укр')), reg, lim(), false).status === 403);
  check('tls: cf-connecting-ip aanwezig (aanval via tunnel) → 403', tlsToestaanBeslissing(verzoek(A('мійдомен.укр'), { headers: { 'cf-connecting-ip': '1.2.3.4' } }), reg, lim(), true).code === 'TUNNELKOP');
  check('tls: x-forwarded-for aanwezig → 403', tlsToestaanBeslissing(verzoek(A('мійдомен.укр'), { headers: { 'x-forwarded-for': '1.2.3.4' } }), reg, lim(), true).status === 403);
  check('tls: cf-ray aanwezig → 403', tlsToestaanBeslissing(verzoek(A('мійдомен.укр'), { headers: { 'cf-ray': 'abc' } }), reg, lim(), true).status === 403);
  check('tls: niet-lokaal socket → 403', tlsToestaanBeslissing(verzoek(A('мійдомен.укр'), { remote: '203.0.113.5' }), reg, lim(), true).code === 'NIET_LOKAAL');
  check('tls: leeg socketadres → 403', tlsToestaanBeslissing(verzoek(A('мійдомен.укр'), { remote: '' }), reg, lim(), true).code === 'NIET_LOKAAL');
  check('tls: ::1 toegestaan', tlsToestaanBeslissing(verzoek(A('мійдомен.укр'), { remote: '::1' }), reg, lim(), true).status === 200);
  check('tls: verkeerde Host → 403', tlsToestaanBeslissing(verzoek(A('мійдомен.укр'), { headers: { host: 'hub.tarasevych.com' } }), reg, lim(), true).code === 'HOST');
  check('tls: zelf-gehoste loopbackpoort (127.0.0.1:4179 / [::1]:4179) toegestaan, externe poort geweigerd',
    tlsToestaanBeslissing(verzoek(A('мійдомен.укр'), { headers: { host: '127.0.0.1:4179' } }), reg, lim(), true).status === 200
    && tlsToestaanBeslissing(verzoek(A('мійдомен.укр'), { headers: { host: '[::1]:4179' } }), reg, lim(), true).status === 200
    && tlsToestaanBeslissing(verzoek(A('мійдомен.укр'), { headers: { host: 'evil.example:4179' } }), reg, lim(), true).code === 'HOST'
    && tlsToestaanBeslissing(verzoek(A('мійдомен.укр'), { headers: { host: '127.0.0.1:99999' } }), reg, lim(), true).code === 'HOST');
  check('tls: POST → 405', tlsToestaanBeslissing(verzoek(A('мійдомен.укр'), { methode: 'POST' }), reg, lim(), true).status === 405);
  check('tls: niet bevestigd domein → 403', tlsToestaanBeslissing(verzoek('wacht.nl'), reg, lim(), true).code === 'ONBEKEND_OF_NIET_BEVESTIGD');
  check('tls: systeemdomein → 403', tlsToestaanBeslissing(verzoek('hub.tarasevych.com'), reg, lim(), true).code === 'DOMEIN_SYSTEEM');
  check('tls: IP → 403', tlsToestaanBeslissing(verzoek('10.0.0.1'), reg, lim(), true).code === 'DOMEIN_IP_ADRES');
  check('tls: gemengd schrift → 403', tlsToestaanBeslissing(verzoek('пoштa.мійдомен.укр'), reg, lim(), true).code === 'DOMEIN_GEMENGD_SCHRIFT');
  check('tls: onbekend subdomein → 403', tlsToestaanBeslissing(verzoek(A('інше.мійдомен.укр')), reg, lim(), true).status === 403);
  check('tls: zonder ?domain= → 403', tlsToestaanBeslissing({ ...verzoek(''), zoekParams: new URLSearchParams() }, reg, lim(), true).status === 403);

  // Обмеження · limiet
  const l = new UitgifteLimiet(2, 3, 1000);
  check('limiet: 2 hosts per gebruiker', l.probeer('a.nl', 'u1', 0) && l.probeer('b.nl', 'u1', 0) && !l.probeer('c.nl', 'u1', 0));
  check('limiet: herhaling van dezelfde host telt niet', l.probeer('a.nl', 'u1', 10));
  check('limiet: servergrens 3', l.probeer('d.nl', 'u2', 10) && !l.probeer('e.nl', 'u3', 10));
  check('limiet: na het venster weer ruimte', l.probeer('c.nl', 'u1', 2000));

  // mta-sts.txt
  const beleid = mtaStsBeleid({ mta_sts_modus: 'enforce', mta_sts_mx: ['mx1.voorbeeld-post.nl', 'MX2.voorbeeld-post.nl.', 'kwaad mx', '*.mail.nl'], mta_sts_max_age: 604800 });
  check('mta-sts: juiste tekst met CRLF', beleid === 'version: STSv1\r\nmode: enforce\r\nmx: mx1.voorbeeld-post.nl\r\nmx: mx2.voorbeeld-post.nl\r\nmx: *.mail.nl\r\nmax_age: 604800\r\n', JSON.stringify(beleid));
  check('mta-sts: uit → null', mtaStsBeleid({ mta_sts_modus: 'uit', mta_sts_mx: ['a.nl'], mta_sts_max_age: 86400 }) === null);
  check('mta-sts: enforce zonder geldige MX → null', mtaStsBeleid({ mta_sts_modus: 'enforce', mta_sts_mx: ['kwaad'], mta_sts_max_age: 86400 }) === null);
  check('mta-sts: none mag zonder MX', mtaStsBeleid({ mta_sts_modus: 'none', mta_sts_mx: [], mta_sts_max_age: 86400 }) === 'version: STSv1\r\nmode: none\r\nmax_age: 86400\r\n');
  check('mta-sts: max_age begrensd', String(mtaStsBeleid({ mta_sts_modus: 'testing', mta_sts_mx: ['a.nl'], mta_sts_max_age: 10 })).includes('max_age: 3600'));

  // Відповіді на власному домені · antwoorden op een eigen domein
  const m = eigenDomeinAntwoord(`mta-sts.${A('мійдомен.укр')}`, '/.well-known/mta-sts.txt', 'GET', reg, true);
  check('antwoord: mta-sts.txt → 200 text/plain zonder doorverwijzing', m !== null && m.status === 200 && m.headers['Content-Type'].startsWith('text/plain') && m.body.startsWith('version: STSv1'));
  check('antwoord: mta-sts.txt op hoofddomein → niet afgehandeld', eigenDomeinAntwoord(A('мійдомен.укр'), '/.well-known/mta-sts.txt', 'GET', reg, true) === null);
  check('antwoord: vlag uit → niet afgehandeld (oud gedrag 421)', eigenDomeinAntwoord(`mta-sts.${A('мійдомен.укр')}`, '/.well-known/mta-sts.txt', 'GET', reg, false) === null);
  const k = eigenDomeinAntwoord(A('пошта.мійдомен.укр'), '/__domein-kaart.js', 'GET', reg, true);
  check('antwoord: /__domein-kaart.js → kaart, private no-cache, CDN no-store, Vary: Host',
    k !== null
    && k.headers['Cache-Control'] === 'private, no-cache, must-revalidate'
    && k.headers['CDN-Cache-Control'] === 'no-store'
    && k.headers.Vary === 'Host');
  if (k) {
    const venster: Record<string, unknown> = {};
    vm.runInContext(k.body, vm.createContext({ window: venster }));
    const kaart = venster.__TSV_DOMEIN_KAART__ as { modus: string; basisUnicode: string };
    check('antwoord: kaart uitvoerbaar, modus A, basis in Unicode', kaart?.modus === 'A' && kaart.basisUnicode === 'мійдомен.укр');
  }
  check('antwoord: onbekende host → niet afgehandeld', eigenDomeinAntwoord('vreemd.nl', '/__domein-kaart.js', 'GET', reg, true) === null);
  check('antwoord: POST → niet afgehandeld', eigenDomeinAntwoord(A('мійдомен.укр'), '/__domein-kaart.js', 'POST', reg, true) === null);
  const s = standaardKaartAntwoord();
  check('systeemdomein: /__domein-kaart.js = /* standaard */ met private, no-cache, must-revalidate + CDN no-store',
    s.body.trim() === '/* standaard */'
    && s.headers['Cache-Control'] === 'private, no-cache, must-revalidate'
    && s.headers['CDN-Cache-Control'] === 'no-store');

  const mis = resultaten.filter((r) => !r.ok).length;
  console.log(`\n${resultaten.length - mis}/${resultaten.length} geslaagd (domein-001-poort)`);
  return mis ? 1 : 0;
}
