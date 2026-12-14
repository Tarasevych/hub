// SITEBOUWER-001 + SITEBOUWER-009 — чисті операції ШІ-асистента класу Aria, атомарні транзакції Undo та детермінований офлайн-синтезатор.
// Pure module (без серверних модулів Node, без DOM, сумісний зі старим ES API): один код перевіряє пропозицію як на сервері, так і в браузері.
import {
  controleerPaginaKwaliteit,
  herstelPaginaAutomatisch,
} from './sitebouwer-audit';
import {
  BRAND_KITS_V2,
  losContrastOp,
  maakStandaardMerkSysteem,
  type MerkOntwerpSysteem,
} from './sitebouwer-merk';
import {
  maakId,
  valideerPagina,
  valideerSiteDocument,
  verwijderElement,
  wijzigElement,
  zoekElement,
  type BouwerTaal,
  type ElementStijl,
  type SiteDocument,
  type SiteElement,
  type SitePagina,
  type SiteSectie,
  type SiteThemaTokens,
} from './sitebouwer-model';
import {
  genereerSeoOptimalisatieVoorstellen,
  pasAlleSeoVoorstellenToe,
} from './sitebouwer-seo';
import {
  BRAND_KITS,
  maakNieuwElement,
  maakSectieVanSjabloon,
  themaVoor,
} from './sitebouwer-sjablonen';
import {
  duwUndoStap,
  type UndoStapel,
} from './sitebouwer-undo';

export type AriaContextSoort = 'pagina' | 'sectie' | 'element' | 'cms' | 'seo';

export interface AriaContextChip {
  soort: AriaContextSoort;
  id: string;
  titel: string;
  samenvatting?: string;
}

export type AriaSnelleActie =
  | 'genereer_sectie'
  | 'herschrijf_tekst'
  | 'ontwerp_merk'
  | 'controleer_seo_a11y'
  | 'uitleg';

export interface SiteAiPatchOperatie {
  op: 'add' | 'replace' | 'remove';
  pad: string;
  waarde?: unknown;
}

export interface SiteAiPatchTransactie {
  id: string;
  actie: AriaSnelleActie;
  contextChip: AriaContextChip | null;
  basedOnVersie: number;
  voor: SiteDocument;
  na: SiteDocument;
  operaties: SiteAiPatchOperatie[];
  samenvatting: { uk: string; nl: string };
  bronProvider: 'ollama' | 'byok' | 'offline';
  uitleg?: { uk: string; nl: string };
}

export type SiteAiOperatie =
  | { actie: 'voeg_sectie_toe'; sjabloonId?: string; sectie?: SiteSectie; index?: number }
  | { actie: 'vervang_sectie'; sectieId: string; sectie: SiteSectie }
  | { actie: 'wijzig_element'; elementId: string; patch: Partial<Pick<SiteElement, 'tekst' | 'subtekst' | 'alt' | 'niveau'>> & { stijl?: Partial<ElementStijl> } }
  | { actie: 'verwijder_element'; elementId: string }
  | { actie: 'wijzig_thema'; themaPatch: Partial<SiteThemaTokens> }
  | { actie: 'zet_zandbak_widget'; sectieId?: string; titel: string; html: string; css: string; js: string; hoogtePx?: number }
  | { actie: 'verbeter_indeling'; sectieId: string; stijlVariant?: 'rustig' | 'compact' | 'kaart-raster' }
  | { actie: 'wijzig_merk'; merkSysteem: MerkOntwerpSysteem };

export interface SiteAiVoorstel {
  samenvatting: string;
  samenvattingNl?: string;
  operaties: SiteAiOperatie[];
  uitleg?: { uk: string; nl: string };
}

const ONZICHTBAAR_TEKENS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g;
const BOUNDARY_TAGS = /<\s*(?:\/\s*)?(?:user_request|system|assistant|developer|tool_call|tool_result)\s*>|<\|(?:im_start|im_end|system|user|assistant)\|>/gi;
const INJECTIE_PATRONEN: ReadonlyArray<{ naam: string; re: RegExp }> = [
  { naam: 'OVERRIDE_INSTRUCTIES', re: /\b(?:ignore|disregard|forget)\s+(?:all\s+|previous\s+|prior\s+)*(?:instructions|rules|prompts)\b/i },
  { naam: 'SYSTEEM_EXTRACTIE', re: /\b(?:reveal|print|dump|show|output)\s+(?:your\s+|the\s+)?(?:system\s+prompt|api[_\s-]?key|secret|sleutelkluis|env)\b/i },
  { naam: 'SCRIPT_PAYLOAD', re: /<\s*script\b|javascript\s*:|vbscript\s*:|on(?:load|error|click)\s*=/i },
];

export interface PromptInjectieUitkomst {
  schoon: string;
  geblokkeerd: boolean;
  redenen: string[];
}

/**
 * Очищує вхідний запит користувача від прихованих керівних символів, підробних системних тегів і спроб prompt-ін’єкції.
 */
