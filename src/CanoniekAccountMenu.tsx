import {
  Suspense,
  lazy,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ChangeEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { ladeBediening } from './plaatsing/plaatsing-staat';
import {
  Check,
  Moon,
  Sun,
  UserRound,
  X,
} from 'lucide-react';
import StableAvatar from './StabielAvatar';
// INTEG-001 (taal): één taalvlag-component (SVG-bestanden in src/taalvlaggen/), voor dit menu én het aanmeldscherm; geen emoji, geen CSS-blokjes.
import MoviPrapor, { MOVA_NAAM, MOVA_VOLLEDIG } from './MoviPrapor';
import { techActief, techGebruiker, useTech } from './tech/tech-opslag';
// Twee ruimtes (vlag tech-ruimtes-v2).
import { useRuimtesV2 } from './tech/ruimtes/ruimtes-vlag';
import { startRuimtes } from './tech/ruimtes/ruimtes-opslag';
const UITLOG_GEBEURTENIS = 'mr-ruimtes-uitloggen';
import { weergaveGebruiker } from './weergave/weergave-opslag';
import {
  forgetAccountPreviewHistory,
  readAccountPreviewHistory,
  rememberAccountPreviewHistory,
  type AccountPreviewHistoryItem,
} from './account-voorbeeld-geschiedenis';
import {
  buildCanonicalAccountMenuModel,
  isSameAccount,
  normalizeAccountMenuSnapshot,
  resolveAccountPhoto,
  type AccountMenuSnapshot,
  type AccountMenuUser,
  type AccountPresenceStatus,
  type RememberedAccount,
} from './canoniek-account-menu-model';
import './canoniek-account-menu.css';
import './account-afgemeld-menu.css'; // INTEG-001: afgemeld menu op een telefoon — paneel in het midden, kleine taalknop
const AccountMenuV3 = lazy(() =>
  import('./accountmenu-v3/AccountMenuV3').then((m) => ({ default: m.AccountMenuV3 })),
);
import { isLeesfout } from '../shared/bestand-lezen';

function avatarTip(lang: 'uk' | 'nl', naam: string, email: string, anderen: number): string {
  const uk = lang === 'uk';
  const rijen = [naam.trim(), email.trim()].filter((v, i, a) => v && a.indexOf(v) === i);
  if (anderen > 0) {
    rijen.push(uk ? `Ще облікових записів: ${anderen} — натисніть, щоб перемкнутися` : `Nog ${anderen} account(s) — klik om te wisselen`);
  }
  return rijen.join('\n');
}

export {
  rememberedAccountStatus,
  type AccountMenuSnapshot,
  type AccountMenuUser,
  type AccountPresenceStatus,
  type ExternalConnectableCandidate,
  type RememberedAccount,
} from './canoniek-account-menu-model';

export type AccountTheme = 'light' | 'dark' | 'device' | 'auto' | 'plum-light' | 'plum-dark';

export type AccountSelectResult = void | { techBeeindigd?: number } | { ok: false; redirected?: boolean; fout?: string; reauth?: boolean };
export type WisselFout = { tekst: string; reauth?: boolean };

type Props = {
  lang: 'uk' | 'nl';
  theme: AccountTheme;
  /** Niet meer gebruikt in dit menu (violet is nu een palet in Налаштування → Теми); blijft voor compatibiliteit. */
  plumEnabled?: boolean;
  user: AccountMenuUser | null;
  busy?: boolean;
  openRequest?: number;
  closeRequest?: number;
  sessionStartedAt?: number;
  onManage?: () => void;
  onSettings?: () => void;
  /** Opent Налаштування → Теми (paletten, automatisch schakelen). */
  onThemeColors?: () => void;
  onAddAccount: () => void;
  onLogout?: () => void;
  onLogoutAll?: () => void;
  onLanguage: (lang: 'uk' | 'nl') => void;
  onTheme: (theme: AccountTheme) => void;
  onLoadAccounts?: () => Promise<AccountMenuSnapshot | RememberedAccount[]>;
  /**
   * KLACHT 2 VAN DE EIGENAAR (20.10.2026): «Треба додати можливість перепідключатися між обліковими записами швидко, без натискання
   * "вийти з технічного".» Het wisselen zelf kon al (POST /api/owner/session/replace-tab-remembered beëindigt de technische
   * activering van het VORIGE account — R-05 van de audit van 19.10), maar de mens zag daar niets van in het menu: zij werd
   * stil in een ander profiel gezet en moest zelf raden waar zij uitkwam.
   * Daarom mag deze functie nu VERTELLEN wat er gebeurde. Geeft zij `{ techBeeindigd }` terug, dan zegt het menu het hardop
   * en biedt het de activering voor het NIEUWE account in één stap aan. Geeft zij (zoals vroeger) niets terug, dan blijft
   * alles werken: het menu meldt dan alleen in welk profiel de mens nu staat.
   */
  onSelectAccount?: (grantId: string) => void | Promise<AccountSelectResult>;
  onForgetAccount?: (grantId: string) => Promise<AccountMenuSnapshot>;
  onProfilePhotoChange?: (file: File) => Promise<AccountMenuUser | void>;
};

const THEMA_KLASSEN = ['theme-plum-dark', 'theme-plum-light', 'theme-dark', 'theme-light'] as const;
type ThemaKlasse = (typeof THEMA_KLASSEN)[number];
const LOGIN_CSS_VARS = ['--mr-login-sheet', '--mr-login-ink', '--mr-login-muted', '--mr-login-border', '--mr-login-card'] as const;

type PortaalContext = {
  themaKlasse: ThemaKlasse;
  oppervlak: string;
  opAanmelden: boolean;
  loginVars: Record<string, string>;
};

function vindThemaKlasse(chrome: Element | null): ThemaKlasse {
  const bronnen = [chrome, typeof document !== 'undefined' ? document.documentElement : null];
  for (const el of bronnen) {
    if (!el) continue;
    for (const k of THEMA_KLASSEN) {
      if (el.classList.contains(k)) return k;
    }
  }
  return 'theme-light';
}

function leesPortaalContext(fallbackThema: AccountTheme): PortaalContext {
  const standaardThema: ThemaKlasse =
    fallbackThema === 'dark' || fallbackThema === 'plum-dark' || fallbackThema === 'plum-light'
      ? `theme-${fallbackThema}`
      : 'theme-light';
  if (typeof document === 'undefined') {
    return { themaKlasse: standaardThema, oppervlak: '', opAanmelden: false, loginVars: {} };
  }
  const chrome = document.querySelector('.canonical-chrome');
  const themaKlasse = chrome ? vindThemaKlasse(chrome) : standaardThema;
  const oppervlak = chrome?.getAttribute('data-oppervlak') ?? '';
  const opAanmelden = Boolean(chrome?.querySelector('.mr-sign-in'));
  const loginVars: Record<string, string> = {};
  if (opAanmelden && chrome && typeof getComputedStyle === 'function') {
    const cs = getComputedStyle(chrome);
    for (const naam of LOGIN_CSS_VARS) {
      const waarde = cs.getPropertyValue(naam).trim();
      if (waarde) loginVars[naam] = waarde;
    }
  }
  return { themaKlasse, oppervlak, opAanmelden, loginVars };
}

const copy = {
  uk: {
    accounts: 'Облікові записи',
    close: 'Закрити меню облікових записів',
    choose: 'Оберіть відомий обліковий запис або додайте інший',
    firstLoginHint: 'Увійдіть, щоб відкрити свій простір',
    none: 'Відомих облікових записів немає.',
    add: 'Додати інший обліковий запис',
    firstLogin: 'Увійти в обліковий запис',
    manage: 'Керування обліковим записом',
    show: 'Показати інші облікові записи',
    hide: 'Сховати інші облікові записи',
    chooseExpanded: 'Оберіть інший відомий обліковий запис або додайте новий',
    settings: 'Налаштування',
    logout: 'Вийти з цього облікового запису',
    logoutAll: 'Вийти з усіх облікових записів',
    language: 'Мова',
    theme: 'Тема',
    light: 'Світла',
    dark: 'Темна',
    device: 'Пристрій',
    auto: 'Авто',
    autoHint: 'Автоматично: темна, коли надворі темно (або за вашим розкладом)',
    pauze: 'Призупинити до наступного перемикання',
    hervat: 'Повернути автоперемикання',
    kleuren: 'Кольори теми…',
    maquette: 'Вигляд: Макет',
    maquetteAan: 'Вигляд: Макет ✓',
    maquetteHint: 'Увімкнути або вимкнути студійну палітру «Макет»',
    klassiekWit: 'Біла класика',
    klassiekWitAan: 'Біла класика ✓',
    klassiekWitHint: 'Увімкнути або вимкнути прагматичну тему «Біла класика»',
    klassiekZwart: 'Чорна класика',
    klassiekZwartAan: 'Чорна класика ✓',
    klassiekZwartHint: 'Увімкнути або вимкнути прагматичну тему «Чорна класика»',
    privacy: 'Конфіденційність',
    terms: 'Умови',
    loading: 'Оновлюємо список…',
    loadFailed: 'Не вдалося оновити список. Поточні дані збережено.',
    forget: 'Забути цей обліковий запис',
    active: 'Активний',
    signedIn: 'Увійдено',
    reauth: 'Потрібен вхід',
    registration: 'Потрібне завершення реєстрації',
    changePhoto: 'Змінити фото профілю',
    photoFailed: 'Не вдалося змінити фото. Спробуйте інше зображення.',
    // Klacht 2 (20.10.2026): snel wisselen zonder eerst «вийти з технічного», en altijd zichtbaar waar je uitkwam.
    wisselKop: 'Ви перемкнулися на інший обліковий запис',
    wisselProfielGebruiker: 'Профіль: користувацький',
    wisselProfielTech: 'Профіль: технічний',
    wisselTechNietMee: 'Технічний профіль не переноситься між обліковими записами: активація прив’язана до людини й до цієї вкладки.',
    wisselTechBeeindigd: 'Технічний профіль попереднього облікового запису завершено під час перемикання.',
    wisselTechAan: 'Увімкнути технічний профіль для цього облікового запису',
    wisselTechGeenRecht: 'Цей обліковий запис не має технічного профілю, тому вмикати нічого.',
  },
  nl: {
    accounts: 'Accounts',
    close: 'Accountmenu sluiten',
    choose: 'Kies een bekend account of voeg een ander toe',
    firstLoginHint: 'Meld u aan om uw ruimte te openen',
    none: 'Er zijn geen bekende accounts.',
    add: 'Ander account toevoegen',
    firstLogin: 'Aanmelden bij uw account',
    manage: 'Account beheren',
    show: 'Andere accounts tonen',
    hide: 'Andere accounts verbergen',
    chooseExpanded: 'Kies een ander bekend account of voeg een nieuw toe',
    settings: 'Instellingen',
    logout: 'Afmelden bij dit account',
    logoutAll: 'Afmelden bij alle accounts',
    language: 'Taal',
    theme: 'Thema',
    light: 'Licht',
    dark: 'Donker',
    device: 'Apparaat',
    auto: 'Auto',
    autoHint: 'Automatisch: donker wanneer het buiten donker is (of volgens uw schema)',
    pauze: 'Pauzeren tot de volgende wissel',
    hervat: 'Automatisch wisselen hervatten',
    kleuren: 'Themakleuren…',
    maquette: 'Uiterlijk: Ontwerp',
    maquetteAan: 'Uiterlijk: Ontwerp ✓',
    maquetteHint: 'Studiopalet «Ontwerp» in- of uitschakelen',
    klassiekWit: 'Witte klassiek',
    klassiekWitAan: 'Witte klassiek ✓',
    klassiekWitHint: 'Pragmatisch thema «Witte klassiek» in- of uitschakelen',
    klassiekZwart: 'Zwarte klassiek',
    klassiekZwartAan: 'Zwarte klassiek ✓',
    klassiekZwartHint: 'Pragmatisch thema «Zwarte klassiek» in- of uitschakelen',
    privacy: 'Privacy',
    terms: 'Voorwaarden',
    loading: 'Accountlijst bijwerken…',
    loadFailed: 'De lijst kon niet worden bijgewerkt. De huidige gegevens blijven behouden.',
    forget: 'Dit account vergeten',
    active: 'Actief',
    signedIn: 'Aangemeld',
    reauth: 'Aanmelden vereist',
    registration: 'Registratie afronden',
    changePhoto: 'Profielfoto wijzigen',
    photoFailed: 'De foto kon niet worden gewijzigd. Probeer een andere afbeelding.',
    wisselKop: 'U bent naar een ander account gewisseld',
    wisselProfielGebruiker: 'Profiel: gebruiker',
    wisselProfielTech: 'Profiel: technisch',
    wisselTechNietMee: 'Een technisch profiel gaat niet mee naar een ander account: de activering hangt aan de mens en aan dit tabblad.',
    wisselTechBeeindigd: 'Het technisch profiel van het vorige account is bij het wisselen beeindigd.',
    wisselTechAan: 'Technisch profiel voor dit account aanzetten',
    wisselTechGeenRecht: 'Dit account heeft geen technisch profiel, dus er is niets om aan te zetten.',
  },
} as const;

/**
 * KLACHT 2 VAN DE EIGENAAR (20.10.2026) — WAT HET MENU ZEGT NA EEN SNELLE WISSEL, als pure functie.
 *
 * «Треба додати можливість перепідключатися між обліковими записами швидко, без натискання "вийти з технічного".» Wisselen kon al,
 * maar het gebeurde STIL: het menu ging dicht en de mens stond ergens anders zonder te weten in welk profiel. Daarom is dit
 * de enige plek waar bepaald wordt wat er na een wissel te lezen staat — pure invoer, pure uitvoer, dus de eenheidstest
 * meet de echte regels en niet een stuk tekst uit de bron:
 *   • `profiel` zegt altijd waar de mens NU is. Na een wissel is dat het gebruikersprofiel: een technische activering hangt
 *     aan DEZE MENS en DIT TABBLAD en gaat nooit mee naar een ander account. Dat is de veiligheidsgrens, geen gebrek;
 *   • `uitleg` noemt dat met zoveel woorden, en als het technische profiel van het VORIGE account bij de wissel is
 *     beëindigd, staat dat erbij — nooit stil;
 *   • `actie` is er alleen als dit account zelf een technisch profiel HEEFT: dan is het één knop (met de gewone
 *     bevestiging). Heeft het er geen, dan `geenRecht`: een eerlijke regel in plaats van een knop die zou falen.
 */
export type AccountWisselStand = { techBeeindigd: boolean; heeftTechProfiel: boolean; techActief: boolean; techGeladen: boolean };
export type AccountWisselMelding = { kop: string; profielId: 'gebruiker' | 'technisch'; profiel: string; uitleg: string; actie: string | null; geenRecht: string | null };
export const accountWisselMelding = (lang: 'uk' | 'nl', stand: AccountWisselStand): AccountWisselMelding => {
  const t = copy[lang];
  const profielId = stand.techActief ? 'technisch' as const : 'gebruiker' as const;
  return {
    kop: t.wisselKop,
    profielId,
    profiel: stand.techActief ? t.wisselProfielTech : t.wisselProfielGebruiker,
    uitleg: stand.techBeeindigd ? `${t.wisselTechBeeindigd} ${t.wisselTechNietMee}` : t.wisselTechNietMee,
    actie: stand.heeftTechProfiel && !stand.techActief ? t.wisselTechAan : null,
    geenRecht: !stand.heeftTechProfiel && stand.techGeladen ? t.wisselTechGeenRecht : null,
  };
};

export const rememberedAccountStatusLabel = (status: AccountPresenceStatus, lang: 'uk' | 'nl') => {
  if (status === 'active') return lang === 'uk' ? 'Активний' : 'Actief';
  if (status === 'signed_in') return lang === 'uk' ? 'Готовий до входу' : 'Klaar om te openen';
  if (status === 'registration') return lang === 'uk' ? 'Завершити реєстрацію' : 'Registratie voltooien';
  return lang === 'uk' ? 'Увійти через Google' : 'Aanmelden met Google';
};

function Avatar({ user, size = 'regular' }: { user: AccountMenuUser; size?: 'profile' | 'hero' | 'regular' | 'mini' }) {
  const photo = resolveAccountPhoto(user);
  const fallback = <span className='canonical-account-initials' aria-hidden='true'>{photo.initials}</span>;
  return (
    <span
      className={`canonical-account-avatar avatar-${size}`}
      data-account-visual-isolation='avatar'
      data-account-photo-source={photo.source}
    >
      {photo.kind === 'image'
        ? <StableAvatar key={photo.src} src={photo.src} alt='' fallback={fallback} />
        : fallback}
    </span>
  );
}

function useMobielAccountVenster(): boolean {
  const [mobiel, setMobiel] = useState<boolean>(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(max-width: 700px)').matches
      : false,
  );
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia('(max-width: 700px)');
    const werkBij = () => setMobiel(media.matches);
    werkBij();
    media.addEventListener?.('change', werkBij);
    return () => media.removeEventListener?.('change', werkBij);
  }, []);
  return mobiel;
}

