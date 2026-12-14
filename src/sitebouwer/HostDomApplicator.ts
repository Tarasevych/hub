// SITEBOUWER-006 / SITEBOUWER-009 — безпечне визначення стабільного ключа DOM-елемента й неруйнівне накладання стилів/текстів на живий сайт Mijn Ruimte.
import type { HostElementOverride, HostSiteOntwerp } from '../../shared/sitebouwer-host-model';
import { stijlVoorApparaat, veiligeHref, type BouwerApparaat } from '../../shared/sitebouwer-model';

const HOST_UI_SELECTORS = '[data-sb-host-ui], .sb-host-slot, .sb-beheer, .sb-studio';

export function isHostUiElement(el: Element | null): boolean {
  return Boolean(el?.closest(HOST_UI_SELECTORS));
}

export interface SelectieRect {
  left: number;
  top: number;
  width: number;
  height: number;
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

/** Будує стабільний CSS-ключ елемента в межах живого DOM сторінки (без тимчасових класів стану). */
export function berekenElementSleutel(el: HTMLElement): string {
  const expliciet = el.getAttribute('data-sb-sleutel');
  if (expliciet) return `[data-sb-sleutel="${CSS.escape(expliciet)}"]`;
  if (el.id && /^[a-zA-Z][\w-]{1,60}$/.test(el.id) && !/^:r/.test(el.id)) {
    return `#${CSS.escape(el.id)}`;
  }

  let anchor = '';
  const delen: string[] = [];
  let huidig: HTMLElement | null = el;
  let diepte = 0;
  while (huidig && huidig !== document.body && diepte < 32) {
    if (huidig.classList.contains('canonical-content')) {
      anchor = '.canonical-content';
      break;
    }
    if (huidig.classList.contains('canonical-topbar')) {
      anchor = '.canonical-topbar';
      break;
    }
    if (huidig.id && /^[a-zA-Z][\w-]{1,60}$/.test(huidig.id) && !/^:r/.test(huidig.id)) {
      anchor = `#${CSS.escape(huidig.id)}`;
      break;
    }
    const parent: HTMLElement | null = huidig.parentElement;
    const tag = huidig.tagName.toLowerCase();
    if (!parent) {
      delen.unshift(tag);
      break;
    }
    const broers = Array.from(parent.children).filter((c) => c.tagName === huidig!.tagName);
    const idx = broers.indexOf(huidig) + 1;
    delen.unshift(broers.length > 1 ? `${tag}:nth-of-type(${idx})` : tag);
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

/** Короткий читабельний підпис для вибраного елемента у панелі «Шари» та інспекторі. */
export function leesElementLabel(el: HTMLElement): string {
  const txt = (el.getAttribute('aria-label') || el.textContent || '').replace(/\s+/g, ' ').trim();
  const tag = el.tagName.toLowerCase();
  if (txt) return `${tag} · ${txt.slice(0, 34)}`;
  return tag;
}

const NIET_TEKST_TAGS = new Set([
  'INPUT', 'TEXTAREA', 'SELECT', 'OPTION', 'IMG', 'SVG', 'IFRAME', 'VIDEO', 'AUDIO', 'CANVAS', 'SCRIPT', 'STYLE', 'BR', 'HR',
]);

const COMPOSITE_PHRASING_TAGS = new Set([
  'SPAN', 'EM', 'STRONG', 'B', 'I', 'SMALL', 'MARK', 'CODE', 'SUB', 'SUP',
]);

const COMPOSITE_ICON_TAGS = new Set([
  'SVG', 'PATH', 'CIRCLE', 'RECT', 'LINE', 'POLYLINE', 'POLYGON', 'G', 'USE',
]);

const COMPOSITE_VERBODEN_TAGS = new Set([
  'DIV', 'SECTION', 'ARTICLE', 'HEADER', 'FOOTER', 'NAV', 'ASIDE', 'MAIN',
  'BUTTON', 'A', 'INPUT', 'TEXTAREA', 'SELECT', 'OPTION', 'FORM',
  'UL', 'OL', 'LI', 'TABLE', 'THEAD', 'TBODY', 'TR', 'TD', 'TH',
  'IFRAME', 'VIDEO', 'AUDIO', 'CANVAS', 'IMG', 'SCRIPT', 'STYLE',
]);

const COMPOSITE_TEKST_SNAPSHOTS = new WeakMap<HTMLElement, Array<{ node: Text; orig: string }>>();

/** Перевіряє, чи безпечно перезаписувати текст (лише чистий текстовий лист без дочірніх DOM-елементів React). */
export function magTekstInlineVervangen(el: HTMLElement): boolean {
  if (NIET_TEKST_TAGS.has(el.tagName)) return false;
  if (el.children.length > 0) return false;
  return true;
}

function controleerCompositeAfstammelingen(node: Element, binnenSvg: boolean): boolean {
  const children = node.children ? Array.from(node.children) : [];
  for (const child of children) {
    const tag = String(child.tagName || '').toUpperCase();
    if (COMPOSITE_VERBODEN_TAGS.has(tag)) return false;
    if (binnenSvg) {
      if (!COMPOSITE_ICON_TAGS.has(tag)) return false;
      if (!controleerCompositeAfstammelingen(child, true)) return false;
      continue;
    }
    if (tag === 'SVG') {
      if (!controleerCompositeAfstammelingen(child, true)) return false;
      continue;
    }
    if (!COMPOSITE_PHRASING_TAGS.has(tag)) return false;
    if (!controleerCompositeAfstammelingen(child, false)) return false;
  }
  return true;
}

function verzamelNietSvgTekstKnopen(el: Element): Text[] {
  const result: Text[] = [];
  const walk = (node: Element) => {
    const childNodes = node.childNodes ? Array.from(node.childNodes) : [];
    for (const child of childNodes) {
      if (child.nodeType === 3) {
        result.push(child as Text);
      } else if (child.nodeType === 1) {
        const tag = String((child as Element).tagName || '').toUpperCase();
        if (tag !== 'SVG' && COMPOSITE_PHRASING_TAGS.has(tag)) {
          walk(child as Element);
        }
      }
    }
  };
  walk(el);
  return result;
}

function vindPrimaireTekstKnoop(el: HTMLElement): Text | null {
  const childNodes = el.childNodes ? Array.from(el.childNodes) : [];
  const directeTekstKnopen = childNodes.filter((n): n is Text => n.nodeType === 3);
  const nietLegeDirecte = directeTekstKnopen.filter((n) => (n.nodeValue ?? '').trim().length > 0);
  if (nietLegeDirecte.length > 0) {
    return nietLegeDirecte.reduce((best, cur) =>
      ((cur.nodeValue ?? '').trim().length > (best.nodeValue ?? '').trim().length ? cur : best));
  }

  for (const child of childNodes) {
    if (child.nodeType !== 1) continue;
    const tag = String((child as Element).tagName || '').toUpperCase();
    if (tag === 'SVG' || !COMPOSITE_PHRASING_TAGS.has(tag)) continue;
    const sub = vindPrimaireTekstKnoop(child as HTMLElement);
    if (sub && (sub.nodeValue ?? '').trim().length > 0) return sub;
  }

  return directeTekstKnopen[0] ?? null;
}

/**
 * Перевіряє, чи можна безпечно редагувати основний текстовий вузол у складеному заголовку або кнопці
 * (наприклад `<h1><span>NEW</span> Заголовок</h1>` або `<button><svg/><span>Зберегти</span></button>`),
 * не ламаючи сусідні іконки/бейджи React 19 та відхиляючи структурні чи інтерактивні нащадки.
 */
export function magCompositeTekstInlineVervangen(el: HTMLElement): boolean {
  if (!el || NIET_TEKST_TAGS.has(String(el.tagName || '').toUpperCase())) return false;
  if (!controleerCompositeAfstammelingen(el, false)) return false;
  const childLen = el.children ? el.children.length : 0;
  if (childLen === 0) return true;
  if (el.childNodes && el.childNodes.length > 0) {
    const knopen = verzamelNietSvgTekstKnopen(el);
    return knopen.some((n) => (n.nodeValue ?? '').trim().length > 0);
  }
  return (el.textContent ?? '').trim().length > 0;
}

/** Зчитує поточний редагований текст з простого або складеного DOM-елемента. */
export function leesCompositeHostTekst(el: HTMLElement): string {
  if (magTekstInlineVervangen(el)) {
    return (el.textContent || '').trim();
  }
  const primair = vindPrimaireTekstKnoop(el);
  if (primair) {
    return (primair.nodeValue ?? '').trim();
  }
  return (el.textContent || '').trim();
}

/**
 * Неруйнівно оновлює лише основний `Text`-вузол складеного елемента (`nodeValue`),
 * зберігаючи початкові значення у `WeakMap` та `data-sb-orig-tekst` для чистого відновлення.
 */
export function schrijfCompositeHostTekst(el: HTMLElement, nieuwTekst: string): boolean {
  if (magTekstInlineVervangen(el)) {
    if (!el.hasAttribute('data-sb-orig-tekst')) {
      el.setAttribute('data-sb-orig-tekst', el.textContent ?? '');
    }
    if (el.textContent !== nieuwTekst) {
      el.textContent = nieuwTekst;
    }
    return true;
  }
  if (!magCompositeTekstInlineVervangen(el)) return false;

  const alleTekstKnopen = verzamelNietSvgTekstKnopen(el);
  if (!COMPOSITE_TEKST_SNAPSHOTS.has(el)) {
    COMPOSITE_TEKST_SNAPSHOTS.set(
      el,
      alleTekstKnopen.map((node) => ({ node, orig: node.nodeValue ?? '' })),
    );
  }
  if (!el.hasAttribute('data-sb-orig-tekst')) {
    el.setAttribute('data-sb-orig-tekst', leesCompositeHostTekst(el));
  }

  const primair = vindPrimaireTekstKnoop(el);
  if (!primair) return false;
  if (primair.nodeValue !== nieuwTekst) {
    primair.nodeValue = nieuwTekst;
  }
  return true;
}

/** Точно відновлює початкові `Text`-вузли елемента з `WeakMap` або `data-sb-orig-tekst`. */
export function herstelCompositeHostTekst(el: HTMLElement): boolean {
  const snap = COMPOSITE_TEKST_SNAPSHOTS.get(el);
  if (snap) {
    for (const item of snap) {
      if (item.node.nodeValue !== item.orig) {
        item.node.nodeValue = item.orig;
      }
    }
    COMPOSITE_TEKST_SNAPSHOTS.delete(el);
    el.removeAttribute('data-sb-orig-tekst');
    return true;
  }
  if (el.hasAttribute('data-sb-orig-tekst')) {
    if (magTekstInlineVervangen(el)) {
      el.textContent = el.getAttribute('data-sb-orig-tekst');
    }
    el.removeAttribute('data-sb-orig-tekst');
    return true;
  }
  return false;
}

/** Скидає всі активні текстові патчі DOM-елементів у межах кореня (`document` за замовчуванням). */
export function resetHostOverridesUitDom(root?: ParentNode): number {
  const bron = root ?? (typeof document !== 'undefined' ? document : null);
  if (!bron || typeof bron.querySelectorAll !== 'function') return 0;
  const gemarkeerd = Array.from(bron.querySelectorAll<HTMLElement>('[data-sb-orig-tekst]')).filter((n) => !isHostUiElement(n));
  let hersteld = 0;
  for (const el of gemarkeerd) {
    if (herstelCompositeHostTekst(el)) hersteld += 1;
  }
  return hersteld;
}

const THEMA_VAR_MAP: Array<[keyof NonNullable<HostSiteOntwerp['thema']>, string]> = [
  ['achtergrond', '--bg'],
  ['oppervlak', '--panel'],
  ['oppervlak', '--surface'],
  ['tekst', '--text'],
  ['gedempt', '--muted'],
  ['primair', '--accent'],
  ['primair', '--sb-primair'],
  ['secundair', '--sb-secundair'],
  ['rand', '--line'],
  ['kopLettertype', '--font-heading'],
];

/** Застосовує глобальні змінні теми нашого сайту на `document.documentElement` і повертає очищувач. */
export function pasHostThemaToe(thema: HostSiteOntwerp['thema'] | undefined): () => void {
  if (typeof document === 'undefined' || !thema) return () => {};
  const root = document.documentElement;
  const herstel: Array<[string, string]> = [];
  for (const [sleutel, cssVar] of THEMA_VAR_MAP) {
    const val = thema[sleutel];
    if (typeof val === 'string' && val) {
      herstel.push([cssVar, root.style.getPropertyValue(cssVar)]);
      root.style.setProperty(cssVar, val);
    }
  }
  if (typeof thema.straalPx === 'number') {
    herstel.push(['--radius', root.style.getPropertyValue('--radius')]);
    root.style.setProperty('--radius', `${thema.straalPx}px`);
  }
  if (typeof thema.tekstLettertype === 'string' && thema.tekstLettertype) {
    herstel.push(['--font-sans', root.style.getPropertyValue('--font-sans')]);
    root.style.setProperty('--font-sans', thema.tekstLettertype);
  }
  if (thema.schaduw) {
    herstel.push(['--sb-schaduw', root.style.getPropertyValue('--sb-schaduw')]);
    const schaduwWaarde = thema.schaduw === 'geen'
      ? 'none'
      : thema.schaduw === 'sterk'
        ? '0 16px 38px rgba(15,23,42,.2)'
        : '0 8px 22px rgba(15,23,42,.1)';
    root.style.setProperty('--sb-schaduw', schaduwWaarde);
  }
  return () => {
    for (const [cssVar, oud] of herstel) {
      if (oud) root.style.setProperty(cssVar, oud);
      else root.style.removeProperty(cssVar);
    }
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

  for (const ov of Object.values(overrides)) {
    if (!ov?.sleutel) continue;
    let doelen: HTMLElement[] = [];
    try {
      doelen = Array.from(document.querySelectorAll<HTMLElement>(ov.sleutel)).filter((n) => !isHostUiElement(n));
    } catch {
      continue;
    }
    for (const node of doelen) {
      const oudStyle = node.getAttribute('style');
      const oudHref = node.tagName === 'A' ? node.getAttribute('href') : null;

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
      if (s) {
        if (s.achtergrond) node.style.background = s.achtergrond;
        if (s.tekstKleur) node.style.color = s.tekstKleur;
        if (s.randKleur || s.randDiktePx !== undefined) {
          node.style.border = `${s.randDiktePx ?? 1}px solid ${s.randKleur || 'currentColor'}`;
        }
        if (s.straalPx !== undefined) node.style.borderRadius = `${s.straalPx}px`;
        if (s.paddingPx !== undefined) node.style.padding = `${s.paddingPx}px`;
        if (s.marginOnderPx !== undefined) node.style.marginBottom = `${s.marginOnderPx}px`;
        if (s.groottePx !== undefined) node.style.fontSize = `${s.groottePx}px`;
        if (s.gewicht !== undefined) node.style.fontWeight = String(s.gewicht);
        if (s.regelhoogte !== undefined) node.style.lineHeight = String(s.regelhoogte);
        if (s.tekstUitlijning) node.style.textAlign = s.tekstUitlijning;
        if (s.w !== undefined) node.style.width = `${s.w}px`;
        if (s.minHoogte !== undefined) node.style.minHeight = `${s.minHoogte}px`;
        if (s.z !== undefined) node.style.zIndex = String(s.z);
        if (s.doorzichtigheid !== undefined && !isVerborgen) node.style.opacity = String(s.doorzichtigheid);
        if (s.schaduw === 'zacht') node.style.boxShadow = '0 8px 22px rgba(15,23,42,.1)';
        else if (s.schaduw === 'sterk') node.style.boxShadow = '0 16px 38px rgba(15,23,42,.2)';
        const transformParts: string[] = [];
        if (s.x !== undefined || s.y !== undefined) {
          transformParts.push(`translate(${Math.round(s.x ?? 0)}px, ${Math.round(s.y ?? 0)}px)`);
        }
        if (s.rotatie !== undefined && s.rotatie !== 0) {
          transformParts.push(`rotate(${s.rotatie}deg)`);
        }
        if (transformParts.length > 0) {
          node.style.transform = transformParts.join(' ');
        }
      }
      if (ov.volgorde !== undefined) {
        node.style.order = String(ov.volgorde);
      }
      let tekstGepatcht = false;
      if (ov.tekst !== undefined && (magTekstInlineVervangen(node) || magCompositeTekstInlineVervangen(node))) {
        tekstGepatcht = schrijfCompositeHostTekst(node, ov.tekst);
      }
      if (ov.href !== undefined && node.tagName === 'A') {
        node.setAttribute('href', veiligeHref(ov.href));
      }

      herstelLijst.push(() => {
        if (oudStyle === null) node.removeAttribute('style');
        else node.setAttribute('style', oudStyle);
        if (tekstGepatcht || COMPOSITE_TEKST_SNAPSHOTS.has(node) || node.hasAttribute('data-sb-orig-tekst')) {
          herstelCompositeHostTekst(node);
        }
        if (oudHref !== null && node.tagName === 'A') {
          node.setAttribute('href', oudHref);
        }
      });
    }
  }

  return () => {
    for (const fn of herstelLijst) fn();
  };
}
