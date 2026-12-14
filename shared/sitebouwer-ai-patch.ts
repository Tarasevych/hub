// SITEBOUWER-001 + SITEBOUWER-008 (`SB-VNEXT-66`) — чисті операції ШІ-помічника рівня `Aria`
// (5 швидких контекстних дій, конвертація в RFC 6902 JSON Patch для 100% сумісності з Undo/Redo та детермінований синтез).
// Pure module (без вбудованих модулів Node, без DOM, без Array.at, без String.replaceAll, без імпорту прапорців).
import {
  controleerPaginaKwaliteit,
  herstelPaginaAutomatisch,
} from './sitebouwer-audit';
import {
  evalueerMerkContrast,
  herstelKleurContrastEenKlik,
} from './sitebouwer-merk';
import {
  maakId,
  valideerPagina,
  verwijderElement,
  wijzigElement,
  zoekElement,
  type BouwerTaal,
  type ElementStijl,
  type SiteElement,
  type SitePagina,
  type SiteSectie,
  type SiteThemaTokens,
} from './sitebouwer-model';
import {
  BRAND_KITS,
  maakNieuwElement,
  maakSectieVanSjabloon,
  themaVoor,
} from './sitebouwer-sjablonen';
import {
  berekenJsonDiffPatches,
  maakInversePatches,
  type JsonPatchOperatie,
} from './sitebouwer-transacties';

export const ARIA_ACTIE_SOORTEN = [
  'genereer_sectie',
  'herschrijf_tekst',
  'kies_merk_en_contrast',
  'controleer_a11y_en_seo',
  'hoe_werkt_dit',
] as const;

export type AriaActieSoort = (typeof ARIA_ACTIE_SOORTEN)[number];

export interface AriaSnelactieDef {
  id: AriaActieSoort;
  label: { uk: string; nl: string };
  beschrijving: { uk: string; nl: string };
  standaardOpdracht: { uk: string; nl: string };
}

export const ARIA_SNELACTIES: readonly AriaSnelactieDef[] = [
  {
    id: 'genereer_sectie',
    label: { uk: 'Створити розділ', nl: 'Sectie genereren' },
    beschrijving: {
      uk: 'Додає структурований розділ у стилі поточного бренду.',
      nl: 'Voegt een gestructureerde sectie in de huidige merkstijl toe.',
    },
    standaardOpdracht: {
      uk: 'Додай готовий розділ переваг у стилі бренду',
      nl: 'Voeg een sectie met voordelen in merkstijl toe',
    },
  },
  {
    id: 'herschrijf_tekst',
    label: { uk: 'Переписати текст', nl: 'Tekst herschrijven' },
    beschrijving: {
      uk: 'Покращує формулювання вибраного елемента чи заголовка без зміни макета.',
      nl: 'Verfijnt de tekst van het gekozen element zonder de indeling te breken.',
    },
    standaardOpdracht: {
      uk: 'Перепиши текст вибраного елемента виразніше та лаконічніше',
      nl: 'Herschrijf de tekst van het geselecteerde element krachtiger en korter',
    },
  },
  {
    id: 'kies_merk_en_contrast',
    label: { uk: 'Бренд і контраст', nl: 'Merk en contrast' },
    beschrijving: {
      uk: 'Підбирає гармонійну палітру та виправляє контраст до WCAG 2.2 AA.',
      nl: 'Kiest een passend palet en herstelt het contrast tot WCAG 2.2 AA.',
    },
    standaardOpdracht: {
      uk: 'Підбери палітру бренду й забезпеч контраст WCAG AA',
      nl: 'Kies een merkpalet en zorg voor WCAG AA-contrast',
    },
  },
  {
    id: 'controleer_a11y_en_seo',
    label: { uk: 'Перевірити A11y і SEO', nl: 'A11y & SEO controleren' },
    beschrijving: {
      uk: 'Перевіряє доступність, контраст, alt-тексти, заголовки H1..H6 і метадані SEO.',
      nl: 'Controleert toegankelijkheid, contrast, alt-teksten, kopniveaus en SEO-metadata.',
    },
    standaardOpdracht: {
      uk: 'Перевір сторінку на доступність (A11y) та SEO і запропонуй виправлення',
      nl: 'Controleer de pagina op A11y en SEO en stel verbeteringen voor',
    },
  },
  {
    id: 'hoe_werkt_dit',
    label: { uk: 'Як це працює?', nl: 'Hoe werkt dit?' },
    beschrijving: {
      uk: 'Пояснює роботу вибраного елемента, розділу, автоматизацій або Undo/Redo.',
      nl: 'Legt uit hoe het gekozen element, de sectie, automatiseringen of Undo/Redo werken.',
    },
    standaardOpdracht: {
      uk: 'Поясни, як працює вибраний блок та як його налаштувати',
      nl: 'Leg uit hoe het geselecteerde onderdeel werkt en hoe u het aanpast',
    },
  },
];

