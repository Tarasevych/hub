// SITEBOUWER-008 (`SB-VNEXT-55`, `SB-VNEXT-66`) — візуальний конструктор DAG-автоматизацій
// (Тригер → Умова → Дії + симуляція й журнал запусків) та контекстна панель ШІ рівня `Aria`
// з чіпом вибраного елемента/розділу, 5 швидкими кнопками й зворотними патчами RFC 6902 для Undo/Redo.
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bot,
  Check,
  CheckCircle2,
  Clock,
  GitBranch,
  History,
  Layers,
  Play,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
  Wand2,
  Workflow,
  X,
  Zap,
} from 'lucide-react';
import { api } from '../platform/client';
import {
  ARIA_SNELACTIES,
  aiVoorstelNaarJsonPatches,
  synthetiseerOfflineAiVoorstel,
  type AriaActieSoort,
  type SiteAiVoorstel,
} from '../../shared/sitebouwer-ai-patch';
import {
  ACTIE_LABELS,
  AUTOMATISERING_ACTIE_SOORTEN,
  AUTOMATISERING_SJABLONEN,
  MAX_AUTOMATISERING_DIEPTE,
  TRIGGER_LABELS,
  TRIGGER_SOORTEN,
  VOORWAARDE_OPERATOREN,
  VOORWAARDE_OPERATOR_LABELS,
  maakAutomatiseringVanSjabloon,
  maakNieuweAutomatiseringKnoop,
  valideerAutomatiseringDag,
  type AutomatiseringActieSoort,
  type AutomatiseringKnoop,
  type AutomatiseringRand,
  type SiteAutomatisering,
  type SiteAutomatiseringRun,
  type TriggerSoort,
  type VoorwaardeOperator,
} from '../../shared/sitebouwer-automatiseringen';
import {
  maakId,
  type BouwerTaal,
  type SiteElement,
  type SitePagina,
  type SiteSectie,
  type SiteThemaTokens,
} from '../../shared/sitebouwer-model';
import type { JsonPatchOperatie } from '../../shared/sitebouwer-transacties';

export type AutomatiseringEnAiTab = 'automatiseringen' | 'ai';

export interface AriaAiVoorstelResultaat {
  bron: 'byok' | 'ollama' | 'offline';
  voorstel: SiteAiVoorstel;
  voorbeeldPagina: SitePagina;
  voorbeeldThema: SiteThemaTokens;
  patches: JsonPatchOperatie[];
  inversePatches: JsonPatchOperatie[];
  actieSoort?: AriaActieSoort;
  uitlegTekst?: string;
}

export interface BouwerAutomatiseringenEnAiPaneelProps {
  taal: BouwerTaal;
  tabContext: string;
  siteId: string;
  pagina: SitePagina;
  thema: SiteThemaTokens;
  geselecteerdSectie?: SiteSectie | null;
  geselecteerdElement?: SiteElement | null;
  standaardTab?: AutomatiseringEnAiTab;
  onToepassenVoorstel?: (uitkomst: AriaAiVoorstelResultaat) => void;
  onVoorbeeldVoorstel?: (uitkomst: AriaAiVoorstelResultaat) => void;
  onAnnuleerVoorstel?: () => void;
  onSluiten?: () => void;
}

const STANDAARD_TEST_PAYLOAD = JSON.stringify(
  {
    contact: { naam: 'Олена Коваль', email: 'olena@example.com', telefoon: '+380671112233' },
    status: 'gepubliceerd',
    titel: 'Нова публікація на сайті',
    slug: 'nova-publikatsiya',
    bronPad: '/contact',
  },
  null,
  2,
);

function maakStartFlow(siteId: string, taal: BouwerTaal): Omit<SiteAutomatisering, 'id' | 'versie' | 'uitvoeringenTeller'> {
  const vanSjabloon = maakAutomatiseringVanSjabloon(AUTOMATISERING_SJABLONEN[0].id, siteId, taal);
  if (vanSjabloon) return vanSjabloon;
  const trigger = maakNieuweAutomatiseringKnoop('trigger', taal);
  const actie = maakNieuweAutomatiseringKnoop('actie', taal);
  return {
    siteId,
    naam: taal === 'uk' ? 'Новий потік автоматизації' : 'Nieuwe automatisering',
    actief: true,
    triggerSoort: 'formulier_inzending',
    triggerConfig: {},
    knopen: [trigger, actie],
    randen: [{ id: maakId('rand'), vanKnoopId: trigger.id, naarKnoopId: actie.id, tak: 'altijd' }],
  };
}

