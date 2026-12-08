// DOMEIN-001, Віха 4, частина 4.8 — випробування маршрутів з'єднувача постачальника DNS (створення, відкликання, стан).
// Частина А — підставні джерела; частина Б — справжня база PostgreSQL. Справжніх звернень до постачальників немає.
// DOMEIN-001, mijlpaal 4, deel 4.8 — tests van de koppelingsroutes; deel A met nepbronnen, deel B met de echte database.
import { generateKeyPairSync } from 'node:crypto';
import { KOPPELING_PADEN, GEHEIM_VELDEN, OPEN_VELDEN, eigenDomeinDnsKoppelingRoutes, maakKoppelingDienst, type KoppelingBronnen, type NieuweKoppeling } from '../../backend/eigen-domein-dns-koppeling';
import { EIGEN_API_VERBODEN } from '../../backend/eigen-domein-brug';
import { DNS_AANBIEDERS, DnsFout, type DnsAanbieder } from '../../backend/dns-aanbieders/poort';
import type { DomeinRij } from '../../backend/eigen-domein-dns';
import { ACTIE_LABELS, categorieVan } from '../../shared/beheer-journaal';

const resultaten: Array<{ naam: string; ok: boolean }> = [];
const check = (naam: string, ok: boolean, info = '') => { resultaten.push({ naam, ok }); console.log(`${ok ? 'OK  ' : 'FOUT'} ${naam}${info ? ` — ${info}` : ''}`); };
const DID = '11111111-2222-4333-8444-555555555555';
const DESEC = 'proefsleutel_desec_00000000000';
const PEM = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();

function nep(o: { vlag?: boolean; limietOk?: boolean; kluis?: 'open' | 'dicht' | 'uit'; bestaand?: boolean; aanbieder?: DnsAanbieder | 'fout' } = {}) {
  const log: string[] = [];
  const audits: Array<{ actie: string; details: Record<string, unknown> }> = [];
  const opgeslagen: NieuweKoppeling[] = [];
  const verzegeld: Array<{ id: string; klartekst: string }> = [];
  const uitslagen: Array<{ goed: boolean; code: string }> = [];
  const domein: DomeinRij = { id: DID, userId: 'u1', ruimte: 'prive', domeinAscii: 'voorbeeld.nl', status: 'actief', dnsKoppelingId: o.bestaand ? 'oud' : null };
  let actief: NieuweKoppeling | null = null;
  const b: KoppelingBronnen = {
    vlagAan: async () => o.vlag !== false,
    domein: async (u, id) => (u === 'u1' && id === DID ? domein : null),
    rateLimit: async (s) => { log.push(`limiet:${s}`); return o.limietOk === false ? { ok: false, retryAfter: 42 } : { ok: true }; },
    audit: async (_u, actie, _r, details) => { audits.push({ actie, details }); },
    verzegel: async (_d, id, klartekst) => {
      if (o.kluis === 'dicht') throw Object.assign(new Error('SLEUTELKLUIS_GESLOTEN'), { code: 'SLEUTELKLUIS_GESLOTEN', status: 423 });
      if (o.kluis === 'uit') throw Object.assign(new Error('SLEUTELKLUIS_UIT'), { code: 'SLEUTELKLUIS_UIT', status: 409 });
      verzegeld.push({ id, klartekst }); return `dek1.proef.${id.replace(/-/g, '')}.envelop`;
    },
    opslaan: async (_d, k) => { opgeslagen.push(k); actief = k; },
    intrekken: async () => { const was = !!actief; actief = null; return was; },
    stand: async () => (actief ? { id: actief.id, aanbieder: actief.aanbieder, etiket: actief.etiket, openbareConfig: actief.openbareConfig, laatstGoedOp: null, laatsteFout: '', aangemaaktOp: '2026-11-30T12:00:00.000Z' } : null),
    fabriek: async () => { if (o.aanbieder === 'fout') throw new DnsFout('DNS_AANBIEDER_SLEUTEL_GEWEIGERD', 502); return o.aanbieder ?? null; },
    controleUitslag: async (_d, _id, goed, code) => { uitslagen.push({ goed, code }); },
  };
  return { b, log, audits, opgeslagen, verzegeld, uitslagen };
}
const maak = (b: KoppelingBronnen, body: Record<string, unknown>) => maakKoppelingDienst(b).maken({ userId: 'u1', body: { domeinId: DID, ...body } });

