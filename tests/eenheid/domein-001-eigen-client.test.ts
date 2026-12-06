// DOMEIN-001, Віха 3, частини 3.5 і 3.3 (клієнт) — випробування клієнтського входу на власному домені та фільтра rp_id.
// DOMEIN-001, mijlpaal 3, delen 3.5 en 3.3 (client) — tests voor het aanmelden in de browser op een eigen domein en het rp_id-filter.
import { readFileSync } from 'node:fs';
import { EIGEN_SLEUTEL, aanmeldenMetDomeinSleutel, eigenDomeinKaart, eigenStartUrl, kluisOpenen, registratieOpties } from '../../src/domeinen/eigen-domein-client';
import { kekUitPrf, omslaan } from '../../src/platform/sleutelkluis-client';

const resultaten: Array<{ naam: string; ok: boolean }> = [];
const check = (naam: string, ok: boolean, info = '') => { resultaten.push({ naam, ok }); console.log(`${ok ? 'OK  ' : 'FOUT'} ${naam}${info ? ` — ${info}` : ''}`); };
const b64u = (b: Uint8Array) => Buffer.from(b).toString('base64url');

export async function main() {
  // kaart
  const kaart = { versie: 1, modus: 'B', basisAscii: 'xn--80a1acn3a.xn--j1amh', basisUnicode: 'пошта.укр', hosts: {} };
  check('kaart: gelezen uit window.__TSV_DOMEIN_KAART__', eigenDomeinKaart({ __TSV_DOMEIN_KAART__: kaart })?.basisUnicode === 'пошта.укр');
  check('kaart: systeemdomein (geen kaart) → null', eigenDomeinKaart({}) === null && eigenDomeinKaart(undefined) === null);
  check('kaart: verkeerde versie of modus → null', eigenDomeinKaart({ __TSV_DOMEIN_KAART__: { ...kaart, versie: 2 } }) === null && eigenDomeinKaart({ __TSV_DOMEIN_KAART__: { ...kaart, modus: 'D' } }) === null);

  // knop «Aanmelden»
  check('start: terug naar huidig pad', eigenStartUrl('/пошта/вхідні', '?a=1') === `/api/owner/domeinen/aanmelden/start?terug=${encodeURIComponent('/пошта/вхідні?a=1')}`);
  check('start: //kwaad.example → /', eigenStartUrl('//kwaad.example/x') === '/api/owner/domeinen/aanmelden/start?terug=%2F');
  check('start: /\\kwaad → /', eigenStartUrl('/\\kwaad') === '/api/owner/domeinen/aanmelden/start?terug=%2F');
  check('start: /api/… → /', eigenStartUrl('/api/owner/x') === '/api/owner/domeinen/aanmelden/start?terug=%2F');
  check('start: leeg → /', eigenStartUrl('') === '/api/owner/domeinen/aanmelden/start?terug=%2F');

  // registratieopties: base64url → ArrayBuffer, PRF-zout als buffer
  const zout = b64u(new Uint8Array(32).fill(7));
  const ro = registratieOpties({ challenge: b64u(new Uint8Array([1, 2, 3])), rp: { id: 'xn--80a1acn3a.xn--j1amh', name: 'Mijn Ruimte' }, user: { id: b64u(new Uint8Array([9])), name: 'x', displayName: 'x' },
    pubKeyCredParams: [{ type: 'public-key', alg: -7 }], timeout: 1, excludeCredentials: [{ type: 'public-key', id: b64u(new Uint8Array([5, 5])) }], extensions: { prf: { eval: { first: zout } } } });
  const ext = ro.extensions as { prf?: { eval?: { first?: ArrayBuffer } } };
  check('registratie: challenge, user.id, excludeCredentials als ArrayBuffer', ro.challenge instanceof ArrayBuffer && (ro.user.id as ArrayBuffer).byteLength === 1 && (ro.excludeCredentials![0].id as ArrayBuffer).byteLength === 2);
  check('registratie: rp.id = basis (punycode)', ro.rp.id === 'xn--80a1acn3a.xn--j1amh');
  check('registratie: PRF-zout als 32 bytes', ext.prf?.eval?.first instanceof ArrayBuffer && ext.prf.eval.first.byteLength === 32);

  // kluis openen met echte WebCrypto
  const prf = new Uint8Array(32).fill(3).buffer;
  const dek = 'ab'.repeat(32);
  const aad = 'omslag-aad-test';
  const envelop = await omslaan(await kekUitPrf(prf), dek, aad);
  const verzonden: Array<{ url: string; data: any }> = [];
  const post = async (url: string, data?: unknown) => { verzonden.push({ url, data }); return { data: {} }; };
  const n = await kluisOpenen(prf, { token: 'tok', omslagen: [{ ruimte: 'prive', envelop, aad }, { ruimte: 'technisch', envelop, aad: 'andere-aad' }] }, post);
  check('kluis: juiste omslag geopend, DEK naar ontgrendelen; verkeerde AAD overgeslagen', n === 1 && verzonden.length === 1 && verzonden[0].url === EIGEN_SLEUTEL.ontgrendelen && verzonden[0].data.dek === dek && verzonden[0].data.token === 'tok' && verzonden[0].data.ruimte === 'prive');
  check('kluis: zonder PRF niets', (await kluisOpenen(null, { token: 't', omslagen: [{ ruimte: 'prive', envelop, aad }] }, post)) === 0);

  // aanmelden met directe passkey: vorm van de verzoeken (nagebootste browser)
  const g = globalThis as any;
  const navOud = Object.getOwnPropertyDescriptor(g, 'navigator');
  let gevraagd: any = null;
  Object.defineProperty(g, 'navigator', { configurable: true, value: { credentials: { get: async (o: any) => { gevraagd = o; return {
    rawId: new Uint8Array([1, 1]).buffer,
    response: { clientDataJSON: new Uint8Array([2]).buffer, authenticatorData: new Uint8Array([3]).buffer, signature: new Uint8Array([4]).buffer },
    getClientExtensionResults: () => ({ prf: { results: { first: prf } } }),
  }; } } } });
  const stroom: Array<{ url: string; data: any }> = [];
  const post2 = async (url: string, data?: any) => {
    stroom.push({ url, data });
    if (url === EIGEN_SLEUTEL.aanmeldOpties) return { data: { uitdagingId: 'u-1', publicKey: { challenge: b64u(new Uint8Array([8])), rpId: 'xn--80a1acn3a.xn--j1amh', timeout: 1, allowCredentials: [], extensions: { prf: { eval: { first: zout } } } } } };
    if (url === EIGEN_SLEUTEL.aanmelden) return { data: { ok: true, kluis: { token: 'tk', omslagen: [{ ruimte: 'prive', envelop, aad }] } } };
    return { data: { ok: true } };
  };
  try {
    const r = await aanmeldenMetDomeinSleutel(post2);
    check('aanmelden: rpId = basis, PRF-zout meegestuurd', gevraagd?.publicKey?.rpId === 'xn--80a1acn3a.xn--j1amh' && gevraagd?.publicKey?.extensions?.prf?.eval?.first instanceof ArrayBuffer);
    const a = stroom.find((x) => x.url === EIGEN_SLEUTEL.aanmelden)?.data;
    check('aanmelden: lichaam {uitdagingId, assertie{credentialId, clientDataJSON, authenticatorData, signature}} zonder PRF', a?.uitdagingId === 'u-1' && a.assertie.credentialId === 'AQE' && !!a.assertie.signature && !('prf' in a.assertie) && !('prf2' in a.assertie));
    check('aanmelden: kluis daarna geopend', r.kluisOpen === 1 && stroom.at(-1)?.url === EIGEN_SLEUTEL.ontgrendelen && stroom.at(-1)?.data.dek === dek);
  } finally {
    if (navOud) Object.defineProperty(g, 'navigator', navOud); else delete g.navigator;
  }

  // rp_id-filter: alle algemene lees- en telvragen op app.passkeys buiten eigen-domein-sleutel.ts
  const bronnen = ['backend/toegangssleutels.ts', 'backend/toegang-routes.ts', 'backend/extensie-ontgrendeling.ts', 'backend/sleutelkluis-routes.ts', 'backend/aanmelden-methoden.ts', 'backend/telegram-aanmelden/beleid-poort.ts', 'backend/telegram-aanmelden/ontkoppelen.ts'];
  for (const f of bronnen) {
    const tekst = readFileSync(f, 'utf8');
    const zonder = [...tekst.matchAll(/FROM app\.passkeys WHERE (?:user_id = \$1|id = \$1 AND user_id = \$2|credential_id = \$1)(?! AND rp_id)/g)].length;
    check(`rp_id-filter: ${f}`, zonder === 0, `${zonder} vragen zonder filter`);
  }

  const mis = resultaten.filter((x) => !x.ok).length;
  console.log(`\n${resultaten.length - mis}/${resultaten.length} geslaagd (domein-001-eigen-client)`);
  return mis ? 1 : 0;
}
