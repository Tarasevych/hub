// DOMEIN-001, Віха 4, частина 4.10 — уміст довідки «?» простою мовою: короткі кроки з піктограмами й посилання
// «перейти до поля», які гортають до потрібного поля чи вкладки й ненадовго підсвічують його.
// DOMEIN-001, mijlpaal 4, deel 4.10 — inhoud van de hulp «?»: korte stappen met pictogrammen en verwijzingen
// «ga naar het veld» die naar het veld of tabblad scrollen en het even oplichten.
import { createContext, useContext, type ReactNode } from 'react';
import { useInfoTipSluit } from '../InfoTip';
import type { PaneelTab } from './DnsDomeinPaneel';

export type Doel = { veld: string; tab?: PaneelTab; domeinId?: string; toevoegen?: boolean };
export const NavContext = createContext<(d: Doel) => void>(() => {});

/** Гортає до елемента, ставить фокус і ненадовго підсвічує. · Scrolt naar het element, focust en licht het even op. */
export function lichtOp(id: string, pogingen = 12): void {
  if (typeof document === 'undefined') return;
  const el = document.getElementById(id);
  if (!el) { if (pogingen > 0) window.setTimeout(() => lichtOp(id, pogingen - 1), 60); return; }
  const rustig = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  el.scrollIntoView({ block: 'center', behavior: rustig ? 'auto' : 'smooth' });
  const focus = el.matches('input,textarea,select,button,[tabindex]') ? el : el.querySelector<HTMLElement>('input,textarea,select,button');
  focus?.focus({ preventScroll: true });
  el.classList.remove('edd-licht'); void el.offsetWidth; el.classList.add('edd-licht');
  window.setTimeout(() => el.classList.remove('edd-licht'), 2200);
}

const PAD: Record<string, string> = {
  dns: 'M4 6h16v4H4zM4 14h16v4H4zM7 8h.01M7 16h.01',
  slot: 'M7 11V8a5 5 0 0 1 10 0v3M5 11h14v9H5z',
  wereld: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18',
  post: 'M3 6h18v12H3zM3 7l9 6l9-6',
  sleutel: 'M14 10a4 4 0 1 0-1 2.6L20 20M17 17l2-2',
  kopie: 'M9 9h11v11H9zM5 15H4V4h11v1',
  vink: 'M5 12l4 4L19 6',
  boom: 'M6 4v16M6 9h7M6 16h7M15 7h5v4h-5zM15 14h5v4h-5z',
  plus: 'M12 5v14M5 12h14',
  oog: 'M2 12s4-7 10-7s10 7 10 7s-4 7-10 7S2 12 2 12M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6',
  zoek: 'M11 4a7 7 0 1 0 0 14a7 7 0 1 0 0-14M20 20l-4-4',
  filter: 'M4 6h16M7 12h10M10 18h4',
  pijl: 'M9 6l6 6l-6 6',
  tabel: 'M4 5h16v14H4zM4 10h16M10 10v9',
};
export type Icoon = keyof typeof PAD;
export function Teken({ naam, maat = 16 }: { naam: Icoon; maat?: number }) {
  return <svg className='edd-teken' width={maat} height={maat} viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth={1.8} strokeLinecap='round' strokeLinejoin='round' aria-hidden='true'><path d={PAD[naam]} /></svg>;
}

export type Stap = { icoon: Icoon; tekst: ReactNode; naar?: Doel & { label: string } };
/** Нумеровані кроки з піктограмою і, за потреби, посиланням. · Genummerde stappen met pictogram en verwijzing. */
export function Stappen({ stappen, tip }: { stappen: Stap[]; tip?: ReactNode }) {
  const ga = useContext(NavContext);
  const sluit = useInfoTipSluit();
  return (
    <div className='edd-hulp'>
      <ol className='edd-hulp-stappen'>
        {stappen.map((s, i) => (
          <li key={i}>
            <span className='edd-hulp-icoon'><Teken naam={s.icoon} /></span>
            <span className='edd-hulp-tekst'>{s.tekst}
              {s.naar ? <button type='button' className='edd-hulp-naar' onClick={() => { sluit(); ga(s.naar!); }}>{s.naar.label} →</button> : null}</span>
          </li>
        ))}
      </ol>
      {tip ? <p className='edd-hulp-tip'><Teken naam='vink' maat={14} /><span>{tip}</span></p> : null}
    </div>
  );
}
