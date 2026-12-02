// «Мої файли» — головне робоче полотно простору Хмара: хлібні крихти з перетягуванням, пошук, фільтри типів/міток/обраного/архіву,
// усі 8 режимів відображення (список, сітка, галерея, за датами, за категоріями, за справами, за джерелом, за мітками),
// групові операції (Shift = діапазон), клавіатурне контекстне меню (.cvn-ctx із getBoundingClientRect при clientX === 0, ArrowDown / ArrowUp і поверненням фокуса),
// завантаження дерев тек, 0-байтні файли, архіви, кошик на 30 днів, версії, панель деталей та захищені посилання.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive, ArrowDownUp, ArrowUpDown, Folder, FolderPlus, FolderUp, Link2,
  LoaderCircle, Scissors, Search, Share2, Star, Trash2, Upload, X,
} from 'lucide-react';
import {
  CLOUD_WEERGAVE_MODI,
  type CloudWeergaveModus,
} from '../../../shared/cloud-slimme-model';
import {
  CLOUD_SORTERING, CLOUD_SOORT_LABEL, CLOUD_VNEXT_LIMIETEN, cloudTekst, schoneNaam, schoneTag, veiligUploadMime,
  type CloudBestand, type CloudMap, type CloudSoort, type CloudSortering,
} from '../../../shared/cloud-vnext-model';
import type { CloudTaakSoort } from '../../../shared/cloud-overdracht-model';
import BestandKaart, { BestandRij, type BestandActies } from '../BestandKaart';
import { cloudClient, type DelenDoelSamenvatting, type Lijst } from '../cloud-client';
import type { OnderdeelProps } from '../CloudPagina';
import DeelVenster, { type DeelVensterDoel } from '../DeelVenster';
import DetailPaneel from '../DetailPaneel';
import { bewaarBlob, cloudFoutTekst, isBouwFout, sessieLees, sessieNeem, sessieZet, vanB64 } from '../hulp';
import Laag from '../Laag';
import MapKiezer from '../MapKiezer';
import { leesDropBoom, leesMapInputFiles, verwerkBoomUpload } from '../map-upload-hulp';
import UploadBeheer from '../UploadBeheer';
import { bronVanFile, overdrachten, preflightNaarDienst } from '../overdracht-beheer';
import WeergaveKiezer, { groepeerBestanden } from '../WeergaveKiezer';
import { bytesTekst, tr, type Lang } from '../tekst';

type Vraag = {
  mapId?: string;
  zoek: string;
  soort: CloudSoort | '';
  tag: string;
  favoriet: boolean;
  prullenbak: boolean;
  gearchiveerd: boolean;
  workspaceId: string;
  sorteer: CloudSortering;
  oplopend: boolean;
};
type LaagStaat =
  | { t: 'nieuwe-map' } | { t: 'map-hernoem'; m: CloudMap } | { t: 'map-weg'; m: CloudMap }
  | { t: 'hernoem'; b: CloudBestand } | { t: 'tags'; b: CloudBestand } | { t: 'versies'; b: CloudBestand }
  | { t: 'verplaats'; ids: string[] } | { t: 'definitief'; ids: string[] } | { t: 'naar-drive'; b: CloudBestand };
const SORTEER_LABEL: Record<CloudSortering, [string, string]> = { naam: ['Назва', 'Naam'], datum: ['Дата', 'Datum'], grootte: ['Розмір', 'Grootte'], soort: ['Тип', 'Soort'] };
const SOORTEN = Object.keys(CLOUD_SOORT_LABEL) as CloudSoort[];

const mapInvoerAttributen: Record<string, string> = { webkitdirectory: '', directory: '' };

function leesGeldigeWeergave(): CloudWeergaveModus {
  const opgeslagen = sessieLees('cvn-weergave');
  return (CLOUD_WEERGAVE_MODI as readonly string[]).includes(opgeslagen)
    ? (opgeslagen as CloudWeergaveModus)
    : 'raster';
}

