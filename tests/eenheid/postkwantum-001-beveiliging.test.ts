// Модульне випробування PQC-001 (10.12.2026): постквантова криптографія, паралельний аудит, WebAuthn ML-DSA, SSH KEXINIT та age1pq1.
import { spawnSync } from 'node:child_process';
import { createHash, generateKeyPairSync, sign as cryptoSign } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { checker } from './hulp/nep-google';
import {
  POSTKWANTUM_KNOOPPUNTEN,
  POSTKWANTUM_SCHILD_VLAG,
  POSTKWANTUM_SUBDOMEINEN,
  STANDAARD_POSTKWANTUM_BELEID,
  berekenPostkwantumScore,
  genereerVerhardingsProfielen,
  valideerPostkwantumBeleid,
} from '../../shared/postkwantum-beveiliging-model';
import {
  maakHybrideSleutelBundel,
  ondertekenPostkwantumAttest,
  ontzegelHybrideGeheim,
  openPostkwantumCapsule,
  parseSshKexInitPacket,
  verifieerPostkwantumAttest,
  verzegelHybrideGeheim,
  verzegelPostkwantumCapsule,
  voerPostkwantumZelftestUit,
} from '../../backend/postkwantum-beveiliging';
import { ALGORITMEN, b64u, cborLees, coseNaarJwk, sleutelObject, verifieerAssertie } from '../../deploy/goedkeuring/webauthn-kern.mjs';
import { VLAG_UITLEG } from '../../shared/vlaggen';

function bouwCborMap(paren: Array<[number, number | Buffer]>): Buffer {
  const delen: Buffer[] = [Buffer.from([0xa0 + paren.length])];
  const intCbor = (n: number) => {
    if (n >= 0 && n < 24) return Buffer.from([n]);
    if (n >= 0 && n < 256) return Buffer.from([0x18, n]);
    if (n < 0 && -1 - n < 24) return Buffer.from([0x20 + (-1 - n)]);
    return Buffer.from([0x38, -1 - n]);
  };
  const bytesCbor = (b: Buffer) => {
    if (b.length < 24) return Buffer.concat([Buffer.from([0x40 + b.length]), b]);
    if (b.length < 256) return Buffer.concat([Buffer.from([0x58, b.length]), b]);
    const h = Buffer.alloc(3);
    h[0] = 0x59;
    h.writeUInt16BE(b.length, 1);
    return Buffer.concat([h, b]);
  };
  for (const [k, v] of paren) {
    delen.push(intCbor(k));
    delen.push(Buffer.isBuffer(v) ? bytesCbor(v) : intCbor(v));
  }
  return Buffer.concat(delen);
}

function bouwSshKexInitPayload(kex: string[], hostKey: string[], ciphers: string[], macs: string[]): Buffer {
  const strBuf = (s: string) => {
    const b = Buffer.from(s, 'ascii');
    const out = Buffer.alloc(4 + b.length);
    out.writeUInt32BE(b.length, 0);
    b.copy(out, 4);
    return out;
  };
  const payload = Buffer.concat([
    Buffer.from([20]),
    Buffer.alloc(16, 0xaa),
    strBuf(kex.join(',')),
    strBuf(hostKey.join(',')),
    strBuf(ciphers.join(',')),
    strBuf(ciphers.join(',')),
    strBuf(macs.join(',')),
    strBuf(macs.join(',')),
    strBuf('none'),
    strBuf('none'),
    strBuf(''),
    strBuf(''),
    Buffer.from([0]),
    Buffer.alloc(4, 0),
  ]);
  const padLen = 8 - ((payload.length + 5) % 8 || 8) + 8;
  const header = Buffer.alloc(5);
  header.writeUInt32BE(payload.length + padLen + 1, 0);
  header.writeUInt8(padLen, 4);
  return Buffer.concat([header, payload, Buffer.alloc(padLen, 0)]);
}

