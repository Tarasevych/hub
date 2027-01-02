// Huis vNext — de pagina (vlag huis-vnext, migratie 0128), binnen de bestaande CanonicalChrome; de onderdelen zijn de tabbladen
// van de dienst huis (public/canonical-service.js). Eén woning tegelijk (keuze in de kop); zonder woning een eerlijke start;
// zonder integratie een eerlijke lege toestand met één knop. Alles via /api/huis/*; toestanden alleen zoals waargenomen.
import IntegratieStrook from '../integraties/IntegratieStrook'; // UI-013 fase 2: gedeelde verbindingenstrook (vlag integraties-catalogus-v2)
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Activity, AlertCircle, ArrowUp, Bot, Calculator, ChevronDown, CloudOff, Eye, Gauge, Home, LayoutGrid, Lightbulb, MoreHorizontal, PauseCircle, Plug, RefreshCw, Settings, ShieldCheck, SlidersHorizontal, Sparkles, Store, Wifi, Workflow } from 'lucide-react';
import { HUIS_TABS, HUIS_TAB_LABEL, type HuisTab } from '../../shared/huis-model';
import { HuisFout, gekozenWoning, huisClient, kiesWoning, type Overzicht as OverzichtUit } from './huis-client';
import { foutTekst, geledenTekst, serverFout, tr, useSmal, type Lang } from './tekst';
import { emitCanonicalNotice } from '../canoniek-meldingen';
import { canonicalNavigationUrl } from '../canoniek-navigatie';
import { useVlag } from '../functievlag-lezen';
import { api } from '../platform/client';
import { viewAccountForService } from '../domein-weergave-cache';
import { ecosystemSessionHint, ecosystemTabContext } from '../tab-context';
import { MaquetteAnkerRail, abonneerOpenLaag, type MaquetteAnkerItem } from '../maquette-kern';
import SectieKop, { type SectieKopStatistiek } from '../ontwerp/SectieKop';
import IcoonActieKnop from '../ontwerp/IcoonActieKnop';
import { useIsMaquette } from '../thema/gebruikThema';
import './huis.css';
// SEC-002 (g02): wie zelf nog geen woning heeft, ziet de uitnodigingen al op het startscherm (anders pas onder «Налаштування»).
import UitnodigingenVoorMij from './onderdelen/UitnodigingenVoorMij';
import { SkeletBlok } from '../platform/SkeletBlok';

const Overzicht = lazy(() => import('./onderdelen/Overzicht'));
const Kamers = lazy(() => import('./onderdelen/Kamers'));
const Apparaten = lazy(() => import('./onderdelen/Apparaten'));
const Scenes = lazy(() => import('./onderdelen/Sferen'));
const Automatiseringen = lazy(() => import('./onderdelen/Automatiseringen'));
const Beveiliging = lazy(() => import('./onderdelen/Beveiliging'));
const Energie = lazy(() => import('./onderdelen/Energie'));
const Gebeurtenissen = lazy(() => import('./onderdelen/Gebeurtenissen'));
const Integraties = lazy(() => import('./onderdelen/Integraties'));
const Assistent = lazy(() => import('./onderdelen/Assistent'));
const Instellingen = lazy(() => import('./onderdelen/Instellingen'));
const Showroom = lazy(() => import('./onderdelen/Toonzaal'));
const Planner = lazy(() => import('./onderdelen/Planner'));

export type OnderdeelProps = { lang: Lang; smal: boolean; woningId: string; ov: OverzichtUit; vernieuw: () => Promise<void>; toon: (t: string, soort?: 'ok' | 'fout') => void; naarTab: (t: HuisTab) => void };
const ICOON: Record<HuisTab, typeof Home> = { overview: Home, rooms: LayoutGrid, devices: Lightbulb, scenes: Sparkles, automations: Workflow, security: ShieldCheck, energy: Gauge, activity: Activity, integrations: Plug, assistant: Bot, settings: Settings, showroom: Store, planner: Calculator };

