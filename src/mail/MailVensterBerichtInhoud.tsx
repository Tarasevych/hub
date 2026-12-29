// Спільний повноцінний переглядач листа та панель поштових дій для всіх плаваючих вікон (MAILGROEP-002):
// - єдина панель дій (навігація ‹/›, архів, прочитаність, зірочка, важливість, відкладення, кошик, пошук у листі, меню ⋮)
// - повна картка листа й історії листування з аватарами, мітками, (i) подробицями адресатів і вкладеннями MailAttachmentCard
// - вбудована відповідь із вибором адресатів (Кому відповісти ▾) та OpstelAfzenderRij (включно з прив’язаними аліасами)
import {
  Fragment,
  Suspense,
  lazy,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import {
  AppWindow,
  Archive,
  Bookmark,
  CalendarPlus,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock3,
  Copy,
  Download,
  FileText,
  Files,
  FolderInput,
  Forward,
  Inbox,
  Info,
  LoaderCircle,
  Mail,
  MailOpen,
  MoreVertical,
  Paperclip,
  Printer,
  Reply,
  ReplyAll,
  Save,
  Search,
  Send,
  Star,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import {
  normaliseerAntwoordOnderwerp,
  type MailOndubbeldBericht,
  type MailVastgezetBerichtMeta,
} from '../../shared/mail-groepering';
import { mailActieTekst } from '../../shared/mail-acties';
import type { MailKanaalPaspoort } from '../../shared/mail-aanbieder-grenzen';
import type { MailAttachment, MailAttachmentPreview } from '../MailBijlageVoorbeeld';
const MailAttachmentCard = lazy(() => import('../MailBijlageKaart'));
import type { MailDensityProfile } from '../mail-dichtheid-profiel';
import { fluidMailLength } from '../mail-dichtheid-vloeiend';
import MailSnoozeControl from '../MailUitstelBediening';
import { splitsAfzender } from '../mail-afzender-weergave';
import { openMailReaderDocument } from '../mail-lezer-document';
import { sendRemote } from '../mail-opstel-api';
import { api } from '../platform/client';
import AfzenderFoto from '../afzenders/AfzenderFoto';
import { MailOntvangerChipsBalk, ontleedOntvangerTekst, verrijkOntvangerMetNaam } from './MailOntvangerChipsVeld';
import { voegOntvangerTekstenSamen } from './mail-ontvanger-adres-hulp';
import {
  mailVerenigdConceptBeheer,
  normaliseerConceptLokaalId,
  platteTekstUitHtmlSnel,
  schoonVerontreinigdeGroepOnderwerp,
} from './mail-verenigd-concepten';
import { MailVerenigdeOpstelBalk } from './MailVerenigdeOpstelBalk';
import Merk from '../merk/Merk';
import { adresVan } from './gesprek-context';
import { isEenrichtingsAfzender } from '../../shared/ai-bronnen';
import { leesBase64 } from '../../shared/bestand-lezen';
import {
  heeftBijlageSleepInDragEvent,
  laadBijlageBlobVeilig,
  leesBijlageSleepGegevens,
  openMailBijlageInVenster,
  stuurMailBijlageDoorAlsNieuwBericht,
  zetActieveBijlageSleep,
  type MailBijlageOpstelItem,
} from './mail-bijlage-acties';
import { mailActieKenmerken } from './MailActieKnop';
import type { MailGroepOverzichtRij } from './MailGroepenBoom';
import {
  eersteRegel,
  korteAfzender,
  korteDatumTijd,
  ukBerichtWoord,
  verzamelBerichtenMeta,
} from './mail-groep-opmaak';
import { GroepIcoonWeergave } from './mail-groep-icoon-catalogus';
import MailKanaalKenteken, { type KanaalBadgeDoel } from './MailKanaalKenteken';
import MailLezerGroepContextStrook from './MailLezerGroepContextStrook';
import {
  bepaalStandaardAfzenderVoorBericht,
  maakEmlVanBericht,
  ontcijferAfzenderKeuze,
  OpstelAfzenderRij,
} from './MailOpstelGroepEnBijlagen';
import MailRijkAntwoordBlok, {
  heeftRijkeInhoud,
  platteTekstUitHtml,
} from './MailRijkAntwoordBlok';
import {
  openOpstelDoorsturenBericht,
  openOpstelMetVooraf,
  sluitActiefGroepPortaalMenu,
} from './MailGroepAntwoordMenuKnop';
import {
  mailGroepenWerkruimteBeheer,
  mailGroepVerzoekContext,
  schrijfSysteemKlembord,
  trekAdresEnNaam,
  useMailGroepenWerkruimte,
} from './mail-groepen-werkruimte-staat';
import { MailSlimmeDatum } from './mail-slimme-datum';

export type MailVensterActie =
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

export type GeladenBerichtDetail = {
  laden: boolean;
  fout?: string;
  tekst: string;
  van: string;
  aan: string;
  cc: string;
  onderwerp: string;
  ontvangenOp: number;
  attachments: MailAttachment[];
  kanaalStatus?: string;
  labelIds?: string[];
};

type CategorieChip = {
  sleutel: string;
  label: string;
  toon: 'important' | 'unread' | 'star' | 'label' | 'folder';
  kleur?: string;
};

type InlineAntwoordStaat = {
  open: boolean;
  conceptId: string;
  modus: 'afzender' | 'allen';
  doelBerichtId: string;
  tekst: string;
  kanaalSleutel: string;
  to?: string;
  cc?: string;
  bcc?: string;
  ontvangerAangepast?: boolean;
  onderwerp?: string;
  bewaarDraadOnderwerp?: boolean;
  bijlagen?: MailBijlageOpstelItem[];
  bezig?: boolean;
  ok?: string;
  fout?: string;
};

function markeerZoekTekst(tekst: string, zoekTerm: string): ReactNode {
  const q = zoekTerm.trim();
  if (!q || !tekst) return tekst;
  const esc = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const delen = tekst.split(new RegExp(`(${esc})`, 'gi'));
  if (delen.length <= 1) return tekst;
  const qLow = q.toLocaleLowerCase();
  return delen.map((part, idx) =>
    part.toLocaleLowerCase() === qLow ? (
      <mark key={`${idx}:${part}`} className="mail-search-hit">{part}</mark>
    ) : (
      <Fragment key={`${idx}:${part}`}>{part}</Fragment>
    ),
  );
}

function downloadBerichtAlsEml(b: MailOndubbeldBericht, volledigTekst?: string): void {
  const item = maakEmlVanBericht(
    volledigTekst !== undefined ? { ...b, uittreksel: volledigTekst } : b,
  );
  const url = URL.createObjectURL(item.blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = item.filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10000);
}

function groepHeeftBericht(
  lidmaatschapPerGroep: ReadonlyMap<string, ReadonlySet<string> | readonly string[]> | undefined,
  gid: string,
  ids: readonly string[],
): boolean {
  const raw = lidmaatschapPerGroep?.get(gid);
  if (!raw) return false;
  if (raw instanceof Set) return ids.some((id) => raw.has(id));
  if (Array.isArray(raw)) return ids.some((id) => raw.includes(id));
  return false;
}

type BalkProps = {
  taal: 'uk' | 'nl';
  compact?: boolean;
  busy?: boolean;
  berichten: readonly MailOndubbeldBericht[];
  beschikbareLabels?: readonly { id: string; naam: string; kleur?: string }[];
  groepen?: readonly MailGroepOverzichtRij[];
  lidmaatschapPerGroep?: ReadonlyMap<string, ReadonlySet<string> | readonly string[]>;
  snoozedUntil?: number;
  zoekOpen?: boolean;
  zoekTerm?: string;
  onToggleZoek?: () => void;
  onChangeZoek?: (value: string) => void;
  navigatie?: {
    index: number;
    totaal: number;
    vorige: () => void;
    volgende: () => void;
  };
  onActie: (ids: readonly string[], actie: MailVensterActie, targetLabelId?: string) => Promise<void> | void;
  onSnooze?: (until: number) => Promise<void> | void;
  onWijzigGroepLeden?: (opts: {
    soort?: 'berichten';
    waarden: string[];
    berichtenMeta?: Record<string, MailVastgezetBerichtMeta>;
    toevoegenGroepIds?: string[];
    verwijderenGroepIds?: string[];
    uitsluitenBijVerwijderen?: boolean;
  }) => Promise<void> | void;
  onBrugBerichten?: (
    doel: 'taak' | 'afstemming' | 'agenda' | 'notitie',
    berichten: readonly MailOndubbeldBericht[],
  ) => Promise<void> | void;
  onToggleAdresInfo?: () => void;
  onSaveBericht?: (bericht: MailOndubbeldBericht) => void;
  onDruk?: () => void;
  onDownloadEml?: () => void;
  extraRechts?: ReactNode;
};

export function MailVensterPostActieBalk({
  taal,
  compact = false,
  busy = false,
  berichten,
  beschikbareLabels = [],
  groepen = [],
  lidmaatschapPerGroep,
  snoozedUntil = 0,
  zoekOpen = false,
  zoekTerm = '',
  onToggleZoek,
  onChangeZoek,
  navigatie,
  onActie,
  onSnooze,
  onWijzigGroepLeden,
  onBrugBerichten,
  onToggleAdresInfo,
  onSaveBericht,
  onDruk,
  onDownloadEml,
  extraRechts,
}: BalkProps) {
  const nl = taal === 'nl';
  const t = (uk: string, n: string) => (nl ? n : uk);
  const [meerOpen, setMeerOpen] = useState(false);
  const [snoozeOpenSig, setSnoozeOpenSig] = useState(0);
  const [snoozeAnchor, setSnoozeAnchor] = useState<{ left: number; right: number; top: number; bottom: number } | null>(null);
  const [menuPos, setMenuPos] = useState<{ left: number; top: number; maxHeight: number }>({
    left: 12,
    top: 80,
    maxHeight: 360,
  });
  const meerKnopRef = useRef<HTMLButtonElement | null>(null);
  const meerMenuRef = useRef<HTMLDivElement | null>(null);

  const doelIds = useMemo(
    () => [...new Set(berichten.map((b) => b.id).filter(Boolean))],
    [berichten],
  );
  const primair = berichten[0] || null;
  const heeftOngelezen = berichten.some((b) => b.ongelezen);
  const alleMetSter = berichten.length > 0 && berichten.every((b) => b.ster);
  const alleBelangrijk = berichten.length > 0 && berichten.every((b) => (b.labelIds || []).includes('IMPORTANT'));
  const afzAdres = primair ? (trekAdresEnNaam(primair.van).email || primair.van) : '';

  const plaatsMeer = () => {
    const k = meerKnopRef.current;
    if (!k) return;
    const kr = k.getBoundingClientRect();
    const vv = window.visualViewport;
    const vw = vv ? vv.width : window.innerWidth;
    const vh = vv ? vv.height : window.innerHeight;
    const w = Math.min(292, Math.max(230, vw - 16));
    const estH = meerMenuRef.current?.offsetHeight || 340;
    const below = vh - (kr.bottom + 6) - 8;
    const above = kr.top - 6 - 8;
    const flip = estH > below && above > below;
    const maxHeight = Math.max(160, Math.min(420, flip ? above : below));
    const top = flip
      ? Math.max(8, kr.top - 6 - Math.min(estH, maxHeight))
      : Math.min(vh - Math.min(estH, maxHeight) - 8, kr.bottom + 6);
    const left = Math.min(Math.max(8, kr.right - w), vw - w - 8);
    setMenuPos({ left: Math.round(left), top: Math.round(top), maxHeight: Math.round(maxHeight) });
  };

  useLayoutEffect(() => {
    if (!meerOpen) return;
    sluitActiefGroepPortaalMenu();
    mailGroepenWerkruimteBeheer.zetActiefMenu(null);
    plaatsMeer();
    const raf = window.requestAnimationFrame(plaatsMeer);
    const onResize = () => plaatsMeer();
    window.addEventListener('resize', onResize);
    window.addEventListener('scroll', onResize, true);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', onResize, true);
    };
  }, [meerOpen, beschikbareLabels.length, groepen.length]);

  useEffect(() => {
    if (!meerOpen) return;
    const buiten = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (meerKnopRef.current?.contains(target) || meerMenuRef.current?.contains(target)) return;
      setMeerOpen(false);
    };
    const toets = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setMeerOpen(false);
        meerKnopRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', buiten, true);
    document.addEventListener('keydown', toets, true);
    return () => {
      document.removeEventListener('pointerdown', buiten, true);
      document.removeEventListener('keydown', toets, true);
    };
  }, [meerOpen]);

  const voerDrukUit = () => {
    if (onDruk) {
      onDruk();
      return;
    }
    if (!berichten.length) return;
    try {
      openMailReaderDocument(
        taal,
        berichten.map((b) => ({
          id: b.id,
          subject: b.onderwerp || '',
          from: b.van || '',
          to: b.aan || b.accountAdres || '',
          cc: b.cc || '',
          receivedAt: b.ontvangenOp || Date.now(),
          plainText: b.uittreksel || '',
          snippet: b.uittreksel || '',
        })),
        'print',
      );
    } catch {
      // Безпечно для ізольованих середовищ
    }
  };

  const voerEmlUit = () => {
    if (onDownloadEml) {
      onDownloadEml();
      return;
    }
    if (!primair) return;
    downloadBerichtAlsEml(primair);
  };

  return (
    <div
      className={`mail-venster-post-balk${compact ? ' is-compact' : ''}`}
      data-mail-venster-post-balk="1"
    >
      {navigatie && (
        <div className="mail-venster-nav" role="group" aria-label={t('Навігація листами', 'Berichtnavigatie')}>
          <button
            type="button"
            className="mail-groep-lezer-kop-knop is-post-actie"
            data-venster-nav="vorige"
            disabled={navigatie.index <= 0}
            title={mailActieTekst('previous', taal)}
            aria-label={mailActieTekst('previous', taal)}
            onClick={navigatie.vorige}
          >
            <ChevronUp size={14} aria-hidden="true" />
          </button>
          <span className="mail-venster-nav-teller" aria-hidden="true">
            {navigatie.index >= 0 ? `${navigatie.index + 1} ${t('з', 'van')} ${navigatie.totaal}` : '—'}
          </span>
          <button
            type="button"
            className="mail-groep-lezer-kop-knop is-post-actie"
            data-venster-nav="volgende"
            disabled={navigatie.index < 0 || navigatie.index >= navigatie.totaal - 1}
            title={mailActieTekst('next', taal)}
            aria-label={mailActieTekst('next', taal)}
            onClick={navigatie.volgende}
          >
            <ChevronDown size={14} aria-hidden="true" />
          </button>
        </div>
      )}

      <div className="mail-groep-lezer-post-acties" role="group" aria-label={t('Дії з листом', 'Berichtacties')}>
        <button
          type="button"
          className="mail-groep-lezer-kop-knop is-post-actie"
          data-venster-post-actie="archive"
          {...mailActieKenmerken('archive')}
          disabled={busy || !doelIds.length}
          title={mailActieTekst('archive', taal)}
          aria-label={mailActieTekst('archive', taal)}
          onClick={() => void onActie(doelIds, 'archive')}
        >
          <Archive size={14} aria-hidden="true" />
        </button>

        <button
          type="button"
          className="mail-groep-lezer-kop-knop is-post-actie"
          data-venster-post-actie="read-toggle"
          {...mailActieKenmerken('read', heeftOngelezen ? 'gelezen' : 'ongelezen')}
          disabled={busy || !doelIds.length}
          title={mailActieTekst('read', taal, { toestand: heeftOngelezen ? 'gelezen' : 'ongelezen' })}
          aria-label={mailActieTekst('read', taal, { toestand: heeftOngelezen ? 'gelezen' : 'ongelezen' })}
          onClick={() => void onActie(doelIds, heeftOngelezen ? 'read' : 'unread')}
        >
          {heeftOngelezen ? <MailOpen size={14} aria-hidden="true" /> : <Mail size={14} aria-hidden="true" />}
        </button>

        <button
          type="button"
          className={`mail-groep-lezer-kop-knop is-post-actie${alleMetSter ? ' is-actief-ster' : ''}`}
          data-venster-post-actie="star-toggle"
          {...mailActieKenmerken('star', alleMetSter ? 'uit' : 'aan')}
          disabled={busy || !doelIds.length}
          aria-pressed={alleMetSter}
          title={mailActieTekst('star', taal, { toestand: alleMetSter ? 'uit' : 'aan' })}
          aria-label={mailActieTekst('star', taal, { toestand: alleMetSter ? 'uit' : 'aan' })}
          onClick={() => void onActie(doelIds, alleMetSter ? 'unstar' : 'star')}
        >
          <Star size={14} fill={alleMetSter ? 'currentColor' : 'none'} aria-hidden="true" />
        </button>

        <button
          type="button"
          className={`mail-groep-lezer-kop-knop is-post-actie${alleBelangrijk ? ' is-actief-belangrijk' : ''}`}
          data-venster-post-actie="important-toggle"
          {...mailActieKenmerken('attention', alleBelangrijk ? 'gewoon' : 'belangrijk')}
          disabled={busy || !doelIds.length}
          aria-pressed={alleBelangrijk}
          title={alleBelangrijk ? t('Зняти позначку важливого', 'Niet belangrijk') : t('Позначити важливим', 'Belangrijk markeren')}
          aria-label={alleBelangrijk ? t('Зняти позначку важливого', 'Niet belangrijk') : t('Позначити важливим', 'Belangrijk markeren')}
          onClick={() => void onActie(doelIds, alleBelangrijk ? 'unimportant' : 'important')}
        >
          <Bookmark size={14} fill={alleBelangrijk ? 'currentColor' : 'none'} aria-hidden="true" />
        </button>

        <button
          type="button"
          className="mail-groep-lezer-kop-knop is-post-actie"
          data-venster-post-actie="snooze"
          {...mailActieKenmerken('snooze', snoozedUntil > Date.now() ? 'wijzig' : 'nieuw')}
          disabled={busy || !doelIds.length || !onSnooze}
          title={mailActieTekst('snooze', taal, { toestand: snoozedUntil > Date.now() ? 'wijzig' : 'nieuw' })}
          aria-label={mailActieTekst('snooze', taal, { toestand: snoozedUntil > Date.now() ? 'wijzig' : 'nieuw' })}
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            setSnoozeAnchor({ left: r.left, right: r.right, top: r.top, bottom: r.bottom });
            setSnoozeOpenSig((v) => v + 1);
          }}
        >
          <Clock3 size={14} aria-hidden="true" />
        </button>

        <button
          type="button"
          className="mail-groep-lezer-kop-knop is-post-actie is-gevaar"
          data-venster-post-actie="trash"
          {...mailActieKenmerken('trash')}
          disabled={busy || !doelIds.length}
          title={mailActieTekst('trash', taal)}
          aria-label={mailActieTekst('trash', taal)}
          onClick={() => void onActie(doelIds, 'trash')}
        >
          <Trash2 size={14} aria-hidden="true" />
        </button>
      </div>

      {onToggleZoek && (
        <button
          type="button"
          className={`mail-groep-lezer-kop-knop${zoekOpen ? ' is-actief-belangrijk' : ''}`}
          data-venster-zoek-knop="1"
          aria-pressed={zoekOpen}
          title={t('Пошук у листі', 'Zoeken in bericht')}
          aria-label={t('Пошук у листі', 'Zoeken in bericht')}
          onClick={onToggleZoek}
        >
          <Search size={14} aria-hidden="true" />
        </button>
      )}

      <button
        ref={meerKnopRef}
        type="button"
        className={`mail-groep-lezer-kop-knop${meerOpen ? ' is-actief-belangrijk' : ''}`}
        data-venster-meer-acties="1"
        aria-haspopup="menu"
        aria-expanded={meerOpen}
        title={t('Додаткові дії з листом (мітки, групи, друк, .eml)', 'Meer acties (labels, groepen, afdrukken, .eml)')}
        aria-label={t('Додаткові дії', 'Meer acties')}
        onClick={() => setMeerOpen((v) => !v)}
      >
        <MoreVertical size={14} aria-hidden="true" />
      </button>

      {extraRechts}

      {zoekOpen && onChangeZoek && (
        <label className="mail-venster-zoek-strook">
          <Search size={12} aria-hidden="true" />
          <input
            type="search"
            data-venster-zoek-veld="1"
            value={zoekTerm}
            onChange={(e) => onChangeZoek(e.target.value)}
            placeholder={t('Пошук у листі…', 'Zoeken in bericht…')}
            aria-label={t('Пошук у листі', 'Zoeken in bericht')}
          />
          {zoekTerm && (
            <button
              type="button"
              className="mail-werk-venster-zoek-wis"
              aria-label={t('Очистити пошук', 'Zoekopdracht wissen')}
              onClick={() => onChangeZoek('')}
            >
              <X size={11} aria-hidden="true" />
            </button>
          )}
        </label>
      )}

      {onSnooze && snoozeOpenSig > 0 && (
        <MailSnoozeControl
          lang={taal}
          busy={busy}
          currentUntil={snoozedUntil}
          openSignal={snoozeOpenSig}
          anchorRect={snoozeAnchor}
          onSelect={(until) => void onSnooze(until)}
          onCancel={() => void onSnooze(0)}
        />
      )}

      {meerOpen && typeof document !== 'undefined' && createPortal(
        <div
          ref={meerMenuRef}
          role="menu"
          data-mail-venster-meer-menu="1"
          className="mail-venster-meer-portaal mail-antwoord-menu-portaal"
          aria-label={t('Додаткові дії з листом', 'Extra berichtacties')}
          style={{
            position: 'fixed',
            left: `${menuPos.left}px`,
            top: `${menuPos.top}px`,
            width: 'min(292px, calc(100vw - 16px))',
            maxHeight: `${menuPos.maxHeight}px`,
            zIndex: 270000,
          }}
        >
          {beschikbareLabels.length > 0 && (
            <>
              <div className="mail-antwoord-menu-kop">{t('Мітки', 'Labels')}</div>
              {beschikbareLabels.map((lbl) => {
                const actief = berichten.length > 0 && berichten.every((b) => (b.labelIds || []).includes(lbl.id));
                return (
                  <button
                    key={`lbl:${lbl.id}`}
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={actief}
                    className={`mail-antwoord-menu-item${actief ? ' is-actief' : ''}`}
                    onClick={() => {
                      setMeerOpen(false);
                      void onActie(doelIds, actief ? 'unlabel' : 'label', lbl.id);
                    }}
                  >
                    <span className="mail-antwoord-menu-item-icoon">
                      {actief ? <Check size={13} aria-hidden="true" /> : <Tag size={13} aria-hidden="true" />}
                    </span>
                    <span className="mail-antwoord-menu-item-tekst">
                      <strong>{lbl.naam}</strong>
                    </span>
                  </button>
                );
              })}
              <div className="mail-antwoord-menu-scheider" aria-hidden="true" />
            </>
          )}

          <div className="mail-antwoord-menu-kop">{t('Перемістити', 'Verplaatsen')}</div>
          <button
            type="button"
            role="menuitem"
            className="mail-antwoord-menu-item"
            onClick={() => {
              setMeerOpen(false);
              void onActie(doelIds, 'inbox');
            }}
          >
            <span className="mail-antwoord-menu-item-icoon"><Inbox size={13} aria-hidden="true" /></span>
            <span className="mail-antwoord-menu-item-tekst"><strong>{t('У Вхідні', 'Naar Postvak IN')}</strong></span>
          </button>
          <button
            type="button"
            role="menuitem"
            className="mail-antwoord-menu-item"
            onClick={() => {
              setMeerOpen(false);
              void onActie(doelIds, 'trash');
            }}
          >
            <span className="mail-antwoord-menu-item-icoon"><Trash2 size={13} aria-hidden="true" /></span>
            <span className="mail-antwoord-menu-item-tekst"><strong>{t('До кошика', 'Naar prullenbak')}</strong></span>
          </button>
          {beschikbareLabels.map((lbl) => (
            <button
              key={`mv-lbl:${lbl.id}`}
              type="button"
              role="menuitem"
              className="mail-antwoord-menu-item"
              onClick={() => {
                setMeerOpen(false);
                void onActie(doelIds, 'label', lbl.id);
              }}
            >
              <span className="mail-antwoord-menu-item-icoon"><FolderInput size={13} aria-hidden="true" /></span>
              <span className="mail-antwoord-menu-item-tekst"><strong>{lbl.naam}</strong></span>
            </button>
          ))}

          {onWijzigGroepLeden && groepen.length > 0 && (
            <>
              <div className="mail-antwoord-menu-scheider" aria-hidden="true" />
              <div className="mail-antwoord-menu-kop">{t('Гнучкі групи', 'Flexibele groepen')}</div>
              {groepen.map((g) => {
                const inG = groepHeeftBericht(lidmaatschapPerGroep, g.id, doelIds);
                return (
                  <button
                    key={`grp:${g.id}`}
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={inG}
                    className={`mail-antwoord-menu-item${inG ? ' is-actief' : ''}`}
                    onClick={() => {
                      setMeerOpen(false);
                      void onWijzigGroepLeden({
                        soort: 'berichten',
                        waarden: doelIds,
                        berichtenMeta: verzamelBerichtenMeta(berichten),
                        ...(inG
                          ? { verwijderenGroepIds: [g.id], uitsluitenBijVerwijderen: true }
                          : { toevoegenGroepIds: [g.id] }),
                      });
                    }}
                  >
                    <span className="mail-antwoord-menu-item-icoon">
                      <GroepIcoonWeergave icoon={g.icoon} kleur={g.kleur} maat={13} taal={taal} />
                    </span>
                    <span className="mail-antwoord-menu-item-tekst"><strong>{g.naam}</strong></span>
                    {inG && <Check size={13} aria-hidden="true" />}
                  </button>
                );
              })}
            </>
          )}

          {onBrugBerichten && (
            <>
              <div className="mail-antwoord-menu-scheider" aria-hidden="true" />
              <div className="mail-antwoord-menu-kop">{t('У простір', 'Naar ruimte')}</div>
              <button
                type="button"
                role="menuitem"
                className="mail-antwoord-menu-item"
                onClick={() => {
                  setMeerOpen(false);
                  void onBrugBerichten('taak', berichten);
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
                  setMeerOpen(false);
                  void onBrugBerichten('agenda', berichten);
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
                  setMeerOpen(false);
                  void onBrugBerichten('notitie', berichten);
                }}
              >
                <span className="mail-antwoord-menu-item-icoon"><FileText size={13} aria-hidden="true" /></span>
                <span className="mail-antwoord-menu-item-tekst"><strong>{t('У Нотатки', 'Naar Notities')}</strong></span>
              </button>
            </>
          )}

          <div className="mail-antwoord-menu-scheider" aria-hidden="true" />
          <div className="mail-antwoord-menu-kop">{t('Файл, друк і адресат', 'Bestand, afdruk & afzender')}</div>
          {onToggleAdresInfo && (
            <button
              type="button"
              role="menuitem"
              className="mail-antwoord-menu-item"
              onClick={() => {
                setMeerOpen(false);
                onToggleAdresInfo();
              }}
            >
              <span className="mail-antwoord-menu-item-icoon"><Info size={13} aria-hidden="true" /></span>
              <span className="mail-antwoord-menu-item-tekst"><strong>{t('Подробиці адресатів (ⓘ)', 'Details geadresseerden (ⓘ)')}</strong></span>
            </button>
          )}
          <button
            type="button"
            role="menuitem"
            disabled={!afzAdres}
            className="mail-antwoord-menu-item"
            onClick={() => {
              setMeerOpen(false);
              if (afzAdres) void schrijfSysteemKlembord(afzAdres);
            }}
          >
            <span className="mail-antwoord-menu-item-icoon"><Copy size={13} aria-hidden="true" /></span>
            <span className="mail-antwoord-menu-item-tekst"><strong>{t('Копіювати адресу відправника', 'E-mail afzender kopiëren')}</strong></span>
          </button>
          <button
            type="button"
            role="menuitem"
            className="mail-antwoord-menu-item"
            onClick={() => {
              setMeerOpen(false);
              voerDrukUit();
            }}
          >
            <span className="mail-antwoord-menu-item-icoon"><Printer size={13} aria-hidden="true" /></span>
            <span className="mail-antwoord-menu-item-tekst"><strong>{t('Друк листа', 'Bericht afdrukken')}</strong></span>
          </button>
          <button
            type="button"
            role="menuitem"
            disabled={!primair}
            className="mail-antwoord-menu-item"
            onClick={() => {
              setMeerOpen(false);
              voerEmlUit();
            }}
          >
            <span className="mail-antwoord-menu-item-icoon"><Download size={13} aria-hidden="true" /></span>
            <span className="mail-antwoord-menu-item-tekst"><strong>{t('Завантажити лист (.eml)', 'Bericht downloaden (.eml)')}</strong></span>
          </button>
          {onSaveBericht && primair && (
            <button
              type="button"
              role="menuitem"
              className="mail-antwoord-menu-item"
              onClick={() => {
                setMeerOpen(false);
                onSaveBericht(primair);
              }}
            >
              <span className="mail-antwoord-menu-item-icoon"><Save size={13} aria-hidden="true" /></span>
              <span className="mail-antwoord-menu-item-tekst"><strong>{t('Зберегти лист у Хмару', 'Bericht opslaan in Cloud')}</strong></span>
            </button>
          )}
        </div>,
        document.body,
      )}
    </div>
  );
}