export type SiteAiOperatie =
  | { actie: 'voeg_sectie_toe'; sjabloonId?: string; sectie?: SiteSectie; index?: number }
  | { actie: 'vervang_sectie'; sectieId: string; sectie: SiteSectie }
  | { actie: 'wijzig_element'; elementId: string; patch: Partial<Pick<SiteElement, 'tekst' | 'subtekst' | 'alt' | 'niveau'>> & { stijl?: Partial<ElementStijl> } }
  | { actie: 'verwijder_element'; elementId: string }
  | { actie: 'wijzig_thema'; themaPatch: Partial<SiteThemaTokens> }
  | { actie: 'zet_zandbak_widget'; sectieId?: string; titel: string; html: string; css: string; js: string; hoogtePx?: number }
  | { actie: 'verbeter_indeling'; sectieId: string; stijlVariant?: 'rustig' | 'compact' | 'kaart-raster' };

export interface A11yEnSeoRapport {
  scoreVoor: number;
  scoreNa: number;
  opgelostePunten: number;
  adviezen: string[];
}

export interface SiteAiVoorstel {
  samenvatting: string;
  operaties: SiteAiOperatie[];
  actieSoort?: AriaActieSoort;
  alleenAdvies?: boolean;
  uitlegTekst?: string;
  a11yEnSeoRapport?: A11yEnSeoRapport;
}

export interface AiJsonPatchUitkomst {
  ok: boolean;
  patches: JsonPatchOperatie[];
  inversePatches: JsonPatchOperatie[];
  doelStaat: { pagina: SitePagina; thema: SiteThemaTokens };
  fouten: string[];
}

function kloon<T>(waarde: T): T {
  return JSON.parse(JSON.stringify(waarde)) as T;
}

export function isGeldigeAriaActieSoort(v: unknown): v is AriaActieSoort {
  return typeof v === 'string' && (ARIA_ACTIE_SOORTEN as readonly string[]).includes(v);
}

/**
 * Застосовує ШІ-пропозицію до копії сторінки й теми без мутації вихідних об’єктів.
 * Повертає готовий кандидат для живого прев’ю («Застосувати / Відкотити») або список помилок валідації.
 */
