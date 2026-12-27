import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CalendarPlus,
  CheckCircle2,
  Circle,
  Lock,
  Plus,
  RefreshCw,
} from 'lucide-react';
import { useVlag } from '../functievlag-lezen';
import { GekoppeldeMiddelenBalk } from '../ecosysteem/GekoppeldeMiddelenBalk';
import { parseMrUri } from '../../shared/ecosysteem-uri';
import {
  ALLE_TAAK_BRONNEN,
  BRON_LABELS,
  BRON_STATUS_LABELS,
  PRIORITEIT_LABELS,
  STATUS_LABELS,
  TAAK_BRON_MOGELIJKHEDEN,
  veiligTaakMrId,
  type GefedereerdeTaak,
  type TaakBronOverzichtStatus,
  type TaakBronSoort,
  type TaakPrioriteitNorm,
  type TaakStatusNorm,
} from '../../shared/taken-federatie-model';
import {
  haalTakenFederatieOverzicht,
  muteerGefedereerdeTaak,
} from './taken-client';
import '../hub-functioneel-blokken.css';

export interface TakenFederatiePaginaProps {
  lang: 'uk' | 'nl';
  tabContext?: string | null;
}

const TEKST = {
  uk: {
    titel: 'Федерація завдань',
    sub: 'Єдиний список із 8 джерел: Дошка, Памʼять, Нотатки, CRM, Узгодження, GitHub, Календар та NAHADUVANNYA.md.',
    uit: 'Федерацію завдань вимкнено (прапорець taken-federatie-v1).',
    vernieuwen: 'Оновити',
    nieuw: '+ Нове завдання',
    alleBronnen: 'Усі джерела',
    zoekPlaceholder: 'Пошук за назвою, описом, проєктом…',
    toonAfgerond: 'Показувати виконані',
    laden: 'Завантаження завдань…',
    leeg: 'За вибраними фільтрами завдань немає.',
    titelLabel: 'Назва завдання',
    bronLabel: 'Джерело',
    prioriteitLabel: 'Пріоритет',
    opslaan: 'Створити',
    annuleren: 'Скасувати',
    markeerKlaar: 'Виконано',
    heropenen: 'Відкрити знову',
    planAgenda: 'У календар',
    alleenLezen: 'Лише читання',
    sleutelkluis: 'CRM заблоковано (відкрийте Сейф ключів)',
    foutLaden: 'Не вдалося завантажити зведення завдань.',
    gepland: 'Додано в календар.',
  },
  nl: {
    titel: 'Takenfederatie',
    sub: 'Eén overzicht over 8 bronnen: Bord, Geheugen, Notities, CRM, Afstemming, GitHub, Agenda en NAHADUVANNYA.md.',
    uit: 'Takenfederatie staat uit (vlag taken-federatie-v1).',
    vernieuwen: 'Vernieuwen',
    nieuw: '+ Nieuwe taak',
    alleBronnen: 'Alle bronnen',
    zoekPlaceholder: 'Zoeken op titel, omschrijving, project…',
    toonAfgerond: 'Afgeronde tonen',
    laden: 'Taken laden…',
    leeg: 'Geen taken gevonden voor deze filters.',
    titelLabel: 'Taaktitel',
    bronLabel: 'Bron',
    prioriteitLabel: 'Prioriteit',
    opslaan: 'Aanmaken',
    annuleren: 'Annuleren',
    markeerKlaar: 'Afronden',
    heropenen: 'Heropenen',
    planAgenda: 'Inplannen in agenda',
    alleenLezen: 'Alleen lezen',
    sleutelkluis: 'CRM vergrendeld (ontgrendel Sleutelkluis)',
    foutLaden: 'Kon het takenoverzicht niet laden.',
    gepland: 'Ingepland in de agenda.',
  },
} as const;

