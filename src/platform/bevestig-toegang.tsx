// Venster «Підтвердіть доступ» / «Toegang bevestigen» (zoals GitHub «Confirm access», sudo mode). Wordt lui geladen door
// stap-op.ts. Eén taal tegelijk: de taal van de pagina (<html lang>), live bijgewerkt als de gebruiker de taal omschakelt.
// Toont alleen manieren die deze gebruiker heeft (POST /api/owner/access/stap-op/methoden); fouten in het venster, geen alerts.
import { Component, Suspense, lazy, useEffect, useRef, useState, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { ArrowRight, Bell, Bot, Check, ChevronDown, Clock, Fingerprint, FolderOpen, Info, KeyRound, LifeBuoy, LoaderCircle, Lock, LogIn, PackageCheck, Send, Settings, ShieldCheck, Smartphone, Terminal, Trash2, X } from 'lucide-react';
// APPARAAT-001: tabbladen «Інший пристрій» en «У Telegram» (lui geladen; alleen als de server ze aanbiedt).
const StapOpKanaal = lazy(() => import('../apparaat-bevestiging/StapOpKanaal'));
import MethodeMerk from '../merk/MethodeMerk';
import { kanPasskey } from './webauthn';
import { bewaarTabOverdracht } from '../tab-context';
import { bewaarHervat, bewaarOnthoudKeuze, neemTerugMelding, paginaTaal, passkeyStapOpCode, type BevestigOpties, type StapOpMethode, type StapOpUitkomst } from './stap-op';
import { Venster as VensterLaag } from './vensters';
import GeheimInvoer from '../geheim/GeheimInvoer';
import './bevestig-toegang.css';
import { ruimtesV2Nu } from '../tech/ruimtes/ruimtes-vlag';
import { WOORDEN } from '../tech/ruimtes/teksten';
import { aanmeldPauzeBericht, useAftelPauze } from '../aanmeld-pauze';
import { beschrijfStapOp } from '../../shared/stap-op-beschrijving';
import { categorieVoorActie, type BevestigCategorieId } from '../../shared/bevestig-categorie';
import { doorMens, geenAi } from '../menselijke-actie';

const CAT_ICOON: Record<BevestigCategorieId, typeof ShieldCheck> = {
  aanmelden: LogIn,
  uitrol: PackageCheck,
  rechten: KeyRound,
  verwijderen: Trash2,
  kluis: Lock,
  ai: Bot,
  server: Terminal,
  beveiliging: ShieldCheck,
  gegevens: FolderOpen,
  algemeen: ShieldCheck,
};

type Lang = 'uk' | 'nl';
type Methoden = { passkey: boolean; totp: boolean; herstelcode: boolean; google: boolean; codewoord?: boolean; apparaat?: boolean; telegram?: boolean };
type Kanalen = { apparaten: number; reden: string; eis: string[][]; eisTekst: { uk: string; nl: string } } | null;
type Info = { email: string; naam: string; foto: string; methoden: Methoden; maxAgeSeconds: number; onthoudMag: boolean; onthoudUren: number; kanalen?: Kanalen; telegramSterk?: boolean; apparaatSterk?: boolean };
const ALLE: StapOpMethode[] = ['passkey', 'totp', 'apparaat', 'telegram', 'herstelcode', 'codewoord', 'google'];

const T = {
  titel: ['Підтвердіть доступ', 'Toegang bevestigen'],
  ingelogd: ['Ви ввійшли як', 'Aangemeld als'],
  bevestigendAccount: ['Підтверджує дію', 'Bevestigt deze actie'],
  laden: ['Завантаження…', 'Laden…'],
  passkeyKnop: ['Використати ключ доступу', 'Passkey gebruiken'],
  passkeyUitleg: ['Підтвердіть відбитком, обличчям, PIN-кодом або телефоном, на якому збережено ключ доступу.', 'Bevestig met vingerafdruk, gezicht, pincode of de telefoon waarop de passkey staat.'],
  passkeyBezig: ['Підтвердіть на пристрої…', 'Bevestig op je apparaat…'],
  passkeyBusy1: ['Перевірка пристрою…', 'Apparaat controleren…'],
  passkeyBusy2: ['Звірка з сервером…', 'Verificatie bij de server…'],
  passkeyRetry: ['Повторити спробу', 'Opnieuw proberen'],
  passkeySuccess: ['Підтверджено', 'Bevestigd'],
  totpLabel: ['Код автентифікації', 'Verificatiecode'],
  totpUitleg: ['Відкрийте застосунок-автентифікатор і введіть 6-значний код.', 'Open je authenticator-app en voer de 6-cijferige code in.'],
  herstelLabel: ['Код відновлення', 'Herstelcode'],
  herstelUitleg: ['Кожен код відновлення діє лише один раз. Після використання ми надішлемо вам сповіщення.', 'Elke herstelcode werkt maar één keer. Na gebruik krijg je een melding.'],
  bevestigen: ['Підтвердити', 'Bevestigen'],
  googleKnop: ['Підтвердити повторним входом через Google', 'Bevestigen door opnieuw in te loggen bij Google'],
  codewoordLabel: ['Кодове слово', 'Codewoord'],
  codewoordUitleg: ['Введіть кодове слово цього облікового запису.', 'Voer het codewoord van dit account in.'],
  googleUitleg: ['Відкриється сторінка входу Google. Після входу ви повернетеся сюди, і дія продовжиться автоматично.', 'De aanmeldpagina van Google opent. Daarna kom je hier terug en gaat de actie automatisch verder.'],
  /* IDENTITEIT-015 (приймання blokken-profiel): дія без автоматичного продовження (немає hervat) — після повернення її треба повторити */
  googleUitlegHerhalen: ['Відкриється сторінка входу Google. Після входу ви повернетеся сюди — тоді повторіть дію: протягом 5 хвилин нового підтвердження вона не вимагатиме.', 'De aanmeldpagina van Google opent. Daarna kom je hier terug — voer de actie dan opnieuw uit: binnen 5 minuten vraagt ze geen nieuwe bevestiging.'],
  alleenGoogle: ['У вас ще немає ключа доступу чи застосунку-автентифікатора, тому підтвердьте доступ повторним входом у Google.', 'Je hebt nog geen passkey of authenticator-app. Bevestig daarom je toegang door opnieuw in te loggen bij Google.'],
  problemen: ['Виникли проблеми?', 'Problemen?'],
  geenAltKop: ['Чому немає інших способів?', 'Waarom zijn er geen andere methoden?'],
  naarMethoden: ['Налаштувати способи входу (/aanmeldmethoden)', 'Aanmeldmethoden instellen (/aanmeldmethoden)'],
  instellingenKnop: ['Налаштувати додаткові способи підтвердження', 'Extra bevestigingsmethoden instellen'],
  altPasskey: ['Використати ключ доступу', 'Passkey gebruiken'],
  altTotp: ['Використати код із застосунку-автентифікатора', 'Code uit de authenticator-app gebruiken'],
  altHerstel: ['Використати код відновлення', 'Herstelcode gebruiken'],
  altCodewoord: ['Використати кодове слово', 'Codewoord gebruiken'],
  altGoogle: ['Увійти повторно через Google', 'Opnieuw inloggen bij Google'],
  altApparaat: ['Підтвердити з іншого пристрою', 'Bevestigen vanaf een ander apparaat'],
  altTelegram: ['Підтвердити в Telegram', 'Bevestigen in Telegram'],
  tip: ['Порада: після підтвердження протягом 5 хвилин важливі дії в цьому вікні не вимагатимуть повторного підтвердження.', 'Tip: na de bevestiging vragen we 5 minuten lang in dit venster niet opnieuw om bevestiging voor belangrijke acties.'],
  onthoudUitleg: ['Ми запам’ятаємо підтвердження лише для цього браузера й цього облікового запису. Воно зникає, коли ви виходите з облікового запису, і діє щонайбільше {u} год.', 'We onthouden de bevestiging alleen voor deze browser en dit account. Hij verdwijnt zodra je uitlogt en geldt hoogstens {u} uur.'],
  onthoudNooit: ['Цю дію запам’ятати не можна: вона завжди вимагає підтвердження. Це стосується схвалення випусків, видалення, ключів у сховищі, passkey, кодів відновлення та зміни способів входу.', 'Deze actie kan niet onthouden worden: hiervoor vragen we altijd opnieuw. Dat geldt voor het goedkeuren van uitrollen, verwijderen, sleutels in de kluis, passkeys, herstelcodes en het wijzigen van aanmeldmethoden.'],
  onthoudMislukt: ['Доступ підтверджено на 5 хвилин, але 12-годинне запам’ятовування не збереглося. Для наступної дії доведеться підтвердити доступ знову.', 'Toegang 5 minuten bevestigd, maar 12 uur onthouden is niet opgeslagen. De volgende actie kan opnieuw om bevestiging vragen.'],
  onthoudCodewoord: ['Запам’ятовування на 12 годин недоступне для кодового слова. Використайте ключ доступу або код автентифікатора.', 'Twaalf uur onthouden is niet beschikbaar met het codewoord. Gebruik een passkey of authenticatorcode.'],
  annuleren: ['Скасувати', 'Annuleren'],
  annulerenBevestig: ['Підтвердити скасування', 'Annuleren bevestigen'],
  // SEC-002 interface-07: WAT wordt bevestigd en wat volgt eruit (shared/stap-op-beschrijving.ts).
  watKop: ['Що ви підтверджуєте', 'Wat u bevestigt'],
  gevolgKop: ['Наслідок', 'Gevolg'],
  kroniekPil: ['Журнал і сповіщення', 'Kroniek & meldingen'],
  kroniekKop: ['Хронологія й сповіщення', 'Kroniek en meldingen'],
  kroniekTekst: ['Фіксується в журналі безпеки та сповіщеннях із цим обліковим записом.', 'Wordt met dit account vastgelegd in het beveiligingslogboek en meldingencentrum.'],
  // STAPOP-OMSCHR-001: het technische adres van een actie zonder beschrijving — klein, in de details, niet als hoofdtekst.
  details: ['Подробиці для перевірки', 'Details om te controleren'],
  technischAdres: ['Технічна адреса запиту', 'Technisch adres van het verzoek'],
  onthoudNietDirect: ['Запам’ятати тут не пропонуємо: запит виник не від вашого кліку в цій вкладці (фоновий запит, інша вкладка, повернення після Google або дія розширення браузера). Якщо ви щойно нічого не натискали — скасуйте.', 'Onthouden bieden we hier niet aan: het verzoek kwam niet uit uw klik in dit tabblad (achtergrondverzoek, ander tabblad, terugkeer van Google of een actie van de browserextensie). Klikte u net nergens op, annuleer dan.'],
  geenMethode: ['Для цієї дії немає доступного способу підтвердження. Налаштуйте застосунок-автентифікатор або ключ доступу на сторінці «Способи входу».', 'Voor deze actie is geen bevestigingsmethode beschikbaar. Stel een authenticator-app of toegangssleutel in op de pagina «Aanmeldmethoden».'],
  doorsturen: ['Перехід до Google…', 'Doorsturen naar Google…'],
  sterk: ['Для цієї дії потрібен надійніший спосіб: ключ доступу, код із застосунку-автентифікатора або код відновлення. Повторного входу через Google недостатньо.', 'Voor deze actie is een sterkere manier nodig: toegangssleutel, code uit de authenticator-app of een herstelcode. Opnieuw inloggen bij Google is niet genoeg.'],
  sterkTelegram: ['Для цієї дії потрібен надійніший спосіб: ключ доступу, код із застосунку-автентифікатора, код відновлення або Telegram (ви самі дозволили Telegram для таких дій). Повторного входу через Google недостатньо.', 'Voor deze actie is een sterkere manier nodig: toegangssleutel, app-code, herstelcode of Telegram (u stond Telegram zelf toe voor zulke handelingen). Opnieuw inloggen bij Google is niet genoeg.'],
  actieInfoKnop: ['Подробиці про дію та наслідок', 'Details over actie en gevolg'],
  methodeInfoKnop: ['Вимоги та правила підтвердження', 'Vereisten en bevestigingsregels'],
  emailTonenKnop: ['Показати або сховати електронну пошту облікового запису', 'E-mailadres van het account tonen of verbergen'],
} as const;
const FOUT: Record<string, readonly [string, string]> = {
  NotAllowedError: ['Підтвердження ключем доступу скасовано або час вийшов. Спробуйте ще раз або виберіть інший спосіб.', 'Passkey-bevestiging geannuleerd of de tijd is verstreken. Probeer opnieuw of kies een andere manier.'],
  SecurityError: ['Браузер не дозволив ключ доступу на цій адресі.', 'De browser staat de passkey op dit adres niet toe.'],
  GEEN_WEBAUTHN: ['Цей браузер не підтримує ключ доступу. Виберіть інший спосіб.', 'Deze browser ondersteunt geen passkeys. Kies een andere manier.'],
  GEEN_PASSKEY: ['У вас немає ключа доступу. Виберіть інший спосіб.', 'Je hebt geen passkey. Kies een andere manier.'],
  PASSKEY_SLEUTEL_ONBEKEND: ['Цей ключ доступу не належить до вашого облікового запису. Виберіть інший ключ доступу.', 'Deze passkey hoort niet bij je account. Kies een andere passkey.'],
  PASSKEY_TELLER_TERUG: ['Ключ доступу відхилено (можлива копія ключа).', 'Passkey geweigerd (mogelijk een kopie van de sleutel).'],
  UITDAGING_ONGELDIG: ['Запит застарів. Спробуйте ще раз.', 'Het verzoek is verlopen. Probeer het opnieuw.'],
  ACCESS_TOTP_INVALID: ['Неправильний код. Перевірте час на телефоні й спробуйте ще раз.', 'Onjuiste code. Controleer de tijd op je telefoon en probeer opnieuw.'],
  ACCESS_TOTP_CODE_REQUIRED: ['Неправильний код. Спробуйте ще раз.', 'Onjuiste code. Probeer het opnieuw.'],
  ACCESS_TOTP_REUSED: ['Цей код уже використано. Дочекайтеся наступного коду.', 'Deze code is al gebruikt. Wacht op de volgende code.'],
  ACCESS_RECOVERY_INVALID: ['Код відновлення неправильний або вже використаний.', 'De herstelcode is onjuist of al gebruikt.'],
  ACCESS_LOCKED_TEMPORARILY: ['Забагато спроб. Зачекайте кілька хвилин.', 'Te veel pogingen. Wacht een paar minuten.'],
  RATE_LIMITED: ['Забагато спроб. Зачекайте кілька хвилин.', 'Te veel pogingen. Wacht een paar minuten.'],
  STEP_UP_TOTP_NOT_ENROLLED: ['Застосунок-автентифікатор не налаштовано.', 'De authenticator-app is niet ingesteld.'],
  STEP_UP_RECOVERY_NOT_ENROLLED: ['Кодів відновлення немає.', 'Er zijn geen herstelcodes.'],
  OWNER_IDENTITY_MISMATCH: ['Цей обліковий запис Google не збігається з ідентичністю власника. Вхід відхилено.', 'Dit Google-account hoort niet bij de identiteit van de eigenaar. Geweigerd.'],
  STEP_UP_ACCOUNT_MISMATCH: ['Ви вибрали інший обліковий запис Google. Підтвердьте тим самим обліковим записом, з яким ви ввійшли сюди.', 'Je koos een ander Google-account. Bevestig met hetzelfde account waarmee je hier bent aangemeld.'],
  STEP_UP_NOT_FRESH: ['Google не підтвердив новий вхід. Спробуйте ще раз або виберіть інший спосіб.', 'Google bevestigde geen nieuwe aanmelding. Probeer opnieuw of kies een andere manier.'],
  STEP_UP_GOOGLE_NIET_BEVESTIGD: ['Повторний вхід через Google не підтвердив доступ. Спробуйте ще раз або виберіть інший спосіб.', 'Opnieuw inloggen bij Google heeft de toegang niet bevestigd. Probeer opnieuw of kies een andere manier.'],
  GOOGLE_INVALID_GRANT: ['Google-вхід застарів. Спробуйте ще раз.', 'De Google-aanmelding is verlopen. Probeer het opnieuw.'],
  OWNER_OAUTH_EXPIRED: ['Спроба входу через Google застаріла. Спробуйте ще раз.', 'De Google-aanmeldpoging is verlopen. Probeer het opnieuw.'],
  LOGIN_BINDING_MISMATCH: ['Вхід через Google почато в іншій вкладці чи браузері. Спробуйте ще раз тут.', 'De Google-aanmelding is in een ander tabblad of andere browser gestart. Probeer het hier opnieuw.'],
  access_denied: ['Вхід через Google скасовано.', 'Aanmelden bij Google geannuleerd.'],
  NETWORK_ERROR: ['Немає зв’язку із сервером. Спробуйте ще раз.', 'Geen verbinding met de server. Probeer het opnieuw.'],
  STEP_UP_STRONG_REQUIRED: ['Потрібне підтвердження ключем доступу, кодом із застосунку або кодом відновлення.', 'Bevestiging met passkey, app-code of herstelcode is nodig.'],
};
const foutTekst = (lang: Lang, code: string) => {
  const f = FOUT[code];
  if (f) return f[lang === 'nl' ? 1 : 0];
  return lang === 'nl' ? `Bevestigen is mislukt (${code || 'onbekend'}). Probeer het opnieuw.` : `Підтвердження не вдалося (${code || 'невідомо'}). Спробуйте ще раз.`;
};
const foutVan = (c: unknown) => {
  const v = c as { response?: { data?: { error?: unknown; reasonCode?: unknown } }; reasonCode?: unknown; message?: unknown };
  return String(v?.response?.data?.error || v?.response?.data?.reasonCode || v?.reasonCode || v?.message || '');
};

function useLang(): Lang {
  const [lang, setLang] = useState<Lang>(paginaTaal());
  useEffect(() => {
    const o = new MutationObserver(() => setLang(paginaTaal()));
    o.observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
    return () => o.disconnect();
  }, []);
  return lang;
}

/** Eerste/primaire manier (GitHub: passkey > app > … ; zonder iets anders: Google). */
export function primaireMethode(beschikbaar: StapOpMethode[]): StapOpMethode | null {
  // Zonder toegangssleutel op dit apparaat: eerst de authenticator-code, dan een ander apparaat, dan Telegram (APPARAAT-001).
  for (const m of ['passkey', 'totp', 'apparaat', 'telegram', 'codewoord', 'google', 'herstelcode'] as StapOpMethode[]) if (beschikbaar.includes(m)) return m;
  return null;
}
export function beschikbareMethoden(m: Methoden, toegestaan: StapOpMethode[], webauthn: boolean): StapOpMethode[] {
  return ALLE.filter((x) => toegestaan.includes(x) && !!m[x] && (x !== 'passkey' || webauthn));
}

/** Коротке фокусоване гасло дії (2–3 слова) за категорією, щоб вікно мало миттєвий візуальний фокус без зайвого шуму. */
export const KORT_FOCUS_TITEL: Record<BevestigCategorieId, readonly [string, string]> = {
  uitrol: ['Підтвердження оновлення', 'Update bevestigen'],
  aanmelden: ['Підтвердження входу', 'Aanmelding bevestigen'],
  rechten: ['Підтвердження прав', 'Rechten bevestigen'],
  verwijderen: ['Підтвердження видалення', 'Verwijdering bevestigen'],
  kluis: ['Доступ до сховища', 'Kluistoegang bevestigen'],
  ai: ['Дія штучного інтелекту', 'AI-handeling bevestigen'],
  server: ['Дія на сервері', 'Serveractie bevestigen'],
  beveiliging: ['Захист і безпека', 'Beveiliging bevestigen'],
  gegevens: ['Доступ до даних', 'Gegevenstoegang bevestigen'],
  algemeen: ['Підтвердження дії', 'Handeling bevestigen'],
};

/** Офіційна піктограма способу підтвердження: для брендових способів (Telegram, Google) — з єдиного реєстру src/merk/MethodeMerk. */
export function MethodeIcoon({ methode, maat = 17 }: { methode: StapOpMethode; maat?: number }) {
  if (methode === 'telegram') return <MethodeMerk merk='telegram' naam='Telegram' maat={maat} terugval={<Send />} />;
  if (methode === 'google') return <MethodeMerk merk='google' naam='Google' maat={maat} terugval={<LogIn />} />;
  if (methode === 'passkey') return <Fingerprint />;
  if (methode === 'herstelcode') return <svg width='20' height='8' viewBox='0 0 24 10' fill='currentColor' aria-hidden='true' data-herstel-punten='1'><circle cx='2.2' cy='5' r='2.2' /><circle cx='9.1' cy='5' r='2.2' /><circle cx='16' cy='5' r='2.2' /><circle cx='21.8' cy='5' r='1.9' /></svg>;
  if (methode === 'apparaat') return <Smartphone />;
  return <KeyRound />;
}

/** Коротке чесне пояснення двома мовами, чому зараз немає альтернативних способів підтвердження. */
function geenAlternatievenUitleg(lang: Lang, info: Info, opties: BevestigOpties, toegestaan: StapOpMethode[]): string {
  const nl = lang === 'nl';
  if (toegestaan.length === 1 && toegestaan[0] === 'passkey') {
    return nl
      ? 'Deze handeling vereist uitsluitend een toegangssleutel. Andere methoden zijn uitgeschakeld om de beveiliging niet te verzwakken.'
      : 'Ця дія вимагає саме ключ доступу. Інші способи вимкнено, щоб не послаблювати захист.';
  }
  const redenen: string[] = [];
  if (opties.sterk) {
    redenen.push(nl ? 'opnieuw inloggen bij Google volstaat niet voor deze beveiligde actie' : 'повторний вхід через Google недостатній для цієї захищеної дії');
  }
  if (toegestaan.includes('totp') && !info.methoden.totp) {
    redenen.push(nl ? 'geen authenticator-app ingesteld' : 'не налаштовано застосунок-автентифікатор');
  }
  if (toegestaan.includes('apparaat') && !info.methoden.apparaat) {
    if (info.kanalen?.reden === 'GEEN_ANDER_APPARAAT') {
      redenen.push(nl ? 'geen ander actief apparaat online' : 'немає іншого активного пристрою');
    } else if (info.kanalen?.reden === 'METHODE_PAUZE') {
      redenen.push(nl ? 'bevestigen vanaf een ander apparaat staat op pauze' : 'підтвердження з іншого пристрою тимчасово на паузі');
    } else if (info.kanalen?.reden === 'METHODE_UIT' || info.kanalen?.reden === 'UITGESCHAKELD') {
      redenen.push(nl ? 'ander apparaat staat uit' : 'підтвердження з іншого пристрою вимкнено');
    } else {
      redenen.push(nl ? 'geen ander actief apparaat beschikbaar' : 'немає іншого активного пристрою');
    }
  }
  if (toegestaan.includes('passkey') && !info.methoden.passkey) {
    redenen.push(nl ? 'geen toegangssleutel toegevoegd' : 'не додано ключ доступу');
  }
  if (toegestaan.includes('herstelcode') && !info.methoden.herstelcode) {
    redenen.push(nl ? 'geen herstelcodes actief' : 'немає активних кодів відновлення');
  }
  if (redenen.length === 0) {
    return nl
      ? 'Er zijn op dit moment geen andere bevestigingsmethoden actief voor dit account.'
      : 'Наразі для цього облікового запису немає інших активних способів підтвердження.';
  }
  const lijst = redenen.slice(0, 3).join('; ');
  return nl ? `Andere methoden zijn nu niet beschikbaar: ${lijst}.` : `Інші способи зараз недоступні: ${lijst}.`;
}

function veiligeClientFoto(waarde: unknown): string {
  const ruw = String(waarde || '').trim();
  if (/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(ruw) && ruw.length <= 340000) return ruw;
  if (/^data:image\/svg\+xml;utf8,/i.test(ruw) && ruw.length <= 64000) return ruw;
  try {
    const u = new URL(ruw);
    const host = u.hostname.toLowerCase();
    if (u.protocol === 'https:' && !u.username && !u.password && (host === 'lh3.googleusercontent.com' || host.endsWith('.googleusercontent.com'))) {
      u.hash = '';
      return u.toString();
    }
  } catch { /* negeren */ }
  return '';
}

function lokaalAccountFallback(): { email: string; naam: string; foto: string } {
  let email = '', naam = '', foto = '';
  try {
    const w = window as unknown as { __TSV_PRESENTATION__?: { avatarUrl?: unknown; persoon?: { avatar?: unknown }; domainEntry?: { model?: { user?: { email?: unknown; name?: unknown; picture?: unknown } } } } };
    const p = w.__TSV_PRESENTATION__;
    const u = p?.domainEntry?.model?.user;
    if (u?.email) email = String(u.email).trim();
    if (u?.name) naam = String(u.name).trim();
    foto = veiligeClientFoto(u?.picture) || veiligeClientFoto(p?.avatarUrl) || veiligeClientFoto(p?.persoon?.avatar);
    if (!email || !foto) {
      const raw = sessionStorage.getItem('tsv-domain-view-cache-v1') || localStorage.getItem('tsv-domain-view-cache-v1') || '';
      if (raw) {
        const entries = Object.values((JSON.parse(raw)?.entries || {}) as Record<string, { model?: { user?: { email?: unknown; name?: unknown; picture?: unknown } } }>);
        for (const e of entries) {
          const eu = e?.model?.user;
          if (!email && eu?.email) email = String(eu.email).trim();
          if (!naam && eu?.name) naam = String(eu.name).trim();
          if (!foto && eu?.picture) foto = veiligeClientFoto(eu.picture);
          if (email && foto) break;
        }
      }
    }
  } catch { /* negeren */ }
  return { email, naam, foto };
}

function Venster({ opties, klaar }: { opties: BevestigOpties; klaar: (u: StapOpUitkomst) => void }) {
  const lang = useLang();
  const t = (k: keyof typeof T) => T[k][lang === 'nl' ? 1 : 0];
  const [info, setInfo] = useState<Info | null>(null);
  const [lokaalAccount] = useState(lokaalAccountFallback);
  const [weergave, setWeergave] = useState<StapOpMethode | null>(null);
  const [code, setCode] = useState('');
  const [onthoud, setOnthoud] = useState(false);
  const [bezig, setBezig] = useState('');
  const [pkStaat, setPkStaat] = useState<'idle' | 'busy' | 'success' | 'fout'>('idle');
  const [pkStap, setPkStap] = useState(1);
  const [annuleerBevestig, setAnnuleerBevestig] = useState(false);
  const annuleerTimer = useRef<number | null>(null);
  const [emailUitgeklapt, setEmailUitgeklapt] = useState(false);
  const [actieInfoOpen, setActieInfoOpen] = useState(false);
  const [methodeInfoOpen, setMethodeInfoOpen] = useState(false);
  // Terug van Google maar nog niet bevestigd: meteen de reden tonen (geen stille lus).
  const [fout, setFout] = useState(() => { const r = neemTerugMelding(); return r ? foutTekst(paginaTaal(), r) : ''; });
  const eersteWeergave = useRef(true);
  const invoer = useRef<HTMLInputElement | null>(null);
  const pauze = useAftelPauze();
  const pauzeTekst = pauze.actief || pauze.zojuistVrij
    ? aanmeldPauzeBericht(Math.max(1, pauze.resterend), lang, 'bevestig', pauze.limiet)
    : null;
  // Sterk (§13.10): Google valt weg zodra de gebruiker iets sterkers heeft (de server weigert het anders toch).
  const basisToegestaan = opties.toegestaan?.length ? opties.toegestaan : ALLE;
  const toegestaan = opties.sterk ? basisToegestaan.filter((m) => m !== 'google') : basisToegestaan;

  useEffect(() => {
    let weg = false;
    (async () => {
      let i: Info;
      try { i = ((await opties.post('/api/owner/access/stap-op/methoden', { service: opties.service, tabContext: opties.tabContext, actie: opties.actie || 'onbekend', sterk: !!opties.sterk })) as { data: Info }).data; }
      catch { i = { email: '', naam: '', foto: '', methoden: { passkey: false, totp: false, herstelcode: false, google: true }, maxAgeSeconds: 300, onthoudMag: false, onthoudUren: 0 }; }
      if (weg) return;
      setInfo(i);
      setWeergave(primaireMethode(beschikbareMethoden(i.methoden, toegestaan, kanPasskey())));
    })();
    return () => { weg = true; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setCode(''); if (eersteWeergave.current) { if (weergave) eersteWeergave.current = false; } else setFout(''); if (weergave === 'totp' || weergave === 'herstelcode') window.setTimeout(() => invoer.current?.focus(), 30); }, [weergave]);

  const beschikbaar = info ? beschikbareMethoden(info.methoden, toegestaan, kanPasskey()) : [];
  const alleenGoogle = beschikbaar.length === 1 && beschikbaar[0] === 'google';
  // Mag deze actie onthouden worden? De server beslist (NOOIT_ONTHOUDEN in backend/stap-op.ts); «sterk» nooit. Kan het niet,
  // dan is er geen vinkje maar een eerlijke regel waarom — nooit een stil uitgeschakeld vinkje.
  // SEC-002 interface-07: ook niet als het verzoek niet uit een klik van de mens in dit tabblad kwam (stap-op.ts directGebaar).
  const nietDirect = opties.onthoudAanbieden === false;
  const onthoudMag = !opties.sterk && !!info?.onthoudMag && weergave !== 'codewoord' && !nietDirect;
  const wat = beschrijfStapOp(opties.actie, opties.pad, opties.verzoek);
  const meldOnthoudMislukt = () => {
    void import('../canoniek-meldingen').then(({ emitCanonicalNotice }) => emitCanonicalNotice({
      text: t('onthoudMislukt'), kind: 'warning', source: 'stap-op', dedupeSeconds: 30,
    })).catch(() => undefined);
  };
  const onthoudAan = onthoud && onthoudMag;

  const metPasskey = async () => {
    if (pauze.actief) return;
    setBezig('passkey'); setFout(''); setPkStaat('busy'); setPkStap(1);
    const stapTimer = window.setTimeout(() => setPkStap(2), 900);
    const f = await passkeyStapOpCode(opties.service, opties.tabContext, opties.post, opties.actie, onthoudAan);
    window.clearTimeout(stapTimer);
    if (!f || f === 'ONTHOUD_NIET_OPGESLAGEN') {
      pauze.wis();
      setPkStaat('success');
      // Kort tonen dat het gelukt is; daarna sluit het venster vanzelf.
      await new Promise<void>((r) => window.setTimeout(r, 600));
      setBezig('');
      klaar({ ok: true, methode: 'passkey' });
      if (f) meldOnthoudMislukt();
      return;
    }
    setBezig('');
    if (f === 'RATE_LIMITED') { setPkStaat('idle'); pauze.startPauze(60); }
    else { setPkStaat('fout'); setFout(foutTekst(lang, f)); }
  };
  const annuleerKlik = () => {
    if (!annuleerBevestig) {
      setAnnuleerBevestig(true);
      if (annuleerTimer.current) window.clearTimeout(annuleerTimer.current);
      annuleerTimer.current = window.setTimeout(() => setAnnuleerBevestig(false), 3000);
      return;
    }
    if (annuleerTimer.current) window.clearTimeout(annuleerTimer.current);
    klaar({ ok: false, reden: 'geannuleerd' });
  };
  useEffect(() => () => { if (annuleerTimer.current) window.clearTimeout(annuleerTimer.current); }, []);
  const metCode = async (methode: 'totp' | 'herstelcode') => {
    if (pauze.actief) return;
    const c = methode === 'totp' ? code.replace(/\D/g, '') : code.replace(/[\s-]/g, '').toUpperCase();
    if (methode === 'totp' ? c.length !== 6 : c.length < 8) return;
    if (opties.codeTerug) { klaar({ ok: true, methode, code: c }); return; }
    setBezig(methode); setFout('');
    try {
      const antwoord = (await opties.post('/api/owner/access/stap-op', { service: opties.service, tabContext: opties.tabContext, code: c, actie: opties.actie || 'onbekend', ...(onthoudAan ? { onthoud: true } : {}), ...(methode === 'herstelcode' ? { methode: 'herstelcode' } : {}) })) as { data?: { onthouden?: boolean } };
      pauze.wis();
      klaar({ ok: true, methode });
      if (onthoudAan && antwoord?.data?.onthouden !== true) meldOnthoudMislukt();
    } catch (e) {
      const p = pauze.vangPauze(e);
      if (!p.isPauze) setFout(foutTekst(lang, foutVan(e)));
      setCode('');
      invoer.current?.focus();
    }
    finally { setBezig(''); }
  };
  const metGoogle = async () => {
    if (pauze.actief) return;
    setBezig('google'); setFout('');
    bewaarHervat(opties.hervat || null);
    // De keuze «запам'ятати» overleeft de omleiding in sessionStorage; na terugkeer stuurt client.ts hem naar de server.
    // (`remember` van startPrimaryRedirectLogin is iets anders: dat is het onthouden van de AANMELDING, niet van de bevestiging.)
    if (onthoudAan) bewaarOnthoudKeuze({ service: opties.service, tabContext: opties.tabContext, actie: opties.actie });
    try {
      const { startPrimaryRedirectLogin } = await import('../aanmeld-omleiding');
      await startPrimaryRedirectLogin({ service: opties.service as never, tabContext: opties.tabContext, sourceOrigin: location.origin, locale: lang, intent: 'step-up' });
      // De pagina navigeert naar Google; het venster blijft «Перехід до Google…» tonen.
    } catch (e) {
      try { sessionStorage.removeItem('mijn-ruimte-bevestig-hervat'); } catch { /* negeren */ }
      setBezig('');
      const p = pauze.vangPauze(e);
      if (!p.isPauze) setFout(foutTekst(lang, foutVan(e)));
    }
  };

  const metCodewoord = async () => {
    if (pauze.actief) return;
    const w = code.trim();
    if (w.length < 4) return;
    setBezig('codewoord'); setFout('');
    try {
      await opties.post('/api/owner/access/stap-op/codewoord', { service: opties.service, tabContext: opties.tabContext, woord: w, actie: opties.actie || 'onbekend' });
      pauze.wis();
      klaar({ ok: true, methode: 'codewoord' });
    } catch (e) {
      const p = pauze.vangPauze(e);
      if (!p.isPauze) setFout(foutTekst(lang, foutVan(e)));
      setCode('');
    }
    finally { setBezig(''); }
  };

  const ALT: Record<StapOpMethode, [keyof typeof T, typeof Fingerprint]> = { passkey: ['altPasskey', Fingerprint], totp: ['altTotp', KeyRound], herstelcode: ['altHerstel', LifeBuoy], codewoord: ['altCodewoord', KeyRound], google: ['altGoogle', LogIn], apparaat: ['altApparaat', Smartphone], telegram: ['altTelegram', Send] };
  // APPARAAT-001: na een bevestiging via een kanaal is de step-up al door de server vastgelegd (poort); «onthouden» gaat dan apart.
  const kanaalKlaar = (m: 'apparaat' | 'telegram') => {
    klaar({ ok: true, methode: m });
    if (onthoudAan) void opties.post('/api/owner/access/stap-op/onthouden', { service: opties.service, tabContext: opties.tabContext, actie: opties.actie || 'onbekend' })
      .then((a) => { if ((a as { data?: { onthouden?: boolean } })?.data?.onthouden !== true) meldOnthoudMislukt(); }).catch(() => meldOnthoudMislukt());
  };
  const alternatieven = beschikbaar.filter((m) => m !== weergave);
  const onthoudLabel = ruimtesV2Nu() ? WOORDEN.onthoud[lang === 'nl' ? 'nl' : 'uk'].replace('{u}', String(info?.onthoudUren || 12)) : lang === 'nl' ? 'Onthoud deze browser (niet opnieuw vragen tot uitloggen)' : 'Запам’ятати цей браузер (не питати знову до виходу)';
  const cat = categorieVoorActie(opties.actie, opties.pad, lang === 'nl' ? wat.nl : wat.uk);
  const CatIcoon = CAT_ICOON[cat.id];
  const kortFocusTitel = KORT_FOCUS_TITEL[cat.id][lang === 'nl' ? 1 : 0];
  const accountEmail = (info?.email || lokaalAccount.email).trim();
  const accountNaam = (info?.naam || lokaalAccount.naam).trim();
  const accountFoto = (info?.foto || lokaalAccount.foto).trim();
  const heeftAparteNaam = Boolean(accountNaam && accountNaam.toLowerCase() !== accountEmail.toLowerCase());

  // Kritiek venster in de gezamenlijke laag: altijd boven elk ander venster (ook boven het venster dat erom vroeg).
  return <VensterLaag id='bevestig-toegang' titel={t('titel')} prioriteit='kritiek' breedte={400} onSluit={() => klaar({ ok: false, reden: 'geannuleerd' })} sluitenUit={!!bezig} labelledBy='bevestig-toegang-titel' lang={lang} className='bevestig-toegang-venster'>
    <div className='bevestig-toegang' data-categorie={cat.id}>
      <div className='bevestig-toegang-kop'>
        <div className='bevestig-toegang-kop-titel'>
          <ShieldCheck className='bevestig-toegang-logo' />
          <h2 id='bevestig-toegang-titel'>{t('titel')}</h2>
        </div>
        {accountEmail && <div className='bevestig-toegang-wie' data-bevestigend-account='1' data-email-open={emailUitgeklapt || !heeftAparteNaam ? '1' : '0'}>
          {accountFoto
            ? <img className='bevestig-toegang-foto' src={accountFoto} alt='' referrerPolicy='no-referrer' />
            : <span className='bevestig-toegang-initiaal' aria-hidden='true'>{(accountNaam || accountEmail).slice(0, 1).toUpperCase()}</span>}
          <div className='bevestig-toegang-account'>
            <span className='bevestig-toegang-wie-label'><ShieldCheck className='bevestig-toegang-logo' aria-hidden='true' /><span>{t('ingelogd')} · {t('bevestigendAccount')}</span></span>
            {heeftAparteNaam ? (
              <button
                type='button'
                className='bevestig-toegang-naam-knop'
                aria-expanded={emailUitgeklapt}
                aria-label={t('emailTonenKnop')}
                data-account-naam-knop='1'
                onClick={() => setEmailUitgeklapt((v) => !v)}
              >
                <span className='bevestig-toegang-naam'>{accountNaam}</span>
                <ChevronDown className='bevestig-toegang-naam-pijl' aria-hidden='true' />
              </button>
            ) : null}
            <strong className='bevestig-toegang-email' hidden={heeftAparteNaam && !emailUitgeklapt}>{accountEmail}</strong>
          </div>
        </div>}
      </div>

      <div className='bevestig-toegang-wat' data-stap-op-wat={wat.bekend ? 'bekend' : 'onbekend'} data-sterk={opties.sterk ? '1' : undefined} data-categorie={cat.id} data-actie-info-open={actieInfoOpen || !wat.bekend ? '1' : '0'} style={{ ['--cat-kleur' as string]: cat.kleur }} role='note'>
        <div className='bevestig-toegang-cat-kop'>
          <span className='bevestig-toegang-cat-icoon is-groot' aria-hidden='true'><CatIcoon /></span>
          <div className='bevestig-toegang-cat-body'>
            <div className='bevestig-toegang-cat-meta'>
              <span className='bevestig-toegang-cat-badge'>{lang === 'nl' ? cat.badgeNl : cat.badgeUk}</span>
              <strong className='bevestig-toegang-focus-titel' data-focus-titel='1'>{kortFocusTitel}</strong>
            </div>
            <p className={!wat.bekend ? 'bevestig-toegang-fout' : 'bevestig-toegang-uitleg bevestig-toegang-wat-regel'}><strong>{!wat.bekend ? '⚠ ' : ''}{t('watKop')}:</strong> {lang === 'nl' ? wat.nl : wat.uk}</p>
          </div>
          <button
            type='button'
            className='bevestig-toegang-info-pil'
            aria-expanded={actieInfoOpen || !wat.bekend}
            aria-label={t('actieInfoKnop')}
            title={t('actieInfoKnop')}
            data-info-knop='actie'
            onClick={() => setActieInfoOpen((v) => !v)}
          >
            <Info aria-hidden='true' />
            <span>i</span>
          </button>
        </div>
        <div className='bevestig-toegang-onderwerpen' data-stap-op-onderwerpen='1' hidden={!actieInfoOpen && wat.bekend}>
          <div className='bevestig-toegang-onderwerp' data-onderwerp='gevolg'>
            <span className='bevestig-toegang-onderwerp-icoon' aria-hidden='true'><ArrowRight /></span>
            <p className='bevestig-toegang-uitleg'><strong>{t('gevolgKop')}:</strong> {lang === 'nl' ? wat.gevolgNl : wat.gevolgUk}</p>
          </div>
          <div className='bevestig-toegang-onderwerp' data-onderwerp='kroniek'>
            <span className='bevestig-toegang-onderwerp-icoon' aria-hidden='true'><Bell /></span>
            <p className='bevestig-toegang-uitleg bevestig-toegang-kroniek-tekst'><span className='bevestig-toegang-kroniek-pil' data-stap-op-kroniek='1'>{t('kroniekPil')}</span> <strong>{t('kroniekKop')}:</strong> {t('kroniekTekst')}</p>
          </div>
        </div>
        {wat.technisch && <details className='bevestig-toegang-details' data-stap-op-technisch=''>
          <summary>{t('details')}</summary>
          <p>{t('technischAdres')}: <code translate='no'>{wat.technisch}</code></p>
        </details>}
      </div>

      <div className='bevestig-toegang-kaart' data-methode-info-open={methodeInfoOpen ? '1' : '0'} {...geenAi}>
        {!info && <p className='bevestig-toegang-uitleg'>{t('laden')}</p>}
        {info && !weergave && <p className='bevestig-toegang-fout' role='alert'>{t('geenMethode')}</p>}

        {info && weergave && weergave !== 'passkey' && weergave !== 'google' && <div className='bevestig-toegang-methode-kop'>
          <span className='bevestig-toegang-methode-label'>
            {weergave === 'totp' ? t('totpLabel') : weergave === 'herstelcode' ? t('herstelLabel') : weergave === 'telegram' ? t('altTelegram') : weergave === 'apparaat' ? t('altApparaat') : t('codewoordLabel')}
          </span>
          <span className='bevestig-toegang-kop-acties'>
            {alternatieven.length === 0 && (
              <a
                href='https://id.tarasevych.com/aanmeldmethoden'
                className='bevestig-toegang-info-pil bevestig-toegang-instellingen-pil'
                aria-label={t('instellingenKnop')}
                title={t('instellingenKnop')}
                data-bevestig-instellingen-knop='1'
                onClick={() => { try { bewaarTabOverdracht(opties.tabContext); } catch { /* ігноруємо */ } }}
              >
                <Settings aria-hidden='true' />
                <span>⚙</span>
              </a>
            )}
            <button
              type='button'
              className='bevestig-toegang-info-pil'
              aria-expanded={methodeInfoOpen}
              aria-label={t('methodeInfoKnop')}
              title={t('methodeInfoKnop')}
              data-info-knop='methode'
              onClick={() => setMethodeInfoOpen((v) => !v)}
            >
              <Info aria-hidden='true' />
              <span>i</span>
            </button>
          </span>
        </div>}

        {weergave === 'passkey' && <div className='bevestig-toegang-primair-rij' data-primair-rij='1'>
          <span className={`bt-ring ${pkStaat === 'busy' ? 'bt-ring-run' : pkStaat === 'success' ? 'bt-ring-success' : pkStaat === 'fout' ? 'bt-ring-error' : ''}`} style={{ borderRadius: 10, flex: '1 1 auto' }}><span className='bt-ring-inner' style={{ display: 'flex' }}>
            <button type='button' className='bevestig-toegang-primair' data-methode='passkey' data-pk-staat={pkStaat} style={{ width: '100%' }} autoFocus disabled={!!bezig || pauze.actief} onClick={() => void metPasskey()}>
              {pkStaat === 'busy' ? <LoaderCircle className='bt-spin-icon' aria-hidden='true' /> : pkStaat === 'success' ? <Check aria-hidden='true' /> : <Fingerprint aria-hidden='true' />}
              <span aria-live='polite'>{pkStaat === 'busy' ? t(pkStap === 1 ? 'passkeyBusy1' : 'passkeyBusy2') : pkStaat === 'success' ? t('passkeySuccess') : pkStaat === 'fout' ? t('passkeyRetry') : pauze.actief && pauzeTekst ? pauzeTekst.knop : t('passkeyKnop')}</span>
            </button></span></span>
          {alternatieven.length === 0 && (
            <a
              href='https://id.tarasevych.com/aanmeldmethoden'
              className='bevestig-toegang-info-pil bevestig-toegang-instellingen-pil'
              aria-label={t('instellingenKnop')}
              title={t('instellingenKnop')}
              data-bevestig-instellingen-knop='1'
              onClick={() => { try { bewaarTabOverdracht(opties.tabContext); } catch { /* ігноруємо */ } }}
            >
              <Settings aria-hidden='true' />
              <span>⚙</span>
            </a>
          )}
          <button
            type='button'
            className='bevestig-toegang-info-pil'
            aria-expanded={methodeInfoOpen}
            aria-label={t('methodeInfoKnop')}
            title={t('methodeInfoKnop')}
            data-info-knop='methode'
            onClick={() => setMethodeInfoOpen((v) => !v)}
          >
            <Info aria-hidden='true' />
            <span>i</span>
          </button>
        </div>}

        {(weergave === 'totp' || weergave === 'herstelcode') && <form onSubmit={(e) => { e.preventDefault(); void metCode(weergave); }}>
          <label htmlFor='bevestig-toegang-code' className='bevestig-toegang-sr'>{weergave === 'totp' ? t('totpLabel') : t('herstelLabel')}</label>
          {weergave === 'totp'
            ? <input id='bevestig-toegang-code' ref={invoer} autoFocus inputMode='numeric' autoComplete='one-time-code' pattern='[0-9 ]*' maxLength={7} placeholder='123456' value={code}
              onChange={(e) => { const v = e.target.value.replace(/[^\d ]/g, ''); setCode(v); if (v.replace(/\D/g, '').length === 6 && !bezig && !pauze.actief) window.setTimeout(() => (e.target.form as HTMLFormElement | null)?.requestSubmit(), 0); }} />
            : <input id='bevestig-toegang-code' ref={invoer} autoFocus autoComplete='off' autoCapitalize='characters' spellCheck={false} maxLength={20} placeholder='XXXX-XXXX-XXXX' value={code} onChange={(e) => setCode(e.target.value)} />}
          <p className='bevestig-toegang-uitleg' hidden={!methodeInfoOpen}>{weergave === 'totp' ? t('totpUitleg') : t('herstelUitleg')}</p>
          <button type='submit' className='bevestig-toegang-primair' data-methode={weergave} disabled={!!bezig || pauze.actief || (weergave === 'totp' ? code.replace(/\D/g, '').length !== 6 : code.replace(/[\s-]/g, '').length < 8)}><KeyRound />{pauze.actief && pauzeTekst ? pauzeTekst.knop : t('bevestigen')}</button>
        </form>}

        {weergave === 'google' && <>
          {alleenGoogle && <p className='bevestig-toegang-uitleg' hidden={!methodeInfoOpen}>{t('alleenGoogle')}</p>}
          <div className='bevestig-toegang-primair-rij' data-primair-rij='1'>
            <button type='button' className='bevestig-toegang-primair' data-methode='google' autoFocus disabled={!!bezig || pauze.actief} onClick={() => void metGoogle()}><MethodeIcoon methode='google' maat={18} />{bezig === 'google' ? t('doorsturen') : pauze.actief && pauzeTekst ? pauzeTekst.knop : t('googleKnop')}</button>
            {alternatieven.length === 0 && (
              <a
                href='https://id.tarasevych.com/aanmeldmethoden'
                className='bevestig-toegang-info-pil bevestig-toegang-instellingen-pil'
                aria-label={t('instellingenKnop')}
                title={t('instellingenKnop')}
                data-bevestig-instellingen-knop='1'
                onClick={() => { try { bewaarTabOverdracht(opties.tabContext); } catch { /* ігноруємо */ } }}
              >
                <Settings aria-hidden='true' />
                <span>⚙</span>
              </a>
            )}
            <button
              type='button'
              className='bevestig-toegang-info-pil'
              aria-expanded={methodeInfoOpen}
              aria-label={t('methodeInfoKnop')}
              title={t('methodeInfoKnop')}
              data-info-knop='methode'
              onClick={() => setMethodeInfoOpen((v) => !v)}
            >
              <Info aria-hidden='true' />
              <span>i</span>
            </button>
          </div>
          <p className='bevestig-toegang-uitleg' hidden={!methodeInfoOpen} data-google-hervat={opties.hervat?.actie ? 'automatisch' : 'herhalen'}>{opties.hervat?.actie ? t('googleUitleg') : t('googleUitlegHerhalen')}</p>
        </>}

        {(weergave === 'apparaat' || weergave === 'telegram') && <Suspense fallback={<p className='bevestig-toegang-uitleg'>{t('laden')}</p>}>
          <StapOpKanaal kanaal={weergave} ctx={{ service: opties.service, tabContext: opties.tabContext }} lang={lang} matrixActie='stap-op' label={opties.actie} gevoelig={!!opties.sterk} naPoort apparaten={info?.kanalen?.apparaten} onKlaar={kanaalKlaar} />
        </Suspense>}

        {weergave === 'codewoord' && <form onSubmit={(e) => { e.preventDefault(); void metCodewoord(); }}>
          <label htmlFor='bevestig-toegang-codewoord' className='bevestig-toegang-sr'>{t('codewoordLabel')}</label>
          <GeheimInvoer lang={lang} id='bevestig-toegang-codewoord' value={code} onChange={setCode} autoFocus />
          <p className='bevestig-toegang-uitleg' hidden={!methodeInfoOpen}>{t('codewoordUitleg')}</p>
          <button type='submit' className='bevestig-toegang-primair' data-methode='codewoord' disabled={!!bezig || pauze.actief || code.trim().length < 4}><KeyRound />{pauze.actief && pauzeTekst ? pauzeTekst.knop : t('bevestigen')}</button>
        </form>}

        {pauzeTekst && <p className={pauze.actief ? 'bevestig-toegang-fout' : 'bevestig-toegang-uitleg'} role='status' aria-live='polite'>{pauze.actief ? `${pauzeTekst.kop}. ${pauzeTekst.uitleg}` : pauzeTekst.vrij}</p>}
        {fout && !pauze.actief && <p className='bevestig-toegang-fout' role='alert'>{fout}</p>}

        {info && weergave && onthoudMag && <>
          <label className='bevestig-toegang-onthoud' data-onthoud='kan'>
            <input type='checkbox' checked={onthoud} disabled={!!bezig} onClick={(e) => { if (!doorMens(e)) e.preventDefault(); }} onChange={(e) => setOnthoud(e.target.checked)} />
            <span>{onthoudLabel}</span>
          </label>
          <p className='bevestig-toegang-uitleg' hidden={!methodeInfoOpen} data-onthoud-uitleg='1'>{t('onthoudUitleg').replace('{u}', String(info.onthoudUren || 12))}</p>
        </>}

        {info && <div className='bevestig-toegang-info-overzicht' data-info-overzicht='methode' hidden={!methodeInfoOpen}>
          {weergave === 'passkey' && <p className='bevestig-toegang-uitleg'>{t('passkeyUitleg')}</p>}
          {opties.sterk && <p className='bevestig-toegang-uitleg' data-sterk='1'>{t(info.telegramSterk ? 'sterkTelegram' : 'sterk')}</p>}
          {weergave && !onthoudMag && (
            <details className='bevestig-toegang-extra' open>
              <summary><span className='bevestig-toegang-extra-kop'><Lock aria-hidden='true' /><span>{lang === 'nl' ? 'Waarom kan deze actie niet onthouden worden?' : 'Чому цю дію не можна запам’ятати?'}</span></span></summary>
              <p className='bevestig-toegang-uitleg' data-onthoud='nooit'>{nietDirect && info.onthoudMag && !opties.sterk ? t('onthoudNietDirect') : weergave === 'codewoord' && info.onthoudMag ? t('onthoudCodewoord') : t('onthoudNooit')}</p>
            </details>
          )}
          <details className='bevestig-toegang-extra bevestig-toegang-voet-tip' open>
            <summary><span className='bevestig-toegang-extra-kop'><Clock aria-hidden='true' /><span>{lang === 'nl' ? 'Tip over geldigheid (5 min)' : 'Порада про дію підтвердження (5 хв)'}</span></span></summary>
            <p className='bevestig-toegang-tip'>{t('tip')}</p>
          </details>
        </div>}
      </div>

      {info && (alternatieven.length > 0 ? (
        <details className='bevestig-toegang-alt bevestig-toegang-alt-vouw' data-alt-ingeklapt='1'>
          <summary>{t('problemen')}</summary>
          <ul>
            {alternatieven.map((m) => {
              const [k] = ALT[m];
              return (
                <li key={m}>
                  <button type='button' className='bevestig-toegang-alt-pil' data-methode={m} disabled={!!bezig} onClick={() => setWeergave(m)}>
                    <span className='bevestig-toegang-alt-icoon' data-methode={m} aria-hidden='true'>
                      <MethodeIcoon methode={m} maat={15} />
                    </span>
                    <span>{t(k)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </details>
      ) : (
        <div className='bevestig-toegang-alt' data-geen-alternatieven='1'>
          <h3>{t('geenAltKop')}</h3>
          <p className='bevestig-toegang-uitleg'>{geenAlternatievenUitleg(lang, info, opties, toegestaan)}</p>
          {/* SITE-001 (пункт 16): діалог відкривається на будь-якій службі (mcp, api, …), тому адреса абсолютна — відносна вела на 404. nl: absoluut adres. */}
          <p className='bevestig-toegang-uitleg'>
            <a
              href='https://id.tarasevych.com/aanmeldmethoden'
              className='bevestig-toegang-instellingen-link'
              data-bevestig-instellingen-link='1'
              onClick={() => { try { bewaarTabOverdracht(opties.tabContext); } catch { /* ігноруємо */ } }}
            >
              <Settings aria-hidden='true' />
              <span>{t('naarMethoden')}</span>
            </a>
          </p>
        </div>
      ))}

      <div className='bevestig-toegang-voet'>
        <button type='button' className='bevestig-toegang-annuleer is-gevaar' data-actie='annuleer' data-bevestig={annuleerBevestig ? '1' : undefined} disabled={!!bezig} onClick={annuleerKlik}><X aria-hidden='true' /><span>{annuleerBevestig ? t('annulerenBevestig') : t('annuleren')}</span></button>
      </div>
    </div>
  </VensterLaag>;
}

/** Renderfout in het venster: nooit een onzichtbaar, hangend verzoek — de aanroeper krijgt een fout die de pagina toont. */
class Grens extends Component<{ klaar: (u: StapOpUitkomst) => void; children: ReactNode }, { fout: boolean }> {
  state = { fout: false };
  static getDerivedStateFromError() { return { fout: true }; }
  componentDidCatch(err: unknown) { console.error('[stap-op] venster «Підтвердіть доступ»: renderfout', err); this.props.klaar({ ok: false, reden: 'VENSTER_FOUT' }); }
  render() { return this.state.fout ? null : this.props.children; }
}

// ------------------------------------------------------------------------------------------------ imperatief openen
let wortel: Root | null = null;
let rij: Promise<unknown> = Promise.resolve();
function wortelVan(): Root {
  if (wortel) return wortel;
  const el = document.createElement('div');
  el.id = 'bevestig-toegang-wortel';
  document.body.appendChild(el);
  wortel = createRoot(el);
  return wortel;
}
/** Eén venster tegelijk; volgende aanvragen wachten. Focus keert terug naar het element dat de actie startte. */
export function toonBevestigVenster(opties: BevestigOpties): Promise<StapOpUitkomst> {
  const volgende = rij.then(() => new Promise<StapOpUitkomst>((resolve) => {
    const terug = document.activeElement as HTMLElement | null;
    const r = wortelVan();
    let klaarGezet = false;
    const klaar = (u: StapOpUitkomst) => { if (klaarGezet) return; klaarGezet = true; r.render(null); document.body.classList.remove('bevestig-toegang-open'); try { terug?.focus?.(); } catch { /* negeren */ } resolve(u); };
    document.body.classList.add('bevestig-toegang-open');
    r.render(<Grens key={Date.now()} klaar={klaar}><Venster opties={opties} klaar={klaar} /></Grens>);
  }));
  rij = volgende.catch(() => undefined);
  return volgende;
}

/** Korte melding na terugkeer van Google zonder bekende actie: «Доступ підтверджено — повторіть дію». */
export function toonHervatMelding(fout = '') {
  const lang = paginaTaal();
  const el = document.createElement('div');
  el.className = 'bevestig-toegang-melding';
  el.setAttribute('role', 'status');
  if (fout) el.dataset.fout = '1';
  el.textContent = fout ? foutTekst(lang, fout) : lang === 'nl' ? 'Toegang bevestigd. Voer de actie nu opnieuw uit (5 minuten geldig).' : 'Доступ підтверджено. Тепер повторіть дію (діє 5 хвилин).';
  document.body.appendChild(el);
  window.setTimeout(() => el.remove(), 8000);
}
