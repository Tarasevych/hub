// DOMEIN-001, Віха 3, частина 3.3 — прямий ключ доступу WebAuthn для rp.id власного домену з конвертом omslag1. у Sleutelkluis.
// DOMEIN-001, mijlpaal 3, deel 3.3 — directe WebAuthn-passkey voor de rp.id van het eigen domein met envelop omslag1. in Sleutelkluis.
//
// План, розділ 2.3, контур 2 · Plan, paragraaf 2.3, contour 2:
//   • реєстрація (лише з дійсним сеансом власного домену): rp.id = основа домену в Punycode, origin = https://<цей хост>;
//     ключ зберігається в app.passkeys з rp_id = основа; оглядач може одразу передати конверт omslag1. (DEK простору під
//     KEK = HKDF(PRF(AANMELD_PRF_ZOUT)) цього ключа) — сервер зберігає його в app.sleutelkluis_omslag (soort 'passkey-aanmelden');
//   • вхід цим ключем — без жодного звернення до id.tarasevych.com: лише власник домену, лише ключі з rp_id = основа;
//     після входу — той самий механізм, що й на tarasevych.com: конверт + одноразовий маркер, оглядач відкриває конверт сам.
// PRF-вихід і DEK ніколи не потрапляють на сервер у відкритому вигляді, крім короткого кроку «ontgrendelen», як і на tarasevych.com.
// Виклики одноразові: app.aanmeld_uitdagingen (soort 'passkey'), атомарне погашення. Без нових міграцій.
import { createHash, randomBytes } from 'node:crypto';
import * as kern from '../deploy/goedkeuring/webauthn-kern.mjs';
import { AANMELD_PRF_ZOUT } from '../shared/sleutelkluis';
import { getPool } from '../server/platform/pg';
import { gebruikerHandle } from './toegangssleutels';
import { aanmeldTokenGebruiken, naPasskeyAanmelding, passkeyAanmeldOmslagOpslaan } from './sleutelkluis-aanmelden';
import {
  eigenSessieGeldig, eigenSessieUitgeven, fout, jsonAntwoord, type AanmeldBronnen, type EigenAntwoord, type HostContext,
} from './eigen-domein-aanmelden';

export const SLEUTEL_PADEN = {
  opties: '/api/owner/domeinen/sleutel/opties',
  registreren: '/api/owner/domeinen/sleutel/registreren',
  aanmeldOpties: '/api/owner/domeinen/sleutel/aanmelden/opties',
  aanmelden: '/api/owner/domeinen/sleutel/aanmelden',
  ontgrendelen: '/api/owner/domeinen/sleutel/ontgrendelen',
} as const;
export const SLEUTEL_UITDAGING_MS = 5 * 60 * 1000;
export const SLEUTELS_PER_DOMEIN = 10;
const B64U = /^[A-Za-z0-9_-]+$/;
const TRANSPORTS = new Set(['usb', 'nfc', 'ble', 'internal', 'hybrid', 'smart-card']);
const sha = (s: string) => createHash('sha256').update(s, 'utf8').digest('hex');
const veld = (v: unknown, max: number) => { const t = typeof v === 'string' ? v : ''; return t && t.length <= max && B64U.test(t) ? t : ''; };

export type SleutelRij = { id: string; credential_id: string; alg: number; jwk: kern.Jwk; vingerafdruk: string; naam: string; transports: string[]; sign_count: number };
export type SleutelBronnen = {
  uitdagingMaken: (transactie: string, uitdaging: string) => Promise<string>;
  uitdagingInnemen: (uitdagingId: string, transactie: string) => Promise<string | null>;
  sleutelsVoor: (userId: string, rpId: string) => Promise<SleutelRij[]>;
  sleutelToevoegen: (userId: string, rpId: string, s: { credentialId: string; alg: number; jwk: unknown; vingerafdruk: string; naam: string; aaguid: string; transports: string[]; be: boolean; bs: boolean; signCount: number }) => Promise<{ id: string } | { fout: 'BESTAAT_AL' | 'LIMIET' }>;
  tellerBijwerken: (id: string, signCount: number) => Promise<void>;
  omslagOpslaan: (userId: string, passkeyId: string, envelop: string) => Promise<boolean>;
  naAanmelding: (userId: string, passkeyId: string, sessieId: string) => Promise<unknown | null>;
  tokenGebruiken: (token: unknown, ruimte: unknown, dek: unknown) => Promise<{ userId: string; ruimte: string }>;
};

