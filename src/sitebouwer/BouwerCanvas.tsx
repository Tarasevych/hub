// SITEBOUWER-011 — інтерактивне полотно конструктора:
// Same-Origin `iframe` ізоляція (`BouwerIsolatieKader`, `1280px / 768px / 390px`, `--sb-schaal`),
// зовнішній Host Overlay `BouwerOverlegLaag` з точним вимірюванням обернених та масштабованих елементів,
// перетягування по CSS Grid (kolomStart/rijStart), контейнерне вкладання/витягування,
// HTML5 Drag & Drop з каталогу, рекурсивне виділення Marquee і ProseMirror-редагування.
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type DragEvent as RDragEvent,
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
  Plus,
  Ruler,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Wand2,
} from 'lucide-react';
import WidgetZandbak from './OnderdeelZandbak';
import { BouwerRijkOnderdeel, SectieAchtergrondVideo } from './BouwerRijkeOnderdelen';
import { SB_CATALOGUS_MIME, type CatalogusSleepPayload } from './BouwerElementenCatalogus';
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
import type { BlogBerichtVoorGeo } from '../../shared/sitebouwer-fotostudio-en-geo';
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
  onSluitInlineEdit?: () => void;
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
  blogBerichten?: readonly BlogBerichtVoorGeo[];
  onDropCatalogusItem?: (
    payload: CatalogusSleepPayload,
    doel: { sectieId: string; containerId?: string; kolomStart?: number; rijStart?: number },
  ) => void;
  onMoveUitContainer?: (sectieId: string, elId: string, roosterPatch?: { kolomStart?: number; rijStart?: number }) => void;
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

/** Формує підпис глобального розділу (Наскрізна шапка / футер) двома мовами. */
export function bepaalMasterSectieBadge(sectie: SiteSectie, taal: BouwerTaal): string | null {
  const uk = taal === 'uk';
  const isGlobaal = Boolean(sectie.isMaster || sectie.isGlobaal);
  if (sectie.semantiek === 'header') {
    return isGlobaal
      ? (uk ? 'Глобальна шапка · Наскрізний блок' : 'Globale kop · Globaal blok')
      : (uk ? 'Шапка сторінки' : 'Paginakop');
  }
  if (sectie.semantiek === 'footer') {
    return isGlobaal
      ? (uk ? 'Глобальний футер · Наскрізний блок' : 'Globale voettekst · Globaal blok')
      : (uk ? 'Нижній колонтитул' : 'Voettekst');
  }
  if (isGlobaal) {
    return uk ? 'Глобальний розділ · Наскрізний блок' : 'Globale sectie · Globaal blok';
  }
  return null;
}

function verzamelSectieElementen(kinderen: SiteElement[]): SiteElement[] {
  const lijst: SiteElement[] = [];
  for (const k of kinderen) {
    lijst.push(k);
    if (k.kinderen?.length) {
      lijst.push(...verzamelSectieElementen(k.kinderen));
    }
  }
  return lijst;
}

function vindOuderContainerId(kinderen: SiteElement[], gezochtId: string): string | null {
  for (const k of kinderen) {
    if (k.soort === 'container' && k.kinderen?.some((sub) => sub.id === gezochtId)) {
      return k.id;
    }
    if (k.kinderen?.length) {
      const sub = vindOuderContainerId(k.kinderen, gezochtId);
      if (sub) return sub;
    }
  }
  return null;
}

function isVoorouder(container: SiteElement, mogelijkKindId: string): boolean {
  if (!container.kinderen?.length) return false;
  for (const k of container.kinderen) {
    if (k.id === mogelijkKindId) return true;
    if (isVoorouder(k, mogelijkKindId)) return true;
  }
  return false;
}

