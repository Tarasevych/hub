// SITEBOUWER-009 — рендерер спеціалізованих елементів на полотні:
// OSM slippy-tile карта (без Leaflet/ключів), чисто-JS Lottie JSON плеєр (без lottie-web),
// інтерактивні прев’ю Tabs, Slideshow, Accordeon, Instant Site Search, Mobile Dialog, Video/Audio, Lightbox і SVG.
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown, ChevronLeft, ChevronRight, Database, MapPin, Menu, Pause, Play, Search, X,
} from 'lucide-react';
import {
  STANDAARD_LOTTIE_JSON,
  saneerLottieJson,
  saneerSvgBron,
} from '../../shared/sitebouwer-elementen-catalogus';
import type {
  BouwerTaal,
  SiteElement,
  SitePagina,
  SiteThemaTokens,
} from '../../shared/sitebouwer-model';

export interface OsmKaartViewerProps {
  lat?: number;
  lon?: number;
  zoom?: number;
  markerLabel?: string;
  hoogtePx?: number;
  taal?: BouwerTaal;
}

const klemLat = (v: number) => Math.max(-85, Math.min(85, Number.isFinite(v) ? v : 50.8503));
const klemLon = (v: number) => Math.max(-180, Math.min(180, Number.isFinite(v) ? v : 4.3517));
const klemZoom = (v: number) => Math.max(2, Math.min(18, Math.round(Number.isFinite(v) ? v : 13)));

const lonNaarTegelX = (lon: number, z: number) => ((lon + 180) / 360) * Math.pow(2, z);
const latNaarTegelY = (lat: number, z: number) => {
  const rad = (lat * Math.PI) / 180;
  return ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * Math.pow(2, z);
};
const tegelXNaarLon = (x: number, z: number) => (x / Math.pow(2, z)) * 360 - 180;
const tegelYNaarLat = (y: number, z: number) => {
  const n = Math.PI - (2 * Math.PI * y) / Math.pow(2, z);
  return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
};