const transactieRegistreren = (sessieId: string) => `eigen-domein-registratie:${sessieId}`;
const transactieAanmelden = (ctx: HostContext) => `eigen-domein-aanmelden:${ctx.domeinId}:${ctx.host}`;
const origineVan = (ctx: HostContext) => `https://${ctx.host}`;

/** Лише POST з Origin цього самого хоста. · Alleen POST met de Origin van deze host. */
function poortFout(v: { methode: string; headers: Readonly<Record<string, string | string[] | undefined>> }, ctx: HostContext): EigenAntwoord | null {
  if (v.methode !== 'POST') return fout(405, 'METHODE');
  const origin = String(v.headers.origin || '');
  if (origin !== origineVan(ctx)) return fout(403, origin ? 'CSRF_ORIGIN_DENIED' : 'CSRF_ORIGIN_REQUIRED');
  return null;
}

/**
 * Відповідь для /api/owner/domeinen/sleutel/* або null, якщо шлях не цей. · Antwoord voor de sleutelpaden, of null.
 */
export async function eigenDomeinSleutelAntwoord(
  v: { methode: string; pad: string; headers: Readonly<Record<string, string | string[] | undefined>>; body: Record<string, unknown>; ctx: HostContext },
  b: AanmeldBronnen & SleutelBronnen,
): Promise<EigenAntwoord | null> {
  if (!(Object.values(SLEUTEL_PADEN) as string[]).includes(v.pad)) return null;
  const { ctx } = v;
  const poort = poortFout(v, ctx);
  if (poort) return poort;

  if (v.pad === SLEUTEL_PADEN.opties) {
    const s = await eigenSessieGeldig(v.headers, ctx, b);
    if (!s) return fout(401, 'EIGEN_SESSIE_VEREIST');
    const bestaand = await b.sleutelsVoor(ctx.userId, ctx.basisAscii);
    if (bestaand.length >= SLEUTELS_PER_DOMEIN) return fout(409, 'PASSKEY_LIMIET');
    const uitdaging = randomBytes(32).toString('base64url');
    const uitdagingId = await b.uitdagingMaken(transactieRegistreren(s.id), uitdaging);
    return jsonAntwoord(200, {
      uitdagingId,
      publicKey: {
        challenge: uitdaging,
        rp: { id: ctx.basisAscii, name: 'Mijn Ruimte' },
        user: { id: gebruikerHandle(ctx.userId), name: ctx.basisAscii, displayName: ctx.basisAscii },
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -8 }, { type: 'public-key', alg: -257 }],
        timeout: 120000, attestation: 'none',
        authenticatorSelection: { residentKey: 'preferred', requireResidentKey: false, userVerification: 'required' },
        excludeCredentials: bestaand.map((r) => ({ type: 'public-key', id: r.credential_id })),
        // PRF уже під час створення (ключі безпеки вмикають hmac-secret лише тоді). · PRF al bij het aanmaken.
        extensions: { prf: { eval: { first: AANMELD_PRF_ZOUT } } },
      },
    });
  }

  if (v.pad === SLEUTEL_PADEN.registreren) {
    const s = await eigenSessieGeldig(v.headers, ctx, b);
    if (!s) return fout(401, 'EIGEN_SESSIE_VEREIST');
    const uitdagingId = veld(v.body.uitdagingId, 64);
    const credentialId = veld(v.body.credentialId, 1400), clientDataJSON = veld(v.body.clientDataJSON, 8192), attestationObject = veld(v.body.attestationObject, 65536);
    if (!uitdagingId || !credentialId || !clientDataJSON || !attestationObject) return fout(400, 'PASSKEY_ANTWOORD_ONGELDIG');
    const uitdaging = await b.uitdagingInnemen(uitdagingId, transactieRegistreren(s.id));
    if (!uitdaging) return fout(403, 'UITDAGING_ONGELDIG');
    const r = kern.verifieerRegistratie({ credentialId, clientDataJSON, attestationObject, verwachteUitdaging: uitdaging, rpId: ctx.basisAscii, origins: [origineVan(ctx)] });
    if (!r.ok) { await b.audit(ctx.userId, 'owner.domein.passkey.geweigerd', 'denied', { code: r.code }); return fout(403, `PASSKEY_${r.code}`); }
    const ok = r as Extract<typeof r, { ok: true }>;
    const aaguid = /^[0-9a-f]{32}$/.test(ok.aaguid) && !/^0{32}$/.test(ok.aaguid) ? ok.aaguid : '';
    const naam = String(v.body.naam ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || `Passkey · ${ctx.basisAscii}`.slice(0, 60);
    const transports = Array.isArray(v.body.transports) ? [...new Set(v.body.transports.map(String).filter((t) => TRANSPORTS.has(t)))].slice(0, 6) : [];
    const vlaggen = Number(ok.vlaggen) || 0;
    const toegevoegd = await b.sleutelToevoegen(ctx.userId, ctx.basisAscii, { credentialId: ok.credentialId, alg: ok.alg, jwk: ok.jwk, vingerafdruk: ok.vingerafdruk, naam, aaguid, transports, be: (vlaggen & kern.VLAG.BE) !== 0, bs: (vlaggen & kern.VLAG.BS) !== 0, signCount: Math.max(0, Number(ok.signCount) || 0) });
    if ('fout' in toegevoegd) return fout(409, toegevoegd.fout === 'LIMIET' ? 'PASSKEY_LIMIET' : 'PASSKEY_BESTAAT_AL');
    let omslag = false;
    const envelop = typeof v.body.omslag === 'string' ? v.body.omslag : '';
    if (envelop) {
      try { omslag = await b.omslagOpslaan(ctx.userId, toegevoegd.id, envelop); }
      catch { return jsonAntwoord(200, { ok: true, passkeyId: toegevoegd.id, omslag: false, omslagFout: 'SLEUTELKLUIS_OMSLAG_ONGELDIG' }); }
    }
    await b.audit(ctx.userId, 'owner.domein.passkey.toegevoegd', 'success', { vingerafdruk: ok.vingerafdruk.slice(0, 16), omslag, domein: ctx.domeinId.slice(0, 8) });
    return jsonAntwoord(200, { ok: true, passkeyId: toegevoegd.id, omslag });
  }

  if (v.pad === SLEUTEL_PADEN.aanmeldOpties) {
    const sleutels = await b.sleutelsVoor(ctx.userId, ctx.basisAscii);
    const uitdaging = randomBytes(32).toString('base64url');
    const uitdagingId = await b.uitdagingMaken(transactieAanmelden(ctx), uitdaging);
    return jsonAntwoord(200, {
      uitdagingId,
      publicKey: {
        challenge: uitdaging, rpId: ctx.basisAscii, timeout: 120000, userVerification: 'required',
        allowCredentials: sleutels.map((r) => ({ type: 'public-key', id: r.credential_id, ...(r.transports?.length ? { transports: r.transports } : {}) })),
        extensions: { prf: { eval: { first: AANMELD_PRF_ZOUT } } },
      },
    });
  }

  if (v.pad === SLEUTEL_PADEN.aanmelden) {
    const uitdagingId = veld(v.body.uitdagingId, 64);
    const a = (v.body.assertie && typeof v.body.assertie === 'object' ? v.body.assertie : {}) as Record<string, unknown>;
    const assertie = { credentialId: veld(a.credentialId, 1400), clientDataJSON: veld(a.clientDataJSON, 8192), authenticatorData: veld(a.authenticatorData, 8192), signature: veld(a.signature, 2048) };
    if (!uitdagingId || Object.values(assertie).some((x) => !x)) return fout(400, 'PASSKEY_ANTWOORD_ONGELDIG');
    const uitdaging = await b.uitdagingInnemen(uitdagingId, transactieAanmelden(ctx));
    if (!uitdaging) return fout(403, 'UITDAGING_ONGELDIG');
    const userHandle = typeof a.userHandle === 'string' ? a.userHandle : '';
    if (userHandle && userHandle !== gebruikerHandle(ctx.userId)) return fout(403, 'PASSKEY_ONBEKEND');
    const sleutels = await b.sleutelsVoor(ctx.userId, ctx.basisAscii);
    const r = kern.verifieerAssertie({ assertie, verwachteUitdaging: uitdaging, rpId: ctx.basisAscii, origins: [origineVan(ctx)],
      sleutels: sleutels.map((s) => ({ credentialId: s.credential_id, alg: s.alg, jwk: s.jwk, label: s.naam, vingerafdruk: s.vingerafdruk })) });
    if (!r.ok) { await b.audit(ctx.userId, 'owner.domein.passkey.geweigerd', 'denied', { code: r.code }); return fout(403, `PASSKEY_${r.code}`); }
    const ok = r as Extract<typeof r, { ok: true }>;
    const sleutel = sleutels.find((s) => s.credential_id === ok.credentialId)!;
    if (!kern.tellerOk(Number(sleutel.sign_count), ok.signCount)) { await b.audit(ctx.userId, 'owner.domein.passkey.geweigerd', 'denied', { code: 'TELLER_TERUG' }); return fout(403, 'PASSKEY_TELLER_TERUG'); }
    const g = await b.gebruiker(ctx.userId);
    if (!g || g.status === 'blocked' || g.status === 'deleted' || Number(g.retiredAt || 0) > 0) return fout(403, 'ACCOUNT_GEBLOKKEERD');
    await b.tellerBijwerken(sleutel.id, Math.max(0, ok.signCount));
    const stand = await b.intrekking(ctx.userId);
    const nieuw = await eigenSessieUitgeven(ctx, { userId: ctx.userId, grantId: '', authMethode: 'passkey-eigen-domein', revocationEpoch: stand.epoch }, b);
    if (!nieuw) return fout(500, 'SESSIE_MISLUKT');
    const kluis = await b.naAanmelding(ctx.userId, sleutel.id, nieuw.id).catch(() => null);
    await b.audit(ctx.userId, 'owner.domein.passkey.aanmelden', 'success', { vingerafdruk: sleutel.vingerafdruk.slice(0, 16), domein: ctx.domeinId.slice(0, 8), kluis: Boolean(kluis) });
    return jsonAntwoord(200, { ok: true, ...(kluis ? { kluis } : {}) }, { 'Set-Cookie': [nieuw.cookie] });
  }

  // ontgrendelen: оглядач відкрив конверт PRF цього входу й надсилає DEK (одноразовий маркер, 2 хв). · De browser opende de envelop.
  const s = await eigenSessieGeldig(v.headers, ctx, b);
  if (!s) return fout(401, 'EIGEN_SESSIE_VEREIST');
  try {
    const r = await b.tokenGebruiken(v.body.token, v.body.ruimte, v.body.dek);
    if (r.userId !== ctx.userId) return fout(403, 'SLEUTELKLUIS_TOKEN_ONGELDIG');
    return jsonAntwoord(200, { ok: true, ruimte: r.ruimte });
  } catch (e) {
    const code = String((e as { code?: string; message?: string }).code || (e as Error).message || 'SLEUTELKLUIS_TOKEN_ONGELDIG').replace(/[^A-Z0-9_]/g, '').slice(0, 60) || 'SLEUTELKLUIS_TOKEN_ONGELDIG';
    return fout(403, code);
  }
}

