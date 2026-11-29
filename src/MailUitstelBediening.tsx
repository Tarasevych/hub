import { CalendarDays, ChevronLeft, ChevronRight, Clock3, Undo2, X } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type SyntheticEvent } from 'react';
import { createPortal } from 'react-dom';
import './mail-uitstel-bediening.css';

type AnchorRect = { left: number; right: number; top: number; bottom: number };
type Props = {
  lang: 'uk' | 'nl';
  busy: boolean;
  onSelect: (until: number) => void;
  onCancel?: () => void;
  currentUntil?: number;
  openSignal?: number;
  anchorRect?: AnchorRect | null;
};

const pad = (value: number) => String(value).padStart(2, '0');
const localDate = (value: Date) => `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
const atSeven = (base: Date, days: number) => {
  const value = new Date(base);
  value.setDate(value.getDate() + days);
  value.setHours(7, 0, 0, 0);
  return value;
};
const nextSaturday = (base: Date) => {
  const value = new Date(base);
  const delta = (6 - value.getDay() + 7) % 7 || 7;
  value.setDate(value.getDate() + delta);
  value.setHours(7, 0, 0, 0);
  return value;
};
const QUICK_TIMES = ['07:00', '09:00', '13:00', '18:00', '20:00'] as const;

export default function MailSnoozeControl({
  lang,
  busy,
  onSelect,
  onCancel,
  currentUntil = 0,
  openSignal = 0,
  anchorRect = null,
}: Props) {
  const t = (uk: string, nl: string) => (lang === 'uk' ? uk : nl);
  const locale = lang === 'uk' ? 'uk-UA' : 'nl-BE';
  const now = new Date();
  const todayIso = localDate(now);
  const tomorrow = atSeven(now, 1);
  const threeDays = atSeven(now, 3);
  const nextWeek = atSeven(now, 7);
  const weekend = nextSaturday(now);
  const initial = currentUntil > Date.now() ? new Date(currentUntil) : tomorrow;

  const [open, setOpen] = useState(false);
  const [custom, setCustom] = useState(false);
  const [customDate, setCustomDate] = useState(localDate(initial));
  const [customTime, setCustomTime] = useState(`${pad(initial.getHours())}:${pad(initial.getMinutes())}`);
  const [viewMonth, setViewMonth] = useState(() => ({ year: initial.getFullYear(), month: initial.getMonth() }));
  const [error, setError] = useState('');
  const [placed, setPlaced] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0 });

  const rootRef = useRef<HTMLSpanElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const nativePickerGuardUntilRef = useRef(0);

  const stopBubble = (event: SyntheticEvent) => {
    event.stopPropagation();
  };

  const format = (value: Date) =>
    value.toLocaleString(locale, { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

  const choose = (value: number) => {
    if (value <= Date.now()) return;
    onSelect(value);
    setOpen(false);
    setCustom(false);
    setError('');
  };

  const chooseCustom = () => {
    const [dYear, dMonth, dDay] = customDate.split('-').map(Number);
    const [hours, minutes] = customTime.split(':').map(Number);
    const value = new Date(dYear, dMonth - 1, dDay, hours, minutes, 0, 0).getTime();
    if (!Number.isFinite(value) || value <= Date.now()) {
      setError(t('Оберіть майбутню дату й час.', 'Kies een datum en tijd in de toekomst.'));
      return;
    }
    choose(value);
  };

  const syncMonthFromIso = (iso: string) => {
    const [y, m] = iso.split('-').map(Number);
    if (Number.isFinite(y) && Number.isFinite(m) && m >= 1 && m <= 12) {
      setViewMonth({ year: y, month: m - 1 });
    }
  };

  const openPicker = () => {
    const base = currentUntil > Date.now() ? new Date(currentUntil) : tomorrow;
    const baseIso = localDate(base);
    setCustomDate(baseIso);
    setCustomTime(`${pad(base.getHours())}:${pad(base.getMinutes())}`);
    setViewMonth({ year: base.getFullYear(), month: base.getMonth() });
    setCustom(false);
    setError('');
    setPlaced(false);
    setOpen(true);
  };

  useEffect(() => {
    if (openSignal > 0) openPicker();
  }, [openSignal]);

  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const panel = panelRef.current;
      if (!panel) return;
      const width = panel.offsetWidth;
      const height = panel.offsetHeight;
      const viewport = window.visualViewport;
      const viewportLeft = viewport?.offsetLeft ?? 0;
      const viewportTop = viewport?.offsetTop ?? 0;
      const viewportWidth = viewport?.width ?? window.innerWidth;
      const viewportHeight = viewport?.height ?? window.innerHeight;
      const minLeft = viewportLeft + 8;
      const maxLeft = Math.max(minLeft, viewportLeft + viewportWidth - width - 8);
      const minTop = viewportTop + 8;
      const maxTop = Math.max(minTop, viewportTop + viewportHeight - height - 8);
      const anchor = anchorRect;
      const hasValidAnchor = Boolean(anchor && (anchor.width === undefined || anchor.right > anchor.left || anchor.bottom > anchor.top) && (anchor.right > 0 || anchor.bottom > 0));
      const left = hasValidAnchor && anchor ? Math.max(minLeft, Math.min(anchor.right - width, maxLeft)) : maxLeft;
      const below = hasValidAnchor && anchor ? anchor.bottom + 6 : minTop;
      const above = hasValidAnchor && anchor ? anchor.top - height - 6 : minTop;
      const top =
        hasValidAnchor && anchor
          ? below + height <= viewportTop + viewportHeight - 8
            ? below
            : above >= minTop
              ? above
              : Math.max(minTop, Math.min(below, maxTop))
          : minTop;
      setPos({ top, left });
      setPlaced(true);
    };
    place();
    const reposition = () => place();
    window.addEventListener('resize', reposition);
    window.addEventListener('scroll', reposition, true);
    return () => {
      window.removeEventListener('resize', reposition);
      window.removeEventListener('scroll', reposition, true);
    };
  }, [open, custom, viewMonth.year, viewMonth.month, currentUntil, anchorRect?.left, anchorRect?.right, anchorRect?.top, anchorRect?.bottom]);

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      const node = event.target as Node | null;
      if (!node) return;
      if (rootRef.current?.contains(node) || panelRef.current?.contains(node)) return;
      if (Date.now() < nativePickerGuardUntilRef.current) return;
      const active = document.activeElement;
      if (active instanceof HTMLInputElement && (active.type === 'date' || active.type === 'time') && panelRef.current?.contains(active)) {
        nativePickerGuardUntilRef.current = Date.now() + 250;
        active.blur();
        return;
      }
      setOpen(false);
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', key, true);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', key, true);
    };
  }, [open]);

  const weekdays = useMemo(
    () => (lang === 'uk' ? ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд'] : ['ma', 'di', 'wo', 'do', 'vr', 'za', 'zo']),
    [lang],
  );

  const monthTitle = useMemo(() => {
    const d = new Date(viewMonth.year, viewMonth.month, 1);
    return d.toLocaleDateString(locale, { month: 'long', year: 'numeric' });
  }, [viewMonth.year, viewMonth.month, locale]);

  const canPrevMonth = useMemo(() => {
    return viewMonth.year > now.getFullYear() || (viewMonth.year === now.getFullYear() && viewMonth.month > now.getMonth());
  }, [viewMonth.year, viewMonth.month, now]);

  const calendarCells = useMemo(() => {
    const firstDay = new Date(viewMonth.year, viewMonth.month, 1);
    const mondayOffset = (firstDay.getDay() + 6) % 7;
    const daysInMonth = new Date(viewMonth.year, viewMonth.month + 1, 0).getDate();
    const cells: Array<{ key: string; iso?: string; day?: number; disabled?: boolean; isToday?: boolean; isSelected?: boolean }> = [];
    for (let i = 0; i < mondayOffset; i += 1) {
      cells.push({ key: `empty-${i}` });
    }
    for (let day = 1; day <= daysInMonth; day += 1) {
      const iso = `${viewMonth.year}-${pad(viewMonth.month + 1)}-${pad(day)}`;
      cells.push({
        key: iso,
        iso,
        day,
        disabled: iso < todayIso,
        isToday: iso === todayIso,
        isSelected: iso === customDate,
      });
    }
    return cells;
  }, [viewMonth.year, viewMonth.month, todayIso, customDate]);

  const shiftMonth = (delta: -1 | 1) => {
    setViewMonth((prev) => {
      const next = new Date(prev.year, prev.month + delta, 1);
      return { year: next.getFullYear(), month: next.getMonth() };
    });
  };

  const options = [
    { label: t('Завтра', 'Morgen'), date: tomorrow },
    { label: t('Через 3 дні', 'Over 3 dagen'), date: threeDays },
    { label: t('На наступний тиждень', 'Volgende week'), date: nextWeek },
    { label: t('На наступні вихідні', 'Volgend weekend'), date: weekend },
  ];

  const onDialogKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    event.stopPropagation();
    if (event.key === 'Escape') {
      event.preventDefault();
      setOpen(false);
    }
  };

  const panel =
    open && typeof document !== 'undefined'
      ? createPortal(
          <div
            ref={panelRef}
            className={`mail-snooze-popover${custom ? ' is-custom-open' : ''}`}
            role='dialog'
            aria-modal='false'
            aria-label={t('Відкласти на…', 'Uitstellen tot…')}
            data-mail-snooze-popover='true'
            style={{ top: pos.top, left: pos.left, visibility: placed ? 'visible' : 'hidden' }}
            onClick={stopBubble}
            onMouseDown={stopBubble}
            onMouseUp={stopBubble}
            onPointerDown={stopBubble}
            onPointerUp={stopBubble}
            onTouchStart={stopBubble}
            onTouchEnd={stopBubble}
            onContextMenu={stopBubble}
            onKeyDown={onDialogKeyDown}
          >
            <header>
              <Clock3 />
              <strong>{currentUntil > Date.now() ? t('Змінити відкладання', 'Uitstel wijzigen') : t('Відкласти на…', 'Uitstellen tot…')}</strong>
              <button
                type='button'
                className='mail-snooze-close'
                aria-label={t('Закрити меню відкладання', 'Uitstelmenu sluiten')}
                onClick={(event) => {
                  event.stopPropagation();
                  setOpen(false);
                }}
              >
                <X />
              </button>
            </header>
            <small className='mail-snooze-local-note'>
              {t('Локально в «Мій простір». Gmail не зміниться.', 'Lokaal in ‘Mijn ruimte’. Gmail verandert niet.')}
            </small>
            <div className='mail-snooze-presets'>
              {options.map((option) => (
                <button
                  type='button'
                  key={option.label}
                  disabled={busy}
                  onClick={(event) => {
                    event.stopPropagation();
                    choose(option.date.getTime());
                  }}
                >
                  <strong>{option.label}</strong>
                  <span>{format(option.date)}</span>
                </button>
              ))}
            </div>
            {currentUntil > Date.now() && onCancel && (
              <button
                type='button'
                className='mail-snooze-cancel'
                disabled={busy}
                onClick={(event) => {
                  event.stopPropagation();
                  onCancel();
                  setOpen(false);
                  setCustom(false);
                  setError('');
                }}
              >
                <Undo2 />
                <span>{t('Скасувати відкладення', 'Uitstel annuleren')}</span>
              </button>
            )}
            <button
              type='button'
              className={`mail-snooze-custom-toggle${custom ? ' is-open' : ''}`}
              aria-expanded={custom}
              data-mail-snooze-calendar-toggle='true'
              onClick={(event) => {
                event.stopPropagation();
                setCustom((value) => {
                  const next = !value;
                  if (next) syncMonthFromIso(customDate);
                  return next;
                });
                setError('');
              }}
            >
              <CalendarDays />
              <span>{t('Вибрати дату та час', 'Datum en tijd kiezen')}</span>
            </button>
            {custom && (
              <section className='mail-snooze-custom' data-mail-snooze-calendar='true' onClick={stopBubble} onMouseDown={stopBubble} onPointerDown={stopBubble}>
                <div className='mail-snooze-cal-bar'>
                  <button
                    type='button'
                    className='mail-snooze-cal-nav'
                    disabled={!canPrevMonth}
                    aria-label={t('Попередній місяць', 'Vorige maand')}
                    onClick={(event) => {
                      event.stopPropagation();
                      shiftMonth(-1);
                    }}
                  >
                    <ChevronLeft />
                  </button>
                  <strong className='mail-snooze-cal-title'>{monthTitle}</strong>
                  <button
                    type='button'
                    className='mail-snooze-cal-nav'
                    aria-label={t('Наступний місяць', 'Volgende maand')}
                    onClick={(event) => {
                      event.stopPropagation();
                      shiftMonth(1);
                    }}
                  >
                    <ChevronRight />
                  </button>
                </div>
                <div className='mail-snooze-cal-weekdays' aria-hidden='true'>
                  {weekdays.map((wd) => (
                    <span key={wd}>{wd}</span>
                  ))}
                </div>
                <div className='mail-snooze-cal-grid' role='grid' aria-label={monthTitle}>
                  {calendarCells.map((cell) =>
                    cell.iso ? (
                      <button
                        key={cell.key}
                        type='button'
                        className={`mail-snooze-cal-day${cell.isSelected ? ' is-selected' : ''}${cell.isToday ? ' is-today' : ''}`}
                        disabled={cell.disabled || busy}
                        aria-pressed={cell.isSelected}
                        data-cal-date={cell.iso}
                        onClick={(event) => {
                          event.stopPropagation();
                          setCustomDate(cell.iso!);
                          setError('');
                        }}
                      >
                        {cell.day}
                      </button>
                    ) : (
                      <span key={cell.key} className='mail-snooze-cal-empty' aria-hidden='true' />
                    ),
                  )}
                </div>
                <div className='mail-snooze-time-chips' role='group' aria-label={t('Швидкий вибір часу', 'Snelle tijdkeuze')}>
                  {QUICK_TIMES.map((slot) => (
                    <button
                      key={slot}
                      type='button'
                      className={`mail-snooze-time-chip${customTime === slot ? ' is-selected' : ''}`}
                      disabled={busy}
                      onClick={(event) => {
                        event.stopPropagation();
                        setCustomTime(slot);
                        setError('');
                      }}
                    >
                      {slot}
                    </button>
                  ))}
                </div>
                <div className='mail-snooze-custom-inputs'>
                  <label>
                    <span>{t('Дата', 'Datum')}</span>
                    <input
                      type='date'
                      min={todayIso}
                      value={customDate}
                      onFocus={() => {
                        nativePickerGuardUntilRef.current = Date.now() + 600;
                      }}
                      onClick={(event) => {
                        event.stopPropagation();
                        nativePickerGuardUntilRef.current = Date.now() + 600;
                      }}
                      onChange={(event) => {
                        const val = event.target.value;
                        if (val) {
                          setCustomDate(val);
                          syncMonthFromIso(val);
                        }
                        setError('');
                      }}
                    />
                  </label>
                  <label>
                    <span>{t('Час', 'Tijd')}</span>
                    <input
                      type='time'
                      step='60'
                      value={customTime}
                      onFocus={() => {
                        nativePickerGuardUntilRef.current = Date.now() + 600;
                      }}
                      onClick={(event) => {
                        event.stopPropagation();
                        nativePickerGuardUntilRef.current = Date.now() + 600;
                      }}
                      onChange={(event) => {
                        if (event.target.value) setCustomTime(event.target.value);
                        setError('');
                      }}
                    />
                  </label>
                </div>
                {error && <p role='alert'>{error}</p>}
                <button
                  type='button'
                  className='primary'
                  disabled={busy || !customDate || !customTime}
                  onClick={(event) => {
                    event.stopPropagation();
                    chooseCustom();
                  }}
                >
                  {t('Зберегти відкладання', 'Uitstel opslaan')}
                </button>
              </section>
            )}
          </div>,
          document.body,
        )
      : null;

  return (
    <span ref={rootRef} style={{ display: 'contents' }} onClick={stopBubble} onMouseDown={stopBubble} onPointerDown={stopBubble}>
      {panel}
    </span>
  );
}