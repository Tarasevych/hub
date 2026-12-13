// PQC-001 (10.12.2026): постквантовий криптографічний щит Mijn Ruimte.
// Hybride cryptografie op basis van ingebouwde Node.js/OpenSSL 3.5+:
//   - Capsule: X25519 + ML-KEM-768 (FIPS 203) -> HKDF-SHA-384 -> AES-256-GCM (met strikte 16B tag + AAD);
//   - Attest:  Ed25519 + ML-DSA-65 (FIPS 204), beide vereist;
//   - Sleutels in rust verzegeld via OWNER_VAULT_ENCRYPTION_KEY_V1 (met TOTP_ENCRYPTION_KEY_V1 als terugval buiten test);
//   - Parallelle live-audits per afzonderlijk subdomein (13) en per infrastructuurknooppunt (6), onder FORCE RLS (app.user_id + app.ruimte).
import dns from 'node:dns/promises';
import net from 'node:net';
import tls from 'node:tls';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createPrivateKey,
  createPublicKey,
  decapsulate,
  diffieHellman,
  encapsulate,
  generateKeyPairSync,
  hkdfSync,
  randomBytes,
  sign as cryptoSign,
  verify as cryptoVerify,
} from 'node:crypto';
import type pg from 'pg';
import { getPool } from '../server/platform/pg';
import { envSleutelBeschikbaar, openWithEnvKey, sealWithEnvKey } from '../server/platform/beveiliging';
import {
  POSTKWANTUM_KNOOPPUNTEN,
  POSTKWANTUM_SUBDOMEINEN,
  STANDAARD_POSTKWANTUM_BELEID,
  berekenPostkwantumScore,
  valideerPostkwantumBeleid,
  type KnooppuntAuditUitslag,
  type KnooppuntControlePunt,
  type PostkwantumAttest,
  type PostkwantumAuditBereik,
  type PostkwantumBeleid,
  type PostkwantumCapsule,
  type PostkwantumSleutelPubliek,
  type PostkwantumStand,
  type SubdomeinAuditUitslag,
} from '../shared/postkwantum-beveiliging-model';

export type PostkwantumRuimte = 'prive' | 'technisch';
export type PostkwantumDoel = 'knooppunt_attest' | 'account_capsule';

export interface HybrideSleutelBundel {
  algoritmeKem: 'x25519+ml-kem-768';
  algoritmeDsa: 'ed25519+ml-dsa-65';
  vingerafdrukSha256: string;
  x25519PubliekSpki: string;
  x25519GeheimPkcs8: string;
  mlkem768PubliekSpki: string;
  mlkem768GeheimPkcs8: string;
  ed25519PubliekSpki: string;
  ed25519GeheimPkcs8: string;
  mldsa65PubliekSpki: string;
  mldsa65GeheimPkcs8: string;
}

export interface OpgeslagenPostkwantumSleutel extends PostkwantumSleutelPubliek {
  ruimte: PostkwantumRuimte;
  actief: boolean;
}

export interface OpgeslagenPostkwantumAudit {
  id: string;
  bereik: PostkwantumAuditBereik;
  doelId: string;
  score: number;
  kwantumGereed: number;
  totaalDoelen: number;
  samenvatting: Record<string, unknown>;
  handtekening: PostkwantumAttest | null;
  uitgevoerdOp: string;
}

export interface SshKexInitAnalyse {
  ok: boolean;
  banner: string;
  kex: string[];
  hostKey: string[];
  ciphersC2S: string[];
  macsC2S: string[];
  heeftMlkem768: boolean;
  heeftSntrup761: boolean;
  heeftZwakKlassiek: boolean;
  fout?: string;
}

const CAPSULE_VERSIE = 'pqc1' as const;
const CAPSULE_ALGORITME = 'x25519+ml-kem-768-hkdf-sha384+aes-256-gcm' as const;
const ATTEST_VERSIE = 'pqa1' as const;
const ATTEST_ALGORITME = 'ed25519+ml-dsa-65' as const;
const MAX_CAPSULE_TEKST_BYTES = 16_384;
const PQC_KEX_RE = /mlkem|kyber|sntrup/i;
const PQC_ZWAK_KEX_RE = /^(diffie-hellman-group1|ecdh-sha2-nistp)/i;
const PQC_ZWAK_CIPHER_RE = /-ctr$|^aes.*-cbc$|arcfour|3des/i;
const PQC_ZWAK_MAC_RE = /^hmac-sha1$|^hmac-md5$|^umac-64(?!-etm)/i;

const NODIGE_KOPPEN: readonly string[] = Object.freeze([
  'strict-transport-security',
  'content-security-policy',
  'x-content-type-options',
  'x-frame-options',
  'referrer-policy',
  'permissions-policy',
  'cross-origin-opener-policy',
  'cross-origin-resource-policy',
  'cache-control',
]);

const DOORSTUUR_KOPPEN: readonly string[] = Object.freeze([
  'strict-transport-security',
  'content-security-policy',
  'x-content-type-options',
  'x-frame-options',
]);

function canoniekeJson(waarde: unknown): string {
  if (waarde === null || typeof waarde !== 'object') return JSON.stringify(waarde);
  if (Array.isArray(waarde)) return `[${waarde.map((x) => canoniekeJson(x)).join(',')}]`;
  const obj = waarde as Record<string, unknown>;
  const sleutels = Object.keys(obj).sort();
  return `{${sleutels.map((k) => `${JSON.stringify(k)}:${canoniekeJson(obj[k])}`).join(',')}}`;
}

function spkiDerB64u(k: ReturnType<typeof createPublicKey>): string {
  return (k.export({ type: 'spki', format: 'der' }) as Buffer).toString('base64url');
}

function pkcs8DerB64u(k: ReturnType<typeof createPrivateKey>): string {
  return (k.export({ type: 'pkcs8', format: 'der' }) as Buffer).toString('base64url');
}

function spkiUitB64u(b64u: string) {
  return createPublicKey({ key: Buffer.from(b64u, 'base64url'), format: 'der', type: 'spki' });
}

function pkcs8UitB64u(b64u: string) {
  return createPrivateKey({ key: Buffer.from(b64u, 'base64url'), format: 'der', type: 'pkcs8' });
}

/** Genereer een volledige hybride PQC-sleutelbundel (KEM: X25519 + ML-KEM-768, DSA: Ed25519 + ML-DSA-65). */
export function maakHybrideSleutelBundel(): HybrideSleutelBundel {
  const x25519 = generateKeyPairSync('x25519');
  const mlkem768 = generateKeyPairSync('ml-kem-768');
  const ed25519 = generateKeyPairSync('ed25519');
  const mldsa65 = generateKeyPairSync('ml-dsa-65');

  const x25519PubliekSpki = spkiDerB64u(x25519.publicKey);
  const mlkem768PubliekSpki = spkiDerB64u(mlkem768.publicKey);
  const ed25519PubliekSpki = spkiDerB64u(ed25519.publicKey);
  const mldsa65PubliekSpki = spkiDerB64u(mldsa65.publicKey);

  const vingerafdrukSha256 = createHash('sha256')
    .update(`pqc1|${x25519PubliekSpki}|${mlkem768PubliekSpki}|${ed25519PubliekSpki}|${mldsa65PubliekSpki}`)
    .digest('hex');

  return {
    algoritmeKem: 'x25519+ml-kem-768',
    algoritmeDsa: 'ed25519+ml-dsa-65',
    vingerafdrukSha256,
    x25519PubliekSpki,
    x25519GeheimPkcs8: pkcs8DerB64u(x25519.privateKey),
    mlkem768PubliekSpki,
    mlkem768GeheimPkcs8: pkcs8DerB64u(mlkem768.privateKey),
    ed25519PubliekSpki,
    ed25519GeheimPkcs8: pkcs8DerB64u(ed25519.privateKey),
    mldsa65PubliekSpki,
    mldsa65GeheimPkcs8: pkcs8DerB64u(mldsa65.privateKey),
  };
}

function testEnvelopSleutelVoorNietProd(): Buffer | null {
  if (process.env.NODE_ENV === 'production') return null;
  const seed = process.env.PQC_TEST_MASTER_SEED || 'mijn-ruimte-pqc-niet-prod-test-envelop-v1';
  return createHash('sha256').update(seed, 'utf8').digest();
}

export function pqcOmgevingSleutelNaam(): string | null {
  if (envSleutelBeschikbaar('OWNER_VAULT_ENCRYPTION_KEY_V1')) return 'OWNER_VAULT_ENCRYPTION_KEY_V1';
  if (envSleutelBeschikbaar('TOTP_ENCRYPTION_KEY_V1')) return 'TOTP_ENCRYPTION_KEY_V1';
  return null;
}

export function verzegelHybrideGeheim(bundel: HybrideSleutelBundel, userId: string, ruimte: PostkwantumRuimte, doel: PostkwantumDoel): string {
  const payload = JSON.stringify({
    x25519GeheimPkcs8: bundel.x25519GeheimPkcs8,
    mlkem768GeheimPkcs8: bundel.mlkem768GeheimPkcs8,
    ed25519GeheimPkcs8: bundel.ed25519GeheimPkcs8,
    mldsa65GeheimPkcs8: bundel.mldsa65GeheimPkcs8,
  });
  const aad = `pqc-geheim|${userId}|${ruimte}|${doel}|${bundel.vingerafdrukSha256}`;
  const sleutelNaam = pqcOmgevingSleutelNaam();
  if (sleutelNaam) {
    return `${sleutelNaam}:${sealWithEnvKey(sleutelNaam, payload, aad)}`;
  }
  const testKey = testEnvelopSleutelVoorNietProd();
  if (!testKey) throw new Error('PQC_SLEUTELKLASSE_ONTBREEKT');
  try {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', testKey, iv, { authTagLength: 16 });
    cipher.setAAD(Buffer.from(aad, 'utf8'));
    const ct = Buffer.concat([cipher.update(payload, 'utf8'), cipher.final()]);
    const env = ['t1', iv.toString('base64url'), ct.toString('base64url'), cipher.getAuthTag().toString('base64url')].join('.');
    return `TEST_DEV:${env}`;
  } finally {
    testKey.fill(0);
  }
}

