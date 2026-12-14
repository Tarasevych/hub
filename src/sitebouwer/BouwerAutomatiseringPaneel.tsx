import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AUTOMATISERING_ACTIES,
  AUTOMATISERING_KNOOP_SOORTEN,
  AUTOMATISERING_TRIGGERS,
  standaardAutomatiseringVoorSite,
  valideerAutomatiseringDag,
  type AutomatiseringActieSoort,
  type AutomatiseringKnoop,
  type AutomatiseringKnoopSoort,
  type AutomatiseringRun,
  type AutomatiseringRunStatus,
  type AutomatiseringTriggerSoort,
  type AutomatiseringVerbinding,
  type SiteAutomatisering,
} from '../../shared/sitebouwer-automatisering';
import { maakId, type BouwerTaal } from '../../shared/sitebouwer-model';
import { api } from '../platform/client';

export interface BouwerAutomatiseringPaneelProps {
  siteId: string;
  taal: BouwerTaal;
  tabContext: 'web' | 'desktop';
  onStatus?: (tekst: string) => void;
}

const TXT = {
  uk: {
    titel: 'Автоматизація (візуальний DAG)',
    ondertitel: 'Тригери, умови, затримки та інтеграції з CRM, Поштою, Календарем, Задачами й вебхуками.',
    tabOntwerper: 'Конструктор DAG',
    tabRuns: 'Журнал запусків',
    nieuw: 'Нова автоматизація',
    sjabloon: 'Стартовий шаблон',
    opslaan: 'Зберегти DAG',
    verwijderen: 'Видалити',
    testRun: 'Тестовий запуск',
    verversen: 'Оновити',
    naam: 'Назва автоматизації',
    trigger: 'Подія-тригер',
    actief: 'Увімкнено',
    knopenTitel: 'Вузли графу',
    verwijderKnoop: 'Видалити вузол',
    verbindingenTitel: 'Зв’язки (ребра DAG)',
    vanKnoop: 'Від вузла',
    naarKnoop: 'До вузла',
    takLabel: 'Гілка',
    voegVerbinding: '+ Додати зв’зок',
    knoopConfig: 'Налаштування вибраного вузла',
    knoopSoort: 'Тип вузла',
    knoopLabel: 'Підпис вузла',
    voorwaardeVeld: 'Поле контексту',
    voorwaardeOp: 'Оператор',
    voorwaardeWaarde: 'Значення',
    vertragingMin: 'Затримка (хвилин)',
    actieSoort: 'Дія в екосистемі',
    webhookUrl: 'HTTPS Webhook URL (тільки публічний)',
    actieOnderwerp: 'Тема / Заголовок',
    actieBericht: 'Текст / Примітка',
    dagOk: 'DAG валідний (без циклів)',
    dagFout: 'Помилка DAG',
    leeg: 'Ще немає автоматизацій. Створіть нову або додайте стартовий шаблон.',
    runsLeeg: 'Запусків поки не було.',
    opgeslagen: 'Автоматизацію збережено.',
    verwijderd: 'Автоматизацію видалено.',
    gestart: 'Запуск виконано.',
    takVolgende: 'далі',
    takJa: 'так',
    takNee: 'ні',
    statusLabels: {
      wachtend: 'Очікує (таймер)',
      bezig: 'Виконується',
      voltooid: 'Завершено',
      mislukt: 'Помилка',
      geannuleerd: 'Скасовано',
    } as Record<AutomatiseringRunStatus, string>,
  },
  nl: {
    titel: 'Automatisering (visuele DAG)',
    ondertitel: 'Triggers, voorwaarden, vertragingen en koppelingen met CRM, Mail, Agenda, Taken en webhooks.',
    tabOntwerper: 'DAG-ontwerper',
    tabRuns: 'Uitvoeringslogboek',
    nieuw: 'Nieuwe automatisering',
    sjabloon: 'Startersjabloon',
    opslaan: 'DAG opslaan',
    verwijderen: 'Verwijderen',
    testRun: 'Testuitvoering',
    verversen: 'Vernieuwen',
    naam: 'Naam automatisering',
    trigger: 'Triggergebeurtenis',
    actief: 'Ingeschakeld',
    knopenTitel: 'Graafknopen',
    verwijderKnoop: 'Knoop verwijderen',
    verbindingenTitel: 'Verbindingen (DAG-randen)',
    vanKnoop: 'Van knoop',
    naarKnoop: 'Naar knoop',
    takLabel: 'Tak',
    voegVerbinding: '+ Verbinding toevoegen',
    knoopConfig: 'Geselecteerde knoop configureren',
    knoopSoort: 'Knooptype',
    knoopLabel: 'Knooplabel',
    voorwaardeVeld: 'Contextveld',
    voorwaardeOp: 'Operator',
    voorwaardeWaarde: 'Waarde',
    vertragingMin: 'Vertraging (minuten)',
    actieSoort: 'Ecosysteemactie',
    webhookUrl: 'HTTPS Webhook URL (alleen publiek)',
    actieOnderwerp: 'Onderwerp / Titel',
    actieBericht: 'Bericht / Notitie',
    dagOk: 'DAG geldig (acyklisch)',
    dagFout: 'DAG-fout',
    leeg: 'Nog geen automatiseringen. Maak er een aan of start vanuit het sjabloon.',
    runsLeeg: 'Nog geen uitvoeringen geregistreerd.',
    opgeslagen: 'Automatisering opgeslagen.',
    verwijderd: 'Automatisering verwijderd.',
    gestart: 'Uitvoering voltooid.',
    takVolgende: 'volgende',
    takJa: 'ja',
    takNee: 'nee',
    statusLabels: {
      wachtend: 'Wachtend (vertraging)',
      bezig: 'Bezig',
      voltooid: 'Voltooid',
      mislukt: 'Mislukt',
      geannuleerd: 'Geannuleerd',
    } as Record<AutomatiseringRunStatus, string>,
  },
} as const;

