// SITEBOUWER-011 — повноекранна студія Wix Harmony:
// 2-рядна верхня панель (брейкпоінти 1280/768/390, масштаб 50–125%, Undo/Redo, Перегляд, ZIP, Опублікувати + контекстна підпанель),
// 48px вертикальна ліва рейка інструментів, 1 шухляда з єдиним [×], закріплена права колонка Інспектора / ШІ (340px),
// синхронізація наскрізних шапки/футера, збереження стану ?sb_voorbeeld=1&sb_pad=... та передача blogBerichten/Фотостудії.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { api } from '../platform/client';
import { useBlijvendeStaat } from '../platform/werkstaat-opslag';
import {
  ArrowLeft, Check, ClipboardList, Cloud, Code2, Database, Download, Eye, FileText, Globe, HelpCircle, History,
  Image as ImageIcon, Languages, Layers, Monitor, Palette, PanelRightClose, PanelRightOpen, Plus, Redo2, Rocket, Save,
  Search, ShieldCheck, SlidersHorizontal, Smartphone, Sparkles, Tablet, Tag, Trash2, Undo2, Wand2, Workflow, X,
} from 'lucide-react';
import BouwerAanbodPaneel from './BouwerAanbodPaneel';
import BouwerActieBalk from './BouwerActieBalk';
import BouwerAnimatieEnLightboxPaneel from './BouwerAnimatieEnLightboxPaneel';
import BouwerAutomatiseringenEnAiPaneel, { type AriaAiVoorstelResultaat } from './BouwerAutomatiseringenEnAiPaneel';
import BouwerCanvas from './BouwerCanvas';
import BouwerCmsPaneel from './BouwerCmsPaneel';
import BouwerElementenCatalogus, { maakElementUitCatalogus, type CatalogusSleepPayload } from './BouwerElementenCatalogus';
import BouwerFormulierenPaneel from './BouwerFormulierenPaneel';
import BouwerHulpPaneel from './BouwerHulpPaneel';
import BouwerInspecteur from './BouwerInspecteur';
import BouwerMediaPaneel, { type MediaCatalogusItem, type MediaVoorraadPreset } from './BouwerMediaPaneel';
import BouwerMeertaligEnImportPaneel from './BouwerMeertaligEnImportPaneel';
import BouwerMerkPaneel from './BouwerMerkPaneel';
import type { OverlegRasterMoment, OverlegRasterSoort } from './BouwerOverlegLaag';
import BouwerSeoDomeinPaneel from './BouwerSeoDomeinPaneel';
import BouwerWerkbladEnSkillsModal from './BouwerWerkbladEnVaardighedenVenster';
import { siteBouwerKlant } from './sitebouwer-client';
import { useVlag } from '../functievlag-lezen';
import { formatteerAanbodPrijs, SITEBOUWER_AANBOD_VLAG, type AanbodKaartItem } from '../../shared/sitebouwer-aanbod-model';
import { controleerPaginaKwaliteit, herstelPaginaAutomatisch } from '../../shared/sitebouwer-audit';
import type { SiteAutomatisering } from '../../shared/sitebouwer-automatiseringen';
import type { BlogBericht } from '../../shared/sitebouwer-blog-en-formulieren-v2';
import type { SiteBundelMediaInvoer, UitgepakteSiteBundel } from '../../shared/sitebouwer-bundel';
import { maakSiteZip } from '../../shared/sitebouwer-compiler';
import type { CmsCollectie, CmsItem, CmsRepeaterBinding, SiteFormulierSchema } from '../../shared/sitebouwer-cms';
import { berekenSeoGereedheidScore, normaliseerFotoBewerkingSpec } from '../../shared/sitebouwer-fotostudio-en-geo';
import { ELEMENT_CATALOGUS_ITEMS, type ElementCatalogusItem } from '../../shared/sitebouwer-maskers-en-catalogus';
import { genereerSeoOptimalisatieVoorstellen, type RedirectRegel } from '../../shared/sitebouwer-seo';
import { APPARAAT_BREEDTES, berekenAutoStapelVoorApparaat } from '../../shared/sitebouwer-rooster';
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
  synchroniseerGlobaleSecties,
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

