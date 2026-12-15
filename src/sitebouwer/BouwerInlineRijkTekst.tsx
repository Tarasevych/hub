// SITEBOUWER-011 — реальний ProseMirror-редактор форматованого тексту на подвійному кліку
// із зовнішньою плаваючою панеллю форматування через `createPortal(..., document.body)`
// та двоетапним очищенням (`sanitiseerRijkTekst` + `sanitiseerRijkTekstHtml` + `DOMPurify`, без застарілих браузерних команд).
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import DOMPurify from 'dompurify';
import {
  DOMParser as PmDOMParser,
  DOMSerializer as PmDOMSerializer,
  Schema,
  type MarkType,
  type NodeSpec,
} from 'prosemirror-model';
import { schema as basisSchema } from 'prosemirror-schema-basic';
import { addListNodes, liftListItem, sinkListItem, wrapInList } from 'prosemirror-schema-list';
import { EditorState, type Command } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';
import { history, redo, undo } from 'prosemirror-history';
import { keymap } from 'prosemirror-keymap';
import { baseKeymap, setBlockType, toggleMark } from 'prosemirror-commands';
import {
  Bold,
  Check,
  IndentDecrease,
  IndentIncrease,
  Italic,
  Link2,
  List,
  ListOrdered,
  Redo2,
  Strikethrough,
  Underline,
  Undo2,
  X,
} from 'lucide-react';
import { sanitiseerRijkTekst } from '../../shared/sitebouwer-cms';
import { sanitiseerRijkTekstHtml } from '../../shared/sitebouwer-compiler';
import {
  TYPOGRAFIE_TOKENS_VOLGORDE,
  themaNaarMerkSysteem,
  type MerkSysteemTokens,
  type TekstTransformSoort,
  type TypografieTokenId,
} from '../../shared/sitebouwer-merk';
import {
  isVeiligeKleur,
  veiligeHref,
  type BouwerTaal,
  type ElementActie,
  type ElementStijl,
  type SiteElement,
  type SiteThemaTokens,
} from '../../shared/sitebouwer-model';
import { STANDAARD_REFERENTIE_BREEDTE_PX } from '../../shared/sitebouwer-rooster';

export type SemantischeTekstTag = 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6' | 'p' | 'span' | 'blockquote';

export interface InlineRijkTekstResultaat {
  tekst: string;
  html: string;
  niveau?: 1 | 2 | 3 | 4 | 5 | 6;
  semantischeTag: SemantischeTekstTag;
  stijlPatch: Partial<ElementStijl>;
  actie?: ElementActie;
}

const TOEGESTANE_INLINE_TAGS = new Set([
  'b', 'strong', 'i', 'em', 'u', 's', 'del', 'span', 'a', 'ul', 'ol', 'li', 'blockquote', 'p', 'br', 'mark',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
]);

const TOEGESTANE_TAGS_LIJST = [
  'b', 'strong', 'i', 'em', 'u', 's', 'del', 'span', 'a', 'ul', 'ol', 'li', 'blockquote', 'p', 'br', 'mark',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
];

const TOEGESTANE_ATTRS_LIJST = ['href', 'target', 'rel', 'dir', 'class'];

export const SEMANTISCHE_TEKST_TAGS: readonly SemantischeTekstTag[] = [
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'span', 'blockquote',
];

export const LETTERTYPE_OPTIES: ReadonlyArray<{ labelUk: string; labelNl: string; label: string; waarde: string }> = [
  { labelUk: 'Без зарубок (Система)', labelNl: 'Schreefloos (Systeem)', label: 'System Sans', waarde: '"Segoe UI", system-ui, -apple-system, sans-serif' },
  { labelUk: 'Редакційна антиква', labelNl: 'Redactionele schreef', label: 'Editorial Serif', waarde: 'Georgia, "Times New Roman", serif' },
  { labelUk: 'Гуманістичний гротеск', labelNl: 'Humanistische sans', label: 'Humanist Sans', waarde: '"Trebuchet MS", "Segoe UI", sans-serif' },
  { labelUk: 'Моноширинний код', labelNl: 'Monospace', label: 'Monospace', waarde: '"Cascadia Code", Consolas, monospace' },
];

// Побудова безпечної ProseMirror-схеми зі списками та форматуванням B/I/U/S/Link
const basisNodes = addListNodes(basisSchema.spec.nodes as never, 'paragraph block*', 'block');
const aangepasteMarks = basisSchema.spec.marks
  .update('link', {
    attrs: {
      href: { validate: 'string' },
      title: { default: null, validate: 'string|null' },
    },
    inclusive: false,
    parseDOM: [
      {
        tag: 'a[href]',
        getAttrs(dom) {
          const el = dom as HTMLElement;
          return {
            href: veiligeHref(el.getAttribute('href') || '#'),
            title: el.getAttribute('title'),
          };
        },
      },
    ],
    toDOM(node) {
      return ['a', { href: veiligeHref(String(node.attrs.href || '#')), rel: 'noopener noreferrer', title: node.attrs.title }, 0];
    },
  })
  .addToEnd('underline', {
    parseDOM: [
      { tag: 'u' },
      { style: 'text-decoration', getAttrs: (v) => (typeof v === 'string' && v.includes('underline') ? {} : false) },
    ],
    toDOM: () => ['u', 0],
  })
  .addToEnd('strike', {
    parseDOM: [
      { tag: 's' },
      { tag: 'del' },
      { style: 'text-decoration', getAttrs: (v) => (typeof v === 'string' && v.includes('line-through') ? {} : false) },
    ],
    toDOM: () => ['s', 0],
  });

