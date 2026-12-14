// SITEBOUWER-009 — безрамковий інлайн-редактор багатого тексту (RTE) для полотна (SB-VNEXT-09).
// Строгий білий список HTML-тегів і атрибутів; абсолютне позиціювання панелі.
import { useEffect, useRef, useState } from 'react';
import {
  Bold, Check, Eraser, IndentDecrease, IndentIncrease, Italic, Link2, List, ListOrdered,
  Strikethrough, Underline, X,
} from 'lucide-react';
import { veiligeHref, type BouwerTaal, type ElementStijl, type SiteElement } from '../../shared/sitebouwer-model';

const TOEGESTANE_TAGS = new Set([
  'strong', 'em', 'b', 'i', 'u', 's', 'a', 'span', 'blockquote', 'ul', 'ol', 'li', 'br', 'p',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
]);

const GEVAARLIJKE_BLOK_TAGS = /<(script|style|iframe|object|embed|svg|math|noscript)\b[^>]*>[\s\S]*?<\/\1>/gi;
const ZELF_SLUITEND_GEVAAR = /<(script|style|iframe|object|embed|svg|meta|link|base)\b[^>]*\/?>/gi;

function saneerCssStijl(raw: string): string {
  const toegestaan = [
    'color', 'background-color', 'font-family', 'font-size', 'line-height', 'letter-spacing',
    'text-transform', 'text-shadow', '-webkit-text-stroke', 'font-weight', 'font-style', 'text-decoration',
  ];
  const delen = raw.split(';');
  const schoon: string[] = [];
  for (const deel of delen) {
    const idx = deel.indexOf(':');
    if (idx < 0) continue;
    const eig = deel.slice(0, idx).trim().toLowerCase();
    const val = deel.slice(idx + 1).trim();
    if (!toegestaan.includes(eig)) continue;
    if (/url\s*\(|expression\s*\(|javascript:|behavior:/i.test(val)) continue;
    if (!val || /[<>]/.test(val)) continue;
    schoon.push(`${eig}: ${val}`);
  }
  return schoon.join('; ');
}

function saneerAtributen(tag: string, rawAttrs: string): string {
  if (!rawAttrs.trim()) return '';
  const attrRe = /([a-zA-Z0-9:-]+)\s*(?:=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
  const uit: string[] = [];
  let targetBlank = false;
  let m: RegExpExecArray | null;
  while ((m = attrRe.exec(rawAttrs)) !== null) {
    const naam = m[1].toLowerCase();
    const waarde = m[2] ?? m[3] ?? m[4] ?? '';
    if (naam.startsWith('on')) continue;

    if (tag === 'a') {
      if (naam === 'href') {
        const veilig = veiligeHref(waarde);
        uit.push(`href="${veilig.replace(/"/g, '&quot;')}"`);
      } else if (naam === 'target' && (waarde === '_blank' || waarde === '_self')) {
        targetBlank = waarde === '_blank';
        uit.push(`target="${waarde}"`);
      } else if (naam === 'rel') {
        const schoonRel = waarde.replace(/[^a-zA-Z0-9\s-]/g, '').trim();
        if (schoonRel) uit.push(`rel="${schoonRel}"`);
      }
    } else if (tag === 'span') {
      if (naam === 'style') {
        const css = saneerCssStijl(waarde);
        if (css) uit.push(`style="${css.replace(/"/g, '&quot;')}"`);
      } else if (naam === 'class') {
        const cls = waarde.replace(/[^a-zA-Z0-9_\s-]/g, '').trim();
        if (cls) uit.push(`class="${cls}"`);
      } else if (naam === 'dir' && (waarde === 'ltr' || waarde === 'rtl')) {
        uit.push(`dir="${waarde}"`);
      }
    } else if (
      (tag === 'blockquote' || tag === 'p' || /^h[1-6]$/.test(tag))
      && naam === 'dir'
      && (waarde === 'ltr' || waarde === 'rtl')
    ) {
      uit.push(`dir="${waarde}"`);
    }
  }
  if (tag === 'a' && targetBlank && !uit.some((a) => a.startsWith('rel='))) {
    uit.push('rel="noopener noreferrer"');
  }
  return uit.length ? ` ${uit.join(' ')}` : '';
}

/** Суворий білий список для безпечного HTML-вмісту RTE (дозволяє blockquote, списки, посилання та прибирає XSS). */
export function saneerInlineHtml(rawHtml: string): string {
  const zonderGevaar = String(rawHtml || '')
    .replace(GEVAARLIJKE_BLOK_TAGS, '')
    .replace(ZELF_SLUITEND_GEVAAR, '');

  return zonderGevaar.replace(/<\/?([a-zA-Z0-9]+)\b([^>]*)>/g, (vol, rawTag: string, rawAttrs: string) => {
    const tag = rawTag.toLowerCase();
    if (!TOEGESTANE_TAGS.has(tag)) return '';
    if (vol.startsWith('</')) return `</${tag}>`;
    if (tag === 'br') return '<br />';
    const attrs = saneerAtributen(tag, rawAttrs || '');
    return `<${tag}${attrs}>`;
  });
}

function htmlNaarPlatteTekst(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h[1-6]|blockquote|li)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

export interface BouwerTekstBewerkerCommit {
  tekst: string;
  rijkeTekstHtml: string;
  tagNaam?: SiteElement['tagNaam'];
  niveau?: SiteElement['niveau'];
  stijlPatch?: Partial<ElementStijl>;
}

export interface BouwerTekstBewerkerProps {
  taal: BouwerTaal;
  element: SiteElement;
  onCommit: (payload: BouwerTekstBewerkerCommit) => void;
  onAnnuleren: () => void;
}

const FONT_OPTIES = [
  '"Segoe UI", system-ui, -apple-system, sans-serif',
  'Georgia, "Times New Roman", serif',
  '"Courier New", monospace',
  'Verdana, sans-serif',
];

export default function BouwerTekstBewerker({
  taal,
  element,
  onCommit,
  onAnnuleren,
}: BouwerTekstBewerkerProps) {
  const uk = taal === 'uk';
  const editorRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  const initTag: NonNullable<SiteElement['tagNaam']> = element.tagNaam
    ?? (element.soort === 'kop'
      ? (`h${Math.min(6, Math.max(1, element.niveau ?? 2))}` as NonNullable<SiteElement['tagNaam']>)
      : 'p');

  const [tagNaam, setTagNaam] = useState<NonNullable<SiteElement['tagNaam']>>(initTag);
  const [lettertype, setLettertype] = useState<string>(element.stijl.lettertype || FONT_OPTIES[0]);
  const [grootteWaarde, setGrootteWaarde] = useState<number>(element.stijl.groottePx ?? (element.soort === 'kop' ? 32 : 16));
  const [grootteEenheid, setGrootteEenheid] = useState<'px' | 'cqw'>('px');
  const [regelhoogte, setRegelhoogte] = useState<number>(element.stijl.regelhoogte ?? 1.4);
  const [letterSpatiering, setLetterSpatiering] = useState<number>(element.stijl.letterSpatieringPx ?? 0);
  const [tekstTransform, setTekstTransform] = useState<'none' | 'uppercase' | 'lowercase' | 'capitalize'>(
    element.stijl.tekstTransform ?? 'none',
  );
  const [richting, setRichting] = useState<'ltr' | 'rtl'>(element.stijl.richting ?? 'ltr');
  const [tekstKleur, setTekstKleur] = useState<string>(element.stijl.tekstKleur || '#0f172a');
  const [markeerKleur, setMarkeerKleur] = useState<string>('#fef08a');
  const [tekstRandPx, setTekstRandPx] = useState<number>(element.stijl.tekstRandPx ?? 0);
  const [tekstSchaduwAan, setTekstSchaduwAan] = useState<boolean>(Boolean(element.stijl.tekstSchaduw));
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');

  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    const startHtml = element.rijkeTekstHtml
      ? saneerInlineHtml(element.rijkeTekstHtml)
      : (element.tekst || '').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br />');
    el.innerHTML = startHtml || '';
    el.focus();
  }, [element.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const voerCmd = (cmd: string, val?: string) => {
    try {
      document.execCommand(cmd, false, val);
    } catch {
      /* безпечний фолбек у тестовому DOM */
    }
    editorRef.current?.focus();
  };

  const bouwCommitPayload = (): BouwerTekstBewerkerCommit => {
    const rawHtml = editorRef.current?.innerHTML ?? element.tekst ?? '';
    const rijkeTekstHtml = saneerInlineHtml(rawHtml);
    const platte = htmlNaarPlatteTekst(rijkeTekstHtml) || element.tekst || '';
    const niveauMatch = /^h([1-6])$/.exec(tagNaam);
    const groottePx = grootteEenheid === 'cqw'
      ? Math.max(11, Math.min(120, Math.round((grootteWaarde / 100) * 1280)))
      : Math.max(11, Math.min(120, Math.round(grootteWaarde)));

    return {
      tekst: platte,
      rijkeTekstHtml,
      tagNaam,
      ...(niveauMatch ? { niveau: Number(niveauMatch[1]) as 1 | 2 | 3 | 4 | 5 | 6 } : {}),
      stijlPatch: {
        lettertype,
        groottePx,
        regelhoogte,
        letterSpatieringPx: letterSpatiering,
        tekstTransform,
        richting,
        tekstKleur,
        tekstRandPx,
        tekstRandKleur: tekstRandPx > 0 ? '#0f172a' : undefined,
        tekstSchaduw: tekstSchaduwAan ? '0 2px 10px rgba(15, 23, 42, 0.25)' : undefined,
        lokaleTypoOverschrijving: true,
      },
    };
  };

  const pasLinkToe = () => {
    const veilig = veiligeHref(linkUrl);
    if (veilig && veilig !== '#') {
      voerCmd('createLink', veilig);
    }
    setLinkOpen(false);
    setLinkUrl('');
  };

  return (
    <div
      ref={rootRef}
      className='sb-rte-wrap'
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className='sb-rte-balk' role='toolbar' aria-label={uk ? 'Редактор тексту' : 'Tekstwerkbalk'}>
        <select
          className='sb-rte-select'
          aria-label={uk ? 'Тег' : 'Tag'}
          value={tagNaam}
          onChange={(e) => {
            const t = e.target.value as NonNullable<SiteElement['tagNaam']>;
            setTagNaam(t);
            if (t === 'blockquote') voerCmd('formatBlock', 'blockquote');
            else if (/^h[1-6]$/.test(t) || t === 'p') voerCmd('formatBlock', t);
          }}
        >
          <option value='h1'>H1</option>
          <option value='h2'>H2</option>
          <option value='h3'>H3</option>
          <option value='h4'>H4</option>
          <option value='h5'>H5</option>
          <option value='h6'>H6</option>
          <option value='p'>P</option>
          <option value='blockquote'>Quote</option>
          <option value='span'>Span</option>
        </select>

        <select
          className='sb-rte-select'
          aria-label={uk ? 'Шрифт' : 'Lettertype'}
          value={lettertype}
          onChange={(e) => setLettertype(e.target.value)}
        >
          {FONT_OPTIES.map((f) => (
            <option key={f} value={f}>{f.split(',')[0].replace(/"/g, '')}</option>
          ))}
        </select>

        <div className='sb-rte-maat'>
          <input
            type='number'
            min={grootteEenheid === 'cqw' ? 0.5 : 10}
            max={grootteEenheid === 'cqw' ? 12 : 120}
            step={grootteEenheid === 'cqw' ? 0.2 : 1}
            value={grootteWaarde}
            aria-label={uk ? 'Розмір' : 'Grootte'}
            onChange={(e) => setGrootteWaarde(Number(e.target.value) || 16)}
          />
          <button
            type='button'
            className='sb-rte-mini'
            title={uk ? 'Перемкнути px / cqw' : 'Wissel px / cqw'}
            onClick={() => {
              if (grootteEenheid === 'px') {
                setGrootteEenheid('cqw');
                setGrootteWaarde(Number(((grootteWaarde / 1280) * 100).toFixed(1)));
              } else {
                setGrootteEenheid('px');
                setGrootteWaarde(Math.round((grootteWaarde / 100) * 1280));
              }
            }}
          >
            {grootteEenheid}
          </button>
        </div>

        <label className='sb-rte-num' title={uk ? 'Міжрядковий інтервал' : 'Regelhoogte'}>
          <span>LH</span>
          <input type='number' min={0.8} max={3} step={0.05} value={regelhoogte} onChange={(e) => setRegelhoogte(Number(e.target.value) || 1.4)} />
        </label>

        <label className='sb-rte-num' title={uk ? 'Міжлітерний інтервал (px)' : 'Letterspatiëring (px)'}>
          <span>LS</span>
          <input type='number' min={-4} max={24} step={0.5} value={letterSpatiering} onChange={(e) => setLetterSpatiering(Number(e.target.value) || 0)} />
        </label>

        <div className='sb-rte-groep'>
          <button type='button' title={uk ? 'Жирний' : 'Vet'} onClick={() => voerCmd('bold')}><Bold size={13} /></button>
          <button type='button' title={uk ? 'Курсив' : 'Cursief'} onClick={() => voerCmd('italic')}><Italic size={13} /></button>
          <button type='button' title={uk ? 'Підкреслений' : 'Onderstrepen'} onClick={() => voerCmd('underline')}><Underline size={13} /></button>
          <button type='button' title={uk ? 'Закреслений' : 'Doorhalen'} onClick={() => voerCmd('strikeThrough')}><Strikethrough size={13} /></button>
        </div>

        <select
          className='sb-rte-select'
          aria-label={uk ? 'Регістр' : 'Hoofdletters'}
          value={tekstTransform}
          onChange={(e) => setTekstTransform(e.target.value as typeof tekstTransform)}
        >
          <option value='none'>Aa</option>
          <option value='uppercase'>AA</option>
          <option value='lowercase'>aa</option>
          <option value='capitalize'>Aa Bb</option>
        </select>

        <div className='sb-rte-groep'>
          <button type='button' title={uk ? 'Маркований список' : 'Opsomming'} onClick={() => voerCmd('insertUnorderedList')}><List size={13} /></button>
          <button type='button' title={uk ? 'Нумерований список' : 'Genummerde lijst'} onClick={() => voerCmd('insertOrderedList')}><ListOrdered size={13} /></button>
          <button type='button' title={uk ? 'Зменшити відступ' : 'Inspringen -'} onClick={() => voerCmd('outdent')}><IndentDecrease size={13} /></button>
          <button type='button' title={uk ? 'Збільшити відступ' : 'Inspringen +'} onClick={() => voerCmd('indent')}><IndentIncrease size={13} /></button>
        </div>

        <button
          type='button'
          className='sb-rte-mini'
          title={uk ? 'Напрямок тексту LTR/RTL' : 'Tekstrichting LTR/RTL'}
          onClick={() => setRichting((r) => (r === 'ltr' ? 'rtl' : 'ltr'))}
        >
          {richting.toUpperCase()}
        </button>

        <label className='sb-rte-kleur' title={uk ? 'Колір тексту' : 'Tekstkleur'}>
          <span>A</span>
          <input type='color' value={/^#[0-9a-f]{6}$/i.test(tekstKleur) ? tekstKleur : '#0f172a'} onChange={(e) => { setTekstKleur(e.target.value); voerCmd('foreColor', e.target.value); }} />
        </label>

        <label className='sb-rte-kleur' title={uk ? 'Виділення тла' : 'Markeerkleur'}>
          <span>H</span>
          <input type='color' value={markeerKleur} onChange={(e) => { setMarkeerKleur(e.target.value); voerCmd('hiliteColor', e.target.value); }} />
        </label>

        <button
          type='button'
          className={`sb-rte-mini ${tekstRandPx > 0 ? 'is-actief' : ''}`}
          title={uk ? 'Обведення тексту' : 'Tekstomt trek'}
          onClick={() => setTekstRandPx((v) => (v > 0 ? 0 : 1))}
        >
          Stroke
        </button>

        <button
          type='button'
          className={`sb-rte-mini ${tekstSchaduwAan ? 'is-actief' : ''}`}
          title={uk ? 'Тінь тексту' : 'Tekstschaduw'}
          onClick={() => setTekstSchaduwAan((v) => !v)}
        >
          Shadow
        </button>

        <button type='button' className='sb-rte-mini' title={uk ? 'Посилання' : 'Link'} onClick={() => setLinkOpen((v) => !v)}>
          <Link2 size={13} />
        </button>

        <button type='button' className='sb-rte-mini' title={uk ? 'Очистити форматування' : 'Opmaak wissen'} onClick={() => voerCmd('removeFormat')}>
          <Eraser size={13} />
        </button>

        <button type='button' className='sb-rte-ok' title={uk ? 'Зберегти' : 'Opslaan'} onClick={() => onCommit(bouwCommitPayload())}>
          <Check size={13} />
        </button>
        <button type='button' className='sb-rte-annul' title={uk ? 'Скасувати' : 'Annuleren'} onClick={onAnnuleren}>
          <X size={13} />
        </button>
      </div>

      {linkOpen && (
        <div className='sb-rte-link-pop'>
          <input
            type='url'
            placeholder='https://… або #anker'
            value={linkUrl}
            onChange={(e) => setLinkUrl(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') { e.preventDefault(); pasLinkToe(); }
              if (e.key === 'Escape') { e.preventDefault(); setLinkOpen(false); }
            }}
          />
          <button type='button' onClick={pasLinkToe}>{uk ? 'ОК' : 'OK'}</button>
        </div>
      )}

      <div
        ref={editorRef}
        contentEditable
        suppressContentEditableWarning
        dir={richting}
        className={`sb-inline-edit sb-rte-oppervlak is-tag-${tagNaam}`}
        style={{
          fontFamily: lettertype,
          fontSize: grootteEenheid === 'cqw' ? `${grootteWaarde}cqw` : `${grootteWaarde}px`,
          lineHeight: regelhoogte,
          letterSpacing: `${letterSpatiering}px`,
          textTransform: tekstTransform,
          color: tekstKleur,
          WebkitTextStroke: tekstRandPx > 0 ? `${tekstRandPx}px #0f172a` : undefined,
          textShadow: tekstSchaduwAan ? '0 2px 10px rgba(15, 23, 42, 0.25)' : undefined,
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            onAnnuleren();
          } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey || (!e.shiftKey && tagNaam !== 'blockquote'))) {
            e.preventDefault();
            onCommit(bouwCommitPayload());
          }
        }}
      />
    </div>
  );
}
