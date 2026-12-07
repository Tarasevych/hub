/**
 * Двомовний (uk + nl) конструктор міжслужбових робочих потоків за прапорцем `ecosysteem-werkstromen-v1`.
 * Містить миттєвий аварійний вимикач (`noodstop`), редактор тригерів/умов/кроків, сухий прогін (dry-run) та журнал виконань.
 *
 * Tweetalige (uk + nl) werkstromenbouwer achter vlag `ecosysteem-werkstromen-v1`.
 */
import { useCallback, useEffect, useState } from 'react';
import { OctagonX, Play, Plus, RefreshCw, ShieldAlert, Trash2, Workflow } from 'lucide-react';
import type { EcosysteemRuimte } from '../../shared/ecosysteem-uri';
import {
  MAX_WERKSTROOM_DIEPTE,
  STANDAARD_WERKSTROOM_PER_UUR,
  WERKSTROOM_ACTIE_CATALOGUS,
  WERKSTROOM_FOUT_TEKST,
  WERKSTROOM_TRIGGER_OPTIES,
  WERKSTROOM_VOORWAARDE_OPERATOR_LABELS,
  type WerkstroomDefinitie,
  type WerkstroomRun,
  type WerkstroomSimulatieUitkomst,
  type WerkstroomStap,
  type WerkstroomVoorwaarde,
  type WerkstroomVoorwaardeOperator,
} from '../../shared/werkstromen-model';
import {
  activeerWerkstroomNoodstop,
  haalWerkstromenOp,
  schakelWerkstroomStatus,
  simuleerWerkstroomVoorbeeld,
  slaWerkstroomOp,
  voerWerkstroomNuUit,
} from './werkstromen-client';

type Tr = (uk: string, nl: string) => string;

export interface WerkstromenBouwerProps {
  tr: Tr;
  ruimte: EcosysteemRuimte;
}

const STANDAARD_STAP = (): WerkstroomStap => {
  const eerste = WERKSTROOM_ACTIE_CATALOGUS[0];
  return {
    id: 'stap-1',
    volgorde: 1,
    afhankelijkVan: [],
    dienst: eerste.dienst,
    actie: eerste.actie,
    scope: eerste.scope,
    titelUk: eerste.uk,
    titelNl: eerste.nl,
    args: {},
  };
};

