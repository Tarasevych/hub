// Потокове та буферне шифрування у формат age (v1, X25519) лише засобами Node.js без тимчасових відкритих файлів на диску.
// Головний публічний ключ засновника (age1st2ew4c...) ЗАВЖДИ залишається обов'язковим першим отримувачем (-r),
// а додаткові отримувачі (наприклад, черговий оператор стенду) додаються через --extra-ontvanger, --extra-ontvanger-bestand
// або змінну середовища AGE_EXTRA_ONTVANGERS.
//
// Versleutelt een stroom (stdin of bronbestand) rechtstreeks naar een age-bestand (v1, X25519) met uitsluitend Node.js.
// De primaire publieke sleutel van de oprichter blijft ALTIJD de verplichte eerste ontvanger (-r), aangevuld met optionele
// extra ontvangers via --extra-ontvanger, --extra-ontvanger-bestand of AGE_EXTRA_ONTVANGERS.
//
// Gebruik:
//   <bron> | node scripts/age-versleutel.mjs --stdin [--extra-ontvanger <age1...>] [--extra-ontvanger-bestand <pad>] --uit <uitvoer.age>
//   node scripts/age-versleutel.mjs --in <bronbestand> [--extra-ontvanger <age1...>] --uit <uitvoer.age>
//   <bron> | node scripts/age-versleutel.mjs <publieke-sleutel-bestand> <uitvoer.age> [--extra-ontvanger <age1...>]
// Formaat: https://age-encryption.org/v1
import { createCipheriv, createHmac, createPublicKey, diffieHellman, generateKeyPairSync, hkdfSync, randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, unlinkSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const STICHTER_AGE_ONTVANGER = 'age1st2ew4cecq2slgrx6vg22wzhwmfxqt706cdmlv5tuqwa49nk4cks0hjrmk';
export const AGE_ONTVANGER_PATROON = /^age1[0-9a-z]{50,}$/;

const CHARSET = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l';
const STREAM_BLOK_GROOTTE = 65536;

const polymod = (values) => {
  const GEN = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];
  let chk = 1;
  for (const v of values) {
    const top = chk >>> 25;
    chk = ((chk & 0x1ffffff) << 5) ^ v;
    for (let i = 0; i < 5; i += 1) {
      if ((top >>> i) & 1) chk ^= GEN[i];
    }
  }
  return chk >>> 0;
};

const hrpExpand = (hrp) => [
  ...[...hrp].map((c) => c.charCodeAt(0) >>> 5),
  0,
  ...[...hrp].map((c) => c.charCodeAt(0) & 31),
];

/** Bech32-sleutel (age1...) naar 32 bytes X25519-publieke sleutel. */
export function decodeRecipient(text) {
  const s = String(text ?? '').trim().toLowerCase();
  const pos = s.lastIndexOf('1');
  const hrp = s.slice(0, pos);
  if (hrp !== 'age') throw new Error('Geen age-publieke sleutel');
  const data = [...s.slice(pos + 1)].map((c) => {
    const i = CHARSET.indexOf(c);
    if (i < 0) throw new Error('Ongeldig teken in sleutel');
    return i;
  });
  if (polymod([...hrpExpand(hrp), ...data]) !== 1) throw new Error('Controlesom van de sleutel klopt niet');
  const words = data.slice(0, -6);
  let acc = 0;
  let bits = 0;
  const out = [];
  for (const w of words) {
    acc = (acc << 5) | w;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      out.push((acc >> bits) & 255);
      acc &= (1 << bits) - 1;
    }
  }
  if (out.length !== 32) throw new Error('Onverwachte sleutellengte');
  return Buffer.from(out);
}

/** Strikte formaat- en Bech32-controle voor een publieke age1-ontvangersleutel (^age1[0-9a-z]{50,}$). */
export function valideerOntvangerSleutel(tekst) {
  const sleutel = String(tekst ?? '').trim();
  if (!AGE_ONTVANGER_PATROON.test(sleutel)) {
    throw new Error(`Ongeldig formaat van age-ontvangersleutel (verwacht ^age1[0-9a-z]{50,}$): ${sleutel || '<leeg>'}`);
  }
  const bytes = decodeRecipient(sleutel);
  return { sleutel, bytes };
}