const HUIS_LAAG_SELECTOR = ".hv-laag, .hv-bevestig, [data-mq-laag-open='1'], dialog[open], [role='dialog'][aria-modal='true']";
const HUIS_LOKALE_PAUZE_SLEUTEL = 'mr:verbinden:lokale-pauze-wachtrij:v1';
type HuisLokalePauzeItem = { knooppuntId: string; bronGebeurtenisId: string; reden: string; gepauzeerdOpUtc: string; thuisVoorrangActief: boolean };
const leesHuisPauzeWachtrij = (): HuisLokalePauzeItem[] => {
  try {
    const r = JSON.parse(localStorage.getItem(HUIS_LOKALE_PAUZE_SLEUTEL) || '[]');
    if (!Array.isArray(r)) return [];
    return r
      .filter((x) => x && typeof x === 'object' && typeof x.bronGebeurtenisId === 'string' && typeof x.reden === 'string')
      .map((x) => ({
        knooppuntId: String(x.knooppuntId || 'edge-box-thuis').slice(0, 80),
        bronGebeurtenisId: String(x.bronGebeurtenisId).slice(0, 120),
        reden: String(x.reden).slice(0, 300),
        gepauzeerdOpUtc: String(x.gepauzeerdOpUtc || new Date().toISOString()),
        thuisVoorrangActief: Boolean(x.thuisVoorrangActief),
      }));
  } catch {
    return [];
  }
};
const schrijfHuisPauzeWachtrij = (lijst: HuisLokalePauzeItem[]) => {
  try {
    if (!lijst.length) localStorage.removeItem(HUIS_LOKALE_PAUZE_SLEUTEL);
    else localStorage.setItem(HUIS_LOKALE_PAUZE_SLEUTEL, JSON.stringify(lijst));
  } catch {
    /* сховище недоступне */
  }
};
const maakHuisPauzeBronId = () => {
  const deel =
    typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function'
      ? Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => b.toString(16).padStart(2, '0')).join('')
      : Math.random().toString(16).slice(2, 14);
  return `pauze-${Date.now()}-${deel}`;
};
const HUIS_CONNECT_WOORDEN = {
  uk: {
    titel: 'Домашній вузол Родинного зв’язку й пріоритет оселі',
    verbonden: 'Вузол підключено · домашня лінія під захистом',
    gepauzeerd: 'Вузол на паузі · пріоритет оселі активний',
    nietVerbonden: 'Вузол не підключено · локальна пауза працює автономно',
    uitleg: 'Домашній канал має безумовний пріоритет. Навіть якщо центральний сервер тимчасово недоступний, локальна пауза зберігається на пристрої й синхронізується однією подією з точним часом UTC після відновлення зв’язку.',
    redenLabel: 'Причина локальної паузи вузла',
    redenVoorbeeld: 'Відеодзвінок або навантаження домашньої мережі',
    standaardReden: 'Пріоритет домашньої лінії господаря',
    pauzeActie: 'Локальна пауза з пріоритетом дому',
    hervatActie: 'Відновити роботу вузла',
    journaalKoppeling: 'Журнал вузла в Родинному зв’язку',
    wachtrijMelding: 'У локальній черзі очікує синхронізації:',
    opgeslagenSync: 'Вузол поставлено на паузу й синхронізовано з журналом Родинного зв’язку.',
    hervatSync: 'Роботу домашнього вузла відновлено в журналі Родинного зв’язку.',
    opgeslagenLokaal: 'Локальну паузу збережено автономно. Вона передасться однією подією після відновлення API.',
  },
  nl: {
    titel: 'Thuisknooppunt van Gezinsverbinding en voorrang voor woning',
    verbonden: 'Knooppunt verbonden · thuislijn beschermd',
    gepauzeerd: 'Knooppunt gepauzeerd · voorrang woning actief',
    nietVerbonden: 'Knooppunt niet verbonden · lokale pauze werkt zelfstandig',
    uitleg: 'Het thuisnetwerk heeft onvoorwaardelijke voorrang. Ook wanneer de centrale API tijdelijk onbereikbaar is, wordt een lokale pauze op dit apparaat bewaard en na herstel als precies één gebeurtenis met UTC-tijdstip gesynchroniseerd.',
    redenLabel: 'Reden voor lokale knooppuntpauze',
    redenVoorbeeld: 'Videogesprek of belasting van het thuisnetwerk',
    standaardReden: 'Voorrang voor de thuislijn van de gastheer',
    pauzeActie: 'Lokale pauze met voorrang voor thuis',
    hervatActie: 'Knooppunt hervatten',
    journaalKoppeling: 'Knooppuntlogboek in Gezinsverbinding',
    wachtrijMelding: 'In lokale wachtrij voor synchronisatie:',
    opgeslagenSync: 'Het knooppunt is gepauzeerd en gesynchroniseerd met het logboek van Gezinsverbinding.',
    hervatSync: 'Het thuisknooppunt is hervat in het logboek van Gezinsverbinding.',
    opgeslagenLokaal: 'Lokale pauze zelfstandig bewaard. Wordt als één gebeurtenis verzonden zodra de API herstelt.',
  },
} as const;

