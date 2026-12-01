// DOMEIN-001, Віха 4, частина 4.1 — випробування єдиного порту DNS, бар'єра 0 євро, конвеєра та ручного режиму BIND.
// DOMEIN-001, mijlpaal 4, deel 4.1 — tests voor de DNS-poort, de grens van 0 euro, de pijplijn en de handmatige BIND-modus.
import { DnsFout, berekenPlan, controleerVerzoek, herstelPlan, normaliseerNaam, normaliseerRecord, splitsTxt, txtUitZone, txtVoorZone, veiligDnsVerzoek, voerPlanUit, zoneAscii, type DnsAanbieder, type DnsRecord, type DnsWijzigingPlan } from '../../backend/dns-aanbieders/poort';
import { HandmatigeAanbieder, zoneBestandLezen, zoneBestandMaken } from '../../backend/dns-aanbieders/bind';

const resultaten: Array<{ naam: string; ok: boolean }> = [];
const check = (naam: string, ok: boolean, info = '') => { resultaten.push({ naam, ok }); console.log(`${ok ? 'OK  ' : 'FOUT'} ${naam}${info ? ` — ${info}` : ''}`); };
const gooit = (f: () => unknown, code: string) => { try { f(); return false; } catch (e) { return e instanceof DnsFout && e.code === code; } };
const Z = 'xn--80a1acn3a.xn--j1amh';

