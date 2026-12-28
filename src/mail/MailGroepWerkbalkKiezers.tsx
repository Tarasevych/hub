// Компактні однорядкові вибірники підгруп і сортування/фільтрів для панелей гнучких груп (MAILGROEP-002).
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
} from 'react';
import { createPortal } from 'react-dom';
import {
  AppWindow,
  ArrowDownUp,
  Check,
  ChevronDown,
  FolderPlus,
  Inbox,
  Layers,
} from 'lucide-react';
import type { MailGroepEigenLogo } from '../../shared/mail-groepering';
import { GroepIcoonWeergave } from './mail-groep-icoon-catalogus';
import type { MailGroepOverzichtRij } from './MailGroepenBoom';
import { mailGroepenWerkruimteBeheer } from './mail-groepen-werkruimte-staat';
import { registreerActiefGroepPortaalMenu } from './MailGroepAntwoordMenuKnop';

type Taal = 'uk' | 'nl';

export type MailSubgroepKiezerItem = {
  groep: MailGroepOverzichtRij;
  aantal: number;
};

export type MailSubgroepKiezerBereik = {
  actief: 'map' | 'alle';
  mapLabel: string;
  mapAantal: number;
  alleAantal: number;
  opKies: (bereik: 'map' | 'alle') => void;
};

type SubgroepKiezerProps = {
  taal: Taal;
  compact?: boolean;
  actieveSubgroepId: string;
  totaalAantal: number;
  zonderSubAantal: number;
  subgroepen: readonly MailSubgroepKiezerItem[];
  eigenLogos?: readonly MailGroepEigenLogo[];
  bereikOpties?: MailSubgroepKiezerBereik;
  opKiesSubgroep: (subgroepId: string) => void;
  opOpenSubgroepInVenster?: (subgroepId: string) => void;
  opNieuweSubgroep: () => void;
  dataAttributen?: Record<string, string | undefined>;
};