export function pasAiVoorstelToe(
  pagina: SitePagina,
  thema: SiteThemaTokens,
  voorstel: SiteAiVoorstel,
  taal: BouwerTaal = 'uk',
): { ok: boolean; pagina: SitePagina; thema: SiteThemaTokens; fouten: string[] } {
  const volgendPagina = kloon(pagina);
  let volgendThema = kloon(thema);

  if (!voorstel || !Array.isArray(voorstel.operaties)) {
    return { ok: false, pagina: volgendPagina, thema: volgendThema, fouten: ['AI_VOORSTEL_LEEG'] };
  }

  const isGeldigAdviesZonderMutatie =
    voorstel.operaties.length === 0
    && (voorstel.alleenAdvies === true
      || voorstel.actieSoort === 'hoe_werkt_dit'
      || (voorstel.actieSoort === 'controleer_a11y_en_seo' && Boolean(voorstel.uitlegTekst)));

  if (voorstel.operaties.length === 0 && !isGeldigAdviesZonderMutatie) {
    return { ok: false, pagina: volgendPagina, thema: volgendThema, fouten: ['AI_VOORSTEL_LEEG'] };
  }

  for (const op of voorstel.operaties.slice(0, 40)) {
    switch (op.actie) {
      case 'voeg_sectie_toe': {
        const nieuw = op.sectie ? kloon(op.sectie) : maakSectieVanSjabloon(op.sjabloonId || 'voordelen-drie', taal, volgendThema);
        if (!nieuw.id) nieuw.id = maakId('sec');
        const heeftFooter = volgendPagina.secties.length > 0
          && volgendPagina.secties[volgendPagina.secties.length - 1]?.semantiek === 'footer';
        const idx = typeof op.index === 'number' && op.index >= 0 && op.index <= volgendPagina.secties.length
          ? op.index
          : Math.max(0, volgendPagina.secties.length - (heeftFooter ? 1 : 0));
        volgendPagina.secties.splice(idx, 0, nieuw);
        break;
      }
      case 'vervang_sectie': {
        const idx = volgendPagina.secties.findIndex((s) => s.id === op.sectieId);
        if (idx >= 0 && op.sectie) {
          volgendPagina.secties[idx] = { ...kloon(op.sectie), id: op.sectieId };
        }
        break;
      }
      case 'wijzig_element': {
        volgendPagina.secties = wijzigElement(volgendPagina.secties, op.elementId, (el) => ({
          ...el,
          ...(op.patch.tekst !== undefined ? { tekst: op.patch.tekst } : {}),
          ...(op.patch.subtekst !== undefined ? { subtekst: op.patch.subtekst } : {}),
          ...(op.patch.alt !== undefined ? { alt: op.patch.alt } : {}),
          ...(op.patch.niveau !== undefined ? { niveau: op.patch.niveau } : {}),
          ...(op.patch.stijl ? { stijl: { ...el.stijl, ...op.patch.stijl } } : {}),
        }));
        break;
      }
      case 'verwijder_element': {
        volgendPagina.secties = verwijderElement(volgendPagina.secties, op.elementId);
        break;
      }
      case 'wijzig_thema': {
        volgendThema = { ...volgendThema, ...op.themaPatch };
        break;
      }
      case 'zet_zandbak_widget': {
        const widget = maakNieuwElement('widget-zandbak', taal, volgendThema);
        widget.naam = op.titel || widget.naam;
        widget.zandbak = {
          html: String(op.html || '').slice(0, 24_000),
          css: String(op.css || '').slice(0, 24_000),
          js: String(op.js || '').slice(0, 16_000),
          hoogtePx: Math.min(1200, Math.max(80, Number(op.hoogtePx || 220))),
        };
        if (op.sectieId && volgendPagina.secties.some((s) => s.id === op.sectieId)) {
          volgendPagina.secties = volgendPagina.secties.map((s) =>
            s.id === op.sectieId ? { ...s, kinderen: [...s.kinderen, widget] } : s);
        } else {
          const sec: SiteSectie = {
            id: maakId('sec'),
            naam: op.titel || (taal === 'uk' ? 'Інтерактивний віджет ШІ' : 'Interactieve AI-widget'),
            semantiek: 'section',
            indeling: 'kolom',
            maxBreedtePx: 980,
            minHoogtePx: 220,
            paddingY: 40,
            paddingX: 28,
            gapPx: 16,
            achtergrond: volgendThema.achtergrond,
            tekstKleur: volgendThema.tekst,
            kinderen: [widget],
          };
          const heeftFooter = volgendPagina.secties.length > 0
            && volgendPagina.secties[volgendPagina.secties.length - 1]?.semantiek === 'footer';
          const idx = Math.max(0, volgendPagina.secties.length - (heeftFooter ? 1 : 0));
          volgendPagina.secties.splice(idx, 0, sec);
        }
        break;
      }
      case 'verbeter_indeling': {
        volgendPagina.secties = volgendPagina.secties.map((s) => {
          if (s.id !== op.sectieId) return s;
          if (op.stijlVariant === 'compact') {
            return { ...s, paddingY: 32, gapPx: 14, indeling: s.kinderen.length >= 2 ? 'raster' : 'kolom', kolommen: Math.min(3, Math.max(1, s.kinderen.length)) };
          }
          if (op.stijlVariant === 'kaart-raster') {
            return { ...s, paddingY: 56, gapPx: 22, indeling: 'raster', kolommen: Math.min(3, Math.max(2, s.kinderen.length)) };
          }
          return { ...s, paddingY: 64, paddingX: 32, gapPx: 24, maxBreedtePx: 1120 };
        });
        break;
      }
    }
  }

  const check = valideerPagina(volgendPagina);
  return { ok: check.ok, pagina: volgendPagina, thema: volgendThema, fouten: check.fouten };
}

/**
 * Конвертує `SiteAiVoorstel` у прямі та зворотні патчі RFC 6902 (`JsonPatchOperatie[]`)
 * для 100% сумісності ШІ-змін зі стеком команд `TransactieGeschiedenis` (`Undo/Redo`).
 */
export function aiVoorstelNaarJsonPatches(
  pagina: SitePagina,
  thema: SiteThemaTokens,
  voorstel: SiteAiVoorstel,
  taal: BouwerTaal = 'uk',
): AiJsonPatchUitkomst {
  const res = pasAiVoorstelToe(pagina, thema, voorstel, taal);
  if (!res.ok) {
    return {
      ok: false,
      patches: [],
      inversePatches: [],
      doelStaat: { pagina: kloon(pagina), thema: kloon(thema) },
      fouten: res.fouten,
    };
  }
  const voorStaat = kloon({ pagina, thema });
  const naStaat = kloon({ pagina: res.pagina, thema: res.thema });
  const patches = berekenJsonDiffPatches(voorStaat, naStaat);
  const inversePatches = maakInversePatches(voorStaat, patches);
  return {
    ok: true,
    patches,
    inversePatches,
    doelStaat: naStaat,
    fouten: [],
  };
}