export default function TakenFederatiePagina({
  lang,
  tabContext,
}: TakenFederatiePaginaProps) {
  const actief = useVlag('taken-federatie-v1', false);
  const t = TEKST[lang === 'nl' ? 'nl' : 'uk'];

  const [items, setItems] = useState<GefedereerdeTaak[]>([]);
  const [bronnenStatus, setBronnenStatus] = useState<TaakBronOverzichtStatus[]>([]);
  const [actieveBron, setActieveBron] = useState<TaakBronSoort | 'alle'>('alle');
  const [zoek, setZoek] = useState('');
  const [inclusiefAfgerond, setInclusiefAfgerond] = useState(true);
  const [laden, setLaden] = useState(false);
  const [fout, setFout] = useState('');
  const [melding, setMelding] = useState('');
  const [geselecteerdeTaak, setGeselecteerdeTaak] = useState<string | null>(null);

  const [nieuwOpen, setNieuwOpen] = useState(false);
  const [nieuwTitel, setNieuwTitel] = useState('');
  const [nieuwBron, setNieuwBron] = useState<TaakBronSoort>('bord');
  const [nieuwPrioriteit, setNieuwPrioriteit] =
    useState<TaakPrioriteitNorm>('normaal');
  const [bezigId, setBezigId] = useState<string | null>(null);

  const herlaad = useCallback(
    async (signal?: AbortSignal) => {
      if (!actief) return;
      setLaden(true);
      setFout('');
      try {
        const res = await haalTakenFederatieOverzicht({
          inclusiefAfgerond,
          tabContext,
          signal,
        });
        if (signal?.aborted) return;
        setItems(res.items);
        setBronnenStatus(res.bronnenStatus);
      } catch {
        if (!signal?.aborted) setFout(t.foutLaden);
      } finally {
        if (!signal?.aborted) setLaden(false);
      }
    },
    [actief, inclusiefAfgerond, tabContext, t.foutLaden],
  );

  useEffect(() => {
    if (!actief) return;
    const ctrl = new AbortController();
    void herlaad(ctrl.signal);
    return () => ctrl.abort();
  }, [actief, herlaad]);

  const zichtbaar = useMemo(() => {
    const q = zoek.trim().toLowerCase();
    return items.filter((it) => {
      if (actieveBron !== 'alle' && it.bron !== actieveBron) return false;
      if (!inclusiefAfgerond && it.status === 'afgerond') return false;
      if (q) {
        const blob = `${it.titel} ${it.beschrijving || ''} ${it.project || ''}`.toLowerCase();
        if (!blob.includes(q)) return false;
      }
      return true;
    });
  }, [items, actieveBron, inclusiefAfgerond, zoek]);

  const wisselStatus = async (taak: GefedereerdeTaak) => {
    const nieuwStatus: TaakStatusNorm =
      taak.status === 'afgerond' ? 'open' : 'afgerond';
    setBezigId(taak.sleutel);
    setMelding('');
    setFout('');
    try {
      const res = await muteerGefedereerdeTaak({
        bron: taak.bron,
        actie: 'status',
        externId: taak.externId,
        status: nieuwStatus,
        verwachteHash: taak.inhoudHash,
        tabContext,
        meta: taak.meta,
      });
      if (!res.ok) {
        setFout(res.error || t.foutLaden);
        return;
      }
      await herlaad();
    } catch (e) {
      setFout(e instanceof Error ? e.message : t.foutLaden);
    } finally {
      setBezigId(null);
    }
  };

  const planInAgenda = async (taak: GefedereerdeTaak) => {
    setBezigId(taak.sleutel);
    setMelding('');
    setFout('');
    try {
      const begin = taak.vervalOp || new Date(Date.now() + 3_600_000).toISOString();
      const einde = new Date(Date.parse(begin) + 3_600_000).toISOString();
      const res = await muteerGefedereerdeTaak({
        bron: taak.bron,
        actie: 'plannen_agenda',
        externId: taak.externId,
        uri: taak.uri,
        titel: taak.titel,
        beschrijving: taak.beschrijving || taak.uri,
        begin,
        einde,
        tabContext,
      });
      if (!res.ok) {
        setFout(res.error || t.foutLaden);
        return;
      }
      setMelding(t.gepland);
    } catch (e) {
      setFout(e instanceof Error ? e.message : t.foutLaden);
    } finally {
      setBezigId(null);
    }
  };

  const maakNieuweTaak = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!nieuwTitel.trim()) return;
    setBezigId('nieuw');
    setFout('');
    try {
      const res = await muteerGefedereerdeTaak({
        bron: nieuwBron,
        actie: 'aanmaken',
        titel: nieuwTitel.trim(),
        prioriteit: nieuwPrioriteit,
        tabContext,
      });
      if (!res.ok) {
        setFout(res.error || t.foutLaden);
        return;
      }
      setNieuwTitel('');
      setNieuwOpen(false);
      await herlaad();
    } catch (e) {
      setFout(e instanceof Error ? e.message : t.foutLaden);
    } finally {
      setBezigId(null);
    }
  };

  if (!actief) {
    return (
      <section className='tf-pagina'>
        <p className='melding melding-info'>{t.uit}</p>
      </section>
    );
  }

  return (
    <section className='tf-pagina' data-pagina='taken-federatie'>
      <header className='kaart tf-kop'>
        <div>
          <h1 className='tf-titel'>{t.titel}</h1>
          <p className='tf-sub'>{t.sub}</p>
        </div>
        <div className='tf-acties'>
          <button
            type='button'
            className='knop knop-secundair'
            onClick={() => void herlaad()}
            disabled={laden}
          >
            <RefreshCw aria-hidden='true' size={16} />
            {t.vernieuwen}
          </button>
          <button
            type='button'
            className='knop knop-primair'
            onClick={() => setNieuwOpen((v) => !v)}
          >
            <Plus aria-hidden='true' size={16} />
            {t.nieuw}
          </button>
        </div>
      </header>

      <div className='tf-bronnen' role='tablist' aria-label={t.bronLabel}>
        <button
          type='button'
          className={`tf-bron-pil ${actieveBron === 'alle' ? 'is-actief' : ''}`}
          onClick={() => setActieveBron('alle')}
        >
          {t.alleBronnen} ({items.length})
        </button>
        {ALLE_TAAK_BRONNEN.map((bron) => {
          const st = bronnenStatus.find((x) => x.bron === bron);
          const waarschuwing = st && st.status !== 'ok';
          return (
            <button
              key={bron}
              type='button'
              className={`tf-bron-pil ${actieveBron === bron ? 'is-actief' : ''} ${waarschuwing ? 'is-waarschuwing' : ''}`}
              onClick={() => setActieveBron(bron)}
              title={
                st
                  ? `${BRON_STATUS_LABELS[st.status][lang]}${st.foutCode ? ` (${st.foutCode})` : ''}`
                  : undefined
              }
            >
              {st?.status === 'sleutelkluis_gesloten' && (
                <Lock aria-hidden='true' size={13} />
              )}
              <span>{BRON_LABELS[bron][lang]}</span>
              <span>({st?.aantal ?? 0})</span>
            </button>
          );
        })}
      </div>

      {bronnenStatus.some((s) => s.status === 'sleutelkluis_gesloten') && (
        <p className='melding melding-warn tf-melding'>
          <Lock aria-hidden='true' size={15} /> {t.sleutelkluis}
        </p>
      )}
      {fout && (
        <p className='melding melding-fout tf-melding' role='alert'>
          {fout}
        </p>
      )}
      {melding && <p className='melding melding-info tf-melding'>{melding}</p>}

      {nieuwOpen && (
        <form className='tf-nieuw-form' onSubmit={maakNieuweTaak}>
          <input
            type='text'
            className='tf-zoek'
            value={nieuwTitel}
            onChange={(e) => setNieuwTitel(e.target.value)}
            placeholder={t.titelLabel}
            aria-label={t.titelLabel}
            required
          />
          <select
            className='tf-zoek'
            value={nieuwBron}
            onChange={(e) => setNieuwBron(e.target.value as TaakBronSoort)}
            aria-label={t.bronLabel}
          >
            {ALLE_TAAK_BRONNEN.filter((b) => TAAK_BRON_MOGELIJKHEDEN[b].kanAanmaken).map(
              (b) => (
                <option key={b} value={b}>
                  {BRON_LABELS[b][lang]}
                </option>
              ),
            )}
          </select>
          <select
            className='tf-zoek'
            value={nieuwPrioriteit}
            onChange={(e) =>
              setNieuwPrioriteit(e.target.value as TaakPrioriteitNorm)
            }
            aria-label={t.prioriteitLabel}
          >
            {(['laag', 'normaal', 'hoog', 'dringend'] as const).map((p) => (
              <option key={p} value={p}>
                {PRIORITEIT_LABELS[p][lang]}
              </option>
            ))}
          </select>
          <button
            type='submit'
            className='knop knop-primair'
            disabled={bezigId === 'nieuw'}
          >
            {t.opslaan}
          </button>
          <button
            type='button'
            className='knop knop-secundair'
            onClick={() => setNieuwOpen(false)}
          >
            {t.annuleren}
          </button>
        </form>
      )}

      <div className='tf-filters'>
        <input
          type='search'
          className='tf-zoek'
          value={zoek}
          onChange={(e) => setZoek(e.target.value)}
          placeholder={t.zoekPlaceholder}
          aria-label={t.zoekPlaceholder}
        />
        <label className='tf-acties'>
          <input
            type='checkbox'
            checked={inclusiefAfgerond}
            onChange={(e) => setInclusiefAfgerond(e.target.checked)}
          />
          <span>{t.toonAfgerond}</span>
        </label>
      </div>

      {laden && items.length === 0 ? (
        <p className='tf-melding'>{t.laden}</p>
      ) : zichtbaar.length === 0 ? (
        <p className='tf-melding'>{t.leeg}</p>
      ) : (
        <div className='tf-lijst'>
          {zichtbaar.map((taak) => {
            const open = geselecteerdeTaak === taak.sleutel;
            const parsedUri = taak.uri ? parseMrUri(taak.uri) : null;
            const dienst =
              parsedUri?.dienst ??
              TAAK_BRON_MOGELIJKHEDEN[taak.bron].standaardDienst;
            const koppelingSoort =
              parsedUri?.soort ??
              (taak.bron === 'nahaduvannya'
                ? 'nahaduvannya'
                : taak.bron === 'notities'
                  ? 'notitie'
                  : taak.bron === 'agenda'
                    ? 'afspraak'
                    : taak.bron === 'github'
                      ? 'issue'
                      : taak.bron === 'crm'
                        ? 'taak'
                        : taak.bron === 'afstemming'
                          ? 'kaart'
                          : 'taak');
            const koppelingId =
              parsedUri?.id ??
              veiligTaakMrId(
                taak.bron === 'notities' && taak.externId.includes('::')
                  ? taak.externId.split('::')[0]
                  : taak.externId,
              );
            return (
              <article key={taak.sleutel} className='tf-rij'>
                <div className='tf-rij-kop'>
                  <span
                    className='tf-rij-titel'
                    onClick={() =>
                      setGeselecteerdeTaak(open ? null : taak.sleutel)
                    }
                  >
                    {taak.titel}
                  </span>
                  <div className='tf-badges'>
                    <span className='tf-badge'>
                      {BRON_LABELS[taak.bron][lang]}
                    </span>
                    <span className='tf-badge'>
                      {STATUS_LABELS[taak.status][lang]}
                    </span>
                    <span className='tf-badge'>
                      {PRIORITEIT_LABELS[taak.prioriteit][lang]}
                    </span>
                    {taak.alleenLezen && (
                      <span className='tf-badge'>{t.alleenLezen}</span>
                    )}
                  </div>
                </div>
                {taak.beschrijving && (
                  <p className='tf-sub'>{taak.beschrijving}</p>
                )}
                <div className='tf-acties'>
                  {!taak.alleenLezen && (
                    <button
                      type='button'
                      className='knop knop-secundair'
                      disabled={bezigId === taak.sleutel}
                      onClick={() => void wisselStatus(taak)}
                    >
                      {taak.status === 'afgerond' ? (
                        <Circle aria-hidden='true' size={15} />
                      ) : (
                        <CheckCircle2 aria-hidden='true' size={15} />
                      )}
                      {taak.status === 'afgerond'
                        ? t.heropenen
                        : t.markeerKlaar}
                    </button>
                  )}
                  {TAAK_BRON_MOGELIJKHEDEN[taak.bron].kanPlannenInAgenda && (
                    <button
                      type='button'
                      className='knop knop-secundair'
                      disabled={bezigId === taak.sleutel}
                      onClick={() => void planInAgenda(taak)}
                    >
                      <CalendarPlus aria-hidden='true' size={15} />
                      {t.planAgenda}
                    </button>
                  )}
                </div>
                {open && (
                  <GekoppeldeMiddelenBalk
                    dienst={dienst}
                    soort={koppelingSoort}
                    id={koppelingId}
                    lang={lang}
                    tabContext={tabContext}
                    compact
                  />
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
