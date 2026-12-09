// SITEBOUWER-006 — безпечне визначення стабільного ключа DOM-елемента й неруйнівне накладання стилів/текстів на живий сайт Mijn Ruimte.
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

/** Перевіряє, чи безпечно перезаписувати текст (лише чистий текстовий лист без дочірніх DOM-елементів React). */
export function magTekstInlineVervangen(el: HTMLElement): boolean {
  if (NIET_TEKST_TAGS.has(el.tagName)) return false;
  if (el.children.length > 0) return false;
  return true;
}

const THEMA_VAR_MAP: Array<[keyof NonNullable<HostSiteOntwerp['thema']>, string]> = [
  ['achtergrond', '--bg'],
  ['oppervlak', '--panel'],
  ['tekst', '--text'],
  ['gedempt', '--muted'],
  ['primair', '--accent'],
  ['rand', '--line'],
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
      const hadOrigTekst = node.hasAttribute('data-sb-orig-tekst');
      const oudTekst = hadOrigTekst ? node.getAttribute('data-sb-orig-tekst') : node.textContent;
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
        if (s.groottePx !== undefined) node.style.fontSize = `${s.groottePx}px`;
        if (s.gewicht !== undefined) node.style.fontWeight = String(s.gewicht);
        if (s.regelhoogte !== undefined) node.style.lineHeight = String(s.regelhoogte);
        if (s.tekstUitlijning) node.style.textAlign = s.tekstUitlijning;
        if (s.w !== undefined) node.style.width = `${s.w}px`;
        if (s.minHoogte !== undefined) node.style.minHeight = `${s.minHoogte}px`;
        if (s.doorzichtigheid !== undefined && !isVerborgen) node.style.opacity = String(s.doorzichtigheid);
        if (s.schaduw === 'zacht') node.style.boxShadow = '0 8px 22px rgba(15,23,42,.1)';
        else if (s.schaduw === 'sterk') node.style.boxShadow = '0 16px 38px rgba(15,23,42,.2)';
        if (s.x !== undefined || s.y !== undefined) {
          node.style.transform = `translate(${Math.round(s.x ?? 0)}px, ${Math.round(s.y ?? 0)}px)`;
        }
      }
      if (ov.volgorde !== undefined) {
        node.style.order = String(ov.volgorde);
      }
      if (ov.tekst !== undefined && magTekstInlineVervangen(node)) {
        if (!hadOrigTekst && oudTekst !== null) node.setAttribute('data-sb-orig-tekst', oudTekst);
        if (node.textContent !== ov.tekst) node.textContent = ov.tekst;
      }
      if (ov.href !== undefined && node.tagName === 'A') {
        node.setAttribute('href', veiligeHref(ov.href));
      }

      herstelLijst.push(() => {
        if (oudStyle === null) node.removeAttribute('style');
        else node.setAttribute('style', oudStyle);
        if (node.hasAttribute('data-sb-orig-tekst')) {
          node.textContent = node.getAttribute('data-sb-orig-tekst');
          node.removeAttribute('data-sb-orig-tekst');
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
