// DOMEIN-001, Віха 3, частина 3.5 — застосунок на власному домені: міст /api/* і сеанс власного домену в ownerRequireAnchor.
// DOMEIN-001, mijlpaal 3, deel 3.5 — de app op een eigen domein: brug /api/* en de eigen-domeinsessie in ownerRequireAnchor.
// Частина А — підставні залежності; частина Б — справжня база і справжній HTTP-сервер (server/start.ts + backend/index.ts).
// Deel A — nepbronnen; deel B — echte database en echte HTTP-server.
import { createHash } from 'node:crypto';
import { request } from 'node:http';
import type { AddressInfo } from 'node:net';
import { domainToASCII } from 'node:url';
import { EIGEN_SESSIE_COOKIE, pkceSleutel, type AanmeldBronnen, type EigenSessieRecord, type HostContext } from '../../backend/eigen-domein-aanmelden';
import { EIGEN_API_VERBODEN, EIGEN_KOPPEN, eigenBrugBesluit, eigenKoppenWissen, toegestaneDiensten } from '../../backend/eigen-domein-brug';
import { bouwDomeinKaart } from '../../shared/eigen-domeinen-model';

const resultaten: Array<{ naam: string; ok: boolean }> = [];
const check = (naam: string, ok: boolean, info = '') => { resultaten.push({ naam, ok }); console.log(`${ok ? 'OK  ' : 'FOUT'} ${naam}${info ? ` — ${info}` : ''}`); };
const basis = domainToASCII('мійпростір.укр');
const ctx: HostContext = { host: basis, domeinId: '11111111-1111-4111-8111-111111111111', userId: 'u1', basisAscii: basis, modus: 'B' };

