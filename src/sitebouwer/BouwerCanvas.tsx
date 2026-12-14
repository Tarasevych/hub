// SITEBOUWER-008 (`SB-VNEXT-01`..`06`, `08`..`11`, `15`, `44`) — інтерактивне полотно конструктора:
// дворівнева ізоляція `BouwerIsolatieKader` (`1280px / 768px / 390px`, `--sb-schaal`), зовнішній Host Overlay
// `BouwerOverlegLaag` (8 маркерів, обертання, drag-and-push висоти розділу, хлібні крихти, мульти-виділення
// `Shift+Click` + `Marquee Drag`, 4 сітки у 2 режимах, лінійки X/Y + користувацькі напрямні, Smart Guides з `px`),
// повне ПКМ-меню `BouwerRechterMenu` із захистом останнього розділу, безфреймовий інлайн-редактор
// `BouwerInlineRijkTekst`, глобальні індикатори `Master` Шапки/Футера та адаптивна оболонка < 820px.
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent as RMouseEvent,
  type PointerEvent as RPointerEvent,
  type ReactNode,
} from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  Columns3,
  Copy,
  Globe,
  Grid,
  Layers,
  Lock,
  Monitor,
  Plus,
  Ruler,
  ShieldAlert,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Tablet,
  Trash2,
  Wand2,
} from 'lucide-react';
import WidgetZandbak from './WidgetZandbak';
import { BouwerRijkOnderdeel, SectieAchtergrondVideo } from './BouwerRijkeOnderdelen';
import BouwerIsolatieKader, { type IsolatieModus, type KaderAfmeting } from './BouwerIsolatieKader';
import BouwerOverlegLaag, {
  berekenAfstandIndicatoren,
  berekenProportioneleResize,
  berekenSmartGuidesMetCustom,
  type AfstandIndicator,
  type BroodkruimelPadItem,
  type CustomGuideLijn,
  type ElementOverlegRect,
  type MarqueeKader,
  type OverlegRasterMoment,
  type OverlegRasterSoort,
  type SectieOverlegRect,
} from './BouwerOverlegLaag';
import BouwerRechterMenu, { bepaalSectieVerwijderStaat, type RechterMenuStaat } from './BouwerRechterMenu';
import BouwerInlineRijkTekst, {
  sanitiseerInlineRijkHtml,
  type InlineRijkTekstResultaat,
  type SemantischeTekstTag,
} from './BouwerInlineRijkTekst';
import {
  normaliseerVerdeler,
  type ResizeGreep,
  type SectieVerdeler,
  type SmartGuideLijn,
} from '../../shared/sitebouwer-animaties';
import type { MerkSysteemTokens } from '../../shared/sitebouwer-merk';
import type { CmsCollectie, CmsItem } from '../../shared/sitebouwer-cms';
import type { AanbodKaartItem } from '../../shared/sitebouwer-aanbod-model';
import {
  maakId,
  sectieVoorApparaat,
  stijlVoorApparaat,
  zoekElement,
  type BouwerApparaat,
  type BouwerTaal,
  type ElementStijl,
  type SiteElement,
  type SitePagina,
  type SiteSectie,
  type SiteThemaTokens,
} from '../../shared/sitebouwer-model';
import {
  APPARAAT_BREEDTES,
  berekenAutoStapelVoorApparaat,
  bouwRoosterCssVoorSectie,
} from '../../shared/sitebouwer-rooster';
import {
  berekenMarqueeSelectie,
  berekenShiftKlikSelectie,
  groepeerElementen,
  kopieerElementStijlSnapshot,
  lijnElementenUit,
  ontgroepeerElement,
  plakElementStijlSnapshot,
  verdeelElementen,
  verwijderSectieMetBescherming,
  type ElementRechthoek,
  type ElementStijlSnapshot,
  type UitlijnAs,
  type VerdeelRichting,
} from '../../shared/sitebouwer-transacties';

export interface BouwerCanvasProps {
  taal: BouwerTaal;
  slug: string;
  thema: SiteThemaTokens;
  paginas: SitePagina[];
  actiefPagina: SitePagina;
  apparaat: BouwerApparaat;
  zoomPct: number;
  toonLeidraden: boolean;
  voorbeeldModus: boolean;
  geselecteerdSectieId: string | null;
  geselecteerdElementId: string | null;
  inlineEditId: string | null;
  onSelectPagina: (id: string) => void;
  onNieuwePagina: () => void;
  onChangeApparaat: (a: BouwerApparaat) => void;
  onSelectSectie: (id: string | null) => void;
  onSelectElement: (sectieId: string, elId: string) => void;
  onStartInlineEdit: (elId: string) => void;
  onCommitInlineEdit: (elId: string, tekst: string) => void;
  onUpdateElementStijl: (elId: string, patch: Partial<ElementStijl>) => void;
  onInsertSectieNa: (index: number) => void;
  onVerplaatsSectie: (sectieId: string, richting: -1 | 1) => void;
  onDupliceerSectie: (sectieId: string) => void;
  onVerwijderSectie: (sectieId: string) => void;
  onDupliceerElement: (elId: string) => void;
  onVerplaatsElement?: (sectieId: string, elId: string, doelElId: string) => void;
  onVerwijderElement: (elId: string) => void;
  // Необов’язкові vNext-розширення (повна зворотна сумісність)
  geselecteerdeElementIds?: string[];
  onSelectElementen?: (sectieId: string, elementIds: string[]) => void;
  onUpdateElement?: (elId: string, patch: Partial<SiteElement> & { stijlPatch?: Partial<ElementStijl> }) => void;
  onUpdateSectie?: (sectieId: string, patch: Partial<SiteSectie>) => void;
  onReplaceSecties?: (secties: SiteSectie[], label?: string) => void;
  stijlKlembord?: ElementStijlSnapshot | null;
  onKopieerStijl?: (el: SiteElement) => void;
  onPlakStijl?: (elId: string) => void;
  merkSysteem?: MerkSysteemTokens;
  isolatieModus?: IsolatieModus;
  onChangeIsolatieModus?: (modus: IsolatieModus) => void;
  rasterWeergave?: OverlegRasterSoort;
  onChangeRasterWeergave?: (soort: OverlegRasterSoort) => void;
  rasterTonenWanneer?: OverlegRasterMoment;
  onChangeRasterTonenWanneer?: (moment: OverlegRasterMoment) => void;
  toonLinialen?: boolean;
  onToggleLinialen?: () => void;
  onOpenInspecteur?: () => void;
  onOpenLagen?: () => void;
  cmsCollecties?: readonly CmsCollectie[];
  cmsItems?: readonly CmsItem[];
  aanbodItems?: readonly AanbodKaartItem[];
}

const RICHTLIJN_DREMPEL = 7;
const SMAL_SCHERM_DREMPEL_PX = 820;

const VERDELER_PADEN: Record<Exclude<SectieVerdeler['soort'], 'geen'>, string> = {
  golf: 'M0,48 C240,116 480,0 720,56 C960,112 1080,28 1200,52 L1200,120 L0,120 Z',
  schuin: 'M0,16 L1200,108 L1200,120 L0,120 Z',
  boog: 'M0,120 Q600,0 1200,120 Z',
  zigzag: 'M0,84 L120,36 L240,84 L360,36 L480,84 L600,36 L720,84 L840,36 L960,84 L1080,36 L1200,84 L1200,120 L0,120 Z',
};

/** Повертає ширину полотна у пікселях для вибраного брейкпоінта (`1280 / 768 / 390`). */
export function bepaalApparaatBreedtePx(apparaat: BouwerApparaat): number {
  return APPARAAT_BREEDTES[apparaat] ?? APPARAAT_BREEDTES.computer;
}

/** Визначає, чи працює студія у режимі вузького екрана (`< 820px`) без блокувальних вікон. */
export function isSmalSchermBreedte(breedtePx: number): boolean {
  return breedtePx > 0 && breedtePx < SMAL_SCHERM_DREMPEL_PX;
}

/** Формує підпис глобального розділу (`Master` Шапка / Футер) двома мовами. */
export function bepaalMasterSectieBadge(sectie: SiteSectie, taal: BouwerTaal): string | null {
  const uk = taal === 'uk';
  const isGlobaal = Boolean(sectie.isMaster || sectie.isGlobaal);
  if (sectie.semantiek === 'header') {
    return isGlobaal
      ? (uk ? 'Глобальна шапка · Master' : 'Globale kop · Master')
      : (uk ? 'Шапка сторінки' : 'Paginakop');
  }
  if (sectie.semantiek === 'footer') {
    return isGlobaal
      ? (uk ? 'Глобальний футер · Master' : 'Globale voettekst · Master')
      : (uk ? 'Нижній колонтитул' : 'Voettekst');
  }
  if (isGlobaal) {
    return uk ? 'Глобальний розділ · Master' : 'Globale sectie · Master';
  }
  return null;
}

