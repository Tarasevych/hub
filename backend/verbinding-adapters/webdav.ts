// WebDAV / Nextcloud (RFC 4918): verbindingscontrole, begrensde mapboom, lezen en schrijven.
// Nextcloud: adres https://<host>/remote.php/dav/files/<gebruiker>/ met een app-wachtwoord (Login Flow v2 levert er een).
import { isIP } from 'node:net';
import { alleenHttps, httpFout, type Haal, type Uitslag } from './gemeen';
import { ipv6Groepen } from '../../shared/extern-bureaublad';
import { pinnedFetch, privateAddress } from '../veilig-ophalen';
import { xmlBlokken, xmlInhoud } from '../../shared/xml-blokken';

export type WebdavItem = { pad: string; map: boolean; grootte: number; gewijzigd: string };
export type BinaireHaal = (
  url: string,
  init: { method?: string; headers?: Record<string, string>; body?: string | Uint8Array },
) => Promise<Response>;

export const WEBDAV_GRENZEN = Object.freeze({
  maxDiepte: 2,
  maxItems: 500,
  maxBestandBytes: 32 * 1024 * 1024,
  maxUploadBytes: 32 * 1024 * 1024,
  timeoutMs: 20_000,
});

const PROPFIND = '<?xml version="1.0" encoding="utf-8"?><d:propfind xmlns:d="DAV:"><d:prop><d:resourcetype/><d:getcontentlength/><d:getlastmodified/></d:prop></d:propfind>';