const RIJK_SCHEMA = new Schema({
  nodes: basisNodes as unknown as Record<string, NodeSpec>,
  marks: aangepasteMarks,
});

/** Конвертує піксельний розмір у `cqw` відносно еталонної ширини (`1280px`). */
export function pxNaarCqwTekst(px: number, referentieBreedte = STANDAARD_REFERENTIE_BREEDTE_PX): number {
  const ref = Math.max(320, referentieBreedte);
  return Math.round((px / ref) * 10000) / 100;
}

/** Конвертує розмір із `cqw` назад у пікселі відносно еталонної ширини (`1280px`). */
export function cqwNaarPxTekst(cqw: number, referentieBreedte = STANDAARD_REFERENTIE_BREEDTE_PX): number {
  const ref = Math.max(320, referentieBreedte);
  return Math.max(10, Math.min(180, Math.round((cqw * ref) / 100)));
}

/** Видаляє HTML-розмітку й повертає чистий текст для зворотного збереження в `element.tekst`. */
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

/** Суворе очищення HTML інлайн-редактора (`sanitiseerRijkTekst` + `sanitiseerRijkTekstHtml` + `DOMPurify`). */
export function sanitiseerInlineRijkHtml(rawHtml: string): string {
  const voorSchoon = sanitiseerRijkTekstHtml(sanitiseerRijkTekst(rawHtml));
  let resultaat = voorSchoon;

  if (typeof window !== 'undefined' && typeof DOMPurify?.sanitize === 'function' && DOMPurify.isSupported) {
    resultaat = DOMPurify.sanitize(voorSchoon, {
      ALLOWED_TAGS: TOEGESTANE_TAGS_LIJST,
      ALLOWED_ATTR: TOEGESTANE_ATTRS_LIJST,
      ALLOW_DATA_ATTR: false,
      ALLOWED_URI_REGEXP: /^(?:https?:|mailto:|tel:|#|\/)/i,
    }) as string;
  } else {
    resultaat = voorSchoon.replace(/<\s*(\/?)\s*([a-z0-9-]+)([^>]*)>/gi, (_m, slash: string, tag: string, rest: string) => {
      const lower = tag.toLowerCase();
      if (!TOEGESTANE_INLINE_TAGS.has(lower)) return '';
      if (slash) return `</${lower}>`;
      if (lower === 'a') {
        const hrefMatch = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(rest);
        const veilige = veiligeHref(hrefMatch ? (hrefMatch[1] ?? hrefMatch[2] ?? hrefMatch[3] ?? '') : '#');
        return `<a href="${veilige}" rel="noopener noreferrer">`;
      }
      if (lower === 'br') return '<br />';
      return `<${lower}>`;
    });
  }

  return resultaat.trim();
}

/** Повертає стильовий патч для вибраного типографічного токена теми (`H1`–`H6`, `P1`–`P3`). */
export function bouwTypografieTokenPatch(
  tokenId: TypografieTokenId,
  thema: SiteThemaTokens,
  merkSysteem?: MerkSysteemTokens,
): {
  stijlPatch: Partial<ElementStijl>;
  semantischeTag: SemantischeTekstTag;
  niveau?: 1 | 2 | 3 | 4 | 5 | 6;
} {
  const systeem = merkSysteem ?? themaNaarMerkSysteem(thema);
  const def = systeem.typografie[tokenId] ?? systeem.typografie.p2;
  const isKop = tokenId.startsWith('h');
  const niveau = isKop ? (Number(tokenId.slice(1)) as 1 | 2 | 3 | 4 | 5 | 6) : undefined;
  return {
    semantischeTag: isKop ? (tokenId as SemantischeTekstTag) : 'p',
    niveau,
    stijlPatch: {
      typografieToken: tokenId,
      lettertype: def.lettertype,
      groottePx: def.groottePx,
      gewicht: def.gewicht,
      regelhoogte: def.regelhoogte,
      letterAfstandPx: def.letterAfstandPx,
      tekstTransform: def.tekstTransform,
      handmatigeTypografieOverride: false,
    },
  };
}

function bepaalBeginTag(el: SiteElement, opgeslagenTag?: SemantischeTekstTag): SemantischeTekstTag {
  if (opgeslagenTag && SEMANTISCHE_TEKST_TAGS.includes(opgeslagenTag)) return opgeslagenTag;
  if (el.semantischeTag && SEMANTISCHE_TEKST_TAGS.includes(el.semantischeTag as SemantischeTekstTag)) {
    return el.semantischeTag as SemantischeTekstTag;
  }
  if (el.soort === 'kop') {
    const n = Math.min(6, Math.max(1, el.niveau ?? 2));
    return `h${n}` as SemantischeTekstTag;
  }
  if (el.soort === 'knop' || el.soort === 'vorm') return 'span';
  return 'p';
}

function escapeBasisHtml(tekst: string): string {
  return String(tekst || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function isMarkActief(state: EditorState, type?: MarkType): boolean {
  if (!type) return false;
  const { from, $from, to, empty } = state.selection;
  if (empty) return Boolean(type.isInSet(state.storedMarks || $from.marks()));
  return state.doc.rangeHasMark(from, to, type);
}

function serializePmDoc(state: EditorState, docObj?: Document): string {
  const d = docObj ?? (typeof document !== 'undefined' ? document : undefined);
  if (!d) return '';
  const container = d.createElement('div');
  const fragment = PmDOMSerializer.fromSchema(RIJK_SCHEMA).serializeFragment(state.doc.content, { document: d });
  container.appendChild(fragment);
  return sanitiseerInlineRijkHtml(container.innerHTML);
}

export interface BouwerInlineRijkTekstProps {
  taal: BouwerTaal;
  element: SiteElement;
  thema: SiteThemaTokens;
  merkSysteem?: MerkSysteemTokens;
  beginHtml?: string;
  beginTag?: SemantischeTekstTag;
  onCommit: (resultaat: InlineRijkTekstResultaat) => void;
  onAnnuleer: () => void;
}

export default function BouwerInlineRijkTekst({
  taal,
  element,
  thema,
  merkSysteem,
  beginHtml,
  beginTag,
  onCommit,
  onAnnuleer,
}: BouwerInlineRijkTekstProps) {
  const uk = taal === 'uk';
  const systeem = useMemo(() => merkSysteem ?? themaNaarMerkSysteem(thema), [merkSysteem, thema]);

  const [tokenId, setTokenId] = useState<TypografieTokenId>(
    element.stijl.typografieToken
      ?? (element.soort === 'kop' ? (`h${Math.min(6, Math.max(1, element.niveau ?? 2))}` as TypografieTokenId) : 'p2'),
  );
  const [semantischeTag, setSemantischeTag] = useState<SemantischeTekstTag>(() => bepaalBeginTag(element, beginTag));
  const [lettertype, setLettertype] = useState<string>(element.stijl.lettertype || (element.soort === 'kop' ? thema.kopLettertype : thema.tekstLettertype));
  const [maatEenheid, setMaatEenheid] = useState<'px' | 'cqw'>('px');
  const [groottePx, setGroottePx] = useState<number>(element.stijl.groottePx ?? (element.soort === 'kop' ? 32 : 16));
  const [gewicht, setGewicht] = useState<400 | 500 | 600 | 700 | 800>(element.stijl.gewicht ?? (element.soort === 'kop' ? 700 : 400));
  const [vetActief, setVetActief] = useState<boolean>((element.stijl.gewicht ?? 400) >= 700);
  const [cursief, setCursief] = useState<boolean>(false);
  const [onderstreept, setOnderstreept] = useState<boolean>(false);
  const [doorgehaald, setDoorgehaald] = useState<boolean>(false);
  const [regelhoogte, setRegelhoogte] = useState<number>(element.stijl.regelhoogte ?? 1.45);
  const [letterAfstandPx, setLetterAfstandPx] = useState<number>(element.stijl.letterAfstandPx ?? 0);
  const [tekstTransform, setTekstTransform] = useState<TekstTransformSoort>(element.stijl.tekstTransform ?? 'none');
  const [paddingPx, setPaddingPx] = useState<number>(element.stijl.paddingPx ?? 4);
  const [schriftRichting, setSchriftRichting] = useState<'ltr' | 'rtl'>(element.stijl.schriftRichting === 'rtl' ? 'rtl' : 'ltr');
  const [tekstKleur, setTekstKleur] = useState<string>(
    element.stijl.tekstKleur && isVeiligeKleur(element.stijl.tekstKleur) ? element.stijl.tekstKleur : thema.tekst,
  );
  const [achtergrond, setAchtergrond] = useState<string>(
    element.stijl.achtergrond && isVeiligeKleur(element.stijl.achtergrond) ? element.stijl.achtergrond : 'transparent',
  );
  const [tekstOmtrek, setTekstOmtrek] = useState<string>(element.stijl.tekstOmtrek ?? '');
  const [tekstSchaduw, setTekstSchaduw] = useState<string>(element.stijl.tekstSchaduw ?? 'geen');
  const [linkOpen, setLinkOpen] = useState<boolean>(false);
  const [linkUrl, setLinkUrl] = useState<string>(element.actie?.doel ?? '');
  const [pmGemount, setPmGemount] = useState<boolean>(false);
  const [balkPos, setBalkPos] = useState<{ top: number; left: number }>({ top: 12, left: 12 });

  const startHtml = useMemo(() => {
    const bron = beginHtml || element.rijkTekstHtml || '';
    if (bron.trim()) return sanitiseerInlineRijkHtml(bron);
    return `<p>${escapeBasisHtml(element.tekst || '')}</p>`;
  }, [beginHtml, element.rijkTekstHtml, element.tekst]);

  const [htmlWaarde, setHtmlWaarde] = useState<string>(startHtml);
  const htmlRef = useRef<string>(startHtml);
  const rootRef = useRef<HTMLDivElement>(null);
  const mountRef = useRef<HTMLDivElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);

  const herberekenBalkPositie = useCallback(() => {
    if (typeof window === 'undefined') return;
    const root = rootRef.current;
    if (!root) return;
    const rect = root.getBoundingClientRect();
    let vpTop = rect.top;
    let vpBottom = rect.bottom;
    let vpLeft = rect.left;

    const ownerWin = root.ownerDocument?.defaultView;
    const frameEl = ownerWin && ownerWin !== window ? (ownerWin.frameElement as HTMLElement | null) : null;
    if (frameEl) {
      const fBox = frameEl.getBoundingClientRect();
      const schaal = frameEl.offsetWidth > 0 ? fBox.width / frameEl.offsetWidth : 1;
      vpTop = fBox.top + rect.top * schaal;
      vpBottom = fBox.top + rect.bottom * schaal;
      vpLeft = fBox.left + rect.left * schaal;
    }

    const portalDoel = (document.querySelector('.sb-studio-volledig') as HTMLElement | null) ?? document.body;
    const doelBox = portalDoel ? portalDoel.getBoundingClientRect() : null;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    const barRect = toolbarRef.current?.getBoundingClientRect();
    const barW = Math.min(vw - 16, Math.max(300, Math.round(barRect?.width || 560)));
    const barH = Math.round(barRect?.height || 92);
    const maxLeft = Math.max(8, vw - barW - 8);
    const clampedLeft = Math.min(Math.max(8, Math.round(vpLeft)), maxLeft);

    const bovenTop = Math.round(vpTop - barH - 10);
    const onderTop = Math.round(vpBottom + 10);
    const preferredTop = bovenTop >= 56 ? bovenTop : (onderTop + barH <= vh - 8 ? onderTop : Math.max(56, bovenTop));
    const maxTop = Math.max(8, vh - barH - 8);
    const clampedTop = Math.min(Math.max(8, preferredTop), maxTop);

    const relTop = Math.round(clampedTop - (doelBox?.top ?? 0) + (portalDoel === document.body ? (window.scrollY || 0) : 0));
    const relLeft = Math.round(clampedLeft - (doelBox?.left ?? 0) + (portalDoel === document.body ? (window.scrollX || 0) : 0));

    setBalkPos({
      top: Math.max(4, relTop),
      left: Math.max(4, relLeft),
    });
  }, []);

  const syncToolbarVanState = useCallback((state: EditorState) => {
    setVetActief(isMarkActief(state, RIJK_SCHEMA.marks.strong));
    setCursief(isMarkActief(state, RIJK_SCHEMA.marks.em));
    setOnderstreept(isMarkActief(state, RIJK_SCHEMA.marks.underline));
    setDoorgehaald(isMarkActief(state, RIJK_SCHEMA.marks.strike));
  }, []);

  const bouwResultaat = useCallback((): InlineRijkTekstResultaat => {
    const view = viewRef.current;
    const ruw = view ? serializePmDoc(view.state, view.dom.ownerDocument) : htmlRef.current;
    const schoonHtml = sanitiseerInlineRijkHtml(ruw);
    const platteTekst = stripHtmlNaarPlatteTekst(schoonHtml) || element.tekst || '';
    const isKopTag = /^h[1-6]$/.test(semantischeTag);
    const niveau = isKopTag ? (Number(semantischeTag.slice(1)) as 1 | 2 | 3 | 4 | 5 | 6) : element.niveau;

    const stijlPatch: Partial<ElementStijl> = {
      typografieToken: tokenId,
      lettertype,
      groottePx,
      gewicht,
      regelhoogte,
      letterAfstandPx,
      tekstTransform,
      paddingPx,
      schriftRichting,
      tekstKleur,
      ...(achtergrond !== 'transparent' ? { achtergrond } : {}),
      tekstOmtrek: tekstOmtrek || undefined,
      tekstSchaduw: tekstSchaduw === 'geen' ? undefined : tekstSchaduw,
      handmatigeTypografieOverride: true,
    };

    const trimUrl = linkUrl.trim();
    const actie: ElementActie | undefined = trimUrl
      ? {
          soort: trimUrl.startsWith('#') ? 'anker' : trimUrl.startsWith('/') ? 'pagina' : 'url',
          doel: veiligeHref(trimUrl),
        }
      : element.actie;

    return {
      tekst: platteTekst,
      html: schoonHtml,
      niveau,
      semantischeTag,
      stijlPatch,
      actie,
    };
  }, [
    achtergrond, element.actie, element.niveau, element.tekst, gewicht, groottePx,
    letterAfstandPx, lettertype, linkUrl, paddingPx, regelhoogte, schriftRichting,
    semantischeTag, tekstKleur, tekstOmtrek, tekstSchaduw, tekstTransform, tokenId,
  ]);

  const bevestigRef = useRef<() => void>(() => undefined);
  const annuleerRef = useRef<() => void>(onAnnuleer);
  bevestigRef.current = () => onCommit(bouwResultaat());
  annuleerRef.current = onAnnuleer;

  // Ініціалізація реального ProseMirror EditorView
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount || typeof document === 'undefined') return;

    const parseDoc = mount.ownerDocument || document;
    const tmp = parseDoc.createElement('div');
    tmp.innerHTML = startHtml;
    const pmDoc = PmDOMParser.fromSchema(RIJK_SCHEMA).parse(tmp);

    const kmap = keymap({
      'Mod-z': undo,
      'Mod-y': redo,
      'Mod-Shift-z': redo,
      'Mod-b': toggleMark(RIJK_SCHEMA.marks.strong),
      'Mod-i': toggleMark(RIJK_SCHEMA.marks.em),
      'Mod-u': toggleMark(RIJK_SCHEMA.marks.underline),
      Enter: (state, dispatch) => {
        if (element.soort !== 'tekst') {
          bevestigRef.current();
          return true;
        }
        return baseKeymap.Enter?.(state, dispatch) ?? false;
      },
      'Mod-Enter': () => {
        bevestigRef.current();
        return true;
      },
      Escape: () => {
        annuleerRef.current();
        return true;
      },
    });

    const state = EditorState.create({
      doc: pmDoc,
      plugins: [history(), kmap, keymap(baseKeymap)],
    });

    mount.innerHTML = '';
    const view = new EditorView(mount, {
      state,
      attributes: {
        class: 'sb-prosemirror-editor',
        'aria-label': uk ? 'Редактор тексту' : 'Teksteditor',
      },
      dispatchTransaction(tr) {
        const next = view.state.apply(tr);
        view.updateState(next);
        syncToolbarVanState(next);
        if (tr.docChanged) {
          const nieuwHtml = serializePmDoc(next, view.dom.ownerDocument);
          htmlRef.current = nieuwHtml;
          setHtmlWaarde(nieuwHtml);
        }
      },
    });

    viewRef.current = view;
    setPmGemount(true);
    syncToolbarVanState(state);
    const win = mount.ownerDocument?.defaultView ?? window;
    const focusRaf = win.requestAnimationFrame(() => {
      try { win.focus?.(); } catch { /* ігнор */ }
      view.focus();
      herberekenBalkPositie();
    });

    return () => {
      win.cancelAnimationFrame(focusRaf);
      view.destroy();
      viewRef.current = null;
      setPmGemount(false);
    };
  }, [element.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Слідкуємо за позицією зовнішньої панелі форматування та кліком поза редактором для атомарного комміту
  useEffect(() => {
    herberekenBalkPositie();
    if (typeof window === 'undefined') return;
    const docs: Document[] = [document];
    const ownerDoc = rootRef.current?.ownerDocument;
    if (ownerDoc && ownerDoc !== document) docs.push(ownerDoc);

    const onOutsidePointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (rootRef.current?.contains(target) || toolbarRef.current?.contains(target)) return;
      bevestigRef.current();
    };
    const onRepos = () => herberekenBalkPositie();

    for (const d of docs) d.addEventListener('pointerdown', onOutsidePointerDown, true);
    window.addEventListener('resize', onRepos);
    window.addEventListener('scroll', onRepos, true);
    const rafId = window.requestAnimationFrame(() => herberekenBalkPositie());
    return () => {
      window.cancelAnimationFrame(rafId);
      for (const d of docs) d.removeEventListener('pointerdown', onOutsidePointerDown, true);
      window.removeEventListener('resize', onRepos);
      window.removeEventListener('scroll', onRepos, true);
    };
  }, [herberekenBalkPositie, linkOpen, maatEenheid, pmGemount]);

  const voerPmCommandoUit = (cmd: Command) => {
    const view = viewRef.current;
    if (!view) return false;
    view.focus();
    const ok = cmd(view.state, view.dispatch, view);
    syncToolbarVanState(view.state);
    const nieuw = serializePmDoc(view.state);
    htmlRef.current = nieuw;
    setHtmlWaarde(nieuw);
    return ok;
  };

  const pasLijstOfInlineToe = (actie: 'bold' | 'italic' | 'underline' | 'strike' | 'ul' | 'ol' | 'link' | 'indent+' | 'indent-' | 'blockquote', extra?: string) => {
    const view = viewRef.current;
    if (!view) {
      if (actie === 'ul') {
        const nieuw = sanitiseerInlineRijkHtml(`<ul><li>${htmlRef.current || element.tekst || ''}</li></ul>`);
        htmlRef.current = nieuw;
        setHtmlWaarde(nieuw);
      } else if (actie === 'ol') {
        const nieuw = sanitiseerInlineRijkHtml(`<ol><li>${htmlRef.current || element.tekst || ''}</li></ol>`);
        htmlRef.current = nieuw;
        setHtmlWaarde(nieuw);
      }
      return;
    }

    if (actie === 'bold') {
      const ok = voerPmCommandoUit(toggleMark(RIJK_SCHEMA.marks.strong));
      if (!ok || view.state.selection.empty) {
        setGewicht((g) => (g >= 700 ? 400 : 700));
      }
    } else if (actie === 'italic') {
      voerPmCommandoUit(toggleMark(RIJK_SCHEMA.marks.em));
    } else if (actie === 'underline') {
      voerPmCommandoUit(toggleMark(RIJK_SCHEMA.marks.underline));
    } else if (actie === 'strike') {
      voerPmCommandoUit(toggleMark(RIJK_SCHEMA.marks.strike));
    } else if (actie === 'ul' && RIJK_SCHEMA.nodes.bullet_list) {
      voerPmCommandoUit(wrapInList(RIJK_SCHEMA.nodes.bullet_list));
    } else if (actie === 'ol' && RIJK_SCHEMA.nodes.ordered_list) {
      voerPmCommandoUit(wrapInList(RIJK_SCHEMA.nodes.ordered_list));
    } else if (actie === 'indent+' && RIJK_SCHEMA.nodes.list_item) {
      if (!voerPmCommandoUit(sinkListItem(RIJK_SCHEMA.nodes.list_item))) {
        setPaddingPx((p) => Math.min(64, p + 4));
      }
    } else if (actie === 'indent-' && RIJK_SCHEMA.nodes.list_item) {
      if (!voerPmCommandoUit(liftListItem(RIJK_SCHEMA.nodes.list_item))) {
        setPaddingPx((p) => Math.max(0, p - 4));
      }
    } else if (actie === 'blockquote' && RIJK_SCHEMA.nodes.blockquote) {
      voerPmCommandoUit(setBlockType(RIJK_SCHEMA.nodes.blockquote));
    } else if (actie === 'link' && extra) {
      const href = veiligeHref(extra);
      if (view.state.selection.empty) {
        const mark = RIJK_SCHEMA.marks.link.create({ href });
        const linkNode = RIJK_SCHEMA.text(href, [mark]);
        const tr = view.state.tr.replaceSelectionWith(linkNode, false);
        view.dispatch(tr);
      } else {
        voerPmCommandoUit(toggleMark(RIJK_SCHEMA.marks.link, { href }));
      }
      const nieuw = serializePmDoc(view.state);
      htmlRef.current = nieuw;
      setHtmlWaarde(nieuw);
    }
  };

  const kiesTypoToken = (id: TypografieTokenId) => {
    setTokenId(id);
    const res = bouwTypografieTokenPatch(id, thema, systeem);
    setSemantischeTag(res.semantischeTag);
    if (res.stijlPatch.lettertype) setLettertype(res.stijlPatch.lettertype);
    if (res.stijlPatch.groottePx) setGroottePx(res.stijlPatch.groottePx);
    if (res.stijlPatch.gewicht) {
      setGewicht(res.stijlPatch.gewicht);
      setVetActief(res.stijlPatch.gewicht >= 700);
    }
    if (res.stijlPatch.regelhoogte) setRegelhoogte(res.stijlPatch.regelhoogte);
    if (res.stijlPatch.letterAfstandPx !== undefined) setLetterAfstandPx(res.stijlPatch.letterAfstandPx);
    if (res.stijlPatch.tekstTransform) setTekstTransform(res.stijlPatch.tekstTransform);
  };

  const schaduwCss = tekstSchaduw === 'zacht'
    ? '0 2px 6px rgba(15,23,42,.24)'
    : tekstSchaduw === 'sterk'
      ? '0 4px 14px rgba(15,23,42,.42)'
      : undefined;

  const weergaveMaat = maatEenheid === 'cqw' ? pxNaarCqwTekst(groottePx) : groottePx;
  const balkStijl: CSSProperties = {
    top: `${balkPos.top}px`,
    left: `${balkPos.left}px`,
  };

  const balkNode = (
    <div
      ref={toolbarRef}
      className='sb-rijk-balk'
      role='toolbar'
      aria-label={uk ? 'Панель форматування тексту' : 'Tekstopmaakbalk'}
      style={balkStijl}
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className='sb-rijk-rij'>
        <select
          className='sb-rijk-select'
          aria-label={uk ? 'Токен типографіки' : 'Typografietoken'}
          value={tokenId}
          onChange={(e) => kiesTypoToken(e.target.value as TypografieTokenId)}
        >
          {TYPOGRAFIE_TOKENS_VOLGORDE.map((tid) => (
            <option key={tid} value={tid}>{tid.toUpperCase()}</option>
          ))}
        </select>

        <select
          className='sb-rijk-select'
          aria-label={uk ? 'HTML-тег' : 'HTML-tag'}
          value={semantischeTag}
          onChange={(e) => setSemantischeTag(e.target.value as SemantischeTekstTag)}
        >
          {SEMANTISCHE_TEKST_TAGS.map((t) => (
            <option key={t} value={t}>&lt;{t}&gt;</option>
          ))}
        </select>

        <select
          className='sb-rijk-select'
          aria-label={uk ? 'Шрифт' : 'Lettertype'}
          value={lettertype}
          onChange={(e) => setLettertype(e.target.value)}
        >
          {LETTERTYPE_OPTIES.map((opt) => (
            <option key={opt.waarde} value={opt.waarde}>{uk ? opt.labelUk : opt.labelNl}</option>
          ))}
        </select>

        <label className='sb-rijk-maat-veld' title={uk ? 'Розмір шрифту' : 'Tekstgrootte'}>
          <input
            type='number'
            className='sb-rijk-num'
            aria-label={uk ? `Розмір (${maatEenheid})` : `Grootte (${maatEenheid})`}
            step={maatEenheid === 'cqw' ? 0.1 : 1}
            min={maatEenheid === 'cqw' ? 0.8 : 10}
            max={maatEenheid === 'cqw' ? 14 : 160}
            value={weergaveMaat}
            onChange={(e) => {
              const v = Number(e.target.value);
              if (!Number.isFinite(v)) return;
              setGroottePx(maatEenheid === 'cqw' ? cqwNaarPxTekst(v) : Math.max(10, Math.min(160, Math.round(v))));
            }}
          />
          <button
            type='button'
            className='sb-rijk-knop'
            aria-label={uk ? 'Перемкнути одиниці виміру' : 'Maateenheid wisselen'}
            onClick={() => setMaatEenheid((m) => (m === 'px' ? 'cqw' : 'px'))}
          >
            {maatEenheid === 'px' ? (uk ? 'пкс' : 'px') : (uk ? 'відн.' : 'cqw')}
          </button>
        </label>

        <label className='sb-rijk-mini-veld' title={uk ? 'Міжрядковий інтервал' : 'Regelhoogte'}>
          <span>{uk ? 'Міжряддя' : 'Regel'}</span>
          <input
            type='number'
            className='sb-rijk-num'
            aria-label={uk ? 'Міжряддя' : 'Regelhoogte'}
            step={0.05}
            min={0.9}
            max={2.6}
            value={regelhoogte}
            onChange={(e) => setRegelhoogte(Math.max(0.9, Math.min(2.6, Number(e.target.value) || 1.4)))}
          />
        </label>

        <label className='sb-rijk-mini-veld' title={uk ? 'Міжлітерний інтервал' : 'Letterafstand'}>
          <span>{uk ? 'Інтервал' : 'Spatiëring'}</span>
          <input
            type='number'
            className='sb-rijk-num'
            aria-label={uk ? 'Інтервал між літерами' : 'Letterafstand'}
            step={0.2}
            min={-3}
            max={16}
            value={letterAfstandPx}
            onChange={(e) => setLetterAfstandPx(Math.max(-3, Math.min(16, Number(e.target.value) || 0)))}
          />
        </label>
      </div>

      <div className='sb-rijk-rij'>
        <div className='sb-rijk-groep'>
          <button
            type='button'
            className={`sb-rijk-knop ${vetActief || gewicht >= 700 ? 'is-actief' : ''}`}
            aria-label={uk ? 'Жирний' : 'Vet'}
            onClick={() => pasLijstOfInlineToe('bold')}
          >
            <Bold size={13} />
          </button>
          <button
            type='button'
            className={`sb-rijk-knop ${cursief ? 'is-actief' : ''}`}
            aria-label={uk ? 'Курсив' : 'Cursief'}
            onClick={() => pasLijstOfInlineToe('italic')}
          >
            <Italic size={13} />
          </button>
          <button
            type='button'
            className={`sb-rijk-knop ${onderstreept ? 'is-actief' : ''}`}
            aria-label={uk ? 'Підкреслений' : 'Onderstreept'}
            onClick={() => pasLijstOfInlineToe('underline')}
          >
            <Underline size={13} />
          </button>
          <button
            type='button'
            className={`sb-rijk-knop ${doorgehaald ? 'is-actief' : ''}`}
            aria-label={uk ? 'Закреслений' : 'Doorgehaald'}
            onClick={() => pasLijstOfInlineToe('strike')}
          >
            <Strikethrough size={13} />
          </button>
        </div>

        <select
          className='sb-rijk-select'
          aria-label={uk ? 'Регістр тексту' : 'Teksttransform'}
          value={tekstTransform}
          onChange={(e) => setTekstTransform(e.target.value as TekstTransformSoort)}
        >
          <option value='none'>{uk ? 'Звичайний' : 'Normaal'}</option>
          <option value='uppercase'>{uk ? 'ВЕРХНІЙ' : 'HOOFDLETTERS'}</option>
          <option value='lowercase'>{uk ? 'нижній' : 'klein'}</option>
          <option value='capitalize'>{uk ? 'З великої' : 'Beginhoofdletter'}</option>
        </select>

        <div className='sb-rijk-groep'>
          <button
            type='button'
            className='sb-rijk-knop'
            aria-label={uk ? 'Маркований список' : 'Opsommingslijst'}
            onClick={() => pasLijstOfInlineToe('ul')}
          >
            <List size={13} />
          </button>
          <button
            type='button'
            className='sb-rijk-knop'
            aria-label={uk ? 'Нумерований список' : 'Genummerde lijst'}
            onClick={() => pasLijstOfInlineToe('ol')}
          >
            <ListOrdered size={13} />
          </button>
          <button
            type='button'
            className='sb-rijk-knop'
            aria-label={uk ? 'Зменшити відступ' : 'Inspringen verkleinen'}
            onClick={() => pasLijstOfInlineToe('indent-')}
          >
            <IndentDecrease size={13} />
          </button>
          <button
            type='button'
            className='sb-rijk-knop'
            aria-label={uk ? 'Збільшити відступ' : 'Inspringen vergroten'}
            onClick={() => pasLijstOfInlineToe('indent+')}
          >
            <IndentIncrease size={13} />
          </button>
          <button
            type='button'
            className='sb-rijk-knop'
            aria-label={uk ? 'Скасувати крок' : 'Ongedaan maken'}
            onClick={() => voerPmCommandoUit(undo)}
          >
            <Undo2 size={13} />
          </button>
          <button
            type='button'
            className='sb-rijk-knop'
            aria-label={uk ? 'Повторити крок' : 'Opnieuw'}
            onClick={() => voerPmCommandoUit(redo)}
          >
            <Redo2 size={13} />
          </button>
        </div>

        <button
          type='button'
          className={`sb-rijk-knop ${schriftRichting === 'rtl' ? 'is-actief' : ''}`}
          aria-label={uk ? 'Напрямок письма' : 'Schrijfrichting'}
          onClick={() => setSchriftRichting((r) => (r === 'ltr' ? 'rtl' : 'ltr'))}
        >
          {schriftRichting === 'rtl'
            ? (uk ? 'Справа наліво' : 'Rechts→links')
            : (uk ? 'Зліва направо' : 'Links→rechts')}
        </button>
      </div>

      <div className='sb-rijk-rij'>
        <label className='sb-rijk-kleur' title={uk ? 'Колір тексту' : 'Tekstkleur'}>
          <span>{uk ? 'Текст' : 'Tekst'}</span>
          <input
            type='color'
            aria-label={uk ? 'Колір тексту' : 'Tekstkleur'}
            value={/^#[0-9a-f]{6}$/i.test(tekstKleur) ? tekstKleur : '#0f172a'}
            onChange={(e) => setTekstKleur(e.target.value)}
          />
        </label>

        <label className='sb-rijk-kleur' title={uk ? 'Тло' : 'Achtergrond'}>
          <span>{uk ? 'Тло' : 'Achtergrond'}</span>
          <input
            type='color'
            aria-label={uk ? 'Тло тексту' : 'Achtergrondmarkering'}
            value={/^#[0-9a-f]{6}$/i.test(achtergrond) ? achtergrond : '#ffffff'}
            onChange={(e) => setAchtergrond(e.target.value)}
          />
        </label>

        <select
          className='sb-rijk-select'
          aria-label={uk ? 'Контур тексту' : 'Tekstomtrek'}
          value={tekstOmtrek}
          onChange={(e) => setTekstOmtrek(e.target.value)}
        >
          <option value=''>{uk ? 'Без контуру' : 'Geen omtrek'}</option>
          <option value='1px #0f172a'>{uk ? 'Контур 1пкс' : 'Omtrek 1px'}</option>
          <option value='1.5px #ffffff'>{uk ? 'Світлий контур' : 'Lichte omtrek'}</option>
        </select>

        <select
          className='sb-rijk-select'
          aria-label={uk ? 'Тінь тексту' : 'Tekstschaduw'}
          value={tekstSchaduw}
          onChange={(e) => setTekstSchaduw(e.target.value)}
        >
          <option value='geen'>{uk ? 'Без тіні' : 'Geen schaduw'}</option>
          <option value='zacht'>{uk ? 'М’яка тінь' : 'Zachte schaduw'}</option>
          <option value='sterk'>{uk ? 'Виразна тінь' : 'Sterke schaduw'}</option>
        </select>

        <button
          type='button'
          className={`sb-rijk-knop ${linkOpen ? 'is-actief' : ''}`}
          aria-label={uk ? 'Посилання' : 'Link'}
          onClick={() => setLinkOpen((v) => !v)}
        >
          <Link2 size={13} />
        </button>

        <div className='sb-rijk-acties'>
          <button
            type='button'
            className='sb-rijk-knop is-bevestig'
            aria-label={uk ? 'Застосувати' : 'Toepassen'}
            onClick={() => onCommit(bouwResultaat())}
          >
            <Check size={13} /> {uk ? 'Готово' : 'Klaar'}
          </button>
          <button
            type='button'
            className='sb-rijk-knop'
            aria-label={uk ? 'Скасувати' : 'Annuleren'}
            onClick={onAnnuleer}
          >
            <X size={13} />
          </button>
        </div>
      </div>

      {linkOpen && (
        <div className='sb-rijk-url-rij'>
          <input
            type='url'
            className='sb-rijk-url-invoer'
            placeholder={uk ? 'https://… або #розділ' : 'https://… of #sectie'}
            value={linkUrl}
            onChange={(e) => setLinkUrl(e.target.value)}
          />
          <button
            type='button'
            className='sb-rijk-knop'
            onClick={() => {
              if (linkUrl.trim()) pasLijstOfInlineToe('link', linkUrl.trim());
              setLinkOpen(false);
            }}
          >
            {uk ? 'Вставити' : 'Invoegen'}
          </button>
        </div>
      )}
    </div>
  );

  const portalBody = typeof document !== 'undefined'
    ? ((document.querySelector('.sb-studio-volledig') as HTMLElement | null) ?? document.body ?? null)
    : null;

  const editorStijl: CSSProperties = {
    fontFamily: lettertype,
    fontSize: `${groottePx}px`,
    fontWeight: gewicht,
    lineHeight: regelhoogte,
    letterSpacing: `${letterAfstandPx}px`,
    textTransform: tekstTransform,
    padding: `${paddingPx}px`,
    color: tekstKleur,
    background: achtergrond !== 'transparent' ? achtergrond : undefined,
    WebkitTextStroke: tekstOmtrek || undefined,
    textShadow: schaduwCss,
  };

  return (
    <div
      ref={rootRef}
      className='sb-rijk-editor-wortel'
      data-sb-inline-rijk={element.id}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {portalBody ? createPortal(balkNode, portalBody) : balkNode}

      {/* Зона редагування ProseMirror без внутрішньої панелі інструментів */}
      {!pmGemount && (
        <div
          className='sb-rijk-ssr-voorvertoning'
          contentEditable
          suppressContentEditableWarning
          dir={schriftRichting}
          style={editorStijl}
        >
          {stripHtmlNaarPlatteTekst(htmlWaarde)}
        </div>
      )}
      <div
        ref={mountRef}
        className='sb-rijk-inhoud'
        dir={schriftRichting}
        style={pmGemount ? editorStijl : { ...editorStijl, display: 'none' }}
      />
    </div>
  );
}
