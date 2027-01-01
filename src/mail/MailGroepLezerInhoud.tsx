// Повноцінний рідний переглядач гнучкої групи усередині <LeesVenster> (MAILGROEP-002):
// компактна уніфікована шапка, піктограма PictureInPicture2 для зменшення вікна, функціональні дії над листами,
// круглі фото-аватари відправників із вибором і перетягуванням, повна історія листування по гілках,
// категорії та мітки, розгортання з 3-рядковим блоком адресатів + ⓘ та вбудованою нижньою панеллю відповіді.
import { lazy, Suspense, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import {
  AppWindow,
  Archive,
  Bookmark,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  ExternalLink,
  GripVertical,
  Info,
  Mail,
  MailOpen,
  MailPlus,
  Minus,
  Paperclip,
  PictureInPicture2,
  Reply,
  Search,
  Settings2,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import type { MailOndubbeldBericht, MailVastgezetBerichtMeta } from '../../shared/mail-groepering';
import { mailAdressenUitTekst, normaliseerOnderwerpKern } from '../../shared/mail-groepering';
import type { MailKanaalPaspoort } from '../../shared/mail-aanbieder-grenzen';
import type { MailAttachment, MailAttachmentPreview } from '../MailBijlageVoorbeeld';
import type { MailDensityProfile } from '../mail-dichtheid-profiel';
import { fluidMailLength } from '../mail-dichtheid-vloeiend';
import Merk from '../merk/Merk';
import MailRowQuickActions from '../MailRijSnelleActies';
import type { MailBulkAction, MailSelectionCategory } from '../MailSelectieWerkbalk';
import {
  defaultMailRowQuickActionsPreference,
  type MailRowQuickActionProfile,
} from '../MailSnelleInstellingen';
import AfzenderFoto from '../afzenders/AfzenderFoto';
import { splitsAfzender } from '../mail-afzender-weergave';
import { adresVan } from './gesprek-context';
import { mailActieKenmerken } from './MailActieKnop';
import { useLeesVenster } from './LeesVenster';
import type { MailGroepOverzichtRij } from './MailGroepenBoom';
import MailKanaalKenteken, { type KanaalBadgeDoel } from './MailKanaalKenteken';
import { GroepIcoonWeergave } from './mail-groep-icoon-catalogus';
import { MailSlimmeDatum } from './mail-slimme-datum';
import {
  eersteRegel,
  korteAfzender,
  ukBerichtWoord,
  verzamelBerichtenMeta,
} from './mail-groep-opmaak';
import { MailVensterUitgeklaptBericht } from './MailVensterBerichtInhoud';
import {
  bouwGroepInhoudClusters,
  type GroepInhoudSorteerModus,
  type MailGroepInhoudCluster,
  type OnderwerpClusterVolgorde,
  type SorteerRichting,
} from './mail-groep-lezer-clusters';
import {
  mailGroepenWerkruimteBeheer,
  markeerAvatarGreep,
  startAvatarHoldSleep,
  useMailGroepenWerkruimte,
  zetMailSleepGegevens,
  type MailSleepPayload,
} from './mail-groepen-werkruimte-staat';
import MailGroepOnderAntwoordBalk, {
  type OnderAntwoordSignaal,
} from './MailGroepOnderAntwoordBalk';
import MailGroepAntwoordMenuKnop, {
  openOpstelDoorsturenBericht,
  openOpstelDoorsturenSectie,
  openOpstelVoorGroep,
} from './MailGroepAntwoordMenuKnop';
import {
  MailGroepSorteerKiezer,
  MailGroepSubgroepKiezer,
} from './MailGroepWerkbalkKiezers';

const MailAttachmentStrip = lazy(() =>
  import('../MailBijlageVoorbeeld').then((m) => ({ default: m.MailAttachmentStrip })),
);
const MailSelectionToolbar = lazy(() => import('../MailSelectieWerkbalk'));

export type GroepLezerBerichtActie =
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

export type GroepLezerNavigatieStaat = {
  groepId: string;
  subgroepId: string;
  sorteerModus: GroepInhoudSorteerModus;
  sorteerRichting: SorteerRichting;
  onderwerpVolgorde: OnderwerpClusterVolgorde;
  bereik: 'map' | 'alle';
  focusOnderwerpKern?: string;
};

type LokaleBerichtStatus = {
  unread?: boolean;
  nieuwBijOpenen?: boolean;
  starred?: boolean;
  important?: boolean;
  archived?: boolean;
  trashed?: boolean;
};

type CategorieChip = {
  sleutel: string;
  label: string;
  toon: 'important' | 'unread' | 'star' | 'label' | 'folder';
  kleur?: string;
};

type Props = {
  taal: 'uk' | 'nl';
  staat: GroepLezerNavigatieStaat;
  onUpdateStaat: (patch: Partial<GroepLezerNavigatieStaat>) => void;
  groepen: readonly MailGroepOverzichtRij[];
  alleBerichten: readonly MailOndubbeldBericht[];
  mapBerichtIds?: ReadonlySet<string>;
  mapNaam?: string;
  lidmaatschapPerGroep: ReadonlyMap<string, ReadonlySet<string> | readonly string[]>;
  kanalen: readonly MailKanaalPaspoort[];
  beschikbareLabels?: readonly { id: string; naam: string; kleur?: string }[];
  context: Record<string, string>;
  defaultAccountId: string;
  attachmentsByMessage: Readonly<Record<string, MailAttachment[]>>;
  attachmentCacheScope: (accountId: string) => string;
  attachmentCacheVersion: number;
  opSluit: () => void;
  opMinimaliseer: () => void;
  opOpenBerichtInLezer: (bericht: MailOndubbeldBericht) => void;
  opOpenBerichtInVenster: (bericht: MailOndubbeldBericht, bronGroep: MailGroepOverzichtRij) => void;
  opOpenClusterInVenster: (opts: {
    titel: string;
    berichten: readonly MailOndubbeldBericht[];
    bronGroep: MailGroepOverzichtRij;
  }) => void;
  opOpenGroepVensterEnMinimaliseerLezer: (groepId: string) => void;
  opOpenAttachment: (messageId: string, item: MailAttachment, items: MailAttachment[], accountId: string) => void;
  opAntwoordGroep: (groepId: string) => void;
  opOpenInstellingen: (groep: MailGroepOverzichtRij) => void;
  opNieuweSubgroep: (ouderId: string) => void;
  opHerverbindKanaal: (kanaalSleutel: string, email?: string, aanbieder?: string) => void;
  density?: 'minimum' | 'normal' | 'detailed' | 'bulky';
  profile?: MailDensityProfile;
  quickActions?: MailRowQuickActionProfile;
  opAttachmentHoverPreview?: (
    messageId: string,
    item: MailAttachment,
    accountId: string,
  ) => Promise<MailAttachmentPreview | null>;
  opVoorbeeldBericht?: (bericht: MailOndubbeldBericht, accountId: string) => void;
  opWijzigGroepLeden?: (opts: {
    soort?: 'berichten' | 'draden' | 'afzenders' | 'onderwerpen';
    waarden: string[];
    berichtenMeta?: Record<string, MailVastgezetBerichtMeta>;
    toevoegenGroepIds?: string[];
    verwijderenGroepIds?: string[];
    uitsluitenBijVerwijderen?: boolean;
  }) => Promise<void> | void;
  opNieuweGroepUitBerichten?: (
    berichtIds: readonly string[],
    meta: Record<string, MailVastgezetBerichtMeta>,
    afzenders: string[],
  ) => void;
  opOpenGroepVenster?: (groepId: string) => void;
  opBrugBerichten?: (
    doel: 'taak' | 'afstemming' | 'agenda' | 'notitie',
    berichten: readonly MailOndubbeldBericht[],
  ) => Promise<void> | void;
  snoozedUntilPerId?: ReadonlyMap<string, number>;
  opUitstelBerichten?: (bericht: MailOndubbeldBericht, until: number) => Promise<void> | void;
  opVoerBerichtenActie?: (
    berichtIds: readonly string[],
    actie: GroepLezerBerichtActie,
    targetLabelId?: string,
  ) => Promise<void> | void;
  opMarkeerGelezen?: (berichtIds: readonly string[]) => void;
  geselecteerdeBerichtIdsUitLijst?: readonly string[];
  opSaveAttachment?: (messageId: string, item: MailAttachment, accountId: string) => void;
  opDownloadAttachment?: (messageId: string, item: MailAttachment, accountId: string) => void;
};

function draadSleutel(b: Pick<MailOndubbeldBericht, 'id' | 'draadId' | 'accountSleutel'>): string {
  const tid = String(b.draadId || '').trim();
  return tid ? `${b.accountSleutel}::${tid}` : `${b.accountSleutel}::${b.id}`;
}

export default function MailGroepLezerInhoud({
  taal,
  staat,
  onUpdateStaat,
  groepen,
  alleBerichten,
  mapBerichtIds,
  mapNaam = '',
  lidmaatschapPerGroep,
  kanalen,
  beschikbareLabels = [],
  context,
  defaultAccountId,
  attachmentsByMessage,
  attachmentCacheScope,
  attachmentCacheVersion,
  opSluit,
  opMinimaliseer,
  opOpenBerichtInLezer,
  opOpenBerichtInVenster,
  opOpenClusterInVenster,
  opOpenGroepVensterEnMinimaliseerLezer,
  opOpenAttachment,
  opAntwoordGroep,
  opOpenInstellingen,
  opNieuweSubgroep,
  opHerverbindKanaal,
  density = 'normal',
  profile,
  quickActions,
  opAttachmentHoverPreview,
  opVoorbeeldBericht,
  opWijzigGroepLeden,
  opNieuweGroepUitBerichten,
  opOpenGroepVenster,
  opBrugBerichten,
  snoozedUntilPerId,
  opUitstelBerichten,
  opVoerBerichtenActie,
  opMarkeerGelezen,
  geselecteerdeBerichtIdsUitLijst = [],
  opSaveAttachment,
  opDownloadAttachment,
}: Props) {
  const nl = taal === 'nl';
  const t = (uk: string, n: string) => (nl ? n : uk);
  const lv = useLeesVenster();
  const { eigenLogos, antwoordMandje } = useMailGroepenWerkruimte();

  const [zoekTekst, setZoekTekst] = useState('');
  const [geslotenClusters, setGeslotenClusters] = useState<Record<string, boolean>>({});
  const [openBerichten, setOpenBerichten] = useState<Record<string, boolean>>({});
  const [ingeklapteSpeldOverride, setIngeklapteSpeldOverride] = useState<Record<string, boolean>>({});
  useEffect(() => {
    setIngeklapteSpeldOverride({});
  }, [profile?.attachmentPresentation]);
  const lezerDichtheidVars = useMemo(() => (
    profile
      ? ({
          '--mail-density-attachment-width': fluidMailLength(profile.attachmentWidth, 'preview'),
          '--mail-density-attachment-preview-height': fluidMailLength(profile.attachmentPreviewHeight, 'preview'),
          '--mail-density-attachment-gap': fluidMailLength(profile.attachmentGap, 'space'),
        } as CSSProperties)
      : undefined
  ), [profile]);
  const [lokaleStatusPerId, setLokaleStatusPerId] = useState<Record<string, LokaleBerichtStatus>>({});
  const [geselecteerdeIds, setGeselecteerdeIds] = useState<Set<string>>(() => new Set());
  const [laatsteSelectId, setLaatsteSelectId] = useState('');
  const [snelInfoSig, setSnelInfoSig] = useState<Record<string, number>>({});
  const [snelAntwoordSig, setSnelAntwoordSig] = useState<Record<string, { n: number; modus?: 'afzender' | 'allen' }>>({});
  const [actieBezig, setActieBezig] = useState(false);
  const [antwoordSignaal, setAntwoordSignaal] = useState<OnderAntwoordSignaal>({ n: 0 });

  const openBerichtenKey = useMemo(
    () =>
      Object.entries(openBerichten)
        .filter(([, v]) => Boolean(v))
        .map(([k]) => k)
        .sort()
        .join(','),
    [openBerichten],
  );
  const autoGelezenTimerRef = useRef<number | null>(null);
  const openBerichtenLiveRef = useRef<{
    ids: string[];
    kaartNaarBerichten: Map<string, readonly MailOndubbeldBericht[]>;
    fn: (ids: readonly string[]) => void;
  } | null>(null);

  const labelPerId = useMemo(
    () => new Map(beschikbareLabels.map((l) => [l.id, l])),
    [beschikbareLabels],
  );

  const pasStatusToe = (b: MailOndubbeldBericht): MailOndubbeldBericht => {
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
    if (st.archived) labels.delete('INBOX');
    if (st.trashed) {
      labels.delete('INBOX');
      labels.add('TRASH');
    }
    return { ...b, ongelezen, ster, labelIds: [...labels] };
  };

  const berichtLijstMetStatus = useMemo(
    () => alleBerichten.map(pasStatusToe),
    [alleBerichten, lokaleStatusPerId], // eslint-disable-line react-hooks/exhaustive-deps
  );

  const draadIndex = useMemo(() => {
    const map = new Map<string, MailOndubbeldBericht[]>();
    for (const b of berichtLijstMetStatus) {
      const k = draadSleutel(b);
      const arr = map.get(k) || [];
      arr.push(b);
      map.set(k, arr);
    }
    for (const arr of map.values()) {
      arr.sort((a, b) => Number(a.ontvangenOp || 0) - Number(b.ontvangenOp || 0));
    }
    return map;
  }, [berichtLijstMetStatus]);

  const groepPerId = useMemo(() => new Map(groepen.map((g) => [g.id, g])), [groepen]);
  const berichtPerId = useMemo(
    () => new Map(berichtLijstMetStatus.map((b) => [b.id, b])),
    [berichtLijstMetStatus],
  );

  const groep = groepPerId.get(staat.groepId) || null;
  const ouderGroep = groep?.ouderGroepId ? groepPerId.get(groep.ouderGroepId) || null : null;
  const actieveSubgroepObj =
    staat.subgroepId && staat.subgroepId !== '__zonder__'
      ? groepen.find((g) => g.id === staat.subgroepId) || null
      : null;

  const directeSubgroepen = useMemo(() => {
    if (!groep) return [] as MailGroepOverzichtRij[];
    return groepen
      .filter((g) => g.actief !== false && g.ouderGroepId === groep.id)
      .sort((a, b) => a.volgorde - b.volgorde || a.naam.localeCompare(b.naam, nl ? 'nl' : 'uk'));
  }, [groepen, groep, nl]);

  const verzamelIdsVoorGroepBoom = (gid: string): Set<string> => {
    const res = new Set<string>(lidmaatschapPerGroep.get(gid) || []);
    const subs = groepen.filter((g) => g.actief !== false && g.ouderGroepId === gid);
    for (const s of subs) {
      for (const bid of verzamelIdsVoorGroepBoom(s.id)) res.add(bid);
    }
    return res;
  };

  const alleGroepBerichtIds = useMemo(
    () => (groep ? verzamelIdsVoorGroepBoom(groep.id) : new Set<string>()),
    [groep, groepen, lidmaatschapPerGroep], // eslint-disable-line react-hooks/exhaustive-deps
  );

  const subIdsMap = useMemo(() => {
    const m = new Map<string, Set<string>>();
    for (const sg of directeSubgroepen) {
      m.set(sg.id, verzamelIdsVoorGroepBoom(sg.id));
    }
    return m;
  }, [directeSubgroepen, groepen, lidmaatschapPerGroep]); // eslint-disable-line react-hooks/exhaustive-deps

  const basisAlleBerichten = useMemo(() => {
    const lijst: MailOndubbeldBericht[] = [];
    for (const id of alleGroepBerichtIds) {
      const b = berichtPerId.get(id);
      if (!b) continue;
      const lst = lokaleStatusPerId[b.id];
      if (lst?.trashed) continue;
      lijst.push(b);
    }
    return lijst.sort((a, b) => Number(b.ontvangenOp || 0) - Number(a.ontvangenOp || 0));
  }, [alleGroepBerichtIds, berichtPerId, lokaleStatusPerId]);

  const bereikBerichten = useMemo(() => {
    if (staat.bereik === 'map' && mapBerichtIds && mapBerichtIds.size > 0) {
      const inMap = basisAlleBerichten.filter(
        (b) => mapBerichtIds.has(b.id) && !lokaleStatusPerId[b.id]?.archived && !lokaleStatusPerId[b.id]?.trashed,
      );
      if (inMap.length > 0) return inMap;
    }
    return basisAlleBerichten;
  }, [basisAlleBerichten, mapBerichtIds, staat.bereik, lokaleStatusPerId]);

  const gefilterdOpSubgroep = useMemo(() => {
    if (!staat.subgroepId) return bereikBerichten;
    if (staat.subgroepId === '__zonder__') {
      const inEnigeSub = new Set<string>();
      for (const s of subIdsMap.values()) for (const id of s) inEnigeSub.add(id);
      return bereikBerichten.filter((b) => !inEnigeSub.has(b.id));
    }
    const sgIds = subIdsMap.get(staat.subgroepId);
    if (!sgIds) return bereikBerichten;
    return bereikBerichten.filter((b) => sgIds.has(b.id));
  }, [bereikBerichten, staat.subgroepId, subIdsMap]);

  // Згортаємо дублікати тієї самої гілки (threadId) в одну картку діалогу, залишаючи найсвіжіший лист як представника
  const draadVertegenwoordigers = useMemo(() => {
    const gezien = new Set<string>();
    const res: MailOndubbeldBericht[] = [];
    for (const b of gefilterdOpSubgroep) {
      const ds = draadSleutel(b);
      if (gezien.has(ds)) continue;
      gezien.add(ds);
      res.push(b);
    }
    return res;
  }, [gefilterdOpSubgroep]);

  const zichtbareBerichten = useMemo(() => {
    const q = zoekTekst.trim().toLocaleLowerCase();
    if (!q) return draadVertegenwoordigers;
    return draadVertegenwoordigers.filter((b) => {
      const dr = draadIndex.get(draadSleutel(b)) || [b];
      return dr.some((m) => {
        const hay = `${m.onderwerp || ''}\n${m.van || ''}\n${m.aan || ''}\n${m.uittreksel || ''}`.toLocaleLowerCase();
        return hay.includes(q);
      });
    });
  }, [draadVertegenwoordigers, draadIndex, zoekTekst]);

  const clusters = useMemo(
    () =>
      bouwGroepInhoudClusters({
        berichten: zichtbareBerichten,
        modus:
          staat.subgroepId && staat.sorteerModus === 'subgroepen_datum'
            ? 'onderwerp_datum'
            : staat.sorteerModus,
        richting: staat.sorteerRichting,
        onderwerpVolgorde: staat.onderwerpVolgorde,
        subgroepen: directeSubgroepen,
        lidmaatschapPerGroep: subIdsMap,
        handmatigeVolgorde:
          groep?.filter.soort === 'groep' ? groep.filter.handmatigeVolgorde : undefined,
        taal,
      }),
    [
      zichtbareBerichten,
      staat.subgroepId,
      staat.sorteerModus,
      staat.sorteerRichting,
      staat.onderwerpVolgorde,
      directeSubgroepen,
      subIdsMap,
      groep,
      taal,
    ],
  );

  const gesprekVoorKaart = (b: MailOndubbeldBericht): MailOndubbeldBericht[] => {
    const arr = draadIndex.get(draadSleutel(b));
    return arr && arr.length ? arr : [b];
  };

  const lijstSelectSleutel = geselecteerdeBerichtIdsUitLijst.join(',');
  useEffect(() => {
    if (!staat.groepId || !geselecteerdeBerichtIdsUitLijst.length) {
      setGeselecteerdeIds(new Set());
    } else {
      const extSet = new Set(geselecteerdeBerichtIdsUitLijst);
      const matched = zichtbareBerichten
        .filter((b) => gesprekVoorKaart(b).some((m) => extSet.has(m.id)))
        .map((b) => b.id);
      setGeselecteerdeIds(new Set(matched));
    }
    setLaatsteSelectId('');
  }, [staat.groepId, lijstSelectSleutel]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!clusters.length) return;
    const focusKern = (staat.focusOnderwerpKern || '').trim().toLocaleLowerCase();
    if (focusKern) {
      const matchCluster = clusters.find(
        (c) =>
          c.soort === 'onderwerp' &&
          normaliseerOnderwerpKern(c.titel).toLocaleLowerCase() === focusKern,
      );
      if (matchCluster) {
        setGeslotenClusters((prev) => ({ ...prev, [matchCluster.sleutel]: false }));
        const eerste = matchCluster.berichten[0];
        if (eerste) {
          setOpenBerichten((prev) => ({ ...prev, [eerste.id]: true }));
        }
        return;
      }
    }
    const eerste = clusters[0]?.berichten[0];
    if (eerste && !Object.keys(openBerichten).length) {
      setOpenBerichten({ [eerste.id]: true });
    }
  }, [staat.groepId, staat.focusOnderwerpKern, clusters.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const zonderSubAantal = useMemo(() => {
    const inSub = new Set<string>();
    for (const s of subIdsMap.values()) for (const id of s) inSub.add(id);
    return bereikBerichten.filter((b) => !inSub.has(b.id)).length;
  }, [bereikBerichten, subIdsMap]);

  const zichtbareLijstVoorSelect = useMemo(
    () => clusters.flatMap((c) => c.berichten),
    [clusters],
  );

  const actieveActieDoelIds = useMemo(() => {
    const bases = geselecteerdeIds.size > 0
      ? zichtbareBerichten.filter((b) => geselecteerdeIds.has(b.id))
      : zichtbareBerichten;
    const ids = new Set<string>();
    for (const b of bases) {
      for (const m of gesprekVoorKaart(b)) ids.add(m.id);
    }
    return [...ids];
  }, [geselecteerdeIds, zichtbareBerichten, draadIndex]); // eslint-disable-line react-hooks/exhaustive-deps

  const actieveActieBerichten = useMemo(
    () => actieveActieDoelIds.map((id) => berichtPerId.get(id)).filter((b): b is MailOndubbeldBericht => Boolean(b)),
    [actieveActieDoelIds, berichtPerId],
  );

  const doelHeeftOngelezen = actieveActieBerichten.some((b) => b.ongelezen);
  const doelAlleMetSter =
    actieveActieBerichten.length > 0 && actieveActieBerichten.every((b) => b.ster);
  const doelAlleBelangrijk =
    actieveActieBerichten.length > 0 &&
    actieveActieBerichten.every((b) => (b.labelIds || []).includes('IMPORTANT'));

  const markeerKaartGelezenStil = (ids: readonly string[]) => {
    const cleanIds = [...new Set(ids.map((x) => String(x || '').trim()).filter(Boolean))];
    if (!cleanIds.length) return;
    setLokaleStatusPerId((prev) => {
      let gewijzigd = false;
      const next = { ...prev };
      for (const id of cleanIds) {
        if (next[id]?.unread !== false) {
          next[id] = { ...(next[id] || {}), unread: false, nieuwBijOpenen: true };
          gewijzigd = true;
        }
      }
      return gewijzigd ? next : prev;
    });
    mailGroepenWerkruimteBeheer.markeerBerichtenGelezenLokaal(cleanIds);
    opMarkeerGelezen?.(cleanIds);
  };

  if (groep) {
    const m = new Map<string, readonly MailOndubbeldBericht[]>();
    for (const b of zichtbareBerichten) m.set(b.id, gesprekVoorKaart(b));
    openBerichtenLiveRef.current = {
      ids: openBerichtenKey ? openBerichtenKey.split(',').filter(Boolean) : [],
      kaartNaarBerichten: m,
      fn: markeerKaartGelezenStil,
    };
  } else {
    openBerichtenLiveRef.current = null;
  }

  useEffect(() => {
    if (autoGelezenTimerRef.current !== null) {
      window.clearTimeout(autoGelezenTimerRef.current);
      autoGelezenTimerRef.current = null;
    }
    if (!groep || !openBerichtenKey || typeof window === 'undefined') return;
    autoGelezenTimerRef.current = window.setTimeout(() => {
      autoGelezenTimerRef.current = null;
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      const snap = openBerichtenLiveRef.current;
      if (!snap) return;
      const unreadIds: string[] = [];
      for (const cardId of snap.ids) {
        const lijst = snap.kaartNaarBerichten.get(cardId) || [];
        for (const msg of lijst) {
          if (msg.ongelezen || (msg.labelIds || []).includes('UNREAD')) unreadIds.push(msg.id);
        }
      }
      if (unreadIds.length) snap.fn(unreadIds);
    }, 750);
    return () => {
      if (autoGelezenTimerRef.current !== null) {
        window.clearTimeout(autoGelezenTimerRef.current);
        autoGelezenTimerRef.current = null;
      }
    };
  }, [groep, staat.groepId, openBerichtenKey]);

  if (!groep) return null;

  const kleur = groep.kleur || '#2563eb';
  const inMandje = antwoordMandje.groepIds.includes(groep.id);
  const mandjeBerichtSet = new Set(antwoordMandje.berichtIds);
  const inMapAantal = mapBerichtIds
    ? basisAlleBerichten.filter((b) => mapBerichtIds.has(b.id)).length
    : 0;

  const alleClustersGesloten =
    clusters.length > 0 && clusters.every((c) => Boolean(geslotenClusters[c.sleutel]));

  const heeftClusters = clusters.some((c) => c.soort !== 'plat');
  const openBerichtenAantal = zichtbareBerichten.filter((b) => Boolean(openBerichten[b.id])).length;
  const allesIngeklapt = heeftClusters
    ? alleClustersGesloten && openBerichtenAantal === 0
    : openBerichtenAantal === 0;

  const wisselAlleInklappen = () => {
    if (!allesIngeklapt) {
      setOpenBerichten({});
      if (heeftClusters) {
        const map: Record<string, boolean> = {};
        for (const c of clusters) map[c.sleutel] = true;
        setGeslotenClusters(map);
      }
      return;
    }
    setGeslotenClusters({});
    const volgende: Record<string, boolean> = {};
    const unreadIds: string[] = [];
    for (const b of zichtbareBerichten.slice(0, 25)) {
      volgende[b.id] = true;
      for (const m of gesprekVoorKaart(b)) {
        if (m.ongelezen || (m.labelIds || []).includes('UNREAD')) unreadIds.push(m.id);
      }
    }
    setOpenBerichten(volgende);
    if (unreadIds.length) markeerKaartGelezenStil(unreadIds);
  };

  const wisselSelectie = (id: string, shiftKey = false) => {
    setGeselecteerdeIds((prev) => {
      const next = new Set(prev);
      if (shiftKey && laatsteSelectId && laatsteSelectId !== id) {
        const ids = zichtbareLijstVoorSelect.map((x) => x.id);
        const a = ids.indexOf(laatsteSelectId);
        const b = ids.indexOf(id);
        if (a >= 0 && b >= 0) {
          const [from, to] = a < b ? [a, b] : [b, a];
          for (let i = from; i <= to; i += 1) next.add(ids[i]);
          return next;
        }
      }
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    setLaatsteSelectId(id);
  };

  const voerActieUit = async (
    ids: readonly string[],
    actie: GroepLezerBerichtActie,
    targetLabelId = '',
  ) => {
    const cleanIds = [...new Set(ids.filter(Boolean))];
    if (!cleanIds.length || actieBezig) return;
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
        else if (actie === 'inbox' || actie === 'untrash') {
          next[id] = { ...cur, archived: false, trashed: false };
        }
      }
      return next;
    });
    if ((actie === 'archive' || actie === 'trash') && geselecteerdeIds.size > 0) {
      setGeselecteerdeIds(new Set());
    }
    if (!opVoerBerichtenActie) return;
    setActieBezig(true);
    try {
      await opVoerBerichtenActie(cleanIds, actie, targetLabelId);
    } finally {
      setActieBezig(false);
    }
  };

  const bouwCategorieChips = (gesprekLijst: readonly MailOndubbeldBericht[]): CategorieChip[] => {
    const lblSet = new Set<string>();
    let enigeOngelezen = false;
    let enigeSter = false;
    let enigeInkomend = false;
    let enigeUitgaand = false;
    for (const m of gesprekLijst) {
      if (m.ongelezen) enigeOngelezen = true;
      if (m.ster) enigeSter = true;
      if (m.uitgaand) enigeUitgaand = true;
      for (const l of m.labelIds || []) {
        lblSet.add(l);
        if (l === 'INBOX') enigeInkomend = true;
        if (l === 'SENT') enigeUitgaand = true;
        if (l === 'STARRED') enigeSter = true;
        if (l === 'UNREAD') enigeOngelezen = true;
      }
    }
    const chips: CategorieChip[] = [];
    if (lblSet.has('IMPORTANT')) {
      chips.push({ sleutel: 'IMPORTANT', label: t('Важливе', 'Belangrijk'), toon: 'important' });
    }
    if (enigeOngelezen) {
      chips.push({ sleutel: 'UNREAD', label: t('Непрочитане', 'Ongelezen'), toon: 'unread' });
    }
    if (enigeSter) {
      chips.push({ sleutel: 'STARRED', label: t('Із зірочкою', 'Met ster'), toon: 'star' });
    }
    for (const lid of lblSet) {
      if (['INBOX', 'SENT', 'UNREAD', 'STARRED', 'IMPORTANT', 'TRASH', 'SPAM', 'DRAFT', 'CATEGORY_PERSONAL'].includes(lid)) continue;
      const gevonden = labelPerId.get(lid);
      const fallbackNaam = lid.startsWith('lbl-')
        ? `${lid.slice(4, 5).toUpperCase()}${lid.slice(5)}`
        : lid;
      chips.push({
        sleutel: lid,
        label: gevonden?.naam || fallbackNaam,
        toon: 'label',
        kleur: gevonden?.kleur,
      });
    }
    if (enigeInkomend && chips.length < 3) {
      chips.push({ sleutel: 'INBOX', label: t('Вхідні', 'Postvak IN'), toon: 'folder' });
    }
    if (enigeUitgaand && chips.length < 4) {
      chips.push({ sleutel: 'SENT', label: t('Надіслані', 'Verzonden'), toon: 'folder' });
    }
    return chips;
  };

  const actiefSorteerKnop: GroepInhoudSorteerModus =
    staat.subgroepId && staat.sorteerModus === 'subgroepen_datum'
      ? 'onderwerp_datum'
      : staat.sorteerModus;

  const SORTEER_MODI: ReadonlyArray<{ id: GroepInhoudSorteerModus; uk: string; nl: string; hideIf?: boolean }> = [
    {
      id: 'subgroepen_datum',
      uk: 'Підгрупи',
      nl: 'Subgroepen',
      hideIf: Boolean(staat.subgroepId || !directeSubgroepen.length),
    },
    { id: 'onderwerp_datum', uk: 'Тема → дата', nl: 'Onderwerp → datum' },
    { id: 'datum', uk: 'За датою', nl: 'Datum' },
    { id: 'ontvangers_datum', uk: 'Отримувачі → дата', nl: 'Ontvangers → datum' },
    { id: 'afzenders_datum', uk: 'Відправник → дата', nl: 'Afzender → datum' },
  ];

  const renderBerichtKaart = (
    b: MailOndubbeldBericht,
    doelGroepVoorRemove?: MailGroepOverzichtRij,
  ) => {
    const open = Boolean(openBerichten[b.id]);
    const gesprekLijst = gesprekVoorKaart(b);
    const laatsteMsg = gesprekLijst[gesprekLijst.length - 1] || b;
    const isSel = geselecteerdeIds.has(b.id);
    const kaartIds = gesprekLijst.map((m) => m.id);
    const kaartOngelezen = gesprekLijst.some((m) => m.ongelezen);
    const kaartMetSter = gesprekLijst.some((m) => m.ster);
    const kaartBelangrijk = gesprekLijst.some((m) => (m.labelIds || []).includes('IMPORTANT'));
    const accVoorMsg = b.accountSleutel.startsWith('google:')
      ? b.accountSleutel.slice(7) || defaultAccountId
      : b.accountSleutel;
    const cardAttCount = gesprekLijst.reduce((sum, m) => {
      const mAcc = m.accountSleutel.startsWith('google:') ? m.accountSleutel.slice(7) || defaultAccountId : m.accountSleutel;
      const mAtts = attachmentsByMessage[`${mAcc}:${m.id}`] || [];
      return sum + (mAtts.length || (m.heeftBijlage ? 1 : 0));
    }, 0);
    const ingeklapteBijlagen = (() => {
      const items: MailAttachment[] = [];
      let eersteMsg = laatsteMsg;
      let eersteAcc = accVoorMsg;
      for (const m of gesprekLijst) {
        const mAcc = m.accountSleutel.startsWith('google:') ? m.accountSleutel.slice(7) || defaultAccountId : m.accountSleutel;
        const mAtts = attachmentsByMessage[`${mAcc}:${m.id}`] || [];
        if (mAtts.length && !items.length) {
          eersteMsg = m;
          eersteAcc = mAcc;
        }
        for (const it of mAtts) items.push(it);
      }
      return { items, msg: eersteMsg, acc: eersteAcc };
    })();
    const categorieChips = bouwCategorieChips(gesprekLijst);
    const speldStandaard = profile?.attachmentPresentation !== 'indicator';
    const ingeklapteBijlagenOpen = ingeklapteSpeldOverride[b.id] ?? speldStandaard;
    const afzParsed = splitsAfzender(laatsteMsg.van);
    const laatsteAfzEmail = adresVan(laatsteMsg.van) || afzParsed.adres || laatsteMsg.van;
    const laatsteAfzNaam = afzParsed.naam || laatsteAfzEmail || t('Невідомий', 'Onbekend');

    const kanalenVoorBadge: KanaalBadgeDoel[] = (
      b.ontvangenOpKanalen?.length
        ? b.ontvangenOpKanalen
        : [
            {
              kanaalSleutel: b.accountSleutel,
              accountId: accVoorMsg,
              email: b.accountAdres,
              merk: b.merk || 'gmail',
              aanbieder: b.aanbieder || 'Gmail',
              status: b.kanaalStatus || 'verbonden',
            },
          ]
    ) as KanaalBadgeDoel[];
    const ontkoppeldeKanalenBadge = kanalenVoorBadge.filter((k) => k.status !== 'verbonden');

    const maakSleepPayload = (): MailSleepPayload => {
      const gekozen = isSel && geselecteerdeIds.size > 1
        ? zichtbareBerichten.filter((x) => geselecteerdeIds.has(x.id)).flatMap((x) => gesprekVoorKaart(x))
        : gesprekLijst;
      return {
        soort: 'berichten',
        berichtIds: gekozen.map((x) => x.id),
        onderwerpen: gekozen.map((x) => x.onderwerp || t('Без теми', 'Geen onderwerp')),
        berichtenMeta: verzamelBerichtenMeta(gekozen, t('Без теми', 'Geen onderwerp')),
        bronGroepId: groep.id,
        bronGroepNaam: groep.naam,
      };
    };

    const doelVoorInline =
      [...gesprekLijst].reverse().find((m) => !m.uitgaand)
      || laatsteMsg;
    const inlineDoelNaam = korteAfzender(doelVoorInline.van);
    const berichtSubgroep =
      actieveSubgroepObj ||
      directeSubgroepen.find((sg) => subIdsMap.get(sg.id)?.has(b.id)) ||
      null;
    const inBerichtMandje = mandjeBerichtSet.has(b.id);
    const subInMandje = berichtSubgroep ? antwoordMandje.groepIds.includes(berichtSubgroep.id) : false;

    return (
      <article
        key={b.id}
        className={`mail-groep-lezer-bericht${open ? ' is-open' : ''}${kaartOngelezen ? ' is-ongelezen' : ''}${isSel ? ' is-geselecteerd' : ''}${b.kanaalStatus !== 'verbonden' ? ' mail-rij-ontkoppeld' : ''}`}
        data-mail-groep-lezer-bericht={b.id}
      >
        <div
          className="mail-groep-lezer-bericht-kop"
          role="button"
          tabIndex={0}
          aria-expanded={open}
          onClick={(e) => {
            if ((e.target as HTMLElement).closest('button,a,.mail-kanaal-info-knop,.mail-kanaal-herverbind-knop')) return;
            if ((getSelection()?.toString() || '').trim().length > 1) return;
            const nextOpen = !open;
            setOpenBerichten((prev) => ({ ...prev, [b.id]: nextOpen }));
            if (nextOpen) {
              const unreadIds = gesprekLijst
                .filter((m) => m.ongelezen || (m.labelIds || []).includes('UNREAD'))
                .map((m) => m.id);
              if (unreadIds.length) markeerKaartGelezenStil(unreadIds);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              const nextOpen = !open;
              setOpenBerichten((prev) => ({ ...prev, [b.id]: nextOpen }));
              if (nextOpen) {
                const unreadIds = gesprekLijst
                  .filter((m) => m.ongelezen || (m.labelIds || []).includes('UNREAD'))
                  .map((m) => m.id);
                if (unreadIds.length) markeerKaartGelezenStil(unreadIds);
              }
            }
          }}
        >
          <span className="mail-groep-lezer-bericht-vouw">
            {open ? <ChevronDown size={14} aria-hidden="true" /> : <ChevronRight size={14} aria-hidden="true" />}
          </span>

          <button
            type="button"
            className={`mail-rij-avatar-greep mail-groep-lezer-avatar${isSel ? ' is-geselecteerd' : ''}`}
            data-mail-avatar-greep="1"
            draggable
            aria-pressed={isSel}
            aria-label={`${t('Вибрати лист', 'Bericht selecteren')}: ${b.onderwerp || b.id}`}
            title={t('Натисніть — обрати (Shift — діапазон); утримайте або потягніть — перенести', 'Klik: selecteren (Shift: bereik); houd vast of sleep: verplaatsen')}
            onPointerDown={(e) => {
              startAvatarHoldSleep(e, {
                label: b.onderwerp || t('Лист', 'Bericht'),
                payload: maakSleepPayload,
              });
            }}
            onDragStart={(e) => {
              markeerAvatarGreep(e.currentTarget, true);
              zetMailSleepGegevens(e.dataTransfer, maakSleepPayload(), e.currentTarget);
            }}
            onDragEnd={(e) => {
              markeerAvatarGreep(e.currentTarget, false);
              mailGroepenWerkruimteBeheer.zetActieveSleep(null);
            }}
            onClick={(e) => {
              e.stopPropagation();
              wisselSelectie(b.id, e.shiftKey);
            }}
          >
            {isSel ? (
              <Check size={15} aria-hidden="true" />
            ) : (
              <AfzenderFoto adres={laatsteAfzEmail} naam={laatsteAfzNaam} maat={34} />
            )}
            {!isSel && kanalenVoorBadge.length > 0 && (
              <span
                className={`mail-rij-avatar-merk${ontkoppeldeKanalenBadge.length > 0 ? ' is-ontkoppeld' : ''}`}
                aria-hidden="true"
              >
                <Merk
                  merk={kanalenVoorBadge[0].merk}
                  naam={kanalenVoorBadge[0].aanbieder || kanalenVoorBadge[0].email}
                  maat={12}
                  vorm="rond"
                />
                {kanalenVoorBadge.length > 1 && (
                  <span className="mail-rij-avatar-merk-meer">+{kanalenVoorBadge.length - 1}</span>
                )}
              </span>
            )}
            <span className="mail-avatar-greep-laag" aria-hidden="true">
              <GripVertical size={14} aria-hidden="true" />
            </span>
          </button>

          <div className="mail-groep-lezer-bericht-kop-tekst">
            <div className="mail-groep-lezer-bericht-titel-rij">
              <strong>{b.onderwerp || t('(без теми)', '(geen onderwerp)')}</strong>
              {gesprekLijst.length > 1 && (
                <span className="mail-groep-lezer-draad-teller">
                  {`${gesprekLijst.length} ${ukBerichtWoord(gesprekLijst.length)} ${t('у гілці', 'in gesprek')}`}
                </span>
              )}
              {categorieChips.length > 0 && (
                <span className="mail-groep-lezer-categorie-chips">
                  {categorieChips.slice(0, 3).map((ch) => (
                    <span
                      key={ch.sleutel}
                      className={`mail-groep-lezer-categorie-chip is-${ch.toon}`}
                      style={ch.kleur ? ({ '--label-kleur': ch.kleur } as CSSProperties) : undefined}
                    >
                      {ch.label}
                    </span>
                  ))}
                  {categorieChips.length > 3 && (
                    <span className="mail-groep-lezer-categorie-chip">+{categorieChips.length - 3}</span>
                  )}
                </span>
              )}
              {ontkoppeldeKanalenBadge.length > 0 && (
                <MailKanaalKenteken
                  taal={taal}
                  kanalen={ontkoppeldeKanalenBadge}
                  compact
                  opHerverbinden={(k) => opHerverbindKanaal(k.kanaalSleutel, k.email, k.aanbieder)}
                />
              )}
              {cardAttCount > 0 && (
                <button
                  type="button"
                  className={`mail-bijlage-speld-pil is-mini mail-groep-lezer-att-badge${!open && ingeklapteBijlagenOpen ? ' is-open' : ''}`}
                  data-lezer-speld-toggle="1"
                  aria-expanded={!open ? ingeklapteBijlagenOpen : open}
                  title={t(`Вкладень: ${cardAttCount}`, `Bijlagen: ${cardAttCount}`)}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (!open) {
                      setIngeklapteSpeldOverride((cur) => ({ ...cur, [b.id]: !(cur[b.id] ?? speldStandaard) }));
                    } else {
                      setOpenBerichten((cur) => ({ ...cur, [b.id]: false }));
                    }
                  }}
                >
                  <Paperclip size={11} aria-hidden="true" />
                  <span>{cardAttCount}</span>
                </button>
              )}
            </div>
            <div className="mail-groep-lezer-bericht-meta-rij">
              <strong className="mail-gl-meta-naam">{laatsteAfzNaam}</strong>
              {!open && laatsteMsg.uittreksel && <em>{eersteRegel(laatsteMsg.uittreksel)}</em>}
              {open && laatsteMsg.aan && <span>→ {korteAfzender(laatsteMsg.aan)}</span>}
            </div>
          </div>

          <div className="mail-groep-lezer-bericht-rechts">
            <MailSlimmeDatum
              timestamp={laatsteMsg.ontvangenOp}
              lang={taal}
              dateMode={profile?.dateMode || 'auto'}
            />
          </div>

          <MailRowQuickActions
            lang={taal}
            rijNaam={`${laatsteAfzNaam} · ${b.onderwerp || t('Без теми', 'Geen onderwerp')}`}
            busy={actieBezig}
            profile={quickActions || defaultMailRowQuickActionsPreference.default}
            unread={kaartOngelezen}
            starred={kaartMetSter}
            classificationKind="people"
            classificationManual=""
            classificationReason=""
            classificationSender={laatsteAfzEmail}
            unsubscribeAvailable={false}
            snoozedUntil={snoozedUntilPerId?.get(b.id) || 0}
            providerSnoozed={false}
            attentionKind={kaartBelangrijk ? 'important' : 'ordinary'}
            groepen={
              opWijzigGroepLeden
                ? groepen.map((g) => {
                    const gLeden = lidmaatschapPerGroep.get(g.id);
                    const inGroep = gLeden instanceof Set
                      ? gLeden.has(b.id)
                      : Array.isArray(gLeden)
                        ? gLeden.includes(b.id)
                        : false;
                    return { id: g.id, naam: g.naam, kleur: g.kleur, inGroep };
                  })
                : undefined
            }
            opWisselGroep={
              opWijzigGroepLeden
                ? (gid, naarIn) => {
                    void opWijzigGroepLeden({
                      soort: 'berichten',
                      waarden: [b.id],
                      berichtenMeta: verzamelBerichtenMeta([b], t('Без теми', 'Geen onderwerp')),
                      ...(naarIn
                        ? { toevoegenGroepIds: [gid] }
                        : { verwijderenGroepIds: [gid], uitsluitenBijVerwijderen: true }),
                    });
                  }
                : undefined
            }
            onAction={(action) => {
              if (action === 'archive' || action === 'trash' || action === 'read' || action === 'unread') {
                void voerActieUit(kaartIds, action);
              }
            }}
            onSelect={() => wisselSelectie(b.id, false)}
            onStar={() => void voerActieUit(kaartIds, kaartMetSter ? 'unstar' : 'star')}
            onClassifySender={() => {}}
            onPromoteMessage={() => {}}
            onPromoteSender={() => {}}
            onSnooze={(until) => void opUitstelBerichten?.(b, until)}
            onCancelSnooze={() => void opUitstelBerichten?.(b, 0)}
            onUnsubscribe={() => {}}
            onAttention={(kind) =>
              void voerActieUit(kaartIds, kind === 'important' ? 'important' : 'unimportant')
            }
            onVoorbeeld={
              opVoorbeeldBericht
                ? () => opVoorbeeldBericht(laatsteMsg, accVoorMsg)
                : () => setOpenBerichten((prev) => ({ ...prev, [b.id]: true }))
            }
            tweedeRijAantal={4}
            tweedeRij={
              <>
                <button
                  type="button"
                  className="mail-row-tweede-rij-knop is-eerste-tweede-rij"
                  data-tweede-rij="1"
                  data-row-eigen="true"
                  data-kaart-snel-antwoord={b.id}
                  data-tooltip={t(`Відповісти ${inlineDoelNaam}`, `${inlineDoelNaam} beantwoorden`)}
                  data-tooltip-placement="below"
                  aria-label={t(`Відповісти ${inlineDoelNaam}`, `${inlineDoelNaam} beantwoorden`)}
                  onClick={(e) => {
                    e.stopPropagation();
                    setOpenBerichten((prev) => ({ ...prev, [b.id]: true }));
                    setSnelAntwoordSig((prev) => ({ ...prev, [b.id]: { n: (prev[b.id]?.n || 0) + 1, modus: 'afzender' } }));
                  }}
                >
                  <Reply size={14} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="mail-row-tweede-rij-knop"
                  data-tweede-rij="1"
                  data-row-eigen="true"
                  data-kaart-snel-info={b.id}
                  data-tooltip={t('Інформація про адресата', 'Gegevens van geadresseerde')}
                  data-tooltip-placement="below"
                  aria-label={t('Інформація про адресата', 'Gegevens van geadresseerde')}
                  onClick={(e) => {
                    e.stopPropagation();
                    setOpenBerichten((prev) => ({ ...prev, [b.id]: true }));
                    setSnelInfoSig((prev) => ({ ...prev, [b.id]: (prev[b.id] || 0) + 1 }));
                  }}
                >
                  <Info size={14} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="mail-row-tweede-rij-knop"
                  data-tweede-rij="1"
                  data-row-eigen="true"
                  data-tooltip={t('Відкрити лист у мінівікні', 'Bericht in zwevend venster openen')}
                  data-tooltip-placement="below"
                  aria-label={t('Лист у вікно', 'Bericht in venster')}
                  onClick={(e) => {
                    e.stopPropagation();
                    opOpenBerichtInVenster(b, groep);
                  }}
                >
                  <AppWindow size={14} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="mail-row-tweede-rij-knop"
                  data-tweede-rij="1"
                  data-row-eigen="true"
                  data-tooltip={t('Відкрити лист на весь читач', 'Bericht afzonderlijk openen')}
                  data-tooltip-placement="below"
                  aria-label={t('Відкрити лист окремо', 'Bericht apart openen')}
                  onClick={(e) => {
                    e.stopPropagation();
                    opOpenBerichtInLezer(b);
                  }}
                >
                  <ExternalLink size={14} aria-hidden="true" />
                </button>
              </>
            }
            extraMenuActies={(sluitMenu) => {
              const removeTarget = doelGroepVoorRemove || actieveSubgroepObj || groep;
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
                      mailGroepenWerkruimteBeheer.wisselBerichtenInMandje([b.id]);
                    }}
                  >
                    <MailPlus size={14} aria-hidden="true" />
                    <span>
                      {inBerichtMandje
                        ? t('Прибрати з відповіді (✓)', 'Uit selectie halen (✓)')
                        : t('Додати до відповіді (+↩)', 'Aan antwoord toevoegen (+↩)')}
                    </span>
                  </button>
                  {opWijzigGroepLeden && (
                    <button
                      type="button"
                      className="mail-row-action-menu-item"
                      role="menuitem"
                      onClick={() => {
                        sluitMenu();
                        void opWijzigGroepLeden({
                          soort: 'berichten',
                          waarden: [b.id],
                          verwijderenGroepIds: [removeTarget.id],
                          uitsluitenBijVerwijderen: true,
                        });
                      }}
                    >
                      <X size={14} aria-hidden="true" />
                      <span>
                        {t(
                          `Прибрати з «${removeTarget.naam}»`,
                          `Uit ‘${removeTarget.naam}’ halen`,
                        )}
                      </span>
                    </button>
                  )}
                </section>
              );
            }}
          />
        </div>

        {!open &&
          ingeklapteBijlagen.items.length > 0 &&
          (!profile || profile.showAttachments !== false) &&
          ingeklapteBijlagenOpen && (
            <div
              className="mail-groep-lezer-ingeklapte-bijlagen"
              onClick={(e) => e.stopPropagation()}
            >
              <Suspense fallback={null}>
                <MailAttachmentStrip
                  items={ingeklapteBijlagen.items}
                  density={density || 'normal'}
                  presentation={profile?.attachmentPresentation === 'compact' ? 'compact' : 'preview'}
                  showName={profile?.showAttachmentName ?? true}
                  showSize={profile?.showAttachmentSize ?? true}
                  showTypeIcon={profile?.showAttachmentTypeIcon ?? true}
                  typeIconPosition={profile?.attachmentTypeIconPosition || 'before-name'}
                  messageId={ingeklapteBijlagen.msg.id}
                  loadingKey=""
                  cacheScope={attachmentCacheScope(ingeklapteBijlagen.acc)}
                  cacheVersion={attachmentCacheVersion}
                  allowCachedPreview={density === 'normal' || density === 'bulky'}
                  hoverPreview={Boolean(opAttachmentHoverPreview)}
                  hoverPreviewLang={taal}
                  onHoverPreviewLoad={
                    opAttachmentHoverPreview
                      ? (item) =>
                          opAttachmentHoverPreview(ingeklapteBijlagen.msg.id, item, ingeklapteBijlagen.acc)
                      : undefined
                  }
                  onOpen={(item) =>
                    opOpenAttachment(
                      ingeklapteBijlagen.msg.id,
                      item,
                      ingeklapteBijlagen.items,
                      ingeklapteBijlagen.acc,
                    )
                  }
                />
              </Suspense>
            </div>
          )}

        {open && (
          <MailVensterUitgeklaptBericht
            taal={taal}
            bericht={b}
            alleBerichten={berichtLijstMetStatus}
            voorgeladenDraad={gesprekLijst}
            nieuwBijOpenen={(id) => lokaleStatusPerId[id]?.nieuwBijOpenen === true}
            groepen={groepen}
            lidmaatschapPerGroep={lidmaatschapPerGroep}
            actieveGroep={groep}
            actieveSubgroep={berichtSubgroep}
            kanalen={kanalen}
            beschikbareLabels={beschikbareLabels}
            context={context}
            defaultAccountId={defaultAccountId}
            density={density}
            profile={profile}
            attachmentsByMessage={attachmentsByMessage}
            attachmentCacheScope={(aid) => attachmentCacheScope(aid || defaultAccountId)}
            attachmentCacheVersion={attachmentCacheVersion}
            zoekTerm={zoekTekst}
            externAdresInfoSignal={snelInfoSig[b.id] || 0}
            externInlineAntwoordSignaal={snelAntwoordSig[b.id]}
            standaardOpen
            alsIngebedInhoud
            verbergKop
            verbergVensterKnop
            verbergLezerKnop
            selectieAantal={geselecteerdeIds.size}
            onAntwoordSelectie={(doelMsg) =>
              setAntwoordSignaal((s) => ({ n: s.n + 1, doel: 'selectie', bericht: doelMsg }))
            }
            onActie={(ids, act, lbl) => voerActieUit(ids, act, lbl)}
            opMarkeerGelezen={markeerKaartGelezenStil}
            onAntwoordGroep={(_gid, doelMsg) =>
              setAntwoordSignaal((s) => ({ n: s.n + 1, doel: 'groep', bericht: doelMsg || doelVoorInline }))
            }
            onAntwoordSubgroep={(sgId, doelMsg) =>
              setAntwoordSignaal((s) => ({ n: s.n + 1, doel: 'subgroep', subgroepId: sgId, bericht: doelMsg || doelVoorInline }))
            }
            onHerverbindKanaal={opHerverbindKanaal}
            onOpenAttachment={(mid, it, its, aid) => opOpenAttachment(mid, it, its, aid || accVoorMsg)}
            onSaveAttachment={
              opSaveAttachment ? (msgId, item, accId) => opSaveAttachment(msgId, item, accId || accVoorMsg) : undefined
            }
            onDownloadAttachment={
              opDownloadAttachment ? (msgId, item, accId) => opDownloadAttachment(msgId, item, accId || accVoorMsg) : undefined
            }
            opAttachmentHoverPreview={opAttachmentHoverPreview}
            extraOnderActies={
              <div className="mail-groep-antwoord-menu-wrap">
                <MailGroepAntwoordMenuKnop
                  taal={taal}
                  weergave="pil"
                  icoonMaat={13}
                  knopTekst={t('Дії', 'Acties')}
                  knopTitel={t('Відповісти групі, переслати або додати до відповіді', 'Aan groep antwoorden, doorsturen of toevoegen')}
                  menuTitel={b.onderwerp || groep.naam}
                  className="mail-groep-actie is-compact"
                  actiefInMandje={inBerichtMandje}
                  dataAttributen={{ 'data-mail-lezer-antwoord-bericht': b.id }}
                  opties={[
                    {
                      id: 'antwoord-bericht',
                      label: t('Відповісти на лист', 'Bericht beantwoorden'),
                      sublabel: t('Лише відправнику внизу', 'Alleen aan afzender onderaan'),
                      icoon: 'antwoord-bericht',
                      opKlik: () =>
                        setAntwoordSignaal((s) => ({
                          n: s.n + 1,
                          doel: 'bericht',
                          bericht: doelVoorInline,
                        })),
                    },
                    ...(berichtSubgroep
                      ? [
                          {
                            id: 'antwoord-subgroep',
                            label: t(`Відповісти підгрупі «${berichtSubgroep.naam}»`, `Subgroep ‘${berichtSubgroep.naam}’ beantwoorden`),
                            icoon: 'antwoord-subgroep' as const,
                            opKlik: () =>
                              setAntwoordSignaal((s) => ({
                                n: s.n + 1,
                                doel: 'subgroep',
                                subgroepId: berichtSubgroep.id,
                                bericht: doelVoorInline,
                              })),
                          },
                        ]
                      : []),
                    {
                      id: 'antwoord-groep',
                      label: t(`Відповісти групі «${groep.naam}»`, `Groep ‘${groep.naam}’ beantwoorden`),
                      icoon: 'antwoord-groep',
                      opKlik: () =>
                        setAntwoordSignaal((s) => ({
                          n: s.n + 1,
                          doel: 'groep',
                          bericht: doelVoorInline,
                        })),
                    },
                    {
                      id: 'doorsturen-bericht',
                      label: t('Переслати лист…', 'Bericht doorsturen…'),
                      icoon: 'doorsturen-bericht',
                      scheiderErvoor: true,
                      opKlik: () =>
                        openOpstelDoorsturenBericht({
                          bericht: doelVoorInline,
                          taal,
                        }),
                    },
                    {
                      id: 'doorsturen-groep',
                      label: t(
                        `Переслати лист у «${(berichtSubgroep || groep).naam}»`,
                        `Bericht doorsturen naar ‘${(berichtSubgroep || groep).naam}’`,
                      ),
                      icoon: 'doorsturen-groep',
                      opKlik: () =>
                        openOpstelVoorGroep({
                          groepId: (berichtSubgroep || groep).id,
                          groepNaam: (berichtSubgroep || groep).naam,
                          bericht: doelVoorInline,
                          taal,
                        }),
                    },
                    {
                      id: 'mandje',
                      label: inBerichtMandje
                        ? t('Прибрати лист із відповіді (✓)', 'Bericht uit selectie halen (✓)')
                        : t('Додати лист до відповіді (+↩)', 'Bericht aan antwoord toevoegen (+↩)'),
                      icoon: 'mandje',
                      actief: inBerichtMandje,
                      scheiderErvoor: true,
                      opKlik: () => mailGroepenWerkruimteBeheer.wisselBerichtenInMandje([b.id]),
                    },
                    ...(berichtSubgroep
                      ? [
                          {
                            id: 'mandje-sectie',
                            label: subInMandje
                              ? t(`Прибрати підгрупу «${berichtSubgroep.naam}» із відповіді (✓)`, `Subgroep ‘${berichtSubgroep.naam}’ verwijderen (✓)`)
                              : t(`Додати підгрупу «${berichtSubgroep.naam}» до відповіді (+↩)`, `Subgroep ‘${berichtSubgroep.naam}’ toevoegen (+↩)`),
                            icoon: 'mandje' as const,
                            actief: subInMandje,
                            opKlik: () => mailGroepenWerkruimteBeheer.wisselGroepInMandje(berichtSubgroep.id),
                          },
                        ]
                      : []),
                  ]}
                />
              </div>
            }
          />
        )}
      </article>
    );
  };

  const geselecteerdeLijst = zichtbareLijstVoorSelect.filter((x) => geselecteerdeIds.has(x.id));
  const enkeleSelectCluster = (() => {
    if (!geselecteerdeIds.size) return null;
    const subClusters = clusters.filter((c) => c.soort !== 'plat');
    if (subClusters.length <= 1) return null;
    const matches = subClusters.filter(
      (c) => c.soort === 'subgroep' && c.berichten.some((b) => geselecteerdeIds.has(b.id)),
    );
    if (matches.length !== 1) return null;
    const cand = matches[0];
    if (geslotenClusters[cand.sleutel]) return null;
    const candSet = new Set(cand.berichten.map((b) => b.id));
    return [...geselecteerdeIds].every((id) => candSet.has(id)) ? cand.sleutel : null;
  })();

  const renderContextueleSelectieBalk = (
    scopeBerichten: readonly MailOndubbeldBericht[],
    scopeSubgroep: MailGroepOverzichtRij | null,
  ) => {
    if (!geselecteerdeLijst.length) return null;
    const selBerichten = geselecteerdeLijst;
    const selIds = selBerichten.map((x) => x.id);
    const selSet = new Set(selIds);
    const bulkTargetIds = [
      ...new Set(
        selBerichten.flatMap((x) => gesprekVoorKaart(x).map((m) => m.id)),
      ),
    ];
    const hasUnread = selBerichten.some((x) => x.ongelezen);
    const hasRead = selBerichten.some((x) => !x.ongelezen);
    const allStarred = selBerichten.every((x) => x.ster);
    const allImportant = selBerichten.every((x) => (x.labelIds || []).includes('IMPORTANT'));
    const allOrdinary = selBerichten.every((x) => !(x.labelIds || []).includes('IMPORTANT'));
    const scopeIds = scopeBerichten.map((x) => x.id);
    const allScopeSel = scopeIds.length > 0 && scopeIds.every((id) => selSet.has(id));
    const someScopeSel = scopeIds.some((id) => selSet.has(id));
    const selectieGroepItems = groepen.map((g) => {
      const mSet = new Set(lidmaatschapPerGroep.get(g.id) || []);
      const inG = selIds.filter((id) => mSet.has(id)).length;
      return {
        id: g.id,
        naam: g.naam,
        kleur: g.kleur,
        icoon: g.icoon,
        status: (inG === 0 ? 'geen' : inG === selIds.length ? 'alle' : 'sommige') as
          | 'alle'
          | 'sommige'
          | 'geen',
      };
    });
    const extraOpties: { id: string; label: string; opKies: () => void }[] = [
      ...(scopeSubgroep
        ? [
            {
              id: 'lezer-subgroep',
              label: t(
                `Усі в підгрупі «${scopeSubgroep.naam}» (${scopeBerichten.length})`,
                `Alle in subgroep ‘${scopeSubgroep.naam}’ (${scopeBerichten.length})`,
              ),
              opKies: () => setGeselecteerdeIds(new Set(scopeIds)),
            },
          ]
        : []),
      {
        id: 'lezer-groep',
        label: t(
          `Усі в групі «${groep.naam}» (${zichtbareLijstVoorSelect.length})`,
          `Alle in groep ‘${groep.naam}’ (${zichtbareLijstVoorSelect.length})`,
        ),
        opKies: () => setGeselecteerdeIds(new Set(zichtbareLijstVoorSelect.map((x) => x.id))),
      },
    ];
    const removeTarget = scopeSubgroep || actieveSubgroepObj || groep;

    return (
      <div className="mail-groep-lezer-selectie-strook" data-mail-groep-lezer-selectie-balk="1">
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
            busy={actieBezig}
            userLabels={beschikbareLabels.map((l) => ({ id: l.id, name: l.naam }))}
            allowUserLabels={beschikbareLabels.length > 0}
            groepen={selectieGroepItems}
            extraSelectieOpties={extraOpties}
            huidigeGroepVerwijderOptie={
              opWijzigGroepLeden
                ? {
                    label: t(
                      `Прибрати вибрані з «${removeTarget.naam}»`,
                      `Selectie uit ‘${removeTarget.naam}’ halen`,
                    ),
                    opVerwijder: () => {
                      void opWijzigGroepLeden({
                        soort: 'berichten',
                        waarden: selIds,
                        verwijderenGroepIds: [removeTarget.id],
                        uitsluitenBijVerwijderen: true,
                      });
                      setGeselecteerdeIds(new Set());
                    },
                  }
                : undefined
            }
            opWisselGroepSelectie={
              opWijzigGroepLeden
                ? (gid, toe) => {
                    void opWijzigGroepLeden({
                      soort: 'berichten',
                      waarden: selIds,
                      berichtenMeta: verzamelBerichtenMeta(selBerichten, t('Без теми', 'Geen onderwerp')),
                      ...(toe
                        ? { toevoegenGroepIds: [gid] }
                        : { verwijderenGroepIds: [gid], uitsluitenBijVerwijderen: true }),
                    });
                  }
                : undefined
            }
            opGroepActieSelectie={
              opWijzigGroepLeden
                ? (actie, doelId) => {
                    if (actie === 'verwijderen') {
                      void opWijzigGroepLeden({
                        soort: 'berichten',
                        waarden: selIds,
                        verwijderenGroepIds: [doelId],
                        uitsluitenBijVerwijderen: true,
                      });
                      setGeselecteerdeIds(new Set());
                      return;
                    }
                    if (actie === 'kopieren') {
                      void opWijzigGroepLeden({
                        soort: 'berichten',
                        waarden: selIds,
                        berichtenMeta: verzamelBerichtenMeta(selBerichten, t('Без теми', 'Geen onderwerp')),
                        toevoegenGroepIds: [doelId],
                      });
                      return;
                    }
                    void opWijzigGroepLeden({
                      soort: 'berichten',
                      waarden: selIds,
                      berichtenMeta: verzamelBerichtenMeta(selBerichten, t('Без теми', 'Geen onderwerp')),
                      toevoegenGroepIds: [doelId],
                      ...(removeTarget.id !== doelId ? { verwijderenGroepIds: [removeTarget.id] } : {}),
                    });
                    if (removeTarget.id !== doelId) setGeselecteerdeIds(new Set());
                  }
                : undefined
            }
            opNieuweGroepUitSelectie={
              opNieuweGroepUitBerichten
                ? () => {
                    const afz = [
                      ...new Set(selBerichten.flatMap((m) => mailAdressenUitTekst(m.van || ''))),
                    ];
                    opNieuweGroepUitBerichten(selIds, verzamelBerichtenMeta(selBerichten, t('Без теми', 'Geen onderwerp')), afz);
                  }
                : undefined
            }
            opToevoegenAanMandje={() => mailGroepenWerkruimteBeheer.voegBerichtenToeAanMandje(selIds)}
            opAntwoordSelectie={(modus) => {
              if (modus === 'mandje') {
                mailGroepenWerkruimteBeheer.voegBerichtenToeAanMandje(selIds);
              } else if (modus === 'doorsturen') {
                openOpstelDoorsturenSectie({
                  titel: `${groep.naam}${scopeSubgroep ? ` · ${scopeSubgroep.naam}` : ''}`,
                  berichten: selBerichten,
                  taal,
                });
              } else {
                setAntwoordSignaal((s) => ({
                  n: s.n + 1,
                  doel: 'selectie',
                  bericht: selBerichten[0] || null,
                }));
              }
            }}
            opBrugSelectie={
              opBrugBerichten
                ? (doel) => {
                    void opBrugBerichten(doel, selBerichten);
                  }
                : undefined
            }
            opOpenGroepVenster={opOpenGroepVenster}
            classificationEnabled={false}
            classificationState="unavailable"
            classificationDisabledReason=""
            attentionEnabled={Boolean(opVoerBerichtenActie)}
            attentionState={
              allImportant ? 'important' : allOrdinary ? 'ordinary' : 'mixed'
            }
            onToggleVisible={() => {
              setGeselecteerdeIds((prev) => {
                const next = new Set(prev);
                if (allScopeSel) scopeIds.forEach((id) => next.delete(id));
                else scopeIds.forEach((id) => next.add(id));
                return next;
              });
            }}
            onSelectCategory={(cat: MailSelectionCategory, lblId = '') => {
              const filtered = zichtbareLijstVoorSelect.filter((x) => {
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
              setGeselecteerdeIds(new Set(filtered.map((x) => x.id)));
            }}
            onClear={() => setGeselecteerdeIds(new Set())}
            onBulk={(action: MailBulkAction, targetLabelId = '') => {
              if (
                action === 'archive' ||
                action === 'trash' ||
                action === 'read' ||
                action === 'unread' ||
                action === 'star' ||
                action === 'unstar' ||
                action === 'inbox' ||
                action === 'untrash'
              ) {
                void voerActieUit(bulkTargetIds, action);
              } else if (action === 'label' || action === 'unlabel') {
                void voerActieUit(bulkTargetIds, action, targetLabelId);
              }
            }}
            onClassify={() => {}}
            onAttention={(kind) =>
              void voerActieUit(bulkTargetIds, kind === 'important' ? 'important' : 'unimportant')
            }
          />
        </Suspense>
      </div>
    );
  };

  const renderCluster = (c: MailGroepInhoudCluster) => {
    if (
      c.soort === 'plat' ||
      (c.soort === 'onderwerp' &&
        c.berichten.length === 1 &&
        gesprekVoorKaart(c.berichten[0]).length === 1)
    ) {
      return (
        <div key={c.sleutel} className="mail-groep-lezer-plat-lijst">
          {c.berichten.map((b) => renderBerichtKaart(b, actieveSubgroepObj || groep))}
        </div>
      );
    }

    const gesloten = Boolean(geslotenClusters[c.sleutel]);
    const toggleCluster = () =>
      setGeslotenClusters((prev) => ({ ...prev, [c.sleutel]: !prev[c.sleutel] }));
    const targetSub = c.subgroep || null;
    const clIds = c.berichten.map((x) => x.id);
    const clAlleSel = clIds.length > 0 && clIds.every((id) => geselecteerdeIds.has(id));
    const clDeelsSel = !clAlleSel && clIds.some((id) => geselecteerdeIds.has(id));

    return (
      <section
        key={c.sleutel}
        className={`mail-groep-lezer-cluster${gesloten ? ' is-gesloten' : ''}${c.ongelezenAantal > 0 ? ' is-ongelezen' : ''}`}
        data-mail-groep-lezer-cluster={c.sleutel}
      >
        <div
          className="mail-groep-lezer-cluster-kop"
          role="button"
          tabIndex={0}
          aria-expanded={!gesloten}
          onClick={(e) => {
            if ((e.target as HTMLElement).closest('button')) return;
            toggleCluster();
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              toggleCluster();
            }
          }}
        >
          <span className="mail-groep-lezer-cluster-titel">
            {clIds.length > 0 && (
              <button
                type="button"
                role="checkbox"
                aria-checked={clDeelsSel ? 'mixed' : clAlleSel}
                aria-label={`${t('Обрати всі листи в розділі', 'Alle berichten in sectie selecteren')}: ${c.titel}`}
                className={`mail-groep-lezer-cluster-check${clAlleSel ? ' is-selected' : clDeelsSel ? ' is-partial' : ''}`}
                onClick={(e) => {
                  e.stopPropagation();
                  setGeselecteerdeIds((prev) => {
                    const next = new Set(prev);
                    if (clAlleSel) clIds.forEach((id) => next.delete(id));
                    else clIds.forEach((id) => next.add(id));
                    return next;
                  });
                }}
              >
                {(clAlleSel || clDeelsSel) && (
                  clDeelsSel ? <Minus size={12} aria-hidden="true" /> : <Check size={12} aria-hidden="true" />
                )}
              </button>
            )}
            {gesloten ? <ChevronRight size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />}
            {targetSub && (
              <GroepIcoonWeergave
                icoon={targetSub.icoon}
                kleur={targetSub.kleur}
                eigenLogos={eigenLogos}
                maat={15}
                taal={taal}
              />
            )}
            <strong>{c.titel}</strong>
            <em className="mail-groep-teller">{c.berichten.length}</em>
            {c.ongelezenAantal > 0 && (
              <span className="mail-bundel-ongelezen">{c.ongelezenAantal} {t('нов.', 'nieuw')}</span>
            )}
            {c.subtitel && <small className="mail-groep-lezer-cluster-sub">{c.subtitel}</small>}
          </span>

          <div className="mail-groep-lezer-cluster-acties">
            {targetSub && (
              <button
                type="button"
                className="mail-wv-mini-pil"
                onClick={(e) => {
                  e.stopPropagation();
                  onUpdateStaat({ subgroepId: targetSub.id });
                }}
              >
                <span>{t('Фокус', 'Focus')}</span>
              </button>
            )}
            {(() => {
              const doelSectieInMandje = targetSub
                ? antwoordMandje.groepIds.includes(targetSub.id)
                : (c.berichten.length > 0 && c.berichten.every((b) => mandjeBerichtSet.has(b.id)));
              return (
                <MailGroepAntwoordMenuKnop
                  taal={taal}
                  weergave="pil"
                  icoonMaat={11}
                  knopTekst={t('Відповісти', 'Antwoord')}
                  knopTitel={
                    targetSub
                      ? t(`Дії для підгрупи «${targetSub.naam}»`, `Acties voor subgroep ‘${targetSub.naam}’`)
                      : t('Дії для розділу', 'Sectie-acties')
                  }
                  menuTitel={c.titel}
                  className="mail-wv-mini-pil mail-cluster-antwoord-knop"
                  actiefInMandje={doelSectieInMandje}
                  dataAttributen={{ 'data-mail-cluster-antwoord-menu': targetSub?.id || c.sleutel }}
                  opties={[
                    ...(targetSub
                      ? [
                          {
                            id: 'antwoord-subgroep',
                            label: t(`Відповісти підгрупі «${targetSub.naam}»`, `Subgroep ‘${targetSub.naam}’ beantwoorden`),
                            icoon: 'antwoord-subgroep' as const,
                            opKlik: () =>
                              setAntwoordSignaal((s) => ({
                                n: s.n + 1,
                                doel: 'subgroep',
                                subgroepId: targetSub.id,
                                bericht: c.berichten[0] || null,
                              })),
                          },
                          {
                            id: 'antwoord-groep',
                            label: t(`Відповісти всій групі «${groep.naam}»`, `Hele groep ‘${groep.naam}’ beantwoorden`),
                            icoon: 'antwoord-groep' as const,
                            opKlik: () =>
                              setAntwoordSignaal((s) => ({
                                n: s.n + 1,
                                doel: 'groep',
                                bericht: c.berichten[0] || null,
                              })),
                          },
                        ]
                      : [
                          {
                            id: 'antwoord-groep',
                            label: t('Відповісти учасникам розділу', 'Deelnemers van sectie beantwoorden'),
                            icoon: 'antwoord-groep' as const,
                            opKlik: () =>
                              setAntwoordSignaal((s) => ({
                                n: s.n + 1,
                                doel: 'groep',
                                bericht: c.berichten[0] || null,
                              })),
                          },
                        ]),
                    ...(targetSub
                      ? [
                          {
                            id: 'doorsturen-groep',
                            label: t(`Написати / переслати в підгрупу «${targetSub.naam}»`, `Schrijven naar subgroep ‘${targetSub.naam}’`),
                            icoon: 'doorsturen-groep' as const,
                            scheiderErvoor: true,
                            opKlik: () =>
                              openOpstelVoorGroep({
                                groepId: targetSub.id,
                                groepNaam: targetSub.naam,
                                onderwerpen: c.berichten.map((x) => x.onderwerp).filter(Boolean),
                                taal,
                              }),
                          },
                        ]
                      : []),
                    {
                      id: 'doorsturen-sectie',
                      label: t('Переслати весь розділ (підбірку)…', 'Hele sectie doorsturen…'),
                      icoon: 'doorsturen-sectie',
                      scheiderErvoor: !targetSub,
                      opKlik: () =>
                        openOpstelDoorsturenSectie({
                          titel: `${groep.naam} · ${c.titel}`,
                          berichten: c.berichten,
                          taal,
                        }),
                    },
                    {
                      id: 'mandje-sectie',
                      label: doelSectieInMandje
                        ? t('Прибрати розділ із відповіді (✓)', 'Sectie verwijderen uit selectie (✓)')
                        : t('Додати весь розділ до відповіді (+↩)', 'Hele sectie aan antwoord toevoegen (+↩)'),
                      icoon: 'mandje',
                      actief: doelSectieInMandje,
                      scheiderErvoor: true,
                      opKlik: () => {
                        if (targetSub) mailGroepenWerkruimteBeheer.wisselGroepInMandje(targetSub.id);
                        else mailGroepenWerkruimteBeheer.wisselBerichtenInMandje(c.berichten.map((b) => b.id));
                      },
                    },
                  ]}
                />
              );
            })()}
            <button
              type="button"
              className="mail-wv-mini-pil mail-cluster-open-venster"
              title={t('Винести цей розділ у мінівікно', 'Deze sectie in een zwevend venster openen')}
              onClick={(e) => {
                e.stopPropagation();
                if (targetSub) {
                  opOpenGroepVensterEnMinimaliseerLezer(targetSub.id);
                } else {
                  opOpenClusterInVenster({
                    titel: c.titel,
                    berichten: c.berichten,
                    bronGroep: groep,
                  });
                }
              }}
            >
              <AppWindow size={12} aria-hidden="true" />
              <span>{t('У вікно', 'Venster')}</span>
            </button>
          </div>
        </div>

        {!gesloten && (
          <div className="mail-groep-lezer-cluster-lijst">
            {enkeleSelectCluster === c.sleutel &&
              renderContextueleSelectieBalk(c.berichten, c.subgroep || null)}
            {c.berichten.length > 0 ? (
              c.berichten.map((b) => renderBerichtKaart(b, targetSub || groep))
            ) : (
              <p className="mail-subgroep-leeg">{t('У цьому розділі поки немає листів.', 'Geen berichten in dit onderdeel.')}</p>
            )}
          </div>
        )}
      </section>
    );
  };

  return (
    <>
      <header className="mail-groep-lezer-header" style={{ '--groep-kleur': kleur } as CSSProperties}>
        <button
          type="button"
          className="mail-groep-lezer-kop-knop mail-reader-back"
          aria-label={t('Назад до списку', 'Terug naar lijst')}
          data-tooltip={t('Назад до списку', 'Terug naar lijst')}
          onClick={opSluit}
        >
          <ChevronLeft size={16} aria-hidden="true" />
        </button>

        <div className="mail-groep-lezer-kop-identiteit">
          {ouderGroep && (
            <button
              type="button"
              className="mail-groep-lezer-ouder-crumb"
              onClick={() => onUpdateStaat({ groepId: ouderGroep.id, subgroepId: '' })}
            >
              <GroepIcoonWeergave icoon={ouderGroep.icoon} kleur={ouderGroep.kleur} eigenLogos={eigenLogos} maat={13} taal={taal} />
              <span>{ouderGroep.naam}</span>
              <span>/</span>
            </button>
          )}
          <span className="mail-groep-lezer-kop-titel">
            <GroepIcoonWeergave icoon={groep.icoon} kleur={kleur} eigenLogos={eigenLogos} maat={18} taal={taal} />
            <h2 id="google-mail-subject">{groep.naam}</h2>
            <span className="mail-groep-teller">{zichtbareBerichten.length}</span>
          </span>
        </div>

        <div className="mail-groep-lezer-kop-acties">
          {geselecteerdeIds.size > 0 && (
            <span className="mail-groep-lezer-selectie-pil">
              <span>{t('Обрано', 'Gekozen')}: {geselecteerdeIds.size}</span>
              <button
                type="button"
                aria-label={t('Зняти вибір', 'Selectie wissen')}
                onClick={() => setGeselecteerdeIds(new Set())}
              >
                <X size={11} aria-hidden="true" />
              </button>
            </span>
          )}

          <div className="mail-groep-lezer-post-acties" role="group" aria-label={t('Дії з листами групи', 'Berichtacties voor groep')}>
            <button
              type="button"
              className="mail-groep-lezer-kop-knop is-post-actie"
              data-groep-lezer-actie="archive"
              {...mailActieKenmerken('archive')}
              disabled={actieBezig || !actieveActieDoelIds.length}
              title={t('Архівувати', 'Archiveren')}
              aria-label={t('Архівувати', 'Archiveren')}
              onClick={() => void voerActieUit(actieveActieDoelIds, 'archive')}
            >
              <Archive size={15} aria-hidden="true" />
            </button>

            <button
              type="button"
              className="mail-groep-lezer-kop-knop is-post-actie"
              data-groep-lezer-actie="read-toggle"
              {...mailActieKenmerken('read', doelHeeftOngelezen ? 'gelezen' : 'ongelezen')}
              disabled={actieBezig || !actieveActieDoelIds.length}
              title={doelHeeftOngelezen ? t('Позначити прочитаним', 'Als gelezen markeren') : t('Позначити непрочитаним', 'Als ongelezen markeren')}
              aria-label={doelHeeftOngelezen ? t('Позначити прочитаним', 'Als gelezen markeren') : t('Позначити непрочитаним', 'Als ongelezen markeren')}
              onClick={() => void voerActieUit(actieveActieDoelIds, doelHeeftOngelezen ? 'read' : 'unread')}
            >
              {doelHeeftOngelezen ? <MailOpen size={15} aria-hidden="true" /> : <Mail size={15} aria-hidden="true" />}
            </button>

            <button
              type="button"
              className={`mail-groep-lezer-kop-knop is-post-actie${doelAlleMetSter ? ' is-actief-ster' : ''}`}
              data-groep-lezer-actie="star-toggle"
              {...mailActieKenmerken('star', doelAlleMetSter ? 'uit' : 'aan')}
              disabled={actieBezig || !actieveActieDoelIds.length}
              aria-pressed={doelAlleMetSter}
              title={doelAlleMetSter ? t('Зняти зірочку', 'Ster verwijderen') : t('Додати зірочку', 'Met ster markeren')}
              aria-label={doelAlleMetSter ? t('Зняти зірочку', 'Ster verwijderen') : t('Додати зірочку', 'Met ster markeren')}
              onClick={() => void voerActieUit(actieveActieDoelIds, doelAlleMetSter ? 'unstar' : 'star')}
            >
              <Star size={15} fill={doelAlleMetSter ? 'currentColor' : 'none'} aria-hidden="true" />
            </button>

            <button
              type="button"
              className={`mail-groep-lezer-kop-knop is-post-actie${doelAlleBelangrijk ? ' is-actief-belangrijk' : ''}`}
              data-groep-lezer-actie="important-toggle"
              {...mailActieKenmerken('attention', doelAlleBelangrijk ? 'gewoon' : 'belangrijk')}
              disabled={actieBezig || !actieveActieDoelIds.length}
              aria-pressed={doelAlleBelangrijk}
              title={doelAlleBelangrijk ? t('Зняти позначку важливого', 'Niet belangrijk') : t('Позначити важливим', 'Belangrijk markeren')}
              aria-label={doelAlleBelangrijk ? t('Зняти позначку важливого', 'Niet belangrijk') : t('Позначити важливим', 'Belangrijk markeren')}
              onClick={() => void voerActieUit(actieveActieDoelIds, doelAlleBelangrijk ? 'unimportant' : 'important')}
            >
              <Bookmark size={15} fill={doelAlleBelangrijk ? 'currentColor' : 'none'} aria-hidden="true" />
            </button>

            <button
              type="button"
              className="mail-groep-lezer-kop-knop is-post-actie is-gevaar"
              data-groep-lezer-actie="trash"
              {...mailActieKenmerken('trash')}
              disabled={actieBezig || !actieveActieDoelIds.length}
              title={t('До кошика', 'Naar prullenbak')}
              aria-label={t('До кошика', 'Naar prullenbak')}
              onClick={() => void voerActieUit(actieveActieDoelIds, 'trash')}
            >
              <Trash2 size={15} aria-hidden="true" />
            </button>
          </div>

          {(() => {
            const subActiefInMandje = actieveSubgroepObj
              ? antwoordMandje.groepIds.includes(actieveSubgroepObj.id)
              : false;
            const knopActiefInMandje = actieveSubgroepObj ? subActiefInMandje : inMandje;
            const actieveDoelGroep = actieveSubgroepObj || groep;
            return (
              <MailGroepAntwoordMenuKnop
                taal={taal}
                weergave="pil"
                icoonMaat={13}
                knopTekst={
                  actieveSubgroepObj
                    ? t('Відповісти підгрупі', 'Subgroep beantwoorden')
                    : t('Відповісти групі', 'Groep beantwoorden')
                }
                knopTitel={t('Відповісти, переслати або додати до відповіді', 'Beantwoorden, doorsturen of toevoegen')}
                menuTitel={actieveDoelGroep.naam}
                className="mail-groep-actie-primair is-compact mail-groep-lezer-antwoord-knop"
                actiefInMandje={knopActiefInMandje}
                dataAttributen={{ 'data-mail-lezer-antwoord-groep': actieveDoelGroep.id }}
                opties={actieveSubgroepObj
                  ? [
                      {
                        id: 'antwoord-subgroep',
                        label: t(`Відповісти підгрупі «${actieveSubgroepObj.naam}»`, `Subgroep ‘${actieveSubgroepObj.naam}’ beantwoorden`),
                        sublabel: t('У нижній панелі', 'In onderste paneel'),
                        icoon: 'antwoord-subgroep',
                        opKlik: () =>
                          setAntwoordSignaal((s) => ({
                            n: s.n + 1,
                            doel: 'subgroep',
                            subgroepId: actieveSubgroepObj.id,
                          })),
                      },
                      {
                        id: 'antwoord-groep',
                        label: t(`Відповісти всій групі «${groep.naam}»`, `Hele groep ‘${groep.naam}’ beantwoorden`),
                        icoon: 'antwoord-groep',
                        opKlik: () =>
                          setAntwoordSignaal((s) => ({
                            n: s.n + 1,
                            doel: 'groep',
                          })),
                      },
                      {
                        id: 'componist',
                        label: t('Розширений редактор відповіді…', 'Gecombineerde groepsbewerker…'),
                        icoon: 'componist',
                        opKlik: () => opAntwoordGroep(actieveSubgroepObj.id),
                      },
                      {
                        id: 'doorsturen-groep',
                        label: t(`Написати / переслати в підгрупу «${actieveSubgroepObj.naam}»`, `Schrijven / doorsturen naar ‘${actieveSubgroepObj.naam}’`),
                        icoon: 'doorsturen-groep',
                        scheiderErvoor: true,
                        opKlik: () =>
                          openOpstelVoorGroep({
                            groepId: actieveSubgroepObj.id,
                            groepNaam: actieveSubgroepObj.naam,
                            onderwerpen: bereikBerichten.map((b) => b.onderwerp).filter(Boolean),
                            taal,
                          }),
                      },
                      {
                        id: 'doorsturen-sectie',
                        label: t('Переслати весь розділ (підбірку)…', 'Hele sectie doorsturen…'),
                        icoon: 'doorsturen-sectie',
                        opKlik: () =>
                          openOpstelDoorsturenSectie({
                            titel: `${groep.naam} · ${actieveSubgroepObj.naam}`,
                            berichten: bereikBerichten,
                            taal,
                          }),
                      },
                      {
                        id: 'mandje-sectie',
                        label: subActiefInMandje
                          ? t(`Прибрати підгрупу «${actieveSubgroepObj.naam}» із відповіді (✓)`, `Subgroep uit selectie halen (✓)`)
                          : t(`Додати підгрупу «${actieveSubgroepObj.naam}» до відповіді (+↩)`, `Subgroep aan antwoord toevoegen (+↩)`),
                        icoon: 'mandje',
                        actief: subActiefInMandje,
                        scheiderErvoor: true,
                        opKlik: () => mailGroepenWerkruimteBeheer.wisselGroepInMandje(actieveSubgroepObj.id),
                      },
                      {
                        id: 'mandje',
                        label: inMandje
                          ? t(`Прибрати групу «${groep.naam}» із відповіді (✓)`, `Groep uit selectie halen (✓)`)
                          : t(`Додати групу «${groep.naam}» до відповіді (+↩)`, `Groep aan antwoord toevoegen (+↩)`),
                        icoon: 'mandje',
                        actief: inMandje,
                        opKlik: () => mailGroepenWerkruimteBeheer.wisselGroepInMandje(groep.id),
                      },
                    ]
                  : [
                      {
                        id: 'antwoord-groep',
                        label: t('Відповісти цій групі', 'Deze groep beantwoorden'),
                        sublabel: t('У нижній панелі', 'In onderste paneel'),
                        icoon: 'antwoord-groep',
                        opKlik: () =>
                          setAntwoordSignaal((s) => ({
                            n: s.n + 1,
                            doel: 'groep',
                          })),
                      },
                      {
                        id: 'componist',
                        label: t('Розширений редактор відповіді…', 'Gecombineerde groepsbewerker…'),
                        icoon: 'componist',
                        opKlik: () => opAntwoordGroep(groep.id),
                      },
                      {
                        id: 'doorsturen-groep',
                        label: t('Написати / переслати в цю групу', 'Schrijven / doorsturen naar deze groep'),
                        icoon: 'doorsturen-groep',
                        scheiderErvoor: true,
                        opKlik: () =>
                          openOpstelVoorGroep({
                            groepId: groep.id,
                            groepNaam: groep.naam,
                            onderwerpen: bereikBerichten.map((b) => b.onderwerp).filter(Boolean),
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
                            berichten: bereikBerichten,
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
                        opKlik: () => mailGroepenWerkruimteBeheer.wisselGroepInMandje(groep.id),
                      },
                    ]}
              />
            );
          })()}

          <button
            type="button"
            className="mail-groep-lezer-kop-knop mail-groep-lezer-instel-knop"
            title={t('Налаштування групи', 'Groepsinstellingen')}
            aria-label={t('Налаштування групи', 'Groepsinstellingen')}
            onClick={() => opOpenInstellingen(groep)}
          >
            <Settings2 size={15} aria-hidden="true" />
          </button>

          <div className="mail-groep-lezer-venster-sturing">
            {(!lv || lv.kanZweven) && (
              <button
                type="button"
                className="mail-groep-lezer-kop-knop mail-reader-venster mail-groep-lezer-naar-venster"
                data-mail-groep-lezer-naar-venster="1"
                title={t('Зменшити вікно читача', 'Leesvenster verkleinen')}
                aria-label={t('Зменшити вікно читача', 'Leesvenster verkleinen')}
                onClick={() =>
                  opOpenGroepVensterEnMinimaliseerLezer(
                    staat.subgroepId && staat.subgroepId !== '__zonder__' ? staat.subgroepId : groep.id,
                  )
                }
              >
                <PictureInPicture2 size={15} aria-hidden="true" />
              </button>
            )}

            <button
              type="button"
              className="mail-groep-lezer-kop-knop mail-reader-minimize mail-groep-lezer-min"
              title={t('Згорнути в док', 'Minimaliseren naar dok')}
              aria-label={t('Згорнути в док', 'Minimaliseren naar dok')}
              onClick={opMinimaliseer}
            >
              <Minus size={15} aria-hidden="true" />
            </button>

            <button
              type="button"
              className="mail-groep-lezer-kop-knop mail-reader-close mail-groep-lezer-sluit"
              title={t('Закрити', 'Sluiten')}
              aria-label={t('Закрити', 'Sluiten')}
              onClick={opSluit}
            >
              <X size={15} aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      <section className="mail-groep-lezer-inhoud" data-mail-groep-lezer={groep.id} style={lezerDichtheidVars}>
        <div className="mail-groep-lezer-werkbalk" data-mail-groep-lezer-werkbalk="1">
          <MailGroepSubgroepKiezer
            taal={taal}
            actieveSubgroepId={staat.subgroepId}
            totaalAantal={bereikBerichten.length}
            zonderSubAantal={zonderSubAantal}
            subgroepen={directeSubgroepen.map((sg) => ({
              groep: sg,
              aantal: bereikBerichten.filter((b) => subIdsMap.get(sg.id)?.has(b.id)).length,
            }))}
            eigenLogos={eigenLogos}
            bereikOpties={
              mapBerichtIds && inMapAantal > 0 && inMapAantal !== basisAlleBerichten.length
                ? {
                    actief: staat.bereik,
                    mapLabel: mapNaam || t('Ця тека', 'Deze map'),
                    mapAantal: inMapAantal,
                    alleAantal: basisAlleBerichten.length,
                    opKies: (b) => onUpdateStaat({ bereik: b }),
                  }
                : undefined
            }
            opKiesSubgroep={(id) => onUpdateStaat({ subgroepId: id })}
            opOpenSubgroepInVenster={(sgId) => opOpenGroepVensterEnMinimaliseerLezer(sgId)}
            opNieuweSubgroep={() => opNieuweSubgroep(groep.id)}
            dataAttributen={{ 'data-mail-lezer-subgroep-knop': groep.id }}
          />

          <MailGroepSorteerKiezer
            taal={taal}
            modi={SORTEER_MODI.map((m) => ({
              id: m.id,
              label: nl ? m.nl : m.uk,
              hideIf: m.hideIf,
            }))}
            actieveModus={actiefSorteerKnop}
            opKiesModus={(id) =>
              onUpdateStaat({
                sorteerModus: id as GroepInhoudSorteerModus,
                focusOnderwerpKern: '',
              })
            }
            richting={staat.sorteerRichting}
            opKiesRichting={(r) => onUpdateStaat({ sorteerRichting: r })}
            extraToggles={
              actiefSorteerKnop === 'onderwerp_datum'
                ? [
                    {
                      id: 'onderwerp-az',
                      label:
                        staat.onderwerpVolgorde === 'az'
                          ? t('Теми за алфавітом (А→Я)', 'Onderwerpen A→Z')
                          : t('Сортувати теми А→Я', 'Onderwerpen A→Z sorteren'),
                      actief: staat.onderwerpVolgorde === 'az',
                      opWissel: () =>
                        onUpdateStaat({
                          onderwerpVolgorde: staat.onderwerpVolgorde === 'datum' ? 'az' : 'datum',
                        }),
                    },
                  ]
                : undefined
            }
            dataAttributen={{ 'data-mail-lezer-sorteer-knop': groep.id }}
          />

          <label className="mail-werk-venster-zoek mail-groep-lezer-zoek">
            <Search size={12} aria-hidden="true" />
            <input
              type="search"
              value={zoekTekst}
              onChange={(e) => setZoekTekst(e.target.value)}
              placeholder={t('Пошук у групі…', 'Zoeken in groep…')}
              aria-label={t('Пошук у групі', 'Zoeken in groep')}
            />
            {zoekTekst && (
              <button
                type="button"
                className="mail-werk-venster-zoek-wis"
                aria-label={t('Очистити пошук', 'Zoekopdracht wissen')}
                onClick={() => setZoekTekst('')}
              >
                <X size={11} aria-hidden="true" />
              </button>
            )}
          </label>

          {zichtbareBerichten.length > 0 && (
            <button
              type="button"
              className="mail-wv-icoon-actie mail-groep-lezer-vouw-knop"
              data-mail-lezer-vouw-alles="1"
              title={
                allesIngeklapt
                  ? t('Розгорнути всі листи та розділи', 'Alle berichten en secties uitklappen')
                  : t('Згорнути всі листи та розділи', 'Alle berichten en secties inklappen')
              }
              aria-label={
                allesIngeklapt
                  ? t('Розгорнути всі листи', 'Alle berichten uitklappen')
                  : t('Згорнути всі листи', 'Alle berichten inklappen')
              }
              onClick={wisselAlleInklappen}
            >
              {allesIngeklapt ? (
                <ChevronsUpDown size={14} aria-hidden="true" />
              ) : (
                <ChevronsDownUp size={14} aria-hidden="true" />
              )}
            </button>
          )}
        </div>

        {geselecteerdeLijst.length > 0 &&
          !enkeleSelectCluster &&
          renderContextueleSelectieBalk(zichtbareLijstVoorSelect, actieveSubgroepObj || null)}

        <div className="mail-groep-lezer-clusters">
          {clusters.length > 0 && zichtbareBerichten.length > 0 ? (
            clusters.map(renderCluster)
          ) : (
            <div className="mail-gv-leeg">
              <Mail size={18} aria-hidden="true" />
              <span>
                {t(
                  'За поточним фільтром у цій групі листів не знайдено.',
                  'Geen berichten gevonden voor dit filter in deze groep.',
                )}
              </span>
            </div>
          )}
        </div>
      </section>

      <MailGroepOnderAntwoordBalk
        taal={taal}
        groep={groep}
        actieveSubgroep={actieveSubgroepObj}
        alleGroepen={groepen}
        kanalen={kanalen}
        bronBerichten={berichtLijstMetStatus}
        lidmaatschapPerGroep={lidmaatschapPerGroep}
        geselecteerdeBerichtIds={actieveActieDoelIds}
        openSignaal={antwoordSignaal}
        variant="lezer"
        vensterId={staat.groepId}
        opOpenVolledigPaneel={opAntwoordGroep}
        opVerzonden={() => mailGroepenWerkruimteBeheer.vraagHerlaad()}
        opHerverbindKanaal={opHerverbindKanaal}
      />
    </>
  );
}