/** Leest en valideert een of meer publieke age1-sleutels uit een ontvangersbestand (negeert lege regels en #-opmerkingen). */
export function ontleedOntvangersUitTekst(inhoud, bronNaam = 'bestand') {
  const gevonden = [];
  for (const ruweRegel of String(inhoud ?? '').split(/\r?\n/)) {
    const regel = ruweRegel.trim();
    if (!regel || regel.startsWith('#')) continue;
    gevonden.push(valideerOntvangerSleutel(regel));
  }
  if (gevonden.length === 0) {
    throw new Error(`Geen geldige age-publieke sleutel gevonden in ${bronNaam}`);
  }
  return gevonden;
}

/** Leest extra ontvangers uit AGE_EXTRA_ONTVANGERS (gescheiden door komma's en/of witruimte). */
export function ontleedExtraOntvangersOmgeving(envWaarde) {
  const ruw = String(envWaarde ?? '').trim();
  if (!ruw) return [];
  return ruw
    .split(/[\s,]+/)
    .filter(Boolean)
    .map((deel) => valideerOntvangerSleutel(deel));
}

function zoekStandaardStichterBestand() {
  const hier = path.dirname(fileURLToPath(import.meta.url));
  const kandidaten = [
    String(process.env.AGE_ONTVANGER_BESTAND || '').trim(),
    path.resolve(hier, '..', 'deploy', 'age-ontvanger.pub'),
    path.resolve(hier, '..', 'age-ontvanger.pub'),
    'T:\\mijn-ruimte\\hulpmiddelen\\age\\backup-ontvanger.age.pub',
    '/etc/mijn-ruimte/backup-ontvanger.age.pub',
  ].filter(Boolean);
  for (const pad of kandidaten) {
    if (existsSync(pad)) return pad;
  }
  return '';
}

/**
 * Verzamelt alle unieke ontvangers waarbij de primaire sleutel van de oprichter (STICHTER_AGE_ONTVANGER)
 * ALTIJD op positie 0 blijft staan zodat offline herstel door de oprichter nooit verloren gaat.
 */
export function verzamelOntvangers(opties = {}) {
  const {
    ontvangerBestand = '',
    extraOntvangers = [],
    extraOntvangerBestanden = [],
    envExtraOntvangers = process.env.AGE_EXTRA_ONTVANGERS,
  } = opties;

  const stichter = valideerOntvangerSleutel(STICHTER_AGE_ONTVANGER);
  const lijst = [stichter];
  const gezien = new Set([stichter.sleutel]);
  const voegToe = (item) => {
    if (!gezien.has(item.sleutel)) {
      gezien.add(item.sleutel);
      lijst.push(item);
    }
  };

  if (ontvangerBestand) {
    if (!existsSync(ontvangerBestand)) {
      throw new Error(`Ontvangersbestand bestaat niet: ${ontvangerBestand}`);
    }
    for (const item of ontleedOntvangersUitTekst(readFileSync(ontvangerBestand, 'utf8'), ontvangerBestand)) {
      voegToe(item);
    }
  } else {
    const standaardPad = zoekStandaardStichterBestand();
    if (standaardPad) {
      for (const item of ontleedOntvangersUitTekst(readFileSync(standaardPad, 'utf8'), standaardPad)) {
        voegToe(item);
      }
    }
  }

  for (const extra of extraOntvangers) {
    voegToe(valideerOntvangerSleutel(extra));
  }

  for (const bestandPad of extraOntvangerBestanden) {
    const schoonPad = String(bestandPad ?? '').trim();
    if (!schoonPad || !existsSync(schoonPad)) {
      throw new Error(`Extra ontvangersbestand bestaat niet: ${schoonPad || '<leeg>'}`);
    }
    for (const item of ontleedOntvangersUitTekst(readFileSync(schoonPad, 'utf8'), schoonPad)) {
      voegToe(item);
    }
  }

  for (const item of ontleedExtraOntvangersOmgeving(envExtraOntvangers)) {
    voegToe(item);
  }

  return lijst;
}