export default function WerkstromenBouwer({ tr, ruimte }: WerkstromenBouwerProps) {
  const [laden, setLaden] = useState<'klaar' | 'laden' | 'fout'>('laden');
  const [stromen, setStromen] = useState<WerkstroomDefinitie[]>([]);
  const [runs, setRuns] = useState<WerkstroomRun[]>([]);
  const [bezig, setBezig] = useState(false);
  const [melding, setMelding] = useState<{ soort: 'ok' | 'fout'; tekst: string } | null>(null);

  // Редактор потоку / Formulier werkstroom
  const [slug, setSlug] = useState('');
  const [titel, setTitel] = useState('');
  const [doel, setDoel] = useState('');
  const [triggerSoort, setTriggerSoort] = useState<string>(WERKSTROOM_TRIGGER_OPTIES[0].id);
  const [filterSleutel, setFilterSleutel] = useState('');
  const [filterWaarde, setFilterWaarde] = useState('');
  const [voorwaarden, setVoorwaarden] = useState<WerkstroomVoorwaarde[]>([]);
  const [stappen, setStappen] = useState<WerkstroomStap[]>([STANDAARD_STAP()]);
  const [maxPerUur, setMaxPerUur] = useState<number>(STANDAARD_WERKSTROOM_PER_UUR);
  const [simulatiePayloadTekst, setSimulatiePayloadTekst] = useState('{}');
  const [simulatieUitkomst, setSimulatieUitkomst] = useState<WerkstroomSimulatieUitkomst | null>(null);

  const herlaad = useCallback(async () => {
    try {
      const res = await haalWerkstromenOp();
      setStromen(Array.isArray(res?.stromen) ? res.stromen : []);
      setRuns(Array.isArray(res?.runs) ? res.runs : []);
      setLaden('klaar');
    } catch {
      setLaden('fout');
    }
  }, []);

  useEffect(() => {
    void herlaad();
  }, [herlaad, ruimte]);

  const bouwInvoer = (): Partial<WerkstroomDefinitie> => {
    const k = filterSleutel.trim();
    const triggerFilter = k ? { [k]: filterWaarde.trim() } : {};
    return {
      ruimte,
      slug: slug.trim().toLowerCase() || `stroom-${Date.now().toString(36)}`,
      titel: titel.trim(),
      doel: doel.trim(),
      agentSlug: 'claude',
      startVoorwaarde: 'gebeurtenis',
      triggerSoort,
      triggerFilter,
      voorwaarden,
      stappen: stappen.map((s, idx) => ({ ...s, volgorde: idx + 1 })),
      maxPerUur,
    };
  };

  const handleOpslaan = async (e: React.FormEvent) => {
    e.preventDefault();
    setBezig(true);
    setMelding(null);
    try {
      const res = await slaWerkstroomOp(bouwInvoer());
      setMelding({
        soort: 'ok',
        tekst: tr(
          `Робочий потік «${res.werkstroom.titel}» збережено у просторі «${ruimte}».`,
          `Werkstroom «${res.werkstroom.titel}» opgeslagen in ruimte «${ruimte}».`,
        ),
      });
      await herlaad();
    } catch (err: unknown) {
      const data = (err as { response?: { data?: { redenUk?: string; redenNl?: string; error?: string } } })?.response?.data;
      const foutTekst = data?.redenUk || data?.redenNl
        ? tr(data.redenUk ?? data.error ?? '', data.redenNl ?? data.error ?? '')
        : tr('Не вдалося зберегти робочий потік.', 'Opslaan van werkstroom mislukt.');
      setMelding({ soort: 'fout', tekst: foutTekst });
    } finally {
      setBezig(false);
    }
  };

  const handleSimuleren = async () => {
    setBezig(true);
    setMelding(null);
    try {
      let payload: Record<string, unknown> = {};
      try {
        const geparsed = JSON.parse(simulatiePayloadTekst || '{}');
        if (geparsed && typeof geparsed === 'object' && !Array.isArray(geparsed)) {
          payload = geparsed as Record<string, unknown>;
        }
      } catch {
        setMelding({ soort: 'fout', tekst: tr('Невірний формат JSON для тестових даних.', 'Ongeldige JSON voor proefgegevens.') });
        setBezig(false);
        return;
      }
      const uit = await simuleerWerkstroomVoorbeeld(bouwInvoer(), {
        gebeurtenisSoort: triggerSoort,
        bronDienst: 'handmatig',
        payload,
        diepte: 0,
      });
      setSimulatieUitkomst(uit);
    } catch {
      setMelding({ soort: 'fout', tekst: tr('Помилка симуляції потоку.', 'Simulatie van werkstroom mislukt.') });
    } finally {
      setBezig(false);
    }
  };

  const handleNoodstop = async () => {
    setBezig(true);
    setMelding(null);
    try {
      const res = await activeerWerkstroomNoodstop('ui_noodstop');
      setMelding({
        soort: 'ok',
        tekst: tr(
          `Аварійний вимикач активовано: зупинено потоків (${res.aantalGestopteStromen}), скасовано запусків (${res.aantalGeannuleerdeRuns}).`,
          `Noodstop geactiveerd: werkstromen stilgelegd (${res.aantalGestopteStromen}), uitvoeringen geannuleerd (${res.aantalGeannuleerdeRuns}).`,
        ),
      });
      await herlaad();
    } catch {
      setMelding({ soort: 'fout', tekst: tr('Не вдалося активувати аварійний вимикач.', 'Activeren van noodstop mislukt.') });
    } finally {
      setBezig(false);
    }
  };

  const handleSchakel = async (id: string, actie: 'pauzeer' | 'hervat' | 'reset_noodstop') => {
    setBezig(true);
    setMelding(null);
    try {
      await schakelWerkstroomStatus(id, actie);
      await herlaad();
    } catch {
      setMelding({ soort: 'fout', tekst: tr('Не вдалося змінити стан потоку.', 'Statuswijziging mislukt.') });
    } finally {
      setBezig(false);
    }
  };

  const handleNuUitvoeren = async (id: string) => {
    setBezig(true);
    setMelding(null);
    try {
      const res = await voerWerkstroomNuUit(id, { gebeurtenisSoort: triggerSoort, payload: {} });
      setMelding({
        soort: res.ok ? 'ok' : 'fout',
        tekst: res.ok
          ? tr('Робочий потік успішно виконано.', 'Werkstroom succesvol uitgevoerd.')
          : tr('Виконання зупинено захисними правилами.', 'Uitvoering tegengehouden door beveiligingsregels.'),
      });
      await herlaad();
    } catch (err: unknown) {
      const code = (err as { response?: { data?: { error?: string } } })?.response?.data?.error ?? '';
      const bekend = WERKSTROOM_FOUT_TEKST[code];
      setMelding({
        soort: 'fout',
        tekst: bekend ? tr(bekend.uk, bekend.nl) : tr('Виконання потоку відхилено.', 'Uitvoering van werkstroom geweigerd.'),
      });
      await herlaad();
    } finally {
      setBezig(false);
    }
  };

  return (
    <article className='aie-kaart aie-mq-kaart-workflows' data-werkstromen-bouwer='1'>
      <div className='aie-kop-rij'>
        <div>
          <h2>
            <Workflow size={18} aria-hidden='true' />{' '}
            {tr('Конструктор міжслужбових робочих потоків', 'Bouwer voor ecosysteem-werkstromen')}
          </h2>
          <p className='aie-subtekst'>
            {tr(
              `Правило «Коли подія → Якщо умови → То кроки» у межах однієї шухляди («${ruimte}»). Межа глибини ланцюга: ${MAX_WERKSTROOM_DIEPTE}. Критичні замки/тривоги й привілейовані області виключено безумовно.`,
              `Regel «Wanneer gebeurtenis → Als voorwaarden → Dan stappen» binnen één ruimte («${ruimte}»). Ketendieptelimiet: ${MAX_WERKSTROOM_DIEPTE}. Kritieke sloten/alarmen en bevoorrechte scopes zijn onvoorwaardelijk uitgesloten.`,
            )}
          </p>
        </div>
        <div className='aie-knoppen'>
          <span className='aie-ruimte-pil'>{ruimte}</span>
          <button
            type='button'
            className='aie-knop-gevaar'
            data-werkstroom-noodstop='1'
            disabled={bezig}
            onClick={() => void handleNoodstop()}
          >
            <OctagonX size={15} aria-hidden='true' />{' '}
            {tr('Аварійний вимикач (зупинити все)', 'Noodstop (alles stilleggen)')}
          </button>
        </div>
      </div>

      {melding ? (
        <p className={melding.soort === 'ok' ? 'aie-melding-ok' : 'aie-melding-fout'} role='status'>
          {melding.tekst}
        </p>
      ) : null}

      <form className='aie-formulier' onSubmit={(e) => void handleOpslaan(e)}>
        <div className='aie-grid-2'>
          <label className='aie-veld'>
            <span>{tr('Назва потоку', 'Titel van werkstroom')}</span>
            <input
              type='text'
              value={titel}
              onChange={(e) => setTitel(e.target.value)}
              placeholder={tr('Напр., Пошта → Завдання на дошці', 'Bijv. E-mail → Taak op bord')}
              required
            />
          </label>
          <label className='aie-veld'>
            <span>{tr('Код потоку (латиницею)', 'Werkstroomcode (slug)')}</span>
            <input
              type='text'
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
              placeholder='mail-naar-taak'
            />
          </label>
        </div>

        <div className='aie-grid-2'>
          <label className='aie-veld'>
            <span>{tr('Коли надходить подія (тригер)', 'Wanneer gebeurtenis (trigger)')}</span>
            <select value={triggerSoort} onChange={(e) => setTriggerSoort(e.target.value)}>
              {WERKSTROOM_TRIGGER_OPTIES.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {tr(opt.uk, opt.nl)} ({opt.id})
                </option>
              ))}
            </select>
          </label>
          <label className='aie-veld'>
            <span>{tr('Максимум запусків за годину', 'Maximum uitvoeringen per uur')}</span>
            <input
              type='number'
              min={1}
              max={360}
              value={maxPerUur}
              onChange={(e) => setMaxPerUur(Math.max(1, Math.min(360, Number(e.target.value) || 30)))}
            />
          </label>
        </div>

        <div className='aie-grid-2'>
          <label className='aie-veld'>
            <span>{tr('Фільтр поля тригера (необов’язково)', 'Triggerfilter-veld (optioneel)')}</span>
            <input
              type='text'
              value={filterSleutel}
              onChange={(e) => setFilterSleutel(e.target.value)}
              placeholder='prioriteit'
            />
          </label>
          <label className='aie-veld'>
            <span>{tr('Очікуване значення фільтра', 'Verwachte filterwaarde')}</span>
            <input
              type='text'
              value={filterWaarde}
              onChange={(e) => setFilterWaarde(e.target.value)}
              placeholder='hoog'
            />
          </label>
        </div>

        <label className='aie-veld'>
          <span>{tr('Опис призначення', 'Doel en toelichting')}</span>
          <input
            type='text'
            value={doel}
            onChange={(e) => setDoel(e.target.value)}
            placeholder={tr('Коротко поясніть очікуваний результат потоку', 'Beschrijf kort het verwachte resultaat')}
          />
        </label>

        {/* Умови (Якщо) / Voorwaarden */}
        <div className='aie-item'>
          <div className='aie-item-kop'>
            <strong>{tr('Якщо виконуються умови', 'Als voorwaarden gelden')}</strong>
            <button
              type='button'
              className='aie-knop-tweede'
              onClick={() => setVoorwaarden((prev) => [...prev, { veld: 'payload.prioriteit', operator: 'gelijk', waarde: 'hoog' }])}
            >
              <Plus size={14} aria-hidden='true' /> {tr('Додати умову', 'Voorwaarde toevoegen')}
            </button>
          </div>
          {voorwaarden.length === 0 ? (
            <p className='aie-subtekst'>
              {tr('Без додаткових умов потік спрацьовує на кожну відповідну подію.', 'Zonder extra voorwaarden reageert de werkstroom op elke passende gebeurtenis.')}
            </p>
          ) : (
            <ul className='aie-lijst'>
              {voorwaarden.map((vw, idx) => (
                <li key={idx} className='aie-grid-3'>
                  <input
                    type='text'
                    value={vw.veld}
                    aria-label={tr('Поле події', 'Gebeurtenisveld')}
                    onChange={(e) => {
                      const val = e.target.value;
                      setVoorwaarden((prev) => prev.map((x, i) => (i === idx ? { ...x, veld: val } : x)));
                    }}
                  />
                  <select
                    value={vw.operator}
                    aria-label={tr('Оператор порівняння', 'Vergelijkingsoperator')}
                    onChange={(e) => {
                      const op = e.target.value as WerkstroomVoorwaardeOperator;
                      setVoorwaarden((prev) => prev.map((x, i) => (i === idx ? { ...x, operator: op } : x)));
                    }}
                  >
                    {(Object.keys(WERKSTROOM_VOORWAARDE_OPERATOR_LABELS) as WerkstroomVoorwaardeOperator[]).map((op) => (
                      <option key={op} value={op}>
                        {tr(WERKSTROOM_VOORWAARDE_OPERATOR_LABELS[op].uk, WERKSTROOM_VOORWAARDE_OPERATOR_LABELS[op].nl)}
                      </option>
                    ))}
                  </select>
                  <div className='aie-knoppen'>
                    <input
                      type='text'
                      value={vw.waarde}
                      aria-label={tr('Значення умови', 'Voorwaardewaarde')}
                      onChange={(e) => {
                        const val = e.target.value;
                        setVoorwaarden((prev) => prev.map((x, i) => (i === idx ? { ...x, waarde: val } : x)));
                      }}
                    />
                    <button
                      type='button'
                      className='aie-knop-gevaar'
                      aria-label={tr('Вилучити умову', 'Voorwaarde verwijderen')}
                      onClick={() => setVoorwaarden((prev) => prev.filter((_, i) => i !== idx))}
                    >
                      <Trash2 size={14} aria-hidden='true' />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Кроки (То) / Stappen */}
        <div className='aie-item'>
          <div className='aie-item-kop'>
            <strong>{tr('То виконати кроки', 'Dan stappen uitvoeren')}</strong>
            <button
              type='button'
              className='aie-knop-tweede'
              onClick={() =>
                setStappen((prev) => {
                  const opt = WERKSTROOM_ACTIE_CATALOGUS[prev.length % WERKSTROOM_ACTIE_CATALOGUS.length];
                  return [
                    ...prev,
                    {
                      id: `stap-${prev.length + 1}`,
                      volgorde: prev.length + 1,
                      afhankelijkVan: prev.length > 0 ? [prev[prev.length - 1].id] : [],
                      dienst: opt.dienst,
                      actie: opt.actie,
                      scope: opt.scope,
                      titelUk: opt.uk,
                      titelNl: opt.nl,
                      args: {},
                    },
                  ];
                })
              }
            >
              <Plus size={14} aria-hidden='true' /> {tr('Додати крок', 'Stap toevoegen')}
            </button>
          </div>
          <ul className='aie-lijst'>
            {stappen.map((st, idx) => (
              <li key={st.id} className='aie-item'>
                <div className='aie-item-kop'>
                  <span className='aie-badge'>#{idx + 1} · {st.id}</span>
                  {stappen.length > 1 ? (
                    <button
                      type='button'
                      className='aie-knop-gevaar'
                      onClick={() => setStappen((prev) => prev.filter((_, i) => i !== idx))}
                    >
                      <Trash2 size={14} aria-hidden='true' /> {tr('Прибрати', 'Verwijderen')}
                    </button>
                  ) : null}
                </div>
                <label className='aie-veld'>
                  <span>{tr('Дія служби', 'Dienstactie')}</span>
                  <select
                    value={st.actie}
                    onChange={(e) => {
                      const gekozen = WERKSTROOM_ACTIE_CATALOGUS.find((c) => c.actie === e.target.value);
                      setStappen((prev) =>
                        prev.map((x, i) =>
                          i === idx
                            ? {
                                ...x,
                                actie: gekozen?.actie ?? e.target.value,
                                dienst: gekozen?.dienst ?? x.dienst,
                                scope: gekozen?.scope,
                                titelUk: gekozen?.uk ?? x.titelUk,
                                titelNl: gekozen?.nl ?? x.titelNl,
                              }
                            : x,
                        ),
                      );
                    }}
                  >
                    {WERKSTROOM_ACTIE_CATALOGUS.map((c) => (
                      <option key={c.actie} value={c.actie}>
                        [{c.dienst}] {tr(c.uk, c.nl)}
                      </option>
                    ))}
                  </select>
                </label>
              </li>
            ))}
          </ul>
        </div>

        {/* Сухий прогін / Dry-run */}
        <label className='aie-veld'>
          <span>{tr('Тестові дані події для попередньої перевірки (JSON)', 'Proefgegevens voor simulatie (JSON)')}</span>
          <textarea
            value={simulatiePayloadTekst}
            onChange={(e) => setSimulatiePayloadTekst(e.target.value)}
          />
        </label>

        <div className='aie-knoppen'>
          <button type='submit' className='aie-knop-hoofd' disabled={bezig}>
            {tr('Зберегти робочий потік', 'Werkstroom opslaan')}
          </button>
          <button
            type='button'
            className='aie-knop-tweede'
            data-werkstroom-simuleer='1'
            disabled={bezig}
            onClick={() => void handleSimuleren()}
          >
            <Play size={14} aria-hidden='true' /> {tr('Перевірити без запуску (сухий прогін)', 'Voorbeeld simuleren (proefuitvoering)')}
          </button>
          <button type='button' className='aie-knop-tweede' disabled={bezig} onClick={() => void herlaad()}>
            <RefreshCw size={14} aria-hidden='true' /> {tr('Оновити список', 'Lijst vernieuwen')}
          </button>
        </div>
      </form>

      {simulatieUitkomst ? (
        <div className='aie-item' data-werkstroom-simulatie-uitkomst='1'>
          <div className='aie-item-kop'>
            <strong>{tr('Результат попередньої перевірки', 'Uitkomst van simulatie')}</strong>
            <span className='aie-badge'>
              {simulatieUitkomst.zouUitvoeren
                ? tr('Виконається', 'Wordt uitgevoerd')
                : tr('Зупинено або пропущено', 'Tegengehouden of overgeslagen')}
            </span>
          </div>
          <p className='aie-subtekst'>{tr(simulatieUitkomst.redenUk, simulatieUitkomst.redenNl)}</p>
        </div>
      ) : null}

      {/* Збережені потоки / Opgeslagen werkstromen */}
      <div className='aie-item'>
        <div className='aie-item-kop'>
          <h3>{tr('Активні та збережені потоки', 'Actieve en opgeslagen werkstromen')}</h3>
          <span className='aie-badge'>{stromen.length}</span>
        </div>
        {laden === 'laden' ? (
          <p className='aie-subtekst'>{tr('Завантаження потоків…', 'Werkstromen laden…')}</p>
        ) : stromen.length === 0 ? (
          <p className='aie-subtekst'>
            {tr('У цій шухляді ще немає збережених міжслужбових потоків.', 'Er zijn nog geen opgeslagen ecosysteem-werkstromen in deze ruimte.')}
          </p>
        ) : (
          <ul className='aie-lijst'>
            {stromen.map((s) => (
              <li key={s.id ?? s.slug} className='aie-item'>
                <div className='aie-item-kop'>
                  <div>
                    <strong>{s.titel}</strong>{' '}
                    <span className='aie-subtekst'>({s.slug})</span>
                  </div>
                  <div className='aie-badges'>
                    <span className='aie-badge'>{s.triggerSoort || s.startVoorwaarde}</span>
                    <span className='aie-badge'>
                      {s.noodstop
                        ? tr('Аварійна зупинка', 'Noodstop actief')
                        : s.status === 'actief'
                          ? tr('Активний', 'Actief')
                          : tr('Призупинений', 'Gepauzeerd')}
                    </span>
                    <span className='aie-badge'>{tr(`${s.maxPerUur}/год`, `${s.maxPerUur}/uur`)}</span>
                  </div>
                </div>
                <div className='aie-knoppen'>
                  {s.id ? (
                    <>
                      <button
                        type='button'
                        className='aie-knop-tweede'
                        disabled={bezig || s.noodstop || s.status !== 'actief'}
                        onClick={() => void handleNuUitvoeren(s.id!)}
                      >
                        <Play size={14} aria-hidden='true' /> {tr('Запустити зараз', 'Nu uitvoeren')}
                      </button>
                      {s.noodstop ? (
                        <button
                          type='button'
                          className='aie-knop-tweede'
                          disabled={bezig}
                          onClick={() => void handleSchakel(s.id!, 'reset_noodstop')}
                        >
                          {tr('Зняти аварійну зупинку', 'Noodstop opheffen')}
                        </button>
                      ) : s.status === 'actief' ? (
                        <button
                          type='button'
                          className='aie-knop-tweede'
                          disabled={bezig}
                          onClick={() => void handleSchakel(s.id!, 'pauzeer')}
                        >
                          {tr('Призупинити', 'Pauzeren')}
                        </button>
                      ) : (
                        <button
                          type='button'
                          className='aie-knop-tweede'
                          disabled={bezig}
                          onClick={() => void handleSchakel(s.id!, 'hervat')}
                        >
                          {tr('Увімкнути', 'Hervatten')}
                        </button>
                      )}
                    </>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Журнал виконань / Uitvoeringslog */}
      <div className='aie-item'>
        <div className='aie-item-kop'>
          <h3>
            <ShieldAlert size={16} aria-hidden='true' />{' '}
            {tr('Журнал виконань та блокувань', 'Uitvoeringslog en blokkades')}
          </h3>
          <span className='aie-badge'>{runs.length}</span>
        </div>
        {runs.length === 0 ? (
          <p className='aie-subtekst'>
            {tr('Запусків робочих потоків у цьому просторі ще не було.', 'Er zijn nog geen werkstroom-uitvoeringen in deze ruimte.')}
          </p>
        ) : (
          <ul className='aie-lijst'>
            {runs.map((r) => {
              const bekendeFout = r.foutCode ? WERKSTROOM_FOUT_TEKST[r.foutCode] : undefined;
              return (
                <li key={r.id} className='aie-item'>
                  <div className='aie-item-kop'>
                    <strong>{r.gestartDoor} · {tr('глибина', 'diepte')} {r.diepte}</strong>
                    <div className='aie-badges'>
                      <span className='aie-badge'>{r.status}</span>
                      {r.foutCode ? <span className='aie-badge'>{r.foutCode}</span> : null}
                    </div>
                  </div>
                  {bekendeFout ? (
                    <p className='aie-subtekst'>{tr(bekendeFout.uk, bekendeFout.nl)}</p>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </article>
  );
}