type UitgeklaptProps = {
  taal: 'uk' | 'nl';
  bericht: MailOndubbeldBericht;
  alleBerichten: readonly MailOndubbeldBericht[];
  groepen?: readonly MailGroepOverzichtRij[];
  lidmaatschapPerGroep?: ReadonlyMap<string, ReadonlySet<string> | readonly string[]>;
  actieveGroep?: MailGroepOverzichtRij | null;
  actieveSubgroep?: MailGroepOverzichtRij | null;
  kanalen: readonly MailKanaalPaspoort[];
  beschikbareLabels?: readonly { id: string; naam: string; kleur?: string }[];
  context?: Record<string, unknown>;
  defaultAccountId?: string;
  density?: 'minimum' | 'normal' | 'detailed' | 'bulky';
  profile?: MailDensityProfile;
  attachmentsByMessage?: Readonly<Record<string, MailAttachment[]>>;
  attachmentCacheScope?: (accountId?: string) => string;
  attachmentCacheVersion?: number;
  zoekTerm?: string;
  externAdresInfoSignal?: number;
  externInlineAntwoordSignaal?: { n: number; modus?: 'afzender' | 'allen' };
  externPrintSignal?: number;
  externEmlSignal?: number;
  toonGroepContextStrook?: boolean;
  standaardOpen?: boolean;
  verbergVensterKnop?: boolean;
  verbergLezerKnop?: boolean;
  verbergKop?: boolean;
  alsIngebedInhoud?: boolean;
  voorgeladenDraad?: readonly MailOndubbeldBericht[];
  nieuwBijOpenen?: (id: string) => boolean;
  autoMarkeerGelezenBijOpen?: boolean;
  opMarkeerGelezen?: (berichtIds: readonly string[]) => void;
  selectieAantal?: number;
  onAntwoordSelectie?: (bericht: MailOndubbeldBericht) => void;
  extraOnderActies?: ReactNode;
  opAttachmentHoverPreview?: (
    messageId: string,
    item: MailAttachment,
    accountId: string,
  ) => Promise<MailAttachmentPreview | null>;
  onActie: (ids: readonly string[], actie: MailVensterActie, targetLabelId?: string) => Promise<void> | void;
  onOpenGroepVenster?: (groepId: string) => void;
  onOpenGroepLezer?: (groepId: string) => void;
  onOpenBerichtInLezer?: (bericht: MailOndubbeldBericht) => void;
  onOpenBerichtInVenster?: (bericht: MailOndubbeldBericht) => void;
  onAntwoordGroep?: (groepId: string, bericht?: MailOndubbeldBericht) => void;
  onAntwoordSubgroep?: (subgroepId: string, bericht?: MailOndubbeldBericht) => void;
  onHerverbindKanaal?: (kanaalSleutel: string, email?: string, aanbieder?: string) => void;
  onOpenAttachment?: (messageId: string, item: MailAttachment, items: MailAttachment[], accountId?: string) => void;
  onSaveAttachment?: (messageId: string, item: MailAttachment, accountId?: string) => void;
  onDownloadAttachment?: (messageId: string, item: MailAttachment, accountId?: string) => void;
  onSaveAlleBijlagen?: (messageId: string, items: MailAttachment[], accountId?: string) => void;
};

