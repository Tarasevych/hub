// SITEBOUWER-002 (Етап 2) — чистий рушій CMS-колекцій, Wix-вертикалей, репітерів та форм Schemas v4.
// Pure shared module for CMS collections, dynamic routing, and forms.
import { escHtml } from './sitebouwer-compiler';
import {
  isVeiligeKleur,
  maakId,
  veiligeAfbeeldingSrc,
  veiligeHref,
  type BouwerTaal,
  type SiteDocument,
  type SiteThemaTokens,
} from './sitebouwer-model';

export const CMS_VELD_SOORTEN = [
  'tekst',
  'rijk_tekst',
  'getal',
  'prijs',
  'boolean',
  'datum',
  'afbeelding',
  'url',
  'keuze',
  'referentie',
  'meervoudige_referentie',
] as const;

export type CmsVeldSoort = (typeof CMS_VELD_SOORTEN)[number];

export const CMS_VELD_SOORTEN_V2 = [
  'text',
  'richText',
  'number',
  'boolean',
  'url',
  'email',
  'mediaRef',
  'gallery',
  'reference',
  'multiReference',
  'dateTime',
  'tags',
  'json',
] as const;

export type CmsVeldSoortV2 = (typeof CMS_VELD_SOORTEN_V2)[number];
export type CmsVeldSoortElke = CmsVeldSoort | CmsVeldSoortV2;

export const CMS_VELD_LABELS: Record<CmsVeldSoort, { uk: string; nl: string }> = {
  tekst: { uk: 'Текст', nl: 'Tekst' },
  rijk_tekst: { uk: 'Форматований текст', nl: 'Rijke tekst' },
  getal: { uk: 'Число', nl: 'Getal' },
  prijs: { uk: 'Ціна', nl: 'Prijs' },
  boolean: { uk: 'Так / Ні', nl: 'Ja / Nee' },
  datum: { uk: 'Дата', nl: 'Datum' },
  afbeelding: { uk: 'Зображення', nl: 'Afbeelding' },
  url: { uk: 'Посилання (URL)', nl: 'URL-link' },
  keuze: { uk: 'Список вибору', nl: 'Keuzelijst' },
  referentie: { uk: 'Посилання на запис', nl: 'Referentie' },
  meervoudige_referentie: { uk: 'Кілька посилань', nl: 'Meervoudige referentie' },
};

export const CMS_VELD_LABELS_V2: Record<CmsVeldSoortV2, { uk: string; nl: string }> = {
  text: { uk: 'Текст', nl: 'Tekst' },
  richText: { uk: 'Форматований текст', nl: 'Rijke tekst' },
  number: { uk: 'Число', nl: 'Getal' },
  boolean: { uk: 'Так / Ні', nl: 'Ja / Nee' },
  url: { uk: 'Посилання (URL)', nl: 'URL-link' },
  email: { uk: 'Ел. пошта', nl: 'E-mailadres' },
  mediaRef: { uk: 'Медіаресурс', nl: 'Mediaverwijzing' },
  gallery: { uk: 'Галерея', nl: 'Galerij' },
  reference: { uk: 'Посилання на запис', nl: 'Referentie' },
  multiReference: { uk: 'Кілька посилань', nl: 'Meervoudige referentie' },
  dateTime: { uk: 'Дата і час', nl: 'Datum & tijd' },
  tags: { uk: 'Теги / Мітки', nl: 'Tags' },
  json: { uk: 'JSON-об’єкт', nl: 'JSON-object' },
};

const V1_NAAR_V2: Record<CmsVeldSoort, CmsVeldSoortV2> = {
  tekst: 'text',
  rijk_tekst: 'richText',
  getal: 'number',
  prijs: 'number',
  boolean: 'boolean',
  datum: 'dateTime',
  afbeelding: 'mediaRef',
  url: 'url',
  keuze: 'text',
  referentie: 'reference',
  meervoudige_referentie: 'multiReference',
};

const V2_NAAR_V1: Record<CmsVeldSoortV2, CmsVeldSoort> = {
  text: 'tekst',
  richText: 'rijk_tekst',
  number: 'getal',
  boolean: 'boolean',
  url: 'url',
  email: 'tekst',
  mediaRef: 'afbeelding',
  gallery: 'meervoudige_referentie',
  reference: 'referentie',
  multiReference: 'meervoudige_referentie',
  dateTime: 'datum',
  tags: 'meervoudige_referentie',
  json: 'tekst',
};

export function cmsVeldSoortNaarV2(soort: CmsVeldSoortElke): CmsVeldSoortV2 {
  if ((CMS_VELD_SOORTEN_V2 as readonly string[]).includes(soort)) return soort as CmsVeldSoortV2;
  return V1_NAAR_V2[soort as CmsVeldSoort] || 'text';
}

export function cmsVeldSoortVanV2(soort: CmsVeldSoortElke): CmsVeldSoort {
  if ((CMS_VELD_SOORTEN as readonly string[]).includes(soort)) return soort as CmsVeldSoort;
  return V2_NAAR_V1[soort as CmsVeldSoortV2] || 'tekst';
}

export function cmsVeldLabel(soort: CmsVeldSoortElke, taal: BouwerTaal = 'uk'): string {
  if ((CMS_VELD_SOORTEN as readonly string[]).includes(soort)) {
    return CMS_VELD_LABELS[soort as CmsVeldSoort][taal];
  }
  if ((CMS_VELD_SOORTEN_V2 as readonly string[]).includes(soort)) {
    return CMS_VELD_LABELS_V2[soort as CmsVeldSoortV2][taal];
  }
  return String(soort);
}

export function isCmsVeldSoortGeldig(soort: unknown): soort is CmsVeldSoortElke {
  return (
    typeof soort === 'string'
    && ((CMS_VELD_SOORTEN as readonly string[]).includes(soort)
      || (CMS_VELD_SOORTEN_V2 as readonly string[]).includes(soort))
  );
}

export type CmsToegangsNiveau = 'publiek' | 'lid' | 'beheer';

export type CmsVerticalId =
  | 'winkel'
  | 'afspraken'
  | 'blog'
  | 'evenementen'
  | 'faq'
  | 'portfolio'
  | 'tarieven'
  | 'donaties';

export type CmsItemStatus = 'concept' | 'gepubliceerd';

export interface CmsVeld {
  id: string;
  sleutel: string;
  label: string;
  soort: CmsVeldSoortElke;
  verplicht?: boolean;
  uniek?: boolean;
  standaard?: unknown;
  opties?: string[];
  doelCollectie?: string;
  valuta?: string;
  min?: number;
  max?: number;
  omschrijving?: string;
}

export type CmsRechtenLezen = 'iedereen' | 'ingelogd' | 'eigenaar' | 'publiek' | 'lid' | 'beheer';
export type CmsRechtenAanmaken = 'eigenaar' | 'ingelogd' | 'iedereen' | 'beheer' | 'lid' | 'publiek';
export type CmsRechtenBewerken = 'eigenaar' | 'auteur' | 'beheer' | 'lid';
export type CmsRechtenVerwijderen = 'eigenaar' | 'beheer';

export interface CmsRechten {
  lezen: CmsRechtenLezen;
  aanmaken: CmsRechtenAanmaken;
  bewerken: CmsRechtenBewerken;
  verwijderen: CmsRechtenVerwijderen;
}

export const STANDAARD_CMS_RECHTEN: CmsRechten = {
  lezen: 'iedereen',
  aanmaken: 'eigenaar',
  bewerken: 'eigenaar',
  verwijderen: 'eigenaar',
};

export function normaliseerCmsToegangNiveau(waarde: unknown): CmsToegangsNiveau {
  const s = String(waarde || '').trim().toLowerCase();
  if (s === 'publiek' || s === 'iedereen') return 'publiek';
  if (s === 'lid' || s === 'ingelogd' || s === 'auteur') return 'lid';
  return 'beheer';
}

export function magCmsCollectieLezen(
  rechten: Pick<CmsRechten, 'lezen'> | undefined | null,
  context: { ingelogd?: boolean; isEigenaar?: boolean } = {},
): boolean {
  const niveau = normaliseerCmsToegangNiveau(rechten?.lezen ?? 'publiek');
  if (niveau === 'publiek') return true;
  if (niveau === 'lid') return Boolean(context.ingelogd || context.isEigenaar);
  return Boolean(context.isEigenaar);
}

export function filterCmsItemsOpToegang(
  items: readonly CmsItem[],
  collectieRechten: Pick<CmsRechten, 'lezen'> | undefined | null,
  context: { ingelogd?: boolean; isEigenaar?: boolean } = {},
): CmsItem[] {
  if (!magCmsCollectieLezen(collectieRechten, context)) return [];
  return items.filter((it) => {
    const rijNiveauRaw = it.toegangsNiveau ?? it.waarden._toegang;
    if (!rijNiveauRaw) return true;
    const rijNiveau = normaliseerCmsToegangNiveau(rijNiveauRaw);
    if (rijNiveau === 'publiek') return true;
    if (rijNiveau === 'lid') return Boolean(context.ingelogd || context.isEigenaar);
    return Boolean(context.isEigenaar);
  });
}

export interface CmsCollectie {
  id: string;
  siteId: string;
  sleutel: string;
  naam: string;
  omschrijving: string;
  verticalId?: CmsVerticalId | null;
  velden: CmsVeld[];
  rechten: CmsRechten;
  versie: number;
  aangemaaktOp?: string;
  bijgewerktOp?: string;
}

export interface CmsItem {
  id: string;
  collectieId: string;
  siteId: string;
  slug: string;
  status: CmsItemStatus;
  toegangsNiveau?: CmsToegangsNiveau;
  waarden: Record<string, unknown>;
  gepubliceerdeWaarden?: Record<string, unknown> | null;
  volgorde: number;
  versie: number;
  aangemaaktOp?: string;
  bijgewerktOp?: string;
  gepubliceerdOp?: string | null;
}

export type CmsFilterOp = 'eq' | 'neq' | 'contains' | 'gt' | 'gte' | 'lt' | 'lte' | 'in' | 'truthy';

export interface CmsFilterRegel {
  veld: string;
  op: CmsFilterOp;
  waarde?: unknown;
}

export interface CmsRepeaterBinding {
  id: string;
  collectieSleutel: string;
  titel?: string;
  indeling: 'rooster' | 'lijst' | 'kaarten' | 'tabel';
  kolommen?: number;
  limiet?: number;
  alleenGepubliceerd?: boolean;
  filter?: CmsFilterRegel[];
  sorteer?: { veld: string; richting: 'asc' | 'desc' };
  veldMapping: {
    titelVeld?: string;
    subtekstVeld?: string;
    afbeeldingVeld?: string;
    prijsVeld?: string;
    datumVeld?: string;
    urlVeld?: string;
    badgeVeld?: string;
  };
  leegTekst?: string;
}

const SLEUTEL_RE = /^[a-z0-9]([a-z0-9_-]{0,46}[a-z0-9])?$/;
const VELD_SLEUTEL_RE = /^[a-z][a-z0-9_]{0,47}$/;
const CTRL_RE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;
const FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;
const UK_TRANSLIT: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'h', ґ: 'g', д: 'd', е: 'e', є: 'ye', ж: 'zh', з: 'z',
  и: 'y', і: 'i', ї: 'yi', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p',
  р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'shch',
  ь: '', ю: 'yu', я: 'ya', '’': '', "'": '',
};

