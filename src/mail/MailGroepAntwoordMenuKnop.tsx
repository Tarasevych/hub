// Єдина компактна кнопка «конвертик» зі спливаючим меню дій відповіді, пересилання та додавання до відповіді (MAILGROEP-002).
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  ChevronDown,
  FolderOutput,
  Forward,
  Mail,
  MailPlus,
  PenLine,
  Plus,
  Reply,
  ReplyAll,
  Send,
} from 'lucide-react';
import type { GroepOntvangerDoel } from '../../shared/mail-aanbieder-grenzen';
import type { MailOndubbeldBericht } from '../../shared/mail-groepering';
import {
  bouwGroepInhoudHtml,
  type OpstelGroepBezorgModus,
  type OpstelGroepInhoudSjabloon,
} from './MailOpstelGroepEnBijlagen';
import {
  bouwGroepOntvangerKandidaten,
  mailGroepenWerkruimteBeheer,
} from './mail-groepen-werkruimte-staat';

export const MAAK_OPSTEL_VOORAF_EVENT = 'mail:open-compose-prefill';

export type MailOpstelVoorafDetail = {
  conceptId?: string;
  to?: string;
  cc?: string;
  bcc?: string;
  onderwerp?: string;
  html?: string;
  groepIds?: string[];
  modus?: OpstelGroepBezorgModus;
  onderwerpPils?: string[];
  bewaarDraadOnderwerp?: boolean;
  inhoudBlokDrop?: {
    titel: string;
    berichten: MailOndubbeldBericht[];
    kandidaten: GroepOntvangerDoel[];
    sjabloon: OpstelGroepInhoudSjabloon;
  } | null;
};

let wachtendeOpstelVooraf: MailOpstelVoorafDetail | null = null;

export function neemWachtendeOpstelVooraf(): MailOpstelVoorafDetail | null {
  const x = wachtendeOpstelVooraf;
  wachtendeOpstelVooraf = null;
  return x;
}

export function openOpstelMetVooraf(detail: MailOpstelVoorafDetail): void {
  wachtendeOpstelVooraf = detail;
  window.dispatchEvent(new CustomEvent('mail:open-compose'));
  window.dispatchEvent(new CustomEvent(MAAK_OPSTEL_VOORAF_EVENT, { detail }));
}

