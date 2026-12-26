import {
  CalendarDays,
  Check,
  FileText,
  Highlighter,
  LoaderCircle,
  Minimize2,
  Move,
  Palette,
  Pen,
  Pencil,
  PenLine,
  PenTool,
  RotateCcw,
  Save,
  Stamp,
  Trash2,
  Type,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { leesDataUrl } from '../shared/bestand-lezen';
import { useEffect, useRef, useState } from 'react';
import { PDFCheckBox, PDFDocument, PDFTextField } from 'pdf-lib';
import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist';
import { readPdfProfileClaims, type PdfProfileClaim } from './mail-pdf-profiel';
import './mail-vaste-indeling.css';
import {
  extractMailArchiveEntry,
  parseMailArchiveEntries,
  resolveMailAttachmentType,
  type MailAttachmentPreview,
} from './MailBijlageVoorbeeld';
import MailComposeEditor, { type MailComposeEditorHandle } from './MailOpstelBewerker';
import MailSourceWorkspace from './MailBronWerkruimte';
import { mailDocumentCapability, type MailDocumentExportFormat } from './mail-document-mogelijkheden';
import { exportMailDocumentContent, loadMailDocumentContent } from './mail-document-inhoud';
import { exportMailDocxCopy, inspectMailDocxCopy } from './mail-docx-kopie';
import { exportMailDocumentSource, validateMailDocumentSource } from './mail-document-bron';
import {
  begrensGetal,
  berekenPenStijl,
  HANDTEKENING_KLEUREN,
  herschaalHandtekeningKader,
  normaliseerPaginaStreken,
  PEN_SOORTEN,
  verplaatsHandtekeningKader,
  type KaderGreep,
  type PenPunt,
  type PenSoort,
  type PenStreek,
} from './mail-handtekening-gereedschap';
import './mail-document.css';
import './mail/mail-lezer-opstel.css';

GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();

export type MailDraftAttachment = {
  id: string;
  filename: string;
  contentType: string;
  blob: Blob;
};

type Tool = 'signature' | 'check' | 'stamp' | 'date' | 'text';

type Mark = {
  id: string;
  page: number;
  /** Центр X у відсотках ширини сторінки (0..100). */
  x: number;
  /** Центр Y у відсотках висоти сторінки (0..100). */
  y: number;
  /** Ширина рамки у відсотках ширини сторінки (для масштабування за кути й боки). */
  w?: number;
  /** Висота рамки у відсотках висоти сторінки (для масштабування за кути й боки). */
  h?: number;
  tool: Tool;
  text: string;
  image: string;
  kleur?: string;
  penSoort?: PenSoort;
  dikte?: number;
  intensiteit?: number;
  /** Нормалізовані штрихи [0..1] для миттєвої зміни кольору/товщини/пера після встановлення підпису. */
  streken?: PenStreek[];
};

type PageView = { dataUrl: string; width: number; height: number };
type FormField = { name: string; kind: 'text' | 'check'; value: string; checked: boolean };
type SourceKind = 'pdf' | 'image' | 'text' | 'binary';
type Work = {
  blob: Blob;
  filename: string;
  contentType: string;
  kind: SourceKind;
  pages: PageView[];
  text: string;
  fields: FormField[];
  pdfProfiles: PdfProfileClaim[];
};

type Props = {
  lang: 'uk' | 'nl';
  preview: MailAttachmentPreview;
  onMinimize: () => void;
  onClose: () => void;
  onComplete: (item: MailDraftAttachment) => void;
  startModus?: 'content' | 'annotate';
};

const ext = (name: string) => name.toLowerCase().match(/\.([a-z0-9]{1,12})$/)?.[1] || '';
const base = (name: string) =>
  name
    .replace(/\.[^.]+$/, '')
    .replace(/[\\/:*?"<>|\r\n]+/g, ' ')
    .trim() || 'document';
const dataUrl = (blob: Blob) => leesDataUrl(blob);
const dataBytes = (value: string) => {
  const b64 = value.split(',')[1] || '';
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
};
const textBytes = (bytes: Uint8Array) => {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes.slice(2));
  if (bytes[0] === 0xfe && bytes[1] === 0xff) {
    const swapped = bytes.slice(2);
    for (let i = 0; i + 1 < swapped.length; i += 2) {
      const a = swapped[i];
      swapped[i] = swapped[i + 1];
      swapped[i + 1] = a;
    }
    return new TextDecoder('utf-16le').decode(swapped);
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
};
const stripXml = (value: string) =>
  value
    .replace(/<w:tab\b[^>]*\/>/gi, '\t')
    .replace(/<w:br\b[^>]*\/>/gi, '\n')
    .replace(/<\/w:p>/gi, '\n')
    .replace(/<\/a:p>/gi, '\n')
    .replace(/<\/row>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s+/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

const renderTextPages = (text: string, title: string) => {
  const width = 1240;
  const height = 1754;
  const pad = 90;
  const line = 38;
  const maxWidth = width - pad * 2;
  const lines: string[] = [];
  for (const paragraph of (text || title).split(/\r?\n/)) {
    const words = paragraph.split(/\s+/);
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d')!;
    ctx.font = '28px system-ui';
    let current = '';
    for (const word of words) {
      const next = current ? `${current} ${word}` : word;
      if (ctx.measureText(next).width > maxWidth && current) {
        lines.push(current);
        current = word;
      } else current = next;
    }
    lines.push(current);
    if (!paragraph.trim()) lines.push('');
  }
  const perPage = Math.floor((height - pad * 2) / line);
  const pages: PageView[] = [];
  for (let offset = 0; offset < Math.max(1, lines.length); offset += perPage) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = '#111';
    ctx.font = '600 32px system-ui';
    ctx.fillText(title.slice(0, 68), pad, pad - 25);
    ctx.font = '28px system-ui';
    let y = pad + 45;
    for (const row of lines.slice(offset, offset + perPage)) {
      ctx.fillText(row, pad, y);
      y += line;
    }
    pages.push({ dataUrl: canvas.toDataURL('image/png'), width, height });
  }
  return pages;
};

const imagePage = async (blob: Blob) => {
  const url = await dataUrl(blob);
  const image = new Image();
  image.src = url;
  await image.decode();
  return [{ dataUrl: url, width: image.naturalWidth || 1000, height: image.naturalHeight || 1000 }];
};

const pdfPages = async (blob: Blob) => {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const pdf = await getDocument({ data: bytes }).promise;
  const pages: PageView[] = [];
  const profiles = await readPdfProfileClaims(pdf, blob);
  try {
    for (let index = 1; index <= Math.min(pdf.numPages, 60); index++) {
      const page = await pdf.getPage(index);
      const viewport = page.getViewport({ scale: 1.25 });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      await page.render({ canvasContext: canvas.getContext('2d')!, viewport }).promise;
      pages.push({ dataUrl: canvas.toDataURL('image/png'), width: canvas.width, height: canvas.height });
      page.cleanup();
    }
  } finally {
    await pdf.destroy();
  }
  return { pages, profiles };
};

const pdfFields = async (blob: Blob) => {
  try {
    const doc = await PDFDocument.load(await blob.arrayBuffer(), { ignoreEncryption: true });
    const fields: FormField[] = [];
    for (const field of doc.getForm().getFields()) {
      if (field instanceof PDFTextField) {
        fields.push({ name: field.getName(), kind: 'text', value: field.getText() || '', checked: false });
      } else if (field instanceof PDFCheckBox) {
        fields.push({ name: field.getName(), kind: 'check', value: '', checked: field.isChecked() });
      }
    }
    return fields;
  } catch {
    return [];
  }
};

const p7sPdf = async (blob: Blob) => {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const needle = (text: string, start = 0) => {
    const target = new TextEncoder().encode(text);
    outer: for (let i = start; i <= bytes.length - target.length; i++) {
      for (let j = 0; j < target.length; j++) if (bytes[i + j] !== target[j]) continue outer;
      return i;
    }
    return -1;
  };
  const start = needle('%PDF-');
  const end = (() => {
    let found = -1;
    let next = 0;
    while ((next = needle('%%EOF', next)) >= 0) {
      found = next;
      next += 5;
    }
    return found;
  })();
  return start >= 0 && end > start ? new Blob([bytes.slice(start, end + 5)], { type: 'application/pdf' }) : null;
};

const officeText = async (blob: Blob, name: string) => {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const entries = parseMailArchiveEntries(bytes);
  const e = ext(name);
  const wanted = entries
    .filter(
      (item) =>
        !item.directory &&
        (e === 'docx'
          ? item.name === 'word/document.xml'
          : e === 'xlsx'
            ? item.name === 'xl/sharedStrings.xml' || /^xl\/worksheets\/sheet\d+\.xml$/i.test(item.name)
            : e === 'pptx'
              ? /^ppt\/slides\/slide\d+\.xml$/i.test(item.name)
              : ['odt', 'ods', 'odp'].includes(e)
                ? item.name === 'content.xml'
                : false),
    )
    .slice(0, 80);
  const texts: string[] = [];
  for (const item of wanted) {
    try {
      texts.push(stripXml(textBytes(await extractMailArchiveEntry(blob, item))));
    } catch {}
  }
  return texts.filter(Boolean).join('\n\n');
};

/**
 * Рендерить нормалізовані штрихи [0..1] у PNG-зображення з обраним кольором, видом пера, товщиною та інтенсивністю.
 * Дозволяє миттєво перефарбовувати або змінювати товщину вже поставленого підпису!
 */
const tekenStrekenDataUrl = (
  streken: readonly PenStreek[],
  kleur: string,
  penSoort: PenSoort,
  dikte: number,
  intensiteit: number,
): string => {
  const width = 560;
  const height = 220;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, width, height);

  const stijl = berekenPenStijl(penSoort, dikte, intensiteit);
  ctx.strokeStyle = kleur || '#14387f';
  ctx.fillStyle = kleur || '#14387f';
  ctx.globalAlpha = stijl.alfa;
  ctx.lineWidth = Math.max(2, stijl.lijnDiktePx * 2.1);
  ctx.lineCap = stijl.lijnHoek;
  ctx.lineJoin = 'round';
  if (penSoort === 'potlood') {
    ctx.shadowColor = kleur || '#14387f';
    ctx.shadowBlur = 0.8;
  }

  for (const streek of streken) {
    const pts = streek.punten;
    if (!pts.length) continue;
    ctx.beginPath();
    const x0 = pts[0].x * width;
    const y0 = pts[0].y * height;
    ctx.moveTo(x0, y0);
    if (pts.length === 1) {
      ctx.arc(x0, y0, Math.max(1.5, ctx.lineWidth / 2), 0, Math.PI * 2);
      ctx.fill();
      continue;
    }
    for (let i = 1; i < pts.length; i++) {
      const prev = pts[i - 1];
      const curr = pts[i];
      const mx = ((prev.x + curr.x) / 2) * width;
      const my = ((prev.y + curr.y) / 2) * height;
      ctx.quadraticCurveTo(prev.x * width, prev.y * height, mx, my);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last.x * width, last.y * height);
    ctx.stroke();
  }
  return canvas.toDataURL('image/png');
};

const markPng = async (mark: Mark) => {
  if (mark.tool === 'signature') {
    if (mark.streken?.length) {
      return dataBytes(
        tekenStrekenDataUrl(
          mark.streken,
          mark.kleur || '#14387f',
          mark.penSoort || 'pen',
          mark.dikte || 4,
          mark.intensiteit || 95,
        ),
      );
    }
    if (mark.image) return dataBytes(mark.image);
  }
  const canvas = document.createElement('canvas');
  canvas.width = mark.tool === 'check' ? 100 : 700;
  canvas.height = 160;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const kleur = mark.kleur || (mark.tool === 'stamp' ? '#a32323' : '#111827');
  ctx.lineWidth = 8;
  ctx.strokeStyle = kleur;
  ctx.fillStyle = kleur;
  if (mark.tool === 'check') {
    ctx.beginPath();
    ctx.moveTo(15, 50);
    ctx.lineTo(40, 80);
    ctx.lineTo(88, 18);
    ctx.stroke();
  } else if (mark.tool === 'stamp') {
    ctx.strokeRect(8, 12, 684, 136);
    ctx.font = '700 54px system-ui';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(mark.text || 'ПІДПИСАНО', 350, 80);
  } else {
    ctx.font = mark.tool === 'date' ? '500 46px system-ui' : '500 44px system-ui';
    ctx.textBaseline = 'middle';
    ctx.fillText(mark.text, 12, 80);
  }
  return dataBytes(canvas.toDataURL('image/png'));
};

const applyPdfMarks = async (doc: PDFDocument, marks: Mark[]) => {
  for (const mark of marks) {
    const page = doc.getPages()[mark.page];
    if (!page) continue;
    const png = await doc.embedPng(await markPng(mark));
    const size = page.getSize();
    const defaultW =
      mark.tool === 'check'
        ? 28
        : mark.tool === 'signature'
          ? 150
          : mark.tool === 'stamp'
            ? 150
            : mark.tool === 'date'
              ? 110
              : 180;
    const targetW = mark.w && mark.w > 0 ? (size.width * mark.w) / 100 : defaultW;
    const targetH = mark.h && mark.h > 0 ? (size.height * mark.h) / 100 : targetW * (png.height / png.width);
    const x = Math.max(0, Math.min(size.width - targetW, (size.width * mark.x) / 100 - targetW / 2));
    const y = Math.max(0, Math.min(size.height - targetH, size.height * (1 - mark.y / 100) - targetH / 2));
    page.drawImage(png, { x, y, width: targetW, height: targetH });
  }
};

const annotatePdf = async (blob: Blob, marks: Mark[], fields: FormField[], ordinaryCopy = false) => {
  const source = await PDFDocument.load(await blob.arrayBuffer(), { ignoreEncryption: true });
  const form = source.getForm();
  for (const field of fields) {
    try {
      if (field.kind === 'text') form.getTextField(field.name).setText(field.value);
      else {
        const box = form.getCheckBox(field.name);
        field.checked ? box.check() : box.uncheck();
      }
    } catch {}
  }
  if (ordinaryCopy) {
    try {
      form.flatten();
    } catch {}
    const doc = await PDFDocument.create();
    const copied = await doc.copyPages(source, source.getPageIndices());
    copied.forEach((page) => doc.addPage(page));
    await applyPdfMarks(doc, marks);
    return new Blob([(await doc.save()) as unknown as BlobPart], { type: 'application/pdf' });
  }
  await applyPdfMarks(source, marks);
  return new Blob([(await source.save()) as unknown as BlobPart], { type: 'application/pdf' });
};

const pdfFromPages = async (pages: PageView[], original?: { blob: Blob; filename: string; contentType: string }) => {
  const doc = await PDFDocument.create();
  for (const view of pages) {
    const image = await doc.embedPng(dataBytes(view.dataUrl));
    const width = 612;
    const height = Math.min(900, Math.max(400, (612 * view.height) / view.width));
    const page = doc.addPage([width, height]);
    page.drawImage(image, { x: 0, y: 0, width, height });
  }
  if (original) {
    try {
      await doc.attach(await original.blob.arrayBuffer(), original.filename, {
        mimeType: original.contentType,
        description: 'Original attachment preserved by Tarasevych Mail',
      });
    } catch {}
  }
  return new Blob([(await doc.save()) as unknown as BlobPart], { type: 'application/pdf' });
};

const annotateImage = async (blob: Blob, marks: Mark[]) => {
  const url = await dataUrl(blob);
  const image = new Image();
  image.src = url;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(image, 0, 0);
  for (const mark of marks.filter((item) => item.page === 0)) {
    const bytes = await markPng(mark);
    const binary = Array.from(bytes)
      .map((value) => String.fromCharCode(value))
      .join('');
    const pngUrl = `data:image/png;base64,${btoa(binary)}`;
    const overlay = new Image();
    overlay.src = pngUrl;
    await overlay.decode();
    const defaultW =
      mark.tool === 'check' ? canvas.width * 0.055 : mark.tool === 'signature' ? canvas.width * 0.22 : canvas.width * 0.24;
    const targetW = mark.w && mark.w > 0 ? (canvas.width * mark.w) / 100 : defaultW;
    const targetH = mark.h && mark.h > 0 ? (canvas.height * mark.h) / 100 : targetW * (overlay.height / overlay.width);
    const x = (canvas.width * mark.x) / 100 - targetW / 2;
    const y = (canvas.height * mark.y) / 100 - targetH / 2;
    ctx.drawImage(overlay, x, y, targetW, targetH);
  }
  return await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((value) => (value ? resolve(value) : reject(new Error('IMAGE_EXPORT_FAILED'))), 'image/png'),
  );
};

function PenIcoon({ soort }: { soort: PenSoort }) {
  if (soort === 'potlood') return <Pencil />;
  if (soort === 'viltstift') return <PenTool />;
  if (soort === 'markeerstift') return <Highlighter />;
  return <Pen />;
}

export default function MailDocumentEditor({ lang, preview, onMinimize, onClose, onComplete, startModus }: Props) {
  const t = (uk: string, nl: string) => (lang === 'uk' ? uk : nl);
  const capability = mailDocumentCapability(preview.filename, preview.contentType);
  const contentEditable = Boolean(capability && capability.edit !== 'none');
  const [mode, setMode] = useState<'content' | 'annotate'>(
    startModus === 'annotate' || !contentEditable ? 'annotate' : 'content',
  );
  const [documentHtml, setDocumentHtml] = useState('');
  const [documentSource, setDocumentSource] = useState('');
  const [documentText, setDocumentText] = useState('');
  const [documentLoading, setDocumentLoading] = useState(contentEditable);
  const [documentFailure, setDocumentFailure] = useState('');
  const [exportFormat, setExportFormat] = useState<MailDocumentExportFormat>(
    capability?.exportFormats.find((format) => format !== 'same') || capability?.exportFormats[0] || 'txt',
  );
  const [sameFormatReady, setSameFormatReady] = useState(false);
  const [sameFormatReason, setSameFormatReason] = useState('');
  const richEditorRef = useRef<MailComposeEditorHandle | null>(null);

  const [work, setWork] = useState<Work | null>(null);
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState('');
  const [tool, setTool] = useState<Tool>('signature');
  const [text, setText] = useState(() => (lang === 'uk' ? 'ПІДПИСАНО' : 'ONDERTEKEND'));
  const [marks, setMarks] = useState<Mark[]>([]);
  const [saving, setSaving] = useState(false);

  // Крок P44: інструменти прямого малювання підпису на документі, перо, товщина (клиноподібний повзунок), інтенсивність, колір і масштаб
  const [penSoort, setPenSoort] = useState<PenSoort>('pen');
  const [penDikte, setPenDikte] = useState<number>(4);
  const [penIntensiteit, setPenIntensiteit] = useState<number>(95);
  const [penKleur, setPenKleur] = useState<string>('#14387f');
  const [docZoom, setDocZoom] = useState<number>(100);
  const [actieveMarkId, setActieveMarkId] = useState<string | null>(null);
  const [kleurKiezerVoorId, setKleurKiezerVoorId] = useState<string | null>(null);

  // Живий розпис безпосередньо на аркуші документа
  const [actievePaginaTekening, setActievePaginaTekening] = useState<number | null>(null);
  const [liveStreken, setLiveStreken] = useState<PenStreek[]>([]);
  const liveStrekenRef = useRef<PenStreek[]>([]);
  const isAanHetTekenenRef = useRef(false);
  const aftelTimerRef = useRef<number | null>(null);

  const documentSourceValid = Boolean(
    !capability || capability.edit !== 'source' || validateMailDocumentSource(documentSource, capability),
  );

  const prepare = async (blob: Blob, filename: string, contentType: string) => {
    setLoading(true);
    setFailure('');
    try {
      const e = ext(filename);
      const type = resolveMailAttachmentType(filename, contentType);
      const sourceCapability = mailDocumentCapability(filename, type);
      const kind: SourceKind =
        type === 'application/pdf'
          ? 'pdf'
          : type.startsWith('image/')
            ? 'image'
            : sourceCapability && sourceCapability.edit !== 'none'
              ? 'text'
              : ['txt', 'md', 'csv', 'log', 'json', 'xml', 'html', 'htm'].includes(e) || type.startsWith('text/')
                ? 'text'
                : ['docx', 'xlsx', 'pptx', 'odt', 'ods', 'odp'].includes(e)
                  ? 'text'
                  : 'binary';
      let pages: PageView[] = [];
      let plain = '';
      let fields: FormField[] = [];
      let pdfProfiles: PdfProfileClaim[] = [];
      if (kind === 'pdf') {
        const rendered = await pdfPages(blob);
        pages = rendered.pages;
        pdfProfiles = rendered.profiles;
        fields = await pdfFields(blob);
      } else if (kind === 'image') pages = await imagePage(blob);
      else if (kind === 'text') {
        plain =
          sourceCapability?.edit === 'rich'
            ? (await loadMailDocumentContent(blob, sourceCapability)).text
            : ['docx', 'xlsx', 'pptx', 'odt', 'ods', 'odp'].includes(e)
              ? await officeText(blob, filename)
              : textBytes(new Uint8Array(await blob.arrayBuffer()));
        pages = renderTextPages(plain, filename);
      } else {
        plain = t(
          'Для цього формату створюється підписана PDF-обкладинка; оригінальний файл буде вкладений усередину PDF без змін.',
          'Voor dit formaat wordt een ondertekende PDF-omslag gemaakt; het originele bestand wordt ongewijzigd in de PDF ingesloten.',
        );
        pages = renderTextPages(`${filename}\n${type}\n\n${plain}`, filename);
      }
      setWork({ blob, filename, contentType: type, kind, pages, text: plain, fields, pdfProfiles });
      setMarks([]);
      setActieveMarkId(null);
    } catch {
      setFailure(
        t(
          'Не вдалося підготувати документ до редагування. Оригінал не змінено.',
          'Het document kon niet voor bewerking worden voorbereid. Het origineel is niet gewijzigd.',
        ),
      );
    }
    setLoading(false);
  };

  useEffect(() => {
    const controller = new AbortController();
    setMode(startModus === 'annotate' || !contentEditable ? 'annotate' : 'content');
    setExportFormat(
      capability?.exportFormats.find((format) => format !== 'same') || capability?.exportFormats[0] || 'txt',
    );
    setDocumentHtml('');
    setDocumentSource('');
    setDocumentText('');
    setDocumentFailure('');
    if (!capability || capability.edit === 'none') {
      setDocumentLoading(false);
      return () => controller.abort();
    }
    setDocumentLoading(true);
    void loadMailDocumentContent(preview.blob, capability, controller.signal)
      .then((content) => {
        if (controller.signal.aborted) return;
        setDocumentHtml(content.html);
        setDocumentSource(content.source);
        setDocumentText(content.text);
      })
      .catch((error) => {
        if ((error as Error)?.name !== 'AbortError')
          setDocumentFailure(
            t(
              'Цей документ не вдалося підготувати до редагування всередині сайту. Оригінал не змінено.',
              'Dit document kon niet worden voorbereid voor bewerking in de site. Het origineel is niet gewijzigd.',
            ),
          );
      })
      .finally(() => {
        if (!controller.signal.aborted) setDocumentLoading(false);
      });
    return () => controller.abort();
  }, [preview.blob, preview.filename, preview.contentType]);

  useEffect(() => {
    let active = true;
    setSameFormatReady(false);
    setSameFormatReason('');
    if (!capability?.exportFormats.includes('same') || capability.parserType !== 'docx' || capability.extension !== 'docx')
      return () => {
        active = false;
      };
    void inspectMailDocxCopy(preview.blob)
      .then((check) => {
        if (!active) return;
        setSameFormatReady(check.supported);
        setSameFormatReason(check.supported ? '' : check.reason);
        if (check.supported) setExportFormat('same');
      })
      .catch(() => {
        if (active) setSameFormatReason('DOCX_PACKAGE_CHECK_FAILED');
      });
    return () => {
      active = false;
    };
  }, [preview.blob, preview.filename, preview.contentType]);

  useEffect(() => {
    void (async () => {
      if (preview.descriptor.kind === 'archive') {
        setLoading(false);
        return;
      }
      if (preview.descriptor.kind === 'signature') {
        if (!preview.embeddedPdf) {
          setLoading(false);
          setFailure(
            t(
              'Це відокремлений P7S-підпис: документа всередині немає, тому візуально редагувати його неможливо.',
              'Dit is een losse P7S-handtekening: het document zit er niet in en kan daarom niet visueel worden bewerkt.',
            ),
          );
          return;
        }
        const embedded = await p7sPdf(preview.blob);
        if (embedded) await prepare(embedded, `${base(preview.filename.replace(/\.p7s$/i, ''))}.pdf`, 'application/pdf');
        return;
      }
      await prepare(preview.blob, preview.filename, preview.contentType);
    })();
  }, [preview.filename]);

  const archiveChoices =
    preview.descriptor.kind === 'archive'
      ? preview.archiveEntries.filter(
          (item) =>
            !item.directory &&
            (/\.(pdf|png|jpe?g|csv|json|xlsx|pptx|ods|odp)$/i.test(item.name) ||
              Boolean(mailDocumentCapability(item.name, 'application/octet-stream'))),
        )
      : [];

  const chooseArchive = async (name: string) => {
    const entry = preview.archiveEntries.find((item) => item.name === name);
    if (!entry) return;
    try {
      const bytes = await extractMailArchiveEntry(preview.blob, entry);
      const type = resolveMailAttachmentType(entry.name, 'application/octet-stream');
      await prepare(new Blob([bytes], { type }), entry.name, type);
    } catch {
      setFailure(
        t(
          'Внутрішній документ не вдалося відкрити для редагування.',
          'Het interne document kon niet voor bewerking worden geopend.',
        ),
      );
    }
  };

  // Завершення малювання живого підпису безпосередньо на сторінці й перетворення його на переміщуваний/масштабований бокс
  const voltooiLiveHandtekening = (paginaIdx: number | null) => {
    if (aftelTimerRef.current !== null) {
      window.clearTimeout(aftelTimerRef.current);
      aftelTimerRef.current = null;
    }
    const streken = liveStrekenRef.current;
    if (paginaIdx === null || !streken.length || !work) {
      liveStrekenRef.current = [];
      setLiveStreken([]);
      setActievePaginaTekening(null);
      return;
    }
    const page = work.pages[paginaIdx];
    const verhouding = page && page.height > 0 ? page.width / page.height : 0.707;
    const resultaat = normaliseerPaginaStreken(streken, verhouding);
    liveStrekenRef.current = [];
    setLiveStreken([]);
    setActievePaginaTekening(null);
    if (!resultaat) return;

    const imgUrl = tekenStrekenDataUrl(
      resultaat.genormaliseerd,
      penKleur,
      penSoort,
      penDikte,
      penIntensiteit,
    );
    const nieuwId = crypto.randomUUID?.() || `${Date.now()}-${Math.random()}`;
    const nieuweMark: Mark = {
      id: nieuwId,
      page: paginaIdx,
      x: resultaat.kader.x,
      y: resultaat.kader.y,
      w: resultaat.kader.w,
      h: resultaat.kader.h,
      tool: 'signature',
      text: '',
      image: imgUrl,
      kleur: penKleur,
      penSoort,
      dikte: penDikte,
      intensiteit: penIntensiteit,
      streken: resultaat.genormaliseerd,
    };
    setMarks((current) => [...current, nieuweMark]);
    setActieveMarkId(nieuwId);
  };

  const startPaginaTekening = (event: React.PointerEvent<HTMLDivElement>, pageIndex: number) => {
    if (!work) return;
    // Якщо клікнули на вже наявний бокс підпису/позначки — не починаємо новий штрих
    if ((event.target as HTMLElement).closest('[data-handtekening-kader="1"]')) return;

    const rect = event.currentTarget.getBoundingClientRect();
    const px = begrensGetal(((event.clientX - rect.left) * 100) / rect.width, 0, 100);
    const py = begrensGetal(((event.clientY - rect.top) * 100) / rect.height, 0, 100);

    if (tool !== 'signature') {
      // Інші інструменти (галочка, штамп, дата, текст) ставляться одним дотиком і теж отримують рамку керування
      const value =
        tool === 'date'
          ? new Date().toLocaleDateString(lang === 'uk' ? 'uk-UA' : 'nl-BE')
          : tool === 'check'
            ? ''
            : text.trim();
      if (['stamp', 'text'].includes(tool) && !value) return;
      setFailure('');
      const nieuwId = crypto.randomUUID?.() || `${Date.now()}-${Math.random()}`;
      const stdW = tool === 'check' ? 6 : tool === 'date' ? 18 : 24;
      const stdH = tool === 'check' ? 4.5 : 6.5;
      setMarks((current) => [
        ...current,
        {
          id: nieuwId,
          page: pageIndex,
          x: px,
          y: py,
          w: stdW,
          h: stdH,
          tool,
          text: value,
          image: '',
          kleur: penKleur,
        },
      ]);
      setActieveMarkId(nieuwId);
      return;
    }

    // Пряме малювання підпису пальцем або мишкою безпосередньо на сторінці документа!
    event.preventDefault();
    if (aftelTimerRef.current !== null) {
      window.clearTimeout(aftelTimerRef.current);
      aftelTimerRef.current = null;
    }
    if (actievePaginaTekening !== null && actievePaginaTekening !== pageIndex) {
      voltooiLiveHandtekening(actievePaginaTekening);
    }
    isAanHetTekenenRef.current = true;
    setActievePaginaTekening(pageIndex);
    setKleurKiezerVoorId(null);
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {}
    const nieuweStreek: PenStreek = {
      punten: [{ x: px, y: py }],
      soort: penSoort,
      dikte: penDikte,
      intensiteit: penIntensiteit,
      kleur: penKleur,
    };
    const bijgewerkt = [...liveStrekenRef.current, nieuweStreek];
    liveStrekenRef.current = bijgewerkt;
    setLiveStreken(bijgewerkt);
  };

  const beweegPaginaTekening = (event: React.PointerEvent<HTMLDivElement>, pageIndex: number) => {
    if (!isAanHetTekenenRef.current || actievePaginaTekening !== pageIndex) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const px = begrensGetal(((event.clientX - rect.left) * 100) / rect.width, 0, 100);
    const py = begrensGetal(((event.clientY - rect.top) * 100) / rect.height, 0, 100);
    const lijst = [...liveStrekenRef.current];
    if (!lijst.length) return;
    const laatste = lijst[lijst.length - 1];
    laatste.punten = [...laatste.punten, { x: px, y: py }];
    liveStrekenRef.current = lijst;
    setLiveStreken(lijst);
  };

  const eindigPaginaTekening = (pageIndex: number) => {
    if (!isAanHetTekenenRef.current) return;
    isAanHetTekenenRef.current = false;
    // Даємо користувачеві 650 мс додати наступний штрих або розчерк цього ж підпису, після чого фіксуємо в інтерактивний бокс
    if (aftelTimerRef.current !== null) window.clearTimeout(aftelTimerRef.current);
    aftelTimerRef.current = window.setTimeout(() => {
      voltooiLiveHandtekening(pageIndex);
    }, 650);
  };

  // Зміна кольору, виду пера, товщини або інтенсивності вже поставленого (виділеного) підпису
  const pasMarkStijlAan = (
    markId: string,
    wijziging: { kleur?: string; penSoort?: PenSoort; dikte?: number; intensiteit?: number },
  ) => {
    setMarks((current) =>
      current.map((item) => {
        if (item.id !== markId) return item;
        const nieuwKleur = wijziging.kleur ?? item.kleur ?? penKleur;
        const nieuwSoort = wijziging.penSoort ?? item.penSoort ?? penSoort;
        const nieuwDikte = wijziging.dikte ?? item.dikte ?? penDikte;
        const nieuwInt = wijziging.intensiteit ?? item.intensiteit ?? penIntensiteit;
        const nieuwImg =
          item.tool === 'signature' && item.streken?.length
            ? tekenStrekenDataUrl(item.streken, nieuwKleur, nieuwSoort, nieuwDikte, nieuwInt)
            : item.image;
        return {
          ...item,
          kleur: nieuwKleur,
          penSoort: nieuwSoort,
          dikte: nieuwDikte,
          intensiteit: nieuwInt,
          image: nieuwImg,
        };
      }),
    );
  };

  // Перетягування бокса підпису за верхню ручку з трьома смужками («⋮⋮⋮»)
  const startVerplaatsMark = (event: React.PointerEvent<HTMLElement>, mark: Mark) => {
    event.stopPropagation();
    event.preventDefault();
    setActieveMarkId(mark.id);
    const pageEl = event.currentTarget.closest('.mail-doc-page') as HTMLElement | null;
    if (!pageEl) return;
    const rect = pageEl.getBoundingClientRect();
    const startX = event.clientX;
    const startY = event.clientY;
    const beginKader = { x: mark.x, y: mark.y, w: mark.w || 22, h: mark.h || 9 };

    const onMove = (ev: PointerEvent) => {
      const dxPct = ((ev.clientX - startX) * 100) / Math.max(1, rect.width);
      const dyPct = ((ev.clientY - startY) * 100) / Math.max(1, rect.height);
      const nieuw = verplaatsHandtekeningKader(beginKader, dxPct, dyPct);
      setMarks((curr) => curr.map((m) => (m.id === mark.id ? { ...m, x: nieuw.x, y: nieuw.y } : m)));
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  // Масштабування бокса підпису: кути ('nw'|'ne'|'sw'|'se') — пропорційно, боки ('w'|'e'|'n'|'s') — розширення/звуження сторони
  const startHerschaalMark = (event: React.PointerEvent<HTMLElement>, mark: Mark, greep: KaderGreep) => {
    event.stopPropagation();
    event.preventDefault();
    setActieveMarkId(mark.id);
    const pageEl = event.currentTarget.closest('.mail-doc-page') as HTMLElement | null;
    if (!pageEl) return;
    const rect = pageEl.getBoundingClientRect();
    const startX = event.clientX;
    const startY = event.clientY;
    const beginKader = { x: mark.x, y: mark.y, w: mark.w || 22, h: mark.h || 9 };

    const onMove = (ev: PointerEvent) => {
      const dxPct = ((ev.clientX - startX) * 100) / Math.max(1, rect.width);
      const dyPct = ((ev.clientY - startY) * 100) / Math.max(1, rect.height);
      const nieuw = herschaalHandtekeningKader(beginKader, greep, dxPct, dyPct);
      setMarks((curr) =>
        curr.map((m) => (m.id === mark.id ? { ...m, x: nieuw.x, y: nieuw.y, w: nieuw.w, h: nieuw.h } : m)),
      );
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const saveContent = async () => {
    if (!capability || capability.edit === 'none' || saving || documentLoading) return;
    setSaving(true);
    setDocumentFailure('');
    try {
      let blob: Blob;
      let filename: string;
      let contentType: string;
      if (capability.edit === 'source') {
        const output = await exportMailDocumentSource(documentSource, capability);
        blob = output.blob;
        filename = `${base(preview.filename)}-edited.${output.extension || capability.extension || ext(preview.filename) || 'txt'}`;
        contentType = output.contentType;
      } else {
        const html = richEditorRef.current?.getHtml() || documentHtml;
        const plain = richEditorRef.current?.getPlainText() || documentText;
        const output =
          exportFormat === 'same' && capability.parserType === 'docx' && capability.extension === 'docx' && sameFormatReady
            ? await exportMailDocxCopy(preview.blob, html)
            : await exportMailDocumentContent(html, plain, exportFormat as Exclude<MailDocumentExportFormat, 'same'>);
        blob = output.blob;
        filename = `${base(preview.filename)}-edited.${output.extension}`;
        contentType = output.contentType;
      }
      onComplete({ id: crypto.randomUUID?.() || `${Date.now()}-${Math.random()}`, filename, contentType, blob });
      onClose();
    } catch {
      setDocumentFailure(
        t(
          'Не вдалося створити редаговану копію. Оригінальний файл залишився без змін.',
          'De bewerkte kopie kon niet worden gemaakt. Het originele bestand bleef ongewijzigd.',
        ),
      );
    }
    setSaving(false);
  };

  const saveAnnotation = async () => {
    if (!work || saving) return;
    if (actievePaginaTekening !== null && liveStrekenRef.current.length) {
      voltooiLiveHandtekening(actievePaginaTekening);
    }
    setSaving(true);
    setFailure('');
    try {
      let blob: Blob;
      let filename: string;
      if (work.kind === 'pdf') {
        blob = await annotatePdf(work.blob, marks, work.fields, work.pdfProfiles.length > 0);
        filename = `${base(work.filename)}-edited.pdf`;
      } else if (work.kind === 'image') {
        blob = await annotateImage(work.blob, marks);
        filename = `${base(work.filename)}-edited.png`;
      } else {
        const basePdf = await pdfFromPages(work.pages, {
          blob: work.blob,
          filename: work.filename,
          contentType: work.contentType,
        });
        blob = await annotatePdf(basePdf, marks, []);
        filename = `${base(work.filename)}-edited.pdf`;
      }
      onComplete({
        id: crypto.randomUUID?.() || `${Date.now()}-${Math.random()}`,
        filename,
        contentType: blob.type || 'application/pdf',
        blob,
      });
      onClose();
    } catch {
      setFailure(
        t(
          'Не вдалося створити відредаговану копію. Оригінальний файл залишився без змін.',
          'De bewerkte kopie kon niet worden gemaakt. Het originele bestand bleef ongewijzigd.',
        ),
      );
    }
    setSaving(false);
  };

  const huidigPenStijl = berekenPenStijl(penSoort, penDikte, penIntensiteit);

  return (
    <div className="mail-doc-editor-backdrop" role="presentation" onMouseDown={onMinimize}>
      <section className="mail-doc-editor" role="dialog" aria-modal="true" onMouseDown={(event) => event.stopPropagation()}>
        <header>
          <div>
            <PenLine />
            <span>
              <strong>
                {mode === 'content'
                  ? t('Редагування документа', 'Document bewerken')
                  : t('Електронний підпис та анотації', 'Elektronische handtekening en annotaties')}
              </strong>
              <small>
                {mode === 'content'
                  ? t(
                      'Оригінал вкладення не змінюється; створюється окрема редагована копія.',
                      'De originele bijlage verandert niet; er wordt een aparte bewerkte kopie gemaakt.',
                    )
                  : t(
                      'Розписуйтеся безпосередньо на сторінці документа. Візуальний підпис на копії (оригінал не змінюється).',
                      'Teken rechtstreeks op de documentpagina. Visuele handtekening op een kopie (het origineel blijft ongewijzigd).',
                    )}
              </small>
            </span>
          </div>
          <div className="mail-doc-editor-window-actions">
            <button type="button" aria-label={t('Згорнути редактор', 'Editor minimaliseren')} onClick={onMinimize}>
              <Minimize2 />
            </button>
            <button type="button" aria-label={t('Закрити редактор', 'Editor sluiten')} onClick={onClose}>
              <X />
            </button>
          </div>
        </header>

        {contentEditable && (
          <nav className="mail-doc-mode-switch" aria-label={t('Режим редактора документа', 'Documenteditormodus')}>
            <button type="button" aria-pressed={mode === 'content'} onClick={() => setMode('content')}>
              {t('Зміст', 'Inhoud')}
            </button>
            <button type="button" aria-pressed={mode === 'annotate'} onClick={() => setMode('annotate')}>
              {t('Підпис / анотації', 'Handtekening / annotaties')}
            </button>
          </nav>
        )}

        {mode === 'content' && capability ? (
          <div className="mail-doc-content-layout">
            <aside className="mail-doc-content-sidebar">
              <div className="mail-doc-capability">
                <FileText />
                <span>
                  <strong>{capability.label}</strong>
                  <small>
                    {capability.edit === 'rich'
                      ? t('Структуроване редагування', 'Gestructureerde bewerking')
                      : t('Редагування вихідного тексту', 'Brontekst bewerken')}
                  </small>
                </span>
              </div>
              {capability.macro && (
                <div className="mail-document-safety-note" role="note">
                  <span>
                    {t(
                      'Макроси не запускаються. Редагована копія не містить виконуваного макрокоду.',
                      'Macro’s worden niet uitgevoerd. De bewerkte kopie bevat geen uitvoerbare macrocode.',
                    )}
                  </span>
                </div>
              )}
              {capability.preview === 'legacy' && (
                <div className="mail-document-safety-note" role="note">
                  <span>
                    {t(
                      'Редагується лише відновлений читабельний текст. Застарілий бінарний формат не переписується; нова копія створюється у сучасному форматі.',
                      'Alleen de herstelde leesbare tekst wordt bewerkt. Het oude binaire formaat wordt niet herschreven; de nieuwe kopie wordt in een modern formaat gemaakt.',
                    )}
                  </span>
                </div>
              )}
              {capability.recoverOnParserFailure && (
                <div className="mail-document-safety-note" role="note">
                  <span>
                    {t(
                      'Для DOCX.TMP використовується структурований DOCX-парсер, а при неповному контейнері — тільки відновлений текст. Збереження завжди створює нову сучасну копію.',
                      'Voor DOCX.TMP wordt de gestructureerde DOCX-parser gebruikt; bij een onvolledige container alleen herstelde tekst. Opslaan maakt altijd een nieuwe moderne kopie.',
                    )}
                  </span>
                </div>
              )}
              <label className="mail-doc-export-row">
                {t('Формат редагованої копії', 'Formaat van bewerkte kopie')}
                <select
                  value={exportFormat}
                  onChange={(event) => setExportFormat(event.target.value as MailDocumentExportFormat)}
                >
                  {capability.exportFormats
                    .filter((format) => format !== 'same' || sameFormatReady)
                    .map((format) => (
                      <option key={format} value={format}>
                        {format === 'same'
                          ? `${capability.label} · ${t('той самий формат', 'zelfde formaat')}`
                          : format.toUpperCase()}
                      </option>
                    ))}
                </select>
              </label>
              {capability.exportFormats.includes('same') &&
                (sameFormatReady ? (
                  <div className="mail-document-safety-note" role="note">
                    <span>
                      {t(
                        'DOCX-копія зберігає безпечні частини OOXML-пакета, але редагований body перебудовується з поточного вмісту. Це Content-копія, а не гарантія повної нативної верстки.',
                        'De DOCX-kopie bewaart veilige delen van het OOXML-pakket, maar de bewerkte body wordt opnieuw opgebouwd uit de huidige inhoud. Dit is een inhoudskopie, geen garantie op volledige native lay-out.',
                      )}
                    </span>
                  </div>
                ) : sameFormatReason ? (
                  <div className="mail-document-safety-note" role="note">
                    <span>
                      {t(
                        'Для цього конкретного DOCX той самий формат небезпечний або неповний; оберіть RTF, HTML, MD чи TXT.',
                        'Voor dit specifieke DOCX is hetzelfde formaat onveilig of onvolledig; kies RTF, HTML, MD of TXT.',
                      )}{' '}
                      <code>{sameFormatReason}</code>
                    </span>
                  </div>
                ) : null)}
              <small className="mail-doc-original-note">
                {t(
                  'Оригінальне Gmail-вкладення залишається доступним без змін. Зберігається лише нова копія.',
                  'De originele Gmail-bijlage blijft ongewijzigd beschikbaar. Alleen een nieuwe kopie wordt opgeslagen.',
                )}
              </small>
            </aside>
            <main className="mail-doc-content-main">
              {documentLoading ? (
                <div className="mail-doc-loading">
                  <LoaderCircle className="spin" />
                  <span>{t('Готуємо документ…', 'Document voorbereiden…')}</span>
                </div>
              ) : documentFailure ? (
                <div className="mail-doc-empty">
                  <FileText />
                  <strong>{documentFailure}</strong>
                </div>
              ) : capability.edit === 'rich' ? (
                <MailComposeEditor
                  ref={richEditorRef}
                  lang={lang}
                  value={documentHtml}
                  onChange={setDocumentHtml}
                  placeholder={t('Зміст документа', 'Documentinhoud')}
                  toolbarLabel={t('Форматування документа', 'Documentopmaak')}
                  editorLabel={t('Зміст документа', 'Documentinhoud')}
                />
              ) : (
                <>
                  <MailSourceWorkspace
                    lang={lang}
                    value={documentSource}
                    onChange={(event) => setDocumentSource(event.target.value)}
                    valid={documentSourceValid}
                    fullHeight
                    textareaClassName="mail-doc-source-editor"
                    spellCheck={capability.preview === 'source' || capability.preview === 'markup'}
                    label={t('Вихідний текст документа', 'Brontekst van document')}
                  />
                  {!documentLoading && !documentSourceValid && (
                    <span className="mail-doc-error">
                      {t(
                        'Вихідний текст має помилку структури або містить заборонений XML DTD/ENTITY. Виправте його перед створенням копії.',
                        'De brontekst heeft een structuurfout of bevat verboden XML DTD/ENTITY. Corrigeer dit voordat u een kopie maakt.',
                      )}
                    </span>
                  )}
                </>
              )}
            </main>
          </div>
        ) : (
          <div className="mail-doc-editor-layout">
            <aside className="mail-doc-sign-sidebar" data-handtekening-paneel="1">
              {/* 1. Інструменти позначок */}
              <div className="mail-doc-tools" role="toolbar" aria-label={t('Інструменти підпису та позначок', 'Hulpmiddelen voor handtekening en markeringen')}>
                {(
                  [
                    { id: 'signature', icon: PenLine, uk: 'Підпис на сторінці', nl: 'Handtekening op pagina' },
                    { id: 'check', icon: Check, uk: 'Галочка', nl: 'Vinkje' },
                    { id: 'stamp', icon: Stamp, uk: 'Штамп', nl: 'Stempel' },
                    { id: 'date', icon: CalendarDays, uk: 'Дата', nl: 'Datum' },
                    { id: 'text', icon: Type, uk: 'Текст', nl: 'Tekst' },
                  ] as const
                ).map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      type="button"
                      className={tool === item.id ? 'active' : ''}
                      key={item.id}
                      data-doc-tool={item.id}
                      onClick={() => setTool(item.id)}
                    >
                      <Icon />
                      {lang === 'uk' ? item.uk : item.nl}
                    </button>
                  );
                })}
              </div>

              {/* 2. Вибір типу пера: Олівець, Ручка, Фломастер, Маркер */}
              <div className="mail-sign-control-group" data-pen-soort-groep="1">
                <span className="mail-sign-group-label">{t('Інструмент письма', 'Schrijfgereedschap')}</span>
                <div className="mail-pen-soort-grid">
                  {PEN_SOORTEN.map((item) => (
                    <button
                      type="button"
                      key={item.id}
                      data-pen-soort={item.id}
                      className={`mail-pen-soort-pil${penSoort === item.id ? ' is-actief' : ''}`}
                      onClick={() => {
                        setPenSoort(item.id);
                        if (actieveMarkId) pasMarkStijlAan(actieveMarkId, { penSoort: item.id });
                      }}
                    >
                      <PenIcoon soort={item.id} />
                      <span>{lang === 'uk' ? item.uk : item.nl}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* 3. Клиноподібний повзунок товщини штриха (вузький зліва -> широкий справа) + кружечок реального розміру */}
              <div className="mail-sign-control-group" data-pen-dikte-groep="1">
                <div className="mail-sign-label-row">
                  <span className="mail-sign-group-label">{t('Товщина лінії', 'Lijndikte')}</span>
                  <span className="mail-sign-live-stip-wrap" title={t('Реальна товщина штриха', 'Werkelijke lijndikte')}>
                    <span
                      className="mail-sign-live-stip"
                      data-pen-dikte-stip="1"
                      style={{
                        width: `${Math.max(4, Math.min(26, huidigPenStijl.lijnDiktePx * 2.2))}px`,
                        height: `${Math.max(4, Math.min(26, huidigPenStijl.lijnDiktePx * 2.2))}px`,
                        background: penKleur,
                        opacity: huidigPenStijl.alfa,
                      }}
                    />
                    <b>{penDikte} px</b>
                  </span>
                </div>
                <div className="mail-taper-slider-wrap">
                  <svg className="mail-taper-wedge" viewBox="0 0 200 22" preserveAspectRatio="none" aria-hidden="true">
                    <path d="M 6 11 L 194 2 L 194 20 Z" fill={penKleur} fillOpacity={Math.max(0.28, huidigPenStijl.alfa)} />
                  </svg>
                  <input
                    type="range"
                    min={1}
                    max={14}
                    step={0.5}
                    value={penDikte}
                    data-pen-dikte-schuif="1"
                    aria-label={t('Товщина лінії підпису', 'Lijndikte van handtekening')}
                    onChange={(event) => {
                      const val = Number(event.target.value);
                      setPenDikte(val);
                      if (actieveMarkId) pasMarkStijlAan(actieveMarkId, { dikte: val });
                    }}
                  />
                </div>
              </div>

              {/* 4. Інтенсивність (насиченість) чорнила */}
              <div className="mail-sign-control-group" data-pen-intensiteit-groep="1">
                <div className="mail-sign-label-row">
                  <span className="mail-sign-group-label">{t('Інтенсивність', 'Intensiteit')}</span>
                  <b>{penIntensiteit}%</b>
                </div>
                <input
                  type="range"
                  min={25}
                  max={100}
                  step={5}
                  value={penIntensiteit}
                  data-pen-intensiteit-schuif="1"
                  aria-label={t('Інтенсивність чорнила', 'Inktintensiteit')}
                  onChange={(event) => {
                    const val = Number(event.target.value);
                    setPenIntensiteit(val);
                    if (actieveMarkId) pasMarkStijlAan(actieveMarkId, { intensiteit: val });
                  }}
                />
              </div>

              {/* 5. Колір чорнила (діє і до малювання, і для вже виділеного підпису) */}
              <div className="mail-sign-control-group" data-pen-kleur-groep="1">
                <div className="mail-sign-label-row">
                  <span className="mail-sign-group-label">
                    {actieveMarkId
                      ? t('Колір чорнила (також змінює виділений підпис)', 'Inktkleur (wijzigt ook geselecteerde handtekening)')
                      : t('Колір чорнила', 'Inktkleur')}
                  </span>
                </div>
                <div className="mail-sign-kleuren-rij">
                  {HANDTEKENING_KLEUREN.map((kl) => (
                    <button
                      type="button"
                      key={kl.hex}
                      data-pen-kleur-staal={kl.hex}
                      className={`mail-sign-kleur-staal${penKleur === kl.hex ? ' is-actief' : ''}`}
                      style={{ background: kl.hex }}
                      title={lang === 'uk' ? kl.uk : kl.nl}
                      aria-label={lang === 'uk' ? kl.uk : kl.nl}
                      onClick={() => {
                        setPenKleur(kl.hex);
                        if (actieveMarkId) pasMarkStijlAan(actieveMarkId, { kleur: kl.hex });
                      }}
                    />
                  ))}
                  <label className="mail-sign-eigen-kleur" title={t('Власний колір', 'Eigen kleur')}>
                    <Palette />
                    <input
                      type="color"
                      value={penKleur}
                      data-pen-eigen-kleur="1"
                      aria-label={t('Обрати власний колір підпису', 'Eigen kleur voor handtekening kiezen')}
                      onChange={(event) => {
                        const kl = event.target.value;
                        setPenKleur(kl);
                        if (actieveMarkId) pasMarkStijlAan(actieveMarkId, { kleur: kl });
                      }}
                    />
                  </label>
                </div>
              </div>

              {/* 6. Масштаб сторінки документа (збільшити / зменшити, щоб зручно розписатися в потрібній графі) */}
              <div className="mail-sign-control-group" data-doc-zoom-groep="1">
                <div className="mail-sign-label-row">
                  <span className="mail-sign-group-label">{t('Масштаб документа', 'Documentzoom')}</span>
                  <b>{docZoom}%</b>
                </div>
                <div className="mail-doc-zoom-knoppen">
                  <button
                    type="button"
                    data-doc-zoom-uit="1"
                    onClick={() => setDocZoom((z) => begrensGetal(z - 25, 75, 250))}
                    aria-label={t('Зменшити масштаб документа', 'Document uitzoomen')}
                  >
                    <ZoomOut />
                  </button>
                  <button
                    type="button"
                    data-doc-zoom-herstel="1"
                    onClick={() => setDocZoom(100)}
                  >
                    100%
                  </button>
                  <button
                    type="button"
                    data-doc-zoom-in="1"
                    onClick={() => setDocZoom((z) => begrensGetal(z + 25, 75, 250))}
                    aria-label={t('Збільшити масштаб документа', 'Document inzoomen')}
                  >
                    <ZoomIn />
                  </button>
                  {marks.length > 0 && (
                    <button
                      type="button"
                      className="mail-doc-wis-laatste"
                      data-doc-wis-laatste="1"
                      onClick={() => {
                        setMarks((curr) => curr.slice(0, -1));
                        setActieveMarkId(null);
                      }}
                      title={t('Скасувати останній підпис', 'Laatste handtekening ongedaan maken')}
                    >
                      <RotateCcw />
                      <span>{t('Назад', 'Terug')}</span>
                    </button>
                  )}
                </div>
              </div>

              {['stamp', 'text'].includes(tool) && (
                <label>
                  {t('Текст штампа / позначки', 'Stempel- / markeringstekst')}
                  <input value={text} onChange={(event) => setText(event.target.value)} />
                </label>
              )}

              {preview.descriptor.kind === 'archive' && !work && (
                <label>
                  {t('Документ у контейнері', 'Document in container')}
                  <select defaultValue="" onChange={(event) => void chooseArchive(event.target.value)}>
                    <option value="" disabled>
                      {t('Оберіть файл', 'Kies een bestand')}
                    </option>
                    {archiveChoices.map((item) => (
                      <option key={item.name} value={item.name}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              {work?.pdfProfiles.length ? (
                <div className="mail-pdf-profile-edit-warning" role="note">
                  <strong>{t('Спеціалізований PDF-профіль', 'Gespecialiseerd PDF-profiel')}</strong>
                  <span className="mail-pdf-profile-chips">
                    {work.pdfProfiles.map((item) => (
                      <b key={`${item.family}:${item.label}`}>{item.label}</b>
                    ))}
                  </span>
                  <span>
                    {t(
                      'Цей профіль заявлений у XMP. Після редагування створюється нова звичайна PDF-копія без заяви про збереження PDF/A, PDF/E, PDF/X, PDF/UA або PDF/VT відповідності. Поля форми у такій копії можуть бути сплощені.',
                      'Dit profiel is in XMP aangegeven. Na bewerking wordt een nieuwe gewone PDF-kopie gemaakt zonder claim dat PDF/A-, PDF/E-, PDF/X-, PDF/UA- of PDF/VT-conformiteit behouden blijft. Formuliervelden kunnen in zo’n kopie worden afgevlakt.',
                    )}
                  </span>
                </div>
              ) : null}

              {work?.fields.length ? (
                <div className="mail-pdf-fields">
                  <strong>{t('Поля PDF-форми', 'PDF-formuliervelden')}</strong>
                  {work.fields.map((field, index) =>
                    field.kind === 'text' ? (
                      <label key={field.name}>
                        {field.name}
                        <input
                          value={field.value}
                          onChange={(event) =>
                            setWork((current) =>
                              current
                                ? {
                                    ...current,
                                    fields: current.fields.map((item, i) =>
                                      i === index ? { ...item, value: event.target.value } : item,
                                    ),
                                  }
                                : current,
                            )
                          }
                        />
                      </label>
                    ) : (
                      <label key={field.name} className="check">
                        <input
                          type="checkbox"
                          checked={field.checked}
                          onChange={(event) =>
                            setWork((current) =>
                              current
                                ? {
                                    ...current,
                                    fields: current.fields.map((item, i) =>
                                      i === index ? { ...item, checked: event.target.checked } : item,
                                    ),
                                  }
                                : current,
                            )
                          }
                        />
                        {field.name}
                      </label>
                    ),
                  )}
                </div>
              ) : null}

              <small className="mail-doc-help">
                {t(
                  'Малюйте підпис пальцем або мишкою прямо на аркуші документа. Після розпису перетягуйте його за верхню ручку з трьома смужками, змінюйте розмір за кути (пропорційно) чи боки (ширина/висота) або натисніть кнопку палітри поруч із ручкою, щоб змінити колір.',
                  'Teken uw handtekening met vinger of muis rechtstreeks op het documentblad. Versleep hem daarna aan de bovenste greep met drie streepjes, schaal via de hoeken (proportioneel) of zijkanten (breedte/hoogte) of klik op de paletknop naast de greep om de kleur te wijzigen.',
                )}
              </small>
            </aside>

            <main className="mail-doc-canvas-main">
              {loading ? (
                <div className="mail-doc-loading">
                  <LoaderCircle className="spin" />
                </div>
              ) : work ? (
                <div className="mail-doc-pages">
                  {work.pages.map((page, index) => (
                    <div
                      className={`mail-doc-page${tool === 'signature' ? ' is-direct-tekenen' : ''}`}
                      key={index}
                      data-doc-pagina={index}
                      style={{
                        aspectRatio: `${page.width}/${page.height}`,
                        width: `min(${docZoom}%, ${Math.round((920 * docZoom) / 100)}px)`,
                      }}
                      onPointerDown={(event) => startPaginaTekening(event, index)}
                      onPointerMove={(event) => beweegPaginaTekening(event, index)}
                      onPointerUp={() => eindigPaginaTekening(index)}
                      onPointerCancel={() => eindigPaginaTekening(index)}
                    >
                      <img src={page.dataUrl} alt={`${work.filename} ${index + 1}`} draggable={false} />

                      {/* Живий шар розпису безпосередньо на сторінці під час руху пальця або мишки */}
                      {actievePaginaTekening === index && liveStreken.length > 0 && (
                        <svg
                          className="mail-doc-live-tekening"
                          viewBox="0 0 100 100"
                          preserveAspectRatio="none"
                          aria-hidden="true"
                        >
                          {liveStreken.map((streek, sIdx) => {
                            const d = streek.punten
                              .map((p: PenPunt, pIdx: number) => `${pIdx === 0 ? 'M' : 'L'} ${p.x} ${p.y}`)
                              .join(' ');
                            return (
                              <path
                                key={sIdx}
                                d={d}
                                fill="none"
                                stroke={streek.kleur || penKleur}
                                strokeOpacity={huidigPenStijl.alfa}
                                strokeWidth={Math.max(0.35, huidigPenStijl.lijnDiktePx * 0.24)}
                                strokeLinecap={huidigPenStijl.lijnHoek}
                                strokeLinejoin="round"
                              />
                            );
                          })}
                        </svg>
                      )}

                      {/* Встановлені підписи та позначки з верхньою ручкою «⋮⋮⋮», кнопкою зміни кольору, кутами (пропорційно) та боками (ширина/висота) */}
                      {marks
                        .filter((item) => item.page === index)
                        .map((mark) => {
                          const isActief = actieveMarkId === mark.id;
                          const toonKleurMenu = kleurKiezerVoorId === mark.id;
                          return (
                            <div
                              key={mark.id}
                              data-handtekening-kader="1"
                              data-mark-id={mark.id}
                              className={`mail-doc-mark ${mark.tool}${isActief ? ' is-actief' : ''}`}
                              style={{
                                left: `${mark.x}%`,
                                top: `${mark.y}%`,
                                width: `${mark.w || (mark.tool === 'check' ? 6 : 22)}%`,
                                height: `${mark.h || (mark.tool === 'check' ? 4.5 : 9)}%`,
                                color: mark.kleur || '#14387f',
                                borderColor: mark.tool === 'stamp' ? mark.kleur || '#a32323' : undefined,
                              }}
                              onPointerDown={(event) => {
                                event.stopPropagation();
                                setActieveMarkId(mark.id);
                              }}
                            >
                              {/* Верхній міні-боксик керування: ручка з 3 смужками для перетягування + кнопка кольору + видалення */}
                              <div className="mail-doc-mark-bovenbalk" data-handtekening-bovenbalk="1">
                                <button
                                  type="button"
                                  className="mail-doc-mark-greep-pil"
                                  data-handtekening-verplaats-greep="1"
                                  title={t('Схопіть і перетягніть підпис по документу', 'Pak vast en versleep de handtekening over het document')}
                                  aria-label={t('Перемістити підпис', 'Handtekening verplaatsen')}
                                  onPointerDown={(event) => startVerplaatsMark(event, mark)}
                                >
                                  <span className="mail-doc-drie-streepjes" aria-hidden="true">
                                    <i />
                                    <i />
                                    <i />
                                  </span>
                                  <Move />
                                </button>
                                <button
                                  type="button"
                                  className="mail-doc-mark-kleur-knop"
                                  data-handtekening-kleur-knop="1"
                                  title={t('Змінити колір цього підпису', 'Kleur van deze handtekening wijzigen')}
                                  aria-label={t('Змінити колір підпису', 'Kleur van handtekening wijzigen')}
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    setActieveMarkId(mark.id);
                                    setKleurKiezerVoorId((h) => (h === mark.id ? null : mark.id));
                                  }}
                                >
                                  <span
                                    className="mail-doc-mark-kleur-stip"
                                    style={{ background: mark.kleur || penKleur }}
                                  />
                                  <Palette />
                                </button>
                                <button
                                  type="button"
                                  className="mail-doc-mark-verwijder-knop"
                                  data-handtekening-verwijder-knop="1"
                                  title={t('Видалити цей підпис', 'Deze handtekening verwijderen')}
                                  aria-label={t('Видалити підпис', 'Handtekening verwijderen')}
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    setMarks((current) => current.filter((item) => item.id !== mark.id));
                                    if (actieveMarkId === mark.id) setActieveMarkId(null);
                                  }}
                                >
                                  <Trash2 />
                                </button>
                              </div>

                              {/* Розкривна палітра миттєвого перефарбування вже поставленого підпису */}
                              {toonKleurMenu && (
                                <div
                                  className="mail-doc-mark-kleur-menu"
                                  data-handtekening-kleur-menu="1"
                                  onPointerDown={(event) => event.stopPropagation()}
                                >
                                  {HANDTEKENING_KLEUREN.map((kl) => (
                                    <button
                                      type="button"
                                      key={kl.hex}
                                      className="mail-sign-kleur-staal"
                                      style={{ background: kl.hex }}
                                      title={lang === 'uk' ? kl.uk : kl.nl}
                                      onClick={() => {
                                        setPenKleur(kl.hex);
                                        pasMarkStijlAan(mark.id, { kleur: kl.hex });
                                        setKleurKiezerVoorId(null);
                                      }}
                                    />
                                  ))}
                                </div>
                              )}

                              {/* Вміст підпису / позначки */}
                              <div
                                className="mail-doc-mark-inhoud"
                                onPointerDown={(event) => startVerplaatsMark(event, mark)}
                              >
                                {mark.tool === 'signature' ? (
                                  <img src={mark.image} alt="" draggable={false} />
                                ) : mark.tool === 'check' ? (
                                  <Check />
                                ) : (
                                  <span>{mark.text}</span>
                                )}
                              </div>

                              {/* 4 кутові ручки (пропорційне зменшення/збільшення) та 4 бокові ручки (розширення/звуження вліво, вправо, вгору, вниз) */}
                              {(['nw', 'ne', 'sw', 'se', 'w', 'e', 'n', 's'] as const).map((greep) => (
                                <span
                                  key={greep}
                                  data-kader-greep={greep}
                                  className={`mail-doc-kader-greep is-${greep}`}
                                  title={
                                    greep.length === 2
                                      ? t('Потягніть за кут для пропорційної зміни розміру', 'Sleep aan de hoek om proportioneel te schalen')
                                      : t('Потягніть за бік для розширення або звуження', 'Sleep aan de zijkant om breder of smaller te maken')
                                  }
                                  onPointerDown={(event) => startHerschaalMark(event, mark, greep)}
                                />
                              ))}
                            </div>
                          );
                        })}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="mail-doc-empty">
                  <FileText />
                  <strong>{failure || t('Оберіть документ усередині контейнера.', 'Kies een document in de container.')}</strong>
                </div>
              )}
            </main>
          </div>
        )}

        <footer>
          {(mode === 'content' ? documentFailure : failure) && (
            <span className="mail-doc-error">{mode === 'content' ? documentFailure : failure}</span>
          )}
          <button type="button" onClick={onClose}>
            {t('Скасувати', 'Annuleren')}
          </button>
          <button
            type="button"
            className="primary"
            disabled={
              saving ||
              (mode === 'content'
                ? documentLoading || !capability || (capability.edit === 'source' && !documentSourceValid)
                : !work)
            }
            onClick={() => void (mode === 'content' ? saveContent() : saveAnnotation())}
          >
            {saving ? <LoaderCircle className="spin" /> : <Save />}
            {mode === 'content'
              ? t('Створити редаговану копію й додати до відповіді', 'Bewerkte kopie maken en aan antwoord toevoegen')
              : t('Створити копію й додати до відповіді', 'Kopie maken en aan antwoord toevoegen')}
          </button>
        </footer>
      </section>
    </div>
  );
}