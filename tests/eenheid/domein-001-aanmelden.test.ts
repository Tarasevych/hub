// DOMEIN-001, Віха 3, частина 3.1 — модульні випробування чистого ядра входу на власному домені (backend/eigen-domein-aanmelden.ts).
// DOMEIN-001, mijlpaal 3, deel 3.1 — eenheidstests voor de zuivere aanmeldkern op een eigen domein.
import { createHash } from 'node:crypto';
import { domainToASCII } from 'node:url';
import {
  AANMELDEN_PADEN, EIGEN_SESSIE_COOKIE, ID_ORIGIN, PKCE_COOKIE, eigenHostAscii, eigenSessieCookie, eigenSessieDelen, eigenSessieWaarde,
  idOverdrachtUrl, kaartjeControle, kaartjeHash, kaartjeVerzoek, leesCookie, nieuwKaartje, nieuwePkce, ontpakPkce, pkceChallenge,
  pkceCookie, pkceCookieWissen, pkceSleutel, sessieDomein, uaHash, veiligTerugPad, verpakPkce, wisselUrl,
} from '../../backend/eigen-domein-aanmelden';

const resultaten: Array<{ naam: string; ok: boolean }> = [];
const check = (naam: string, ok: boolean, info = '') => { resultaten.push({ naam, ok }); console.log(`${ok ? 'OK  ' : 'FOUT'} ${naam}${info ? ` — ${info}` : ''}`); };