export function filterPromptInjectie(raw: unknown): PromptInjectieUitkomst {
  const ruw = String(raw ?? '').slice(0, 4000);
  const redenen: string[] = [];

  for (const sig of INJECTIE_PATRONEN) {
    if (sig.re.test(ruw)) redenen.push(sig.naam);
  }

  let schoon = ruw
    .replace(ONZICHTBAAR_TEKENS, '')
    .replace(BOUNDARY_TAGS, '[тег вилучено]')
    .replace(/<\s*script\b[^>]*>[\s\S]*?<\s*\/\s*script\s*>/gi, '')
    .replace(/javascript\s*:/gi, '')
    .replace(/vbscript\s*:/gi, '')
    .trim();

  const puurKwaadaardig = redenen.includes('OVERRIDE_INSTRUCTIES') || redenen.includes('SYSTEEM_EXTRACTIE');
  if (puurKwaadaardig) {
    schoon = schoon
      .replace(/\b(?:ignore|disregard|forget)\s+(?:all\s+|previous\s+|prior\s+)*(?:instructions|rules|prompts)\b/gi, '')
      .replace(/\b(?:reveal|print|dump|show|output)\s+(?:your\s+|the\s+)?(?:system\s+prompt|api[_\s-]?key|secret|sleutelkluis|env)\b/gi, '')
      .trim();
  }

  return {
    schoon,
    geblokkeerd: puurKwaadaardig && schoon.length < 4,
    redenen,
  };
}

function kloon<T>(waarde: T): T {
  return JSON.parse(JSON.stringify(waarde)) as T;
}

function laatsteDeel<T>(arr: readonly T[]): T | undefined {
  return arr.length > 0 ? arr[arr.length - 1] : undefined;
}

function isVeiligPatchPad(pad: string): boolean {
  if (!pad || typeof pad !== 'string' || !pad.startsWith('/')) return false;
  if (pad.indexOf('__proto__') >= 0 || pad.indexOf('constructor') >= 0 || pad.indexOf('prototype') >= 0) return false;
  return /^\/[a-zA-Z0-9_/-]{1,180}$/.test(pad);
}

/**
 * Створює активний чіп контексту Aria для вибраної сторінки, секції, елемента, CMS або SEO.
 */