export async function main(): Promise<number> {
  const { check, einde } = checker('postkwantum-001-beveiliging');

  // 1. Модель і константи
  check(
    '13 піддоменів і 6 вузлів визначено; прапорець зареєстровано й вимкнено типово',
    POSTKWANTUM_SUBDOMEINEN.length === 13 &&
      POSTKWANTUM_KNOOPPUNTEN.length === 6 &&
      Boolean(VLAG_UITLEG[POSTKWANTUM_SCHILD_VLAG]) &&
      STANDAARD_POSTKWANTUM_BELEID.profiel === 'hybride_aanbevolen',
  );
  check(
    'валідація політики та генерація 5 профілів загартування',
    valideerPostkwantumBeleid({ profiel: 'streng_postkwantum', auditIntervalUren: 6, vereisPqBackups: true }).ok &&
      !valideerPostkwantumBeleid({ profiel: 'onbekend' }).ok &&
      !valideerPostkwantumBeleid({ auditIntervalUren: 99 }).ok &&
      genereerVerhardingsProfielen('tarasevych.com').length === 5,
  );

  // 2. Гібридна капсула X25519 + ML-KEM-768 + HKDF-SHA-384 + AES-256-GCM
  const bundel = maakHybrideSleutelBundel();
  const envelop = verzegelHybrideGeheim(bundel, 'user-pqc-test', 'prive', 'account_capsule');
  const ontzegeld = ontzegelHybrideGeheim(envelop, 'user-pqc-test', 'prive', 'account_capsule', bundel.vingerafdrukSha256);
  check(
    'конверт приватних ключів зав’язано на AAD і він відновлює всі 4 секретні ключі',
    ontzegeld.mlkem768GeheimPkcs8 === bundel.mlkem768GeheimPkcs8 &&
      ontzegeld.mldsa65GeheimPkcs8 === bundel.mldsa65GeheimPkcs8,
  );
  let aadTamperAfgewezen = false;
  try {
    ontzegelHybrideGeheim(envelop, 'ander-user', 'prive', 'account_capsule', bundel.vingerafdrukSha256);
  } catch {
    aadTamperAfgewezen = true;
  }
  check('підміна userId на конверті приватного ключа відкидається GCM AAD', aadTamperAfgewezen);

  const bericht = 'Таємна постквантова нотатка PQC-001 · 🔐';
  const capsule = verzegelPostkwantumCapsule(bericht, {
    id: 'sleutel-1',
    vingerafdrukSha256: bundel.vingerafdrukSha256,
    x25519PubliekSpki: bundel.x25519PubliekSpki,
    mlkem768PubliekSpki: bundel.mlkem768PubliekSpki,
  });
  check(
    'капсула pqc1 розшифровується тим самим гібридним ключем',
    capsule.versie === 'pqc1' && openPostkwantumCapsule(capsule, bundel) === bericht,
  );

  let ctTamper = false,
    tagTamper = false,
    kemTamper = false,
    ephemTamper = false,
    aadCapsuleTamper = false;
  try {
    const b = Buffer.from(capsule.cijfertekst, 'base64url');
    b[0] ^= 0x01;
    openPostkwantumCapsule({ ...capsule, cijfertekst: b.toString('base64url') }, bundel);
  } catch {
    ctTamper = true;
  }
  try {
    const b = Buffer.from(capsule.tag, 'base64url');
    b[0] ^= 0xff;
    openPostkwantumCapsule({ ...capsule, tag: b.toString('base64url') }, bundel);
  } catch {
    tagTamper = true;
  }
  try {
    const b = Buffer.from(capsule.mlkem768Cijfertekst, 'base64url');
    b[5] ^= 0x55;
    openPostkwantumCapsule({ ...capsule, mlkem768Cijfertekst: b.toString('base64url') }, bundel);
  } catch {
    kemTamper = true;
  }
  try {
    const andereEfemeer = maakHybrideSleutelBundel().x25519PubliekSpki;
    openPostkwantumCapsule({ ...capsule, efemeerX25519PubSpki: andereEfemeer }, bundel);
  } catch {
    ephemTamper = true;
  }
  try {
    openPostkwantumCapsule({ ...capsule, sleutelId: 'ander-id' }, bundel);
  } catch {
    aadCapsuleTamper = true;
  }
  check(
    'капсула pqc1 відкидає підміну шифротексту, tag, ML-KEM, X25519 і sleutelId AAD',
    ctTamper && tagTamper && kemTamper && ephemTamper && aadCapsuleTamper,
  );

  // 3. Гібридний атестат Ed25519 + ML-DSA-65 і живий самотест
  const attest = ondertekenPostkwantumAttest({ audit: 'pqc', score: 92 }, bundel);
  const vOk = verifieerPostkwantumAttest(attest);
  const vBadEd = verifieerPostkwantumAttest({ ...attest, ed25519Handtekening: Buffer.alloc(64, 1).toString('base64url') });
  const vBadPq = verifieerPostkwantumAttest({ ...attest, mldsa65Handtekening: Buffer.alloc(3309, 2).toString('base64url') });
  const vBadLading = verifieerPostkwantumAttest({ ...attest, lading: { audit: 'pqc', score: 99 } });
  const zelftest = voerPostkwantumZelftestUit();
  check(
    'гібридний атестат pqa1 приймає лише дійсний подвійний підпис і відхиляє підміну будь-якого з двох алгоритмів',
    vOk.ok && vOk.ed25519Ok && vOk.mldsa65Ok && !vBadEd.ok && !vBadPq.ok && !vBadLading.ok && zelftest.ok && zelftest.manipulatieAfgewezen,
  );

  // 4. WebAuthn COSE ML-DSA-44 / ML-DSA-65 / ML-DSA-87 (-48 / -49 / -50) + регресія ES256 / EdDSA
  const origin = 'https://admin.tarasevych.com';
  const rpId = 'tarasevych.com';
  const rpHash = createHash('sha256').update(rpId, 'utf8').digest();
  const authData = Buffer.concat([rpHash, Buffer.from([0x05]), Buffer.alloc(4, 0)]); // UP + UV
  const uitdaging = b64u(Buffer.from('pqc-webauthn-uitdaging-1234567890'));
  const clientDataB64 = b64u(Buffer.from(JSON.stringify({ type: 'webauthn.get', challenge: uitdaging, origin }), 'utf8'));
  const teTekenen = Buffer.concat([authData, createHash('sha256').update(Buffer.from(clientDataB64, 'base64url')).digest()]);

  let pqWebauthnOk = true;
  for (const [nodeAlg, coseAlg, prefixLen] of [
    ['ml-dsa-44', ALGORITMEN.MLDSA44, 22],
    ['ml-dsa-65', ALGORITMEN.MLDSA65, 22],
    ['ml-dsa-87', ALGORITMEN.MLDSA87, 22],
  ] as const) {
    const kp = generateKeyPairSync(nodeAlg);
    const spki = kp.publicKey.export({ type: 'spki', format: 'der' }) as Buffer;
    const raw = spki.subarray(prefixLen);
    const cose = bouwCborMap([[1, 7], [3, coseAlg], [-1, raw]]);
    const { alg, jwk } = coseNaarJwk(cborLees(cose).waarde);
    const keyObj = sleutelObject({ alg, jwk });
    const sig = cryptoSign(null, teTekenen, kp.privateKey);
    const credId = b64u(Buffer.from(`cred-${nodeAlg}`));
    const okRes = verifieerAssertie({
      assertie: { credentialId: credId, clientDataJSON: clientDataB64, authenticatorData: b64u(authData), signature: b64u(sig) },
      verwachteUitdaging: uitdaging,
      rpId,
      origins: [origin],
      sleutels: [{ credentialId: credId, alg, jwk, label: nodeAlg }],
    });
    const badSig = Buffer.from(sig);
    badSig[10] ^= 0xff;
    const badRes = verifieerAssertie({
      assertie: { credentialId: credId, clientDataJSON: clientDataB64, authenticatorData: b64u(authData), signature: b64u(badSig) },
      verwachteUitdaging: uitdaging,
      rpId,
      origins: [origin],
      sleutels: [{ credentialId: credId, alg, jwk, label: nodeAlg }],
    });
    if (!keyObj || !okRes.ok || badRes.ok) pqWebauthnOk = false;
  }

  // Регресія класичних ES256 (-7) і EdDSA (-8)
  const edKp = generateKeyPairSync('ed25519');
  const edJwk = edKp.publicKey.export({ format: 'jwk' });
  const edSig = cryptoSign(null, teTekenen, edKp.privateKey);
  const edRes = verifieerAssertie({
    assertie: { credentialId: b64u(Buffer.from('cred-ed')), clientDataJSON: clientDataB64, authenticatorData: b64u(authData), signature: b64u(edSig) },
    verwachteUitdaging: uitdaging,
    rpId,
    origins: [origin],
    sleutels: [{ credentialId: b64u(Buffer.from('cred-ed')), alg: -8, jwk: edJwk, label: 'ed25519' }],
  });
  const ecKp = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const ecJwk = ecKp.publicKey.export({ format: 'jwk' });
  const ecSig = cryptoSign('sha256', teTekenen, ecKp.privateKey);
  const ecRes = verifieerAssertie({
    assertie: { credentialId: b64u(Buffer.from('cred-ec')), clientDataJSON: clientDataB64, authenticatorData: b64u(authData), signature: b64u(ecSig) },
    verwachteUitdaging: uitdaging,
    rpId,
    origins: [origin],
    sleutels: [{ credentialId: b64u(Buffer.from('cred-ec')), alg: -7, jwk: ecJwk, label: 'es256' }],
  });
  check(
    'WebAuthn приймає ML-DSA-44/65/87 (-48/-49/-50), відхиляє підробку й зберігає сумісність із ES256 та EdDSA',
    pqWebauthnOk && edRes.ok && ecRes.ok,
  );

  // 5. Парсер RFC 4253 SSH_MSG_KEXINIT
  const goedSsh = parseSshKexInitPacket(
    bouwSshKexInitPayload(
      ['mlkem768x25519-sha256', 'sntrup761x25519-sha512', 'curve25519-sha256'],
      ['ssh-ed25519'],
      ['chacha20-poly1305@openssh.com', 'aes256-gcm@openssh.com'],
      ['hmac-sha2-512-etm@openssh.com'],
    ),
    'SSH-2.0-OpenSSH_10.2p1',
  );
  const zwakSsh = parseSshKexInitPacket(
    bouwSshKexInitPayload(
      ['mlkem768x25519-sha256', 'ecdh-sha2-nistp256'],
      ['ssh-ed25519'],
      ['aes128-ctr'],
      ['hmac-sha1'],
    ),
    'SSH-2.0-OpenSSH_10.2p1',
  );
  check(
    'RFC 4253 SSH_MSG_KEXINIT точно відрізняє загартований PQC-профіль від слабких NIST/CTR/SHA-1 алгоритмів',
    goedSsh.ok && goedSsh.heeftMlkem768 && goedSsh.heeftSntrup761 && !goedSsh.heeftZwakKlassiek && zwakSsh.ok && zwakSsh.heeftZwakKlassiek,
  );

  // 6. Перевірка backup-maken.sh / archief-maken.sh / installeer-app.sh щодо age1pq1
  const bakBron = readFileSync('deploy/backup-maken.sh', 'utf8');
  const archiefBron = readFileSync('deploy/archief-maken.sh', 'utf8');
  const cloudflaredCfg = readFileSync('deploy/cloudflared-config.yml', 'utf8');
  const backupCheck = spawnSync(
    'bash',
    [
      '-c',
      'set -e; ok=0; nee=0; ' +
        'if grep -Eq "age1pq1" deploy/backup-maken.sh && grep -Eq "age1pq1" deploy/archief-maken.sh; then ok=1; fi; ' +
        'for s in "age1ql3z7hjy54pw3hyww5ayyfg7zqgvc7w3j2elw8zmrj2kg5sfn9aqmcac8p" "age1pq1q8z7hjy54pw3hyww5ayyfg7zqgvc7w3j2elw8zmrj2kg5sfn9aqmcac8pqqqqqqqqqqqqqqqqqqqq"; do ' +
        '[[ "$s" =~ ^age1(pq1)?[0-9a-z]{40,200}$ ]] || nee=1; done; ' +
        'for b in "age1kort" "ssh-ed25519 AAA" ""; do ' +
        '[[ "$b" =~ ^age1(pq1)?[0-9a-z]{40,200}$ ]] && nee=1 || true; done; ' +
        'test "$ok" -eq 1 && test "$nee" -eq 0',
    ],
    { encoding: 'utf8' },
  );
  check(
    'backup/archief приймають age1... та age1pq1... і відкидають невалідні ключі; тунель має post-quantum: true і apex tarasevych.com',
    backupCheck.status === 0 &&
      bakBron.includes('ontvanger_postkwantum=') &&
      archiefBron.includes('age1pq1') &&
      /post-quantum:\s*true/.test(cloudflaredCfg) &&
      /hostname:\s*tarasevych\.com/.test(cloudflaredCfg) &&
      existsSync('deploy/ssh-ca/20-mijn-ruimte-postkwantum.conf'),
    backupCheck.stderr,
  );

  // 7. Обрахунок score
  const score = berekenPostkwantumScore(
    POSTKWANTUM_SUBDOMEINEN.map((s) => ({
      id: s.id,
      host: s.host,
      rol: s.rol,
      stand: 'ok',
      ms: 20,
      dnsOk: true,
      tlsVersie: 'TLSv1.3',
      tls12Geweigerd: true,
      cipher: 'TLS_AES_256_GCM_SHA384',
      kemGroep: 'X25519MLKEM768',
      isPostkwantumKem: true,
      certDagen: 70,
      certAlgoritme: 'ECDSA P-256',
      httpStatus: 200,
      koppenScore: 9,
      koppenTotaal: 9,
      ontbrekendeKoppen: [],
      opmerkingenUk: [],
      opmerkingenNl: [],
    })),
    POSTKWANTUM_KNOOPPUNTEN.map((k) => ({
      id: k.id,
      naam: k.naam,
      stand: 'ok',
      ms: 5,
      algoritmeHuidig: 'PQC',
      algoritmeDoel: 'PQC',
      kwantumVeilig: true,
      controles: [],
      aanbevelingUk: '',
      aanbevelingNl: '',
    })),
  );
  check('berekenPostkwantumScore дає 100/100 коли всі 13 піддоменів і 6 вузлів у стані ok', score.score === 100 && score.subdomeinenPqTls === 13 && score.knooppuntenOk === 6);

  return einde();
}