function vindDoelElement(
  pagina: SitePagina,
  geselecteerdSectieId?: string | null,
  geselecteerdElementId?: string | null,
): { sectie: SiteSectie; element: SiteElement } | null {
  if (geselecteerdElementId) {
    const exact = zoekElement(pagina.secties, geselecteerdElementId);
    if (exact) return exact;
  }
  const sectie = geselecteerdSectieId
    ? pagina.secties.find((s) => s.id === geselecteerdSectieId)
    : pagina.secties[0];
  if (sectie) {
    for (let i = 0; i < sectie.kinderen.length; i += 1) {
      const k = sectie.kinderen[i];
      if (k.soort === 'kop' || k.soort === 'tekst' || k.soort === 'knop' || k.soort === 'kaart') {
        return { sectie, element: k };
      }
    }
    if (sectie.kinderen[0]) return { sectie, element: sectie.kinderen[0] };
  }
  for (let sIdx = 0; sIdx < pagina.secties.length; sIdx += 1) {
    const s = pagina.secties[sIdx];
    for (let kIdx = 0; kIdx < s.kinderen.length; kIdx += 1) {
      const k = s.kinderen[kIdx];
      if (k.soort === 'kop' || k.soort === 'tekst' || k.soort === 'knop' || k.soort === 'kaart') {
        return { sectie: s, element: k };
      }
    }
  }
  return null;
}

function verzamelElementenKaart(pagina: SitePagina): Map<string, SiteElement> {
  const kaart = new Map<string, SiteElement>();
  const loop = (lijst: readonly SiteElement[]) => {
    for (let i = 0; i < lijst.length; i += 1) {
      const el = lijst[i];
      kaart.set(el.id, el);
      if (el.kinderen?.length) loop(el.kinderen);
    }
  };
  for (let i = 0; i < pagina.secties.length; i += 1) {
    loop(pagina.secties[i].kinderen);
  }
  return kaart;
}

function bepaalSjabloonUitTekst(tekst: string): string {
  if (/тариф|цін|прайс|tarief|prijs|pakket/.test(tekst)) return 'tarieven-drie';
  if (/faq|питан|vraag|vragen/.test(tekst)) return 'veelgestelde-vragen';
  if (/контакт|форм|заявк|contact|formulier/.test(tekst)) return 'contact-formulier';
  if (/відгук|клієнт|ervaring|review/.test(tekst)) return 'ervaringen';
  if (/галере|фото|робіт|galerij|project/.test(tekst)) return 'galerij-raster';
  if (/про нас|компан|over ons/.test(tekst)) return 'over-ons';
  if (/герой|банер|головн|hero|banner/.test(tekst)) return 'held-modern';
  return 'voordelen-drie';
}

function synthesiseerHerschrijfTekst(
  el: SiteElement,
  opdracht: string,
  taal: BouwerTaal,
): { tekst: string; subtekst?: string } {
  const laag = opdracht.toLowerCase();
  const isKort = /корот|лакон|стисл|kort|beknopt/.test(laag);
  const isActie = /перекон|кноп|заклич|overtuig|actie|cta/.test(laag);

  if (el.soort === 'knop') {
    return {
      tekst: taal === 'uk'
        ? (isKort ? 'Почати зараз' : 'Отримати пропозицію за 1 хвилину')
        : (isKort ? 'Nu starten' : 'Direct aanvraag versturen'),
    };
  }
  if (el.soort === 'kop') {
    return {
      tekst: taal === 'uk'
        ? (isKort ? 'Рішення під ключ без зайвих кроків' : 'Сильна присутність вашого бренду онлайн')
        : (isKort ? 'Direct resultaat zonder omwegen' : 'Sterke online uitstraling voor uw merk'),
      ...(el.subtekst !== undefined
        ? {
            subtekst: taal === 'uk'
              ? 'Прозора структура, висока швидкість і легке керування на кожному екрані.'
              : 'Heldere structuur, hoge snelheid en moeiteloos beheer op elk scherm.',
          }
        : {}),
    };
  }
  if (el.soort === 'kaart') {
    return {
      tekst: taal === 'uk' ? 'Продумана перевага для клієнтів' : 'Doordacht voordeel voor klanten',
      subtekst: taal === 'uk'
        ? 'Чітка цінність, перевірений контраст і готовність до швидкої дії.'
        : 'Heldere waarde, gecontroleerd contrast en klaar voor directe actie.',
    };
  }
  return {
    tekst: taal === 'uk'
      ? (isActie
          ? 'Перетворіть відвідувачів на постійних клієнтів завдяки зрозумілій структурі сторінки та миттєвим заявкам.'
          : 'Чіткий результат без зайвих кроків: усе необхідне вже налаштовано у вашому просторі.')
      : (isActie
          ? 'Zet bezoekers direct om in klanten met een heldere paginaopbouw en directe formulieren.'
          : 'Direct resultaat zonder omwegen: alles is overzichtelijk voorbereid in uw ruimte.'),
  };
}

