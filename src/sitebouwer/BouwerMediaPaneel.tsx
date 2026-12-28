// SITEBOUWER-004 / SITEBOUWER-008 — медіаменеджер (папки, кошик, теги, пошук, фокус, без ліміту 50 файлів)
// та вбудована HTML5 Canvas Фотостудія (обрізання 1:1, 16:9, 9:16, 4:3, поворот, віддзеркалення, фільтри, Undo/Redo/Reset).
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type MouseEvent } from 'react';
import {
  AlertTriangle,
  Check,
  Crop,
  Crosshair,
  FlipHorizontal,
  FlipVertical,
  Folder,
  FolderPlus,
  Image as ImageIcon,
  Plus,
  Redo2,
  RotateCcw,
  RotateCw,
  Search,
  Sliders,
  Sparkles,
  Tag,
  Trash2,
  Undo2,
  Upload,
} from 'lucide-react';
import type { BouwerTaal } from '../../shared/sitebouwer-model';
import {
  FOTO_CROP_VERHOUDINGEN,
  FOTO_FILTER_LABELS,
  FOTO_FILTER_NAMEN,
  STANDAARD_FOCAL_POINT,
  STANDAARD_FOTO_BEWERKING,
  berekenCropRectVoorVerhouding,
  bouwCanvasFilterCss,
  bouwVitrineMediaProxyUrl,
  fotoStudioRedo,
  fotoStudioReset,
  fotoStudioUndo,
  maakFotoStudioGeschiedenis,
  normaliseerFocalPoint,
  normaliseerMapPad,
  normaliseerMediaTags,
  pasFotoBewerkingToe,
  type FocalPoint,
  type FotoBewerkingSpec,
  type FotoCropVerhouding,
  type FotoFilterNaam,
  type FotoStudioStap,
} from '../../shared/sitebouwer-fotostudio-en-geo';

export interface MediaCatalogusItem {
  id: string;
  siteId: string;
  bestandsnaam: string;
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp' | 'image/avif' | 'image/gif';
  bytes: number;
  breedte: number | null;
  hoogte: number | null;
  altTekst: string;
  dataUri: string;
  sha256: string;
  aangemaaktOp: string;
  mapPad?: string;
  verwijderdOp?: string | null;
  tags?: string[];
  focalPoint?: FocalPoint;
  bewerkingen?: FotoBewerkingSpec;
  proxyUrl?: string;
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
  mappen?: readonly string[];
  totaalBytes: number;
  maxBytes?: number;
  maxAantal?: number;
  voorraad?: readonly MediaVoorraadPreset[];
  bezig?: boolean;
  onMaakMap?: (mapPad: string) => Promise<string[] | void> | void;
  onUploaden: (invoer: {
    siteId: string;
    bestandsnaam: string;
    dataBase64: string;
    altTekst: string;
    breedte?: number | null;
    hoogte?: number | null;
    mapPad?: string;
    tags?: string[];
    focalPoint?: FocalPoint;
    bewerkingen?: FotoBewerkingSpec;
  }) => Promise<void> | void;
  onVerwijderen: (mediaId: string) => Promise<void> | void;
  onWijzigAlt?: (mediaId: string, altTekst: string) => void;
  onWerkBij?: (
    mediaId: string,
    patch: {
      altTekst?: string;
      mapPad?: string;
      tags?: string[];
      focalPoint?: FocalPoint;
      bewerkingen?: FotoBewerkingSpec;
    },
  ) => Promise<void> | void;
  onNaarPrullenbak?: (mediaId: string) => Promise<void> | void;
  onHerstelUitPrullenbak?: (mediaId: string) => Promise<void> | void;
  onLeegPrullenbak?: () => Promise<void> | void;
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
    categorie: { uk: 'Природа', nl: 'Natuur' },
    achtergrond: 'linear-gradient(135deg, #ecfdf5 0%, #d1fae5 55%, #a7f3d0 100%)',
    tekstKleur: '#064e3b',
    accent: '#059669',
    alt: { uk: 'М’який світло-зелений абстрактний фон', nl: 'Zachte lichtgroene abstracte achtergrond' },
  },
];

const formatMb = (bytes: number): string => `${(bytes / (1024 * 1024)).toFixed(2)} MB`;