function HuisConnectKnooppuntSectie({ lang }: { lang: Lang }) {
  const woorden = HUIS_CONNECT_WOORDEN[lang];
  const [knooppuntId, setKnooppuntId] = useState('edge-box-thuis');
  const [magBeheren, setMagBeheren] = useState(true);
  const [verbonden, setVerbonden] = useState(false);
  const [gepauzeerd, setGepauzeerd] = useState(false);
  const [reden, setReden] = useState('');
  const [wachtrij, setWachtrij] = useState<HuisLokalePauzeItem[]>(leesHuisPauzeWachtrij);
  const [statusMelding, setStatusMelding] = useState('');
  const [bezig, setBezig] = useState(false);
  const spoelRef = useRef(false);

  const isHuisAnoniem = () => {
    const scope = viewAccountForService('huis') || 'anon';
    return ecosystemSessionHint() === 'out' || scope === 'anon' || scope.startsWith('anon:');
  };

  const spoelWachtrij = useCallback(async (): Promise<number> => {
    if (isHuisAnoniem() || spoelRef.current) return 0;
    const huidig = leesHuisPauzeWachtrij();
    if (!huidig.length) return 0;
    spoelRef.current = true;
    let aantal = 0;
    const rest: HuisLokalePauzeItem[] = [];
    try {
      for (let i = 0; i < huidig.length; i += 1) {
        const item = huidig[i];
        try {
          await api.post('/api/owner/verbinden/knooppunt/pauze', {
            service: 'huis',
            tabContext: ecosystemTabContext(),
            sourceOrigin: location.origin,
            knooppuntId: item.knooppuntId,
            bronGebeurtenisId: item.bronGebeurtenisId,
            reden: item.reden,
            gepauzeerdOpUtc: item.gepauzeerdOpUtc,
            thuisVoorrangActief: item.thuisVoorrangActief,
          });
          aantal += 1;
        } catch {
          rest.push(...huidig.slice(i));
          break;
        }
      }
      schrijfHuisPauzeWachtrij(rest);
      setWachtrij(rest);
    } finally {
      spoelRef.current = false;
    }
    return aantal;
  }, []);

  const leesStand = useCallback(async () => {
    if (isHuisAnoniem()) return;
    await spoelWachtrij();
    try {
      const res = await api.post('/api/owner/verbinden/knooppunt/status', {
        service: 'huis',
        tabContext: ecosystemTabContext(),
        sourceOrigin: location.origin,
      });
      const d = (res.data && typeof res.data === 'object' ? res.data : {}) as Record<string, unknown>;
      const rol = String(d.rol || '');
      if (rol === 'familie' || rol === 'sponsor') {
        setMagBeheren(false);
        return;
      }
      setMagBeheren(true);
      setVerbonden(d.knooppuntVerbonden === true);
      setGepauzeerd(Boolean(d.gepauzeerd || d.knooppuntGepauzeerd));
      const id = String(d.knooppuntId || '').trim();
      if (id) setKnooppuntId(id);
    } catch {
      /* автономний режим господаря без центрального програмного інтерфейсу */
    }
  }, [spoelWachtrij]);

  useEffect(() => {
    void leesStand();
  }, [leesStand]);

  useEffect(() => {
    const bijOnline = () => {
      if (leesHuisPauzeWachtrij().length > 0) void leesStand();
    };
    const bijFocus = () => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        void leesStand();
      }
    };
    window.addEventListener('online', bijOnline);
    window.addEventListener('focus', bijFocus);
    document.addEventListener('visibilitychange', bijFocus);
    const timer =
      wachtrij.length > 0
        ? window.setInterval(() => {
            if (document.visibilityState === 'visible') void leesStand();
          }, 2500)
        : undefined;
    return () => {
      window.removeEventListener('online', bijOnline);
      window.removeEventListener('focus', bijFocus);
      document.removeEventListener('visibilitychange', bijFocus);
      if (timer !== undefined) window.clearInterval(timer);
    };
  }, [leesStand, wachtrij.length]);

  const startLokalePauze = async () => {
    if (bezig) return;
    setBezig(true);
    const gekozenReden = reden.trim() || woorden.standaardReden;
    const item: HuisLokalePauzeItem = {
      knooppuntId: knooppuntId.trim() || 'edge-box-thuis',
      bronGebeurtenisId: maakHuisPauzeBronId(),
      reden: gekozenReden,
      gepauzeerdOpUtc: new Date().toISOString(),
      thuisVoorrangActief: true,
    };
    setReden('');
    try {
      await spoelWachtrij();
      await api.post('/api/owner/verbinden/knooppunt/pauze', {
        service: 'huis',
        tabContext: ecosystemTabContext(),
        sourceOrigin: location.origin,
        knooppuntId: item.knooppuntId,
        bronGebeurtenisId: item.bronGebeurtenisId,
        reden: item.reden,
        gepauzeerdOpUtc: item.gepauzeerdOpUtc,
        thuisVoorrangActief: item.thuisVoorrangActief,
      });
      setGepauzeerd(true);
      setStatusMelding(woorden.opgeslagenSync);
      await leesStand();
    } catch {
      const bijgewerkt = [...leesHuisPauzeWachtrij(), item];
      schrijfHuisPauzeWachtrij(bijgewerkt);
      setWachtrij(bijgewerkt);
      setGepauzeerd(true);
      setStatusMelding(woorden.opgeslagenLokaal);
    } finally {
      setBezig(false);
    }
  };

  const hervatLokalePauze = async () => {
    if (bezig || isHuisAnoniem()) return;
    setBezig(true);
    try {
      await api.post('/api/owner/verbinden/knooppunt/pauze', {
        service: 'huis',
        tabContext: ecosystemTabContext(),
        sourceOrigin: location.origin,
        knooppuntId: knooppuntId.trim() || 'edge-box-thuis',
        hervat: true,
      });
      setGepauzeerd(false);
      setStatusMelding(woorden.hervatSync);
      await leesStand();
    } catch {
      /* автономний режим господаря без центрального програмного інтерфейсу */
    } finally {
      setBezig(false);
    }
  };

  if (!magBeheren) return null;
  const connectKnooppuntHref = canonicalNavigationUrl('connect', 'node', lang);
  const standChip = gepauzeerd || wachtrij.length > 0 ? woorden.gepauzeerd : verbonden ? woorden.verbonden : woorden.nietVerbonden;

  return (
    <section className='hv-blok' data-huis-connect-knooppunt='1' data-huis-connect-wachtrij={String(wachtrij.length)}>
      <div className='hv-rij' style={{ justifyContent: 'space-between' }}>
        <h3>
          <Wifi aria-hidden='true' />
          <span>{woorden.titel}</span>
        </h3>
        <span className={`hv-chip is-passief${verbonden && !gepauzeerd ? ' is-verbonden' : ''}`} data-huis-connect-stand='1'>
          {standChip}
        </span>
      </div>
      <p className='hv-hint'>{woorden.uitleg}</p>
      {wachtrij.length > 0 ? (
        <p className='hv-melding is-info' role='status' data-huis-connect-wachtrij-melding='1'>
          <PauseCircle aria-hidden='true' />
          <span>{`${woorden.wachtrijMelding} ${wachtrij.length} (${wachtrij[wachtrij.length - 1].gepauzeerdOpUtc})`}</span>
        </p>
      ) : null}
      {statusMelding ? (
        <p className='hv-melding is-ok' role='status' data-huis-connect-pauze-status='1'>
          <span>{statusMelding}</span>
        </p>
      ) : null}
      <form
        className='hv-rij'
        onSubmit={(e) => {
          e.preventDefault();
          void startLokalePauze();
        }}
      >
        <input
          value={reden}
          maxLength={300}
          aria-label={woorden.redenLabel}
          placeholder={woorden.redenVoorbeeld}
          onChange={(e) => setReden(e.target.value)}
          data-huis-connect-pauze-reden='1'
        />
        <button type='submit' className='hv-knop is-hoofd' disabled={bezig} data-huis-connect-pauze-knop='1'>
          <PauseCircle aria-hidden='true' />
          <span>{woorden.pauzeActie}</span>
        </button>
        {gepauzeerd && wachtrij.length === 0 ? (
          <button
            type='button'
            className='hv-knop'
            disabled={bezig}
            onClick={() => void hervatLokalePauze()}
            data-huis-connect-hervat-knop='1'
          >
            <Wifi aria-hidden='true' />
            <span>{woorden.hervatActie}</span>
          </button>
        ) : null}
        <a
          className='hv-knop'
          href={connectKnooppuntHref}
          data-huis-naar-connect-knooppunt='1'
          onClick={(e) => {
            if (leesHuisPauzeWachtrij().length === 0) return;
            e.preventDefault();
            void Promise.race([spoelWachtrij(), new Promise((r) => window.setTimeout(r, 1200))]).finally(() => {
              location.assign(connectKnooppuntHref);
            });
          }}
        >
          <span>{woorden.journaalKoppeling}</span>
        </a>
      </form>
    </section>
  );
}

type HeldTekst = {
  voor: readonly [string, string];
  cursief: readonly [string, string];
  secundairDoel: HuisTab;
};

const HUIS_HELD_START: Omit<HeldTekst, 'secundairDoel'> = {
  voor: ['Ваша оселя починається з', 'Uw woning begint met'],
  cursief: ['чистого аркуша.', 'een schone lei.'],
};

