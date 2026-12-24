// Картка події «Пульта уваги, спокою та дії» з горизонтальним змахом, фірмовими логотипами з src/merk/,
// семантичними маркерами файлів, радіусом дії мандата ШІ, печаткою ядра «Плющ» та умовним відкладенням (MELDPANEEL-002).
// Захищає нові критичні сповіщення безпеки від випадкового прибирання змахом.

import { Suspense, lazy, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { api } from '../../platform/client';
import {
  Archive,
  ArrowUpRight,
  BellDot,
  Bot,
  Check,
  CheckCheck,
  ChevronDown,
  Clock3,
  Download,
  ExternalLink,
  Filter,
  Info,
  KeyRound,
  Paperclip,
  RefreshCw,
  Reply,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  XCircle,
  Zap,
} from 'lucide-react';

function kiesActieIcoon(actId: string, soort?: string): ReactNode {
  const id = actId.toLowerCase();
  if (id === 'mail-antwoorden' || id.includes('antwoorden')) return <Reply aria-hidden='true' />;
  if (id.includes('ontgrendel') || id.includes('passkey') || id.includes('sleutel') || id.includes('aanmeld')) return <KeyRound aria-hidden='true' />;
  if (id.includes('herladen') || id.includes('sync') || id.includes('vernieuw')) return <RefreshCw aria-hidden='true' />;
  if (id.includes('beveilig') || id.includes('blokkeer')) return <ShieldAlert aria-hidden='true' />;
  if (id.includes('archief')) return <Archive aria-hidden='true' />;
  if (id.includes('sluiten') || id.includes('gelezen') || id.includes('opgelost')) return <Check aria-hidden='true' />;
  if (soort === 'api') return <Zap aria-hidden='true' />;
  return <ArrowUpRight aria-hidden='true' />;
}
import { MELDING_SCHEMAS, type MeldingNiveau } from '../../../shared/meldingen-catalogus';
import {
  bepaalActieBeschikbaarheid,
  bepaalInlogBevestigingsStaat,
  bepaalKapselTellerStaat,
  bepaalOntvangstStaat,
  classificeerBijlage,
  evalueerVeeg,
  formaatGrootte,
  isMeldingOngelezen,
  prioriteitLabel,
  veiligeMeldingUrl,
  type AiAanbiederKeuze,
  type BijlageWeergaveVoorkeur,
  type MeldingActie,
  type MeldingAiSamenvatting,
  type MeldingEcosysteemGebeurtenis,
  type MeldingEcosysteemProfiel,
  type MeldingGebeurtenisStatus,
  type MeldingGeluidContext,
  type VeegActie,
} from '../../../shared/meldingen-ecosysteem';
import {
  subdomeinMenselijkLabel,
  verrijkGebeurtenisVoorPuls,
  type VoorwaardelijkUitstelSoort,
} from '../../../shared/meldingen-puls/kern';
import { voerPaginaSignaalActieUit } from '../../canoniek-meldingen';
import { vertaalAanmeldMethode } from '../../../shared/meldingen-ecosysteem/tolk';
import IcoonActieKnop from '../IcoonActieKnop';
import {
  PulsAantalKapsel,
  PulsBestandChip,
  PulsBronTeken,
  PulsKlimopZegel,
  PulsMandaatStraalBlok,
  PulsOntvangstVinkjes,
  PulsUitstelMenu,
} from '../puls/PulsVisueelAnker';
import MeldingAiPaneel from './MeldingAiPaneel';
import MeldingBijlageSpeler from './MeldingBijlageSpeler';
import { useVlag } from '../../functievlag-lezen';
import { WEERGAVE_VLAG } from '../../bijlage-weergave/soort';

export type PulsKaartStaat = 'goed' | 'let' | 'fout' | 'neutraal';

type ZichtWaarnemerCallback = (entry: IntersectionObserverEntry) => void;
const zichtWaarnemerCallbacks = new WeakMap<Element, ZichtWaarnemerCallback>();
let gedeeldeZichtWaarnemer: IntersectionObserver | null = null;
let gedeeldZichtDoelen = 0;

function abonneerZichtKaart(el: Element, cb: ZichtWaarnemerCallback): () => void {
  if (!gedeeldeZichtWaarnemer) {
    gedeeldeZichtWaarnemer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          zichtWaarnemerCallbacks.get(entry.target)?.(entry);
        }
      },
      { threshold: [0, 0.65] },
    );
  }
  zichtWaarnemerCallbacks.set(el, cb);
  gedeeldZichtDoelen += 1;
  gedeeldeZichtWaarnemer.observe(el);
  return () => {
    zichtWaarnemerCallbacks.delete(el);
    gedeeldeZichtWaarnemer?.unobserve(el);
    gedeeldZichtDoelen = Math.max(0, gedeeldZichtDoelen - 1);
    if (gedeeldZichtDoelen === 0 && gedeeldeZichtWaarnemer) {
      gedeeldeZichtWaarnemer.disconnect();
      gedeeldeZichtWaarnemer = null;
    }
  };
}

/** Прибирає початкові службові емодзі стану з відображуваного заголовка, бо поруч уже стоїть офіційний знак із реєстру src/merk/. */
export function schoonKaartTitel(titel: string): string {
  const schoon = titel
    .replace(/^(?:[\u2705\u26A0\u26D4\u2757\u{1F6A8}\u{1F4CD}\u{1F5BC}\u{1F514}\u{1F512}\u{1F511}]\uFE0F?\s*)+/u, '')
    .trim();
  return schoon || titel;
}

const PERSOON_AFZENDER_TITEL_RE =
  /^(?:Відповідь від|Новий лист від|Повідомлення від|Коментар від|Antwoord van|Nieuw bericht van|Bericht van|Reactie van)\s+([^:]+):/i;
const PERSOON_VOORNAAM_ACTIE_RE =
  /^([\p{Lu}][\p{Ll}\p{M}’'-]+(?:\s+[\p{Lu}][\p{Ll}\p{M}’'-]+)?)\s+(?:додав|додала|поділил|прокоментував|прокоментувала|надіслав|надіслала|deelde|voegde|reageerde)/u;

