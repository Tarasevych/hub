// SITEBOUWER-008 — канонічна модель живого візуального редагування нашого існуючого сайту Mijn Ruimte (HostSiteOntwerp vNext).
// Чистий модуль (без node-імпортів, без DOM, без Array.prototype.at, без String.prototype.replaceAll, без імпорту прапорців).
import {
  SITEBOUWER_LIMIETEN,
  isVeiligeKleur,
  maakId,
  normaliseerSlug,
  valideerPagina,
  veiligeHref,
  type BouwerApparaat,
  type BouwerTaal,
  type ElementStijl,
  type SitePagina,
  type SiteSectie,
  type SiteThemaTokens,
} from './sitebouwer-model';
import {
  merkSysteemNaarThema,
  themaNaarMerkSysteem,
  type MerkSysteemTokens,
} from './sitebouwer-merk';
import {
  SECTIE_SJABLONEN,
  maakNieuwElement,
  maakSectieVanSjabloon,
  themaVoor,
} from './sitebouwer-sjablonen';

export const HOST_SITE_SCHEMA = 'sitebouwer-host-v1' as const;
export const HOST_OMGEVING_HOOFD = 'hoofd' as const;

export type HostSlotPlaats = 'boven-held' | 'onder-held' | 'boven-inhoud' | 'onder-inhoud' | 'voet';

export const HOST_SLOT_VOLGORDE: readonly HostSlotPlaats[] = [
  'boven-held',
  'onder-held',
  'boven-inhoud',
  'onder-inhoud',
  'voet',
] as const;

export const HOST_SLOT_LABELS: Record<HostSlotPlaats, { uk: string; nl: string }> = {
  'boven-held': { uk: 'Над головною шапкою', nl: 'Boven de heldensectie' },
  'onder-held': { uk: 'Одразу під шапкою', nl: 'Direct onder de heldensectie' },
  'boven-inhoud': { uk: 'Над основним вмістом сторінки', nl: 'Boven de pagina-inhoud' },
  'onder-inhoud': { uk: 'Під основним вмістом сторінки', nl: 'Onder de pagina-inhoud' },
  'voet': { uk: 'У нижньому колонтитулі сторінки', nl: 'Onderaan de pagina' },
};

export interface HostElementOverride {
  /** Стабільний шлях/селектор елемента у живому DOM (#root без [data-sb-host-ui]). */
  sleutel: string;
  /** Людинозрозуміла мітка для панелей «Шари» та «Правки». */
  label?: string;
  /** Замінений текст (застосовується лише до безпечних текстових вузлів). */
  tekst?: string;
  /** Замінене посилання (лише для посилань/кнопок). */
  href?: string;
  /** Візуальні стилі, зсуви перетягування (x/y -> translate) та розміри. */
  stijl?: Partial<ElementStijl>;
  /** Приховати елемент для всіх пристроїв. */
  verborgen?: boolean;
  /** Приховати елемент на конкретних пристроях. */
  verborgenOp?: BouwerApparaat[];
  /** Тимчасово призупинити правку без її видалення (використовується в інспекторі шарів). */
  uitgeschakeld?: boolean;
  /** Область застосування правки: поточна сторінка або глобально. */
  scope?: 'pagina' | 'globaal';
  /** Порядок у flex/grid-контейнері (CSS order). */
  volgorde?: number;
}

export interface HostInvoegSectie {
  id: string;
  plaats: HostSlotPlaats;
  volgorde: number;
  sectie: SiteSectie;
}

export interface HostPaginaOntwerp {
  paginaSleutel: string;
  elementen: Record<string, HostElementOverride>;
  secties: HostInvoegSectie[];
}

export interface HostSiteOntwerp {
  schema: typeof HOST_SITE_SCHEMA;
  omgevingSleutel: string;
  versie: number;
  status: 'concept' | 'gepubliceerd';
  thema: Partial<SiteThemaTokens>;
  merkSysteem?: MerkSysteemTokens;
  paginas: Record<string, HostPaginaOntwerp>;
  aangepastePaginas: SitePagina[];
}

export interface HostRevisieInfo {
  id: string;
  ontwerpId: string;
  bron: 'handmatig' | 'ai' | 'publicatie' | 'reset';
  omschrijving: string;
  auteurId: string;
  aangemaaktOp: string;
}

const SLOTS_GELDIG = new Set<HostSlotPlaats>(['boven-held', 'onder-held', 'boven-inhoud', 'onder-inhoud', 'voet']);
const SLEUTEL_RE = /^[a-z0-9:_-]{2,80}$/i;
const MAX_OVERRIDES_PER_PAGINA = 300;
const MAX_INVOEG_SECTIES_PER_PAGINA = 25;
const MAX_AANGEPASTE_PAGINAS = 25;

export function maakLeegHostOntwerp(omgevingSleutel: string = HOST_OMGEVING_HOOFD): HostSiteOntwerp {
  return {
    schema: HOST_SITE_SCHEMA,
    omgevingSleutel,
    versie: 1,
    status: 'concept',
    thema: {},
    paginas: {},
    aangepastePaginas: [],
  };
}

