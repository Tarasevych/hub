// SITEBOUWER-001 + SITEBOUWER-009 — повнофункціональна студія vNext:
// верхня панель (Брейкпоїнти 1280/768/390, Масштаб 50/100/200/Fit, Бренд, Undo/Redo 200 кроків, Автозбереження + basedOnSignature,
// Ревізії, Перегляд із /post/:slug, Експорт .sitebouwer-bundel.zip + статичного ZIP, Опублікувати),
// повна інтеграція всіх панелей Wave 1–2 (Toevoegen, Merk, CMS, Blog, Formulieren, Automatisering, Media+FotoStudio, SEO+Stats+DSAR, Aria AI).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive, ArrowLeft, BookOpen, Check, ClipboardList, Cloud, Code2, Columns3, Database,
  Download, Eye, Globe, HelpCircle, History, Image as ImageIcon, Languages, Layers,
  Monitor, Palette, Plus, Redo2, RefreshCw, Rocket, Ruler, Save, Search, ShieldCheck,
  Smartphone, Sparkles, Tablet, Tag, Undo2, Wand2, Workflow, X,
} from 'lucide-react';
import BouwerAanbodPaneel from './BouwerAanbodPaneel';
import BouwerActieBalk from './BouwerActieBalk';
import BouwerAiAssistentPaneel from './BouwerAiAssistentPaneel';
import BouwerAnimatieEnLightboxPaneel from './BouwerAnimatieEnLightboxPaneel';
import BouwerAutomatiseringPaneel from './BouwerAutomatiseringPaneel';
import BouwerBlogPaneel from './BouwerBlogPaneel';
import BouwerCanvas from './BouwerCanvas';
import BouwerCmsPaneel from './BouwerCmsPaneel';
import BouwerFormulierenPaneel from './BouwerFormulierenPaneel';
import BouwerHulpPaneel from './BouwerHulpPaneel';
import BouwerInspecteur from './BouwerInspecteur';
import BouwerKaartRenderer from './BouwerKaartRenderer';
import BouwerMediaPaneel, {
  type MediaCatalogusItem,
  type MediaMapCatalogusItem,
  type MediaVoorraadPreset,
} from './BouwerMediaPaneel';
import BouwerMeertaligEnImportPaneel from './BouwerMeertaligEnImportPaneel';
import BouwerMerkPaneel from './BouwerMerkPaneel';
import BouwerSeoDomeinPaneel from './BouwerSeoDomeinPaneel';
import BouwerToevoegenPaneel, { type ToevoegenTabId } from './BouwerToevoegenPaneel';
import BouwerWerkbladEnSkillsModal from './BouwerWerkbladEnSkillsModal';
import { siteBouwerKlant } from './sitebouwer-client';
import { useVlag } from '../functievlag-lezen';
import { formatteerAanbodPrijs, SITEBOUWER_AANBOD_VLAG, type AanbodKaartItem } from '../../shared/sitebouwer-aanbod-model';
import {
  commitAiTransactieNaarUndo,
  type SiteAiPatchTransactie,
} from '../../shared/sitebouwer-ai-patch';
import { controleerPaginaKwaliteit, herstelPaginaAutomatisch } from '../../shared/sitebouwer-audit';
import { maakSiteZip } from '../../shared/sitebouwer-compiler';
import type { CmsCollectie, CmsItem, CmsRepeaterBinding, SiteFormulierSchema } from '../../shared/sitebouwer-cms';
import { genereerMerkCssVariabelen, maakStandaardMerkSysteem } from '../../shared/sitebouwer-merk';
import {
  autoStackSectieNaarApparaat,
  degroepeerElementen,
  dupliceerElement,
  dupliceerSectie,
  groepeerElementen,
  lijnElementenUit,
  maakId,
  verplaatsSectie,
  verwijderElement,
  verwijderSectie,
  voegElementToeAanSectie,
  wijzigElement,
  zoekElement,
  type BouwerApparaat,
  type BouwerSelectieStaat,
  type BouwerTaal,
  type ElementStijl,
  type ElementStijlBasis,
  type LayoutBreakpointDelta,
  type OverlayRoosterInstelling,
  type PaginasGidsLijn,
  type SiteDocument,
  type SiteElement,
  type SitePagina,
  type SiteRevisieInfo,
  type SiteSectie,
  type UitlijnAs,
} from '../../shared/sitebouwer-model';
import { berekenSeoScorePercentage } from '../../shared/sitebouwer-seo';
import { maakNieuwElement, maakSectieVanSjabloon } from '../../shared/sitebouwer-sjablonen';
import {
  doeOngedaan,
  doeOpnieuw,
  duwUndoStap,
  kanOngedaanMaken,
  kanOpnieuwDoen,
  maakUndoStapel,
  type UndoStapel,
} from '../../shared/sitebouwer-undo';

export interface BouwerStudioProps {
  taal: BouwerTaal;
  tabContext: string;
  startDoc: SiteDocument;
  startRevisies: SiteRevisieInfo[];
  startSiteSignature?: string;
  onTerug: () => void;
}

const MAX_UNDO_STAPPEN = 200;

