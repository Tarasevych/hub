// Універсальна клієнтська оболонка роботи з файлами для всіх 12 родин форматів (CLOUD-002, КТ-6, L1-073..L1-077).
// Universele bestandswerkbank met luie bewerkers voor 12 formaatfamilies, concept-opslag, versies, vervangId, opmerkingen en AI.

import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive, BookOpen, BrainCircuit, Camera, Check, Code2, Download, FileSpreadsheet, FileText,
  Film, FolderOutput, History, Image as ImageIcon, Layers, LoaderCircle, MessageSquarePlus,
  Music, PackagePlus, Presentation, RotateCcw, Save, Upload, ZoomIn, ZoomOut,
} from 'lucide-react';
import type { CloudArchiefIngang, CloudBestand, CloudVersie } from '../../shared/cloud-vnext-model';
import type { MailAttachmentPreview } from '../MailBijlageVoorbeeld';
import { mailCadCapability } from '../mail-cad-mogelijkheden';
import { mailEbookCapability } from '../mail-ebook-mogelijkheden';
import CloudAiPaneel from './CloudAiPaneel';
import { CloudFout, cloudClient, naarB64, shaVanBron } from './cloud-client';
import HerkenningEnBelang from './HerkenningEnBelang';
import { bewaarBlob, cloudFoutTekst, vanB64 } from './hulp';
import Laag from './Laag';
import { bytesTekst, datumTekst, tr, type Lang } from './tekst';

const MailPdfVoorbeeld = lazy(() => import('../MailPdfVoorbeeld'));
const MailRijkDocumentBewerker = lazy(() => import('../MailDocumentBewerker'));
const MailRekenbladBewerker = lazy(() => import('../MailRekenbladBewerker'));
const MailPresentatieBewerker = lazy(() => import('../MailPresentatieBewerker'));
const MailEbookVoorbeeld = lazy(() => import('../MailEbookVoorbeeld'));
const MailCadVoorbeeld = lazy(() => import('../MailCadVoorbeeld'));
const laadVoorbeeldMotor = () => import('../MailBijlageVoorbeeld');

export type WerkbankFamilie =
  | 'pdf'
  | 'kantoor-doc'
  | 'rekenblad'
  | 'presentatie'
  | 'tekst-markdown'
  | 'afbeelding-svg'
  | 'raw-foto'
  | 'video'
  | 'audio'
  | 'archief'
  | 'code'
  | 'ebook'
  | 'cad-3d';

export type WerkbankTab = 'werkvlak' | 'opmerkingen' | 'versies';

export type WerkbankOpmerking = {
  id: string;
  tekst: string;
  ankerPaginanummer?: number | null;
  ankerRegel?: number | null;
  opgelost: boolean;
  auteurEmail?: string;
  aangemaaktOp: string;
};

export type CloudBestandWerkbankProps = {
  lang: Lang;
  bestand: CloudBestand;
  zaakId?: string | null;
  onSluit: () => void;
  onBijgewerkt: (bijgewerkt: CloudBestand) => void;
  toon: (melding: string) => void;
};

const RAW_EXTENSIES = new Set(['dng', 'cr2', 'cr3', 'nef', 'arw', 'raf', 'orf', 'rw2', 'pef', 'srw']);
const CODE_EXTENSIES = new Set(['json', 'xml', 'yaml', 'yml', 'toml', 'ini', 'html', 'htm', 'css', 'js', 'mjs', 'cjs', 'ts', 'tsx', 'jsx', 'sql', 'sh', 'py', 'go', 'rs']);
const KANTOOR_DOC_EXTENSIES = new Set(['doc', 'docx', 'odt', 'rtf']);
const REKENBLAD_EXTENSIES = new Set(['xls', 'xlsx', 'csv', 'tsv', 'ods']);
const PRESENTATIE_EXTENSIES = new Set(['ppt', 'pptx', 'odp']);
const ARCHIEF_EXTENSIES = new Set(['zip', '7z', 'tar', 'gz', 'tgz', 'bz2', 'xz', 'zst']);

function extensieVan(naam: string): string {
  const m = /\.([a-z0-9]{1,12})$/i.exec(String(naam || '').trim());
  return m ? m[1].toLowerCase() : '';
}

export function bepaalWerkbankFamilie(naam: string, mime: string): WerkbankFamilie {
  const ext = extensieVan(naam);
  const m = String(mime || '').toLowerCase();
  if (ext === 'pdf' || m === 'application/pdf') return 'pdf';
  if (RAW_EXTENSIES.has(ext) || m.includes('x-adobe-dng') || m.includes('x-canon') || m.includes('x-nikon') || m.includes('x-sony')) return 'raw-foto';
  if (mailEbookCapability(naam, mime)) return 'ebook';
  if (mailCadCapability(naam, mime) || ['stl', 'obj', 'gltf', 'glb', 'dxf', 'step', 'stp', 'ifc'].includes(ext)) return 'cad-3d';
  if (KANTOOR_DOC_EXTENSIES.has(ext) || m.includes('wordprocessingml') || m.includes('opendocument.text') || m === 'application/rtf') return 'kantoor-doc';
  if (REKENBLAD_EXTENSIES.has(ext) || m.includes('spreadsheetml') || m.includes('opendocument.spreadsheet') || m === 'text/csv') return 'rekenblad';
  if (PRESENTATIE_EXTENSIES.has(ext) || m.includes('presentationml') || m.includes('opendocument.presentation')) return 'presentatie';
  if (ARCHIEF_EXTENSIES.has(ext) || String(naam || '').toLowerCase().endsWith('.tar.gz') || m.includes('zip') || m.includes('7z') || m.includes('tar')) return 'archief';
  if (ext === 'svg' || m.startsWith('image/')) return 'afbeelding-svg';
  if (m.startsWith('video/') || ['mp4', 'webm', 'mov', 'mkv'].includes(ext)) return 'video';
  if (m.startsWith('audio/') || ['mp3', 'wav', 'ogg', 'm4a', 'flac', 'aac'].includes(ext)) return 'audio';
  if (CODE_EXTENSIES.has(ext) || m.includes('json') || m.includes('xml') || m.includes('yaml') || m.includes('javascript') || m.includes('typescript')) return 'code';
  return 'tekst-markdown';
}

