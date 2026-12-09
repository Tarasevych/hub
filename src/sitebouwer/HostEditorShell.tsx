// SITEBOUWER-006 — повноцінний живий візуальний редактор нашого існуючого сайту Mijn Ruimte у стилі Wix Harmony.
// Працює поверх будь-якої сторінки (hub, ai, mail, cloud, crm, huis…): клік по будь-якому блоку/кнопці/тексту,
// перетягування, зміна кольорів/шрифтів/відступів/порядку/посилань, приховування, вставка секцій/форм/CMS/ШІ-віджетів і власних сторінок.
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import './sitebouwer.css';
import {
  Check,
  Eye,
  EyeOff,
  History,
  Layers,
  Monitor,
  Move,
  Paintbrush,
  Pencil,
  Plus,
  Redo2,
  Rocket,
  RotateCcw,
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
  veiligeHref,
  voegElementToeAanSectie,
  verwijderElement as verwijderSectieElement,
  type BouwerApparaat,
  type BouwerTaal,
  type ElementStijl,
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
  berekenElementSleutel,
  isHostUiElement,
  leesElementLabel,
  magTekstInlineVervangen,
  pasHostOverridesOpDomToe,
  pasHostThemaToe,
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

export default function HostEditorOverlay({
  lang, current, activeTab, signedOut, vlagAan, tabContext, workspaceEl,
  bewerkModus, onSetBewerkModus, onKanBewerkenChange, children,
}: HostEditorOverlayProps) {
  const uk = lang === 'uk';
  const paginaSleutel = useMemo(
    () => normaliseerHostPaginaSleutel(`${current || 'hub'}:${activeTab || 'overview'}`),
    [current, activeTab],
  );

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

  // Режим редагування: вибір DOM-елемента або вставленої секції
  const [voorbeeldModus, setVoorbeeldModus] = useState(false);
  const [apparaat, setApparaat] = useState<BouwerApparaat>('computer');
  const [zijPaneel, setZijPaneel] = useState<ZijPaneel>(null);
  const [doelSlot, setDoelSlot] = useState<HostSlotPlaats>('onder-held');
  const [doelSectieVoorEl, setDoelSectieVoorEl] = useState<string | null>(null);

  const [geselecteerdDom, setGeselecteerdDom] = useState<{
    sleutel: string;
    label: string;
    rect: { left: number; top: number; width: number; height: number };
    kanTekst: boolean;
    huidigTekst: string;
    huidigHref: string;
  } | null>(null);
  const [inlineDomTekst, setInlineDomTekst] = useState<string | null>(null);
  const [geselecteerdSectieId, setGeselecteerdSectieId] = useState<string | null>(null);
  const [geselecteerdElementId, setGeselecteerdElementId] = useState<string | null>(null);

  // Власні сторінки
  const [actiefCustomPagId, setActiefCustomPagId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const p = new URLSearchParams(window.location.search).get('sb_pag');
    return p || null;
  });
  const [nieuwePaginaTitel, setNieuwePaginaTitel] = useState('');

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
      if (kan && res.concept) setConcept(res.concept);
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
    const qp = new URLSearchParams(window.location.search);
    if (qp.get('sb_edit') === '1' && magBewerken && !bewerkModus) {
      onSetBewerkModus(true);
    }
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

  const bewaarConceptNu = useCallback(async (doelDoc: HostSiteOntwerp, bron: 'handmatig' | 'ai' = 'handmatig', omschrijving?: string) => {
    if (!magBewerken) return;
    setBewaarStatus('bezig');
    try {
      const ant = await hostSiteKlant.bewaren(tabContext, {
        doc: doelDoc,
        verwachteVersie: doelDoc.versie,
        bron,
        omschrijving,
      });
      setConcept(ant.concept);
      if (ant.revisie) setRevisies((r) => [ant.revisie!, ...r]);
      setBewaarStatus('opgeslagen');
    } catch (err) {
      setBewaarStatus('fout');
      setMelding(err instanceof Error ? err.message : String(err));
    }
  }, [magBewerken, tabContext]);

  const commitConcept = useCallback((updater: (prev: HostSiteOntwerp) => HostSiteOntwerp) => {
    setConcept((prev) => {
      const next = updater(prev);
      setUndoStack((u) => [...u.slice(-(MAX_UNDO - 1)), prev]);
      setRedoStack([]);
      setBewaarStatus('concept');
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = window.setTimeout(() => {
        void bewaarConceptNu(next);
      }, 650);
      return next;
    });
  }, [bewaarConceptNu]);

  const undo = useCallback(() => {
    setUndoStack((u) => {
      if (!u.length) return u;
      const vorig = { ...u[u.length - 1], versie: concept.versie };
      setRedoStack((r) => [concept, ...r.slice(0, MAX_UNDO - 1)]);
      setConcept(vorig);
      setBewaarStatus('concept');
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = window.setTimeout(() => { void bewaarConceptNu(vorig); }, 650);
      return u.slice(0, -1);
    });
  }, [concept, bewaarConceptNu]);

  const redo = useCallback(() => {
    setRedoStack((r) => {
      if (!r.length) return r;
      const volgend = { ...r[0], versie: concept.versie };
      setUndoStack((u) => [...u.slice(-(MAX_UNDO - 1)), concept]);
      setConcept(volgend);
      setBewaarStatus('concept');
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = window.setTimeout(() => { void bewaarConceptNu(volgend); }, 650);
      return r.slice(1);
    });
  }, [concept, bewaarConceptNu]);

  // Перехоплювач кліків наживо по реальній сторінці у режимі редагування
  useEffect(() => {
    if (!bewerkModus || voorbeeldModus || !magBewerken) {
      setGeselecteerdDom(null);
      setInlineDomTekst(null);
      return;
    }
    const onKlik = (e: MouseEvent) => {
      const doel = e.target as HTMLElement | null;
      if (!doel || isHostUiElement(doel)) return;
      if (!doel.closest('.canonical-content, .canonical-topbar')) return;
      e.preventDefault();
      e.stopPropagation();

      const sleutel = berekenElementSleutel(doel);
      const r = doel.getBoundingClientRect();
      const wsRect = workspaceEl?.getBoundingClientRect() ?? { left: 0, top: 0 };
      const scrollTop = workspaceEl?.scrollTop ?? 0;
      const scrollLeft = workspaceEl?.scrollLeft ?? 0;
      const bestaande = haalHostPagina(concept, paginaSleutel).elementen[sleutel];

      setGeselecteerdSectieId(null);
      setGeselecteerdElementId(null);
      setInlineDomTekst(null);
      setGeselecteerdDom({
        sleutel,
        label: bestaande?.label || leesElementLabel(doel),
        rect: {
          left: r.left - wsRect.left + scrollLeft,
          top: r.top - wsRect.top + scrollTop,
          width: r.width,
          height: r.height,
        },
        kanTekst: magTekstInlineVervangen(doel),
        huidigTekst: (doel.textContent || '').trim(),
        huidigHref: doel.tagName === 'A' ? (doel.getAttribute('href') || '') : '',
      });
    };
    const onDbl = (e: MouseEvent) => {
      const doel = e.target as HTMLElement | null;
      if (!doel || isHostUiElement(doel) || !magTekstInlineVervangen(doel)) return;
      if (!doel.closest('.canonical-content, .canonical-topbar')) return;
      e.preventDefault();
      e.stopPropagation();
      const sleutel = berekenElementSleutel(doel);
      const bestaande = haalHostPagina(concept, paginaSleutel).elementen[sleutel];
      setInlineDomTekst(bestaande?.tekst ?? (doel.textContent || '').trim());
    };
    document.addEventListener('click', onKlik, true);
    document.addEventListener('dblclick', onDbl, true);
    return () => {
      document.removeEventListener('click', onKlik, true);
      document.removeEventListener('dblclick', onDbl, true);
    };
  }, [bewerkModus, voorbeeldModus, magBewerken, workspaceEl, concept, paginaSleutel]);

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
        const el = document.querySelector<HTMLElement>(geselecteerdDom.sleutel);
        if (el) el.style.transform = `translate(${laatstDx}px, ${laatstDy}px)`;
      } catch { /* ігноруємо тимчасово */ }
    };
    const onEnd = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onEnd);
      if (laatstDx !== origDx || laatstDy !== origDy) {
        updateDomOverride({ stijlPatch: { x: laatstDx, y: laatstDy } });
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onEnd);
  };

  const publiceerNu = async () => {
    setBewaarStatus('bezig');
    setMelding(null);
    try {
      await bewaarConceptNu(concept);
      const res = await hostSiteKlant.publiceren(tabContext);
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
    setMelding(null);
    try {
      const res = await hostSiteKlant.reset(tabContext, ookPublicatie);
      setConcept(res.concept);
      setGepubliceerd(res.gepubliceerd);
      setRevisies((r) => [res.revisie, ...r]);
      setGeselecteerdDom(null);
      setMelding(uk ? 'Скидання виконано успішно.' : 'Ontwerp teruggezet naar standaard.');
    } catch (err) {
      setMelding(err instanceof Error ? err.message : String(err));
    }
  };

  const vraagAi = async () => {
    const prompt = aiOpdracht.trim();
    if (!prompt) return;
    setAiBezig(true);
    setMelding(null);
    try {
      const basis = aiPreview ? aiPreview.origineel : concept;
      const res = await hostSiteKlant.ai(tabContext, {
        opdracht: prompt,
        paginaSleutel,
        doc: basis,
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
    commitConcept((prev) => voegHostSectieToe(prev, paginaSleutel, doelSlot, sec));
    setGeselecteerdSectieId(sec.id);
    setZijPaneel(null);
  };

  const voegElementInSlotToe = (soort: SiteElementSoort) => {
    const el = maakNieuwElement(soort, lang, basisThema);
    if (doelSectieVoorEl) {
      commitConcept((prev) => updateHostSectie(prev, paginaSleutel, doelSectieVoorEl, (s) => ({
        ...s,
        kinderen: voegElementToeAanSectie([s], s.id, el)[0].kinderen,
      })));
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
    setGeselecteerdElementId(el.id);
    setZijPaneel(null);
  };

  const customPaginas = zichtbaarOntwerp?.aangepastePaginas ?? [];
  const actieveCustomPagina = customPaginas.find((p) => p.id === actiefCustomPagId || p.pad === actiefCustomPagId) ?? null;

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
  const paginaOverridesLijst = Object.values(haalHostPagina(concept, paginaSleutel).elementen);
  const contrastFg = geselecteerdDomOv?.stijl?.tekstKleur || basisThema.tekst;
  const contrastBg = geselecteerdDomOv?.stijl?.achtergrond || basisThema.achtergrond;
  const contrastRatio = berekenContrast(contrastFg, contrastBg);

  return (
    <div className={`sb-host-root ${isEditVisueel && !voorbeeldModus ? 'is-bewerken' : ''}`}>
      {/* Верхня студійна панель Wix Harmony усередині сайту (липка у межах робочої області) */}
      {isEditVisueel && (
        <div className='sb-host-balk' data-sb-host-ui='balk' role='toolbar' aria-label={uk ? 'Редактор сайту Mijn Ruimte' : 'Site-editor Mijn Ruimte'}>
          <div className='sb-host-balk-groep'>
            <span className='sb-host-merk'>
              <Sparkles size={14} /> {uk ? 'Живий редактор сайту' : 'Live site-editor'}
            </span>
            <code className='sb-host-pagbadge'>{paginaSleutel}</code>
          </div>

          <div className='sb-host-balk-groep'>
            <button type='button' className={apparaat === 'computer' ? 'is-actief' : ''} title={uk ? 'Комп’ютер' : 'Desktop'} onClick={() => setApparaat('computer')}><Monitor size={14} /></button>
            <button type='button' className={apparaat === 'tablet' ? 'is-actief' : ''} title={uk ? 'Планшет' : 'Tablet'} onClick={() => setApparaat('tablet')}><Tablet size={14} /></button>
            <button type='button' className={apparaat === 'telefoon' ? 'is-actief' : ''} title={uk ? 'Смартфон' : 'Mobiel'} onClick={() => setApparaat('telefoon')}><Smartphone size={14} /></button>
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
              <Layers size={14} /> {uk ? `Правки (${paginaOverridesLijst.length})` : `Aanpassingen (${paginaOverridesLijst.length})`}
            </button>
            <button type='button' className={zijPaneel === 'revisies' ? 'is-actief' : ''} onClick={() => setZijPaneel(zijPaneel === 'revisies' ? null : 'revisies')}>
              <History size={14} /> {uk ? 'Історія' : 'Revisies'}
            </button>
            <button type='button' className={`sb-host-ai-knop ${zijPaneel === 'ai' ? 'is-actief' : ''}`} onClick={() => setZijPaneel(zijPaneel === 'ai' ? null : 'ai')}>
              <Sparkles size={14} /> {uk ? 'ШІ-помічник' : 'AI-assistent'}
            </button>
          </div>

          <div className='sb-host-balk-groep'>
            <button type='button' disabled={!undoStack.length} title={uk ? 'Скасувати' : 'Ongedaan'} onClick={undo}><Undo2 size={14} /></button>
            <button type='button' disabled={!redoStack.length} title={uk ? 'Повернути' : 'Opnieuw'} onClick={redo}><Redo2 size={14} /></button>
            <button type='button' className={voorbeeldModus ? 'is-actief' : ''} onClick={() => setVoorbeeldModus((v) => !v)}>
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
              onSetBewerkModus(false);
              if (typeof window !== 'undefined' && window.location.search.includes('sb_edit=')) {
                const u = new URL(window.location.href);
                u.searchParams.delete('sb_edit');
                window.history.replaceState({}, '', u.toString());
              }
            }}>
              <X size={14} /> {uk ? 'Готово' : 'Klaar'}
            </button>
          </div>
        </div>
      )}

      {isEditVisueel && melding && (
        <div className='sb-host-melding' data-sb-host-ui='melding'>
          <span>{melding}</span>
          <button type='button' onClick={() => setMelding(null)}><X size={13} /></button>
        </div>
      )}

      {/* Попередній перегляд ШІ наживо */}
      {isEditVisueel && aiPreview && (
        <div className='sb-host-ai-preview' data-sb-host-ui='ai-preview'>
          <span><Sparkles size={14} /> <strong>{aiPreview.bron}</strong> · {aiPreview.samenvatting}</span>
          <div className='sb-host-balk-groep'>
            <button type='button' className='primary small' onClick={() => {
              const volgende = aiPreview.kandidaat;
              setAiPreview(null);
              setAiOpdracht('');
              commitConcept(() => volgende);
              void bewaarConceptNu(volgende, 'ai', aiPreview.samenvatting);
            }}>
              <Check size={13} /> {uk ? 'Застосувати зміни' : 'Toepassen'}
            </button>
            <button type='button' className='secondary small' onClick={() => setAiPreview(null)}>
              <X size={13} /> {uk ? 'Скасувати' : 'Annuleren'}
            </button>
          </div>
        </div>
      )}

      {/* Бокова висувна панель конструктора наживо */}
      {isEditVisueel && !voorbeeldModus && zijPaneel && (
        <aside className='sb-host-lade' data-sb-host-ui='lade' aria-label={uk ? 'Інструменти редактора' : 'Editorpaneel'}>
          <header className='sb-host-lade-kop'>
            <strong>
              {zijPaneel === 'toevoegen' ? (uk ? 'Додати на сторінку' : 'Toevoegen aan pagina')
                : zijPaneel === 'thema' ? (uk ? 'Кольори й тема сайту' : 'Thema en kleuren')
                  : zijPaneel === 'paginas' ? (uk ? 'Власні сторінки сайту' : 'Eigen pagina’s')
                    : zijPaneel === 'lagen' ? (uk ? 'Змінені та приховані елементи' : 'Aangepaste en verborgen elementen')
                      : zijPaneel === 'revisies' ? (uk ? 'Історія версій і скид' : 'Revisiegeschiedenis & reset')
                        : (uk ? 'ШІ-майстер на льоту' : 'Live AI-assistent')}
            </strong>
            <button type='button' className='sb-icon-btn' onClick={() => setZijPaneel(null)}><X size={14} /></button>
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
              <h4>{uk ? 'Готові секції (16 шаблонів)' : 'Kant-en-klare secties'}</h4>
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
              <p>{uk ? 'Оберіть готову палітру або задайте власні кольори для всього сайту:' : 'Kies een merkset of eigen kleuren voor heel Mijn Ruimte:'}</p>
              <div className='sb-merk-chips'>
                {BRAND_KITS.map((k) => (
                  <button key={k.merkId} type='button' className={basisThema.merkId === k.merkId ? 'is-actief' : ''} onClick={() => commitConcept((prev) => ({ ...prev, thema: k }))}>
                    <i style={{ background: k.primair }} /> {k.naam.split('·')[uk ? 0 : 1]?.trim() || k.naam}
                  </button>
                ))}
              </div>
              <div className='sb-host-kleuren'>
                {([
                  ['primair', uk ? 'Акцент / Кнопки' : 'Accent'],
                  ['achtergrond', uk ? 'Тло сайту' : 'Achtergrond'],
                  ['oppervlak', uk ? 'Панелі та картки' : 'Panelen'],
                  ['tekst', uk ? 'Основний текст' : 'Tekstkleur'],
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
              <button type='button' className='secondary small' onClick={() => commitConcept((prev) => ({ ...prev, thema: {} }))}>
                <RotateCcw size={13} /> {uk ? 'Скинути тему сайту' : 'Thema resetten'}
              </button>
            </div>
          )}

          {zijPaneel === 'paginas' && (
            <div className='sb-host-lade-body'>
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
                    secties: [maakSectieVanSjabloon('hero-licht', lang, basisThema)],
                    versie: 1,
                  };
                  commitConcept((prev) => ({ ...prev, aangepastePaginas: [...prev.aangepastePaginas, nieuw] }));
                  setNieuwePaginaTitel('');
                  setActiefCustomPagId(id);
                }}>
                  <Plus size={13} /> {uk ? 'Створити' : 'Maken'}
                </button>
              </div>
              {customPaginas.map((p) => (
                <div key={p.id} className='sb-host-rij'>
                  <button type='button' className={actiefCustomPagId === p.id ? 'is-actief' : ''} onClick={() => setActiefCustomPagId(actiefCustomPagId === p.id ? null : p.id)}>
                    {p.titel} ({p.pad})
                  </button>
                  <button type='button' className='sb-icon-btn' title={uk ? 'Видалити сторінку' : 'Verwijderen'} onClick={() => {
                    commitConcept((prev) => ({ ...prev, aangepastePaginas: prev.aangepastePaginas.filter((x) => x.id !== p.id) }));
                    if (actiefCustomPagId === p.id) setActiefCustomPagId(null);
                  }}>
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
              {actiefCustomPagId && (
                <button type='button' className='secondary small' onClick={() => setActiefCustomPagId(null)}>
                  {uk ? 'Повернутися до основної сторінки' : 'Terug naar hoofdpagina'}
                </button>
              )}
            </div>
          )}

          {zijPaneel === 'lagen' && (
            <div className='sb-host-lade-body'>
              {paginaOverridesLijst.length === 0 ? (
                <p>{uk ? 'Натисніть на будь-який заголовок, кнопку, картку чи текст на сторінці, щоб відредагувати їх наживо.' : 'Klik op een kop, knop, kaart of tekst op de pagina om deze live te bewerken.'}</p>
              ) : (
                <>
                  {paginaOverridesLijst.map((ov) => (
                    <div key={ov.sleutel} className='sb-host-rij'>
                      <span>{ov.verborgen ? '👁‍🗨 ' : ''}{ov.label || ov.sleutel}</span>
                      <div className='sb-host-balk-groep'>
                        {ov.verborgen && (
                          <button type='button' className='secondary small' onClick={() => commitConcept((prev) => pasHostElementOverrideToe(prev, paginaSleutel, { sleutel: ov.sleutel, verborgen: false }))}>
                            <Eye size={12} /> {uk ? 'Показати' : 'Tonen'}
                          </button>
                        )}
                        <button type='button' className='sb-icon-btn' title={uk ? 'Скинути правку елемента' : 'Element resetten'} onClick={() => commitConcept((prev) => verwijderHostElementOverride(prev, paginaSleutel, ov.sleutel))}>
                          <RotateCcw size={12} />
                        </button>
                      </div>
                    </div>
                  ))}
                  <button type='button' className='secondary small' onClick={() => commitConcept((prev) => herstelHostPagina(prev, paginaSleutel))}>
                    <RotateCcw size={13} /> {uk ? 'Скинути всі правки цієї сторінки' : 'Alle wijzigingen van deze pagina resetten'}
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
              {revisies.map((rev) => (
                <div key={rev.id} className='sb-host-rij'>
                  <div>
                    <strong>{rev.omschrijving}</strong>
                    <small>{rev.bron} · {new Date(rev.aangemaaktOp).toLocaleString()}</small>
                  </div>
                  <button type='button' className='secondary small' onClick={async () => {
                    const ant = await hostSiteKlant.herstelRevisie(tabContext, rev.id);
                    setConcept(ant.concept);
                    setRevisies((r) => [ant.revisie, ...r]);
                    setMelding(uk ? 'Ревізію відновлено в чернетку.' : 'Revisie hersteld naar concept.');
                  }}>
                    {uk ? 'Відновити' : 'Herstellen'}
                  </button>
                </div>
              ))}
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
              value={geselecteerdDomOv?.href ?? geselecteerdDom.huidigHref}
              onChange={(e) => updateDomOverride({ href: veiligeHref(e.target.value) })}
            />
          )}
          <button type='button' className='sb-actie-icon' title={uk ? 'Посунути раніше (order -1)' : 'Eerder plaatsen'} onClick={() => updateDomOverride({ volgorde: (geselecteerdDomOv?.volgorde ?? 0) - 1 })}>↑</button>
          <button type='button' className='sb-actie-icon' title={uk ? 'Посунути пізніше (order +1)' : 'Later plaatsen'} onClick={() => updateDomOverride({ volgorde: (geselecteerdDomOv?.volgorde ?? 0) + 1 })}>↓</button>
          <button type='button' className='sb-actie-btn' onClick={() => updateDomOverride({ verborgen: !geselecteerdDomOv?.verborgen })}>
            {geselecteerdDomOv?.verborgen ? <Eye size={13} /> : <EyeOff size={13} />}
            {geselecteerdDomOv?.verborgen ? (uk ? 'Показати' : 'Tonen') : (uk ? 'Сховати' : 'Verbergen')}
          </button>
          <button type='button' className='sb-actie-icon' title={uk ? 'Скинути цей елемент' : 'Element resetten'} onClick={() => {
            commitConcept((prev) => verwijderHostElementOverride(prev, paginaSleutel, geselecteerdDom.sleutel));
            setGeselecteerdDom(null);
          }}>
            <RotateCcw size={13} />
          </button>
          <button type='button' className='sb-actie-icon' onClick={() => setGeselecteerdDom(null)}><X size={13} /></button>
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
          <button type='button' className={!actieveCustomPagina ? 'is-actief' : ''} onClick={() => setActiefCustomPagId(null)}>
            {uk ? 'Основна сторінка' : 'Hoofdpagina'}
          </button>
          {customPaginas.map((p) => (
            <button key={p.id} type='button' className={actieveCustomPagina?.id === p.id ? 'is-actief' : ''} onClick={() => setActiefCustomPagId(p.id)}>
              {p.titel}
            </button>
          ))}
        </nav>
      )}

      <div
        className='sb-host-inhoud-schil'
        style={isEditVisueel && apparaatBreedte ? { maxWidth: apparaatBreedte, margin: '0 auto' } : undefined}
      >
        {/* Рамка підсвітки вибраного елемента поверх сторінки */}
        {isEditVisueel && !voorbeeldModus && geselecteerdDom && (
          <div
            className='sb-host-selectie-kader'
            data-sb-host-ui='selectie-kader'
            style={{
              left: `${Math.max(0, geselecteerdDom.rect.left - 3)}px`,
              top: `${Math.max(0, geselecteerdDom.rect.top - 3)}px`,
              width: `${Math.max(24, geselecteerdDom.rect.width + 6)}px`,
              height: `${Math.max(20, geselecteerdDom.rect.height + 6)}px`,
            }}
          />
        )}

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
              onSelectSectie={(sId) => { setGeselecteerdSectieId(sId); setGeselecteerdElementId(null); }}
              onSelectElement={(sId, eId) => { setGeselecteerdSectieId(sId); setGeselecteerdElementId(eId); }}
              onCommitElementTekst={(sId, eId, tekst) => commitConcept((prev) => ({
                ...prev,
                aangepastePaginas: prev.aangepastePaginas.map((pg) => (pg.id === actieveCustomPagina.id ? {
                  ...pg,
                  secties: pg.secties.map((sec) => (sec.id === sId ? { ...sec, kinderen: sec.kinderen.map((k) => (k.id === eId ? { ...k, tekst } : k)) } : sec)),
                } : pg)),
              }))}
              onVerplaatsSectie={() => undefined}
              onVerwijderSectie={(sId) => commitConcept((prev) => ({
                ...prev,
                aangepastePaginas: prev.aangepastePaginas.map((pg) => (pg.id === actieveCustomPagina.id ? {
                  ...pg,
                  secties: pg.secties.filter((sec) => sec.id !== sId),
                } : pg)),
              }))}
              onVerwijderElement={(sId, eId) => commitConcept((prev) => ({
                ...prev,
                aangepastePaginas: prev.aangepastePaginas.map((pg) => (pg.id === actieveCustomPagina.id ? {
                  ...pg,
                  secties: pg.secties.map((sec) => (sec.id === sId ? { ...sec, kinderen: verwijderSectieElement([sec], eId)[0]?.kinderen ?? sec.kinderen } : sec)),
                } : pg)),
              }))}
              onOpenToevoegenInSlot={() => setZijPaneel('toevoegen')}
              onOpenAiVoorSlot={() => setZijPaneel('ai')}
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
