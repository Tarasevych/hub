// DOMEIN-001, Віха 4, частина 4.9 — випробування клієнта інтерфейсу DNS: шляхи, повідомлення з причиною для кожного коду
// сервера, різниця «було → стане», розбір бажаних записів, маршрут переліку доменів (підставні джерела й справжня база).
// DOMEIN-001, mijlpaal 4, deel 4.9 — tests van de DNS-client: paden, meldingen per servercode, verschil, gewenste records,
// route voor de domeinlijst (nepbronnen en de echte database). Geen echte aanbieders.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  DNS_API, FOUT_TEKSTEN, foutCode, foutTekst, planUitFout, verschilRijen, gewenstLezen, gewenstTekst, domeinStandKort, rdapTekst,
  maakDnsClient, relatieveNaam, recordWaarde, bronLabel, type PlanUi, type RdapUi,
} from '../../src/domeinen/eigen-domein-dns-client';
import { DNS_PADEN, maakDnsDienst, type DnsBronnen } from '../../backend/eigen-domein-dns';
import { KOPPELING_PADEN, GEHEIM_VELDEN as BACK_GEHEIM, OPEN_VELDEN as BACK_OPEN } from '../../backend/eigen-domein-dns-koppeling';
import { GEHEIM_VELDEN, OPEN_VELDEN, veldNaam, veldVerplicht } from '../../shared/dns-koppeling-velden';
import { EIGEN_API_VERBODEN } from '../../backend/eigen-domein-brug';

const resultaten: Array<{ naam: string; ok: boolean }> = [];
const check = (naam: string, ok: boolean, info = '') => { resultaten.push({ naam, ok }); console.log(`${ok ? 'OK  ' : 'FOUT'} ${naam}${info ? ` — ${info}` : ''}`); };
const uk = (a: string) => a;
const nl = (_a: string, b: string) => b;
const Z = 'voorbeeld.nl';

/** Коди помилок, які сервер DNS справді повертає. · Foutcodes die de DNS-server echt teruggeeft. */
function servercodes(): string[] {
  const bestanden = ['backend/eigen-domein-dns.ts', 'backend/eigen-domein-dns-koppeling.ts', 'backend/eigen-domein-dns-bronnen.ts', 'backend/domein-rdap.ts', 'backend/eigen-domein-stand.ts',
    ...readdirSync('backend/dns-aanbieders').filter((f) => f.endsWith('.ts')).map((f) => join('backend/dns-aanbieders', f))];
  const codes = new Set<string>();
  for (const f of bestanden) {
    const s = readFileSync(f, 'utf8');
    for (const m of s.matchAll(/'((?:DNS|DOMEIN|MOMENTOPNAME|BIND|RDAP|ENVELOP|SLEUTELKLUIS|SUBDOMEIN|STAND_SOORT)_[A-Z_]+|NOT_FOUND|RATE_LIMITED)'/g)) codes.add(m[1]!);
  }
  return [...codes].filter((c) => !/^RDAP_(STAND|BRON)/.test(c));
}

