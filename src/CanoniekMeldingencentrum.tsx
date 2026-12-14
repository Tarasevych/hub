import { AppWindow, Archive, ArrowLeft, Bell, CheckCheck, ChevronDown, CircleCheck, Clock3, Cloud, Database, Ellipsis, History, Info, List, Mail, RefreshCw, RotateCcw, Save, Search, ShieldCheck, SlidersHorizontal, TriangleAlert, Undo2, Users, Volume2, VolumeX, X } from 'lucide-react';
import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { api } from './platform/client';
import { meldingLichaam } from './meldingen/sessie-context';
import { readSharedPreferences, writeSharedPreferences } from './gedeelde-voorkeuren';
import {
  CANONICAL_NOTICE_EVENT, MELDINGEN_OPENEN_EVENT, SAMENVOEG_MS, isBronDuplicaat, leesBijTonen, losOpEerdere, popupLevensduurMs, registerCanonicalNoticeAction, releaseCanonicalNoticeAction,
  samenvoegDoel, samenvoegSleutel, uniekOpId, voegHerhalingToe, type CanonicalNoticeAction, type CanonicalNoticeDetailIcon, type CanonicalNoticeInput, type CanonicalNoticeKind,
  type CanonicalServerNotification, type RecentePopup,
} from './canoniek-meldingen';
import './canoniek-meldingencentrum.css';
import { historyKey, leesOpslag, normalizeDetails, normalizeLink, readRows, werkRijenBij, type BewaardeRij } from './meldingen/lokale-rijen';
import { fractie, gepauzeerd, klaar, nieuweAftelling, pauze as pauzeAftelling, tik as tikAftelling, verleng, type Aftelling, type PauzeBron } from './meldingen/aftelling';
// UI-007 (29.10.2026): vlag `meldingen-v2` (standaard UIT) — compact aandachtscentrum in hetzelfde paneel; zonder vlag alles zoals het was.
const MeldingenV2 = lazy(() => import('./meldingen/v2/MeldingenV2'));
import { useMeldingenV2, meldingenV2Nu } from './meldingen/v2/vlag';
import { useLeverRegels, nietStorenActief, regelsNu, bewaarRegels } from './meldingen/v2/regels-opslag';
import { geldendeRegel, zetNietStoren, zetRegel } from '../shared/meldingen-v2/beleid';
import { dienstVan } from './meldingen/v2/omzetten';
import { bouwModel } from './meldingen/v2/model';
import { useStatusStand, wijzigStatus } from './meldingen/v2/status-opslag';
import { pasStatusToe } from '../shared/meldingen-v2/status';
import { belAantal } from '../shared/meldingen-v2/bel-teller';
import { sectieLijst } from '../shared/meldingen-v2/secties';
import NotificationPanelBody from './MeldingenpaneelInhoud';
import { activiteitContext, activityTitle, sectieLink, useConnectorActivity } from './connector-activiteit';
import { isAnonMeldingScope } from '../shared/meldingen-ruimte';
import { activiteitenVanSfeer, type MeldingSfeer } from '../shared/meldingen-soorten';
import { zetTechActiviteit } from './meldingen/tech-meldingen-opslag';
import { pijlNaarBel, placeNear, zonderDok, type Pijl } from './melding-positie';
import { zichtbaarKader, volgKader } from './platform/vast-kader';
import { styleOf } from './melding-stijl';
import { menselijkeTitel, tegelKleur } from './meldingen/toast-weergave';
import { Logo } from './mcp-ui';
// IDENTITEIT-015 (kaart-stille-uren): тихі години для всього центру — без спливання й звуку, після кінця один підсумок.
import { samenvattingTekst, stilNu, type StilVoorkeur } from '../shared/stille-uren';
import { stilAfronden, stilTellen } from './meldingen/stille-uren-opslag';
// 25.10.2026: de bel staat in een ZONE van de pagina (shared/plaatsing.ts) — standaard rechts van de foto (computer: bovenbalk; telefoon:
// kop van het menu). Geen eigen positie (x,y) meer vanaf de hoek van het scherm, geen eigen slepen: <Plek> en src/plaatsing/plaats-slepen.ts.
import { Plek } from './plaatsing/Plek';
import { plaatsStaat, usePlaatsStaat, zetBelTeller } from './plaatsing/plaatsing-staat';
import { terugzetten } from '../shared/plaatsing';
import { zetZijbalk } from './zijbalk-voorkeuren';
import { focusbaar, focusVerloren, houdTab, menuToets } from './platform/toegankelijk';
import './toegankelijk.css';
// Per type geluid/pop-up/tonen/blijft staan/duur (shared/melding-typen.ts) en de ene regel naar het technische paneel (shared/melding-soorten.ts).
import { isKritiekType, typeInfo, voorkeurVoor, type MeldingType, type TypeVoorkeur } from '../shared/melding-typen';
import { itemVanLink } from '../shared/menu-meldingen';
import { tellerWegklikken, useMenuTellers } from './menu-meldingen-opslag';
import { soortInfo, typeVanBron } from '../shared/melding-soorten';
const MeldingVoorkeurenPaneel = lazy(() => import('./meldingen/MeldingVoorkeurenPaneel'));
import { openTechMeldingen } from './meldingen/tech-meldingen-opslag';
import { techSamenvattingTekst } from './meldingen/samenvatting';
import { useTech } from './tech/tech-opslag';
import { useHuidigeRuimte, ruimteFilterActief } from './tech/ruimtes/ruimte-signaal';
import './meldingen/ecosysteem/meldingen-ecosysteem.css';
import { useEcosysteemModusActief, useMeldingEcosysteem, zetEcosysteemModusActief } from './meldingen/ecosysteem/ecosysteem-opslag';
import type MeldingenPortaalType from './meldingen/ecosysteem/MeldingenPortaal';
const MeldingenPortaal = lazy(() => import('./meldingen/ecosysteem/MeldingenPortaal'));
import { abonneerPaginaSignalen, haalPaginaSignalenOp, meldingInTaal, voerPaginaSignaalActieUit, type PaginaSignaal } from './canoniek-meldingen';
import { dienstVanHostnaam } from '../shared/foutuitleg';
import { SUBDOMEINEN, type MeldingSubdomein } from '../shared/meldingen-ecosysteem';
import { detecteerLiveVoortgang, isInvoerElementActief, magToastNuTonen } from '../shared/meldingen-puls/kern';
import { useVlag } from './functievlag-lezen';
import { leesMeldingWeergaveKeuze, useMeldingWeergaveKeuze } from './meldingen/weergave-keuze';
import Merk from './merk/Merk';
import { controleerUitgaandePostOpSubdomein, UITGAANDE_POST_COOKIE, UITGAANDE_POST_EVENT } from './mail/uitgaande-post-achtergrond';
import { abonneerUitrolAchtergrond, getUitrolAchtergrondSnapshot } from './platform/uitrol-achtergrond-beheer';

const naarMeldingSubdomein = (dienst: string): MeldingSubdomein => {
  const norm = dienst === 'identity' ? 'id' : dienst;
  return (SUBDOMEINEN as readonly string[]).includes(norm) ? (norm as MeldingSubdomein) : 'hub';
};

type Retained = BewaardeRij;

type Active = CanonicalNoticeInput & {
  id: string;
  kind: CanonicalNoticeKind;
  createdAt: number;
  expanded: boolean;
  origin: 'prop' | 'event';
  stil?: boolean;
  /** Hoe lang de pop-up staat in ms; null = blijft staan tot u sluit. */
  levensduurMs: number | null;
  /** Bij een servermelding: die wordt gelezen zodra de pop-up op het scherm staat (behalve beveiliging, zie leesBijTonen). */
  serverId?: string;
};

type Props = {
  lang: 'uk' | 'nl';
  scope: string;
  notice?: CanonicalNoticeInput | null;
  serverItems?: CanonicalServerNotification[];
  onDismissNotice?: (text: string) => void;
  onReadServer?: (id: string) => void | Promise<void>;
  onReadAllServer?: () => void | Promise<void>;
  /** Keuzes per type (zijbalk.meldingen.soorten). */
  typen?: Partial<Record<MeldingType, TypeVoorkeur>>;
  /** Alleen in de accountruimte: technische serverMeldingen (de server levert ze alleen met technisch profiel) → één regel + geluid/opduiken. */
  techItems?: CanonicalServerNotification[];
  /** 22.10.2026: sfeer van DEZE bel (shared/meldingen-soorten.ts): de bel toont alleen activiteiten van haar eigen sfeer; technische gaan naar het paneel in de band. */
  sfeer?: MeldingSfeer;
  /** IDENTITEIT-015: stille uren (zijbalk.meldingen.stil): geen pop-up en geen geluid (beveiliging wel), daarna één samenvatting. */
  stil?: StilVoorkeur;
  /** HERSTEL-001 (MELD-9): повідомляє оболонці про відкриття головного вікна сповіщень (щоб на телефоні прибрати шухляду позаду). */
  onOpenPanel?: () => void;
};

/**
 * Uitleg als een fout of waarschuwing geen eigen uitleg meegeeft: de melding blijft niet zonder richting. INTEG-001: met het onderdeel erin
 * (waar u het oplost) en de knop eronder, niet het algemene «відкрийте розділ».
 */
const uitlegStandaard = (lang: 'uk' | 'nl', onderdeel: string): string => (lang === 'uk'
  ? `Що зробити: спробуйте ще раз у розділі «${onderdeel}»; якщо збій повториться, перевірте там підключення та вхід. Подробиці — у панелі сповіщень.`
  : `Wat nu: probeer het opnieuw in «${onderdeel}»; blijft het mislukken, controleer daar de koppeling en de aanmelding. Details staan in het meldingenpaneel.`);

const DETAIL_ICON_COMPONENTS: Record<CanonicalNoticeDetailIcon, typeof Info> = {
  scope: ShieldCheck, query: Search, server: Database, provider: Mail, results: List, durable: History, request: Cloud, saved: Save, cursor: RefreshCw, duration: Clock3, accounts: Users, error: TriangleAlert,
};

/** Lagen met een eigen Esc-afhandeling: zit de focus daarin (of op een menu-item waarvan de «bel» open staat), dan laat het paneel Esc aan hen (één Esc = één laag). */
const ANDERE_ESC_LAGEN = '.menu-bellen,.plaats-acties,.menu-acties,.zk-uitklap,[role="menu"],[role="listbox"]';

