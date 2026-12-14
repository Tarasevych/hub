// SITEBOUWER-004 + SITEBOUWER-009 (Блок 6) — панель медіакаталогу та неруйнівна фотостудія:
// теки (вкладені), кошик із відновленням, пошук і фільтри за типом, безлімітне/конфігуроване сховище (до 100 МБ),
// вбудована HTML5 Canvas фотостудія (кадрування 1:1/16:9/9:16/4:3/vrij, 78×305px, поворот, віддзеркалення,
// фільтри, інтерактивна фокусна точка, Undo/Redo/Reset та експорт похідного варіанта).
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type MouseEvent } from 'react';
import {
  AlertTriangle, Check, Crop, FlipHorizontal2, FlipVertical2, Folder, FolderPlus,
  Image as ImageIcon, Plus, Redo2, RotateCcw, RotateCw, Search, SlidersHorizontal,
  Sparkles, Trash2, Undo2, Upload,
} from 'lucide-react';
import {
  berekenCropBronRechthoek,
  bouwMediaProxyUrl,
  bouwStudioCssFilter,
  doeStudioOngedaan,
  doeStudioOpnieuw,
  duwStudioHistorieStap,
  maakStudioHistorie,
  resetStudioHistorie,
  type CropPresetSoort,
  type FotoStudioRecept,
  type StudioHistorieStaat,
} from '../../shared/sitebouwer-foto-studio';
import type { BouwerTaal } from '../../shared/sitebouwer-model';

export interface MediaCatalogusItem {
  id: string;
  siteId: string;
  mapId?: string | null;
  bestandsnaam: string;
  mimeType: string;
  bytes: number;
  breedte: number | null;
  hoogte: number | null;
  altTekst: string;
  dataUri: string;
  sha256: string;
  focalX?: number;
  focalY?: number;
  studioRecept?: FotoStudioRecept | null;
  bronMediaId?: string | null;
  variantSleutel?: string;
  verwijderdOp?: string | null;
  aangemaaktOp: string;
}

export interface MediaMapCatalogusItem {
  id: string;
  siteId: string;
  bovenMapId: string | null;
  naam: string;
  pad: string;
}

export interface MediaVoorraadPreset {
  id: string;
  titel: { uk: string; nl: string };
  categorie: { uk: string; nl: string };
  achtergrond: string;
  tekstKleur: string;
  accent: string;
  alt: { uk: string; nl: string };
}

export interface BouwerMediaPaneelProps {
  taal: BouwerTaal;
  siteId: string;
  items: MediaCatalogusItem[];
  prullenbakItems?: MediaCatalogusItem[];
  mappen?: MediaMapCatalogusItem[];
  totaalBytes: number;
  maxBytes?: number | null;
  maxAantal?: number | null;
  voorraad?: readonly MediaVoorraadPreset[];
  bezig?: boolean;
  onUploaden: (invoer: {
    siteId: string;
    bestandsnaam: string;
    dataBase64: string;
    altTekst: string;
    breedte?: number | null;
    hoogte?: number | null;
    mapId?: string | null;
  }) => Promise<void> | void;
  onVerwijderen: (mediaId: string, definitief?: boolean) => Promise<void> | void;
  onHerstellen?: (mediaId: string) => Promise<void> | void;
  onLaadPrullenbak?: () => Promise<void> | void;
  onMaakMap?: (naam: string, bovenMapId?: string | null) => Promise<void> | void;
  onVerwijderMap?: (mapId: string) => Promise<void> | void;
  onVerplaatsNaarMap?: (mediaId: string, mapId: string | null) => Promise<void> | void;
  onWijzigAlt?: (mediaId: string, altTekst: string) => void;
  onStudioOpslaan?: (invoer: {
    mediaId: string;
    studioRecept: FotoStudioRecept;
    focalX: number;
    focalY: number;
    altTekst?: string;
    afgeleideBase64?: string;
    afgeleideNaam?: string;
    breedte?: number;
    hoogte?: number;
    variantSleutel?: string;
  }) => Promise<void> | void;
  onInvoegenAfbeelding: (item: MediaCatalogusItem, lcpPrioriteit: boolean) => void;
  onInvoegenVoorraad?: (preset: MediaVoorraadPreset) => void;
}

