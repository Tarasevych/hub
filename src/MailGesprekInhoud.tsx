import { splitsAfzender } from './mail-afzender-weergave';
import AfzenderBadge from './afzenders/AfzenderKenteken';
import { loadMailAttachmentBlob } from './mail-bijlage-lader';
import {
  heeftBijlageSleepInDragEvent,
  laadBijlageBlobVeilig,
  leesBijlageSleepGegevens,
  openMailBijlageInVenster,
  stuurMailBijlageDoorAlsNieuwBericht,
  zetActieveBijlageSleep,
} from './mail/mail-bijlage-acties';
import { laadAntwoord, vergeetAntwoord } from './mail-antwoord-concepten';
import { deleteDraftRemote, saveDraftRemote } from './mail-opstel-api';
import { emitCanonicalNotice } from './canoniek-meldingen';
import { openOpstelMetVooraf } from './mail/MailGroepAntwoordMenuKnop';
import { verzendAntwoordOpAchtergrond, toonMisluktMeldingBox } from './mail/uitgaande-post-achtergrond';
import {
  MailOntvangerChipsBalk,
  ontleedOntvangerTekst,
  verrijkOntvangerMetNaam,
} from './mail/MailOntvangerChipsVeld';
import { voegOntvangerTekstenSamen } from './mail/mail-ontvanger-adres-hulp';
import {
  mailVerenigdConceptBeheer,
  normaliseerConceptLokaalId,
  type VerenigdMailConcept,
} from './mail/mail-verenigd-concepten';
import { MailVerenigdeOpstelBalk } from './mail/MailVerenigdeOpstelBalk';
import { normaliseerAntwoordOnderwerp } from '../shared/mail-groepering';
import { adressenGeldig } from './mail-adressen';
import './mail-concepten.css';
import {
  CalendarDays, CalendarPlus, ChevronDown, ChevronUp, Copy, ExternalLink, Forward, Info, MapPin,
  MessageCircleQuestion, Paperclip, Quote, Reply, ReplyAll, Send, ShieldCheck, Sparkles, Upload, X,
} from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import MailAttachmentCard from './MailBijlageKaart';
import{MailAttachmentStrip,loadMailAttachmentPreview,type MailAttachment}from'./MailBijlageVoorbeeld';
import type { MailDraftAttachment } from './MailDocumentBewerker';
import MailComposeEditor, { type MailComposeEditorHandle } from './MailOpstelBewerker';
import MailInvoerHulpen from './MailInvoerHulpen';
import MailMessageBody, { type MailRenderBody, type MailTranslationSegment } from './MailBerichtTekst';
import AiVertalingBalk from './mail/AiVertalingBalk';
import AfzenderFoto from './afzenders/AfzenderFoto';
import { adresVan, bijlageVersies, contactKleur, herstelAanhefUittreksel, ontvangers, versieVan } from './mail/gesprek-context';
import { afspraakTijd, useIcsGebeurtenissen } from './mail/ics-gebeurtenissen';
import './mail/gesprek-opmaak.css';
import { useLeesVenster } from './mail/LeesVenster';
import { useKopOptiesHost } from './mail/lezer-kop-host';
import WatNodigBlok, { BRON_GEBEURTENIS, zetPuntWeg, type AfspraakOfTaak, type WatNodigUitkomst } from './mail/WatNodigBlok';
import BronBlad from './mail/BronBlad';
import VertaalStrook from './mail/VertaalStrook';
import { isNazorg, sluitStrook, strookStaat, toonStrookWeer, useStroken, zetStrookNazorg } from './mail/stroken-sluiten';
import { useStrookRegels, zetActiefBereik } from './mail/strook-regels';
import { RegelHint, StrookNazorg, StrookTerugKnop } from './mail/StrookNazorg';
import VergelijkTabel from './mail/VergelijkTabel';
import { TOON_ALINEA } from './mail/alinea-aanwijzen';
import { alineasVan, bronLabel, isEenrichtingsAfzender, taalVan, type GecontroleerdPunt } from '../shared/ai-bronnen';
import { safeReplyTargetAndRecipients } from '../shared/mail-bcc-isolatie';
import MailReaderAi from './MailLezerAi';
import { useAiStaat } from './mail/ai-staat';
import './mail/ai-blok.css';
import { normaliseerVertaalWeergave, type VertaalWeergave } from '../shared/ai-vertaling';
import type { MailDensityProfile } from './mail-dichtheid-profiel';
import { registerZone, queueRecompute } from './zwevend-ontwijking';
import './mail-gesprek-bewerker.css';

type Density = 'minimum' | 'normal' | 'detailed' | 'bulky';
type MessageDetails = {
  dateHeader: string; via: string; mailedBy: string; signedBy: string; signatureDomain: string;
  authentication: { spf: string; dkim: string; dmarc: string };
  transport: { status: 'encrypted_observed' | 'not_exposed'; evidence: string };
  list: { id: string; unsubscribeMode: string; oneClick: boolean }; headerCount: number;
};

export type MailThreadMessage = {
  id: string; threadId: string; internetMessageId: string; inReplyTo?: string; references?: string;
  subject: string; from: string; to: string; cc: string; bcc?: string; replyTo: string;
  receivedAt: number; snippet: string; plainText: string; renderBody?: MailRenderBody;
  labelIds: string[]; attachments: MailAttachment[];
  unsubscribe?: { available: boolean; oneClick: boolean; listId: string; mode: string };
  details?: MessageDetails; parseWarnings?: string[]; bccIsolatedContext?: boolean;
};

type MailTranslationResult = { detectedSource: string; translations: Record<string, string>; motorNaam?: string; doelTaal?: string; onvertaald?: number };

type Props = {
  lang: 'uk' | 'nl'; thread: MailThreadMessage[]; density: Density; profile: MailDensityProfile;
  context: Record<string, string>; accountId: string; cacheAccountId: string; attachmentCacheVersion: number;
  anchorMessageId?: string; bccIsolated?: boolean; onMarkMessagesRead?: (messageIds: string[]) => void;
  draftAttachments: MailDraftAttachment[]; onDraftAttachments: (items: MailDraftAttachment[]) => void;
  draftContent: string; onDraftContent: (value: string) => void;
  onOpenAttachment: (messageId: string, item: MailAttachment, items: MailAttachment[]) => void;
  onSaveAttachment: (messageId: string, item: MailAttachment) => void;
  onDownloadAttachment: (messageId: string, item: MailAttachment) => void;
  composeSignal: number; composeMode: 'sender' | 'all'; detailsSignal: number;
  focusMessageId?: string; focusSearchTerms?: string[]; focusAttachmentTypes?: string[];
  translationActive: boolean; onTranslationFailure: () => void; onCopyFrom: (value: string) => Promise<boolean>;
  onSent: () => void; onFeedback: (value: string) => void;
  mijnAdressen?: string[]; regels?: Array<{ email: string; color: string }>;
  toonSignal?: { id: string; n: number };
  onAfspraak?: (voorstel: { titel: string; start: number; einde: number; plaats: string; beschrijving: string }) => void;
  briefLabels?: Array<{ id: string; naam: string; kleur: string }>;
  onTaak?: (voorstel: AfspraakOfTaak) => void;
  onWatNodig?: (uitkomst: WatNodigUitkomst | null) => void;
  bovenInhoud?: import('react').ReactNode;
  onderGroepAntwoord?: import('react').ReactNode;
  primaireGroepNaam?: string;
  opOpenGroepAntwoordOnderaan?: () => void;
};

const address = (value: string) => adresVan(value) || (value.includes('<') ? '' : value.trim());
const comparableSubject = (value: string) => String(value || '').normalize('NFKC').replace(/\s+/g, ' ').trim().toLocaleLowerCase();
const normalizeAttachmentSearchType = (value: string) => String(value || '').toLowerCase().split(';')[0].trim();
const attachmentExtension = (value: string) => String(value || '').toLowerCase().match(/\.([a-z0-9]{1,24})$/)?.[1] || '';
const isIcs = (item: MailAttachment) => normalizeAttachmentSearchType(item.contentType) === 'text/calendar' || attachmentExtension(item.filename) === 'ics';
const attachmentMatchesSearch = (item: MailAttachment, targets: string[]) => {
  const type = normalizeAttachmentSearchType(item.contentType), extension = attachmentExtension(item.filename);
  return targets.some((raw) => {
    const target = normalizeAttachmentSearchType(raw).replace(/^\./, '');
    return Boolean(target && (target === type || target === extension));
  });
};
const ukMessageNoun = (count: number) => {
  const mod10 = count % 10, mod100 = count % 100;
  return mod10 === 1 && mod100 !== 11 ? 'лист' : mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14) ? 'листи' : 'листів';
};
const threadCountLabel = (lang: 'uk' | 'nl', count: number) =>
  lang === 'uk' ? `${count} ${ukMessageNoun(count)} у гілці` : `${count} ${count === 1 ? 'bericht' : 'berichten'} in gesprek`;

const blob64 = async (blob: Blob) => {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
};

const hasLoadedBody = (m?: MailThreadMessage | null) => Boolean(m && (m.details || m.plainText || m.renderBody));

function computeInitialThreadState(
  thread: MailThreadMessage[],
  focusMessageId: string | undefined,
  textSearchTerms: string[],
  attachmentSearchTypes: string[],
): { firstUnreadId: string; expanded: Set<string> } {
  const latest = thread[thread.length - 1];
  const unreadIds = thread.filter((item) => item.labelIds.includes('UNREAD')).map((item) => item.id);
  const next = new Set<string>();
  if (unreadIds.length > 0) {
    for (const id of unreadIds) next.add(id);
    if (focusMessageId && thread.some((item) => item.id === focusMessageId)) next.add(focusMessageId);
  } else {
    const target = focusMessageId && thread.some((item) => item.id === focusMessageId) ? focusMessageId : latest?.id;
    if (target) next.add(target);
  }
  if (textSearchTerms.length) {
    for (const message of thread) {
      const hay = `${message.subject}\n${message.from}\n${message.to}\n${message.cc}\n${message.plainText}\n${message.snippet}`.normalize('NFKC').toLocaleLowerCase();
      if (textSearchTerms.some((term) => hay.includes(term))) next.add(message.id);
    }
  }
  if (attachmentSearchTypes.length) {
    for (const message of thread) {
      if (message.attachments.some((item) => attachmentMatchesSearch(item, attachmentSearchTypes))) next.add(message.id);
    }
  }
  return { firstUnreadId: unreadIds[0] || '', expanded: next };
}

