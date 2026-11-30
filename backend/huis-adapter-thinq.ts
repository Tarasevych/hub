// Вихідний клієнт LG ThinQ (особистий PAT) і ThinQ Business (шлюз партнера).
// Ще НЕ підключений до маршрутів Huis. Наступний крок — майстер у Integraties.tsx і шифрування PAT як у Home Assistant.
// Не логує секретів. Не вигадує станів. Приватні адреси відхиляє.
import { lookup as dnsLookup } from "node:dns/promises";
import { isIP } from "node:net";
import { THINQ_HOSTS, THINQ_PUBLIEKE_API_SLEUTEL, thinqBasis, thinqRegio, thinqSoort } from "../shared/thinq-model";

export type ThinqFout = "INVUL" | "ADRES" | "TOKEN" | "GEEN_ANTWOORD" | "ANTWOORD" | "GROOT" | "HTTP";
export type ThinqApparaat = {
  bronId: string;
  alias: string;
  soort: string;
  model: string;
  kamer: readonly [string, string];
  online: boolean | null;
  bladeren: { sleutel: string; waarde: string }[];
};

const MAX = 1_000_000;

function priveIp(ip: string): boolean {
  if (ip === "::1" || ip.startsWith("fe80:") || ip.startsWith("fc") || ip.startsWith("fd")) return true;
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip);
  if (!m) return false;
  const a = Number(m[1]);
  const b = Number(m[2]);
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
}

export async function thinqUrl(raw: string, alleenThinqHost: boolean): Promise<{ ok: true; url: URL } | { ok: false; fout: ThinqFout }> {
  let u: URL;
  try { u = new URL(raw.trim()); } catch { return { ok: false, fout: "ADRES" }; }
  if (u.protocol !== "https:" || u.username || u.password) return { ok: false, fout: "ADRES" };
  const host = u.hostname.toLowerCase();
  if (!host || host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) return { ok: false, fout: "ADRES" };
  if (alleenThinqHost && !THINQ_HOSTS.has(host)) return { ok: false, fout: "ADRES" };
  if (isIP(host)) {
    if (priveIp(host)) return { ok: false, fout: "ADRES" };
  } else {
    try {
      const gevonden = await dnsLookup(host, { all: true, verbatim: true });
      if (!gevonden.length || gevonden.some((a) => priveIp(a.address))) return { ok: false, fout: "ADRES" };
    } catch { return { ok: false, fout: "GEEN_ANTWOORD" }; }
  }
  return { ok: true, url: u };
}

async function roep(url: string, init: RequestInit, alleenThinqHost: boolean): Promise<{ ok: true; data: unknown } | { ok: false; fout: ThinqFout; status?: number }> {
  const doel = await thinqUrl(url, alleenThinqHost);
  if (!doel.ok) return doel;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(doel.url, { ...init, redirect: "manual", signal: ctrl.signal });
    if (res.status >= 300 && res.status < 400) return { ok: false, fout: "ADRES", status: res.status };
    const tekst = await res.text();
    if (tekst.length > MAX) return { ok: false, fout: "GROOT" };
    if (res.status === 401 || res.status === 403) return { ok: false, fout: "TOKEN", status: res.status };
    if (!res.ok) return { ok: false, fout: "HTTP", status: res.status };
    if (!tekst) return { ok: true, data: null };
    try { return { ok: true, data: JSON.parse(tekst) as unknown }; } catch { return { ok: false, fout: "ANTWOORD" }; }
  } catch {
    return { ok: false, fout: "GEEN_ANTWOORD" };
  } finally {
    clearTimeout(timer);
  }
}

function kop(pat: string, land: string, clientId: string, apiSleutel?: string): HeadersInit {
  return {
    Authorization: `Bearer ${pat}`,
    "x-api-key": apiSleutel || THINQ_PUBLIEKE_API_SLEUTEL,
    "x-client-id": clientId,
    "x-country": land.toUpperCase(),
    "x-message-id": crypto.randomUUID(),
    "x-service-phase": "OP",
    Accept: "application/json",
    "Content-Type": "application/json",
  };
}

function uitPak(data: unknown): unknown {
  if (data && typeof data === "object" && "response" in data) return (data as { response: unknown }).response;
  return data;
}

