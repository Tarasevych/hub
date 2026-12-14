// SITEBOUWER-008 (`SB-VNEXT-11`) — безфреймовий швидкий інлайн-редактор форматованого тексту на подвійному кліку:
// чистий `contentEditable` + `DOMPurify` (без важких сторонніх фреймів) із компактною плаваючою панеллю
// (токен теми H1–H6 / P1–P3, шрифт, px/cqw, міжрядковий і міжлітерний інтервали, B/I/U/S, регістр,
// списки, відступи, LTR/RTL, колір тексту, підсвітка тла, контур, тінь, посилання, семантичний HTML-тег).
import { useEffect, useMemo, useRef, useState } from 'react';
import DOMPurify from 'dompurify';
import {
  Bold,
  Check,
  IndentDecrease,
  IndentIncrease,
  Italic,
  Link2,
  List,
  ListOrdered,
  Strikethrough,
  Underline,
  X,
} from 'lucide-react';
import { sanitiseerRijkTekst } from '../../shared/sitebouwer-cms';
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

export const LETTERTYPE_OPTIES: ReadonlyArray<{ label: string; waarde: string }> = [
  { label: 'System Sans', waarde: '"Segoe UI", system-ui, -apple-system, sans-serif' },
  { label: 'Editorial Serif', waarde: 'Georgia, "Times New Roman", serif' },
  { label: 'Humanist Sans', waarde: '"Trebuchet MS", "Segoe UI", sans-serif' },
  { label: 'Monospace', waarde: '"Cascadia Code", Consolas, monospace' },
];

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