function escHtml(v: string): string {
  return String(v || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function fwdOnderwerp(raw: string): string {
  const s = String(raw || '').trim();
  if (!s) return 'Fwd:';
  return /^fwd:/i.test(s) ? s : `Fwd: ${s}`;
}

export function maakDoorstuurBerichtHtml(
  bericht: Pick<MailOndubbeldBericht, 'van' | 'aan' | 'onderwerp' | 'ontvangenOp' | 'uittreksel'>,
  taal: 'uk' | 'nl',
  volledigTekst?: string,
): string {
  const nl = taal === 'nl';
  const datum = bericht.ontvangenOp
    ? new Date(bericht.ontvangenOp).toLocaleString(nl ? 'nl-NL' : 'uk-UA')
    : '';
  const bodyRaw = (volledigTekst || bericht.uittreksel || '').trim();
  const bodyHtml = bodyRaw ? `<p>${escHtml(bodyRaw).replace(/\r?\n/g, '<br>')}</p>` : '';
  return (
    `<p><br></p>` +
    `<blockquote>` +
    `<p><strong>${nl ? '---------- Doorgestuurd bericht ----------' : '---------- Переслане повідомлення ----------'}</strong><br>` +
    `${nl ? 'Van' : 'Від'}: ${escHtml(bericht.van || '')}<br>` +
    (datum ? `${nl ? 'Datum' : 'Дата'}: ${escHtml(datum)}<br>` : '') +
    `${nl ? 'Onderwerp' : 'Тема'}: ${escHtml(bericht.onderwerp || '')}<br>` +
    (bericht.aan ? `${nl ? 'Aan' : 'Кому'}: ${escHtml(bericht.aan)}</p>` : '</p>') +
    bodyHtml +
    `</blockquote>`
  );
}

export function openOpstelVoorGroep(opts: {
  groepId: string;
  groepNaam: string;
  onderwerpen?: readonly string[];
  bericht?: Pick<MailOndubbeldBericht, 'van' | 'aan' | 'onderwerp' | 'ontvangenOp' | 'uittreksel'> | null;
  volledigTekst?: string;
  taal: 'uk' | 'nl';
}): void {
  if (opts.bericht) {
    openOpstelMetVooraf({
      groepIds: [opts.groepId],
      modus: 'verborgen_bcc',
      onderwerp: fwdOnderwerp(opts.bericht.onderwerp || opts.groepNaam),
      html: maakDoorstuurBerichtHtml(opts.bericht, opts.taal, opts.volledigTekst),
    });
    return;
  }
  const onderwerpen = (opts.onderwerpen || []).filter(Boolean);
  openOpstelMetVooraf({
    groepIds: [opts.groepId],
    modus: 'verborgen_bcc',
    onderwerp: onderwerpen[0] || '',
    onderwerpPils: onderwerpen.slice(0, 8),
    html: '',
  });
}

export function openOpstelDoorsturenBericht(opts: {
  bericht: Pick<MailOndubbeldBericht, 'van' | 'aan' | 'onderwerp' | 'ontvangenOp' | 'uittreksel'>;
  volledigTekst?: string;
  doelGroepId?: string;
  taal: 'uk' | 'nl';
}): void {
  openOpstelMetVooraf({
    groepIds: opts.doelGroepId ? [opts.doelGroepId] : [],
    modus: 'verborgen_bcc',
    onderwerp: fwdOnderwerp(opts.bericht.onderwerp || ''),
    html: maakDoorstuurBerichtHtml(opts.bericht, opts.taal, opts.volledigTekst),
  });
}

export function openOpstelDoorsturenSectie(opts: {
  titel: string;
  berichten: readonly MailOndubbeldBericht[];
  eigenAdressen?: ReadonlySet<string>;
  doelGroepId?: string;
  taal: 'uk' | 'nl';
}): void {
  const kandidaten = bouwGroepOntvangerKandidaten(opts.berichten, opts.eigenAdressen || new Set());
  const html = bouwGroepInhoudHtml({
    taal: opts.taal,
    titel: opts.titel,
    berichten: opts.berichten,
    kandidaten,
    sjabloon: 'overzicht',
  });
  openOpstelMetVooraf({
    groepIds: opts.doelGroepId ? [opts.doelGroepId] : [],
    modus: 'verborgen_bcc',
    onderwerp: fwdOnderwerp(opts.titel),
    html,
    inhoudBlokDrop: {
      titel: opts.titel,
      berichten: [...opts.berichten],
      kandidaten,
      sjabloon: 'overzicht',
    },
  });
}

export type MailAntwoordOptieIcoon =
  | 'antwoord-bericht'
  | 'antwoord-subgroep'
  | 'antwoord-groep'
  | 'componist'
  | 'doorsturen-groep'
  | 'doorsturen-bericht'
  | 'doorsturen-sectie'
  | 'mandje';

export type MailAntwoordMenuOptie = {
  id: string;
  label: string;
  sublabel?: string;
  icoon: MailAntwoordOptieIcoon;
  actief?: boolean;
  scheiderErvoor?: boolean;
  opKlik: () => void;
};

type Props = {
  taal: 'uk' | 'nl';
  weergave?: 'icoon' | 'pil';
  icoonMaat?: number;
  knopTekst?: string;
  knopTitel?: string;
  menuTitel?: string;
  className?: string;
  actiefInMandje?: boolean;
  dataAttributen?: Record<string, string | undefined>;
  opties: readonly MailAntwoordMenuOptie[];
};

let sluitActiefMenuSingleton: (() => void) | null = null;

export function sluitActiefGroepPortaalMenu(): void {
  if (sluitActiefMenuSingleton) {
    const fn = sluitActiefMenuSingleton;
    sluitActiefMenuSingleton = null;
    fn();
  }
}

export function registreerActiefGroepPortaalMenu(sluitFn: () => void): () => void {
  if (sluitActiefMenuSingleton && sluitActiefMenuSingleton !== sluitFn) {
    sluitActiefMenuSingleton();
  }
  sluitActiefMenuSingleton = sluitFn;
  return () => {
    if (sluitActiefMenuSingleton === sluitFn) {
      sluitActiefMenuSingleton = null;
    }
  };
}

function renderOptieIcoon(soort: MailAntwoordOptieIcoon, actief?: boolean) {
  if (soort === 'mandje') {
    return actief ? <Check size={14} aria-hidden="true" /> : <Plus size={14} aria-hidden="true" />;
  }
  if (soort === 'antwoord-bericht') return <Reply size={14} aria-hidden="true" />;
  if (soort === 'antwoord-subgroep') return <ReplyAll size={14} aria-hidden="true" />;
  if (soort === 'antwoord-groep') return <Send size={14} aria-hidden="true" />;
  if (soort === 'componist') return <PenLine size={14} aria-hidden="true" />;
  if (soort === 'doorsturen-groep') return <MailPlus size={14} aria-hidden="true" />;
  if (soort === 'doorsturen-bericht') return <Forward size={14} aria-hidden="true" />;
  return <FolderOutput size={14} aria-hidden="true" />;
}

export default function MailGroepAntwoordMenuKnop({
  taal,
  weergave = 'icoon',
  icoonMaat = 13,
  knopTekst,
  knopTitel,
  menuTitel,
  className = '',
  actiefInMandje = false,
  dataAttributen,
  opties,
}: Props) {
  const nl = taal === 'nl';
  const t = (uk: string, n: string) => (nl ? n : uk);
  const [open, setOpen] = useState(false);
  const [gepind, setGepind] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number; width: number; maxHeight: number }>({
    left: 12,
    top: 80,
    width: 288,
    maxHeight: 380,
  });

  const knopRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const hoverOpenTimerRef = useRef<number | null>(null);
  const hoverCloseTimerRef = useRef<number | null>(null);

  const annuleerTimers = () => {
    if (hoverOpenTimerRef.current !== null) {
      window.clearTimeout(hoverOpenTimerRef.current);
      hoverOpenTimerRef.current = null;
    }
    if (hoverCloseTimerRef.current !== null) {
      window.clearTimeout(hoverCloseTimerRef.current);
      hoverCloseTimerRef.current = null;
    }
  };

  const sluit = () => {
    annuleerTimers();
    setOpen(false);
    setGepind(false);
  };

  useEffect(() => () => annuleerTimers(), []);

  useEffect(() => {
    if (!open) return;
    mailGroepenWerkruimteBeheer.zetActiefMenu(null);
    return registreerActiefGroepPortaalMenu(sluit);
  }, [open]);

  const berekenPositie = () => {
    const k = knopRef.current;
    if (!k) return;
    const kr = k.getBoundingClientRect();
    const vv = window.visualViewport;
    const vw = vv ? vv.width : window.innerWidth;
    const vh = vv ? vv.height : window.innerHeight;
    const width = Math.min(312, Math.max(248, vw - 16));
    const estH = menuRef.current?.offsetHeight || Math.min(390, opties.length * 44 + 44);
    const below = vh - (kr.bottom + 6) - 8;
    const above = kr.top - 6 - 8;
    const flip = estH > below && above > below;
    const maxHeight = Math.max(160, Math.min(440, flip ? above : below));
    const top = flip
      ? Math.max(8, kr.top - 6 - Math.min(estH, maxHeight))
      : Math.min(vh - Math.min(estH, maxHeight) - 8, kr.bottom + 6);
    const prefLeft = kr.left < vw * 0.45 ? kr.left : kr.right - width;
    const left = Math.min(Math.max(8, prefLeft), vw - width - 8);
    setPos({
      left: Math.round(left),
      top: Math.round(top),
      width: Math.round(width),
      maxHeight: Math.round(maxHeight),
    });
  };

  useLayoutEffect(() => {
    if (!open) return;
    berekenPositie();
    const raf = window.requestAnimationFrame(berekenPositie);
    const onResize = () => berekenPositie();
    window.addEventListener('resize', onResize);
    window.addEventListener('scroll', onResize, true);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', onResize, true);
    };
  }, [open, opties.length]);

  useEffect(() => {
    if (!open) return;
    const opPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (knopRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      sluit();
    };
    const opKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        sluit();
        knopRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', opPointerDown, true);
    document.addEventListener('keydown', opKey, true);
    return () => {
      document.removeEventListener('pointerdown', opPointerDown, true);
      document.removeEventListener('keydown', opKey, true);
    };
  }, [open]);

  const opMenuKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const items = [...(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') || [])];
    if (!items.length) return;
    const idx = items.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const next = e.key === 'ArrowDown' ? (idx + 1) % items.length : (idx <= 0 ? items.length - 1 : idx - 1);
      items[next]?.focus();
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      items[e.key === 'Home' ? 0 : items.length - 1]?.focus();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      sluit();
      knopRef.current?.focus();
    }
  };

  const label = knopTitel || knopTekst || t('Відповісти або переслати', 'Beantwoorden of doorsturen');

  return (
    <>
      <button
        ref={knopRef}
        type="button"
        className={[
          'mail-antwoord-menu-trigger',
          weergave === 'pil' ? 'is-pil' : 'is-icoon',
          actiefInMandje ? 'is-in-mandje' : '',
          open ? 'is-open' : '',
          className,
        ].filter(Boolean).join(' ')}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={label}
        title={dataAttributen?.['data-tooltip'] ? undefined : label}
        {...dataAttributen}
        onPointerEnter={(e) => {
          if (e.pointerType !== 'mouse') return;
          annuleerTimers();
          if (open) return;
          hoverOpenTimerRef.current = window.setTimeout(() => {
            if (sluitActiefMenuSingleton && sluitActiefMenuSingleton !== sluit) {
              sluitActiefMenuSingleton();
            }
            berekenPositie();
            setOpen(true);
          }, 200);
        }}
        onPointerLeave={(e) => {
          if (e.pointerType !== 'mouse') return;
          annuleerTimers();
          if (!open || gepind) return;
          hoverCloseTimerRef.current = window.setTimeout(() => {
            setOpen(false);
          }, 220);
        }}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          annuleerTimers();
          if (open && gepind) {
            sluit();
          } else {
            if (sluitActiefMenuSingleton && sluitActiefMenuSingleton !== sluit) {
              sluitActiefMenuSingleton();
            }
            berekenPositie();
            setGepind(true);
            setOpen(true);
          }
        }}
      >
        <span className="mail-antwoord-menu-icoon-houder">
          <Mail size={icoonMaat} aria-hidden="true" />
          {actiefInMandje && <span className="mail-antwoord-menu-mandje-stip" aria-hidden="true" />}
        </span>
        {weergave === 'pil' && knopTekst && <span>{knopTekst}</span>}
        {weergave === 'pil' && <ChevronDown size={11} aria-hidden="true" />}
      </button>

      {open && typeof document !== 'undefined' && createPortal(
        <div
          ref={menuRef}
          role="menu"
          aria-label={menuTitel || label}
          data-mail-antwoord-menu="portaal"
          className="mail-antwoord-menu-portaal"
          style={{
            position: 'fixed',
            left: pos.left,
            top: pos.top,
            width: pos.width,
            maxHeight: pos.maxHeight,
            zIndex: 266000,
          }}
          onPointerEnter={() => {
            if (hoverCloseTimerRef.current !== null) {
              window.clearTimeout(hoverCloseTimerRef.current);
              hoverCloseTimerRef.current = null;
            }
          }}
          onPointerLeave={(e) => {
            if (e.pointerType !== 'mouse' || gepind) return;
            annuleerTimers();
            hoverCloseTimerRef.current = window.setTimeout(() => {
              setOpen(false);
            }, 220);
          }}
          onClick={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          onKeyDown={opMenuKeyDown}
        >
          {menuTitel && (
            <div className="mail-antwoord-menu-kop">
              <Mail size={12} aria-hidden="true" />
              <span>{menuTitel}</span>
            </div>
          )}
          <div className="mail-antwoord-menu-lijst">
            {opties.map((opt) => (
              <div key={opt.id}>
                {opt.scheiderErvoor && <div className="mail-antwoord-menu-scheider" role="separator" />}
                <button
                  type="button"
                  role="menuitem"
                  data-mail-antwoord-optie={opt.id}
                  aria-checked={opt.actief}
                  className={`mail-antwoord-menu-item${opt.actief ? ' is-actief' : ''}`}
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    sluit();
                    opt.opKlik();
                  }}
                >
                  <span className="mail-antwoord-menu-item-icoon">
                    {renderOptieIcoon(opt.icoon, opt.actief)}
                  </span>
                  <span className="mail-antwoord-menu-item-tekst">
                    <strong>{opt.label}</strong>
                    {opt.sublabel && <small>{opt.sublabel}</small>}
                  </span>
                </button>
              </div>
            ))}
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
