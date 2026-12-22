// DOMEIN-001, Віха 3, частина 3.2 — обмін квитка на власному домені, сеанс, вихід і шлях 404/421 у server/start.ts.
// DOMEIN-001, mijlpaal 3, deel 3.2 — inwisselen op het eigen domein, sessie, afmelden en het pad 404/421 in server/start.ts.
// Частина А — підставні залежності; частина Б — справжня база (DATABASE_URL); частина В — справжній HTTP-сервер.
// Deel A — nepbronnen; deel B — echte database; deel C — echte HTTP-server.
import { request } from 'node:http';
import type { AddressInfo } from 'node:net';
import { domainToASCII } from 'node:url';
import {
  AANMELDEN_PADEN, EIGEN_SESSIE_COOKIE, PKCE_COOKIE, databaseAanmeldBronnen, eigenDomeinApiAntwoord, kaartjeUitgeven, nieuwKaartje,
  pkceChallenge, pkceSleutel, uaHash, type AanmeldBronnen, type EigenSessieRecord, type HostContext, type IngewisseldKaartje,
} from '../../backend/eigen-domein-aanmelden';
import { agentRouteVerboden } from '../../backend/agent-namens';
import { categorieVan, ACTIE_LABELS } from '../../shared/beheer-journaal';

const resultaten: Array<{ naam: string; ok: boolean }> = [];
const check = (naam: string, ok: boolean, info = '') => { resultaten.push({ naam, ok }); console.log(`${ok ? 'OK  ' : 'FOUT'} ${naam}${info ? ` — ${info}` : ''}`); };
const SLEUTEL = 'k'.repeat(40);
const UA = 'Mozilla/5.0 (test)';
const basis = domainToASCII('мійпростір.укр');
const ctxA: HostContext = { host: basis, domeinId: '11111111-1111-4111-8111-111111111111', userId: 'u1', basisAscii: basis, modus: 'A' };
const cookieUit = (setCookie: string | string[] | undefined, naam: string) => {
  for (const c of [setCookie ?? []].flat()) { const [paar] = c.split(';'); const i = paar.indexOf('='); if (paar.slice(0, i) === naam) return paar.slice(i + 1); }
  return '';
};

function nepBronnen() {
  const kaartjes = new Map<string, IngewisseldKaartje & { gebruikt: boolean; verloopt: number }>();
  const sessies = new Map<string, EigenSessieRecord>();
  const audit: string[] = [];
  let epoch = { epoch: 0, updatedAt: 0 };
  let nu = 1_800_000_000_000;
  const b: AanmeldBronnen = {
    sleutel: () => pkceSleutel({ EIGEN_DOMEIN_PKCE_SLEUTEL_V1: SLEUTEL }),
    kaartjeInwisselen: async (hash, host) => {
      const k = kaartjes.get(hash);
      if (!k || k.gebruikt || k.verloopt <= nu || k.host_ascii !== host) return null;
      k.gebruikt = true;
      return k;
    },
    gebruiker: async (id) => (id === 'u1' || id === 'u2' ? { status: 'approved' } : null),
    intrekking: async () => epoch,
    sessieMaken: async (r) => { const id = `s${sessies.size + 1}`; sessies.set(id, r); return id; },
    sessieLezen: async (id) => sessies.get(id) ?? null,
    sessieIntrekken: async (id, r) => { sessies.set(id, { ...r, revokedAt: nu }); },
    audit: async (_u, actie, res, d) => { audit.push(`${actie}:${res}:${String(d.reden ?? '')}`); },
    nu: () => nu,
  };
  return {
    b, kaartjes, sessies, audit,
    zetNu: (x: number) => { nu = x; }, nuNu: () => nu,
    zetEpoch: (e: typeof epoch) => { epoch = e; },
    geefKaartje: (o: { challenge: string; state: string; host?: string; ua?: string; userId?: string; domeinId?: string; grant?: string }) => {
      const k = nieuwKaartje();
      kaartjes.set(k.hash, { user_id: o.userId ?? 'u1', domein_id: o.domeinId ?? ctxA.domeinId, host_ascii: o.host ?? ctxA.host, pkce_challenge: o.challenge, state_waarde: o.state, ua_hash: uaHash(o.ua ?? UA), grant_ref: o.grant ?? 'grant-1234567', auth_methode: 'passkey', aangemaakt_op: nu, gebruikt: false, verloopt: nu + 60_000 });
      return k.kaartje;
    },
  };
}