function verplaatsElementUitContainer(secties: SiteSectie[], sectieId: string, elId: string, roosterPatch?: { kolomStart?: number; rijStart?: number }): SiteSectie[] {
  let verplaatst: SiteElement | null = null;
  const knip = (lijst: SiteElement[]): SiteElement[] => lijst.reduce<SiteElement[]>((acc, item) => {
    if (item.id === elId) {
      verplaatst = roosterPatch
        ? { ...item, stijl: { ...item.stijl, rooster: { ...(item.stijl.rooster ?? {}), ...roosterPatch } } }
        : item;
      return acc;
    }
    if (item.kinderen?.length) {
      acc.push({ ...item, kinderen: knip(item.kinderen) });
    } else {
      acc.push(item);
    }
    return acc;
  }, []);

  return secties.map((s) => {
    if (s.id !== sectieId) return s;
    const zonder = knip(s.kinderen);
    if (!verplaatst) return s;
    return { ...s, kinderen: [...zonder, verplaatst] };
  });
}

function verplaatsElementInContainer(secties: SiteSectie[], sectieId: string, elId: string, doelContainerId: string): SiteSectie[] {
  let verplaatst: SiteElement | null = null;
  const knip = (lijst: SiteElement[]): SiteElement[] => lijst.reduce<SiteElement[]>((acc, item) => {
    if (item.id === elId) {
      verplaatst = item;
      return acc;
    }
    if (item.kinderen?.length) {
      acc.push({ ...item, kinderen: knip(item.kinderen) });
    } else {
      acc.push(item);
    }
    return acc;
  }, []);

  const plak = (lijst: SiteElement[]): SiteElement[] => lijst.map((item) => {
    if (item.id === doelContainerId && item.soort === 'container' && verplaatst) {
      return { ...item, kinderen: [...(item.kinderen ?? []), verplaatst] };
    }
    if (item.kinderen?.length) {
      return { ...item, kinderen: plak(item.kinderen) };
    }
    return item;
  });

  return secties.map((s) => {
    if (s.id !== sectieId) return s;
    const zonder = knip(s.kinderen);
    if (!verplaatst) return s;
    return { ...s, kinderen: plak(zonder) };
  });
}

