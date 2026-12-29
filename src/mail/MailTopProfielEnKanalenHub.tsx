// Єдиний компактний верхній хаб у правому куті пошти: вибір між «Акаунт сайту Mijn Ruimte» та «Поштові канали» (MAILGROEP-002).
// Використовує концентричні капсули border-radius:999px, орбітальні фото-кнопки з чітким смітничком та (i)/Перепідключити всередині.
// Обгортає CanonicalAccountMenu лише на службі Пошти, не змінює висоту/позицію дзвіночка сповіщень (Δ = 0px) та не редагує CanoniekAccountMenu.tsx.
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  Check,
  ChevronRight,
  Inbox,
  Info,
  Layers,
  LogOut,
  Moon,
  Palette,
  Plus,
  Settings,
  ShieldAlert,
  Sun,
  UserCheck,
  UserRound,
  X,
} from 'lucide-react';
import Merk from '../merk/Merk';
import MoviPrapor from '../MoviPrapor';
import type { AccountTheme, RememberedAccount } from '../CanoniekAccountMenu';
import type { MailKanaalPaspoort } from '../../shared/mail-aanbieder-grenzen';
import { leesMailSleepGegevens } from './mail-groepen-werkruimte-staat';
import { MailKanaalInfoPopover, type KanaalPopoverDoel } from './mail-groep-contextmenu';
import {
  alleKanalenSamenvattingTekst,
  kanaalInitialen,
  KanaalProfielAvatar,
  KanalenOrbitaEmbleem,
  losKanaalProfielOp,
} from './MailKanalenKiezerOnderdelen';
import {
  MAIL_OPEN_TOP_KANALEN_HUB_EVENT,
  mailGroepenWerkruimteBeheer,
  useMailGroepenWerkruimte,
  verzamelClientPlusIndexBerichten,
} from './mail-groepen-werkruimte-staat';

export type MailHubAccountInfo = {
  id: string;
  email: string;
  displayName?: string;
  picture?: string;
};

type Props = {
  enabled: boolean;
  lang: 'uk' | 'nl';
  siteUser: {
    id?: string | null;
    name?: string | null;
    email?: string | null;
    picture?: string | null;
  } | null;
  mailAccounts?: readonly MailHubAccountInfo[];
  onOpenSiteAccount: () => void;
  knownSiteAccounts?: readonly RememberedAccount[];
  theme?: AccountTheme;
  busy?: boolean;
  onTheme?: (theme: AccountTheme) => void;
  onLanguage?: (lang: 'uk' | 'nl') => void;
  onManageSite?: () => void;
  onSiteSettings?: () => void;
  onThemeColors?: () => void;
  onAddSiteAccount?: () => void;
  onSelectSiteAccount?: (grantId: string) => void;
  onForgetSiteAccount?: (grantId: string) => void;
  onLogoutSite?: () => void;
  onLogoutAllSite?: () => void;
  children: ReactNode;
};

function initialen(naam?: string | null, email?: string | null): string {
  const s = String(naam || '').trim();
  if (s) {
    const delen = s
      .split(/\s+/)
      .map((d) => d.replace(/^[^\p{L}\p{N}]+/gu, ''))
      .filter((d) => d.length > 0 && /[\p{L}\p{N}]/u.test(d[0]));
    if (delen.length >= 2) return `${delen[0][0]}${delen[1][0]}`.toUpperCase();
    if (delen.length === 1) return delen[0].slice(0, 2).toUpperCase();
  }
  const e = String(email || '').trim();
  return (e ? e.slice(0, 2) : 'MR').toUpperCase();
}

function familieVanKanaal(k: MailKanaalPaspoort): 'google' | 'microsoft' | 'imap' {
  if (k.soort === 'google' || k.merk === 'gmail') return 'google';
  if (k.soort === 'microsoft' || k.merk === 'microsoft' || k.merk === 'outlook') return 'microsoft';
  return 'imap';
}

function ScherpPrullenbakIcoon({ maat = 12 }: { maat?: number }) {
  return (
    <svg
      viewBox="0 0 16 16"
      width={maat}
      height={maat}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      shapeRendering="geometricPrecision"
      aria-hidden="true"
    >
      <path d="M3.5 4.5h9" />
      <path d="M6.2 4.5V3.3c0-.45.35-.8.8-.8h2c.45 0 .8.35.8.8v1.2" />
      <path d="M4.7 4.5l.45 8c.03.55.48 1 1.05 1h3.6c.57 0 1.02-.45 1.05-1l.45-8" />
      <path d="M6.8 7.1v3.7M9.2 7.1v3.7" />
    </svg>
  );
}