function SectieVerdelerPreview({ verdeler }: { verdeler?: SectieVerdeler | boolean | null }) {
  if (!verdeler || typeof verdeler !== 'object') return null;
  const v = normaliseerVerdeler(verdeler);
  if (v.soort === 'geen') return null;
  return (
    <div className='sb-verdeler-preview' aria-hidden='true'>
      <svg
        viewBox='0 0 1200 120'
        preserveAspectRatio='none'
        style={{
          display: 'block',
          width: '100%',
          height: `${v.hoogtePx}px`,
          transform: v.omgekeerd ? 'scaleX(-1)' : undefined,
        }}
      >
        <path d={VERDELER_PADEN[v.soort]} fill={v.kleur} />
      </svg>
    </div>
  );
}

function kloonElementVoorKlembord(el: SiteElement): SiteElement {
  const kopie = JSON.parse(JSON.stringify(el)) as SiteElement;
  const hernummer = (node: SiteElement): SiteElement => ({
    ...node,
    id: maakId('el'),
    stijl: {
      ...node.stijl,
      x: node.stijl.x !== undefined ? node.stijl.x + 20 : undefined,
      y: node.stijl.y !== undefined ? node.stijl.y + 20 : undefined,
    },
    kinderen: node.kinderen?.map(hernummer),
  });
  return hernummer(kopie);
}