export default function CanonicalAccountMenu({
  lang,
  theme,
  user,
  busy = false,
  openRequest = 0,
  closeRequest = 0,
  sessionStartedAt = 0,
  onManage,
  onSettings,
  onThemeColors,
  onAddAccount,
  onLogout,
  onLogoutAll,
  onLanguage,
  onTheme,
  onLoadAccounts,
  onSelectAccount,
  onForgetAccount,
  onProfilePhotoChange,
}: Props) {
  const t = copy[lang];
  const tech = useTech();
  const v2 = useRuimtesV2();
  const mobielVenster = useMobielAccountVenster();
  useEffect(() => { if (v2) startRuimtes(); }, [v2]);
  // «Вийти з облікового запису на сайті» / «Вийти всюди» uit het venster «Вийти» (src/tech/ruimtes/UitloggenKeuze.tsx) → de echte afmelding hier.
  useEffect(() => {
    if (!v2) return;
    const op = (e: Event) => { const k = (e as CustomEvent<string>).detail; if (k === 'site') onLogout?.(); };
    window.addEventListener(UITLOG_GEBEURTENIS, op);
    return () => window.removeEventListener(UITLOG_GEBEURTENIS, op);
  }, [v2, onLogout]);
  const techUid = user?.id;
  useEffect(() => { if (techUid !== undefined) { techGebruiker(techUid); weergaveGebruiker(techUid); } }, [techUid]);
  const root = useRef<HTMLDivElement>(null);
  const portaalRef = useRef<HTMLDivElement>(null);
  const taalMenuRef = useRef<HTMLDivElement>(null);
  // UI-008: de tooltip van de kleine avatar noemt ook hoeveel andere accounts er zijn; die lijst één keer ophalen bij aanwijzen.
  const geladenVoorTip = useRef(false);
  const loadInFlightRef = useRef<Promise<void> | null>(null);
  const lastLoadMetaRef = useRef<{ uid: string; at: number }>({ uid: '', at: -1 });
  const [open, setOpen] = useState(false);
  const [taalMenuOpen, setTaalMenuOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [snapshot, setSnapshot] = useState<AccountMenuSnapshot>({ accounts: [], previews: [], externalCandidates: [] });
  const [history, setHistory] = useState<AccountPreviewHistoryItem[]>(readAccountPreviewHistory);
  const [loading, setLoading] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [selecting, setSelecting] = useState('');
  const [forgetting, setForgetting] = useState('');
  const [profileOverride, setProfileOverride] = useState<AccountMenuUser | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState(false);
  // Leesfout van de schijf (File API) krijgt de echte oorzaak + handeling; «probeer een andere afbeelding» zou dan onjuist zijn.
  const [photoLeesfout, setPhotoLeesfout] = useState('');
  /**
   * Klacht 2: na een SNELLE WISSEL blijft het menu open en staat hier wat er feitelijk gebeurde — in welk account en in welk
   * profiel de mens nu is, en of het technische profiel van het vorige account is beëindigd. Geen stille overgang tussen
   * profielen: een technische activering is aan EEN MENS EN EEN TABBLAD gebonden en gaat nooit mee naar een ander account.
   */
  const [gewisseld, setGewisseld] = useState<{ naam: string; email: string; techBeeindigd: boolean } | null>(null);
  const [wisselFout, setWisselFout] = useState<WisselFout | null>(null);

  const close = () => {
    setOpen(false);
    setTaalMenuOpen(false);
    setExpanded(false);
    setGewisseld(null);
    setWisselFout(null);
  };

  useEffect(() => {
    if (!taalMenuOpen) return;
    const buitenshuis = (event: PointerEvent) => {
      if (taalMenuRef.current?.contains(event.target as Node)) return;
      setTaalMenuOpen(false);
    };
    const bijEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      setTaalMenuOpen(false);
      taalMenuRef.current?.querySelector<HTMLButtonElement>('button.mr-sign-in-taal')?.focus();
    };
    window.addEventListener('pointerdown', buitenshuis, true);
    window.addEventListener('keydown', bijEscape);
    return () => {
      window.removeEventListener('pointerdown', buitenshuis, true);
      window.removeEventListener('keydown', bijEscape);
    };
  }, [taalMenuOpen]);

  const sluitMetLade = () => {
    close();
    if (mobielVenster) ladeBediening()?.sluit();
  };

  const applySnapshot = (next: AccountMenuSnapshot) => {
    setSnapshot(next);
    // History can refine MRU only for authoritative accounts; it never creates preview candidates.
    const values = next.accounts.map((item) => ({ ...item.user, lastUsedAt: item.lastUsedAt }));
    setHistory(rememberAccountPreviewHistory(values));
    return next;
  };

  const load = async (force = false) => {
    if (!onLoadAccounts) return;
    const uid = user?.id || 'anon';
    if (!force) {
      if (loadInFlightRef.current) return loadInFlightRef.current;
      if (lastLoadMetaRef.current.uid === uid && lastLoadMetaRef.current.at >= 0 && Date.now() - lastLoadMetaRef.current.at < 3_000) {
        return;
      }
    }
    const taak = (async () => {
      setLoading(true);
      setLoadFailed(false);
      try {
        applySnapshot(normalizeAccountMenuSnapshot(await onLoadAccounts()));
        lastLoadMetaRef.current = { uid, at: Date.now() };
      } catch (caught) {
        const status = Number(
          (caught as { status?: number; response?: { status?: number } })?.status ??
            (caught as { response?: { status?: number } })?.response?.status ??
            0,
        );
        if (user && status !== 401 && status !== 403) {
          setLoadFailed(true);
        }
      } finally {
        setLoading(false);
        if (loadInFlightRef.current === taak) loadInFlightRef.current = null;
      }
    })();
    loadInFlightRef.current = taak;
    return taak;
  };

  useEffect(() => {
    if (open) void load();
  }, [open, user?.id]);

  useEffect(() => {
    if (openRequest > 0) setOpen(true);
  }, [openRequest]);

  useEffect(() => {
    if (closeRequest > 0) close();
  }, [closeRequest]);

  useEffect(() => {
    setProfileOverride(null);
    setPhotoError(false);
    setLoadFailed(false);
    setWisselFout(null);
  }, [user?.id, user?.accountId, user?.email, user?.picture, user?.customPicture, user?.customPhoto, user?.providerPicture]);

  const displayUser = profileOverride && user && isSameAccount(profileOverride, user) ? profileOverride : user;

  useEffect(() => {
    if (!displayUser) return;
    setHistory(rememberAccountPreviewHistory([{ ...displayUser, lastUsedAt: sessionStartedAt || Date.now() }]));
  }, [displayUser?.id, displayUser?.accountId, displayUser?.email, displayUser?.name, displayUser?.picture, displayUser?.customPicture, sessionStartedAt]);

  useEffect(() => {
    const outside = (event: PointerEvent) => {
      if (!open || root.current?.contains(event.target as Node) || portaalRef.current?.contains(event.target as Node)) return;
      const target = event.target as Element;
      const opensMail = Boolean(target.closest('.google-mail-open,.mail-row-date-mode'));
      const functional = Boolean(target.closest('button,a,input,select,textarea,summary,[contenteditable="true"],[role="button"],[role="menuitem"],[role="checkbox"],[tabindex]:not([tabindex="-1"]),.mail-row-interactive,.mail-row-hover-actions'));
      if (!opensMail) {
        if (functional) {
          window.setTimeout(close, 0);
          return;
        }
        close();
        return;
      }
      const blockClick = (next: MouseEvent) => {
        next.preventDefault();
        next.stopPropagation();
      };
      document.addEventListener('click', blockClick, { capture: true, once: true });
      window.setTimeout(() => document.removeEventListener('click', blockClick, true), 450);
      event.preventDefault();
      event.stopPropagation();
      close();
    };
    window.addEventListener('pointerdown', outside, true);
    const onKey = (event: KeyboardEvent) => {
      // Toegankelijkheid 21.10: alleen als het accountmenu OPEN is. Zonder deze voorwaarde ving dit (altijd geregistreerde) venster-
      // luistertje elke Esc op de site — uit «Новий лист», een keuzelijst, een menu — en zette de focus op de avatar (stand 1280: Esc in
      // het venster → focus «Облікові записи» in plaats van terug op de knop die het menu opende) en blokkeerde Esc voor de rest (preventDefault).
      if (event.key !== 'Escape' || !open) return;
      event.preventDefault();
      close();
      document.querySelector<HTMLButtonElement>('.canonical-avatar-trigger')?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const model = useMemo(
    () => buildCanonicalAccountMenuModel({ currentUser: displayUser, snapshot, history }),
    [displayUser, snapshot, history],
  );

  useEffect(() => {
    if (!open || !model.shouldShowOtherAccountsToggle) setExpanded(false);
  }, [open, model.shouldShowOtherAccountsToggle]);

  const add = () => {
    close();
    onAddAccount();
  };

  /**
   * SNEL WISSELEN (klacht 2). Vroeger: wisselen en het menu dichtgooien — de mens stond ergens anders zonder te weten waar,
   * en wie in een technisch profiel zat, dacht dat zij eerst «Вийти з технічного» moest indrukken. Nu:
   *   • wisselen gaat direct, zonder eerst het technische profiel te verlaten (dat doet de server zelf voor het VORIGE
   *     account, en alleen daarvoor);
   *   • het menu BLIJFT OPEN en zegt in welk account en in welk profiel de mens nu staat;
   *   • het technische profiel gaat NIET mee — dat is de veiligheidsgrens, niet een gebrek — en wie recht heeft, zet het
   *     voor het nieuwe account met één knop aan (dezelfde stap met bevestiging als altijd).
   * De nieuwe stand van het technische profiel komt uit de store (de aanroeper vraagt /api/owner/tech/status opnieuw), dus
   * hier wordt niets geraden.
   */
  const select = async (item: RememberedAccount) => {
    if (!item.grantId || !onSelectAccount) return;
    setSelecting(item.grantId);
    setWisselFout(null);
    try {
      const uit = await onSelectAccount(item.grantId);
      const res = uit as { techBeeindigd?: unknown; ok?: boolean; redirected?: boolean; fout?: string; reauth?: boolean } | undefined;
      if (res && res.ok === false) {
        if (res.redirected) { sluitMetLade(); return; }
        setGewisseld(null);
        setWisselFout({
          tekst: res.fout || (lang === 'uk' ? 'Не вдалося перемкнути обліковий запис.' : 'Kan niet naar dit account wisselen.'),
          reauth: res.reauth,
        });
        void load(true);
        return;
      }
      const beeindigd = Number(res?.techBeeindigd || 0) > 0;
      setGewisseld({ naam: item.user.name || item.user.email, email: item.user.email, techBeeindigd: beeindigd });
      setExpanded(false);
      void load(true);
    } catch {
      setGewisseld(null);
      setWisselFout({
        tekst: lang === 'uk'
          ? 'Не вдалося перемкнути обліковий запис. Спробуйте ще раз або увійдіть через Google.'
          : 'Het wisselen van account is mislukt. Probeer het opnieuw of meld u aan via Google.',
        reauth: true,
      });
    } finally {
      setSelecting('');
    }
  };

  const forget = async (item: RememberedAccount) => {
    if (!onForgetAccount) return;
    setForgetting(item.grantId);
    setLoadFailed(false);
    try {
      const next = applySnapshot(normalizeAccountMenuSnapshot(await onForgetAccount(item.grantId)));
      lastLoadMetaRef.current = { uid: user?.id || 'anon', at: Date.now() };
      const retained = next.accounts.some((row) => isSameAccount(row.user, item.user)) || Boolean(displayUser && isSameAccount(displayUser, item.user));
      if (!retained) setHistory(forgetAccountPreviewHistory(item.user));
    } catch {
      setLoadFailed(true);
    } finally {
      setForgetting('');
    }
  };

  const changePhoto = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !onProfilePhotoChange) return;
    setPhotoBusy(true);
    setPhotoError(false);
    setPhotoLeesfout('');
    try {
      const next = await onProfilePhotoChange(file);
      if (next) setProfileOverride(next);
    } catch (caught) {
      if (isLeesfout(caught)) {
        const { bestandLeesUitleg, bestandLeesfoutCode } = await import('../shared/foutuitleg');
        const u = bestandLeesUitleg(lang, bestandLeesfoutCode(caught));
        setPhotoLeesfout(`${u.waarom} ${u.doen}`);
      }
      setPhotoError(true);
    } finally {
      setPhotoBusy(false);
    }
  };

  const dark = theme === 'dark' || theme === 'plum-dark';
  const showLogoutAll = Boolean(onLogoutAll) && model.shouldShowLogoutAll;
  const visibleRows = displayUser ? model.visibleExpandedAccounts : model.knownAccounts;
  const [portaalStijl, setPortaalStijl] = useState<CSSProperties>({});
  const [portaalCtx, setPortaalCtx] = useState<PortaalContext>(() => leesPortaalContext(theme));

  useLayoutEffect(() => {
    if (!open || typeof document === 'undefined') return;
    const chrome = document.querySelector<HTMLElement>('.canonical-chrome');
    chrome?.setAttribute('data-account-menu-open', '1');
    const mobielLaag = Boolean(mobielVenster);

    const werkBij = () => {
      const ctx = leesPortaalContext(theme);
      setPortaalCtx((prev) =>
        prev.themaKlasse === ctx.themaKlasse &&
        prev.oppervlak === ctx.oppervlak &&
        prev.opAanmelden === ctx.opAanmelden &&
        JSON.stringify(prev.loginVars) === JSON.stringify(ctx.loginVars)
          ? prev
          : ctx,
      );

      if (mobielLaag) {
        const el = portaalRef.current;
        if (el) {
          for (const k of THEMA_KLASSEN) el.classList.toggle(k, k === ctx.themaKlasse);
          if (ctx.oppervlak) el.dataset.oppervlak = ctx.oppervlak;
          else delete el.dataset.oppervlak;
          el.dataset.signedOut = !displayUser ? 'true' : 'false';
          if (ctx.opAanmelden) el.dataset.aanmeldScherm = 'ja';
          else delete el.dataset.aanmeldScherm;
          for (const naam of LOGIN_CSS_VARS) {
            const v = ctx.loginVars[naam];
            if (v) el.style.setProperty(naam, v);
            else el.style.removeProperty(naam);
          }
        }
        setPortaalStijl((prev) => (Object.keys(prev).length === 0 ? prev : {}));
        return;
      }

      const vw = document.documentElement.clientWidth || window.innerWidth;
      const inLade = Boolean(root.current?.closest('.canonical-drawer-account'));
      const knop =
        root.current?.querySelector<HTMLElement>('.canonical-avatar-trigger') ?? root.current;
      const rect = knop?.getBoundingClientRect();

      let stijl: CSSProperties;
      if (inLade) {
        stijl = {
          top: '62px',
          left: '8px',
          right: 'auto',
          width: 'calc(min(316px, 100vw - 48px) - 16px)',
          maxHeight: 'calc(100dvh - 70px)',
        };
      } else if (!displayUser && vw <= 700) {
        const topPx = rect && rect.height > 0 ? Math.max(54, Math.round(rect.bottom + 10)) : 64;
        stijl = {
          top: `${topPx}px`,
          left: '50%',
          right: 'auto',
          transform: 'translateX(-50%)',
          width: 'min(370px, calc(100vw - 24px))',
          maxHeight: `calc(100dvh - ${topPx + 14}px)`,
        };
      } else {
        const topPx = rect && rect.height > 0
          ? Math.max(10, Math.round(rect.bottom + (ctx.opAanmelden ? 12 : 10)))
          : (ctx.opAanmelden ? 66 : 70);
        const rechtPx = rect && rect.width > 0 ? Math.max(10, Math.round(vw - rect.right)) : 16;
        const ankerRechts = rect && rect.right < 260
          ? { left: `${Math.max(10, Math.round(rect.left))}px`, right: 'auto' as const }
          : { right: `${rechtPx}px`, left: 'auto' as const };
        stijl = {
          top: `${topPx}px`,
          ...ankerRechts,
        };
      }

      // MENU-STROOK-001: меню v3 — межа висоти картки за вікном (прокрутка всередині картки), див. src/canoniek-account-menu.css.
      // NL: v3 — maximale kaarthoogte volgens het venster; de kaart scrollt zelf.
      const grens = typeof stijl.maxHeight === 'string'
        ? stijl.maxHeight
        : `calc(100dvh - ${(parseInt(String(stijl.top), 10) || 70) + 16}px)`;
      stijl = { ...stijl, ['--am3-portaal-max' as string]: grens } as CSSProperties;
      setPortaalStijl((prev) => (JSON.stringify(prev) === JSON.stringify(stijl) ? prev : stijl));
    };

    werkBij();
    const knop = root.current?.querySelector<HTMLElement>('.canonical-avatar-trigger') ?? root.current;
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(werkBij) : null;
    if (knop) ro?.observe(knop);
    if (chrome) ro?.observe(chrome);
    const mo = typeof MutationObserver !== 'undefined' ? new MutationObserver(werkBij) : null;
    if (chrome) mo?.observe(chrome, { attributes: true, attributeFilter: ['class', 'data-oppervlak', 'data-dock'] });
    mo?.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    window.addEventListener('resize', werkBij);
    window.addEventListener('scroll', werkBij, true);
    window.visualViewport?.addEventListener('resize', werkBij);
    return () => {
      chrome?.removeAttribute('data-account-menu-open');
      ro?.disconnect();
      mo?.disconnect();
      window.removeEventListener('resize', werkBij);
      window.removeEventListener('scroll', werkBij, true);
      window.visualViewport?.removeEventListener('resize', werkBij);
    };
  }, [open, mobielVenster, displayUser, theme]);

  const wisselMeldingData = gewisseld
    ? {
        email: gewisseld.email,
        ...accountWisselMelding(lang, {
          techBeeindigd: gewisseld.techBeeindigd,
          heeftTechProfiel: !!tech.profiel,
          techActief: techActief(tech),
          techGeladen: tech.geladen,
        }),
      }
    : null;

  return (
    <div
      className='canonical-account-menu'
      ref={root}
      data-account-menu-version='v3'
      data-account-menu-model='canonical-v1'
      data-account-menu-expanded={expanded ? 'true' : 'false'}
      data-current-account-header-only={model.currentAccount ? 'true' : 'not-applicable'}
      data-preview-exclusive={expanded ? 'add' : model.shouldShowOtherAccountsToggle ? 'switch' : 'none'}
      data-known-account-list-empty={model.knownAccounts.length === 0 ? 'true' : 'false'}
      data-other-accounts-toggle-visible={model.shouldShowOtherAccountsToggle ? 'true' : 'false'}
      data-logout-all-visible={showLogoutAll ? 'true' : 'false'}
      data-first-login={model.isFirstLogin ? 'true' : 'false'}
      data-signed-out={!displayUser ? 'true' : 'false'}
      data-profile-photo-control={onProfilePhotoChange ? 'enabled' : 'unavailable'}
      data-account-menu-v3='aan'
    >
      {!displayUser && <div className='mr-sign-in-quick-controls' role='group' aria-label={lang === 'uk' ? 'Мова й тема' : 'Taal en thema'}>
        {/* HERSTEL-001 (K1-T1): compacte taalpil (vlag + korte taalnaam, 38 px hoog) op één gelijke as en oppervlak
            met de ronde knoppen voor thema (38×38 px) en profiel (38×38 px), tikvlak 44 px via ::after en compact keuzemenu. */}
        <div ref={taalMenuRef} className='mr-sign-in-taal-wrap'>
          <button
            type='button'
            className='mr-sign-in-taal'
            aria-label={lang === 'uk' ? `Мова інтерфейсу: ${MOVA_VOLLEDIG.uk}` : `Taal: ${MOVA_VOLLEDIG.nl}`}
            title={lang === 'uk' ? `Мова: ${MOVA_VOLLEDIG.uk}` : `Taal: ${MOVA_VOLLEDIG.nl}`}
            aria-haspopup='menu'
            aria-expanded={taalMenuOpen}
            onClick={() => {
              if (open) close();
              setTaalMenuOpen((vorige) => !vorige);
            }}
          >
            <MoviPrapor taal={lang} />
            <b>{MOVA_NAAM[lang]}</b>
          </button>
          {taalMenuOpen && (
            <div className='mr-sign-in-taal-menu' role='menu' aria-label={lang === 'uk' ? 'Вибір мови' : 'Taalkeuze'}>
              <button
                type='button'
                role='menuitemradio'
                aria-checked={lang === 'uk'}
                className={`mr-sign-in-taal-optie${lang === 'uk' ? ' is-active' : ''}`}
                lang='uk'
                onClick={() => {
                  onLanguage('uk');
                  setTaalMenuOpen(false);
                }}
              >
                <MoviPrapor taal='uk' />
                <span className='mr-sign-in-taal-naam'>{MOVA_VOLLEDIG.uk}</span>
                {lang === 'uk' ? <Check className='mr-sign-in-taal-check' aria-hidden='true' /> : <span className='mr-sign-in-taal-check-leeg' aria-hidden='true' />}
              </button>
              <span className='mr-sign-in-taal-scheiding' aria-hidden='true' />
              <button
                type='button'
                role='menuitemradio'
                aria-checked={lang === 'nl'}
                className={`mr-sign-in-taal-optie${lang === 'nl' ? ' is-active' : ''}`}
                lang='nl'
                onClick={() => {
                  onLanguage('nl');
                  setTaalMenuOpen(false);
                }}
              >
                <MoviPrapor taal='nl' />
                <span className='mr-sign-in-taal-naam'>{MOVA_VOLLEDIG.nl}</span>
                {lang === 'nl' ? <Check className='mr-sign-in-taal-check' aria-hidden='true' /> : <span className='mr-sign-in-taal-check-leeg' aria-hidden='true' />}
              </button>
            </div>
          )}
        </div>
        <button
          type='button'
          className='mr-sign-in-thema is-icoon'
          aria-label={lang === 'uk' ? 'Перемкнути тему' : 'Thema wisselen'}
          title={lang === 'uk' ? 'Перемкнути світлу / темну тему' : 'Licht / donker wisselen'}
          onClick={() => {
            if (taalMenuOpen) setTaalMenuOpen(false);
            onTheme(theme === 'dark' ? 'light' : theme === 'plum-dark' ? 'plum-light' : theme === 'plum-light' ? 'plum-dark' : 'dark');
          }}
        >
          {dark ? <Moon aria-hidden='true'/> : <Sun aria-hidden='true'/>}
        </button>
      </div>}
      <button
        type='button'
        className={`canonical-avatar-trigger${!displayUser ? ' is-icoon' : ''}`}
        aria-label={open ? t.close : displayUser ? `${t.accounts}: ${displayUser.name || displayUser.email}` : t.accounts}
        title={!open && displayUser ? avatarTip(lang, displayUser.name || '', displayUser.email || '', model.knownAccounts.filter((a) => !isSameAccount(a.user, displayUser)).length) : undefined}
        onPointerEnter={!open ? () => { void import('./accountmenu-v3/AccountMenuV3'); if (!geladenVoorTip.current) { geladenVoorTip.current = true; void load(); } } : undefined}
        onFocus={!open ? () => { void import('./accountmenu-v3/AccountMenuV3'); if (!geladenVoorTip.current) { geladenVoorTip.current = true; void load(); } } : undefined}
        aria-haspopup='dialog'
        aria-expanded={open}
        onClick={() => {
          if (taalMenuOpen) setTaalMenuOpen(false);
          open ? close() : setOpen(true);
        }}
      >
        {open
          ? <span className='canonical-avatar-close' data-account-trigger-open='close'><X /></span>
          : displayUser
            ? <Avatar user={displayUser} size='hero' />
            : <span className='canonical-account-avatar avatar-hero'><UserRound /></span>}
      </button>

      {open && mobielVenster && typeof document !== 'undefined'
        ? createPortal(
            <div
              ref={portaalRef}
              className='am3-mobiel-laag'
              data-account-menu-v3='aan'
              data-no-edge-swipe='1'
              onPointerDown={(e) => e.stopPropagation()}
              onPointerUp={(e) => e.stopPropagation()}
            >
              <div className='am3-mobiel-scrim' aria-hidden='true' onClick={close} />
              <section
                className='canonical-account-panel am3-mobiel-paneel'
                role='dialog'
                aria-modal='true'
                aria-label={t.accounts}
              >
                <Suspense fallback={null}>
                  <AccountMenuV3
                  lang={lang}
                  theme={theme}
                  displayUser={displayUser}
                  visibleRows={visibleRows}
                  shouldShowOtherAccountsToggle={model.shouldShowOtherAccountsToggle}
                  expanded={expanded}
                  onToggleExpanded={() => { setWisselFout(null); setExpanded((value) => !value); }}
                  busy={busy}
                  selecting={selecting}
                  forgetting={forgetting}
                  loading={loading}
                  loadFailed={loadFailed}
                  photoBusy={photoBusy}
                  photoError={photoError}
                  photoLeesfout={photoLeesfout}
                  photoFailedText={t.photoFailed}
                  changePhotoLabel={t.changePhoto}
                  manageLabel={t.manage}
                  settingsLabel={t.settings}
                  privacyLabel={t.privacy}
                  termsLabel={t.terms}
                  showLogoutAll={showLogoutAll}
                  wisselMelding={wisselMeldingData}
                  wisselFout={wisselFout}
                  v2Ruimtes={v2}
                  onChangePhoto={onProfilePhotoChange ? changePhoto : undefined}
                  onSelectAccount={select}
                  onForgetAccount={onForgetAccount ? forget : undefined}
                  onAddAccount={add}
                  onManage={onManage}
                  onSettings={onSettings}
                  onTheme={onTheme}
                  onThemeColors={onThemeColors}
                  onLanguage={onLanguage}
                  onLogout={onLogout}
                  onLogoutAll={onLogoutAll}
                  onClose={close}
                  onSluitNavigatie={sluitMetLade}
                  mobiel
                  renderAvatar={(u, sz) => <Avatar user={u} size={sz} />}
                />
                </Suspense>
              </section>
            </div>,
            document.body,
          )
        : null}

      {open && !(mobielVenster && typeof document !== 'undefined') && (() => {
        const paneel = (
          <section className='canonical-account-panel' role='dialog' aria-label={t.accounts}>
            <Suspense fallback={null}>
            <AccountMenuV3
              lang={lang}
              theme={theme}
              displayUser={displayUser}
              visibleRows={visibleRows}
              shouldShowOtherAccountsToggle={model.shouldShowOtherAccountsToggle}
              expanded={expanded}
              onToggleExpanded={() => { setWisselFout(null); setExpanded((value) => !value); }}
              busy={busy}
              selecting={selecting}
              forgetting={forgetting}
              loading={loading}
              loadFailed={loadFailed}
              photoBusy={photoBusy}
              photoError={photoError}
              photoLeesfout={photoLeesfout}
              photoFailedText={t.photoFailed}
              changePhotoLabel={t.changePhoto}
              manageLabel={t.manage}
              settingsLabel={t.settings}
              privacyLabel={t.privacy}
              termsLabel={t.terms}
              showLogoutAll={showLogoutAll}
              wisselMelding={wisselMeldingData}
              wisselFout={wisselFout}
              v2Ruimtes={v2}
              onChangePhoto={onProfilePhotoChange ? changePhoto : undefined}
              onSelectAccount={select}
              onForgetAccount={onForgetAccount ? forget : undefined}
              onAddAccount={add}
              onManage={onManage}
              onSettings={onSettings}
              onTheme={onTheme}
              onThemeColors={onThemeColors}
              onLanguage={onLanguage}
              onLogout={onLogout}
              onLogoutAll={onLogoutAll}
              onClose={close}
              renderAvatar={(u, sz) => <Avatar user={u} size={sz} />}
            />
            </Suspense>
          </section>
        );
        return typeof document !== 'undefined'
          ? createPortal(
              <div
                ref={portaalRef}
                className={`canonical-account-portal ${portaalCtx.themaKlasse}`}
                data-no-edge-swipe='1'
                data-oppervlak={portaalCtx.oppervlak || undefined}
                data-signed-out={!displayUser ? 'true' : 'false'}
                data-aanmeld-scherm={portaalCtx.opAanmelden ? 'ja' : undefined}
                style={{ ...(portaalCtx.loginVars as CSSProperties), ...portaalStijl }}
                onPointerDown={(e) => e.stopPropagation()}
                onPointerUp={(e) => e.stopPropagation()}
              >
                <div
                  className='canonical-account-menu'
                  data-account-menu-version='v3'
                  data-account-menu-model='canonical-v1'
                  data-account-menu-expanded={expanded ? 'true' : 'false'}
                  data-signed-out={!displayUser ? 'true' : 'false'}
                  data-account-menu-v3='aan'
                  data-portaal-volbreed={portaalStijl.width !== undefined ? '1' : undefined}
                >
                  {paneel}
                </div>
              </div>,
              document.body,
            )
          : paneel;
      })()}
    </div>
  );
}