export default function BouwerMediaPaneel({
  taal,
  siteId,
  items,
  mappen,
  totaalBytes,
  maxBytes: _maxBytes = 25 * 1024 * 1024,
  maxAantal,
  voorraad = STANDAARD_VOORRAAD,
  bezig = false,
  onMaakMap,
  onUploaden,
  onVerwijderen,
  onWijzigAlt,
  onWerkBij,
  onNaarPrullenbak,
  onHerstelUitPrullenbak,
  onLeegPrullenbak,
  onInvoegenAfbeelding,
  onInvoegenVoorraad,
}: BouwerMediaPaneelProps) {
  const uk = taal === 'uk';
  const [tab, setTab] = useState<'bestanden' | 'prullenbak' | 'studio' | 'voorraad'>('bestanden');
  const [altConcept, setAltConcept] = useState('');
  const [lcpPrioriteit, setLcpPrioriteit] = useState(false);
  const [fout, setFout] = useState<string | null>(null);
  const [melding, setMelding] = useState<string | null>(null);

  // Локальні перевизначення метаданих (папки, теги, фокус, кошик) для миттєвої роботи в прев’ю
  const [bewerkteAlt, setBewerkteAlt] = useState<Record<string, string>>({});
  const [lokaalMappen, setLokaalMappen] = useState<Record<string, string>>({});
  const [lokaalTags, setLokaalTags] = useState<Record<string, string[]>>({});
  const [lokaalFocus, setLokaalFocus] = useState<Record<string, FocalPoint>>({});
  const [lokaalBewerkingen, setLokaalBewerkingen] = useState<Record<string, FotoBewerkingSpec>>({});
  const [lokaalPrullenbak, setLokaalPrullenbak] = useState<Record<string, boolean>>({});
  const [extraMappen, setExtraMappen] = useState<string[]>(() =>
    mappen && mappen.length > 0 ? [...new Set(['/', '/held', '/blog', '/producten', ...mappen])] : ['/', '/held', '/blog', '/producten'],
  );

  useEffect(() => {
    if (!mappen || mappen.length === 0) return;
    setExtraMappen((prev) => [...new Set([...prev, ...mappen])]);
  }, [mappen]);
  const [actieveMap, setActieveMap] = useState<string>('/');
  const [nieuweMapNaam, setNieuweMapNaam] = useState('');
  const [zoekTekst, setZoekTekst] = useState('');
  const [actieveTag, setActieveTag] = useState('');
  const [tagInvoerPerItem, setTagInvoerPerItem] = useState<Record<string, string>>({});
  const [focusEditId, setFocusEditId] = useState<string | null>(null);

  // Стан Фотостудії (HTML5 Canvas + Undo/Redo/Reset)
  const [studioItemId, setStudioItemId] = useState<string | null>(null);
  const [studioStap, setStudioStap] = useState<FotoStudioStap>(() => maakFotoStudioGeschiedenis());
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const heeftAantalLimiet = typeof maxAantal === 'number' && Number.isFinite(maxAantal) && maxAantal > 0;

  const verrijkteItems = useMemo(
    () =>
      items.map((it) => ({
        ...it,
        mapPad: lokaalMappen[it.id] ?? normaliseerMapPad(it.mapPad ?? '/'),
        tags: lokaalTags[it.id] ?? normaliseerMediaTags(it.tags ?? []),
        focalPoint: lokaalFocus[it.id] ?? normaliseerFocalPoint(it.focalPoint ?? STANDAARD_FOCAL_POINT),
        bewerkingen: lokaalBewerkingen[it.id] ?? it.bewerkingen,
        inPrullenbak: lokaalPrullenbak[it.id] ?? Boolean(it.verwijderdOp),
        altTekst: bewerkteAlt[it.id] ?? it.altTekst,
      })),
    [items, lokaalMappen, lokaalTags, lokaalFocus, lokaalBewerkingen, lokaalPrullenbak, bewerkteAlt],
  );

  const alleMappen = useMemo(() => {
    const s = new Set<string>(extraMappen);
    for (const it of verrijkteItems) {
      if (!it.inPrullenbak) s.add(it.mapPad);
    }
    return [...s].sort();
  }, [extraMappen, verrijkteItems]);

  const alleTags = useMemo(() => {
    const s = new Set<string>();
    for (const it of verrijkteItems) {
      if (it.inPrullenbak) continue;
      for (const tg of it.tags) s.add(tg);
    }
    return [...s].sort();
  }, [verrijkteItems]);

  const actieveItems = useMemo(() => {
    const q = zoekTekst.trim().toLowerCase();
    return verrijkteItems.filter((it) => {
      if (it.inPrullenbak) return false;
      if (actieveMap !== '/' && it.mapPad !== actieveMap && !it.mapPad.startsWith(`${actieveMap}/`)) return false;
      if (actieveTag && !it.tags.some((t) => t.toLowerCase() === actieveTag.toLowerCase())) return false;
      if (q) {
        const hit =
          it.bestandsnaam.toLowerCase().includes(q)
          || it.altTekst.toLowerCase().includes(q)
          || it.tags.some((t) => t.toLowerCase().includes(q));
        if (!hit) return false;
      }
      return true;
    });
  }, [verrijkteItems, actieveMap, actieveTag, zoekTekst]);

  const prullenbakItems = useMemo(
    () => verrijkteItems.filter((it) => it.inPrullenbak),
    [verrijkteItems],
  );

  const studioItem = useMemo(
    () => verrijkteItems.find((it) => it.id === studioItemId) ?? actieveItems[0] ?? null,
    [verrijkteItems, studioItemId, actieveItems],
  );

  useEffect(() => {
    if (tab !== 'studio' || !studioItem || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const img = new Image();
    img.onload = () => {
      const spec = studioStap.huidig;
      const sx = (spec.cropRect.x / 100) * img.naturalWidth;
      const sy = (spec.cropRect.y / 100) * img.naturalHeight;
      const sw = Math.max(1, (spec.cropRect.w / 100) * img.naturalWidth);
      const sh = Math.max(1, (spec.cropRect.h / 100) * img.naturalHeight);
      const rotatieRad = (spec.rotatieGraden * Math.PI) / 180;
      const draaiKwart = spec.rotatieGraden === 90 || spec.rotatieGraden === 270;
      const doelMax = 440;
      const br = draaiKwart ? sh : sw;
      const ho = draaiKwart ? sw : sh;
      const schaal = Math.min(1, doelMax / Math.max(br, ho));
      const cw = Math.max(40, Math.round(br * schaal));
      const ch = Math.max(40, Math.round(ho * schaal));

      canvas.width = cw;
      canvas.height = ch;
      ctx.save();
      ctx.clearRect(0, 0, cw, ch);
      ctx.filter = bouwCanvasFilterCss(spec);
      ctx.translate(cw / 2, ch / 2);
      ctx.rotate(rotatieRad);
      ctx.scale(spec.spiegelX ? -1 : 1, spec.spiegelY ? -1 : 1);
      const dw = Math.round(sw * schaal);
      const dh = Math.round(sh * schaal);
      ctx.drawImage(img, sx, sy, sw, sh, -dw / 2, -dh / 2, dw, dh);
      ctx.restore();
    };
    img.src = studioItem.dataUri;
  }, [tab, studioItem, studioStap]);

  const leesBestand = async (ev: ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    ev.target.value = '';
    if (!file) return;
    setFout(null);
    setMelding(null);

    if (file.size > 2 * 1024 * 1024) {
      setFout(uk ? 'Файл перевищує обмеження 2 МБ.' : 'Bestand is groter dan 2 MB.');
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
          mapPad: actieveMap,
        });
        setAltConcept('');
      } catch (err) {
        setFout(err instanceof Error ? err.message : String(err));
      }
    };
    reader.readAsDataURL(file);
  };

  const maakMapAan = () => {
    const pad = normaliseerMapPad(
      nieuweMapNaam.startsWith('/') ? nieuweMapNaam : `${actieveMap === '/' ? '' : actieveMap}/${nieuweMapNaam}`,
    );
    if (!pad || pad === '/') return;
    if (!extraMappen.includes(pad)) {
      setExtraMappen((prev) => [...prev, pad]);
    }
    setActieveMap(pad);
    setNieuweMapNaam('');
    if (onMaakMap) {
      void Promise.resolve(onMaakMap(pad))
        .then((opgeslagen) => {
          if (Array.isArray(opgeslagen) && opgeslagen.length > 0) {
            setExtraMappen((prev) => [...new Set([...prev, ...opgeslagen])]);
          }
        })
        .catch((err) => {
          setFout(err instanceof Error ? err.message : String(err));
        });
    }
  };

  const zetFocusKlik = (ev: MouseEvent<HTMLDivElement>, mediaId: string) => {
    const rect = ev.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const x = Math.max(0, Math.min(100, Math.round(((ev.clientX - rect.left) / rect.width) * 100)));
    const y = Math.max(0, Math.min(100, Math.round(((ev.clientY - rect.top) / rect.height) * 100)));
    const fp = { x, y };
    setLokaalFocus((prev) => ({ ...prev, [mediaId]: fp }));
    void onWerkBij?.(mediaId, { focalPoint: fp });
  };

  const voegTagToe = (mediaId: string, huidigeTags: string[]) => {
    const raw = (tagInvoerPerItem[mediaId] || '').trim();
    if (!raw) return;
    const volgende = normaliseerMediaTags([...huidigeTags, raw]);
    setLokaalTags((prev) => ({ ...prev, [mediaId]: volgende }));
    setTagInvoerPerItem((prev) => ({ ...prev, [mediaId]: '' }));
    void onWerkBij?.(mediaId, { tags: volgende });
  };

  const openFotostudioVoor = (it: MediaCatalogusItem) => {
    setStudioItemId(it.id);
    setStudioStap(maakFotoStudioGeschiedenis(it.bewerkingen ?? STANDAARD_FOTO_BEWERKING));
    setTab('studio');
  };

  const opslaanStudioRecept = async () => {
    if (!studioItem) return;
    setLokaalBewerkingen((prev) => ({ ...prev, [studioItem.id]: studioStap.huidig }));
    await onWerkBij?.(studioItem.id, { bewerkingen: studioStap.huidig });
    setMelding(uk ? 'Налаштування Фотостудії збережено неруйнівно.' : 'Fotostudio-bewerkingen niet-destructief opgeslagen.');
  };

  const exporteerCanvasKopie = async () => {
    if (!studioItem || !canvasRef.current) return;
    try {
      const dataUrl = canvasRef.current.toDataURL('image/png');
      const nieuwNaam = studioItem.bestandsnaam.replace(/(\.[^.]+)?$/, '-studio.png');
      await onUploaden({
        siteId,
        bestandsnaam: nieuwNaam,
        dataBase64: dataUrl,
        altTekst: studioItem.altTekst,
        breedte: canvasRef.current.width,
        hoogte: canvasRef.current.height,
        mapPad: studioItem.mapPad,
        tags: studioItem.tags,
        focalPoint: studioItem.focalPoint,
        bewerkingen: STANDAARD_FOTO_BEWERKING,
      });
      setMelding(uk ? 'Нову оброблену копію додано до медіатеки.' : 'Bewerkte kopie toegevoegd aan bibliotheek.');
    } catch (err) {
      setFout(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <section className='sb-nieuw-kaart' aria-label={uk ? 'Медіакаталог сайту' : 'Mediacatalogus van de site'}>
      <header className='sb-beheer-kop'>
        <div>
          <h3><ImageIcon size={18} /> {uk ? 'Медіатека та Фотостудія' : 'Mediabibliotheek & Fotostudio'}</h3>
          <p>
            {uk
              ? 'Папки, кошик, теги, точка фокусу, локальний Image-Proxy (0 €) та вбудована Canvas-фотостудія.'
              : 'Mappen, prullenbak, tags, focuspunt, lokale Image-Proxy (€ 0) en ingebouwde Canvas-fotostudio.'}
          </p>
        </div>
        <div className='sb-insp-tabs'>
          <button type='button' className={tab === 'bestanden' ? 'is-actief' : ''} onClick={() => setTab('bestanden')}>
            <Upload size={14} />{' '}
            {heeftAantalLimiet
              ? (uk ? `Файли (${actieveItems.length}/${maxAantal})` : `Bestanden (${actieveItems.length}/${maxAantal})`)
              : (uk ? `Файли (${actieveItems.length})` : `Bestanden (${actieveItems.length})`)}
          </button>
          <button type='button' className={tab === 'studio' ? 'is-actief' : ''} onClick={() => setTab('studio')}>
            <Sliders size={14} /> {uk ? 'Фотостудія' : 'Fotostudio'}
          </button>
          <button type='button' className={tab === 'prullenbak' ? 'is-actief' : ''} onClick={() => setTab('prullenbak')}>
            <Trash2 size={14} /> {uk ? `Кошик (${prullenbakItems.length})` : `Prullenbak (${prullenbakItems.length})`}
          </button>
          <button type='button' className={tab === 'voorraad' ? 'is-actief' : ''} onClick={() => setTab('voorraad')}>
            <Sparkles size={14} /> {uk ? 'Фони (6)' : 'Achtergronden (6)'}
          </button>
        </div>
      </header>

      <div className='sb-insp-veldengroep'>
        <small>
          {uk
            ? `У медіатеці: ${formatMb(totaalBytes)} · Файлів: ${actieveItems.length} · Без обмеження на кількість файлів`
            : `In mediabibliotheek: ${formatMb(totaalBytes)} · Bestanden: ${actieveItems.length} · Geen limiet op aantal bestanden`}
        </small>
      </div>

      {fout && (
        <div className='sb-fout-strook' role='alert'>
          <AlertTriangle size={15} /> {fout}
        </div>
      )}
      {melding && <div className='sb-status-toast'><span>{melding}</span></div>}

      {tab === 'bestanden' && (
        <div className='sb-insp-veldengroep'>
          {/* Дерево папок + пошук і фільтр тегів */}
          <div className='sb-media-mappen' aria-label={uk ? 'Папки медіатеки' : 'Mediamappen'}>
            {alleMappen.map((pad) => (
              <button
                key={pad}
                type='button'
                className={`sb-media-map-knop${actieveMap === pad ? ' is-actief' : ''}`}
                onClick={() => setActieveMap(pad)}
              >
                <Folder size={13} /> {pad === '/' ? (uk ? 'Усі файли (/)' : 'Alle bestanden (/)') : pad}
              </button>
            ))}
            <div className='sb-media-map-nieuw'>
              <input
                value={nieuweMapNaam}
                placeholder={uk ? 'Нова папка…' : 'Nieuwe map…'}
                aria-label={uk ? 'Назва нової папки' : 'Naam nieuwe map'}
                onChange={(e) => setNieuweMapNaam(e.target.value)}
              />
              <button type='button' className='secondary small' onClick={maakMapAan}>
                <FolderPlus size={13} />
              </button>
            </div>
          </div>

          <div className='sb-insp-grid2'>
            <label className='sb-veld'>
              <small><Search size={12} /> {uk ? 'Пошук за назвою, alt або тегом' : 'Zoeken op naam, alt of tag'}</small>
              <input
                value={zoekTekst}
                placeholder={uk ? 'Пошук зображення…' : 'Afbeelding zoeken…'}
                onChange={(e) => setZoekTekst(e.target.value)}
              />
            </label>
            <label className='sb-veld'>
              <small><Tag size={12} /> {uk ? 'Фільтр за тегом' : 'Filteren op tag'}</small>
              <select value={actieveTag} onChange={(e) => setActieveTag(e.target.value)}>
                <option value=''>{uk ? 'Усі теги' : 'Alle tags'}</option>
                {alleTags.map((tg) => (
                  <option key={tg} value={tg}>{tg}</option>
                ))}
              </select>
            </label>
          </div>

          <div className='sb-veld'>
            <label>
              {uk ? 'Опис нового зображення (alt для доступності й SEO)' : 'Alt-tekst voor nieuwe afbeelding (toegankelijkheid en SEO)'}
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
            <strong><Upload size={15} /> {uk ? `Завантажити у папку «${actieveMap}» (до 2 МБ)` : `Uploaden naar «${actieveMap}» (max. 2 MB)`}</strong>
            <span>PNG, JPEG, WebP, AVIF, GIF · {uk ? 'SVG та скрипти автоматично блокуються' : 'SVG en scripts worden geblokkeerd'}</span>
            <input
              type='file'
              accept='image/png,image/jpeg,image/webp,image/avif,image/gif'
              disabled={bezig || (heeftAantalLimiet && items.length >= (maxAantal as number))}
              onChange={(e) => void leesBestand(e)}
              style={{ display: 'none' }}
            />
          </label>

          {actieveItems.length === 0 ? (
            <div className='sb-leeg-kaart'>
              <ImageIcon size={24} />
              <span>{uk ? 'У цій папці чи за фільтром зображень немає.' : 'Geen afbeeldingen in deze map of selectie.'}</span>
            </div>
          ) : (
            <div className='sb-sites-rooster'>
              {actieveItems.map((it) => {
                const focusAan = focusEditId === it.id;
                const fp = it.focalPoint;
                return (
                  <article key={it.id} className='sb-site-kaart'>
                    <div
                      className={`sb-media-focus-doek${focusAan ? ' is-bewerken' : ''}`}
                      onClick={(ev) => {
                        if (focusAan) zetFocusKlik(ev, it.id);
                      }}
                      title={focusAan ? (uk ? 'Клацніть на зображенні, щоб задати центр фокусу' : 'Klik om het focuspunt te verplaatsen') : undefined}
                    >
                      <img
                        src={
                          it.proxyUrl
                          || (it.id
                            ? bouwVitrineMediaProxyUrl(it.id, {
                                w: 320,
                                h: 220,
                                focusX: fp.x,
                                focusY: fp.y,
                                naam: it.bestandsnaam,
                              })
                            : it.dataUri)
                        }
                        onError={(ev) => {
                          if (it.dataUri && ev.currentTarget.src !== it.dataUri) {
                            ev.currentTarget.src = it.dataUri;
                          }
                        }}
                        alt={it.altTekst || it.bestandsnaam}
                        loading='lazy'
                        style={{
                          width: '100%',
                          height: '140px',
                          objectFit: 'cover',
                          objectPosition: `${fp.x}% ${fp.y}%`,
                          borderRadius: '10px',
                          filter: it.bewerkingen ? bouwCanvasFilterCss(it.bewerkingen) : undefined,
                        }}
                      />
                      {focusAan && (
                        <span
                          className='sb-media-focus-stip'
                          style={{ left: `${fp.x}%`, top: `${fp.y}%` }}
                          aria-hidden='true'
                        />
                      )}
                    </div>
                    <div>
                      <strong>{it.bestandsnaam}</strong>
                      <small style={{ display: 'block', opacity: 0.75 }}>
                        {it.mimeType} · {Math.max(1, Math.round(it.bytes / 1024))} KB
                        {it.breedte && it.hoogte ? ` · ${it.breedte}×${it.hoogte}` : ''}
                        {` · ${uk ? 'Фокус' : 'Focus'}: ${fp.x}%, ${fp.y}%`}
                      </small>
                    </div>

                    <div className='sb-insp-grid2'>
                      <label className='sb-veld'>
                        <small>{uk ? 'Папка' : 'Map'}</small>
                        <select
                          value={it.mapPad}
                          onChange={(e) => {
                            const pad = normaliseerMapPad(e.target.value);
                            setLokaalMappen((prev) => ({ ...prev, [it.id]: pad }));
                            void onWerkBij?.(it.id, { mapPad: pad });
                          }}
                        >
                          {alleMappen.map((pad) => (
                            <option key={pad} value={pad}>{pad}</option>
                          ))}
                        </select>
                      </label>
                      <div className='sb-veld'>
                        <small>{uk ? 'Точка фокусу' : 'Focuspunt'}</small>
                        <button
                          type='button'
                          className={`secondary small${focusAan ? ' is-actief' : ''}`}
                          onClick={() => setFocusEditId(focusAan ? null : it.id)}
                        >
                          <Crosshair size={13} /> {focusAan ? (uk ? 'Готово' : 'Klaar') : `${fp.x}% / ${fp.y}%`}
                        </button>
                      </div>
                    </div>

                    <label className='sb-veld'>
                      <small>{uk ? 'Alt-текст зображення' : 'Alt-tekst van afbeelding'}</small>
                      <input
                        value={it.altTekst}
                        onChange={(e) => {
                          const v = e.target.value;
                          setBewerkteAlt((prev) => ({ ...prev, [it.id]: v }));
                          onWijzigAlt?.(it.id, v);
                        }}
                        onBlur={() => {
                          if (!onWijzigAlt && bewerkteAlt[it.id] !== undefined) {
                            void onWerkBij?.(it.id, { altTekst: bewerkteAlt[it.id] });
                          }
                        }}
                      />
                    </label>

                    <div className='sb-media-tags'>
                      {it.tags.map((tg) => (
                        <button
                          key={tg}
                          type='button'
                          className='sb-media-tag-chip'
                          title={uk ? 'Видалити тег' : 'Tag verwijderen'}
                          onClick={() => {
                            const volgende = it.tags.filter((x) => x !== tg);
                            setLokaalTags((prev) => ({ ...prev, [it.id]: volgende }));
                            void onWerkBij?.(it.id, { tags: volgende });
                          }}
                        >
                          #{tg} ×
                        </button>
                      ))}
                      <div className='sb-media-tag-invoer'>
                        <input
                          value={tagInvoerPerItem[it.id] || ''}
                          placeholder={uk ? '+ тег' : '+ tag'}
                          onChange={(e) => setTagInvoerPerItem((prev) => ({ ...prev, [it.id]: e.target.value }))}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              voegTagToe(it.id, it.tags);
                            }
                          }}
                        />
                        <button type='button' className='secondary small' onClick={() => voegTagToe(it.id, it.tags)}>
                          <Plus size={12} />
                        </button>
                      </div>
                    </div>

                    <div className='sb-nieuw-acties'>
                      <button
                        type='button'
                        className='primary'
                        onClick={() => onInvoegenAfbeelding(it, lcpPrioriteit)}
                      >
                        <Plus size={14} /> {uk ? 'Вставити' : 'Invoegen'}
                      </button>
                      <button
                        type='button'
                        className='secondary'
                        aria-label={uk ? `Фотостудія: ${it.bestandsnaam}` : `Fotostudio: ${it.bestandsnaam}`}
                        onClick={() => openFotostudioVoor(it)}
                      >
                        <Crop size={14} />
                      </button>
                      <button
                        type='button'
                        className='secondary'
                        aria-label={uk ? `У кошик: ${it.bestandsnaam}` : `Naar prullenbak: ${it.bestandsnaam}`}
                        onClick={() => {
                          setLokaalPrullenbak((prev) => ({ ...prev, [it.id]: true }));
                          if (onNaarPrullenbak) void onNaarPrullenbak(it.id);
                          else void onVerwijderen(it.id);
                        }}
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

      {tab === 'studio' && (
        <div className='sb-fotostudio'>
          {!studioItem ? (
            <div className='sb-leeg-kaart'>
              <Sliders size={24} />
              <span>{uk ? 'Завантажте або оберіть зображення для Фотостудії.' : 'Upload of kies eerst een afbeelding voor de Fotostudio.'}</span>
            </div>
          ) : (
            <>
              <div className='sb-fotostudio-kop'>
                <strong>{studioItem.bestandsnaam}</strong>
                <div className='sb-fotostudio-acties'>
                  <button
                    type='button'
                    className='secondary small'
                    disabled={studioStap.verleden.length === 0}
                    onClick={() => setStudioStap((s) => fotoStudioUndo(s))}
                  >
                    <Undo2 size={13} /> {uk ? 'Назад' : 'Ongedaan'}
                  </button>
                  <button
                    type='button'
                    className='secondary small'
                    disabled={studioStap.toekomst.length === 0}
                    onClick={() => setStudioStap((s) => fotoStudioRedo(s))}
                  >
                    <Redo2 size={13} /> {uk ? 'Повернути' : 'Opnieuw'}
                  </button>
                  <button
                    type='button'
                    className='secondary small'
                    onClick={() => setStudioStap((s) => fotoStudioReset(s))}
                  >
                    {uk ? 'Скинути' : 'Herstellen'}
                  </button>
                </div>
              </div>

              <div className='sb-fotostudio-canvas-wrap'>
                <canvas ref={canvasRef} className='sb-fotostudio-canvas' />
              </div>

              <div className='sb-insp-veldengroep'>
                <small>{uk ? 'Пропорція обрізання' : 'Bijsnijdverhouding'}</small>
                <div className='sb-fotostudio-acties'>
                  {FOTO_CROP_VERHOUDINGEN.map((verh: FotoCropVerhouding) => (
                    <button
                      key={verh}
                      type='button'
                      className={`secondary small${studioStap.huidig.verhouding === verh ? ' is-actief' : ''}`}
                      onClick={() => {
                        const rect = berekenCropRectVoorVerhouding(
                          verh,
                          studioItem.breedte ?? 1600,
                          studioItem.hoogte ?? 900,
                        );
                        setStudioStap((s) => pasFotoBewerkingToe(s, { verhouding: verh, cropRect: rect }));
                      }}
                    >
                      {verh === 'vrij' ? (uk ? 'Довільна' : 'Vrij') : verh}
                    </button>
                  ))}
                  <button
                    type='button'
                    className='secondary small'
                    onClick={() => setStudioStap((s) => pasFotoBewerkingToe(s, { rotatieGraden: (s.huidig.rotatieGraden + 270) % 360 }))}
                    aria-label={uk ? 'Повернути ліворуч 90°' : '90° linksom draaien'}
                  >
                    <RotateCcw size={13} /> -90°
                  </button>
                  <button
                    type='button'
                    className='secondary small'
                    onClick={() => setStudioStap((s) => pasFotoBewerkingToe(s, { rotatieGraden: (s.huidig.rotatieGraden + 90) % 360 }))}
                    aria-label={uk ? 'Повернути праворуч 90°' : '90° rechtsom draaien'}
                  >
                    <RotateCw size={13} /> +90°
                  </button>
                  <button
                    type='button'
                    className={`secondary small${studioStap.huidig.spiegelX ? ' is-actief' : ''}`}
                    onClick={() => setStudioStap((s) => pasFotoBewerkingToe(s, { spiegelX: !s.huidig.spiegelX }))}
                    aria-label={uk ? 'Віддзеркалити по горизонталі' : 'Horizontaal spiegelen'}
                  >
                    <FlipHorizontal size={13} />
                  </button>
                  <button
                    type='button'
                    className={`secondary small${studioStap.huidig.spiegelY ? ' is-actief' : ''}`}
                    onClick={() => setStudioStap((s) => pasFotoBewerkingToe(s, { spiegelY: !s.huidig.spiegelY }))}
                    aria-label={uk ? 'Віддзеркалити по вертикалі' : 'Verticaal spiegelen'}
                  >
                    <FlipVertical size={13} />
                  </button>
                </div>

                <div className='sb-insp-grid2'>
                  <label className='sb-veld'>
                    <small>{uk ? `Яскравість (${studioStap.huidig.helderheid}%)` : `Helderheid (${studioStap.huidig.helderheid}%)`}</small>
                    <input
                      type='range'
                      min={20}
                      max={200}
                      value={studioStap.huidig.helderheid}
                      onChange={(e) => setStudioStap((s) => pasFotoBewerkingToe(s, { helderheid: Number(e.target.value) }))}
                    />
                  </label>
                  <label className='sb-veld'>
                    <small>{uk ? `Контраст (${studioStap.huidig.contrast}%)` : `Contrast (${studioStap.huidig.contrast}%)`}</small>
                    <input
                      type='range'
                      min={20}
                      max={200}
                      value={studioStap.huidig.contrast}
                      onChange={(e) => setStudioStap((s) => pasFotoBewerkingToe(s, { contrast: Number(e.target.value) }))}
                    />
                  </label>
                  <label className='sb-veld'>
                    <small>{uk ? `Насиченість (${studioStap.huidig.verzadiging}%)` : `Verzadiging (${studioStap.huidig.verzadiging}%)`}</small>
                    <input
                      type='range'
                      min={0}
                      max={200}
                      value={studioStap.huidig.verzadiging}
                      onChange={(e) => setStudioStap((s) => pasFotoBewerkingToe(s, { verzadiging: Number(e.target.value) }))}
                    />
                  </label>
                  <label className='sb-veld'>
                    <small>{uk ? `Теплота (${studioStap.huidig.warmte})` : `Warmte (${studioStap.huidig.warmte})`}</small>
                    <input
                      type='range'
                      min={-100}
                      max={100}
                      value={studioStap.huidig.warmte}
                      onChange={(e) => setStudioStap((s) => pasFotoBewerkingToe(s, { warmte: Number(e.target.value) }))}
                    />
                  </label>
                </div>

                <label className='sb-veld'>
                  <small>{uk ? 'Пресет фільтра' : 'Filterpreset'}</small>
                  <select
                    value={studioStap.huidig.filterNaam}
                    onChange={(e) => setStudioStap((s) => pasFotoBewerkingToe(s, { filterNaam: e.target.value as FotoFilterNaam }))}
                  >
                    {FOTO_FILTER_NAMEN.map((fn) => (
                      <option key={fn} value={fn}>{FOTO_FILTER_LABELS[fn][taal]}</option>
                    ))}
                  </select>
                </label>

                <div className='sb-nieuw-acties'>
                  <button type='button' className='secondary' onClick={() => void opslaanStudioRecept()}>
                    <Check size={14} /> {uk ? 'Зберегти рецепт' : 'Recept opslaan'}
                  </button>
                  <button type='button' className='primary' onClick={() => void exporteerCanvasKopie()}>
                    <Plus size={14} /> {uk ? 'Експортувати оброблене фото' : 'Bewerkte kopie opslaan'}
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {tab === 'prullenbak' && (
        <div className='sb-insp-veldengroep'>
          <div className='sb-beheer-kop'>
            <small>
              {uk
                ? 'Видалені файли зберігаються у кошику до остаточного очищення.'
                : 'Verwijderde bestanden blijven in de prullenbak tot ze definitief worden gewist.'}
            </small>
            {prullenbakItems.length > 0 && (
              <button
                type='button'
                className='secondary small'
                onClick={() => {
                  const ids = prullenbakItems.map((x) => x.id);
                  if (onLeegPrullenbak) {
                    void onLeegPrullenbak();
                  } else {
                    for (const id of ids) void onVerwijderen(id);
                  }
                }}
              >
                <Trash2 size={13} /> {uk ? 'Очистити кошик' : 'Prullenbak legen'}
              </button>
            )}
          </div>
          {prullenbakItems.length === 0 ? (
            <div className='sb-leeg-kaart'>
              <Trash2 size={22} />
              <span>{uk ? 'Кошик порожній.' : 'De prullenbak is leeg.'}</span>
            </div>
          ) : (
            <div className='sb-sites-rooster'>
              {prullenbakItems.map((it) => (
                <article key={it.id} className='sb-site-kaart sb-media-prullenbak'>
                  <strong>{it.bestandsnaam}</strong>
                  <small>{it.mapPad} · {Math.max(1, Math.round(it.bytes / 1024))} KB</small>
                  <div className='sb-nieuw-acties'>
                    <button
                      type='button'
                      className='secondary small'
                      onClick={() => {
                        setLokaalPrullenbak((prev) => ({ ...prev, [it.id]: false }));
                        void onHerstelUitPrullenbak?.(it.id);
                      }}
                    >
                      {uk ? 'Відновити' : 'Herstellen'}
                    </button>
                    <button
                      type='button'
                      className='secondary small'
                      onClick={() => void onVerwijderen(it.id)}
                    >
                      <Trash2 size={13} /> {uk ? 'Назавжди' : 'Definitief'}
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
