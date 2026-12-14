// SITEBOUWER-001 + SITEBOUWER-009 — ізольоване інтерактивне полотно 1cqw, мульти-вибір (Shift+Click / ласо),
// лінійки й кастомні напрямні (snap 4px), сітки (4×2), хлібні крихти, обертання, drag-push висоти секцій,
// аспект-лок/кроп зображень, інлайн RTE та контекстне меню.
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as RMouseEvent,
  type PointerEvent as RPointerEvent,
} from 'react';
import {
  ArrowDown, ArrowUp, ChevronDown, Copy, Database, Globe, Lock, Monitor, Plus, RotateCw,
  Smartphone, Sparkles, Tablet, Trash2,
} from 'lucide-react';
import './sitebouwer-canvas.css';
import WidgetZandbak from './WidgetZandbak';
import BouwerKaartRenderer from './BouwerKaartRenderer';
import BouwerSnelMenu from './BouwerSnelMenu';
import BouwerTekstBewerker, { saneerInlineHtml, type BouwerTekstBewerkerCommit } from './BouwerTekstBewerker';

const KAART_RENDERER_VARIANTEN = new Set([
  'icoon', 'vector', 'lottie', 'lijn', 'tabs', 'slideshow', 'site-zoeken',
  'osm-kaart', 'accordeon', 'video', 'audio', 'achtergrond-video',
  'mobiel-dialog', 'lightbox-trigger', 'blog-kaart', 'blog-feed',
  'nieuwsbrief', 'stappen', 'deel-knoppen', 'sociaal-links',
  'afspraak-kaart', 'aanbod-kaart', 'sociaal',
]);
import {
  berekenSmartGuides,
  klemResizeRechthoek,
  normaliseerVerdeler,
  type ResizeGreep,
  type SectieVerdeler,
} from '../../shared/sitebouwer-animaties';
import { zoekAfbeeldingMasker } from '../../shared/sitebouwer-maskers';
import {
  BREAKPOINT_BREEDTE_PX,
  layoutVoorApparaat,
  maakId,
  maakVeiligeTekstLayoutStijl,
  sectieVoorApparaat,
  stijlVoorApparaat,
  zoekElementMetPad,
  type BouwerApparaat,
  type BouwerSelectieStaat,
  type BouwerTaal,
  type ElementStijl,
  type OverlayRoosterInstelling,
  type PaginasGidsLijn,
  type SiteElement,
  type SitePagina,
  type SiteSectie,
  type SiteThemaTokens,
  type UitlijnAs,
} from '../../shared/sitebouwer-model';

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
  // vNext опційні розширення (зворотно сумісні з Wave 1)
  selectie?: BouwerSelectieStaat;
  onSelectMeerdere?: (sectieId: string, elementIds: string[]) => void;
  overlayRooster?: OverlayRoosterInstelling;
  toonLinealen?: boolean;
  gidsLijnen?: PaginasGidsLijn[];
  onUpdateGidsLijnen?: (lijnen: PaginasGidsLijn[]) => void;
  onUpdateSectie?: (sectieId: string, patch: Partial<SiteSectie>) => void;
  onCommitRijkeTekst?: (elId: string, payload: BouwerTekstBewerkerCommit) => void;
  onGroepeer?: (sectieId: string, elementIds: string[]) => void;
  onDegroepeer?: (containerId: string) => void;
  onUitlijnen?: (sectieId: string, elementIds: string[], as: UitlijnAs) => void;
  onKopieerElement?: (elId: string) => void;
  onKnipElement?: (elId: string) => void;
  onPlakElement?: (sectieId: string) => void;
  heeftElementKopie?: boolean;
  onKopieerStijl?: (elId: string) => void;
  onPlakStijl?: (elId: string) => void;
  heeftStijlKopie?: boolean;
  onOpenAiVoorSelectie?: (sectieId: string, elId?: string) => void;
  canvasIsolatie?: 'container' | 'shadow';
  merkCssVariabelen?: string;
}

const RICHTLIJN_DREMPEL = 7;
const GIDS_SNAP_DREMPEL = 4;
const RESIZE_GREPEN: readonly ResizeGreep[] = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'];

const VERDELER_PADEN: Record<Exclude<SectieVerdeler['soort'], 'geen'>, string> = {
  golf: 'M0,48 C240,116 480,0 720,56 C960,112 1080,28 1200,52 L1200,120 L0,120 Z',
  schuin: 'M0,16 L1200,108 L1200,120 L0,120 Z',
  boog: 'M0,120 Q600,0 1200,120 Z',
  zigzag: 'M0,84 L120,36 L240,84 L360,36 L480,84 L600,36 L720,84 L840,36 L960,84 L1080,36 L1200,84 L1200,120 L0,120 Z',
};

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