export async function main() {
  // ------------------------------------------------------------------ A: zuiver
  const rij = (modus: 'A' | 'B' | 'C') => ({ id: ctx.domeinId, user_id: 'u1', domein_ascii: basis, domein_unicode: 'мійпростір.укр', routering_modus: modus, taal_bundel: 'uk', status: 'actief', txt_bevestigd_op: '2026-11-30' });
  const kbB = bouwDomeinKaart(rij('B') as never, [
    { subdomein_ascii: '', pad_voorvoegsel: 'пошта', doel_dienst: 'mail', vaste_tab: '', doel_pad_code: '', tab_aliassen: null, actief: true },
    { subdomein_ascii: '', pad_voorvoegsel: 'вхід', doel_dienst: 'identity', vaste_tab: '', doel_pad_code: '', tab_aliassen: null, actief: true },
  ]);
  const kbA = bouwDomeinKaart(rij('A') as never, [
    { subdomein_ascii: domainToASCII('пошта'), pad_voorvoegsel: '', doel_dienst: 'mail', vaste_tab: '', doel_pad_code: '', tab_aliassen: null, actief: true },
    { subdomein_ascii: 'beheer', pad_voorvoegsel: '', doel_dienst: 'admin', vaste_tab: '', doel_pad_code: '', tab_aliassen: null, actief: true },
  ]);
  if (!kbA.ok || !kbB.ok) { check('kaarten gebouwd', false, JSON.stringify({ kbA, kbB })); return 1; }
  const kaartA = kbA.kaart, kaartB = kbB.kaart;
  check('diensten B op de basis: hub + mail, zonder identity', toegestaneDiensten(kaartB, basis).join(',') === 'hub,mail', toegestaneDiensten(kaartB, basis).join(','));
  check('diensten A op subdomein пошта: alleen mail', toegestaneDiensten(kaartA, `${domainToASCII('пошта')}.${basis}`).join(',') === 'mail');
  check('diensten A op subdomein beheer (admin): geen', toegestaneDiensten(kaartA, `beheer.${basis}`).length === 0);
  check('diensten: onbekende host of geen kaart → geen', toegestaneDiensten(kaartA, 'vreemd.nl').length === 0 && toegestaneDiensten(null, basis).length === 0);
  for (const p of ['/api/owner/identity/transactions/redeem', '/api/owner/session/handoff/redeem', '/api/mcp-connector/token', '/api/connector-v2/claude/rpc', '/api/_intern/tls-toestaan', '/api/admin/users', '/api/owner/geheimen/lijst', '/api/terminal/openen', '/api/aanmelden/passkey/opties', '/api/auth/google', '/api/owner/domeinen/aanmelden/kaartje', '/api/github/webhook'])
    check(`verboden: ${p}`, EIGEN_API_VERBODEN.test(p));
  for (const p of ['/api/owner/session/bootstrap', '/api/owner/mail/berichten', '/api/notities/lijst', '/api/owner/hub/overzicht'])
    check(`toegestaan: ${p}`, !EIGEN_API_VERBODEN.test(p));
  const koppen: Record<string, unknown> = { [EIGEN_KOPPEN.sessie]: 'vals', [EIGEN_KOPPEN.diensten]: 'identity', host: basis };
  eigenKoppenWissen(koppen);
  check('interne koppen gewist, rest blijft', !(EIGEN_KOPPEN.sessie in koppen) && !(EIGEN_KOPPEN.diensten in koppen) && koppen.host === basis);

  const sessies = new Map<string, EigenSessieRecord>();
  const audit: string[] = [];
  const nu = 1_800_000_000_000;
  const b: AanmeldBronnen = {
    sleutel: () => pkceSleutel({ EIGEN_DOMEIN_PKCE_SLEUTEL_V1: 'k'.repeat(40) }), kaartjeInwisselen: async () => null,
    gebruiker: async (id) => (id === 'u1' ? { status: 'approved' } : null), intrekking: async () => ({ epoch: 0, updatedAt: 0 }),
    sessieMaken: async (r) => { sessies.set('s1', r); return 's1'; }, sessieLezen: async (id) => sessies.get(id) ?? null,
    sessieIntrekken: async (id, r) => { sessies.set(id, { ...r, revokedAt: nu }); }, audit: async (_u, a) => { audit.push(a); }, nu: () => nu,
  };
  const { eigenSessieUitgeven } = await import('../../backend/eigen-domein-aanmelden');
  const s = await eigenSessieUitgeven(ctx, { userId: 'u1', grantId: 'grant-1', authMethode: 'passkey', revocationEpoch: 0 }, b);
  const cookie = `${EIGEN_SESSIE_COOKIE}=${s!.cookie.split(';')[0].split('=').slice(1).join('=')}`;
  const besluit = (pad: string, methode = 'POST', kop: Record<string, string> = {}) => eigenBrugBesluit({ methode, pad, headers: { cookie, origin: `https://${basis}`, ...kop }, ctx, kaart: kaartB }, b);
  const door = await besluit('/api/owner/session/bootstrap');
  check('A door: geldige sessie + eigen Origin → koppen met sessie-id en diensten', door.soort === 'door' && door.koppen[EIGEN_KOPPEN.sessie] === 's1' && door.koppen[EIGEN_KOPPEN.diensten] === 'hub,mail');
  const geenOrigin = await eigenBrugBesluit({ methode: 'POST', pad: '/api/owner/session/bootstrap', headers: { cookie }, ctx, kaart: kaartB }, b);
  check('A POST zonder Origin → 403', geenOrigin.soort === 'antwoord' && geenOrigin.antwoord.status === 403);
  const vreemd = await besluit('/api/owner/session/bootstrap', 'POST', { origin: 'https://tarasevych.com' });
  check('A POST met Origin van een ander domein (ook tarasevych.com) → 403', vreemd.soort === 'antwoord' && vreemd.antwoord.status === 403);
  const get = await eigenBrugBesluit({ methode: 'GET', pad: '/api/notities/lijst', headers: { cookie }, ctx, kaart: kaartB }, b);
  check('A GET zonder Origin met sessie → door', get.soort === 'door');
  const zonder = await eigenBrugBesluit({ methode: 'GET', pad: '/api/notities/lijst', headers: {}, ctx, kaart: kaartB }, b);
  check('A zonder sessie → 401 OWNER_SESSION_INVALID', zonder.soort === 'antwoord' && zonder.antwoord.status === 401 && zonder.antwoord.body.includes('OWNER_SESSION_INVALID'));
  const andereHost = await eigenBrugBesluit({ methode: 'GET', pad: '/api/notities/lijst', headers: { cookie }, ctx: { ...ctx, host: `x.${basis}` }, kaart: kaartB }, b);
  check('A sessie van modus B op een andere host → 401 (of geen dienst)', andereHost.soort === 'antwoord' && [401, 404].includes(andereHost.antwoord.status));
  const verboden = await besluit('/api/owner/identity/transactions/redeem');
  check('A verboden pad → 404 nog vóór sessiecontrole', verboden.soort === 'antwoord' && verboden.antwoord.status === 404);
  const ververs = await besluit('/api/owner/session/refresh');
  check('A refresh → 200 zonder router, sessie blijft', ververs.soort === 'antwoord' && ververs.antwoord.status === 200 && !sessies.get('s1')?.revokedAt);
  const uit = await besluit('/api/owner/session/logout-account-browser');
  check('A afmelden van de app → sessie ingetrokken, cookie gewist, journaal', uit.soort === 'antwoord' && uit.antwoord.status === 200 && Boolean(sessies.get('s1')?.revokedAt)
    && [uit.antwoord.headers['Set-Cookie']].flat().join('').includes('Max-Age=0') && audit.includes('owner.domein.aanmelden.afgemeld'));
  const naUit = await besluit('/api/owner/session/bootstrap');
  check('A na afmelden → 401', naUit.soort === 'antwoord' && naUit.antwoord.status === 401);

  // ------------------------------------------------------------------ B: echte database en HTTP-server
  if (!process.env.DATABASE_URL) {
    console.log('OVERGESLAGEN B: geen DATABASE_URL');
  } else {
    process.env.EIGEN_DOMEIN_PKCE_SLEUTEL_V1 = 'k'.repeat(40);
    if (!process.env.DIST_DIR) process.env.DIST_DIR = `${process.cwd()}/dist`;
    const { getPool, closePool } = await import('../../server/platform/pg');
    const { db } = await import('../../server/platform');
    const { databaseAanmeldBronnen } = await import('../../backend/eigen-domein-aanmelden');
    const start = await import('../../server/start');
    const pool = getPool('systeem');
    const ascii = domainToASCII('міст-перевірка.укр');
    await pool.query('DELETE FROM app.eigen_domeinen WHERE domein_ascii = $1', [ascii]);
    const server = start.createServer();
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
    const poort = (server.address() as AddressInfo).port;
    type Antw = { status: number; kop: (n: string) => string; tekst: string };
    const vraag = (host: string, pad: string, methode = 'GET', kop: Record<string, string> = {}, body = ''): Promise<Antw> => new Promise((ok, nee) => {
      const r = request({ host: '127.0.0.1', port: poort, path: pad, method: methode, headers: { host, ...kop } }, (res) => {
        let t = ''; res.setEncoding('utf8'); res.on('data', (d) => { t += d; });
        res.on('end', () => ok({ status: res.statusCode || 0, kop: (n) => [res.headers[n.toLowerCase()] ?? ''].flat().join(', '), tekst: t }));
      });
      r.on('error', nee); r.end(body);
    });
    let userId = '';
    try {
      const [uid] = await db.add('users', [{ email: 'brug-test@voorbeeld.nl', name: 'Міст', role: 'user', status: 'approved' }]);
      userId = String(uid);
      const { rows: [d] } = await pool.query(`INSERT INTO app.eigen_domeinen (user_id, ruimte, domein_ascii, domein_unicode, verificatie_token, status, txt_bevestigd_op, routering_modus) VALUES ($1, 'prive', $2, 'міст-перевірка.укр', $3, 'actief', now(), 'B') RETURNING id::text AS id`, [userId, ascii, `mr-domein-v1=${'b'.repeat(43)}`]);
      const hctx: HostContext = { host: ascii, domeinId: d.id, userId, basisAscii: ascii, modus: 'B' };
      start.zetEigenDomeinenVlag(true);
      start.eigenDomeinenRegister().vervang([{ domein: { id: d.id, user_id: userId, domein_ascii: ascii, domein_unicode: 'міст-перевірка.укр', routering_modus: 'B', taal_bundel: 'uk', status: 'actief', txt_bevestigd_op: '2026-11-30' } as never, routes: [] }]);
      const echte = databaseAanmeldBronnen();
      const sessie = await eigenSessieUitgeven(hctx, { userId, grantId: '', authMethode: 'passkey-eigen-domein', revocationEpoch: 0 }, echte);
      const kc = `${EIGEN_SESSIE_COOKIE}=${sessie!.cookie.split(';')[0].split('=').slice(1).join('=')}`;
      const json = { 'content-type': 'application/json' };
      const lichaam = JSON.stringify({ service: 'hub', tabContext: 'tab-brug-0001', sourceOrigin: `https://${ascii}` });

      const wortel = await vraag(ascii, '/');
      check('B bekend pad / → 200 met de app en CSP alleen self', wortel.status === 200 && wortel.tekst.includes('__domein-kaart.js') && /default-src 'self'/.test(wortel.kop('content-security-policy')) && /frame-ancestors 'none'/.test(wortel.kop('content-security-policy')), `${wortel.status}`);
      check('B kaart op /__domein-kaart.js → modus B', (await vraag(ascii, '/__domein-kaart.js')).tekst.includes('"modus":"B"'));
      check('B onbekend app-pad → 404', (await vraag(ascii, '/geen-dienst-zo/x')).status === 404);
      const zonder = await vraag(ascii, '/api/owner/session/bootstrap', 'POST', { ...json, origin: `https://${ascii}` }, lichaam);
      check('B bootstrap zonder sessie → 401', zonder.status === 401, zonder.tekst.slice(0, 120));
      const met = await vraag(ascii, '/api/owner/session/bootstrap', 'POST', { ...json, origin: `https://${ascii}`, cookie: kc }, lichaam);
      let bootUser = '';
      try { const j = JSON.parse(met.tekst); bootUser = String(j?.user?.id || j?.data?.user?.id || ''); } catch { /* geen JSON */ }
      check('B bootstrap met eigen-domeinsessie → 200, juiste gebruiker (ownerRequireAnchor)', met.status === 200 && bootUser === userId, `${met.status} ${met.tekst.slice(0, 160)}`);
      const [naBoot] = await db.get<{ scope?: string; eigenDomeinId?: string }>('owner_service_sessions_v1', [sessie!.id]);
      check('B na bootstrap blijft de sessie scope eigen_domein (geen promotie naar ecosystem)', naBoot?.scope === 'eigen_domein' && naBoot?.eigenDomeinId === d.id, String(naBoot?.scope));
      const valsKop = await vraag(ascii, '/api/owner/session/bootstrap', 'POST', { ...json, origin: `https://${ascii}`, cookie: kc, [EIGEN_KOPPEN.diensten]: 'identity,admin' }, JSON.stringify({ service: 'identity', tabContext: 'tab-brug-0001' }));
      check('B vervalste kop met identity → genegeerd, identity niet toegestaan', valsKop.status !== 200, String(valsKop.status));
      const crsf = await vraag(ascii, '/api/owner/session/bootstrap', 'POST', { ...json, origin: 'https://kwaad.example', cookie: kc }, lichaam);
      check('B vreemde Origin → 403', crsf.status === 403);
      // Zelfde cookie + vervalste interne kop op het systeemdomein: kop gewist, eigen sessie geldt daar niet.
      const sys = await vraag('hub.tarasevych.com', '/api/owner/session/bootstrap', 'POST', { ...json, origin: 'https://hub.tarasevych.com', cookie: kc, [EIGEN_KOPPEN.sessie]: sessie!.id, [EIGEN_KOPPEN.diensten]: 'hub' }, lichaam);
      let sysUser = '';
      try { sysUser = String(JSON.parse(sys.tekst)?.user?.id || ''); } catch { /* geen JSON */ }
      check('B systeemdomein met eigen cookie en vervalste kop → geen sessie', sysUser !== userId, `${sys.status}`);
      const { ECOSYSTEM_COOKIE } = await import('../../backend/deployment-identiteit');
      const alsEco = await vraag('hub.tarasevych.com', '/api/owner/session/bootstrap', 'POST', { ...json, origin: 'https://hub.tarasevych.com', cookie: `${ECOSYSTEM_COOKIE}=${kc.split('=').slice(1).join('=')}` }, lichaam);
      let ecoUser = '';
      try { ecoUser = String(JSON.parse(alsEco.tekst)?.user?.id || ''); } catch { /* geen JSON */ }
      check('B eigen-domeinsessie als ecosysteemcookie op tarasevych.com → geweigerd (scope)', ecoUser !== userId, `${alsEco.status}`);
      check('B verboden pad op eigen domein → 404', (await vraag(ascii, '/api/owner/identity/transactions/redeem', 'POST', { ...json, origin: `https://${ascii}`, cookie: kc }, '{}')).status === 404);
      const uit = await vraag(ascii, '/api/owner/session/logout-account-browser', 'POST', { ...json, origin: `https://${ascii}`, cookie: kc }, lichaam);
      check('B afmelden via de app → 200, cookie gewist', uit.status === 200 && uit.kop('set-cookie').includes('Max-Age=0'));
      const [rec] = await db.get<{ revokedAt?: number }>('owner_service_sessions_v1', [sessie!.id]);
      check('B sessie in de database ingetrokken', Boolean(rec?.revokedAt));
      check('B na afmelden → 401', (await vraag(ascii, '/api/owner/session/bootstrap', 'POST', { ...json, origin: `https://${ascii}`, cookie: kc }, lichaam)).status === 401);
      // rp_id-filter op de echte tabel: één sleutel van het systeemdomein (standaard rp_id) en één directe sleutel van dit domein.
      const jwk = JSON.stringify({ kty: 'EC', crv: 'P-256', x: 'x', y: 'y' });
      await pool.query(`INSERT INTO app.passkeys (user_id, credential_id, alg, jwk, vingerafdruk, naam) VALUES ($1, $2, -7, $3::jsonb, $4, 'systeem')`, [userId, `credsys-${userId}`, jwk, createHash('sha256').update(`sys${userId}`).digest('hex')]);
      await pool.query(`INSERT INTO app.passkeys (user_id, credential_id, alg, jwk, vingerafdruk, naam, rp_id) VALUES ($1, $2, -7, $3::jsonb, $4, 'eigen', $5)`, [userId, `credeigen-${userId}`, jwk, createHash('sha256').update(`eigen${userId}`).digest('hex'), ascii]);
      const telSysteem = Number((await pool.query(`SELECT count(*)::int AS n FROM app.passkeys WHERE user_id = $1 AND rp_id = 'tarasevych.com'`, [userId])).rows[0]?.n);
      const telEigen = Number((await pool.query('SELECT count(*)::int AS n FROM app.passkeys WHERE user_id = $1 AND rp_id = $2', [userId, ascii])).rows[0]?.n);
      check('B rp_id: algemene telling ziet alleen de sleutel van het systeemdomein, eigen domein apart', telSysteem === 1 && telEigen === 1, `${telSysteem}/${telEigen}`);
      const st = await vraag(ascii, '/api/owner/domeinen/aanmelden/status');
      check('B status meldt directe sleutels van dit domein (knop «Увійти ключем доступу»)', st.status === 200 && JSON.parse(st.tekst).directeSleutels === 1, st.tekst.slice(0, 120));
      await pool.query('DELETE FROM app.passkeys WHERE user_id = $1', [userId]);
      start.zetEigenDomeinenVlag(false);
      check('B vlag uit → 421 (oud gedrag)', (await vraag(ascii, '/')).status === 421);
    } finally {
      start.zetEigenDomeinenVlag(false);
      start.eigenDomeinenRegister().vervang([]);
      await new Promise<void>((r) => server.close(() => r()));
      await pool.query('DELETE FROM app.eigen_domeinen WHERE domein_ascii = $1', [ascii]);
      if (userId) await db.delete('users', [userId]);
      await closePool();
    }
  }

  const mis = resultaten.filter((x) => !x.ok).length;
  console.log(`\n${resultaten.length - mis}/${resultaten.length} geslaagd (domein-001-brug)`);
  return mis ? 1 : 0;
}
