// ThinQ Connect (особистий) — регіони й розбір профілю.
// Джерело регіонів: офіційний SDK LG (Apache-2.0), thinqconnect/country.py,
// https://github.com/thinq-connect/pythinqconnect — Country → KIC/AIC/EIC.
// Невідома країна НЕ стає eic. Можливості беруться лише з mode r/w у профілі цього пристрою, не з назви бренду.
import type { Mogelijkheid, MogelijkheidSoort } from "./huis-model";

export type ThinqRegio = "kic" | "aic" | "eic";

const KIC = new Set<string>([
  "AU", "BD", "CN", "HK", "ID", "IN", "JP", "KH", "KR", "LA", "LK", "MM",
  "MY", "NP", "NZ", "PH", "SG", "TH", "TW", "VN",
]);
const AIC = new Set<string>([
  "AG", "AR", "AW", "BB", "BO", "BR", "BS", "BZ", "CA", "CL", "CO", "CR",
  "CU", "DM", "DO", "EC", "GD", "GT", "GY", "HN", "HT", "JM", "KN", "LC",
  "MX", "NI", "PA", "PE", "PR", "PY", "SR", "SV", "TT", "US", "UY", "VC",
  "VE",
]);
const EIC = new Set<string>([
  "AE", "AF", "AL", "AM", "AO", "AT", "AZ", "BA", "BE", "BF", "BG", "BH",
  "BJ", "BY", "CD", "CF", "CG", "CH", "CI", "CM", "CV", "CY", "CZ", "DE",
  "DJ", "DK", "DZ", "EE", "EG", "ES", "ET", "FI", "FR", "GA", "GB", "GE",
  "GH", "GM", "GN", "GQ", "GR", "HR", "HU", "IE", "IL", "IQ", "IR", "IS",
  "IT", "JO", "KE", "KG", "KW", "KZ", "LB", "LR", "LT", "LU", "LV", "LY",
  "MA", "MD", "ME", "MK", "ML", "MR", "MT", "MU", "MW", "NE", "NG", "NL",
  "NO", "OM", "PK", "PL", "PS", "PT", "QA", "RO", "RS", "RU", "RW", "SA",
  "SD", "SE", "SI", "SK", "SL", "SN", "SO", "ST", "SY", "TD", "TG", "TN",
  "TR", "TZ", "UA", "UG", "UZ", "XK", "YE", "ZA", "ZM",
]);

/** null = країна відсутня в таблиці SDK. Не вгадувати регіон. */
export function thinqRegio(land: string): ThinqRegio | null {
  const c = land.trim().toUpperCase();
  if (KIC.has(c)) return "kic";
  if (AIC.has(c)) return "aic";
  if (EIC.has(c)) return "eic";
  return null;
}

export function thinqBasis(land: string): string | null {
  const r = thinqRegio(land);
  return r ? `https://api-${r}.lgthinq.com` : null;
}

export const THINQ_HOSTS = new Set(["api-kic.lgthinq.com", "api-aic.lgthinq.com", "api-eic.lgthinq.com"]);

export type WidgetSoort = "schakelaar" | "schuif" | "meting" | "tekst";

/** Віджет залежить від можливості, не від назви пристрою. */
export function widgetVan(soort: MogelijkheidSoort): WidgetSoort {
  if (soort === "aan_uit" || soort === "vergrendeld" || soort === "alarm") return "schakelaar";
  if (soort === "helderheid" || soort === "positie" || soort === "doeltemperatuur" || soort === "kleurtemperatuur" || soort === "open_dicht") return "schuif";
  if (soort === "temperatuur" || soort === "vochtigheid" || soort === "vermogen" || soort === "energie" || soort === "batterij" || soort === "meting" || soort === "contact") return "meting";
  return "tekst";
}

export function thinqUitPak(data: unknown): unknown {
  if (data && typeof data === "object" && "response" in data) return (data as { response: unknown }).response;
  return data;
}

type Spec = { mode?: unknown; type?: unknown; unit?: unknown; value?: unknown };

function isSpec(v: unknown): v is Spec {
  if (!v || typeof v !== "object" || Array.isArray(v)) return false;
  return Array.isArray((v as Spec).mode);
}

function modes(spec: Spec): string[] {
  return Array.isArray(spec.mode) ? spec.mode.map((x) => String(x)) : [];
}