/** Інтерактивна карта OpenStreetMap на чистих тайлах (без Leaflet і без платних ключів). */
export function OsmKaartViewer(props: OsmKaartViewerProps) {
  const initLat = props.lat ?? 50.8503;
  const initLon = props.lon ?? 4.3517;
  const initZoom = props.zoom ?? 13;
  const markerLabel = props.markerLabel ?? 'Locatie';
  const hoogtePx = props.hoogtePx ?? 240;
  const taal = props.taal ?? 'uk';
  const uk = taal === 'uk';
  const [lat, setLat] = useState<number>(() => klemLat(initLat));
  const [lon, setLon] = useState<number>(() => klemLon(initLon));
  const [zoom, setZoom] = useState<number>(() => klemZoom(initZoom));
  const sleepRef = useRef<{ x: number; y: number; cx: number; cy: number } | null>(null);

  useEffect(() => { setLat(klemLat(initLat)); }, [initLat]);
  useEffect(() => { setLon(klemLon(initLon)); }, [initLon]);
  useEffect(() => { setZoom(klemZoom(initZoom)); }, [initZoom]);

  const tegels = useMemo(() => {
    const cx = lonNaarTegelX(lon, zoom);
    const cy = latNaarTegelY(lat, zoom);
    const tx0 = Math.floor(cx);
    const ty0 = Math.floor(cy);
    const offX = (cx - tx0) * 256;
    const offY = (cy - ty0) * 256;
    const n = Math.pow(2, zoom);
    const lijst: Array<{ key: string; url: string; leftPx: number; topPx: number }> = [];
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const tx = (((tx0 + dx) % n) + n) % n;
        const ty = ty0 + dy;
        if (ty < 0 || ty >= n) continue;
        lijst.push({
          key: `${zoom}-${tx}-${ty}-${dx}-${dy}`,
          url: `https://tile.openstreetmap.org/${zoom}/${tx}/${ty}.png`,
          leftPx: Math.round(180 - offX + dx * 256),
          topPx: Math.round(hoogtePx / 2 - offY + dy * 256),
        });
      }
    }
    return lijst;
  }, [lat, lon, zoom, hoogtePx]);

  return (
    <div
      className='sb-osm-kaart'
      data-sb-osm-kaart=''
      data-lat={lat}
      data-lon={lon}
      data-zoom={zoom}
      style={{ position: 'relative', width: '100%', height: `${hoogtePx}px`, overflow: 'hidden', borderRadius: '10px', background: '#e2e8f0', border: '1px solid rgba(15,23,42,0.14)' }}
      onPointerDown={(e) => {
        e.stopPropagation();
        sleepRef.current = { x: e.clientX, y: e.clientY, cx: lonNaarTegelX(lon, zoom), cy: latNaarTegelY(lat, zoom) };
      }}
      onPointerMove={(e) => {
        if (!sleepRef.current) return;
        const dx = (sleepRef.current.x - e.clientX) / 256;
        const dy = (sleepRef.current.y - e.clientY) / 256;
        setLon(klemLon(tegelXNaarLon(sleepRef.current.cx + dx, zoom)));
        setLat(klemLat(tegelYNaarLat(sleepRef.current.cy + dy, zoom)));
      }}
      onPointerUp={() => { sleepRef.current = null; }}
      onPointerLeave={() => { sleepRef.current = null; }}
    >
      <div className='sb-osm-tegels' style={{ position: 'absolute', inset: 0, cursor: 'grab' }}>
        {tegels.map((tg) => (
          <img
            key={tg.key}
            src={tg.url}
            alt=''
            loading='lazy'
            draggable={false}
            style={{ position: 'absolute', left: `${tg.leftPx}px`, top: `${tg.topPx}px`, width: '256px', height: '256px', pointerEvents: 'none' }}
          />
        ))}
      </div>

      <div
        style={{
          position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%, -100%)',
          zIndex: 3, display: 'inline-flex', alignItems: 'center', gap: '4px',
          padding: '4px 8px', borderRadius: '999px', background: '#0f766e', color: '#ffffff',
          fontSize: '0.72rem', fontWeight: 600, pointerEvents: 'none', boxShadow: '0 4px 12px rgba(15,23,42,0.28)',
        }}
      >
        <MapPin size={12} /> <span>{markerLabel}</span>
      </div>

      <div style={{ position: 'absolute', top: '8px', right: '8px', zIndex: 4, display: 'grid', gap: '4px' }}>
        <button
          type='button'
          aria-label={uk ? 'Наблизити карту' : 'Kaart inzoomen'}
          onClick={(e) => { e.stopPropagation(); setZoom((z) => klemZoom(z + 1)); }}
          style={{ width: '28px', height: '28px', borderRadius: '6px', border: '1px solid rgba(15,23,42,0.2)', background: '#ffffff', color: '#0f172a', fontWeight: 700, cursor: 'pointer' }}
        >
          +
        </button>
        <button
          type='button'
          aria-label={uk ? 'Віддалити карту' : 'Kaart uitzoomen'}
          onClick={(e) => { e.stopPropagation(); setZoom((z) => klemZoom(z - 1)); }}
          style={{ width: '28px', height: '28px', borderRadius: '6px', border: '1px solid rgba(15,23,42,0.2)', background: '#ffffff', color: '#0f172a', fontWeight: 700, cursor: 'pointer' }}
        >
          −
        </button>
      </div>

      <div style={{ position: 'absolute', left: '8px', bottom: '6px', zIndex: 4, padding: '2px 6px', borderRadius: '4px', background: 'rgba(255,255,255,0.88)', color: '#0f172a', fontSize: '0.68rem' }}>
        © OpenStreetMap · {lat.toFixed(4)}, {lon.toFixed(4)} (z{zoom})
      </div>
    </div>
  );
}

export interface LottiePreviewProps {
  lottieJson?: string;
  breedte?: number;
  hoogte?: number;
  taal?: BouwerTaal;
}

