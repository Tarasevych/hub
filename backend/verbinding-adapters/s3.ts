// S3-compatibele opslag (AWS S3, MinIO, Wasabi, Backblaze B2 S3, …): ListObjectsV2, GET en PUT met AWS Signature Version 4, path-style.
import { createHash, createHmac } from 'node:crypto';
import { isIP } from 'node:net';
import { alleenHttps, httpFout, type Haal, type Uitslag } from './gemeen';
import type { BinaireHaal } from './webdav';
import { ipv6Groepen } from '../../shared/extern-bureaublad';
import { pinnedFetch, privateAddress } from '../veilig-ophalen';
import { xmlBlokken, xmlInhoud } from '../../shared/xml-blokken';

const sha = (s: string | Uint8Array) => createHash('sha256').update(s).digest('hex');
const hmac = (k: Buffer | string, s: string) => createHmac('sha256', k).update(s, 'utf8').digest();
const rfc3986 = (s: string) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

export const S3_GRENZEN = Object.freeze({
  maxKeys: 1000,
  defaultKeys: 200,
  maxBestandBytes: 32 * 1024 * 1024,
  maxUploadBytes: 32 * 1024 * 1024,
  timeoutMs: 20_000,
});

export type S3Sleutel = { toegangsId: string; geheim: string; regio: string };
export type S3Object = { sleutel: string; grootte: number; gewijzigd: string };
export type S3BoomResultaat = {
  mappen: string[];
  objecten: S3Object[];
  afgekapt: boolean;
  volgendeToken: string | null;
};

const standaardS3Haal = (maxBytes: number): BinaireHaal =>
  (url, init) => pinnedFetch(
    url,
    {
      method: init.method,
      headers: init.headers,
      body: init.body as unknown as string | undefined,
    },
    S3_GRENZEN.timeoutMs,
    maxBytes,
    'S3_BESTAND_TE_GROOT',
  );

function hostVeilig(u: URL, toestaanHttp?: boolean): boolean {
  if (toestaanHttp) return true;
  const literal = u.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!literal || literal === 'localhost' || literal.endsWith('.local') || literal.endsWith('.internal')) return false;
  if (isIP(literal) !== 0 || ipv6Groepen(literal) !== null) {
    return !privateAddress(literal);
  }
  return true;
}

/** Valideert een S3-objectsleutel (geen leading slash, null-byte, backslash of traversal). */
export function veiligS3SleutelPad(sleutelPad: string): string | null {
  const schoon = String(sleutelPad || '').trim().replace(/^\/+/, '');
  if (!schoon || schoon.endsWith('/') || schoon.includes('\0') || schoon.includes('\\')) return null;
  const segs = schoon.split('/');
  if (segs.some((s) => !s || s === '.' || s === '..')) return null;
  return schoon;
}

/** Valideert een optioneel S3-voorvoegsel (leeg toegestaan; geen traversal of backslash). */
export function veiligS3Prefix(prefix = ''): string | null {
  const schoon = String(prefix || '').trim().replace(/^\/+/, '');
  if (!schoon) return '';
  if (schoon.includes('\0') || schoon.includes('\\')) return null;
  const segs = schoon.split('/').filter(Boolean);
  if (segs.some((s) => s === '.' || s === '..')) return null;
  return schoon.endsWith('/') ? schoon : `${schoon}/`;
}