export default function BouwerCanvas({
  taal, slug, thema, paginas, actiefPagina, apparaat, zoomPct, toonLeidraden, voorbeeldModus,
  geselecteerdSectieId, geselecteerdElementId, inlineEditId,
  onSelectPagina, onNieuwePagina, onChangeApparaat,
  onSelectSectie, onSelectElement, onStartInlineEdit, onCommitInlineEdit,
  onUpdateElementStijl, onInsertSectieNa, onVerplaatsSectie, onDupliceerSectie, onVerwijderSectie,
  onDupliceerElement, onVerplaatsElement, onVerwijderElement,
  selectie, onSelectMeerdere, overlayRooster, toonLinealen = false,
  gidsLijnen, onUpdateGidsLijnen, onUpdateSectie, onCommitRijkeTekst,
  onGroepeer, onDegroepeer, onUitlijnen,
  onKopieerElement, onKnipElement, onPlakElement, heeftElementKopie = false,
  onKopieerStijl, onPlakStijl, heeftStijlKopie = false,
  onOpenAiVoorSelectie, canvasIsolatie = 'container', merkCssVariabelen,
}: BouwerCanvasProps) {
  const uk = taal === 'uk';
  const [pagMenuOpen, setPagMenuOpen] = useState(false);
  const [smartGids, setSmartGids] = useState<{ x?: number; y?: number } | null>(null);
  const [dragPreview, setDragPreview] = useState<{
    elementId: string;
    x?: number;
    y?: number;
    w?: number;
    minHoogte?: number;
    rotatieGraden?: number;
    focalPoint?: { x: number; y: number };
    dropTargetId?: string;
  } | null>(null);
  const [sectieHoogtePreview, setSectieHoogtePreview] = useState<{ sectieId: string; minHoogtePx: number } | null>(null);
  const [isBezigSlepen, setIsBezigSlepen] = useState(false);
  const [interneMultiIds, setInterneMultiIds] = useState<string[]>([]);
  const [interneGidsen, setInterneGidsen] = useState<PaginasGidsLijn[]>(actiefPagina.gidsLijnen ?? []);
  const [marquee, setMarquee] = useState<{ x: number; y: number; w: number; h: number } | null>(null);

  const dragCommitRef = useRef<Partial<ElementStijl> | null>(null);
  const dropTargetRef = useRef<string | null>(null);
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; sectieId: string; elementId?: string } | null>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const doekRef = useRef<HTMLDivElement>(null);

  const actieveMultiIds = useMemo(() => {
    if (selectie?.elementIds?.length) return selectie.elementIds;
    if (interneMultiIds.length) return interneMultiIds;
    return geselecteerdElementId ? [geselecteerdElementId] : [];
  }, [selectie, interneMultiIds, geselecteerdElementId]);

  const actieveGidsen = gidsLijnen ?? actiefPagina.gidsLijnen ?? interneGidsen;
  const roosterInstelling: OverlayRoosterInstelling = overlayRooster
    ?? actiefPagina.overlayRooster
    ?? { modus: toonLeidraden ? 'kolommen' : 'geen', zichtbaarheid: 'altijd' };

  const roosterZichtbaar = roosterInstelling.modus !== 'geen'
    && (roosterInstelling.zichtbaarheid === 'altijd' || isBezigSlepen);

  const geselecteerdPad = useMemo(
    () => (geselecteerdElementId ? zoekElementMetPad(actiefPagina.secties, geselecteerdElementId) : null),
    [actiefPagina.secties, geselecteerdElementId],
  );

  useEffect(() => {
    setInterneGidsen(actiefPagina.gidsLijnen ?? []);
  }, [actiefPagina.id, actiefPagina.gidsLijnen]);

  useEffect(() => {
    if (!ctxMenu) return;
    const sluit = () => setCtxMenu(null);
    window.addEventListener('click', sluit);
    return () => window.removeEventListener('click', sluit);
  }, [ctxMenu]);

  const bewaarGidsen = (nieuw: PaginasGidsLijn[]) => {
    setInterneGidsen(nieuw);
    onUpdateGidsLijnen?.(nieuw);
  };

  const snapNaarGids = (val: number, as: 'x' | 'y'): number => {
    for (const g of actieveGidsen) {
      if (g.as === as && Math.abs(val - g.posPx) <= GIDS_SNAP_DREMPEL) {
        return g.posPx;
      }
    }
    return val;
  };

  const startVrijSlepen = (ev: RPointerEvent, sectie: SiteSectie, el: SiteElement, actie: 'sleep' | ResizeGreep | 'rotatie') => {
    if (voorbeeldModus || el.vergrendeld || inlineEditId === el.id) return;
    if (actie === 'sleep' && ev.button !== 0) return;
    ev.stopPropagation();
    const target = ev.currentTarget as HTMLElement;
    try { target.setPointerCapture(ev.pointerId); } catch { /* тестове середовище */ }

    const startX = ev.clientX;
    const startY = ev.clientY;
    const schaal = Math.max(0.4, zoomPct / 100);
    const sEff = stijlVoorApparaat(el.stijl, apparaat);
    const bpEff = layoutVoorApparaat(el, apparaat);
    const origX = bpEff.vrijX ?? sEff.x ?? 24;
    const origY = bpEff.vrijY ?? sEff.y ?? 24;
    const origW = bpEff.vrijBreedte ?? sEff.w ?? 260;
    const origH = bpEff.vrijHoogte ?? sEff.minHoogte ?? 64;
    const origRot = bpEff.rotatieGraden ?? sEff.rotatieGraden ?? sEff.rotatie ?? 0;
    const origFocal = sEff.focalPoint ?? { x: 50, y: 50 };
    const aspectRatio = origW / Math.max(1, origH);
    const isHoekGreep = actie === 'nw' || actie === 'ne' || actie === 'sw' || actie === 'se';
    const isZijGreep = actie === 'n' || actie === 'e' || actie === 's' || actie === 'w';
    dragCommitRef.current = null;
    dropTargetRef.current = null;
    setIsBezigSlepen(true);

    const anderenRects = sectie.kinderen
      .filter((o) => o.id !== el.id)
      .map((o) => {
        const os = stijlVoorApparaat(o.stijl, apparaat);
        const ob = layoutVoorApparaat(o, apparaat);
        return {
          id: o.id,
          x: ob.vrijX ?? os.x ?? 24,
          y: ob.vrijY ?? os.y ?? 24,
          w: ob.vrijBreedte ?? os.w ?? 260,
          h: ob.vrijHoogte ?? os.minHoogte ?? 64,
        };
      });

    const onMove = (m: PointerEvent) => {
      const dx = (m.clientX - startX) / schaal;
      const dy = (m.clientY - startY) / schaal;
      if (Math.abs(dx) < 3 && Math.abs(dy) < 3 && !dragCommitRef.current && !dropTargetRef.current) return;

      if (actie === 'rotatie') {
        const graden = Math.max(-360, Math.min(360, Math.round(origRot + dx * 0.8)));
        dragCommitRef.current = { rotatieGraden: graden, rotatie: graden };
        setDragPreview({ elementId: el.id, rotatieGraden: graden });
        return;
      }

      if (actie === 'sleep' && sectie.indeling === 'vrij') {
        const gids = berekenSmartGuides(
          { id: el.id, x: Math.max(0, origX + dx), y: Math.max(0, origY + dy), w: origW, h: origH },
          anderenRects,
          RICHTLIJN_DREMPEL,
        );
        const snappedX = snapNaarGids(gids.x, 'x');
        const snappedY = snapNaarGids(gids.y, 'y');
        const gx = gids.lijnen.find((l) => l.as === 'x')?.positie;
        const gy = gids.lijnen.find((l) => l.as === 'y')?.positie;
        setSmartGids(gx !== undefined || gy !== undefined ? { x: gx, y: gy } : null);
        dragCommitRef.current = { x: snappedX, y: snappedY };
        setDragPreview({ elementId: el.id, x: snappedX, y: snappedY });
      } else if (actie === 'sleep') {
        const onder = document.elementsFromPoint(m.clientX, m.clientY);
        const doelNode = onder.find((n) => {
          const id = (n as HTMLElement).dataset?.sbElement;
          return id && id !== el.id && sectie.kinderen.some((k) => k.id === id);
        }) as HTMLElement | undefined;
        const doelId = doelNode?.dataset?.sbElement ?? undefined;
        dropTargetRef.current = doelId ?? null;
        setDragPreview({ elementId: el.id, dropTargetId: doelId });
      } else {
        let effDx = dx;
        let effDy = dy;
        if (el.soort === 'afbeelding' && isHoekGreep && !m.shiftKey && el.stijl.afbeeldingPassen !== 'fit') {
          const tekenY = (actie === 'ne' || actie === 'sw') ? -1 : 1;
          effDy = (effDx / aspectRatio) * tekenY;
        }
        const res = klemResizeRechthoek(
          { id: el.id, x: origX, y: origY, w: origW, h: origH },
          actie,
          effDx,
          effDy,
          { minW: 48, minH: 32, maxW: 1200, maxH: 1200 },
        );
        const patch: Partial<ElementStijl> = { w: res.w, minHoogte: res.h };
        if (sectie.indeling === 'vrij') {
          patch.x = res.x;
          patch.y = res.y;
        }
        if (el.soort === 'afbeelding' && isZijGreep) {
          const fx = Math.max(0, Math.min(100, Math.round(origFocal.x + (actie === 'e' || actie === 'w' ? dx * 0.25 : 0))));
          const fy = Math.max(0, Math.min(100, Math.round(origFocal.y + (actie === 'n' || actie === 's' ? dy * 0.25 : 0))));
          patch.focalPoint = { x: fx, y: fy };
          patch.cropBox = { x: 0, y: 0, w: res.w, h: res.h };
        }
        dragCommitRef.current = patch;
        setDragPreview({ elementId: el.id, ...patch });
      }
    };

    const onEnd = () => {
      setIsBezigSlepen(false);
      setSmartGids(null);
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

  const startSectieHoogteSlepen = (ev: RPointerEvent, sectie: SiteSectie) => {
    if (voorbeeldModus) return;
    ev.stopPropagation();
    const startY = ev.clientY;
    const origH = sectie.minHoogtePx || 160;
    const schaal = Math.max(0.4, zoomPct / 100);
    let laatsteH = origH;

    const onMove = (m: PointerEvent) => {
      const dy = (m.clientY - startY) / schaal;
      laatsteH = Math.max(60, Math.min(1600, Math.round(origH + dy)));
      setSectieHoogtePreview({ sectieId: sectie.id, minHoogtePx: laatsteH });
    };
    const onEnd = () => {
      setSectieHoogtePreview(null);
      if (laatsteH !== origH) onUpdateSectie?.(sectie.id, { minHoogtePx: laatsteH });
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onEnd);
      window.removeEventListener('pointercancel', onEnd);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onEnd);
    window.addEventListener('pointercancel', onEnd);
  };

  const startMarqueeSlepen = (ev: RPointerEvent, sectieId: string) => {
    if (voorbeeldModus || ev.button !== 0) return;
    const doek = doekRef.current;
    if (!doek) return;
    const doekRect = doek.getBoundingClientRect();
    const startX = ev.clientX - doekRect.left;
    const startY = ev.clientY - doekRect.top;
    let bewogen = false;

    const onMove = (m: PointerEvent) => {
      const curX = m.clientX - doekRect.left;
      const curY = m.clientY - doekRect.top;
      const w = Math.abs(curX - startX);
      const h = Math.abs(curY - startY);
      if (w > 6 || h > 6) bewogen = true;
      if (!bewogen) return;
      const x = Math.min(startX, curX);
      const y = Math.min(startY, curY);
      setMarquee({ x, y, w, h });
    };

    const onEnd = (m: PointerEvent) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onEnd);
      window.removeEventListener('pointercancel', onEnd);
      if (!bewogen) {
        setMarquee(null);
        return;
      }
      const curX = m.clientX - doekRect.left;
      const curY = m.clientY - doekRect.top;
      const mx1 = Math.min(startX, curX);
      const my1 = Math.min(startY, curY);
      const mx2 = Math.max(startX, curX);
      const my2 = Math.max(startY, curY);

      const geraakt: string[] = [];
      const knopen = doek.querySelectorAll('[data-sb-element]');
      knopen.forEach((node) => {
        const r = node.getBoundingClientRect();
        const rx1 = r.left - doekRect.left;
        const ry1 = r.top - doekRect.top;
        const rx2 = r.right - doekRect.left;
        const ry2 = r.bottom - doekRect.top;
        const snijdt = rx1 <= mx2 && rx2 >= mx1 && ry1 <= my2 && ry2 >= my1;
        const elId = (node as HTMLElement).dataset?.sbElement;
        if (snijdt && elId) geraakt.push(elId);
      });

      setMarquee(null);
      if (geraakt.length > 0) {
        setInterneMultiIds(geraakt);
        onSelectMeerdere?.(sectieId, geraakt);
        onSelectElement(sectieId, geraakt[0]);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onEnd);
    window.addEventListener('pointercancel', onEnd);
  };

  const spawnOfSleepGids = (ev: RPointerEvent, as: 'x' | 'y', bestaandeId?: string) => {
    if (voorbeeldModus || !doekRef.current) return;
    ev.stopPropagation();
    const doekRect = doekRef.current.getBoundingClientRect();
    const id = bestaandeId ?? maakId('gids');
    const berekenPos = (clientX: number, clientY: number) => {
      const raw = as === 'x' ? clientX - doekRect.left : clientY - doekRect.top;
      return Math.max(0, Math.round(raw));
    };

    const onMove = (m: PointerEvent) => {
      const posPx = berekenPos(m.clientX, m.clientY);
      const lijst = actieveGidsen.some((g) => g.id === id)
        ? actieveGidsen.map((g) => (g.id === id ? { ...g, posPx } : g))
        : [...actieveGidsen, { id, as, posPx }];
      bewaarGidsen(lijst);
    };
    const onEnd = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onEnd);
      window.removeEventListener('pointercancel', onEnd);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onEnd);
    window.addEventListener('pointercancel', onEnd);
  };

  const renderElement = (sectie: SiteSectie, el: SiteElement) => {
    const liveDrag = dragPreview?.elementId === el.id ? dragPreview : null;
    const baseS = stijlVoorApparaat(el.stijl, apparaat);
    const bpLayout = layoutVoorApparaat(el, apparaat);
    const s = liveDrag ? { ...baseS, ...liveDrag } : baseS;
    const verborgen = el.stijl.verborgenOp?.includes(apparaat) || bpLayout.verborgen;
    const geselecteerd = !voorbeeldModus && geselecteerdElementId === el.id;
    const multiGeselecteerd = !voorbeeldModus && !geselecteerd && actieveMultiIds.includes(el.id);
    const isDropDoel = dragPreview?.dropTargetId === el.id;
    const isVrij = sectie.indeling === 'vrij';
    const rotatie = liveDrag?.rotatieGraden ?? bpLayout.rotatieGraden ?? s.rotatieGraden ?? s.rotatie ?? 0;
    const masker = el.soort === 'afbeelding' ? zoekAfbeeldingMasker(s.maskerId) : undefined;
    const focal = liveDrag?.focalPoint ?? s.focalPoint ?? { x: 50, y: 50 };
    const passen = s.afbeeldingPassen ?? 'fill';

    const stijlBox: React.CSSProperties = {
      ...maakVeiligeTekstLayoutStijl(),
      background: s.verloop || s.achtergrond,
      color: s.tekstKleur,
      border: s.randKleur || s.randDiktePx !== undefined ? `${s.randDiktePx ?? 1}px solid ${s.randKleur || 'currentColor'}` : undefined,
      borderRadius: s.straalPx !== undefined ? `${s.straalPx}px` : undefined,
      padding: bpLayout.padding
        ? `${bpLayout.padding[0]}px ${bpLayout.padding[1]}px ${bpLayout.padding[2]}px ${bpLayout.padding[3]}px`
        : s.paddingPx !== undefined ? `${s.paddingPx}px` : undefined,
      margin: bpLayout.margin
        ? `${bpLayout.margin[0]}px ${bpLayout.margin[1]}px ${bpLayout.margin[2]}px ${bpLayout.margin[3]}px`
        : undefined,
      fontFamily: s.lettertype,
      fontSize: s.groottePx !== undefined ? `${s.groottePx}px` : undefined,
      fontWeight: s.gewicht,
      lineHeight: s.regelhoogte,
      letterSpacing: s.letterSpatieringPx !== undefined ? `${s.letterSpatieringPx}px` : undefined,
      textTransform: s.tekstTransform,
      textAlign: s.tekstUitlijning,
      textShadow: s.tekstSchaduw,
      WebkitTextStroke: s.tekstRandPx ? `${s.tekstRandPx}px ${s.tekstRandKleur || '#0f172a'}` : undefined,
      width: isVrij
        ? ((liveDrag?.w ?? bpLayout.vrijBreedte ?? s.w) ? `${liveDrag?.w ?? bpLayout.vrijBreedte ?? s.w}px` : (bpLayout.breedte ?? s.breedte))
        : (bpLayout.breedte ?? s.breedte),
      height: bpLayout.hoogte ?? s.hoogte,
      minWidth: bpLayout.minBreedte ?? s.minBreedte ?? 0,
      maxWidth: bpLayout.maxBreedte ?? s.maxBreedte ?? '100%',
      minHeight: s.minHoogte !== undefined ? `${s.minHoogte}px` : bpLayout.minHoogte,
      maxHeight: bpLayout.maxHoogte ?? s.maxHoogte,
      order: bpLayout.order,
      gridColumn: bpLayout.gridKolomStart
        ? `${bpLayout.gridKolomStart} / span ${bpLayout.gridKolomSpan ?? 1}`
        : bpLayout.gridKolomSpan ? `span ${bpLayout.gridKolomSpan}` : undefined,
      gridRow: bpLayout.gridRijStart
        ? `${bpLayout.gridRijStart} / span ${bpLayout.gridRijSpan ?? 1}`
        : undefined,
      opacity: verborgen ? 0.35 : (bpLayout.opacity ?? s.doorzichtigheid),
      transform: rotatie ? `rotate(${rotatie}deg)` : undefined,
      zIndex: bpLayout.zIndex ?? s.zIndex ?? s.z ?? (isVrij ? 1 : undefined),
      boxShadow: s.schaduw === 'zacht' ? '0 8px 22px rgba(15,23,42,.1)' : s.schaduw === 'sterk' ? '0 16px 38px rgba(15,23,42,.2)' : undefined,
      ...(isVrij ? {
        position: 'absolute',
        left: `${liveDrag?.x ?? bpLayout.vrijX ?? s.x ?? 24}px`,
        top: `${liveDrag?.y ?? bpLayout.vrijY ?? s.y ?? 24}px`,
      } : { position: bpLayout.vastgepind ? 'sticky' : 'relative' }),
    };

    const isInline = inlineEditId === el.id;

    let inhoud: React.ReactNode = null;
    if (isInline) {
      inhoud = (
        <BouwerTekstBewerker
          taal={taal}
          element={el}
          onCommit={(payload) => {
            if (onCommitRijkeTekst) {
              onCommitRijkeTekst(el.id, payload);
            } else {
              if (payload.stijlPatch) {
                onUpdateElementStijl(el.id, payload.stijlPatch);
              }
              onCommitInlineEdit(el.id, payload.tekst);
            }
          }}
          onAnnuleren={() => onCommitInlineEdit(el.id, el.tekst || '')}
        />
      );
    } else if (
      el.soort !== 'formulier'
      && (
        (el.variantSoort && KAART_RENDERER_VARIANTEN.has(el.variantSoort))
        || (el.soort === 'vorm' && (Boolean(el.svgBron) || Boolean(el.variantSoort) || !el.tekst))
        || ((el.soort === 'kaart' || el.soort === 'galerij' || el.soort === 'repeater') && Boolean(el.variantSoort))
      )
    ) {
      inhoud = <BouwerKaartRenderer element={el} taal={taal} thema={thema} paginas={paginas} />;
    } else if (el.soort === 'kop') {
      const Tag = (el.tagNaam ?? (`h${Math.min(6, Math.max(1, el.niveau ?? 2))}`)) as 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6' | 'p' | 'span' | 'blockquote';
      if (el.rijkeTekstHtml) {
        inhoud = (
          <Tag
            style={{ margin: 0, fontFamily: s.lettertype || thema.kopLettertype }}
            dir={s.richting}
            dangerouslySetInnerHTML={{ __html: saneerInlineHtml(el.rijkeTekstHtml) }}
          />
        );
      } else {
        inhoud = <Tag style={{ margin: 0, fontFamily: s.lettertype || thema.kopLettertype }} dir={s.richting}>{el.tekst}</Tag>;
      }
    } else if (el.soort === 'tekst') {
      const Tag = (el.tagNaam === 'blockquote' ? 'blockquote' : 'p') as 'p' | 'blockquote';
      if (el.rijkeTekstHtml) {
        inhoud = (
          <Tag
            style={{ margin: 0 }}
            dir={s.richting}
            dangerouslySetInnerHTML={{ __html: saneerInlineHtml(el.rijkeTekstHtml) }}
          />
        );
      } else {
        inhoud = <Tag style={{ margin: 0 }} dir={s.richting}>{el.tekst}</Tag>;
      }
    } else if (el.soort === 'knop') {
      const btnCls = s.knopVariant ? `sb-canvas-knop-inner sb-knop-${s.knopVariant}` : 'sb-canvas-knop-inner';
      inhoud = <span className={btnCls}>{el.tekst}</span>;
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
    } else if (el.soort === 'menu') {
      inhoud = (
        <div className='sb-canvas-menu'>
          {(el.items || []).map((it) => <span key={it.id}>{it.titel}</span>)}
        </div>
      );
    } else if (el.soort === 'galerij') {
      inhoud = (
        <div className='sb-canvas-galerij'>
          {(el.items || []).map((it) => (
            <div key={it.id} className='sb-canvas-gal-item'>
              <strong>{it.titel}</strong>
              {it.tekst && <small>{it.tekst}</small>}
            </div>
          ))}
        </div>
      );
    } else if (el.soort === 'repeater') {
      const b = el.cmsBinding;
      inhoud = (
        <div className='sb-canvas-repeater'>
          <div className='sb-canvas-repeater-kop'>
            <Database size={14} />
            <strong>{b?.titel || el.tekst || (uk ? 'Репітер CMS' : 'CMS-repeater')}</strong>
            <code>{b?.collectieSleutel || 'cms'} · {b?.indeling || 'kaarten'}</code>
          </div>
          <div className='sb-canvas-galerij'>
            {[1, 2, 3].map((n) => (
              <div key={n} className='sb-canvas-gal-item'>
                <strong>{uk ? `Запис CMS #${n}` : `CMS-item #${n}`}</strong>
                <small>{b?.veldMapping.titelVeld || 'titel'} · {b?.veldMapping.prijsVeld || 'prijs'}</small>
              </div>
            ))}
          </div>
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
    } else if (el.soort === 'afbeelding') {
      const imgStijl: React.CSSProperties = {
        width: '100%',
        height: passen === 'proportional' ? 'auto' : '100%',
        objectFit: passen === 'fit' ? 'contain' : 'cover',
        objectPosition: `${focal.x}% ${focal.y}%`,
        clipPath: masker && masker.id !== 'geen' ? masker.clipPathCss : undefined,
      };
      inhoud = el.src
        ? <img src={el.src} alt={el.alt || ''} className='sb-canvas-img' style={imgStijl} />
        : <div className='sb-canvas-img-placeholder' style={{ clipPath: imgStijl.clipPath }}>{el.alt || (uk ? 'Зображення' : 'Afbeelding')}</div>;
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
    }

    return (
      <div
        key={el.id}
        data-sb-element={el.id}
        className={`sb-el ${geselecteerd ? 'is-geselecteerd' : ''} ${multiGeselecteerd ? 'is-multi-geselecteerd' : ''} ${isVrij ? 'is-vrij' : ''} ${isDropDoel ? 'is-drop-doel' : ''} ${bpLayout.vastgepind ? 'is-vastgepind' : ''}`}
        style={stijlBox}
        onClick={(e) => {
          if (voorbeeldModus) return;
          e.stopPropagation();
          if (e.shiftKey) {
            const set = new Set(actieveMultiIds);
            if (set.has(el.id)) set.delete(el.id); else set.add(el.id);
            const lijst = [...set];
            setInterneMultiIds(lijst);
            onSelectMeerdere?.(sectie.id, lijst);
            onSelectElement(sectie.id, lijst[0] ?? el.id);
          } else {
            setInterneMultiIds([el.id]);
            onSelectMeerdere?.(sectie.id, [el.id]);
            onSelectElement(sectie.id, el.id);
          }
        }}
        onDoubleClick={(e) => {
          if (voorbeeldModus) return;
          e.stopPropagation();
          onSelectElement(sectie.id, el.id);
          if (['kop', 'tekst', 'knop', 'kaart', 'vorm'].includes(el.soort)) onStartInlineEdit(el.id);
        }}
        onContextMenu={(e: RMouseEvent) => {
          if (voorbeeldModus) return;
          e.preventDefault();
          e.stopPropagation();
          onSelectElement(sectie.id, el.id);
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
        {geselecteerd && geselecteerdPad && (
          <div className='sb-breadcrumbs' onClick={(e) => e.stopPropagation()}>
            <button type='button' onClick={() => onSelectSectie(geselecteerdPad.sectie.id)}>
              {geselecteerdPad.sectie.naam}
            </button>
            {geselecteerdPad.keten.map((knoop) => (
              <span key={knoop.id}>
                {' › '}
                <button type='button' onClick={() => onSelectElement(geselecteerdPad.sectie.id, knoop.id)}>
                  {knoop.naam || knoop.soort}
                </button>
              </span>
            ))}
          </div>
        )}
        {inhoud}
        {geselecteerd && !inlineEditId && (
          <>
            <span
              className='sb-rotatie-greep'
              data-sb-rotatie-greep={el.id}
              title={uk ? 'Повернути (°)' : 'Roteren (°)'}
              onPointerDown={(e) => startVrijSlepen(e, sectie, el, 'rotatie')}
            >
              <RotateCw size={10} />
            </span>
            {RESIZE_GREPEN.map((g) => (
              <span key={g} className={`sb-greep is-${g}`} onPointerDown={(e) => startVrijSlepen(e, sectie, el, g)} />
            ))}
          </>
        )}
      </div>
    );
  };

  const apparaatBreedte = apparaat === 'telefoon' ? BREAKPOINT_BREEDTE_PX.telefoon : apparaat === 'tablet' ? BREAKPOINT_BREEDTE_PX.tablet : 1140;
  const ctxElement = ctxMenu?.elementId ? zoekElementMetPad(actiefPagina.secties, ctxMenu.elementId)?.element : undefined;
  const ctxSectieIdx = ctxMenu ? actiefPagina.secties.findIndex((s) => s.id === ctxMenu.sectieId) : 0;
  const ctxSectie = ctxMenu ? actiefPagina.secties[ctxSectieIdx] : undefined;

  const merkInlineVars = useMemo(() => {
    const vars: Record<string, string> = {};
    if (!merkCssVariabelen) return vars;
    const re = /(--sb-[a-z0-9-]+)\s*:\s*([^;{}]+)/gi;
    let m: RegExpExecArray | null;
    while ((m = re.exec(merkCssVariabelen)) !== null) {
      vars[m[1]] = m[2].trim();
    }
    return vars;
  }, [merkCssVariabelen]);

  return (
    <div
      className='sb-canvas-gebied'
      style={merkInlineVars as React.CSSProperties}
      ref={frameRef}
      onClick={() => { onSelectSectie(null); setInterneMultiIds([]); setPagMenuOpen(false); }}
    >

      {/* Шапка браузерної рамки */}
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

        <div className='sb-browser-apparaten' role='group' aria-label={uk ? 'Перемикач екранів' : 'Apparaten'}>
          <button type='button' className={apparaat === 'computer' ? 'is-actief' : ''} title={uk ? 'Комп’ютер (1280px)' : 'Computer (1280px)'} onClick={() => onChangeApparaat('computer')}><Monitor size={15} /></button>
          <button type='button' className={apparaat === 'tablet' ? 'is-actief' : ''} title={uk ? 'Планшет (768px)' : 'Tablet (768px)'} onClick={() => onChangeApparaat('tablet')}><Tablet size={15} /></button>
          <button type='button' className={apparaat === 'telefoon' ? 'is-actief' : ''} title={uk ? 'Телефон (390px)' : 'Telefoon (390px)'} onClick={() => onChangeApparaat('telefoon')}><Smartphone size={15} /></button>
        </div>
      </div>

      {/* Полотно сайту з масштабом, 1cqw контейнером, лінійками, напрямними та ласо */}
      <div className='sb-doek-scroll'>
        <div
          ref={doekRef}
          data-sb-canvas-isolatie={canvasIsolatie}
          className={`sb-doek-kader is-${apparaat}`}
          style={{
            ...(merkInlineVars as React.CSSProperties),
            width: `${apparaatBreedte}px`,
            transform: zoomPct !== 100 ? `scale(${zoomPct / 100})` : undefined,
            transformOrigin: 'top center',
            background: thema.achtergrond,
            color: thema.tekst,
            fontFamily: thema.tekstLettertype,
            paddingTop: toonLinealen ? '20px' : undefined,
            paddingLeft: toonLinealen ? '20px' : undefined,
          }}
        >
          {toonLinealen && !voorbeeldModus && (
            <>
              <div
                className='sb-lineaal-boven'
                title={uk ? 'Потягніть униз, щоб додати горизонтальну напрямну' : 'Sleep omlaag voor een horizontale hulplijn'}
                onPointerDown={(e) => spawnOfSleepGids(e, 'y')}
              >
                {Array.from({ length: 24 }).map((_, i) => (
                  <span key={i} className='sb-lineaal-tik'>{i * 50}</span>
                ))}
              </div>
              <div
                className='sb-lineaal-links'
                title={uk ? 'Потягніть праворуч, щоб додати вертикальну напрямну' : 'Sleep naar rechts voor een verticale hulplijn'}
                onPointerDown={(e) => spawnOfSleepGids(e, 'x')}
              >
                {Array.from({ length: 24 }).map((_, i) => (
                  <span key={i} className='sb-lineaal-tik'>{i * 50}</span>
                ))}
              </div>
            </>
          )}

          {!voorbeeldModus && actieveGidsen.map((g) => (
            <div
              key={g.id}
              data-sb-gids={g.id}
              className={`sb-gids-lijn is-${g.as}`}
              style={g.as === 'x' ? { left: `${g.posPx}px` } : { top: `${g.posPx}px` }}
              title={uk ? 'Подвійний клік видаляє напрямну' : 'Dubbelklik om hulplijn te verwijderen'}
              onPointerDown={(e) => spawnOfSleepGids(e, g.as, g.id)}
              onDoubleClick={(e) => {
                e.stopPropagation();
                bewaarGidsen(actieveGidsen.filter((x) => x.id !== g.id));
              }}
            >
              <span>{g.posPx}px</span>
            </div>
          ))}

          {roosterZichtbaar && roosterInstelling.modus === 'kolommen' && (
            <div className='sb-leidraden-12' aria-hidden='true'>
              {Array.from({ length: 12 }).map((_, i) => <span key={i} />)}
            </div>
          )}
          {roosterZichtbaar && (roosterInstelling.modus === 'blokken' || roosterInstelling.modus === 'stippen') && (
            <div className={`sb-overlay-rooster is-${roosterInstelling.modus}`} aria-hidden='true' />
          )}

          {marquee && (
            <div
              data-testid='sb-marquee'
              className='sb-marquee-lasso'
              style={{ left: `${marquee.x}px`, top: `${marquee.y}px`, width: `${marquee.w}px`, height: `${marquee.h}px` }}
            />
          )}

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
            const effectieveHoogte = sectieHoogtePreview?.sectieId === s.id ? sectieHoogtePreview.minHoogtePx : s.minHoogtePx;
            const innerStijl: React.CSSProperties = s.indeling === 'raster'
              ? { display: 'grid', gridTemplateColumns: `repeat(${apparaat === 'telefoon' ? 1 : (s.kolommen ?? 3)}, minmax(0, 1fr))`, gap: `${s.gapPx}px`, maxWidth: `${s.maxBreedtePx}px` }
              : s.indeling === 'rij'
                ? { display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: `${s.gapPx}px`, maxWidth: `${s.maxBreedtePx}px` }
                : s.indeling === 'vrij'
                  ? { position: 'relative', minHeight: `${effectieveHoogte}px`, maxWidth: `${s.maxBreedtePx}px` }
                  : { display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: `${s.gapPx}px`, maxWidth: `${s.maxBreedtePx}px` };

            return (
              <section
                key={s.id}
                data-sb-sectie={s.id}
                className={`sb-sectie ${geselecteerd ? 'is-geselecteerd' : ''} ${s.vastgepind ? 'is-vastgepind' : ''}`}
                style={{
                  background: s.verloop || s.achtergrond,
                  color: s.tekstKleur || thema.tekst,
                  padding: `${s.paddingY}px ${s.paddingX}px`,
                  minHeight: `${effectieveHoogte}px`,
                  opacity: s.verborgenOp?.includes(apparaat) ? 0.35 : 1,
                  borderBottom: s.verdelerOnder === true ? `1px solid ${thema.rand}` : undefined,
                }}
                onPointerDown={(e) => startMarqueeSlepen(e, s.id)}
                onClick={(e) => {
                  if (voorbeeldModus) return;
                  e.stopPropagation();
                  setInterneMultiIds([]);
                  onSelectSectie(s.id);
                }}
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
                {geselecteerd && (
                  <>
                    <div className='sb-sec-badge'>
                      <span>{s.naam}</span>
                      {s.isMaster && <em className='sb-master-pil'>Master</em>}
                    </div>
                    <div className='sb-sec-rail' onClick={(e) => e.stopPropagation()}>
                      <button type='button' title={uk ? 'Угору' : 'Omhoog'} disabled={idx === 0} onClick={() => onVerplaatsSectie(s.id, -1)}><ArrowUp size={13} /></button>
                      <button type='button' title={uk ? 'Униз' : 'Omlaag'} disabled={idx === actiefPagina.secties.length - 1} onClick={() => onVerplaatsSectie(s.id, 1)}><ArrowDown size={13} /></button>
                      <button type='button' title={uk ? 'Дублювати розділ' : 'Sectie dupliceren'} onClick={() => onDupliceerSectie(s.id)}><Copy size={13} /></button>
                      <button
                        type='button'
                        title={actiefPagina.secties.length <= 1 ? (uk ? 'Не можна видалити єдиний розділ' : 'Laatste sectie kan niet worden verwijderd') : (uk ? 'Видалити розділ' : 'Sectie verwijderen')}
                        disabled={actiefPagina.secties.length <= 1}
                        onClick={() => actiefPagina.secties.length > 1 && onVerwijderSectie(s.id)}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </>
                )}

                <div className='sb-sectie-inner' style={innerStijl}>
                  {s.kinderen.map((el) => renderElement(s, el))}
                  {geselecteerd && s.indeling === 'vrij' && smartGids?.x !== undefined && (
                    <span className='sb-smart-x' style={{ left: `${smartGids.x}px` }} />
                  )}
                  {geselecteerd && s.indeling === 'vrij' && smartGids?.y !== undefined && (
                    <span className='sb-smart-y' style={{ top: `${smartGids.y}px` }} />
                  )}
                </div>

                {!voorbeeldModus && (
                  <>
                    <span
                      className='sb-sectie-hoogte-greep'
                      data-sb-sectie-hoogte-greep={s.id}
                      title={uk ? 'Потягніть висоту розділу' : 'Sectiehoogte slepen'}
                      onPointerDown={(e) => startSectieHoogteSlepen(e, s)}
                    />
                    <button
                      type='button'
                      className='sb-tussen-toevoegen'
                      onClick={(e) => { e.stopPropagation(); onInsertSectieNa(idx + 1); }}
                    >
                      <Plus size={12} /> {uk ? 'Додати розділ' : 'Sectie toevoegen'}
                    </button>
                  </>
                )}
                <SectieVerdelerPreview verdeler={s.verdelerOnder} />
              </section>
            );
          })}
        </div>
      </div>

      {ctxMenu && (
        <BouwerSnelMenu
          taal={taal}
          x={ctxMenu.x}
          y={ctxMenu.y}
          sectieId={ctxMenu.sectieId}
          elementId={ctxMenu.elementId}
          elementSoort={ctxElement?.soort}
          sectieIndex={ctxSectieIdx}
          totaalSecties={actiefPagina.secties.length}
          sectieVerborgenOpApparaat={Boolean(ctxSectie?.verborgenOp?.includes(apparaat))}
          sectieVastgepind={Boolean(ctxSectie?.vastgepind)}
          elementVerborgenOpApparaat={Boolean(ctxElement?.stijl.verborgenOp?.includes(apparaat))}
          elementVastgepind={Boolean(ctxElement?.vastgepind ?? ctxElement?.stijl.vastgepind)}
          geselecteerdeAantal={actieveMultiIds.length}
          heeftElementKopie={heeftElementKopie}
          heeftStijlKopie={heeftStijlKopie}
          onSluiten={() => setCtxMenu(null)}
          onBewerkTekst={(id) => onStartInlineEdit(id)}
          onKnippen={onKnipElement}
          onKopieerElement={onKopieerElement}
          onPlakElement={onPlakElement}
          onDupliceerElement={(id) => onDupliceerElement(id)}
          onGroepeer={onGroepeer ? (sId) => onGroepeer(sId, actieveMultiIds) : undefined}
          onDegroepeer={onDegroepeer}
          onUitlijnen={onUitlijnen ? (sId, as) => onUitlijnen(sId, actieveMultiIds, as) : undefined}
          onKopieerStijl={onKopieerStijl}
          onPlakStijl={onPlakStijl}
          onZIndexStap={(id, delta) => {
            if (!ctxElement) return;
            const cur = ctxElement.stijl.zIndex ?? ctxElement.stijl.z ?? 1;
            const nextZ = Math.max(0, Math.min(999, cur + delta));
            onUpdateElementStijl(id, { zIndex: nextZ, z: nextZ });
          }}
          onTogglePinElement={(id) => {
            const cur = Boolean(ctxElement?.vastgepind ?? ctxElement?.stijl.vastgepind);
            onUpdateElementStijl(id, { vastgepind: !cur });
          }}
          onToggleVerbergElement={(id) => {
            const lijst = new Set(ctxElement?.stijl.verborgenOp ?? []);
            if (lijst.has(apparaat)) lijst.delete(apparaat); else lijst.add(apparaat);
            onUpdateElementStijl(id, { verborgenOp: [...lijst] });
          }}
          onVerwijderElement={(id) => onVerwijderElement(id)}
          onDupliceerSectie={(sId) => onDupliceerSectie(sId)}
          onVerplaatsSectie={(sId, dir) => onVerplaatsSectie(sId, dir)}
          onToggleVerbergSectie={(sId) => {
            if (!ctxSectie || !onUpdateSectie) return;
            const lijst = new Set(ctxSectie.verborgenOp ?? []);
            if (lijst.has(apparaat)) lijst.delete(apparaat); else lijst.add(apparaat);
            onUpdateSectie(sId, { verborgenOp: [...lijst] });
          }}
          onTogglePinSectie={(sId) => {
            if (!ctxSectie || !onUpdateSectie) return;
            onUpdateSectie(sId, { vastgepind: !ctxSectie.vastgepind });
          }}
          onVerwijderSectie={(sId) => onVerwijderSectie(sId)}
          onVraagAi={onOpenAiVoorSelectie}
        />
      )}
    </div>
  );
}