export default function MailThreadContent({
  lang, thread, density, profile, context, accountId, cacheAccountId, attachmentCacheVersion,
  anchorMessageId, bccIsolated = false, onMarkMessagesRead,
  draftAttachments, onDraftAttachments, draftContent, onDraftContent,
  onOpenAttachment, onSaveAttachment, onDownloadAttachment,
  composeSignal, composeMode, detailsSignal, focusMessageId, focusSearchTerms, focusAttachmentTypes,
  translationActive, onTranslationFailure, onCopyFrom, onSent, onFeedback,
  mijnAdressen = [], regels = [], toonSignal, onAfspraak, briefLabels = [], onTaak, onWatNodig,
  bovenInhoud, onderGroepAntwoord, primaireGroepNaam, opOpenGroepAntwoordOnderaan,
}: Props) {
  useEffect(() => { zetActiefBereik(cacheAccountId); }, [cacheAccountId, attachmentCacheVersion]);

  const t = (uk: string, nl: string) => (lang === 'uk' ? uk : nl);
  const latest = thread[thread.length - 1];
  const threadSessionKey = `${accountId}:${latest?.threadId || latest?.id || ''}:${anchorMessageId || ''}:${focusMessageId || ''}`;
  const idsKey = thread.map((item) => item.id).join(',');

  const textSearchTerms = useMemo(
    () => [...new Set((focusSearchTerms || []).map((v) => String(v || '').normalize('NFKC').toLocaleLowerCase().trim()).filter(Boolean))],
    [focusSearchTerms],
  );
  const textSearchSignature = textSearchTerms.join('\u001f');
  const attachmentSearchTypes = useMemo(
    () => [...new Set((focusAttachmentTypes || []).map(normalizeAttachmentSearchType).filter(Boolean))],
    [focusAttachmentTypes],
  );
  const attachmentSearchSignature = attachmentSearchTypes.join('\u001f');
  const threadAttachmentSignature = thread
    .map((m) => `${m.id}:${m.attachments.map((item) => `${item.providerAttachmentId}:${normalizeAttachmentSearchType(item.contentType)}`).join(',')}`)
    .join('\u001e');

  const initialSeed = useMemo(
    () => computeInitialThreadState(thread, focusMessageId, textSearchTerms, attachmentSearchTypes),
    // Alleen voor SSR/eerste render; effect hieronder synchroniseert per threadSessionKey/idsKey
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const[replyIngeklapt,setReplyIngeklapt]=useState(true);
  const [eerderOpen, setEerderOpen] = useState(false);
  const [expanded, setExpanded] = useState<Set<string>>(() => initialSeed.expanded);
  const [sessionFirstUnreadId, setSessionFirstUnreadId] = useState<string>(() => initialSeed.firstUnreadId);
  const [replyMode, setReplyMode] = useState<'sender' | 'all'>('sender');
  const [replyTargetMessageId, setReplyTargetMessageId] = useState<string>('');
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState('');
  const [copiedFrom, setCopiedFrom] = useState('');
  const [replyDropActief, setReplyDropActief] = useState(false);

  const reply = draftContent;
  const setReply = onDraftContent;
  const replyRef = useRef<HTMLElement | null>(null);
  const threadRootRef = useRef<HTMLElement | null>(null);
  const kopHost = useKopOptiesHost(threadRootRef);
  const footerRef = useRef<HTMLElement | null>(null);
  const [footerPad, setFooterPad] = useState(0);
  const composeEditorRef = useRef<MailComposeEditorHandle | null>(null);
  const detailsPanelRef = useRef<HTMLElement | null>(null);
  const detailsButtonRefs = useRef(new Map<string, HTMLButtonElement>());
  const detailsAnchorRef = useRef<HTMLButtonElement | null>(null);
  const [detailsPopover, setDetailsPopover] = useState('');
  const [detailsPosition, setDetailsPosition] = useState({ left: 8, top: 8, maxHeight: 420 });
  const copyTimer = useRef<number | undefined>(undefined);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const [localTranslationActive, setLocalTranslationActive] = useState(translationActive);
  const [translationSegments, setTranslationSegments] = useState<MailTranslationSegment[]>([]);
  const [translationResult, setTranslationResult] = useState<MailTranslationResult | null>(null);
  const [translationWeergave, setTranslationWeergave] = useState<VertaalWeergave>('inline');
  const [watNodig, setWatNodig] = useState<WatNodigUitkomst | null>(null);
  const [bronOpen, setBronOpen] = useState<GecontroleerdPunt | null>(null);
  const [vergelijk, setVergelijk] = useState(false);
  const [aiConcept, setAiConcept] = useState<{ n: number; instructie: string }>({ n: 0, instructie: '' });

  const markedReadRef = useRef<Set<string>>(new Set());
  const sessionAnchorRef = useRef<{ sessionKey: string; idsKey: string }>({ sessionKey: threadSessionKey, idsKey });
  const autoScrolledSessionRef = useRef<string>('');
  const unreadDividerRef = useRef<HTMLDivElement | null>(null);
  const firstUnreadCardRef = useRef<HTMLElement | null>(null);
  const unreadBodyNodes = useRef<Map<string, HTMLElement>>(new Map());
  const unreadObserverTimers = useRef<Map<string, number>>(new Map());

  const aiStaat = useAiStaat(context);
  const leesVenster = useLeesVenster();
  const kopSlot = leesVenster && (leesVenster.modus === 'telefoon' || leesVenster.breedte === 'smal') ? null : kopHost;
  const autoVertaald = useRef<Set<string>>(new Set());
  const effectiveTranslationActive = translationActive || localTranslationActive;
  const translationMessageId = focusMessageId && thread.some((item) => item.id === focusMessageId) ? focusMessageId : latest?.id || '';
  const translationMessage = thread.find((item) => item.id === translationMessageId) || latest;
  const wnBrieven = useMemo(() => thread.map((m) => ({ id: m.id, from: m.from, replyTo: m.replyTo || '', receivedAt: m.receivedAt, tekst: m.plainText || m.snippet || '' })), [thread]);

  const activeReplyPlan = useMemo(
    () => safeReplyTargetAndRecipients(thread, replyTargetMessageId || undefined, replyMode, mijnAdressen),
    [thread, replyTargetMessageId, replyMode, mijnAdressen],
  );
  const replyTargetMessage = activeReplyPlan.target || latest;
  const eenrichting = replyTargetMessage ? isEenrichtingsAfzender(replyTargetMessage.from, replyTargetMessage.replyTo) : false;
  const hasBccIsolation = bccIsolated || thread.some((item) => item.bccIsolatedContext);
  const [replyTo, setReplyTo] = useState('');
  const [replyCc, setReplyCc] = useState('');
  const [replyBcc, setReplyBcc] = useState('');
  const [replyOntvangersAangepast, setReplyOntvangersAangepast] = useState(false);
  const [actiefVerenigdId, setActiefVerenigdId] = useState<string>(() => normaliseerConceptLokaalId());
  const laatstBewaardVerenigdSigRef = useRef('');
  const vorigeVerenigdSessionRef = useRef('');
  const slaPlanResetOverRef = useRef(false);
  const draadConceptSleutel = latest ? `draad:${latest.threadId || latest.id}` : '';
  const [ingeklapteBijlageOpen, setIngeklapteBijlageOpen] = useState<Record<string, boolean>>({});
  const [uitgeklapteBijlageOverride, setUitgeklapteBijlageOverride] = useState<Record<string, boolean>>({});

  type GeparkeerdAntwoordConcept = {
    localId: string;
    to: string;
    cc: string;
    bcc: string;
    replyMode: 'sender' | 'all';
    html: string;
    plainText: string;
    subject: string;
    savedAt: number;
  };
  const geparkeerdSleutel = `tsv:mail-geparkeerd-antwoord:v1:${accountId}:${latest?.threadId || ''}`;
  const [geparkeerdeConcepten, setGeparkeerdeConcepten] = useState<GeparkeerdAntwoordConcept[]>(() => {
    if (typeof window === 'undefined' || !latest?.threadId) return [];
    try {
      const raw = window.localStorage.getItem(`tsv:mail-geparkeerd-antwoord:v1:${accountId}:${latest.threadId}`);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  useEffect(() => {
    if (typeof window === 'undefined' || !latest?.threadId) {
      setGeparkeerdeConcepten([]);
      return;
    }
    try {
      const raw = window.localStorage.getItem(geparkeerdSleutel);
      const parsed = raw ? JSON.parse(raw) : [];
      setGeparkeerdeConcepten(Array.isArray(parsed) ? parsed : []);
    } catch {
      setGeparkeerdeConcepten([]);
    }
  }, [geparkeerdSleutel, latest?.threadId]);

  const schrijfGeparkeerdeConcepten = (updater: (prev: GeparkeerdAntwoordConcept[]) => GeparkeerdAntwoordConcept[]) => {
    setGeparkeerdeConcepten((prev) => {
      const next = updater(prev);
      try {
        if (next.length) window.localStorage.setItem(geparkeerdSleutel, JSON.stringify(next));
        else window.localStorage.removeItem(geparkeerdSleutel);
      } catch { /* опціонально */ }
      return next;
    });
  };

  const antwoordPlatteTekst = (html: string) =>
    String(html || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

  const parkeerEnStartNieuwAntwoord = () => {
    if (!latest) return;
    const liveHtml = composeEditorRef.current?.getHtml() || reply;
    const livePlain = (composeEditorRef.current?.getPlainText() || antwoordPlatteTekst(liveHtml)).trim();
    if (!livePlain) {
      setReplyIngeklapt(false);
      composeEditorRef.current?.focus();
      return;
    }
    const localId = `antw-park-${Date.now().toString(36)}`;
    const rawSub = (replyTargetMessage?.subject || latest.subject || '').trim();
    const subject = /^re:/i.test(rawSub) ? rawSub : rawSub ? `Re: ${rawSub}` : t('Чернетка відповіді', 'Conceptantwoord');
    const item: GeparkeerdAntwoordConcept = {
      localId,
      to: replyTo,
      cc: replyCc,
      bcc: replyBcc,
      replyMode,
      html: liveHtml,
      plainText: livePlain,
      subject,
      savedAt: Date.now(),
    };
    void saveDraftRemote(context as never, {
      localId,
      accountId,
      to: replyTo,
      cc: replyCc,
      bcc: replyBcc,
      subject,
      plainText: livePlain,
      html: liveHtml,
    }).catch(() => null);
    schrijfGeparkeerdeConcepten((prev) => [item, ...prev.filter((x) => x.localId !== localId)].slice(0, 8));
    vergeetAntwoord(context as never, accountId, latest.threadId);
    setReply('');
    setReplyOntvangersAangepast(false);
    setReplyIngeklapt(false);
    emitCanonicalNotice({
      text: t('Чернетку збережено в «Чернетках» — відкрито чисту відповідь', 'Concept opgeslagen in «Concepten» — schoon antwoord geopend'),
      kind: 'success',
      transient: true,
      source: 'mail',
    });
    window.requestAnimationFrame(() => composeEditorRef.current?.focus());
  };

  const herstelGeparkeerdConcept = (item: GeparkeerdAntwoordConcept) => {
    if (!latest) return;
    const liveHtml = composeEditorRef.current?.getHtml() || reply;
    const livePlain = (composeEditorRef.current?.getPlainText() || antwoordPlatteTekst(liveHtml)).trim();
    let parkeerd: GeparkeerdAntwoordConcept | null = null;
    if (livePlain) {
      const localId = `antw-park-${Date.now().toString(36)}`;
      parkeerd = {
        localId,
        to: replyTo,
        cc: replyCc,
        bcc: replyBcc,
        replyMode,
        html: liveHtml,
        plainText: livePlain,
        subject: item.subject,
        savedAt: Date.now(),
      };
      void saveDraftRemote(context as never, {
        localId,
        accountId,
        to: replyTo,
        cc: replyCc,
        bcc: replyBcc,
        subject: item.subject,
        plainText: livePlain,
        html: liveHtml,
      }).catch(() => null);
    }
    schrijfGeparkeerdeConcepten((prev) => {
      const rest = prev.filter((x) => x.localId !== item.localId);
      return parkeerd ? [parkeerd, ...rest].slice(0, 8) : rest;
    });
    void deleteDraftRemote(context as never, item.localId).catch(() => null);
    setReplyMode(item.replyMode);
    setReplyTo(item.to);
    setReplyCc(item.cc);
    setReplyBcc(item.bcc);
    setReplyOntvangersAangepast(Boolean(item.cc || item.bcc || item.to));
    setReply(item.html);
    setReplyIngeklapt(false);
    window.requestAnimationFrame(() => composeEditorRef.current?.focus());
  };

  const verwijderGeparkeerdConcept = (localId: string) => {
    schrijfGeparkeerdeConcepten((prev) => prev.filter((x) => x.localId !== localId));
    void deleteDraftRemote(context as never, localId).catch(() => null);
  };

  useEffect(() => {
    setUitgeklapteBijlageOverride({});
  }, [profile.attachmentPresentation]);

  const naamVoorAdres = useCallback(
    (email: string) => {
      const target = String(email || '').trim().toLowerCase();
      for (const m of thread) {
        for (const field of [m.replyTo, m.from, m.to, m.cc]) {
          for (const it of ontleedOntvangerTekst(field || '')) {
            if (it.email === target && it.naam) return verrijkOntvangerMetNaam(it.email, it.naam);
          }
        }
      }
      return target;
    },
    [thread],
  );

  useEffect(() => {
    const isSessionWissel = vorigeVerenigdSessionRef.current !== threadSessionKey;
    vorigeVerenigdSessionRef.current = threadSessionKey;
    if (isSessionWissel && draadConceptSleutel) {
      const bewaard = mailVerenigdConceptBeheer.zoekConceptVoorSleutel(draadConceptSleutel);
      if (bewaard && (bewaard.ontvangerAangepast || bewaard.cc || bewaard.bcc || bewaard.to || bewaard.html || bewaard.bijlagen.length)) {
        setActiefVerenigdId(bewaard.id);
        setReplyTo(bewaard.to);
        setReplyCc(bewaard.cc);
        setReplyBcc(bewaard.bcc);
        setReplyOntvangersAangepast(Boolean(bewaard.ontvangerAangepast || bewaard.cc || bewaard.bcc || bewaard.to));
        if (bewaard.html && !String(reply || '').replace(/<[^>]*>/g, '').trim()) {
          setReply(bewaard.html);
          setReplyIngeklapt(false);
        } else if (bewaard.ontvangerAangepast || bewaard.cc || bewaard.bcc) {
          setReplyIngeklapt(false);
        }
        laatstBewaardVerenigdSigRef.current = JSON.stringify([
          bewaard.id,
          bewaard.to,
          bewaard.cc,
          bewaard.bcc,
          Boolean(bewaard.ontvangerAangepast || bewaard.cc || bewaard.bcc),
          bewaard.html,
          bewaard.bijlagen.length,
        ]);
        return;
      }
      setActiefVerenigdId(normaliseerConceptLokaalId());
      laatstBewaardVerenigdSigRef.current = '';
    }
    if (slaPlanResetOverRef.current) {
      slaPlanResetOverRef.current = false;
      return;
    }
    if (!isSessionWissel && replyOntvangersAangepast) {
      return;
    }
    setReplyOntvangersAangepast(false);
    setReplyTo(activeReplyPlan.to ? ontleedOntvangerTekst(activeReplyPlan.to).map((x) => x.naam ? verrijkOntvangerMetNaam(x.email, x.naam) : naamVoorAdres(x.email)).join(', ') : '');
    setReplyCc(activeReplyPlan.cc.length ? activeReplyPlan.cc.map((e) => naamVoorAdres(e)).join(', ') : '');
    setReplyBcc('');
  }, [threadSessionKey, draadConceptSleutel, replyTargetMessageId, replyMode, activeReplyPlan.to, activeReplyPlan.cc.join('|'), naamVoorAdres]);

  useEffect(() => {
    if (!latest || !draadConceptSleutel) return;
    const platte = antwoordPlatteTekst(reply);
    const heeftIets = Boolean(replyOntvangersAangepast || replyCc.trim() || replyBcc.trim() || platte || draftAttachments.length > 0);
    if (!heeftIets) return;
    const sig = JSON.stringify([
      actiefVerenigdId,
      replyTo,
      replyCc,
      replyBcc,
      Boolean(replyOntvangersAangepast),
      reply,
      draftAttachments.length,
    ]);
    if (laatstBewaardVerenigdSigRef.current === sig) return;
    laatstBewaardVerenigdSigRef.current = sig;
    const cleanSubj = normaliseerAntwoordOnderwerp(replyTargetMessage?.subject || latest.subject || '', true);
    mailVerenigdConceptBeheer.slaConceptOp(
      {
        id: actiefVerenigdId,
        sleutel: draadConceptSleutel,
        titel: latest.subject || t('Відповідь у гілці', 'Antwoord in gesprek'),
        bronSoort: 'draad',
        doel: replyMode === 'all' ? 'allen' : 'bericht',
        berichtIds: [replyTargetMessage?.id || latest.id],
        draadIds: [latest.threadId || latest.id],
        to: replyTo,
        cc: replyCc,
        bcc: replyBcc,
        ontvangerAangepast: Boolean(replyOntvangersAangepast || replyCc.trim() || replyBcc.trim()),
        onderwerp: cleanSubj,
        bewaarDraadOnderwerp: true,
        onderwerpPils: cleanSubj ? [cleanSubj] : [],
        html: reply,
        plainText: platte,
        accountId,
      },
      {
        forceerServerNu: Boolean(replyOntvangersAangepast && !platte),
        spiegelGroepWerkStaat: false,
      },
    );
  }, [actiefVerenigdId, draadConceptSleutel, latest?.id, latest?.threadId, latest?.subject, replyTargetMessage?.id, replyTargetMessage?.subject, replyMode, replyTo, replyCc, replyBcc, replyOntvangersAangepast, reply, draftAttachments.length, accountId]); // eslint-disable-line react-hooks/exhaustive-deps

  const bronTaal = translationResult?.detectedSource || taalVan(translationMessage?.plainText || translationMessage?.snippet || '');
  const stroken = useStroken();
  const strookRegels = useStrookRegels(cacheAccountId);
  const taalKenmerken = (m: MailThreadMessage) => ({ taal: bronTaal, afzender: m.from });
  const taalStaat = (m: MailThreadMessage) => strookStaat(stroken, strookRegels, m.id, 'taal', taalKenmerken(m));
  const beeldenStaat = (m: MailThreadMessage) => strookStaat(stroken, strookRegels, m.id, 'beelden', { afzender: m.from });
  const taalStrookMogelijk = (id: string) => id === translationMessageId && (bronTaal !== lang || effectiveTranslationActive || vergelijk);
  const registerTranslationSegments = useCallback(
    (segments: MailTranslationSegment[]) =>
      setTranslationSegments((current) =>
        current.length === segments.length && current.every((item, index) => item.id === segments[index]?.id && item.text === segments[index]?.text)
          ? current
          : segments,
      ),
    [],
  );

  useEffect(() => { setLocalTranslationActive(translationActive); }, [translationActive]);
  useEffect(() => { leesVenster?.zetReplyOpen(!replyIngeklapt); return () => { leesVenster?.zetReplyOpen(false); }; }, [replyIngeklapt, leesVenster?.zetReplyOpen]);
  useEffect(() => { if (!bronOpen) return; leesVenster?.zetOnderBlad(true); return () => { leesVenster?.zetOnderBlad(false); }; }, [Boolean(bronOpen), leesVenster?.zetOnderBlad]);
  useEffect(() => { setVergelijk(false); setBronOpen(null); }, [latest?.threadId]);
  useEffect(() => { onWatNodig?.(watNodig); }, [watNodig]);

  useEffect(() => {
    const id = translationMessageId, tekst = translationMessage?.plainText || translationMessage?.snippet || '';
    if(leesVenster?.weergave.taal!=='vertaling'||!aiStaat.agent||!id||vergelijk||autoVertaald.current.has(id)||!tekst.trim()||taalVan(tekst)===lang) return;
    autoVertaald.current.add(id);
    if (!effectiveTranslationActive) { setTranslationWeergave('inline'); setLocalTranslationActive(true); }
  }, [leesVenster?.weergave.taal, aiStaat.agent?.id, translationMessageId, lang]);

  useEffect(() => {
    const op = (e: Event) => {
      const d = (e as CustomEvent<{ threadId: string; puntId: string }>).detail;
      if (!d || !latest || d.threadId !== (latest.threadId || latest.id) || !watNodig) return;
      const x = [...watNodig.punten, ...watNodig.kort].find((y) => y.id === d.puntId) || (watNodig.antwoordNodig?.id === d.puntId ? watNodig.antwoordNodig : null);
      if (x) setBronOpen(x);
    };
    window.addEventListener(BRON_GEBEURTENIS,op);
    return () => window.removeEventListener(BRON_GEBEURTENIS,op);
  }, [watNodig, latest?.threadId, latest?.id]);

  useEffect(() => () => onWatNodig?.(null), []);
  useEffect(() => () => window.clearTimeout(copyTimer.current), []);

  useEffect(() => {
    const tid = latest?.threadId;
    if (!tid || !accountId || String(reply || '').replace(/<[^>]*>/g, '').trim()) return;
    let actief = true;
    void laadAntwoord(context as never, accountId, tid).then((html) => { if (actief && html) setReply(html); });
    return () => { actief = false; };
  }, [latest?.threadId, accountId]);

  useEffect(() => {
    const unregister = registerZone({
      id: 'mail-send-footer-flow', priority: 5, kind: 'flow',
      getRect: () => (footerRef.current ? footerRef.current.getBoundingClientRect() : null),
      fallbacks: [], reserveFlow: (padding) => setFooterPad(padding),
    });
    queueRecompute();
    return unregister;
  }, []);

  useEffect(() => { setTranslationSegments([]); setTranslationResult(null); setLocalTranslationActive(false); }, [accountId, translationMessageId]);

  // Verankerd sessiegedrag: initialiseer expanded/sessionFirstUnreadId enkel op een nieuwe threadSessionKey of idsKey
  // (niet wanneer 'UNREAD' in-place wordt verwijderd na het lezen van één bericht).
  useEffect(() => {
    const isNewSession = sessionAnchorRef.current.sessionKey !== threadSessionKey;
    const idsChanged = sessionAnchorRef.current.idsKey !== idsKey;
    if (!isNewSession && !idsChanged) {
      if (textSearchTerms.length || attachmentSearchTypes.length) {
        const extra = computeInitialThreadState(thread, focusMessageId, textSearchTerms, attachmentSearchTypes);
        setExpanded((current) => {
          const next = new Set(current);
          let changed = false;
          for (const id of extra.expanded) {
            if (!next.has(id)) { next.add(id); changed = true; }
          }
          return changed ? next : current;
        });
      }
    } else {
      sessionAnchorRef.current = { sessionKey: threadSessionKey, idsKey };
      if (isNewSession) {
        markedReadRef.current.clear();
        autoScrolledSessionRef.current = '';
        setReplyTargetMessageId('');
        setEerderOpen(false);
      }
      const nextState = computeInitialThreadState(thread, focusMessageId, textSearchTerms, attachmentSearchTypes);
      setSessionFirstUnreadId(nextState.firstUnreadId);
      setExpanded(nextState.expanded);
      if (nextState.firstUnreadId) setEerderOpen(false);
    }
    if (attachmentSearchTypes.length) {
      window.requestAnimationFrame(() =>
        window.requestAnimationFrame(() => {
          const node = threadRootRef.current?.querySelector<HTMLElement>('[data-search-attachment-match="true"]');
          if (node) node.scrollIntoView({ behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' });
        }),
      );
    }
  }, [threadSessionKey, idsKey, textSearchSignature, attachmentSearchSignature, threadAttachmentSignature]);

  // Eenmalig autoscrollen naar het eerste ongelezen bericht per threadSessionKey (volgt het werkelijke eerste ongelezen bericht zodra de volledige thread geladen is)
  useEffect(() => {
    if (!sessionFirstUnreadId) return;
    const targetKey = `${threadSessionKey}:${sessionFirstUnreadId}`;
    if (autoScrolledSessionRef.current === targetKey) return;
    if (!thread.some((item) => hasLoadedBody(item))) return;
    const raf = window.requestAnimationFrame(() => {
      const target = unreadDividerRef.current || firstUnreadCardRef.current;
      if (!target || typeof target.scrollIntoView !== 'function') return;
      autoScrolledSessionRef.current = targetKey;
      target.scrollIntoView({
        behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
        block: 'start',
      });
    });
    return () => window.cancelAnimationFrame(raf);
  }, [threadSessionKey, sessionFirstUnreadId, idsKey, thread]);

  const markMessageRead = useCallback(
    (messageId: string) => {
      if (!messageId || markedReadRef.current.has(messageId)) return;
      const msg = thread.find((item) => item.id === messageId);
      if (!msg || !msg.labelIds.includes('UNREAD') || !hasLoadedBody(msg)) return;
      markedReadRef.current.add(messageId);
      onMarkMessagesRead?.([messageId]);
    },
    [thread, onMarkMessagesRead],
  );

  // IntersectionObserver per ongelezen bericht (>=65% zichtbaar gedurende >=700ms terwijl het tabblad zichtbaar is)
  useEffect(() => {
    if (typeof IntersectionObserver !== 'function' || typeof window === 'undefined') return;
    const timers = unreadObserverTimers.current;
    const clearAllTimers = () => {
      for (const id of timers.keys()) {
        window.clearTimeout(timers.get(id));
      }
      timers.clear();
    };
    const scrollRoot =
      threadRootRef.current && threadRootRef.current.scrollHeight > threadRootRef.current.clientHeight + 2
        ? threadRootRef.current
        : null;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const el = entry.target as HTMLElement;
          const id = el.dataset.mailUnreadMessageId || '';
          if (!id) continue;
          const rootHeight = entry.rootBounds?.height || window.innerHeight || 600;
          const tallCardVisible =
            entry.boundingClientRect.height > rootHeight * 0.9 &&
            entry.intersectionRect.height >= rootHeight * 0.55;
          const enough = entry.isIntersecting && (entry.intersectionRatio >= 0.65 || tallCardVisible);
          if (enough && document.visibilityState === 'visible' && !markedReadRef.current.has(id)) {
            if (!timers.has(id)) {
              const handle = window.setTimeout(() => {
                timers.delete(id);
                if (document.visibilityState === 'visible' && !markedReadRef.current.has(id)) {
                  markMessageRead(id);
                }
              }, 700);
              timers.set(id, handle);
            }
          } else {
            const existing = timers.get(id);
            if (existing !== undefined) {
              window.clearTimeout(existing);
              timers.delete(id);
            }
          }
        }
      },
      { root: scrollRoot, threshold: [0.25, 0.65] },
    );

    for (const [id, node] of unreadBodyNodes.current.entries()) {
      const msg = thread.find((item) => item.id === id);
      if (msg && msg.labelIds.includes('UNREAD') && expanded.has(id) && !markedReadRef.current.has(id) && hasLoadedBody(msg)) {
        observer.observe(node);
      }
    }

    const onVisibility = () => {
      if (document.visibilityState !== 'visible') clearAllTimers();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      observer.disconnect();
      clearAllTimers();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [threadSessionKey, idsKey, expanded, thread, markMessageRead]);

  useEffect(() => {
    if (replyIngeklapt) return;
    const raf = window.requestAnimationFrame(() => {
      replyRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      composeEditorRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(raf);
  }, [replyIngeklapt]);

  useEffect(() => {
    if (!composeSignal) return;
    setReplyTargetMessageId('');
    setReplyMode(composeMode);
    setReplyIngeklapt(false);
    window.requestAnimationFrame(() => {
      replyRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      composeEditorRef.current?.focus();
    });
  }, [composeSignal, composeMode]);

  const { groepen: versieGroepen } = useMemo(() => bijlageVersies(thread), [thread]);
  useEffect(() => { setEerderOpen(false); }, [latest?.id]);

  const escHtml = (v: string) => String(v || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const voegToe = (html: string) => {
    setReplyIngeklapt(false);
    const kaal=(s:string)=>(new DOMParser().parseFromString(s,'text/html').body.textContent||'').replace(/\s+/g,' ').trim();
    const nu = kaal(String(reply || '')), nieuw = kaal(html);
    setReply(!nu?html:nieuw&&nu.includes(nieuw)?reply:`${reply}${html}`);
    window.requestAnimationFrame(() => {
      replyRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      composeEditorRef.current?.focus();
    });
  };
  const maakConcept = (u: WatNodigUitkomst) => {
    setReplyMode('sender');
    if (u.opbouw === 'model' && aiStaat.agent) {
      setReplyIngeklapt(false);
      setAiConcept((v) => ({ n: v.n + 1, instructie: u.punten.map((x) => x.tekst).join('; ') }));
      window.requestAnimationFrame(() => replyRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }));
      return;
    }
    voegToe(u.punten.map((x) => `<blockquote>${escHtml(x.citaat)}</blockquote><p><br></p>`).join('') || '<p><br></p>');
  };
  const toonBron=(punt:GecontroleerdPunt)=>{
    setBronOpen(null);
    const nr = punt.bron?.brief || 0, b = thread[nr - 1];
    if (!b) return;
    if (nr - 1 < eerdereRij) setEerderOpen(true);
    setExpanded((current) => new Set(current).add(b.id));
    if (b.id === translationMessageId) {
      setVergelijk(false);if(effectiveTranslationActive){setLocalTranslationActive(false);onTranslationFailure()}
    }
    const stuur = () => window.dispatchEvent(new CustomEvent(TOON_ALINEA, { detail: { berichtId: b.id, citaat: punt.citaat } }));
    for(const ms of[80,500,1400])window.setTimeout(stuur,ms);
  };
  const bronTelling = (brief: number) => {
    const r: Record<number, number> = {};
    for (const x of [...(watNodig?.punten || []), ...(watNodig?.kort || [])]) {
      if (x.bron && x.bron.brief === brief) r[x.bron.nr] = (r[x.bron.nr] || 0) + 1;
    }
    return r;
  };
  const startReply = (mode: 'sender' | 'all', messageId?: string) => {
    if (messageId) {
      setReplyTargetMessageId(messageId);
      setExpanded((current) => new Set(current).add(messageId));
      markMessageRead(messageId);
    }
    const aanvulActief = mailVerenigdConceptBeheer.momentopname().aanvulModus;
    const heeftBestaand = Boolean(!replyIngeklapt || replyOntvangersAangepast || antwoordPlatteTekst(reply) || draftAttachments.length);
    if (aanvulActief && heeftBestaand) {
      const plan = safeReplyTargetAndRecipients(thread, messageId || undefined, mode, mijnAdressen);
      const formatList = (emailsOrRaw: string) =>
        ontleedOntvangerTekst(emailsOrRaw)
          .map((x) => (x.naam ? verrijkOntvangerMetNaam(x.email, x.naam) : naamVoorAdres(x.email)))
          .join(', ');
      const nieuwTo = formatList(plan.to);
      const nieuwCc = mode === 'all' && plan.cc.length ? plan.cc.map((e) => naamVoorAdres(e)).join(', ') : '';
      const bekendSet = new Set(
        ontleedOntvangerTekst(`${replyTo},${replyCc},${replyBcc}`).map((x) => x.email.toLowerCase()),
      );
      const nextTo = voegOntvangerTekstenSamen(replyTo, nieuwTo, bekendSet);
      for (const it of ontleedOntvangerTekst(nextTo)) bekendSet.add(it.email.toLowerCase());
      const nextCc = nieuwCc ? voegOntvangerTekstenSamen(replyCc, nieuwCc, bekendSet) : replyCc;
      slaPlanResetOverRef.current = true;
      setReplyTo(nextTo);
      setReplyCc(nextCc);
      setReplyOntvangersAangepast(true);
    }
    setReplyMode(mode);
    setReplyIngeklapt(false);
    window.requestAnimationFrame(() => {
      replyRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      composeEditorRef.current?.focus();
    });
  };

  useEffect(() => {
    const id = toonSignal?.id;
    if (!id || !thread.some((item) => item.id === id)) return;
    setExpanded((current) => new Set(current).add(id));
    window.requestAnimationFrame(() =>
      window.requestAnimationFrame(() => {
        const node = Array.from(threadRootRef.current?.querySelectorAll<HTMLElement>('[data-mail-thread-message-id]') || []).find(
          (item) => item.dataset.mailThreadMessageId === id,
        );
        if (!node) return;
        node.scrollIntoView({ behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
        node.querySelector<HTMLElement>('.mail-thread-message-toggle-hit')?.focus({ preventScroll: true });
      }),
    );
  },[toonSignal?.n]);

  useEffect(() => {
    if (!detailsSignal || !latest) return;
    setExpanded((current) => new Set(current).add(latest.id));
    window.requestAnimationFrame(() => {
      const node = detailsButtonRefs.current.get(latest.id);
      if (!node) return;
      detailsAnchorRef.current = node;
      node.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      node.focus({ preventScroll: true });
      setDetailsPopover(latest.id);
    });
  }, [detailsSignal, latest?.id]);

  const positionDetails = () => {
    const panel = detailsPanelRef.current, anchor = detailsAnchorRef.current;
    if (!panel || !anchor) return;
    const viewport = window.visualViewport, offsetLeft = viewport?.offsetLeft || 0, offsetTop = viewport?.offsetTop || 0;
    const width = viewport?.width || window.innerWidth, height = viewport?.height || window.innerHeight;
    const rect = anchor.getBoundingClientRect(), gap = 6, pad = 8, panelWidth = panel.offsetWidth, panelHeight = panel.offsetHeight;
    const minLeft = offsetLeft + pad, maxLeft = Math.max(minLeft, offsetLeft + width - panelWidth - pad);
    const left = Math.min(maxLeft, Math.max(minLeft,rect.left));
    const below = rect.bottom + gap, above = rect.top - panelHeight - gap;
    const top = below + panelHeight <= offsetTop + height - pad ? below : Math.max(offsetTop + pad, above);
    const maxHeight = Math.max(160, offsetTop + height - top - pad);
    setDetailsPosition({ left, top, maxHeight });
  };

  useLayoutEffect(() => {
    if (!detailsPopover) return;
    const reposition = () => positionDetails(), viewport = window.visualViewport;
    reposition();
    window.addEventListener('resize', reposition);
    window.addEventListener('scroll', reposition, true);
    viewport?.addEventListener('resize', reposition);
    viewport?.addEventListener('scroll', reposition);
    return () => {
      window.removeEventListener('resize', reposition);
      window.removeEventListener('scroll', reposition, true);
      viewport?.removeEventListener('resize', reposition);
      viewport?.removeEventListener('scroll', reposition);
    };
  }, [detailsPopover]);

  const closeDetails = () => {
    setDetailsPopover('');
    window.requestAnimationFrame(() => detailsAnchorRef.current?.focus({ preventScroll: true }));
  };

  useEffect(() => {
    if (!detailsPopover) return;
    const onKey = (event: KeyboardEvent) => {
      if(event.key==='Escape'&&!event.defaultPrevented){event.preventDefault();event.stopPropagation();closeDetails()}
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [detailsPopover]);

  const openDetails = (messageId: string, node: HTMLButtonElement) => {
    detailsAnchorRef.current = node;
    setExpanded((current) => new Set(current).add(messageId));
    markMessageRead(messageId);
    setDetailsPopover((current) => (current === messageId ? '' : messageId));
  };

  const copyFrom = async (message: MailThreadMessage) => {
    if (!message.from || !(await onCopyFrom(message.from))) return;
    setCopiedFrom(message.id);
    window.clearTimeout(copyTimer.current);
    copyTimer.current = window.setTimeout(() => setCopiedFrom((current) => (current === message.id ? '' : current)), 2600);
  };

  const toggle = (id: string) => {
    const willOpen = !expanded.has(id);
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    if (willOpen) markMessageRead(id);
  };

  const allExpanded = thread.length > 0 && thread.every((item) => expanded.has(item.id));
  const toggleAll = () => {
    if (allExpanded) {
      setExpanded(new Set());
    } else {
      setExpanded(new Set(thread.map((item) => item.id)));
      for (const item of thread) {
        if (item.labelIds.includes('UNREAD')) markMessageRead(item.id);
      }
    }
  };

  const eerdereRij = (() => {
    if (eerderOpen || thread.length < 3) return 0;
    let n = 0;
    while (n < thread.length - 1 && !expanded.has(thread[n].id)) n++;
    return n >= 2 ? n : 0;
  })();

  const openVkVenster = async (messageId: string, item: { providerAttachmentId: string; filename: string; mimeType?: string; contentType?: string } & Record<string, unknown>) => {
    await openMailBijlageInVenster({
      context,
      accountId,
      cacheAccountId,
      messageId,
      item: item as never,
      taal: lang,
    });
  };
  const stuurVkDoor = async (messageId: string, item: { providerAttachmentId: string; filename: string; mimeType?: string; contentType?: string } & Record<string, unknown>, subject: string) => {
    await stuurMailBijlageDoorAlsNieuwBericht({
      context,
      accountId,
      cacheAccountId,
      messageId,
      item: item as never,
      subject,
      taal: lang,
    });
  };
  const voegToeAanAntwoord = async (messageId: string, item: { providerAttachmentId: string; filename: string; mimeType?: string; contentType?: string } & Record<string, unknown>) => {
    try {
      const r = await loadMailAttachmentBlob({ context, accountId, cacheAccountId, messageId, item: item as never });
      const nid = `vk-${messageId}-${item.providerAttachmentId}`.slice(0, 120);
      if (!draftAttachments.some((x) => x.id === nid)) {
        onDraftAttachments([...draftAttachments, { id: nid, filename: item.filename, contentType: String(item.mimeType || item.contentType || r.blob.type || 'application/octet-stream'), blob: r.blob }]);
      }
      setReplyIngeklapt(false);
      setTimeout(() => composeEditorRef.current?.focus?.(), 0);
    } catch {}
  };
  const upload = (files: FileList | null) => {
    if (!files) return;
    const next = Array.from(files).slice(0, 10).map((file) => ({ id: crypto.randomUUID?.() || `${Date.now()}-${Math.random()}`, filename: file.name, contentType: file.type || 'application/octet-stream', blob: file }));
    onDraftAttachments([...draftAttachments, ...next]);
  };
  const insertInlineImage = async (file: File) => {
    if (!file.type.startsWith('image/')) return;
    const src = await blob64(file).then((data) => `data:${file.type};base64,${data}`);
    const next = { id: crypto.randomUUID?.() || `${Date.now()}-${Math.random()}`, filename: file.name, contentType: file.type, blob: file };
    onDraftAttachments([...draftAttachments, next]);
    composeEditorRef.current?.insertImage(src, file.name);
  };
  const insertReplyText = (text: string) => composeEditorRef.current?.insertText(text);
  const backspaceReply = () => composeEditorRef.current?.backspace();

  const send = async () => {
    const html = composeEditorRef.current?.getHtml() || reply;
    const uitEditor = composeEditorRef.current?.getPlainText().trim() || '';
    const plainText = uitEditor || (() => { try { return (new DOMParser().parseFromString(String(html || ''), 'text/html').body.textContent || '').trim(); } catch { return ''; } })();
    if (!latest || sending || (!plainText && !draftAttachments.length)) return;
    setSending(true);
    setFailure('');
    try {
      let total = 0;
      const attachments = [] as Array<{ filename: string; contentType: string; data: string }>;
      for (const item of draftAttachments) {
        total += item.blob.size;
        if (total > 22 * 1024 * 1024) throw new Error('SIZE');
        attachments.push({ filename: item.filename, contentType: item.contentType, data: await blob64(item.blob) });
      }
      const plan = safeReplyTargetAndRecipients(thread, replyTargetMessageId || undefined, replyMode, mijnAdressen);
      const doelBericht = plan.target || replyTargetMessage || latest;
      const toStr = replyOntvangersAangepast ? ontleedOntvangerTekst(replyTo).map((x) => x.email).filter(Boolean).join(', ') : plan.to;
      const ccStr = replyOntvangersAangepast ? ontleedOntvangerTekst(replyCc).map((x) => x.email).filter(Boolean).join(', ') : '';
      const bccStr = replyOntvangersAangepast ? ontleedOntvangerTekst(replyBcc).map((x) => x.email).filter(Boolean).join(', ') : '';
      if (!toStr && !ccStr && !bccStr) {
        setFailure(t(
          'Для чистої прихованої розсилки (BCC) без вхідної відповіді не можна відповісти в цій гілці — оберіть вхідний лист учасника або створіть новий лист.',
          'Op een zuivere BCC-verzending zonder inkomend antwoord kunt u niet in deze reeks antwoorden — kies een inkomend bericht van een deelnemer of stel een nieuw bericht op.',
        ));
        setSending(false);
        return;
      }
      const aanTekst = toStr;
      const branchAnchorId =
        (anchorMessageId && thread.some((item) => item.id === anchorMessageId && !item.bccIsolatedContext)
          ? anchorMessageId
          : '')
        || thread.find((item) => !item.bccIsolatedContext)?.id
        || anchorMessageId
        || '';
      const uitkomst = await verzendAntwoordOpAchtergrond({
        lang,
        context: context as never,
        accountId,
        threadId: latest.threadId,
        replyToMessageId: doelBericht.id || latest.id,
        ...(branchAnchorId ? { anchorMessageId: branchAnchorId } : {}),
        aan: aanTekst,
        ...(replyOntvangersAangepast ? { cc: ccStr, bcc: bccStr, aangepasteOntvangers: true } : {}),
        onderwerp: doelBericht.subject || latest.subject || '',
        plainText,
        html,
        attachments,
        replyMode,
        requestId: crypto.randomUUID?.() || `${Date.now()}-${Math.random()}`,
      });
      if (uitkomst.ok) {
        if (actiefVerenigdId) mailVerenigdConceptBeheer.wisConcept(actiefVerenigdId);
        laatstBewaardVerenigdSigRef.current = '';
        setActiefVerenigdId(normaliseerConceptLokaalId());
        setReply('');
        setReplyCc('');
        setReplyBcc('');
        setReplyOntvangersAangepast(false);
        vergeetAntwoord(context as never, accountId, latest.threadId);
        onDraftAttachments([]);
        onFeedback(replyMode === 'all' ? t('Відповідь усім надіслано в цю гілку.', 'Antwoord aan allen is in deze conversatie verzonden.') : t('Відповідь надіслано в цю гілку.', 'Antwoord is in deze conversatie verzonden.'));
        onSent();
      } else {
        setFailure(`${t('Відповідь зараз не вдалося надіслати. Текст залишився у редакторі.', 'Het antwoord kon nu niet worden verzonden. De tekst blijft in de editor staan.')} (${uitkomst.foutTekst})`);
      }
    } catch (caught) {
      const isSize = caught instanceof Error && caught.message === 'SIZE';
      if (isSize) {
        toonMisluktMeldingBox({
          id: `size-${Date.now()}`, requestId: `size-${Date.now()}`, soort: 'antwoord', status: 'mislukt', accountId,
          threadId: latest.threadId, draftLocalId: '', aan: address(latest.replyTo || latest.from), onderwerp: latest.subject || '',
          foutCode: 'SIZE', tijd: Date.now(), bronHost: typeof location !== 'undefined' ? location.hostname : '',
        }, lang);
      }
      setFailure(isSize ? t('Сумарний розмір нових вкладень перевищує безпечний ліміт відповіді.', 'De totale grootte van de nieuwe bijlagen overschrijdt de veilige limiet voor antwoorden.') : t('Відповідь зараз не вдалося надіслати. Текст залишився у редакторі.', 'Het antwoord kon nu niet worden verzonden. De tekst blijft in de editor staan.'));
    }
    setSending(false);
  };

  const hasValidReplyTarget = replyOntvangersAangepast
    ? Boolean(
        (replyTo.trim() && adressenGeldig(replyTo))
        || (replyCc.trim() && adressenGeldig(replyCc))
        || (replyBcc.trim() && adressenGeldig(replyBcc)),
      )
    : Boolean(activeReplyPlan.to);
  const replyRecipientsLabel = !hasValidReplyTarget
    ? t('Немає видимого отримувача (ізольована прихована копія BCC)', 'Geen zichtbare ontvanger (geïsoleerde BCC-kopie)')
    : replyOntvangersAangepast
      ? [replyTo, replyCc ? `Cc: ${replyCc}` : '', replyBcc ? `Bcc: ${replyBcc}` : ''].filter(Boolean).join(' · ')
      : replyMode === 'all'
        ? [activeReplyPlan.to, ...activeReplyPlan.cc].filter(Boolean).join(' · ')
        : activeReplyPlan.to;
  const pasVerenigdConceptToe = (c: VerenigdMailConcept) => {
    laatstBewaardVerenigdSigRef.current = '';
    setActiefVerenigdId(c.id);
    setReplyMode(c.doel === 'allen' ? 'all' : 'sender');
    setReplyTo(c.to || '');
    setReplyCc(c.cc || '');
    setReplyBcc(c.bcc || '');
    setReplyOntvangersAangepast(Boolean(c.ontvangerAangepast || c.to || c.cc || c.bcc));
    setReply(c.html || '');
    setReplyIngeklapt(false);
    if (c.bijlagen.length > 0) {
      const omgezet = c.bijlagen
        .map((b) => {
          if (b.blob instanceof Blob) {
            return { id: b.id, filename: b.filename, contentType: b.contentType, blob: b.blob };
          }
          try {
            const raw = atob(b.data);
            const bytes = new Uint8Array(raw.length);
            for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
            return { id: b.id, filename: b.filename, contentType: b.contentType, blob: new Blob([bytes], { type: b.contentType }) };
          } catch {
            return null;
          }
        })
        .filter((x): x is MailDraftAttachment => Boolean(x));
      if (omgezet.length) onDraftAttachments(omgezet);
    }
    window.requestAnimationFrame(() => composeEditorRef.current?.focus());
  };

  const replyTargetName = replyTargetMessage
    ? splitsAfzender(replyTargetMessage.from).naam || address(replyTargetMessage.replyTo || replyTargetMessage.from)
    : '';

  return (
    <section ref={threadRootRef} className='mail-thread-content' data-scroll-verborgen={leesVenster?.scrollVerborgen ? 'ja' : undefined}>
      <header className='mail-thread-toolbar'>
        <div>
          <strong id='google-mail-subject'>
            {effectiveTranslationActive && latest?.id === translationMessageId && translationResult?.translations.subject
              ? translationResult.translations.subject
              : latest?.subject || t('Гілка листування', 'Gesprek')}
          </strong>
          {effectiveTranslationActive && latest?.id === translationMessageId && translationResult?.translations.subject && translationResult.translations.subject !== latest?.subject ? (
            <small className='mail-thread-onderwerp-origineel' data-onderwerp-origineel>{t('Оригінал', 'Origineel')}: {latest?.subject}</small>
          ) : null}
          <small>{threadCountLabel(lang, thread.length)}</small>
          {hasBccIsolation && (
            <small className='mail-thread-bcc-badge'>
              <ShieldCheck aria-hidden='true' />
              <span>{t('Ізольована гілка (BCC): листи й відповіді відокремлені від інших отримувачів.', 'Geïsoleerde BCC-tak: berichten en antwoorden zijn gescheiden van andere ontvangers.')}</span>
            </small>
          )}
          {briefLabels.length>0&&<span className='mail-thread-labels' role='list' aria-label={t('Мітки','Labels')}>
              {briefLabels.slice(0,6).map((item) => (
                <span key={item.id} role='listitem' className='mail-thread-label' title={item.naam} style={item.kleur?{'--label-kleur':item.kleur} as CSSProperties:undefined}>
                  <span className='mail-thread-label-naam'>{item.naam}</span>
                </span>
              ))}
              {briefLabels.length > 6 && (
                <span role='listitem' className='mail-thread-label mail-thread-label-meer' title={briefLabels.slice(6).map((item) => item.naam).join(', ')}>
                  <span className='mail-thread-label-naam'>+{briefLabels.length-6}</span>
                </span>
              )}
            </span>}
          {watNodig?.antwoordNodig && watNodig.antwoordNodig.bron && (
            <span className='mail-thread-ai-chips'>
              <button
                type='button'
                className='mail-thread-ai-chip'
                data-antwoord-nodig
                data-opbouw={watNodig.opbouw}
                title={`${watNodig.opbouw === 'model' ? t('ШІ', 'AI') : t('Простий розбір', 'Eenvoudige ontleding')} · ${bronLabel(lang, watNodig.antwoordNodig.bron)}: ${watNodig.antwoordNodig.citaat}`}
                onClick={()=>setBronOpen(watNodig.antwoordNodig)}
              >
                {watNodig.opbouw === 'model' ? <Sparkles aria-hidden='true' /> : <MessageCircleQuestion aria-hidden='true' />}
                {t('Потребує відповіді','Wacht op uw antwoord')}
              </button>
            </span>
          )}
        </div>
        {thread.length > 1 && (
          <button type='button' className='mail-thread-toggle-all' aria-expanded={allExpanded} onClick={toggleAll}>
            {allExpanded ? <ChevronUp /> : <ChevronDown />}
            <span>{allExpanded ? t('Згорнути всі', 'Alles invouwen') : t('Розгорнути всі', 'Alles uitvouwen')}</span>
          </button>
        )}
      </header>

      {bovenInhoud}

      {latest && (
        <WatNodigBlok lang={lang} context={context} accountId={accountId} threadId={latest.threadId || latest.id}
          subject={latest.subject || ''} brieven={wnBrieven} mijnAdressen={mijnAdressen} kopHost={kopSlot}
          onUitkomst={setWatNodig} onBron={(p) => setBronOpen(p)} onConcept={maakConcept}
          onTaak={(v) => onTaak?.(v)} onAgenda={(v) => onAfspraak?.(v)}
        />
      )}

      {bronOpen && latest && (() => {
        const b = bronOpen.bron ? thread[bronOpen.bron.brief - 1] : undefined;
        const tekst = b && bronOpen.bron ? alineasVan(b.plainText || b.snippet || '')[bronOpen.bron.nr - 1] || '' : '';
        return (
          <BronBlad lang={lang} context={context} accountId={accountId} berichtId={b?.id || latest.id} punt={bronOpen}
            alinea={b && bronOpen.bron && tekst ? { tekst, brief: bronOpen.bron.brief, nr: bronOpen.bron.nr, van: splitsAfzender(b.from).naam || b.from, wanneer: b.receivedAt } : null}
            opbouw={watNodig?.opbouw || 'eenvoudig'} agentNaam={watNodig?.agentNaam || ''} agentId={aiStaat.agent?.id || ''}
            onSluit={() => setBronOpen(null)} onToon={() => toonBron(bronOpen)}
            onWeg={() => { zetPuntWeg(latest.threadId || latest.id, bronOpen); setBronOpen(null); }}
          />
        );
      })()}

      {translationMessage && (
        <AiVertalingBalk context={context} accountId={accountId} messageId={translationMessage.id} threadId={translationMessage.threadId}
          subject={translationMessage.subject || ''} from={translationMessage.from}
          to={translationMessage.to ? [translationMessage.to] : []} cc={translationMessage.cc ? [translationMessage.cc] : []}
          receivedAt={translationMessage.receivedAt} bodyText={translationMessage.plainText || translationMessage.snippet || ''}
          segments={translationSegments}
          attachments={translationMessage.attachments.map((a) => ({ filename: a.filename, contentType: a.contentType, sizeBytes: a.sizeBytes }))}
          threadMessages={thread.map((m) => ({ id: m.id, from: m.from, subject: m.subject, receivedAt: m.receivedAt, plainText: m.plainText || m.snippet || '' }))}
          translationActive={effectiveTranslationActive}
          onToggleTranslationActive={(nextActive) => { setLocalTranslationActive(nextActive); if (!nextActive) onTranslationFailure(); }}
          onTranslationsReady={(translations, detectedSource, meta) => setTranslationResult({ detectedSource, translations, motorNaam: meta?.motorNaam || '', doelTaal: meta?.doelTaal || '', onvertaald: meta?.onvertaald || 0 })}
          weergave={translationWeergave} onWeergave={(w) => setTranslationWeergave(normaliseerVertaalWeergave(w))}
          onOpenRelatedMessage={(cit) => {
            if (thread.some((m) => m.id === cit.messageId)) {
              setExpanded((curr) => new Set(curr).add(cit.messageId));
              window.requestAnimationFrame(() => {
                threadRootRef.current?.querySelector<HTMLElement>(`[data-mail-thread-message-id="${cit.messageId}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
              });
            } else {
              window.dispatchEvent(new CustomEvent('mail:open-related-message', { detail: cit }));
            }
          }}
        />
      )}

      <div className='mail-thread-stack'>
        {eerdereRij > 0 && (
          <EerdereBrieven lang={lang}
            brieven={thread.slice(0, eerdereRij)}
            regels={regels}
            onOpen={() => {
              setEerderOpen(true);
              window.requestAnimationFrame(() => threadRootRef.current?.querySelector<HTMLElement>('.mail-thread-stack>.mail-thread-message .mail-thread-message-toggle-hit')?.focus({ preventScroll: true }));
            }}
          />
        )}

        {thread.map((message, index) => {
          if (eerdereRij > 0 && index < eerdereRij) return null;
          const open = expanded.has(message.id);
          const isUnread = message.labelIds.includes('UNREAD');
          const kleur = contactKleur(regels, message.from);
          const ontv = ontvangers(message, mijnAdressen);
          const last = index === thread.length - 1;
          const metadata = message.details;
          const showSubject = Boolean(message.subject && comparableSubject(message.subject) !== comparableSubject(latest?.subject || ''));
          const translatedMessageSubject = effectiveTranslationActive && message.id === translationMessageId && translationResult?.translations.subject ? translationResult.translations.subject : message.subject;
          const searchAttachmentMessage = attachmentSearchTypes.length > 0 && message.attachments.some((item) => attachmentMatchesSearch(item, attachmentSearchTypes));
          const collapsedSnippet = herstelAanhefUittreksel(message.snippet || message.plainText || '') || message.subject || t('Без тексту', 'Geen tekst');

          return (
            <div key={message.id} className='mail-thread-card-slot'>
              {sessionFirstUnreadId && message.id === sessionFirstUnreadId && (
                <div ref={unreadDividerRef} className='mail-thread-unread-divider' role='separator' aria-label={t('Нові повідомлення', 'Nieuwe berichten')}>
                  <span>{t('Нові повідомлення', 'Nieuwe berichten')}</span>
                </div>
              )}
              <article
                ref={(node) => { if (node && message.id === sessionFirstUnreadId) firstUnreadCardRef.current = node; }}
                data-mail-thread-message-id={message.id}
                data-unread={isUnread ? 'ja' : undefined}
                data-bcc-context={message.bccIsolatedContext ? 'ja' : undefined}
                data-afz-kleur={kleur?'ja':undefined}
                style={kleur ? ({ '--afz-kleur': kleur } as CSSProperties) : undefined}
                data-vergelijk={message.id === translationMessageId && vergelijk ? 'ja' : undefined}
                className={`mail-thread-message${open ? ' expanded' : ''}${last ? ' latest' : ''}${isUnread ? ' unread' : ''}${searchAttachmentMessage ? ' search-attachment-hit' : ''}`}
                onClick={() => { if (!open) toggle(message.id); }}
              >
                <div className={`mail-thread-message-head${open && showSubject ? ' has-message-subject' : ''}`}>
                  <button
                    type='button'
                    className='mail-thread-message-toggle-hit'
                    aria-expanded={open}
                    aria-label={t(open ? 'Згорнути повідомлення' : 'Розгорнути повідомлення', open ? 'Bericht invouwen' : 'Bericht uitvouwen')}
                    onClick={(event) => { event.stopPropagation(); toggle(message.id); }}
                  />
                  <span className='mail-thread-avatar' aria-hidden='true'><AfzenderFoto adres={adresVan(message.from)} naam={splitsAfzender(message.from).naam} maat={open ? 36 : 32} /></span>
                  <span className='mail-thread-message-main'>
                    <strong>{splitsAfzender(message.from).naam||t('Невідомий відправник','Onbekende afzender')}</strong>
                    {message.from && <AfzenderBadge lang={lang} from={message.from} messageId={message.id} accountId={accountId || ''} plek='lezer' berichtAuth={metadata?.authentication} />}
                    {splitsAfzender(message.from).adres && <small className='mail-thread-message-adres'>{splitsAfzender(message.from).adres}</small>}
                    {(ontv.aan.length > 0 || ontv.cc.length > 0 || ontv.bcc.length > 0) && (
                      <small className='mail-thread-ontvangers'>
                        {ontv.aan.length > 0 && <>{t('кому', 'aan')}: {ontvangerLijst(ontv.aan,lang,regels)}</>}
                        {ontv.aan.length > 0 && ontv.cc.length > 0 ? ' · ' : ''}
                        {ontv.cc.length > 0 && <>{t('копія', 'cc')}: {ontvangerLijst(ontv.cc, lang, regels)}</>}
                        {(ontv.aan.length > 0 || ontv.cc.length > 0) && ontv.bcc.length > 0 ? ' · ' : ''}
                        {ontv.bcc.length > 0 && <>{t('приховано', 'bcc')}: {ontvangerLijst(ontv.bcc, lang, regels)}</>}
                      </small>
                    )}
                    <span className='mail-thread-message-meta'>
                      <small className='mail-thread-message-time'>
                        {new Date(message.receivedAt).toLocaleString(lang === 'uk' ? 'uk-UA' : 'nl-BE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                      </small>
                      <button
                        type='button'
                        className='mail-thread-message-antwoord'
                        aria-label={t('Відповісти відправнику', 'De afzender beantwoorden')}
                        title={t('Відповісти', 'Beantwoorden')}
                        onClick={(event) => { event.stopPropagation(); startReply('sender', message.id); }}
                      >
                        <Reply />
                      </button>
                      {open && taalStrookMogelijk(message.id) && taalStaat(message).verborgen && (
                        <StrookTerugKnop lang={lang} strook='taal' regel={taalStaat(message).regel} onTerug={() => toonStrookWeer(message.id, 'taal')} />
                      )}
                      {open && (stroken.beelden.get(message.id) || 0) > 0 && beeldenStaat(message).verborgen && (
                        <StrookTerugKnop lang={lang} strook='beelden' regel={beeldenStaat(message).regel} aantal={stroken.beelden.get(message.id) || 0} onTerug={() => toonStrookWeer(message.id, 'beelden')} />
                      )}
                      <button
                        type='button'
                        ref={(node) => { if (node) detailsButtonRefs.current.set(message.id, node); else detailsButtonRefs.current.delete(message.id); }}
                        className='mail-thread-message-details-trigger'
                        aria-haspopup='dialog'
                        aria-expanded={detailsPopover === message.id}
                        aria-controls='mail-thread-message-details-popover'
                        aria-label={t('Деталі листа: адреси, доставка та перевірки провайдера', 'Berichtdetails: adressen, bezorging en providercontroles')}
                        title={t('Адреси, доставка та перевірки провайдера', 'Adressen, bezorging en providercontroles')}
                        onClick={(event) => { event.stopPropagation(); openDetails(message.id, event.currentTarget); }}
                      >
                        <Info />
                      </button>
                    </span>
                    {!open && (
                      <span className='mail-thread-collapsed-summary'>
                        {isUnread && <i className='mail-thread-unread-dot' aria-label={t('Непрочитаний лист', 'Ongelezen bericht')} />}
                        <small className='mail-thread-collapsed-snippet'>{collapsedSnippet}</small>
                        {message.attachments.length > 0 && (
                          <button
                            type='button'
                            className='mail-bijlage-speld-knop is-mini mail-thread-collapsed-att-pill'
                            data-gesprek-ingeklapt-speld='1'
                            aria-expanded={Boolean(ingeklapteBijlageOpen[message.id])}
                            title={t(`Вкладень: ${message.attachments.length}`, `Bijlagen: ${message.attachments.length}`)}
                            onClick={(event) => {
                              event.stopPropagation();
                              setIngeklapteBijlageOpen((cur) => ({ ...cur, [message.id]: !cur[message.id] }));
                            }}
                          >
                            <Paperclip size={11} aria-hidden='true' />
                            <span>{message.attachments.length}</span>
                          </button>
                        )}
                      </span>
                    )}
                    {!open&&message.attachments.length>0&&<div className='mail-thread-collapsed-attachments' hidden={!ingeklapteBijlageOpen[message.id]} onClick={event=>event.stopPropagation()}><MailAttachmentStrip items={message.attachments} density={density} loadingKey='' cacheScope={cacheAccountId} messageId={message.id} cacheVersion={attachmentCacheVersion} hoverPreview hoverPreviewLang={lang} onHoverPreviewLoad={item=>loadMailAttachmentPreview({context,accountId,cacheAccountId,messageId:message.id,item}).then(r=>{window.dispatchEvent(new CustomEvent('tsv:mail-attachment-preview-ready',{detail:{cacheScope:cacheAccountId,messageId:message.id,attachmentId:item.providerAttachmentId}}));return r})} onOpen={item=>onOpenAttachment(message.id,item,message.attachments)}/></div>}
                  </span>
                  {showSubject && open && <span className='mail-thread-message-subject'>{translatedMessageSubject}</span>}
                  <span className='mail-thread-message-chevron' aria-hidden='true'>{open ? <ChevronUp /> : <ChevronDown />}</span>
                </div>

                {open && (
                  <div
                    ref={(node) => {
                      if (node) unreadBodyNodes.current.set(message.id, node);
                      else unreadBodyNodes.current.delete(message.id);
                    }}
                    data-mail-thread-unread={isUnread ? 'true' : undefined}
                    data-mail-unread-message-id={message.id}
                    className='mail-thread-message-body'
                    onClick={(event) => event.stopPropagation()}
                  >
                    {detailsPopover === message.id && createPortal(
                      <>
                        <div className='mail-thread-message-details-dismiss' onMouseDown={closeDetails} />
                        <section
                          id='mail-thread-message-details-popover'
                          ref={detailsPanelRef}
                          className='mail-thread-message-details-popover'
                          role='dialog'
                          aria-label={t('Деталі листа', 'Berichtdetails')}
                          style={{ left: detailsPosition.left, top: detailsPosition.top, maxHeight: detailsPosition.maxHeight }}
                          onMouseDown={(event) => event.stopPropagation()}
                        >
                          <header>
                            <strong>{t('Деталі листа', 'Berichtdetails')}</strong>
                            <button type='button' aria-label={t('Закрити деталі листа', 'Berichtdetails sluiten')} onClick={closeDetails}><X /></button>
                          </header>
                          <div className='mail-thread-message-details-panel'>
                            <dl>
                              <div>
                                <dt>From</dt>
                                <dd>
                                  <button type='button' className='mail-thread-copy-from' aria-label={t(`Копіювати відправника: ${message.from}`, `Afzender kopiëren: ${message.from}`)} onClick={() => void copyFrom(message)}>
                                    <span>{message.from || t('Не надано', 'Niet verstrekt')}</span>
                                    <Copy aria-hidden='true' />
                                  </button>
                                  {copiedFrom === message.id && <small className='mail-thread-copy-confirm' role='status'>{t('Скопійовано', 'Gekopieerd')}</small>}
                                </dd>
                              </div>
                              <div><dt>To</dt><dd>{message.to || t('Не надано', 'Niet verstrekt')}</dd></div>
                              <div><dt>CC</dt><dd>{message.cc || t('Немає', 'Geen')}</dd></div>
                              {message.bcc ? <div><dt>BCC</dt><dd>{message.bcc}</dd></div> : null}
                              <div><dt>Reply-To</dt><dd>{message.replyTo || t('Не надано', 'Niet verstrekt')}</dd></div>
                              <div><dt>{t('Дата', 'Datum')}</dt><dd>{metadata?.dateHeader || new Date(message.receivedAt).toLocaleString(lang === 'uk' ? 'uk-UA' : 'nl-BE')}</dd></div>
                              <div><dt>{t('Тема', 'Onderwerp')}</dt><dd>{message.subject || t('Без теми', 'Geen onderwerp')}</dd></div>
                              <div><dt>Message-ID</dt><dd>{message.internetMessageId || t('Не надано', 'Niet verstrekt')}</dd></div>
                              <div><dt>Via</dt><dd>{metadata?.via || t('Не надано провайдером', 'Niet door provider verstrekt')}</dd></div>
                              <div><dt>Mailed-by</dt><dd>{metadata?.mailedBy || t('Не надано провайдером', 'Niet door provider verstrekt')}</dd></div>
                              <div><dt>Signed-by</dt><dd>{metadata?.signedBy || (metadata?.signatureDomain ? `${metadata.signatureDomain} · DKIM ${metadata.authentication.dkim || 'not_exposed'}` : t('Не надано провайдером', 'Niet door provider verstrekt'))}</dd></div>
                              <div><dt>SPF / DKIM / DMARC</dt><dd><code>{metadata?.authentication.spf || 'not_exposed'}</code> / <code>{metadata?.authentication.dkim || 'not_exposed'}</code> / <code>{metadata?.authentication.dmarc || 'not_exposed'}</code></dd></div>
                              <div><dt>{t('Відписка', 'Afmelden')}</dt><dd>{metadata?.list.unsubscribeMode ? `${metadata.list.unsubscribeMode}${metadata.list.oneClick ? ' · one-click' : ''}${metadata.list.id ? ` · ${metadata.list.id}` : ''}` : t('Не заявлено в заголовках', 'Niet vermeld in headers')}</dd></div>
                              <div><dt>TLS</dt><dd>{metadata?.transport.status === 'encrypted_observed' ? t('Шифрований транспорт спостережено в Received', 'Versleuteld transport waargenomen in Received') : t('Дані про транспорт не надані; це не доказ відсутності TLS', 'Transportgegevens niet verstrekt; dit bewijst niet dat TLS ontbrak')}</dd></div>
                            </dl>
                            {message.parseWarnings?.length ? <p className='mail-thread-message-details-note'>{t('Зауваження парсера', 'Parseropmerkingen')}: {message.parseWarnings.join(' · ')}</p> : null}
                          </div>
                        </section>
                      </>,
                      document.body,
                    )}
                    {taalStrookMogelijk(message.id) && isNazorg(stroken, message.id, 'taal') && (
                      <StrookNazorg lang={lang} strook='taal' bereik={cacheAccountId} kenmerken={taalKenmerken(message)} onKlaar={() => zetStrookNazorg(message.id, 'taal', false)} />
                    )}
                    {taalStrookMogelijk(message.id) && !taalStaat(message).verborgen && (
                      <VertaalStrook lang={lang} kopHost={message.id === translationMessageId ? kopSlot : null}
                        onSluit={() => sluitStrook(message.id, 'taal', cacheAccountId, taalKenmerken(message), strookRegels)}
                        regelHint={taalStaat(message).getoond && taalStaat(message).regel ? <RegelHint lang={lang} bereik={cacheAccountId} regel={taalStaat(message).regel!} /> : null}
                        modus={vergelijk ? 'vergelijk' : effectiveTranslationActive ? 'vertaling' : 'origineel'}
                        bronTaal={bronTaal} doelTaal={lang} kan={!!aiStaat.agent}
                        bezig={effectiveTranslationActive && !vergelijk && !translationResult}
                        onModus={(m) => {
                          if (m === 'origineel') {
                            setVergelijk(false);
                            if (effectiveTranslationActive) { setLocalTranslationActive(false); onTranslationFailure(); }
                          } else if (m === 'vertaling') {
                            setVergelijk(false); setTranslationWeergave('inline'); setLocalTranslationActive(true);
                          } else setVergelijk(true);
                        }}
                      />
                    )}
                    {message.id === translationMessageId && vergelijk && aiStaat.agent && (
                      <VergelijkTabel lang={lang} context={context} accountId={accountId} agentId={aiStaat.agent.id}
                        berichtId={message.id} tekst={message.plainText || message.snippet || ''}
                        bronTaal={bronTaal} doelTaal={lang} bronnen={bronTelling(index + 1)}
                      />
                    )}
                    <MailMessageBody lang={lang} context={context} accountId={accountId} cacheAccountId={cacheAccountId}
                      messageId={message.id} afzender={message.from} strookSluitbaar
                      kopHost={message.id === translationMessageId ? kopSlot : null}
                      renderBody={message.renderBody}
                      fallbackText={message.plainText || message.snippet || t('Текст листа відсутній.', 'De berichttekst ontbreekt.')}
                      translation={
                        message.id === translationMessageId
                          ? {
                              active: effectiveTranslationActive, values: translationResult?.translations || {},
                              weergave: translationWeergave, bron: translationResult?.detectedSource || '',
                              doel: translationResult?.doelTaal || '', motor: translationResult?.motorNaam || '',
                              onvertaald: translationResult?.onvertaald || 0,
                              onOrigineel: () => { setLocalTranslationActive(false); onTranslationFailure(); },
                            }
                          : undefined
                      }
                      onTranslationSegments={message.id === translationMessageId ? registerTranslationSegments : undefined}
                    />
                    {(() => {
                      const nietIcsBijlagen = message.attachments.filter((item) => !isIcs(item));
                      const msgEenrichting = isEenrichtingsAfzender(message.from, message.replyTo);
                      const speldStandaardOpen = profile.attachmentPresentation !== 'indicator';
                      const bijlagenOpen = uitgeklapteBijlageOverride[message.id] ?? speldStandaardOpen;
                      return nietIcsBijlagen.length > 0 ? (
                        <aside className='google-mail-reader-attachments cards' data-attachment-density={density}>
                          <button
                            type='button'
                            className={`mail-bijlage-speld-knop${bijlagenOpen ? ' is-open' : ''}`}
                            data-gesprek-speld-toggle='1'
                            aria-expanded={bijlagenOpen}
                            onClick={() => setUitgeklapteBijlageOverride((cur) => ({ ...cur, [message.id]: !bijlagenOpen }))}
                          >
                            <Paperclip size={13} aria-hidden='true' />
                            <span>{t(`Вкладення (${nietIcsBijlagen.length})`, `Bijlagen (${nietIcsBijlagen.length})`)}</span>
                          </button>
                          {bijlagenOpen && (
                            <div className='mail-attachment-card-grid'>
                              {nietIcsBijlagen.map((item) => (
                                <MailAttachmentCard lang={lang} key={`${message.id}:${item.providerAttachmentId}`} item={item}
                                  density={density} presentation={profile.attachmentPresentation === 'compact' ? 'compact' : 'preview'}
                                  showName={profile.showAttachmentName} showSize={profile.showAttachmentSize}
                                  context={context} accountId={accountId} cacheAccountId={cacheAccountId} messageId={message.id}
                                  subject={message.subject}
                                  searchMatch={attachmentMatchesSearch(item, attachmentSearchTypes)}
                                  searchMatchLabel={t('Збіг пошуку', 'Zoekresultaat')}
                                  versie={versieVan(versieGroepen,message.id,item.providerAttachmentId)}
                                  onOpen={() => onOpenAttachment(message.id, item, message.attachments)}
                                  onSave={() => onSaveAttachment(message.id, item)}
                                  onDownload={() => onDownloadAttachment(message.id, item)}
                                  onAddToReply={msgEenrichting ? undefined : () => void voegToeAanAntwoord(message.id, item)}
                                  onForward={() => void stuurVkDoor(message.id, item, message.subject)}
                                  onWindow={() => void openVkVenster(message.id, item)}
                                />
                              ))}
                            </div>
                          )}
                        </aside>
                      ) : null;
                    })()}
                    <BriefAfspraken lang={lang} bron={{ context, accountId, cacheAccountId }} message={message} onOpen={(item) => onOpenAttachment(message.id, item, message.attachments)} onAfspraak={onAfspraak} />
                  </div>
                )}
              </article>
            </div>
          );
        })}
      </div>

      {latest && (
        <section
          ref={replyRef}
          className={`mail-thread-reply${replyIngeklapt ? ' ingeklapt' : ''}${replyDropActief ? ' is-bijlage-drop-actief' : ''}`}
          data-reply-mode={replyMode}
          data-reply-ingeklapt={replyIngeklapt ? 'ja' : 'nee'}
          data-reply-eenrichting={eenrichting ? 'ja' : undefined}
          data-reply-target-id={replyTargetMessage?.id || ''}
          onDragOver={(e) => {
            if (!heeftBijlageSleepInDragEvent(e) && !e.dataTransfer?.files?.length) return;
            e.preventDefault();
            e.stopPropagation();
            if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
            if (!replyDropActief) setReplyDropActief(true);
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node) && replyDropActief) {
              setReplyDropActief(false);
            }
          }}
          onDrop={(e) => {
            const pBijlage = leesBijlageSleepGegevens(e.dataTransfer);
            const files = e.dataTransfer?.files;
            if (!pBijlage && (!files || !files.length)) return;
            e.preventDefault();
            e.stopPropagation();
            setReplyDropActief(false);
            zetActieveBijlageSleep(null);
            if (pBijlage) {
              const targetEl = e.target as HTMLElement | null;
              if (targetEl?.closest('[data-reply-doorsturen]')) {
                void stuurMailBijlageDoorAlsNieuwBericht({
                  context,
                  accountId: pBijlage.accountId || accountId,
                  cacheAccountId: pBijlage.cacheAccountId || cacheAccountId,
                  messageId: pBijlage.messageId,
                  item: pBijlage.item,
                  subject: pBijlage.onderwerp || latest.subject,
                  taal: lang,
                });
                return;
              }
              void laadBijlageBlobVeilig({
                context,
                accountId: pBijlage.accountId || accountId,
                cacheAccountId: pBijlage.cacheAccountId || cacheAccountId,
                messageId: pBijlage.messageId,
                item: pBijlage.item,
              }).then((bron) => {
                const nid = `vk-${pBijlage.messageId}-${pBijlage.item.providerAttachmentId}`.slice(0, 120);
                if (!draftAttachments.some((x) => x.id === nid)) {
                  onDraftAttachments([...draftAttachments, { id: nid, filename: bron.filename, contentType: bron.contentType, blob: bron.blob }]);
                }
                setReplyIngeklapt(false);
                window.setTimeout(() => composeEditorRef.current?.focus?.(), 0);
              }).catch(() => undefined);
              return;
            }
            if (files && files.length) {
              upload(files);
              setReplyIngeklapt(false);
            }
          }}
        >
          <header>
            <div>
              <Send />
              <span>
                <strong>
                  {replyMode === 'all' ? t('Відповісти всім', 'Allen beantwoorden') : t('Відповісти', 'Beantwoorden')}
                  {replyTargetName ? ` → ${replyTargetName}` : ''}
                </strong>
                <small>{t('Кому', 'Aan')}: {replyRecipientsLabel}</small>
              </span>
            </div>
            <button type='button' className='mail-reply-inklappen' aria-expanded={!replyIngeklapt} onClick={() => setReplyIngeklapt((v) => !v)} data-reply-inklappen>
              {replyIngeklapt ? <ChevronDown /> : <ChevronUp />}
              <span>{replyIngeklapt ? t('Розгорнути', 'Uitklappen') : t('Згорнути', 'Inklappen')}</span>
            </button>
            <button type='button' aria-pressed={replyMode === 'all'} onClick={() => { setReplyIngeklapt(false); setReplyMode((value) => (value === 'all' ? 'sender' : 'all')); }}>
              <ReplyAll />
              <span>{replyMode === 'all' ? t('Лише відправнику', 'Alleen afzender') : t('Усім', 'Allen')}</span>
            </button>
            <button type='button' data-reply-doorsturen onClick={() => window.dispatchEvent(new CustomEvent('mail:forward-attachment'))}>
              <Forward aria-hidden='true' />
              <span>{t('Переслати', 'Doorsturen')}</span>
            </button>
            {opOpenGroepAntwoordOnderaan && (
              <button
                type='button'
                className='mail-reply-groep-knop'
                data-mail-reply-groep-knop
                onClick={opOpenGroepAntwoordOnderaan}
                title={primaireGroepNaam ? `${t('Відповісти групі', 'Groep beantwoorden')}: ${primaireGroepNaam}` : t('Відповісти цій групі', 'Deze groep beantwoorden')}
              >
                <ReplyAll aria-hidden='true' />
                <span>{t('Відповісти цій групі', 'Groep beantwoorden')}</span>
              </button>
            )}
            {!replyIngeklapt && Boolean(antwoordPlatteTekst(reply)) && (
              <>
                <button
                  type='button'
                  className='mail-reply-parkeer-knop'
                  data-concept-parkeer-en-nieuw='1'
                  onClick={parkeerEnStartNieuwAntwoord}
                >
                  <span>{t('Нова відповідь (зберегти чернетку)', 'Nieuw antwoord (concept bewaren)')}</span>
                </button>
                <button
                  type='button'
                  className='mail-reply-nieuw-los-knop'
                  data-concept-nieuw-los='1'
                  onClick={() => openOpstelMetVooraf({ to: replyTo })}
                >
                  <span>{t('Новий окремий лист', 'Nieuw los bericht')}</span>
                </button>
              </>
            )}
          </header>

          {geparkeerdeConcepten.length > 0 && (
            <div className='mail-geparkeerde-concepten-strook' data-geparkeerde-concepten='1'>
              {geparkeerdeConcepten.map((item) => (
                <span key={item.localId} className='mail-geparkeerd-concept-pil'>
                  <strong>{t('Чернетка', 'Concept')}:</strong>
                  <span>{item.plainText.slice(0, 64)}</span>
                  <button
                    type='button'
                    data-herstel-geparkeerd={item.localId}
                    onClick={() => herstelGeparkeerdConcept(item)}
                  >
                    {t('Відновити чернетку', 'Concept herstellen')}
                  </button>
                  <button
                    type='button'
                    aria-label={t('Видалити чернетку', 'Concept verwijderen')}
                    data-wis-geparkeerd={item.localId}
                    onClick={() => verwijderGeparkeerdConcept(item.localId)}
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          )}

          {!replyIngeklapt && (
            <MailVerenigdeOpstelBalk
              taal={lang}
              compact
              actiefConceptId={actiefVerenigdId}
              contextLabel={
                replyMode === 'all'
                  ? t('Відповідь усім у гілці', 'Allen in gesprek beantwoorden')
                  : `${t('Відповідь', 'Antwoord')}${replyTargetName ? ` → ${replyTargetName}` : ''}`
              }
              heeftInhoud={Boolean(
                replyOntvangersAangepast
                || replyCc.trim()
                || replyBcc.trim()
                || antwoordPlatteTekst(reply)
                || draftAttachments.length > 0,
              )}
              onKiesConcept={pasVerenigdConceptToe}
              onSamengevoegd={pasVerenigdConceptToe}
              onNieuwConcept={() => {
                if (latest && draadConceptSleutel) {
                  mailVerenigdConceptBeheer.startNieuwParallelConcept({
                    sleutel: `parallel:gesprek:${latest.threadId || latest.id}:${Date.now()}`,
                    titel: t('Нова відповідь', 'Nieuw antwoord'),
                    bronSoort: 'draad',
                    accountId,
                  });
                }
                laatstBewaardVerenigdSigRef.current = '';
                setActiefVerenigdId(normaliseerConceptLokaalId());
                setReply('');
                setReplyOntvangersAangepast(false);
                setReplyIngeklapt(false);
                window.requestAnimationFrame(() => composeEditorRef.current?.focus());
              }}
              onOpenInVenster={() =>
                openOpstelMetVooraf({
                  conceptId: actiefVerenigdId,
                  to: replyTo,
                  cc: replyCc,
                  bcc: replyBcc,
                  onderwerp: normaliseerAntwoordOnderwerp(replyTargetMessage?.subject || latest.subject || '', true),
                  html: composeEditorRef.current?.getHtml() || reply,
                })
              }
              onWisHuidig={() => {
                if (actiefVerenigdId) mailVerenigdConceptBeheer.wisConcept(actiefVerenigdId);
                laatstBewaardVerenigdSigRef.current = '';
                setActiefVerenigdId(normaliseerConceptLokaalId());
                setReply('');
                setReplyCc('');
                setReplyBcc('');
                setReplyOntvangersAangepast(false);
                onDraftAttachments([]);
                vergeetAntwoord(context as never, accountId, latest.threadId);
              }}
            />
          )}

          {!replyIngeklapt && (
            <div className='mail-thread-reply-ontvangers' style={{ padding: '6px 0' }}>
              <MailOntvangerChipsBalk
                taal={lang}
                compact
                disabled={sending}
                to={replyTo}
                cc={replyCc}
                bcc={replyBcc}
                onChange={({ to: nTo, cc: nCc, bcc: nBcc }) => {
                  setReplyOntvangersAangepast(true);
                  setReplyTo(nTo);
                  setReplyCc(nCc);
                  setReplyBcc(nBcc);
                }}
              />
            </div>
          )}

          {!replyIngeklapt && !hasValidReplyTarget && (
            <p className='mail-reply-eenrichting-waarschuwing' role='note'>
              {t(
                'Цей лист надіслано лише через приховану копію (BCC) без видимих отримувачів. Щоб уникнути змішування або відповіді самому собі, відповідь у корені розсилки вимкнено — відповідайте в ізольованій гілці конкретного учасника.',
                'Dit bericht is alleen via BCC verzonden zonder zichtbare ontvangers. Om vermenging of antwoorden aan uzelf te voorkomen, is antwoorden op de verzendwortel uitgeschakeld — antwoord binnen de geïsoleerde reeks van een specifieke deelnemer.',
              )}
            </p>
          )}
          {!replyIngeklapt && eenrichting && (
            <p className='mail-reply-eenrichting-waarschuwing' role='note'>
              {t('Це автоматична адреса для сповіщень — відправник може не прочитати відповідь.', 'Dit is een automatisch meldingsadres — mogelijk leest de afzender uw antwoord niet.')}
            </p>
          )}
          {!replyIngeklapt && ((watNodig?.hints || []).length > 0 || (watNodig?.punten || []).some((x) => x.soort === 'vraag' && x.bron)) && (
            <div className='mail-reply-hints'>
              {(watNodig?.hints || []).map((h) => (
                <button key={h} type='button' className='mail-reply-hint' data-opbouw='model' title={t(`Підказка ШІ — вставити у відповідь: ${h}`, `Suggestie van AI — in het antwoord zetten: ${h}`)} onClick={() => voegToe(`<p>${escHtml(h)}</p>`)}>
                  <Sparkles aria-hidden='true' />{h}
                </button>
              ))}
              {!(watNodig?.hints || []).length && (watNodig?.punten || []).filter((x) => x.soort === 'vraag' && x.bron).slice(0, 2).map((x) => (
                <button key={x.id} type='button' className='mail-reply-hint' data-opbouw='eenvoudig' title={t(`Процитувати питання у відповіді: ${x.citaat}`, `De vraag in het antwoord citeren: ${x.citaat}`)} onClick={() => voegToe(`<blockquote>${escHtml(x.citaat)}</blockquote><p><br></p>`)}>
                  <Quote aria-hidden='true' />{t('Відповісти на', 'Antwoorden op')} {bronLabel(lang, x.bron!)}
                </button>
              ))}
            </div>
          )}

          <MailReaderAi vorm='antwoord' lang={lang} context={context as never}
            messages={thread.map((item) => ({ from: item.from, receivedAt: item.receivedAt, plainText: item.plainText || '' }))}
            onUseReply={html=>{setReply(html);startReply('all')}}
            startSignaal={aiConcept}
          />

          {replyIngeklapt && (
            <div className='mail-concept-balk' data-concept-balk>
              {String(reply || '').replace(/<[^>]*>/g, ' ').trim() ? (
                <>
                  <span>
                    <strong>{t('Чернетка відповіді', 'Concept-antwoord')}</strong>
                    <small>{String(reply || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 140)}</small>
                    <em>{t('збережено — також у «Чернетках» і на інших пристроях', 'bewaard — ook in «Concepten» en op andere apparaten')}</em>
                  </span>
                  <button type='button' onClick={() => setReplyIngeklapt(false)}>{t('Продовжити', 'Verdergaan')}</button>
                  <button type='button' data-concept-parkeer-en-nieuw='1' onClick={parkeerEnStartNieuwAntwoord}>{t('Нова відповідь (чернетку в «Чернетки»)', 'Nieuw antwoord (concept bewaren)')}</button>
                  <button type='button' data-concept-nieuw-los='1' onClick={() => openOpstelMetVooraf({ to: replyTo })}>{t('Новий лист', 'Nieuw bericht')}</button>
                  {opOpenGroepAntwoordOnderaan && (
                    <button
                      type='button'
                      className='mail-reply-groep-knop'
                      data-mail-reply-groep-knop
                      onClick={opOpenGroepAntwoordOnderaan}
                    >
                      <ReplyAll aria-hidden='true' />
                      <span>{t('Відповісти цій групі', 'Groep beantwoorden')}</span>
                    </button>
                  )}
                  <button type='button' className='mail-concept-weg' onClick={() => { setReply(''); vergeetAntwoord(context as never, accountId, latest.threadId); }}>{t('Видалити чернетку', 'Concept verwijderen')}</button>
                </>
              ) : (
                <>
                  <button type='button' onClick={() => setReplyIngeklapt(false)}>{t('Написати відповідь', 'Antwoord schrijven')}</button>
                  {opOpenGroepAntwoordOnderaan && (
                    <button
                      type='button'
                      className='mail-reply-groep-knop'
                      data-mail-reply-groep-knop
                      onClick={opOpenGroepAntwoordOnderaan}
                    >
                      <ReplyAll aria-hidden='true' />
                      <span>{t('Відповісти цій групі', 'Groep beantwoorden')}</span>
                    </button>
                  )}
                </>
              )}
            </div>
          )}

          <MailComposeEditor ref={composeEditorRef} lang={lang} value={reply} onChange={setReply} placeholder={t('Напишіть відповідь…', 'Schrijf een antwoord…')} onRequestImage={() => imageInputRef.current?.click()} />
          <input
            ref={imageInputRef} type='file' accept='image/*' hidden
            onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void insertInlineImage(file); }}
          />
          {draftAttachments.length > 0 && (
            <div className='mail-thread-drafts'>
              {draftAttachments.map((item) => (
                <span key={item.id}><Paperclip /><b>{item.filename}</b><button onClick={() => onDraftAttachments(draftAttachments.filter((value) => value.id !== item.id))}><X /></button></span>
              ))}
            </div>
          )}
          <footer ref={footerRef} style={{ paddingBottom: footerPad }}>
            <MailInvoerHulpen lang={lang} context={context} onInsert={insertReplyText} onBackspace={backspaceReply} />
            <label><Upload /><span>{t('Додати файл', 'Bestand toevoegen')}</span><input type='file' multiple onChange={(event) => upload(event.target.files)} /></label>
            <button className='primary' disabled={sending || !hasValidReplyTarget || (!reply.trim() && !draftAttachments.length)} onClick={() => void send()}>
              <Send />{sending ? t('Надсилаємо…', 'Verzenden…') : t('Надіслати', 'Verzenden')}
            </button>
          </footer>
          {failure && <p className='mail-thread-error'>{failure}</p>}
        </section>
      )}
      {onderGroepAntwoord}
    </section>
  );
}

function ontvangerLijst(lijst: Array<{ naam: string; adres: string; ik: boolean }>, lang: 'uk' | 'nl', regels: Array<{ email: string; color: string }>): ReactNode {
  const t = (uk: string, nl: string) => (lang === 'uk' ? uk : nl);
  const toon = lijst.slice(0, 3);
  return (
    <>
      {toon.map((x, i) => {
        const kl = x.ik ? '' : contactKleur(regels, x.adres);
        return (
          <span key={`${x.adres}:${i}`} className='mail-thread-ontvanger' title={x.adres}>
            {i > 0 ? ', ' : ''}
            {kl && <i className='mail-thread-ontvanger-kleur' style={{ '--afz-kleur': kl } as CSSProperties} aria-hidden='true' />}
            {x.ik ? t('мені', 'mij') : x.naam || x.adres}
          </span>
        );
      })}
      {lijst.length > 3 ? ` +${lijst.length - 3}` : ''}
    </>
  );
}

const ukEerder = (n: number) => {
  const m10 = n % 10, m100 = n % 100;
  return m10 === 1 && m100 !== 11 ? 'попередній лист' : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? 'попередні листи' : 'попередніх листів';
};

function EerdereBrieven({ lang, brieven, regels, onOpen }: { lang: 'uk' | 'nl'; brieven: MailThreadMessage[]; regels: Array<{ email: string; color: string }>; onOpen: () => void }) {
  const taal = lang === 'uk' ? 'uk-UA' : 'nl-BE';
  const n = brieven.length;
  const namen = [...new Map(brieven.map((b) => [adresVan(b.from) || b.from, splitsAfzender(b.from).naam || adresVan(b.from) || b.from])).values()];
  const tijden = brieven.map((b) => b.receivedAt).filter((x) => x > 0);
  const dag = (ms: number) => new Date(ms).toLocaleDateString(taal, { day: 'numeric', month: 'short' });
  const periode = tijden.length ? (dag(Math.min(...tijden)) === dag(Math.max(...tijden)) ? dag(Math.min(...tijden)) : `${dag(Math.min(...tijden))} – ${dag(Math.max(...tijden))}`) : '';
  const fotos = [...new Map(brieven.map((b) => [adresVan(b.from) || b.from, b])).values()].slice(0, 3);
  return (
    <button type='button' className='mail-thread-eerdere' aria-expanded={false} onClick={onOpen}>
      <span className='mail-thread-eerdere-fotos' aria-hidden='true'>
        {fotos.map((b) => {
          const kl = contactKleur(regels, b.from);
          return (
            <span key={b.id} style={kl ? ({ '--afz-kleur': kl } as CSSProperties) : undefined} data-afz-kleur={kl ? 'ja' : undefined}>
              <AfzenderFoto adres={adresVan(b.from)} naam={splitsAfzender(b.from).naam} maat={26} />
            </span>
          );
        })}
      </span>
      <span className='mail-thread-eerdere-tekst'>
        <strong>{lang === 'uk' ? `${n} ${ukEerder(n)}` : `${n} eerdere berichten`}</strong>
        <small>{namen.slice(0, 3).join(', ')}{namen.length > 3 ? ` +${namen.length - 3}` : ''}{periode ? ` · ${periode}` : ''}</small>
      </span>
      <ChevronDown aria-hidden='true' />
    </button>
  );
}

function BriefAfspraken({
  lang, bron, message, onOpen, onAfspraak,
}: {
  lang: 'uk' | 'nl';
  bron: { context: Record<string, string>; accountId: string; cacheAccountId: string };
  message: MailThreadMessage;
  onOpen: (item: MailAttachment) => void;
  onAfspraak?: (voorstel: { titel: string; start: number; einde: number; plaats: string; beschrijving: string }) => void;
}) {
  const t = (uk: string, nl: string) => (lang === 'uk' ? uk : nl);
  const brieven = useMemo(() => [message], [message]);
  const ics = useIcsGebeurtenissen(bron, brieven, true);
  const [uitgeklapt, setUitgeklapt] = useState<Record<string, boolean>>({});
  if (!ics.items.length) return null;
  return (
    <div className='mail-thread-afspraken'>
      {ics.items.map((g) => {
        const sleutel = `${g.providerAttachmentId}:${g.start}`;
        const openTitel = Boolean(uitgeklapt[sleutel]);
        const langTitel = (g.titel || '').length > 76;
        const bijlage = message.attachments.find((a) => a.providerAttachmentId === g.providerAttachmentId);
        return (
          <article key={sleutel} className='mail-thread-afspraak' data-toekomst={g.start > Date.now() ? 'ja' : undefined}>
            <CalendarDays aria-hidden='true' />
            <span className='mail-thread-afspraak-tekst'>
              <strong className='mail-afspraak-titel' data-uitgeklapt={openTitel ? 'ja' : undefined}>{g.titel}</strong>
              {langTitel && (
                <button type='button' className='mail-afspraak-meer-knop' data-afspraak-meer aria-expanded={openTitel} onClick={() => setUitgeklapt((oud) => ({ ...oud, [sleutel]: !openTitel }))}>
                  {openTitel ? t('Згорнути назву', 'Titel invouwen') : t('Показати повністю', 'Volledig tonen')}
                </button>
              )}
              <small>{afspraakTijd(g, lang)}</small>
              {g.plaats && <small className='mail-afspraak-plaats'><MapPin aria-hidden='true' /><span>{g.plaats}</span></small>}
              {g.organisator && <small>{t('Організатор', 'Organisator')}: {g.organisator}</small>}
            </span>
            <span className='mail-thread-afspraak-knoppen'>
              {onAfspraak && (
                <button type='button' onClick={() => onAfspraak({ titel: g.titel, start: g.start, einde: g.einde, plaats: g.plaats, beschrijving: g.beschrijving })}>
                  <CalendarPlus aria-hidden='true' />{t('У Календар', 'Naar Agenda')}
                </button>
              )}
              {bijlage && (
                <button type='button' onClick={() => onOpen(bijlage)}>
                  <ExternalLink aria-hidden='true' />{t('Відкрити', 'Openen')}
                </button>
              )}
            </span>
          </article>
        );
      })}
    </div>
  );
}
