// Gedeelde termijnkeuze (10.12.2026, besluit van de eigenaar): DEZELFDE keuze in «Доступи» (#toegang), bij ПАІ en overal waar een
// toestemming een termijn heeft. De opties komen van de server (shared/toestemming-termijn.ts → termijnOptiesVanServer); deze
// component voegt niets toe en kapt niets af. Na het opslaan toont hij de ECHTE vervaldatum die de server teruggaf
// («безстроково» of de resterende tijd). «!» met de risicotekst en «Зупинити» staan ernaast bij keuzes met risico.
// Toetsenbord: pijlen verplaatsen de keuze (radiogroep). Slank: chips met kleine opvulling, telefoon eerst.
import { useRef, type KeyboardEvent } from 'react';
import { TERMIJN_UIT, termijnNaam, type Taal, type TermijnOptie, type Tweetalig } from '../../shared/toestemming-termijn';
import './gedeeld.css';

const t2 = (p: Tweetalig, taal: Taal): string => (taal === 'uk' ? p[0] : p[1]);

export type TermijnKiezerProps = {
  taal: Taal;
  opties: readonly TermijnOptie[];
  /** id van de gekozen optie, 'uit' als er niets actief is, null als onbekend (bv. nog aan het laden). */
  waarde: string | null;
  onKies: (id: string) => void;
  /** Toon een chip «Вимкнено» vooraan (intrekken). */
  metUit?: boolean;
  bezig?: boolean;
  label: string;
  /** Echte toestand van de server, bv. «ще 6 дн. (до 16.12.2026)» of «безстроково». */
  stand?: string;
  /** Risicotekst: alleen gegeven als deze keuze verder gaat dan lezen; dan verschijnen «!» en «Зупинити». */
  risico?: Tweetalig | null;
  stopTekst?: Tweetalig;
  onStop?: () => void;
  data?: string;
};

export function TermijnKiezer({ taal, opties, waarde, onKies, metUit, bezig, label, stand, risico, stopTekst, onStop, data }: TermijnKiezerProps) {
  const ref = useRef<HTMLDivElement>(null);
  const lijst: Array<{ id: string; tekst: string }> = [
    ...(metUit ? [{ id: 'uit', tekst: t2(TERMIJN_UIT, taal) }] : []),
    ...opties.map((o) => ({ id: o.id, tekst: termijnNaam(o.minuten, taal) })),
  ];
  const toets = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    ref.current?.querySelectorAll<HTMLButtonElement>('button')[(i + d + lijst.length) % lijst.length]?.focus();
  };
  const actief = waarde != null && waarde !== 'uit';
  return <div className='tk' data-termijn-kiezer={data ?? ''}>
    <div ref={ref} className='tk-strijk' role='radiogroup' aria-label={label}>
      {lijst.map((o, i) => <button key={o.id} type='button' role='radio' className='tk-chip' aria-checked={waarde === o.id}
        tabIndex={waarde === o.id || (waarde == null && i === 0) ? 0 : -1} disabled={bezig} data-termijn={o.id}
        onKeyDown={(e) => toets(e, i)} onClick={() => onKies(o.id)}>{o.tekst}</button>)}
    </div>
    {stand ? <p className='tk-stand' data-tk-stand>{taal === 'uk' ? 'Діє: ' : 'Geldt: '}<strong>{stand}</strong></p> : null}
    {actief && risico ? <div className='tk-rij'>
      <p className='tk-risico'><span className='tk-uitroep' aria-hidden='true'>!</span> {t2(risico, taal)}</p>
      {onStop ? <button type='button' className='tk-knop gevaar' disabled={bezig} onClick={onStop} data-tk-stop>{t2(stopTekst ?? ['Зупинити', 'Stoppen'], taal)}</button> : null}
    </div> : null}
  </div>;
}