function bladeren(data: unknown, prefix = "", uit: ThinqApparaat["bladeren"] = [], diepte = 0): ThinqApparaat["bladeren"] {
  if (uit.length >= 8 || diepte > 3 || data == null) return uit;
  if (typeof data === "string" || typeof data === "number" || typeof data === "boolean") {
    uit.push({ sleutel: prefix || "value", waarde: String(data) });
    return uit;
  }
  if (Array.isArray(data)) {
    if (data.length) bladeren(data[0], prefix, uit, diepte + 1);
    return uit;
  }
  if (typeof data === "object") {
    for (const [k, v] of Object.entries(data as Record<string, unknown>)) {
      if (uit.length >= 8) break;
      bladeren(v, prefix ? `${prefix}.${k}` : k, uit, diepte + 1);
    }
  }
  return uit;
}

function kaart(raw: unknown): Omit<ThinqApparaat, "online" | "bladeren"> | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const info = (o.deviceInfo && typeof o.deviceInfo === "object" ? o.deviceInfo : {}) as Record<string, unknown>;
  const bronId = String(o.deviceId ?? o.id ?? "");
  if (!bronId) return null;
  const soort = String(info.deviceType ?? o.deviceType ?? "DEVICE_UNKNOWN");
  const s = thinqSoort(soort);
  return {
    bronId,
    alias: String(info.alias ?? o.alias ?? s.naam[0]).slice(0, 80),
    soort,
    model: String(info.modelName ?? "").slice(0, 80),
    kamer: s.kamer,
  };
}

export async function thinqOntdekken(invoer: { pat: string; land: string; clientId: string; apiSleutel?: string }): Promise<{ ok: true; regio: string; basis: string; apparaten: ThinqApparaat[] } | { ok: false; fout: ThinqFout }> {
  const pat = invoer.pat.trim();
  const land = (invoer.land || "BE").trim().toUpperCase();
  if (pat.length < 16 || !/^[A-Z]{2}$/.test(land) || invoer.clientId.trim().length < 8) return { ok: false, fout: "INVUL" };
  const basis = thinqBasis(land);
  const lijst = await roep(`${basis}/devices`, { headers: kop(pat, land, invoer.clientId, invoer.apiSleutel) }, true);
  if (!lijst.ok) return lijst;
  const arr = uitPak(lijst.data);
  const ruw = Array.isArray(arr) ? arr : [];
  const basisKaarten = ruw.map(kaart).filter((x): x is NonNullable<typeof x> => Boolean(x)).slice(0, 40);
  const apparaten: ThinqApparaat[] = [];
  for (const k of basisKaarten.slice(0, 12)) {
    const st = await roep(`${basis}/devices/${encodeURIComponent(k.bronId)}/state`, { headers: kop(pat, land, invoer.clientId, invoer.apiSleutel) }, true);
    apparaten.push({ ...k, online: st.ok ? true : null, bladeren: st.ok ? bladeren(uitPak(st.data)) : [] });
  }
  for (const k of basisKaarten.slice(12)) apparaten.push({ ...k, online: null, bladeren: [] });
  return { ok: true, regio: thinqRegio(land), basis, apparaten };
}

export async function thinqBedienen(invoer: { pat: string; land: string; clientId: string; deviceId: string; payload: unknown; apiSleutel?: string }): Promise<{ ok: true } | { ok: false; fout: ThinqFout }> {
  const land = (invoer.land || "BE").trim().toUpperCase();
  if (invoer.pat.trim().length < 16 || !invoer.deviceId.trim()) return { ok: false, fout: "INVUL" };
  const basis = thinqBasis(land);
  const r = await roep(`${basis}/devices/${encodeURIComponent(invoer.deviceId)}/control`, {
    method: "POST",
    headers: kop(invoer.pat, land, invoer.clientId, invoer.apiSleutel),
    body: JSON.stringify(invoer.payload ?? {}),
  }, true);
  return r.ok ? { ok: true } : r;
}

export async function thinqBusinessOntdekken(invoer: { gateway: string; clientId: string; geheim: string }): Promise<{ ok: true; apparaten: ThinqApparaat[] } | { ok: false; fout: ThinqFout }> {
  const gateway = invoer.gateway.trim().replace(/\/+$/, "");
  if (!gateway || invoer.clientId.trim().length < 4 || invoer.geheim.trim().length < 8) return { ok: false, fout: "INVUL" };
  const r = await roep(`${gateway}/devices`, {
    headers: { Authorization: `Bearer ${invoer.geheim.trim()}`, "x-client-id": invoer.clientId.trim(), Accept: "application/json" },
  }, false);
  if (!r.ok) return r;
  const arr = uitPak(r.data);
  const apparaten = (Array.isArray(arr) ? arr : []).map(kaart).filter((x): x is NonNullable<typeof x> => Boolean(x)).slice(0, 40)
    .map((k) => ({ ...k, online: null, bladeren: [] as ThinqApparaat["bladeren"] }));
  return { ok: true, apparaten };
}