function synthesiseerMerkEnContrast(
  pagina: SitePagina,
  thema: SiteThemaTokens,
  opdracht: string,
  taal: BouwerTaal,
): SiteAiVoorstel {
  const tekst = opdracht.toLowerCase();
  let gekozen = thema;
  if (/темн|dark|ніч|donker|неон|neon/.test(tekst)) {
    gekozen = themaVoor(/неон|neon/.test(tekst) ? 'nacht-neon' : 'grafiet-studio');
  } else if (/океан|син|блакит|oceaan|blauw/.test(tekst)) {
    gekozen = themaVoor('oceaan-ruimte');
  } else if (/смарагд|зелен|природ|smaragd|groen|nat/.test(tekst)) {
    gekozen = themaVoor('smaragd-natuur');
  } else if (/мінім|світл|чист|minimaal|licht/.test(tekst)) {
    gekozen = themaVoor('helder-minimaal');
  } else {
    const huidigIdx = BRAND_KITS.findIndex((b) => b.merkId === thema.merkId);
    gekozen = BRAND_KITS[(huidigIdx + 1) % BRAND_KITS.length] ?? BRAND_KITS[0];
  }

  const hersteldTekst = herstelKleurContrastEenKlik(gekozen.tekst, gekozen.achtergrond, 4.6);
  const hersteldPrimair = herstelKleurContrastEenKlik('#ffffff', gekozen.primair, 4.5);
  const veiligThema: SiteThemaTokens = {
    ...gekozen,
    tekst: hersteldTekst.voorgrond,
    achtergrond: hersteldTekst.achtergrond,
    primair: hersteldPrimair.achtergrond,
  };

  const operaties: SiteAiOperatie[] = [{ actie: 'wijzig_thema', themaPatch: veiligThema }];
  const kaartVoor = verzamelElementenKaart(pagina);
  for (let sIdx = 0; sIdx < pagina.secties.length; sIdx += 1) {
    const sec = pagina.secties[sIdx];
    const bg = sec.achtergrond || veiligThema.achtergrond;
    for (let kIdx = 0; kIdx < sec.kinderen.length; kIdx += 1) {
      const el = sec.kinderen[kIdx];
      const elBg = el.stijl.achtergrond && el.stijl.achtergrond !== 'transparent' ? el.stijl.achtergrond : bg;
      const elFg = el.stijl.tekstKleur || (el.soort === 'knop' ? '#ffffff' : veiligThema.tekst);
      const ev = evalueerMerkContrast(elFg, elBg);
      if (!ev.aaNormaal && kaartVoor.has(el.id)) {
        const fix = herstelKleurContrastEenKlik(elFg, elBg, 4.6);
        operaties.push({
          actie: 'wijzig_element',
          elementId: el.id,
          patch: { stijl: { tekstKleur: fix.voorgrond } },
        });
      }
    }
  }

  return {
    samenvatting: taal === 'uk'
      ? `Підібрано палітру «${veiligThema.naam}» та виправлено контраст до WCAG AA.`
      : `Merkpalet «${veiligThema.naam}» gekozen en contrast hersteld naar WCAG AA.`,
    operaties,
    actieSoort: 'kies_merk_en_contrast',
  };
}

function synthesiseerA11yEnSeo(
  pagina: SitePagina,
  thema: SiteThemaTokens,
  taal: BouwerTaal,
): SiteAiVoorstel {
  const rapportVoor = controleerPaginaKwaliteit(pagina, thema, taal);
  const hersteld = herstelPaginaAutomatisch(pagina, thema, taal);
  const rapportNa = controleerPaginaKwaliteit(hersteld.pagina, thema, taal);

  const voorKaart = verzamelElementenKaart(pagina);
  const naKaart = verzamelElementenKaart(hersteld.pagina);
  const operaties: SiteAiOperatie[] = [];

  for (const [elId, naEl] of naKaart.entries()) {
    const voorEl = voorKaart.get(elId);
    if (!voorEl) continue;
    const patch: Partial<Pick<SiteElement, 'tekst' | 'subtekst' | 'alt' | 'niveau'>> & { stijl?: Partial<ElementStijl> } = {};
    let gewijzigd = false;
    if (naEl.alt !== voorEl.alt) {
      patch.alt = naEl.alt;
      gewijzigd = true;
    }
    if (naEl.niveau !== voorEl.niveau) {
      patch.niveau = naEl.niveau;
      gewijzigd = true;
    }
    if (naEl.stijl.tekstKleur !== voorEl.stijl.tekstKleur) {
      patch.stijl = { ...(patch.stijl || {}), tekstKleur: naEl.stijl.tekstKleur };
      gewijzigd = true;
    }
    if (naEl.stijl.minHoogte !== voorEl.stijl.minHoogte) {
      patch.stijl = { ...(patch.stijl || {}), minHoogte: naEl.stijl.minHoogte };
      gewijzigd = true;
    }
    if (gewijzigd) {
      operaties.push({ actie: 'wijzig_element', elementId: elId, patch });
    }
  }

  const adviezen: string[] = [];
  const seoTitelLen = (pagina.seo?.titel || '').trim().length;
  const seoBesLen = (pagina.seo?.beschrijving || '').trim().length;
  if (seoTitelLen < 30 || seoTitelLen > 60) {
    adviezen.push(taal === 'uk'
      ? `SEO-заголовок (${seoTitelLen} симв.): рекомендовано 30–60 символів.`
      : `SEO-titel (${seoTitelLen} tekens): aanbevolen lengte is 30–60 tekens.`);
  }
  if (seoBesLen < 90 || seoBesLen > 160) {
    adviezen.push(taal === 'uk'
      ? `SEO-опис (${seoBesLen} симв.): рекомендовано 90–160 символів.`
      : `SEO-beschrijving (${seoBesLen} tekens): aanbevolen lengte is 90–160 tekens.`);
  }
  for (let i = 0; i < rapportNa.bevindingen.length; i += 1) {
    adviezen.push(rapportNa.bevindingen[i].titel[taal]);
  }
  if (adviezen.length === 0) {
    adviezen.push(taal === 'uk'
      ? 'Усі перевірки доступності WCAG 2.2 AA та SEO пройдені чисто.'
      : 'Alle WCAG 2.2 AA- en SEO-controles zijn geslaagd.');
  }

  return {
    samenvatting: taal === 'uk'
      ? `Перевірка A11y/SEO: оцінка ${rapportVoor.score} → ${rapportNa.score}/100 (виправлено: ${hersteld.hersteldAantal}).`
      : `A11y/SEO-controle: score ${rapportVoor.score} → ${rapportNa.score}/100 (hersteld: ${hersteld.hersteldAantal}).`,
    operaties,
    actieSoort: 'controleer_a11y_en_seo',
    alleenAdvies: operaties.length === 0,
    uitlegTekst: adviezen.join('\n'),
    a11yEnSeoRapport: {
      scoreVoor: rapportVoor.score,
      scoreNa: rapportNa.score,
      opgelostePunten: hersteld.hersteldAantal,
      adviezen,
    },
  };
}

