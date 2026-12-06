/**
 * Канонічні URI ресурсів Mijn Ruimte (`mr://<ruimte>/<dienst>/<soort>/<id>`).
 * Чистий браузерно-безпечний модуль без імпортів Node.js.
 *
 * Canonieke bron-URI's van Mijn Ruimte (`mr://<ruimte>/<dienst>/<soort>/<id>`).
 * Zuivere browser-veilige module zonder Node.js-imports.
 */

export type EcosysteemRuimte = 'prive' | 'technisch';

export const ECOSYSTEEM_RELATIES = [
  'hoort_bij',
  'gemaakt_uit',
  'verwijst_naar',
  'opvolger_van',
  'afhankelijk_van',
  'gekoppeld_met',
] as const;

export type EcosysteemRelatie = typeof ECOSYSTEEM_RELATIES[number];

const RELATIE_SET = new Set<string>(ECOSYSTEEM_RELATIES);

export const RELATIE_NAAM: Readonly<Record<EcosysteemRelatie, { uk: string; nl: string }>> = Object.freeze({
  hoort_bij: { uk: 'Належить до', nl: 'Hoort bij' },
  gemaakt_uit: { uk: 'Створено з', nl: 'Gemaakt uit' },
  verwijst_naar: { uk: 'Посилається на', nl: 'Verwijst naar' },
  opvolger_van: { uk: 'Продовження', nl: 'Opvolger van' },
  afhankelijk_van: { uk: 'Залежить від', nl: 'Afhankelijk van' },
  gekoppeld_met: { uk: 'Пов’язано з', nl: 'Gekoppeld met' },
});

export interface EcosysteemUriDelen {
  ruimte: EcosysteemRuimte;
  dienst: string;
  soort: string;
  id: string;
}

export const MR_URI_RE =
  /^mr:\/\/(prive|technisch)\/([a-z0-9_-]{1,32})\/([a-z0-9_-]{1,40})\/([A-Za-z0-9._:@+=~-]{1,240})$/;

const SEGMENT_RE = /^[a-z0-9_-]{1,32}$/;
const SOORT_RE = /^[a-z0-9_-]{1,40}$/;
const ID_RE = /^[A-Za-z0-9._:@+=~-]{1,240}$/;
const ONVEILIG_PATROON_RE = /(?:\.\.|%2f|%2e|%5c|\\|\?|#|\s|[\u0000-\u001f\u007f])/i;
const EMAIL_PII_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const GEHEIM_TOKEN_RE = /(?:ghp_[A-Za-z0-9]{10,}|github_pat_[A-Za-z0-9_]{10,}|sk-[A-Za-z0-9_-]{12,}|AIza[A-Za-z0-9_-]{16,}|Bearer\s+[A-Za-z0-9._-]+|-----BEGIN\s+[A-Z ]+-----|xox[bp]-[A-Za-z0-9-]{10,}|glpat-[A-Za-z0-9_-]{10,})/;

function heeftGevoeligeOfOnveiligeWaarde(tekst: string): boolean {
  if (ONVEILIG_PATROON_RE.test(tekst)) return true;
  if (EMAIL_PII_RE.test(tekst)) return true;
  if (GEHEIM_TOKEN_RE.test(tekst)) return true;
  return false;
}

export function isGeldigeRelatie(waarde: unknown): waarde is EcosysteemRelatie {
  return typeof waarde === 'string' && RELATIE_SET.has(waarde);
}

/**
 * Перевіряє й розбирає `mr://<ruimte>/<dienst>/<soort>/<id>`.
 * Повертає null при будь-якій невідповідності, обході шляху, PII чи секретах.
 */
export function parseMrUri(uri: unknown): EcosysteemUriDelen | null {
  if (typeof uri !== 'string') return null;
  const trimmed = uri.trim();
  if (!trimmed || trimmed !== uri || trimmed.length > 320) return null;
  if (heeftGevoeligeOfOnveiligeWaarde(trimmed)) return null;
  const m = MR_URI_RE.exec(trimmed);
  if (!m) return null;
  const [, ruimte, dienst, soort, id] = m;
  if (ruimte !== 'prive' && ruimte !== 'technisch') return null;
  if (id === '.' || id === '..' || id.includes('..')) return null;
  return { ruimte, dienst, soort, id };
}

/**
 * Збирає канонічний URI `mr://<ruimte>/<dienst>/<soort>/<id>` або кидає помилку при недійсних сегментах.
 */
export function bouwMrUri(delen: EcosysteemUriDelen): string {
  const { ruimte, dienst, soort, id } = delen;
  if (ruimte !== 'prive' && ruimte !== 'technisch') {
    throw new Error(`Недійсний простір для mr:// URI: ${String(ruimte)}`);
  }
  const d = typeof dienst === 'string' ? dienst.trim().toLowerCase() : '';
  const s = typeof soort === 'string' ? soort.trim().toLowerCase() : '';
  const ident = typeof id === 'string' ? id.trim() : '';
  if (!SEGMENT_RE.test(d) || heeftGevoeligeOfOnveiligeWaarde(d)) {
    throw new Error(`Недійсна служба для mr:// URI: ${String(dienst)}`);
  }
  if (!SOORT_RE.test(s) || heeftGevoeligeOfOnveiligeWaarde(s)) {
    throw new Error(`Недійсний вид ресурсу для mr:// URI: ${String(soort)}`);
  }
  if (!ID_RE.test(ident) || ident === '.' || ident === '..' || ident.includes('..') || heeftGevoeligeOfOnveiligeWaarde(ident)) {
    throw new Error('Недійсний ідентифікатор ресурсу для mr:// URI');
  }
  return `mr://${ruimte}/${d}/${s}/${ident}`;
}

export function isMrUri(waarde: unknown): waarde is string {
  return parseMrUri(waarde) !== null;
}

const DIENST_NAAR_PAD: Readonly<Record<string, string>> = Object.freeze({
  mail: '/mail',
  cloud: '/cloud',
  agenda: '/agenda',
  contacten: '/contacten',
  ai: '/ai',
  bord: '/bord',
  github: '/github',
  notities: '/notities',
  crm: '/klanten',
  huis: '/huis',
  social: '/social',
  afstemming: '/afstemming',
  geheugen: '/taken',
  taken: '/taken',
});

/**
 * Перетворює перевірений `mr://` URI на безпечний внутрішній маршрут застосунку.
 */
export function mrUriNaarRoute(uri: string): string | null {
  const delen = parseMrUri(uri);
  if (!delen) return null;
  const basisPad = DIENST_NAAR_PAD[delen.dienst];
  if (!basisPad) return null;
  const params = new URLSearchParams();
  params.set('ruimte', delen.ruimte);
  params.set('soort', delen.soort);
  params.set('bron', delen.id);
  return `${basisPad}?${params.toString()}`;
}