const KNOOP_SOORT_LABELS: Record<AutomatiseringKnoopSoort, { uk: string; nl: string }> = {
  trigger: { uk: 'Тригер', nl: 'Trigger' },
  voorwaarde: { uk: 'Умова', nl: 'Voorwaarde' },
  vertraging: { uk: 'Затримка', nl: 'Vertraging' },
  actie: { uk: 'Дія', nl: 'Actie' },
};

const KNOOP_W = 160;
const KNOOP_H = 56;

export const BouwerAutomatiseringPaneel: React.FC<BouwerAutomatiseringPaneelProps> = ({
  siteId,
  taal,
  tabContext,
  onStatus,
}) => {
  const t = TXT[taal];
  const [tab, setTab] = useState<'ontwerper' | 'runs'>('ontwerper');
  const [lijst, setLijst] = useState<SiteAutomatisering[]>([]);
  const [runs, setRuns] = useState<AutomatiseringRun[]>([]);
  const [actieveId, setActieveId] = useState<string>('');
  const [geselecteerdeKnoopId, setGeselecteerdeKnoopId] = useState<string>('');
  const [nieuweVan, setNieuweVan] = useState<string>('');
  const [nieuweNaar, setNieuweNaar] = useState<string>('');
  const [nieuweTak, setNieuweTak] = useState<'volgende' | 'ja' | 'nee'>('volgende');
  const [bezig, setBezig] = useState<boolean>(false);
  const [fout, setFout] = useState<string>('');

  const post = useCallback(
    async <T,>(pad: string, lichaam: Record<string, unknown> = {}): Promise<T> => {
      const res = await api.post(pad, { ...lichaam, service: 'hub', tabContext, siteId });
      return (res.data ?? {}) as T;
    },
    [siteId, tabContext],
  );

  const laad = useCallback(async () => {
    setBezig(true);
    setFout('');
    try {
      const res = await post<{
        ok: boolean;
        automatiseringen?: SiteAutomatisering[];
        runs?: AutomatiseringRun[];
      }>('/api/owner/sitebouwer/automatisering/overzicht');
      const items = Array.isArray(res.automatiseringen) ? res.automatiseringen : [];
      setLijst(items);
      setRuns(Array.isArray(res.runs) ? res.runs : []);
      if (items.length > 0 && !items.some((a) => a.id === actieveId)) {
        setActieveId(items[0].id);
        if (items[0].knopen.length > 0) setGeselecteerdeKnoopId(items[0].knopen[0].id);
      }
    } catch (err) {
      setFout(err instanceof Error ? err.message : String(err));
    } finally {
      setBezig(false);
    }
  }, [actieveId, post]);

  useEffect(() => {
    void laad();
  }, [laad]);

  const actief = useMemo(
    () => lijst.find((a) => a.id === actieveId) || lijst[0] || null,
    [actieveId, lijst],
  );

  const dagValidatie = useMemo(() => {
    if (!actief) return { ok: true, volgorde: [], fouten: [] as string[] };
    return valideerAutomatiseringDag(actief.knopen, actief.verbindingen);
  }, [actief]);

  const updateActief = (mutator: (cur: SiteAutomatisering) => SiteAutomatisering) => {
    if (!actief) return;
    setLijst((prev) => prev.map((item) => (item.id === actief.id ? mutator(item) : item)));
  };

  const maakNieuwe = (vanSjabloon: boolean) => {
    const basis = vanSjabloon
      ? standaardAutomatiseringVoorSite(siteId, taal)
      : {
          siteId,
          sleutel: maakId('flow'),
          titel: taal === 'uk' ? 'Новий потік' : 'Nieuwe stroom',
          omschrijving: '',
          actief: true,
          versie: 1,
          triggerSoort: 'formulier.ingezonden' as AutomatiseringTriggerSoort,
          triggerConfig: {},
          knopen: [
            {
              id: maakId('kn'),
              soort: 'trigger' as AutomatiseringKnoopSoort,
              label: AUTOMATISERING_TRIGGERS[0][taal],
              x: 40,
              y: 60,
              config: { triggerSoort: 'formulier.ingezonden' },
            },
          ],
          verbindingen: [],
        };
    const nieuwItem: SiteAutomatisering = { id: maakId('auto'), ...basis };
    setLijst((prev) => [nieuwItem, ...prev]);
    setActieveId(nieuwItem.id);
    if (nieuwItem.knopen.length > 0) setGeselecteerdeKnoopId(nieuwItem.knopen[0].id);
  };

  const slaOp = async () => {
    if (!actief) return;
    if (!dagValidatie.ok) {
      setFout(dagValidatie.fout || t.dagFout);
      return;
    }
    setBezig(true);
    setFout('');
    try {
      const res = await post<{ ok: boolean; automatisering?: SiteAutomatisering }>(
        '/api/owner/sitebouwer/automatisering/opslaan',
        {
          id: actief.id.startsWith('auto_') ? undefined : actief.id,
          sleutel: actief.sleutel,
          titel: actief.titel,
          omschrijving: actief.omschrijving,
          triggerSoort: actief.triggerSoort,
          triggerConfig: actief.triggerConfig,
          knopen: actief.knopen,
          verbindingen: actief.verbindingen,
          actief: actief.actief,
        },
      );
      if (res.automatisering) {
        const opgeslagen = res.automatisering;
        setLijst((prev) =>
          prev.map((a) => (a.id === actief.id || a.id === opgeslagen.id ? opgeslagen : a)),
        );
        setActieveId(opgeslagen.id);
      }
      onStatus?.(t.opgeslagen);
    } catch (err) {
      setFout(err instanceof Error ? err.message : String(err));
    } finally {
      setBezig(false);
    }
  };

  const verwijderActief = async () => {
    if (!actief) return;
    setBezig(true);
    setFout('');
    try {
      if (!actief.id.startsWith('auto_')) {
        await post('/api/owner/sitebouwer/automatisering/verwijderen', { id: actief.id });
      }
      const over = lijst.filter((a) => a.id !== actief.id);
      setLijst(over);
      setActieveId(over[0]?.id || '');
      onStatus?.(t.verwijderd);
    } catch (err) {
      setFout(err instanceof Error ? err.message : String(err));
    } finally {
      setBezig(false);
    }
  };

  const voerTestUit = async () => {
    if (!actief) return;
    setBezig(true);
    setFout('');
    try {
      const res = await post<{ ok: boolean; runs?: AutomatiseringRun[] }>(
        '/api/owner/sitebouwer/automatisering/uitvoeren',
        {
          id: actief.id,
          triggerSoort: actief.triggerSoort,
          context: {
            bron: 'test',
            naam: 'Test Bezoeker',
            email: 'test@example.com',
            bedrag: 120,
          },
        },
      );
      if (Array.isArray(res.runs)) {
        setRuns((prev) => [...(res.runs || []), ...prev]);
      } else {
        await laad();
      }
      setTab('runs');
      onStatus?.(t.gestart);
    } catch (err) {
      setFout(err instanceof Error ? err.message : String(err));
    } finally {
      setBezig(false);
    }
  };

  const voegKnoopToe = (soort: AutomatiseringKnoopSoort) => {
    if (!actief) return;
    const idx = actief.knopen.length;
    const nieuweKnoop: AutomatiseringKnoop = {
      id: maakId('kn'),
      soort,
      label: KNOOP_SOORT_LABELS[soort][taal] + ' ' + String(idx + 1),
      ...(soort === 'actie' ? { actieSoort: 'melding.sturen' as AutomatiseringActieSoort } : {}),
      x: 40 + (idx % 4) * 190,
      y: 60 + Math.floor(idx / 4) * 110,
      config:
        soort === 'voorwaarde'
          ? { veld: 'bron', op: 'eq', waarde: 'test' }
          : soort === 'vertraging'
            ? { minuten: 15 }
            : soort === 'actie'
              ? { actieSoort: 'melding.sturen', onderwerp: 'Sitebouwer', bericht: 'Test' }
              : { triggerSoort: actief.triggerSoort },
    };
    updateActief((cur) => ({
      ...cur,
      knopen: [...cur.knopen, nieuweKnoop],
    }));
    setGeselecteerdeKnoopId(nieuweKnoop.id);
  };

  const verwijderKnoop = (knoopId: string) => {
    if (!actief) return;
    updateActief((cur) => ({
      ...cur,
      knopen: cur.knopen.filter((k) => k.id !== knoopId),
      verbindingen: cur.verbindingen.filter((v) => v.vanKnoopId !== knoopId && v.naarKnoopId !== knoopId),
    }));
    if (geselecteerdeKnoopId === knoopId) setGeselecteerdeKnoopId('');
  };

  const voegVerbindingToe = () => {
    if (!actief || !nieuweVan || !nieuweNaar || nieuweVan === nieuweNaar) return;
    const alAanwezig = actief.verbindingen.some(
      (v) => v.vanKnoopId === nieuweVan && v.naarKnoopId === nieuweNaar && (v.tak || 'volgende') === nieuweTak,
    );
    if (alAanwezig) return;
    const verbinding: AutomatiseringVerbinding = {
      id: maakId('vb'),
      vanKnoopId: nieuweVan,
      naarKnoopId: nieuweNaar,
      tak: nieuweTak,
    };
    updateActief((cur) => ({
      ...cur,
      verbindingen: [...cur.verbindingen, verbinding],
    }));
  };

  const geselecteerdeKnoop = useMemo(
    () => actief?.knopen.find((k) => k.id === geselecteerdeKnoopId) || null,
    [actief, geselecteerdeKnoopId],
  );

  const canvasBreedte = useMemo(() => {
    if (!actief || actief.knopen.length === 0) return 760;
    const maxX = actief.knopen.reduce((acc, k) => Math.max(acc, (k.x || 0) + KNOOP_W + 40), 760);
    return Math.max(760, maxX);
  }, [actief]);

  const canvasHoogte = useMemo(() => {
    if (!actief || actief.knopen.length === 0) return 260;
    const maxY = actief.knopen.reduce((acc, k) => Math.max(acc, (k.y || 0) + KNOOP_H + 40), 260);
    return Math.max(260, maxY);
  }, [actief]);

  return (
    <div className='sb-beheer'>
      <div className='sb-beheer-kop'>
        <div>
          <h3>{t.titel}</h3>
          <p className='sb-muted'>{t.ondertitel}</p>
        </div>
        <div className='sb-nieuw-acties'>
          <button type='button' className='sb-actie-btn' onClick={() => maakNieuwe(true)} disabled={bezig}>
            {t.sjabloon}
          </button>
          <button type='button' className='sb-actie-btn' onClick={() => maakNieuwe(false)} disabled={bezig}>
            {t.nieuw}
          </button>
          <button type='button' className='sb-actie-btn' onClick={() => void laad()} disabled={bezig}>
            {t.verversen}
          </button>
        </div>
      </div>

      {fout && <div className='sb-fout-strook'>{fout}</div>}

      <div className='sb-insp-tabs'>
        <button
          type='button'
          className={tab === 'ontwerper' ? 'sb-actie-btn is-actief' : 'sb-actie-btn'}
          onClick={() => setTab('ontwerper')}
        >
          {t.tabOntwerper}
        </button>
        <button
          type='button'
          className={tab === 'runs' ? 'sb-actie-btn is-actief' : 'sb-actie-btn'}
          onClick={() => setTab('runs')}
        >
          {t.tabRuns} ({runs.length})
        </button>
      </div>

      {tab === 'ontwerper' && (
        <div className='sb-insp-veldengroep'>
          {lijst.length === 0 ? (
            <div className='sb-leeg-kaart'>{t.leeg}</div>
          ) : (
            <>
              <div className='sb-nieuw-acties'>
                {lijst.map((item) => (
                  <button
                    key={item.id}
                    type='button'
                    className={item.id === actief?.id ? 'sb-actie-btn is-actief' : 'sb-actie-btn'}
                    onClick={() => {
                      setActieveId(item.id);
                      if (item.knopen.length > 0) setGeselecteerdeKnoopId(item.knopen[0].id);
                    }}
                  >
                    {item.titel}
                  </button>
                ))}
              </div>

              {actief && (
                <div className='sb-nieuw-kaart'>
                  <div className='sb-insp-grid2'>
                    <label className='sb-veld'>
                      <span>{t.naam}</span>
                      <input
                        type='text'
                        value={actief.titel}
                        onChange={(e) => updateActief((cur) => ({ ...cur, titel: e.target.value }))}
                      />
                    </label>
                    <label className='sb-veld'>
                      <span>{t.trigger}</span>
                      <select
                        className='sb-actie-select'
                        value={actief.triggerSoort}
                        onChange={(e) =>
                          updateActief((cur) => ({
                            ...cur,
                            triggerSoort: e.target.value as AutomatiseringTriggerSoort,
                          }))
                        }
                      >
                        {AUTOMATISERING_TRIGGERS.map((tr) => (
                          <option key={tr.id} value={tr.id}>
                            {tr[taal]}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <div className='sb-actiebalk'>
                    <label className='sb-check'>
                      <input
                        type='checkbox'
                        checked={actief.actief}
                        onChange={(e) => updateActief((cur) => ({ ...cur, actief: e.target.checked }))}
                      />
                      <span>{t.actief}</span>
                    </label>
                    <span className='sb-status-pil'>
                      {dagValidatie.ok ? t.dagOk : `${t.dagFout}: ${dagValidatie.fout || ''}`}
                    </span>
                    <button
                      type='button'
                      className='sb-actie-btn'
                      onClick={() => void slaOp()}
                      disabled={bezig || !dagValidatie.ok}
                    >
                      {t.opslaan}
                    </button>
                    <button type='button' className='sb-actie-btn' onClick={() => void voerTestUit()} disabled={bezig}>
                      {t.testRun}
                    </button>
                    <button type='button' className='sb-actie-btn' onClick={() => void verwijderActief()} disabled={bezig}>
                      {t.verwijderen}
                    </button>
                  </div>

                  <div className='sb-actiebalk'>
                    <strong>{t.knopenTitel}:</strong>
                    {AUTOMATISERING_KNOOP_SOORTEN.map((soort) => (
                      <button
                        key={soort}
                        type='button'
                        className='sb-actie-btn'
                        onClick={() => voegKnoopToe(soort)}
                      >
                        + {KNOOP_SOORT_LABELS[soort][taal]}
                      </button>
                    ))}
                  </div>

                  <div style={{ overflowX: 'auto', border: '1px solid var(--line)', borderRadius: 10, padding: 8 }}>
                    <svg
                      width={canvasBreedte}
                      height={canvasHoogte}
                      viewBox={`0 0 ${canvasBreedte} ${canvasHoogte}`}
                      role='img'
                      aria-label={t.titel}
                    >
                      {actief.verbindingen.map((v) => {
                        const van = actief.knopen.find((k) => k.id === v.vanKnoopId);
                        const naar = actief.knopen.find((k) => k.id === v.naarKnoopId);
                        if (!van || !naar) return null;
                        const x1 = (van.x || 0) + KNOOP_W;
                        const y1 = (van.y || 0) + KNOOP_H / 2;
                        const x2 = naar.x || 0;
                        const y2 = (naar.y || 0) + KNOOP_H / 2;
                        const mx = Math.round((x1 + x2) / 2);
                        const my = Math.round((y1 + y2) / 2) - 6;
                        return (
                          <g key={v.id}>
                            <line x1={x1} y1={y1} x2={x2} y2={y2} stroke='currentColor' strokeOpacity={0.55} strokeWidth={2} />
                            {v.tak && v.tak !== 'volgende' && (
                              <text x={mx} y={my} fontSize={11} fill='currentColor'>
                                {v.tak === 'ja' ? t.takJa : t.takNee}
                              </text>
                            )}
                          </g>
                        );
                      })}
                      {actief.knopen.map((knoop) => {
                        const geselecteerd = knoop.id === geselecteerdeKnoopId;
                        const x = knoop.x || 0;
                        const y = knoop.y || 0;
                        return (
                          <g
                            key={knoop.id}
                            onClick={() => setGeselecteerdeKnoopId(knoop.id)}
                            style={{ cursor: 'pointer' }}
                          >
                            <rect
                              x={x}
                              y={y}
                              width={KNOOP_W}
                              height={KNOOP_H}
                              rx={10}
                              fill='var(--surface)'
                              stroke={geselecteerd ? 'var(--accent)' : 'var(--line)'}
                              strokeWidth={geselecteerd ? 2.5 : 1.5}
                            />
                            <text x={x + 10} y={y + 20} fontSize={11} fill='var(--muted)'>
                              {KNOOP_SOORT_LABELS[knoop.soort][taal]}
                            </text>
                            <text x={x + 10} y={y + 40} fontSize={13} fontWeight={600} fill='var(--text)'>
                              {knoop.label.slice(0, 20)}
                            </text>
                          </g>
                        );
                      })}
                    </svg>
                  </div>

                  {geselecteerdeKnoop && (
                    <div className='sb-nieuw-kaart'>
                      <div className='sb-beheer-kop'>
                        <strong>{t.knoopConfig}</strong>
                        <button
                          type='button'
                          className='sb-actie-btn'
                          onClick={() => verwijderKnoop(geselecteerdeKnoop.id)}
                        >
                          {t.verwijderKnoop}
                        </button>
                      </div>
                      <div className='sb-insp-grid2'>
                        <label className='sb-veld'>
                          <span>{t.knoopLabel}</span>
                          <input
                            type='text'
                            value={geselecteerdeKnoop.label}
                            onChange={(e) =>
                              updateActief((cur) => ({
                                ...cur,
                                knopen: cur.knopen.map((k) =>
                                  k.id === geselecteerdeKnoop.id ? { ...k, label: e.target.value } : k,
                                ),
                              }))
                            }
                          />
                        </label>
                        <label className='sb-veld'>
                          <span>{t.knoopSoort}</span>
                          <select
                            className='sb-actie-select'
                            value={geselecteerdeKnoop.soort}
                            onChange={(e) =>
                              updateActief((cur) => ({
                                ...cur,
                                knopen: cur.knopen.map((k) =>
                                  k.id === geselecteerdeKnoop.id
                                    ? { ...k, soort: e.target.value as AutomatiseringKnoopSoort }
                                    : k,
                                ),
                              }))
                            }
                          >
                            {AUTOMATISERING_KNOOP_SOORTEN.map((s) => (
                              <option key={s} value={s}>
                                {KNOOP_SOORT_LABELS[s][taal]}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>

                      <div className='sb-insp-grid2'>
                        <label className='sb-veld'>
                          <span>X (px)</span>
                          <input
                            type='number'
                            min={0}
                            value={geselecteerdeKnoop.x}
                            onChange={(e) =>
                              updateActief((cur) => ({
                                ...cur,
                                knopen: cur.knopen.map((k) =>
                                  k.id === geselecteerdeKnoop.id
                                    ? { ...k, x: Number(e.target.value) || 0 }
                                    : k,
                                ),
                              }))
                            }
                          />
                        </label>
                        <label className='sb-veld'>
                          <span>Y (px)</span>
                          <input
                            type='number'
                            min={0}
                            value={geselecteerdeKnoop.y}
                            onChange={(e) =>
                              updateActief((cur) => ({
                                ...cur,
                                knopen: cur.knopen.map((k) =>
                                  k.id === geselecteerdeKnoop.id
                                    ? { ...k, y: Number(e.target.value) || 0 }
                                    : k,
                                ),
                              }))
                            }
                          />
                        </label>
                      </div>

                      {geselecteerdeKnoop.soort === 'voorwaarde' && (
                        <div className='sb-insp-grid2'>
                          <label className='sb-veld'>
                            <span>{t.voorwaardeVeld}</span>
                            <input
                              type='text'
                              value={String(geselecteerdeKnoop.config.veld || '')}
                              onChange={(e) =>
                                updateActief((cur) => ({
                                  ...cur,
                                  knopen: cur.knopen.map((k) =>
                                    k.id === geselecteerdeKnoop.id
                                      ? { ...k, config: { ...k.config, veld: e.target.value } }
                                      : k,
                                  ),
                                }))
                              }
                            />
                          </label>
                          <label className='sb-veld'>
                            <span>{t.voorwaardeOp}</span>
                            <select
                              className='sb-actie-select'
                              value={String(geselecteerdeKnoop.config.op || geselecteerdeKnoop.config.operator || 'eq')}
                              onChange={(e) =>
                                updateActief((cur) => ({
                                  ...cur,
                                  knopen: cur.knopen.map((k) =>
                                    k.id === geselecteerdeKnoop.id
                                      ? { ...k, config: { ...k.config, op: e.target.value } }
                                      : k,
                                  ),
                                }))
                              }
                            >
                              <option value='eq'>==</option>
                              <option value='neq'>!=</option>
                              <option value='contains'>contains</option>
                              <option value='gt'>&gt;</option>
                              <option value='lt'>&lt;</option>
                              <option value='not_empty'>not empty</option>
                              <option value='empty'>empty</option>
                            </select>
                          </label>
                          <label className='sb-veld'>
                            <span>{t.voorwaardeWaarde}</span>
                            <input
                              type='text'
                              value={String(geselecteerdeKnoop.config.waarde || '')}
                              onChange={(e) =>
                                updateActief((cur) => ({
                                  ...cur,
                                  knopen: cur.knopen.map((k) =>
                                    k.id === geselecteerdeKnoop.id
                                      ? { ...k, config: { ...k.config, waarde: e.target.value } }
                                      : k,
                                  ),
                                }))
                              }
                            />
                          </label>
                        </div>
                      )}

                      {geselecteerdeKnoop.soort === 'vertraging' && (
                        <label className='sb-veld'>
                          <span>{t.vertragingMin}</span>
                          <input
                            type='number'
                            min={1}
                            value={Number(geselecteerdeKnoop.config.minuten || 1)}
                            onChange={(e) =>
                              updateActief((cur) => ({
                                ...cur,
                                knopen: cur.knopen.map((k) =>
                                  k.id === geselecteerdeKnoop.id
                                    ? { ...k, config: { ...k.config, minuten: Math.max(1, Number(e.target.value) || 1) } }
                                    : k,
                                ),
                              }))
                            }
                          />
                        </label>
                      )}

                      {geselecteerdeKnoop.soort === 'actie' && (
                        <div className='sb-insp-grid2'>
                          <label className='sb-veld'>
                            <span>{t.actieSoort}</span>
                            <select
                              className='sb-actie-select'
                              value={String(geselecteerdeKnoop.actieSoort || geselecteerdeKnoop.config.actieSoort || 'melding.sturen')}
                              onChange={(e) => {
                                const nieuwActie = e.target.value as AutomatiseringActieSoort;
                                updateActief((cur) => ({
                                  ...cur,
                                  knopen: cur.knopen.map((k) =>
                                    k.id === geselecteerdeKnoop.id
                                      ? {
                                          ...k,
                                          actieSoort: nieuwActie,
                                          config: { ...k.config, actieSoort: nieuwActie },
                                        }
                                      : k,
                                  ),
                                }));
                              }}
                            >
                              {AUTOMATISERING_ACTIES.map((a) => (
                                <option key={a.id} value={a.id}>
                                  {a[taal]}
                                </option>
                              ))}
                            </select>
                          </label>
                          {(geselecteerdeKnoop.actieSoort || geselecteerdeKnoop.config.actieSoort) === 'http.webhook' ? (
                            <label className='sb-veld'>
                              <span>{t.webhookUrl}</span>
                              <input
                                type='url'
                                className='sb-actie-url'
                                value={String(geselecteerdeKnoop.config.webhookUrl || geselecteerdeKnoop.config.url || '')}
                                placeholder='https://api.example.com/hook'
                                onChange={(e) =>
                                  updateActief((cur) => ({
                                    ...cur,
                                    knopen: cur.knopen.map((k) =>
                                      k.id === geselecteerdeKnoop.id
                                        ? { ...k, config: { ...k.config, webhookUrl: e.target.value } }
                                        : k,
                                    ),
                                  }))
                                }
                              />
                            </label>
                          ) : (
                            <label className='sb-veld'>
                              <span>{t.actieOnderwerp}</span>
                              <input
                                type='text'
                                value={String(geselecteerdeKnoop.config.onderwerp || geselecteerdeKnoop.config.titel || '')}
                                onChange={(e) =>
                                  updateActief((cur) => ({
                                    ...cur,
                                    knopen: cur.knopen.map((k) =>
                                      k.id === geselecteerdeKnoop.id
                                        ? { ...k, config: { ...k.config, onderwerp: e.target.value, titel: e.target.value } }
                                        : k,
                                    ),
                                  }))
                                }
                              />
                            </label>
                          )}
                          <label className='sb-veld'>
                            <span>{t.actieBericht}</span>
                            <input
                              type='text'
                              value={String(geselecteerdeKnoop.config.bericht || '')}
                              onChange={(e) =>
                                updateActief((cur) => ({
                                  ...cur,
                                  knopen: cur.knopen.map((k) =>
                                    k.id === geselecteerdeKnoop.id
                                      ? { ...k, config: { ...k.config, bericht: e.target.value } }
                                      : k,
                                  ),
                                }))
                              }
                            />
                          </label>
                        </div>
                      )}
                    </div>
                  )}

                  <div className='sb-nieuw-kaart'>
                    <strong>{t.verbindingenTitel}</strong>
                    <div className='sb-actiebalk'>
                      <select
                        className='sb-actie-select'
                        aria-label={t.vanKnoop}
                        value={nieuweVan}
                        onChange={(e) => setNieuweVan(e.target.value)}
                      >
                        <option value=''>{t.vanKnoop}</option>
                        {actief.knopen.map((k) => (
                          <option key={k.id} value={k.id}>
                            {k.label}
                          </option>
                        ))}
                      </select>
                      <select
                        className='sb-actie-select'
                        aria-label={t.naarKnoop}
                        value={nieuweNaar}
                        onChange={(e) => setNieuweNaar(e.target.value)}
                      >
                        <option value=''>{t.naarKnoop}</option>
                        {actief.knopen.map((k) => (
                          <option key={k.id} value={k.id}>
                            {k.label}
                          </option>
                        ))}
                      </select>
                      <select
                        className='sb-actie-select'
                        aria-label={t.takLabel}
                        value={nieuweTak}
                        onChange={(e) => setNieuweTak(e.target.value as 'volgende' | 'ja' | 'nee')}
                      >
                        <option value='volgende'>{t.takVolgende}</option>
                        <option value='ja'>{t.takJa}</option>
                        <option value='nee'>{t.takNee}</option>
                      </select>
                      <button type='button' className='sb-actie-btn' onClick={voegVerbindingToe}>
                        {t.voegVerbinding}
                      </button>
                    </div>
                    {actief.verbindingen.map((v) => {
                      const van = actief.knopen.find((k) => k.id === v.vanKnoopId);
                      const naar = actief.knopen.find((k) => k.id === v.naarKnoopId);
                      return (
                        <div key={v.id} className='sb-revisie-rij'>
                          <span>
                            {van?.label || v.vanKnoopId} → {naar?.label || v.naarKnoopId} (
                            {v.tak === 'ja' ? t.takJa : v.tak === 'nee' ? t.takNee : t.takVolgende})
                          </span>
                          <button
                            type='button'
                            className='sb-icon-btn'
                            onClick={() =>
                              updateActief((cur) => ({
                                ...cur,
                                verbindingen: cur.verbindingen.filter((r) => r.id !== v.id),
                              }))
                            }
                          >
                            ×
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {tab === 'runs' && (
        <div className='sb-insp-veldengroep'>
          {runs.length === 0 ? (
            <div className='sb-leeg-kaart'>{t.runsLeeg}</div>
          ) : (
            runs.map((run) => (
              <div key={run.id} className='sb-nieuw-kaart'>
                <div className='sb-revisie-rij'>
                  <strong>
                    {run.triggerSleutel} · {t.statusLabels[run.status]}
                  </strong>
                  <span className='sb-status-pil'>{run.aangemaaktOp}</span>
                </div>
                {run.fout && <div className='sb-fout-strook'>{run.fout}</div>}
                {run.log.map((regel, idx) => (
                  <div key={`${run.id}-${idx}`} className='sb-revisie-rij'>
                    <span>
                      [{regel.knoopId}] {regel.status}
                    </span>
                    <span className='sb-muted'>{regel.samenvatting}</span>
                  </div>
                ))}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
};

export default BouwerAutomatiseringPaneel;