const standaardWebdavHaal = (maxBytes: number): BinaireHaal =>
  (url, init) => pinnedFetch(
    url,
    {
      method: init.method,
      headers: init.headers,
      body: init.body as unknown as string | undefined,
    },
    WEBDAV_GRENZEN.timeoutMs,
    maxBytes,
    'WEBDAV_BESTAND_TE_GROOT',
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

/** Valideert en koppelt een relatief subpad veilig aan de WebDAV-basis-URL (geen traversal of origin-ontsnapping). */
export function webdavVeiligSubpad(basis: URL, subpad = ''): URL | null {
  const ruw = String(subpad || '').trim();
  if (!ruw || ruw === '/') return new URL(basis.toString());
  if (ruw.includes('\0') || ruw.includes('\\')) return null;
  const segments = ruw.split('/').filter((s) => s.length > 0);
  for (const seg of segments) {
    let dec = seg;
    try { dec = decodeURIComponent(seg); } catch { return null; }
    if (!dec || dec === '.' || dec === '..' || dec.includes('/') || dec.includes('\\') || dec.includes('\0')) return null;
  }
  const basisPad = basis.pathname.endsWith('/') ? basis.pathname : `${basis.pathname}/`;
  const doel = new URL(basis.toString());
  doel.pathname = `${basisPad}${segments.map((s) => encodeURIComponent(decodeURIComponent(s))).join('/')}`;
  if (doel.origin !== basis.origin || !doel.pathname.startsWith(basisPad)) return null;
  return doel;
}

/** Minimale, defensieve ontleding van een 207 Multi-Status (namespace-prefix vrij). */
export function ontleedMultistatus(xml: string): WebdavItem[] {
  if (/<!(?:DOCTYPE|ENTITY)\b/i.test(xml)) return [];
  const uit: WebdavItem[] = [];
  // SEC-002 (integraties-11): lineair (shared/xml-blokken.ts). De vroegere uitdrukkingen met `[\s\S]*?` waren kwadratisch op een
  // antwoord zonder afsluitende tags: een WebDAV-server van een derde zette er de hele site ongeveer een minuut mee stil.
  const blokken = xmlBlokken(xml, 'response', 2000);
  for (const b of blokken) {
    const href = xmlInhoud(b, 'href').trim();
    if (!href) continue;
    let pad = href; try { pad = decodeURIComponent(href); } catch { /* laat staan */ }
    uit.push({
      pad,
      map: /<(?:[a-z0-9]+:)?collection\s*\/?>/i.test(b),
      grootte: Number(/<(?:[a-z0-9]+:)?getcontentlength>(\d+)</i.exec(b)?.[1] || 0),
      gewijzigd: /<(?:[a-z0-9]+:)?getlastmodified>([^<]*)</i.exec(b)?.[1] || '',
    });
  }
  return uit;
}

function veiligWebdavServerPad(pad: string): boolean {
  const ruw = String(pad || '').trim();
  if (!ruw || ruw.includes('\0') || ruw.includes('\\')) return false;
  let dec = ruw;
  try {
    dec = decodeURIComponent(ruw);
  } catch {
    return false;
  }
  if (dec.includes('\0') || dec.includes('\\')) return false;
  const segs = dec.split('/').filter((s) => s.length > 0);
  return !segs.some((s) => s === '.' || s === '..');
}

export async function webdavLijst(haal: Haal, adres: string, gebruiker: string, wachtwoord: string, opties: { toestaanHttp?: boolean } = {}): Promise<Uitslag<{ items: WebdavItem[] }>> {
  const u = alleenHttps(adres, opties.toestaanHttp);
  if (!u || !hostVeilig(u, opties.toestaanHttp)) return { ok: false, fout: 'WEBDAV_ADRES_ONGELDIG' };
  if (!gebruiker || !wachtwoord) return { ok: false, fout: 'WEBDAV_GEGEVENS_ONTBREKEN' };
  let r: Response;
  try {
    r = await haal(u.toString(), { method: 'PROPFIND', headers: { Depth: '1', 'Content-Type': 'application/xml; charset=utf-8', Authorization: `Basic ${Buffer.from(`${gebruiker}:${wachtwoord}`).toString('base64')}` }, body: PROPFIND });
  } catch (e) { return { ok: false, fout: 'WEBDAV_ONBEREIKBAAR', detail: String((e as Error).message || '').slice(0, 120) }; }
  if (r.status !== 207) return { ok: false, fout: httpFout('WEBDAV', r.status) };
  const xml = await r.text();
  if (/<!(?:DOCTYPE|ENTITY)\b/i.test(xml)) return { ok: false, fout: 'WEBDAV_ANTWOORD_ONGELDIG' };
  const items = ontleedMultistatus(xml);
  if (!items.length) return { ok: false, fout: 'WEBDAV_ANTWOORD_ONGELDIG' };
  // Het eerste item is de map zelf; de rest is de inhoud (zonder traversal-paden).
  return { ok: true, waarde: { items: items.slice(1).filter((it) => veiligWebdavServerPad(it.pad)) } };
}

function normaalPad(href: string, basisPathname: string): string | null {
  let pad = href.trim();
  if (!pad) return null;
  if (/^https?:\/\//i.test(pad)) {
    try {
      const u = new URL(pad);
      pad = u.pathname;
    } catch { return null; }
  }
  const normBasis = basisPathname.endsWith('/') ? basisPathname : `${basisPathname}/`;
  if (!pad.startsWith('/')) pad = `${normBasis}${pad}`;
  if (!pad.startsWith(normBasis)) {
    const zonderSlash = normBasis.slice(0, -1);
    if (pad !== zonderSlash) return null;
  }
  const rel = pad.slice(normBasis.length).replace(/^\/+|\/+$/g, '');
  if (rel.split('/').some((s) => s === '..' || s === '\\')) return null;
  return rel;
}

/** Begrensde WebDAV-boom (PROPFIND Depth: 1, optioneel tot diepte 2 via losse map-opvragingen). */
export async function webdavBoomLijst(
  haal: BinaireHaal | Haal | null,
  adres: string,
  gebruiker: string,
  wachtwoord: string,
  opties: { subpad?: string; diepte?: 1 | 2; maxItems?: number; toestaanHttp?: boolean } = {},
): Promise<Uitslag<{ basis: string; items: WebdavItem[]; afgekapt: boolean }>> {
  const basis = alleenHttps(adres, opties.toestaanHttp);
  if (!basis || !hostVeilig(basis, opties.toestaanHttp)) return { ok: false, fout: 'WEBDAV_ADRES_ONGELDIG' };
  if (!gebruiker || !wachtwoord) return { ok: false, fout: 'WEBDAV_GEGEVENS_ONTBREKEN' };
  const doelUrl = webdavVeiligSubpad(basis, opties.subpad || '');
  if (!doelUrl) return { ok: false, fout: 'WEBDAV_PAD_ONGELDIG' };
  if (!doelUrl.pathname.endsWith('/')) doelUrl.pathname += '/';

  const fetchFn: BinaireHaal = (haal as BinaireHaal | null) ?? standaardWebdavHaal(4 * 1024 * 1024);
  const maxItems = Math.max(1, Math.min(opties.maxItems ?? 250, WEBDAV_GRENZEN.maxItems));
  const maxDiepte = opties.diepte === 2 ? 2 : 1;
  const authHeader = `Basic ${Buffer.from(`${gebruiker}:${wachtwoord}`).toString('base64')}`;

  const uit: WebdavItem[] = [];
  const wachtrij: Array<{ url: URL; diepte: number }> = [{ url: doelUrl, diepte: 1 }];
  const bezocht = new Set<string>();
  let afgekapt = false;

  while (wachtrij.length > 0 && uit.length < maxItems) {
    const huidige = wachtrij.shift()!;
    const sleutel = huidige.url.pathname;
    if (bezocht.has(sleutel)) continue;
    bezocht.add(sleutel);

    let r: Response;
    try {
      r = await fetchFn(huidige.url.toString(), {
        method: 'PROPFIND',
        headers: {
          Depth: '1',
          'Content-Type': 'application/xml; charset=utf-8',
          Authorization: authHeader,
        },
        body: PROPFIND,
      });
    } catch (e) {
      return { ok: false, fout: 'WEBDAV_ONBEREIKBAAR', detail: String((e as Error).message || '').slice(0, 120) };
    }
    if (r.status !== 207) return { ok: false, fout: httpFout('WEBDAV', r.status) };
    const xml = await r.text();
    if (/<!(?:DOCTYPE|ENTITY)\b/i.test(xml)) return { ok: false, fout: 'WEBDAV_ANTWOORD_ONGELDIG' };
    const ruw = ontleedMultistatus(xml);
    if (!ruw.length && uit.length === 0) return { ok: false, fout: 'WEBDAV_ANTWOORD_ONGELDIG' };

    for (const item of ruw.slice(1)) {
      const rel = normaalPad(item.pad, basis.pathname);
      if (!rel) continue;
      if (uit.length >= maxItems) {
        afgekapt = true;
        break;
      }
      uit.push({
        pad: item.map && !rel.endsWith('/') ? `${rel}/` : rel,
        map: item.map,
        grootte: Number.isFinite(item.grootte) && item.grootte >= 0 ? item.grootte : 0,
        gewijzigd: item.gewijzigd,
      });
      if (item.map && huidige.diepte < maxDiepte && uit.length + wachtrij.length < maxItems) {
        const subUrl = webdavVeiligSubpad(basis, rel);
        if (subUrl) {
          if (!subUrl.pathname.endsWith('/')) subUrl.pathname += '/';
          wachtrij.push({ url: subUrl, diepte: huidige.diepte + 1 });
        }
      }
    }
  }
  if (wachtrij.length > 0 && uit.length >= maxItems) afgekapt = true;

  return {
    ok: true,
    waarde: {
      basis: opties.subpad ? opties.subpad.replace(/^\/+|\/+$/g, '') : '',
      items: uit,
      afgekapt,
    },
  };
}

/** Begrensd lezen van één bestand via WebDAV GET. */
export async function webdavLeesBestand(
  haal: BinaireHaal | Haal | null,
  adres: string,
  gebruiker: string,
  wachtwoord: string,
  bestandPad: string,
  opties: { maxBytes?: number; toestaanHttp?: boolean } = {},
): Promise<Uitslag<{ buffer: Buffer; contentType: string; bytes: number }>> {
  const basis = alleenHttps(adres, opties.toestaanHttp);
  if (!basis || !hostVeilig(basis, opties.toestaanHttp)) return { ok: false, fout: 'WEBDAV_ADRES_ONGELDIG' };
  if (!gebruiker || !wachtwoord) return { ok: false, fout: 'WEBDAV_GEGEVENS_ONTBREKEN' };
  const schoon = String(bestandPad || '').trim();
  if (!schoon || schoon.endsWith('/')) return { ok: false, fout: 'WEBDAV_PAD_ONGELDIG' };
  const doel = webdavVeiligSubpad(basis, schoon);
  if (!doel) return { ok: false, fout: 'WEBDAV_PAD_ONGELDIG' };

  const maxBytes = Math.max(1, Math.min(opties.maxBytes ?? WEBDAV_GRENZEN.maxBestandBytes, WEBDAV_GRENZEN.maxBestandBytes));
  const fetchFn: BinaireHaal = (haal as BinaireHaal | null) ?? standaardWebdavHaal(maxBytes);

  let r: Response;
  try {
    r = await fetchFn(doel.toString(), {
      method: 'GET',
      headers: {
        Authorization: `Basic ${Buffer.from(`${gebruiker}:${wachtwoord}`).toString('base64')}`,
      },
    });
  } catch (e) {
    const msg = String((e as Error).message || '');
    if (msg === 'WEBDAV_BESTAND_TE_GROOT') return { ok: false, fout: 'WEBDAV_BESTAND_TE_GROOT' };
    return { ok: false, fout: 'WEBDAV_ONBEREIKBAAR', detail: msg.slice(0, 120) };
  }
  if (r.status < 200 || r.status >= 300) return { ok: false, fout: httpFout('WEBDAV', r.status) };
  const aangegeven = Number(r.headers.get('content-length') || 0);
  if (Number.isFinite(aangegeven) && aangegeven > maxBytes) {
    return { ok: false, fout: 'WEBDAV_BESTAND_TE_GROOT' };
  }
  const ab = await r.arrayBuffer();
  if (ab.byteLength > maxBytes) return { ok: false, fout: 'WEBDAV_BESTAND_TE_GROOT' };
  const buffer = Buffer.from(ab);
  return {
    ok: true,
    waarde: {
      buffer,
      contentType: (r.headers.get('content-type') || 'application/octet-stream').split(';')[0].trim() || 'application/octet-stream',
      bytes: buffer.byteLength,
    },
  };
}

/** Begrensd wegschrijven van één bestand via WebDAV PUT. */
export async function webdavSchrijfBestand(
  haal: BinaireHaal | null,
  adres: string,
  gebruiker: string,
  wachtwoord: string,
  bestandPad: string,
  inhoud: Uint8Array | Buffer,
  opties: { contentType?: string; maxBytes?: number; toestaanHttp?: boolean } = {},
): Promise<Uitslag<{ pad: string; bytes: number; etag: string }>> {
  const basis = alleenHttps(adres, opties.toestaanHttp);
  if (!basis || !hostVeilig(basis, opties.toestaanHttp)) return { ok: false, fout: 'WEBDAV_ADRES_ONGELDIG' };
  if (!gebruiker || !wachtwoord) return { ok: false, fout: 'WEBDAV_GEGEVENS_ONTBREKEN' };
  const schoon = String(bestandPad || '').trim();
  if (!schoon || schoon.endsWith('/')) return { ok: false, fout: 'WEBDAV_PAD_ONGELDIG' };
  const doel = webdavVeiligSubpad(basis, schoon);
  if (!doel) return { ok: false, fout: 'WEBDAV_PAD_ONGELDIG' };

  const maxBytes = Math.max(1, Math.min(opties.maxBytes ?? WEBDAV_GRENZEN.maxUploadBytes, WEBDAV_GRENZEN.maxUploadBytes));
  if (inhoud.byteLength > maxBytes) return { ok: false, fout: 'WEBDAV_BESTAND_TE_GROOT' };

  const ct = String(opties.contentType || 'application/octet-stream').replace(/[\r\n]/g, '').trim() || 'application/octet-stream';
  const fetchFn: BinaireHaal = haal ?? standaardWebdavHaal(1024 * 1024);

  let r: Response;
  try {
    r = await fetchFn(doel.toString(), {
      method: 'PUT',
      headers: {
        Authorization: `Basic ${Buffer.from(`${gebruiker}:${wachtwoord}`).toString('base64')}`,
        'Content-Type': ct,
      },
      body: Buffer.isBuffer(inhoud) ? inhoud : Buffer.from(inhoud),
    });
  } catch (e) {
    return { ok: false, fout: 'WEBDAV_ONBEREIKBAAR', detail: String((e as Error).message || '').slice(0, 120) };
  }
  if (r.status < 200 || r.status >= 300) return { ok: false, fout: httpFout('WEBDAV', r.status) };

  return {
    ok: true,
    waarde: {
      pad: schoon.replace(/^\/+/, ''),
      bytes: inhoud.byteLength,
      etag: String(r.headers.get('etag') || '').replace(/"/g, ''),
    },
  };
}

/** SSRF- en traversal-veilig verwijderen van één bestand via WebDAV DELETE. */
export async function webdavVerwijderBestand(
  haal: BinaireHaal | null,
  adres: string,
  gebruiker: string,
  wachtwoord: string,
  bestandPad: string,
  opties: { toestaanHttp?: boolean } = {},
): Promise<Uitslag<{ pad: string }>> {
  const basis = alleenHttps(adres, opties.toestaanHttp);
  if (!basis || !hostVeilig(basis, opties.toestaanHttp)) return { ok: false, fout: 'WEBDAV_ADRES_ONGELDIG' };
  if (!gebruiker || !wachtwoord) return { ok: false, fout: 'WEBDAV_GEGEVENS_ONTBREKEN' };
  const schoon = String(bestandPad || '').trim();
  if (!schoon || schoon.endsWith('/')) return { ok: false, fout: 'WEBDAV_PAD_ONGELDIG' };
  const doel = webdavVeiligSubpad(basis, schoon);
  if (!doel) return { ok: false, fout: 'WEBDAV_PAD_ONGELDIG' };

  const fetchFn: BinaireHaal = haal ?? standaardWebdavHaal(1024 * 1024);
  let r: Response;
  try {
    r = await fetchFn(doel.toString(), {
      method: 'DELETE',
      headers: {
        Authorization: `Basic ${Buffer.from(`${gebruiker}:${wachtwoord}`).toString('base64')}`,
      },
    });
  } catch (e) {
    return { ok: false, fout: 'WEBDAV_ONBEREIKBAAR', detail: String((e as Error).message || '').slice(0, 120) };
  }
  if (r.status < 200 || r.status >= 300) return { ok: false, fout: httpFout('WEBDAV', r.status) };
  return { ok: true, waarde: { pad: schoon.replace(/^\/+/, '') } };
}