export default function Bestanden({ lang, smal, ov, vernieuw, toon }: OnderdeelProps) {
  const [vraag, setVraag] = useState<Vraag>(() => ({
    mapId: undefined,
    zoek: '',
    soort: '',
    tag: '',
    favoriet: sessieNeem('cvn-favoriet') === '1',
    prullenbak: sessieNeem('cvn-prullenbak') === '1',
    gearchiveerd: sessieNeem('cvn-archief') === '1',
    workspaceId: sessieLees('cvn-ws-filter'),
    sorteer: 'naam',
    oplopend: true,
  }));
  const [zoekVeld, setZoekVeld] = useState('');
  const [tagVeld, setTagVeld] = useState('');
  const [lijst, setLijst] = useState<Lijst | null>(null);
  const [bestanden, setBestanden] = useState<CloudBestand[]>([]);
  const [deelPerDoel, setDeelPerDoel] = useState<Record<string, DelenDoelSamenvatting>>({});
  const [laden, setLaden] = useState(true);
  const [meerLaden, setMeerLaden] = useState(false);
  const [fout, setFout] = useState('');
  const [bouw, setBouw] = useState(false);
  const [weergave, setWeergave] = useState<CloudWeergaveModus>(leesGeldigeWeergave);
  const [selectie, setSelectie] = useState<string[]>([]);
  const [ctx, setCtx] = useState<{ x: number; y: number; b?: CloudBestand; m?: CloudMap } | null>(null);
  const [laag, setLaag] = useState<LaagStaat | null>(null);
  const [detail, setDetail] = useState<CloudBestand | null>(null);
  const [deelDoel, setDeelDoel] = useState<DeelVensterDoel | null>(null);
  const [besig, setBesig] = useState(false);
  const [sleepTel, setSleepTel] = useState(0);
  const [sleepDoel, setSleepDoel] = useState('');
  const anker = useRef<string | null>(null);
  const wortel = useRef<HTMLElement | null>(null);
  const ctxRef = useRef<HTMLDivElement | null>(null);
  const ctxAnkerKnopRef = useRef<HTMLElement | null>(null);
  const bestandInput = useRef<HTMLInputElement | null>(null);
  const mapInput = useRef<HTMLInputElement | null>(null);
  const generatie = useRef(0);

  const laadDeelTellers = useCallback(() => {
    void cloudClient.delenOverzicht()
      .then((d) => setDeelPerDoel(d.perDoel || {}))
      .catch(() => undefined);
  }, []);

  const laad = useCallback(async (vervolg?: string) => {
    const g = ++generatie.current;
    if (vervolg) setMeerLaden(true); else setLaden(true);
    try {
      const r = await cloudClient.bestanden({
        mapId: vraag.mapId,
        zoek: vraag.zoek || undefined,
        soort: vraag.soort || undefined,
        tag: vraag.tag || undefined,
        favoriet: vraag.favoriet || undefined,
        prullenbak: vraag.prullenbak || undefined,
        gearchiveerd: vraag.gearchiveerd ? true : undefined,
        workspaceId: vraag.workspaceId || undefined,
        sorteer: vraag.sorteer,
        oplopend: vraag.oplopend,
        token: vervolg || undefined,
      });
      if (g !== generatie.current) return;
      setBouw(false); setFout(''); setLijst(r);
      setBestanden((oud) => (vervolg ? [...oud, ...r.bestanden] : r.bestanden));
      if (!vervolg) { setSelectie([]); anker.current = null; }
      laadDeelTellers();
    } catch (e) {
      if (g !== generatie.current) return;
      if (isBouwFout(e)) { setBouw(true); setFout(''); setLijst(null); setBestanden([]); }
      else setFout(cloudFoutTekst(lang, e));
    } finally { if (g === generatie.current) { setLaden(false); setMeerLaden(false); } }
  }, [vraag, lang, laadDeelTellers]);
  useEffect(() => { void laad(); }, [laad]);
  const laadRef = useRef(laad); useEffect(() => { laadRef.current = laad; });
  const herlaad = useCallback(() => { void laadRef.current(); void vernieuw(); }, [vernieuw]);

  useEffect(() => {
    const open = sessieNeem('cvn-open');
    if (open) {
      let b: CloudBestand | null = null;
      try { const p = JSON.parse(open) as CloudBestand; if (p && typeof p === 'object' && p.id) b = p; } catch { /* текстовий ідентифікатор */ }
      if (b) setDetail(b);
      else if (/^[\x21-\x7e]{1,200}$/.test(open)) {
        void cloudClient.bestanden({ id: open })
          .then((l) => { if (l.bestanden[0]) setDetail(l.bestanden[0]); else toon(tr(lang, 'Файл не знайдено: можливо, його видалено або він належить іншому простору.', 'Bestand niet gevonden: misschien verwijderd of van een andere ruimte.')); })
          .catch((e) => toon(cloudFoutTekst(lang, e)));
      }
    }
    if (sessieNeem('cvn-nieuwe-map') === '1') setLaag({ t: 'nieuwe-map' });
  }, []);

  useEffect(() => {
    const opSnelfilter = (ev: Event) => {
      const f = (ev as CustomEvent<string>).detail;
      if (f === 'alle') setVraag((v) => ({ ...v, mapId: undefined, favoriet: false, prullenbak: false, gearchiveerd: false, workspaceId: '' }));
      else if (f === 'favorieten') setVraag((v) => ({ ...v, favoriet: true, prullenbak: false, gearchiveerd: false }));
      else if (f === 'archief') setVraag((v) => ({ ...v, gearchiveerd: true, prullenbak: false, favoriet: false }));
      else if (f === 'prullenbak') setVraag((v) => ({ ...v, prullenbak: true, gearchiveerd: false, favoriet: false, mapId: undefined }));
    };
    window.addEventListener('cvn:snelfilter', opSnelfilter);
    return () => window.removeEventListener('cvn:snelfilter', opSnelfilter);
  }, []);

  const voegToe = useCallback((files: ArrayLike<File>, mapId: string | null) => {
    let heeftLeeg = false;
    for (const f of Array.from(files)) {
      if (f.size === 0) {
        heeftLeeg = true;
        void cloudClient.bestandNieuwLeeg(f.name, veiligUploadMime(f.type, f.name), mapId)
          .then((b) => { toon(tr(lang, `Завантажено: ${b.naam}`, `Geüpload: ${b.naam}`)); herlaad(); })
          .catch((e) => setFout(cloudFoutTekst(lang, e)));
      } else {
        overdrachten().voegUploadToe(bronVanFile(f), mapId);
      }
    }
    if (heeftLeeg) void vernieuw();
  }, [lang, toon, herlaad, vernieuw]);

  const startMapUpload = useCallback(async (files: ArrayLike<File>, mapId: string | null) => {
    const stukken = leesMapInputFiles(files);
    if (!stukken.length) return;
    setFout('');
    try {
      const uit = await verwerkBoomUpload(stukken, mapId);
      toon(tr(
        lang,
        `Теку додано: створено підтек — ${uit.aangemaakteMappen}, файлів у черзі — ${uit.bestandenGeplaatst}.`,
        `Map toegevoegd: ${uit.aangemaakteMappen} submappen aangemaakt, ${uit.bestandenGeplaatst} bestanden geplaatst.`,
      ));
      herlaad();
    } catch (e) {
      setFout(cloudFoutTekst(lang, e));
    }
  }, [lang, toon, herlaad]);

  useEffect(() => overdrachten().opKlaar((b) => { toon(tr(lang, `Завантажено: ${b.naam}`, `Geüpload: ${b.naam}`)); herlaad(); }), [lang, toon, herlaad]);

  const kies = (b: CloudBestand, metShift: boolean) => {
    setSelectie((sel) => {
      if (metShift && anker.current) {
        const ids = bestanden.map((x) => x.id); const a = ids.indexOf(anker.current); const z = ids.indexOf(b.id);
        if (a >= 0 && z >= 0) { const [van, tot] = a < z ? [a, z] : [z, a]; return Array.from(new Set([...sel, ...ids.slice(van, tot + 1)])); }
      }
      anker.current = b.id;
      return sel.includes(b.id) ? sel.filter((x) => x !== b.id) : [...sel, b.id];
    });
  };
  useEffect(() => {
    if (!selectie.length) return;
    const f = (e: KeyboardEvent) => { if (e.key === 'Escape' && !ctx && !laag && !detail && !deelDoel) setSelectie([]); };
    window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f);
  }, [selectie.length, ctx, laag, detail, deelDoel]);

  const doe = async (werk: () => Promise<void>, melding?: string) => {
    setBesig(true); setFout('');
    try { await werk(); if (melding) toon(melding); setLaag(null); setCtx(null); herlaad(); }
    catch (e) { setFout(cloudFoutTekst(lang, e)); }
    finally { setBesig(false); }
  };
  const verplaatsIds = (ids: string[], mapId: string | null) => doe(async () => { await cloudClient.bestandVerplaats(ids, mapId); setSelectie([]); }, tr(lang, `Переміщено: ${ids.length}`, `Verplaatst: ${ids.length}`));
  const favorietZet = (ids: string[], aan: boolean) => doe(async () => { await cloudClient.bestandFavoriet(ids, aan); }, aan ? tr(lang, 'Додано до обраного.', 'Aan favorieten toegevoegd.') : tr(lang, 'Прибрано з обраного.', 'Uit favorieten gehaald.'));
  const archiveerZet = (id: string, aan: boolean) => doe(async () => { await cloudClient.bestandArchiveer(id, aan); }, aan ? tr(lang, 'Переміщено до архіву.', 'Gearchiveerd.') : tr(lang, 'Повернуто з архіву.', 'Uit archief gehaald.'));
  const naarKosh = (ids: string[]) => doe(async () => { await cloudClient.naarPrullenbak(ids); setSelectie([]); }, tr(lang, `У кошику (30 днів): ${ids.length}`, `In de prullenbak (30 dagen): ${ids.length}`));
  const herstelIds = (ids: string[]) => doe(async () => { await cloudClient.herstel(ids); setSelectie([]); }, tr(lang, `Відновлено: ${ids.length}`, `Hersteld: ${ids.length}`));
  const downloadBestand = async (b: CloudBestand) => {
    setFout('');
    if (b.bytes > CLOUD_VNEXT_LIMIETEN.downloadMaxBytes) {
      overdrachten().voegDownloadToe({ id: b.id, naam: b.naam, bytes: b.bytes }, (blob) => bewaarBlob(blob.naam || b.naam, new Blob([blob.bytes as unknown as BlobPart], { type: blob.mime })));
      toon(tr(lang, 'Завантаження триває частинами у фоні — переглядайте стан у «Передачах».', 'Het downloaden loopt in delen op de achtergrond — volg het bij «Overdrachten».'));
      return;
    }
    try { const d = await cloudClient.download(b.id); bewaarBlob(d.naam || b.naam, new Blob([vanB64(d.data) as unknown as BlobPart], { type: d.mime || 'application/octet-stream' })); }
    catch (e) { setFout(cloudFoutTekst(lang, e)); }
  };

  const metPcBestanden = (e: React.DragEvent) => Array.from(e.dataTransfer.types).includes('Files');
  const metKaarten = (e: React.DragEvent) => Array.from(e.dataTransfer.types).includes('text/plain');
  const leesIds = (e: React.DragEvent): string[] => {
    try { const d = JSON.parse(e.dataTransfer.getData('text/plain') || '{}') as { ids?: unknown }; return Array.isArray(d.ids) ? d.ids.map(String) : []; } catch { return []; }
  };
  const doelDrop = (mapId: string | null) => ({
    onDragOver: (e: React.DragEvent) => { if (metKaarten(e) && !metPcBestanden(e)) { e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'move'; setSleepDoel(mapId ?? 'wortel'); } },
    onDragLeave: () => setSleepDoel(''),
    onDrop: (e: React.DragEvent) => { if (!metKaarten(e)) return; e.preventDefault(); e.stopPropagation(); setSleepDoel(''); const ids = leesIds(e); if (ids.length) void verplaatsIds(ids, mapId); },
  });

  const behandelDropOpVlak = (e: React.DragEvent) => {
    if (!metPcBestanden(e)) return;
    e.preventDefault();
    setSleepTel(0);
    if (vraag.prullenbak) return;
    const doelMap = vraag.mapId ?? null;
    const ruweFiles = e.dataTransfer.files;
    if (e.dataTransfer.items && e.dataTransfer.items.length > 0) {
      void leesDropBoom(e.dataTransfer)
        .then(async (uit) => {
          if (uit.heeftMappen) {
            const res = await verwerkBoomUpload(uit.stukken, doelMap, uit.legeMappen);
            toon(tr(
              lang,
              `Структуру перетягнуто: підтек — ${res.aangemaakteMappen}, файлів — ${res.bestandenGeplaatst}.`,
              `Structuur geplaatst: ${res.aangemaakteMappen} mappen, ${res.bestandenGeplaatst} bestanden.`,
            ));
            herlaad();
          } else if (uit.stukken.length) {
            voegToe(uit.stukken.map((s) => s.file), doelMap);
          } else if (ruweFiles.length) {
            voegToe(ruweFiles, doelMap);
          }
        })
        .catch((err) => setFout(cloudFoutTekst(lang, err)));
      return;
    }
    if (e.dataTransfer.files.length) voegToe(e.dataTransfer.files, doelMap);
  };

  // Клавіатурне та мишаче відкриття контекстного меню з прив’язкою до кнопки виклику при clientX === 0 (CLD-UI-023, L1-066, L2-093)
  const openCtx = (e: React.MouseEvent, b?: CloudBestand, m?: CloudMap) => {
    const host = wortel.current?.getBoundingClientRect();
    if (!host) return;
    const knop = e.currentTarget instanceof HTMLElement ? e.currentTarget : null;
    ctxAnkerKnopRef.current = knop;
    let x = e.clientX - host.left;
    let y = e.clientY - host.top;
    if (e.clientX === 0 && e.clientY === 0 && knop) {
      const knopRect = knop.getBoundingClientRect();
      x = knopRect.left - host.left;
      y = knopRect.bottom - host.top + 4;
    }
    setCtx({
      x: Math.max(4, Math.min(x, Math.max(4, host.width - 234))),
      y: Math.max(4, y),
      b,
      m,
    });
  };

  useEffect(() => {
    if (!ctx) return;
    const eersteKnop = ctxRef.current?.querySelector<HTMLButtonElement>('button[role="menuitem"]');
    eersteKnop?.focus();

    const sluitMuis = () => setCtx(null);
    const toets = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setCtx(null);
        ctxAnkerKnopRef.current?.focus();
        return;
      }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        const knoppen = Array.from(ctxRef.current?.querySelectorAll<HTMLButtonElement>('button[role="menuitem"]') || []);
        if (!knoppen.length) return;
        e.preventDefault();
        const huidigIdx = knoppen.indexOf(document.activeElement as HTMLButtonElement);
        const volgendeIdx =
          e.key === 'ArrowDown'
            ? (huidigIdx + 1) % knoppen.length
            : (huidigIdx - 1 + knoppen.length) % knoppen.length;
        knoppen[volgendeIdx]?.focus();
      }
    };
    window.addEventListener('mousedown', sluitMuis);
    window.addEventListener('keydown', toets);
    return () => {
      window.removeEventListener('mousedown', sluitMuis);
      window.removeEventListener('keydown', toets);
    };
  }, [ctx]);

  const acties = (b: CloudBestand): BestandActies => ({
    lang,
    b,
    gekozen: selectie.includes(b.id),
    keuzestand: selectie.length > 0,
    prullenbak: vraag.prullenbak,
    galerijModus: weergave === 'galerij',
    deelInfo: deelPerDoel[b.id],
    onOpen: setDetail,
    onKies: kies,
    onFavoriet: (x) => void favorietZet([x.id], !x.favoriet),
    onDeel: (x) => setDeelDoel({ soort: 'bestand', bestand: x }),
    onMeer: (x, e) => openCtx(e, x),
    sleepIds: (x) => (selectie.includes(x.id) ? selectie : [x.id]),
  });

  const zaakTitels = useMemo(() => {
    const kaart: Record<string, string> = {};
    for (const w of ov?.workspaces || []) kaart[w.id] = w.titel;
    for (const z of ov?.zaken || []) kaart[z.id] = z.titel;
    return kaart;
  }, [ov]);

  const gegroepeerd = useMemo(
    () => groepeerBestanden(bestanden, weergave, lang, zaakTitels),
    [bestanden, weergave, lang, zaakTitels],
  );

  const wsTitel = (id: string | null) => (id ? zaakTitels[id] || tr(lang, 'простір', 'werkruimte') : '');
  const filtersAan = Boolean(vraag.zoek || vraag.soort || vraag.tag || vraag.favoriet || vraag.gearchiveerd || vraag.workspaceId);
  const mappen = !vraag.prullenbak && !vraag.gearchiveerd ? lijst?.mappen || [] : [];
  const alleGekozenFavoriet = selectie.length > 0 && selectie.every((id) => bestanden.find((b) => b.id === id)?.favoriet);
  const huidigeMapObj = vraag.mapId ? (lijst?.pad || []).find((m) => m.id === vraag.mapId) || null : null;

  return (
    <section ref={wortel} className='cvn-bestanden' aria-label={tr(lang, 'Мої файли', 'Mijn bestanden')}
      onDragEnter={(e) => { if (metPcBestanden(e) && !vraag.prullenbak) { e.preventDefault(); setSleepTel((t) => t + 1); } }}
      onDragOver={(e) => { if (metPcBestanden(e) && !vraag.prullenbak) e.preventDefault(); }}
      onDragLeave={(e) => { if (metPcBestanden(e)) setSleepTel((t) => Math.max(0, t - 1)); }}
      onDrop={behandelDropOpVlak}>
      {bouw ? <p className='cvn-melding is-info' role='status' data-cvn-bouw=''>{tr(lang, 'Серверна частина цього розділу ще збирається — інтерфейс уже можна роздивитись, дані з’являться щойно сервер буде готовий.', 'De serverkant van dit onderdeel is nog in aanbouw — de interface is al te bekijken; de gegevens volgen zodra de server klaar is.')}</p> : null}
      {fout ? <p className='cvn-melding is-fout' role='alert'>{fout}</p> : null}
      <UploadBeheer lang={lang} />

      <div className='cvn-werkbalk'>
        <nav className='cvn-kruimels' aria-label={tr(lang, 'Шлях', 'Pad')}>
          <button type='button' className={`cvn-kruimel${!vraag.mapId ? ' is-hier' : ''}${sleepDoel === 'wortel' ? ' is-doel' : ''}`} data-cvn-crumb='wortel'
            onClick={() => setVraag((v) => ({ ...v, mapId: undefined }))} {...doelDrop(null)}>{tr(lang, 'Мої файли', 'Mijn bestanden')}</button>
          {(lijst?.pad || []).map((m) => (
            <span key={m.id} className='cvn-kruimel-paar'>
              <span aria-hidden='true'>/</span>
              <button type='button' className={`cvn-kruimel${vraag.mapId === m.id ? ' is-hier' : ''}${sleepDoel === m.id ? ' is-doel' : ''}`} data-cvn-crumb={m.id}
                onClick={() => setVraag((v) => ({ ...v, mapId: m.id }))} {...doelDrop(m.id)}>{m.naam}</button>
            </span>
          ))}
          {vraag.prullenbak ? <span className='cvn-kruimel is-hier'>· {tr(lang, 'Кошик', 'Prullenbak')}</span> : null}
          {vraag.gearchiveerd ? <span className='cvn-kruimel is-hier'>· {tr(lang, 'Архів', 'Archief')}</span> : null}
        </nav>
        <div className='cvn-werkbalk-acties'>
          {!vraag.prullenbak ? (
            <>
              {huidigeMapObj ? (
                <button type='button' className='cvn-knop' data-cvn-deel-huidige-map={huidigeMapObj.id} onClick={() => setDeelDoel({ soort: 'map', map: huidigeMapObj })}>
                  <Share2 aria-hidden='true' />{tr(lang, 'Поділитися цією текою', 'Deze map delen')}
                </button>
              ) : null}
              <button type='button' className='cvn-knop' data-cvn-nieuwe-map='' onClick={() => setLaag({ t: 'nieuwe-map' })}><FolderPlus aria-hidden='true' />{tr(lang, 'Нова тека', 'Nieuwe map')}</button>
              <button type='button' className='cvn-knop' data-cvn-upload='map' onClick={() => mapInput.current?.click()}><FolderUp aria-hidden='true' />{tr(lang, 'Завантажити теку', 'Map uploaden')}</button>
              <button type='button' className='cvn-knop is-hoofd' data-cvn-upload='knop' onClick={() => bestandInput.current?.click()}><Upload aria-hidden='true' />{tr(lang, 'Завантажити', 'Uploaden')}</button>
              <input ref={bestandInput} type='file' multiple className='cvn-verborgen' tabIndex={-1} aria-hidden='true'
                onChange={(e) => { if (e.target.files?.length) voegToe(e.target.files, vraag.mapId ?? null); e.target.value = ''; }} />
              <input ref={mapInput} type='file' {...mapInvoerAttributen} className='cvn-verborgen' tabIndex={-1} aria-hidden='true'
                onChange={(e) => { if (e.target.files?.length) void startMapUpload(e.target.files, vraag.mapId ?? null); e.target.value = ''; }} />
            </>
          ) : null}
          <button type='button' className={`cvn-knop${vraag.gearchiveerd ? ' is-actief' : ''}`} data-cvn-archief='schakel' aria-pressed={vraag.gearchiveerd}
            onClick={() => setVraag((v) => ({ ...v, gearchiveerd: !v.gearchiveerd, prullenbak: false }))}>
            <Archive aria-hidden='true' />{tr(lang, 'Архів', 'Archief')}
          </button>
          <button type='button' className={`cvn-knop${vraag.prullenbak ? ' is-actief' : ''}`} data-cvn-prullenbak='schakel' aria-pressed={vraag.prullenbak}
            onClick={() => setVraag((v) => ({ ...v, prullenbak: !v.prullenbak, gearchiveerd: false, mapId: undefined }))}>
            <Trash2 aria-hidden='true' />{tr(lang, 'Кошик', 'Prullenbak')}{typeof ov?.prullenbak === 'number' ? ` (${ov.prullenbak})` : ''}
          </button>
          <label className='cvn-sorteer'>
            <span className='cvn-verborgen-tekst'>{tr(lang, 'Сортування', 'Sortering')}</span>
            <select value={vraag.sorteer} data-cvn-sorteer='' onChange={(e) => setVraag((v) => ({ ...v, sorteer: e.target.value as CloudSortering }))}>
              {CLOUD_SORTERING.map((s) => <option key={s} value={s}>{tr(lang, SORTEER_LABEL[s][0], SORTEER_LABEL[s][1])}</option>)}
            </select>
          </label>
          <button type='button' className='cvn-icoonknop' aria-label={vraag.oplopend ? tr(lang, 'За спаданням', 'Aflopend sorteren') : tr(lang, 'За зростанням', 'Oplopend sorteren')}
            onClick={() => setVraag((v) => ({ ...v, oplopend: !v.oplopend }))}>
            {vraag.oplopend ? <ArrowUpDown aria-hidden='true' /> : <ArrowDownUp aria-hidden='true' />}
          </button>
        </div>
      </div>

      <WeergaveKiezer
        lang={lang}
        waarde={weergave}
        onKies={(w) => {
          setWeergave(w);
          sessieZet('cvn-weergave', w);
        }}
      />

      <div className='cvn-filters'>
        <form className='cvn-zoekveld' role='search' onSubmit={(e) => { e.preventDefault(); setVraag((v) => ({ ...v, zoek: zoekVeld.trim().slice(0, CLOUD_VNEXT_LIMIETEN.zoekMax) })); }}>
          <Search aria-hidden='true' />
          <input value={zoekVeld} data-cvn-zoek='' maxLength={CLOUD_VNEXT_LIMIETEN.zoekMax} placeholder={tr(lang, 'Пошук у цих файлах…', 'Zoeken in deze bestanden…')} aria-label={tr(lang, 'Пошук у файлах', 'Zoeken in bestanden')}
            onChange={(e) => { setZoekVeld(e.target.value); if (!e.target.value.trim() && vraag.zoek) setVraag((v) => ({ ...v, zoek: '' })); }} />
        </form>
        <div className='cvn-chips' role='group' aria-label={tr(lang, 'Типи файлів', 'Bestandssoorten')}>
          {SOORTEN.map((s) => (
            <button key={s} type='button' className={`cvn-knop is-klein${vraag.soort === s ? ' is-actief' : ''}`} data-cvn-soort={s} aria-pressed={vraag.soort === s}
              onClick={() => setVraag((v) => ({ ...v, soort: v.soort === s ? '' : s }))}>{tr(lang, CLOUD_SOORT_LABEL[s][0], CLOUD_SOORT_LABEL[s][1])}</button>
          ))}
        </div>
        <button type='button' className={`cvn-knop is-klein${vraag.favoriet ? ' is-actief' : ''}`} data-cvn-favoriet='filter' aria-pressed={vraag.favoriet}
          onClick={() => setVraag((v) => ({ ...v, favoriet: !v.favoriet }))}><Star aria-hidden='true' />{tr(lang, 'Обрані', 'Favorieten')}</button>
        {vraag.tag
          ? <button type='button' className='cvn-knop is-klein is-actief' data-cvn-tag={vraag.tag} onClick={() => setVraag((v) => ({ ...v, tag: '' }))} aria-label={tr(lang, `Прибрати фільтр за міткою ${vraag.tag}`, `Labelfilter ${vraag.tag} weghalen`)}>#{vraag.tag}<X aria-hidden='true' /></button>
          : <input className='cvn-tagfilter' value={tagVeld} data-cvn-tag='filter' maxLength={CLOUD_VNEXT_LIMIETEN.tagMax} placeholder={tr(lang, 'мітка + Enter', 'label + Enter')} aria-label={tr(lang, 'Фільтр за міткою', 'Filteren op label')}
            onChange={(e) => setTagVeld(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); const t = schoneTag(tagVeld); if (t) { setVraag((v) => ({ ...v, tag: t })); setTagVeld(''); } } }} />}
        {vraag.workspaceId ? (
          <button type='button' className='cvn-knop is-klein is-actief' data-cvn-ws-filter={vraag.workspaceId}
            onClick={() => { sessieZet('cvn-ws-filter', ''); setVraag((v) => ({ ...v, workspaceId: '' })); }}
            aria-label={tr(lang, 'Прибрати фільтр за простором', 'Werkruimtefilter weghalen')}>
            {tr(lang, 'Простір', 'Werkruimte')}: {wsTitel(vraag.workspaceId)}<X aria-hidden='true' />
          </button>
        ) : null}
      </div>

      {vraag.prullenbak ? <p className='cvn-melding is-info' role='status'>{tr(lang, `Кошик: файли зберігаються ${CLOUD_VNEXT_LIMIETEN.prullenbakDagen} днів, далі зникають назавжди. Відновлення повертає їх на місце.`, `Prullenbak: bestanden blijven ${CLOUD_VNEXT_LIMIETEN.prullenbakDagen} dagen bewaard en verdwijnen daarna definitief. Herstellen zet ze terug.`)}</p> : null}

      {selectie.length ? (
        <div className='cvn-selectie-balk' data-cvn-selectie='balk' role='toolbar' aria-label={tr(lang, 'Дії з вибраними', 'Acties met de keuze')}>
          <strong>{tr(lang, `Вибрано: ${selectie.length}`, `Gekozen: ${selectie.length}`)}</strong>
          {!vraag.prullenbak ? (
            <>
              <button type='button' className='cvn-knop is-klein is-hoofd' disabled={besig} onClick={() => {
                const eerste = bestanden.find((b) => b.id === selectie[0]);
                const label = selectie.length === 1 && eerste ? eerste.naam : tr(lang, `Вибрані файли (${selectie.length})`, `Gekozen bestanden (${selectie.length})`);
                setDeelDoel({ soort: 'selectie', bestandIds: selectie, label });
              }}>
                <Share2 aria-hidden='true' />{tr(lang, 'Поділитися вибраним', 'Keuze delen')}
              </button>
              <button type='button' className='cvn-knop is-klein' disabled={besig} onClick={() => setLaag({ t: 'verplaats', ids: selectie })}><Folder aria-hidden='true' />{tr(lang, 'Перемістити', 'Verplaatsen')}</button>
              <button type='button' className='cvn-knop is-klein' disabled={besig} onClick={() => void favorietZet(selectie, !alleGekozenFavoriet)}><Star aria-hidden='true' />{alleGekozenFavoriet ? tr(lang, 'Прибрати з обраного', 'Uit favorieten') : tr(lang, 'До обраного', 'Favoriet')}</button>
              <button type='button' className='cvn-knop is-klein' data-cvn-prullenbak='keuze' disabled={besig} onClick={() => void naarKosh(selectie)}><Trash2 aria-hidden='true' />{tr(lang, 'У кошик', 'Prullenbak')}</button>
            </>
          ) : (
            <>
              <button type='button' className='cvn-knop is-klein' data-cvn-herstel='keuze' disabled={besig} onClick={() => void herstelIds(selectie)}>{tr(lang, 'Відновити', 'Herstellen')}</button>
              <button type='button' className='cvn-knop is-klein' data-cvn-definitief='keuze' disabled={besig} onClick={() => setLaag({ t: 'definitief', ids: selectie })}>{tr(lang, 'Видалити назавжди', 'Definitief wissen')}</button>
            </>
          )}
          <button type='button' className='cvn-icoonknop' onClick={() => setSelectie([])} aria-label={tr(lang, 'Зняти вибір', 'Keuze opheffen')}><X aria-hidden='true' /></button>
        </div>
      ) : null}

      <div className={`cvn-dropvlak${sleepTel > 0 ? ' is-sleep' : ''}`} data-cvn-drop=''>
        {laden ? <p className='cvn-hint' role='status' aria-busy='true'><LoaderCircle className='cvn-draai' aria-hidden='true' />{tr(lang, 'Завантаження списку…', 'Lijst laden…')}</p> : null}

        {mappen.length ? (
          <ul className='cvn-mappen' role='list' aria-label={tr(lang, 'Теки', 'Mappen')}>
            {mappen.map((m) => {
              const mDeel = deelPerDoel[m.id];
              return (
                <li key={m.id} className='cvn-map-cel'>
                  <button type='button' className={`cvn-map${sleepDoel === m.id ? ' is-doel' : ''}`} data-cvn-map={m.id}
                    onClick={() => setVraag((v) => ({ ...v, mapId: m.id }))} onContextMenu={(e) => { e.preventDefault(); openCtx(e, undefined, m); }} {...doelDrop(m.id)}>
                    <Folder aria-hidden='true' /><span className='cvn-map-naam'>{m.naam}</span>
                    {mDeel && mDeel.actief > 0 ? <span className='cvn-map-deelpil' title={tr(lang, `Активних посилань: ${mDeel.actief}`, `Actieve koppelingen: ${mDeel.actief}`)}><Link2 aria-hidden='true' />{mDeel.actief}</span> : null}
                    {typeof m.aantal === 'number' ? <span className='cvn-map-aantal'>{m.aantal}</span> : null}
                  </button>
                  <button type='button' className='cvn-icoonknop cvn-map-deelknop' data-cvn-deel-map={m.id}
                    aria-label={tr(lang, `Поділитися текою ${m.naam}`, `Map ${m.naam} delen`)}
                    title={tr(lang, 'Поділитися текою', 'Map delen')}
                    onClick={(e) => { e.stopPropagation(); setDeelDoel({ soort: 'map', map: m }); }}>
                    <Share2 aria-hidden='true' />
                  </button>
                </li>
              );
            })}
          </ul>
        ) : null}

        {!laden && !bestanden.length && !mappen.length ? (
          <div className='cvn-leeg' data-cvn-leeg=''>
            {filtersAan
              ? <>
                <p>{tr(lang, 'За цими фільтрами нічого не знайдено.', 'Met deze filters is er niets gevonden.')}</p>
                <button type='button' className='cvn-knop is-klein' onClick={() => { sessieZet('cvn-ws-filter', ''); setZoekVeld(''); setVraag((v) => ({ ...v, zoek: '', soort: '', tag: '', favoriet: false, gearchiveerd: false, workspaceId: '' })); }}>{tr(lang, 'Скинути фільтри', 'Filters wissen')}</button>
              </>
              : vraag.prullenbak
                ? <p>{tr(lang, 'Кошик порожній.', 'De prullenbak is leeg.')}</p>
                : bouw
                  ? <p>{tr(lang, 'Щойно сервер буде готовий, тут з’являться ваші теки й файли.', 'Zodra de server klaar is, staan hier uw mappen en bestanden.')}</p>
                  : <>
                    <Upload aria-hidden='true' />
                    <p>{tr(lang, 'Ця тека порожня. Перетягніть сюди теки, архіви чи файли або натисніть «Завантажити».', 'Deze map is leeg. Sleep mappen, archieven of bestanden hierheen of kies «Uploaden».')}</p>
                  </>}
          </div>
        ) : null}

        {bestanden.length ? (
          weergave === 'lijst' ? (
            <table className='cvn-tabel'>
              <caption className='cvn-verborgen-tekst'>{tr(lang, 'Файли', 'Bestanden')}</caption>
              <thead><tr>
                <th scope='col'><span className='cvn-verborgen-tekst'>{tr(lang, 'Вибір', 'Keuze')}</span></th>
                <th scope='col'>{tr(lang, 'Назва', 'Naam')}</th>
                <th scope='col' className='cvn-verberg-smal'>{tr(lang, 'Тип', 'Soort')}</th>
                <th scope='col'>{tr(lang, 'Розмір', 'Grootte')}</th>
                <th scope='col' className='cvn-verberg-smal'>{tr(lang, 'Змінено', 'Gewijzigd')}</th>
                <th scope='col'><span className='cvn-verborgen-tekst'>{tr(lang, 'Дії', 'Acties')}</span></th>
              </tr></thead>
              <tbody>{bestanden.map((b) => <BestandRij key={b.id} {...acties(b)} />)}</tbody>
            </table>
          ) : weergave === 'raster' || weergave === 'galerij' ? (
            <div className={`cvn-raster${weergave === 'galerij' ? ' is-galerij' : ''}`} role='list' aria-label={tr(lang, 'Файли', 'Bestanden')}>
              {bestanden.map((b) => <BestandKaart key={b.id} {...acties(b)} />)}
            </div>
          ) : (
            <div className='cvn-groepen' data-cvn-groepen={weergave}>
              {gegroepeerd.map((g) => (
                <section key={g.sleutel} className='cvn-groep' aria-label={g.titel}>
                  <h4 className='cvn-groep-kop'>
                    <span>{g.titel}</span>
                    <span className='cvn-hint'>{g.items.length}</span>
                  </h4>
                  <div className='cvn-raster' role='list' aria-label={g.titel}>
                    {g.items.map((b) => <BestandKaart key={`${g.sleutel}:${b.id}`} {...acties(b)} />)}
                  </div>
                </section>
              ))}
            </div>
          )
        ) : null}

        {lijst?.volgende ? (
          <button type='button' className='cvn-knop cvn-volgende' data-cvn-volgende='' disabled={meerLaden} onClick={() => void laad(lijst.volgende || undefined)}>
            {meerLaden ? tr(lang, 'Завантаження…', 'Laden…') : tr(lang, 'Показати ще', 'Meer tonen')}
            {lijst.totaal != null ? ` (${bestanden.length}/${lijst.totaal})` : ''}
          </button>
        ) : null}
      </div>

      {ctx ? (
        <div ref={ctxRef} className='cvn-ctx' role='menu' data-cvn-ctx='' style={{ left: ctx.x, top: ctx.y }} onMouseDown={(e) => e.stopPropagation()}>
          {ctx.b ? (
            vraag.prullenbak ? (
              <>
                <button type='button' role='menuitem' onClick={() => { setDetail(ctx.b!); setCtx(null); }}>{tr(lang, 'Відкрити', 'Openen')}</button>
                <button type='button' role='menuitem' data-cvn-herstel={ctx.b.id} onClick={() => { void herstelIds([ctx.b!.id]); }}>{tr(lang, 'Відновити', 'Herstellen')}</button>
                <button type='button' role='menuitem' className='is-gevaar' data-cvn-definitief={ctx.b.id} onClick={() => { setLaag({ t: 'definitief', ids: [ctx.b!.id] }); setCtx(null); }}>{tr(lang, 'Видалити назавжди', 'Definitief wissen')}</button>
              </>
            ) : (
              <>
                <button type='button' role='menuitem' onClick={() => { setDetail(ctx.b!); setCtx(null); }}>{tr(lang, 'Відкрити', 'Openen')}</button>
                <button type='button' role='menuitem' onClick={() => { setDeelDoel({ soort: 'bestand', bestand: ctx.b! }); setCtx(null); }}><Share2 aria-hidden='true' /> {tr(lang, 'Поділитися…', 'Delen…')}</button>
                {ctx.b.kind !== 'link' && ctx.b.bytes > 0 ? (
                  <button type='button' role='menuitem' onClick={() => { setDeelDoel({ soort: 'bestand', bestand: ctx.b!, beginModus: ctx.b!.soort === 'archief' ? 'archief' : 'deel' }); setCtx(null); }}>
                    <Scissors aria-hidden='true' /> {ctx.b.soort === 'archief' ? tr(lang, 'Поділитися частиною архіву…', 'Deel van archief delen…') : tr(lang, 'Поділитися частиною файла…', 'Deel van bestand delen…')}
                  </button>
                ) : null}
                {ctx.b.kind !== 'link' ? <button type='button' role='menuitem' onClick={() => { void downloadBestand(ctx.b!); setCtx(null); }}>{tr(lang, 'Завантажити на ПК', 'Downloaden')}</button> : null}
                <button type='button' role='menuitem' onClick={() => { setLaag({ t: 'hernoem', b: ctx.b! }); setCtx(null); }}>{tr(lang, 'Перейменувати', 'Hernoemen')}</button>
                <button type='button' role='menuitem' onClick={() => { setLaag({ t: 'tags', b: ctx.b! }); setCtx(null); }}>{tr(lang, 'Мітки…', 'Labels…')}</button>
                {ctx.b.kind === 'file' ? <button type='button' role='menuitem' data-cvn-versies={ctx.b.id} onClick={() => { setLaag({ t: 'versies', b: ctx.b! }); setCtx(null); }}>{tr(lang, 'Версії…', 'Versies…')}</button> : null}
                <button type='button' role='menuitem' onClick={() => { void favorietZet([ctx.b!.id], !ctx.b!.favoriet); }}>{ctx.b.favoriet ? tr(lang, 'Прибрати з обраного', 'Uit favorieten') : tr(lang, 'До обраного', 'Favoriet maken')}</button>
                <button type='button' role='menuitem' onClick={() => { void archiveerZet(ctx.b!.id, !vraag.gearchiveerd); }}>{vraag.gearchiveerd ? tr(lang, 'Повернути з архіву', 'Uit archief halen') : tr(lang, 'В архів', 'Archiveren')}</button>
                <button type='button' role='menuitem' onClick={() => { setLaag({ t: 'verplaats', ids: [ctx.b!.id] }); setCtx(null); }}>{tr(lang, 'Перемістити…', 'Verplaatsen…')}</button>
                {ctx.b.kind === 'file' ? <button type='button' role='menuitem' data-cvn-ov-drive={ctx.b.id} onClick={() => { setLaag({ t: 'naar-drive', b: ctx.b! }); setCtx(null); }}>{tr(lang, 'Надіслати в Google Drive…', 'Naar Google Drive sturen…')}</button> : null}
                <button type='button' role='menuitem' className='is-gevaar' onClick={() => { void naarKosh([ctx.b!.id]); }}>{tr(lang, 'У кошик', 'Naar de prullenbak')}</button>
              </>
            )
          ) : ctx.m ? (
            <>
              <button type='button' role='menuitem' onClick={() => { setVraag((v) => ({ ...v, mapId: ctx.m!.id })); setCtx(null); }}>{tr(lang, 'Відкрити', 'Openen')}</button>
              <button type='button' role='menuitem' onClick={() => { setDeelDoel({ soort: 'map', map: ctx.m! }); setCtx(null); }}><Share2 aria-hidden='true' /> {tr(lang, 'Поділитися текою…', 'Map delen…')}</button>
              <button type='button' role='menuitem' onClick={() => { setLaag({ t: 'map-hernoem', m: ctx.m! }); setCtx(null); }}>{tr(lang, 'Перейменувати', 'Hernoemen')}</button>
              <button type='button' role='menuitem' className='is-gevaar' onClick={() => { setLaag({ t: 'map-weg', m: ctx.m! }); setCtx(null); }}>{tr(lang, 'Видалити теку', 'Map verwijderen')}</button>
            </>
          ) : null}
        </div>
      ) : null}

      {laag?.t === 'nieuwe-map' || laag?.t === 'map-hernoem' || laag?.t === 'hernoem' ? (
        <NaamLaag lang={lang} besig={besig} serverMis={fout}
          titel={laag.t === 'nieuwe-map' ? tr(lang, 'Нова тека', 'Nieuwe map') : laag.t === 'map-hernoem' ? tr(lang, 'Перейменувати теку', 'Map hernoemen') : tr(lang, 'Перейменувати файл', 'Bestand hernoemen')}
          begin={laag.t === 'map-hernoem' ? laag.m.naam : laag.t === 'hernoem' ? laag.b.naam : ''}
          data={laag.t === 'nieuwe-map' ? 'nieuwe-map' : 'hernoem'}
          onSluit={() => setLaag(null)}
          onBewaar={(naam) => {
            if (laag.t === 'nieuwe-map') void doe(async () => { await cloudClient.mapNieuw(naam, vraag.mapId ?? null); }, tr(lang, `Теку «${naam}» створено.`, `Map «${naam}» aangemaakt.`));
            else if (laag.t === 'map-hernoem') void doe(async () => { await cloudClient.mapHernoem(laag.m.id, naam); }, tr(lang, 'Перейменовано.', 'Hernoemd.'));
            else void doe(async () => { const n = await cloudClient.bestandHernoem(laag.b.id, naam); if (detail?.id === n.id) setDetail(n); }, tr(lang, 'Перейменовано.', 'Hernoemd.'));
          }} />
      ) : null}

      {laag?.t === 'map-weg' ? (
        <Laag lang={lang} soort='venster' titel={tr(lang, 'Видалити теку', 'Map verwijderen')} onSluit={() => setLaag(null)}>
          {fout ? <p className='cvn-melding is-fout' role='alert'>{fout}</p> : null}
          <p>{tr(lang, `Видалити теку «${laag.m.naam}»? Дію перевіряє сервер — вміст не зникає мовчки.`, `Map «${laag.m.naam}» verwijderen? De server bewaakt de inhoud — niets verdwijnt stil.`)}</p>
          <div className='cvn-laag-knoppen'>
            <button type='button' className='cvn-knop is-hoofd' disabled={besig} data-cvn-eerste='' onClick={() => void doe(async () => { await cloudClient.mapVerwijder(laag.m.id); }, tr(lang, 'Теку видалено.', 'Map verwijderd.'))}>{tr(lang, 'Так, видалити', 'Ja, verwijderen')}</button>
            <button type='button' className='cvn-knop' onClick={() => setLaag(null)}>{tr(lang, 'Скасувати', 'Annuleren')}</button>
          </div>
        </Laag>
      ) : null}

      {laag?.t === 'definitief' ? (
        <Laag lang={lang} soort='venster' titel={tr(lang, 'Видалити назавжди', 'Definitief wissen')} onSluit={() => setLaag(null)} data={{ 'cvn-definitief': 'laag' }}>
          {fout ? <p className='cvn-melding is-fout' role='alert'>{fout}</p> : null}
          <p>{tr(lang, `Видалити назавжди ${laag.ids.length} файл(ів)? Це незворотно — відновлення не буде.`, `${laag.ids.length} bestand(en) definitief wissen? Dit kan niet terug.`)}</p>
          <div className='cvn-laag-knoppen'>
            <button type='button' className='cvn-knop is-hoofd' disabled={besig} data-cvn-eerste='' onClick={() => void doe(async () => { await cloudClient.definitiefWeg(laag.ids); setSelectie([]); }, tr(lang, 'Видалено назавжди.', 'Definitief gewist.'))}>{tr(lang, 'Так, видалити назавжди', 'Ja, definitief wissen')}</button>
            <button type='button' className='cvn-knop' onClick={() => setLaag(null)}>{tr(lang, 'Скасувати', 'Annuleren')}</button>
          </div>
        </Laag>
      ) : null}

      {laag?.t === 'verplaats' ? (
        <Laag lang={lang} soort='venster' titel={tr(lang, `Перемістити (${laag.ids.length})`, `Verplaatsen (${laag.ids.length})`)} onSluit={() => setLaag(null)}>
          {fout ? <p className='cvn-melding is-fout' role='alert'>{fout}</p> : null}
          <MapKiezer lang={lang} bezig={besig} onKies={(mapId) => void verplaatsIds(laag.ids, mapId)} />
        </Laag>
      ) : null}

      {laag?.t === 'naar-drive' ? <NaarDriveLaag lang={lang} b={laag.b} onSluit={() => setLaag(null)} toon={toon} /> : null}
      {laag?.t === 'tags' ? <TagsLaag lang={lang} b={laag.b} besig={besig} serverMis={fout} onSluit={() => setLaag(null)} onBewaar={(tags) => void doe(async () => { const n = await cloudClient.bestandTags(laag.b.id, tags); if (detail?.id === n.id) setDetail(n); }, tr(lang, 'Мітки збережено.', 'Labels bewaard.'))} /> : null}
      {laag?.t === 'versies' ? <VersiesLaag lang={lang} b={laag.b} onSluit={() => setLaag(null)} onHersteld={(n) => { setLaag(null); if (detail?.id === n.id) setDetail(n); toon(tr(lang, 'Версію відновлено.', 'Versie teruggezet.')); herlaad(); }} /> : null}

      {detail ? (
        <DetailPaneel lang={lang} smal={smal} bestand={detail} pad={lijst?.pad || []} wsTitel={wsTitel(detail.workspaceId)} prullenbak={Boolean(detail.verwijderdOp)}
          onSluit={() => setDetail(null)}
          onBijgewerkt={(n) => { if (n) { setDetail(n); setBestanden((bs) => bs.map((x) => (x.id === n.id ? n : x))); void vernieuw(); } else { setDetail(null); herlaad(); } }}
          onDeel={(opties) => setDeelDoel({ soort: 'bestand', bestand: detail, ...opties })}
          onArchiefUitgepakt={herlaad}
          toon={toon} />
      ) : null}

      {deelDoel ? (
        <DeelVenster
          lang={lang}
          smal={smal}
          doel={deelDoel}
          onSluit={() => setDeelDoel(null)}
          onVeranderd={laadDeelTellers}
          toon={toon}
        />
      ) : null}
    </section>
  );
}

