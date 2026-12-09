// SITEBOUWER-001 — повнофункціональна студія в стилі Wix Harmony:
// верхня панель (Бренд сайту, Масштаб, Undo/Redo, Автозбереження, Ревізії, Перегляд, Експорт ZIP, Опублікувати),
// контекстна підпанель дій, полотно, плаваючий док «+ Додати» (Елементи/Розділи/Сторінки), Шари, Аудит WCAG та ШІ-майстер на льоту.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft, Check, Cloud, Columns3, Download, Eye, Globe, History, Layers,
  Palette, Plus, Redo2, Rocket, Save, ShieldCheck, Sparkles, Trash2, Undo2, Wand2, X,
} from 'lucide-react';
import BouwerActieBalk from './BouwerActieBalk';
import BouwerCanvas from './BouwerCanvas';
import BouwerInspecteur from './BouwerInspecteur';
import { siteBouwerKlant } from './sitebouwer-client';
import { controleerPaginaKwaliteit, herstelPaginaAutomatisch } from '../../shared/sitebouwer-audit';
import { maakSiteZip } from '../../shared/sitebouwer-compiler';
import {
  dupliceerElement,
  dupliceerSectie,
  maakId,
  verplaatsSectie,
  verwijderElement,
  verwijderSectie,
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
  SECTIE_SJABLONEN,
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

const ELEMENT_SOORTEN: ReadonlyArray<{ soort: SiteElementSoort; uk: string; nl: string }> = [
  { soort: 'kop', uk: 'Заголовок', nl: 'Koptekst' },
  { soort: 'tekst', uk: 'Текст / Абзац', nl: 'Alinea' },
  { soort: 'knop', uk: 'Кнопка дії', nl: 'Knop' },
  { soort: 'kaart', uk: 'Картка', nl: 'Kaart' },
  { soort: 'afbeelding', uk: 'Зображення', nl: 'Afbeelding' },
  { soort: 'vorm', uk: 'Фігура / Значок', nl: 'Vorm / Label' },
  { soort: 'container', uk: 'Контейнер-група', nl: 'Container' },
  { soort: 'menu', uk: 'Меню навігації', nl: 'Menu' },
  { soort: 'galerij', uk: 'Галерея', nl: 'Galerij' },
  { soort: 'formulier', uk: 'Форма заявки', nl: 'Formulier' },
  { soort: 'widget-zandbak', uk: 'Віджет (пісочниця)', nl: 'Widget (zandbak)' },
];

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
  const [inlineEditId, setInlineEditId] = useState<string | null>(null);
  const [inspecteurOpen, setInspecteurOpen] = useState(false);
  const [stijlKopie, setStijlKopie] = useState<ElementStijl | null>(null);

  // Плаваючі панелі (Wix Harmony)
  const [merkMenuOpen, setMerkMenuOpen] = useState(false);
  const [toevoegenTab, setToevoegenTab] = useState<'elementen' | 'secties' | 'paginas' | null>(null);
  const [zoekElementTerm, setZoekElementTerm] = useState('');
  const [invoegIndex, setInvoegIndex] = useState<number | null>(null);
  const [onderPaneel, setOnderPaneel] = useState<'lagen' | 'audit' | 'revisies' | null>(null);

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

  // Історія Undo / Redo (50 кроків) і збереження
  const [undoStack, setUndoStack] = useState<SiteDocument[]>([]);
  const [redoStack, setRedoStack] = useState<SiteDocument[]>([]);
  const [bewaarStatus, setBewaarStatus] = useState<'opgeslagen' | 'bezig' | 'fout' | 'concept'>('opgeslagen');
  const [statusMelding, setStatusMelding] = useState<string | null>(null);
  const saveTimerRef = useRef<number | null>(null);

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

  const commitDoc = useCallback((updater: (prev: SiteDocument) => SiteDocument, meta: 'pagina' | 'site' = 'pagina') => {
    setDoc((prev) => {
      const next = updater(prev);
      setUndoStack((u) => [...u.slice(-(MAX_GESCHIEDENIS - 1)), prev]);
      setRedoStack([]);
      setBewaarStatus('concept');
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = window.setTimeout(() => {
        void bewaarNu(next, meta);
      }, 650);
      return next;
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const bewaarNu = async (huidigDoc: SiteDocument, alleen: 'pagina' | 'site' | 'alles' = 'pagina') => {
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
        });
        nextDoc = { ...nextDoc, site: ms.site };
      }
      if (alleen === 'pagina' || alleen === 'alles') {
        const pag = nextDoc.paginas.find((p) => p.id === actiefPagId) ?? nextDoc.paginas[0];
        if (pag) {
          const mp = await siteBouwerKlant.bewaarPagina(tabContext, {
            siteId: nextDoc.site.id,
            paginaId: pag.id,
            verwachteVersie: pag.versie,
            titel: pag.titel,
            seo: pag.seo,
            secties: pag.secties,
          });
          nextDoc = { ...nextDoc, paginas: nextDoc.paginas.map((p) => (p.id === mp.pagina.id ? mp.pagina : p)) };
          if (mp.revisie) setRevisies((r) => [mp.revisie!, ...r]);
        }
      }
      setDoc(nextDoc);
      setBewaarStatus('opgeslagen');
    } catch {
      setBewaarStatus('fout');
    }
  };

  const undo = useCallback(() => {
    setUndoStack((u) => {
      if (!u.length) return u;
      const vorig = u[u.length - 1];
      setRedoStack((r) => [doc, ...r.slice(0, MAX_GESCHIEDENIS - 1)]);
      setDoc(vorig);
      setBewaarStatus('concept');
      return u.slice(0, -1);
    });
  }, [doc]);

  const redo = useCallback(() => {
    setRedoStack((r) => {
      if (!r.length) return r;
      const volgend = r[0];
      setUndoStack((u) => [...u.slice(-(MAX_GESCHIEDENIS - 1)), doc]);
      setDoc(volgend);
      setBewaarStatus('concept');
      return r.slice(1);
    });
  }, [doc]);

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

  const voegElementToe = (soort: SiteElementSoort) => {
    const nieuw = maakNieuwElement(soort, taal, doc.site.thema);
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
    setToevoegenTab(null);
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
    } finally {
      setAiBezig(false);
    }
  };

  const bevestigAiPreview = () => {
    if (!aiPreview) return;
    const { origineelPagina, origineelThema, kandidaatPagina, kandidaatThema } = aiPreview;
    setUndoStack((u) => [
      ...u.slice(-(MAX_GESCHIEDENIS - 1)),
      { ...doc, site: { ...doc.site, thema: origineelThema }, paginas: doc.paginas.map((p) => (p.id === origineelPagina.id ? origineelPagina : p)) },
    ]);
    setAiPreview(null);
    setAiOpdracht('');
    const nextDoc = {
      ...doc,
      site: { ...doc.site, thema: kandidaatThema },
      paginas: doc.paginas.map((p) => (p.id === kandidaatPagina.id ? kandidaatPagina : p)),
    };
    setDoc(nextDoc);
    void bewaarNu(nextDoc, 'alles');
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

  const exporteerZip = () => {
    const bytes = maakSiteZip(doc);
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
    setBewaarStatus('bezig');
    try {
      await bewaarNu(doc, 'alles');
      const res = await siteBouwerKlant.publiceerSite(tabContext, doc.site.id);
      setDoc((prev) => ({ ...prev, site: res.site }));
      setRevisies((r) => [res.revisie, ...r]);
      setBewaarStatus('opgeslagen');
      setStatusMelding(uk ? `Опубліковано на ${res.publiekeUrl}` : `Gepubliceerd op ${res.publiekeUrl}`);
    } catch {
      setBewaarStatus('fout');
    }
  };

  const voegPagina = async () => {
    const titel = uk ? `Сторінка ${doc.paginas.length + 1}` : `Pagina ${doc.paginas.length + 1}`;
    const pad = `/${maakId('p')}`;
    const ant = await siteBouwerKlant.voegPaginaToe(tabContext, { siteId: doc.site.id, titel, pad });
    const nieuwe = ant.pagina;
    setDoc((prev) => ({ ...prev, paginas: [...prev.paginas, nieuwe] }));
    setActiefPagId(nieuwe.id);
    setGeselecteerdSectieId(null);
    setGeselecteerdElementId(null);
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

  const gefilterdeElementen = ELEMENT_SOORTEN.filter((item) =>
    `${item.uk} ${item.nl}`.toLowerCase().includes(zoekElementTerm.trim().toLowerCase()));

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
              </div>
            )}
          </div>
        </div>

        <div className='sb-boven-rechts'>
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

          <button type='button' className='sb-icon-btn' disabled={undoStack.length === 0} title='Ctrl+Z' onClick={undo}><Undo2 size={15} /></button>
          <button type='button' className='sb-icon-btn' disabled={redoStack.length === 0} title='Ctrl+Y' onClick={redo}><Redo2 size={15} /></button>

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
            setAiOpen(true);
            if (tekst) {
              setAiOpdracht(tekst);
              void vraagAiVoorstel(tekst);
            }
          }}
          onKopieerStijl={() => geselecteerdElement && setStijlKopie({ ...geselecteerdElement.stijl })}
          onPlakStijl={() => geselecteerdElement && stijlKopie && updateElement(geselecteerdElement.id, { stijlPatch: stijlKopie })}
          onOpenVolledigeInspecteur={() => setInspecteurOpen(true)}
        />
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
            onSelectElement={(sId, eId) => { setGeselecteerdSectieId(sId); setGeselecteerdElementId(eId); }}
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
            onVerwijderSectie={(sId) => {
              commitDoc((p) => ({
                ...p,
                paginas: p.paginas.map((pg) => (pg.id === actiefPagina.id ? { ...pg, secties: verwijderSectie(pg.secties, sId) } : pg)),
              }));
              if (geselecteerdSectieId === sId) { setGeselecteerdSectieId(null); setGeselecteerdElementId(null); }
            }}
            onDupliceerElement={(eId) => commitDoc((p) => ({
              ...p,
              paginas: p.paginas.map((pg) => (pg.id === actiefPagina.id ? { ...pg, secties: dupliceerElement(pg.secties, eId).secties } : pg)),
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
            onUpdateSectie={(patch) => geselecteerdSectie && updateSectie(geselecteerdSectie.id, patch)}
            onUpdateElement={(patch) => geselecteerdElement && updateElement(geselecteerdElement.id, patch)}
            onSluiten={() => setInspecteurOpen(false)}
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

                {toevoegenTab === 'elementen' && (
                  <div className='sb-toevoegen-inhoud'>
                    <input
                      className='sb-zoek-invoer'
                      placeholder={uk ? 'Пошук елементів…' : 'Elementen zoeken…'}
                      value={zoekElementTerm}
                      onChange={(e) => setZoekElementTerm(e.target.value)}
                    />
                    <div className='sb-element-rooster'>
                      {gefilterdeElementen.map((item) => (
                        <button key={item.soort} type='button' className='sb-element-tegel' onClick={() => voegElementToe(item.soort)}>
                          <strong>{uk ? item.uk : item.nl}</strong>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {toevoegenTab === 'secties' && (
                  <div className='sb-toevoegen-inhoud sb-sectie-lijst'>
                    {SECTIE_SJABLONEN.map((sj) => (
                      <button key={sj.id} type='button' className='sb-sectie-kaart' onClick={() => voegSectieToe(sj.id)}>
                        <strong>{sj.titel[taal]}</strong>
                        <span>{sj.beschrijving[taal]}</span>
                      </button>
                    ))}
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
                              await siteBouwerKlant.verwijderPagina(tabContext, { siteId: doc.site.id, paginaId: p.id });
                              const rest = doc.paginas.filter((x) => x.id !== p.id);
                              setDoc((prev) => ({ ...prev, paginas: rest }));
                              setActiefPagId(rest[0]?.id || '');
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
                        const hersteld = await siteBouwerKlant.herstelRevisie(tabContext, { siteId: doc.site.id, revisieId: rev.id });
                        setDoc(hersteld.doc);
                        setActiefPagId(hersteld.doc.paginas[0]?.id || '');
                        setStatusMelding(uk ? 'Ревізію відновлено.' : 'Revisie hersteld.');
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