export default function BouwerStudio({ taal, tabContext, startDoc, startRevisies, onTerug }: BouwerStudioProps) {
  const uk = taal === 'uk';
  const [doc, setDoc] = useState<SiteDocument>(startDoc);
  const [revisies, setRevisies] = useState<SiteRevisieInfo[]>(startRevisies);
  const [actiefPagId, setActiefPagId] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const pad = new URLSearchParams(window.location.search).get('sb_pad');
      const hit = pad ? startDoc.paginas.find((p) => p.pad === pad) : undefined;
      if (hit) return hit.id;
    }
    return startDoc.paginas[0]?.id || '';
  });
  const [opgeslagenApparaat, setOpgeslagenApparaat] = useBlijvendeStaat<string>('sitebouwer.apparaat', 'computer');
  const apparaat: BouwerApparaat = opgeslagenApparaat === 'tablet' || opgeslagenApparaat === 'telefoon' ? opgeslagenApparaat : 'computer';
  const setApparaat = useCallback((v: BouwerApparaat | ((oud: BouwerApparaat) => BouwerApparaat)) => {
    setOpgeslagenApparaat((oud) => {
      const basis: BouwerApparaat = oud === 'tablet' || oud === 'telefoon' ? oud : 'computer';
      return typeof v === 'function' ? v(basis) : v;
    });
  }, [setOpgeslagenApparaat]);
  const [zoomPct, setZoomPct] = useBlijvendeStaat<number>('sitebouwer.zoomPct', 100);
  const [toonLeidraden] = useState(false);
  const [voorbeeldModus, setVoorbeeldModus] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('sb_voorbeeld') === '1';
  });

  const [geselecteerdSectieId, setGeselecteerdSectieId] = useState<string | null>(startDoc.paginas[0]?.secties[0]?.id ?? null);
  const [geselecteerdElementId, setGeselecteerdElementId] = useState<string | null>(null);
  const [geselecteerdeElementIds, setGeselecteerdeElementIds] = useState<string[]>([]);
  const [inlineEditId, setInlineEditId] = useState<string | null>(null);
  const [rechterTab, setRechterTab] = useState<'inspecteur' | 'ai' | null>(() => (
    typeof window !== 'undefined' && window.innerWidth < 820 ? null : 'inspecteur'
  ));
  const inspecteurOpen = rechterTab === 'inspecteur';
  const aiOpen = rechterTab === 'ai';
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
  const vorigSmalRef = useRef(smalScherm);
  useEffect(() => {
    if (smalScherm && !vorigSmalRef.current) {
      setRechterTab(null);
    } else if (!smalScherm && vorigSmalRef.current) {
      setRechterTab((huidig) => huidig ?? 'inspecteur');
    }
    vorigSmalRef.current = smalScherm;
  }, [smalScherm]);

  // Плаваючі панелі (Wix Harmony)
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
  const [mediaMappen, setMediaMappen] = useState<string[]>(['/', '/held', '/blog', '/producten']);
  const [mediaTotaalBytes, setMediaTotaalBytes] = useState<number>(0);
  const [mediaBezig, setMediaBezig] = useState(false);

  // ШІ-помічник на льоту з прев’ю (docked права колонка)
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
  const bewaarInVluchtRef = useRef<Promise<SiteDocument | null> | null>(null);
  const wachtendAlleenRef = useRef<'pagina' | 'site' | 'alles' | null>(null);
  const opgeslagenSectiesSnapshotRef = useRef<Map<string, string>>(
    new Map(startDoc.paginas.map((p) => [p.id, JSON.stringify(p.secties)])),
  );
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

  // Збереження режиму Перегляду та активної сторінки у URL (?sb_voorbeeld=1&sb_pad=...) при оновленні F5
  useEffect(() => {
    if (typeof window === 'undefined' || !actiefPagina) return;
    const url = new URL(window.location.href);
    url.searchParams.set('sb_site', doc.site.id);
    if (voorbeeldModus) url.searchParams.set('sb_voorbeeld', '1');
    else url.searchParams.delete('sb_voorbeeld');
    if (actiefPagina.pad) url.searchParams.set('sb_pad', actiefPagina.pad);
    window.history.replaceState(null, '', url.toString());
  }, [doc.site.id, voorbeeldModus, actiefPagina]);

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
        if (Array.isArray(mediaRes.mappen) && mediaRes.mappen.length > 0) {
          setMediaMappen(mediaRes.mappen);
        }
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

  const bewaarNu = useCallback(async (_huidigDoc: SiteDocument, alleen: 'pagina' | 'site' | 'alles' = 'pagina'): Promise<SiteDocument | null> => {
    clearSaveTimer();
    if (bewaarInVluchtRef.current) {
      wachtendAlleenRef.current = wachtendAlleenRef.current && wachtendAlleenRef.current !== alleen
        ? 'alles'
        : alleen;
      return bewaarInVluchtRef.current;
    }

    const voerUit = async (): Promise<SiteDocument | null> => {
      let modus: 'pagina' | 'site' | 'alles' | null = alleen;
      let laatsteDoc: SiteDocument | null = null;

      while (modus !== null) {
        const nuModus = modus;
        modus = null;
        const seqAtSend = editSeqRef.current;
        setBewaarStatus('bezig');
        try {
          let nextDoc = docRef.current;
          if (nuModus === 'site' || nuModus === 'alles') {
            const ms = await siteBouwerKlant.bewaarSiteMeta(tabContext, {
              siteId: nextDoc.site.id,
              verwachteVersie: nextDoc.site.versie,
              titel: nextDoc.site.titel,
              beschrijving: nextDoc.site.beschrijving,
              thema: nextDoc.site.thema,
              merkSysteem: nextDoc.site.merkSysteem,
              talen: nextDoc.talen,
            });
            nextDoc = { ...nextDoc, site: ms.site };
          }
          if (nuModus === 'pagina' || nuModus === 'alles') {
            const pagIdNu = actiefPagIdRef.current;
            const actief = nextDoc.paginas.find((p) => p.id === pagIdNu) ?? nextDoc.paginas[0];
            const teBewaren = nextDoc.paginas.filter((p) => {
              if (actief && p.id === actief.id) return true;
              return opgeslagenSectiesSnapshotRef.current.get(p.id) !== JSON.stringify(p.secties);
            });
            for (const pag of teBewaren) {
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
              opgeslagenSectiesSnapshotRef.current.set(mp.pagina.id, JSON.stringify(mp.pagina.secties));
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
            wachtendAlleenRef.current = 'alles';
          }
          laatsteDoc = docRef.current;
        } catch (err) {
          wachtendAlleenRef.current = null;
          setBewaarStatus('fout');
          const msg = err instanceof Error ? err.message : String(err);
          setStatusMelding(msg.includes('409') || msg.includes('VEROUDERD')
            ? (uk ? 'Сторінку змінено в іншому сеансі — оновіть студію перед повторним збереженням.' : 'Pagina elders gewijzigd — herlaad de studio.')
            : msg);
          return null;
        }

        if (wachtendAlleenRef.current !== null) {
          modus = wachtendAlleenRef.current;
          wachtendAlleenRef.current = null;
        }
      }
      return laatsteDoc;
    };

    const p = voerUit().finally(() => {
      if (bewaarInVluchtRef.current === p) {
        bewaarInVluchtRef.current = null;
      }
    });
    bewaarInVluchtRef.current = p;
    return p;
  }, [clearSaveTimer, tabContext, uk]);

  const syncTxStand = useCallback(() => {
    setTxStand({
      undoAantal: txGeschiedenisRef.current.aantalUndo(),
      redoAantal: txGeschiedenisRef.current.aantalRedo(),
    });
  }, []);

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

  const commitDoc = useCallback((
    updater: (prev: SiteDocument) => SiteDocument,
    meta: 'pagina' | 'site' | 'alles' = 'pagina',
    coalesceSleutel?: string,
  ) => {
    const res = txGeschiedenisRef.current.uitvoeren({
      label: meta,
      coalesceSleutel,
      pasToe: (prev) => synchroniseerGlobaleSecties(updater(prev), actiefPagIdRef.current),
    });
    const volgendeStaat = behoudLiveVersies(res.staat, docRef.current);
    editSeqRef.current += 1;
    docRef.current = volgendeStaat;
    setDoc(volgendeStaat);
    syncTxStand();
    setBewaarStatus('concept');
    clearSaveTimer();
    saveTimerRef.current = window.setTimeout(() => {
      void bewaarNu(docRef.current, meta);
    }, 650);
  }, [bewaarNu, clearSaveTimer, syncTxStand]);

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
        void bewaarNu(docRef.current, 'alles');
      } else if (e.key === 'Escape') {
        setGeselecteerdElementId(null);
        setToevoegenTab(null);
        setStudioPaneel(null);
        setOnderPaneel(null);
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
    setStatusMelding(uk ? `Динамічний список «${binding.collectieSleutel}» додано на полотно.` : `Dynamische datalijst «${binding.collectieSleutel}» geplaatst.`);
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
    setStatusMelding(uk ? `Картку пропозиції «${item.titel}» додано на сторінку.` : `Aanbodkaart «${item.titel}» op pagina geplaatst.`);
  };

  const handleDropCatalogusOpDoek = (
    payload: CatalogusSleepPayload,
    doel: { sectieId: string; containerId?: string; kolomStart?: number; rijStart?: number },
  ) => {
    if (!actiefPagina) return;
    if (payload.kind === 'sectie' && payload.sjabloonId) {
      const nieuwSec = maakSectieVanSjabloon(payload.sjabloonId, taal, doc.site.thema);
      commitDoc((prev) => ({
        ...prev,
        paginas: prev.paginas.map((p) => {
          if (p.id !== actiefPagina.id) return p;
          const idx = p.secties.findIndex((s) => s.id === doel.sectieId);
          const next = [...p.secties];
          next.splice(idx >= 0 ? idx + 1 : next.length, 0, nieuwSec);
          return { ...p, secties: next };
        }),
      }));
      setGeselecteerdSectieId(nieuwSec.id);
      setGeselecteerdElementId(null);
      return;
    }
    if (payload.kind === 'element' && (payload.presetId || payload.soort)) {
      const preset = payload.presetId ? ELEMENT_CATALOGUS_ITEMS.find((it) => it.id === payload.presetId) : undefined;
      const basis = preset
        ? maakElementUitCatalogus(preset, taal, doc.site.thema)
        : maakNieuwElement(payload.soort!, taal, doc.site.thema);
      const nieuw: SiteElement = {
        ...basis,
        stijl: {
          ...basis.stijl,
          ...(doel.kolomStart || doel.rijStart
            ? {
                rooster: {
                  ...(basis.stijl.rooster ?? {}),
                  ...(doel.kolomStart ? { kolomStart: doel.kolomStart } : {}),
                  ...(doel.rijStart ? { rijStart: doel.rijStart } : {}),
                },
              }
            : {}),
        },
      };
      commitDoc((prev) => ({
        ...prev,
        paginas: prev.paginas.map((p) => {
          if (p.id !== actiefPagina.id) return p;
          if (doel.containerId) {
            return {
              ...p,
              secties: wijzigElement(p.secties, doel.containerId, (c) => ({
                ...c,
                kinderen: [...(c.kinderen ?? []), nieuw],
              })),
            };
          }
          return { ...p, secties: voegElementToeAanSectie(p.secties, doel.sectieId, nieuw) };
        }),
      }));
      setGeselecteerdSectieId(doel.sectieId);
      setGeselecteerdElementId(nieuw.id);
      setGeselecteerdeElementIds([nieuw.id]);
    }
  };

  const blogBerichtenVoorCompiler = useMemo(
    () => blogBerichten.map((b) => ({ ...b, gepubliceerdOp: b.gepubliceerdOp ?? undefined })),
    [blogBerichten],
  );

  const exporteerZip = () => {
    const bytes = maakSiteZip(doc, {
      cmsCollecties,
      cmsItems,
      blogBerichten: blogBerichtenVoorCompiler,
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

  const sluitAlleLinkerLades = () => {
    setToevoegenTab(null);
    setStudioPaneel(null);
    setOnderPaneel(null);
  };

  const openLinkerLade = (doel: { toevoegen?: 'elementen' | 'secties' | 'paginas'; paneel?: typeof studioPaneel; onder?: typeof onderPaneel }) => {
    if (doel.toevoegen !== undefined) {
      const nieuw = toevoegenTab === doel.toevoegen ? null : doel.toevoegen;
      setToevoegenTab(nieuw);
      setStudioPaneel(null);
      setOnderPaneel(null);
    } else if (doel.paneel !== undefined) {
      const nieuw = studioPaneel === doel.paneel ? null : doel.paneel;
      setStudioPaneel(nieuw);
      setToevoegenTab(null);
      setOnderPaneel(null);
    } else if (doel.onder !== undefined) {
      const nieuw = onderPaneel === doel.onder ? null : doel.onder;
      setOnderPaneel(nieuw);
      setToevoegenTab(null);
      setStudioPaneel(null);
    }
  };

  const actieveLinkerLadeTitel = useMemo(() => {
    if (toevoegenTab === 'elementen' || toevoegenTab === 'secties') return uk ? 'Додати на сторінку' : 'Toevoegen aan pagina';
    if (toevoegenTab === 'paginas') return uk ? 'Сторінки сайту' : 'Sitepagina’s';
    if (onderPaneel === 'lagen') return uk ? 'Шари сторінки' : 'Paginalagen';
    if (onderPaneel === 'audit') return uk ? `Доступність і швидкість (${kwaliteit?.score ?? 100}/100)` : `Toegankelijkheid & snelheid (${kwaliteit?.score ?? 100}/100)`;
    if (onderPaneel === 'revisies') return uk ? 'Історія ревізій сайту' : 'Revisiegeschiedenis';
    if (studioPaneel === 'merk') return uk ? 'Дизайн-система «Бренд»' : 'Merksysteem & WCAG';
    if (studioPaneel === 'cms') return uk ? 'Колекції та Блог' : 'Collecties & Blog';
    if (studioPaneel === 'formulieren') return uk ? 'Форми та заявки' : 'Formulieren & aanvragen';
    if (studioPaneel === 'aanbod') return uk ? 'Пропозиції та послуги' : 'Aanbodkaarten';
    if (studioPaneel === 'media') return uk ? 'Медіатека та Фотостудія' : 'Media & Fotostudio';
    if (studioPaneel === 'seo') return uk ? 'Пошук, домен і перенаправлення' : 'SEO, domein & 301';
    if (studioPaneel === 'talen') return uk ? 'Мови, експорт та імпорт' : 'Talen, export & import';
    if (studioPaneel === 'automatisering') return uk ? 'Автоматизації та ШІ' : 'Automatiseringen & AI';
    if (studioPaneel === 'animatie') return uk ? 'Ефекти, роздільники й спливні вікна' : 'Effecten, verdelers & pop-ups';
    if (studioPaneel === 'hulp') return uk ? 'Довідка та звернення' : 'Hulp & aanvragen';
    return '';
  }, [kwaliteit?.score, onderPaneel, studioPaneel, toevoegenTab, uk]);

  const heeftLinkerLade = Boolean(!voorbeeldModus && actiefPagina && (toevoegenTab || studioPaneel || onderPaneel));

  const studioKnoop = (
    <div className='sb-studio sb-studio-volledig'>
      {/* 1. Компактна дворядкова верхня панель Wix Harmony (<= 88px на ПК) */}
      <header className='sb-bovenbalk'>
        <div className='sb-boven-links'>
          <button type='button' className='sb-btn-ghost' onClick={onTerug}>
            <ArrowLeft size={15} /> <span>{uk ? 'Сайти' : 'Sites'}</span>
          </button>
          <input
            className='sb-titel-invoer'
            aria-label={uk ? 'Назва сайту' : 'Sitenaam'}
            value={doc.site.titel}
            onChange={(e) => commitDoc((prev) => ({ ...prev, site: { ...prev.site, titel: e.target.value } }), 'site')}
          />

          <select
            className='sb-top-pagselect'
            aria-label={uk ? 'Активна сторінка' : 'Actieve pagina'}
            value={actiefPagId}
            onChange={(e) => {
              setActiefPagId(e.target.value);
              setGeselecteerdElementId(null);
              setInlineEditId(null);
            }}
          >
            {doc.paginas.map((p) => (
              <option key={p.id} value={p.id}>{p.titel} ({p.pad})</option>
            ))}
          </select>

          {/* Єдиний перемикач 3 брейкпоінтів: 1280 / 768 / 390 */}
          <div className='sb-top-breekpunten' role='group' aria-label={uk ? 'Перемикач екранів 1280, 768, 390' : 'Breekpunten 1280, 768, 390'}>
            <button
              type='button'
              className={apparaat === 'computer' ? 'is-actief' : ''}
              aria-pressed={apparaat === 'computer'}
              title={uk ? `Комп’ютер (${APPARAAT_BREEDTES.computer} пкс)` : `Computer (${APPARAAT_BREEDTES.computer}px)`}
              onClick={() => setApparaat('computer')}
            >
              <Monitor size={14} /> <span>{APPARAAT_BREEDTES.computer}</span>
            </button>
            <button
              type='button'
              className={apparaat === 'tablet' ? 'is-actief' : ''}
              aria-pressed={apparaat === 'tablet'}
              title={uk ? `Планшет (${APPARAAT_BREEDTES.tablet} пкс)` : `Tablet (${APPARAAT_BREEDTES.tablet}px)`}
              onClick={() => setApparaat('tablet')}
            >
              <Tablet size={14} /> <span>{APPARAAT_BREEDTES.tablet}</span>
            </button>
            <button
              type='button'
              className={apparaat === 'telefoon' ? 'is-actief' : ''}
              aria-pressed={apparaat === 'telefoon'}
              title={uk ? `Телефон (${APPARAAT_BREEDTES.telefoon} пкс)` : `Telefoon (${APPARAAT_BREEDTES.telefoon}px)`}
              onClick={() => setApparaat('telefoon')}
            >
              <Smartphone size={14} /> <span>{APPARAAT_BREEDTES.telefoon}</span>
            </button>
          </div>
        </div>

        <div className='sb-boven-rechts'>
          <button
            type='button'
            className='sb-seo-a11y-badge'
            title={uk ? 'Показники пошуку та доступності' : 'SEO- en toegankelijkheidsscore'}
            onClick={() => openLinkerLade({ paneel: 'seo' })}
          >
            <Search size={13} />
            <span>{uk ? `Пошук ${seoScorePct}%` : `SEO ${seoScorePct}%`}</span>
            <em>{uk ? `Дост. ${kwaliteit?.score ?? 100}%` : `A11y ${kwaliteit?.score ?? 100}%`}</em>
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
            <option value={125}>125%</option>
          </select>

          <button type='button' className='sb-icon-btn' aria-label={uk ? 'Скасувати' : 'Ongedaan maken'} disabled={txStand.undoAantal === 0} title='Ctrl+Z' onClick={undo}><Undo2 size={15} /></button>
          <button type='button' className='sb-icon-btn' aria-label={uk ? 'Повторити' : 'Opnieuw'} disabled={txStand.redoAantal === 0} title='Ctrl+Y' onClick={redo}><Redo2 size={15} /></button>

          <button type='button' className='sb-btn-ghost' onClick={() => void bewaarNu(docRef.current, 'alles')} title='Ctrl+S'>
            <Cloud size={15} />
            <span>
              {bewaarStatus === 'bezig' ? (uk ? 'Зберігаю…' : 'Opslaan…')
                : bewaarStatus === 'fout' ? (uk ? 'Помилка' : 'Fout')
                  : bewaarStatus === 'concept' ? (uk ? 'Зберегти' : 'Bewaren')
                    : (uk ? 'Збережено' : 'Opgeslagen')}
            </span>
          </button>

          <button
            type='button'
            className={`sb-btn-ghost ${voorbeeldModus ? 'is-actief' : ''}`}
            onClick={() => { setVoorbeeldModus((v) => !v); setInlineEditId(null); }}
          >
            <Eye size={15} /> {voorbeeldModus ? (uk ? 'До редактора' : 'Bewerken') : (uk ? 'Перегляд' : 'Voorbeeld')}
          </button>

          <button type='button' className='sb-btn-ghost' onClick={exporteerZip} title={uk ? 'Експорт ZIP' : 'ZIP exporteren'}>
            <Download size={15} /> <span>{uk ? 'Експорт ZIP' : 'ZIP'}</span>
          </button>

          <button type='button' className='sb-btn-pub' onClick={() => void publiceerNu()}>
            <Rocket size={15} /> {uk ? 'Опублікувати' : 'Publiceren'}
          </button>

          {!voorbeeldModus && !rechterTab && (
            <button
              type='button'
              className='sb-icon-btn'
              aria-label={uk ? 'Відкрити праву панель інспектора' : 'Rechterpaneel openen'}
              title={uk ? 'Інспектор / ШІ' : 'Inspecteur / AI'}
              onClick={() => setRechterTab('inspecteur')}
            >
              <PanelRightOpen size={15} />
            </button>
          )}
        </div>
      </header>

      {/* Ряд 2 верхньої панелі: контекстні швидкі дії, сітка перекриття та лінійки */}
      {!voorbeeldModus && (
        <div className='sb-top-row2'>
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
                setRechterTab('ai');
                setAiOpdracht(tekst);
                void vraagAiVoorstel(tekst);
              } else {
                openLinkerLade({ paneel: 'automatisering' });
              }
            }}
            onKopieerStijl={() => geselecteerdElement && setStijlKopie(kopieerElementStijlSnapshot(geselecteerdElement))}
            onPlakStijl={() => geselecteerdElement && stijlKopie && updateElement(geselecteerdElement.id, { stijl: plakElementStijlSnapshot(geselecteerdElement, stijlKopie).stijl })}
            onOpenVolledigeInspecteur={() => setRechterTab('inspecteur')}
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
              if (lade === 'inspecteur') setRechterTab((cur) => (cur === 'inspecteur' ? null : 'inspecteur'));
              if (lade === 'lagen') openLinkerLade({ onder: 'lagen' });
              if (lade === 'toevoegen') openLinkerLade({ toevoegen: 'elementen' });
            }}
          />
        </div>
      )}

      {/* 3. Основна робоча площина: 48px ліва рейка + шухляда + центральне полотно + закріплена права колонка */}
      <div className='sb-studio-lichaam'>
        {!voorbeeldModus && (
          <nav className='sb-linker-rail' aria-label={uk ? 'Інструменти студії' : 'Studiogereedschappen'}>
            <button
              type='button'
              className={`sb-rail-knop is-primair ${toevoegenTab === 'elementen' || toevoegenTab === 'secties' ? 'is-actief' : ''}`}
              title={uk ? 'Додати елементи та розділи' : 'Elementen en secties toevoegen'}
              aria-label={uk ? 'Додати' : 'Toevoegen'}
              aria-pressed={toevoegenTab === 'elementen' || toevoegenTab === 'secties'}
              onClick={() => openLinkerLade({ toevoegen: 'elementen' })}
            >
              <Plus size={18} />
            </button>
            <button
              type='button'
              className={`sb-rail-knop ${onderPaneel === 'lagen' ? 'is-actief' : ''}`}
              title={uk ? 'Шари сторінки' : 'Paginalagen'}
              aria-label={uk ? 'Шари' : 'Lagen'}
              aria-pressed={onderPaneel === 'lagen'}
              onClick={() => openLinkerLade({ onder: 'lagen' })}
            >
              <Layers size={17} />
            </button>
            <button
              type='button'
              className={`sb-rail-knop ${toevoegenTab === 'paginas' ? 'is-actief' : ''}`}
              title={uk ? 'Сторінки сайту' : 'Sitepagina’s'}
              aria-label={uk ? 'Сторінки' : 'Pagina’s'}
              aria-pressed={toevoegenTab === 'paginas'}
              onClick={() => openLinkerLade({ toevoegen: 'paginas' })}
            >
              <FileText size={17} />
            </button>
            <button
              type='button'
              className={`sb-rail-knop ${studioPaneel === 'merk' ? 'is-actief' : ''}`}
              title={uk ? 'Бренд і палітра' : 'Merk en kleurenpalet'}
              aria-label={uk ? 'Бренд' : 'Merk'}
              aria-pressed={studioPaneel === 'merk'}
              onClick={() => openLinkerLade({ paneel: 'merk' })}
            >
              <Palette size={17} />
            </button>
            <button
              type='button'
              className={`sb-rail-knop ${studioPaneel === 'cms' ? 'is-actief' : ''}`}
              title={uk ? 'Колекції та Блог' : 'Collecties & Blog'}
              aria-label={uk ? 'Колекції та Блог' : 'Collecties & Blog'}
              aria-pressed={studioPaneel === 'cms'}
              onClick={() => openLinkerLade({ paneel: 'cms' })}
            >
              <Database size={17} />
            </button>
            <button
              type='button'
              className={`sb-rail-knop ${studioPaneel === 'formulieren' ? 'is-actief' : ''}`}
              title={uk ? 'Форми та заявки' : 'Formulieren'}
              aria-label={uk ? 'Форми' : 'Formulieren'}
              aria-pressed={studioPaneel === 'formulieren'}
              onClick={() => openLinkerLade({ paneel: 'formulieren' })}
            >
              <ClipboardList size={17} />
            </button>
            <button
              type='button'
              className={`sb-rail-knop ${studioPaneel === 'automatisering' ? 'is-actief' : ''}`}
              title={uk ? 'Автоматизації та ШІ' : 'Automatiseringen & AI'}
              aria-label={uk ? 'Автоматизації та ШІ' : 'Automatiseringen & AI'}
              aria-pressed={studioPaneel === 'automatisering'}
              onClick={() => openLinkerLade({ paneel: 'automatisering' })}
            >
              <Workflow size={17} />
            </button>
            <button
              type='button'
              className={`sb-rail-knop ${studioPaneel === 'media' ? 'is-actief' : ''}`}
              title={uk ? 'Медіатека та Фотостудія' : 'Mediabibliotheek & Fotostudio'}
              aria-label={uk ? 'Медіатека' : 'Media'}
              aria-pressed={studioPaneel === 'media'}
              onClick={() => openLinkerLade({ paneel: 'media' })}
            >
              <ImageIcon size={17} />
            </button>
            <button
              type='button'
              className={`sb-rail-knop ${studioPaneel === 'seo' ? 'is-actief' : ''}`}
              title={uk ? 'Пошук і Домен' : 'Zoekmachines & Domein'}
              aria-label={uk ? 'Пошук і Домен' : 'SEO & Domein'}
              aria-pressed={studioPaneel === 'seo'}
              onClick={() => openLinkerLade({ paneel: 'seo' })}
            >
              <Search size={17} />
            </button>
            <button
              type='button'
              className={`sb-rail-knop ${studioPaneel === 'talen' ? 'is-actief' : ''}`}
              title={uk ? 'Мови й Архів' : 'Talen & Archief'}
              aria-label={uk ? 'Мови й Архів' : 'Talen & Archief'}
              aria-pressed={studioPaneel === 'talen'}
              onClick={() => openLinkerLade({ paneel: 'talen' })}
            >
              <Languages size={17} />
            </button>
            {aanbodAan && (
              <button
                type='button'
                className={`sb-rail-knop ${studioPaneel === 'aanbod' ? 'is-actief' : ''}`}
                title={uk ? 'Пропозиції' : 'Aanbod'}
                aria-label={uk ? 'Пропозиції' : 'Aanbod'}
                aria-pressed={studioPaneel === 'aanbod'}
                onClick={() => openLinkerLade({ paneel: 'aanbod' })}
              >
                <Tag size={17} />
              </button>
            )}
            <button
              type='button'
              className={`sb-rail-knop ${studioPaneel === 'animatie' ? 'is-actief' : ''}`}
              title={uk ? 'Ефекти та спливні вікна' : 'Effecten & pop-ups'}
              aria-label={uk ? 'Ефекти та вікна' : 'Effecten'}
              aria-pressed={studioPaneel === 'animatie'}
              onClick={() => openLinkerLade({ paneel: 'animatie' })}
            >
              <Sparkles size={17} />
            </button>
            <button
              type='button'
              className={`sb-rail-knop ${onderPaneel === 'audit' ? 'is-actief' : ''}`}
              title={uk ? `Аудит доступності (${kwaliteit?.score ?? 100})` : `Toegankelijkheidscontrole (${kwaliteit?.score ?? 100})`}
              aria-label={uk ? 'Аудит' : 'Controle'}
              aria-pressed={onderPaneel === 'audit'}
              onClick={() => openLinkerLade({ onder: 'audit' })}
            >
              <ShieldCheck size={17} />
            </button>
            <button
              type='button'
              className={`sb-rail-knop ${onderPaneel === 'revisies' ? 'is-actief' : ''}`}
              title={uk ? 'Історія ревізій' : 'Revisiegeschiedenis'}
              aria-label={uk ? 'Історія' : 'Revisies'}
              aria-pressed={onderPaneel === 'revisies'}
              onClick={() => openLinkerLade({ onder: 'revisies' })}
            >
              <History size={17} />
            </button>
            <button
              type='button'
              className={`sb-rail-knop ${studioPaneel === 'hulp' ? 'is-actief' : ''}`}
              title={uk ? 'Довідка' : 'Hulp'}
              aria-label={uk ? 'Довідка' : 'Hulp'}
              aria-pressed={studioPaneel === 'hulp'}
              onClick={() => openLinkerLade({ paneel: 'hulp' })}
            >
              <HelpCircle size={17} />
            </button>
          </nav>
        )}

        {/* Єдина ліва шухляда інструментів із рівно однією кнопкою [×] */}
        {heeftLinkerLade && actiefPagina && (
          <aside className='sb-studio-paneel-lade' aria-label={actieveLinkerLadeTitel}>
            <div className='sb-studio-paneel-kop'>
              <strong>{actieveLinkerLadeTitel}</strong>
              <button type='button' className='sb-icon-btn' aria-label={uk ? 'Закрити' : 'Sluiten'} onClick={sluitAlleLinkerLades}>
                <X size={15} />
              </button>
            </div>
            <div className='sb-studio-paneel-inhoud'>
              {(toevoegenTab === 'elementen' || toevoegenTab === 'secties') && (
                <BouwerElementenCatalogus
                  taal={taal}
                  thema={doc.site.thema}
                  actiefTab={toevoegenTab === 'secties' ? 'secties' : 'elementen'}
                  onVoegElementToe={voegElementToe}
                  onVoegSectieToe={voegSectieToe}
                />
              )}

              {toevoegenTab === 'paginas' && (
                <div className='sb-pag-lijst'>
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

              {onderPaneel === 'lagen' && (
                <div className='sb-lagen-boom'>
                  {actiefPagina.secties.map((s) => (
                    <div key={s.id} className='sb-lagen-sectie'>
                      <button
                        type='button'
                        className={`sb-lagen-rij ${geselecteerdSectieId === s.id && !geselecteerdElementId ? 'is-actief' : ''}`}
                        onClick={() => { setGeselecteerdSectieId(s.id); setGeselecteerdElementId(null); }}
                      >
                        <span>{s.naam}</span>
                        {(s.isMaster || s.isGlobaal) && <em className='sb-master-pil'>{uk ? 'Наскрізний блок' : 'Globaal blok'}</em>}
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
                    <p className='sb-audit-ok'>{uk ? 'Усі перевірки доступності та структури пройдені чисто.' : 'Alle toegankelijkheids- en structuurcontroles zijn geslaagd.'}</p>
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

              {studioPaneel === 'merk' && (
                <BouwerMerkPaneel
                  taal={taal}
                  doc={doc}
                  onUpdateDoc={(nextDoc) => commitDoc(() => nextDoc, 'alles')}
                />
              )}
              {studioPaneel === 'cms' && (
                <BouwerCmsPaneel
                  taal={taal}
                  tabContext={tabContext}
                  siteId={doc.site.id}
                  thema={doc.site.thema}
                  onPlaatsRepeater={(binding) => plaatsRepeaterOpCanvas(binding)}
                />
              )}
              {studioPaneel === 'formulieren' && (
                <BouwerFormulierenPaneel
                  taal={taal}
                  tabContext={tabContext}
                  siteId={doc.site.id}
                  onPlaatsFormulier={(formulier) => plaatsFormulierOpCanvas(formulier)}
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
                />
              )}
              {studioPaneel === 'media' && (
                <BouwerMediaPaneel
                  taal={taal}
                  siteId={doc.site.id}
                  items={mediaItems}
                  mappen={mediaMappen}
                  totaalBytes={mediaTotaalBytes}
                  bezig={mediaBezig}
                  onMaakMap={async (mapPad) => {
                    const res = await siteBouwerKlant.mediaMapAanmaken(tabContext, doc.site.id, mapPad);
                    if (res.ok && Array.isArray(res.mappen)) {
                      setMediaMappen(res.mappen);
                      return res.mappen;
                    }
                    return undefined;
                  }}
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
                  onWijzigAlt={(mediaId, altTekst) => {
                    setMediaItems((prev) => prev.map((it) => (it.id === mediaId ? { ...it, altTekst } : it)));
                    commitDoc((prev) => ({
                      ...prev,
                      paginas: prev.paginas.map((pg) => ({
                        ...pg,
                        secties: pg.secties.map((sec) => ({
                          ...sec,
                          kinderen: sec.kinderen.map((el) => (el.mediaId === mediaId ? { ...el, alt: altTekst } : el)),
                        })),
                      })),
                    }));
                    const w = window as unknown as { __sbAltTimers?: Record<string, number> };
                    w.__sbAltTimers ??= {};
                    if (w.__sbAltTimers[mediaId]) window.clearTimeout(w.__sbAltTimers[mediaId]);
                    w.__sbAltTimers[mediaId] = window.setTimeout(() => {
                      delete w.__sbAltTimers?.[mediaId];
                      void siteBouwerKlant
                        .mediaBijwerken(tabContext, { siteId: doc.site.id, mediaId, altTekst })
                        .catch((err) => setStatusMelding(err instanceof Error ? err.message : String(err)));
                    }, 450);
                  }}
                  onWerkBij={async (mediaId, patch) => {
                    try {
                      await siteBouwerKlant.mediaBijwerken(tabContext, { siteId: doc.site.id, mediaId, ...patch });
                      if (patch.focalPoint || patch.bewerkingen || patch.altTekst !== undefined) {
                        commitDoc((prev) => ({
                          ...prev,
                          paginas: prev.paginas.map((pg) => ({
                            ...pg,
                            secties: pg.secties.map((sec) => ({
                              ...sec,
                              kinderen: sec.kinderen.map((el) => (el.mediaId === mediaId
                                ? {
                                    ...el,
                                    ...(patch.altTekst !== undefined ? { alt: patch.altTekst } : {}),
                                    ...(patch.focalPoint ? { focalPoint: patch.focalPoint } : {}),
                                    ...(patch.bewerkingen ? { fotoBewerkingen: normaliseerFotoBewerkingSpec(patch.bewerkingen) } : {}),
                                    stijl: patch.focalPoint ? { ...el.stijl, maskerFocus: patch.focalPoint } : el.stijl,
                                  }
                                : el)),
                            })),
                          })),
                        }));
                      }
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
                    const basis = maakNieuwElement('afbeelding', taal, doc.site.thema);
                    const isHero = Boolean(/hero|головн|hoofd/i.test(`${item.mapPad || ''} ${item.altTekst || ''}`));
                    const nieuw: SiteElement = {
                      ...basis,
                      src: item.dataUri,
                      mediaId: item.id,
                      alt: item.altTekst || item.bestandsnaam,
                      focalPoint: item.focalPoint,
                      fotoBewerkingen: item.bewerkingen ? normaliseerFotoBewerkingSpec(item.bewerkingen) : undefined,
                      lcpPrioriteit: isHero,
                      stijl: {
                        ...basis.stijl,
                        maskerFocus: item.focalPoint ?? basis.stijl.maskerFocus,
                      },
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
                        aangepasteRobotsTxt: vitrineInstellingen.robotsTxt,
                        aangepasteCode: vitrineInstellingen.aangepasteCode,
                        privacyInstellingen: vitrineInstellingen.privacyInstellingen,
                      }
                      : undefined,
                    media: mediaItems.map((m): SiteBundelMediaInvoer => ({
                      id: m.id,
                      bestandsnaam: m.bestandsnaam,
                      mimeType: m.mimeType,
                      bytes: m.bytes,
                      dataUri: m.dataUri || undefined,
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
                      if (!bundel.doc) return;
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
                      if (bundel.seoGeo && (bundel.seoGeo.aangepasteRobotsTxt || bundel.seoGeo.aangepasteCode || bundel.seoGeo.privacyInstellingen)) {
                        await api.post('/api/owner/sitebouwer/vitrine/instellingen/opslaan', {
                          service: 'hub',
                          tabContext,
                          siteId: nieuweSiteId,
                          aangepasteCode: bundel.seoGeo.aangepasteCode,
                          robotsTxt: bundel.seoGeo.aangepasteRobotsTxt,
                          privacyInstellingen: bundel.seoGeo.privacyInstellingen,
                        }).catch(() => null);
                      }
                      for (const mf of bundel.mediaBestanden || []) {
                        const dataBase64 = uint8NaarBase64(mf.data);
                        if (!dataBase64) continue;
                        await siteBouwerKlant.mediaUploaden(tabContext, {
                          siteId: nieuweSiteId,
                          bestandsnaam: mf.bestandsnaam,
                          dataBase64,
                          altTekst: mf.altTekst,
                          mapPad: mf.mapPad,
                          tags: mf.tags,
                          focalPoint: mf.focalPoint,
                          bewerkingen: mf.bewerkingen ? normaliseerFotoBewerkingSpec(mf.bewerkingen) : undefined,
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
                />
              )}
              {studioPaneel === 'hulp' && (
                <div className='sb-hulp-met-werkblad'>
                  <BouwerHulpPaneel
                    taal={taal}
                    tabContext={tabContext}
                    siteId={doc.site.id}
                  />
                  <div className='sb-hulp-extra-blok'>
                    <button type='button' className='secondary' onClick={() => setWerkbladModalOpen(true)}>
                      <Code2 size={14} /> {uk ? 'Експорт блоку та інструкція для ШІ' : 'Blok exporteren & AI-instructie'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </aside>
        )}

        {/* Центральна зона полотна */}
        <main className='sb-canvas-host'>
          {aiPreview && (
            <div className='sb-ai-preview-baner'>
              <Sparkles size={15} />
              <span>
                <strong>{uk ? 'Живий перегляд ШІ' : 'Live AI-voorbeeld'}</strong> ({aiPreview.bron}): {aiPreview.samenvatting}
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
              <button type='button' className='sb-icon-btn' aria-label={uk ? 'Закрити сповіщення' : 'Melding sluiten'} onClick={() => setStatusMelding(null)}><X size={13} /></button>
            </div>
          )}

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
              onOpenInspecteur={() => setRechterTab('inspecteur')}
              onOpenLagen={() => openLinkerLade({ onder: 'lagen' })}
              cmsCollecties={cmsCollecties}
              cmsItems={cmsItems}
              aanbodItems={aanbodItems}
              blogBerichten={blogBerichtenVoorCompiler}
              onDropCatalogusItem={handleDropCatalogusOpDoek}
              onStartInlineEdit={(id) => setInlineEditId(id)}
              onCommitInlineEdit={(id, tekst) => {
                setInlineEditId(null);
                updateElement(id, { tekst });
              }}
              onSluitInlineEdit={() => setInlineEditId(null)}
              onUpdateElementStijl={(id, patch) => updateElement(id, { stijlPatch: patch })}
              onInsertSectieNa={(idx) => { setInvoegIndex(idx); openLinkerLade({ toevoegen: 'secties' }); }}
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
        </main>

        {/* Закріплена згортана права колонка (Інспектор / ШІ-помічник) з єдиним [×] */}
        {!voorbeeldModus && rechterTab !== null && (
          <aside className='sb-rechter-kolom' aria-label={uk ? 'Інспектор і помічник' : 'Inspecteur en assistent'}>
            <div className='sb-rechter-kop'>
              <div className='sb-rechter-tabs' role='tablist'>
                <button
                  type='button'
                  role='tab'
                  aria-selected={inspecteurOpen}
                  className={inspecteurOpen ? 'is-actief' : ''}
                  onClick={() => setRechterTab('inspecteur')}
                >
                  <SlidersHorizontal size={13} /> {uk ? 'Інспектор' : 'Inspecteur'}
                </button>
                <button
                  type='button'
                  role='tab'
                  aria-selected={aiOpen}
                  className={aiOpen ? 'is-actief' : ''}
                  onClick={() => setRechterTab('ai')}
                >
                  <Sparkles size={13} /> {uk ? 'ШІ-помічник' : 'AI-assistent'}
                </button>
              </div>
              <button
                type='button'
                className='sb-icon-btn'
                aria-label={uk ? 'Згорнути праву панель' : 'Rechterpaneel inklappen'}
                onClick={() => setRechterTab(null)}
              >
                <PanelRightClose size={15} />
              </button>
            </div>

            <div className='sb-rechter-inhoud'>
              {inspecteurOpen && (
                (geselecteerdSectie || geselecteerdElement) ? (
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
                  />
                ) : (
                  <div className='sb-rechter-leeg'>
                    <p>{uk ? 'Оберіть елемент або розділ на полотні для точного налаштування параметрів.' : 'Selecteer een element of sectie op het doek om de eigenschappen aan te passen.'}</p>
                  </div>
                )
              )}

              {aiOpen && (
                <div className='sb-ai-lade-inhoud'>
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
                        <option value='auto'>{uk ? 'Автоматично' : 'Automatisch'}</option>
                        <option value='byok'>{uk ? 'Власний ключ (ШІ)' : 'Eigen sleutel (AI)'}</option>
                        <option value='ollama'>{uk ? 'Локальний рушій' : 'Lokale motor'}</option>
                        <option value='offline'>{uk ? 'Швидкий офлайн-синтез' : 'Offline-synthese'}</option>
                      </select>
                    </label>
                  </div>

                  <div className='sb-ai-chips'>
                    <button type='button' onClick={() => void vraagAiVoorstel(uk ? 'Додай розділ з 3 тарифами' : 'Voeg een tarievensectie toe')}>
                      {uk ? '+ 3 тарифи' : '+ 3 tarieven'}
                    </button>
                    <button type='button' onClick={() => void vraagAiVoorstel(uk ? 'Додай інтерактивний калькулятор вартості' : 'Voeg een interactieve prijscalculator toe')}>
                      {uk ? '+ Калькулятор' : '+ Calculator'}
                    </button>
                    <button type='button' onClick={() => void vraagAiVoorstel(uk ? 'Перемкни на темну студійну палітру' : 'Zet om naar een donker studiothema')}>
                      {uk ? 'Темна тема' : 'Donker thema'}
                    </button>
                  </div>

                  <textarea
                    rows={4}
                    placeholder={uk
                      ? 'Опишіть, що створити чи змінити на сторінці…'
                      : 'Beschrijf wat u wilt aanmaken of wijzigen op de pagina…'}
                    value={aiOpdracht}
                    onChange={(e) => setAiOpdracht(e.target.value)}
                  />

                  <button type='button' className='primary' disabled={aiBezig || !aiOpdracht.trim()} onClick={() => void vraagAiVoorstel()}>
                    <Sparkles size={15} /> {aiBezig ? (uk ? 'Генерую перегляд…' : 'Voorbeeld maken…') : (uk ? 'Показати зміни на місці' : 'Voorbeeld tonen op doek')}
                  </button>

                  <button type='button' className='secondary' onClick={() => setWerkbladModalOpen(true)}>
                    <Code2 size={14} /> {uk ? 'Експорт блоку та ШІ-інструкція' : 'Blok & AI-instructie'}
                  </button>
                </div>
              )}
            </div>
          </aside>
        )}
      </div>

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

  const chromeWortel = typeof document !== 'undefined'
    ? (document.querySelector('main.canonical-chrome') as HTMLElement | null)
    : null;
  return chromeWortel ? createPortal(studioKnoop, chromeWortel) : studioKnoop;
}