// ------------------------------------------------------------------------------------------------ база · database
/** Справжні джерела: app.aanmeld_uitdagingen, app.passkeys (rp_id), Sleutelkluis. · Echte bronnen. */
export function databaseSleutelBronnen(): SleutelBronnen {
  const sys = () => getPool('systeem');
  return {
    uitdagingMaken: async (transactie, uitdaging) => {
      const id = randomBytes(24).toString('base64url');
      await sys().query(`DELETE FROM app.aanmeld_uitdagingen WHERE verloopt_op < now() - interval '1 day' AND transactie_id LIKE 'eigen-domein-%'`);
      await sys().query(`INSERT INTO app.aanmeld_uitdagingen (soort, sleutel_hash, transactie_id, uitdaging, verloopt_op) VALUES ('passkey', $1, $2, $3, now() + ($4::int * interval '1 millisecond'))`,
        [sha(id), transactie.slice(0, 120), uitdaging, SLEUTEL_UITDAGING_MS]);
      return id;
    },
    uitdagingInnemen: async (uitdagingId, transactie) => {
      const { rows } = await sys().query(`UPDATE app.aanmeld_uitdagingen SET gebruikt_op = now()
        WHERE sleutel_hash = $1 AND transactie_id = $2 AND soort = 'passkey' AND gebruikt_op IS NULL AND verloopt_op > now() RETURNING uitdaging`, [sha(uitdagingId), transactie.slice(0, 120)]);
      return rows[0]?.uitdaging ?? null;
    },
    sleutelsVoor: async (userId, rpId) => (await sys().query(
      'SELECT id::text AS id, credential_id, alg, jwk, vingerafdruk, naam, transports, sign_count FROM app.passkeys WHERE user_id = $1 AND rp_id = $2 ORDER BY aangemaakt_op, id', [userId, rpId])).rows.map((r) => ({ ...r, sign_count: Number(r.sign_count) || 0 })),
    sleutelToevoegen: async (userId, rpId, s) => {
      const c = await sys().connect();
      try {
        await c.query('BEGIN');
        await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`eigen-domein-passkey:${userId}:${rpId}`]);
        const n = Number((await c.query('SELECT count(*)::int AS n FROM app.passkeys WHERE user_id = $1 AND rp_id = $2', [userId, rpId])).rows[0]?.n || 0);
        if (n >= SLEUTELS_PER_DOMEIN) { await c.query('ROLLBACK'); return { fout: 'LIMIET' as const }; }
        const { rows } = await c.query(`INSERT INTO app.passkeys (user_id, credential_id, alg, jwk, vingerafdruk, naam, aaguid, transports, backup_eligible, backup_state, sign_count, rp_id)
          VALUES ($1, $2, $3, $4::jsonb, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING id::text AS id`,
          [userId, s.credentialId, s.alg, JSON.stringify(s.jwk), s.vingerafdruk, s.naam, s.aaguid, s.transports, s.be, s.bs, s.signCount, rpId]);
        await c.query('COMMIT');
        return { id: rows[0].id as string };
      } catch (e) {
        await c.query('ROLLBACK').catch(() => undefined);
        if ((e as { code?: string }).code === '23505') return { fout: 'BESTAAT_AL' as const };
        throw e;
      } finally { c.release(); }
    },
    tellerBijwerken: async (id, signCount) => { await sys().query('UPDATE app.passkeys SET sign_count = GREATEST(sign_count, $2), laatst_gebruikt_op = now() WHERE id = $1::uuid', [id, signCount]); },
    omslagOpslaan: (userId, passkeyId, envelop) => passkeyAanmeldOmslagOpslaan({ userId, ruimte: 'prive' }, passkeyId, envelop),
    naAanmelding: (userId, passkeyId, sessieId) => naPasskeyAanmelding(userId, passkeyId, [sessieId]),
    tokenGebruiken: (token, ruimte, dek) => aanmeldTokenGebruiken(token, ruimte, dek),
  };
}
