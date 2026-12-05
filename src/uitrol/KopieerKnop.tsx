// Eén herkenbaar kopieerteken (twee over elkaar liggende bladen) voor alle kopieerbare velden en de terminal.
// Geen tekst op de knop: na het kopiëren wordt het teken 2,5 s een rondje met vinkje en verschijnt een kleine melding in de stijl van de site.
// Одна впізнавана піктограма копіювання: після копіювання — кружечок із галочкою на 2,5 с і маленька підказка «Скопійовано».
import { useEffect, useRef, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { tr, type Lang } from './types';

type Props = { lang: Lang; tekst: string | (() => string); disabled?: boolean; className?: string; titel?: [string, string] };

export default function KopieerKnop({ lang, tekst, disabled, className, titel }: Props) {
  const [stand, setStand] = useState<'rust' | 'klaar' | 'fout'>('rust');
  const timer = useRef<number | null>(null);
  useEffect(() => () => { if (timer.current) window.clearTimeout(timer.current); }, []);
  const kopieer = async () => {
    const t = typeof tekst === 'function' ? tekst() : tekst;
    let ok = false;
    try { await navigator.clipboard.writeText(t); ok = true; } catch { /* klembord niet beschikbaar */ }
    setStand(ok ? 'klaar' : 'fout');
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setStand('rust'), 2500);
  };
  const naam = titel ? tr(lang, titel[0], titel[1]) : tr(lang, 'Копіювати', 'Kopiëren');
  const melding = stand === 'klaar' ? tr(lang, 'Скопійовано', 'Gekopieerd') : tr(lang, 'Не вдалося скопіювати', 'Kopiëren mislukt');
  return (
    <span className='ut-kopieer-wrap'>
      <button type='button' className={`ut-kopieer${stand === 'klaar' ? ' is-klaar' : ''}${className ? ` ${className}` : ''}`} disabled={disabled} onClick={() => void kopieer()} aria-label={naam} title={naam} data-ut-kopieer={stand}>
        {stand === 'klaar' ? <Check aria-hidden='true' /> : <Copy aria-hidden='true' />}
      </button>
      {stand !== 'rust' && <span className={`ut-kopieer-tip${stand === 'fout' ? ' is-fout' : ''}`} role='status'>{melding}</span>}
    </span>
  );
}
