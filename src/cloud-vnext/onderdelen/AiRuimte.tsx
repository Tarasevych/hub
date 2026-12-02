// Розділ ШІ розумного простору Хмари (/assistent): багатофайлові запити, контекст Справи та створення похідних документів (CLOUD-002, L1-080).
// Volwaardig AI-onderdeel voor Mijn Ruimte Cloud met meervoudige bronselectie en maak-bestand zonder wijziging van originelen.

import { useEffect, useState } from 'react';
import { BrainCircuit, FilePlus2, Sparkles } from 'lucide-react';
import CloudAiPaneel from '../CloudAiPaneel';
import { cloudClient } from '../cloud-client';
import type { OnderdeelProps } from '../CloudPagina';
import { cloudFoutTekst, sessieZet } from '../hulp';
import { tr } from '../tekst';

export default function AiRuimte({ lang, ov, toon, naarTab, zaakId }: OnderdeelProps) {
  const [vraag, setVraag] = useState('');
  const [gekozenIds, setGekozenIds] = useState<string[]>([]);
  const [uitgeslotenBronIds, setUitgeslotenBronIds] = useState<string[]>([]);
  const [modellen, setModellen] = useState<Array<{ id: string; naam?: string }>>([]);
  const [model, setModel] = useState('');
  const [antwoord, setAntwoord] = useState('');
  const [citaten, setCitaten] = useState<Array<{ bronId: string; naam?: string; paginaOfRegel?: string; fragment: string }>>([]);
  const [nieuwNaam, setNieuwNaam] = useState('');
  const [bezig, setBezig] = useState(false);
  const [fout, setFout] = useState('');

  useEffect(() => {
    void cloudClient
      .ai({ actie: 'modellen' })
      .then((d) => {
        const lijst = Array.isArray(d.modellen) ? d.modellen : [];
        setModellen(lijst);
        if (lijst[0]?.id) setModel(String(lijst[0].id));
      })
      .catch(() => undefined);
  }, []);

  const beschikbareBestanden = ov?.recent || [];

  const stelVraag = async () => {
    if (!vraag.trim()) return;
    setBezig(true);
    setFout('');
    try {
      const r = await cloudClient.ai({
        actie: 'vraag',
        vraag: vraag.trim(),
        bronIds: gekozenIds,
        uitgeslotenBronIds,
        ...(zaakId ? { zaakId } : {}),
        model: model || undefined,
        taal: lang,
      });
      setAntwoord(String(r.antwoord || ''));
      setCitaten(Array.isArray(r.citaten) ? r.citaten : []);
    } catch (e) {
      setFout(cloudFoutTekst(lang, e));
    } finally {
      setBezig(false);
    }
  };

  const maakBestand = async () => {
    setBezig(true);
    setFout('');
    try {
      const naam = nieuwNaam.trim() || `підсумок-${new Date().toISOString().slice(0, 10)}.md`;
      const r = await cloudClient.ai({
        actie: 'maak-bestand',
        opdracht: vraag.trim() || tr(lang, 'Підготуй структурований підсумок документів.', 'Maak een gestructureerde samenvatting.'),
        bronIds: gekozenIds,
        uitgeslotenBronIds,
        ...(zaakId ? { zaakId } : {}),
        naam,
        taal: lang,
      });
      toon(tr(lang, `Створено новий файл: ${naam}`, `Nieuw bestand aangemaakt: ${naam}`));
      const nieuwId = String(r.bestand?.id || r.id || '');
      if (nieuwId) {
        sessieZet('cvn-open', nieuwId);
        naarTab('files');
      }
    } catch (e) {
      setFout(cloudFoutTekst(lang, e));
    } finally {
      setBezig(false);
    }
  };

  const schakelBron = (id: string) => {
    setGekozenIds((oud) => (oud.includes(id) ? oud.filter((x) => x !== id) : [...oud, id]));
    setUitgeslotenBronIds((oud) => oud.filter((x) => x !== id));
  };

  const sluitBronUit = (id: string) => {
    setUitgeslotenBronIds((oud) => (oud.includes(id) ? oud.filter((x) => x !== id) : [...oud, id]));
  };

  const gekozenBronItems = beschikbareBestanden
    .filter((b) => gekozenIds.includes(b.id))
    .map((b) => ({ id: b.id, naam: b.naam }));

  return (
    <div className='cvn-ai-ruimte' data-cvn-ai-ruimte=''>
      <section className='cvn-blok'>
        <h3>
          <BrainCircuit aria-hidden='true' />
          {tr(lang, 'ШІ та контекст вашого простору', 'AI en context van uw ruimte')}
        </h3>
        <p className='cvn-hint'>
          {tr(
            lang,
            'Оберіть документи для аналізу, вилучіть конфіденційні файли одним натисканням або створіть похідний документ без зміни оригіналів.',
            'Selecteer documenten voor analyse, sluit gevoelige bestanden met één klik uit of maak een afgeleid bestand zonder originelen aan te passen.',
          )}
        </p>
        {fout ? <p className='cvn-melding is-fout' role='alert'>{fout}</p> : null}

        <div className='cvn-filters'>
          <label className='cvn-sorteer'>
            <span>{tr(lang, 'Модель ШІ:', 'AI-model:')}</span>
            <select value={model} onChange={(e) => setModel(e.target.value)} aria-label={tr(lang, 'Модель ШІ', 'AI-model')}>
              {modellen.map((m) => (
                <option key={m.id} value={m.id}>{m.naam ? `${m.naam} (${m.id})` : m.id}</option>
              ))}
            </select>
          </label>
        </div>

        {beschikbareBestanden.length > 0 ? (
          <div className='cvn-chips' role='group' aria-label={tr(lang, 'Кошик джерел контексту', 'Mandje met contextbronnen')}>
            {beschikbareBestanden.slice(0, 12).map((b) => {
              const gekozen = gekozenIds.includes(b.id);
              const uitgesloten = uitgeslotenBronIds.includes(b.id);
              return (
                <span key={b.id} className='cvn-tag'>
                  <button
                    type='button'
                    className={`cvn-knop is-klein${gekozen && !uitgesloten ? ' is-actief' : ''}`}
                    aria-pressed={gekozen && !uitgesloten}
                    onClick={() => schakelBron(b.id)}
                  >
                    {b.naam}
                  </button>
                  {gekozen ? (
                    <button
                      type='button'
                      className='cvn-knop is-klein'
                      aria-pressed={uitgesloten}
                      onClick={() => sluitBronUit(b.id)}
                      title={tr(lang, 'Фізично вилучити з підказки ШІ', 'Fysiek uitsluiten uit AI-invoer')}
                    >
                      {uitgesloten ? tr(lang, 'Вилучено', 'Uitgesloten') : '×'}
                    </button>
                  ) : null}
                </span>
              );
            })}
          </div>
        ) : null}

        <div className='cvn-laag-vorm'>
          <label>
            <span>{tr(lang, 'Запитання або доручення за вибраними матеріалами', 'Vraag of opdracht over de gekozen stukken')}</span>
            <textarea
              rows={3}
              value={vraag}
              onChange={(e) => setVraag(e.target.value)}
              placeholder={tr(lang, 'Поясни головні вимоги листа, перевір суму та підготуй проєкт відповіді…', 'Leg de hoofdpunten uit, controleer het bedrag en stel een antwoord op…')}
            />
          </label>
          <div className='cvn-snel'>
            <button type='button' className='cvn-knop is-hoofd' disabled={bezig || !vraag.trim()} onClick={() => void stelVraag()}>
              <Sparkles aria-hidden='true' />
              {tr(lang, 'Проаналізувати', 'Analyseren')}
            </button>
            <input
              value={nieuwNaam}
              onChange={(e) => setNieuwNaam(e.target.value)}
              placeholder={tr(lang, 'Назва нового файла (.md)…', 'Naam nieuw bestand (.md)…')}
              aria-label={tr(lang, 'Назва похідного файла', 'Naam van afgeleid bestand')}
            />
            <button type='button' className='cvn-knop' disabled={bezig} onClick={() => void maakBestand()} data-cvn-ai-maak-bestand=''>
              <FilePlus2 aria-hidden='true' />
              {tr(lang, 'Створити окремий файл у Хмарі', 'Als nieuw bestand opslaan')}
            </button>
          </div>
        </div>
      </section>

      {antwoord ? (
        <section className='cvn-blok' aria-label={tr(lang, 'Відповідь ШІ та цитати', 'AI-antwoord en citaten')}>
          <h3>{tr(lang, 'Результат аналізу', 'Analyseresultaat')}</h3>
          <pre className='cvn-ai-antwoord'>{antwoord}</pre>
          {citaten.length > 0 ? (
            <ul className='cvn-mini-lijst' aria-label={tr(lang, 'Процитовані джерела', 'Geciteerde fragmenten')}>
              {citaten.map((c, idx) => (
                <li key={`${c.bronId}-${idx}`}>
                  <span>
                    <strong>{c.naam || c.bronId}</strong>
                    {c.paginaOfRegel ? ` (${c.paginaOfRegel})` : ''}: {c.fragment}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      ) : null}

      {gekozenBronItems.length > 0 ? (
        <CloudAiPaneel
          lang={lang}
          bronnen={gekozenBronItems}
          zaakId={zaakId || null}
          toon={toon}
          onNieuwBestand={(id) => {
            sessieZet('cvn-open', id);
            naarTab('files');
          }}
        />
      ) : null}
    </div>
  );
}