const b64 = (buf) => Buffer.from(buf).toString('base64').replace(/=+$/, '');
const chacha = (key, nonce, data) => {
  const c = createCipheriv('chacha20-poly1305', key, nonce, { authTagLength: 16 });
  return Buffer.concat([c.update(data), c.final(), c.getAuthTag()]);
};
const hkdf = (ikm, salt, info) => Buffer.from(hkdfSync('sha256', ikm, salt, info, 32));

function normaliseerOntvangerBytes(recipient, extraRecipients = []) {
  const ruw = Array.isArray(recipient) ? [...recipient, ...extraRecipients] : [recipient, ...extraRecipients];
  if (ruw.length === 0) throw new Error('Ten minste één age-ontvanger is vereist');
  return ruw.map((item) => {
    if (Buffer.isBuffer(item)) {
      if (item.length !== 32) throw new Error('Onverwachte sleutellengte');
      return item;
    }
    if (item instanceof Uint8Array) {
      if (item.byteLength !== 32) throw new Error('Onverwachte sleutellengte');
      return Buffer.from(item);
    }
    if (item && typeof item === 'object' && Buffer.isBuffer(item.bytes)) {
      if (item.bytes.length !== 32) throw new Error('Onverwachte sleutellengte');
      return item.bytes;
    }
    if (typeof item === 'string') {
      return valideerOntvangerSleutel(item).bytes;
    }
    throw new Error('Ongeldige age-ontvanger');
  });
}

function bouwAgeKop(fileKey, ontvangerBytesLijst) {
  const stanzas = ontvangerBytesLijst.map((recipient) => {
    const eph = generateKeyPairSync('x25519');
    const share = Buffer.from(eph.publicKey.export({ format: 'jwk' }).x, 'base64url');
    const rcpt = createPublicKey({
      key: { kty: 'OKP', crv: 'X25519', x: recipient.toString('base64url') },
      format: 'jwk',
    });
    const shared = diffieHellman({ privateKey: eph.privateKey, publicKey: rcpt });
    if (shared.every((b) => b === 0)) throw new Error('Ongeldig X25519 gedeeld geheim');
    const wrapKey = hkdf(shared, Buffer.concat([share, recipient]), 'age-encryption.org/v1/X25519');
    const body = chacha(wrapKey, Buffer.alloc(12), fileKey);
    return `-> X25519 ${b64(share)}\n${b64(body)}`;
  });
  const headerNoMac = ['age-encryption.org/v1', ...stanzas, '---'].join('\n');
  const mac = createHmac('sha256', hkdf(fileKey, Buffer.alloc(0), 'header')).update(headerNoMac).digest();
  return Buffer.from(`${headerNoMac} ${b64(mac)}\n`, 'latin1');
}

function versleutelStreamBlok(streamKey, teller, data, isLaatste) {
  const n = Buffer.alloc(12);
  n.writeBigUInt64BE(teller, 3); // 11 bytes big-endian teller (de bovenste 3 bytes blijven 0)
  n[11] = isLaatste ? 1 : 0;
  return chacha(streamKey, n, data);
}

/** Zet `plaintext` (Buffer) om naar een age-bestand voor één of meer ontvangers. */
export function encrypt(plaintext, recipient, extraRecipients = []) {
  const invoer = Buffer.isBuffer(plaintext) ? plaintext : Buffer.from(plaintext);
  const ontvangerBytesLijst = normaliseerOntvangerBytes(recipient, extraRecipients);
  const fileKey = randomBytes(16);
  const kop = bouwAgeKop(fileKey, ontvangerBytesLijst);
  const nonce = randomBytes(16);
  const streamKey = hkdf(fileKey, nonce, 'payload');
  const chunks = [];
  let counter = 0n;
  let offset = 0;
  while (invoer.length - offset > STREAM_BLOK_GROOTTE) {
    chunks.push(versleutelStreamBlok(streamKey, counter, invoer.subarray(offset, offset + STREAM_BLOK_GROOTTE), false));
    counter += 1n;
    offset += STREAM_BLOK_GROOTTE;
  }
  chunks.push(versleutelStreamBlok(streamKey, counter, invoer.subarray(offset), true));
  return Buffer.concat([kop, nonce, ...chunks]);
}

