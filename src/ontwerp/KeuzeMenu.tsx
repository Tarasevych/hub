import { Check, ChevronDown } from 'lucide-react';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent as RKeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import './keuze-menu.css';

export type KeuzeOptie = {
  value: string;
  label: string;
  badge?: string;
  kleur?: string;
  disabled?: boolean;
};

export type KeuzeMenuProps = {
  value: string;
  onChange: (value: string) => void;
  options: ReadonlyArray<KeuzeOptie>;
  ariaLabel?: string;
  disabled?: boolean;
  breed?: boolean;
  compact?: boolean;
  className?: string;
  selectProps?: Record<string, string | boolean | undefined>;
};

export default function KeuzeMenu({
  value,
  onChange,
  options,
  ariaLabel,
  disabled = false,
  breed = false,
  compact = false,
  className = '',
  selectProps,
}: KeuzeMenuProps) {
  const lijstId = useId();
  const [open, setOpen] = useState(false);
  const [menuStijl, setMenuStijl] = useState<CSSProperties>({});
  const veldRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const huidige = options.find((o) => o.value === value) || options[0];

  const berekenPositie = useCallback(() => {
    const el = veldRef.current;
    if (!el || typeof window === 'undefined') return;
    const r = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const marge = 10;
    const minBreedte = Math.max(180, Math.round(r.width));
    const maxBreedte = Math.min(420, vw - marge * 2);
    const breedte = Math.min(maxBreedte, Math.max(minBreedte, 220));
    const left = Math.max(marge, Math.min(Math.round(r.left), vw - breedte - marge));
    const ruimteOnder = vh - r.bottom - marge - 6;
    const ruimteBoven = r.top - marge - 6;
    const naarBoven = ruimteOnder < 180 && ruimteBoven > ruimteOnder;
    const maxHoogte = Math.max(120, Math.min(280, Math.floor(naarBoven ? ruimteBoven : ruimteOnder)));
    if (naarBoven) {
      setMenuStijl({
        left: `${left}px`,
        bottom: `${Math.round(vh - r.top + 5)}px`,
        width: `${breedte}px`,
        maxHeight: `${maxHoogte}px`,
      });
    } else {
      setMenuStijl({
        left: `${left}px`,
        top: `${Math.round(r.bottom + 5)}px`,
        width: `${breedte}px`,
        maxHeight: `${maxHoogte}px`,
      });
    }
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    berekenPositie();
    requestAnimationFrame(() => {
      const geselecteerd = menuRef.current?.querySelector<HTMLButtonElement>('[aria-selected="true"]');
      geselecteerd?.scrollIntoView({ block: 'nearest' });
      (geselecteerd || menuRef.current?.querySelector<HTMLButtonElement>('button:not(:disabled)'))?.focus();
    });
  }, [open, berekenPositie]);

  useEffect(() => {
    if (!open) return;
    const opBuiten = (ev: PointerEvent) => {
      const t = ev.target as Node | null;
      if (t && (veldRef.current?.contains(t) || menuRef.current?.contains(t))) return;
      setOpen(false);
    };
    const opEsc = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        ev.stopPropagation();
        setOpen(false);
        veldRef.current?.focus();
      }
    };
    const opHerschik = () => berekenPositie();
    document.addEventListener('pointerdown', opBuiten, true);
    document.addEventListener('keydown', opEsc, true);
    window.addEventListener('resize', opHerschik);
    window.addEventListener('scroll', opHerschik, true);
    return () => {
      document.removeEventListener('pointerdown', opBuiten, true);
      document.removeEventListener('keydown', opEsc, true);
      window.removeEventListener('resize', opHerschik);
      window.removeEventListener('scroll', opHerschik, true);
    };
  }, [open, berekenPositie]);

  const opMenuToets = (ev: RKeyboardEvent<HTMLDivElement>) => {
    const items = Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') || []);
    if (!items.length) return;
    const idx = items.indexOf(document.activeElement as HTMLButtonElement);
    if (ev.key === 'ArrowDown') {
      ev.preventDefault();
      items[(idx + 1) % items.length]?.focus();
    } else if (ev.key === 'ArrowUp') {
      ev.preventDefault();
      items[(idx - 1 + items.length) % items.length]?.focus();
    } else if (ev.key === 'Home') {
      ev.preventDefault();
      items[0]?.focus();
    } else if (ev.key === 'End') {
      ev.preventDefault();
      items[items.length - 1]?.focus();
    }
  };

  const houderKlassen = ['km-houder', breed ? 'km-breed' : '', compact ? 'km-compact' : '', className].filter(Boolean).join(' ');

  return (
    <div className={houderKlassen}>
      <select
        className='km-bron'
        tabIndex={-1}
        aria-hidden='true'
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        {...selectProps}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value} disabled={o.disabled}>
            {o.label}
          </option>
        ))}
      </select>
      <button
        ref={veldRef}
        type='button'
        className='km-veld'
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup='listbox'
        aria-expanded={open}
        aria-controls={open ? lijstId : undefined}
        onClick={() => {
          if (!disabled) setOpen((v) => !v);
        }}
        onKeyDown={(ev) => {
          if (disabled) return;
          if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
            ev.preventDefault();
            setOpen(true);
          }
        }}
      >
        <span className='km-veld-inhoud'>
          {huidige?.kleur ? <span className='km-stip' style={{ background: huidige.kleur }} aria-hidden='true' /> : null}
          <span className='km-veld-tekst'>{huidige?.label || ''}</span>
        </span>
        <ChevronDown className='km-pijl' aria-hidden='true' />
      </button>
      {open && typeof document !== 'undefined'
        ? createPortal(
            <div
              ref={menuRef}
              id={lijstId}
              className='km-menu'
              role='listbox'
              aria-label={ariaLabel}
              style={menuStijl}
              onKeyDown={opMenuToets}
            >
              {options.map((o) => {
                const actief = o.value === value;
                return (
                  <button
                    key={o.value}
                    type='button'
                    role='option'
                    className='km-optie'
                    aria-selected={actief}
                    disabled={o.disabled}
                    onClick={() => {
                      onChange(o.value);
                      setOpen(false);
                      veldRef.current?.focus();
                    }}
                  >
                    <span className='km-optie-links'>
                      {o.kleur ? <span className='km-stip' style={{ background: o.kleur }} aria-hidden='true' /> : null}
                      <span className='km-optie-tekst'>{o.label}</span>
                      {o.badge ? <span className='km-optie-label'>{o.badge}</span> : null}
                    </span>
                    {actief ? <Check className='km-vink' aria-hidden='true' /> : null}
                  </button>
                );
              })}
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
