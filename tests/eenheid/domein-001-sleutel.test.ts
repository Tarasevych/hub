// DOMEIN-001, Віха 3, частина 3.3 — прямий ключ доступу для rp.id власного домену (backend/eigen-domein-sleutel.ts).
// DOMEIN-001, mijlpaal 3, deel 3.3 — directe passkey voor de rp.id van het eigen domein.
// Справжні підписи WebAuthn (програмний ключ із tests/eenheid/hulp/nep-toegangssleutel.ts). · Echte WebAuthn-handtekeningen.
import { domainToASCII } from 'node:url';
import { bevestig, nieuwePasskey, registreer } from './hulp/nep-toegangssleutel';
import { EIGEN_SESSIE_COOKIE, eigenSessieUitgeven, type AanmeldBronnen, type EigenSessieRecord, type HostContext } from '../../backend/eigen-domein-aanmelden';
import { SLEUTEL_PADEN, databaseSleutelBronnen, eigenDomeinSleutelAntwoord, type SleutelBronnen, type SleutelRij } from '../../backend/eigen-domein-sleutel';
import { gebruikerHandle } from '../../backend/toegangssleutels';
import { ACTIE_LABELS, categorieVan } from '../../shared/beheer-journaal';

const resultaten: Array<{ naam: string; ok: boolean }> = [];
const check = (naam: string, ok: boolean, info = '') => { resultaten.push({ naam, ok }); console.log(`${ok ? 'OK  ' : 'FOUT'} ${naam}${info ? ` — ${info}` : ''}`); };
const basis = domainToASCII('мійпростір.укр');
const sub = domainToASCII('пошта.мійпростір.укр');
const ctx: HostContext = { host: sub, domeinId: '33333333-3333-4333-8333-333333333333', userId: 'u1', basisAscii: basis, modus: 'A' };
const ORIGIN = `https://${sub}`;
const cookieUit = (setCookie: string | string[] | undefined) => {
  for (const c of [setCookie ?? []].flat()) { const [paar] = c.split(';'); const i = paar.indexOf('='); if (paar.slice(0, i) === EIGEN_SESSIE_COOKIE) return paar.slice(i + 1); }
  return '';
};

function nep() {
  const sessies = new Map<string, EigenSessieRecord>();
  const uitdagingen = new Map<string, { transactie: string; uitdaging: string; gebruikt: boolean }>();
  const sleutels: Array<SleutelRij & { user: string; rp: string }> = [];
  const omslagen: string[] = [];
  const audit: string[] = [];
  const b: AanmeldBronnen & SleutelBronnen = {
    sleutel: () => null,
    kaartjeInwisselen: async () => null,
    gebruiker: async (id) => (id === 'u1' ? { status: 'approved' } : null),
    intrekking: async () => ({ epoch: 0, updatedAt: 0 }),
    sessieMaken: async (r) => { const id = `s${sessies.size + 1}`; sessies.set(id, r); return id; },
    sessieLezen: async (id) => sessies.get(id) ?? null,
    sessieIntrekken: async () => undefined,
    audit: async (_u, a, r, d) => { audit.push(`${a}:${r}:${String(d.code ?? '')}`); },
    uitdagingMaken: async (transactie, uitdaging) => { const id = `u${uitdagingen.size + 1}`; uitdagingen.set(id, { transactie, uitdaging, gebruikt: false }); return id; },
    uitdagingInnemen: async (id, transactie) => { const u = uitdagingen.get(id); if (!u || u.gebruikt || u.transactie !== transactie) return null; u.gebruikt = true; return u.uitdaging; },
    sleutelsVoor: async (user, rp) => sleutels.filter((s) => s.user === user && s.rp === rp),
    sleutelToevoegen: async (user, rp, s) => {
      if (sleutels.some((x) => x.credential_id === s.credentialId)) return { fout: 'BESTAAT_AL' };
      const id = `p${sleutels.length + 1}`;
      sleutels.push({ id, credential_id: s.credentialId, alg: s.alg, jwk: s.jwk as never, vingerafdruk: s.vingerafdruk, naam: s.naam, transports: s.transports, sign_count: s.signCount, user, rp });
      return { id };
    },
    tellerBijwerken: async (id, n) => { const s = sleutels.find((x) => x.id === id); if (s) s.sign_count = n; },
    omslagOpslaan: async (_u, id, e) => { if (!/^omslag1\./.test(e)) throw new Error('SLEUTELKLUIS_OMSLAG_ONGELDIG'); omslagen.push(`${id}:${e}`); return true; },
    naAanmelding: async () => ({ token: 't', omslagen: [{ ruimte: 'prive', envelop: 'omslag1.a.b.c', aad: 'x' }] }),
    tokenGebruiken: async () => ({ userId: 'u1', ruimte: 'prive' }),
  };
  return { b, sessies, sleutels, omslagen, audit };
}
const vraag = (b: AanmeldBronnen & SleutelBronnen, pad: string, body: Record<string, unknown>, o: { cookie?: string; origin?: string; methode?: string; c?: HostContext } = {}) =>
  eigenDomeinSleutelAntwoord({ methode: o.methode ?? 'POST', pad, headers: { origin: o.origin ?? ORIGIN, ...(o.cookie ? { cookie: `${EIGEN_SESSIE_COOKIE}=${o.cookie}` } : {}) }, body, ctx: o.c ?? ctx }, b).then((a) => ({ status: a?.status ?? 0, json: a ? JSON.parse(a.body || '{}') : null, headers: a?.headers ?? {} }));

