// SITEBOUWER-008 — безпечне визначення стабільного ключа DOM-елемента й неруйнівне накладання стилів/текстів на живий сайт Mijn Ruimte.
import DOMPurify from 'dompurify';
import { sanitiseerRijkTekstHtml } from '../../shared/sitebouwer-compiler';
import type { HostElementOverride, HostSiteOntwerp } from '../../shared/sitebouwer-host-model';
import { bouwMerkCssVariabelen, themaNaarMerkSysteem, type MerkSysteemTokens } from '../../shared/sitebouwer-merk';
import {
  stijlVoorApparaat,
  veiligeHref,
  type BouwerApparaat,
  type SemantischeTekstTag,
  type SiteThemaTokens,
} from '../../shared/sitebouwer-model';
import { themaVoor } from '../../shared/sitebouwer-sjablonen';

const HOST_UI_SELECTORS = [
  '[data-sb-host-ui]',
  '.sb-host-slot',
  '.sb-beheer',
  '.sb-studio',
  '.canonical-account-anchor',
  '.mel-ecosysteem-portaal',
  '.mel-bijlage-portaal',
  '.mel-minimale-pil',
  '.canonical-notification-panel',
  '.menu-bellen',
].join(', ');

export function isHostUiElement(el: Element | null): boolean {
  if (!el || typeof el.closest !== 'function') return false;
  return Boolean(el.closest(HOST_UI_SELECTORS));
}

export interface SelectieRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface HostRijkOverride extends HostElementOverride {
  rijkTekstHtml?: string;
  semantischeTag?: SemantischeTekstTag;
}

/** Обчислює координати рамки виділення відносно фактичного контейнера позиціювання. */
export function berekenSelectieKaderRect(
  elRect: SelectieRect,
  containerRect: Pick<SelectieRect, 'left' | 'top'>,
  scroll?: { scrollLeft?: number; scrollTop?: number; clientLeft?: number; clientTop?: number },
): SelectieRect {
  return {
    left: elRect.left - containerRect.left + (scroll?.scrollLeft ?? 0) - (scroll?.clientLeft ?? 0),
    top: elRect.top - containerRect.top + (scroll?.scrollTop ?? 0) - (scroll?.clientTop ?? 0),
    width: elRect.width,
    height: elRect.height,
  };
}

/** Повертає оновлений відносний URL без ?sb_edit або null, якщо ?sb_edit відсутній. */
export function bouwUrlZonderSbEdit(href: string): string | null {
  const u = new URL(href);
  if (!u.searchParams.has('sb_edit')) return null;
  u.searchParams.delete('sb_edit');
  return `${u.pathname}${u.search}${u.hash}`;
}

/** Визначає чернеткове значення та безпечний URL для негайного запису під час набору посилання в редакторі. */
export function bepaalDomHrefInvoerActie(ruw: string): { draft: string; commitHref?: string } {
  const schoon = ruw.trim();
  if (ruw === '') return { draft: '', commitHref: '#' };
  const veilig = veiligeHref(ruw);
  if (veilig === schoon && (schoon.startsWith('#') || schoon.startsWith('/') || /^https?:\/\/.+/i.test(schoon) || /^mailto:.+/i.test(schoon) || /^tel:.+/i.test(schoon))) {
    return { draft: ruw, commitHref: veilig };
  }
  return { draft: ruw };
}

/** Повертає оновлений відносний URL для ?sb_pag або null, якщо URL уже синхронізовано (не чіпає звичайні вкладки hub). */
export function bouwCustomPaginaUrl(href: string, customPagId: string | null): string | null {
  const u = new URL(href);
  const huidig = u.searchParams.get('sb_pag');
  if (customPagId) {
    if (huidig === customPagId) return null;
    u.searchParams.set('sb_pag', customPagId);
    return `${u.pathname}${u.search}${u.hash}`;
  }
  if (!u.searchParams.has('sb_pag')) return null;
  u.searchParams.delete('sb_pag');
  return `${u.pathname}${u.search}${u.hash}`;
}

const TOEGESTAAN_INLINE_HTML_TAGS = [
  'b', 'strong', 'i', 'em', 'u', 's', 'del', 'span', 'a', 'br', 'mark',
  'p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'li', 'blockquote',
];

const TOEGESTAAN_INLINE_HTML_ATTRS = ['href', 'target', 'rel', 'dir', 'class'];

