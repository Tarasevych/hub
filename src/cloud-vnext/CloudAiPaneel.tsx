// Контекстна панель ШІ розумного простору Хмари (CLOUD-002, КТ-6, L1-079, L1-080).
// Contextueel AI-paneel voor documenten en Zaken met zichtbare bronnenmand, fysieke uitsluiting (uitgeslotenBronIds), modelkeuze en citaten.

import { useCallback, useEffect, useState } from 'react';
import { BrainCircuit, Check, FilePlus2, LoaderCircle, RefreshCw, ShieldAlert, Sparkles, X } from 'lucide-react';
import { cloudClient } from './cloud-client';
import { cloudFoutTekst } from './hulp';
import { tr, type Lang } from './tekst';

export type AiBronItem = {
  id: string;
  naam: string;
  gevoelig?: boolean;
};

export type CloudAiCitaat = {
  bronId: string;
  naam?: string;
  paginaOfRegel?: string;
  fragment: string;
};

export type CloudAiPaneelProps = {
  lang: Lang;
  bronnen: AiBronItem[];
  zaakId?: string | null;
  onNieuwBestand?: (bestandId: string, naam: string) => void;
  toon?: (melding: string) => void;
};

const SNELLE_VRAGEN: ReadonlyArray<{ sleutel: string; uk: string; nl: string; promptUk: string; promptNl: string }> = [
  {
    sleutel: 'samenvatten',
    uk: 'Підсумувати головне',
    nl: 'Hoofdpunten samenvatten',
    promptUk: 'Підсумуй головний зміст документа стисло й структуровано з посиланнями на фрагменти.',
    promptNl: 'Vat de kern van het document kort en gestructureerd samen met verwijzingen naar de tekst.',
  },
  {
    sleutel: 'termijnen',
    uk: 'Строки, суми й вимоги',
    nl: 'Termijnen, bedragen en eisen',
    promptUk: 'Виділи точні дати, кінцеві строки, суми, реквізити оплати та обов’язкові дії без домислів.',
    promptNl: 'Haal exacte datums, vervaldatums, bedragen, betaalgegevens en vereiste stappen op zonder aannames.',
  },
  {
    sleutel: 'eenvoudig',
    uk: 'Пояснити простою мовою',
    nl: 'In gewone taal uitleggen',
    promptUk: 'Поясни зміст офіційного документа простою та зрозумілою мовою, що це означає для власника.',
    promptNl: 'Leg dit officiële stuk in heldere omgangstaal uit en wat dit concreet betekent.',
  },
  {
    sleutel: 'antwoord',
    uk: 'Підготувати відповідь',
    nl: 'Conceptantwoord opstellen',
    promptUk: 'Підготуй ввічливий і точний проєкт листа-відповіді за реквізитами документа.',
    promptNl: 'Stel een beleefd en nauwkeurig conceptantwoord op aan de hand van het document.',
  },
];

