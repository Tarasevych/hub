// LG ThinQ Connect (особистий PAT). Business API без партнерського шлюзу сюди не входить.
// Джерела шляхів і заголовків: офіційний SDK LG thinqconnect (Apache-2.0), thinq_api.py / const.py.
//   GET/POST https://api-<regio>.lgthinq.com/devices…
// Секрет власника (PAT) сюди передає huis-vnext уже розшифрованим і ніде не логується.
// Публічний x-api-key SDK — не PAT. Його можна замінити THINQ_CONNECT_API_SLEUTEL.
import { lookup as dnsLookup } from "node:dns/promises";
import { isIP } from "node:net";
import {
  THINQ_HOSTS, thinqBasis, thinqPayload, thinqRegio, thinqToestandenNa, thinqUitPak, thinqUitProfiel,
  type ThinqToestandRuwe,
} from "../shared/thinq-model";
import type { Mogelijkheid } from "../shared/huis-model";

export type ThinqFout =
  | "LAND_ONBEKEND" | "PAT_ONGELDIG" | "CLIENT_ONGELDIG" | "ADRES_GEWEIGERD"
  | "PAT_GEWEIGERD" | "GEEN_ANTWOORD" | "ANTWOORD_ONGELDIG" | "TE_GROOT" | "LIMIET"
  | "PARTNER_VEREIST" | "HTTP" | "NIET_SCHRIJFBAAR";

export type ThinqApparaat = {
  bronId: string;
  naam: string;
  soort: string;
  fabrikant: string;
  model: string;
  mogelijkheden: Mogelijkheid[];
  kritiek: boolean;
  online: boolean | null;
  laatstGezien: string | null;
  toestanden: ThinqToestandRuwe[];
};

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

const MAX = 1_000_000;
const PROFIEL_LIMIET = 15;
/** Публічний ключ з thinqconnect/const.py (LG, Apache-2.0). Не секрет власника. */
const PUBLIEKE_API_SLEUTEL = "v6GFvkweNo7DK7yD3ylIZ9w52aKBU0eJ7wLXkSR3";

function priveIp(ip: string): boolean {
  const laag = ip.toLowerCase();
  if (laag === "::1" || laag.startsWith("fe80:") || laag.startsWith("fc") || laag.startsWith("fd")) return true;
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip);
  if (!m) return false;
  const a = Number(m[1]);
  const b = Number(m[2]);
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
}

type AdresLookup = (host: string) => Promise<ReadonlyArray<{ address: string }>>;

async function standaardLookup(host: string): Promise<{ address: string }[]> {
  return dnsLookup(host, { all: true, verbatim: true });
}

export async function thinqUrl(raw: string, lookup: AdresLookup = standaardLookup): Promise<{ ok: true; url: URL } | { ok: false; fout: ThinqFout }> {
  let u: URL;
  try { u = new URL(raw); } catch { return { ok: false, fout: "ADRES_GEWEIGERD" }; }
  if (u.protocol !== "https:" || u.username || u.password || u.search || u.hash) return { ok: false, fout: "ADRES_GEWEIGERD" };
  const host = u.hostname.toLowerCase();
  if (!THINQ_HOSTS.has(host)) return { ok: false, fout: "ADRES_GEWEIGERD" };
  if (isIP(host)) return { ok: false, fout: "ADRES_GEWEIGERD" };
  try {
    const gevonden = await lookup(host);
    if (!gevonden.length || gevonden.some((a) => priveIp(a.address))) return { ok: false, fout: "ADRES_GEWEIGERD" };
  } catch { return { ok: false, fout: "GEEN_ANTWOORD" }; }
  return { ok: true, url: u };
}

function apiSleutel(): string {
  const env = (process.env.THINQ_CONNECT_API_SLEUTEL || "").trim();
  return env || PUBLIEKE_API_SLEUTEL;
}

function kop(pat: string, land: string, clientId: string, extra?: HeadersInit): Headers {
  const h = new Headers(extra);
  h.set("Authorization", `Bearer ${pat}`);
  h.set("x-api-key", apiSleutel());
  h.set("x-client-id", clientId);
  h.set("x-country", land.toUpperCase());
  h.set("x-message-id", crypto.randomUUID());
  h.set("x-service-phase", "OP");
  h.set("Accept", "application/json");
  return h;
}