/** Ondertekent een S3-verzoek (SigV4; standaard GET zonder payload). `nu` is injecteerbaar voor tests. */
export function s3Onderteken(
  url: URL,
  sleutel: S3Sleutel,
  nu = new Date(),
  dienst = 's3',
  opties: { methode?: 'GET' | 'HEAD' | 'PUT' | 'DELETE'; payloadHash?: string; contentType?: string } = {},
): Record<string, string> {
  const methode = opties.methode ?? 'GET';
  const amzDatum = nu.toISOString().replace(/[:-]|\.\d{3}/g, ''), datum = amzDatum.slice(0, 8);
  const payloadHash = opties.payloadHash ?? sha('');
  const query = [...url.searchParams.entries()]
    .map(([k, v]) => [rfc3986(k), rfc3986(v)])
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : 1))
    .map(([k, v]) => `${k}=${v}`)
    .join('&');
  const headers: Record<string, string> = { host: url.host, 'x-amz-content-sha256': payloadHash, 'x-amz-date': amzDatum };
  if (opties.contentType) headers['content-type'] = opties.contentType.replace(/[\r\n]/g, '').trim();
  const namen = Object.keys(headers).sort();
  const pad = url.pathname.split('/').map((d) => rfc3986(decodeURIComponent(d))).join('/') || '/';
  const canoniek = `${methode}\n${pad}\n${query}\n${namen.map((n) => `${n}:${headers[n].trim()}\n`).join('')}\n${namen.join(';')}\n${payloadHash}`;
  const bereik = `${datum}/${sleutel.regio}/${dienst}/aws4_request`;
  const teTekenen = ['AWS4-HMAC-SHA256', amzDatum, bereik, sha(canoniek)].join('\n');
  const k = hmac(hmac(hmac(hmac(`AWS4${sleutel.geheim}`, datum), sleutel.regio), dienst), 'aws4_request');
  const handtekening = createHmac('sha256', k).update(teTekenen, 'utf8').digest('hex');
  const uit: Record<string, string> = {
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDatum,
    Authorization: `AWS4-HMAC-SHA256 Credential=${sleutel.toegangsId}/${bereik}, SignedHeaders=${namen.join(';')}, Signature=${handtekening}`,
  };
  if (headers['content-type']) uit['Content-Type'] = headers['content-type'];
  return uit;
}

export async function s3Lijst(haal: Haal, eindpunt: string, emmer: string, sleutel: S3Sleutel, opties: { toestaanHttp?: boolean; max?: number; nu?: Date } = {}): Promise<Uitslag<{ objecten: S3Object[]; afgekapt: boolean }>> {
  const basis = alleenHttps(eindpunt, opties.toestaanHttp);
  if (!basis || !hostVeilig(basis, opties.toestaanHttp)) return { ok: false, fout: 'S3_ADRES_ONGELDIG' };
  if (!/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(emmer)) return { ok: false, fout: 'S3_EMMER_ONGELDIG' };
  if (!sleutel.toegangsId || !sleutel.geheim) return { ok: false, fout: 'S3_GEGEVENS_ONTBREKEN' };
  const u = new URL(`/${emmer}`, basis); u.searchParams.set('list-type', '2'); u.searchParams.set('max-keys', String(Math.min(opties.max ?? 50, 1000)));
  let r: Response;
  try { r = await haal(u.toString(), { method: 'GET', headers: s3Onderteken(u, { ...sleutel, regio: sleutel.regio || 'us-east-1' }, opties.nu) }); }
  catch (e) { return { ok: false, fout: 'S3_ONBEREIKBAAR', detail: String((e as Error).message || '').slice(0, 120) }; }
  const tekst = await r.text();
  if (/<!(?:DOCTYPE|ENTITY)\b/i.test(tekst)) return { ok: false, fout: 'S3_ANTWOORD_ONGELDIG' };
  if (r.status !== 200) { const code = /<Code>([^<]+)<\/Code>/.exec(tekst)?.[1]; return { ok: false, fout: code === 'NoSuchBucket' ? 'S3_EMMER_NIET_GEVONDEN' : code === 'SignatureDoesNotMatch' || code === 'InvalidAccessKeyId' ? 'S3_TOEGANG_GEWEIGERD' : httpFout('S3', r.status), detail: code }; }
  if (!/<ListBucketResult/.test(tekst)) return { ok: false, fout: 'S3_ANTWOORD_ONGELDIG' };
  // SEC-002 (integraties-11): lineair (shared/xml-blokken.ts) in plaats van `/<Contents>[\s\S]*?<\/Contents>/g`, dat kwadratisch
  // was op een antwoord vol «<Contents>» zonder afsluitende tag; hoogstens 1000 objecten (de grens van max-keys).
  const objecten = xmlBlokken(tekst, 'Contents', 1000)
    .map((b) => ({ sleutel: /<Key>([^<]*)<\/Key>/.exec(b)?.[1] || '', grootte: Number(/<Size>(\d+)<\/Size>/.exec(b)?.[1] || 0), gewijzigd: /<LastModified>([^<]*)</.exec(b)?.[1] || '' }))
    .filter((o) => veiligS3SleutelPad(o.sleutel) !== null);
  return { ok: true, waarde: { objecten, afgekapt: /<IsTruncated>true<\/IsTruncated>/.test(tekst) } };
}