const HUIS_HELD_TEKSTEN: Record<HuisTab, HeldTekst> = {
  overview: {
    voor: ['Затишок дому та', 'Wooncomfort en'],
    cursief: ['справжні спостереження.', 'echte waarnemingen.'],
    secundairDoel: 'rooms',
  },
  rooms: {
    voor: ['Кімнати, поверхи й', 'Kamers, verdiepingen en'],
    cursief: ['живий план.', 'levende plattegrond.'],
    secundairDoel: 'devices',
  },
  devices: {
    voor: ['Кожен пристрій із', 'Elk apparaat met'],
    cursief: ['чесною свіжістю.', 'eerlijke versheid.'],
    secundairDoel: 'scenes',
  },
  scenes: {
    voor: ['Гармонія світла й тепла', 'Harmonie van licht en warmte'],
    cursief: ['одним дотиком.', 'met één aanraking.'],
    secundairDoel: 'automations',
  },
  automations: {
    voor: ['Зважена автоматика', 'Doordachte automatisering'],
    cursief: ['без замкнених петель.', 'zonder eindeloze lussen.'],
    secundairDoel: 'activity',
  },
  security: {
    voor: ['Спокій оселі під', 'Gemoedsrust onder'],
    cursief: ['рішенням людини.', 'menselijk besluit.'],
    secundairDoel: 'activity',
  },
  energy: {
    voor: ['Прозорий баланс', 'Heldere balans van'],
    cursief: ['енергії дому.', 'huisenergie.'],
    secundairDoel: 'devices',
  },
  activity: {
    voor: ['Послідовний літопис', 'Sluitend logboek van'],
    cursief: ['подій і команд.', 'gebeurtenissen en opdrachten.'],
    secundairDoel: 'security',
  },
  integrations: {
    voor: ['Прямий зв’язок із', 'Rechtstreekse verbinding met'],
    cursief: ['домашнім шлюзом.', 'uw thuisgateway.'],
    secundairDoel: 'devices',
  },
  assistant: {
    voor: ['Уважний порадник,', 'Zorgvuldige raadgever,'],
    cursief: ['де вирішуєте ви.', 'waarbij u beslist.'],
    secundairDoel: 'scenes',
  },
  settings: {
    voor: ['Мешканці, права й', 'Bewoners, rechten en'],
    cursief: ['спільний лад.', 'gedeelde orde.'],
    secundairDoel: 'integrations',
  },
  showroom: {
    voor: ['Наочний ланцюжок', 'Zichtbare keten van'],
    cursief: ['від датчика до дії.', 'sensor tot bevestiging.'],
    secundairDoel: 'overview',
  },
  planner: {
    voor: ['Продумана будова', 'Doordachte opbouw van'],
    cursief: ['майбутньої системи.', 'uw toekomstige systeem.'],
    secundairDoel: 'showroom',
  },
};