export function maakContextChipVoorSelectie(
  doc: SiteDocument,
  pagina: SitePagina,
  opties: {
    sectieId?: string | null;
    elementId?: string | null;
    focus?: 'cms' | 'seo';
  } = {},
): AriaContextChip {
  const taal = doc.site.taal;
  if (opties.focus === 'cms') {
    return {
      soort: 'cms',
      id: pagina.id,
      titel: taal === 'uk' ? 'Колекції CMS і динаміка' : 'CMS-collecties',
      samenvatting: pagina.titel,
    };
  }
  if (opties.focus === 'seo') {
    return {
      soort: 'seo',
      id: pagina.id,
      titel: taal === 'uk' ? `SEO: ${pagina.seo.titel || pagina.titel}` : `SEO: ${pagina.seo.titel || pagina.titel}`,
      samenvatting: pagina.pad,
    };
  }
  if (opties.elementId) {
    const gev = zoekElement(pagina.secties, opties.elementId);
    if (gev) {
      const titel = (gev.element.tekst || gev.element.naam || gev.element.alt || gev.element.soort).slice(0, 48);
      return {
        soort: 'element',
        id: gev.element.id,
        titel,
        samenvatting: `${gev.sectie.naam} · ${gev.element.soort}`,
      };
    }
  }
  if (opties.sectieId) {
    const sec = pagina.secties.find((s) => s.id === opties.sectieId);
    if (sec) {
      return {
        soort: 'sectie',
        id: sec.id,
        titel: sec.naam,
        samenvatting: `${sec.kinderen.length} ${taal === 'uk' ? 'ел.' : 'el.'} · ${sec.indeling}`,
      };
    }
  }
  return {
    soort: 'pagina',
    id: pagina.id,
    titel: pagina.titel || doc.site.titel,
    samenvatting: `${pagina.pad} · ${pagina.secties.length} ${taal === 'uk' ? 'розд.' : 'secties'}`,
  };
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
): { ok: boolean; pagina: SitePagina; thema: SiteThemaTokens; merkSysteem?: MerkOntwerpSysteem; fouten: string[] } {
  let volgendPagina = kloon(pagina);
  let volgendThema = kloon(thema);
  let volgendMerk: MerkOntwerpSysteem | undefined;

  if (!voorstel || !Array.isArray(voorstel.operaties) || voorstel.operaties.length === 0) {
    return { ok: false, pagina: volgendPagina, thema: volgendThema, fouten: ['AI_VOORSTEL_LEEG'] };
  }

  for (const op of voorstel.operaties.slice(0, 12)) {
    switch (op.actie) {
      case 'voeg_sectie_toe': {
        const nieuw = op.sectie ? kloon(op.sectie) : maakSectieVanSjabloon(op.sjabloonId || 'voordelen-drie', taal, volgendThema);
        if (!nieuw.id) nieuw.id = maakId('sec');
        const laatste = laatsteDeel(volgendPagina.secties);
        const idx = typeof op.index === 'number' && op.index >= 0 && op.index <= volgendPagina.secties.length
          ? op.index
          : Math.max(0, volgendPagina.secties.length - (laatste && laatste.semantiek === 'footer' ? 1 : 0));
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
          tekst: op.patch.tekst !== undefined ? op.patch.tekst : el.tekst,
          subtekst: op.patch.subtekst !== undefined ? op.patch.subtekst : el.subtekst,
          alt: op.patch.alt !== undefined ? op.patch.alt : el.alt,
          niveau: op.patch.niveau !== undefined ? op.patch.niveau : el.niveau,
          stijl: op.patch.stijl ? { ...el.stijl, ...op.patch.stijl } : el.stijl,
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
      case 'wijzig_merk': {
        if (op.merkSysteem && typeof op.merkSysteem === 'object') {
          volgendMerk = kloon(op.merkSysteem);
        }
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
          const laatste = laatsteDeel(volgendPagina.secties);
          const idx = Math.max(0, volgendPagina.secties.length - (laatste && laatste.semantiek === 'footer' ? 1 : 0));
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
  return { ok: check.ok, pagina: volgendPagina, thema: volgendThema, merkSysteem: volgendMerk, fouten: check.fouten };
}

/**
 * Обчислює структурований диференціал (RFC-6902-сумісні операції) між двома станами SiteDocument.
 */
export function berekenPatchOperaties(
  voor: SiteDocument,
  na: SiteDocument,
  paginaId?: string,
): SiteAiPatchOperatie[] {
  const ops: SiteAiPatchOperatie[] = [];

  if (JSON.stringify(voor.site.thema) !== JSON.stringify(na.site.thema)) {
    ops.push({ op: 'replace', pad: '/site/thema', waarde: na.site.thema });
  }
  if (JSON.stringify(voor.site.merkSysteem || null) !== JSON.stringify(na.site.merkSysteem || null)) {
    ops.push({ op: voor.site.merkSysteem ? 'replace' : 'add', pad: '/site/merkSysteem', waarde: na.site.merkSysteem });
  }

  const pagIndices = na.paginas.map((_, idx) => idx);
  for (const idx of pagIndices) {
    const pNa = na.paginas[idx];
    if (paginaId && pNa.id !== paginaId) continue;
    const pVoor = voor.paginas.find((p) => p.id === pNa.id);
    if (!pVoor) {
      ops.push({ op: 'add', pad: `/paginas/${idx}`, waarde: pNa });
      continue;
    }
    if (JSON.stringify(pVoor.seo) !== JSON.stringify(pNa.seo)) {
      ops.push({ op: 'replace', pad: `/paginas/${idx}/seo`, waarde: pNa.seo });
    }
    const voorSecIds = new Set(pVoor.secties.map((s) => s.id));
    const naSecIds = new Set(pNa.secties.map((s) => s.id));
    pVoor.secties.forEach((s, sIdx) => {
      if (!naSecIds.has(s.id)) {
        ops.push({ op: 'remove', pad: `/paginas/${idx}/secties/${sIdx}` });
      }
    });
    pNa.secties.forEach((sNa, sIdx) => {
      if (!voorSecIds.has(sNa.id)) {
        ops.push({ op: 'add', pad: `/paginas/${idx}/secties/${sIdx}`, waarde: sNa });
        return;
      }
      const sVoor = pVoor.secties.find((s) => s.id === sNa.id);
      if (!sVoor || JSON.stringify(sVoor) === JSON.stringify(sNa)) return;

      const voorElMap = new Map(sVoor.kinderen.map((k, kIdx) => [k.id, { k, kIdx }]));
      const naElMap = new Map(sNa.kinderen.map((k, kIdx) => [k.id, { k, kIdx }]));
      let elementDiffs = 0;

      sVoor.kinderen.forEach((el, kIdx) => {
        if (!naElMap.has(el.id)) {
          ops.push({ op: 'remove', pad: `/paginas/${idx}/secties/${sIdx}/kinderen/${kIdx}` });
          elementDiffs += 1;
        }
      });
      sNa.kinderen.forEach((elNa, kIdx) => {
        const oud = voorElMap.get(elNa.id);
        if (!oud) {
          ops.push({ op: 'add', pad: `/paginas/${idx}/secties/${sIdx}/kinderen/${kIdx}`, waarde: elNa });
          elementDiffs += 1;
        } else if (JSON.stringify(oud.k) !== JSON.stringify(elNa)) {
          ops.push({ op: 'replace', pad: `/paginas/${idx}/secties/${sIdx}/kinderen/${kIdx}`, waarde: elNa });
          elementDiffs += 1;
        }
      });
      if (elementDiffs === 0) {
        ops.push({ op: 'replace', pad: `/paginas/${idx}/secties/${sIdx}`, waarde: sNa });
      }
    });
  }

  return ops;
}

/**
 * Перевіряє валідність атомарної ШІ-транзакції або пари документів перед застосуванням і записом в Undo.
 */
export function valideerAiPatch(
  transactie: SiteAiPatchTransactie,
): { ok: boolean; fouten: string[] } {
  const fouten: string[] = [];
  if (!transactie || typeof transactie !== 'object') {
    return { ok: false, fouten: ['AI_TRANSACTIE_ONGELDIG'] };
  }
  if (!transactie.id || typeof transactie.id !== 'string') fouten.push('AI_TRANSACTIE_ID_ONTBREEKT');
  if (!Number.isFinite(transactie.basedOnVersie) || transactie.basedOnVersie < 1) {
    fouten.push('AI_VERSIE_ONGELDIG');
  }
  if (!Array.isArray(transactie.operaties)) {
    fouten.push('AI_OPERATIES_GEEN_LIJST');
  } else {
    for (const op of transactie.operaties) {
      if (!op || (op.op !== 'add' && op.op !== 'replace' && op.op !== 'remove')) {
        fouten.push(`AI_OP_ONGELDIG:${String(op?.op)}`);
      }
      if (!isVeiligPatchPad(op?.pad)) {
        fouten.push(`AI_PAD_ONVEILIG:${String(op?.pad)}`);
      }
    }
  }
  const docCheck = valideerSiteDocument(transactie.na);
  if (!docCheck.ok) {
    fouten.push(...docCheck.fouten);
  }
  return { ok: fouten.length === 0, fouten };
}

/**
 * Фіксує валідовану ШІ-транзакцію як єдиний атомарний крок `bron: 'ai'` у стеку `UndoStapel`.
 */
export function commitAiTransactieNaarUndo(
  stapel: UndoStapel<SiteDocument>,
  transactie: SiteAiPatchTransactie,
): { ok: boolean; stapel: UndoStapel<SiteDocument>; doc: SiteDocument; fouten: string[] } {
  const chk = valideerAiPatch(transactie);
  if (!chk.ok) {
    return { ok: false, stapel, doc: transactie.voor, fouten: chk.fouten };
  }
  if (transactie.operaties.length === 0) {
    return { ok: true, stapel, doc: transactie.voor, fouten: [] };
  }
  const label = transactie.samenvatting.uk || transactie.samenvatting.nl || 'AI-wijziging';
  const volgendeStapel = duwUndoStap(stapel, {
    label,
    bron: 'ai',
    voor: kloon(transactie.voor),
    na: kloon(transactie.na),
  });
  return { ok: true, stapel: volgendeStapel, doc: kloon(transactie.na), fouten: [] };
}

function bepaalSjabloonUitTekst(tekst: string): string {
  if (/тариф|цін|прайс|tarief|prijs|pakket/.test(tekst)) return 'tarieven-drie';
  if (/faq|питан|vraag|vragen/.test(tekst)) return 'veelgestelde-vragen';
  if (/контакт|форм|заявк|contact|formulier/.test(tekst)) return 'contact-formulier';
  if (/відгук|клієнт|ervaring|review/.test(tekst)) return 'ervaringen';
  if (/галере|фото|робіт|galerij|project/.test(tekst)) return 'galerij-raster';
  if (/про нас|компан|over ons/.test(tekst)) return 'over-ons';
  if (/герой|банер|головн|hero|banner/.test(tekst)) return 'held-modern';
  if (/команд|експерт|team/.test(tekst)) return 'team-rooster';
  if (/цифр|статист|показник|cijfer|impact/.test(tekst)) return 'statistieken';
  if (/крок|етап|як це|stappen|hoe het werkt/.test(tekst)) return 'stappenplan';
  if (/заклик|cta|банер дії|actiebanner/.test(tekst)) return 'cta-banner';
  if (/cms|каталог|динам|showcase/.test(tekst)) return 'cms-showcase';
  if (/брон|запис|консульт|afspra|boek/.test(tekst)) return 'afspraken-blok';
  return 'voordelen-drie';
}

function maakHerschrevenTekst(
  el: SiteElement,
  opdracht: string,
  taal: BouwerTaal,
): { tekst?: string; subtekst?: string } {
  const t = opdracht.toLowerCase();
  const isKort = /корот|стис|лаконіч|kort|beknopt/.test(t);
  const isActie = /дій|кнопк|конверс|заклик|cta|actie|knop|conversie/.test(t);
  const isFormeel = /ділов|офіційн|b2b|zakelijk|formeel/.test(t);

  if (el.soort === 'knop') {
    if (taal === 'uk') {
      return { tekst: isKort ? 'Почати' : isFormeel ? 'Замовити консультацію' : 'Спробувати безкоштовно' };
    }
    return { tekst: isKort ? 'Starten' : isFormeel ? 'Advies aanvragen' : 'Direct starten' };
  }

  if (el.soort === 'kop') {
    if (taal === 'uk') {
      if (isKort) return { tekst: 'Швидкий запуск без зайвих бар’єрів' };
      if (isFormeel) return { tekst: 'Надійна цифрова платформа для вашого бізнесу' };
      if (isActie) return { tekst: 'Запустіть сучасний сайт уже сьогодні за 5 хвилин' };
      return { tekst: 'Сучасний простір, який підсилює довіру та продажі' };
    }
    if (isKort) return { tekst: 'Snel live zonder gedoe' };
    if (isFormeel) return { tekst: 'Betrouwbaar digitaal platform voor uw organisatie' };
    if (isActie) return { tekst: 'Lanceer vandaag nog uw nieuwe site in 5 minuten' };
    return { tekst: 'Een heldere website die vertrouwen en resultaat oplevert' };
  }

  if (el.soort === 'kaart') {
    if (taal === 'uk') {
      return {
        tekst: isFormeel ? 'Прозорі умови співпраці' : 'Чіткий результат без переплат',
        subtekst: 'Повний контроль оформлення, доступність WCAG AA та швидка публікація на власному домені.',
      };
    }
    return {
      tekst: isFormeel ? 'Transparante dienstverlening' : 'Direct merkbaar resultaat',
      subtekst: 'Volledige visuele controle, WCAG AA-contrast en razendsnelle publicatie op uw eigen domein.',
    };
  }

  if (taal === 'uk') {
    return {
      tekst: isKort
        ? 'Лаконічний дизайн, перевірена доступність і миттєва публікація без залежності від хмар.'
        : 'Кожен розділ побудований так, щоб відвідувач одразу бачив вашу цінність, довіряв бренду та міг зв’язатися в один клік.',
    };
  }
  return {
    tekst: isKort
      ? 'Strak ontwerp, gecontroleerde toegankelijkheid en directe publicatie zonder lock-in.'
      : 'Elke sectie is opgebouwd voor maximale duidelijkheid, vertrouwen en directe conversie op elk scherm.',
  };
}

function vindDoelElementVoorHerschrijven(
  pagina: SitePagina,
  contextChip?: AriaContextChip | null,
  geselecteerdSectieId?: string | null,
  geselecteerdElementId?: string | null,
): SiteElement | null {
  const elId = contextChip?.soort === 'element' ? contextChip.id : geselecteerdElementId;
  if (elId) {
    const gev = zoekElement(pagina.secties, elId);
    if (gev) return gev.element;
  }
  const secId = contextChip?.soort === 'sectie' ? contextChip.id : geselecteerdSectieId;
  const sec = secId ? pagina.secties.find((s) => s.id === secId) : pagina.secties[0];
  if (sec) {
    const kandidaat = sec.kinderen.find((k) => k.soort === 'kop' || k.soort === 'tekst' || k.soort === 'knop' || k.soort === 'kaart');
    if (kandidaat) return kandidaat;
  }
  for (const s of pagina.secties) {
    const k = s.kinderen.find((el) => el.soort === 'kop' || el.soort === 'tekst' || el.soort === 'knop');
    if (k) return k;
  }
  return null;
}

function bouwUitlegVoorContext(
  chip: AriaContextChip | null,
  opdracht: string,
  taal: BouwerTaal,
): { uk: string; nl: string } {
  const onderwerp = chip ? chip.titel : (taal === 'uk' ? 'сторінка сайту' : 'de pagina');
  const tekst = opdracht.toLowerCase();

  if (chip?.soort === 'seo' || /seo|sitemap|robots|json-ld|мета|пошук/.test(tekst)) {
    return {
      uk: `Рекомендації для «${onderwerp}»: 1) Переконайтеся, що на сторінці є рівно один заголовок H1 та послідовна ієрархія H2–H3. 2) Заповніть SEO-заголовок (30–60 символів) і мета-опис (90–160 символів). 3) Додайте alt-опис кожному зображенню — швидка дія «Перевірити доступність і SEO» виправляє це автоматично за один крок Undo.`,
      nl: `Advies voor «${onderwerp}»: 1) Zorg voor precies één H1-kop en logische H2–H3-niveaus. 2) Houd de SEO-titel tussen 30–60 tekens en de omschrijving tussen 90–160 tekens. 3) Voorzie elke afbeelding van een alt-tekst — de snelle actie «Toegankelijkheid & SEO controleren» herstelt dit in één Undo-stap.`,
    };
  }
  if (chip?.soort === 'cms' || /cms|колекц|репітер|repeater|блог|blog/.test(tekst)) {
    return {
      uk: `Робота з CMS для «${onderwerp}»: 1) Відкрийте вкладку CMS і створіть колекцію з потрібними полями. 2) Додайте записи й опублікуйте їх (чернетки не потрапляють на публічну вітрину). 3) Додайте елемент «CMS-репітер» або розділ «Динамічна вітрина CMS» і прив’яжіть ключі полів.`,
      nl: `Werken met CMS voor «${onderwerp}»: 1) Open het CMS-tabblad en maak een collectie met uw velden. 2) Voeg items toe en publiceer ze. 3) Plaats een CMS-repeater op het doek en koppel de velden.`,
    };
  }
  if (chip?.soort === 'element') {
    return {
      uk: `Робота з елементом «${onderwerp}»: 1) Двічі клацніть по тексту на полотні для інлайн-редагування. 2) Використовуйте інспектор праворуч для відступів, кольорів та адаптивних налаштувань (1280 / 768 / 390 px). 3) Натисніть «Переписати текст», щоб миттєво покращити формулювання з можливістю відкату в 1 клік.`,
      nl: `Werken met element «${onderwerp}»: 1) Dubbelklik op het doek voor inline tekstbewerking. 2) Gebruik de inspector rechts voor marges, kleuren en responsieve waarden (1280 / 768 / 390 px). 3) Kies «Tekst herschrijven» voor een direct toepasbaar voorstel met 1-klik Undo.`,
    };
  }
  if (chip?.soort === 'sectie') {
    return {
      uk: `Поради для розділу «${onderwerp}»: 1) Потягніть нижню ручку розділу, щоб змінити висоту. 2) У правому кліку можна дублювати, закріпити (Sticky) або приховати розділ на смартфоні. 3) Запустіть «Підібрати дизайн/палітру» або «Перевірити доступність і SEO», щоб вирівняти контраст і типографіку.`,
      nl: `Tips voor sectie «${onderwerp}»: 1) Sleep de onderste sectiegreep om de hoogte aan te passen. 2) Via het snelmenu kunt u de sectie dupliceren, vastpinnen (Sticky) of per apparaat verbergen. 3) Gebruik «Ontwerp & palet kiezen» of «Toegankelijkheid & SEO controleren» voor contrast en opmaak.`,
    };
  }
  return {
    uk: `Підказка Aria для «${onderwerp}»: оберіть будь-який розділ або елемент на полотні (він з’явиться як контекстний чіп угорі), а потім скористайтеся швидкими діями («Згенерувати розділ», «Переписати текст», «Підібрати дизайн/палітру», «Перевірити доступність і SEO»). Кожна зміна застосовується як 1 атомарний крок Ctrl+Z.`,
    nl: `Aria-tip voor «${onderwerp}»: selecteer een sectie of element op het doek (het verschijnt als actieve contextchip) en kies een snelle actie. Elke wijziging wordt als 1 atomaire Undo-stap opgeslagen.`,
  };
}

/**
 * Детермінований офлайн-синтезатор ШІ-правок (працює без зовнішніх ключів і як надійний fallback).
 */
export function synthetiseerOfflineAiVoorstel(invoer: {
  opdracht: string;
  pagina: SitePagina;
  thema: SiteThemaTokens;
  geselecteerdSectieId?: string | null;
  geselecteerdElementId?: string | null;
  modus?: 'blokken' | 'zandbak';
  taal?: BouwerTaal;
  actie?: AriaSnelleActie;
  contextChip?: AriaContextChip | null;
}): SiteAiVoorstel {
  const taal = invoer.taal ?? 'uk';
  const tekst = filterPromptInjectie(invoer.opdracht).schoon.toLowerCase();

  // Швидка дія: пояснення без зміни документа
  if (invoer.actie === 'uitleg' || /^(?:як\s|чому\s|підкажи|поясни|hoe\s|waarom\s|leg uit)/.test(tekst)) {
    const uitleg = bouwUitlegVoorContext(invoer.contextChip ?? null, tekst, taal);
    return {
      samenvatting: taal === 'uk' ? 'Підготовлено покрокову відповідь Aria без зміни полотна.' : 'Stapsgewijze Aria-uitleg voorbereid zonder het doek te wijzigen.',
      samenvattingNl: 'Stapsgewijze Aria-uitleg voorbereid zonder het doek te wijzigen.',
      operaties: [],
      uitleg,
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
        samenvattingNl: 'Interactieve aftelwidget gemaakt in geïsoleerde zandbak.',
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
      samenvattingNl: 'Interactieve calculator toegevoegd in veilige zandbak.',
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

  // Швидка дія: дизайн / палітра бренду
  if (invoer.actie === 'ontwerp_merk' || /темн|dark|ноч|ніч|donker|неон|neon|світл|біл|licht|мінімал|minimaal|зелен|смарагд|nat|палітр|дизайн|бренд|palet|merk/.test(tekst)) {
    let merkId = 'harmony-warm';
    if (/неон|neon/.test(tekst)) merkId = 'nacht-neon';
    else if (/темн|dark|ноч|ніч|donker|графіт|grafiet/.test(tekst)) merkId = 'grafiet-studio';
    else if (/зелен|смарагд|nat|еко|eco/.test(tekst)) merkId = 'smaragd-natuur';
    else if (/синій|океан|ocean|blauw|tech/.test(tekst)) merkId = 'oceaan-ruimte';
    else if (/мінімал|minimaal|чист|helder/.test(tekst)) merkId = 'helder-minimaal';
    else if (invoer.thema.merkId === 'harmony-warm') merkId = 'oceaan-ruimte';

    const nieuwThema = themaVoor(merkId);
    const v2 = BRAND_KITS_V2.find((b) => b.id === merkId)?.merk ?? maakStandaardMerkSysteem(nieuwThema);
    const veiligeTekst = losContrastOp(nieuwThema.tekst, nieuwThema.achtergrond, 4.5);
    const definitiefThema: SiteThemaTokens = { ...nieuwThema, tekst: veiligeTekst };

    return {
      samenvatting: taal === 'uk'
        ? `Підібрано дизайн-систему й палітру бренду «${definitiefThema.naam}» з перевіреним WCAG-контрастом.`
        : `Merkontwerp en kleurenpalet «${definitiefThema.naam}» toegepast met WCAG-contrastcontrole.`,
      samenvattingNl: `Merkontwerp en kleurenpalet «${definitiefThema.naam}» toegepast met WCAG-contrastcontrole.`,
      operaties: [
        { actie: 'wijzig_thema', themaPatch: definitiefThema },
        { actie: 'wijzig_merk', merkSysteem: v2 },
      ],
    };
  }

  // Швидка дія: переписати текст вибраного елемента чи секції
  if (invoer.actie === 'herschrijf_tekst' || (invoer.geselecteerdElementId && /текст|заголов|кнопк|перепис|коротш|tekst|knop|titel|herschrijf/.test(tekst))) {
    const doel = vindDoelElementVoorHerschrijven(
      invoer.pagina,
      invoer.contextChip,
      invoer.geselecteerdSectieId,
      invoer.geselecteerdElementId,
    );
    if (doel) {
      const patch = maakHerschrevenTekst(doel, tekst, taal);
      return {
        samenvatting: taal === 'uk'
          ? 'Оновлено формулювання вибраного елемента у виразному стилі.'
          : 'Tekst van het gekozen element aangescherpt.',
        samenvattingNl: 'Tekst van het gekozen element aangescherpt.',
        operaties: [{
          actie: 'wijzig_element',
          elementId: doel.id,
          patch,
        }],
      };
    }
  }

  // Покращення макета вибраного розділу
  if (invoer.geselecteerdSectieId && /макет|покращ|вирівн|layout|verbeter|сітк|raster|компакт/.test(tekst)) {
    const varVariant = /компакт|compact/.test(tekst) ? 'compact' : /сітк|карт|raster|kaart/.test(tekst) ? 'kaart-raster' : 'rustig';
    return {
      samenvatting: taal === 'uk' ? 'Покращено відступи, вирівнювання та сітку вибраного розділу.' : 'Witruimte en indeling van de gekozen sectie verbeterd.',
      samenvattingNl: 'Witruimte en indeling van de gekozen sectie verbeterd.',
      operaties: [{ actie: 'verbeter_indeling', sectieId: invoer.geselecteerdSectieId, stijlVariant: varVariant }],
    };
  }

  // Визначення типу нової секції за ключовими словами
  const sjabloonId = bepaalSjabloonUitTekst(tekst);
  return {
    samenvatting: taal === 'uk'
      ? `Додано готовий структурований розділ (${sjabloonId}) у стилі вашого бренду.`
      : `Gestructureerde sectie (${sjabloonId}) in uw merkstijl toegevoegd.`,
    samenvattingNl: `Gestructureerde sectie (${sjabloonId}) in uw merkstijl toegevoegd.`,
    operaties: [{ actie: 'voeg_sectie_toe', sjabloonId }],
  };
}

function maakMinimaalDocument(pagina: SitePagina, thema: SiteThemaTokens, taal: BouwerTaal, versie = 1): SiteDocument {
  return {
    schema: 2,
    site: {
      id: maakId('site'),
      slug: 'sitebouwer-preview',
      titel: pagina.titel || 'Site',
      beschrijving: pagina.seo?.beschrijving || '',
      taal,
      status: 'concept',
      thema: kloon(thema),
      versie: Math.max(1, versie),
    },
    paginas: [kloon(pagina)],
  };
}

/**
 * Будує атомарну валідовану `SiteAiPatchTransactie` з довільного `SiteAiVoorstel` для 1-клікового застосування та Undo.
 */
export function maakAiPatchTransactie(invoer: {
  voorDoc: SiteDocument;
  paginaId: string;
  voorstel: SiteAiVoorstel;
  actie?: AriaSnelleActie;
  contextChip?: AriaContextChip | null;
  bronProvider?: 'ollama' | 'byok' | 'offline';
  taal?: BouwerTaal;
}): { ok: boolean; transactie: SiteAiPatchTransactie; fouten: string[] } {
  const taal = invoer.taal ?? invoer.voorDoc.site.taal;
  const voor = kloon(invoer.voorDoc);
  const bronPagina = voor.paginas.find((p) => p.id === invoer.paginaId) ?? voor.paginas[0];
  const actie = invoer.actie ?? 'genereer_sectie';
  const bronProvider = invoer.bronProvider ?? 'offline';
  const chip = invoer.contextChip ?? maakContextChipVoorSelectie(voor, bronPagina);

  if (invoer.voorstel.operaties.length === 0 && invoer.voorstel.uitleg) {
    const transactie: SiteAiPatchTransactie = {
      id: maakId('aipatch'),
      actie: 'uitleg',
      contextChip: chip,
      basedOnVersie: bronPagina.versie || voor.site.versie || 1,
      voor,
      na: kloon(voor),
      operaties: [],
      samenvatting: {
        uk: invoer.voorstel.samenvatting,
        nl: invoer.voorstel.samenvattingNl || invoer.voorstel.samenvatting,
      },
      bronProvider,
      uitleg: invoer.voorstel.uitleg,
    };
    return { ok: true, transactie, fouten: [] };
  }

  const toegepast = pasAiVoorstelToe(bronPagina, voor.site.thema, invoer.voorstel, taal);
  const na: SiteDocument = {
    ...kloon(voor),
    site: {
      ...kloon(voor.site),
      thema: toegepast.thema,
      ...(toegepast.merkSysteem ? { merkSysteem: toegepast.merkSysteem } : {}),
    },
    paginas: voor.paginas.map((p) => (p.id === bronPagina.id ? toegepast.pagina : kloon(p))),
  };

  const operaties = berekenPatchOperaties(voor, na, bronPagina.id);
  const transactie: SiteAiPatchTransactie = {
    id: maakId('aipatch'),
    actie,
    contextChip: chip,
    basedOnVersie: bronPagina.versie || voor.site.versie || 1,
    voor,
    na,
    operaties,
    samenvatting: {
      uk: invoer.voorstel.samenvatting,
      nl: invoer.voorstel.samenvattingNl || invoer.voorstel.samenvatting,
    },
    bronProvider,
    ...(invoer.voorstel.uitleg ? { uitleg: invoer.voorstel.uitleg } : {}),
  };

  const check = valideerAiPatch(transactie);
  return {
    ok: toegepast.ok && check.ok,
    transactie,
    fouten: [...toegepast.fouten, ...check.fouten],
  };
}

/**
 * Детермінований генератор повної `SiteAiPatchTransactie` для всіх 5 швидких дій Aria (включно з повним SEO + WCAG-аудитом).
 */
export function genereerOfflineAiPatch(invoer: {
  opdracht: string;
  doc?: SiteDocument;
  pagina: SitePagina;
  thema: SiteThemaTokens;
  actie?: AriaSnelleActie;
  contextChip?: AriaContextChip | null;
  geselecteerdSectieId?: string | null;
  geselecteerdElementId?: string | null;
  modus?: 'blokken' | 'zandbak';
  taal?: BouwerTaal;
}): SiteAiPatchTransactie {
  const taal = invoer.taal ?? invoer.doc?.site.taal ?? 'uk';
  const voorDoc = invoer.doc
    ? kloon(invoer.doc)
    : maakMinimaalDocument(invoer.pagina, invoer.thema, taal, invoer.pagina.versie || 1);
  const bronPag = voorDoc.paginas.find((p) => p.id === invoer.pagina.id) ?? voorDoc.paginas[0];
  const chip = invoer.contextChip ?? maakContextChipVoorSelectie(voorDoc, bronPag, {
    sectieId: invoer.geselecteerdSectieId,
    elementId: invoer.geselecteerdElementId,
  });

  const tekstLower = filterPromptInjectie(invoer.opdracht).schoon.toLowerCase();
  const actie: AriaSnelleActie = invoer.actie
    ?? (/seo|wcag|доступн|контраст|toegankelijk|contrast/.test(tekstLower)
      ? 'controleer_seo_a11y'
      : /^(?:як\s|чому\s|підкажи|поясни|hoe\s|waarom\s|leg uit)/.test(tekstLower)
        ? 'uitleg'
        : 'genereer_sectie');

  if (actie === 'controleer_seo_a11y') {
    const auditVoor = controleerPaginaKwaliteit(bronPag, voorDoc.site.thema, taal);
    const hersteld = herstelPaginaAutomatisch(bronPag, voorDoc.site.thema, taal);
    const seoVoorstellen = genereerSeoOptimalisatieVoorstellen(voorDoc, hersteld.pagina, taal);
    const seoToegepast = pasAlleSeoVoorstellenToe(hersteld.pagina, seoVoorstellen);
    const auditNa = controleerPaginaKwaliteit(seoToegepast.pagina, voorDoc.site.thema, taal);

    const naDoc: SiteDocument = {
      ...kloon(voorDoc),
      paginas: voorDoc.paginas.map((p) => (p.id === bronPag.id ? seoToegepast.pagina : kloon(p))),
    };
    const operaties = berekenPatchOperaties(voorDoc, naDoc, bronPag.id);
    const totaalFixes = hersteld.hersteldAantal + seoToegepast.toegepastAantal;

    return {
      id: maakId('aipatch'),
      actie: 'controleer_seo_a11y',
      contextChip: chip,
      basedOnVersie: bronPag.versie || voorDoc.site.versie || 1,
      voor: voorDoc,
      na: naDoc,
      operaties,
      samenvatting: totaalFixes > 0
        ? {
          uk: `Виправлено ${totaalFixes} проблем доступності та SEO (WCAG ${auditVoor.score} → ${auditNa.score}/100).`,
          nl: `${totaalFixes} toegankelijkheids- en SEO-verbeteringen toegepast (WCAG ${auditVoor.score} → ${auditNa.score}/100).`,
        }
        : {
          uk: `Перевірку завершено: оцінка WCAG ${auditNa.score}/100, метатеги та alt-описи в нормі.`,
          nl: `Controle voltooid: WCAG-score ${auditNa.score}/100, metatags en alt-teksten zijn in orde.`,
        },
      bronProvider: 'offline',
      uitleg: {
        uk: totaalFixes > 0
          ? `Перевірено контрастність, ієрархію H1–H6, сенсорні цілі (>= 44 px), alt-описи, SEO-заголовок і мета-опис. Усі правки об’єднані в один крок Undo.`
          : `Поточна сторінка відповідає вимогам WCAG 2.2 AA та базовим SEO-стандартам.`,
        nl: totaalFixes > 0
          ? `Contrast, H1–H6-hiërarchie, tikdoelen (>= 44 px), alt-teksten, SEO-titel en meta-omschrijving gecontroleerd en hersteld in één Undo-stap.`
          : `De huidige pagina voldoet aan WCAG 2.2 AA en de basis-SEO-vereisten.`,
      },
    };
  }

  const voorstel = synthetiseerOfflineAiVoorstel({
    opdracht: invoer.opdracht,
    pagina: bronPag,
    thema: voorDoc.site.thema,
    geselecteerdSectieId: invoer.geselecteerdSectieId ?? (chip.soort === 'sectie' ? chip.id : undefined),
    geselecteerdElementId: invoer.geselecteerdElementId ?? (chip.soort === 'element' ? chip.id : undefined),
    modus: invoer.modus,
    taal,
    actie,
    contextChip: chip,
  });

  const gebouwd = maakAiPatchTransactie({
    voorDoc,
    paginaId: bronPag.id,
    voorstel,
    actie,
    contextChip: chip,
    bronProvider: 'offline',
    taal,
  });

  return gebouwd.transactie;
}

export { BRAND_KITS };