function base64NaarBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function downloadBytes(bytes: Uint8Array, naam: string): void {
  const blob = new Blob([bytes as unknown as BlobPart], { type: 'application/zip' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = naam;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function kloonElementMetNieuwId(el: SiteElement): SiteElement {
  return {
    ...el,
    id: maakId('el'),
    stijl: {
      ...el.stijl,
      x: el.stijl.x !== undefined ? el.stijl.x + 18 : undefined,
      y: el.stijl.y !== undefined ? el.stijl.y + 18 : undefined,
    },
    kinderen: el.kinderen?.map(kloonElementMetNieuwId),
  };
}

export default function BouwerStudio({
  taal,
  tabContext,
  startDoc,
  startRevisies,
  startSiteSignature,
  onTerug,
}: BouwerStudioProps) {
  const uk = taal === 'uk';
  const [doc, setDoc] = useState<SiteDocument>(startDoc);
  const [revisies, setRevisies] = useState<SiteRevisieInfo[]>(startRevisies);
  const [actiefPagId, setActiefPagId] = useState<string>(startDoc.paginas[0]?.id || '');
  const [apparaat, setApparaat] = useState<BouwerApparaat>('computer');
  const [zoomOptie, setZoomOptie] = useState<'50' | '75' | '100' | '150' | '200' | 'fit'>('100');
  const [fitBreedtePx, setFitBreedtePx] = useState<number>(1140);

  const [overlayRooster, setOverlayRooster] = useState<OverlayRoosterInstelling>(
    startDoc.paginas[0]?.overlayRooster ?? { modus: 'geen', zichtbaarheid: 'altijd' },
  );
  const [toonLinealen, setToonLinealen] = useState(false);
  const [voorbeeldModus, setVoorbeeldModus] = useState(false);
  const [previewPad, setPreviewPad] = useState<string>(startDoc.paginas[0]?.pad || '/');
  const [previewData, setPreviewData] = useState<{ pad: string; html: string; status: number } | null>(null);
  const [previewBezig, setPreviewBezig] = useState(false);

  const [selectie, setSelectie] = useState<BouwerSelectieStaat>({
    sectieId: startDoc.paginas[0]?.secties[0]?.id ?? null,
    elementIds: [],
    primairElementId: null,
  });
  const [hoverLaagId, setHoverLaagId] = useState<string | null>(null);
  const [inlineEditId, setInlineEditId] = useState<string | null>(null);
  const [inspecteurOpen, setInspecteurOpen] = useState(false);
  const [stijlKopie, setStijlKopie] = useState<ElementStijl | null>(null);
  const [klembordElement, setKlembordElement] = useState<SiteElement | null>(null);

  // Панелі студії
  const [toevoegenOpen, setToevoegenOpen] = useState(false);
  const [toevoegenTab, setToevoegenTab] = useState<ToevoegenTabId>('elementen');
  const [invoegIndex, setInvoegIndex] = useState<number | null>(null);
  const [onderPaneel, setOnderPaneel] = useState<'lagen' | 'audit' | 'revisies' | null>(null);
  const [studioPaneel, setStudioPaneel] = useState<
    'merk' | 'cms' | 'blog' | 'formulieren' | 'automatisering' | 'aanbod' | 'media' | 'seo' | 'talen' | 'animatie' | 'hulp' | null
  >(null);
  const aanbodAan = useVlag(SITEBOUWER_AANBOD_VLAG, false);
  const [werkbladModalOpen, setWerkbladModalOpen] = useState(false);

  // Дані CMS, форм, вітрини та медіатеки
  const [cmsCollecties, setCmsCollecties] = useState<CmsCollectie[]>([]);
  const [cmsItems, setCmsItems] = useState<CmsItem[]>([]);
  const [formulieren, setFormulieren] = useState<SiteFormulierSchema[]>([]);
  const [aanbodItems, setAanbodItems] = useState<AanbodKaartItem[]>([]);
  const [mediaItems, setMediaItems] = useState<MediaCatalogusItem[]>([]);
  const [mediaPrullenbak, setMediaPrullenbak] = useState<MediaCatalogusItem[]>([]);
  const [mediaMappen, setMediaMappen] = useState<MediaMapCatalogusItem[]>([]);
  const [mediaTotaalBytes, setMediaTotaalBytes] = useState<number>(0);
  const [mediaMaxBytes, setMediaMaxBytes] = useState<number | null>(null);
  const [mediaMaxAantal, setMediaMaxAantal] = useState<number | null>(null);
  const [mediaBezig, setMediaBezig] = useState(false);

  // ШІ Aria + живий прев’ю транзакцій
  const [aiOpen, setAiOpen] = useState(false);
  const [aiPreviewTx, setAiPreviewTx] = useState<SiteAiPatchTransactie | null>(null);

  // Undo/Redo (200 кроків), підписи версій (basedOnSignature) та збереження
  const [undoStapel, setUndoStapel] = useState<UndoStapel<SiteDocument>>(() => maakUndoStapel<SiteDocument>(MAX_UNDO_STAPPEN));
  const [bewaarStatus, setBewaarStatus] = useState<'opgeslagen' | 'bezig' | 'fout' | 'concept'>('opgeslagen');
  const [statusMelding, setStatusMelding] = useState<string | null>(null);
  const [conflictMelding, setConflictMelding] = useState<string | null>(null);

  const studioRef = useRef<HTMLDivElement>(null);
  const saveTimerRef = useRef<number | null>(null);
  const docRef = useRef<SiteDocument>(doc);
  const actiefPagIdRef = useRef<string>(actiefPagId);
  const undoStapelRef = useRef<UndoStapel<SiteDocument>>(undoStapel);
  const editSeqRef = useRef(0);
  const siteSigRef = useRef<string | undefined>(startSiteSignature);
  const paginaSigRef = useRef<Record<string, string>>({});

  docRef.current = doc;
  actiefPagIdRef.current = actiefPagId;
  undoStapelRef.current = undoStapel;

  const geselecteerdSectieId = selectie.sectieId;
  const geselecteerdElementId = selectie.primairElementId;

  const clearSaveTimer = useCallback(() => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
  }, []);

  useEffect(() => () => clearSaveTimer(), [clearSaveTimer]);

  // Обчислення ширини робочої зони для режиму Zoom = Fit
  useEffect(() => {
    const el = studioRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width ?? 1140;
      setFitBreedtePx(Math.max(320, Math.round(w - 120)));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const zoomPct = useMemo(() => {
    if (zoomOptie !== 'fit') return Number(zoomOptie);
    const doel = apparaat === 'telefoon' ? 390 : apparaat === 'tablet' ? 768 : 1140;
    return Math.max(45, Math.min(120, Math.round((fitBreedtePx / doel) * 100)));
  }, [zoomOptie, apparaat, fitBreedtePx]);

  const actiefPagina = useMemo(
    () => doc.paginas.find((p) => p.id === actiefPagId) ?? doc.paginas[0],
    [doc.paginas, actiefPagId],
  );

  useEffect(() => {
    if (actiefPagina?.overlayRooster) {
      setOverlayRooster(actiefPagina.overlayRooster);
    }
  }, [actiefPagina?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const geselecteerdSectie = useMemo(
    () => actiefPagina?.secties.find((s) => s.id === geselecteerdSectieId) ?? null,
    [actiefPagina, geselecteerdSectieId],
  );

  const geselecteerdElement = useMemo(() => {
    if (!actiefPagina || !geselecteerdElementId) return null;
    return zoekElement(actiefPagina.secties, geselecteerdElementId)?.element ?? null;
  }, [actiefPagina, geselecteerdElementId]);

  const merkSysteem = useMemo(
    () => doc.site.merkSysteem ?? maakStandaardMerkSysteem(doc.site.thema),
    [doc.site.merkSysteem, doc.site.thema],
  );

  const merkCssVariabelen = useMemo(
    () => genereerMerkCssVariabelen(merkSysteem),
    [merkSysteem],
  );

  const kwaliteit = useMemo(
    () => (actiefPagina ? controleerPaginaKwaliteit(actiefPagina, doc.site.thema, taal) : null),
    [actiefPagina, doc.site.thema, taal],
  );

  const seoScorePct = useMemo(
    () => (actiefPagina ? berekenSeoScorePercentage(doc, actiefPagina).scorePct : 100),
    [doc, actiefPagina],
  );

  const herlaadMedia = useCallback(async () => {
    const [mediaRes, mappenRes] = await Promise.all([
      siteBouwerKlant.mediaLijst(tabContext, doc.site.id).catch(() => ({
        ok: false, items: [] as MediaCatalogusItem[], mappen: [] as MediaMapCatalogusItem[],
        totaalBytes: 0, maxBytes: 0, maxAantal: 0,
      })),
      siteBouwerKlant.mediaMappenLijst(tabContext, doc.site.id).catch(() => ({
        ok: false, mappen: [] as MediaMapCatalogusItem[],
      })),
    ]);
    if (mediaRes.ok) {
      setMediaItems(mediaRes.items as unknown as MediaCatalogusItem[]);
      setMediaTotaalBytes(mediaRes.totaalBytes);
      setMediaMaxBytes(mediaRes.maxBytes || null);
      setMediaMaxAantal(mediaRes.maxAantal || null);
      if (Array.isArray(mediaRes.mappen)) {
        setMediaMappen(mediaRes.mappen as unknown as MediaMapCatalogusItem[]);
      }
    }
    if (mappenRes.ok && Array.isArray(mappenRes.mappen)) {
      setMediaMappen(mappenRes.mappen as unknown as MediaMapCatalogusItem[]);
    }
  }, [tabContext, doc.site.id]);

  const herlaadStudioGegevens = useCallback(async () => {
    try {
      const [cmsRes, formRes, aanbodRes] = await Promise.all([
        siteBouwerKlant.cmsCollectiesOverzicht(tabContext, doc.site.id).catch(() => ({ ok: false, collecties: [] as CmsCollectie[] })),
        siteBouwerKlant.formulierenOverzicht(tabContext, doc.site.id).catch(() => ({ ok: false, formulieren: [] as SiteFormulierSchema[] })),
        aanbodAan
          ? siteBouwerKlant.aanbodLijst(tabContext, doc.site.id).catch(() => ({ ok: false, items: [] as AanbodKaartItem[] }))
          : Promise.resolve({ ok: false, items: [] as AanbodKaartItem[] }),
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
      if (aanbodRes.ok) setAanbodItems(aanbodRes.items);
      await herlaadMedia();
    } catch {
      // Фонове оновлення не блокує редагування
    }
  }, [tabContext, doc.site.id, aanbodAan, herlaadMedia]);

  useEffect(() => {
    void herlaadStudioGegevens();
  }, [herlaadStudioGegevens]);

  const bewaarNu = useCallback(async (
    huidigDoc: SiteDocument,
    alleen: 'pagina' | 'site' | 'alles' = 'pagina',
    opties: { isAutosave?: boolean; negeerSignature?: boolean } = {},
  ): Promise<SiteDocument | null> => {
    clearSaveTimer();
    const seqAtSend = editSeqRef.current;
    setBewaarStatus('bezig');
    try {
      let nextDoc = huidigDoc;
      if (alleen === 'site' || alleen === 'alles') {
        const ms = await siteBouwerKlant.bewaarSiteMeta(tabContext, {
          siteId: huidigDoc.site.id,
          verwachteVersie: huidigDoc.site.versie,
          ...(opties.negeerSignature ? {} : { basedOnSignature: siteSigRef.current }),
          titel: huidigDoc.site.titel,
          beschrijving: huidigDoc.site.beschrijving,
          thema: huidigDoc.site.thema,
          merkSysteem: huidigDoc.site.merkSysteem,
          talen: huidigDoc.talen,
        });
        if (ms.signature) siteSigRef.current = ms.signature;
        nextDoc = { ...nextDoc, site: ms.site };
      }
      if (alleen === 'pagina' || alleen === 'alles') {
        const pagIdNu = actiefPagIdRef.current;
        const pag = nextDoc.paginas.find((p) => p.id === pagIdNu) ?? nextDoc.paginas[0];
        if (pag) {
          const payload = {
            siteId: nextDoc.site.id,
            paginaId: pag.id,
            verwachteVersie: pag.versie,
            ...(opties.negeerSignature ? {} : { basedOnSignature: paginaSigRef.current[pag.id] }),
            titel: pag.titel,
            seo: pag.seo,
            seoUitgebreid: pag.seoUitgebreid,
            lightboxen: pag.lightboxen,
            toegang: pag.toegang,
            gidsLijnen: pag.gidsLijnen,
            overlayRooster: pag.overlayRooster,
            secties: pag.secties,
          };
          const mp = opties.isAutosave
            ? await siteBouwerKlant.autosavePagina(tabContext, payload)
            : await siteBouwerKlant.bewaarPagina(tabContext, { ...payload, bron: 'handmatig', initiatorOrigin: 'handmatig' });
          if (mp.signature) paginaSigRef.current[pag.id] = mp.signature;
          nextDoc = { ...nextDoc, paginas: nextDoc.paginas.map((p) => (p.id === mp.pagina.id ? mp.pagina : p)) };
          if (mp.revisie) setRevisies((r) => [mp.revisie!, ...r]);
        }
      }
      setConflictMelding(null);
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
          void bewaarNu(docRef.current, 'alles', { isAutosave: true });
        }, 550);
      }
      return nextDoc;
    } catch (err) {
      setBewaarStatus('fout');
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('409') || msg.includes('VEROUDERD')) {
        setConflictMelding(uk
          ? 'Виявлено конфлікт версій (basedOnSignature / 409): сторінку змінено в іншому сеансі.'
          : 'Versieconflict gedetecteerd (basedOnSignature / 409): pagina is elders gewijzigd.');
      } else {
        setStatusMelding(msg);
      }
      return null;
    }
  }, [clearSaveTimer, tabContext, uk]);

  const commitDoc = useCallback((
    updater: (prev: SiteDocument) => SiteDocument,
    meta: 'pagina' | 'site' | 'alles' = 'pagina',
    opties: { label?: string; bron?: 'handmatig' | 'ai' | 'systeem' } = {},
  ) => {
    const prev = docRef.current;
    const next = updater(prev);
    editSeqRef.current += 1;
    docRef.current = next;
    setDoc(next);
    const volgendeStapel = duwUndoStap(undoStapelRef.current, {
      label: opties.label ?? (meta === 'site' ? 'Site-instelling' : 'Pagina-bewerking'),
      bron: opties.bron ?? 'handmatig',
      voor: prev,
      na: next,
    });
    undoStapelRef.current = volgendeStapel;
    setUndoStapel(volgendeStapel);
    setBewaarStatus('concept');
    clearSaveTimer();
    saveTimerRef.current = window.setTimeout(() => {
      void bewaarNu(docRef.current, meta, { isAutosave: meta === 'pagina' });
    }, 650);
  }, [bewaarNu, clearSaveTimer]);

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
    const res = doeOngedaan(undoStapelRef.current);
    if (!res.hersteld) return;
    const vorig = behoudLiveVersies(res.hersteld, docRef.current);
    editSeqRef.current += 1;
    docRef.current = vorig;
    undoStapelRef.current = res.stapel;
    setUndoStapel(res.stapel);
    setDoc(vorig);
    setBewaarStatus('concept');
    clearSaveTimer();
    saveTimerRef.current = window.setTimeout(() => { void bewaarNu(docRef.current, 'alles', { isAutosave: true }); }, 650);
  }, [bewaarNu, clearSaveTimer]);

  const redo = useCallback(() => {
    const res = doeOpnieuw(undoStapelRef.current);
    if (!res.hersteld) return;
    const volgend = behoudLiveVersies(res.hersteld, docRef.current);
    editSeqRef.current += 1;
    docRef.current = volgend;
    undoStapelRef.current = res.stapel;
    setUndoStapel(res.stapel);
    setDoc(volgend);
    setBewaarStatus('concept');
    clearSaveTimer();
    saveTimerRef.current = window.setTimeout(() => { void bewaarNu(docRef.current, 'alles', { isAutosave: true }); }, 650);
  }, [bewaarNu, clearSaveTimer]);

  const groepeerSelectie = useCallback((sectieId: string, elementIds: string[]) => {
    if (!actiefPagina || elementIds.length < 2) return;
    commitDoc((prev) => ({
      ...prev,
      paginas: prev.paginas.map((p) => (p.id === actiefPagina.id ? { ...p, secties: groepeerElementen(p.secties, sectieId, elementIds) } : p)),
    }), 'pagina', { label: 'Groeperen' });
  }, [actiefPagina, commitDoc]);

  const degroepeerSelectie = useCallback((containerId: string) => {
    if (!actiefPagina) return;
    commitDoc((prev) => ({
      ...prev,
      paginas: prev.paginas.map((p) => (p.id === actiefPagina.id ? { ...p, secties: degroepeerElementen(p.secties, containerId) } : p)),
    }), 'pagina', { label: 'Degroeperen' });
  }, [actiefPagina, commitDoc]);

  const uitlijnenSelectie = useCallback((sectieId: string, elementIds: string[], as: UitlijnAs) => {
    if (!actiefPagina || elementIds.length === 0) return;
    commitDoc((prev) => ({
      ...prev,
      paginas: prev.paginas.map((p) => (p.id === actiefPagina.id ? { ...p, secties: lijnElementenUit(p.secties, sectieId, elementIds, as) } : p)),
    }), 'pagina', { label: `Uitlijnen ${as}` });
  }, [actiefPagina, commitDoc]);

  const autoStackSectie = useCallback((sectieId: string, doelApparaat: 'tablet' | 'telefoon') => {
    if (!actiefPagina) return;
    commitDoc((prev) => ({
      ...prev,
      paginas: prev.paginas.map((p) => (p.id === actiefPagina.id
        ? { ...p, secties: p.secties.map((s) => (s.id === sectieId ? autoStackSectieNaarApparaat(s, doelApparaat) : s)) }
        : p)),
    }), 'pagina', { label: `Auto-stack ${doelApparaat}` });
    setStatusMelding(uk ? `Секцію автоматично складено під «${doelApparaat}».` : `Sectie automatisch gestapeld voor ${doelApparaat}.`);
  }, [actiefPagina, commitDoc, uk]);

  // Гарячі клавіші (Ctrl+Z, Ctrl+Shift+Z / Ctrl+Y, Ctrl+S, Ctrl+G, Ctrl+C/X/V, Delete, Escape)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput = target && (
        target.tagName === 'INPUT'
        || target.tagName === 'TEXTAREA'
        || target.tagName === 'SELECT'
        || target.isContentEditable
      );
      if (inInput) return;
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      if (mod && key === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo(); else undo();
      } else if (mod && key === 'y') {
        e.preventDefault();
        redo();
      } else if (mod && key === 's') {
        e.preventDefault();
        void bewaarNu(docRef.current, 'alles');
      } else if (mod && key === 'g' && selectie.sectieId && selectie.elementIds.length >= 2 && !voorbeeldModus) {
        e.preventDefault();
        groepeerSelectie(selectie.sectieId, selectie.elementIds);
      } else if (mod && key === 'c' && geselecteerdElement && !voorbeeldModus) {
        e.preventDefault();
        setKlembordElement(kloonElementMetNieuwId(geselecteerdElement));
      } else if (mod && key === 'x' && geselecteerdElement && actiefPagina && !voorbeeldModus) {
        e.preventDefault();
        setKlembordElement(kloonElementMetNieuwId(geselecteerdElement));
        commitDoc((prev) => ({
          ...prev,
          paginas: prev.paginas.map((p) => (p.id === actiefPagina.id ? { ...p, secties: verwijderElement(p.secties, geselecteerdElement.id) } : p)),
        }));
        setSelectie((s) => ({ ...s, elementIds: [], primairElementId: null }));
      } else if (mod && key === 'v' && klembordElement && actiefPagina && !voorbeeldModus) {
        e.preventDefault();
        const doelSecId = geselecteerdSectieId || actiefPagina.secties[0]?.id;
        if (doelSecId) {
          const kopie = kloonElementMetNieuwId(klembordElement);
          commitDoc((prev) => ({
            ...prev,
            paginas: prev.paginas.map((p) => (p.id === actiefPagina.id ? { ...p, secties: voegElementToeAanSectie(p.secties, doelSecId, kopie) } : p)),
          }));
          setSelectie({ sectieId: doelSecId, elementIds: [kopie.id], primairElementId: kopie.id });
        }
      } else if (e.key === 'Escape') {
        setSelectie((s) => ({ ...s, elementIds: [], primairElementId: null }));
        setToevoegenOpen(false);
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && geselecteerdElementId && actiefPagina && !voorbeeldModus) {
        e.preventDefault();
        const teWissen = selectie.elementIds.length ? selectie.elementIds : [geselecteerdElementId];
        commitDoc((prev) => ({
          ...prev,
          paginas: prev.paginas.map((p) => {
            if (p.id !== actiefPagina.id) return p;
            let s = p.secties;
            for (const id of teWissen) s = verwijderElement(s, id);
            return { ...p, secties: s };
          }),
        }));
        setSelectie((s) => ({ ...s, elementIds: [], primairElementId: null }));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    undo, redo, bewaarNu, selectie, geselecteerdElement, geselecteerdElementId,
    geselecteerdSectieId, klembordElement, actiefPagina, voorbeeldModus, commitDoc, groepeerSelectie,
  ]);

  const updateSectie = (sectieId: string, patch: Partial<SiteSectie>) => {
    commitDoc((prev) => ({
      ...prev,
      paginas: prev.paginas.map((p) =>
        p.id === actiefPagina.id
          ? { ...p, secties: p.secties.map((s) => (s.id === sectieId ? { ...s, ...patch } : s)) }
          : p),
    }));
  };

  const pasStijlPatchToeOpElement = (
    el: SiteElement,
    stijlPatch: Partial<ElementStijl>,
    doelApparaat: BouwerApparaat,
  ): SiteElement => {
    if ('perApparaat' in stijlPatch) {
      return { ...el, stijl: { ...el.stijl, ...stijlPatch } };
    }
    const basisPatch = stijlPatch as Partial<ElementStijlBasis>;
    if (doelApparaat === 'computer') {
      return { ...el, stijl: { ...el.stijl, ...basisPatch } };
    }
    const prevPer = el.stijl.perApparaat ?? {};
    const prevApp = prevPer[doelApparaat] ?? {};
    const nextStijl: ElementStijl = {
      ...el.stijl,
      perApparaat: {
        ...prevPer,
        [doelApparaat]: { ...prevApp, ...basisPatch },
      },
    };
    const bpPrev = el.layoutByBreakpoint?.[doelApparaat] ?? {};
    const bpDelta: Record<string, unknown> = { ...bpPrev };
    let heeftBp = false;
    if (typeof basisPatch.x === 'number') { bpDelta.vrijX = basisPatch.x; heeftBp = true; }
    if (typeof basisPatch.y === 'number') { bpDelta.vrijY = basisPatch.y; heeftBp = true; }
    if (typeof basisPatch.w === 'number') { bpDelta.vrijBreedte = basisPatch.w; heeftBp = true; }
    if (typeof basisPatch.minHoogte === 'number') {
      bpDelta.vrijHoogte = basisPatch.minHoogte;
      bpDelta.minHoogte = `${basisPatch.minHoogte}px`;
      heeftBp = true;
    }
    if (typeof basisPatch.rotatieGraden === 'number') { bpDelta.rotatieGraden = basisPatch.rotatieGraden; heeftBp = true; }
    if (typeof basisPatch.zIndex === 'number') { bpDelta.zIndex = basisPatch.zIndex; heeftBp = true; }
    if (typeof basisPatch.doorzichtigheid === 'number') { bpDelta.opacity = basisPatch.doorzichtigheid; heeftBp = true; }
    return {
      ...el,
      stijl: nextStijl,
      ...(heeftBp
        ? {
          layoutByBreakpoint: {
            ...(el.layoutByBreakpoint ?? {}),
            [doelApparaat]: bpDelta as LayoutBreakpointDelta,
          },
        }
        : {}),
    };
  };

  const updateElement = (elId: string, patch: Partial<SiteElement> & { stijlPatch?: Partial<ElementStijl> }) => {
    const { stijlPatch, ...elementPatch } = patch;
    commitDoc((prev) => ({
      ...prev,
      paginas: prev.paginas.map((p) =>
        p.id === actiefPagina.id
          ? {
            ...p,
            secties: wijzigElement(p.secties, elId, (el) => {
              const bijgewerkt = { ...el, ...elementPatch };
              return stijlPatch ? pasStijlPatchToeOpElement(bijgewerkt, stijlPatch, apparaat) : bijgewerkt;
            }),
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
    setSelectie({ sectieId: nieuw.id, elementIds: [], primairElementId: null });
    setToevoegenOpen(false);
    setInvoegIndex(null);
  };

  const voegGemaaktElementToe = (nieuw: SiteElement) => {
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
    setSelectie({ sectieId: doelSectieId, elementIds: [nieuw.id], primairElementId: nieuw.id });
    setToevoegenOpen(false);
  };

  const updatePagina = (patch: Partial<SitePagina>) => {
    if (!actiefPagina) return;
    commitDoc((prev) => ({
      ...prev,
      paginas: prev.paginas.map((p) => (p.id === actiefPagina.id ? { ...p, ...patch } : p)),
    }));
  };

  const laadVoorvertoningPad = async (doelPad: string, huidigDoc = docRef.current) => {
    setPreviewPad(doelPad);
    setPreviewBezig(true);
    try {
      const ant = await siteBouwerKlant.voorvertoning(tabContext, {
        siteId: huidigDoc.site.id,
        doc: huidigDoc,
        pad: doelPad,
      });
      setPreviewData({ pad: ant.pad || doelPad, html: ant.html || ant.body || '', status: ant.status || 200 });
    } catch (err) {
      setStatusMelding(err instanceof Error ? err.message : String(err));
    } finally {
      setPreviewBezig(false);
    }
  };

  const wisselVoorbeeldModus = () => {
    const volgend = !voorbeeldModus;
    setVoorbeeldModus(volgend);
    setInlineEditId(null);
    if (volgend && actiefPagina) {
      void laadVoorvertoningPad(actiefPagina.pad || '/');
    } else {
      setPreviewData(null);
    }
  };

  const plaatsRepeaterOpCanvas = (binding: CmsRepeaterBinding) => {
    const nieuw: SiteElement = {
      ...maakNieuwElement('repeater', taal, doc.site.thema),
      naam: binding.titel || binding.collectieSleutel,
      cmsBinding: binding,
    };
    voegGemaaktElementToe(nieuw);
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
    voegGemaaktElementToe(nieuw);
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
    voegGemaaktElementToe(nieuw);
    setStudioPaneel(null);
    setStatusMelding(uk ? `Картку вітрини «${item.titel}» додано на сторінку.` : `Aanbodkaart «${item.titel}» op pagina geplaatst.`);
  };

  const exporteerZip = async () => {
    try {
      const res = await siteBouwerKlant.statischExporteren(tabContext, { siteId: doc.site.id, inclusiefConcept: true });
      downloadBytes(base64NaarBytes(res.dataBase64), res.bestandsnaam || `${doc.site.slug}-statisch.zip`);
      setStatusMelding(uk ? 'Статичний HTML/CSS/JS ZIP завантажено.' : 'Statisch HTML/CSS/JS ZIP gedownload.');
    } catch {
      const bytes = maakSiteZip(doc, { cmsCollecties, cmsItems, formulieren, aanbodItems });
      downloadBytes(bytes, `${doc.site.slug}-sitebouwer.zip`);
      setStatusMelding(uk ? 'Автономний ZIP-пакет завантажено.' : 'Zelfstandig ZIP-pakket gedownload.');
    }
  };

  const exporteerBundel = async () => {
    try {
      const res = await siteBouwerKlant.bundelExporteren(tabContext, doc.site.id);
      downloadBytes(base64NaarBytes(res.dataBase64), res.bestandsnaam || `${doc.site.slug}.sitebouwer-bundel.zip`);
      setStatusMelding(uk ? 'Портативний пакет .sitebouwer-bundel.zip збережено.' : 'Draagbare .sitebouwer-bundel.zip gedownload.');
    } catch (err) {
      setStatusMelding(err instanceof Error ? err.message : String(err));
    }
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
      setSelectie({ sectieId: null, elementIds: [], primairElementId: null });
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

  const herlaadVanServer = async () => {
    try {
      const res = await siteBouwerKlant.laadSite(tabContext, doc.site.id);
      siteSigRef.current = res.signature;
      paginaSigRef.current = {};
      docRef.current = res.doc;
      setDoc(res.doc);
      setRevisies(res.revisies);
      setConflictMelding(null);
      setBewaarStatus('opgeslagen');
    } catch (err) {
      setStatusMelding(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className='sb-studio' ref={studioRef}>
      {/* 1. Головна верхня панель */}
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
          <button
            type='button'
            className={`sb-btn-ghost ${studioPaneel === 'merk' ? 'is-actief' : ''}`}
            onClick={() => setStudioPaneel((p) => (p === 'merk' ? null : 'merk'))}
          >
            <Palette size={15} /> {uk ? 'Бренд' : 'Merk'}
          </button>

          <div className='sb-browser-apparaten' role='group' aria-label={uk ? 'Брейкпоїнти' : 'Breekpunten'}>
            <button type='button' className={apparaat === 'computer' ? 'is-actief' : ''} title={uk ? 'Комп’ютер (1280px)' : 'Desktop (1280px)'} onClick={() => setApparaat('computer')}><Monitor size={14} /></button>
            <button type='button' className={apparaat === 'tablet' ? 'is-actief' : ''} title={uk ? 'Планшет (768px)' : 'Tablet (768px)'} onClick={() => setApparaat('tablet')}><Tablet size={14} /></button>
            <button type='button' className={apparaat === 'telefoon' ? 'is-actief' : ''} title={uk ? 'Мобільний (390px)' : 'Mobiel (390px)'} onClick={() => setApparaat('telefoon')}><Smartphone size={14} /></button>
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
            value={zoomOptie}
            onChange={(e) => setZoomOptie(e.target.value as typeof zoomOptie)}
          >
            <option value='50'>50%</option>
            <option value='75'>75%</option>
            <option value='100'>100%</option>
            <option value='150'>150%</option>
            <option value='200'>200%</option>
            <option value='fit'>Fit ({zoomPct}%)</option>
          </select>

          <button type='button' className='sb-icon-btn' disabled={!kanOngedaanMaken(undoStapel)} title='Ctrl+Z' onClick={undo}><Undo2 size={15} /></button>
          <button type='button' className='sb-icon-btn' disabled={!kanOpnieuwDoen(undoStapel)} title='Ctrl+Shift+Z' onClick={redo}><Redo2 size={15} /></button>

          <button type='button' className='sb-btn-ghost' onClick={() => void bewaarNu(doc, 'alles')} title='Ctrl+S'>
            <Cloud size={15} />
            <span>
              {bewaarStatus === 'bezig' ? (uk ? 'Зберігаю…' : 'Opslaan…')
                : bewaarStatus === 'fout' ? (uk ? 'Помилка' : 'Fout')
                  : bewaarStatus === 'concept' ? (uk ? 'Автозбереження…' : 'Bewaren')
                    : (uk ? 'Збережено' : 'Opgeslagen')}
            </span>
          </button>

          <button type='button' className='sb-icon-btn' title={uk ? 'Історія ревізій' : 'Revisiegeschiedenis'} onClick={() => setOnderPaneel(onderPaneel === 'revisies' ? null : 'revisies')}>
            <History size={15} />
          </button>

          <button
            type='button'
            className={`sb-btn-ghost ${voorbeeldModus ? 'is-actief' : ''}`}
            onClick={wisselVoorbeeldModus}
          >
            <Eye size={15} /> {voorbeeldModus ? (uk ? 'До редактора' : 'Bewerken') : (uk ? 'Перегляд' : 'Voorbeeld')}
          </button>

          <button type='button' className='sb-btn-ghost' onClick={() => void exporteerBundel()} title={uk ? 'Експортувати портативний пакет .sitebouwer-bundel.zip' : 'Exporteer draagbare .sitebouwer-bundel.zip'}>
            <Archive size={15} /> {uk ? 'Пакет' : 'Bundel'}
          </button>

          <button type='button' className='sb-btn-ghost' onClick={() => void exporteerZip()} title={uk ? 'Експортувати чистий статичний HTML/CSS/JS ZIP' : 'Exporteer statisch HTML/CSS/JS ZIP'}>
            <Download size={15} /> ZIP
          </button>

          <button type='button' className='sb-btn-pub' onClick={() => void publiceerNu()}>
            <Rocket size={15} /> {uk ? 'Опублікувати' : 'Publiceren'}
          </button>
        </div>
      </header>

      {/* Банер конфлікту версій (basedOnSignature / 409) */}
      {conflictMelding && (
        <div className='sb-conflict-baner' role='alert'>
          <span>{conflictMelding}</span>
          <div className='sb-ai-preview-knoppen'>
            <button type='button' className='sb-btn-ghost' onClick={() => void herlaadVanServer()}>
              <RefreshCw size={13} /> {uk ? 'Оновити з сервера' : 'Herladen van server'}
            </button>
            <button type='button' className='sb-btn-pub' onClick={() => void bewaarNu(docRef.current, 'alles', { negeerSignature: true })}>
              {uk ? 'Перезаписати' : 'Overschrijven'}
            </button>
          </div>
        </div>
      )}

      {/* 2. Контекстна підпанель інструментів і дій */}
      {!voorbeeldModus && (
        <>
          <div className='sb-harmonie-tools' role='toolbar' aria-label={uk ? 'Інструменти SiteBouwer' : 'SiteBouwer-gereedschap'}>
            <button type='button' className={studioPaneel === 'merk' ? 'is-actief' : ''} onClick={() => setStudioPaneel((p) => (p === 'merk' ? null : 'merk'))}>
              <Palette size={14} /> {uk ? 'Бренд' : 'Merk'}
            </button>
            <button type='button' className={studioPaneel === 'cms' ? 'is-actief' : ''} onClick={() => setStudioPaneel((p) => (p === 'cms' ? null : 'cms'))}>
              <Database size={14} /> CMS {cmsCollecties.length > 0 ? `(${cmsCollecties.length})` : ''}
            </button>
            <button type='button' className={studioPaneel === 'blog' ? 'is-actief' : ''} onClick={() => setStudioPaneel((p) => (p === 'blog' ? null : 'blog'))}>
              <BookOpen size={14} /> {uk ? 'Блог' : 'Blog'}
            </button>
            <button type='button' className={studioPaneel === 'formulieren' ? 'is-actief' : ''} onClick={() => setStudioPaneel((p) => (p === 'formulieren' ? null : 'formulieren'))}>
              <ClipboardList size={14} /> {uk ? 'Форми' : 'Formulieren'} {formulieren.length > 0 ? `(${formulieren.length})` : ''}
            </button>
            <button type='button' className={studioPaneel === 'automatisering' ? 'is-actief' : ''} onClick={() => setStudioPaneel((p) => (p === 'automatisering' ? null : 'automatisering'))}>
              <Workflow size={14} /> {uk ? 'Автоматизації' : 'Automatisering'}
            </button>
            {aanbodAan && (
              <button type='button' className={studioPaneel === 'aanbod' ? 'is-actief' : ''} onClick={() => setStudioPaneel((p) => (p === 'aanbod' ? null : 'aanbod'))}>
                <Tag size={14} /> {uk ? 'Вітрина' : 'Aanbod'} {aanbodItems.length > 0 ? `(${aanbodItems.length})` : ''}
              </button>
            )}
            <button type='button' className={studioPaneel === 'media' ? 'is-actief' : ''} onClick={() => setStudioPaneel((p) => (p === 'media' ? null : 'media'))}>
              <ImageIcon size={14} /> {uk ? 'Медіа' : 'Media'} {mediaItems.length > 0 ? `(${mediaItems.length})` : ''}
            </button>
            <button type='button' className={studioPaneel === 'seo' ? 'is-actief' : ''} onClick={() => setStudioPaneel((p) => (p === 'seo' ? null : 'seo'))}>
              <Globe size={14} /> SEO · {uk ? 'Аналітика · DSAR' : 'Statistiek · DSAR'}
            </button>
            <button type='button' className={studioPaneel === 'talen' ? 'is-actief' : ''} onClick={() => setStudioPaneel((p) => (p === 'talen' ? null : 'talen'))}>
              <Languages size={14} /> {uk ? 'Мови · Імпорт' : 'Talen · Import'}
            </button>
            <button type='button' className={studioPaneel === 'animatie' ? 'is-actief' : ''} onClick={() => setStudioPaneel((p) => (p === 'animatie' ? null : 'animatie'))}>
              <Sparkles size={14} /> Lightbox · SVG
            </button>
            <button type='button' className={studioPaneel === 'hulp' ? 'is-actief' : ''} onClick={() => setStudioPaneel((p) => (p === 'hulp' ? null : 'hulp'))}>
              <HelpCircle size={14} /> {uk ? 'Міні-довідка' : 'Minihulp'}
            </button>
            <button type='button' className={werkbladModalOpen ? 'is-actief' : ''} onClick={() => setWerkbladModalOpen(true)}>
              <Code2 size={14} /> Werkblad v3
            </button>
          </div>

          <BouwerActieBalk
            taal={taal}
            thema={doc.site.thema}
            sectie={geselecteerdSectie}
            element={geselecteerdElement}
            heeftStijlKopie={Boolean(stijlKopie)}
            apparaat={apparaat}
            geselecteerdeElementIds={selectie.elementIds}
            overlayRooster={overlayRooster}
            toonLinealen={toonLinealen}
            onUpdateSectie={(patch) => geselecteerdSectie && updateSectie(geselecteerdSectie.id, patch)}
            onUpdateElement={(patch) => geselecteerdElement && updateElement(geselecteerdElement.id, patch)}
            onStartInlineEdit={() => geselecteerdElement && setInlineEditId(geselecteerdElement.id)}
            onOpenAiVoorSelectie={() => setAiOpen(true)}
            onKopieerStijl={() => geselecteerdElement && setStijlKopie({ ...geselecteerdElement.stijl })}
            onPlakStijl={() => geselecteerdElement && stijlKopie && updateElement(geselecteerdElement.id, { stijlPatch: stijlKopie })}
            onOpenVolledigeInspecteur={() => setInspecteurOpen(true)}
            onGroepeer={groepeerSelectie}
            onDegroepeer={degroepeerSelectie}
            onUitlijnen={uitlijnenSelectie}
            onAutoStack={autoStackSectie}
            onChangeOverlayRooster={(r) => {
              setOverlayRooster(r);
              updatePagina({ overlayRooster: r });
            }}
            onToggleLinealen={() => setToonLinealen((v) => !v)}
          />
        </>
      )}

      {/* Живий банер ШІ-прев’ю Aria */}
      {aiPreviewTx && (
        <div className='sb-ai-preview-baner'>
          <Sparkles size={15} />
          <span>
            <strong>{uk ? 'Живе прев’ю Aria' : 'Aria live voorbeeld'}</strong> ({aiPreviewTx.bronProvider}):{' '}
            {uk ? aiPreviewTx.samenvatting.uk : aiPreviewTx.samenvatting.nl}
          </span>
          <div className='sb-ai-preview-knoppen'>
            <button
              type='button'
              className='sb-btn-pub'
              onClick={() => {
                const res = commitAiTransactieNaarUndo(undoStapelRef.current, aiPreviewTx);
                if (res.ok) {
                  undoStapelRef.current = res.stapel;
                  setUndoStapel(res.stapel);
                  docRef.current = res.doc;
                  setDoc(res.doc);
                  setAiPreviewTx(null);
                  void bewaarNu(res.doc, 'alles');
                }
              }}
            >
              <Check size={14} /> {uk ? 'Застосувати' : 'Toepassen'}
            </button>
            <button
              type='button'
              className='sb-btn-ghost'
              onClick={() => {
                docRef.current = aiPreviewTx.voor;
                setDoc(aiPreviewTx.voor);
                setAiPreviewTx(null);
              }}
            >
              <X size={14} /> {uk ? 'Відкотити' : 'Terugdraaien'}
            </button>
          </div>
        </div>
      )}

      {statusMelding && (
        <div className='sb-status-toast'>
          <span>{statusMelding}</span>
          <button type='button' className='sb-icon-btn' onClick={() => setStatusMelding(null)}><X size={13} /></button>
        </div>
      )}

      {/* 3. Основна робоча площина або Попередній перегляд (із /blog та /post/:slug) */}
      <div className='sb-werkzone'>
        {voorbeeldModus ? (
          <div className='sb-voorvertoning-omlijsting'>
            <div className='sb-voorvertoning-balk'>
              <div className='sb-voorvertoning-routes'>
                {doc.paginas.map((p) => (
                  <button
                    key={p.id}
                    type='button'
                    className={`sb-actie-btn ${previewPad === p.pad ? 'is-actief' : ''}`}
                    onClick={() => void laadVoorvertoningPad(p.pad)}
                  >
                    {p.titel} ({p.pad})
                  </button>
                ))}
                <button
                  type='button'
                  className={`sb-actie-btn ${previewPad === '/blog' ? 'is-actief' : ''}`}
                  onClick={() => void laadVoorvertoningPad('/blog')}
                >
                  /blog
                </button>
                <button
                  type='button'
                  className={`sb-actie-btn ${previewPad.startsWith('/post/') ? 'is-actief' : ''}`}
                  onClick={() => void laadVoorvertoningPad('/post/demo-artikel')}
                >
                  /post/demo-artikel
                </button>
              </div>
              <div className='sb-voorvertoning-adres'>
                <input
                  value={previewPad}
                  aria-label={uk ? 'Маршрут попереднього перегляду' : 'Voorbeeldpad'}
                  onChange={(e) => setPreviewPad(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void laadVoorvertoningPad(previewPad);
                  }}
                />
                <button type='button' className='sb-btn-ghost' onClick={() => void laadVoorvertoningPad(previewPad)}>
                  {previewBezig ? '…' : (uk ? 'Відкрити' : 'Openen')}
                </button>
              </div>
            </div>
            {previewData ? (
              <iframe
                title={uk ? 'Попередній перегляд сайту' : 'Sitevoorvertoning'}
                className='sb-voorvertoning-frame'
                sandbox='allow-scripts allow-forms'
                srcDoc={previewData.html}
                style={{ width: apparaat === 'telefoon' ? '390px' : apparaat === 'tablet' ? '768px' : '100%' }}
              />
            ) : (
              actiefPagina && (
                <BouwerCanvas
                  taal={taal}
                  slug={doc.site.slug}
                  thema={doc.site.thema}
                  paginas={doc.paginas}
                  actiefPagina={actiefPagina}
                  apparaat={apparaat}
                  zoomPct={zoomPct}
                  toonLeidraden={false}
                  voorbeeldModus
                  geselecteerdSectieId={null}
                  geselecteerdElementId={null}
                  inlineEditId={null}
                  merkCssVariabelen={merkCssVariabelen}
                  onSelectPagina={(id) => setActiefPagId(id)}
                  onNieuwePagina={() => void voegPagina()}
                  onChangeApparaat={setApparaat}
                  onSelectSectie={() => undefined}
                  onSelectElement={() => undefined}
                  onStartInlineEdit={() => undefined}
                  onCommitInlineEdit={() => undefined}
                  onUpdateElementStijl={() => undefined}
                  onInsertSectieNa={() => undefined}
                  onVerplaatsSectie={() => undefined}
                  onDupliceerSectie={() => undefined}
                  onVerwijderSectie={() => undefined}
                  onDupliceerElement={() => undefined}
                  onVerwijderElement={() => undefined}
                />
              )
            )}
          </div>
        ) : actiefPagina && (
          <BouwerCanvas
            taal={taal}
            slug={doc.site.slug}
            thema={doc.site.thema}
            paginas={doc.paginas}
            actiefPagina={actiefPagina}
            apparaat={apparaat}
            zoomPct={zoomPct}
            toonLeidraden={overlayRooster.modus !== 'geen'}
            voorbeeldModus={false}
            geselecteerdSectieId={geselecteerdSectieId}
            geselecteerdElementId={geselecteerdElementId}
            inlineEditId={inlineEditId}
            selectie={selectie}
            overlayRooster={overlayRooster}
            toonLinealen={toonLinealen}
            gidsLijnen={actiefPagina.gidsLijnen}
            merkCssVariabelen={merkCssVariabelen}
            heeftElementKopie={Boolean(klembordElement)}
            heeftStijlKopie={Boolean(stijlKopie)}
            onSelectPagina={(id) => { setActiefPagId(id); setSelectie({ sectieId: null, elementIds: [], primairElementId: null }); }}
            onNieuwePagina={() => void voegPagina()}
            onChangeApparaat={setApparaat}
            onSelectSectie={(id) => { setSelectie({ sectieId: id, elementIds: [], primairElementId: null }); setInlineEditId(null); }}
            onSelectElement={(sId, eId) => setSelectie({ sectieId: sId, elementIds: [eId], primairElementId: eId })}
            onSelectMeerdere={(sId, ids) => setSelectie({ sectieId: sId, elementIds: ids, primairElementId: ids[0] ?? null })}
            onStartInlineEdit={(id) => setInlineEditId(id)}
            onCommitInlineEdit={(id, tekst) => {
              setInlineEditId(null);
              updateElement(id, { tekst });
            }}
            onCommitRijkeTekst={(id, payload) => {
              setInlineEditId(null);
              updateElement(id, {
                tekst: payload.tekst,
                rijkeTekstHtml: payload.rijkeTekstHtml,
                tagNaam: payload.tagNaam,
                niveau: payload.niveau,
                stijlPatch: payload.stijlPatch,
              });
            }}
            onUpdateElementStijl={(id, patch) => updateElement(id, { stijlPatch: patch })}
            onUpdateSectie={(sId, patch) => updateSectie(sId, patch)}
            onUpdateGidsLijnen={(lijnen: PaginasGidsLijn[]) => updatePagina({ gidsLijnen: lijnen })}
            onInsertSectieNa={(idx) => { setInvoegIndex(idx); setToevoegenTab('secties'); setToevoegenOpen(true); }}
            onVerplaatsSectie={(sId, dir) => commitDoc((p) => ({
              ...p,
              paginas: p.paginas.map((pg) => (pg.id === actiefPagina.id ? { ...pg, secties: verplaatsSectie(pg.secties, sId, dir) } : pg)),
            }))}
            onDupliceerSectie={(sId) => commitDoc((p) => ({
              ...p,
              paginas: p.paginas.map((pg) => (pg.id === actiefPagina.id ? { ...pg, secties: dupliceerSectie(pg.secties, sId).secties } : pg)),
            }))}
            onVerwijderSectie={(sId) => {
              if (actiefPagina.secties.length <= 1) return;
              commitDoc((p) => ({
                ...p,
                paginas: p.paginas.map((pg) => (pg.id === actiefPagina.id ? { ...pg, secties: verwijderSectie(pg.secties, sId) } : pg)),
              }));
              if (geselecteerdSectieId === sId) setSelectie({ sectieId: null, elementIds: [], primairElementId: null });
            }}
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
              setSelectie((s) => ({ ...s, elementIds: s.elementIds.filter((id) => id !== eId), primairElementId: null }));
            }}
            onGroepeer={groepeerSelectie}
            onDegroepeer={degroepeerSelectie}
            onUitlijnen={uitlijnenSelectie}
            onKopieerElement={(eId) => {
              const gev = zoekElement(actiefPagina.secties, eId);
              if (gev) setKlembordElement(kloonElementMetNieuwId(gev.element));
            }}
            onKnipElement={(eId) => {
              const gev = zoekElement(actiefPagina.secties, eId);
              if (!gev) return;
              setKlembordElement(kloonElementMetNieuwId(gev.element));
              commitDoc((p) => ({
                ...p,
                paginas: p.paginas.map((pg) => (pg.id === actiefPagina.id ? { ...pg, secties: verwijderElement(pg.secties, eId) } : pg)),
              }));
            }}
            onPlakElement={(sId) => {
              if (!klembordElement) return;
              const kopie = kloonElementMetNieuwId(klembordElement);
              commitDoc((p) => ({
                ...p,
                paginas: p.paginas.map((pg) => (pg.id === actiefPagina.id ? { ...pg, secties: voegElementToeAanSectie(pg.secties, sId, kopie) } : pg)),
              }));
              setSelectie({ sectieId: sId, elementIds: [kopie.id], primairElementId: kopie.id });
            }}
            onKopieerStijl={(eId) => {
              const gev = zoekElement(actiefPagina.secties, eId);
              if (gev) setStijlKopie({ ...gev.element.stijl });
            }}
            onPlakStijl={(eId) => {
              if (stijlKopie) updateElement(eId, { stijlPatch: stijlKopie });
            }}
            onOpenAiVoorSelectie={(sId, eId) => {
              setSelectie({ sectieId: sId, elementIds: eId ? [eId] : [], primairElementId: eId ?? null });
              setAiOpen(true);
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
            selectieIds={selectie.elementIds}
            merkSysteem={merkSysteem}
            onUpdateSectie={(patch) => geselecteerdSectie && updateSectie(geselecteerdSectie.id, patch)}
            onUpdateElement={(patch) => geselecteerdElement && updateElement(geselecteerdElement.id, patch)}
            onUpdatePagina={updatePagina}
            onAutoStack={autoStackSectie}
            onGroepeer={groepeerSelectie}
            onDegroepeer={degroepeerSelectie}
            onUitlijnen={uitlijnenSelectie}
            onSluiten={() => setInspecteurOpen(false)}
          />
        )}

        {studioPaneel === 'merk' && !voorbeeldModus && (
          <BouwerMerkPaneel
            taal={taal}
            doc={doc}
            onUpdateDocument={(nieuwDoc) => commitDoc(() => nieuwDoc, 'site', { label: 'Merk bijgewerkt' })}
            onSluiten={() => setStudioPaneel(null)}
          />
        )}

        {studioPaneel && studioPaneel !== 'merk' && !voorbeeldModus && actiefPagina && (
          <aside className='sb-studio-paneel-lade' aria-label={uk ? 'Панель конструктора' : 'Studiopaneel'}>
            <div className='sb-studio-paneel-kop'>
              <strong>
                {studioPaneel === 'cms' ? 'CMS'
                  : studioPaneel === 'blog' ? (uk ? 'Блог і статті' : 'Blog & artikelen')
                    : studioPaneel === 'formulieren' ? (uk ? 'Форми v4 та заявки' : 'Formulieren v4')
                      : studioPaneel === 'automatisering' ? (uk ? 'Автоматизації (DAG)' : 'Automatiseringen (DAG)')
                        : studioPaneel === 'aanbod' ? (uk ? 'Вітрина товарів і послуг' : 'Aanbodkaarten')
                          : studioPaneel === 'media' ? (uk ? 'Медіатека та Фотостудія' : 'Mediabibliotheek & Fotostudio')
                            : studioPaneel === 'seo' ? (uk ? 'SEO · GEO · Аналітика · DSAR' : 'SEO · GEO · Statistieken · DSAR')
                              : studioPaneel === 'talen' ? (uk ? 'Мови та Імпорт' : 'Talen & Import')
                                : studioPaneel === 'hulp' ? (uk ? 'Міні-довідка та звернення' : 'Minihulp & aanvragen')
                                  : 'Lightbox · SVG · Анімації'}
              </strong>
              <button type='button' className='sb-icon-btn' onClick={() => setStudioPaneel(null)}><X size={15} /></button>
            </div>
            <div className='sb-studio-paneel-inhoud'>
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
              {studioPaneel === 'blog' && (
                <BouwerBlogPaneel
                  taal={taal}
                  tabContext={tabContext}
                  siteId={doc.site.id}
                  siteSlug={doc.site.slug}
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
              {studioPaneel === 'automatisering' && (
                <BouwerAutomatiseringPaneel
                  siteId={doc.site.id}
                  taal={taal}
                  tabContext={tabContext === 'desktop' ? 'desktop' : 'web'}
                  onStatus={(tekst) => setStatusMelding(tekst)}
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
                  prullenbakItems={mediaPrullenbak}
                  mappen={mediaMappen}
                  totaalBytes={mediaTotaalBytes}
                  maxBytes={mediaMaxBytes}
                  maxAantal={mediaMaxAantal}
                  bezig={mediaBezig}
                  onUploaden={async (invoer) => {
                    setMediaBezig(true);
                    try {
                      await siteBouwerKlant.mediaUploaden(tabContext, invoer);
                      await herlaadMedia();
                      setStatusMelding(uk ? 'Файл завантажено в медіатеку.' : 'Bestand geüpload.');
                    } catch (err) {
                      setStatusMelding(err instanceof Error ? err.message : String(err));
                    } finally {
                      setMediaBezig(false);
                    }
                  }}
                  onVerwijderen={async (mediaId, definitief) => {
                    try {
                      await siteBouwerKlant.mediaVerwijderen(tabContext, doc.site.id, mediaId, Boolean(definitief));
                      await herlaadMedia();
                    } catch (err) {
                      setStatusMelding(err instanceof Error ? err.message : String(err));
                    }
                  }}
                  onHerstellen={async (mediaId) => {
                    await siteBouwerKlant.mediaHerstellen(tabContext, doc.site.id, mediaId);
                    await herlaadMedia();
                  }}
                  onLaadPrullenbak={async () => {
                    const res = await siteBouwerKlant.mediaLijst(tabContext, doc.site.id, { prullenbak: true });
                    if (res.ok) setMediaPrullenbak(res.items as unknown as MediaCatalogusItem[]);
                  }}
                  onMaakMap={async (naam, bovenMapId) => {
                    await siteBouwerKlant.mediaMappenMaken(tabContext, doc.site.id, naam, bovenMapId ?? null);
                    await herlaadMedia();
                  }}
                  onVerwijderMap={async (mapId) => {
                    await siteBouwerKlant.mediaMappenVerwijderen(tabContext, doc.site.id, mapId);
                    await herlaadMedia();
                  }}
                  onVerplaatsNaarMap={async (mediaId, mapId) => {
                    await siteBouwerKlant.mediaVerplaats(tabContext, doc.site.id, mediaId, mapId);
                    await herlaadMedia();
                  }}
                  onStudioOpslaan={async (invoer) => {
                    await siteBouwerKlant.mediaStudioOpslaan(tabContext, { siteId: doc.site.id, ...invoer });
                    await herlaadMedia();
                    setStatusMelding(uk ? 'Зміни фотостудії збережено.' : 'Fotostudio-bewerking opgeslagen.');
                  }}
                  onInvoegenAfbeelding={(item) => {
                    const nieuw: SiteElement = {
                      ...maakNieuwElement('afbeelding', taal, doc.site.thema),
                      src: item.dataUri,
                      alt: item.altTekst || item.bestandsnaam,
                      stijl: {
                        ...maakNieuwElement('afbeelding', taal, doc.site.thema).stijl,
                        focalPoint: { x: item.focalX ?? 50, y: item.focalY ?? 50 },
                      },
                    };
                    voegGemaaktElementToe(nieuw);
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
                    voegGemaaktElementToe(nieuw);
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
                  onWijzigMeertalig={(next) => commitDoc((prev) => ({ ...prev, talen: next }), 'site')}
                  onImporteerDocument={async (geimporteerd) => {
                    try {
                      clearSaveTimer();
                      const ant = await siteBouwerKlant.importeerSite(tabContext, geimporteerd);
                      editSeqRef.current += 1;
                      docRef.current = ant.doc;
                      const leegStapel = maakUndoStapel<SiteDocument>(MAX_UNDO_STAPPEN);
                      undoStapelRef.current = leegStapel;
                      setUndoStapel(leegStapel);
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
              setSelectie({ sectieId: sectie.id, elementIds: [], primairElementId: null });
              setWerkbladModalOpen(false);
            }}
            onSluiten={() => setWerkbladModalOpen(false)}
          />
        )}

        {/* Ліва плаваюча кнопка «+ Додати» -> 16 категорій, 15+ розділів, сторінки */}
        {!voorbeeldModus && actiefPagina && (
          <div className='sb-links-boven'>
            <button
              type='button'
              className='sb-fab-toevoegen'
              onClick={() => setToevoegenOpen((v) => !v)}
            >
              <Plus size={16} /> {uk ? 'Додати' : 'Toevoegen'}
            </button>

            {toevoegenOpen && (
              <BouwerToevoegenPaneel
                taal={taal}
                thema={doc.site.thema}
                paginas={doc.paginas}
                actiefPaginaId={actiefPagina.id}
                actiefTab={toevoegenTab}
                onChangeTab={setToevoegenTab}
                onVoegElementToe={(el) => voegGemaaktElementToe(el)}
                onVoegSectieToe={(sjId) => voegSectieToe(sjId)}
                onSelectPagina={(id) => { setActiefPagId(id); setToevoegenOpen(false); }}
                onNieuwePagina={() => void voegPagina()}
                onVerwijderPagina={async (pagId) => {
                  try {
                    await siteBouwerKlant.verwijderPagina(tabContext, { siteId: doc.site.id, paginaId: pagId });
                    const rest = doc.paginas.filter((x) => x.id !== pagId);
                    setDoc((prev) => ({ ...prev, paginas: rest }));
                    setActiefPagId(rest[0]?.id || '');
                  } catch (err) {
                    setStatusMelding(err instanceof Error ? err.message : String(err));
                  }
                }}
                onSluiten={() => setToevoegenOpen(false)}
              />
            )}
          </div>
        )}

        {/* Нижня ліва рейка: Шари, Сітка (4 режими), Лінійки, Аудит WCAG */}
        {!voorbeeldModus && (
          <div className='sb-links-onder'>
            <button type='button' className={onderPaneel === 'lagen' ? 'is-actief' : ''} onClick={() => setOnderPaneel(onderPaneel === 'lagen' ? null : 'lagen')}>
              <Layers size={14} /> {uk ? 'Шари' : 'Lagen'}
            </button>
            <button
              type='button'
              className={overlayRooster.modus !== 'geen' ? 'is-actief' : ''}
              onClick={() => {
                const volgorde: OverlayRoosterInstelling['modus'][] = ['geen', 'kolommen', 'blokken', 'stippen'];
                const idx = volgorde.indexOf(overlayRooster.modus);
                const volgende: OverlayRoosterInstelling = { ...overlayRooster, modus: volgorde[(idx + 1) % volgorde.length] };
                setOverlayRooster(volgende);
                updatePagina({ overlayRooster: volgende });
              }}
            >
              <Columns3 size={14} /> {uk ? 'Сітка' : 'Raster'} ({overlayRooster.modus})
            </button>
            <button type='button' className={toonLinealen ? 'is-actief' : ''} onClick={() => setToonLinealen((v) => !v)}>
              <Ruler size={14} /> {uk ? 'Лінійки' : 'Linialen'}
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
                      className={`sb-lagen-rij ${geselecteerdSectieId === s.id && !geselecteerdElementId ? 'is-actief' : ''} ${hoverLaagId === s.id ? 'is-hover' : ''}`}
                      onMouseEnter={() => setHoverLaagId(s.id)}
                      onMouseLeave={() => setHoverLaagId(null)}
                      onClick={() => setSelectie({ sectieId: s.id, elementIds: [], primairElementId: null })}
                    >
                      <span>{s.naam}</span>
                      {s.isMaster && <em className='sb-master-pil'>Master</em>}
                    </button>
                    {s.kinderen.map((el) => (
                      <div key={el.id}>
                        <button
                          type='button'
                          className={`sb-lagen-rij is-kind ${geselecteerdElementId === el.id ? 'is-actief' : ''} ${hoverLaagId === el.id ? 'is-hover' : ''}`}
                          onMouseEnter={() => setHoverLaagId(el.id)}
                          onMouseLeave={() => setHoverLaagId(null)}
                          onClick={() => setSelectie({ sectieId: s.id, elementIds: [el.id], primairElementId: el.id })}
                        >
                          <span>{el.tekst?.slice(0, 28) || el.naam || el.soort}</span>
                          <small>{el.variantSoort || el.soort}</small>
                        </button>
                        {(el.kinderen ?? []).map((kind) => (
                          <button
                            key={kind.id}
                            type='button'
                            className={`sb-lagen-rij is-kind is-kleinkind ${geselecteerdElementId === kind.id ? 'is-actief' : ''}`}
                            onClick={() => setSelectie({ sectieId: s.id, elementIds: [kind.id], primairElementId: kind.id })}
                          >
                            <span>↳ {kind.tekst?.slice(0, 24) || kind.naam || kind.soort}</span>
                            <small>{kind.variantSoort || kind.soort}</small>
                          </button>
                        ))}
                      </div>
                    ))}
                  </div>
                ))}
                {geselecteerdElement && geselecteerdElement.variantSoort && (
                  <div className='sb-widget-live-preview'>
                    <small>{uk ? 'Живий віджет' : 'Live widget'}</small>
                    <BouwerKaartRenderer element={geselecteerdElement} taal={taal} thema={doc.site.thema} paginas={doc.paginas} />
                  </div>
                )}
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
                      <div
                        key={b.id}
                        className={`sb-audit-item is-${b.ernst}`}
                        onClick={() => setSelectie({
                          sectieId: b.sectieId ?? geselecteerdSectieId,
                          elementIds: b.doelId ? [b.doelId] : [],
                          primairElementId: b.doelId ?? null,
                        })}
                      >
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
                          editSeqRef.current += 1;
                          docRef.current = hersteld.doc;
                          const leegStapel = maakUndoStapel<SiteDocument>(MAX_UNDO_STAPPEN);
                          undoStapelRef.current = leegStapel;
                          setUndoStapel(leegStapel);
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

        {/* Права нижня кнопка та ШІ-асистент класу Aria */}
        {!voorbeeldModus && actiefPagina && (
          <>
            <button type='button' className='sb-fab-ai' onClick={() => setAiOpen((v) => !v)}>
              <Sparkles size={16} /> {uk ? 'ШІ Aria' : 'AI Aria'}
            </button>

            {aiOpen && (
              <BouwerAiAssistentPaneel
                taal={taal}
                tabContext={tabContext}
                doc={aiPreviewTx ? aiPreviewTx.voor : doc}
                actiefPagina={actiefPagina}
                geselecteerdSectieId={geselecteerdSectieId}
                geselecteerdElementId={geselecteerdElementId}
                focusContext={studioPaneel === 'cms' ? 'cms' : studioPaneel === 'seo' ? 'seo' : null}
                onPreviewTransactie={(tx) => {
                  setAiPreviewTx(tx);
                  docRef.current = tx.na;
                  setDoc(tx.na);
                }}
                onToepassenTransactie={(tx) => {
                  const res = commitAiTransactieNaarUndo(undoStapelRef.current, tx);
                  if (res.ok) {
                    undoStapelRef.current = res.stapel;
                    setUndoStapel(res.stapel);
                    docRef.current = res.doc;
                    setDoc(res.doc);
                    setAiPreviewTx(null);
                    void bewaarNu(res.doc, 'alles');
                  }
                }}
                onAnnulerenPreview={() => {
                  if (aiPreviewTx) {
                    docRef.current = aiPreviewTx.voor;
                    setDoc(aiPreviewTx.voor);
                    setAiPreviewTx(null);
                  }
                }}
                onSluiten={() => setAiOpen(false)}
              />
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