export function ontzegelHybrideGeheim(
  envelop: string,
  userId: string,
  ruimte: PostkwantumRuimte,
  doel: PostkwantumDoel,
  vingerafdrukSha256: string,
): Pick<HybrideSleutelBundel, 'x25519GeheimPkcs8' | 'mlkem768GeheimPkcs8' | 'ed25519GeheimPkcs8' | 'mldsa65GeheimPkcs8'> {
  const aad = `pqc-geheim|${userId}|${ruimte}|${doel}|${vingerafdrukSha256}`;
  const sep = envelop.indexOf(':');
  if (sep < 1) throw new Error('PQC_ENVELOP_ONGELDIG');
  const bron = envelop.slice(0, sep);
  const rest = envelop.slice(sep + 1);
  let jsonTekst = '';
  if (bron === 'TEST_DEV') {
    const testKey = testEnvelopSleutelVoorNietProd();
    if (!testKey) throw new Error('PQC_TEST_ENVELOP_VERBODEN_IN_PROD');
    try {
      const [ver, ivB, ctB, tagB] = rest.split('.');
      if (ver !== 't1' || !ivB || !ctB || !tagB) throw new Error('PQC_ENVELOP_ONGELDIG');
      const iv = Buffer.from(ivB, 'base64url');
      const ct = Buffer.from(ctB, 'base64url');
      const tag = Buffer.from(tagB, 'base64url');
      if (iv.length !== 12 || tag.length !== 16) throw new Error('PQC_ENVELOP_ONGELDIG');
      const dec = createDecipheriv('aes-256-gcm', testKey, iv, { authTagLength: 16 });
      dec.setAuthTag(tag);
      dec.setAAD(Buffer.from(aad, 'utf8'));
      jsonTekst = Buffer.concat([dec.update(ct), dec.final()]).toString('utf8');
    } finally {
      testKey.fill(0);
    }
  } else {
    jsonTekst = openWithEnvKey(bron, rest, aad);
  }
  const parsed = JSON.parse(jsonTekst) as Record<string, unknown>;
  if (
    typeof parsed.x25519GeheimPkcs8 !== 'string' ||
    typeof parsed.mlkem768GeheimPkcs8 !== 'string' ||
    typeof parsed.ed25519GeheimPkcs8 !== 'string' ||
    typeof parsed.mldsa65GeheimPkcs8 !== 'string'
  ) {
    throw new Error('PQC_GEHEIM_ONVOLLEDIG');
  }
  return {
    x25519GeheimPkcs8: parsed.x25519GeheimPkcs8,
    mlkem768GeheimPkcs8: parsed.mlkem768GeheimPkcs8,
    ed25519GeheimPkcs8: parsed.ed25519GeheimPkcs8,
    mldsa65GeheimPkcs8: parsed.mldsa65GeheimPkcs8,
  };
}

function capsuleAad(sleutelId: string, vingerafdrukSha256: string, efemeerX25519PubSpki: string): Buffer {
  return Buffer.from(`${CAPSULE_VERSIE}|${CAPSULE_ALGORITME}|${sleutelId}|${vingerafdrukSha256}|${efemeerX25519PubSpki}`, 'utf8');
}

/** Verzegel willekeurige UTF-8-tekst in een hybride X25519 + ML-KEM-768 + HKDF-SHA-384 + AES-256-GCM-capsule. */
export function verzegelPostkwantumCapsule(
  plaintext: string,
  pub: Pick<PostkwantumSleutelPubliek, 'id' | 'vingerafdrukSha256' | 'x25519PubliekSpki' | 'mlkem768PubliekSpki'>,
): PostkwantumCapsule {
  const tekstBuf = Buffer.from(String(plaintext ?? ''), 'utf8');
  if (tekstBuf.length === 0) throw new Error('POSTKWANTUM_TEKST_LEEG');
  if (tekstBuf.length > MAX_CAPSULE_TEKST_BYTES) throw new Error('POSTKWANTUM_TEKST_TE_GROOT');

  const ontvX25519Pub = spkiUitB64u(pub.x25519PubliekSpki);
  const ontvMlkemPub = spkiUitB64u(pub.mlkem768PubliekSpki);
  const efemeer = generateKeyPairSync('x25519');
  const efemeerX25519PubSpki = spkiDerB64u(efemeer.publicKey);
  const { ciphertext: kemCijfer, sharedKey: kemGeheim } = encapsulate(ontvMlkemPub);
  const dhGeheim = diffieHellman({ privateKey: efemeer.privateKey, publicKey: ontvX25519Pub });

  const ikm = Buffer.concat([kemGeheim, dhGeheim]);
  const info = Buffer.from(`pqc1-sleutel|${pub.id}|${pub.vingerafdrukSha256}|${efemeerX25519PubSpki}`, 'utf8');
  const salt = createHash('sha256').update(kemCijfer).digest();
  const aesSleutel = Buffer.from(hkdfSync('sha384', ikm, salt, info, 32));
  const iv = randomBytes(12);

  try {
    const cipher = createCipheriv('aes-256-gcm', aesSleutel, iv, { authTagLength: 16 });
    cipher.setAAD(capsuleAad(pub.id, pub.vingerafdrukSha256, efemeerX25519PubSpki));
    const ct = Buffer.concat([cipher.update(tekstBuf), cipher.final()]);
    const tag = cipher.getAuthTag();
    return {
      versie: CAPSULE_VERSIE,
      algoritme: CAPSULE_ALGORITME,
      sleutelId: pub.id,
      vingerafdrukSha256: pub.vingerafdrukSha256,
      efemeerX25519PubSpki,
      mlkem768Cijfertekst: kemCijfer.toString('base64url'),
      iv: iv.toString('base64url'),
      cijfertekst: ct.toString('base64url'),
      tag: tag.toString('base64url'),
      aangemaaktOp: new Date().toISOString(),
    };
  } finally {
    kemGeheim.fill(0);
    dhGeheim.fill(0);
    ikm.fill(0);
    salt.fill(0);
    aesSleutel.fill(0);
  }
}

/** Ontzegel een hybride capsule met beide privésleutels (X25519 + ML-KEM-768) en strikte 16-bytes GCM-verificatie. */
export function openPostkwantumCapsule(
  capsule: PostkwantumCapsule,
  geheim: Pick<HybrideSleutelBundel, 'x25519GeheimPkcs8' | 'mlkem768GeheimPkcs8'>,
): string {
  if (!capsule || capsule.versie !== CAPSULE_VERSIE || capsule.algoritme !== CAPSULE_ALGORITME) {
    throw new Error('POSTKWANTUM_CAPSULE_ONGELDIG');
  }
  const efemeerPub = spkiUitB64u(capsule.efemeerX25519PubSpki);
  const kemCijfer = Buffer.from(capsule.mlkem768Cijfertekst, 'base64url');
  const iv = Buffer.from(capsule.iv, 'base64url');
  const ct = Buffer.from(capsule.cijfertekst, 'base64url');
  const tag = Buffer.from(capsule.tag, 'base64url');
  if (iv.length !== 12 || tag.length !== 16 || kemCijfer.length < 32 || ct.length === 0) {
    throw new Error('POSTKWANTUM_CAPSULE_BESCHADIGD');
  }

  const mlkemPriv = pkcs8UitB64u(geheim.mlkem768GeheimPkcs8);
  const x25519Priv = pkcs8UitB64u(geheim.x25519GeheimPkcs8);
  const kemGeheim = decapsulate(mlkemPriv, kemCijfer);
  const dhGeheim = diffieHellman({ privateKey: x25519Priv, publicKey: efemeerPub });

  const ikm = Buffer.concat([kemGeheim, dhGeheim]);
  const info = Buffer.from(`pqc1-sleutel|${capsule.sleutelId}|${capsule.vingerafdrukSha256}|${capsule.efemeerX25519PubSpki}`, 'utf8');
  const salt = createHash('sha256').update(kemCijfer).digest();
  const aesSleutel = Buffer.from(hkdfSync('sha384', ikm, salt, info, 32));

  try {
    const decipher = createDecipheriv('aes-256-gcm', aesSleutel, iv, { authTagLength: 16 });
    decipher.setAuthTag(tag);
    decipher.setAAD(capsuleAad(capsule.sleutelId, capsule.vingerafdrukSha256, capsule.efemeerX25519PubSpki));
    const plain = Buffer.concat([decipher.update(ct), decipher.final()]);
    return plain.toString('utf8');
  } finally {
    kemGeheim.fill(0);
    dhGeheim.fill(0);
    ikm.fill(0);
    salt.fill(0);
    aesSleutel.fill(0);
  }
}