export async function main() {
  // ------------------------------------------------------------------------------------------- A: paden en velden
  const server = { ...DNS_PADEN, koppelingMaken: KOPPELING_PADEN.maken, koppelingIntrekken: KOPPELING_PADEN.intrekken, koppelingStand: KOPPELING_PADEN.stand };
  check('paden: client gelijk aan server', JSON.stringify(Object.entries(DNS_API).sort()) === JSON.stringify(Object.entries(server).sort()));
  check('paden: alle verboden op een eigen domein (ook lijst)', Object.values(DNS_API).every((p) => EIGEN_API_VERBODEN.test(p)));
  check('velden: server gebruikt dezelfde gedeelde lijst', BACK_GEHEIM === GEHEIM_VELDEN && BACK_OPEN === OPEN_VELDEN);
  check('velden: «?» betekent niet verplicht', veldNaam('userName?') === 'userName' && !veldVerplicht('userName?') && veldVerplicht('apiKey'));

  // ------------------------------------------------------------------------------------------- A: meldingen
  const codes = servercodes();
  const zonder = codes.filter((c) => !FOUT_TEKSTEN[c]);
  check('meldingen: elke servercode heeft een eigen tekst', codes.length > 30 && zonder.length === 0, zonder.join(', '));
  const paren = Object.entries(FOUT_TEKSTEN);
  check('meldingen: uk en nl gevuld en verschillend', paren.every(([, [a, b]]) => a.length > 15 && b.length > 15 && a !== b));
  check('meldingen: geen verboden letters', paren.every(([, [a]]) => !/[\u0401\u0451\u042A\u044A\u042B\u044B\u042D\u044D]/.test(a)));
  check('meldingen: uk-tekst is Cyrillisch, nl-tekst niet', paren.every(([, [a, b]]) => /\p{Script=Cyrillic}/u.test(a) && !/\p{Script=Cyrillic}/u.test(b)));
  check('meldingen: onbekende code noemt de code', foutTekst('X_NIEUW', uk).includes('X_NIEUW') && foutTekst('X_NIEUW', nl).includes('X_NIEUW'));
  check('meldingen: wachttijd bij RATE_LIMITED', foutTekst({ message: 'RATE_LIMITED', retryAfter: 42 }, uk).includes('42 с') && foutTekst({ message: 'RATE_LIMITED', retryAfter: 42 }, nl).includes('42 s'));
  check('meldingen: code uit antwoord van ApiError', foutCode({ message: 'HTTP_502', response: { data: { error: 'DNS_AANBIEDER_SLEUTEL_GEWEIGERD' } } }) === 'DNS_AANBIEDER_SLEUTEL_GEWEIGERD');
  check('meldingen: netwerkfout → NETWERK', foutCode(new TypeError('Failed to fetch')) === 'NETWERK' && foutTekst(new TypeError('x'), uk).includes('зв’язку'));
  check('meldingen: sleutel geweigerd noemt de oorzaak', /відхилив ключ/.test(foutTekst('DNS_AANBIEDER_SLEUTEL_GEWEIGERD', uk)) && /weigerde de sleutel/.test(foutTekst('DNS_AANBIEDER_SLEUTEL_GEWEIGERD', nl)));

  // ------------------------------------------------------------------------------------------- A: verschil
  const plan: PlanUi = {
    samenvatting: 's1', ongewijzigd: 3, handmatig: false,
    verwijderen: [{ naam: Z, type: 'A', waarde: '192.0.2.1', ttl: 3600 }, { naam: `oud.${Z}`, type: 'CNAME', waarde: 'elders.nl', ttl: 3600 }],
    toevoegen: [{ naam: Z, type: 'A', waarde: '192.0.2.9', ttl: 300 }, { naam: Z, type: 'MX', waarde: `mail.${Z}`, ttl: 3600, prioriteit: 10 }],
  };
  const v = verschilRijen(plan, Z);
  check('verschil: drie rijen, gewijzigd eerst', v.length === 3 && v[0]!.soort === 'gewijzigd' && v[0]!.naam === '@' && v[0]!.type === 'A');
  check('verschil: was → wordt met TTL', v[0]!.was[0] === '192.0.2.1' && v[0]!.wordt[0] === '192.0.2.9' && v[0]!.ttlWas === 3600 && v[0]!.ttlWordt === 300);
  check('verschil: nieuw MX met prioriteit vooraan', v[1]!.soort === 'nieuw' && v[1]!.wordt[0] === `10 mail.${Z}`);
  check('verschil: weg CNAME met relatieve naam', v[2]!.soort === 'weg' && v[2]!.naam === 'oud' && v[2]!.wordt.length === 0);
  check('verschil: leeg plan → geen rijen', verschilRijen({ toevoegen: [], verwijderen: [] }, Z).length === 0);
  check('relatieveNaam: zonetop, sub, vreemd, punt', relatieveNaam(`${Z}.`, Z) === '@' && relatieveNaam(`www.${Z}`, Z) === 'www' && relatieveNaam('ander.nl', Z) === 'ander.nl');
  check('recordWaarde: A zonder prioriteit', recordWaarde({ type: 'A', waarde: '192.0.2.1', prioriteit: 5 }) === '192.0.2.1');
  check('planUitFout: 409 met plan', planUitFout({ response: { data: { error: 'DNS_PLAN_VEROUDERD', plan } } }) === plan && planUitFout({ response: { data: { error: 'DNS_FOUT' } } }) === null);

  // ------------------------------------------------------------------------------------------- A: gewenste records
  const tekst = ['# opmerking', '@ A 192.0.2.10', 'www CNAME @', 'mail.voorbeeld.nl. A 192.0.2.11 ttl=300', '@ MX 10 mail', '@ TXT "v=spf1 -all"', '', '_sip._tcp SRV 5 10 5060 sip.voorbeeld.nl.'].join('\n');
  const g = gewenstLezen(tekst, Z, uk);
  check('lezen: zes records, geen fouten', g.records.length === 6 && g.fouten.length === 0, JSON.stringify(g.fouten));
  check('lezen: @ is de zonetop, relatief krijgt de zone', g.records[0]!.naam === Z && g.records[1]!.naam === `www.${Z}`);
  check('lezen: absolute naam met punt en ttl=', g.records[2]!.naam === `mail.${Z}` && g.records[2]!.ttl === 300);
  check('lezen: MX en SRV met prioriteit', g.records[3]!.prioriteit === 10 && g.records[3]!.waarde === 'mail' && g.records[5]!.prioriteit === 5 && g.records[5]!.waarde === '10 5060 sip.voorbeeld.nl.');
  check('lezen: TXT zonder aanhalingstekens', g.records[4]!.waarde === 'v=spf1 -all');
  const f = gewenstLezen(['@ A', '@ XYZ 1', 'x A 1 ttl=5', 'ander.nl. A 1', '@ MX mail'].join('\n'), Z, uk);
  check('lezen: elke fout met regelnummer en oorzaak', f.records.length === 0 && f.fouten.length === 5 && f.fouten.every((x, i) => x.regel === i + 1 && x.tekst.startsWith(`Рядок ${i + 1}:`)));
  check('lezen: fout noemt het type en de grens', /«XYZ»/.test(f.fouten[1]!.tekst) && /60–86400/.test(f.fouten[2]!.tekst) && /voorbeeld\.nl/.test(f.fouten[3]!.tekst));
  check('lezen: nl-fout', gewenstLezen('@ XYZ 1', Z, nl).fouten[0]!.tekst.startsWith('Regel 1:'));
  const terug = gewenstLezen(gewenstTekst(g.records, Z), Z, uk);
  check('tekst: heen en terug gelijk', JSON.stringify(terug.records) === JSON.stringify(g.records));

  // ------------------------------------------------------------------------------------------- A: stand en RDAP
  check('stand: actief met aanbieder → naam', domeinStandKort({ status: 'actief', aanbieder: 'desec' }, uk).tekst === 'deSEC');
  check('stand: actief zonder aanbieder → handmatig', domeinStandKort({ status: 'actief', aanbieder: null }, nl).tekst === 'Handmatig');
  check('stand: wacht op TXT en opgeschort', domeinStandKort({ status: 'wacht_op_txt', aanbieder: null }, uk).toon === 'wacht' && domeinStandKort({ status: 'opgeschort_beheer', aanbieder: 'ovh' }, uk).toon === 'fout');
  const stands: RdapUi['stand'][] = ['bezet', 'vrij', 'gereserveerd', 'onbekend', 'niet_ondersteund'];
  check('rdap: elke stand heeft kop en reden', stands.every((s) => { const r = rdapTekst({ domein: Z, stand: s, bron: 'rdap', rdapServer: 'rdap.sidn.nl' }, uk); return r.kop.length > 3 && r.reden.length > 5; }));
  check('rdap: reden met server', rdapTekst({ domein: Z, stand: 'bezet', bron: 'rdap', rdapServer: 'rdap.sidn.nl' }, uk).reden.includes('rdap.sidn.nl'));
  check('rdap: foutcode als reden', rdapTekst({ domein: Z, stand: 'onbekend', bron: 'geen', reden: 'RDAP_ONBEREIKBAAR' }, nl).reden.includes('RDAP-dienst'));
  check('bronLabel: vier bronnen', ['voor_wijziging', 'handmatig', 'bind_import', 'herstel'].every((b) => bronLabel(b, uk) !== b));

  // ------------------------------------------------------------------------------------------- A: client
  const verzoeken: Array<{ url: string; data: Record<string, unknown> }> = [];
  const ctx = { service: 'identity', tabContext: 'tab-1', sourceOrigin: 'https://proef.invalid' };
  const c = maakDnsClient(ctx, async (url, data) => {
    verzoeken.push({ url, data: data as Record<string, unknown> });
    if (url === DNS_API.herstel && (data as { verwacht?: string }).verwacht === '') throw Object.assign(new Error('DNS_PLAN_VEROUDERD'), { status: 409, response: { data: { error: 'DNS_PLAN_VEROUDERD', plan } } });
    if (url === DNS_API.lijst) return { data: { domeinen: [{ id: 'd1' }] } };
    if (url === DNS_API.plan) return { data: { plan } };
    return { data: {} };
  });
  check('client: lijst', (await c.lijst()).length === 1 && verzoeken[0]!.url === DNS_API.lijst && verzoeken[0]!.data.service === 'identity' && verzoeken[0]!.data.tabContext === 'tab-1');
  await c.plan('d1', g.records);
  check('client: plan stuurt domeinId en gewenst', verzoeken[1]!.data.domeinId === 'd1' && Array.isArray(verzoeken[1]!.data.gewenst) && (verzoeken[1]!.data.gewenst as unknown[]).length === 6);
  check('client: herstelvoorbeeld uit 409', (await c.herstelVoorbeeld('d1', 'm1')) === plan);
  await c.koppelingMaken('d1', { aanbieder: 'desec', etiket: 'x', geheim: { token: 't' }, openbareConfig: {}, controleer: true });
  const laatste = verzoeken[verzoeken.length - 1]!;
  check('client: koppeling maken met controle', laatste.url === DNS_API.koppelingMaken && laatste.data.controleer === true && (laatste.data.geheim as { token: string }).token === 't');

  // ------------------------------------------------------------------------------------------- A: route lijst
  const log: string[] = [];
  const nep = (vlag: boolean) => ({
    vlagAan: async () => vlag, rateLimit: async (s: string) => { log.push(s); return { ok: true }; }, audit: async () => {},
    domeinen: async (u: string) => (u === 'u1' ? [{ id: 'd1', domeinAscii: Z, domeinUnicode: Z, status: 'actief', ruimte: 'prive' as const, aanbieder: null, etiket: null }] : []),
  }) as unknown as DnsBronnen;
  check('lijst: vlag uit → 404', (await maakDnsDienst(nep(false)).lijst({ userId: 'u1', body: {} })).status === 404 && log.length === 0);
  const l = await maakDnsDienst(nep(true)).lijst({ userId: 'u1', body: {} });
  check('lijst: vlag aan → eigen domeinen', l.status === 200 && (l.data.domeinen as unknown[]).length === 1 && log.includes('eigen-domein-plan:u1'));
  check('lijst: ander mens → leeg', ((await maakDnsDienst(nep(true)).lijst({ userId: 'u2', body: {} })).data.domeinen as unknown[]).length === 0);

  // ------------------------------------------------------------------------------------------- B: echte database
  if (!process.env.DATABASE_URL) {
    console.log('OVERGESLAGEN B: geen DATABASE_URL');
  } else {
    const { getPool, closePool } = await import('../../server/platform/pg');
    const { pgDnsBronnen } = await import('../../backend/eigen-domein-dns-bronnen');
    const pool = getPool('systeem');
    const ascii = 'dns-ui-proef.nl';
    const userId = 'domein-001-ui-proef';
    await pool.query('DELETE FROM app.eigen_domeinen WHERE user_id = $1', [userId]);
    await pool.query('DELETE FROM app.eigen_domein_dns_koppeling WHERE user_id = $1', [userId]);
    try {
      const echt = pgDnsBronnen();
      check('B: echte vlag eigen-domeinen-v1 staat uit', (await echt.vlagAan()) === false);
      const { rows: [d] } = await pool.query(`INSERT INTO app.eigen_domeinen (user_id, ruimte, domein_ascii, domein_unicode, verificatie_token, status, txt_bevestigd_op) VALUES ($1, 'prive', $2, $2, $3, 'actief', now()) RETURNING id::text AS id`, [userId, ascii, `mr-domein-v1=${'e'.repeat(43)}`]);
      const voor = await echt.domeinen!(userId);
      check('B: domein zonder koppeling → aanbieder null', voor.length === 1 && voor[0]!.id === d.id && voor[0]!.aanbieder === null && voor[0]!.ruimte === 'prive');
      const { rows: [k] } = await pool.query(`INSERT INTO app.eigen_domein_dns_koppeling (user_id, ruimte, aanbieder, etiket, openbare_config, geheim_envelop) VALUES ($1, 'prive', 'desec', 'Мій deSEC', '{}'::jsonb, 'dek1.proef.nep.envelop') RETURNING id::text AS id`, [userId]);
      await pool.query('UPDATE app.eigen_domeinen SET dns_koppeling_id = $1::uuid WHERE id = $2::uuid', [k.id, d.id]);
      const na = await echt.domeinen!(userId);
      check('B: met koppeling → aanbieder en etiket, zonder envelop', na[0]!.aanbieder === 'desec' && na[0]!.etiket === 'Мій deSEC' && !JSON.stringify(na).includes('dek1.'));
      await pool.query('UPDATE app.eigen_domein_dns_koppeling SET ingetrokken_op = now() WHERE id = $1::uuid', [k.id]);
      check('B: ingetrokken koppeling telt niet', (await echt.domeinen!(userId))[0]!.aanbieder === null);
      check('B: ander mens ziet niets', (await echt.domeinen!('domein-001-ui-ander')).length === 0);
    } finally {
      await pool.query('DELETE FROM app.eigen_domeinen WHERE user_id = $1', [userId]);
      await pool.query('DELETE FROM app.eigen_domein_dns_koppeling WHERE user_id = $1', [userId]);
      await closePool();
    }
  }

  const mis = resultaten.filter((x) => !x.ok).length;
  console.log(`\n${resultaten.length - mis}/${resultaten.length} geslaagd (domein-001-dns-ui-model)`);
  return mis ? 1 : 0;
}