export async function main() {
  const n = nep();
  const sessie = (await eigenSessieUitgeven(ctx, { userId: 'u1', grantId: 'g-12345678', authMethode: 'passkey', revocationEpoch: 0 }, n.b))!;
  const sc = sessie.cookie.split(';')[0].split('=')[1];
  check('pad buiten sleutel → null (aanmeldmodule neemt over)', (await eigenDomeinSleutelAntwoord({ methode: 'GET', pad: '/api/owner/domeinen/aanmelden/status', headers: {}, body: {}, ctx }, n.b)) === null);
  check('opties zonder sessie → 401', (await vraag(n.b, SLEUTEL_PADEN.opties, {})).status === 401);
  check('opties met vreemde Origin → 403', (await vraag(n.b, SLEUTEL_PADEN.opties, {}, { cookie: sc, origin: 'https://hub.tarasevych.com' })).status === 403);
  check('opties met GET → 405', (await vraag(n.b, SLEUTEL_PADEN.opties, {}, { cookie: sc, methode: 'GET' })).status === 405);
  const opt = await vraag(n.b, SLEUTEL_PADEN.opties, {}, { cookie: sc });
  check('opties: rp.id = basis in punycode, user.id = vaste handle, PRF met aanmeldzout', opt.status === 200 && opt.json.publicKey.rp.id === basis && opt.json.publicKey.user.id === gebruikerHandle('u1') && typeof opt.json.publicKey.extensions.prf.eval.first === 'string');
  const pk = nieuwePasskey('es256');
  const reg = registreer(pk, opt.json.publicKey.challenge, { rpId: basis, origin: ORIGIN });
  const r1 = await vraag(n.b, SLEUTEL_PADEN.registreren, { uitdagingId: opt.json.uitdagingId, ...reg, transports: ['internal', 'onzin'], omslag: 'omslag1.aa.bb.cc' }, { cookie: sc });
  check('registreren: ok, rp_id = basis, envelop opgeslagen', r1.status === 200 && r1.json.omslag === true && n.sleutels[0]?.rp === basis && n.omslagen.length === 1 && n.sleutels[0].transports.join() === 'internal', JSON.stringify(r1.json));
  check('registreren: dezelfde uitdaging nogmaals → 403', (await vraag(n.b, SLEUTEL_PADEN.registreren, { uitdagingId: opt.json.uitdagingId, ...reg }, { cookie: sc })).status === 403);
  const opt2 = await vraag(n.b, SLEUTEL_PADEN.opties, {}, { cookie: sc });
  check('opties: bestaande sleutel staat in excludeCredentials', opt2.json.publicKey.excludeCredentials.length === 1);
  const pk2 = nieuwePasskey('ed25519');
  const fout1 = await vraag(n.b, SLEUTEL_PADEN.registreren, { uitdagingId: opt2.json.uitdagingId, ...registreer(pk2, opt2.json.publicKey.challenge, { rpId: 'tarasevych.com', origin: ORIGIN }) }, { cookie: sc });
  check('registreren met rpId tarasevych.com → 403 RPID_ONJUIST', fout1.status === 403 && fout1.json.reasonCode === 'PASSKEY_RPID_ONJUIST', JSON.stringify(fout1.json));
  const opt3 = await vraag(n.b, SLEUTEL_PADEN.opties, {}, { cookie: sc });
  const fout2 = await vraag(n.b, SLEUTEL_PADEN.registreren, { uitdagingId: opt3.json.uitdagingId, ...registreer(pk2, opt3.json.publicKey.challenge, { rpId: basis, origin: 'https://kwaad.example' }) }, { cookie: sc });
  check('registreren vanaf een andere origin → 403', fout2.status === 403, JSON.stringify(fout2.json));
  const opt4 = await vraag(n.b, SLEUTEL_PADEN.opties, {}, { cookie: sc });
  const r4 = await vraag(n.b, SLEUTEL_PADEN.registreren, { uitdagingId: opt4.json.uitdagingId, ...registreer(pk2, opt4.json.publicKey.challenge, { rpId: basis, origin: ORIGIN }), omslag: 'geen-omslag' }, { cookie: sc });
  check('registreren met ongeldige envelop → sleutel wel, envelop niet (omslagFout)', r4.status === 200 && r4.json.omslag === false && r4.json.omslagFout === 'SLEUTELKLUIS_OMSLAG_ONGELDIG' && n.sleutels.length === 2);
  // een uitdaging van een ANDERE sessie werkt niet
  const anders = (await eigenSessieUitgeven(ctx, { userId: 'u1', grantId: '', authMethode: 'passkey', revocationEpoch: 0 }, n.b))!;
  const optAnders = await vraag(n.b, SLEUTEL_PADEN.opties, {}, { cookie: anders.cookie.split(';')[0].split('=')[1] });
  const pk3 = nieuwePasskey('es256');
  check('registreren met de uitdaging van een andere sessie → 403', (await vraag(n.b, SLEUTEL_PADEN.registreren, { uitdagingId: optAnders.json.uitdagingId, ...registreer(pk3, optAnders.json.publicKey.challenge, { rpId: basis, origin: ORIGIN }) }, { cookie: sc })).status === 403);

  // aanmelden zonder id.tarasevych.com
  const ao = await vraag(n.b, SLEUTEL_PADEN.aanmeldOpties, {});
  check('aanmeldopties zonder sessie: rpId = basis, alleen sleutels van dit domein', ao.status === 200 && ao.json.publicKey.rpId === basis && ao.json.publicKey.allowCredentials.length === 2);
  pk.teller = 5;
  const bev = bevestig(pk, ao.json.publicKey.challenge, { rpId: basis, origin: ORIGIN });
  const aan = await vraag(n.b, SLEUTEL_PADEN.aanmelden, { uitdagingId: ao.json.uitdagingId, assertie: { ...bev, userHandle: gebruikerHandle('u1') } });
  const nieuwCookie = cookieUit(aan.headers['Set-Cookie']);
  check('aanmelden met directe passkey → 200, sessiecookie, envelop voor de kluis', aan.status === 200 && nieuwCookie.length > 40 && aan.json.kluis?.omslagen?.length === 1, JSON.stringify(aan.json));
  const rec = n.sessies.get(nieuwCookie.split('.')[0]);
  check('sessie: scope eigen_domein, authMethod passkey-eigen-domein', rec?.scope === 'eigen_domein' && rec.authMethod === 'passkey-eigen-domein');
  check('aanmelden: dezelfde uitdaging nogmaals → 403', (await vraag(n.b, SLEUTEL_PADEN.aanmelden, { uitdagingId: ao.json.uitdagingId, assertie: bev })).status === 403);
  const ao2 = await vraag(n.b, SLEUTEL_PADEN.aanmeldOpties, {});
  const terug = await vraag(n.b, SLEUTEL_PADEN.aanmelden, { uitdagingId: ao2.json.uitdagingId, assertie: bevestig(pk, ao2.json.publicKey.challenge, { rpId: basis, origin: ORIGIN, teller: 3 }) });
  check('aanmelden met teruglopende teller → 403 PASSKEY_TELLER_TERUG', terug.json.reasonCode === 'PASSKEY_TELLER_TERUG');
  const ao3 = await vraag(n.b, SLEUTEL_PADEN.aanmeldOpties, {});
  const vreemdeKey = nieuwePasskey('es256');
  check('aanmelden met een onbekende sleutel → 403 SLEUTEL_ONBEKEND', (await vraag(n.b, SLEUTEL_PADEN.aanmelden, { uitdagingId: ao3.json.uitdagingId, assertie: bevestig(vreemdeKey, ao3.json.publicKey.challenge, { rpId: basis, origin: ORIGIN }) })).json.reasonCode === 'PASSKEY_SLEUTEL_ONBEKEND');
  const ao4 = await vraag(n.b, SLEUTEL_PADEN.aanmeldOpties, {});
  check('aanmelden met userHandle van iemand anders → 403', (await vraag(n.b, SLEUTEL_PADEN.aanmelden, { uitdagingId: ao4.json.uitdagingId, assertie: { ...bevestig(pk, ao4.json.publicKey.challenge, { rpId: basis, origin: ORIGIN }), userHandle: gebruikerHandle('u2') } })).status === 403);
  const ao5 = await vraag(n.b, SLEUTEL_PADEN.aanmeldOpties, {});
  check('aanmelden met assertie voor rpId tarasevych.com → 403', (await vraag(n.b, SLEUTEL_PADEN.aanmelden, { uitdagingId: ao5.json.uitdagingId, assertie: bevestig(pk, ao5.json.publicKey.challenge, { rpId: 'tarasevych.com', origin: ORIGIN }) })).status === 403);
  const ao6 = await vraag(n.b, SLEUTEL_PADEN.aanmeldOpties, {}, { origin: 'https://ander.nl', c: { ...ctx, domeinId: '44444444-4444-4444-8444-444444444444', host: 'ander.nl', basisAscii: 'ander.nl' } });
  check('aanmelden op een ander domein: uitdaging hoort niet bij dit domein → 403', (await vraag(n.b, SLEUTEL_PADEN.aanmelden, { uitdagingId: ao6.json.uitdagingId, assertie: bevestig(pk, ao6.json.publicKey.challenge, { rpId: basis, origin: ORIGIN }) })).status === 403);
  check('ontgrendelen zonder sessie → 401', (await vraag(n.b, SLEUTEL_PADEN.ontgrendelen, { token: 't', ruimte: 'prive', dek: '00' })).status === 401);
  check('ontgrendelen met sessie → 200', (await vraag(n.b, SLEUTEL_PADEN.ontgrendelen, { token: 't', ruimte: 'prive', dek: '00' }, { cookie: nieuwCookie })).status === 200);
  check('meldingen: 3 passkey-codes met uk/nl-label in categorie toegang', ['toegevoegd', 'geweigerd', 'aanmelden'].every((x) => categorieVan(`owner.domein.passkey.${x}`) === 'toegang' && Array.isArray(ACTIE_LABELS[`owner.domein.passkey.${x}`])));

  // ------------------------------------------------------------------ echte database
  if (!process.env.DATABASE_URL) {
    console.log('OVERGESLAGEN databasedeel: geen DATABASE_URL');
  } else {
    const { getPool, closePool } = await import('../../server/platform/pg');
    const pool = getPool('systeem');
    const userId = `domein-sleutel-test-${Date.now()}`;
    try {
      const d = databaseSleutelBronnen();
      const id = await d.uitdagingMaken('eigen-domein-aanmelden:x:y', 'c'.repeat(43));
      check('DB uitdaging: andere transactie → niets', (await d.uitdagingInnemen(id, 'eigen-domein-aanmelden:x:z')) === null);
      const [een, twee] = await Promise.all([d.uitdagingInnemen(id, 'eigen-domein-aanmelden:x:y'), d.uitdagingInnemen(id, 'eigen-domein-aanmelden:x:y')]);
      check('DB uitdaging: gelijktijdig twee keer → precies één', [een, twee].filter((x) => x === 'c'.repeat(43)).length === 1 && [een, twee].includes(null));
      const s = { credentialId: `test-${Date.now()}-a`, alg: -7, jwk: { kty: 'EC' }, vingerafdruk: 'f'.repeat(64), naam: 'Тест', aaguid: '', transports: [], be: false, bs: false, signCount: 0 };
      const t = await d.sleutelToevoegen(userId, basis, s);
      check('DB sleutel toegevoegd met rp_id = basis', 'id' in t && (await pool.query('SELECT rp_id FROM app.passkeys WHERE id = $1::uuid', [(t as { id: string }).id])).rows[0]?.rp_id === basis);
      check('DB dezelfde credential nogmaals → BESTAAT_AL', 'fout' in (await d.sleutelToevoegen(userId, basis, s)));
      check('DB sleutelsVoor filtert op rp_id', (await d.sleutelsVoor(userId, basis)).length === 1 && (await d.sleutelsVoor(userId, 'tarasevych.com')).length === 0);
      for (let i = 1; i < 10; i++) await d.sleutelToevoegen(userId, basis, { ...s, credentialId: `${s.credentialId}-${i}`, vingerafdruk: String(i).repeat(64).slice(0, 64) });
      const limiet = await d.sleutelToevoegen(userId, basis, { ...s, credentialId: `${s.credentialId}-x`, vingerafdruk: 'e'.repeat(64) });
      check('DB limiet 10 sleutels per domein', 'fout' in limiet && limiet.fout === 'LIMIET');
      await d.tellerBijwerken((t as { id: string }).id, 7);
      check('DB teller bijgewerkt', Number((await pool.query('SELECT sign_count FROM app.passkeys WHERE id = $1::uuid', [(t as { id: string }).id])).rows[0]?.sign_count) === 7);
      check('DB envelop zonder ingeschakelde kluis → false (niets opgeslagen)', (await d.omslagOpslaan(userId, (t as { id: string }).id, 'omslag1.aa.bb.cc')) === false);
    } finally {
      await pool.query('DELETE FROM app.passkeys WHERE user_id = $1', [userId]);
      await pool.query(`DELETE FROM app.aanmeld_uitdagingen WHERE transactie_id LIKE 'eigen-domein-aanmelden:x:%'`);
      await closePool();
    }
  }

  const mis = resultaten.filter((x) => !x.ok).length;
  console.log(`\n${resultaten.length - mis}/${resultaten.length} geslaagd (domein-001-sleutel)`);
  return mis ? 1 : 0;
}