export default function HuisPagina({ lang, tab, onNavigateTab }: { lang: Lang; tab: string; onNavigateTab: (id: string) => void }) {
  const isMaquette = useIsMaquette();
  const connectFamilieAan = useVlag('connect-familie-v1', false);
  const [laagOpen, setLaagOpen] = useState(false);
  const smal = useSmal();
  const huidig: HuisTab = (HUIS_TABS as readonly string[]).includes(tab) ? (tab as HuisTab) : 'overview';
  const [woningen, setWoningen] = useState<Awaited<ReturnType<typeof huisClient.woningen>> | null>(null);
  const [woningId, setWoningId] = useState(gekozenWoning());
  const [ov, setOv] = useState<OverzichtUit | null>(null);
  const [fout, setFout] = useState('');
  const [nieuweNaam, setNieuweNaam] = useState('');
  const [bezig, setBezig] = useState(false);
  const [kiezer, setKiezer] = useState(false);
  // UI-005: de woningenlijst heeft drie eerlijke toestanden; bij een storing NIET doen alsof er geen woning is (dan geen formulier).
  const [lijstFout, setLijstFout] = useState('');
  const [naPlatform, setNaPlatform] = useState(false);
  const naamVeld = useRef<HTMLInputElement | null>(null);
  const laadTeller = useRef(0);

  // HUIS-001 (10.11.2026): elke uitkomst gaat naar het meldingencentrum van het platform (pop-up + regel in het paneel, dienst «Дім / Huis»),
  // niet meer naar een eigen regel die na 4,5 s spoorloos verdween. `context` zegt over welke woning het gaat.
  const woningNaam = useRef('');
  const toon = useCallback((t: string, soort: 'ok' | 'fout' = 'ok') => { emitCanonicalNotice({ text: t, kind: soort === 'fout' ? 'error' : 'success', source: 'huis', context: woningNaam.current || undefined }); }, []);
  const laadWoningen = useCallback(async () => {
    try { const w = await huisClient.woningen(); setWoningen(w); setFout(''); setLijstFout(''); const keuze = w.find((x) => x.id === woningId) ? woningId : (w[0]?.id ?? ''); if (keuze !== woningId) { setWoningId(keuze); kiesWoning(keuze); } }
    catch (e) { setLijstFout(foutTekst(lang, e instanceof HuisFout ? (serverFout(e.status) ? 'SERVER' : e.code) : 'NETWERK')); setWoningen(null); }
  }, [lang, woningId]);
  const vernieuw = useCallback(async () => {
    if (!woningId) { setOv(null); return; }
    const nr = ++laadTeller.current;
    try { const d = await huisClient.overzicht(woningId); if (nr === laadTeller.current) { setOv(d); setFout(''); } }
    catch (e) { if (nr === laadTeller.current) setFout(foutTekst(lang, e instanceof HuisFout ? (serverFout(e.status) ? 'SERVER' : e.code) : 'NETWERK')); }
  }, [woningId, lang]);
  useEffect(() => { void laadWoningen(); }, [laadWoningen]);
  useEffect(() => { void vernieuw(); }, [vernieuw]);
  // Polling (geen WS in deze release): elke 30 s de waarnemingen verversen zolang het tabblad zichtbaar is.
  useEffect(() => { const t = window.setInterval(() => { if (document.visibilityState === 'visible') void vernieuw(); }, 30_000); return () => window.clearInterval(t); }, [vernieuw]);
  const naarTab = useCallback((t: HuisTab) => onNavigateTab(t), [onNavigateTab]);
  woningNaam.current = woningen?.find((w) => w.id === woningId)?.naam ?? '';

  const maakWoning = async () => {
    const naam = nieuweNaam.trim(); if (!naam || bezig) return;
    setBezig(true);
    try { const w = await huisClient.woningNieuw(naam, lang); kiesWoning(w.id); setWoningId(w.id); setNieuweNaam(''); await laadWoningen(); toon(tr(lang, 'Оселю створено. Наступний крок — підключити Home Assistant.', 'Woning aangemaakt. Volgende stap: Home Assistant koppelen.')); if (naPlatform) { setNaPlatform(false); naarTab('integrations'); } }
    catch (e) { setFout(foutTekst(lang, e instanceof HuisFout ? (serverFout(e.status) ? 'SERVER' : e.code) : 'NETWERK')); } finally { setBezig(false); }
  };
  const kanaal = useMemo(() => {
    if (!ov) return { stand: 'laden', tekst: tr(lang, 'завантаження…', 'laden…') };
    if (!ov.integraties.length) return { stand: 'geen', tekst: tr(lang, 'шлюз не підключено', 'geen gateway') };
    const i = ov.integraties[0];
    const oud = i.hartslag ? Date.now() - Date.parse(i.hartslag) > 15 * 60_000 : true;
    if (i.stand === 'verbonden' && !oud) return { stand: 'lokaal', tekst: tr(lang, `локально · ${geledenTekst(lang, i.hartslag)}`, `lokaal · ${geledenTekst(lang, i.hartslag)}`) };
    if (i.stand === 'verbonden' && oud) return { stand: 'verouderd', tekst: tr(lang, `застаріло · ${geledenTekst(lang, i.hartslag)}`, `verouderd · ${geledenTekst(lang, i.hartslag)}`) };
    return { stand: i.stand, tekst: tr(lang, i.stand === 'geweigerd' ? 'відмовлено' : 'з перебоями', i.stand === 'geweigerd' ? 'geweigerd' : 'verzwakt') };
  }, [ov, lang]);

  const props: OnderdeelProps | null = ov && woningId ? { lang, smal, woningId, ov, vernieuw, toon, naarTab } : null;
  const onderdeel = () => {
    if (huidig === 'showroom') return <Showroom lang={lang} smal={smal} naarTab={naarTab} />;
    if (huidig === 'planner') return <Planner lang={lang} naarTab={naarTab} />;
    if (!props) return null;
    switch (huidig) {
      case 'rooms': return <Kamers {...props} />; case 'devices': return <Apparaten {...props} />; case 'scenes': return <Scenes {...props} />; case 'automations': return <Automatiseringen {...props} />;
      case 'security': return <Beveiliging {...props} />; case 'energy': return <Energie {...props} />; case 'activity': return <Gebeurtenissen {...props} />; case 'integrations': return <><IntegratieStrook lang={props.lang} dienst='huis' /><Integraties {...props} /></>;
      case 'assistant': return <Assistent {...props} />; case 'settings': return <Instellingen {...props} onWoningen={laadWoningen} />;
      default: return <Overzicht {...props} />;
    }
  };
  const Titel = ICOON[huidig];
  const [actiefAnker, setActiefAnker] = useState('hv-ov-tegels');
  const publiek = huidig === 'showroom' || huidig === 'planner';
  const zonderWoning = !publiek && Boolean(woningen && !woningen.length);

  useEffect(() => {
    if (zonderWoning) setActiefAnker('hv-start');
    else if (huidig === 'overview') setActiefAnker('hv-ov-tegels');
    else if (huidig === 'settings') setActiefAnker('hv-inst-woning');
    else setActiefAnker('hv-inhoud');
  }, [huidig, zonderWoning]);

  const springNaarSectie = useCallback(
    (id: string) => {
      if (id.startsWith('tab:')) {
        const doel = id.slice(4) as HuisTab;
        naarTab(doel);
        document.querySelector<HTMLElement>('.canonical-workspace')?.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      if (id === 'actie:vernieuw') {
        void vernieuw();
        return;
      }
      setActiefAnker(id);
      if (id === 'hv-boven') {
        document.querySelector<HTMLElement>('.canonical-workspace')?.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      if (typeof document !== 'undefined') {
        document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    },
    [naarTab, vernieuw],
  );

  useEffect(() => {
    if (!isMaquette || typeof document === 'undefined') {
      setLaagOpen(false);
      return;
    }
    return abonneerOpenLaag(HUIS_LAAG_SELECTOR, setLaagOpen, {
      wortel: 'documentElement',
      attributeFilter: ['open', 'hidden', 'class', 'aria-modal', 'data-mq-laag-open'],
    });
  }, [isMaquette, huidig]);

  const versApparaten = useMemo(() => {
    if (!ov?.apparaten.length) return 0;
    return ov.apparaten.filter((a) => a.toestanden.some((s) => s.waargenomenOp || s.ontvangenOp)).length;
  }, [ov]);

  const statistieken = useMemo<ReadonlyArray<SectieKopStatistiek>>(
    () => [
      { waarde: ov?.ruimtes.length ?? 0, label: tr(lang, 'Кімнат', 'Kamers') },
      { waarde: ov ? `${versApparaten}/${ov.apparaten.length}` : 0, label: tr(lang, 'Пристроїв (живих)', 'Apparaten (actueel)') },
      { waarde: ov?.scenes.length ?? 0, label: tr(lang, 'Сцен', 'Scènes') },
      { waarde: kanaal.tekst, label: tr(lang, 'Канал шлюзу', 'Gatewaykanaal') },
    ],
    [ov, versApparaten, kanaal.tekst, lang],
  );

  const ankerItems = useMemo<ReadonlyArray<MaquetteAnkerItem>>(() => {
    if (zonderWoning) {
      return [
        {
          id: 'hv-groep-start',
          label: tr(lang, 'Початок оселі', 'Startstappen'),
          standaardOpen: true,
          kinderen: [
            { id: 'hv-boven', label: tr(lang, 'На початок', 'Bovenaan'), icoon: <ArrowUp size={15} /> },
            { id: 'hv-kop', label: tr(lang, 'Заголовок', 'Kop'), icoon: <Home size={15} /> },
            { id: 'hv-start', label: tr(lang, 'Створення оселі', 'Woning aanmaken'), icoon: <Sparkles size={15} /> },
          ],
        },
        {
          id: 'hv-groep-verken',
          label: tr(lang, 'Огляд можливостей', 'Mogelijkheden'),
          kinderen: [
            { id: 'tab:showroom', label: tr(lang, 'Демонстраційна вітрина', 'Toonzaal bekijken'), icoon: <Store size={15} /> },
            { id: 'tab:planner', label: tr(lang, 'Планувальник системи', 'Structuurplanner'), icoon: <Calculator size={15} /> },
          ],
        },
      ];
    }

    if (huidig === 'overview') {
      return [
        {
          id: 'hv-groep-secties',
          label: tr(lang, 'Секції огляду', 'Overzichtsblokken'),
          standaardOpen: true,
          kinderen: [
            { id: 'hv-boven', label: tr(lang, 'На початок', 'Bovenaan'), icoon: <ArrowUp size={15} /> },
            { id: 'hv-ov-tegels', label: tr(lang, 'Показники дому', 'Kerncijfers'), icoon: <Gauge size={15} /> },
            { id: 'hv-ov-plan', label: tr(lang, 'План оселі', 'Plattegrond'), badge: ov?.ruimtes.length || undefined, icoon: <LayoutGrid size={15} /> },
            { id: 'hv-ov-scenes', label: tr(lang, 'Швидкі сцени', 'Snelle scènes'), badge: ov?.scenes.length || undefined, icoon: <Sparkles size={15} /> },
            { id: 'hv-ov-recent', label: tr(lang, 'Останні події', 'Recente gebeurtenissen'), badge: ov?.gebeurtenissen.length || undefined, icoon: <Activity size={15} /> },
          ],
        },
        {
          id: 'hv-groep-acties',
          label: tr(lang, 'Швидкі дії', 'Snelle acties'),
          standaardOpen: true,
          kinderen: [
            { id: 'actie:vernieuw', label: tr(lang, 'Оновити спостереження', 'Waarnemingen verversen'), icoon: <RefreshCw size={15} /> },
            { id: 'tab:devices', label: tr(lang, 'Усі пристрої', 'Alle apparaten'), badge: ov?.apparaten.length || undefined, icoon: <Lightbulb size={15} /> },
            { id: 'tab:integrations', label: tr(lang, 'Шлюз та інтеграції', 'Gateway en koppelingen'), icoon: <Plug size={15} /> },
            { id: 'tab:settings', label: tr(lang, 'Налаштування оселі', 'Woninginstellingen'), icoon: <Settings size={15} /> },
          ],
        },
      ];
    }

    if (huidig === 'settings') {
      return [
        {
          id: 'hv-groep-inst',
          label: tr(lang, 'Розділи налаштувань', 'Instellingsblokken'),
          standaardOpen: true,
          kinderen: [
            { id: 'hv-boven', label: tr(lang, 'На початок', 'Bovenaan'), icoon: <ArrowUp size={15} /> },
            { id: 'hv-inst-woning', label: tr(lang, 'Назва і поверхи', 'Woning en verdiepingen'), icoon: <Home size={15} /> },
            { id: 'hv-inst-leden', label: tr(lang, 'Учасники й запрошення', 'Leden en uitnodigingen'), icoon: <SlidersHorizontal size={15} /> },
            { id: 'hv-inst-nieuw', label: tr(lang, 'Ще одна оселя', 'Nog een woning'), icoon: <Sparkles size={15} /> },
          ],
        },
        {
          id: 'hv-groep-acties',
          label: tr(lang, 'Дії сторінки', 'Acties'),
          standaardOpen: true,
          kinderen: [
            { id: 'actie:vernieuw', label: tr(lang, 'Оновити стан', 'Status verversen'), icoon: <RefreshCw size={15} /> },
            { id: 'tab:overview', label: tr(lang, 'До огляду оселі', 'Naar huisoverzicht'), icoon: <Home size={15} /> },
            { id: 'tab:integrations', label: tr(lang, 'Шлюз оселі', 'Thuisgateway'), icoon: <Plug size={15} /> },
          ],
        },
      ];
    }

    const ActiefIcoon = ICOON[huidig];
    const acties: MaquetteAnkerItem[] = [];
    if (!publiek) {
      acties.push({ id: 'actie:vernieuw', label: tr(lang, 'Оновити спостереження', 'Waarnemingen verversen'), icoon: <RefreshCw size={15} /> });
    }
    acties.push({ id: 'tab:overview', label: tr(lang, 'До огляду оселі', 'Naar huisoverzicht'), icoon: <Home size={15} /> });
    if (!publiek && huidig !== 'devices') {
      acties.push({ id: 'tab:devices', label: tr(lang, 'Пристрої', 'Apparaten'), badge: ov?.apparaten.length || undefined, icoon: <Lightbulb size={15} /> });
    }
    if (!publiek && huidig !== 'integrations') {
      acties.push({ id: 'tab:integrations', label: tr(lang, 'Шлюз та інтеграції', 'Gateway en koppelingen'), icoon: <Plug size={15} /> });
    }
    if (huidig === 'showroom') {
      acties.push({ id: 'tab:planner', label: tr(lang, 'Планувальник системи', 'Structuurplanner'), icoon: <Calculator size={15} /> });
    } else if (huidig === 'planner') {
      acties.push({ id: 'tab:showroom', label: tr(lang, 'Демонстраційна вітрина', 'Toonzaal bekijken'), icoon: <Store size={15} /> });
    }

    return [
      {
        id: 'hv-groep-secties',
        label: tr(lang, 'На цій сторінці', 'Op deze pagina'),
        standaardOpen: true,
        kinderen: [
          { id: 'hv-boven', label: tr(lang, 'На початок', 'Bovenaan'), icoon: <ArrowUp size={15} /> },
          { id: 'hv-kop', label: tr(lang, 'Заголовок і шлюз', 'Kop en gateway'), icoon: <SlidersHorizontal size={15} /> },
          { id: 'hv-inhoud', label: tr(lang, HUIS_TAB_LABEL[huidig][0], HUIS_TAB_LABEL[huidig][1]), icoon: <ActiefIcoon size={15} /> },
        ],
      },
      {
        id: 'hv-groep-acties',
        label: tr(lang, 'Супутні дії', 'Verwante acties'),
        standaardOpen: true,
        kinderen: acties,
      },
    ];
  }, [huidig, lang, ov?.apparaten.length, ov?.gebeurtenissen.length, ov?.ruimtes.length, ov?.scenes.length, publiek, zonderWoning]);

  const heldTekst = zonderWoning ? HUIS_HELD_START : HUIS_HELD_TEKSTEN[huidig];
  const heldPrimair = zonderWoning
    ? { label: tr(lang, 'Назвати оселю', 'Woning benoemen'), onClick: () => naamVeld.current?.focus() }
    : huidig === 'overview'
      ? {
          label: ov && !ov.integraties.length ? tr(lang, 'Підключити шлюз', 'Gateway koppelen') : tr(lang, 'До пристроїв', 'Naar apparaten'),
          onClick: () => naarTab(ov && !ov.integraties.length ? 'integrations' : 'devices'),
        }
      : huidig === 'showroom'
        ? { label: tr(lang, 'Планувальник структури', 'Structuurplanner'), onClick: () => naarTab('planner') }
        : huidig === 'planner'
          ? { label: tr(lang, 'Демонстраційна вітрина', 'Demonstratietoonzaal'), onClick: () => naarTab('showroom') }
          : { label: tr(lang, 'До огляду оселі', 'Naar huisoverzicht'), onClick: () => naarTab('overview') };

  const heldSecundair = zonderWoning
    ? { label: tr(lang, 'Переглянути вітрину', 'Toonzaal bekijken'), onClick: () => naarTab('showroom') }
    : {
        label: tr(lang, HUIS_TAB_LABEL[HUIS_HELD_TEKSTEN[huidig].secundairDoel][0], HUIS_TAB_LABEL[HUIS_HELD_TEKSTEN[huidig].secundairDoel][1]),
        onClick: () => naarTab(HUIS_HELD_TEKSTEN[huidig].secundairDoel),
      };

  return (
    <section
      id='hv-boven'
      className={`hv${smal ? ' is-smal' : ''}${isMaquette ? ' mq-schil huis-maquette-wikkel' : ''}`}
      data-hv-pagina={huidig}
      data-mq-dienst={isMaquette ? 'huis' : undefined}
      aria-labelledby='hv-kop'
    >
      {isMaquette ? (
        <SectieKop
          key={'huis-held-' + huidig}
          id='huis-maquette-held'
          dienst='huis'
          lang={lang}
          titelVoor={tr(lang, heldTekst.voor[0], heldTekst.voor[1])}
          titelCursief={tr(lang, heldTekst.cursief[0], heldTekst.cursief[1])}
          statistieken={statistieken}
          primair={heldPrimair}
          secundair={heldSecundair}
        />
      ) : null}

      <header className='hv-kop'>
        <div className='hv-kop-tekst'>
          {isMaquette ? (
            <h2 id='hv-kop'><Titel aria-hidden='true' />{tr(lang, HUIS_TAB_LABEL[huidig][0], HUIS_TAB_LABEL[huidig][1])}{publiek ? <span className='hv-demo-label' data-hv-demo-label='1'>{tr(lang, 'Демо', 'Demo')}</span> : null}</h2>
          ) : (
            <h1 id='hv-kop'><Titel aria-hidden='true' />{tr(lang, HUIS_TAB_LABEL[huidig][0], HUIS_TAB_LABEL[huidig][1])}{publiek ? <span className='hv-demo-label' data-hv-demo-label='1'>{tr(lang, 'Демо', 'Demo')}</span> : null}</h1>
          )}
          {publiek ? <p className='hv-hint'>{tr(lang, 'Демонстраційний розділ: лише ілюстративні дані, жодних команд і жодного зв’язку з вашими пристроями.', 'Demonstratie: alleen illustratieve gegevens, geen opdrachten en geen verbinding met uw apparaten.')}</p>
            : woningen && woningen.length > 0 ? (
              <div className='hv-kop-woning'>
                {woningen.length > 1 ? (
                  <div className='hv-kiezer'>
                    <button type='button' className='hv-knop is-klein' aria-haspopup='listbox' aria-expanded={kiezer} onClick={() => setKiezer((v) => !v)} data-hv-woning-kiezer='1'><Home aria-hidden='true' />{woningen.find((w) => w.id === woningId)?.naam ?? '…'}<ChevronDown aria-hidden='true' /></button>
                    {kiezer ? <ul role='listbox' className='hv-kiezer-lijst'>{woningen.map((w) => <li key={w.id} role='option' aria-selected={w.id === woningId}><button type='button' onClick={() => { setWoningId(w.id); kiesWoning(w.id); setKiezer(false); }}>{w.naam}</button></li>)}</ul> : null}
                  </div>
                ) : <span className='hv-kop-naam'><Home aria-hidden='true' />{woningen[0].naam}</span>}
                <button type='button' className={`hv-kanaal is-${kanaal.stand}`} onClick={() => naarTab('integrations')} title={tr(lang, 'Стан каналу — відкрити інтеграції', 'Kanaalstatus — integraties openen')} data-hv-kanaal={kanaal.stand}><span aria-hidden='true' />{kanaal.tekst}</button>
                <IcoonActieKnop label={tr(lang, 'Оновити', 'Verversen')} icoon={<RefreshCw size={16} aria-hidden='true' />} onClick={() => void vernieuw()} data-hv-vernieuw='1' />
              </div>
            ) : null}
        </div>
      </header>
      {fout ? <p className='hv-melding is-fout' role='alert'><AlertCircle aria-hidden='true' />{fout}</p> : null}
      {connectFamilieAan && huidig === 'overview' ? <HuisConnectKnooppuntSectie lang={lang} /> : null}

      {!publiek && lijstFout ? (
        <section className='hv-foutkaart' role='alert' data-hv-fout-kaart='1'>
          <CloudOff aria-hidden='true' />
          <div>
            <h2>{tr(lang, 'Розумний будинок зараз не відповідає', 'Het slimme huis antwoordt nu niet')}</h2>
            <p>{lijstFout} {tr(lang, 'Ваші дані в безпеці — нічого не змінено.', 'Uw gegevens zijn veilig — er is niets gewijzigd.')}</p>
          </div>
          <button type='button' className='hv-knop' onClick={() => { setLijstFout(''); void laadWoningen(); }} data-hv-opnieuw='1'><RefreshCw aria-hidden='true' />{tr(lang, 'Спробувати ще раз', 'Opnieuw proberen')}</button>
        </section>
      ) : null}
      {!publiek && !lijstFout && woningen === null ? <SkeletBlok lang={lang} variant='kaarten' aantal={3} hoogte={96} dataAttrs={{ 'data-hv-laden': '1' }} /> : null}

      {!publiek && woningen && !woningen.length ? (
        <section id='hv-start' className='hv-start' data-hv-start='1' aria-labelledby='hv-start-kop'>
          <div className='hv-start-kop'>
            <h2 id='hv-start-kop'>{tr(lang, 'Ваш розумний будинок — в одному місці', 'Uw slimme huis — op één plek')}</h2>
            <p>{tr(lang, 'Кімнати, пристрої, сцени й події. Показуємо лише те, що справді повідомив ваш шлюз, — без вигаданих станів.', 'Kamers, apparaten, scènes en gebeurtenissen. We tonen alleen wat uw gateway echt meldt — geen verzonnen toestanden.')}</p>
          </div>
          <UitnodigingenVoorMij lang={lang} toon={toon} naAanvaarden={async (id) => { kiesWoning(id); setWoningId(id); await laadWoningen(); }} />
          <div className='hv-start-acties'>
            <div className='hv-start-actie is-hoofd' data-hv-actie='woning'>
              <span className='hv-start-icoon' aria-hidden='true'><Home /></span>
              <h3>{tr(lang, 'Створити оселю', 'Woning aanmaken')}</h3>
              <p>{tr(lang, 'Дайте їй назву — далі додасте кімнати.', 'Geef haar een naam — daarna voegt u kamers toe.')}</p>
              <form onSubmit={(e) => { e.preventDefault(); void maakWoning(); }} className='hv-start-vorm'>
                <input ref={naamVeld} value={nieuweNaam} maxLength={80} placeholder={tr(lang, 'Напр. «Дім у Генті»', 'Bv. «Huis in Gent»')} aria-label={tr(lang, 'Назва оселі', 'Naam van de woning')} onChange={(e) => setNieuweNaam(e.target.value)} data-hv-woning-naam='1' />
                <button type='submit' className='hv-knop is-hoofd' disabled={!nieuweNaam.trim() || bezig} aria-busy={bezig || undefined} data-hv-woning-maak='1'>{bezig ? tr(lang, 'Створюємо…', 'Bezig…') : tr(lang, 'Створити', 'Aanmaken')}</button>
              </form>
            </div>
            <div className='hv-start-actie' data-hv-actie='platform'>
              <span className='hv-start-icoon' aria-hidden='true'><Plug /></span>
              <h3>{tr(lang, 'Підключити платформу', 'Platform koppelen')}</h3>
              <p>{tr(lang, 'Home Assistant: пристрої та їхні справжні стани.', 'Home Assistant: apparaten en hun echte toestanden.')}</p>
              <button type='button' className='hv-knop' onClick={() => { setNaPlatform(true); naamVeld.current?.focus(); }} data-hv-platform='1'>{tr(lang, 'Підключити', 'Koppelen')}</button>
              {naPlatform ? <p className='hv-start-uitleg' role='status' data-hv-platform-uitleg='1'>{tr(lang, 'Спершу назвіть оселю ліворуч — одразу після цього відкриється підключення.', 'Geef eerst de woning een naam — daarna opent het koppelen meteen.')}</p> : null}
            </div>
            <div className='hv-start-actie' data-hv-actie='demo'>
              <span className='hv-start-icoon' aria-hidden='true'><Eye /></span>
              <h3>{tr(lang, 'Переглянути демонстрацію', 'Demonstratie bekijken')}</h3>
              <p>{tr(lang, 'Приклад оселі з вигаданими даними, без ваших пристроїв.', 'Een voorbeeldwoning met verzonnen gegevens, zonder uw apparaten.')}</p>
              <button type='button' className='hv-knop' onClick={() => naarTab('showroom')} data-hv-demo='1'>{tr(lang, 'Відкрити демо', 'Demo openen')}</button>
            </div>
          </div>
          <ul className='hv-start-mogelijk' aria-label={tr(lang, 'Що вміє розумний будинок', 'Wat het slimme huis kan')}>
            <li><LayoutGrid aria-hidden='true' />{tr(lang, 'Кімнати й план', 'Kamers en plattegrond')}</li>
            <li><Sparkles aria-hidden='true' />{tr(lang, 'Сцени одним дотиком', 'Scènes met één tik')}</li>
            <li><ShieldCheck aria-hidden='true' />{tr(lang, 'Замки й охорона — лише з вашим підтвердженням', 'Sloten en alarm — alleen met uw bevestiging')}</li>
            <li><Activity aria-hidden='true' />{tr(lang, 'Журнал подій', 'Logboek van gebeurtenissen')}</li>
          </ul>
          <p className='hv-start-echt'><span><span className='hv-merk is-echt'>{tr(lang, 'Справжнє', 'Echt')}</span> {tr(lang, 'ваша оселя й дані шлюзу', 'uw woning en gegevens van de gateway')}</span><span><span className='hv-merk is-demo'>{tr(lang, 'Демо', 'Demo')}</span> {tr(lang, 'лише приклад, нічим не керує', 'alleen voorbeeld, bedient niets')}</span></p>
        </section>
      ) : null}

      <div id='hv-inhoud' className='hv-inhoud'>
        <Suspense fallback={<SkeletBlok lang={lang} variant='kaarten' aantal={4} hoogte={104} />}>
          {publiek || (woningen && woningen.length && !ov) ? (publiek ? onderdeel() : <SkeletBlok lang={lang} variant='kaarten' aantal={4} hoogte={104} />) : onderdeel()}
        </Suspense>
      </div>

      {smal ? (
        <nav className='hv-onderbalk' aria-label={tr(lang, 'Розділи', 'Onderdelen')}>
          {(['overview', 'rooms', 'devices', 'scenes'] as HuisTab[]).map((t) => { const I = ICOON[t]; return <button key={t} type='button' className={huidig === t ? 'is-actief' : ''} aria-current={huidig === t ? 'page' : undefined} onClick={() => naarTab(t)} data-hv-onderbalk={t}><I aria-hidden='true' /><span>{tr(lang, HUIS_TAB_LABEL[t][0], HUIS_TAB_LABEL[t][1])}</span></button>; })}
          <details className='hv-onderbalk-meer'>
            <summary aria-label={tr(lang, 'Інші розділи', 'Meer onderdelen')}><MoreHorizontal aria-hidden='true' /><span>{tr(lang, 'Ще', 'Meer')}</span></summary>
            <div className='hv-onderbalk-menu'>
              {(['automations', 'security', 'energy', 'activity', 'integrations', 'assistant', 'settings', 'showroom', 'planner'] as HuisTab[]).map((t) => { const I = ICOON[t]; return <button key={t} type='button' onClick={(e) => { naarTab(t); (e.currentTarget.closest('details') as HTMLDetailsElement).open = false; }}><I aria-hidden='true' />{tr(lang, HUIS_TAB_LABEL[t][0], HUIS_TAB_LABEL[t][1])}</button>; })}
            </div>
          </details>
        </nav>
      ) : null}

      {isMaquette && !smal && !laagOpen && !kiezer && (publiek || (woningen && woningen.length > 0 && !lijstFout)) ? (
        <MaquetteAnkerRail
          lang={lang}
          opslagSleutel='huis-anker'
          titel={tr(lang, 'На цій сторінці', 'Op deze pagina')}
          ondertitel={tr(lang, 'Перетягніть до зручного краю', 'Sleep naar een gewenste rand')}
          items={ankerItems}
          actief={actiefAnker}
          onKies={springNaarSectie}
        />
      ) : null}
    </section>
  );
}
