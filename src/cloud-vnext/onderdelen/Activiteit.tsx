// Єдина хронологія подій та активності простору Хмари (/activiteit) з відбором за виконавцем і категорією (CLOUD-002, L1-090).
// Chronologische activiteitenstroom van Mijn Ruimte Cloud gefilterd op uitvoerder (mens, AI, automatisering, externe dienst).

import { useCallback, useEffect, useState } from 'react';
import { Activity, RefreshCw } from 'lucide-react';
import { cloudClient } from '../cloud-client';
import type { OnderdeelProps } from '../CloudPagina';
import { cloudFoutTekst } from '../hulp';
import { datumTekst, tr } from '../tekst';

const ACTOR_FILTERS = [
  { id: '', uk: 'Усі виконавці', nl: 'Alle uitvoerders' },
  { id: 'mens', uk: 'Людина', nl: 'Mens' },
  { id: 'ai', uk: 'ШІ', nl: 'AI' },
  { id: 'automatisering', uk: 'Автоматизація', nl: 'Automatisering' },
  { id: 'systeem', uk: 'Зовнішні та системні', nl: 'Systeem en extern' },
] as const;

export default function Activiteit({ lang }: OnderdeelProps) {
  const [gebeurtenissen, setGebeurtenissen] = useState<Array<Record<string, any>>>([]);
  const [uitvoerderSoort, setUitvoerderSoort] = useState('');
  const [laden, setLaden] = useState(true);
  const [fout, setFout] = useState('');

  const laad = useCallback(async () => {
    setLaden(true);
    setFout('');
    try {
      const r = await cloudClient.gebeurtenissen({
        actie: 'lijst',
        ...(uitvoerderSoort ? { uitvoerderSoort } : {}),
        limiet: 80,
      });
      setGebeurtenissen(Array.isArray(r.gebeurtenissen) ? r.gebeurtenissen : []);
    } catch (e) {
      setFout(cloudFoutTekst(lang, e));
    } finally {
      setLaden(false);
    }
  }, [lang, uitvoerderSoort]);

  useEffect(() => {
    void laad();
  }, [laad]);

  return (
    <div className='cvn-activiteit' data-cvn-activiteit=''>
      {fout ? <p className='cvn-melding is-fout' role='alert'>{fout}</p> : null}
      <section className='cvn-blok'>
        <div className='cvn-werkbalk'>
          <h3>
            <Activity aria-hidden='true' />
            {tr(lang, 'Історія подій простору', 'Gebeurtenissen in uw ruimte')}
          </h3>
          <button type='button' className='cvn-knop is-klein' disabled={laden} onClick={() => void laad()}>
            <RefreshCw aria-hidden='true' />
            {tr(lang, 'Оновити', 'Vernieuwen')}
          </button>
        </div>

        <div className='cvn-chips' role='group' aria-label={tr(lang, 'Фільтр за виконавцем', 'Filteren op uitvoerder')}>
          {ACTOR_FILTERS.map((f) => (
            <button
              key={f.id || 'alle'}
              type='button'
              className={`cvn-knop is-klein${uitvoerderSoort === f.id ? ' is-actief' : ''}`}
              aria-pressed={uitvoerderSoort === f.id}
              onClick={() => setUitvoerderSoort(f.id)}
            >
              {tr(lang, f.uk, f.nl)}
            </button>
          ))}
        </div>

        {gebeurtenissen.length ? (
          <ul className='cvn-versie-rijen' data-cvn-gebeurtenissen=''>
            {gebeurtenissen.map((g) => (
              <li key={g.id}>
                <strong>{g.doelNaam || g.actie}</strong>
                <span className='cvn-hint'>{g.actie}</span>
                <span className='cvn-hint'>{g.uitvoerderSoort}</span>
                <span className='cvn-versie-acties'>{datumTekst(lang, g.aangemaaktOp)}</span>
              </li>
            ))}
          </ul>
        ) : !laden ? (
          <p className='cvn-hint'>{tr(lang, 'Подій за цим відбором ще немає.', 'Nog geen gebeurtenissen voor dit filter.')}</p>
        ) : null}
      </section>
    </div>
  );
}