export default function CloudAiPaneel({
  lang,
  bronnen,
  zaakId = null,
  onNieuwBestand,
  toon,
}: CloudAiPaneelProps) {
  const [modellen, setModellen] = useState<Array<{ id: string; naam?: string; aanbieder?: string }>>([]);
  const [model, setModel] = useState('');
  const [uitgeslotenBronIds, setUitgeslotenBronIds] = useState<string[]>([]);
  const [vraag, setVraag] = useState('');
  const [nieuwNaam, setNieuwNaam] = useState('');
  const [antwoord, setAntwoord] = useState('');
  const [citaten, setCitaten] = useState<CloudAiCitaat[]>([]);
  const [voorstelStatus, setVoorstelStatus] = useState('');
  const [bezig, setBezig] = useState(false);
  const [fout, setFout] = useState('');

  useEffect(() => {
    let actief = true;
    void cloudClient
      .ai({ actie: 'modellen' })
      .then((d) => {
        if (!actief) return;
        const lijst = Array.isArray(d.modellen) ? d.modellen : [];
        setModellen(lijst);
        if (lijst[0]?.id) setModel((h) => h || String(lijst[0].id));
      })
      .catch(() => undefined);
    return () => {
      actief = false;
    };
  }, []);

  const actieveBronIds = bronnen.map((b) => b.id).filter((id) => !uitgeslotenBronIds.includes(id));

  const syncContext = useCallback(async () => {
    try {
      await cloudClient.ai({
        actie: 'context-sync',
        bronIds: bronnen.map((b) => b.id),
        uitgeslotenBronIds,
        ...(zaakId ? { zaakId } : {}),
      });
      toon?.(tr(lang, 'Робочий контекст ШІ синхронізовано.', 'AI-werkruimtecontext gesynchroniseerd.'));
    } catch (e) {
      setFout(cloudFoutTekst(lang, e));
    }
  }, [bronnen, uitgeslotenBronIds, zaakId, lang, toon]);

  const wisselUitsluiting = (bronId: string) => {
    setUitgeslotenBronIds((oud) => (oud.includes(bronId) ? oud.filter((x) => x !== bronId) : [...oud, bronId]));
  };

  const voerVraagUit = async (opdrachtTekst?: string) => {
    const tekstVraag = (opdrachtTekst ?? vraag).trim();
    if (!tekstVraag) return;
    setBezig(true);
    setFout('');
    setVoorstelStatus('');
    try {
      const r = await cloudClient.ai({
        actie: 'vraag',
        vraag: tekstVraag,
        bronIds: bronnen.map((b) => b.id),
        uitgeslotenBronIds,
        ...(zaakId ? { zaakId } : {}),
        ...(model ? { model } : {}),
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

  const maakAfgeleidBestand = async () => {
    setBezig(true);
    setFout('');
    try {
      const doelNaam = nieuwNaam.trim() || `нотатка-ші-${new Date().toISOString().slice(0, 10)}.md`;
      const r = await cloudClient.ai({
        actie: 'maak-bestand',
        opdracht:
          vraag.trim() ||
          tr(
            lang,
            'Підготуй структурований підсумок та перелік дій на основі вибраних джерел.',
            'Maak een gestructureerde samenvatting en actielijst op basis van de gekozen bronnen.',
          ),
        bronIds: bronnen.map((b) => b.id),
        uitgeslotenBronIds,
        ...(zaakId ? { zaakId } : {}),
        ...(model ? { model } : {}),
        naam: doelNaam,
        taal: lang,
      });
      const gemaaktId = String(r.bestand?.id || r.id || '');
      toon?.(tr(lang, `Створено похідний файл «${doelNaam}» (оригінали не змінено).`, `Afgeleid bestand «${doelNaam}» aangemaakt (originelen ongewijzigd).`));
      if (gemaaktId) onNieuwBestand?.(gemaaktId, doelNaam);
    } catch (e) {
      setFout(cloudFoutTekst(lang, e));
    } finally {
      setBezig(false);
    }
  };

  const stelWijzigingVoor = async () => {
    const eersteId = actieveBronIds[0];
    if (!eersteId || !antwoord.trim()) return;
    setBezig(true);
    setFout('');
    try {
      const r = await cloudClient.ai({
        actie: 'stel-wijziging-voor',
        bestandId: eersteId,
        voorstelTekst: antwoord,
        reden: vraag.trim() || tr(lang, 'Пропозиція оновлення тексту з панелі ШІ', 'Voorstel vanuit het AI-paneel'),
      });
      setVoorstelStatus(
        String(r.voorstelId || r.bevestigingId || 'wacht')
          ? tr(lang, 'Пропозицію передано на ваше явне підтвердження (оригінал не перезаписано).', 'Voorstel klaargezet voor uw uitdrukkelijke bevestiging (origineel ongewijzigd).')
          : '',
      );
    } catch (e) {
      setFout(cloudFoutTekst(lang, e));
    } finally {
      setBezig(false);
    }
  };

  return (
    <aside className='cvn-ai-paneel' data-cvn-ai-paneel='' aria-label={tr(lang, 'Контекстний помічник ШІ', 'Contextuele AI-assistent')}>
      <div className='cvn-ai-paneel-kop'>
        <h3>
          <BrainCircuit aria-hidden='true' />
          {tr(lang, 'Помічник ШІ', 'AI-assistent')}
        </h3>
        <button
          type='button'
          className='cvn-knop is-klein'
          disabled={bezig}
          onClick={() => void syncContext()}
          title={tr(lang, 'Синхронізувати контекст із робочим простором ШІ', 'Context synchroniseren met AI-werkruimte')}
        >
          <RefreshCw aria-hidden='true' />
          {tr(lang, 'Контекст', 'Context')}
        </button>
      </div>

      {fout ? <p className='cvn-melding is-fout' role='alert'>{fout}</p> : null}
      {voorstelStatus ? <p className='cvn-melding is-info' role='status'><Check aria-hidden='true' />{voorstelStatus}</p> : null}

      <label className='cvn-sorteer'>
        <span>{tr(lang, 'Модель:', 'Model:')}</span>
        <select
          value={model}
          onChange={(e) => setModel(e.target.value)}
          aria-label={tr(lang, 'Вибір моделі ШІ', 'AI-model kiezen')}
          data-cvn-ai-model=''
        >
          {modellen.length === 0 ? (
            <option value=''>{tr(lang, 'Стандартна модель простору', 'Standaardmodel van de ruimte')}</option>
          ) : (
            modellen.map((m) => (
              <option key={m.id} value={m.id}>
                {m.naam ? `${m.naam} (${m.id})` : m.id}
              </option>
            ))
          )}
        </select>
      </label>

      <div role='group' aria-label={tr(lang, 'Кошик джерел контексту', 'Mandje met contextbronnen')}>
        <small className='cvn-hint'>
          {tr(
            lang,
            `Активних джерел: ${actieveBronIds.length} із ${bronnen.length}. Вилучені джерела фізично не потрапляють до підказки моделі.`,
            `Actieve bronnen: ${actieveBronIds.length} van ${bronnen.length}. Uitgesloten bronnen gaan fysiek nooit naar het model.`,
          )}
        </small>
        <div className='cvn-ai-bronnen'>
          {bronnen.map((bron) => {
            const uitgesloten = uitgeslotenBronIds.includes(bron.id);
            return (
              <span
                key={bron.id}
                className={`cvn-ai-bron-pil${uitgesloten ? ' is-uitgesloten' : ''}`}
                data-cvn-ai-bron={bron.id}
              >
                {bron.gevoelig ? <ShieldAlert aria-hidden='true' /> : null}
                <span>{bron.naam}</span>
                <button
                  type='button'
                  className='cvn-icoonknop'
                  aria-pressed={uitgesloten}
                  onClick={() => wisselUitsluiting(bron.id)}
                  aria-label={
                    uitgesloten
                      ? tr(lang, `Повернути джерело ${bron.naam}`, `Bron ${bron.naam} weer opnemen`)
                      : tr(lang, `Вилучити джерело ${bron.naam} із підказки ШІ`, `Bron ${bron.naam} uitsluiten uit AI-invoer`)
                  }
                  data-cvn-ai-uitsluiten={bron.id}
                >
                  {uitgesloten ? <Check aria-hidden='true' /> : <X aria-hidden='true' />}
                </button>
              </span>
            );
          })}
        </div>
      </div>

      <div className='cvn-ai-snel' role='group' aria-label={tr(lang, 'Швидкі доручення ШІ', 'Snelle AI-opdrachten')}>
        {SNELLE_VRAGEN.map((sv) => {
          const prompt = lang === 'uk' ? sv.promptUk : sv.promptNl;
          return (
            <button
              key={sv.sleutel}
              type='button'
              className='cvn-knop is-klein'
              disabled={bezig}
              onClick={() => {
                setVraag(prompt);
                void voerVraagUit(prompt);
              }}
              data-cvn-ai-snel={sv.sleutel}
            >
              {tr(lang, sv.uk, sv.nl)}
            </button>
          );
        })}
      </div>

      <div className='cvn-laag-vorm'>
        <label>
          <span>{tr(lang, 'Запитання до вибраних документів', 'Vraag over de gekozen documenten')}</span>
          <textarea
            rows={3}
            value={vraag}
            onChange={(e) => setVraag(e.target.value)}
            placeholder={tr(lang, 'Запитайте про зміст, строки, суми або попросіть проєкт відповіді…', 'Stel een vraag over inhoud, termijnen, bedragen of vraag een conceptantwoord…')}
          />
        </label>
        <div className='cvn-ai-snel'>
          <button
            type='button'
            className='cvn-knop is-hoofd is-klein'
            disabled={bezig || !vraag.trim()}
            onClick={() => void voerVraagUit()}
            data-cvn-ai-vraag=''
          >
            {bezig ? <LoaderCircle className='cvn-draai' aria-hidden='true' /> : <Sparkles aria-hidden='true' />}
            {tr(lang, 'Запитати ШІ', 'Vraag aan AI')}
          </button>
          <input
            value={nieuwNaam}
            onChange={(e) => setNieuwNaam(e.target.value)}
            placeholder={tr(lang, 'Назва нового файла (.md)…', 'Naam nieuw bestand (.md)…')}
            aria-label={tr(lang, 'Назва нового похідного файла', 'Naam van nieuw afgeleid bestand')}
          />
          <button
            type='button'
            className='cvn-knop is-klein'
            disabled={bezig}
            onClick={() => void maakAfgeleidBestand()}
            data-cvn-ai-maak=''
          >
            <FilePlus2 aria-hidden='true' />
            {tr(lang, 'Зберегти як новий файл', 'Opslaan als nieuw bestand')}
          </button>
        </div>
      </div>

      {antwoord ? (
        <section aria-label={tr(lang, 'Відповідь ШІ та процитовані фрагменти', 'AI-antwoord en geciteerde fragmenten')}>
          <pre className='cvn-ai-antwoord'>{antwoord}</pre>
          {actieveBronIds.length > 0 ? (
            <button type='button' className='cvn-knop is-klein' disabled={bezig} onClick={() => void stelWijzigingVoor()}>
              {tr(lang, 'Запропонувати як зміну (через підтвердження)', 'Als wijziging voorstellen (met bevestiging)')}
            </button>
          ) : null}
          {citaten.length > 0 ? (
            <ul className='cvn-ai-citaten' aria-label={tr(lang, 'Цитати з документів', 'Citaten uit documenten')}>
              {citaten.map((c, idx) => (
                <li key={`${c.bronId}-${idx}`} data-cvn-ai-citaat={c.bronId}>
                  <strong>{c.naam || c.bronId}</strong>
                  {c.paginaOfRegel ? ` (${c.paginaOfRegel})` : ''}: {c.fragment}
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      ) : null}
    </aside>
  );
}