const STANDAARD_VOORRAAD: readonly MediaVoorraadPreset[] = [
  {
    id: 'voorraad-smaragd-golf',
    titel: { uk: 'Смарагдовий градієнт', nl: 'Smaragd verloop' },
    categorie: { uk: 'Hero', nl: 'Hero' },
    achtergrond: 'linear-gradient(135deg, #0f766e 0%, #115e59 55%, #134e4a 100%)',
    tekstKleur: '#f0fdfa',
    accent: '#2dd4bf',
    alt: { uk: 'Глибокий смарагдовий градієнт', nl: 'Diep smaragdgroen verloop' },
  },
  {
    id: 'voorraad-oceaan-diepte',
    titel: { uk: 'Океанський горизонт', nl: 'Oceaanhorizon' },
    categorie: { uk: 'Бізнес', nl: 'Zakelijk' },
    achtergrond: 'linear-gradient(135deg, #1d4ed8 0%, #0369a1 50%, #0f172a 100%)',
    tekstKleur: '#f8fafc',
    accent: '#38bdf8',
    alt: { uk: 'Синій абстрактний градієнт океану', nl: 'Blauw abstract oceaanverloop' },
  },
  {
    id: 'voorraad-zand-warmte',
    titel: { uk: 'Теплий камінь', nl: 'Warme zandsteen' },
    categorie: { uk: 'Мінімалізм', nl: 'Minimaal' },
    achtergrond: 'linear-gradient(135deg, #f5f5f4 0%, #e7e5e4 55%, #d6d3d1 100%)',
    tekstKleur: '#1c1917',
    accent: '#0f766e',
    alt: { uk: 'Світлий теплий мінеральний фон', nl: 'Lichte warme minerale achtergrond' },
  },
  {
    id: 'voorraad-grafiet-studio',
    titel: { uk: 'Графітова студія', nl: 'Grafietstudio' },
    categorie: { uk: 'Портфоліо', nl: 'Portfolio' },
    achtergrond: 'linear-gradient(135deg, #0f172a 0%, #1e293b 60%, #334155 100%)',
    tekstKleur: '#f8fafc',
    accent: '#818cf8',
    alt: { uk: 'Темний графітовий студійний фон', nl: 'Donkere grafietachtergrond' },
  },
  {
    id: 'voorraad-indigo-aurora',
    titel: { uk: 'Північне сяйво', nl: 'Noorderlicht' },
    categorie: { uk: 'Продукт', nl: 'Product' },
    achtergrond: 'linear-gradient(135deg, #312e81 0%, #4c1d95 52%, #0f766e 100%)',
    tekstKleur: '#f5f3ff',
    accent: '#c084fc',
    alt: { uk: 'Абстрактний індиго-бірюзовий градієнт', nl: 'Abstract indigo-turkoois verloop' },
  },
  {
    id: 'voorraad-munt-licht',
    titel: { uk: 'Свіжа м’ята', nl: 'Frisse munt' },
    categorie: { uk: 'Екологія', nl: 'Natuur' },
    achtergrond: 'linear-gradient(135deg, #ecfdf5 0%, #d1fae5 55%, #a7f3d0 100%)',
    tekstKleur: '#064e3b',
    accent: '#059669',
    alt: { uk: 'М’який світло-зелений абстрактний фон', nl: 'Zachte lichtgroene abstracte achtergrond' },
  },
];

