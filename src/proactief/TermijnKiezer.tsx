// PROACTIEF-003 — strijk met de vijf termijnen (Вимкнено · 1 день · 7 днів · 30 днів · Завжди (без строку)) en de voortgangsregel.
// Geen standaard: wat er staat is wat de server teruggeeft. «!» en de risicotekst alleen bij keuzes die verder gaan dan lezen,
// met «Зупинити» ernaast. Toetsenbord: pijlen links/rechts verplaatsen de keuze (radiogroup).
import { useRef, type KeyboardEvent } from 'react';
import { TERMIJN_KEUZES, type Recht, type Taal, type TermijnKeuze } from '../../shared/proactief/model';
import { STOP_KNOP, TERMIJN_NAAM, TERMIJN_UITLEG, proactiefTekst as pt, rechtRisicoTekst } from '../../shared/proactief/teksten';
import { toonUitroepteken } from './proactief-client';
import type { Voortgang } from './useProactief';

export function VoortgangTekst({ v }: { v: Voortgang | undefined }) {
  return <p className='pai-status' role='status' aria-live='polite' data-stand={v?.stand ?? ''}>{v?.tekst ?? ''}</p>;
}

export function TermijnKiezer({ taal, recht, waarde, onKies, bezig, label }: {
  taal: Taal; recht: Recht; waarde: TermijnKeuze | null; onKies: (k: TermijnKeuze) => void; bezig?: boolean; label: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const toets = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const n = (i + d + TERMIJN_KEUZES.length) % TERMIJN_KEUZES.length;
    ref.current?.querySelectorAll<HTMLButtonElement>('button')[n]?.focus();
  };
  const risico = waarde != null && toonUitroepteken(recht, waarde);
  return <div className='pai-termijn' data-pai-termijn={recht}>
    <div ref={ref} className='pai-strijk' role='radiogroup' aria-label={label}>
      {TERMIJN_KEUZES.map((k, i) => <button key={k} type='button' role='radio' className='pai-chip' aria-checked={waarde === k}
        tabIndex={waarde === k || (waarde == null && i === 0) ? 0 : -1} disabled={bezig} data-termijn={k}
        onKeyDown={(e) => toets(e, i)} onClick={() => onKies(k)}>{pt(TERMIJN_NAAM[k], taal)}</button>)}
    </div>
    {waarde != null && <p className='pai-klein'>{pt(TERMIJN_UITLEG[waarde], taal)}</p>}
    {risico && <div className='pai-rij'>
      <p className='pai-risico pai-groei'><span className='pai-uitroep' aria-hidden='true'>!</span> {pt(rechtRisicoTekst(recht), taal)}</p>
      <button type='button' className='pai-knop gevaar' disabled={bezig} onClick={() => onKies('uit')} data-pai-stop={recht}>{pt(STOP_KNOP, taal)}</button>
    </div>}
  </div>;
}
