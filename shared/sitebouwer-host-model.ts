// SITEBOUWER-006 — канонічна модель живого візуального редагування нашого існуючого сайту Mijn Ruimte (HostSiteOntwerp).
// Чистий модуль: перевизначення елементів сторінки, вставлені розділи (форми/CMS/ШІ-віджети), теми й власні сторінки.
import {
  SITEBOUWER_LIMIETEN,
  isVeiligeKleur,
  valideerPagina,
  veiligeHref,
  type BouwerApparaat,
  type ElementStijl,
  type SitePagina,
  type SiteSectie,
  type SiteThemaTokens,
} from './sitebouwer-model';

export const HOST_SITE_SCHEMA = 'sitebouwer-host-v1' as const;
export const HOST_OMGEVING_HOOFD = 'hoofd' as const;

export type HostSlotPlaats = 'boven-held' | 'onder-held' | 'boven-inhoud' | 'onder-inhoud' | 'voet';

export const HOST_SLOT_LABELS: Record<HostSlotPlaats, { uk: string; nl: string }> = {
  'boven-held': { uk: 'Над головною шапкою (Hero)', nl: 'Boven de heldensectie' },
  'onder-held': { uk: 'Одразу під шапкою', nl: 'Direct onder de heldensectie' },
  'boven-inhoud': { uk: 'Над основним вмістом сторінки', nl: 'Boven de pagina-inhoud' },
  'onder-inhoud': { uk: 'Під основним вмістом сторінки', nl: 'Onder de pagina-inhoud' },
  'voet': { uk: 'У нижньому колонтитулі сторінки', nl: 'Onderaan de pagina' },
};

export interface HostElementOverride {
  /** Стабільний шлях/селектор елемента у живому DOM (#root без [data-sb-host-ui]). */
  sleutel: string;
  /** Людинозрозуміла мітка для панелей «Шари» та «Приховані». */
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

export function valideerHostOntwerp(doc: HostSiteOntwerp): { ok: boolean; fouten: string[] } {
  const fouten: string[] = [];
  if (!doc || typeof doc !== 'object') return { ok: false, fouten: ['HOST_ONTWERP_ONGELDIG'] };
  if (doc.schema !== HOST_SITE_SCHEMA) fouten.push(`HOST_SCHEMA_ONGELDIG:${String(doc.schema)}`);

  if (doc.thema && typeof doc.thema === 'object') {
    for (const sleutel of ['primair', 'secundair', 'achtergrond', 'oppervlak', 'tekst', 'gedempt', 'rand'] as const) {
      const k = doc.thema[sleutel];
      if (k !== undefined && !isVeiligeKleur(k, true)) fouten.push(`HOST_THEMA_KLEUR_ONGELDIG:${sleutel}`);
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
    for (const p of doc.aangepastePaginas) {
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