export async function main() {
  // ------------------------------------------------------------------------------------------- A: dienst
  {
    const n = nep();
    const u = await maak(n.b, { aanbieder: 'desec', etiket: 'Мій deSEC', geheim: { token: DESEC } });
    const k = u.data.koppeling as { id: string; aanbieder: string; etiket: string };
    check('maken: deSEC → 200 met id, zonder geheim in het antwoord', u.status === 200 && k.aanbieder === 'desec' && k.etiket === 'Мій deSEC' && !JSON.stringify(u.data).includes(DESEC));
    check('maken: verzegeld met het id van de nieuwe koppeling (AAD)', n.verzegeld.length === 1 && n.verzegeld[0]!.id === k.id && JSON.parse(n.verzegeld[0]!.klartekst).token === DESEC);
    check('maken: opgeslagen envelop is dek1., nooit klare tekst', n.opgeslagen[0]!.geheimEnvelop.startsWith('dek1.') && !n.opgeslagen[0]!.geheimEnvelop.includes(DESEC));
    check('maken: journaal zonder geheim, met aanbieder en domein', n.audits.length === 1 && n.audits[0]!.actie === 'owner.domein.dns.koppeling_gemaakt' && !JSON.stringify(n.audits).includes(DESEC) && n.audits[0]!.details.aanbieder === 'desec');
    check('maken: frequentiegrens per mens', n.log.includes('limiet:domein-dns-koppeling-maken:u1'));
    check('maken: zonder controle geen fabriek en geen controle-uitslag', !('controle' in u.data) && n.uitslagen.length === 0);
  }
  {
    const n = nep();
    check('maken: onbekende aanbieder → 400', (await maak(n.b, { aanbieder: 'godaddy', geheim: { token: DESEC } })).data.error === 'DNS_AANBIEDER_ONBEKEND');
    check('maken: onbekend geheimveld → 400 DNS_GEHEIM_ONGELDIG', (await maak(n.b, { aanbieder: 'desec', geheim: { token: DESEC, extra: 'x' } })).data.error === 'DNS_GEHEIM_ONGELDIG');
    check('maken: ontbrekend verplicht veld → 400', (await maak(n.b, { aanbieder: 'porkbun', geheim: { apikey: `pk1_${'0'.repeat(64)}` } })).data.error === 'DNS_GEHEIM_ONGELDIG');
    check('maken: sleutel met verkeerde vorm (via dezelfde fabriek) → 400 DNS_SLEUTEL_ONGELDIG', (await maak(n.b, { aanbieder: 'desec', geheim: { token: 'kort' } })).data.error === 'DNS_SLEUTEL_ONGELDIG');
    check('maken: onbekend configuratieveld → 400 DNS_CONFIG_ONGELDIG', (await maak(n.b, { aanbieder: 'desec', geheim: { token: DESEC }, openbareConfig: { iets: 'x' } })).data.error === 'DNS_CONFIG_ONGELDIG');
    check('maken: Namecheap zonder clientIp → 400', (await maak(n.b, { aanbieder: 'namecheap', geheim: { apiUser: 'mens', apiKey: '0123456789abcdef0123456789abcdef' } })).data.error === 'DNS_CONFIG_ONGELDIG');
    check('maken: na geweigerde vorm niets verzegeld of opgeslagen', n.verzegeld.length === 0 && n.opgeslagen.length === 0 && n.audits.length === 0);
  }
  {
    const n = nep();
    check('maken: TransIP met PEM (lang veld toegestaan)', (await maak(n.b, { aanbieder: 'transip', geheim: { login: 'mens', privateKey: PEM } })).status === 200);
    check('maken: OVH met eindpunt ca', (await maak(n.b, { aanbieder: 'ovh', geheim: { applicationKey: 'proefAK0000000000', applicationSecret: 'proefAS00000000000000000000000000', consumerKey: 'proefCK00000000000000000000000000' }, openbareConfig: { eindpunt: 'ca' } })).status === 200);
    check('maken: OVH met onbekend eindpunt → 400 DNS_EINDPUNT_ONGELDIG', (await maak(n.b, { aanbieder: 'ovh', geheim: { applicationKey: 'proefAK0000000000', applicationSecret: 'proefAS00000000000000000000000000', consumerKey: 'proefCK00000000000000000000000000' }, openbareConfig: { eindpunt: 'mars' } })).data.error === 'DNS_EINDPUNT_ONGELDIG');
    check('maken: NIC.UA zonder geheim, met namen', (await maak(n.b, { aanbieder: 'nicua', openbareConfig: { namen: ['eigen'] } })).status === 200 && JSON.parse(n.verzegeld.at(-1)!.klartekst) && n.verzegeld.at(-1)!.klartekst === '{}');
    check('maken: Cloudflare met zoneId', (await maak(n.b, { aanbieder: 'cloudflare', geheim: { token: 'proefsleutel_cloudflare_000000000000000' }, openbareConfig: { zoneId: '0123456789abcdef0123456789abcdef' } })).status === 200);
  }
  {
    check('maken: gesloten sleutelkluis → 423 SLEUTELKLUIS_GESLOTEN, niets opgeslagen', await (async () => { const n = nep({ kluis: 'dicht' }); const u = await maak(n.b, { aanbieder: 'desec', geheim: { token: DESEC } }); return u.status === 423 && u.data.error === 'SLEUTELKLUIS_GESLOTEN' && n.opgeslagen.length === 0; })());
    check('maken: sleutelkluis uit → 409 SLEUTELKLUIS_UIT', await (async () => { const n = nep({ kluis: 'uit' }); const u = await maak(n.b, { aanbieder: 'desec', geheim: { token: DESEC } }); return u.status === 409 && u.data.error === 'SLEUTELKLUIS_UIT'; })());
    check('maken: vlag uit → 404', (await maak(nep({ vlag: false }).b, { aanbieder: 'desec', geheim: { token: DESEC } })).status === 404);
    check('maken: frequentiegrens bereikt → 429', (await maak(nep({ limietOk: false }).b, { aanbieder: 'desec', geheim: { token: DESEC } })).status === 429);
    check('maken: onbekend domein → 404', (await maakKoppelingDienst(nep().b).maken({ userId: 'u2', body: { domeinId: DID, aanbieder: 'desec', geheim: { token: DESEC } } })).status === 404);
    const v = nep({ bestaand: true });
    await maak(v.b, { aanbieder: 'desec', geheim: { token: DESEC } });
    check('maken: vervangen van een bestaande koppeling staat in het journaal', v.audits[0]!.details.vervangen === true);
  }
  {
    const goed: DnsAanbieder = { id: 'desec', leesZone: async () => [{ naam: 'voorbeeld.nl', type: 'A', waarde: '192.0.2.1', ttl: 3600 }], pasToe: async () => undefined };
    const n = nep({ aanbieder: goed });
    const u = await maak(n.b, { aanbieder: 'desec', geheim: { token: DESEC }, controleer: true });
    check('controle op verzoek: zone één keer gelezen, uitslag goed', (u.data.controle as { goed: boolean; records: number }).goed === true && (u.data.controle as { records: number }).records === 1 && n.uitslagen[0]!.goed === true);
    const f = nep({ aanbieder: 'fout' });
    const uf = await maak(f.b, { aanbieder: 'desec', geheim: { token: DESEC }, controleer: true });
    check('controle mislukt: koppeling blijft, code bewaard zonder details', uf.status === 200 && (uf.data.controle as { code: string }).code === 'DNS_AANBIEDER_SLEUTEL_GEWEIGERD' && f.uitslagen[0]!.code === 'DNS_AANBIEDER_SLEUTEL_GEWEIGERD' && f.opgeslagen.length === 1);
  }
  {
    const n = nep();
    const d = maakKoppelingDienst(n.b);
    check('stand: zonder koppeling → null', (await d.stand({ userId: 'u1', body: { domeinId: DID } })).data.koppeling === null);
    await maak(n.b, { aanbieder: 'desec', geheim: { token: DESEC } });
    const s = await d.stand({ userId: 'u1', body: { domeinId: DID } });
    check('stand: aanbieder en etiket, zonder geheim of envelop', (s.data.koppeling as { aanbieder: string }).aanbieder === 'desec' && !JSON.stringify(s.data).includes('dek1.') && !JSON.stringify(s.data).includes(DESEC));
    const i = await d.intrekken({ userId: 'u1', body: { domeinId: DID } });
    check('intrekken: 200 en journaal', i.data.ingetrokken === true && n.audits.some((a) => a.actie === 'owner.domein.dns.koppeling_ingetrokken'));
    check('intrekken: tweede keer → ingetrokken=false zonder journaal', (await d.intrekken({ userId: 'u1', body: { domeinId: DID } })).data.ingetrokken === false && n.audits.filter((a) => a.actie === 'owner.domein.dns.koppeling_ingetrokken').length === 1);
  }
  check('velden: elk van de 10 aanbieders heeft geheim- en configuratievelden', DNS_AANBIEDERS.every((a) => Array.isArray(GEHEIM_VELDEN[a]) && Array.isArray(OPEN_VELDEN[a])));
  check('journaal: labels in twee talen en categorie tech', ['owner.domein.dns.koppeling_gemaakt', 'owner.domein.dns.koppeling_ingetrokken'].every((c) => ACTIE_LABELS[c]?.length === 2 && categorieVan(c) === 'tech'));

  // ------------------------------------------------------------------------------------------- A: routes
  {
    let stapOp = 0;
    const deps = (o: { vlag?: boolean; scope?: string; service?: string } = {}) => ({
      requireSession: async () => ({ user: { id: 'u1', status: 'approved' }, service: o.service ?? 'hub', session: o.scope ? { scope: o.scope } : null }),
      sterkeStapOp: async () => { stapOp++; return null; },
      respond: (data: unknown) => ({ status: 200, data }), fail: (m: string, st = 400) => ({ status: st, data: { error: m } }),
      body: (b: unknown) => (b && typeof b === 'object' ? b as Record<string, unknown> : {}), bronnen: () => nep({ vlag: o.vlag }).b,
    });
    const R = eigenDomeinDnsKoppelingRoutes(deps() as never) as Record<string, Array<(c: unknown) => Promise<{ status: number; data: Record<string, unknown> }>>>;
    const voor = stapOp;
    const m = await R[`POST ${KOPPELING_PADEN.maken}`]![0]!({ event: {}, body: { domeinId: DID, aanbieder: 'desec', geheim: { token: DESEC } } });
    check('route maken: sterke bevestiging gevraagd en 200', m.status === 200 && stapOp === voor + 1);
    await R[`POST ${KOPPELING_PADEN.intrekken}`]![0]!({ event: {}, body: { domeinId: DID } });
    check('route intrekken: sterke bevestiging gevraagd', stapOp === voor + 2);
    await R[`POST ${KOPPELING_PADEN.stand}`]![0]!({ event: {}, body: { domeinId: DID } });
    check('route stand: zonder sterke bevestiging', stapOp === voor + 2);
    const uit = eigenDomeinDnsKoppelingRoutes(deps({ vlag: false }) as never) as typeof R;
    check('route: vlag uit → 404 vóór de sterke bevestiging', (await uit[`POST ${KOPPELING_PADEN.maken}`]![0]!({ event: {}, body: {} })).status === 404 && stapOp === voor + 2);
    const eigen = eigenDomeinDnsKoppelingRoutes(deps({ scope: 'eigen_domein' }) as never) as typeof R;
    check('route: sessie van een eigen domein → 404', (await eigen[`POST ${KOPPELING_PADEN.maken}`]![0]!({ event: {}, body: {} })).status === 404);
    const dienst = eigenDomeinDnsKoppelingRoutes(deps({ service: 'mail' }) as never) as typeof R;
    check('route: andere dienst → 403', (await dienst[`POST ${KOPPELING_PADEN.stand}`]![0]!({ event: {}, body: {} })).status === 403);
  }
  check('brug: koppelingspaden verboden op een eigen domein', Object.values(KOPPELING_PADEN).every((p) => EIGEN_API_VERBODEN.test(p)));

  // ------------------------------------------------------------------------------------------- B: echte database
  if (!process.env.DATABASE_URL) {
    console.log('OVERGESLAGEN B: geen DATABASE_URL');
  } else {
    const { getPool, closePool } = await import('../../server/platform/pg');
    const { pgKoppelingBronnen, pgDnsBronnen } = await import('../../backend/eigen-domein-dns-bronnen');
    const pool = getPool('systeem');
    const ascii = 'dns-koppeling-proef.nl';
    const userId = 'domein-001-koppeling-proef';
    await pool.query('DELETE FROM app.eigen_domeinen WHERE domein_ascii = $1', [ascii]);
    await pool.query('DELETE FROM app.eigen_domein_dns_koppeling WHERE user_id = $1', [userId]);
    try {
      const { rows: [d] } = await pool.query(`INSERT INTO app.eigen_domeinen (user_id, ruimte, domein_ascii, domein_unicode, verificatie_token, status, txt_bevestigd_op) VALUES ($1, 'prive', $2, $2, $3, 'actief', now()) RETURNING id::text AS id`, [userId, ascii, `mr-domein-v1=${'d'.repeat(43)}`]);
      const echt = pgKoppelingBronnen();
      const audits: string[] = [];
      check('B: echte vlag eigen-domeinen-v1 staat uit', (await echt.vlagAan()) === false);
      const b: KoppelingBronnen = { ...echt, vlagAan: async () => true, rateLimit: async () => ({ ok: true }), audit: async (_u, a) => { audits.push(a); } };
      // echte sleutelkluis: voor deze proefgebruiker niet ingeschakeld → 409, niets opgeslagen
      const uitKluis = await maakKoppelingDienst(b).maken({ userId, body: { domeinId: d.id, aanbieder: 'desec', geheim: { token: DESEC } } });
      const n0 = Number((await pool.query('SELECT count(*) AS n FROM app.eigen_domein_dns_koppeling WHERE user_id = $1', [userId])).rows[0].n);
      check('B: echte sleutelkluis niet ingeschakeld → 409 SLEUTELKLUIS_UIT, geen rij', uitKluis.status === 409 && uitKluis.data.error === 'SLEUTELKLUIS_UIT' && n0 === 0, JSON.stringify(uitKluis.data));
      // verder met een nep-envelop in dek1.-vorm (de DEK zelf wordt elders getest)
      const bb: KoppelingBronnen = { ...b, verzegel: async (_d, id) => `dek1.proef.${id.replace(/-/g, '')}.envelop` };
      const u1 = await maakKoppelingDienst(bb).maken({ userId, body: { domeinId: d.id, aanbieder: 'desec', etiket: 'eerste', geheim: { token: DESEC } } });
      const id1 = (u1.data.koppeling as { id: string }).id;
      const rij1 = (await pool.query('SELECT aanbieder, etiket, geheim_envelop, ingetrokken_op FROM app.eigen_domein_dns_koppeling WHERE id = $1::uuid', [id1])).rows[0];
      check('B: koppeling opgeslagen met dek1.-envelop, zonder klare sleutel', u1.status === 200 && rij1?.aanbieder === 'desec' && String(rij1.geheim_envelop).startsWith('dek1.') && !String(rij1.geheim_envelop).includes(DESEC) && rij1.ingetrokken_op === null);
      const dom = await pgDnsBronnen().domein(userId, d.id);
      check('B: domein verwijst naar de nieuwe koppeling', dom?.dnsKoppelingId === id1);
      const st = await maakKoppelingDienst(bb).stand({ userId, body: { domeinId: d.id } });
      check('B: stand uit de database zonder envelop', (st.data.koppeling as { id: string; etiket: string })?.id === id1 && (st.data.koppeling as { etiket: string }).etiket === 'eerste' && !JSON.stringify(st.data).includes('dek1.'));
      const u2 = await maakKoppelingDienst(bb).maken({ userId, body: { domeinId: d.id, aanbieder: 'hetzner', etiket: 'tweede', geheim: { token: 'proefsleutelhetzner000000000000000000000000000000000000000000000' } } });
      const id2 = (u2.data.koppeling as { id: string }).id;
      const oud = (await pool.query('SELECT ingetrokken_op FROM app.eigen_domein_dns_koppeling WHERE id = $1::uuid', [id1])).rows[0];
      check('B: nieuwe koppeling trekt de vorige in en neemt het domein over', oud.ingetrokken_op !== null && (await pgDnsBronnen().domein(userId, d.id))?.dnsKoppelingId === id2);
      await echt.controleUitslag(dom!, id2, false, 'DNS_AANBIEDER_SLEUTEL_GEWEIGERD');
      check('B: controle-uitslag als code bewaard', (await pool.query('SELECT laatste_fout FROM app.eigen_domein_dns_koppeling WHERE id = $1::uuid', [id2])).rows[0].laatste_fout === 'DNS_AANBIEDER_SLEUTEL_GEWEIGERD');
      const ander = await maakKoppelingDienst(bb).stand({ userId: 'iemand-anders', body: { domeinId: d.id } });
      check('B: andere mens ziet de koppeling niet (404)', ander.status === 404);
      const i = await maakKoppelingDienst(bb).intrekken({ userId, body: { domeinId: d.id } });
      const na = (await pool.query('SELECT ingetrokken_op FROM app.eigen_domein_dns_koppeling WHERE id = $1::uuid', [id2])).rows[0];
      check('B: intrekken zet ingetrokken_op en maakt het domein los', i.data.ingetrokken === true && na.ingetrokken_op !== null && (await pgDnsBronnen().domein(userId, d.id))?.dnsKoppelingId === null);
      check('B: stand na intrekken → null', (await maakKoppelingDienst(bb).stand({ userId, body: { domeinId: d.id } })).data.koppeling === null);
      check('B: journaal gemaakt ×2, ingetrokken ×1', audits.filter((a) => a === 'owner.domein.dns.koppeling_gemaakt').length === 2 && audits.filter((a) => a === 'owner.domein.dns.koppeling_ingetrokken').length === 1);
    } finally {
      await pool.query('DELETE FROM app.eigen_domeinen WHERE domein_ascii = $1', [ascii]);
      await pool.query('DELETE FROM app.eigen_domein_dns_koppeling WHERE user_id = $1', [userId]);
      await closePool();
    }
  }

  const mis = resultaten.filter((x) => !x.ok).length;
  console.log(`\n${resultaten.length - mis}/${resultaten.length} geslaagd (domein-001-dns-koppeling)`);
  return mis ? 1 : 0;
}
