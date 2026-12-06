// DOMEIN-001, Віха 4, частина 4.2 — випробування перевірки доменів (DNS + RDAP) на знеособлених формах справжніх відповідей.
// DOMEIN-001, mijlpaal 4, deel 4.2 — tests van de beschikbaarheidscontrole op geanonimiseerde vormen van echte antwoorden.
// Форми зняті 30.11.2026 з data.iana.org і rdap.hostmaster.ua (лише публічні дані реєстру, імена замінено).
// Vormen opgenomen op 30.11.2026; namen vervangen. Met DOMEIN_001_LIVE=1 ook één echte controle.
import { IANA_RDAP_DNS, RDAP_BOOTSTRAP_TTL_MS, bootstrapWissen, controleerBeschikbaarheid, duidRdap, leesBootstrap, rdapServerVoor, standaardBronnen, type RdapAntwoord, type RdapBronnen } from '../../backend/domein-rdap';

const resultaten: Array<{ naam: string; ok: boolean }> = [];
const check = (naam: string, ok: boolean, info = '') => { resultaten.push({ naam, ok }); console.log(`${ok ? 'OK  ' : 'FOUT'} ${naam}${info ? ` — ${info}` : ''}`); };

const BOOTSTRAP = JSON.stringify({
  description: 'RDAP bootstrap file for Domain Name System registrations', publication: '2026-11-20T23:00:03Z', version: '1.0',
  services: [
    [['ua'], ['https://rdap.hostmaster.ua/']],
    [['nl'], ['https://rdap.sidn.nl/']],
    [['com', 'net'], ['https://rdap.verisign.com/com/v1/']],
    [['org'], ['http://alleen-http.example/', 'https://rdap.publicinterestregistry.org/rdap/']],
    [['kapot'], ['http://alleen-http.example/']],
  ],
});
const fout = (code: string) => Object.assign(new Error(code), { code });
const DOMEIN_OBJ = JSON.stringify({ rdapConformance: ['rdap_level_0'], objectClassName: 'domain', handle: 'voorbeeld.kiev.ua', ldhName: 'voorbeeld.kiev.ua', nameservers: [] });
const NIET_GEVONDEN = JSON.stringify({ errorCode: 404, title: 'Not Found', description: ['Not Found'], lang: 'en' });
const GESPIEGELD = JSON.stringify({ errorCode: 404, title: 'Not Found', description: ['Domain name reserved for registrant voorbeeld.kiev.ua'] });

function bronnen(o: { ns?: Record<string, string[] | string>; soa?: Record<string, boolean | string>; rdap?: Record<string, RdapAntwoord>; nu?: () => number; bootstrap?: RdapAntwoord } = {}) {
  const log: string[] = [];
  const b: RdapBronnen = {
    ns: async (n) => { log.push(`ns:${n}`); const v = o.ns?.[n]; if (typeof v === 'string') throw fout(v); if (!v) throw fout('ENOTFOUND'); return v; },
    soa: async (n) => { log.push(`soa:${n}`); const v = o.soa?.[n]; if (typeof v === 'string') throw fout(v); if (!v) throw fout('ENODATA'); return { nsname: 'ns1.voorbeeld' }; },
    haal: async (url) => {
      log.push(`haal:${url}`);
      if (url === IANA_RDAP_DNS) return o.bootstrap ?? { status: 200, tekst: BOOTSTRAP };
      const a = o.rdap?.[url];
      if (!a) throw new Error('REMOTE_URL_INVALID');
      return a;
    },
    nu: o.nu,
  };
  return { b, log };
}

