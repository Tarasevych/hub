// Єдиний портальний центр «Пульт уваги, спокою та дії» у двох розмірах: компактному біля дзвіночка
// та розгорнутому двоколонковому вікні (GEMINI-002 + MELDPANEEL-002 + MELDPANEEL-003).
// Успадковує живу палітру й тему сайту (.canonical-chrome), звільняє понад 80% простору під картки подій,
// підтримує вільне 8-стороннє змінення розміру в обох режимах та незмінну прив’язку до видимого дзвіночка.

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { createPortal } from 'react-dom';
import {
  Archive,
  Bell,
  BellDot,
  BellOff,
  BookOpen,
  Check,
  CheckCheck,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ChevronsDownUp,
  ChevronsUpDown,
  Clock3,
  Info,
  Layers,
  Maximize2,
  Minimize2,
  Network,
  PanelRightClose,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Undo2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  MELDING_KAPSEL_AFLEVERING_VLAG,
  isMeldingOngelezen,
  kanaalLabel,
  pasVensterMaatAan,
  standaardGroeperingVoorkeuren,
  type AiAanbiederKeuze,
  type MeldingAiSamenvatting,
  type MeldingEcosysteemGebeurtenis,
  type MeldingEcosysteemProfiel,
  type MeldingGebeurtenisStatus,
  type MeldingGeluidContext,
  type MeldingKanaal,
  type MeldingSubdomein,
  type RandRichting,
  type RuimteType,
  type VensterGeometrie,
} from '../../../shared/meldingen-ecosysteem';
import {
  berekenPaneelPositieBijBel,
  type AnkerZone,
  type BerekenPaneelPositieUitvoer,
  type DockPositie,
} from '../../../shared/meldingen-ankering';
import {
  berekenBelTeller,
  groepeerMeldingen,
  type MeldingGroep,
} from '../../../shared/meldingen-groepering';
import type { MeldingType, TypeVoorkeur } from '../../../shared/melding-typen';
import {
  PULS_TYPE_FILTERS,
  bouwRustigOverzicht,
  pasPulsTypeFilterToe,
  subdomeinMenselijkLabel,
  uitstelKeuzeLabel,
  verrijkGebeurtenisVoorPuls,
  type PulsOorzaakKeten,
  type PulsTypeFilterDef,
  type PulsTypeFilterSleutel,
  type VoorwaardelijkUitstelSoort,
} from '../../../shared/meldingen-puls/kern';
import { openMeldingInstellingenVenster, voerPaginaSignaalActieUit, type MeldingInstellingenTab, type PaginaSignaal } from '../../canoniek-meldingen';
import { KluisPaneelOntgrendeling, meldeKluisPaneelGesloten } from '../../platform/kluis-poort';
import { canonicalNavigationUrl } from '../../canoniek-navigatie';
import { vertaalAanmeldMethode } from '../../../shared/meldingen-ecosysteem/tolk';
import MerkLogo from '../../merk/MerkLogo';
import './meldingen-ecosysteem.css';
import { usePlaatsStaat } from '../../plaatsing/plaatsing-staat';
import { focusbaar, focusVerloren, houdTab } from '../../platform/toegankelijk';
import { useZijbalkVoorkeuren } from '../../zijbalk-voorkeuren';
import IcoonActieKnop from '../IcoonActieKnop';
import { usePortaalUiterlijk } from '../weergave-keuze';
import MeldingModusKiezer from '../MeldingModusKiezer';
import MeldingVoorkeurenPaneel from '../MeldingVoorkeurenPaneel';
import PulsOorzaakKetenKaart from '../puls/PulsOorzaakKetenKaart';
import {
  PulsBronTeken,
  PulsDienstChip,
  PulsIcoon,
  PulsKlimopZegel,
  PulsMandaatStraalBlok,
} from '../puls/PulsVisueelAnker';
import { usePulsSlimmeStaat } from '../puls/puls-opslag';
import MeldingAfleveringControle from './MeldingAfleveringControle';
import MeldingAiPaneel from './MeldingAiPaneel';
import MeldingBijlageSpeler from './MeldingBijlageSpeler';
import MeldingGroepKaart from './MeldingGroepKaart';
import MeldingGroeperingPaneel from './MeldingGroeperingPaneel';
import MeldingInstellingenVenster from './MeldingInstellingenVenster';
import MeldingVeegKaart, { schoonKaartTitel } from './MeldingVeegKaart';

const RANDEN: readonly RandRichting[] = ['n', 'z', 'w', 'o', 'nw', 'no', 'zw', 'zo'];
const DND_KEUZES_MIN = [30, 60, 120, 480] as const;
const COMPACT_MAAT_SLEUTEL = 'mr:puls:compact-maat:v1';
const KOLOM_BREUK_SLEUTEL = 'mr:puls:kolom-breuk:v1';
const STANDAARD_COMPACT_BREEDTE = 432;
const STANDAARD_COMPACT_HOOGTE = 590;
const STANDAARD_BREED_BREEDTE = 800;
const STANDAARD_BREED_HOOGTE = 660;
const STANDAARD_KOLOM_BREUK = 0.477;
const MIN_KOLOM_BREUK = 0.25;
const MAX_KOLOM_BREUK = 0.75;
const VISIBLE_BATCH = 25;

const useIsomorfLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

function klemKolomBreuk(waarde: number): number {
  if (!Number.isFinite(waarde)) return STANDAARD_KOLOM_BREUK;
  return Math.round(Math.min(MAX_KOLOM_BREUK, Math.max(MIN_KOLOM_BREUK, waarde)) * 1000) / 1000;
}

function leesKolomBreuk(): number {
  if (typeof window === 'undefined') return STANDAARD_KOLOM_BREUK;
  try {
    const rauw = window.localStorage.getItem(KOLOM_BREUK_SLEUTEL);
    if (rauw) {
      const n = Number(rauw);
      if (Number.isFinite(n) && n >= MIN_KOLOM_BREUK && n <= MAX_KOLOM_BREUK) {
        return klemKolomBreuk(n);
      }
    }
  } catch {
    /* сховище недоступне */
  }
  return STANDAARD_KOLOM_BREUK;
}

function bewaarKolomBreuk(breuk: number) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(KOLOM_BREUK_SLEUTEL, String(klemKolomBreuk(breuk)));
  } catch {
    /* сховище недоступне */
  }
}

type DokMatenCache = {
  dokBoven: number;
  dokOnder: number;
  dokLinks: number;
  dokRechts: number;
  topOnder: number;
};

function leesDokMatenUitDom(): DokMatenCache {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return { dokBoven: 0, dokOnder: 0, dokLinks: 0, dokRechts: 0, topOnder: 0 };
  }
  let dokBoven = 0;
  let dokOnder = 0;
  let dokLinks = 0;
  let dokRechts = 0;
  let topOnder = 0;
  try {
    const s = getComputedStyle(document.documentElement);
    const n = (k: string) => Math.max(0, parseFloat(s.getPropertyValue(k)) || 0);
    dokBoven = n('--venster-dok-boven');
    dokOnder = n('--venster-dok-onder');
    dokLinks = n('--venster-dok-links');
    dokRechts = n('--venster-dok-rechts');
    const bel = vindZichtbareBel();
    const topAnker = document.querySelector<HTMLElement>('.canonical-account-anchor, .canonical-topbar');
    const maxTop = Math.max(
      bel ? Math.round(bel.bottom + 4) : 0,
      topAnker ? Math.round(topAnker.getBoundingClientRect().bottom + 4) : 0,
    );
    if (maxTop > 0 && maxTop < 120) {
      topOnder = maxTop;
    }
  } catch {
    /* без обчислених змінних */
  }
  return { dokBoven, dokOnder, dokLinks, dokRechts, topOnder };
}

function leesScherm(voorVolledig = false, dokCache?: DokMatenCache | null) {
  if (typeof window === 'undefined') {
    return { breedte: 1280, hoogte: 800, dokBoven: 0, dokOnder: 0, dokLinks: 0, dokRechts: 0 };
  }
  const dok = dokCache ?? leesDokMatenUitDom();
  return {
    breedte: window.innerWidth || 1280,
    hoogte: window.innerHeight || 800,
    dokBoven: voorVolledig && dok.topOnder > 0 ? Math.max(dok.dokBoven, dok.topOnder) : dok.dokBoven,
    dokOnder: dok.dokOnder,
    dokLinks: dok.dokLinks,
    dokRechts: dok.dokRechts,
  };
}

function leesIsAanraakApparaat(): boolean {
  if (typeof window === 'undefined') return false;
  if (typeof window.matchMedia === 'function') {
    try {
      if (window.matchMedia('(hover: none), (pointer: coarse)').matches) return true;
    } catch {
      /* без медіа-запиту */
    }
  }
  return (window.innerWidth || 1280) <= 768;
}

function leesCompactMaat(): { breedte: number; hoogte: number } {
  if (typeof window === 'undefined') {
    return { breedte: STANDAARD_COMPACT_BREEDTE, hoogte: STANDAARD_COMPACT_HOOGTE };
  }
  try {
    const rauw = window.localStorage.getItem(COMPACT_MAAT_SLEUTEL);
    if (rauw) {
      const parsed = JSON.parse(rauw) as { breedte?: unknown; hoogte?: unknown };
      const b = Number(parsed?.breedte);
      const h = Number(parsed?.hoogte);
      if (Number.isFinite(b) && Number.isFinite(h) && b >= 310 && h >= 300) {
        return { breedte: Math.round(b), hoogte: Math.round(h) };
      }
    }
  } catch {
    /* сховище недоступне */
  }
  return { breedte: STANDAARD_COMPACT_BREEDTE, hoogte: STANDAARD_COMPACT_HOOGTE };
}

function bewaarCompactMaat(breedte: number, hoogte: number) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      COMPACT_MAAT_SLEUTEL,
      JSON.stringify({ breedte: Math.round(breedte), hoogte: Math.round(hoogte) }),
    );
  } catch {
    /* сховище недоступне */
  }
}

/** Знаходить видиму кнопку дзвіночка на поточній сторінці (включно з дзвіночком вигляду «Макет» на /melding). */
export function vindZichtbareBel(): DOMRect | null {
  if (typeof document === 'undefined') return null;
  const kandidaten = Array.from(
    document.querySelectorAll<HTMLElement>('[data-bel-anker="maquette"], .canonical-notification-bell'),
  );
  for (const el of kandidaten) {
    try {
      const stijl = getComputedStyle(el);
      if (stijl.display === 'none' || stijl.visibility === 'hidden' || parseFloat(stijl.opacity || '1') === 0) {
        continue;
      }
    } catch {
      /* без обчисленого стилю */
    }
    const r = el.getBoundingClientRect();
    if (r && r.width > 2 && r.height > 2) return r;
  }
  return null;
}

type StatusFilter = 'actief' | 'nieuw' | 'uitgesteld' | 'opgelost' | 'archief' | 'alle';

export { PULS_TYPE_FILTERS, pasPulsTypeFilterToe, type PulsTypeFilterDef, type PulsTypeFilterSleutel };

type OngedaanMakenStaat = {
  id: string;
  tekst: string;
  vorigeItems: Array<{ geb: MeldingEcosysteemGebeurtenis; vorigeStatus: MeldingGebeurtenisStatus }>;
  verlooptOp: number;
};

type Props = {
  lang: 'uk' | 'nl';
  scope?: string;
  open: boolean;
  compactBijBel?: boolean;
  ruimte: RuimteType;
  subdomeinNu: MeldingSubdomein;
  profiel: MeldingEcosysteemProfiel;
  stroom: MeldingEcosysteemGebeurtenis[];
  laden: boolean;
  sound: boolean;
  typeVoorkeuren?: Partial<Record<MeldingType, TypeVoorkeur>>;
  techTypen?: boolean;
  nietStorenTot?: number | null;
  actieveSignalen?: PaginaSignaal[];
  focusSignaalId?: string | null;
  ontgrendelInlineOpen?: boolean;
  onOpenInstellingen?: (tab?: MeldingInstellingenTab) => void;
  techBanner?: { aantal: number; onOpen: () => void; tekst: string } | null;
  onWisselRuimte?: (doel: RuimteType) => void;
  onZetNietStoren?: (minuten: number | null) => void;
  onStilVoorKanaal?: (kanaal: MeldingKanaal) => void;
  onSluiten: () => void;
  onOpenen: () => void;
  onToggleSound: () => void;
  onVervers: () => void;
  onSlaGeometrieOp: (geo: VensterGeometrie, direct?: boolean) => void;
  onWerkProfielBij?: (updater: (oud: MeldingEcosysteemProfiel) => MeldingEcosysteemProfiel, directOpslaan?: boolean) => void;
  onRegistreerAfgeleverd?: (gebeurtenissen: ReadonlyArray<Pick<MeldingEcosysteemGebeurtenis, 'id' | 'externeSleutel' | 'afgeleverdOp'>>) => void;
  onRegistreerZichtGelezen?: (g: MeldingEcosysteemGebeurtenis) => void;
  onStatusWijzigen: (g: MeldingEcosysteemGebeurtenis, status: MeldingGebeurtenisStatus, uitstelMinuten?: number) => Promise<void>;
  onBulkStatusWijzigen?: (items: ReadonlyArray<MeldingEcosysteemGebeurtenis>, status: MeldingGebeurtenisStatus, uitstelMinuten?: number) => Promise<void>;
  onOntleden: (g: MeldingEcosysteemGebeurtenis, modus: 'intern' | 'extern', aanbieder?: AiAanbiederKeuze) => Promise<MeldingAiSamenvatting>;
  onMarkAll: () => void;
  onCompactModus?: () => void;
  onVensterModus?: () => void;
};

function TabIcoon({ sleutel }: { sleutel: StatusFilter }) {
  if (sleutel === 'actief') return <Sparkles aria-hidden='true' />;
  if (sleutel === 'nieuw') return <BellDot aria-hidden='true' />;
  if (sleutel === 'uitgesteld') return <Clock3 aria-hidden='true' />;
  if (sleutel === 'opgelost') return <CheckCircle2 aria-hidden='true' />;
  if (sleutel === 'archief') return <Archive aria-hidden='true' />;
  return <Layers aria-hidden='true' />;
}