/** Eén naamveld in een Laag (nieuwe map / hernoemen) — nooit window.prompt. */
function NaamLaag({ lang, titel, begin, data, besig, serverMis, onSluit, onBewaar }: { lang: Lang; titel: string; begin: string; data: string; besig: boolean; serverMis: string; onSluit: () => void; onBewaar: (naam: string) => void }) {
  const [naam, setNaam] = useState(begin);
  const [mis, setMis] = useState('');
  return (
    <Laag lang={lang} soort='venster' titel={titel} onSluit={onSluit} data={{ [`cvn-${data}`]: 'laag' }}>
      <form className='cvn-laag-vorm' onSubmit={(e) => { e.preventDefault(); const n = schoneNaam(naam); if (!n) { setMis(tr(lang, 'Назва порожня або задовга (до 200 символів, без / і \\).', 'De naam is leeg of te lang (tot 200 tekens, zonder / en \\).')); return; } onBewaar(n); }}>
        {mis || serverMis ? <p className='cvn-melding is-fout' role='alert'>{mis || serverMis}</p> : null}
        <input value={naam} maxLength={CLOUD_VNEXT_LIMIETEN.naamMax} data-cvn-eerste='' aria-label={tr(lang, 'Назва', 'Naam')} placeholder={tr(lang, 'Назва…', 'Naam…')} onChange={(e) => { setNaam(e.target.value); setMis(''); }} />
        <div className='cvn-laag-knoppen'>
          <button type='submit' className='cvn-knop is-hoofd' disabled={besig}>{tr(lang, 'Зберегти', 'Bewaren')}</button>
          <button type='button' className='cvn-knop' onClick={onSluit}>{tr(lang, 'Скасувати', 'Annuleren')}</button>
        </div>
      </form>
    </Laag>
  );
}

