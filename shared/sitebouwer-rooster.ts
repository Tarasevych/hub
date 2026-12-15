// SITEBOUWER-008 — декларативний сітковий рушій макетів (`GridContainerLayout` / `GridItemLayout`),
// пропорційні запити контейнера (`Container Queries`), захист від наддовгих слів 90+ символів,
// 3 справжні брейкпоінти з `Desktop-first` дельта-успадкуванням та миттєвий (< 2 мс) алгоритм авто-стеку.
// Pure module (без node:*, без DOM, без Array.at, без String.replaceAll, без імпорту vlaggen).
import type {
  BouwerApparaat,
  SiteElement,
  SiteSectie,
} from './sitebouwer-model';

export const STANDAARD_REFERENTIE_BREEDTE_PX = 1280;

export const APPARAAT_BREEDTES: Readonly<Record<BouwerApparaat, number>> = {
  computer: 1280,
  tablet: 768,
  telefoon: 390,
};

export type RoosterModus = 'raster' | 'kolom' | 'rij' | 'vrij';
export type RoosterUitlijning = 'auto' | 'start' | 'center' | 'end' | 'stretch';

export interface BoxAfstand {
  boven: number;
  rechts: number;
  onder: number;
  links: number;
}

export interface GridContainerLayoutBasis {
  roosterMode: RoosterModus;
  kolomSporen: number | string;
  rijSporen: number | string;
  gapX: number;
  gapY: number;
  referentieBreedtePx: number;
  vrijeModus: boolean;
  minHoogtePx?: number;
  maxBreedtePx?: number;
  paddingX?: number;
  paddingY?: number;
  alignItems?: Exclude<RoosterUitlijning, 'auto'>;
  justifyContent?: 'start' | 'center' | 'end' | 'space-between';
  handmatigAangepast?: boolean;
}

export interface GridContainerLayout extends GridContainerLayoutBasis {
  perApparaat?: Partial<Record<'tablet' | 'telefoon', Partial<GridContainerLayoutBasis>>>;
}

export interface GridItemLayoutBasis {
  kolomStart?: number;
  kolomSpan?: number;
  rijStart?: number;
  rijSpan?: number;
  volgorde?: number;
  alignSelf?: RoosterUitlijning;
  justifySelf?: RoosterUitlijning;
  vasteBreedtePx?: number;
  vasteHoogtePx?: number;
  minBreedtePx?: number;
  maxBreedtePx?: number;
  minHoogtePx?: number;
  rotatieGraden?: number;
  zIndex?: number;
  padding?: BoxAfstand | number;
  margin?: BoxAfstand | number;
  handmatigAangepast?: boolean;
  verborgen?: boolean;
}

export interface GridItemLayout extends GridItemLayoutBasis {
  perApparaat?: Partial<Record<'tablet' | 'telefoon', Partial<GridItemLayoutBasis>>>;
}

export interface TekstBreedteAnalyse {
  onveilig: boolean;
  langsteWoordLengte: number;
  geschatteBreedtePx: number;
}

/** Створює стандартний `GridContainerLayout` на базі властивостей секції. */
export function sectieNaarGridContainerLayout(sectie: SiteSectie): GridContainerLayout {
  if (sectie.roosterContainer) {
    return sectie.roosterContainer;
  }
  const modus: RoosterModus = sectie.indeling === 'vrij'
    ? 'vrij'
    : sectie.indeling === 'rij'
      ? 'rij'
      : sectie.indeling === 'kolom'
        ? 'kolom'
        : 'raster';
  return {
    roosterMode: modus,
    kolomSporen: sectie.kolommen ?? (modus === 'raster' ? 3 : modus === 'rij' ? Math.max(1, sectie.kinderen.length) : 1),
    rijSporen: 'auto',
    gapX: sectie.gapPx ?? 18,
    gapY: sectie.gapPx ?? 18,
    referentieBreedtePx: STANDAARD_REFERENTIE_BREEDTE_PX,
    vrijeModus: modus === 'vrij',
    minHoogtePx: sectie.minHoogtePx,
    maxBreedtePx: sectie.maxBreedtePx,
    paddingX: sectie.paddingX,
    paddingY: sectie.paddingY,
  };
}