/** Begrensde mappen- en objectenboom via S3 ListObjectsV2 (met prefix en delimiter). */
export async function s3BoomLijst(
  haal: BinaireHaal | Haal | null,
  eindpunt: string,
  emmer: string,
  sleutel: S3Sleutel,
  opties: { prefix?: string; delimiter?: string; continuationToken?: string; max?: number; toestaanHttp?: boolean; nu?: Date } = {},
): Promise<Uitslag<S3BoomResultaat>> {
  const basis = alleenHttps(eindpunt, opties.toestaanHttp);
  if (!basis || !hostVeilig(basis, opties.toestaanHttp)) return { ok: false, fout: 'S3_ADRES_ONGELDIG' };
  if (!/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(emmer)) return { ok: false, fout: 'S3_EMMER_ONGELDIG' };
  if (!sleutel.toegangsId || !sleutel.geheim) return { ok: false, fout: 'S3_GEGEVENS_ONTBREKEN' };
  const veiligePrefix = veiligS3Prefix(opties.prefix || '');
  if (veiligePrefix === null) return { ok: false, fout: 'S3_PAD_ONGELDIG' };

  const u = new URL(`/${emmer}`, basis);
  u.searchParams.set('list-type', '2');
  u.searchParams.set('max-keys', String(Math.max(1, Math.min(opties.max ?? S3_GRENZEN.defaultKeys, S3_GRENZEN.maxKeys))));
  if (veiligePrefix) u.searchParams.set('prefix', veiligePrefix);
  const delimiter = opties.delimiter ?? '/';
  if (delimiter) u.searchParams.set('delimiter', delimiter);
  if (opties.continuationToken) u.searchParams.set('continuation-token', opties.continuationToken);

  const fetchFn: BinaireHaal = (haal as BinaireHaal | null) ?? standaardS3Haal(4 * 1024 * 1024);
  let r: Response;
  try {
    r = await fetchFn(u.toString(), {
      method: 'GET',
      headers: s3Onderteken(u, { ...sleutel, regio: sleutel.regio || 'us-east-1' }, opties.nu),
    });
  } catch (e) {
    return { ok: false, fout: 'S3_ONBEREIKBAAR', detail: String((e as Error).message || '').slice(0, 120) };
  }
  const tekst = await r.text();
  if (/<!(?:DOCTYPE|ENTITY)\b/i.test(tekst)) return { ok: false, fout: 'S3_ANTWOORD_ONGELDIG' };
  if (r.status !== 200) {
    const code = /<Code>([^<]+)<\/Code>/.exec(tekst)?.[1];
    return {
      ok: false,
      fout: code === 'NoSuchBucket' ? 'S3_EMMER_NIET_GEVONDEN' : code === 'SignatureDoesNotMatch' || code === 'InvalidAccessKeyId' ? 'S3_TOEGANG_GEWEIGERD' : httpFout('S3', r.status),
      detail: code,
    };
  }
  if (!/<ListBucketResult/.test(tekst)) return { ok: false, fout: 'S3_ANTWOORD_ONGELDIG' };

  const mappen = xmlBlokken(tekst, 'CommonPrefixes', 1000)
    .map((b) => xmlInhoud(b, 'Prefix').trim())
    .filter((p) => {
      if (!p) return false;
      const vp = veiligS3Prefix(p);
      return vp !== null && vp !== '';
    });
  const objecten = xmlBlokken(tekst, 'Contents', 1000)
    .map((b) => ({
      sleutel: xmlInhoud(b, 'Key').trim(),
      grootte: Number(xmlInhoud(b, 'Size').trim() || 0),
      gewijzigd: xmlInhoud(b, 'LastModified').trim(),
    }))
    .filter((o) => o.sleutel && o.sleutel !== veiligePrefix && veiligS3SleutelPad(o.sleutel) !== null);
  const volgendeToken = xmlInhoud(tekst, 'NextContinuationToken').trim() || null;

  return {
    ok: true,
    waarde: {
      mappen,
      objecten,
      afgekapt: /<IsTruncated>true<\/IsTruncated>/.test(tekst),
      volgendeToken,
    },
  };
}