function synthesiseerUitleg(
  invoer: {
    opdracht: string;
    pagina: SitePagina;
    thema: SiteThemaTokens;
    geselecteerdSectieId?: string | null;
    geselecteerdElementId?: string | null;
  },
  taal: BouwerTaal,
): SiteAiVoorstel {
  const gevonden = vindDoelElement(invoer.pagina, invoer.geselecteerdSectieId, invoer.geselecteerdElementId);
  const geselecteerdeSectie = invoer.geselecteerdSectieId
    ? invoer.pagina.secties.find((s) => s.id === invoer.geselecteerdSectieId)
    : null;
  let uitleg = '';

  if (invoer.geselecteerdElementId && gevonden) {
    const el = gevonden.element;
    uitleg = taal === 'uk'
      ? `Вибрано елемент «${el.tekst?.slice(0, 40) || el.naam || el.soort}» (тип: ${el.soort}) у розділі «${gevonden.sectie.naam}». Ви можете редагувати текст подвійним кліком або через верхню панель, а всі зміни ШІ записуються в історію Undo/Redo.`
      : `Geselecteerd element «${el.tekst?.slice(0, 40) || el.naam || el.soort}» (soort: ${el.soort}) in sectie «${gevonden.sectie.naam}». Dubbelklik om tekst te wijzigen; elke AI-wijziging ondersteunt Undo/Redo.`;
  } else if (geselecteerdeSectie) {
    uitleg = taal === 'uk'
      ? `Розділ «${geselecteerdeSectie.naam}» використовує сітку «${geselecteerdeSectie.indeling}» (${geselecteerdeSectie.kinderen.length} елементів). Його можна перенести на робочий стіл Werkblad v3 або переформувати через швидкі дії ШІ без зовнішніх платних сервісів.`
      : `Sectie «${geselecteerdeSectie.naam}» gebruikt de indeling «${geselecteerdeSectie.indeling}» (${geselecteerdeSectie.kinderen.length} elementen). U kunt deze sectie naar Werkblad v3 sturen of met AI aanpassen zonder extra kosten.`;
  } else {
    uitleg = taal === 'uk'
      ? `Сторінка «${invoer.pagina.titel}» (${invoer.pagina.secties.length} розділів, тема «${invoer.thema.naam}») працює локально й безкоштовно (0 €): кожна дія ШІ формує зворотні патчі RFC 6902 для миттєвого Undo/Redo, а DAG-автоматизації виконуються без лімітів у межах вашого простору.`
      : `Pagina «${invoer.pagina.titel}» (${invoer.pagina.secties.length} secties, thema «${invoer.thema.naam}») draait zelfstandig zonder kosten (0 €): elke AI-actie maakt omkeerbare RFC 6902-patches voor Undo/Redo en DAG-automatiseringen werken onbeperkt binnen uw ruimte.`;
  }

  return {
    samenvatting: taal === 'uk' ? 'Контекстна підказка ШІ Aria готова.' : 'Contextuele uitleg van Aria AI is klaar.',
    operaties: [],
    actieSoort: 'hoe_werkt_dit',
    alleenAdvies: true,
    uitlegTekst: uitleg,
  };
}