export default function BouwerCanvas({
  taal,
  slug,
  thema,
  paginas,
  actiefPagina,
  apparaat,
  zoomPct,
  toonLeidraden,
  voorbeeldModus,
  geselecteerdSectieId,
  geselecteerdElementId,
  inlineEditId,
  onSelectPagina,
  onNieuwePagina,
  onChangeApparaat,
  onSelectSectie,
  onSelectElement,
  onStartInlineEdit,
  onCommitInlineEdit,
  onUpdateElementStijl,
  onInsertSectieNa,
  onVerplaatsSectie,
  onDupliceerSectie,
  onVerwijderSectie,
  onDupliceerElement,
  onVerplaatsElement,
  onVerwijderElement,
  geselecteerdeElementIds,
  onSelectElementen,
  onUpdateElement,
  onUpdateSectie,
  onReplaceSecties,
  stijlKlembord,
  onKopieerStijl,
  onPlakStijl,
  merkSysteem,
  isolatieModus,
  onChangeIsolatieModus,
  rasterWeergave,
  onChangeRasterWeergave,
  rasterTonenWanneer,
  onChangeRasterTonenWanneer,
  toonLinialen,
  onToggleLinialen,
  onOpenInspecteur,
  onOpenLagen,
  cmsCollecties,
  cmsItems,
  aanbodItems,
}: BouwerCanvasProps) {
  const uk = taal === 'uk';
  const [pagMenuOpen, setPagMenuOpen] = useState(false);
  const [smartGidsen, setSmartGidsen] = useState<SmartGuideLijn[]>([]);
  const [afstandIndicatoren, setAfstandIndicatoren] = useState<AfstandIndicator[]>([]);
  const [dragPreview, setDragPreview] = useState<{
    elementId: string;
    x?: number;
    y?: number;
    w?: number;
    minHoogte?: number;
    rotatie?: number;
    afbeeldingModus?: ElementStijl['afbeeldingModus'];
    dropTargetId?: string;
  } | null>(null);
  const dragCommitRef = useRef<Partial<ElementStijl> | null>(null);
  const dropTargetRef = useRef<string | null>(null);
  const [isSlepenActief, setIsSlepenActief] = useState(false);

  // Мульти-виділення + Marquee Drag
  const [internSelectieIds, setInternSelectieIds] = useState<string[]>(() => (geselecteerdElementId ? [geselecteerdElementId] : []));
  const [marquee, setMarquee] = useState<MarqueeKader | null>(null);

  // Режими ізоляції, сіток, лінійок та користувацьких напрямних
  const [internIsolatieModus, setInternIsolatieModus] = useState<IsolatieModus>('container');
  const [internRaster, setInternRaster] = useState<OverlegRasterSoort>(toonLeidraden ? 'kolommen' : 'geen');
  const [internRasterMoment, setInternRasterMoment] = useState<OverlegRasterMoment>('altijd');
  const [internLinialen, setInternLinialen] = useState<boolean>(false);
  const [customLijnen, setCustomLijnen] = useState<CustomGuideLijn[]>([]);

  // Локальні буфери обміну, інлайн-форматування та сповіщення
  const [internStijlKlembord, setInternStijlKlembord] = useState<ElementStijlSnapshot | null>(null);
  const [internElementKlembord, setInternElementKlembord] = useState<SiteElement | null>(null);
  const [rijkHtmlMap, setRijkHtmlMap] = useState<Record<string, { html: string; tag?: SemantischeTekstTag }>>({});
  const [canvasMelding, setCanvasMelding] = useState<string | null>(null);

  // Розміри для синхронізації OverlegLaag + адаптивність < 820px
  const [kaderAfmeting, setKaderAfmeting] = useState<KaderAfmeting>({
    breedte: bepaalApparaatBreedtePx(apparaat),
    hoogte: 640,
    schaal: Math.max(0.35, zoomPct / 100),
    schaalFactor: 1,
  });
  const [shellBreedte, setShellBreedte] = useState<number>(1280);
  const [smalLade, setSmalLade] = useState<'geen' | 'lagen' | 'raster' | 'opties'>('geen');
  const [gemetenRects, setGemetenRects] = useState<{
    elementen: ElementOverlegRect[];
    sectieRect: SectieOverlegRect | null;
  }>({ elementen: [], sectieRect: null });

  const [ctxMenu, setCtxMenu] = useState<RechterMenuStaat | null>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const doekPortRef = useRef<HTMLDivElement>(null);

  const actieveIsolatieModus = isolatieModus ?? internIsolatieModus;
  const actieveRasterSoort: OverlegRasterSoort = rasterWeergave ?? (toonLeidraden && internRaster === 'geen' ? 'kolommen' : internRaster);
  const actieveRasterMoment = rasterTonenWanneer ?? internRasterMoment;
  const actieveLinialen = toonLinialen ?? internLinialen;
  const actieveStijlKopie = stijlKlembord ?? internStijlKlembord;
  const apparaatBreedte = bepaalApparaatBreedtePx(apparaat);
  const smalScherm = isSmalSchermBreedte(shellBreedte);

  // Синхронізація одиночного виділення із зовнішнім пропсом
  useEffect(() => {
    if (geselecteerdeElementIds) return;
    if (!geselecteerdElementId) {
      setInternSelectieIds([]);
    } else {
      setInternSelectieIds((prev) => (prev.includes(geselecteerdElementId) ? prev : [geselecteerdElementId]));
    }
  }, [geselecteerdElementId, geselecteerdeElementIds]);

  const actueleSelectieIds = geselecteerdeElementIds ?? internSelectieIds;

  const zetSelectieIds = useCallback((sectieId: string, ids: string[]) => {
    const uniek = Array.from(new Set(ids.filter(Boolean)));
    if (!geselecteerdeElementIds) {
      setInternSelectieIds(uniek);
    }
    onSelectElementen?.(sectieId, uniek);
    if (uniek.length > 0) {
      onSelectElement(sectieId, uniek[uniek.length - 1]);
    } else {
      onSelectSectie(sectieId);
    }
  }, [geselecteerdeElementIds, onSelectElementen, onSelectElement, onSelectSectie]);

  // Відстеження ширини оболонки для адаптивності < 820px
  useEffect(() => {
    const el = frameRef.current;
    if (!el) return;
    const updateBreedte = () => {
      const w = Math.round(el.getBoundingClientRect().width || el.clientWidth || 1280);
      if (w > 0) setShellBreedte(w);
    };
    updateBreedte();
    if (typeof ResizeObserver !== 'function') return;
    const ro = new ResizeObserver(updateBreedte);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Закриття контекстного меню при кліку поза ним
  useEffect(() => {
    if (!ctxMenu) return;
    const sluit = () => setCtxMenu(null);
    window.addEventListener('click', sluit);
    return () => window.removeEventListener('click', sluit);
  }, [ctxMenu]);

  // Автоматичне вимірювання DOM-прямокутників для зовнішнього Host Overlay
  const meetOverlayRects = useCallback(() => {
    const root = doekPortRef.current;
    if (!root || typeof root.querySelectorAll !== 'function') return;
    const rootBox = root.getBoundingClientRect();
    const schaal = Math.max(0.35, zoomPct / 100);
    const rects: ElementOverlegRect[] = [];

    const nodes = root.querySelectorAll('[data-sb-element]');
    nodes.forEach((node) => {
      const htmlNode = node as HTMLElement;
      const elId = htmlNode.dataset.sbElement;
      if (!elId) return;
      const secNode = htmlNode.closest('[data-sb-sectie]') as HTMLElement | null;
      const secId = secNode?.dataset.sbSectie || geselecteerdSectieId || '';
      const gevonden = zoekElement(actiefPagina.secties, elId);
      if (!gevonden) return;
      const box = htmlNode.getBoundingClientRect();
      const live = dragPreview?.elementId === elId ? dragPreview : null;
      rects.push({
        id: elId,
        sectieId: secId || gevonden.sectie.id,
        naam: gevonden.element.naam || gevonden.element.soort,
        soort: gevonden.element.soort,
        x: live?.x ?? Math.round((box.left - rootBox.left) / schaal),
        y: live?.y ?? Math.round((box.top - rootBox.top) / schaal),
        w: live?.w ?? Math.max(24, Math.round(box.width / schaal)),
        h: live?.minHoogte ?? Math.max(20, Math.round(box.height / schaal)),
        rotatie: live?.rotatie ?? gevonden.element.stijl.rotatie,
        vergrendeld: gevonden.element.vergrendeld,
        isGroep: gevonden.element.soort === 'container' && Boolean(gevonden.element.kinderen?.length),
      });
    });

    let secRect: SectieOverlegRect | null = null;
    if (geselecteerdSectieId) {
      const sec = actiefPagina.secties.find((s) => s.id === geselecteerdSectieId);
      const secNode = root.querySelector(`[data-sb-sectie="${geselecteerdSectieId}"]`) as HTMLElement | null;
      if (sec && secNode) {
        const box = secNode.getBoundingClientRect();
        secRect = {
          id: sec.id,
          naam: sec.naam,
          y: Math.round((box.top - rootBox.top) / schaal),
          h: Math.max(60, Math.round(box.height / schaal)),
          minHoogtePx: sec.minHoogtePx,
          isMaster: Boolean(sec.isMaster || sec.isGlobaal),
        };
      }
    }

    setGemetenRects({ elementen: rects, sectieRect: secRect });
  }, [actiefPagina.secties, dragPreview, geselecteerdSectieId, zoomPct]);

  useEffect(() => {
    meetOverlayRects();
  }, [meetOverlayRects, apparaat, kaderAfmeting]);

  // Гарячі клавіші полотна (Alt+Shift+C копіювати стиль, Alt+Shift+V вставити стиль, Ctrl+C/X/V/D)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (voorbeeldModus || inlineEditId) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) {
        return;
      }
      const key = e.key.toLowerCase();
      if (e.altKey && e.shiftKey && key === 'c' && geselecteerdElementId) {
        e.preventDefault();
        const f = zoekElement(actiefPagina.secties, geselecteerdElementId);
        if (f) {
          const snap = kopieerElementStijlSnapshot(f.element);
          setInternStijlKlembord(snap);
          onKopieerStijl?.(f.element);
          setCanvasMelding(uk ? 'Стиль елемента скопійовано (Alt+Shift+C).' : 'Elementstijl gekopieerd (Alt+Shift+C).');
        }
      } else if (e.altKey && e.shiftKey && key === 'v' && geselecteerdElementId && actieveStijlKopie) {
        e.preventDefault();
        const f = zoekElement(actiefPagina.secties, geselecteerdElementId);
        if (f) {
          const geplakt = plakElementStijlSnapshot(f.element, actieveStijlKopie);
          onUpdateElementStijl(f.element.id, geplakt.stijl);
          onPlakStijl?.(f.element.id);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [actiefPagina.secties, actieveStijlKopie, geselecteerdElementId, inlineEditId, onKopieerStijl, onPlakStijl, onUpdateElementStijl, uk, voorbeeldModus]);

  const roosterCss = useMemo(
    () => actiefPagina.secties
      .map((s) => bouwRoosterCssVoorSectie(s, `[data-sb-sectie="${s.id.replace(/[^a-zA-Z0-9_-]/g, '')}"] .sb-sectie-inner`))
      .join('\n'),
    [actiefPagina.secties],
  );

  const actieveSectie = useMemo(
    () => actiefPagina.secties.find((s) => s.id === geselecteerdSectieId) ?? actiefPagina.secties[0] ?? null,
    [actiefPagina.secties, geselecteerdSectieId],
  );

  // Виконання безпечних групових операцій над секціями
  const pasSectiesToe = (nieuweSecties: SiteSectie[], label?: string) => {
    if (onReplaceSecties) {
      onReplaceSecties(nieuweSecties, label);
      return;
    }
    // Зворотна сумісність: оновлюємо окремі змінені секції/елементи, якщо onReplaceSecties не переданий
    for (let i = 0; i < nieuweSecties.length; i += 1) {
      const ns = nieuweSecties[i];
      onUpdateSectie?.(ns.id, ns);
    }
  };

  const handleVerwijderSectieVeilig = (sectieId: string) => {
    const res = verwijderSectieMetBescherming(actiefPagina.secties, sectieId);
    if (!res.ok) {
      setCanvasMelding(res.melding[taal]);
      return;
    }
    setCanvasMelding(null);
    onVerwijderSectie(sectieId);
  };

  const handleAutoStapel = (doelApparaat: 'tablet' | 'telefoon') => {
    const doel = actieveSectie;
    if (!doel) return;
    const gestapeld = berekenAutoStapelVoorApparaat(doel, doelApparaat);
    const volgendeSecties = actiefPagina.secties.map((s) => (s.id === doel.id ? gestapeld : s));
    if (onReplaceSecties) {
      onReplaceSecties(volgendeSecties, uk ? 'Авто-стек макета' : 'Auto-stapel');
    } else if (onUpdateSectie) {
      onUpdateSectie(doel.id, gestapeld);
    } else {
      for (const kind of gestapeld.kinderen) {
        if (kind.stijl.rooster) {
          onUpdateElementStijl(kind.id, { rooster: kind.stijl.rooster });
        }
      }
    }
    setCanvasMelding(
      uk
        ? `Авто-стек застосовано для «${doel.naam}» (${APPARAAT_BREEDTES[doelApparaat]}px).`
        : `Auto-stapel toegepast voor «${doel.naam}» (${APPARAAT_BREEDTES[doelApparaat]}px).`,
    );
  };

  const handleGroepeer = () => {
    if (!actieveSectie || actueleSelectieIds.length < 2) return;
    const res = groepeerElementen(actiefPagina.secties, actueleSelectieIds, uk ? 'Група' : 'Groep');
    if (res.ok && res.groepId) {
      pasSectiesToe(res.secties, uk ? 'Групування елементів' : 'Elementen groeperen');
      zetSelectieIds(actieveSectie.id, [res.groepId]);
    }
  };

  const handleOntgroepeer = (containerId: string) => {
    const res = ontgroepeerElement(actiefPagina.secties, containerId);
    if (res.ok) {
      pasSectiesToe(res.secties, uk ? 'Розгрупування' : 'Degroeperen');
      if (actieveSectie) zetSelectieIds(actieveSectie.id, res.vrijgegevenIds);
    }
  };

  const bouwRechthoekenVoorActie = (): ElementRechthoek[] => {
    const uit: ElementRechthoek[] = [];
    for (const id of actueleSelectieIds) {
      const gemeten = gemetenRects.elementen.find((r) => r.id === id);
      if (gemeten) {
        uit.push({ id: gemeten.id, x: gemeten.x, y: gemeten.y, w: gemeten.w, h: gemeten.h, vergrendeld: gemeten.vergrendeld });
        continue;
      }
      const f = zoekElement(actiefPagina.secties, id);
      if (f) {
        uit.push({
          id: f.element.id,
          x: f.element.stijl.x ?? 24,
          y: f.element.stijl.y ?? 24,
          w: f.element.stijl.w ?? 240,
          h: f.element.stijl.minHoogte ?? 64,
          vergrendeld: f.element.vergrendeld,
        });
      }
    }
    return uit;
  };

  const handleUitlijn = (as: UitlijnAs) => {
    const rects = bouwRechthoekenVoorActie();
    if (rects.length < 2) return;
    const bijgewerkt = lijnElementenUit(rects, as);
    for (const r of bijgewerkt) {
      onUpdateElementStijl(r.id, { x: Math.round(r.x), y: Math.round(r.y) });
    }
  };

  const handleVerdeel = (richting: VerdeelRichting) => {
    const rects = bouwRechthoekenVoorActie();
    if (rects.length < 3) return;
    const bijgewerkt = verdeelElementen(rects, richting);
    for (const r of bijgewerkt) {
      onUpdateElementStijl(r.id, { x: Math.round(r.x), y: Math.round(r.y) });
    }
  };

  const handleKopieerStijl = (elId: string) => {
    const f = zoekElement(actiefPagina.secties, elId);
    if (!f) return;
    const snap = kopieerElementStijlSnapshot(f.element);
    setInternStijlKlembord(snap);
    onKopieerStijl?.(f.element);
  };

  const handlePlakStijl = (elId: string) => {
    if (!actieveStijlKopie) return;
    const f = zoekElement(actiefPagina.secties, elId);
    if (!f) return;
    const res = plakElementStijlSnapshot(f.element, actieveStijlKopie);
    onUpdateElementStijl(elId, res.stijl);
    onPlakStijl?.(elId);
  };

  const handleKopieerElement = (elId: string) => {
    const f = zoekElement(actiefPagina.secties, elId);
    if (f) setInternElementKlembord(kloonElementVoorKlembord(f.element));
  };

  const handleKnipElement = (elId: string) => {
    handleKopieerElement(elId);
    onVerwijderElement(elId);
  };

  const handlePlakElement = (sectieId: string) => {
    if (!internElementKlembord) return;
    const nieuw = kloonElementVoorKlembord(internElementKlembord);
    const volgende = actiefPagina.secties.map((s) =>
      s.id === sectieId ? { ...s, kinderen: [...s.kinderen, nieuw] } : s,
    );
    pasSectiesToe(volgende, uk ? 'Вставити елемент' : 'Element plakken');
    zetSelectieIds(sectieId, [nieuw.id]);
  };

  const handleLaagVolgorde = (sectieId: string, elId: string, richting: 1 | -1) => {
    const f = zoekElement(actiefPagina.secties, elId);
    if (!f) return;
    const huidigZ = f.element.stijl.z ?? 1;
    const nieuwZ = Math.max(0, huidigZ + richting);
    onUpdateElementStijl(elId, { z: nieuwZ });

    const sec = actiefPagina.secties.find((s) => s.id === sectieId);
    if (sec && onReplaceSecties) {
      const idx = sec.kinderen.findIndex((k) => k.id === elId);
      const doelIdx = idx + richting;
      if (idx >= 0 && doelIdx >= 0 && doelIdx < sec.kinderen.length) {
        const kopie = [...sec.kinderen];
        const [item] = kopie.splice(idx, 1);
        kopie.splice(doelIdx, 0, { ...item, stijl: { ...item.stijl, z: nieuwZ } });
        onReplaceSecties(
          actiefPagina.secties.map((s) => (s.id === sectieId ? { ...s, kinderen: kopie } : s)),
          richting > 0 ? (uk ? 'Шар уперед' : 'Laag naar voren') : (uk ? 'Шар назад' : 'Laag naar achteren'),
        );
      }
    }
  };

  const handleToggleVastzetten = (elId: string) => {
    const f = zoekElement(actiefPagina.secties, elId);
    if (!f) return;
    onUpdateElementStijl(elId, { vastgezet: f.element.stijl.vastgezet ? false : 'boven' });
  };

  const startVrijSlepen = (ev: RPointerEvent, sectie: SiteSectie, el: SiteElement, actie: 'sleep' | ResizeGreep) => {
    if (voorbeeldModus || el.vergrendeld || inlineEditId === el.id) return;
    if (actie === 'sleep' && ev.button !== 0) return;
    ev.stopPropagation();
    const target = ev.currentTarget as HTMLElement;
    try { target.setPointerCapture(ev.pointerId); } catch { /* тестове середовище */ }

    const startX = ev.clientX;
    const startY = ev.clientY;
    const schaal = Math.max(0.35, zoomPct / 100);
    const origX = el.stijl.x ?? 24;
    const origY = el.stijl.y ?? 24;
    const origW = el.stijl.w ?? 260;
    const origH = el.stijl.minHoogte ?? 64;
    dragCommitRef.current = null;
    dropTargetRef.current = null;
    setIsSlepenActief(true);

    const anderenRects: ElementOverlegRect[] = sectie.kinderen
      .filter((o) => o.id !== el.id)
      .map((o) => {
        const gemeten = gemetenRects.elementen.find((g) => g.id === o.id);
        return gemeten ?? {
          id: o.id,
          sectieId: sectie.id,
          naam: o.naam || o.soort,
          soort: o.soort,
          x: o.stijl.x ?? 24,
          y: o.stijl.y ?? 24,
          w: o.stijl.w ?? 260,
          h: o.stijl.minHoogte ?? 64,
        };
      });

    const onMove = (m: PointerEvent) => {
      const dx = (m.clientX - startX) / schaal;
      const dy = (m.clientY - startY) / schaal;
      if (Math.abs(dx) < 3 && Math.abs(dy) < 3 && !dragCommitRef.current && !dropTargetRef.current) return;

      if (actie === 'sleep' && sectie.indeling === 'vrij') {
        const gids = berekenSmartGuidesMetCustom(
          { id: el.id, x: Math.max(0, origX + dx), y: Math.max(0, origY + dy), w: origW, h: origH },
          anderenRects,
          customLijnen,
          RICHTLIJN_DREMPEL,
          apparaatBreedte,
        );
        setSmartGidsen(gids.lijnen);
        setAfstandIndicatoren(
          berekenAfstandIndicatoren(
            { id: el.id, x: gids.x, y: gids.y, w: origW, h: origH },
            anderenRects,
            apparaatBreedte,
            kaderAfmeting.hoogte,
          ),
        );
        dragCommitRef.current = { x: gids.x, y: gids.y };
        setDragPreview({ elementId: el.id, x: gids.x, y: gids.y });
      } else if (actie === 'sleep') {
        const onder = typeof document !== 'undefined' && typeof document.elementsFromPoint === 'function'
          ? document.elementsFromPoint(m.clientX, m.clientY)
          : [];
        const doelNode = onder.find((n) => {
          const id = (n as HTMLElement).dataset?.sbElement;
          return id && id !== el.id && sectie.kinderen.some((k) => k.id === id);
        }) as HTMLElement | undefined;
        const doelId = doelNode?.dataset?.sbElement ?? undefined;
        dropTargetRef.current = doelId ?? null;
        setDragPreview({ elementId: el.id, dropTargetId: doelId });
      } else {
        const res = berekenProportioneleResize(
          { id: el.id, x: origX, y: origY, w: origW, h: origH },
          actie,
          dx,
          dy,
          {
            minW: 48,
            minH: 28,
            maxW: Math.max(400, apparaatBreedte),
            maxH: 1800,
            isAfbeelding: el.soort === 'afbeelding',
            behoudVerhouding: el.soort === 'afbeelding' || m.shiftKey,
          },
        );
        const patch: Partial<ElementStijl> = { w: res.w, minHoogte: res.h };
        if (sectie.indeling === 'vrij') {
          patch.x = res.x;
          patch.y = res.y;
        }
        if (res.afbeeldingModus) {
          patch.afbeeldingModus = res.afbeeldingModus;
        }
        dragCommitRef.current = patch;
        setDragPreview({ elementId: el.id, ...patch });
      }
    };

    const onEnd = () => {
      setIsSlepenActief(false);
      setSmartGidsen([]);
      setAfstandIndicatoren([]);
      setDragPreview(null);
      if (dragCommitRef.current) {
        onUpdateElementStijl(el.id, dragCommitRef.current);
        dragCommitRef.current = null;
      } else if (dropTargetRef.current && onVerplaatsElement) {
        onVerplaatsElement(sectie.id, el.id, dropTargetRef.current);
      }
      dropTargetRef.current = null;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onEnd);
      window.removeEventListener('pointercancel', onEnd);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onEnd);
    window.addEventListener('pointercancel', onEnd);
  };

  // Прямокутне протягування (Marquee Drag) на порожній ділянці полотна
  const startMarqueeDrag = (ev: RPointerEvent, sectie: SiteSectie) => {
    if (voorbeeldModus || ev.button !== 0 || inlineEditId) return;
    const port = doekPortRef.current;
    if (!port) return;
    const portBox = port.getBoundingClientRect();
    const schaal = Math.max(0.35, zoomPct / 100);
    const startX = (ev.clientX - portBox.left) / schaal;
    const startY = (ev.clientY - portBox.top) / schaal;
    const shiftWas = ev.shiftKey;
    const basisSelectie = [...actueleSelectieIds];
    let verplaatst = false;

    const sectieElementRects: ElementRechthoek[] = sectie.kinderen.map((k) => {
      const g = gemetenRects.elementen.find((r) => r.id === k.id);
      return g
        ? { id: g.id, x: g.x, y: g.y, w: g.w, h: g.h, vergrendeld: g.vergrendeld }
        : {
            id: k.id,
            x: k.stijl.x ?? 24,
            y: k.stijl.y ?? 24,
            w: k.stijl.w ?? 240,
            h: k.stijl.minHoogte ?? 64,
            vergrendeld: k.vergrendeld,
          };
    });

    const onMove = (m: PointerEvent) => {
      const curX = (m.clientX - portBox.left) / schaal;
      const curY = (m.clientY - portBox.top) / schaal;
      const w = curX - startX;
      const h = curY - startY;
      if (!verplaatst && Math.abs(w) < 6 && Math.abs(h) < 6) return;
      verplaatst = true;
      const kader = { x: startX, y: startY, w, h };
      setMarquee(kader);
      const geraakt = berekenMarqueeSelectie(kader, sectieElementRects, {
        negeerVergrendeld: true,
        shiftIngedrukt: shiftWas,
        bestaandeSelectie: basisSelectie,
      });
      if (geraakt.length > 0) {
        zetSelectieIds(sectie.id, geraakt);
      }
    };

    const onEnd = () => {
      setMarquee(null);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onEnd);
      window.removeEventListener('pointercancel', onEnd);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onEnd);
    window.addEventListener('pointercancel', onEnd);
  };

  const commitRijkTekst = (el: SiteElement, res: InlineRijkTekstResultaat) => {
    const isPuur = res.html === res.tekst || !/<[a-z]+[\s>]/i.test(res.html);
    if (!isPuur) {
      setRijkHtmlMap((prev) => ({
        ...prev,
        [el.id]: { html: sanitiseerInlineRijkHtml(res.html), tag: res.semantischeTag },
      }));
    } else {
      setRijkHtmlMap((prev) => {
        if (!prev[el.id]) return prev;
        const kopie = { ...prev };
        delete kopie[el.id];
        return kopie;
      });
    }

    if (onUpdateElement) {
      onUpdateElement(el.id, {
        tekst: res.tekst,
        ...(res.niveau !== undefined ? { niveau: res.niveau } : {}),
        ...(res.actie ? { actie: res.actie } : {}),
        stijlPatch: res.stijlPatch,
      });
    } else {
      onCommitInlineEdit(el.id, res.tekst);
      onUpdateElementStijl(el.id, res.stijlPatch);
    }
    if (inlineEditId === el.id) {
      onCommitInlineEdit(el.id, res.tekst);
    }
  };

  const renderElement = (sectie: SiteSectie, el: SiteElement): ReactNode => {
    const liveDrag = dragPreview?.elementId === el.id ? dragPreview : null;
    const baseS = stijlVoorApparaat(el.stijl, apparaat);
    const s = liveDrag ? { ...baseS, ...liveDrag } : baseS;
    const verborgen = el.stijl.verborgenOp?.includes(apparaat);
    const geselecteerd = !voorbeeldModus && actueleSelectieIds.includes(el.id);
    const isDropDoel = dragPreview?.dropTargetId === el.id;
    const isVrij = sectie.indeling === 'vrij';

    const schaduwTekstCss = s.tekstSchaduw === 'zacht'
      ? '0 2px 6px rgba(15,23,42,.24)'
      : s.tekstSchaduw === 'sterk'
        ? '0 4px 14px rgba(15,23,42,.42)'
        : s.tekstSchaduw && s.tekstSchaduw !== 'geen'
          ? s.tekstSchaduw
          : undefined;

    const stijlBox: CSSProperties = {
      background: s.verloop || s.achtergrond,
      color: s.tekstKleur,
      border: s.randKleur || s.randDiktePx !== undefined ? `${s.randDiktePx ?? 1}px solid ${s.randKleur || 'currentColor'}` : undefined,
      borderRadius: s.straalPx !== undefined ? `${s.straalPx}px` : undefined,
      padding: s.paddingPx !== undefined ? `${s.paddingPx}px` : undefined,
      marginTop: s.marginBovenPx !== undefined ? `${s.marginBovenPx}px` : undefined,
      marginBottom: s.marginOnderPx !== undefined ? `${s.marginOnderPx}px` : undefined,
      minWidth: s.minBreedtePx !== undefined ? `${s.minBreedtePx}px` : 0,
      maxWidth: s.maxBreedtePx !== undefined ? `${s.maxBreedtePx}px` : '100%',
      fontFamily: s.lettertype,
      fontSize: s.groottePx !== undefined ? `${s.groottePx}px` : undefined,
      fontWeight: s.gewicht,
      lineHeight: s.regelhoogte,
      letterSpacing: s.letterAfstandPx !== undefined ? `${s.letterAfstandPx}px` : undefined,
      textTransform: s.tekstTransform,
      textShadow: schaduwTekstCss,
      WebkitTextStroke: s.tekstOmtrek || undefined,
      textAlign: s.tekstUitlijning,
      minHeight: s.minHoogte !== undefined ? `${s.minHoogte}px` : undefined,
      opacity: verborgen ? 0.35 : s.doorzichtigheid,
      backdropFilter: s.achtergrondBlurPx ? `blur(${s.achtergrondBlurPx}px)` : undefined,
      transform: s.rotatie ? `rotate(${s.rotatie}deg)` : undefined,
      boxShadow: s.schaduw === 'zacht' ? '0 8px 22px rgba(15,23,42,.1)' : s.schaduw === 'sterk' ? '0 16px 38px rgba(15,23,42,.2)' : undefined,
      ...(isVrij ? {
        position: 'absolute',
        left: `${s.x ?? 24}px`,
        top: `${s.y ?? 24}px`,
        width: s.w ? `${s.w}px` : undefined,
        maxWidth: '100%',
        ...(s.hoogte ? { height: s.hoogte } : s.h !== undefined ? { height: `${Math.max(20, Math.min(2000, Math.round(s.h)))}px` } : el.soort === 'afbeelding' && s.w !== undefined && s.minHoogte !== undefined ? { height: `${Math.max(20, Math.min(2000, Math.round(s.minHoogte)))}px` } : {}),
        zIndex: s.z ?? 1,
      } : {
        position: s.vastgezet ? 'sticky' : 'relative',
        ...(s.vastgezet === 'onder' ? { bottom: 0 } : s.vastgezet ? { top: 0 } : {}),
        ...(s.w !== undefined ? { width: `${Math.max(24, Math.min(1280, Math.round(s.w)))}px`, maxWidth: '100%' } : {}),
        ...(s.hoogte ? { height: s.hoogte } : s.h !== undefined ? { height: `${Math.max(20, Math.min(2000, Math.round(s.h)))}px` } : el.soort === 'afbeelding' && s.w !== undefined && s.minHoogte !== undefined ? { height: `${Math.max(20, Math.min(2000, Math.round(s.minHoogte)))}px` } : {}),
        ...(s.z !== undefined ? { zIndex: s.z } : {}),
      }),
    };

    const isInline = inlineEditId === el.id;
    const rijk = rijkHtmlMap[el.id];

    let inhoud: ReactNode = null;
    if (isInline) {
      inhoud = (
        <BouwerInlineRijkTekst
          taal={taal}
          element={el}
          thema={thema}
          merkSysteem={merkSysteem}
          beginHtml={rijk?.html}
          beginTag={rijk?.tag}
          onCommit={(res) => commitRijkTekst(el, res)}
          onAnnuleer={() => onCommitInlineEdit(el.id, el.tekst || '')}
        />
      );
    } else if (rijk?.html && (el.soort === 'kop' || el.soort === 'tekst' || el.soort === 'vorm')) {
      const Tag = rijk.tag ?? (el.soort === 'kop' ? (`h${Math.min(6, Math.max(1, el.niveau ?? 2))}` as SemantischeTekstTag) : 'div');
      inhoud = (
        <Tag
          className='sb-tekst-veilig'
          style={{ margin: 0, fontFamily: s.lettertype || (el.soort === 'kop' ? thema.kopLettertype : undefined) }}
          dangerouslySetInnerHTML={{ __html: sanitiseerInlineRijkHtml(rijk.html) }}
        />
      );
    } else if (el.soort === 'kop') {
      const Tag = (`h${Math.min(6, Math.max(1, el.niveau ?? 2))}`) as 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6';
      inhoud = <Tag className='sb-tekst-veilig' style={{ margin: 0, fontFamily: s.lettertype || thema.kopLettertype }}>{el.tekst}</Tag>;
    } else if (el.soort === 'tekst') {
      inhoud = <p className='sb-tekst-veilig' style={{ margin: 0 }}>{el.tekst}</p>;
    } else if (el.soort === 'knop') {
      inhoud = <span className='sb-canvas-knop-inner'>{el.tekst}</span>;
    } else if (el.soort === 'vorm') {
      inhoud = <span style={{ display: 'inline-block' }}>{el.tekst}</span>;
    } else if (el.soort === 'kaart') {
      inhoud = (
        <div className='sb-canvas-kaart'>
          {el.aanbodSlug && (
            <span className='sb-domein-badge'>
              {uk ? 'Вітрина' : 'Aanbod'}: {el.aanbodSlug}
            </span>
          )}
          <strong>{el.tekst}</strong>
          {el.subtekst && <span>{el.subtekst}</span>}
        </div>
      );
    } else if (el.soort === 'formulier') {
      inhoud = (
        <div className='sb-canvas-form'>
          <strong>{el.tekst}</strong>
          {(el.velden || []).map((v) => (
            <div key={v.id} className='sb-canvas-form-veld'>
              <span>{v.label}</span>
              <div className='sb-canvas-form-vak' />
            </div>
          ))}
          <span className='sb-canvas-form-submit'>{el.subtekst || (uk ? 'Надіслати' : 'Verzenden')}</span>
        </div>
      );
    } else if (el.soort === 'container') {
      inhoud = (
        <div className='sb-canvas-container' style={{ gap: `${s.gapPx ?? 12}px` }}>
          {(el.kinderen || []).map((k) => renderElement(sectie, k))}
        </div>
      );
    } else if (el.soort === 'widget-zandbak' && el.zandbak) {
      inhoud = (
        <WidgetZandbak
          id={el.id}
          titel={el.naam || 'Widget'}
          html={el.zandbak.html}
          css={el.zandbak.css}
          js={el.zandbak.js}
          startHoogte={el.zandbak.hoogtePx}
        />
      );
    } else if ([
      'afbeelding', 'vorm', 'icoon', 'verdeler', 'diashow', 'tabs', 'accordeon',
      'galerij', 'repeater', 'menu', 'zoekbalk', 'video', 'audio', 'lottie',
      'kaart-osm', 'sociaal', 'blog-lijst', 'aanbod', 'boeking',
    ].includes(el.soort)) {
      inhoud = (
        <BouwerRijkOnderdeel
          element={el}
          stijl={s}
          apparaat={apparaat}
          taal={taal}
          thema={thema}
          paginas={paginas}
          cmsCollecties={cmsCollecties}
          cmsItems={cmsItems}
          aanbodItems={aanbodItems}
          renderKind={(kind) => renderElement(sectie, kind)}
        />
      );
    } else {
      inhoud = (
        <div className='sb-canvas-kaart'>
          <span className='sb-domein-badge'>{el.soort}</span>
          <strong>{el.naam || el.tekst || el.soort}</strong>
          {el.subtekst && <span>{el.subtekst}</span>}
        </div>
      );
    }

    return (
      <div
        key={el.id}
        data-sb-element={el.id}
        dir={s.schriftRichting}
        className={`sb-el sb-rooster-item ${geselecteerd ? 'is-geselecteerd' : ''} ${isVrij ? 'is-vrij' : ''} ${isDropDoel ? 'is-drop-doel' : ''} ${s.vastgezet ? 'is-vastgezet' : ''}`}
        style={stijlBox}
        onClick={(e) => {
          if (voorbeeldModus) return;
          e.stopPropagation();
          if (e.shiftKey) {
            const next = berekenShiftKlikSelectie(actueleSelectieIds, el.id, true);
            zetSelectieIds(sectie.id, next);
          } else {
            zetSelectieIds(sectie.id, [el.id]);
          }
        }}
        onDoubleClick={(e) => {
          if (voorbeeldModus) return;
          e.stopPropagation();
          zetSelectieIds(sectie.id, [el.id]);
          if (['kop', 'tekst', 'knop', 'kaart', 'vorm'].includes(el.soort)) onStartInlineEdit(el.id);
        }}
        onContextMenu={(e: RMouseEvent) => {
          if (voorbeeldModus) return;
          e.preventDefault();
          e.stopPropagation();
          if (!actueleSelectieIds.includes(el.id)) {
            zetSelectieIds(sectie.id, [el.id]);
          }
          const rect = frameRef.current?.getBoundingClientRect();
          setCtxMenu({
            x: rect ? e.clientX - rect.left : 40,
            y: rect ? e.clientY - rect.top : 40,
            sectieId: sectie.id,
            elementId: el.id,
          });
        }}
        onPointerDown={(e) => startVrijSlepen(e, sectie, el, 'sleep')}
      >
        {geselecteerd && (
          <span className='sb-el-badge'>
            {el.naam || el.soort}
            {s.vastgezet ? ` · ${uk ? 'Закріплено' : 'Vast'}` : ''}
          </span>
        )}
        {inhoud}
      </div>
    );
  };

  // Резервні координати елементів для SSR або початкового рендеру до вимірювання DOM
  const overlegElementRects: ElementOverlegRect[] = useMemo(() => {
    if (gemetenRects.elementen.length > 0) return gemetenRects.elementen;
    const uit: ElementOverlegRect[] = [];
    for (const sec of actiefPagina.secties) {
      for (let i = 0; i < sec.kinderen.length; i += 1) {
        const el = sec.kinderen[i];
        const live = dragPreview?.elementId === el.id ? dragPreview : null;
        uit.push({
          id: el.id,
          sectieId: sec.id,
          naam: el.naam || el.soort,
          soort: el.soort,
          x: live?.x ?? el.stijl.x ?? 24 + (i % 3) * 240,
          y: live?.y ?? el.stijl.y ?? 24 + Math.floor(i / 3) * 90,
          w: live?.w ?? el.stijl.w ?? 220,
          h: live?.minHoogte ?? el.stijl.minHoogte ?? 64,
          rotatie: live?.rotatie ?? el.stijl.rotatie,
          vergrendeld: el.vergrendeld,
          isGroep: el.soort === 'container' && Boolean(el.kinderen?.length),
        });
      }
    }
    return uit;
  }, [actiefPagina.secties, dragPreview, gemetenRects.elementen]);

  const overlegSectieRect: SectieOverlegRect | null = useMemo(() => {
    if (gemetenRects.sectieRect) return gemetenRects.sectieRect;
    if (!geselecteerdSectieId) return null;
    const sec = actiefPagina.secties.find((s) => s.id === geselecteerdSectieId);
    if (!sec) return null;
    return {
      id: sec.id,
      naam: sec.naam,
      y: 0,
      h: sec.minHoogtePx,
      minHoogtePx: sec.minHoogtePx,
      isMaster: Boolean(sec.isMaster || sec.isGlobaal),
    };
  }, [actiefPagina.secties, gemetenRects.sectieRect, geselecteerdSectieId]);

  const ctxElement = ctxMenu?.elementId ? (zoekElement(actiefPagina.secties, ctxMenu.elementId)?.element ?? null) : null;
  const ctxSectie = ctxMenu ? (actiefPagina.secties.find((s) => s.id === ctxMenu.sectieId) ?? null) : null;

  return (
    <div
      className={`sb-canvas-gebied ${smalScherm ? 'is-smal-scherm' : ''}`}
      ref={frameRef}
      data-sb-smal-scherm={smalScherm ? '1' : '0'}
      onClick={() => {
        onSelectSectie(null);
        setInternSelectieIds([]);
        setPagMenuOpen(false);
        setCtxMenu(null);
      }}
    >
      {/* Шапка браузерної рамки з 3 брейкпоінтами, авто-стеком, оверлеями та ізоляцією */}
      <div className='sb-browser-balk' onClick={(e) => e.stopPropagation()}>
        <div className='sb-browser-pagwrap'>
          <button type='button' className='sb-browser-pagbtn' onClick={() => setPagMenuOpen((v) => !v)}>
            <span>{actiefPagina.titel}</span>
            <ChevronDown size={14} />
          </button>
          {pagMenuOpen && (
            <div className='sb-browser-pagmenu' role='menu'>
              {paginas.map((p) => (
                <button
                  key={p.id}
                  type='button'
                  role='menuitem'
                  className={p.id === actiefPagina.id ? 'is-actief' : ''}
                  onClick={() => { onSelectPagina(p.id); setPagMenuOpen(false); }}
                >
                  <span>{p.titel}</span>
                  <small>{p.pad}</small>
                </button>
              ))}
              <button type='button' className='is-toevoegen' onClick={() => { setPagMenuOpen(false); onNieuwePagina(); }}>
                <Plus size={13} /> {uk ? 'Додати сторінку' : 'Pagina toevoegen'}
              </button>
            </div>
          )}
        </div>

        <div className='sb-browser-url'>
          <Globe size={13} />
          <code>/s/{slug}{actiefPagina.pad === '/' ? '' : actiefPagina.pad}</code>
          <span className='sb-domein-badge'>vitrine</span>
          {Boolean(actiefPagina.lightboxen?.length) && (
            <span className='sb-domein-badge'><Sparkles size={11} /> {actiefPagina.lightboxen!.length} Lightbox</span>
          )}
          {actiefPagina.toegang?.modus && actiefPagina.toegang.modus !== 'iedereen' && (
            <span className='sb-domein-badge'><Lock size={11} /> {actiefPagina.toegang.modus}</span>
          )}
        </div>

        <div className='sb-browser-apparaten' role='group' aria-label={uk ? 'Брейкпоінти екранів' : 'Apparaat-breekpunten'}>
          <button
            type='button'
            className={apparaat === 'computer' ? 'is-actief' : ''}
            aria-pressed={apparaat === 'computer'}
            title={uk ? `Комп’ютер (${APPARAAT_BREEDTES.computer}px)` : `Computer (${APPARAAT_BREEDTES.computer}px)`}
            onClick={() => onChangeApparaat('computer')}
          >
            <Monitor size={14} />
            <span className='sb-browser-breekpunt-pil'>{APPARAAT_BREEDTES.computer}</span>
          </button>
          <button
            type='button'
            className={apparaat === 'tablet' ? 'is-actief' : ''}
            aria-pressed={apparaat === 'tablet'}
            title={uk ? `Планшет (${APPARAAT_BREEDTES.tablet}px)` : `Tablet (${APPARAAT_BREEDTES.tablet}px)`}
            onClick={() => onChangeApparaat('tablet')}
          >
            <Tablet size={14} />
            <span className='sb-browser-breekpunt-pil'>{APPARAAT_BREEDTES.tablet}</span>
          </button>
          <button
            type='button'
            className={apparaat === 'telefoon' ? 'is-actief' : ''}
            aria-pressed={apparaat === 'telefoon'}
            title={uk ? `Телефон (${APPARAAT_BREEDTES.telefoon}px)` : `Telefoon (${APPARAAT_BREEDTES.telefoon}px)`}
            onClick={() => onChangeApparaat('telefoon')}
          >
            <Smartphone size={14} />
            <span className='sb-browser-breekpunt-pil'>{APPARAAT_BREEDTES.telefoon}</span>
          </button>
        </div>

        {!voorbeeldModus && (apparaat === 'tablet' || apparaat === 'telefoon') && actieveSectie && (
          <button
            type='button'
            className='sb-browser-autostapel'
            onClick={() => handleAutoStapel(apparaat)}
            title={uk
              ? `Швидкий авто-стек вибраного розділу для ${apparaatBreedte}px`
              : `Snelle auto-stapel voor geselecteerde sectie (${apparaatBreedte}px)`}
          >
            <Wand2 size={13} />
            <span>{uk ? 'Авто-стек' : 'Auto-stapel'}</span>
          </button>
        )}

        {!voorbeeldModus && (
          <div className='sb-browser-overleg-groep' role='group' aria-label={uk ? 'Сітки, лінійки та ізоляція' : 'Rasters, linialen en isolatie'}>
            <select
              className='sb-actie-select'
              aria-label={uk ? 'Тип оверлейної сітки' : 'Type overlegraster'}
              value={actieveRasterSoort}
              onChange={(e) => {
                const v = e.target.value as OverlegRasterSoort;
                if (onChangeRasterWeergave) onChangeRasterWeergave(v);
                else setInternRaster(v);
              }}
            >
              <option value='geen'>{uk ? 'Сітка: Немає' : 'Raster: Geen'}</option>
              <option value='kolommen'>{uk ? 'Сітка: Стовпчики' : 'Raster: Kolommen'}</option>
              <option value='blokken'>{uk ? 'Сітка: Блоки' : 'Raster: Blokken'}</option>
              <option value='punten'>{uk ? 'Сітка: Крапки' : 'Raster: Punten'}</option>
            </select>

            <button
              type='button'
              className={`sb-actie-icon ${actieveRasterMoment === 'slepen' ? 'is-actief' : ''}`}
              title={actieveRasterMoment === 'altijd'
                ? (uk ? 'Показ сітки: Постійно (натисніть для показу лише при перетягуванні)' : 'Raster: Altijd (klik voor alleen tijdens slepen)')
                : (uk ? 'Показ сітки: Під час перетягування' : 'Raster: Tijdens slepen')}
              onClick={() => {
                const next: OverlegRasterMoment = actieveRasterMoment === 'altijd' ? 'slepen' : 'altijd';
                if (onChangeRasterTonenWanneer) onChangeRasterTonenWanneer(next);
                else setInternRasterMoment(next);
              }}
            >
              <Grid size={13} />
            </button>

            <button
              type='button'
              className={`sb-actie-icon ${actieveLinialen ? 'is-actief' : ''}`}
              aria-pressed={actieveLinialen}
              title={uk ? 'Піксельні лінійки X/Y та напрямні' : 'Pixellinialen X/Y en hulplijnen'}
              onClick={() => {
                if (onToggleLinialen) onToggleLinialen();
                else setInternLinialen((v) => !v);
              }}
            >
              <Ruler size={13} />
            </button>

            <button
              type='button'
              className={`sb-actie-btn ${actieveIsolatieModus === 'iframe' ? 'is-actief' : ''}`}
              title={uk ? 'Режим ізоляції полотна (Контейнер або Same-Origin Iframe)' : 'Isolatiemodus van doek (Container of Iframe)'}
              onClick={() => {
                const next: IsolatieModus = actieveIsolatieModus === 'container' ? 'iframe' : 'container';
                if (onChangeIsolatieModus) onChangeIsolatieModus(next);
                else setInternIsolatieModus(next);
              }}
            >
              {actieveIsolatieModus === 'iframe' ? 'Iframe' : (uk ? 'Порт' : 'Poort')}
            </button>
          </div>
        )}
      </div>

      {/* Адаптивний компактний перемикач шухляд для вузьких екранів < 820px без жодної блокувальної модалки */}
      {smalScherm && !voorbeeldModus && (
        <div className='sb-smal-schakelaar' role='toolbar' aria-label={uk ? 'Перемикач вузького екрана' : 'Compacte lade-schakelaar'}>
          <button type='button' className={smalLade === 'geen' ? 'is-actief' : ''} onClick={() => setSmalLade('geen')}>
            {uk ? 'Полотно' : 'Doek'}
          </button>
          <button
            type='button'
            className={smalLade === 'lagen' ? 'is-actief' : ''}
            onClick={() => {
              setSmalLade((l) => (l === 'lagen' ? 'geen' : 'lagen'));
              onOpenLagen?.();
            }}
          >
            <Layers size={13} /> {uk ? 'Шари' : 'Lagen'}
          </button>
          <button type='button' className={smalLade === 'raster' ? 'is-actief' : ''} onClick={() => setSmalLade((l) => (l === 'raster' ? 'geen' : 'raster'))}>
            <Columns3 size={13} /> {uk ? 'Сітка' : 'Raster'}
          </button>
          <button
            type='button'
            className={smalLade === 'opties' ? 'is-actief' : ''}
            onClick={() => {
              setSmalLade((l) => (l === 'opties' ? 'geen' : 'opties'));
              onOpenInspecteur?.();
            }}
          >
            <SlidersHorizontal size={13} /> {uk ? 'Інспектор' : 'Inspecteur'}
          </button>
        </div>
      )}

      {smalScherm && smalLade !== 'geen' && !voorbeeldModus && (
        <div className='sb-smal-lade' onClick={(e) => e.stopPropagation()}>
          {smalLade === 'lagen' && (
            <div className='sb-smal-lade-lijst'>
              {actiefPagina.secties.map((s) => (
                <button
                  key={s.id}
                  type='button'
                  className={geselecteerdSectieId === s.id ? 'is-actief' : ''}
                  onClick={() => { onSelectSectie(s.id); setSmalLade('geen'); }}
                >
                  <span>{s.naam}</span>
                  <small>{s.kinderen.length}</small>
                </button>
              ))}
            </div>
          )}
          {smalLade === 'raster' && (
            <div className='sb-smal-lade-rij'>
              {(['geen', 'kolommen', 'blokken', 'punten'] as const).map((soort) => (
                <button
                  key={soort}
                  type='button'
                  className={actieveRasterSoort === soort ? 'is-actief' : ''}
                  onClick={() => (onChangeRasterWeergave ? onChangeRasterWeergave(soort) : setInternRaster(soort))}
                >
                  {soort === 'geen' ? (uk ? 'Без сітки' : 'Geen')
                    : soort === 'kolommen' ? (uk ? 'Стовпчики' : 'Kolommen')
                      : soort === 'blokken' ? (uk ? 'Блоки' : 'Blokken')
                        : (uk ? 'Крапки' : 'Punten')}
                </button>
              ))}
              <button
                type='button'
                className={actieveLinialen ? 'is-actief' : ''}
                onClick={() => (onToggleLinialen ? onToggleLinialen() : setInternLinialen((v) => !v))}
              >
                {uk ? 'Лінійки' : 'Linialen'}
              </button>
            </div>
          )}
          {smalLade === 'opties' && (
            <div className='sb-smal-lade-rij'>
              <span>{uk ? `Активний брейкпоінт: ${apparaatBreedte}px` : `Actief breekpunt: ${apparaatBreedte}px`}</span>
              {(apparaat === 'tablet' || apparaat === 'telefoon') && actieveSectie && (
                <button type='button' onClick={() => handleAutoStapel(apparaat)}>
                  <Wand2 size={13} /> {uk ? 'Авто-стек' : 'Auto-stapel'}
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {canvasMelding && (
        <div className='sb-canvas-melding' role='status' onClick={(e) => e.stopPropagation()}>
          <ShieldAlert size={14} />
          <span>{canvasMelding}</span>
          <button type='button' className='sb-actie-icon' onClick={() => setCanvasMelding(null)}>×</button>
        </div>
      )}

      {/* Полотно сайту у двоконтурній ізоляції + зовнішній Host Overlay */}
      <div className='sb-doek-scroll'>
        <div className='sb-doek-podium' style={{ width: `${apparaatBreedte}px` }}>
          <BouwerIsolatieKader
            taal={taal}
            apparaat={apparaat}
            zoomPct={zoomPct}
            thema={thema}
            merkSysteem={merkSysteem}
            modus={actieveIsolatieModus}
            extraCss={roosterCss}
            frameRef={doekPortRef}
            onAfmetingChange={setKaderAfmeting}
          >
            {actiefPagina.secties.length === 0 && (
              <div className='sb-doek-leeg'>
                <p>{uk ? 'Сторінка порожня. Додайте перший розділ або згенеруйте його через ШІ-майстра.' : 'Deze pagina is leeg. Voeg een sectie toe of laat AI er een genereren.'}</p>
                <button type='button' className='primary' onClick={() => onInsertSectieNa(0)}>
                  <Plus size={15} /> {uk ? 'Додати розділ' : 'Sectie toevoegen'}
                </button>
              </div>
            )}

            {actiefPagina.secties.map((rawSectie, idx) => {
              const s = sectieVoorApparaat(rawSectie, apparaat);
              const geselecteerd = !voorbeeldModus && geselecteerdSectieId === s.id;
              const masterBadge = bepaalMasterSectieBadge(s, taal);
              const bescherming = bepaalSectieVerwijderStaat(actiefPagina.secties, s.id, taal);
              const isMasterGlobaal = Boolean(s.isMaster || s.isGlobaal);
              const masterKlasse = s.semantiek === 'header'
                ? 'is-globaal-header'
                : s.semantiek === 'footer'
                  ? 'is-globaal-footer'
                  : '';

              const innerStijl: CSSProperties = s.indeling === 'raster'
                ? { display: 'grid', gridTemplateColumns: `repeat(${apparaat === 'telefoon' ? 1 : (s.kolommen ?? 3)}, minmax(0, 1fr))`, gap: `${s.gapPx}px`, maxWidth: `${s.maxBreedtePx}px` }
                : s.indeling === 'rij'
                  ? { display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: `${s.gapPx}px`, maxWidth: `${s.maxBreedtePx}px` }
                  : s.indeling === 'vrij'
                    ? { position: 'relative', minHeight: `${s.minHoogtePx}px`, maxWidth: `${s.maxBreedtePx}px` }
                    : { display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: `${s.gapPx}px`, maxWidth: `${s.maxBreedtePx}px` };

              return (
                <section
                  key={s.id}
                  data-sb-sectie={s.id}
                  data-sb-semantiek={s.semantiek}
                  className={`sb-sectie ${geselecteerd ? 'is-geselecteerd' : ''} ${isMasterGlobaal ? 'is-master-sectie' : ''} ${masterKlasse}`.trim()}
                  style={{
                    background: s.verloop || s.achtergrond,
                    color: s.tekstKleur || thema.tekst,
                    padding: `${s.paddingY}px ${s.paddingX}px`,
                    minHeight: `${s.minHoogtePx}px`,
                    borderBottom: s.verdelerOnder === true ? `1px solid ${thema.rand}` : undefined,
                  }}
                  onClick={(e) => {
                    if (voorbeeldModus) return;
                    e.stopPropagation();
                    setInternSelectieIds([]);
                    onSelectSectie(s.id);
                  }}
                  onPointerDown={(e) => startMarqueeDrag(e, s)}
                  onContextMenu={(e: RMouseEvent) => {
                    if (voorbeeldModus) return;
                    e.preventDefault();
                    e.stopPropagation();
                    onSelectSectie(s.id);
                    const rect = frameRef.current?.getBoundingClientRect();
                    setCtxMenu({
                      x: rect ? e.clientX - rect.left : 40,
                      y: rect ? e.clientY - rect.top : 40,
                      sectieId: s.id,
                    });
                  }}
                >
                  <SectieVerdelerPreview verdeler={s.verdelerBoven} />

                  {s.achtergrondVideo && (
                    <SectieAchtergrondVideo achtergrondVideo={s.achtergrondVideo} taal={taal} />
                  )}

                  {masterBadge && !geselecteerd && (
                    <div className='sb-master-indicatie' aria-hidden='true'>
                      <span>{masterBadge}</span>
                    </div>
                  )}

                  {geselecteerd && (
                    <>
                      <div className='sb-sec-badge'>
                        <span>{s.naam}</span>
                        {masterBadge && <em className='sb-master-pil'>{masterBadge}</em>}
                      </div>
                      <div className='sb-sec-rail' onClick={(e) => e.stopPropagation()}>
                        <button type='button' title={uk ? 'Угору' : 'Omhoog'} disabled={idx === 0} onClick={() => onVerplaatsSectie(s.id, -1)}><ArrowUp size={13} /></button>
                        <button type='button' title={uk ? 'Униз' : 'Omlaag'} disabled={idx === actiefPagina.secties.length - 1} onClick={() => onVerplaatsSectie(s.id, 1)}><ArrowDown size={13} /></button>
                        <button type='button' title={uk ? 'Дублювати розділ' : 'Sectie dupliceren'} onClick={() => onDupliceerSectie(s.id)}><Copy size={13} /></button>
                        <button
                          type='button'
                          title={bescherming.magVerwijderen ? (uk ? 'Видалити розділ' : 'Sectie verwijderen') : bescherming.reden}
                          disabled={!bescherming.magVerwijderen}
                          onClick={() => handleVerwijderSectieVeilig(s.id)}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </>
                  )}

                  <div className='sb-sectie-inner' style={innerStijl}>
                    {s.kinderen.map((el) => renderElement(s, el))}
                  </div>

                  {!voorbeeldModus && (
                    <button
                      type='button'
                      className='sb-tussen-toevoegen'
                      onClick={(e) => { e.stopPropagation(); onInsertSectieNa(idx + 1); }}
                    >
                      <Plus size={12} /> {uk ? 'Додати розділ' : 'Sectie toevoegen'}
                    </button>
                  )}
                  <SectieVerdelerPreview verdeler={s.verdelerOnder} />
                </section>
              );
            })}
          </BouwerIsolatieKader>

          {/* Зовнішній Host Overlay над ізольованим полотном */}
          <BouwerOverlegLaag
            taal={taal}
            breedtePx={kaderAfmeting.breedte || apparaatBreedte}
            hoogtePx={kaderAfmeting.hoogte}
            zoomPct={zoomPct}
            voorbeeldModus={voorbeeldModus}
            rasterSoort={actieveRasterSoort}
            rasterMoment={actieveRasterMoment}
            isSlepenActief={isSlepenActief}
            toonLinialen={actieveLinialen}
            customLijnen={customLijnen}
            onVoegCustomLijnToe={(as, positiePx) => setCustomLijnen((prev) => [...prev, { id: maakId('gids'), as, positiePx }])}
            onVerplaatsCustomLijn={(id, positiePx) => setCustomLijnen((prev) => prev.map((g) => (g.id === id ? { ...g, positiePx } : g)))}
            onVerwijderCustomLijn={(id) => setCustomLijnen((prev) => prev.filter((g) => g.id !== id))}
            smartGidsen={smartGidsen}
            afstandIndicatoren={afstandIndicatoren}
            marquee={marquee}
            actieveSectie={actieveSectie}
            sectieRect={overlegSectieRect}
            elementRects={overlegElementRects}
            geselecteerdeIds={actueleSelectieIds}
            actiefInlineEditId={inlineEditId}
            onSelectBroodkruimel={(item: BroodkruimelPadItem) => {
              if (item.soort === 'sectie') {
                setInternSelectieIds([]);
                onSelectSectie(item.id);
              } else if (item.soort === 'container' || item.soort === 'element') {
                if (actieveSectie) zetSelectieIds(actieveSectie.id, [item.id]);
              }
            }}
            onResizeElement={(elId, patch) => onUpdateElementStijl(elId, patch)}
            onRotateElement={(elId, rotatie) => onUpdateElementStijl(elId, { rotatie })}
            onResizeSectieHoogte={(sectieId, minHoogtePx) => {
              if (onUpdateSectie) {
                onUpdateSectie(sectieId, { minHoogtePx });
              } else if (onReplaceSecties) {
                onReplaceSecties(
                  actiefPagina.secties.map((s) => (s.id === sectieId ? { ...s, minHoogtePx } : s)),
                  uk ? 'Висота розділу' : 'Sectiehoogte',
                );
              }
            }}
            onGroepeerSelectie={handleGroepeer}
            onOntgroepeerContainer={handleOntgroepeer}
            onUitlijnSelectie={handleUitlijn}
            onVerdeelSelectie={handleVerdeel}
          />
        </div>
      </div>

      {/* Повне контекстне меню ПКМ */}
      {ctxMenu && (
        <BouwerRechterMenu
          taal={taal}
          menu={ctxMenu}
          secties={actiefPagina.secties}
          actieveSectie={ctxSectie}
          actiefElement={ctxElement}
          geselecteerdeIds={actueleSelectieIds}
          heeftElementKlembord={Boolean(internElementKlembord)}
          heeftStijlKopie={Boolean(actieveStijlKopie)}
          containerBreedte={shellBreedte}
          containerHoogte={kaderAfmeting.hoogte}
          onSluiten={() => setCtxMenu(null)}
          onStartInlineEdit={onStartInlineEdit}
          onKnipElement={handleKnipElement}
          onKopieerElement={handleKopieerElement}
          onPlakElement={handlePlakElement}
          onDupliceerElement={onDupliceerElement}
          onVerwijderElement={onVerwijderElement}
          onKopieerStijl={handleKopieerStijl}
          onPlakStijl={handlePlakStijl}
          onToggleVastzetten={handleToggleVastzetten}
          onLaagNaarVoren={(secId, elId) => handleLaagVolgorde(secId, elId, 1)}
          onLaagNaarAchteren={(secId, elId) => handleLaagVolgorde(secId, elId, -1)}
          onUitlijn={handleUitlijn}
          onGroepeer={handleGroepeer}
          onOntgroepeer={handleOntgroepeer}
          onVerplaatsSectie={onVerplaatsSectie}
          onDupliceerSectie={onDupliceerSectie}
          onKnipSectie={handleVerwijderSectieVeilig}
          onVerwijderSectie={handleVerwijderSectieVeilig}
        />
      )}
    </div>
  );
}