export default function BouwerAutomatiseringenEnAiPaneel({
  taal,
  tabContext,
  siteId,
  pagina,
  thema,
  geselecteerdSectie = null,
  geselecteerdElement = null,
  standaardTab = 'automatiseringen',
  onToepassenVoorstel,
  onVoorbeeldVoorstel,
  onAnnuleerVoorstel,
  onSluiten,
}: BouwerAutomatiseringenEnAiPaneelProps) {
  const uk = taal === 'uk';
  const [actieveTab, setActieveTab] = useState<AutomatiseringEnAiTab>(standaardTab);
  const [fout, setFout] = useState<string | null>(null);
  const [melding, setMelding] = useState<string | null>(null);

  // ---------------- DAG-Автоматизації ----------------
  const [automatiseringen, setAutomatiseringen] = useState<SiteAutomatisering[]>([]);
  const [runs, setRuns] = useState<SiteAutomatiseringRun[]>([]);
  const [ladenAuto, setLadenAuto] = useState(false);
  const [bewarenAuto, setBewarenAuto] = useState(false);
  const [simulerenBezig, setSimulerenBezig] = useState(false);

  const initFlow = useMemo(() => maakStartFlow(siteId, taal), [siteId, taal]);
  const [bewerkId, setBewerkId] = useState<string | null>(null);
  const [bewerkVersie, setBewerkVersie] = useState<number | undefined>(undefined);
  const [naam, setNaam] = useState<string>(initFlow.naam);
  const [actief, setActief] = useState<boolean>(true);
  const [triggerSoort, setTriggerSoort] = useState<TriggerSoort>(initFlow.triggerSoort);
  const [triggerConfig, setTriggerConfig] = useState<Record<string, unknown>>(initFlow.triggerConfig);
  const [knopen, setKnopen] = useState<AutomatiseringKnoop[]>(initFlow.knopen);
  const [randen, setRanden] = useState<AutomatiseringRand[]>(initFlow.randen);
  const [gekozenKnoopId, setGekozenKnoopId] = useState<string>(initFlow.knopen[0]?.id ?? '');
  const [testPayloadTekst, setTestPayloadTekst] = useState<string>(STANDAARD_TEST_PAYLOAD);
  const [laatsteRun, setLaatsteRun] = useState<SiteAutomatiseringRun | null>(null);

  // Нове ребро в конструкторі
  const [nieuwRandVan, setNieuwRandVan] = useState<string>(initFlow.knopen[0]?.id ?? '');
  const [nieuwRandNaar, setNieuwRandNaar] = useState<string>(initFlow.knopen[1]?.id ?? '');
  const [nieuwRandTak, setNieuwRandTak] = useState<'altijd' | 'ja' | 'nee'>('altijd');

  // ---------------- Контекстний ШІ рівня Aria ----------------
  const [aiModus, setAiModus] = useState<'blokken' | 'zandbak'>('blokken');
  const [aiMotor, setAiMotor] = useState<'auto' | 'ollama' | 'offline' | 'byok'>('auto');
  const [aiOpdracht, setAiOpdracht] = useState('');
  const [aiBezig, setAiBezig] = useState(false);
  const [aiUitkomst, setAiUitkomst] = useState<AriaAiVoorstelResultaat | null>(null);

  const dagValidatie = useMemo(
    () => valideerAutomatiseringDag(knopen, randen),
    [knopen, randen],
  );

  const post = useCallback(
    async <T,>(pad: string, lichaam: Record<string, unknown> = {}): Promise<T> => {
      const res = await api.post(pad, { ...lichaam, service: 'hub', tabContext, siteId });
      return res.data as T;
    },
    [tabContext, siteId],
  );

  const laadAutomatiseringen = useCallback(async () => {
    if (!siteId) return;
    setLadenAuto(true);
    try {
      const [ov, runsRes] = await Promise.all([
        post<{ ok: boolean; automatiseringen: SiteAutomatisering[] }>('/api/owner/sitebouwer/automatiseringen/overzicht'),
        post<{ ok: boolean; runs: SiteAutomatiseringRun[] }>('/api/owner/sitebouwer/automatiseringen/runs', { limiet: 25 }),
      ]);
      if (ov.ok) setAutomatiseringen(ov.automatiseringen || []);
      if (runsRes.ok) setRuns(runsRes.runs || []);
    } catch {
      // Автономний режим інтерфейсу без блокування редактора
    } finally {
      setLadenAuto(false);
    }
  }, [post, siteId]);

  useEffect(() => {
    void laadAutomatiseringen();
  }, [laadAutomatiseringen]);

  const laadinFlow = (flow: {
    id?: string | null;
    versie?: number;
    naam: string;
    actief: boolean;
    triggerSoort: TriggerSoort;
    triggerConfig: Record<string, unknown>;
    knopen: AutomatiseringKnoop[];
    randen: AutomatiseringRand[];
  }) => {
    setBewerkId(flow.id ?? null);
    setBewerkVersie(flow.versie);
    setNaam(flow.naam);
    setActief(flow.actief);
    setTriggerSoort(flow.triggerSoort);
    setTriggerConfig(flow.triggerConfig || {});
    setKnopen(flow.knopen);
    setRanden(flow.randen);
    setGekozenKnoopId(flow.knopen[0]?.id ?? '');
    setNieuwRandVan(flow.knopen[0]?.id ?? '');
    setNieuwRandNaar(flow.knopen[1]?.id ?? flow.knopen[0]?.id ?? '');
  };

  const gebruikSjabloon = (sjabloonId: string) => {
    const nieuw = maakAutomatiseringVanSjabloon(sjabloonId, siteId, taal);
    if (!nieuw) return;
    laadinFlow({ ...nieuw, id: null, versie: undefined });
    setFout(null);
    setMelding(uk ? `Завантажено шаблон «${nieuw.naam}».` : `Sjabloon «${nieuw.naam}» geladen.`);
  };

  const voegKnoopToe = (soort: AutomatiseringKnoop['soort']) => {
    const nieuw = maakNieuweAutomatiseringKnoop(soort, taal);
    const vorigeLaatste = knopen[knopen.length - 1];
    const volgendeKnopen = [...knopen, nieuw];
    const volgendeRanden = vorigeLaatste
      ? [...randen, { id: maakId('rand'), vanKnoopId: vorigeLaatste.id, naarKnoopId: nieuw.id, tak: 'altijd' as const }]
      : [...randen];
    setKnopen(volgendeKnopen);
    setRanden(volgendeRanden);
    setGekozenKnoopId(nieuw.id);
    if (vorigeLaatste) setNieuwRandVan(vorigeLaatste.id);
    setNieuwRandNaar(nieuw.id);
  };

  const werkKnoopBij = (knoopId: string, updater: (k: AutomatiseringKnoop) => AutomatiseringKnoop) => {
    setKnopen((prev) => prev.map((k) => (k.id === knoopId ? updater(k) : k)));
    const bijgewerkt = knopen.find((k) => k.id === knoopId);
    if (bijgewerkt?.soort === 'trigger') {
      const na = updater(bijgewerkt);
      if (na.triggerSoort) setTriggerSoort(na.triggerSoort);
    }
  };

  const verwijderKnoop = (knoopId: string) => {
    const doel = knopen.find((k) => k.id === knoopId);
    if (!doel || doel.soort === 'trigger') return;
    setKnopen((prev) => prev.filter((k) => k.id !== knoopId));
    setRanden((prev) => prev.filter((r) => r.vanKnoopId !== knoopId && r.naarKnoopId !== knoopId));
    if (gekozenKnoopId === knoopId) setGekozenKnoopId(knopen[0]?.id ?? '');
  };

  const voegRandToe = () => {
    if (!nieuwRandVan || !nieuwRandNaar || nieuwRandVan === nieuwRandNaar) return;
    const nieuw: AutomatiseringRand = {
      id: maakId('rand'),
      vanKnoopId: nieuwRandVan,
      naarKnoopId: nieuwRandNaar,
      tak: nieuwRandTak,
    };
    setRanden((prev) => [...prev, nieuw]);
  };

  const bewaarAutomatiseringNu = async () => {
    setFout(null);
    setMelding(null);
    if (!dagValidatie.ok) {
      setFout(`${uk ? 'Виправте граф перед збереженням:' : 'Herstel de graaf vóór opslaan:'} ${dagValidatie.fouten.join(', ')}`);
      return;
    }
    setBewarenAuto(true);
    try {
      const res = await post<{ ok: boolean; automatisering: SiteAutomatisering }>(
        '/api/owner/sitebouwer/automatiseringen/opslaan',
        {
          id: bewerkId ?? undefined,
          verwachteVersie: bewerkVersie,
          naam,
          actief,
          triggerSoort,
          triggerConfig,
          knopen,
          randen,
        },
      );
      if (res.ok && res.automatisering) {
        laadinFlow(res.automatisering);
        await laadAutomatiseringen();
        setMelding(uk ? 'Потік автоматизації збережено.' : 'Automatisering opgeslagen.');
      }
    } catch (err) {
      setFout(err instanceof Error ? err.message : String(err));
    } finally {
      setBewarenAuto(false);
    }
  };

  const verwijderAutomatiseringNu = async (id: string) => {
    setFout(null);
    try {
      await post<{ ok: boolean }>('/api/owner/sitebouwer/automatiseringen/verwijderen', { automatiseringId: id });
      if (bewerkId === id) {
        const vers = maakStartFlow(siteId, taal);
        laadinFlow({ ...vers, id: null, versie: undefined });
      }
      await laadAutomatiseringen();
      setMelding(uk ? 'Автоматизацію видалено.' : 'Automatisering verwijderd.');
    } catch (err) {
      setFout(err instanceof Error ? err.message : String(err));
    }
  };

  const simuleerAutomatiseringNu = async () => {
    setFout(null);
    setMelding(null);
    let parsedPayload: Record<string, unknown> = {};
    try {
      parsedPayload = JSON.parse(testPayloadTekst || '{}') as Record<string, unknown>;
    } catch {
      setFout(uk ? 'Некоректний JSON тестової події.' : 'Ongeldige JSON voor testgebeurtenis.');
      return;
    }
    setSimulerenBezig(true);
    try {
      const res = await post<{ ok: boolean; run: SiteAutomatiseringRun }>(
        '/api/owner/sitebouwer/automatiseringen/test-uitvoeren',
        bewerkId
          ? { automatiseringId: bewerkId, payload: parsedPayload }
          : { naam, triggerSoort, triggerConfig, knopen, randen, payload: parsedPayload },
      );
      if (res.ok && res.run) {
        setLaatsteRun(res.run);
        setRuns((prev) => [res.run, ...prev.slice(0, 24)]);
        setMelding(uk ? `Симуляція завершена: ${res.run.status}.` : `Simulatie voltooid: ${res.run.status}.`);
      }
    } catch (err) {
      setFout(err instanceof Error ? err.message : String(err));
    } finally {
      setSimulerenBezig(false);
    }
  };

  // ---------------- ШІ-помічник рівня Aria ----------------
  const contextLabel = useMemo(() => {
    if (geselecteerdElement) {
      const tekst = geselecteerdElement.tekst?.slice(0, 32) || geselecteerdElement.naam || geselecteerdElement.soort;
      return uk ? `Елемент: ${tekst}` : `Element: ${tekst}`;
    }
    if (geselecteerdSectie) {
      return uk ? `Розділ: ${geselecteerdSectie.naam}` : `Sectie: ${geselecteerdSectie.naam}`;
    }
    return uk ? `Сторінка: ${pagina.titel}` : `Pagina: ${pagina.titel}`;
  }, [geselecteerdElement, geselecteerdSectie, pagina.titel, uk]);

  const voerAriaActieUit = async (actieSoort?: AriaActieSoort, aangepasteOpdracht?: string) => {
    const actieDef = actieSoort ? ARIA_SNELACTIES.find((a) => a.id === actieSoort) : undefined;
    const opdracht = (aangepasteOpdracht ?? aiOpdracht).trim() || (actieDef ? actieDef.standaardOpdracht[taal] : '');
    if (!opdracht) return;
    setFout(null);
    setMelding(null);
    setAiBezig(true);

    try {
      const res = await api.post('/api/owner/sitebouwer/ai/voorstel', {
        opdracht,
        pagina,
        thema,
        geselecteerdSectieId: geselecteerdSectie?.id ?? null,
        geselecteerdElementId: geselecteerdElement?.id ?? null,
        modus: aiModus,
        motorVoorkeur: aiMotor,
        actieSoort,
        taal,
        service: 'hub',
        tabContext,
      });
      const data = res.data as AriaAiVoorstelResultaat;
      const patchUit = data.patches
        ? data
        : (() => {
            const p = aiVoorstelNaarJsonPatches(pagina, thema, data.voorstel, taal);
            return { ...data, patches: p.patches, inversePatches: p.inversePatches };
          })();
      setAiUitkomst(patchUit);
      onVoorbeeldVoorstel?.(patchUit);
    } catch {
      // Повністю детермінований офлайн-синтез рівня Aria (0 €)
      const lokaalVoorstel = synthetiseerOfflineAiVoorstel({
        opdracht,
        pagina,
        thema,
        geselecteerdSectieId: geselecteerdSectie?.id ?? null,
        geselecteerdElementId: geselecteerdElement?.id ?? null,
        modus: aiModus,
        actieSoort,
        taal,
      });
      const patchUit = aiVoorstelNaarJsonPatches(pagina, thema, lokaalVoorstel, taal);
      const uitkomst: AriaAiVoorstelResultaat = {
        bron: 'offline',
        voorstel: lokaalVoorstel,
        voorbeeldPagina: patchUit.doelStaat.pagina,
        voorbeeldThema: patchUit.doelStaat.thema,
        patches: patchUit.patches,
        inversePatches: patchUit.inversePatches,
        actieSoort: actieSoort ?? lokaalVoorstel.actieSoort,
        uitlegTekst: lokaalVoorstel.uitlegTekst,
      };
      setAiUitkomst(uitkomst);
      onVoorbeeldVoorstel?.(uitkomst);
    } finally {
      setAiBezig(false);
    }
  };

  const geselecteerdeKnoop = knopen.find((k) => k.id === gekozenKnoopId) ?? knopen[0] ?? null;

  return (
    <section
      className='sb-auto-ai-paneel'
      aria-label={uk ? 'Автоматизації DAG та ШІ-помічник Aria' : 'DAG-automatiseringen en Aria AI-assistent'}
    >
      <header className='sb-auto-kop'>
        <div>
          <h3>
            {actieveTab === 'automatiseringen' ? <Workflow size={16} /> : <Bot size={16} />}{' '}
            {uk ? 'Автоматизації та ШІ Aria' : 'Automatiseringen & Aria AI'}
          </h3>
          <span className='sb-auto-nul-badge'>
            {uk ? 'Без квот і підписок · 0 €' : 'Zonder maandlimiet · 0 €'}
          </span>
        </div>
        {onSluiten && (
          <button type='button' className='sb-icon-btn' aria-label={uk ? 'Закрити' : 'Sluiten'} onClick={onSluiten}>
            <X size={16} />
          </button>
        )}
      </header>

      <div className='sb-auto-tabs' role='tablist'>
        <button
          type='button'
          role='tab'
          aria-selected={actieveTab === 'automatiseringen'}
          className={actieveTab === 'automatiseringen' ? 'is-actief' : ''}
          onClick={() => setActieveTab('automatiseringen')}
        >
          <Workflow size={14} /> {uk ? 'DAG-Автоматизації' : 'DAG-Automatiseringen'} ({automatiseringen.length})
        </button>
        <button
          type='button'
          role='tab'
          aria-selected={actieveTab === 'ai'}
          className={actieveTab === 'ai' ? 'is-actief' : ''}
          onClick={() => setActieveTab('ai')}
        >
          <Sparkles size={14} /> {uk ? 'ШІ-помічник Aria' : 'Aria AI-assistent'}
        </button>
      </div>

      {fout && <div className='sb-fout-strook'>{fout}</div>}
      {melding && <div className='sb-status-toast'><span>{melding}</span></div>}

      {actieveTab === 'automatiseringen' && (
        <div className='sb-auto-bouwer'>
          {/* Готові 6 стартових шаблонів */}
          <div>
            <strong>{uk ? '6 стартових шаблонів автоматизацій' : '6 start-sjablonen voor automatiseringen'}</strong>
            <div className='sb-auto-sjablonen'>
              {AUTOMATISERING_SJABLONEN.map((sj) => (
                <button
                  key={sj.id}
                  type='button'
                  className='sb-auto-sjabloon-kaart'
                  onClick={() => gebruikSjabloon(sj.id)}
                >
                  <strong>{sj.naam[taal]}</strong>
                  <small>{sj.categorie[taal]}</small>
                  <span>{sj.beschrijving[taal]}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Збережені потоки сайту */}
          {automatiseringen.length > 0 && (
            <div className='sb-auto-lijst'>
              <strong>{uk ? 'Активні та збережені потоки' : 'Opgeslagen stromen'}</strong>
              {automatiseringen.map((aut) => (
                <div key={aut.id} className='sb-auto-rij'>
                  <button
                    type='button'
                    onClick={() => laadinFlow(aut)}
                    style={{ textAlign: 'left', flex: 1, background: 'transparent', border: 0, cursor: 'pointer', color: 'inherit' }}
                  >
                    <strong>{aut.naam}</strong>
                    <small>
                      {TRIGGER_LABELS[aut.triggerSoort]?.[taal] ?? aut.triggerSoort} ·{' '}
                      {aut.actief ? (uk ? 'Увімкнено' : 'Actief') : (uk ? 'Вимкнено' : 'Uit')} ·{' '}
                      {uk ? `Запусків: ${aut.uitvoeringenTeller}` : `Uitvoeringen: ${aut.uitvoeringenTeller}`}
                    </small>
                  </button>
                  <button
                    type='button'
                    className='sb-icon-btn'
                    aria-label={uk ? 'Видалити потік' : 'Stroom verwijderen'}
                    onClick={() => void verwijderAutomatiseringNu(aut.id)}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Налаштування й візуальний граф Тригер -> Умова -> Дії */}
          <div style={{ display: 'grid', gap: 10 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
              <input
                type='text'
                value={naam}
                onChange={(e) => setNaam(e.target.value)}
                aria-label={uk ? 'Назва автоматизації' : 'Naam automatisering'}
                placeholder={uk ? 'Назва потоку…' : 'Naam van de stroom…'}
                style={{ flex: 1, minWidth: 200 }}
              />
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <input type='checkbox' checked={actief} onChange={(e) => setActief(e.target.checked)} />
                <span>{uk ? 'Активна' : 'Actief'}</span>
              </label>
              <span className={`sb-auto-dag-status ${dagValidatie.ok ? 'is-ok' : 'is-fout'}`}>
                {dagValidatie.ok
                  ? <><CheckCircle2 size={13} /> {uk ? `DAG чистий (глибина ${dagValidatie.maxDiepte}/${MAX_AUTOMATISERING_DIEPTE})` : `DAG geldig (diepte ${dagValidatie.maxDiepte}/${MAX_AUTOMATISERING_DIEPTE})`}</>
                  : <><AlertTriangle size={13} /> {dagValidatie.fouten[0]}</>}
              </span>
            </div>

            {triggerSoort === 'inkomende_webhook' && bewerkId && (
              <div className='sb-status-toast'>
                <code>POST /api/vitrine/webhook/{siteId}/{bewerkId}</code>
                <small> · {uk ? 'Підпис HMAC-SHA256 у заголовку X-MijnRuimte-Signature' : 'HMAC-SHA256 in header X-MijnRuimte-Signature'}</small>
              </div>
            )}

            {/* Візуальний ланцюжок вузлів */}
            <div className='sb-auto-keten'>
              {knopen.map((k, idx) => (
                <div key={k.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <div
                    role='button'
                    tabIndex={0}
                    className={`sb-auto-knoop sb-auto-knoop-${k.soort} ${k.id === gekozenKnoopId ? 'is-actief' : ''}`}
                    onClick={() => setGekozenKnoopId(k.id)}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') setGekozenKnoopId(k.id); }}
                  >
                    <small>
                      {k.soort === 'trigger' && <><Zap size={12} /> {uk ? 'Тригер' : 'Trigger'}</>}
                      {k.soort === 'voorwaarde' && <><GitBranch size={12} /> {uk ? 'Умова' : 'Voorwaarde'}</>}
                      {k.soort === 'vertraging' && <><Clock size={12} /> {uk ? 'Затримка' : 'Vertraging'}</>}
                      {k.soort === 'actie' && <><Layers size={12} /> {uk ? 'Дія' : 'Actie'}</>}
                    </small>
                    <strong>{k.titel || k.id}</strong>
                  </div>
                  {idx < knopen.length - 1 && (
                    <span className='sb-auto-verbinding' aria-hidden='true'><ArrowRight size={14} /></span>
                  )}
                </div>
              ))}
            </div>

            {/* Додавання вузлів і ребер */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              <button type='button' className='secondary' onClick={() => voegKnoopToe('voorwaarde')}>
                <Plus size={13} /> {uk ? '+ Умова' : '+ Voorwaarde'}
              </button>
              <button type='button' className='secondary' onClick={() => voegKnoopToe('vertraging')}>
                <Plus size={13} /> {uk ? '+ Затримка' : '+ Vertraging'}
              </button>
              <button type='button' className='secondary' onClick={() => voegKnoopToe('actie')}>
                <Plus size={13} /> {uk ? '+ Дія' : '+ Actie'}
              </button>
            </div>

            {/* Редактор вибраного вузла */}
            {geselecteerdeKnoop && (
              <div className='sb-auto-knoop' style={{ display: 'grid', gap: 8 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong>{uk ? 'Налаштування вузла:' : 'Knoopinstellingen:'} {geselecteerdeKnoop.id}</strong>
                  {geselecteerdeKnoop.soort !== 'trigger' && (
                    <button type='button' className='sb-icon-btn' onClick={() => verwijderKnoop(geselecteerdeKnoop.id)}>
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>

                <input
                  type='text'
                  value={geselecteerdeKnoop.titel || ''}
                  placeholder={uk ? 'Назва кроку' : 'Naam van de stap'}
                  onChange={(e) => werkKnoopBij(geselecteerdeKnoop.id, (k) => ({ ...k, titel: e.target.value }))}
                />

                {geselecteerdeKnoop.soort === 'trigger' && (
                  <select
                    value={geselecteerdeKnoop.triggerSoort ?? triggerSoort}
                    onChange={(e) => {
                      const nieuwTrigger = e.target.value as TriggerSoort;
                      setTriggerSoort(nieuwTrigger);
                      werkKnoopBij(geselecteerdeKnoop.id, (k) => ({ ...k, triggerSoort: nieuwTrigger }));
                    }}
                  >
                    {TRIGGER_SOORTEN.map((tr) => (
                      <option key={tr} value={tr}>{TRIGGER_LABELS[tr][taal]}</option>
                    ))}
                  </select>
                )}

                {geselecteerdeKnoop.soort === 'voorwaarde' && (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 6 }}>
                    <input
                      type='text'
                      value={geselecteerdeKnoop.voorwaarde?.veld ?? ''}
                      placeholder={uk ? 'Поле (напр. contact.email)' : 'Veld (bijv. contact.email)'}
                      onChange={(e) => werkKnoopBij(geselecteerdeKnoop.id, (k) => ({
                        ...k,
                        voorwaarde: {
                          veld: e.target.value,
                          operator: k.voorwaarde?.operator ?? 'exists',
                          waarde: k.voorwaarde?.waarde,
                        },
                      }))}
                    />
                    <select
                      value={geselecteerdeKnoop.voorwaarde?.operator ?? 'exists'}
                      onChange={(e) => werkKnoopBij(geselecteerdeKnoop.id, (k) => ({
                        ...k,
                        voorwaarde: {
                          veld: k.voorwaarde?.veld ?? 'contact.email',
                          operator: e.target.value as VoorwaardeOperator,
                          waarde: k.voorwaarde?.waarde,
                        },
                      }))}
                    >
                      {VOORWAARDE_OPERATOREN.map((op) => (
                        <option key={op} value={op}>{VOORWAARDE_OPERATOR_LABELS[op][taal]}</option>
                      ))}
                    </select>
                    <input
                      type='text'
                      value={String(geselecteerdeKnoop.voorwaarde?.waarde ?? '')}
                      placeholder={uk ? 'Значення порівняння' : 'Vergelijkingswaarde'}
                      onChange={(e) => werkKnoopBij(geselecteerdeKnoop.id, (k) => ({
                        ...k,
                        voorwaarde: {
                          veld: k.voorwaarde?.veld ?? 'contact.email',
                          operator: k.voorwaarde?.operator ?? 'eq',
                          waarde: e.target.value,
                        },
                      }))}
                    />
                  </div>
                )}

                {geselecteerdeKnoop.soort === 'vertraging' && (
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span>{uk ? 'Затримка (сек):' : 'Vertraging (sec):'}</span>
                    <input
                      type='number'
                      min={0}
                      max={86400}
                      value={geselecteerdeKnoop.vertragingSec ?? 5}
                      onChange={(e) => werkKnoopBij(geselecteerdeKnoop.id, (k) => ({
                        ...k,
                        vertragingSec: Math.max(0, Math.min(86400, Number(e.target.value) || 0)),
                      }))}
                    />
                  </label>
                )}

                {geselecteerdeKnoop.soort === 'actie' && (
                  <div style={{ display: 'grid', gap: 6 }}>
                    <select
                      value={geselecteerdeKnoop.actieSoort ?? 'melding_sturen'}
                      onChange={(e) => werkKnoopBij(geselecteerdeKnoop.id, (k) => ({
                        ...k,
                        actieSoort: e.target.value as AutomatiseringActieSoort,
                      }))}
                    >
                      {AUTOMATISERING_ACTIE_SOORTEN.map((ac) => (
                        <option key={ac} value={ac}>{ACTIE_LABELS[ac][taal]}</option>
                      ))}
                    </select>

                    {geselecteerdeKnoop.actieSoort === 'uitgaande_webhook' && (
                      <input
                        type='url'
                        value={String(geselecteerdeKnoop.config?.url ?? '')}
                        placeholder='https://hooks.example.com/webhook'
                        onChange={(e) => werkKnoopBij(geselecteerdeKnoop.id, (k) => ({
                          ...k,
                          config: { ...(k.config || {}), url: e.target.value },
                        }))}
                      />
                    )}
                    {geselecteerdeKnoop.actieSoort === 'mail_versturen' && (
                      <div style={{ display: 'grid', gap: 6 }}>
                        <input
                          type='text'
                          value={String(geselecteerdeKnoop.config?.aan ?? '{{contact.email}}')}
                          placeholder={uk ? 'Отримувач' : 'Ontvanger'}
                          onChange={(e) => werkKnoopBij(geselecteerdeKnoop.id, (k) => ({
                            ...k,
                            config: { ...(k.config || {}), aan: e.target.value },
                          }))}
                        />
                        <input
                          type='text'
                          value={String(geselecteerdeKnoop.config?.onderwerp ?? '')}
                          placeholder={uk ? 'Тема листа' : 'Onderwerp'}
                          onChange={(e) => werkKnoopBij(geselecteerdeKnoop.id, (k) => ({
                            ...k,
                            config: { ...(k.config || {}), onderwerp: e.target.value },
                          }))}
                        />
                      </div>
                    )}
                    {(geselecteerdeKnoop.actieSoort === 'melding_sturen' || geselecteerdeKnoop.actieSoort === 'taak_aanmaken' || geselecteerdeKnoop.actieSoort === 'werkblad_blok_bijwerken') && (
                      <input
                        type='text'
                        value={String(geselecteerdeKnoop.config?.titel ?? '')}
                        placeholder={uk ? 'Заголовок події / завдання' : 'Titel van melding of taak'}
                        onChange={(e) => werkKnoopBij(geselecteerdeKnoop.id, (k) => ({
                          ...k,
                          config: { ...(k.config || {}), titel: e.target.value },
                        }))}
                      />
                    )}
                  </div>
                )}
              </div>
            )}

            {/* З’єднання ребер DAG */}
            <div className='sb-auto-randen-lijst'>
              <strong>{uk ? 'Зв’язки графа' : 'Graafverbindingen'} ({randen.length})</strong>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                <select value={nieuwRandVan} onChange={(e) => setNieuwRandVan(e.target.value)}>
                  {knopen.map((k) => <option key={k.id} value={k.id}>{k.titel || k.id}</option>)}
                </select>
                <span>→</span>
                <select value={nieuwRandNaar} onChange={(e) => setNieuwRandNaar(e.target.value)}>
                  {knopen.map((k) => <option key={k.id} value={k.id}>{k.titel || k.id}</option>)}
                </select>
                <select value={nieuwRandTak} onChange={(e) => setNieuwRandTak(e.target.value as 'altijd' | 'ja' | 'nee')}>
                  <option value='altijd'>{uk ? 'Завжди' : 'Altijd'}</option>
                  <option value='ja'>{uk ? 'Якщо Так' : 'Als Ja'}</option>
                  <option value='nee'>{uk ? 'Якщо Ні' : 'Als Nee'}</option>
                </select>
                <button type='button' className='secondary' onClick={voegRandToe}>
                  <Plus size={13} /> {uk ? 'З’єднати' : 'Verbinden'}
                </button>
              </div>
              {randen.map((r) => (
                <div key={r.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.82rem' }}>
                  <span>{r.vanKnoopId} → {r.naarKnoopId} ({r.tak ?? 'altijd'})</span>
                  <button type='button' className='sb-icon-btn' onClick={() => setRanden((prev) => prev.filter((x) => x.id !== r.id))}>
                    <X size={12} />
                  </button>
                </div>
              ))}
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <button type='button' className='primary' disabled={bewarenAuto || !dagValidatie.ok} onClick={() => void bewaarAutomatiseringNu()}>
                <Save size={14} /> {bewarenAuto ? (uk ? 'Зберігаю…' : 'Opslaan…') : (uk ? 'Зберегти потік' : 'Stroom opslaan')}
              </button>
              <button type='button' className='secondary' onClick={() => void laadAutomatiseringen()} disabled={ladenAuto}>
                <RefreshCw size={14} /> {uk ? 'Оновити' : 'Vernieuwen'}
              </button>
            </div>
          </div>

          {/* Симуляція й тестовий запуск */}
          <div className='sb-auto-simulatie'>
            <strong><Play size={14} /> {uk ? 'Симуляція виконання' : 'Uitvoersimulatie'}</strong>
            <textarea
              rows={5}
              value={testPayloadTekst}
              onChange={(e) => setTestPayloadTekst(e.target.value)}
              aria-label={uk ? 'Тестові дані події JSON' : 'Testgebeurtenis JSON'}
            />
            <button type='button' className='primary' disabled={simulerenBezig || !dagValidatie.ok} onClick={() => void simuleerAutomatiseringNu()}>
              <Play size={14} /> {simulerenBezig ? (uk ? 'Виконую симуляцію…' : 'Simuleren…') : (uk ? 'Запустити симуляцію' : 'Simulatie starten')}
            </button>
            {laatsteRun && (
              <div className='sb-auto-run-rij'>
                <strong>{laatsteRun.status}</strong> · {laatsteRun.stappenLog.length} {uk ? 'кроків' : 'stappen'}
                {laatsteRun.foutTekst && <span> — {laatsteRun.foutTekst}</span>}
              </div>
            )}
          </div>

          {/* Журнал запусків */}
          <div className='sb-auto-runs'>
            <strong><History size={14} /> {uk ? 'Журнал запусків' : 'Uitvoeringslogboek'} ({runs.length})</strong>
            {runs.length === 0 ? (
              <small>{uk ? 'Поки немає зафіксованих запусків.' : 'Nog geen uitvoeringen vastgelegd.'}</small>
            ) : (
              runs.slice(0, 12).map((run) => (
                <div key={run.id} className='sb-auto-run-rij'>
                  <div>
                    <strong>{run.bronGebeurtenis}</strong> · <span>{run.status}</span>
                    {run.foutTekst && <small> ({run.foutTekst})</small>}
                  </div>
                  <small>{new Date(run.gestartOp).toLocaleString()} · {run.stappenLog.length} {uk ? 'кроків' : 'stappen'}</small>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {actieveTab === 'ai' && (
        <div className='sb-aria-paneel'>
          {/* Контекстний чіп вибраного елемента / розділу */}
          <div className='sb-aria-context-chip'>
            <Sparkles size={14} />
            <span>{contextLabel}</span>
          </div>

          {/* 5 швидких контекстних кнопок рівня Aria */}
          <div className='sb-aria-snelacties'>
            {ARIA_SNELACTIES.map((actie) => (
              <button
                key={actie.id}
                type='button'
                className='sb-aria-snelknop'
                disabled={aiBezig}
                title={actie.beschrijving[taal]}
                onClick={() => void voerAriaActieUit(actie.id)}
              >
                <Wand2 size={13} />
                <span>{actie.label[taal]}</span>
              </button>
            ))}
          </div>

          <div className='sb-ai-keuzes'>
            <div className='sb-ai-modus'>
              <button type='button' className={aiModus === 'blokken' ? 'is-actief' : ''} onClick={() => setAiModus('blokken')}>
                {uk ? 'Блоки сторінки' : 'Secties & blokken'}
              </button>
              <button type='button' className={aiModus === 'zandbak' ? 'is-actief' : ''} onClick={() => setAiModus('zandbak')}>
                {uk ? 'Віджет пісочниці' : 'Zandbak-widget'}
              </button>
            </div>
            <label className='sb-ai-motor'>
              <span>{uk ? 'Рушій:' : 'Motor:'}</span>
              <select value={aiMotor} onChange={(e) => setAiMotor(e.target.value as typeof aiMotor)}>
                <option value='auto'>{uk ? 'Авто (Sleutelkluis → Ollama → Офлайн 0 €)' : 'Auto (Kluis → Ollama → Offline 0 €)'}</option>
                <option value='ollama'>{uk ? 'Локальна Ollama (0 €)' : 'Lokale Ollama (0 €)'}</option>
                <option value='offline'>{uk ? 'Офлайн-синтезатор (0 €)' : 'Offline-synthese (0 €)'}</option>
                <option value='byok'>{uk ? 'Власний ключ (Sleutelkluis BYOK)' : 'Eigen sleutel (Sleutelkluis BYOK)'}</option>
              </select>
            </label>
          </div>

          <textarea
            rows={3}
            value={aiOpdracht}
            onChange={(e) => setAiOpdracht(e.target.value)}
            placeholder={uk
              ? 'Опишіть зміну для вибраного елемента, розділу або всієї сторінки…'
              : 'Beschrijf de gewenste wijziging voor het element, de sectie of de pagina…'}
          />

          <button
            type='button'
            className='primary'
            disabled={aiBezig || !aiOpdracht.trim()}
            onClick={() => void voerAriaActieUit(undefined, aiOpdracht)}
          >
            <Sparkles size={14} /> {aiBezig ? (uk ? 'Синтезую зміни…' : 'Voorstel maken…') : (uk ? 'Згенерувати пропозицію ШІ' : 'AI-voorstel genereren')}
          </button>

          {aiUitkomst && (
            <div className='sb-aria-preview-kaart'>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <strong>{aiUitkomst.voorstel.samenvatting}</strong>
                <span className='sb-aria-patch-badge'>
                  {aiUitkomst.bron} · {aiUitkomst.patches.length} RFC 6902 · 0 €
                </span>
              </div>
              {aiUitkomst.uitlegTekst && (
                <p className='sb-aria-uitleg'>{aiUitkomst.uitlegTekst}</p>
              )}
              <div style={{ display: 'flex', gap: 8 }}>
                {onToepassenVoorstel && aiUitkomst.patches.length > 0 && (
                  <button type='button' className='primary' onClick={() => { onToepassenVoorstel(aiUitkomst); setAiUitkomst(null); }}>
                    <Check size={14} /> {uk ? 'Застосувати (Undo/Redo)' : 'Toepassen (Undo/Redo)'}
                  </button>
                )}
                <button type='button' className='secondary' onClick={() => { onAnnuleerVoorstel?.(); setAiUitkomst(null); }}>
                  <X size={14} /> {uk ? 'Скасувати' : 'Annuleren'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