export function normaliseerHostPaginaSleutel(raw: string): string {
  const schoon = String(raw || 'globaal')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9:_-]+/g, '-')
    .slice(0, 80);
  return SLEUTEL_RE.test(schoon) ? schoon : 'globaal';
}

export function haalHostPagina(ontwerp: HostSiteOntwerp, paginaSleutel: string): HostPaginaOntwerp {
  const sl = normaliseerHostPaginaSleutel(paginaSleutel);
  return ontwerp.paginas[sl] ?? { paginaSleutel: sl, elementen: {}, secties: [] };
}

export function pasHostElementOverrideToe(
  ontwerp: HostSiteOntwerp,
  paginaSleutel: string,
  override: HostElementOverride,
): HostSiteOntwerp {
  const sl = normaliseerHostPaginaSleutel(paginaSleutel);
  const pag = haalHostPagina(ontwerp, sl);
  const bestaand = pag.elementen[override.sleutel];
  const samengevoegd: HostElementOverride = {
    ...bestaand,
    ...override,
    stijl: override.stijl ? { ...(bestaand?.stijl ?? {}), ...override.stijl } : bestaand?.stijl,
  };
  return {
    ...ontwerp,
    paginas: {
      ...ontwerp.paginas,
      [sl]: {
        ...pag,
        elementen: {
          ...pag.elementen,
          [override.sleutel]: samengevoegd,
        },
      },
    },
  };
}

export function verwijderHostElementOverride(
  ontwerp: HostSiteOntwerp,
  paginaSleutel: string,
  sleutel: string,
): HostSiteOntwerp {
  const sl = normaliseerHostPaginaSleutel(paginaSleutel);
  const pag = ontwerp.paginas[sl];
  if (!pag || !pag.elementen[sleutel]) return ontwerp;
  const nieuwEl = { ...pag.elementen };
  delete nieuwEl[sleutel];
  return {
    ...ontwerp,
    paginas: {
      ...ontwerp.paginas,
      [sl]: { ...pag, elementen: nieuwEl },
    },
  };
}

export function voegHostSectieToe(
  ontwerp: HostSiteOntwerp,
  paginaSleutel: string,
  plaats: HostSlotPlaats,
  sectie: SiteSectie,
): HostSiteOntwerp {
  const sl = normaliseerHostPaginaSleutel(paginaSleutel);
  const pag = haalHostPagina(ontwerp, sl);
  const opPlaats = pag.secties.filter((s) => s.plaats === plaats);
  const maxVolg = opPlaats.reduce((m, s) => Math.max(m, s.volgorde), -1);
  const nieuw: HostInvoegSectie = {
    id: sectie.id,
    plaats,
    volgorde: maxVolg + 1,
    sectie,
  };
  return {
    ...ontwerp,
    paginas: {
      ...ontwerp.paginas,
      [sl]: {
        ...pag,
        secties: [...pag.secties, nieuw],
      },
    },
  };
}

export function updateHostSectie(
  ontwerp: HostSiteOntwerp,
  paginaSleutel: string,
  sectieId: string,
  updater: (s: SiteSectie) => SiteSectie,
): HostSiteOntwerp {
  const sl = normaliseerHostPaginaSleutel(paginaSleutel);
  const pag = ontwerp.paginas[sl];
  if (!pag) return ontwerp;
  return {
    ...ontwerp,
    paginas: {
      ...ontwerp.paginas,
      [sl]: {
        ...pag,
        secties: pag.secties.map((invoeg) => (invoeg.id === sectieId || invoeg.sectie.id === sectieId
          ? { ...invoeg, sectie: updater(invoeg.sectie) }
          : invoeg)),
      },
    },
  };
}

export function verwijderHostSectie(
  ontwerp: HostSiteOntwerp,
  paginaSleutel: string,
  sectieId: string,
): HostSiteOntwerp {
  const sl = normaliseerHostPaginaSleutel(paginaSleutel);
  const pag = ontwerp.paginas[sl];
  if (!pag) return ontwerp;
  return {
    ...ontwerp,
    paginas: {
      ...ontwerp.paginas,
      [sl]: {
        ...pag,
        secties: pag.secties.filter((s) => s.id !== sectieId && s.sectie.id !== sectieId),
      },
    },
  };
}