async function schrijfStuk(doelStream, buf) {
  if (!doelStream.write(buf)) {
    await once(doelStream, 'drain');
  }
}

/**
 * Versleutelt een leesbare stroom (zoals process.stdin van pg_dump) rechtstreeks in 64 KiB STREAM-blokken
 * naar een schrijfbare stroom zonder tussentijds onversleuteld bestand op schijf.
 */
export async function encryptStream(bronStream, doelStream, recipient, extraRecipients = []) {
  const ontvangerBytesLijst = normaliseerOntvangerBytes(recipient, extraRecipients);
  const fileKey = randomBytes(16);
  const kop = bouwAgeKop(fileKey, ontvangerBytesLijst);
  const nonce = randomBytes(16);
  const streamKey = hkdf(fileKey, nonce, 'payload');

  await schrijfStuk(doelStream, Buffer.concat([kop, nonce]));

  let wachtrij = Buffer.alloc(0);
  let counter = 0n;

  for await (const deel of bronStream) {
    const stuk = Buffer.isBuffer(deel) ? deel : Buffer.from(deel);
    if (stuk.length === 0) continue;
    wachtrij = wachtrij.length === 0 ? stuk : Buffer.concat([wachtrij, stuk]);
    // Houd ten minste 1 byte achter zodat een bestand van exact N * 65536 bytes nooit met een leeg eindblok eindigt.
    while (wachtrij.length > STREAM_BLOK_GROOTTE) {
      const blok = wachtrij.subarray(0, STREAM_BLOK_GROOTTE);
      wachtrij = wachtrij.subarray(STREAM_BLOK_GROOTTE);
      await schrijfStuk(doelStream, versleutelStreamBlok(streamKey, counter, blok, false));
      counter += 1n;
    }
  }

  await schrijfStuk(doelStream, versleutelStreamBlok(streamKey, counter, wachtrij, true));
}

export async function versleutelStroomNaarBestand(bronStream, uitPad, ontvangers) {
  const doelAbs = path.resolve(uitPad);
  mkdirSync(path.dirname(doelAbs), { recursive: true });
  const tijdelijkPad = `${doelAbs}.part-${process.pid}-${randomBytes(4).toString('hex')}`;
  const uitStream = createWriteStream(tijdelijkPad, { mode: 0o600 });
  let foutOpgetreden = null;
  uitStream.on('error', (err) => {
    foutOpgetreden = err;
  });

  try {
    await encryptStream(bronStream, uitStream, ontvangers);
    await new Promise((resolve, reject) => {
      if (foutOpgetreden) {
        reject(foutOpgetreden);
        return;
      }
      uitStream.end(() => {
        if (foutOpgetreden) reject(foutOpgetreden);
        else resolve();
      });
    });
    renameSync(tijdelijkPad, doelAbs);
  } catch (err) {
    uitStream.destroy();
    try {
      if (existsSync(tijdelijkPad)) unlinkSync(tijdelijkPad);
    } catch {
      /* opruimen van tijdelijke versleutelde uitvoer is best-effort */
    }
    throw err;
  }
}