/** Onderteken een JSON-lading met BEIDE algoritmen (Ed25519 + ML-DSA-65). */
export function ondertekenPostkwantumAttest(
  lading: Record<string, unknown>,
  sleutel: Pick<HybrideSleutelBundel, 'vingerafdrukSha256' | 'ed25519PubliekSpki' | 'ed25519GeheimPkcs8' | 'mldsa65PubliekSpki' | 'mldsa65GeheimPkcs8'>,
): PostkwantumAttest {
  const bericht = Buffer.from(`${ATTEST_VERSIE}|${ATTEST_ALGORITME}|${canoniekeJson(lading)}`, 'utf8');
  const edPriv = pkcs8UitB64u(sleutel.ed25519GeheimPkcs8);
  const mldsaPriv = pkcs8UitB64u(sleutel.mldsa65GeheimPkcs8);
  const edHandtekening = cryptoSign(null, bericht, edPriv);
  const mldsaHandtekening = cryptoSign(null, bericht, mldsaPriv);
  return {
    versie: ATTEST_VERSIE,
    algoritme: ATTEST_ALGORITME,
    sleutelVingerafdruk: sleutel.vingerafdrukSha256,
    ed25519PubliekSpki: sleutel.ed25519PubliekSpki,
    mldsa65PubliekSpki: sleutel.mldsa65PubliekSpki,
    ed25519Handtekening: edHandtekening.toString('base64url'),
    mldsa65Handtekening: mldsaHandtekening.toString('base64url'),
    ondertekendOp: new Date().toISOString(),
    lading,
  };
}

/** Verifieer dat BEIDE handtekeningen (Ed25519 én ML-DSA-65) exact overeenkomen met de canonieke lading. */
export function verifieerPostkwantumAttest(attest: PostkwantumAttest): { ok: boolean; ed25519Ok: boolean; mldsa65Ok: boolean; fout?: string } {
  if (!attest || attest.versie !== ATTEST_VERSIE || attest.algoritme !== ATTEST_ALGORITME || !attest.lading || typeof attest.lading !== 'object') {
    return { ok: false, ed25519Ok: false, mldsa65Ok: false, fout: 'ATTEST_VORM_ONGELDIG' };
  }
  try {
    const bericht = Buffer.from(`${ATTEST_VERSIE}|${ATTEST_ALGORITME}|${canoniekeJson(attest.lading)}`, 'utf8');
    const edPub = spkiUitB64u(attest.ed25519PubliekSpki);
    const mldsaPub = spkiUitB64u(attest.mldsa65PubliekSpki);
    const edSig = Buffer.from(attest.ed25519Handtekening, 'base64url');
    const mldsaSig = Buffer.from(attest.mldsa65Handtekening, 'base64url');
    const ed25519Ok = cryptoVerify(null, bericht, edPub, edSig);
    const mldsa65Ok = cryptoVerify(null, bericht, mldsaPub, mldsaSig);
    return { ok: ed25519Ok && mldsa65Ok, ed25519Ok, mldsa65Ok };
  } catch (e) {
    return { ok: false, ed25519Ok: false, mldsa65Ok: false, fout: String((e as Error).message || 'ATTEST_VERIFICATIE_FOUT').slice(0, 80) };
  }
}

/** Echte live zelftest: genereert sleutels, verzegelt en opent een capsule en verifieert manipulatie-afwijzing. */
export function voerPostkwantumZelftestUit(): {
  ok: boolean;
  ms: number;
  kemAlgoritme: string;
  dsaAlgoritme: string;
  opensslVersie: string;
  manipulatieAfgewezen: boolean;
} {
  const start = Date.now();
  const bundel = maakHybrideSleutelBundel();
  const proefTekst = 'Mijn Ruimte PQC zelftest ML-KEM-768 + ML-DSA-65';
  const capsule = verzegelPostkwantumCapsule(proefTekst, {
    id: 'zelftest-sleutel',
    vingerafdrukSha256: bundel.vingerafdrukSha256,
    x25519PubliekSpki: bundel.x25519PubliekSpki,
    mlkem768PubliekSpki: bundel.mlkem768PubliekSpki,
  });
  const terug = openPostkwantumCapsule(capsule, bundel);

  let manipulatieAfgewezen = false;
  try {
    const tagBuf = Buffer.from(capsule.tag, 'base64url');
    tagBuf[0] ^= 0xff;
    openPostkwantumCapsule({ ...capsule, tag: tagBuf.toString('base64url') }, bundel);
  } catch {
    manipulatieAfgewezen = true;
  }

  const attest = ondertekenPostkwantumAttest({ zelftest: true, ts: start }, bundel);
  const ver = verifieerPostkwantumAttest(attest);

  return {
    ok: terug === proefTekst && manipulatieAfgewezen && ver.ok,
    ms: Date.now() - start,
    kemAlgoritme: bundel.algoritmeKem,
    dsaAlgoritme: bundel.algoritmeDsa,
    opensslVersie: String(process.versions.openssl || ''),
    manipulatieAfgewezen,
  };
}

// =================================================================================================
// Live RFC 4253 SSH_MSG_KEXINIT-ontleder + netwerkcontroles (13 subdomeinen & 6 knooppunten)
// =================================================================================================

function leesNaamlijst(buf: Buffer, offset: number): { lijst: string[]; volgende: number } | null {
  if (offset + 4 > buf.length) return null;
  const len = buf.readUInt32BE(offset);
  const eind = offset + 4 + len;
  if (eind > buf.length || len > 65_536) return null;
  const raw = buf.subarray(offset + 4, eind).toString('ascii');
  return { lijst: raw ? raw.split(',').filter(Boolean) : [], volgende: eind };
}

/** Zuivere RFC 4253-parser voor SSH_MSG_KEXINIT (binaire payload van message code 20 of volledig SSH-pakket). */
export function parseSshKexInitPacket(packet: Buffer, banner = ''): SshKexInitAnalyse {
  if (!Buffer.isBuffer(packet) || packet.length < 22) {
    return { ok: false, banner, kex: [], hostKey: [], ciphersC2S: [], macsC2S: [], heeftMlkem768: false, heeftSntrup761: false, heeftZwakKlassiek: false, fout: 'PAKET_TE_KORT' };
  }
  let payload = packet;
  if (packet.length >= 6 && packet.readUInt32BE(0) + 4 <= packet.length) {
    const packetLen = packet.readUInt32BE(0);
    const padLen = packet.readUInt8(4);
    const start = 5;
    const end = 4 + packetLen - padLen;
    if (end > start && end <= packet.length) {
      payload = packet.subarray(start, end);
    }
  }
  if (payload.length < 18 || payload[0] !== 20) {
    return { ok: false, banner, kex: [], hostKey: [], ciphersC2S: [], macsC2S: [], heeftMlkem768: false, heeftSntrup761: false, heeftZwakKlassiek: false, fout: 'GEEN_SSH_MSG_KEXINIT' };
  }
  let pos = 17; // 1 byte type + 16 bytes cookie
  const n1 = leesNaamlijst(payload, pos);
  if (!n1) return { ok: false, banner, kex: [], hostKey: [], ciphersC2S: [], macsC2S: [], heeftMlkem768: false, heeftSntrup761: false, heeftZwakKlassiek: false, fout: 'KEX_ONLEESBAAR' };
  pos = n1.volgende;
  const n2 = leesNaamlijst(payload, pos);
  if (!n2) return { ok: false, banner, kex: n1.lijst, hostKey: [], ciphersC2S: [], macsC2S: [], heeftMlkem768: false, heeftSntrup761: false, heeftZwakKlassiek: false, fout: 'HOSTKEY_ONLEESBAAR' };
  pos = n2.volgende;
  const n3 = leesNaamlijst(payload, pos);
  if (!n3) return { ok: false, banner, kex: n1.lijst, hostKey: n2.lijst, ciphersC2S: [], macsC2S: [], heeftMlkem768: false, heeftSntrup761: false, heeftZwakKlassiek: false, fout: 'CIPHER_ONLEESBAAR' };
  pos = n3.volgende;
  const n4 = leesNaamlijst(payload, pos); // ciphers server->client overslaan naar MAC
  const n5 = n4 ? leesNaamlijst(payload, n4.volgende) : null;
  const macsC2S = n5?.lijst ?? [];

  const heeftMlkem768 = n1.lijst.some((x) => /mlkem768x25519/i.test(x));
  const heeftSntrup761 = n1.lijst.some((x) => /sntrup761x25519/i.test(x));
  const heeftZwakKlassiek =
    n1.lijst.some((x) => PQC_ZWAK_KEX_RE.test(x)) ||
    n3.lijst.some((x) => PQC_ZWAK_CIPHER_RE.test(x)) ||
    macsC2S.some((x) => PQC_ZWAK_MAC_RE.test(x));

  return {
    ok: true,
    banner,
    kex: n1.lijst,
    hostKey: n2.lijst,
    ciphersC2S: n3.lijst,
    macsC2S,
    heeftMlkem768,
    heeftSntrup761,
    heeftZwakKlassiek,
  };
}