/**
 * Детермінований офлайн-синтезатор ШІ-правок рівня `Aria` (0 €, працює без зовнішніх ключів і як надійний fallback).
 */
export function synthetiseerOfflineAiVoorstel(invoer: {
  opdracht: string;
  pagina: SitePagina;
  thema: SiteThemaTokens;
  geselecteerdSectieId?: string | null;
  geselecteerdElementId?: string | null;
  modus?: 'blokken' | 'zandbak';
  actieSoort?: AriaActieSoort;
  taal?: BouwerTaal;
}): SiteAiVoorstel {
  const taal = invoer.taal ?? 'uk';
  const tekst = invoer.opdracht.toLowerCase();

  // Явний виклик однієї з 5 швидких контекстних дій рівня Aria
  if (invoer.actieSoort === 'hoe_werkt_dit') {
    return synthesiseerUitleg(invoer, taal);
  }
  if (invoer.actieSoort === 'controleer_a11y_en_seo') {
    return synthesiseerA11yEnSeo(invoer.pagina, invoer.thema, taal);
  }
  if (invoer.actieSoort === 'kies_merk_en_contrast') {
    return synthesiseerMerkEnContrast(invoer.pagina, invoer.thema, invoer.opdracht, taal);
  }
  if (invoer.actieSoort === 'herschrijf_tekst') {
    const doel = vindDoelElement(invoer.pagina, invoer.geselecteerdSectieId, invoer.geselecteerdElementId);
    if (doel) {
      const nieuw = synthesiseerHerschrijfTekst(doel.element, invoer.opdracht, taal);
      return {
        samenvatting: taal === 'uk'
          ? `Переписано текст елемента «${doel.element.tekst?.slice(0, 28) || doel.element.soort}» без зміни макета.`
          : `Tekst van element «${doel.element.tekst?.slice(0, 28) || doel.element.soort}» herschreven.`,
        operaties: [{
          actie: 'wijzig_element',
          elementId: doel.element.id,
          patch: nieuw,
        }],
        actieSoort: 'herschrijf_tekst',
      };
    }
  }
  if (invoer.actieSoort === 'genereer_sectie') {
    const sjabloonId = bepaalSjabloonUitTekst(tekst);
    const geselectIdx = invoer.geselecteerdSectieId
      ? invoer.pagina.secties.findIndex((s) => s.id === invoer.geselecteerdSectieId)
      : -1;
    const index = geselectIdx >= 0 ? geselectIdx + 1 : undefined;
    return {
      samenvatting: taal === 'uk'
        ? `Згенеровано новий розділ (${sjabloonId}) у стилі бренду «${invoer.thema.naam}».`
        : `Nieuwe sectie (${sjabloonId}) gegenereerd in merkstijl «${invoer.thema.naam}».`,
      operaties: [{ actie: 'voeg_sectie_toe', sjabloonId, ...(index !== undefined ? { index } : {}) }],
      actieSoort: 'genereer_sectie',
    };
  }

  // Режим пісочниці: створюємо інтерактивний HTML/CSS/JS віджет
  if (invoer.modus === 'zandbak' || /калькулятор|віджет|widget|calculator|таймер|timer|конвертер/.test(tekst)) {
    const isTimer = /таймер|відлік|timer|countdown/.test(tekst);
    if (isTimer) {
      return {
        samenvatting: taal === 'uk'
          ? 'Створено інтерактивний віджет зворотного відліку в ізольованій пісочниці.'
          : 'Interactieve aftelwidget gemaakt in geïsoleerde zandbak.',
        operaties: [{
          actie: 'zet_zandbak_widget',
          sectieId: invoer.geselecteerdSectieId || undefined,
          titel: taal === 'uk' ? 'Таймер запуску' : 'Lanceringstimer',
          html: `<div class="tm"><strong>${taal === 'uk' ? 'До старту пропозиції' : 'Tot aan de start'}</strong><div id="klok" class="klok">02:45:00</div><button id="pause" type="button">${taal === 'uk' ? 'Пауза / Старт' : 'Pauze / Start'}</button></div>`,
          css: `.tm{font-family:system-ui,sans-serif;padding:22px;border-radius:16px;background:${invoer.thema.oppervlak};color:${invoer.thema.tekst};border:1px solid ${invoer.thema.rand};display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:14px}.klok{font-size:28px;font-weight:800;font-variant-numeric:tabular-nums;color:${invoer.thema.primair}}button{padding:10px 16px;border-radius:10px;border:0;background:${invoer.thema.primair};color:#fff;font-weight:600;cursor:pointer}`,
          js: `let sec=9900,aan=true;const el=document.getElementById('klok');setInterval(()=>{if(!aan)return;sec=Math.max(0,sec-1);const h=String(Math.floor(sec/3600)).padStart(2,'0'),m=String(Math.floor((sec%3600)/60)).padStart(2,'0'),s=String(sec%60).padStart(2,'0');el.textContent=h+':'+m+':'+s;},1000);document.getElementById('pause').addEventListener('click',()=>{aan=!aan;});`,
          hoogtePx: 120,
        }],
      };
    }
    const w = maakNieuwElement('widget-zandbak', taal, invoer.thema);
    return {
      samenvatting: taal === 'uk'
        ? 'Додано інтерактивний калькулятор у безпечній пісочниці без доступу до основної сторінки.'
        : 'Interactieve calculator toegevoegd in veilige zandbak.',
      operaties: [{
        actie: 'zet_zandbak_widget',
        sectieId: invoer.geselecteerdSectieId || undefined,
        titel: w.naam || 'Calculator',
        html: w.zandbak!.html,
        css: w.zandbak!.css,
        js: w.zandbak!.js,
        hoogtePx: w.zandbak!.hoogtePx,
      }],
    };
  }

  // Автовизначення пояснення або перевірки A11y/SEO з тексту запиту
  if (/як це працює|поясни|допомог|hoe werkt|uitleg/.test(tekst)) {
    return synthesiseerUitleg(invoer, taal);
  }
  if (/a11y|доступніст|wcag|seo|аудит|перевір.*контраст|controleer/.test(tekst)) {
    return synthesiseerA11yEnSeo(invoer.pagina, invoer.thema, taal);
  }

  // Зміна теми / палітри
  if (/темн|dark|ноч|ніч|donker|неон|neon/.test(tekst)) {
    const t = themaVoor(/неон|neon/.test(tekst) ? 'nacht-neon' : 'grafiet-studio');
    return {
      samenvatting: taal === 'uk' ? `Перемкнено оформлення на темну тему «${t.naam}».` : `Ontwerp omgezet naar donker thema «${t.naam}».`,
      operaties: [{ actie: 'wijzig_thema', themaPatch: t }],
      actieSoort: 'kies_merk_en_contrast',
    };
  }
  if (/світл|біл|licht|мінімал|minimaal|зелен|смарагд|nat/.test(tekst)) {
    const t = themaVoor(/зелен|смарагд|nat/.test(tekst) ? 'smaragd-natuur' : 'harmony-warm');
    return {
      samenvatting: taal === 'uk' ? `Оновлено палітру сайту на «${t.naam}».` : `Kleurenpalet bijgewerkt naar «${t.naam}».`,
      operaties: [{ actie: 'wijzig_thema', themaPatch: t }],
      actieSoort: 'kies_merk_en_contrast',
    };
  }

  // Покращення макета вибраного розділу
  if (invoer.geselecteerdSectieId && /макет|покращ|вирівн|layout|verbeter|сітк|raster|компакт/.test(tekst)) {
    const varVariant = /компакт|compact/.test(tekst) ? 'compact' : /сітк|карт|raster|kaart/.test(tekst) ? 'kaart-raster' : 'rustig';
    return {
      samenvatting: taal === 'uk' ? 'Покращено відступи, вирівнювання та сітку вибраного розділу.' : 'Witruimte en indeling van de gekozen sectie verbeterd.',
      operaties: [{ actie: 'verbeter_indeling', sectieId: invoer.geselecteerdSectieId, stijlVariant: varVariant }],
    };
  }

  // Правка тексту вибраного елемента
  if (invoer.geselecteerdElementId && /текст|заголов|кнопк|перепис|коротш|tekst|knop|titel|herschrijf/.test(tekst)) {
    const doel = vindDoelElement(invoer.pagina, invoer.geselecteerdSectieId, invoer.geselecteerdElementId);
    const nieuw = doel ? synthesiseerHerschrijfTekst(doel.element, invoer.opdracht, taal) : {
      tekst: taal === 'uk' ? 'Чіткий результат за лічені хвилини' : 'Direct resultaat zonder omwegen',
    };
    return {
      samenvatting: taal === 'uk' ? 'Оновлено формулювання вибраного елемента у виразному стилі.' : 'Tekst van het gekozen element aangescherpt.',
      operaties: [{
        actie: 'wijzig_element',
        elementId: invoer.geselecteerdElementId,
        patch: nieuw,
      }],
      actieSoort: 'herschrijf_tekst',
    };
  }

  // Визначення типу нової секції за ключовими словами
  const sjabloonId = bepaalSjabloonUitTekst(tekst);
  return {
    samenvatting: taal === 'uk'
      ? `Додано готовий структурований розділ (${sjabloonId}) у стилі вашого бренду.`
      : `Gestructureerde sectie (${sjabloonId}) in uw merkstijl toegevoegd.`,
    operaties: [{ actie: 'voeg_sectie_toe', sjabloonId }],
    actieSoort: 'genereer_sectie',
  };
}
