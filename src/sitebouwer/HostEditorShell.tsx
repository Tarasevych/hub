// SITEBOUWER-006 / SITEBOUWER-009 — повноцінний живий візуальний редактор нашого існуючого сайту Mijn Ruimte у стилі Wix Harmony.
// Працює поверх будь-якої сторінки (hub, ai, mail, cloud, crm, huis…): клік по будь-якому блоку/кнопці/тексту,
// складених заголовках/кнопках, перетягування, зміна кольорів/шрифтів/відступів/порядку/посилань, приховування, вставка секцій/форм/CMS/ШІ-віджетів і власних сторінок.
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import './sitebouwer.css';
import './host-editor.css';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Check,
  Code2,
  Columns3,
  Eye,
  EyeOff,
  History,
  Layers,
  LayoutGrid,
  Monitor,
  Move,
  Paintbrush,
  Pencil,
  Plus,
  Redo2,
  Rocket,
  RotateCcw,
  Rows3,
  Save,
  Smartphone,
  Sparkles,
  Tablet,
  Trash2,
  Undo2,
  Wand2,
  X,
} from 'lucide-react';
import { berekenContrast, kiesContrastKleur } from '../../shared/sitebouwer-audit';
import { MENU_CATALOG } from '../menu-voorkeuren';
import { serviceTabLabel } from '../dienst-tab-labels';
import {
  HOST_SLOT_LABELS,
  haalHostPagina,
  herstelHostPagina,
  maakLeegHostOntwerp,
  normaliseerHostPaginaSleutel,
  pasHostElementOverrideToe,
  updateHostSectie,
  verplaatsHostSectie,
  verwijderHostElementOverride,
  verwijderHostSectie,
  voegHostSectieToe,
  type HostElementOverride,
  type HostRevisieInfo,
  type HostSiteOntwerp,
  type HostSlotPlaats,
} from '../../shared/sitebouwer-host-model';
import {
  maakId,
  veiligeAfbeeldingSrc,
  veiligeHref,
  voegElementToeAanSectie,
  verwijderElement as verwijderSectieElement,
  wijzigElement,
  zoekElement,
  type BouwerApparaat,
  type BouwerTaal,
  type ElementStijl,
  type SiteElement,
  type SiteElementSoort,
  type SitePagina,
  type SiteSectie,
  type SiteThemaTokens,
} from '../../shared/sitebouwer-model';
import {
  BRAND_KITS,
  SECTIE_SJABLONEN,
  maakNieuwElement,
  maakSectieVanSjabloon,
  themaVoor,
} from '../../shared/sitebouwer-sjablonen';
import {
  bepaalDomHrefInvoerActie,
  berekenElementSleutel,
  berekenSelectieKaderRect,
  bouwCustomPaginaUrl,
  bouwUrlZonderSbEdit,
  isHostUiElement,
  leesCompositeHostTekst,
  leesElementLabel,
  magCompositeTekstInlineVervangen,
  magTekstInlineVervangen,
  pasHostOverridesOpDomToe,
  pasHostThemaToe,
  resetHostOverridesUitDom,
} from './HostDomApplicator';
import HostSectieSlot from './HostSectieSlot';
import { hostSiteKlant } from './sitebouwer-client';

export interface HostEditorOverlayProps {
  lang: BouwerTaal;
  current: string;
  activeTab: string;
  signedOut: boolean;
  vlagAan: boolean;
  tabContext: string;
  workspaceEl: HTMLElement | null;
  bewerkModus: boolean;
  onSetBewerkModus: (v: boolean) => void;
  onKanBewerkenChange?: (kan: boolean) => void;
  children: ReactNode;
}

type ZijPaneel = 'toevoegen' | 'lagen' | 'paginas' | 'thema' | 'revisies' | 'ai' | null;

const MAX_UNDO = 30;
const ELEMENT_SOORTEN: Array<{ soort: SiteElementSoort; uk: string; nl: string }> = [
  { soort: 'kop', uk: 'Заголовок', nl: 'Koptekst' },
  { soort: 'tekst', uk: 'Текст', nl: 'Tekst' },
  { soort: 'knop', uk: 'Кнопка', nl: 'Knop' },
  { soort: 'kaart', uk: 'Картка', nl: 'Kaart' },
  { soort: 'galerij', uk: 'Галерея', nl: 'Galerij' },
  { soort: 'formulier', uk: 'Форма', nl: 'Formulier' },
  { soort: 'afbeelding', uk: 'Зображення', nl: 'Afbeelding' },
  { soort: 'widget-zandbak', uk: 'ШІ-віджет HTML/CSS/JS', nl: 'AI-widget HTML/CSS/JS' },
];

const LETTERTYPE_OPTIES: Array<{ label: string; waarde: string }> = [
  { label: 'System Sans', waarde: '"Segoe UI", system-ui, -apple-system, sans-serif' },
  { label: 'Georgia Serif', waarde: 'Georgia, "Times New Roman", serif' },
  { label: 'Inter / Modern', waarde: 'Inter, "Segoe UI", system-ui, sans-serif' },
  { label: 'Monospace', waarde: '"JetBrains Mono", ui-monospace, monospace' },
];