function waardeZak(spec: Spec, kant: "r" | "w"): unknown {
  const v = spec.value;
  if (v && typeof v === "object" && !Array.isArray(v) && kant in (v as object)) return (v as Record<string, unknown>)[kant];
  return kant === "r" ? v : undefined;
}

export type ThinqMogelijkheid = Mogelijkheid & { klasse: string };

export type ThinqToestandRuwe = { kenmerk: string; waarde: unknown; eenheid: string; waargenomenOp: null; kwaliteit: "gemeten" | "onbekend" };

function kritiekVan(resource: string, key: string): MogelijkheidSoort | null {
  const s = `${resource}.${key}`.toLowerCase();
  if (/smoke|rook|alarmrook/.test(s)) return "rook";
  if (/(^|[._])(co|gas)([._]|$)|koolmonoxide/.test(s)) return "gas";
  if (/alarm|guard|security/.test(s) && !/target/.test(s)) return "alarm";
  if (/lock|latch|vergrendel/.test(s)) return "vergrendeld";
  return null;
}

function bereik(raw: unknown): [number, number] | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const o = raw as { min?: unknown; max?: unknown };
  const min = Number(o.min), max = Number(o.max);
  if (!Number.isFinite(min) || !Number.isFinite(max) || min >= max) return null;
  return [min, max];
}

function enumLijst(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((x) => typeof x === "string") as string[];
}

/** Можливості й виміри лише з профілю. Невідомий writable лишається читанням, без кнопки. */
export function thinqUitProfiel(profiel: unknown, staat: unknown): { mogelijkheden: ThinqMogelijkheid[]; toestanden: ThinqToestandRuwe[] } {
  const wortel = thinqUitPak(profiel);
  const property = wortel && typeof wortel === "object" && "property" in (wortel as object)
    ? (wortel as { property: unknown }).property
    : wortel;
  const mogelijkheden: ThinqMogelijkheid[] = [];
  const toestanden: ThinqToestandRuwe[] = [];
  if (!property || typeof property !== "object" || Array.isArray(property)) return { mogelijkheden, toestanden };
  for (const [resource, body] of Object.entries(property as Record<string, unknown>)) {
    if (!body || typeof body !== "object" || Array.isArray(body)) continue;
    for (const [key, spec] of Object.entries(body as Record<string, unknown>)) {
      if (!isSpec(spec)) continue;
      const lees = modes(spec).includes("r");
      const schrijf = modes(spec).includes("w");
      if (!lees && !schrijf) continue;
      const pad = `thinq|${resource}|${key}`;
      const eenheid = typeof spec.unit === "string" ? spec.unit : "";
      const kritiekSoort = kritiekVan(resource, key);
      const ruwe = staatWaarde(staat, resource, key);
      let soort: MogelijkheidSoort = "meting";
      let schrijven = false;
      let klasse = pad;
      let range: [number, number] | undefined;
      const wEnum = enumLijst(waardeZak(spec, "w"));
      const rEnum = enumLijst(waardeZak(spec, "r"));
      const token = (lijst: string[], naamToken: string) => lijst.find((x) => x.toUpperCase() === naamToken);
      const naam = `${resource}.${key}`.toLowerCase();
      const wAan = token(wEnum, "POWER_ON");
      const wUit = token(wEnum, "POWER_OFF");
      const rAan = token(rEnum, "POWER_ON");
      const rUit = token(rEnum, "POWER_OFF");
      if (kritiekSoort) {
        soort = kritiekSoort;
        schrijven = false;
      } else if (/power|operation/.test(naam) && ((schrijf && wAan && wUit) || (lees && rAan && rUit))) {
        soort = "aan_uit";
        schrijven = Boolean(schrijf && wAan && wUit);
        const aan = (schrijven ? wAan : rAan)!;
        const uit = (schrijven ? wUit : rUit)!;
        klasse = `${pad}|${aan}|${uit}`;
      } else if ((spec.type === "range" || bereik(waardeZak(spec, "w")) || bereik(waardeZak(spec, "r"))) && /temp/.test(naam)) {
        const b = bereik(waardeZak(spec, schrijf ? "w" : "r")) || bereik(waardeZak(spec, "r"));
        soort = schrijf ? "doeltemperatuur" : "temperatuur";
        schrijven = Boolean(schrijf && b);
        if (b) range = b;
      } else if (/humid/.test(naam)) {
        soort = "vochtigheid";
      } else if (/batter/.test(naam)) {
        soort = "batterij";
      } else if (eenheid === "W" || eenheid === "kW" || /powerconsum|watt|vermogen/.test(naam)) {
        soort = "vermogen";
      } else if (eenheid === "kWh" || eenheid === "Wh" || /energy/.test(naam)) {
        soort = "energie";
      }
      if (mogelijkheden.some((m) => m.soort === soort && soort !== "meting")) {
        soort = "meting";
        schrijven = false;
      }
      const mog: ThinqMogelijkheid = {
        soort, lezen: lees, schrijven, klasse,
        ...(eenheid ? { eenheid } : {}),
        ...(range ? { bereik: range } : {}),
        ...(kritiekSoort ? { kritiek: true } : {}),
      };
      mogelijkheden.push(mog);
      if (ruwe !== undefined && ruwe !== null) {
        toestanden.push(toestandVan(soort, klasse, ruwe, eenheid));
      }
    }
  }
  return { mogelijkheden, toestanden };
}