export function verplaatsHostSectie(
  ontwerp: HostSiteOntwerp,
  paginaSleutel: string,
  sectieId: string,
  richting: -1 | 1,
): HostSiteOntwerp {
  const sl = normaliseerHostPaginaSleutel(paginaSleutel);
  const pag = ontwerp.paginas[sl];
  if (!pag) return ontwerp;
  const doel = pag.secties.find((s) => s.id === sectieId || s.sectie.id === sectieId);
  if (!doel) return ontwerp;
  const dezelfdePlaats = pag.secties
    .filter((s) => s.plaats === doel.plaats)
    .sort((a, b) => a.volgorde - b.volgorde);
  const idx = dezelfdePlaats.findIndex((s) => s.id === doel.id);
  const nieuwIdx = idx + richting;
  if (idx < 0 || nieuwIdx < 0 || nieuwIdx >= dezelfdePlaats.length) return ontwerp;
  const herschikt = [...dezelfdePlaats];
  const [item] = herschikt.splice(idx, 1);
  herschikt.splice(nieuwIdx, 0, item);
  const volgMap = new Map(herschikt.map((s, i) => [s.id, i]));
  return {
    ...ontwerp,
    paginas: {
      ...ontwerp.paginas,
      [sl]: {
        ...pag,
        secties: pag.secties.map((s) => (volgMap.has(s.id) ? { ...s, volgorde: volgMap.get(s.id)! } : s)),
      },
    },
  };
}

export function herstelHostPagina(ontwerp: HostSiteOntwerp, paginaSleutel: string): HostSiteOntwerp {
  const sl = normaliseerHostPaginaSleutel(paginaSleutel);
  if (!ontwerp.paginas[sl]) return ontwerp;
  const kopie = { ...ontwerp.paginas };
  delete kopie[sl];
  return {
    ...ontwerp,
    paginas: kopie,
  };
}

/** Будує нормалізований ключ сторінки для будь-якої служби й вкладки Mijn Ruimte. */
export function maakHostPaginaSleutel(dienst: string, tab?: string): string {
  const d = String(dienst || 'hub').trim().toLowerCase() || 'hub';
  const t = String(tab || 'overview').trim().toLowerCase() || 'overview';
  return normaliseerHostPaginaSleutel(`${d}:${t}`);
}

/** Вмикає або тимчасово приховує правку елемента без видалення її зі списку «Правки». */
export function schakelHostOverrideUit(
  ontwerp: HostSiteOntwerp,
  paginaSleutel: string,
  sleutel: string,
  uitgeschakeld?: boolean,
): HostSiteOntwerp {
  const sl = normaliseerHostPaginaSleutel(paginaSleutel);
  const pag = ontwerp.paginas[sl];
  const bestaand = pag?.elementen[sleutel];
  if (!pag || !bestaand) return ontwerp;
  const volgendeUit = uitgeschakeld !== undefined ? uitgeschakeld : !bestaand.uitgeschakeld;
  return pasHostElementOverrideToe(ontwerp, sl, {
    ...bestaand,
    uitgeschakeld: volgendeUit,
  });
}

/** Переносить вставлену секцію в інший слот сторінки зі збереженням порядку. */
export function verplaatsHostSectieNaarPlaats(
  ontwerp: HostSiteOntwerp,
  paginaSleutel: string,
  sectieId: string,
  nieuwePlaats: HostSlotPlaats,
): HostSiteOntwerp {
  if (!SLOTS_GELDIG.has(nieuwePlaats)) return ontwerp;
  const sl = normaliseerHostPaginaSleutel(paginaSleutel);
  const pag = ontwerp.paginas[sl];
  if (!pag) return ontwerp;
  const doel = pag.secties.find((s) => s.id === sectieId || s.sectie.id === sectieId);
  if (!doel || doel.plaats === nieuwePlaats) return ontwerp;
  const maxVolg = pag.secties
    .filter((s) => s.plaats === nieuwePlaats)
    .reduce((m, s) => Math.max(m, s.volgorde), -1);
  return {
    ...ontwerp,
    paginas: {
      ...ontwerp.paginas,
      [sl]: {
        ...pag,
        secties: pag.secties.map((s) => (s.id === doel.id ? { ...s, plaats: nieuwePlaats, volgorde: maxVolg + 1 } : s)),
      },
    },
  };
}

/** Рахує кількість змінених елементів, прихованих вузлів та вставлених секцій для інспектора шарів. */
export function telHostWijzigingen(ontwerp: HostSiteOntwerp, paginaSleutel?: string): {
  elementen: number;
  verborgen: number;
  uitgeschakeld: number;
  secties: number;
  paginaTotaal: number;
  allePaginasTotaal: number;
  aangepastePaginas: number;
} {
  let elementen = 0;
  let verborgen = 0;
  let uitgeschakeld = 0;
  let secties = 0;
  let allePaginasTotaal = 0;

  for (const pag of Object.values(ontwerp.paginas || {})) {
    const els = Object.values(pag?.elementen || {});
    const secs = Array.isArray(pag?.secties) ? pag.secties : [];
    allePaginasTotaal += els.length + secs.length;
  }

  if (paginaSleutel) {
    const pag = haalHostPagina(ontwerp, paginaSleutel);
    const els = Object.values(pag.elementen);
    elementen = els.length;
    verborgen = els.filter((e) => Boolean(e.verborgen)).length;
    uitgeschakeld = els.filter((e) => Boolean(e.uitgeschakeld)).length;
    secties = pag.secties.length;
  } else {
    for (const pag of Object.values(ontwerp.paginas || {})) {
      const els = Object.values(pag?.elementen || {});
      elementen += els.length;
      verborgen += els.filter((e) => Boolean(e.verborgen)).length;
      uitgeschakeld += els.filter((e) => Boolean(e.uitgeschakeld)).length;
      secties += Array.isArray(pag?.secties) ? pag.secties.length : 0;
    }
  }

  return {
    elementen,
    verborgen,
    uitgeschakeld,
    secties,
    paginaTotaal: elementen + secties,
    allePaginasTotaal,
    aangepastePaginas: Array.isArray(ontwerp.aangepastePaginas) ? ontwerp.aangepastePaginas.length : 0,
  };
}

