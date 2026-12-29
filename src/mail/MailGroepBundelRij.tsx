// Картка згрупованого блоку листів у списках тек (Вхідні, Надіслані, Архів, Із зірочкою, Мітки тощо) (MAILGROEP-002).
// Використовує рідний ритм .google-mail-row без порушення верстки, показує теми групи, поповер підгруп/тем на галочці ▾,
// агреговані вкладення та кнопки відкриття в рідному читачі (⤢) і спливаючому вікні (↗).
import {
  lazy,
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { createPortal } from 'react-dom';
import {
  AppWindow,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Copy,
  FolderOutput,
  GripVertical,
  Layers,
  MailPlus,
  Maximize2,
  Minus,
  Paperclip,
  Reply,
  Send,
  Settings2,
  Star,
} from 'lucide-react';
import MailRowQuickActions, { useSnelleActiesPlek } from '../MailRijSnelleActies';
import {
  defaultMailRowQuickActionsPreference,
  type MailRowQuickActionProfile,
} from '../MailSnelleInstellingen';
import Merk from '../merk/Merk';
import MailGroepAntwoordMenuKnop, {
  openOpstelDoorsturenSectie,
  openOpstelVoorGroep,
} from './MailGroepAntwoordMenuKnop';
import { mailActieIcoon } from './MailActieKnop';
import { MailSlimmeDatum } from './mail-slimme-datum';
import { normaliseerOnderwerpKern } from '../../shared/mail-groepering';
import type { MailAttachment, MailAttachmentPreview } from '../MailBijlageVoorbeeld';
import type { MailDensityProfile } from '../mail-dichtheid-profiel';
import MailKanaalKenteken from './MailKanaalKenteken';
import { MailGroepContextMenu, type ContextMenuStaat } from './mail-groep-contextmenu';
import { GroepIcoonWeergave } from './mail-groep-icoon-catalogus';
import type { GroepInhoudSorteerModus } from './mail-groep-lezer-clusters';
import type { MailMapGroepBundel, MapMessageLike } from './mail-map-groep-bundels';
import {
  leesMailSleepGegevens,
  mailGroepenWerkruimteBeheer,
  markeerAvatarGreep,
  schrijfSysteemKlembord,
  startAvatarHoldSleep,
  useMailGroepenWerkruimte,
  zetMailSleepGegevens,
  type MailSleepPayload,
} from './mail-groepen-werkruimte-staat';

const MailAttachmentStrip = lazy(() =>
  import('../MailBijlageVoorbeeld').then((m) => ({ default: m.MailAttachmentStrip })),
);

export type GroepLezerOpenOpties = {
  subgroepId?: string;
  sorteerModus?: GroepInhoudSorteerModus;
  focusOnderwerpKern?: string;
};

type Props<M extends MapMessageLike> = {
  taal: 'uk' | 'nl';
  bundel: MailMapGroepBundel<M>;
  density: 'minimum' | 'normal' | 'detailed' | 'bulky';
  profile: MailDensityProfile;
  dateText: string;
  attachmentsByMessage: Readonly<Record<string, MailAttachment[]>>;
  attachmentLoadingKey: string;
  attachmentCacheScope: (accountId: string) => string;
  attachmentCacheVersion: number;
  defaultAccountId: string;
  alleGeselecteerd: boolean;
  deelsGeselecteerd: boolean;
  opWisselSelectie: () => void;
  opOpenGroepLezer: (groepId: string, opties?: GroepLezerOpenOpties) => void;
  opOpenGroepVenster: (groepId: string) => void;
  opOpenBericht: (berichtId: string, accountId: string, threadId: string) => void;
  opOpenAttachment: (messageId: string, item: MailAttachment, items: MailAttachment[], accountId: string) => void;
  opAttachmentHoverPreview?: (
    messageId: string,
    item: MailAttachment,
    accountId: string,
  ) => Promise<MailAttachmentPreview | null>;
  opAntwoordGroep: (groepId: string) => void;
  opOpenInstellingen: (groepId: string) => void;
  opHerverbindKanaal?: (kanaalSleutel: string, email?: string, aanbieder?: string) => void;
  opDropOpGroep?: (doelGroepId: string, payload: MailSleepPayload) => void;
  quickActions?: MailRowQuickActionProfile;
  busy?: boolean;
  snoozedUntil?: number;
  opGroepActie?: (groepId: string, action: 'archive' | 'trash' | 'read' | 'unread') => void;
  opGroepUitstel?: (groepId: string, until: number) => void;
  opGroepAnnuleerUitstel?: (groepId: string) => void;
  opGroepSter?: (groepId: string, naarSter: boolean) => void;
  opGroepVoorbeeld?: (groepId: string) => void;
};

function korteNaam(raw: string): string {
  const s = String(raw || '').trim();
  if (!s) return '—';
  if (s.includes('<')) {
    const n = s.slice(0, s.indexOf('<')).replace(/^"|"$/g, '').trim();
    if (n) return n;
  }
  return s;
}

function formaatKorteDatum(ts: number, nl: boolean): string {
  if (!ts || !Number.isFinite(ts)) return '';
  try {
    return new Intl.DateTimeFormat(nl ? 'nl-BE' : 'uk-UA', {
      day: '2-digit',
      month: 'short',
    }).format(new Date(ts));
  } catch {
    return '';
  }
}

export default function MailGroepBundelRij<M extends MapMessageLike>({
  taal,
  bundel,
  density,
  profile,
  dateText,
  attachmentsByMessage,
  attachmentLoadingKey,
  attachmentCacheScope,
  attachmentCacheVersion,
  defaultAccountId: _defaultAccountId,
  alleGeselecteerd,
  deelsGeselecteerd,
  opWisselSelectie,
  opOpenGroepLezer,
  opOpenGroepVenster,
  opOpenAttachment,
  opAttachmentHoverPreview,
  opAntwoordGroep,
  opOpenInstellingen,
  opHerverbindKanaal,
  opDropOpGroep,
  quickActions,
  busy = false,
  snoozedUntil = 0,
  opGroepActie,
  opGroepUitstel,
  opGroepAnnuleerUitstel,
  opGroepSter,
  opGroepVoorbeeld,
}: Props<M>) {
  const nl = taal === 'nl';
  const t = (uk: string, n: string) => (nl ? n : uk);
  const { eigenLogos, antwoordMandje } = useMailGroepenWerkruimte();
  const groep = bundel.groep;
  const isUnread = bundel.ongelezenAantal > 0;
  const inMandje = antwoordMandje.groepIds.includes(groep.id);
  const [sleepOver, setSleepOver] = useState(false);
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [popoverPos, setPopoverPos] = useState<{ top: number; left: number; width: number }>({
    top: 80,
    left: 24,
    width: 390,
  });
  const [ctxMenu, setCtxMenu] = useState<ContextMenuStaat | null>(null);
  const [bijlagenOpenOverride, setBijlagenOpenOverride] = useState<boolean | null>(null);
  const [alleBijlagenOpen, setAlleBijlagenOpen] = useState(false);
  useEffect(() => {
    setBijlagenOpenOverride(null);
    setAlleBijlagenOpen(false);
  }, [profile.attachmentPresentation, groep.id]);
  const bundelRijRef = useRef<HTMLElement | null>(null);
  const chevronRef = useRef<HTMLButtonElement | null>(null);
  const starred = bundel.sterAantal > 0;
  const groepKanSnelleActies = Boolean(opGroepActie && bundel.mapMessageRefs.length > 0);
  useSnelleActiesPlek(bundelRijRef, ['.mail-bundel-rechts', '.mail-bundel-boven'], [
    density,
    profile.subjectSnippetLayout,
    groep.id,
    isUnread,
    starred,
    snoozedUntil,
    bundel.subgroepenInMap.length,
  ]);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const hoverTimerRef = useRef<number | null>(null);
  const closeTimerRef = useRef<number | null>(null);

  const annuleerTimers = () => {
    if (hoverTimerRef.current !== null) {
      window.clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  useEffect(() => () => annuleerTimers(), []);

  const plaatsPopover = () => {
    const btn = chevronRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 800;
    const width = Math.min(430, Math.max(280, vw - 24));
    const maxH = Math.min(420, vh - 32);
    const below = vh - rect.bottom - 14;
    const top =
      below >= Math.min(260, maxH) || rect.top < 240
        ? Math.min(vh - 24, rect.bottom + 8)
        : Math.max(12, rect.top - Math.min(340, rect.top - 16) - 8);
    const left = Math.max(12, Math.min(vw - width - 12, rect.left - 32));
    setPopoverPos({ top, left, width });
  };

  useEffect(() => {
    if (!popoverOpen) return;
    plaatsPopover();
    const onOutside = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (chevronRef.current?.contains(target) || popoverRef.current?.contains(target)) return;
      setPopoverOpen(false);
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setPopoverOpen(false);
      }
    };
    const onScroll = (e: Event) => {
      if (popoverRef.current && e.target instanceof Node && popoverRef.current.contains(e.target)) return;
      plaatsPopover();
    };
    document.addEventListener('pointerdown', onOutside, true);
    document.addEventListener('keydown', onEsc, true);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', plaatsPopover);

  return () => {
      document.removeEventListener('pointerdown', onOutside, true);
      document.removeEventListener('keydown', onEsc, true);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', plaatsPopover);
    };
  }, [popoverOpen]);

  const sleepPayload: MailSleepPayload = {
    soort: 'hele-groep',
    berichtIds: bundel.mapBerichten.map((b) => b.id),
    onderwerpen: [groep.naam],
    bronGroepId: groep.id,
    bronGroepNaam: groep.naam,
  };

  const eenRegelModus =
    density === 'minimum' || (density === 'detailed' && profile.subjectSnippetLayout === 'inline');
  const zichtbareTemas = bundel.uniekeOnderwerpen.slice(0, 5);
  const restTemas = Math.max(0, bundel.uniekeOnderwerpen.length - zichtbareTemas.length);
  const temaTekst = zichtbareTemas.length
    ? `${t('Теми', 'Onderwerpen')} (${bundel.uniekeOnderwerpen.length}): ${zichtbareTemas
        .map((s) => `«${s}»`)
        .join(' · ')}${restTemas > 0 ? ` (+${restTemas})` : ''}`
    : t(`Група «${groep.naam}»`, `Groep ‘${groep.naam}’`);

  const deelnemersKort = bundel.deelnemers.slice(0, 5).join(', ') +
    (bundel.deelnemers.length > 5 ? ` +${bundel.deelnemers.length - 5}` : '');

  const kleur = groep.kleur || '#2563eb';
  const eersteBijlageBron = bundel.bijlagen[0];
  const getoondeBijlagen = useMemo(
    () =>
      bundel.bijlagen.map((x) => ({
        ...x.attachment,
        sourceMessageId: x.messageId,
        sourceAccountId: x.accountId,
        sourceCacheScope: attachmentCacheScope(x.accountId),
      })),
    [bundel.bijlagen, attachmentCacheScope],
  );
  const restBijlagen = Math.max(0, bundel.bijlagen.length - 3);
  const speldStandaardOpen = profile.attachmentPresentation !== 'indicator';
  const bundelBijlagenOpen = bijlagenOpenOverride ?? speldStandaardOpen;
  const bundelBijlagenAantal = bundel.bijlagen.length || bundel.bijlageBerichtenAantal;
  const stripPresentatie = profile.attachmentPresentation === 'indicator'
    ? (density === 'normal' || density === 'bulky' ? 'preview' : 'compact')
    : profile.attachmentPresentation;

  const zoekBijlageBron = (item: MailAttachment) =>
    bundel.bijlagen.find(
      (x) =>
        (item.sourceMessageId &&
          x.messageId === item.sourceMessageId &&
          x.attachment.providerAttachmentId === item.providerAttachmentId) ||
        x.attachment.providerAttachmentId === item.providerAttachmentId ||
        x.attachment.filename === item.filename,
    ) || eersteBijlageBron;

  return (
    <>
      <article
        ref={bundelRijRef}
        className={[
          'google-mail-row',
          'mail-row-semantic-order',
          'mail-groep-bundel-rij',
          density === 'minimum' || density === 'detailed' ? 'is-compact' : '',
          isUnread ? 'unread' : 'read',
          alleGeselecteerd ? 'selected' : '',
          deelsGeselecteerd ? 'is-partial' : '',
          bundel.ontkoppeld ? 'mail-rij-ontkoppeld' : '',
          sleepOver ? 'is-sleep-doel' : '',
        ]
          .filter(Boolean)
          .join(' ')}
        style={{ '--groep-kleur': kleur } as CSSProperties}
        data-mail-groep-bundel-id={groep.id}
        data-mail-drop-groep={groep.id}
        data-mail-drop-groep-naam={groep.naam}
        data-read-state={isUnread ? 'unread' : 'read'}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setCtxMenu({
            x: e.clientX,
            y: e.clientY,
            titel: `${groep.naam} (${bundel.mapBerichten.length})`,
            acties: [
              {
                id: 'open-lezer',
                label: t('Відкрити групу в читачі', 'Groep in lezer openen'),
                icoon: <Maximize2 size={14} />,
                opKlik: () => opOpenGroepLezer(groep.id),
              },
              {
                id: 'open-venster',
                label: t('Відкрити в окремому вікні (↗)', 'In zwevend venster openen'),
                icoon: <AppWindow size={14} />,
                opKlik: () => opOpenGroepVenster(groep.id),
              },
              {
                id: 'sort-tema',
                label: t('Переглянути за темами → за датою', 'Bekijken op onderwerp → datum'),
                icoon: <Layers size={14} />,
                scheiderErna: true,
                opKlik: () => opOpenGroepLezer(groep.id, { sorteerModus: 'onderwerp_datum' }),
              },
              {
                id: 'reply',
                label: t('Відповісти групі', 'Groep beantwoorden'),
                icoon: <Send size={14} />,
                opKlik: () => opAntwoordGroep(groep.id),
              },
              {
                id: 'mandje',
                label: inMandje
                  ? t('Прибрати групу з кошика відповіді', 'Uit antwoordselectie halen')
                  : t('Додати групу до відповіді (+↩)', 'Aan antwoord toevoegen (+↩)'),
                icoon: <Reply size={14} />,
                opKlik: () => mailGroepenWerkruimteBeheer.wisselGroepInMandje(groep.id),
              },
              {
                id: 'copy-name',
                label: t('Копіювати назву групи', 'Groepsnaam kopiëren'),
                icoon: <Copy size={14} />,
                opKlik: () => void schrijfSysteemKlembord(groep.naam),
              },
              ...(opGroepVoorbeeld
                ? [
                    {
                      id: 'preview-group',
                      label: t('Перегляд групи', 'Voorbeeld bekijken'),
                      icoon: mailActieIcoon('preview'),
                      opKlik: () => opGroepVoorbeeld(groep.id),
                    },
                  ]
                : []),
              ...(opGroepActie && bundel.mapMessageRefs.length > 0
                ? [
                    {
                      id: 'group-read',
                      label: isUnread
                        ? t('Позначити групу прочитаною', 'Groep als gelezen markeren')
                        : t('Позначити групу непрочитаною', 'Groep als ongelezen markeren'),
                      icoon: mailActieIcoon('read', isUnread ? 'gelezen' : 'ongelezen'),
                      opKlik: () => opGroepActie(groep.id, isUnread ? 'read' : 'unread'),
                    },
                    {
                      id: 'group-archive',
                      label: t('Архівувати всі листи групи', 'Alle berichten in groep archiveren'),
                      icoon: mailActieIcoon('archive'),
                      opKlik: () => opGroepActie(groep.id, 'archive'),
                    },
                    {
                      id: 'group-trash',
                      label: t('До кошика всю групу', 'Hele groep naar prullenbak'),
                      icoon: mailActieIcoon('trash'),
                      scheiderErna: true,
                      opKlik: () => opGroepActie(groep.id, 'trash'),
                    },
                  ]
                : []),
              {
                id: 'settings',
                label: t('Налаштування групи', 'Groepsinstellingen'),
                icoon: <Settings2 size={14} />,
                opKlik: () => opOpenInstellingen(groep.id),
              },
            ],
          });
        }}
        onDragOver={(e) => {
          if (!opDropOpGroep) return;
          e.preventDefault();
          if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
          if (!sleepOver) setSleepOver(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node) && sleepOver) {
            setSleepOver(false);
          }
        }}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setSleepOver(false);
          mailGroepenWerkruimteBeheer.zetActieveSleep(null);
          const payload = leesMailSleepGegevens(e.dataTransfer);
          if (!payload) return;
          if (payload.soort === 'hele-groep' && payload.bronGroepId === groep.id) return;
          opDropOpGroep?.(groep.id, payload);
        }}
        onClick={(e) => {
          const el = e.target as HTMLElement;
          if (
            e.defaultPrevented ||
            el.closest(
              'button,a,input,label,select,textarea,[role=button],[role=checkbox],[role=menu],[role=menuitem],.mail-rij-sleep-greep,.mail-bundel-select-avatar,.mail-attachment,.mail-attachment-preview-card,.mail-kanaal-info-knop,.mail-kanaal-herverbind-knop',
            ) ||
            (getSelection()?.toString() || '').trim().length > 1
          ) {
            return;
          }
          opOpenGroepLezer(groep.id);
        }}
      >
        <button
          type="button"
          className="google-mail-open mail-row-open-hit"
          aria-label={t(`Відкрити групу «${groep.naam}» (${bundel.mapBerichten.length})`, `Groep ‘${groep.naam}’ openen (${bundel.mapBerichten.length})`)}
          onClick={() => {
            if ((getSelection()?.toString() || '').trim().length > 1) return;
            opOpenGroepLezer(groep.id);
          }}
        />

        <div className="mail-bundel-stream">
          <button
            type="button"
            role="checkbox"
            aria-checked={alleGeselecteerd ? true : deelsGeselecteerd ? 'mixed' : false}
            aria-label={t(`Вибрати листи групи «${groep.naam}»`, `Berichten van groep ‘${groep.naam}’ selecteren`)}
            title={(() => {
              const kLijst = bundel.kanalen.map((k) => `${k.aanbieder} (${k.email})`).join(', ');
              const base = t('Натисніть — обрати групу; утримайте або потягніть — перенести', 'Klik: groep selecteren; houd vast of sleep: verplaatsen');
              return kLijst ? `${base} · ${kLijst}` : base;
            })()}
            className={`mail-bundel-select-avatar${alleGeselecteerd ? ' is-selected' : deelsGeselecteerd ? ' is-partial' : ''}`}
            style={{ '--groep-kleur': kleur } as CSSProperties}
            draggable
            data-mail-avatar-greep="1"
            onPointerDown={(e) =>
              startAvatarHoldSleep(e, {
                payload: () => sleepPayload,
                label: groep.naam,
              })
            }
            onDragStart={(e) => {
              markeerAvatarGreep(e.currentTarget, true);
              const rij = e.currentTarget.closest('.google-mail-row');
              if (rij && e.dataTransfer?.setDragImage) e.dataTransfer.setDragImage(rij, 24, 18);
              zetMailSleepGegevens(e.dataTransfer, sleepPayload, e.currentTarget);
            }}
            onDragEnd={(e) => {
              markeerAvatarGreep(e.currentTarget, false);
              mailGroepenWerkruimteBeheer.zetActieveSleep(null);
            }}
            onClick={(e) => {
              e.stopPropagation();
              opWisselSelectie();
            }}
          >
            {alleGeselecteerd ? (
              <Check size={15} aria-hidden="true" />
            ) : deelsGeselecteerd ? (
              <Minus size={15} aria-hidden="true" />
            ) : (
              <GroepIcoonWeergave
                icoon={groep.icoon}
                kleur={kleur}
                eigenLogos={eigenLogos}
                maat={20}
                taal={taal}
              />
            )}
            <span className="mail-avatar-greep-laag" aria-hidden="true">
              <GripVertical size={15} aria-hidden="true" />
            </span>
            {bundel.kanalen.length > 0 && (
              <span
                className={`mail-rij-avatar-merk${bundel.kanalen.some((k) => k.status !== 'verbonden') ? ' is-ontkoppeld' : ''}`}
                aria-hidden="true"
              >
                <Merk
                  merk={bundel.kanalen[0].merk || 'gmail'}
                  naam={bundel.kanalen[0].email || bundel.kanalen[0].aanbieder}
                  maat={13}
                  vorm="rond"
                />
                {bundel.kanalen.length > 1 && (
                  <b className="mail-rij-avatar-merk-meer">+{bundel.kanalen.length - 1}</b>
                )}
              </span>
            )}
          </button>

          <div className="mail-bundel-afzender-kolom">
            <div className="mail-bundel-boven">
              <strong className="mail-bundel-naam">{groep.naam}</strong>

              {eenRegelModus && (
                <span className="mail-bundel-kenteken" style={{ '--groep-kleur': kleur } as CSSProperties}>
                  <Layers size={11} aria-hidden="true" />
                  <span>{bundel.mapBerichten.length}</span>
                </span>
              )}

              {eenRegelModus && bundel.ongelezenAantal > 0 && (
                <span className="mail-bundel-ongelezen" title={t('Непрочитаних у цій теці', 'Ongelezen in deze map')}>
                  {bundel.ongelezenAantal} {t('нов.', 'nieuw')}
                </span>
              )}

              <span className="mail-bundel-scheider" aria-hidden="true">—</span>

              <span className="mail-bundel-onderwerpen-tekst" title={bundel.uniekeOnderwerpen.join(' · ')}>
                {temaTekst}
              </span>

              {eenRegelModus && (
                <button
                  ref={chevronRef}
                  type="button"
                  className={`mail-bundel-onderwerpen-pil${popoverOpen ? ' is-open' : ''}`}
                  data-mail-bundel-popover-knop={groep.id}
                  aria-expanded={popoverOpen}
                  aria-label={t(`Підгрупи та теми групи «${groep.naam}»`, `Subgroepen en onderwerpen van ‘${groep.naam}’`)}
                  title={t('Наведіть або натисніть — теми та підгрупи групи', 'Aanwijzen of klikken voor onderwerpen en subgroepen')}
                  onPointerEnter={(e) => {
                    if (e.pointerType !== 'mouse') return;
                    annuleerTimers();
                    hoverTimerRef.current = window.setTimeout(() => {
                      plaatsPopover();
                      setPopoverOpen(true);
                    }, 130);
                  }}
                  onPointerLeave={(e) => {
                    if (e.pointerType !== 'mouse') return;
                    annuleerTimers();
                    closeTimerRef.current = window.setTimeout(() => setPopoverOpen(false), 240);
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    annuleerTimers();
                    plaatsPopover();
                    setPopoverOpen((v) => !v);
                  }}
                >
                  <ChevronDown size={13} aria-hidden="true" />
                  <span>
                    {bundel.subgroepenInMap.length > 0
                      ? `${bundel.subgroepenInMap.length} ${t('підгр.', 'subgr.')} · ${bundel.uniekeOnderwerpen.length} ${t('тем', 'ond.')}`
                      : `${bundel.uniekeOnderwerpen.length} ${t('тем', 'ond.')}`}
                  </span>
                </button>
              )}
            </div>

            {!eenRegelModus && (
              <div className="mail-bundel-meta-onder">
                <span className="mail-bundel-kenteken" style={{ '--groep-kleur': kleur } as CSSProperties}>
                  <Layers size={11} aria-hidden="true" />
                  <span>{t('Група', 'Groep')} · {bundel.mapBerichten.length}</span>
                  {bundel.subgroepenInMap.length > 0 && (
                    <em> · {bundel.subgroepenInMap.length} {t('підгр.', 'subgr.')}</em>
                  )}
                </span>
                {bundel.ongelezenAantal > 0 && (
                  <span className="mail-bundel-ongelezen" title={t('Непрочитаних у цій теці', 'Ongelezen in deze map')}>
                    {bundel.ongelezenAantal} {t('нов.', 'nieuw')}
                  </span>
                )}
                <button
                  ref={chevronRef}
                  type="button"
                  className={`mail-bundel-onderwerpen-pil${popoverOpen ? ' is-open' : ''}`}
                  data-mail-bundel-popover-knop={groep.id}
                  aria-expanded={popoverOpen}
                  aria-label={t(`Підгрупи та теми групи «${groep.naam}»`, `Subgroepen en onderwerpen van ‘${groep.naam}’`)}
                  title={t('Наведіть або натисніть — теми та підгрупи групи', 'Aanwijzen of klikken voor onderwerpen en subgroepen')}
                  onPointerEnter={(e) => {
                    if (e.pointerType !== 'mouse') return;
                    annuleerTimers();
                    hoverTimerRef.current = window.setTimeout(() => {
                      plaatsPopover();
                      setPopoverOpen(true);
                    }, 130);
                  }}
                  onPointerLeave={(e) => {
                    if (e.pointerType !== 'mouse') return;
                    annuleerTimers();
                    closeTimerRef.current = window.setTimeout(() => setPopoverOpen(false), 240);
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    annuleerTimers();
                    plaatsPopover();
                    setPopoverOpen((v) => !v);
                  }}
                >
                  <ChevronDown size={13} aria-hidden="true" />
                  <span>
                    {bundel.subgroepenInMap.length > 0
                      ? `${bundel.subgroepenInMap.length} ${t('підгр.', 'subgr.')} · ${bundel.uniekeOnderwerpen.length} ${t('тем', 'ond.')}`
                      : `${bundel.uniekeOnderwerpen.length} ${t('тем', 'ond.')}`}
                  </span>
                </button>
                {deelnemersKort && (
                  <small className="mail-bundel-deelnemers">{deelnemersKort}</small>
                )}
                {bundel.kanalen.some((k) => k.status !== 'verbonden') && (
                  <span className="mail-rij-kanaal-houder">
                    <MailKanaalKenteken
                      taal={taal}
                      kanalen={bundel.kanalen.filter((k) => k.status !== 'verbonden')}
                      compact
                      opHerverbinden={(k) =>
                        opHerverbindKanaal?.(k.kanaalSleutel, k.email, k.aanbieder)
                      }
                    />
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="mail-bundel-rechts">
            {profile.showAttachments && bundel.bijlageBerichtenAantal > 0 && (!bundelBijlagenOpen || getoondeBijlagen.length === 0) && (
              <button
                type="button"
                className={`mail-bijlage-speld-pil${bundelBijlagenOpen ? ' is-open' : ''}`}
                data-bundel-speld-toggle="1"
                aria-expanded={bundelBijlagenOpen}
                aria-label={
                  bundelBijlagenOpen
                    ? t(`Згорнути вкладення (${bundelBijlagenAantal})`, `Bijlagen inklappen (${bundelBijlagenAantal})`)
                    : t(`Показати вкладення (${bundelBijlagenAantal})`, `Bijlagen tonen (${bundelBijlagenAantal})`)
                }
                title={t('Листи у групі містять вкладення', 'Berichten in groep bevatten bijlagen')}
                onClick={(e) => {
                  e.stopPropagation();
                  setBijlagenOpenOverride((cur) => !(cur ?? speldStandaardOpen));
                }}
              >
                <Paperclip size={12} aria-hidden="true" />
                <b>{bundelBijlagenAantal}</b>
                <ChevronDown size={11} aria-hidden="true" />
              </button>
            )}
            <div className="mail-bundel-meta-tijd">
              {bundel.sterAantal > 0 && (
                <Star size={13} fill="currentColor" style={{ color: '#f59e0b' }} aria-hidden="true" />
              )}
              <MailSlimmeDatum
                timestamp={bundel.nieuwsteOntvangenOp}
                lang={taal}
                dateMode={profile.dateMode}
                fallback={dateText}
              />
            </div>
          </div>

          {profile.showAttachments &&
            bundelBijlagenOpen &&
            bundel.bijlageBerichtenAantal > 0 && (
              <div className={`mail-bundel-bijlagen${alleBijlagenOpen ? ' is-uitgeklapt' : ''}`}>
                {getoondeBijlagen.length > 0 && eersteBijlageBron ? (
                  <>
                    <Suspense fallback={null}>
                      <MailAttachmentStrip
                        items={getoondeBijlagen}
                        density={density}
                        presentation={stripPresentatie}
                        showName={profile.showAttachmentName}
                        showSize={profile.showAttachmentSize}
                        showTypeIcon={profile.showAttachmentTypeIcon}
                        typeIconPosition={profile.attachmentTypeIconPosition}
                        messageId={eersteBijlageBron.messageId}
                        loadingKey={attachmentLoadingKey}
                        cacheScope={attachmentCacheScope(eersteBijlageBron.accountId)}
                        cacheVersion={attachmentCacheVersion}
                        allowCachedPreview={density === 'normal' || density === 'bulky'}
                        hoverPreview={Boolean(opAttachmentHoverPreview)}
                        hoverPreviewLang={taal}
                        hideOverflowCounter
                        horizontalWheelScroll={!alleBijlagenOpen}
                        onHoverPreviewLoad={
                          opAttachmentHoverPreview
                            ? (item) => {
                                const src = zoekBijlageBron(item) || eersteBijlageBron;
                                return opAttachmentHoverPreview(
                                  src.messageId,
                                  src.attachment,
                                  src.accountId,
                                );
                              }
                            : undefined
                        }
                        onOpen={(item) => {
                          const src = zoekBijlageBron(item) || eersteBijlageBron;
                          const allForMsg =
                            attachmentsByMessage[`${src.accountId}:${src.messageId}`] || [src.attachment];
                          opOpenAttachment(src.messageId, src.attachment, allForMsg, src.accountId);
                        }}
                      />
                    </Suspense>
                    {bundel.bijlagen.length > 3 && (
                      <button
                        type="button"
                        className="mail-bijlage-speld-pil is-mini mail-bundel-bijlagen-uitklap"
                        data-bundel-alle-bijlagen="1"
                        aria-expanded={alleBijlagenOpen}
                        title={
                          alleBijlagenOpen
                            ? t('Згорнути список вкладень в один рядок', 'Bijlagenlijst naar één rij inklappen')
                            : t(`Розгорнути всі вкладення групи (${bundel.bijlagen.length})`, `Alle groepsbijlagen uitklappen (${bundel.bijlagen.length})`)
                        }
                        onClick={(e) => {
                          e.stopPropagation();
                          setAlleBijlagenOpen((v) => !v);
                        }}
                      >
                        <Paperclip size={11} aria-hidden="true" />
                        <span>{alleBijlagenOpen ? t('Менше', 'Minder') : `+${restBijlagen}`}</span>
                        {alleBijlagenOpen ? <ChevronUp size={11} aria-hidden="true" /> : <ChevronDown size={11} aria-hidden="true" />}
                      </button>
                    )}
                  </>
                ) : (
                  <span className="mail-bundel-bijlage-rest">
                    <Paperclip size={12} aria-hidden="true" />
                    <span>
                      {bundel.bijlageBerichtenAantal} {t('лист. із вкладеннями', 'met bijlagen')}
                    </span>
                  </span>
                )}
              </div>
            )}
        </div>

        {isUnread && <span className="mail-row-unread-dot" aria-hidden="true" />}

        <MailRowQuickActions
          lang={taal}
          rijNaam={groep.naam}
          busy={busy || !groepKanSnelleActies}
          profile={quickActions || defaultMailRowQuickActionsPreference.default}
          unread={isUnread}
          starred={starred}
          classificationKind="people"
          classificationManual=""
          classificationReason=""
          classificationSender=""
          unsubscribeAvailable={false}
          snoozedUntil={snoozedUntil}
          providerSnoozed={false}
          attentionKind="ordinary"
          onAction={(action) => opGroepActie?.(groep.id, action)}
          onSelect={opWisselSelectie}
          onStar={() => opGroepSter?.(groep.id, !starred)}
          onClassifySender={() => {}}
          onPromoteMessage={() => {}}
          onPromoteSender={() => {}}
          onSnooze={(until) => opGroepUitstel?.(groep.id, until)}
          onCancelSnooze={() => opGroepAnnuleerUitstel?.(groep.id)}
          onUnsubscribe={() => {}}
          onAttention={() => {}}
          onVoorbeeld={opGroepVoorbeeld ? () => opGroepVoorbeeld(groep.id) : undefined}
          tweedeRijAantal={4}
          tweedeRij={
            <>
              <button
                type="button"
                className="mail-row-tweede-rij-knop is-eerste-tweede-rij"
                data-tweede-rij="1"
                data-row-eigen="true"
                data-bundel-snel="open-lezer"
                data-tooltip={t('Відкрити групу у великому читачі', 'Groep in volledige lezer openen')}
                data-tooltip-placement="below"
                aria-label={t('Відкрити групу у великому читачі', 'Groep in volledige lezer openen')}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  opOpenGroepLezer(groep.id);
                }}
              >
                <Maximize2 size={14} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="mail-row-tweede-rij-knop mail-bundel-open-venster"
                data-tweede-rij="1"
                data-row-eigen="true"
                data-bundel-snel="open-venster"
                data-tooltip={t('Відкрити в окремому вікні', 'In zwevend venster openen')}
                data-tooltip-placement="below"
                aria-label={t('Відкрити в окремому вікні', 'In zwevend venster openen')}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  opOpenGroepVenster(groep.id);
                }}
              >
                <AppWindow size={14} aria-hidden="true" />
              </button>
              <MailGroepAntwoordMenuKnop
                taal={taal}
                weergave="icoon"
                icoonMaat={14}
                className="mail-row-tweede-rij-knop"
                actiefInMandje={inMandje}
                knopTitel={t('Відповісти або переслати групі', 'Groep beantwoorden of doorsturen')}
                menuTitel={groep.naam}
                dataAttributen={{
                  'data-mail-bundel-antwoord-menu': groep.id,
                  'data-tweede-rij': '1',
                  'data-row-eigen': 'true',
                  'data-tooltip': t('Відповісти або переслати групі', 'Groep beantwoorden of doorsturen'),
                  'data-tooltip-placement': 'below',
                }}
                opties={[
                  {
                    id: 'antwoord-groep',
                    label: t('Відповісти групі', 'Groep beantwoorden'),
                    sublabel: t('Комбінована відповідь учасникам', 'Gecombineerd antwoord aan deelnemers'),
                    icoon: 'antwoord-groep',
                    opKlik: () => opAntwoordGroep(groep.id),
                  },
                  ...bundel.subgroepenInMap.slice(0, 4).map((sg) => ({
                    id: `antwoord-sub-${sg.subgroep.id}`,
                    label: t(`Відповісти підгрупі «${sg.subgroep.naam}»`, `Subgroep ‘${sg.subgroep.naam}’ beantwoorden`),
                    icoon: 'antwoord-subgroep' as const,
                    opKlik: () => opAntwoordGroep(sg.subgroep.id),
                  })),
                  {
                    id: 'doorsturen-groep',
                    label: t('Написати / переслати в групу', 'Schrijven / doorsturen naar groep'),
                    sublabel: t('Новий лист отримувачам групи', 'Nieuw bericht aan groepsontvangers'),
                    icoon: 'doorsturen-groep',
                    scheiderErvoor: true,
                    opKlik: () =>
                      openOpstelVoorGroep({
                        groepId: groep.id,
                        groepNaam: groep.naam,
                        onderwerpen: bundel.uniekeOnderwerpen,
                        taal,
                      }),
                  },
                  {
                    id: 'doorsturen-sectie',
                    label: t('Переслати підбірку групи…', 'Groepsoverzicht doorsturen…'),
                    sublabel: t('Зведення листів групи іншому адресату', 'Samenvatting van groepsberichten doorsturen'),
                    icoon: 'doorsturen-sectie',
                    opKlik: () =>
                      openOpstelDoorsturenSectie({
                        titel: groep.naam,
                        berichten: bundel.mapBerichten,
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
              <button
                type="button"
                className="mail-row-tweede-rij-knop"
                data-tweede-rij="1"
                data-row-eigen="true"
                data-bundel-snel="instellingen"
                data-tooltip={t('Налаштування групи', 'Groepsinstellingen')}
                data-tooltip-placement="below"
                aria-label={t('Налаштування групи', 'Groepsinstellingen')}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  opOpenInstellingen(groep.id);
                }}
              >
                <Settings2 size={14} aria-hidden="true" />
              </button>
            </>
          }
          extraMenuActies={(sluitMenu) => (
            <section
              className="mail-row-bundel-menu-sectie"
              role="group"
              aria-label={t('Дії з групою', 'Groepsacties')}
            >
              <small className="mail-row-groepen-titel">{t('Дії з групою', 'Groepsacties')}</small>
              <button
                type="button"
                className="mail-row-action-menu-item"
                role="menuitem"
                data-bundel-menu-actie="open-lezer"
                onClick={() => {
                  sluitMenu();
                  opOpenGroepLezer(groep.id);
                }}
              >
                <span className="mail-row-action-icon">
                  <Maximize2 size={15} aria-hidden="true" />
                </span>
                <span>{t('Відкрити групу у великому читачі', 'Groep in volledige lezer openen')}</span>
              </button>
              <button
                type="button"
                className="mail-row-action-menu-item"
                role="menuitem"
                data-bundel-menu-actie="open-venster"
                onClick={() => {
                  sluitMenu();
                  opOpenGroepVenster(groep.id);
                }}
              >
                <span className="mail-row-action-icon">
                  <AppWindow size={15} aria-hidden="true" />
                </span>
                <span>{t('Відкрити в окремому вікні', 'In zwevend venster openen')}</span>
              </button>
              <button
                type="button"
                className="mail-row-action-menu-item"
                role="menuitem"
                data-bundel-menu-actie="antwoord-groep"
                onClick={() => {
                  sluitMenu();
                  opAntwoordGroep(groep.id);
                }}
              >
                <span className="mail-row-action-icon">
                  <Send size={15} aria-hidden="true" />
                </span>
                <span>{t('Відповісти групі', 'Groep beantwoorden')}</span>
              </button>
              <button
                type="button"
                className="mail-row-action-menu-item"
                role="menuitem"
                data-bundel-menu-actie="doorsturen-groep"
                onClick={() => {
                  sluitMenu();
                  openOpstelVoorGroep({
                    groepId: groep.id,
                    groepNaam: groep.naam,
                    onderwerpen: bundel.uniekeOnderwerpen,
                    taal,
                  });
                }}
              >
                <span className="mail-row-action-icon">
                  <MailPlus size={15} aria-hidden="true" />
                </span>
                <span>{t('Написати / переслати в групу', 'Schrijven / doorsturen naar groep')}</span>
              </button>
              <button
                type="button"
                className="mail-row-action-menu-item"
                role="menuitem"
                data-bundel-menu-actie="doorsturen-sectie"
                onClick={() => {
                  sluitMenu();
                  openOpstelDoorsturenSectie({
                    titel: groep.naam,
                    berichten: bundel.mapBerichten,
                    taal,
                  });
                }}
              >
                <span className="mail-row-action-icon">
                  <FolderOutput size={15} aria-hidden="true" />
                </span>
                <span>{t('Переслати підбірку групи…', 'Groepsoverzicht doorsturen…')}</span>
              </button>
              <button
                type="button"
                className="mail-row-action-menu-item"
                role="menuitem"
                data-bundel-menu-actie="mandje"
                onClick={() => {
                  sluitMenu();
                  mailGroepenWerkruimteBeheer.wisselGroepInMandje(groep.id);
                }}
              >
                <span className="mail-row-action-icon">
                  {inMandje ? <Check size={15} aria-hidden="true" /> : <Reply size={15} aria-hidden="true" />}
                </span>
                <span>
                  {inMandje
                    ? t('Прибрати групу з відповіді (✓)', 'Uit antwoordselectie halen (✓)')
                    : t('Додати групу до відповіді (+↩)', 'Aan antwoord toevoegen (+↩)')}
                </span>
              </button>
              <button
                type="button"
                className="mail-row-action-menu-item"
                role="menuitem"
                data-bundel-menu-actie="instellingen"
                onClick={() => {
                  sluitMenu();
                  opOpenInstellingen(groep.id);
                }}
              >
                <span className="mail-row-action-icon">
                  <Settings2 size={15} aria-hidden="true" />
                </span>
                <span>{t('Налаштування групи', 'Groepsinstellingen')}</span>
              </button>
            </section>
          )}
        />
      </article>

      {popoverOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popoverRef}
            className="mail-bundel-popover"
            data-mail-bundel-popover="1"
            role="dialog"
            aria-label={t(`Підгрупи та теми групи «${groep.naam}»`, `Subgroepen en onderwerpen van ‘${groep.naam}’`)}
            style={{
              position: 'fixed',
              top: `${popoverPos.top}px`,
              left: `${popoverPos.left}px`,
              width: `${popoverPos.width}px`,
              zIndex: 262000,
            }}
            onPointerEnter={(e) => {
              if (e.pointerType === 'mouse') annuleerTimers();
            }}
            onPointerLeave={(e) => {
              if (e.pointerType === 'mouse') {
                annuleerTimers();
                closeTimerRef.current = window.setTimeout(() => setPopoverOpen(false), 200);
              }
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mail-bundel-popover-kop">
              <span className="mail-bundel-popover-titel">
                <GroepIcoonWeergave icoon={groep.icoon} kleur={kleur} eigenLogos={eigenLogos} maat={15} taal={taal} />
                <strong>{groep.naam}</strong>
                <em>{bundel.mapBerichten.length} {t('лист.', 'ber.')}</em>
              </span>
              <div className="mail-bundel-popover-kop-knoppen">
                <button
                  type="button"
                  onClick={() => {
                    setPopoverOpen(false);
                    opOpenGroepLezer(groep.id);
                  }}
                >
                  <Maximize2 size={12} aria-hidden="true" />
                  <span>{t('У читачі', 'Lezer')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPopoverOpen(false);
                    opOpenGroepVenster(groep.id);
                  }}
                >
                  <AppWindow size={12} aria-hidden="true" />
                  <span>{t('Вікно', 'Venster')}</span>
                </button>
              </div>
            </div>

            <div className="mail-bundel-popover-lijst">
              {bundel.subgroepenInMap.map((sg) => (
                <div key={sg.subgroep.id} className="mail-bundel-popover-sectie">
                  <div className="mail-bundel-popover-subkop">
                    <button
                      type="button"
                      className="mail-bundel-popover-subknop"
                      onClick={() => {
                        setPopoverOpen(false);
                        opOpenGroepLezer(groep.id, { subgroepId: sg.subgroep.id });
                      }}
                    >
                      <GroepIcoonWeergave
                        icoon={sg.subgroep.icoon}
                        kleur={sg.subgroep.kleur}
                        eigenLogos={eigenLogos}
                        maat={14}
                        taal={taal}
                      />
                      <strong>{sg.subgroep.naam}</strong>
                      <em>{sg.berichten.length}</em>
                    </button>
                    <button
                      type="button"
                      className="mail-bundel-popover-mini-venster"
                      title={t(`Відкрити «${sg.subgroep.naam}» у спливаючому вікні`, `‘${sg.subgroep.naam}’ in venster openen`)}
                      onClick={() => {
                        setPopoverOpen(false);
                        opOpenGroepVenster(sg.subgroep.id);
                      }}
                    >
                      <AppWindow size={12} aria-hidden="true" />
                    </button>
                  </div>
                  <div className="mail-bundel-popover-temas">
                    {sg.onderwerpen.map((ond) => {
                      const kern = normaliseerOnderwerpKern(ond) || ond;

  return (
                        <button
                          key={ond}
                          type="button"
                          className="mail-bundel-popover-tema"
                          onClick={() => {
                            setPopoverOpen(false);
                            opOpenGroepLezer(groep.id, {
                              subgroepId: sg.subgroep.id,
                              sorteerModus: 'onderwerp_datum',
                              focusOnderwerpKern: kern,
                            });
                          }}
                        >
                          <ChevronRight size={11} aria-hidden="true" />
                          <span>{ond}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}

              {(bundel.zonderSubgroepBerichten.length > 0 || !bundel.subgroepenInMap.length) && (
                <div className="mail-bundel-popover-sectie">
                  {bundel.subgroepenInMap.length > 0 && (
                    <div className="mail-bundel-popover-subkop">
                      <button
                        type="button"
                        className="mail-bundel-popover-subknop"
                        onClick={() => {
                          setPopoverOpen(false);
                          opOpenGroepLezer(groep.id, { subgroepId: '__zonder__' });
                        }}
                      >
                        <strong>{t('Інші листи в групі', 'Overige berichten in groep')}</strong>
                        <em>{bundel.zonderSubgroepBerichten.length}</em>
                      </button>
                    </div>
                  )}
                  <div className="mail-bundel-popover-temas">
                    {(bundel.subgroepenInMap.length > 0
                      ? bundel.zonderSubgroepBerichten
                      : bundel.mapBerichten
                    ).map((b) => {
                      const ond = b.onderwerp || t('(без теми)', '(geen onderwerp)');
                      const kern = normaliseerOnderwerpKern(ond) || ond;

  return (
                        <button
                          key={b.id}
                          type="button"
                          className="mail-bundel-popover-tema"
                          onClick={() => {
                            setPopoverOpen(false);
                            opOpenGroepLezer(groep.id, {
                              sorteerModus: 'onderwerp_datum',
                              focusOnderwerpKern: kern,
                            });
                          }}
                        >
                          <ChevronRight size={11} aria-hidden="true" />
                          <span>{ond}</span>
                          <small>{korteNaam(b.van)} · {formaatKorteDatum(b.ontvangenOp, nl)}</small>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>,
          document.body,
        )}

      <MailGroepContextMenu menu={ctxMenu} opSluit={() => setCtxMenu(null)} />
    </>
  );
}