export default function HostEditorOverlay({
  lang, current, activeTab, signedOut, vlagAan, tabContext, workspaceEl,
  bewerkModus, onSetBewerkModus, onKanBewerkenChange, children,
}: HostEditorOverlayProps) {
  const uk = lang === 'uk';
  const paginaSleutel = useMemo(
    () => normaliseerHostPaginaSleutel(`${current || 'hub'}:${activeTab || 'overview'}`),
    [current, activeTab],
  );
  const paginaBadgeTekst = useMemo(() => {
    const dienstId = current || 'hub';
    const tabId = activeTab || 'overview';
    const dienstNaam = MENU_CATALOG.find((e) => e.id === dienstId || e.target === dienstId)?.[lang] || dienstId;
    const tabNaam = serviceTabLabel(tabId, lang) || tabId;
    return tabNaam && tabNaam.toLowerCase() !== dienstNaam.toLowerCase() ? `${dienstNaam} · ${tabNaam}` : dienstNaam;
  }, [current, activeTab, lang]);

  const [magBewerken, setMagBewerken] = useState(false);
  const [actief, setActief] = useState(false);
  const [concept, setConcept] = useState<HostSiteOntwerp>(() => maakLeegHostOntwerp());
  const [gepubliceerd, setGepubliceerd] = useState<HostSiteOntwerp | null>(null);
  const [revisies, setRevisies] = useState<HostRevisieInfo[]>([]);

  const [undoStack, setUndoStack] = useState<HostSiteOntwerp[]>([]);
  const [redoStack, setRedoStack] = useState<HostSiteOntwerp[]>([]);
  const [bewaarStatus, setBewaarStatus] = useState<'idle' | 'concept' | 'bezig' | 'opgeslagen' | 'fout'>('idle');
  const [melding, setMelding] = useState<string | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const conceptRef = useRef<HostSiteOntwerp>(concept);
  const undoRef = useRef<HostSiteOntwerp[]>([]);
  const redoRef = useRef<HostSiteOntwerp[]>([]);
  const editSeqRef = useRef(0);
  conceptRef.current = concept;
  undoRef.current = undoStack;
  redoRef.current = redoStack;

  const clearPendingSave = useCallback(() => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
  }, []);

  // Режим редагування: вибір DOM-елемента або вставленої секції
  const [voorbeeldModus, setVoorbeeldModus] = useState(false);
  const [apparaat, setApparaat] = useState<BouwerApparaat>('computer');
  const [zijPaneel, setZijPaneel] = useState<ZijPaneel>(null);
  const [doelSlot, setDoelSlot] = useState<HostSlotPlaats>('onder-held');
  const [doelSectieVoorEl, setDoelSectieVoorEl] = useState<string | null>(null);
  const [laagScope, setLaagScope] = useState<string>(paginaSleutel);
  const [zwevendeInspectSleutel, setZwevendeInspectSleutel] = useState<string | null>(null);
  const [inspectKader, setInspectKader] = useState<{
    inTopbar: boolean;
    rect: { left: number; top: number; width: number; height: number };
  } | null>(null);
  const [isSmalViewport, setIsSmalViewport] = useState<boolean>(() => (
    typeof window !== 'undefined' ? window.innerWidth <= 820 : false
  ));

  const rootRef = useRef<HTMLDivElement | null>(null);
  const inhoudSchilRef = useRef<HTMLDivElement | null>(null);
  const kaderRef = useRef<HTMLDivElement | null>(null);
  const selectedElRef = useRef<HTMLElement | null>(null);

  const [geselecteerdDom, setGeselecteerdDom] = useState<{
    sleutel: string;
    label: string;
    inTopbar: boolean;
    rect: { left: number; top: number; width: number; height: number };
    kanTekst: boolean;
    huidigTekst: string;
    huidigHref: string;
  } | null>(null);
  const [inlineDomTekst, setInlineDomTekst] = useState<string | null>(null);
  const [domHrefTekst, setDomHrefTekst] = useState<string | null>(null);
  const [geselecteerdSectieId, setGeselecteerdSectieId] = useState<string | null>(null);
  const [geselecteerdElementId, setGeselecteerdElementId] = useState<string | null>(null);
  const [inlineInvoegTekst, setInlineInvoegTekst] = useState<string | null>(null);
  const [zandbakCodeOpen, setZandbakCodeOpen] = useState(false);
  const sbEditVerwerktRef = useRef(false);
  const prevBewerkModusRef = useRef(bewerkModus);

  useEffect(() => {
    setLaagScope(paginaSleutel);
  }, [paginaSleutel]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const meetBreedte = () => {
      const elBreedte = rootRef.current?.clientWidth;
      const w = elBreedte && elBreedte > 0 ? elBreedte : window.innerWidth;
      setIsSmalViewport(w < 820);
    };
    meetBreedte();
    window.addEventListener('resize', meetBreedte);
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && rootRef.current) {
      ro = new ResizeObserver(meetBreedte);
      ro.observe(rootRef.current);
    }
    return () => {
      window.removeEventListener('resize', meetBreedte);
      ro?.disconnect();
    };
  }, []);

  // Власні сторінки + синхронізація ?sb_pag у URL без поломки звичайних вкладок hub
  const [actiefCustomPagId, setActiefCustomPagId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const p = new URLSearchParams(window.location.search).get('sb_pag');
    return p || null;
  });
  const [nieuwePaginaTitel, setNieuwePaginaTitel] = useState('');

  const kiesCustomPagina = useCallback((nextId: string | null) => {
    setActiefCustomPagId(nextId);
    selectedElRef.current = null;
    setGeselecteerdDom(null);
    setGeselecteerdSectieId(null);
    setGeselecteerdElementId(null);
    setInlineDomTekst(null);
    setDomHrefTekst(null);
    setInlineInvoegTekst(null);
    setZandbakCodeOpen(false);
    if (typeof window !== 'undefined') {
      const volgendeUrl = bouwCustomPaginaUrl(window.location.href, nextId);
      if (volgendeUrl !== null) {
        window.history.replaceState(window.history.state, '', volgendeUrl);
      }
    }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onSluit = () => kiesCustomPagina(null);
    window.addEventListener('sb:host-sluit-custom-pag', onSluit);
    return () => window.removeEventListener('sb:host-sluit-custom-pag', onSluit);
  }, [kiesCustomPagina]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const volgendeUrl = bouwCustomPaginaUrl(window.location.href, actiefCustomPagId);
    if (volgendeUrl !== null) {
      window.history.replaceState(window.history.state, '', volgendeUrl);
    }
  }, [actiefCustomPagId]);

  const prevPaginaSleutelRef = useRef(paginaSleutel);
  useEffect(() => {
    if (prevPaginaSleutelRef.current === paginaSleutel) return;
    prevPaginaSleutelRef.current = paginaSleutel;
    if (typeof window === 'undefined') return;
    const qp = new URLSearchParams(window.location.search).get('sb_pag') || null;
    if (qp !== actiefCustomPagId) {
      setActiefCustomPagId(qp);
      setGeselecteerdDom(null);
      setGeselecteerdSectieId(null);
      setGeselecteerdElementId(null);
      setInlineDomTekst(null);
      setDomHrefTekst(null);
      setInlineInvoegTekst(null);
      setZandbakCodeOpen(false);
    }
  }, [paginaSleutel, actiefCustomPagId]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onPopState = () => {
      const qp = new URLSearchParams(window.location.search).get('sb_pag') || null;
      setActiefCustomPagId(qp);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // ШІ-майстер
  const [aiOpdracht, setAiOpdracht] = useState('');
  const [aiModus, setAiModus] = useState<'pagina' | 'widget' | 'thema'>('pagina');
  const [aiBezig, setAiBezig] = useState(false);
  const [aiPreview, setAiPreview] = useState<{
    samenvatting: string;
    bron: string;
    origineel: HostSiteOntwerp;
    kandidaat: HostSiteOntwerp;
  } | null>(null);

  const herlaad = useCallback(async () => {
    if (!vlagAan) return;
    try {
      const res = await hostSiteKlant.actief(tabContext);
      setActief(Boolean(res.actief));
      const kan = Boolean(res.magBewerken);
      setMagBewerken(kan);
      onKanBewerkenChange?.(kan);
      setGepubliceerd(res.gepubliceerd ?? null);
      if (kan && res.concept) {
        conceptRef.current = res.concept;
        setConcept(res.concept);
      }
      if (Array.isArray(res.revisies)) setRevisies(res.revisies);
    } catch {
      // Публічний або тимчасовий збій мережі не ламає основний сайт
    }
  }, [vlagAan, tabContext, onKanBewerkenChange]);

  useEffect(() => {
    void herlaad();
  }, [herlaad]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!sbEditVerwerktRef.current) {
      const qp = new URLSearchParams(window.location.search);
      if (qp.get('sb_edit') === '1' && magBewerken) {
        sbEditVerwerktRef.current = true;
        if (!bewerkModus) onSetBewerkModus(true);
      }
    }
    if (prevBewerkModusRef.current && !bewerkModus) {
      setVoorbeeldModus(false);
      setZwevendeInspectSleutel(null);
      const zonder = bouwUrlZonderSbEdit(window.location.href);
      if (zonder !== null) {
        window.history.replaceState(window.history.state, '', zonder);
      }
    }
    prevBewerkModusRef.current = bewerkModus;
  }, [magBewerken, bewerkModus, onSetBewerkModus]);

  const zichtbaarOntwerp = useMemo<HostSiteOntwerp | null>(() => {
    if (aiPreview) return aiPreview.kandidaat;
    if (magBewerken && bewerkModus) return concept;
    return gepubliceerd;
  }, [aiPreview, magBewerken, bewerkModus, concept, gepubliceerd]);

  const basisThema: SiteThemaTokens = useMemo(
    () => ({ ...themaVoor('harmony-warm'), ...(zichtbaarOntwerp?.thema || {}) }),
    [zichtbaarOntwerp?.thema],
  );

  // Накладаємо тему та перевизначення DOM наживо і стежимо за змінами React-дерева
  useEffect(() => {
    if (!actief || !zichtbaarOntwerp) return;
    const globaalOv = zichtbaarOntwerp.paginas.globaal?.elementen ?? {};
    const paginaOv = zichtbaarOntwerp.paginas[paginaSleutel]?.elementen ?? {};
    const alleOv = { ...globaalOv, ...paginaOv };

    const cleanupThema = pasHostThemaToe(zichtbaarOntwerp.thema);
    let cleanupDom = pasHostOverridesOpDomToe(alleOv, apparaat, bewerkModus && !voorbeeldModus);

    let raf = 0;
    const rootTarget = workspaceEl ?? document.body;
    let obs: MutationObserver | null = null;
    const herpas = () => {
      raf = 0;
      obs?.disconnect();
      cleanupDom();
      cleanupDom = pasHostOverridesOpDomToe(alleOv, apparaat, bewerkModus && !voorbeeldModus);
      obs?.observe(rootTarget, { childList: true, subtree: true });
    };
    obs = Object.keys(alleOv).length > 0
      ? new MutationObserver(() => {
          if (!raf) raf = window.requestAnimationFrame(herpas);
        })
      : null;
    obs?.observe(rootTarget, { childList: true, subtree: true });

    return () => {
      if (raf) window.cancelAnimationFrame(raf);
      obs?.disconnect();
      cleanupDom();
      cleanupThema();
    };
  }, [actief, zichtbaarOntwerp, paginaSleutel, apparaat, bewerkModus, voorbeeldModus, workspaceEl]);

  const bewaarConceptNu = useCallback(async (doelDoc: HostSiteOntwerp, bron: 'handmatig' | 'ai' = 'handmatig', omschrijving?: string): Promise<boolean> => {
    if (!magBewerken) return false;
    clearPendingSave();
    const seqAtSend = editSeqRef.current;
    setBewaarStatus('bezig');
    try {
      const ant = await hostSiteKlant.bewaren(tabContext, {
        doc: doelDoc,
        verwachteVersie: doelDoc.versie,
        bron,
        omschrijving,
      });
      if (editSeqRef.current === seqAtSend) {
        conceptRef.current = ant.concept;
        setConcept(ant.concept);
        setBewaarStatus('opgeslagen');
      } else {
        const merged = { ...conceptRef.current, versie: ant.concept.versie, status: ant.concept.status };
        conceptRef.current = merged;
        setConcept(merged);
        setBewaarStatus('concept');
        saveTimerRef.current = window.setTimeout(() => {
          void bewaarConceptNu(conceptRef.current);
        }, 450);
      }
      if (ant.revisie) setRevisies((r) => [ant.revisie!, ...r]);
      return true;
    } catch (err) {
      setBewaarStatus('fout');
      setMelding(err instanceof Error ? err.message : String(err));
      return false;
    }
  }, [magBewerken, tabContext, clearPendingSave]);

  const commitConcept = useCallback((updater: (prev: HostSiteOntwerp) => HostSiteOntwerp) => {
    const prev = conceptRef.current;
    const next = updater(prev);
    editSeqRef.current += 1;
    conceptRef.current = next;
    setConcept(next);
    const nextUndo = [...undoRef.current.slice(-(MAX_UNDO - 1)), prev];
    undoRef.current = nextUndo;
    redoRef.current = [];
    setUndoStack(nextUndo);
    setRedoStack([]);
    setBewaarStatus('concept');
    clearPendingSave();
    saveTimerRef.current = window.setTimeout(() => {
      void bewaarConceptNu(conceptRef.current);
    }, 650);
  }, [bewaarConceptNu, clearPendingSave]);

  const undo = useCallback(() => {
    const u = undoRef.current;
    if (!u.length) return;
    const huidig = conceptRef.current;
    const vorig = { ...u[u.length - 1], versie: huidig.versie };
    const nextUndo = u.slice(0, -1);
    const nextRedo = [huidig, ...redoRef.current.slice(0, MAX_UNDO - 1)];
    editSeqRef.current += 1;
    conceptRef.current = vorig;
    undoRef.current = nextUndo;
    redoRef.current = nextRedo;
    setUndoStack(nextUndo);
    setRedoStack(nextRedo);
    setConcept(vorig);
    setBewaarStatus('concept');
    clearPendingSave();
    saveTimerRef.current = window.setTimeout(() => { void bewaarConceptNu(conceptRef.current); }, 650);
  }, [bewaarConceptNu, clearPendingSave]);

  const redo = useCallback(() => {
    const r = redoRef.current;
    if (!r.length) return;
    const huidig = conceptRef.current;
    const volgend = { ...r[0], versie: huidig.versie };
    const nextRedo = r.slice(1);
    const nextUndo = [...undoRef.current.slice(-(MAX_UNDO - 1)), huidig];
    editSeqRef.current += 1;
    conceptRef.current = volgend;
    undoRef.current = nextUndo;
    redoRef.current = nextRedo;
    setUndoStack(nextUndo);
    setRedoStack(nextRedo);
    setConcept(volgend);
    setBewaarStatus('concept');
    clearPendingSave();
    saveTimerRef.current = window.setTimeout(() => { void bewaarConceptNu(conceptRef.current); }, 650);
  }, [bewaarConceptNu, clearPendingSave]);

  useEffect(() => () => clearPendingSave(), [clearPendingSave]);

  const berekenDomRect = useCallback((el: HTMLElement, inTopbar: boolean) => {
    const r = el.getBoundingClientRect();
    if (!inTopbar) {
      const schil = inhoudSchilRef.current;
      if (schil) {
        const sr = schil.getBoundingClientRect();
        return berekenSelectieKaderRect(r, sr, {
          scrollLeft: schil.scrollLeft,
          scrollTop: schil.scrollTop,
          clientLeft: schil.clientLeft,
          clientTop: schil.clientTop,
        });
      }
      return { left: r.left, top: r.top, width: r.width, height: r.height };
    }

    let container: HTMLElement | null = (
      kaderRef.current?.classList.contains('is-topbar')
        ? (kaderRef.current.offsetParent as HTMLElement | null)
        : null
    ) ?? null;
    if (!container && typeof window !== 'undefined') {
      let p = el.closest('.canonical-topbar')?.parentElement ?? null;
      while (p && p !== document.documentElement) {
        const cs = window.getComputedStyle(p);
        const heeftContainingBlock = cs.position !== 'static'
          || (cs.transform && cs.transform !== 'none')
          || (cs.perspective && cs.perspective !== 'none')
          || (cs.filter && cs.filter !== 'none')
          || (cs.contain && /(layout|paint|strict|content)/.test(cs.contain));
        if (heeftContainingBlock) {
          container = p;
          break;
        }
        p = p.parentElement;
      }
      if (!container) container = document.documentElement;
    }
    if (container) {
      const cr = container.getBoundingClientRect();
      return berekenSelectieKaderRect(r, cr, {
        scrollLeft: container.scrollLeft,
        scrollTop: container.scrollTop,
        clientLeft: container.clientLeft,
        clientTop: container.clientTop,
      });
    }
    return { left: r.left, top: r.top, width: r.width, height: r.height };
  }, []);

  const selecteerDomElement = useCallback((doel: HTMLElement, voorafSleutel?: string) => {
    const sleutel = voorafSleutel || berekenElementSleutel(doel);
    const inTopbar = Boolean(doel.closest('.canonical-topbar'));
    selectedElRef.current = doel;
    const rect = berekenDomRect(doel, inTopbar);
    const bestaande = haalHostPagina(conceptRef.current, paginaSleutel).elementen[sleutel];
    const kanTekst = magTekstInlineVervangen(doel) || magCompositeTekstInlineVervangen(doel);

    setGeselecteerdSectieId(null);
    setGeselecteerdElementId(null);
    setInlineDomTekst(null);
    setDomHrefTekst(null);
    setInlineInvoegTekst(null);
    setZandbakCodeOpen(false);
    setGeselecteerdDom({
      sleutel,
      label: bestaande?.label || leesElementLabel(doel),
      inTopbar,
      rect,
      kanTekst,
      huidigTekst: kanTekst ? leesCompositeHostTekst(doel) : (doel.textContent || '').trim(),
      huidigHref: doel.tagName === 'A' ? (doel.getAttribute('href') || '') : '',
    });
  }, [berekenDomRect, paginaSleutel]);

  // Підсвітка елемента при наведенні у панелі «Правки / Wijzigingen»
  useLayoutEffect(() => {
    if (!bewerkModus || voorbeeldModus || !zwevendeInspectSleutel || typeof document === 'undefined') {
      setInspectKader(null);
      return;
    }
    try {
      const el = Array.from(document.querySelectorAll<HTMLElement>(zwevendeInspectSleutel))
        .find((n) => !isHostUiElement(n));
      if (!el) {
        setInspectKader(null);
        return;
      }
      const inTopbar = Boolean(el.closest('.canonical-topbar'));
      setInspectKader({ inTopbar, rect: berekenDomRect(el, inTopbar) });
    } catch {
      setInspectKader(null);
    }
  }, [zwevendeInspectSleutel, bewerkModus, voorbeeldModus, berekenDomRect, concept, apparaat]);

  // Перехоплювач кліків наживо по реальній сторінці у режимі редагування
  useEffect(() => {
    if (!bewerkModus || voorbeeldModus || !magBewerken) {
      selectedElRef.current = null;
      setGeselecteerdDom(null);
      setInlineDomTekst(null);
      setDomHrefTekst(null);
      return;
    }
    const onKlik = (e: MouseEvent) => {
      const doel = e.target as HTMLElement | null;
      if (!doel || isHostUiElement(doel)) return;
      if (!doel.closest('.canonical-content, .canonical-topbar')) return;
      e.preventDefault();
      e.stopPropagation();
      selecteerDomElement(doel);
    };
    const onDbl = (e: MouseEvent) => {
      const doel = e.target as HTMLElement | null;
      if (!doel || isHostUiElement(doel)) return;
      if (!magTekstInlineVervangen(doel) && !magCompositeTekstInlineVervangen(doel)) return;
      if (!doel.closest('.canonical-content, .canonical-topbar')) return;
      e.preventDefault();
      e.stopPropagation();
      const sleutel = berekenElementSleutel(doel);
      const bestaande = haalHostPagina(concept, paginaSleutel).elementen[sleutel];
      selecteerDomElement(doel, sleutel);
      setInlineDomTekst(bestaande?.tekst ?? leesCompositeHostTekst(doel));
    };
    document.addEventListener('click', onKlik, true);
    document.addEventListener('dblclick', onDbl, true);
    return () => {
      document.removeEventListener('click', onKlik, true);
      document.removeEventListener('dblclick', onDbl, true);
    };
  }, [bewerkModus, voorbeeldModus, magBewerken, concept, paginaSleutel, selecteerDomElement]);

  // Синхронізуємо координати рамки виділення DOM-елемента після змін, відкриття панелей, прокрутки або зміни вікна
  useLayoutEffect(() => {
    if (!bewerkModus || voorbeeldModus || !geselecteerdDom) {
      if (!geselecteerdDom) selectedElRef.current = null;
      return;
    }
    const sleutel = geselecteerdDom.sleutel;
    const vindDoelEl = (): HTMLElement | null => {
      const refEl = selectedElRef.current;
      if (refEl && refEl.isConnected && !isHostUiElement(refEl)) return refEl;
      try {
        const q = document.querySelector<HTMLElement>(sleutel);
        return q && !isHostUiElement(q) ? q : null;
      } catch {
        return null;
      }
    };
    const herbereken = () => {
      const el = vindDoelEl();
      if (!el) return;
      const inTopbar = Boolean(el.closest('.canonical-topbar'));
      const nextRect = berekenDomRect(el, inTopbar);
      setGeselecteerdDom((prev) => {
        if (!prev || prev.sleutel !== sleutel) return prev;
        if (
          prev.inTopbar === inTopbar
          && Math.abs(prev.rect.left - nextRect.left) < 1
          && Math.abs(prev.rect.top - nextRect.top) < 1
          && Math.abs(prev.rect.width - nextRect.width) < 1
          && Math.abs(prev.rect.height - nextRect.height) < 1
        ) {
          return prev;
        }
        return { ...prev, inTopbar, rect: nextRect };
      });
    };
    herbereken();
    const raf = window.requestAnimationFrame(herbereken);
    window.addEventListener('resize', herbereken);
    workspaceEl?.addEventListener('scroll', herbereken, { passive: true });
    document.addEventListener('scroll', herbereken, { capture: true, passive: true });
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(herbereken);
      if (inhoudSchilRef.current) ro.observe(inhoudSchilRef.current);
      if (workspaceEl) ro.observe(workspaceEl);
      const el = vindDoelEl();
      if (el) ro.observe(el);
    }
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', herbereken);
      workspaceEl?.removeEventListener('scroll', herbereken);
      document.removeEventListener('scroll', herbereken, true);
      ro?.disconnect();
    };
  }, [bewerkModus, voorbeeldModus, geselecteerdDom?.sleutel, geselecteerdDom?.inTopbar, concept, apparaat, zijPaneel, melding, aiPreview, actiefCustomPagId, workspaceEl, berekenDomRect]);

  const pagOntwerp = useMemo(
    () => (zichtbaarOntwerp ? haalHostPagina(zichtbaarOntwerp, paginaSleutel) : null),
    [zichtbaarOntwerp, paginaSleutel],
  );
  const geselecteerdDomOv = geselecteerdDom ? haalHostPagina(concept, paginaSleutel).elementen[geselecteerdDom.sleutel] : undefined;

  const updateDomOverride = (patch: Partial<HostElementOverride> & { stijlPatch?: Partial<ElementStijl> }) => {
    if (!geselecteerdDom) return;
    const { stijlPatch, ...rest } = patch;
    commitConcept((prev) => pasHostElementOverrideToe(prev, paginaSleutel, {
      sleutel: geselecteerdDom.sleutel,
      label: geselecteerdDom.label,
      ...rest,
      ...(stijlPatch ? { stijl: { ...(geselecteerdDomOv?.stijl ?? {}), ...stijlPatch } } : {}),
    }));
  };

  const startDomDrag = (ev: React.PointerEvent) => {
    if (!geselecteerdDom || ev.button !== 0) return;
    ev.preventDefault();
    ev.stopPropagation();
    const startX = ev.clientX;
    const startY = ev.clientY;
    const origDx = geselecteerdDomOv?.stijl?.x ?? 0;
    const origDy = geselecteerdDomOv?.stijl?.y ?? 0;
    let laatstDx = origDx;
    let laatstDy = origDy;

    const onMove = (m: PointerEvent) => {
      laatstDx = Math.round(origDx + (m.clientX - startX));
      laatstDy = Math.round(origDy + (m.clientY - startY));
      try {
        const refEl = selectedElRef.current;
        const el = (refEl && refEl.isConnected && !isHostUiElement(refEl) ? refEl : null)
          ?? document.querySelector<HTMLElement>(geselecteerdDom.sleutel);
        if (el) {
          el.style.transform = `translate(${laatstDx}px, ${laatstDy}px)`;
          const inTopbar = Boolean(el.closest('.canonical-topbar'));
          const nextRect = berekenDomRect(el, inTopbar);
          setGeselecteerdDom((prev) => (prev && prev.sleutel === geselecteerdDom.sleutel ? { ...prev, inTopbar, rect: nextRect } : prev));
        }
      } catch { /* ігноруємо тимчасово */ }
    };
    const onEnd = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onEnd);
      window.removeEventListener('pointercancel', onEnd);
      if (laatstDx !== origDx || laatstDy !== origDy) {
        updateDomOverride({ stijlPatch: { x: laatstDx, y: laatstDy } });
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onEnd);
    window.addEventListener('pointercancel', onEnd);
  };

  const publiceerNu = async () => {
    clearPendingSave();
    setBewaarStatus('bezig');
    setMelding(null);
    try {
      const ok = await bewaarConceptNu(conceptRef.current);
      if (!ok) return;
      const res = await hostSiteKlant.publiceren(tabContext);
      conceptRef.current = res.concept;
      setConcept(res.concept);
      setGepubliceerd(res.gepubliceerd);
      setRevisies((r) => [res.revisie, ...r]);
      setBewaarStatus('opgeslagen');
      setMelding(uk ? 'Зміни опубліковано для всіх відвідувачів сайту.' : 'Wijzigingen gepubliceerd voor alle bezoekers.');
    } catch (err) {
      setBewaarStatus('fout');
      setMelding(err instanceof Error ? err.message : String(err));
    }
  };

  const resetNu = async (ookPublicatie: boolean) => {
    clearPendingSave();
    setMelding(null);
    try {
      const res = await hostSiteKlant.reset(tabContext, ookPublicatie);
      editSeqRef.current += 1;
      conceptRef.current = res.concept;
      undoRef.current = [];
      redoRef.current = [];
      setUndoStack([]);
      setRedoStack([]);
      setConcept(res.concept);
      setGepubliceerd(res.gepubliceerd);
      setRevisies((r) => [res.revisie, ...r]);
      setGeselecteerdDom(null);
      setGeselecteerdSectieId(null);
      setGeselecteerdElementId(null);
      setZwevendeInspectSleutel(null);
      resetHostOverridesUitDom();
      kiesCustomPagina(null);
      setBewaarStatus('opgeslagen');
      setMelding(uk ? 'Скидання виконано успішно.' : 'Ontwerp teruggezet naar standaard.');
    } catch (err) {
      setMelding(err instanceof Error ? err.message : String(err));
    }
  };

  const customPaginas = zichtbaarOntwerp?.aangepastePaginas ?? [];
  const actieveCustomPagina = customPaginas.find((p) => p.id === actiefCustomPagId || p.pad === actiefCustomPagId) ?? null;

  const vraagAi = async () => {
    const prompt = aiOpdracht.trim();
    if (!prompt) return;
    setAiBezig(true);
    setMelding(null);
    try {
      const basis = aiPreview ? aiPreview.origineel : conceptRef.current;
      const res = await hostSiteKlant.ai(tabContext, {
        opdracht: prompt,
        paginaSleutel,
        doc: basis,
        customPaginaId: actieveCustomPagina?.id ?? null,
        geselecteerdSectieId,
        geselecteerdElementId,
        plaats: doelSlot,
        modus: aiModus,
        taal: lang,
      });
      setAiPreview({
        samenvatting: res.samenvatting,
        bron: res.bron,
        origineel: basis,
        kandidaat: res.voorbeeldDoc,
      });
    } catch (err) {
      setMelding(err instanceof Error ? err.message : String(err));
    } finally {
      setAiBezig(false);
    }
  };

  const voegSectieInSlotToe = (sjabloonId: Parameters<typeof maakSectieVanSjabloon>[0]) => {
    const sec = maakSectieVanSjabloon(sjabloonId, lang, basisThema);
    if (actieveCustomPagina) {
      const targetId = actieveCustomPagina.id;
      commitConcept((prev) => ({
        ...prev,
        aangepastePaginas: prev.aangepastePaginas.map((pg) => (pg.id === targetId ? { ...pg, secties: [...pg.secties, sec] } : pg)),
      }));
    } else {
      commitConcept((prev) => voegHostSectieToe(prev, paginaSleutel, doelSlot, sec));
    }
    setGeselecteerdSectieId(sec.id);
    setGeselecteerdElementId(null);
    setGeselecteerdDom(null);
    setZijPaneel(null);
  };

  const voegElementInSlotToe = (soort: SiteElementSoort) => {
    const el = maakNieuwElement(soort, lang, basisThema);
    if (actieveCustomPagina) {
      const targetId = actieveCustomPagina.id;
      if (doelSectieVoorEl) {
        commitConcept((prev) => ({
          ...prev,
          aangepastePaginas: prev.aangepastePaginas.map((pg) => (pg.id === targetId ? {
            ...pg,
            secties: voegElementToeAanSectie(pg.secties, doelSectieVoorEl, el),
          } : pg)),
        }));
        setGeselecteerdSectieId(doelSectieVoorEl);
        setDoelSectieVoorEl(null);
      } else {
        const nieuweSec: SiteSectie = {
          id: maakId('sec'),
          naam: uk ? 'Блок сторінки' : 'Paginablok',
          semantiek: 'section',
          indeling: 'kolom',
          achtergrond: basisThema.oppervlak,
          tekstKleur: basisThema.tekst,
          minHoogtePx: 140,
          paddingY: 28,
          paddingX: 24,
          maxBreedtePx: 1100,
          gapPx: 16,
          kinderen: [el],
        };
        commitConcept((prev) => ({
          ...prev,
          aangepastePaginas: prev.aangepastePaginas.map((pg) => (pg.id === targetId ? { ...pg, secties: [...pg.secties, nieuweSec] } : pg)),
        }));
        setGeselecteerdSectieId(nieuweSec.id);
      }
    } else if (doelSectieVoorEl) {
      commitConcept((prev) => updateHostSectie(prev, paginaSleutel, doelSectieVoorEl, (s) => ({
        ...s,
        kinderen: voegElementToeAanSectie([s], s.id, el)[0].kinderen,
      })));
      setGeselecteerdSectieId(doelSectieVoorEl);
      setDoelSectieVoorEl(null);
    } else {
      const nieuweSec: SiteSectie = {
        id: maakId('sec'),
        naam: uk ? 'Блок на сторінці' : 'Paginablok',
        semantiek: 'section',
        indeling: 'kolom',
        achtergrond: basisThema.oppervlak,
        tekstKleur: basisThema.tekst,
        minHoogtePx: 140,
        paddingY: 28,
        paddingX: 24,
        maxBreedtePx: 1100,
        gapPx: 16,
        kinderen: [el],
      };
      commitConcept((prev) => voegHostSectieToe(prev, paginaSleutel, doelSlot, nieuweSec));
      setGeselecteerdSectieId(nieuweSec.id);
    }
    setGeselecteerdDom(null);
    setGeselecteerdElementId(el.id);
    setZijPaneel(null);
  };

  // Визначення вибраної вставленої секції та елемента (на основній або власній сторінці)
  const actieveSectieLijst: SiteSectie[] = useMemo(() => {
    if (actieveCustomPagina) return actieveCustomPagina.secties;
    return pagOntwerp ? pagOntwerp.secties.map((s) => s.sectie) : [];
  }, [actieveCustomPagina, pagOntwerp]);

  const geselecteerdInvoegSectie = useMemo(
    () => (geselecteerdSectieId ? actieveSectieLijst.find((s) => s.id === geselecteerdSectieId) ?? null : null),
    [actieveSectieLijst, geselecteerdSectieId],
  );
  const geselecteerdInvoegElement = useMemo(
    () => (geselecteerdInvoegSectie && geselecteerdElementId
      ? zoekElement([geselecteerdInvoegSectie], geselecteerdElementId)?.element ?? null
      : null),
    [geselecteerdInvoegSectie, geselecteerdElementId],
  );

  const updateInvoegSectie = (sectieId: string, patch: Partial<SiteSectie>) => {
    if (actieveCustomPagina) {
      const targetId = actieveCustomPagina.id;
      commitConcept((prev) => ({
        ...prev,
        aangepastePaginas: prev.aangepastePaginas.map((pg) => (pg.id === targetId ? {
          ...pg,
          secties: pg.secties.map((s) => (s.id === sectieId ? { ...s, ...patch } : s)),
        } : pg)),
      }));
    } else {
      commitConcept((prev) => updateHostSectie(prev, paginaSleutel, sectieId, (s) => ({ ...s, ...patch })));
    }
  };

  const updateInvoegElement = (sectieId: string, elId: string, patch: Partial<SiteElement> & { stijlPatch?: Partial<ElementStijl> }) => {
    const pasToe = (s: SiteSectie): SiteSectie => ({
      ...s,
      kinderen: wijzigElement([s], elId, (el) => ({
        ...el,
        ...patch,
        stijl: patch.stijlPatch ? { ...el.stijl, ...patch.stijlPatch } : el.stijl,
      }))[0]?.kinderen ?? s.kinderen,
    });
    if (actieveCustomPagina) {
      const targetId = actieveCustomPagina.id;
      commitConcept((prev) => ({
        ...prev,
        aangepastePaginas: prev.aangepastePaginas.map((pg) => (pg.id === targetId ? {
          ...pg,
          secties: pg.secties.map((s) => (s.id === sectieId ? pasToe(s) : s)),
        } : pg)),
      }));
    } else {
      commitConcept((prev) => updateHostSectie(prev, paginaSleutel, sectieId, pasToe));
    }
  };

  const herordenHostSlotSecties = (bronId: string, doelId: string) => {
    commitConcept((prev) => {
      const pag = haalHostPagina(prev, paginaSleutel);
      const bron = pag.secties.find((s) => s.id === bronId || s.sectie.id === bronId);
      const doel = pag.secties.find((s) => s.id === doelId || s.sectie.id === doelId);
      if (!bron || !doel || bron.plaats !== doel.plaats || bron.id === doel.id) return prev;
      const zelfde = pag.secties
        .filter((s) => s.plaats === bron.plaats)
        .sort((a, b) => a.volgorde - b.volgorde);
      const bronIdx = zelfde.findIndex((s) => s.id === bron.id);
      const doelIdx = zelfde.findIndex((s) => s.id === doel.id);
      if (bronIdx < 0 || doelIdx < 0) return prev;
      const lijst = [...zelfde];
      const [verplaatst] = lijst.splice(bronIdx, 1);
      lijst.splice(doelIdx, 0, verplaatst);
      const volgMap = new Map(lijst.map((s, i) => [s.id, i]));
      return {
        ...prev,
        paginas: {
          ...prev.paginas,
          [normaliseerHostPaginaSleutel(paginaSleutel)]: {
            ...pag,
            secties: pag.secties.map((s) => (volgMap.has(s.id) ? { ...s, volgorde: volgMap.get(s.id)! } : s)),
          },
        },
      };
    });
  };

  const sectieSlots = (plaats: HostSlotPlaats) => pagOntwerp ? (
    <HostSectieSlot
      plaats={plaats}
      secties={pagOntwerp.secties}
      taal={lang}
      thema={basisThema}
      apparaat={apparaat}
      bewerkModus={bewerkModus && !voorbeeldModus && magBewerken}
      geselecteerdSectieId={geselecteerdSectieId}
      geselecteerdElementId={geselecteerdElementId}
      onSelectSectie={(sId) => { setGeselecteerdSectieId(sId); setGeselecteerdElementId(null); setGeselecteerdDom(null); }}
      onSelectElement={(sId, eId) => { setGeselecteerdSectieId(sId); setGeselecteerdElementId(eId); setGeselecteerdDom(null); }}
      onCommitElementTekst={(sId, eId, tekst) => commitConcept((prev) => updateHostSectie(prev, paginaSleutel, sId, (s) => ({
        ...s,
        kinderen: s.kinderen.map((k) => (k.id === eId ? { ...k, tekst } : k)),
      })))}
      onVerplaatsSectie={(sId, dir) => commitConcept((prev) => verplaatsHostSectie(prev, paginaSleutel, sId, dir))}
      onHerordenSectie={herordenHostSlotSecties}
      onVerwijderSectie={(sId) => {
        commitConcept((prev) => verwijderHostSectie(prev, paginaSleutel, sId));
        if (geselecteerdSectieId === sId) { setGeselecteerdSectieId(null); setGeselecteerdElementId(null); }
      }}
      onVerwijderElement={(sId, eId) => {
        commitConcept((prev) => updateHostSectie(prev, paginaSleutel, sId, (s) => ({
          ...s,
          kinderen: verwijderSectieElement([s], eId)[0]?.kinderen ?? s.kinderen,
        })));
        setGeselecteerdElementId(null);
      }}
      onOpenToevoegenInSlot={(pl, sId) => {
        setDoelSlot(pl);
        setDoelSectieVoorEl(sId ?? null);
        setZijPaneel('toevoegen');
      }}
      onOpenAiVoorSlot={(pl, sId) => {
        setDoelSlot(pl);
        if (sId) setGeselecteerdSectieId(sId);
        setZijPaneel('ai');
      }}
    />
  ) : null;

  const isEditVisueel = bewerkModus && magBewerken && !signedOut;
  const apparaatBreedte = apparaat === 'telefoon' ? '410px' : apparaat === 'tablet' ? '820px' : undefined;
  const huidigePaginaOverrides = Object.values(haalHostPagina(concept, paginaSleutel).elementen);
  const laagOntwerp = haalHostPagina(concept, laagScope);
  const laagOverridesLijst = Object.values(laagOntwerp.elementen);
  const laagSectiesLijst = laagOntwerp.secties;
  const contrastFg = geselecteerdDomOv?.stijl?.tekstKleur || basisThema.tekst;
  const contrastBg = geselecteerdDomOv?.stijl?.achtergrond || basisThema.achtergrond;
  const contrastRatio = berekenContrast(contrastFg, contrastBg);
  const themaContrastRatio = berekenContrast(basisThema.tekst, basisThema.achtergrond);

  const serviceRoutesOverzicht = useMemo(() => {
    const items = new Map<string, { sleutel: string; label: string; isHuidig: boolean; aantal: number }>();
    const voegToe = (sleutel: string, label: string) => {
      const norm = normaliseerHostPaginaSleutel(sleutel);
      if (items.has(norm)) return;
      const pag = concept.paginas[norm];
      const aantal = pag ? Object.keys(pag.elementen || {}).length + (pag.secties?.length ?? 0) : 0;
      items.set(norm, { sleutel: norm, label, isHuidig: norm === paginaSleutel, aantal });
    };
    voegToe(paginaSleutel, paginaBadgeTekst);
    voegToe('globaal', uk ? 'Глобально (усі сторінки)' : 'Globaal (alle pagina’s)');
    for (const entry of MENU_CATALOG) {
      if (entry.planned) continue;
      const sl = normaliseerHostPaginaSleutel(`${entry.target}:${entry.tab || 'overview'}`);
      voegToe(sl, entry[lang]);
    }
    for (const sl of Object.keys(concept.paginas || {})) {
      voegToe(sl, sl);
    }
    return Array.from(items.values());
  }, [concept.paginas, lang, paginaBadgeTekst, paginaSleutel, uk]);

  const springNaarOverride = (sleutel: string) => {
    if (laagScope !== paginaSleutel && laagScope !== 'globaal') {
      setLaagScope(paginaSleutel);
      return;
    }
    if (actieveCustomPagina) kiesCustomPagina(null);
    try {
      const doel = Array.from(document.querySelectorAll<HTMLElement>(sleutel))
        .find((n) => !isHostUiElement(n));
      if (!doel) {
        setMelding(uk ? 'Елемент не знайдено на поточній вкладці.' : 'Element niet gevonden op het huidige tabblad.');
        return;
      }
      if (typeof doel.scrollIntoView === 'function') {
        doel.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      selecteerDomElement(doel, sleutel);
    } catch {
      setMelding(uk ? 'Некоректний селектор елемента.' : 'Ongeldige elementselector.');
    }
  };

  const overrideBeschrijvingBadges = (ov: HostElementOverride): string[] => {
    const badges: string[] = [];
    if (ov.tekst !== undefined) badges.push(uk ? 'Текст' : 'Tekst');
    if (ov.href !== undefined) badges.push(uk ? 'Посилання' : 'Link');
    if (ov.stijl && Object.keys(ov.stijl).length > 0) badges.push(uk ? 'Стиль' : 'Stijl');
    if (ov.volgorde !== undefined) badges.push(uk ? 'Порядок' : 'Volgorde');
    if (ov.verborgen || ov.verborgenOp?.length) badges.push(uk ? 'Приховано' : 'Verborgen');
    return badges;
  };

  const topbarEl = typeof document !== 'undefined' ? document.querySelector<HTMLElement>('.canonical-topbar') : null;
  const selectieKaderNode = isEditVisueel && !voorbeeldModus && geselecteerdDom ? (
    <div
      ref={kaderRef}
      className={`sb-host-selectie-kader${geselecteerdDom.inTopbar ? ' is-topbar' : ''}`}
      data-sb-host-ui='selectie-kader'
      style={{
        left: `${geselecteerdDom.rect.left - 3}px`,
        top: `${geselecteerdDom.rect.top - 3}px`,
        width: `${Math.max(24, geselecteerdDom.rect.width + 6)}px`,
        height: `${Math.max(20, geselecteerdDom.rect.height + 6)}px`,
      }}
    />
  ) : null;

  const inspectKaderNode = isEditVisueel && !voorbeeldModus && inspectKader ? (
    <div
      className={`sb-host-inspect-kader${inspectKader.inTopbar ? ' is-topbar' : ''}`}
      data-sb-host-ui='inspect-kader'
      style={{
        left: `${inspectKader.rect.left - 4}px`,
        top: `${inspectKader.rect.top - 4}px`,
        width: `${Math.max(26, inspectKader.rect.width + 8)}px`,
        height: `${Math.max(22, inspectKader.rect.height + 8)}px`,
      }}
    />
  ) : null;

  return (
    <div
      ref={rootRef}
      className={`sb-host-root sb-host-shell ${isEditVisueel && !voorbeeldModus ? 'is-bewerken' : ''} ${isSmalViewport ? 'is-smal' : ''}`}
    >
      {/* Верхня студійна панель Wix Harmony усередині сайту (липка у межах робочої області) */}
      {isEditVisueel && (
        <div className='sb-host-balk' data-sb-host-ui='balk' role='toolbar' aria-label={uk ? 'Редактор сайту Mijn Ruimte' : 'Site-editor Mijn Ruimte'}>
          <div className='sb-host-balk-groep'>
            <span className='sb-host-merk'>
              <Sparkles size={14} /> {uk ? 'Живий редактор сайту' : 'Live site-editor'}
            </span>
            <span className='sb-host-pagbadge' data-sb-pagina-sleutel={paginaSleutel}>{paginaBadgeTekst}</span>
          </div>

          <div className='sb-host-balk-groep'>
            <button type='button' className={apparaat === 'computer' ? 'is-actief' : ''} aria-label={uk ? 'Перегляд для комп’ютера' : 'Desktopweergave'} title={uk ? 'Комп’ютер' : 'Desktop'} onClick={() => setApparaat('computer')}><Monitor size={14} /></button>
            <button type='button' className={apparaat === 'tablet' ? 'is-actief' : ''} aria-label={uk ? 'Перегляд для планшета' : 'Tabletweergave'} title={uk ? 'Планшет' : 'Tablet'} onClick={() => setApparaat('tablet')}><Tablet size={14} /></button>
            <button type='button' className={apparaat === 'telefoon' ? 'is-actief' : ''} aria-label={uk ? 'Перегляд для смартфона' : 'Mobiele weergave'} title={uk ? 'Смартфон' : 'Mobiel'} onClick={() => setApparaat('telefoon')}><Smartphone size={14} /></button>
          </div>

          <div className='sb-host-balk-groep'>
            <button type='button' className={zijPaneel === 'toevoegen' ? 'is-actief' : ''} onClick={() => setZijPaneel(zijPaneel === 'toevoegen' ? null : 'toevoegen')}>
              <Plus size={14} /> {uk ? 'Додати' : 'Toevoegen'}
            </button>
            <button type='button' className={zijPaneel === 'thema' ? 'is-actief' : ''} onClick={() => setZijPaneel(zijPaneel === 'thema' ? null : 'thema')}>
              <Paintbrush size={14} /> {uk ? 'Тема' : 'Thema'}
            </button>
            <button type='button' className={zijPaneel === 'paginas' ? 'is-actief' : ''} onClick={() => setZijPaneel(zijPaneel === 'paginas' ? null : 'paginas')}>
              {uk ? `Сторінки (${customPaginas.length})` : `Pagina’s (${customPaginas.length})`}
            </button>
            <button type='button' className={zijPaneel === 'lagen' ? 'is-actief' : ''} onClick={() => setZijPaneel(zijPaneel === 'lagen' ? null : 'lagen')}>
              <Layers size={14} /> {uk ? `Правки (${huidigePaginaOverrides.length})` : `Wijzigingen (${huidigePaginaOverrides.length})`}
            </button>
            <button type='button' className={zijPaneel === 'revisies' ? 'is-actief' : ''} onClick={() => setZijPaneel(zijPaneel === 'revisies' ? null : 'revisies')}>
              <History size={14} /> {uk ? 'Історія' : 'Revisies'}
            </button>
            <button type='button' className={`sb-host-ai-knop ${zijPaneel === 'ai' ? 'is-actief' : ''}`} onClick={() => setZijPaneel(zijPaneel === 'ai' ? null : 'ai')}>
              <Sparkles size={14} /> {uk ? 'ШІ-помічник' : 'AI-assistent'}
            </button>
          </div>

          <div className='sb-host-balk-groep'>
            <button type='button' disabled={!undoStack.length} aria-label={uk ? 'Скасувати зміну' : 'Ongedaan maken'} title={uk ? 'Скасувати' : 'Ongedaan'} onClick={undo}><Undo2 size={14} /></button>
            <button type='button' disabled={!redoStack.length} aria-label={uk ? 'Повторити зміну' : 'Opnieuw uitvoeren'} title={uk ? 'Повернути' : 'Opnieuw'} onClick={redo}><Redo2 size={14} /></button>
            <button type='button' className={voorbeeldModus ? 'is-actief' : ''} aria-pressed={voorbeeldModus} onClick={() => { setVoorbeeldModus((v) => !v); setZwevendeInspectSleutel(null); }}>
              <Eye size={14} /> {voorbeeldModus ? (uk ? 'Повернутися' : 'Bewerken') : (uk ? 'Перегляд' : 'Voorbeeld')}
            </button>
            <button type='button' onClick={() => void bewaarConceptNu(concept)}>
              <Save size={14} /> {bewaarStatus === 'bezig' ? '…' : bewaarStatus === 'opgeslagen' ? (uk ? 'Збережено' : 'Opgeslagen') : (uk ? 'Зберегти' : 'Opslaan')}
            </button>
            <button type='button' className='primary' onClick={() => void publiceerNu()}>
              <Rocket size={14} /> {uk ? 'Опублікувати' : 'Publiceren'}
            </button>
            <button type='button' title={uk ? 'Закрити редактор' : 'Editor sluiten'} onClick={() => {
              setVoorbeeldModus(false);
              setZwevendeInspectSleutel(null);
              onSetBewerkModus(false);
              if (typeof window !== 'undefined') {
                const zonder = bouwUrlZonderSbEdit(window.location.href);
                if (zonder !== null) {
                  window.history.replaceState(window.history.state, '', zonder);
                }
              }
            }}>
              <X size={14} /> {uk ? 'Готово' : 'Klaar'}
            </button>
          </div>
        </div>
      )}

      {isEditVisueel && voorbeeldModus && (
        <div className='sb-host-voorbeeld-strook' data-sb-host-ui='voorbeeld-strook'>
          <span>
            <Eye size={14} />
            {uk ? 'Режим безпечного перегляду відвідувача активний' : 'Veilige bezoekersweergave actief'}
          </span>
          <button type='button' className='secondary small' onClick={() => setVoorbeeldModus(false)}>
            {uk ? 'Повернутися до редагування' : 'Terug naar bewerken'}
          </button>
        </div>
      )}

      {isEditVisueel && melding && (
        <div className='sb-host-melding' data-sb-host-ui='melding'>
          <span>{melding}</span>
          <button type='button' aria-label={uk ? 'Закрити сповіщення' : 'Melding sluiten'} title={uk ? 'Закрити сповіщення' : 'Melding sluiten'} onClick={() => setMelding(null)}><X size={13} /></button>
        </div>
      )}

      {/* Попередній перегляд ШІ наживо */}
      {isEditVisueel && aiPreview && (
        <div className='sb-host-ai-preview' data-sb-host-ui='ai-preview'>
          <span><Sparkles size={14} /> <strong>{aiPreview.bron}</strong> · {aiPreview.samenvatting}</span>
          <div className='sb-host-balk-groep'>
            <button type='button' className='primary small' onClick={() => {
              const samenvatting = aiPreview.samenvatting;
              const origineel = aiPreview.origineel;
              const volgende: HostSiteOntwerp = { ...aiPreview.kandidaat, versie: conceptRef.current.versie };
              clearPendingSave();
              editSeqRef.current += 1;
              conceptRef.current = volgende;
              const nextUndo = [...undoRef.current.slice(-(MAX_UNDO - 1)), origineel];
              undoRef.current = nextUndo;
              redoRef.current = [];
              setUndoStack(nextUndo);
              setRedoStack([]);
              setConcept(volgende);
              setAiPreview(null);
              setAiOpdracht('');
              void bewaarConceptNu(volgende, 'ai', samenvatting);
            }}>
              <Check size={13} /> {uk ? 'Застосувати зміни' : 'Toepassen'}
            </button>
            <button type='button' className='secondary small' onClick={() => setAiPreview(null)}>
              <X size={13} /> {uk ? 'Скасувати' : 'Annuleren'}
            </button>
          </div>
        </div>
      )}

      {/* Бокова висувна панель конструктора наживо (адаптивна < 820px усередині оболонки) */}
      {isEditVisueel && !voorbeeldModus && zijPaneel && (
        <aside className='sb-host-lade' data-sb-host-ui='lade' aria-label={uk ? 'Інструменти редактора' : 'Editorpaneel'}>
          <header className='sb-host-lade-kop'>
            <strong>
              {zijPaneel === 'toevoegen' ? (uk ? 'Додати на сторінку' : 'Toevoegen aan pagina')
                : zijPaneel === 'thema' ? (uk ? 'Кольори й тема сайту' : 'Thema en kleuren')
                  : zijPaneel === 'paginas' ? (uk ? 'Сторінки та сервіси сайту' : 'Pagina’s en diensten')
                    : zijPaneel === 'lagen' ? (uk ? 'Правки й шари сторінки' : 'Wijzigingen en lagen')
                      : zijPaneel === 'revisies' ? (uk ? 'Історія версій і скид' : 'Revisiegeschiedenis & reset')
                        : (uk ? 'ШІ-майстер на льоту' : 'Live AI-assistent')}
            </strong>
            <button type='button' className='sb-icon-btn' aria-label={uk ? 'Закрити панель інструментів' : 'Paneel sluiten'} title={uk ? 'Закрити панель інструментів' : 'Paneel sluiten'} onClick={() => { setZijPaneel(null); setZwevendeInspectSleutel(null); }}><X size={14} /></button>
          </header>

          {zijPaneel === 'toevoegen' && (
            <div className='sb-host-lade-body'>
              <label className='sb-veld'>
                <span>{uk ? 'Місце вставки на сторінці:' : 'Invoegplek op pagina:'}</span>
                <select value={doelSlot} onChange={(e) => setDoelSlot(e.target.value as HostSlotPlaats)}>
                  {(Object.keys(HOST_SLOT_LABELS) as HostSlotPlaats[]).map((pl) => (
                    <option key={pl} value={pl}>{HOST_SLOT_LABELS[pl][lang]}</option>
                  ))}
                </select>
              </label>
              <h4>{uk ? 'Окремі елементи' : 'Losse elementen'}</h4>
              <div className='sb-host-chipgrid'>
                {ELEMENT_SOORTEN.map((item) => (
                  <button key={item.soort} type='button' className='secondary small' onClick={() => voegElementInSlotToe(item.soort)}>
                    + {uk ? item.uk : item.nl}
                  </button>
                ))}
              </div>
              <h4>{uk ? 'Готові секції' : 'Kant-en-klare secties'}</h4>
              <div className='sb-host-sectielijst'>
                {SECTIE_SJABLONEN.map((sj) => (
                  <button key={sj.id} type='button' className='sb-host-sjabloon-knop' onClick={() => voegSectieInSlotToe(sj.id)}>
                    <strong>{sj.titel[lang]}</strong>
                    <small>{sj.beschrijving[lang]}</small>
                  </button>
                ))}
              </div>
            </div>
          )}

          {zijPaneel === 'thema' && (
            <div className='sb-host-lade-body'>
              <p>{uk ? 'Оберіть готову палітру або задайте каскадні токени теми для всього сайту:' : 'Kies een merkset of stel globale thema-tokens in voor heel Mijn Ruimte:'}</p>
              <div className='sb-merk-chips'>
                {BRAND_KITS.map((k) => (
                  <button key={k.merkId} type='button' className={basisThema.merkId === k.merkId ? 'is-actief' : ''} onClick={() => commitConcept((prev) => ({ ...prev, thema: k }))}>
                    <i style={{ background: k.primair }} /> {k.naam.split('·')[uk ? 0 : 1]?.trim() || k.naam}
                  </button>
                ))}
              </div>
              <div className='sb-host-contrast-kaart'>
                <span>
                  {uk ? 'Контраст WCAG (текст/тло):' : 'WCAG-contrast (tekst/achtergrond):'}{' '}
                  <strong className={`sb-host-contrast-badge ${themaContrastRatio >= 4.5 ? 'is-ok' : 'is-laag'}`}>
                    {themaContrastRatio.toFixed(2)}:1 {themaContrastRatio >= 7 ? 'AAA' : themaContrastRatio >= 4.5 ? 'AA' : '!' }
                  </strong>
                </span>
                {themaContrastRatio < 4.5 && (
                  <button
                    type='button'
                    className='secondary small'
                    onClick={() => commitConcept((prev) => ({
                      ...prev,
                      thema: { ...prev.thema, tekst: kiesContrastKleur(basisThema.tekst, basisThema.achtergrond, 4.6) },
                    }))}
                  >
                    <Wand2 size={12} /> {uk ? 'Виправити' : 'Auto-fix'}
                  </button>
                )}
              </div>
              <div className='sb-host-kleuren'>
                {([
                  ['primair', uk ? 'Акцент / Кнопки' : 'Accent'],
                  ['secundair', uk ? 'Додатковий акцент' : 'Secundair'],
                  ['achtergrond', uk ? 'Тло сайту' : 'Achtergrond'],
                  ['oppervlak', uk ? 'Панелі та картки' : 'Panelen'],
                  ['tekst', uk ? 'Основний текст' : 'Tekstkleur'],
                  ['gedempt', uk ? 'Приглушений текст' : 'Gedempte tekst'],
                  ['rand', uk ? 'Межі та рамки' : 'Randen'],
                ] as const).map(([key, label]) => (
                  <label key={key} className='sb-host-kleurrij'>
                    <span>{label}</span>
                    <input
                      type='color'
                      value={/^#[0-9a-f]{6}$/i.test(String(basisThema[key] || '')) ? String(basisThema[key]) : '#1f2937'}
                      onChange={(e) => commitConcept((prev) => ({ ...prev, thema: { ...prev.thema, [key]: e.target.value } }))}
                    />
                  </label>
                ))}
              </div>
              <label className='sb-host-range-rij'>
                <span>{uk ? `Скруглення теми: ${basisThema.straalPx}px` : `Thema-hoekradius: ${basisThema.straalPx}px`}</span>
                <input
                  type='range'
                  min={0}
                  max={28}
                  value={basisThema.straalPx ?? 14}
                  onChange={(e) => commitConcept((prev) => ({ ...prev, thema: { ...prev.thema, straalPx: Number(e.target.value) } }))}
                />
              </label>
              <label className='sb-veld'>
                <span>{uk ? 'Основний шрифт' : 'Basistypografie'}</span>
                <select
                  value={basisThema.tekstLettertype}
                  onChange={(e) => commitConcept((prev) => ({ ...prev, thema: { ...prev.thema, tekstLettertype: e.target.value } }))}
                >
                  {LETTERTYPE_OPTIES.map((opt) => (
                    <option key={opt.label} value={opt.waarde}>{opt.label}</option>
                  ))}
                </select>
              </label>
              <button type='button' className='secondary small' onClick={() => commitConcept((prev) => ({ ...prev, thema: {} }))}>
                <RotateCcw size={13} /> {uk ? 'Скинути тему сайту' : 'Thema resetten'}
              </button>
            </div>
          )}

          {zijPaneel === 'paginas' && (
            <div className='sb-host-lade-body'>
              <h4>{uk ? 'Сторінки та сервіси Mijn Ruimte' : 'Mijn Ruimte-pagina’s & diensten'}</h4>
              <div className='sb-host-route-lijst'>
                {serviceRoutesOverzicht.map((r) => (
                  <button
                    key={r.sleutel}
                    type='button'
                    className={`sb-host-route-knop ${r.isHuidig ? 'is-actief' : ''}`}
                    onClick={() => {
                      setLaagScope(r.sleutel);
                      setZijPaneel('lagen');
                    }}
                  >
                    <span>{r.label} <small>({r.sleutel})</small></span>
                    <span className='sb-host-route-teller'>{r.aantal}</span>
                  </button>
                ))}
              </div>
              <h4>{uk ? 'Власні портальні сторінки' : 'Eigen portaalpagina’s'}</h4>
              <div className='sb-host-pag-maken'>
                <input
                  value={nieuwePaginaTitel}
                  placeholder={uk ? 'Назва нової сторінки…' : 'Titel nieuwe pagina…'}
                  onChange={(e) => setNieuwePaginaTitel(e.target.value)}
                />
                <button type='button' className='primary small' onClick={() => {
                  const titel = nieuwePaginaTitel.trim() || (uk ? `Сторінка ${customPaginas.length + 1}` : `Pagina ${customPaginas.length + 1}`);
                  const id = maakId('cpg');
                  const nieuw: SitePagina = {
                    id,
                    pad: `/${id}`,
                    titel,
                    volgorde: customPaginas.length,
                    isHome: false,
                    seo: { titel, beschrijving: '' },
                    secties: [maakSectieVanSjabloon('held-modern', lang, basisThema)],
                    versie: 1,
                  };
                  commitConcept((prev) => ({ ...prev, aangepastePaginas: [...prev.aangepastePaginas, nieuw] }));
                  setNieuwePaginaTitel('');
                  kiesCustomPagina(id);
                }}>
                  <Plus size={13} /> {uk ? 'Створити' : 'Maken'}
                </button>
              </div>
              {customPaginas.map((p) => (
                <div key={p.id} className='sb-host-rij'>
                  <button type='button' className={actiefCustomPagId === p.id ? 'is-actief' : ''} onClick={() => kiesCustomPagina(actiefCustomPagId === p.id ? null : p.id)}>
                    {p.titel} ({p.pad})
                  </button>
                  <button type='button' className='sb-icon-btn' aria-label={uk ? 'Видалити сторінку' : 'Pagina verwijderen'} title={uk ? 'Видалити сторінку' : 'Verwijderen'} onClick={() => {
                    commitConcept((prev) => ({ ...prev, aangepastePaginas: prev.aangepastePaginas.filter((x) => x.id !== p.id) }));
                    if (actiefCustomPagId === p.id) kiesCustomPagina(null);
                  }}>
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
              {actiefCustomPagId && (
                <button type='button' className='secondary small' onClick={() => kiesCustomPagina(null)}>
                  {uk ? 'Повернутися до основної сторінки' : 'Terug naar hoofdpagina'}
                </button>
              )}
            </div>
          )}

          {zijPaneel === 'lagen' && (
            <div className='sb-host-lade-body'>
              <label className='sb-veld'>
                <span>{uk ? 'Шар сторінки / сервісу:' : 'Paginalaag / dienst:'}</span>
                <select value={laagScope} onChange={(e) => { setLaagScope(e.target.value); setZwevendeInspectSleutel(null); }}>
                  {serviceRoutesOverzicht.map((r) => (
                    <option key={r.sleutel} value={r.sleutel}>
                      {r.label} ({r.aantal})
                    </option>
                  ))}
                </select>
              </label>

              {laagOverridesLijst.length === 0 && laagSectiesLijst.length === 0 ? (
                <p>{uk ? 'Натисніть на будь-який заголовок, складену кнопку, картку чи текст на сторінці, щоб відредагувати їх наживо.' : 'Klik op een kop, samengestelde knop, kaart of tekst op de pagina om deze live te bewerken.'}</p>
              ) : (
                <>
                  {laagOverridesLijst.map((ov) => {
                    const badges = overrideBeschrijvingBadges(ov);
                    return (
                      <div
                        key={ov.sleutel}
                        className={`sb-host-laag-item ${zwevendeInspectSleutel === ov.sleutel ? 'is-zwevend' : ''}`}
                        onMouseEnter={() => setZwevendeInspectSleutel(ov.sleutel)}
                        onMouseLeave={() => setZwevendeInspectSleutel((cur) => (cur === ov.sleutel ? null : cur))}
                      >
                        <div className='sb-host-laag-kop'>
                          <button
                            type='button'
                            className='sb-host-laag-spring'
                            onClick={() => springNaarOverride(ov.sleutel)}
                            title={uk ? 'Перейти до елемента на сторінці' : 'Naar element springen'}
                          >
                            <strong>{ov.verborgen ? '👁‍🗨 ' : ''}{ov.label || ov.sleutel}</strong>
                            <code>{ov.sleutel}</code>
                          </button>
                          <div className='sb-host-balk-groep'>
                            {ov.verborgen && (
                              <button type='button' className='secondary small' onClick={() => commitConcept((prev) => pasHostElementOverrideToe(prev, laagScope, { sleutel: ov.sleutel, verborgen: false }))}>
                                <Eye size={12} /> {uk ? 'Показати' : 'Tonen'}
                              </button>
                            )}
                            <button
                              type='button'
                              className='sb-icon-btn'
                              aria-label={uk ? 'Скинути правку елемента' : 'Element resetten'}
                              title={uk ? 'Скинути правку елемента' : 'Element resetten'}
                              onClick={() => {
                                setZwevendeInspectSleutel(null);
                                commitConcept((prev) => verwijderHostElementOverride(prev, laagScope, ov.sleutel));
                                if (geselecteerdDom?.sleutel === ov.sleutel) setGeselecteerdDom(null);
                              }}
                            >
                              <RotateCcw size={12} />
                            </button>
                          </div>
                        </div>
                        {badges.length > 0 && (
                          <div className='sb-host-laag-badges'>
                            {badges.map((b) => (
                              <span key={b} className='sb-host-laag-badge'>{b}</span>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {laagSectiesLijst.map((inv) => (
                    <div key={inv.id} className='sb-host-rij'>
                      <button
                        type='button'
                        className='sb-host-laag-spring'
                        onClick={() => {
                          setGeselecteerdDom(null);
                          setGeselecteerdSectieId(inv.sectie.id);
                          setGeselecteerdElementId(null);
                        }}
                      >
                        <strong>{inv.sectie.naam}</strong>
                        <code>{HOST_SLOT_LABELS[inv.plaats]?.[lang] ?? inv.plaats}</code>
                      </button>
                      <button
                        type='button'
                        className='sb-icon-btn'
                        aria-label={uk ? 'Видалити вставлену секцію' : 'Ingevoegde sectie verwijderen'}
                        onClick={() => commitConcept((prev) => verwijderHostSectie(prev, laagScope, inv.sectie.id))}
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  ))}

                  <button
                    type='button'
                    className='secondary small'
                    onClick={() => {
                      setZwevendeInspectSleutel(null);
                      commitConcept((prev) => herstelHostPagina(prev, laagScope));
                      if (laagScope === paginaSleutel) {
                        setGeselecteerdDom(null);
                        setGeselecteerdSectieId(null);
                        setGeselecteerdElementId(null);
                      }
                    }}
                  >
                    <RotateCcw size={13} /> {uk ? 'Скинути всі правки цього шару' : 'Alle wijzigingen van deze laag resetten'}
                  </button>
                </>
              )}
            </div>
          )}

          {zijPaneel === 'revisies' && (
            <div className='sb-host-lade-body'>
              <div className='sb-host-balk-groep'>
                <button type='button' className='secondary small' onClick={() => void resetNu(false)}>
                  <RotateCcw size={13} /> {uk ? 'Скинути чернетку' : 'Concept resetten'}
                </button>
                <button type='button' className='secondary small' onClick={() => void resetNu(true)}>
                  <Trash2 size={13} /> {uk ? 'Повний скид (і публікації)' : 'Volledig resetten'}
                </button>
              </div>
              {revisies.length === 0 ? (
                <p>{uk ? 'Ревізій поки немає — збережіть першу зміну.' : 'Nog geen revisies — sla uw eerste wijziging op.'}</p>
              ) : (
                revisies.map((rev) => (
                  <div key={rev.id} className='sb-host-rij'>
                    <div>
                      <strong>{rev.omschrijving}</strong>
                      <small>{rev.bron} · {new Date(rev.aangemaaktOp).toLocaleString()}</small>
                    </div>
                    <button type='button' className='secondary small' onClick={async () => {
                      clearPendingSave();
                      setMelding(null);
                      try {
                        const ant = await hostSiteKlant.herstelRevisie(tabContext, rev.id);
                        editSeqRef.current += 1;
                        conceptRef.current = ant.concept;
                        undoRef.current = [];
                        redoRef.current = [];
                        setUndoStack([]);
                        setRedoStack([]);
                        setConcept(ant.concept);
                        setRevisies((r) => [ant.revisie, ...r]);
                        setGeselecteerdDom(null);
                        setGeselecteerdSectieId(null);
                        setGeselecteerdElementId(null);
                        setZwevendeInspectSleutel(null);
                        if (actiefCustomPagId && !ant.concept.aangepastePaginas.some((p) => p.id === actiefCustomPagId || p.pad === actiefCustomPagId)) {
                          kiesCustomPagina(null);
                        }
                        setBewaarStatus('opgeslagen');
                        setMelding(uk ? 'Ревізію відновлено в чернетку.' : 'Revisie hersteld naar concept.');
                      } catch (err) {
                        setMelding(err instanceof Error ? err.message : String(err));
                      }
                    }}>
                      {uk ? 'Відновити' : 'Herstellen'}
                    </button>
                  </div>
                ))
              )}
            </div>
          )}

          {zijPaneel === 'ai' && (
            <div className='sb-host-lade-body'>
              <div className='sb-host-chipgrid'>
                {(['pagina', 'widget', 'thema'] as const).map((m) => (
                  <button key={m} type='button' className={aiModus === m ? 'primary small' : 'secondary small'} onClick={() => setAiModus(m)}>
                    {m === 'pagina' ? (uk ? 'Секція / Блок' : 'Sectie') : m === 'widget' ? (uk ? 'Код віджета' : 'Codewidget') : (uk ? 'Палітра теми' : 'Thema')}
                  </button>
                ))}
              </div>
              <textarea
                rows={4}
                value={aiOpdracht}
                placeholder={uk
                  ? 'Опишіть, що створити або змінити прямо тут (наприклад: «Додай блок послуг із 3 картками та кнопкою запису» або «Створи інтерактивний калькулятор ціни»)...'
                  : 'Beschrijf wat u hier wilt maken of wijzigen…'}
                onChange={(e) => setAiOpdracht(e.target.value)}
              />
              <button type='button' className='primary' disabled={aiBezig || !aiOpdracht.trim()} onClick={() => void vraagAi()}>
                <Sparkles size={14} /> {aiBezig ? (uk ? 'Генерую…' : 'Bezig…') : (uk ? 'Згенерувати на місці' : 'Live genereren')}
              </button>
            </div>
          )}
        </aside>
      )}

      {/* Контекстна панель вибраного існуючого DOM-елемента */}
      {isEditVisueel && !voorbeeldModus && geselecteerdDom && (
        <div className='sb-host-el-balk' data-sb-host-ui='el-balk' role='toolbar' aria-label={uk ? 'Властивості елемента' : 'Elementeigenschappen'}>
          <strong className='sb-host-el-naam'>{geselecteerdDom.label}</strong>
          <button type='button' className='sb-actie-btn' onPointerDown={startDomDrag} title={uk ? 'Затисніть і перетягніть елемент' : 'Vasthouden en slepen'}>
            <Move size={13} /> {uk ? 'Пересунути' : 'Verplaatsen'}
          </button>
          {geselecteerdDom.kanTekst && (
            <button type='button' className='sb-actie-btn' onClick={() => setInlineDomTekst(geselecteerdDomOv?.tekst ?? geselecteerdDom.huidigTekst)}>
              <Pencil size={13} /> {uk ? 'Текст' : 'Tekst'}
            </button>
          )}
          <label className='sb-actie-field' title={uk ? 'Розмір тексту (px)' : 'Tekstgrootte'}>
            <span>px</span>
            <input
              type='number'
              className='sb-actie-num'
              aria-label={uk ? 'Розмір шрифту (px)' : 'Tekstgrootte (px)'}
              min={10}
              max={96}
              value={geselecteerdDomOv?.stijl?.groottePx ?? 16}
              onChange={(e) => updateDomOverride({ stijlPatch: { groottePx: Math.max(10, Math.min(96, Number(e.target.value) || 16)) } })}
            />
          </label>
          <label className='sb-actie-kleur' title={uk ? 'Колір тексту' : 'Tekstkleur'}>
            <span>A</span>
            <input
              type='color'
              value={/^#[0-9a-f]{6}$/i.test(contrastFg) ? contrastFg : '#1f2937'}
              onChange={(e) => updateDomOverride({ stijlPatch: { tekstKleur: e.target.value } })}
            />
          </label>
          <label className='sb-actie-kleur' title={uk ? 'Колір тла' : 'Achtergrond'}>
            <span>■</span>
            <input
              type='color'
              value={/^#[0-9a-f]{6}$/i.test(contrastBg) ? contrastBg : '#ffffff'}
              onChange={(e) => updateDomOverride({ stijlPatch: { achtergrond: e.target.value } })}
            />
          </label>
          {contrastRatio < 4.5 && (
            <button type='button' className='sb-contrast-pil is-laag' onClick={() => updateDomOverride({ stijlPatch: { tekstKleur: kiesContrastKleur(contrastFg, contrastBg, 4.6) } })}>
              <Wand2 size={12} /> {contrastRatio.toFixed(1)}:1
            </button>
          )}
          <label className='sb-actie-field' title={uk ? 'Скруглення (px)' : 'Hoekradius'}>
            <span>R</span>
            <input
              type='number'
              className='sb-actie-num'
              aria-label={uk ? 'Скруглення кутів (px)' : 'Hoekradius (px)'}
              min={0}
              max={99}
              value={geselecteerdDomOv?.stijl?.straalPx ?? 8}
              onChange={(e) => updateDomOverride({ stijlPatch: { straalPx: Math.max(0, Math.min(99, Number(e.target.value) || 0)) } })}
            />
          </label>
          {geselecteerdDom.huidigHref !== '' && (
            <input
              type='text'
              className='sb-actie-url'
              placeholder='https://…'
              value={domHrefTekst ?? geselecteerdDomOv?.href ?? geselecteerdDom.huidigHref}
              onChange={(e) => {
                const actie = bepaalDomHrefInvoerActie(e.target.value);
                setDomHrefTekst(actie.draft);
                if (actie.commitHref !== undefined) {
                  updateDomOverride({ href: actie.commitHref });
                }
              }}
              onBlur={() => {
                if (domHrefTekst === null) return;
                updateDomOverride({ href: veiligeHref(domHrefTekst) });
                setDomHrefTekst(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && domHrefTekst !== null) {
                  updateDomOverride({ href: veiligeHref(domHrefTekst) });
                  setDomHrefTekst(null);
                  (e.currentTarget as HTMLInputElement).blur();
                }
              }}
            />
          )}
          <button type='button' className='sb-actie-icon' aria-label={uk ? 'Посунути раніше' : 'Eerder plaatsen'} title={uk ? 'Посунути раніше' : 'Eerder plaatsen'} onClick={() => updateDomOverride({ volgorde: (geselecteerdDomOv?.volgorde ?? 0) - 1 })}>↑</button>
          <button type='button' className='sb-actie-icon' aria-label={uk ? 'Посунути пізніше' : 'Later plaatsen'} title={uk ? 'Посунути пізніше' : 'Later plaatsen'} onClick={() => updateDomOverride({ volgorde: (geselecteerdDomOv?.volgorde ?? 0) + 1 })}>↓</button>
          <button type='button' className='sb-actie-btn' onClick={() => updateDomOverride({ verborgen: !geselecteerdDomOv?.verborgen })}>
            {geselecteerdDomOv?.verborgen ? <Eye size={13} /> : <EyeOff size={13} />}
            {geselecteerdDomOv?.verborgen ? (uk ? 'Показати' : 'Tonen') : (uk ? 'Сховати' : 'Verbergen')}
          </button>
          <button type='button' className='sb-actie-icon' aria-label={uk ? 'Скинути цей елемент' : 'Element resetten'} title={uk ? 'Скинути цей елемент' : 'Element resetten'} onClick={() => {
            commitConcept((prev) => verwijderHostElementOverride(prev, paginaSleutel, geselecteerdDom.sleutel));
            setGeselecteerdDom(null);
          }}>
            <RotateCcw size={13} />
          </button>
          <button type='button' className='sb-actie-icon' aria-label={uk ? 'Зняти виділення елемента' : 'Selectie sluiten'} title={uk ? 'Зняти виділення елемента' : 'Selectie sluiten'} onClick={() => setGeselecteerdDom(null)}><X size={13} /></button>
        </div>
      )}

      {/* Контекстна панель вибраної вставленої секції або елемента */}
      {isEditVisueel && !voorbeeldModus && !geselecteerdDom && geselecteerdInvoegSectie && (
        <div className='sb-host-el-balk' data-sb-host-ui='invoeg-balk' role='toolbar' aria-label={uk ? 'Властивості блока' : 'Blokeigenschappen'}>
          {geselecteerdInvoegElement ? (() => {
            const el = geselecteerdInvoegElement;
            const sId = geselecteerdInvoegSectie.id;
            const fg = el.stijl.tekstKleur || basisThema.tekst;
            const bg = el.stijl.achtergrond && el.stijl.achtergrond !== 'transparent' ? el.stijl.achtergrond : geselecteerdInvoegSectie.achtergrond;
            const elRatio = berekenContrast(fg, bg);
            const isVerborgenOp = Boolean(el.stijl.verborgenOp?.includes(apparaat));
            return (
              <>
                <strong className='sb-host-el-naam'>{el.naam || el.soort}</strong>
                {['kop', 'tekst', 'knop', 'kaart', 'vorm', 'formulier'].includes(el.soort) && (
                  <button type='button' className='sb-actie-btn' onClick={() => setInlineInvoegTekst(el.tekst || '')}>
                    <Pencil size={13} /> {uk ? 'Текст' : 'Tekst'}
                  </button>
                )}
                {el.soort === 'widget-zandbak' && (
                  <button type='button' className={`sb-actie-btn ${zandbakCodeOpen ? 'is-actief' : ''}`} onClick={() => setZandbakCodeOpen((v) => !v)}>
                    <Code2 size={13} /> {uk ? 'Код HTML/CSS/JS' : 'Code HTML/CSS/JS'}
                  </button>
                )}
                <label className='sb-actie-field' title={uk ? 'Розмір тексту (px)' : 'Tekstgrootte'}>
                  <span>px</span>
                  <input
                    type='number'
                    className='sb-actie-num'
                    aria-label={uk ? 'Розмір шрифту (px)' : 'Tekstgrootte (px)'}
                    min={10}
                    max={96}
                    value={el.stijl.groottePx ?? 16}
                    onChange={(e) => updateInvoegElement(sId, el.id, { stijlPatch: { groottePx: Math.max(10, Math.min(96, Number(e.target.value) || 16)) } })}
                  />
                </label>
                <label className='sb-actie-kleur' title={uk ? 'Колір тексту' : 'Tekstkleur'}>
                  <span>A</span>
                  <input
                    type='color'
                    value={/^#[0-9a-f]{6}$/i.test(fg) ? fg : '#1f2937'}
                    onChange={(e) => updateInvoegElement(sId, el.id, { stijlPatch: { tekstKleur: e.target.value } })}
                  />
                </label>
                <label className='sb-actie-kleur' title={uk ? 'Колір тла' : 'Achtergrond'}>
                  <span>■</span>
                  <input
                    type='color'
                    value={/^#[0-9a-f]{6}$/i.test(bg) ? bg : '#ffffff'}
                    onChange={(e) => updateInvoegElement(sId, el.id, { stijlPatch: { achtergrond: e.target.value } })}
                  />
                </label>
                {elRatio < 4.5 && (
                  <button type='button' className='sb-contrast-pil is-laag' onClick={() => updateInvoegElement(sId, el.id, { stijlPatch: { tekstKleur: kiesContrastKleur(fg, bg, 4.6) } })}>
                    <Wand2 size={12} /> {elRatio.toFixed(1)}:1
                  </button>
                )}
                <label className='sb-actie-field' title={uk ? 'Скруглення (px)' : 'Hoekradius'}>
                  <span>R</span>
                  <input
                    type='number'
                    className='sb-actie-num'
                    aria-label={uk ? 'Скруглення кутів (px)' : 'Hoekradius (px)'}
                    min={0}
                    max={99}
                    value={el.stijl.straalPx ?? 8}
                    onChange={(e) => updateInvoegElement(sId, el.id, { stijlPatch: { straalPx: Math.max(0, Math.min(99, Number(e.target.value) || 0)) } })}
                  />
                </label>
                <div className='sb-actie-groep'>
                  <button type='button' className={`sb-actie-icon ${el.stijl.tekstUitlijning === 'left' ? 'is-actief' : ''}`} aria-label={uk ? 'Вирівняти ліворуч' : 'Links uitlijnen'} title={uk ? 'Вирівняти ліворуч' : 'Links uitlijnen'} onClick={() => updateInvoegElement(sId, el.id, { stijlPatch: { tekstUitlijning: 'left' } })}><AlignLeft size={13} /></button>
                  <button type='button' className={`sb-actie-icon ${el.stijl.tekstUitlijning === 'center' ? 'is-actief' : ''}`} aria-label={uk ? 'Вирівняти по центру' : 'Centreren'} title={uk ? 'Вирівняти по центру' : 'Centreren'} onClick={() => updateInvoegElement(sId, el.id, { stijlPatch: { tekstUitlijning: 'center' } })}><AlignCenter size={13} /></button>
                  <button type='button' className={`sb-actie-icon ${el.stijl.tekstUitlijning === 'right' ? 'is-actief' : ''}`} aria-label={uk ? 'Вирівняти праворуч' : 'Rechts uitlijnen'} title={uk ? 'Вирівняти праворуч' : 'Rechts uitlijnen'} onClick={() => updateInvoegElement(sId, el.id, { stijlPatch: { tekstUitlijning: 'right' } })}><AlignRight size={13} /></button>
                </div>
                {el.soort === 'knop' && (
                  <input
                    type='text'
                    className='sb-actie-url'
                    placeholder='https://… / #anker'
                    value={el.actie?.doel ?? ''}
                    onChange={(e) => updateInvoegElement(sId, el.id, {
                      actie: {
                        soort: e.target.value.startsWith('#') ? 'anker' : e.target.value.startsWith('/') ? 'pagina' : 'url',
                        doel: e.target.value.startsWith('http') ? veiligeHref(e.target.value) : e.target.value,
                      },
                    })}
                  />
                )}
                {el.soort === 'afbeelding' && (
                  <input
                    type='text'
                    className='sb-actie-url'
                    placeholder='https://…/image.webp'
                    value={el.src ?? ''}
                    onChange={(e) => updateInvoegElement(sId, el.id, { src: veiligeAfbeeldingSrc(e.target.value) })}
                  />
                )}
                <button
                  type='button'
                  className='sb-actie-btn'
                  onClick={() => {
                    const prevLijst = el.stijl.verborgenOp ?? [];
                    const nextLijst = isVerborgenOp ? prevLijst.filter((a) => a !== apparaat) : [...prevLijst, apparaat];
                    updateInvoegElement(sId, el.id, { stijlPatch: { verborgenOp: nextLijst } });
                  }}
                >
                  {isVerborgenOp ? <Eye size={13} /> : <EyeOff size={13} />}
                  {isVerborgenOp ? (uk ? 'Показати' : 'Tonen') : (uk ? 'Сховати' : 'Verbergen')}
                </button>
                <button type='button' className='sb-actie-icon' aria-label={uk ? 'Закрити властивості елемента' : 'Elementeigenschappen sluiten'} title={uk ? 'Закрити властивості елемента' : 'Elementeigenschappen sluiten'} onClick={() => { setGeselecteerdElementId(null); setInlineInvoegTekst(null); setZandbakCodeOpen(false); }}><X size={13} /></button>
              </>
            );
          })() : (
            <>
              <strong className='sb-host-el-naam'>{geselecteerdInvoegSectie.naam}</strong>
              <div className='sb-actie-groep'>
                <button type='button' className={`sb-actie-icon ${geselecteerdInvoegSectie.indeling === 'kolom' ? 'is-actief' : ''}`} aria-label={uk ? 'Розміщення колонкою' : 'Kolomindeling'} title={uk ? 'Колонка' : 'Kolom'} onClick={() => updateInvoegSectie(geselecteerdInvoegSectie.id, { indeling: 'kolom' })}><Rows3 size={13} /></button>
                <button type='button' className={`sb-actie-icon ${geselecteerdInvoegSectie.indeling === 'rij' ? 'is-actief' : ''}`} aria-label={uk ? 'Розміщення рядком' : 'Rij-indeling'} title={uk ? 'Рядок' : 'Rij'} onClick={() => updateInvoegSectie(geselecteerdInvoegSectie.id, { indeling: 'rij' })}><Columns3 size={13} /></button>
                <button type='button' className={`sb-actie-icon ${geselecteerdInvoegSectie.indeling === 'raster' ? 'is-actief' : ''}`} aria-label={uk ? 'Розміщення сіткою' : 'Rasterindeling'} title={uk ? 'Сітка' : 'Raster'} onClick={() => updateInvoegSectie(geselecteerdInvoegSectie.id, { indeling: 'raster', kolommen: geselecteerdInvoegSectie.kolommen ?? 3 })}><LayoutGrid size={13} /></button>
              </div>
              <label className='sb-actie-kleur' title={uk ? 'Тло секції' : 'Sectie-achtergrond'}>
                <span>■</span>
                <input
                  type='color'
                  value={/^#[0-9a-f]{6}$/i.test(geselecteerdInvoegSectie.achtergrond) ? geselecteerdInvoegSectie.achtergrond : '#ffffff'}
                  onChange={(e) => updateInvoegSectie(geselecteerdInvoegSectie.id, { achtergrond: e.target.value })}
                />
              </label>
              <label className='sb-actie-field' title={uk ? 'Вертикальний відступ (px)' : 'Verticale ruimte'}>
                <span>Y</span>
                <input
                  type='number'
                  className='sb-actie-num'
                  aria-label={uk ? 'Вертикальний відступ (px)' : 'Verticale ruimte (px)'}
                  min={8}
                  max={220}
                  value={geselecteerdInvoegSectie.paddingY}
                  onChange={(e) => updateInvoegSectie(geselecteerdInvoegSectie.id, { paddingY: Math.max(8, Math.min(220, Number(e.target.value) || 24)) })}
                />
              </label>
              <button type='button' className='sb-actie-icon' aria-label={uk ? 'Закрити властивості секції' : 'Sectie-eigenschappen sluiten'} title={uk ? 'Закрити властивості секції' : 'Sectie-eigenschappen sluiten'} onClick={() => setGeselecteerdSectieId(null)}><X size={13} /></button>
            </>
          )}
        </div>
      )}

      {/* Інлайн-редагування тексту вставленого елемента */}
      {isEditVisueel && !voorbeeldModus && !geselecteerdDom && geselecteerdInvoegSectie && geselecteerdInvoegElement && inlineInvoegTekst !== null && (
        <div className='sb-host-tekst-editor' data-sb-host-ui='invoeg-tekst-editor'>
          <textarea autoFocus rows={3} value={inlineInvoegTekst} onChange={(e) => setInlineInvoegTekst(e.target.value)} />
          <div className='sb-host-balk-groep'>
            <button type='button' className='primary small' onClick={() => {
              updateInvoegElement(geselecteerdInvoegSectie.id, geselecteerdInvoegElement.id, { tekst: inlineInvoegTekst });
              setInlineInvoegTekst(null);
            }}>
              <Check size={13} /> {uk ? 'Зберегти текст' : 'Opslaan'}
            </button>
            <button type='button' className='secondary small' onClick={() => setInlineInvoegTekst(null)}>
              {uk ? 'Скасувати' : 'Annuleren'}
            </button>
          </div>
        </div>
      )}

      {/* Редактор коду ШІ-віджета (HTML / CSS / JS) на льоту */}
      {isEditVisueel && !voorbeeldModus && zandbakCodeOpen && geselecteerdInvoegSectie && geselecteerdInvoegElement?.soort === 'widget-zandbak' && geselecteerdInvoegElement.zandbak && (
        <div className='sb-host-tekst-editor' data-sb-host-ui='zandbak-code-editor'>
          <strong><Code2 size={14} /> {uk ? 'Код віджета у безпечній пісочниці' : 'Widgetcode in zandbak'}</strong>
          <label className='sb-veld'><span>HTML</span>
            <textarea
              rows={3}
              value={geselecteerdInvoegElement.zandbak.html}
              onChange={(e) => updateInvoegElement(geselecteerdInvoegSectie.id, geselecteerdInvoegElement.id, {
                zandbak: { ...geselecteerdInvoegElement.zandbak!, html: e.target.value },
              })}
            />
          </label>
          <label className='sb-veld'><span>CSS</span>
            <textarea
              rows={3}
              value={geselecteerdInvoegElement.zandbak.css}
              onChange={(e) => updateInvoegElement(geselecteerdInvoegSectie.id, geselecteerdInvoegElement.id, {
                zandbak: { ...geselecteerdInvoegElement.zandbak!, css: e.target.value },
              })}
            />
          </label>
          <label className='sb-veld'><span>JavaScript</span>
            <textarea
              rows={3}
              value={geselecteerdInvoegElement.zandbak.js}
              onChange={(e) => updateInvoegElement(geselecteerdInvoegSectie.id, geselecteerdInvoegElement.id, {
                zandbak: { ...geselecteerdInvoegElement.zandbak!, js: e.target.value },
              })}
            />
          </label>
          <div className='sb-host-balk-groep'>
            <button type='button' className='secondary small' onClick={() => setZandbakCodeOpen(false)}>
              <Check size={13} /> {uk ? 'Готово' : 'Klaar'}
            </button>
          </div>
        </div>
      )}

      {/* Інлайн-віконце редагування тексту вибраного елемента */}
      {isEditVisueel && !voorbeeldModus && geselecteerdDom && inlineDomTekst !== null && (
        <div className='sb-host-tekst-editor' data-sb-host-ui='tekst-editor'>
          <textarea
            autoFocus
            rows={3}
            value={inlineDomTekst}
            onChange={(e) => setInlineDomTekst(e.target.value)}
          />
          <div className='sb-host-balk-groep'>
            <button type='button' className='primary small' onClick={() => {
              updateDomOverride({ tekst: inlineDomTekst });
              setInlineDomTekst(null);
            }}>
              <Check size={13} /> {uk ? 'Зберегти текст' : 'Opslaan'}
            </button>
            <button type='button' className='secondary small' onClick={() => setInlineDomTekst(null)}>
              {uk ? 'Скасувати' : 'Annuleren'}
            </button>
          </div>
        </div>
      )}

      {/* Панель перемикання власних сторінок, якщо їх додано в наш сайт */}
      {customPaginas.length > 0 && !signedOut && (
        <nav className='sb-host-pag-balk' data-sb-host-ui='custom-pages-nav' aria-label={uk ? 'Власні сторінки сайту' : 'Eigen pagina’s'}>
          <button type='button' className={!actieveCustomPagina ? 'is-actief' : ''} onClick={() => kiesCustomPagina(null)}>
            {uk ? 'Основна сторінка' : 'Hoofdpagina'}
          </button>
          {customPaginas.map((p) => (
            <button key={p.id} type='button' className={actieveCustomPagina?.id === p.id ? 'is-actief' : ''} onClick={() => kiesCustomPagina(p.id)}>
              {p.titel}
            </button>
          ))}
        </nav>
      )}

      {geselecteerdDom?.inTopbar && topbarEl && selectieKaderNode ? createPortal(selectieKaderNode, topbarEl) : null}
      {inspectKader?.inTopbar && topbarEl && inspectKaderNode ? createPortal(inspectKaderNode, topbarEl) : null}

      <div
        ref={inhoudSchilRef}
        className='sb-host-inhoud-schil'
        style={isEditVisueel && apparaatBreedte ? { maxWidth: apparaatBreedte, margin: '0 auto' } : undefined}
      >
        {/* Рамка підсвітки вибраного елемента або наведеного шару поверх сторінки */}
        {!geselecteerdDom?.inTopbar ? selectieKaderNode : null}
        {!inspectKader?.inTopbar ? inspectKaderNode : null}

        {actieveCustomPagina ? (
          <div className='sb-host-custom-pag' data-sb-host-ui='custom-page'>
            <HostSectieSlot
              plaats='boven-inhoud'
              secties={actieveCustomPagina.secties.map((sec, idx) => ({ id: sec.id, plaats: 'boven-inhoud', volgorde: idx, sectie: sec }))}
              taal={lang}
              thema={basisThema}
              apparaat={apparaat}
              bewerkModus={isEditVisueel && !voorbeeldModus}
              geselecteerdSectieId={geselecteerdSectieId}
              geselecteerdElementId={geselecteerdElementId}
              onSelectSectie={(sId) => { setGeselecteerdSectieId(sId); setGeselecteerdElementId(null); setGeselecteerdDom(null); setInlineInvoegTekst(null); setZandbakCodeOpen(false); }}
              onSelectElement={(sId, eId) => { setGeselecteerdSectieId(sId); setGeselecteerdElementId(eId); setGeselecteerdDom(null); setInlineInvoegTekst(null); setZandbakCodeOpen(false); }}
              onCommitElementTekst={(sId, eId, tekst) => commitConcept((prev) => ({
                ...prev,
                aangepastePaginas: prev.aangepastePaginas.map((pg) => (pg.id === actieveCustomPagina.id ? {
                  ...pg,
                  secties: pg.secties.map((sec) => (sec.id === sId ? { ...sec, kinderen: sec.kinderen.map((k) => (k.id === eId ? { ...k, tekst } : k)) } : sec)),
                } : pg)),
              }))}
              onVerplaatsSectie={(sId, dir) => commitConcept((prev) => ({
                ...prev,
                aangepastePaginas: prev.aangepastePaginas.map((pg) => {
                  if (pg.id !== actieveCustomPagina.id) return pg;
                  const idx = pg.secties.findIndex((s) => s.id === sId);
                  const nieuwIdx = idx + dir;
                  if (idx < 0 || nieuwIdx < 0 || nieuwIdx >= pg.secties.length) return pg;
                  const lijst = [...pg.secties];
                  const [item] = lijst.splice(idx, 1);
                  lijst.splice(nieuwIdx, 0, item);
                  return { ...pg, secties: lijst };
                }),
              }))}
              onHerordenSectie={(bronId, doelId) => commitConcept((prev) => ({
                ...prev,
                aangepastePaginas: prev.aangepastePaginas.map((pg) => {
                  if (pg.id !== actieveCustomPagina.id) return pg;
                  const bronIdx = pg.secties.findIndex((s) => s.id === bronId);
                  const doelIdx = pg.secties.findIndex((s) => s.id === doelId);
                  if (bronIdx < 0 || doelIdx < 0 || bronIdx === doelIdx) return pg;
                  const lijst = [...pg.secties];
                  const [item] = lijst.splice(bronIdx, 1);
                  lijst.splice(doelIdx, 0, item);
                  return { ...pg, secties: lijst };
                }),
              }))}
              onVerwijderSectie={(sId) => {
                commitConcept((prev) => ({
                  ...prev,
                  aangepastePaginas: prev.aangepastePaginas.map((pg) => (pg.id === actieveCustomPagina.id ? {
                    ...pg,
                    secties: pg.secties.filter((sec) => sec.id !== sId),
                  } : pg)),
                }));
                if (geselecteerdSectieId === sId) { setGeselecteerdSectieId(null); setGeselecteerdElementId(null); }
              }}
              onVerwijderElement={(sId, eId) => {
                commitConcept((prev) => ({
                  ...prev,
                  aangepastePaginas: prev.aangepastePaginas.map((pg) => (pg.id === actieveCustomPagina.id ? {
                    ...pg,
                    secties: pg.secties.map((sec) => (sec.id === sId ? { ...sec, kinderen: verwijderSectieElement([sec], eId)[0]?.kinderen ?? sec.kinderen } : sec)),
                  } : pg)),
                }));
                if (geselecteerdElementId === eId) setGeselecteerdElementId(null);
              }}
              onOpenToevoegenInSlot={(_pl, sId) => {
                setDoelSectieVoorEl(sId ?? null);
                setZijPaneel('toevoegen');
              }}
              onOpenAiVoorSlot={(_pl, sId) => {
                if (sId) setGeselecteerdSectieId(sId);
                setZijPaneel('ai');
              }}
            />
          </div>
        ) : (
          <>
            {sectieSlots('boven-held')}
            {sectieSlots('onder-held')}
            {sectieSlots('boven-inhoud')}
            {children}
            {sectieSlots('onder-inhoud')}
            {sectieSlots('voet')}
          </>
        )}
      </div>
    </div>
  );
}