export default function MailTopProfielEnKanalenHub({
  enabled,
  lang,
  siteUser,
  mailAccounts = [],
  onOpenSiteAccount,
  knownSiteAccounts = [],
  theme = 'light',
  busy = false,
  onTheme,
  onLanguage,
  onManageSite,
  onSiteSettings,
  onThemeColors,
  onAddSiteAccount,
  onSelectSiteAccount,
  onForgetSiteAccount,
  onLogoutSite,
  onLogoutAllSite,
  children,
}: Props) {
  const nl = lang === 'nl';
  const t = (uk: string, n: string) => (nl ? n : uk);
  const staat = useMailGroepenWerkruimte();
  const [open, setOpen] = useState(false);
  const [modus, setModus] = useState<'kiezer' | 'site' | 'kanalen'>('kiezer');
  const heeftIngebouwdSitePaneel = Boolean(onManageSite || onSiteSettings || onLanguage || onTheme || onLogoutSite);
  const [bevestigVerwijderKanaal, setBevestigVerwijderKanaal] = useState<MailKanaalPaspoort | null>(null);
  const [infoDoel, setInfoDoel] = useState<KanaalPopoverDoel | null>(null);
  const [sleepOver, setSleepOver] = useState('');
  const [pos, setPos] = useState<{ top: number; right: number; maxHeight: number }>({
    top: 56,
    right: 12,
    maxHeight: 560,
  });

  const wrapRef = useRef<HTMLDivElement | null>(null);
  const paneelRef = useRef<HTMLElement | null>(null);

  const snapshot = staat.overzichtSnapshot;
  const kanalen = snapshot?.kanalen || [];
  const alleBerichten = useMemo(
    () => verzamelClientPlusIndexBerichten(snapshot),
    [snapshot],
  );

  const tellersPerKanaal = useMemo(() => {
    const m = new Map<string, number>();
    for (const b of alleBerichten) {
      const k = b.accountSleutel || '';
      if (k) m.set(k, (m.get(k) || 0) + 1);
      for (const kv of b.ontvangenOpKanalen || []) {
        if (kv.kanaalSleutel && kv.kanaalSleutel !== k) {
          m.set(kv.kanaalSleutel, (m.get(kv.kanaalSleutel) || 0) + 1);
        }
      }
    }
    return m;
  }, [alleBerichten]);

  const actieveTab = staat.hubMeta.actieveTab || 'inbox';
  const actiefKanaal = staat.hubMeta.actiefEffectiefKanaal || staat.actiefKanaalFilter || 'all';
  const alleKanalenActief = actieveTab === 'mailboxes' || actiefKanaal === 'all';
  const standaardKanaal = staat.standaardInkomendKanaal
    || (actiefKanaal && actiefKanaal !== 'all' ? actiefKanaal : kanalen[0]?.sleutel || 'all');
  const standaardObj = kanalen.find((k) => k.sleutel === standaardKanaal) || kanalen[0] || null;
  const ontkoppeldAantal = kanalen.filter((k) => k.status !== 'verbonden').length;

  useEffect(() => {
    if (!enabled) {
      setOpen(false);
      setInfoDoel(null);
    }
  }, [enabled]);

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;
    const onOpenHub = (ev: Event) => {
      const detail = (ev as CustomEvent<{ modus?: 'kiezer' | 'site' | 'kanalen' }>).detail;
      setModus(detail?.modus === 'kiezer' ? 'kiezer' : detail?.modus === 'site' ? 'site' : 'kanalen');
      setOpen(true);
    };
    window.addEventListener(MAIL_OPEN_TOP_KANALEN_HUB_EVENT, onOpenHub);
    return () => window.removeEventListener(MAIL_OPEN_TOP_KANALEN_HUB_EVENT, onOpenHub);
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    const lijst: Array<{ sleutel?: string; email?: string; naam?: string; foto?: string }> = [];
    for (const a of mailAccounts) {
      lijst.push({
        sleutel: `google:${a.id}`,
        email: a.email,
        naam: a.displayName,
        foto: a.picture,
      });
    }
    if (siteUser?.email || siteUser?.name || siteUser?.picture) {
      lijst.push({
        email: String(siteUser.email || ''),
        naam: String(siteUser.name || ''),
        foto: String(siteUser.picture || ''),
      });
    }
    if (lijst.length) mailGroepenWerkruimteBeheer.zetKanaalProfielen(lijst);
  }, [enabled, mailAccounts, siteUser?.email, siteUser?.name, siteUser?.picture]);

  useEffect(() => {
    if (!open || modus !== 'kanalen') {
      setBevestigVerwijderKanaal(null);
      setInfoDoel(null);
      return;
    }
    if (bevestigVerwijderKanaal && !kanalen.some((k) => k.sleutel === bevestigVerwijderKanaal.sleutel)) {
      setBevestigVerwijderKanaal(null);
    }
  }, [open, modus, kanalen, bevestigVerwijderKanaal]);

  const updatePositie = () => {
    const el = wrapRef.current;
    if (!el || typeof window === 'undefined') return;
    const trigger = el.querySelector<HTMLElement>('.canonical-avatar-trigger') || el;
    const rect = trigger.getBoundingClientRect();
    const vh = window.visualViewport ? window.visualViewport.height : window.innerHeight;
    const vw = window.visualViewport ? window.visualViewport.width : window.innerWidth;
    const maxW = Math.min(380, Math.max(220, vw - 16));
    const heeftZichtbaarAnker =
      rect.width > 0 &&
      rect.height > 0 &&
      rect.bottom > 0 &&
      rect.top < vh &&
      rect.right > 0 &&
      rect.left < vw;
    const top = heeftZichtbaarAnker
      ? Math.max(8, Math.min(Math.max(8, vh - 260), Math.round(rect.bottom + 8)))
      : 56;
    const rawRight = heeftZichtbaarAnker ? Math.round(vw - rect.right) : 8;
    const right = Math.max(8, Math.min(Math.max(8, vw - maxW - 8), rawRight));
    const maxHeight = Math.max(240, Math.min(620, Math.round(vh - top - 12)));
    setPos({ top, right, maxHeight });
  };

  useLayoutEffect(() => {
    if (!open) return;
    updatePositie();
    const onResize = () => updatePositie();
    window.addEventListener('resize', onResize);
    window.addEventListener('scroll', onResize, true);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', onResize, true);
    };
  }, [open, modus]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const target = e.target as Element | null;
      if (!target) return;
      if (paneelRef.current?.contains(target) || wrapRef.current?.contains(target)) return;
      if (target.closest('[data-mail-kanaal-popover="1"]')) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (infoDoel) return;
        e.preventDefault();
        setOpen(false);
      }
    };
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [open, infoDoel]);

  if (!enabled) return <>{children}</>;

  const groepenPerAanbieder: Array<{
    id: 'google' | 'microsoft' | 'imap';
    merk: string;
    titel: string;
    korteTitel: string;
    lijst: MailKanaalPaspoort[];
  }> = [
    {
      id: 'google',
      merk: 'gmail',
      titel: 'Google Gmail',
      korteTitel: 'Gmail',
      lijst: kanalen.filter((k) => familieVanKanaal(k) === 'google'),
    },
    {
      id: 'microsoft',
      merk: 'microsoft',
      titel: 'Microsoft Outlook',
      korteTitel: 'Outlook',
      lijst: kanalen.filter((k) => familieVanKanaal(k) === 'microsoft'),
    },
    {
      id: 'imap',
      merk: 'ukrnet',
      titel: 'Ukr.net / IMAP',
      korteTitel: 'Ukr.net · IMAP',
      lijst: kanalen.filter((k) => familieVanKanaal(k) === 'imap'),
    },
  ];

  const handleAvatarCaptureClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const targetEl = e.target as HTMLElement | null;
    const trigger = targetEl?.closest('.canonical-avatar-trigger') as HTMLElement | null;
    if (!trigger) return;
    if (trigger.getAttribute('data-account-trigger-open') === 'close' || trigger.querySelector('[data-account-trigger-open="close"]')) {
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    setOpen((prev) => {
      if (prev) return false;
      setModus('kiezer');
      return true;
    });
  };

  const openInfo = (k: MailKanaalPaspoort, rect: DOMRect) => {
    setInfoDoel({
      kanaalSleutel: k.sleutel,
      email: k.email,
      merk: k.merk,
      aanbieder: k.dienstNaam,
      status: k.status,
      ankerRect: rect,
    });
  };

  const totaalAantal = alleBerichten.length;
  const actiefKanaalObj = !alleKanalenActief
    ? kanalen.find((k) => k.sleutel === actiefKanaal) || null
    : null;

  return (
    <div
      ref={wrapRef}
      className="mail-top-profiel-hub-omhulsel"
      data-mail-top-hub-open={open ? modus : 'closed'}
      onClickCapture={handleAvatarCaptureClick}
    >
      {children}
      {kanalen.length > 0 && (
        <span className="mail-top-profiel-hoek-badge" aria-hidden="true">
          <span className={`mail-top-profiel-hoek-stip${ontkoppeldAantal > 0 ? ' is-warn' : ''}`} />
        </span>
      )}

      {open && typeof document !== 'undefined' && createPortal(
        <section
          ref={paneelRef}
          className={`mail-hub-portaal is-${modus}`}
          data-mail-hub-portaal={modus}
          role="dialog"
          aria-modal="false"
          aria-label={
            modus === 'kiezer'
              ? t('Акаунт сайту та поштові канали', 'Site-account en e-mailkanalen')
              : modus === 'site'
                ? t('Акаунт сайту Mijn Ruimte', 'Mijn Ruimte-account')
                : t('Поштові канали й скриньки', 'E-mailkanalen en postbussen')
          }
          style={{
            position: 'fixed',
            top: pos.top,
            right: pos.right,
            maxHeight: pos.maxHeight,
            zIndex: 266500,
          }}
        >
          {modus !== 'kiezer' && (
            <div className="mail-hub-wissel-balk" role="tablist" aria-label={t('Розділи профілю та пошти', 'Profiel- en postsecties')}>
              <button
                type="button"
                role="tab"
                aria-selected={modus === 'site'}
                className={`mail-hub-wissel-tab${modus === 'site' ? ' is-actief' : ''}`}
                data-hub-tab="site-account"
                onClick={() => {
                  if (heeftIngebouwdSitePaneel) setModus('site');
                  else {
                    setOpen(false);
                    onOpenSiteAccount();
                  }
                }}
              >
                <UserCheck size={12} aria-hidden="true" />
                <span>{t('Акаунт сайту', 'Site-account')}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={modus === 'kanalen'}
                className={`mail-hub-wissel-tab${modus === 'kanalen' ? ' is-actief' : ''}`}
                data-hub-tab="mail-kanalen"
                onClick={() => setModus('kanalen')}
              >
                <Layers size={12} aria-hidden="true" />
                <span>{t('Поштові канали', 'E-mailkanalen')}</span>
                <em className="mail-groep-teller">{kanalen.length}</em>
              </button>
              <button
                type="button"
                className="mail-hub-sluit"
                aria-label={t('Закрити', 'Sluiten')}
                onClick={() => setOpen(false)}
              >
                <X size={13} aria-hidden="true" />
              </button>
            </div>
          )}
          {modus === 'kiezer' ? (
            <div className="mail-hub-kiezer">
              <div className="mail-hub-kop">
                <span className="mail-hub-kop-titel">{t('Профіль та поштові скриньки', 'Profiel & postbussen')}</span>
                <button
                  type="button"
                  className="mail-hub-sluit"
                  aria-label={t('Закрити', 'Sluiten')}
                  onClick={() => setOpen(false)}
                >
                  <X size={13} aria-hidden="true" />
                </button>
              </div>

              <button
                type="button"
                className="mail-hub-keuze-kaart"
                data-hub-keuze="site-account"
                onClick={() => {
                  if (heeftIngebouwdSitePaneel) {
                    setModus('site');
                  } else {
                    setOpen(false);
                    onOpenSiteAccount();
                  }
                }}
              >
                <span className="mail-hub-keuze-avatar" aria-hidden="true">
                  {siteUser?.picture ? (
                    <img src={siteUser.picture} alt="" />
                  ) : (
                    <span>{initialen(siteUser?.name, siteUser?.email)}</span>
                  )}
                </span>
                <span className="mail-hub-keuze-tekst">
                  <strong>{t('Акаунт сайту Mijn Ruimte', 'Mijn Ruimte-account')}</strong>
                  <small>{siteUser?.email || t('Керування профілем, темою, мовою та сесією', 'Profiel, thema, taal en sessie')}</small>
                </span>
                <span className="mail-hub-keuze-pijl" aria-hidden="true">
                  <UserCheck size={13} />
                  <ChevronRight size={14} />
                </span>
              </button>

              <button
                type="button"
                className="mail-hub-keuze-kaart is-kanalen"
                data-hub-keuze="mail-kanalen"
                onClick={() => setModus('kanalen')}
              >
                <KanalenOrbitaEmbleem
                  kanalen={kanalen}
                  kanaalProfielen={staat.kanaalProfielen}
                  alleBerichten={alleBerichten}
                  maat={32}
                />
                <span className="mail-hub-keuze-tekst">
                  <strong>{t('Поштові канали й скриньки', 'E-mailkanalen en postbussen')}</strong>
                  <small>
                    {alleKanalenActief
                      ? t(`Зараз: Усі канали (${kanalen.length})`, `Nu: Alle kanalen (${kanalen.length})`)
                      : `${t('Зараз:', 'Nu:')} ${actiefKanaalObj?.email || actiefKanaal}`}
                    {ontkoppeldAantal > 0 ? ` · ${t(`потрібен вхід: ${ontkoppeldAantal}`, `opnieuw koppelen: ${ontkoppeldAantal}`)}` : ''}
                  </small>
                </span>
                <span className="mail-hub-keuze-pijl">
                  <span
                    className={`mail-hub-status-stip${ontkoppeldAantal > 0 ? ' is-warn' : ' is-ok'}`}
                    aria-hidden="true"
                  />
                  <em className="mail-groep-teller">{kanalen.length}</em>
                  <ChevronRight size={14} aria-hidden="true" />
                </span>
              </button>
            </div>
          ) : modus === 'site' ? (
            <div className="mail-hub-site">
              <div className="mail-hub-site-actief">
                <span className="mail-hub-keuze-avatar is-groot" aria-hidden="true">
                  {siteUser?.picture ? (
                    <img src={siteUser.picture} alt="" />
                  ) : (
                    <span>{initialen(siteUser?.name, siteUser?.email)}</span>
                  )}
                </span>
                <span className="mail-hub-keuze-tekst">
                  <strong>{siteUser?.name || t('Акаунт сайту Mijn Ruimte', 'Mijn Ruimte-account')}</strong>
                  <small>{siteUser?.email || t('Активна сесія екосистеми', 'Actieve ecosysteemsessie')}</small>
                </span>
                <span className="mail-hub-status-stip is-ok" aria-hidden="true" />
              </div>

              <div className="mail-hub-site-snelrij">
                {onManageSite && (
                  <button
                    type="button"
                    className="mail-hub-site-actie"
                    onClick={() => {
                      setOpen(false);
                      onManageSite();
                    }}
                  >
                    <UserRound size={13} aria-hidden="true" />
                    <span>{t('Керування профілем', 'Account beheren')}</span>
                  </button>
                )}
                {onSiteSettings && (
                  <button
                    type="button"
                    className="mail-hub-site-actie"
                    onClick={() => {
                      setOpen(false);
                      onSiteSettings();
                    }}
                  >
                    <Settings size={13} aria-hidden="true" />
                    <span>{t('Налаштування', 'Instellingen')}</span>
                  </button>
                )}
              </div>

              {(knownSiteAccounts.length > 0 || onAddSiteAccount) && (
                <div className="mail-hub-site-sectie">
                  <span className="mail-hub-site-label">{t('Облікові записи сайту', 'Site-accounts')}</span>
                  <div className="mail-hub-site-accounts">
                    {knownSiteAccounts
                      .filter((acc) => !acc.menuHidden)
                      .map((acc) => {
                        const foto = acc.user.customPhoto || acc.user.picture || acc.user.providerPicture || '';
                        const isHuidig = Boolean(
                          acc.current
                          || (siteUser?.id && acc.user.id === siteUser.id)
                          || (siteUser?.email && acc.user.email.toLowerCase() === siteUser.email.toLowerCase()),
                        );
                        return (
                          <div key={acc.grantId} className={`mail-hub-site-account-rij${isHuidig ? ' is-actief' : ''}`}>
                            <button
                              type="button"
                              className="mail-hub-site-account-kies"
                              disabled={busy || isHuidig || !onSelectSiteAccount}
                              onClick={() => {
                                if (!onSelectSiteAccount || isHuidig) return;
                                setOpen(false);
                                onSelectSiteAccount(acc.grantId);
                              }}
                            >
                              <span className="mail-hub-keuze-avatar" aria-hidden="true">
                                {foto ? <img src={foto} alt="" /> : <span>{initialen(acc.user.name, acc.user.email)}</span>}
                              </span>
                              <span className="mail-hub-keuze-tekst">
                                <strong>{acc.user.name || acc.user.email}</strong>
                                <small>{acc.user.email}</small>
                              </span>
                              {isHuidig && <Check size={13} className="mail-kanaal-kiezer-vink" aria-hidden="true" />}
                            </button>
                            {!isHuidig && onForgetSiteAccount && (
                              <button
                                type="button"
                                className="mail-hub-site-account-wis"
                                title={t(`Прибрати ${acc.user.email}`, `${acc.user.email} vergeten`)}
                                aria-label={t(`Прибрати ${acc.user.email}`, `${acc.user.email} vergeten`)}
                                onClick={() => onForgetSiteAccount(acc.grantId)}
                              >
                                <ScherpPrullenbakIcoon maat={11} />
                              </button>
                            )}
                          </div>
                        );
                      })}
                    {onAddSiteAccount && (
                      <button
                        type="button"
                        className="mail-hub-site-toevoegen"
                        disabled={busy}
                        onClick={() => {
                          setOpen(false);
                          onAddSiteAccount();
                        }}
                      >
                        <Plus size={13} aria-hidden="true" />
                        <span>{t('Додати інший обліковий запис сайту', 'Ander site-account toevoegen')}</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              {(onLanguage || onTheme) && (
                <div className="mail-hub-site-voorkeuren">
                  {onLanguage && (
                    <div className="mail-hub-site-pref-rij">
                      <span>{t('Мова', 'Taal')}</span>
                      <div className="mail-hub-site-pils">
                        {(['uk', 'nl'] as const).map((code) => (
                          <button
                            key={code}
                            type="button"
                            className={`mail-hub-modus-pil${lang === code ? ' is-actief' : ''}`}
                            aria-pressed={lang === code}
                            onClick={() => onLanguage(code)}
                          >
                            <MoviPrapor lang={code} />
                            <span>{code === 'uk' ? 'УКР' : 'NL'}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  {onTheme && (
                    <div className="mail-hub-site-pref-rij">
                      <span>{t('Тема', 'Thema')}</span>
                      <div className="mail-hub-site-pils">
                        <button
                          type="button"
                          className={`mail-hub-modus-pil${theme === 'light' ? ' is-actief' : ''}`}
                          aria-pressed={theme === 'light'}
                          onClick={() => onTheme('light')}
                        >
                          <Sun size={11} aria-hidden="true" />
                          <span>{t('Світла', 'Licht')}</span>
                        </button>
                        <button
                          type="button"
                          className={`mail-hub-modus-pil${theme === 'dark' ? ' is-actief' : ''}`}
                          aria-pressed={theme === 'dark'}
                          onClick={() => onTheme('dark')}
                        >
                          <Moon size={11} aria-hidden="true" />
                          <span>{t('Темна', 'Donker')}</span>
                        </button>
                        <button
                          type="button"
                          className={`mail-hub-modus-pil${theme === 'auto' || theme === 'device' ? ' is-actief' : ''}`}
                          aria-pressed={theme === 'auto' || theme === 'device'}
                          onClick={() => onTheme('auto')}
                        >
                          <span>{t('Авто', 'Auto')}</span>
                        </button>
                        {onThemeColors && (
                          <button
                            type="button"
                            className="mail-hub-modus-pil"
                            title={t('Кольори й палітри теми', 'Themakleuren en paletten')}
                            onClick={() => {
                              setOpen(false);
                              onThemeColors();
                            }}
                          >
                            <Palette size={11} aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="mail-hub-site-voet">
                <button
                  type="button"
                  className="mail-hub-site-volledig"
                  onClick={() => {
                    setOpen(false);
                    onOpenSiteAccount();
                  }}
                >
                  <span>{t('Усі опції профілю й безпеки…', 'Alle profiel- en beveiligingsopties…')}</span>
                  <ChevronRight size={13} aria-hidden="true" />
                </button>
                <div className="mail-hub-site-uitlog-rij">
                  {onLogoutSite && (
                    <button
                      type="button"
                      className="mail-hub-site-uitlog"
                      disabled={busy}
                      onClick={() => {
                        setOpen(false);
                        onLogoutSite();
                      }}
                    >
                      <LogOut size={12} aria-hidden="true" />
                      <span>{t('Вийти', 'Afmelden')}</span>
                    </button>
                  )}
                  {onLogoutAllSite && knownSiteAccounts.length > 1 && (
                    <button
                      type="button"
                      className="mail-hub-site-uitlog is-subtiel"
                      disabled={busy}
                      onClick={() => {
                        setOpen(false);
                        onLogoutAllSite();
                      }}
                    >
                      <span>{t('Вийти з усіх', 'Overal afmelden')}</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="mail-hub-kanalen">
              <div className="mail-hub-kop">
                <button
                  type="button"
                  className="mail-hub-terug"
                  onClick={() => setModus('kiezer')}
                  aria-label={t('Назад', 'Terug')}
                  title={t('Назад до огляду профілю', 'Terug naar profieloverzicht')}
                >
                  <ArrowLeft size={13} aria-hidden="true" />
                </button>
                <span className="mail-hub-kop-titel">{t('Поштові канали й скриньки', 'E-mailkanalen en postbussen')}</span>
                <div className="mail-hub-kop-acties">
                  <button
                    type="button"
                    className={`mail-hub-modus-pil${!alleKanalenActief ? ' is-actief' : ''}`}
                    data-hub-modus="inbox"
                    title={t(
                      `Перейти до окремої скриньки (${standaardObj?.email || 'Вхідні'})`,
                      `Naar afzonderlijke postbus (${standaardObj?.email || 'Postvak IN'})`,
                    )}
                    aria-label={t(
                      `Вхідні — показати листи вибраної скриньки (${standaardObj?.email || 'Вхідні'})`,
                      `Postvak IN — berichten van geselecteerde postbus (${standaardObj?.email || 'Postvak IN'})`,
                    )}
                    onClick={() => {
                      mailGroepenWerkruimteBeheer.kiesKanaalVanHub(standaardKanaal);
                      setOpen(false);
                    }}
                  >
                    <Inbox size={12} aria-hidden="true" />
                    <span>{t('Вхідні', 'Postvak IN')}</span>
                  </button>
                </div>
              </div>

              <div className="mail-hub-orbita-strook-lijst" aria-label={t('Швидкий вибір за сервісом', 'Snelle keuze per aanbieder')}>
                {groepenPerAanbieder.map((fam) => (
                  <div
                    key={fam.id}
                    className="mail-hub-orbita-rij"
                    data-mail-orbita-provider={fam.id}
                  >
                    <span className="mail-hub-orbita-provider-badge" title={fam.titel}>
                      <Merk merk={fam.merk} naam={fam.titel} maat={18} vorm="rond" />
                      <span className="mail-hub-orbita-titel">{fam.korteTitel}</span>
                    </span>
                    <div className="mail-hub-orbita-satellieten">
                      {fam.lijst.map((k) => {
                        const prof = losKanaalProfielOp(k, staat.kanaalProfielen, alleBerichten);
                        const isActief = !alleKanalenActief && actiefKanaal === k.sleutel;
                        const isOk = k.status === 'verbonden';
                        const aantal = tellersPerKanaal.get(k.sleutel) || 0;
                        const kiesTitel = t(
                          `Обрати цей акаунт: ${k.email} (листів: ${aantal}) — показати листи цієї скриньки`,
                          `Account kiezen: ${k.email} (${aantal}) — berichten van deze postbus tonen`,
                        );
                        const verwijderTitel = t(
                          `Прибрати цей акаунт: ${k.email}`,
                          `Dit account verwijderen: ${k.email}`,
                        );
                        return (
                          <span key={k.sleutel} className="mail-hub-orbita-account-houder">
                            <button
                              type="button"
                              className={`mail-hub-orbita-account${isActief ? ' is-actief' : ''}${!isOk ? ' is-warn' : ''}`}
                              data-mail-orbita-account={k.sleutel}
                              title={kiesTitel}
                              aria-label={kiesTitel}
                              onClick={() => {
                                mailGroepenWerkruimteBeheer.kiesKanaalVanHub(k.sleutel);
                                setOpen(false);
                              }}
                            >
                              {prof.foto ? (
                                <img src={prof.foto} alt="" />
                              ) : (
                                <span>{kanaalInitialen(prof.naam, k.email)}</span>
                              )}
                              <i className={`mail-hub-orbita-stip${isOk ? ' is-ok' : ' is-warn'}`} aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              className="mail-hub-orbita-verwijder"
                              data-mail-orbita-verwijder={k.sleutel}
                              title={verwijderTitel}
                              aria-label={verwijderTitel}
                              onClick={(e) => {
                                e.stopPropagation();
                                setBevestigVerwijderKanaal((cur) =>
                                  cur?.sleutel === k.sleutel ? null : k,
                                );
                              }}
                            >
                              <ScherpPrullenbakIcoon maat={11} />
                            </button>
                          </span>
                        );
                      })}
                      <button
                        type="button"
                        className="mail-hub-orbita-plus"
                        title={t(`Підключити ще ${fam.titel}`, `Nog een ${fam.titel}-account koppelen`)}
                        aria-label={t(`Додати ${fam.titel}`, `${fam.titel} toevoegen`)}
                        onClick={() => {
                          mailGroepenWerkruimteBeheer.voegKanaalToeVanHub(fam.id);
                          setOpen(false);
                        }}
                      >
                        <Plus size={13} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="mail-kanalen-kiezer-lijst" role="tablist" aria-label={t('Список поштових каналів', 'Lijst met e-mailkanalen')}>
                <div
                  role="tab"
                  tabIndex={0}
                  aria-selected={alleKanalenActief}
                  data-hub-modus="all"
                  data-mail-drop-kanaal="all"
                  title={t(
                    'Показати об’єднаний потік листів з усіх підключених скриньок',
                    'Gecombineerde stroom van alle gekoppelde postbussen tonen',
                  )}
                  className={`mail-kanaal-kiezer-kaart mail-kanaal-filter-pil${alleKanalenActief ? ' active' : ''}`}
                  onClick={() => {
                    mailGroepenWerkruimteBeheer.kiesKanaalVanHub('all');
                    setOpen(false);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      mailGroepenWerkruimteBeheer.kiesKanaalVanHub('all');
                      setOpen(false);
                    }
                  }}
                >
                  <KanalenOrbitaEmbleem
                    kanalen={kanalen}
                    kanaalProfielen={staat.kanaalProfielen}
                    alleBerichten={alleBerichten}
                    maat={32}
                  />
                  <span className="mail-kanaal-kiezer-tekst">
                    <strong className="mail-kanaal-kiezer-naam">{t('Усі канали', 'Alle kanalen')}</strong>
                    <small className="mail-kanaal-kiezer-adres">
                      {alleKanalenSamenvattingTekst(lang, kanalen)}
                    </small>
                  </span>
                  <span className="mail-kanaal-pil-rechts">
                    <em className="mail-groep-teller">{totaalAantal}</em>
                    {alleKanalenActief && <Check size={13} className="mail-kanaal-kiezer-vink" aria-hidden="true" />}
                  </span>
                </div>

                {kanalen.map((k) => {
                  const ontkoppeld = k.status !== 'verbonden';
                  const isActief = !alleKanalenActief && actiefKanaal === k.sleutel;
                  const isStandaard = standaardKanaal === k.sleutel;
                  const prof = losKanaalProfielOp(k, staat.kanaalProfielen, alleBerichten);
                  const aantal = tellersPerKanaal.get(k.sleutel) || 0;
                  const kiesTitel = t(
                    `Обрати цей акаунт: ${k.email} — відкрити листи цієї скриньки`,
                    `Account kiezen: ${k.email} — postbus openen`,
                  );
                  const verwijderTitel = t(
                    `Прибрати цей акаунт: ${k.email}`,
                    `Dit account verwijderen: ${k.email}`,
                  );
                  return (
                    <div
                      key={k.sleutel}
                      data-mail-drop-kanaal={k.sleutel}
                      className={[
                        'mail-kanaal-kiezer-rij-wrap',
                        'mail-kanaal-filter-wrap',
                        ontkoppeld ? 'is-ontkoppeld' : '',
                        isActief ? 'is-actief' : '',
                        sleepOver === k.sleutel ? 'is-sleep-doel' : '',
                      ].filter(Boolean).join(' ')}
                      onDragOver={(e) => {
                        e.preventDefault();
                        if (sleepOver !== k.sleutel) setSleepOver(k.sleutel);
                      }}
                      onDragLeave={(e) => {
                        if (!e.currentTarget.contains(e.relatedTarget as Node) && sleepOver === k.sleutel) {
                          setSleepOver('');
                        }
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setSleepOver('');
                        mailGroepenWerkruimteBeheer.zetActieveSleep(null);
                        const payload = leesMailSleepGegevens(e.dataTransfer);
                        if (payload) {
                          mailGroepenWerkruimteBeheer.kiesKanaalVanHub(k.sleutel);
                          setOpen(false);
                        }
                      }}
                    >
                      <div
                        role="tab"
                        tabIndex={0}
                        aria-selected={isActief}
                        data-mail-hub-kanaal={k.sleutel}
                        title={kiesTitel}
                        aria-label={kiesTitel}
                        className={[
                          'mail-kanaal-kiezer-kaart',
                          'mail-kanaal-filter-pil',
                          isActief ? 'active' : '',
                          ontkoppeld ? 'is-ontkoppeld' : '',
                        ].filter(Boolean).join(' ')}
                        onClick={() => {
                          mailGroepenWerkruimteBeheer.kiesKanaalVanHub(k.sleutel);
                          setOpen(false);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            mailGroepenWerkruimteBeheer.kiesKanaalVanHub(k.sleutel);
                            setOpen(false);
                          }
                        }}
                      >
                        <KanaalProfielAvatar kanaal={k} naam={prof.naam} foto={prof.foto} maat={32} />
                        <span className="mail-kanaal-kiezer-tekst">
                          <strong className="mail-kanaal-kiezer-naam">{prof.naam}</strong>
                          <small className="mail-kanaal-kiezer-adres">
                            <span>{k.email}</span>
                            {ontkoppeld ? (
                              <span className="mail-kanaal-status-inline">
                                {' · '}{t('потрібен вхід', 'herstel nodig')}
                              </span>
                            ) : isStandaard ? (
                              <span className="mail-hub-standaard-inline">
                                {' · '}{t('осн.', 'std.')}
                              </span>
                            ) : null}
                          </small>
                        </span>
                        <span className="mail-kanaal-pil-rechts">
                          <em className="mail-groep-teller">{aantal}</em>
                          {ontkoppeld && (
                            <button
                              type="button"
                              className="mail-kanaal-info-knop is-in-pil is-icoon"
                              title={t('Чому канал відключено — подробиці та перепідключення', 'Waarom losgekoppeld — details en herstellen')}
                              aria-label={`${t('Статус каналу', 'Kanaalstatus')}: ${k.email}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                openInfo(k, e.currentTarget.getBoundingClientRect());
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') e.stopPropagation();
                              }}
                            >
                              <Info size={12} aria-hidden="true" />
                            </button>
                          )}
                          {ontkoppeld && (
                            <button
                              type="button"
                              className="mail-kanaal-filter-herstel is-in-pil"
                              title={t('Перепідключити канал', 'Kanaal opnieuw koppelen')}
                              onClick={(e) => {
                                e.stopPropagation();
                                mailGroepenWerkruimteBeheer.herverbindKanaalVanHub(k);
                                setOpen(false);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') e.stopPropagation();
                              }}
                            >
                              {k.status === 'kluis_gesloten' ? t('Сховище', 'Kluis') : t('Підключити', 'Herstel')}
                            </button>
                          )}
                          {isActief && <Check size={13} className="mail-kanaal-kiezer-vink" aria-hidden="true" />}
                          <button
                            type="button"
                            className="mail-hub-pil-verwijder"
                            data-mail-hub-kanaal-verwijder={k.sleutel}
                            title={verwijderTitel}
                            aria-label={verwijderTitel}
                            onClick={(e) => {
                              e.stopPropagation();
                              setBevestigVerwijderKanaal((cur) =>
                                cur?.sleutel === k.sleutel ? null : k,
                              );
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') e.stopPropagation();
                            }}
                          >
                            <ScherpPrullenbakIcoon maat={12} />
                          </button>
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {bevestigVerwijderKanaal && (
                <div
                  className="mail-hub-verwijder-bevestig"
                  data-mail-hub-verwijder-bevestig={bevestigVerwijderKanaal.sleutel}
                  role="alertdialog"
                  aria-label={t('Підтвердження відключення каналу', 'Loskoppelen bevestigen')}
                >
                  <span>
                    {t(
                      `Прибрати акаунт «${bevestigVerwijderKanaal.email}» зі списку каналів?`,
                      `Account ‘${bevestigVerwijderKanaal.email}’ uit de kanalenlijst verwijderen?`,
                    )}
                  </span>
                  <div className="mail-hub-verwijder-bevestig-knoppen">
                    <button
                      type="button"
                      className="mail-hub-verwijder-ja"
                      data-mail-hub-verwijder-ja={bevestigVerwijderKanaal.sleutel}
                      onClick={() => {
                        const doel = bevestigVerwijderKanaal;
                        setBevestigVerwijderKanaal(null);
                        mailGroepenWerkruimteBeheer.verwijderKanaalVanHub(doel);
                      }}
                    >
                      {t('Прибрати', 'Verwijderen')}
                    </button>
                    <button
                      type="button"
                      className="mail-hub-verwijder-nee"
                      onClick={() => setBevestigVerwijderKanaal(null)}
                    >
                      {t('Скасувати', 'Annuleren')}
                    </button>
                  </div>
                </div>
              )}

              {ontkoppeldAantal > 0 && (
                <div className="mail-hub-waarschuwing" role="status">
                  <ShieldAlert size={13} aria-hidden="true" />
                  <span>
                    {t(
                      `Каналів із призупиненим доступом: ${ontkoppeldAantal}. Натисніть «Підключити», щоб оновити маркер доступу.`,
                      `${ontkoppeldAantal} kanaal/kanalen hebben herverbinding nodig.`,
                    )}
                  </span>
                </div>
              )}
            </div>
          )}

          <MailKanaalInfoPopover
            taal={lang}
            doel={infoDoel}
            opSluit={() => setInfoDoel(null)}
            opHerverbind={(sleutel) => {
              const k = kanalen.find((x) => x.sleutel === sleutel);
              if (k) {
                setInfoDoel(null);
                setOpen(false);
                mailGroepenWerkruimteBeheer.herverbindKanaalVanHub(k);
              }
            }}
          />
        </section>,
        document.body,
      )}
    </div>
  );
}
