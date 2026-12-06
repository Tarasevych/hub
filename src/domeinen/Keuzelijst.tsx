// DOMEIN-001, частина 4.12 — випадний список для форми запису (тип, TTL, мітка CAA): кнопка + список у потоці сторінки
// (нічого не накладається, на телефоні рядки під палець), позначка вибраного, неактивні рядки з поясненням чому.
// Клавіатура: ↓/↑, Home/End, Enter/пробіл — вибрати, Esc — закрити, перша літера — перейти.
// DOMEIN-001, deel 4.12 — keuzelijst voor het recordformulier: knop + lijst in de paginastroom (geen overlap), vinkje bij
// de keuze, uitgeschakelde regels met de reden. Toetsenbord: ↓/↑, Home/End, Enter/spatie, Esc, eerste letter.
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Teken } from './DomeinHulp';

export type Keuze = { id: string; tekst: string; sub?: string; actief: boolean; reden?: string };
type Props = { id: string; label: string; waarde: string; keuzes: Keuze[]; onKies: (id: string) => void; uit?: boolean; hint?: string };

export default function Keuzelijst({ id, label, waarde, keuzes, onKies, uit = false, hint }: Props) {
  const [open, setOpen] = useState(false);
  const [actief, setActief] = useState(0);
  const lijst = useRef<HTMLUListElement>(null);
  const knop = useRef<HTMLButtonElement>(null);
  const gekozen = keuzes.find((k) => k.id === waarde);
  useEffect(() => {
    if (!open) return;
    lijst.current?.focus({ preventScroll: true });
    lijst.current?.querySelector<HTMLElement>(`[data-i="${actief}"]`)?.scrollIntoView?.({ block: 'nearest' });
  }, [open, actief]);
  const openen = () => { if (uit) return; setActief(Math.max(0, keuzes.findIndex((k) => k.id === waarde))); setOpen(true); };
  const sluit = (terug = true) => { setOpen(false); if (terug) knop.current?.focus(); };
  const kies = (i: number) => { const k = keuzes[i]; if (!k || !k.actief) return; onKies(k.id); sluit(); };
  const toets = (e: KeyboardEvent) => {
    const n = keuzes.length;
    if (e.key === 'ArrowDown') { e.preventDefault(); setActief((i) => Math.min(n - 1, i + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActief((i) => Math.max(0, i - 1)); }
    else if (e.key === 'Home') { e.preventDefault(); setActief(0); }
    else if (e.key === 'End') { e.preventDefault(); setActief(n - 1); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); kies(actief); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); sluit(); }
    else if (e.key === 'Tab') sluit(false);
    else if (e.key.length === 1) {
      const l = e.key.toLocaleLowerCase('uk');
      const i = keuzes.findIndex((k, j) => j > actief && k.tekst.toLocaleLowerCase('uk').startsWith(l));
      const j = i >= 0 ? i : keuzes.findIndex((k) => k.tekst.toLocaleLowerCase('uk').startsWith(l));
      if (j >= 0) setActief(j);
    }
  };
  return (
    <div className={`edd-keuze${open ? ' is-open' : ''}`} data-keuze={id}>
      <span className='edd-keuze-label' id={`${id}-l`}>{label}</span>
      <button ref={knop} type='button' id={id} className='edd-veld edd-keuze-knop' disabled={uit} aria-haspopup='listbox' aria-expanded={open} aria-controls={`${id}-lijst`} aria-labelledby={`${id}-l ${id}`}
        onClick={() => (open ? sluit() : openen())} onKeyDown={(e) => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); openen(); } }}>
        <span className='edd-keuze-waarde'>{gekozen?.tekst ?? waarde}</span><span className='edd-keuze-pijl' aria-hidden='true'><Teken naam='pijl' maat={14} /></span>
      </button>
      {hint ? <small className='edd-keuze-hint'>{hint}</small> : null}
      {open ? (
        <ul ref={lijst} id={`${id}-lijst`} className='edd-keuze-lijst' role='listbox' tabIndex={-1} aria-labelledby={`${id}-l`} aria-activedescendant={`${id}-o${actief}`}
          onKeyDown={toets} onBlur={(e) => { if (!e.currentTarget.parentElement?.contains(e.relatedTarget as Node | null)) setOpen(false); }}>
          {keuzes.map((k, i) => (
            <li key={k.id} id={`${id}-o${i}`} data-i={i} data-waarde={k.id} role='option' aria-selected={k.id === waarde} aria-disabled={!k.actief || undefined}
              className={`edd-keuze-optie${i === actief ? ' is-actief' : ''}${k.actief ? '' : ' is-uit'}`}
              onMouseDown={(e) => e.preventDefault()} onClick={() => { setActief(i); kies(i); }}>
              <span className='edd-keuze-vink' aria-hidden='true'>{k.id === waarde ? <Teken naam='vink' maat={14} /> : null}</span>
              <span className='edd-keuze-tekst'><span>{k.tekst}</span>{k.sub ? <small>{k.sub}</small> : null}{!k.actief && k.reden ? <small className='edd-keuze-reden'>{k.reden}</small> : null}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