export async function main() {
  // PKCE (RFC 7636, bijlage B: vaste testwaarde)
  check('PKCE: RFC 7636-voorbeeld S256', pkceChallenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk') === 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
  const p = nieuwePkce();
  check('PKCE: verifier 43, state 22, challenge 43 tekens', p.verifier.length === 43 && p.state.length === 22 && p.challenge.length === 43);
  check('PKCE: challenge = SHA256(verifier)', p.challenge === createHash('sha256').update(p.verifier).digest('base64url'));
  check('PKCE: twee keer verschillend', nieuwePkce().verifier !== p.verifier);

  // sleutel
  check('sleutel: zonder geheimen → null', pkceSleutel({}) === null);
  check('sleutel: te kort eigen geheim en geen basis → null', pkceSleutel({ EIGEN_DOMEIN_PKCE_SLEUTEL_V1: 'kort' }) === null);
  check('sleutel: eigen geheim ≥ 32', pkceSleutel({ EIGEN_DOMEIN_PKCE_SLEUTEL_V1: 'x'.repeat(32) })?.length === 32);
  const afgeleid = pkceSleutel({ TOTP_ENCRYPTION_KEY_V1: 'y'.repeat(16) });
  check('sleutel: afgeleid van TOTP-sleutel, niet gelijk aan het geheim zelf', afgeleid?.length === 32 && afgeleid.toString('utf8') !== 'y'.repeat(16));

  // ondertekend pakket
  const sleutel = pkceSleutel({ EIGEN_DOMEIN_PKCE_SLEUTEL_V1: 'z'.repeat(40) })!;
  const host = domainToASCII('мійпростір.укр');
  const nu = 1_800_000_000_000;
  const pakket = { state: p.state, verifier: p.verifier, host, terug: '/пошта/вхідні', verlooptOp: nu + 600_000 };
  const waarde = verpakPkce(pakket, sleutel);
  const terug = ontpakPkce(waarde, sleutel, host, nu);
  check('pakket: heen en terug', terug.ok && terug.pakket.verifier === p.verifier && terug.pakket.terug === '/пошта/вхідні');
  check('pakket: alleen base64url en punten (veilig in cookie)', /^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(waarde));
  const [, inhoud, mac] = waarde.split('.');
  const vervalst = Buffer.from(JSON.stringify({ s: p.state, v: p.verifier, h: 'ander.nl', t: '/', e: nu + 600_000 })).toString('base64url');
  check('pakket: gewijzigde inhoud → PKCE_HANDTEKENING', !ontpakPkce(`v1.${vervalst}.${mac}`, sleutel, host, nu).ok && (ontpakPkce(`v1.${vervalst}.${mac}`, sleutel, host, nu) as { code: string }).code === 'PKCE_HANDTEKENING');
  const andereSleutel = pkceSleutel({ EIGEN_DOMEIN_PKCE_SLEUTEL_V1: 'q'.repeat(40) })!;
  check('pakket: andere sleutel → PKCE_HANDTEKENING', (ontpakPkce(waarde, andereSleutel, host, nu) as { code?: string }).code === 'PKCE_HANDTEKENING');
  check('pakket: verlopen → PKCE_VERLOPEN', (ontpakPkce(waarde, sleutel, host, nu + 600_000) as { code?: string }).code === 'PKCE_VERLOPEN');
  check('pakket: andere host → PKCE_HOST', (ontpakPkce(waarde, sleutel, 'voorbeeld.nl', nu) as { code?: string }).code === 'PKCE_HOST');
  check('pakket: leeg → PKCE_ONTBREEKT', (ontpakPkce('', sleutel, host, nu) as { code?: string }).code === 'PKCE_ONTBREEKT');
  check('pakket: rommel → PKCE_ONGELDIG', (ontpakPkce('v2.a.b', sleutel, host, nu) as { code?: string }).code === 'PKCE_ONGELDIG' && (ontpakPkce(`v1.${inhoud}`, sleutel, host, nu) as { code?: string }).code === 'PKCE_ONGELDIG');
  const kwaadTerug = verpakPkce({ ...pakket, terug: '//kwaad.example/x' }, sleutel);
  check('pakket: terugpad naar ander domein wordt «/»', (ontpakPkce(kwaadTerug, sleutel, host, nu) as { pakket?: { terug: string } }).pakket?.terug === '/');

  // cookies
  const pc = pkceCookie(waarde);
  check('cookie PKCE: __Host-, Path=/, zonder Domain, HttpOnly, Secure, Lax, 600 s', pc.startsWith(`${PKCE_COOKIE}=`) && pc.includes('Path=/;') && !/Domain=/i.test(pc) && pc.includes('HttpOnly') && pc.includes('Secure') && pc.includes('SameSite=Lax') && pc.includes('Max-Age=600'));
  check('cookie PKCE wissen: Max-Age=0', pkceCookieWissen().includes('Max-Age=0'));
  check('sessiedomein: modus A → basis, B/C → geen Domain', sessieDomein('A', host) === host && sessieDomein('B', host) === null && sessieDomein('C', host) === null);
  const scA = eigenSessieCookie('id.tok', host), scB = eigenSessieCookie('id.tok', null);
  check('cookie sessie A: Domain=<punycode-basis>', scA.startsWith(`${EIGEN_SESSIE_COOKIE}=`) && scA.includes(`Domain=${host};`) && /^[\x20-\x7e]+$/.test(scA));
  check('cookie sessie B/C: zonder Domain', !/Domain=/i.test(scB) && scB.includes('HttpOnly') && scB.includes('Secure') && scB.includes('SameSite=Lax'));
  check('cookie sessie: nooit Domain=tarasevych.com', !/tarasevych\.com/.test(scA + scB));
  const sw = eigenSessieWaarde('abc123', 'A'.repeat(43));
  check('sessiewaarde: delen terug', eigenSessieDelen(sw)?.id === 'abc123' && eigenSessieDelen(sw)?.token === 'A'.repeat(43));
  check('sessiewaarde: ongeldig → null', eigenSessieDelen('zonderpunt') === null && eigenSessieDelen('.x') === null && eigenSessieDelen('id.kort') === null);
  check('leesCookie: juiste waarde uit meerdere cookies', leesCookie({ cookie: `a=1; ${PKCE_COOKIE}=${waarde}; b=2` }, PKCE_COOKIE) === waarde && leesCookie({}, PKCE_COOKIE) === '');

  // adressen
  check('terugpad: gewone paden blijven', veiligTerugPad('/') === '/' && veiligTerugPad('/hmara/faily?x=1') === '/hmara/faily?x=1');
  check('terugpad: //, /\\, absoluut, /api, besturingstekens → «/»', ['//x.nl', '/\\x.nl', 'https://x.nl', '/api/owner/x', '/a\u0000b', 'geen-slash', 42].every((x) => veiligTerugPad(x) === '/'));
  check('host: cyrillisch → punycode', eigenHostAscii('Пошта.МійПростір.укр') === domainToASCII('пошта.мійпростір.укр'));
  check('host: systeemdomein geweigerd', eigenHostAscii('id.tarasevych.com') === null && eigenHostAscii('tarasevych.com') === null);
  check('host: gemengd schrift geweigerd', eigenHostAscii('pаypal.nl') === null);
  const iu = new URL(idOverdrachtUrl(host, p.state, p.challenge));
  check('id-url: id.tarasevych.com/toegang met domein, state, challenge', iu.origin === ID_ORIGIN && iu.pathname === '/toegang' && iu.searchParams.get('domein_overdracht') === host && iu.searchParams.get('state') === p.state && iu.searchParams.get('challenge') === p.challenge);
  const k = nieuwKaartje();
  const wu = new URL(wisselUrl(host, k.kaartje, p.state));
  check('wissel-url: https://<eigen host>/api/owner/domeinen/aanmelden/wissel', wu.origin === `https://${host}` && wu.pathname === AANMELDEN_PADEN.wissel && wu.searchParams.get('kaartje') === k.kaartje);

  // kaartje
  check('kaartje: 43 tekens, hash = sha256 hex', k.kaartje.length === 43 && k.hash === createHash('sha256').update(k.kaartje).digest('hex') && kaartjeHash(k.kaartje) === k.hash);
  check('kaartje: ongeldig formaat → null', kaartjeHash('kort') === null && kaartjeHash(undefined) === null && kaartjeHash('x'.repeat(44)) === null);
  check('ua-hash: 64 hex, stabiel', /^[0-9a-f]{64}$/.test(uaHash('Mozilla/5.0')) && uaHash('Mozilla/5.0') === uaHash('Mozilla/5.0') && uaHash('a') !== uaHash('b'));
  const kv = kaartjeVerzoek({ host: 'МійПростір.укр', state: p.state, challenge: p.challenge });
  check('kaartjeverzoek: geldig → punycode-host', kv.ok && kv.host === host);
  check('kaartjeverzoek: foute invoer → code', (kaartjeVerzoek({ host: 'hub.tarasevych.com', state: p.state, challenge: p.challenge }) as { code?: string }).code === 'DOMEIN_ONGELDIG'
    && (kaartjeVerzoek({ host, state: 'kort', challenge: p.challenge }) as { code?: string }).code === 'STATE_ONGELDIG'
    && (kaartjeVerzoek({ host, state: p.state, challenge: 'x' }) as { code?: string }).code === 'CHALLENGE_ONGELDIG');

  const rij = { host_ascii: host, pkce_challenge: p.challenge, state_waarde: p.state, ua_hash: uaHash('UA') };
  const pk = { state: p.state, verifier: p.verifier, host, terug: '/', verlooptOp: nu + 1 };
  check('controle: alles klopt → ok', kaartjeControle(rij, { pakket: pk, state: p.state, host, uaHash: uaHash('UA') }).ok);
  check('controle: verkeerde verifier (vreemde browser) → KAARTJE_PKCE', (kaartjeControle(rij, { pakket: { ...pk, verifier: nieuwePkce().verifier }, state: p.state, host, uaHash: uaHash('UA') }) as { code?: string }).code === 'KAARTJE_PKCE');
  check('controle: andere state → KAARTJE_STATE', (kaartjeControle(rij, { pakket: pk, state: nieuwePkce().state, host, uaHash: uaHash('UA') }) as { code?: string }).code === 'KAARTJE_STATE');
  check('controle: andere host → KAARTJE_HOST', (kaartjeControle(rij, { pakket: pk, state: p.state, host: 'voorbeeld.nl', uaHash: uaHash('UA') }) as { code?: string }).code === 'KAARTJE_HOST');
  check('controle: ander apparaat (User-Agent) → KAARTJE_APPARAAT', (kaartjeControle(rij, { pakket: pk, state: p.state, host, uaHash: uaHash('ander') }) as { code?: string }).code === 'KAARTJE_APPARAAT');

  const mis = resultaten.filter((x) => !x.ok).length;
  console.log(`\n${resultaten.length - mis}/${resultaten.length} geslaagd (domein-001-aanmelden)`);
  return mis ? 1 : 0;
}