/** Суворе двоетапне очищення HTML інлайн-редактора (`sanitiseerRijkTekst` + `DOMPurify`). */
export function sanitiseerInlineRijkHtml(rawHtml: string): string {
  const voorSchoon = sanitiseerRijkTekst(rawHtml);
  let resultaat = voorSchoon;

  if (typeof window !== 'undefined' && typeof DOMPurify?.sanitize === 'function' && DOMPurify.isSupported) {
    resultaat = DOMPurify.sanitize(voorSchoon, {
      ALLOWED_TAGS: TOEGESTANE_TAGS_LIJST,
      ALLOWED_ATTR: TOEGESTANE_ATTRS_LIJST,
      ALLOW_DATA_ATTR: false,
      ALLOWED_URI_REGEXP: /^(?:https?:|mailto:|tel:|#|\/)/i,
    }) as string;
  } else {
    // Безпечне очищення тегів поза білим списком у середовищі без DOM (SSR / тести)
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
  if (el.soort === 'kop') {
    const n = Math.min(6, Math.max(1, el.niveau ?? 2));
    return `h${n}` as SemantischeTekstTag;
  }
  if (el.soort === 'knop' || el.soort === 'vorm') return 'span';
  return 'p';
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

  const [htmlWaarde, setHtmlWaarde] = useState<string>(() => {
    if (beginHtml) return sanitiseerInlineRijkHtml(beginHtml);
    return element.tekst || '';
  });

  const editorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = editorRef.current;
    if (!node) return;
    if (node.innerHTML !== htmlWaarde) {
      node.innerHTML = htmlWaarde;
    }
    node.focus();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const pasLijstOfInlineToe = (actie: 'bold' | 'italic' | 'underline' | 'strike' | 'ul' | 'ol' | 'link', extra?: string) => {
    const node = editorRef.current;
    if (!node) return;
    node.focus();

    if (typeof document !== 'undefined' && typeof document.execCommand === 'function') {
      if (actie === 'bold') document.execCommand('bold');
      else if (actie === 'italic') document.execCommand('italic');
      else if (actie === 'underline') document.execCommand('underline');
      else if (actie === 'strike') document.execCommand('strikeThrough');
      else if (actie === 'ul') document.execCommand('insertUnorderedList');
      else if (actie === 'ol') document.execCommand('insertOrderedList');
      else if (actie === 'link' && extra) {
        const veilig = veiligeHref(extra);
        document.execCommand('createLink', false, veilig);
      }
      setHtmlWaarde(sanitiseerInlineRijkHtml(node.innerHTML));
      return;
    }

    if (actie === 'ul') {
      const nieuw = `<ul><li>${sanitiseerInlineRijkHtml(node.innerHTML || element.tekst || '')}</li></ul>`;
      node.innerHTML = nieuw;
      setHtmlWaarde(nieuw);
    } else if (actie === 'ol') {
      const nieuw = `<ol><li>${sanitiseerInlineRijkHtml(node.innerHTML || element.tekst || '')}</li></ol>`;
      node.innerHTML = nieuw;
      setHtmlWaarde(nieuw);
    }
  };

  const kiesTypoToken = (id: TypografieTokenId) => {
    setTokenId(id);
    const res = bouwTypografieTokenPatch(id, thema, systeem);
    setSemantischeTag(res.semantischeTag);
    if (res.stijlPatch.lettertype) setLettertype(res.stijlPatch.lettertype);
    if (res.stijlPatch.groottePx) setGroottePx(res.stijlPatch.groottePx);
    if (res.stijlPatch.gewicht) setGewicht(res.stijlPatch.gewicht);
    if (res.stijlPatch.regelhoogte) setRegelhoogte(res.stijlPatch.regelhoogte);
    if (res.stijlPatch.letterAfstandPx !== undefined) setLetterAfstandPx(res.stijlPatch.letterAfstandPx);
    if (res.stijlPatch.tekstTransform) setTekstTransform(res.stijlPatch.tekstTransform);
  };

  const bevestig = () => {
    const ruw = editorRef.current ? editorRef.current.innerHTML : htmlWaarde;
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

    onCommit({
      tekst: platteTekst,
      html: schoonHtml,
      niveau,
      semantischeTag,
      stijlPatch,
      actie,
    });
  };

  const schaduwCss = tekstSchaduw === 'zacht'
    ? '0 2px 6px rgba(15,23,42,.24)'
    : tekstSchaduw === 'sterk'
      ? '0 4px 14px rgba(15,23,42,.42)'
      : undefined;

  const weergaveMaat = maatEenheid === 'cqw' ? pxNaarCqwTekst(groottePx) : groottePx;

  return (
    <div
      className='sb-rijk-editor-wortel'
      data-sb-inline-rijk={element.id}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {/* Компактна плаваюча панель форматування */}
      <div className='sb-rijk-balk' role='toolbar' aria-label={uk ? 'Панель форматування тексту' : 'Tekstopmaakbalk'}>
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
              <option key={opt.label} value={opt.waarde}>{opt.label}</option>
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
              aria-label={uk ? 'Перемкнути px або cqw' : 'Wissel px of cqw'}
              onClick={() => setMaatEenheid((m) => (m === 'px' ? 'cqw' : 'px'))}
            >
              {maatEenheid}
            </button>
          </label>

          <label className='sb-rijk-mini-veld' title={uk ? 'Міжрядковий інтервал' : 'Regelhoogte'}>
            <span>LH</span>
            <input
              type='number'
              className='sb-rijk-num'
              aria-label={uk ? 'Міжрядковий інтервал' : 'Regelhoogte'}
              step={0.05}
              min={0.9}
              max={2.6}
              value={regelhoogte}
              onChange={(e) => setRegelhoogte(Math.max(0.9, Math.min(2.6, Number(e.target.value) || 1.4)))}
            />
          </label>

          <label className='sb-rijk-mini-veld' title={uk ? 'Міжлітерний інтервал (px)' : 'Letterafstand (px)'}>
            <span>LS</span>
            <input
              type='number'
              className='sb-rijk-num'
              aria-label={uk ? 'Міжлітерний інтервал' : 'Letterafstand'}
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
              className={`sb-rijk-knop ${gewicht >= 700 ? 'is-actief' : ''}`}
              aria-label={uk ? 'Жирний' : 'Vet'}
              onClick={() => { setGewicht((g) => (g >= 700 ? 400 : 700)); pasLijstOfInlineToe('bold'); }}
            >
              <Bold size={13} />
            </button>
            <button
              type='button'
              className={`sb-rijk-knop ${cursief ? 'is-actief' : ''}`}
              aria-label={uk ? 'Курсив' : 'Cursief'}
              onClick={() => { setCursief((v) => !v); pasLijstOfInlineToe('italic'); }}
            >
              <Italic size={13} />
            </button>
            <button
              type='button'
              className={`sb-rijk-knop ${onderstreept ? 'is-actief' : ''}`}
              aria-label={uk ? 'Підкреслений' : 'Onderstreept'}
              onClick={() => { setOnderstreept((v) => !v); pasLijstOfInlineToe('underline'); }}
            >
              <Underline size={13} />
            </button>
            <button
              type='button'
              className={`sb-rijk-knop ${doorgehaald ? 'is-actief' : ''}`}
              aria-label={uk ? 'Закреслений' : 'Doorgehaald'}
              onClick={() => { setDoorgehaald((v) => !v); pasLijstOfInlineToe('strike'); }}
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
            <option value='capitalize'>{uk ? 'Капітелізація' : 'Beginhoofdletter'}</option>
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
              onClick={() => setPaddingPx((p) => Math.max(0, p - 4))}
            >
              <IndentDecrease size={13} />
            </button>
            <button
              type='button'
              className='sb-rijk-knop'
              aria-label={uk ? 'Збільшити відступ' : 'Inspringen vergroten'}
              onClick={() => setPaddingPx((p) => Math.min(64, p + 4))}
            >
              <IndentIncrease size={13} />
            </button>
          </div>

          <button
            type='button'
            className={`sb-rijk-knop ${schriftRichting === 'rtl' ? 'is-actief' : ''}`}
            aria-label={uk ? 'Напрямок письма LTR або RTL' : 'Schrijfrichting LTR of RTL'}
            onClick={() => setSchriftRichting((r) => (r === 'ltr' ? 'rtl' : 'ltr'))}
          >
            {schriftRichting.toUpperCase()}
          </button>
        </div>

        <div className='sb-rijk-rij'>
          <label className='sb-rijk-kleur' title={uk ? 'Колір тексту' : 'Tekstkleur'}>
            <span>A</span>
            <input
              type='color'
              aria-label={uk ? 'Колір тексту' : 'Tekstkleur'}
              value={/^#[0-9a-f]{6}$/i.test(tekstKleur) ? tekstKleur : '#0f172a'}
              onChange={(e) => setTekstKleur(e.target.value)}
            />
          </label>

          <label className='sb-rijk-kleur' title={uk ? 'Підсвітка тла' : 'Achtergrondmarkering'}>
            <span>BG</span>
            <input
              type='color'
              aria-label={uk ? 'Підсвітка тла' : 'Achtergrondmarkering'}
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
            <option value='1px #0f172a'>{uk ? 'Контур 1px' : 'Omtrek 1px'}</option>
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
            <button type='button' className='sb-rijk-knop is-bevestig' aria-label={uk ? 'Застосувати' : 'Toepassen'} onClick={bevestig}>
              <Check size={13} /> {uk ? 'Готово' : 'Klaar'}
            </button>
            <button type='button' className='sb-rijk-knop' aria-label={uk ? 'Скасувати' : 'Annuleren'} onClick={onAnnuleer}>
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

      {/* Безфреймова зона прямого редагування */}
      <div
        ref={editorRef}
        className='sb-rijk-inhoud'
        contentEditable
        suppressContentEditableWarning
        dir={schriftRichting}
        style={{
          fontFamily: lettertype,
          fontSize: `${groottePx}px`,
          fontWeight: gewicht,
          fontStyle: cursief ? 'italic' : undefined,
          textDecoration: [onderstreept ? 'underline' : '', doorgehaald ? 'line-through' : ''].filter(Boolean).join(' ') || undefined,
          lineHeight: regelhoogte,
          letterSpacing: `${letterAfstandPx}px`,
          textTransform: tekstTransform,
          padding: `${paddingPx}px`,
          color: tekstKleur,
          background: achtergrond !== 'transparent' ? achtergrond : undefined,
          WebkitTextStroke: tekstOmtrek || undefined,
          textShadow: schaduwCss,
        }}
        onInput={(e) => setHtmlWaarde((e.currentTarget as HTMLDivElement).innerHTML)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey || (!e.shiftKey && element.soort !== 'tekst'))) {
            e.preventDefault();
            bevestig();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            onAnnuleer();
          }
        }}
      />
    </div>
  );
}