export function ontleedOpdrachtregel(argv) {
  let gebruikStdin = false;
  let inPad = '';
  let uitPad = '';
  let ontvangerBestand = '';
  const extraOntvangers = [];
  const extraOntvangerBestanden = [];
  const positioneel = [];

  const leesWaarde = (vlag, index) => {
    if (index + 1 >= argv.length) {
      throw new Error(`Ontbrekende waarde voor ${vlag}`);
    }
    return argv[index + 1];
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--stdin') {
      gebruikStdin = true;
    } else if (arg === '--in' || arg === '--invoer' || arg === '--bron') {
      inPad = leesWaarde(arg, i);
      i += 1;
    } else if (arg.startsWith('--in=') || arg.startsWith('--invoer=') || arg.startsWith('--bron=')) {
      inPad = arg.slice(arg.indexOf('=') + 1);
    } else if (arg === '--uit' || arg === '--uitvoer' || arg === '-o') {
      uitPad = leesWaarde(arg, i);
      i += 1;
    } else if (arg.startsWith('--uit=') || arg.startsWith('--uitvoer=')) {
      uitPad = arg.slice(arg.indexOf('=') + 1);
    } else if (arg === '--ontvanger-bestand') {
      ontvangerBestand = leesWaarde(arg, i);
      i += 1;
    } else if (arg.startsWith('--ontvanger-bestand=')) {
      ontvangerBestand = arg.slice(arg.indexOf('=') + 1);
    } else if (arg === '--extra-ontvanger') {
      extraOntvangers.push(leesWaarde(arg, i));
      i += 1;
    } else if (arg.startsWith('--extra-ontvanger=')) {
      extraOntvangers.push(arg.slice(arg.indexOf('=') + 1));
    } else if (arg === '--extra-ontvanger-bestand') {
      extraOntvangerBestanden.push(leesWaarde(arg, i));
      i += 1;
    } else if (arg.startsWith('--extra-ontvanger-bestand=')) {
      extraOntvangerBestanden.push(arg.slice(arg.indexOf('=') + 1));
    } else if (arg.startsWith('-')) {
      throw new Error(`Onbekende optie: ${arg}`);
    } else {
      positioneel.push(arg);
    }
  }

  if (gebruikStdin && inPad) {
    throw new Error('Gebruik --stdin of --in <bestand>, niet allebei tegelijk');
  }

  if (!gebruikStdin && !inPad && !uitPad && positioneel.length === 2) {
    // Bestaande aanroep: <bron> | node scripts/age-versleutel.mjs <publieke-sleutel-bestand> <uitvoer.age>
    if (!ontvangerBestand) ontvangerBestand = positioneel[0];
    uitPad = positioneel[1];
    gebruikStdin = true;
  } else if (gebruikStdin && !uitPad && positioneel.length === 1) {
    uitPad = positioneel[0];
  } else if (gebruikStdin && !uitPad && positioneel.length === 2 && !ontvangerBestand) {
    ontvangerBestand = positioneel[0];
    uitPad = positioneel[1];
  } else if (!gebruikStdin && !inPad && uitPad && positioneel.length === 1) {
    inPad = positioneel[0];
  } else if (positioneel.length > 0) {
    throw new Error(`Onverwachte positionele argumenten: ${positioneel.join(' ')}`);
  }

  if (!uitPad) {
    throw new Error(
      'gebruik: <bron> | node scripts/age-versleutel.mjs --stdin [--extra-ontvanger <age1...>] --uit <uitvoer.age> ' +
        'of: node scripts/age-versleutel.mjs --in <bron> --uit <uitvoer.age>',
    );
  }
  if (!gebruikStdin && !inPad) {
    throw new Error('Geef --stdin of --in <bronbestand> op');
  }

  return {
    gebruikStdin,
    inPad,
    uitPad,
    ontvangerBestand,
    extraOntvangers,
    extraOntvangerBestanden,
  };
}

// ---- opdrachtregel ----
if (process.argv[1] && process.argv[1].replace(/\\/g, '/').endsWith('age-versleutel.mjs')) {
  try {
    const cli = ontleedOpdrachtregel(process.argv.slice(2));
    const ontvangers = verzamelOntvangers({
      ontvangerBestand: cli.ontvangerBestand,
      extraOntvangers: cli.extraOntvangers,
      extraOntvangerBestanden: cli.extraOntvangerBestanden,
      envExtraOntvangers: process.env.AGE_EXTRA_ONTVANGERS,
    });
    if (!cli.gebruikStdin && !existsSync(cli.inPad)) {
      throw new Error(`Invoerbestand bestaat niet: ${cli.inPad}`);
    }
    const bron = cli.gebruikStdin ? process.stdin : createReadStream(cli.inPad);
    await versleutelStroomNaarBestand(bron, cli.uitPad, ontvangers);
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(2);
  }
}