export function MailGroepSubgroepKiezer({
  taal,
  compact = false,
  actieveSubgroepId,
  totaalAantal,
  zonderSubAantal,
  subgroepen,
  eigenLogos,
  bereikOpties,
  opKiesSubgroep,
  opOpenSubgroepInVenster,
  opNieuweSubgroep,
  dataAttributen,
}: SubgroepKiezerProps) {
  const nl = taal === 'nl';
  const t = (uk: string, n: string) => (nl ? n : uk);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ left: 12, top: 80, width: 296, maxHeight: 380 });

  const knopRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const sluit = () => setOpen(false);

  const berekenPositie = () => {
    const k = knopRef.current;
    if (!k) return;
    const kr = k.getBoundingClientRect();
    const vv = window.visualViewport;
    const vw = vv ? vv.width : window.innerWidth;
    const vh = vv ? vv.height : window.innerHeight;
    const width = Math.min(316, Math.max(246, vw - 16));
    const estH = menuRef.current?.offsetHeight || Math.min(390, (subgroepen.length + 4) * 38 + 56);
    const below = vh - (kr.bottom + 6) - 8;
    const above = kr.top - 6 - 8;
    const flip = estH > below && above > below;
    const maxHeight = Math.max(160, Math.min(440, flip ? above : below));
    const top = flip
      ? Math.max(8, kr.top - 6 - Math.min(estH, maxHeight))
      : Math.min(vh - Math.min(estH, maxHeight) - 8, kr.bottom + 6);
    const prefLeft = kr.left < vw * 0.55 ? kr.left : kr.right - width;
    const left = Math.min(Math.max(8, prefLeft), vw - width - 8);
    setPos({
      left: Math.round(left),
      top: Math.round(top),
      width: Math.round(width),
      maxHeight: Math.round(maxHeight),
    });
  };

  useEffect(() => {
    if (!open) return;
    mailGroepenWerkruimteBeheer.zetActiefMenu(null);
    return registreerActiefGroepPortaalMenu(sluit);
  }, [open]);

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
  }, [open, subgroepen.length, Boolean(bereikOpties)]);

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
    const items = [...(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"],[role="menuitemradio"]') || [])];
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

  const actieveSub = subgroepen.find((s) => s.groep.id === actieveSubgroepId) || null;
  const isZonder = actieveSubgroepId === '__zonder__';
  const actiefAantal = actieveSub ? actieveSub.aantal : isZonder ? zonderSubAantal : totaalAantal;
  const knopLabel = actieveSub
    ? actieveSub.groep.naam
    : isZonder
      ? t('Без підгрупи', 'Zonder subgroep')
      : compact
        ? (subgroepen.length > 0 ? String(subgroepen.length) : '+')
        : t('Усі підгрупи', 'Alle subgroepen');
  const knopTitel = actieveSub
    ? `${actieveSub.groep.naam} (${actieveSub.aantal})`
    : isZonder
      ? t(`Без підгрупи (${zonderSubAantal})`, `Zonder subgroep (${zonderSubAantal})`)
      : t('Підгрупи, вибір обсягу та створення нової підгрупи', 'Subgroepen kiezen of nieuwe subgroep maken');

  return (
    <>
      <button
        ref={knopRef}
        type="button"
        className={[
          'mail-groep-kiezer-knop',
          'is-subgroep',
          compact ? 'is-compact' : '',
          open ? 'is-open' : '',
          actieveSubgroepId ? 'is-gefilterd' : '',
        ].filter(Boolean).join(' ')}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={knopTitel}
        title={knopTitel}
        {...dataAttributen}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (open) {
            sluit();
          } else {
            berekenPositie();
            setOpen(true);
          }
        }}
      >
        {actieveSub ? (
          <GroepIcoonWeergave
            icoon={actieveSub.groep.icoon}
            kleur={actieveSub.groep.kleur}
            eigenLogos={eigenLogos}
            maat={13}
            taal={taal}
          />
        ) : isZonder ? (
          <Inbox size={13} aria-hidden="true" />
        ) : (
          <Layers size={13} aria-hidden="true" />
        )}
        <span className="mail-groep-kiezer-tekst">{knopLabel}</span>
        {(!compact || Boolean(actieveSub) || isZonder) && (
          <em className="mail-groep-kiezer-teller">{actiefAantal}</em>
        )}
        <ChevronDown size={11} className="mail-groep-kiezer-pijl" aria-hidden="true" />
      </button>

      {open && typeof document !== 'undefined' && createPortal(
        <div
          ref={menuRef}
          role="menu"
          aria-label={t('Вибір підгрупи', 'Subgroep kiezen')}
          data-mail-subgroep-menu="portaal"
          className="mail-antwoord-menu-portaal mail-groep-kiezer-portaal"
          style={{
            position: 'fixed',
            left: pos.left,
            top: pos.top,
            width: pos.width,
            maxHeight: pos.maxHeight,
            zIndex: 266000,
          }}
          onClick={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          onKeyDown={opMenuKeyDown}
        >
          <div className="mail-antwoord-menu-kop">
            <Layers size={12} aria-hidden="true" />
            <span>{t('Підгрупи та склад групи', 'Subgroepen van groep')}</span>
          </div>

          {bereikOpties && (
            <div className="mail-kiezer-bereik-balk" role="group" aria-label={t('Обсяг листів', 'Bereik')}>
              <button
                type="button"
                data-mail-subgroep-bereik="map"
                className={bereikOpties.actief === 'map' ? 'active' : ''}
                onClick={() => bereikOpties.opKies('map')}
              >
                {bereikOpties.mapLabel} ({bereikOpties.mapAantal})
              </button>
              <button
                type="button"
                data-mail-subgroep-bereik="alle"
                className={bereikOpties.actief === 'alle' ? 'active' : ''}
                onClick={() => bereikOpties.opKies('alle')}
              >
                {t('Уся група', 'Hele groep')} ({bereikOpties.alleAantal})
              </button>
            </div>
          )}

          <div className="mail-antwoord-menu-lijst">
            <button
              type="button"
              role="menuitemradio"
              aria-checked={actieveSubgroepId === ''}
              data-mail-subgroep-optie="__alle__"
              className={`mail-antwoord-menu-item${actieveSubgroepId === '' ? ' is-actief' : ''}`}
              onClick={() => {
                opKiesSubgroep('');
                sluit();
              }}
            >
              <span className="mail-antwoord-menu-item-icoon">
                <Layers size={14} aria-hidden="true" />
              </span>
              <span className="mail-antwoord-menu-item-tekst mail-kiezer-item-tekst">
                <strong>{t('Усі підгрупи', 'Alle subgroepen')}</strong>
              </span>
              <em className="mail-kiezer-teller">{totaalAantal}</em>
              {actieveSubgroepId === '' && <Check size={13} className="mail-kiezer-check" aria-hidden="true" />}
            </button>

            {subgroepen.map(({ groep: sg, aantal }) => {
              const actief = actieveSubgroepId === sg.id;
              return (
                <div key={sg.id} className="mail-kiezer-subgroep-rij">
                  <button
                    type="button"
                    role="menuitemradio"
                    aria-checked={actief}
                    data-mail-subgroep-optie={sg.id}
                    className={`mail-antwoord-menu-item${actief ? ' is-actief' : ''}`}
                    onClick={() => {
                      opKiesSubgroep(sg.id);
                      sluit();
                    }}
                  >
                    <span className="mail-antwoord-menu-item-icoon">
                      <GroepIcoonWeergave
                        icoon={sg.icoon}
                        kleur={sg.kleur}
                        eigenLogos={eigenLogos}
                        maat={14}
                        taal={taal}
                      />
                    </span>
                    <span className="mail-antwoord-menu-item-tekst mail-kiezer-item-tekst">
                      <strong>{sg.naam}</strong>
                    </span>
                    <em className="mail-kiezer-teller">{aantal}</em>
                    {actief && <Check size={13} className="mail-kiezer-check" aria-hidden="true" />}
                  </button>
                  {opOpenSubgroepInVenster && (
                    <button
                      type="button"
                      className="mail-kiezer-venster-knop"
                      data-mail-subgroep-venster={sg.id}
                      title={t(`Відкрити «${sg.naam}» у спливному вікні`, `‘${sg.naam}’ in venster openen`)}
                      aria-label={t(`Відкрити «${sg.naam}» у вікні`, `‘${sg.naam}’ in venster openen`)}
                      onClick={(e) => {
                        e.stopPropagation();
                        sluit();
                        opOpenSubgroepInVenster(sg.id);
                      }}
                    >
                      <AppWindow size={12} aria-hidden="true" />
                    </button>
                  )}
                </div>
              );
            })}

            {(subgroepen.length > 0 || isZonder) && (
              <button
                type="button"
                role="menuitemradio"
                aria-checked={isZonder}
                data-mail-subgroep-optie="__zonder__"
                className={`mail-antwoord-menu-item${isZonder ? ' is-actief' : ''}`}
                onClick={() => {
                  opKiesSubgroep('__zonder__');
                  sluit();
                }}
              >
                <span className="mail-antwoord-menu-item-icoon">
                  <Inbox size={14} aria-hidden="true" />
                </span>
                <span className="mail-antwoord-menu-item-tekst mail-kiezer-item-tekst">
                  <strong>{t('Без підгрупи', 'Zonder subgroep')}</strong>
                </span>
                <em className="mail-kiezer-teller">{zonderSubAantal}</em>
                {isZonder && <Check size={13} className="mail-kiezer-check" aria-hidden="true" />}
              </button>
            )}

            <div className="mail-antwoord-menu-scheider" role="separator" />
            <button
              type="button"
              role="menuitem"
              data-mail-subgroep-optie="__nieuw__"
              className="mail-antwoord-menu-item"
              onClick={() => {
                sluit();
                opNieuweSubgroep();
              }}
            >
              <span className="mail-antwoord-menu-item-icoon">
                <FolderPlus size={14} aria-hidden="true" />
              </span>
              <span className="mail-antwoord-menu-item-tekst mail-kiezer-item-tekst">
                <strong>{t('+ Нова підгрупа', '+ Nieuwe subgroep')}</strong>
              </span>
            </button>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}

export type MailSorteerKiezerModus = {
  id: string;
  label: string;
  kortLabel?: string;
  hideIf?: boolean;
};

export type MailSorteerKiezerExtra = {
  id: string;
  label: string;
  actief: boolean;
  opWissel: () => void;
};

type SorteerKiezerProps = {
  taal: Taal;
  compact?: boolean;
  modi: readonly MailSorteerKiezerModus[];
  actieveModus: string;
  opKiesModus: (id: string) => void;
  richting?: 'nieuwste' | 'oudste';
  opKiesRichting?: (r: 'nieuwste' | 'oudste') => void;
  extraToggles?: readonly MailSorteerKiezerExtra[];
  dataAttributen?: Record<string, string | undefined>;
};

export function MailGroepSorteerKiezer({
  taal,
  compact = false,
  modi,
  actieveModus,
  opKiesModus,
  richting,
  opKiesRichting,
  extraToggles,
  dataAttributen,
}: SorteerKiezerProps) {
  const nl = taal === 'nl';
  const t = (uk: string, n: string) => (nl ? n : uk);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ left: 12, top: 80, width: 276, maxHeight: 390 });

  const knopRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const sluit = () => setOpen(false);

  const zichtbare = modi.filter((m) => !m.hideIf);
  const huidig = zichtbare.find((m) => m.id === actieveModus) || zichtbare[0] || modi[0];
  const heeftActieveExtra = Boolean(extraToggles?.some((x) => x.actief));

  const berekenPositie = () => {
    const k = knopRef.current;
    if (!k) return;
    const kr = k.getBoundingClientRect();
    const vv = window.visualViewport;
    const vw = vv ? vv.width : window.innerWidth;
    const vh = vv ? vv.height : window.innerHeight;
    const width = Math.min(296, Math.max(236, vw - 16));
    const estH =
      menuRef.current?.offsetHeight ||
      Math.min(410, (zichtbare.length + 3 + (extraToggles?.length || 0)) * 36 + 56);
    const below = vh - (kr.bottom + 6) - 8;
    const above = kr.top - 6 - 8;
    const flip = estH > below && above > below;
    const maxHeight = Math.max(160, Math.min(440, flip ? above : below));
    const top = flip
      ? Math.max(8, kr.top - 6 - Math.min(estH, maxHeight))
      : Math.min(vh - Math.min(estH, maxHeight) - 8, kr.bottom + 6);
    const prefLeft = kr.left < vw * 0.55 ? kr.left : kr.right - width;
    const left = Math.min(Math.max(8, prefLeft), vw - width - 8);
    setPos({
      left: Math.round(left),
      top: Math.round(top),
      width: Math.round(width),
      maxHeight: Math.round(maxHeight),
    });
  };

  useEffect(() => {
    if (!open) return;
    mailGroepenWerkruimteBeheer.zetActiefMenu(null);
    return registreerActiefGroepPortaalMenu(sluit);
  }, [open]);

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
  }, [open, zichtbare.length, extraToggles?.length]);

  useEffect(() => {
    if (!open) return;
    const actiefEl = menuRef.current?.querySelector<HTMLElement>('[data-sorteer-actief="1"]');
    actiefEl?.scrollIntoView({ block: 'nearest' });
    berekenPositie();
  }, [open, actieveModus]);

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
    const items = [...(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitemradio"],[role="menuitemcheckbox"]') || [])];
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

  const opKnopKlik = (e: ReactMouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!open) {
      berekenPositie();
      setOpen(true);
      return;
    }
    if (zichtbare.length > 0) {
      const idx = zichtbare.findIndex((m) => m.id === actieveModus);
      const volgende = zichtbare[(idx + 1) % zichtbare.length];
      if (volgende) opKiesModus(volgende.id);
    }
  };

  const knopTitel = open
    ? t('Повторний клік перемикає наступний режим · клік повз закриває', 'Klik nogmaals voor volgende modus · klik buiten om te sluiten')
    : t('Сортування й фільтри (клік розкриває список)', 'Sorteren en filters (klik om te openen)');

  return (
    <>
      <button
        ref={knopRef}
        type="button"
        className={[
          'mail-groep-kiezer-knop',
          'is-sorteer-box',
          compact ? 'is-compact' : '',
          open ? 'is-open' : '',
          heeftActieveExtra ? 'is-gefilterd' : '',
        ].filter(Boolean).join(' ')}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={huidig?.label || t('Сортування та фільтри', 'Sorteren en filters')}
        title={knopTitel}
        {...dataAttributen}
        onClick={opKnopKlik}
      >
        <ArrowDownUp size={12} aria-hidden="true" />
        <span className="mail-groep-kiezer-tekst">
          {compact ? (huidig?.kortLabel || huidig?.label) : huidig?.label}
        </span>
        {richting && (
          <em className="mail-groep-kiezer-richting" aria-hidden="true">
            {richting === 'oudste' ? '↑' : '↓'}
          </em>
        )}
        {heeftActieveExtra && <span className="mail-groep-kiezer-stip" aria-hidden="true" />}
        <ChevronDown size={11} className="mail-groep-kiezer-pijl" aria-hidden="true" />
      </button>

      {open && typeof document !== 'undefined' && createPortal(
        <div
          ref={menuRef}
          role="menu"
          aria-label={t('Сортування та фільтри', 'Sorteren en filters')}
          data-mail-sorteer-menu="portaal"
          className="mail-antwoord-menu-portaal mail-groep-kiezer-portaal"
          style={{
            position: 'fixed',
            left: pos.left,
            top: pos.top,
            width: pos.width,
            maxHeight: pos.maxHeight,
            zIndex: 266000,
          }}
          onClick={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          onKeyDown={opMenuKeyDown}
        >
          <div className="mail-antwoord-menu-kop mail-antwoord-menu-titel">
            <ArrowDownUp size={12} aria-hidden="true" />
            <span>{t('Сортування · повторний клік перемикає', 'Sorteren · klik nogmaals om te wisselen')}</span>
          </div>

          <div className="mail-antwoord-menu-lijst">
            {zichtbare.map((m) => {
              const actief = m.id === actieveModus;
              return (
                <button
                  key={m.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={actief}
                  data-mail-sorteer-optie={m.id}
                  data-sorteer-actief={actief ? '1' : undefined}
                  className={`mail-antwoord-menu-item${actief ? ' is-actief' : ''}`}
                  onClick={() => {
                    opKiesModus(m.id);
                    sluit();
                  }}
                >
                  <span className="mail-antwoord-menu-item-tekst mail-kiezer-item-tekst">
                    <strong>{m.label}</strong>
                  </span>
                  {actief && <Check size={13} className="mail-kiezer-check" aria-hidden="true" />}
                </button>
              );
            })}

            {richting && opKiesRichting && (
              <>
                <div className="mail-antwoord-menu-scheider" role="separator" />
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={richting === 'nieuwste'}
                  data-mail-sorteer-richting="nieuwste"
                  className={`mail-antwoord-menu-item${richting === 'nieuwste' ? ' is-actief' : ''}`}
                  onClick={() => opKiesRichting('nieuwste')}
                >
                  <span className="mail-antwoord-menu-item-tekst mail-kiezer-item-tekst">
                    <strong>{t('Новіші спочатку ↓', 'Nieuwste eerst ↓')}</strong>
                  </span>
                  {richting === 'nieuwste' && <Check size={13} className="mail-kiezer-check" aria-hidden="true" />}
                </button>
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={richting === 'oudste'}
                  data-mail-sorteer-richting="oudste"
                  className={`mail-antwoord-menu-item${richting === 'oudste' ? ' is-actief' : ''}`}
                  onClick={() => opKiesRichting('oudste')}
                >
                  <span className="mail-antwoord-menu-item-tekst mail-kiezer-item-tekst">
                    <strong>{t('Старіші спочатку ↑', 'Oudste eerst ↑')}</strong>
                  </span>
                  {richting === 'oudste' && <Check size={13} className="mail-kiezer-check" aria-hidden="true" />}
                </button>
              </>
            )}

            {extraToggles && extraToggles.length > 0 && (
              <>
                <div className="mail-antwoord-menu-scheider" role="separator" />
                {extraToggles.map((tg) => (
                  <button
                    key={tg.id}
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={tg.actief}
                    data-mail-sorteer-extra={tg.id}
                    className={`mail-antwoord-menu-item${tg.actief ? ' is-actief' : ''}`}
                    onClick={() => tg.opWissel()}
                  >
                    <span className="mail-antwoord-menu-item-tekst mail-kiezer-item-tekst">
                      <strong>{tg.label}</strong>
                    </span>
                    {tg.actief && <Check size={13} className="mail-kiezer-check" aria-hidden="true" />}
                  </button>
                ))}
              </>
            )}
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