export type HostSectieCategorie = 'alles' | 'held' | 'inhoud' | 'formulieren' | 'blog_cms' | 'aanbod';

export interface HostVnextSectiePreset {
  id: string;
  categorie: Exclude<HostSectieCategorie, 'alles'>;
  titel: { uk: string; nl: string };
  beschrijving: { uk: string; nl: string };
  maak: (taal: BouwerTaal, thema: SiteThemaTokens) => SiteSectie;
}

const CATEGORIE_VOOR_SJABLOON: Record<string, Exclude<HostSectieCategorie, 'alles'>> = {
  'kop-nav': 'held',
  'held-modern': 'held',
  'cta-banner': 'held',
  'voet-master': 'held',
  'contact-formulier': 'formulieren',
  'afspraken-blok': 'formulieren',
  'cms-showcase': 'blog_cms',
  'tarieven-drie': 'aanbod',
  'galerij-raster': 'inhoud',
  'voordelen-drie': 'inhoud',
  'over-ons': 'inhoud',
  'ervaringen': 'inhoud',
  'veelgestelde-vragen': 'inhoud',
  'team-rooster': 'inhoud',
  'statistieken': 'inhoud',
  'stappenplan': 'inhoud',
};

const EXTRA_VNEXT_SECTIES: readonly HostVnextSectiePreset[] = [
  {
    id: 'blog-overzicht',
    categorie: 'blog_cms',
    titel: { uk: 'Стрічка блогу та статті (vNext)', nl: 'Blogoverzicht & artikelen (vNext)' },
    beschrijving: { uk: 'Публікації блогу з рубриками, часом читання та кнопкою переходу.', nl: 'Blogberichten met rubrieken, leestijd en leesknop.' },
    maak: (taal, thema) => ({
      id: maakId('sec'),
      naam: taal === 'uk' ? 'Стрічка блогу' : 'Blogberichten',
      semantiek: 'section',
      categorie: 'blog',
      indeling: 'kolom',
      maxBreedtePx: 1140,
      minHoogtePx: 260,
      paddingY: 48,
      paddingX: 28,
      gapPx: 18,
      achtergrond: thema.achtergrond,
      tekstKleur: thema.tekst,
      kinderen: [
        {
          id: maakId('el'),
          soort: 'kop',
          niveau: 2,
          tekst: taal === 'uk' ? 'Свіжі статті та нотатки' : 'Recente artikelen',
          stijl: { groottePx: 28, gewicht: 700, tekstKleur: thema.tekst },
        },
        {
          id: maakId('el'),
          soort: 'blog-lijst',
          naam: taal === 'uk' ? 'Стрічка публікацій' : 'Artikelenlijst',
          tekst: taal === 'uk' ? 'Журнал і оновлення' : 'Nieuws & verhalen',
          items: [
            {
              id: maakId('post'),
              titel: taal === 'uk' ? 'Як запустити проєкт без сторонніх трекерів' : 'Een website lanceren zonder externe trackers',
              tekst: taal === 'uk' ? 'Практичний чеклист приватності й швидкодії для команди · 4 хв читання' : 'Praktische checklist voor privacy en snelheid · 4 min leestijd',
            },
            {
              id: maakId('post'),
              titel: taal === 'uk' ? 'Гнучкі кольори бренду та контраст WCAG 2.2' : 'Flexibele merkkleuren en WCAG 2.2-contrast',
              tekst: taal === 'uk' ? 'Чому автоматичний підбір відтінків економить години верстки · 3 хв читання' : 'Waarom automatische tinten ontwerpuren besparen · 3 min leestijd',
            },
          ],
          stijl: { achtergrond: thema.oppervlak, tekstKleur: thema.tekst, randKleur: thema.rand, straalPx: thema.straalPx, paddingPx: 18 },
        },
      ],
    }),
  },
  {
    id: 'faq-accordeon',
    categorie: 'inhoud',
    titel: { uk: 'Інтерактивний акордеон FAQ (vNext)', nl: 'Interactieve FAQ-accordeon (vNext)' },
    beschrijving: { uk: 'Згортані запитання та відповіді без зайвого навантаження.', nl: 'Uitklapbare vragen en antwoorden met heldere structuur.' },
    maak: (taal, thema) => ({
      id: maakId('sec'),
      naam: taal === 'uk' ? 'Акордеон FAQ' : 'FAQ-accordeon',
      semantiek: 'section',
      categorie: 'faq',
      indeling: 'kolom',
      maxBreedtePx: 980,
      minHoogtePx: 220,
      paddingY: 44,
      paddingX: 28,
      gapPx: 16,
      achtergrond: thema.oppervlak,
      tekstKleur: thema.tekst,
      kinderen: [
        {
          id: maakId('el'),
          soort: 'kop',
          niveau: 2,
          tekst: taal === 'uk' ? 'Питання та відповіді' : 'Vragen en antwoorden',
          stijl: { groottePx: 26, gewicht: 700, tekstKleur: thema.tekst },
        },
        {
          id: maakId('el'),
          soort: 'accordeon',
          naam: taal === 'uk' ? 'Акордеон FAQ' : 'FAQ-accordeon',
          items: [
            {
              id: maakId('acc'),
              titel: taal === 'uk' ? 'Чи зберігаються зміни чернеткою перед публікацією?' : 'Worden wijzigingen eerst als concept bewaard?',
              tekst: taal === 'uk' ? 'Так, усі правки спершу зберігаються в чернетці й потрапляють до відвідувачів лише після публікації.' : 'Ja, aanpassingen blijven in concept totdat u ze publiceert.',
            },
            {
              id: maakId('acc'),
              titel: taal === 'uk' ? 'Чи можна повернутися до попередньої ревізії?' : 'Kan ik terugkeren naar een eerdere revisie?',
              tekst: taal === 'uk' ? 'Історія ревізій дозволяє відкотити будь-яке збереження або публікацію в один клік.' : 'Via de revisiegeschiedenis zet u elke opgeslagen versie in één klik terug.',
            },
          ],
          stijl: { achtergrond: thema.achtergrond, tekstKleur: thema.tekst, randKleur: thema.rand, straalPx: thema.straalPx, paddingPx: 16 },
        },
      ],
    }),
  },
  {
    id: 'tabs-showcase',
    categorie: 'inhoud',
    titel: { uk: 'Вкладки та перемикачі послуг (vNext)', nl: 'Tabbladen met diensten (vNext)' },
    beschrijving: { uk: 'Перемикач вкладок з детальним описом у кожному блоці.', nl: 'Interactieve tabbladen voor overzichtelijke keuzes.' },
    maak: (taal, thema) => ({
      id: maakId('sec'),
      naam: taal === 'uk' ? 'Вкладки' : 'Tabbladen',
      semantiek: 'section',
      categorie: 'inhoud',
      indeling: 'kolom',
      maxBreedtePx: 1040,
      minHoogtePx: 220,
      paddingY: 44,
      paddingX: 28,
      gapPx: 16,
      achtergrond: thema.achtergrond,
      tekstKleur: thema.tekst,
      kinderen: [
        {
          id: maakId('el'),
          soort: 'tabs',
          naam: taal === 'uk' ? 'Перемикач вкладок' : 'Tabbladen',
          items: [
            {
              id: maakId('tab'),
              titel: taal === 'uk' ? 'Огляд можливостей' : 'Overzicht',
              tekst: taal === 'uk' ? 'Повний набір інструментів порталу без компромісів щодо приватності.' : 'De volledige set functies zonder concessies aan privacy.',
            },
            {
              id: maakId('tab'),
              titel: taal === 'uk' ? 'Інтеграція з CMS' : 'CMS-koppeling',
              tekst: taal === 'uk' ? 'Динамічні колекції, фільтри та миттєве оновлення на сторінці.' : 'Dynamische collecties, filters en directe weergave op de pagina.',
            },
          ],
          stijl: { achtergrond: thema.oppervlak, tekstKleur: thema.tekst, randKleur: thema.rand, straalPx: thema.straalPx, paddingPx: 18 },
        },
      ],
    }),
  },
  {
    id: 'aanbod-vitrine',
    categorie: 'aanbod',
    titel: { uk: 'Вітрина пропозицій і замовлення (vNext)', nl: 'Aanbodetalage & reservering (vNext)' },
    beschrijving: { uk: 'Готова картка пропозиції з ціною та вибором запису.', nl: 'Directe aanbodkaart met prijs en afspraakactie.' },
    maak: (taal, thema) => ({
      id: maakId('sec'),
      naam: taal === 'uk' ? 'Вітрина пропозицій' : 'Aanbod',
      semantiek: 'section',
      categorie: 'aanbod',
      indeling: 'raster',
      kolommen: 2,
      maxBreedtePx: 1120,
      minHoogtePx: 240,
      paddingY: 46,
      paddingX: 28,
      gapPx: 20,
      achtergrond: thema.achtergrond,
      tekstKleur: thema.tekst,
      kinderen: [
        {
          id: maakId('el'),
          soort: 'aanbod',
          aanbodSlug: 'basis-pakket',
          tekst: taal === 'uk' ? 'Консультація та аудит сайту' : 'Site-audit & adviesgesprek',
          subtekst: taal === 'uk' ? '60 хв · € 75 · Повний план покращень і доступності' : '60 min · € 75 · Compleet verbeter- en toegankelijkheidsplan',
          stijl: { achtergrond: thema.oppervlak, tekstKleur: thema.tekst, randKleur: thema.rand, randDiktePx: 1, straalPx: thema.straalPx, paddingPx: 20 },
        },
        {
          id: maakId('el'),
          soort: 'boeking',
          tekst: taal === 'uk' ? 'Онлайн-запис на зручний час' : 'Online afspraak plannen',
          subtekst: taal === 'uk' ? 'Оберіть день і отримайте підтвердження у календарі.' : 'Kies een dag en ontvang direct een bevestiging in uw agenda.',
          stijl: { achtergrond: thema.oppervlak, tekstKleur: thema.tekst, randKleur: thema.rand, randDiktePx: 1, straalPx: thema.straalPx, paddingPx: 20 },
        },
      ],
    }),
  },
  {
    id: 'site-zoek-balk',
    categorie: 'blog_cms',
    titel: { uk: 'Миттєвий пошук по сайту (vNext)', nl: 'Directe sitezoekbalk (vNext)' },
    beschrijving: { uk: 'Рядок пошуку по сторінках, блогу та колекціях CMS.', nl: 'Zoekbalk voor pagina’s, blog en CMS-collecties.' },
    maak: (taal, thema) => ({
      id: maakId('sec'),
      naam: taal === 'uk' ? 'Пошук по сайту' : 'Zoekbalk',
      semantiek: 'section',
      categorie: 'zoeken',
      indeling: 'kolom',
      maxBreedtePx: 860,
      minHoogtePx: 150,
      paddingY: 32,
      paddingX: 24,
      gapPx: 12,
      achtergrond: thema.oppervlak,
      tekstKleur: thema.tekst,
      kinderen: [
        {
          id: maakId('el'),
          soort: 'zoekbalk',
          tekst: taal === 'uk' ? 'Пошук по сайту та статтях…' : 'Zoeken in pagina’s en artikelen…',
          stijl: { achtergrond: thema.achtergrond, tekstKleur: thema.tekst, randKleur: thema.rand, randDiktePx: 1, straalPx: thema.straalPx, paddingPx: 14 },
        },
      ],
    }),
  },
];