const formatMb = (bytes: number): string => `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
const isRasterAfbeelding = (mime: string): boolean =>
  ['image/png', 'image/jpeg', 'image/webp', 'image/avif', 'image/gif'].includes(mime);

export default function BouwerMediaPaneel({
  taal,
  siteId,
  items,
  prullenbakItems = [],
  mappen = [],
  totaalBytes,
  maxBytes = null,
  maxAantal = null,
  voorraad = STANDAARD_VOORRAAD,
  bezig = false,
  onUploaden,
  onVerwijderen,
  onHerstellen,
  onLaadPrullenbak,
  onMaakMap,
  onVerwijderMap,
  onVerplaatsNaarMap,
  onWijzigAlt,
  onStudioOpslaan,
  onInvoegenAfbeelding,
  onInvoegenVoorraad,
}: BouwerMediaPaneelProps) {
  const uk = taal === 'uk';
  const [tab, setTab] = useState<'bestanden' | 'prullenbak' | 'voorraad'>('bestanden');
  const [altConcept, setAltConcept] = useState('');
  const [lcpPrioriteit, setLcpPrioriteit] = useState(false);
  const [fout, setFout] = useState<string | null>(null);
  const [melding, setMelding] = useState<string | null>(null);
  const [bewerkteAlt, setBewerkteAlt] = useState<Record<string, string>>({});

  // Фільтрація й теки
  const [actieveMapId, setActieveMapId] = useState<string | null>(null);
  const [nieuweMapNaam, setNieuweMapNaam] = useState('');
  const [zoekTekst, setZoekTekst] = useState('');
  const [soortFilter, setSoortFilter] = useState<'alle' | 'afbeelding' | 'video' | 'audio' | 'lottie' | 'document'>('alle');

  // Фотостудія
  const [studioItem, setStudioItem] = useState<MediaCatalogusItem | null>(null);
  const [studioHistorie, setStudioHistorie] = useState<StudioHistorieStaat>(() => maakStudioHistorie());
  const [studioDoelW, setStudioDoelW] = useState(800);
  const [studioDoelH, setStudioDoelH] = useState(600);
  const [studioBezig, setStudioBezig] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const heeftQuotum = typeof maxBytes === 'number' && maxBytes > 0;
  const quotumPct = heeftQuotum ? Math.min(100, Math.round((totaalBytes / maxBytes) * 100)) : 0;
  const maxUploadBytes = maxBytes === null ? 104_857_600 : 104_857_600;

  const gefilterdeItems = useMemo(() => {
    const q = zoekTekst.trim().toLowerCase();
    return items.filter((it) => {
      if (it.verwijderdOp) return false;
      if (actieveMapId !== null && (it.mapId ?? null) !== actieveMapId) return false;
      if (q && !it.bestandsnaam.toLowerCase().includes(q) && !it.altTekst.toLowerCase().includes(q)) return false;
      if (soortFilter === 'afbeelding' && !it.mimeType.startsWith('image/')) return false;
      if (soortFilter === 'video' && !it.mimeType.startsWith('video/')) return false;
      if (soortFilter === 'audio' && !it.mimeType.startsWith('audio/')) return false;
      if (soortFilter === 'lottie' && it.mimeType !== 'application/json') return false;
      if (soortFilter === 'document' && it.mimeType !== 'application/pdf') return false;
      return true;
    });
  }, [items, actieveMapId, zoekTekst, soortFilter]);

  const openStudio = (it: MediaCatalogusItem) => {
    setStudioItem(it);
    setStudioHistorie(
      maakStudioHistorie(
        it.studioRecept ?? {
          focalPoint: { x: it.focalX ?? 50, y: it.focalY ?? 50 },
        },
      ),
    );
    setStudioDoelW(it.breedte && it.breedte > 0 ? Math.min(1600, it.breedte) : 800);
    setStudioDoelH(it.hoogte && it.hoogte > 0 ? Math.min(1600, it.hoogte) : 600);
    setFout(null);
    setMelding(null);
  };

  const werkReceptBij = (patch: Partial<FotoStudioRecept>) => {
    setStudioHistorie((prev) => duwStudioHistorieStap(prev, { ...prev.huidig, ...patch }));
  };

  // Малювання неруйнівного прев’ю у HTML5 Canvas
  useEffect(() => {
    if (!studioItem || !canvasRef.current || !isRasterAfbeelding(studioItem.mimeType)) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const img = new Image();
    img.onload = () => {
      const recept = studioHistorie.huidig;
      const crop = berekenCropBronRechthoek(img.naturalWidth || 1, img.naturalHeight || 1, recept, studioDoelW, studioDoelH);
      const outW = Math.min(640, Math.max(40, studioDoelW));
      const outH = Math.min(480, Math.max(40, Math.round((outW * studioDoelH) / Math.max(1, studioDoelW))));
      canvas.width = outW;
      canvas.height = outH;

      ctx.clearRect(0, 0, outW, outH);
      ctx.save();
      ctx.filter = bouwStudioCssFilter(recept);
      ctx.translate(outW / 2, outH / 2);
      ctx.rotate((recept.rotatieGraden * Math.PI) / 180);
      ctx.scale(recept.spiegelH ? -1 : 1, recept.spiegelV ? -1 : 1);
      ctx.drawImage(img, crop.sx, crop.sy, crop.sw, crop.sh, -outW / 2, -outH / 2, outW, outH);
      ctx.restore();
    };
    img.src = studioItem.dataUri;
  }, [studioItem, studioHistorie.huidig, studioDoelW, studioDoelH]);

  const klikOpFocalPoint = (e: MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = Math.round(((e.clientX - rect.left) / rect.width) * 100);
    const y = Math.round(((e.clientY - rect.top) / rect.height) * 100);
    werkReceptBij({ focalPoint: { x: Math.min(100, Math.max(0, x)), y: Math.min(100, Math.max(0, y)) } });
  };

  const bewaarStudio = async (maakAfgeleideVariant: boolean) => {
    if (!studioItem) return;
    setStudioBezig(true);
    setFout(null);
    setMelding(null);
    try {
      const recept = studioHistorie.huidig;
      let afgeleideBase64: string | undefined;
      if (maakAfgeleideVariant && isRasterAfbeelding(studioItem.mimeType)) {
        const expCanvas = document.createElement('canvas');
        const img = new Image();
        await new Promise<void>((resolve, reject) => {
          img.onload = () => resolve();
          img.onerror = () => reject(new Error('CANVAS_LAAI_FOUT'));
          img.src = studioItem.dataUri;
        });
        const w = Math.min(4096, Math.max(1, Math.round(studioDoelW)));
        const h = Math.min(4096, Math.max(1, Math.round(studioDoelH)));
        expCanvas.width = w;
        expCanvas.height = h;
        const ctx = expCanvas.getContext('2d');
        if (ctx) {
          const crop = berekenCropBronRechthoek(img.naturalWidth || w, img.naturalHeight || h, recept, w, h);
          ctx.save();
          ctx.filter = bouwStudioCssFilter(recept);
          ctx.translate(w / 2, h / 2);
          ctx.rotate((recept.rotatieGraden * Math.PI) / 180);
          ctx.scale(recept.spiegelH ? -1 : 1, recept.spiegelV ? -1 : 1);
          ctx.drawImage(img, crop.sx, crop.sy, crop.sw, crop.sh, -w / 2, -h / 2, w, h);
          ctx.restore();
          afgeleideBase64 = expCanvas.toDataURL('image/png');
        }
      }

      if (onStudioOpslaan) {
        await onStudioOpslaan({
          mediaId: studioItem.id,
          studioRecept: recept,
          focalX: recept.focalPoint.x,
          focalY: recept.focalPoint.y,
          altTekst: bewerkteAlt[studioItem.id] ?? studioItem.altTekst,
          ...(afgeleideBase64
            ? {
                afgeleideBase64,
                afgeleideNaam: `crop-${studioDoelW}x${studioDoelH}-${studioItem.bestandsnaam.replace(/\.[^.]+$/, '')}.png`,
                breedte: studioDoelW,
                hoogte: studioDoelH,
                variantSleutel: `${studioDoelW}x${studioDoelH}`,
              }
            : {}),
        });
      } else if (afgeleideBase64) {
        await onUploaden({
          siteId,
          bestandsnaam: `crop-${studioDoelW}x${studioDoelH}-${studioItem.bestandsnaam.replace(/\.[^.]+$/, '')}.png`,
          dataBase64: afgeleideBase64,
          altTekst: bewerkteAlt[studioItem.id] ?? studioItem.altTekst,
          breedte: studioDoelW,
          hoogte: studioDoelH,
          mapId: studioItem.mapId ?? null,
        });
      }
      setMelding(
        maakAfgeleideVariant
          ? (uk ? `Збережено рецепт і похідний варіант ${studioDoelW}×${studioDoelH}px.` : `Recept en afgeleide variant ${studioDoelW}×${studioDoelH}px opgeslagen.`)
          : (uk ? 'Неруйнівний рецепт і фокусну точку збережено.' : 'Niet-destructief recept en focuspunt opgeslagen.'),
      );
    } catch (err) {
      setFout(err instanceof Error ? err.message : String(err));
    } finally {
      setStudioBezig(false);
    }
  };

  const leesBestand = async (ev: ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    ev.target.value = '';
    if (!file) return;
    setFout(null);
    setMelding(null);

    if (file.size > maxUploadBytes) {
      setFout(uk ? 'Файл перевищує обмеження 100 МБ.' : 'Bestand is groter dan 100 MB.');
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => {
      setFout(uk ? 'Помилка читання файлу.' : 'Fout bij het lezen van het bestand.');
    };
    reader.onload = async () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (!result) {
        setFout(uk ? 'Не вдалося прочитати файл.' : 'Bestand kon niet worden gelezen.');
        return;
      }
      try {
        await onUploaden({
          siteId,
          bestandsnaam: file.name,
          dataBase64: result,
          altTekst: altConcept.trim() || file.name.replace(/\.[^.]+$/, ''),
          mapId: actieveMapId,
        });
        setAltConcept('');
      } catch (err) {
        setFout(err instanceof Error ? err.message : String(err));
      }
    };
    reader.readAsDataURL(file);
  };

  const maakMapNu = async () => {
    const naam = nieuweMapNaam.trim();
    if (!naam || !onMaakMap) return;
    setFout(null);
    try {
      await onMaakMap(naam, actieveMapId);
      setNieuweMapNaam('');
    } catch (err) {
      setFout(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <section className='sb-nieuw-kaart' aria-label={uk ? 'Медіакаталог сайту' : 'Mediacatalogus van de site'}>
      <header className='sb-beheer-kop'>
        <div>
          <h3><ImageIcon size={18} /> {uk ? 'Медіатека і Фотостудія' : 'Mediabibliotheek & Fotostudio'}</h3>
          <p>
            {uk
              ? 'Зображення, відео, аудіо, Lottie JSON і PDF (до 100 МБ), теки, кошик відновлення та неруйнівна фотостудія.'
              : 'Afbeeldingen, video, audio, Lottie JSON en PDF (tot 100 MB), mappen, prullenbak en niet-destructieve fotostudio.'}
          </p>
        </div>
        <div className='sb-insp-tabs'>
          <button type='button' className={tab === 'bestanden' ? 'is-actief' : ''} onClick={() => setTab('bestanden')}>
            <Upload size={14} /> {maxAantal ? `${uk ? 'Файли' : 'Bestanden'} (${items.length}/${maxAantal})` : `${uk ? 'Файли' : 'Bestanden'} (${items.length})`}
          </button>
          <button
            type='button'
            className={tab === 'prullenbak' ? 'is-actief' : ''}
            onClick={() => {
              setTab('prullenbak');
              void onLaadPrullenbak?.();
            }}
          >
            <Trash2 size={14} /> {uk ? `Кошик (${prullenbakItems.length})` : `Prullenbak (${prullenbakItems.length})`}
          </button>
          <button type='button' className={tab === 'voorraad' ? 'is-actief' : ''} onClick={() => setTab('voorraad')}>
            <Sparkles size={14} /> {uk ? 'Чисті фони (6)' : 'Achtergronden (6)'}
          </button>
        </div>
      </header>

      <div className='sb-insp-veldengroep'>
        <small>
          {heeftQuotum
            ? (uk
                ? `Використано: ${formatMb(totaalBytes)} з ${formatMb(maxBytes)} (${quotumPct}%)`
                : `Gebruikt: ${formatMb(totaalBytes)} van ${formatMb(maxBytes)} (${quotumPct}%)`)
            : (uk
                ? `Використано: ${formatMb(totaalBytes)} · Безлімітне сховище (∞)`
                : `Gebruikt: ${formatMb(totaalBytes)} · Onbeperkte opslag (∞)`)}
        </small>
        {heeftQuotum && <progress value={totaalBytes} max={maxBytes} style={{ width: '100%' }} />}
      </div>

      {fout && (
        <div className='sb-fout-strook' role='alert'>
          <AlertTriangle size={15} /> {fout}
        </div>
      )}
      {melding && (
        <div className='sb-status-toast' role='status'>
          <Check size={14} /> <span>{melding}</span>
        </div>
      )}

      {/* Вбудована неруйнівна фотостудія */}
      {studioItem && (
        <div className='sb-insp-werkblad-kaart' data-testid='sb-foto-studio' style={{ display: 'grid', gap: '12px', padding: '14px' }}>
          <div className='sb-insp-kop'>
            <strong><SlidersHorizontal size={15} /> {uk ? `Фотостудія: ${studioItem.bestandsnaam}` : `Fotostudio: ${studioItem.bestandsnaam}`}</strong>
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              <button
                type='button'
                className='secondary small'
                disabled={studioHistorie.verleden.length === 0}
                onClick={() => setStudioHistorie((s) => doeStudioOngedaan(s))}
                title={uk ? 'Скасувати' : 'Ongedaan maken'}
              >
                <Undo2 size={13} /> {uk ? 'Назад' : 'Undo'}
              </button>
              <button
                type='button'
                className='secondary small'
                disabled={studioHistorie.toekomst.length === 0}
                onClick={() => setStudioHistorie((s) => doeStudioOpnieuw(s))}
                title={uk ? 'Повторити' : 'Opnieuw'}
              >
                <Redo2 size={13} /> {uk ? 'Вперед' : 'Redo'}
              </button>
              <button
                type='button'
                className='secondary small'
                onClick={() => setStudioHistorie((s) => resetStudioHistorie(s))}
              >
                {uk ? 'Скинути' : 'Reset'}
              </button>
              <button type='button' className='sb-btn-ghost' onClick={() => setStudioItem(null)}>
                {uk ? 'Закрити' : 'Sluiten'}
              </button>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px', alignItems: 'start' }}>
            <div style={{ display: 'grid', gap: '8px' }}>
              <small>{uk ? 'Клікніть по фото для фокусної точки (focalPoint)' : 'Klik op de afbeelding voor focuspunt (focalPoint)'}</small>
              <div
                onClick={klikOpFocalPoint}
                style={{
                  position: 'relative',
                  borderRadius: '10px',
                  overflow: 'hidden',
                  border: '1px solid var(--line)',
                  cursor: 'crosshair',
                  background: '#0f172a',
                }}
              >
                <canvas ref={canvasRef} style={{ width: '100%', height: 'auto', display: 'block' }} />
                <span
                  aria-hidden='true'
                  style={{
                    position: 'absolute',
                    left: `${studioHistorie.huidig.focalPoint.x}%`,
                    top: `${studioHistorie.huidig.focalPoint.y}%`,
                    width: '14px',
                    height: '14px',
                    transform: 'translate(-50%, -50%)',
                    borderRadius: '50%',
                    border: '2px solid #ffffff',
                    background: 'rgba(15, 118, 110, 0.85)',
                    pointerEvents: 'none',
                  }}
                />
              </div>
              <small style={{ wordBreak: 'break-all', opacity: 0.78 }}>
                {bouwMediaProxyUrl(studioItem.id, {
                  w: studioDoelW,
                  h: studioDoelH,
                  fx: studioHistorie.huidig.focalPoint.x,
                  fy: studioHistorie.huidig.focalPoint.y,
                  bestandsnaam: studioItem.bestandsnaam,
                })}
              </small>
            </div>

            <div className='sb-insp-veldengroep' style={{ gap: '8px' }}>
              <div>
                <small><Crop size={13} /> {uk ? 'Формат кадрування' : 'Uitsnede-preset'}</small>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '4px' }}>
                  {(['vrij', '1:1', '16:9', '9:16', '4:3'] as CropPresetSoort[]).map((preset) => (
                    <button
                      key={preset}
                      type='button'
                      className={studioHistorie.huidig.cropPreset === preset ? 'primary small' : 'secondary small'}
                      onClick={() => werkReceptBij({ cropPreset: preset })}
                    >
                      {preset}
                    </button>
                  ))}
                  <button
                    type='button'
                    className='secondary small'
                    onClick={() => {
                      setStudioDoelW(78);
                      setStudioDoelH(305);
                      werkReceptBij({ cropPreset: 'vrij' });
                    }}
                  >
                    78×305px
                  </button>
                </div>
              </div>

              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                <button
                  type='button'
                  className='secondary small'
                  onClick={() => werkReceptBij({ rotatieGraden: (studioHistorie.huidig.rotatieGraden - 90 + 360) % 360 })}
                >
                  <RotateCcw size={13} /> -90°
                </button>
                <button
                  type='button'
                  className='secondary small'
                  onClick={() => werkReceptBij({ rotatieGraden: (studioHistorie.huidig.rotatieGraden + 90) % 360 })}
                >
                  <RotateCw size={13} /> +90°
                </button>
                <button
                  type='button'
                  className={studioHistorie.huidig.spiegelH ? 'primary small' : 'secondary small'}
                  onClick={() => werkReceptBij({ spiegelH: !studioHistorie.huidig.spiegelH })}
                >
                  <FlipHorizontal2 size={13} /> H
                </button>
                <button
                  type='button'
                  className={studioHistorie.huidig.spiegelV ? 'primary small' : 'secondary small'}
                  onClick={() => werkReceptBij({ spiegelV: !studioHistorie.huidig.spiegelV })}
                >
                  <FlipVertical2 size={13} /> V
                </button>
              </div>

              <div className='sb-insp-grid2'>
                <label>
                  <span>{uk ? 'Цільова ширина (px)' : 'Doelbreedte (px)'}</span>
                  <input
                    type='number'
                    min={1}
                    max={4096}
                    value={studioDoelW}
                    onChange={(e) => setStudioDoelW(Math.max(1, Math.min(4096, Number(e.target.value) || 1)))}
                  />
                </label>
                <label>
                  <span>{uk ? 'Цільова висота (px)' : 'Doelhoogte (px)'}</span>
                  <input
                    type='number'
                    min={1}
                    max={4096}
                    value={studioDoelH}
                    onChange={(e) => setStudioDoelH(Math.max(1, Math.min(4096, Number(e.target.value) || 1)))}
                  />
                </label>
              </div>

              <label>
                <span>{uk ? `Яскравість (${studioHistorie.huidig.helderheid}%)` : `Helderheid (${studioHistorie.huidig.helderheid}%)`}</span>
                <input
                  type='range'
                  min={40}
                  max={180}
                  value={studioHistorie.huidig.helderheid}
                  onChange={(e) => werkReceptBij({ helderheid: Number(e.target.value) })}
                />
              </label>
              <label>
                <span>{uk ? `Контраст (${studioHistorie.huidig.contrast}%)` : `Contrast (${studioHistorie.huidig.contrast}%)`}</span>
                <input
                  type='range'
                  min={40}
                  max={180}
                  value={studioHistorie.huidig.contrast}
                  onChange={(e) => werkReceptBij({ contrast: Number(e.target.value) })}
                />
              </label>
              <label>
                <span>{uk ? `Насиченість (${studioHistorie.huidig.verzadiging}%)` : `Verzadiging (${studioHistorie.huidig.verzadiging}%)`}</span>
                <input
                  type='range'
                  min={0}
                  max={200}
                  value={studioHistorie.huidig.verzadiging}
                  onChange={(e) => werkReceptBij({ verzadiging: Number(e.target.value) })}
                />
              </label>
              <div className='sb-insp-grid2'>
                <label>
                  <span>Sepia ({studioHistorie.huidig.sepia}%)</span>
                  <input
                    type='range'
                    min={0}
                    max={100}
                    value={studioHistorie.huidig.sepia}
                    onChange={(e) => werkReceptBij({ sepia: Number(e.target.value) })}
                  />
                </label>
                <label>
                  <span>{uk ? 'Ч/Б' : 'Grijs'} ({studioHistorie.huidig.grijstinten}%)</span>
                  <input
                    type='range'
                    min={0}
                    max={100}
                    value={studioHistorie.huidig.grijstinten}
                    onChange={(e) => werkReceptBij({ grijstinten: Number(e.target.value) })}
                  />
                </label>
              </div>

              <div className='sb-nieuw-acties'>
                <button
                  type='button'
                  className='secondary'
                  disabled={studioBezig}
                  onClick={() => void bewaarStudio(false)}
                >
                  <Check size={14} /> {uk ? 'Зберегти рецепт' : 'Recept opslaan'}
                </button>
                <button
                  type='button'
                  className='primary'
                  disabled={studioBezig}
                  onClick={() => void bewaarStudio(true)}
                >
                  <Crop size={14} /> {uk ? 'Зберегти похідний варіант' : 'Afgeleide opslaan'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'bestanden' && (
        <div className='sb-insp-veldengroep'>
          {/* Пошук, фільтр і теки */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
            <label className='sb-veld' style={{ flex: '1 1 200px' }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Search size={13} />
                <input
                  value={zoekTekst}
                  placeholder={uk ? 'Пошук за назвою або alt…' : 'Zoek op naam of alt-tekst…'}
                  onChange={(e) => setZoekTekst(e.target.value)}
                />
              </span>
            </label>
            <select
              value={soortFilter}
              onChange={(e) => setSoortFilter(e.target.value as typeof soortFilter)}
              aria-label={uk ? 'Фільтр за типом' : 'Filter op bestandstype'}
            >
              <option value='alle'>{uk ? 'Усі типи' : 'Alle typen'}</option>
              <option value='afbeelding'>{uk ? 'Зображення' : 'Afbeeldingen'}</option>
              <option value='video'>{uk ? 'Відео' : 'Video'}</option>
              <option value='audio'>{uk ? 'Аудіо' : 'Audio'}</option>
              <option value='lottie'>Lottie JSON</option>
              <option value='document'>PDF</option>
            </select>
          </div>

          {onMaakMap && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' }}>
              <button
                type='button'
                className={actieveMapId === null ? 'primary small' : 'secondary small'}
                onClick={() => setActieveMapId(null)}
              >
                <Folder size={13} /> / ({uk ? 'Усі' : 'Alle'})
              </button>
              {mappen.map((m) => (
                <span key={m.id} style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                  <button
                    type='button'
                    className={actieveMapId === m.id ? 'primary small' : 'secondary small'}
                    onClick={() => setActieveMapId(m.id)}
                  >
                    <Folder size={13} /> {m.pad}
                  </button>
                  {onVerwijderMap && (
                    <button
                      type='button'
                      className='sb-icon-btn'
                      aria-label={uk ? `Видалити теку ${m.naam}` : `Map ${m.naam} verwijderen`}
                      onClick={() => void onVerwijderMap(m.id)}
                    >
                      <Trash2 size={12} />
                    </button>
                  )}
                </span>
              ))}
              <input
                value={nieuweMapNaam}
                placeholder={uk ? 'Нова тека…' : 'Nieuwe map…'}
                onChange={(e) => setNieuweMapNaam(e.target.value)}
                style={{ width: '130px', padding: '5px 8px', borderRadius: '8px', border: '1px solid var(--line)' }}
              />
              <button type='button' className='secondary small' onClick={() => void maakMapNu()}>
                <FolderPlus size={13} /> {uk ? 'Створити теку' : 'Map maken'}
              </button>
            </div>
          )}

          <div className='sb-veld'>
            <label>
              {uk ? 'Опис нового медіафайлу (alt для доступності й SEO)' : 'Alt-tekst voor nieuw bestand (toegankelijkheid en SEO)'}
              <input
                value={altConcept}
                placeholder={uk ? 'Наприклад: Головне фото майстерні' : 'Bijv. Hoofdfoto van de studio'}
                onChange={(e) => setAltConcept(e.target.value)}
              />
            </label>
          </div>

          <label className='sb-check'>
            <input
              type='checkbox'
              checked={lcpPrioriteit}
              onChange={(e) => setLcpPrioriteit(e.target.checked)}
            />
            <span>
              {uk
                ? 'Позначити наступну вставку як головне LCP-фото (fetchpriority="high" без lazy)'
                : 'Volgende invoeging markeren als LCP-hoofdfoto (fetchpriority="high")'}
            </span>
          </label>

          <label className='sb-sjabloon-optie' style={{ cursor: bezig ? 'wait' : 'pointer' }}>
            <strong><Upload size={15} /> {uk ? 'Завантажити медіа (до 100 МБ)' : 'Media uploaden (tot 100 MB)'}</strong>
            <span>PNG, JPEG, WebP, AVIF, GIF, SVG, MP4, WebM, MP3, OGG, WAV, Lottie JSON, PDF</span>
            <input
              type='file'
              accept='image/png,image/jpeg,image/webp,image/avif,image/gif,image/svg+xml,video/mp4,video/webm,audio/mpeg,audio/ogg,audio/wav,application/json,application/pdf'
              disabled={bezig || (maxAantal !== null && items.length >= maxAantal)}
              onChange={(e) => void leesBestand(e)}
              style={{ display: 'none' }}
            />
          </label>

          {gefilterdeItems.length === 0 ? (
            <div className='sb-leeg-kaart'>
              <ImageIcon size={24} />
              <span>{uk ? 'У цьому розділі медіатеки ще немає файлів.' : 'Nog geen bestanden in deze weergave.'}</span>
            </div>
          ) : (
            <div className='sb-sites-rooster'>
              {gefilterdeItems.map((it) => {
                const huidigAlt = bewerkteAlt[it.id] ?? it.altTekst;
                const fx = it.focalX ?? 50;
                const fy = it.focalY ?? 50;
                return (
                  <article key={it.id} className='sb-site-kaart'>
                    {isRasterAfbeelding(it.mimeType) || it.mimeType === 'image/svg+xml' ? (
                      <img
                        src={it.dataUri}
                        alt={huidigAlt || it.bestandsnaam}
                        loading='lazy'
                        style={{
                          width: '100%',
                          height: '140px',
                          objectFit: 'cover',
                          objectPosition: `${fx}% ${fy}%`,
                          borderRadius: '10px',
                        }}
                      />
                    ) : (
                      <div
                        style={{
                          height: '140px',
                          borderRadius: '10px',
                          background: 'var(--surface)',
                          border: '1px solid var(--line)',
                          display: 'grid',
                          placeItems: 'center',
                          fontSize: '0.82rem',
                        }}
                      >
                        <strong>{it.mimeType}</strong>
                      </div>
                    )}
                    <div>
                      <strong>{it.bestandsnaam}</strong>
                      <small style={{ display: 'block', opacity: 0.75 }}>
                        {it.mimeType} · {Math.max(1, Math.round(it.bytes / 1024))} KB
                        {it.breedte && it.hoogte ? ` · ${it.breedte}×${it.hoogte}` : ''}
                        {it.variantSleutel ? ` · ${it.variantSleutel}` : ''}
                      </small>
                    </div>
                    <label className='sb-veld'>
                      <small>{uk ? 'Alt-текст' : 'Alt-tekst'}</small>
                      <input
                        value={huidigAlt}
                        onChange={(e) => {
                          const v = e.target.value;
                          setBewerkteAlt((prev) => ({ ...prev, [it.id]: v }));
                          onWijzigAlt?.(it.id, v);
                        }}
                      />
                    </label>
                    {onVerplaatsNaarMap && mappen.length > 0 && (
                      <select
                        value={it.mapId ?? ''}
                        onChange={(e) => void onVerplaatsNaarMap(it.id, e.target.value || null)}
                        aria-label={uk ? 'Перемістити в теку' : 'Verplaatsen naar map'}
                      >
                        <option value=''>/</option>
                        {mappen.map((m) => (
                          <option key={m.id} value={m.id}>{m.pad}</option>
                        ))}
                      </select>
                    )}
                    <div className='sb-nieuw-acties'>
                      <button
                        type='button'
                        className='primary'
                        onClick={() => onInvoegenAfbeelding({ ...it, altTekst: huidigAlt }, lcpPrioriteit)}
                      >
                        <Plus size={14} /> {uk ? 'Вставити' : 'Invoegen'}
                      </button>
                      {isRasterAfbeelding(it.mimeType) && (
                        <button
                          type='button'
                          className='secondary'
                          onClick={() => openStudio(it)}
                        >
                          <Crop size={14} /> {uk ? 'Студія' : 'Studio'}
                        </button>
                      )}
                      <button
                        type='button'
                        className='secondary'
                        aria-label={uk ? `Видалити ${it.bestandsnaam}` : `${it.bestandsnaam} verwijderen`}
                        onClick={() => void onVerwijderen(it.id)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {tab === 'prullenbak' && (
        <div className='sb-insp-veldengroep'>
          {prullenbakItems.length === 0 ? (
            <div className='sb-leeg-kaart'>
              <Trash2 size={24} />
              <span>{uk ? 'Кошик порожній.' : 'De prullenbak is leeg.'}</span>
            </div>
          ) : (
            <div className='sb-sites-rooster'>
              {prullenbakItems.map((it) => (
                <article key={it.id} className='sb-site-kaart'>
                  <strong>{it.bestandsnaam}</strong>
                  <small>{it.mimeType} · {Math.max(1, Math.round(it.bytes / 1024))} KB</small>
                  <div className='sb-nieuw-acties'>
                    {onHerstellen && (
                      <button type='button' className='primary' onClick={() => void onHerstellen(it.id)}>
                        <RotateCcw size={14} /> {uk ? 'Відновити' : 'Herstellen'}
                      </button>
                    )}
                    <button
                      type='button'
                      className='secondary'
                      onClick={() => void onVerwijderen(it.id, true)}
                    >
                      <Trash2 size={14} /> {uk ? 'Назавжди' : 'Definitief'}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'voorraad' && (
        <div className='sb-sites-rooster'>
          {voorraad.map((preset) => (
            <article key={preset.id} className='sb-site-kaart'>
              <div
                aria-label={preset.alt[taal]}
                style={{
                  background: preset.achtergrond,
                  color: preset.tekstKleur,
                  height: '110px',
                  borderRadius: '10px',
                  padding: '14px',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'flex-end',
                }}
              >
                <small>{preset.categorie[taal]}</small>
                <strong>{preset.titel[taal]}</strong>
              </div>
              <div className='sb-nieuw-acties'>
                <button
                  type='button'
                  className='secondary'
                  onClick={() => onInvoegenVoorraad?.(preset)}
                >
                  <Check size={14} /> {uk ? 'Застосувати фон' : 'Achtergrond toepassen'}
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