export function MailVensterUitgeklaptBericht({
  taal,
  bericht,
  alleBerichten,
  groepen = [],
  lidmaatschapPerGroep,
  actieveGroep = null,
  actieveSubgroep = null,
  kanalen,
  beschikbareLabels = [],
  context,
  defaultAccountId = '',
  density = 'normal',
  profile,
  attachmentsByMessage = {},
  attachmentCacheScope,
  attachmentCacheVersion: _attachmentCacheVersion = 0,
  zoekTerm = '',
  externAdresInfoSignal = 0,
  externInlineAntwoordSignaal,
  externPrintSignal = 0,
  externEmlSignal = 0,
  toonGroepContextStrook = false,
  standaardOpen = true,
  verbergVensterKnop = false,
  verbergLezerKnop = false,
  verbergKop = false,
  alsIngebedInhoud = false,
  voorgeladenDraad,
  nieuwBijOpenen,
  autoMarkeerGelezenBijOpen = false,
  opMarkeerGelezen,
  selectieAantal = 0,
  onAntwoordSelectie,
  extraOnderActies,
  opAttachmentHoverPreview: _opAttachmentHoverPreview,
  onActie,
  onOpenGroepVenster,
  onOpenGroepLezer,
  onOpenBerichtInLezer,
  onOpenBerichtInVenster,
  onAntwoordGroep,
  onAntwoordSubgroep,
  onHerverbindKanaal,
  onOpenAttachment,
  onSaveAttachment,
  onDownloadAttachment,
  onSaveAlleBijlagen,
}: UitgeklaptProps) {
  const nl = taal === 'nl';
  const t = (uk: string, n: string) => (nl ? n : uk);
  const { verzendAliassen } = useMailGroepenWerkruimte();
  const [open, setOpen] = useState(standaardOpen);
  const [detailsPerId, setDetailsPerId] = useState<Record<string, GeladenBerichtDetail>>({});
  const [draadLijst, setDraadLijst] = useState<MailOndubbeldBericht[] | null>(null);
  const [openSubBerichten, setOpenSubBerichten] = useState<Record<string, boolean>>({});
  const [adresInfoOpenId, setAdresInfoOpenId] = useState('');
  const [gekopieerdInfoId, setGekopieerdInfoId] = useState('');
  const [antwoordDoelOpen, setAntwoordDoelOpen] = useState(false);
  const [inlineAntwoord, setInlineAntwoord] = useState<InlineAntwoordStaat | null>(null);
  const [inlineDropActief, setInlineDropActief] = useState(false);
  const [uitgeklapteBijlagenOverride, setUitgeklapteBijlagenOverride] = useState<Record<string, boolean>>({});
  const vorigeBerichtIdRef = useRef(bericht.id);
  const vorigeInlineSigRef = useRef(0);
  const vorigeAdresSigRef = useRef(0);
  const laatstBewaardInlineSigRef = useRef('');
  const inlineHydratedSleutelRef = useRef('');
  const autoGemarkeerdBijOpenRef = useRef('');
  const draadLatchedIdRef = useRef('');
  const draadConceptSleutel = `draad:${bericht.draadId || bericht.id}`;

  const [sessieOngelezenStaat, setSessieOngelezenStaat] = useState<{ ankerId: string; ids: Set<string> }>(() => ({
    ankerId: bericht.id,
    ids: new Set(
      (voorgeladenDraad && voorgeladenDraad.length ? voorgeladenDraad : [bericht])
        // De scheidslijn blijft tijdens deze leessessie staan, ook na opnieuw uitklappen.
        .filter((m) => nieuwBijOpenen?.(m.id) || (m.ongelezen !== undefined ? Boolean(m.ongelezen) : (m.labelIds || []).includes('UNREAD')))
        .map((m) => m.id),
    ),
  }));

  const markeerOngelezenVanLijst = (lijst: readonly MailOndubbeldBericht[]) => {
    if (!opMarkeerGelezen) return;
    const unreadIds = lijst
      .filter((m) => (m.ongelezen !== undefined ? Boolean(m.ongelezen) : (m.labelIds || []).includes('UNREAD')))
      .map((m) => m.id);
    if (unreadIds.length > 0) opMarkeerGelezen(unreadIds);
  };

  useEffect(() => {
    setUitgeklapteBijlagenOverride({});
  }, [profile?.attachmentPresentation]);

  const vensterDichtheidVars = useMemo(() => (
    profile
      ? ({
          '--mail-density-attachment-width': fluidMailLength(profile.attachmentWidth, 'preview'),
          '--mail-density-attachment-preview-height': fluidMailLength(profile.attachmentPreviewHeight, 'preview'),
          '--mail-density-attachment-gap': fluidMailLength(profile.attachmentGap, 'space'),
        } as CSSProperties)
      : undefined
  ), [profile]);

  const reqCtx = useMemo(
    () => (context || mailGroepVerzoekContext()) as Record<string, string>,
    [context],
  );
  const eigenAdressen = useMemo(
    () => new Set(kanalen.map((k) => k.email.toLowerCase()).filter(Boolean)),
    [kanalen],
  );
  const verbondenKanalen = useMemo(
    () => kanalen.filter((k) => k.status === 'verbonden'),
    [kanalen],
  );
  const kanaalPerSleutel = useMemo(
    () => new Map(kanalen.map((k) => [k.sleutel, k])),
    [kanalen],
  );
  const labelPerId = useMemo(
    () => new Map(beschikbareLabels.map((l) => [l.id, l])),
    [beschikbareLabels],
  );

  const gesprekLijst = useMemo(() => {
    const voorgeladenPerId = new Map((voorgeladenDraad || []).map((x) => [x.id, x]));
    if (draadLijst && draadLijst.length > 0) {
      return [...draadLijst]
        .map((m) => {
          const vg = voorgeladenPerId.get(m.id);
          return vg ? { ...m, ongelezen: vg.ongelezen, ster: vg.ster } : m;
        })
        .sort((a, b) => Number(a.ontvangenOp || 0) - Number(b.ontvangenOp || 0));
    }
    if (voorgeladenDraad && voorgeladenDraad.length > 0) {
      return [...voorgeladenDraad].sort((a, b) => Number(a.ontvangenOp || 0) - Number(b.ontvangenOp || 0));
    }
    const targetDraad = bericht.draadId || '';
    const zelfde = targetDraad
      ? alleBerichten.filter((x) => (x.draadId || x.id) === targetDraad)
      : [bericht];
    const lijst = zelfde.length ? [...zelfde] : [bericht];
    if (!lijst.some((x) => x.id === bericht.id)) lijst.push(bericht);
    lijst.sort((a, b) => Number(a.ontvangenOp || 0) - Number(b.ontvangenOp || 0));
    return lijst;
  }, [draadLijst, voorgeladenDraad, alleBerichten, bericht]);

  const laatsteMsg = gesprekLijst[gesprekLijst.length - 1] || bericht;

  const laadEnkelDetail = async (msg: MailOndubbeldBericht) => {
    const cur = detailsPerId[msg.id];
    if (cur && !cur.fout && !cur.laden) return;
    const accScope = msg.accountSleutel.startsWith('google:')
      ? msg.accountSleutel.slice(7) || defaultAccountId
      : msg.accountSleutel;
    setDetailsPerId((p) => ({
      ...p,
      [msg.id]: {
        laden: true,
        tekst: msg.uittreksel || '',
        van: msg.van,
        aan: msg.aan,
        cc: msg.cc || '',
        onderwerp: msg.onderwerp,
        ontvangenOp: msg.ontvangenOp,
        attachments: attachmentsByMessage[`${accScope}:${msg.id}`] || [],
        labelIds: msg.labelIds ? [...msg.labelIds] : undefined,
      },
    }));
    try {
      if (msg.accountSleutel.startsWith('google:') && !msg.id.startsWith('imap-uid:')) {
        const resp = await api.post('/api/owner/mail/google-suite/message', {
          ...reqCtx,
          accountId: accScope,
          messageId: msg.id,
        });
        const d = (resp.data?.message || {}) as {
          plainText?: string;
          from?: string;
          to?: string;
          cc?: string;
          subject?: string;
          receivedAt?: number;
          attachments?: MailAttachment[];
          labelIds?: string[];
        };
        setDetailsPerId((p) => ({
          ...p,
          [msg.id]: {
            laden: false,
            tekst: d.plainText || msg.uittreksel || '',
            van: d.from || msg.van,
            aan: d.to || msg.aan,
            cc: d.cc || msg.cc || '',
            onderwerp: d.subject || msg.onderwerp,
            ontvangenOp: d.receivedAt || msg.ontvangenOp,
            attachments: d.attachments || attachmentsByMessage[`${accScope}:${msg.id}`] || [],
            kanaalStatus: msg.kanaalStatus,
            labelIds: d.labelIds || (msg.labelIds ? [...msg.labelIds] : undefined),
          },
        }));
        return;
      }
      const resp = await api.post('/api/owner/mail/postvak/bericht', {
        ...reqCtx,
        kanaalSleutel: msg.accountSleutel,
        berichtId: msg.id,
      });
      const br = resp.data?.bericht as {
        tekst?: string;
        van?: string;
        aan?: string;
        cc?: string;
        onderwerp?: string;
        datum?: number;
      } | undefined;
      setDetailsPerId((p) => ({
        ...p,
        [msg.id]: {
          laden: false,
          tekst: br?.tekst || msg.uittreksel || '',
          van: br?.van || msg.van,
          aan: br?.aan || msg.aan,
          cc: br?.cc || msg.cc || '',
          onderwerp: br?.onderwerp || msg.onderwerp,
          ontvangenOp: br?.datum || msg.ontvangenOp,
          attachments: attachmentsByMessage[`${accScope}:${msg.id}`] || [],
          kanaalStatus: msg.kanaalStatus,
          labelIds: msg.labelIds ? [...msg.labelIds] : undefined,
        },
      }));
    } catch {
      setDetailsPerId((p) => ({
        ...p,
        [msg.id]: {
          laden: false,
          tekst: msg.uittreksel || '',
          van: msg.van,
          aan: msg.aan,
          cc: msg.cc || '',
          onderwerp: msg.onderwerp,
          ontvangenOp: msg.ontvangenOp,
          attachments: attachmentsByMessage[`${accScope}:${msg.id}`] || [],
          labelIds: msg.labelIds ? [...msg.labelIds] : undefined,
        },
      }));
    }
  };

  const laadDraadEnBerichten = async (focus: MailOndubbeldBericht) => {
    if (focus.accountSleutel.startsWith('google:') && focus.draadId && !focus.id.startsWith('imap-uid:')) {
      const accId = focus.accountSleutel.slice(7) || defaultAccountId;
      try {
        const resp = await api.post('/api/owner/mail/google-suite/thread', {
          ...reqCtx,
          accountId: accId,
          threadId: focus.draadId,
        });
        const rawMsgs = Array.isArray(resp.data?.messages) ? resp.data.messages : [];
        if (rawMsgs.length > 0) {
          const patch: Record<string, GeladenBerichtDetail> = {};
          const synth: MailOndubbeldBericht[] = [];
          for (const raw of rawMsgs as Array<{
            id: string;
            threadId?: string;
            subject?: string;
            from?: string;
            to?: string;
            cc?: string;
            receivedAt?: number;
            snippet?: string;
            plainText?: string;
            unread?: boolean;
            starred?: boolean;
            labelIds?: string[];
            attachments?: MailAttachment[];
          }>) {
            if (!raw?.id) continue;
            const lbls = Array.isArray(raw.labelIds) ? raw.labelIds : focus.labelIds || ['INBOX'];
            const isUnread = typeof raw.unread === 'boolean' ? raw.unread : lbls.includes('UNREAD');
            const isStarred = typeof raw.starred === 'boolean' ? raw.starred : lbls.includes('STARRED');
            patch[raw.id] = {
              laden: false,
              tekst: raw.plainText || raw.snippet || '',
              van: raw.from || focus.van,
              aan: raw.to || focus.aan,
              cc: raw.cc || '',
              onderwerp: raw.subject || focus.onderwerp,
              ontvangenOp: Number(raw.receivedAt || focus.ontvangenOp || 0),
              attachments: raw.attachments || attachmentsByMessage[`${accId}:${raw.id}`] || [],
              kanaalStatus: focus.kanaalStatus,
              labelIds: [...lbls],
            };
            synth.push({
              ...focus,
              id: raw.id,
              draadId: raw.threadId || focus.draadId,
              van: raw.from || focus.van,
              aan: raw.to || focus.aan,
              cc: raw.cc || '',
              onderwerp: raw.subject || focus.onderwerp,
              uittreksel: raw.snippet || raw.plainText || '',
              ontvangenOp: Number(raw.receivedAt || focus.ontvangenOp || 0),
              ongelezen: isUnread,
              ster: isStarred,
              heeftBijlage: Boolean(raw.attachments?.length),
              labelIds: lbls,
              uitgaand: lbls.includes('SENT'),
            });
          }
          synth.sort((a, b) => Number(a.ontvangenOp || 0) - Number(b.ontvangenOp || 0));
          setDetailsPerId((p) => ({ ...p, ...patch }));
          setDraadLijst(synth);
          return;
        }
      } catch {
        // Запасний шлях через поодиноке завантаження нижче
      }
    }
    for (const m of gesprekLijst) void laadEnkelDetail(m);
  };

  useEffect(() => {
    if (vorigeBerichtIdRef.current !== bericht.id) {
      vorigeBerichtIdRef.current = bericht.id;
      draadLatchedIdRef.current = '';
      inlineHydratedSleutelRef.current = '';
      laatstBewaardInlineSigRef.current = '';
      autoGemarkeerdBijOpenRef.current = '';
      setDraadLijst(null);
      setOpenSubBerichten({});
      setAdresInfoOpenId('');
      setAntwoordDoelOpen(false);
      setInlineAntwoord(null);
      setSessieOngelezenStaat({
        ankerId: bericht.id,
        ids: new Set(
          gesprekLijst
            .filter((m) => (m.ongelezen !== undefined ? Boolean(m.ongelezen) : (m.labelIds || []).includes('UNREAD')))
            .map((m) => m.id),
        ),
      });
    }
    if (open) void laadDraadEnBerichten(bericht);
  }, [bericht.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!draadLijst?.length || draadLatchedIdRef.current === bericht.id) return;
    draadLatchedIdRef.current = bericht.id;
    const nieuwUnread = draadLijst
      .filter((m) => (m.ongelezen !== undefined ? Boolean(m.ongelezen) : (m.labelIds || []).includes('UNREAD')))
      .map((m) => m.id);
    if (!nieuwUnread.length) return;
    setSessieOngelezenStaat((cur) => {
      const ids = cur.ankerId === bericht.id ? new Set(cur.ids) : new Set<string>();
      for (const id of nieuwUnread) ids.add(id);
      return { ankerId: bericht.id, ids };
    });
  }, [bericht.id, draadLijst]);

  useEffect(() => {
    if (!autoMarkeerGelezenBijOpen || !open || !opMarkeerGelezen) return;
    if (autoGemarkeerdBijOpenRef.current === bericht.id) return;
    const unreadIds = gesprekLijst
      .filter((m) => (m.ongelezen !== undefined ? Boolean(m.ongelezen) : (m.labelIds || []).includes('UNREAD')))
      .map((m) => m.id);
    if (!unreadIds.length) return;
    autoGemarkeerdBijOpenRef.current = bericht.id;
    opMarkeerGelezen(unreadIds);
  }, [autoMarkeerGelezenBijOpen, open, bericht.id, gesprekLijst, opMarkeerGelezen]);

  useEffect(() => {
    if (inlineHydratedSleutelRef.current === draadConceptSleutel) return;
    inlineHydratedSleutelRef.current = draadConceptSleutel;
    const c = mailVerenigdConceptBeheer.zoekConceptVoorSleutel(draadConceptSleutel);
    if (!c) return;
    const hersteld: InlineAntwoordStaat = {
      open: true,
      conceptId: c.id,
      modus: c.doel === 'allen' ? 'allen' : 'afzender',
      doelBerichtId: c.berichtIds[0] || laatsteMsg.id,
      tekst: c.html || '',
      kanaalSleutel: c.vasteAfzenderKanaal || '',
      to: c.to,
      cc: c.cc,
      bcc: c.bcc,
      ontvangerAangepast: Boolean(c.ontvangerAangepast || c.cc || c.bcc),
      onderwerp: c.onderwerp || '',
      bewaarDraadOnderwerp: c.bewaarDraadOnderwerp,
      bijlagen: c.bijlagen.length ? [...c.bijlagen] : [],
    };
    laatstBewaardInlineSigRef.current = JSON.stringify([
      hersteld.conceptId,
      hersteld.to || '',
      hersteld.cc || '',
      hersteld.bcc || '',
      Boolean(hersteld.ontvangerAangepast),
      hersteld.onderwerp || '',
      hersteld.bewaarDraadOnderwerp ?? true,
      hersteld.tekst || '',
      hersteld.kanaalSleutel || '',
      hersteld.bijlagen?.length || 0,
    ]);
    setInlineAntwoord(hersteld);
  }, [draadConceptSleutel]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!inlineAntwoord) return;
    const sig = JSON.stringify([
      inlineAntwoord.conceptId,
      inlineAntwoord.to || '',
      inlineAntwoord.cc || '',
      inlineAntwoord.bcc || '',
      Boolean(inlineAntwoord.ontvangerAangepast),
      inlineAntwoord.onderwerp || '',
      inlineAntwoord.bewaarDraadOnderwerp ?? true,
      inlineAntwoord.tekst || '',
      inlineAntwoord.kanaalSleutel || '',
      inlineAntwoord.bijlagen?.length || 0,
    ]);
    if (laatstBewaardInlineSigRef.current === sig) return;
    const heeftIets = Boolean(
      inlineAntwoord.ontvangerAangepast
      || (inlineAntwoord.cc || '').trim()
      || (inlineAntwoord.bcc || '').trim()
      || heeftRijkeInhoud(inlineAntwoord.tekst)
      || (inlineAntwoord.bijlagen?.length || 0) > 0
      || (inlineAntwoord.onderwerp || '').trim(),
    );
    if (!heeftIets) return;
    laatstBewaardInlineSigRef.current = sig;
    const acc = bericht.accountSleutel.startsWith('google:')
      ? bericht.accountSleutel.slice(7) || defaultAccountId
      : defaultAccountId;
    const cleanSubj = normaliseerAntwoordOnderwerp(bericht.onderwerp || '', true);
    mailVerenigdConceptBeheer.slaConceptOp(
      {
        id: inlineAntwoord.conceptId,
        sleutel: draadConceptSleutel,
        titel: bericht.onderwerp || t('Відповідь на лист', 'Antwoord op bericht'),
        bronSoort: 'draad',
        doel: inlineAntwoord.modus === 'allen' ? 'allen' : 'bericht',
        groepId: actieveGroep?.id || '',
        subgroepId: actieveSubgroep?.id || '',
        berichtIds: [inlineAntwoord.doelBerichtId || bericht.id],
        draadIds: bericht.draadId ? [bericht.draadId] : [],
        to: inlineAntwoord.to || '',
        cc: inlineAntwoord.cc || '',
        bcc: inlineAntwoord.bcc || '',
        ontvangerAangepast: Boolean(inlineAntwoord.ontvangerAangepast || (inlineAntwoord.cc || '').trim() || (inlineAntwoord.bcc || '').trim()),
        onderwerp: schoonVerontreinigdeGroepOnderwerp(inlineAntwoord.onderwerp || ''),
        bewaarDraadOnderwerp: inlineAntwoord.bewaarDraadOnderwerp ?? true,
        onderwerpPils: cleanSubj ? [cleanSubj] : [],
        html: inlineAntwoord.tekst || '',
        plainText: platteTekstUitHtmlSnel(inlineAntwoord.tekst || ''),
        vasteAfzenderKanaal: inlineAntwoord.kanaalSleutel || '',
        accountId: acc,
        bijlagen: inlineAntwoord.bijlagen || [],
      },
      {
        forceerServerNu: Boolean(inlineAntwoord.ontvangerAangepast && !heeftRijkeInhoud(inlineAntwoord.tekst)),
        spiegelGroepWerkStaat: false,
      },
    );
  }, [inlineAntwoord, draadConceptSleutel, bericht.id, bericht.draadId, bericht.onderwerp, bericht.accountSleutel, defaultAccountId, actieveGroep?.id, actieveSubgroep?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!externAdresInfoSignal || externAdresInfoSignal === vorigeAdresSigRef.current) return;
    vorigeAdresSigRef.current = externAdresInfoSignal;
    setOpen(true);
    setOpenSubBerichten((p) => ({ ...p, [laatsteMsg.id]: true }));
    void laadEnkelDetail(laatsteMsg);
    setAdresInfoOpenId((cur) => (cur === laatsteMsg.id ? '' : laatsteMsg.id));
  }, [externAdresInfoSignal]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const sig = externInlineAntwoordSignaal?.n || 0;
    if (!sig || sig === vorigeInlineSigRef.current) return;
    vorigeInlineSigRef.current = sig;
    const doel = [...gesprekLijst].reverse().find((m) => !m.uitgaand) || laatsteMsg;
    openInline(doel, externInlineAntwoordSignaal?.modus || 'afzender');
  }, [externInlineAntwoordSignaal?.n]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!externPrintSignal) return;
    try {
      openMailReaderDocument(
        taal,
        gesprekLijst.map((m) => {
          const d = detailsPerId[m.id];
          return {
            id: m.id,
            subject: d?.onderwerp || m.onderwerp || '',
            from: d?.van || m.van || '',
            to: d?.aan || m.aan || m.accountAdres || '',
            cc: d?.cc || m.cc || '',
            receivedAt: d?.ontvangenOp || m.ontvangenOp || Date.now(),
            plainText: d?.tekst || m.uittreksel || '',
            snippet: m.uittreksel || '',
            attachments: (d?.attachments || []).map((a) => ({ filename: a.filename, sizeBytes: a.sizeBytes })),
          };
        }),
        'print',
      );
    } catch {
      // Безпечно для ізольованих середовищ
    }
  }, [externPrintSignal]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!externEmlSignal) return;
    const d = detailsPerId[laatsteMsg.id];
    downloadBerichtAlsEml(laatsteMsg, d?.tekst);
  }, [externEmlSignal]); // eslint-disable-line react-hooks/exhaustive-deps

  const leesMsgMeta = (msg: MailOndubbeldBericht) => {
    const mDet = detailsPerId[msg.id];
    const mAcc = msg.accountSleutel.startsWith('google:')
      ? msg.accountSleutel.slice(7) || defaultAccountId
      : msg.accountSleutel;
    const mAtts = mDet?.attachments?.length
      ? mDet.attachments
      : attachmentsByMessage[`${mAcc}:${msg.id}`] || [];
    const mVan = mDet?.van || msg.van || '';
    const mAan = mDet?.aan || msg.aan || msg.accountAdres || '';
    const mCc = mDet?.cc || msg.cc || '';
    const afz = splitsAfzender(mVan);
    const afzNaam = afz.naam || afz.adres || t('Невідомий відправник', 'Onbekende afzender');
    const afzEmail = afz.adres || adresVan(mVan) || mVan;
    const msgKanalen: KanaalBadgeDoel[] = (
      msg.ontvangenOpKanalen?.length
        ? msg.ontvangenOpKanalen
        : [
            {
              kanaalSleutel: msg.accountSleutel,
              accountId: mAcc,
              email: msg.accountAdres,
              merk: msg.merk || 'gmail',
              aanbieder: msg.aanbieder || 'Gmail',
              status: msg.kanaalStatus || 'verbonden',
            },
          ]
    ) as KanaalBadgeDoel[];
    const ontkoppeldKanalen = msgKanalen.filter((k) => k.status !== 'verbonden');
    return { mDet, mAcc, mAtts, mVan, mAan, mCc, afzNaam, afzEmail, msgKanalen, ontkoppeldKanalen };
  };

  const bouwCategorieChips = (): CategorieChip[] => {
    const lblSet = new Set<string>();
    let enigeOngelezen = false;
    let enigeSter = false;
    let enigeIn = false;
    let enigeUit = false;
    for (const m of gesprekLijst) {
      const mDet = detailsPerId[m.id];
      const lbls = mDet?.labelIds || m.labelIds || [];
      const isUnread = m.ongelezen !== undefined ? Boolean(m.ongelezen) : lbls.includes('UNREAD');
      if (isUnread) enigeOngelezen = true;
      if (m.ster || lbls.includes('STARRED')) enigeSter = true;
      if (m.uitgaand || lbls.includes('SENT')) enigeUit = true;
      for (const l of lbls) {
        lblSet.add(l);
        if (l === 'INBOX') enigeIn = true;
      }
    }
    const chips: CategorieChip[] = [];
    if (lblSet.has('IMPORTANT')) chips.push({ sleutel: 'IMPORTANT', label: t('Важливе', 'Belangrijk'), toon: 'important' });
    if (enigeOngelezen) chips.push({ sleutel: 'UNREAD', label: t('Непрочитане', 'Ongelezen'), toon: 'unread' });
    if (enigeSter) chips.push({ sleutel: 'STARRED', label: t('Із зірочкою', 'Met ster'), toon: 'star' });
    for (const lid of lblSet) {
      if (['INBOX', 'SENT', 'UNREAD', 'STARRED', 'IMPORTANT', 'TRASH', 'SPAM', 'DRAFT', 'CATEGORY_PERSONAL'].includes(lid)) continue;
      const lbl = labelPerId.get(lid);
      chips.push({ sleutel: lid, label: lbl?.naam || lid, toon: 'label', kleur: lbl?.kleur });
    }
    if (enigeIn && chips.length < 3) chips.push({ sleutel: 'INBOX', label: t('Вхідні', 'Postvak IN'), toon: 'folder' });
    if (enigeUit && chips.length < 4) chips.push({ sleutel: 'SENT', label: t('Надіслані', 'Verzonden'), toon: 'folder' });
    return chips;
  };

  const bouwInlineOntvangers = (
    doelMsg: MailOndubbeldBericht,
    modus: 'afzender' | 'allen',
  ): { toList: string[]; ccList: string[] } => {
    const pickFormatted = (raw: string) => {
      const p = trekAdresEnNaam(raw);
      return p.email ? verrijkOntvangerMetNaam(p.email, p.naam) : '';
    };
    const pickEmail = (raw: string) => trekAdresEnNaam(raw).email;
    if (modus === 'afzender') {
      const afzEmail = pickEmail(doelMsg.van);
      if (afzEmail && !eigenAdressen.has(afzEmail)) return { toList: [pickFormatted(doelMsg.van)], ccList: [] };
      const aanEmail = pickEmail(doelMsg.aan);
      return { toList: aanEmail && !eigenAdressen.has(aanEmail) ? [pickFormatted(doelMsg.aan)] : [], ccList: [] };
    }
    const perEmail = new Map<string, string>();
    for (const m of gesprekLijst) {
      const d = detailsPerId[m.id];
      for (const item of ontleedOntvangerTekst(`${d?.van || m.van},${d?.aan || m.aan},${d?.cc || m.cc || ''}`)) {
        if (!item.geldig || eigenAdressen.has(item.email)) continue;
        const fmt = verrijkOntvangerMetNaam(item.email, item.naam);
        if (!perEmail.has(item.email) || item.naam) perEmail.set(item.email, fmt);
      }
    }
    const lijst = [...perEmail.values()];
    return { toList: lijst.slice(0, 1), ccList: lijst.slice(1) };
  };

  const openInline = (doelMsg: MailOndubbeldBericht, modus: 'afzender' | 'allen') => {
    setOpen(true);
    setOpenSubBerichten((p) => ({ ...p, [doelMsg.id]: true }));
    void laadEnkelDetail(doelMsg);
    markeerOngelezenVanLijst([doelMsg]);
    const standaardKanaal = bepaalStandaardAfzenderVoorBericht({
      bericht: doelMsg,
      groepId: actieveSubgroep?.id || actieveGroep?.id || '',
      kanalen,
      aliassen: verzendAliassen,
      fallbackKanaalSleutel: verbondenKanalen[0]?.sleutel || '',
    });
    const initOntv = bouwInlineOntvangers(doelMsg, modus);
    const aanvulActief = mailVerenigdConceptBeheer.momentopname().aanvulModus;
    const bewaard = mailVerenigdConceptBeheer.zoekConceptVoorSleutel(draadConceptSleutel);
    setInlineAntwoord((prev) => {
      const basisTo = prev?.to ?? bewaard?.to ?? '';
      const basisCc = prev?.cc ?? bewaard?.cc ?? '';
      const basisBcc = prev?.bcc ?? bewaard?.bcc ?? '';
      const basisTekst = prev?.tekst || bewaard?.html || '';
      const basisBijl = prev?.bijlagen ?? bewaard?.bijlagen ?? [];
      const basisAangepast = Boolean(
        prev?.ontvangerAangepast
        || bewaard?.ontvangerAangepast
        || basisCc.trim()
        || basisBcc.trim()
        || heeftRijkeInhoud(basisTekst)
        || basisBijl.length > 0,
      );
      if (aanvulActief && basisAangepast) {
        const bekendSet = new Set(
          ontleedOntvangerTekst(`${basisTo},${basisCc},${basisBcc}`).map((x) => x.email.toLowerCase()),
        );
        const samengevoegdTo = voegOntvangerTekstenSamen(basisTo, initOntv.toList.join(', '), bekendSet);
        for (const it of ontleedOntvangerTekst(samengevoegdTo)) bekendSet.add(it.email.toLowerCase());
        const samengevoegdCc = modus === 'allen'
          ? voegOntvangerTekstenSamen(basisCc, initOntv.ccList.join(', '), bekendSet)
          : basisCc;
        return {
          open: true,
          conceptId: prev?.conceptId || bewaard?.id || normaliseerConceptLokaalId(),
          modus,
          doelBerichtId: doelMsg.id,
          tekst: basisTekst,
          kanaalSleutel: prev?.kanaalSleutel || bewaard?.vasteAfzenderKanaal || standaardKanaal,
          to: samengevoegdTo,
          cc: samengevoegdCc,
          bcc: basisBcc,
          ontvangerAangepast: true,
          onderwerp: prev?.onderwerp ?? bewaard?.onderwerp ?? '',
          bewaarDraadOnderwerp: prev?.bewaarDraadOnderwerp ?? bewaard?.bewaarDraadOnderwerp ?? true,
          bijlagen: basisBijl,
        };
      }
      return {
        open: true,
        conceptId: prev?.conceptId || bewaard?.id || normaliseerConceptLokaalId(),
        modus,
        doelBerichtId: doelMsg.id,
        tekst: basisTekst,
        kanaalSleutel: prev?.kanaalSleutel || bewaard?.vasteAfzenderKanaal || standaardKanaal,
        to: initOntv.toList.join(', '),
        cc: initOntv.ccList.join(', '),
        bcc: prev?.bcc || '',
        ontvangerAangepast: Boolean(prev?.ontvangerAangepast || basisCc || basisBcc),
        onderwerp: prev?.onderwerp ?? bewaard?.onderwerp ?? '',
        bewaarDraadOnderwerp: prev?.bewaarDraadOnderwerp ?? bewaard?.bewaarDraadOnderwerp ?? true,
        bijlagen: basisBijl,
      };
    });
  };

  const verzendInline = async (doelMsg: MailOndubbeldBericht) => {
    const inlineBijl = inlineAntwoord?.bijlagen || [];
    if (!inlineAntwoord || inlineAntwoord.bezig) return;
    if (!heeftRijkeInhoud(inlineAntwoord.tekst) && !inlineBijl.length) {
      setInlineAntwoord({ ...inlineAntwoord, fout: t('Напишіть текст відповіді.', 'Schrijf eerst uw antwoord.') });
      return;
    }
    const fallbackOntv = bouwInlineOntvangers(doelMsg, inlineAntwoord.modus);
    const toRaw = inlineAntwoord.to !== undefined ? inlineAntwoord.to : fallbackOntv.toList.join(', ');
    const ccRaw = inlineAntwoord.cc !== undefined ? inlineAntwoord.cc : fallbackOntv.ccList.join(', ');
    const bccRaw = inlineAntwoord.bcc || '';
    const toList = ontleedOntvangerTekst(toRaw).map((x) => x.email).filter(Boolean);
    const ccList = ontleedOntvangerTekst(ccRaw).map((x) => x.email).filter(Boolean);
    const bccList = ontleedOntvangerTekst(bccRaw).map((x) => x.email).filter(Boolean);
    if (!toList.length && !ccList.length && !bccList.length) {
      setInlineAntwoord({ ...inlineAntwoord, fout: t('Не знайдено зовнішню адресу отримувача.', 'Geen extern adres gevonden.') });
      return;
    }
    const afzKeuze = ontcijferAfzenderKeuze(inlineAntwoord.kanaalSleutel, kanalen, verzendAliassen);
    const gekozenKanaal =
      (afzKeuze.kanaal && afzKeuze.kanaal.status === 'verbonden' ? afzKeuze.kanaal : null)
      || (doelMsg.kanaalStatus === 'verbonden' ? kanaalPerSleutel.get(doelMsg.accountSleutel) || null : null)
      || verbondenKanalen[0]
      || null;
    if (!gekozenKanaal) {
      setInlineAntwoord({ ...inlineAntwoord, fout: t('Перепідключіть канал перед відправкою.', 'Koppel het kanaal opnieuw.') });
      return;
    }
    setInlineAntwoord({ ...inlineAntwoord, bezig: true, fout: '', ok: '' });
    try {
      const rawSubj = (inlineAntwoord.onderwerp || '').trim();
      const subjBron = rawSubj || doelMsg.onderwerp || '';
      const subject = normaliseerAntwoordOnderwerp(subjBron, true) || `Re: ${doelMsg.onderwerp || ''}`;
      const platteTekst = platteTekstUitHtml(inlineAntwoord.tekst) || inlineBijl.map((b) => b.filename).join(', ') || subject;
      const rijkeHtml = heeftRijkeInhoud(inlineAntwoord.tekst)
        ? inlineAntwoord.tekst
        : `<p>${platteTekst.replace(/</g, '&lt;').replace(/\n/g, '<br>')}</p>`;
      await sendRemote(
        { ...reqCtx, ...(doelMsg.draadId ? { threadId: doelMsg.draadId } : {}) } as {
          service: string;
          tabContext: string;
          sourceOrigin: string;
        },
        {
          accountId: gekozenKanaal.sleutel,
          localId: inlineAntwoord.conceptId || `wv-inline-${bericht.id}-${Date.now()}`,
          to: toList.join(', '),
          cc: ccList.join(', '),
          bcc: bccList.join(', '),
          subject,
          plainText: platteTekst,
          html: rijkeHtml,
          ...(afzKeuze.fromAliasEmail
            ? {
                fromAliasEmail: afzKeuze.fromAliasEmail,
                ...(afzKeuze.fromDisplayName ? { fromDisplayName: afzKeuze.fromDisplayName } : {}),
              }
            : {}),
          attachments: inlineBijl.map((b) => ({
            filename: b.filename,
            contentType: b.contentType,
            data: b.data,
          })),
        },
        `wv-inline-${Date.now()}`,
      );
      if (inlineAntwoord.conceptId) {
        mailVerenigdConceptBeheer.wisConcept(inlineAntwoord.conceptId);
      }
      laatstBewaardInlineSigRef.current = '';
      setInlineAntwoord({
        ...inlineAntwoord,
        conceptId: normaliseerConceptLokaalId(),
        bezig: false,
        tekst: '',
        bijlagen: [],
        ontvangerAangepast: false,
        ok: t(`Надіслано → ${[...toList, ...ccList, ...bccList].join(', ')}`, `Verzonden → ${[...toList, ...ccList, ...bccList].join(', ')}`),
        fout: '',
      });
      mailGroepenWerkruimteBeheer.vraagHerlaad();
    } catch {
      setInlineAntwoord({ ...inlineAntwoord, bezig: false, fout: t('Не вдалося надіслати відповідь.', 'Verzenden mislukt.') });
    }
  };

  const renderAdresInfo = (msg: MailOndubbeldBericht, meta: ReturnType<typeof leesMsgMeta>) => (
    <div className="mail-groep-lezer-adres-info" data-mail-adres-info="1" role="region" aria-label={t('Інформація про адресата', 'Gegevens van geadresseerde')}>
      <div className="mail-gl-adres-info-rij">
        <span>{t('Від', 'Van')}:</span>
        <strong>{meta.mVan}</strong>
        <button
          type="button"
          className="mail-wv-mini-pil"
          onClick={() => {
            void schrijfSysteemKlembord(meta.afzEmail || meta.mVan);
            setGekopieerdInfoId(msg.id);
            window.setTimeout(() => setGekopieerdInfoId((x) => (x === msg.id ? '' : x)), 2000);
          }}
        >
          <Copy size={11} aria-hidden="true" />
          <span>{gekopieerdInfoId === msg.id ? t('Скопійовано', 'Gekopieerd') : t('Копіювати email', 'E-mail kopiëren')}</span>
        </button>
      </div>
      <div className="mail-gl-adres-info-rij">
        <span>{t('Кому', 'Aan')}:</span>
        <span>{meta.mAan || msg.accountAdres}</span>
      </div>
      {meta.mCc && (
        <div className="mail-gl-adres-info-rij">
          <span>{t('Копія', 'CC')}:</span>
          <span>{meta.mCc}</span>
        </div>
      )}
      <div className="mail-gl-adres-info-rij">
        <span>{t('Дата', 'Datum')}:</span>
        <span>{korteDatumTijd(meta.mDet?.ontvangenOp || msg.ontvangenOp, nl)}</span>
      </div>
      <div className="mail-gl-adres-info-rij">
        <span>{t('Канал', 'Kanaal')}:</span>
        <span>{msg.aanbieder} ({msg.accountAdres})</span>
      </div>
    </div>
  );

  const voegBijlageBijInline = async (msg: MailOndubbeldBericht, item: MailAttachment, mAcc: string, scope: string) => {
    try {
      const bron = await laadBijlageBlobVeilig({
        context: reqCtx,
        accountId: mAcc,
        cacheAccountId: scope,
        messageId: msg.id,
        item,
      });
      const data = await leesBase64(bron.blob);
      const nieuwItem: MailBijlageOpstelItem = {
        id: `vk-${msg.id}-${item.providerAttachmentId}-${Date.now().toString(36)}`.slice(0, 120),
        filename: bron.filename,
        contentType: bron.contentType,
        bytes: bron.sizeBytes,
        data,
        blob: bron.blob,
      };
      setInlineAntwoord((prev) => {
        const curBijl = prev?.bijlagen || [];
        const naast = curBijl.some((x) => x.filename === nieuwItem.filename && x.bytes === nieuwItem.bytes)
          ? curBijl
          : [...curBijl, nieuwItem];
        if (prev) {
          return { ...prev, open: true, bijlagen: naast, ok: '', fout: '' };
        }
        return {
          open: true,
          conceptId: normaliseerConceptLokaalId(),
          modus: 'afzender',
          doelBerichtId: msg.id,
          tekst: '',
          kanaalSleutel: bepaalStandaardAfzenderVoorBericht({
            bericht: msg,
            groepId: actieveSubgroep?.id || actieveGroep?.id || '',
            kanalen,
            aliassen: verzendAliassen,
            fallbackKanaalSleutel: actieveGroep?.standaardKanaalSleutel || '',
          }),
          bijlagen: naast,
        };
      });
    } catch {}
  };

  const renderBijlagen = (msg: MailOndubbeldBericht, mAtts: MailAttachment[], mAcc: string) => {
    if (!mAtts.length || (profile && profile.showAttachments === false)) return null;
    const speldStandaard = profile?.attachmentPresentation !== 'indicator';
    const bijlagenOpen = uitgeklapteBijlagenOverride[msg.id] ?? speldStandaard;
    const kaartPresentatie: 'compact' | 'preview' = profile?.attachmentPresentation === 'compact' ? 'compact' : 'preview';
    const scope = attachmentCacheScope ? attachmentCacheScope(mAcc) : `acct:${mAcc}`;
    const eenrichting = isEenrichtingsAfzender(detailsPerId[msg.id]?.van || msg.van);
    return (
      <div className="mail-groep-lezer-bijlagen">
        <div className="mail-venster-bijlagen-alles">
          <button
            type="button"
            className={`mail-bijlage-speld-pil${bijlagenOpen ? ' is-open' : ''}`}
            data-venster-speld-toggle="1"
            aria-expanded={bijlagenOpen}
            onClick={() => setUitgeklapteBijlagenOverride((cur) => ({ ...cur, [msg.id]: !(cur[msg.id] ?? speldStandaard) }))}
          >
            <Paperclip size={12} aria-hidden="true" />
            <span>{t(`Вкладення (${mAtts.length})`, `Bijlagen (${mAtts.length})`)}</span>
          </button>
          {bijlagenOpen && mAtts.length > 1 && onSaveAlleBijlagen && (
            <button
              type="button"
              className="mail-wv-mini-pil"
              onClick={() => onSaveAlleBijlagen(msg.id, mAtts, mAcc)}
            >
              <Files size={12} aria-hidden="true" />
              <span>{t(`Зберегти всі вкладення (${mAtts.length})`, `Alle bijlagen opslaan (${mAtts.length})`)}</span>
            </button>
          )}
        </div>
        {bijlagenOpen && (
          <div className="google-mail-reader-attachments cards">
            <Suspense fallback={null}>
            {mAtts.map((item) => (
              <MailAttachmentCard
                key={`${msg.id}:${item.providerAttachmentId}:${item.filename}`}
                lang={taal}
                item={item}
                density={density}
                presentation={kaartPresentatie}
                showName={profile?.showAttachmentName ?? true}
                showSize={profile?.showAttachmentSize ?? true}
                context={reqCtx}
                accountId={mAcc}
                cacheAccountId={scope}
                messageId={msg.id}
                subject={detailsPerId[msg.id]?.onderwerp || msg.onderwerp}
                onOpen={() => onOpenAttachment?.(msg.id, item, mAtts, mAcc)}
                onSave={() => onSaveAttachment?.(msg.id, item, mAcc)}
                onDownload={() => onDownloadAttachment?.(msg.id, item, mAcc)}
                onWindow={() =>
                  void openMailBijlageInVenster({
                    context: reqCtx,
                    accountId: mAcc,
                    cacheAccountId: scope,
                    messageId: msg.id,
                    item,
                    taal,
                  })
                }
                onAddToReply={
                  eenrichting
                    ? undefined
                    : () => void voegBijlageBijInline(msg, item, mAcc, scope)
                }
                onForward={() =>
                  void stuurMailBijlageDoorAlsNieuwBericht({
                    context: reqCtx,
                    accountId: mAcc,
                    cacheAccountId: scope,
                    messageId: msg.id,
                    item,
                    subject: detailsPerId[msg.id]?.onderwerp || msg.onderwerp,
                    taal,
                  })
                }
              />
            ))}
            </Suspense>
          </div>
        )}
      </div>
    );
  };

  const laatsteMeta = leesMsgMeta(laatsteMsg);
  const categorieChips = bouwCategorieChips();
  const doelVoorInline =
    (inlineAntwoord?.doelBerichtId && gesprekLijst.find((m) => m.id === inlineAntwoord.doelBerichtId))
    || [...gesprekLijst].reverse().find((m) => !m.uitgaand)
    || laatsteMsg;
  const inlineDoelNaam = korteAfzender(doelVoorInline.van);
  const inlineOntv = bouwInlineOntvangers(doelVoorInline, inlineAntwoord?.modus || 'afzender');
  const alleHistorieOpen =
    gesprekLijst.length > 1 &&
    gesprekLijst.every((m) => openSubBerichten[m.id] ?? (Boolean(m.ongelezen) || m.id === laatsteMsg.id || m.id === bericht.id));

  const kaartAttAantal = gesprekLijst.reduce((s, m) => s + leesMsgMeta(m).mAtts.length, 0) || (bericht.heeftBijlage ? 1 : 0);
  const sessieOngelezenMatch = sessieOngelezenStaat.ankerId === bericht.id ? sessieOngelezenStaat.ids : null;
  const eersteOngelezenIdx = gesprekLijst.findIndex(
    (m) => Boolean(m.ongelezen) || Boolean(sessieOngelezenMatch?.has(m.id)),
  );
  const ongelezenInDraad = gesprekLijst.filter((m) => Boolean(m.ongelezen)).length || (sessieOngelezenMatch?.size || 0);

  const inhoudElement = (
    <div className="mail-groep-lezer-bericht-inhoud" style={vensterDichtheidVars}>
          {gesprekLijst.length === 1 ? (() => {
            const msg = gesprekLijst[0];
            const meta = leesMsgMeta(msg);
            const infoOpen = adresInfoOpenId === msg.id;
            return (
              <>
                <div className="mail-groep-lezer-enkel-meta">
                  <span className="mail-groep-lezer-enkel-aan">
                    <strong>{t('Кому', 'Aan')}:</strong>
                    <span>
                      {meta.mAan || msg.accountAdres}
                      {meta.mCc ? ` · ${t('Копія', 'CC')}: ${meta.mCc}` : ''}
                    </span>
                    {meta.ontkoppeldKanalen.length > 0 && (
                      <MailKanaalKenteken
                        taal={taal}
                        kanalen={meta.ontkoppeldKanalen}
                        compact
                        opHerverbinden={(k) => onHerverbindKanaal?.(k.kanaalSleutel, k.email, k.aanbieder)}
                      />
                    )}
                  </span>
                  <span className="mail-gl-msg-rechts">
                    <button
                      type="button"
                      className={`mail-gl-msg-actie${infoOpen ? ' is-open' : ''}`}
                      data-mail-adres-info-knop={msg.id}
                      aria-expanded={infoOpen}
                      title={t('Переглянути інформацію про адресата', 'Gegevens van geadresseerde bekijken')}
                      aria-label={t('Переглянути інформацію про адресата', 'Gegevens van geadresseerde bekijken')}
                      onClick={() => {
                        void laadEnkelDetail(msg);
                        setAdresInfoOpenId((cur) => (cur === msg.id ? '' : msg.id));
                      }}
                    >
                      <Info size={12} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className={`mail-gl-msg-actie${msg.ster ? ' is-actief-ster' : ''}`}
                      title={msg.ster ? t('Зняти зірочку', 'Ster verwijderen') : t('Додати зірочку', 'Met ster markeren')}
                      aria-label={msg.ster ? t('Зняти зірочку', 'Ster verwijderen') : t('Додати зірочку', 'Met ster markeren')}
                      onClick={() => void onActie([msg.id], msg.ster ? 'unstar' : 'star')}
                    >
                      <Star size={12} fill={msg.ster ? 'currentColor' : 'none'} aria-hidden="true" />
                    </button>
                  </span>
                </div>
                {infoOpen && renderAdresInfo(msg, meta)}
                {msg.kanaalStatus !== 'verbonden' && (
                  <div className="mail-lezer-ontkoppeld-strook" role="status">
                    <span>
                      {t(
                        'Лист збережено зі скриньки, яка зараз відключена. Перепідключіть канал для відповіді.',
                        'Dit bericht hoort bij een losgekoppelde postbus. Koppel opnieuw om te antwoorden.',
                      )}
                    </span>
                    {onHerverbindKanaal && (
                      <button
                        type="button"
                        className="mail-groep-actie-primair is-compact"
                        onClick={() => onHerverbindKanaal(msg.accountSleutel, msg.accountAdres, msg.aanbieder)}
                      >
                        {t('Перепідключити', 'Herverbinden')}
                      </button>
                    )}
                  </div>
                )}
                {meta.mDet?.laden ? (
                  <div className="mail-gv-laden">
                    <LoaderCircle size={15} className="spin" aria-hidden="true" />
                    <span>{t('Завантажуємо лист…', 'Bericht laden…')}</span>
                  </div>
                ) : (
                  <pre className="mail-groep-lezer-tekst">
                    {markeerZoekTekst(meta.mDet?.tekst || msg.uittreksel || '', zoekTerm)}
                  </pre>
                )}
                {renderBijlagen(msg, meta.mAtts, meta.mAcc)}
              </>
            );
          })() : (
            <>
              <div className="mail-groep-lezer-gesprek-boven">
                <span>
                  {t('Історія листування', 'Gespreksgeschiedenis')} · {gesprekLijst.length} {ukBerichtWoord(gesprekLijst.length)}
                </span>
                <button
                  type="button"
                  className="mail-wv-mini-pil"
                  onClick={() => {
                    const opening = !alleHistorieOpen;
                    const nextMap: Record<string, boolean> = {};
                    for (const m of gesprekLijst) nextMap[m.id] = opening;
                    setOpenSubBerichten((prev) => ({ ...prev, ...nextMap }));
                    if (opening) markeerOngelezenVanLijst(gesprekLijst);
                  }}
                >
                  {alleHistorieOpen
                    ? t('Згорнути старіші', 'Oudere inklappen')
                    : t('Розгорнути всю гілку', 'Heel gesprek uitklappen')}
                </button>
              </div>

              <div className="mail-groep-lezer-gesprek-lijst">
                {gesprekLijst.map((msg, idx) => {
                  const msgOpen = openSubBerichten[msg.id] ?? (Boolean(msg.ongelezen) || msg.id === laatsteMsg.id || msg.id === bericht.id);
                  const meta = leesMsgMeta(msg);
                  const infoOpen = adresInfoOpenId === msg.id;
                  const toonOngelezenScheider = eersteOngelezenIdx > 0 && idx === eersteOngelezenIdx;
                  return (
                    <Fragment key={msg.id}>
                      {toonOngelezenScheider && (
                        <div
                          className="mail-thread-unread-divider"
                          role="separator"
                          data-mail-unread-divider="thread"
                          aria-label={
                            ongelezenInDraad === 1
                              ? t('Новий лист', 'Nieuw bericht')
                              : t(`Нові листи (${ongelezenInDraad})`, `Nieuwe berichten (${ongelezenInDraad})`)
                          }
                        >
                          <span>
                            {ongelezenInDraad === 1
                              ? t('Новий лист', 'Nieuw bericht')
                              : t(`Нові листи · ${ongelezenInDraad}`, `Nieuwe berichten · ${ongelezenInDraad}`)}
                          </span>
                        </div>
                      )}
                      <div
                        className={`mail-groep-lezer-gesprek-item${msgOpen ? ' is-open' : ''}${msg.ongelezen ? ' is-unread' : ''}`}
                        data-gesprek-bericht-id={msg.id}
                      >
                        <div
                          className="mail-groep-lezer-gesprek-kop"
                          role="button"
                          tabIndex={0}
                          aria-expanded={msgOpen}
                          onClick={(e) => {
                            if ((e.target as HTMLElement).closest('button,a,.mail-kanaal-info-knop,.mail-kanaal-herverbind-knop')) return;
                            const next = !msgOpen;
                            setOpenSubBerichten((p) => ({ ...p, [msg.id]: next }));
                            if (next) {
                              void laadEnkelDetail(msg);
                              markeerOngelezenVanLijst([msg]);
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              const next = !msgOpen;
                              setOpenSubBerichten((p) => ({ ...p, [msg.id]: next }));
                              if (next) {
                                void laadEnkelDetail(msg);
                                markeerOngelezenVanLijst([msg]);
                              }
                            }
                          }}
                        >
                          <span className="mail-gl-msg-avatar">
                            <AfzenderFoto adres={meta.afzEmail} naam={meta.afzNaam} maat={msgOpen ? 34 : 30} />
                            {meta.msgKanalen.length > 0 && (
                              <span
                                className={`mail-rij-avatar-merk${meta.ontkoppeldKanalen.length > 0 ? ' is-ontkoppeld' : ''}`}
                                aria-hidden="true"
                              >
                                <Merk
                                  merk={meta.msgKanalen[0].merk}
                                  naam={meta.msgKanalen[0].aanbieder || meta.msgKanalen[0].email}
                                  maat={11}
                                  vorm="rond"
                                />
                              </span>
                            )}
                          </span>

                          {!msgOpen ? (
                            <div className="mail-gl-msg-samenvatting">
                              <strong>{meta.afzNaam}</strong>
                              <em>{eersteRegel(meta.mDet?.tekst || msg.uittreksel || msg.onderwerp)}</em>
                              {meta.mAtts.length > 0 && (
                                <button
                                  type="button"
                                  className="mail-bijlage-speld-pil is-mini mail-groep-lezer-att-badge"
                                  data-venster-subspeld-toggle="1"
                                  aria-expanded={msgOpen}
                                  title={t('Показати вкладення листа', 'Bijlagen van bericht tonen')}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setOpenSubBerichten((p) => ({ ...p, [msg.id]: true }));
                                    void laadEnkelDetail(msg);
                                    setUitgeklapteBijlagenOverride((p) => ({ ...p, [msg.id]: true }));
                                  }}
                                >
                                  <Paperclip size={11} aria-hidden="true" />
                                  <span>{meta.mAtts.length}</span>
                                </button>
                              )}
                            </div>
                          ) : (
                            <div className="mail-gl-afz-blok">
                              <div className="mail-gl-afz-naam">
                                <strong>{meta.afzNaam}</strong>
                                {meta.ontkoppeldKanalen.length > 0 && (
                                  <MailKanaalKenteken
                                    taal={taal}
                                    kanalen={meta.ontkoppeldKanalen}
                                    compact
                                    opHerverbinden={(k) => onHerverbindKanaal?.(k.kanaalSleutel, k.email, k.aanbieder)}
                                  />
                                )}
                              </div>
                              {meta.afzEmail && <small className="mail-gl-afz-email">{meta.afzEmail}</small>}
                              <div className="mail-gl-afz-aan">
                                <small>
                                  {t('Кому', 'Aan')}: {meta.mAan || msg.accountAdres}
                                  {meta.mCc ? ` · ${t('Копія', 'CC')}: ${meta.mCc}` : ''}
                                </small>
                              </div>
                            </div>
                          )}

                          <div className="mail-gl-msg-rechts">
                            <MailSlimmeDatum
                              timestamp={meta.mDet?.ontvangenOp || msg.ontvangenOp}
                              lang={taal}
                              dateMode={profile?.dateMode || 'auto'}
                            />
                            <button
                              type="button"
                              className="mail-gl-msg-actie"
                              title={t(`Відповісти ${meta.afzNaam}`, `${meta.afzNaam} beantwoorden`)}
                              aria-label={t(`Відповісти ${meta.afzNaam}`, `${meta.afzNaam} beantwoorden`)}
                              onClick={(e) => {
                                e.stopPropagation();
                                openInline(msg, 'afzender');
                              }}
                            >
                              <Reply size={12} aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              className={`mail-gl-msg-actie${infoOpen ? ' is-open' : ''}`}
                              data-mail-adres-info-knop={msg.id}
                              aria-expanded={infoOpen}
                              title={t('Переглянути інформацію про адресата', 'Gegevens van geadresseerde bekijken')}
                              aria-label={t('Переглянути інформацію про адресата', 'Gegevens van geadresseerde bekijken')}
                              onClick={(e) => {
                                e.stopPropagation();
                                setOpenSubBerichten((p) => ({ ...p, [msg.id]: true }));
                                void laadEnkelDetail(msg);
                                setAdresInfoOpenId((cur) => (cur === msg.id ? '' : msg.id));
                              }}
                            >
                              <Info size={12} aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              className={`mail-gl-msg-actie${msg.ster ? ' is-actief-ster' : ''}`}
                              title={msg.ster ? t('Зняти зірочку', 'Ster verwijderen') : t('Додати зірочку', 'Met ster markeren')}
                              aria-label={msg.ster ? t('Зняти зірочку', 'Ster verwijderen') : t('Додати зірочку', 'Met ster markeren')}
                              onClick={(e) => {
                                e.stopPropagation();
                                void onActie([msg.id], msg.ster ? 'unstar' : 'star');
                              }}
                            >
                              <Star size={12} fill={msg.ster ? 'currentColor' : 'none'} aria-hidden="true" />
                            </button>
                            <span className="mail-gl-msg-vouw" aria-hidden="true">
                              {msgOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                            </span>
                          </div>
                        </div>

                        {msgOpen && (
                          <div className="mail-groep-lezer-gesprek-inhoud">
                            {infoOpen && renderAdresInfo(msg, meta)}
                            {msg.kanaalStatus !== 'verbonden' && (
                              <div className="mail-lezer-ontkoppeld-strook" role="status">
                                <span>
                                  {t(
                                    'Лист збережено зі скриньки, яка зараз відключена. Перепідключіть канал для відповіді.',
                                    'Dit bericht hoort bij een losgekoppelde postbus. Koppel opnieuw om te antwoorden.',
                                  )}
                                </span>
                                {onHerverbindKanaal && (
                                  <button
                                    type="button"
                                    className="mail-groep-actie-primair is-compact"
                                    onClick={() => onHerverbindKanaal(msg.accountSleutel, msg.accountAdres, msg.aanbieder)}
                                  >
                                    {t('Перепідключити', 'Herverbinden')}
                                  </button>
                                )}
                              </div>
                            )}
                            {meta.mDet?.laden ? (
                              <div className="mail-gv-laden">
                                <LoaderCircle size={15} className="spin" aria-hidden="true" />
                                <span>{t('Завантажуємо лист…', 'Bericht laden…')}</span>
                              </div>
                            ) : (
                              <pre className="mail-groep-lezer-tekst">
                                {markeerZoekTekst(meta.mDet?.tekst || msg.uittreksel || '', zoekTerm)}
                              </pre>
                            )}
                            {renderBijlagen(msg, meta.mAtts, meta.mAcc)}
                          </div>
                        )}
                      </div>
                    </Fragment>
                  );
                })}
              </div>
            </>
          )}

          {inlineAntwoord?.open && (
            <div
              className={`mail-groep-lezer-inline-antwoord${inlineDropActief ? ' is-bijlage-drop-actief' : ''}`}
              data-mail-kaart-inline-antwoord={bericht.id}
              onDragOver={(e) => {
                if (!heeftBijlageSleepInDragEvent(e)) return;
                e.preventDefault();
                e.stopPropagation();
                if (!inlineDropActief) setInlineDropActief(true);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node) && inlineDropActief) {
                  setInlineDropActief(false);
                }
              }}
              onDrop={(e) => {
                const pBijlage = leesBijlageSleepGegevens(e.dataTransfer);
                if (!pBijlage) return;
                e.preventDefault();
                e.stopPropagation();
                setInlineDropActief(false);
                zetActieveBijlageSleep(null);
                void voegBijlageBijInline(
                  doelVoorInline,
                  pBijlage.item,
                  pBijlage.accountId || defaultAccountId,
                  pBijlage.cacheAccountId || pBijlage.accountId || defaultAccountId,
                );
              }}
            >
              <MailVerenigdeOpstelBalk
                taal={taal}
                compact
                actiefConceptId={inlineAntwoord.conceptId}
                contextLabel={
                  inlineAntwoord.modus === 'allen'
                    ? t('Відповідь усім у гілці', 'Allen in gesprek beantwoorden')
                    : `${t('Відповідь', 'Antwoord')} → ${inlineDoelNaam}`
                }
                heeftInhoud={Boolean(
                  inlineAntwoord.ontvangerAangepast
                  || (inlineAntwoord.cc || '').trim()
                  || (inlineAntwoord.bcc || '').trim()
                  || heeftRijkeInhoud(inlineAntwoord.tekst)
                  || (inlineAntwoord.bijlagen?.length || 0) > 0,
                )}
                onKiesConcept={(c) => {
                  laatstBewaardInlineSigRef.current = '';
                  setInlineAntwoord({
                    open: true,
                    conceptId: c.id,
                    modus: c.doel === 'allen' ? 'allen' : 'afzender',
                    doelBerichtId: c.berichtIds[0] || doelVoorInline.id,
                    tekst: c.html || '',
                    kanaalSleutel: c.vasteAfzenderKanaal || inlineAntwoord.kanaalSleutel,
                    to: c.to,
                    cc: c.cc,
                    bcc: c.bcc,
                    ontvangerAangepast: Boolean(c.ontvangerAangepast || c.cc || c.bcc),
                    onderwerp: c.onderwerp,
                    bewaarDraadOnderwerp: c.bewaarDraadOnderwerp,
                    bijlagen: c.bijlagen.length ? [...c.bijlagen] : [],
                    ok: '',
                    fout: '',
                  });
                }}
                onSamengevoegd={(merged) => {
                  laatstBewaardInlineSigRef.current = '';
                  setInlineAntwoord({
                    open: true,
                    conceptId: merged.id,
                    modus: inlineAntwoord.modus,
                    doelBerichtId: inlineAntwoord.doelBerichtId,
                    tekst: merged.html || '',
                    kanaalSleutel: merged.vasteAfzenderKanaal || inlineAntwoord.kanaalSleutel,
                    to: merged.to,
                    cc: merged.cc,
                    bcc: merged.bcc,
                    ontvangerAangepast: true,
                    onderwerp: merged.onderwerp,
                    bewaarDraadOnderwerp: merged.bewaarDraadOnderwerp,
                    bijlagen: merged.bijlagen.length ? [...merged.bijlagen] : [],
                    ok: '',
                    fout: '',
                  });
                }}
                onNieuwConcept={() => {
                  const nieuw = mailVerenigdConceptBeheer.startNieuwParallelConcept({
                    sleutel: `parallel:inline:${bericht.id}:${Date.now()}`,
                    titel: t('Нова відповідь', 'Nieuw antwoord'),
                    bronSoort: 'draad',
                    groepId: actieveGroep?.id || '',
                    subgroepId: actieveSubgroep?.id || '',
                    vasteAfzenderKanaal: inlineAntwoord.kanaalSleutel,
                  });
                  laatstBewaardInlineSigRef.current = '';
                  setInlineAntwoord({
                    open: true,
                    conceptId: nieuw.id,
                    modus: 'afzender',
                    doelBerichtId: doelVoorInline.id,
                    tekst: '',
                    kanaalSleutel: inlineAntwoord.kanaalSleutel,
                    to: inlineOntv.toList.join(', '),
                    cc: '',
                    bcc: '',
                    ontvangerAangepast: false,
                    onderwerp: '',
                    bewaarDraadOnderwerp: true,
                    bijlagen: [],
                    ok: '',
                    fout: '',
                  });
                }}
                onOpenInVenster={() =>
                  openOpstelMetVooraf({
                    conceptId: inlineAntwoord.conceptId,
                    to: inlineAntwoord.to !== undefined ? inlineAntwoord.to : inlineOntv.toList.join(', '),
                    cc: inlineAntwoord.cc !== undefined ? inlineAntwoord.cc : inlineOntv.ccList.join(', '),
                    bcc: inlineAntwoord.bcc || '',
                    onderwerp: inlineAntwoord.onderwerp || normaliseerAntwoordOnderwerp(doelVoorInline.onderwerp || '', true),
                    html: inlineAntwoord.tekst || '',
                    groepIds: actieveGroep ? [actieveGroep.id] : [],
                    bewaarDraadOnderwerp: inlineAntwoord.bewaarDraadOnderwerp ?? true,
                  })
                }
                onWisHuidig={() => {
                  if (inlineAntwoord.conceptId) {
                    mailVerenigdConceptBeheer.wisConcept(inlineAntwoord.conceptId);
                  }
                  laatstBewaardInlineSigRef.current = '';
                  setInlineAntwoord({
                    ...inlineAntwoord,
                    conceptId: normaliseerConceptLokaalId(),
                    tekst: '',
                    cc: '',
                    bcc: '',
                    ontvangerAangepast: false,
                    onderwerp: '',
                    bijlagen: [],
                    ok: '',
                    fout: '',
                  });
                }}
              />

              <div className="mail-gl-inline-kop">
                <div className="mail-gl-inline-modussen" role="group" aria-label={t('Кому відповісти', 'Aan wie antwoorden')}>
                  <button
                    type="button"
                    className={inlineAntwoord.modus === 'afzender' ? 'is-actief' : ''}
                    onClick={() => {
                      const nextOntv = bouwInlineOntvangers(doelVoorInline, 'afzender');
                      setInlineAntwoord({
                        ...inlineAntwoord,
                        modus: 'afzender',
                        to: nextOntv.toList.join(', '),
                        cc: inlineAntwoord.ontvangerAangepast ? (inlineAntwoord.cc || '') : '',
                        bcc: inlineAntwoord.ontvangerAangepast ? (inlineAntwoord.bcc || '') : '',
                        ok: '',
                        fout: '',
                      });
                    }}
                  >
                    <Reply size={12} aria-hidden="true" />
                    <span>{t('Відповісти', 'Beantwoorden')} {inlineDoelNaam}</span>
                  </button>
                  <button
                    type="button"
                    className={inlineAntwoord.modus === 'allen' ? 'is-actief' : ''}
                    onClick={() => {
                      const nextOntv = bouwInlineOntvangers(doelVoorInline, 'allen');
                      setInlineAntwoord({
                        ...inlineAntwoord,
                        modus: 'allen',
                        to: nextOntv.toList.join(', '),
                        cc: inlineAntwoord.ontvangerAangepast && inlineAntwoord.cc
                          ? voegOntvangerTekstenSamen(inlineAntwoord.cc, nextOntv.ccList.join(', '))
                          : nextOntv.ccList.join(', '),
                        bcc: inlineAntwoord.ontvangerAangepast ? (inlineAntwoord.bcc || '') : '',
                        ok: '',
                        fout: '',
                      });
                    }}
                  >
                    <ReplyAll size={12} aria-hidden="true" />
                    <span>{t('Усім у цьому листі', 'Alle deelnemers')}</span>
                  </button>
                </div>

                <div className="mail-gl-inline-kanaal">
                  <OpstelAfzenderRij
                    compact
                    verbergLabel
                    taal={taal}
                    kanalen={kanalen}
                    aliassen={verzendAliassen}
                    groepen={groepen}
                    groepContextId={actieveSubgroep?.id || actieveGroep?.id || ''}
                    gekozenKanaalSleutel={inlineAntwoord.kanaalSleutel}
                    opKiesKanaal={(sl) => setInlineAntwoord({ ...inlineAntwoord, kanaalSleutel: sl })}
                  />
                  <button
                    type="button"
                    className="mail-gl-msg-actie"
                    aria-label={t('Згорнути поле відповіді', 'Antwoordveld inklappen')}
                    title={t('Згорнути поле відповіді', 'Antwoordveld inklappen')}
                    onClick={() => setInlineAntwoord({ ...inlineAntwoord, open: false })}
                  >
                    <ChevronUp size={13} aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div className="mail-gl-inline-ontvangers">
                <MailOntvangerChipsBalk
                  taal={taal}
                  compact
                  disabled={Boolean(inlineAntwoord.bezig)}
                  to={inlineAntwoord.to !== undefined ? inlineAntwoord.to : inlineOntv.toList.join(', ')}
                  cc={inlineAntwoord.cc !== undefined ? inlineAntwoord.cc : inlineOntv.ccList.join(', ')}
                  bcc={inlineAntwoord.bcc || ''}
                  onChange={({ to: nextTo, cc: nextCc, bcc: nextBcc }) =>
                    setInlineAntwoord((cur) =>
                      cur ? { ...cur, to: nextTo, cc: nextCc, bcc: nextBcc, ontvangerAangepast: true, fout: '', ok: '' } : cur,
                    )
                  }
                />
              </div>

              <MailRijkAntwoordBlok
                compact
                taal={taal}
                waarde={inlineAntwoord.tekst}
                opWijzig={(html) =>
                  setInlineAntwoord((cur) => (cur ? { ...cur, tekst: html, fout: '', ok: '' } : cur))
                }
                placeholder={t('Написати відповідь… (Ctrl+Enter)', 'Antwoord schrijven… (Ctrl+Enter)')}
                bijlagen={inlineAntwoord.bijlagen || []}
                opWijzigBijlagen={(updater) =>
                  setInlineAntwoord((cur) =>
                    cur ? { ...cur, bijlagen: updater(cur.bijlagen || []), fout: '', ok: '' } : cur,
                  )
                }
                accountId={
                  doelVoorInline.accountSleutel.startsWith('google:')
                    ? doelVoorInline.accountSleutel.slice(7) || defaultAccountId
                    : defaultAccountId
                }
                disabled={Boolean(inlineAntwoord.bezig)}
                opCtrlEnter={() => void verzendInline(doelVoorInline)}
                opFout={(f) =>
                  setInlineAntwoord((cur) => (cur ? { ...cur, fout: f } : cur))
                }
                veldDataAttribuut={{ 'data-kaart-inline-veld': bericht.id }}
                rechtsActies={
                  <>
                    <span className="mail-gl-inline-status">
                      {inlineAntwoord.ok ? (
                        <strong className="mail-onder-antwoord-ok">
                          <Check size={12} aria-hidden="true" />
                          <span>{inlineAntwoord.ok}</span>
                        </strong>
                      ) : inlineAntwoord.fout ? (
                        <strong className="mail-onder-antwoord-fout" role="alert">{inlineAntwoord.fout}</strong>
                      ) : null}
                    </span>
                    <button
                      type="button"
                      className="mail-groep-actie-primair is-compact"
                      data-kaart-inline-verzend={bericht.id}
                      disabled={
                        Boolean(inlineAntwoord.bezig)
                        || (!heeftRijkeInhoud(inlineAntwoord.tekst) && !(inlineAntwoord.bijlagen || []).length)
                        || (
                          ontleedOntvangerTekst(inlineAntwoord.to !== undefined ? inlineAntwoord.to : inlineOntv.toList.join(', ')).length === 0
                          && ontleedOntvangerTekst(inlineAntwoord.cc !== undefined ? inlineAntwoord.cc : inlineOntv.ccList.join(', ')).length === 0
                          && ontleedOntvangerTekst(inlineAntwoord.bcc || '').length === 0
                        )
                      }
                      onClick={() => void verzendInline(doelVoorInline)}
                    >
                      <Send size={12} aria-hidden="true" />
                      <span>{inlineAntwoord.bezig ? t('Надсилаємо…', 'Verzenden…') : t('Надіслати', 'Verzenden')}</span>
                    </button>
                  </>
                }
              />
            </div>
          )}

          <div className="mail-groep-lezer-bericht-acties">
            <button
              type="button"
              className="mail-groep-actie-primair is-compact"
              data-kaart-antwoord="afzender"
              onClick={() => openInline(doelVoorInline, 'afzender')}
            >
              <Reply size={13} aria-hidden="true" />
              <span>{t('Відповісти', 'Beantwoorden')} {inlineDoelNaam}</span>
            </button>

            <div className="mail-antwoord-doel-wrap">
              <button
                type="button"
                className="mail-groep-actie is-compact"
                data-kaart-antwoord="allen"
                aria-haspopup="menu"
                aria-expanded={antwoordDoelOpen}
                onClick={() => setAntwoordDoelOpen((v) => !v)}
              >
                <ReplyAll size={13} aria-hidden="true" />
                <span>{t('Кому відповісти', 'Wie beantwoorden')}</span>
                <ChevronDown size={12} aria-hidden="true" />
              </button>
              {antwoordDoelOpen && (
                <div
                  className="mail-antwoord-doel-menu"
                  role="menu"
                  aria-label={t('Оберіть отримувачів відповіді', 'Kies ontvangers voor antwoord')}
                >
                  <button
                    type="button"
                    role="menuitem"
                    className="mail-antwoord-doel-optie"
                    onClick={() => {
                      setAntwoordDoelOpen(false);
                      openInline(doelVoorInline, 'afzender');
                    }}
                  >
                    <span>
                      <strong>{t('Відповісти відправнику', 'Afzender beantwoorden')}</strong>
                      <small>{inlineDoelNaam}</small>
                    </span>
                    <span className="mail-antwoord-doel-tel">1</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="mail-antwoord-doel-optie"
                    onClick={() => {
                      setAntwoordDoelOpen(false);
                      openInline(doelVoorInline, 'allen');
                    }}
                  >
                    <span>
                      <strong>{t('Усім учасникам цього листа', 'Alle deelnemers van dit bericht')}</strong>
                      <small>{t('Відправник і всі адресати з Кому / Копія', 'Afzender en alle Aan / CC-ontvangers')}</small>
                    </span>
                    <span className="mail-antwoord-doel-tel">
                      {Math.max(1, bouwInlineOntvangers(doelVoorInline, 'allen').toList.length + bouwInlineOntvangers(doelVoorInline, 'allen').ccList.length)}
                    </span>
                  </button>
                  {actieveSubgroep && onAntwoordSubgroep && (
                    <button
                      type="button"
                      role="menuitem"
                      className="mail-antwoord-doel-optie"
                      onClick={() => {
                        setAntwoordDoelOpen(false);
                        onAntwoordSubgroep(actieveSubgroep.id, doelVoorInline);
                      }}
                    >
                      <span>
                        <strong>{t(`Усій підгрупі «${actieveSubgroep.naam}»`, `Subgroep ‘${actieveSubgroep.naam}’`)}</strong>
                      </span>
                    </button>
                  )}
                  {actieveGroep && onAntwoordGroep && (
                    <button
                      type="button"
                      role="menuitem"
                      className="mail-antwoord-doel-optie"
                      onClick={() => {
                        setAntwoordDoelOpen(false);
                        onAntwoordGroep(actieveGroep.id, doelVoorInline);
                      }}
                    >
                      <span>
                        <strong>{t(`Усій групі «${actieveGroep.naam}»`, `Hele groep ‘${actieveGroep.naam}’`)}</strong>
                      </span>
                    </button>
                  )}
                  {onAntwoordSelectie && selectieAantal > 0 && (
                    <button
                      type="button"
                      role="menuitem"
                      className="mail-antwoord-doel-optie"
                      onClick={() => {
                        setAntwoordDoelOpen(false);
                        onAntwoordSelectie(doelVoorInline);
                      }}
                    >
                      <span>
                        <strong>{t('Вибраним на екрані', 'Geselecteerden op scherm')}</strong>
                      </span>
                      <span className="mail-antwoord-doel-tel">{selectieAantal}</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              className="mail-groep-actie is-compact"
              data-kaart-antwoord="doorsturen"
              onClick={() =>
                openOpstelDoorsturenBericht({
                  bericht: {
                    ...doelVoorInline,
                    van: detailsPerId[doelVoorInline.id]?.van || doelVoorInline.van,
                    aan: detailsPerId[doelVoorInline.id]?.aan || doelVoorInline.aan,
                    onderwerp: detailsPerId[doelVoorInline.id]?.onderwerp || doelVoorInline.onderwerp,
                    ontvangenOp: detailsPerId[doelVoorInline.id]?.ontvangenOp || doelVoorInline.ontvangenOp,
                    uittreksel: detailsPerId[doelVoorInline.id]?.tekst || doelVoorInline.uittreksel,
                  },
                  volledigTekst: detailsPerId[doelVoorInline.id]?.tekst,
                  taal,
                })
              }
            >
              <Forward size={13} aria-hidden="true" />
              <span>{t('Переслати', 'Doorsturen')}</span>
            </button>

            {extraOnderActies}

            {!verbergVensterKnop && onOpenBerichtInVenster && (
              <button
                type="button"
                className="mail-groep-actie is-compact"
                onClick={() => onOpenBerichtInVenster(bericht)}
              >
                <AppWindow size={13} aria-hidden="true" />
                <span>{t('↗ В окреме вікно', '↗ Eigen venster')}</span>
              </button>
            )}

            {!verbergLezerKnop && onOpenBerichtInLezer && (
              <button
                type="button"
                className="mail-groep-actie is-compact"
                onClick={() => onOpenBerichtInLezer(bericht)}
              >
                <MailOpen size={13} aria-hidden="true" />
                <span>{t('⤢ На весь читач', '⤢ Volledige lezer')}</span>
              </button>
            )}
          </div>
        </div>
  );

  if (alsIngebedInhoud) return open ? inhoudElement : null;

  return (
    <article
      className={`mail-groep-lezer-bericht mail-venster-uitgeklapt-kaart${open ? ' is-open' : ''}`}
      data-mail-venster-kaart={bericht.id}
      style={vensterDichtheidVars}
    >
      {toonGroepContextStrook && lidmaatschapPerGroep && groepen.length > 0 && onOpenBerichtInVenster && onOpenGroepVenster && (
        <MailLezerGroepContextStrook
          taal={taal}
          berichtId={bericht.id}
          onderwerp={bericht.onderwerp}
          afzender={bericht.van}
          groepen={groepen}
          alleBerichten={alleBerichten}
          lidmaatschapPerGroep={lidmaatschapPerGroep}
          opOpenBericht={(b) => onOpenBerichtInVenster(b)}
          opOpenGroepVenster={onOpenGroepVenster}
          opOpenGroepLezer={onOpenGroepLezer}
          opAntwoordGroep={onAntwoordGroep ? (gid) => onAntwoordGroep(gid, bericht) : undefined}
        />
      )}

      {!verbergKop && (
        <div
          className="mail-groep-lezer-bericht-kop mail-venster-kaart-kop"
          role="button"
          tabIndex={0}
          aria-expanded={open}
          onClick={(e) => {
            if ((e.target as HTMLElement).closest('button,a,.mail-kanaal-info-knop,.mail-kanaal-herverbind-knop')) return;
            if ((getSelection()?.toString() || '').trim().length > 1) return;
            const next = !open;
            setOpen(next);
            if (next) {
              void laadDraadEnBerichten(bericht);
              markeerOngelezenVanLijst(gesprekLijst);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              const next = !open;
              setOpen(next);
              if (next) {
                void laadDraadEnBerichten(bericht);
                markeerOngelezenVanLijst(gesprekLijst);
              }
            }
          }}
        >
          <span className="mail-groep-lezer-bericht-vouw">
            {open ? <ChevronDown size={14} aria-hidden="true" /> : <ChevronRight size={14} aria-hidden="true" />}
          </span>

          <span className="mail-gl-msg-avatar">
            <AfzenderFoto adres={laatsteMeta.afzEmail} naam={laatsteMeta.afzNaam} maat={34} />
            {laatsteMeta.msgKanalen.length > 0 && (
              <span
                className={`mail-rij-avatar-merk${laatsteMeta.ontkoppeldKanalen.length > 0 ? ' is-ontkoppeld' : ''}`}
                aria-hidden="true"
              >
                <Merk
                  merk={laatsteMeta.msgKanalen[0].merk}
                  naam={laatsteMeta.msgKanalen[0].aanbieder || laatsteMeta.msgKanalen[0].email}
                  maat={12}
                  vorm="rond"
                />
              </span>
            )}
          </span>

          <div className="mail-groep-lezer-bericht-kop-tekst">
            <div className="mail-groep-lezer-bericht-titel-rij">
              <strong>{markeerZoekTekst(bericht.onderwerp || t('(без теми)', '(geen onderwerp)'), zoekTerm)}</strong>
              {gesprekLijst.length > 1 && (
                <span className="mail-groep-lezer-draad-teller">
                  {`${gesprekLijst.length} ${ukBerichtWoord(gesprekLijst.length)} ${t('у гілці', 'in gesprek')}`}
                </span>
              )}
              {categorieChips.slice(0, 3).map((ch) => (
                <span
                  key={ch.sleutel}
                  className={`mail-groep-lezer-categorie-chip is-${ch.toon}`}
                  style={ch.kleur ? ({ '--label-kleur': ch.kleur } as CSSProperties) : undefined}
                >
                  {ch.label}
                </span>
              ))}
              {laatsteMeta.ontkoppeldKanalen.length > 0 && (
                <MailKanaalKenteken
                  taal={taal}
                  kanalen={laatsteMeta.ontkoppeldKanalen}
                  compact
                  opHerverbinden={(k) => onHerverbindKanaal?.(k.kanaalSleutel, k.email, k.aanbieder)}
                />
              )}
              {kaartAttAantal > 0 && (
                <button
                  type="button"
                  className="mail-bijlage-speld-pil is-mini mail-groep-lezer-att-badge"
                  data-venster-kaartspeld-toggle="1"
                  aria-expanded={open}
                  title={t('Розгорнути вкладення', 'Bijlagen uitklappen')}
                  onClick={(e) => {
                    e.stopPropagation();
                    const next = !open;
                    setOpen(next);
                    if (next) void laadDraadEnBerichten(bericht);
                    setUitgeklapteBijlagenOverride((p) => ({
                      ...p,
                      [bericht.id]: true,
                      [laatsteMsg.id]: true,
                    }));
                  }}
                >
                  <Paperclip size={11} aria-hidden="true" />
                  <span>{kaartAttAantal}</span>
                </button>
              )}
            </div>
            <div className="mail-groep-lezer-bericht-meta-rij">
              <strong className="mail-gl-meta-naam">{laatsteMeta.afzNaam}</strong>
              {!open && (laatsteMeta.mDet?.tekst || laatsteMsg.uittreksel) && (
                <em>{eersteRegel(laatsteMeta.mDet?.tekst || laatsteMsg.uittreksel)}</em>
              )}
              {open && laatsteMeta.mAan && <span>→ {korteAfzender(laatsteMeta.mAan)}</span>}
            </div>
          </div>

          <div className="mail-groep-lezer-bericht-rechts">
            <MailSlimmeDatum
              timestamp={laatsteMeta.mDet?.ontvangenOp || laatsteMsg.ontvangenOp}
              lang={taal}
              dateMode={profile?.dateMode || 'auto'}
            />
          </div>
        </div>
      )}

      {open && inhoudElement}
    </article>
  );
}