function naarParentViewport(clientX: number, clientY: number, sourceDoc?: Document | null): { x: number; y: number } {
  if (sourceDoc && typeof document !== 'undefined' && sourceDoc !== document) {
    const frameEl = sourceDoc.defaultView?.frameElement as HTMLElement | null;
    if (frameEl) {
      const fBox = frameEl.getBoundingClientRect();
      const frameSchaal = frameEl.offsetWidth > 0 ? fBox.width / frameEl.offsetWidth : 1;
      return {
        x: fBox.left + clientX * frameSchaal,
        y: fBox.top + clientY * frameSchaal,
      };
    }
  }
  return { x: clientX, y: clientY };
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
  onChangeApparaat: _onChangeApparaat,
  onSelectSectie,
  onSelectElement,
  onStartInlineEdit,
  onCommitInlineEdit,
  onSluitInlineEdit,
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
  blogBerichten,
  onDropCatalogusItem,
  onMoveUitContainer,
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
    rooster?: ElementStijl['rooster'];
    afbeeldingModus?: ElementStijl['afbeeldingModus'];
    dropTargetId?: string;
  } | null>(null);
  const dragCommitRef = useRef<Partial<ElementStijl> | null>(null);
  const dropTargetRef = useRef<string | null>(null);
  const dropUitContainerRef = useRef<{ containerId: string; rooster?: { kolomStart?: number; rijStart?: number } } | null>(null);
  const [isSlepenActief, setIsSlepenActief] = useState(false);

  // Мульти-виділення + Marquee Drag
  const [internSelectieIds, setInternSelectieIds] = useState<string[]>(() => (geselecteerdElementId ? [geselecteerdElementId] : []));
  const [marquee, setMarquee] = useState<MarqueeKader | null>(null);

  // Режими ізоляції, сіток, лінійок та користувацьких напрямних
  const [internIsolatieModus, setInternIsolatieModus] = useState<IsolatieModus>('iframe');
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

  // Автоматичне вимірювання DOM-прямокутників для зовнішнього Host Overlay (у т.ч. в iframe, при zoom != 100% та з обертанням)
  const meetOverlayRects = useCallback(() => {
    const root = doekPortRef.current;
    if (!root || typeof root.querySelectorAll !== 'function') return;
    const rootBox = root.getBoundingClientRect();
    const schaal = Math.max(0.35, zoomPct / 100);
    const isInIframe = typeof document !== 'undefined' && root.ownerDocument !== document;
    const domSchaal = isInIframe ? 1 : schaal;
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
      const cx = (box.left + box.width / 2 - rootBox.left) / domSchaal;
      const cy = (box.top + box.height / 2 - rootBox.top) / domSchaal;
      const ow = htmlNode.offsetWidth > 0 ? htmlNode.offsetWidth : (box.width / domSchaal);
      const oh = htmlNode.offsetHeight > 0 ? htmlNode.offsetHeight : (box.height / domSchaal);
      const live = dragPreview?.elementId === elId ? dragPreview : null;
      rects.push({
        id: elId,
        sectieId: secId || gevonden.sectie.id,
        naam: gevonden.element.naam || gevonden.element.soort,
        soort: gevonden.element.soort,
        x: live?.x ?? Math.round(cx - ow / 2),
        y: live?.y ?? Math.round(cy - oh / 2),
        w: live?.w ?? Math.max(24, Math.round(ow)),
        h: live?.minHoogte ?? Math.max(20, Math.round(oh)),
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
          y: Math.round((box.top - rootBox.top) / domSchaal),
          h: Math.max(60, Math.round((secNode.offsetHeight > 0 ? secNode.offsetHeight : box.height / domSchaal))),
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

  useEffect(() => {
    const root = doekPortRef.current;
    if (!root || typeof MutationObserver !== 'function') return;
    let rafId = 0;
    const mo = new MutationObserver(() => {
      if (typeof requestAnimationFrame === 'function') {
        if (rafId) cancelAnimationFrame(rafId);
        rafId = requestAnimationFrame(meetOverlayRects);
      } else {
        meetOverlayRects();
      }
    });
    mo.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class'] });
    return () => {
      if (rafId && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(rafId);
      mo.disconnect();
    };
  }, [meetOverlayRects]);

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
    const extraUitlijn = as === 'links' ? 'left' : as === 'midden_x' ? 'center' : as === 'rechts' ? 'right' : undefined;
    for (const r of bijgewerkt) {
      onUpdateElementStijl(r.id, {
        x: Math.round(r.x),
        y: Math.round(r.y),
        ...(actieveSectie?.indeling !== 'vrij' && extraUitlijn ? { tekstUitlijning: extraUitlijn } : {}),
      });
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
    let heeftCapture = actie !== 'sleep';
    if (heeftCapture) {
      try { target.setPointerCapture(ev.pointerId); } catch { /* тестове середовище */ }
    }

    const startPt = naarParentViewport(ev.clientX, ev.clientY, target.ownerDocument);
    const startX = startPt.x;
    const startY = startPt.y;
    const schaal = Math.max(0.35, zoomPct / 100);
    const origX = el.stijl.x ?? 24;
    const origY = el.stijl.y ?? 24;
    const origW = el.stijl.w ?? 260;
    const origH = el.stijl.minHoogte ?? 64;
    const origRooster = el.stijl.rooster ?? {};
    const ouderContainerId = vindOuderContainerId(sectie.kinderen, el.id);
    const portDoc = doekPortRef.current?.ownerDocument ?? (typeof document !== 'undefined' ? document : null);
    dragCommitRef.current = null;
    dropTargetRef.current = null;
    dropUitContainerRef.current = null;
    if (heeftCapture) setIsSlepenActief(true);

    const anderenRects: ElementOverlegRect[] = verzamelSectieElementen(sectie.kinderen)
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

    const berekenGridKolRij = (mParentX: number, mParentY: number): { kolomStart: number; rijStart: number } => {
      const innerEl = doekPortRef.current?.querySelector(`[data-sb-sectie="${sectie.id}"] .sb-sectie-inner`) as HTMLElement | null;
      const kolAantal = apparaat === 'telefoon' ? 1 : Math.max(1, sectie.kolommen ?? 3);
      const colSpan = Math.max(1, Math.min(kolAantal, origRooster.kolomSpan ?? 1));
      if (!innerEl) {
        const dx = (mParentX - startX) / schaal;
        const dy = (mParentY - startY) / schaal;
        const colW = Math.max(100, apparaatBreedte / kolAantal);
        return {
          kolomStart: Math.max(1, Math.min(kolAantal - colSpan + 1, Math.round((origRooster.kolomStart ?? 1) + dx / colW))),
          rijStart: Math.max(1, Math.min(24, Math.round((origRooster.rijStart ?? 1) + dy / 72))),
        };
      }
      const box = innerEl.getBoundingClientRect();
      const topLeft = naarParentViewport(box.left, box.top, innerEl.ownerDocument);
      const isInIframe = typeof document !== 'undefined' && innerEl.ownerDocument !== document;
      const domSchaal = isInIframe ? 1 : schaal;
      const relX = Math.max(0, (mParentX - topLeft.x) / schaal);
      const relY = Math.max(0, (mParentY - topLeft.y) / schaal);
      const innerW = (innerEl.offsetWidth > 0 ? innerEl.offsetWidth : box.width / domSchaal);
      const colW = Math.max(60, innerW / kolAantal);
      const col = Math.max(1, Math.min(kolAantal - colSpan + 1, Math.floor(relX / colW) + 1));
      const row = Math.max(1, Math.min(24, Math.floor(relY / 72) + 1));
      return { kolomStart: col, rijStart: row };
    };

    const onMove = (m: PointerEvent) => {
      const srcDoc = (m.currentTarget as Document | null)?.nodeType === 9 ? (m.currentTarget as Document) : m.view?.document;
      const pt = naarParentViewport(m.clientX, m.clientY, srcDoc);
      const dx = (pt.x - startX) / schaal;
      const dy = (pt.y - startY) / schaal;
      if (Math.abs(dx) < 3 && Math.abs(dy) < 3 && !dragCommitRef.current && !dropTargetRef.current && !dropUitContainerRef.current) return;
      if (!heeftCapture) {
        heeftCapture = true;
        try { target.setPointerCapture(ev.pointerId); } catch { /* тестове середовище */ }
        setIsSlepenActief(true);
      }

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
        let localX = pt.x;
        let localY = pt.y;
        if (portDoc && typeof document !== 'undefined' && portDoc !== document) {
          const frameEl = portDoc.defaultView?.frameElement as HTMLElement | null;
          if (frameEl) {
            const fBox = frameEl.getBoundingClientRect();
            const fSchaal = frameEl.offsetWidth > 0 ? fBox.width / frameEl.offsetWidth : 1;
            localX = (pt.x - fBox.left) / fSchaal;
            localY = (pt.y - fBox.top) / fSchaal;
          }
        }
        const onder = portDoc && typeof portDoc.elementsFromPoint === 'function'
          ? portDoc.elementsFromPoint(localX, localY)
          : [];
        const containerNode = onder.find((n) => {
          const id = (n as HTMLElement).dataset?.sbElement || (n as HTMLElement).dataset?.sbDropEl;
          if (!id || id === el.id || isVoorouder(el, id)) return false;
          const gevonden = zoekElement([sectie], id);
          return gevonden?.element.soort === 'container';
        }) as HTMLElement | undefined;

        const containerDoelId = containerNode?.dataset?.sbElement || containerNode?.dataset?.sbDropEl;
        if (containerDoelId && containerDoelId !== ouderContainerId) {
          dropTargetRef.current = containerDoelId;
          dropUitContainerRef.current = null;
          dragCommitRef.current = null;
          setDragPreview({ elementId: el.id, dropTargetId: containerDoelId });
          return;
        }

        if (ouderContainerId && (!containerNode || containerDoelId !== ouderContainerId)) {
          const opSectie = onder.some((n) => (n as HTMLElement).dataset?.sbSectie === sectie.id);
          if (opSectie) {
            const targetCell = sectie.indeling === 'raster' ? berekenGridKolRij(pt.x, pt.y) : undefined;
            dropUitContainerRef.current = { containerId: ouderContainerId, rooster: targetCell };
            dropTargetRef.current = null;
            dragCommitRef.current = null;
            setDragPreview({ elementId: el.id, rooster: targetCell });
            return;
          }
        }

        if (sectie.indeling === 'raster' && !ouderContainerId) {
          const targetCell = berekenGridKolRij(pt.x, pt.y);
          dropTargetRef.current = null;
          dropUitContainerRef.current = null;
          const roosterPatch = { ...origRooster, ...targetCell };
          dragCommitRef.current = { rooster: roosterPatch };
          setDragPreview({ elementId: el.id, rooster: roosterPatch });
          return;
        }

        const doelNode = onder.find((n) => {
          const id = (n as HTMLElement).dataset?.sbElement;
          return id && id !== el.id && !isVoorouder(el, id) && sectie.kinderen.some((k) => k.id === id);
        }) as HTMLElement | undefined;
        const doelId = doelNode?.dataset?.sbElement ?? undefined;
        dropTargetRef.current = doelId ?? null;
        dropUitContainerRef.current = null;
        dragCommitRef.current = null;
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
        if (sectie.indeling === 'raster') {
          const kolAantal = apparaat === 'telefoon' ? 1 : Math.max(1, sectie.kolommen ?? 3);
          const colPx = Math.max(60, apparaatBreedte / kolAantal);
          patch.rooster = {
            ...origRooster,
            kolomSpan: Math.max(1, Math.min(kolAantal, Math.round((origRooster.kolomSpan ?? 1) + (res.w - origW) / colPx))),
            rijSpan: Math.max(1, Math.min(12, Math.round((origRooster.rijSpan ?? 1) + (res.h - origH) / 56))),
          };
        }
        if (res.afbeeldingModus) {
          patch.afbeeldingModus = res.afbeeldingModus;
        }
        dragCommitRef.current = patch;
        setDragPreview({ elementId: el.id, ...patch });
      }
    };

    let afgerond = false;
    const onEnd = () => {
      if (afgerond) return;
      afgerond = true;
      setIsSlepenActief(false);
      setSmartGidsen([]);
      setAfstandIndicatoren([]);
      setDragPreview(null);
      if (dropUitContainerRef.current) {
        const info = dropUitContainerRef.current;
        if (onMoveUitContainer) {
          onMoveUitContainer(sectie.id, el.id, info.rooster);
        } else {
          pasSectiesToe(verplaatsElementUitContainer(actiefPagina.secties, sectie.id, el.id, info.rooster), uk ? 'Вийняти з контейнера' : 'Uit container verplaatsen');
        }
      } else if (dragCommitRef.current) {
        onUpdateElementStijl(el.id, dragCommitRef.current);
      } else if (dropTargetRef.current) {
        const doelEl = zoekElement([sectie], dropTargetRef.current)?.element;
        if (doelEl?.soort === 'container' && !onVerplaatsElement) {
          pasSectiesToe(verplaatsElementInContainer(actiefPagina.secties, sectie.id, el.id, doelEl.id), uk ? 'Вкласти в контейнер' : 'In container plaatsen');
        } else if (doelEl?.soort === 'container' && onReplaceSecties) {
          onReplaceSecties(verplaatsElementInContainer(actiefPagina.secties, sectie.id, el.id, doelEl.id), uk ? 'Вкласти в контейнер' : 'In container plaatsen');
        } else if (onVerplaatsElement) {
          onVerplaatsElement(sectie.id, el.id, dropTargetRef.current);
        }
      }
      dragCommitRef.current = null;
      dropTargetRef.current = null;
      dropUitContainerRef.current = null;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onEnd);
      window.removeEventListener('pointercancel', onEnd);
      if (portDoc && typeof document !== 'undefined' && portDoc !== document) {
        portDoc.removeEventListener('pointermove', onMove);
        portDoc.removeEventListener('pointerup', onEnd);
        portDoc.removeEventListener('pointercancel', onEnd);
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onEnd);
    window.addEventListener('pointercancel', onEnd);
    if (portDoc && typeof document !== 'undefined' && portDoc !== document) {
      portDoc.addEventListener('pointermove', onMove);
      portDoc.addEventListener('pointerup', onEnd);
      portDoc.addEventListener('pointercancel', onEnd);
    }
  };

  // Прямокутне протягування (Marquee Drag) на порожній ділянці полотна (включаючи вкладені діти контейнерів)
  const startMarqueeDrag = (ev: RPointerEvent, sectie: SiteSectie) => {
    if (voorbeeldModus || ev.button !== 0 || inlineEditId) return;
    const port = doekPortRef.current;
    if (!port) return;
    const rawPortBox = port.getBoundingClientRect();
    const portTopLeft = naarParentViewport(rawPortBox.left, rawPortBox.top, port.ownerDocument);
    const startPt = naarParentViewport(ev.clientX, ev.clientY, (ev.target as HTMLElement | null)?.ownerDocument ?? port.ownerDocument);
    const schaal = Math.max(0.35, zoomPct / 100);
    const startX = (startPt.x - portTopLeft.x) / schaal;
    const startY = (startPt.y - portTopLeft.y) / schaal;
    const shiftWas = ev.shiftKey;
    const basisSelectie = [...actueleSelectieIds];
    let verplaatst = false;
    const portDoc = port.ownerDocument;

    const sectieElementRects: ElementRechthoek[] = verzamelSectieElementen(sectie.kinderen).map((k) => {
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
      const srcDoc = (m.currentTarget as Document | null)?.nodeType === 9 ? (m.currentTarget as Document) : m.view?.document;
      const pt = naarParentViewport(m.clientX, m.clientY, srcDoc);
      const curX = (pt.x - portTopLeft.x) / schaal;
      const curY = (pt.y - portTopLeft.y) / schaal;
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
      if (portDoc && typeof document !== 'undefined' && portDoc !== document) {
        portDoc.removeEventListener('pointermove', onMove);
        portDoc.removeEventListener('pointerup', onEnd);
        portDoc.removeEventListener('pointercancel', onEnd);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onEnd);
    window.addEventListener('pointercancel', onEnd);
    if (portDoc && typeof document !== 'undefined' && portDoc !== document) {
      portDoc.addEventListener('pointermove', onMove);
      portDoc.addEventListener('pointerup', onEnd);
      portDoc.addEventListener('pointercancel', onEnd);
    }
  };

  const commitRijkTekst = (el: SiteElement, res: InlineRijkTekstResultaat) => {
    const schoonHtml = sanitiseerInlineRijkHtml(res.html);
    const isPuur = res.html === res.tekst || !/<[a-z]+[\s>]/i.test(schoonHtml);
    if (!isPuur) {
      setRijkHtmlMap((prev) => ({
        ...prev,
        [el.id]: { html: schoonHtml, tag: res.semantischeTag },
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
        rijkTekstHtml: isPuur ? undefined : schoonHtml,
        semantischeTag: res.semantischeTag,
        ...(res.niveau !== undefined ? { niveau: res.niveau } : {}),
        ...(res.actie ? { actie: res.actie } : {}),
        stijlPatch: res.stijlPatch,
      });
      if (inlineEditId === el.id) {
        onSluitInlineEdit?.();
      }
    } else {
      onCommitInlineEdit(el.id, res.tekst);
      onUpdateElementStijl(el.id, res.stijlPatch);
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

    const isInline = inlineEditId === el.id;
    const isRijkeKnop = el.soort === 'knop' && !isInline;

    const stijlBox: CSSProperties = {
      background: isRijkeKnop ? undefined : (s.verloop || s.achtergrond),
      color: s.tekstKleur,
      border: isRijkeKnop ? undefined : (s.randKleur || s.randDiktePx !== undefined ? `${s.randDiktePx ?? 1}px solid ${s.randKleur || 'currentColor'}` : undefined),
      borderRadius: isRijkeKnop ? undefined : (s.straalPx !== undefined ? `${s.straalPx}px` : undefined),
      padding: isRijkeKnop ? 0 : (s.paddingPx !== undefined ? `${s.paddingPx}px` : undefined),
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
        ...(sectie.indeling === 'raster' && liveDrag?.rooster ? {
          gridColumn: `${liveDrag.rooster.kolomStart ?? 1} / span ${liveDrag.rooster.kolomSpan ?? 1}`,
          gridRow: `${liveDrag.rooster.rijStart ?? 1} / span ${liveDrag.rooster.rijSpan ?? 1}`,
        } : {}),
        ...(s.w !== undefined
          ? { width: `${Math.max(24, Math.min(1280, Math.round(s.w)))}px`, maxWidth: '100%' }
          : isInline && (el.soort === 'kop' || el.soort === 'tekst')
            ? { width: '100%' }
            : {}),
        ...(s.hoogte ? { height: s.hoogte } : s.h !== undefined ? { height: `${Math.max(20, Math.min(2000, Math.round(s.h)))}px` } : el.soort === 'afbeelding' && s.w !== undefined && s.minHoogte !== undefined ? { height: `${Math.max(20, Math.min(2000, Math.round(s.minHoogte)))}px` } : {}),
        ...(s.z !== undefined ? { zIndex: s.z } : {}),
      }),
    };

    const leesCatalogusSleep = (e: RDragEvent<HTMLElement>): CatalogusSleepPayload | null => {
      try {
        const raw = e.dataTransfer.getData(SB_CATALOGUS_MIME);
        if (!raw) return null;
        return JSON.parse(raw) as CatalogusSleepPayload;
      } catch {
        return null;
      }
    };

    const opgeslagenRijk = rijkHtmlMap[el.id]
      ?? (el.rijkTekstHtml ? { html: el.rijkTekstHtml, tag: el.semantischeTag as SemantischeTekstTag | undefined } : undefined);

    let inhoud: ReactNode = null;
    if (isInline) {
      inhoud = (
        <BouwerInlineRijkTekst
          taal={taal}
          element={el}
          thema={thema}
          merkSysteem={merkSysteem}
          beginHtml={opgeslagenRijk?.html}
          beginTag={opgeslagenRijk?.tag}
          onCommit={(res) => commitRijkTekst(el, res)}
          onAnnuleer={() => onCommitInlineEdit(el.id, el.tekst || '')}
        />
      );
    } else if (opgeslagenRijk?.html && (el.soort === 'kop' || el.soort === 'tekst')) {
      const Tag = opgeslagenRijk.tag ?? (el.soort === 'kop' ? (`h${Math.min(6, Math.max(1, el.niveau ?? 2))}` as SemantischeTekstTag) : 'div');
      inhoud = (
        <Tag
          className='sb-tekst-veilig'
          style={{ margin: 0, fontFamily: s.lettertype || (el.soort === 'kop' ? thema.kopLettertype : undefined) }}
          dangerouslySetInnerHTML={{ __html: sanitiseerInlineRijkHtml(opgeslagenRijk.html) }}
        />
      );
    } else if (el.soort === 'kop') {
      const Tag = (`h${Math.min(6, Math.max(1, el.niveau ?? 2))}`) as 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6';
      inhoud = <Tag className='sb-tekst-veilig' style={{ margin: 0, fontFamily: s.lettertype || thema.kopLettertype }}>{el.tekst}</Tag>;
    } else if (el.soort === 'tekst') {
      inhoud = <p className='sb-tekst-veilig' style={{ margin: 0 }}>{el.tekst}</p>;
    } else if (el.soort === 'kaart') {
      inhoud = (
        <div className='sb-canvas-kaart'>
          {el.aanbodSlug && (
            <span className='sb-domein-badge'>
              {uk ? 'Каталог' : 'Aanbod'}: {el.aanbodSlug}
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
        <div
          className='sb-canvas-container'
          data-sb-drop-el={el.id}
          style={{ gap: `${s.gapPx ?? 12}px`, minHeight: '64px' }}
          onDragOver={(e) => {
            if (voorbeeldModus) return;
            e.preventDefault();
            e.stopPropagation();
          }}
          onDrop={(e) => {
            if (voorbeeldModus) return;
            const payload = leesCatalogusSleep(e);
            if (!payload) return;
            e.preventDefault();
            e.stopPropagation();
            onDropCatalogusItem?.(payload, { sectieId: sectie.id, containerId: el.id });
          }}
        >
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
      'knop', 'afbeelding', 'vorm', 'icoon', 'verdeler', 'diashow', 'tabs', 'accordeon',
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
          blogBerichten={blogBerichten}
          onChangeLottieJson={(jsonTekst) => onUpdateElement?.(el.id, { lottieJson: jsonTekst })}
          onSelectPaginaPad={(pad) => {
            const doel = paginas.find((pg) => pg.pad === pad);
            if (doel) onSelectPagina(doel.id);
          }}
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
          const vp = naarParentViewport(e.clientX, e.clientY, (e.target as HTMLElement | null)?.ownerDocument);
          setCtxMenu({
            x: rect ? vp.x - rect.left : 40,
            y: rect ? vp.y - rect.top : 40,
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
          <span className='sb-domein-badge'>{uk ? 'публікація' : 'etalage'}</span>
          <span className='sb-domein-badge'>{apparaatBreedte}px</span>
          {Boolean(actiefPagina.lightboxen?.length) && (
            <span className='sb-domein-badge'><Sparkles size={11} /> {actiefPagina.lightboxen!.length} Lightbox</span>
          )}
          {actiefPagina.toegang?.modus && actiefPagina.toegang.modus !== 'iedereen' && (
            <span className='sb-domein-badge'><Lock size={11} /> {actiefPagina.toegang.modus}</span>
          )}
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
              title={uk ? 'Режим ізоляції полотна (Контейнер або Ізольований кадр)' : 'Isolatiemodus van doek (Poort of Kader)'}
              onClick={() => {
                const next: IsolatieModus = actieveIsolatieModus === 'container' ? 'iframe' : 'container';
                if (onChangeIsolatieModus) onChangeIsolatieModus(next);
                else setInternIsolatieModus(next);
              }}
            >
              {actieveIsolatieModus === 'iframe' ? (uk ? 'Кадр' : 'Kader') : (uk ? 'Порт' : 'Poort')}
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
                  data-sb-drop-sectie={s.id}
                  data-sb-semantiek={s.semantiek}
                  className={`sb-sectie ${geselecteerd ? 'is-geselecteerd' : ''} ${isMasterGlobaal ? 'is-master-sectie' : ''} ${masterKlasse}`.trim()}
                  style={{
                    background: s.verloop || s.achtergrond,
                    color: s.tekstKleur || thema.tekst,
                    padding: `${s.paddingY}px ${s.paddingX}px`,
                    minHeight: `${s.minHoogtePx}px`,
                    borderBottom: s.verdelerOnder === true ? `1px solid ${thema.rand}` : undefined,
                  }}
                  onDragOver={(e) => {
                    if (voorbeeldModus) return;
                    if (e.dataTransfer?.types?.includes(SB_CATALOGUS_MIME)) {
                      e.preventDefault();
                    }
                  }}
                  onDrop={(e) => {
                    if (voorbeeldModus) return;
                    const raw = e.dataTransfer?.getData(SB_CATALOGUS_MIME);
                    if (!raw) return;
                    e.preventDefault();
                    e.stopPropagation();
                    try {
                      const payload = JSON.parse(raw) as CatalogusSleepPayload;
                      let kolomStart = 1;
                      if (s.indeling === 'raster') {
                        const rect = e.currentTarget.getBoundingClientRect();
                        const kol = apparaat === 'telefoon' ? 1 : Math.max(1, s.kolommen ?? 3);
                        const relX = Math.max(0, e.clientX - rect.left);
                        kolomStart = Math.max(1, Math.min(kol, Math.floor((relX / Math.max(1, rect.width)) * kol) + 1));
                      }
                      onDropCatalogusItem?.(payload, { sectieId: s.id, kolomStart, rijStart: 1 });
                    } catch {
                      // Некоректний payload перетягування
                    }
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
                    const vp = naarParentViewport(e.clientX, e.clientY, (e.target as HTMLElement | null)?.ownerDocument);
                    setCtxMenu({
                      x: rect ? vp.x - rect.left : 40,
                      y: rect ? vp.y - rect.top : 40,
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