async function startFase(n: ReturnType<typeof nepBronnen>, ctx = ctxA, terug = '/hmara') {
  const a = await eigenDomeinApiAntwoord({ methode: 'GET', pad: AANMELDEN_PADEN.start, zoek: new URLSearchParams({ terug }), headers: { 'user-agent': UA }, ctx }, n.b);
  const loc = new URL(String(a.headers.Location || 'https://x.invalid/'));
  return { a, pkce: cookieUit(a.headers['Set-Cookie'], PKCE_COOKIE), state: loc.searchParams.get('state') || '', challenge: loc.searchParams.get('challenge') || '', loc };
}
const wissel = (n: ReturnType<typeof nepBronnen>, pkce: string, kaartje: string, state: string, o: { ua?: string; ctx?: HostContext } = {}) =>
  eigenDomeinApiAntwoord({ methode: 'GET', pad: AANMELDEN_PADEN.wissel, zoek: new URLSearchParams({ kaartje, state }), headers: { cookie: `${PKCE_COOKIE}=${pkce}`, 'user-agent': o.ua ?? UA }, ctx: o.ctx ?? ctxA }, n.b);

export async function main() {
  // ------------------------------------------------------------------ A: nepbronnen
  {
    const n = nepBronnen();
    const s = await startFase(n);
    check('A start: 303 naar id.tarasevych.com/toegang met domein, state en challenge', s.a.status === 303 && s.loc.origin === 'https://id.tarasevych.com' && s.loc.pathname === '/toegang' && s.loc.searchParams.get('domein_overdracht') === basis && s.state.length === 22 && s.challenge.length === 43);
    check('A start: __Host-cookie gezet, geen verifier in de URL', s.pkce.startsWith('v1.') && !s.loc.toString().includes(s.pkce));
    const kaartje = n.geefKaartje({ challenge: s.challenge, state: s.state });
    const w = await wissel(n, s.pkce, kaartje, s.state);
    const sessieCookie = cookieUit(w.headers['Set-Cookie'], EIGEN_SESSIE_COOKIE);
    const setc = [w.headers['Set-Cookie'] ?? []].flat().join(' | ');
    check('A wissel: 303 naar het terugpad', w.status === 303 && w.headers.Location === '/hmara', `${w.status} ${w.body}`);
    check('A wissel: sessiecookie met Domain=<basis> (modus A), PKCE-cookie gewist', /^s1\.[A-Za-z0-9_-]{43}$/.test(sessieCookie) && setc.includes(`Domain=${basis}`) && setc.includes(`${PKCE_COOKIE}=; Path=/; Max-Age=0`));
    const rec = n.sessies.get('s1')!;
    check('A sessie: scope eigen_domein, dezelfde grantId, eigen origin, geen token in klare tekst', rec.scope === 'eigen_domein' && rec.grantId === 'grant-1234567' && rec.sourceOrigin === `https://${basis}` && !JSON.stringify(rec).includes(sessieCookie.split('.')[1]));
    check('A audit: gewisseld', n.audit.includes('owner.domein.aanmelden.gewisseld:success:'));
    const w2 = await wissel(n, s.pkce, kaartje, s.state);
    check('A hergebruik van hetzelfde kaartje → 401', w2.status === 401 && JSON.parse(w2.body).reasonCode === 'KAARTJE_ONGELDIG');

    // status
    const st = (cookie: string, ctx = ctxA) => eigenDomeinApiAntwoord({ methode: 'GET', pad: AANMELDEN_PADEN.status, zoek: new URLSearchParams(), headers: { cookie }, ctx }, n.b).then((a) => JSON.parse(a.body));
    check('A status: met sessiecookie → aangemeld', (await st(`${EIGEN_SESSIE_COOKIE}=${sessieCookie}`)).aangemeld === true);
    check('A status: zonder cookie → niet aangemeld', (await st('')).aangemeld === false);
    const sub = domainToASCII('пошта.мійпростір.укр');
    check('A status: modus A — ook geldig op een subdomein van dezelfde basis', (await st(`${EIGEN_SESSIE_COOKIE}=${sessieCookie}`, { ...ctxA, host: sub })).aangemeld === true);
    check('A status: ander domein-id → niet aangemeld', (await st(`${EIGEN_SESSIE_COOKIE}=${sessieCookie}`, { ...ctxA, domeinId: '22222222-2222-4222-8222-222222222222' })).aangemeld === false);
    check('A status: vervalst token → niet aangemeld', (await st(`${EIGEN_SESSIE_COOKIE}=s1.${'A'.repeat(43)}`)).aangemeld === false);
    n.zetEpoch({ epoch: 1, updatedAt: n.nuNu() });
    check('A status: na «overal afmelden» (epoch omhoog) → niet aangemeld', (await st(`${EIGEN_SESSIE_COOKIE}=${sessieCookie}`)).aangemeld === false);
    n.zetEpoch({ epoch: 0, updatedAt: 0 });

    // afmelden
    const uit = (origin: string) => eigenDomeinApiAntwoord({ methode: 'POST', pad: AANMELDEN_PADEN.uit, zoek: new URLSearchParams(), headers: { cookie: `${EIGEN_SESSIE_COOKIE}=${sessieCookie}`, ...(origin ? { origin } : {}) }, ctx: ctxA }, n.b);
    check('A afmelden: vreemde Origin → 403', (await uit('https://kwaad.example')).status === 403 && (await uit('')).status === 403);
    const u = await uit(`https://${basis}`);
    check('A afmelden: eigen Origin → 200, cookie gewist, sessie ingetrokken', u.status === 200 && [u.headers['Set-Cookie']].flat().join('').includes('Max-Age=0') && Boolean(n.sessies.get('s1')?.revokedAt));
    check('A status na afmelden → niet aangemeld', (await st(`${EIGEN_SESSIE_COOKIE}=${sessieCookie}`)).aangemeld === false);
  }
  {
    const n = nepBronnen();
    // login-CSRF: aanvaller start zelf, krijgt zijn kaartje, schuift de wissel-link onder bij het slachtoffer (andere PKCE-cookie)
    const aanvaller = await startFase(n);
    const slachtoffer = await startFase(n);
    const k = n.geefKaartje({ challenge: aanvaller.challenge, state: aanvaller.state, userId: 'u1' });
    const w = await wissel(n, slachtoffer.pkce, k, aanvaller.state);
    check('A login-CSRF: ondergeschoven kaartje in een andere browser → 401, geen sessie', w.status === 401 && n.sessies.size === 0, w.body);
    const s = await startFase(n);
    const k2 = n.geefKaartje({ challenge: s.challenge, state: s.state });
    check('A ander apparaat (User-Agent) → 401 KAARTJE_APPARAAT', JSON.parse((await wissel(n, s.pkce, k2, s.state, { ua: 'ander' })).body).reasonCode === 'KAARTJE_APPARAAT');
    const s3 = await startFase(n);
    const k3 = n.geefKaartje({ challenge: s3.challenge, state: s3.state });
    n.zetNu(n.nuNu() + 61_000);
    check('A kaartje ouder dan 60 s → 401', (await wissel(n, s3.pkce, k3, s3.state)).status === 401);
    const s4 = await startFase(n);
    const k4 = n.geefKaartje({ challenge: s4.challenge, state: s4.state, userId: 'u2' });
    check('A kaartje van iemand anders dan de eigenaar van het domein → 401 KAARTJE_EIGENAAR', JSON.parse((await wissel(n, s4.pkce, k4, s4.state)).body).reasonCode === 'KAARTJE_EIGENAAR');
    const s5 = await startFase(n);
    const k5 = n.geefKaartje({ challenge: s5.challenge, state: s5.state });
    n.zetEpoch({ epoch: 2, updatedAt: n.nuNu() });
    check('A kaartje van vóór «overal afmelden» → 401 KAARTJE_INGETROKKEN', JSON.parse((await wissel(n, s5.pkce, k5, s5.state)).body).reasonCode === 'KAARTJE_INGETROKKEN');
    n.zetEpoch({ epoch: 0, updatedAt: 0 });
    const s6 = await startFase(n);
    n.zetNu(n.nuNu() + 600_001);
    const k6 = n.geefKaartje({ challenge: s6.challenge, state: s6.state });
    check('A PKCE-cookie ouder dan 10 min → 400 PKCE_VERLOPEN', JSON.parse((await wissel(n, s6.pkce, k6, s6.state)).body).reasonCode === 'PKCE_VERLOPEN');
    const ctxB: HostContext = { ...ctxA, modus: 'B' };
    const s7 = await startFase(n, ctxB, '//kwaad.example');
    const k7 = n.geefKaartje({ challenge: s7.challenge, state: s7.state });
    const w7 = await wissel(n, s7.pkce, k7, s7.state, { ctx: ctxB });
    check('A modus B: sessiecookie zonder Domain; open doorsturing naar ander domein onmogelijk (→ /)', w7.status === 303 && w7.headers.Location === '/' && ![w7.headers['Set-Cookie']].flat().join(' ').includes('Domain='));
    const zonder: AanmeldBronnen = { ...n.b, sleutel: () => null };
    check('A zonder servergeheim → 503', (await eigenDomeinApiAntwoord({ methode: 'GET', pad: AANMELDEN_PADEN.start, zoek: new URLSearchParams(), headers: {}, ctx: ctxA }, zonder)).status === 503);
    check('A onbekend /api-pad → 404 JSON', (await eigenDomeinApiAntwoord({ methode: 'GET', pad: '/api/owner/mail/berichten', zoek: new URLSearchParams(), headers: {}, ctx: ctxA }, n.b)).status === 404);
    check('A verkeerde methode → 405', (await eigenDomeinApiAntwoord({ methode: 'POST', pad: AANMELDEN_PADEN.start, zoek: new URLSearchParams(), headers: {}, ctx: ctxA }, n.b)).status === 405);
  }
  check('A agent mag geen kaartje aanvragen (AGENT_VERBODEN)', agentRouteVerboden(`POST ${AANMELDEN_PADEN.kaartje}`));
  check('A meldingen: 4 codes met uk/nl-label in categorie toegang', ['kaartje', 'gewisseld', 'geweigerd', 'afgemeld'].every((x) => categorieVan(`owner.domein.aanmelden.${x}`) === 'toegang' && Array.isArray(ACTIE_LABELS[`owner.domein.aanmelden.${x}`])));

  // ------------------------------------------------------------------ B: echte database
  if (!process.env.DATABASE_URL) {
    console.log('OVERGESLAGEN deel B: geen DATABASE_URL');
  } else {
    const { getPool, closePool } = await import('../../server/platform/pg');
    const { db } = await import('../../server/platform');
    const pool = getPool('systeem');
    const ascii = domainToASCII('вхід-перевірка.укр');
    const TOKEN = `mr-domein-v1=${'d'.repeat(43)}`;
    await pool.query('DELETE FROM app.eigen_domeinen WHERE domein_ascii = $1', [ascii]);
    let userId = '';
    try {
      const [uid] = await db.add('users', [{ email: 'domein-test@voorbeeld.nl', name: 'Тест', role: 'user', status: 'approved' }]);
      userId = String(uid);
      await pool.query("UPDATE app.feature_flags SET aan = false WHERE sleutel = 'eigen-domeinen-v1'");
      const body = { host: ascii, state: 'S'.repeat(22), challenge: pkceChallenge('v'.repeat(43)) };
      const uitVlag = await kaartjeUitgeven({ userId, grantRef: 'grant-abcdefgh', authMethode: 'passkey', userAgent: UA, body });
      check('B vlag uit → 404 VLAG_UIT', !uitVlag.ok && uitVlag.code === 'VLAG_UIT');
      await pool.query("UPDATE app.feature_flags SET aan = true WHERE sleutel = 'eigen-domeinen-v1'");
      const { rows: [d] } = await pool.query(`INSERT INTO app.eigen_domeinen (user_id, ruimte, domein_ascii, domein_unicode, verificatie_token, status, txt_bevestigd_op, routering_modus) VALUES ($1, 'prive', $2, 'вхід-перевірка.укр', $3, 'wacht_op_txt', NULL, 'B') RETURNING id::text AS id`, [userId, ascii, TOKEN]);
      const nietActief = await kaartjeUitgeven({ userId, grantRef: 'grant-abcdefgh', authMethode: 'passkey', userAgent: UA, body });
      check('B domein nog niet bevestigd → 403 DOMEIN_NIET_VAN_U', !nietActief.ok && nietActief.code === 'DOMEIN_NIET_VAN_U');
      await pool.query(`UPDATE app.eigen_domeinen SET status = 'actief', txt_bevestigd_op = now() WHERE id = $1::uuid`, [d.id]);
      const vreemd = await kaartjeUitgeven({ userId: 'iemand-anders', grantRef: 'grant-abcdefgh', authMethode: 'passkey', userAgent: UA, body });
      check('B domein van een ander → 403', !vreemd.ok && vreemd.code === 'DOMEIN_NIET_VAN_U');
      const r = await kaartjeUitgeven({ userId, grantRef: 'grant-abcdefgh', authMethode: 'passkey', userAgent: UA, body });
      check('B eigen actief domein → wissel-url op het eigen domein', r.ok && new URL(r.url).origin === `https://${ascii}` && r.verlooptOverMs === 60_000, JSON.stringify(r));
      const kaartje = r.ok ? new URL(r.url).searchParams.get('kaartje')! : '';
      const { rows: opgeslagen } = await pool.query('SELECT kaartje_hash, extract(epoch FROM verloopt_op - aangemaakt_op)::int AS duur, gebruikt_op FROM app.eigen_domein_sessie_kaartjes WHERE domein_id = $1::uuid', [d.id]);
      check('B database bewaart alleen de hash, 60 s geldig, ongebruikt', opgeslagen.length === 1 && !JSON.stringify(opgeslagen).includes(kaartje) && Number(opgeslagen[0].duur) === 60 && opgeslagen[0].gebruikt_op === null, JSON.stringify(opgeslagen[0]?.duur));
      const echt = databaseAanmeldBronnen();
      const hash = (await import('../../backend/eigen-domein-aanmelden')).kaartjeHash(kaartje)!;
      check('B inwisselen op een andere host → niets', (await echt.kaartjeInwisselen(hash, 'ander.nl')) === null);
      const [eerste, tweede] = await Promise.all([echt.kaartjeInwisselen(hash, ascii), echt.kaartjeInwisselen(hash, ascii)]);
      check('B gelijktijdig twee keer inwisselen → precies één slaagt', [eerste, tweede].filter(Boolean).length === 1);
      await pool.query(`INSERT INTO app.eigen_domein_sessie_kaartjes (user_id, ruimte, domein_id, host_ascii, kaartje_hash, pkce_challenge, state_waarde, grant_ref, auth_methode, ua_hash, aangemaakt_op, verloopt_op) VALUES ($1, 'prive', $2::uuid, $3, $4, $5, $6, 'grant-abcdefgh', 'passkey', $7, now() - interval '2 minutes', now() - interval '1 minute')`, [userId, d.id, ascii, 'e'.repeat(64), body.challenge, body.state, uaHash(UA)]);
      check('B verlopen kaartje → niets', (await echt.kaartjeInwisselen('e'.repeat(64), ascii)) === null);
      // volledige wissel met echte sessieopslag
      const ctx: HostContext = { host: ascii, domeinId: d.id, userId, basisAscii: ascii, modus: 'B' };
      const bron: AanmeldBronnen = { ...echt, sleutel: () => pkceSleutel({ EIGEN_DOMEIN_PKCE_SLEUTEL_V1: SLEUTEL }) };
      const st = await eigenDomeinApiAntwoord({ methode: 'GET', pad: AANMELDEN_PADEN.start, zoek: new URLSearchParams(), headers: {}, ctx }, bron);
      const loc = new URL(String(st.headers.Location));
      const r2 = await kaartjeUitgeven({ userId, grantRef: 'grant-abcdefgh', authMethode: 'passkey', userAgent: UA, body: { host: ascii, state: loc.searchParams.get('state'), challenge: loc.searchParams.get('challenge') } });
      const k2 = r2.ok ? new URL(r2.url).searchParams.get('kaartje')! : '';
      const w = await eigenDomeinApiAntwoord({ methode: 'GET', pad: AANMELDEN_PADEN.wissel, zoek: new URLSearchParams({ kaartje: k2, state: String(loc.searchParams.get('state')) }), headers: { cookie: `${PKCE_COOKIE}=${cookieUit(st.headers['Set-Cookie'], PKCE_COOKIE)}`, 'user-agent': UA }, ctx }, bron);
      const sc = cookieUit(w.headers['Set-Cookie'], EIGEN_SESSIE_COOKIE);
      check('B volledige wissel → 303 en sessiecookie', w.status === 303 && sc.length > 40, `${w.status} ${w.body}`);
      const stat = JSON.parse((await eigenDomeinApiAntwoord({ methode: 'GET', pad: AANMELDEN_PADEN.status, zoek: new URLSearchParams(), headers: { cookie: `${EIGEN_SESSIE_COOKIE}=${sc}` }, ctx }, bron)).body);
      check('B status met echte sessie → aangemeld', stat.aangemeld === true && stat.gebruiker?.id === userId);
      const sessieId = sc.split('.')[0];
      const [rec] = await db.get<EigenSessieRecord>('owner_service_sessions_v1', [sessieId]);
      check('B sessie in owner_service_sessions_v1 met grantId en scope eigen_domein', rec?.grantId === 'grant-abcdefgh' && rec?.scope === 'eigen_domein');
      // «Вийти всюди» через спільний grantId: dezelfde functie als op tarasevych.com
      const { grantsIntrekkenMetSessie } = await import('../../backend/sessie-toestemming-intrekken');
      await grantsIntrekkenMetSessie(userId, 'session', { id: 'andere-sessie', grantId: 'grant-abcdefgh' });
      const stat2 = JSON.parse((await eigenDomeinApiAntwoord({ methode: 'GET', pad: AANMELDEN_PADEN.status, zoek: new URLSearchParams(), headers: { cookie: `${EIGEN_SESSIE_COOKIE}=${sc}` }, ctx }, bron)).body);
      check('B «вийти» op tarasevych.com met dezelfde grantId sluit ook de sessie op het eigen domein', stat2.aangemeld === false);
      await db.delete('owner_service_sessions_v1', [sessieId]);
    } finally {
      await pool.query('DELETE FROM app.eigen_domeinen WHERE domein_ascii = $1', [ascii]);
      await pool.query("UPDATE app.feature_flags SET aan = false WHERE sleutel = 'eigen-domeinen-v1'");
      if (userId) await (await import('../../server/platform')).db.delete('users', [userId]);
    }
  }

  // ------------------------------------------------------------------ C: echte HTTP-server (server/start.ts)
  {
    process.env.EIGEN_DOMEIN_PKCE_SLEUTEL_V1 = SLEUTEL;
    // Випробування складаються в тимчасову теку, тож шлях до dist задаємо явно. · Tests draaien uit een tijdelijke map.
    if (!process.env.DIST_DIR) process.env.DIST_DIR = `${process.cwd()}/dist`;
    const start = await import('../../server/start');
    const server = start.createServer();
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
    const poort = (server.address() as AddressInfo).port;
    type Antw = { status: number; headers: { get: (n: string) => string }; json: () => Promise<any> };
    const vraag = (host: string, pad: string, methode = 'GET', kop: Record<string, string> = {}, body = ''): Promise<Antw> => new Promise((ok, nee) => {
      const r = request({ host: '127.0.0.1', port: poort, path: pad, method: methode, headers: { host, ...kop } }, (res) => {
        let t = ''; res.setEncoding('utf8'); res.on('data', (d) => { t += d; });
        res.on('end', () => ok({ status: res.statusCode || 0, headers: { get: (n) => [res.headers[n.toLowerCase()] ?? ''].flat().join(', ') }, json: async () => JSON.parse(t) }));
      });
      r.on('error', nee); r.end(body);
    });
    try {
      start.zetEigenDomeinenVlag(false);
      check('C vlag uit: aanmeldpad op eigen domein → 421 (oud gedrag)', (await vraag(basis, AANMELDEN_PADEN.start)).status === 421);
      start.zetEigenDomeinenVlag(true);
      start.eigenDomeinenRegister().vervang([{ domein: { id: ctxA.domeinId, user_id: 'u1', domein_ascii: basis, domein_unicode: 'мійпростір.укр', routering_modus: 'B', taal_bundel: 'uk', status: 'actief', txt_bevestigd_op: '2026-11-30' } as never, routes: [] }]);
      const s = await vraag(basis, AANMELDEN_PADEN.start);
      check('C vlag aan: start → 303 naar id.tarasevych.com met __Host-cookie', s.status === 303 && String(s.headers.get('location')).startsWith('https://id.tarasevych.com/toegang?') && String(s.headers.get('set-cookie')).includes(PKCE_COOKIE));
      const api = await vraag(basis, '/api/owner/mail/berichten');
      check('C ander /api-pad zonder sessie → 401 via de brug (deel 3.5)', api.status === 401 && (await api.json()).reasonCode === 'OWNER_SESSION_INVALID');
      const verb = await vraag(basis, '/api/owner/identity/transactions/redeem');
      check('C verboden /api-pad op eigen domein → 404 JSON', verb.status === 404 && (await verb.json()).reasonCode === 'EIGEN_DOMEIN_PAD_ONBEKEND');
      check('C niet-canoniek /api-pad → 404', (await vraag(basis, '/api//owner')).status === 404);
      const { existsSync } = await import('node:fs');
      if (existsSync(`${process.env.DIST_DIR}/canonical-service.js`)) {
        const onbekend = await vraag(basis, '/geen-dienst-zo/x');
        check('C onbekend app-pad → 404', onbekend.status === 404, String(onbekend.status));
      } else console.log('OVERGESLAGEN C onbekend app-pad: geen dist/ (eerst npm run build)');
      check('C bekend app-pad (wortel) → de app (deel 3.5)', (await vraag(basis, '/')).status === 200);
      check('C POST sleutel/opties zonder sessie → 401 (lichaam gelezen)', (await vraag(basis, '/api/owner/domeinen/sleutel/opties', 'POST', { origin: `https://${basis}`, 'content-type': 'application/json' }, '{}')).status === 401);
      check('C POST met ongeldige JSON → 400', (await vraag(basis, '/api/owner/domeinen/sleutel/opties', 'POST', { origin: `https://${basis}`, 'content-type': 'application/json' }, '{kapot')).status === 400);
      check('C onbekende host blijft 421', (await vraag('vreemd.nl', AANMELDEN_PADEN.start)).status === 421);
      check('C systeemdomein ongemoeid: kaartje-route vraagt een sessie', [401, 403].includes((await vraag('id.tarasevych.com', AANMELDEN_PADEN.kaartje, 'POST', { origin: 'https://id.tarasevych.com', 'content-type': 'application/json' }, '{}')).status));
    } finally {
      start.zetEigenDomeinenVlag(false);
      start.eigenDomeinenRegister().vervang([]);
      await new Promise<void>((r) => server.close(() => r()));
    }
  }
  if (process.env.DATABASE_URL) await (await import('../../server/platform/pg')).closePool();

  const mis = resultaten.filter((x) => !x.ok).length;
  console.log(`\n${resultaten.length - mis}/${resultaten.length} geslaagd (domein-001-aanmelden-wissel)`);
  return mis ? 1 : 0;
}