export function thinqInvoerGeldig(invoer: { pat: string; land: string; clientId: string }): ThinqFout | null {
  const pat = invoer.pat.trim();
  const land = invoer.land.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(land) || !thinqBasis(land)) return "LAND_ONBEKEND";
  if (pat.length < 20 || pat.length > 4000 || /\s/.test(pat)) return "PAT_ONGELDIG";
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(invoer.clientId.trim())) return "CLIENT_ONGELDIG";
  return null;
}

export type ThinqDeps = { fetchImpl?: FetchLike; lookup?: AdresLookup };

async function roep(url: string, init: RequestInit, fetchImpl: FetchLike, lookup: AdresLookup): Promise<{ ok: true; data: unknown } | { ok: false; fout: ThinqFout; status?: number }> {
  const doel = await thinqUrl(url, lookup);
  if (!doel.ok) return doel;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetchImpl(doel.url.toString(), { ...init, redirect: "manual", signal: ctrl.signal });
    if (res.status >= 300 && res.status < 400) return { ok: false, fout: "ADRES_GEWEIGERD", status: res.status };
    const tekst = await res.text();
    if (tekst.length > MAX) return { ok: false, fout: "TE_GROOT" };
    if (res.status === 401 || res.status === 403) return { ok: false, fout: "PAT_GEWEIGERD", status: res.status };
    if (res.status === 429) return { ok: false, fout: "LIMIET", status: res.status };
    if (!res.ok) return { ok: false, fout: "HTTP", status: res.status };
    if (!tekst) return { ok: true, data: null };
    try { return { ok: true, data: JSON.parse(tekst) as unknown }; }
    catch { return { ok: false, fout: "ANTWOORD_ONGELDIG" }; }
  } catch {
    return { ok: false, fout: "GEEN_ANTWOORD" };
  } finally {
    clearTimeout(timer);
  }
}

function lijstUit(data: unknown): unknown[] {
  const body = thinqUitPak(data);
  if (Array.isArray(body)) return body;
  if (body && typeof body === "object") {
    const o = body as Record<string, unknown>;
    if (Array.isArray(o.devices)) return o.devices;
    if (Array.isArray(o.items)) return o.items;
  }
  return [];
}

function kaart(raw: unknown): { bronId: string; naam: string; soort: string; model: string; online: boolean | null } | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const info = (o.deviceInfo && typeof o.deviceInfo === "object" ? o.deviceInfo : {}) as Record<string, unknown>;
  const bronId = String(o.deviceId ?? o.id ?? "");
  if (!bronId) return null;
  const online = typeof o.online === "boolean" ? o.online : null;
  return {
    bronId,
    naam: String(info.alias ?? o.alias ?? info.deviceType ?? "LG").slice(0, 80),
    soort: String(info.deviceType ?? o.deviceType ?? "onbekend").slice(0, 80),
    model: String(info.modelName ?? "").slice(0, 80),
    online,
  };
}

export type ThinqDeps = { fetchImpl?: FetchLike; lookup?: AdresLookup };

export async function thinqProef(invoer: { pat: string; land: string; clientId: string }, deps: ThinqDeps = {}): Promise<{ ok: true; regio: string; basis: string; aantal: number } | { ok: false; fout: ThinqFout }> {
  const fout = thinqInvoerGeldig(invoer);
  if (fout) return { ok: false, fout };
  const basis = thinqBasis(invoer.land)!;
  const regio = thinqRegio(invoer.land)!;
  const fetchImpl = deps.fetchImpl ?? fetch;
  const lookup = deps.lookup ?? standaardLookup;
  const lijst = await roep(`${basis}/devices`, { headers: kop(invoer.pat, invoer.land, invoer.clientId) }, fetchImpl, lookup);
  if (!lijst.ok) return lijst;
  return { ok: true, regio, basis, aantal: lijstUit(lijst.data).length };
}