function vindPersoonInitialen(geb: MeldingEcosysteemGebeurtenis): { initialen: string; kleurKlas: string } | null {
  if (geb.kanaal === 'beveiliging' || geb.kanaal === 'systeem' || geb.kanaal === 'pc_agent') return null;
  const metaNaam = typeof geb.meta?.afzenderNaam === 'string' ? geb.meta.afzenderNaam.trim() : '';
  const mTitel = PERSOON_AFZENDER_TITEL_RE.exec(geb.titel || '')?.[1]?.trim() || '';
  const mActie = PERSOON_VOORNAAM_ACTIE_RE.exec(geb.titel || '')?.[1]?.trim() || '';
  const mCtx =
    geb.kanaal === 'mail' && geb.contextLabel
      ? /^([^<(·]+)/.exec(geb.contextLabel)?.[1]?.trim() || ''
      : '';
  const bronNaam = metaNaam || mTitel || mActie || mCtx;
  if (!bronNaam || /[@.\d]/.test(bronNaam)) return null;
  const woorden = bronNaam.split(/\s+/).filter((w) => /^\p{L}/u.test(w));
  if (!woorden.length) return null;
  const initialen =
    woorden.length >= 2
      ? `${woorden[0][0]}${woorden[1][0]}`.toUpperCase()
      : woorden[0].slice(0, 2).toUpperCase();
  let hash = 0;
  for (let i = 0; i < bronNaam.length; i += 1) hash = (hash * 31 + bronNaam.charCodeAt(i)) | 0;
  const idx = (Math.abs(hash) % 4) + 1;
  return { initialen, kleurKlas: `is-kleur-${idx}` };
}

function bouwtCitaatTekst(geb: MeldingEcosysteemGebeurtenis, paginaSignaalId: string): string {
  const rauw = (geb.bericht || '').trim();
  if (!rauw) return '';
  if (paginaSignaalId) return rauw.slice(0, 180);
  if (geb.kanaal === 'mail') {
    const zonderBijlagen = rauw
      .replace(/^(?:📎\s*)?(?:Вкладення|Bijlagen)\s*:\s*[^·]+(?:\s*·\s*|$)/i, '')
      .trim();
    const voorMail =
      zonderBijlagen && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(zonderBijlagen) ? zonderBijlagen : '';
    if (!voorMail) return '';
    const kort = voorMail.slice(0, 150);
    return /^[«"]/.test(kort) ? kort : `«${kort}»`;
  }
  return '';
}

function kortBestandExt(naam: string): string {
  const ext = /\.([a-z0-9]{1,5})$/i.exec(naam || '')?.[1];
  return ext ? ext.toUpperCase() : 'FILE';
}

/** Визначає семантичний колір стану картки (--staat-goed, --staat-let, --staat-fout) за змістом події та рівнем. */
export function bepaalKaartStaat(
  geb: Pick<MeldingEcosysteemGebeurtenis, 'titel' | 'bericht' | 'prioriteit' | 'status'> &
    Partial<Pick<MeldingEcosysteemGebeurtenis, 'bron' | 'externeSleutel' | 'meta'>>,
  niveau: MeldingNiveau,
): PulsKaartStaat {
  const ruw = `${geb.titel} ${geb.bericht}`;
  const sleutelTekst = `${geb.bron || ''} ${geb.externeSleutel || ''} ${String(geb.meta?.actieCode || '')}`;
  const zonderOntkenning = ruw.replace(
    /(?:без\s+(?:помилок|помилки|збоїв|збою|тривог)|zonder\s+(?:fout(?:en)?|storing(?:en)?)|geen\s+(?:fout(?:en)?|storing(?:en)?))/giu,
    ' ',
  );
  const heeftFoutWoord =
    /(тривога|(?<![\p{L}])заблоковано|відхилено|збій|помилка|не працює|недоступн|не вдалося|невдал|невірн|зачинен[аеио]?|закрит[аеио]|затримало|перевищен|alarm|(?<![\p{L}])geblokkeerd|geweigerd|storing|fout|werkt niet|mislukt|ongeldig|onjuist|verkeerd|gesloten|te_vaak)/iu.test(
      `${zonderOntkenning} ${String(geb.meta?.foutCode || '')}`,
    );
  const heeftEchteFout =
    /(тривога|відхилено|збій|помилка|не працює|недоступн|не вдалося|невдал|невірн|перевищен|alarm|geweigerd|storing|fout|werkt niet|mislukt|ongeldig|onjuist|verkeerd|te_vaak)/iu.test(
      `${zonderOntkenning} ${String(geb.meta?.foutCode || '')}`,
    ) || Boolean(geb.meta?.foutCode);
  const isSleutelkluisStatus =
    /(?:сховищ(?:[еаіу]|ем)\s+ключів|ключ[іа]?\s+(?:(?:сховищ(?:[аеіу]|ем)|доступу|сеансу|даних)\s+)?(?:розблокован|відкрит|активован|відновлен|розшифрован|увімкнен|оновлен)|sleutelkluis)/iu.test(`${ruw} ${sleutelTekst}`) &&
    /(?:розблокован[оі]?|відкрит[оі]?|відімкнен[оі]?|відімкнут[оі]?|увімкнен[оі]?|активован[оі]?|відновлен[оі]?|перешифрован[оі]?|перевірен[оі]?|створен[оі]?|додан[оі]?|прив’язан[оі]?|приєднан[оі]?|оновлен[оі]?|розшифрован[оі]?|скинут[оі]?|ontgrendeld|ontsleuteld|geopend|ingeschakeld|hersteld|herversleuteld|geverifieerd|aangemaakt|onthouden|gekoppeld|sleutelkluis\.(?:ontgrendeld|wachtwoord_opent|ingeschakeld|herversleuteld|herstelcode_bevestigd|herstelcode_vernieuwd|apparaat_onthouden|apparaat_vergeten|passkey_gekoppeld|zonder_omslag_hersteld))/iu.test(
      `${ruw} ${sleutelTekst}`,
    );
  const heeftHerstelWoord =
    (!heeftFoutWoord &&
      /(зв’язок відновлено|знову працює|прив’язано|розблоковано|успішно|виконано|завершено|синхронізовано|verbinding hersteld|werkt weer|gekoppeld|ontgrendeld|ontsleuteld|geslaagd|voltooid|gesynchroniseerd)/iu.test(
        ruw,
      )) ||
    (!heeftEchteFout && isSleutelkluisStatus);
  if (heeftHerstelWoord || geb.status === 'opgelost') return 'goed';
  if (!heeftFoutWoord && /(?:сховищ(?:[еаіу]|ем)\s+ключів|ключ[іа]?\s+(?:доступу|сеансу)|sleutelkluis)/iu.test(`${ruw} ${sleutelTekst}`) && geb.prioriteit !== 'kritiek') {
    return niveau === 'besluit' || geb.prioriteit === 'hoog' ? 'let' : 'neutraal';
  }
  if (niveau === 'gevaar' || geb.prioriteit === 'kritiek' || heeftFoutWoord) return 'fout';
  if (niveau === 'besluit' || geb.prioriteit === 'hoog') return 'let';
  return 'neutraal';
}

// SPIL-WEERGAVE етап 4, крок 4.6, НЕ ПЕРЕВІРЕНО (Claude Opus 5.5 (High) через Google Antigravity):
// картка вкладення підвантажується ліниво й лише за ввімкненого прапорця bijlage-weergave-gedeeld-v1;
// поки вона вантажиться (і коли прапорець вимкнений) — чинні значки файлів «Пульта уваги» без змін.
const MeldingKaartLui = lazy(() => import('../../bijlage-weergave/MeldingKaart').then((m) => ({ default: m.MeldingKaart })));

function relatieveTijd(ts: number, lang: 'uk' | 'nl'): string {
  const diff = Math.max(0, Date.now() - ts);
  const min = Math.floor(diff / 60_000);
  if (min < 1) return lang === 'nl' ? 'zojuist' : 'щойно';
  if (min < 60) return lang === 'nl' ? `${min} min` : `${min} хв`;
  const uren = Math.floor(min / 60);
  if (uren < 24) return lang === 'nl' ? `${uren} u` : `${uren} год`;
  const dagen = Math.floor(uren / 24);
  return lang === 'nl' ? `${dagen} d` : `${dagen} дн`;
}

function tijdVolledig(ts: number, lang: 'uk' | 'nl'): string {
  return new Date(ts).toLocaleString(lang === 'nl' ? 'nl-BE' : 'uk-UA', { dateStyle: 'medium', timeStyle: 'short' });
}

function duurTekst(ms: number, lang: 'uk' | 'nl'): string {
  const sec = Math.max(1, Math.round(ms / 1000));
  if (sec < 60) return lang === 'nl' ? `${sec} s` : `${sec} с`;
  const min = Math.floor(sec / 60);
  const restSec = sec % 60;
  if (min < 60) return lang === 'nl' ? `${min} min${restSec ? ` ${restSec} s` : ''}` : `${min} хв${restSec ? ` ${restSec} с` : ''}`;
  const uren = Math.floor(min / 60);
  const restMin = min % 60;
  if (uren < 24) return lang === 'nl' ? `${uren} u${restMin ? ` ${restMin} min` : ''}` : `${uren} год${restMin ? ` ${restMin} хв` : ''}`;
  const dagen = Math.floor(uren / 24);
  const restUren = uren % 24;
  return lang === 'nl' ? `${dagen} d${restUren ? ` ${restUren} u` : ''}` : `${dagen} дн${restUren ? ` ${restUren} год` : ''}`;
}

function veegLabel(actie: VeegActie, lang: 'uk' | 'nl'): string {
  const map: Record<VeegActie, [string, string]> = {
    gelezen: ['Прочитано', 'Gelezen'],
    ongelezen: ['Непрочитане', 'Ongelezen'],
    archief: ['В архів', 'Archiveren'],
    uitstellen: ['На 30 хв', '30 min uitstel'],
    uitklappen: ['Детальніше', 'Uitklappen'],
    geen: ['', ''],
  };
  return lang === 'nl' ? map[actie][1] : map[actie][0];
}

const APPARAAT_UUID_RE = /^[0-9a-f-]{36}$/i;
const LINK_APPARAAT_RE = /[?&]apparaat=([0-9a-f-]{36})/i;

function vindApparaatIdVoorBevestiging(geb: MeldingEcosysteemGebeurtenis): string {
  const metaApp = typeof geb.meta?.apparaatId === 'string' ? geb.meta.apparaatId.trim() : '';
  if (APPARAAT_UUID_RE.test(metaApp)) return metaApp;
  const uitMetaLink = LINK_APPARAAT_RE.exec(String(geb.meta?.link || ''))?.[1] || '';
  if (APPARAAT_UUID_RE.test(uitMetaLink)) return uitMetaLink;
  for (const a of geb.acties) {
    const uitActie = LINK_APPARAAT_RE.exec(String(a.href || ''))?.[1] || '';
    if (APPARAAT_UUID_RE.test(uitActie)) return uitActie;
  }
  const srvId =
    typeof geb.meta?.serverId === 'string'
      ? geb.meta.serverId
      : geb.id.startsWith('s:')
        ? geb.id.slice(2)
        : geb.externeSleutel.startsWith('site_notif:')
          ? geb.externeSleutel.slice('site_notif:'.length)
          : '';
  if (
    APPARAAT_UUID_RE.test(srvId) &&
    /(новий вхід|nieuwe aanmelding|apparaat\.nieuw)/i.test(`${geb.bron} ${geb.titel}`)
  ) {
    return srvId;
  }
  return '';
}

export type MeldingVeegKaartProps = {
  lang: 'uk' | 'nl';
  gebeurtenis: MeldingEcosysteemGebeurtenis;
  profiel: MeldingEcosysteemProfiel;
  geluidContext?: MeldingGeluidContext;
  geselecteerd?: boolean;
  standaardOpen?: boolean;
  geforceerdOpen?: boolean;
  zichtActief?: boolean;
  handmatigOngelezen?: boolean;
  verbergHerhaalKapsel?: boolean;
  inGroep?: boolean;
  uitgevoerdeActieSleutels?: ReadonlySet<string>;
  stroomVoorBeschikbaarheid?: ReadonlyArray<MeldingEcosysteemGebeurtenis>;
  bijlageVoorkeur: BijlageWeergaveVoorkeur;
  onSelect?: () => void;
  onZichtGelezen?: () => void;
  onHandmatigOngelezen?: () => void;
  onRegistreerUitgevoerdeActie?: (actieId: string) => void;
  onStatus: (status: MeldingGebeurtenisStatus, uitstelMinuten?: number) => Promise<void> | void;
  onVoorwaardelijkUitstel?: (soort: VoorwaardelijkUitstelSoort) => void;
  onOntleden: (modus: 'intern' | 'extern', aanbieder?: AiAanbiederKeuze) => Promise<MeldingAiSamenvatting>;
  onOpenBijlageModaal: (index: number) => void;
  onOpenActie?: (actie: MeldingActie) => void;
  kluisInlineSlot?: ReactNode;
};

export default function MeldingVeegKaart({
  lang,
  gebeurtenis,
  profiel,
  geluidContext,
  geselecteerd = false,
  standaardOpen = false,
  geforceerdOpen,
  zichtActief = false,
  handmatigOngelezen = false,
  verbergHerhaalKapsel = false,
  inGroep = false,
  uitgevoerdeActieSleutels,
  stroomVoorBeschikbaarheid,
  bijlageVoorkeur,
  onSelect,
  onZichtGelezen,
  onHandmatigOngelezen,
  onRegistreerUitgevoerdeActie,
  onStatus,
  onVoorwaardelijkUitstel,
  onOntleden,
  onOpenBijlageModaal,
  onOpenActie,
  kluisInlineSlot,
}: MeldingVeegKaartProps) {
  const t = (uk: string, nl: string) => (lang === 'uk' ? uk : nl);
  const [open, setOpen] = useState(() => standaardOpen || Boolean(profiel.standaardUitgeklapt));
  const [aiOpen, setAiOpen] = useState(Boolean(gebeurtenis.aiSamenvatting));
  const [inlineBijlageIdx, setInlineBijlageIdx] = useState<number | null>(null);
  const gedeeldeWeergave = useVlag(WEERGAVE_VLAG, false);
  const [uitstelMenuOpen, setUitstelMenuOpen] = useState(false);
  const [mandaatDuur, setMandaatDuur] = useState<'eenmalig' | '15m'>('eenmalig');
  const [offsetX, setOffsetX] = useState(0);
  const [beschermHint, setBeschermHint] = useState('');
  const [verouderdHint, setVerouderdHint] = useState('');
  const [lokaalUitgevoerd, setLokaalUitgevoerd] = useState<Set<string>>(() => new Set());
  const [lokaalHandmatigOngelezen, setLokaalHandmatigOngelezen] = useState(false);
  const [uitvoerBezig, setUitvoerBezig] = useState('');
  const kaartRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (typeof geforceerdOpen === 'boolean') {
      setOpen(geforceerdOpen);
    }
  }, [geforceerdOpen]);

  useEffect(() => {
    if (typeof geforceerdOpen !== 'boolean' && !standaardOpen) {
      setOpen(Boolean(profiel.standaardUitgeklapt));
    }
  }, [profiel.standaardUitgeklapt, geforceerdOpen, standaardOpen]);

  const verrijkt = useMemo(() => verrijkGebeurtenisVoorPuls(gebeurtenis, lang), [gebeurtenis, lang]);
  const ontvangstStaat = bepaalOntvangstStaat(gebeurtenis);
  const ongelezen = isMeldingOngelezen(gebeurtenis);
  const tellerStaat = bepaalKapselTellerStaat(gebeurtenis, geluidContext ?? { profiel });
  const isFocushoudendOngelezen = handmatigOngelezen || lokaalHandmatigOngelezen;

  // Автоматичне позначення прочитаним при реальній появі капсули на очах у стрічці (IntersectionObserver).
  // Якщо користувач вручну позначив сповіщення як непрочитане (свайпом направо або кнопкою) для збереження фокуса,
  // автопрочитання призупиняється до наступного відкриття панелі.
  useEffect(() => {
    if (!zichtActief || profiel.autoGelezenBijZicht === false || !onZichtGelezen || isFocushoudendOngelezen) return undefined;
    if (!ongelezen && ontvangstStaat === 'gelezen') return undefined;
    const el = kaartRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return undefined;

    let zichtTimer: number | undefined;
    const stopWaarnemen = abonneerZichtKaart(el, (entry) => {
      const zichtbaar =
        entry.isIntersecting &&
        entry.intersectionRatio >= 0.65 &&
        (typeof document === 'undefined' || !document.hidden);
      if (zichtbaar) {
        if (zichtTimer === undefined) {
          zichtTimer = window.setTimeout(() => {
            zichtTimer = undefined;
            onZichtGelezen();
          }, 600);
        }
      } else if (zichtTimer !== undefined) {
        window.clearTimeout(zichtTimer);
        zichtTimer = undefined;
      }
    });
    return () => {
      if (zichtTimer !== undefined) window.clearTimeout(zichtTimer);
      stopWaarnemen();
    };
  }, [zichtActief, profiel.autoGelezenBijZicht, ongelezen, ontvangstStaat, onZichtGelezen, isFocushoudendOngelezen]);

  const sleep = useRef<{
    actief: boolean;
    id: number;
    startX: number;
    startY: number;
    laatsteDx: number;
    locked: 'hor' | 'vert' | null;
  }>({ actief: false, id: -1, startX: 0, startY: 0, laatsteDx: 0, locked: null });
  const hintTimerRef = useRef<number | undefined>(undefined);
  const negeerKlikRef = useRef(false);

  useEffect(
    () => () => {
      if (hintTimerRef.current !== undefined) window.clearTimeout(hintTimerRef.current);
    },
    [],
  );

  const veegRegels = profiel.veeg;
  const richting: 'links' | 'rechts' | null = offsetX > 12 ? 'rechts' : offsetX < -12 ? 'links' : null;
  const veegEval = richting ? evalueerVeeg(richting, veegRegels, gebeurtenis) : null;

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!veegRegels.actief || e.button > 0) return;
    const doel = e.target as HTMLElement | null;
    const geblokkeerd = doel?.closest('button,a,input,select,textarea,audio,video,iframe,[data-geen-veeg]');
    if (geblokkeerd && !geblokkeerd.classList.contains('mel-kaart-titel-knop')) return;
    sleep.current = { actief: true, id: e.pointerId, startX: e.clientX, startY: e.clientY, laatsteDx: 0, locked: null };
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!sleep.current.actief || sleep.current.id !== e.pointerId) return;
    const dx = e.clientX - sleep.current.startX;
    const dy = e.clientY - sleep.current.startY;
    if (!sleep.current.locked) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) {
        sleep.current.locked = 'vert';
        sleep.current.actief = false;
        return;
      }
      if (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy)) {
        sleep.current.locked = 'hor';
        if (typeof window !== 'undefined') window.getSelection?.()?.removeAllRanges?.();
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          /* не критично */
        }
      }
    }
    if (sleep.current.locked === 'hor') {
      const begrensd = Math.max(-150, Math.min(150, dx));
      sleep.current.laatsteDx = begrensd;
      setOffsetX(begrensd);
    }
  };

  const afrondenVeeg = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!sleep.current.actief || sleep.current.id !== e.pointerId) return;
    const wasHor = sleep.current.locked === 'hor';
    const rawDx = e.type === 'pointercancel' ? sleep.current.laatsteDx : e.clientX - sleep.current.startX;
    const dx = Math.max(-150, Math.min(150, Math.abs(rawDx) > 0 ? rawDx : sleep.current.laatsteDx));
    sleep.current.actief = false;
    sleep.current.locked = null;
    sleep.current.laatsteDx = 0;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* ігноруємо */
    }
    setOffsetX(0);
    if (!wasHor) return;
    if (Math.abs(dx) > 12) {
      negeerKlikRef.current = true;
      window.setTimeout(() => {
        negeerKlikRef.current = false;
      }, 150);
    }

    if (Math.abs(dx) < veegRegels.drempelPx) return;
    const kant = dx > 0 ? 'rechts' : 'links';
    const res = evalueerVeeg(kant, veegRegels, gebeurtenis);
    if (!res.uitvoeren) {
      if (res.reden === 'kritiek_beschermd') {
        setBeschermHint(
          t(
            'Критичне сповіщення безпеки не можна змахнути в архів до перегляду.',
            'Kritieke beveiligingsmelding is beschermd tegen per ongeluk archiveren.',
          ),
        );
        if (hintTimerRef.current !== undefined) window.clearTimeout(hintTimerRef.current);
        hintTimerRef.current = window.setTimeout(() => setBeschermHint(''), 3200);
      }
      return;
    }

    if (veegRegels.trilling && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(14);
      } catch {
        /* без вібрації */
      }
    }

    if (res.actie === 'gelezen') void onStatus('gelezen');
    else if (res.actie === 'ongelezen') {
      setLokaalHandmatigOngelezen(true);
      onHandmatigOngelezen?.();
      void onStatus('nieuw');
    } else if (res.actie === 'archief') void onStatus('archief');
    else if (res.actie === 'uitstellen') void onStatus('uitgesteld', 30);
    else if (res.actie === 'uitklappen') setOpen((v) => !v);
  };

  const samengevoegdeUitgevoerdeSleutels = useMemo(() => {
    if (!lokaalUitgevoerd.size && !uitgevoerdeActieSleutels?.size) return undefined;
    const s = new Set<string>(uitgevoerdeActieSleutels ? Array.from(uitgevoerdeActieSleutels) : []);
    for (const k of lokaalUitgevoerd) s.add(k);
    return s;
  }, [lokaalUitgevoerd, uitgevoerdeActieSleutels]);

  const markeerActieLokaalUitgevoerd = (actieId: string) => {
    setLokaalUitgevoerd((oud) => {
      const volgende = new Set(oud);
      volgende.add(`${gebeurtenis.id}::${actieId}`);
      if (gebeurtenis.externeSleutel) volgende.add(`${gebeurtenis.externeSleutel}::${actieId}`);
      return volgende;
    });
    onRegistreerUitgevoerdeActie?.(actieId);
  };

  const toonVerouderdReden = (redenUk: string, redenNl: string) => {
    const tekst = lang === 'nl' ? redenNl : redenUk;
    setVerouderdHint(tekst);
    if (hintTimerRef.current !== undefined) window.clearTimeout(hintTimerRef.current);
    hintTimerRef.current = window.setTimeout(() => setVerouderdHint(''), 5200);
  };

  const paginaSignaalId =
    typeof gebeurtenis.meta?.paginaSignaalId === 'string' ? gebeurtenis.meta.paginaSignaalId : '';
  const isPaginaSignaalMetEigenActie =
    Boolean(paginaSignaalId) && gebeurtenis.acties.some((a) => a.id.startsWith('ps:'));
  const heeftBevestigingsNiveau =
    !isPaginaSignaalMetEigenActie && (verrijkt.niveau === 'gevaar' || verrijkt.niveau === 'besluit');
  const isActiefBesluit =
    heeftBevestigingsNiveau &&
    gebeurtenis.status !== 'opgelost' &&
    gebeurtenis.status !== 'archief';
  const bevestigingBeschikbaarheid = useMemo(
    () =>
      isActiefBesluit
        ? bepaalActieBeschikbaarheid(gebeurtenis, { id: 'bevestig', soort: 'api' }, {
            uitgevoerdeSleutels: samengevoegdeUitgevoerdeSleutels,
            stroom: stroomVoorBeschikbaarheid,
          })
        : { beschikbaar: true, redenUk: '', redenNl: '' },
    [isActiefBesluit, gebeurtenis, samengevoegdeUitgevoerdeSleutels, stroomVoorBeschikbaarheid],
  );
  const vereistBevestiging = isActiefBesluit && bevestigingBeschikbaarheid.beschikbaar;

  const inlogBevestigingsStaat = useMemo(
    () =>
      isActiefBesluit
        ? bepaalInlogBevestigingsStaat(gebeurtenis, {
            apparaatId: vindApparaatIdVoorBevestiging(gebeurtenis),
            stroom: stroomVoorBeschikbaarheid,
          })
        : { toonDitWasIk: true },
    [isActiefBesluit, gebeurtenis, stroomVoorBeschikbaarheid],
  );

  const voerActie = async (actie: MeldingActie) => {
    const beschik = bepaalActieBeschikbaarheid(gebeurtenis, actie, {
      uitgevoerdeSleutels: samengevoegdeUitgevoerdeSleutels,
      stroom: stroomVoorBeschikbaarheid,
    });
    if (!beschik.beschikbaar) {
      setOpen(true);
      toonVerouderdReden(beschik.redenUk, beschik.redenNl);
      return;
    }
    if (actie.id.startsWith('ps:')) {
      const delen = actie.id.split(':');
      const sigId = delen.slice(1, -1).join(':');
      const actId = delen[delen.length - 1];
      setUitvoerBezig(actie.id);
      try {
        await voerPaginaSignaalActieUit(sigId, actId);
        if (sigId === 'band:sleutelkluis') {
          onOpenActie?.(actie);
        } else {
          markeerActieLokaalUitgevoerd(actie.id);
        }
      } finally {
        setUitvoerBezig('');
      }
      return;
    }
    if (actie.soort === 'bijlage') {
      if (gebeurtenis.bijlagen.length) {
        setOpen(true);
        setInlineBijlageIdx(0);
      }
      return;
    }
    if (actie.soort === 'ai') {
      setOpen(true);
      setAiOpen(true);
      return;
    }
    if (actie.soort === 'status' && actie.statusDoel) {
      markeerActieLokaalUitgevoerd(actie.id);
      await onStatus(actie.statusDoel, actie.uitstelMinuten);
      return;
    }
    if (actie.soort === 'api') {
      const veiligeApiUrl = veiligeMeldingUrl(actie.href, 500);
      setUitvoerBezig(actie.id);
      try {
        if (veiligeApiUrl) {
          await api.post(veiligeApiUrl, {});
        }
        markeerActieLokaalUitgevoerd(actie.id);
        onOpenActie?.(actie);
      } catch {
        /* помилка виконання фіксується без навігації */
      } finally {
        setUitvoerBezig('');
      }
      return;
    }
    const behandelSlimmeNavigatie = (href: string, actie?: MeldingActie): boolean => {
      if (typeof window === 'undefined' || gebeurtenis.subdomein !== 'mail') return false;
      if (!window.location.hostname.startsWith('mail.')) return false;
      let msgId = typeof gebeurtenis.meta?.messageId === 'string' ? gebeurtenis.meta.messageId.trim() : '';
      let accId = typeof gebeurtenis.meta?.accountId === 'string' ? gebeurtenis.meta.accountId.trim() : '';
      if (!msgId) {
        try {
          const url = new URL(href, window.location.origin);
          msgId = (url.searchParams.get('messageId') || url.searchParams.get('id') || '').trim();
          if (!accId) accId = (url.searchParams.get('accountId') || '').trim();
        } catch {
          /* стандартна навігація */
        }
      }
      if (!msgId) return false;
      window.dispatchEvent(
        new CustomEvent('mijn-ruimte:mail-open-actie', {
          detail: {
            messageId: msgId,
            accountId: accId || undefined,
            actie: actie?.id === 'mail-antwoorden' ? 'antwoorden' : 'openen',
          },
        }),
      );
      if (actie) onOpenActie?.(actie);
      return true;
    };

    const veiligeHref = veiligeMeldingUrl(actie.href, 500);
    if (veiligeHref) {
      if (behandelSlimmeNavigatie(veiligeHref, actie)) return;
      onOpenActie?.(actie);
      if (typeof window !== 'undefined') window.location.assign(veiligeHref);
    }
  };

  const wisselKapselOpen = () => {
    onSelect?.();
    setOpen((v) => !v);
    if (!isFocushoudendOngelezen && (ongelezen || ontvangstStaat !== 'gelezen')) {
      if (onZichtGelezen) onZichtGelezen();
      else if (gebeurtenis.status === 'nieuw') void onStatus('gelezen');
    }
  };

  const paginaLink = veiligeMeldingUrl(gebeurtenis.meta?.link, 500) || '';
  const primaireActieHref =
    gebeurtenis.acties.filter((a) => a.soort !== 'api').map((a) => veiligeMeldingUrl(a.href, 500)).find(Boolean) || paginaLink;
  const beveiligingNietIkHref =
    primaireActieHref || veiligeMeldingUrl('https://id.tarasevych.com/sessies', 500) || 'https://id.tarasevych.com/sessies';
  const behandelLinkKlik = (href: string, actie: MeldingActie | undefined, e: { preventDefault: () => void; stopPropagation: () => void }) => {
    e.stopPropagation();
    if (typeof window !== 'undefined' && gebeurtenis.subdomein === 'mail' && window.location.hostname.startsWith('mail.')) {
      let msgId = typeof gebeurtenis.meta?.messageId === 'string' ? gebeurtenis.meta.messageId.trim() : '';
      let accId = typeof gebeurtenis.meta?.accountId === 'string' ? gebeurtenis.meta.accountId.trim() : '';
      if (!msgId) {
        try {
          const parsed = new URL(href, window.location.origin);
          msgId = (parsed.searchParams.get('messageId') || parsed.searchParams.get('id') || '').trim();
          if (!accId) accId = (parsed.searchParams.get('accountId') || '').trim();
        } catch {
          /* звичайний перехід за посиланням */
        }
      }
      if (msgId) {
        e.preventDefault();
        window.dispatchEvent(
          new CustomEvent('mijn-ruimte:mail-open-actie', {
            detail: {
              messageId: msgId,
              accountId: accId || undefined,
              actie: actie?.id === 'mail-antwoorden' ? 'antwoorden' : 'openen',
            },
          }),
        );
      }
    }
    if (actie) onOpenActie?.(actie);
  };
  const eigenActies = useMemo(
    () =>
      gebeurtenis.acties.filter(
        (a) =>
          a.id !== 'open-link' &&
          a.id !== 'open-bijlagen' &&
          a.id !== 'ai-ontleden' &&
          a.id !== 'uitstel-30' &&
          a.id !== 'oplossen' &&
          a.id !== `open-${gebeurtenis.subdomein}`,
      ),
    [gebeurtenis.acties, gebeurtenis.subdomein],
  );
  const eigenActiesMetStaat = useMemo(
    () =>
      eigenActies.length
        ? eigenActies.map((actie) => ({
            actie,
            staat: bepaalActieBeschikbaarheid(gebeurtenis, actie, {
              uitgevoerdeSleutels: samengevoegdeUitgevoerdeSleutels,
              stroom: stroomVoorBeschikbaarheid,
            }),
          }))
        : [],
    [eigenActies, gebeurtenis, samengevoegdeUitgevoerdeSleutels, stroomVoorBeschikbaarheid],
  );
  const actueleEigenActies = useMemo(() => {
    const beschikbare = eigenActiesMetStaat.filter((x) => x.staat.beschikbaar).map((x) => x.actie);
    return kluisInlineSlot ? beschikbare.filter((act) => !act.id.endsWith(':ontgrendel-kaart')) : beschikbare;
  }, [eigenActiesMetStaat, kluisInlineSlot]);
  const heeftActieveBijlageOfActie =
    gebeurtenis.status !== 'opgelost' &&
    gebeurtenis.status !== 'archief' &&
    (gebeurtenis.bijlagen.length > 0 || actueleEigenActies.length > 0);
  // У згорнутому стані показуємо нижній ряд кнопок ТІЛЬКИ якщо є актуальні дії або вкладення;
  // неактуальні (сірі) кнопки під згорнутою капсулою автоматично ховаються і стають видимими лише при розгортанні сповіщення.
  const toonOnderKapsels = !open && (vereistBevestiging || heeftActieveBijlageOfActie);
  const kaartStaat = bepaalKaartStaat(gebeurtenis, verrijkt.niveau);
  const schemaNaam = MELDING_SCHEMAS[verrijkt.schemaId]?.naam[lang === 'nl' ? 1 : 0] || verrijkt.schemaNaam;
  const zichtbareTitel = schoonKaartTitel(gebeurtenis.titel);
  const persoonAvataar = useMemo(() => vindPersoonInitialen(gebeurtenis), [gebeurtenis]);
  const citaatTekst = useMemo(() => bouwtCitaatTekst(gebeurtenis, paginaSignaalId), [gebeurtenis, paginaSignaalId]);
  const schoonContextVoorDetails = useMemo(() => {
    const ruw = (gebeurtenis.contextLabel || '').trim();
    if (!ruw || /^[a-z_]+\s*·\s*[a-z_]+$/i.test(ruw)) return '';
    return ruw
      .split(/\s*·\s*/)
      .map((stuk) => vertaalAanmeldMethode(stuk, lang) || stuk.trim())
      .filter(Boolean)
      .join(' · ');
  }, [gebeurtenis.contextLabel, lang]);

  const kapselSubTekst = useMemo(() => {
    const ruwCtx = (gebeurtenis.contextLabel || '').trim();
    const schoonCtx = /^[a-z_]+\s*·\s*[a-z_]+$/i.test(ruwCtx) ? '' : ruwCtx;
    const zonderCitaatDubbel = citaatTekst ? '' : (gebeurtenis.bericht || '').trim();
    const ruwKand = (schoonCtx || zonderCitaatDubbel).trim();
    if (!ruwKand) return '';

    const inlogMatch = /^(?:Вхід\s*—\s*спосіб|Aanmelding\s*—\s*methode):\s*([^·]+?)\s*·\s*([^·]+?)\s*·\s*(?:пристрій|apparaat)\s*«([^»]+)»(?:\s*·\s*(?:регіон за IP:\s*|regio volgens IP:\s*)?([^·.]+))?/i.exec(
      ruwKand,
    );
    let kand: string;
    if (inlogMatch) {
      const mTekst = vertaalAanmeldMethode(inlogMatch[1].trim(), lang) || inlogMatch[1].trim();
      const appTekst = inlogMatch[3].trim();
      const regTekst = (inlogMatch[4] || '').trim();
      const schoonReg = /^(?:регіон невідомий|regio onbekend|обліковий запис|account)/i.test(regTekst) ? '' : regTekst;
      kand = [mTekst, appTekst, schoonReg].filter(Boolean).join(' · ');
    } else {
      const zonderInstructie = ruwKand.split(/\.\s*(?:Якщо це були ви|Was u dit)/i)[0].trim();
      kand = zonderInstructie
        .split(/\s*·\s*/)
        .map((stuk) => vertaalAanmeldMethode(stuk, lang) || stuk.trim())
        .filter(Boolean)
        .join(' · ');
    }

    if (!kand || /^[a-z_]+\s*·\s*[a-z_]+$/i.test(kand)) return '';
    if (kand.toLowerCase() === zichtbareTitel.toLowerCase()) return '';
    return kand.slice(0, 110);
  }, [gebeurtenis.contextLabel, gebeurtenis.bericht, zichtbareTitel, lang]);

  const technischeActieCode =
    typeof gebeurtenis.meta?.actieCode === 'string' ? gebeurtenis.meta.actieCode.trim() : '';
  const technischeFoutCode =
    typeof gebeurtenis.meta?.foutCode === 'string' ? gebeurtenis.meta.foutCode.trim() : '';

  const bevestigDitWasIk = async () => {
    if (!bevestigingBeschikbaarheid.beschikbaar) {
      setOpen(true);
      toonVerouderdReden(bevestigingBeschikbaarheid.redenUk, bevestigingBeschikbaarheid.redenNl);
      return;
    }
    const apparaatId = vindApparaatIdVoorBevestiging(gebeurtenis);
    if (apparaatId && typeof fetch === 'function') {
      try {
        await fetch('/api/meldingen/apparaat-bekend', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: apparaatId }),
        });
      } catch {
        /* мережевий збій не блокує локальне вирішення картки */
      }
    }
    markeerActieLokaalUitgevoerd('bevestig');
    await onStatus('opgelost');
  };

  const kortOnderdeel = (() => {
    const Vol = subdomeinMenselijkLabel(gebeurtenis.subdomein, lang);
    const kaart: Partial<Record<string, [string, string]>> = {
      admin: ['Керування', 'Beheer'],
      github: ['GitHub', 'GitHub'],
      hub: ['Простір', 'Ruimte'],
      id: ['Вхід і ключі', 'Toegang'],
      cloud: ['Хмара', 'Cloud'],
      mcp: ['Міст ШІ', 'AI-brug'],
      api: ['Інтеграції', 'API'],
      crm: ['Контакти', 'CRM'],
    };
    const paar = kaart[gebeurtenis.subdomein];
    return paar ? paar[lang === 'nl' ? 1 : 0] : Vol;
  })();

  const openSnelBijlage = (idx: number) => {
    onSelect?.();
    if (bijlageVoorkeur.inlineSpeler) {
      setOpen(true);
      setInlineBijlageIdx(idx);
    } else {
      onOpenBijlageModaal(idx);
    }
    if (!isFocushoudendOngelezen && (ongelezen || ontvangstStaat !== 'gelezen')) {
      if (onZichtGelezen) onZichtGelezen();
      else if (gebeurtenis.status === 'nieuw') void onStatus('gelezen');
    }
  };

  return (
    <div
      className={`mel-veeg-houder${inGroep ? ' is-in-groep' : ''}${toonOnderKapsels ? ' heeft-onder-kapsels' : ''}${ongelezen ? ' is-houder-ongelezen' : ''} is-houder-staat-${kaartStaat}${paginaSignaalId ? ' is-pagina-signaal-rij' : ''}`}
      data-testid={`mel-kaart-${gebeurtenis.id}`}
      data-signaal-id={paginaSignaalId || undefined}
    >
      <div className={`mel-veeg-kapsel-baan${open ? ' is-open' : ' is-ingeklapt'}`}>
        {richting && veegEval && (
          <div
            className={`mel-veeg-achtergrond is-${richting}${veegEval.uitvoeren ? '' : ' is-geblokkeerd'}`}
            aria-hidden='true'
          >
            {veegEval.uitvoeren ? (
              veegEval.actie === 'archief' ? (
                <Archive size={15} aria-hidden='true' />
              ) : veegEval.actie === 'gelezen' || veegEval.actie === 'ongelezen' ? (
                veegEval.actie === 'gelezen' ? <Check size={15} aria-hidden='true' /> : <BellDot size={15} aria-hidden='true' />
              ) : veegEval.actie === 'uitstellen' ? (
                <Clock3 size={15} aria-hidden='true' />
              ) : (
                <ChevronDown size={15} aria-hidden='true' />
              )
            ) : (
              <ShieldAlert size={15} aria-hidden='true' />
            )}
            <span>{veegEval.uitvoeren ? veegLabel(veegEval.actie, lang) : t('Захист безпеки', 'Beveiligingsblokkade')}</span>
          </div>
        )}

        <article
          ref={kaartRef}
          className={`mel-kaart puls-kaart is-kapsel${open ? ' is-open' : ' is-ingeklapt'}${ongelezen ? ' is-ongelezen' : ' is-gelezen'}${vereistBevestiging ? ' is-hoofdfocus' : ''} is-niveau-${verrijkt.niveau} is-staat-${kaartStaat} is-prio-${gebeurtenis.prioriteit} is-status-${gebeurtenis.status}${geselecteerd ? ' is-geselecteerd' : ''}`}
          data-kapsel-open={open ? '1' : '0'}
          data-kapsel-ongelezen={ongelezen ? '1' : '0'}
          style={offsetX ? { transform: `translate3d(${offsetX}px, 0, 0)` } : undefined}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={afrondenVeeg}
          onPointerCancel={afrondenVeeg}
          onClick={(e) => {
            if (negeerKlikRef.current) return;
            const doel = e.target as HTMLElement | null;
            if (doel?.closest('button,a,input,select,textarea,[data-geen-veeg]')) return;
            wisselKapselOpen();
          }}
        >
          {/* Рядок 2026: аватар 36px + живий заголовок із чипом сервісу + тихі метадані з часом та галочками (✓ / ✓✓ / ⏳) */}
          <div className='puls-kapsel-rij'>
            <div className='puls-avataar-kolom'>
              {persoonAvataar ? (
                <>
                  <span className={`puls-persoon-avataar ${persoonAvataar.kleurKlas}`} aria-hidden='true'>
                    {persoonAvataar.initialen}
                  </span>
                  <span className='puls-avataar-mini' aria-hidden='true'>
                    <PulsBronTeken anker={verrijkt.anker} maat={14} />
                  </span>
                </>
              ) : (
                <PulsBronTeken anker={verrijkt.anker} maat={open ? 34 : 36} />
              )}
            </div>

            <div className='puls-kapsel-inhoud-kolom'>
              <div className='puls-kapsel-hoofd-lijn'>
                <button
                  type='button'
                  className='mel-kaart-titel-knop puls-kapsel-titel-knop'
                  aria-expanded={open}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (negeerKlikRef.current) return;
                    wisselKapselOpen();
                  }}
                >
                  <span className='puls-kapsel-titel-lijn'>
                    <strong>{zichtbareTitel}</strong>
                    {!open && kortOnderdeel ? (
                      <span className='puls-inline-onderdeel-chip' data-kanaal={gebeurtenis.kanaal}>
                        <i className='puls-onderdeel-vierkant' aria-hidden='true' />
                        <span>{kortOnderdeel}</span>
                      </span>
                    ) : null}
                  </span>
                </button>
              </div>

              <div className='puls-kapsel-meta-balk'>
                <div className='puls-kapsel-meta-links'>
                  <span className='mel-tijd'>{relatieveTijd(gebeurtenis.bijgewerktOp, lang)}</span>
                  {!open && kapselSubTekst ? (
                    <>
                      <span className='puls-meta-punt' aria-hidden='true'>·</span>
                      <span className='puls-kapsel-sub'>{kapselSubTekst}</span>
                    </>
                  ) : null}
                </div>

                <span className='puls-kapsel-rechts'>
                  {!open && (
                    <span className='puls-zweef-micro' data-geen-veeg='1' onClick={(e) => e.stopPropagation()}>
                      {!(vereistBevestiging && ongelezen) && (
                        <button
                          type='button'
                          className='puls-micro-knop'
                          title={ongelezen ? t('Позначити прочитаним', 'Als gelezen markeren') : t('Позначити як непрочитане', 'Als ongelezen markeren')}
                          aria-label={ongelezen ? t('Позначити прочитаним', 'Als gelezen markeren') : t('Позначити як непрочитане', 'Als ongelezen markeren')}
                          onClick={() => {
                            if (ongelezen) {
                              void onStatus('gelezen');
                            } else {
                              setLokaalHandmatigOngelezen(true);
                              onHandmatigOngelezen?.();
                              void onStatus('nieuw');
                            }
                          }}
                        >
                          {ongelezen ? <Check aria-hidden='true' /> : <BellDot aria-hidden='true' />}
                        </button>
                      )}
                      <button
                        type='button'
                        className='puls-micro-knop'
                        title={t('Швидкий розбір ШІ', 'Snelle AI-duiding')}
                        aria-label={t('Швидкий розбір ШІ', 'Snelle AI-duiding')}
                        onClick={() => {
                          setOpen(true);
                          setAiOpen(true);
                        }}
                      >
                        <Sparkles aria-hidden='true' />
                      </button>
                      {!(vereistBevestiging && ongelezen) && (
                        <button
                          type='button'
                          className='puls-micro-knop'
                          title={gebeurtenis.status === 'archief' ? t('Повернути з архіву', 'Uit archief terugzetten') : t('Перенести в архів', 'Archiveren')}
                          aria-label={gebeurtenis.status === 'archief' ? t('Повернути з архіву', 'Uit archief terugzetten') : t('Перенести в архів', 'Archiveren')}
                          onClick={() => void onStatus(gebeurtenis.status === 'archief' ? 'gelezen' : 'archief')}
                        >
                          {gebeurtenis.status === 'archief' ? <RotateCcw aria-hidden='true' /> : <Archive aria-hidden='true' />}
                        </button>
                      )}
                    </span>
                  )}
                  {gebeurtenis.autoGearchiveerd && gebeurtenis.status === 'archief' && !open && (
                    <span
                      className='puls-auto-archief-pil'
                      title={t('Автоматично перенесено в архів за правилами фільтрів каналу', 'Automatisch naar archief verplaatst volgens kanaalfilter')}
                    >
                      <Filter aria-hidden='true' />
                      <span>{t('Фільтр', 'Filter')}</span>
                    </span>
                  )}
                  {gebeurtenis.bijlagen.length > 0 && !open && !toonOnderKapsels && (
                    <span
                      className='puls-kapsel-bijlage-stip'
                      title={t(`Вкладень: ${gebeurtenis.bijlagen.length}`, `Bijlagen: ${gebeurtenis.bijlagen.length}`)}
                      aria-hidden='true'
                    >
                      <Paperclip />
                    </span>
                  )}
                  {!verbergHerhaalKapsel && tellerStaat.zichtbaar && (
                    <PulsAantalKapsel
                      aantal={tellerStaat.aantal}
                      metGeluid={tellerStaat.toon === 'geluid'}
                      lang={lang}
                    />
                  )}
                  {verrijkt.klimopKernZegel && <PulsKlimopZegel lang={lang} compact />}
                  <PulsOntvangstVinkjes
                    staat={ontvangstStaat}
                    afgeleverdOp={gebeurtenis.afgeleverdOp}
                    gelezenOp={gebeurtenis.gelezenOp}
                    autoGearchiveerd={gebeurtenis.autoGearchiveerd}
                    lang={lang}
                  />
                  <ChevronDown className={`mel-pijl-klap${open ? ' is-open' : ''}`} aria-hidden='true' />
                </span>
              </div>

              {!open && citaatTekst && (
                <div className='puls-citaat-inzet' data-qa-id='puls-citaat-inzet'>
                  {citaatTekst}
                </div>
              )}

              {/* Однорядкові круглі кнопки-капсули та компактна картка файла всередині колонки змісту, щоб не обрізатися й ковзати разом із капсулою */}
              {toonOnderKapsels && (
                <div
                  className='puls-kapsel-onder-rij'
                  data-geen-veeg='1'
                  onClick={(e) => e.stopPropagation()}
                >
                  <span className='puls-kapsel-koppeling' aria-hidden='true' />

                  {vereistBevestiging ? (
                    verrijkt.niveau === 'gevaar' ? (
                      <>
                        <a
                          className='puls-bevestig-pil is-fout'
                          href={beveiligingNietIkHref}
                          data-qa-id='puls-onder-niet-ik'
                          onClick={(e) => behandelLinkKlik(beveiligingNietIkHref, undefined, e)}
                        >
                          <ShieldAlert aria-hidden='true' />
                          <span>{verrijkt.knoppenPaar?.[0] || t('Це не я', 'Dit was ik niet')}</span>
                        </a>
                        {inlogBevestigingsStaat.toonDitWasIk && (
                          <button type='button' className='puls-bevestig-pil is-goed' data-qa-id='puls-onder-was-ik' onClick={() => void bevestigDitWasIk()}>
                            <ShieldCheck aria-hidden='true' />
                            <span>{verrijkt.knoppenPaar?.[1] || t('Це я', 'Dit was ik')}</span>
                          </button>
                        )}
                      </>
                    ) : (
                      <>
                        <button
                          type='button'
                          className='puls-bevestig-pil is-zacht'
                          onClick={() => {
                            markeerActieLokaalUitgevoerd('bevestig');
                            void onStatus('archief');
                          }}
                        >
                          <XCircle aria-hidden='true' />
                          <span>{verrijkt.knoppenPaar?.[0] || t('Відхилити', 'Weigeren')}</span>
                        </button>
                        {primaireActieHref ? (
                          <a className='puls-bevestig-pil is-let' href={primaireActieHref} onClick={(e) => behandelLinkKlik(primaireActieHref, undefined, e)}>
                            <KeyRound aria-hidden='true' />
                            <span>{verrijkt.knoppenPaar?.[1] || t('Дозволити', 'Toestaan')}</span>
                          </a>
                        ) : (
                          <button
                            type='button'
                            className='puls-bevestig-pil is-let'
                            onClick={() => {
                              markeerActieLokaalUitgevoerd('bevestig');
                              void onStatus('opgelost');
                            }}
                          >
                            <KeyRound aria-hidden='true' />
                            <span>{verrijkt.knoppenPaar?.[1] || t('Дозволити', 'Toestaan')}</span>
                          </button>
                        )}
                      </>
                    )
                  ) : (
                    <>
                      {gebeurtenis.bijlagen.length > 0 && (() => {
                        const eerste = gebeurtenis.bijlagen[0];
                        const info = classificeerBijlage(eerste);
                        const ext = kortBestandExt(eerste.naam);
                        return (
                          <div className={`puls-bestand-stroom-kader${gebeurtenis.bijlagen.length > 1 ? ' is-stapel' : ''}`}>
                            <button
                              type='button'
                              className={`puls-bevestig-pil is-bestand is-bestand-kaart is-formaat-${info.familie}`}
                              title={t(
                                `Відкрити файл: ${eerste.naam}`,
                                `Bestand openen: ${eerste.naam}`,
                              )}
                              onClick={() => openSnelBijlage(0)}
                            >
                              <span className='puls-bestand-ext-blok' aria-hidden='true'>
                                {ext}
                              </span>
                              <span className='puls-bestand-tekst-blok'>
                                <span className='puls-bestand-titel-tekst'>
                                  {eerste.naam}
                                  {gebeurtenis.bijlagen.length > 1 ? ` +${gebeurtenis.bijlagen.length - 1}` : ''}
                                </span>
                                <small className='puls-bestand-grootte-tekst'>
                                  {formaatGrootte(eerste.grootteBytes)}
                                  {gebeurtenis.bijlagen.length > 1
                                    ? ` · ${gebeurtenis.bijlagen[1].naam}`
                                    : ''}
                                </small>
                              </span>
                              <Download className='puls-bestand-actie-icoon' aria-hidden='true' />
                            </button>
                          </div>
                        );
                      })()}

                      {actueleEigenActies.slice(0, gebeurtenis.bijlagen.length > 0 ? 1 : 2).map((act, actIdx) => {
                        const actHref = veiligeMeldingUrl(act.href, 500);
                        const actLabel = lang === 'nl' ? act.labelNl : act.labelUk;
                        const isPrimair =
                          act.id === 'mail-antwoorden' ||
                          act.id.endsWith(':ontgrendel-kaart') ||
                          act.id.endsWith(':herladen') ||
                          (actIdx === 0 && actueleEigenActies.length > 1 && !act.id.endsWith(':sluiten'));
                        return act.soort !== 'api' && actHref ? (
                          <a
                            key={act.id}
                            className={`puls-bevestig-pil ${isPrimair ? 'is-primair-knop' : 'is-zacht'}`}
                            href={actHref}
                            onClick={(e) => behandelLinkKlik(actHref, act, e)}
                          >
                            {kiesActieIcoon(act.id, act.soort)}
                            <span>{actLabel}</span>
                          </a>
                        ) : (
                          <button
                            key={act.id}
                            type='button'
                            className={`puls-bevestig-pil ${isPrimair ? 'is-primair-knop' : 'is-zacht'}`}
                            disabled={uitvoerBezig === act.id}
                            onClick={() => void voerActie(act)}
                          >
                            {kiesActieIcoon(act.id, act.soort)}
                            <span>{actLabel}</span>
                          </button>
                        );
                      })}

                      {gebeurtenis.bijlagen.length > 0 && actueleEigenActies.length === 0 && paginaLink && (
                        <a className='puls-bevestig-pil is-zacht' href={paginaLink} onClick={(e) => behandelLinkKlik(paginaLink, undefined, e)}>
                          <ArrowUpRight aria-hidden='true' />
                          <span>{t('Відкрити', 'Openen')}</span>
                        </a>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          </div>

          {beschermHint && (
            <div className='mel-bescherm-hint' role='alert'>
              <ShieldAlert aria-hidden='true' />
              <span>{beschermHint}</span>
            </div>
          )}

          {/* Повні подробиці, вкладення, квитанція часу доставки/прочитання та дії: приховані за замовчуванням у капсулі, розкриваються за натиском */}
        <div className='mel-kaart-details' hidden={!open} data-geen-veeg='1' onClick={(e) => e.stopPropagation()}>
          <div className='mel-kaart-meta puls-meta-slank'>
            <span className='puls-meta-onderdeel' title={subdomeinMenselijkLabel(gebeurtenis.subdomein, lang)}>
              {kortOnderdeel}
            </span>
            <span className='puls-meta-punt' aria-hidden='true'>·</span>
            <span
              className={`puls-schema-chip is-staat-${kaartStaat}`}
              data-puls-schema={verrijkt.schemaId}
              data-puls-staat={kaartStaat}
            >
              {schemaNaam}
            </span>
            {kaartStaat !== 'goed' && gebeurtenis.prioriteit === 'kritiek' && (
              <span className={`mel-prio is-${gebeurtenis.prioriteit}`}>
                {prioriteitLabel(gebeurtenis.prioriteit, lang)}
              </span>
            )}
            {schoonContextVoorDetails && (
              <>
                <span className='puls-meta-punt' aria-hidden='true'>·</span>
                <small className='mel-context'>{schoonContextVoorDetails}</small>
              </>
            )}
          </div>

          {(gebeurtenis.bericht || gebeurtenis.uitleg) && (
            <p className='mel-bericht is-vol'>{gebeurtenis.bericht || gebeurtenis.uitleg}</p>
          )}

          {verrijkt.mandaat && gebeurtenis.status !== 'opgelost' && gebeurtenis.status !== 'archief' && (
            <PulsMandaatStraalBlok
              mandaat={verrijkt.mandaat}
              gekozenDuur={mandaatDuur}
              onKiesDuur={setMandaatDuur}
              lang={lang}
            />
          )}

          {gebeurtenis.bijlagen.length > 0 && (() => {
            const openBijlage = (idx: number, vanKaart: boolean) => {
              setOpen(true);
              if (bijlageVoorkeur.inlineSpeler) {
                setInlineBijlageIdx((cur) => (cur === idx ? null : idx));
              } else {
                onOpenBijlageModaal(idx);
              }
              if (vanKaart && gebeurtenis.status === 'nieuw') void onStatus('gelezen');
            };
            const oudeStrook = (
              <div className='mel-bijlagen-strook' data-geen-veeg='1'>
                {gebeurtenis.bijlagen.map((b, idx) => (
                  <PulsBestandChip
                    key={b.id}
                    bijlage={b}
                    lang={lang}
                    actief={inlineBijlageIdx === idx}
                    onClick={(e) => {
                      e.stopPropagation();
                      openBijlage(idx, false);
                    }}
                  />
                ))}
              </div>
            );
            if (!open || !gedeeldeWeergave) return oudeStrook;
            return (
              <Suspense fallback={oudeStrook}>
                <div className='mel-bijlagen-kaarten' data-geen-veeg='1'>
                  {gebeurtenis.bijlagen.map((b, idx) => (
                    <MeldingKaartLui
                      key={b.id}
                      taal={lang}
                      bijlage={b}
                      actief={inlineBijlageIdx === idx}
                      onOpen={() => openBijlage(idx, true)}
                    />
                  ))}
                </div>
              </Suspense>
            );
          })()}

          <div className='mel-kaart-acties puls-kaart-acties' data-geen-veeg='1'>
            {!isPaginaSignaalMetEigenActie && verrijkt.gevolgHint && verrijkt.niveau !== 'gewoon' ? (
              <span className='puls-gevolg-hint'>{verrijkt.gevolgHint}</span>
            ) : null}

            <div className='puls-actie-groep puls-kaart-knoppen-rij'>
              {!isPaginaSignaalMetEigenActie && verrijkt.niveau === 'gevaar' ? (
                bevestigingBeschikbaarheid.beschikbaar ? (
                  <>
                    <a
                      className='puls-bevestig-pil is-fout'
                      href={beveiligingNietIkHref}
                      data-qa-id='puls-kaart-niet-ik'
                      onClick={(e) => behandelLinkKlik(beveiligingNietIkHref, undefined, e)}
                    >
                      <ShieldAlert aria-hidden='true' />
                      <span>{verrijkt.knoppenPaar?.[0] || t('Це не я', 'Dit was ik niet')}</span>
                    </a>
                    {inlogBevestigingsStaat.toonDitWasIk && (
                      <button
                        type='button'
                        className='puls-bevestig-pil is-goed'
                        data-qa-id='puls-kaart-was-ik'
                        onClick={(e) => {
                          e.stopPropagation();
                          void bevestigDitWasIk();
                        }}
                      >
                        <ShieldCheck aria-hidden='true' />
                        <span>{verrijkt.knoppenPaar?.[1] || t('Це я', 'Dit was ik')}</span>
                      </button>
                    )}
                  </>
                ) : (
                  <>
                    <button
                      type='button'
                      className='puls-bevestig-pil is-actie-verouderd'
                      aria-disabled='true'
                      data-qa-id='puls-actie-verouderd'
                      title={`${verrijkt.knoppenPaar?.[0] || t('Це не я', 'Dit was ik niet')} — ${t(bevestigingBeschikbaarheid.redenUk, bevestigingBeschikbaarheid.redenNl)}`}
                      onClick={() => toonVerouderdReden(bevestigingBeschikbaarheid.redenUk, bevestigingBeschikbaarheid.redenNl)}
                    >
                      <ShieldAlert aria-hidden='true' />
                      <span>{verrijkt.knoppenPaar?.[0] || t('Це не я', 'Dit was ik niet')}</span>
                    </button>
                    {inlogBevestigingsStaat.toonDitWasIk && (
                      <button
                        type='button'
                        className='puls-bevestig-pil is-actie-verouderd'
                        aria-disabled='true'
                        data-qa-id='puls-actie-verouderd'
                        title={`${verrijkt.knoppenPaar?.[1] || t('Це я', 'Dit was ik')} — ${t(bevestigingBeschikbaarheid.redenUk, bevestigingBeschikbaarheid.redenNl)}`}
                        onClick={() => toonVerouderdReden(bevestigingBeschikbaarheid.redenUk, bevestigingBeschikbaarheid.redenNl)}
                      >
                        <ShieldCheck aria-hidden='true' />
                        <span>{verrijkt.knoppenPaar?.[1] || t('Це я', 'Dit was ik')}</span>
                      </button>
                    )}
                  </>
                )
              ) : !isPaginaSignaalMetEigenActie && verrijkt.niveau === 'besluit' ? (
                bevestigingBeschikbaarheid.beschikbaar ? (
                  <>
                    <IcoonActieKnop
                      icoon={<XCircle aria-hidden='true' />}
                      label={verrijkt.knoppenPaar?.[0] || t('Відхилити', 'Weigeren')}
                      stopPropagatie
                      onClick={() => {
                        markeerActieLokaalUitgevoerd('bevestig');
                        void onStatus('archief');
                      }}
                    />
                    <IcoonActieKnop
                      href={primaireActieHref || undefined}
                      toon='primair-let'
                      icoon={<KeyRound aria-hidden='true' />}
                      label={verrijkt.knoppenPaar?.[1] || t('Дозволити', 'Toestaan')}
                      stopPropagatie
                      onClick={
                        primaireActieHref
                          ? undefined
                          : () => {
                              markeerActieLokaalUitgevoerd('bevestig');
                              void onStatus('opgelost');
                            }
                      }
                    />
                  </>
                ) : (
                  <>
                    <button
                      type='button'
                      className='puls-bevestig-pil is-actie-verouderd'
                      aria-disabled='true'
                      data-qa-id='puls-actie-verouderd'
                      title={`${verrijkt.knoppenPaar?.[0] || t('Відхилити', 'Weigeren')} — ${t(bevestigingBeschikbaarheid.redenUk, bevestigingBeschikbaarheid.redenNl)}`}
                      onClick={() => toonVerouderdReden(bevestigingBeschikbaarheid.redenUk, bevestigingBeschikbaarheid.redenNl)}
                    >
                      <XCircle aria-hidden='true' />
                      <span>{verrijkt.knoppenPaar?.[0] || t('Відхилити', 'Weigeren')}</span>
                    </button>
                    <button
                      type='button'
                      className='puls-bevestig-pil is-actie-verouderd'
                      aria-disabled='true'
                      data-qa-id='puls-actie-verouderd'
                      title={`${verrijkt.knoppenPaar?.[1] || t('Дозволити', 'Toestaan')} — ${t(bevestigingBeschikbaarheid.redenUk, bevestigingBeschikbaarheid.redenNl)}`}
                      onClick={() => toonVerouderdReden(bevestigingBeschikbaarheid.redenUk, bevestigingBeschikbaarheid.redenNl)}
                    >
                      <KeyRound aria-hidden='true' />
                      <span>{verrijkt.knoppenPaar?.[1] || t('Дозволити', 'Toestaan')}</span>
                    </button>
                  </>
                )
              ) : (
                <>
                  {gebeurtenis.acties
                    .filter((a) => a.soort === 'api' || (a.soort === 'navigeer' && Boolean(veiligeMeldingUrl(a.href, 500))))
                    .slice(0, 2)
                    .map((actie) => {
                      const veiligeHref = veiligeMeldingUrl(actie.href, 500);
                      const actieLabel = lang === 'nl' ? actie.labelNl : actie.labelUk;
                      const beschik = bepaalActieBeschikbaarheid(gebeurtenis, actie, {
                        uitgevoerdeSleutels: samengevoegdeUitgevoerdeSleutels,
                        stroom: stroomVoorBeschikbaarheid,
                      });
                      if (!beschik.beschikbaar) {
                        return (
                            <button
                            key={actie.id}
                            type='button'
                            className='puls-bevestig-pil is-actie-verouderd'
                            aria-disabled='true'
                            data-qa-id='puls-actie-verouderd'
                            title={`${actieLabel} — ${t(beschik.redenUk, beschik.redenNl)}`}
                            onClick={() => toonVerouderdReden(beschik.redenUk, beschik.redenNl)}
                          >
                            {kiesActieIcoon(actie.id, actie.soort)}
                            <span>{actieLabel}</span>
                          </button>
                        );
                      }
                      return actie.soort !== 'api' && veiligeHref ? (
                        <IcoonActieKnop
                          key={actie.id}
                          href={veiligeHref}
                          icoon={<ExternalLink aria-hidden='true' />}
                          label={actieLabel}
                          stopPropagatie
                        />
                      ) : (
                        <IcoonActieKnop
                          key={actie.id}
                          toon='primair-let'
                          disabled={uitvoerBezig === actie.id}
                          icoon={kiesActieIcoon(actie.id, actie.soort)}
                          label={actieLabel}
                          zichtbareTekst={isPaginaSignaalMetEigenActie ? actieLabel : undefined}
                          stopPropagatie
                          onClick={() => void voerActie(actie)}
                        />
                      );
                    })}

                  {!gebeurtenis.acties.some((a) => a.soort !== 'api' && Boolean(veiligeMeldingUrl(a.href, 500))) && paginaLink && (
                    <IcoonActieKnop
                      href={paginaLink}
                      icoon={<ExternalLink aria-hidden='true' />}
                      label={t('Перейти до сторінки', 'Pagina openen')}
                      stopPropagatie
                    />
                  )}

                  {gebeurtenis.bijlagen.length > 1 && inlineBijlageIdx === null && (
                    <IcoonActieKnop
                      icoon={<Paperclip aria-hidden='true' />}
                      teller={gebeurtenis.bijlagen.length}
                      label={t('Переглянути всі вкладення', 'Alle bijlagen bekijken')}
                      stopPropagatie
                      onClick={() => {
                        setOpen(true);
                        setInlineBijlageIdx(0);
                      }}
                    />
                  )}
                </>
              )}

              <IcoonActieKnop
                toon={aiOpen ? 'actief' : 'standaard'}
                icoon={<Bot aria-hidden='true' />}
                label={t('Швидкий розбір ШІ', 'Snelle AI-duiding')}
                aria-pressed={aiOpen}
                stopPropagatie
                data-qa-id='puls-kaart-ai'
                onClick={() => {
                  setOpen(true);
                  setAiOpen((v) => !v);
                }}
              />

              {gebeurtenis.status !== 'opgelost' && gebeurtenis.status !== 'archief' ? (
                <>
                  {kaartStaat !== 'goed' && (
                    <div className='puls-uitstel-anker'>
                      <IcoonActieKnop
                        toon={uitstelMenuOpen ? 'actief' : 'standaard'}
                        icoon={<Clock3 aria-hidden='true' />}
                        label={t('Відкласти за умовою або часом', 'Uitstellen op voorwaarde of tijd')}
                        ariaLabel={t('Розумне відкладення за умовою', 'Slim voorwaardelijk uitstel')}
                        aria-expanded={uitstelMenuOpen}
                        stopPropagatie
                        onClick={() => {
                          if (onVoorwaardelijkUitstel) {
                            setUitstelMenuOpen((v) => !v);
                          } else {
                            void onStatus('uitgesteld', 30);
                          }
                        }}
                      />
                      {uitstelMenuOpen && onVoorwaardelijkUitstel ? (
                        <PulsUitstelMenu
                          lang={lang}
                          doelSubdomein={gebeurtenis.subdomein}
                          onKies={(soort) => {
                            setUitstelMenuOpen(false);
                            onVoorwaardelijkUitstel(soort);
                          }}
                        />
                      ) : null}
                    </div>
                  )}

                  {kaartStaat === 'goed' && gebeurtenis.status === 'nieuw' ? (
                    <IcoonActieKnop
                      icoon={<Check aria-hidden='true' />}
                      label={t('Позначити прочитаним', 'Als gelezen markeren')}
                      stopPropagatie
                      onClick={() => void onStatus('gelezen')}
                    />
                  ) : (
                    <IcoonActieKnop
                      icoon={<CheckCheck aria-hidden='true' />}
                      label={t('Позначити виконаним', 'Als opgelost markeren')}
                      stopPropagatie
                      onClick={() => void onStatus('opgelost')}
                    />
                  )}

                  <IcoonActieKnop
                    icoon={<Archive aria-hidden='true' />}
                    label={t('Перенести в архів', 'Archiveren')}
                    stopPropagatie
                    onClick={() => void onStatus('archief')}
                  />
                </>
              ) : gebeurtenis.status === 'opgelost' ? (
                <IcoonActieKnop
                  icoon={<RotateCcw aria-hidden='true' />}
                  label={t('Знову відкрити', 'Opnieuw openen')}
                  data-mel-heropenen='1'
                  stopPropagatie
                  onClick={() => void onStatus('nieuw')}
                />
              ) : (
                <IcoonActieKnop
                  icoon={<RotateCcw aria-hidden='true' />}
                  label={t('Повернути з архіву', 'Uit archief terugzetten')}
                  stopPropagatie
                  onClick={() => void onStatus('gelezen')}
                />
              )}

              {gebeurtenis.status === 'gelezen' && (
                <IcoonActieKnop
                  icoon={<BellDot aria-hidden='true' />}
                  label={t('Позначити як непрочитане', 'Als ongelezen markeren')}
                  data-mel-ongelezen='1'
                  stopPropagatie
                  onClick={() => {
                    setLokaalHandmatigOngelezen(true);
                    onHandmatigOngelezen?.();
                    void onStatus('nieuw');
                  }}
                />
              )}
            </div>

            {verouderdHint && (
              <div className='mel-verouderd-reden' role='status' data-qa-id='puls-verouderd-reden'>
                <Info aria-hidden='true' />
                <span>{verouderdHint}</span>
              </div>
            )}
          </div>

          {/* Прогресивне розкриття значків-питань X4 та квитанції доставки у відкритому стані */}
          {open && (
            <>
              <div className='puls-x4-emblemen' data-puls-x4={verrijkt.schemaId}>
                {verrijkt.emblemen.map((emb) => (
                  <div key={emb.vraag} className='puls-x4-cel'>
                    <small>{emb.vraag}</small>
                    <strong>{emb.waarde}</strong>
                  </div>
                ))}
              </div>

              <p className='mel-ontvangst-samenvatting' data-mel-ontvangst-info={ontvangstStaat}>
                <PulsOntvangstVinkjes
                  staat={ontvangstStaat}
                  afgeleverdOp={gebeurtenis.afgeleverdOp}
                  gelezenOp={gebeurtenis.gelezenOp}
                  autoGearchiveerd={gebeurtenis.autoGearchiveerd}
                  lang={lang}
                />
                <span>
                  {ontvangstStaat === 'gelezen'
                    ? `${t('Доставлено', 'Afgeleverd')}: ${tijdVolledig(gebeurtenis.afgeleverdOp || gebeurtenis.aangemaaktOp, lang)} · ${t('Прочитано', 'Gelezen')}: ${tijdVolledig(gebeurtenis.gelezenOp || gebeurtenis.bijgewerktOp, lang)}`
                    : ontvangstStaat === 'afgeleverd'
                      ? `${t('Доставлено в панель', 'Afgeleverd in paneel')}: ${tijdVolledig(gebeurtenis.afgeleverdOp || gebeurtenis.aangemaaktOp, lang)} · ${t('ще не прочитано', 'nog niet gelezen')}`
                      : t('Очікує доставки в клієнтську панель користувача', 'Wacht op aflevering in het gebruikerspaneel')}
                  {gebeurtenis.autoGearchiveerd
                    ? ` · ${t('автоархів за правилом фільтрів', 'auto-archief via filterregel')}`
                    : ''}
                </span>
              </p>

              {(gebeurtenis.herhalingen > 1 || gebeurtenis.bijgewerktOp - gebeurtenis.aangemaaktOp >= 1000) && (
                <p className='mel-tijden-samenvatting' data-mel-verloop-tijden='1'>
                  <Clock3 aria-hidden='true' />
                  {t('Перша поява', 'Eerste keer')}: {tijdVolledig(gebeurtenis.aangemaaktOp, lang)}
                  {' · '}
                  {t('Остання поява', 'Laatste keer')}: {tijdVolledig(gebeurtenis.bijgewerktOp, lang)}
                  {gebeurtenis.bijgewerktOp - gebeurtenis.aangemaaktOp >= 1000
                    ? ` · ${t('Тривалість', 'Duur')}: ${duurTekst(gebeurtenis.bijgewerktOp - gebeurtenis.aangemaaktOp, lang)}`
                    : ''}
                  {!verbergHerhaalKapsel &&
                  gebeurtenis.herhalingen > 1 &&
                  !verrijkt.emblemen.some((emb) => emb.waarde === `×${gebeurtenis.herhalingen}`)
                    ? ` · ×${gebeurtenis.herhalingen}`
                    : ''}
                </p>
              )}
              {gebeurtenis.uitleg && gebeurtenis.uitleg !== gebeurtenis.bericht && (
                <pre className='mel-uitleg-blok'>{gebeurtenis.uitleg}</pre>
              )}

              <details className='puls-technische-details' data-geen-veeg='1'>
                <summary>{t('ⓘ Технічні подробиці', 'ⓘ Technische details')}</summary>
                <dl className='puls-technische-dl'>
                  {technischeActieCode && (
                    <div>
                      <dt>{t('Код дії', 'Actiecode')}</dt>
                      <dd><code>{technischeActieCode}</code></dd>
                    </div>
                  )}
                  <div>
                    <dt>{t('Розділ і канал', 'Onderdeel en kanaal')}</dt>
                    <dd><code>{`${gebeurtenis.subdomein} · ${gebeurtenis.kanaal}`}</code></dd>
                  </div>
                  <div>
                    <dt>{t('Джерело', 'Bron')}</dt>
                    <dd><code>{gebeurtenis.bron}</code></dd>
                  </div>
                  {technischeFoutCode && (
                    <div>
                      <dt>{t('Код причини', 'Redencode')}</dt>
                      <dd><code>{technischeFoutCode}</code></dd>
                    </div>
                  )}
                  <div>
                    <dt>{t('Ключ запису', 'Sleutel')}</dt>
                    <dd><code>{gebeurtenis.externeSleutel || gebeurtenis.id}</code></dd>
                  </div>
                </dl>
              </details>

              {inlineBijlageIdx !== null && gebeurtenis.bijlagen[inlineBijlageIdx] && (
                <MeldingBijlageSpeler
                  lang={lang}
                  bijlagen={gebeurtenis.bijlagen}
                  actieveIndex={inlineBijlageIdx}
                  voorkeur={bijlageVoorkeur}
                  onSelectIndex={setInlineBijlageIdx}
                  onSluiten={() => setInlineBijlageIdx(null)}
                  onToggleModaal={() => onOpenBijlageModaal(inlineBijlageIdx)}
                  contextActies={[
                    ...(gebeurtenis.status === 'nieuw'
                      ? [{ sleutel: 'gelezen', label: ['Прочитано', 'Gelezen'] as [string, string], icoon: Check, zichtbaar: true, toon: 'goed' as const, uitvoeren: () => void onStatus('gelezen') }]
                      : []),
                    ...gebeurtenis.acties
                      .filter((a) => a.soort === 'api')
                      .slice(0, 1)
                      .map((a) => ({ sleutel: `actie:${a.id}`, label: [a.labelUk, a.labelNl] as [string, string], icoon: Zap, zichtbaar: true, uitvoeren: () => void voerActie(a) })),
                  ]}
                />
              )}

              {gebeurtenis.bijlagen.length > 0 && inlineBijlageIdx === null && (
                <button type='button' className='mel-knop mel-knop-zacht' onClick={() => onOpenBijlageModaal(0)}>
                  <Paperclip aria-hidden='true' />
                  <span>{t('Відкрити переглядач вкладень', 'Bijlageweergave openen')}</span>
                </button>
              )}

              {aiOpen && (
                <MeldingAiPaneel
                  lang={lang}
                  gebeurtenis={gebeurtenis}
                  aiInstelling={profiel.ai}
                  onOntleden={(modus, aanbieder) => onOntleden(modus, aanbieder)}
                />
              )}
            </>
          )}
        </div>
        {kluisInlineSlot ? (
          <div className='puls-kluis-in-stroom-kader' data-geen-veeg='1' onClick={(e) => e.stopPropagation()}>
            {kluisInlineSlot}
          </div>
        ) : null}
      </article>
      </div>
    </div>
  );
}