/** Видаляє HTML-розмітку й повертає чистий текст для зворотного збереження та сумісних текстових вузлів. */
export function stripHtmlNaarPlatteTekst(html: string): string {
  return String(html || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|li|blockquote|h[1-6]|div)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Суворе двоетапне очищення HTML для інлайн-редагування (`sanitiseerRijkTekstHtml` + `DOMPurify`). */
export function sanitiseerVeiligeRijkHtml(raw: unknown): string {
  const voorSchoon = sanitiseerRijkTekstHtml(raw);
  if (!voorSchoon) return '';
  if (typeof window !== 'undefined' && typeof DOMPurify?.sanitize === 'function' && DOMPurify.isSupported) {
    return String(DOMPurify.sanitize(voorSchoon, {
      ALLOWED_TAGS: TOEGESTAAN_INLINE_HTML_TAGS,
      ALLOWED_ATTR: TOEGESTAAN_INLINE_HTML_ATTRS,
      ALLOW_DATA_ATTR: false,
      ALLOWED_URI_REGEXP: /^(?:https?:|mailto:|tel:|#|\/)/i,
    })).trim();
  }
  return voorSchoon.trim();
}

const SVG_BINNEN_TAGS = new Set([
  'SVG', 'PATH', 'CIRCLE', 'RECT', 'LINE', 'POLYLINE', 'POLYGON', 'G', 'USE', 'ELLIPSE', 'DEFS', 'CLIPPATH', 'MASK',
]);

const INLINE_KIND_TAGS = new Set([
  'SPAN', 'EM', 'STRONG', 'B', 'I', 'U', 'S', 'DEL', 'MARK', 'SMALL', 'CODE', 'BR',
]);

const KOP_DOEL_TAGS = new Set(['H1', 'H2', 'H3', 'H4']);
const ACTIE_DOEL_TAGS = new Set(['BUTTON', 'A', 'LABEL']);

function haalElementKlassen(el: Element): string[] {
  const attrCls = typeof el.getAttribute === 'function' ? (el.getAttribute('class') || '') : '';
  const raw = attrCls || (typeof (el as { className?: unknown }).className === 'string' ? (el as { className: string }).className : '');
  if (!raw) return [];
  return raw.split(/\s+/).filter(Boolean);
}

function isKaartOfWerkbladElement(el: Element): boolean {
  const klassen = haalElementKlassen(el);
  for (let i = 0; i < klassen.length; i += 1) {
    const k = klassen[i];
    if (k === 'kaart' || k === 'werkblad' || k.startsWith('kaart-') || k.startsWith('werkblad-')) {
      return true;
    }
  }
  return false;
}

function vindVoorouderKaart(start: Element | null, maxDiepte = 5): HTMLElement | null {
  let cur: Element | null = start;
  let diepte = 0;
  while (cur && diepte < maxDiepte) {
    const t = String(cur.tagName || '').toUpperCase();
    if (t === 'BODY' || t === 'MAIN' || isHostUiElement(cur)) return null;
    if (isKaartOfWerkbladElement(cur)) return cur as HTMLElement;
    cur = cur.parentElement;
    diepte += 1;
  }
  return null;
}

/**
 * При кліку по вкладених `<span>` або `<svg>` всередині кнопок, посилань, заголовків `<h1>..<h4>`
 * або карток `.kaart-*` / `.werkblad-*` піднімає ціль до семантичного елемента,
 * пропускаючи захищені зони інтерфейсу порталу та панелі сповіщень.
 */
export function vindKlikDoelElement(rawTarget: Element | null): HTMLElement | null {
  if (!rawTarget || isHostUiElement(rawTarget)) return null;
  const tag = String(rawTarget.tagName || '').toUpperCase();

  const inSvg = SVG_BINNEN_TAGS.has(tag) || Boolean(typeof rawTarget.closest === 'function' && rawTarget.closest('svg'));
  if (inSvg) {
    let cur: Element | null = rawTarget;
    let diepte = 0;
    while (cur && diepte < 10) {
      if (isHostUiElement(cur)) return null;
      const curTag = String(cur.tagName || '').toUpperCase();
      if (ACTIE_DOEL_TAGS.has(curTag)) return cur as HTMLElement;
      if (KOP_DOEL_TAGS.has(curTag)) return cur as HTMLElement;
      if (isKaartOfWerkbladElement(cur)) return cur as HTMLElement;
      if (curTag === 'BODY' || curTag === 'MAIN') break;
      cur = cur.parentElement;
      diepte += 1;
    }
    const svgEl = typeof rawTarget.closest === 'function' ? rawTarget.closest('svg') : null;
    if (svgEl?.parentElement && !isHostUiElement(svgEl.parentElement)) {
      return svgEl.parentElement;
    }
  }

  if (INLINE_KIND_TAGS.has(tag)) {
    let cur: Element | null = rawTarget.parentElement;
    let diepte = 0;
    while (cur && diepte < 6) {
      if (isHostUiElement(cur)) return null;
      const curTag = String(cur.tagName || '').toUpperCase();
      if (ACTIE_DOEL_TAGS.has(curTag) || KOP_DOEL_TAGS.has(curTag)) {
        return cur as HTMLElement;
      }
      if (curTag === 'BODY' || curTag === 'MAIN' || curTag === 'SECTION' || curTag === 'NAV') break;
      cur = cur.parentElement;
      diepte += 1;
    }
  }

  if (tag === 'DIV' || tag === 'ARTICLE') {
    const kaart = vindVoorouderKaart(rawTarget, 4);
    if (kaart && !isHostUiElement(kaart)) return kaart;
  }

  return rawTarget as HTMLElement;
}

const VEILIGE_ATTR_WAARDE_RE = /^[a-zA-Z0-9:._-]{1,64}$/;
const LANDMARK_TAGS = new Set(['MAIN', 'NAV', 'HEADER', 'FOOTER']);
const LANDMARK_ROLES = new Set(['main', 'navigation', 'banner', 'contentinfo', 'region']);

function cssEscapeVeilig(waarde: string): string {
  if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') {
    return CSS.escape(waarde);
  }
  return waarde.replace(/[^a-zA-Z0-9_-]/g, '\\$&');
}

function bouwSegmentVoorNode(node: HTMLElement): string {
  const tag = node.tagName.toLowerCase();
  const attrSleutel = node.getAttribute?.('data-menu-sleutel')
    || node.getAttribute?.('data-service-id')
    || node.getAttribute?.('data-local-tab');
  if (attrSleutel && VEILIGE_ATTR_WAARDE_RE.test(attrSleutel)) {
    const attrNaam = node.getAttribute?.('data-menu-sleutel')
      ? 'data-menu-sleutel'
      : node.getAttribute?.('data-service-id')
        ? 'data-service-id'
        : 'data-local-tab';
    return `${tag}[${attrNaam}="${cssEscapeVeilig(attrSleutel)}"]`;
  }

  const kaartKlasse = haalElementKlassen(node).find((k) => k.startsWith('kaart-') || k.startsWith('werkblad-'));
  const basisDeel = kaartKlasse && VEILIGE_ATTR_WAARDE_RE.test(kaartKlasse)
    ? `${tag}.${cssEscapeVeilig(kaartKlasse)}`
    : tag;

  const parent: HTMLElement | null = node.parentElement;
  if (!parent) return basisDeel;
  const broers = Array.from(parent.children).filter((c) => c.tagName === node.tagName);
  const idx = broers.indexOf(node) + 1;
  return broers.length > 1 ? `${basisDeel}:nth-of-type(${idx})` : basisDeel;
}

/** Будує стабільний детермінований CSS-ключ елемента в межах живого DOM сторінки (без тимчасових класів стану). */
export function berekenElementSleutel(el: HTMLElement): string {
  const expliciet = el.getAttribute?.('data-sb-sleutel');
  if (expliciet) return `[data-sb-sleutel="${cssEscapeVeilig(expliciet)}"]`;
  if (el.id && /^[a-zA-Z][\w-]{1,60}$/.test(el.id) && !/^:r/.test(el.id)) {
    return `#${cssEscapeVeilig(el.id)}`;
  }

  let anchor = '';
  const delen: string[] = [];
  let huidig: HTMLElement | null = el;
  let diepte = 0;
  while (huidig && huidig !== document.body && diepte < 32) {
    const nodeSleutel = huidig.getAttribute?.('data-sb-sleutel');
    if (nodeSleutel && huidig !== el) {
      anchor = `[data-sb-sleutel="${cssEscapeVeilig(nodeSleutel)}"]`;
      break;
    }
    if (huidig.classList?.contains('sb-host-pagina-kern')) {
      anchor = '.sb-host-pagina-kern';
      break;
    }
    if (huidig.classList?.contains('canonical-content')) {
      anchor = '.canonical-content';
      break;
    }
    if (huidig.classList?.contains('canonical-topbar')) {
      anchor = '.canonical-topbar';
      break;
    }
    if (huidig.classList?.contains('canonical-sidebar')) {
      anchor = '.canonical-sidebar';
      break;
    }
    if (huidig.id && /^[a-zA-Z][\w-]{1,60}$/.test(huidig.id) && !/^:r/.test(huidig.id)) {
      anchor = `#${cssEscapeVeilig(huidig.id)}`;
      break;
    }
    const parent: HTMLElement | null = huidig.parentElement;
    delen.unshift(bouwSegmentVoorNode(huidig));
    if (!parent) break;
    huidig = parent;
    diepte += 1;
  }

  const volledig = anchor ? [anchor, ...delen].join(' > ') : delen.join(' > ');
  if (volledig.length <= 300) return volledig;

  const staart = [...delen];
  while (staart.length > 1) {
    const kandidaat = anchor ? `${anchor} ${staart.join(' > ')}` : staart.join(' > ');
    if (kandidaat.length <= 300) return kandidaat;
    staart.shift();
  }
  const laatste = delen[delen.length - 1] || el.tagName.toLowerCase();
  const kort = anchor ? `${anchor} ${laatste}` : laatste;
  return kort.slice(0, 300);
}

/** Будує нормалізований ключ маршруту + орієнтира (`route|role|tag|index`) для діагностики та резервного пошуку. */
export function berekenRouteLandmerkSleutel(el: HTMLElement, routeSleutel = 'globaal'): string {
  const expliciet = el.getAttribute?.('data-sb-sleutel');
  if (expliciet) return `sb-lm:${routeSleutel}|sleutel|${expliciet}`;
  let rol = 'inhoud';
  let cur: HTMLElement | null = el;
  let d = 0;
  while (cur && d < 20) {
    const r = cur.getAttribute?.('role');
    if (r && LANDMARK_ROLES.has(r.toLowerCase())) {
      rol = r.toLowerCase();
      break;
    }
    if (LANDMARK_TAGS.has(cur.tagName.toUpperCase())) {
      rol = cur.tagName.toLowerCase();
      break;
    }
    if (cur.classList?.contains('canonical-topbar')) { rol = 'topbar'; break; }
    if (cur.classList?.contains('canonical-sidebar')) { rol = 'sidebar'; break; }
    if (cur.classList?.contains('canonical-content')) { rol = 'inhoud'; break; }
    cur = cur.parentElement;
    d += 1;
  }
  const tag = el.tagName.toLowerCase();
  const parent = el.parentElement;
  const idx = parent ? Array.from(parent.children).filter((c) => c.tagName === el.tagName).indexOf(el) + 1 : 1;
  return `sb-lm:${routeSleutel}|${rol}|${tag}|${Math.max(1, idx)}`;
}

/** Знаходить цільові DOM-елементи за ключем селектора чи нормалізованим ключем орієнтира, пропускаючи інтерфейс редактора. */
export function zoekDoelElementenOpSleutel(sleutel: string): HTMLElement[] {
  if (typeof document === 'undefined' || !sleutel) return [];
  if (sleutel.startsWith('sb-lm:')) {
    const delen = sleutel.slice(6).split('|');
    const tag = delen[2];
    const idx = Math.max(1, Number(delen[3] || 1));
    if (!tag || !/^[a-z0-9]+$/i.test(tag)) return [];
    const lijst = Array.from(document.querySelectorAll<HTMLElement>(tag)).filter((n) => !isHostUiElement(n));
    return lijst[idx - 1] ? [lijst[idx - 1]] : [];
  }
  try {
    return Array.from(document.querySelectorAll<HTMLElement>(sleutel)).filter((n) => !isHostUiElement(n));
  } catch {
    return [];
  }
}

/** Короткий читабельний підпис для вибраного елемента у панелі «Правки» та інспекторі. */
export function leesElementLabel(el: HTMLElement): string {
  const txt = (el.getAttribute?.('aria-label') || el.textContent || '').replace(/\s+/g, ' ').trim();
  const tag = el.tagName.toLowerCase();
  if (txt) return `${tag} · ${txt.slice(0, 34)}`;
  return tag;
}

const NIET_TEKST_TAGS = new Set([
  'INPUT', 'TEXTAREA', 'SELECT', 'OPTION', 'IMG', 'SVG', 'IFRAME', 'VIDEO', 'AUDIO', 'CANVAS',
  'SCRIPT', 'STYLE', 'BR', 'HR', 'NOSCRIPT', 'TEMPLATE', 'OBJECT', 'EMBED',
]);

const TOEGESTAAN_TEKST_TAGS = new Set([
  'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'P', 'SPAN', 'A', 'BUTTON', 'LABEL',
  'STRONG', 'EM', 'B', 'I', 'SMALL', 'LI', 'TD', 'TH', 'U', 'MARK', 'CODE',
]);

const VERBODEN_BINNEN_TAGS = new Set([
  'SECTION', 'MAIN', 'HEADER', 'FOOTER', 'NAV', 'ASIDE', 'ARTICLE',
  'UL', 'OL', 'TABLE', 'TBODY', 'THEAD', 'TFOOT', 'TR', 'FORM', 'FIELDSET', 'DIALOG', 'DIV',
  'INPUT', 'TEXTAREA', 'SELECT', 'OPTION', 'IFRAME', 'VIDEO', 'AUDIO', 'CANVAS',
  'SCRIPT', 'STYLE', 'OBJECT', 'EMBED', 'BUTTON', 'A',
]);

const SKIP_INNER_TEXT_TAGS = new Set([
  'SVG', 'SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'IFRAME', 'CANVAS', 'VIDEO', 'AUDIO',
]);

function haalKindElementen(el: Element): Element[] {
  const ch = (el as { children?: ArrayLike<Element> }).children;
  if (ch && ch.length > 0) {
    const out: Element[] = [];
    for (let i = 0; i < ch.length; i += 1) {
      if (ch[i]) out.push(ch[i]);
    }
    if (out.length > 0) return out;
  }
  const cn = (el as { childNodes?: ArrayLike<Node> }).childNodes;
  if (!cn || cn.length === 0) return [];
  const out: Element[] = [];
  for (let i = 0; i < cn.length; i += 1) {
    const n = cn[i];
    if (n && n.nodeType === 1) out.push(n as Element);
  }
  return out;
}

/**
 * Перевіряє, чи безпечно оновлювати текстові вузли елемента без розриву React-дерева:
 * дозволяє заголовки H1-H6, P, SPAN, A, BUTTON, LABEL та форматування навіть із дочірніми `<span>`/`<em>`/`<svg>`,
 * але суворо відхиляє технічні теги та будь-які структурні обгортки (`DIV`, `SECTION`, `FORM`, `INPUT` тощо).
 */
export function magTekstInlineVervangen(el: HTMLElement | null | undefined): boolean {
  if (!el || !el.tagName) return false;
  const tag = String(el.tagName).toUpperCase();
  if (NIET_TEKST_TAGS.has(tag)) return false;
  if (!TOEGESTAAN_TEKST_TAGS.has(tag)) return false;

  const stack: Array<{ node: Element; diepte: number }> = haalKindElementen(el).map((k) => ({ node: k, diepte: 1 }));
  let bezocht = 0;
  while (stack.length > 0) {
    const huidig = stack.pop()!;
    bezocht += 1;
    if (bezocht > 250 || huidig.diepte > 12) return false;
    const kTag = String(huidig.node.tagName || '').toUpperCase();
    if (!kTag) continue;
    if (VERBODEN_BINNEN_TAGS.has(kTag)) return false;
    if (kTag === 'SVG') continue;
    const kleinkinderen = haalKindElementen(huidig.node);
    for (let i = 0; i < kleinkinderen.length; i += 1) {
      stack.push({ node: kleinkinderen[i], diepte: huidig.diepte + 1 });
    }
  }
  return true;
}

export interface TextNodeLike {
  nodeType: number;
  nodeValue: string | null;
}

function verzamelVeiligeTextNodes(wortel: Element, out: TextNodeLike[], diepte = 0): void {
  if (diepte > 16) return;
  const cn = (wortel as { childNodes?: ArrayLike<Node> }).childNodes;
  if (!cn) return;
  for (let i = 0; i < cn.length; i += 1) {
    const child = cn[i];
    if (!child) continue;
    if (child.nodeType === 3) {
      out.push(child as unknown as TextNodeLike);
    } else if (child.nodeType === 1) {
      const tag = String((child as Element).tagName || '').toUpperCase();
      if (!SKIP_INNER_TEXT_TAGS.has(tag)) {
        verzamelVeiligeTextNodes(child as Element, out, diepte + 1);
      }
    }
  }
}

/**
 * Безпечно замінює лише `Text`-листи (nodeType === 3) усередині дозволеного елемента,
 * не видаляючи й не переміщуючи дочірні React-елементи (`<span>`, `<em>`, `<svg>`, `<br>`).
 * Повертає 100% детермінований очищувач для точного відновлення початкових `nodeValue`.
 */
export function wijzigVeiligeTextNodes(el: Element, nieuwTekst: string): () => void {
  const nodes: TextNodeLike[] = [];
  verzamelVeiligeTextNodes(el, nodes);

  if (nodes.length > 0) {
    const snapshot = nodes.map((n) => ({ node: n, orig: n.nodeValue }));
    let doelIdx = nodes.findIndex((n) => String(n.nodeValue ?? '').trim().length > 0);
    if (doelIdx < 0) doelIdx = 0;

    for (let i = 0; i < nodes.length; i += 1) {
      nodes[i].nodeValue = i === doelIdx ? nieuwTekst : '';
    }

    return () => {
      for (const item of snapshot) {
        item.node.nodeValue = item.orig;
      }
    };
  }

  const doc = (el as { ownerDocument?: Document | null }).ownerDocument
    ?? (typeof document !== 'undefined' ? document : null);
  if (doc && typeof doc.createTextNode === 'function' && typeof (el as { appendChild?: unknown }).appendChild === 'function') {
    const nieuwNode = doc.createTextNode(nieuwTekst);
    el.appendChild(nieuwNode);
    return () => {
      if (nieuwNode.parentNode && typeof nieuwNode.parentNode.removeChild === 'function') {
        nieuwNode.parentNode.removeChild(nieuwNode);
      }
    };
  }
  return () => {};
}

const THEMA_VAR_MAP: Array<[keyof NonNullable<HostSiteOntwerp['thema']>, string]> = [
  ['achtergrond', '--bg'],
  ['oppervlak', '--panel'],
  ['tekst', '--text'],
  ['gedempt', '--muted'],
  ['primair', '--accent'],
  ['rand', '--line'],
];

/** Обчислює повний словник CSS-змінних теми порталу та розширеної бренд-системи `--sb-merk-*`. */
export function berekenHostThemaCssVariabelen(
  thema: HostSiteOntwerp['thema'] | undefined,
  merkSysteem?: MerkSysteemTokens,
): Record<string, string> {
  const heeftThemaVelden = Boolean(thema && Object.keys(thema).length > 0);
  if (!heeftThemaVelden && !merkSysteem) return {};

  const vars: Record<string, string> = {};
  if (thema) {
    for (const [sleutel, cssVar] of THEMA_VAR_MAP) {
      const val = thema[sleutel];
      if (typeof val === 'string' && val) {
        vars[cssVar] = val;
      }
    }
    if (typeof thema.straalPx === 'number') {
      vars['--radius'] = `${thema.straalPx}px`;
    }
    if (typeof thema.tekstLettertype === 'string' && thema.tekstLettertype) {
      vars['--font-sans'] = thema.tekstLettertype;
    }
    if (typeof thema.kopLettertype === 'string' && thema.kopLettertype) {
      vars['--sb-font-kop'] = thema.kopLettertype;
    }
  }

  const volledigThema: SiteThemaTokens = {
    ...themaVoor(thema?.merkId || merkSysteem?.merkId || 'harmony-warm'),
    ...(thema || {}),
  };
  const effMerk = merkSysteem ?? themaNaarMerkSysteem(volledigThema);
  const merkCss = bouwMerkCssVariabelen(effMerk);
  const bodyMatch = /^:root\{([\s\S]*)\}$/.exec(merkCss.trim());
  if (bodyMatch) {
    const paren = bodyMatch[1].split(';');
    for (const paar of paren) {
      const colonIdx = paar.indexOf(':');
      if (colonIdx <= 0) continue;
      const naam = paar.slice(0, colonIdx).trim();
      const waarde = paar.slice(colonIdx + 1).trim();
      if (naam.startsWith('--sb-merk-') && waarde) {
        vars[naam] = waarde;
      }
    }
  }

  return vars;
}

/** Застосовує глобальні змінні теми та бренд-токени `--sb-merk-*` на `document.documentElement` і повертає очищувач. */
export function pasHostThemaToe(
  thema: HostSiteOntwerp['thema'] | undefined,
  merkSysteem?: MerkSysteemTokens,
): () => void {
  if (typeof document === 'undefined') return () => {};
  const vars = berekenHostThemaCssVariabelen(thema, merkSysteem);
  const entries = Object.entries(vars);
  if (entries.length === 0) return () => {};

  const root = document.documentElement;
  const herstel: Array<[string, string]> = [];
  for (const [cssVar, val] of entries) {
    herstel.push([cssVar, root.style.getPropertyValue(cssVar)]);
    root.style.setProperty(cssVar, val);
  }
  return () => {
    for (const [cssVar, oud] of herstel) {
      if (oud) root.style.setProperty(cssVar, oud);
      else root.style.removeProperty(cssVar);
    }
  };
}

/** Підсвічує конкретний елемент у DOM при наведенні в інспекторі шарів «Правки». */
export function pasHostHighlightToe(sleutel: string | null): () => void {
  if (typeof document === 'undefined' || !sleutel) return () => {};
  const nodes = zoekDoelElementenOpSleutel(sleutel);
  const herstel: Array<() => void> = [];
  for (const n of nodes) {
    const oudOutline = n.style.outline;
    const oudOffset = n.style.outlineOffset;
    n.setAttribute('data-sb-host-highlight', 'ja');
    n.style.outline = '2px solid #2563eb';
    n.style.outlineOffset = '2px';
    herstel.push(() => {
      n.removeAttribute('data-sb-host-highlight');
      n.style.outline = oudOutline;
      n.style.outlineOffset = oudOffset;
    });
  }
  return () => {
    for (const fn of herstel) fn();
  };
}

/** Застосовує перевизначення елементів до живого DOM і повертає функцію відновлення початкового стану. */
export function pasHostOverridesOpDomToe(
  overrides: Record<string, HostElementOverride>,
  apparaat: BouwerApparaat,
  bewerkModus: boolean,
): () => void {
  if (typeof document === 'undefined') return () => {};
  const herstelLijst: Array<() => void> = [];

  for (const ovRaw of Object.values(overrides)) {
    const ov = ovRaw as HostRijkOverride;
    if (!ov?.sleutel || ov.uitgeschakeld) continue;
    const doelen = zoekDoelElementenOpSleutel(ov.sleutel);
    for (const node of doelen) {
      const oudStyle = node.getAttribute('style');
      const oudHref = node.tagName === 'A' ? node.getAttribute('href') : null;
      const ds = (node as HTMLElement & { dataset?: Record<string, string | undefined> }).dataset;
      const hadOrigTransformDs = Boolean(ds && ds.sbOrigTransform !== undefined);
      const oudOrigTransformAttr = node.getAttribute?.('data-sb-orig-transform') ?? null;
      const hadInnerHtmlProp = 'innerHTML' in node;
      const oudInnerHtml = hadInnerHtmlProp ? node.innerHTML : null;
      const oudDataTag = node.getAttribute?.('data-sb-tag') ?? null;
      let herstelTekst: (() => void) | null = null;

      const s = ov.stijl ? stijlVoorApparaat({ ...ov.stijl }, apparaat) : undefined;
      const isVerborgen = Boolean(ov.verborgen) || Boolean(ov.verborgenOp?.includes(apparaat));

      if (isVerborgen) {
        if (bewerkModus) {
          node.style.opacity = '0.28';
          node.style.outline = '1px dashed #64748b';
        } else {
          node.style.display = 'none';
        }
      }
      if (ov.semantischeTag) {
        node.setAttribute?.('data-sb-tag', ov.semantischeTag);
      }
      if (s) {
        if (s.achtergrond) node.style.background = s.achtergrond;
        if (s.tekstKleur) node.style.color = s.tekstKleur;
        if (s.randDiktePx === 0) {
          node.style.border = 'none';
        } else if (s.randKleur || s.randDiktePx !== undefined) {
          node.style.border = `${s.randDiktePx ?? 1}px solid ${s.randKleur || 'currentColor'}`;
        }
        if (s.straalPx !== undefined) node.style.borderRadius = `${s.straalPx}px`;
        if (s.paddingPx !== undefined) node.style.padding = `${s.paddingPx}px`;
        if (s.lettertype) node.style.fontFamily = s.lettertype;
        if (s.groottePx !== undefined) node.style.fontSize = `${s.groottePx}px`;
        if (s.gewicht !== undefined) node.style.fontWeight = String(s.gewicht);
        if (s.regelhoogte !== undefined) node.style.lineHeight = String(s.regelhoogte);
        if (s.letterAfstandPx !== undefined) node.style.letterSpacing = `${s.letterAfstandPx}px`;
        if (s.tekstTransform) node.style.textTransform = s.tekstTransform;
        if (s.tekstUitlijning) node.style.textAlign = s.tekstUitlijning;
        if (s.w !== undefined) node.style.width = `${s.w}px`;
        if (s.minHoogte !== undefined) node.style.minHeight = `${s.minHoogte}px`;
        if (s.doorzichtigheid !== undefined && !isVerborgen) node.style.opacity = String(s.doorzichtigheid);
        if (s.schaduw === 'zacht') node.style.boxShadow = '0 8px 22px rgba(15,23,42,.1)';
        else if (s.schaduw === 'sterk') node.style.boxShadow = '0 16px 38px rgba(15,23,42,.2)';
        if (s.x !== undefined || s.y !== undefined) {
          let origTransform: string;
          if (ds) {
            if (ds.sbOrigTransform === undefined) {
              ds.sbOrigTransform = node.style.transform || '';
            }
            origTransform = ds.sbOrigTransform || '';
          } else {
            origTransform = oudOrigTransformAttr ?? (node.style.transform || '');
            if (oudOrigTransformAttr === null) {
              node.setAttribute?.('data-sb-orig-transform', origTransform);
            }
          }
          const dx = Math.round(s.x ?? 0);
          const dy = Math.round(s.y ?? 0);
          if (origTransform) {
            node.style.transform = `${origTransform} translate3d(${dx}px, ${dy}px, 0)`;
          } else if (ds) {
            node.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
          } else {
            node.style.transform = `translate(${dx}px, ${dy}px)`;
          }
        }
      }
      if (ov.volgorde !== undefined) {
        node.style.order = String(ov.volgorde);
      }
      if (ov.rijkTekstHtml !== undefined && magTekstInlineVervangen(node)) {
        const schoonHtml = sanitiseerVeiligeRijkHtml(ov.rijkTekstHtml);
        if (schoonHtml && haalKindElementen(node).length === 0 && hadInnerHtmlProp) {
          node.innerHTML = schoonHtml;
        } else {
          const plat = ov.tekst ?? stripHtmlNaarPlatteTekst(schoonHtml);
          herstelTekst = wijzigVeiligeTextNodes(node, plat);
        }
      } else if (ov.tekst !== undefined && magTekstInlineVervangen(node)) {
        herstelTekst = wijzigVeiligeTextNodes(node, ov.tekst);
      }
      if (ov.href !== undefined && node.tagName === 'A') {
        node.setAttribute('href', veiligeHref(ov.href));
      }

      herstelLijst.push(() => {
        if (herstelTekst) herstelTekst();
        else if (hadInnerHtmlProp && oudInnerHtml !== null && node.innerHTML !== oudInnerHtml) {
          node.innerHTML = oudInnerHtml;
        }
        if (oudStyle === null) node.removeAttribute('style');
        else node.setAttribute('style', oudStyle);
        if (ds && !hadOrigTransformDs) {
          delete ds.sbOrigTransform;
        } else if (!ds && oudOrigTransformAttr === null) {
          node.removeAttribute?.('data-sb-orig-transform');
        }
        if (oudDataTag === null) node.removeAttribute?.('data-sb-tag');
        else node.setAttribute?.('data-sb-tag', oudDataTag);
        if (oudHref !== null && node.tagName === 'A') {
          node.setAttribute('href', oudHref);
        }
      });
    }
  }

  return () => {
    for (let i = herstelLijst.length - 1; i >= 0; i -= 1) {
      herstelLijst[i]();
    }
  };
}