export const HOST_VNEXT_SECTIE_CATALOGUS: readonly HostVnextSectiePreset[] = [
  ...SECTIE_SJABLONEN.map((sj) => ({
    id: sj.id,
    categorie: CATEGORIE_VOOR_SJABLOON[sj.id] ?? 'inhoud',
    titel: sj.titel,
    beschrijving: sj.beschrijving,
    maak: sj.maak,
  })),
  ...EXTRA_VNEXT_SECTIES,
];

/** Створює секцію з розширеного каталогу vNext (включно з Блогом, Формами, CMS-повторювачем, Акордеоном, Вітриною). */
export function maakHostSectieVanCatalogus(
  sjabloonId: string,
  taal: BouwerTaal,
  thema: SiteThemaTokens,
): SiteSectie {
  const extra = EXTRA_VNEXT_SECTIES.find((x) => x.id === sjabloonId);
  if (extra) return extra.maak(taal, thema);
  if (sjabloonId === 'cms-repeater-rooster') {
    const base = maakSectieVanSjabloon('cms-showcase', taal, thema);
    return {
      ...base,
      kinderen: [base.kinderen[0], maakNieuwElement('repeater', taal, thema)],
    };
  }
  return maakSectieVanSjabloon(sjabloonId, taal, thema);
}