export async function main() {
  // namen
  check('zone: пошта.укр → punycode', zoneAscii('пошта.укр') === Z && zoneAscii('Пошта.УКР.') === Z);
  check('naam: @ en leeg → zone', normaliseerNaam('@', Z) === Z && normaliseerNaam('', 'пошта.укр') === Z);
  check('naam: relatief → volledig', normaliseerNaam('www', Z) === `www.${Z}`);
  check('naam: absoluut met punt', normaliseerNaam(`mail.${Z}.`, Z) === `mail.${Z}`);
  check('naam: cyrillisch label → punycode', normaliseerNaam('пошта', 'voorbeeld.nl') === 'xn--80a1acn3a.voorbeeld.nl');
  check('naam: _dmarc en joker', normaliseerNaam('_dmarc', 'voorbeeld.nl') === '_dmarc.voorbeeld.nl' && normaliseerNaam('*.x', 'voorbeeld.nl') === '*.x.voorbeeld.nl');
  check('naam: buiten de zone → fout', gooit(() => normaliseerNaam('kwaad.example.', 'voorbeeld.nl'), 'DNS_NAAM_BUITEN_ZONE'));
  check('naam: ongeldige tekens → fout', gooit(() => normaliseerNaam('a b', 'voorbeeld.nl'), 'DNS_NAAM_ONGELDIG'));

  // TXT
  const lang = 'v=DKIM1; k=rsa; p=' + 'A'.repeat(580);
  const delen = splitsTxt(lang);
  check('TXT: 598 ASCII → 255 + 255 + 88', delen.length === 3 && delen[0].length === 255 && delen.join('') === lang);
  const kyr = 'ї'.repeat(200);
  const kd = splitsTxt(kyr);
  check('TXT: cyrillisch (2 octetten) niet midden in een teken gebroken', kd.every((d) => Buffer.byteLength(d) <= 255) && kd.join('') === kyr && Buffer.byteLength(kd[0]) === 254);
  check('TXT: leeg → één leeg deel', splitsTxt('').length === 1);
  const metLapk = 'a"b\\c';
  check('TXT: aanhalingstekens en backslash heen en terug', txtUitZone(txtVoorZone(metLapk)) === metLapk && txtUitZone(txtVoorZone(lang)) === lang);

  // records
  const cname = normaliseerRecord({ naam: 'www', type: 'cname', waarde: 'Doel.Example.COM.', ttl: 5 }, 'voorbeeld.nl');
  check('record: CNAME kleine letters, zonder eindpunt, TTL ≥ 60', cname.type === 'CNAME' && cname.waarde === 'doel.example.com' && cname.ttl === 60);
  check('record: MX met prioriteit', normaliseerRecord({ naam: '@', type: 'MX', waarde: 'mx.voorbeeld.nl.', prioriteit: 5 }, 'voorbeeld.nl').prioriteit === 5);
  check('record: ongeldig A → fout', gooit(() => normaliseerRecord({ naam: '@', type: 'A', waarde: '999.1.1.1' }, 'voorbeeld.nl'), 'DNS_WAARDE_ONGELDIG'));
  check('record: onbekend type → fout', gooit(() => normaliseerRecord({ naam: '@', type: 'HINFO', waarde: 'x' }, 'voorbeeld.nl'), 'DNS_TYPE_ONGELDIG'));

  // plan
  const zn = 'voorbeeld.nl';
  const r = (naam: string, type: string, waarde: string, ttl = 3600, prioriteit?: number) => normaliseerRecord({ naam, type, waarde, ttl, prioriteit }, zn);
  const huidig = [r('@', 'A', '192.0.2.1'), r('@', 'MX', 'mx.ander.nl', 3600, 10), r('@', 'TXT', 'v=spf1 -all'), r('www', 'CNAME', 'oud.voorbeeld.nl')];
  const gewenst = [r('@', 'A', '192.0.2.1'), r('www', 'CNAME', 'nieuw.voorbeeld.nl'), r('_dmarc', 'TXT', 'v=DMARC1; p=none')];
  const plan = berekenPlan(huidig, gewenst);
  check('plan: alleen beheerde paren — MX en SPF van een ander blijven', !plan.verwijderen.some((x) => x.type === 'MX' || x.type === 'TXT'));
  check('plan: CNAME vervangen, DMARC toegevoegd, A ongewijzigd', plan.verwijderen.length === 1 && plan.verwijderen[0].waarde === 'oud.voorbeeld.nl' && plan.toevoegen.length === 2 && plan.ongewijzigd === 1 && plan.samenvatting === '+2 −1 =1');
  const ttlPlan = berekenPlan(huidig, [r('@', 'A', '192.0.2.1', 600)]);
  check('plan: andere TTL → verwijderen + toevoegen', ttlPlan.verwijderen.length === 1 && ttlPlan.toevoegen.length === 1);
  check('plan: dubbele gewenste records één keer', berekenPlan([], [r('@', 'A', '192.0.2.9'), r('@', 'A', '192.0.2.9')]).toevoegen.length === 1);
  const hp = herstelPlan([...huidig, r('extra', 'A', '192.0.2.7')], huidig);
  check('herstel: alles terug zoals in de momentopname', hp.verwijderen.length === 1 && hp.verwijderen[0].naam === 'extra.voorbeeld.nl' && hp.toevoegen.length === 0);

  // grens van 0 euro
  const zoneId = 'a'.repeat(32);
  const mag = (a: Parameters<typeof controleerVerzoek>[0], m: string, u: string, b = '') => { try { controleerVerzoek(a, m, u, b); return true; } catch { return false; } };
  check('0 €: Cloudflare dns_records lezen en batch schrijven toegestaan', mag('cloudflare', 'GET', `https://api.cloudflare.com/client/v4/zones/${zoneId}/dns_records`) && mag('cloudflare', 'POST', `https://api.cloudflare.com/client/v4/zones/${zoneId}/dns_records/batch`));
  for (const [a, m, u] of [
    ['cloudflare', 'POST', 'https://api.cloudflare.com/client/v4/accounts/x/registrar/domains/voorbeeld.nl'],
    ['cloudflare', 'GET', 'https://api.cloudflare.com/client/v4/user/subscriptions'],
    ['transip', 'POST', 'https://api.transip.nl/v6/domains'],
    ['transip', 'GET', 'https://api.transip.nl/v6/invoices'],
    ['transip', 'POST', 'https://api.transip.nl/v6/vps'],
    ['admtools', 'POST', 'https://adm.tools/action/domain/register/'],
    ['admtools', 'POST', 'https://adm.tools/action/dns/order/bill/'],
    ['porkbun', 'POST', 'https://api.porkbun.com/api/json/v3/domain/create/voorbeeld.nl'],
    ['porkbun', 'POST', 'https://api.porkbun.com/api/json/v3/ssl/retrieve/voorbeeld.nl'],
    ['hetzner', 'POST', 'https://api.hetzner.cloud/v1/servers'],
    ['ovh', 'POST', 'https://eu.api.ovh.com/1.0/order/cart'],
    ['ovh', 'GET', 'https://eu.api.ovh.com/1.0/me/bill'],
    ['digitalocean', 'POST', 'https://api.digitalocean.com/v2/droplets'],
    ['nicua', 'GET', 'https://api.nic.ua/dns/voorbeeld.ua'],
    ['desec', 'GET', 'http://desec.io/api/v1/domains/voorbeeld.nl/rrsets/'],
    ['desec', 'GET', 'https://desec.io:8443/api/v1/domains/voorbeeld.nl/rrsets/'],
    ['desec', 'GET', 'https://kwaad.example/api/v1/domains/voorbeeld.nl/rrsets/'],
    ['digitalocean', 'DELETE', 'https://api.digitalocean.com/v2/domains/voorbeeld.nl'],
  ] as const) check(`0 €: geweigerd ${a} ${m} ${new URL(u).host}${new URL(u).pathname}`, gooit(() => controleerVerzoek(a, m, u), 'BETAALDE_ACTIE_GEBLOKKEERD'));
  check('0 €: Namecheap alleen dns.getHosts/setHosts/getList', mag('namecheap', 'POST', 'https://api.namecheap.com/xml.response?Command=namecheap.domains.dns.setHosts')
    && !mag('namecheap', 'POST', 'https://api.namecheap.com/xml.response?Command=namecheap.domains.create') && !mag('namecheap', 'POST', 'https://api.namecheap.com/xml.response', 'Command=namecheap.domains.renew'));
  check('0 €: deSEC, OVH refresh, DigitalOcean records, Porkbun edit toegestaan', mag('desec', 'PATCH', 'https://desec.io/api/v1/domains/voorbeeld.nl/rrsets/') && mag('ovh', 'POST', 'https://eu.api.ovh.com/1.0/domain/zone/voorbeeld.nl/refresh')
    && mag('digitalocean', 'PUT', 'https://api.digitalocean.com/v2/domains/voorbeeld.nl/records/12') && mag('porkbun', 'POST', 'https://api.porkbun.com/api/json/v3/dns/edit/voorbeeld.nl/123'));
  let gebeld = 0;
  const nepFetch = async () => { gebeld++; return { status: 200, text: async () => '{}' }; };
  let geblokt = false;
  try { await veiligDnsVerzoek('digitalocean', 'https://api.digitalocean.com/v2/droplets', { method: 'POST' }, nepFetch); } catch (e) { geblokt = (e as DnsFout).code === 'BETAALDE_ACTIE_GEBLOKKEERD'; }
  check('0 €: geweigerd verzoek bereikt het netwerk niet', geblokt && gebeld === 0);
  await veiligDnsVerzoek('digitalocean', 'https://api.digitalocean.com/v2/domains/voorbeeld.nl/records', { method: 'GET' }, nepFetch);
  check('0 €: toegestaan verzoek gaat door', gebeld === 1);

  // pijplijn
  const log: string[] = [];
  const nep = (start: DnsRecord[], { faaltSchrijven = false } = {}): DnsAanbieder & { zone: DnsRecord[] } => {
    const o = { id: 'desec' as const, zone: start.map((x) => ({ ...x })),
      async leesZone() { log.push('lees'); return o.zone.map((x) => ({ ...x })); },
      async pasToe(_z: string, p: DnsWijzigingPlan) { log.push('schrijf'); if (faaltSchrijven) return; const weg = new Set(p.verwijderen.map((x) => JSON.stringify([x.naam, x.type, x.waarde]))); o.zone = [...o.zone.filter((x) => !weg.has(JSON.stringify([x.naam, x.type, x.waarde]))), ...p.toevoegen]; } };
    return o;
  };
  const a1 = nep(huidig);
  const uit = await voerPlanUit({ aanbieder: a1, zone: zn, gewenst, momentopname: async () => { log.push('momentopname'); return 'm1'; } });
  check('pijplijn: lees → momentopname → schrijf → lees (controle)', log.join(',') === 'lees,momentopname,schrijf,lees', log.join(','));
  check('pijplijn: toegepast en gecontroleerd', uit.toegepast && uit.gecontroleerd && uit.momentopnameId === 'm1' && a1.zone.some((x) => x.naam === '_dmarc.voorbeeld.nl'));
  log.length = 0;
  const a2 = nep(huidig);
  let fout = '';
  try { await voerPlanUit({ aanbieder: a2, zone: zn, gewenst, momentopname: async () => { throw new Error('db weg'); } }); } catch (e) { fout = (e as DnsFout).code; }
  check('pijplijn: zonder momentopname geen schrijfactie', fout === 'DNS_MOMENTOPNAME_MISLUKT' && !log.includes('schrijf'));
  log.length = 0;
  const vb = await voerPlanUit({ aanbieder: nep(huidig), zone: zn, gewenst, alleenVoorbeeld: true, momentopname: async () => 'x' });
  check('pijplijn: alleen voorbeeld — niets geschreven, plan zichtbaar', !vb.toegepast && vb.plan.toevoegen.length === 2 && !log.includes('schrijf'));
  const a3 = nep(huidig, { faaltSchrijven: true });
  const stil = await voerPlanUit({ aanbieder: a3, zone: zn, gewenst, momentopname: async () => 'm3' });
  check('pijplijn: aanbieder schreef niets → controle meldt ontbrekende records', stil.toegepast && !stil.gecontroleerd && stil.ontbrekend.length === 2);
  const niets = await voerPlanUit({ aanbieder: nep(gewenst), zone: zn, gewenst, momentopname: async () => { throw new Error('mag niet'); } });
  check('pijplijn: geen verschil → geen momentopname, niets te doen', !niets.toegepast && niets.gecontroleerd);

  // BIND
  const recs = [...huidig, r('_dmarc', 'TXT', 'v=DMARC1; p=none'), r('sel._domainkey', 'TXT', lang), r('_sip._tcp', 'SRV', '5 5060 sip.voorbeeld.nl', 3600, 10), r('пошта', 'CNAME', 'mail.voorbeeld.nl')];
  const tekst = zoneBestandMaken(zn, recs);
  check('BIND: $ORIGIN en $TTL bovenaan', tekst.startsWith('$ORIGIN voorbeeld.nl.\n$TTL 3600\n'));
  check('BIND: lange DKIM in stukken tussen aanhalingstekens', /sel\._domainkey\t3600\tIN\tTXT\t"v=DKIM1[^"]*" "A+" "A+"/.test(tekst));
  const terug = zoneBestandLezen(tekst, zn);
  const sl = (l: DnsRecord[]) => l.map((x) => `${x.naam}|${x.type}|${x.prioriteit ?? ''}|${x.waarde}|${x.ttl}`).sort().join('\n');
  check('BIND: maken → lezen geeft dezelfde records', sl(terug.records) === sl(recs) && terug.overgeslagen === 0);
  const handgeschreven = [
    '$ORIGIN voorbeeld.nl.', '$TTL 600', '@ IN SOA ns1.voorbeeld.nl. beheer.voorbeeld.nl. ( 2026113001 ; serie', '  3600 900 1209600 300 )',
    '@ IN A 192.0.2.1 ; hoofdadres', '  IN AAAA 2001:DB8::1', 'www 300 IN CNAME @', 'mail IN MX 10 mx1.ander.nl.', 'alias IN CNAME www', 'srv._tcp IN SRV 1 2 443 doel',
    'dkim IN TXT ( "deel een" ', '  "deel twee" )', 'buiten.ander.nl. IN A 192.0.2.5', '$INCLUDE ander.bestand',
  ].join('\n');
  const h = zoneBestandLezen(handgeschreven, zn);
  const vind = (naam: string, type: string) => h.records.find((x) => x.naam === naam && x.type === type);
  check('BIND lezen: SOA overgeslagen, naam erft van vorige regel (AAAA op @)', vind('voorbeeld.nl', 'AAAA')?.waarde === '2001:db8::1' && vind('voorbeeld.nl', 'AAAA')?.ttl === 600);
  check('BIND lezen: haakjes over regels en commentaar', vind('dkim.voorbeeld.nl', 'TXT')?.waarde === 'deel eendeel twee');
  check('BIND lezen: TTL per record, CNAME naar @', vind('www.voorbeeld.nl', 'CNAME')?.ttl === 300 && vind('www.voorbeeld.nl', 'CNAME')?.waarde === 'voorbeeld.nl', String(vind('www.voorbeeld.nl', 'CNAME')?.waarde));
  check('BIND lezen: relatieve doelen aangevuld met $ORIGIN', vind('alias.voorbeeld.nl', 'CNAME')?.waarde === 'www.voorbeeld.nl' && vind('srv._tcp.voorbeeld.nl', 'SRV')?.waarde === '2 443 doel.voorbeeld.nl' && vind('mail.voorbeeld.nl', 'MX')?.waarde === 'mx1.ander.nl', String(vind('srv._tcp.voorbeeld.nl', 'SRV')?.waarde));
  check('BIND lezen: buiten de zone en $INCLUDE overgeslagen (3 met SOA)', h.overgeslagen === 3 && !h.records.some((x) => x.naam.endsWith('ander.nl')), String(h.overgeslagen));

  // handmatige modus via dezelfde pijplijn
  const hand = new HandmatigeAanbieder(huidig);
  const hu = await voerPlanUit({ aanbieder: hand, zone: zn, gewenst, momentopname: async () => 'mh' });
  check('handmatig: kaarten met relatieve naam en volledige doelen', hand.kaarten.length === 3 && hand.kaarten.some((k) => k.actie === 'toevoegen' && k.naamRelatief === '_dmarc' && k.type === 'TXT')
    && hand.kaarten.some((k) => k.actie === 'verwijderen' && k.naamRelatief === 'www' && k.waarde === 'oud.voorbeeld.nl.'));
  check('handmatig: controle wacht op de mens (ontbrekend = toe te voegen)', hu.toegepast && !hu.gecontroleerd && hu.ontbrekend.length === 2);

  const mis = resultaten.filter((x) => !x.ok).length;
  console.log(`\n${resultaten.length - mis}/${resultaten.length} geslaagd (domein-001-dns-poort)`);
  return mis ? 1 : 0;
}
