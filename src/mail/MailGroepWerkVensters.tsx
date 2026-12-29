// Плаваючі незалежні вікна відкритих поштових груп (MAILGROEP-002):
// - 0 сирих input[checkbox]: круглі аватари відправників із кутовим <Merk vorm="rond" />
// - згортання/розгортання вікна по кліку на шапку (.venster-kop) + ПКМ-меню + перетягування вікна за шапку (360ms dwell)
// - згортальні акордеони підгруп + виділена зона «Інші листи без підгрупи» (__zonder__)
// - 3-зонна лінія вставки між листами й підгрупами (27% верх / 46% центр / 27% низ, #mailSleepInvoegLijn)
// - взаємовиключні меню, Undo (Ctrl+Z), Ctrl+A/C/X/V, кошик відповіді (+↩), (i) для відключених каналів.
import { Fragment, lazy, Suspense, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import {
  AppWindow,
  Archive,
  ArrowLeft,
  ArrowRightLeft,
  ArrowUp,
  Bookmark,
  CalendarPlus,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  ClipboardPaste,
  Clock3,
  Copy,
  ExternalLink,
  FileText,
  FolderInput,
  FolderPlus,
  GitMerge,
  GripVertical,
  Inbox,
  Info,
  Layers,
  Mail,
  MailOpen,
  MailPlus,
  Maximize2,
  Minus,
  MoreHorizontal,
  Paperclip,
  Pencil,
  Plus,
  Reply,
  Scissors,
  Search,
  Send,
  Settings2,
  Star,
  Tag,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import Merk from '../merk/Merk';
import AfzenderFoto from '../afzenders/AfzenderFoto';
import MailRowQuickActions from '../MailRijSnelleActies';
import type { MailAttachment, MailAttachmentPreview } from '../MailBijlageVoorbeeld';
import type { MailDateMode, MailDensityProfile } from '../mail-dichtheid-profiel';
import { fluidMailLength } from '../mail-dichtheid-vloeiend';
import MailSnoozeControl from '../MailUitstelBediening';
import { MailSlimmeDatum } from './mail-slimme-datum';
import {
  MailVensterPostActieBalk,
  MailVensterUitgeklaptBericht,
} from './MailVensterBerichtInhoud';
import type { MailBulkAction, MailSelectionCategory } from '../MailSelectieWerkbalk';
import {
  defaultMailRowQuickActionsPreference,
  type MailRowQuickActionProfile,
} from '../MailSnelleInstellingen';
import { api } from '../platform/client';
const MailSelectionToolbar = lazy(() => import('../MailSelectieWerkbalk'));
const MailAttachmentStrip = lazy(() =>
  import('../MailBijlageVoorbeeld').then((m) => ({ default: m.MailAttachmentStrip })),
);
import { Venster } from '../platform/vensters';
import {
  berekenGroepLidmaatschap,
  mailAdressenUitTekst,
  normaliseerOnderwerpKern,
  valideerGroepBoomGeenCyclus,
  type MailGroepDefinitie,
  type MailGroepFilterKnoop,
  type MailGroepMapBron,
  type MailGroepUitsluitingen,
  type MailOndubbeldBericht,
  type MailVastgezetBerichtMeta,
} from '../../shared/mail-groepering';
import {
  avatarKleurVoor,
  korteAfzender,
} from './mail-groep-opmaak';
import { GroepIcoonWeergave } from './mail-groep-icoon-catalogus';
import { bouwGroepInhoudClusters } from './mail-groep-lezer-clusters';
import {
  MailGroepContextMenu,
  MailKanaalInfoPopover,
  type ContextMenuStaat,
  type KanaalPopoverDoel,
} from './mail-groep-contextmenu';
import {
  bepaalRijDropZone,
  formateerBerichtenTekst,
  herstelGroepSnapshotViaApi,
  leesMailGroepApiFout,
  leesMailSleepGegevens,
  maakGroepSnapshot,
  mailGroepenWerkruimteBeheer,
  mailGroepVerzoekContext,
  mailGroepVensterId,
  mailMiniVensterId,
  markeerAvatarGreep,
  schrijfSysteemKlembord,
  startAanraakGroepSleep,
  startAanraakRijHoldSleep,
  startAvatarHoldSleep,
  toonInvoegLijn,
  toonKopSleepDoelPil,
  useMailGroepenWerkruimte,
  verbergInvoegLijn,
  verbergKopSleepDoelPil,
  verzamelClientPlusIndexBerichten,
  vindInvoegSlotOpPunt,
  zetMailSleepGegevens,
  type MailInvoegSlot,
  type MailSleepPayload,
} from './mail-groepen-werkruimte-staat';
import {
  heeftBijlageSleepInDragEvent,
  leesBijlageSleepGegevens,
  stuurMailBijlageNaarVensterOfGroep,
  zetActieveBijlageSleep,
} from './mail-bijlage-acties';
import { bouwPlatteBoom, type MailGroepOverzichtRij } from './MailGroepenBoom';
import MailGroepOnderAntwoordBalk, { type OnderAntwoordSignaal } from './MailGroepOnderAntwoordBalk';
import MailGroepAntwoordMenuKnop, {
  openOpstelDoorsturenBericht,
  openOpstelDoorsturenSectie,
  openOpstelVoorGroep,
  sluitActiefGroepPortaalMenu,
} from './MailGroepAntwoordMenuKnop';
import {
  MailGroepSorteerKiezer,
  MailGroepSubgroepKiezer,
} from './MailGroepWerkbalkKiezers';

type Taal = 'uk' | 'nl';
type FilterModus = 'all' | 'unread' | 'attachments';
type GroepWeergaveSorteer = 'subgroepen' | 'onderwerp_datum' | 'datum' | 'ontvangers_datum' | 'afzenders_datum' | 'az' | 'handmatig' | 'afzender';

type LedenMutatie = {
  soort?: 'berichten' | 'draden' | 'afzenders' | 'onderwerpen';
  waarden: string[];
  berichtenMeta?: Record<string, MailVastgezetBerichtMeta>;
  toevoegenGroepIds?: string[];
  verwijderenGroepIds?: string[];
  verwijderSubgroepenVanOuderId?: string;
  plaatsVoorBerichtId?: string;
  plaatsNaBerichtId?: string;
  uitsluitenBijVerwijderen?: boolean;
  extraAfzenders?: string[];
  extraOnderwerpen?: string[];
};

type GroepFilterTak = Extract<MailGroepFilterKnoop, { soort: 'groep' }>;

type WvBerichtActie =
  | 'archive'
  | 'trash'
  | 'read'
  | 'unread'
  | 'star'
  | 'unstar'
  | 'important'
  | 'unimportant'
  | 'inbox'
  | 'untrash'
  | 'label'
  | 'unlabel';

type Props = {
  taal: Taal;
  beschikbareLabels?: readonly { id: string; naam: string; kleur?: string }[];
  quickActions?: MailRowQuickActionProfile;
  dateMode?: MailDateMode;
  density?: 'minimum' | 'normal' | 'detailed' | 'bulky';
  profile?: MailDensityProfile;
  context?: Record<string, unknown>;
  defaultAccountId?: string;
  attachmentsByMessage?: Readonly<Record<string, MailAttachment[]>>;
  attachmentCacheScope?: (accountId?: string) => string;
  attachmentCacheVersion?: number;
  opWijzigLeden?: (opts: LedenMutatie) => Promise<void> | void;
  opNieuweGroep?: (ouderId?: string | null, vooraf?: MailSleepPayload | null) => void;
  opVoerMapActieUit?: (opts: {
    actie: 'move' | 'label';
    mapSleutel: string;
    mapNaam: string;
    berichtIds: readonly string[];
  }) => Promise<void> | void;
  onBulkBerichtActie?: (
    berichtIds: readonly string[],
    actie: WvBerichtActie,
    targetLabelId?: string,
  ) => Promise<void> | void;
  opMarkeerGelezen?: (berichtIds: readonly string[]) => void;
  opBrugBerichten?: (
    doel: 'taak' | 'afstemming' | 'agenda' | 'notitie',
    berichten: readonly MailOndubbeldBericht[],
  ) => Promise<void> | void;
  opVoorbeeldBericht?: (bericht: MailOndubbeldBericht) => void;
  snoozedUntilPerId?: ReadonlyMap<string, number>;
  opUitstelBerichten?: (bericht: MailOndubbeldBericht, until: number) => Promise<void> | void;
  opOpenBericht?: (bericht: MailOndubbeldBericht) => void;
  opHerverbindKanaal?: (kanaalSleutel: string) => void;
  opOpenAttachment?: (
    messageId: string,
    item: MailAttachment,
    items: MailAttachment[],
    accountId?: string,
  ) => void;
  opSaveAttachment?: (messageId: string, item: MailAttachment, accountId?: string) => void;
  opDownloadAttachment?: (messageId: string, item: MailAttachment, accountId?: string) => void;
  opAttachmentHoverPreview?: (
    messageId: string,
    item: MailAttachment,
    accountId?: string,
  ) => Promise<MailAttachmentPreview | null>;
  opSaveAlleBijlagen?: (messageId: string, items: MailAttachment[], accountId?: string) => void;
  opSaveBericht?: (bericht: MailOndubbeldBericht) => void;
};

function voegUniek(a?: readonly string[], b?: readonly string[]): string[] {
  return [...new Set([...(a || []), ...(b || [])].map((x) => String(x || '').trim()).filter(Boolean))];
}

function voegUniekBerichtenMeta(
  a?: Record<string, MailVastgezetBerichtMeta>,
  b?: Record<string, MailVastgezetBerichtMeta>,
): Record<string, MailVastgezetBerichtMeta> | undefined {
  const samengevoegd: Record<string, MailVastgezetBerichtMeta> = { ...(a || {}), ...(b || {}) };
  return Object.keys(samengevoegd).length ? samengevoegd : undefined;
}

function voegGroepFiltersSamen(
  doel: MailGroepFilterKnoop,
  bron?: MailGroepFilterKnoop | null,
  extraBerichtIds: readonly string[] = [],
  extraMeta?: Record<string, MailVastgezetBerichtMeta>,
): GroepFilterTak {
  const dTak: GroepFilterTak = doel.soort === 'groep'
    ? doel
    : { soort: 'groep', operator: 'EEN_VAN', kinderen: [doel] };
  const bTak: GroepFilterTak | null = bron
    ? (bron.soort === 'groep' ? bron : { soort: 'groep', operator: 'EEN_VAN', kinderen: [bron] })
    : null;
  const berichten = voegUniek([...(dTak.opgenomen?.berichten || []), ...(bTak?.opgenomen?.berichten || [])], extraBerichtIds);
  const draden = voegUniek(dTak.opgenomen?.draden, bTak?.opgenomen?.draden);
  const afzenders = voegUniek(dTak.opgenomen?.afzenders, bTak?.opgenomen?.afzenders);
  const onderwerpen = voegUniek(dTak.opgenomen?.onderwerpen, bTak?.opgenomen?.onderwerpen);
  const meta = voegUniekBerichtenMeta(dTak.opgenomen?.berichtenMeta, voegUniekBerichtenMeta(bTak?.opgenomen?.berichtenMeta, extraMeta));
  const mappen = voegUniek(dTak.mappen, bTak?.mappen) as MailGroepMapBron[];
  const labels = voegUniek(dTak.labels, bTak?.labels);
  const kanalen = voegUniek(dTak.kanalen, bTak?.kanalen);
  const kinderen: MailGroepFilterKnoop[] = [];
  if (dTak.kinderen.length && bTak?.kinderen.length) {
    kinderen.push(
      { soort: 'groep', operator: dTak.operator, kinderen: dTak.kinderen },
      { soort: 'groep', operator: bTak.operator, kinderen: bTak.kinderen },
    );
  } else {
    kinderen.push(...dTak.kinderen, ...(bTak?.kinderen || []));
  }
  const heeftOpgenomen = Boolean(berichten.length || draden.length || afzenders.length || onderwerpen.length || meta);
  return {
    soort: 'groep',
    operator: dTak.kinderen.length && bTak?.kinderen.length ? 'EEN_VAN' : dTak.operator,
    kinderen,
    ...(mappen.length ? { mappen } : {}),
    ...(labels.length ? { labels } : {}),
    ...(kanalen.length ? { kanalen } : {}),
    ...(heeftOpgenomen
      ? {
          opgenomen: {
            ...(berichten.length ? { berichten } : {}),
            ...(draden.length ? { draden } : {}),
            ...(afzenders.length ? { afzenders } : {}),
            ...(onderwerpen.length ? { onderwerpen } : {}),
            ...(meta ? { berichtenMeta: meta } : {}),
          },
        }
      : {}),
  };
}

function voegUitsluitingenSamen(a?: MailGroepUitsluitingen, b?: MailGroepUitsluitingen): MailGroepUitsluitingen {
  return {
    afzenders: voegUniek(a?.afzenders, b?.afzenders),
    draden: voegUniek(a?.draden, b?.draden),
    berichten: voegUniek(a?.berichten, b?.berichten),
  };
}

export default function MailGroepWerkVensters({
  taal,
  beschikbareLabels = [],
  quickActions,
  dateMode = 'auto',
  density = 'normal',
  profile,
  context,
  defaultAccountId = '',
  attachmentsByMessage = {},
  attachmentCacheScope,
  attachmentCacheVersion = 0,
  opWijzigLeden,
  opNieuweGroep,
  opVoerMapActieUit,
  onBulkBerichtActie,
  opMarkeerGelezen,
  opBrugBerichten,
  opVoorbeeldBericht,
  snoozedUntilPerId,
  opUitstelBerichten,
  opOpenBericht,
  opHerverbindKanaal,
  opOpenAttachment,
  opSaveAttachment,
  opDownloadAttachment,
  opAttachmentHoverPreview,
  opSaveAlleBijlagen,
  opSaveBericht,
}: Props) {
  const nl = taal === 'nl';
  const t = (uk: string, n: string) => (nl ? n : uk);

  const staat = useMailGroepenWerkruimte();
  const [filterPerGroep, setFilterPerGroep] = useState<Record<string, FilterModus>>({});
  const [sorteerPerGroep, setSorteerPerGroep] = useState<Record<string, GroepWeergaveSorteer>>({});
  const [subgroepFilterPerGroep, setSubgroepFilterPerGroep] = useState<Record<string, string>>({});
  const [richtingPerGroep, setRichtingPerGroep] = useState<Record<string, 'nieuwste' | 'oudste'>>({});
  const [zoekPerGroep, setZoekPerGroep] = useState<Record<string, string>>({});
  const [sleepOverId, setSleepOverId] = useState('');
  const [sleepOverBerichtId, setSleepOverBerichtId] = useState('');
  const [sleepOverZonderId, setSleepOverZonderId] = useState('');
  const [sleepDockDoel, setSleepDockDoel] = useState('');
  const [selectiePerGroep, setSelectiePerGroep] = useState<Record<string, string[]>>({});
  useEffect(() => {
    const openSet = new Set(staat.openGroepVensterIds);
    setSelectiePerGroep((prev) => {
      const keys = Object.keys(prev);
      if (keys.every((k) => openSet.has(k) || !prev[k]?.length)) return prev;
      const next: Record<string, string[]> = {};
      for (const k of keys) {
        if (openSet.has(k) && prev[k]?.length) next[k] = prev[k];
      }
      return next;
    });
  }, [staat.openGroepVensterIds]);
  const [laatsteKlikPerGroep, setLaatsteKlikPerGroep] = useState<Record<string, string>>({});
  const [foutPerGroep, setFoutPerGroep] = useState<Record<string, string>>({});
  const [undoBusyId, setUndoBusyId] = useState('');
  const [geslotenWvClusters, setGeslotenWvClusters] = useState<Record<string, boolean>>({});
  const [uitgeklapteRijenPerVenster, setUitgeklapteRijenPerVenster] = useState<Record<string, boolean>>({});
  const [wvSpeldBijlagenOpen, setWvSpeldBijlagenOpen] = useState<Record<string, boolean>>({});
  const [wvSpeldLaden, setWvSpeldLaden] = useState<Record<string, boolean>>({});
  const [wvGeladenBijlagen, setWvGeladenBijlagen] = useState<Record<string, MailAttachment[]>>({});
  useEffect(() => {
    setWvSpeldBijlagenOpen({});
  }, [profile?.attachmentPresentation]);
  const wvDichtheidVars = useMemo(() => (
    profile
      ? ({
          '--mail-density-attachment-width': fluidMailLength(profile.attachmentWidth, 'preview'),
          '--mail-density-attachment-preview-height': fluidMailLength(profile.attachmentPreviewHeight, 'preview'),
          '--mail-density-attachment-gap': fluidMailLength(profile.attachmentGap, 'space'),
        } as CSSProperties)
      : undefined
  ), [profile]);
  const wisselWvRijBijlagen = async (
    msg: MailOndubbeldBericht,
    rijSleutel: string,
    huidige: MailAttachment[],
    msgAcc: string,
  ) => {
    const wordtOpen = !wvSpeldBijlagenOpen[rijSleutel];
    setWvSpeldBijlagenOpen((prev) => ({ ...prev, [rijSleutel]: wordtOpen }));
    if (!wordtOpen || huidige.length > 0 || wvSpeldLaden[msg.id]) return;
    if (!msg.accountSleutel.startsWith('google:') || msg.id.startsWith('imap-uid:')) return;
    setWvSpeldLaden((prev) => ({ ...prev, [msg.id]: true }));
    try {
      const resp = await api.post('/api/owner/mail/google-suite/message', {
        ...((context || mailGroepVerzoekContext()) as Record<string, string>),
        accountId: msgAcc,
        messageId: msg.id,
      });
      const atts = Array.isArray(resp.data?.message?.attachments) ? (resp.data.message.attachments as MailAttachment[]) : [];
      if (atts.length > 0) setWvGeladenBijlagen((prev) => ({ ...prev, [msg.id]: atts }));
    } catch {
      // Безпечно: кнопка скріпки покаже локальну підказку без падіння
    } finally {
      setWvSpeldLaden((prev) => ({ ...prev, [msg.id]: false }));
    }
  };
  const [miniZoekOpen, setMiniZoekOpen] = useState<Record<string, boolean>>({});
  const [miniZoekPerId, setMiniZoekPerId] = useState<Record<string, string>>({});
  const [miniAdresInfoSig, setMiniAdresInfoSig] = useState<Record<string, number>>({});
  const [miniPrintSig, setMiniPrintSig] = useState<Record<string, number>>({});
  const [miniEmlSig, setMiniEmlSig] = useState<Record<string, number>>({});
  const [wvZoekOpen, setWvZoekOpen] = useState<Record<string, boolean>>({});
  const [wvZoekPerRow, setWvZoekPerRow] = useState<Record<string, string>>({});
  const [wvAdresInfoSig, setWvAdresInfoSig] = useState<Record<string, number>>({});
  const [wvPrintSig, setWvPrintSig] = useState<Record<string, number>>({});
  const [wvEmlSig, setWvEmlSig] = useState<Record<string, number>>({});
  const [subActiesMenu, setSubActiesMenu] = useState<{
    sg: MailGroepOverzichtRij;
    items: MailOndubbeldBericht[];
    gid: string;
    rect: { left: number; right: number; top: number; bottom: number };
  } | null>(null);
  const subActiesMenuRef = useRef<HTMLDivElement | null>(null);
  const [wvSnoozeSig, setWvSnoozeSig] = useState(0);
  const [wvSnoozeAnchor, setWvSnoozeAnchor] = useState<{ left: number; right: number; top: number; bottom: number } | null>(null);
  const [wvSnoozeDoel, setWvSnoozeDoel] = useState<MailOndubbeldBericht | null>(null);
  const [keuzeNaam, setKeuzeNaam] = useState('');
  const [keuzeUitBron, setKeuzeUitBron] = useState(false);
  const [keuzeBezig, setKeuzeBezig] = useState(false);
  const [keuzeFout, setKeuzeFout] = useState('');
  const [ctxMenu, setCtxMenu] = useState<ContextMenuStaat | null>(null);
  const [kanaalInfo, setKanaalInfo] = useState<KanaalPopoverDoel | null>(null);
  const [kopSleepDoelEl, setKopSleepDoelEl] = useState<HTMLElement | null>(null);
  const [nieuweSubVanGroepId, setNieuweSubVanGroepId] = useState('');
  const [nieuweSubNaam, setNieuweSubNaam] = useState('');
  const [nieuweSubBezig, setNieuweSubBezig] = useState(false);
  const [antwoordSignaalPerGroep, setAntwoordSignaalPerGroep] = useState<Record<string, OnderAntwoordSignaal>>({});
  const [antwoordSignaalPerMini, setAntwoordSignaalPerMini] = useState<Record<string, OnderAntwoordSignaal>>({});
  const [lokaleStatusPerId, setLokaleStatusPerId] = useState<
    Record<
      string,
      {
        unread?: boolean;
        starred?: boolean;
        important?: boolean;
        archived?: boolean;
        trashed?: boolean;
        addedLabels?: string[];
        removedLabels?: string[];
      }
    >
  >({});
  const [wvActieBezig, setWvActieBezig] = useState(false);
  const autoOpenTimerRef = useRef<number | null>(null);
  const autoOpenSleutelRef = useRef('');
  const kopSleepVerplaatsHulpRef = useRef<{ pasNieuwePositieToe: () => void } | null>(null);
  const bijlageAutoOntklapRef = useRef<{ sleutel: string; timer: number } | null>(null);

  const planBijlageAutoOntklap = (sleutel: string, ingeklapt: boolean) => {
    if (!ingeklapt) return;
    if (bijlageAutoOntklapRef.current?.sleutel === sleutel) return;
    if (bijlageAutoOntklapRef.current) {
      window.clearTimeout(bijlageAutoOntklapRef.current.timer);
    }
    const timer = window.setTimeout(() => {
      bijlageAutoOntklapRef.current = null;
      mailGroepenWerkruimteBeheer.zetVensterIngeklapt(sleutel, false);
    }, 450);
    bijlageAutoOntklapRef.current = { sleutel, timer };
  };

  const wisBijlageAutoOntklap = (sleutel?: string) => {
    const cur = bijlageAutoOntklapRef.current;
    if (!cur) return;
    if (sleutel && cur.sleutel !== sleutel) return;
    window.clearTimeout(cur.timer);
    bijlageAutoOntklapRef.current = null;
  };

  const snapshot = staat.overzichtSnapshot;
  const groepen = snapshot?.groepen || [];
  const kanalenLijst = snapshot?.kanalen || [];
  const alleBerichten = useMemo(
    () =>
      verzamelClientPlusIndexBerichten(snapshot).map((b) => {
        const st = lokaleStatusPerId[b.id];
        if (!st) return b;
        const labels = new Set(b.labelIds || []);
        let ongelezen = b.ongelezen;
        let ster = b.ster;
        if (st.unread !== undefined) {
          ongelezen = st.unread;
          if (st.unread) labels.add('UNREAD');
          else labels.delete('UNREAD');
        }
        if (st.starred !== undefined) {
          ster = st.starred;
          if (st.starred) labels.add('STARRED');
          else labels.delete('STARRED');
        }
        if (st.important !== undefined) {
          if (st.important) labels.add('IMPORTANT');
          else labels.delete('IMPORTANT');
        }
        for (const l of st.addedLabels || []) labels.add(l);
        for (const l of st.removedLabels || []) labels.delete(l);
        if (st.archived) labels.delete('INBOX');
        if (st.trashed) {
          labels.delete('INBOX');
          labels.add('TRASH');
        }
        return { ...b, ongelezen, ster, labelIds: [...labels] };
      }),
    [snapshot, lokaleStatusPerId],
  );

  useEffect(() => {
    if (!subActiesMenu) return;
    sluitActiefGroepPortaalMenu();
    mailGroepenWerkruimteBeheer.zetActiefMenu(null);
    const buiten = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (subActiesMenuRef.current?.contains(target)) return;
      if ((target as Element | null)?.closest?.('[data-mail-subgroep-acties-menu]')) return;
      setSubActiesMenu(null);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setSubActiesMenu(null);
      }
    };
    document.addEventListener('pointerdown', buiten, true);
    document.addEventListener('keydown', esc, true);
    return () => {
      document.removeEventListener('pointerdown', buiten, true);
      document.removeEventListener('keydown', esc, true);
    };
  }, [subActiesMenu]);

  const lidmaatschap = useMemo(
    () => (groepen.length ? berekenGroepLidmaatschap(alleBerichten, groepen) : null),
    [alleBerichten, groepen],
  );

  const berichtenPerId = useMemo(
    () => new Map(alleBerichten.map((b) => [b.id, b])),
    [alleBerichten],
  );

  const groepPerId = useMemo(
    () => new Map<string, MailGroepOverzichtRij>(groepen.map((g) => [g.id, g])),
    [groepen],
  );

  useEffect(() => {
    if (!staat.actiefMenuId) return;
    const buiten = (e: PointerEvent) => {
      if (!(e.target as Element | null)?.closest('.mail-wv-menu-wrap')) {
        mailGroepenWerkruimteBeheer.zetActiefMenu(null);
      }
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        mailGroepenWerkruimteBeheer.zetActiefMenu(null);
      }
    };
    document.addEventListener('pointerdown', buiten, true);
    document.addEventListener('keydown', esc, true);
    return () => {
      document.removeEventListener('pointerdown', buiten, true);
      document.removeEventListener('keydown', esc, true);
    };
  }, [staat.actiefMenuId]);

  const directeSubgroepen = (gid: string): MailGroepOverzichtRij[] =>
    groepen
      .filter((g) => g.ouderGroepId === gid)
      .sort((a, b) => a.volgorde - b.volgorde || a.naam.localeCompare(b.naam, nl ? 'nl' : 'uk'));

  const berichtenVoorGroep = (gid: string): MailOndubbeldBericht[] => {
    const g = groepPerId.get(gid);
    const handmatig = g?.filter.soort === 'groep' && Array.isArray(g.filter.handmatigeVolgorde)
      ? g.filter.handmatigeVolgorde
      : [];
    const rang = new Map(handmatig.map((id, i) => [id, i]));
    const matchIds = lidmaatschap?.perGroep.get(gid) || [];
    const items = matchIds
      .map((id) => berichtenPerId.get(id))
      .filter((b): b is MailOndubbeldBericht => Boolean(b && !lokaleStatusPerId[b.id]?.archived && !lokaleStatusPerId[b.id]?.trashed));
    const subCount = directeSubgroepen(gid).length;
    const actiefSorteer = sorteerPerGroep[gid] || (subCount === 0 && rang.size > 0 ? 'handmatig' : 'datum');
    const richting = richtingPerGroep[gid] || 'nieuwste';
    const sortOpDatum = (a: MailOndubbeldBericht, b: MailOndubbeldBericht) =>
      richting === 'oudste'
        ? Number(a.ontvangenOp || 0) - Number(b.ontvangenOp || 0)
        : Number(b.ontvangenOp || 0) - Number(a.ontvangenOp || 0);
    if (actiefSorteer === 'handmatig' && rang.size > 0) {
      return items.sort((a, b) => {
        const ra = rang.has(a.id) ? rang.get(a.id)! : 999999;
        const rb = rang.has(b.id) ? rang.get(b.id)! : 999999;
        if (ra !== rb) return ra - rb;
        return sortOpDatum(a, b);
      });
    }
    if (actiefSorteer === 'az') {
      return items.sort((a, b) => (a.onderwerp || '').localeCompare(b.onderwerp || '', nl ? 'nl' : 'uk'));
    }
    if (actiefSorteer === 'afzenders_datum' || actiefSorteer === 'afzender') {
      return items.sort((a, b) => {
        const c = korteAfzender(a.van).localeCompare(korteAfzender(b.van), nl ? 'nl' : 'uk');
        return c !== 0 ? c : sortOpDatum(a, b);
      });
    }
    return items.sort(sortOpDatum);
  };

  const zichtbareVoorGroep = (gid: string): MailOndubbeldBericht[] => {
    const modus: FilterModus = filterPerGroep[gid] || 'all';
    const zoek = (zoekPerGroep[gid] || '').trim().toLocaleLowerCase();
    const subs = directeSubgroepen(gid);
    const subFilter = subgroepFilterPerGroep[gid] || '';
    let subToegestaan: Set<string> | null = null;
    let inEnigeSub: Set<string> | null = null;
    if (subFilter === '__zonder__') {
      inEnigeSub = new Set<string>();
      for (const s of subs) {
        for (const id of lidmaatschap?.perGroep.get(s.id) || []) inEnigeSub.add(id);
      }
    } else if (subFilter && subs.some((s) => s.id === subFilter)) {
      subToegestaan = new Set<string>(lidmaatschap?.perGroep.get(subFilter) || []);
    }
    return berichtenVoorGroep(gid).filter((b) => {
      if (subToegestaan && !subToegestaan.has(b.id)) return false;
      if (inEnigeSub && inEnigeSub.has(b.id)) return false;
      if (modus === 'unread' && !b.ongelezen) return false;
      if (modus === 'attachments' && !b.heeftBijlage) return false;
      if (zoek) {
        const hay = `${b.onderwerp || ''}\n${b.van || ''}\n${b.accountAdres || ''}`.toLocaleLowerCase();
        if (!hay.includes(zoek)) return false;
      }
      return true;
    });
  };

  const groepPadVan = (gid: string): string => {
    const delen: string[] = [];
    const gezien = new Set<string>();
    let cur: string | null = gid;
    while (cur && !gezien.has(cur)) {
      gezien.add(cur);
      const g = groepPerId.get(cur);
      if (!g) break;
      delen.unshift(g.naam);
      cur = g.ouderGroepId;
    }
    return delen.join(' → ');
  };

  const bewaarGroepUndo = (
    doelGroepId: string,
    snapshotIds: readonly string[],
    beschrijvingUk: string,
    beschrijvingNl: string,
    verwijderGroepIds?: readonly string[],
  ) => {
    const uniek = [...new Set(snapshotIds.filter(Boolean))];
    const herstelGroepen = uniek
      .map((id) => groepPerId.get(id))
      .filter((g): g is MailGroepOverzichtRij => Boolean(g))
      .map(maakGroepSnapshot);
    const wisIds = [...new Set((verwijderGroepIds || []).filter(Boolean))];
    if (!herstelGroepen.length && !wisIds.length) return;
    mailGroepenWerkruimteBeheer.registreerOngedaan({
      doelGroepId,
      beschrijvingUk,
      beschrijvingNl,
      herstelGroepen,
      ...(wisIds.length ? { verwijderGroepIds: wisIds } : {}),
    });
  };

  const voerOngedaanUit = async (itemId?: string) => {
    const item = itemId
      ? [...staat.ongedaanStapel].reverse().find((x) => x.id === itemId) || null
      : staat.ongedaanStapel[staat.ongedaanStapel.length - 1] || null;
    if (!item || undoBusyId) return;
    setUndoBusyId(item.id);
    try {
      mailGroepenWerkruimteBeheer.wisOngedaan(item.id);
      await herstelGroepSnapshotViaApi(item);
    } catch (err) {
      setFoutPerGroep((p) => ({
        ...p,
        [item.doelGroepId]: leesMailGroepApiFout(err, nl, [
          'Не вдалося скасувати останню дію.',
          'Laatste actie ongedaan maken mislukt.',
        ]),
      }));
    } finally {
      setUndoBusyId('');
    }
  };

  const voerMutatieUit = async (mut: LedenMutatie) => {
    if (opWijzigLeden) {
      await opWijzigLeden(mut);
      return;
    }
    const resp = await api.post('/api/owner/mail/groepen/leden', {
      ...mailGroepVerzoekContext(),
      ...mut,
    });
    const d = (resp.data || {}) as { ok?: boolean; groepen?: MailGroepOverzichtRij[] };
    if (d.ok && Array.isArray(d.groepen)) {
      const tellers = new Map(groepen.map((g) => [g.id, { t: g.totaalAantal, o: g.ongelezenAantal }]));
      mailGroepenWerkruimteBeheer.bewerkGroepenOptimistisch(
        d.groepen.map((g) => ({
          ...g,
          totaalAantal: tellers.get(g.id)?.t ?? g.totaalAantal ?? 0,
          ongelezenAantal: tellers.get(g.id)?.o ?? g.ongelezenAantal ?? 0,
        })),
      );
      mailGroepenWerkruimteBeheer.vraagHerlaad();
    }
  };

  const verzamelMetaVoorIds = (ids: readonly string[]): Record<string, MailVastgezetBerichtMeta> => {
    const out: Record<string, MailVastgezetBerichtMeta> = {};
    for (const id of ids) {
      const b = berichtenPerId.get(id);
      if (b) {
        out[id] = {
          onderwerp: b.onderwerp || '',
          van: b.van || '',
          ontvangenOp: b.ontvangenOp,
          merk: b.merk,
          accountAdres: b.accountAdres,
        };
      }
    }
    return out;
  };

  const verplaatsOfKopieerBerichten = async (opts: {
    berichtIds: readonly string[];
    berichtenMeta?: Record<string, MailVastgezetBerichtMeta>;
    doelGroepId: string;
    bronGroepId?: string;
    verplaatsen: boolean;
    verwijderSubgroepenVanOuderId?: string;
    plaatsVoorBerichtId?: string;
    plaatsNaBerichtId?: string;
    extraAfzenders?: readonly string[];
    extraOnderwerpen?: readonly string[];
  }) => {
    const waarden = [...new Set(opts.berichtIds.filter(Boolean))];
    const extraAfz = [...new Set((opts.extraAfzenders || []).map((x) => x.trim().toLowerCase()).filter(Boolean))];
    const extraOnd = [...new Set((opts.extraOnderwerpen || []).map((x) => x.trim()).filter(Boolean))];
    if (!waarden.length && !extraAfz.length && !extraOnd.length) return;
    if (opts.bronGroepId === opts.doelGroepId && opts.verplaatsen && !opts.verwijderSubgroepenVanOuderId && !opts.plaatsVoorBerichtId && !opts.plaatsNaBerichtId) return;
    const verwijderen =
      opts.verplaatsen
      && opts.bronGroepId
      && opts.bronGroepId !== opts.doelGroepId
      && opts.bronGroepId !== 'zonder_groep'
        ? [opts.bronGroepId]
        : [];
    const undoIds = [opts.doelGroepId, ...verwijderen];
    if (opts.verwijderSubgroepenVanOuderId) {
      for (const s of directeSubgroepen(opts.verwijderSubgroepenVanOuderId)) undoIds.push(s.id);
    }
    const doelNaam = groepPerId.get(opts.doelGroepId)?.naam || '';
    const aantal = waarden.length || extraAfz.length || extraOnd.length;
    bewaarGroepUndo(
      opts.doelGroepId,
      undoIds,
      opts.plaatsVoorBerichtId || opts.plaatsNaBerichtId
        ? `Розміщено (${aantal}) у «${doelNaam}»`
        : opts.verwijderSubgroepenVanOuderId
          ? `Перенесено без підгрупи (${aantal}) → «${doelNaam}»`
          : verwijderen.length
            ? `Переміщено (${aantal}) → «${doelNaam}»`
            : `Додано (${aantal}) → «${doelNaam}»`,
      opts.plaatsVoorBerichtId || opts.plaatsNaBerichtId
        ? `Geplaatst (${aantal}) in ‘${doelNaam}’`
        : opts.verwijderSubgroepenVanOuderId
          ? `Zonder subgroep geplaatst (${aantal}) → ‘${doelNaam}’`
          : verwijderen.length
            ? `Verplaatst (${aantal}) → ‘${doelNaam}’`
            : `Toegevoegd (${aantal}) → ‘${doelNaam}’`,
    );
    const meta = waarden.length ? { ...verzamelMetaVoorIds(waarden), ...(opts.berichtenMeta || {}) } : {};
    await voerMutatieUit({
      soort: waarden.length ? 'berichten' : (extraAfz.length ? 'afzenders' : 'onderwerpen'),
      waarden: waarden.length ? waarden : (extraAfz.length ? extraAfz : extraOnd),
      ...(Object.keys(meta).length ? { berichtenMeta: meta } : {}),
      toevoegenGroepIds: [opts.doelGroepId],
      verwijderenGroepIds: verwijderen,
      ...(opts.verwijderSubgroepenVanOuderId ? { verwijderSubgroepenVanOuderId: opts.verwijderSubgroepenVanOuderId } : {}),
      ...(opts.plaatsVoorBerichtId ? { plaatsVoorBerichtId: opts.plaatsVoorBerichtId } : {}),
      ...(opts.plaatsNaBerichtId ? { plaatsNaBerichtId: opts.plaatsNaBerichtId } : {}),
      uitsluitenBijVerwijderen: true,
      ...(waarden.length && extraAfz.length ? { extraAfzenders: extraAfz } : {}),
      ...(waarden.length && extraOnd.length ? { extraOnderwerpen: extraOnd } : {}),
    });
    if (opts.plaatsVoorBerichtId || opts.plaatsNaBerichtId) {
      setSorteerPerGroep((p) => ({ ...p, [opts.doelGroepId]: 'handmatig' }));
    }
    if (verwijderen.length && waarden.length) {
      const rmSet = new Set(waarden);
      setSelectiePerGroep((prev) => {
        const cur = prev[verwijderen[0]];
        if (!cur?.length) return prev;
        return { ...prev, [verwijderen[0]]: cur.filter((id) => !rmSet.has(id)) };
      });
    }
  };

  const plaatsOpRijPositie = async (
    payload: MailSleepPayload,
    doelGroepId: string,
    ankerBerichtId: string,
    zone: 'boven' | 'onder',
  ) => {
    verbergInvoegLijn();
    setSleepOverBerichtId('');
    setSleepOverId('');
    mailGroepenWerkruimteBeheer.zetActieveSleep(null);
    if (!payload.berichtIds.length) return;
    await verplaatsOfKopieerBerichten({
      berichtIds: payload.berichtIds,
      berichtenMeta: payload.berichtenMeta,
      doelGroepId,
      bronGroepId: payload.bronGroepId,
      verplaatsen: staat.sleepModus === 'verplaatsen' && Boolean(payload.bronGroepId && payload.bronGroepId !== doelGroepId),
      plaatsVoorBerichtId: zone === 'boven' ? ankerBerichtId : undefined,
      plaatsNaBerichtId: zone === 'onder' ? ankerBerichtId : undefined,
    });
  };

  const plaatsInZonderSubgroep = async (ouderGroepId: string, payload: MailSleepPayload) => {
    verbergInvoegLijn();
    setSleepOverZonderId('');
    setSleepOverId('');
    mailGroepenWerkruimteBeheer.zetActieveSleep(null);
    if (!payload.berichtIds.length) return;
    await verplaatsOfKopieerBerichten({
      berichtIds: payload.berichtIds,
      berichtenMeta: payload.berichtenMeta,
      doelGroepId: ouderGroepId,
      bronGroepId: payload.bronGroepId,
      verplaatsen: false,
      verwijderSubgroepenVanOuderId: ouderGroepId,
    });
  };

  const verwerkDropOpGroep = (doelGroepId: string, payload: MailSleepPayload | null) => {
    verbergInvoegLijn();
    verbergKopSleepDoelPil();
    kopSleepVerplaatsHulpRef.current = null;
    setSleepOverId('');
    setSleepDockDoel('');
    mailGroepenWerkruimteBeheer.zetActieveSleep(null);
    if (!payload) return;
    if (payload.soort === 'hele-groep' && payload.bronGroepId === doelGroepId) return;
    if (!payload.berichtIds.length && !payload.afzenders?.length && !payload.onderwerpenPatronen?.length && payload.soort !== 'hele-groep') {
      setFoutPerGroep((p) => ({
        ...p,
        [doelGroepId]: t(
          'У перетягнутій групі поки немає листів або правил для перенесення.',
          'De gesleepte groep bevat nog geen berichten of regels om over te zetten.',
        ),
      }));
      return;
    }
    mailGroepenWerkruimteBeheer.openDropKeuze(payload, { soort: 'groep', doelGroepId });
  };

  useEffect(() => {
    const k = staat.dropKeuze;
    setKeuzeFout('');
    setKeuzeUitBron(false);
    if (!k) {
      setKeuzeNaam('');
      return;
    }
    if (k.doel.soort === 'bericht') {
      const doelBericht = berichtenPerId.get(k.doel.doelBerichtId);
      const kern = normaliseerOnderwerpKern(doelBericht?.onderwerp || k.payload.onderwerpen?.[0] || '');
      setKeuzeNaam(kern ? kern.slice(0, 60) : t('Нова група', 'Nieuwe groep'));
    } else if (k.doel.soort === 'groep' && k.payload.soort === 'hele-groep') {
      const bron = k.payload.bronGroepId ? groepPerId.get(k.payload.bronGroepId) : null;
      const doel = groepPerId.get(k.doel.doelGroepId);
      setKeuzeNaam(
        bron && doel
          ? `${bron.naam} + ${doel.naam}`.slice(0, 80)
          : t('Об’єднана група', 'Samengevoegde groep'),
      );
    } else {
      setKeuzeNaam('');
    }
  }, [staat.dropKeuze]);

  const maakNieuweGroepVanPayload = async (opts: {
    naam: string;
    berichtIds: readonly string[];
    berichtenMeta?: Record<string, MailVastgezetBerichtMeta>;
    bronGroepId?: string;
    ookUitBron?: boolean;
    filterOverride?: GroepFilterTak;
    uitgeslotenOverride?: MailGroepUitsluitingen;
  }) => {
    const schoneNaam = opts.naam.trim() || t('Нова група', 'Nieuwe groep');
    const uniekeIds = [...new Set(opts.berichtIds.filter(Boolean))];
    const meta = uniekeIds.length ? { ...verzamelMetaVoorIds(uniekeIds), ...(opts.berichtenMeta || {}) } : opts.berichtenMeta;
    const filter: GroepFilterTak = opts.filterOverride || {
      soort: 'groep',
      operator: 'EEN_VAN',
      kinderen: [],
      opgenomen: {
        berichten: uniekeIds,
        ...(meta && Object.keys(meta).length ? { berichtenMeta: meta } : {}),
      },
    };
    const resp = await api.post('/api/owner/mail/groepen/opslaan', {
      ...mailGroepVerzoekContext(),
      naam: schoneNaam,
      kleur: '#2563eb',
      icoon: '',
      volgorde: groepen.length,
      ouderGroepId: null,
      actief: true,
      standaardAntwoordModus: 'verborgen_bcc',
      standaardKanaalSleutel: '',
      filter,
      uitgesloten: opts.uitgeslotenOverride || { afzenders: [], draden: [], berichten: [] },
    });
    const d = (resp.data || {}) as { ok?: boolean; id?: string; groep?: MailGroepOverzichtRij; fout?: readonly [string, string] };
    if (!d.ok) throw new Error(leesMailGroepApiFout(d, nl, ['Не вдалося створити групу.', 'Kon groep niet maken.']));
    const nieuweId = String(d.id || d.groep?.id || '');
    const verwijderenBron = opts.ookUitBron && opts.bronGroepId && opts.bronGroepId !== 'zonder_groep' ? [opts.bronGroepId] : [];
    bewaarGroepUndo(
      nieuweId || opts.bronGroepId || '',
      verwijderenBron,
      `Створено групу «${schoneNaam}»`,
      `Groep ‘${schoneNaam}’ gemaakt`,
      nieuweId ? [nieuweId] : [],
    );
    if (verwijderenBron.length && uniekeIds.length) {
      await voerMutatieUit({
        soort: 'berichten',
        waarden: uniekeIds,
        verwijderenGroepIds: verwijderenBron,
        uitsluitenBijVerwijderen: true,
      });
    }
    mailGroepenWerkruimteBeheer.vraagHerlaad();
    if (nieuweId) mailGroepenWerkruimteBeheer.openGroepVenster(nieuweId);
  };

  const voegGroepenSamenViaApi = async (bronGroep: MailGroepOverzichtRij, doelGroep: MailGroepOverzichtRij, verwijderBron: boolean) => {
    const bronIds = berichtenVoorGroep(bronGroep.id).map((b) => b.id);
    const meta = verzamelMetaVoorIds(bronIds);
    const samengevoegdFilter = voegGroepFiltersSamen(doelGroep.filter, bronGroep.filter, bronIds, meta);
    const samengevoegdUitgesloten = voegUitsluitingenSamen(doelGroep.uitgesloten, bronGroep.uitgesloten);
    bewaarGroepUndo(
      doelGroep.id,
      verwijderBron ? [doelGroep.id, bronGroep.id] : [doelGroep.id],
      verwijderBron
        ? `Об’єднано вміст «${bronGroep.naam}» → «${doelGroep.naam}»`
        : `Скопійовано вміст «${bronGroep.naam}» → «${doelGroep.naam}»`,
      verwijderBron
        ? `Inhoud van ‘${bronGroep.naam}’ samengevoegd in ‘${doelGroep.naam}’`
        : `Inhoud van ‘${bronGroep.naam}’ gekopieerd naar ‘${doelGroep.naam}’`,
    );
    const saveResp = await api.post('/api/owner/mail/groepen/opslaan', {
      ...mailGroepVerzoekContext(),
      id: doelGroep.id,
      naam: doelGroep.naam,
      beschrijving: doelGroep.beschrijving || '',
      kleur: doelGroep.kleur || '#2563eb',
      icoon: doelGroep.icoon || '',
      volgorde: doelGroep.volgorde ?? 0,
      ouderGroepId: doelGroep.ouderGroepId ?? null,
      actief: doelGroep.actief !== false,
      standaardAntwoordModus: doelGroep.standaardAntwoordModus || 'verborgen_bcc',
      standaardKanaalSleutel: doelGroep.standaardKanaalSleutel || '',
      filter: samengevoegdFilter,
      uitgesloten: samengevoegdUitgesloten,
    });
    const sd = (saveResp.data || {}) as { ok?: boolean; fout?: readonly [string, string] };
    if (!sd.ok) throw new Error(leesMailGroepApiFout(sd, nl, ['Не вдалося об’єднати групи.', 'Kon groepen niet samenvoegen.']));
    if (verwijderBron) {
      const delResp = await api.post('/api/owner/mail/groepen/verwijderen', {
        ...mailGroepVerzoekContext(),
        id: bronGroep.id,
      });
      const dd = (delResp.data || {}) as { ok?: boolean; fout?: readonly [string, string] };
      if (!dd.ok) throw new Error(leesMailGroepApiFout(dd, nl, ['Не вдалося видалити вихідну групу.', 'Kon brongroep niet verwijderen.']));
      mailGroepenWerkruimteBeheer.sluitGroepVenster(bronGroep.id);
    }
    mailGroepenWerkruimteBeheer.vraagHerlaad();
  };

  const verzamelVoorouderKeten = (startOuderId: string | null, stopId: string): string[] => {
    const keten: string[] = [];
    const gezien = new Set<string>([stopId]);
    let cur = startOuderId;
    while (cur && !gezien.has(cur)) {
      gezien.add(cur);
      keten.push(cur);
      cur = groepPerId.get(cur)?.ouderGroepId ?? null;
    }
    return keten;
  };

  const maakOnderGroep = async (bronGroep: MailGroepOverzichtRij, doelOuderId: string | null) => {
    setFoutPerGroep((p) => ({ ...p, [bronGroep.id]: '' }));
    const voorouderIds = verzamelVoorouderKeten(doelOuderId, bronGroep.id);
    const bronIds = doelOuderId ? berichtenVoorGroep(bronGroep.id).map((b) => b.id) : [];
    bewaarGroepUndo(
      bronGroep.id,
      [bronGroep.id, ...voorouderIds],
      `Змінено вкладення «${bronGroep.naam}»`,
      `Nesting gewijzigd voor ‘${bronGroep.naam}’`,
    );
    try {
      const resp = await api.post('/api/owner/mail/groepen/opslaan', {
        ...mailGroepVerzoekContext(),
        id: bronGroep.id,
        naam: bronGroep.naam,
        beschrijving: bronGroep.beschrijving || '',
        kleur: bronGroep.kleur || '#2563eb',
        icoon: bronGroep.icoon || '',
        volgorde: bronGroep.volgorde ?? 0,
        ouderGroepId: doelOuderId,
        actief: bronGroep.actief !== false,
        standaardAntwoordModus: bronGroep.standaardAntwoordModus || 'verborgen_bcc',
        standaardKanaalSleutel: bronGroep.standaardKanaalSleutel || '',
        filter: bronGroep.filter,
        uitgesloten: bronGroep.uitgesloten,
      });
      const d = (resp.data || {}) as { ok?: boolean; fout?: readonly [string, string] };
      if (!d.ok) {
        setFoutPerGroep((p) => ({
          ...p,
          [bronGroep.id]: leesMailGroepApiFout(d, nl, ['Не вдалося вкласти групу.', 'Kon groep niet als subgroep plaatsen.']),
        }));
        return;
      }
      if (bronIds.length > 0 && voorouderIds.length > 0) {
        await voerMutatieUit({
          soort: 'berichten',
          waarden: bronIds,
          berichtenMeta: verzamelMetaVoorIds(bronIds),
          toevoegenGroepIds: voorouderIds,
          verwijderenGroepIds: [],
          uitsluitenBijVerwijderen: false,
        });
      }
      mailGroepenWerkruimteBeheer.bewerkGroepenOptimistisch(
        groepen.map((g) => (g.id === bronGroep.id ? { ...g, ouderGroepId: doelOuderId } : g)),
      );
      if (doelOuderId) {
        setSorteerPerGroep((p) => ({ ...p, [doelOuderId]: 'subgroepen' }));
        mailGroepenWerkruimteBeheer.zetGroepenIngeklaptVeel([doelOuderId], false);
      }
      mailGroepenWerkruimteBeheer.vraagHerlaad();
    } catch (err) {
      setFoutPerGroep((p) => ({
        ...p,
        [bronGroep.id]: leesMailGroepApiFout(err, nl, ['Не вдалося змінити вкладення групи.', 'Fout bij verplaatsen naar subgroep.']),
      }));
    }
  };

  const maakOnderGroepMetControle = async (
    bronGroep: MailGroepOverzichtRij,
    doelGroepId: string,
    opts?: { sluitBronVensterAlsOuderOpen?: boolean; ankerSubId?: string | null; zone?: 'boven' | 'onder' },
  ) => {
    const kandidaatLijst: MailGroepDefinitie[] = groepen.map((g) => ({
      id: g.id,
      ouderGroepId: g.id === bronGroep.id ? doelGroepId : (g.ouderGroepId ?? null),
      naam: g.naam,
      kleur: g.kleur,
      icoon: g.icoon,
      volgorde: g.volgorde,
      actief: g.actief,
      filter: g.filter,
      uitgesloten: g.uitgesloten,
    }));
    const check = valideerGroepBoomGeenCyclus(kandidaatLijst);
    if (!check.ok) {
      throw new Error(t('Неможливо вкласти батьківську групу у власну підгрупу.', 'Kan een bovenliggende groep niet in haar eigen subgroep plaatsen.'));
    }
    if (opts?.ankerSubId) {
      await plaatsGroepTussenSubgroepen(doelGroepId, bronGroep.id, opts.ankerSubId, opts.zone || 'onder', opts.sluitBronVensterAlsOuderOpen);
      return;
    }
    await maakOnderGroep(bronGroep, doelGroepId);
    if (opts?.sluitBronVensterAlsOuderOpen && staat.openGroepVensterIds.includes(doelGroepId)) {
      mailGroepenWerkruimteBeheer.sluitGroepVenster(bronGroep.id);
    }
  };

  const plaatsGroepTussenSubgroepen = async (
    ouderId: string,
    bronGroepId: string,
    ankerSubId: string | null,
    zone: 'boven' | 'onder',
    sluitBronVenster = false,
  ) => {
    verbergInvoegLijn();
    verbergKopSleepDoelPil();
    const bron = groepPerId.get(bronGroepId);
    if (!bron || bron.id === ouderId) return;
    const kandidaatLijst: MailGroepDefinitie[] = groepen.map((g) => ({
      id: g.id,
      ouderGroepId: g.id === bronGroepId ? ouderId : (g.ouderGroepId ?? null),
      naam: g.naam,
      kleur: g.kleur,
      icoon: g.icoon,
      volgorde: g.volgorde,
      actief: g.actief,
      filter: g.filter,
      uitgesloten: g.uitgesloten,
    }));
    const check = valideerGroepBoomGeenCyclus(kandidaatLijst);
    if (!check.ok) {
      setFoutPerGroep((p) => ({
        ...p,
        [ouderId]: t('Неможливо вкласти батьківську групу у власну підгрупу.', 'Kan geen cyclus in groepsstructuur maken.'),
      }));
      return;
    }
    const subs = directeSubgroepen(ouderId).filter((g) => g.id !== bronGroepId);
    if (ankerSubId) {
      const idx = subs.findIndex((g) => g.id === ankerSubId);
      if (idx >= 0) subs.splice(zone === 'boven' ? idx : idx + 1, 0, bron);
      else subs.push(bron);
    } else {
      subs.push(bron);
    }
    const voorouderIds = verzamelVoorouderKeten(ouderId, bronGroepId);
    const bronIds = berichtenVoorGroep(bronGroepId).map((b) => b.id);
    bewaarGroepUndo(
      ouderId,
      [bronGroepId, ...voorouderIds, ...subs.map((s) => s.id)],
      `Вкладено й упорядковано «${bron.naam}» у «${groepPerId.get(ouderId)?.naam || ''}»`,
      `Subgroep ‘${bron.naam}’ geplaatst`,
    );
    const nieuwMap = new Map(subs.map((s, i) => [s.id, i]));
    mailGroepenWerkruimteBeheer.bewerkGroepenOptimistisch(
      groepen.map((g) => (
        nieuwMap.has(g.id)
          ? { ...g, ouderGroepId: ouderId, volgorde: nieuwMap.get(g.id)! }
          : g
      )),
    );
    setSorteerPerGroep((p) => ({ ...p, [ouderId]: 'subgroepen' }));
    mailGroepenWerkruimteBeheer.zetGroepenIngeklaptVeel([ouderId], false);
    for (let i = 0; i < subs.length; i += 1) {
      const s = subs[i];
      if (s.id === bronGroepId || s.volgorde !== i || s.ouderGroepId !== ouderId) {
        await api.post('/api/owner/mail/groepen/opslaan', {
          ...mailGroepVerzoekContext(),
          id: s.id,
          naam: s.naam,
          beschrijving: s.beschrijving || '',
          kleur: s.kleur || '#2563eb',
          icoon: s.icoon || '',
          volgorde: i,
          ouderGroepId: ouderId,
          actief: s.actief !== false,
          standaardAntwoordModus: s.standaardAntwoordModus || 'verborgen_bcc',
          standaardKanaalSleutel: s.standaardKanaalSleutel || '',
          filter: s.filter,
          uitgesloten: s.uitgesloten,
        });
      }
    }
    if (bronIds.length > 0 && voorouderIds.length > 0) {
      await voerMutatieUit({
        soort: 'berichten',
        waarden: bronIds,
        berichtenMeta: verzamelMetaVoorIds(bronIds),
        toevoegenGroepIds: voorouderIds,
        verwijderenGroepIds: [],
        uitsluitenBijVerwijderen: false,
      });
    }
    if (sluitBronVenster && staat.openGroepVensterIds.includes(ouderId)) {
      mailGroepenWerkruimteBeheer.sluitGroepVenster(bronGroepId);
    }
    mailGroepenWerkruimteBeheer.vraagHerlaad();
  };

  const herordenGroepInBoom = async (
    bronGroepId: string,
    ankerGroepId: string,
    zone: 'boven' | 'onder',
    sluitBronVenster = false,
  ) => {
    verbergInvoegLijn();
    verbergKopSleepDoelPil();
    const bron = groepPerId.get(bronGroepId);
    const anker = groepPerId.get(ankerGroepId);
    if (!bron || !anker || bron.id === anker.id) return;
    const doelOuderId = anker.ouderGroepId ?? null;
    const kandidaatLijst: MailGroepDefinitie[] = groepen.map((g) => ({
      id: g.id,
      ouderGroepId: g.id === bronGroepId ? doelOuderId : (g.ouderGroepId ?? null),
      naam: g.naam,
      kleur: g.kleur,
      icoon: g.icoon,
      volgorde: g.volgorde,
      actief: g.actief,
      filter: g.filter,
      uitgesloten: g.uitgesloten,
    }));
    const check = valideerGroepBoomGeenCyclus(kandidaatLijst);
    if (!check.ok) {
      setFoutPerGroep((p) => ({
        ...p,
        [bronGroepId]: t('Неможливо перемістити батьківську групу всередину власної підгрупи.', 'Kan geen cyclus in groepsstructuur maken.'),
      }));
      return;
    }
    const broers = groepen
      .filter((g) => (g.ouderGroepId ?? null) === doelOuderId && g.id !== bronGroepId)
      .sort((a, b) => a.volgorde - b.volgorde || a.naam.localeCompare(b.naam, nl ? 'nl' : 'uk'));
    const idx = broers.findIndex((g) => g.id === ankerGroepId);
    if (idx < 0) return;
    broers.splice(zone === 'boven' ? idx : idx + 1, 0, bron);
    bewaarGroepUndo(
      doelOuderId || bronGroepId,
      [bronGroepId, ...broers.map((s) => s.id)],
      `Змінено позицію «${bron.naam}» у списку груп`,
      `Positie van ‘${bron.naam}’ gewijzigd`,
    );
    const nieuwMap = new Map(broers.map((s, i) => [s.id, i]));
    mailGroepenWerkruimteBeheer.bewerkGroepenOptimistisch(
      groepen.map((g) => (
        nieuwMap.has(g.id)
          ? { ...g, ouderGroepId: doelOuderId, volgorde: nieuwMap.get(g.id)! }
          : g
      )),
    );
    mailGroepenWerkruimteBeheer.zetGroepenSorteerModus('handmatig');
    for (let i = 0; i < broers.length; i += 1) {
      const s = broers[i];
      if (s.id === bronGroepId || s.volgorde !== i || (s.ouderGroepId ?? null) !== doelOuderId) {
        await api.post('/api/owner/mail/groepen/opslaan', {
          ...mailGroepVerzoekContext(),
          id: s.id,
          naam: s.naam,
          beschrijving: s.beschrijving || '',
          kleur: s.kleur || '#2563eb',
          icoon: s.icoon || '',
          volgorde: i,
          ouderGroepId: doelOuderId,
          actief: s.actief !== false,
          standaardAntwoordModus: s.standaardAntwoordModus || 'verborgen_bcc',
          standaardKanaalSleutel: s.standaardKanaalSleutel || '',
          filter: s.filter,
          uitgesloten: s.uitgesloten,
        });
      }
    }
    if (sluitBronVenster && doelOuderId && staat.openGroepVensterIds.includes(doelOuderId)) {
      mailGroepenWerkruimteBeheer.sluitGroepVenster(bronGroepId);
    }
    mailGroepenWerkruimteBeheer.vraagHerlaad();
  };

  const maakSnelleSubgroep = async (ouderId: string, ruweNaam: string) => {
    const naam = ruweNaam.trim();
    if (!naam || nieuweSubBezig) return;
    setNieuweSubBezig(true);
    setFoutPerGroep((p) => ({ ...p, [ouderId]: '' }));
    try {
      await api.post('/api/owner/mail/groepen/opslaan', {
        ...mailGroepVerzoekContext(),
        naam,
        kleur: '#0d9488',
        icoon: '',
        volgorde: directeSubgroepen(ouderId).length,
        ouderGroepId: ouderId,
        actief: true,
        standaardAntwoordModus: 'verborgen_bcc',
        standaardKanaalSleutel: '',
        filter: { soort: 'groep', operator: 'EEN_VAN', kinderen: [] },
        uitgesloten: { afzenders: [], draden: [], berichten: [] },
      });
      setSorteerPerGroep((p) => ({ ...p, [ouderId]: 'subgroepen' }));
      setNieuweSubNaam('');
      setNieuweSubVanGroepId('');
      mailGroepenWerkruimteBeheer.vraagHerlaad();
    } catch (err) {
      setFoutPerGroep((p) => ({
        ...p,
        [ouderId]: leesMailGroepApiFout(err, nl, ['Не вдалося створити підгрупу.', 'Kon subgroep niet maken.']),
      }));
    } finally {
      setNieuweSubBezig(false);
    }
  };

  const verwijderSelectieUitGroep = async (gid: string, ids: readonly string[]) => {
    const waarden = [...new Set(ids.filter(Boolean))];
    if (!waarden.length) return;
    const naam = groepPerId.get(gid)?.naam || '';
    bewaarGroepUndo(
      gid,
      [gid],
      `Вилучено (${waarden.length}) із «${naam}»`,
      `Verwijderd (${waarden.length}) uit ‘${naam}’`,
    );
    await voerMutatieUit({
      soort: 'berichten',
      waarden,
      verwijderenGroepIds: [gid],
      uitsluitenBijVerwijderen: true,
    });
    const rmSet = new Set(waarden);
    setSelectiePerGroep((prev) => ({
      ...prev,
      [gid]: (prev[gid] || []).filter((id) => !rmSet.has(id)),
    }));
  };

  const plakKlembordInGroep = async (doelGroepId: string) => {
    const klem = staat.klembord;
    if (!klem?.berichtIds.length) return;
    const knippen = klem.modus === 'knippen';
    if (knippen && klem.bronGroepId === doelGroepId) {
      mailGroepenWerkruimteBeheer.zetKlembord(null);
      return;
    }
    await verplaatsOfKopieerBerichten({
      berichtIds: klem.berichtIds,
      berichtenMeta: klem.berichtenMeta,
      doelGroepId,
      bronGroepId: klem.bronGroepId,
      verplaatsen: knippen,
    });
    if (knippen) mailGroepenWerkruimteBeheer.zetKlembord(null);
  };

  const zetKlembordVanSelectie = (
    gid: string,
    groepNaam: string,
    berichtIds: readonly string[],
    modus: 'kopieren' | 'knippen',
  ) => {
    const schoon = [...new Set(berichtIds.filter(Boolean))];
    if (!schoon.length) return;
    const onderwerpen = schoon.map(
      (id) => berichtenPerId.get(id)?.onderwerp || t('Без теми', 'Geen onderwerp'),
    );
    const meta = verzamelMetaVoorIds(schoon);
    mailGroepenWerkruimteBeheer.zetKlembord({
      berichtIds: schoon,
      onderwerpen,
      ...(Object.keys(meta).length ? { berichtenMeta: meta } : {}),
      bronGroepId: gid,
      bronGroepNaam: groepNaam,
      modus,
    });
    const kopieBerichten = schoon
      .map((id) => berichtenPerId.get(id))
      .filter((b): b is MailOndubbeldBericht => Boolean(b));
    if (kopieBerichten.length) {
      void schrijfSysteemKlembord(formateerBerichtenTekst(kopieBerichten, nl));
    }
  };

  const wisselRijSelectie = (
    gid: string,
    berichtId: string,
    zichtbare: readonly MailOndubbeldBericht[],
    metShift: boolean,
  ) => {
    mailGroepenWerkruimteBeheer.zetActieveBron({ soort: 'groep', groepId: gid });
    const ankerId = laatsteKlikPerGroep[gid];
    if (metShift && ankerId) {
      const i1 = zichtbare.findIndex((b) => b.id === ankerId);
      const i2 = zichtbare.findIndex((b) => b.id === berichtId);
      if (i1 !== -1 && i2 !== -1) {
        const [start, eind] = i1 <= i2 ? [i1, i2] : [i2, i1];
        const bereik = zichtbare.slice(start, eind + 1).map((b) => b.id);
        setSelectiePerGroep((prev) => ({
          ...prev,
          [gid]: [...new Set([...(prev[gid] || []), ...bereik])],
        }));
        setLaatsteKlikPerGroep((prev) => ({ ...prev, [gid]: berichtId }));
        return;
      }
    }
    setSelectiePerGroep((prev) => {
      const cur = prev[gid] || [];
      const next = cur.includes(berichtId)
        ? cur.filter((id) => id !== berichtId)
        : [...cur, berichtId];
      return { ...prev, [gid]: next };
    });
    setLaatsteKlikPerGroep((prev) => ({ ...prev, [gid]: berichtId }));
  };

  const ruimKopSleepHoverOp = () => {
    if (kopSleepDoelEl) {
      kopSleepDoelEl.classList.remove('is-sleep-doel');
      setKopSleepDoelEl(null);
    }
    verbergInvoegLijn();
    verbergKopSleepDoelPil();
    if (autoOpenTimerRef.current !== null) {
      window.clearTimeout(autoOpenTimerRef.current);
      autoOpenTimerRef.current = null;
    }
    autoOpenSleutelRef.current = '';
  };

  const verwerkKopSleepHover = (bronGid: string, x: number, y: number, dwellMs: number) => {
    if (typeof document === 'undefined' || typeof document.elementsFromPoint !== 'function') return;
    const eigenVid = mailGroepVensterId(bronGid);
    const bronNaam = groepPerId.get(bronGid)?.naam || bronGid;
    const stapel = document.elementsFromPoint(x, y);
    for (const raw of stapel) {
      if (!(raw instanceof HTMLElement)) continue;
      if (raw.closest(`[data-venster="${eigenVid}"]`)) continue;
      const autoEl = raw.closest('[data-mail-auto-open]') as HTMLElement | null;
      if (autoEl) {
        const key = autoEl.getAttribute('data-mail-auto-open') || '';
        if (key && autoOpenSleutelRef.current !== key) {
          autoOpenSleutelRef.current = key;
          if (autoOpenTimerRef.current !== null) window.clearTimeout(autoOpenTimerRef.current);
          autoOpenTimerRef.current = window.setTimeout(() => {
            if (key === 'groepen-sectie') mailGroepenWerkruimteBeheer.zetGroepenSectieOpen(true);
            if (key === 'kanalen-balk') mailGroepenWerkruimteBeheer.zetKanalenBalkOpen(true);
          }, 220);
        }
      }
    }
    if (dwellMs < 60) {
      if (kopSleepDoelEl) {
        kopSleepDoelEl.classList.remove('is-sleep-doel');
        setKopSleepDoelEl(null);
      }
      verbergInvoegLijn();
      verbergKopSleepDoelPil();
      return;
    }
    const slot = vindInvoegSlotOpPunt(x, y, {
      payloadSoort: 'hele-groep',
      bronGroepId: bronGid,
      negeerVensterId: eigenVid,
    });
    if (slot?.soort === 'tussen-subgroepen') {
      if (kopSleepDoelEl) {
        kopSleepDoelEl.classList.remove('is-sleep-doel');
        setKopSleepDoelEl(null);
      }
      verbergKopSleepDoelPil();
      toonInvoegLijn(
        slot.lineLeft,
        slot.lineWidth,
        slot.lineTop,
        t(`↳ Вставити «${bronNaam}» у «${slot.ouderGroepNaam}» тут`, `↳ ‘${bronNaam}’ hier in ‘${slot.ouderGroepNaam}’`),
      );
      return;
    }
    if (slot?.soort === 'tussen-boom-groepen') {
      if (kopSleepDoelEl) {
        kopSleepDoelEl.classList.remove('is-sleep-doel');
        setKopSleepDoelEl(null);
      }
      verbergKopSleepDoelPil();
      toonInvoegLijn(
        slot.lineLeft,
        slot.lineWidth,
        slot.lineTop,
        t(`↕ Вставити «${bronNaam}» ${slot.zone === 'boven' ? 'перед' : 'після'} «${slot.ankerGroepNaam}»`, `↕ ‘${bronNaam}’ ${slot.zone === 'boven' ? 'voor' : 'na'} ‘${slot.ankerGroepNaam}’`),
      );
      return;
    }
    verbergInvoegLijn();
    const doel = slot?.soort === 'doel-element' ? slot.el : null;
    if (doel !== kopSleepDoelEl) {
      if (kopSleepDoelEl) kopSleepDoelEl.classList.remove('is-sleep-doel');
      if (doel) {
        doel.classList.add('is-sleep-doel');
        setKopSleepDoelEl(doel);
      } else {
        setKopSleepDoelEl(null);
      }
    }
    if (doel) {
      const voNaam = slot?.soort === 'doel-element' ? slot.vensterOuderGroepNaam : '';
      const encNaam = slot?.soort === 'doel-element' ? slot.enclosingGroepNaam : '';
      const voId = slot?.soort === 'doel-element' ? slot.vensterOuderGroepId : '';
      const encId = slot?.soort === 'doel-element' ? slot.enclosingGroepId : '';
      if (voNaam && encNaam && voId && encId && voId !== encId) {
        toonKopSleepDoelPil(x, y, t(`↳ Відпустіть, щоб перенести у «${voNaam}» / «${encNaam}»`, `↳ Laat los voor ‘${voNaam}’ / ‘${encNaam}’`));
      } else {
        const doelNaam = encNaam
          || doel.getAttribute('data-mail-drop-groep-naam')
          || doel.getAttribute('data-mail-drop-kanaal')
          || (doel.hasAttribute('data-mail-drop-nieuwe-groep') ? t('Нова група', 'Nieuwe groep') : '')
          || t('цільова група', 'doelgroep');
        toonKopSleepDoelPil(x, y, t(`↳ Відпустіть, щоб перенести у «${doelNaam}»`, `↳ Laat los om in ‘${doelNaam}’ te plaatsen`));
      }
    } else {
      verbergKopSleepDoelPil();
    }
  };

  const verwerkKopSleepLos = (
    bronGroep: MailGroepOverzichtRij,
    x: number,
    y: number,
    dwellMs: number,
    verplaatsHulp?: { pasNieuwePositieToe: () => void },
  ): boolean => {
    const fallbackDoel = kopSleepDoelEl;
    ruimKopSleepHoverOp();
    if (dwellMs < 100 || typeof document === 'undefined') return false;
    const eigenVid = mailGroepVensterId(bronGroep.id);
    const slot = vindInvoegSlotOpPunt(x, y, {
      payloadSoort: 'hele-groep',
      bronGroepId: bronGroep.id,
      negeerVensterId: eigenVid,
    });
    const ids = berichtenVoorGroep(bronGroep.id).map((b) => b.id);
    const payload: MailSleepPayload = {
      soort: 'hele-groep',
      berichtIds: ids,
      onderwerpen: [bronGroep.naam],
      berichtenMeta: verzamelMetaVoorIds(ids),
      bronGroepId: bronGroep.id,
      bronGroepNaam: bronGroep.naam,
    };
    if (slot?.soort === 'tussen-subgroepen') {
      kopSleepVerplaatsHulpRef.current = null;
      void plaatsGroepTussenSubgroepen(slot.ouderGroepId, bronGroep.id, slot.ankerSubId, slot.zone, true);
      return true;
    }
    if (slot?.soort === 'tussen-boom-groepen') {
      kopSleepVerplaatsHulpRef.current = null;
      void herordenGroepInBoom(bronGroep.id, slot.ankerGroepId, slot.zone, false);
      return true;
    }
    const doel = slot?.soort === 'doel-element' ? slot.el : fallbackDoel;
    if (!doel) return false;
    const dg = (slot?.soort === 'doel-element' ? slot.enclosingGroepId : undefined) || doel.getAttribute('data-mail-drop-groep');
    const vensterOuderId = slot?.soort === 'doel-element' ? slot.vensterOuderGroepId : undefined;
    if (vensterOuderId && vensterOuderId !== bronGroep.id && dg && vensterOuderId !== dg) {
      kopSleepVerplaatsHulpRef.current = verplaatsHulp || null;
      mailGroepenWerkruimteBeheer.openDropKeuze(payload, { soort: 'groep', doelGroepId: vensterOuderId, voorgesteldSubgroepId: dg, vanKopSleep: true });
      return true;
    }
    if (dg && dg !== bronGroep.id) {
      kopSleepVerplaatsHulpRef.current = verplaatsHulp || null;
      mailGroepenWerkruimteBeheer.openDropKeuze(payload, { soort: 'groep', doelGroepId: dg, vanKopSleep: true });
      return true;
    }
    if (doel.hasAttribute('data-mail-drop-nieuwe-groep')) {
      kopSleepVerplaatsHulpRef.current = null;
      if (opNieuweGroep) opNieuweGroep(null, payload);
      else mailGroepenWerkruimteBeheer.openDropKeuze(payload, { soort: 'nieuwe-groep' });
      return true;
    }
    const dk = doel.getAttribute('data-mail-drop-kanaal');
    if (dk) {
      kopSleepVerplaatsHulpRef.current = null;
      mailGroepenWerkruimteBeheer.behandelDropOpKanaal(dk, payload);
      return true;
    }
    if (doel.hasAttribute('data-mail-drop-antwoord')) {
      kopSleepVerplaatsHulpRef.current = null;
      mailGroepenWerkruimteBeheer.behandelDropOpAntwoord(payload);
      return true;
    }
    return false;
  };

  const actieRef = useRef({
    staat,
    groepen,
    groepPerId,
    selectiePerGroep,
    zichtbareVoorGroep,
    zetKlembordVanSelectie,
    plakKlembordInGroep,
    verwijderSelectieUitGroep,
    voerOngedaanUit,
    plaatsOpRijPositie,
    plaatsGroepTussenSubgroepen,
    herordenGroepInBoom,
  });
  actieRef.current = {
    staat,
    groepen,
    groepPerId,
    selectiePerGroep,
    zichtbareVoorGroep,
    zetKlembordVanSelectie,
    plakKlembordInGroep,
    verwijderSelectieUitGroep,
    voerOngedaanUit,
    plaatsOpRijPositie,
    plaatsGroepTussenSubgroepen,
    herordenGroepInBoom,
  };

  useEffect(() => {
    return mailGroepenWerkruimteBeheer.registreerSlotEnBoomHandlers({
      onBoomHerorden: (bronGid, ankerGid, zone) => {
        void actieRef.current.herordenGroepInBoom(bronGid, ankerGid, zone, false);
      },
      onDropOpInvoegSlot: (slot: MailInvoegSlot, payload: MailSleepPayload) => {
        if (slot.soort === 'tussen-berichten') {
          void actieRef.current.plaatsOpRijPositie(payload, slot.doelGroepId, slot.ankerBerichtId, slot.zone);
          return;
        }
        if (slot.soort === 'tussen-subgroepen' && payload.bronGroepId) {
          void actieRef.current.plaatsGroepTussenSubgroepen(slot.ouderGroepId, payload.bronGroepId, slot.ankerSubId, slot.zone, false);
          return;
        }
        if (slot.soort === 'tussen-boom-groepen' && payload.bronGroepId) {
          void actieRef.current.herordenGroepInBoom(payload.bronGroepId, slot.ankerGroepId, slot.zone, false);
        }
      },
    });
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || !staat.openGroepVensterIds.length) return;
    const opToets = (e: KeyboardEvent) => {
      const ref = actieRef.current;
      const bron = ref.staat.actieveBron;
      if (!bron || bron.soort !== 'groep') return;
      const gid = bron.groepId;
      if (!ref.staat.openGroepVensterIds.includes(gid)) return;

      const doel = e.target as HTMLElement | null;
      if (
        doel &&
        (doel.tagName === 'INPUT' || doel.tagName === 'TEXTAREA' || doel.tagName === 'SELECT' || doel.isContentEditable)
      ) {
        return;
      }

      const mod = e.ctrlKey || e.metaKey;
      const k = String(e.key || '').toLowerCase();
      const selIds = ref.selectiePerGroep[gid] || [];
      const groep = ref.groepPerId.get(gid);
      if (!groep) return;

      if (mod && (e.code === 'KeyA' || k === 'a' || k === 'ф')) {
        e.preventDefault();
        setSelectiePerGroep((prev) => ({ ...prev, [gid]: ref.zichtbareVoorGroep(gid).map((b) => b.id) }));
        return;
      }
      if (mod && (e.code === 'KeyC' || k === 'c' || k === 'с')) {
        const nativeSel = typeof window.getSelection === 'function' ? String(window.getSelection()?.toString() || '').trim() : '';
        if (nativeSel.length > 0 || !selIds.length) return;
        e.preventDefault();
        ref.zetKlembordVanSelectie(gid, groep.naam, selIds, 'kopieren');
        return;
      }
      if (mod && (e.code === 'KeyX' || k === 'x' || k === 'ч')) {
        if (!selIds.length) return;
        e.preventDefault();
        ref.zetKlembordVanSelectie(gid, groep.naam, selIds, 'knippen');
        return;
      }
      if (mod && (e.code === 'KeyV' || k === 'v' || k === 'м')) {
        if (!ref.staat.klembord?.berichtIds.length) return;
        e.preventDefault();
        void ref.plakKlembordInGroep(gid);
        return;
      }
      if (mod && !e.shiftKey && (e.code === 'KeyZ' || k === 'z' || k === 'я')) {
        if (!ref.staat.ongedaanStapel.length) return;
        e.preventDefault();
        void ref.voerOngedaanUit();
        return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && !mod && selIds.length > 0) {
        e.preventDefault();
        void ref.verwijderSelectieUitGroep(gid, selIds);
        return;
      }
      if (e.key === 'Escape') {
        const heeftKnip = ref.staat.klembord?.modus === 'knippen' && ref.staat.klembord.bronGroepId === gid;
        if (selIds.length > 0 || heeftKnip) {
          e.preventDefault();
          e.stopPropagation();
          if (selIds.length > 0) setSelectiePerGroep((prev) => ({ ...prev, [gid]: [] }));
          if (heeftKnip) mailGroepenWerkruimteBeheer.zetKlembord(null);
        }
      }
    };
    window.addEventListener('keydown', opToets, true);
    return () => window.removeEventListener('keydown', opToets, true);
  }, [staat.openGroepVensterIds.length]);

  useEffect(() => {
    if (!staat.vastgehoudenSleep || typeof window === 'undefined') return;
    const onEscape = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        mailGroepenWerkruimteBeheer.wisVastgehoudenSleep();
      }
    };
    window.addEventListener('keydown', onEscape);
    return () => window.removeEventListener('keydown', onEscape);
  }, [staat.vastgehoudenSleep]);

  if ((!staat.openGroepVensterIds.length && !staat.openMiniVensters.length && !staat.actieveSleep && !staat.vastgehoudenSleep && !staat.dropKeuze) || typeof document === 'undefined') return null;

  const minSet = new Set(staat.geminimaliseerdIds);
  const sleepActief = staat.actieveSleep;
  const vastgehoudenSleep = staat.vastgehoudenSleep;
  const sleepStrook = sleepActief || vastgehoudenSleep;
  const isVastgehoudenStrook = Boolean(!sleepActief && vastgehoudenSleep);
  const dockMappen: readonly { sleutel: string; naam: string; icoon: 'inbox' | 'star' | 'archive' | 'trash' }[] = [
    { sleutel: 'inbox', naam: t('Вхідні', 'Inbox'), icoon: 'inbox' },
    { sleutel: 'starred', naam: t('Із зірочкою', 'Met ster'), icoon: 'star' },
    { sleutel: 'archive', naam: t('Архів', 'Archief'), icoon: 'archive' },
    { sleutel: 'trash', naam: t('Кошик', 'Prullenbak'), icoon: 'trash' },
  ];
  const dropKeuze = staat.dropKeuze;
  const voerKeuzeUit = async (actie: () => Promise<void>) => {
    setKeuzeBezig(true);
    setKeuzeFout('');
    try {
      await actie();
      kopSleepVerplaatsHulpRef.current = null;
      mailGroepenWerkruimteBeheer.sluitDropKeuze();
    } catch (err) {
      setKeuzeFout(leesMailGroepApiFout(err, nl, ['Не вдалося виконати дію.', 'De actie is mislukt.']));
    } finally {
      setKeuzeBezig(false);
    }
  };

  const markeerGelezenStil = (ids: readonly string[]) => {
    const cleanIds = [...new Set(ids.map((x) => String(x || '').trim()).filter(Boolean))];
    if (!cleanIds.length) return;
    setLokaleStatusPerId((prev) => {
      let gewijzigd = false;
      const next = { ...prev };
      for (const id of cleanIds) {
        const cur = next[id];
        if (!cur || cur.unread !== false) {
          next[id] = {
            ...(cur || {}),
            unread: false,
            removedLabels: [...new Set([...(cur?.removedLabels || []), 'UNREAD'])],
          };
          gewijzigd = true;
        }
      }
      return gewijzigd ? next : prev;
    });
    mailGroepenWerkruimteBeheer.markeerBerichtenGelezenLokaal(cleanIds);
    opMarkeerGelezen?.(cleanIds);
  };

  const openBerichtVanuitGroepVenster = (vensterGid: string, bericht: MailOndubbeldBericht) => {
    if (bericht.ongelezen || (bericht.labelIds || []).includes('UNREAD')) {
      markeerGelezenStil([bericht.id]);
    }
    if (!opOpenBericht) return;
    mailGroepenWerkruimteBeheer.zetVensterIngeklapt(`groep:${vensterGid}`, true);
    mailGroepenWerkruimteBeheer.minimaliseerAlleOpenGroepVensters();
    opOpenBericht(bericht);
  };

  const voerWvBulkActie = async (
    vensterGid: string,
    ids: readonly string[],
    actie: WvBerichtActie,
    targetLabelId = '',
  ) => {
    const cleanIds = [...new Set(ids.filter(Boolean))];
    if (!cleanIds.length || wvActieBezig) return;
    setLokaleStatusPerId((prev) => {
      const next = { ...prev };
      for (const id of cleanIds) {
        const cur = next[id] || {};
        if (actie === 'read') next[id] = { ...cur, unread: false };
        else if (actie === 'unread') next[id] = { ...cur, unread: true };
        else if (actie === 'star') next[id] = { ...cur, starred: true };
        else if (actie === 'unstar') next[id] = { ...cur, starred: false };
        else if (actie === 'important') next[id] = { ...cur, important: true };
        else if (actie === 'unimportant') next[id] = { ...cur, important: false };
        else if (actie === 'archive') next[id] = { ...cur, archived: true };
        else if (actie === 'trash') next[id] = { ...cur, trashed: true };
        else if (actie === 'label' && targetLabelId) {
          next[id] = {
            ...cur,
            addedLabels: [...new Set([...(cur.addedLabels || []), targetLabelId])],
            removedLabels: (cur.removedLabels || []).filter((x) => x !== targetLabelId),
          };
        } else if (actie === 'unlabel' && targetLabelId) {
          next[id] = {
            ...cur,
            addedLabels: (cur.addedLabels || []).filter((x) => x !== targetLabelId),
            removedLabels: [...new Set([...(cur.removedLabels || []), targetLabelId])],
          };
        } else if (actie === 'inbox' || actie === 'untrash') {
          next[id] = { ...cur, archived: false, trashed: false };
        }
      }
      return next;
    });
    if (actie === 'archive' || actie === 'trash') {
      const weg = new Set(cleanIds);
      setSelectiePerGroep((prev) => ({
        ...prev,
        [vensterGid]: (prev[vensterGid] || []).filter((id) => !weg.has(id)),
      }));
    }
    if (!onBulkBerichtActie) return;
    setWvActieBezig(true);
    try {
      await onBulkBerichtActie(cleanIds, actie, targetLabelId);
    } finally {
      setWvActieBezig(false);
    }
  };

  const renderBerichtRij = (
    gid: string,
    groep: MailGroepOverzichtRij,
    b: MailOndubbeldBericht,
    lijstVoorShift: readonly MailOndubbeldBericht[],
    selSet: ReadonlySet<string>,
    selZichtbaar: readonly string[],
    gekniptIds: ReadonlySet<string> | null,
    vensterGroepId = gid,
  ) => {
    const geselecteerd = selSet.has(b.id);
    const geknipt = Boolean(gekniptIds?.has(b.id));
    const isSleepBron = Boolean(staat.actieveSleep?.berichtIds.includes(b.id) || vastgehoudenSleep?.berichtIds.includes(b.id));
    const ontkoppeld = b.kanaalStatus !== 'verbonden';
    const avBg = avatarKleurVoor(b.van || b.accountAdres || b.id);

    const openBerichtMiniVanuitGroep = (b: MailOndubbeldBericht, bronGroepObj: MailGroepOverzichtRij) => {
      const draadUnreadIds = b.draadId
        ? alleBerichten
            .filter((x) => x.draadId === b.draadId && (x.ongelezen || (x.labelIds || []).includes('UNREAD')))
            .map((x) => x.id)
        : [];
      const markIds = draadUnreadIds.length
        ? draadUnreadIds
        : b.ongelezen || (b.labelIds || []).includes('UNREAD')
          ? [b.id]
          : [];
      if (markIds.length) markeerGelezenStil(markIds);
      mailGroepenWerkruimteBeheer.openBerichtMiniVenster({
        berichtId: b.id,
        titel: b.onderwerp || t('Без теми', 'Geen onderwerp'),
        bronGroepId: bronGroepObj.id,
        bronGroepNaam: bronGroepObj.naam,
        kleur: bronGroepObj.kleur,
      });
    };

    const rijSleutel = `${vensterGroepId}:${b.id}`;
    const isUitgeklapt = Boolean(uitgeklapteRijenPerVenster[rijSleutel]);
    const wisselRijUitklappen = () => {
      const nextOpen = !uitgeklapteRijenPerVenster[rijSleutel];
      setUitgeklapteRijenPerVenster((prev) => ({ ...prev, [rijSleutel]: nextOpen }));
      if (nextOpen && (b.ongelezen || (b.labelIds || []).includes('UNREAD'))) {
        markeerGelezenStil([b.id]);
      }
    };
    const msgAcc = b.accountSleutel.startsWith('google:')
      ? b.accountSleutel.slice(7) || defaultAccountId
      : b.accountSleutel;
    const rijBijlagen = attachmentsByMessage[`${msgAcc}:${b.id}`] || wvGeladenBijlagen[b.id] || [];
    const heeftEnigeBijlage = Boolean(b.heeftBijlage || rijBijlagen.length > 0);
    const rijBijlagenOpen = Boolean(wvSpeldBijlagenOpen[rijSleutel]);

    const openRijCtx = (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const batchIds = geselecteerd && selZichtbaar.length > 1 ? selZichtbaar : [b.id];
      const mailAdres = mailAdressenUitTekst(b.van)[0] || '';
      setCtxMenu({
        x: e.clientX,
        y: e.clientY,
        titel: (b.onderwerp || t('Без теми', 'Geen onderwerp')).slice(0, 48),
        acties: [
          {
            id: 'toggle-inline',
            label: isUitgeklapt
              ? t('Згорнути лист у цьому вікні', 'Bericht hier inklappen')
              : t('Розгорнути лист тут', 'Bericht hier uitklappen'),
            icoon: isUitgeklapt ? <ChevronsDownUp size={14} /> : <MailOpen size={14} />,
            opKlik: wisselRijUitklappen,
          },
          {
            id: 'open',
            label: t('Відкрити лист у читачі', 'Bericht in lezer openen'),
            icoon: <Mail size={14} />,
            opKlik: () => openBerichtVanuitGroepVenster(vensterGroepId, b),
          },
          {
            id: 'open-mini',
            label: t('Відкрити в окремому вікні (↗)', 'In apart mini-venster openen'),
            icoon: <AppWindow size={14} />,
            opKlik: () => openBerichtMiniVanuitGroep(b, groep),
          },
          {
            id: 'reply-msg',
            label: t('Відповісти на лист внизу', 'Bericht onderaan beantwoorden'),
            icoon: <Reply size={14} />,
            opKlik: () =>
              setAntwoordSignaalPerGroep((prev) => ({
                ...prev,
                [vensterGroepId]: {
                  n: (prev[vensterGroepId]?.n || 0) + 1,
                  doel: 'bericht',
                  bericht: b,
                },
              })),
          },
          {
            id: 'reply-grp',
            label: t(`Відповісти групі «${groep.naam}»`, `Groep ‘${groep.naam}’ beantwoorden`),
            icoon: <Send size={14} />,
            opKlik: () =>
              setAntwoordSignaalPerGroep((prev) => ({
                ...prev,
                [vensterGroepId]: {
                  n: (prev[vensterGroepId]?.n || 0) + 1,
                  doel: gid !== vensterGroepId ? 'subgroep' : 'groep',
                  subgroepId: gid !== vensterGroepId ? gid : undefined,
                  bericht: b,
                },
              })),
          },
          {
            id: 'stage',
            label: t(`Додати до відповіді (${batchIds.length})`, `Aan antwoord toevoegen (${batchIds.length})`),
            icoon: <Reply size={14} />,
            opKlik: () => mailGroepenWerkruimteBeheer.voegBerichtenToeAanMandje(batchIds),
          },
          {
            id: 'fwd-msg',
            label: t('Переслати лист…', 'Bericht doorsturen…'),
            icoon: <ExternalLink size={14} />,
            opKlik: () => openOpstelDoorsturenBericht({ bericht: b, taal }),
          },
          {
            id: 'fwd-grp',
            label: t(`Переслати у групу «${groep.naam}»`, `Doorsturen naar ‘${groep.naam}’`),
            icoon: <Send size={14} />,
            scheiderErna: true,
            opKlik: () =>
              openOpstelVoorGroep({
                groepId: groep.id,
                groepNaam: groep.naam,
                bericht: b,
                taal,
              }),
          },
          {
            id: 'copy-subj',
            label: t('Копіювати тему', 'Onderwerp kopiëren'),
            icoon: <Copy size={14} />,
            opKlik: () => void schrijfSysteemKlembord(b.onderwerp || ''),
          },
          {
            id: 'copy-email',
            label: t('Копіювати email відправника', 'E-mail van afzender kopiëren'),
            icoon: <Copy size={14} />,
            uitgeschakeld: !mailAdres,
            scheiderErna: true,
            opKlik: () => void schrijfSysteemKlembord(mailAdres),
          },
          {
            id: 'cut',
            label: t(`Вирізати для перенесення (${batchIds.length})`, `Knippen (${batchIds.length})`),
            icoon: <Scissors size={14} />,
            opKlik: () => zetKlembordVanSelectie(gid, groep.naam, batchIds, 'knippen'),
          },
          {
            id: 'remove',
            label: t(`Прибрати з «${groep.naam}»`, `Uit ‘${groep.naam}’ halen`),
            icoon: <Trash2 size={14} />,
            gevaar: true,
            opKlik: () => void verwijderSelectieUitGroep(gid, batchIds),
          },
        ],
      });
    };

    return (
      <Fragment key={`${gid}:${b.id}`}>
        <div
          data-mail-drop-bericht={b.id}
          data-mail-drop-onderwerp={b.onderwerp || ''}
          className={[
            'mail-werk-venster-rij',
            b.ongelezen ? 'is-ongelezen' : '',
            ontkoppeld ? 'mail-rij-ontkoppeld' : '',
            geselecteerd ? 'is-geselecteerd' : '',
            geknipt ? 'is-geknipt' : '',
            isSleepBron ? 'is-sleep-bron' : '',
            isUitgeklapt ? 'is-uitgeklapt' : '',
            sleepOverBerichtId === `${gid}:${b.id}` ? 'is-sleep-doel' : '',
          ].filter(Boolean).join(' ')}
          onContextMenu={openRijCtx}
          onClick={(e) => {
            const el = e.target as HTMLElement;
            if (e.defaultPrevented || el.closest('button,a,input,label,select,[role=menu],[role=menuitem],.mail-rij-sleep-greep,.mail-rij-avatar-greep,.mail-kanaal-info-knop')) return;
            const nativeSel = typeof window.getSelection === 'function' ? String(window.getSelection()?.toString() || '').trim() : '';
            if (nativeSel.length > 1) return;
            if (e.ctrlKey || e.metaKey || e.shiftKey) {
              e.preventDefault();
              wisselRijSelectie(vensterGroepId, b.id, lijstVoorShift, e.shiftKey);
              return;
            }
            mailGroepenWerkruimteBeheer.zetActieveBron({ soort: 'groep', groepId: vensterGroepId });
            openBerichtVanuitGroepVenster(vensterGroepId, b);
          }}
          onPointerDown={(e) => {
            if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
            if ((e.target as HTMLElement | null)?.closest('button,a,.mail-rij-sleep-greep,.mail-rij-avatar-greep')) return;
            const batch = geselecteerd && selZichtbaar.length > 1 ? lijstVoorShift.filter((x) => selSet.has(x.id)) : [b];
            const meta = verzamelMetaVoorIds(batch.map((x) => x.id));
            startAanraakRijHoldSleep(e, {
              label: batch.length > 1 ? t(`${batch.length} листів`, `${batch.length} berichten`) : (b.onderwerp || t('Лист', 'Bericht')),
              payload: () => ({
                soort: 'berichten',
                berichtIds: batch.map((x) => x.id),
                onderwerpen: batch.map((x) => x.onderwerp || t('Без теми', 'Geen onderwerp')),
                ...(Object.keys(meta).length ? { berichtenMeta: meta } : {}),
                bronGroepId: gid,
                bronGroepNaam: groep.naam,
              }),
              onDropOpGroep: (doelId, p) => void verwerkDropOpGroep(doelId, p),
            });
          }}
          onDragOver={(e) => {
            e.preventDefault();
            e.stopPropagation();
            const sleepSoort = staat.actieveSleep?.soort;
            if (sleepSoort === 'hele-groep') {
              const slot = vindInvoegSlotOpPunt(e.clientX, e.clientY, {
                payloadSoort: 'hele-groep',
                bronGroepId: staat.actieveSleep?.bronGroepId,
              });
              setSleepOverBerichtId('');
              if (slot?.soort === 'tussen-subgroepen') {
                toonInvoegLijn(slot.lineLeft, slot.lineWidth, slot.lineTop, t(`↳ Вставити підгрупу в «${slot.ouderGroepNaam}» тут`, `↳ Subgroep hier in ‘${slot.ouderGroepNaam}’`));
                return;
              }
              verbergInvoegLijn();
              if (slot?.soort === 'doel-element' && slot.enclosingGroepId) {
                setSleepOverId(slot.enclosingGroepId);
              }
              return;
            }
            const rect = e.currentTarget.getBoundingClientRect();
            const zone = bepaalRijDropZone(rect, e.clientY);
            if (zone === 'boven' || zone === 'onder') {
              setSleepOverBerichtId('');
              toonInvoegLijn(
                rect.left,
                rect.width,
                zone === 'boven' ? rect.top - 2 : rect.bottom + 1,
                t(`↕ Вставити у «${groep.naam}» тут`, `↕ Hier in ‘${groep.naam}’ plaatsen`),
              );
            } else {
              verbergInvoegLijn();
              if (sleepOverBerichtId !== `${gid}:${b.id}`) setSleepOverBerichtId(`${gid}:${b.id}`);
            }
            if (e.dataTransfer) e.dataTransfer.dropEffect = staat.sleepModus === 'kopieren' ? 'copy' : 'move';
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node)) {
              if (sleepOverBerichtId === `${gid}:${b.id}`) setSleepOverBerichtId('');
            }
          }}
          onDrop={(e) => {
            e.preventDefault();
            e.stopPropagation();
            const rect = e.currentTarget.getBoundingClientRect();
            const zone = bepaalRijDropZone(rect, e.clientY);
            const payload = leesMailSleepGegevens(e.dataTransfer);
            const slot = payload?.soort === 'hele-groep'
              ? vindInvoegSlotOpPunt(e.clientX, e.clientY, { payloadSoort: 'hele-groep', bronGroepId: payload.bronGroepId })
              : null;
            verbergInvoegLijn();
            setSleepOverBerichtId('');
            setSleepOverId('');
            mailGroepenWerkruimteBeheer.zetActieveSleep(null);
            if (!payload) return;
            if (payload.soort === 'hele-groep') {
              if (slot?.soort === 'tussen-subgroepen' && payload.bronGroepId) {
                void plaatsGroepTussenSubgroepen(slot.ouderGroepId, payload.bronGroepId, slot.ankerSubId, slot.zone, false);
                return;
              }
              if (vensterGroepId !== gid && vensterGroepId !== payload.bronGroepId) {
                mailGroepenWerkruimteBeheer.openDropKeuze(payload, { soort: 'groep', doelGroepId: vensterGroepId, voorgesteldSubgroepId: gid });
                return;
              }
              verwerkDropOpGroep(gid, payload);
              return;
            }
            if (!payload.berichtIds.length) return;
            if (payload.soort === 'berichten' && payload.berichtIds.length === 1 && payload.berichtIds[0] === b.id) return;
            if ((zone === 'boven' || zone === 'onder') && payload.soort === 'berichten') {
              void plaatsOpRijPositie(payload, gid, b.id, zone);
              return;
            }
            mailGroepenWerkruimteBeheer.openDropKeuze(payload, { soort: 'bericht', doelBerichtId: b.id, doelGroepId: gid });
          }}
        >
          <button
            type="button"
            className={`mail-wv-rij-vouw${isUitgeklapt ? ' is-open' : ''}`}
            data-mail-wv-rij-vouw={b.id}
            aria-expanded={isUitgeklapt}
            title={isUitgeklapt ? t('Згорнути вміст листа', 'Bericht inklappen') : t('Розгорнути лист у цьому вікні', 'Bericht in dit venster uitklappen')}
            aria-label={isUitgeklapt ? t('Згорнути вміст листа', 'Bericht inklappen') : t('Розгорнути лист у цьому вікні', 'Bericht in dit venster uitklappen')}
            onClick={(e) => {
              e.stopPropagation();
              wisselRijUitklappen();
            }}
          >
            {isUitgeklapt ? <ChevronDown size={13} aria-hidden="true" /> : <ChevronRight size={13} aria-hidden="true" />}
          </button>

          <button
            type="button"
            className={geselecteerd ? 'mail-rij-avatar-greep is-geselecteerd' : 'mail-rij-avatar-greep'}
          style={{ backgroundColor: geselecteerd ? undefined : avBg }}
          aria-pressed={geselecteerd}
          aria-label={`${t('Вибрати лист', 'Bericht selecteren')}: ${b.onderwerp || b.id}`}
          title={t('Натисніть — обрати (Shift — діапазон); утримайте або потягніть — перенести', 'Klik: selecteren (Shift: bereik); houd vast of sleep: verplaatsen')}
          draggable
          data-mail-avatar-greep="1"
          onPointerDown={(e) => {
            const batch = geselecteerd && selZichtbaar.length > 1 ? lijstVoorShift.filter((x) => selSet.has(x.id)) : [b];
            const meta = verzamelMetaVoorIds(batch.map((x) => x.id));
            startAvatarHoldSleep(e, {
              label: batch.length > 1 ? t(`${batch.length} листів`, `${batch.length} berichten`) : (b.onderwerp || t('Лист', 'Bericht')),
              payload: () => ({
                soort: 'berichten',
                berichtIds: batch.map((x) => x.id),
                onderwerpen: batch.map((x) => x.onderwerp || t('Без теми', 'Geen onderwerp')),
                ...(Object.keys(meta).length ? { berichtenMeta: meta } : {}),
                bronGroepId: gid,
                bronGroepNaam: groep.naam,
              }),
              onDropOpGroep: (doelId, p) => void verwerkDropOpGroep(doelId, p),
            });
          }}
          onDragStart={(e) => {
            markeerAvatarGreep(e.currentTarget, true);
            const batch = geselecteerd && selZichtbaar.length > 1 ? lijstVoorShift.filter((x) => selSet.has(x.id)) : [b];
            const rij = e.currentTarget.closest('.mail-werk-venster-rij');
            if (rij && e.dataTransfer?.setDragImage) e.dataTransfer.setDragImage(rij, 24, 18);
            const meta = verzamelMetaVoorIds(batch.map((x) => x.id));
            zetMailSleepGegevens(e.dataTransfer, {
              soort: 'berichten',
              berichtIds: batch.map((x) => x.id),
              onderwerpen: batch.map((x) => x.onderwerp || t('Без теми', 'Geen onderwerp')),
              ...(Object.keys(meta).length ? { berichtenMeta: meta } : {}),
              bronGroepId: gid,
              bronGroepNaam: groep.naam,
            }, e.currentTarget);
          }}
          onDragEnd={(e) => {
            markeerAvatarGreep(e.currentTarget, false);
            verbergInvoegLijn();
            mailGroepenWerkruimteBeheer.zetActieveSleep(null);
          }}
          onClick={(e) => {
            e.stopPropagation();
            wisselRijSelectie(vensterGroepId, b.id, lijstVoorShift, e.shiftKey);
          }}
        >
          {geselecteerd ? (
            <Check size={15} aria-hidden="true" />
          ) : (
            <AfzenderFoto
              adres={mailAdressenUitTekst(b.van)[0] || b.van}
              naam={korteAfzender(b.van)}
              maat={32}
            />
          )}
          <span className="mail-rij-avatar-merk" aria-hidden="true">
            <Merk merk={b.merk || 'gmail'} naam={b.accountAdres || b.aanbieder} maat={13} vorm="rond" />
          </span>
          <span className="mail-avatar-greep-laag" aria-hidden="true">
            <GripVertical size={15} aria-hidden="true" />
          </span>
        </button>

        <div className="mail-werk-venster-rij-kern">
          <div className="mail-wv-rij-boven">
            <strong className="mail-selecteerbare-tekst">{b.onderwerp || t('Без теми', 'Geen onderwerp')}</strong>
            <span className="mail-wv-rij-tijd">
              {heeftEnigeBijlage ? (
                <button
                  type="button"
                  className={`mail-bijlage-speld-pil is-mini${rijBijlagenOpen ? ' is-open' : ''}`}
                  data-wv-speld-toggle="1"
                  aria-expanded={rijBijlagenOpen}
                  aria-label={rijBijlagenOpen ? t('Згорнути вкладення', 'Bijlagen inklappen') : t('Показати вкладення', 'Bijlagen tonen')}
                  title={rijBijlagen.length ? t(`Вкладень: ${rijBijlagen.length}`, `Bijlagen: ${rijBijlagen.length}`) : t('Показати вкладення', 'Bijlagen tonen')}
                  onClick={(e) => {
                    e.stopPropagation();
                    void wisselWvRijBijlagen(b, rijSleutel, rijBijlagen, msgAcc);
                  }}
                >
                  <Paperclip size={11} aria-hidden="true" />
                  {rijBijlagen.length > 0 && <b>{rijBijlagen.length}</b>}
                </button>
              ) : null}
              <MailSlimmeDatum
                timestamp={b.ontvangenOp}
                lang={taal}
                dateMode={dateMode}
              />
            </span>
          </div>
          <small className="mail-selecteerbare-tekst mail-wv-rij-meta">
            <span className="mail-wv-rij-afz">{korteAfzender(b.van)}</span>
            {b.uittreksel ? <span className="mail-wv-rij-snip"> — {b.uittreksel}</span> : null}
          </small>
          {heeftEnigeBijlage && rijBijlagenOpen && (
            <div className="mail-wv-rij-bijlage-strook" onClick={(e) => e.stopPropagation()}>
              {wvSpeldLaden[b.id] && !rijBijlagen.length ? (
                <small>{t('Завантажуємо вкладення…', 'Bijlagen laden…')}</small>
              ) : rijBijlagen.length > 0 ? (
                <Suspense fallback={null}>
                  <MailAttachmentStrip
                    items={rijBijlagen}
                    density={density}
                    presentation={profile?.attachmentPresentation === 'compact' ? 'compact' : 'preview'}
                    showName={profile?.showAttachmentName ?? true}
                    showSize={profile?.showAttachmentSize ?? true}
                    showTypeIcon={profile?.showAttachmentTypeIcon ?? true}
                    typeIconPosition={profile?.attachmentTypeIconPosition || 'before-name'}
                    messageId={b.id}
                    loadingKey=""
                    cacheScope={attachmentCacheScope ? attachmentCacheScope(msgAcc) : `acct:${msgAcc}`}
                    cacheVersion={attachmentCacheVersion}
                    allowCachedPreview={density === 'normal' || density === 'bulky'}
                    hoverPreview={Boolean(opAttachmentHoverPreview)}
                    hoverPreviewLang={taal}
                    onHoverPreviewLoad={
                      opAttachmentHoverPreview
                        ? (item) => opAttachmentHoverPreview(b.id, item, msgAcc)
                        : undefined
                    }
                    onOpen={(item) => opOpenAttachment?.(b.id, item, rijBijlagen, msgAcc)}
                  />
                </Suspense>
              ) : (
                <small>{t('У листі є вкладення (відкрийте лист для деталей).', 'Bericht bevat bijlagen.')}</small>
              )}
            </div>
          )}
        </div>

        {ontkoppeld && (
          <button
            type="button"
            className="mail-kanaal-info-knop is-mini"
            title={t('Канал відключено — подробиці та перевхід', 'Kanaal losgekoppeld — details en herstellen')}
            aria-label={`${t('Статус каналу', 'Kanaalstatus')}: ${b.accountAdres}`}
            onClick={(e) => {
              e.stopPropagation();
              setKanaalInfo({
                kanaalSleutel: b.accountSleutel,
                email: b.accountAdres,
                merk: b.merk || 'imap',
                aanbieder: b.aanbieder,
                status: b.kanaalStatus,
                ankerRect: e.currentTarget.getBoundingClientRect(),
              });
            }}
          >
            <Info size={13} aria-hidden="true" />
          </button>
        )}

        {vastgehoudenSleep && !isSleepBron && (
          <button
            type="button"
            className="mail-rij-plaats-hier"
            title={t('Нанести сюди', 'Hier plaatsen')}
            onClick={(e) => {
              e.stopPropagation();
              mailGroepenWerkruimteBeheer.plaatsVastgehoudenOpDoel({ soort: 'bericht', doelBerichtId: b.id, doelGroepId: gid });
            }}
          >
            ⊕ {t('Нанести', 'Plaatsen')}
          </button>
        )}

        <MailRowQuickActions
          lang={taal}
          rijNaam={`${korteAfzender(b.van)} · ${b.onderwerp || t('Без теми', 'Geen onderwerp')}`}
          busy={wvActieBezig}
          profile={quickActions || defaultMailRowQuickActionsPreference.default}
          unread={Boolean(b.ongelezen)}
          starred={Boolean(b.ster)}
          classificationKind="people"
          classificationManual=""
          classificationReason=""
          classificationSender={mailAdressenUitTekst(b.van)[0] || b.van || ''}
          unsubscribeAvailable={false}
          snoozedUntil={snoozedUntilPerId?.get(b.id) || 0}
          providerSnoozed={false}
          attentionKind={(b.labelIds || []).includes('IMPORTANT') ? 'important' : 'ordinary'}
          groepen={
            opWijzigLeden
              ? groepen.map((g) => {
                  const gLeden = lidmaatschap?.perGroep.get(g.id) as ReadonlySet<string> | readonly string[] | undefined;
                  const inGroep = Array.isArray(gLeden)
                    ? gLeden.includes(b.id)
                    : gLeden instanceof Set
                      ? gLeden.has(b.id)
                      : false;
                  return {
                    id: g.id,
                    naam: g.naam,
                    kleur: g.kleur,
                    inGroep,
                  };
                })
              : undefined
          }
          opWisselGroep={
            opWijzigLeden
              ? (doelGid, naarIn) => {
                  void opWijzigLeden({
                    soort: 'berichten',
                    waarden: [b.id],
                    berichtenMeta: verzamelMetaVoorIds([b.id]),
                    ...(naarIn
                      ? { toevoegenGroepIds: [doelGid] }
                      : { verwijderenGroepIds: [doelGid], uitsluitenBijVerwijderen: true }),
                  });
                }
              : undefined
          }
          onAction={(action) => void voerWvBulkActie(vensterGroepId, [b.id], action)}
          onSelect={() => wisselRijSelectie(vensterGroepId, b.id, lijstVoorShift, false)}
          onStar={() => void voerWvBulkActie(vensterGroepId, [b.id], b.ster ? 'unstar' : 'star')}
          onClassifySender={() => {}}
          onPromoteMessage={() => {}}
          onPromoteSender={() => {}}
          onSnooze={(until) => void opUitstelBerichten?.(b, until)}
          onCancelSnooze={() => void opUitstelBerichten?.(b, 0)}
          onUnsubscribe={() => {}}
          onAttention={(kind) =>
            void voerWvBulkActie(vensterGroepId, [b.id], kind === 'important' ? 'important' : 'unimportant')
          }
          onVoorbeeld={
            opVoorbeeldBericht
              ? () => opVoorbeeldBericht(b)
              : () => openBerichtVanuitGroepVenster(vensterGroepId, b)
          }
          tweedeRijAantal={3}
          tweedeRij={
            <>
              <MailGroepAntwoordMenuKnop
                taal={taal}
                weergave="icoon"
                icoonMaat={13}
                className="mail-row-tweede-rij-knop is-eerste-tweede-rij mail-wv-rij-antwoord-actie"
                actiefInMandje={staat.antwoordMandje.berichtIds.includes(b.id)}
                knopTitel={t('Відповісти або переслати лист', 'Bericht beantwoorden of doorsturen')}
                menuTitel={b.onderwerp || groep.naam}
                dataAttributen={{
                  'data-mail-wv-rij-antwoord': b.id,
                  'data-tweede-rij': '1',
                  'data-row-eigen': 'true',
                  'data-tooltip': t('Відповісти або переслати лист', 'Bericht beantwoorden of doorsturen'),
                  'data-tooltip-placement': 'below',
                }}
                opties={[
                  {
                    id: 'antwoord-bericht',
                    label: t('Відповісти на лист', 'Bericht beantwoorden'),
                    icoon: 'antwoord-bericht',
                    opKlik: () =>
                      setAntwoordSignaalPerGroep((prev) => ({
                        ...prev,
                        [vensterGroepId]: {
                          n: (prev[vensterGroepId]?.n || 0) + 1,
                          doel: 'bericht',
                          bericht: b,
                        },
                      })),
                  },
                  ...(gid !== vensterGroepId
                    ? [
                        {
                          id: 'antwoord-subgroep',
                          label: t(`Відповісти підгрупі «${groep.naam}»`, `Subgroep ‘${groep.naam}’ beantwoorden`),
                          icoon: 'antwoord-subgroep' as const,
                          opKlik: () =>
                            setAntwoordSignaalPerGroep((prev) => ({
                              ...prev,
                              [vensterGroepId]: {
                                n: (prev[vensterGroepId]?.n || 0) + 1,
                                doel: 'subgroep',
                                subgroepId: gid,
                                bericht: b,
                              },
                            })),
                        },
                      ]
                    : []),
                  {
                    id: 'antwoord-groep',
                    label: t('Відповісти всій групі', 'Hele groep beantwoorden'),
                    icoon: 'antwoord-groep',
                    opKlik: () =>
                      setAntwoordSignaalPerGroep((prev) => ({
                        ...prev,
                        [vensterGroepId]: {
                          n: (prev[vensterGroepId]?.n || 0) + 1,
                          doel: 'groep',
                          bericht: b,
                        },
                      })),
                  },
                  {
                    id: 'doorsturen-bericht',
                    label: t('Переслати лист…', 'Bericht doorsturen…'),
                    icoon: 'doorsturen-bericht',
                    scheiderErvoor: true,
                    opKlik: () => openOpstelDoorsturenBericht({ bericht: b, taal }),
                  },
                  {
                    id: 'doorsturen-groep',
                    label: t(`Переслати лист у «${groep.naam}»`, `Doorsturen naar ‘${groep.naam}’`),
                    icoon: 'doorsturen-groep',
                    opKlik: () =>
                      openOpstelVoorGroep({
                        groepId: gid,
                        groepNaam: groep.naam,
                        bericht: b,
                        taal,
                      }),
                  },
                  {
                    id: 'mandje',
                    label: staat.antwoordMandje.berichtIds.includes(b.id)
                      ? t('Прибрати лист із відповіді (✓)', 'Uit selectie halen (✓)')
                      : t('Додати лист до відповіді (+↩)', 'Aan antwoord toevoegen (+↩)'),
                    icoon: 'mandje',
                    actief: staat.antwoordMandje.berichtIds.includes(b.id),
                    scheiderErvoor: true,
                    opKlik: () => mailGroepenWerkruimteBeheer.wisselBerichtenInMandje([b.id]),
                  },
                ]}
              />

              <button
                type="button"
                className="mail-row-tweede-rij-knop mail-wv-mini-open-actie"
                data-tweede-rij="1"
                data-row-eigen="true"
                data-tooltip={t('Винести цей лист в окреме мале вікно', 'Dit bericht in een eigen venster openen')}
                data-tooltip-placement="below"
                aria-label={t('Винести лист у вікно', 'Bericht in venster')}
                onClick={(e) => {
                  e.stopPropagation();
                  openBerichtMiniVanuitGroep(b, groep);
                }}
              >
                <AppWindow size={13} aria-hidden="true" />
              </button>

              <button
                type="button"
                className="mail-row-tweede-rij-knop mail-werk-venster-verwijder"
                data-tweede-rij="1"
                data-row-eigen="true"
                data-tooltip={t(`Прибрати лист із «${groep.naam}»`, `Uit ‘${groep.naam}’ halen`)}
                data-tooltip-placement="below"
                aria-label={t('Прибрати лист із цієї групи', 'Bericht uit deze groep halen')}
                onClick={(e) => {
                  e.stopPropagation();
                  void verwijderSelectieUitGroep(gid, [b.id]);
                }}
              >
                <X size={13} aria-hidden="true" />
              </button>
            </>
          }
          extraMenuActies={(sluitMenu) => {
            const inMandjeMsg = staat.antwoordMandje.berichtIds.includes(b.id);
            return (
              <section
                className="mail-row-bundel-menu-sectie"
                role="group"
                aria-label={t('Дії у групі', 'Groepsacties')}
              >
                <small className="mail-row-groepen-titel">{t('Дії у групі', 'Groepsacties')}</small>
                <button
                  type="button"
                  className="mail-row-action-menu-item"
                  role="menuitem"
                  onClick={() => {
                    sluitMenu();
                    wisselRijUitklappen();
                  }}
                >
                  <MailOpen size={14} aria-hidden="true" />
                  <span>
                    {isUitgeklapt
                      ? t('Згорнути лист у вікні', 'Bericht inklappen')
                      : t('Розгорнути лист тут', 'Bericht hier uitklappen')}
                  </span>
                </button>
                <button
                  type="button"
                  className="mail-row-action-menu-item"
                  role="menuitem"
                  onClick={() => {
                    sluitMenu();
                    mailGroepenWerkruimteBeheer.wisselBerichtenInMandje([b.id]);
                  }}
                >
                  <MailPlus size={14} aria-hidden="true" />
                  <span>
                    {inMandjeMsg
                      ? t('Прибрати з відповіді (✓)', 'Uit selectie halen (✓)')
                      : t('Додати до відповіді (+↩)', 'Aan antwoord toevoegen (+↩)')}
                  </span>
                </button>
                <button
                  type="button"
                  className="mail-row-action-menu-item"
                  role="menuitem"
                  onClick={() => {
                    sluitMenu();
                    void verwijderSelectieUitGroep(gid, [b.id]);
                  }}
                >
                  <X size={14} aria-hidden="true" />
                  <span>{t(`Прибрати з «${groep.naam}»`, `Uit ‘${groep.naam}’ halen`)}</span>
                </button>
              </section>
            );
          }}
        />
        </div>
        {isUitgeklapt && (
          <div className="mail-wv-uitgeklapt-paneel" data-mail-wv-uitgeklapt={b.id}>
            <MailVensterPostActieBalk
              compact
              taal={taal}
              busy={wvActieBezig}
              berichten={[b]}
              beschikbareLabels={beschikbareLabels}
              groepen={groepen}
              lidmaatschapPerGroep={lidmaatschap?.perGroep}
              snoozedUntil={snoozedUntilPerId?.get(b.id) || 0}
              zoekOpen={Boolean(wvZoekOpen[rijSleutel])}
              zoekTerm={wvZoekPerRow[rijSleutel] || ''}
              onToggleZoek={() => setWvZoekOpen((p) => ({ ...p, [rijSleutel]: !p[rijSleutel] }))}
              onChangeZoek={(v) => setWvZoekPerRow((p) => ({ ...p, [rijSleutel]: v }))}
              onActie={(ids, act, lbl) => voerWvBulkActie(vensterGroepId, ids, act, lbl)}
              onSnooze={opUitstelBerichten ? (until) => opUitstelBerichten(b, until) : undefined}
              onWijzigGroepLeden={
                opWijzigLeden
                  ? (opts) => opWijzigLeden({ ...opts, soort: 'berichten' })
                  : undefined
              }
              onBrugBerichten={opBrugBerichten}
              onToggleAdresInfo={() => setWvAdresInfoSig((p) => ({ ...p, [rijSleutel]: (p[rijSleutel] || 0) + 1 }))}
              onSaveBericht={opSaveBericht}
              onDruk={() => setWvPrintSig((p) => ({ ...p, [rijSleutel]: (p[rijSleutel] || 0) + 1 }))}
              onDownloadEml={() => setWvEmlSig((p) => ({ ...p, [rijSleutel]: (p[rijSleutel] || 0) + 1 }))}
            />
            <MailVensterUitgeklaptBericht
              taal={taal}
              bericht={b}
              alleBerichten={alleBerichten}
              groepen={groepen}
              lidmaatschapPerGroep={lidmaatschap?.perGroep}
              actieveGroep={groepPerId.get(vensterGroepId) || groep}
              actieveSubgroep={gid !== vensterGroepId ? groep : null}
              kanalen={kanalenLijst}
              beschikbareLabels={beschikbareLabels}
              context={context}
              defaultAccountId={defaultAccountId}
              density={density}
              profile={profile}
              attachmentsByMessage={attachmentsByMessage}
              attachmentCacheScope={attachmentCacheScope}
              attachmentCacheVersion={attachmentCacheVersion}
              zoekTerm={wvZoekPerRow[rijSleutel] || ''}
              externAdresInfoSignal={wvAdresInfoSig[rijSleutel] || 0}
              externPrintSignal={wvPrintSig[rijSleutel] || 0}
              externEmlSignal={wvEmlSig[rijSleutel] || 0}
              verbergKop
              opMarkeerGelezen={markeerGelezenStil}
              onActie={(ids, act, lbl) => voerWvBulkActie(vensterGroepId, ids, act, lbl)}
              onOpenGroepVenster={(id) => mailGroepenWerkruimteBeheer.openGroepVenster(id)}
              onOpenGroepLezer={(id) => {
                mailGroepenWerkruimteBeheer.openGroepInLezer(id);
                mailGroepenWerkruimteBeheer.sluitGroepVenster(vensterGroepId);
              }}
              onOpenBerichtInLezer={(item) => openBerichtVanuitGroepVenster(vensterGroepId, item)}
              onOpenBerichtInVenster={(item) => openBerichtMiniVanuitGroep(item, groep)}
              onAntwoordGroep={(targetGid, item) =>
                setAntwoordSignaalPerGroep((prev) => ({
                  ...prev,
                  [vensterGroepId]: {
                    n: (prev[vensterGroepId]?.n || 0) + 1,
                    doel: 'groep',
                    subgroepId: targetGid !== vensterGroepId ? targetGid : undefined,
                    bericht: item || b,
                  },
                }))
              }
              onAntwoordSubgroep={(subId, item) =>
                setAntwoordSignaalPerGroep((prev) => ({
                  ...prev,
                  [vensterGroepId]: {
                    n: (prev[vensterGroepId]?.n || 0) + 1,
                    doel: 'subgroep',
                    subgroepId: subId,
                    bericht: item || b,
                  },
                }))
              }
              onHerverbindKanaal={opHerverbindKanaal ? (sl) => opHerverbindKanaal(sl) : undefined}
              onOpenAttachment={opOpenAttachment}
              onSaveAttachment={opSaveAttachment}
              onDownloadAttachment={opDownloadAttachment}
              onSaveAlleBijlagen={opSaveAlleBijlagen}
            />
          </div>
        )}
      </Fragment>
    );
  };

  return (
    <>
      {sleepStrook && createPortal(
        <div
          className={`mail-sleep-doel-strook${isVastgehoudenStrook ? ' is-vastgehouden' : ''}`}
          data-mail-sleep-dock="1"
          role="region"
          aria-label={t('Швидкі цілі для перетягування', 'Snelle sleepdoelen')}
          style={{ position: 'fixed', top: '56px', left: '10px', right: '10px', zIndex: 205000 }}
        >
          {isVastgehoudenStrook && vastgehoudenSleep && (
            <span
              className="mail-sleep-verder-greep"
              draggable
              onPointerDown={(e) => {
                startAanraakGroepSleep(e, {
                  startDirect: true,
                  label: vastgehoudenSleep.label,
                  payload: () => vastgehoudenSleep,
                  onDropOpGroep: (doelId, p) => void verwerkDropOpGroep(doelId, p),
                });
              }}
              onDragStart={(e) => zetMailSleepGegevens(e.dataTransfer, vastgehoudenSleep, e.currentTarget)}
              onDragEnd={() => mailGroepenWerkruimteBeheer.zetActieveSleep(null)}
            >
              <GripVertical size={13} aria-hidden="true" />
              <span>{t('⠿ Тягнути далі', '⠿ Verder slepen')}</span>
            </span>
          )}
          <span className="mail-sleep-doel-kop">
            {!isVastgehoudenStrook && <GripVertical size={13} aria-hidden="true" />}
            <span>
              {isVastgehoudenStrook && vastgehoudenSleep
                ? t(`✋ Утримується: ${vastgehoudenSleep.label}`, `✋ Vastgehouden: ${vastgehoudenSleep.label}`)
                : sleepStrook.soort === 'hele-groep'
                  ? t(`Група (${sleepStrook.berichtIds.length})`, `Groep (${sleepStrook.berichtIds.length})`)
                  : t(`Листів: ${sleepStrook.berichtIds.length}`, `Berichten: ${sleepStrook.berichtIds.length}`)}
            </span>
          </span>
          <button
            type="button"
            data-mail-drop-nieuwe-groep="1"
            className={`mail-sleep-doel-pil is-nieuw${sleepDockDoel === 'nieuw' ? ' is-sleep-doel' : ''}`}
            onClick={() => {
              if (!isVastgehoudenStrook || !vastgehoudenSleep) return;
              if (opNieuweGroep) {
                mailGroepenWerkruimteBeheer.wisVastgehoudenSleep();
                opNieuweGroep(null, vastgehoudenSleep);
              } else {
                mailGroepenWerkruimteBeheer.plaatsVastgehoudenOpDoel({ soort: 'nieuwe-groep' });
              }
            }}
            onDragOver={(e) => { e.preventDefault(); if (sleepDockDoel !== 'nieuw') setSleepDockDoel('nieuw'); }}
            onDragLeave={() => { if (sleepDockDoel === 'nieuw') setSleepDockDoel(''); }}
            onDrop={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setSleepDockDoel('');
              mailGroepenWerkruimteBeheer.zetActieveSleep(null);
              const payload = leesMailSleepGegevens(e.dataTransfer);
              if (payload?.berichtIds.length) {
                if (opNieuweGroep) opNieuweGroep(null, payload);
                else mailGroepenWerkruimteBeheer.openDropKeuze(payload, { soort: 'nieuwe-groep' });
              }
            }}
          >
            <Plus size={13} aria-hidden="true" />
            <span>{t('Нова група', 'Nieuwe groep')}</span>
          </button>
          {groepen.map((g) => (
            <button
              key={`dock:${g.id}`}
              type="button"
              data-mail-drop-groep={g.id}
              data-mail-drop-groep-naam={g.naam}
              className={`mail-sleep-doel-pil${sleepDockDoel === `g:${g.id}` ? ' is-sleep-doel' : ''}`}
              onClick={() => {
                if (isVastgehoudenStrook) {
                  mailGroepenWerkruimteBeheer.plaatsVastgehoudenOpDoel({ soort: 'groep', doelGroepId: g.id });
                }
              }}
              onDragOver={(e) => { e.preventDefault(); if (sleepDockDoel !== `g:${g.id}`) setSleepDockDoel(`g:${g.id}`); }}
              onDragLeave={() => { if (sleepDockDoel === `g:${g.id}`) setSleepDockDoel(''); }}
              onDrop={(e) => {
                e.preventDefault();
                e.stopPropagation();
                void verwerkDropOpGroep(g.id, leesMailSleepGegevens(e.dataTransfer));
              }}
            >
              <GroepIcoonWeergave icoon={g.icoon} kleur={g.kleur} eigenLogos={staat.eigenLogos} maat={14} taal={taal} />
              <span>{g.naam}</span>
            </button>
          ))}
          {sleepStrook.soort === 'berichten' && (
            <>
              <span className="mail-sleep-doel-scheider" aria-hidden="true" />
              {dockMappen.map((m) => (
                <button
                  key={`dm:${m.sleutel}`}
                  type="button"
                  data-mail-drop-map={m.sleutel}
                  data-mail-drop-map-naam={m.naam}
                  className={`mail-sleep-doel-pil${sleepDockDoel === `m:${m.sleutel}` ? ' is-sleep-doel' : ''}`}
                  onClick={() => {
                    if (isVastgehoudenStrook) {
                      mailGroepenWerkruimteBeheer.plaatsVastgehoudenOpDoel({ soort: 'map', mapSleutel: m.sleutel, mapNaam: m.naam });
                    }
                  }}
                  onDragOver={(e) => { e.preventDefault(); if (sleepDockDoel !== `m:${m.sleutel}`) setSleepDockDoel(`m:${m.sleutel}`); }}
                  onDragLeave={() => { if (sleepDockDoel === `m:${m.sleutel}`) setSleepDockDoel(''); }}
                  onDrop={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setSleepDockDoel('');
                    mailGroepenWerkruimteBeheer.zetActieveSleep(null);
                    const payload = leesMailSleepGegevens(e.dataTransfer);
                    if (payload?.berichtIds.length) mailGroepenWerkruimteBeheer.behandelDropOpMap(m.sleutel, m.naam, payload);
                  }}
                >
                  {m.icoon === 'inbox' && <Inbox size={13} aria-hidden="true" />}
                  {m.icoon === 'star' && <Star size={13} aria-hidden="true" />}
                  {m.icoon === 'archive' && <Archive size={13} aria-hidden="true" />}
                  {m.icoon === 'trash' && <Trash2 size={13} aria-hidden="true" />}
                  <span>{m.naam}</span>
                </button>
              ))}
              {beschikbareLabels.map((lbl) => {
                const sleutel = `label:${lbl.id}`;
                return (
                  <button
                    key={`dl:${lbl.id}`}
                    type="button"
                    data-mail-drop-map={sleutel}
                    data-mail-drop-map-naam={lbl.naam}
                    className={`mail-sleep-doel-pil${sleepDockDoel === `m:${sleutel}` ? ' is-sleep-doel' : ''}`}
                    onClick={() => {
                      if (isVastgehoudenStrook) {
                        mailGroepenWerkruimteBeheer.plaatsVastgehoudenOpDoel({ soort: 'map', mapSleutel: sleutel, mapNaam: lbl.naam });
                      }
                    }}
                    onDragOver={(e) => { e.preventDefault(); if (sleepDockDoel !== `m:${sleutel}`) setSleepDockDoel(`m:${sleutel}`); }}
                    onDragLeave={() => { if (sleepDockDoel === `m:${sleutel}`) setSleepDockDoel(''); }}
                    onDrop={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setSleepDockDoel('');
                      mailGroepenWerkruimteBeheer.zetActieveSleep(null);
                      const payload = leesMailSleepGegevens(e.dataTransfer);
                      if (payload?.berichtIds.length) mailGroepenWerkruimteBeheer.behandelDropOpMap(sleutel, lbl.naam, payload);
                    }}
                  >
                    <Tag size={13} aria-hidden="true" />
                    <span>{lbl.naam}</span>
                  </button>
                );
              })}
            </>
          )}
          {isVastgehoudenStrook && (
            <button
              type="button"
              className="mail-sleep-annuleer-pil"
              onClick={() => mailGroepenWerkruimteBeheer.wisVastgehoudenSleep()}
            >
              × {t('Скасувати', 'Annuleren')}
            </button>
          )}
        </div>,
        document.body,
      )}

      {dropKeuze && (() => {
        const payload = dropKeuze.payload;
        const doel = dropKeuze.doel;
        const bronGroep = payload.bronGroepId && payload.bronGroepId !== 'zonder_groep'
          ? groepPerId.get(payload.bronGroepId) || null
          : null;
        const doelBericht = doel.soort === 'bericht' ? berichtenPerId.get(doel.doelBerichtId) || null : null;
        const doelGroep = doel.soort === 'groep' ? groepPerId.get(doel.doelGroepId) || null : null;
        const lidPerBericht = lidmaatschap?.perBericht;
        const doelBerichtGroepen = doel.soort === 'bericht'
          ? (lidPerBericht?.get(doel.doelBerichtId) || []).map((id) => groepPerId.get(id)).filter((g): g is MailGroepOverzichtRij => Boolean(g))
          : [];
        const effectieveDoelGroep = doelGroep || doelBerichtGroepen[0] || null;
        const vanKopSleep = Boolean(doel.soort === 'groep' && doel.vanKopSleep);
        const gecombineerdeIds = doel.soort === 'bericht'
          ? [...new Set([...payload.berichtIds, doel.doelBerichtId].filter(Boolean))]
          : [...new Set(payload.berichtIds.filter(Boolean))];
        const samenvattingTitel = payload.soort === 'hele-groep' && effectieveDoelGroep
          ? t(`Перенести групу «${bronGroep?.naam || payload.bronGroepNaam || ''}»`, `Groep ‘${bronGroep?.naam || payload.bronGroepNaam || ''}’ plaatsen`)
          : doel.soort === 'bericht'
            ? t('Що зробити з цими листами?', 'Wat wilt u doen met deze berichten?')
            : doel.soort === 'groep'
              ? t(`Додати до «${doelGroep?.naam || ''}»`, `Toevoegen aan ‘${doelGroep?.naam || ''}’`)
              : doel.soort === 'zonder-subgroep'
                ? t('Перенести в «Інші листи без підгрупи»', 'Verplaatsen naar ‘Overige zonder subgroep’')
                : doel.soort === 'map'
                  ? t(`Дія для теки «${doel.mapNaam}»`, `Actie voor map ‘${doel.mapNaam}’`)
                  : t('Створити нову групу', 'Nieuwe groep maken');
        return (
          <Venster
            id="mail-groep-drop-keuze"
            titel={samenvattingTitel}
            modaal={false}
            breedte={490}
            hoogte={580}
            onSluit={() => {
              kopSleepVerplaatsHulpRef.current = null;
              mailGroepenWerkruimteBeheer.sluitDropKeuze();
            }}
            lang={taal}
            className="mail-groep-venster-kader mail-drop-keuze-venster"
          >
            <div className="mail-drop-keuze-paneel">
              <div className="mail-drop-keuze-samenvatting">
                <strong>
                  {payload.soort === 'hele-groep'
                    ? t(`Група «${bronGroep?.naam || payload.bronGroepNaam || ''}» (${payload.berichtIds.length})`, `Groep ‘${bronGroep?.naam || payload.bronGroepNaam || ''}’ (${payload.berichtIds.length})`)
                    : t(`Перетягнуто листів: ${payload.berichtIds.length}`, `Gesleepte berichten: ${payload.berichtIds.length}`)}
                </strong>
                {doel.soort === 'bericht' && (
                  <small>{t('Ціль', 'Doel')}: {doelBericht?.onderwerp || doel.doelBerichtId}</small>
                )}
                {doel.soort === 'groep' && doelGroep && (
                  <small>{t('Цільова група', 'Doelgroep')}: {doelGroep.naam}</small>
                )}
              </div>

              {keuzeFout && <div className="mail-werk-venster-fout" role="alert"><span>{keuzeFout}</span></div>}

              {doel.soort === 'bericht' && payload.soort === 'berichten' && (
                <>
                  <label className="mail-drop-keuze-naam-rij">
                    <span>{t('Назва нової групи', 'Naam van nieuwe groep')}</span>
                    <input
                      type="text"
                      value={keuzeNaam}
                      onChange={(e) => setKeuzeNaam(e.target.value)}
                      placeholder={t('Напр., Важливе листування', 'Bv., Belangrijke mails')}
                    />
                  </label>
                  {bronGroep && (
                    <button
                      type="button"
                      role="switch"
                      aria-checked={keuzeUitBron}
                      className={keuzeUitBron ? 'mail-drop-keuze-pil-toggle active' : 'mail-drop-keuze-pil-toggle'}
                      onClick={() => setKeuzeUitBron((v) => !v)}
                    >
                      <span>{keuzeUitBron ? '✓' : '○'}</span>
                      <span>{t(`Прибрати перетягнуті з «${bronGroep.naam}»`, `Gesleepte uit ‘${bronGroep.naam}’ halen`)}</span>
                    </button>
                  )}
                  <div className="mail-drop-keuze-sectie">
                    {doel.doelGroepId && (
                      <div className="mail-drop-plaats-rij">
                        <button
                          type="button"
                          disabled={keuzeBezig}
                          className="mail-drop-keuze-kaart"
                          onClick={() => void voerKeuzeUit(() => plaatsOpRijPositie(payload, doel.doelGroepId!, doel.doelBerichtId, 'boven'))}
                        >
                          <ArrowUp size={14} aria-hidden="true" />
                          <span className="mail-drop-keuze-kaart-tekst">
                            <strong>{t('↑ Вставити вище цього листа', '↑ Boven dit bericht plaatsen')}</strong>
                          </span>
                        </button>
                        <button
                          type="button"
                          disabled={keuzeBezig}
                          className="mail-drop-keuze-kaart"
                          onClick={() => void voerKeuzeUit(() => plaatsOpRijPositie(payload, doel.doelGroepId!, doel.doelBerichtId, 'onder'))}
                        >
                          <ChevronDown size={14} aria-hidden="true" />
                          <span className="mail-drop-keuze-kaart-tekst">
                            <strong>{t('↓ Вставити нижче цього листа', '↓ Onder dit bericht plaatsen')}</strong>
                          </span>
                        </button>
                      </div>
                    )}
                    <button
                      type="button"
                      disabled={keuzeBezig}
                      className="mail-drop-keuze-kaart is-primair"
                      onClick={() => void voerKeuzeUit(() => maakNieuweGroepVanPayload({
                        naam: keuzeNaam,
                        berichtIds: gecombineerdeIds,
                        berichtenMeta: payload.berichtenMeta,
                        bronGroepId: payload.bronGroepId,
                        ookUitBron: keuzeUitBron,
                      }))}
                    >
                      <FolderPlus size={16} aria-hidden="true" />
                      <span className="mail-drop-keuze-kaart-tekst">
                        <strong>{t(`Об’єднати лише ці листи в нову групу (${gecombineerdeIds.length})`, `Alleen deze berichten samenvoegen (${gecombineerdeIds.length})`)}</strong>
                        <small>{t('Створить одну окрему групу без дублювань.', 'Maakt één aparte groep zonder duplicaten.')}</small>
                      </span>
                    </button>
                    {doelBerichtGroepen.map((dg) => (
                      <div key={`dbg:${dg.id}`} className="mail-drop-keuze-sectie">
                        <span className="mail-drop-keuze-sectie-titel">{t(`Група листа: «${dg.naam}»`, `Groep van bericht: ‘${dg.naam}’`)}</span>
                        <button
                          type="button"
                          disabled={keuzeBezig}
                          className="mail-drop-keuze-kaart"
                          onClick={() => void voerKeuzeUit(() => verplaatsOfKopieerBerichten({
                            berichtIds: payload.berichtIds,
                            berichtenMeta: payload.berichtenMeta,
                            doelGroepId: dg.id,
                            bronGroepId: payload.bronGroepId,
                            verplaatsen: false,
                          }))}
                        >
                          <Copy size={15} aria-hidden="true" />
                          <span className="mail-drop-keuze-kaart-tekst">
                            <strong>{t(`Копіювати до «${dg.naam}»`, `Kopiëren naar ‘${dg.naam}’`)}</strong>
                          </span>
                        </button>
                        {bronGroep && bronGroep.id !== dg.id && (
                          <button
                            type="button"
                            disabled={keuzeBezig}
                            className="mail-drop-keuze-kaart"
                            onClick={() => void voerKeuzeUit(() => verplaatsOfKopieerBerichten({
                              berichtIds: payload.berichtIds,
                              berichtenMeta: payload.berichtenMeta,
                              doelGroepId: dg.id,
                              bronGroepId: payload.bronGroepId,
                              verplaatsen: true,
                            }))}
                          >
                            <ArrowRightLeft size={15} aria-hidden="true" />
                            <span className="mail-drop-keuze-kaart-tekst">
                              <strong>{t(`Перенести лише до «${dg.naam}»`, `Alleen verplaatsen naar ‘${dg.naam}’`)}</strong>
                            </span>
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </>
              )}

              {doel.soort === 'groep' && doelGroep && payload.soort === 'berichten' && (
                <div className="mail-drop-keuze-sectie">
                  <button
                    type="button"
                    disabled={keuzeBezig}
                    className="mail-drop-keuze-kaart is-primair"
                    onClick={() => void voerKeuzeUit(() => verplaatsOfKopieerBerichten({
                      berichtIds: payload.berichtIds,
                      berichtenMeta: payload.berichtenMeta,
                      doelGroepId: doelGroep.id,
                      bronGroepId: payload.bronGroepId,
                      verplaatsen: false,
                      extraAfzenders: payload.afzenders,
                      extraOnderwerpen: payload.onderwerpenPatronen,
                    }))}
                  >
                    <Copy size={15} aria-hidden="true" />
                    <span className="mail-drop-keuze-kaart-tekst">
                      <strong>{t(`Копіювати до «${doelGroep.naam}»`, `Kopiëren naar ‘${doelGroep.naam}’`)}</strong>
                      <small>{t('Залишає листи і в попередній групі / теці.', 'Laat berichten in de vorige groep / map.')}</small>
                    </span>
                  </button>
                  {bronGroep && bronGroep.id !== doelGroep.id && (
                    <button
                      type="button"
                      disabled={keuzeBezig}
                      className="mail-drop-keuze-kaart"
                      onClick={() => void voerKeuzeUit(() => verplaatsOfKopieerBerichten({
                        berichtIds: payload.berichtIds,
                        berichtenMeta: payload.berichtenMeta,
                        doelGroepId: doelGroep.id,
                        bronGroepId: payload.bronGroepId,
                        verplaatsen: true,
                        extraAfzenders: payload.afzenders,
                        extraOnderwerpen: payload.onderwerpenPatronen,
                      }))}
                    >
                      <ArrowRightLeft size={15} aria-hidden="true" />
                      <span className="mail-drop-keuze-kaart-tekst">
                        <strong>{t(`Перенести лише до «${doelGroep.naam}»`, `Alleen verplaatsen naar ‘${doelGroep.naam}’`)}</strong>
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={keuzeBezig}
                    className="mail-drop-keuze-kaart"
                    onClick={() => void voerKeuzeUit(() => maakNieuweGroepVanPayload({
                      naam: `${doelGroep.naam} (${payload.berichtIds.length})`,
                      berichtIds: [...new Set([...berichtenVoorGroep(doelGroep.id).map((b) => b.id), ...payload.berichtIds])],
                      berichtenMeta: payload.berichtenMeta,
                    }))}
                  >
                    <FolderPlus size={15} aria-hidden="true" />
                    <span className="mail-drop-keuze-kaart-tekst">
                      <strong>{t('Створити нову окрему групу разом із цими листами', 'Nieuwe aparte groep maken')}</strong>
                    </span>
                  </button>
                </div>
              )}

              {(doel.soort === 'groep' || doel.soort === 'bericht') && effectieveDoelGroep && payload.soort === 'hele-groep' && bronGroep && bronGroep.id !== effectieveDoelGroep.id && (() => {
                const allePlatte = bouwPlatteBoom(groepen);
                const subgroepenVanDoel: MailGroepOverzichtRij[] = [];
                let inTak = false;
                let basisDiepte = 0;
                for (const k of allePlatte) {
                  if (k.groep.id === effectieveDoelGroep.id) {
                    inTak = true;
                    basisDiepte = k.diepte;
                    continue;
                  }
                  if (inTak) {
                    if (k.diepte <= basisDiepte) break;
                    if (k.groep.id !== bronGroep.id) {
                      const kandidaat: MailGroepDefinitie[] = groepen.map((x) => ({
                        id: x.id,
                        ouderGroepId: x.id === bronGroep.id ? k.groep.id : (x.ouderGroepId ?? null),
                        naam: x.naam,
                        kleur: x.kleur,
                        icoon: x.icoon,
                        volgorde: x.volgorde,
                        actief: x.actief,
                        filter: x.filter,
                        uitgesloten: x.uitgesloten,
                      }));
                      if (valideerGroepBoomGeenCyclus(kandidaat).ok) subgroepenVanDoel.push(k.groep);
                    }
                  }
                }
                const bronIdsVoorVerplaats = payload.berichtIds.length ? payload.berichtIds : berichtenVoorGroep(bronGroep.id).map((b) => b.id);
                const voorgesteldSubId = doel.soort === 'groep' ? doel.voorgesteldSubgroepId || '' : '';
                const gesorteerdeSubgroepen = voorgesteldSubId
                  ? [...subgroepenVanDoel].sort((a, b) => (a.id === voorgesteldSubId ? -1 : b.id === voorgesteldSubId ? 1 : 0))
                  : subgroepenVanDoel;
                return (
                  <div className="mail-drop-keuze-sectie">
                    <button
                      type="button"
                      disabled={keuzeBezig || bronGroep.ouderGroepId === effectieveDoelGroep.id}
                      className="mail-drop-keuze-kaart is-primair"
                      onClick={() => void voerKeuzeUit(() => maakOnderGroepMetControle(bronGroep, effectieveDoelGroep.id, { sluitBronVensterAlsOuderOpen: vanKopSleep }))}
                    >
                      <Layers size={15} aria-hidden="true" />
                      <span className="mail-drop-keuze-kaart-tekst">
                        <strong>{t(`Перенести «${bronGroep.naam}» як підгрупу в «${effectieveDoelGroep.naam}»`, `Als subgroep in ‘${effectieveDoelGroep.naam}’ plaatsen`)}</strong>
                        <small>{t('Створює справжню ієрархію: обидві групи зберігаються окремо.', 'Maakt echte hiërarchie: beide groepen blijven apart.')}</small>
                      </span>
                    </button>

                    {gesorteerdeSubgroepen.length > 0 && (
                      <div className="mail-drop-keuze-subgroepen">
                        <span className="mail-drop-keuze-sectie-titel">{t(`Або перенести в підгрупу «${effectieveDoelGroep.naam}»:`, `Of plaatsen in subgroep van ‘${effectieveDoelGroep.naam}’:`)}</span>
                        {gesorteerdeSubgroepen.map((sg) => (
                          <div key={`subpick:${sg.id}`} className={sg.id === voorgesteldSubId ? 'mail-drop-keuze-subgroep-rij is-voorgesteld' : 'mail-drop-keuze-subgroep-rij'}>
                            <span className="mail-drop-keuze-subgroep-naam">
                              <GroepIcoonWeergave icoon={sg.icoon} kleur={sg.kleur} eigenLogos={staat.eigenLogos} maat={14} taal={taal} />
                              <strong>{sg.naam}</strong>
                            </span>
                            <span className="mail-drop-keuze-subgroep-knoppen">
                              <button
                                type="button"
                                disabled={keuzeBezig || bronGroep.ouderGroepId === sg.id}
                                className="mail-wv-mini-pil"
                                onClick={() => void voerKeuzeUit(() => maakOnderGroepMetControle(bronGroep, sg.id, { sluitBronVensterAlsOuderOpen: vanKopSleep }))}
                              >
                                {t('↳ Як підгрупу', '↳ Subgroep')}
                              </button>
                              <button
                                type="button"
                                disabled={keuzeBezig || !bronIdsVoorVerplaats.length}
                                className="mail-wv-mini-pil"
                                onClick={() => void voerKeuzeUit(() => verplaatsOfKopieerBerichten({
                                  berichtIds: bronIdsVoorVerplaats,
                                  berichtenMeta: payload.berichtenMeta,
                                  doelGroepId: sg.id,
                                  bronGroepId: bronGroep.id,
                                  verplaatsen: true,
                                }))}
                              >
                                {t(`⇄ Листи (${bronIdsVoorVerplaats.length})`, `⇄ Berichten (${bronIdsVoorVerplaats.length})`)}
                              </button>
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    {bronGroep.ouderGroepId && (
                      <button
                        type="button"
                        disabled={keuzeBezig}
                        className="mail-drop-keuze-kaart"
                        onClick={() => void voerKeuzeUit(() => maakOnderGroep(bronGroep, null))}
                      >
                        <ArrowUp size={15} aria-hidden="true" />
                        <span className="mail-drop-keuze-kaart-tekst">
                          <strong>{t(`↖ Винести «${bronGroep.naam}» на верхній рівень`, `↖ ‘${bronGroep.naam}’ naar hoofdniveau`)}</strong>
                        </span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={keuzeBezig}
                      className="mail-drop-keuze-kaart"
                      onClick={() => void voerKeuzeUit(() => voegGroepenSamenViaApi(bronGroep, effectieveDoelGroep, false))}
                    >
                      <Copy size={15} aria-hidden="true" />
                      <span className="mail-drop-keuze-kaart-tekst">
                        <strong>{t(`Скопіювати вміст у «${effectieveDoelGroep.naam}» (залишити «${bronGroep.naam}»)`, `Inhoud kopiëren naar ‘${effectieveDoelGroep.naam}’`)}</strong>
                        <small>{t('Листи додаються без дублювань, обидві групи залишаються.', 'Berichten zonder duplicaten, beide groepen blijven.')}</small>
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={keuzeBezig}
                      className="mail-drop-keuze-kaart is-gevaar"
                      onClick={() => void voerKeuzeUit(() => voegGroepenSamenViaApi(bronGroep, effectieveDoelGroep, true))}
                    >
                      <GitMerge size={15} aria-hidden="true" />
                      <span className="mail-drop-keuze-kaart-tekst">
                        <strong>{t(`Об’єднати вміст у «${effectieveDoelGroep.naam}» і прибрати «${bronGroep.naam}»`, `Inhoud samenvoegen en ‘${bronGroep.naam}’ verwijderen`)}</strong>
                        <small>{t('Усі листи й правила переходять сюди (дію можна скасувати через Ctrl+Z).', 'Alle berichten gaan over (Ctrl+Z herstelt).')}</small>
                      </span>
                    </button>
                    <label className="mail-drop-keuze-naam-rij">
                      <span>{t('Назва нової спільної групи', 'Naam van nieuwe gecombineerde groep')}</span>
                      <input type="text" value={keuzeNaam} onChange={(e) => setKeuzeNaam(e.target.value)} />
                    </label>
                    <button
                      type="button"
                      disabled={keuzeBezig}
                      className="mail-drop-keuze-kaart"
                      onClick={() => {
                        const bronIds = berichtenVoorGroep(bronGroep.id).map((b) => b.id);
                        const doelIds = berichtenVoorGroep(effectieveDoelGroep.id).map((b) => b.id);
                        const uniek = [...new Set([...bronIds, ...doelIds])];
                        const meta = verzamelMetaVoorIds(uniek);
                        const filterOverride = voegGroepFiltersSamen(effectieveDoelGroep.filter, bronGroep.filter, uniek, meta);
                        const uitgeslotenOverride = voegUitsluitingenSamen(effectieveDoelGroep.uitgesloten, bronGroep.uitgesloten);
                        void voerKeuzeUit(() => maakNieuweGroepVanPayload({
                          naam: keuzeNaam || `${bronGroep.naam} + ${effectieveDoelGroep.naam}`,
                          berichtIds: uniek,
                          berichtenMeta: meta,
                          filterOverride,
                          uitgeslotenOverride,
                        }));
                      }}
                    >
                      <FolderPlus size={15} aria-hidden="true" />
                      <span className="mail-drop-keuze-kaart-tekst">
                        <strong>{t('Створити нову спільну групу (зберегти обидві)', 'Nieuwe gecombineerde groep maken')}</strong>
                      </span>
                    </button>
                  </div>
                );
              })()}

              {doel.soort === 'zonder-subgroep' && (
                <div className="mail-drop-keuze-sectie">
                  <button
                    type="button"
                    disabled={keuzeBezig}
                    className="mail-drop-keuze-kaart is-primair"
                    onClick={() => void voerKeuzeUit(() => plaatsInZonderSubgroep(doel.ouderGroepId, payload))}
                  >
                    <ArrowRightLeft size={15} aria-hidden="true" />
                    <span className="mail-drop-keuze-kaart-tekst">
                      <strong>{t('Перенести без підгрупи (прямо в батьківську)', 'Zonder subgroep plaatsen')}</strong>
                    </span>
                  </button>
                </div>
              )}

              {doel.soort === 'map' && (
                <div className="mail-drop-keuze-sectie">
                  <button
                    type="button"
                    disabled={keuzeBezig || !opVoerMapActieUit}
                    className="mail-drop-keuze-kaart is-primair"
                    onClick={() => void voerKeuzeUit(async () => {
                      await opVoerMapActieUit?.({ actie: 'move', mapSleutel: doel.mapSleutel, mapNaam: doel.mapNaam, berichtIds: payload.berichtIds });
                    })}
                  >
                    <FolderInput size={15} aria-hidden="true" />
                    <span className="mail-drop-keuze-kaart-tekst">
                      <strong>{t(`Перенести у теку «${doel.mapNaam}»`, `Verplaatsen naar map ‘${doel.mapNaam}’`)}</strong>
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={keuzeBezig || !opVoerMapActieUit}
                    className="mail-drop-keuze-kaart"
                    onClick={() => void voerKeuzeUit(async () => {
                      await opVoerMapActieUit?.({ actie: 'label', mapSleutel: doel.mapSleutel, mapNaam: doel.mapNaam, berichtIds: payload.berichtIds });
                    })}
                  >
                    <Tag size={15} aria-hidden="true" />
                    <span className="mail-drop-keuze-kaart-tekst">
                      <strong>{t(`Копіювати (додати мітку «${doel.mapNaam}»)`, `Label ‘${doel.mapNaam}’ toevoegen`)}</strong>
                    </span>
                  </button>
                </div>
              )}
            </div>

            <div className="mail-drop-keuze-voet">
              {kopSleepVerplaatsHulpRef.current && (
                <button
                  type="button"
                  className="mail-groep-actie"
                  onClick={() => {
                    kopSleepVerplaatsHulpRef.current?.pasNieuwePositieToe();
                    kopSleepVerplaatsHulpRef.current = null;
                    mailGroepenWerkruimteBeheer.sluitDropKeuze();
                  }}
                >
                  {t('↔ Лише перемістити вікно сюди', '↔ Alleen venster hier plaatsen')}
                </button>
              )}
              <button
                type="button"
                className="mail-groep-actie"
                onClick={() => {
                  kopSleepVerplaatsHulpRef.current = null;
                  mailGroepenWerkruimteBeheer.sluitDropKeuze();
                }}
              >
                {t('Скасувати', 'Annuleren')}
              </button>
            </div>
          </Venster>
        );
      })()}

      {staat.openGroepVensterIds.map((gid) => {
        if (minSet.has(`groep:${gid}`)) return null;
        const groep = groepPerId.get(gid);
        if (!groep) return null;

        const vensterIngeklapt = staat.ingeklapteVensterIds.includes(`groep:${gid}`);
        const modus: FilterModus = filterPerGroep[gid] || 'all';
        const subgroepen = directeSubgroepen(gid);
        const rawSubFilter = subgroepFilterPerGroep[gid] || '';
        const effSubFilter =
          rawSubFilter === '__zonder__' || subgroepen.some((s) => s.id === rawSubFilter)
            ? rawSubFilter
            : '';
        const heeftHandmatigeVolgorde =
          groep.filter.soort === 'groep' && Array.isArray(groep.filter.handmatigeVolgorde) && groep.filter.handmatigeVolgorde.length > 0;
        const rawSorteer = sorteerPerGroep[gid] || (subgroepen.length ? 'subgroepen' : (heeftHandmatigeVolgorde ? 'handmatig' : 'datum'));
        const weergaveSorteer: GroepWeergaveSorteer = rawSorteer === 'afzender' ? 'afzenders_datum' : rawSorteer;
        const groepBerichten = berichtenVoorGroep(gid);
        const zichtbaar = zichtbareVoorGroep(gid);
        const toonSubgroepSecties = weergaveSorteer === 'subgroepen';
        const isClusterModus =
          weergaveSorteer === 'onderwerp_datum' ||
          weergaveSorteer === 'ontvangers_datum' ||
          weergaveSorteer === 'afzenders_datum';
        const wvClusters = isClusterModus
          ? bouwGroepInhoudClusters({
              berichten: zichtbaar,
              modus: weergaveSorteer,
              richting: richtingPerGroep[gid] || 'nieuwste',
              onderwerpVolgorde: 'datum',
              taal,
            })
          : [];
        const wvClusterKeys = wvClusters.map((c) => `${gid}:${c.sleutel}`);
        const alleWvClustersDicht = wvClusterKeys.length > 0 && wvClusterKeys.every((k) => Boolean(geslotenWvClusters[k]));

        const subIdsVoorTellers = new Set<string>();
        const subKiezerItems = subgroepen.map((sg) => {
          const sgSet = new Set(lidmaatschap?.perGroep.get(sg.id) || []);
          let cnt = 0;
          for (const b of groepBerichten) {
            if (sgSet.has(b.id)) {
              cnt += 1;
              subIdsVoorTellers.add(b.id);
            }
          }
          return { groep: sg, aantal: cnt };
        });
        const zonderSubKiezerAantal = groepBerichten.filter((b) => !subIdsVoorTellers.has(b.id)).length;
        const zichtbareSubgroepen =
          effSubFilter === '__zonder__'
            ? []
            : effSubFilter
              ? subgroepen.filter((s) => s.id === effSubFilter)
              : subgroepen;

        const selRaw = selectiePerGroep[gid] || [];
        const zichtbaarIds = new Set(zichtbaar.map((b) => b.id));
        const selZichtbaar = selRaw.filter((id) => zichtbaarIds.has(id));
        const selSet = new Set(selRaw);
        const allesGeselecteerd = zichtbaar.length > 0 && selZichtbaar.length === zichtbaar.length;

        const isActiefVenster = staat.actieveBron?.soort === 'groep' && staat.actieveBron.groepId === gid;
        const isSleepDoel = sleepOverId === gid;
        const inMandje = staat.antwoordMandje.groepIds.includes(gid);
        const gekniptIds =
          staat.klembord?.modus === 'knippen' && staat.klembord.bronGroepId === gid
            ? new Set(staat.klembord.berichtIds)
            : null;

        const allePlatteGroepen = bouwPlatteBoom(groepen).filter((k) => k.groep.id !== gid);
        const alleBronIdsVoorVerplaats = groepBerichten.map((b) => b.id);

        const fout = foutPerGroep[gid] || '';
        const zoekTerm = zoekPerGroep[gid] || '';
        const relevanteUndo =
          [...staat.ongedaanStapel]
            .reverse()
            .find((u) => u.doelGroepId === gid || u.herstelGroepen.some((h) => h.id === gid))
          || null;

        const groepMenuKey = `move:${gid}`;
        const actiesMenuKey = `more:${gid}`;
        const kopTitel = `${groep.naam} (${groepBerichten.length})`;
        const ingeklaptSet = new Set(staat.ingeklapteGroepIds);
        const alleSubsDicht = subgroepen.length > 0 && subgroepen.every((s) => ingeklaptSet.has(s.id));
        const kanVouwen = (toonSubgroepSecties && subgroepen.length > 0) || wvClusterKeys.length > 0;
        const vouwAllesDicht = toonSubgroepSecties ? alleSubsDicht : alleWvClustersDicht;

        const subBerichtenMap = new Map<string, MailOndubbeldBericht[]>();
        const inSubIdSet = new Set<string>();
        if (toonSubgroepSecties) {
          for (const sg of subgroepen) {
            const sgIds = new Set(lidmaatschap?.perGroep.get(sg.id) || []);
            const sgHandmatig = sg.filter.soort === 'groep' && Array.isArray(sg.filter.handmatigeVolgorde) ? sg.filter.handmatigeVolgorde : [];
            const sgRang = new Map(sgHandmatig.map((id, i) => [id, i]));
            const sgBerichten = zichtbaar.filter((b) => sgIds.has(b.id));
            if (sgRang.size > 0) {
              sgBerichten.sort((a, b) => {
                const ra = sgRang.has(a.id) ? sgRang.get(a.id)! : 999999;
                const rb = sgRang.has(b.id) ? sgRang.get(b.id)! : 999999;
                return ra !== rb ? ra - rb : Number(b.ontvangenOp || 0) - Number(a.ontvangenOp || 0);
              });
            }
            subBerichtenMap.set(sg.id, sgBerichten);
            for (const b of sgBerichten) inSubIdSet.add(b.id);
          }
        }
        const zonderSubBerichten = toonSubgroepSecties
          ? zichtbaar.filter((b) => !inSubIdSet.has(b.id))
          : zichtbaar;

        const enkeleSubVoorSelectie = (() => {
          if (!selZichtbaar.length || !toonSubgroepSecties) return null;
          const passende = zichtbareSubgroepen.filter((sg) => {
            if (ingeklaptSet.has(sg.id)) return false;
            const ids = new Set((subBerichtenMap.get(sg.id) || []).map((x) => x.id));
            return selZichtbaar.every((id) => ids.has(id));
          });
          return passende.length === 1 ? passende[0] : null;
        })();

        const renderWvSelectieBalk = (
          scopeBerichten: readonly MailOndubbeldBericht[],
          scopeSubgroep: MailGroepOverzichtRij | null,
        ) => {
          if (!selZichtbaar.length) return null;
          const selBerichten = selZichtbaar
            .map((id) => berichtenPerId.get(id))
            .filter((x): x is MailOndubbeldBericht => Boolean(x));
          if (!selBerichten.length) return null;
          const hasUnread = selBerichten.some((x) => x.ongelezen);
          const hasRead = selBerichten.some((x) => !x.ongelezen);
          const allStarred = selBerichten.every((x) => x.ster);
          const allImportant = selBerichten.every((x) => (x.labelIds || []).includes('IMPORTANT'));
          const allOrdinary = selBerichten.every((x) => !(x.labelIds || []).includes('IMPORTANT'));
          const scopeIds = scopeBerichten.map((x) => x.id);
          const allScopeSel = scopeIds.length > 0 && scopeIds.every((id) => selSet.has(id));
          const someScopeSel = scopeIds.some((id) => selSet.has(id));
          const targetGroepObj = scopeSubgroep || groep;
          const selectieGroepItems = groepen.map((g) => {
            const mSet = new Set(lidmaatschap?.perGroep.get(g.id) || []);
            const inG = selZichtbaar.filter((id) => mSet.has(id)).length;
            return {
              id: g.id,
              naam: g.naam,
              kleur: g.kleur,
              icoon: g.icoon,
              status: (inG === 0 ? 'geen' : inG === selZichtbaar.length ? 'alle' : 'sommige') as
                | 'alle'
                | 'sommige'
                | 'geen',
            };
          });
          const extraOpties: { id: string; label: string; opKies: () => void }[] = [
            ...(scopeSubgroep
              ? [
                  {
                    id: 'wv-sub',
                    label: t(
                      `Усі в підгрупі «${scopeSubgroep.naam}» (${scopeBerichten.length})`,
                      `Alle in subgroep ‘${scopeSubgroep.naam}’ (${scopeBerichten.length})`,
                    ),
                    opKies: () => setSelectiePerGroep((prev) => ({ ...prev, [gid]: scopeIds })),
                  },
                ]
              : []),
            {
              id: 'wv-groep',
              label: t(
                `Усі у вікні «${groep.naam}» (${zichtbaar.length})`,
                `Alle in ‘${groep.naam}’ (${zichtbaar.length})`,
              ),
              opKies: () =>
                setSelectiePerGroep((prev) => ({ ...prev, [gid]: zichtbaar.map((x) => x.id) })),
            },
          ];

          return (
            <div
              className="mail-wv-selectie-strook"
              data-mail-wv-selectie-balk={targetGroepObj.id}
            >
              <Suspense fallback={null}>
                <MailSelectionToolbar
                  lang={taal}
                  folder="inbox"
                  canTrash
                  canArchive
                  restoreAction=""
                  readState={hasUnread && hasRead ? 'mixed' : hasUnread ? 'unread' : 'read'}
                  visibleCount={scopeBerichten.length}
                  selectedCount={selBerichten.length}
                  truncated={false}
                  allVisibleSelected={allScopeSel}
                  someVisibleSelected={someScopeSel}
                  allSelectedStarred={allStarred}
                  starColor="#f59e0b"
                  busy={wvActieBezig}
                  userLabels={beschikbareLabels.map((l) => ({ id: l.id, name: l.naam }))}
                  allowUserLabels={beschikbareLabels.length > 0}
                  groepen={selectieGroepItems}
                  extraSelectieOpties={extraOpties}
                  huidigeGroepVerwijderOptie={{
                    label: t(
                      `Прибрати вибрані з «${targetGroepObj.naam}»`,
                      `Selectie uit ‘${targetGroepObj.naam}’ halen`,
                    ),
                    opVerwijder: () => void verwijderSelectieUitGroep(targetGroepObj.id, selZichtbaar),
                  }}
                  opWisselGroepSelectie={(doelId, toe) => {
                    void voerMutatieUit({
                      soort: 'berichten',
                      waarden: selZichtbaar,
                      berichtenMeta: verzamelMetaVoorIds(selZichtbaar),
                      ...(toe
                        ? { toevoegenGroepIds: [doelId] }
                        : { verwijderenGroepIds: [doelId], uitsluitenBijVerwijderen: true }),
                    });
                  }}
                  opGroepActieSelectie={(actie, doelId) => {
                    if (actie === 'verwijderen') {
                      void verwijderSelectieUitGroep(doelId, selZichtbaar);
                      return;
                    }
                    if (actie === 'kopieren') {
                      void voerMutatieUit({
                        soort: 'berichten',
                        waarden: selZichtbaar,
                        berichtenMeta: verzamelMetaVoorIds(selZichtbaar),
                        toevoegenGroepIds: [doelId],
                      });
                      return;
                    }
                    void voerMutatieUit({
                      soort: 'berichten',
                      waarden: selZichtbaar,
                      berichtenMeta: verzamelMetaVoorIds(selZichtbaar),
                      toevoegenGroepIds: [doelId],
                      ...(targetGroepObj.id !== doelId ? { verwijderenGroepIds: [targetGroepObj.id] } : {}),
                    });
                  }}
                  opNieuweGroepUitSelectie={
                    opNieuweGroep
                      ? () => {
                          const afz = [
                            ...new Set(selBerichten.flatMap((m) => mailAdressenUitTekst(m.van || ''))),
                          ];
                          opNieuweGroep(null, {
                            soort: 'berichten',
                            berichtIds: selZichtbaar,
                            onderwerpen: selBerichten.map((x) => x.onderwerp || ''),
                            berichtenMeta: verzamelMetaVoorIds(selZichtbaar),
                            afzenders: afz,
                            bronGroepId: targetGroepObj.id,
                            bronGroepNaam: targetGroepObj.naam,
                          });
                        }
                      : undefined
                  }
                  opToevoegenAanMandje={() => mailGroepenWerkruimteBeheer.voegBerichtenToeAanMandje(selZichtbaar)}
                  opAntwoordSelectie={(m) => {
                    if (m === 'mandje') {
                      mailGroepenWerkruimteBeheer.voegBerichtenToeAanMandje(selZichtbaar);
                    } else if (m === 'doorsturen') {
                      openOpstelDoorsturenSectie({
                        titel: `${groep.naam}${scopeSubgroep ? ` · ${scopeSubgroep.naam}` : ''}`,
                        berichten: selBerichten,
                        taal,
                      });
                    } else {
                      setAntwoordSignaalPerGroep((prev) => ({
                        ...prev,
                        [gid]: { n: (prev[gid]?.n || 0) + 1, doel: 'selectie', bericht: selBerichten[0] || null },
                      }));
                    }
                  }}
                  opBrugSelectie={
                    opBrugBerichten ? (doel) => void opBrugBerichten(doel, selBerichten) : undefined
                  }
                  opOpenGroepVenster={(id) => mailGroepenWerkruimteBeheer.openGroepVenster(id)}
                  classificationEnabled={false}
                  classificationState="unavailable"
                  classificationDisabledReason=""
                  attentionEnabled={Boolean(onBulkBerichtActie)}
                  attentionState={allImportant ? 'important' : allOrdinary ? 'ordinary' : 'mixed'}
                  onToggleVisible={() => {
                    if (allScopeSel) {
                      const rm = new Set(scopeIds);
                      setSelectiePerGroep((prev) => ({
                        ...prev,
                        [gid]: (prev[gid] || []).filter((id) => !rm.has(id)),
                      }));
                    } else {
                      setSelectiePerGroep((prev) => ({
                        ...prev,
                        [gid]: [...new Set([...(prev[gid] || []), ...scopeIds])],
                      }));
                    }
                  }}
                  onSelectCategory={(cat: MailSelectionCategory, lblId = '') => {
                    const filtered = zichtbaar.filter((x) => {
                      if (cat === 'all') return true;
                      if (cat === 'unread') return x.ongelezen;
                      if (cat === 'read') return !x.ongelezen;
                      if (cat === 'starred') return x.ster;
                      if (cat === 'inbox') return (x.labelIds || []).includes('INBOX');
                      if (cat === 'sent') return Boolean(x.uitgaand || (x.labelIds || []).includes('SENT'));
                      if (cat === 'trash') return (x.labelIds || []).includes('TRASH');
                      if (cat === 'label') return (x.labelIds || []).includes(lblId);
                      return false;
                    });
                    setSelectiePerGroep((prev) => ({ ...prev, [gid]: filtered.map((x) => x.id) }));
                  }}
                  onClear={() => setSelectiePerGroep((prev) => ({ ...prev, [gid]: [] }))}
                  onBulk={(action: MailBulkAction, targetLabelId = '') => {
                    if (
                      action === 'archive' ||
                      action === 'trash' ||
                      action === 'read' ||
                      action === 'unread' ||
                      action === 'star' ||
                      action === 'unstar' ||
                      action === 'inbox' ||
                      action === 'untrash' ||
                      action === 'label' ||
                      action === 'unlabel'
                    ) {
                      void voerWvBulkActie(gid, selZichtbaar, action, targetLabelId);
                    }
                  }}
                  onClassify={() => {}}
                  onAttention={(kind) =>
                    void voerWvBulkActie(gid, selZichtbaar, kind === 'important' ? 'important' : 'unimportant')
                  }
                />
              </Suspense>
            </div>
          );
        };

        const openKopCtx = (e: React.MouseEvent<HTMLDivElement>) => {
          e.preventDefault();
          e.stopPropagation();
          setCtxMenu({
            x: e.clientX,
            y: e.clientY,
            titel: groep.naam,
            acties: [
              {
                id: 'open-in-lezer',
                label: t('⤢ Відкрити у повному читачі пошти', '⤢ Openen in volledige lezer'),
                icoon: <Maximize2 size={14} />,
                opKlik: () => {
                  mailGroepenWerkruimteBeheer.openGroepInLezer(gid);
                  mailGroepenWerkruimteBeheer.sluitGroepVenster(gid);
                },
              },
              {
                id: 'copy-name',
                label: t('Копіювати назву групи', 'Groepsnaam kopiëren'),
                icoon: <Copy size={14} />,
                opKlik: () => void schrijfSysteemKlembord(groep.naam),
              },
              {
                id: 'copy-title',
                label: t('Копіювати заголовок з кількістю', 'Titel met aantal kopiëren'),
                icoon: <Copy size={14} />,
                opKlik: () => void schrijfSysteemKlembord(kopTitel),
              },
              {
                id: 'copy-path',
                label: t('Копіювати повний шлях', 'Volledig pad kopiëren'),
                icoon: <Copy size={14} />,
                scheiderErna: true,
                opKlik: () => void schrijfSysteemKlembord(groepPadVan(gid)),
              },
              {
                id: 'stage',
                label: inMandje
                  ? t('Прибрати групу з кошика відповіді', 'Uit antwoordselectie halen')
                  : t('Додати групу до відповіді (+↩)', 'Aan antwoord toevoegen (+↩)'),
                icoon: <Reply size={14} />,
                opKlik: () => mailGroepenWerkruimteBeheer.wisselGroepInMandje(gid),
              },
              {
                id: 'fold',
                label: vensterIngeklapt ? t('Розгорнути вікно', 'Venster uitklappen') : t('Згорнути в смужку', 'Venster inklappen'),
                icoon: <ChevronsDownUp size={14} />,
                opKlik: () => mailGroepenWerkruimteBeheer.wisselVensterIngeklapt(`groep:${gid}`),
              },
              {
                id: 'edit',
                label: t('Редагувати групу', 'Groep bewerken'),
                icoon: <Pencil size={14} />,
                opKlik: () => mailGroepenWerkruimteBeheer.openBewerker(groep, groep.ouderGroepId),
              },
            ],
          });
        };

        const ouderGroep = groep.ouderGroepId ? groepPerId.get(groep.ouderGroepId) || null : null;

        return (
          <Venster
            key={gid}
            id={mailGroepVensterId(gid)}
            titel={kopTitel}
            ingeklapt={vensterIngeklapt}
            onOntklap={() => mailGroepenWerkruimteBeheer.zetVensterIngeklapt(`groep:${gid}`, false)}
            onMaximaliseer={() => {
              mailGroepenWerkruimteBeheer.zetVensterIngeklapt(`groep:${gid}`, false);
              mailGroepenWerkruimteBeheer.openGroepInLezer(
                gid,
                effSubFilter && effSubFilter !== '__zonder__' ? { subgroepId: effSubFilter } : undefined,
              );
              mailGroepenWerkruimteBeheer.sluitGroepVenster(gid);
            }}
            maxKnopClassName="mail-wv-naar-lezer-knop"
            maxTitel={t('Розгорнути на весь екран', 'Op volledig scherm openen')}
            onKopKlik={() => mailGroepenWerkruimteBeheer.wisselVensterIngeklapt(`groep:${gid}`)}
            onKopContextMenu={openKopCtx}
            onKopSleepHover={(x, y, dwellMs) => verwerkKopSleepHover(gid, x, y, dwellMs)}
            onKopSleepLos={(x, y, dwellMs, hulp) => verwerkKopSleepLos(groep, x, y, dwellMs, hulp)}
            onKopSleepEinde={ruimKopSleepHoverOp}
            kop={
              <span className="mail-venster-kop-inhoud">
                <span
                  className="mail-rij-sleep-greep is-compact mail-venster-kop-greep"
                  draggable
                  title={t('Потягніть групу у підгрупи чи список груп', 'Sleep hele groep naar subgroepen of groepenboom')}
                  aria-label={t('Перетягнути всю групу', 'Hele groep slepen')}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    startAanraakGroepSleep(e, {
                      label: `${t('Група', 'Groep')}: ${groep.naam} (${groepBerichten.length})`,
                      payload: () => ({
                        soort: 'hele-groep',
                        berichtIds: alleBronIdsVoorVerplaats,
                        onderwerpen: [groep.naam],
                        berichtenMeta: verzamelMetaVoorIds(alleBronIdsVoorVerplaats),
                        bronGroepId: gid,
                        bronGroepNaam: groep.naam,
                      }),
                      onDropOpGroep: (doelId, p) => verwerkDropOpGroep(doelId, p),
                    });
                  }}
                  onDragStart={(e) => {
                    e.stopPropagation();
                    zetMailSleepGegevens(e.dataTransfer, {
                      soort: 'hele-groep',
                      berichtIds: alleBronIdsVoorVerplaats,
                      onderwerpen: [groep.naam],
                      berichtenMeta: verzamelMetaVoorIds(alleBronIdsVoorVerplaats),
                      bronGroepId: gid,
                      bronGroepNaam: groep.naam,
                    }, e.currentTarget);
                  }}
                  onDragEnd={() => {
                    verbergInvoegLijn();
                    mailGroepenWerkruimteBeheer.zetActieveSleep(null);
                  }}
                >
                  <GripVertical size={12} aria-hidden="true" />
                </span>
                {ouderGroep && (
                  <>
                    <button
                      type="button"
                      className="mail-wv-ouder-crumb"
                      data-mail-wv-ouder-crumb={ouderGroep.id}
                      title={t(`Відкрити батьківську групу «${ouderGroep.naam}»`, `Bovenliggende groep ‘${ouderGroep.naam}’ openen`)}
                      onClick={(e) => {
                        e.stopPropagation();
                        mailGroepenWerkruimteBeheer.openGroepVenster(ouderGroep.id);
                      }}
                    >
                      <GroepIcoonWeergave icoon={ouderGroep.icoon} kleur={ouderGroep.kleur} eigenLogos={staat.eigenLogos} maat={12} taal={taal} />
                      <span>{ouderGroep.naam}</span>
                    </button>
                    <span className="mail-wv-ouder-sep" aria-hidden="true">/</span>
                  </>
                )}
                <GroepIcoonWeergave
                  icoon={groep.icoon}
                  kleur={groep.kleur}
                  eigenLogos={staat.eigenLogos}
                  maat={16}
                  taal={taal}
                />
                <span className="mail-venster-kop-tekst">{kopTitel}</span>
                {vensterIngeklapt && <small className="mail-venster-kop-hint">{t('натисніть, щоб розгорнути', 'klik om uit te klappen')}</small>}
              </span>
            }
            modaal={false}
            breedte={500}
            hoogte={560}
            dropGroepId={gid}
            dropGroepNaam={groep.naam}
            onMinimaliseer={() => mailGroepenWerkruimteBeheer.minimaliseerOfVouwVenster(`groep:${gid}`)}
            onSluit={() => mailGroepenWerkruimteBeheer.sluitGroepVenster(gid)}
            lang={taal}
            className={[
              'mail-werk-venster-kader',
              isSleepDoel ? 'is-venster-sleep-doel' : '',
              isActiefVenster ? 'is-actief-werkvenster' : '',
            ].filter(Boolean).join(' ')}
            onFocusCapture={() => mailGroepenWerkruimteBeheer.zetActieveBron({ soort: 'groep', groepId: gid })}
            onDragOver={(e) => {
              e.preventDefault();
              if (heeftBijlageSleepInDragEvent(e)) {
                if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
                planBijlageAutoOntklap(`groep:${gid}`, vensterIngeklapt);
                if (sleepOverId !== gid) setSleepOverId(gid);
                return;
              }
              if (e.dataTransfer) {
                e.dataTransfer.dropEffect = staat.sleepModus === 'kopieren' ? 'copy' : 'move';
              }
              if (sleepOverId !== gid) setSleepOverId(gid);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                wisBijlageAutoOntklap(`groep:${gid}`);
                if (sleepOverId === gid) setSleepOverId('');
              }
            }}
            onDrop={(e) => {
              e.preventDefault();
              wisBijlageAutoOntklap(`groep:${gid}`);
              const pBijlage = leesBijlageSleepGegevens(e.dataTransfer);
              if (pBijlage) {
                e.stopPropagation();
                setSleepOverId('');
                zetActieveBijlageSleep(null);
                void stuurMailBijlageNaarVensterOfGroep({
                  context: (context || mailGroepVerzoekContext()) as Record<string, string>,
                  accountId: pBijlage.accountId || defaultAccountId,
                  cacheAccountId: pBijlage.cacheAccountId,
                  messageId: pBijlage.messageId,
                  item: pBijlage.item,
                  vensterId: `groep:${gid}`,
                  doelSleutel: gid,
                  groepId: gid,
                  taal,
                });
                return;
              }
              void verwerkDropOpGroep(gid, leesMailSleepGegevens(e.dataTransfer));
            }}
          >
            <div className="mail-mobiel-venster-wisselaar" role="navigation" aria-label={t('Перемикач вікон груп', 'Vensterwisselaar')}>
              <button
                type="button"
                className="mail-mobiel-wisselaar-terug"
                onClick={() => mailGroepenWerkruimteBeheer.minimaliseerAlleZichtbare()}
              >
                <ArrowLeft size={14} aria-hidden="true" />
                <span>{t('До пошти', 'Naar post')}</span>
              </button>
              <div className="mail-mobiel-wisselaar-chips">
                {staat.openGroepVensterIds.map((ogId) => {
                  const og = groepPerId.get(ogId);
                  if (!og) return null;
                  const isDit = og.id === gid;
                  return (
                    <button
                      key={`sw:${og.id}`}
                      type="button"
                      data-mail-drop-groep={og.id}
                      data-mail-drop-groep-naam={og.naam}
                      className={isDit ? 'mail-mobiel-wisselaar-chip active' : 'mail-mobiel-wisselaar-chip'}
                      onClick={() => {
                        if (!isDit) mailGroepenWerkruimteBeheer.herstelVenster(`groep:${og.id}`);
                      }}
                    >
                      <GroepIcoonWeergave icoon={og.icoon} kleur={og.kleur} eigenLogos={staat.eigenLogos} maat={13} taal={taal} toonStipAlsLeeg={false} />
                      <span>{og.naam}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mail-wv-toolbar">
              <div className="mail-wv-toolbar-rij" data-mail-wv-werkbalk="1">
                <button
                  type="button"
                  className={allesGeselecteerd || selZichtbaar.length > 0 ? 'mail-wv-sel-pil is-compact active' : 'mail-wv-sel-pil is-compact'}
                  title={
                    selZichtbaar.length > 0
                      ? t(`Зняти вибір (${selZichtbaar.length}/${zichtbaar.length})`, `Selectie wissen (${selZichtbaar.length}/${zichtbaar.length})`)
                      : t('Вибрати всі листи у вікні', 'Alle berichten selecteren')
                  }
                  aria-label={t('Вибрати всі листи у вікні', 'Alle berichten selecteren')}
                  onClick={() => {
                    mailGroepenWerkruimteBeheer.zetActieveBron({ soort: 'groep', groepId: gid });
                    setSelectiePerGroep((prev) => ({
                      ...prev,
                      [gid]: allesGeselecteerd ? [] : zichtbaar.map((b) => b.id),
                    }));
                  }}
                >
                  {allesGeselecteerd || selZichtbaar.length > 0 ? <X size={12} aria-hidden="true" /> : <Check size={13} aria-hidden="true" />}
                  {selZichtbaar.length > 0 && <span>{selZichtbaar.length}/{zichtbaar.length}</span>}
                </button>

                <MailGroepSubgroepKiezer
                  taal={taal}
                  compact
                  actieveSubgroepId={effSubFilter}
                  totaalAantal={groepBerichten.length}
                  zonderSubAantal={zonderSubKiezerAantal}
                  subgroepen={subKiezerItems}
                  eigenLogos={staat.eigenLogos}
                  opKiesSubgroep={(id) => {
                    setSubgroepFilterPerGroep((p) => ({ ...p, [gid]: id }));
                    if (id) {
                      setSorteerPerGroep((p) => (p[gid] === 'subgroepen' || !p[gid] ? p : { ...p, [gid]: 'subgroepen' }));
                    }
                  }}
                  opOpenSubgroepInVenster={(sgId) => mailGroepenWerkruimteBeheer.openGroepVenster(sgId)}
                  opNieuweSubgroep={() => {
                    setNieuweSubVanGroepId((cur) => (cur === gid ? '' : gid));
                    setNieuweSubNaam('');
                  }}
                  dataAttributen={{ 'data-mail-wv-subgroep-knop': gid }}
                />

                <MailGroepSorteerKiezer
                  taal={taal}
                  compact
                  modi={[
                    { id: 'subgroepen', label: t('Підгрупи', 'Subgroepen'), kortLabel: t('Підгр.', 'Subgr.') },
                    { id: 'onderwerp_datum', label: t('Тема → дата', 'Onderwerp → datum'), kortLabel: t('Теми', 'Onderw.') },
                    { id: 'datum', label: t('За датою', 'Op datum'), kortLabel: t('Дата', 'Datum') },
                    { id: 'ontvangers_datum', label: t('Отримувачі → дата', 'Ontvangers → datum'), kortLabel: t('Отримув.', 'Ontv.') },
                    { id: 'afzenders_datum', label: t('Відправник → дата', 'Afzender → datum'), kortLabel: t('Відпр.', 'Afz.') },
                    { id: 'az', label: t('За алфавітом (А→Я)', 'Alfabetisch (A→Z)'), kortLabel: t('А→Я', 'A→Z') },
                    { id: 'handmatig', label: t('Вручну', 'Handmatig'), kortLabel: t('Вручну', 'Handm.') },
                  ]}
                  actieveModus={weergaveSorteer}
                  opKiesModus={(id) => setSorteerPerGroep((p) => ({ ...p, [gid]: id as GroepWeergaveSorteer }))}
                  richting={richtingPerGroep[gid] || 'nieuwste'}
                  opKiesRichting={(r) => setRichtingPerGroep((p) => ({ ...p, [gid]: r }))}
                  extraToggles={[
                    {
                      id: 'unread',
                      label: t('Лише непрочитані', 'Alleen ongelezen'),
                      actief: modus === 'unread',
                      opWissel: () => setFilterPerGroep((p) => ({ ...p, [gid]: modus === 'unread' ? 'all' : 'unread' })),
                    },
                    {
                      id: 'attachments',
                      label: t('Лише з вкладеннями', 'Alleen met bijlagen'),
                      actief: modus === 'attachments',
                      opWissel: () => setFilterPerGroep((p) => ({ ...p, [gid]: modus === 'attachments' ? 'all' : 'attachments' })),
                    },
                  ]}
                  dataAttributen={{ 'data-mail-wv-sorteer-knop': gid }}
                />

                <label className="mail-werk-venster-zoek">
                  <Search size={12} aria-hidden="true" />
                  <input
                    type="search"
                    value={zoekTerm}
                    onChange={(e) => setZoekPerGroep((p) => ({ ...p, [gid]: e.target.value }))}
                    placeholder={t('Пошук…', 'Zoeken…')}
                    aria-label={t('Пошук у групі', 'Zoeken in groep')}
                  />
                  {zoekTerm && (
                    <button
                      type="button"
                      className="mail-werk-venster-zoek-wis"
                      aria-label={t('Очистити пошук', 'Zoekopdracht wissen')}
                      onClick={() => setZoekPerGroep((p) => ({ ...p, [gid]: '' }))}
                    >
                      <X size={11} aria-hidden="true" />
                    </button>
                  )}
                </label>

                <MailGroepAntwoordMenuKnop
                  taal={taal}
                  weergave={selZichtbaar.length > 0 ? 'pil' : 'icoon'}
                  icoonMaat={13}
                  knopTekst={selZichtbaar.length > 0 ? String(selZichtbaar.length) : undefined}
                  knopTitel={t('Відповісти, переслати або додати групу до відповіді', 'Beantwoorden, doorsturen of toevoegen')}
                  menuTitel={groep.naam}
                  className="mail-wv-icoon-actie is-primair-icoon mail-wv-antwoord-actie"
                  actiefInMandje={inMandje}
                  dataAttributen={{ 'data-mail-wv-antwoord-groep': gid }}
                  opties={[
                    ...(selZichtbaar.length > 0
                      ? [
                          {
                            id: 'antwoord-selectie',
                            label: t(`Відповісти вибраним (${selZichtbaar.length})`, `Selectie (${selZichtbaar.length}) beantwoorden`),
                            icoon: 'antwoord-subgroep' as const,
                            opKlik: () =>
                              setAntwoordSignaalPerGroep((prev) => ({
                                ...prev,
                                [gid]: {
                                  n: (prev[gid]?.n || 0) + 1,
                                  doel: 'selectie',
                                },
                              })),
                          },
                          {
                            id: 'doorsturen-selectie',
                            label: t(`Переслати вибрані (${selZichtbaar.length})…`, `Selectie (${selZichtbaar.length}) doorsturen…`),
                            icoon: 'doorsturen-sectie' as const,
                            opKlik: () =>
                              openOpstelDoorsturenSectie({
                                titel: `${groep.naam} · ${selZichtbaar.length}`,
                                berichten: zichtbaar.filter((x) => selSet.has(x.id)),
                                taal,
                              }),
                          },
                          {
                            id: 'mandje-selectie',
                            label: t(`Додати вибрані (${selZichtbaar.length}) до відповіді (+↩)`, `Selectie (${selZichtbaar.length}) toevoegen (+↩)`),
                            icoon: 'mandje' as const,
                            opKlik: () => mailGroepenWerkruimteBeheer.wisselBerichtenInMandje(selZichtbaar),
                          },
                        ]
                      : []),
                    {
                      id: 'antwoord-groep',
                      label: t('Відповісти цій групі', 'Deze groep beantwoorden'),
                      sublabel: t('У нижній панелі', 'In onderste paneel'),
                      icoon: 'antwoord-groep',
                      scheiderErvoor: selZichtbaar.length > 0,
                      opKlik: () =>
                        setAntwoordSignaalPerGroep((prev) => ({
                          ...prev,
                          [gid]: {
                            n: (prev[gid]?.n || 0) + 1,
                            doel: 'groep',
                          },
                        })),
                    },
                    {
                      id: 'componist',
                      label: t('Розширений редактор відповіді…', 'Gecombineerde groepsbewerker…'),
                      icoon: 'componist',
                      opKlik: () => mailGroepenWerkruimteBeheer.openAntwoord(gid),
                    },
                    {
                      id: 'doorsturen-groep',
                      label: t('Написати / переслати в цю групу', 'Schrijven / doorsturen naar groep'),
                      icoon: 'doorsturen-groep',
                      scheiderErvoor: true,
                      opKlik: () =>
                        openOpstelVoorGroep({
                          groepId: gid,
                          groepNaam: groep.naam,
                          onderwerpen: groepBerichten.map((b) => b.onderwerp).filter(Boolean),
                          taal,
                        }),
                    },
                    {
                      id: 'doorsturen-sectie',
                      label: t('Переслати підбірку групи…', 'Groepsoverzicht doorsturen…'),
                      icoon: 'doorsturen-sectie',
                      opKlik: () =>
                        openOpstelDoorsturenSectie({
                          titel: groep.naam,
                          berichten: groepBerichten,
                          taal,
                        }),
                    },
                    {
                      id: 'mandje',
                      label: inMandje
                        ? t('Прибрати групу з відповіді (✓)', 'Uit antwoordselectie halen (✓)')
                        : t('Додати групу до відповіді (+↩)', 'Aan antwoord toevoegen (+↩)'),
                      icoon: 'mandje',
                      actief: inMandje,
                      scheiderErvoor: true,
                      opKlik: () => mailGroepenWerkruimteBeheer.wisselGroepInMandje(gid),
                    },
                  ]}
                />

                {allePlatteGroepen.length > 0 && (
                  <div className="mail-wv-menu-wrap mail-verplaats-menu">
                    <button
                      type="button"
                      className={staat.actiefMenuId === groepMenuKey ? 'mail-wv-icoon-actie active' : 'mail-wv-icoon-actie'}
                      title={t('У групу… (перемістити або додати)', 'Naar groep… (verplaatsen of toevoegen)')}
                      aria-label={t('У групу…', 'Naar groep…')}
                      onClick={() => {
                        sluitActiefGroepPortaalMenu();
                        mailGroepenWerkruimteBeheer.zetActiefMenu(staat.actiefMenuId === groepMenuKey ? null : groepMenuKey);
                      }}
                    >
                      <ArrowRightLeft size={13} aria-hidden="true" />
                    </button>
                    {staat.actiefMenuId === groepMenuKey && (
                      <div className="mail-wv-dropdown" role="menu">
                        {groep.ouderGroepId && (
                          <div className="mail-werk-venster-groep-menu-blok">
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                mailGroepenWerkruimteBeheer.zetActiefMenu(null);
                                void maakOnderGroep(groep, null);
                              }}
                            >
                              ↖ {t('Підняти цю групу на верхній рівень', 'Deze groep naar hoofdniveau verplaatsen')}
                            </button>
                          </div>
                        )}
                        {allePlatteGroepen.map(({ groep: doel, diepte, pad }) => {
                          const kandidaatCyclus: MailGroepDefinitie[] = groepen.map((g) => ({
                            id: g.id,
                            ouderGroepId: g.id === gid ? doel.id : (g.ouderGroepId ?? null),
                            naam: g.naam,
                            kleur: g.kleur,
                            icoon: g.icoon,
                            volgorde: g.volgorde,
                            actief: g.actief,
                            filter: g.filter,
                            uitgesloten: g.uitgesloten,
                          }));
                          const magNesten = groep.ouderGroepId !== doel.id && valideerGroepBoomGeenCyclus(kandidaatCyclus).ok;
                          return (
                            <div key={`mv:${doel.id}`} className="mail-werk-venster-groep-menu-blok" style={{ paddingLeft: 7 + Math.min(2, diepte) * 10 }}>
                              <div className="mail-werk-venster-groep-menu-doel" title={pad.join(' → ')}>
                                <GroepIcoonWeergave icoon={doel.icoon} kleur={doel.kleur} eigenLogos={staat.eigenLogos} maat={14} taal={taal} />
                                <strong>{doel.naam}</strong>
                                {diepte > 0 && <small>{pad.slice(0, -1).join(' → ')}</small>}
                              </div>
                              <button
                                type="button"
                                role="menuitem"
                                disabled={!magNesten}
                                onClick={() => {
                                  mailGroepenWerkruimteBeheer.zetActiefMenu(null);
                                  void maakOnderGroepMetControle(groep, doel.id);
                                }}
                              >
                                ↳ {t('Перенести всю цю групу сюди', 'Heleze groep hier plaatsen')}
                              </button>
                              <button
                                type="button"
                                role="menuitem"
                                disabled={!selZichtbaar.length}
                                onClick={() => {
                                  mailGroepenWerkruimteBeheer.zetActiefMenu(null);
                                  void verplaatsOfKopieerBerichten({
                                    berichtIds: selZichtbaar,
                                    doelGroepId: doel.id,
                                    bronGroepId: gid,
                                    verplaatsen: true,
                                  });
                                }}
                              >
                                ⇄ {t(`Перемістити вибрані (${selZichtbaar.length})`, `Geselecteerde verplaatsen (${selZichtbaar.length})`)}
                              </button>
                              <button
                                type="button"
                                role="menuitem"
                                disabled={!selZichtbaar.length}
                                onClick={() => {
                                  mailGroepenWerkruimteBeheer.zetActiefMenu(null);
                                  void verplaatsOfKopieerBerichten({
                                    berichtIds: selZichtbaar,
                                    doelGroepId: doel.id,
                                    bronGroepId: gid,
                                    verplaatsen: false,
                                  });
                                }}
                              >
                                ＋ {t(`Додати також сюди (${selZichtbaar.length})`, `Ook toevoegen (${selZichtbaar.length})`)}
                              </button>
                            </div>
                          );
                        })}
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            mailGroepenWerkruimteBeheer.zetActiefMenu(null);
                            mailGroepenWerkruimteBeheer.openBewerker(null, gid);
                          }}
                        >
                          <FolderPlus size={13} aria-hidden="true" />
                          <span>{t('+ Нова підгрупа тут', '+ Nieuwe subgroep hier')}</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}

                <div className="mail-wv-menu-wrap mail-kopieer-menu">
                  <button
                    type="button"
                    className={staat.actiefMenuId === actiesMenuKey ? 'mail-wv-icoon-actie active' : 'mail-wv-icoon-actie'}
                    title={t('Більше дій', 'Meer acties')}
                    aria-label={t('Більше дій', 'Meer acties')}
                    onClick={() => {
                      sluitActiefGroepPortaalMenu();
                      mailGroepenWerkruimteBeheer.zetActiefMenu(staat.actiefMenuId === actiesMenuKey ? null : actiesMenuKey);
                    }}
                  >
                    <MoreHorizontal size={14} aria-hidden="true" />
                  </button>
                  {staat.actiefMenuId === actiesMenuKey && (() => {
                    const doelBerichtenPost = selZichtbaar.length > 0
                      ? zichtbaar.filter((b) => selSet.has(b.id))
                      : zichtbaar;
                    const doelIdsPost = doelBerichtenPost.map((b) => b.id);
                    const heeftOngelezenPost = doelBerichtenPost.some((b) => b.ongelezen);
                    const alleSterPost = doelBerichtenPost.length > 0 && doelBerichtenPost.every((b) => b.ster);
                    const alleBelangrijkPost = doelBerichtenPost.length > 0 && doelBerichtenPost.every((b) => (b.labelIds || []).includes('IMPORTANT'));
                    return (
                    <div className="mail-wv-dropdown" role="menu">
                      {doelIdsPost.length > 0 && (
                        <>
                          <div className="mail-wv-dropdown-sectie">{t('Дії з поштою', 'Mailacties')}</div>
                          <button
                            type="button"
                            role="menuitem"
                            data-wv-post-actie="archive"
                            onClick={() => {
                              mailGroepenWerkruimteBeheer.zetActiefMenu(null);
                              void voerWvBulkActie(gid, doelIdsPost, 'archive');
                            }}
                          >
                            <Archive size={13} aria-hidden="true" />
                            <span>{t('Архівувати', 'Archiveren')} ({doelIdsPost.length})</span>
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            data-wv-post-actie="read-toggle"
                            onClick={() => {
                              mailGroepenWerkruimteBeheer.zetActiefMenu(null);
                              void voerWvBulkActie(gid, doelIdsPost, heeftOngelezenPost ? 'read' : 'unread');
                            }}
                          >
                            <MailOpen size={13} aria-hidden="true" />
                            <span>
                              {heeftOngelezenPost
                                ? t('Позначити прочитаним', 'Als gelezen markeren')
                                : t('Позначити непрочитаним', 'Als ongelezen markeren')}
                            </span>
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            data-wv-post-actie="star-toggle"
                            onClick={() => {
                              mailGroepenWerkruimteBeheer.zetActiefMenu(null);
                              void voerWvBulkActie(gid, doelIdsPost, alleSterPost ? 'unstar' : 'star');
                            }}
                          >
                            <Star size={13} aria-hidden="true" />
                            <span>{alleSterPost ? t('Прибрати зірочку', 'Ster verwijderen') : t('Додати зірочку', 'Met ster markeren')}</span>
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            data-wv-post-actie="important-toggle"
                            onClick={() => {
                              mailGroepenWerkruimteBeheer.zetActiefMenu(null);
                              void voerWvBulkActie(gid, doelIdsPost, alleBelangrijkPost ? 'unimportant' : 'important');
                            }}
                          >
                            <Bookmark size={13} aria-hidden="true" />
                            <span>{alleBelangrijkPost ? t('Зняти позначку важливого', 'Niet belangrijk') : t('Позначити важливим', 'Belangrijk markeren')}</span>
                          </button>
                          {opUitstelBerichten && doelBerichtenPost[0] && (
                            <button
                              type="button"
                              role="menuitem"
                              data-wv-post-actie="snooze"
                              onClick={(e) => {
                                const r = e.currentTarget.getBoundingClientRect();
                                mailGroepenWerkruimteBeheer.zetActiefMenu(null);
                                setWvSnoozeDoel(doelBerichtenPost[0]);
                                setWvSnoozeAnchor({ left: r.left, right: r.right, top: r.top, bottom: r.bottom });
                                setWvSnoozeSig((v) => v + 1);
                              }}
                            >
                              <Clock3 size={13} aria-hidden="true" />
                              <span>{t('Відкласти…', 'Uitstellen…')}</span>
                            </button>
                          )}
                          {opBrugBerichten && (
                            <>
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  mailGroepenWerkruimteBeheer.zetActiefMenu(null);
                                  void opBrugBerichten('taak', doelBerichtenPost);
                                }}
                              >
                                <CheckSquare size={13} aria-hidden="true" />
                                <span>{t('У Завдання', 'Naar Taken')}</span>
                              </button>
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  mailGroepenWerkruimteBeheer.zetActiefMenu(null);
                                  void opBrugBerichten('agenda', doelBerichtenPost);
                                }}
                              >
                                <CalendarPlus size={13} aria-hidden="true" />
                                <span>{t('До Календаря', 'Naar Agenda')}</span>
                              </button>
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  mailGroepenWerkruimteBeheer.zetActiefMenu(null);
                                  void opBrugBerichten('notitie', doelBerichtenPost);
                                }}
                              >
                                <FileText size={13} aria-hidden="true" />
                                <span>{t('У Нотатки', 'Naar Notities')}</span>
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            role="menuitem"
                            data-wv-post-actie="trash"
                            className="is-gevaar"
                            onClick={() => {
                              mailGroepenWerkruimteBeheer.zetActiefMenu(null);
                              void voerWvBulkActie(gid, doelIdsPost, 'trash');
                            }}
                          >
                            <Trash2 size={13} aria-hidden="true" />
                            <span>{t('До кошика', 'Naar prullenbak')} ({doelIdsPost.length})</span>
                          </button>
                          <div className="mail-antwoord-menu-scheider" aria-hidden="true" />
                        </>
                      )}
                      <button
                        type="button"
                        role="menuitem"
                        disabled={!selZichtbaar.length}
                        onClick={() => {
                          mailGroepenWerkruimteBeheer.zetActiefMenu(null);
                          zetKlembordVanSelectie(gid, groep.naam, selZichtbaar, 'kopieren');
                        }}
                      >
                        <Copy size={13} aria-hidden="true" />
                        <span>{t('Копіювати вибрані (Ctrl+C)', 'Selectie kopiëren (Ctrl+C)')}</span>
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        disabled={!selZichtbaar.length}
                        onClick={() => {
                          mailGroepenWerkruimteBeheer.zetActiefMenu(null);
                          zetKlembordVanSelectie(gid, groep.naam, selZichtbaar, 'knippen');
                        }}
                      >
                        <Scissors size={13} aria-hidden="true" />
                        <span>{t('Вирізати вибрані (Ctrl+X)', 'Selectie knippen (Ctrl+X)')}</span>
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        disabled={!staat.klembord?.berichtIds.length}
                        onClick={() => {
                          mailGroepenWerkruimteBeheer.zetActiefMenu(null);
                          void plakKlembordInGroep(gid);
                        }}
                      >
                        <ClipboardPaste size={13} aria-hidden="true" />
                        <span>{t('Вставити скопійовані (Ctrl+V)', 'Gekopieerde plakken (Ctrl+V)')}</span>
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        disabled={!zichtbaar.length}
                        onClick={() => {
                          mailGroepenWerkruimteBeheer.zetActiefMenu(null);
                          const doel = selZichtbaar.length ? zichtbaar.filter((b) => selSet.has(b.id)) : zichtbaar;
                          void schrijfSysteemKlembord(formateerBerichtenTekst(doel, nl));
                        }}
                      >
                        <Copy size={13} aria-hidden="true" />
                        <span>{t('Копіювати список (тема · відправник)', 'Lijst kopiëren (onderwerp · afzender)')}</span>
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        disabled={!zichtbaar.length}
                        onClick={() => {
                          mailGroepenWerkruimteBeheer.zetActiefMenu(null);
                          const doel = selZichtbaar.length ? zichtbaar.filter((b) => selSet.has(b.id)) : zichtbaar;
                          void schrijfSysteemKlembord(doel.map((b) => b.onderwerp || '').filter(Boolean).join('\n'));
                        }}
                      >
                        <Copy size={13} aria-hidden="true" />
                        <span>{t('Копіювати лише теми', 'Alleen onderwerpen kopiëren')}</span>
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          mailGroepenWerkruimteBeheer.zetActiefMenu(null);
                          mailGroepenWerkruimteBeheer.openBewerker(null, gid);
                        }}
                      >
                        <FolderPlus size={13} aria-hidden="true" />
                        <span>{t('+ Створити підгрупу', '+ Subgroep maken')}</span>
                      </button>
                      {groep.ouderGroepId && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            mailGroepenWerkruimteBeheer.zetActiefMenu(null);
                            void maakOnderGroep(groep, null);
                          }}
                        >
                          <ArrowUp size={13} aria-hidden="true" />
                          <span>{t('↖ Підняти на верхній рівень', '↖ Naar hoofdniveau')}</span>
                        </button>
                      )}
                      {selZichtbaar.length > 0 && (
                        <button
                          type="button"
                          role="menuitem"
                          className="is-gevaar"
                          onClick={() => {
                            mailGroepenWerkruimteBeheer.zetActiefMenu(null);
                            void verwijderSelectieUitGroep(gid, selZichtbaar);
                          }}
                        >
                          <Trash2 size={13} aria-hidden="true" />
                          <span>{t(`Прибрати вибрані з групи (${selZichtbaar.length})`, `Selectie uit groep halen (${selZichtbaar.length})`)}</span>
                        </button>
                      )}
                    </div>
                    );
                  })()}
                </div>

                <button
                  type="button"
                  className="mail-wv-icoon-actie"
                  data-mail-wv-vouw-alles="1"
                  disabled={!kanVouwen}
                  title={vouwAllesDicht ? t('Розгорнути всі підгрупи й розділи', 'Alle subgroepen uitklappen') : t('Згорнути всі підгрупи й розділи', 'Alle subgroepen inklappen')}
                  aria-label={t('Згорнути або розгорнути всі підгрупи', 'Alle subgroepen in-/uitklappen')}
                  onClick={() => {
                    if (toonSubgroepSecties && subgroepen.length > 0) {
                      mailGroepenWerkruimteBeheer.zetGroepenIngeklaptVeel(subgroepen.map((s) => s.id), !alleSubsDicht);
                    } else if (wvClusterKeys.length > 0) {
                      const nextClosed = !alleWvClustersDicht;
                      setGeslotenWvClusters((prev) => {
                        const copy = { ...prev };
                        for (const k of wvClusterKeys) copy[k] = nextClosed;
                        return copy;
                      });
                    }
                  }}
                >
                  {vouwAllesDicht ? <ChevronsUpDown size={13} aria-hidden="true" /> : <ChevronsDownUp size={13} aria-hidden="true" />}
                </button>

                <button
                  type="button"
                  className="mail-wv-icoon-actie"
                  title={t('Налаштування групи (назва, значок, колір, правила)', 'Groep instellen')}
                  aria-label={t('Налаштування групи', 'Groep instellen')}
                  onClick={() => mailGroepenWerkruimteBeheer.openBewerker(groep, groep.ouderGroepId)}
                >
                  <Settings2 size={13} aria-hidden="true" />
                </button>
              </div>
              {nieuweSubVanGroepId === gid && (
                <div className="mail-wv-nieuwe-sub-balk">
                  <input
                    type="text"
                    value={nieuweSubNaam}
                    onChange={(e) => setNieuweSubNaam(e.target.value)}
                    placeholder={t(`Назва нової підгрупи в «${groep.naam}»…`, `Naam van subgroep in ‘${groep.naam}’…`)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && nieuweSubNaam.trim()) {
                        e.preventDefault();
                        void maakSnelleSubgroep(gid, nieuweSubNaam);
                      } else if (e.key === 'Escape') {
                        setNieuweSubVanGroepId('');
                        setNieuweSubNaam('');
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="mail-groep-actie-primair is-compact"
                    disabled={nieuweSubBezig || !nieuweSubNaam.trim()}
                    onClick={() => void maakSnelleSubgroep(gid, nieuweSubNaam)}
                  >
                    {t('Створити', 'Maken')}
                  </button>
                  <button
                    type="button"
                    className="mail-groep-actie is-compact"
                    onClick={() => {
                      setNieuweSubVanGroepId('');
                      setNieuweSubNaam('');
                    }}
                  >
                    {t('Скасувати', 'Annuleren')}
                  </button>
                </div>
              )}
            </div>

            {staat.klembord && staat.klembord.berichtIds.length > 0 && (
              <div className="mail-werk-venster-plak-houder is-balk">
                <button
                  type="button"
                  className="mail-werk-venster-plak-knop"
                  onClick={() => void plakKlembordInGroep(gid)}
                >
                  <ClipboardPaste size={12} aria-hidden="true" />
                  <span>
                    {staat.klembord.modus === 'knippen'
                      ? t(`Перенести ${staat.klembord.berichtIds.length} листів (Ctrl+V)`, `${staat.klembord.berichtIds.length} verplaatsen (Ctrl+V)`)
                      : t(`Вставити ${staat.klembord.berichtIds.length} листів (Ctrl+V)`, `${staat.klembord.berichtIds.length} plakken (Ctrl+V)`)}
                  </span>
                </button>
                <button
                  type="button"
                  className="mail-werk-venster-plak-wis"
                  onClick={() => mailGroepenWerkruimteBeheer.zetKlembord(null)}
                >
                  <X size={12} aria-hidden="true" />
                </button>
              </div>
            )}

            {relevanteUndo && (
              <div className="mail-werk-venster-ongedaan" role="status" aria-live="polite">
                <span>{nl ? relevanteUndo.beschrijvingNl : relevanteUndo.beschrijvingUk}</span>
                <div className="mail-werk-venster-selectie-acties">
                  <button
                    type="button"
                    disabled={undoBusyId === relevanteUndo.id}
                    onClick={() => void voerOngedaanUit(relevanteUndo.id)}
                  >
                    <Undo2 size={12} aria-hidden="true" />
                    <span>{t('Скасувати (Ctrl+Z)', 'Ongedaan (Ctrl+Z)')}</span>
                  </button>
                  <button type="button" onClick={() => mailGroepenWerkruimteBeheer.wisOngedaan(relevanteUndo.id)}>
                    <X size={12} aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}

            {fout && (
              <div className="mail-werk-venster-fout" role="alert">
                <span>{fout}</span>
                <button type="button" onClick={() => setFoutPerGroep((p) => ({ ...p, [gid]: '' }))}>
                  <X size={12} aria-hidden="true" />
                </button>
              </div>
            )}

            <div
              className="mail-werk-venster-lijst"
              style={wvDichtheidVars}
              data-mail-subgroepen-ouder={toonSubgroepSecties ? gid : undefined}
              data-mail-subgroepen-ouder-naam={toonSubgroepSecties ? groep.naam : undefined}
              data-mail-lijst-groep={!toonSubgroepSecties ? gid : undefined}
              data-mail-lijst-groep-naam={!toonSubgroepSecties ? groep.naam : undefined}
              onDragOver={(e) => {
                const payloadType = staat.actieveSleep?.soort;
                if (!payloadType) return;
                e.preventDefault();
                e.stopPropagation();
                const slot = vindInvoegSlotOpPunt(e.clientX, e.clientY, {
                  payloadSoort: payloadType,
                  bronGroepId: staat.actieveSleep?.bronGroepId,
                  enkelBerichtId: payloadType === 'berichten' && staat.actieveSleep?.berichtIds.length === 1 ? staat.actieveSleep.berichtIds[0] : undefined,
                });
                if (slot?.soort === 'tussen-berichten') {
                  setSleepOverBerichtId('');
                  setSleepOverId('');
                  toonInvoegLijn(slot.lineLeft, slot.lineWidth, slot.lineTop, t(`↕ Вставити у «${slot.doelGroepNaam}» тут`, `↕ Hier in ‘${slot.doelGroepNaam}’ plaatsen`));
                  return;
                }
                if (slot?.soort === 'tussen-subgroepen') {
                  setSleepOverBerichtId('');
                  setSleepOverId('');
                  toonInvoegLijn(slot.lineLeft, slot.lineWidth, slot.lineTop, t(`↳ Вставити підгрупу в «${slot.ouderGroepNaam}» тут`, `↳ Subgroep hier in ‘${slot.ouderGroepNaam}’`));
                  return;
                }
                verbergInvoegLijn();
                if (slot?.soort === 'doel-element' && slot.onderliggendBerichtId && slot.enclosingGroepId) {
                  setSleepOverBerichtId(`${slot.enclosingGroepId}:${slot.onderliggendBerichtId}`);
                } else if (slot?.soort === 'doel-element' && slot.enclosingGroepId && slot.enclosingGroepId !== gid) {
                  setSleepOverId(slot.enclosingGroepId);
                }
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                  verbergInvoegLijn();
                }
              }}
              onDrop={(e) => {
                e.preventDefault();
                e.stopPropagation();
                const payload = leesMailSleepGegevens(e.dataTransfer);
                const slot = payload ? vindInvoegSlotOpPunt(e.clientX, e.clientY, {
                  payloadSoort: payload.soort,
                  bronGroepId: payload.bronGroepId,
                  enkelBerichtId: payload.soort === 'berichten' && payload.berichtIds.length === 1 ? payload.berichtIds[0] : undefined,
                }) : null;
                verbergInvoegLijn();
                setSleepOverBerichtId('');
                setSleepOverId('');
                mailGroepenWerkruimteBeheer.zetActieveSleep(null);
                if (!payload) return;
                if (slot?.soort === 'tussen-berichten') {
                  void plaatsOpRijPositie(payload, slot.doelGroepId, slot.ankerBerichtId, slot.zone);
                  return;
                }
                if (slot?.soort === 'tussen-subgroepen' && payload.bronGroepId) {
                  void plaatsGroepTussenSubgroepen(slot.ouderGroepId, payload.bronGroepId, slot.ankerSubId, slot.zone, false);
                  return;
                }
                if (slot?.soort === 'doel-element') {
                  if (payload.soort === 'berichten' && slot.onderliggendBerichtId) {
                    mailGroepenWerkruimteBeheer.openDropKeuze(payload, { soort: 'bericht', doelBerichtId: slot.onderliggendBerichtId, doelGroepId: slot.enclosingGroepId || gid });
                    return;
                  }
                  if (slot.enclosingGroepId && slot.enclosingGroepId !== gid) {
                    verwerkDropOpGroep(slot.enclosingGroepId, payload);
                    return;
                  }
                }
                verwerkDropOpGroep(gid, payload);
              }}
            >
              {selZichtbaar.length > 0 &&
                !enkeleSubVoorSelectie &&
                renderWvSelectieBalk(zichtbaar, null)}
              {toonSubgroepSecties ? (
                <>
                  {subgroepen.length === 0 && effSubFilter === '' && (
                    <div
                      className={`mail-subgroep-leeg-zone${sleepOverId === gid ? ' is-sleep-doel' : ''}`}
                      onDragOver={(e) => {
                        if (staat.actieveSleep?.soort === 'hele-groep' && staat.actieveSleep.bronGroepId !== gid) {
                          e.preventDefault();
                          e.stopPropagation();
                          if (sleepOverId !== gid) setSleepOverId(gid);
                        }
                      }}
                      onDrop={(e) => {
                        const payload = leesMailSleepGegevens(e.dataTransfer);
                        if (payload?.soort === 'hele-groep' && payload.bronGroepId && payload.bronGroepId !== gid) {
                          e.preventDefault();
                          e.stopPropagation();
                          verbergInvoegLijn();
                          setSleepOverId('');
                          void plaatsGroepTussenSubgroepen(gid, payload.bronGroepId, null, 'onder', false);
                        }
                      }}
                    >
                      <span>{t('Підгруп поки немає — відкрийте «Підгрупи» для створення або перетягніть сюди іншу групу чи вікно.', 'Nog geen subgroepen — open ‘Subgroepen’ of sleep hier een groep naartoe.')}</span>
                      <button
                        type="button"
                        className="mail-wv-mini-pil"
                        onClick={() => {
                          setNieuweSubVanGroepId(gid);
                          setNieuweSubNaam('');
                        }}
                      >
                        {t('+ Підгрупа', '+ Subgroep')}
                      </button>
                    </div>
                  )}
                  {zichtbareSubgroepen.map((sg) => {
                    const sgItems = subBerichtenMap.get(sg.id) || [];
                    const sgDicht = ingeklaptSet.has(sg.id);
                    const sgHeeftOngelezen = sgItems.some((x) => x.ongelezen);
                    const sgInMandje = staat.antwoordMandje.groepIds.includes(sg.id);
                    return (
                      <section
                        key={sg.id}
                        data-mail-drop-groep={sg.id}
                        data-mail-drop-groep-naam={sg.naam}
                        className={`mail-subgroep-blok${sgDicht ? ' is-gesloten' : ''}${sgHeeftOngelezen ? ' is-ongelezen' : ''}${sleepOverId === sg.id ? ' is-sleep-doel' : ''}`}
                        onDragOver={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          const payloadType = staat.actieveSleep?.soort || 'berichten';
                          const slot = vindInvoegSlotOpPunt(e.clientX, e.clientY, {
                            payloadSoort: payloadType,
                            bronGroepId: staat.actieveSleep?.bronGroepId,
                            enkelBerichtId: payloadType === 'berichten' && staat.actieveSleep?.berichtIds.length === 1 ? staat.actieveSleep.berichtIds[0] : undefined,
                          });
                          if (slot?.soort === 'tussen-subgroepen') {
                            setSleepOverId('');
                            toonInvoegLijn(slot.lineLeft, slot.lineWidth, slot.lineTop, t(`↳ Вставити підгрупу в «${slot.ouderGroepNaam}» тут`, `↳ Subgroep hier in ‘${slot.ouderGroepNaam}’`));
                            return;
                          }
                          if (slot?.soort === 'tussen-berichten') {
                            setSleepOverId('');
                            toonInvoegLijn(slot.lineLeft, slot.lineWidth, slot.lineTop, t(`↕ Вставити у «${slot.doelGroepNaam}» тут`, `↕ Hier in ‘${slot.doelGroepNaam}’ plaatsen`));
                            return;
                          }
                          verbergInvoegLijn();
                          if (sleepOverId !== sg.id) setSleepOverId(sg.id);
                        }}
                        onDragLeave={(e) => {
                          if (!e.currentTarget.contains(e.relatedTarget as Node) && sleepOverId === sg.id) {
                            setSleepOverId('');
                          }
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          const payload = leesMailSleepGegevens(e.dataTransfer);
                          const slot = payload ? vindInvoegSlotOpPunt(e.clientX, e.clientY, {
                            payloadSoort: payload.soort,
                            bronGroepId: payload.bronGroepId,
                            enkelBerichtId: payload.soort === 'berichten' && payload.berichtIds.length === 1 ? payload.berichtIds[0] : undefined,
                          }) : null;
                          verbergInvoegLijn();
                          setSleepOverId('');
                          mailGroepenWerkruimteBeheer.zetActieveSleep(null);
                          if (!payload) return;
                          if (slot?.soort === 'tussen-subgroepen' && payload.bronGroepId) {
                            void plaatsGroepTussenSubgroepen(slot.ouderGroepId, payload.bronGroepId, slot.ankerSubId, slot.zone, false);
                            return;
                          }
                          if (slot?.soort === 'tussen-berichten') {
                            void plaatsOpRijPositie(payload, slot.doelGroepId, slot.ankerBerichtId, slot.zone);
                            return;
                          }
                          if (slot?.soort === 'doel-element' && payload.soort === 'berichten' && slot.onderliggendBerichtId) {
                            mailGroepenWerkruimteBeheer.openDropKeuze(payload, { soort: 'bericht', doelBerichtId: slot.onderliggendBerichtId, doelGroepId: slot.enclosingGroepId || sg.id });
                            return;
                          }
                          if (payload.soort === 'hele-groep' && gid !== sg.id && gid !== payload.bronGroepId) {
                            mailGroepenWerkruimteBeheer.openDropKeuze(payload, { soort: 'groep', doelGroepId: gid, voorgesteldSubgroepId: sg.id });
                            return;
                          }
                          void verwerkDropOpGroep(sg.id, payload);
                        }}
                      >
                        <div
                          className="mail-subgroep-kop"
                          onClick={() => mailGroepenWerkruimteBeheer.wisselGroepIngeklapt(sg.id)}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            setCtxMenu({
                              x: e.clientX,
                              y: e.clientY,
                              titel: sg.naam,
                              acties: [
                                { id: 'open', label: t('Відкрити в окремому вікні', 'In apart venster openen'), icoon: <Layers size={14} />, opKlik: () => mailGroepenWerkruimteBeheer.openGroepVenster(sg.id) },
                                { id: 'mandje', label: sgInMandje ? t('Прибрати з відповіді', 'Uit antwoord halen') : t('Додати підгрупу до відповіді (+↩)', 'Aan antwoord toevoegen (+↩)'), icoon: <Reply size={14} />, opKlik: () => mailGroepenWerkruimteBeheer.wisselGroepInMandje(sg.id) },
                                { id: 'copy', label: t('Копіювати назву підгрупи', 'Naam kopiëren'), icoon: <Copy size={14} />, opKlik: () => void schrijfSysteemKlembord(sg.naam) },
                                { id: 'root', label: t('↖ Підняти на верхній рівень', '↖ Naar hoofdniveau'), icoon: <ArrowUp size={14} />, opKlik: () => void maakOnderGroep(sg, null) },
                                { id: 'edit', label: t('Редагувати підгрупу', 'Subgroep bewerken'), icoon: <Pencil size={14} />, opKlik: () => mailGroepenWerkruimteBeheer.openBewerker(sg, sg.ouderGroepId) },
                              ],
                            });
                          }}
                        >
                          <span className="mail-subgroep-kop-links">
                            {sgItems.length > 0 && (() => {
                              const sgIds = sgItems.map((x) => x.id);
                              const sgAlleSel = sgIds.every((id) => selSet.has(id));
                              const sgDeelsSel = !sgAlleSel && sgIds.some((id) => selSet.has(id));
                              return (
                                <button
                                  type="button"
                                  role="checkbox"
                                  aria-checked={sgDeelsSel ? 'mixed' : sgAlleSel}
                                  aria-label={`${t('Обрати всі листи підгрупи', 'Alle berichten van subgroep selecteren')}: ${sg.naam}`}
                                  className={`mail-groep-lezer-cluster-check${sgAlleSel ? ' is-selected' : sgDeelsSel ? ' is-partial' : ''}`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setSelectiePerGroep((prev) => {
                                      const huidig = new Set(prev[gid] || []);
                                      if (sgAlleSel) sgIds.forEach((id) => huidig.delete(id));
                                      else sgIds.forEach((id) => huidig.add(id));
                                      return { ...prev, [gid]: [...huidig] };
                                    });
                                  }}
                                >
                                  {(sgAlleSel || sgDeelsSel) && (
                                    sgDeelsSel ? <Minus size={12} aria-hidden="true" /> : <Check size={12} aria-hidden="true" />
                                  )}
                                </button>
                              );
                            })()}
                            {sgDicht ? <ChevronRight size={13} aria-hidden="true" /> : <ChevronDown size={13} aria-hidden="true" />}
                            <span
                              className="mail-rij-sleep-greep is-compact"
                              draggable
                              onClick={(e) => e.stopPropagation()}
                              onDragStart={(e) => {
                                zetMailSleepGegevens(e.dataTransfer, {
                                  soort: 'hele-groep',
                                  berichtIds: sgItems.map((x) => x.id),
                                  onderwerpen: [sg.naam],
                                  bronGroepId: sg.id,
                                  bronGroepNaam: sg.naam,
                                }, e.currentTarget);
                              }}
                              onDragEnd={() => {
                                verbergInvoegLijn();
                                mailGroepenWerkruimteBeheer.zetActieveSleep(null);
                              }}
                            >
                              <GripVertical size={12} aria-hidden="true" />
                            </span>
                            <GroepIcoonWeergave icoon={sg.icoon} kleur={sg.kleur} eigenLogos={staat.eigenLogos} maat={15} taal={taal} />
                            <strong>{sg.naam}</strong>
                            <em className="mail-groep-teller">{sgItems.length}</em>
                          </span>
                          <span className="mail-subgroep-kop-acties" onClick={(e) => e.stopPropagation()}>
                            <MailGroepAntwoordMenuKnop
                              taal={taal}
                              weergave="icoon"
                              icoonMaat={12}
                              actiefInMandje={sgInMandje}
                              knopTitel={t(`Відповісти або переслати «${sg.naam}»`, `‘${sg.naam}’ beantwoorden of doorsturen`)}
                              menuTitel={sg.naam}
                              dataAttributen={{ 'data-mail-subgroep-antwoord-menu': sg.id }}
                              opties={[
                                {
                                  id: 'antwoord-subgroep',
                                  label: t(`Відповісти підгрупі «${sg.naam}»`, `Subgroep ‘${sg.naam}’ beantwoorden`),
                                  icoon: 'antwoord-subgroep',
                                  opKlik: () =>
                                    setAntwoordSignaalPerGroep((prev) => ({
                                      ...prev,
                                      [gid]: {
                                        n: (prev[gid]?.n || 0) + 1,
                                        doel: 'subgroep',
                                        subgroepId: sg.id,
                                      },
                                    })),
                                },
                                {
                                  id: 'antwoord-groep',
                                  label: t(`Відповісти всій групі «${groep.naam}»`, `Hele groep ‘${groep.naam}’ beantwoorden`),
                                  icoon: 'antwoord-groep',
                                  opKlik: () =>
                                    setAntwoordSignaalPerGroep((prev) => ({
                                      ...prev,
                                      [gid]: {
                                        n: (prev[gid]?.n || 0) + 1,
                                        doel: 'groep',
                                      },
                                    })),
                                },
                                {
                                  id: 'doorsturen-groep',
                                  label: t(`Написати / переслати в «${sg.naam}»`, `Schrijven naar ‘${sg.naam}’`),
                                  icoon: 'doorsturen-groep',
                                  scheiderErvoor: true,
                                  opKlik: () =>
                                    openOpstelVoorGroep({
                                      groepId: sg.id,
                                      groepNaam: sg.naam,
                                      onderwerpen: sgItems.map((x) => x.onderwerp).filter(Boolean),
                                      taal,
                                    }),
                                },
                                {
                                  id: 'doorsturen-sectie',
                                  label: t('Переслати весь розділ (підбірку)…', 'Hele sectie doorsturen…'),
                                  icoon: 'doorsturen-sectie',
                                  opKlik: () =>
                                    openOpstelDoorsturenSectie({
                                      titel: `${groep.naam} · ${sg.naam}`,
                                      berichten: sgItems,
                                      taal,
                                    }),
                                },
                                {
                                  id: 'mandje-sectie',
                                  label: sgInMandje
                                    ? t('Прибрати підгрупу з відповіді (✓)', 'Uit selectie halen (✓)')
                                    : t('Додати весь розділ до відповіді (+↩)', 'Hele sectie toevoegen (+↩)'),
                                  icoon: 'mandje',
                                  actief: sgInMandje,
                                  scheiderErvoor: true,
                                  opKlik: () => mailGroepenWerkruimteBeheer.wisselGroepInMandje(sg.id),
                                },
                              ]}
                            />
                            <button
                              type="button"
                              title={t('Відкрити в окремому вікні', 'Openen in apart venster')}
                              onClick={() => mailGroepenWerkruimteBeheer.openGroepVenster(sg.id)}
                            >
                              ↗
                            </button>
                            <button
                              type="button"
                              title={t('Редагувати підгрупу', 'Subgroep bewerken')}
                              onClick={() => mailGroepenWerkruimteBeheer.openBewerker(sg, sg.ouderGroepId)}
                            >
                              <Pencil size={12} aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              data-mail-subgroep-acties-menu={sg.id}
                              aria-haspopup="menu"
                              aria-expanded={subActiesMenu?.sg.id === sg.id}
                              title={t(`Дії з листами та підгрупою «${sg.naam}»`, `Acties voor ‘${sg.naam}’`)}
                              aria-label={t(`Дії з підгрупою «${sg.naam}»`, `Acties voor subgroep ‘${sg.naam}’`)}
                              onClick={(e) => {
                                e.stopPropagation();
                                const r = e.currentTarget.getBoundingClientRect();
                                setSubActiesMenu((cur) =>
                                  cur?.sg.id === sg.id
                                    ? null
                                    : {
                                        sg,
                                        items: sgItems,
                                        gid,
                                        rect: { left: r.left, right: r.right, top: r.top, bottom: r.bottom },
                                      },
                                );
                              }}
                            >
                              <MoreHorizontal size={12} aria-hidden="true" />
                            </button>
                          </span>
                        </div>
                        {!sgDicht && (
                          <div
                            className="mail-subgroep-inhoud"
                            data-mail-lijst-groep={sg.id}
                            data-mail-lijst-groep-naam={sg.naam}
                          >
                            {enkeleSubVoorSelectie?.id === sg.id &&
                              renderWvSelectieBalk(sgItems, sg)}
                            {sgItems.map((b) => renderBerichtRij(sg.id, sg, b, sgItems, selSet, selZichtbaar, gekniptIds, gid))}
                            {!sgItems.length && (
                              <small className="mail-subgroep-leeg">{t('Киньте лист сюди, щоб додати у підгрупу.', 'Sleep een bericht hierheen.')}</small>
                            )}
                          </div>
                        )}
                      </section>
                    );
                  })}

                  {(!effSubFilter || effSubFilter === '__zonder__') && (
                    <section
                      data-mail-drop-zonder-subgroep={gid}
                      className={`mail-subgroep-blok is-zonder${sleepOverZonderId === gid ? ' is-sleep-doel' : ''}`}
                      onDragOver={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        verbergInvoegLijn();
                        if (sleepOverZonderId !== gid) setSleepOverZonderId(gid);
                      }}
                      onDragLeave={(e) => {
                        if (!e.currentTarget.contains(e.relatedTarget as Node) && sleepOverZonderId === gid) {
                          setSleepOverZonderId('');
                        }
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        const payload = leesMailSleepGegevens(e.dataTransfer);
                        if (payload?.berichtIds.length) void plaatsInZonderSubgroep(gid, payload);
                        else setSleepOverZonderId('');
                      }}
                    >
                      <div className="mail-subgroep-kop is-zonder">
                        <span className="mail-subgroep-kop-links">
                          <Inbox size={13} aria-hidden="true" />
                          <strong>{t('Інші листи без підгрупи', 'Overige zonder subgroep')}</strong>
                          <em className="mail-groep-teller">{zonderSubBerichten.length}</em>
                        </span>
                        <small className="mail-subgroep-hint">{t('Киньте сюди, щоб винести з підгрупи', 'Sleep hierheen om uit subgroep te halen')}</small>
                      </div>
                      <div
                        className="mail-subgroep-inhoud"
                        data-mail-lijst-groep={gid}
                        data-mail-lijst-groep-naam={groep.naam}
                      >
                        {zonderSubBerichten.map((b) => renderBerichtRij(gid, groep, b, zonderSubBerichten, selSet, selZichtbaar, gekniptIds))}
                        {!zonderSubBerichten.length && (
                          <small className="mail-subgroep-leeg">{t('Усі листи розподілено по підгрупах.', 'Alle berichten zitten in een subgroep.')}</small>
                        )}
                      </div>
                    </section>
                  )}
                </>
              ) : isClusterModus ? (
                wvClusters.map((cl) => {
                  const ck = `${gid}:${cl.sleutel}`;
                  const clDicht = Boolean(geslotenWvClusters[ck]);
                  return (
                    <section key={ck} className="mail-subgroep-blok">
                      <div
                        className="mail-subgroep-kop"
                        role="button"
                        tabIndex={0}
                        aria-expanded={!clDicht}
                        onClick={(e) => {
                          if ((e.target as HTMLElement).closest('button')) return;
                          setGeslotenWvClusters((prev) => ({ ...prev, [ck]: !prev[ck] }));
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setGeslotenWvClusters((prev) => ({ ...prev, [ck]: !prev[ck] }));
                          }
                        }}
                      >
                        <span className="mail-subgroep-kop-links">
                          {cl.berichten.length > 0 && (() => {
                            const clIds = cl.berichten.map((x) => x.id);
                            const clAlleSel = clIds.every((id) => selSet.has(id));
                            const clDeelsSel = !clAlleSel && clIds.some((id) => selSet.has(id));
                            return (
                              <button
                                type="button"
                                role="checkbox"
                                aria-checked={clDeelsSel ? 'mixed' : clAlleSel}
                                aria-label={`${t('Обрати всі листи в розділі', 'Alle berichten in sectie selecteren')}: ${cl.titel}`}
                                className={`mail-groep-lezer-cluster-check${clAlleSel ? ' is-selected' : clDeelsSel ? ' is-partial' : ''}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectiePerGroep((prev) => {
                                    const huidig = new Set(prev[gid] || []);
                                    if (clAlleSel) clIds.forEach((id) => huidig.delete(id));
                                    else clIds.forEach((id) => huidig.add(id));
                                    return { ...prev, [gid]: [...huidig] };
                                  });
                                }}
                              >
                                {(clAlleSel || clDeelsSel) && (
                                  clDeelsSel ? <Minus size={12} aria-hidden="true" /> : <Check size={12} aria-hidden="true" />
                                )}
                              </button>
                            );
                          })()}
                          {clDicht ? <ChevronRight size={13} aria-hidden="true" /> : <ChevronDown size={13} aria-hidden="true" />}
                          <strong>{cl.titel}</strong>
                          <em className="mail-groep-teller">{cl.berichten.length}</em>
                        </span>
                        <span className="mail-subgroep-kop-acties">
                          <MailGroepAntwoordMenuKnop
                            taal={taal}
                            weergave="icoon"
                            icoonMaat={12}
                            actiefInMandje={cl.berichten.length > 0 && cl.berichten.every((x) => staat.antwoordMandje.berichtIds.includes(x.id))}
                            knopTitel={t('Відповісти або переслати розділ', 'Sectie beantwoorden of doorsturen')}
                            menuTitel={cl.titel}
                            opties={[
                              {
                                id: 'antwoord-selectie',
                                label: t('Відповісти учасникам розділу', 'Deelnemers beantwoorden'),
                                icoon: 'antwoord-subgroep',
                                opKlik: () => {
                                  setSelectiePerGroep((prev) => ({ ...prev, [gid]: cl.berichten.map((x) => x.id) }));
                                  setAntwoordSignaalPerGroep((prev) => ({
                                    ...prev,
                                    [gid]: {
                                      n: (prev[gid]?.n || 0) + 1,
                                      doel: 'selectie',
                                    },
                                  }));
                                },
                              },
                              {
                                id: 'doorsturen-sectie',
                                label: t('Переслати весь розділ (підбірку)…', 'Hele sectie doorsturen…'),
                                icoon: 'doorsturen-sectie',
                                scheiderErvoor: true,
                                opKlik: () =>
                                  openOpstelDoorsturenSectie({
                                    titel: `${groep.naam} · ${cl.titel}`,
                                    berichten: cl.berichten,
                                    taal,
                                  }),
                              },
                              {
                                id: 'mandje-sectie',
                                label: cl.berichten.every((x) => staat.antwoordMandje.berichtIds.includes(x.id))
                                  ? t('Прибрати розділ із відповіді (✓)', 'Uit selectie halen (✓)')
                                  : t('Додати весь розділ до відповіді (+↩)', 'Hele sectie toevoegen (+↩)'),
                                icoon: 'mandje',
                                actief: cl.berichten.length > 0 && cl.berichten.every((x) => staat.antwoordMandje.berichtIds.includes(x.id)),
                                scheiderErvoor: true,
                                opKlik: () => mailGroepenWerkruimteBeheer.wisselBerichtenInMandje(cl.berichten.map((x) => x.id)),
                              },
                            ]}
                          />
                          <button
                            type="button"
                            title={t('Відкрити цей кластер у власному вікні', 'In apart venster openen')}
                            onClick={() =>
                              mailGroepenWerkruimteBeheer.openClusterMiniVenster({
                                sleutel: `${gid}-${cl.sleutel}`,
                                titel: cl.titel,
                                berichtIds: cl.berichten.map((x) => x.id),
                                bronGroepId: gid,
                                bronGroepNaam: groep.naam,
                                kleur: groep.kleur,
                              })
                            }
                          >
                            ↗
                          </button>
                        </span>
                      </div>
                      {!clDicht && (
                        <div className="mail-subgroep-inhoud">
                          {cl.berichten.map((b) => renderBerichtRij(gid, groep, b, cl.berichten, selSet, selZichtbaar, gekniptIds))}
                        </div>
                      )}
                    </section>
                  );
                })
              ) : (
                zichtbaar.map((b) => renderBerichtRij(gid, groep, b, zichtbaar, selSet, selZichtbaar, gekniptIds))
              )}

              {!zichtbaar.length && !toonSubgroepSecties && (
                <div className="mail-gv-leeg">
                  <Mail size={16} aria-hidden="true" />
                  <span>
                    {t(
                      'У цій групі поки немає листів за поточним фільтром. Кидайте листи у вікно або вставте через Ctrl+V.',
                      'Nog geen berichten voor dit filter. Sleep berichten in dit venster of plak met Ctrl+V.',
                    )}
                  </span>
                </div>
              )}
            </div>

            <MailGroepOnderAntwoordBalk
              taal={taal}
              groep={groep}
              alleGroepen={groepen}
              kanalen={kanalenLijst}
              bronBerichten={alleBerichten}
              lidmaatschapPerGroep={lidmaatschap?.perGroep}
              geselecteerdeBerichtIds={selZichtbaar}
              openSignaal={antwoordSignaalPerGroep[gid] || null}
              variant="venster"
              vensterId={`groep:${gid}`}
              opOpenVolledigPaneel={(id) => mailGroepenWerkruimteBeheer.openAntwoord(id)}
              opVerzonden={() => mailGroepenWerkruimteBeheer.vraagHerlaad()}
              opHerverbindKanaal={opHerverbindKanaal ? (sleutel) => opHerverbindKanaal(sleutel) : undefined}
            />
          </Venster>
        );
      })}

      {staat.openMiniVensters.map((mv) => {
        if (minSet.has(`mini:${mv.vensterId}`)) return null;
        const vid = mailMiniVensterId(mv.vensterId);
        const mvIngeklapt = staat.ingeklapteVensterIds.includes(`mini:${mv.vensterId}`);
        const items = mv.berichtIds
          .map((id) => berichtenPerId.get(id))
          .filter((b): b is MailOndubbeldBericht => Boolean(b));
        const afgeleideGroepId =
          mv.bronGroepId
          || (items[0] ? lidmaatschap?.perBericht.get(items[0].id)?.[0] : '')
          || '';
        const miniGroep = afgeleideGroepId ? groepPerId.get(afgeleideGroepId) || null : null;
        const navPool = miniGroep ? berichtenVoorGroep(miniGroep.id) : alleBerichten;
        const focusItem = items[0] || null;
        const navIndex = focusItem ? navPool.findIndex((x) => x.id === focusItem.id) : -1;
        const miniSleutel = mv.vensterId;
        const zoekOpen = Boolean(miniZoekOpen[miniSleutel]);
        const zoekTerm = miniZoekPerId[miniSleutel] || '';

        const kanNaarVolledigeLezer = Boolean((mv.soort === 'bericht' && items[0] && opOpenBericht) || mv.bronGroepId);

        return (
          <Venster
            key={mv.vensterId}
            id={vid}
            titel={mv.titel}
            ingeklapt={mvIngeklapt}
            onOntklap={() => mailGroepenWerkruimteBeheer.zetVensterIngeklapt(`mini:${mv.vensterId}`, false)}
            onMaximaliseer={
              kanNaarVolledigeLezer
                ? () => {
                    mailGroepenWerkruimteBeheer.zetVensterIngeklapt(`mini:${mv.vensterId}`, false);
                    if (mv.soort === 'bericht' && items[0] && opOpenBericht) {
                      opOpenBericht(items[0]);
                      mailGroepenWerkruimteBeheer.sluitMiniVenster(mv.vensterId);
                    } else if (mv.bronGroepId) {
                      mailGroepenWerkruimteBeheer.openGroepInLezer(mv.bronGroepId);
                      mailGroepenWerkruimteBeheer.sluitMiniVenster(mv.vensterId);
                    }
                  }
                : undefined
            }
            maxKnopClassName="mail-mini-naar-lezer-knop"
            maxTitel={t('Розгорнути на весь екран', 'Op volledig scherm openen')}
            onKopKlik={() => mailGroepenWerkruimteBeheer.wisselVensterIngeklapt(`mini:${mv.vensterId}`)}
            onKopContextMenu={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setCtxMenu({
                x: e.clientX,
                y: e.clientY,
                titel: mv.titel,
                acties: [
                  ...(kanNaarVolledigeLezer
                    ? [
                        {
                          id: 'open-in-lezer',
                          label: t('Розгорнути у повному читачі пошти', 'Openen in volledige lezer'),
                          icoon: <Maximize2 size={14} />,
                          opKlik: () => {
                            if (mv.soort === 'bericht' && items[0] && opOpenBericht) {
                              opOpenBericht(items[0]);
                              mailGroepenWerkruimteBeheer.sluitMiniVenster(mv.vensterId);
                            } else if (mv.bronGroepId) {
                              mailGroepenWerkruimteBeheer.openGroepInLezer(mv.bronGroepId);
                              mailGroepenWerkruimteBeheer.sluitMiniVenster(mv.vensterId);
                            }
                          },
                        },
                      ]
                    : []),
                  {
                    id: 'copy-title',
                    label: t('Копіювати заголовок', 'Titel kopiëren'),
                    icoon: <Copy size={14} />,
                    opKlik: () => void schrijfSysteemKlembord(mv.titel),
                  },
                  {
                    id: 'fold',
                    label: mvIngeklapt ? t('Розгорнути вікно', 'Venster uitklappen') : t('Згорнути в смужку', 'Venster inklappen'),
                    icoon: <ChevronsDownUp size={14} />,
                    opKlik: () => mailGroepenWerkruimteBeheer.wisselVensterIngeklapt(`mini:${mv.vensterId}`),
                  },
                ],
              });
            }}
            kop={
              <span className="mail-venster-kop-inhoud">
                <Layers size={14} aria-hidden="true" />
                <span className="mail-venster-kop-tekst">{mv.titel}</span>
                {mvIngeklapt ? (
                  <small className="mail-venster-kop-hint">{t('натисніть, щоб розгорнути', 'klik om uit te klappen')}</small>
                ) : mv.bronGroepNaam ? (
                  <small className="mail-venster-kop-hint">· {mv.bronGroepNaam}</small>
                ) : null}
              </span>
            }
            modaal={false}
            breedte={540}
            hoogte={560}
            lang={taal}
            className={`mail-werk-venster-kader mail-mini-lezer-venster${sleepOverId === `mini:${mv.vensterId}` ? ' is-venster-sleep-doel' : ''}`}
            onMinimaliseer={() => mailGroepenWerkruimteBeheer.minimaliseerOfVouwVenster(`mini:${mv.vensterId}`)}
            onSluit={() => mailGroepenWerkruimteBeheer.sluitMiniVenster(mv.vensterId)}
            onDragOver={(e) => {
              if (!heeftBijlageSleepInDragEvent(e)) return;
              e.preventDefault();
              if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
              planBijlageAutoOntklap(`mini:${mv.vensterId}`, mvIngeklapt);
              if (sleepOverId !== `mini:${mv.vensterId}`) setSleepOverId(`mini:${mv.vensterId}`);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                wisBijlageAutoOntklap(`mini:${mv.vensterId}`);
                if (sleepOverId === `mini:${mv.vensterId}`) setSleepOverId('');
              }
            }}
            onDrop={(e) => {
              const pBijlage = leesBijlageSleepGegevens(e.dataTransfer);
              wisBijlageAutoOntklap(`mini:${mv.vensterId}`);
              if (sleepOverId === `mini:${mv.vensterId}`) setSleepOverId('');
              if (!pBijlage) return;
              e.preventDefault();
              e.stopPropagation();
              zetActieveBijlageSleep(null);
              void stuurMailBijlageNaarVensterOfGroep({
                context: (context || mailGroepVerzoekContext()) as Record<string, string>,
                accountId: pBijlage.accountId || defaultAccountId,
                cacheAccountId: pBijlage.cacheAccountId,
                messageId: pBijlage.messageId,
                item: pBijlage.item,
                vensterId: `mini:${mv.vensterId}`,
                doelSleutel: `mini:${mv.vensterId}`,
                groepId: miniGroep?.id,
                taal,
              });
            }}
          >
            <div className="mail-wv-toolbar">
              <div className="mail-wv-toolbar-top">
                <MailGroepAntwoordMenuKnop
                  taal={taal}
                  weergave="pil"
                  icoonMaat={12}
                  knopTekst={t('Відповісти', 'Beantwoorden')}
                  knopTitel={t('Відповісти, переслати або додати до відповіді', 'Beantwoorden, doorsturen of toevoegen')}
                  menuTitel={mv.titel}
                  className="mail-groep-actie-primair is-compact mail-wv-antwoord-actie"
                  actiefInMandje={mv.berichtIds.length > 0 && mv.berichtIds.every((id) => staat.antwoordMandje.berichtIds.includes(id))}
                  dataAttributen={{ 'data-mail-mini-antwoord': mv.vensterId }}
                  opties={[
                    {
                      id: 'antwoord-bericht',
                      label: items.length > 1
                        ? t('Відповісти учасникам листа / розділу', 'Deelnemers beantwoorden')
                        : t('Відповісти на лист', 'Bericht beantwoorden'),
                      icoon: 'antwoord-bericht',
                      opKlik: () =>
                        setAntwoordSignaalPerMini((prev) => ({
                          ...prev,
                          [mv.vensterId]: {
                            n: (prev[mv.vensterId]?.n || 0) + 1,
                            doel: 'bericht',
                            bericht: items[0] || null,
                          },
                        })),
                    },
                    ...(miniGroep
                      ? [
                          {
                            id: 'antwoord-groep',
                            label: t(`Відповісти групі «${miniGroep.naam}»`, `Groep ‘${miniGroep.naam}’ beantwoorden`),
                            icoon: 'antwoord-groep' as const,
                            opKlik: () =>
                              setAntwoordSignaalPerMini((prev) => ({
                                ...prev,
                                [mv.vensterId]: {
                                  n: (prev[mv.vensterId]?.n || 0) + 1,
                                  doel: 'groep',
                                  bericht: items[0] || null,
                                },
                              })),
                          },
                        ]
                      : []),
                    {
                      id: 'doorsturen-bericht',
                      label: items.length === 1
                        ? t('Переслати лист…', 'Bericht doorsturen…')
                        : t('Переслати розділ (підбірку)…', 'Sectie doorsturen…'),
                      icoon: items.length === 1 ? 'doorsturen-bericht' : 'doorsturen-sectie',
                      scheiderErvoor: true,
                      opKlik: () => {
                        if (items.length === 1 && items[0]) {
                          openOpstelDoorsturenBericht({
                            bericht: items[0],
                            taal,
                          });
                        } else {
                          openOpstelDoorsturenSectie({
                            titel: mv.titel,
                            berichten: items,
                            taal,
                          });
                        }
                      },
                    },
                    ...(miniGroep
                      ? [
                          {
                            id: 'doorsturen-groep',
                            label: t(`Переслати у групу «${miniGroep.naam}»`, `Doorsturen naar ‘${miniGroep.naam}’`),
                            icoon: 'doorsturen-groep' as const,
                            opKlik: () =>
                              openOpstelVoorGroep({
                                groepId: miniGroep.id,
                                groepNaam: miniGroep.naam,
                                bericht: items[0] || null,
                                taal,
                              }),
                          },
                        ]
                      : []),
                    {
                      id: 'mandje',
                      label: mv.berichtIds.every((id) => staat.antwoordMandje.berichtIds.includes(id))
                        ? t('Прибрати з відповіді (✓)', 'Uit selectie halen (✓)')
                        : t('Додати до відповіді (+↩)', 'Aan antwoord toevoegen (+↩)'),
                      icoon: 'mandje',
                      actief: mv.berichtIds.length > 0 && mv.berichtIds.every((id) => staat.antwoordMandje.berichtIds.includes(id)),
                      scheiderErvoor: true,
                      opKlik: () => mailGroepenWerkruimteBeheer.wisselBerichtenInMandje(mv.berichtIds),
                    },
                  ]}
                />
                {mv.bronGroepId && (
                  <button
                    type="button"
                    className="mail-wv-actie-pil"
                    onClick={() => mailGroepenWerkruimteBeheer.openGroepVenster(mv.bronGroepId!)}
                  >
                    <span>{t('Вікно групи', 'Groepsvenster')}</span>
                  </button>
                )}
              </div>

              {items.length > 0 && (
                <MailVensterPostActieBalk
                  taal={taal}
                  busy={wvActieBezig}
                  berichten={items}
                  beschikbareLabels={beschikbareLabels}
                  groepen={groepen}
                  lidmaatschapPerGroep={lidmaatschap?.perGroep}
                  snoozedUntil={focusItem ? (snoozedUntilPerId?.get(focusItem.id) || 0) : 0}
                  zoekOpen={zoekOpen}
                  zoekTerm={zoekTerm}
                  onToggleZoek={() => setMiniZoekOpen((p) => ({ ...p, [miniSleutel]: !p[miniSleutel] }))}
                  onChangeZoek={(v) => setMiniZoekPerId((p) => ({ ...p, [miniSleutel]: v }))}
                  navigatie={
                    mv.soort === 'bericht' && navPool.length > 1
                      ? {
                          index: navIndex,
                          totaal: navPool.length,
                          vorige: () => {
                            if (navIndex <= 0) return;
                            const prevB = navPool[navIndex - 1];
                            if (prevB) {
                              mailGroepenWerkruimteBeheer.wisselMiniVensterBericht(mv.vensterId, {
                                berichtId: prevB.id,
                                titel: prevB.onderwerp || t('Без теми', 'Geen onderwerp'),
                              });
                            }
                          },
                          volgende: () => {
                            const nextIdx = navIndex < 0 ? 0 : navIndex + 1;
                            const nextB = navPool[nextIdx];
                            if (nextB) {
                              mailGroepenWerkruimteBeheer.wisselMiniVensterBericht(mv.vensterId, {
                                berichtId: nextB.id,
                                titel: nextB.onderwerp || t('Без теми', 'Geen onderwerp'),
                              });
                            }
                          },
                        }
                      : undefined
                  }
                  onActie={(ids, act, lbl) => voerWvBulkActie(miniGroep?.id || '', ids, act, lbl)}
                  onSnooze={opUitstelBerichten && focusItem ? (until) => opUitstelBerichten(focusItem, until) : undefined}
                  onWijzigGroepLeden={
                    opWijzigLeden
                      ? (opts) => opWijzigLeden({ ...opts, soort: 'berichten' })
                      : undefined
                  }
                  onBrugBerichten={opBrugBerichten}
                  onToggleAdresInfo={() => setMiniAdresInfoSig((p) => ({ ...p, [miniSleutel]: (p[miniSleutel] || 0) + 1 }))}
                  onSaveBericht={opSaveBericht}
                  onDruk={() => setMiniPrintSig((p) => ({ ...p, [miniSleutel]: (p[miniSleutel] || 0) + 1 }))}
                  onDownloadEml={() => setMiniEmlSig((p) => ({ ...p, [miniSleutel]: (p[miniSleutel] || 0) + 1 }))}
                />
              )}
            </div>

            <div className="mail-werk-venster-lijst" style={wvDichtheidVars}>
              {items.map((b, idx) => (
                <MailVensterUitgeklaptBericht
                  key={b.id}
                  taal={taal}
                  bericht={b}
                  alleBerichten={alleBerichten}
                  groepen={groepen}
                  lidmaatschapPerGroep={lidmaatschap?.perGroep}
                  actieveGroep={miniGroep}
                  kanalen={kanalenLijst}
                  beschikbareLabels={beschikbareLabels}
                  context={context}
                  defaultAccountId={defaultAccountId}
                  density={density}
                  profile={profile}
                  attachmentsByMessage={attachmentsByMessage}
                  attachmentCacheScope={attachmentCacheScope}
                  attachmentCacheVersion={attachmentCacheVersion}
                  zoekTerm={zoekTerm}
                  externAdresInfoSignal={idx === 0 ? (miniAdresInfoSig[miniSleutel] || 0) : 0}
                  externPrintSignal={idx === 0 ? (miniPrintSig[miniSleutel] || 0) : 0}
                  externEmlSignal={idx === 0 ? (miniEmlSig[miniSleutel] || 0) : 0}
                  toonGroepContextStrook={mv.soort === 'bericht' && idx === 0}
                  standaardOpen={mv.soort === 'bericht' || idx === 0}
                  autoMarkeerGelezenBijOpen={mv.soort === 'bericht' || idx === 0}
                  opMarkeerGelezen={markeerGelezenStil}
                  verbergVensterKnop
                  onActie={(ids, act, lbl) => voerWvBulkActie(miniGroep?.id || '', ids, act, lbl)}
                  onOpenGroepVenster={(id) => mailGroepenWerkruimteBeheer.openGroepVenster(id)}
                  onOpenGroepLezer={(id) => {
                    mailGroepenWerkruimteBeheer.openGroepInLezer(id);
                    mailGroepenWerkruimteBeheer.sluitMiniVenster(mv.vensterId);
                  }}
                  onOpenBerichtInLezer={
                    opOpenBericht
                      ? (item) => {
                          opOpenBericht(item);
                          mailGroepenWerkruimteBeheer.sluitMiniVenster(mv.vensterId);
                        }
                      : undefined
                  }
                  onOpenBerichtInVenster={(item) =>
                    mailGroepenWerkruimteBeheer.openBerichtMiniVenster({
                      berichtId: item.id,
                      titel: item.onderwerp || t('Без теми', 'Geen onderwerp'),
                      bronGroepId: miniGroep?.id,
                      bronGroepNaam: miniGroep?.naam,
                      kleur: miniGroep?.kleur,
                    })
                  }
                  onAntwoordGroep={(_gid, item) =>
                    setAntwoordSignaalPerMini((prev) => ({
                      ...prev,
                      [mv.vensterId]: {
                        n: (prev[mv.vensterId]?.n || 0) + 1,
                        doel: 'groep',
                        bericht: item || b,
                      },
                    }))
                  }
                  onHerverbindKanaal={opHerverbindKanaal ? (sl) => opHerverbindKanaal(sl) : undefined}
                  onOpenAttachment={opOpenAttachment}
                  onSaveAttachment={opSaveAttachment}
                  onDownloadAttachment={opDownloadAttachment}
                  onSaveAlleBijlagen={opSaveAlleBijlagen}
                />
              ))}
              {!items.length && (
                <div className="mail-gv-leeg">
                  <Mail size={15} aria-hidden="true" />
                  <span>{t('Лист не знайдено в активному списку.', 'Bericht niet gevonden.')}</span>
                </div>
              )}
            </div>

            <MailGroepOnderAntwoordBalk
              taal={taal}
              groep={miniGroep}
              alleGroepen={groepen}
              kanalen={kanalenLijst}
              bronBerichten={alleBerichten}
              lidmaatschapPerGroep={lidmaatschap?.perGroep}
              geselecteerdeBerichtIds={mv.soort === 'cluster' ? mv.berichtIds : undefined}
              focusBericht={items[0] || null}
              openSignaal={antwoordSignaalPerMini[mv.vensterId] || null}
              variant="venster"
              vensterId={`mini:${mv.vensterId}`}
              opOpenVolledigPaneel={(id) => mailGroepenWerkruimteBeheer.openAntwoord(id)}
              opVerzonden={() => mailGroepenWerkruimteBeheer.vraagHerlaad()}
              opHerverbindKanaal={opHerverbindKanaal ? (sleutel) => opHerverbindKanaal(sleutel) : undefined}
            />
          </Venster>
        );
      })}

      {subActiesMenu && typeof document !== 'undefined' && (() => {
        const { sg, items, gid, rect } = subActiesMenu;
        const ids = items.map((x) => x.id);
        const heeftOngelezen = items.some((x) => x.ongelezen);
        const alleSter = items.length > 0 && items.every((x) => x.ster);
        const alleBelangrijk = items.length > 0 && items.every((x) => (x.labelIds || []).includes('IMPORTANT'));
        const vw = window.innerWidth || 1280;
        const vh = window.innerHeight || 800;
        const width = Math.min(280, vw - 16);
        const estH = 380;
        const flip = vh - rect.bottom - 8 < 220 && rect.top > 220;
        const left = Math.max(8, Math.min(vw - width - 8, rect.right - width));
        const top = flip ? Math.max(8, rect.top - estH - 6) : Math.min(vh - 200, rect.bottom + 6);
        return createPortal(
          <div
            ref={subActiesMenuRef}
            role="menu"
            data-mail-subgroep-acties-portaal={sg.id}
            className="mail-venster-meer-portaal mail-antwoord-menu-portaal"
            aria-label={sg.naam}
            style={{
              position: 'fixed',
              left: `${Math.round(left)}px`,
              top: `${Math.round(top)}px`,
              width: `${Math.round(width)}px`,
              maxHeight: `${Math.round(Math.max(180, flip ? rect.top - 14 : vh - rect.bottom - 14))}px`,
              zIndex: 270000,
            }}
          >
            <div className="mail-antwoord-menu-kop">{sg.naam}</div>
            <button
              type="button"
              role="menuitem"
              className="mail-antwoord-menu-item"
              onClick={() => {
                setSubActiesMenu(null);
                mailGroepenWerkruimteBeheer.openGroepInLezer(gid, { subgroepId: sg.id });
                mailGroepenWerkruimteBeheer.sluitGroepVenster(gid);
              }}
            >
              <span className="mail-antwoord-menu-item-icoon"><Maximize2 size={13} aria-hidden="true" /></span>
              <span className="mail-antwoord-menu-item-tekst"><strong>{t('⤢ Відкрити підгрупу у читачі', '⤢ Subgroep in lezer openen')}</strong></span>
            </button>
            <button
              type="button"
              role="menuitem"
              className="mail-antwoord-menu-item"
              onClick={() => {
                setSubActiesMenu(null);
                mailGroepenWerkruimteBeheer.openGroepVenster(sg.id);
              }}
            >
              <span className="mail-antwoord-menu-item-icoon"><AppWindow size={13} aria-hidden="true" /></span>
              <span className="mail-antwoord-menu-item-tekst"><strong>{t('↗ Відкрити підгрупу в окремому вікні', '↗ Subgroep in apart venster')}</strong></span>
            </button>
            {ids.length > 0 && (
              <>
                <div className="mail-antwoord-menu-scheider" aria-hidden="true" />
                <button
                  type="button"
                  role="menuitem"
                  className="mail-antwoord-menu-item"
                  onClick={() => {
                    setSubActiesMenu(null);
                    void voerWvBulkActie(gid, ids, 'archive');
                  }}
                >
                  <span className="mail-antwoord-menu-item-icoon"><Archive size={13} aria-hidden="true" /></span>
                  <span className="mail-antwoord-menu-item-tekst"><strong>{t('Архівувати листи підгрупи', 'Subgroep archiveren')} ({ids.length})</strong></span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="mail-antwoord-menu-item"
                  onClick={() => {
                    setSubActiesMenu(null);
                    void voerWvBulkActie(gid, ids, heeftOngelezen ? 'read' : 'unread');
                  }}
                >
                  <span className="mail-antwoord-menu-item-icoon"><MailOpen size={13} aria-hidden="true" /></span>
                  <span className="mail-antwoord-menu-item-tekst"><strong>{heeftOngelezen ? t('Позначити прочитаною', 'Als gelezen markeren') : t('Позначити непрочитаною', 'Als ongelezen markeren')}</strong></span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="mail-antwoord-menu-item"
                  onClick={() => {
                    setSubActiesMenu(null);
                    void voerWvBulkActie(gid, ids, alleSter ? 'unstar' : 'star');
                  }}
                >
                  <span className="mail-antwoord-menu-item-icoon"><Star size={13} aria-hidden="true" /></span>
                  <span className="mail-antwoord-menu-item-tekst"><strong>{alleSter ? t('Зняти зірочку', 'Ster verwijderen') : t('Додати зірочку', 'Met ster markeren')}</strong></span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="mail-antwoord-menu-item"
                  onClick={() => {
                    setSubActiesMenu(null);
                    void voerWvBulkActie(gid, ids, alleBelangrijk ? 'unimportant' : 'important');
                  }}
                >
                  <span className="mail-antwoord-menu-item-icoon"><Bookmark size={13} aria-hidden="true" /></span>
                  <span className="mail-antwoord-menu-item-tekst"><strong>{alleBelangrijk ? t('Зняти позначку важливого', 'Niet belangrijk') : t('Позначити важливою', 'Belangrijk markeren')}</strong></span>
                </button>
              </>
            )}
            {opBrugBerichten && items.length > 0 && (
              <>
                <div className="mail-antwoord-menu-scheider" aria-hidden="true" />
                <button
                  type="button"
                  role="menuitem"
                  className="mail-antwoord-menu-item"
                  onClick={() => {
                    setSubActiesMenu(null);
                    void opBrugBerichten('taak', items);
                  }}
                >
                  <span className="mail-antwoord-menu-item-icoon"><CheckSquare size={13} aria-hidden="true" /></span>
                  <span className="mail-antwoord-menu-item-tekst"><strong>{t('У Завдання', 'Naar Taken')}</strong></span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="mail-antwoord-menu-item"
                  onClick={() => {
                    setSubActiesMenu(null);
                    void opBrugBerichten('agenda', items);
                  }}
                >
                  <span className="mail-antwoord-menu-item-icoon"><CalendarPlus size={13} aria-hidden="true" /></span>
                  <span className="mail-antwoord-menu-item-tekst"><strong>{t('До Календаря', 'Naar Agenda')}</strong></span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="mail-antwoord-menu-item"
                  onClick={() => {
                    setSubActiesMenu(null);
                    void opBrugBerichten('notitie', items);
                  }}
                >
                  <span className="mail-antwoord-menu-item-icoon"><FileText size={13} aria-hidden="true" /></span>
                  <span className="mail-antwoord-menu-item-tekst"><strong>{t('У Нотатки', 'Naar Notities')}</strong></span>
                </button>
              </>
            )}
            <div className="mail-antwoord-menu-scheider" aria-hidden="true" />
            <button
              type="button"
              role="menuitem"
              className="mail-antwoord-menu-item"
              onClick={() => {
                setSubActiesMenu(null);
                void maakOnderGroep(sg, null);
              }}
            >
              <span className="mail-antwoord-menu-item-icoon"><ArrowUp size={13} aria-hidden="true" /></span>
              <span className="mail-antwoord-menu-item-tekst"><strong>{t('↖ Підняти на верхній рівень', '↖ Naar hoofdniveau')}</strong></span>
            </button>
            <button
              type="button"
              role="menuitem"
              className="mail-antwoord-menu-item"
              onClick={() => {
                setSubActiesMenu(null);
                mailGroepenWerkruimteBeheer.openBewerker(sg, sg.ouderGroepId);
              }}
            >
              <span className="mail-antwoord-menu-item-icoon"><Pencil size={13} aria-hidden="true" /></span>
              <span className="mail-antwoord-menu-item-tekst"><strong>{t('Редагувати підгрупу', 'Subgroep bewerken')}</strong></span>
            </button>
            {ids.length > 0 && (
              <button
                type="button"
                role="menuitem"
                className="mail-antwoord-menu-item"
                onClick={() => {
                  setSubActiesMenu(null);
                  void voerWvBulkActie(gid, ids, 'trash');
                }}
              >
                <span className="mail-antwoord-menu-item-icoon"><Trash2 size={13} aria-hidden="true" /></span>
                <span className="mail-antwoord-menu-item-tekst"><strong>{t('До кошика', 'Naar prullenbak')} ({ids.length})</strong></span>
              </button>
            )}
          </div>,
          document.body,
        );
      })()}

      {opUitstelBerichten && wvSnoozeDoel && wvSnoozeSig > 0 && (
        <MailSnoozeControl
          lang={taal}
          busy={wvActieBezig}
          currentUntil={snoozedUntilPerId?.get(wvSnoozeDoel.id) || 0}
          openSignal={wvSnoozeSig}
          anchorRect={wvSnoozeAnchor}
          onSelect={(until) => void opUitstelBerichten(wvSnoozeDoel, until)}
          onCancel={() => void opUitstelBerichten(wvSnoozeDoel, 0)}
        />
      )}

      <MailGroepContextMenu menu={ctxMenu} opSluit={() => setCtxMenu(null)} />
      <MailKanaalInfoPopover
        taal={taal}
        doel={kanaalInfo}
        opSluit={() => setKanaalInfo(null)}
        opHerverbind={(sleutel) => opHerverbindKanaal?.(sleutel)}
      />
    </>
  );
}