function translitereerUk(tekst: string): string {
  return String(tekst || '')
    .toLowerCase()
    .replace(/[а-яґєії’']/g, (ch) => (ch in UK_TRANSLIT ? UK_TRANSLIT[ch] : ''));
}

export function normaliseerCmsSleutel(invoer: string, fallback = 'collectie'): string {
  const s = translitereerUk(invoer)
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^[_-]+|[_-]+$/g, '')
    .slice(0, 48);
  if (s.length >= 1 && SLEUTEL_RE.test(s)) return s;
  return fallback;
}

export function normaliseerVeldSleutel(invoer: string, fallback = 'veld'): string {
  let s = translitereerUk(invoer)
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  if (!s) return fallback;
  if (!/^[a-z]/.test(s)) s = `v_${s}`;
  s = s.replace(/_+$/g, '').slice(0, 48);
  return VELD_SLEUTEL_RE.test(s) ? s : fallback;
}

function decodeerBasisEntiteiten(s: string): string {
  return s
    .replace(/&#(\d+);?/g, (_, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    })
    .replace(/&#x([0-9a-f]+);?/gi, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    })
    .replace(/&(colon|tab|newline);/gi, (_m, naam) => {
      const low = naam.toLowerCase();
      return low === 'colon' ? ':' : low === 'tab' ? '\t' : '\n';
    });
}

/** Очищує багатий текст від небезпечних тегів, обхідних кодувань і вбудованих обробників подій. */
export function sanitiseerRijkTekst(raw: unknown): string {
  let s = String(raw ?? '').replace(CTRL_RE, '').slice(0, 50_000);
  let vorig = '';
  for (let pass = 0; pass < 6 && s !== vorig; pass += 1) {
    vorig = s;
    s = s.replace(/<\s*(script|iframe|object|embed|style|link|meta|svg|math|template|noscript|form|textarea|select)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '');
    s = s.replace(/<\s*\/?\s*(script|iframe|object|embed|style|link|meta|svg|math|base|form|input|button|textarea|select|template|noscript|video|audio|source)\b[^>]*\/?>/gi, '');
    s = s.replace(/(^|[\s"'/])on[a-z0-9_-]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '$1');
    s = s.replace(/(^|[\s"'/])(style|srcdoc|formaction|xlink:href)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '$1');
  }
  s = s.replace(/(^|[\s"'/])(href|src)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi, (_m, prefix: string, attr: string, q1?: string, q2?: string, q3?: string) => {
    const waarde = decodeerBasisEntiteiten(q1 ?? q2 ?? q3 ?? '').replace(/[\u0000-\u0020]/g, '');
    if (attr.toLowerCase() === 'src') {
      const veilig = veiligeAfbeeldingSrc(waarde);
      return veilig ? `${prefix}src="${escHtml(veilig)}"` : `${prefix}src=""`;
    }
    const veilig = veiligeHref(waarde);
    return `${prefix}href="${escHtml(veilig)}"`;
  });
  return s.trim();
}

const GELDIG_RECHT_LEZEN = new Set(['iedereen', 'ingelogd', 'eigenaar', 'publiek', 'lid', 'beheer']);
const GELDIG_RECHT_AANMAKEN = new Set(['eigenaar', 'ingelogd', 'iedereen', 'beheer', 'lid', 'publiek']);
const GELDIG_RECHT_BEWERKEN = new Set(['eigenaar', 'auteur', 'beheer', 'lid']);
const GELDIG_RECHT_VERWIJDEREN = new Set(['eigenaar', 'beheer']);

export function valideerCmsCollectie(collectie: Partial<CmsCollectie>): { ok: boolean; fouten: string[] } {
  const fouten: string[] = [];
  if (!collectie || typeof collectie !== 'object') return { ok: false, fouten: ['COLLECTIE_ONGELDIG'] };
  const sleutel = String(collectie.sleutel || '');
  if (!SLEUTEL_RE.test(sleutel)) fouten.push(`COLLECTIE_SLEUTEL_ONGELDIG:${sleutel}`);
  if (!String(collectie.naam || '').trim()) fouten.push('COLLECTIE_NAAM_ONTBREEKT');
  if (collectie.rechten) {
    if (!GELDIG_RECHT_LEZEN.has(collectie.rechten.lezen)) fouten.push('RECHTEN_LEZEN_ONGELDIG');
    if (!GELDIG_RECHT_AANMAKEN.has(collectie.rechten.aanmaken)) fouten.push('RECHTEN_AANMAKEN_ONGELDIG');
    if (!GELDIG_RECHT_BEWERKEN.has(collectie.rechten.bewerken)) fouten.push('RECHTEN_BEWERKEN_ONGELDIG');
    if (!GELDIG_RECHT_VERWIJDEREN.has(collectie.rechten.verwijderen)) fouten.push('RECHTEN_VERWIJDEREN_ONGELDIG');
  }
  if (!Array.isArray(collectie.velden) || collectie.velden.length === 0) {
    fouten.push('COLLECTIE_VELDEN_ONTBREKEN');
    return { ok: false, fouten };
  }
  const gezieneSleutels = new Set<string>();
  for (const v of collectie.velden) {
    if (!v || typeof v !== 'object') {
      fouten.push('VELD_ONGELDIG');
      continue;
    }
    if (!VELD_SLEUTEL_RE.test(String(v.sleutel || ''))) {
      fouten.push(`VELD_SLEUTEL_ONGELDIG:${String(v.sleutel || '')}`);
    } else if (gezieneSleutels.has(v.sleutel)) {
      fouten.push(`DUBBEL_VELD:${v.sleutel}`);
    } else {
      gezieneSleutels.add(v.sleutel);
    }
    if (!String(v.label || '').trim()) fouten.push(`VELD_LABEL_ONTBREEKT:${v.sleutel}`);
    if (!isCmsVeldSoortGeldig(v.soort)) fouten.push(`VELD_SOORT_ONGELDIG:${v.sleutel}:${String(v.soort)}`);
    if (v.soort === 'keuze' && (!Array.isArray(v.opties) || v.opties.length === 0)) {
      fouten.push(`KEUZE_OPTIES_ONTBREKEN:${v.sleutel}`);
    }
    if ((v.soort === 'referentie' || v.soort === 'meervoudige_referentie' || v.soort === 'reference' || v.soort === 'multiReference') && v.doelCollectie !== undefined && !SLEUTEL_RE.test(String(v.doelCollectie))) {
      fouten.push(`DOEL_COLLECTIE_ONGELDIG:${v.sleutel}`);
    }
  }
  return { ok: fouten.length === 0, fouten };
}

function isLeegWaarde(w: unknown): boolean {
  if (w === null || w === undefined) return true;
  if (typeof w === 'string') return w.trim() === '';
  if (Array.isArray(w)) return w.length === 0;
  return false;
}

export function valideerCmsItem(
  collectie: CmsCollectie,
  waarden: Record<string, unknown>,
  opties: { strikt?: boolean; bestaandeItems?: readonly CmsItem[]; negeerItemId?: string } = {},
): { ok: boolean; fouten: string[]; genormaliseerd: Record<string, unknown> } {
  const fouten: string[] = [];
  const genormaliseerd: Record<string, unknown> = {};
  const invoer = waarden && typeof waarden === 'object' ? waarden : {};

  for (const veld of collectie.velden) {
    let raw = invoer[veld.sleutel];
    if (isLeegWaarde(raw) && veld.standaard !== undefined) {
      raw = veld.standaard;
    }

    if (isLeegWaarde(raw)) {
      if (veld.verplicht) {
        fouten.push(`VERPLICHT_VELD_ONTBREEKT:${veld.sleutel}`);
      }
      if (veld.soort === 'boolean') genormaliseerd[veld.sleutel] = false;
      else if (veld.soort === 'meervoudige_referentie' || veld.soort === 'multiReference' || veld.soort === 'gallery' || veld.soort === 'tags') genormaliseerd[veld.sleutel] = [];
      else genormaliseerd[veld.sleutel] = null;
      continue;
    }

    switch (veld.soort) {
      case 'tekst':
      case 'text': {
        const s = String(raw).replace(CTRL_RE, '').trim();
        if (s.length > 12_000) fouten.push(`TEKST_TE_LANG:${veld.sleutel}`);
        genormaliseerd[veld.sleutel] = s.slice(0, 12_000);
        break;
      }
      case 'rijk_tekst':
      case 'richText': {
        genormaliseerd[veld.sleutel] = sanitiseerRijkTekst(raw);
        break;
      }
      case 'getal':
      case 'number': {
        const num = typeof raw === 'number' ? raw : Number(String(raw).replace(/,/g, '.').trim());
        if (!Number.isFinite(num)) {
          fouten.push(`ONGELDIG_GETAL:${veld.sleutel}`);
        } else {
          if (veld.min !== undefined && num < veld.min) fouten.push(`GETAL_TE_KLEIN:${veld.sleutel}`);
          if (veld.max !== undefined && num > veld.max) fouten.push(`GETAL_TE_GROOT:${veld.sleutel}`);
          genormaliseerd[veld.sleutel] = num;
        }
        break;
      }
      case 'prijs': {
        const num = typeof raw === 'number' ? raw : Number(String(raw).replace(/,/g, '.').trim());
        if (!Number.isFinite(num) || num < (veld.min ?? 0)) {
          fouten.push(`ONGELDIGE_PRIJS:${veld.sleutel}`);
        } else {
          if (veld.max !== undefined && num > veld.max) fouten.push(`PRIJS_TE_HOOG:${veld.sleutel}`);
          genormaliseerd[veld.sleutel] = Math.round(num * 100) / 100;
        }
        break;
      }
      case 'boolean': {
        if (typeof raw === 'boolean') {
          genormaliseerd[veld.sleutel] = raw;
        } else {
          const low = String(raw).trim().toLowerCase();
          if (['true', '1', 'ja', 'так', 'yes'].includes(low)) genormaliseerd[veld.sleutel] = true;
          else if (['false', '0', 'nee', 'ні', 'no'].includes(low)) genormaliseerd[veld.sleutel] = false;
          else fouten.push(`ONGELDIGE_BOOLEAN:${veld.sleutel}`);
        }
        break;
      }
      case 'datum':
      case 'dateTime': {
        const s = String(raw).trim();
        const ms = Date.parse(s);
        const geldigVorm = /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/.test(s);
        if (!geldigVorm || Number.isNaN(ms)) {
          fouten.push(`ONGELDIGE_DATUM:${veld.sleutel}`);
        } else {
          genormaliseerd[veld.sleutel] = /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : new Date(ms).toISOString();
        }
        break;
      }
      case 'afbeelding':
      case 'mediaRef': {
        const orig = String(raw).trim();
        const veilig = orig.startsWith('/api/vitrine/media/') ? orig : veiligeAfbeeldingSrc(orig);
        if (!veilig) fouten.push(`ONVEILIGE_AFBEELDING:${veld.sleutel}`);
        else genormaliseerd[veld.sleutel] = veilig;
        break;
      }
      case 'gallery': {
        const ruweLijst = Array.isArray(raw)
          ? raw.map((x) => String(x).trim()).filter(Boolean)
          : String(raw).split(/[;,\n]/).map((x) => x.trim()).filter(Boolean);
        const veiligeLijst: string[] = [];
        for (const itemSrc of ruweLijst) {
          const veilig = itemSrc.startsWith('/api/vitrine/media/') ? itemSrc : veiligeAfbeeldingSrc(itemSrc);
          if (!veilig) {
            fouten.push(`ONVEILIGE_AFBEELDING:${veld.sleutel}`);
          } else {
            veiligeLijst.push(veilig);
          }
        }
        genormaliseerd[veld.sleutel] = [...new Set(veiligeLijst)];
        break;
      }
      case 'url': {
        const orig = String(raw).trim();
        const veilig = veiligeHref(orig);
        if (orig !== '#' && veilig === '#') fouten.push(`ONVEILIGE_URL:${veld.sleutel}`);
        else genormaliseerd[veld.sleutel] = veilig;
        break;
      }
      case 'email': {
        const s = String(raw).trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s) || s.length > 254) {
          fouten.push(`ONGELDIGE_EMAIL:${veld.sleutel}`);
        } else {
          genormaliseerd[veld.sleutel] = s;
        }
        break;
      }
      case 'keuze': {
        const s = String(raw).trim();
        if (veld.opties?.length && !veld.opties.includes(s)) {
          fouten.push(`ONGELDIGE_KEUZE:${veld.sleutel}`);
        } else {
          genormaliseerd[veld.sleutel] = s;
        }
        break;
      }
      case 'referentie':
      case 'reference': {
        const refId = String(raw).trim();
        if (!refId || refId.length > 120) fouten.push(`ONGELDIGE_REFERENTIE:${veld.sleutel}`);
        else genormaliseerd[veld.sleutel] = refId;
        break;
      }
      case 'meervoudige_referentie':
      case 'multiReference':
      case 'tags': {
        const lijst = Array.isArray(raw)
          ? raw.map((x) => String(x).replace(CTRL_RE, '').trim()).filter(Boolean)
          : String(raw).split(/[;|,]/).map((x) => x.replace(CTRL_RE, '').trim()).filter(Boolean);
        if (!lijst.length && veld.verplicht) fouten.push(`VERPLICHT_VELD_ONTBREEKT:${veld.sleutel}`);
        else genormaliseerd[veld.sleutel] = [...new Set(lijst)];
        break;
      }
      case 'json': {
        if (typeof raw === 'string') {
          try {
            const parsed = JSON.parse(raw);
            if (parsed === null || typeof parsed !== 'object') {
              fouten.push(`ONGELDIGE_JSON:${veld.sleutel}`);
            } else {
              genormaliseerd[veld.sleutel] = parsed;
            }
          } catch {
            fouten.push(`ONGELDIGE_JSON:${veld.sleutel}`);
          }
        } else if (typeof raw === 'object') {
          genormaliseerd[veld.sleutel] = raw;
        } else {
          fouten.push(`ONGELDIGE_JSON:${veld.sleutel}`);
        }
        break;
      }
    }

    if (veld.uniek && opties.bestaandeItems?.length && genormaliseerd[veld.sleutel] !== null && genormaliseerd[veld.sleutel] !== undefined) {
      const kandidaat = String(genormaliseerd[veld.sleutel]).toLowerCase();
      const duplicaat = opties.bestaandeItems.some(
        (it) => it.id !== opties.negeerItemId && String(it.waarden[veld.sleutel] ?? '').toLowerCase() === kandidaat,
      );
      if (duplicaat) fouten.push(`WAARDE_NIET_UNIEK:${veld.sleutel}`);
    }
  }

  if (!opties.strikt) {
    for (const [k, v] of Object.entries(invoer)) {
      if (!(k in genormaliseerd) && VELD_SLEUTEL_RE.test(k)) {
        genormaliseerd[k] = typeof v === 'string' ? v.replace(CTRL_RE, '').slice(0, 12_000) : v;
      }
    }
  }

  return { ok: fouten.length === 0, fouten, genormaliseerd };
}

function waardenVanItem(it: CmsItem, gebruikGepubliceerdeWaarden: boolean): Record<string, unknown> {
  if (gebruikGepubliceerdeWaarden) {
    return it.gepubliceerdeWaarden ?? (it.status === 'gepubliceerd' ? it.waarden : {});
  }
  return it.waarden;
}

function vergelijkWaarden(a: unknown, b: unknown): number {
  if (a === b) return 0;
  if (a === null || a === undefined) return -1;
  if (b === null || b === undefined) return 1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  if (typeof a === 'boolean' && typeof b === 'boolean') return Number(a) - Number(b);
  return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });
}

export function filterEnSorteerCmsItems(
  items: readonly CmsItem[],
  opties: {
    alleenGepubliceerd?: boolean;
    gebruikGepubliceerdeWaarden?: boolean;
    filter?: readonly CmsFilterRegel[];
    zoek?: string;
    sorteer?: { veld: string; richting: 'asc' | 'desc' };
    pagina?: number;
    limiet?: number;
  } = {},
): { items: CmsItem[]; totaal: number } {
  const gebruikPub = Boolean(opties.gebruikGepubliceerdeWaarden);
  let lijst = items.filter((it) => !opties.alleenGepubliceerd || it.status === 'gepubliceerd');

  if (gebruikPub) {
    lijst = lijst.map((it) => ({
      ...it,
      waarden: waardenVanItem(it, true),
    }));
  }

  if (opties.filter?.length) {
    lijst = lijst.filter((it) => {
      for (const regel of opties.filter!) {
        const w = it.waarden[regel.veld];
        switch (regel.op) {
          case 'eq':
            if (w !== regel.waarde && String(w ?? '') !== String(regel.waarde ?? '')) return false;
            break;
          case 'neq':
            if (w === regel.waarde || String(w ?? '') === String(regel.waarde ?? '')) return false;
            break;
          case 'contains':
            if (!String(w ?? '').toLowerCase().includes(String(regel.waarde ?? '').toLowerCase())) return false;
            break;
          case 'gt':
            if (Number(w) <= Number(regel.waarde)) return false;
            break;
          case 'gte':
            if (Number(w) < Number(regel.waarde)) return false;
            break;
          case 'lt':
            if (Number(w) >= Number(regel.waarde)) return false;
            break;
          case 'lte':
            if (Number(w) > Number(regel.waarde)) return false;
            break;
          case 'in': {
            const arr = Array.isArray(regel.waarde) ? regel.waarde.map(String) : [];
            if (Array.isArray(w)) {
              if (!w.some((x) => arr.includes(String(x)))) return false;
            } else if (!arr.includes(String(w ?? ''))) {
              return false;
            }
            break;
          }
          case 'truthy':
            if (!w) return false;
            break;
        }
      }
      return true;
    });
  }

  const zoek = String(opties.zoek || '').trim().toLowerCase();
  if (zoek) {
    lijst = lijst.filter((it) => {
      if (it.slug.toLowerCase().includes(zoek)) return true;
      return Object.values(it.waarden).some((v) => String(v ?? '').toLowerCase().includes(zoek));
    });
  }

  if (opties.sorteer?.veld) {
    const { veld, richting } = opties.sorteer;
    const mult = richting === 'desc' ? -1 : 1;
    lijst = [...lijst].sort((a, b) => {
      const av = veld === 'volgorde' ? a.volgorde : veld === 'aangemaaktOp' ? a.aangemaaktOp : a.waarden[veld];
      const bv = veld === 'volgorde' ? b.volgorde : veld === 'aangemaaktOp' ? b.aangemaaktOp : b.waarden[veld];
      return vergelijkWaarden(av, bv) * mult;
    });
  } else {
    lijst = [...lijst].sort((a, b) => a.volgorde - b.volgorde);
  }

  const totaal = lijst.length;
  if (opties.limiet && opties.limiet > 0) {
    const pagina = Math.max(1, Math.floor(opties.pagina ?? 1));
    const start = (pagina - 1) * opties.limiet;
    lijst = lijst.slice(start, start + opties.limiet);
  }
  return { items: lijst, totaal };
}

/** Захист від ін’єкцій формул у таблицях (Excel/Sheets/LibreOffice): додає `'` перед `=`, `+`, `-`, `@`, `\t`, `\r`. */
export function veiligCsvCel(waarde: unknown): string {
  let tekst = '';
  if (waarde === null || waarde === undefined) {
    tekst = '';
  } else if (Array.isArray(waarde)) {
    tekst = waarde.join(';');
  } else if (typeof waarde === 'object') {
    tekst = JSON.stringify(waarde);
  } else {
    tekst = String(waarde);
  }
  tekst = tekst.replace(/\u0000/g, '');
  if (FORMULA_PREFIX_RE.test(tekst)) {
    tekst = `'${tekst}`;
  }
  if (/[",\n\r]/.test(tekst) || tekst.startsWith("'")) {
    return `"${tekst.replace(/"/g, '""')}"`;
  }
  return tekst;
}

export function exporteerCmsCsv(
  collectie: CmsCollectie,
  items: readonly CmsItem[],
  opties: { gebruikGepubliceerdeWaarden?: boolean } = {},
): string {
  const koppen = ['id', 'slug', 'status', ...collectie.velden.map((v) => v.sleutel)];
  const regels: string[] = [koppen.map(veiligCsvCel).join(',')];
  for (const it of items) {
    const w = waardenVanItem(it, Boolean(opties.gebruikGepubliceerdeWaarden));
    const rij = [
      veiligCsvCel(it.id),
      veiligCsvCel(it.slug),
      veiligCsvCel(it.status),
      ...collectie.velden.map((v) => veiligCsvCel(w[v.sleutel])),
    ];
    regels.push(rij.join(','));
  }
  return `${regels.join('\n')}\n`;
}

function splitCsvRijen(csvTekst: string): string[][] {
  const schoon = String(csvTekst || '').replace(/^\uFEFF/, '');
  const rijen: string[][] = [];
  let rij: string[] = [];
  let cel = '';
  let inQuotes = false;

  for (let i = 0; i < schoon.length; i += 1) {
    const ch = schoon[i];
    if (inQuotes) {
      if (ch === '"') {
        if (schoon[i + 1] === '"') {
          cel += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cel += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      rij.push(cel);
      cel = '';
    } else if (ch === '\r') {
      if (schoon[i + 1] === '\n') i += 1;
      rij.push(cel);
      rijen.push(rij);
      rij = [];
      cel = '';
    } else if (ch === '\n') {
      rij.push(cel);
      rijen.push(rij);
      rij = [];
      cel = '';
    } else {
      cel += ch;
    }
  }
  if (cel.length > 0 || rij.length > 0) {
    rij.push(cel);
    rijen.push(rij);
  }
  return rijen.filter((r) => r.some((c) => c.trim() !== ''));
}

export function parseerCmsCsv(
  csvTekst: string,
  collectie: CmsCollectie,
): { rijen: Array<{ slug?: string; status?: CmsItemStatus; waarden: Record<string, unknown> }>; fouten: string[] } {
  const rijenRuwe = splitCsvRijen(csvTekst);
  if (rijenRuwe.length < 2) {
    return { rijen: [], fouten: ['CSV_TE_WEINIG_RIJEN'] };
  }
  const koppen = rijenRuwe[0].map((k) => k.trim());
  const sleutelNaarVeld = new Map<string, CmsVeld>();
  for (const v of collectie.velden) {
    sleutelNaarVeld.set(v.sleutel.toLowerCase(), v);
    sleutelNaarVeld.set(v.label.toLowerCase(), v);
  }

  const rijen: Array<{ slug?: string; status?: CmsItemStatus; waarden: Record<string, unknown> }> = [];
  const fouten: string[] = [];

  for (let idx = 1; idx < rijenRuwe.length; idx += 1) {
    const row = rijenRuwe[idx];
    const ruweWaarden: Record<string, unknown> = {};
    let slug: string | undefined;
    let status: CmsItemStatus = 'concept';

    for (let c = 0; c < koppen.length; c += 1) {
      const kol = koppen[c].toLowerCase();
      let celVal = row[c] ?? '';
      if (celVal.startsWith("'") && FORMULA_PREFIX_RE.test(celVal.slice(1))) {
        celVal = celVal.slice(1);
      }
      if (kol === 'id') continue;
      if (kol === 'slug') {
        slug = celVal.trim() || undefined;
        continue;
      }
      if (kol === 'status') {
        status = celVal.trim() === 'gepubliceerd' ? 'gepubliceerd' : 'concept';
        continue;
      }
      const veld = sleutelNaarVeld.get(kol);
      if (veld) ruweWaarden[veld.sleutel] = celVal;
    }

    const val = valideerCmsItem(collectie, ruweWaarden);
    if (!val.ok) {
      fouten.push(`RIJ_${idx + 1}:${val.fouten.join('|')}`);
      continue;
    }
    rijen.push({ slug, status, waarden: val.genormaliseerd });
  }

  return { rijen, fouten };
}

export function exporteerCmsJson(collectie: CmsCollectie, items: readonly CmsItem[]): string {
  return JSON.stringify(
    {
      collectie: { sleutel: collectie.sleutel, naam: collectie.naam, velden: collectie.velden },
      items: items.map((it) => ({ slug: it.slug, status: it.status, volgorde: it.volgorde, waarden: it.waarden })),
    },
    null,
    2,
  );
}

export function parseerCmsJson(
  jsonTekst: string,
  collectie: CmsCollectie,
): { rijen: Array<{ slug?: string; status?: CmsItemStatus; waarden: Record<string, unknown> }>; fouten: string[] } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonTekst);
  } catch {
    return { rijen: [], fouten: ['JSON_ONGELDIG'] };
  }
  const lijst = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === 'object' && Array.isArray((parsed as { items?: unknown }).items)
      ? (parsed as { items: unknown[] }).items
      : null;
  if (!lijst) return { rijen: [], fouten: ['JSON_GEEN_LIJST'] };

  const rijen: Array<{ slug?: string; status?: CmsItemStatus; waarden: Record<string, unknown> }> = [];
  const fouten: string[] = [];

  for (let i = 0; i < lijst.length; i += 1) {
    const entry = lijst[i];
    if (!entry || typeof entry !== 'object') {
      fouten.push(`ITEM_${i + 1}:ONGELDIG`);
      continue;
    }
    const obj = entry as Record<string, unknown>;
    const waardenInvoer = obj.waarden && typeof obj.waarden === 'object' ? (obj.waarden as Record<string, unknown>) : obj;
    const val = valideerCmsItem(collectie, waardenInvoer);
    if (!val.ok) {
      fouten.push(`ITEM_${i + 1}:${val.fouten.join('|')}`);
      continue;
    }
    rijen.push({
      slug: typeof obj.slug === 'string' ? obj.slug : undefined,
      status: obj.status === 'gepubliceerd' ? 'gepubliceerd' : 'concept',
      waarden: val.genormaliseerd,
    });
  }
  return { rijen, fouten };
}

// ---------------------------------------------------------------------------
// 8 готових вертикалей Wix (uk + nl) з реалістичними початковими записами
// ---------------------------------------------------------------------------
export interface CmsVerticalDef {
  id: CmsVerticalId;
  sleutel: string;
  titel: { uk: string; nl: string };
  omschrijving: { uk: string; nl: string };
  collectieNaam: { uk: string; nl: string };
  velden: (taal: BouwerTaal) => CmsVeld[];
  demoItems: (taal: BouwerTaal) => Array<{ slug: string; status: CmsItemStatus; waarden: Record<string, unknown> }>;
}

const v = (
  sleutel: string,
  label: string,
  soort: CmsVeldSoort,
  extra: Partial<Omit<CmsVeld, 'id' | 'sleutel' | 'label' | 'soort'>> = {},
): CmsVeld => ({
  id: `fld-${sleutel}`,
  sleutel,
  label,
  soort,
  ...extra,
});

export const CMS_VERTICALEN: readonly CmsVerticalDef[] = [
  {
    id: 'winkel',
    sleutel: 'winkel_producten',
    titel: { uk: 'Магазин і каталог', nl: 'Winkel & productcatalogus' },
    omschrijving: {
      uk: 'Товари з ціною, залишком на складі, категоріями, фото та описом.',
      nl: 'Producten met prijs, voorraad, categorieën, foto en omschrijving.',
    },
    collectieNaam: { uk: 'Товари магазину', nl: 'Winkelproducten' },
    velden: (t) => [
      v('titel', t === 'uk' ? 'Назва товару' : 'Productnaam', 'tekst', { verplicht: true }),
      v('prijs', t === 'uk' ? 'Ціна' : 'Prijs', 'prijs', { verplicht: true, valuta: 'EUR' }),
      v('categorie', t === 'uk' ? 'Категорія' : 'Categorie', 'keuze', { opties: ['keramiek', 'decor', 'cadeau', 'nieuw'] }),
      v('op_voorraad', t === 'uk' ? 'В наявності' : 'Op voorraad', 'boolean', { standaard: true }),
      v('voorraad', t === 'uk' ? 'Кількість' : 'Voorraad', 'getal', { min: 0 }),
      v('afbeelding', t === 'uk' ? 'Фото' : 'Afbeelding', 'afbeelding'),
      v('beschrijving', t === 'uk' ? 'Опис' : 'Omschrijving', 'rijk_tekst'),
      v('link', t === 'uk' ? 'Посилання' : 'Productlink', 'url'),
    ],
    demoItems: (t) => [
      {
        slug: 'vaas-ochtendlicht',
        status: 'gepubliceerd',
        waarden: {
          titel: t === 'uk' ? 'Керамічна ваза «Ранкове світло»' : 'Keramische vaas «Ochtendlicht»',
          prijs: 48,
          categorie: 'keramiek',
          op_voorraad: true,
          voorraad: 14,
          afbeelding: 'https://images.unsplash.com/photo-1578749556568-bc2c40e68b61?auto=format&fit=crop&w=800&q=80',
          beschrijving: t === 'uk' ? '<p>Ручна робота з матовою глазур’ю.</p>' : '<p>Handgemaakt met matte glazuur.</p>',
          link: '/winkel/vaas-ochtendlicht',
        },
      },
      {
        slug: 'theeset-linnen',
        status: 'gepubliceerd',
        waarden: {
          titel: t === 'uk' ? 'Чайний набір «Льон»' : 'Theeset «Linnen»',
          prijs: 64.5,
          categorie: 'cadeau',
          op_voorraad: true,
          voorraad: 8,
          afbeelding: 'https://images.unsplash.com/photo-1565193566173-7a0ee3dbe261?auto=format&fit=crop&w=800&q=80',
          beschrijving: t === 'uk' ? '<p>Чайник і дві піали для затишних вечорів.</p>' : '<p>Theepot en twee kopjes voor rustige avonden.</p>',
          link: '/winkel/theeset-linnen',
        },
      },
      {
        slug: 'schaal-atelier-concept',
        status: 'concept',
        waarden: {
          titel: t === 'uk' ? 'Декоративна таріль (чернетка)' : 'Decoratieve schaal (concept)',
          prijs: 39,
          categorie: 'decor',
          op_voorraad: false,
          voorraad: 0,
          afbeelding: '',
          beschrijving: t === 'uk' ? '<p>Очікує на фотосесію.</p>' : '<p>Wacht op productfoto.</p>',
          link: '',
        },
      },
    ],
  },
  {
    id: 'afspraken',
    sleutel: 'afspraken_diensten',
    titel: { uk: 'Запис і бронювання', nl: 'Afspraken & diensten' },
    omschrijving: {
      uk: 'Каталог послуг із тривалістю, ціною та закріпленим спеціалістом.',
      nl: 'Dienstencatalogus met duur, tarief en specialist.',
    },
    collectieNaam: { uk: 'Послуги для запису', nl: 'Boekbare diensten' },
    velden: (t) => [
      v('titel', t === 'uk' ? 'Назва послуги' : 'Dienstnaam', 'tekst', { verplicht: true }),
      v('duur_min', t === 'uk' ? 'Тривалість (хв)' : 'Duur (min)', 'getal', { verplicht: true, min: 10, max: 480 }),
      v('prijs', t === 'uk' ? 'Вартість' : 'Tarief', 'prijs', { verplicht: true, valuta: 'EUR' }),
      v('specialist', t === 'uk' ? 'Спеціаліст' : 'Specialist', 'tekst'),
      v('categorie', t === 'uk' ? 'Формат' : 'Formaat', 'keuze', { opties: ['online', 'studio', 'op_locatie'] }),
      v('beschikbaar', t === 'uk' ? 'Доступно для запису' : 'Beschikbaar', 'boolean', { standaard: true }),
      v('beschrijving', t === 'uk' ? 'Деталі послуги' : 'Omschrijving', 'rijk_tekst'),
    ],
    demoItems: (t) => [
      {
        slug: 'kennismaking-30',
        status: 'gepubliceerd',
        waarden: {
          titel: t === 'uk' ? 'Первинна консультація' : 'Kennismakingsgesprek',
          duur_min: 30,
          prijs: 0,
          specialist: 'Олена Коваль',
          categorie: 'online',
          beschikbaar: true,
          beschrijving: t === 'uk' ? '<p>Безкоштовний відеодзвінок для уточнення запиту.</p>' : '<p>Gratis videogesprek om uw wensen te bespreken.</p>',
        },
      },
      {
        slug: 'strategische-sessie-90',
        status: 'gepubliceerd',
        waarden: {
          titel: t === 'uk' ? 'Стратегічна сесія проєкту' : 'Strategische projectsessie',
          duur_min: 90,
          prijs: 120,
          specialist: 'Павло Тарасевич',
          categorie: 'studio',
          beschikbaar: true,
          beschrijving: t === 'uk' ? '<p>Глибокий розбір архітектури та плану запуску.</p>' : '<p>Diepgaande architectuur- en lanceringsplanning.</p>',
        },
      },
    ],
  },
  {
    id: 'blog',
    sleutel: 'blog_artikelen',
    titel: { uk: 'Блог і публікації', nl: 'Blog & artikelen' },
    omschrijving: {
      uk: 'Статті, новини, категорії, автор та дата публікації.',
      nl: 'Artikelen, nieuws, categorieën, auteur en publicatiedatum.',
    },
    collectieNaam: { uk: 'Статті блогу', nl: 'Blogartikelen' },
    velden: (t) => [
      v('titel', t === 'uk' ? 'Заголовок' : 'Titel', 'tekst', { verplicht: true }),
      v('samenvatting', t === 'uk' ? 'Короткий вступ' : 'Samenvatting', 'tekst'),
      v('inhoud', t === 'uk' ? 'Текст статті' : 'Inhoud', 'rijk_tekst', { verplicht: true }),
      v('auteur', t === 'uk' ? 'Автор' : 'Auteur', 'tekst'),
      v('categorie', t === 'uk' ? 'Рубрика' : 'Rubriek', 'keuze', { opties: ['gids', 'nieuws', 'case', 'tips'] }),
      v('gepubliceerd_op', t === 'uk' ? 'Дата публікації' : 'Publicatiedatum', 'datum'),
      v('omslag', t === 'uk' ? 'Обкладинка' : 'Omslagfoto', 'afbeelding'),
      v('uitgelicht', t === 'uk' ? 'Закріпити вгорі' : 'Uitgelicht', 'boolean', { standaard: false }),
    ],
    demoItems: (t) => [
      {
        slug: 'start-met-eigen-site',
        status: 'gepubliceerd',
        waarden: {
          titel: t === 'uk' ? 'Як запустити власний сайт без прив’язки до платформи' : 'Een eigen website lanceren zonder vendor lock-in',
          samenvatting: t === 'uk' ? 'Покроковий план від ідеї до відкритого коду.' : 'Stappenplan van idee tot open export.',
          inhoud: t === 'uk' ? '<p>Відкрита архітектура дозволяє експортувати сайт у ZIP будь-коли.</p>' : '<p>Open architectuur maakt ZIP-export altijd mogelijk.</p>',
          auteur: 'Редакція',
          categorie: 'gids',
          gepubliceerd_op: '2026-12-01',
          omslag: 'https://images.unsplash.com/photo-1499750310107-5fef28a66643?auto=format&fit=crop&w=800&q=80',
          uitgelicht: true,
        },
      },
      {
        slug: 'seo-basis-checklist',
        status: 'gepubliceerd',
        waarden: {
          titel: t === 'uk' ? 'Базовий SEO-чеклист перед публікацією' : 'Basis SEO-checklist vóór lancering',
          samenvatting: t === 'uk' ? 'Заголовки, контраст, alt-тексти й карта сайту.' : 'Koppen, contrast, alt-teksten en sitemap.',
          inhoud: t === 'uk' ? '<p>Перевірте H1, мета-опис і доступність зображень.</p>' : '<p>Controleer H1, metabeschrijving en alt-teksten.</p>',
          auteur: 'Редакція',
          categorie: 'tips',
          gepubliceerd_op: '2026-12-05',
          omslag: '',
          uitgelicht: false,
        },
      },
    ],
  },
  {
    id: 'evenementen',
    sleutel: 'evenementen_agenda',
    titel: { uk: 'Події та афіша', nl: 'Evenementen & agenda' },
    omschrijving: {
      uk: 'Афіша подій із датою, місцем проведення, лімітом місць і реєстрацією.',
      nl: 'Evenementenkalender met datum, locatie, capaciteit en inschrijflink.',
    },
    collectieNaam: { uk: 'Події', nl: 'Evenementen' },
    velden: (t) => [
      v('titel', t === 'uk' ? 'Назва події' : 'Evenement', 'tekst', { verplicht: true }),
      v('datum', t === 'uk' ? 'Дата та час' : 'Datum en tijd', 'datum', { verplicht: true }),
      v('locatie', t === 'uk' ? 'Місце проведення' : 'Locatie', 'tekst', { verplicht: true }),
      v('prijs', t === 'uk' ? 'Квиток' : 'Ticketprijs', 'prijs', { valuta: 'EUR' }),
      v('capaciteit', t === 'uk' ? 'Кількість місць' : 'Capaciteit', 'getal', { min: 1 }),
      v('formaat', t === 'uk' ? 'Формат' : 'Formaat', 'keuze', { opties: ['offline', 'online', 'hybride'] }),
      v('inschrijven_url', t === 'uk' ? 'Посилання на реєстрацію' : 'Inschrijf-URL', 'url'),
      v('beschrijving', t === 'uk' ? 'Програма' : 'Programma', 'rijk_tekst'),
    ],
    demoItems: (t) => [
      {
        slug: 'winter-design-meetup',
        status: 'gepubliceerd',
        waarden: {
          titel: t === 'uk' ? 'Зимовий воркшоп із вебдизайну' : 'Winterworkshop webontwerp',
          datum: '2026-12-20T18:00:00Z',
          locatie: t === 'uk' ? 'Антверпен / Онлайн' : 'Antwerpen / Online',
          prijs: 25,
          capaciteit: 40,
          formaat: 'hybride',
          inschrijven_url: '/contact',
          beschrijving: t === 'uk' ? '<p>Практикум зі створення швидких сайтів.</p>' : '<p>Praktische sessie over snelle websites.</p>',
        },
      },
      {
        slug: 'open-deuren-studio',
        status: 'gepubliceerd',
        waarden: {
          titel: t === 'uk' ? 'День відкритих дверей студії' : 'Open studio dag',
          datum: '2027-01-15T14:00:00Z',
          locatie: t === 'uk' ? 'Київ, вул. Рейтарська, 12' : 'Gent, Studio Zuid',
          prijs: 0,
          capaciteit: 80,
          formaat: 'offline',
          inschrijven_url: '#inschrijven',
          beschrijving: t === 'uk' ? '<p>Знайомство з командою та живі демонстрації.</p>' : '<p>Maak kennis met het team en live demo’s.</p>',
        },
      },
    ],
  },
  {
    id: 'faq',
    sleutel: 'faq_vragen',
    titel: { uk: 'Часті запитання (FAQ)', nl: 'Veelgestelde vragen (FAQ)' },
    omschrijving: {
      uk: 'Структуровані запитання й відповіді з категоріями та порядком показу.',
      nl: 'Gestructureerde vragen en antwoorden met categorieën en volgorde.',
    },
    collectieNaam: { uk: 'Запитання та відповіді', nl: 'Veelgestelde vragen' },
    velden: (t) => [
      v('vraag', t === 'uk' ? 'Запитання' : 'Vraag', 'tekst', { verplicht: true }),
      v('antwoord', t === 'uk' ? 'Відповідь' : 'Antwoord', 'rijk_tekst', { verplicht: true }),
      v('categorie', t === 'uk' ? 'Розділ' : 'Categorie', 'keuze', { opties: ['algemeen', 'betaling', 'levering', 'support'] }),
      v('volgorde', t === 'uk' ? 'Порядок' : 'Volgorde', 'getal', { min: 0 }),
      v('uitgelicht', t === 'uk' ? 'Топ-питання' : 'Uitgelicht', 'boolean', { standaard: false }),
    ],
    demoItems: (t) => [
      {
        slug: 'zip-export-eigendom',
        status: 'gepubliceerd',
        waarden: {
          vraag: t === 'uk' ? 'Чи належить мені вивантажений сайт повністю?' : 'Is de geëxporteerde website volledig mijn eigendom?',
          antwoord: t === 'uk' ? '<p>Так, ZIP-архів містить чистий HTML, CSS і відкритий JSON без залежності від нас.</p>' : '<p>Ja, het ZIP-archief bevat schone HTML, CSS en open JSON zonder platformbinding.</p>',
          categorie: 'algemeen',
          volgorde: 1,
          uitgelicht: true,
        },
      },
      {
        slug: 'meertalige-sites',
        status: 'gepubliceerd',
        waarden: {
          vraag: t === 'uk' ? 'Чи підтримуються українська та нідерландська мови?' : 'Worden Oekraïens en Nederlands ondersteund?',
          antwoord: t === 'uk' ? '<p>Так, обидві мови підтримуються у редакторі, CMS та формах.</p>' : '<p>Ja, beide talen worden volledig ondersteund in editor, CMS en formulieren.</p>',
          categorie: 'support',
          volgorde: 2,
          uitgelicht: false,
        },
      },
    ],
  },
  {
    id: 'portfolio',
    sleutel: 'portfolio_projecten',
    titel: { uk: 'Портфоліо та кейси', nl: 'Portfolio & projecten' },
    omschrijving: {
      uk: 'Виконані проєкти з клієнтом, роком, обкладинкою та результатом.',
      nl: 'Afgeronde projecten met klant, jaar, afbeelding en resultaat.',
    },
    collectieNaam: { uk: 'Кейси портфоліо', nl: 'Portfolioprojecten' },
    velden: (t) => [
      v('titel', t === 'uk' ? 'Назва проєкту' : 'Projectnaam', 'tekst', { verplicht: true }),
      v('klant', t === 'uk' ? 'Клієнт' : 'Klant', 'tekst'),
      v('jaar', t === 'uk' ? 'Рік' : 'Jaar', 'getal', { min: 1990, max: 2100 }),
      v('categorie', t === 'uk' ? 'Напрямок' : 'Discipline', 'keuze', { opties: ['web', 'branding', 'app', 'foto'] }),
      v('omslag', t === 'uk' ? 'Зображення' : 'Omslag', 'afbeelding'),
      v('resultaat', t === 'uk' ? 'Опис і результат' : 'Resultaat', 'rijk_tekst'),
      v('project_url', t === 'uk' ? 'Посилання на кейс' : 'Project-URL', 'url'),
      v('uitgelicht', t === 'uk' ? 'На головну' : 'Uitgelicht', 'boolean', { standaard: true }),
    ],
    demoItems: (t) => [
      {
        slug: 'atelier-noord-rebranding',
        status: 'gepubliceerd',
        waarden: {
          titel: t === 'uk' ? 'Ребрендинг Atelier Noord' : 'Rebranding Atelier Noord',
          klant: 'Atelier Noord BV',
          jaar: 2026,
          categorie: 'branding',
          omslag: 'https://images.unsplash.com/photo-1545235617-9465d2a55698?auto=format&fit=crop&w=800&q=80',
          resultaat: t === 'uk' ? '<p>Зростання онлайн-заявок на 42% за перший квартал.</p>' : '<p>42% meer online aanvragen in het eerste kwartaal.</p>',
          project_url: 'https://example.com/atelier-noord',
          uitgelicht: true,
        },
      },
      {
        slug: 'groen-koffie-webshop',
        status: 'gepubliceerd',
        waarden: {
          titel: t === 'uk' ? 'Вітрина кав’ярні Groen' : 'Etalage voor koffiebar Groen',
          klant: 'Groen Koffie',
          jaar: 2026,
          categorie: 'web',
          omslag: 'https://images.unsplash.com/photo-1509042239860-f550ce710b93?auto=format&fit=crop&w=800&q=80',
          resultaat: t === 'uk' ? '<p>Швидка мобільна вітрина з інтерактивним меню.</p>' : '<p>Snelle mobiele etalage met interactief menu.</p>',
          project_url: 'https://example.com/groen',
          uitgelicht: false,
        },
      },
    ],
  },
  {
    id: 'tarieven',
    sleutel: 'tarieven_plannen',
    titel: { uk: 'Тарифи та плани', nl: 'Tarieven & pakketten' },
    omschrijving: {
      uk: 'Тарифні плани, вартість за місяць/рік, переваги та кнопка замовлення.',
      nl: 'Prijsplannen, maand- of jaartarief, kenmerken en bestelknop.',
    },
    collectieNaam: { uk: 'Тарифні плани', nl: 'Prijsplannen' },
    velden: (t) => [
      v('naam', t === 'uk' ? 'Назва плану' : 'Plannaam', 'tekst', { verplicht: true }),
      v('prijs_maand', t === 'uk' ? 'Ціна' : 'Prijs', 'prijs', { verplicht: true, valuta: 'EUR' }),
      v('periode', t === 'uk' ? 'Період' : 'Periode', 'keuze', { opties: ['maand', 'jaar', 'eenmalig'] }),
      v('populair', t === 'uk' ? 'Рекомендований' : 'Populair', 'boolean', { standaard: false }),
      v('kenmerken', t === 'uk' ? 'Що входить' : 'Kenmerken', 'rijk_tekst'),
      v('cta_url', t === 'uk' ? 'Посилання кнопки' : 'Bestel-URL', 'url'),
      v('volgorde', t === 'uk' ? 'Порядок' : 'Volgorde', 'getal', { min: 1 }),
    ],
    demoItems: (t) => [
      {
        slug: 'plan-start',
        status: 'gepubliceerd',
        waarden: {
          naam: t === 'uk' ? 'Старт' : 'Start',
          prijs_maand: 19,
          periode: 'maand',
          populair: false,
          kenmerken: t === 'uk' ? '<p>До 5 сторінок, форми та базове SEO.</p>' : '<p>Tot 5 pagina’s, formulieren en basis-SEO.</p>',
          cta_url: '#bestellen-start',
          volgorde: 1,
        },
      },
      {
        slug: 'plan-groei',
        status: 'gepubliceerd',
        waarden: {
          naam: t === 'uk' ? 'Зростання' : 'Groei',
          prijs_maand: 49,
          periode: 'maand',
          populair: true,
          kenmerken: t === 'uk' ? '<p>Необмежені колекції CMS, ШІ-майстер та пріоритетна підтримка.</p>' : '<p>Onbeperkte CMS-collecties, AI-assistent en voorrang.</p>',
          cta_url: '#bestellen-groei',
          volgorde: 2,
        },
      },
    ],
  },
  {
    id: 'donaties',
    sleutel: 'donaties_campagnes',
    titel: { uk: 'Збори та пожертви', nl: 'Donaties & campagnes' },
    omschrijving: {
      uk: 'Збори коштів із цільовою сумою, прогресом, кінцевою датою та описом.',
      nl: 'Inzamelacties met doelbedrag, voortgang, einddatum en omschrijving.',
    },
    collectieNaam: { uk: 'Кампанії зборів', nl: 'Donatiecampagnes' },
    velden: (t) => [
      v('titel', t === 'uk' ? 'Назва збору' : 'Campagnenaam', 'tekst', { verplicht: true }),
      v('doel_bedrag', t === 'uk' ? 'Цільова сума' : 'Doelbedrag', 'prijs', { verplicht: true, valuta: 'EUR' }),
      v('opgehaald_bedrag', t === 'uk' ? 'Зібрано' : 'Opgehaald', 'prijs', { valuta: 'EUR', standaard: 0 }),
      v('einddatum', t === 'uk' ? 'Дата завершення' : 'Einddatum', 'datum'),
      v('categorie', t === 'uk' ? 'Напрямок' : 'Categorie', 'keuze', { opties: ['gemeenschap', 'cultuur', 'hulp', 'onderwijs'] }),
      v('actief', t === 'uk' ? 'Активний збір' : 'Actief', 'boolean', { standaard: true }),
      v('beschrijving', t === 'uk' ? 'Історія збору' : 'Omschrijving', 'rijk_tekst'),
      v('afbeelding', t === 'uk' ? 'Фото кампанії' : 'Campagnefoto', 'afbeelding'),
    ],
    demoItems: (t) => [
      {
        slug: 'bibliotheek-kinderen',
        status: 'gepubliceerd',
        waarden: {
          titel: t === 'uk' ? 'Українська бібліотека для дітей' : 'Oekraïense kinderbibliotheek',
          doel_bedrag: 2500,
          opgehaald_bedrag: 1680,
          einddatum: '2027-03-01',
          categorie: 'onderwijs',
          actief: true,
          beschrijving: t === 'uk' ? '<p>Закупівля книжок та організація читацького клубу.</p>' : '<p>Aankoop van boeken en leesclub voor kinderen.</p>',
          afbeelding: 'https://images.unsplash.com/photo-1512820790803-83ca734da794?auto=format&fit=crop&w=800&q=80',
        },
      },
      {
        slug: 'muziekruimte-buurt',
        status: 'gepubliceerd',
        waarden: {
          titel: t === 'uk' ? 'Музичний простір громади' : 'Muziekruimte voor de buurt',
          doel_bedrag: 4000,
          opgehaald_bedrag: 950,
          einddatum: '2027-04-15',
          categorie: 'cultuur',
          actief: true,
          beschrijving: t === 'uk' ? '<p>Інструменти та безкоштовні заняття для підлітків.</p>' : '<p>Instrumenten en gratis lessen voor jongeren.</p>',
          afbeelding: '',
        },
      },
    ],
  },
];

export function vindVerticalDef(verticalId: CmsVerticalId): CmsVerticalDef | undefined {
  return CMS_VERTICALEN.find((x) => x.id === verticalId);
}

export function bouwVerticalCollectieEnItems(
  verticalId: CmsVerticalId,
  siteId: string,
  taal: BouwerTaal = 'uk',
): { collectie: CmsCollectie; items: CmsItem[] } {
  const def = vindVerticalDef(verticalId);
  if (!def) {
    throw new Error(`ONBEKENDE_VERTICAL:${verticalId}`);
  }
  const nu = new Date().toISOString();
  const collectieId = maakId('col');
  const collectie: CmsCollectie = {
    id: collectieId,
    siteId,
    sleutel: def.sleutel,
    naam: def.collectieNaam[taal],
    omschrijving: def.omschrijving[taal],
    verticalId: def.id,
    velden: def.velden(taal),
    rechten: { ...STANDAARD_CMS_RECHTEN },
    versie: 1,
    aangemaaktOp: nu,
    bijgewerktOp: nu,
  };
  const ruwe = def.demoItems(taal);
  const items: CmsItem[] = ruwe.map((r, idx) => {
    const val = valideerCmsItem(collectie, r.waarden);
    const waarden = val.genormaliseerd;
    return {
      id: maakId('item'),
      collectieId,
      siteId,
      slug: r.slug,
      status: r.status,
      waarden,
      gepubliceerdeWaarden: r.status === 'gepubliceerd' ? { ...waarden } : null,
      volgorde: idx + 1,
      versie: 1,
      aangemaaktOp: nu,
      bijgewerktOp: nu,
      gepubliceerdOp: r.status === 'gepubliceerd' ? nu : null,
    };
  });
  return { collectie, items };
}

// ---------------------------------------------------------------------------
// Wix Form Schemas v4 Engine
// ---------------------------------------------------------------------------
export const FORMULIER_VELD_SOORTEN_V4 = [
  'TEXT_INPUT',
  'TEXT_AREA',
  'EMAIL',
  'PHONE',
  'URL',
  'NUMBER',
  'RATING_1_5',
  'DATE',
  'TIME',
  'DROPDOWN',
  'RADIO_GROUP',
  'CHECKBOX_GROUP',
  'GDPR_CONSENT',
] as const;

export type FormulierVeldSoortV4 = (typeof FORMULIER_VELD_SOORTEN_V4)[number];

export const FORMULIER_VELD_LABELS_V4: Record<FormulierVeldSoortV4, { uk: string; nl: string }> = {
  TEXT_INPUT: { uk: 'Короткий текст', nl: 'Korte tekst' },
  TEXT_AREA: { uk: 'Багаторядковий текст', nl: 'Tekstvak' },
  EMAIL: { uk: 'Ел. пошта', nl: 'E-mailadres' },
  PHONE: { uk: 'Телефон', nl: 'Telefoonnummer' },
  URL: { uk: 'Вебпосилання', nl: 'Website-URL' },
  NUMBER: { uk: 'Число', nl: 'Getal' },
  RATING_1_5: { uk: 'Оцінка 1–5', nl: 'Beoordeling 1–5' },
  DATE: { uk: 'Дата', nl: 'Datum' },
  TIME: { uk: 'Час', nl: 'Tijd' },
  DROPDOWN: { uk: 'Випадний список', nl: 'Keuzelijst (dropdown)' },
  RADIO_GROUP: { uk: 'Один вибір (Radio)', nl: 'Keuzerondjes (radio)' },
  CHECKBOX_GROUP: { uk: 'Кілька варіантів', nl: 'Selectievakjes' },
  GDPR_CONSENT: { uk: 'Згода GDPR', nl: 'GDPR-toestemming' },
};

export type ContactMappingVeld =
  | 'geen'
  | 'naam'
  | 'voornaam'
  | 'achternaam'
  | 'email'
  | 'telefoon'
  | 'bedrijf'
  | 'notitie';

export interface FormulierVeldOptieV4 {
  waarde: string;
  label: string;
}

export type FormulierConditieOperator = 'eq' | 'neq' | 'contains' | 'not_empty' | 'empty' | 'gt' | 'lt';

export interface FormulierConditieRegel {
  veldSleutel: string;
  op: FormulierConditieOperator;
  waarde?: string;
}

export interface FormulierVoorwaardelijkeLogica {
  modus: 'alle' | 'een';
  regels: FormulierConditieRegel[];
}

export interface FormulierVeldV4 {
  id: string;
  sleutel: string;
  soort: FormulierVeldSoortV4;
  label: string;
  placeholder?: string;
  helptekst?: string;
  verplicht?: boolean;
  stapId?: string;
  kolomBreedte?: number;
  voorwaardelijkeLogica?: FormulierVoorwaardelijkeLogica;
  opties?: FormulierVeldOptieV4[];
  min?: number;
  max?: number;
  minLengte?: number;
  maxLengte?: number;
  patroon?: string;
  contactMapping?: ContactMappingVeld;
  gdprTekst?: string;
}

export interface FormulierStapV4 {
  id: string;
  titel: string;
  omschrijving?: string;
}

export interface FormulierInstellingenV4 {
  knopTekst: string;
  succesBericht: string;
  doorstuurUrl?: string;
  honeypotVeld?: string;
  crmSync?: boolean;
  dubbeleInzendingMelding?: string;
}

export interface SiteFormulierSchema {
  id: string;
  siteId: string;
  sleutel: string;
  titel: string;
  omschrijving: string;
  schemaVersie: 4;
  velden: FormulierVeldV4[];
  stappen: FormulierStapV4[];
  instellingen: FormulierInstellingenV4;
  actief: boolean;
  versie: number;
  aangemaaktOp?: string;
  bijgewerktOp?: string;
}

export interface FormulierInzending {
  id: string;
  formulierId: string;
  siteId: string;
  status: 'nieuw' | 'gelezen' | 'afgehandeld' | 'spam';
  isTestModus?: boolean;
  waarden: Record<string, unknown>;
  contact: {
    naam?: string;
    email?: string;
    telefoon?: string;
    bedrijf?: string;
    notitie?: string;
  };
  bronPad: string;
  klantId?: string;
  klantHref?: string;
  meldingEventId?: string;
  meldingHref?: string;
  aangemaaktOp: string;
  bijgewerktOp?: string;
}

export function standaardFormulierSchema(siteId: string, taal: BouwerTaal = 'uk'): SiteFormulierSchema {
  const uk = taal === 'uk';
  const nu = new Date().toISOString();
  return {
    id: maakId('frm'),
    siteId,
    sleutel: 'contact_v4',
    titel: uk ? 'Форма зворотного зв’язку' : 'Contactformulier',
    omschrijving: uk ? 'Заявка з автоматичною передачею контакту в CRM.' : 'Aanvraag met automatische CRM-koppeling.',
    schemaVersie: 4,
    stappen: [
      { id: 'stap-1', titel: uk ? 'Контактні дані' : 'Contactgegevens' },
      { id: 'stap-2', titel: uk ? 'Деталі звернення' : 'Bericht & toestemming' },
    ],
    velden: [
      { id: 'fv-naam', sleutel: 'naam', soort: 'TEXT_INPUT', label: uk ? 'Ім’я та прізвище' : 'Naam', verplicht: true, stapId: 'stap-1', contactMapping: 'naam' },
      { id: 'fv-email', sleutel: 'email', soort: 'EMAIL', label: uk ? 'Електронна пошта' : 'E-mailadres', verplicht: true, stapId: 'stap-1', contactMapping: 'email' },
      { id: 'fv-tel', sleutel: 'telefoon', soort: 'PHONE', label: uk ? 'Телефон' : 'Telefoon', verplicht: false, stapId: 'stap-1', contactMapping: 'telefoon' },
      { id: 'fv-bericht', sleutel: 'bericht', soort: 'TEXT_AREA', label: uk ? 'Повідомлення' : 'Bericht', verplicht: true, stapId: 'stap-2', contactMapping: 'notitie', maxLengte: 4000 },
      { id: 'fv-gdpr', sleutel: 'gdpr', soort: 'GDPR_CONSENT', label: uk ? 'Згода на обробку даних' : 'Privacytoestemming', verplicht: true, stapId: 'stap-2', gdprTekst: uk ? 'Погоджуюся на обробку вказаних контактних даних.' : 'Ik ga akkoord met de verwerking van mijn gegevens.' },
    ],
    instellingen: {
      knopTekst: uk ? 'Надіслати заявку' : 'Aanvraag verzenden',
      succesBericht: uk ? 'Дякуємо! Вашу заявку отримано.' : 'Bedankt! Uw aanvraag is ontvangen.',
      honeypotVeld: '__hp_website',
      crmSync: true,
    },
    actief: true,
    versie: 1,
    aangemaaktOp: nu,
    bijgewerktOp: nu,
  };
}

export function valideerFormulierSchema(form: Partial<SiteFormulierSchema>): { ok: boolean; fouten: string[] } {
  const fouten: string[] = [];
  if (!form || typeof form !== 'object') return { ok: false, fouten: ['FORMULIER_ONGELDIG'] };
  if (!SLEUTEL_RE.test(String(form.sleutel || ''))) fouten.push(`FORMULIER_SLEUTEL_ONGELDIG:${String(form.sleutel || '')}`);
  if (!String(form.titel || '').trim()) fouten.push('FORMULIER_TITEL_ONTBREEKT');
  if (!Array.isArray(form.velden) || form.velden.length === 0) {
    fouten.push('FORMULIER_VELDEN_ONTBREKEN');
    return { ok: false, fouten };
  }
  const gezieneSleutels = new Set<string>();
  for (const v of form.velden) {
    if (!VELD_SLEUTEL_RE.test(String(v.sleutel || ''))) {
      fouten.push(`VELD_SLEUTEL_ONGELDIG:${String(v.sleutel || '')}`);
    } else if (gezieneSleutels.has(v.sleutel)) {
      fouten.push(`DUBBEL_VELD:${v.sleutel}`);
    } else {
      gezieneSleutels.add(v.sleutel);
    }
    if (!FORMULIER_VELD_SOORTEN_V4.includes(v.soort)) fouten.push(`VELD_SOORT_ONGELDIG:${v.sleutel}`);
    if (!String(v.label || '').trim()) fouten.push(`VELD_LABEL_ONTBREEKT:${v.sleutel}`);
    if ((v.soort === 'DROPDOWN' || v.soort === 'RADIO_GROUP' || v.soort === 'CHECKBOX_GROUP') && (!Array.isArray(v.opties) || v.opties.length === 0)) {
      fouten.push(`OPTIES_ONTBREKEN:${v.sleutel}`);
    }
    if (v.patroon) {
      if (v.patroon.length > 250) {
        fouten.push(`PATROON_TE_LANG:${v.sleutel}`);
      } else {
        try {
          new RegExp(v.patroon);
        } catch {
          fouten.push(`PATROON_ONGELDIG:${v.sleutel}`);
        }
      }
    }
  }
  if (form.instellingen?.doorstuurUrl) {
    const raw = form.instellingen.doorstuurUrl.trim();
    if (raw && veiligeHref(raw) === '#' && raw !== '#') {
      fouten.push('ONVEILIGE_DOORSTUUR_URL');
    }
  }
  return { ok: fouten.length === 0, fouten };
}

export function controleerHoneypot(
  invoer: Record<string, unknown>,
  honeypotVeld = '__hp_website',
): { schoon: boolean; getriggerdVeld?: string } {
  if (!invoer || typeof invoer !== 'object') return { schoon: true };
  const kandidaten = [honeypotVeld || '__hp_website', '__hp_website', 'hp_field'];
  for (const k of kandidaten) {
    if (k in invoer) {
      const val = String(invoer[k] ?? '').trim();
      if (val.length > 0) return { schoon: false, getriggerdVeld: k };
    }
  }
  return { schoon: true };
}

export function extraheerContactUitInzending(
  form: SiteFormulierSchema,
  waarden: Record<string, unknown>,
): FormulierInzending['contact'] {
  const contact: FormulierInzending['contact'] = {};
  let voornaam = '';
  let achternaam = '';
  const notities: string[] = [];

  for (const veld of form.velden) {
    const map = veld.contactMapping;
    if (!map || map === 'geen') continue;
    const raw = waarden[veld.sleutel];
    if (isLeegWaarde(raw)) continue;
    const str = Array.isArray(raw) ? raw.join(', ') : String(raw).trim();
    if (!str) continue;

    if (map === 'naam' && !contact.naam) contact.naam = str.slice(0, 180);
    else if (map === 'voornaam') voornaam = str.slice(0, 90);
    else if (map === 'achternaam') achternaam = str.slice(0, 90);
    else if (map === 'email' && !contact.email) contact.email = str.toLowerCase().slice(0, 180);
    else if (map === 'telefoon' && !contact.telefoon) contact.telefoon = str.slice(0, 60);
    else if (map === 'bedrijf' && !contact.bedrijf) contact.bedrijf = str.slice(0, 180);
    else if (map === 'notitie') notities.push(`${veld.label}: ${str}`);
  }

  if (!contact.naam && (voornaam || achternaam)) {
    contact.naam = [voornaam, achternaam].filter(Boolean).join(' ').trim();
  }
  if (notities.length > 0) {
    contact.notitie = notities.join('\n').slice(0, 2000);
  }
  return contact;
}

export function evalueerFormulierVeldZichtbaarheid(
  veld: FormulierVeldV4,
  waarden: Record<string, unknown>,
): boolean {
  const logica = veld.voorwaardelijkeLogica;
  if (!logica || !Array.isArray(logica.regels) || logica.regels.length === 0) {
    return true;
  }
  const checkRegel = (r: FormulierConditieRegel): boolean => {
    const raw = waarden[r.veldSleutel];
    const str = Array.isArray(raw) ? raw.join(',') : String(raw ?? '').trim();
    const doel = String(r.waarde ?? '').trim();
    switch (r.op) {
      case 'eq':
        return str.toLowerCase() === doel.toLowerCase();
      case 'neq':
        return str.toLowerCase() !== doel.toLowerCase();
      case 'contains':
        return str.toLowerCase().includes(doel.toLowerCase());
      case 'not_empty':
        return str.length > 0 && str !== 'false';
      case 'empty':
        return str.length === 0 || str === 'false';
      case 'gt':
        return Number(str) > Number(doel);
      case 'lt':
        return Number(str) < Number(doel);
      default:
        return true;
    }
  };
  return logica.modus === 'een' ? logica.regels.some(checkRegel) : logica.regels.every(checkRegel);
}

export function evalueerFormulierVoorwaarden(
  form: SiteFormulierSchema,
  waarden: Record<string, unknown>,
): Record<string, boolean> {
  const kaart: Record<string, boolean> = {};
  for (const v of form.velden) {
    kaart[v.sleutel] = evalueerFormulierVeldZichtbaarheid(v, waarden);
  }
  return kaart;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export function valideerFormulierInzending(
  form: SiteFormulierSchema,
  rawInvoer: Record<string, unknown>,
): {
  ok: boolean;
  fouten: Array<{ veld: string; code: string; bericht: string }>;
  genormaliseerd: Record<string, unknown>;
  contact: FormulierInzending['contact'];
  isSpam: boolean;
} {
  const invoer = rawInvoer && typeof rawInvoer === 'object' ? rawInvoer : {};
  const hp = controleerHoneypot(invoer, form.instellingen?.honeypotVeld);
  if (!hp.schoon) {
    return {
      ok: false,
      fouten: [{ veld: hp.getriggerdVeld || '__hp_website', code: 'HONEYPOT_GETRIGGERD', bericht: 'Автоматичне заповнення відхилено / Geautomatiseerde inzending geweigerd' }],
      genormaliseerd: {},
      contact: {},
      isSpam: true,
    };
  }

  const zichtbaarKaart = evalueerFormulierVoorwaarden(form, invoer);
  const fouten: Array<{ veld: string; code: string; bericht: string }> = [];
  const genormaliseerd: Record<string, unknown> = {};

  for (const veld of form.velden) {
    const zichtbaar = zichtbaarKaart[veld.sleutel] !== false;
    const raw = invoer[veld.sleutel];
    if (!zichtbaar) {
      genormaliseerd[veld.sleutel] = veld.soort === 'CHECKBOX_GROUP' ? [] : veld.soort === 'GDPR_CONSENT' ? false : null;
      continue;
    }
    if (veld.soort === 'GDPR_CONSENT') {
      const akkoord = raw === true || raw === 'true' || raw === '1' || raw === 'on' || raw === 'ja';
      if (veld.verplicht && !akkoord) {
        fouten.push({ veld: veld.sleutel, code: 'GDPR_VEREIST', bericht: `${veld.label}: обов’язкова згода / toestemming vereist` });
      }
      genormaliseerd[veld.sleutel] = akkoord;
      continue;
    }

    if (isLeegWaarde(raw)) {
      if (veld.verplicht) {
        fouten.push({ veld: veld.sleutel, code: 'VERPLICHT', bericht: `${veld.label}: обов’язкове поле / verplicht veld` });
      }
      genormaliseerd[veld.sleutel] = veld.soort === 'CHECKBOX_GROUP' ? [] : null;
      continue;
    }

    switch (veld.soort) {
      case 'TEXT_INPUT':
      case 'TEXT_AREA': {
        const s = String(raw).replace(CTRL_RE, '').trim();
        if (veld.minLengte !== undefined && s.length < veld.minLengte) {
          fouten.push({ veld: veld.sleutel, code: 'TE_KORT', bericht: `${veld.label}: мін. ${veld.minLengte}` });
        }
        if (veld.maxLengte !== undefined && s.length > veld.maxLengte) {
          fouten.push({ veld: veld.sleutel, code: 'TE_LANG', bericht: `${veld.label}: макс. ${veld.maxLengte}` });
        }
        if (veld.patroon) {
          try {
            if (!new RegExp(veld.patroon).test(s)) {
              fouten.push({ veld: veld.sleutel, code: 'PATROON', bericht: `${veld.label}: невідповідний формат / ongeldig formaat` });
            }
          } catch {
            /* ігноруємо некоректний regex у налаштуванні поля */
          }
        }
        genormaliseerd[veld.sleutel] = s.slice(0, veld.soort === 'TEXT_AREA' ? 12_000 : 1000);
        break;
      }
      case 'EMAIL': {
        const s = String(raw).trim().toLowerCase();
        if (!EMAIL_RE.test(s) || s.length > 254) {
          fouten.push({ veld: veld.sleutel, code: 'ONGELDIG_EMAIL', bericht: `${veld.label}: некоректна пошта / ongeldig e-mailadres` });
        } else {
          genormaliseerd[veld.sleutel] = s;
        }
        break;
      }
      case 'PHONE': {
        const s = String(raw).replace(CTRL_RE, '').trim();
        const cijfers = s.replace(/\D/g, '');
        if (cijfers.length < 6 || cijfers.length > 20 || !/^[+\d\s().-]+$/.test(s)) {
          fouten.push({ veld: veld.sleutel, code: 'ONGELDIG_TELEFOON', bericht: `${veld.label}: некоректний номер / ongeldig telefoonnummer` });
        } else {
          genormaliseerd[veld.sleutel] = s;
        }
        break;
      }
      case 'URL': {
        const orig = String(raw).trim();
        const veilig = veiligeHref(orig);
        if (!/^https?:\/\//i.test(veilig)) {
          fouten.push({ veld: veld.sleutel, code: 'ONGELDIGE_URL', bericht: `${veld.label}: потрібне http(s):// посилання / http(s):// URL vereist` });
        } else {
          genormaliseerd[veld.sleutel] = veilig;
        }
        break;
      }
      case 'NUMBER': {
        const num = typeof raw === 'number' ? raw : Number(String(raw).replace(/,/g, '.').trim());
        if (!Number.isFinite(num)) {
          fouten.push({ veld: veld.sleutel, code: 'ONGELDIG_GETAL', bericht: `${veld.label}: потрібне число / getal vereist` });
        } else {
          if (veld.min !== undefined && num < veld.min) fouten.push({ veld: veld.sleutel, code: 'TE_KLEIN', bericht: `${veld.label}: min ${veld.min}` });
          if (veld.max !== undefined && num > veld.max) fouten.push({ veld: veld.sleutel, code: 'TE_GROOT', bericht: `${veld.label}: max ${veld.max}` });
          genormaliseerd[veld.sleutel] = num;
        }
        break;
      }
      case 'RATING_1_5': {
        const num = typeof raw === 'number' ? raw : Number(String(raw).trim());
        if (!Number.isInteger(num) || num < 1 || num > 5) {
          fouten.push({ veld: veld.sleutel, code: 'ONGELDIGE_BEOORDELING', bericht: `${veld.label}: оцінка від 1 до 5 / beoordeling 1–5` });
        } else {
          genormaliseerd[veld.sleutel] = num;
        }
        break;
      }
      case 'DATE': {
        const s = String(raw).trim();
        const ms = Date.parse(s);
        const geldigVorm = /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/.test(s);
        if (!geldigVorm || Number.isNaN(ms)) {
          fouten.push({ veld: veld.sleutel, code: 'ONGELDIGE_DATUM', bericht: `${veld.label}: некоректна дата / ongeldige datum` });
        } else {
          genormaliseerd[veld.sleutel] = s;
        }
        break;
      }
      case 'TIME': {
        const s = String(raw).trim();
        if (!TIME_RE.test(s)) {
          fouten.push({ veld: veld.sleutel, code: 'ONGELDIGE_TIJD', bericht: `${veld.label}: формат ЧЧ:ХХ / formaat UU:MM` });
        } else {
          genormaliseerd[veld.sleutel] = s;
        }
        break;
      }
      case 'DROPDOWN':
      case 'RADIO_GROUP': {
        const s = String(raw).trim();
        const geldig = !veld.opties?.length || veld.opties.some((o) => o.waarde === s);
        if (!geldig) {
          fouten.push({ veld: veld.sleutel, code: 'ONGELDIGE_OPTIE', bericht: `${veld.label}: невідомий варіант / ongeldige optie` });
        } else {
          genormaliseerd[veld.sleutel] = s;
        }
        break;
      }
      case 'CHECKBOX_GROUP': {
        const lijst = Array.isArray(raw)
          ? raw.map((x) => String(x).trim()).filter(Boolean)
          : String(raw).split(/[;,]/).map((x) => x.trim()).filter(Boolean);
        const toegestaan = new Set((veld.opties || []).map((o) => o.waarde));
        const ongeldig = veld.opties?.length ? lijst.some((x) => !toegestaan.has(x)) : false;
        if (ongeldig) {
          fouten.push({ veld: veld.sleutel, code: 'ONGELDIGE_OPTIE', bericht: `${veld.label}: неприпустимий варіант / ongeldige optie` });
        } else if (veld.verplicht && lijst.length === 0) {
          fouten.push({ veld: veld.sleutel, code: 'VERPLICHT', bericht: `${veld.label}: виберіть хоча б один варіант / kies minstens één optie` });
        } else {
          genormaliseerd[veld.sleutel] = [...new Set(lijst)];
        }
        break;
      }
    }
  }

  const contact = extraheerContactUitInzending(form, genormaliseerd);
  return { ok: fouten.length === 0, fouten, genormaliseerd, contact, isSpam: false };
}

export function exporteerInzendingenCsv(form: SiteFormulierSchema, inzendingen: readonly FormulierInzending[]): string {
  const koppen = ['id', 'status', 'aangemaaktOp', 'bronPad', 'contactNaam', 'contactEmail', 'contactTelefoon', ...form.velden.map((v) => v.sleutel)];
  const regels: string[] = [koppen.map(veiligCsvCel).join(',')];
  for (const inz of inzendingen) {
    const rij = [
      veiligCsvCel(inz.id),
      veiligCsvCel(inz.status),
      veiligCsvCel(inz.aangemaaktOp),
      veiligCsvCel(inz.bronPad),
      veiligCsvCel(inz.contact?.naam ?? ''),
      veiligCsvCel(inz.contact?.email ?? ''),
      veiligCsvCel(inz.contact?.telefoon ?? ''),
      ...form.velden.map((v) => veiligCsvCel(inz.waarden[v.sleutel])),
    ];
    regels.push(rij.join(','));
  }
  return `${regels.join('\n')}\n`;
}

// ---------------------------------------------------------------------------
// Чисті статичні HTML-рендерери для репітерів CMS і форм Schemas v4
// ---------------------------------------------------------------------------
export function renderCmsRepeaterHtml(
  binding: CmsRepeaterBinding,
  collectie: CmsCollectie,
  items: readonly CmsItem[],
  opties: { taal?: BouwerTaal; thema?: SiteThemaTokens } = {},
): string {
  const taal = opties.taal ?? 'uk';
  const alleenPub = binding.alleenGepubliceerd !== false;
  const { items: gefilterd } = filterEnSorteerCmsItems(items, {
    alleenGepubliceerd: alleenPub,
    gebruikGepubliceerdeWaarden: alleenPub,
    filter: binding.filter,
    sorteer: binding.sorteer,
    limiet: Math.max(1, Math.min(200, binding.limiet ?? 24)),
  });

  const titelKop = binding.titel ? `<h3 class="sb-cms-kop">${escHtml(binding.titel)}</h3>` : '';
  if (gefilterd.length === 0) {
    const leeg = binding.leegTekst || (taal === 'uk' ? 'Поки що немає опублікованих записів.' : 'Nog geen gepubliceerde items.');
    return `<section class="sb-cms-repeater" data-collectie="${escHtml(collectie.sleutel)}">${titelKop}<p class="sb-cms-leeg">${escHtml(leeg)}</p></section>`;
  }

  const m = binding.veldMapping;
  const prijsVeldDef = m.prijsVeld ? collectie.velden.find((f) => f.sleutel === m.prijsVeld) : undefined;
  const valuta = prijsVeldDef?.valuta || 'EUR';

  if (binding.indeling === 'tabel') {
    const zichtbareVelden = collectie.velden.slice(0, 6);
    const ths = zichtbareVelden.map((f) => `<th>${escHtml(f.label)}</th>`).join('');
    const trs = gefilterd
      .map((it) => {
        const tds = zichtbareVelden
          .map((f) => {
            const val = it.waarden[f.sleutel];
            if (f.soort === 'rijk_tekst' || f.soort === 'richText') {
              const rijk = val === null || val === undefined || val === '' ? '' : sanitiseerRijkTekst(val);
              return `<td>${rijk || '—'}</td>`;
            }
            if (f.soort === 'afbeelding' || f.soort === 'mediaRef') {
              const s = veiligeAfbeeldingSrc(val);
              return `<td>${s ? `<img src="${escHtml(s)}" alt="${escHtml(f.label)}" loading="lazy" style="width:48px;height:48px;object-fit:cover;border-radius:6px" />` : '—'}</td>`;
            }
            if (f.soort === 'gallery' && Array.isArray(val)) {
              const eerste = veiligeAfbeeldingSrc(val[0]);
              return `<td>${eerste ? `<img src="${escHtml(eerste)}" alt="${escHtml(f.label)}" loading="lazy" style="width:48px;height:48px;object-fit:cover;border-radius:6px" />` : '—'}</td>`;
            }
            if (f.soort === 'json' && val && typeof val === 'object') {
              return `<td><code>${escHtml(JSON.stringify(val))}</code></td>`;
            }
            return `<td>${escHtml(Array.isArray(val) ? val.join(', ') : val ?? '—')}</td>`;
          })
          .join('');
        return `<tr>${tds}</tr>`;
      })
      .join('');
    return `<section class="sb-cms-repeater sb-cms-tabel-wrap" data-collectie="${escHtml(collectie.sleutel)}">${titelKop}<table class="sb-cms-tabel"><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table></section>`;
  }

  const kol = Math.max(1, Math.min(4, binding.kolommen ?? (binding.indeling === 'lijst' ? 1 : 3)));
  const gridStyle = binding.indeling === 'lijst'
    ? 'display:grid;grid-template-columns:1fr;gap:14px'
    : `display:grid;grid-template-columns:repeat(${kol},minmax(0,1fr));gap:18px`;

  const kaarten = gefilterd
    .map((it) => {
      const titel = m.titelVeld ? it.waarden[m.titelVeld] : it.waarden.titel ?? it.waarden.naam ?? it.waarden.vraag ?? it.slug;
      const subtekst = m.subtekstVeld ? it.waarden[m.subtekstVeld] : it.waarden.samenvatting ?? it.waarden.beschrijving ?? it.waarden.antwoord ?? '';
      const imgRaw = m.afbeeldingVeld ? it.waarden[m.afbeeldingVeld] : it.waarden.afbeelding ?? it.waarden.omslag;
      const imgSrc = veiligeAfbeeldingSrc(imgRaw);
      const prijsVal = m.prijsVeld ? it.waarden[m.prijsVeld] : it.waarden.prijs ?? it.waarden.prijs_maand;
      const datumVal = m.datumVeld ? it.waarden[m.datumVeld] : it.waarden.datum ?? it.waarden.gepubliceerd_op;
      const badgeVal = m.badgeVeld ? it.waarden[m.badgeVeld] : it.waarden.categorie;
      const urlRaw = m.urlVeld ? it.waarden[m.urlVeld] : it.waarden.link ?? it.waarden.project_url ?? it.waarden.cta_url;
      const href = urlRaw ? veiligeHref(urlRaw) : '';

      const titelStr = titel !== null && titel !== undefined ? String(titel) : '';
      const imgHtml = imgSrc
        ? `<img class="sb-cms-img" src="${escHtml(imgSrc)}" alt="${escHtml(titelStr)}" loading="lazy" style="width:100%;height:180px;object-fit:cover;border-radius:8px" />`
        : '';
      const badgeHtml = badgeVal !== null && badgeVal !== undefined && badgeVal !== ''
        ? `<span class="sb-cms-badge">${escHtml(badgeVal)}</span>`
        : '';
      const prijsHtml = prijsVal !== null && prijsVal !== undefined && prijsVal !== ''
        ? `<strong class="sb-cms-prijs">${escHtml(prijsVal)} ${escHtml(valuta)}</strong>`
        : '';
      const datumHtml = datumVal !== null && datumVal !== undefined && datumVal !== ''
        ? `<time class="sb-cms-datum">${escHtml(datumVal)}</time>`
        : '';
      const subHtml = subtekst !== null && subtekst !== undefined && subtekst !== ''
        ? `<div class="sb-cms-tekst">${typeof subtekst === 'string' && subtekst.includes('<') ? sanitiseerRijkTekst(subtekst) : escHtml(subtekst)}</div>`
        : '';
      const linkHtml = href && href !== '#'
        ? `<a class="sb-cms-link" href="${escHtml(href)}">${escHtml(taal === 'uk' ? 'Детальніше' : 'Meer info')}</a>`
        : '';

      return `<article class="sb-cms-kaart" data-item-id="${escHtml(it.id)}">${imgHtml}${badgeHtml}<h4 class="sb-cms-titel">${escHtml(titelStr)}</h4>${datumHtml}${subHtml}${prijsHtml}${linkHtml}</article>`;
    })
    .join('');

  const accent = isVeiligeKleur(opties.thema?.primair) ? ` style="--sb-cms-pri:${escHtml(opties.thema!.primair)}"` : '';
  return `<section class="sb-cms-repeater sb-cms-${escHtml(binding.indeling)}" data-collectie="${escHtml(collectie.sleutel)}"${accent}>${titelKop}<div class="sb-cms-rooster" style="${gridStyle}">${kaarten}</div></section>`;
}

function renderVeldV4Html(veld: FormulierVeldV4, formulierId: string): string {
  const req = veld.verplicht ? ' required aria-required="true"' : '';
  const inputId = `sb-f-${escHtml(formulierId)}-${escHtml(veld.sleutel)}`;
  const foutId = `${inputId}-fout`;
  const helpId = veld.helptekst ? `${inputId}-help` : '';
  const describedBy = helpId ? `${helpId} ${foutId}` : foutId;
  const ariaAttrs = ` aria-invalid="false" aria-describedby="${describedBy}"`;
  const naam = escHtml(veld.sleutel);
  const ph = veld.placeholder ? ` placeholder="${escHtml(veld.placeholder)}"` : '';
  const help = veld.helptekst ? `<small id="${helpId}" class="sb-form-help">${escHtml(veld.helptekst)}</small>` : '';
  const foutSpan = `<span id="${foutId}" class="sb-form-fout" role="alert"></span>`;
  const kol = Math.min(12, Math.max(1, Math.round(veld.kolomBreedte ?? 12)));
  const kolStyle = ` style="grid-column:span ${kol}"`;
  const condAttr = veld.voorwaardelijkeLogica?.regels?.length
    ? ` data-conditie="${escHtml(JSON.stringify(veld.voorwaardelijkeLogica))}"`
    : '';
  const wrapAttr = ` data-veld-sleutel="${naam}" data-kolom="${kol}"${kolStyle}${condAttr}`;

  switch (veld.soort) {
    case 'TEXT_INPUT':
      return `<label class="sb-form-veld sb-kol-${kol}" for="${inputId}"${wrapAttr}><span>${escHtml(veld.label)}${veld.verplicht ? ' *' : ''}</span><input id="${inputId}" name="${naam}" type="text"${ph}${req}${ariaAttrs} />${help}${foutSpan}</label>`;
    case 'TEXT_AREA':
      return `<label class="sb-form-veld sb-kol-${kol}" for="${inputId}"${wrapAttr}><span>${escHtml(veld.label)}${veld.verplicht ? ' *' : ''}</span><textarea id="${inputId}" name="${naam}" rows="4"${ph}${req}${ariaAttrs}></textarea>${help}${foutSpan}</label>`;
    case 'EMAIL':
      return `<label class="sb-form-veld sb-kol-${kol}" for="${inputId}"${wrapAttr}><span>${escHtml(veld.label)}${veld.verplicht ? ' *' : ''}</span><input id="${inputId}" name="${naam}" type="email"${ph}${req}${ariaAttrs} />${help}${foutSpan}</label>`;
    case 'PHONE':
      return `<label class="sb-form-veld sb-kol-${kol}" for="${inputId}"${wrapAttr}><span>${escHtml(veld.label)}${veld.verplicht ? ' *' : ''}</span><input id="${inputId}" name="${naam}" type="tel"${ph}${req}${ariaAttrs} />${help}${foutSpan}</label>`;
    case 'URL':
      return `<label class="sb-form-veld sb-kol-${kol}" for="${inputId}"${wrapAttr}><span>${escHtml(veld.label)}${veld.verplicht ? ' *' : ''}</span><input id="${inputId}" name="${naam}" type="url"${ph}${req}${ariaAttrs} />${help}${foutSpan}</label>`;
    case 'NUMBER': {
      const minA = veld.min !== undefined && Number.isFinite(veld.min) ? ` min="${veld.min}"` : '';
      const maxA = veld.max !== undefined && Number.isFinite(veld.max) ? ` max="${veld.max}"` : '';
      return `<label class="sb-form-veld sb-kol-${kol}" for="${inputId}"${wrapAttr}><span>${escHtml(veld.label)}${veld.verplicht ? ' *' : ''}</span><input id="${inputId}" name="${naam}" type="number"${minA}${maxA}${ph}${req}${ariaAttrs} />${help}${foutSpan}</label>`;
    }
    case 'RATING_1_5': {
      const sterren = [1, 2, 3, 4, 5]
        .map((n) => `<label class="sb-form-optie"><input type="radio" name="${naam}" value="${n}"${req} /><span>${n} ★</span></label>`)
        .join('');
      return `<fieldset class="sb-form-groep sb-kol-${kol}"${wrapAttr} aria-describedby="${describedBy}"><legend>${escHtml(veld.label)}${veld.verplicht ? ' *' : ''}</legend><div class="sb-form-rating">${sterren}</div>${help}${foutSpan}</fieldset>`;
    }
    case 'DATE':
      return `<label class="sb-form-veld sb-kol-${kol}" for="${inputId}"${wrapAttr}><span>${escHtml(veld.label)}${veld.verplicht ? ' *' : ''}</span><input id="${inputId}" name="${naam}" type="date"${req}${ariaAttrs} />${help}${foutSpan}</label>`;
    case 'TIME':
      return `<label class="sb-form-veld sb-kol-${kol}" for="${inputId}"${wrapAttr}><span>${escHtml(veld.label)}${veld.verplicht ? ' *' : ''}</span><input id="${inputId}" name="${naam}" type="time"${req}${ariaAttrs} />${help}${foutSpan}</label>`;
    case 'DROPDOWN': {
      const opts = (veld.opties || [])
        .map((o) => `<option value="${escHtml(o.waarde)}">${escHtml(o.label)}</option>`)
        .join('');
      return `<label class="sb-form-veld sb-kol-${kol}" for="${inputId}"${wrapAttr}><span>${escHtml(veld.label)}${veld.verplicht ? ' *' : ''}</span><select id="${inputId}" name="${naam}"${req}${ariaAttrs}><option value="">—</option>${opts}</select>${help}${foutSpan}</label>`;
    }
    case 'RADIO_GROUP': {
      const opts = (veld.opties || [])
        .map((o) => `<label class="sb-form-optie"><input type="radio" name="${naam}" value="${escHtml(o.waarde)}"${req} /><span>${escHtml(o.label)}</span></label>`)
        .join('');
      return `<fieldset class="sb-form-groep sb-kol-${kol}"${wrapAttr} aria-describedby="${describedBy}"><legend>${escHtml(veld.label)}${veld.verplicht ? ' *' : ''}</legend>${opts}${help}${foutSpan}</fieldset>`;
    }
    case 'CHECKBOX_GROUP': {
      const opts = (veld.opties || [])
        .map((o) => `<label class="sb-form-optie"><input type="checkbox" name="${naam}" value="${escHtml(o.waarde)}" /><span>${escHtml(o.label)}</span></label>`)
        .join('');
      return `<fieldset class="sb-form-groep sb-kol-${kol}"${wrapAttr} aria-describedby="${describedBy}"><legend>${escHtml(veld.label)}${veld.verplicht ? ' *' : ''}</legend>${opts}${help}${foutSpan}</fieldset>`;
    }
    case 'GDPR_CONSENT':
      return `<label class="sb-form-gdpr sb-kol-${kol}" for="${inputId}"${wrapAttr}><input id="${inputId}" name="${naam}" type="checkbox" value="true"${req}${ariaAttrs} /><span>${escHtml(veld.gdprTekst || veld.label)}${veld.verplicht ? ' *' : ''}</span>${foutSpan}</label>`;
  }
}

export function renderFormulierV4Html(
  form: SiteFormulierSchema,
  opties: { taal?: BouwerTaal; actieUrl?: string; siteSlug?: string; isTestModus?: boolean } = {},
): string {
  const taal = opties.taal ?? 'uk';
  const actie = opties.actieUrl ? veiligeHref(opties.actieUrl) : '/api/vitrine/inzending';
  const hpNaam = form.instellingen?.honeypotVeld || '__hp_website';
  const hpHtml = `<div class="sb-hp-veld" aria-hidden="true" style="position:absolute;left:-9999px;width:1px;height:1px;overflow:hidden"><label>Website<input type="text" name="${escHtml(hpNaam)}" tabindex="-1" autocomplete="off" /></label></div>`;
  const hiddenSite = opties.siteSlug ? `<input type="hidden" name="siteSlug" value="${escHtml(opties.siteSlug)}" />` : '';
  const hiddenForm = `<input type="hidden" name="formulierId" value="${escHtml(form.id)}" /><input type="hidden" name="formulierSleutel" value="${escHtml(form.sleutel)}" />`;
  const rasterStyle = `<style>.sb-form-grid{display:grid;grid-template-columns:repeat(12,minmax(0,1fr));gap:12px}.sb-form-fout{color:#b91c1c;font-size:12px;min-height:1em}.sb-form-status{font-size:13px}@media(max-width:560px){.sb-form-grid>*{grid-column:1/-1}}</style>`;

  let bodyHtml = '';
  if (form.stappen.length > 0) {
    const perStap = form.stappen.map((stap, idx) => {
      const stapVelden = form.velden.filter((f) => f.stapId === stap.id || (idx === 0 && !f.stapId));
      if (stapVelden.length === 0) return '';
      return `<fieldset class="sb-form-stap" data-stap-id="${escHtml(stap.id)}" data-stap-index="${idx}"><legend>${escHtml(stap.titel)}</legend>${stap.omschrijving ? `<p class="sb-form-stap-tekst">${escHtml(stap.omschrijving)}</p>` : ''}<div class="sb-form-grid">${stapVelden.map((f) => renderVeldV4Html(f, form.id)).join('')}</div></fieldset>`;
    });
    const overig = form.velden.filter((f) => f.stapId && !form.stappen.some((s) => s.id === f.stapId));
    bodyHtml = perStap.join('') + (overig.length ? `<div class="sb-form-grid">${overig.map((f) => renderVeldV4Html(f, form.id)).join('')}</div>` : '');
  } else {
    bodyHtml = `<div class="sb-form-grid">${form.velden.map((f) => renderVeldV4Html(f, form.id)).join('')}</div>`;
  }

  const knop = form.instellingen?.knopTekst || (taal === 'uk' ? 'Надіслати' : 'Verzenden');
  const beschrijving = form.omschrijving ? `<p class="sb-form-beschr">${escHtml(form.omschrijving)}</p>` : '';
  const statusRegion = `<div class="sb-form-status" role="status" aria-live="polite"></div>`;
  const testAttr = opties.isTestModus ? ' data-test-modus="true"' : '';

  return `${rasterStyle}<form class="sb-form-v4" method="post" action="${escHtml(actie)}" data-form-id="${escHtml(form.id)}" data-schema-versie="4"${testAttr}><h3 class="sb-form-titel">${escHtml(form.titel)}</h3>${beschrijving}${hiddenSite}${hiddenForm}${hpHtml}${bodyHtml}${statusRegion}<button type="submit" class="sb-knop sb-form-submit">${escHtml(knop)}</button></form>`;
}

/** Визначає динамічний маршрут /{collection}/{slug} серед колекцій і записів CMS. */
export function resolveerDynamischeCmsRoute(
  pad: string,
  collecties: readonly CmsCollectie[],
  items: readonly CmsItem[],
  opties: { inclusiefConcept?: boolean; ingelogd?: boolean; isEigenaar?: boolean } = {},
): { collectie: CmsCollectie; item: CmsItem } | null {
  const schoonPad = String(pad || '').split('?')[0].replace(/^\/+|\/+$/g, '');
  if (!schoonPad) return null;
  const delen = schoonPad.split('/').filter(Boolean);
  if (delen.length !== 2) return null;
  const colSleutel = decodeURIComponent(delen[0]).trim().toLowerCase();
  const itemSlug = decodeURIComponent(delen[1]).trim().toLowerCase();
  if (!colSleutel || !itemSlug) return null;

  const collectie = collecties.find((c) => c.sleutel.toLowerCase() === colSleutel);
  if (!collectie) return null;
  if (!opties.inclusiefConcept && !magCmsCollectieLezen(collectie.rechten, opties)) return null;

  const item = items.find(
    (it) =>
      it.collectieId === collectie.id
      && it.slug.toLowerCase() === itemSlug
      && (opties.inclusiefConcept || it.status === 'gepubliceerd'),
  );
  if (!item) return null;
  if (!opties.inclusiefConcept) {
    const toegestaan = filterCmsItemsOpToegang([item], collectie.rechten, opties);
    if (toegestaan.length === 0) return null;
  }
  return { collectie, item };
}

/** Рендерить чисту HTML5-сторінку окремого запису CMS для маршруту /{collection}/{slug} без inline <script>. */
export function renderCmsDetailHtml(
  doc: SiteDocument,
  collectie: CmsCollectie,
  item: CmsItem,
  opties: { basisPad?: string; inclusiefConcept?: boolean } = {},
): string {
  const taal: BouwerTaal = doc.site.taal === 'nl' ? 'nl' : 'uk';
  const thema = doc.site.thema;
  const waarden = !opties.inclusiefConcept && item.gepubliceerdeWaarden
    ? item.gepubliceerdeWaarden
    : item.waarden;
  const titel = String(waarden.titel ?? waarden.naam ?? waarden.vraag ?? item.slug);
  const basis = opties.basisPad ? opties.basisPad.replace(/\/+$/, '') : '';
  const terugHref = basis || '/';

  const veldenHtml = collectie.velden
    .map((f) => {
      const val = waarden[f.sleutel];
      if (val === null || val === undefined || val === '') return '';
      if (f.soort === 'rijk_tekst' || f.soort === 'richText') {
        return `<div class="sb-cms-detail-veld"><strong>${escHtml(f.label)}</strong><div class="sb-cms-detail-rijk">${sanitiseerRijkTekst(val)}</div></div>`;
      }
      if (f.soort === 'afbeelding' || f.soort === 'mediaRef') {
        const s = veiligeAfbeeldingSrc(val);
        return s ? `<figure class="sb-cms-detail-media"><img src="${escHtml(s)}" alt="${escHtml(titel)}" loading="lazy" style="max-width:100%;border-radius:10px" /></figure>` : '';
      }
      if (f.soort === 'url') {
        const href = veiligeHref(val);
        return href && href !== '#'
          ? `<div class="sb-cms-detail-veld"><strong>${escHtml(f.label)}</strong><p><a href="${escHtml(href)}">${escHtml(href)}</a></p></div>`
          : '';
      }
      return `<div class="sb-cms-detail-veld"><strong>${escHtml(f.label)}</strong><p>${escHtml(Array.isArray(val) ? val.join(', ') : val)}</p></div>`;
    })
    .filter(Boolean)
    .join('\n');

  return `<!DOCTYPE html>
<html lang="${taal}">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escHtml(titel)} — ${escHtml(doc.site.titel)}</title>
<style>:root{--sb-bg:${escHtml(thema.achtergrond)};--sb-surf:${escHtml(thema.oppervlak)};--sb-fg:${escHtml(thema.tekst)};--sb-pri:${escHtml(thema.primair)};--sb-line:${escHtml(thema.rand)};--sb-r:${thema.straalPx}px}*{box-sizing:border-box}body{margin:0;background:var(--sb-bg);color:var(--sb-fg);font-family:${thema.tekstLettertype};line-height:1.6}.sb-cms-detail-wrap{max-width:860px;margin:0 auto;padding:32px 20px;display:grid;gap:18px}.sb-cms-detail-kaart{background:var(--sb-surf);border:1px solid var(--sb-line);border-radius:var(--sb-r);padding:24px;display:grid;gap:14px}.sb-cms-detail-veld strong{display:block;font-size:12px;opacity:.7;text-transform:uppercase}.sb-cms-detail-veld p{margin:4px 0 0}.sb-cms-terug{color:var(--sb-pri);text-decoration:none;font-weight:600}</style>
</head>
<body>
<main class="sb-cms-detail-wrap">
  <nav><a class="sb-cms-terug" href="${escHtml(terugHref)}">&larr; ${escHtml(doc.site.titel)}</a> / <span>${escHtml(collectie.naam)}</span></nav>
  <article class="sb-cms-detail-kaart" data-collectie="${escHtml(collectie.sleutel)}" data-slug="${escHtml(item.slug)}">
    <h1>${escHtml(titel)}</h1>
    ${veldenHtml}
  </article>
</main>
</body>
</html>`;
}