/** Створює власну сторінку порталу з безпечним унікальним шляхом та початковим набором секцій. */
export function voegHostAangepastePaginaToe(
  ontwerp: HostSiteOntwerp,
  invoer: {
    titel: string;
    pad?: string;
    sjabloonId?: string;
    taal?: BouwerTaal;
    seoBeschrijving?: string;
  },
): { ontwerp: HostSiteOntwerp; pagina: SitePagina } {
  const taal = invoer.taal ?? 'uk';
  const bestaande = Array.isArray(ontwerp.aangepastePaginas) ? ontwerp.aangepastePaginas : [];
  const id = maakId('cpg');
  const schoonTitel = invoer.titel.trim() || (taal === 'uk' ? `Сторінка ${bestaande.length + 1}` : `Pagina ${bestaande.length + 1}`);
  const ruwPad = invoer.pad ? invoer.pad.trim() : '';
  const basisPad = ruwPad ? `/${normaliseerSlug(ruwPad)}` : `/${normaliseerSlug(schoonTitel || id)}`;
  const padSet = new Set(bestaande.map((p) => p.pad));
  let uniekPad = basisPad === '/' ? `/${id}` : basisPad;
  let teller = 2;
  while (padSet.has(uniekPad) && teller < 50) {
    uniekPad = `${basisPad}-${teller}`;
    teller += 1;
  }
  const thema = { ...themaVoor('harmony-warm'), ...(ontwerp.thema || {}) };
  const startSjabloon = invoer.sjabloonId || 'held-modern';
  const secties: SiteSectie[] = startSjabloon === 'leeg'
    ? []
    : startSjabloon === 'blog'
      ? [maakHostSectieVanCatalogus('held-modern', taal, thema), maakHostSectieVanCatalogus('blog-overzicht', taal, thema)]
      : startSjabloon === 'contact'
        ? [maakHostSectieVanCatalogus('held-modern', taal, thema), maakHostSectieVanCatalogus('contact-formulier', taal, thema)]
        : [maakHostSectieVanCatalogus(startSjabloon, taal, thema)];

  const pagina: SitePagina = {
    id,
    pad: uniekPad,
    titel: schoonTitel,
    volgorde: bestaande.length,
    isHome: false,
    seo: { titel: schoonTitel, beschrijving: invoer.seoBeschrijving?.trim() || '' },
    secties,
    versie: 1,
  };
  return {
    ontwerp: {
      ...ontwerp,
      aangepastePaginas: [...bestaande, pagina],
    },
    pagina,
  };
}