/** Begrensd downloaden/lezen van één S3-object via GET. */
export async function s3LeesObject(
  haal: BinaireHaal | Haal | null,
  eindpunt: string,
  emmer: string,
  toegangsSleutel: S3Sleutel,
  objectSleutel: string,
  opties: { maxBytes?: number; toestaanHttp?: boolean; nu?: Date } = {},
): Promise<Uitslag<{ buffer: Buffer; contentType: string; bytes: number; etag: string }>> {
  const basis = alleenHttps(eindpunt, opties.toestaanHttp);
  if (!basis || !hostVeilig(basis, opties.toestaanHttp)) return { ok: false, fout: 'S3_ADRES_ONGELDIG' };
  if (!/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(emmer)) return { ok: false, fout: 'S3_EMMER_ONGELDIG' };
  if (!toegangsSleutel.toegangsId || !toegangsSleutel.geheim) return { ok: false, fout: 'S3_GEGEVENS_ONTBREKEN' };
  const schoonPad = veiligS3SleutelPad(objectSleutel);
  if (!schoonPad) return { ok: false, fout: 'S3_PAD_ONGELDIG' };

  const maxBytes = Math.max(1, Math.min(opties.maxBytes ?? S3_GRENZEN.maxBestandBytes, S3_GRENZEN.maxBestandBytes));
  const u = new URL(`/${emmer}/${schoonPad.split('/').map((s) => encodeURIComponent(s)).join('/')}`, basis);
  const fetchFn: BinaireHaal = (haal as BinaireHaal | null) ?? standaardS3Haal(maxBytes);

  let r: Response;
  try {
    r = await fetchFn(u.toString(), {
      method: 'GET',
      headers: s3Onderteken(u, { ...toegangsSleutel, regio: toegangsSleutel.regio || 'us-east-1' }, opties.nu),
    });
  } catch (e) {
    const msg = String((e as Error).message || '');
    if (msg === 'S3_BESTAND_TE_GROOT') return { ok: false, fout: 'S3_BESTAND_TE_GROOT' };
    return { ok: false, fout: 'S3_ONBEREIKBAAR', detail: msg.slice(0, 120) };
  }
  if (r.status < 200 || r.status >= 300) return { ok: false, fout: httpFout('S3', r.status) };
  const aangegeven = Number(r.headers.get('content-length') || 0);
  if (Number.isFinite(aangegeven) && aangegeven > maxBytes) return { ok: false, fout: 'S3_BESTAND_TE_GROOT' };
  const ab = await r.arrayBuffer();
  if (ab.byteLength > maxBytes) return { ok: false, fout: 'S3_BESTAND_TE_GROOT' };
  const buffer = Buffer.from(ab);
  return {
    ok: true,
    waarde: {
      buffer,
      contentType: (r.headers.get('content-type') || 'application/octet-stream').split(';')[0].trim() || 'application/octet-stream',
      bytes: buffer.byteLength,
      etag: String(r.headers.get('etag') || '').replace(/"/g, ''),
    },
  };
}

/** Begrensd uploaden/wegschrijven van één S3-object via PUT (SigV4 met payload-SHA256). */
export async function s3SchrijfObject(
  haal: BinaireHaal | null,
  eindpunt: string,
  emmer: string,
  toegangsSleutel: S3Sleutel,
  objectSleutel: string,
  inhoud: Uint8Array | Buffer,
  opties: { contentType?: string; maxBytes?: number; toestaanHttp?: boolean; nu?: Date } = {},
): Promise<Uitslag<{ sleutel: string; bytes: number; etag: string }>> {
  const basis = alleenHttps(eindpunt, opties.toestaanHttp);
  if (!basis || !hostVeilig(basis, opties.toestaanHttp)) return { ok: false, fout: 'S3_ADRES_ONGELDIG' };
  if (!/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(emmer)) return { ok: false, fout: 'S3_EMMER_ONGELDIG' };
  if (!toegangsSleutel.toegangsId || !toegangsSleutel.geheim) return { ok: false, fout: 'S3_GEGEVENS_ONTBREKEN' };
  const schoonPad = veiligS3SleutelPad(objectSleutel);
  if (!schoonPad) return { ok: false, fout: 'S3_PAD_ONGELDIG' };

  const maxBytes = Math.max(1, Math.min(opties.maxBytes ?? S3_GRENZEN.maxUploadBytes, S3_GRENZEN.maxUploadBytes));
  if (inhoud.byteLength > maxBytes) return { ok: false, fout: 'S3_BESTAND_TE_GROOT' };

  const buf = Buffer.isBuffer(inhoud) ? inhoud : Buffer.from(inhoud);
  const ct = String(opties.contentType || 'application/octet-stream').replace(/[\r\n]/g, '').trim() || 'application/octet-stream';
  const u = new URL(`/${emmer}/${schoonPad.split('/').map((s) => encodeURIComponent(s)).join('/')}`, basis);
  const fetchFn: BinaireHaal = haal ?? standaardS3Haal(1024 * 1024);

  let r: Response;
  try {
    r = await fetchFn(u.toString(), {
      method: 'PUT',
      headers: s3Onderteken(u, { ...toegangsSleutel, regio: toegangsSleutel.regio || 'us-east-1' }, opties.nu, 's3', {
        methode: 'PUT',
        payloadHash: sha(buf),
        contentType: ct,
      }),
      body: buf,
    });
  } catch (e) {
    return { ok: false, fout: 'S3_ONBEREIKBAAR', detail: String((e as Error).message || '').slice(0, 120) };
  }
  if (r.status < 200 || r.status >= 300) return { ok: false, fout: httpFout('S3', r.status) };
  return {
    ok: true,
    waarde: {
      sleutel: schoonPad,
      bytes: buf.byteLength,
      etag: String(r.headers.get('etag') || '').replace(/"/g, ''),
    },
  };
}

/** SSRF- en traversal-veilig verwijderen van één S3-object via DELETE (SigV4). */
export async function s3VerwijderObject(
  haal: BinaireHaal | null,
  eindpunt: string,
  emmer: string,
  toegangsSleutel: S3Sleutel,
  objectSleutel: string,
  opties: { toestaanHttp?: boolean; nu?: Date } = {},
): Promise<Uitslag<{ sleutel: string }>> {
  const basis = alleenHttps(eindpunt, opties.toestaanHttp);
  if (!basis || !hostVeilig(basis, opties.toestaanHttp)) return { ok: false, fout: 'S3_ADRES_ONGELDIG' };
  if (!/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(emmer)) return { ok: false, fout: 'S3_EMMER_ONGELDIG' };
  if (!toegangsSleutel.toegangsId || !toegangsSleutel.geheim) return { ok: false, fout: 'S3_GEGEVENS_ONTBREKEN' };
  const schoonPad = veiligS3SleutelPad(objectSleutel);
  if (!schoonPad) return { ok: false, fout: 'S3_PAD_ONGELDIG' };

  const u = new URL(`/${emmer}/${schoonPad.split('/').map((s) => encodeURIComponent(s)).join('/')}`, basis);
  const fetchFn: BinaireHaal = haal ?? standaardS3Haal(1024 * 1024);

  let r: Response;
  try {
    r = await fetchFn(u.toString(), {
      method: 'DELETE',
      headers: s3Onderteken(u, { ...toegangsSleutel, regio: toegangsSleutel.regio || 'us-east-1' }, opties.nu, 's3', {
        methode: 'DELETE',
      }),
    });
  } catch (e) {
    return { ok: false, fout: 'S3_ONBEREIKBAAR', detail: String((e as Error).message || '').slice(0, 120) };
  }
  if (r.status < 200 || r.status >= 300) return { ok: false, fout: httpFout('S3', r.status) };
  return { ok: true, waarde: { sleutel: schoonPad } };
}