export async function thinqOntdekken(invoer: { pat: string; land: string; clientId: string }, deps: ThinqDeps = {}): Promise<{ ok: true; apparaten: ThinqApparaat[]; overgeslagen: number } | { ok: false; fout: ThinqFout }> {
  const fout = thinqInvoerGeldig(invoer);
  if (fout) return { ok: false, fout };
  const basis = thinqBasis(invoer.land)!;
  const fetchImpl = deps.fetchImpl ?? fetch;
  const lookup = deps.lookup ?? standaardLookup;
  const lijst = await roep(`${basis}/devices`, { headers: kop(invoer.pat, invoer.land, invoer.clientId) }, fetchImpl, lookup);
  if (!lijst.ok) return lijst;
  const kaarten = lijstUit(lijst.data).map(kaart).filter((x): x is NonNullable<typeof x> => Boolean(x)).slice(0, 40);
  const apparaten: ThinqApparaat[] = [];
  let overgeslagen = 0;
  for (const [i, k] of kaarten.entries()) {
    if (i >= PROFIEL_LIMIET) {
      apparaten.push({ ...k, fabrikant: "LG", mogelijkheden: [], kritiek: false, laatstGezien: null, toestanden: [] });
      overgeslagen++;
      continue;
    }
    const pad = `${basis}/devices/${encodeURIComponent(k.bronId)}`;
    const [profiel, staat] = await Promise.all([
      roep(`${pad}/profile`, { headers: kop(invoer.pat, invoer.land, invoer.clientId) }, fetchImpl, lookup),
      roep(`${pad}/state`, { headers: kop(invoer.pat, invoer.land, invoer.clientId) }, fetchImpl, lookup),
    ]);
    if (!profiel.ok && !staat.ok) {
      apparaten.push({ ...k, fabrikant: "LG", mogelijkheden: [], kritiek: false, laatstGezien: null, toestanden: [], online: k.online });
      continue;
    }
    const vertaald = thinqUitProfiel(profiel.ok ? profiel.data : null, staat.ok ? staat.data : null);
    apparaten.push({
      ...k,
      fabrikant: "LG",
      mogelijkheden: vertaald.mogelijkheden,
      kritiek: vertaald.mogelijkheden.some((m) => m.kritiek),
      laatstGezien: null,
      toestanden: vertaald.toestanden,
      online: k.online,
    });
  }
  return { ok: true, apparaten, overgeslagen };
}

export async function thinqLezen(invoer: { pat: string; land: string; clientId: string; deviceId: string; mogelijkheden: ReadonlyArray<Pick<Mogelijkheid, "soort" | "klasse" | "eenheid">> }, deps: ThinqDeps = {}): Promise<{ toestanden: ThinqToestandRuwe[]; online: boolean | null; laatstGezien: string | null } | "fout" | null> {
  const fout = thinqInvoerGeldig(invoer);
  if (fout || !invoer.deviceId.trim()) return "fout";
  const basis = thinqBasis(invoer.land)!;
  const r = await roep(`${basis}/devices/${encodeURIComponent(invoer.deviceId)}/state`, { headers: kop(invoer.pat, invoer.land, invoer.clientId) }, deps.fetchImpl ?? fetch, deps.lookup ?? standaardLookup);
  if (!r.ok) return r.status === 404 ? null : "fout";
  return { toestanden: thinqToestandenNa(r.data, invoer.mogelijkheden), online: null, laatstGezien: null };
}

export async function thinqBedienen(invoer: { pat: string; land: string; clientId: string; deviceId: string; klasse: string | undefined; soort: Mogelijkheid["soort"]; waarde: Record<string, unknown> }, deps: ThinqDeps = {}): Promise<{ ok: true } | { ok: false; fout: ThinqFout }> {
  const fout = thinqInvoerGeldig(invoer);
  if (fout) return { ok: false, fout };
  const payload = thinqPayload(invoer.klasse, invoer.soort, invoer.waarde);
  if (!payload || !invoer.deviceId.trim()) return { ok: false, fout: "NIET_SCHRIJFBAAR" };
  const basis = thinqBasis(invoer.land)!;
  const r = await roep(`${basis}/devices/${encodeURIComponent(invoer.deviceId)}/control`, {
    method: "POST",
    headers: kop(invoer.pat, invoer.land, invoer.clientId, { "x-conditional-control": "true", "Content-Type": "application/json" }),
    body: JSON.stringify(payload),
  }, deps.fetchImpl ?? fetch, deps.lookup ?? standaardLookup);
  return r.ok ? { ok: true } : r;
}

/** Business API: немає публічного шлюзу. Навмисно без довільної URL — інакше це був би відкритий проксі. */
export function thinqBusiness(): { ok: false; fout: "PARTNER_VEREIST" } {
  return { ok: false, fout: "PARTNER_VEREIST" };
}