export function updateHostAangepastePagina(
  ontwerp: HostSiteOntwerp,
  paginaId: string,
  patch: Partial<Pick<SitePagina, 'titel' | 'pad' | 'seo' | 'secties'>>,
): HostSiteOntwerp {
  const lijst = Array.isArray(ontwerp.aangepastePaginas) ? ontwerp.aangepastePaginas : [];
  const doel = lijst.find((p) => p.id === paginaId);
  if (!doel) return ontwerp;
  const volgendPad = patch.pad !== undefined
    ? `/${normaliseerSlug(patch.pad)}`
    : doel.pad;
  return {
    ...ontwerp,
    aangepastePaginas: lijst.map((p) => (p.id === paginaId ? {
      ...p,
      ...patch,
      pad: volgendPad === '/' ? doel.pad : volgendPad,
      seo: patch.seo ? { ...p.seo, ...patch.seo } : p.seo,
      versie: p.versie + 1,
    } : p)),
  };
}

export function verwijderHostAangepastePagina(ontwerp: HostSiteOntwerp, paginaId: string): HostSiteOntwerp {
  const lijst = Array.isArray(ontwerp.aangepastePaginas) ? ontwerp.aangepastePaginas : [];
  if (!lijst.some((p) => p.id === paginaId)) return ontwerp;
  return {
    ...ontwerp,
    aangepastePaginas: lijst.filter((p) => p.id !== paginaId),
  };
}

/** Оновлює глобальні токени теми й розширену бренд-систему (MerkSysteemTokens) без мутації. */
export function pasHostThemaEnMerkToe(
  ontwerp: HostSiteOntwerp,
  themaPatch: Partial<SiteThemaTokens>,
  merkSysteem?: MerkSysteemTokens,
): HostSiteOntwerp {
  if (merkSysteem) {
    const compatThema = merkSysteemNaarThema(merkSysteem);
    return {
      ...ontwerp,
      thema: { ...compatThema, ...themaPatch },
      merkSysteem,
    };
  }
  const nieuwThema: Partial<SiteThemaTokens> = { ...(ontwerp.thema || {}), ...themaPatch };
  const basis = themaVoor(nieuwThema.merkId || 'harmony-warm');
  const volledig: SiteThemaTokens = { ...basis, ...nieuwThema };
  const afgeleidMerk = themaNaarMerkSysteem(volledig);
  return {
    ...ontwerp,
    thema: nieuwThema,
    merkSysteem: ontwerp.merkSysteem
      ? {
          ...ontwerp.merkSysteem,
          naam: volledig.naam,
          merkId: volledig.merkId,
          palet: {
            ...ontwerp.merkSysteem.palet,
            ...afgeleidMerk.palet,
            aangepasteKleuren: ontwerp.merkSysteem.palet.aangepasteKleuren,
          },
          typografie: {
            ...ontwerp.merkSysteem.typografie,
            h1: { ...ontwerp.merkSysteem.typografie.h1, lettertype: volledig.kopLettertype },
            p2: { ...ontwerp.merkSysteem.typografie.p2, lettertype: volledig.tekstLettertype },
          },
        }
      : afgeleidMerk,
  };
}