/**
 * Послідовне `Desktop-first` дельта-успадкування для елемента сітки:
 * `computer (1280)` → `tablet (768)` → `telefoon (390)`.
 */
export function losRoosterItemOp(
  item: GridItemLayout | undefined,
  apparaat: BouwerApparaat,
): GridItemLayoutBasis {
  if (!item) return {};
  const { perApparaat, ...basis } = item;
  if (apparaat === 'computer' || !perApparaat) {
    return { ...basis };
  }
  const naTablet: GridItemLayoutBasis = perApparaat.tablet
    ? { ...basis, ...perApparaat.tablet }
    : { ...basis };
  if (apparaat === 'tablet') {
    return naTablet;
  }
  return perApparaat.telefoon
    ? { ...naTablet, ...perApparaat.telefoon }
    : naTablet;
}

/**
 * Послідовне `Desktop-first` дельта-успадкування для контейнера сітки:
 * `computer (1280)` → `tablet (768)` → `telefoon (390)`.
 */
export function losRoosterContainerOp(
  container: GridContainerLayout | undefined,
  apparaat: BouwerApparaat,
): GridContainerLayoutBasis {
  const basisStandaard: GridContainerLayoutBasis = {
    roosterMode: 'raster',
    kolomSporen: 3,
    rijSporen: 'auto',
    gapX: 18,
    gapY: 18,
    referentieBreedtePx: STANDAARD_REFERENTIE_BREEDTE_PX,
    vrijeModus: false,
  };
  if (!container) return basisStandaard;
  const { perApparaat, ...basis } = container;
  if (apparaat === 'computer' || !perApparaat) {
    return { ...basis };
  }
  const naTablet: GridContainerLayoutBasis = perApparaat.tablet
    ? { ...basis, ...perApparaat.tablet }
    : { ...basis };
  if (apparaat === 'tablet') {
    return naTablet;
  }
  return perApparaat.telefoon
    ? { ...naTablet, ...perApparaat.telefoon }
    : naTablet;
}

/** Безпечно записує дельту для вибраного пристрою, не змінюючи вихідний об’єкт. */
export function zetRoosterItemDeltaVoorApparaat(
  item: GridItemLayout | undefined,
  apparaat: BouwerApparaat,
  delta: Partial<GridItemLayoutBasis>,
): GridItemLayout {
  const huidig: GridItemLayout = item ? { ...item } : {};
  if (apparaat === 'computer') {
    return { ...huidig, ...delta };
  }
  return {
    ...huidig,
    perApparaat: {
      ...(huidig.perApparaat ?? {}),
      [apparaat]: {
        ...(huidig.perApparaat?.[apparaat] ?? {}),
        ...delta,
      },
    },
  };
}

/**
 * Генерує правила Container Queries та пропорційний коефіцієнт `--sb-schaal`
 * відносно еталонної ширини (за замовчуванням `1280px`) без `!important` чи `zoom:`.
 */
export function bouwContainerSchaalCss(
  referentieBreedte = STANDAARD_REFERENTIE_BREEDTE_PX,
  containerSelector = '.sb-rooster-container',
): string {
  const veiligeRef = Math.max(320, Math.min(2560, Math.round(Number(referentieBreedte) || STANDAARD_REFERENTIE_BREEDTE_PX)));
  const schoneSelector = String(containerSelector || '.sb-rooster-container').replace(/[{};<>]/g, '').trim() || '.sb-rooster-container';

  return [
    `${schoneSelector}{container-type:inline-size;container-name:sb-sectie;--sb-referentie-breedte:${veiligeRef}px;--sb-schaal: clamp(0px, 100 * 1cqw, 2560px);--sb-schaal-factor:calc(1cqw / ${(veiligeRef / 100).toFixed(2)})}`,
    `@container sb-sectie (max-width: ${APPARAAT_BREEDTES.tablet}px){${schoneSelector}{--sb-schaal-apparaat:tablet}}`,
    `@container sb-sectie (max-width: ${APPARAAT_BREEDTES.telefoon}px){${schoneSelector}{--sb-schaal-apparaat:telefoon}}`,
  ].join('\n');
}