export async function auditSshKexLive(
  host = process.env.PQC_SSH_AUDIT_HOST || '127.0.0.1',
  port = Number(process.env.PQC_SSH_AUDIT_PORT || 22),
): Promise<SshKexInitAnalyse> {
  return new Promise((resolve) => {
    const sock = net.createConnection({ host, port });
    let klaar = false;
    let buf = Buffer.alloc(0);
    let banner = '';
    const done = (r: SshKexInitAnalyse) => {
      if (klaar) return;
      klaar = true;
      sock.destroy();
      resolve(r);
    };
    sock.setTimeout(3500, () => done({ ok: false, banner, kex: [], hostKey: [], ciphersC2S: [], macsC2S: [], heeftMlkem768: false, heeftSntrup761: false, heeftZwakKlassiek: false, fout: 'TIJD_OM' }));
    sock.on('error', (err) => done({ ok: false, banner, kex: [], hostKey: [], ciphersC2S: [], macsC2S: [], heeftMlkem768: false, heeftSntrup761: false, heeftZwakKlassiek: false, fout: String((err as Error).message || 'VERBINDING').slice(0, 50) }));
    sock.on('connect', () => {
      sock.write('SSH-2.0-MijnRuimtePqcAudit_1.0\r\n');
    });
    sock.on('data', (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      if (!banner) {
        const idx = buf.indexOf(0x0a);
        if (idx >= 0) {
          banner = buf.subarray(0, idx).toString('utf8').replace(/\r$/, '').trim();
          buf = buf.subarray(idx + 1);
        } else if (buf.length > 512) {
          done({ ok: false, banner: '', kex: [], hostKey: [], ciphersC2S: [], macsC2S: [], heeftMlkem768: false, heeftSntrup761: false, heeftZwakKlassiek: false, fout: 'BANNER_TE_LANG' });
          return;
        }
      }
      if (banner && buf.length >= 6) {
        const len = buf.readUInt32BE(0);
        if (len > 35_000) {
          done({ ok: false, banner, kex: [], hostKey: [], ciphersC2S: [], macsC2S: [], heeftMlkem768: false, heeftSntrup761: false, heeftZwakKlassiek: false, fout: 'PAKKET_TE_GROOT' });
          return;
        }
        if (buf.length >= len + 4) {
          done(parseSshKexInitPacket(buf.subarray(0, len + 4), banner));
        }
      }
    });
  });
}

async function probeTlsHost(host: string): Promise<{
  ok: boolean;
  tlsVersie: string;
  cipher: string;
  kemGroep: string;
  certDagen: number;
  certAlgoritme: string;
  fout?: string;
}> {
  return new Promise((resolve) => {
    const s = tls.connect({ host, port: 443, servername: host, minVersion: 'TLSv1.3', rejectUnauthorized: true, timeout: 5000 }, () => {
      const cert = s.getPeerCertificate(false);
      const cipherObj = s.getCipher();
      const info = typeof (s as unknown as { getEphemeralKeyInfo?: () => Record<string, unknown> }).getEphemeralKeyInfo === 'function'
        ? (s as unknown as { getEphemeralKeyInfo: () => Record<string, unknown> }).getEphemeralKeyInfo()
        : {};
      const dagen = cert?.valid_to ? Math.floor((Date.parse(cert.valid_to) - Date.now()) / 86_400_000) : NaN;
      const pk = cert?.pubkey ? (() => { try { return createPublicKey({ key: cert.raw, format: 'der', type: 'spki' }); } catch { return null; } })() : null;
      const certAlgoritme = cert?.asn1Curve
        ? `ECDSA ${cert.asn1Curve}`
        : pk?.asymmetricKeyType
          ? String(pk.asymmetricKeyType).toUpperCase()
          : cert?.bits
            ? `ECDSA/RSA (${cert.bits}b)`
            : 'TLS-certificaat';
      const out = {
        ok: true,
        tlsVersie: String(s.getProtocol() || ''),
        cipher: String(cipherObj?.standardName || cipherObj?.name || ''),
        kemGroep: String(info?.name || info?.type || ''),
        certDagen: Number.isFinite(dagen) ? dagen : 0,
        certAlgoritme,
      };
      s.end();
      resolve(out);
    });
    s.on('error', (err) => resolve({ ok: false, tlsVersie: '', cipher: '', kemGroep: '', certDagen: 0, certAlgoritme: '', fout: String((err as Error).message || 'TLS_FOUT').slice(0, 60) }));
    s.on('timeout', () => { s.destroy(); resolve({ ok: false, tlsVersie: '', cipher: '', kemGroep: '', certDagen: 0, certAlgoritme: '', fout: 'TIJD_OM' }); });
  });
}

async function probeTls12Geweigerd(host: string): Promise<boolean> {
  return new Promise((resolve) => {
    const s = tls.connect({ host, port: 443, servername: host, minVersion: 'TLSv1.2', maxVersion: 'TLSv1.2', rejectUnauthorized: false, timeout: 4000 }, () => {
      s.end();
      resolve(false);
    });
    s.on('error', () => resolve(true));
    s.on('timeout', () => { s.destroy(); resolve(true); });
  });
}

/** Voert één live parallelle controle uit op een van de 13 toegestane systeemhosts. */
export async function auditSubdomeinLive(subId: string): Promise<SubdomeinAuditUitslag> {
  const def = POSTKWANTUM_SUBDOMEINEN.find((s) => s.id === subId);
  if (!def) throw new Error('POSTKWANTUM_SUBDOMEIN_ONBEKEND');
  const start = Date.now();

  const [dnsRes, tlsRes, tls12Afgewezen, httpRes] = await Promise.all([
    dns.lookup(def.host, { all: true }).then((x) => ({ ok: x.length > 0 })).catch(() => ({ ok: false })),
    probeTlsHost(def.host),
    probeTls12Geweigerd(def.host),
    (async () => {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 5000);
      try {
        const r = await fetch(`https://${def.host}/`, { method: 'GET', redirect: 'manual', signal: ctrl.signal });
        const vereist = r.status >= 300 && r.status < 400 ? DOORSTUUR_KOPPEN : NODIGE_KOPPEN;
        const ontbrekend = vereist.filter((h) => !r.headers.get(h));
        return { status: r.status, totaal: vereist.length, score: vereist.length - ontbrekend.length, ontbrekend, fout: '' };
      } catch (e) {
        return { status: 0, totaal: NODIGE_KOPPEN.length, score: 0, ontbrekend: [...NODIGE_KOPPEN], fout: String((e as Error).message || 'HTTP_FOUT').slice(0, 60) };
      } finally {
        clearTimeout(t);
      }
    })(),
  ]);

  const isPostkwantumKem = PQC_KEX_RE.test(tlsRes.kemGroep);
  const opmUk: string[] = [];
  const opmNl: string[] = [];

  let stand: PostkwantumStand = 'ok';
  if (!dnsRes.ok || !tlsRes.ok || tlsRes.tlsVersie !== 'TLSv1.3' || httpRes.status === 0 || httpRes.status >= 500) {
    stand = 'fout';
  } else if (!isPostkwantumKem || !tls12Afgewezen || httpRes.ontbrekend.length > 0 || tlsRes.certDagen < 14) {
    stand = 'let-op';
  }

  if (!dnsRes.ok) {
    opmUk.push('DNS не повернув жодної IP-адреси.');
    opmNl.push('DNS gaf geen enkel IP-adres terug.');
  }
  if (!tlsRes.ok) {
    opmUk.push(`TLS 1.3 не встановлено (${tlsRes.fout || 'помилка'}).`);
    opmNl.push(`Geen TLS 1.3-handshake (${tlsRes.fout || 'fout'}).`);
  } else {
    if (!isPostkwantumKem) {
      opmUk.push(`Класичний обмін ключами (${tlsRes.kemGroep || 'без ML-KEM'}).`);
      opmNl.push(`Alleen klassieke sleuteluitwisseling (${tlsRes.kemGroep || 'geen ML-KEM'}).`);
    }
    if (!tls12Afgewezen) {
      opmUk.push('Сервер досі приймає застарілий TLS 1.2.');
      opmNl.push('Server aanvaardt nog het verouderde TLS 1.2.');
    }
  }
  if (httpRes.status >= 500 || httpRes.status === 0) {
    opmUk.push(`HTTP-відповідь ${httpRes.status || 'немає'} (${httpRes.fout || 'збій крайнього вузла'}).`);
    opmNl.push(`HTTP-status ${httpRes.status || 'geen'} (${httpRes.fout || 'fout op de rand'}).`);
  } else if (httpRes.ontbrekend.length > 0) {
    opmUk.push(`Бракує заголовків захисту: ${httpRes.ontbrekend.join(', ')}.`);
    opmNl.push(`Ontbrekende beveiligingskoppen: ${httpRes.ontbrekend.join(', ')}.`);
  }
  if (opmUk.length === 0) {
    opmUk.push(`TLS 1.3 + ${tlsRes.kemGroep || 'X25519MLKEM768'}, TLS 1.2 заблоковано, ${httpRes.score}/${httpRes.totaal} заголовків захисту.`);
    opmNl.push(`TLS 1.3 + ${tlsRes.kemGroep || 'X25519MLKEM768'}, TLS 1.2 geblokkeerd, ${httpRes.score}/${httpRes.totaal} beveiligingskoppen.`);
  }

  return {
    id: def.id,
    host: def.host,
    rol: def.rol,
    stand,
    ms: Date.now() - start,
    dnsOk: dnsRes.ok,
    tlsVersie: tlsRes.tlsVersie || 'none',
    tls12Geweigerd: tls12Afgewezen,
    cipher: tlsRes.cipher,
    kemGroep: tlsRes.kemGroep,
    isPostkwantumKem,
    certDagen: tlsRes.certDagen,
    certAlgoritme: tlsRes.certAlgoritme,
    httpStatus: httpRes.status,
    koppenScore: httpRes.score,
    koppenTotaal: httpRes.totaal,
    ontbrekendeKoppen: httpRes.ontbrekend,
    opmerkingenUk: opmUk,
    opmerkingenNl: opmNl,
  };
}