/** Чисто-JS плеєр підмножини Lottie JSON на Canvas без зовнішньої бібліотеки lottie-web. */
export function LottiePreview({ lottieJson, breedte = 160, hoogte = 160, taal = 'uk' }: LottiePreviewProps) {
  const uk = taal === 'uk';
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [gepauzeerd, setGepauzeerd] = useState<boolean>(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false,
  );

  const parsed = useMemo(() => saneerLottieJson(lottieJson || STANDAARD_LOTTIE_JSON), [lottieJson]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const data = parsed.data;
    if (!canvas || !data) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = data.w;
    const h = data.h;
    canvas.width = w;
    canvas.height = h;
    const duurMs = Math.max(400, ((data.op - data.ip) / Math.max(1, data.fr)) * 1000);

    const tekenFrame = (tNorm: number) => {
      const ping = 0.5 - 0.5 * Math.cos(tNorm * Math.PI * 2);
      ctx.clearRect(0, 0, w, h);
      for (const v of data.vormen) {
        const sc = (v.schaalStart ?? 1) + ((v.schaalEinde ?? 1) - (v.schaalStart ?? 1)) * ping;
        const op = (v.opacityStart ?? 1) + ((v.opacityEinde ?? 1) - (v.opacityStart ?? 1)) * ping;
        const rot = (((v.rotatieGraden ?? 0) * ping) * Math.PI) / 180;
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, op));
        ctx.translate(v.x + (v.dx ?? 0) * ping, v.y + (v.dy ?? 0) * ping);
        ctx.rotate(rot);
        ctx.scale(sc, sc);
        ctx.fillStyle = v.kleur;
        if (v.soort === 'rechthoek') {
          ctx.fillRect(-v.w / 2, -v.h / 2, v.w, v.h);
        } else {
          ctx.beginPath();
          ctx.ellipse(0, 0, v.w / 2, v.h / 2, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    };

    if (gepauzeerd) {
      tekenFrame(0.35);
      return;
    }

    let rafId = 0;
    let start = 0;
    const stap = (ts: number) => {
      if (!start) start = ts;
      const p = ((ts - start) % duurMs) / duurMs;
      tekenFrame(p);
      rafId = window.requestAnimationFrame(stap);
    };
    rafId = window.requestAnimationFrame(stap);
    return () => window.cancelAnimationFrame(rafId);
  }, [parsed, gepauzeerd]);

  if (!parsed.ok || !parsed.data) {
    return (
      <div style={{ padding: '12px', borderRadius: '8px', border: '1px dashed #ef4444', fontSize: '0.78rem' }}>
        {uk ? 'Недійсний Lottie JSON' : 'Ongeldige Lottie JSON'}
      </div>
    );
  }

  return (
    <div style={{ display: 'inline-grid', justifyItems: 'center', gap: '6px' }}>
      <canvas
        ref={canvasRef}
        className='sb-lottie-canvas'
        aria-label={parsed.data.nm || 'Lottie'}
        style={{ width: `${breedte}px`, height: `${hoogte}px`, maxWidth: '100%' }}
      />
      <button
        type='button'
        className='sb-actie-btn'
        aria-pressed={gepauzeerd}
        onClick={(e) => { e.stopPropagation(); setGepauzeerd((v) => !v); }}
      >
        {gepauzeerd ? <Play size={12} /> : <Pause size={12} />}
        <span>{gepauzeerd ? (uk ? 'Старт' : 'Afspelen') : (uk ? 'Пауза' : 'Pauze')}</span>
      </button>
    </div>
  );
}

export interface BouwerKaartRendererProps {
  element: SiteElement;
  taal: BouwerTaal;
  thema: SiteThemaTokens;
  paginas?: readonly SitePagina[];
}

