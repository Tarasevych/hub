// Анімований індикатор процесу на динамічних кнопках.
// Кольорове переливання під тему сайту + зміна тексту по етапах.
import { useEffect, useState } from 'react';

export type Etap = { tekst: string; totMs: number };

const STANDAARD_ETAPPEN: Etap[] = [
  { tekst: 'Надсилання запиту…', totMs: 800 },
  { tekst: 'Перевірка…', totMs: 1600 },
  { tekst: 'Обробка…', totMs: 2800 },
  { tekst: 'Підтвердження…', totMs: 4200 },
];

export function KnopVoortgang({ etappen = STANDAARD_ETAPPEN, klaar = false }: { etappen?: Etap[]; klaar?: boolean }) {
  const [etap, setEtap] = useState(0);
  useEffect(() => {
    if (klaar) return;
    const timers = etappen.map((e, i) => window.setTimeout(() => setEtap(i), e.totMs));
    return () => timers.forEach(clearTimeout);
  }, [etappen, klaar]);
  const tekst = klaar ? 'Готово' : (etappen[etap]?.tekst ?? etappen[etappen.length - 1]?.tekst ?? '…');
  return (
    <span className='ag-voortgang' data-klaar={klaar ? '1' : '0'} aria-live='polite'>
      <span className='ag-voortgang-balk' aria-hidden='true' />
      <span className='ag-voortgang-tekst'>{tekst}</span>
    </span>
  );
}