/** Мітки у діалоговому шарі Laag: чіпси + додавання без window.prompt. */
function TagsLaag({ lang, b, besig, serverMis, onSluit, onBewaar }: { lang: Lang; b: CloudBestand; besig: boolean; serverMis: string; onSluit: () => void; onBewaar: (tags: string[]) => void }) {
  const [tags, setTags] = useState<string[]>(b.tags);
  const [veld, setVeld] = useState('');
  const [mis, setMis] = useState('');
  const toe = () => {
    const t = schoneTag(veld);
    if (!t) { setMis(tr(lang, 'Мітка порожня або задовга (до 40 символів).', 'Het label is leeg of te lang (tot 40 tekens).')); return; }
    if (tags.length >= CLOUD_VNEXT_LIMIETEN.tagsMax) { setMis(tr(lang, `До ${CLOUD_VNEXT_LIMIETEN.tagsMax} міток.`, `Tot ${CLOUD_VNEXT_LIMIETEN.tagsMax} labels.`)); return; }
    if (!tags.includes(t)) setTags([...tags, t]);
    setVeld(''); setMis('');
  };
  return (
    <Laag lang={lang} soort='venster' titel={tr(lang, `Мітки — ${b.naam}`, `Labels — ${b.naam}`)} onSluit={onSluit} data={{ 'cvn-tag': 'laag' }}>
      {mis || serverMis ? <p className='cvn-melding is-fout' role='alert'>{mis || serverMis}</p> : null}
      <div className='cvn-tags'>
        {tags.map((t) => <span key={t} className='cvn-tag' data-cvn-tag={t}>#{t}<button type='button' aria-label={tr(lang, `Прибрати ${t}`, `${t} weghalen`)} onClick={() => setTags(tags.filter((x) => x !== t))}><X aria-hidden='true' /></button></span>)}
        {!tags.length ? <span className='cvn-hint'>{tr(lang, 'Поки без міток.', 'Nog zonder labels.')}</span> : null}
      </div>
      <form className='cvn-tag-vorm' onSubmit={(e) => { e.preventDefault(); toe(); }}>
        <input value={veld} maxLength={CLOUD_VNEXT_LIMIETEN.tagMax} data-cvn-eerste='' aria-label={tr(lang, 'Нова мітка', 'Nieuw label')} placeholder={tr(lang, 'нова мітка + Enter', 'nieuw label + Enter')} onChange={(e) => { setVeld(e.target.value); setMis(''); }} />
        <button type='submit' className='cvn-knop is-klein'>{tr(lang, 'Додати', 'Toevoegen')}</button>
      </form>
      <div className='cvn-laag-knoppen'>
        <button type='button' className='cvn-knop is-hoofd' disabled={besig} onClick={() => onBewaar(tags)}>{tr(lang, 'Зберегти', 'Bewaren')}</button>
        <button type='button' className='cvn-knop' onClick={onSluit}>{tr(lang, 'Скасувати', 'Annuleren')}</button>
      </div>
    </Laag>
  );
}

/** Версії файла у шарі Laag: перегляд, відновлення, завантаження. */
function VersiesLaag({ lang, b, onSluit, onHersteld }: { lang: Lang; b: CloudBestand; onSluit: () => void; onHersteld: (n: CloudBestand) => void }) {
  const [rijen, setRijen] = useState<Array<{ pad: string; bytes: number; op: string }> | null>(null);
  const [mis, setMis] = useState('');
  const [besig, setBesig] = useState(false);
  const haalVersie = (versie: string) => {
    setMis('');
    cloudClient.download(b.id, versie)
      .then((d) => bewaarBlob(d.naam || b.naam, new Blob([vanB64(d.data) as unknown as BlobPart], { type: d.mime || 'application/octet-stream' })))
      .catch((e) => setMis(cloudFoutTekst(lang, e)));
  };
  useEffect(() => {
    let weg = false;
    cloudClient.versies(b.id).then((v) => { if (!weg) setRijen(v); }).catch((e) => { if (!weg) setMis(cloudFoutTekst(lang, e)); });
    return () => { weg = true; };
  }, [b.id, lang]);
  return (
    <Laag lang={lang} soort='venster' titel={tr(lang, `Версії — ${b.naam}`, `Versies — ${b.naam}`)} onSluit={onSluit} data={{ 'cvn-versies': b.id }}>
      {mis ? <p className='cvn-melding is-fout' role='alert'>{mis}</p> : null}
      {!rijen && !mis ? <p className='cvn-hint' role='status' aria-busy='true'>{tr(lang, 'Завантаження…', 'Laden…')}</p> : null}
      {rijen && !rijen.length ? <p className='cvn-hint'>{tr(lang, 'Попередніх версій ще немає — вони з’являться після заміни файлу (до 20).', 'Nog geen eerdere versies — die ontstaan bij vervanging van het bestand (tot 20).')}</p> : null}
      {rijen?.length ? (
        <ul className='cvn-versie-rijen'>
          {rijen.map((v) => (
            <li key={v.pad}>
              <span>{new Date(v.op).toLocaleString(lang === 'uk' ? 'uk-UA' : 'nl-NL')}</span>
              <span>{bytesTekst(lang, v.bytes)}</span>
              <span className='cvn-versie-acties'>
                <button type='button' className='cvn-knop is-klein' disabled={besig} onClick={() => { setBesig(true); setMis(''); cloudClient.versieHerstel(b.id, v.pad).then(onHersteld).catch((e) => setMis(cloudFoutTekst(lang, e))).finally(() => setBesig(false)); }}>{tr(lang, 'Відновити', 'Terugzetten')}</button>
                <button type='button' className='cvn-knop is-klein is-stil' onClick={() => haalVersie(v.pad)}>{tr(lang, 'Завантажити', 'Downloaden')}</button>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </Laag>
  );
}

/** Надсилання до Google Drive із чесною попередньою перевіркою меж служби. */
function NaarDriveLaag({ lang, b, onSluit, toon }: { lang: Lang; b: CloudBestand; onSluit: () => void; toon: (t: string) => void }) {
  const [soort, setSoort] = useState<CloudTaakSoort>('kopie');
  const [besig, setBesig] = useState(false);
  const [mis, setMis] = useState('');
  const vlucht = preflightNaarDienst('google-drive', b.bytes);
  const stuur = async () => {
    setBesig(true); setMis('');
    try {
      await cloudClient.taken({ actie: 'nieuw', soort, bron: { dienst: 'eigen', id: b.id, naam: b.naam }, doel: { dienst: 'google-drive', account: '' } });
      toon(tr(lang, 'Задачу створено — виконується у фоні, можна працювати далі.', 'Taak aangemaakt — loopt op de achtergrond, u kunt gewoon verder werken.'));
      onSluit();
    } catch (e) { setMis(cloudFoutTekst(lang, e)); }
    finally { setBesig(false); }
  };
  return (
    <Laag lang={lang} soort='venster' titel={tr(lang, `До Google Drive — ${b.naam}`, `Naar Google Drive — ${b.naam}`)} onSluit={onSluit} data={{ 'cvn-ov-preflight': vlucht.ok ? 'ok' : 'geblokkeerd' }}>
      {mis ? <p className='cvn-melding is-fout' role='alert'>{mis}</p> : null}
      <p className='cvn-hint'>{b.naam} · {bytesTekst(lang, b.bytes)}</p>
      {!vlucht.ok && vlucht.grens ? (
        <>
          <p className='cvn-melding is-fout' role='alert' data-cvn-ov-fout='DOEL_LIMIET'>
            {tr(lang, 'Цей файл завеликий для цього шляху.', 'Dit bestand is te groot voor deze route.')} {cloudTekst(vlucht.grens.bron, lang)}
          </p>
          {vlucht.grens.suggestie ? <p className='cvn-melding is-info'>{cloudTekst(vlucht.grens.suggestie, lang)}</p> : null}
          <div className='cvn-laag-knoppen'>
            <button type='button' className='cvn-knop' data-cvn-eerste='' onClick={onSluit}>{tr(lang, 'Зрозуміло', 'Begrepen')}</button>
          </div>
        </>
      ) : (
        <>
          {vlucht.grens ? <p className='cvn-hint'>{cloudTekst(vlucht.grens.bron, lang)}</p> : null}
          <div className='cvn-chips' role='radiogroup' aria-label={tr(lang, 'Що зробити', 'Wat doen')}>
            <button type='button' role='radio' aria-checked={soort === 'kopie'} className={`cvn-knop is-klein${soort === 'kopie' ? ' is-actief' : ''}`} data-cvn-eerste='' onClick={() => setSoort('kopie')}>{tr(lang, 'Копіювати (лишити тут)', 'Kopiëren (hier laten)')}</button>
            <button type='button' role='radio' aria-checked={soort === 'verplaats'} className={`cvn-knop is-klein${soort === 'verplaats' ? ' is-actief' : ''}`} onClick={() => setSoort('verplaats')}>{tr(lang, 'Перемістити (тут — у кошик)', 'Verplaatsen (hier naar de prullenbak)')}</button>
          </div>
          <p className='cvn-hint'>{tr(lang, 'Задача виконується на сервері у фоні: вкладку можна закривати, перебіг видно в «Передачах».', 'De taak loopt op de server, op de achtergrond: het tabblad mag dicht; de voortgang staat bij «Overdrachten».')}</p>
          <div className='cvn-laag-knoppen'>
            <button type='button' className='cvn-knop is-hoofd' disabled={besig} onClick={() => void stuur()}>{tr(lang, 'Створити задачу', 'Taak aanmaken')}</button>
            <button type='button' className='cvn-knop' onClick={onSluit}>{tr(lang, 'Скасувати', 'Annuleren')}</button>
          </div>
        </>
      )}
    </Laag>
  );
}