async function stuurBlobAlsVervanging(
  blob: Blob,
  naam: string,
  mime: string,
  mapId: string | null,
  vervangId: string,
): Promise<CloudBestand> {
  const begin = await cloudClient.uploadBegin(naam, mime || 'application/octet-stream', blob.size, mapId, vervangId);
  const stukMax = Math.max(65536, Number(begin.stukMax) || 4 * 1024 * 1024);
  for (let offset = 0; offset < blob.size; offset += stukMax) {
    const deelAb = await blob.slice(offset, Math.min(blob.size, offset + stukMax)).arrayBuffer();
    await cloudClient.uploadStuk(begin.id, offset, naarB64(deelAb));
  }
  const sha = await shaVanBron(blob);
  return cloudClient.uploadKlaar(begin.id, sha, vervangId);
}

export default function CloudBestandWerkbank({
  lang,
  bestand: b,
  zaakId = null,
  onSluit,
  onBijgewerkt,
  toon,
}: CloudBestandWerkbankProps) {
  const familie = useMemo(() => bepaalWerkbankFamilie(b.naam, b.mime), [b.naam, b.mime]);
  const [actieveTab, setActieveTab] = useState<WerkbankTab>('werkvlak');
  const [zijpaneelOpen, setZijpaneelOpen] = useState(true);
  const [laden, setLaden] = useState(false);
  const [bezig, setBezig] = useState(false);
  const [fout, setFout] = useState('');

  // Текстове / кодове редагування та авточернетка (concept)
  const [tekstInhoud, setTekstInhoud] = useState('');
  const [basisSha, setBasisSha] = useState(b.sha256 || '');
  const [conceptStatus, setConceptStatus] = useState<'schoon' | 'concept-bezig' | 'concept-opgeslagen' | 'opgeslagen'>('schoon');
  const [heeftConcept, setHeeftConcept] = useState(false);
  const conceptTimer = useRef<number | null>(null);

  // Двійкові об'єкти для вбудованих переглядачів і редакторів (PDF, DOCX, XLSX, PPTX, EPUB, CAD, Afbeelding/SVG)
  const [blobData, setBlobData] = useState<Blob | null>(null);
  const [previewObj, setPreviewObj] = useState<MailAttachmentPreview | null>(null);
  const [beeldUrl, setBeeldUrl] = useState('');
  const [beeldZoom, setBeeldZoom] = useState(1);
  const [editorDialoogOpen, setEditorDialoogOpen] = useState(false);

  // Сирі знімки (RAW + EXIF)
  const [rawInfo, setRawInfo] = useState<Record<string, any> | null>(null);

  // Потокове медіа (video / audio через media-deel)
  const [mediaUrl, setMediaUrl] = useState('');
  const [mediaGeladenBytes, setMediaGeladenBytes] = useState(0);

  // Архіви (ZIP / 7Z / TAR + inpakken)
  const [archiefIngangen, setArchiefIngangen] = useState<CloudArchiefIngang[]>([]);
  const [zevenzipInfo, setZevenzipInfo] = useState<Record<string, any> | null>(null);
  const [gekozenArchiefPaden, setGekozenArchiefPaden] = useState<string[]>([]);
  const [inpakNaam, setInpakNaam] = useState('');

  // Коментарі (opmerkingen) та історія ревізій (versies)
  const [opmerkingen, setOpmerkingen] = useState<WerkbankOpmerking[]>([]);
  const [nieuweOpmerking, setNieuweOpmerking] = useState('');
  const [ankerPagina, setAnkerPagina] = useState('');
  const [ankerRegel, setAnkerRegel] = useState('');
  const [versies, setVersies] = useState<CloudVersie[]>([]);
  const vervangInputRef = useRef<HTMLInputElement | null>(null);

  const isTekstOfCode = familie === 'tekst-markdown' || familie === 'code';

  // Завантаження вмісту відповідно до родини формату
  useEffect(() => {
    let actief = true;
    let gemaaktBeeldUrl = '';
    let gemaaktMediaUrl = '';
    let geladenPreview: MailAttachmentPreview | null = null;

    setFout('');
    setBlobData(null);
    setPreviewObj(null);
    setBeeldUrl('');
    setMediaUrl('');
    setRawInfo(null);
    setZevenzipInfo(null);
    setArchiefIngangen([]);
    setEditorDialoogOpen(false);

    const laad = async () => {
      setLaden(true);
      try {
        if (isTekstOfCode) {
          const r = await cloudClient.bewerken({ actie: 'lees', bestandId: b.id });
          if (!actief) return;
          const conceptTekst = typeof r.concept?.tekst === 'string' ? r.concept.tekst : null;
          setTekstInhoud(conceptTekst !== null ? conceptTekst : String(r.tekst ?? ''));
          setBasisSha(String(r.sha256 || b.sha256 || ''));
          setHeeftConcept(conceptTekst !== null);
          setConceptStatus(conceptTekst !== null ? 'concept-opgeslagen' : 'schoon');
          return;
        }

        if (familie === 'raw-foto') {
          const r = await cloudClient.bewerken({ actie: 'raw-info', bestandId: b.id });
          if (!actief) return;
          setRawInfo(r);
          const jpgB64 = String(r.voorbeeldJpegB64 || r.jpegB64 || '');
          if (jpgB64) {
            const bl = new Blob([vanB64(jpgB64) as unknown as BlobPart], { type: 'image/jpeg' });
            gemaaktBeeldUrl = URL.createObjectURL(bl);
            setBeeldUrl(gemaaktBeeldUrl);
          }
          return;
        }

        if (familie === 'video' || familie === 'audio') {
          const delen: Uint8Array[] = [];
          const stukGrootte = 2 * 1024 * 1024;
          const maxTeLezen = Math.min(Math.max(b.bytes, stukGrootte), 48 * 1024 * 1024);
          let gelezen = 0;
          let doelMime = b.mime || (familie === 'video' ? 'video/mp4' : 'audio/mpeg');
          for (let offset = 0; offset < maxTeLezen; offset += stukGrootte) {
            const d = await cloudClient.bewerken({
              actie: 'media-deel',
              bestandId: b.id,
              offset,
              lengte: stukGrootte,
            });
            if (!actief) return;
            const b64 = String(d.data || '');
            if (!b64) break;
            const bytes = vanB64(b64);
            delen.push(bytes);
            gelezen += bytes.byteLength;
            if (d.mime) doelMime = String(d.mime);
            setMediaGeladenBytes(gelezen);
            if (gelezen >= Number(d.totaalBytes || b.bytes || 0) || bytes.byteLength < stukGrootte) break;
          }
          if (!actief) return;
          const mediaBlob = new Blob(delen as unknown as BlobPart[], { type: doelMime });
          gemaaktMediaUrl = URL.createObjectURL(mediaBlob);
          setMediaUrl(gemaaktMediaUrl);
          return;
        }

        if (familie === 'archief') {
          if (extensieVan(b.naam) === '7z') {
            const z7 = await cloudClient.bewerken({ actie: 'zevenzip-info', bestandId: b.id });
            if (actief) setZevenzipInfo(z7);
          } else {
            const ar = await cloudClient.archiefInhoud(b.id);
            if (actief) setArchiefIngangen(ar.ingangen || []);
          }
          return;
        }

        // PDF, DOCX, XLSX/CSV, PPTX, Afbeelding/SVG, EPUB, 3D/CAD
        const d = await cloudClient.download(b.id);
        if (!actief) return;
        const echteMime =
          extensieVan(b.naam) === 'svg'
            ? 'image/svg+xml'
            : d.mime || b.mime || 'application/octet-stream';
        const bl = new Blob([vanB64(d.data) as unknown as BlobPart], { type: echteMime });
        setBlobData(bl);

        if (familie === 'afbeelding-svg') {
          gemaaktBeeldUrl = URL.createObjectURL(bl);
          setBeeldUrl(gemaaktBeeldUrl);
          return;
        }

        if (familie !== 'pdf') {
          const motor = await laadVoorbeeldMotor();
          const p = await motor.loadMailAttachmentPreviewFromBlob({
            blob: bl,
            filename: d.naam || b.naam,
            contentType: echteMime,
          });
          if (!actief) {
            motor.revokeMailAttachmentPreview(p);
            return;
          }
          geladenPreview = p;
          setPreviewObj(p);
        }
      } catch (e) {
        if (actief) setFout(cloudFoutTekst(lang, e));
      } finally {
        if (actief) setLaden(false);
      }
    };

    void laad();
    return () => {
      actief = false;
      if (conceptTimer.current) window.clearTimeout(conceptTimer.current);
      if (gemaaktBeeldUrl) URL.revokeObjectURL(gemaaktBeeldUrl);
      if (gemaaktMediaUrl) URL.revokeObjectURL(gemaaktMediaUrl);
      if (geladenPreview) {
        const p = geladenPreview;
        void laadVoorbeeldMotor().then((m) => m.revokeMailAttachmentPreview(p));
      }
    };
  }, [b.id, b.naam, b.mime, b.bytes, b.sha256, familie, isTekstOfCode, lang]);

  const laadOpmerkingen = useCallback(async () => {
    try {
      const r = await cloudClient.bewerken({ actie: 'opmerkingen-lijst', bestandId: b.id });
      const lijst = (r.opmerkingen || []) as Array<Record<string, any>>;
      setOpmerkingen(
        lijst.map((o) => ({
          id: String(o.id),
          tekst: String(o.tekst || ''),
          ankerPaginanummer: o.ankerPaginanummer ?? o.pagina ?? null,
          ankerRegel: o.ankerRegel ?? o.regel ?? null,
          opgelost: Boolean(o.opgelost),
          auteurEmail: o.auteurEmail ? String(o.auteurEmail) : undefined,
          aangemaaktOp: String(o.aangemaaktOp || new Date().toISOString()),
        })),
      );
    } catch {
      // Коментарі є додатковим шаром і не блокують відкриття файла
    }
  }, [b.id]);

  const laadVersies = useCallback(async () => {
    try {
      setVersies(await cloudClient.versies(b.id));
    } catch {
      setVersies([]);
    }
  }, [b.id]);

  useEffect(() => {
    void laadOpmerkingen();
    void laadVersies();
  }, [laadOpmerkingen, laadVersies]);

  // Відкладене автозбереження чернетки тексту/коду (concept-bewaar)
  const wijzigTekstMetConcept = (waarde: string) => {
    setTekstInhoud(waarde);
    setConceptStatus('concept-bezig');
    if (conceptTimer.current) window.clearTimeout(conceptTimer.current);
    conceptTimer.current = window.setTimeout(() => {
      void cloudClient
        .bewerken({
          actie: 'concept-bewaar',
          bestandId: b.id,
          tekst: waarde,
          basisSha256: basisSha || undefined,
        })
        .then(() => {
          setHeeftConcept(true);
          setConceptStatus('concept-opgeslagen');
        })
        .catch(() => undefined);
    }, 900);
  };

  const bewaarTekstVersie = async () => {
    setBezig(true);
    setFout('');
    try {
      if (familie === 'code' && extensieVan(b.naam) === 'json') {
        try {
          JSON.parse(tekstInhoud);
        } catch {
          setFout(tr(lang, 'Синтаксична помилка у JSON: перевірте лапки та коми перед збереженням.', 'Syntaxisfout in JSON: controleer aanhalingstekens en komma’s vóór het opslaan.'));
          setBezig(false);
          return;
        }
      }
      const r = await cloudClient.bewerken({
        actie: 'opslaan',
        bestandId: b.id,
        tekst: tekstInhoud,
        verwachteSha256: basisSha || undefined,
      });
      const nieuweSha = String(r.bestand?.sha256 || r.sha256 || '');
      if (nieuweSha) setBasisSha(nieuweSha);
      setHeeftConcept(false);
      setConceptStatus('opgeslagen');
      if (r.bestand) onBijgewerkt(r.bestand as CloudBestand);
      await laadVersies();
      toon(tr(lang, 'Нову версію збережено у сховищі (попередня доступна в історії версій).', 'Nieuwe versie opgeslagen (vorige revisie staat in de versiegeschiedenis).'));
    } catch (e) {
      if (e instanceof CloudFout && e.code === 'VERSIE_CONFLICT') {
        setFout(
          tr(
            lang,
            'Конфлікт версій (409): файл уже змінено іншим сеансом. Перегляньте вкладку «Версії» або збережіть як копію.',
            'Versieconflict (409): het bestand is elders bijgewerkt. Controleer «Versies» of bewaar als kopie.',
          ),
        );
      } else {
        setFout(cloudFoutTekst(lang, e));
      }
    } finally {
      setBezig(false);
    }
  };

  const verwerpConcept = async () => {
    setBezig(true);
    setFout('');
    try {
      await cloudClient.bewerken({ actie: 'concept-verwerp', bestandId: b.id });
      const r = await cloudClient.bewerken({ actie: 'lees', bestandId: b.id });
      setTekstInhoud(String(r.tekst ?? ''));
      setHeeftConcept(false);
      setConceptStatus('schoon');
      toon(tr(lang, 'Чернетку скасовано, відновлено збережену версію.', 'Concept verworpen, laatst opgeslagen versie hersteld.'));
    } catch (e) {
      setFout(cloudFoutTekst(lang, e));
    } finally {
      setBezig(false);
    }
  };

  const vervangMetBestand = async (bestandVanSchijf: File) => {
    setBezig(true);
    setFout('');
    try {
      const vernieuwd = await stuurBlobAlsVervanging(
        bestandVanSchijf,
        b.naam,
        bestandVanSchijf.type || b.mime || 'application/octet-stream',
        b.mapId,
        b.id,
      );
      onBijgewerkt(vernieuwd);
      await laadVersies();
      toon(tr(lang, 'Файл оновлено новою версією, попередня збережена в історії.', 'Bestand vervangen door nieuwe versie; vorige versie bewaard.'));
    } catch (e) {
      setFout(cloudFoutTekst(lang, e));
    } finally {
      setBezig(false);
    }
  };

  const verwerkIngebouwdeEditorUitvoer = async (uit: { filename: string; contentType: string; blob: Blob }) => {
    setBezig(true);
    setFout('');
    try {
      const vernieuwd = await stuurBlobAlsVervanging(uit.blob, b.naam, uit.contentType || b.mime, b.mapId, b.id);
      onBijgewerkt(vernieuwd);
      await laadVersies();
      setEditorDialoogOpen(false);
      toon(tr(lang, 'Зміни збережено як нову версію файла.', 'Wijzigingen opgeslagen als nieuwe bestandsversie.'));
    } catch (e) {
      setFout(cloudFoutTekst(lang, e));
    } finally {
      setBezig(false);
    }
  };

  const voegOpmerkingToe = async () => {
    const tekst = nieuweOpmerking.trim();
    if (!tekst) return;
    setBezig(true);
    setFout('');
    try {
      const pNum = ankerPagina.trim() ? Number(ankerPagina) : undefined;
      const rNum = ankerRegel.trim() ? Number(ankerRegel) : undefined;
      await cloudClient.bewerken({
        actie: 'opmerking-bewaar',
        bestandId: b.id,
        tekst,
        ...(Number.isFinite(pNum) && (pNum as number) > 0 ? { ankerPaginanummer: pNum } : {}),
        ...(Number.isFinite(rNum) && (rNum as number) > 0 ? { ankerRegel: rNum } : {}),
      });
      setNieuweOpmerking('');
      setAnkerPagina('');
      setAnkerRegel('');
      await laadOpmerkingen();
    } catch (e) {
      setFout(cloudFoutTekst(lang, e));
    } finally {
      setBezig(false);
    }
  };

  const wisselOpmerkingOpgelost = async (opm: WerkbankOpmerking) => {
    setBezig(true);
    setFout('');
    try {
      await cloudClient.bewerken({
        actie: 'opmerking-oplossen',
        bestandId: b.id,
        opmerkingId: opm.id,
        id: opm.id,
        opgelost: !opm.opgelost,
      });
      await laadOpmerkingen();
    } catch (e) {
      setFout(cloudFoutTekst(lang, e));
    } finally {
      setBezig(false);
    }
  };

  const maakZipPakket = async () => {
    setBezig(true);
    setFout('');
    try {
      const r = await cloudClient.bewerken({
        actie: 'inpakken',
        bestandIds: [b.id],
        naam: inpakNaam.trim() || `${b.naam.replace(/\.[^.]+$/, '')}-pakket.zip`,
        mapId: b.mapId,
      });
      toon(tr(lang, `Створено ZIP-архів (${r.bestand?.naam || 'архів'}).`, `ZIP-archief aangemaakt (${r.bestand?.naam || 'archief'}).`));
    } catch (e) {
      setFout(cloudFoutTekst(lang, e));
    } finally {
      setBezig(false);
    }
  };

  const downloadOrigineel = async (versiePad?: string) => {
    setBezig(true);
    setFout('');
    try {
      const d = await cloudClient.download(b.id, versiePad);
      bewaarBlob(d.naam || b.naam, new Blob([vanB64(d.data) as unknown as BlobPart], { type: d.mime || 'application/octet-stream' }));
    } catch (e) {
      setFout(cloudFoutTekst(lang, e));
    } finally {
      setBezig(false);
    }
  };

  const ebookCap = useMemo(() => (familie === 'ebook' ? mailEbookCapability(b.naam, b.mime) : null), [familie, b.naam, b.mime]);
  const cadCap = useMemo(() => (familie === 'cad-3d' ? mailCadCapability(b.naam, b.mime) : null), [familie, b.naam, b.mime]);
  const regelTelling = useMemo(() => (isTekstOfCode ? Math.max(1, tekstInhoud.split('\n').length) : 1), [isTekstOfCode, tekstInhoud]);

  return (
    <Laag
      lang={lang}
      soort='scherm'
      titel={`${b.naam} · ${tr(lang, 'Робочий верстат', 'Bestandswerkbank')}`}
      onSluit={onSluit}
      data={{ 'cvn-werkbank': b.id, 'cvn-wb-familie': familie }}
    >
      <div className='cvn-werkbank'>
        {fout ? <p className='cvn-melding is-fout' role='alert'>{fout}</p> : null}

        <header className='cvn-wb-kop'>
          <div className='cvn-wb-kop-links'>
            <span className={`cvn-wb-status${heeftConcept ? ' is-concept' : ''}`} data-cvn-wb-concept={conceptStatus}>
              {conceptStatus === 'concept-bezig'
                ? tr(lang, 'Автозбереження чернетки…', 'Concept automatisch bewaren…')
                : conceptStatus === 'concept-opgeslagen'
                  ? tr(lang, 'Є незбережена чернетка', 'Onopgeslagen concept actief')
                  : conceptStatus === 'opgeslagen'
                    ? tr(lang, 'Версію збережено', 'Versie opgeslagen')
                    : `${bytesTekst(lang, b.bytes)} · ${familie}`}
            </span>

            {isTekstOfCode ? (
              <>
                <button type='button' className='cvn-knop is-hoofd is-klein' disabled={bezig || laden} onClick={() => void bewaarTekstVersie()} data-cvn-wb-opslaan=''>
                  <Save aria-hidden='true' />
                  {tr(lang, 'Зберегти нову версію', 'Nieuwe versie opslaan')}
                </button>
                {heeftConcept ? (
                  <button type='button' className='cvn-knop is-klein' disabled={bezig} onClick={() => void verwerpConcept()}>
                    <RotateCcw aria-hidden='true' />
                    {tr(lang, 'Скасувати чернетку', 'Concept verwerpen')}
                  </button>
                ) : null}
              </>
            ) : null}

            {(familie === 'pdf' || familie === 'kantoor-doc' || familie === 'rekenblad' || familie === 'presentatie') && previewObj ? (
              <button type='button' className='cvn-knop is-hoofd is-klein' disabled={bezig} onClick={() => setEditorDialoogOpen(true)} data-cvn-wb-open-editor=''>
                <Layers aria-hidden='true' />
                {tr(lang, 'Редагувати вміст (нова версія)', 'Inhoud bewerken (nieuwe versie)')}
              </button>
            ) : null}
          </div>

          <div className='cvn-wb-kop-rechts'>
            <input
              ref={vervangInputRef}
              type='file'
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.currentTarget.value = '';
                if (f) void vervangMetBestand(f);
              }}
            />
            <button
              type='button'
              className='cvn-knop is-klein'
              disabled={bezig}
              onClick={() => vervangInputRef.current?.click()}
              data-cvn-wb-vervang={b.id}
            >
              <Upload aria-hidden='true' />
              {tr(lang, 'Замінити версію файла', 'Bestandsversie vervangen')}
            </button>
            <button type='button' className='cvn-knop is-klein' disabled={bezig} onClick={() => void downloadOrigineel()}>
              <Download aria-hidden='true' />
              {tr(lang, 'Завантажити', 'Downloaden')}
            </button>
            <button
              type='button'
              className={`cvn-knop is-klein${zijpaneelOpen ? ' is-actief' : ''}`}
              aria-pressed={zijpaneelOpen}
              onClick={() => setZijpaneelOpen((v) => !v)}
            >
              <BrainCircuit aria-hidden='true' />
              {tr(lang, 'ШІ та реквізити', 'AI en herkenning')}
            </button>
          </div>
        </header>

        <nav className='cvn-wb-tabs' aria-label={tr(lang, 'Вкладки верстата файла', 'Tabbladen van de bestandswerkbank')}>
          <button
            type='button'
            className={`cvn-knop is-klein${actieveTab === 'werkvlak' ? ' is-actief' : ''}`}
            aria-pressed={actieveTab === 'werkvlak'}
            onClick={() => setActieveTab('werkvlak')}
          >
            <FileText aria-hidden='true' />
            {tr(lang, 'Робоче полотно', 'Werkvlak')}
          </button>
          <button
            type='button'
            className={`cvn-knop is-klein${actieveTab === 'opmerkingen' ? ' is-actief' : ''}`}
            aria-pressed={actieveTab === 'opmerkingen'}
            onClick={() => setActieveTab('opmerkingen')}
            data-cvn-wb-tab='opmerkingen'
          >
            <MessageSquarePlus aria-hidden='true' />
            {tr(lang, `Коментарі (${opmerkingen.length})`, `Opmerkingen (${opmerkingen.length})`)}
          </button>
          <button
            type='button'
            className={`cvn-knop is-klein${actieveTab === 'versies' ? ' is-actief' : ''}`}
            aria-pressed={actieveTab === 'versies'}
            onClick={() => setActieveTab('versies')}
            data-cvn-wb-tab='versies'
          >
            <History aria-hidden='true' />
            {tr(lang, `Історія версій (${versies.length})`, `Versies (${versies.length})`)}
          </button>
        </nav>

        <div className={`cvn-wb-layout${zijpaneelOpen ? '' : ' zonder-zijpaneel'}`}>
          <div className='cvn-wb-vlak'>
            {actieveTab === 'werkvlak' ? (
              laden ? (
                <p className='cvn-hint' role='status' aria-busy='true'>
                  <LoaderCircle className='cvn-draai' aria-hidden='true' />
                  {tr(lang, 'Готуємо робоче полотно файла…', 'Bestandswerkvlak voorbereiden…')}
                </p>
              ) : familie === 'pdf' && blobData ? (
                <Suspense fallback={<p className='cvn-hint'>{tr(lang, 'Завантаження переглядача PDF…', 'PDF-weergave laden…')}</p>}>
                  <MailPdfVoorbeeld blob={blobData} filename={b.naam} lang={lang} />
                </Suspense>
              ) : familie === 'tekst-markdown' ? (
                <div>
                  <label className='cvn-hint' htmlFor={`wb-txt-${b.id}`}>
                    <FileText aria-hidden='true' />{' '}
                    {tr(lang, 'Текстовий та розмітковий редактор (.txt / .md)', 'Tekst- en markdownbewerker (.txt / .md)')}
                  </label>
                  <textarea
                    id={`wb-txt-${b.id}`}
                    className='cvn-wb-tekst-editor'
                    value={tekstInhoud}
                    onChange={(e) => wijzigTekstMetConcept(e.target.value)}
                    data-cvn-wb-tekst=''
                  />
                </div>
              ) : familie === 'code' ? (
                <div>
                  <p className='cvn-hint'>
                    <Code2 aria-hidden='true' />{' '}
                    {tr(lang, ' Структурований код і конфігурація (безпечний режим без виконання сценаріїв)', 'Gestructureerde broncode en configuratie (veilige modus zonder uitvoering)')}
                  </p>
                  <div className='cvn-wb-code-wrap'>
                    <pre className='cvn-wb-regels' aria-hidden='true'>
                      {Array.from({ length: Math.min(regelTelling, 2000) }, (_, i) => i + 1).join('\n')}
                    </pre>
                    <textarea
                      className='cvn-wb-code-editor'
                      value={tekstInhoud}
                      onChange={(e) => wijzigTekstMetConcept(e.target.value)}
                      spellCheck={false}
                      aria-label={tr(lang, 'Вміст файлу коду', 'Inhoud van het bronbestand')}
                      data-cvn-wb-code=''
                    />
                  </div>
                </div>
              ) : familie === 'afbeelding-svg' && beeldUrl ? (
                <div>
                  <div className='cvn-ai-snel'>
                    <ImageIcon aria-hidden='true' />
                    <span>{tr(lang, 'Безпечне графічне полотно (Afbeelding / SVG)', 'Veilig afbeeldingsvlak (Afbeelding / SVG)')}</span>
                    <button type='button' className='cvn-knop is-klein' onClick={() => setBeeldZoom((z) => Math.max(0.25, +(z - 0.25).toFixed(2)))}>
                      <ZoomOut aria-hidden='true' /> −
                    </button>
                    <span>{Math.round(beeldZoom * 100)}%</span>
                    <button type='button' className='cvn-knop is-klein' onClick={() => setBeeldZoom((z) => Math.min(4, +(z + 0.25).toFixed(2)))}>
                      <ZoomIn aria-hidden='true' /> +
                    </button>
                  </div>
                  <div className='cvn-wb-beeld-kader'>
                    <img src={beeldUrl} alt={b.naam} style={{ transform: `scale(${beeldZoom})` }} />
                  </div>
                </div>
              ) : familie === 'raw-foto' && rawInfo ? (
                <div>
                  <h3>
                    <Camera aria-hidden='true' />
                    {tr(lang, 'Фотографічний сирий знімок (RAW + EXIF)', 'Fotografisch RAW-bestand (RAW + EXIF)')}
                  </h3>
                  <dl className='cvn-wb-raw-meta'>
                    <div><dt>{tr(lang, 'Камера', 'Camera')}</dt><dd>{String(rawInfo.exif?.model || rawInfo.model || '—')}</dd></div>
                    <div><dt>{tr(lang, 'Роздільна здатність', 'Resolutie')}</dt><dd>{rawInfo.exif?.breedte || rawInfo.breedte ? `${rawInfo.exif?.breedte || rawInfo.breedte} × ${rawInfo.exif?.hoogte || rawInfo.hoogte}` : '—'}</dd></div>
                    <div><dt>ISO</dt><dd>{String(rawInfo.exif?.iso || rawInfo.iso || '—')}</dd></div>
                    <div><dt>{tr(lang, 'Контейнер', 'Container')}</dt><dd>{String(rawInfo.formaat || extensieVan(b.naam).toUpperCase())}</dd></div>
                  </dl>
                  {beeldUrl ? (
                    <div className='cvn-wb-beeld-kader'>
                      <img src={beeldUrl} alt={b.naam} />
                    </div>
                  ) : null}
                </div>
              ) : familie === 'video' && mediaUrl ? (
                <div className='cvn-wb-media'>
                  <p className='cvn-hint'>
                    <Film aria-hidden='true' />{' '}
                    {tr(lang, `Потокове відео (${bytesTekst(lang, mediaGeladenBytes)} завантажено у буфер програвача)`, `Stromende video (${bytesTekst(lang, mediaGeladenBytes)} geladen)`)}
                  </p>
                  <video controls src={mediaUrl} preload='metadata' />
                </div>
              ) : familie === 'audio' && mediaUrl ? (
                <div className='cvn-wb-media'>
                  <p className='cvn-hint'>
                    <Music aria-hidden='true' />{' '}
                    {tr(lang, `Потокове аудіо (${bytesTekst(lang, mediaGeladenBytes)})`, `Stromende audio (${bytesTekst(lang, mediaGeladenBytes)})`)}
                  </p>
                  <audio controls src={mediaUrl} preload='metadata' />
                </div>
              ) : familie === 'archief' ? (
                <div>
                  <h3>
                    <Archive aria-hidden='true' />
                    {tr(lang, 'Огляд та пакування архіву (ZIP / 7Z / TAR)', 'Archiefverkenner en inpakken (ZIP / 7Z / TAR)')}
                  </h3>
                  {zevenzipInfo ? (
                    <p className='cvn-hint'>
                      7-Zip · {tr(lang, `підтверджено сигнатуру 7z, розмір ${bytesTekst(lang, Number(zevenzipInfo.bytes || b.bytes))}`, `7z-signatuur bevestigd, omvang ${bytesTekst(lang, Number(zevenzipInfo.bytes || b.bytes))}`)}
                    </p>
                  ) : null}
                  {archiefIngangen.length > 0 ? (
                    <>
                      <div className='cvn-ai-snel'>
                        <button
                          type='button'
                          className='cvn-knop is-klein'
                          disabled={bezig}
                          onClick={() =>
                            void cloudClient
                              .archiefUitpakken(b.id, {
                                doelMapId: b.mapId,
                                ...(gekozenArchiefPaden.length ? { paden: gekozenArchiefPaden } : {}),
                                inEigenMap: true,
                              })
                              .then((u) => toon(tr(lang, `Розпаковано файлів: ${u.uitgepakteBestanden}.`, `Uitgepakte bestanden: ${u.uitgepakteBestanden}.`)))
                              .catch((e) => setFout(cloudFoutTekst(lang, e)))
                          }
                        >
                          <FolderOutput aria-hidden='true' />
                          {tr(lang, 'Розпакувати в теку', 'Uitpakken in map')}
                        </button>
                      </div>
                      <ul className='cvn-mini-lijst'>
                        {archiefIngangen.slice(0, 150).map((ing) => {
                          const aan = gekozenArchiefPaden.includes(ing.pad);
                          return (
                            <li key={ing.pad}>
                              <label>
                                <input
                                  type='checkbox'
                                  checked={aan}
                                  onChange={() =>
                                    setGekozenArchiefPaden((oud) => (aan ? oud.filter((p) => p !== ing.pad) : [...oud, ing.pad]))
                                  }
                                />{' '}
                                {ing.pad} ({bytesTekst(lang, ing.bytes)})
                              </label>
                            </li>
                          );
                        })}
                      </ul>
                    </>
                  ) : null}
                  <div className='cvn-ai-snel'>
                    <input
                      value={inpakNaam}
                      onChange={(e) => setInpakNaam(e.target.value)}
                      placeholder={tr(lang, 'Назва нового ZIP-архіву…', 'Naam voor nieuw ZIP-archief…')}
                      aria-label={tr(lang, 'Назва нового ZIP-архіву', 'Naam van nieuw ZIP-archief')}
                    />
                    <button type='button' className='cvn-knop is-klein' disabled={bezig} onClick={() => void maakZipPakket()}>
                      <PackagePlus aria-hidden='true' />
                      {tr(lang, 'Запакувати у ZIP', 'Inpakken als ZIP')}
                    </button>
                  </div>
                </div>
              ) : familie === 'ebook' && previewObj && ebookCap ? (
                <Suspense fallback={<p className='cvn-hint'><BookOpen aria-hidden='true' /> {tr(lang, 'Завантаження книги…', 'E-boek laden…')}</p>}>
                  <MailEbookVoorbeeld preview={previewObj} capability={ebookCap} lang={lang} />
                </Suspense>
              ) : familie === 'cad-3d' && previewObj && cadCap ? (
                <Suspense fallback={<p className='cvn-hint'>{tr(lang, 'Завантаження геометрії 3D/CAD…', '3D/CAD-geometrie laden…')}</p>}>
                  <MailCadVoorbeeld preview={previewObj} capability={cadCap} lang={lang} />
                </Suspense>
              ) : (familie === 'kantoor-doc' || familie === 'rekenblad' || familie === 'presentatie') && previewObj ? (
                <div>
                  <p className='cvn-hint'>
                    {familie === 'rekenblad' ? <FileSpreadsheet aria-hidden='true' /> : familie === 'presentatie' ? <Presentation aria-hidden='true' /> : <FileText aria-hidden='true' />}{' '}
                    {tr(
                      lang,
                      'Документ готовий до безпечного перегляду та редагування без зовнішніх служб. Натисніть «Редагувати вміст», щоб внести зміни зі збереженням ревізії.',
                      'Document gereed voor veilige weergave en bewerking zonder externe diensten. Klik op «Inhoud bewerken» om een nieuwe revisie op te slaan.',
                    )}
                  </p>
                  <button type='button' className='cvn-knop is-hoofd' onClick={() => setEditorDialoogOpen(true)}>
                    {tr(lang, 'Відкрити вбудований редактор', 'Ingebouwde bewerker openen')}
                  </button>
                </div>
              ) : (
                <p className='cvn-hint'>
                  {tr(lang, 'Файл доступний для завантаження, коментування, версій та аналізу ШІ.', 'Bestand beschikbaar voor downloaden, opmerkingen, versies en AI-analyse.')}
                </p>
              )
            ) : null}

            {actieveTab === 'opmerkingen' ? (
              <div className='cvn-wb-opmerkingen' data-cvn-wb-opmerkingen=''>
                <h3>
                  <MessageSquarePlus aria-hidden='true' />
                  {tr(lang, 'Посторінкові та рядкові коментарі', 'Pagina- en regelgebonden opmerkingen')}
                </h3>
                <div className='cvn-laag-vorm'>
                  <textarea
                    rows={2}
                    value={nieuweOpmerking}
                    onChange={(e) => setNieuweOpmerking(e.target.value)}
                    placeholder={tr(lang, 'Нотатка чи зауваження до сторінки або рядка…', 'Opmerking bij een pagina of regel…')}
                    aria-label={tr(lang, 'Текст коментаря', 'Tekst van de opmerking')}
                  />
                  <div className='cvn-ai-snel'>
                    <input
                      type='number'
                      min={1}
                      value={ankerPagina}
                      onChange={(e) => setAnkerPagina(e.target.value)}
                      placeholder={tr(lang, 'Сторінка', 'Pagina')}
                      aria-label={tr(lang, 'Номер сторінки', 'Paginanummer')}
                    />
                    <input
                      type='number'
                      min={1}
                      value={ankerRegel}
                      onChange={(e) => setAnkerRegel(e.target.value)}
                      placeholder={tr(lang, 'Рядок', 'Regel')}
                      aria-label={tr(lang, 'Номер рядка', 'Regelnummer')}
                    />
                    <button
                      type='button'
                      className='cvn-knop is-hoofd is-klein'
                      disabled={bezig || !nieuweOpmerking.trim()}
                      onClick={() => void voegOpmerkingToe()}
                      data-cvn-opmerking-bewaar=''
                    >
                      {tr(lang, 'Додати коментар', 'Opmerking toevoegen')}
                    </button>
                  </div>
                </div>

                {opmerkingen.length === 0 ? (
                  <p className='cvn-hint'>{tr(lang, 'Коментарів до цього документа ще немає.', 'Nog geen opmerkingen bij dit bestand.')}</p>
                ) : (
                  opmerkingen.map((opm) => (
                    <article key={opm.id} className={`cvn-wb-opmerking-kaart${opm.opgelost ? ' is-opgelost' : ''}`}>
                      <div className='cvn-wb-opmerking-kop'>
                        <span>
                          {opm.ankerPaginanummer ? `${tr(lang, 'Стор.', 'Pag.')} ${opm.ankerPaginanummer} ` : ''}
                          {opm.ankerRegel ? `${tr(lang, 'Рядок', 'Regel')} ${opm.ankerRegel} ` : ''}
                          · {datumTekst(lang, opm.aangemaaktOp)}
                        </span>
                        <button
                          type='button'
                          className='cvn-knop is-klein'
                          disabled={bezig}
                          onClick={() => void wisselOpmerkingOpgelost(opm)}
                          data-cvn-opmerking-oplossen={opm.id}
                        >
                          <Check aria-hidden='true' />
                          {opm.opgelost ? tr(lang, 'Відкрити знову', 'Heropenen') : tr(lang, 'Позначити вирішеним', 'Als opgelost markeren')}
                        </button>
                      </div>
                      <p style={{ margin: 0 }}>{opm.tekst}</p>
                    </article>
                  ))
                )}
              </div>
            ) : null}

            {actieveTab === 'versies' ? (
              <div data-cvn-wb-versies=''>
                <h3>
                  <History aria-hidden='true' />
                  {tr(lang, 'Історія збережених версій', 'Geschiedenis van opgeslagen versies')}
                </h3>
                {versies.length === 0 ? (
                  <p className='cvn-hint'>
                    {tr(lang, 'Попередніх версій ще немає — вони автоматично створюються під час редагування або заміни.', 'Nog geen eerdere versies — die worden automatisch bewaard bij bewerken of vervangen.')}
                  </p>
                ) : (
                  <ul className='cvn-versie-rijen'>
                    {versies.map((v) => (
                      <li key={v.pad}>
                        <span>{datumTekst(lang, v.op)}</span>
                        <span>{bytesTekst(lang, v.bytes)}</span>
                        <span className='cvn-versie-acties'>
                          <button
                            type='button'
                            className='cvn-knop is-klein'
                            disabled={bezig}
                            onClick={() =>
                              void cloudClient
                                .versieHerstel(b.id, v.pad)
                                .then((n) => {
                                  onBijgewerkt(n);
                                  void laadVersies();
                                  toon(tr(lang, 'Попередню версію відновлено.', 'Vorige versie teruggezet.'));
                                })
                                .catch((e) => setFout(cloudFoutTekst(lang, e)))
                            }
                          >
                            <RotateCcw aria-hidden='true' />
                            {tr(lang, 'Відновити', 'Terugzetten')}
                          </button>
                          <button type='button' className='cvn-knop is-klein is-stil' disabled={bezig} onClick={() => void downloadOrigineel(v.pad)}>
                            <Download aria-hidden='true' />
                            {tr(lang, 'Завантажити', 'Downloaden')}
                          </button>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ) : null}
          </div>

          {zijpaneelOpen ? (
            <div style={{ display: 'grid', gap: 'var(--ruimte-3, 12px)' }}>
              <HerkenningEnBelang lang={lang} bestandId={b.id} />
              <CloudAiPaneel
                lang={lang}
                bronnen={[{ id: b.id, naam: b.naam }]}
                zaakId={zaakId || b.zaakId || null}
                toon={toon}
              />
            </div>
          ) : null}
        </div>

        {/* Вбудовані спеціалізовані редактори для DOCX / PDF-анотацій, XLSX/CSV та PPTX */}
        {editorDialoogOpen && previewObj ? (
          <Suspense fallback={<p className='cvn-hint'>{tr(lang, 'Відкриваємо редактор…', 'Bewerker openen…')}</p>}>
            {familie === 'rekenblad' ? (
              <MailRekenbladBewerker
                lang={lang}
                preview={previewObj}
                onMinimize={() => setEditorDialoogOpen(false)}
                onClose={() => setEditorDialoogOpen(false)}
                onComplete={(uit) => void verwerkIngebouwdeEditorUitvoer(uit)}
              />
            ) : familie === 'presentatie' ? (
              <MailPresentatieBewerker
                lang={lang}
                preview={previewObj}
                onMinimize={() => setEditorDialoogOpen(false)}
                onClose={() => setEditorDialoogOpen(false)}
                onComplete={(uit) => void verwerkIngebouwdeEditorUitvoer(uit)}
              />
            ) : (
              <MailRijkDocumentBewerker
                lang={lang}
                preview={previewObj}
                startModus={familie === 'pdf' ? 'annotate' : 'content'}
                onMinimize={() => setEditorDialoogOpen(false)}
                onClose={() => setEditorDialoogOpen(false)}
                onComplete={(uit) => void verwerkIngebouwdeEditorUitvoer(uit)}
              />
            )}
          </Suspense>
        ) : null}
      </div>
    </Laag>
  );
}