/** Генерує CSS для безпечного переносу наддовгих слів (90+ символів) без горизонтального переливу. */
export function bouwVeiligeTekstWrapCss(selector = '.sb-rooster-item, .sb-tekst-veilig'): string {
  const schoneSelector = String(selector || '.sb-rooster-item').replace(/[{};<>]/g, '').trim() || '.sb-rooster-item';
  return `${schoneSelector}{min-width: 0; max-width: 100%; overflow-wrap: break-word; word-break: break-word;}`;
}

/** Аналізує текст або елемент на ризик горизонтального переливу через нерозривні слова або фіксовану ширину. */
export function analyseerTekstBreedte(
  invoer: string | Pick<SiteElement, 'tekst' | 'subtekst' | 'stijl'>,
  containerBreedtePx = APPARAAT_BREEDTES.telefoon,
  groottePx?: number,
): TekstBreedteAnalyse {
  const tekst = typeof invoer === 'string'
    ? invoer
    : `${invoer.tekst || ''} ${invoer.subtekst || ''}`;
  const effGrootte = groottePx
    ?? (typeof invoer === 'object' && invoer !== null ? invoer.stijl?.groottePx : undefined)
    ?? 16;

  let langsteWoordLengte = 0;
  const woorden = tekst.split(/[\s\u200b]+/);
  for (let i = 0; i < woorden.length; i += 1) {
    if (woorden[i].length > langsteWoordLengte) {
      langsteWoordLengte = woorden[i].length;
    }
  }

  const geschatteTekstBreedte = Math.round(langsteWoordLengte * Math.max(10, effGrootte) * 0.65);
  let vasteBreedte = 0;
  if (typeof invoer === 'object' && invoer !== null) {
    vasteBreedte = Math.max(
      invoer.stijl?.w ?? 0,
      invoer.stijl?.rooster?.vasteBreedtePx ?? 0,
    );
  }

  const veiligeContainer = Math.max(120, Number(containerBreedtePx) || APPARAAT_BREEDTES.telefoon);
  const geschatteBreedtePx = Math.max(geschatteTekstBreedte, vasteBreedte);
  const onveilig = langsteWoordLengte >= 60
    || geschatteTekstBreedte > veiligeContainer * 0.9
    || vasteBreedte > veiligeContainer;

  return { onveilig, langsteWoordLengte, geschatteBreedtePx };
}

/** Перевіряє, чи спричинить текст або елемент небезпечне переповнення ширини контейнера. */
export function heeftOnveiligeBreedte(
  invoer: string | Pick<SiteElement, 'tekst' | 'subtekst' | 'stijl'>,
  containerBreedtePx = APPARAAT_BREEDTES.telefoon,
  groottePx?: number,
): boolean {
  return analyseerTekstBreedte(invoer, containerBreedtePx, groottePx).onveilig;
}

const formatAfstand = (v: BoxAfstand | number | undefined): string | null => {
  if (v === undefined) return null;
  if (typeof v === 'number') return `${Math.max(0, Math.round(v))}px`;
  return `${Math.max(0, Math.round(v.boven))}px ${Math.max(0, Math.round(v.rechts))}px ${Math.max(0, Math.round(v.onder))}px ${Math.max(0, Math.round(v.links))}px`;
};

