// SITEBOUWER-001 — повнофункціональна студія в стилі Wix Harmony:
// верхня панель (Бренд сайту, Масштаб, Undo/Redo, Автозбереження, Ревізії, Перегляд, Експорт ZIP, Опублікувати),
// контекстна підпанель дій, полотно, плаваючий док «+ Додати» (Елементи/Розділи/Сторінки), Шари, Аудит WCAG та ШІ-майстер на льоту.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../platform/client';
import {
  ArrowLeft, Check, ClipboardList, Cloud, Code2, Columns3, Database, Download, Eye, Globe, HelpCircle, History,
  Image as ImageIcon, Languages, Layers, Palette, Plus, Redo2, Rocket, Save, Search, ShieldCheck,
  Sparkles, Tag, Trash2, Undo2, Wand2, Workflow, X,
} from 'lucide-react';
import BouwerAanbodPaneel from './BouwerAanbodPaneel';
import BouwerActieBalk from './BouwerActieBalk';
import BouwerAnimatieEnLightboxPaneel from './BouwerAnimatieEnLightboxPaneel';
import BouwerAutomatiseringenEnAiPaneel, { type AriaAiVoorstelResultaat } from './BouwerAutomatiseringenEnAiPaneel';
import BouwerCanvas from './BouwerCanvas';
import BouwerCmsPaneel from './BouwerCmsPaneel';
import BouwerElementenCatalogus, { maakElementUitCatalogus } from './BouwerElementenCatalogus';
import BouwerFormulierenPaneel from './BouwerFormulierenPaneel';
import BouwerHulpPaneel from './BouwerHulpPaneel';
import BouwerInspecteur from './BouwerInspecteur';
import BouwerMediaPaneel, { type MediaCatalogusItem, type MediaVoorraadPreset } from './BouwerMediaPaneel';
import BouwerMeertaligEnImportPaneel from './BouwerMeertaligEnImportPaneel';
import BouwerMerkPaneel from './BouwerMerkPaneel';
import type { OverlegRasterMoment, OverlegRasterSoort } from './BouwerOverlegLaag';
import BouwerSeoDomeinPaneel from './BouwerSeoDomeinPaneel';
import BouwerWerkbladEnSkillsModal from './BouwerWerkbladEnSkillsModal';
import { siteBouwerKlant } from './sitebouwer-client';
import { useVlag } from '../functievlag-lezen';
import { formatteerAanbodPrijs, SITEBOUWER_AANBOD_VLAG, type AanbodKaartItem } from '../../shared/sitebouwer-aanbod-model';
import { controleerPaginaKwaliteit, herstelPaginaAutomatisch } from '../../shared/sitebouwer-audit';
import type { SiteAutomatisering } from '../../shared/sitebouwer-automatiseringen';
import type { BlogBericht } from '../../shared/sitebouwer-blog-en-formulieren-v2';
import type { SiteBundelMediaInvoer, UitgepakteSiteBundel } from '../../shared/sitebouwer-bundel';
import { maakSiteZip } from '../../shared/sitebouwer-compiler';
import type { CmsCollectie, CmsItem, CmsRepeaterBinding, SiteFormulierSchema } from '../../shared/sitebouwer-cms';
import { berekenSeoGereedheidScore } from '../../shared/sitebouwer-fotostudio-en-geo';
import type { ElementCatalogusItem } from '../../shared/sitebouwer-maskers-en-catalogus';
import { genereerSeoOptimalisatieVoorstellen, type RedirectRegel } from '../../shared/sitebouwer-seo';
import { berekenAutoStapelVoorApparaat } from '../../shared/sitebouwer-rooster';
import {
  TransactieGeschiedenis,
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
import {
  dupliceerElement,
  dupliceerSectie,
  maakId,
  verplaatsSectie,
  verwijderElement,
  voegElementToeAanSectie,
  wijzigElement,
  zoekElement,
  type BouwerApparaat,
  type BouwerTaal,
  type ElementStijl,
  type SiteDocument,
  type SiteElement,
  type SiteElementSoort,
  type SitePagina,
  type SiteRevisieInfo,
  type SiteThemaTokens,
} from '../../shared/sitebouwer-model';
import {
  BRAND_KITS,
  maakNieuwElement,
  maakSectieVanSjabloon,
} from '../../shared/sitebouwer-sjablonen';

export interface BouwerStudioProps {
  taal: BouwerTaal;
  tabContext: string;
  startDoc: SiteDocument;
  startRevisies: SiteRevisieInfo[];
  onTerug: () => void;
}

const MAX_GESCHIEDENIS = 50;

function uint8NaarBase64(bytes: Uint8Array): string {
  let bin = '';
  const stap = 0x8000;
  for (let i = 0; i < bytes.length; i += stap) {
    bin += String.fromCharCode(...bytes.subarray(i, i + stap));
  }
  return typeof btoa === 'function' ? btoa(bin) : '';
}

function dataUriNaarBase64(dataUri: string): string {
  const s = String(dataUri || '');
  const idx = s.indexOf(',');
  return s.startsWith('data:') && idx > 0 ? s.slice(idx + 1) : '';
}

export default function BouwerStudio({ taal, tabContext, startDoc, startRevisies, onTerug }: BouwerStudioProps) {
  const uk = taal === 'uk';
  const [doc, setDoc] = useState<SiteDocument>(startDoc);
  const [revisies, setRevisies] = useState<SiteRevisieInfo[]>(startRevisies);
  const [actiefPagId, setActiefPagId] = useState<string>(startDoc.paginas[0]?.id || '');
  const [apparaat, setApparaat] = useState<BouwerApparaat>('computer');
  const [zoomPct, setZoomPct] = useState<number>(100);
  const [toonLeidraden, setToonLeidraden] = useState(false);
  const [voorbeeldModus, setVoorbeeldModus] = useState(false);

  const [geselecteerdSectieId, setGeselecteerdSectieId] = useState<string | null>(startDoc.paginas[0]?.secties[0]?.id ?? null);
  const [geselecteerdElementId, setGeselecteerdElementId] = useState<string | null>(null);
  const [geselecteerdeElementIds, setGeselecteerdeElementIds] = useState<string[]>([]);
  const [inlineEditId, setInlineEditId] = useState<string | null>(null);
  const [inspecteurOpen, setInspecteurOpen] = useState(false);
  const [stijlKopie, setStijlKopie] = useState<ElementStijlSnapshot | null>(null);
  const [rasterWeergave, setRasterWeergave] = useState<OverlegRasterSoort>('geen');
  const [rasterTonenWanneer, setRasterTonenWanneer] = useState<OverlegRasterMoment>('altijd');
  const [toonLinialen, setToonLinialen] = useState(false);
  const [vensterBreedte, setVensterBreedte] = useState<number>(() => (typeof window !== 'undefined' ? window.innerWidth : 1280));
  const [smalSchermLade, setSmalSchermLade] = useState<'geen' | 'lagen' | 'inspecteur' | 'toevoegen'>('geen');

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const onResize = () => setVensterBreedte(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  const smalScherm = vensterBreedte < 820;

  // Плаваючі панелі (Wix Harmony)
  const [merkMenuOpen, setMerkMenuOpen] = useState(false);
  const [toevoegenTab, setToevoegenTab] = useState<'elementen' | 'secties' | 'paginas' | null>(null);
  const [invoegIndex, setInvoegIndex] = useState<number | null>(null);
  const [onderPaneel, setOnderPaneel] = useState<'lagen' | 'audit' | 'revisies' | null>(null);
  const [studioPaneel, setStudioPaneel] = useState<'cms' | 'formulieren' | 'aanbod' | 'media' | 'seo' | 'talen' | 'animatie' | 'hulp' | 'merk' | 'automatisering' | null>(null);
  const aanbodAan = useVlag(SITEBOUWER_AANBOD_VLAG, false);
  const [werkbladModalOpen, setWerkbladModalOpen] = useState(false);

  // Дані CMS, форм, вітрини пропозицій та медіатеки сайту для прев’ю, інспектора й ZIP-компіляції
  const [cmsCollecties, setCmsCollecties] = useState<CmsCollectie[]>([]);
  const [cmsItems, setCmsItems] = useState<CmsItem[]>([]);
  const [blogBerichten, setBlogBerichten] = useState<BlogBericht[]>([]);
  const [formulieren, setFormulieren] = useState<SiteFormulierSchema[]>([]);
  const [automatiseringen, setAutomatiseringen] = useState<SiteAutomatisering[]>([]);
  const [vitrineRedirects, setVitrineRedirects] = useState<RedirectRegel[]>([]);
  const [vitrineInstellingen, setVitrineInstellingen] = useState<{
    aangepasteCode: { head?: string; bodyStart?: string; bodyEnd?: string };
    robotsTxt: string;
    privacyInstellingen: { analyticsAan: boolean; dntRespecteren: boolean };
  } | undefined>(undefined);
  const [aanbodItems, setAanbodItems] = useState<AanbodKaartItem[]>([]);
  const [mediaItems, setMediaItems] = useState<MediaCatalogusItem[]>([]);
  const [mediaTotaalBytes, setMediaTotaalBytes] = useState<number>(0);
  const [mediaBezig, setMediaBezig] = useState(false);

  // ШІ-помічник на льоту з прев’ю
  const [aiOpen, setAiOpen] = useState(false);
  const [aiModus, setAiModus] = useState<'blokken' | 'zandbak'>('blokken');
  const [aiMotor, setAiMotor] = useState<'auto' | 'byok' | 'ollama' | 'offline'>('auto');
  const [aiOpdracht, setAiOpdracht] = useState('');
  const [aiBezig, setAiBezig] = useState(false);
  const [aiPreview, setAiPreview] = useState<{
    samenvatting: string;
    bron: string;
    origineelPagina: SitePagina;
    origineelThema: SiteThemaTokens;
    kandidaatPagina: SitePagina;
    kandidaatThema: SiteThemaTokens;
  } | null>(null);

  // Історія Undo / Redo (Command + RFC 6902 JSON Patch із коалесценцією 300 мс) і збереження
  const txGeschiedenisRef = useRef<TransactieGeschiedenis<SiteDocument>>(
    new TransactieGeschiedenis<SiteDocument>(startDoc, { maxDiepte: MAX_GESCHIEDENIS, coalesceVensterMs: 300 }),
  );
  const [txStand, setTxStand] = useState({ undoAantal: 0, redoAantal: 0 });
  const [bewaarStatus, setBewaarStatus] = useState<'opgeslagen' | 'bezig' | 'fout' | 'concept'>('opgeslagen');
  const [statusMelding, setStatusMelding] = useState<string | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const docRef = useRef<SiteDocument>(doc);
  const actiefPagIdRef = useRef<string>(actiefPagId);
  const editSeqRef = useRef(0);
  docRef.current = doc;
  actiefPagIdRef.current = actiefPagId;

  const clearSaveTimer = useCallback(() => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
  }, []);

  useEffect(() => () => clearSaveTimer(), [clearSaveTimer]);

  const actiefPagina = useMemo(
    () => doc.paginas.find((p) => p.id === actiefPagId) ?? doc.paginas[0],
    [doc.paginas, actiefPagId],
  );

  const geselecteerdSectie = useMemo(
    () => actiefPagina?.secties.find((s) => s.id === geselecteerdSectieId) ?? null,
    [actiefPagina, geselecteerdSectieId],
  );

  const geselecteerdElement = useMemo(() => {
    if (!actiefPagina || !geselecteerdElementId) return null;
    return zoekElement(actiefPagina.secties, geselecteerdElementId)?.element ?? null;
  }, [actiefPagina, geselecteerdElementId]);

  const kwaliteit = useMemo(
    () => (actiefPagina ? controleerPaginaKwaliteit(actiefPagina, doc.site.thema, taal) : null),
    [actiefPagina, doc.site.thema, taal],
  );

  const seoVoorstellen = useMemo(
    () => (actiefPagina ? genereerSeoOptimalisatieVoorstellen(doc, actiefPagina, taal) : []),
    [doc, actiefPagina, taal],
  );
  const seoScorePct = useMemo(
    () => (actiefPagina ? berekenSeoGereedheidScore(doc, actiefPagina).scorePct : Math.max(25, 100 - seoVoorstellen.length * 14)),
    [doc, actiefPagina, seoVoorstellen.length],
  );

  const herlaadStudioGegevens = useCallback(async () => {
    try {
      const [cmsRes, formRes, mediaRes, aanbodRes, blogRes, autRes, vitrineRes] = await Promise.all([
        siteBouwerKlant.cmsCollectiesOverzicht(tabContext, doc.site.id).catch(() => ({ ok: false, collecties: [] as CmsCollectie[] })),
        siteBouwerKlant.formulierenOverzicht(tabContext, doc.site.id).catch(() => ({ ok: false, formulieren: [] as SiteFormulierSchema[] })),
        siteBouwerKlant.mediaLijst(tabContext, doc.site.id).catch(() => ({ ok: false, items: [] as MediaCatalogusItem[], totaalBytes: 0 })),
        aanbodAan
          ? siteBouwerKlant.aanbodLijst(tabContext, doc.site.id).catch(() => ({ ok: false, items: [] as AanbodKaartItem[] }))
          : Promise.resolve({ ok: false, items: [] as AanbodKaartItem[] }),
        siteBouwerKlant.blogOverzicht(tabContext, doc.site.id).catch(() => ({ ok: false, berichten: [] as BlogBericht[] })),
        siteBouwerKlant.automatiseringenOverzicht(tabContext, doc.site.id).catch(() => ({ ok: false, automatiseringen: [] as SiteAutomatisering[] })),
        siteBouwerKlant.vitrineOverzicht(tabContext, doc.site.id).catch(() => ({ ok: false, redirects: [] as RedirectRegel[], domeinen: [], instellingen: undefined })),
      ]);
      if (cmsRes.ok) {
        setCmsCollecties(cmsRes.collecties);
        const itemBatches = await Promise.all(
          cmsRes.collecties.slice(0, 12).map((col) =>
            siteBouwerKlant.cmsItemsOverzicht(tabContext, doc.site.id, col.id).catch(() => ({ ok: false, items: [] as CmsItem[] })),
          ),
        );
        setCmsItems(itemBatches.flatMap((b) => (b.ok ? b.items : [])));
      }
      if (formRes.ok) setFormulieren(formRes.formulieren);
      if (mediaRes.ok) {
        setMediaItems(mediaRes.items);
        setMediaTotaalBytes(mediaRes.totaalBytes);
      }
      if (aanbodRes.ok) setAanbodItems(aanbodRes.items);
      if (blogRes.ok) setBlogBerichten(blogRes.berichten);
      if (autRes.ok) setAutomatiseringen(autRes.automatiseringen);
      if (vitrineRes.ok) {
        setVitrineRedirects(vitrineRes.redirects || []);
        if (vitrineRes.instellingen) setVitrineInstellingen(vitrineRes.instellingen);
      }
    } catch {
      // Фонове оновлення не блокує редагування
    }
  }, [tabContext, doc.site.id, aanbodAan]);

  useEffect(() => {
    void herlaadStudioGegevens();
  }, [herlaadStudioGegevens]);

  const bewaarNu = useCallback(async (huidigDoc: SiteDocument, alleen: 'pagina' | 'site' | 'alles' = 'pagina'): Promise<SiteDocument | null> => {
    clearSaveTimer();
    const seqAtSend = editSeqRef.current;
    setBewaarStatus('bezig');
    try {
      let nextDoc = huidigDoc;
      if (alleen === 'site' || alleen === 'alles') {
        const ms = await siteBouwerKlant.bewaarSiteMeta(tabContext, {
          siteId: huidigDoc.site.id,
          verwachteVersie: huidigDoc.site.versie,
          titel: huidigDoc.site.titel,
          beschrijving: huidigDoc.site.beschrijving,
          thema: huidigDoc.site.thema,
          merkSysteem: huidigDoc.site.merkSysteem,
          talen: huidigDoc.talen,
        });
        nextDoc = { ...nextDoc, site: ms.site };
      }
      if (alleen === 'pagina' || alleen === 'alles') {
        const pagIdNu = actiefPagIdRef.current;
        const pag = nextDoc.paginas.find((p) => p.id === pagIdNu) ?? nextDoc.paginas[0];
        if (pag) {
          const mp = await siteBouwerKlant.bewaarPagina(tabContext, {
            siteId: nextDoc.site.id,
            paginaId: pag.id,
            verwachteVersie: pag.versie,
            titel: pag.titel,
            seo: pag.seo,
            seoUitgebreid: pag.seoUitgebreid,
            lightboxen: pag.lightboxen,
            toegang: pag.toegang,
            secties: pag.secties,
          });
          nextDoc = { ...nextDoc, paginas: nextDoc.paginas.map((p) => (p.id === mp.pagina.id ? mp.pagina : p)) };
          if (mp.revisie) setRevisies((r) => [mp.revisie!, ...r]);
        }
      }
      if (editSeqRef.current === seqAtSend) {
        docRef.current = nextDoc;
        setDoc(nextDoc);
        setBewaarStatus('opgeslagen');
      } else {
        const livePagVersies = new Map(nextDoc.paginas.map((p) => [p.id, p.versie]));
        const merged: SiteDocument = {
          ...docRef.current,
          site: { ...docRef.current.site, versie: nextDoc.site.versie },
          paginas: docRef.current.paginas.map((p) => ({
            ...p,
            versie: livePagVersies.get(p.id) ?? p.versie,
          })),
        };
        docRef.current = merged;
        setDoc(merged);
        setBewaarStatus('concept');
        saveTimerRef.current = window.setTimeout(() => {
          void bewaarNu(docRef.current, 'alles');
        }, 450);
      }
      return nextDoc;
    } catch (err) {
      setBewaarStatus('fout');
      const msg = err instanceof Error ? err.message : String(err);
      setStatusMelding(msg.includes('409') || msg.includes('VEROUDERD')
        ? (uk ? 'Сторінку змінено в іншому сеансі — оновіть студію перед повторним збереженням.' : 'Pagina elders gewijzigd — herlaad de studio.')
        : msg);
      return null;
    }
  }, [clearSaveTimer, tabContext, uk]);

  const syncTxStand = useCallback(() => {
    setTxStand({
      undoAantal: txGeschiedenisRef.current.aantalUndo(),
      redoAantal: txGeschiedenisRef.current.aantalRedo(),
    });
  }, []);

  const commitDoc = useCallback((
    updater: (prev: SiteDocument) => SiteDocument,
    meta: 'pagina' | 'site' | 'alles' = 'pagina',
    coalesceSleutel?: string,
  ) => {
    const res = txGeschiedenisRef.current.uitvoeren({
      label: meta,
      coalesceSleutel,
      pasToe: updater,
    });
    editSeqRef.current += 1;
    docRef.current = res.staat;
    setDoc(res.staat);
    syncTxStand();
    setBewaarStatus('concept');
    clearSaveTimer();
    saveTimerRef.current = window.setTimeout(() => {
      void bewaarNu(docRef.current, meta);
    }, 650);
  }, [bewaarNu, clearSaveTimer, syncTxStand]);

  const behoudLiveVersies = (doelDoc: SiteDocument, huidigDoc: SiteDocument): SiteDocument => {
    const livePagVersies = new Map(huidigDoc.paginas.map((p) => [p.id, p.versie]));
    return {
      ...doelDoc,
      site: { ...doelDoc.site, versie: huidigDoc.site.versie },
      paginas: doelDoc.paginas.map((p) => ({
        ...p,
        versie: livePagVersies.get(p.id) ?? p.versie,
      })),
    };
  };

  const undo = useCallback(() => {
    const res = txGeschiedenisRef.current.ongedaanMaken();
    if (!res.ok) return;
    const vorig = behoudLiveVersies(res.staat, docRef.current);
    editSeqRef.current += 1;
    docRef.current = vorig;
    setDoc(vorig);
    syncTxStand();
    setBewaarStatus('concept');
    clearSaveTimer();
    saveTimerRef.current = window.setTimeout(() => { void bewaarNu(docRef.current, 'alles'); }, 650);
  }, [bewaarNu, clearSaveTimer, syncTxStand]);

  const redo = useCallback(() => {
    const res = txGeschiedenisRef.current.opnieuwUitvoeren();
    if (!res.ok) return;
    const volgend = behoudLiveVersies(res.staat, docRef.current);
    editSeqRef.current += 1;
    docRef.current = volgend;
    setDoc(volgend);
    syncTxStand();
    setBewaarStatus('concept');
    clearSaveTimer();
    saveTimerRef.current = window.setTimeout(() => { void bewaarNu(docRef.current, 'alles'); }, 650);
  }, [bewaarNu, clearSaveTimer, syncTxStand]);

  // Гарячі клавіші (Ctrl+Z, Ctrl+Shift+Z / Ctrl+Y, Ctrl+S, Delete, Escape)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT');
      if (inInput) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo(); else undo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void bewaarNu(doc, 'alles');
      } else if (e.key === 'Escape') {
        setGeselecteerdElementId(null);
        setToevoegenTab(null);
        setMerkMenuOpen(false);
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && geselecteerdElementId && !voorbeeldModus) {
        e.preventDefault();
        commitDoc((prev) => ({
          ...prev,
          paginas: prev.paginas.map((p) => (p.id === actiefPagina.id ? { ...p, secties: verwijderElement(p.secties, geselecteerdElementId) } : p)),
        }));
        setGeselecteerdElementId(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo, redo, doc, geselecteerdElementId, actiefPagina, voorbeeldModus, commitDoc]); // eslint-disable-line react-hooks/exhaustive-deps

  const updateSectie = (sectieId: string, patch: Partial<SiteDocument['paginas'][0]['secties'][0]>) => {
    commitDoc((prev) => ({
      ...prev,
      paginas: prev.paginas.map((p) =>
        p.id === actiefPagina.id
          ? { ...p, secties: p.secties.map((s) => (s.id === sectieId ? { ...s, ...patch } : s)) }
          : p),
    }));
  };

  const updateElement = (elId: string, patch: Partial<SiteElement> & { stijlPatch?: Partial<ElementStijl> }) => {
    commitDoc((prev) => ({
      ...prev,
      paginas: prev.paginas.map((p) =>
        p.id === actiefPagina.id
          ? {
            ...p,
            secties: wijzigElement(p.secties, elId, (el) => ({
              ...el,
              ...patch,
              stijl: patch.stijlPatch ? { ...el.stijl, ...patch.stijlPatch } : el.stijl,
            })),
          }
          : p),
    }));
  };

  const voegSectieToe = (sjabloonId: string) => {
    const nieuw = maakSectieVanSjabloon(sjabloonId, taal, doc.site.thema);
    commitDoc((prev) => ({
      ...prev,
      paginas: prev.paginas.map((p) => {
        if (p.id !== actiefPagina.id) return p;
        const next = [...p.secties];
        const idx = invoegIndex !== null && invoegIndex >= 0 && invoegIndex <= next.length
          ? invoegIndex
          : Math.max(0, next.length - (next[next.length - 1]?.semantiek === 'footer' ? 1 : 0));
        next.splice(idx, 0, nieuw);
        return { ...p, secties: next };
      }),
    }));
    setGeselecteerdSectieId(nieuw.id);
    setGeselecteerdElementId(null);
    setToevoegenTab(null);
    setInvoegIndex(null);
  };

  const voegElementToe = (soort: SiteElementSoort, preset?: ElementCatalogusItem) => {
    const nieuw = preset
      ? maakElementUitCatalogus(preset, taal, doc.site.thema)
      : maakNieuwElement(soort, taal, doc.site.thema);
    let doelSectieId = geselecteerdSectieId || actiefPagina.secties[0]?.id;
    if (!doelSectieId) {
      const s = maakSectieVanSjabloon('over-ons', taal, doc.site.thema);
      doelSectieId = s.id;
      commitDoc((prev) => ({
        ...prev,
        paginas: prev.paginas.map((p) => (p.id === actiefPagina.id ? { ...p, secties: [{ ...s, kinderen: [nieuw] }] } : p)),
      }));
    } else {
      commitDoc((prev) => ({
        ...prev,
        paginas: prev.paginas.map((p) => (p.id === actiefPagina.id ? { ...p, secties: voegElementToeAanSectie(p.secties, doelSectieId!, nieuw) } : p)),
      }));
    }
    setGeselecteerdSectieId(doelSectieId);
    setGeselecteerdElementId(nieuw.id);
    setGeselecteerdeElementIds([nieuw.id]);
    setToevoegenTab(null);
  };

  const geselecteerdeElementenLijst = useMemo(() => {
    if (!actiefPagina || !geselecteerdSectie) return [] as SiteElement[];
    const ids = geselecteerdeElementIds.length
      ? geselecteerdeElementIds
      : geselecteerdElementId
        ? [geselecteerdElementId]
        : [];
    return geselecteerdSectie.kinderen.filter((k) => ids.includes(k.id));
  }, [actiefPagina, geselecteerdSectie, geselecteerdeElementIds, geselecteerdElementId]);

  const verzamelRechthoeken = (sectie: SiteDocument['paginas'][0]['secties'][0], ids: readonly string[]): ElementRechthoek[] =>
    sectie.kinderen
      .filter((k) => ids.includes(k.id))
      .map((k, idx) => ({
        id: k.id,
        x: k.stijl.x ?? 24 + (idx % 3) * 220,
        y: k.stijl.y ?? 24 + Math.floor(idx / 3) * 84,
        w: k.stijl.w ?? 200,
        h: k.stijl.minHoogte ?? 60,
        vergrendeld: k.vergrendeld,
      }));

  const handleVerwijderSectieVeilig = (sectieId: string) => {
    if (!actiefPagina) return;
    const uit = verwijderSectieMetBescherming(actiefPagina.secties, sectieId);
    if (!uit.ok) {
      setStatusMelding(uit.melding[taal]);
      return;
    }
    commitDoc((p) => ({
      ...p,
      paginas: p.paginas.map((pg) => (pg.id === actiefPagina.id ? { ...pg, secties: uit.secties } : pg)),
    }));
    if (geselecteerdSectieId === sectieId) {
      setGeselecteerdSectieId(uit.secties[0]?.id ?? null);
      setGeselecteerdElementId(null);
      setGeselecteerdeElementIds([]);
    }
  };

  const handleAutoStapelStudio = (doelApp: 'tablet' | 'telefoon') => {
    if (!actiefPagina || !geselecteerdSectie) return;
    const bijgewerkt = berekenAutoStapelVoorApparaat(geselecteerdSectie, doelApp);
    updateSectie(geselecteerdSectie.id, bijgewerkt);
    setStatusMelding(uk
      ? `Авто-стек застосовано для «${geselecteerdSectie.naam}».`
      : `Auto-stapel toegepast voor «${geselecteerdSectie.naam}».`);
  };

  const handleGroepeerStudio = () => {
    if (!actiefPagina || !geselecteerdSectie || geselecteerdeElementIds.length < 2) return;
    const uit = groepeerElementen(actiefPagina.secties, geselecteerdeElementIds, uk ? 'Група' : 'Groep');
    if (!uit.ok) return;
    commitDoc((p) => ({
      ...p,
      paginas: p.paginas.map((pg) => (pg.id === actiefPagina.id ? { ...pg, secties: uit.secties } : pg)),
    }));
    if (uit.groepId) {
      setGeselecteerdElementId(uit.groepId);
      setGeselecteerdeElementIds([uit.groepId]);
    }
  };

  const handleOntgroepeerStudio = () => {
    if (!actiefPagina || !geselecteerdSectie || !geselecteerdElementId) return;
    const uit = ontgroepeerElement(actiefPagina.secties, geselecteerdElementId);
    if (!uit.ok) return;
    commitDoc((p) => ({
      ...p,
      paginas: p.paginas.map((pg) => (pg.id === actiefPagina.id ? { ...pg, secties: uit.secties } : pg)),
    }));
    setGeselecteerdeElementIds(uit.vrijgegevenIds);
    setGeselecteerdElementId(uit.vrijgegevenIds[0] ?? null);
  };

  const handleUitlijnStudio = (as: UitlijnAs) => {
    if (!actiefPagina || !geselecteerdSectie || !geselecteerdeElementIds.length) return;
    const rects = verzamelRechthoeken(geselecteerdSectie, geselecteerdeElementIds);
    const nieuwPos = lijnElementenUit(rects, as);
    const posKaart = new Map(nieuwPos.map((r) => [r.id, r]));
    updateSectie(geselecteerdSectie.id, {
      kinderen: geselecteerdSectie.kinderen.map((k) => {
        const p = posKaart.get(k.id);
        return p ? { ...k, stijl: { ...k.stijl, x: p.x, y: p.y } } : k;
      }),
    });
  };

  const handleVerdeelStudio = (richting: VerdeelRichting) => {
    if (!actiefPagina || !geselecteerdSectie || geselecteerdeElementIds.length < 3) return;
    const rects = verzamelRechthoeken(geselecteerdSectie, geselecteerdeElementIds);
    const nieuwPos = verdeelElementen(rects, richting);
    const posKaart = new Map(nieuwPos.map((r) => [r.id, r]));
    updateSectie(geselecteerdSectie.id, {
      kinderen: geselecteerdSectie.kinderen.map((k) => {
        const p = posKaart.get(k.id);
        return p ? { ...k, stijl: { ...k.stijl, x: p.x, y: p.y } } : k;
      }),
    });
  };

  const bevestigAriaResultaat = (uitkomst: AriaAiVoorstelResultaat) => {
    clearSaveTimer();
    commitDoc((prev) => ({
      ...prev,
      site: { ...prev.site, thema: uitkomst.voorbeeldThema },
      paginas: prev.paginas.map((p) => (p.id === uitkomst.voorbeeldPagina.id ? uitkomst.voorbeeldPagina : p)),
    }), 'alles');
    setAiPreview(null);
    setStatusMelding(uk ? `ШІ Aria застосовано (${uitkomst.bron}).` : `AI Aria toegepast (${uitkomst.bron}).`);
  };

  const vraagAiVoorstel = async (aangepasteVraag?: string) => {
    const prompt = (aangepasteVraag ?? aiOpdracht).trim();
    if (!prompt || !actiefPagina) return;
    setAiBezig(true);
    try {
      const basisPag = aiPreview ? aiPreview.origineelPagina : actiefPagina;
      const basisThema = aiPreview ? aiPreview.origineelThema : doc.site.thema;
      const ant = await siteBouwerKlant.aiVoorstel(tabContext, {
        opdracht: prompt,
        pagina: basisPag,
        thema: basisThema,
        geselecteerdSectieId,
        geselecteerdElementId,
        modus: aiModus,
        motorVoorkeur: aiMotor,
        taal,
      });
      setAiPreview({
        samenvatting: ant.voorstel.samenvatting,
        bron: ant.bron,
        origineelPagina: basisPag,
        origineelThema: basisThema,
        kandidaatPagina: ant.voorbeeldPagina,
        kandidaatThema: ant.voorbeeldThema,
      });
      setDoc((prev) => ({
        ...prev,
        site: { ...prev.site, thema: ant.voorbeeldThema },
        paginas: prev.paginas.map((p) => (p.id === basisPag.id ? ant.voorbeeldPagina : p)),
      }));
    } catch (err) {
      setStatusMelding(err instanceof Error ? err.message : String(err));
    } finally {
      setAiBezig(false);
    }
  };

  const bevestigAiPreview = () => {
    if (!aiPreview) return;
    clearSaveTimer();
    const { kandidaatPagina, kandidaatThema } = aiPreview;
    setAiPreview(null);
    setAiOpdracht('');
    commitDoc((huidig) => ({
      ...huidig,
      site: { ...huidig.site, thema: kandidaatThema },
      paginas: huidig.paginas.map((p) => (p.id === kandidaatPagina.id ? { ...kandidaatPagina, versie: p.versie } : p)),
    }), 'alles');
  };

  const annuleerAiPreview = () => {
    if (!aiPreview) return;
    const { origineelPagina, origineelThema } = aiPreview;
    setDoc((prev) => ({
      ...prev,
      site: { ...prev.site, thema: origineelThema },
      paginas: prev.paginas.map((p) => (p.id === origineelPagina.id ? origineelPagina : p)),
    }));
    setAiPreview(null);
  };

  const updatePagina = (patch: Partial<SitePagina>) => {
    if (!actiefPagina) return;
    commitDoc((prev) => ({
      ...prev,
      paginas: prev.paginas.map((p) => (p.id === actiefPagina.id ? { ...p, ...patch } : p)),
    }));
  };

  const plaatsRepeaterOpCanvas = (binding: CmsRepeaterBinding) => {
    const nieuw: SiteElement = {
      ...maakNieuwElement('repeater', taal, doc.site.thema),
      naam: binding.titel || binding.collectieSleutel,
      cmsBinding: binding,
    };
    const doelId = geselecteerdSectieId || actiefPagina?.secties[0]?.id;
    if (doelId) {
      commitDoc((prev) => ({
        ...prev,
        paginas: prev.paginas.map((p) => (p.id === actiefPagina.id ? { ...p, secties: voegElementToeAanSectie(p.secties, doelId, nieuw) } : p)),
      }));
      setGeselecteerdSectieId(doelId);
      setGeselecteerdElementId(nieuw.id);
    }
    setStudioPaneel(null);
    void herlaadStudioGegevens();
    setStatusMelding(uk ? `CMS-репітер «${binding.collectieSleutel}» додано на полотно.` : `CMS-repeater «${binding.collectieSleutel}» geplaatst.`);
  };

  const plaatsFormulierOpCanvas = (formulier: SiteFormulierSchema) => {
    const nieuw: SiteElement = {
      ...maakNieuwElement('formulier', taal, doc.site.thema),
      naam: formulier.titel,
      tekst: formulier.titel,
      formulierId: formulier.id,
    };
    const doelId = geselecteerdSectieId || actiefPagina?.secties[0]?.id;
    if (doelId) {
      commitDoc((prev) => ({
        ...prev,
        paginas: prev.paginas.map((p) => (p.id === actiefPagina.id ? { ...p, secties: voegElementToeAanSectie(p.secties, doelId, nieuw) } : p)),
      }));
      setGeselecteerdSectieId(doelId);
      setGeselecteerdElementId(nieuw.id);
    }
    setStudioPaneel(null);
    void herlaadStudioGegevens();
    setStatusMelding(uk ? `Форму «${formulier.titel}» вставлено на сторінку.` : `Formulier «${formulier.titel}» ingevoegd.`);
  };

  const plaatsAanbodOpCanvas = (item: AanbodKaartItem) => {
    const nieuw: SiteElement = {
      ...maakNieuwElement('kaart', taal, doc.site.thema),
      naam: item.titel,
      tekst: item.titel,
      subtekst: `${formatteerAanbodPrijs(item.prijsCent, item.valuta, taal)}${item.samenvatting ? ` · ${item.samenvatting}` : ''}`,
      aanbodSlug: item.slug,
    };
    const doelId = geselecteerdSectieId || actiefPagina?.secties[0]?.id;
    if (doelId) {
      commitDoc((prev) => ({
        ...prev,
        paginas: prev.paginas.map((p) => (p.id === actiefPagina.id ? { ...p, secties: voegElementToeAanSectie(p.secties, doelId, nieuw) } : p)),
      }));
      setGeselecteerdSectieId(doelId);
      setGeselecteerdElementId(nieuw.id);
    }
    setStudioPaneel(null);
    setStatusMelding(uk ? `Картку вітрини «${item.titel}» додано на сторінку.` : `Aanbodkaart «${item.titel}» op pagina geplaatst.`);
  };

  const exporteerZip = () => {
    const bytes = maakSiteZip(doc, {
      cmsCollecties,
      cmsItems,
      formulieren,
      aanbodItems,
    });
    const blob = new Blob([bytes as unknown as BlobPart], { type: 'application/zip' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${doc.site.slug}-sitebouwer.zip`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    setStatusMelding(uk ? 'Автономний ZIP-пакет завантажено.' : 'Zelfstandig ZIP-pakket gedownload.');
  };

  const publiceerNu = async () => {
    clearSaveTimer();
    setBewaarStatus('bezig');
    try {
      const bewaard = await bewaarNu(docRef.current, 'alles');
      if (!bewaard) return;
      const res = await siteBouwerKlant.publiceerSite(tabContext, bewaard.site.id);
      const gePubDoc = { ...docRef.current, site: res.site };
      docRef.current = gePubDoc;
      setDoc(gePubDoc);
      setRevisies((r) => [res.revisie, ...r]);
      setBewaarStatus('opgeslagen');
      setStatusMelding(uk ? `Опубліковано на ${res.publiekeUrl}` : `Gepubliceerd op ${res.publiekeUrl}`);
    } catch (err) {
      setBewaarStatus('fout');
      setStatusMelding(err instanceof Error ? err.message : String(err));
    }
  };

  const voegPagina = async () => {
    const titel = uk ? `Сторінка ${doc.paginas.length + 1}` : `Pagina ${doc.paginas.length + 1}`;
    const pad = `/${maakId('p')}`;
    try {
      const ant = await siteBouwerKlant.voegPaginaToe(tabContext, { siteId: doc.site.id, titel, pad });
      const nieuwe = ant.pagina;
      setDoc((prev) => ({ ...prev, paginas: [...prev.paginas, nieuwe] }));
      setActiefPagId(nieuwe.id);
      setGeselecteerdSectieId(null);
      setGeselecteerdElementId(null);
    } catch (err) {
      setStatusMelding(err instanceof Error ? err.message : String(err));
    }
  };

  const autoHerstelKwaliteit = () => {
    if (!actiefPagina) return;
    const { pagina: hersteld, hersteldAantal } = herstelPaginaAutomatisch(actiefPagina, doc.site.thema, taal);
    commitDoc((prev) => ({
      ...prev,
      paginas: prev.paginas.map((p) => (p.id === actiefPagina.id ? hersteld : p)),
    }));
    setStatusMelding(uk ? `Виправлено ${hersteldAantal} зауважень доступності.` : `${hersteldAantal} toegankelijkheidspunten hersteld.`);
  };

  return (
    <div className='sb-studio'>
      {/* 1. Головна верхня панель Wix Harmony */}
      <header className='sb-bovenbalk'>
        <div className='sb-boven-links'>
          <button type='button' className='sb-btn-ghost' onClick={onTerug}>
            <ArrowLeft size={15} /> {uk ? 'Усі сайти' : 'Alle sites'}
          </button>
          <input
            className='sb-titel-invoer'
            aria-label={uk ? 'Назва сайту' : 'Sitenaam'}
            value={doc.site.titel}
            onChange={(e) => commitDoc((prev) => ({ ...prev, site: { ...prev.site, titel: e.target.value } }), 'site')}
          />

          <div className='sb-dropdown-ank'>
            <button type='button' className='sb-btn-ghost' onClick={() => setMerkMenuOpen((v) => !v)}>
              <Palette size={15} /> {uk ? 'Бренд сайту' : 'Site-merk'}
            </button>
            {merkMenuOpen && (
              <div className='sb-popover-merk'>
                <strong>{uk ? 'Палітри та шрифти' : 'Merksets'}</strong>
                {BRAND_KITS.map((kit) => (
                  <button
                    key={kit.merkId}
                    type='button'
                    className={`sb-merk-rij ${doc.site.thema.merkId === kit.merkId ? 'is-actief' : ''}`}
                    onClick={() => {
                      commitDoc((prev) => ({ ...prev, site: { ...prev.site, thema: kit } }), 'site');
                      setMerkMenuOpen(false);
                    }}
                  >
                    <span className='sb-merk-swatches'>
                      <i style={{ background: kit.achtergrond }} />
                      <i style={{ background: kit.primair }} />
                      <i style={{ background: kit.tekst }} />
                    </span>
                    <span>{kit.naam}</span>
                  </button>
                ))}
                <button
                  type='button'
                  className='primary small'
                  onClick={() => {
                    setMerkMenuOpen(false);
                    setStudioPaneel('merk');
                  }}
                >
                  <Palette size={13} /> {uk ? 'Дизайн-система «Бренд» (WCAG · H1–P3)' : 'Merksysteem (WCAG · H1–P3)'}
                </button>
              </div>
            )}
          </div>
        </div>

        <div className='sb-boven-rechts'>
          <button
            type='button'
            className='sb-seo-a11y-badge'
            title={uk ? 'Показники SEO та доступності (WCAG)' : 'SEO- en toegankelijkheidsscore'}
            onClick={() => setStudioPaneel((p) => (p === 'seo' ? null : 'seo'))}
          >
            <Search size={13} />
            <span>SEO {seoScorePct}%</span>
            <em>A11y {kwaliteit?.score ?? 100}%</em>
          </button>

          <select
            className='sb-zoom-select'
            aria-label={uk ? 'Масштаб полотна' : 'Zoomniveau'}
            value={zoomPct}
            onChange={(e) => setZoomPct(Number(e.target.value))}
          >
            <option value={50}>50%</option>
            <option value={75}>75%</option>
            <option value={100}>100%</option>
          </select>

          <button type='button' className='sb-icon-btn' disabled={txStand.undoAantal === 0} title='Ctrl+Z' onClick={undo}><Undo2 size={15} /></button>
          <button type='button' className='sb-icon-btn' disabled={txStand.redoAantal === 0} title='Ctrl+Y' onClick={redo}><Redo2 size={15} /></button>

          <button type='button' className='sb-btn-ghost' onClick={() => void bewaarNu(doc, 'alles')} title='Ctrl+S'>
            <Cloud size={15} />
            <span>
              {bewaarStatus === 'bezig' ? (uk ? 'Зберігаю…' : 'Opslaan…')
                : bewaarStatus === 'fout' ? (uk ? 'Помилка' : 'Fout')
                  : bewaarStatus === 'concept' ? (uk ? 'Зберегти' : 'Bewaren')
                    : (uk ? 'Збережено' : 'Opgeslagen')}
            </span>
          </button>

          <button type='button' className='sb-icon-btn' title={uk ? 'Історія ревізій' : 'Revisiegeschiedenis'} onClick={() => setOnderPaneel(onderPaneel === 'revisies' ? null : 'revisies')}>
            <History size={15} />
          </button>

          <button
            type='button'
            className={`sb-btn-ghost ${voorbeeldModus ? 'is-actief' : ''}`}
            onClick={() => { setVoorbeeldModus((v) => !v); setInlineEditId(null); }}
          >
            <Eye size={15} /> {voorbeeldModus ? (uk ? 'До редактора' : 'Bewerken') : (uk ? 'Перегляд' : 'Voorbeeld')}
          </button>

          <button type='button' className='sb-btn-ghost' onClick={exporteerZip} title={uk ? 'Експортувати чистий статичний ZIP' : 'Exporteer statisch ZIP-pakket'}>
            <Download size={15} /> ZIP
          </button>

          <button type='button' className='sb-btn-pub' onClick={() => void publiceerNu()}>
            <Rocket size={15} /> {uk ? 'Опублікувати' : 'Publiceren'}
          </button>
        </div>
      </header>

      {/* 2. Контекстна підпанель (заміна важкої бічної шафи) */}
      {!voorbeeldModus && (
        <>
          <div className='sb-harmonie-tools' role='toolbar' aria-label={uk ? 'Інструменти SiteBouwer' : 'SiteBouwer-gereedschap'}>
            <button type='button' className={studioPaneel === 'merk' ? 'is-actief' : ''} onClick={() => setStudioPaneel((p) => (p === 'merk' ? null : 'merk'))}>
              <Palette size={14} /> {uk ? 'Бренд · WCAG' : 'Merk · WCAG'}
            </button>
            <button type='button' className={studioPaneel === 'cms' ? 'is-actief' : ''} onClick={() => setStudioPaneel((p) => (p === 'cms' ? null : 'cms'))}>
              <Database size={14} /> CMS {cmsCollecties.length > 0 ? `(${cmsCollecties.length})` : ''}
            </button>
            <button type='button' className={studioPaneel === 'formulieren' ? 'is-actief' : ''} onClick={() => setStudioPaneel((p) => (p === 'formulieren' ? null : 'formulieren'))}>
              <ClipboardList size={14} /> {uk ? 'Форми' : 'Formulieren'} {formulieren.length > 0 ? `(${formulieren.length})` : ''}
            </button>
            <button type='button' className={studioPaneel === 'automatisering' ? 'is-actief' : ''} onClick={() => setStudioPaneel((p) => (p === 'automatisering' ? null : 'automatisering'))}>
              <Workflow size={14} /> {uk ? 'Автоматизації · Aria' : 'Automatiseringen · Aria'}
            </button>
            {aanbodAan && (
              <button type='button' className={studioPaneel === 'aanbod' ? 'is-actief' : ''} onClick={() => setStudioPaneel((p) => (p === 'aanbod' ? null : 'aanbod'))}>
                <Tag size={14} /> {taal === 'uk' ? 'Вітрина' : 'Aanbod'} {aanbodItems.length > 0 ? `(${aanbodItems.length})` : ''}
              </button>
            )}
            <button type='button' className={studioPaneel === 'media' ? 'is-actief' : ''} onClick={() => setStudioPaneel((p) => (p === 'media' ? null : 'media'))}>
              <ImageIcon size={14} /> {uk ? 'Медіа' : 'Media'} {mediaItems.length > 0 ? `(${mediaItems.length})` : ''}
            </button>
            <button type='button' className={studioPaneel === 'seo' ? 'is-actief' : ''} onClick={() => setStudioPaneel((p) => (p === 'seo' ? null : 'seo'))}>
              <Globe size={14} /> SEO · {uk ? 'Домен · 301' : 'Domein · 301'}
            </button>
            <button type='button' className={studioPaneel === 'talen' ? 'is-actief' : ''} onClick={() => setStudioPaneel((p) => (p === 'talen' ? null : 'talen'))}>
              <Languages size={14} /> {uk ? 'Мови · Імпорт' : 'Talen · Import'}
            </button>
            <button type='button' className={studioPaneel === 'animatie' ? 'is-actief' : ''} onClick={() => setStudioPaneel((p) => (p === 'animatie' ? null : 'animatie'))}>
              <Sparkles size={14} /> Lightbox · SVG
            </button>
            <button type='button' className={studioPaneel === 'hulp' ? 'is-actief' : ''} onClick={() => setStudioPaneel((p) => (p === 'hulp' ? null : 'hulp'))}>
              <HelpCircle size={14} /> {taal === 'uk' ? 'Міні-довідка SiteBouwer' : 'SiteBouwer-minihulp'}
            </button>
            <button type='button' className={werkbladModalOpen ? 'is-actief' : ''} onClick={() => setWerkbladModalOpen(true)}>
              <Code2 size={14} /> Werkblad v3 · SKILL.md
            </button>
          </div>

          <BouwerActieBalk
            taal={taal}
            thema={doc.site.thema}
            sectie={geselecteerdSectie}
            element={geselecteerdElement}
            heeftStijlKopie={Boolean(stijlKopie)}
            onUpdateSectie={(patch) => geselecteerdSectie && updateSectie(geselecteerdSectie.id, patch)}
            onUpdateElement={(patch) => geselecteerdElement && updateElement(geselecteerdElement.id, patch)}
            onStartInlineEdit={() => geselecteerdElement && setInlineEditId(geselecteerdElement.id)}
            onOpenAiVoorSelectie={(tekst) => {
              if (tekst) {
                setAiOpen(true);
                setAiOpdracht(tekst);
                void vraagAiVoorstel(tekst);
              } else {
                setStudioPaneel('automatisering');
              }
            }}
            onKopieerStijl={() => geselecteerdElement && setStijlKopie(kopieerElementStijlSnapshot(geselecteerdElement))}
            onPlakStijl={() => geselecteerdElement && stijlKopie && updateElement(geselecteerdElement.id, { stijl: plakElementStijlSnapshot(geselecteerdElement, stijlKopie).stijl })}
            onOpenVolledigeInspecteur={() => setInspecteurOpen(true)}
            apparaat={apparaat}
            onChangeApparaat={setApparaat}
            geselecteerdeElementen={geselecteerdeElementenLijst}
            rasterWeergave={rasterWeergave}
            onChangeRasterWeergave={setRasterWeergave}
            rasterTonenWanneer={rasterTonenWanneer}
            onChangeRasterTonenWanneer={setRasterTonenWanneer}
            toonLinialen={toonLinialen}
            onToggleLinialen={() => setToonLinialen((v) => !v)}
            onAutoStapel={handleAutoStapelStudio}
            onGroepeer={handleGroepeerStudio}
            onOntgroepeer={handleOntgroepeerStudio}
            onUitlijn={handleUitlijnStudio}
            onVerdeel={handleVerdeelStudio}
            onVerwijderSectie={handleVerwijderSectieVeilig}
            aantalSectiesOpPagina={actiefPagina?.secties.length ?? 0}
            smalScherm={smalScherm}
            actieveSmalSchermLade={smalSchermLade}
            onToggleSmalSchermLade={(lade) => {
              setSmalSchermLade((cur) => (cur === lade ? 'geen' : lade));
              if (lade === 'inspecteur') setInspecteurOpen((v) => !v);
              if (lade === 'lagen') setOnderPaneel((v) => (v === 'lagen' ? null : 'lagen'));
              if (lade === 'toevoegen') setToevoegenTab((v) => (v ? null : 'elementen'));
            }}
          />
        </>
      )}

      {/* Живий банер ШІ-прев’ю */}
      {aiPreview && (
        <div className='sb-ai-preview-baner'>
          <Sparkles size={15} />
          <span>
            <strong>{uk ? 'Живе прев’ю ШІ' : 'Live AI-voorbeeld'}</strong> ({aiPreview.bron}): {aiPreview.samenvatting}
          </span>
          <div className='sb-ai-preview-knoppen'>
            <button type='button' className='sb-btn-pub' onClick={bevestigAiPreview}><Check size={14} /> {uk ? 'Застосувати' : 'Toepassen'}</button>
            <button type='button' className='sb-btn-ghost' onClick={annuleerAiPreview}><X size={14} /> {uk ? 'Відкотити' : 'Terugdraaien'}</button>
          </div>
        </div>
      )}

      {statusMelding && (
        <div className='sb-status-toast'>
          <span>{statusMelding}</span>
          <button type='button' className='sb-icon-btn' onClick={() => setStatusMelding(null)}><X size={13} /></button>
        </div>
      )}

      {/* 3. Основна робоча площина */}
      <div className='sb-werkzone'>
        {actiefPagina && (
          <BouwerCanvas
            taal={taal}
            slug={doc.site.slug}
            thema={doc.site.thema}
            paginas={doc.paginas}
            actiefPagina={actiefPagina}
            apparaat={apparaat}
            zoomPct={zoomPct}
            toonLeidraden={toonLeidraden}
            voorbeeldModus={voorbeeldModus}
            geselecteerdSectieId={geselecteerdSectieId}
            geselecteerdElementId={geselecteerdElementId}
            inlineEditId={inlineEditId}
            onSelectPagina={(id) => { setActiefPagId(id); setGeselecteerdElementId(null); }}
            onNieuwePagina={() => void voegPagina()}
            onChangeApparaat={setApparaat}
            onSelectSectie={(id) => { setGeselecteerdSectieId(id); setGeselecteerdElementId(null); setInlineEditId(null); }}
            onSelectElement={(sId, eId) => { setGeselecteerdSectieId(sId); setGeselecteerdElementId(eId); setGeselecteerdeElementIds([eId]); }}
            geselecteerdeElementIds={geselecteerdeElementIds}
            onSelectElementen={(sId, ids) => { setGeselecteerdSectieId(sId); setGeselecteerdeElementIds(ids); setGeselecteerdElementId(ids[0] ?? null); }}
            onUpdateElement={(eId, patch) => updateElement(eId, patch)}
            onUpdateSectie={(sId, patch) => updateSectie(sId, patch)}
            onReplaceSecties={(secties) => commitDoc((p) => ({
              ...p,
              paginas: p.paginas.map((pg) => (pg.id === actiefPagina.id ? { ...pg, secties } : pg)),
            }))}
            stijlKlembord={stijlKopie}
            onKopieerStijl={(el) => setStijlKopie(kopieerElementStijlSnapshot(el))}
            onPlakStijl={(eId) => {
              const doel = zoekElement(actiefPagina.secties, eId)?.element;
              if (doel && stijlKopie) updateElement(eId, { stijl: plakElementStijlSnapshot(doel, stijlKopie).stijl });
            }}
            merkSysteem={doc.site.merkSysteem}
            rasterWeergave={rasterWeergave}
            onChangeRasterWeergave={setRasterWeergave}
            rasterTonenWanneer={rasterTonenWanneer}
            onChangeRasterTonenWanneer={setRasterTonenWanneer}
            toonLinialen={toonLinialen}
            onToggleLinialen={() => setToonLinialen((v) => !v)}
            onOpenInspecteur={() => setInspecteurOpen(true)}
            onOpenLagen={() => setOnderPaneel('lagen')}
            cmsCollecties={cmsCollecties}
            cmsItems={cmsItems}
            aanbodItems={aanbodItems}
            onStartInlineEdit={(id) => setInlineEditId(id)}
            onCommitInlineEdit={(id, tekst) => {
              setInlineEditId(null);
              updateElement(id, { tekst });
            }}
            onUpdateElementStijl={(id, patch) => updateElement(id, { stijlPatch: patch })}
            onInsertSectieNa={(idx) => { setInvoegIndex(idx); setToevoegenTab('secties'); }}
            onVerplaatsSectie={(sId, dir) => commitDoc((p) => ({
              ...p,
              paginas: p.paginas.map((pg) => (pg.id === actiefPagina.id ? { ...pg, secties: verplaatsSectie(pg.secties, sId, dir) } : pg)),
            }))}
            onDupliceerSectie={(sId) => commitDoc((p) => ({
              ...p,
              paginas: p.paginas.map((pg) => (pg.id === actiefPagina.id ? { ...pg, secties: dupliceerSectie(pg.secties, sId).secties } : pg)),
            }))}
            onVerwijderSectie={handleVerwijderSectieVeilig}
            onDupliceerElement={(eId) => commitDoc((p) => ({
              ...p,
              paginas: p.paginas.map((pg) => (pg.id === actiefPagina.id ? { ...pg, secties: dupliceerElement(pg.secties, eId).secties } : pg)),
            }))}
            onVerplaatsElement={(sId, eId, doelElId) => commitDoc((p) => ({
              ...p,
              paginas: p.paginas.map((pg) => (pg.id === actiefPagina.id ? {
                ...pg,
                secties: pg.secties.map((sec) => {
                  if (sec.id !== sId) return sec;
                  const van = sec.kinderen.findIndex((k) => k.id === eId);
                  const naar = sec.kinderen.findIndex((k) => k.id === doelElId);
                  if (van < 0 || naar < 0 || van === naar) return sec;
                  const lijst = [...sec.kinderen];
                  const [verplaatst] = lijst.splice(van, 1);
                  lijst.splice(naar, 0, verplaatst);
                  return { ...sec, kinderen: lijst };
                }),
              } : pg)),
            }))}
            onVerwijderElement={(eId) => {
              commitDoc((p) => ({
                ...p,
                paginas: p.paginas.map((pg) => (pg.id === actiefPagina.id ? { ...pg, secties: verwijderElement(pg.secties, eId) } : pg)),
              }));
              setGeselecteerdElementId(null);
            }}
          />
        )}

        {inspecteurOpen && !voorbeeldModus && (
          <BouwerInspecteur
            taal={taal}
            thema={doc.site.thema}
            apparaat={apparaat}
            sectie={geselecteerdSectie}
            element={geselecteerdElement}
            actiefPagina={actiefPagina}
            cmsCollecties={cmsCollecties}
            formulieren={formulieren}
            onUpdateSectie={(patch) => geselecteerdSectie && updateSectie(geselecteerdSectie.id, patch)}
            onUpdateElement={(patch) => geselecteerdElement && updateElement(geselecteerdElement.id, patch)}
            onUpdatePagina={updatePagina}
            onSluiten={() => setInspecteurOpen(false)}
          />
        )}

        {studioPaneel && !voorbeeldModus && actiefPagina && (
          <aside className='sb-studio-paneel-lade' aria-label={uk ? 'Панель конструктора' : 'Studiopaneel'}>
            <div className='sb-studio-paneel-kop'>
              <strong>
                {studioPaneel === 'merk' ? (uk ? 'Дизайн-система «Бренд»' : 'Merksysteem & WCAG')
                  : studioPaneel === 'cms' ? 'CMS'
                    : studioPaneel === 'formulieren' ? (uk ? 'Форми v4 та заявки' : 'Formulieren v4')
                      : studioPaneel === 'aanbod' ? (uk ? 'Вітрина товарів і послуг' : 'Aanbodkaarten')
                        : studioPaneel === 'media' ? (uk ? 'Медіатека та Фотостудія' : 'Media & Fotostudio')
                          : studioPaneel === 'seo' ? (uk ? 'SEO · GEO · 301' : 'SEO · GEO · 301')
                            : studioPaneel === 'talen' ? (uk ? 'Мови та Імпорт' : 'Talen & Import')
                              : studioPaneel === 'automatisering' ? (uk ? 'Автоматизації · ШІ Aria' : 'Automatiseringen · AI Aria')
                                : studioPaneel === 'hulp' ? (taal === 'uk' ? 'Міні-довідка та звернення' : 'Minihulp & aanvragen')
                                  : 'Lightbox · SVG · Анімації'}
              </strong>
              <button type='button' className='sb-icon-btn' onClick={() => setStudioPaneel(null)}><X size={15} /></button>
            </div>
            <div className='sb-studio-paneel-inhoud'>
              {studioPaneel === 'merk' && (
                <BouwerMerkPaneel
                  taal={taal}
                  doc={doc}
                  onUpdateDoc={(nextDoc) => commitDoc(() => nextDoc, 'alles')}
                  onSluiten={() => setStudioPaneel(null)}
                />
              )}
              {studioPaneel === 'cms' && (
                <BouwerCmsPaneel
                  taal={taal}
                  tabContext={tabContext}
                  siteId={doc.site.id}
                  thema={doc.site.thema}
                  onPlaatsRepeater={(binding) => plaatsRepeaterOpCanvas(binding)}
                  onSluiten={() => setStudioPaneel(null)}
                />
              )}
              {studioPaneel === 'formulieren' && (
                <BouwerFormulierenPaneel
                  taal={taal}
                  tabContext={tabContext}
                  siteId={doc.site.id}
                  onPlaatsFormulier={(formulier) => plaatsFormulierOpCanvas(formulier)}
                  onSluiten={() => setStudioPaneel(null)}
                />
              )}
              {studioPaneel === 'aanbod' && (
                <BouwerAanbodPaneel
                  taal={taal}
                  tabContext={tabContext}
                  siteId={doc.site.id}
                  thema={doc.site.thema}
                  onPlaatsAanbodKaart={(item) => plaatsAanbodOpCanvas(item)}
                  onItemsBijgewerkt={setAanbodItems}
                  onSluiten={() => setStudioPaneel(null)}
                />
              )}
              {studioPaneel === 'media' && (
                <BouwerMediaPaneel
                  taal={taal}
                  siteId={doc.site.id}
                  items={mediaItems}
                  totaalBytes={mediaTotaalBytes}
                  bezig={mediaBezig}
                  onUploaden={async (invoer) => {
                    setMediaBezig(true);
                    try {
                      await siteBouwerKlant.mediaUploaden(tabContext, invoer);
                      await herlaadStudioGegevens();
                      setStatusMelding(uk ? 'Зображення завантажено в медіатеку.' : 'Afbeelding geüpload.');
                    } catch (err) {
                      setStatusMelding(err instanceof Error ? err.message : String(err));
                    } finally {
                      setMediaBezig(false);
                    }
                  }}
                  onVerwijderen={async (mediaId) => {
                    try {
                      await siteBouwerKlant.mediaVerwijderen(tabContext, doc.site.id, mediaId);
                      await herlaadStudioGegevens();
                    } catch (err) {
                      setStatusMelding(err instanceof Error ? err.message : String(err));
                    }
                  }}
                  onWerkBij={async (mediaId, patch) => {
                    try {
                      await siteBouwerKlant.mediaBijwerken(tabContext, { siteId: doc.site.id, mediaId, ...patch });
                      await herlaadStudioGegevens();
                      setStatusMelding(uk ? 'Зміни медіафайлу та Фотостудії збережено.' : 'Media en Fotostudio-bewerkingen opgeslagen.');
                    } catch (err) {
                      setStatusMelding(err instanceof Error ? err.message : String(err));
                    }
                  }}
                  onNaarPrullenbak={async (mediaId) => {
                    try {
                      await siteBouwerKlant.mediaNaarPrullenbak(tabContext, doc.site.id, mediaId);
                      await herlaadStudioGegevens();
                    } catch (err) {
                      setStatusMelding(err instanceof Error ? err.message : String(err));
                    }
                  }}
                  onHerstelUitPrullenbak={async (mediaId) => {
                    try {
                      await siteBouwerKlant.mediaHerstellen(tabContext, doc.site.id, mediaId);
                      await herlaadStudioGegevens();
                    } catch (err) {
                      setStatusMelding(err instanceof Error ? err.message : String(err));
                    }
                  }}
                  onLeegPrullenbak={async () => {
                    try {
                      await siteBouwerKlant.mediaPrullenbakLegen(tabContext, doc.site.id);
                      await herlaadStudioGegevens();
                    } catch (err) {
                      setStatusMelding(err instanceof Error ? err.message : String(err));
                    }
                  }}
                  onInvoegenAfbeelding={(item) => {
                    const nieuw: SiteElement = {
                      ...maakNieuwElement('afbeelding', taal, doc.site.thema),
                      src: item.dataUri,
                      alt: item.altTekst || item.bestandsnaam,
                    };
                    const doelId = geselecteerdSectieId || actiefPagina.secties[0]?.id;
                    if (doelId) {
                      commitDoc((prev) => ({
                        ...prev,
                        paginas: prev.paginas.map((p) => (p.id === actiefPagina.id ? { ...p, secties: voegElementToeAanSectie(p.secties, doelId, nieuw) } : p)),
                      }));
                      setGeselecteerdSectieId(doelId);
                      setGeselecteerdElementId(nieuw.id);
                    }
                    setStudioPaneel(null);
                  }}
                  onInvoegenVoorraad={(preset: MediaVoorraadPreset) => {
                    const nieuw: SiteElement = {
                      ...maakNieuwElement('kaart', taal, doc.site.thema),
                      naam: preset.titel[taal],
                      tekst: preset.titel[taal],
                      subtekst: preset.alt[taal],
                      stijl: {
                        ...maakNieuwElement('kaart', taal, doc.site.thema).stijl,
                        achtergrond: preset.achtergrond,
                        tekstKleur: preset.tekstKleur,
                      },
                    };
                    const doelId = geselecteerdSectieId || actiefPagina.secties[0]?.id;
                    if (doelId) {
                      commitDoc((prev) => ({
                        ...prev,
                        paginas: prev.paginas.map((p) => (p.id === actiefPagina.id ? { ...p, secties: voegElementToeAanSectie(p.secties, doelId, nieuw) } : p)),
                      }));
                    }
                    setStudioPaneel(null);
                  }}
                />
              )}
              {studioPaneel === 'seo' && (
                <BouwerSeoDomeinPaneel
                  taal={taal}
                  tabContext={tabContext}
                  doc={doc}
                  actiefPagina={actiefPagina}
                  onUpdatePagina={updatePagina}
                  onSluiten={() => setStudioPaneel(null)}
                />
              )}
              {studioPaneel === 'talen' && (
                <BouwerMeertaligEnImportPaneel
                  taal={taal}
                  siteDoc={doc}
                  actiefPagina={actiefPagina}
                  meertalig={doc.talen ?? { hoofdTaal: doc.site.taal, talen: [doc.site.taal], varianten: {} }}
                  bundelGegevens={{
                    cmsCollecties,
                    cmsItems,
                    blogBerichten,
                    formulieren,
                    automatiseringen,
                    redirects: vitrineRedirects,
                    seoGeo: vitrineInstellingen
                      ? {
                        robotsTxt: vitrineInstellingen.robotsTxt,
                        aangepasteCode: vitrineInstellingen.aangepasteCode,
                        privacyInstellingen: vitrineInstellingen.privacyInstellingen,
                      }
                      : undefined,
                    media: mediaItems.map((m): SiteBundelMediaInvoer => ({
                      id: m.id,
                      bestandsnaam: m.bestandsnaam,
                      mimeType: m.mimeType,
                      bytes: m.bytes,
                      dataBase64: dataUriNaarBase64(m.dataUri || ''),
                      altTekst: m.altTekst,
                      mapPad: m.mapPad,
                      tags: m.tags,
                      focalPoint: m.focalPoint,
                      bewerkingen: m.bewerkingen,
                    })),
                    aanbodItems,
                  }}
                  onWijzigMeertalig={(next) => commitDoc((prev) => ({ ...prev, talen: next }), 'site')}
                  onImporteerVolledigeBundel={async (bundel: UitgepakteSiteBundel) => {
                    try {
                      clearSaveTimer();
                      const ant = await siteBouwerKlant.importeerSite(tabContext, bundel.doc);
                      const nieuweSiteId = ant.doc.site.id;

                      const colIdMap = new Map<string, string>();
                      for (const col of bundel.cmsCollecties) {
                        const colAnt = await api.post('/api/owner/sitebouwer/cms/collecties/maken', {
                          service: 'hub',
                          tabContext,
                          siteId: nieuweSiteId,
                          sleutel: col.sleutel,
                          naam: col.naam,
                          omschrijving: col.omschrijving,
                          dynamischeRoute: col.dynamischeRoute,
                          velden: col.velden,
                          rechten: col.rechten,
                        }).catch(() => null);
                        const gemaaktId = (colAnt?.data as { collectie?: { id?: string } } | undefined)?.collectie?.id;
                        if (gemaaktId) colIdMap.set(col.id, gemaaktId);
                      }
                      for (const it of bundel.cmsItems) {
                        const doelColId = colIdMap.get(it.collectieId);
                        if (!doelColId) continue;
                        await api.post('/api/owner/sitebouwer/cms/items/maken', {
                          service: 'hub',
                          tabContext,
                          siteId: nieuweSiteId,
                          collectieId: doelColId,
                          slug: it.slug,
                          status: it.status,
                          waarden: it.waarden,
                          volgorde: it.volgorde,
                        }).catch(() => null);
                      }
                      for (const post of bundel.blogBerichten) {
                        await api.post('/api/owner/sitebouwer/cms/blog/bewaren', {
                          service: 'hub',
                          tabContext,
                          siteId: nieuweSiteId,
                          slug: post.slug,
                          titel: post.titel,
                          samenvatting: post.samenvatting,
                          inhoudHtml: post.inhoudHtml,
                          omslagMediaUrl: post.omslagMediaUrl,
                          auteurNaam: post.auteurNaam,
                          categorie: post.categorie,
                          tags: post.tags,
                          leestijdMin: post.leestijdMin,
                          status: post.status,
                        }).catch(() => null);
                      }
                      for (const form of bundel.formulieren) {
                        await api.post('/api/owner/sitebouwer/formulieren/maken', {
                          service: 'hub',
                          tabContext,
                          siteId: nieuweSiteId,
                          sleutel: form.sleutel,
                          titel: form.titel,
                          omschrijving: form.omschrijving,
                          velden: form.velden,
                          stappen: form.stappen,
                          voorwaardelijkeRegels: form.voorwaardelijkeRegels,
                          voorbeeldModus: form.voorbeeldModus,
                          instellingen: form.instellingen,
                          actief: form.actief,
                        }).catch(() => null);
                      }
                      for (const aut of bundel.automatiseringen) {
                        await api.post('/api/owner/sitebouwer/automatiseringen/opslaan', {
                          service: 'hub',
                          tabContext,
                          siteId: nieuweSiteId,
                          naam: aut.naam,
                          actief: aut.actief,
                          triggerSoort: aut.triggerSoort,
                          triggerConfig: aut.triggerConfig,
                          knopen: aut.knopen,
                          randen: aut.randen,
                        }).catch(() => null);
                      }
                      for (const red of bundel.redirects) {
                        await api.post('/api/owner/sitebouwer/vitrine/redirect/opslaan', {
                          service: 'hub',
                          tabContext,
                          siteId: nieuweSiteId,
                          vanPad: red.vanPad,
                          naarPad: red.naarPad,
                          statusCode: red.statusCode,
                          taalCode: red.taalCode,
                          actief: red.actief,
                          isPrefix: red.isPrefix,
                        }).catch(() => null);
                      }
                      if (bundel.seoGeo && (bundel.seoGeo.robotsTxt || bundel.seoGeo.aangepasteCode || bundel.seoGeo.privacyInstellingen)) {
                        await api.post('/api/owner/sitebouwer/vitrine/instellingen/opslaan', {
                          service: 'hub',
                          tabContext,
                          siteId: nieuweSiteId,
                          aangepasteCode: bundel.seoGeo.aangepasteCode,
                          robotsTxt: bundel.seoGeo.robotsTxt,
                          privacyInstellingen: bundel.seoGeo.privacyInstellingen,
                        }).catch(() => null);
                      }
                      for (const mf of bundel.media) {
                        const dataBase64 = uint8NaarBase64(mf.bytes);
                        if (!dataBase64) continue;
                        await siteBouwerKlant.mediaUploaden(tabContext, {
                          siteId: nieuweSiteId,
                          bestandsnaam: mf.meta.bestandsnaam,
                          dataBase64,
                          altTekst: mf.meta.altTekst,
                          mapPad: mf.meta.mapPad,
                          tags: mf.meta.tags,
                          focalPoint: mf.meta.focalPoint,
                          bewerkingen: mf.meta.bewerkingen,
                        }).catch(() => null);
                      }

                      txGeschiedenisRef.current = new TransactieGeschiedenis<SiteDocument>(ant.doc, { maxDiepte: MAX_GESCHIEDENIS, coalesceVensterMs: 300 });
                      editSeqRef.current += 1;
                      docRef.current = ant.doc;
                      syncTxStand();
                      setDoc(ant.doc);
                      setActiefPagId(ant.doc.paginas[0]?.id || '');
                      setStudioPaneel(null);
                      setBewaarStatus('opgeslagen');
                      setStatusMelding(uk ? 'Повний пакет сайту успішно імпортовано.' : 'Volledige sitebundel geïmporteerd.');
                      await herlaadStudioGegevens();
                    } catch (err) {
                      setStatusMelding(err instanceof Error ? err.message : String(err));
                    }
                  }}
                  onImporteerDocument={async (geimporteerd) => {
                    try {
                      clearSaveTimer();
                      const ant = await siteBouwerKlant.importeerSite(tabContext, geimporteerd);
                      txGeschiedenisRef.current = new TransactieGeschiedenis<SiteDocument>(ant.doc, { maxDiepte: MAX_GESCHIEDENIS, coalesceVensterMs: 300 });
                      editSeqRef.current += 1;
                      docRef.current = ant.doc;
                      syncTxStand();
                      setDoc(ant.doc);
                      setActiefPagId(ant.doc.paginas[0]?.id || '');
                      setStudioPaneel(null);
                      setBewaarStatus('opgeslagen');
                      setStatusMelding(uk ? 'Імпортований сайт збережено.' : 'Geïmporteerde site opgeslagen.');
                    } catch (err) {
                      setStatusMelding(err instanceof Error ? err.message : String(err));
                    }
                  }}
                  onImporteerPagina={(pag) => {
                    commitDoc((prev) => ({
                      ...prev,
                      paginas: [...prev.paginas, pag],
                    }));
                    setActiefPagId(pag.id);
                    setStudioPaneel(null);
                  }}
                />
              )}
              {studioPaneel === 'animatie' && (
                <BouwerAnimatieEnLightboxPaneel
                  taal={taal}
                  verdeler={typeof geselecteerdSectie?.verdelerOnder === 'object' && geselecteerdSectie.verdelerOnder
                    ? geselecteerdSectie.verdelerOnder
                    : { soort: geselecteerdSectie?.verdelerOnder ? 'golf' : 'geen', kleur: doc.site.thema.achtergrond, hoogtePx: 44 }}
                  animatie={geselecteerdSectie?.animatie ?? { soort: 'geen', duurMs: 450, vertragingMs: 0 }}
                  lightboxes={actiefPagina.lightboxen ?? []}
                  onWijzigVerdeler={(next) => geselecteerdSectie && updateSectie(geselecteerdSectie.id, { verdelerOnder: next.soort === 'geen' ? undefined : next })}
                  onWijzigAnimatie={(next) => geselecteerdSectie && updateSectie(geselecteerdSectie.id, { animatie: next.soort === 'geen' ? undefined : next })}
                  onWijzigLightboxes={(next) => updatePagina({ lightboxen: next })}
                />
              )}
              {studioPaneel === 'automatisering' && (
                <BouwerAutomatiseringenEnAiPaneel
                  taal={taal}
                  tabContext={tabContext}
                  siteId={doc.site.id}
                  pagina={actiefPagina}
                  thema={doc.site.thema}
                  geselecteerdSectie={geselecteerdSectie}
                  geselecteerdElement={geselecteerdElement}
                  onVoorbeeldVoorstel={(uit) => {
                    setAiPreview({
                      samenvatting: uit.voorstel.samenvatting,
                      bron: uit.bron,
                      origineelPagina: actiefPagina,
                      origineelThema: doc.site.thema,
                      kandidaatPagina: uit.voorbeeldPagina,
                      kandidaatThema: uit.voorbeeldThema,
                    });
                    setDoc((prev) => ({
                      ...prev,
                      site: { ...prev.site, thema: uit.voorbeeldThema },
                      paginas: prev.paginas.map((p) => (p.id === actiefPagina.id ? uit.voorbeeldPagina : p)),
                    }));
                  }}
                  onToepassenVoorstel={bevestigAriaResultaat}
                  onAnnuleerVoorstel={annuleerAiPreview}
                  onSluiten={() => setStudioPaneel(null)}
                />
              )}
              {studioPaneel === 'hulp' && (
                <BouwerHulpPaneel
                  taal={taal}
                  tabContext={tabContext}
                  siteId={doc.site.id}
                  onSluiten={() => setStudioPaneel(null)}
                />
              )}
            </div>
          </aside>
        )}

        {werkbladModalOpen && (
          <BouwerWerkbladEnSkillsModal
            open={werkbladModalOpen}
            taal={taal}
            tabContext={tabContext}
            doc={doc}
            sectie={geselecteerdSectie}
            onImporteerSectie={(sectie) => {
              commitDoc((prev) => ({
                ...prev,
                paginas: prev.paginas.map((p) => (p.id === actiefPagina.id ? { ...p, secties: [...p.secties, sectie] } : p)),
              }));
              setGeselecteerdSectieId(sectie.id);
              setWerkbladModalOpen(false);
            }}
            onSluiten={() => setWerkbladModalOpen(false)}
          />
        )}

        {/* Ліва плаваюча кнопка «+ Додати» */}
        {!voorbeeldModus && (
          <div className='sb-links-boven'>
            <button
              type='button'
              className='sb-fab-toevoegen'
              onClick={() => setToevoegenTab((v) => (v ? null : 'elementen'))}
            >
              <Plus size={16} /> {uk ? 'Додати' : 'Toevoegen'}
            </button>

            {toevoegenTab && (
              <div className='sb-toevoegen-lade'>
                <div className='sb-toevoegen-tabs'>
                  <button type='button' className={toevoegenTab === 'elementen' ? 'is-actief' : ''} onClick={() => setToevoegenTab('elementen')}>{uk ? 'Елементи' : 'Elementen'}</button>
                  <button type='button' className={toevoegenTab === 'secties' ? 'is-actief' : ''} onClick={() => setToevoegenTab('secties')}>{uk ? 'Розділи' : 'Secties'}</button>
                  <button type='button' className={toevoegenTab === 'paginas' ? 'is-actief' : ''} onClick={() => setToevoegenTab('paginas')}>{uk ? 'Сторінки' : 'Pagina’s'}</button>
                </div>

                {(toevoegenTab === 'elementen' || toevoegenTab === 'secties') && (
                  <div className='sb-toevoegen-inhoud'>
                    <BouwerElementenCatalogus
                      taal={taal}
                      thema={doc.site.thema}
                      actiefTab={toevoegenTab === 'secties' ? 'secties' : 'elementen'}
                      onVoegElementToe={voegElementToe}
                      onVoegSectieToe={voegSectieToe}
                      onSluiten={() => setToevoegenTab(null)}
                    />
                  </div>
                )}

                {toevoegenTab === 'paginas' && (
                  <div className='sb-toevoegen-inhoud sb-pag-lijst'>
                    {doc.paginas.map((p) => (
                      <div key={p.id} className={`sb-pag-rij ${p.id === actiefPagina.id ? 'is-actief' : ''}`}>
                        <button type='button' onClick={() => setActiefPagId(p.id)}>
                          <strong>{p.titel}</strong>
                          <small>{p.pad}</small>
                        </button>
                        {!p.isHome && (
                          <button
                            type='button'
                            className='sb-icon-btn'
                            aria-label={uk ? 'Видалити сторінку' : 'Pagina verwijderen'}
                            onClick={async () => {
                              try {
                                await siteBouwerKlant.verwijderPagina(tabContext, { siteId: doc.site.id, paginaId: p.id });
                                const rest = doc.paginas.filter((x) => x.id !== p.id);
                                setDoc((prev) => ({ ...prev, paginas: rest }));
                                setActiefPagId(rest[0]?.id || '');
                              } catch (err) {
                                setStatusMelding(err instanceof Error ? err.message : String(err));
                              }
                            }}
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                      </div>
                    ))}
                    <button type='button' className='primary' onClick={() => void voegPagina()}>
                      <Plus size={14} /> {uk ? 'Нова сторінка' : 'Nieuwe pagina'}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Нижня ліва рейка Harmony: Шари, Напрямні 12 колонок, Аудит WCAG */}
        {!voorbeeldModus && (
          <div className='sb-links-onder'>
            <button type='button' className={onderPaneel === 'lagen' ? 'is-actief' : ''} onClick={() => setOnderPaneel(onderPaneel === 'lagen' ? null : 'lagen')}>
              <Layers size={14} /> {uk ? 'Шари' : 'Lagen'}
            </button>
            <button type='button' className={toonLeidraden ? 'is-actief' : ''} onClick={() => setToonLeidraden((v) => !v)}>
              <Columns3 size={14} /> {uk ? 'Напрямні' : 'Hulplijnen'}
            </button>
            <button type='button' className={onderPaneel === 'audit' ? 'is-actief' : ''} onClick={() => setOnderPaneel(onderPaneel === 'audit' ? null : 'audit')}>
              <ShieldCheck size={14} /> {uk ? 'Аудит' : 'Controle'} ({kwaliteit?.score ?? 100})
            </button>
          </div>
        )}

        {onderPaneel && (
          <div className='sb-onder-lade'>
            <header className='sb-onder-kop'>
              <strong>
                {onderPaneel === 'lagen' ? (uk ? 'Шари сторінки' : 'Paginalagen')
                  : onderPaneel === 'audit' ? (uk ? `Доступність і LCP (${kwaliteit?.score ?? 100}/100)` : `Toegankelijkheid & LCP (${kwaliteit?.score ?? 100}/100)`)
                    : (uk ? 'Історія ревізій сайту' : 'Revisiegeschiedenis')}
              </strong>
              <button type='button' className='sb-icon-btn' onClick={() => setOnderPaneel(null)}><X size={14} /></button>
            </header>

            {onderPaneel === 'lagen' && actiefPagina && (
              <div className='sb-lagen-boom'>
                {actiefPagina.secties.map((s) => (
                  <div key={s.id} className='sb-lagen-sectie'>
                    <button
                      type='button'
                      className={`sb-lagen-rij ${geselecteerdSectieId === s.id && !geselecteerdElementId ? 'is-actief' : ''}`}
                      onClick={() => { setGeselecteerdSectieId(s.id); setGeselecteerdElementId(null); }}
                    >
                      <span>{s.naam}</span>
                      {s.isMaster && <em className='sb-master-pil'>Master</em>}
                    </button>
                    {s.kinderen.map((el) => (
                      <button
                        key={el.id}
                        type='button'
                        className={`sb-lagen-rij is-kind ${geselecteerdElementId === el.id ? 'is-actief' : ''}`}
                        onClick={() => { setGeselecteerdSectieId(s.id); setGeselecteerdElementId(el.id); }}
                      >
                        <span>{el.tekst?.slice(0, 28) || el.naam || el.soort}</span>
                        <small>{el.soort}</small>
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            )}

            {onderPaneel === 'audit' && kwaliteit && (
              <div className='sb-audit-lijst'>
                {kwaliteit.bevindingen.length === 0 ? (
                  <p className='sb-audit-ok'>{uk ? 'Усі перевірки WCAG і структури пройдені чисто.' : 'Alle WCAG- en structuurcontroles zijn geslaagd.'}</p>
                ) : (
                  <>
                    <button type='button' className='primary' onClick={autoHerstelKwaliteit}>
                      <Wand2 size={14} /> {uk ? 'Автовиправити контраст і цілі' : 'Alles automatisch herstellen'}
                    </button>
                    {kwaliteit.bevindingen.map((b) => (
                      <div key={b.id} className={`sb-audit-item is-${b.ernst}`} onClick={() => { if (b.sectieId) setGeselecteerdSectieId(b.sectieId); if (b.doelId) setGeselecteerdElementId(b.doelId); }}>
                        <strong>{b.titel[taal]}</strong>
                        <span>{b.uitleg[taal]}</span>
                      </div>
                    ))}
                  </>
                )}
              </div>
            )}

            {onderPaneel === 'revisies' && (
              <div className='sb-revisie-lijst'>
                {revisies.map((rev) => (
                  <div key={rev.id} className='sb-revisie-rij'>
                    <div>
                      <strong>{rev.omschrijving}</strong>
                      <small>{rev.bron} · {new Date(rev.aangemaaktOp).toLocaleString()}</small>
                    </div>
                    <button
                      type='button'
                      className='secondary small'
                      onClick={async () => {
                        try {
                          clearSaveTimer();
                          const hersteld = await siteBouwerKlant.herstelRevisie(tabContext, { siteId: doc.site.id, revisieId: rev.id });
                          txGeschiedenisRef.current = new TransactieGeschiedenis<SiteDocument>(hersteld.doc, { maxDiepte: MAX_GESCHIEDENIS, coalesceVensterMs: 300 });
                          editSeqRef.current += 1;
                          docRef.current = hersteld.doc;
                          syncTxStand();
                          setDoc(hersteld.doc);
                          setActiefPagId(hersteld.doc.paginas[0]?.id || '');
                          setBewaarStatus('opgeslagen');
                          setStatusMelding(uk ? 'Ревізію відновлено.' : 'Revisie hersteld.');
                        } catch (err) {
                          setStatusMelding(err instanceof Error ? err.message : String(err));
                        }
                      }}
                    >
                      <Save size={12} /> {uk ? 'Відновити' : 'Herstellen'}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Права нижня кнопка та висувна панель ШІ-майстра */}
        {!voorbeeldModus && (
          <>
            <button type='button' className='sb-fab-ai' onClick={() => setAiOpen((v) => !v)}>
              <Sparkles size={16} /> {uk ? 'ШІ-майстер' : 'AI-assistent'}
            </button>

            {aiOpen && (
              <aside className='sb-ai-lade' aria-label={uk ? 'ШІ-майстер на льоту' : 'AI-assistent'}>
                <header className='sb-ai-kop'>
                  <strong><Sparkles size={15} /> {uk ? 'ШІ-майстер на льоту' : 'AI-assistent ter plekke'}</strong>
                  <button type='button' className='sb-icon-btn' onClick={() => setAiOpen(false)}><X size={15} /></button>
                </header>

                <div className='sb-ai-keuzes'>
                  <div className='sb-ai-modus'>
                    <button type='button' className={aiModus === 'blokken' ? 'is-actief' : ''} onClick={() => setAiModus('blokken')}>
                      {uk ? 'Секції полотна' : 'Secties & blokken'}
                    </button>
                    <button type='button' className={aiModus === 'zandbak' ? 'is-actief' : ''} onClick={() => setAiModus('zandbak')}>
                      {uk ? 'Код у пісочниці' : 'Code in zandbak'}
                    </button>
                  </div>

                  <label className='sb-ai-motor'>
                    <span>{uk ? 'Рушій:' : 'Motor:'}</span>
                    <select value={aiMotor} onChange={(e) => setAiMotor(e.target.value as typeof aiMotor)}>
                      <option value='auto'>{uk ? 'Авто (Ключ → Ollama → Локальний)' : 'Auto'}</option>
                      <option value='byok'>{uk ? 'Власний ключ (BYOK)' : 'Eigen sleutel (BYOK)'}</option>
                      <option value='ollama'>{uk ? 'Локальна Ollama' : 'Lokale Ollama'}</option>
                      <option value='offline'>{uk ? 'Миттєвий офлайн-синтез' : 'Offline-synthese'}</option>
                    </select>
                  </label>
                </div>

                <div className='sb-ai-chips'>
                  <button type='button' onClick={() => void vraagAiVoorstel(uk ? 'Додай розділ з 3 тарифами' : 'Voeg een tarievensectie toe')}>
                    {uk ? '+ 3 тарифи' : '+ 3 tarieven'}
                  </button>
                  <button type='button' onClick={() => void vraagAiVoorstel(uk ? 'Додай інтерактивний калькулятор вартості' : 'Voeg een interactieve prijscalculator toe')}>
                    {uk ? '+ Калькулятор (пісочниця)' : '+ Calculator (zandbak)'}
                  </button>
                  <button type='button' onClick={() => void vraagAiVoorstel(uk ? 'Перемкни на темну студійну палітру' : 'Zet om naar een donker studiothema')}>
                    {uk ? 'Темна тема' : 'Donker thema'}
                  </button>
                </div>

                <textarea
                  rows={4}
                  placeholder={uk
                    ? 'Опишіть, що створити чи змінити на сторінці… (наприклад: «Додай розділ FAQ і кнопку зв’язку»)'
                    : 'Beschrijf wat u wilt aanmaken of wijzigen op de pagina…'}
                  value={aiOpdracht}
                  onChange={(e) => setAiOpdracht(e.target.value)}
                />

                <button type='button' className='primary' disabled={aiBezig || !aiOpdracht.trim()} onClick={() => void vraagAiVoorstel()}>
                  <Sparkles size={15} /> {aiBezig ? (uk ? 'Генерую прев’ю…' : 'Voorbeeld maken…') : (uk ? 'Показати зміни на місці' : 'Voorbeeld tonen op doek')}
                </button>
              </aside>
            )}
          </>
        )}
      </div>

      {doc.site.status === 'gepubliceerd' && (
        <footer className='sb-voet-status'>
          <Globe size={13} />
          <a href={`/s/${doc.site.slug}`} target='_blank' rel='noreferrer'>
            {uk ? `Публічна адреса: /s/${doc.site.slug}` : `Publiek adres: /s/${doc.site.slug}`}
          </a>
        </footer>
      )}
    </div>
  );
}