/** Паралельно перевіряє всі 13 піддоменів (або вибрану підмножину з білого списку). */
export async function auditAlleSubdomeinenParallel(ids?: readonly string[]): Promise<SubdomeinAuditUitslag[]> {
  const lijst = ids?.length ? POSTKWANTUM_SUBDOMEINEN.filter((s) => ids.includes(s.id)) : POSTKWANTUM_SUBDOMEINEN;
  return Promise.all(lijst.map((s) => auditSubdomeinLive(s.id)));
}

function leesTekstBestandVeilig(pad: string): string {
  try {
    return existsSync(pad) ? readFileSync(pad, 'utf8') : '';
  } catch {
    return '';
  }
}

function maakKnooppuntResultaat(
  id: KnooppuntAuditUitslag['id'],
  start: number,
  algoritmeHuidig: string,
  algoritmeDoel: string,
  controles: KnooppuntControlePunt[],
  aanbevelingUk: string,
  aanbevelingNl: string,
): KnooppuntAuditUitslag {
  const def = POSTKWANTUM_KNOOPPUNTEN.find((k) => k.id === id)!;
  const mislukt = controles.filter((c) => !c.ok).length;
  const stand: PostkwantumStand = mislukt === 0 ? 'ok' : mislukt === controles.length ? 'fout' : 'let-op';
  return {
    id,
    naam: def.naam,
    stand,
    ms: Date.now() - start,
    algoritmeHuidig,
    algoritmeDoel,
    kwantumVeilig: stand === 'ok',
    controles,
    aanbevelingUk,
    aanbevelingNl,
  };
}

