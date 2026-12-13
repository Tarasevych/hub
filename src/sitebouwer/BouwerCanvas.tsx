// SITEBOUWER-001 — інтерактивне полотно в стилі Wix Harmony: рамка браузера, брейкпоїнти, 12-колонкові напрямні,
// вставка розділу на межі, 8 ручок ресайзу, вільне перетягування зі Smart Guides (7 px), інлайн-редагування і контекстне меню.
import { useEffect, useRef, useState, type MouseEvent as RMouseEvent, type PointerEvent as RPointerEvent } from 'react';
import {
  ArrowDown, ArrowUp, ChevronDown, Copy, Database, Globe, Lock, Monitor, Plus, Smartphone, Sparkles, Tablet, Trash2,
} from 'lucide-react';
import WidgetZandbak from './WidgetZandbak';
import {
  berekenSmartGuides,
  klemResizeRechthoek,
  normaliseerVerdeler,
  type ResizeGreep,
  type SectieVerdeler,
} from '../../shared/sitebouwer-animaties';
import {
  sectieVoorApparaat,
  stijlVoorApparaat,
  type BouwerApparaat,
  type BouwerTaal,
  type ElementStijl,
  type SiteElement,
  type SitePagina,
  type SiteSectie,
  type SiteThemaTokens,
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
}