function staatWaarde(staat: unknown, resource: string, key: string): unknown {
  const s = thinqUitPak(staat);
  if (!s || typeof s !== "object") return undefined;
  const zakken = [s, (s as { property?: unknown }).property, (s as { state?: unknown }).state].filter((x) => x && typeof x === "object" && !Array.isArray(x)) as Record<string, unknown>[];
  for (const b of zakken) {
    const res = b[resource];
    if (res && typeof res === "object" && !Array.isArray(res) && key in (res as object)) return (res as Record<string, unknown>)[key];
  }
  return undefined;
}

function toestandVan(soort: MogelijkheidSoort, klasse: string, ruwe: unknown, eenheid: string): ThinqToestandRuwe {
  if (soort === "aan_uit") {
    const delen = klasse.split("|");
    const aan = delen[3];
    const uit = delen[4];
    const tekst = String(ruwe);
    const waarde = tekst === aan ? true : tekst === uit ? false : null;
    return { kenmerk: "aan", waarde, eenheid: "", waargenomenOp: null, kwaliteit: waarde === null ? "onbekend" : "gemeten" };
  }
  if (soort === "doeltemperatuur" || soort === "temperatuur" || soort === "vochtigheid" || soort === "batterij" || soort === "vermogen" || soort === "energie") {
    const n = typeof ruwe === "number" ? ruwe : Number(ruwe);
    if (!Number.isFinite(n)) return { kenmerk: soort, waarde: null, eenheid, waargenomenOp: null, kwaliteit: "onbekend" };
    return { kenmerk: soort, waarde: n, eenheid, waargenomenOp: null, kwaliteit: "gemeten" };
  }
  return { kenmerk: soort === "meting" ? klasse : soort, waarde: typeof ruwe === "object" ? JSON.stringify(ruwe).slice(0, 120) : ruwe, eenheid, waargenomenOp: null, kwaliteit: "gemeten" };
}

/** Payload для POST /control. null = профіль не підтвердив запис. */
export function thinqPayload(klasse: string | undefined, soort: MogelijkheidSoort, waarde: Record<string, unknown>): Record<string, unknown> | null {
  if (!klasse?.startsWith("thinq|")) return null;
  const delen = klasse.split("|");
  const resource = delen[1];
  const key = delen[2];
  if (!resource || !key) return null;
  if (soort === "aan_uit") {
    const aan = delen[3];
    const uit = delen[4];
    if (!aan || !uit || typeof waarde.aan !== "boolean") return null;
    return { [resource]: { [key]: waarde.aan ? aan : uit } };
  }
  if (soort === "doeltemperatuur") {
    const n = Number(waarde.waarde);
    if (!Number.isFinite(n)) return null;
    return { [resource]: { [key]: n } };
  }
  return null;
}

export function thinqToestandenNa(staat: unknown, mogelijkheden: ReadonlyArray<Pick<Mogelijkheid, "soort" | "klasse" | "eenheid">>): ThinqToestandRuwe[] {
  const uit: ThinqToestandRuwe[] = [];
  for (const m of mogelijkheden) {
    if (!m.klasse?.startsWith("thinq|")) continue;
    const delen = m.klasse.split("|");
    const ruwe = staatWaarde(staat, delen[1] || "", delen[2] || "");
    if (ruwe === undefined || ruwe === null) continue;
    uit.push(toestandVan(m.soort, m.klasse, ruwe, m.eenheid || ""));
  }
  return uit;
}