export default function MeldingenPortaal({
  lang,
  scope = 'standaard',
  open,
  compactBijBel = false,
  ruimte,
  subdomeinNu,
  profiel,
  stroom,
  laden,
  sound,
  typeVoorkeuren,
  techTypen = false,
  nietStorenTot = null,
  actieveSignalen = [],
  focusSignaalId = null,
  ontgrendelInlineOpen = false,
  onOpenInstellingen,
  techBanner = null,
  onWisselRuimte,
  onZetNietStoren,
  onStilVoorKanaal,
  onSluiten,
  onOpenen: _onOpenen,
  onToggleSound,
  onVervers,
  onSlaGeometrieOp,
  onWerkProfielBij,
  onRegistreerAfgeleverd,
  onRegistreerZichtGelezen,
  onStatusWijzigen,
  onBulkStatusWijzigen,
  onOntleden,
  onMarkAll,
  onCompactModus,
  onVensterModus,
}: Props) {
  const t = (uk: string, nl: string) => (lang === 'uk' ? uk : nl);
  const portaalUiterlijk = usePortaalUiterlijk(open);
  const plaatsStaatNu = usePlaatsStaat();
  const belZone = (plaatsStaatNu.indeling.plek.bel || '') as AnkerZone | '';

  const [paneelSchaal, setPaneelSchaal] = useState<'compact' | 'breed' | 'volledig'>(() =>
    compactBijBel ? 'compact' : profiel.geometrie.modus === 'volledig' ? 'volledig' : 'breed',
  );
  const paneelSchaalRef = useRef(paneelSchaal);
  paneelSchaalRef.current = paneelSchaal;
  const dokCacheRef = useRef<DokMatenCache | null>(null);
  const prevCompactPropRef = useRef(compactBijBel);
  useEffect(() => {
    if (prevCompactPropRef.current !== compactBijBel) {
      prevCompactPropRef.current = compactBijBel;
      setPaneelSchaal(compactBijBel ? 'compact' : profiel.geometrie.modus === 'volledig' ? 'volledig' : 'breed');
    }
  }, [compactBijBel, profiel.geometrie.modus]);

  const [compactMaat, setCompactMaat] = useState<{ breedte: number; hoogte: number }>(() => leesCompactMaat());
  const compactMaatRef = useRef(compactMaat);
  compactMaatRef.current = compactMaat;
  const [breedMaat, setBreedMaat] = useState<{ breedte: number; hoogte: number }>(() => ({
    breedte: profiel.geometrie.breedte >= 680 ? profiel.geometrie.breedte : STANDAARD_BREED_BREEDTE,
    hoogte: profiel.geometrie.hoogte >= 360 ? profiel.geometrie.hoogte : STANDAARD_BREED_HOOGTE,
  }));
  const breedMaatRef = useRef(breedMaat);
  breedMaatRef.current = breedMaat;
  const [ankerRev, setAnkerRev] = useState(0);

  const berekenAnkerNu = useCallback(
    (schaalNu: 'compact' | 'breed' | 'volledig', maatNu: { breedte: number; hoogte: number }, verseDok = false): BerekenPaneelPositieUitvoer => {
      const voorVolledig = schaalNu === 'volledig';
      if (verseDok || !dokCacheRef.current) {
        dokCacheRef.current = leesDokMatenUitDom();
      }
      const scherm = leesScherm(voorVolledig, dokCacheRef.current);
      const belRect = vindZichtbareBel();
      const dockAttr =
        typeof document !== 'undefined'
          ? (document.querySelector('.canonical-chrome')?.getAttribute('data-dock') as DockPositie | null)
          : null;
      const doelMaat = voorVolledig
        ? {
            breedte: Math.max(320, scherm.breedte - scherm.dokLinks - scherm.dokRechts - 16),
            hoogte: Math.max(320, scherm.hoogte - scherm.dokBoven - scherm.dokOnder - 16),
          }
        : maatNu;
      return berekenPaneelPositieBijBel({
        belRect: belRect
          ? {
              left: belRect.left,
              top: belRect.top,
              right: belRect.right,
              bottom: belRect.bottom,
              width: belRect.width,
              height: belRect.height,
            }
          : null,
        paneelMaat: doelMaat,
        viewport: {
          width: scherm.breedte,
          height: scherm.hoogte,
          dokBoven: scherm.dokBoven,
          dokOnder: scherm.dokOnder,
          dokLinks: scherm.dokLinks,
          dokRechts: scherm.dokRechts,
        },
        zone: belZone,
        dock: dockAttr || 'links',
        gap: schaalNu === 'compact' ? 14 : 10,
      });
    },
    [belZone],
  );

  const actieveMaat = paneelSchaal === 'compact' ? compactMaat : breedMaat;
  const [ankerPos, setAnkerPos] = useState<BerekenPaneelPositieUitvoer>(() => berekenAnkerNu(paneelSchaal, actieveMaat));
  const laatstePosRef = useRef<BerekenPaneelPositieUitvoer>(ankerPos);
  laatstePosRef.current = ankerPos;
  const vorigeVoorVolledigRef = useRef<'compact' | 'breed' | null>(null);
  const berekendeSleutelRef = useRef<string>('');

  const [kolomBreuk, setKolomBreuk] = useState<number>(() => leesKolomBreuk());
  const laatsteKolomBreukRef = useRef<number>(kolomBreuk);
  laatsteKolomBreukRef.current = kolomBreuk;
  const [schotActief, setSchotActief] = useState(false);
  const [vensterScherpVoorop, setVensterScherpVoorop] = useState(true);
  const [vensterSleept, setVensterSleept] = useState(false);
  const schotSleepRef = useRef<{ pointerId: number } | null>(null);
  const lichaamRef = useRef<HTMLDivElement | null>(null);

  const [schermBreedte, setSchermBreedte] = useState<number>(() => (typeof window === 'undefined' ? 1280 : window.innerWidth || 1280));
  const [zoek, setZoek] = useState('');
  const [filterOpen, setFilterOpen] = useState(false);
  const [typeFilterOpen, setTypeFilterOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('actief');
  const [kanaalFilter, setKanaalFilter] = useState<PulsTypeFilterSleutel>('alle');
  const [sorteerVolgorde, setSorteerVolgorde] = useState<'tijd' | 'focus' | 'kanaal'>('tijd');
  const [visibleCount, setVisibleCount] = useState<number>(VISIBLE_BATCH);
  const [gelezenInSessieIds, setGelezenInSessieIds] = useState<Set<string>>(() => new Set());
  const [handmatigOngelezenIds, setHandmatigOngelezenIds] = useState<Set<string>>(() => new Set());
  const [uitgevoerdeActieSleutels, setUitgevoerdeActieSleutels] = useState<Set<string>>(() => {
    if (typeof window === 'undefined') return new Set();
    try {
      const rauw = window.localStorage.getItem(`mr:puls:uitgevoerd:${scope}:${ruimte}`);
      if (rauw) {
        const parsed = JSON.parse(rauw);
        if (Array.isArray(parsed)) return new Set(parsed.filter((x): x is string => typeof x === 'string'));
      }
    } catch {
      /* сховище недоступне */
    }
    return new Set();
  });
  const [alleenDitSubdomein, setAlleenDitSubdomein] = useState(false);
  const [toonVoorkeuren, setToonVoorkeuren] = useState(false);
  const [toonGroepering, setToonGroepering] = useState(false);
  const [kluisOntgrendelOpen, setKluisOntgrendelOpen] = useState(() => Boolean(open && ontgrendelInlineOpen));
  const [lokaalInstellingenTab, setLokaalInstellingenTab] = useState<MeldingInstellingenTab | null>(null);
  const [warmInDom, setWarmInDom] = useState(() => true);
  const wasOpenVoorKluisRef = useRef(open);
  const [ruimteMenuOpen, setRuimteMenuOpen] = useState(false);
  const [dndMenuOpen, setDndMenuOpen] = useState(false);
  const [geselecteerdId, setGeselecteerdId] = useState<string>('');
  const [spatieOpenId, setSpatieOpenId] = useState<string>('');
  const [globaalUitgeklapt, setGlobaalUitgeklapt] = useState<boolean | null>(null);
  const [detailMandaatDuur, setDetailMandaatDuur] = useState<'eenmalig' | '15m'>('eenmalig');
  const [detailBijlageIdx, setDetailBijlageIdx] = useState(0);
  const [modaalBijlage, setModaalBijlage] = useState<{ gebeurtenis: MeldingEcosysteemGebeurtenis; index: number } | null>(null);
  const [ongedaan, setOngedaan] = useState<OngedaanMakenStaat | null>(null);
  const [ongedaanSec, setOngedaanSec] = useState(5);
  const bovenMatenRef = useRef<{ alleenKop: number; kopMetDnd: number; totaalBoven: number }>({
    alleenKop: 45,
    kopMetDnd: 45,
    totaalBoven: 82,
  });
  const [scrollStaat, setScrollStaat] = useState<{ kanScrollen: boolean; voortgang: number; duimHoogtePct: number; duimTopPct: number }>({
    kanScrollen: false,
    voortgang: 0,
    duimHoogtePct: 0.25,
    duimTopPct: 0,
  });
  const [schuifActief, setSchuifActief] = useState(false);
  const vensterRef = useRef<HTMLElement | null>(null);
  const kopRef = useRef<HTMLElement | null>(null);
  const dndStrookRef = useRef<HTMLDivElement | null>(null);
  const filtersRef = useRef<HTMLDivElement | null>(null);
  const lijstRef = useRef<HTMLDivElement | null>(null);
  const schuifSpoorRef = useRef<HTMLDivElement | null>(null);
  const schuifPointerIdRef = useRef<number | null>(null);
  const zoekInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setVisibleCount(VISIBLE_BATCH);
  }, [open, statusFilter, kanaalFilter, zoek, alleenDitSubdomein]);

  useEffect(() => {
    if (open) setWarmInDom(true);
    if (open && ontgrendelInlineOpen) {
      setKluisOntgrendelOpen(true);
    }
    if (open && focusSignaalId && lijstRef.current) {
      const el = lijstRef.current.querySelector<HTMLElement>(`[data-signaal-id="${focusSignaalId}"]`);
      el?.scrollIntoView?.({ block: 'nearest' });
    }
    if (!open) {
      setRuimteMenuOpen(false);
      setDndMenuOpen(false);
      setKluisOntgrendelOpen(false);
      if (wasOpenVoorKluisRef.current) {
        meldeKluisPaneelGesloten();
      }
      setGelezenInSessieIds((oud) => (oud.size ? new Set() : oud));
      setHandmatigOngelezenIds((oud) => (oud.size ? new Set() : oud));
    } else {
      setVensterScherpVoorop(true);
    }
    wasOpenVoorKluisRef.current = open;
  }, [open, ontgrendelInlineOpen, focusSignaalId]);

  const registreerUitgevoerdeActie = useCallback(
    (geb: MeldingEcosysteemGebeurtenis, actieId: string) => {
      setUitgevoerdeActieSleutels((oud) => {
        const volgende = new Set(oud);
        volgende.add(`${geb.id}::${actieId}`);
        if (geb.externeSleutel) volgende.add(`${geb.externeSleutel}::${actieId}`);
        if (typeof window !== 'undefined') {
          try {
            window.localStorage.setItem(
              `mr:puls:uitgevoerd:${scope}:${ruimte}`,
              JSON.stringify(Array.from(volgende).slice(-300)),
            );
          } catch {
            /* сховище недоступне */
          }
        }
        return volgende;
      });
    },
    [scope, ruimte],
  );

  const isMobielLangscroll = open && schermBreedte <= 768 && paneelSchaal !== 'compact';
  const isAanraakScherm = leesIsAanraakApparaat() || schermBreedte <= 768;
  const isMobielLangscrollRef = useRef(isMobielLangscroll);
  isMobielLangscrollRef.current = isMobielLangscroll;
  const scrollStaatRef = useRef(scrollStaat);
  scrollStaatRef.current = scrollStaat;

  const wekGebeurtenis = useCallback(
    (geb: MeldingEcosysteemGebeurtenis) => {
      void onStatusWijzigen(geb, 'nieuw');
    },
    [onStatusWijzigen],
  );

  const slim = usePulsSlimmeStaat({
    scope,
    lang,
    subdomeinNu,
    stroom,
    onWekGebeurtenis: wekGebeurtenis,
  });

  useEffect(() => {
    if (!ongedaan) return undefined;
    const werkBij = () => {
      const rest = Math.ceil((ongedaan.verlooptOp - Date.now()) / 1000);
      if (rest <= 0) {
        setOngedaan(null);
      } else {
        setOngedaanSec(rest);
      }
    };
    werkBij();
    const timer = window.setInterval(werkBij, 250);
    return () => window.clearInterval(timer);
  }, [ongedaan]);

  const registreerActieMetOngedaan = useCallback(
    async (
      items: MeldingEcosysteemGebeurtenis[],
      doelStatus: MeldingGebeurtenisStatus,
      tekst: string,
      uitstelMinuten?: number,
    ) => {
      if (!items.length) return;
      const vorigeItems = items.map((geb) => ({ geb, vorigeStatus: geb.status }));
      setOngedaan({
        id: `${Date.now()}`,
        tekst,
        vorigeItems,
        verlooptOp: Date.now() + 5000,
      });
      for (const geb of items) {
        if (doelStatus !== 'uitgesteld') slim.wisUitstelRegel(geb.id);
        if (doelStatus === 'archief' && items.length === 1) slim.meldSnelOpgeruimd(geb);
      }
      if (items.length > 1 && onBulkStatusWijzigen) {
        await onBulkStatusWijzigen(items, doelStatus, uitstelMinuten);
      } else {
        for (const geb of items) {
          await onStatusWijzigen(geb, doelStatus, uitstelMinuten);
        }
      }
    },
    [onStatusWijzigen, onBulkStatusWijzigen, slim],
  );

  const voerOngedaanUit = useCallback(async () => {
    if (!ongedaan) return;
    const teHerstellen = ongedaan.vorigeItems;
    setOngedaan(null);
    for (const { geb } of teHerstellen) {
      slim.wisUitstelRegel(geb.id);
    }
    const perStatus = new Map<MeldingGebeurtenisStatus, MeldingEcosysteemGebeurtenis[]>();
    for (const { geb, vorigeStatus } of teHerstellen) {
      const lijst = perStatus.get(vorigeStatus) ?? [];
      lijst.push(geb);
      perStatus.set(vorigeStatus, lijst);
    }
    if (teHerstellen.length > 1 && onBulkStatusWijzigen) {
      for (const [st, groep] of perStatus.entries()) {
        await onBulkStatusWijzigen(groep, st);
      }
    } else {
      for (const { geb, vorigeStatus } of teHerstellen) {
        await onStatusWijzigen(geb, vorigeStatus);
      }
    }
  }, [ongedaan, onStatusWijzigen, onBulkStatusWijzigen, slim]);

  // MELDINGEN-UX-001 + MELDGROEP-001: і компактний (1 колонка), і розширений (2 колонки) режими ЗАВЖДИ прив’язані до видимого дзвіночка.
  const pasDomGeoDirectToe = useCallback((volgende: BerekenPaneelPositieUitvoer) => {
    const el = vensterRef.current;
    if (!el) return;
    const b = Math.max(240, Math.round(volgende.breedte));
    const h = Math.max(180, Math.round(volgende.hoogte));
    el.style.setProperty('--mel-x', `${Math.round(volgende.x)}px`);
    el.style.setProperty('--mel-y', `${Math.round(volgende.y)}px`);
    el.style.setProperty('--mel-w', `${b}px`);
    el.style.setProperty('--mel-h', `${h}px`);
    el.style.setProperty('--mel-pijl-offset', `${Math.round(volgende.pijlOffsetPx)}px`);
    el.setAttribute('data-anker-kant', volgende.ankerKant);
  }, []);

  useIsomorfLayoutEffect(() => {
    if (!open) {
      berekendeSleutelRef.current = '';
      return;
    }
    const sleutel = `1:${paneelSchaal}:${compactMaat.breedte}:${compactMaat.hoogte}:${breedMaat.breedte}:${breedMaat.hoogte}:${belZone}:${ankerRev}`;
    if (berekendeSleutelRef.current === sleutel) {
      if (!isMobielLangscroll) {
        pasDomGeoDirectToe(laatstePosRef.current);
      }
      return;
    }
    berekendeSleutelRef.current = sleutel;
    const maatNu = paneelSchaal === 'compact' ? compactMaat : breedMaat;
    const volgende = berekenAnkerNu(paneelSchaal, maatNu, ankerRev > 0);
    laatstePosRef.current = volgende;
    if (!isMobielLangscroll) {
      pasDomGeoDirectToe(volgende);
    }
    setAnkerPos((oud) =>
      oud.x === volgende.x &&
      oud.y === volgende.y &&
      oud.breedte === volgende.breedte &&
      oud.hoogte === volgende.hoogte &&
      oud.ankerKant === volgende.ankerKant &&
      oud.pijlOffsetPx === volgende.pijlOffsetPx
        ? oud
        : volgende,
    );
  }, [open, paneelSchaal, compactMaat, breedMaat, belZone, berekenAnkerNu, ankerRev, isMobielLangscroll, pasDomGeoDirectToe]);

  useIsomorfLayoutEffect(() => {
    if (typeof window === 'undefined') return undefined;
    let rafResizeId = 0;
    const bijResize = () => {
      // 1) Усі читання DOM в одному пакеті до записів стилів/стану.
      dokCacheRef.current = leesDokMatenUitDom();
      const breedteNu = window.innerWidth || 1280;
      const schaalNu = paneelSchaalRef.current;
      const nextMobielLangscroll = open && breedteNu <= 768 && schaalNu !== 'compact';
      const maatNu = schaalNu === 'compact' ? compactMaatRef.current : breedMaatRef.current;
      const volgende = sleepStaat.current ? null : berekenAnkerNu(schaalNu, maatNu, false);
      if (volgende) {
        berekendeSleutelRef.current = open
          ? `1:${schaalNu}:${compactMaatRef.current.breedte}:${compactMaatRef.current.hoogte}:${breedMaatRef.current.breedte}:${breedMaatRef.current.hoogte}:${belZone}:${ankerRev}`
          : '';
        laatstePosRef.current = volgende;
        // 2) Пряме оновлення стилю лише після завершення усіх читань.
        if (!nextMobielLangscroll) {
          pasDomGeoDirectToe(volgende);
        }
        setAnkerPos((oud) =>
          oud.x === volgende.x &&
          oud.y === volgende.y &&
          oud.breedte === volgende.breedte &&
          oud.hoogte === volgende.hoogte &&
          oud.ankerKant === volgende.ankerKant &&
          oud.pijlOffsetPx === volgende.pijlOffsetPx
            ? oud
            : volgende,
        );
      }
      setSchermBreedte((oud) => (oud === breedteNu ? oud : breedteNu));
    };
    bijResize();
    window.addEventListener('resize', bijResize);
    window.visualViewport?.addEventListener('resize', bijResize);

    let obs: ResizeObserver | null = null;
    if (open && !isMobielLangscroll && typeof ResizeObserver !== 'undefined') {
      obs = new ResizeObserver(() => {
        if (sleepStaat.current || isMobielLangscrollRef.current) return;
        if (rafResizeId) cancelAnimationFrame(rafResizeId);
        rafResizeId = requestAnimationFrame(() => {
          rafResizeId = 0;
          if (!sleepStaat.current && !isMobielLangscrollRef.current) {
            setAnkerRev((v) => v + 1);
          }
        });
      });
      const belEl = document.querySelector<HTMLElement>('[data-bel-anker="maquette"], .canonical-notification-bell');
      const chromeEl = document.querySelector<HTMLElement>('.canonical-chrome');
      if (belEl) obs.observe(belEl);
      if (chromeEl) obs.observe(chromeEl);
    }
    return () => {
      if (rafResizeId) cancelAnimationFrame(rafResizeId);
      window.removeEventListener('resize', bijResize);
      window.visualViewport?.removeEventListener('resize', bijResize);
      obs?.disconnect();
    };
  }, [open, belZone, isMobielLangscroll, berekenAnkerNu, pasDomGeoDirectToe]);

  const paneelModaal = isMobielLangscroll || (typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 640px)').matches);
  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    if (open) {
      const r = requestAnimationFrame(() => {
        const paneel = vensterRef.current;
        if (paneel && !paneel.contains(document.activeElement)) paneel.focus({ preventScroll: true });
      });
      return () => cancelAnimationFrame(r);
    }
    const r = requestAnimationFrame(() => {
      if (focusVerloren()) {
        document.querySelector<HTMLElement>('[data-bel-anker="maquette"], .canonical-notification-bell')?.focus({ preventScroll: true });
      }
    });
    return () => cancelAnimationFrame(r);
  }, [open]);

  // HERSTEL-001: на вузькому екрані (<= 768px) у розгорнутому режимі вмикаємо справжнє прокручування документа,
  // щоб системна кнопка смартфона Android «Довгий знімок екрана» (Scroll Capture) охоплювала всю стрічку карток.
  useIsomorfLayoutEffect(() => {
    if (typeof document === 'undefined') return undefined;
    const wortelEl = document.documentElement;
    if (!isMobielLangscroll) {
      if (wortelEl.getAttribute('data-mel-mobiel-langscroll') === '1') {
        wortelEl.removeAttribute('data-mel-mobiel-langscroll');
      }
      return undefined;
    }
    wortelEl.setAttribute('data-mel-mobiel-langscroll', '1');
    try {
      window.scrollTo?.(0, 0);
    } catch {
      /* без прокручування у тестовому оточенні */
    }
    return () => {
      wortelEl.removeAttribute('data-mel-mobiel-langscroll');
    };
  }, [isMobielLangscroll]);

  const werkScrollStaatBij = useCallback(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    let scrollHoogte = 0;
    let zichtHoogte = 0;
    let scrollTop = 0;
    if (isMobielLangscrollRef.current) {
      const sc = document.scrollingElement || document.documentElement;
      scrollHoogte = sc?.scrollHeight || 0;
      zichtHoogte = window.innerHeight || sc?.clientHeight || 0;
      scrollTop = window.scrollY || sc?.scrollTop || 0;
    } else if (lijstRef.current) {
      scrollHoogte = lijstRef.current.scrollHeight || 0;
      zichtHoogte = lijstRef.current.clientHeight || 0;
      scrollTop = lijstRef.current.scrollTop || 0;
    }
    const kanScrollen = scrollHoogte > zichtHoogte + 8 && zichtHoogte > 0;
    if (!kanScrollen) {
      setScrollStaat((oud) => (oud.kanScrollen ? { kanScrollen: false, voortgang: 0, duimHoogtePct: 0.25, duimTopPct: 0 } : oud));
      return;
    }
    const maxScroll = Math.max(1, scrollHoogte - zichtHoogte);
    const voortgang = Math.min(1, Math.max(0, scrollTop / maxScroll));
    const duimHoogtePct = Math.min(0.9, Math.max(0.1, zichtHoogte / Math.max(1, scrollHoogte)));
    const duimTopPct = voortgang * (1 - duimHoogtePct);
    setScrollStaat((oud) => {
      if (
        oud.kanScrollen === kanScrollen &&
        Math.abs(oud.voortgang - voortgang) < 0.002 &&
        Math.abs(oud.duimHoogtePct - duimHoogtePct) < 0.002
      ) {
        return oud;
      }
      return { kanScrollen, voortgang, duimHoogtePct, duimTopPct };
    });
  }, []);

  useEffect(() => {
    if (!open || typeof window === 'undefined') return undefined;
    let rafMeetId = 0;
    const meetAlles = () => {
      rafMeetId = 0;
      if (typeof window === 'undefined' || typeof document === 'undefined') return;
      // 1) Пакетне читання усіх розмірів ДО будь-яких змін стилів або стану.
      const kEl = kopRef.current;
      const dEl = dndStrookRef.current;
      const fEl = filtersRef.current;
      const lEl = lijstRef.current;
      const alleenKop = Math.max(38, kEl?.offsetHeight || 45);
      const dndH = dEl?.offsetHeight || 0;
      const filtH = fEl?.offsetHeight || 0;
      let scrollHoogte = 0;
      let zichtHoogte = 0;
      let scrollTop = 0;
      if (isMobielLangscrollRef.current) {
        const sc = document.scrollingElement || document.documentElement;
        scrollHoogte = sc?.scrollHeight || 0;
        zichtHoogte = window.innerHeight || sc?.clientHeight || 0;
        scrollTop = window.scrollY || sc?.scrollTop || 0;
      } else if (lEl) {
        scrollHoogte = lEl.scrollHeight || 0;
        zichtHoogte = lEl.clientHeight || 0;
        scrollTop = lEl.scrollTop || 0;
      }

      // 2) Пакетний запис CSS-змінних без примусового перемальовування карток.
      const kopMetDnd = alleenKop + dndH;
      const totaalBoven = kopMetDnd + filtH;
      const oud = bovenMatenRef.current;
      const vEl = vensterRef.current;
      if (vEl && (oud.alleenKop !== alleenKop || oud.kopMetDnd !== kopMetDnd || oud.totaalBoven !== totaalBoven)) {
        bovenMatenRef.current = { alleenKop, kopMetDnd, totaalBoven };
        vEl.style.setProperty('--mel-alleen-kop-h', `${alleenKop}px`);
        vEl.style.setProperty('--mel-kop-h', `${kopMetDnd}px`);
        vEl.style.setProperty('--mel-boven-h', `${totaalBoven}px`);
      }

      const kanScrollen = scrollHoogte > zichtHoogte + 8 && zichtHoogte > 0;
      if (!kanScrollen) {
        setScrollStaat((vorige) => (vorige.kanScrollen ? { kanScrollen: false, voortgang: 0, duimHoogtePct: 0.25, duimTopPct: 0 } : vorige));
      } else {
        const maxScroll = Math.max(1, scrollHoogte - zichtHoogte);
        const voortgang = Math.min(1, Math.max(0, scrollTop / maxScroll));
        const duimHoogtePct = Math.min(0.9, Math.max(0.1, zichtHoogte / Math.max(1, scrollHoogte)));
        const duimTopPct = voortgang * (1 - duimHoogtePct);
        setScrollStaat((vorige) => {
          if (
            vorige.kanScrollen === kanScrollen &&
            Math.abs(vorige.voortgang - voortgang) < 0.002 &&
            Math.abs(vorige.duimHoogtePct - duimHoogtePct) < 0.002
          ) {
            return vorige;
          }
          return { kanScrollen, voortgang, duimHoogtePct, duimTopPct };
        });
      }
    };
    const planMeet = () => {
      if (rafMeetId) cancelAnimationFrame(rafMeetId);
      rafMeetId = requestAnimationFrame(meetAlles);
    };
    planMeet();
    window.addEventListener('scroll', werkScrollStaatBij, { passive: true });
    window.addEventListener('resize', planMeet, { passive: true });
    let obs: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      obs = new ResizeObserver(planMeet);
      if (lijstRef.current) obs.observe(lijstRef.current);
      if (kopRef.current) obs.observe(kopRef.current);
      if (filtersRef.current) obs.observe(filtersRef.current);
    }
    return () => {
      if (rafMeetId) cancelAnimationFrame(rafMeetId);
      window.removeEventListener('scroll', werkScrollStaatBij);
      window.removeEventListener('resize', planMeet);
      obs?.disconnect();
    };
  }, [open, isMobielLangscroll, toonVoorkeuren, toonGroepering, filterOpen, typeFilterOpen, zoek, statusFilter, kanaalFilter, stroom.length, paneelSchaal, werkScrollStaatBij]);

  const springSchuifNaarClientY = useCallback(
    (clientY: number) => {
      const spoor = schuifSpoorRef.current;
      if (!spoor) return;
      const rect = spoor.getBoundingClientRect();
      if (rect.height <= 4) return;
      const duimPx = Math.max(32, rect.height * scrollStaatRef.current.duimHoogtePct);
      const vrijPx = Math.max(1, rect.height - duimPx);
      const doelVoortgang = Math.min(1, Math.max(0, (clientY - rect.top - duimPx / 2) / vrijPx));
      if (isMobielLangscrollRef.current) {
        const sc = document.scrollingElement || document.documentElement;
        const max = Math.max(0, (sc?.scrollHeight || 0) - (window.innerHeight || sc?.clientHeight || 0));
        try {
          window.scrollTo(0, Math.round(doelVoortgang * max));
        } catch {
          if (sc) sc.scrollTop = Math.round(doelVoortgang * max);
        }
      } else if (lijstRef.current) {
        const el = lijstRef.current;
        const max = Math.max(0, el.scrollHeight - el.clientHeight);
        el.scrollTop = Math.round(doelVoortgang * max);
      }
      werkScrollStaatBij();
    },
    [werkScrollStaatBij],
  );

  const startSchuifSleep = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button > 0) return;
    e.preventDefault();
    e.stopPropagation();
    schuifPointerIdRef.current = e.pointerId;
    setSchuifActief(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* без перехоплення вказівника */
    }
    springSchuifNaarClientY(e.clientY);
  };

  const beweegSchuifSleep = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (schuifPointerIdRef.current !== e.pointerId) return;
    e.preventDefault();
    springSchuifNaarClientY(e.clientY);
  };

  const eindigSchuifSleep = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (schuifPointerIdRef.current !== e.pointerId) return;
    schuifPointerIdRef.current = null;
    setSchuifActief(false);
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      /* без перехоплення вказівника */
    }
  };

  useEffect(() => {
    if (!open || modaalBijlage) return;
    const r = requestAnimationFrame(() => {
      const el = vensterRef.current;
      if (el && !el.contains(document.activeElement)) {
        el.focus({ preventScroll: true });
      }
    });
    return () => cancelAnimationFrame(r);
  }, [open, modaalBijlage]);

  useEffect(() => {
    if (!open && !modaalBijlage) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && ongedaan) {
        e.preventDefault();
        void voerOngedaanUit();
        return;
      }
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (modaalBijlage) {
        e.preventDefault();
        e.stopPropagation();
        setModaalBijlage(null);
        return;
      }
      if (dndMenuOpen) {
        e.preventDefault();
        setDndMenuOpen(false);
        return;
      }
      if (open) {
        const doel = e.target as Element | null;
        if (
          doel &&
          typeof doel.closest === 'function' &&
          !doel.closest('.mel-ecosysteem-portaal') &&
          !doel.closest('.canonical-notification-bell') &&
          !doel.closest('[data-bel-anker="maquette"]') &&
          (doel.closest('[role="dialog"],[aria-modal="true"],.menu-bellen,.plaats-acties,.menu-acties,.zk-uitklap,[role="menu"],[role="listbox"]') ||
            (doel.closest('[data-heeft-bellen]') && document.querySelector('.menu-bellen')))
        ) {
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        onSluiten();
        requestAnimationFrame(() => {
          const bel = document.querySelector<HTMLElement>('[data-bel-anker="maquette"], .canonical-notification-bell');
          bel?.focus();
        });
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, modaalBijlage, dndMenuOpen, ongedaan, voerOngedaanUit, onSluiten]);

  // Автозакриття при натисканні зовні (у повноекранному мобільному режимі закривається явно кнопкою ✕ або дотиком по завісі)
  useEffect(() => {
    if (!open || isMobielLangscroll) return;
    const onDown = (e: PointerEvent) => {
      if (sleepStaat.current || schuifPointerIdRef.current !== null) return;
      const el = e.target as Element | null;
      if (!el || el === document.documentElement || el === document.body) return;
      if (
        el.closest('.mel-ecosysteem-portaal') ||
        el.closest('.mel-bijlage-portaal') ||
        el.closest('.canonical-notification-bell') ||
        el.closest('[data-bel-anker="maquette"]')
      ) {
        return;
      }
      onSluiten();
    };
    document.addEventListener('pointerdown', onDown, true);
    return () => document.removeEventListener('pointerdown', onDown, true);
  }, [open, isMobielLangscroll, onSluiten]);

  const sleepStaat = useRef<{
    richting: RandRichting;
    pointerId: number;
    startX: number;
    startY: number;
    startGeo: VensterGeometrie;
    schaalBijStart: 'compact' | 'breed' | 'volledig';
    scherm: ReturnType<typeof leesScherm>;
  } | null>(null);

  const pasSleepBewegingToe = useCallback(
    (clientX: number, clientY: number, commitState = false) => {
      const s = sleepStaat.current;
      if (!s) return null;
      const dx = clientX - s.startX;
      const dy = clientY - s.startY;
      const berekendMaat = pasVensterMaatAan(s.startGeo, s.richting, dx, dy, s.scherm);
      const volgende = berekenAnkerNu(s.schaalBijStart, {
        breedte: berekendMaat.breedte,
        hoogte: berekendMaat.hoogte,
      });
      const vorige = laatstePosRef.current;
      laatstePosRef.current = volgende;
      pasDomGeoDirectToe(volgende);
      const wisselBreed = (vorige.breedte >= 680) !== (volgende.breedte >= 680);
      if (commitState || wisselBreed) {
        setAnkerPos(volgende);
      }
      return volgende;
    },
    [berekenAnkerNu, pasDomGeoDirectToe],
  );

  const rondSleepAf = useCallback(
    (clientX: number, clientY: number) => {
      const s = sleepStaat.current;
      if (!s) return;
      const eindPos = pasSleepBewegingToe(clientX, clientY, true) ?? laatstePosRef.current;
      sleepStaat.current = null;
      setVensterSleept(false);
      setAnkerPos(eindPos);
      if (s.schaalBijStart === 'compact') {
        setCompactMaat({ breedte: eindPos.breedte, hoogte: eindPos.hoogte });
        bewaarCompactMaat(eindPos.breedte, eindPos.hoogte);
      } else if (s.schaalBijStart === 'breed') {
        setBreedMaat({ breedte: eindPos.breedte, hoogte: eindPos.hoogte });
        onSlaGeometrieOp(
          {
            ...profiel.geometrie,
            x: eindPos.x,
            y: eindPos.y,
            breedte: eindPos.breedte,
            hoogte: eindPos.hoogte,
            modus: 'breed',
            minimalePil: false,
          },
          true,
        );
      }
    },
    [pasSleepBewegingToe, onSlaGeometrieOp, profiel.geometrie],
  );

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const opMove = (e: PointerEvent) => {
      const s = sleepStaat.current;
      if (!s || s.pointerId !== e.pointerId) return;
      pasSleepBewegingToe(e.clientX, e.clientY, false);
    };
    const opUp = (e: PointerEvent) => {
      const s = sleepStaat.current;
      if (!s || s.pointerId !== e.pointerId) return;
      rondSleepAf(e.clientX, e.clientY);
    };
    window.addEventListener('pointermove', opMove);
    window.addEventListener('pointerup', opUp);
    window.addEventListener('pointercancel', opUp);
    return () => {
      window.removeEventListener('pointermove', opMove);
      window.removeEventListener('pointerup', opUp);
      window.removeEventListener('pointercancel', opUp);
    };
  }, [pasSleepBewegingToe, rondSleepAf]);

  // Гнучке розтягування працює за всі 8 країв і кутів як у 1-колонковому, так і в 2-колонковому режимі з миттєвим перерахунком прив’язки до дзвіночка.
  const startMaat = (richting: RandRichting, e: ReactPointerEvent<HTMLElement>) => {
    setVensterScherpVoorop(true);
    if (isMobielLangscroll || e.button > 0 || paneelSchaal === 'volledig') return;
    e.preventDefault();
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* без перехоплення вказівника */
    }
    setVensterSleept(true);
    const posNu = laatstePosRef.current;
    sleepStaat.current = {
      richting,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startGeo: {
        ...profiel.geometrie,
        x: posNu.x,
        y: posNu.y,
        breedte: posNu.breedte,
        hoogte: posNu.hoogte,
        modus: paneelSchaal === 'compact' ? 'normaal' : 'breed',
      },
      schaalBijStart: paneelSchaal,
      scherm: leesScherm(false, dokCacheRef.current),
    };
  };

  const beweegVenster = (e: ReactPointerEvent<HTMLElement>) => {
    const s = sleepStaat.current;
    if (!s || s.pointerId !== e.pointerId) return;
    pasSleepBewegingToe(e.clientX, e.clientY, false);
  };

  const eindigVensterSleep = (e: ReactPointerEvent<HTMLElement>) => {
    const s = sleepStaat.current;
    if (!s || s.pointerId !== e.pointerId) return;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* без перехоплення вказівника */
    }
    rondSleepAf(e.clientX, e.clientY);
  };

  // Перетягування середньої стінки розділення двох колонок (список ліворуч ↔ подробиці праворуч)
  const werkKolomBreukBij = useCallback((clientX: number, commitState = false) => {
    const kader = lichaamRef.current ?? vensterRef.current;
    if (!kader) return STANDAARD_KOLOM_BREUK;
    const rect = kader.getBoundingClientRect();
    if (rect.width <= 120) return laatsteKolomBreukRef.current;
    const nieuweBreuk = klemKolomBreuk((clientX - rect.left) / rect.width);
    laatsteKolomBreukRef.current = nieuweBreuk;
    if (vensterRef.current) {
      vensterRef.current.style.setProperty('--mel-kolom-links', `${Math.round(nieuweBreuk * 1000) / 10}%`);
    }
    if (commitState) {
      setKolomBreuk(nieuweBreuk);
      bewaarKolomBreuk(nieuweBreuk);
    }
    return nieuweBreuk;
  }, []);

  const startKolomSchotSleep = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button > 0) return;
    e.preventDefault();
    e.stopPropagation();
    schotSleepRef.current = { pointerId: e.pointerId };
    setSchotActief(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* без перехоплення вказівника */
    }
    werkKolomBreukBij(e.clientX, false);
  };

  const beweegKolomSchotSleep = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (schotSleepRef.current?.pointerId !== e.pointerId) return;
    e.preventDefault();
    werkKolomBreukBij(e.clientX, false);
  };

  const eindigKolomSchotSleep = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (schotSleepRef.current?.pointerId !== e.pointerId) return;
    schotSleepRef.current = null;
    setSchotActief(false);
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* без перехоплення вказівника */
    }
    werkKolomBreukBij(e.clientX, true);
  };

  const herstelStandaardKolomBreuk = () => {
    laatsteKolomBreukRef.current = STANDAARD_KOLOM_BREUK;
    setKolomBreuk(STANDAARD_KOLOM_BREUK);
    bewaarKolomBreuk(STANDAARD_KOLOM_BREUK);
    if (vensterRef.current) {
      vensterRef.current.style.setProperty('--mel-kolom-links', `${Math.round(STANDAARD_KOLOM_BREUK * 1000) / 10}%`);
    }
  };

  const wisselSchaal = (doel: 'compact' | 'breed' | 'volledig') => {
    let targetSchaal: 'compact' | 'breed' | 'volledig' = doel;
    let hersteldUitVolledig = false;
    if (doel === 'volledig') {
      if (paneelSchaal !== 'volledig') {
        vorigeVoorVolledigRef.current = paneelSchaal;
      }
    } else if (paneelSchaal === 'volledig' && vorigeVoorVolledigRef.current && doel !== 'compact') {
      targetSchaal = vorigeVoorVolledigRef.current;
      vorigeVoorVolledigRef.current = null;
      hersteldUitVolledig = true;
    } else {
      vorigeVoorVolledigRef.current = null;
    }

    // Читаємо координати дзвіночка ДО мутації DOM у React, щоб перемикання масштабів не спричиняло forced reflow.
    const maatNu = targetSchaal === 'compact' ? compactMaat : breedMaat;
    const volgende = berekenAnkerNu(targetSchaal, maatNu, false);
    berekendeSleutelRef.current = `1:${targetSchaal}:${compactMaat.breedte}:${compactMaat.hoogte}:${breedMaat.breedte}:${breedMaat.hoogte}:${belZone}:${ankerRev}`;
    laatstePosRef.current = volgende;
    setAnkerPos(volgende);
    setPaneelSchaal(targetSchaal);

    if (doel !== 'volledig' && !hersteldUitVolledig) {
      if (targetSchaal === 'breed') {
        onVensterModus?.();
      } else if (targetSchaal === 'compact') {
        onCompactModus?.();
      }
    }
  };

  const alleGebeurtenissenMap = useMemo(
    () => new Map(stroom.map((g) => [g.id, g] as const)),
    [stroom],
  );

  const verrijkingPerId = useMemo(() => {
    const m = new Map<string, ReturnType<typeof verrijkGebeurtenisVoorPuls>>();
    for (const g of stroom) {
      m.set(g.id, verrijkGebeurtenisVoorPuls(g, lang));
    }
    return m;
  }, [stroom, lang]);

  const gefilterd = useMemo(() => {
    const lijst = stroom.filter((g) => {
      if (statusFilter === 'actief') {
        if (g.status === 'archief' || g.status === 'opgelost' || g.status === 'uitgesteld') return false;
        const v = verrijkingPerId.get(g.id) ?? verrijkGebeurtenisVoorPuls(g, lang);
        const vereistBevestiging = v.niveau === 'gevaar' || v.niveau === 'besluit';
        const gelezenInDezeSessie = gelezenInSessieIds.has(g.id);
        if (g.status !== 'nieuw' && !vereistBevestiging && !gelezenInDezeSessie) return false;
      } else if (statusFilter === 'nieuw') {
        if (g.status !== 'nieuw' && !gelezenInSessieIds.has(g.id) && !handmatigOngelezenIds.has(g.id)) return false;
      } else if (statusFilter !== 'alle' && g.status !== statusFilter) {
        return false;
      }
      if (kanaalFilter !== 'alle' && !pasPulsTypeFilterToe(g, kanaalFilter)) return false;
      if (alleenDitSubdomein && g.subdomein !== subdomeinNu) return false;
      return true;
    });

    if (sorteerVolgorde === 'tijd') {
      return [...lijst].sort((a, b) => b.bijgewerktOp - a.bijgewerktOp);
    }
    if (sorteerVolgorde === 'kanaal') {
      return [...lijst].sort((a, b) => {
        const kCmp = a.kanaal.localeCompare(b.kanaal);
        if (kCmp !== 0) return kCmp;
        return b.bijgewerktOp - a.bijgewerktOp;
      });
    }
    // sorteerVolgorde === 'focus': спочатку непрочитані та важливі, всередині — за часом
    const prioRang: Record<string, number> = { kritiek: 0, hoog: 1, normaal: 2, laag: 3 };
    return [...lijst].sort((a, b) => {
      const aOngelezen = a.status === 'nieuw' ? 0 : 1;
      const bOngelezen = b.status === 'nieuw' ? 0 : 1;
      if (aOngelezen !== bOngelezen) return aOngelezen - bOngelezen;
      const pDiff = (prioRang[a.prioriteit] ?? 2) - (prioRang[b.prioriteit] ?? 2);
      if (pDiff !== 0) return pDiff;
      return b.bijgewerktOp - a.bijgewerktOp;
    });
  }, [stroom, verrijkingPerId, lang, statusFilter, kanaalFilter, alleenDitSubdomein, subdomeinNu, gelezenInSessieIds, handmatigOngelezenIds, sorteerVolgorde]);

  const effectieveGroepering = useMemo(
    () => profiel.groepering ?? standaardGroeperingVoorkeuren(),
    [profiel.groepering],
  );

  const gegroepeerdeStroom = useMemo(
    () =>
      groepeerMeldingen(gefilterd, effectieveGroepering, {
        lang,
        tab: statusFilter === 'nieuw' ? undefined : statusFilter,
        zoek,
        gebruikKeten: !zoek.trim() && (statusFilter === 'actief' || statusFilter === 'nieuw'),
      }),
    [gefilterd, effectieveGroepering, lang, statusFilter, zoek],
  );

  const gesorteerdeGroepen = useMemo(() => {
    if (sorteerVolgorde === 'tijd') return gegroepeerdeStroom.groepen;
    const lijst = [...gegroepeerdeStroom.groepen];
    if (sorteerVolgorde === 'kanaal') {
      return lijst.sort((a, b) => {
        const cmp = String(a.typeSleutel).localeCompare(String(b.typeSleutel));
        return cmp !== 0 ? cmp : b.laatstBijgewerktOp - a.laatstBijgewerktOp;
      });
    }
    const prioRang: Record<string, number> = { kritiek: 0, hoog: 1, normaal: 2, laag: 3 };
    return lijst.sort((a, b) => {
      const aOng = a.heeftOngelezen ? 0 : 1;
      const bOng = b.heeftOngelezen ? 0 : 1;
      if (aOng !== bOng) return aOng - bOng;
      const pDiff = (prioRang[a.hoogstePrioriteit] ?? 2) - (prioRang[b.hoogstePrioriteit] ?? 2);
      return pDiff !== 0 ? pDiff : b.laatstBijgewerktOp - a.laatstBijgewerktOp;
    });
  }, [gegroepeerdeStroom.groepen, sorteerVolgorde]);

  const gefilterdeGroepLeden = useMemo(() => {
    const gezien = new Set<string>();
    const uit: MeldingEcosysteemGebeurtenis[] = [];
    for (const gr of gesorteerdeGroepen) {
      for (const lid of gr.leden) {
        if (!gezien.has(lid.id)) {
          gezien.add(lid.id);
          uit.push(lid);
        }
      }
    }
    return uit;
  }, [gesorteerdeGroepen]);

  const ongelezenSamenvatting = useMemo(
    () => berekenBelTeller(stroom, effectieveGroepering, { lang }),
    [stroom, effectieveGroepering, lang],
  );

  const rustigOverzicht = useMemo(() => bouwRustigOverzicht(stroom, lang), [stroom, lang]);

  const geselecteerd = useMemo(() => {
    if (!gefilterdeGroepLeden.length) return null;
    if (geselecteerdId) {
      const gevonden = gefilterdeGroepLeden.find((g) => g.id === geselecteerdId);
      if (gevonden) return gevonden;
    }
    return stroom.find((g) => gefilterdeGroepLeden.includes(g)) ?? gefilterdeGroepLeden[0];
  }, [gefilterdeGroepLeden, geselecteerdId, stroom]);

  const geselecteerdVerrijkt = useMemo(
    () => (geselecteerd ? verrijkGebeurtenisVoorPuls(geselecteerd, lang) : null),
    [geselecteerd, lang],
  );

  const geselecteerdKeten = useMemo(() => {
    if (!geselecteerd) return null;
    for (const groep of gesorteerdeGroepen) {
      if (groep.soort === 'oorzaak-keten' && groep.keten && groep.keten.alleIds.includes(geselecteerd.id)) {
        return groep.keten;
      }
    }
    return null;
  }, [geselecteerd, gesorteerdeGroepen]);

  useEffect(() => {
    setDetailBijlageIdx(0);
  }, [geselecteerd?.id]);

  const tellers = useMemo(() => {
    let nieuw = 0;
    let kritiek = 0;
    let uitgesteld = 0;
    let actiefTotaal = 0;
    const perKanaal: Partial<Record<MeldingKanaal, number>> = {};
    const perType: Partial<Record<PulsTypeFilterSleutel, number>> = {};
    const gelezenVoorOpruimen: MeldingEcosysteemGebeurtenis[] = [];
    for (const g of stroom) {
      if (g.status === 'nieuw') nieuw += 1;
      if (g.status === 'nieuw' && g.prioriteit === 'kritiek') kritiek += 1;
      if (g.status === 'uitgesteld') uitgesteld += 1;
      if (g.status !== 'archief' && g.status !== 'opgelost') {
        actiefTotaal += 1;
        perKanaal[g.kanaal] = (perKanaal[g.kanaal] || 0) + 1;
        perType[g.kanaal] = (perType[g.kanaal] || 0) + 1;
        if (pasPulsTypeFilterToe(g, 'telegram')) {
          perType.telegram = (perType.telegram || 0) + 1;
        }
        if (pasPulsTypeFilterToe(g, 'uitrol')) {
          perType.uitrol = (perType.uitrol || 0) + 1;
        }
      }
      if (g.status === 'gelezen') {
        gelezenVoorOpruimen.push(g);
      }
    }
    perType.alle = actiefTotaal;
    return { nieuw, kritiek, uitgesteld, totaal: stroom.length, actiefTotaal, perKanaal, perType, gelezenVoorOpruimen };
  }, [stroom]);

  const isCompactSchaal = paneelSchaal === 'compact';
  const isBreed = !isMobielLangscroll && (paneelSchaal === 'breed' || paneelSchaal === 'volledig') && !toonVoorkeuren && !toonGroepering;
  const instellingenHref = canonicalNavigationUrl('identity', 'melding', lang);
  const registerHref = `${instellingenHref}#melding-register`;
  const dndActief = Boolean(nietStorenTot && nietStorenTot > Date.now());
  const zijbalk = useZijbalkVoorkeuren();
  const effectieveTypeVoorkeuren = typeVoorkeuren ?? zijbalk.meldingen.soorten;
  const geluidContext = useMemo<MeldingGeluidContext>(
    () => ({
      profiel,
      geluidGlobaal: sound && profiel.geluidGlobaal,
      nietStorenActief: dndActief,
      nietStorenTot,
      typeVoorkeuren: effectieveTypeVoorkeuren,
    }),
    [profiel, sound, dndActief, nietStorenTot, effectieveTypeVoorkeuren],
  );
  const heeftActiefFilter = Boolean(zoek.trim() || kanaalFilter !== 'alle' || alleenDitSubdomein);

  const opPaneelToets = (e: ReactKeyboardEvent<HTMLElement>) => {
    if (e.key === 'Tab' && paneelModaal) {
      houdTab(e, focusbaar(e.currentTarget), { houder: e.currentTarget });
      return;
    }
    const doel = e.target as HTMLElement | null;
    if (doel && /^(INPUT|TEXTAREA|SELECT)$/.test(doel.tagName)) return;
    if (e.key === '/' && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      setFilterOpen(true);
      requestAnimationFrame(() => zoekInputRef.current?.focus());
      return;
    }
    if (!gefilterdeGroepLeden.length) return;
    const idx = Math.max(0, gefilterdeGroepLeden.findIndex((g) => g.id === geselecteerd?.id));

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const volgende = gefilterdeGroepLeden[Math.min(gefilterdeGroepLeden.length - 1, idx + 1)];
      if (volgende) setGeselecteerdId(volgende.id);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const vorige = gefilterdeGroepLeden[Math.max(0, idx - 1)];
      if (vorige) setGeselecteerdId(vorige.id);
    } else if (e.key === ' ' && geselecteerd && !(doel && /^(BUTTON|A)$/.test(doel.tagName))) {
      e.preventDefault();
      setSpatieOpenId((cur) => (cur === geselecteerd.id ? '' : geselecteerd.id));
    } else if (e.key.toLowerCase() === 'e' && !e.ctrlKey && !e.metaKey && geselecteerd && geselecteerd.status !== 'archief') {
      if (geselecteerd.prioriteit === 'kritiek' && geselecteerd.kanaal === 'beveiliging' && geselecteerd.status === 'nieuw') return;
      e.preventDefault();
      void registreerActieMetOngedaan(
        [geselecteerd],
        'archief',
        t(`Перенесено в архів: «${geselecteerd.titel.slice(0, 38)}»`, `Gearchiveerd: «${geselecteerd.titel.slice(0, 38)}»`),
      );
    } else if (e.key.toLowerCase() === 's' && !e.ctrlKey && !e.metaKey && geselecteerd && geselecteerd.status !== 'uitgesteld') {
      e.preventDefault();
      const min = slim.planVoorwaardelijkUitstel(geselecteerd.id, 'op_computer', geselecteerd.subdomein);
      void registreerActieMetOngedaan(
        [geselecteerd],
        'uitgesteld',
        t(`Відкладено (коли відкриєте на ПК): «${geselecteerd.titel.slice(0, 32)}»`, `Uitgesteld (op computer): «${geselecteerd.titel.slice(0, 32)}»`),
        min,
      );
    }
  };

  const behandelKaartStatus = useCallback(
    async (geb: MeldingEcosysteemGebeurtenis, st: MeldingGebeurtenisStatus, min?: number) => {
      if (st === 'archief' || st === 'opgelost' || st === 'uitgesteld') {
        const actieWoord =
          st === 'archief'
            ? t('В архіві', 'In archief')
            : st === 'opgelost'
              ? t('Вирішено', 'Opgelost')
              : t('Відкладено', 'Uitgesteld');
        await registreerActieMetOngedaan([geb], st, `${actieWoord}: «${geb.titel.slice(0, 40)}»`, min);
      } else {
        slim.wisUitstelRegel(geb.id);
        await onStatusWijzigen(geb, st, min);
      }
    },
    [registreerActieMetOngedaan, onStatusWijzigen, slim, lang],
  );

  const behandelVoorwaardelijkUitstel = useCallback(
    (geb: MeldingEcosysteemGebeurtenis, soort: VoorwaardelijkUitstelSoort) => {
      const min = slim.planVoorwaardelijkUitstel(geb.id, soort, geb.subdomein);
      const label = uitstelKeuzeLabel(soort, lang, geb.subdomein);
      void registreerActieMetOngedaan([geb], 'uitgesteld', `${label}: «${geb.titel.slice(0, 34)}»`, min);
    },
    [slim, lang, registreerActieMetOngedaan],
  );

  const behandelKetenActie = useCallback(
    (keten: PulsOorzaakKeten, status: MeldingGebeurtenisStatus, uitstelSoort?: VoorwaardelijkUitstelSoort) => {
      const leden = keten.alleIds.map((id) => alleGebeurtenissenMap.get(id)).filter(Boolean) as MeldingEcosysteemGebeurtenis[];
      if (!leden.length) return;
      let min: number | undefined;
      if (status === 'uitgesteld' && uitstelSoort) {
        for (const lid of leden) {
          min = slim.planVoorwaardelijkUitstel(lid.id, uitstelSoort, lid.subdomein);
        }
      }
      const samenvatting =
        status === 'opgelost'
          ? t(`Ланцюжок (${leden.length}) позначено вирішеним`, `Keten (${leden.length}) als opgelost gemarkeerd`)
          : status === 'uitgesteld'
            ? t(`Ланцюжок (${leden.length}) відкладено за умовою`, `Keten (${leden.length}) voorwaardelijk uitgesteld`)
            : t(`Ланцюжок (${leden.length}) перенесено в архів`, `Keten (${leden.length}) gearchiveerd`);
      void registreerActieMetOngedaan(leden, status, samenvatting, min);
    },
    [alleGebeurtenissenMap, slim, registreerActieMetOngedaan, lang],
  );

  const behandelMarkeerGroepGelezen = useCallback(
    async (groep: MeldingGroep) => {
      const teMarkeren = groep.leden.filter((g) => isMeldingOngelezen(g));
      if (!teMarkeren.length) return;
      setGelezenInSessieIds((oud) => {
        const volgende = new Set(oud);
        for (const g of teMarkeren) volgende.add(g.id);
        return volgende;
      });
      if (teMarkeren.length > 1 && onBulkStatusWijzigen) {
        await onBulkStatusWijzigen(teMarkeren, 'gelezen');
      } else {
        for (const g of teMarkeren) {
          await onStatusWijzigen(g, 'gelezen');
        }
      }
    },
    [onBulkStatusWijzigen, onStatusWijzigen],
  );

  const behandelArchiveerGroep = useCallback(
    async (groep: MeldingGroep) => {
      const teArchiveren = groep.leden.filter(
        (g) => !(g.prioriteit === 'kritiek' && g.kanaal === 'beveiliging' && g.status === 'nieuw'),
      );
      if (!teArchiveren.length) return;
      const groepNaam = lang === 'nl' ? groep.titelNl : groep.titelUk;
      await registreerActieMetOngedaan(
        teArchiveren,
        'archief',
        t(
          `Групу «${groepNaam}» (${teArchiveren.length}) перенесено в архів`,
          `Groep «${groepNaam}» (${teArchiveren.length}) gearchiveerd`,
        ),
      );
    },
    [lang, registreerActieMetOngedaan],
  );

  useEffect(() => {
    setGlobaalUitgeklapt(null);
  }, [profiel.standaardUitgeklapt]);

  useEffect(() => {
    if (!open || !onRegistreerAfgeleverd || !stroom.length) return;
    if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
      const rafId = window.requestAnimationFrame(() => {
        onRegistreerAfgeleverd(stroom);
      });
      return () => window.cancelAnimationFrame(rafId);
    }
    onRegistreerAfgeleverd(stroom);
    return undefined;
  }, [open, stroom, onRegistreerAfgeleverd]);

  const openFlexInstellingen = useCallback(
    (tab: MeldingInstellingenTab = 'filter') => {
      if (onOpenInstellingen) {
        onOpenInstellingen(tab);
        return;
      }
      if (typeof document !== 'undefined' && document.querySelector('.canonical-notification-bell')) {
        openMeldingInstellingenVenster(tab);
        return;
      }
      setLokaalInstellingenTab(tab);
    },
    [onOpenInstellingen],
  );

  // SNELHEID-001: useMemo обов’язково виконується ДО умовного раннього виходу, щоб відкриття/закриття порталу ніколи не провокувало React #310.
  const lossePaginaSignalen = useMemo(
    () =>
      actieveSignalen.filter(
        (sig) => !stroom.some((g) => g.id === sig.id || g.externeSleutel === sig.id || g.meta?.paginaSignaalId === sig.id),
      ),
    [actieveSignalen, stroom],
  );

  if (!open && !warmInDom && !modaalBijlage && lokaalInstellingenTab === null) return null;

  const effectiefAllesOpen = globaalUitgeklapt ?? Boolean(profiel.standaardUitgeklapt);
  const zichtActief = open && !toonVoorkeuren && !toonGroepering;

  const renderKluisInlineSlot = (geb: MeldingEcosysteemGebeurtenis) => {
    if (
      geb.meta?.paginaSignaalId !== 'band:sleutelkluis' ||
      !kluisOntgrendelOpen ||
      profiel.toonBannersInCentrum === false
    ) {
      return null;
    }
    return <KluisPaneelOntgrendeling lang={lang} onOntgrendeld={() => setKluisOntgrendelOpen(false)} />;
  };

  const renderLosseKaart = (geb: MeldingEcosysteemGebeurtenis) => (
    <MeldingVeegKaart
      key={geb.id}
      lang={lang}
      gebeurtenis={geb}
      profiel={profiel}
      geluidContext={geluidContext}
      geselecteerd={isBreed && geselecteerd?.id === geb.id}
      geforceerdOpen={
        spatieOpenId === geb.id
          ? true
          : globaalUitgeklapt !== null
            ? globaalUitgeklapt
            : undefined
      }
      zichtActief={zichtActief}
      handmatigOngelezen={handmatigOngelezenIds.has(geb.id)}
      uitgevoerdeActieSleutels={uitgevoerdeActieSleutels}
      stroomVoorBeschikbaarheid={stroom}
      bijlageVoorkeur={profiel.bijlageWeergave}
      kluisInlineSlot={renderKluisInlineSlot(geb)}
      onSelect={() => setGeselecteerdId(geb.id)}
      onZichtGelezen={() => {
        if (handmatigOngelezenIds.has(geb.id)) return;
        setGelezenInSessieIds((oud) => {
          if (oud.has(geb.id)) return oud;
          const volgende = new Set(oud);
          volgende.add(geb.id);
          return volgende;
        });
        if (onRegistreerZichtGelezen) onRegistreerZichtGelezen(geb);
        else if (geb.status === 'nieuw') void behandelKaartStatus(geb, 'gelezen');
      }}
      onHandmatigOngelezen={() => {
        setHandmatigOngelezenIds((oud) => {
          const volgende = new Set(oud);
          volgende.add(geb.id);
          return volgende;
        });
        setGelezenInSessieIds((oud) => {
          if (!oud.has(geb.id)) return oud;
          const volgende = new Set(oud);
          volgende.delete(geb.id);
          return volgende;
        });
      }}
      onRegistreerUitgevoerdeActie={(actieId) => registreerUitgevoerdeActie(geb, actieId)}
      onStatus={(st, min) => {
        if (st === 'nieuw') {
          setHandmatigOngelezenIds((oud) => {
            const volgende = new Set(oud);
            volgende.add(geb.id);
            return volgende;
          });
        }
        return behandelKaartStatus(geb, st, min);
      }}
      onVoorwaardelijkUitstel={(soort) => behandelVoorwaardelijkUitstel(geb, soort)}
      onOntleden={(modus, aanbieder) => onOntleden(geb, modus, aanbieder)}
      onOpenBijlageModaal={(idx) => setModaalBijlage({ gebeurtenis: geb, index: idx })}
      onOpenActie={(actie) => {
        if (actie?.id === 'ps:band:sleutelkluis:ontgrendel-kaart' && profiel.toonBannersInCentrum !== false) {
          setKluisOntgrendelOpen((v) => !v);
          return;
        }
        onSluiten();
      }}
    />
  );

  const portalLaag = (
    <>
      {open && isCompactSchaal && schermBreedte <= 768 && (
        <div
          className='mel-compact-sluier'
          data-qa-id='mel-compact-sluier'
          aria-hidden='true'
          onClick={onSluiten}
        />
      )}

      {(open || warmInDom) && (
        <section
          ref={vensterRef}
          hidden={!open || undefined}
          aria-hidden={!open || undefined}
          className={`mel-ecosysteem-portaal puls-portaal is-modus-${isCompactSchaal ? 'kompakt' : paneelSchaal}${isBreed ? ' is-tweekolom' : ''}${isCompactSchaal ? ' is-compact-bij-bel' : ''}${isMobielLangscroll ? ' is-mobiel-langscroll' : ''}${!open ? ' is-gesloten' : ''}${vensterSleept ? ' is-sleept' : ''}${schotActief ? ' is-schot-sleept' : ''}${vensterScherpVoorop ? ' is-voorop' : ''}${
            portaalUiterlijk.omlijstKlassen.length
              ? ` ${portaalUiterlijk.omlijstKlassen.join(' ')}`
              : typeof document !== 'undefined' && document.querySelector('.canonical-chrome')?.classList.contains('theme-dark')
                ? ' theme-dark'
                : ' theme-light'
          }`}
          data-qa-id='canonical-notification-panel'
          data-mel-eenheid='ecosysteem'
          data-puls-vorm={isCompactSchaal ? 'compact' : 'venster'}
          data-anker-kant={ankerPos.ankerKant}
          data-mel-langscroll={isMobielLangscroll ? '1' : undefined}
          data-no-edge-swipe='1'
          data-ruimte={ruimte}
          data-subdomein={subdomeinNu}
          data-accent={portaalUiterlijk.dataAccent || undefined}
          role='dialog'
          aria-modal={paneelModaal ? 'true' : undefined}
          tabIndex={-1}
          aria-label={t('Екосистема сповіщень', 'Meldingen-ecosysteem')}
          onPointerDownCapture={() => setVensterScherpVoorop(true)}
          onClick={(e) => {
            const doel = e.target as HTMLElement | null;
            if (!doel?.closest('.mel-ruimte-switcher')) setRuimteMenuOpen(false);
            if (!doel?.closest('.puls-uitstel-anker')) setDndMenuOpen(false);
          }}
          onKeyDown={opPaneelToets}
          style={{
            ...(portaalUiterlijk.inlineTokens as CSSProperties),
            ['--mel-x' as string]: `${ankerPos.x}px`,
            ['--mel-y' as string]: `${ankerPos.y}px`,
            ['--mel-w' as string]: `${ankerPos.breedte}px`,
            ['--mel-h' as string]: `${ankerPos.hoogte}px`,
            ['--mel-pijl-offset' as string]: `${ankerPos.pijlOffsetPx}px`,
            ['--mel-kolom-links' as string]: `${Math.round(kolomBreuk * 1000) / 10}%`,
            ['--mel-alleen-kop-h' as string]: `${bovenMatenRef.current.alleenKop}px`,
            ['--mel-kop-h' as string]: `${bovenMatenRef.current.kopMetDnd}px`,
            ['--mel-boven-h' as string]: `${bovenMatenRef.current.totaalBoven}px`,
          }}
        >
          {isCompactSchaal && !isMobielLangscroll && (
            <span className='mel-anker-pijl' data-kant={ankerPos.ankerKant} aria-hidden='true' />
          )}
          {RANDEN.map((r) => (
            <div
              key={r}
              className={`mel-rand mel-rand-${r}`}
              aria-hidden='true'
              onPointerDown={(e) => startMaat(r, e)}
              onPointerMove={beweegVenster}
              onPointerUp={eindigVensterSleep}
              onPointerCancel={eindigVensterSleep}
            />
          ))}

          <header ref={kopRef} className='mel-kop puls-kop'>
            <div className='mel-kop-titel'>
              <span className='mel-kop-badge' aria-hidden='true'>
                <Bell />
              </span>
              <div className='mel-kop-titel-tekst'>
                <strong>{t('Сповіщення', 'Meldingen')}</strong>
                <small>
                  {isCompactSchaal
                    ? `${subdomeinMenselijkLabel(subdomeinNu, lang)}${tellers.nieuw === 0 ? ` · ${t('спокійно', 'alles rustig')}` : ''}`
                    : `${t('Сповіщення Екосистеми', 'Ecosysteemmeldingen')} · ${subdomeinMenselijkLabel(subdomeinNu, lang)}${tellers.nieuw === 0 ? ` · ${t('спокійно', 'alles rustig')}` : ''}`}
                </small>
              </div>
            </div>

            <div className='mel-kop-gereedschap'>
              <div className='mel-ruimte-switcher' data-geen-veeg='1'>
                <button
                  type='button'
                  className={`mel-ruimte-pil${techBanner && techBanner.aantal > 0 ? ' heeft-ander-aantal' : ''}${ruimteMenuOpen ? ' is-open' : ''}`}
                  data-ruimte={ruimte}
                  data-qa-id='mel-ruimte-pil'
                  aria-haspopup='menu'
                  aria-expanded={ruimteMenuOpen}
                  title={
                    techBanner && techBanner.aantal > 0
                      ? techBanner.tekst
                      : ruimte === 'technisch'
                        ? t('Перемкнути простір сповіщень (зараз Технічний)', 'Meldingsruimte wisselen (nu Technisch)')
                        : t('Перемкнути простір сповіщень (зараз Особистий)', 'Meldingsruimte wisselen (nu Privé)')
                  }
                  onClick={(e) => {
                    e.stopPropagation();
                    setDndMenuOpen(false);
                    setRuimteMenuOpen((v) => !v);
                  }}
                >
                  <span className='mel-ruimte-avatar' aria-hidden='true'>
                    {ruimte === 'technisch' ? 'Т' : 'О'}
                  </span>
                  <span className='mel-ruimte-naam'>
                    {ruimte === 'technisch' ? t('Технічний', 'Technisch') : t('Особистий', 'Privé')}
                  </span>
                  {techBanner && techBanner.aantal > 0 && (
                    <span className='mel-ruimte-ander-stip' aria-hidden='true' />
                  )}
                  <ChevronDown className='mel-ruimte-caret' aria-hidden='true' />
                </button>

                {ruimteMenuOpen && (
                  <div
                    className='puls-uitstel-menu mel-ruimte-menu'
                    role='menu'
                    data-qa-id='mel-ruimte-menu'
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className='puls-uitstel-kop'>{t('Простір сповіщень', 'Meldingsruimte')}</div>
                    <button
                      type='button'
                      role='menuitemradio'
                      aria-checked={ruimte === 'prive'}
                      className={`puls-uitstel-optie${ruimte === 'prive' ? ' is-gekozen' : ''}`}
                      data-qa-id='mel-ruimte-optie-prive'
                      onClick={() => {
                        setRuimteMenuOpen(false);
                        onWisselRuimte?.('prive');
                      }}
                    >
                      <span className='mel-ruimte-menu-badge' data-ruimte='prive' aria-hidden='true'>О</span>
                      <span>{t('Особистий', 'Privé')}</span>
                      {ruimte === 'prive' && <Check className='mel-ruimte-check' size={13} aria-hidden='true' />}
                    </button>
                    <button
                      type='button'
                      role='menuitemradio'
                      aria-checked={ruimte === 'technisch'}
                      className={`puls-uitstel-optie${ruimte === 'technisch' ? ' is-gekozen' : ''}`}
                      data-qa-id='mel-ruimte-optie-technisch'
                      onClick={() => {
                        setRuimteMenuOpen(false);
                        if (onWisselRuimte) {
                          onWisselRuimte('technisch');
                        } else if (techBanner?.onOpen) {
                          techBanner.onOpen();
                        }
                      }}
                    >
                      <span className='mel-ruimte-menu-badge' data-ruimte='technisch' aria-hidden='true'>Т</span>
                      <span>{t('Технічний', 'Technisch')}</span>
                      {techBanner && techBanner.aantal > 0 && (
                        <b className='mel-ruimte-menu-teller'>{techBanner.aantal}</b>
                      )}
                      {ruimte === 'technisch' && <Check className='mel-ruimte-check' size={13} aria-hidden='true' />}
                    </button>
                    <div className='mel-ruimte-menu-lijn' role='separator' />
                    <button
                      type='button'
                      role='menuitem'
                      className='puls-uitstel-optie'
                      onClick={() => {
                        setRuimteMenuOpen(false);
                        openFlexInstellingen('filter');
                      }}
                    >
                      <span className='puls-uitstel-icoon' aria-hidden='true'><SlidersHorizontal /></span>
                      <span>{t('Налаштування потоку та фільтрів', 'Stroom- en filterinstellingen')}</span>
                    </button>
                  </div>
                )}
              </div>

              <IcoonActieKnop
                className='puls-filter-schakel'
                toon={filterOpen || heeftActiefFilter || toonGroepering || toonVoorkeuren || dndActief ? 'actief' : 'standaard'}
                stip={heeftActiefFilter || dndActief}
                icoon={<Search aria-hidden='true' />}
                label={
                  isAanraakScherm
                    ? t('Пошук, фільтри та інструменти', 'Zoeken, filters en hulpmiddelen')
                    : t('Пошук, фільтри та інструменти (клавіша /)', 'Zoeken, filters en hulpmiddelen (toets /)')
                }
                ariaLabel={t('Пошук і фільтри', 'Zoeken en filters')}
                data-qa-id='puls-filter-knop'
                aria-pressed={filterOpen || heeftActiefFilter}
                aria-expanded={filterOpen}
                onClick={() => {
                  setToonVoorkeuren(false);
                  setToonGroepering(false);
                  setRuimteMenuOpen(false);
                  setDndMenuOpen(false);
                  setFilterOpen((v) => {
                    const volgende = !v;
                    if (volgende) requestAnimationFrame(() => zoekInputRef.current?.focus());
                    return volgende;
                  });
                }}
              />

              {isCompactSchaal ? (
                <IcoonActieKnop
                  className='mel-vorm-schakel-icoon is-vorm-venster-knop'
                  toon='standaard'
                  icoon={<Maximize2 aria-hidden='true' />}
                  label={t('Розгорнути у дві колонки з інспектором біля дзвіночка', 'Uitklappen naar twee kolommen met inspectie bij de bel')}
                  srTekst={t('Вікно', 'Venster')}
                  zichtbareTekst={t('Вікно', 'Venster')}
                  zichtbareTekstKlas='puls-vorm-tekst'
                  data-qa-id='melding-vorm-venster-puls'
                  onClick={() => wisselSchaal('breed')}
                />
              ) : (
                <>
                  {!isMobielLangscroll && (
                    <IcoonActieKnop
                      className='puls-kop-alleen-pc'
                      toon={paneelSchaal === 'volledig' ? 'actief' : 'standaard'}
                      icoon={paneelSchaal === 'volledig' ? <Minimize2 aria-hidden='true' /> : <Maximize2 aria-hidden='true' />}
                      label={
                        paneelSchaal === 'volledig'
                          ? t('Повернути звичайний розмір вікна', 'Terug naar de gewone venstergrootte')
                          : t('На весь екран', 'Volledig scherm')
                      }
                      ariaLabel={paneelSchaal === 'volledig' ? t('Звичайний розмір', 'Gewone grootte') : t('На весь екран', 'Volledig scherm')}
                      aria-pressed={paneelSchaal === 'volledig'}
                      onClick={() => wisselSchaal(paneelSchaal === 'volledig' ? 'breed' : 'volledig')}
                    />
                  )}

                  <IcoonActieKnop
                    className='mel-vorm-schakel-icoon is-vorm-venster-knop'
                    icoon={<PanelRightClose aria-hidden='true' />}
                    label={t('Компактна панель. Повернутися до вікна — кнопкою «Вікно».', 'Compact paneel bij de bel. Terug met «Venster».')}
                    srTekst={t('Компактно', 'Compact')}
                    zichtbareTekst={t('Компактно', 'Compact')}
                    zichtbareTekstKlas='puls-vorm-tekst'
                    data-qa-id='melding-vorm-compact'
                    onClick={() => wisselSchaal('compact')}
                  />
                </>
              )}

              <IcoonActieKnop
                className='mel-kop-sluit-knop'
                icoon={<X aria-hidden='true' />}
                label={t('Закрити', 'Sluiten')}
                aria-label={t('Закрити', 'Sluiten')}
                onClick={onSluiten}
              />
            </div>
          </header>

          {dndActief && nietStorenTot ? (
            <div ref={dndStrookRef} className='puls-dnd-strook' role='status'>
              <BellOff aria-hidden='true' />
              <span>
                {t('Не турбувати до ', 'Niet storen tot ')}
                {new Date(nietStorenTot).toLocaleTimeString(lang === 'nl' ? 'nl-BE' : 'uk-UA', { hour: '2-digit', minute: '2-digit' })}
              </span>
              {onZetNietStoren ? (
                <button type='button' className='mel-knop mel-knop-zacht' onClick={() => onZetNietStoren(null)}>
                  {t('Вимкнути', 'Uitzetten')}
                </button>
              ) : null}
            </div>
          ) : null}

          {!toonVoorkeuren && !toonGroepering && (
            <div ref={filtersRef} className='mel-filters puls-filters-slank' data-vlag={MELDING_KAPSEL_AFLEVERING_VLAG}>
              <div className='puls-tabs-rij'>
                <div className='mel-tabs puls-tabs' role='tablist' aria-label={t('Стани подій', 'Gebeurtenisstatus')}>
                  {(
                    [
                      ['actief', t('Увага · Потребують дії', 'Actief · Vragen aandacht'), t('Увага', 'Aandacht'), undefined, false],
                      [
                        'nieuw',
                        ongelezenSamenvatting.ongelezenGroepen > 0
                          ? t(
                              `Непрочитаних груп: ${ongelezenSamenvatting.ongelezenGroepen} (подій: ${ongelezenSamenvatting.ongelezenMeldingen})`,
                              `Ongelezen groepen: ${ongelezenSamenvatting.ongelezenGroepen} (meldingen: ${ongelezenSamenvatting.ongelezenMeldingen})`,
                            )
                          : t('Нові сповіщення', 'Nieuwe meldingen'),
                        t('Нові', 'Nieuw'),
                        ongelezenSamenvatting.ongelezenGroepen > 0 ? ongelezenSamenvatting.ongelezenGroepen : undefined,
                        false,
                      ],
                      [
                        'uitgesteld',
                        tellers.uitgesteld > 0
                          ? t(`Відкладені за умовою (${tellers.uitgesteld})`, `Voorwaardelijk uitgesteld (${tellers.uitgesteld})`)
                          : t('Відкладені за умовою', 'Voorwaardelijk uitgesteld'),
                        t('Відкладені', 'Uitgesteld'),
                        tellers.uitgesteld > 0 ? tellers.uitgesteld : undefined,
                        tellers.uitgesteld === 0 && statusFilter !== 'uitgesteld',
                      ],
                      ['opgelost', t('Вирішені', 'Opgelost'), t('Вирішені', 'Opgelost'), undefined, statusFilter !== 'opgelost'],
                      ['archief', t('Спокійний журнал', 'Rustig archief'), t('Архів', 'Archief'), undefined, false],
                      ['alle', t('Усі сповіщення', 'Alle meldingen'), t('Усі', 'Alle'), undefined, false],
                    ] as const
                  ).map(([sleutel, tekst, korteNaam, tabTeller, secundairLeeg]) => (
                    <IcoonActieKnop
                      key={sleutel}
                      modus='tab'
                      role='tab'
                      toon={statusFilter === sleutel ? 'actief' : 'standaard'}
                      aria-selected={statusFilter === sleutel}
                      className={`mel-tab puls-tab is-tab-${sleutel}${statusFilter === sleutel ? ' is-actief' : ''}${secundairLeeg ? ' is-secundaire-leeg' : ''}`}
                      icoon={<TabIcoon sleutel={sleutel} />}
                      teller={tabTeller}
                      label={tekst}
                      zichtbareTekst={korteNaam}
                      zichtbareTekstKlas={statusFilter === sleutel ? 'puls-actieve-tab-naam' : 'puls-tab-naam'}
                      data-qa-id={`puls-tab-${sleutel}`}
                      onClick={() => setStatusFilter(sleutel)}
                    />
                  ))}
                </div>
              </div>

              {/* Компактна однорядкова смуга керування типом, сортуванням та очищенням прочитаних + згортана палітра всіх типів */}
              {(() => {
                const actiefTypeDef = PULS_TYPE_FILTERS.find((item) => item.sleutel === kanaalFilter) ?? PULS_TYPE_FILTERS[0];
                const actiefTypeNaam = lang === 'nl' ? actiefTypeDef.nl : actiefTypeDef.uk;
                const actiefTypeAantal = kanaalFilter === 'alle' ? tellers.actiefTotaal : (tellers.perType[kanaalFilter] || 0);
                const aantalActieveSoorten = PULS_TYPE_FILTERS.filter((item) => item.sleutel !== 'alle' && (tellers.perType[item.sleutel] || 0) > 0).length;
                const rustigCompact =
                  isCompactSchaal &&
                  !typeFilterOpen &&
                  !filterOpen &&
                  kanaalFilter === 'alle' &&
                  sorteerVolgorde === 'tijd';
                return (
                  <>
                    <div
                      className={`puls-type-sorteer-rij is-kapsel-balk${typeFilterOpen ? ' is-open' : ' is-ingeklapt'}${rustigCompact ? ' is-rustig-compact' : ''}`}
                      data-qa-id='puls-type-sorteer-rij'
                      data-type-lade-open={typeFilterOpen ? 'ja' : 'nee'}
                    >
                      <button
                        type='button'
                        className={`mel-kanaal-chip puls-chip puls-type-tab puls-type-trekker is-stijl-${actiefTypeDef.stijl} is-toon-${actiefTypeDef.toon}${kanaalFilter !== 'alle' ? ' is-actief' : ''}${typeFilterOpen ? ' is-open' : ''}`}
                        data-qa-id='puls-type-trekker'
                        data-actief-type={kanaalFilter}
                        data-kanaal-stijl={actiefTypeDef.stijl}
                        aria-expanded={typeFilterOpen}
                        title={
                          typeFilterOpen
                            ? t('Згорнути список видів сповіщень', 'Soortenlijst inklappen')
                            : t('Розгорнути фільтр за видом і службою сповіщень', 'Filter op meldingssoort en dienst uitklappen')
                        }
                        onClick={() => setTypeFilterOpen((v) => !v)}
                      >
                        {actiefTypeDef.sleutel === 'alle' ? (
                          <Layers aria-hidden='true' />
                        ) : actiefTypeDef.merkSleutel && actiefTypeDef.merkSleutel !== 'passkey' ? (
                          <MerkLogo id={actiefTypeDef.merkSleutel} logo={actiefTypeDef.merkSleutel} naam={actiefTypeNaam} maat={13} vorm='rond' />
                        ) : (
                          <PulsIcoon soort={actiefTypeDef.merkSleutel === 'passkey' ? 'vingerafdruk' : actiefTypeDef.icoon} />
                        )}
                        <span className='puls-type-trekker-tekst'>{actiefTypeNaam}</span>
                        {kanaalFilter !== 'alle' ? (
                          <b className='puls-type-tab-teller'>{actiefTypeAantal}</b>
                        ) : aantalActieveSoorten > 0 ? (
                          <b className='puls-type-tab-teller is-subtiel'>{aantalActieveSoorten}</b>
                        ) : null}
                        {typeFilterOpen ? <ChevronUp className='puls-type-pijl' aria-hidden='true' /> : <ChevronDown className='puls-type-pijl' aria-hidden='true' />}
                      </button>

                      {kanaalFilter !== 'alle' && !typeFilterOpen && (
                        <button
                          type='button'
                          className='mel-kanaal-chip puls-chip puls-type-tab puls-type-wis-knop'
                          data-qa-id='puls-type-wis'
                          title={t('Скинути фільтр виду (показати всі типи)', 'Soortfilter wissen (alle soorten tonen)')}
                          onClick={() => setKanaalFilter('alle')}
                        >
                          <X aria-hidden='true' />
                        </button>
                      )}

                      <div className='puls-sorteer-en-ruim'>
                        <select
                          className='mel-kanaal-select puls-sorteer-select'
                          data-qa-id='puls-sorteer-select'
                          aria-label={t('Порядок сортування сповіщень', 'Sorteervolgorde van meldingen')}
                          value={sorteerVolgorde}
                          onChange={(e) => setSorteerVolgorde(e.target.value as 'tijd' | 'focus' | 'kanaal')}
                        >
                          <option value='tijd'>{t('За часом ▾', 'Op tijd ▾')}</option>
                          <option value='focus'>{t('Важливі ▾', 'Prioriteit ▾')}</option>
                          <option value='kanaal'>{t('За службою ▾', 'Op dienst ▾')}</option>
                        </select>

                        {tellers.gelezenVoorOpruimen.length > 0 && statusFilter !== 'archief' && statusFilter !== 'opgelost' && (
                          <button
                            type='button'
                            className='mel-kanaal-chip puls-ruim-gelezen-knop'
                            data-qa-id='puls-ruim-gelezen-op'
                            title={t(
                              `Розумне очищення: перенести вже переглянуті сповіщення (${tellers.gelezenVoorOpruimen.length}) в архів`,
                              `Slim opruimen: reeds bekeken meldingen (${tellers.gelezenVoorOpruimen.length}) naar het archief verplaatsen`,
                            )}
                            onClick={() => {
                              const teArchiveren = tellers.gelezenVoorOpruimen;
                              setGelezenInSessieIds(new Set());
                              void registreerActieMetOngedaan(
                                teArchiveren,
                                'archief',
                                t(
                                  `Очищено переглянуті сповіщення в архів (${teArchiveren.length})`,
                                  `Gelezen meldingen opgeruimd naar archief (${teArchiveren.length})`,
                                ),
                              );
                            }}
                          >
                            <Archive aria-hidden='true' />
                            <span>
                              {t(
                                `Очистити (${tellers.gelezenVoorOpruimen.length})`,
                                `Opruimen (${tellers.gelezenVoorOpruimen.length})`,
                              )}
                            </span>
                          </button>
                        )}
                      </div>
                    </div>

                    {typeFilterOpen && (
                      <div
                        className='puls-type-lade'
                        data-qa-id='puls-type-lade'
                        role='group'
                        aria-label={t('Вибір виду або служби сповіщень', 'Keuze van meldingssoort of dienst')}
                      >
                        <div className='puls-type-lade-kop'>
                          <span>
                            {t(
                              'Оберіть вид або службу (панель автоматично згорнеться):',
                              'Kies een soort of dienst (paneel klapt automatisch in):',
                            )}
                          </span>
                          <button
                            type='button'
                            className='puls-type-lade-sluit'
                            data-qa-id='puls-type-lade-sluit'
                            onClick={() => setTypeFilterOpen(false)}
                          >
                            <ChevronUp aria-hidden='true' />
                            <span>{t('Згорнути', 'Inklappen')}</span>
                          </button>
                        </div>

                        <div className='puls-type-tabs' role='group' aria-label={t('Фільтр за типом сповіщення', 'Filter op meldingssoort')}>
                          {PULS_TYPE_FILTERS.map((item) => {
                            const aantal = item.sleutel === 'alle' ? tellers.actiefTotaal : (tellers.perType[item.sleutel] || 0);
                            const naam = lang === 'nl' ? item.nl : item.uk;
                            const isActief = kanaalFilter === item.sleutel;
                            return (
                              <button
                                key={item.sleutel}
                                type='button'
                                className={`mel-kanaal-chip puls-chip puls-type-tab is-stijl-${item.stijl} is-toon-${item.toon}${isActief ? ' is-actief' : ''}${aantal === 0 && item.sleutel !== 'alle' ? ' is-nul' : ''}`}
                                data-qa-id={`puls-type-tab-${item.sleutel}`}
                                data-kanaal-stijl={item.stijl}
                                aria-pressed={isActief}
                                onClick={() => {
                                  setKanaalFilter((cur) => (item.sleutel === 'alle' ? 'alle' : cur === item.sleutel ? 'alle' : item.sleutel));
                                  setTypeFilterOpen(false);
                                }}
                              >
                                {item.sleutel === 'alle' ? (
                                  <Layers aria-hidden='true' />
                                ) : item.merkSleutel && item.merkSleutel !== 'passkey' ? (
                                  <MerkLogo id={item.merkSleutel} logo={item.merkSleutel} naam={naam} maat={13} vorm='rond' />
                                ) : (
                                  <PulsIcoon soort={item.merkSleutel === 'passkey' ? 'vingerafdruk' : item.icoon} />
                                )}
                                <span>{naam}</span>
                                {(aantal > 0 || item.sleutel === 'alle') && <b className='puls-type-tab-teller'>{aantal}</b>}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </>
                );
              })()}

              {!filterOpen && alleenDitSubdomein && (
                <div className='puls-actieve-filters'>
                  <button
                    type='button'
                    className='puls-actief-filter-pil'
                    onClick={() => setAlleenDitSubdomein(false)}
                  >
                    <span>{subdomeinMenselijkLabel(subdomeinNu, lang)}</span>
                    <X aria-hidden='true' />
                  </button>
                </div>
              )}

              <div className='mel-filter-lade' hidden={!filterOpen && !zoek.trim()}>
                <div className='mel-werkbalk'>
                  <label className='mel-zoekveld' htmlFor='mel-zoek-veld'>
                    <Search aria-hidden='true' />
                    <input
                      id='mel-zoek-veld'
                      name='meldingenZoek'
                      ref={zoekInputRef}
                      type='search'
                      value={zoek}
                      onChange={(e) => setZoek(e.target.value)}
                      aria-label={t('Пошук сповіщень за заголовком, службою або вкладенням', 'Meldingen zoeken op titel, dienst of bijlage')}
                      placeholder={t('Пошук за заголовком, службою, вкладенням…', 'Zoeken op titel, dienst of bijlage…')}
                    />
                  </label>

                  <div className='mel-werkbalk-knoppen'>
                    <IcoonActieKnop
                      className={laden ? 'is-laden' : undefined}
                      icoon={<RefreshCw className={laden ? 'mel-draai' : undefined} aria-hidden='true' />}
                      label={t('Оновити потік', 'Stroom verversen')}
                      onClick={onVervers}
                    />

                    <IcoonActieKnop
                      toon={sound ? 'actief' : 'standaard'}
                      icoon={sound ? <Volume2 aria-hidden='true' /> : <VolumeX aria-hidden='true' />}
                      label={sound ? t('Звук увімкнено', 'Geluid aan') : t('Звук вимкнено', 'Geluid uit')}
                      onClick={onToggleSound}
                    />
                  </div>
                </div>

                <div className='mel-lade-gereedschap' data-geen-veeg='1'>
                  <IcoonActieKnop
                    className='puls-groepering-schakel'
                    toon={toonGroepering ? 'actief' : 'standaard'}
                    icoon={<Layers aria-hidden='true' />}
                    label={t('Налаштування та правила групування сповіщень', 'Instellingen en regels voor groepering')}
                    ariaLabel={t('Групування', 'Groepering')}
                    srTekst={t('Групування', 'Groepering')}
                    zichtbareTekst={t('Групування', 'Groepering')}
                    data-qa-id='puls-groepering-knop'
                    aria-pressed={toonGroepering}
                    onClick={() => {
                      setToonVoorkeuren(false);
                      setToonGroepering((v) => !v);
                    }}
                  />

                  <IcoonActieKnop
                    toon={toonVoorkeuren ? 'actief' : 'standaard'}
                    icoon={<SlidersHorizontal aria-hidden='true' />}
                    label={t('Швидкі налаштування типів сповіщень', 'Snelle instellingen per soort')}
                    ariaLabel={t('Типи сповіщень', 'Soorten meldingen')}
                    zichtbareTekst={t('Типи', 'Soorten')}
                    aria-pressed={toonVoorkeuren}
                    onClick={() => {
                      setToonGroepering(false);
                      setToonVoorkeuren((v) => !v);
                    }}
                  />

                  <IcoonActieKnop
                    className='puls-alles-klap-knop'
                    toon={effectiefAllesOpen ? 'actief' : 'standaard'}
                    icoon={effectiefAllesOpen ? <ChevronsDownUp aria-hidden='true' /> : <ChevronsUpDown aria-hidden='true' />}
                    label={
                      effectiefAllesOpen
                        ? t('Згорнути всі сповіщення в капсули', 'Alle meldingen inklappen tot capsules')
                        : t('Розгорнути всі сповіщення', 'Alle meldingen uitklappen')
                    }
                    zichtbareTekst={effectiefAllesOpen ? t('Згорнути всі', 'Alles inklappen') : t('Розгорнути всі', 'Alles uitklappen')}
                    aria-pressed={effectiefAllesOpen}
                    data-qa-id='puls-alles-uitklappen'
                    onClick={() => {
                      setSpatieOpenId('');
                      setGlobaalUitgeklapt(!effectiefAllesOpen);
                    }}
                  />

                  {onZetNietStoren && (
                    <div className='puls-uitstel-anker'>
                      <IcoonActieKnop
                        toon={dndActief ? 'actief' : 'standaard'}
                        icoon={<BellOff aria-hidden='true' />}
                        label={t('Не турбувати (безпека все одно проходить)', 'Niet storen (beveiliging blijft zichtbaar)')}
                        ariaLabel={t('Не турбувати', 'Niet storen')}
                        zichtbareTekst={t('Тиша', 'Stilte')}
                        aria-pressed={dndActief}
                        aria-expanded={dndMenuOpen}
                        onClick={() => setDndMenuOpen((v) => !v)}
                      />
                      {dndMenuOpen && (
                        <div className='puls-uitstel-menu puls-dnd-menu' role='menu' onClick={(e) => e.stopPropagation()}>
                          <div className='puls-uitstel-kop'>{t('Режим тиші (без звуку й спливання)', 'Stiltestand (geen geluid of pop-ups)')}</div>
                          {dndActief && (
                            <button
                              type='button'
                              role='menuitem'
                              className='puls-uitstel-optie is-toon-smaragd'
                              onClick={() => {
                                onZetNietStoren(null);
                                setDndMenuOpen(false);
                              }}
                            >
                              <span className='puls-uitstel-icoon' aria-hidden='true'><Bell /></span>
                              <span>{t('Вимкнути «Не турбувати» зараз', '«Niet storen» nu uitzetten')}</span>
                            </button>
                          )}
                          {DND_KEUZES_MIN.map((min) => (
                            <button
                              key={min}
                              type='button'
                              role='menuitem'
                              className='puls-uitstel-optie is-toon-indigo'
                              onClick={() => {
                                onZetNietStoren(min);
                                setDndMenuOpen(false);
                              }}
                            >
                              <span className='puls-uitstel-icoon' aria-hidden='true'><BellOff /></span>
                              <span>
                                {min < 60
                                  ? t(`На ${min} хвилин`, `${min} minuten`)
                                  : min < 480
                                    ? t(`На ${min / 60} год`, `${min / 60} uur`)
                                    : t('До ранку (8 год)', 'Tot de ochtend (8 uur)')}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div className='mel-kanaal-chips puls-kanaal-chips'>
                  <button
                    type='button'
                    className={`mel-kanaal-chip puls-chip puls-type-tab${alleenDitSubdomein ? ' is-actief' : ''}`}
                    onClick={() => setAlleenDitSubdomein((v) => !v)}
                  >
                    <Sparkles aria-hidden='true' />
                    <span>
                      {alleenDitSubdomein
                        ? t(`Лише: ${subdomeinMenselijkLabel(subdomeinNu, lang)}`, `Alleen: ${subdomeinMenselijkLabel(subdomeinNu, lang)}`)
                        : t(`Розділ: ${subdomeinMenselijkLabel(subdomeinNu, lang)}`, `Onderdeel: ${subdomeinMenselijkLabel(subdomeinNu, lang)}`)}
                    </span>
                  </button>

                  {PULS_TYPE_FILTERS.map((item) => {
                    const naam = lang === 'nl' ? item.nl : item.uk;
                    const aantal = item.sleutel === 'alle' ? tellers.actiefTotaal : (tellers.perType[item.sleutel] || 0);
                    return (
                      <button
                        key={item.sleutel}
                        type='button'
                        className={`mel-kanaal-chip puls-chip puls-type-tab is-stijl-${item.stijl} is-toon-${item.toon}${kanaalFilter === item.sleutel ? ' is-actief' : ''}`}
                        data-kanaal-stijl={item.stijl}
                        onClick={() => {
                          setKanaalFilter((cur) => (item.sleutel === 'alle' ? 'alle' : cur === item.sleutel ? 'alle' : item.sleutel));
                          setTypeFilterOpen(false);
                        }}
                      >
                        {item.sleutel === 'alle' ? (
                          <Layers aria-hidden='true' />
                        ) : item.merkSleutel && item.merkSleutel !== 'passkey' ? (
                          <MerkLogo id={item.merkSleutel} logo={item.merkSleutel} naam={naam} maat={13} vorm='rond' />
                        ) : (
                          <PulsIcoon soort={item.merkSleutel === 'passkey' ? 'vingerafdruk' : item.icoon} />
                        )}
                        <span>{naam}</span>
                        {aantal > 0 && <b className='puls-type-tab-teller'>{aantal}</b>}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          <div ref={lichaamRef} className='mel-lichaam mel-inhoud'>
            {toonGroepering ? (
              <div className='mel-voorkeuren-kader'>
                <MeldingGroeperingPaneel
                  lang={lang}
                  voorkeuren={effectieveGroepering}
                  stroom={stroom}
                  compact={isCompactSchaal}
                  onWijzigVoorkeuren={(volgende) => {
                    onWerkProfielBij?.((oud) => ({ ...oud, groepering: volgende }), true);
                  }}
                  onSluiten={() => setToonGroepering(false)}
                />
              </div>
            ) : toonVoorkeuren ? (
              <div className='mel-voorkeuren-kader'>
                <div className='mel-open-flex-balk'>
                  <button
                    type='button'
                    className='mel-open-flex-knop'
                    data-qa-id='puls-open-flex-instellingen'
                    onClick={() => openFlexInstellingen('filter')}
                  >
                    <SlidersHorizontal aria-hidden='true' />
                    <span>{t('Гнучкі налаштування всіх сповіщень (модальне вікно)', 'Flexibele instellingen voor alle meldingen (venster)')}</span>
                  </button>
                </div>
                <section className='puls-kapsel-voorkeuren' data-qa-id='puls-kapsel-voorkeuren'>
                  <div className='puls-kapsel-voorkeur-kop'>
                    <strong>{t('Стан карток за замовчуванням та прочитання', 'Standaardweergave van capsules en leesstatus')}</strong>
                    <small>
                      {t(
                        'У згорнутому вигляді сповіщення не створюють візуального шуму, а натиск розгортає подробиці й кнопки.',
                        'Ingeklapte capsules vermijden knoppenruis; één tik klapt details en acties uit.',
                      )}
                    </small>
                  </div>

                  <div className='puls-kapsel-stand-keuze' role='radiogroup' aria-label={t('Стан сповіщень за замовчуванням', 'Standaardstaat van meldingen')}>
                    <button
                      type='button'
                      role='radio'
                      aria-checked={!profiel.standaardUitgeklapt}
                      className={`puls-stand-knop${!profiel.standaardUitgeklapt ? ' is-actief' : ''}`}
                      data-qa-id='puls-standaard-ingeklapt'
                      onClick={() => {
                        setGlobaalUitgeklapt(null);
                        onWerkProfielBij?.((oud) => ({ ...oud, standaardUitgeklapt: false }));
                      }}
                    >
                      <ChevronsDownUp aria-hidden='true' />
                      <span>{t('Згортати в компактні капсули', 'Standaard inklappen tot capsules')}</span>
                    </button>
                    <button
                      type='button'
                      role='radio'
                      aria-checked={Boolean(profiel.standaardUitgeklapt)}
                      className={`puls-stand-knop${profiel.standaardUitgeklapt ? ' is-actief' : ''}`}
                      data-qa-id='puls-standaard-uitgeklapt'
                      onClick={() => {
                        setGlobaalUitgeklapt(null);
                        onWerkProfielBij?.((oud) => ({ ...oud, standaardUitgeklapt: true }));
                      }}
                    >
                      <ChevronsUpDown aria-hidden='true' />
                      <span>{t('Розгортати автоматично', 'Automatisch uitklappen')}</span>
                    </button>
                  </div>

                  <label className='puls-kapsel-auto-lees'>
                    <input
                      type='checkbox'
                      checked={profiel.autoGelezenBijZicht !== false}
                      onChange={(e) => {
                        const aan = e.target.checked;
                        onWerkProfielBij?.((oud) => ({ ...oud, autoGelezenBijZicht: aan }));
                      }}
                    />
                    <span>
                      {t(
                        'Автоматично позначати прочитаним (✓✓) при появі сповіщення на очах',
                        'Automatisch als gelezen markeren (✓✓) zodra de melding in beeld komt',
                      )}
                    </span>
                  </label>
                </section>

                <MeldingModusKiezer lang={lang} />
                <MeldingVoorkeurenPaneel lang={lang} techTypen={techTypen} />

                {techTypen && (
                  <MeldingAfleveringControle lang={lang} ruimte={ruimte} scope={scope} fallbackStroom={stroom} compact />
                )}
              </div>
            ) : (
              <>
                <div className='mel-lijst-kader'>
                  <div
                    ref={lijstRef}
                    id={`mel-lijst-${scope}`}
                    className='mel-stroom-kolom mel-lijst'
                    onScroll={werkScrollStaatBij}
                  >
                    {techBanner && techBanner.aantal > 0 && !isCompactSchaal && (
                      <button
                        type='button'
                        className='canonical-notification-tech'
                        data-qa-id='tech-meldingen-samenvatting'
                        data-tech-aantal={techBanner.aantal}
                        onClick={techBanner.onOpen}
                      >
                        <ShieldCheck aria-hidden='true' />
                        <span>{techBanner.tekst}</span>
                        <b aria-hidden='true'>{techBanner.aantal > 99 ? '99+' : techBanner.aantal}</b>
                      </button>
                    )}

                    {lossePaginaSignalen.length > 0 && (
                      <div className='cnc-pagina-signalen' data-cnc-pagina-signalen='1'>
                        {lossePaginaSignalen.map((sig) => {
                          const isKluisSignaal = sig.id === 'band:sleutelkluis';
                          const toonInlineKluis = isKluisSignaal && kluisOntgrendelOpen && profiel.toonBannersInCentrum !== false;
                          return (
                            <div
                              key={sig.id}
                              className={`cnc-pagina-signaal${toonInlineKluis ? ' is-kluis-open' : ''}`}
                              data-signaal-id={sig.id}
                            >
                              <div className='cnc-pagina-signaal-boven'>
                                <div className='cnc-pagina-signaal-tekst'>
                                  <strong>{lang === 'nl' ? sig.titelNl : sig.titelUk}</strong>
                                  <small>{lang === 'nl' ? sig.berichtNl : sig.berichtUk}</small>
                                </div>
                                {sig.acties && sig.acties.length > 0 && (
                                  <div className='cnc-pagina-signaal-acties'>
                                    {sig.acties.map((a) => (
                                      <button
                                        key={a.id}
                                        type='button'
                                        className={`cnc-pagina-signaal-knop${a.primair ? ' is-primair' : ''}`}
                                        data-signaal-actie={a.id}
                                        aria-expanded={isKluisSignaal && a.id === 'ontgrendel-kaart' ? toonInlineKluis : undefined}
                                        onClick={() => {
                                          if (isKluisSignaal && a.id === 'ontgrendel-kaart' && profiel.toonBannersInCentrum !== false) {
                                            setKluisOntgrendelOpen((v) => !v);
                                            return;
                                          }
                                          void voerPaginaSignaalActieUit(sig.id, a.id);
                                          if (a.sluitPaneel !== false) onSluiten();
                                        }}
                                      >
                                        {isKluisSignaal && a.id === 'ontgrendel-kaart' && toonInlineKluis
                                          ? t('Згорнути форму', 'Formulier inklappen')
                                          : lang === 'nl'
                                            ? a.labelNl
                                            : a.labelUk}
                                      </button>
                                    ))}
                                  </div>
                                )}
                              </div>
                              {toonInlineKluis && (
                                <KluisPaneelOntgrendeling
                                  lang={lang}
                                  onOntgrendeld={() => setKluisOntgrendelOpen(false)}
                                />
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Компактна жива капсула завантаження зверху списку сповіщень (за аналогією з капсулою завантаження сторінки) */}
                    {laden && (
                      <div className='puls-laad-kapsel-rij' role='status' aria-live='polite'>
                        <div className='puls-laad-kapsel' data-qa-id='puls-laad-kapsel'>
                          <RefreshCw className='mel-draai' aria-hidden='true' />
                          <span>
                            {stroom.length > 0
                              ? t('Підтягуємо нові сповіщення…', 'Nieuwe meldingen ophalen…')
                              : t('Завантажуємо потік сповіщень…', 'Meldingenstroom laden…')}
                          </span>
                        </div>
                      </div>
                    )}

                    {/* 15-секундне Спокійне зведення показується лише при реальному скупченні фонових подій (>= 5) */}
                    {statusFilter === 'actief' && !zoek.trim() && rustigOverzicht.toon && rustigOverzicht.achtergrondKlaarIds.length >= 5 && (
                      <div className='puls-rustig-overzicht' data-puls-overzicht='1'>
                        <div className='puls-overzicht-tekst'>
                          <strong>{rustigOverzicht.titel}</strong>
                          <span>{rustigOverzicht.subtitel}</span>
                        </div>
                        <button
                          type='button'
                          className='mel-knop puls-knop-overzicht'
                          onClick={() => {
                            const items = rustigOverzicht.achtergrondKlaarIds
                              .map((id) => alleGebeurtenissenMap.get(id))
                              .filter(Boolean) as MeldingEcosysteemGebeurtenis[];
                            void registreerActieMetOngedaan(
                              items,
                              'archief',
                              t(`Згорнуто в спокійний журнал: ${items.length} фонових дій`, `${items.length} achtergrondtaken opgeruimd`),
                            );
                          }}
                        >
                          <CheckCheck aria-hidden='true' />
                          <span>{rustigOverzicht.actieLabel}</span>
                        </button>
                      </div>
                    )}

                    {/* Розумна підказка тиші після 3 закриттів однотипних некритичних подій */}
                    {slim.stilteSuggestie && (
                      <div className='puls-stilte-suggestie' role='status'>
                        <PulsBronTeken
                          anker={{
                            merkSleutel: slim.stilteSuggestie.merkSleutel,
                            icoon: slim.stilteSuggestie.icoon,
                            toon: 'systeem',
                            label: slim.stilteSuggestie.bronLabel,
                          }}
                          maat={28}
                        />
                        <p>{slim.stilteSuggestie.vraagTekst}</p>
                        <div className='puls-actie-groep'>
                          <button type='button' className='mel-knop mel-knop-zacht' onClick={() => slim.sluitStilteSuggestie(true)}>
                            {t('Залишити', 'Behouden')}
                          </button>
                          <button
                            type='button'
                            className='mel-knop mel-knop-primair'
                            onClick={() => {
                              const k = slim.stilteSuggestie?.bronSleutel.split(':')[0] as MeldingKanaal | undefined;
                              if (k && onStilVoorKanaal) onStilVoorKanaal(k);
                              slim.sluitStilteSuggestie(true);
                            }}
                          >
                            <BellOff aria-hidden='true' />
                            <span>{t('Тихо в журнал', 'Stil in logboek')}</span>
                          </button>
                        </div>
                      </div>
                    )}

                    {gesorteerdeGroepen.length === 0 ? (
                      <div className='mel-leeg-staat'>
                        <CheckCircle2 aria-hidden='true' />
                        <strong>{t('Спокій і порядок — активних питань за цим фільтром немає', 'Rust en overzicht — geen openstaande punten voor dit filter')}</strong>
                        <span>
                          {t(
                            'Усі фонові дії збережені у вкладці «Журнал», а жива база типів і правила доступні на /melding.',
                            'Alle achtergrondtaken staan in het archief en het soortenregister staat op /melding.',
                          )}
                        </span>
                        <div className='puls-leeg-acties'>
                          {(kanaalFilter !== 'alle' || alleenDitSubdomein || zoek.trim().length > 0) && (
                            <button
                              type='button'
                              className='mel-knop mel-knop-zacht'
                              data-qa-id='puls-leeg-wis-filters'
                              onClick={() => {
                                setKanaalFilter('alle');
                                setAlleenDitSubdomein(false);
                                setZoek('');
                              }}
                            >
                              {t('Скинути фільтри', 'Filters wissen')}
                            </button>
                          )}
                          {statusFilter === 'actief' && tellers.totaal > 0 && (
                            <button
                              type='button'
                              className='mel-knop puls-leeg-wisselaar'
                              data-qa-id='puls-leeg-naar-alle'
                              onClick={() => setStatusFilter('alle')}
                            >
                              {t(`Показати всі події (${tellers.totaal})`, `Alle meldingen tonen (${tellers.totaal})`)}
                            </button>
                          )}
                        </div>
                      </div>
                    ) : (
                      <>
                        {gesorteerdeGroepen.slice(0, visibleCount).map((groep) =>
                          groep.soort === 'oorzaak-keten' && groep.keten ? (
                            <PulsOorzaakKetenKaart
                              key={groep.sleutel}
                              lang={lang}
                              keten={groep.keten}
                              geluidContext={geluidContext}
                              geselecteerd={isBreed && Boolean(geselecteerd && groep.keten.alleIds.includes(geselecteerd.id))}
                              standaardUitgeklapt={Boolean(profiel.standaardUitgeklapt)}
                              geforceerdOpen={globaalUitgeklapt !== null ? globaalUitgeklapt : undefined}
                              onSelect={(wortel) => setGeselecteerdId(wortel.id)}
                              onHerstelKeten={behandelKetenActie}
                              renderLosseKaart={renderLosseKaart}
                              alleGebeurtenissenMap={alleGebeurtenissenMap}
                            />
                          ) : (
                            <MeldingGroepKaart
                              key={groep.sleutel}
                              lang={lang}
                              groep={groep}
                              profiel={profiel}
                              geluidContext={geluidContext}
                              geselecteerdId={isBreed ? geselecteerd?.id : undefined}
                              geforceerdOpen={globaalUitgeklapt !== null ? globaalUitgeklapt : undefined}
                              zichtActief={zichtActief}
                              handmatigOngelezenIds={handmatigOngelezenIds}
                              uitgevoerdeActieSleutels={uitgevoerdeActieSleutels}
                              stroomVoorBeschikbaarheid={stroom}
                              onSelectGebeurtenis={(geb) => setGeselecteerdId(geb.id)}
                              onMarkeerGroepGelezen={behandelMarkeerGroepGelezen}
                              onArchiveerGroep={behandelArchiveerGroep}
                              onGebeurtenisStatus={(geb, st, min) => {
                                if (st === 'nieuw') {
                                  setHandmatigOngelezenIds((oud) => {
                                    const volgende = new Set(oud);
                                    volgende.add(geb.id);
                                    return volgende;
                                  });
                                }
                                return behandelKaartStatus(geb, st, min);
                              }}
                              onVoorwaardelijkUitstel={behandelVoorwaardelijkUitstel}
                              onZichtGelezen={(geb) => {
                                if (handmatigOngelezenIds.has(geb.id)) return;
                                setGelezenInSessieIds((oud) => {
                                  if (oud.has(geb.id)) return oud;
                                  const volgende = new Set(oud);
                                  volgende.add(geb.id);
                                  return volgende;
                                });
                                if (onRegistreerZichtGelezen) onRegistreerZichtGelezen(geb);
                                else if (geb.status === 'nieuw') void behandelKaartStatus(geb, 'gelezen');
                              }}
                              onHandmatigOngelezen={(geb) => {
                                setHandmatigOngelezenIds((oud) => {
                                  const volgende = new Set(oud);
                                  volgende.add(geb.id);
                                  return volgende;
                                });
                                setGelezenInSessieIds((oud) => {
                                  if (!oud.has(geb.id)) return oud;
                                  const volgende = new Set(oud);
                                  volgende.delete(geb.id);
                                  return volgende;
                                });
                              }}
                              onRegistreerUitgevoerdeActie={registreerUitgevoerdeActie}
                              onOntleden={onOntleden}
                              onOpenBijlageModaal={(geb, idx) => setModaalBijlage({ gebeurtenis: geb, index: idx })}
                              kluisInlineSlot={renderKluisInlineSlot}
                              onOpenActie={(actie) => {
                                if (actie?.id === 'ps:band:sleutelkluis:ontgrendel-kaart' && profiel.toonBannersInCentrum !== false) {
                                  setKluisOntgrendelOpen((v) => !v);
                                  return;
                                }
                                onSluiten();
                              }}
                            />
                          ),
                        )}
                        {gesorteerdeGroepen.length > visibleCount && (
                          <div className='puls-toon-meer-rij'>
                            <button
                              type='button'
                              className='puls-toon-meer-knop'
                              data-qa-id='puls-toon-meer'
                              onClick={() => setVisibleCount((c) => c + VISIBLE_BATCH)}
                            >
                              <span>
                                {t(
                                  `Показати ще (${gesorteerdeGroepen.length - visibleCount})`,
                                  `Meer tonen (${gesorteerdeGroepen.length - visibleCount})`,
                                )}
                              </span>
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </div>

                  <div
                    ref={schuifSpoorRef}
                    className={`mel-scroll-schuif${scrollStaat.kanScrollen ? ' is-zichtbaar' : ''}${schuifActief ? ' is-actief' : ''}`}
                    data-qa-id='mel-scroll-schuif'
                    data-geen-veeg='1'
                    role='scrollbar'
                    aria-controls={`mel-lijst-${scope}`}
                    aria-orientation='vertical'
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(scrollStaat.voortgang * 100)}
                    aria-hidden={!scrollStaat.kanScrollen}
                    aria-label={t('Повзунок швидкого прокручування списку сповіщень', 'Snelle schuifbalk voor meldingenlijst')}
                    onPointerDown={startSchuifSleep}
                    onPointerMove={beweegSchuifSleep}
                    onPointerUp={eindigSchuifSleep}
                    onPointerCancel={eindigSchuifSleep}
                  >
                    <span
                      className='mel-scroll-duim'
                      style={{
                        height: `${Math.round(scrollStaat.duimHoogtePct * 1000) / 10}%`,
                        top: `${Math.round(scrollStaat.duimTopPct * 1000) / 10}%`,
                      }}
                    />
                  </div>
                </div>

                {isBreed && geselecteerd && geselecteerdVerrijkt && (
                  <>
                    <div
                      className={`mel-kolom-schot${schotActief ? ' is-actief' : ''}`}
                      data-qa-id='mel-kolom-schot'
                      data-geen-veeg='1'
                      role='separator'
                      tabIndex={0}
                      aria-orientation='vertical'
                      aria-valuemin={25}
                      aria-valuemax={75}
                      aria-valuenow={Math.round(kolomBreuk * 100)}
                      aria-label={t(
                        'Потягніть ліворуч або праворуч, щоб змінити ширину колонок (подвійний натиск — порівну)',
                        'Sleep naar links of rechts om de kolombreedte aan te passen (dubbelklik — standaard)',
                      )}
                      title={t(
                        'Потягніть ліворуч або праворуч, щоб змінити ширину колонок (подвійний натиск — порівну)',
                        'Sleep naar links of rechts om de kolombreedte aan te passen (dubbelklik — standaard)',
                      )}
                      onPointerDown={startKolomSchotSleep}
                      onPointerMove={beweegKolomSchotSleep}
                      onPointerUp={eindigKolomSchotSleep}
                      onPointerCancel={eindigKolomSchotSleep}
                      onDoubleClick={herstelStandaardKolomBreuk}
                      onKeyDown={(e) => {
                        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                          e.preventDefault();
                          e.stopPropagation();
                          const delta = e.key === 'ArrowLeft' ? -0.03 : 0.03;
                          const volgende = klemKolomBreuk(laatsteKolomBreukRef.current + delta);
                          laatsteKolomBreukRef.current = volgende;
                          setKolomBreuk(volgende);
                          bewaarKolomBreuk(volgende);
                          if (vensterRef.current) {
                            vensterRef.current.style.setProperty('--mel-kolom-links', `${Math.round(volgende * 1000) / 10}%`);
                          }
                        } else if (e.key === 'Home' || e.key === 'Enter') {
                          e.preventDefault();
                          e.stopPropagation();
                          herstelStandaardKolomBreuk();
                        }
                      }}
                    >
                      <span className='mel-kolom-schot-greep' aria-hidden='true' />
                    </div>
                  <aside className='mel-detail-kolom puls-detail-kolom' aria-label={t('Інспектор події', 'Gebeurtenisinspectie')}>
                    <div className='mel-detail-kop puls-detail-kop'>
                      <div className='puls-detail-boven'>
                        <PulsBronTeken anker={geselecteerdVerrijkt.anker} maat={38} />
                        <div>
                          <div className='puls-detail-chips'>
                            <span className='mel-subdomein-chip puls-onderdeel-chip'>
                              <PulsIcoon soort={geselecteerdVerrijkt.anker.icoon} />
                              <span>{subdomeinMenselijkLabel(geselecteerd.subdomein, lang)}</span>
                            </span>
                            {geselecteerdVerrijkt.klimopKernZegel && <PulsKlimopZegel lang={lang} />}
                          </div>
                          <strong>{schoonKaartTitel(geselecteerd.titel)}</strong>
                          {(() => {
                            const ruwDetailCtx = (geselecteerd.contextLabel || '').trim();
                            const schoonDetailCtx =
                              !ruwDetailCtx || /^[a-z_]+\s*·\s*[a-z_]+$/i.test(ruwDetailCtx)
                                ? `${subdomeinMenselijkLabel(geselecteerd.subdomein, lang)} · ${kanaalLabel(geselecteerd.kanaal, lang)}`
                                : ruwDetailCtx
                                    .split(/\s*·\s*/)
                                    .map((stuk) => vertaalAanmeldMethode(stuk, lang) || stuk.trim())
                                    .filter(Boolean)
                                    .join(' · ');
                            return schoonDetailCtx ? <small>{schoonDetailCtx}</small> : null;
                          })()}
                        </div>
                      </div>
                    </div>

                    {geselecteerdKeten && (
                      <div className='puls-detail-keten-kader'>
                        <div className='puls-oorzaak-badge'>
                          <Network aria-hidden='true' />
                          <span>{geselecteerdKeten.samenvatting}</span>
                        </div>
                        <div className='puls-keten-chips'>
                          {geselecteerdKeten.gevolgen.map((gev) => (
                            <PulsDienstChip
                              key={gev.id}
                              merkSleutel={gev.merkSleutel}
                              icoon={gev.icoon}
                              toon={gev.toon}
                              label={gev.label}
                              sub={gev.herstelTekst ? (gev.herstelTekst.startsWith('—') ? gev.herstelTekst : `— ${gev.herstelTekst}`) : undefined}
                            />
                          ))}
                        </div>
                      </div>
                    )}

                    <div className='puls-x4-emblemen'>
                      {geselecteerdVerrijkt.emblemen.map((emb) => (
                        <div key={emb.vraag} className='puls-x4-cel'>
                          <small>{emb.vraag}</small>
                          <strong>{emb.waarde}</strong>
                        </div>
                      ))}
                    </div>

                    {geselecteerdVerrijkt.mandaat && (
                      <PulsMandaatStraalBlok
                        mandaat={geselecteerdVerrijkt.mandaat}
                        gekozenDuur={detailMandaatDuur}
                        onKiesDuur={setDetailMandaatDuur}
                        lang={lang}
                      />
                    )}

                    {geselecteerd.bericht && <p className='mel-detail-tekst'>{geselecteerd.bericht}</p>}
                    {geselecteerd.uitleg && <pre className='mel-uitleg-blok'>{geselecteerd.uitleg}</pre>}

                    {geselecteerd.bijlagen.length > 0 && (
                      <MeldingBijlageSpeler
                        lang={lang}
                        bijlagen={geselecteerd.bijlagen}
                        actieveIndex={Math.min(detailBijlageIdx, geselecteerd.bijlagen.length - 1)}
                        voorkeur={profiel.bijlageWeergave}
                        onSelectIndex={setDetailBijlageIdx}
                        onToggleModaal={() => setModaalBijlage({ gebeurtenis: geselecteerd, index: Math.min(detailBijlageIdx, geselecteerd.bijlagen.length - 1) })}
                      />
                    )}

                    <details className='puls-technische-details' data-geen-veeg='1'>
                      <summary>
                        <Info aria-hidden='true' />
                        <span>{t('Технічні подробиці', 'Technische details')}</span>
                      </summary>
                      <dl className='puls-technische-dl'>
                        {typeof geselecteerd.meta?.actieCode === 'string' && geselecteerd.meta.actieCode.trim() && (
                          <div>
                            <dt>{t('Код дії', 'Actiecode')}</dt>
                            <dd><code>{geselecteerd.meta.actieCode.trim()}</code></dd>
                          </div>
                        )}
                        <div>
                          <dt>{t('Розділ і канал', 'Onderdeel en kanaal')}</dt>
                          <dd><code>{`${geselecteerd.subdomein} · ${geselecteerd.kanaal}`}</code></dd>
                        </div>
                        <div>
                          <dt>{t('Джерело', 'Bron')}</dt>
                          <dd><code>{geselecteerd.bron}</code></dd>
                        </div>
                        {typeof geselecteerd.meta?.foutCode === 'string' && geselecteerd.meta.foutCode.trim() && (
                          <div>
                            <dt>{t('Код причини', 'Redencode')}</dt>
                            <dd><code>{geselecteerd.meta.foutCode.trim()}</code></dd>
                          </div>
                        )}
                        <div>
                          <dt>{t('Ключ запису', 'Sleutel')}</dt>
                          <dd><code>{geselecteerd.externeSleutel || geselecteerd.id}</code></dd>
                        </div>
                      </dl>
                    </details>

                    <MeldingAiPaneel
                      lang={lang}
                      gebeurtenis={geselecteerd}
                      aiInstelling={profiel.ai}
                      onOntleden={(modus, aanbieder) => onOntleden(geselecteerd, modus, aanbieder)}
                    />
                  </aside>
                  </>
                )}
              </>
            )}
          </div>

          {/* 5-секундна смужка м’якого повернення дії (Ctrl+Z) */}
          {ongedaan && (
            <div className='puls-ongedaan-balk' role='status' data-puls-ongedaan='1'>
              <span>{ongedaan.tekst}</span>
              <button type='button' className='puls-ongedaan-knop' onClick={() => void voerOngedaanUit()}>
                <Undo2 aria-hidden='true' />
                <span>{isAanraakScherm ? t(`Повернути (${ongedaanSec} с)`, `Ongedaan maken (${ongedaanSec} s)`) : t(`Повернути · Ctrl+Z (${ongedaanSec} с)`, `Ongedaan maken · Ctrl+Z (${ongedaanSec} s)`)}</span>
              </button>
            </div>
          )}

          <div className='mel-voet puls-voet' role='region' aria-label={t('Дії екосистеми', 'Ecosysteemacties')}>
            <span className='puls-voet-teller'>
              {ongelezenSamenvatting.ongelezenGroepen > 0 ? (
                <span role='status'>
                  {t(
                    `Непрочитаних груп: ${ongelezenSamenvatting.ongelezenGroepen} (подій: ${ongelezenSamenvatting.ongelezenMeldingen})`,
                    `Ongelezen groepen: ${ongelezenSamenvatting.ongelezenGroepen} (meldingen: ${ongelezenSamenvatting.ongelezenMeldingen})`,
                  )}
                </span>
              ) : statusFilter === 'actief'
                  ? t(
                      `Груп: ${gegroepeerdeStroom.totaalGroepen} · Увага: ${gefilterdeGroepLeden.length} · Усього: ${tellers.totaal}`,
                      `Groepen: ${gegroepeerdeStroom.totaalGroepen} · Aandacht: ${gefilterdeGroepLeden.length} · Totaal: ${tellers.totaal}`,
                    )
                  : t(
                      `Груп: ${gegroepeerdeStroom.totaalGroepen} · Подій: ${gefilterdeGroepLeden.length}`,
                      `Groepen: ${gegroepeerdeStroom.totaalGroepen} · Gebeurtenissen: ${gefilterdeGroepLeden.length}`,
                    )}
            </span>

            {!isAanraakScherm && isBreed && (
              <span className='puls-toets-hints' aria-hidden='true'>
                <kbd>↑↓</kbd> {t('вибір', 'keuze')} · <kbd>{t('Пробіл', 'Spatie')}</kbd> {t('докази', 'bewijs')} · <kbd>/</kbd> {t('пошук', 'zoeken')} · <kbd>E</kbd> {t('архів', 'archief')}
              </span>
            )}

            <div className='puls-voet-rechts'>
              <IcoonActieKnop
                className='puls-voet-link-knop'
                icoon={<Settings aria-hidden='true' />}
                label={t('Правила та налаштування сповіщень', 'Regels en voorkeuren')}
                zichtbareTekst={t('Налаштування', 'Instellingen')}
                data-qa-id='puls-open-regels'
                onClick={() => openFlexInstellingen('filter')}
              />
              <IcoonActieKnop
                className='puls-voet-link-knop'
                icoon={<CheckCheck aria-hidden='true' />}
                disabled={tellers.nieuw === 0}
                label={t('Позначити всі прочитаними', 'Alles als gelezen markeren')}
                zichtbareTekst={t('Прочитати всі', 'Alles lezen')}
                data-qa-id='puls-markeer-alle'
                onClick={onMarkAll}
              />
              <IcoonActieKnop
                className='puls-voet-register-knop'
                href={registerHref}
                icoon={<BookOpen aria-hidden='true' />}
                label={t('База всіх типів сповіщень', 'Register van alle meldingssoorten')}
                data-qa-id='puls-open-register'
              />
              {isCompactSchaal && (
                <button
                  type='button'
                  className='puls-voet-alle-knop'
                  data-qa-id='puls-voet-alle-knop'
                  onClick={() => wisselSchaal('breed')}
                >
                  <Maximize2 aria-hidden='true' />
                  <span>{t('Усі сповіщення', 'Alle meldingen')}</span>
                </button>
              )}
            </div>
          </div>
        </section>
      )}

      {modaalBijlage && (
        <MeldingBijlageSpeler
          lang={lang}
          bijlagen={modaalBijlage.gebeurtenis.bijlagen}
          actieveIndex={modaalBijlage.index}
          voorkeur={profiel.bijlageWeergave}
          modaal
          onSelectIndex={(idx) => setModaalBijlage((cur) => (cur ? { ...cur, index: idx } : null))}
          onSluiten={() => setModaalBijlage(null)}
          onToggleModaal={() => setModaalBijlage(null)}
        />
      )}

      {!onOpenInstellingen && lokaalInstellingenTab !== null && (
        <MeldingInstellingenVenster
          lang={lang}
          open
          initialTab={lokaalInstellingenTab}
          ruimte={ruimte}
          profiel={profiel}
          stroom={stroom}
          techTypen={techTypen}
          volledigePaginaHref={instellingenHref}
          onWerkProfielBij={(u, d) => onWerkProfielBij?.(u, d)}
          onSluiten={() => setLokaalInstellingenTab(null)}
        />
      )}
    </>
  );

  if (typeof document !== 'undefined' && document.body) {
    // Портал завжди монтується в document.body, щоб не зсувати шари сповіщень (Δ = 0px).
    return createPortal(portalLaag, document.body);
  }
  return portalLaag;
}