const RICHTLIJN_DREMPEL = 7;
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
}: BouwerCanvasProps) {
  const uk = taal === 'uk';
  const [pagMenuOpen, setPagMenuOpen] = useState(false);
  const [inlineTekst, setInlineTekst] = useState('');
  const [smartGids, setSmartGids] = useState<{ x?: number; y?: number } | null>(null);
  const [dragPreview, setDragPreview] = useState<{ elementId: string; x?: number; y?: number; w?: number; minHoogte?: number; dropTargetId?: string } | null>(null);
  const dragCommitRef = useRef<Partial<ElementStijl> | null>(null);
  const dropTargetRef = useRef<string | null>(null);
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; sectieId: string; elementId?: string } | null>(null);
  const frameRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!inlineEditId) return;
    for (const s of actiefPagina.secties) {
      const f = s.kinderen.find((e) => e.id === inlineEditId);
      if (f) { setInlineTekst(f.tekst || ''); break; }
    }
  }, [inlineEditId, actiefPagina.secties]);

  useEffect(() => {
    if (!ctxMenu) return;
    const sluit = () => setCtxMenu(null);
    window.addEventListener('click', sluit);
    return () => window.removeEventListener('click', sluit);
  }, [ctxMenu]);

  const startVrijSlepen = (ev: RPointerEvent, sectie: SiteSectie, el: SiteElement, actie: 'sleep' | ResizeGreep) => {
    if (voorbeeldModus || el.vergrendeld || inlineEditId === el.id) return;
    if (actie === 'sleep' && ev.button !== 0) return;
    ev.stopPropagation();
    const target = ev.currentTarget as HTMLElement;
    try { target.setPointerCapture(ev.pointerId); } catch { /* тестове середовище */ }

    const startX = ev.clientX;
    const startY = ev.clientY;
    const schaal = Math.max(0.4, zoomPct / 100);
    const origX = el.stijl.x ?? 24;
    const origY = el.stijl.y ?? 24;
    const origW = el.stijl.w ?? 260;
    const origH = el.stijl.minHoogte ?? 64;
    dragCommitRef.current = null;
    dropTargetRef.current = null;

    const anderenRects = sectie.kinderen
      .filter((o) => o.id !== el.id)
      .map((o) => ({
        id: o.id,
        x: o.stijl.x ?? 24,
        y: o.stijl.y ?? 24,
        w: o.stijl.w ?? 260,
        h: o.stijl.minHoogte ?? 64,
      }));

    const onMove = (m: PointerEvent) => {
      const dx = (m.clientX - startX) / schaal;
      const dy = (m.clientY - startY) / schaal;
      if (Math.abs(dx) < 3 && Math.abs(dy) < 3 && !dragCommitRef.current && !dropTargetRef.current) return;

      if (actie === 'sleep' && sectie.indeling === 'vrij') {
        const gids = berekenSmartGuides(
          { id: el.id, x: Math.max(0, origX + dx), y: Math.max(0, origY + dy), w: origW, h: origH },
          anderenRects,
          RICHTLIJN_DREMPEL,
        );
        const gx = gids.lijnen.find((l) => l.as === 'x')?.positie;
        const gy = gids.lijnen.find((l) => l.as === 'y')?.positie;
        setSmartGids(gx !== undefined || gy !== undefined ? { x: gx, y: gy } : null);
        dragCommitRef.current = { x: gids.x, y: gids.y };
        setDragPreview({ elementId: el.id, x: gids.x, y: gids.y });
      } else if (actie === 'sleep') {
        // Впорядкування елементів перетягуванням у потоковому макеті (kolom / rij / raster)
        const onder = document.elementsFromPoint(m.clientX, m.clientY);
        const doelNode = onder.find((n) => {
          const id = (n as HTMLElement).dataset?.sbElement;
          return id && id !== el.id && sectie.kinderen.some((k) => k.id === id);
        }) as HTMLElement | undefined;
        const doelId = doelNode?.dataset?.sbElement ?? undefined;
        dropTargetRef.current = doelId ?? null;
        setDragPreview({ elementId: el.id, dropTargetId: doelId });
      } else {
        const res = klemResizeRechthoek(
          { id: el.id, x: origX, y: origY, w: origW, h: origH },
          actie,
          dx,
          dy,
          { minW: 64, minH: 36, maxW: 1200, maxH: 1200 },
        );
        const patch: Partial<ElementStijl> = { w: res.w, minHoogte: res.h };
        if (sectie.indeling === 'vrij') {
          patch.x = res.x;
          patch.y = res.y;
        }
        dragCommitRef.current = patch;
        setDragPreview({ elementId: el.id, ...patch });
      }
    };

    const onEnd = () => {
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

  const renderElement = (sectie: SiteSectie, el: SiteElement) => {
    const liveDrag = dragPreview?.elementId === el.id ? dragPreview : null;
    const baseS = stijlVoorApparaat(el.stijl, apparaat);
    const s = liveDrag ? { ...baseS, ...liveDrag } : baseS;
    const verborgen = el.stijl.verborgenOp?.includes(apparaat);
    const geselecteerd = !voorbeeldModus && geselecteerdElementId === el.id;
    const isDropDoel = dragPreview?.dropTargetId === el.id;
    const isVrij = sectie.indeling === 'vrij';

    const stijlBox: React.CSSProperties = {
      background: s.verloop || s.achtergrond,
      color: s.tekstKleur,
      border: s.randKleur || s.randDiktePx !== undefined ? `${s.randDiktePx ?? 1}px solid ${s.randKleur || 'currentColor'}` : undefined,
      borderRadius: s.straalPx !== undefined ? `${s.straalPx}px` : undefined,
      padding: s.paddingPx !== undefined ? `${s.paddingPx}px` : undefined,
      fontSize: s.groottePx !== undefined ? `${s.groottePx}px` : undefined,
      fontWeight: s.gewicht,
      lineHeight: s.regelhoogte,
      textAlign: s.tekstUitlijning,
      minHeight: s.minHoogte !== undefined ? `${s.minHoogte}px` : undefined,
      opacity: verborgen ? 0.35 : s.doorzichtigheid,
      boxShadow: s.schaduw === 'zacht' ? '0 8px 22px rgba(15,23,42,.1)' : s.schaduw === 'sterk' ? '0 16px 38px rgba(15,23,42,.2)' : undefined,
      ...(isVrij ? {
        position: 'absolute',
        left: `${s.x ?? 24}px`,
        top: `${s.y ?? 24}px`,
        width: s.w ? `${s.w}px` : undefined,
        zIndex: s.z ?? 1,
      } : { position: 'relative' }),
    };

    const isInline = inlineEditId === el.id;

    let inhoud: React.ReactNode = null;
    if (isInline) {
      inhoud = (
        <textarea
          className='sb-inline-edit'
          autoFocus
          value={inlineTekst}
          onChange={(e) => setInlineTekst(e.target.value)}
          onBlur={() => onCommitInlineEdit(el.id, inlineTekst)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); onCommitInlineEdit(el.id, inlineTekst); }
            if (e.key === 'Escape') { e.preventDefault(); onCommitInlineEdit(el.id, el.tekst || ''); }
          }}
        />
      );
    } else if (el.soort === 'kop') {
      const Tag = (`h${Math.min(6, Math.max(1, el.niveau ?? 2))}`) as 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6';
      inhoud = <Tag style={{ margin: 0, fontFamily: thema.kopLettertype }}>{el.tekst}</Tag>;
    } else if (el.soort === 'tekst') {
      inhoud = <p style={{ margin: 0 }}>{el.tekst}</p>;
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
      inhoud = el.src
        ? <img src={el.src} alt={el.alt || ''} className='sb-canvas-img' />
        : <div className='sb-canvas-img-placeholder'>{el.alt || (uk ? 'Зображення' : 'Afbeelding')}</div>;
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
        className={`sb-el ${geselecteerd ? 'is-geselecteerd' : ''} ${isVrij ? 'is-vrij' : ''} ${isDropDoel ? 'is-drop-doel' : ''}`}
        style={stijlBox}
        onClick={(e) => {
          if (voorbeeldModus) return;
          e.stopPropagation();
          onSelectElement(sectie.id, el.id);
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
        {geselecteerd && <span className='sb-el-badge'>{el.naam || el.soort}</span>}
        {inhoud}
        {geselecteerd && !inlineEditId && (
          <>
            {RESIZE_GREPEN.map((g) => (
              <span key={g} className={`sb-greep is-${g}`} onPointerDown={(e) => startVrijSlepen(e, sectie, el, g)} />
            ))}
          </>
        )}
      </div>
    );
  };

  const apparaatBreedte = apparaat === 'telefoon' ? 390 : apparaat === 'tablet' ? 768 : 1140;

  return (
    <div className='sb-canvas-gebied' ref={frameRef} onClick={() => { onSelectSectie(null); setPagMenuOpen(false); }}>
      {/* Шапка браузерної рамки (як у Wix Harmony) */}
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
          <button type='button' className={apparaat === 'computer' ? 'is-actief' : ''} title={uk ? 'Комп’ютер' : 'Computer'} onClick={() => onChangeApparaat('computer')}><Monitor size={15} /></button>
          <button type='button' className={apparaat === 'tablet' ? 'is-actief' : ''} title={uk ? 'Планшет' : 'Tablet'} onClick={() => onChangeApparaat('tablet')}><Tablet size={15} /></button>
          <button type='button' className={apparaat === 'telefoon' ? 'is-actief' : ''} title={uk ? 'Телефон' : 'Telefoon'} onClick={() => onChangeApparaat('telefoon')}><Smartphone size={15} /></button>
        </div>
      </div>

      {/* Полотно сайту з масштабом і 12-колонковими напрямними */}
      <div className='sb-doek-scroll'>
        <div
          className={`sb-doek-kader is-${apparaat}`}
          style={{
            width: `${apparaatBreedte}px`,
            transform: zoomPct !== 100 ? `scale(${zoomPct / 100})` : undefined,
            transformOrigin: 'top center',
            background: thema.achtergrond,
            color: thema.tekst,
            fontFamily: thema.tekstLettertype,
          }}
        >
          {toonLeidraden && (
            <div className='sb-leidraden-12' aria-hidden='true'>
              {Array.from({ length: 12 }).map((_, i) => <span key={i} />)}
            </div>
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
            const innerStijl: React.CSSProperties = s.indeling === 'raster'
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
                className={`sb-sectie ${geselecteerd ? 'is-geselecteerd' : ''}`}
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
                  onSelectSectie(s.id);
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
                      <button type='button' title={uk ? 'Видалити розділ' : 'Sectie verwijderen'} onClick={() => onVerwijderSectie(s.id)}><Trash2 size={13} /></button>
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
        </div>
      </div>

      {ctxMenu && (
        <div className='sb-ctx-menu' style={{ left: `${ctxMenu.x}px`, top: `${ctxMenu.y}px` }} onClick={(e) => e.stopPropagation()}>
          {ctxMenu.elementId ? (
            <>
              <button type='button' onClick={() => { onStartInlineEdit(ctxMenu.elementId!); setCtxMenu(null); }}>{uk ? 'Редагувати текст' : 'Tekst bewerken'}</button>
              <button type='button' onClick={() => { onDupliceerElement(ctxMenu.elementId!); setCtxMenu(null); }}>{uk ? 'Дублювати елемент' : 'Dupliceren'}</button>
              <button type='button' className='is-gevaar' onClick={() => { onVerwijderElement(ctxMenu.elementId!); setCtxMenu(null); }}>{uk ? 'Видалити елемент' : 'Verwijderen'}</button>
            </>
          ) : (
            <>
              <button type='button' onClick={() => { onDupliceerSectie(ctxMenu.sectieId); setCtxMenu(null); }}>{uk ? 'Дублювати розділ' : 'Sectie dupliceren'}</button>
              <button type='button' className='is-gevaar' onClick={() => { onVerwijderSectie(ctxMenu.sectieId); setCtxMenu(null); }}>{uk ? 'Видалити розділ' : 'Sectie verwijderen'}</button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