const schoonGridSpoorWaarde = (raw: unknown, fallback: string): string => {
  const s = String(raw ?? '').replace(/[\u0000-\u001f\u007f{}<>;"'\\]/g, '').trim().slice(0, 180);
  if (!s || /@import|expression\s*\(|url\s*\(|javascript\s*:/i.test(s)) return fallback;
  return s;
};

function containerDecls(c: GridContainerLayoutBasis): string {
  const decls: string[] = [];
  if (c.vrijeModus || c.roosterMode === 'vrij') {
    decls.push('position:relative');
  } else if (c.roosterMode === 'kolom') {
    decls.push('display:flex', 'flex-direction:column');
  } else if (c.roosterMode === 'rij') {
    decls.push('display:flex', 'flex-direction:row', 'flex-wrap:wrap');
  } else {
    const kol = typeof c.kolomSporen === 'number'
      ? `repeat(${Math.max(1, Math.min(24, Math.round(c.kolomSporen)))}, minmax(0, 1fr))`
      : schoonGridSpoorWaarde(c.kolomSporen, 'repeat(3, minmax(0, 1fr))');
    decls.push('display:grid', `grid-template-columns:${kol}`);
    if (c.rijSporen && c.rijSporen !== 'auto') {
      const rij = typeof c.rijSporen === 'number'
        ? `repeat(${Math.max(1, Math.round(c.rijSporen))}, auto)`
        : schoonGridSpoorWaarde(c.rijSporen, 'auto');
      decls.push(`grid-template-rows:${rij}`);
    }
  }
  decls.push(`column-gap:${Math.max(0, Math.round(c.gapX))}px`, `row-gap:${Math.max(0, Math.round(c.gapY))}px`);
  if (c.alignItems) decls.push(`align-items:${c.alignItems}`);
  if (c.justifyContent) decls.push(`justify-content:${c.justifyContent}`);
  if (c.minHoogtePx !== undefined) decls.push(`min-height:${Math.max(0, Math.round(c.minHoogtePx))}px`);
  if (c.maxBreedtePx !== undefined) decls.push(`max-width:${Math.max(120, Math.round(c.maxBreedtePx))}px`);
  if (c.paddingX !== undefined || c.paddingY !== undefined) {
    decls.push(`padding:${Math.max(0, Math.round(c.paddingY ?? 0))}px ${Math.max(0, Math.round(c.paddingX ?? 0))}px`);
  }
  return decls.join(';');
}

function itemDecls(it: GridItemLayoutBasis): string {
  const decls: string[] = ['min-width:0', 'max-width:100%', 'overflow-wrap:break-word', 'word-break:break-word'];
  if (it.verborgen) decls.push('display:none');
  if (it.kolomStart !== undefined || it.kolomSpan !== undefined) {
    const start = it.kolomStart !== undefined ? Math.max(1, Math.round(it.kolomStart)) : 'auto';
    const span = it.kolomSpan !== undefined ? `span ${Math.max(1, Math.round(it.kolomSpan))}` : undefined;
    decls.push(`grid-column:${span ? `${start} / ${span}` : start}`);
  }
  if (it.rijStart !== undefined || it.rijSpan !== undefined) {
    const start = it.rijStart !== undefined ? Math.max(1, Math.round(it.rijStart)) : 'auto';
    const span = it.rijSpan !== undefined ? `span ${Math.max(1, Math.round(it.rijSpan))}` : undefined;
    decls.push(`grid-row:${span ? `${start} / ${span}` : start}`);
  }
  if (it.volgorde !== undefined) decls.push(`order:${Math.round(it.volgorde)}`);
  if (it.alignSelf) decls.push(`align-self:${it.alignSelf}`);
  if (it.justifySelf) decls.push(`justify-self:${it.justifySelf}`);
  if (it.vasteBreedtePx !== undefined) decls.push(`width:${Math.max(16, Math.round(it.vasteBreedtePx))}px`);
  if (it.vasteHoogtePx !== undefined) decls.push(`height:${Math.max(16, Math.round(it.vasteHoogtePx))}px`);
  if (it.minBreedtePx !== undefined) decls.push(`min-width:${Math.max(0, Math.round(it.minBreedtePx))}px`);
  if (it.maxBreedtePx !== undefined) decls.push(`max-width:${Math.max(16, Math.round(it.maxBreedtePx))}px`);
  if (it.minHoogtePx !== undefined) decls.push(`min-height:${Math.max(0, Math.round(it.minHoogtePx))}px`);
  if (it.rotatieGraden !== undefined && it.rotatieGraden !== 0) decls.push(`transform:rotate(${it.rotatieGraden}deg)`);
  if (it.zIndex !== undefined) decls.push(`z-index:${Math.round(it.zIndex)}`);
  const pad = formatAfstand(it.padding);
  if (pad) decls.push(`padding:${pad}`);
  const mar = formatAfstand(it.margin);
  if (mar) decls.push(`margin:${mar}`);
  return decls.join(';');
}

/** Компілює декларативні CSS-правила сітки секції та елементів для всіх 3 брейкпоінтів без дублювання DOM-вузлів. */
export function bouwRoosterCssVoorSectie(
  sectie: SiteSectie,
  containerSelector: string,
  itemSelectorFn: (el: SiteElement) => string = (el) => `.sb-el-${el.id.replace(/[^a-zA-Z0-9_-]/g, '')}`,
): string {
  const container = sectieNaarGridContainerLayout(sectie);
  const regels: string[] = [
    bouwContainerSchaalCss(container.referentieBreedtePx, containerSelector),
    `${containerSelector}{${containerDecls(losRoosterContainerOp(container, 'computer'))}}`,
  ];

  const tabContainer = losRoosterContainerOp(container, 'tablet');
  const telContainer = losRoosterContainerOp(container, 'telefoon');
  regels.push(`@media (max-width: ${APPARAAT_BREEDTES.tablet}px){${containerSelector}{${containerDecls(tabContainer)}}}`);
  regels.push(`@media (max-width: ${APPARAAT_BREEDTES.telefoon}px){${containerSelector}{${containerDecls(telContainer)}}}`);

  for (let i = 0; i < sectie.kinderen.length; i += 1) {
    const el = sectie.kinderen[i];
    const sel = itemSelectorFn(el);
    const r = el.stijl.rooster;
    regels.push(`${sel}{${itemDecls(losRoosterItemOp(r, 'computer'))}}`);
    if (r?.perApparaat?.tablet || r?.perApparaat?.telefoon) {
      const tab = losRoosterItemOp(r, 'tablet');
      const tel = losRoosterItemOp(r, 'telefoon');
      regels.push(`@media (max-width: ${APPARAAT_BREEDTES.tablet}px){${sel}{${itemDecls(tab)}}}`);
      regels.push(`@media (max-width: ${APPARAAT_BREEDTES.telefoon}px){${sel}{${itemDecls(tel)}}}`);
    }
  }

  return regels.join('\n');
}

/**
 * Миттєвий (< 2 мс) локальний детермінований алгоритм авто-стеку колонок для планшета або смартфона.
 * Сортує елементи за `(rijStart, kolomStart)`, переводить у 2 колонки (`tablet`) або 1 колонку (`telefoon`)
 * і гарантовано зберігає ручні перевизначення (`handmatigAangepast === true`).
 */
export function berekenAutoStapelVoorApparaat(
  sectie: SiteSectie,
  doelApparaat: 'tablet' | 'telefoon',
): SiteSectie {
  const basisContainer = sectieNaarGridContainerLayout(sectie);
  const desktopKolommen = Math.max(
    1,
    typeof basisContainer.kolomSporen === 'number'
      ? Math.round(basisContainer.kolomSporen)
      : (sectie.kolommen ?? (sectie.indeling === 'kolom' ? 1 : sectie.indeling === 'rij' ? Math.max(2, sectie.kinderen.length) : 3)),
  );
  const doelKolommen = doelApparaat === 'tablet'
    ? (desktopKolommen <= 1 || (sectie.indeling === 'kolom' && !sectie.roosterContainer?.kolomSporen)
        ? 1
        : Math.min(2, desktopKolommen))
    : 1;

  const totaal = sectie.kinderen.length;
  const sortKeys = new Float64Array(totaal);
  const gesorteerdeIdx = new Int32Array(totaal);

  for (let i = 0; i < totaal; i += 1) {
    const el = sectie.kinderen[i];
    const r = el.stijl.rooster;
    const rij = r?.rijStart !== undefined
      ? r.rijStart
      : (el.stijl.y !== undefined ? Math.max(1, Math.round(el.stijl.y / 80) + 1) : Math.floor(i / desktopKolommen) + 1);
    const kol = r?.kolomStart !== undefined
      ? r.kolomStart
      : (el.stijl.x !== undefined ? Math.max(1, Math.round(el.stijl.x / 120) + 1) : (i % desktopKolommen) + 1);
    // Упакований числовий ключ (rij, kol, idx) для детермінованого сортування без алокацій об’єктів.
    sortKeys[i] = rij * 1_000_000 + kol * 10_000 + i;
    gesorteerdeIdx[i] = i;
  }

  gesorteerdeIdx.sort((a, b) => sortKeys[a] - sortKeys[b]);

  // Фіксуємо клітинки, зайняті елементами з ручним перевизначенням (цілі ключі r * 64 + c без рядків).
  let bezetteCellen: Set<number> | null = null;
  const handmatigVlag = new Uint8Array(totaal);

  for (let i = 0; i < totaal; i += 1) {
    const el = sectie.kinderen[i];
    const handmatig = el.stijl.rooster?.perApparaat?.[doelApparaat];
    if (handmatig?.handmatigAangepast === true) {
      handmatigVlag[i] = 1;
      if (!bezetteCellen) bezetteCellen = new Set<number>();
      const rStart = Math.max(1, handmatig.rijStart ?? 1);
      const rSpan = Math.max(1, handmatig.rijSpan ?? 1);
      const kStart = Math.max(1, Math.min(doelKolommen, handmatig.kolomStart ?? 1));
      const kSpan = Math.max(1, Math.min(doelKolommen - kStart + 1, handmatig.kolomSpan ?? 1));
      for (let rr = rStart; rr < rStart + rSpan; rr += 1) {
        for (let cc = kStart; cc < kStart + kSpan; cc += 1) {
          bezetteCellen.add(rr * 64 + cc);
        }
      }
    }
  }

  const volgendeKinderen = new Array<SiteElement>(totaal);
  let cursorRij = 1;
  let cursorKol = 1;

  for (let s = 0; s < totaal; s += 1) {
    const origIdx = gesorteerdeIdx[s];
    const el = sectie.kinderen[origIdx];
    if (handmatigVlag[origIdx] === 1) {
      volgendeKinderen[origIdx] = el;
      continue;
    }

    const oudRooster = el.stijl.rooster;
    const desktopSpan = typeof oudRooster?.kolomSpan === 'number' ? Math.max(1, Math.round(oudRooster.kolomSpan)) : 1;
    const isVolleBreedte = desktopSpan >= desktopKolommen && (desktopKolommen === 1 || desktopSpan > 1);
    const doelSpan = isVolleBreedte
      ? doelKolommen
      : Math.max(1, Math.min(doelKolommen, desktopSpan));

    while (true) {
      if (cursorKol + doelSpan - 1 > doelKolommen) {
        cursorKol = 1;
        cursorRij += 1;
        continue;
      }
      if (!bezetteCellen) break;
      let botst = false;
      for (let cc = cursorKol; cc < cursorKol + doelSpan; cc += 1) {
        if (bezetteCellen.has(cursorRij * 64 + cc)) {
          botst = true;
          break;
        }
      }
      if (!botst) break;
      cursorKol += 1;
      if (cursorKol > doelKolommen) {
        cursorKol = 1;
        cursorRij += 1;
      }
    }

    if (bezetteCellen) {
      for (let cc = cursorKol; cc < cursorKol + doelSpan; cc += 1) {
        bezetteCellen.add(cursorRij * 64 + cc);
      }
    }

    const oudPerApp = oudRooster?.perApparaat;
    volgendeKinderen[origIdx] = {
      ...el,
      stijl: {
        ...el.stijl,
        rooster: {
          ...oudRooster,
          perApparaat: {
            ...oudPerApp,
            [doelApparaat]: {
              ...oudPerApp?.[doelApparaat],
              kolomStart: cursorKol,
              kolomSpan: doelSpan,
              rijStart: cursorRij,
              rijSpan: 1,
              volgorde: s + 1,
              handmatigAangepast: false,
            },
          },
        },
      },
    };

    cursorKol += doelSpan;
    if (cursorKol > doelKolommen) {
      cursorKol = 1;
      cursorRij += 1;
    }
  }

  const containerOverride = basisContainer.perApparaat?.[doelApparaat];
  const bijgewerkteContainer: GridContainerLayout = containerOverride?.handmatigAangepast
    ? basisContainer
    : {
        ...basisContainer,
        perApparaat: {
          ...basisContainer.perApparaat,
          [doelApparaat]: {
            ...containerOverride,
            roosterMode: 'raster',
            kolomSporen: doelKolommen,
            vrijeModus: false,
            handmatigAangepast: false,
          },
        },
      };

  return {
    ...sectie,
    roosterContainer: bijgewerkteContainer,
    perApparaat: {
      ...sectie.perApparaat,
      [doelApparaat]: {
        ...sectie.perApparaat?.[doelApparaat],
        kolommen: doelKolommen,
      },
    },
    kinderen: volgendeKinderen,
  };
}