export function valideerHostOntwerp(doc: HostSiteOntwerp): { ok: boolean; fouten: string[] } {
  const fouten: string[] = [];
  if (!doc || typeof doc !== 'object') return { ok: false, fouten: ['HOST_ONTWERP_ONGELDIG'] };
  if (doc.schema !== HOST_SITE_SCHEMA) fouten.push(`HOST_SCHEMA_ONGELDIG:${String(doc.schema)}`);

  if (doc.thema && typeof doc.thema === 'object') {
    for (const sleutel of ['primair', 'secundair', 'achtergrond', 'oppervlak', 'tekst', 'gedempt', 'rand'] as const) {
      const k = doc.thema[sleutel];
      if (k !== undefined && !isVeiligeKleur(k, true)) fouten.push(`HOST_THEMA_KLEUR_ONGELDIG:${sleutel}`);
    }
    if (doc.thema.straalPx !== undefined && (!Number.isFinite(doc.thema.straalPx) || doc.thema.straalPx < 0 || doc.thema.straalPx > 99)) {
      fouten.push('HOST_THEMA_STRAAL_ONGELDIG');
    }
  }

  if (doc.merkSysteem && typeof doc.merkSysteem === 'object' && doc.merkSysteem.palet) {
    const p = doc.merkSysteem.palet;
    for (const sleutel of ['primair1', 'primair2', 'accent1', 'accent2', 'accent3', 'accent4', 'achtergrond', 'oppervlak', 'tekst', 'gedempt', 'rand'] as const) {
      const k = p[sleutel];
      if (k !== undefined && !isVeiligeKleur(k, true)) fouten.push(`HOST_MERK_KLEUR_ONGELDIG:${sleutel}`);
    }
  }

  const paginaSleutels = Object.keys(doc.paginas || {});
  if (paginaSleutels.length > 100) fouten.push(`TE_VEEL_HOST_PAGINAS:${paginaSleutels.length}`);

  for (const sl of paginaSleutels) {
    if (!SLEUTEL_RE.test(sl)) { fouten.push(`HOST_PAGINASLEUTEL_ONGELDIG:${sl}`); continue; }
    const pag = doc.paginas[sl];
    if (!pag || typeof pag !== 'object') { fouten.push(`HOST_PAGINA_ONGELDIG:${sl}`); continue; }

    const elSleutels = Object.keys(pag.elementen || {});
    if (elSleutels.length > MAX_OVERRIDES_PER_PAGINA) {
      fouten.push(`TE_VEEL_ELEMENT_OVERRIDES:${sl}:${elSleutels.length}`);
    }
    for (const elSl of elSleutels) {
      const ov = pag.elementen[elSl];
      if (!ov || typeof ov.sleutel !== 'string' || !ov.sleutel || ov.sleutel.length > 320) {
        fouten.push(`HOST_ELEMENT_SLEUTEL_ONGELDIG:${sl}`);
        continue;
      }
      if (ov.tekst !== undefined && ov.tekst.length > SITEBOUWER_LIMIETEN.maxTekstLengte) {
        fouten.push(`HOST_TEKST_TE_LANG:${elSl}`);
      }
      if (ov.href !== undefined && ov.href !== '' && veiligeHref(ov.href) === '#' && ov.href !== '#') {
        fouten.push(`HOST_HREF_ONVEILIG:${elSl}`);
      }
      if (ov.stijl) {
        if (ov.stijl.achtergrond && !isVeiligeKleur(ov.stijl.achtergrond, true)) fouten.push(`HOST_KLEUR_ONGELDIG:bg:${elSl}`);
        if (ov.stijl.tekstKleur && !isVeiligeKleur(ov.stijl.tekstKleur, true)) fouten.push(`HOST_KLEUR_ONGELDIG:fg:${elSl}`);
        if (ov.stijl.randKleur && !isVeiligeKleur(ov.stijl.randKleur, true)) fouten.push(`HOST_KLEUR_ONGELDIG:rand:${elSl}`);
      }
    }

    if (Array.isArray(pag.secties)) {
      if (pag.secties.length > MAX_INVOEG_SECTIES_PER_PAGINA) {
        fouten.push(`TE_VEEL_INVOEG_SECTIES:${sl}:${pag.secties.length}`);
      }
      for (const inv of pag.secties) {
        if (!SLOTS_GELDIG.has(inv.plaats)) fouten.push(`HOST_PLAATS_ONGELDIG:${String(inv.plaats)}`);
        const chk = valideerPagina({
          id: `${sl}-probe`,
          pad: '/',
          titel: sl,
          volgorde: 0,
          isHome: false,
          seo: { titel: sl, beschrijving: '' },
          secties: [inv.sectie],
          versie: 1,
        });
        if (!chk.ok) fouten.push(...chk.fouten.map((f) => `${sl}:${f}`));
      }
    }
  }

  if (Array.isArray(doc.aangepastePaginas)) {
    if (doc.aangepastePaginas.length > MAX_AANGEPASTE_PAGINAS) {
      fouten.push(`TE_VEEL_AANGEPASTE_PAGINAS:${doc.aangepastePaginas.length}`);
    }
    const gezienePaden = new Set<string>();
    for (const p of doc.aangepastePaginas) {
      if (gezienePaden.has(p.pad)) {
        fouten.push(`DUBBEL_AANGEPASTE_PAGINA_PAD:${p.pad}`);
      }
      gezienePaden.add(p.pad);
      const chk = valideerPagina(p);
      if (!chk.ok) fouten.push(...chk.fouten.map((f) => `custom:${p.pad}:${f}`));
    }
  }

  try {
    const bytes = JSON.stringify(doc).length;
    if (bytes > SITEBOUWER_LIMIETEN.maxBoomBytes * 2) {
      fouten.push(`HOST_ONTWERP_TE_GROOT:${bytes}`);
    }
  } catch {
    fouten.push('HOST_ONTWERP_NIET_SERIALISEERBAAR');
  }

  return { ok: fouten.length === 0, fouten };
}