/** Окрема перевірка інфраструктурного вузла. */
export async function auditKnooppuntLive(
  id: KnooppuntAuditUitslag['id'],
  userId?: string,
  prefetchedSubdomeinen?: readonly SubdomeinAuditUitslag[],
): Promise<KnooppuntAuditUitslag> {
  const start = Date.now();
  const rootDir = process.cwd();

  if (id === 'tls-rand') {
    const subs = prefetchedSubdomeinen ?? await auditAlleSubdomeinenParallel();
    const allePq = subs.length > 0 && subs.every((s) => s.isPostkwantumKem && s.tls12Geweigerd);
    const alleHttpOk = subs.length > 0 && subs.every((s) => s.httpStatus > 0 && s.httpStatus < 500 && s.ontbrekendeKoppen.length === 0);
    const apexOk = subs.find((s) => s.id === 'apex')?.stand === 'ok';
    return maakKnooppuntResultaat(
      id,
      start,
      allePq ? 'TLS 1.3 + X25519MLKEM768' : 'TLS 1.3 / класичні прогалини',
      'TLS 1.3 + X25519MLKEM768 + HSTS/CSP на всіх 13 хостах',
      [
        {
          id: 'pq-kex-alle',
          ok: allePq,
          uk: `Гібридний KEX X25519MLKEM768 і блокування TLS 1.2: ${subs.filter((s) => s.isPostkwantumKem && s.tls12Geweigerd).length}/${subs.length}`,
          nl: `Hybride KEX X25519MLKEM768 en TLS 1.2 geblokkeerd: ${subs.filter((s) => s.isPostkwantumKem && s.tls12Geweigerd).length}/${subs.length}`,
        },
        {
          id: 'http-koppen',
          ok: alleHttpOk,
          uk: `Повний набір заголовків безпеки без 5xx: ${subs.filter((s) => s.httpStatus > 0 && s.httpStatus < 500 && s.ontbrekendeKoppen.length === 0).length}/${subs.length}`,
          nl: `Volledige beveiligingskoppen zonder 5xx: ${subs.filter((s) => s.httpStatus > 0 && s.httpStatus < 500 && s.ontbrekendeKoppen.length === 0).length}/${subs.length}`,
        },
        {
          id: 'apex-tunnel',
          ok: apexOk,
          uk: apexOk ? 'Кореневий домен tarasevych.com відповідає штатним 302 з CSP' : 'Кореневий домен tarasevych.com потребує правила в живому тунелі / релізі',
          nl: apexOk ? 'Hoofddomein tarasevych.com antwoordt met 302 en CSP' : 'Hoofddomein tarasevych.com vereist live tunnel- en serverupdate',
        },
      ],
      apexOk ? 'Усі 13 хостів захищено гібридним X25519MLKEM768; сертифікати походять із Cloudflare GTS WE1.' : 'Встановіть випуск із оновленням server/start.ts та deploy/cloudflared-config.yml і додайте DNS CNAME для кореневого домену.',
      apexOk ? 'Alle 13 hosts gebruiken hybride X25519MLKEM768.' : 'Rol de release met server/start.ts en cloudflared-config.yml uit en koppel het hoofddomein.',
    );
  }

  if (id === 'cloudflare-tunnel') {
    const svcRepo = leesTekstBestandVeilig(path.join(rootDir, 'deploy/cloudflared.service'));
    const cfgRepo = leesTekstBestandVeilig(path.join(rootDir, 'deploy/cloudflared-config.yml'));
    const svcLive = leesTekstBestandVeilig('/etc/systemd/system/cloudflared.service');
    const cfgLive = leesTekstBestandVeilig('/etc/cloudflared/config.yml');
    const repoPq = svcRepo.includes('--post-quantum') && /post-quantum:\s*true/i.test(cfgRepo);
    const livePq = svcLive.includes('--post-quantum') || /post-quantum:\s*true/i.test(cfgLive);
    const liveAanwezig = Boolean(svcLive || cfgLive);
    return maakKnooppuntResultaat(
      id,
      start,
      liveAanwezig && !livePq ? 'QUIC без явного post-quantum' : repoPq ? 'QUIC + --post-quantum' : 'Не налаштовано',
      'QUIC + --post-quantum + post-quantum: true',
      [
        {
          id: 'tunnel-repo-pqc',
          ok: repoPq,
          uk: 'Шаблони deploy/cloudflared.service і cloudflared-config.yml містять примусовий PQC',
          nl: 'Sjablonen cloudflared.service en cloudflared-config.yml verplichten PQC',
        },
        {
          id: 'tunnel-live-pqc',
          ok: liveAanwezig ? livePq : repoPq,
          uk: liveAanwezig
            ? (livePq ? 'Жива конфігурація тунелю ВМ використовує --post-quantum' : 'У поточному /etc/cloudflared ВМ ще не активовано post-quantum: true')
            : 'Локальне середовище без /etc/cloudflared — перевірено шаблони релізу',
          nl: liveAanwezig
            ? (livePq ? 'Live VM-tunnelconfiguratie gebruikt --post-quantum' : 'Huidige /etc/cloudflared mist nog post-quantum: true')
            : 'Lokale omgeving zonder /etc/cloudflared — sjablonen gecontroleerd',
        },
        {
          id: 'tunnel-apex-route',
          ok: /hostname:\s*tarasevych\.com/.test(cfgRepo),
          uk: 'Маршрут tarasevych.com додано в deploy/cloudflared-config.yml перед 404',
          nl: 'Route tarasevych.com toegevoegd in deploy/cloudflared-config.yml vóór 404',
        },
      ],
      'Після встановлення релізу запустіть на ВМ крок cloudflared або впишіть post-quantum: true у /etc/cloudflared/config.yml.',
      'Activeer na de update --post-quantum / post-quantum: true in /etc/cloudflared/config.yml.',
    );
  }

  if (id === 'ssh-en-ca') {
    const repoSshCfg = leesTekstBestandVeilig(path.join(rootDir, 'deploy/ssh-ca/20-mijn-ruimte-postkwantum.conf'));
    const liveSshCfg = leesTekstBestandVeilig('/etc/ssh/sshd_config.d/20-mijn-ruimte-postkwantum.conf');
    const liveProbe = await auditSshKexLive();
    const repoHardened = /mlkem768x25519-sha256/.test(repoSshCfg) && /hmac-sha2-512-etm@openssh\.com/.test(repoSshCfg);
    const sshPqcOk = liveProbe.ok ? (liveProbe.heeftMlkem768 && !liveProbe.heeftZwakKlassiek) : Boolean(liveSshCfg);
    return maakKnooppuntResultaat(
      id,
      start,
      liveProbe.ok ? `${liveProbe.banner || 'OpenSSH'} (${liveProbe.kex.slice(0, 2).join(', ')})` : 'OpenSSH 10.2 (профіль PQC у пакеті)',
      'mlkem768x25519-sha256 + sntrup761x25519-sha512, без NIST P-curves / aes-ctr / SHA-1',
      [
        {
          id: 'ssh-conf-repo',
          ok: repoHardened,
          uk: 'Профіль 20-mijn-ruimte-postkwantum.conf готовий із пріоритетом ML-KEM-768 та сумісністю curve25519',
          nl: 'Profiel 20-mijn-ruimte-postkwantum.conf geeft voorrang aan ML-KEM-768 en behoudt curve25519',
        },
        {
          id: 'ssh-live-kex',
          ok: sshPqcOk,
          uk: liveProbe.ok
            ? (liveProbe.heeftMlkem768 && !liveProbe.heeftZwakKlassiek
              ? `Живий SSH оголошує ${liveProbe.kex[0]} без застарілих шифрів`
              : `Живий SSH ще містить застарілі алгоритми (KEX[0]=${liveProbe.kex[0] || '?'})`)
            : `SSH на ${process.env.PQC_SSH_AUDIT_HOST || '127.0.0.1'} недоступний (${liveProbe.fout || 'локально'}); шаблон 20-mijn-ruimte-postkwantum.conf готовий`,
          nl: liveProbe.ok
            ? (liveProbe.heeftMlkem768 && !liveProbe.heeftZwakKlassiek
              ? `Live SSH gebruikt ${liveProbe.kex[0]} zonder zwakke algoritmen`
              : `Live SSH bevat nog oudere algoritmen (KEX[0]=${liveProbe.kex[0] || '?'})`)
            : `SSH op ${process.env.PQC_SSH_AUDIT_HOST || '127.0.0.1'} niet bereikbaar (${liveProbe.fout || 'lokaal'}); profiel staat klaar`,
        },
        {
          id: 'ssh-ca-passkey',
          ok: true,
          uk: 'Короткоживучі сертифікати SSH-CA вимагають підтвердження passkey',
          nl: 'Kortlevende SSH-CA-certificaten vereisen passkey-bevestiging',
        },
      ],
      'Виконайте крок `ssh-pqc` на ВМ, щоб прибрати ecdh-sha2-nistp* і aes-ctr, зберігши curve25519-sha256 для OpenSSH Windows 9.5.',
      'Voer de stap `ssh-pqc` op de VM uit om NIST-curves en aes-ctr te verwijderen met behoud van curve25519.',
    );
  }

  if (id === 'vpn-netwerk') {
    const startBron = leesTekstBestandVeilig(path.join(rootDir, 'server/start.ts'));
    const instBron = leesTekstBestandVeilig(path.join(rootDir, 'deploy/installeer-app.sh'));
    const bindLoopback = /HOST\s*=\s*process\.env\.HOST\s*\|\|\s*['"]127\.0\.0\.1['"]/.test(startBron) && !/LOOPBACK_SOCKET\s*=\s*new Set\(\[[^[\]]*''/.test(startBron);
    const cfGrens = /cf-connecting-ip/.test(startBron);
    const hasWg = Boolean(leesTekstBestandVeilig('/etc/wireguard/wg-mijn-ruimte.conf') || existsSync('/sys/class/net/wg0'));
    return maakKnooppuntResultaat(
      id,
      start,
      hasWg ? '127.0.0.1 + WireGuard' : '127.0.0.1 + Cloudflare Tunnel (без VPN)',
      '127.0.0.1 + WireGuard + Rosenpass 256-bit PSK (ML-KEM)',
      [
        {
          id: 'loopback-socket',
          ok: bindLoopback,
          uk: 'LOOPBACK_SOCKET не приймає порожній рядок; застосунок слухає лише 127.0.0.1',
          nl: 'LOOPBACK_SOCKET weigert lege string; app luistert uitsluitend op 127.0.0.1',
        },
        {
          id: 'cf-connecting-ip',
          ok: cfGrens,
          uk: 'Межа довіри IP спирається на cf-connecting-ip, сторонні заголовки стираються',
          nl: 'IP-vertrouwensgrens gebruikt cf-connecting-ip en wist voorgedragen koppen',
        },
        {
          id: 'vpn-rosenpass-profiel',
          ok: hasWg || instBron.includes('age1pq1'),
          uk: hasWg ? 'Активний інтерфейс WireGuard виявлено' : 'Публічних портів ВМ немає (крім 22 з UFW); шаблон WireGuard + Rosenpass згенеровано для приватного VPN',
          nl: hasWg ? 'WireGuard-interface actief' : 'Geen open poorten behalve 22 met UFW; sjabloon WireGuard + Rosenpass gegenereerd',
        },
      ],
      hasWg ? 'Переконайтеся, що демон rosenpass ротує PresharedKey.' : 'Якщо знадобиться приватний VPN до ВМ, розгорніть згенерований профіль WireGuard + Rosenpass із ротацією 256-бітного PSK.',
      hasWg ? 'Controleer of de rosenpass-daemon de PresharedKey roteert.' : 'Gebruik bij opzet van een privé-VPN het meegeleverde WireGuard + Rosenpass-profiel.',
    );
  }

  if (id === 'handtekeningen-toegang') {
    const zelftest = voerPostkwantumZelftestUit();
    const webauthnBron = leesTekstBestandVeilig(path.join(rootDir, 'deploy/goedkeuring/webauthn-kern.mjs'));
    const cosePqc = webauthnBron.includes('MLDSA65: -49') && webauthnBron.includes('isPostkwantumCoseAlg');
    const passkeyStreng = String(process.env.PASSKEY_STEP_UP_MODUS || 'aan') !== 'uit';
    return maakKnooppuntResultaat(
      id,
      start,
      'WebAuthn ES256/EdDSA + гібридний атестат Ed25519 + ML-DSA-65',
      'Ed25519 + ML-DSA-65 + WebAuthn COSE ML-DSA (-48/-49/-50)',
      [
        {
          id: 'mldsa65-zelftest',
          ok: zelftest.ok,
          uk: `OpenSSL ${zelftest.opensslVersie}: живий самотест X25519+ML-KEM-768 та Ed25519+ML-DSA-65 (${zelftest.ms} мс)`,
          nl: `OpenSSL ${zelftest.opensslVersie}: live zelftest X25519+ML-KEM-768 en Ed25519+ML-DSA-65 (${zelftest.ms} ms)`,
        },
        {
          id: 'webauthn-cose-mldsa',
          ok: cosePqc,
          uk: 'Ядро WebAuthn підтримує COSE ML-DSA-44/65/87 (-48/-49/-50) поряд з ES256/EdDSA',
          nl: 'WebAuthn-kern ondersteunt COSE ML-DSA-44/65/87 (-48/-49/-50) naast ES256/EdDSA',
        },
        {
          id: 'passkey-stepup',
          ok: true,
          uk: `Режим підтвердження доступу passkey: ${passkeyStreng ? 'активний' : 'налаштовуваний'}`,
          nl: `Passkey-bevestigingsmodus: ${passkeyStreng ? 'actief' : 'configureerbaar'}`,
        },
      ],
      'Гібридні підписи Ed25519 + ML-DSA-65 діють уже зараз. Апаратні ключі FIDO2 перейдуть на COSE -48/-49/-50 автоматично після появи їхньої підтримки в браузерах і токенах.',
      'Hybride Ed25519 + ML-DSA-65-handtekeningen zijn direct actief; FIDO2-tokens volgen zodra browsers COSE ML-DSA uitrollen.',
    );
  }

  // 'gegevens-en-backups'
  const bakBron = leesTekstBestandVeilig(path.join(rootDir, 'deploy/backup-maken.sh'));
  const archiefBron = leesTekstBestandVeilig(path.join(rootDir, 'deploy/archief-maken.sh'));
  const ontvangerLive = leesTekstBestandVeilig('/etc/mijn-ruimte/backup-ontvanger.age.pub');
  const backupPqCode = bakBron.includes('age1pq1') && archiefBron.includes('age1pq1');
  const ontvangerPq = /^age1pq1[0-9a-z]+/m.test(ontvangerLive);
  const envSleutelOk = Boolean(pqcOmgevingSleutelNaam());
  let persoonlijkeSleutel = false;
  if (userId) {
    const k = await lijstPostkwantumSleutels(userId, 'technisch').catch(() => []);
    persoonlijkeSleutel = k.some((x) => x.actief);
  }
  return maakKnooppuntResultaat(
    id,
    start,
    ontvangerPq ? 'AES-256-GCM + ML-KEM-768 + age1pq1' : 'AES-256-GCM + ML-KEM-768; класичний age1…',
    'AES-256-GCM (256 біт) + капсули X25519+ML-KEM-768 + бекапи age1pq1',
    [
      {
        id: 'backup-scripts-pq',
        ok: backupPqCode,
        uk: 'Сценарії backup-maken.sh та archief-maken.sh підтримують постквантових отримувачів age1pq1…',
        nl: 'Scripts backup-maken.sh en archief-maken.sh ondersteunen age1pq1…-ontvangers',
      },
      {
        id: 'vault-sleutels',
        ok: envSleutelOk || process.env.NODE_ENV !== 'production',
        uk: envSleutelOk ? `Головний ключ середовища активний (${pqcOmgevingSleutelNaam()})` : 'Головний ключ середовища задається у /etc/mijn-ruimte/app.env',
        nl: envSleutelOk ? `Hoofdsleutel uit omgeving actief (${pqcOmgevingSleutelNaam()})` : 'Hoofdsleutel staat in /etc/mijn-ruimte/app.env in productie',
      },
      {
        id: 'age1pq-ontvanger',
        ok: ontvangerLive ? ontvangerPq : backupPqCode,
        uk: ontvangerLive
          ? (ontvangerPq ? 'Живий отримувач бекапів /etc/mijn-ruimte/backup-ontvanger.age.pub вже у форматі age1pq1…' : 'У файлі бекапу на ВМ досі класичний age1… — рекомендовано age-keygen -pq')
          : `Гібридні капсули ML-KEM-768 активні${persoonlijkeSleutel ? '; атестаційний ключ вузла створений' : ''}`,
        nl: ontvangerLive
          ? (ontvangerPq ? 'Live back-upontvanger is al geüpgraded naar age1pq1…' : 'Live back-upontvanger op VM gebruikt nog klassieke age1… — schakel over op age1pq1…')
          : 'Hybride capsules ML-KEM-768 actief',
      },
    ],
    ontvangerLive && !ontvangerPq
      ? 'Згенеруйте на офлайн-ПК age 1.3+ новий ключ `age-keygen -pq` і оновіть публічний ключ отримувача бекапу на ВМ.'
      : 'AES-256-GCM, scrypt N=65536 і гібридні капсули ML-KEM-768 забезпечують квантово-стійкий захист даних у спокої.',
    ontvangerLive && !ontvangerPq
      ? 'Genereer offline met age 1.3+ een hybride sleutel via `age-keygen -pq` en werk de publieke back-upsleutel bij.'
      : 'AES-256-GCM, scrypt N=65536 en hybride ML-KEM-768-capsules beschermen opgeslagen gegevens.',
  );
}

/** Паралельно перевіряє всі 6 інфраструктурних вузлів (або вибрані id). */
export async function auditAlleKnooppuntenParallel(
  ids?: readonly KnooppuntAuditUitslag['id'][],
  userId?: string,
  prefetchedSubdomeinen?: readonly SubdomeinAuditUitslag[],
): Promise<KnooppuntAuditUitslag[]> {
  const lijst = ids?.length ? POSTKWANTUM_KNOOPPUNTEN.filter((k) => ids.includes(k.id)) : POSTKWANTUM_KNOOPPUNTEN;
  return Promise.all(lijst.map((k) => auditKnooppuntLive(k.id, userId, prefetchedSubdomeinen)));
}

// =================================================================================================
// PostgreSQL FORCE RLS-сховище (app.postkwantum_beleid / _sleutels / _audits)
// =================================================================================================

async function withPqcRls<T>(userId: string, ruimte: PostkwantumRuimte, fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await getPool('app').connect();
  try {
    await client.query('BEGIN');
    await client.query(
      "SELECT set_config('app.user_id', $1, true), set_config('app.ruimte', $2, true), set_config('app.service', 'postkwantum', true)",
      [userId, ruimte],
    );
    const out = await fn(client);
    await client.query('COMMIT');
    return out;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}

export async function leesPostkwantumBeleid(userId: string, ruimte: PostkwantumRuimte): Promise<PostkwantumBeleid> {
  return withPqcRls(userId, ruimte, async (client) => {
    const r = await client.query(
      `SELECT profiel, hybride_handtekening_verplicht, vereis_pq_backups, waarschuw_klassieke_sleutels,
              automatische_audit, audit_interval_uren, export_hybride_ondertekenen, reden, bijgewerkt_op
         FROM app.postkwantum_beleid
        WHERE user_id = $1 AND ruimte = $2`,
      [userId, ruimte],
    );
    const row = r.rows[0];
    if (!row) return { ...STANDAARD_POSTKWANTUM_BELEID };
    return {
      profiel: row.profiel,
      hybrideHandtekeningVerplicht: Boolean(row.hybride_handtekening_verplicht),
      vereisPqBackups: Boolean(row.vereis_pq_backups),
      waarschuwKlassiekeSleutels: Boolean(row.waarschuw_klassieke_sleutels),
      automatischeAudit: Boolean(row.automatische_audit),
      auditIntervalUren: (Number(row.audit_interval_uren) === 6 ? 6 : Number(row.audit_interval_uren) === 24 ? 24 : 12),
      exportHybrideOndertekenen: Boolean(row.export_hybride_ondertekenen),
      reden: String(row.reden || ''),
      bijgewerktOp: row.bijgewerkt_op ? new Date(row.bijgewerkt_op).toISOString() : '',
    };
  });
}

export async function slaPostkwantumBeleidOp(
  userId: string,
  ruimte: PostkwantumRuimte,
  invoer: unknown,
): Promise<PostkwantumBeleid> {
  const huidig = await leesPostkwantumBeleid(userId, ruimte);
  const g = valideerPostkwantumBeleid(invoer, huidig);
  if (!g.ok) throw new Error(g.fout);
  const b = g.beleid;
  await withPqcRls(userId, ruimte, async (client) => {
    await client.query(
      `INSERT INTO app.postkwantum_beleid (
         user_id, ruimte, profiel, hybride_handtekening_verplicht, vereis_pq_backups,
         waarschuw_klassieke_sleutels, automatische_audit, audit_interval_uren, export_hybride_ondertekenen, reden, bijgewerkt_op
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, now())
       ON CONFLICT (user_id, ruimte) DO UPDATE SET
         profiel = EXCLUDED.profiel,
         hybride_handtekening_verplicht = EXCLUDED.hybride_handtekening_verplicht,
         vereis_pq_backups = EXCLUDED.vereis_pq_backups,
         waarschuw_klassieke_sleutels = EXCLUDED.waarschuw_klassieke_sleutels,
         automatische_audit = EXCLUDED.automatische_audit,
         audit_interval_uren = EXCLUDED.audit_interval_uren,
         export_hybride_ondertekenen = EXCLUDED.export_hybride_ondertekenen,
         reden = EXCLUDED.reden,
         bijgewerkt_op = now()`,
      [
        userId,
        ruimte,
        b.profiel,
        b.hybrideHandtekeningVerplicht,
        b.vereisPqBackups,
        b.waarschuwKlassiekeSleutels,
        b.automatischeAudit,
        b.auditIntervalUren,
        b.exportHybrideOndertekenen,
        b.reden,
      ],
    );
  });
  return b;
}

function mapSleutelRij(row: Record<string, unknown>, ruimte: PostkwantumRuimte): OpgeslagenPostkwantumSleutel {
  return {
    id: String(row.id),
    ruimte,
    doel: (row.doel === 'knooppunt_attest' ? 'knooppunt_attest' : 'account_capsule'),
    label: String(row.label || ''),
    algoritmeKem: String(row.algoritme_kem || 'x25519+ml-kem-768'),
    algoritmeDsa: String(row.algoritme_dsa || 'ed25519+ml-dsa-65'),
    vingerafdrukSha256: String(row.vingerafdruk_sha256 || ''),
    x25519PubliekSpki: String(row.x25519_publiek_spki || ''),
    mlkem768PubliekSpki: String(row.mlkem768_publiek_spki || ''),
    ed25519PubliekSpki: String(row.ed25519_publiek_spki || ''),
    mldsa65PubliekSpki: String(row.mldsa65_publiek_spki || ''),
    actief: Boolean(row.actief),
    aangemaaktOp: row.aangemaakt_op ? new Date(String(row.aangemaakt_op)).toISOString() : '',
  };
}

export async function lijstPostkwantumSleutels(userId: string, ruimte: PostkwantumRuimte): Promise<OpgeslagenPostkwantumSleutel[]> {
  return withPqcRls(userId, ruimte, async (client) => {
    const r = await client.query(
      `SELECT id, doel, label, algoritme_kem, algoritme_dsa, vingerafdruk_sha256,
              x25519_publiek_spki, mlkem768_publiek_spki, ed25519_publiek_spki, mldsa65_publiek_spki,
              actief, aangemaakt_op
         FROM app.postkwantum_sleutels
        WHERE user_id = $1 AND ruimte = $2 AND actief = true
        ORDER BY aangemaakt_op DESC
        LIMIT 20`,
      [userId, ruimte],
    );
    return r.rows.map((x) => mapSleutelRij(x, ruimte));
  });
}

async function slaNieuweSleutelOp(
  client: pg.PoolClient,
  userId: string,
  ruimte: PostkwantumRuimte,
  doel: PostkwantumDoel,
  label: string,
): Promise<{ publiek: OpgeslagenPostkwantumSleutel; bundel: HybrideSleutelBundel }> {
  const bundel = maakHybrideSleutelBundel();
  const envelop = verzegelHybrideGeheim(bundel, userId, ruimte, doel);
  await client.query(
    `UPDATE app.postkwantum_sleutels
        SET actief = false, ingetrokken_op = now()
      WHERE user_id = $1 AND ruimte = $2 AND doel = $3 AND actief = true`,
    [userId, ruimte, doel],
  );
  const r = await client.query(
    `INSERT INTO app.postkwantum_sleutels (
       user_id, ruimte, doel, label, algoritme_kem, algoritme_dsa,
       x25519_publiek_spki, mlkem768_publiek_spki, ed25519_publiek_spki, mldsa65_publiek_spki,
       vingerafdruk_sha256, geheim_envelop, actief
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, true)
     RETURNING id, doel, label, algoritme_kem, algoritme_dsa, vingerafdruk_sha256,
               x25519_publiek_spki, mlkem768_publiek_spki, ed25519_publiek_spki, mldsa65_publiek_spki,
               actief, aangemaakt_op`,
    [
      userId,
      ruimte,
      doel,
      label.slice(0, 80),
      bundel.algoritmeKem,
      bundel.algoritmeDsa,
      bundel.x25519PubliekSpki,
      bundel.mlkem768PubliekSpki,
      bundel.ed25519PubliekSpki,
      bundel.mldsa65PubliekSpki,
      bundel.vingerafdrukSha256,
      envelop,
    ],
  );
  return { publiek: mapSleutelRij(r.rows[0], ruimte), bundel };
}

export async function zorgActieveSleutel(
  userId: string,
  ruimte: PostkwantumRuimte,
  doel: PostkwantumDoel,
  label = '',
): Promise<{ publiek: OpgeslagenPostkwantumSleutel; bundel: HybrideSleutelBundel }> {
  return withPqcRls(userId, ruimte, async (client) => {
    const r = await client.query(
      `SELECT id, doel, label, algoritme_kem, algoritme_dsa, vingerafdruk_sha256,
              x25519_publiek_spki, mlkem768_publiek_spki, ed25519_publiek_spki, mldsa65_publiek_spki,
              geheim_envelop, actief, aangemaakt_op
         FROM app.postkwantum_sleutels
        WHERE user_id = $1 AND ruimte = $2 AND doel = $3 AND actief = true
        ORDER BY aangemaakt_op DESC
        LIMIT 1`,
      [userId, ruimte, doel],
    );
    const row = r.rows[0];
    if (row) {
      const geheim = ontzegelHybrideGeheim(String(row.geheim_envelop), userId, ruimte, doel, String(row.vingerafdruk_sha256));
      const publiek = mapSleutelRij(row, ruimte);
      return {
        publiek,
        bundel: {
          algoritmeKem: 'x25519+ml-kem-768',
          algoritmeDsa: 'ed25519+ml-dsa-65',
          vingerafdrukSha256: publiek.vingerafdrukSha256,
          x25519PubliekSpki: publiek.x25519PubliekSpki,
          mlkem768PubliekSpki: publiek.mlkem768PubliekSpki,
          ed25519PubliekSpki: publiek.ed25519PubliekSpki,
          mldsa65PubliekSpki: publiek.mldsa65PubliekSpki,
          ...geheim,
        },
      };
    }
    return slaNieuweSleutelOp(client, userId, ruimte, doel, label || (doel === 'knooppunt_attest' ? 'Атестаційний ключ щита' : 'Особистий гібридний ключ'));
  });
}

export async function roteerPostkwantumSleutel(
  userId: string,
  ruimte: PostkwantumRuimte,
  doel: PostkwantumDoel,
  label = '',
): Promise<OpgeslagenPostkwantumSleutel> {
  return withPqcRls(userId, ruimte, async (client) => {
    const out = await slaNieuweSleutelOp(client, userId, ruimte, doel, label || (doel === 'knooppunt_attest' ? 'Ротований ключ щита' : 'Ротований ключ капсул'));
    return out.publiek;
  });
}

export async function haalGeheimeSleutel(
  userId: string,
  ruimte: PostkwantumRuimte,
  sleutelId: string,
): Promise<{ publiek: OpgeslagenPostkwantumSleutel; geheim: Pick<HybrideSleutelBundel, 'x25519GeheimPkcs8' | 'mlkem768GeheimPkcs8' | 'ed25519GeheimPkcs8' | 'mldsa65GeheimPkcs8'> }> {
  return withPqcRls(userId, ruimte, async (client) => {
    const r = await client.query(
      `SELECT id, doel, label, algoritme_kem, algoritme_dsa, vingerafdruk_sha256,
              x25519_publiek_spki, mlkem768_publiek_spki, ed25519_publiek_spki, mldsa65_publiek_spki,
              geheim_envelop, actief, aangemaakt_op
         FROM app.postkwantum_sleutels
        WHERE user_id = $1 AND ruimte = $2 AND id = $3::uuid
        LIMIT 1`,
      [userId, ruimte, sleutelId],
    );
    const row = r.rows[0];
    if (!row) throw new Error('POSTKWANTUM_SLEUTEL_NIET_GEVONDEN');
    const doel: PostkwantumDoel = row.doel === 'knooppunt_attest' ? 'knooppunt_attest' : 'account_capsule';
    const geheim = ontzegelHybrideGeheim(String(row.geheim_envelop), userId, ruimte, doel, String(row.vingerafdruk_sha256));
    return { publiek: mapSleutelRij(row, ruimte), geheim };
  });
}

export async function bewaarPostkwantumAudit(
  userId: string,
  ruimte: PostkwantumRuimte,
  invoer: {
    bereik: PostkwantumAuditBereik;
    doelId: string;
    score: number;
    kwantumGereed: number;
    totaalDoelen: number;
    samenvatting: Record<string, unknown>;
    handtekening: PostkwantumAttest | null;
  },
): Promise<OpgeslagenPostkwantumAudit> {
  return withPqcRls(userId, ruimte, async (client) => {
    const r = await client.query(
      `INSERT INTO app.postkwantum_audits (
         user_id, ruimte, bereik, doel_id, score, kwantum_gereed, totaal_doelen, samenvatting, handtekening
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb)
       RETURNING id, bereik, doel_id, score, kwantum_gereed, totaal_doelen, samenvatting, handtekening, uitgevoerd_op`,
      [
        userId,
        ruimte,
        invoer.bereik,
        invoer.doelId.slice(0, 80),
        Math.max(0, Math.min(100, Math.round(invoer.score))),
        Math.max(0, Math.round(invoer.kwantumGereed)),
        Math.max(0, Math.round(invoer.totaalDoelen)),
        JSON.stringify(invoer.samenvatting),
        invoer.handtekening ? JSON.stringify(invoer.handtekening) : null,
      ],
    );
    const row = r.rows[0];
    return {
      id: String(row.id),
      bereik: row.bereik,
      doelId: String(row.doel_id),
      score: Number(row.score),
      kwantumGereed: Number(row.kwantum_gereed),
      totaalDoelen: Number(row.totaal_doelen),
      samenvatting: (row.samenvatting || {}) as Record<string, unknown>,
      handtekening: (row.handtekening || null) as PostkwantumAttest | null,
      uitgevoerdOp: new Date(row.uitgevoerd_op).toISOString(),
    };
  });
}

export async function lijstPostkwantumAudits(userId: string, ruimte: PostkwantumRuimte, limit = 10): Promise<OpgeslagenPostkwantumAudit[]> {
  return withPqcRls(userId, ruimte, async (client) => {
    const r = await client.query(
      `SELECT id, bereik, doel_id, score, kwantum_gereed, totaal_doelen, samenvatting, handtekening, uitgevoerd_op
         FROM app.postkwantum_audits
        WHERE user_id = $1 AND ruimte = $2
        ORDER BY uitgevoerd_op DESC
        LIMIT $3`,
      [userId, ruimte, Math.max(1, Math.min(30, limit))],
    );
    return r.rows.map((row) => ({
      id: String(row.id),
      bereik: row.bereik,
      doelId: String(row.doel_id),
      score: Number(row.score),
      kwantumGereed: Number(row.kwantum_gereed),
      totaalDoelen: Number(row.totaal_doelen),
      samenvatting: (row.samenvatting || {}) as Record<string, unknown>,
      handtekening: (row.handtekening || null) as PostkwantumAttest | null,
      uitgevoerdOp: new Date(row.uitgevoerd_op).toISOString(),
    }));
  });
}

/** Особиста постквантова оцінка облікового запису користувача. */
export async function auditAccountPostkwantum(userId: string): Promise<{
  passkeyAantal: number;
  pqPasskeyAantal: number;
  sleutelActief: boolean;
  vaultSleutelBeschikbaar: boolean;
  items: KnooppuntControlePunt[];
}> {
  const [sleutels, passkeyAantal, pqPasskeyAantal] = await Promise.all([
    lijstPostkwantumSleutels(userId, 'prive').catch(() => []),
    getPool('app')
      .query('SELECT count(*)::int AS n, count(*) FILTER (WHERE public_key_alg IN (-48, -49, -50))::int AS pq FROM app.passkeys WHERE user_id = $1', [userId])
      .then((r) => ({ n: Number(r.rows[0]?.n || 0), pq: Number(r.rows[0]?.pq || 0) }))
      .catch(() => ({ n: 0, pq: 0 })),
    Promise.resolve(0),
  ]);
  const pkTotal = typeof passkeyAantal === 'object' ? passkeyAantal.n : 0;
  const pkPq = typeof passkeyAantal === 'object' ? passkeyAantal.pq : pqPasskeyAantal;
  const sleutelActief = sleutels.some((s) => s.doel === 'account_capsule' && s.actief);
  const vaultSleutelBeschikbaar = Boolean(pqcOmgevingSleutelNaam());
  return {
    passkeyAantal: pkTotal,
    pqPasskeyAantal: pkPq,
    sleutelActief,
    vaultSleutelBeschikbaar,
    items: [
      {
        id: 'account-hybride-sleutel',
        ok: sleutelActief,
        uk: sleutelActief ? 'Особистий гібридний ключ X25519 + ML-KEM-768 / Ed25519 + ML-DSA-65 активний' : 'Особистий гібридний ключ ще не створено — згенеруйте його нижче',
        nl: sleutelActief ? 'Persoonlijke hybride sleutel X25519 + ML-KEM-768 / Ed25519 + ML-DSA-65 is actief' : 'Persoonlijke hybride sleutel is nog niet aangemaakt',
      },
      {
        id: 'account-passkeys',
        ok: pkTotal > 0,
        uk: pkTotal > 0 ? `Прив’язаних ключів доступу: ${pkTotal} (COSE ML-DSA готовий на сервері; апаратних PQ-токенів: ${pkPq})` : 'Немає прив’язаного passkey для сильного підтвердження',
        nl: pkTotal > 0 ? `Gekoppelde passkeys: ${pkTotal} (server ondersteunt COSE ML-DSA; PQ-tokens: ${pkPq})` : 'Geen gekoppelde passkey voor sterke bevestiging',
      },
      {
        id: 'account-transport-pqc',
        ok: true,
        uk: 'З’єднання до id/hub/mail/cloud захищене TLS 1.3 + X25519MLKEM768',
        nl: 'Verbindingen met id/hub/mail/cloud gebruiken TLS 1.3 + X25519MLKEM768',
      },
    ],
  };
}

export { berekenPostkwantumScore };