export default function CanonicalNotificationCenter(p: Props) {
  const vlagV2 = useVlag('meldingen-v2', false);
  const vlagUitlegV3 = useVlag('meldingen-uitleg-v3', false);
  const weergaveKeuze = useMeldingWeergaveKeuze();
  const oudeTestStand = typeof location !== 'undefined' && /[?&]v2=[01]\b/.test(location.search);
  const eenheidPuls = !oudeTestStand && weergaveKeuze.stijl !== 'v2';
  const v2 = useMeldingenV2() || (oudeTestStand ? vlagV2 : weergaveKeuze.stijl === 'v2' || vlagV2);
  const uitlegV3Actief = weergaveKeuze.eigenUitleg ? weergaveKeuze.uitlegV3 : vlagUitlegV3;
  const aangemeld = !isAnonMeldingScope(p.scope);
  const v2Regels = useLeverRegels(aangemeld && (v2 || eenheidPuls));
  // INTEG-001: de blijvende status (archief, opgelost) geldt nu voor elk paneel, niet alleen met de vlag meldingen-uitleg-v3: «Очистити»
  // en «Архів» moeten overal werken. Alleen voor een aangemeld account (anders is er geen server-status).
  const v3Status = useStatusStand(!isAnonMeldingScope(p.scope));
  const t = (uk: string, nl: string) => (p.lang === 'uk' ? uk : nl);
  const formatTime = (value: number) => new Date(value).toLocaleString(p.lang === 'uk' ? 'uk-UA' : 'nl-BE');
  const prefs = readSharedPreferences();
  const belPlek = usePlaatsStaat().indeling.plek.bel || '';
  const [sound, setSound] = useState(prefs.notificationSound !== false);
  const [retained, setRetained] = useState<Retained[]>(() => readRows(p.scope));
  const [active, setActive] = useState<Active | null>(null);
  const vensterModusActief = useEcosysteemModusActief();
  const ecosysteemActief = eenheidPuls || vensterModusActief;
  const [paginaSignalen, setPaginaSignalen] = useState<PaginaSignaal[]>(() => haalPaginaSignalenOp());
  const [toastVeegDx, setToastVeegDx] = useState(0);
  const toastVeegStartRef = useRef<{ x: number; y: number } | null>(null);
  const toastPointerVeegRef = useRef<{ x: number; y: number; id: number; moved: boolean } | null>(null);
  /** Pop-up staat stil (muis erop, vinger erop op het aanraakscherm, toetsenbordfocus erin of tabblad verborgen): de aftelling stopt. */
  const [paused, setPaused] = useState(false);
  const [vastgehoudenMetAanraking, setVastgehoudenMetAanraking] = useState(false);
  const [balkSegment, setBalkSegment] = useState<{ versie: number; duur: number; verstreken: number }>({ versie: 0, duur: 2000, verstreken: 0 });
  const [panelOpen, setPanelOpen] = useState(false);
  const [instellingen, setInstellingen] = useState(false);
  const [meer, setMeer] = useState(false);
  const meerRef = useRef(false);
  const meerKnopRef = useRef<HTMLButtonElement | null>(null);
  const tech = useTech();
  const ruimteNu = useHuidigeRuimte();
  const typenRef = useRef(p.typen);
  const [panelPos, setPanelPos] = useState<{ left: number; top: number; maxHeight?: number }>({ left: 8, top: 8 });
  const toastRef = useRef<HTMLElement | null>(null);
  const barRef = useRef<HTMLElement | null>(null);
  const [toastPos, setToastPos] = useState<{ left: number; top: number; maxHeight: number } | null>(null);
  const [viewportRev, setViewportRev] = useState(0);
  const activeRef = useRef<Active | null>(null);
  const queueRef = useRef<Active[]>([]);
  const laatsteTypMsRef = useRef(0);
  const typWachtTimerRef = useRef<number | undefined>(undefined);
  const [wachtOpTypPauze, setWachtOpTypPauze] = useState(0);
  const retainedRef = useRef<Retained[]>(retained);
  /** Aftelling van de pop-up die nu staat (null = blijft staan tot u sluit). */
  const aftelRef = useRef<Aftelling | null>(null);
  const laatsteTikRef = useRef(0);
  const aanrakingActiefRef = useRef(false);
  const heeftTouchEventRef = useRef(false);
  const laatsteAanrakingMsRef = useRef(0);
  /** Tijdelijke meldingen (uit de activiteit en de server): dezelfde melding krijgt binnen het venster maar één pop-up. */
  const toastRecentRef = useRef(new Map<string, number>());
  /** Pop-ups van de laatste minuten (sectie, soort, bron): één gebeurtenis uit twee bronnen → één pop-up (isBronDuplicaat). */
  const recentePopups = useRef<RecentePopup[]>([]);
  const lastProp = useRef('');
  const unlocked = useRef(false);
  const serverKnown = useRef<Set<string> | null>(null);
  const bellRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLElement | null>(null);
  const soundRef = useRef(sound);
  const propsRef = useRef(p);
  propsRef.current = p;
  const activity = useConnectorActivity(p.scope, p.lang, (notice) => receiveRef.current(notice, 'event'));
  const activityRef = useRef(activity);
  activityRef.current = activity;

  /* 22.10.2026: technische activiteiten (beheer, uitrol, diagnose, SIEM, звірка, AI in het technische profiel) horen NIET in deze bel maar in «Технічні сповіщення» in de band. */
  useEffect(() => {
    zetTechActiviteit(activiteitenVanSfeer(activity.events, 'technisch'), activity.read, activity.markRead);
  }, [activity.events, activity.read, activity.markRead]);

  /* Наглядач міждоменної фонової вихідної пошти (*.tarasevych.com): підхоплює незавершені відправлення та показує спливний бокс сповіщення на будь-якому піддомені. */
  useEffect(() => {
    if (!aangemeld || typeof window === 'undefined') return;
    const controleer = () => {
      void controleerUitgaandePostOpSubdomein(propsRef.current.lang, aangemeld);
    };
    controleer();
    const timer = window.setInterval(controleer, 4000);
    const opZichtbaarheid = () => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') controleer();
    };
    window.addEventListener('focus', controleer);
    window.addEventListener(UITGAANDE_POST_EVENT, controleer as EventListener);
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', opZichtbaarheid);
    let bc: BroadcastChannel | null = null;
    try {
      if (typeof BroadcastChannel === 'function') {
        bc = new BroadcastChannel(UITGAANDE_POST_COOKIE);
        bc.onmessage = () => controleer();
      }
    } catch { /* без BroadcastChannel */ }
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', controleer);
      window.removeEventListener(UITGAANDE_POST_EVENT, controleer as EventListener);
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', opZichtbaarheid);
      try { bc?.close(); } catch { /* ігноруємо */ }
    };
  }, [aangemeld, p.lang]);

  // Фонове попереднє підвантаження MeldingenPortaal після завершення першого відмальовування сторінки,
  // щоб натискання на дзвоник розгортало панель миттєво без мережевої затримки чанка.
  useEffect(() => {
    if (!aangemeld || !ecosysteemActief || typeof window === 'undefined') return undefined;
    const tId = window.setTimeout(() => {
      if (ecosysteemActief) void import('./meldingen/ecosysteem/MeldingenPortaal');
    }, 120);
    return () => window.clearTimeout(tId);
  }, [aangemeld, ecosysteemActief]);

  /* ---------- Opslag van de lijst (altijd via de ref, zodat herhalingen elkaar direct zien) ---------- */

  /* De opslag is de bron van waarheid (gedeeld door de tabbladen van dit subdomein); het geheugen is alleen een kopie. Elke wijziging
     begint dus bij wat er NU in de opslag staat, zodat wat een ander tabblad las of wiste niet terugkomt. Zonder bruikbare opslag: het geheugen. */
  const opslagOk = useRef(true);
  const saveRetained = (updater: (rows: Retained[]) => Retained[]) => {
    const { rijen, opslagOk: ok } = werkRijenBij(p.scope, retainedRef.current, updater, opslagOk.current);
    retainedRef.current = rijen;
    setRetained(rijen);
    opslagOk.current = ok;
  };
  const markRetainedReadMany = (ids: string[]) => {
    const want = new Set(ids);
    if (!retainedRef.current.some((row) => want.has(row.id) && !row.read)) return;
    saveRetained((rows) => rows.map((row) => (want.has(row.id) ? { ...row, read: true } : row)));
  };
  const markRetainedRead = (id: string) => markRetainedReadMany([id]);

  const chimeTypeRef = useRef<MeldingType | undefined>(undefined);
  const v2OfPulsNu = () => meldingenV2Nu() || eenheidPuls || leesMeldingWeergaveKeuze().stijl === 'v2';
  const playChime = (type?: MeldingType) => {
    const effType = type ?? chimeTypeRef.current;
    chimeTypeRef.current = undefined;
    if (v2OfPulsNu() && nietStorenActief() && !(effType && isKritiekType(effType))) return;
    if (!soundRef.current || !(unlocked.current || navigator.userActivation?.hasBeenActive)) return;
    try {
      const ctx = new AudioContext();
      const now = ctx.currentTime;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.055, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
      gain.connect(ctx.destination);
      for (const [freq, delay] of [[660, 0], [880, 0.075]] as const) {
        const osc = ctx.createOscillator();
        osc.frequency.value = freq;
        osc.type = 'sine';
        osc.connect(gain);
        osc.start(now + delay);
        osc.stop(now + delay + 0.13);
      }
      setTimeout(() => void ctx.close(), 400);
    } catch { /* geen geluid beschikbaar */ }
  };

  /* ---------- Pop-up ---------- */

  /**
   * Wat de gebruiker in de pop-up gezien heeft, telt als gelezen — ook de regel in het paneel (lokaal, server of activiteit).
   * INTEG-001: een pop-up over een activiteit maakte die activiteit vroeger niet gelezen: na de pop-up stond ze nog eens als «нова» in
   * het paneel en in de bel. Staat het tabblad op de achtergrond, dan pas zodra het weer zichtbaar is (niemand heeft het toen gezien).
   */
  const leesWachtend = useRef<Active | null>(null);
  const markeerGetoond = (next: Active) => {
    if (typeof document !== 'undefined' && document.hidden) { leesWachtend.current = next; return; }
    leesWachtend.current = null;
    if (!next.transient) markRetainedRead(next.id);
    const serverId = next.serverId || (next.meldingId?.startsWith('s:') ? next.meldingId.slice(2) : '');
    // IDENTITEIT-015: een beveiligingsmelding van de server blijft «нова» tot de eigenaar haar echt bekijkt (leesBijTonen).
    if (serverId && leesBijTonen(next, isKritiekType)) void propsRef.current.onReadServer?.(serverId);
    if (next.meldingId?.startsWith('a:')) activityRef.current.markRead(next.meldingId.slice(2));
  };
  /** × in de pop-up: de gebruiker heeft haar bewust gezien — nu telt ook een beveiligingsmelding van de server als gelezen. */
  const sluitDoorGebruiker = () => {
    const huidig = activeRef.current;
    const serverId = huidig ? huidig.serverId || (huidig.meldingId?.startsWith('s:') ? huidig.meldingId.slice(2) : '') : '';
    if (huidig && serverId && !leesBijTonen(huidig, isKritiekType)) void propsRef.current.onReadServer?.(serverId);
    dismiss();
  };

  /** Toon de pop-up. Wat op het scherm staat, telt als gelezen (ook zonder klik). */
  const activate = (next: Active) => {
    activeRef.current = next;
    aanrakingActiefRef.current = false;
    toastVeegStartRef.current = null;
    setToastVeegDx(0);
    setVastgehoudenMetAanraking(false);
    laatsteTikRef.current = Date.now();
    aftelRef.current = next.levensduurMs == null ? null : pauzeAftelling(nieuweAftelling(next.levensduurMs), 'verborgen', typeof document !== 'undefined' && document.hidden);
    setPaused(!!aftelRef.current && gepauzeerd(aftelRef.current));
    setBalkSegment({ versie: 0, duur: next.levensduurMs ?? 2000, verstreken: 0 });
    setActive(next);
    chimeTypeRef.current = next.type;
    if (!next.stil) playChime();
    markeerGetoond(next);
  };

  useEffect(() => abonneerPaginaSignalen(setPaginaSignalen), []);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const opTypToets = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.key === 'Escape' || e.key === 'Tab') return;
      if (isInvoerElementActief(e.target)) {
        laatsteTypMsRef.current = Date.now();
      }
    };
    window.addEventListener('keydown', opTypToets, true);
    return () => {
      window.removeEventListener('keydown', opTypToets, true);
      if (typWachtTimerRef.current !== undefined) window.clearTimeout(typWachtTimerRef.current);
    };
  }, []);

  const vk = (type: MeldingType) => voorkeurVoor(typenRef.current, type);

  /**
   * Een losse melding. Herhaling van dezelfde melding binnen het venster wordt één regel met een teller en géén nieuwe pop-up.
   * Een gelukte stap lost eerdere fouten met hetzelfde onderwerp op.
   */
  const receive = (notice: CanonicalNoticeInput, origin: 'prop' | 'event', opties: { type?: MeldingType; geluid?: boolean; serverId?: string } = {}) => {
    const tekst = notice.text.trim();
    if (!tekst) return;
    const type = opties.type ?? notice.type ?? typeVanBron(notice.source);
    const kind: CanonicalNoticeKind = notice.kind || 'info';
    const nu = Date.now();
    const sectie = styleOf(notice.source || '', propsRef.current.lang).section;
    const basis = vk(type);
    // INTEG-001 (oude fout): «Не турбувати» beloofde «без звуку й спливних вікон», maar alleen het geluid zweeg. Nu ook geen pop-up
    // (beveiliging blijft opduiken). En één gebeurtenis die uit twee bronnen binnenkomt (dienst + serveractiviteit) krijgt één pop-up.
    const dnd = (meldingenV2Nu() || leesMeldingWeergaveKeuze().stijl === 'v2') && nietStorenActief() && !isKritiekType(type);
    const pulsDnd = eenheidPuls && nietStorenActief() && !isKritiekType(type);
    // Meldingen v2: een regel «Тихе»/«Вимкнене» voor deze bron maakt het stiller (geen pop-up, geen geluid); beveiliging nooit.
    const regel = v2OfPulsNu() ? geldendeRegel(regelsNu(), { dienst: dienstVan(notice.source || ''), categorie: String(notice.source || '').toLowerCase() }) : null;
    const regelStil = !!regel && (regel.modus === 'stil' || regel.modus === 'uit') && !isKritiekType(type);
    const dubbel = !notice.voorbeeld && isBronDuplicaat(recentePopups.current, { sectie, kind, transient: !!notice.transient }, nu);
    const voorkeur = { ...basis, opduiken: basis.opduiken && !dnd && !dubbel && !regelStil && !pulsDnd && !notice.alleenPaneel };
    let geluid = (opties.geluid ?? voorkeur.geluid) && !pulsDnd && !dubbel && !regelStil && !notice.alleenPaneel;
    if (!voorkeur.tonen) {
      if (origin === 'prop') propsRef.current.onDismissNotice?.(tekst);
      return;
    }
    // IDENTITEIT-015: тихі години. Подія лишається в панелі, але не спливає й не звучить; її пораховано для одного підсумку після тиші.
    // Безпека (критичні типи) і приклади з «Типи сповіщень» спливають як завжди — попередження безпеки не відкладаються.
    if ((voorkeur.opduiken || geluid) && !notice.voorbeeld && !isKritiekType(type) && stilNu(propsRef.current.stil, new Date(nu))) {
      const vorige = stilTellen(propsRef.current.scope, propsRef.current.stil, 1, new Date(nu));
      if (vorige) toonStilSamenvatting(vorige);
      voorkeur.opduiken = false;
      geluid = false;
    }
    const explain = notice.explain?.trim() || (kind === 'error' || kind === 'warning' ? uitlegStandaard(propsRef.current.lang, styleOf(notice.source || '', propsRef.current.lang).label) : undefined);
    const groep = notice.action || notice.losseRegel ? undefined : samenvoegSleutel(notice.source || '', kind, tekst);
    // Een gelukte stap lost eerdere fouten met hetzelfde onderwerp op, ook als deze melding zelf geen pop-up krijgt.
    if (notice.topic && kind === 'success') saveRetained((rijen) => losOpEerdere(rijen, notice.topic!));

    if (notice.transient && !notice.voorbeeld) {
      // Activiteit en servermeldingen: dezelfde melding binnen het venster geeft maar één pop-up.
      const sleutel = groep || tekst;
      const laatst = toastRecentRef.current.get(sleutel);
      if (laatst && nu - laatst < SAMENVOEG_MS) return;
      toastRecentRef.current.set(sleutel, nu);
      if (toastRecentRef.current.size > 100) toastRecentRef.current.delete(toastRecentRef.current.keys().next().value as string);
    } else if (groep && !notice.transient) {
      // Herhaling: één regel met een teller, geen nieuwe pop-up. Al gelezen → blijft gelezen (ook na uren, zie GEZIEN_VENSTER_MS).
      const bestaand = samenvoegDoel(leesOpslag(propsRef.current.scope) ?? retainedRef.current, groep, nu, notice.dedupeSeconds ? notice.dedupeSeconds * 1000 : SAMENVOEG_MS);
      if (bestaand) {
        saveRetained((rijen) => voegHerhalingToe(rijen, bestaand.id, nu));
        if (origin === 'prop') propsRef.current.onDismissNotice?.(tekst);
        return;
      }
    }

    const id = `notice-${nu}-${Math.random().toString(36).slice(2)}`;
    const link = normalizeLink(notice.link);
    if (notice.action) registerCanonicalNoticeAction(id, notice.action);
    if (!notice.transient) {
      saveRetained((rijen) => [{
        id, text: tekst, kind, createdAt: nu, source: notice.source || '', read: false, ...(notice.action ? { heeftActie: true } : {}),
        ...(notice.details?.length ? { details: normalizeDetails(notice.details) } : {}), ...(link ? { link } : {}),
        action: notice.action, actionExpiresAt: notice.actionExpiresAt, explain, groep, onderwerp: notice.topic, count: 1,
        ...(notice.context?.trim() ? { context: notice.context.trim().slice(0, 200) } : {}),
      }, ...rijen.filter((row) => row.id !== id)]);
    }

    const effectieveVoorkeur = notice.retain && !voorkeur.vast
      ? { ...voorkeur, seconden: Math.max(voorkeur.seconden || 0, 8) }
      : voorkeur;
    const next: Active = {
      ...notice, type, text: tekst, explain, id, kind, createdAt: nu, expanded: false, origin, stil: !geluid,
      levensduurMs: popupLevensduurMs(effectieveVoorkeur, tekst, explain, kind), serverId: opties.serverId,
      meldingId: notice.meldingId ?? (notice.transient ? (opties.serverId ? `s:${opties.serverId}` : undefined) : `l:${id}`),
    };
    if (voorkeur.opduiken) recentePopups.current = [...recentePopups.current.filter((r) => nu - r.t <= 120_000), { sectie, kind, transient: !!notice.transient, t: nu }].slice(-20);
    if (!voorkeur.opduiken) {
      // Geen pop-up voor dit type: wel het geluid (als het type dat wil) en de regel in de lijst.
      if (origin === 'prop') propsRef.current.onDismissNotice?.(tekst);
      if (geluid) playChime();
      return;
    }
    if (activeRef.current) {
      if (next.action && !activeRef.current.action) {
        activeRef.current = null;
        setActive(null);
        requestAnimationFrame(() => activate(next));
      } else {
        queueRef.current.push(next);
        if (queueRef.current.length > 6) queueRef.current.splice(0, queueRef.current.length - 6);
      }
    } else if (!notice.voorbeeld && !magToastNuTonen({ isKritiek: isKritiekType(type) || kind === 'error' || Boolean(notice.retain), laatsteToetsDrukMs: laatsteTypMsRef.current, nu })) {
      // MELDPANEEL-002: Повага до потоку думки — під час активного набору в полі вводу некритичне вікно чекає 2,5 с паузи.
      queueRef.current.push(next);
      if (queueRef.current.length > 6) queueRef.current.splice(0, queueRef.current.length - 6);
      setWachtOpTypPauze(queueRef.current.length);
      if (typWachtTimerRef.current !== undefined) window.clearTimeout(typWachtTimerRef.current);
      const planNaPauze = () => {
        const nuCheck = Date.now();
        if (!magToastNuTonen({ isKritiek: false, laatsteToetsDrukMs: laatsteTypMsRef.current, nu: nuCheck })) {
          typWachtTimerRef.current = window.setTimeout(planNaPauze, 800);
          return;
        }
        typWachtTimerRef.current = undefined;
        setWachtOpTypPauze(0);
        if (!activeRef.current) showNext();
      };
      typWachtTimerRef.current = window.setTimeout(planNaPauze, 2550);
    } else {
      activate(next);
    }
  };
  const receiveRef = useRef(receive);
  receiveRef.current = receive;

  /** IDENTITEIT-015: de ene samenvatting na de stilte (in de lijst bewaard; type «systeem», dus de keuzes voor dat type gelden). */
  const toonStilSamenvatting = (n: number) => {
    const { text, explain } = samenvattingTekst(n, propsRef.current.lang);
    // losseRegel: «Поки була тиша: 3» і пізніше «…: 4» (інша тиша) — окремі підсумки, не злиття в один рядок (samenvoegSleutel прибирає цифри).
    receiveRef.current({ text, explain, kind: 'info', type: 'systeem', topic: 'stille-uren', losseRegel: true }, 'event', { type: 'systeem' });
  };
  // Na het einde van de stilte (of zodra ze uitgezet is): één keer de samenvatting. Ook na herladen of als het tabblad over het einde
  // heen sliep: de telling staat in de opslag en wordt gewist op het moment dat de samenvatting getoond wordt (geen tweede).
  const stilSleutel = JSON.stringify(p.stil ?? null);
  useEffect(() => {
    const kijk = () => { const n = stilAfronden(propsRef.current.scope, propsRef.current.stil); if (n) toonStilSamenvatting(n); };
    kijk();
    const t = window.setInterval(kijk, 30_000);
    const zicht = () => { if (document.visibilityState === 'visible') kijk(); };
    document.addEventListener('visibilitychange', zicht);
    return () => { window.clearInterval(t); document.removeEventListener('visibilitychange', zicht); };
  }, [p.scope, stilSleutel]);

  const showNext = () => {
    const queued = queueRef.current.shift();
    if (!queued) return;
    const next = queued.action && queued.actionExpiresAt && queued.actionExpiresAt <= Date.now() ? { ...queued, action: undefined, actionExpiresAt: undefined } : queued;
    requestAnimationFrame(() => activate(next));
  };

  const dismiss = () => {
    const current = activeRef.current;
    if (!current) return;
    if (current.origin === 'prop') propsRef.current.onDismissNotice?.(current.text);
    activeRef.current = null;
    setActive(null);
    showNext();
  };
  const dismissRef = useRef(dismiss);
  dismissRef.current = dismiss;

  /** Muis erop, vinger op de melding, toetsenbordfocus erin of tabblad verborgen: de aftelling staat stil; loslaten telt vloeiend verder. */
  const pauzeer = (bron: PauzeBron, aan: boolean) => {
    const huidig = aftelRef.current;
    if (!huidig) return;
    const nu = Date.now();
    const bijgewerkt = !gepauzeerd(huidig) && laatsteTikRef.current > 0
      ? tikAftelling(huidig, Math.max(0, nu - laatsteTikRef.current))
      : huidig;
    laatsteTikRef.current = nu;
    const overVoor = bijgewerkt.over;
    const volgende = pauzeAftelling(bijgewerkt, bron, aan);
    aftelRef.current = volgende;
    if (barRef.current) barRef.current.style.transform = `scaleX(${fractie(volgende)})`;
    if (volgende.over !== overVoor) {
      setBalkSegment((s) => ({ versie: s.versie + 1, duur: volgende.totaal, verstreken: Math.max(0, volgende.totaal - volgende.over) }));
    }
    setPaused(gepauzeerd(volgende));
    setVastgehoudenMetAanraking(volgende.pauzes.includes('aanraking'));
  };
  const pauzeerRef = useRef(pauzeer);
  pauzeerRef.current = pauzeer;

  const heeftAanrakingOpToast = (touches: ArrayLike<{ clientX: number; clientY: number; target?: EventTarget | null }>): boolean => {
    const el = toastRef.current;
    if (!el || !el.isConnected || touches.length === 0) return false;
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) {
      for (let i = 0; i < touches.length; i += 1) {
        const doel = touches[i]?.target;
        if (doel && typeof Node !== 'undefined' && doel instanceof Node && el.contains(doel)) return true;
      }
      return false;
    }
    for (let i = 0; i < touches.length; i += 1) {
      const punt = touches[i];
      if (punt && punt.clientX >= r.left && punt.clientX <= r.right && punt.clientY >= r.top && punt.clientY <= r.bottom) return true;
    }
    return false;
  };

  /** Uitklappen pauzeert de automatische aftelling ('uitgeklapt'), zodat de uitgeklapte melding blijft staan totdat de gebruiker haar wegveegt of weer inklapt. */
  const toggleExpanded = () => {
    const current = activeRef.current;
    if (!current) return;
    const next = { ...current, expanded: !current.expanded };
    activeRef.current = next;
    setActive(next);
    pauzeer('uitgeklapt', next.expanded);
    if (!next.expanded && aftelRef.current && current.levensduurMs != null) {
      laatsteTikRef.current = Date.now();
      const verlengd = verleng(aftelRef.current, current.levensduurMs);
      aftelRef.current = verlengd;
      if (barRef.current) barRef.current.style.transform = 'scaleX(1)';
      setBalkSegment((s) => ({ versie: s.versie + 1, duur: verlengd.totaal, verstreken: Math.max(0, verlengd.totaal - verlengd.over) }));
    }
  };

  const runAction = async (id: string, action: CanonicalNoticeAction, closeToast = false) => {
    markRetainedRead(id);
    try {
      await action.onAction();
      releaseCanonicalNoticeAction(id);
      saveRetained((rows) => rows.map((item) => (item.id === id ? { ...item, read: true, action: undefined, actionExpiresAt: undefined, heeftActie: false } : item)));
      const current = activeRef.current;
      if (current?.id === id) {
        const next = { ...current, action: undefined, actionExpiresAt: undefined };
        activeRef.current = next;
        setActive(next);
        if (closeToast) dismiss();
      }
    } catch { /* de actie meldt zelf wat er misging */ }
  };

  typenRef.current = p.typen;
  meerRef.current = meer;

  useEffect(() => { if (!panelOpen) { setInstellingen(false); setMeer(false); } }, [panelOpen]);
  useEffect(() => { soundRef.current = sound; }, [sound]);

  // Aftelling van de pop-up: de CSS-balk loopt vloeiend en stopt synchroon op animation-play-state: paused; voor verminderde beweging
  // zet deze klok ook rechtstreeks scaleX. Pauze, verlengen en de tijd na een pauze staan in src/meldingen/aftelling.ts.
  useEffect(() => {
    if (barRef.current) barRef.current.style.transform = 'scaleX(1)';
    if (!active || active.levensduurMs == null) return;
    laatsteTikRef.current = Date.now();
    const timer = window.setInterval(() => {
      const nu = Date.now();
      const a = aftelRef.current;
      if (!a) return;
      const vorige = laatsteTikRef.current || nu;
      aftelRef.current = tikAftelling(a, nu - vorige);
      laatsteTikRef.current = nu;
      if (klaar(aftelRef.current)) { window.clearInterval(timer); dismissRef.current(); return; }
      if (barRef.current) barRef.current.style.transform = `scaleX(${fractie(aftelRef.current)})`;
    }, 40);
    return () => window.clearInterval(timer);
  }, [active?.id]);

  // Aanraakscherm: vinger rechtstreeks op de melding plaatsen OF met de vinger over het scherm naar het meldingsvlak schuiven en vasthouden.
  // Zolang een vinger binnen de rechthoek van de melding blijft, staat 'aanraking' op pauze — ook als de browser pointercancel stuurt.
  useEffect(() => {
    if (!active || active.levensduurMs == null || typeof document === 'undefined') {
      aanrakingActiefRef.current = false;
      return;
    }
    const bijAanraking = (event: TouchEvent) => {
      heeftTouchEventRef.current = true;
      const opToast = heeftAanrakingOpToast(event.touches);
      if (opToast) {
        laatsteAanrakingMsRef.current = Date.now();
        if (!aanrakingActiefRef.current) {
          aanrakingActiefRef.current = true;
          pauzeerRef.current('aanraking', true);
        }
      } else if (aanrakingActiefRef.current) {
        laatsteAanrakingMsRef.current = Date.now();
        aanrakingActiefRef.current = false;
        pauzeerRef.current('aanraking', false);
      }
    };
    const losBijVerlies = () => {
      if (aanrakingActiefRef.current) {
        aanrakingActiefRef.current = false;
        pauzeerRef.current('aanraking', false);
      }
    };
    document.addEventListener('touchstart', bijAanraking, { passive: true, capture: true });
    document.addEventListener('touchmove', bijAanraking, { passive: true, capture: true });
    document.addEventListener('touchend', bijAanraking, { passive: true, capture: true });
    document.addEventListener('touchcancel', bijAanraking, { passive: true, capture: true });
    window.addEventListener('blur', losBijVerlies);
    return () => {
      document.removeEventListener('touchstart', bijAanraking, true);
      document.removeEventListener('touchmove', bijAanraking, true);
      document.removeEventListener('touchend', bijAanraking, true);
      document.removeEventListener('touchcancel', bijAanraking, true);
      window.removeEventListener('blur', losBijVerlies);
    };
  }, [active?.id, active?.levensduurMs]);

  // Tabblad verborgen: de aftelling staat stil (niemand kan lezen); weer zichtbaar: telt door, en wat toen op het scherm stond telt als gelezen.
  const zichtRef = useRef(() => undefined as void);
  zichtRef.current = () => {
    pauzeer('verborgen', document.hidden);
    if (!document.hidden && leesWachtend.current && leesWachtend.current.id === activeRef.current?.id) markeerGetoond(leesWachtend.current);
  };
  useEffect(() => {
    const zicht = () => zichtRef.current();
    document.addEventListener('visibilitychange', zicht);
    return () => document.removeEventListener('visibilitychange', zicht);
  }, []);

  useEffect(() => {
    if (!panelOpen || ecosysteemActief) return;
    /* 25.10.2026: in de vangfase (vóór de lade): Esc sluit eerst het paneel — de lade (waar de bel op de telefoon staat) blijft open en de focus gaat terug naar de bel */
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      /* 25.10.2026: staat de focus in een ANDERE laag met een eigen Esc, dan sluit Esc eerst die laag — niet tegelijk ook het paneel (stand a11y-meldingen) */
      const doel = event.target instanceof Element ? event.target : null;
      /* UI-007 meldingen-v2: een open laag in het paneel (zoeken, filters, menu, regels) sluit eerst zichzelf */
      if (doel?.closest('[data-mv2-esc]')) return;
      if (doel && !doel.closest('.canonical-notification-panel') && (doel.closest(ANDERE_ESC_LAGEN) || (doel.closest('[data-heeft-bellen]') && document.querySelector('.menu-bellen')))) return;
      event.preventDefault();
      if (meerRef.current) { setMeer(false); meerKnopRef.current?.focus(); return; }
      setPanelOpen(false);
      bellRef.current?.focus();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [panelOpen, ecosysteemActief]);

  /* WCAG 2.4.3 (recensie toegankelijkheid 21.10): bij openen gaat de focus IN het paneel, bij sluiten terug naar de bel — behalve als de mens elders klikte. */
  useEffect(() => {
    if (!panelOpen || ecosysteemActief) return;
    const paneel = panelRef.current;
    const r = requestAnimationFrame(() => { if (paneel && !paneel.contains(document.activeElement)) paneel.focus({ preventScroll: true }); });
    return () => { cancelAnimationFrame(r); if (focusVerloren()) bellRef.current?.focus({ preventScroll: true }); };
  }, [panelOpen, ecosysteemActief]);

  /* «⋯» open (telefoon) → de eerste actie krijgt de focus: het menu staat onderaan in de DOM, Tab landde eerst in alle rijen. */
  useEffect(() => {
    if (!meer) return;
    const r = requestAnimationFrame(() => focusbaar(document.getElementById('cnc-acties'))[0]?.focus());
    return () => cancelAnimationFrame(r);
  }, [meer]);

  useEffect(() => {
    const rows = readRows(p.scope);
    retainedRef.current = rows;
    setRetained(rows);
    serverKnown.current = null;
    opslagOk.current = true;
    /* Een ander tabblad (zelfde subdomein) wijzigde de lijst: meteen overnemen — gelezen, opgelost en verwijderd blijven zo gelijk. */
    const opOpslag = (event: StorageEvent) => {
      if (event.key !== historyKey(p.scope)) return;
      const vers = readRows(p.scope);
      retainedRef.current = vers;
      setRetained(vers);
    };
    window.addEventListener('storage', opOpslag);
    return () => window.removeEventListener('storage', opOpslag);
  }, [p.scope]);

  useEffect(() => {
    const unlock = () => { unlocked.current = true; };
    window.addEventListener('pointerdown', unlock, { once: true, capture: true });
    window.addEventListener('keydown', unlock, { once: true, capture: true });
    return () => { window.removeEventListener('pointerdown', unlock, true); window.removeEventListener('keydown', unlock, true); };
  }, []);

  useEffect(() => {
    const handler = (event: Event) => receiveRef.current((event as CustomEvent<CanonicalNoticeInput>).detail, 'event');
    window.addEventListener(CANONICAL_NOTICE_EVENT, handler);
    // INTEG-001: «Усі сповіщення» in het venster bij een stip in het menu opent het paneel aan de bel.
    const openen = () => {
      p.onOpenPanel?.();
      setPanelOpen(true);
    };
    window.addEventListener(MELDINGEN_OPENEN_EVENT, openen);
    return () => { window.removeEventListener(CANONICAL_NOTICE_EVENT, handler); window.removeEventListener(MELDINGEN_OPENEN_EVENT, openen); };
  }, [p.scope]);

  useEffect(() => {
    const notice = p.notice;
    if (!notice?.text) { lastProp.current = ''; return; }
    const signature = `${notice.kind || 'info'}\u001f${notice.text}`;
    if (signature === lastProp.current) return;
    lastProp.current = signature;
    receiveRef.current(notice, 'prop');
  }, [p.notice?.text, p.notice?.kind]);

  useEffect(() => {
    const now = Date.now();
    const expiries = [
      ...retained.flatMap((item) => (item.action && item.actionExpiresAt && item.actionExpiresAt > now ? [item.actionExpiresAt] : [])),
      ...(active?.action && active.actionExpiresAt && active.actionExpiresAt > now ? [active.actionExpiresAt] : []),
    ];
    const nextExpiry = Math.min(...expiries);
    if (!Number.isFinite(nextExpiry)) return;
    const timer = window.setTimeout(() => {
      const at = Date.now();
      const current = activeRef.current;
      if (current?.action && current.actionExpiresAt && current.actionExpiresAt <= at) {
        const next = { ...current, action: undefined, actionExpiresAt: undefined };
        activeRef.current = next;
        setActive(next);
      }
    }, Math.max(0, nextExpiry - now) + 25);
    return () => window.clearTimeout(timer);
  }, [retained, active?.id, active?.actionExpiresAt]);

  // Nieuwe servermeldingen (of technische): geluid als een type dat mag; één pop-up met de titel als een type opduiken mag.
  useEffect(() => {
    // INTEG-001: dezelfde servermelding kan in beide lijsten zitten; per id één keer (anders «+1» en twee keer geluid voor één melding).
    const alle = uniekOpId([...(p.serverItems || []), ...(p.techItems || [])]).filter((item) => !item.read);
    const unreadIds = new Set(alle.map((item) => item.id));
    if (serverKnown.current === null) { serverKnown.current = unreadIds; return; }
    const uitrolSnap = getUitrolAchtergrondSnapshot().server;
    const isVerouderdeUitrolWachtMelding = (item: CanonicalServerNotification): boolean => {
      if (item.kind !== 'uitrol') return false;
      const m = /(\d{8}-\d{6}).*(?:готовий до схвалення|чекає схвалення|klaar voor goedkeuring|wacht op goedkeuring)/i.exec(item.title || '');
      if (!m) return false;
      const v = m[1];
      if (!uitrolSnap) return false;
      if (uitrolSnap.actieveVersie && v <= uitrolSnap.actieveVersie) return true;
      if (uitrolSnap.run && uitrolSnap.run.versie === v) return true;
      if (uitrolSnap.goedgekeurd?.some((g) => g.versie === v)) return true;
      return false;
    };
    for (const item of alle) {
      if (isVerouderdeUitrolWachtMelding(item)) {
        void propsRef.current.onReadServer?.(item.id);
      }
    }
    const added = alle.filter((item) => !serverKnown.current?.has(item.id) && !isVerouderdeUitrolWachtMelding(item) && vk(soortInfo(item.kind).type).tonen);
    serverKnown.current = unreadIds;
    if (!added.length) return;
    // IDENTITEIT-015: тихі години — некритичні нові серверні сповіщення не спливають і не звучать, лише рахуються для підсумку.
    const stilNuServer = stilNu(p.stil, new Date());
    const telbaar = stilNuServer ? added.filter((item) => { const ty = soortInfo(item.kind).type; return !isKritiekType(ty) && (vk(ty).opduiken || vk(ty).geluid); }) : [];
    if (telbaar.length) { const vorige = stilTellen(p.scope, p.stil, telbaar.length); if (vorige) toonStilSamenvatting(vorige); }
    const luid = stilNuServer ? added.filter((item) => isKritiekType(soortInfo(item.kind).type)) : added;
    const klinkt = luid.some((item) => vk(soortInfo(item.kind).type).geluid);
    const toon = luid.filter((item) => vk(soortInfo(item.kind).type).opduiken);
    if (toon.length) {
      const item = toon[0];
      const info = soortInfo(item.kind);
      // INTEG-001: welk onderdeel (uit de link van de server: mail., id., admin. …) en welk soort melding — geen kale «Відкрити».
      const dienst = /^(?:svc|pg):([a-z]+)/.exec(itemVanLink(item.link) || '')?.[1] || '';
      const plek = dienst ? styleOf(dienst, p.lang).label : '';
      receiveRef.current({
        text: toon.length > 1 ? `${item.title} (+${toon.length - 1})` : item.title,
        kind: info.ernst === 'kritiek' ? 'warning' : 'info',
        source: dienst || 'server', transient: true, meldingId: `s:${item.id}`,
        ...(info.type !== 'systeem' ? { context: t(...typeInfo(info.type).naam) } : {}),
        ...(item.message ? { explain: item.message } : {}),
        ...(item.link ? { link: { href: item.link, label: plek ? t(`Відкрити: ${plek}`, `Openen: ${plek}`) : t('Відкрити, де це виправити', 'Openen waar u het oplost') } } : {}),
      }, 'event', { type: info.type, geluid: klinkt, serverId: item.id });
    } else if (klinkt) {
      playChime();
    }
  }, [[...(p.serverItems || []), ...(p.techItems || [])].map((item) => `${item.id}:${item.read ? 1 : 0}`).join('|')]);

  // Якщо під час показу спливного сповіщення «готовий до схвалення / чекає схвалення» власник уже схвалив цей випуск і почалося встановлення — негайно прибираємо застаріле спливне сповіщення.
  useEffect(() => {
    const controleerActieveUitrolToast = () => {
      const huidig = activeRef.current;
      if (!huidig) return;
      const m = /(\d{8}-\d{6}).*(?:готовий до схвалення|чекає схвалення|klaar voor goedkeuring|wacht op goedkeuring)/i.exec(huidig.text || '');
      if (!m) return;
      const v = m[1];
      const srv = getUitrolAchtergrondSnapshot().server;
      if (!srv) return;
      if (
        (srv.actieveVersie && v <= srv.actieveVersie) ||
        (srv.run && srv.run.versie === v) ||
        srv.goedgekeurd?.some((g) => g.versie === v)
      ) {
        const sid = huidig.serverId || (huidig.meldingId?.startsWith('s:') ? huidig.meldingId.slice(2) : '');
        if (sid) void propsRef.current.onReadServer?.(sid);
        dismissRef.current();
      }
    };
    controleerActieveUitrolToast();
    return abonneerUitrolAchtergrond(controleerActieveUitrolToast);
  }, [active?.id]);

  useEffect(() => volgKader(() => setViewportRev((value) => value + 1)), []);
  useLayoutEffect(() => { setViewportRev((value) => value + 1); }, []);
  useEffect(() => {
    let raf = 0;
    const update = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        setViewportRev((value) => value + 1);
      });
    };
    window.addEventListener('resize', update);
    window.visualViewport?.addEventListener('resize', update);
    window.visualViewport?.addEventListener('scroll', update);
    return () => {
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener('resize', update);
      window.visualViewport?.removeEventListener('resize', update);
      window.visualViewport?.removeEventListener('scroll', update);
    };
  }, []);

  useEffect(() => {
    if (!panelOpen || ecosysteemActief) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Element) || target.closest('.canonical-notification-panel,.mel-ecosysteem-portaal,.mel-bijlage-portaal,.mel-minimale-pil') || target.closest('.canonical-notification-bell')) return;
      const control = target.closest('button,a,input,select,textarea,[role="button"],[role="menuitem"],[role="checkbox"]');
      const functional = Boolean(control && !control.matches('.google-mail-open'));
      if (functional) { window.setTimeout(() => setPanelOpen(false), 0); return; }
      const blockClick = (next: MouseEvent) => { next.preventDefault(); next.stopPropagation(); };
      document.addEventListener('click', blockClick, { capture: true, once: true });
      window.setTimeout(() => document.removeEventListener('click', blockClick, true), 450);
      event.preventDefault();
      event.stopPropagation();
      setPanelOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, [panelOpen, ecosysteemActief]);

  /** Strook van het vensterdok (CSS-variabelen op <html>): het paneel en de pop-up komen er nooit onder (vroeger regelde de CSS dat met een vol blad). */
  const dokRanden = () => {
    try {
      const s = getComputedStyle(document.documentElement);
      const n = (k: string) => Math.max(0, parseFloat(s.getPropertyValue(k)) || 0);
      return { boven: n('--venster-dok-boven'), onder: n('--venster-dok-onder'), links: n('--venster-dok-links'), rechts: n('--venster-dok-rechts') };
    } catch {
      return { boven: 0, onder: 0, links: 0, rechts: 0 };
    }
  };
  const viewport = () => zonderDok(zichtbaarKader(bellRef.current || document.getElementById('root'), !bellRef.current), dokRanden());

  /* INTEG-001: een pijltje maakt het paneel en de pop-up zichtbaar vast aan de bel (gemeten NA het plaatsen: op de telefoon zet de CSS
     links/rechts tussen de veilige randen, dus de echte rechthoek telt). */
  const [paneelPijl, setPaneelPijl] = useState<Pijl | null>(null);
  const [toastPijl, setToastPijl] = useState<Pijl | null>(null);
  const meetPijl = (el: HTMLElement | null): Pijl | null => {
    const bell = bellRef.current;
    if (!el || !bell || !bell.isConnected) return null;
    const v = viewport();
    const r = el.getBoundingClientRect(), b = bell.getBoundingClientRect();
    return pijlNaarBel({ left: r.left - v.kx, top: r.top - v.ky, width: r.width, height: r.height }, { left: b.left - v.kx, top: b.top - v.ky, width: b.width, height: b.height });
  };
  const zelfdePijl = (a: Pijl | null, b: Pijl | null) => (a === b) || (!!a && !!b && a.left === b.left && a.top === b.top && a.kant === b.kant);

  useLayoutEffect(() => {
    if (!panelOpen || ecosysteemActief) return;
    const panel = panelRef.current;
    const bell = bellRef.current;
    if (!panel) return;
    if (!bell || !bell.isConnected) {
      /* bel niet in beeld (lade dicht): rechtsboven onder de balk */
      const v = viewport();
      const left = Math.max(v.left + 8, v.left + v.width - panel.offsetWidth - 8);
      const top = v.top + 64;
      setPanelPos((current) => (current.left === left && current.top === top ? current : { left, top }));
      return;
    }
    const v = viewport();
    const rect = bell.getBoundingClientRect();
    const previous = panel.style.maxHeight;
    panel.style.maxHeight = 'none';
    const natural = Math.min(panel.offsetHeight, 760);
    panel.style.maxHeight = previous;
    const place = placeNear({ left: rect.left - v.kx, top: rect.top - v.ky, width: rect.width, height: rect.height }, { width: panel.offsetWidth, height: natural }, v);
    /* boven de bel mag het paneel niet hoger worden dan waarmee de bovenkant berekend is — anders schoof de onderrand onder het scherm (stand 768×1024, 36 meldingen) */
    const maxHeight = place.side === 'above' ? Math.min(place.maxHeight, Math.max(120, Math.round(natural))) : place.maxHeight;
    setPanelPos((current) => (current.left === place.left && current.top === place.top && current.maxHeight === maxHeight ? current : { left: place.left, top: place.top, maxHeight }));
  }, [panelOpen, ecosysteemActief, belPlek, viewportRev, retained.length, (p.serverItems || []).length]);

  useEffect(() => {
    if (!panelOpen || ecosysteemActief || typeof ResizeObserver === 'undefined') return;
    const panel = panelRef.current;
    if (!panel) return;
    let raf = 0;
    const observer = new ResizeObserver(() => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        setViewportRev((value) => value + 1);
      });
    });
    observer.observe(panel);
    return () => {
      if (raf) cancelAnimationFrame(raf);
      observer.disconnect();
    };
  }, [panelOpen, ecosysteemActief]);

  useLayoutEffect(() => {
    const volgende = panelOpen && !ecosysteemActief ? meetPijl(panelRef.current) : null;
    setPaneelPijl((huidig) => (zelfdePijl(huidig, volgende) ? huidig : volgende));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panelOpen, ecosysteemActief, panelPos, viewportRev]);

  /* De pop-up staat NAAST de bel (kant met de meeste ruimte, binnen het scherm) — nooit midden op het scherm. */
  useLayoutEffect(() => {
    const el = toastRef.current;
    if (!active || !el) return;
    const v = viewport();
    const bell = bellRef.current;
    const vorigeMax = el.style.maxHeight;
    el.style.maxHeight = 'none';
    const breedte = el.offsetWidth;
    const hoogte = el.offsetHeight;
    el.style.maxHeight = vorigeMax;
    let place: { left: number; top: number; maxHeight: number };
    if (bell && bell.isConnected) {
      const rect = bell.getBoundingClientRect();
      place = placeNear({ left: rect.left - v.kx, top: rect.top - v.ky, width: rect.width, height: rect.height }, { width: breedte, height: hoogte }, v, { gap: 10 });
    } else {
      /* bel niet in beeld (lade dicht, telefoon): rechtsboven onder de balk, binnen het scherm */
      place = { left: Math.max(v.left + 8, v.left + v.width - breedte - 8), top: v.top + 64, maxHeight: Math.max(120, v.height - 72) };
    }
    setToastPos((current) => (current && current.left === place.left && current.top === place.top && current.maxHeight === place.maxHeight ? current : place));
  }, [active?.id, active?.expanded, belPlek, viewportRev]);

  useLayoutEffect(() => {
    const volgende = active && toastPos ? meetPijl(toastRef.current) : null;
    setToastPijl((huidig) => (zelfdePijl(huidig, volgende) ? huidig : volgende));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active?.id, active?.expanded, toastPos, viewportRev]);

  useEffect(() => {
    const el = toastRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    let raf = 0;
    const observer = new ResizeObserver(() => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        setViewportRev((value) => value + 1);
      });
    });
    observer.observe(el);
    return () => {
      if (raf) cancelAnimationFrame(raf);
      observer.disconnect();
    };
  }, [active?.id]);

  const toggleBell = () =>
    setPanelOpen((value) => {
      const volgende = !value;
      if (volgende) p.onOpenPanel?.();
      return volgende;
    });
  const server = (p.serverItems || []).filter((item) => vk(soortInfo(item.kind).type).tonen && (!ruimteFilterActief() || (item.ruimte ?? 'prive') === ruimteNu));
  const zichtbaarLokaal = retained.filter((item) => vk(typeVanBron(item.source)).tonen);
  const belSfeer: MeldingSfeer = p.sfeer || 'prive';
  const events = vk('ai').tonen ? activiteitenVanSfeer(activity.events, belSfeer) : [];
  const techUnread = (p.techItems || []).filter((item) => !item.read && vk(soortInfo(item.kind).type).tonen).length;
  const techRegel = techUnread > 0 && !!tech.profiel;
  // INTEG-001: wat opgeruimd of opgelost is (status op de server), telt niet meer als ongelezen — in geen enkel paneel.
  const afgehandeld = (id: string) => { const s = v3Status.items[id]?.s; return s === 'archief' || s === 'opgelost' || s === 'gelezen'; };
  const serverUnread = server.filter((item) => !item.read && !afgehandeld(`s:${item.id}`)).length;
  const localUnread = zichtbaarLokaal.filter((item) => !item.read && !item.opgelost && !afgehandeld(`l:${item.id}`)).length;
  const activityUnread = events.filter((event) => !activity.read.has(event.id) && !afgehandeld(`a:${event.id}`)).length;
  const v2Model = useMemo(() => (!ecosysteemActief && v2
    ? bouwModel({ lang: p.lang, local: zichtbaarLokaal as never, server: server as never, events, readEvents: activity.read }, v2Regels, undefined, (ms) => pasStatusToe(ms, v3Status))
    : null), [ecosysteemActief, v2, v2Regels, v3Status, p.lang, zichtbaarLokaal, server, events, activity.read]);
  /* MELDINGEN-UX-001 (16.11.2026): het zwevende venster krijgt dezelfde bronnen als de compacte panel — types die de gebruiker verbergt
   * vallen weg, en wat op de server al gelezen/opgeruimd/opgelost is (status), is ook hier niet meer «нове». Zo telt elk paneel hetzelfde.
   * Вікно бачить ті самі дані, що й компактна панель: приховані типи не показуються, оброблене не «нове». */
  /* eslint-disable react-hooks/exhaustive-deps */
  const ecoServerItems = useMemo(() => server.map((item) => (!item.read && afgehandeld(`s:${item.id}`) ? { ...item, read: true } : item)), [p.serverItems, p.typen, v3Status, ruimteNu]);
  const ecoLokaal = useMemo(() => zichtbaarLokaal.map((item) => (!item.read && afgehandeld(`l:${item.id}`) ? { ...item, read: true } : item)), [retained, p.typen, v3Status]);
  const ecoActiviteitGelezen = useMemo(() => new Set([...activity.read, ...events.filter((event) => afgehandeld(`a:${event.id}`)).map((event) => event.id)]), [activity.read, activity.events, p.typen, v3Status, belSfeer]);
  /* eslint-enable react-hooks/exhaustive-deps */
  const subdomeinNu = naarMeldingSubdomein(typeof location !== 'undefined' ? dienstVanHostnaam(location.hostname) : 'hub');
  const ecoRuimte = (belSfeer === 'technisch' || (ruimteFilterActief() && ruimteNu === 'technisch')) ? 'technisch' : 'prive';
  const actieveRuimteSignalen = useMemo(
    () => paginaSignalen.filter((s) => s.actief && (!s.ruimte || s.ruimte === ecoRuimte)),
    [paginaSignalen, ecoRuimte],
  );
  const menuTellerStaat = useMenuTellers();
  const eco = useMeldingEcosysteem({
    lang: p.lang,
    scope: p.scope,
    ruimte: ecoRuimte,
    subdomeinNu,
    actief: panelOpen && ecosysteemActief,
    telVooraf: ecosysteemActief,
    paginaSignalen,
    serverItems: ecoServerItems,
    techItems: p.techItems || [],
    localRows: ecoLokaal,
    activityEvents: events,
    activityRead: ecoActiviteitGelezen,
    tellers: ecoRuimte === 'prive' && vk('post').tonen ? menuTellerStaat.tellers : undefined,
    weg: ecoRuimte === 'prive' ? menuTellerStaat.weg : undefined,
    tekstVanServer: (s) => meldingInTaal(s, p.lang),
    titelVanActiviteit: (ev) => activityTitle(ev, p.lang),
    contextVanActiviteit: (ev) => activiteitContext(ev, p.lang) || '',
  });
  const liveVoortgang = useMemo(() => detecteerLiveVoortgang(eco.stroom, p.lang), [eco.stroom, p.lang]);
  /* MELDINGEN-UX-001 + MELDPANEEL-002: één getal op de bel in beide groottes van het ene paneel. */
  const [v2OpenNieuw, setV2OpenNieuw] = useState<number | null>(null);
  useEffect(() => { if (!panelOpen || ecosysteemActief) setV2OpenNieuw(null); }, [panelOpen, ecosysteemActief]);
  const vensterNieuw = eco.stroom.filter((g) => g.status === 'nieuw').length;
  const compactSignaalExtra = !ecosysteemActief ? actieveRuimteSignalen.length : 0;
  const compactNieuw = (v2Model ? sectieLijst(v2Model.groepen, 'nieuw', Date.now()).length : 0) + compactSignaalExtra;
  const unreadCount = belAantal({
    vorm: ecosysteemActief ? 'venster' : v2Model ? 'compact' : 'klassiek',
    vensterNieuw, compactNieuw, compactOpenNieuw: panelOpen && v2OpenNieuw !== null ? v2OpenNieuw + compactSignaalExtra : null,
    klassiekOngelezen: localUnread + serverUnread + activityUnread + compactSignaalExtra, tech: techRegel ? techUnread : 0,
  });
  const historyCount = zichtbaarLokaal.length + server.length + events.length;
  const removeRetained = (id: string) => { releaseCanonicalNoticeAction(id); saveRetained((rows) => rows.filter((row) => row.id !== id)); };
  const markLocalRead = markRetainedRead;
  const stuurServerBatchGelezen = async (serverIds: readonly string[]) => {
    if (!aangemeld) return;
    const uniek = Array.from(new Set(serverIds.filter((id) => Boolean(id) && !id.startsWith('ai-wacht-elders:'))));
    if (!uniek.length) return;
    for (let i = 0; i < uniek.length; i += 80) {
      const chunk = uniek.slice(i, i + 80);
      try {
        await api.post('/api/owner/notifications/read', meldingLichaam({ notificationIds: chunk }));
      } catch {
        /* серверний стан узгодиться під час наступного оновлення */
      }
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('mijn-ruimte:meldingen-ververs'));
    }
  };

  const stuurV3BatchStatus = async (ids: readonly string[], status: 'nieuw' | 'gelezen' | 'archief' | 'opgelost', hoe: 'kaart' | 'bulk') => {
    if (!aangemeld) return;
    const uniek = Array.from(new Set(ids.filter(Boolean)));
    if (!uniek.length) return;
    const siteNotifs = uniek.filter((id) => id.startsWith('s:'));
    const overig = uniek.filter((id) => !id.startsWith('s:'));
    const chunks: string[][] = [];
    for (let i = 0; i < siteNotifs.length; i += 40) {
      chunks.push(siteNotifs.slice(i, i + 40));
    }
    if (overig.length) {
      if (!chunks.length) {
        for (let i = 0; i < overig.length; i += 40) chunks.push(overig.slice(i, i + 40));
      } else {
        chunks[0] = [...chunks[0], ...overig];
      }
    }
    for (const chunk of chunks) {
      await wijzigStatus({ ids: chunk, status, hoe });
    }
  };

  const zichtV3WachtrijRef = useRef<Set<string>>(new Set());
  const zichtServerWachtrijRef = useRef<Set<string>>(new Set());
  const zichtActWachtrijRef = useRef<Set<string>>(new Set());
  const zichtLokWachtrijRef = useRef<Set<string>>(new Set());
  const zichtBatchTimerRef = useRef<number | undefined>(undefined);

  const spoelZichtBatch = () => {
    if (zichtBatchTimerRef.current !== undefined && typeof window !== 'undefined') {
      window.clearTimeout(zichtBatchTimerRef.current);
      zichtBatchTimerRef.current = undefined;
    }
    const v3Ids = Array.from(zichtV3WachtrijRef.current);
    const serverIds = Array.from(zichtServerWachtrijRef.current);
    const actIds = Array.from(zichtActWachtrijRef.current);
    const lokIds = Array.from(zichtLokWachtrijRef.current);
    zichtV3WachtrijRef.current.clear();
    zichtServerWachtrijRef.current.clear();
    zichtActWachtrijRef.current.clear();
    zichtLokWachtrijRef.current.clear();
    if (lokIds.length) markRetainedReadMany(lokIds);
    for (const id of actIds) activityRef.current.markRead(id);
    if (serverIds.length) void stuurServerBatchGelezen(serverIds);
    if (v3Ids.length) void stuurV3BatchStatus(v3Ids, 'gelezen', 'kaart');
  };

  const planZichtBatch = () => {
    if (typeof window === 'undefined') {
      spoelZichtBatch();
      return;
    }
    if (zichtBatchTimerRef.current !== undefined) window.clearTimeout(zichtBatchTimerRef.current);
    zichtBatchTimerRef.current = window.setTimeout(() => {
      zichtBatchTimerRef.current = undefined;
      spoelZichtBatch();
    }, 250);
  };

  useEffect(() => () => {
    if (zichtBatchTimerRef.current !== undefined && typeof window !== 'undefined') {
      window.clearTimeout(zichtBatchTimerRef.current);
      zichtBatchTimerRef.current = undefined;
    }
  }, []);

  const markAll = async () => {
    if (zichtBatchTimerRef.current !== undefined && typeof window !== 'undefined') {
      window.clearTimeout(zichtBatchTimerRef.current);
      zichtBatchTimerRef.current = undefined;
    }
    zichtV3WachtrijRef.current.clear();
    zichtServerWachtrijRef.current.clear();
    zichtActWachtrijRef.current.clear();
    zichtLokWachtrijRef.current.clear();
    activity.markAllRead();
    if (localUnread) saveRetained((rows) => rows.map((row) => ({ ...row, read: true })));
    if (serverUnread) await p.onReadAllServer?.();
    if (menuTellerStaat.tellers.mail?.ongelezen) tellerWegklikken('mail');
    const nieuwV3Ids = eco.stroom
      .filter((g) => g.status === 'nieuw')
      .map((g) => syncBronGelezen(g).v3Sleutel)
      .filter(Boolean);
    await eco.allesGelezenEcosysteem();
    if (nieuwV3Ids.length) void stuurV3BatchStatus(nieuwV3Ids, 'gelezen', 'bulk');
  };
  const resetPosition = () => {
    const klasse = plaatsStaat().ctx.klasse;
    zetZijbalk((v) => ({ ...v, plaatsing: terugzetten(v.plaatsing, klasse, 'bel') }));
  };
  const toggleSound = () => {
    const next = !sound;
    setSound(next);
    soundRef.current = next;
    writeSharedPreferences({ notificationSound: next });
  };

  /* Het paneel (legacy lijst): wat in het open paneel te zien is, telt als gelezen — na een korte weergave. */
  useEffect(() => {
    if (!aangemeld || !panelOpen || v2 || ecosysteemActief) return;
    const lokaal = zichtbaarLokaal.filter((row) => !row.read).map((row) => row.id);
    const serverIds = server.filter((item) => !item.read).map((item) => item.id);
    const eventIds = events.filter((event) => !activity.read.has(event.id)).map((event) => event.id);
    if (!lokaal.length && !serverIds.length && !eventIds.length) return;
    const timer = window.setTimeout(() => {
      markRetainedReadMany(lokaal);
      if (serverIds.length) void stuurServerBatchGelezen(serverIds);
      for (const id of eventIds) activity.markRead(id);
    }, 700);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panelOpen, v2, ecosysteemActief, retained, p.serverItems, activity.events]);

  /* ☰ toont de teller als de bel in het menu staat (telefoon) */
  useEffect(() => { zetBelTeller(unreadCount); }, [unreadCount]);

  /* Telefoon (≤ 560 px): het paneel bedekt het scherm (meldingenpaneel.css) → modaal: Tab blijft erin, aria-modal. Computer: niet-modale popover. */
  const paneelModaal = typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 560px)').matches;
  const Icon = active?.kind === 'error' ? TriangleAlert : active?.kind === 'success' ? CircleCheck : active?.kind === 'warning' ? TriangleAlert : Info;
  const toastStijl = active ? styleOf(active.source || '', p.lang) : null;
  // INTEG-001: altijd een weg naar de plek waar u het oplost — de link van de melding, anders het onderdeel zelf («Відкрити: Пошта»).
  const toastLink = active ? (normalizeLink(active.link) ?? (toastStijl ? sectieLink(toastStijl.section, p.lang) : undefined)) : undefined;
  // Waar en over wie: onderdeel · dienst (Google, Microsoft …) · account, app of apparaat (alleen wat de bron weet).
  // MELDINGEN-UX-001: de toast in mensentaal — interne code naar de details, agentnaam als logo, één regel bovenaan (dienst · context).
  const toastTitel = active ? menselijkeTitel(active.text) : null;
  const toastLogo = toastTitel?.agent?.logo ?? (toastStijl && toastStijl.provider && (toastStijl.section === 'ai' || toastStijl.section === 'claude' || toastStijl.section === 'github') ? toastStijl.provider : null);
  const toastSectie = toastStijl ? [toastTitel?.agent?.naam || '', toastStijl.label, active?.context?.trim() || ''].filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).join(' · ') : '';

  /**
   * «Очистити»: de melding is afgehandeld — gelezen en naar «Архів» (niet gewist; terug te zetten in het paneel). De status staat op de
   * server (backend/meldingen-status.ts), dus ook op andere subdomeinen en apparaten.
   */
  const markeerIdsGelezen = (ids: readonly string[]) => {
    markRetainedReadMany(ids.filter((id) => id.startsWith('l:')).map((id) => id.slice(2)));
    const serverIds = ids.filter((id) => id.startsWith('s:')).map((id) => id.slice(2));
    if (serverIds.length) void stuurServerBatchGelezen(serverIds);
    for (const id of ids) {
      if (id.startsWith('a:')) activityRef.current.markRead(id.slice(2));
    }
  };
  const ruimOp = (ids: readonly string[], beveiliging: readonly string[] = []) => {
    if (!ids.length) return;
    markeerIdsGelezen(ids);
    if (aangemeld) {
      void wijzigStatus({ ids: [...ids], status: 'archief', hoe: ids.length > 1 ? 'bulk' : 'kaart', beveiliging: [...beveiliging] });
    }
  };
  const ruimToastOp = () => {
    const huidig = activeRef.current;
    if (!huidig?.meldingId) return;
    ruimOp([huidig.meldingId], isKritiekType(typeVanBron(huidig.source)) ? [huidig.meldingId] : []);
    dismiss();
  };

  const syncBronGelezen = (geb: Parameters<typeof MeldingenPortaalType>[0]['stroom'][number]) => {
    const serverId = geb.id.startsWith('s:')
      ? geb.id.slice(2)
      : geb.externeSleutel.startsWith('site_notif:')
        ? geb.externeSleutel.slice('site_notif:'.length)
        : typeof geb.meta?.serverId === 'string'
          ? geb.meta.serverId
          : '';
    const actId = geb.id.startsWith('a:')
      ? geb.id.slice(2)
      : geb.externeSleutel.startsWith('act:')
        ? geb.externeSleutel.slice('act:'.length)
        : typeof geb.meta?.activiteitId === 'string'
          ? geb.meta.activiteitId
          : '';
    const lokId = geb.id.startsWith('l:')
      ? geb.id.slice(2)
      : geb.externeSleutel.startsWith('l:')
        ? geb.externeSleutel.slice(2)
        : typeof geb.meta?.lokaalId === 'string'
          ? geb.meta.lokaalId
          : '';
    return {
      serverId,
      actId,
      lokId,
      v3Sleutel: serverId ? `s:${serverId}` : actId ? `a:${actId}` : lokId ? `l:${lokId}` : '',
    };
  };

  const wijzigEnSyncStatus: Parameters<typeof MeldingenPortaalType>[0]['onStatusWijzigen'] = async (geb, status, uitstelMinuten) => {
    if ((geb.id === 'teller:mail' || geb.externeSleutel === 'teller:mail') && (status === 'archief' || status === 'opgelost')) {
      tellerWegklikken('mail');
    }
    await eco.wijzigGebeurtenisStatus(geb, status, uitstelMinuten);
    const { serverId, actId, lokId, v3Sleutel } = syncBronGelezen(geb);
    if (status !== 'nieuw') {
      if (serverId) void p.onReadServer?.(serverId);
      if (actId) activity.markRead(actId);
      if (lokId) markLocalRead(lokId);
    }
    if (aangemeld && v3Sleutel && (status === 'archief' || status === 'opgelost' || status === 'nieuw' || status === 'gelezen')) {
      void wijzigStatus({ ids: [v3Sleutel], status, hoe: 'kaart' });
    }
  };

  const wijzigEnSyncBulkStatus: NonNullable<Parameters<typeof MeldingenPortaalType>[0]['onBulkStatusWijzigen']> = async (items, status, uitstelMinuten) => {
    if (status === 'archief' || status === 'opgelost') {
      if (items.some((geb) => geb.id === 'teller:mail' || geb.externeSleutel === 'teller:mail')) {
        tellerWegklikken('mail');
      }
    }
    await eco.wijzigGebeurtenissenStatusBulk(items, status, uitstelMinuten);
    const serverIds: string[] = [];
    const lokIds: string[] = [];
    const v3Ids: string[] = [];
    for (const geb of items) {
      const { serverId, actId, lokId, v3Sleutel } = syncBronGelezen(geb);
      if (status !== 'nieuw') {
        if (serverId) serverIds.push(serverId);
        if (actId) activity.markRead(actId);
        if (lokId) lokIds.push(lokId);
      }
      if (v3Sleutel && (status === 'archief' || status === 'opgelost' || status === 'nieuw' || status === 'gelezen')) {
        v3Ids.push(v3Sleutel);
      }
    }
    if (lokIds.length) markRetainedReadMany(lokIds);
    if (serverIds.length) void stuurServerBatchGelezen(serverIds);
    if (v3Ids.length) void stuurV3BatchStatus(v3Ids, status as 'nieuw' | 'gelezen' | 'archief' | 'opgelost', 'bulk');
  };

  const behandelZichtGelezen = (geb: Parameters<typeof MeldingenPortaalType>[0]['stroom'][number]) => {
    eco.registreerGelezenBijZicht(geb);
    const { serverId, actId, lokId, v3Sleutel } = syncBronGelezen(geb);
    let toegevoegd = false;
    if (serverId) { zichtServerWachtrijRef.current.add(serverId); toegevoegd = true; }
    if (actId) { zichtActWachtrijRef.current.add(actId); toegevoegd = true; }
    if (lokId) { zichtLokWachtrijRef.current.add(lokId); toegevoegd = true; }
    if (v3Sleutel && geb.status === 'nieuw') {
      zichtV3WachtrijRef.current.add(v3Sleutel);
      toegevoegd = true;
    }
    if (toegevoegd) planZichtBatch();
  };

  return (
    <>
      {active && (
        <section
          ref={toastRef as never}
          data-qa-id='canonical-notification-toast'
          data-no-edge-swipe='1'
          data-kapsel-vorm='een-regel'
          className={`canonical-notification-toast mr-toast mr-toast-kapsel kind-${active.kind}${active.action ? ' has-action' : ''}${active.expanded ? ' expanded' : ''}${paused ? ' is-paused' : ''}${active.levensduurMs == null ? ' is-sticky' : ''}`}
          style={toastPos
            ? {
                left: toastPos.left,
                top: toastPos.top,
                maxHeight: toastPos.maxHeight,
                right: 'auto',
                bottom: 'auto',
                ['--melding-top' as string]: `${toastPos.top}px`,
                ...(toastVeegDx ? { transform: `translateX(${toastVeegDx}px)`, opacity: Math.max(0.35, 1 - Math.abs(toastVeegDx) / 220) } : {}),
              }
            : { visibility: 'hidden' }}
          role={active.kind === 'error' ? 'alert' : 'status'}
          data-levensduur={active.levensduurMs ?? 'vast'}
          onClick={(event) => {
            if (toastPointerVeegRef.current?.moved) return;
            const doel = event.target instanceof Element ? event.target : null;
            if (doel?.closest('button,a,input,select,textarea')) return;
            toggleExpanded();
          }}
          onPointerEnter={(event) => { if (event.pointerType === 'mouse' || event.pointerType === 'pen') pauzeer('muis', true); }}
          onPointerLeave={(event) => { if (event.pointerType === 'mouse' || event.pointerType === 'pen') pauzeer('muis', false); }}
          onMouseEnter={() => { if (!aanrakingActiefRef.current && Date.now() - laatsteAanrakingMsRef.current >= 800) pauzeer('muis', true); }}
          onMouseLeave={() => pauzeer('muis', false)}
          onPointerDown={(event) => {
            if (event.pointerType === 'touch') {
              laatsteAanrakingMsRef.current = Date.now();
              aanrakingActiefRef.current = true;
              pauzeer('aanraking', true);
            }
            const doel = event.target instanceof Element ? event.target : null;
            if (!doel?.closest('button,a,input,select,textarea')) {
              toastPointerVeegRef.current = { x: event.clientX, y: event.clientY, id: event.pointerId, moved: false };
            } else {
              toastPointerVeegRef.current = null;
            }
          }}
          onPointerMove={(event) => {
            const st = toastPointerVeegRef.current;
            if (!st || st.id !== event.pointerId) return;
            const dx = event.clientX - st.x;
            const dy = event.clientY - st.y;
            if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.15) {
              st.moved = true;
              setToastVeegDx(dx);
            }
          }}
          onPointerUp={(event) => {
            if (event.pointerType === 'touch' && !heeftTouchEventRef.current) {
              laatsteAanrakingMsRef.current = Date.now();
              aanrakingActiefRef.current = false;
              pauzeer('aanraking', false);
            }
            const st = toastPointerVeegRef.current;
            if (st && st.id === event.pointerId) {
              const dx = event.clientX - st.x;
              const wasMoved = st.moved;
              setToastVeegDx(0);
              if (wasMoved && Math.abs(dx) >= 56) {
                toastPointerVeegRef.current = null;
                if (dx > 0 && activeRef.current?.meldingId) ruimToastOp();
                else dismiss();
                return;
              }
              window.setTimeout(() => {
                if (toastPointerVeegRef.current?.id === st.id) toastPointerVeegRef.current = null;
              }, 0);
            }
          }}
          onPointerCancel={(event) => {
            if (event.pointerType === 'touch' && !heeftTouchEventRef.current) {
              laatsteAanrakingMsRef.current = Date.now();
              aanrakingActiefRef.current = false;
              pauzeer('aanraking', false);
            }
            toastPointerVeegRef.current = null;
            setToastVeegDx(0);
          }}
          onTouchStart={(event) => { heeftTouchEventRef.current = true; laatsteAanrakingMsRef.current = Date.now(); aanrakingActiefRef.current = true; pauzeer('aanraking', true); toastVeegStartRef.current = event.touches[0] ? { x: event.touches[0].clientX, y: event.touches[0].clientY } : null; }}
          onTouchMove={(event) => {
            const st = toastVeegStartRef.current;
            const pt = event.touches[0];
            if (!st || !pt) return;
            const dx = pt.clientX - st.x;
            const dy = pt.clientY - st.y;
            if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.15) {
              if (toastPointerVeegRef.current) toastPointerVeegRef.current.moved = true;
              setToastVeegDx(dx);
            }
          }}
          onTouchEnd={(event) => {
            laatsteAanrakingMsRef.current = Date.now();
            if (!heeftAanrakingOpToast(event.touches)) { aanrakingActiefRef.current = false; pauzeer('aanraking', false); }
            const dx = toastVeegDx;
            toastVeegStartRef.current = null;
            setToastVeegDx(0);
            if (Math.abs(dx) >= 56) {
              toastPointerVeegRef.current = null;
              if (dx > 0 && activeRef.current?.meldingId) ruimToastOp();
              else dismiss();
            }
          }}
          onTouchCancel={(event) => { laatsteAanrakingMsRef.current = Date.now(); if (!heeftAanrakingOpToast(event.touches)) { aanrakingActiefRef.current = false; pauzeer('aanraking', false); } toastVeegStartRef.current = null; toastPointerVeegRef.current = null; setToastVeegDx(0); }}
          onContextMenu={(event) => { if (aanrakingActiefRef.current || Date.now() - laatsteAanrakingMsRef.current < 800) event.preventDefault(); }}
          // Alleen toetsenbordfocus pauzeert (een muisklik of korte tik houdt hem niet hangend via focus).
          onFocus={(event) => { let toets = false; try { toets = event.target instanceof Element && event.target.matches(':focus-visible'); } catch { toets = false; } if (toets) pauzeer('toets', true); }}
          onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) pauzeer('toets', false); }}
        >
          <span className='mr-toast-tegel' data-kleur={tegelKleur(toastStijl?.section || 'site')} aria-hidden='true'>
            {toastLogo ? <Logo kind={toastLogo} size={15} /> : toastStijl ? <toastStijl.Icon /> : <Icon />}
            {active.kind !== 'info' ? <i className='mr-toast-ernst'><Icon /></i> : null}
          </span>
          <div className='canonical-notification-toast-tekst'>
            {active.expanded && toastSectie ? <span className='canonical-notification-toast-sectie'>{toastSectie}</span> : null}
            <span className='canonical-notification-toast-titel'>{toastTitel?.titel || active.text}</span>
            {active.expanded && active.explain ? <p className='canonical-notification-toast-uitleg'>{active.explain}</p> : null}
            {active.expanded && active.details?.length ? (
              <div className='canonical-notification-details' data-qa-id='toast-uitgeklapt-details'>
                {active.details.map((sec, sIdx) => (
                  <div key={`${sec.title}:${sIdx}`} className='canonical-notification-detail-section'>
                    {sec.title ? <h4>{sec.title}</h4> : null}
                    <div>
                      {sec.items.map((r, rIdx) => {
                        const RIcon = (r.icon && DETAIL_ICON_COMPONENTS[r.icon]) || Info;
                        return (
                          <div key={`${r.label}:${rIdx}`} className='canonical-notification-detail-row'>
                            <RIcon aria-hidden='true' />
                            <span>
                              <small>{r.label}</small>
                              <strong className='canonical-notification-detail-value'>{r.value}</strong>
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            ) : null}
            {active.expanded && (toastLink || active.action || active.meldingId || active.bijlagen?.length) ? (
              <div className='canonical-notification-toast-acties'>
                {active.action ? (
                  <button
                    type='button'
                    className='canonical-notification-link mr-toast-hoofd'
                    data-qa-id='melding-actie-knop'
                    onClick={(event) => { event.stopPropagation(); void runAction(active.id, active.action!, true); }}
                  >
                    {active.action.label}
                  </button>
                ) : null}
                {toastLink ? <a className='canonical-notification-link mr-toast-hoofd' href={toastLink.href} data-qa-id='melding-openen' onClick={(event) => event.stopPropagation()}>{toastLink.label}</a> : null}
                {active.bijlagen?.length ? (
                  <button
                    type='button'
                    className='canonical-notification-opruimen'
                    data-qa-id='melding-bijlage-openen'
                    onClick={(event) => {
                      event.stopPropagation();
                      zetEcosysteemModusActief(true);
                      setPanelOpen(true);
                      dismiss();
                    }}
                  >
                    {t(`Вкладення (${active.bijlagen.length})`, `Bijlagen (${active.bijlagen.length})`)}
                  </button>
                ) : null}
                {active.meldingId ? (
                  <button type='button' className='canonical-notification-opruimen mr-toast-opruimen' data-qa-id='melding-opruimen' onClick={(event) => { event.stopPropagation(); ruimToastOp(); }}
                    title={t('Очистити: позначити прочитаним і перенести в «Архів» (можна повернути)', 'Opruimen: als gelezen markeren en naar «Archief» (terug te zetten)')} aria-label={t('Очистити', 'Opruimen')}>
                    <Archive aria-hidden='true' /><span>{t('Очистити', 'Opruimen')}</span>
                  </button>
                ) : null}
              </div>
            ) : null}
            {active.expanded ? <small className='canonical-notification-toast-meta'>{formatTime(active.createdAt)}{toastTitel?.code ? <>{' · '}{t('код', 'code')} <code>{toastTitel.code}</code></> : null}{' · '}{t('Автозакриття призупинено — змахніть, щоб прибрати', ' Automatisch sluiten gepauzeerd — veeg om te verbergen')}</small> : null}
            {paused && active.levensduurMs != null ? <span className='mr-sr' role='status'>{active.expanded ? t('Пауза: сповіщення розгорнуто, змахніть щоб прибрати', 'Pauze: melding uitgeklapt, veeg om te verbergen') : vastgehoudenMetAanraking ? t('Пауза: не зникне, поки тримаєте палець', 'Pauze: verdwijnt niet zolang u vasthoudt') : t('Пауза: не зникне, поки курсор на сповіщенні', 'Pauze: verdwijnt niet zolang de muis erop staat')}</span> : null}
          </div>
          {active.action ? (
            <button
              type='button'
              className='canonical-notification-action-icon'
              data-qa-id='toast-actie-icoon'
              aria-label={active.action.label}
              title={active.action.label}
              data-tooltip={active.action.label}
              onClick={(event) => { event.stopPropagation(); void runAction(active.id, active.action!, true); }}
            >
              <Undo2 />
            </button>
          ) : null}
          <button
            type='button'
            className='canonical-notification-icon-button canonical-notification-expand'
            data-qa-id='toast-uitklap-knop'
            aria-expanded={active.expanded}
            aria-label={active.expanded ? t('Згорнути сповіщення', 'Melding inklappen') : t('Розгорнути сповіщення', 'Melding uitklappen')}
            title={active.expanded ? t('Згорнути сповіщення', 'Melding inklappen') : t('Розгорнути сповіщення', 'Melding uitklappen')}
            onClick={(event) => { event.stopPropagation(); toggleExpanded(); }}
          >
            <ChevronDown aria-hidden='true' />
          </button>
          <button
            type='button'
            className='canonical-notification-icon-button canonical-notification-close-sr'
            onClick={(event) => { event.stopPropagation(); sluitDoorGebruiker(); }}
            aria-label={t('Закрити повідомлення', 'Melding sluiten')}
            title={t('Закрити повідомлення', 'Melding sluiten')}
          >
            <X />
          </button>
          {active.levensduurMs != null ? (
            <div className='canonical-notification-toast-balk' aria-hidden='true'>
              <i
                key={`${active.id}:${balkSegment.versie}`}
                ref={barRef as never}
                style={{ ['--toast-duur' as string]: `${balkSegment.duur}ms`, ['--toast-verstreken' as string]: `-${balkSegment.verstreken}ms` }}
              />
            </div>
          ) : null}
        </section>
      )}
      {active && toastPijl ? <span className='cnc-pijl is-toast' data-kant={toastPijl.kant} style={{ left: toastPijl.left, top: toastPijl.top }} aria-hidden='true' /> : null}

      <Plek knop='bel'>
        {(vorm, zone) => (
          <>
            <button
              ref={bellRef}
              data-qa-id='canonical-notification-bell'
              type='button'
              className='canonical-notification-bell'
              data-vorm={vorm}
              aria-expanded={panelOpen}
              aria-label={unreadCount ? t(`Непрочитаних сповіщень: ${unreadCount}`, `Ongelezen meldingen: ${unreadCount}`) : historyCount ? t(`Історія сповіщень: ${historyCount}`, `Meldingsgeschiedenis: ${historyCount}`) : t('Сповіщення', 'Meldingen')}
              onPointerEnter={() => {
                if (ecosysteemActief) void import('./meldingen/ecosysteem/MeldingenPortaal');
              }}
              onTouchStart={() => {
                if (ecosysteemActief) void import('./meldingen/ecosysteem/MeldingenPortaal');
              }}
              onFocus={() => {
                if (ecosysteemActief) void import('./meldingen/ecosysteem/MeldingenPortaal');
              }}
              onClick={toggleBell}
            >
              <Bell aria-hidden='true' />
              {vorm === 'rij' && <span className='plaats-rij-label'>{t('Сповіщення', 'Meldingen')}</span>}
              {unreadCount > 0 && <small>{unreadCount > 99 ? '99+' : unreadCount}</small>}
            </button>

            {vorm !== 'rij' && !panelOpen && !active && liveVoortgang ? (
              <button
                type='button'
                className='puls-live-pil'
                data-zone={zone}
                data-qa-id='melding-live-pil'
                onClick={toggleBell}
                title={`${liveVoortgang.label} (${liveVoortgang.tijdTekst})`}
              >
                <span className='puls-live-ring' aria-hidden='true' />
                {liveVoortgang.merkSleutel ? (
                  <Merk merk={liveVoortgang.merkSleutel} naam={liveVoortgang.label} maat={14} vorm='rond' />
                ) : null}
                <span className='puls-live-tekst'>
                  {liveVoortgang.label}
                  {liveVoortgang.procent !== null ? ` · ${liveVoortgang.procent}%` : ''}
                </span>
              </button>
            ) : vorm !== 'rij' && !panelOpen && !active && wachtOpTypPauze > 0 ? (
              <span
                className='puls-typ-wacht-pil'
                data-zone={zone}
                role='status'
                title={t('Некритичне сповіщення чекає завершення набору тексту', 'Niet-kritieke melding wacht tot u klaar bent met typen')}
              >
                <i aria-hidden='true' />
                <span>{t(`Чекає завершення набору (${wachtOpTypPauze})`, `Wacht op typen (${wachtOpTypPauze})`)}</span>
              </span>
            ) : null}
          </>
        )}
      </Plek>

      {panelOpen && !ecosysteemActief && (
        <section
          ref={panelRef}
          data-qa-id='canonical-notification-panel'
          className={`canonical-notification-panel${techRegel ? ' met-tech' : ''}${meer ? ' meer-open' : ''}${v2 ? ' is-v2' : ''}`}
          role='dialog'
          aria-modal={paneelModaal ? 'true' : undefined}
          tabIndex={-1}
          aria-label={t('Центр сповіщень', 'Meldingencentrum')}
          style={panelPos}
          onKeyDown={(event) => { if (paneelModaal) houdTab(event, focusbaar(event.currentTarget), { houder: event.currentTarget }); }}
          onPointerDownCapture={(event) => { if (meer && event.target instanceof Element && !event.target.closest('#cnc-acties,[data-qa-id="melding-meer"]')) setMeer(false); }}
        >
          <Suspense fallback={null}>
            {v2 ? (
              <>
                {actieveRuimteSignalen.length > 0 && (
                  <div className='cnc-pagina-signalen' data-cnc-pagina-signalen='1'>
                    {actieveRuimteSignalen.map((sig) => (
                      <div key={sig.id} className='cnc-pagina-signaal' data-signaal-id={sig.id}>
                        <div className='cnc-pagina-signaal-tekst'>
                          <strong>{p.lang === 'nl' ? sig.titelNl : sig.titelUk}</strong>
                          <small>{p.lang === 'nl' ? sig.berichtNl : sig.berichtUk}</small>
                        </div>
                        {sig.acties && sig.acties.length > 0 && (
                          <div className='cnc-pagina-signaal-acties'>
                            {sig.acties.map((a) => (
                              <button
                                key={a.id}
                                type='button'
                                className={`cnc-pagina-signaal-knop${a.primair ? ' is-primair' : ''}`}
                                data-signaal-actie={a.id}
                                onClick={() => {
                                  void voerPaginaSignaalActieUit(sig.id, a.id);
                                  if (a.sluitPaneel !== false) setPanelOpen(false);
                                }}
                              >
                                {p.lang === 'nl' ? a.labelNl : a.labelUk}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
                <MeldingenV2
                  lang={p.lang}
                  onNieuwAantal={setV2OpenNieuw}
                  local={zichtbaarLokaal as never}
                  server={server as never}
                  events={events}
                  readEvents={activity.read}
                  regels={v2Regels}
                  onReadLocal={markLocalRead}
                  onReadServer={p.onReadServer}
                  onReadEvent={activity.markRead}
                  onMarkAll={markAll}
                  geluid={sound}
                  onGeluid={toggleSound}
                  onSluiten={() => setPanelOpen(false)}
                  onVenster={() => { zetEcosysteemModusActief(true); }}
                  uitlegV3={uitlegV3Actief}
                  techTypen={!!tech.profiel}
                  tech={techRegel ? { aantal: techUnread, open: () => { setPanelOpen(false); openTechMeldingen(); }, tekst: techSamenvattingTekst(p.lang, techUnread) } : null}
                />
              </>
            ) : (
              <>
                <header>
                  {instellingen && (
                    <button type='button' className='cnc-terug' onClick={() => setInstellingen(false)} aria-label={t('До сповіщень', 'Terug naar meldingen')} title={t('До сповіщень', 'Terug naar meldingen')}>
                      <ArrowLeft aria-hidden='true' />
                    </button>
                  )}
                  <div>
                    <strong>{t('Сповіщення', 'Meldingen')}</strong>
                    <small><span role='status'>{t(`Непрочитаних: ${unreadCount}`, `Ongelezen: ${unreadCount}`)}</span>{t(` · Історія: ${historyCount}`, ` · Geschiedenis: ${historyCount}`)}</small>
                  </div>
                  <button type='button' ref={meerKnopRef} className='cnc-meer-knop' data-qa-id='melding-meer' aria-expanded={meer} aria-controls='cnc-acties' aria-label={t('Інші дії: звук, типи, позначити все, повернути дзвоник на типове місце', 'Meer acties: geluid, soorten, alles gelezen, bel terug naar de standaardplek')} title={t('Інші дії', 'Meer acties')} onClick={() => setMeer((v) => !v)}>
                    <Ellipsis aria-hidden='true' />
                  </button>
                  <button
                    type='button'
                    className='cnc-ecosysteem-schakel mv2-vorm-schakel'
                    data-qa-id='melding-ecosysteem-openen'
                    onClick={() => { zetEcosysteemModusActief(true); }}
                    title={t('Відкрити сповіщення у великому вікні. Повернутися — кнопкою «Компактно» у вікні.', 'Meldingen openen in een groot venster. Terug met de knop «Compact» in het venster.')}
                  >
                    <AppWindow aria-hidden='true' /><span>{t('Вікно', 'Venster')}</span>
                  </button>
                  <button type='button' onClick={() => setPanelOpen(false)} aria-label={t('Закрити панель сповіщень', 'Meldingenpaneel sluiten')} title={t('Закрити панель сповіщень', 'Meldingenpaneel sluiten')}><X /></button>
                </header>
                {techRegel && (
                  <button type='button' className='canonical-notification-tech' data-qa-id='tech-meldingen-samenvatting' data-tech-aantal={techUnread} onClick={() => { setPanelOpen(false); openTechMeldingen(); }}>
                    <ShieldCheck aria-hidden='true' />
                    <span>
                      {techSamenvattingTekst(p.lang, techUnread)}
                      <small>{tech.activatie && tech.activatie.eind > Date.now() + tech.scheef ? t('Відкрити технічну панель', 'Technisch paneel openen') : t('Спершу увімкніть технічний профіль — потім панель відкриється сама', 'Zet eerst het technisch profiel aan — daarna opent het paneel vanzelf')}</small>
                    </span>
                    <b aria-hidden='true'>{techUnread > 99 ? '99+' : techUnread}</b>
                  </button>
                )}
                {!instellingen && actieveRuimteSignalen.length > 0 && (
                  <div className='cnc-pagina-signalen' data-cnc-pagina-signalen='1'>
                    {actieveRuimteSignalen.map((sig) => (
                      <div key={sig.id} className='cnc-pagina-signaal' data-signaal-id={sig.id}>
                        <div className='cnc-pagina-signaal-tekst'>
                          <strong>{p.lang === 'nl' ? sig.titelNl : sig.titelUk}</strong>
                          <small>{p.lang === 'nl' ? sig.berichtNl : sig.berichtUk}</small>
                        </div>
                        {sig.acties && sig.acties.length > 0 && (
                          <div className='cnc-pagina-signaal-acties'>
                            {sig.acties.map((a) => (
                              <button
                                key={a.id}
                                type='button'
                                className={`cnc-pagina-signaal-knop${a.primair ? ' is-primair' : ''}`}
                                data-signaal-actie={a.id}
                                onClick={() => {
                                  void voerPaginaSignaalActieUit(sig.id, a.id);
                                  if (a.sluitPaneel !== false) setPanelOpen(false);
                                }}
                              >
                                {p.lang === 'nl' ? a.labelNl : a.labelUk}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
                {instellingen ? (
                  <Suspense fallback={null}>
                    <MeldingVoorkeurenPaneel lang={p.lang} techTypen={!!tech.profiel} />
                  </Suspense>
                ) : (
                  <NotificationPanelBody lang={p.lang} local={zichtbaarLokaal} server={server} events={events} readEvents={activity.read} onReadLocal={markLocalRead} onRemoveLocal={removeRetained} onRunAction={(id, action) => runAction(id, action)} onReadServer={p.onReadServer} onReadEvent={activity.markRead} detailIcons={DETAIL_ICON_COMPONENTS as never}
                    status={v3Status} onOpruimen={ruimOp} onTerug={(ids) => { if (aangemeld) void wijzigStatus({ ids: [...ids], status: 'nieuw', hoe: ids.length > 1 ? 'bulk' : 'kaart' }); }} />
                )}
                <footer
                  id='cnc-acties'
                  className={meer ? 'is-open' : undefined}
                  role='group'
                  onKeyDown={(event) => {
                    if (!meer) return;
                    if (menuToets(event, focusbaar(event.currentTarget))) return;
                    if (event.key === 'Tab') { setMeer(false); meerKnopRef.current?.focus(); }
                  }}
                  aria-label={t('Дії зі сповіщеннями', 'Acties voor meldingen')}
                >
                  <button type='button' onClick={toggleSound} data-tooltip={sound ? t('Звук увімкнено', 'Geluid aan') : t('Звук вимкнено', 'Geluid uit')}>
                    {sound ? <Volume2 /> : <VolumeX />}
                    <span className='cnc-actie-tekst'>{sound ? t('Звук увімкнено', 'Geluid aan') : t('Звук вимкнено', 'Geluid uit')}</span>
                  </button>
                  <button type='button' onClick={() => { setInstellingen((v) => !v); setMeer(false); }} aria-pressed={instellingen} data-qa-id='melding-typen' data-tooltip={t('Типи сповіщень', 'Soorten meldingen')}>
                    <SlidersHorizontal />
                    <span className='cnc-actie-tekst'>{instellingen ? t('До сповіщень', 'Terug naar meldingen') : t('Типи сповіщень', 'Soorten meldingen')}</span>
                  </button>
                  <button type='button' onClick={() => { resetPosition(); setMeer(false); }} data-tooltip={t('Повернути на типове місце', 'Terug naar de standaardplek')}>
                    <RotateCcw />
                    <span className='cnc-actie-tekst'>{t('Повернути на типове місце', 'Terug naar de standaardplek')}</span>
                  </button>
                  <button type='button' disabled={unreadCount === 0} onClick={() => { setMeer(false); void markAll(); }}>
                    <CheckCheck />
                    <span className='cnc-actie-tekst'>{t('Позначити все прочитаним', 'Alles als gelezen')}</span>
                  </button>
                </footer>
              </>
            )}
          </Suspense>
        </section>
      )}
      {ecosysteemActief && (panelOpen || (vensterModusActief && !!eco.profiel?.geometrie?.minimalePil)) && (
        <Suspense fallback={null}>
          <MeldingenPortaal
            lang={p.lang}
            scope={p.scope}
            open={panelOpen}
            compactBijBel={eenheidPuls && !vensterModusActief}
            ruimte={ecoRuimte}
            subdomeinNu={subdomeinNu}
            profiel={eco.profiel}
            stroom={eco.stroom}
            laden={eco.laden}
            sound={sound}
            techTypen={!!tech.profiel}
            nietStorenTot={v2Regels.nietStoren?.tot ?? null}
            onZetNietStoren={(min) => { if (aangemeld) void bewaarRegels(zetNietStoren(v2Regels, min)); }}
            onStilVoorKanaal={(k) => { if (aangemeld) void bewaarRegels(zetRegel(v2Regels, { dienst: k }, 'stil')); }}
            onSluiten={() => setPanelOpen(false)}
            onOpenen={() => setPanelOpen(true)}
            onToggleSound={toggleSound}
            onVervers={() => void eco.verversStroom(true)}
            onSlaGeometrieOp={eco.slaGeometrieOp}
            onWerkProfielBij={eco.werkProfielBij}
            onRegistreerAfgeleverd={eco.registreerAfgeleverd}
            onRegistreerZichtGelezen={behandelZichtGelezen}
            onStatusWijzigen={wijzigEnSyncStatus}
            onBulkStatusWijzigen={wijzigEnSyncBulkStatus}
            onOntleden={(g, modus, aanbieder) => eco.ontledenMetAi(g, modus, aanbieder)}
            onMarkAll={() => void markAll()}
            onSwitchToClassic={() => { zetEcosysteemModusActief(false); setPanelOpen(true); }}
            onOpenVensterModus={() => { zetEcosysteemModusActief(true); setPanelOpen(true); }}
          />
        </Suspense>
      )}
      {panelOpen && !ecosysteemActief && paneelPijl ? <span className='cnc-pijl' data-kant={paneelPijl.kant} data-qa-id='melding-paneel-pijl' style={{ left: paneelPijl.left, top: paneelPijl.top }} aria-hidden='true' /> : null}
    </>
  );
}