export async function main() {
  bootstrapWissen();
  // tabel
  const t = leesBootstrap(BOOTSTRAP);
  check('bootstrap: zones gelezen, alleen https-adressen', t.get('ua') === 'https://rdap.hostmaster.ua/' && t.get('net') === 'https://rdap.verisign.com/com/v1/' && t.get('org') === 'https://rdap.publicinterestregistry.org/rdap/' && !t.has('kapot'));
  let ongeldig = false; try { leesBootstrap('{niet json'); } catch (e) { ongeldig = (e as Error).message === 'RDAP_BOOTSTRAP_ONGELDIG'; }
  check('bootstrap: kapotte JSON → RDAP_BOOTSTRAP_ONGELDIG', ongeldig);
  check('server: com.ua, kyiv.ua → rdap.hostmaster.ua; .nl → sidn; .укр → geen', rdapServerVoor(t, 'x.com.ua') === 'https://rdap.hostmaster.ua/' && rdapServerVoor(t, 'x.kyiv.ua') === 'https://rdap.hostmaster.ua/' && rdapServerVoor(t, 'x.nl') === 'https://rdap.sidn.nl/' && rdapServerVoor(t, 'xn--e1afmkfd.xn--j1amh') === null);

  // duiding
  check('duiding: domeinobject 200 → bezet', duidRdap({ status: 200, tekst: DOMEIN_OBJ }).stand === 'bezet');
  check('duiding: 404 → vrij', duidRdap({ status: 404, tekst: NIET_GEVONDEN }).stand === 'vrij');
  const gs = duidRdap({ status: 200, tekst: GESPIEGELD });
  check('duiding: HTTP 200 met errorCode 404 en «reserved for registrant» → gereserveerd', gs.stand === 'gereserveerd' && gs.reden === 'RDAP_GESPIEGELD_GERESERVEERD');
  check('duiding: HTTP 200 met errorCode 404 zonder reservering → vrij', duidRdap({ status: 200, tekst: NIET_GEVONDEN }).stand === 'vrij');
  check('duiding: 501 → niet_ondersteund, 429 → onbekend, 500 → onbekend', duidRdap({ status: 501, tekst: '' }).stand === 'niet_ondersteund' && duidRdap({ status: 429, tekst: '' }).reden === 'RDAP_TE_VEEL' && duidRdap({ status: 500, tekst: '<html>' }).stand === 'onbekend');

  // DNS eerst
  {
    const { b, log } = bronnen({ ns: { 'voorbeeld.com.ua': ['ns1.x.net'] } });
    const u = await controleerBeschikbaarheid('Voorbeeld.com.ua', b);
    check('DNS: NS aanwezig → bezet, geen RDAP-verzoek', u.stand === 'bezet' && u.bron === 'dns' && !log.some((l) => l.startsWith('haal:')));
  }
  {
    const { b, log } = bronnen({ soa: { 'voorbeeld.nl': true } });
    const u = await controleerBeschikbaarheid('voorbeeld.nl', b);
    check('DNS: alleen SOA → bezet', u.stand === 'bezet' && !log.some((l) => l.startsWith('haal:')));
  }
  // RDAP
  {
    const { b, log } = bronnen({ rdap: { 'https://rdap.hostmaster.ua/domain/vrij-voorbeeld.com.ua': { status: 404, tekst: NIET_GEVONDEN } } });
    const u = await controleerBeschikbaarheid('vrij-voorbeeld.com.ua', b);
    check('RDAP: geen NS, 404 bij hostmaster.ua → vrij', u.stand === 'vrij' && u.bron === 'rdap' && u.rdapServer === 'rdap.hostmaster.ua');
    check('RDAP: verzoek bevat alleen de ASCII-naam, zonder parameters', log.includes('haal:https://rdap.hostmaster.ua/domain/vrij-voorbeeld.com.ua') && !log.some((l) => l.includes('?')));
  }
  {
    const { b } = bronnen({ rdap: { 'https://rdap.hostmaster.ua/domain/voorbeeld.kyiv.ua': { status: 200, tekst: GESPIEGELD } } });
    const u = await controleerBeschikbaarheid('voorbeeld.kyiv.ua', b);
    check('RDAP: gespiegelde reservering .kyiv.ua/.kiev.ua → gereserveerd', u.stand === 'gereserveerd');
  }
  {
    const { b } = bronnen({ rdap: { 'https://rdap.hostmaster.ua/domain/voorbeeld.kiev.ua': { status: 200, tekst: DOMEIN_OBJ } }, ns: { 'voorbeeld.kiev.ua': 'ESERVFAIL' } });
    const u = await controleerBeschikbaarheid('voorbeeld.kiev.ua', b);
    check('RDAP: DNS-storing, maar register kent het domein → bezet', u.stand === 'bezet' && u.bron === 'rdap');
  }
  {
    const { b, log } = bronnen({ rdap: {
      'https://rdap.hostmaster.ua/domain/iets.dp.ua': { status: 302, tekst: '<html>302 Found</html>', locatie: 'https://rdap.dp.ua/domain/iets.dp.ua' },
      'https://rdap.dp.ua/domain/iets.dp.ua': { status: 404, tekst: NIET_GEVONDEN } } });
    const u = await controleerBeschikbaarheid('iets.dp.ua', b);
    check('RDAP: .dp.ua 302 → rdap.dp.ua → vrij', u.stand === 'vrij' && u.rdapServer === 'rdap.dp.ua' && log.filter((l) => l.startsWith('haal:https://rdap')).length === 2);
  }
  {
    const { b } = bronnen({ rdap: { 'https://rdap.hostmaster.ua/domain/x.dp.ua': { status: 302, tekst: '', locatie: 'http://rdap.dp.ua/domain/x.dp.ua' } } });
    const u = await controleerBeschikbaarheid('x.dp.ua', b);
    check('RDAP: doorverwijzing naar http → onbekend', u.stand === 'onbekend' && u.reden === 'RDAP_DOORVERWIJZING_ONGELDIG');
  }
  {
    const lus = { status: 302, tekst: '', locatie: 'https://rdap.hostmaster.ua/domain/lus.com.ua' };
    const { b, log } = bronnen({ rdap: { 'https://rdap.hostmaster.ua/domain/lus.com.ua': lus } });
    const u = await controleerBeschikbaarheid('lus.com.ua', b);
    check('RDAP: doorverwijzingslus → na 4 verzoeken onbekend', u.reden === 'RDAP_TE_VEEL_DOORVERWIJZINGEN' && log.filter((l) => l.includes('/domain/')).length === 4);
  }
  {
    const { b } = bronnen({ rdap: { 'https://rdap.hostmaster.ua/domain/regio.dp.ua': { status: 501, tekst: '' } } });
    check('RDAP: 501 → niet_ondersteund', (await controleerBeschikbaarheid('regio.dp.ua', b)).stand === 'niet_ondersteund');
  }
  {
    const { b } = bronnen({});
    const u = await controleerBeschikbaarheid('onbereikbaar.com.ua', b);
    check('RDAP: server onbereikbaar → onbekend, nooit vrij', u.stand === 'onbekend' && u.reden === 'RDAP_ONBEREIKBAAR');
  }
  // .укр en zones zonder IANA-ingang
  {
    const { b, log } = bronnen({});
    const u = await controleerBeschikbaarheid('приклад.укр', b);
    check('.укр: invoer in cyrillisch → punycode', u.domein === 'xn--80aikifvh.xn--j1amh', u.domein);
    check('.укр: geen NS → onbekend (GEEN_RDAP_VOOR_ZONE), geen domeinverzoek', u.stand === 'onbekend' && u.reden === 'GEEN_RDAP_VOOR_ZONE' && !log.some((l) => l.includes('/domain/')));
  }
  {
    const { b } = bronnen({ ns: { 'xn--80aikifvh.xn--j1amh': ['ns1.voorbeeld.укр'] } });
    check('.укр: met NS → bezet', (await controleerBeschikbaarheid('приклад.укр', b)).stand === 'bezet');
  }
  {
    const { b } = bronnen({ ns: { 'voorbeeld.be': 'ETIMEOUT' } });
    const u = await controleerBeschikbaarheid('voorbeeld.be', b);
    check('.be: DNS-storing en geen RDAP → onbekend (DNS_STORING)', u.stand === 'onbekend' && u.reden === 'DNS_STORING');
  }
  // geheugen van 24 uur
  {
    bootstrapWissen();
    let nu = 1_000_000;
    const { b, log } = bronnen({ nu: () => nu, rdap: { 'https://rdap.sidn.nl/domain/a.nl': { status: 404, tekst: NIET_GEVONDEN }, 'https://rdap.sidn.nl/domain/b.nl': { status: 404, tekst: NIET_GEVONDEN } } });
    await controleerBeschikbaarheid('a.nl', b); await controleerBeschikbaarheid('b.nl', b);
    const eerst = log.filter((l) => l === `haal:${IANA_RDAP_DNS}`).length;
    nu += RDAP_BOOTSTRAP_TTL_MS + 1;
    await controleerBeschikbaarheid('a.nl', b);
    check('bootstrap: 24 uur in geheugen, daarna opnieuw geladen', eerst === 1 && log.filter((l) => l === `haal:${IANA_RDAP_DNS}`).length === 2);
  }
  {
    bootstrapWissen();
    const { b } = bronnen({ bootstrap: { status: 503, tekst: '' } });
    const u = await controleerBeschikbaarheid('a.nl', b);
    check('bootstrap onbereikbaar → onbekend', u.stand === 'onbekend' && u.reden === 'RDAP_BOOTSTRAP_ONBEREIKBAAR');
  }
  {
    const { b, log } = bronnen({});
    const u = await controleerBeschikbaarheid('http://kwaad/../', b);
    check('ongeldige invoer → onbekend met code, geen netwerk', u.stand === 'onbekend' && u.bron === 'geen' && !!u.reden && log.length === 0, String(u.reden));
  }

  if (process.env.DOMEIN_001_LIVE === '1') {
    bootstrapWissen();
    const echt = await controleerBeschikbaarheid('google.com.ua', standaardBronnen());
    check('echt: google.com.ua → bezet', echt.stand === 'bezet', `${echt.bron}`);
    const echtR = await controleerBeschikbaarheid('zzqq-niet-bestaand-81723.com.ua', standaardBronnen());
    check('echt: onbestaand .com.ua → vrij via rdap.hostmaster.ua', echtR.stand === 'vrij' && echtR.rdapServer === 'rdap.hostmaster.ua', JSON.stringify(echtR));
    const echtG = await controleerBeschikbaarheid('google.kyiv.ua', standaardBronnen());
    check('echt: google.kyiv.ua → gereserveerd of bezet', echtG.stand === 'gereserveerd' || echtG.stand === 'bezet', JSON.stringify(echtG));
  }

  const mis = resultaten.filter((x) => !x.ok).length;
  console.log(`\n${resultaten.length - mis}/${resultaten.length} geslaagd (domein-001-rdap-ua-ukr)`);
  return mis ? 1 : 0;
}