/** Універсальний прев’ю-рендерер для інтерактивних елементів vNext на полотні студії. */
export default function BouwerKaartRenderer({
  element,
  taal,
  thema,
  paginas = [],
}: BouwerKaartRendererProps) {
  const uk = taal === 'uk';
  const variant = element.variantSoort || '';
  const meta = (element.meta ?? {}) as Record<string, unknown>;

  const [actiefTab, setActiefTab] = useState(0);
  const [actiefSlide, setActiefSlide] = useState(0);
  const [openAccIdx, setOpenAccIdx] = useState<number | null>(0);
  const [zoekTerm, setZoekTerm] = useState('');
  const [mobielOpen, setMobielOpen] = useState(false);
  const [lbOpen, setLbOpen] = useState(false);
  const [bgVideoPauze, setBgVideoPauze] = useState(false);

  // 1. OSM карта
  if (variant === 'osm-kaart') {
    return (
      <OsmKaartViewer
        lat={Number(meta.lat) || 50.8503}
        lon={Number(meta.lon) || 4.3517}
        zoom={Number(meta.zoom) || 13}
        markerLabel={String(meta.markerLabel || element.tekst || (uk ? 'Локація' : 'Locatie'))}
        taal={taal}
      />
    );
  }

  // 2. Lottie JSON
  if (variant === 'lottie') {
    return (
      <LottiePreview
        lottieJson={element.lottieJson}
        breedte={element.stijl.w ?? 160}
        hoogte={element.stijl.minHoogte ?? 160}
        taal={taal}
      />
    );
  }

  // 3. Перефарбовувані SVG-вектори та іконки
  if (element.soort === 'vorm' && (variant === 'icoon' || variant === 'vector') && element.svgBron) {
    const veiligeSvg = saneerSvgBron(element.svgBron);
    return (
      <div
        className='sb-svg-preview'
        style={{
          color: String(meta.svgKleur || element.stijl.tekstKleur || thema.primair),
          width: element.stijl.w ? `${element.stijl.w}px` : '64px',
          maxWidth: '100%',
        }}
        dangerouslySetInnerHTML={{ __html: veiligeSvg }}
      />
    );
  }

  // 4. Вкладки (Tabs)
  if (variant === 'tabs') {
    const items = element.items ?? [];
    const gekozen = items[actiefTab] ?? items[0];
    return (
      <div className='sb-tabs' data-sb-tabs='' onClick={(e) => e.stopPropagation()}>
        <div className='sb-tabs-lijst' role='tablist' style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '10px' }}>
          {items.map((it, idx) => (
            <button
              key={it.id}
              type='button'
              role='tab'
              aria-selected={idx === actiefTab}
              className={`sb-actie-btn ${idx === actiefTab ? 'is-actief' : ''}`}
              onClick={() => setActiefTab(idx)}
            >
              {it.titel}
            </button>
          ))}
        </div>
        {gekozen && (
          <div role='tabpanel' style={{ padding: '10px', borderRadius: '8px', background: thema.achtergrond, border: `1px solid ${thema.rand}` }}>
            <strong style={{ display: 'block', marginBottom: '4px' }}>{gekozen.titel}</strong>
            <span style={{ fontSize: '0.88rem', opacity: 0.85 }}>{gekozen.tekst}</span>
          </div>
        )}
      </div>
    );
  }

  // 5. Слайдшоу (Slideshow)
  if (variant === 'slideshow') {
    const slides = element.items ?? [];
    const cur = slides[actiefSlide % Math.max(1, slides.length)];
    return (
      <div className='sb-slideshow' data-sb-slideshow='' onClick={(e) => e.stopPropagation()}>
        {cur && (
          <div className='sb-slide is-actief' style={{ padding: '14px', borderRadius: '8px', background: thema.achtergrond, border: `1px solid ${thema.rand}` }}>
            <strong>{cur.titel}</strong>
            {cur.tekst && <p style={{ margin: '4px 0 0', opacity: 0.82 }}>{cur.tekst}</p>}
          </div>
        )}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '8px', gap: '8px' }}>
          <button
            type='button'
            className='sb-actie-btn'
            aria-label={uk ? 'Попередній слайд' : 'Vorige dia'}
            onClick={() => setActiefSlide((i) => (i - 1 + Math.max(1, slides.length)) % Math.max(1, slides.length))}
          >
            <ChevronLeft size={14} />
          </button>
          <span style={{ fontSize: '0.78rem', opacity: 0.78 }}>
            {slides.length > 0 ? `${(actiefSlide % slides.length) + 1} / ${slides.length}` : '0 / 0'}
          </span>
          <button
            type='button'
            className='sb-actie-btn'
            aria-label={uk ? 'Наступний слайд' : 'Volgende dia'}
            onClick={() => setActiefSlide((i) => (i + 1) % Math.max(1, slides.length))}
          >
            <ChevronRight size={14} />
          </button>
        </div>
      </div>
    );
  }

  // 6. Акордеон / FAQ
  if (variant === 'accordeon') {
    const items = element.items ?? [];
    return (
      <div className='sb-accordeon' data-sb-accordeon='' style={{ display: 'grid', gap: '6px' }} onClick={(e) => e.stopPropagation()}>
        {items.map((it, idx) => {
          const open = openAccIdx === idx;
          return (
            <div key={it.id} style={{ border: `1px solid ${thema.rand}`, borderRadius: '8px', background: thema.achtergrond }}>
              <button
                type='button'
                aria-expanded={open}
                onClick={() => setOpenAccIdx(open ? null : idx)}
                style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 12px', border: 0, background: 'transparent', color: 'inherit', fontWeight: 600, textAlign: 'left', cursor: 'pointer' }}
              >
                <span>{it.titel}</span>
                <ChevronDown size={14} style={{ transform: open ? 'rotate(180deg)' : undefined }} />
              </button>
              {open && it.tekst && (
                <div style={{ padding: '0 12px 10px', fontSize: '0.86rem', opacity: 0.85 }}>{it.tekst}</div>
              )}
            </div>
          );
        })}
      </div>
    );
  }

  // 7. Миттєвий пошук по сайту
  if (variant === 'site-zoeken') {
    const q = zoekTerm.trim().toLowerCase();
    const treffers = q
      ? paginas.filter((p) => `${p.titel} ${p.pad}`.toLowerCase().includes(q)).slice(0, 5)
      : [];
    return (
      <div className='sb-site-zoeken' style={{ display: 'grid', gap: '6px' }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <Search size={14} />
          <input
            type='search'
            value={zoekTerm}
            onChange={(e) => setZoekTerm(e.target.value)}
            placeholder={String(meta.placeholder || (uk ? 'Швидкий пошук по сайту…' : 'Direct zoeken op de site…'))}
            style={{ width: '100%', padding: '7px 10px', borderRadius: '6px', border: `1px solid ${thema.rand}` }}
          />
        </div>
        {q && (
          <div style={{ display: 'grid', gap: '4px', fontSize: '0.8rem' }}>
            {treffers.length > 0 ? treffers.map((p) => (
              <div key={p.id} style={{ padding: '5px 8px', borderRadius: '6px', background: thema.achtergrond, border: `1px solid ${thema.rand}` }}>
                <strong>{p.titel}</strong> <small style={{ opacity: 0.7 }}>{p.pad}</small>
              </div>
            )) : (
              <small style={{ opacity: 0.7 }}>{uk ? 'Нічого не знайдено' : 'Geen resultaten'}</small>
            )}
          </div>
        )}
      </div>
    );
  }

  // 8. Мобільне меню (role="dialog")
  if (variant === 'mobiel-dialog') {
    return (
      <div style={{ position: 'relative' }} onClick={(e) => e.stopPropagation()}>
        <button
          type='button'
          className='sb-actie-btn'
          aria-expanded={mobielOpen}
          onClick={() => setMobielOpen((v) => !v)}
        >
          <Menu size={15} /> {String(meta.hamburgerLabel || (uk ? 'Меню' : 'Menu'))}
        </button>
        {mobielOpen && (
          <div
            role='dialog'
            aria-modal='true'
            aria-label={element.naam || (uk ? 'Мобільна навігація' : 'Mobiele navigatie')}
            style={{
              position: 'absolute', top: '100%', left: 0, marginTop: '6px', zIndex: 25,
              minWidth: '210px', padding: '12px', borderRadius: '10px',
              background: thema.achtergrond, color: thema.tekst, border: `1px solid ${thema.rand}`,
              boxShadow: '0 12px 28px rgba(15,23,42,0.18)', display: 'grid', gap: '6px',
            }}
          >
            <button type='button' className='sb-icon-btn' style={{ justifySelf: 'end' }} aria-label={uk ? 'Закрити' : 'Sluiten'} onClick={() => setMobielOpen(false)}>
              <X size={13} />
            </button>
            {(element.items ?? []).map((it) => (
              <span key={it.id} style={{ padding: '6px 8px', borderRadius: '6px', background: thema.oppervlak }}>{it.titel}</span>
            ))}
          </div>
        )}
      </div>
    );
  }

  // 9. Фонове відео зі статичним постером і кнопкою Пауза/Старт
  if (variant === 'achtergrond-video' || variant === 'video' || variant === 'audio') {
    if (variant === 'audio') {
      return (
        <div style={{ display: 'grid', gap: '6px' }}>
          <strong>{element.tekst || (uk ? 'Аудіоплеєр' : 'Audiospeler')}</strong>
          <small style={{ opacity: 0.78 }}>{element.subtekst || String(meta.duur || '03:20')}</small>
        </div>
      );
    }
    return (
      <div style={{ position: 'relative', display: 'grid', gap: '8px' }} onClick={(e) => e.stopPropagation()}>
        <strong>{element.tekst || (uk ? 'Відео зі статичним постером' : 'Video met statische poster')}</strong>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <button
            type='button'
            className='sb-actie-btn'
            aria-pressed={bgVideoPauze}
            onClick={() => setBgVideoPauze((v) => !v)}
          >
            {bgVideoPauze ? <Play size={13} /> : <Pause size={13} />}
            <span>{bgVideoPauze ? (uk ? 'Відтворити' : 'Afspelen') : (uk ? 'Пауза' : 'Pauzeren')}</span>
          </button>
          <small style={{ opacity: 0.78 }}>
            {bgVideoPauze ? (uk ? 'На паузі (постер)' : 'Gepauzeerd (poster)') : (uk ? 'Відтворення фону' : 'Achtergrond actief')}
          </small>
        </div>
      </div>
    );
  }

  // 10. Тригер Lightbox (role="dialog")
  if (variant === 'lightbox-trigger') {
    return (
      <div style={{ position: 'relative' }} onClick={(e) => e.stopPropagation()}>
        <button type='button' className='sb-actie-btn' onClick={() => setLbOpen(true)}>
          {element.tekst || (uk ? 'Відкрити Lightbox' : 'Lightbox openen')}
        </button>
        {lbOpen && (
          <div
            role='dialog'
            aria-modal='true'
            style={{
              position: 'absolute', top: 0, left: 0, zIndex: 30, minWidth: '240px', padding: '14px',
              borderRadius: '10px', background: thema.achtergrond, color: thema.tekst,
              border: `1px solid ${thema.rand}`, boxShadow: '0 14px 32px rgba(15,23,42,0.22)',
              display: 'grid', gap: '8px',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong>{String(meta.titel || element.tekst)}</strong>
              <button type='button' className='sb-icon-btn' aria-label={uk ? 'Закрити' : 'Sluiten'} onClick={() => setLbOpen(false)}>
                <X size={13} />
              </button>
            </div>
            <p style={{ margin: 0, fontSize: '0.84rem', opacity: 0.85 }}>{String(meta.tekst || element.subtekst || '')}</p>
          </div>
        )}
      </div>
    );
  }

  // 11. Репітер CMS (запасний рендер)
  if (element.soort === 'repeater') {
    const b = element.cmsBinding;
    return (
      <div className='sb-canvas-repeater'>
        <div className='sb-canvas-repeater-kop'>
          <Database size={14} />
          <strong>{b?.titel || element.tekst || (uk ? 'Репітер CMS' : 'CMS-repeater')}</strong>
          <code>{b?.collectieSleutel || 'cms'}</code>
        </div>
      </div>
    );
  }

  return (
    <div className='sb-canvas-kaart'>
      <strong>{element.tekst || element.naam || element.soort}</strong>
      {element.subtekst && <span>{element.subtekst}</span>}
    </div>
  );
}
