// IDENTITEIT-015 (крок «aanmelden»): кнопки входу БЕЗ Google на сторінці входу — ключ доступу, пароль, Microsoft/Discord/Apple.
// Aanmeldknoppen zonder Google: toegangssleutel, wachtwoord, Microsoft/Discord/Apple.
// Показуються лише способи, які сервер назвав робочими (GET /api/aanmelden/telegram/config → methoden; прапорці aanmelden-*).
// Кожен шлях: start → (браузер / провайдер / форма) → voltooien; сеанс видає той самий механізм, що й для Google.
// Повторне натискання під час роботи нічого не надсилає вдруге; перерваний вхід (закрите вікно ключа) — чесний текст і «Спробувати ще».
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { ArrowRight, Fingerprint, KeyRound, LogIn, MapPin } from 'lucide-react';
import { cleanRedirectReturnTo } from '../aanmeld-omleiding';
import { broadcastCanonicalAuthChange } from '../canoniek-gebeurtenissen';
import { sessieDienst } from '../canoniek-navigatie';
import { rememberViewAccountEverywhere } from '../domein-weergave-cache';
import { clearCachedAvatar, rememberAvatarUrl, zetWeergaveAccount } from '../gedeelde-voorkeuren';
import GeheimInvoer from '../geheim/GeheimInvoer';
import { api } from '../platform/client';
import { foutCode, kanPasskey } from '../platform/webauthn';
import { kekUitPrf, omslagOpenen, passkeyAanmeldenMetPrf, type PrfAssertieOpties } from '../platform/sleutelkluis-client';
import { ecosystemTabContext, setEcosystemSessionLikely } from '../tab-context';
import { aanmeldWeigering } from '../weigeringen';
import { plaatsVoorStart, plaatsVragen } from './plaats';
import MethodeMerk from '../merk/MethodeMerk';
import EmailCodeInvoer from './EmailCodeInvoer';
import './aanmelden-zonder-google.css';

type Lang = 'uk' | 'nl';
const tr = (lang: Lang, uk: string, nl: string) => (lang === 'nl' ? nl : uk);
type Voltooid = { ok?: boolean; sessionCreated?: boolean; reasonCode?: string; returnTo?: string; user?: { id?: string; picture?: string | null } | null;
  /* KLUIS-AANMELDEN: omslagen van de gegevenssleutel voor deze passkey + eenmalig token (alleen dichte ruimtes) */
  kluis?: { token: string; omslagen: Array<{ ruimte: 'prive' | 'technisch'; envelop: string; aad: string }> } };
/**
 * KLUIS-AANMELDEN: dezelfde aanraking die aanmeldt, opent ook de gegevens. De PRF-uitkomst blijft in deze functie: de browser
 * opent de omslag en stuurt alleen de DEK (zoals bij elk ontgrendelen met een passkey). Lukt het niet (oude passkey zonder
 * aanmeldomslag, browser zonder PRF), dan gebeurt er niets bijzonders: de kaart «Ваші дані зараз зашифровані» neemt het over.
 */
async function kluisMeteenOpenen(prf: ArrayBuffer | null, k: Voltooid['kluis']): Promise<void> {
  if (!prf || !k?.token || !Array.isArray(k.omslagen)) return;
  const kek = await kekUitPrf(prf);
  for (const o of k.omslagen) {
    try {
      const dek = await omslagOpenen(kek, o.envelop, o.aad);
      await api.post('/api/aanmelden/kluis', { token: k.token, ruimte: o.ruimte, dek });
    } catch (e) { console.warn('[aanmelden] gegevens niet meteen ontsleuteld:', foutCode(e)); }
  }
}
import * as AanmeldReact from 'react';
import { GITHUB_AANMELD_BEREIKEN, type GithubAanmeldBereik } from '../../shared/profiel-slim-model';

export type ZonderGoogleId = 'passkey' | 'wachtwoord' | 'email_code' | 'github' | 'microsoft' | 'discord' | 'apple';
export const ZONDER_GOOGLE: readonly ZonderGoogleId[] = ['passkey', 'wachtwoord', 'email_code', 'github', 'microsoft', 'discord', 'apple'];

/** Дані запиту «почати вхід»; місце пристрою додається лише якщо браузер уже має дозвіл (TELEGRAM-004, без нового запитання). */
const ctx = async (lang: Lang, remember: boolean, intent: 'login' | 'replace-tab' = 'login') => {
  const tab = ecosystemTabContext();
  return { ...(await plaatsVoorStart()), service: sessieDienst(), tab, tabContext: tab, sourceOrigin: location.origin, returnTo: cleanRedirectReturnTo(), locale: lang, remember, intent };
};
/** Лише власні адреси *.tarasevych.com через https — інакше на головну. Alleen eigen adressen. */
const veiligTerug = (waarde: unknown): string => {
  if (typeof waarde !== 'string' || !waarde) return '/';
  try {
    const u = new URL(waarde, location.origin);
    if (u.protocol !== 'https:' || u.username || u.password) return '/';
    const h = u.hostname.toLowerCase();
    if (u.origin === location.origin || h === 'tarasevych.com' || h.endsWith('.tarasevych.com')) return u.toString();
  } catch { /* ongeldig */ }
  return '/';
};
/** Після сеансу — так само, як після входу через Telegram: обліковий запис у кеші вигляду, подія для інших вкладок, перехід. */
function naSessie(r: Voltooid) {
  if (r?.user?.id) {
    zetWeergaveAccount(rememberViewAccountEverywhere(r.user.id));
    if (r.user.picture) rememberAvatarUrl(r.user.picture); else clearCachedAvatar();
  }
  setEcosystemSessionLikely(true);
  broadcastCanonicalAuthChange();
  location.assign(veiligTerug(r?.returnTo));
}
const tekst = (lang: Lang, e: unknown): string => {
  const p = aanmeldWeigering(e);
  return p ? (lang === 'nl' ? p[1] : p[0]) : tr(lang, 'Вхід не вдався. Спробуйте ще раз або іншим способом.', 'Aanmelden is niet gelukt. Probeer opnieuw of op een andere manier.');
};
const alsFout = (code: string) => ({ message: code, response: { data: { error: code } } });

let laatsteTerugCode = '';
const plaatsNodig = (e: unknown) => /PLAATS_NODIG/.test(JSON.stringify((e as { response?: unknown; message?: unknown })?.response ?? '') + String((e as { message?: unknown })?.message ?? ''));

/** TELEGRAM-004: обліковий запис вимагає місце пристрою, а браузер його не надав. Кнопка викликає запит дозволу самого браузера;
 *  `daarna` — повторити той самий вхід одразу (ключ доступу, пароль); без нього людина натискає свій спосіб входу ще раз. */
export function PlaatsNodig({ lang, daarna }: { lang: Lang; daarna?: () => void }) {
  const [stand, setStand] = useState<'' | 'bezig' | 'gegeven' | 'geweigerd' | 'mislukt' | 'beleid'>('');
  const geef = async () => {
    try {
      const beleid = (document as Document & { permissionsPolicy?: { allowsFeature?: (naam: string) => boolean } }).permissionsPolicy;
      if (typeof beleid?.allowsFeature === 'function' && !beleid.allowsFeature('geolocation')) { setStand('beleid'); return; }
    } catch { /* oudere browser: de vraag hieronder beslist */ }
    setStand('bezig');
    const u = await plaatsVragen();
    if (typeof u !== 'object') { setStand(u); return; }
    setStand('gegeven');
    daarna?.();
  };
  return <div className='mr-sign-in-plaats' data-aanmeld-plaats={stand || 'nodig'}>
    {stand !== 'gegeven' && <button type='button' className='mr-sign-in-optie-actie' disabled={stand === 'bezig'} onClick={() => void geef()}
      title={tr(lang, 'Браузер запитає дозвіл на місце цього пристрою. Сайт отримає лише приблизну точку (близько 1 км) для цієї спроби входу. Без дозволу цей спосіб входу для вашого облікового запису не спрацює.', 'De browser vraagt toestemming voor de plaats van dit apparaat. De site krijgt alleen een punt bij benadering (ongeveer 1 km) voor deze aanmeldpoging. Zonder toestemming werkt deze aanmeldmethode voor uw account niet.')}>
      <MapPin aria-hidden='true' />{stand === 'bezig' ? tr(lang, 'Чекаємо на дозвіл браузера…', 'Wachten op de browser…') : daarna ? tr(lang, 'Надати місце й увійти', 'Plaats delen en aanmelden') : tr(lang, 'Надати місце пристрою', 'Plaats van het apparaat delen')}</button>}
    {stand === 'gegeven' && !daarna && <small className='mr-sign-in-hint' role='status'>{tr(lang, 'Місце надано. Тепер увійдіть ще раз тим самим способом.', 'De plaats is gedeeld. Meld u nu opnieuw aan op dezelfde manier.')}</small>}
    {stand === 'geweigerd' && <small className='mr-sign-in-hint' role='alert'>{tr(lang, 'Браузер не дав доступ до місця. Дозвольте його в налаштуваннях сайту (значок біля адреси, стан «Запитувати») і натисніть ще раз — або увійдіть способом, для якого ви не вмикали цю вимогу.', 'De browser gaf geen toegang tot de locatie. Zet die op «Vragen» in de site-instellingen (pictogram naast het adres) en klik opnieuw — of meld u aan met een methode waarvoor u deze eis niet aanzette.')}</small>}
    {stand === 'beleid' && <small className='mr-sign-in-hint' role='alert'>{tr(lang, 'Браузер не отримав запит: ця збережена сторінка заборонена просити місце. Оновіть сторінку (краще без старої копії) і натисніть ще раз.', 'De browser kreeg geen verzoek: deze bewaarde pagina mag geen plaats vragen. Vernieuw de pagina (liefst zonder de oude kopie) en klik opnieuw.')}</small>}
    {stand === 'mislukt' && <small className='mr-sign-in-hint' role='alert'>{tr(lang, 'Пристрій не зміг визначити місце. Спробуйте ще раз або увійдіть способом, для якого ви не вмикали цю вимогу.', 'Het apparaat kon de plaats niet bepalen. Probeer opnieuw of meld u aan met een methode waarvoor u deze eis niet aanzette.')}</small>}
  </div>;
}
/** Кнопка «Надати місце пристрою» під помилкою, з якою людину повернули на сторінку входу (Google, Microsoft, Discord, Apple). */
export function PlaatsNaTerugFout({ lang }: { lang: Lang }) { return laatsteTerugCode === 'PLAATS_NODIG' ? <PlaatsNodig lang={lang} /> : null; }

/** Помилка, з якою провайдер повернув людину на сторінку входу (?aanmeld_fout=…); параметр одразу прибирається з адреси. */
export function useTerugFout(lang: Lang): string {
  const [fout, setFout] = useState('');
  useEffect(() => {
    try {
      const u = new URL(location.href);
      const code = u.searchParams.get('aanmeld_fout');
      if (!code) return;
      u.searchParams.delete('aanmeld_fout');
      history.replaceState(history.state, '', u.pathname + u.search + u.hash);
      const schoon = code.replace(/[^A-Za-z_]/g, '').slice(0, 40);
      laatsteTerugCode = schoon;
      setFout(tekst(lang, alsFout(schoon)));
    } catch { /* zonder adresbalk */ }
  }, [lang]);
  return fout;
}

const KNOP: Record<Exclude<ZonderGoogleId, 'wachtwoord' | 'email_code'>, { uk: string; nl: string; merk: string; uitleg: [string, string] }> = {
  passkey: { uk: 'Увійти ключем доступу', nl: 'Aanmelden met toegangssleutel', merk: '', uitleg: ['Відбиток, обличчя, PIN або телефон, на якому збережено ключ. Google не потрібен.', 'Vingerafdruk, gezicht, pincode of de telefoon met de sleutel. Google is niet nodig.'] },
  github: { uk: 'Увійти через GitHub', nl: 'Aanmelden met GitHub', merk: 'github', uitleg: ['Вхід або швидка реєстрація через GitHub із вибором: лише профіль чи також доступ до сховищ коду.', 'Aanmelden of snel registreren met GitHub, met keuze tussen alleen profiel of ook codeopslag.'] },
  microsoft: { uk: 'Увійти через Microsoft', nl: 'Aanmelden met Microsoft', merk: 'microsoft', uitleg: ['Особистий, робочий або навчальний обліковий запис Microsoft.', 'Persoonlijk, werk- of schoolaccount van Microsoft.'] },
  discord: { uk: 'Увійти через Discord', nl: 'Aanmelden met Discord', merk: 'discord', uitleg: ['Лише якщо ви раніше прив’язали Discord у «Способах входу».', 'Alleen als u Discord eerder koppelde bij «Aanmeldmethoden».'] },
  apple: { uk: 'Увійти через Apple', nl: 'Aanmelden met Apple', merk: 'apple', uitleg: ['Швидкий вхід або створення профілю через Apple ID.', 'Snel aanmelden of profiel aanmaken met Apple ID.'] },
};

type ExternKeuzeStaat = {
  aanbieder: string;
  labelMasker: string;
  emailMasker?: string;
  profielen: Array<{ userId: string; label: string; naamMasker: string; emailMasker?: string; status: string }>;
  verwanten: Array<{ userId: string; labelMasker: string }>;
  kanNieuwProfiel: boolean;
};

/** Картка вибору після OAuth-входу, коли знайдено 0 або ≥2 прив’язаних профілів (жодного тихого злиття). */
export function ExternProfielKeuze({ lang }: { lang: Lang }) {
  const [keuzeId, setKeuzeId] = AanmeldReact.useState(() => {
    try { return new URLSearchParams(window.location.search).get('extern_keuze') || ''; } catch { return ''; }
  });
  const [staat, setStaat] = AanmeldReact.useState<ExternKeuzeStaat | null>(null);
  const [bezig, setBezig] = AanmeldReact.useState(false);
  const [foutTekst, setFoutTekst] = AanmeldReact.useState('');
  const [klaarBericht, setKlaarBericht] = AanmeldReact.useState('');

  const wisQuery = () => {
    try {
      const u = new URL(window.location.href);
      u.searchParams.delete('extern_keuze');
      window.history.replaceState({}, '', `${u.pathname}${u.search}${u.hash}`);
    } catch { /* опційно */ }
    setKeuzeId('');
  };

  AanmeldReact.useEffect(() => {
    if (!keuzeId) return;
    let actief = true;
    (async () => {
      try {
        const r = (await api.post('/api/aanmelden/extern/keuze', { id: keuzeId })).data as ExternKeuzeStaat & { ok?: boolean };
        if (actief && r?.ok) setStaat(r);
      } catch (e: unknown) {
        if (!actief) return;
        const msg = (e as { response?: { data?: { reasonCode?: string } } })?.response?.data?.reasonCode;
        setFoutTekst(msg === 'ANDERE_BROWSER'
          ? tr(lang, 'Завершіть вхід у тому самому вікні браузера, де ви його почали.', 'Rond het aanmelden af in hetzelfde browservenster waarin u bent begonnen.')
          : tr(lang, 'Термін вибору профілю минув. Спробуйте увійти ще раз.', 'De keuzesessie is verlopen. Probeer opnieuw aan te melden.'));
      }
    })();
    return () => { actief = false; };
  }, [keuzeId, lang]);

  if (!keuzeId) return null;

  const kies = async (actie: 'bestaand' | 'nieuw', doelUserId?: string) => {
    setBezig(true);
    setFoutTekst('');
    try {
      const r = (await api.post('/api/aanmelden/extern/voltooien', { id: keuzeId, actie, doelUserId })).data as {
        pendingApproval?: boolean;
        returnTo?: string;
      };
      if (r?.pendingApproval) {
        setKlaarBericht(tr(lang, 'Новий профіль створено й надіслано на підтвердження власнику простору.', 'Nieuw profiel aangemaakt en ter goedkeuring naar de eigenaar verzonden.'));
        wisQuery();
        return;
      }
      window.location.assign(r?.returnTo || '/');
    } catch (e: unknown) {
      const code = (e as { response?: { data?: { reasonCode?: string } } })?.response?.data?.reasonCode;
      setFoutTekst(code || tr(lang, 'Не вдалося завершити вхід.', 'Kon aanmelden niet voltooien.'));
    } finally {
      setBezig(false);
    }
  };

  return (
    <section className='mr-sign-in-extern-keuze' role='region' aria-label={tr(lang, 'Вибір профілю після входу', 'Profielkeuze na aanmelding')}>
      <p className='mr-sign-in-scope-titel'>
        {staat
          ? tr(lang, `Вхід через ${staat.aanbieder}: ${staat.labelMasker}`, `Aanmelden via ${staat.aanbieder}: ${staat.labelMasker}`)
          : tr(lang, 'Перевіряємо дані входу…', 'Aanmeldgegevens controleren…')}
      </p>
      {klaarBericht ? <p className='mr-sign-in-hint'>{klaarBericht}</p> : null}
      {foutTekst ? <p className='mr-sign-in-hint'>{foutTekst}</p> : null}
      {staat && !klaarBericht ? (
        <div className='mr-sign-in-scope-opties'>
          {staat.profielen.map((p) => (
            <button key={p.userId} type='button' className='mr-sign-in-scope-knop' disabled={bezig} onClick={() => void kies('bestaand', p.userId)}>
              <strong>{tr(lang, `Увійти у профіль: ${p.naamMasker}`, `Aanmelden op profiel: ${p.naamMasker}`)}</strong>
              <small>{p.emailMasker || p.label}</small>
            </button>
          ))}
          {staat.verwanten.length > 0 && staat.profielen.length === 0 ? (
            <p className='mr-sign-in-hint'>
              {tr(
                lang,
                `Знайдено схожий профіль (${staat.verwanten.map((v) => v.labelMasker).join(', ')}). Ми не об’єднуємо профілі автоматично — увійдіть у свій основний профіль, щоб прив’язати або об’єднати їх, або створіть окремий профіль нижче.`,
                `Overeenkomend profiel gevonden (${staat.verwanten.map((v) => v.labelMasker).join(', ')}). Profielen worden nooit stilzwijgend samengevoegd — meld aan op uw hoofdprofiel om te koppelen of maak hieronder een apart profiel.`,
              )}
            </p>
          ) : null}
          {staat.kanNieuwProfiel ? (
            <button type='button' className='mr-sign-in-optie-actie' disabled={bezig} onClick={() => void kies('nieuw')}>
              {tr(lang, 'Створити новий окремий профіль', 'Nieuw apart profiel aanmaken')}
            </button>
          ) : null}
        </div>
      ) : null}
      <button type='button' className='mr-sign-in-scope-annuleer' onClick={wisQuery}>
        {tr(lang, 'Закрити', 'Sluiten')}
      </button>
    </section>
  );
}

/** Одна кнопка входу без Google. `soort` — вигляд: «optie» (у списку «Інші способи входу») або головна кнопка. */
export default function AanmeldZonderGoogle({ id, lang, remember = true, hoofd = false, opHoofd = false, intent = 'login' }: { id: ZonderGoogleId; lang: Lang; remember?: boolean; hoofd?: boolean; opHoofd?: boolean; intent?: 'login' | 'replace-tab' }) {
  const [githubKeuzeOpen, setGithubKeuzeOpen] = AanmeldReact.useState(false);
  AanmeldReact.useEffect(() => {
    if (!githubKeuzeOpen) return;
    const onKey = (ev: KeyboardEvent) => { if (ev.key === 'Escape') setGithubKeuzeOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [githubKeuzeOpen]);
  const [bezig, setBezig] = useState(false);
  const [fout, setFout] = useState('');
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [wachtwoord, setWachtwoord] = useState('');
  const [code, setCode] = useState('');
  const loopt = useRef(false);
  const passkeyAbortRef = useRef<AbortController | null>(null);
  const [geenPlaats, setGeenPlaats] = useState(false); // TELEGRAM-004: сервер відмовив, бо обліковий запис вимагає місце пристрою
  const opnieuw = useRef<(() => void) | null>(null);
  useEffect(() => () => { passkeyAbortRef.current?.abort(); passkeyAbortRef.current = null; }, []);
  /* SITE-001 (пункт 17): помилку пов'язано з полями (aria-describedby), після відмови фокус повертається в поле пароля. */
  const foutId = `${useId()}-fout`;
  const wachtwoordId = `${foutId}-wachtwoord`;
  const klas = hoofd ? 'mr-sign-in-main-button mr-sign-in-zonder-google' : 'mr-sign-in-optie';

  const doe = async (werk: () => Promise<void>) => {
    if (loopt.current) return; // повторне натискання під час роботи — нічого
    loopt.current = true; setBezig(true); setFout(''); setGeenPlaats(false);
    try { await werk(); }
    catch (e) {
      setFout(tekst(lang, e)); setGeenPlaats(plaatsNodig(e));
      if (id === 'wachtwoord') window.setTimeout(() => { const v = document.getElementById(wachtwoordId) as HTMLInputElement | null; v?.focus(); v?.select(); }, 0);
    }
    finally { loopt.current = false; setBezig(false); }
  };

  const passkey = () => { opnieuw.current = () => void passkey(); return doe(async () => {
    if (!kanPasskey()) throw alsFout('NotAllowedError');
    const o = (await api.post('/api/aanmelden/passkey/opties', await ctx(lang, remember, intent))).data as { uitdagingId: string; publicKey: PrfAssertieOpties };
    const ctrl = new AbortController();
    passkeyAbortRef.current = ctrl;
    const timeoutMs = Math.min(Number(o.publicKey?.timeout) || 45000, 45000);
    const abortTimer = window.setTimeout(() => ctrl.abort(), timeoutMs + 2000);
    let raceTimer: number | undefined;
    let a;
    try {
      a = await Promise.race([
        passkeyAanmeldenMetPrf({ ...o.publicKey, timeout: timeoutMs }, ctrl.signal),
        new Promise<never>((_, reject) => {
          raceTimer = window.setTimeout(() => reject(alsFout('TimeoutError')), timeoutMs + 2500);
        }),
      ]);
    } catch (e) { throw alsFout(foutCode(e) || 'NotAllowedError'); }
    finally {
      window.clearTimeout(abortTimer);
      if (raceTimer !== undefined) window.clearTimeout(raceTimer);
      if (passkeyAbortRef.current === ctrl) passkeyAbortRef.current = null;
    }
    const { prf, prf2: _p2, ...assertie } = a;
    const r = (await api.post('/api/aanmelden/passkey/voltooien', { uitdagingId: o.uitdagingId, assertie })).data as Voltooid;
    if (r?.ok === false || r?.sessionCreated === false) throw alsFout(String(r?.reasonCode || 'AANMELDEN_MISLUKT'));
    await kluisMeteenOpenen(prf, r?.kluis).catch(() => undefined);
    naSessie(r);
  }); };
  const extern = (aanbieder: 'github' | 'microsoft' | 'discord' | 'apple', bereik?: GithubAanmeldBereik) => doe(async () => {
    const r = (await api.post('/api/aanmelden/extern/start', { ...(await ctx(lang, remember, intent)), id: aanbieder, ...(bereik ? { bereik } : {}) })).data as { url?: string };
    if (!r?.url) throw alsFout('METHODE_UIT');
    location.assign(r.url);
  });
  const wachtwoordInloggen = (ev?: FormEvent) => { ev?.preventDefault(); opnieuw.current = () => wachtwoordInloggen(); void doe(async () => {
    const s = (await api.post('/api/aanmelden/wachtwoord/start', await ctx(lang, remember, intent))).data as { pogingId: string };
    const r = (await api.post('/api/aanmelden/wachtwoord/voltooien', { pogingId: s.pogingId, email: email.trim(), password: wachtwoord, code: code.trim() })).data as Voltooid;
    if (r?.ok === false || r?.sessionCreated === false) throw alsFout(String(r?.reasonCode || 'AANMELDEN_MISLUKT'));
    setWachtwoord(''); setCode('');
    naSessie(r);
  }); };

  const foutRegel = fout ? <><p id={foutId} className='mr-sign-in-fout' role='alert' data-aanmeld-zonder-google-fout={id}>{fout}</p>{geenPlaats && <PlaatsNodig lang={lang} daarna={() => opnieuw.current?.()} />}</> : null;
  if (id === 'email_code') {
    return <div className='mr-sign-in-wachtwoord' data-aanmeld-zonder-google='email_code'>
      <button type='button' className={hoofd ? 'mr-sign-in-main-optie' : 'mr-sign-in-optie'} aria-expanded={open} onClick={() => { setOpen((v) => !v); setFout(''); }}>
        <span className='mr-sign-in-optie-ico' aria-hidden='true'><LogIn /></span>
        <span className={hoofd ? 'mr-sign-in-main-tekst' : 'mr-sign-in-optie-tekst'}><strong>{tr(lang, 'Увійти кодом на пошту', 'Aanmelden met e-mailcode')}</strong>{!hoofd && <small>{tr(lang, '6-значний одноразовий код на підтверджену електронну пошту.', '6-cijferige eenmalige code naar uw bevestigde e-mailadres.')}</small>}</span>
      </button>
      {open && <EmailCodeInvoer lang={lang} remember={remember} intent={intent} onVoltooid={(r) => {
        if (r.user?.id) {
          zetWeergaveAccount(r.user.id);
          rememberViewAccountEverywhere(r.user.id);
          if (r.user.picture) rememberAvatarUrl(r.user.picture, r.user.id);
          else clearCachedAvatar(r.user.id);
        }
        setEcosystemSessionLikely(true);
        broadcastCanonicalAuthChange('login', r.user?.id || undefined);
        window.location.replace(cleanRedirectReturnTo(r.returnTo || returnTo || '/', window.location.origin));
      }} />}
    </div>;
  }
  if (id === 'wachtwoord') {
    return <div className='mr-sign-in-wachtwoord' data-aanmeld-zonder-google='wachtwoord'>
      <button type='button' className={klas} aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <span className={hoofd ? 'mr-sign-in-logo' : 'mr-sign-in-optie-logo'} aria-hidden='true'><KeyRound /></span>
        <span className={hoofd ? 'mr-sign-in-main-tekst' : 'mr-sign-in-optie-tekst'}><strong>{tr(lang, 'Увійти паролем', 'Aanmelden met wachtwoord')}</strong>{!hoofd && <small>{tr(lang, 'Адреса й пароль; якщо налаштовано — ще код із застосунку або код відновлення.', 'Adres en wachtwoord; als ingesteld ook de app-code of een herstelcode.')}</small>}</span>
      </button>
      {open && <form className='mr-sign-in-wachtwoord-form' onSubmit={wachtwoordInloggen} aria-busy={bezig}>
        <label><span>{tr(lang, 'Електронна пошта', 'E-mailadres')}</span>
          <input type='email' name='email' autoComplete='username' required aria-invalid={fout ? true : undefined} aria-describedby={fout ? foutId : undefined} value={email} onChange={(e) => setEmail(e.target.value)} maxLength={254} autoFocus /></label>
        <label><span>{tr(lang, 'Пароль', 'Wachtwoord')}</span>
          <GeheimInvoer lang={lang} id={wachtwoordId} value={wachtwoord} onChange={setWachtwoord} autoComplete='current-password' required max={1024} soort='wachtwoord' ariaInvalid={!!fout} ariaDescribedBy={fout ? foutId : undefined} /></label>
        <label><span>{tr(lang, 'Код із застосунку або код відновлення (якщо налаштовано)', 'App-code of herstelcode (als ingesteld)')}</span>
          <input name='code' inputMode='text' autoComplete='one-time-code' aria-invalid={fout && code ? true : undefined} aria-describedby={fout ? foutId : undefined} value={code} onChange={(e) => setCode(e.target.value.slice(0, 40))} maxLength={40} /></label>
        <small className='mr-sign-in-hint'>{tr(lang, 'Після кількох помилок спроби тимчасово блокуються — це захищає ваш обліковий запис від підбору пароля.', 'Na enkele fouten worden pogingen tijdelijk geblokkeerd — dat beschermt uw account tegen raden.')}</small>
        <button type='submit' className='mr-sign-in-optie-actie' disabled={bezig || !email || !wachtwoord}><LogIn aria-hidden='true' />{bezig ? tr(lang, 'Перевіряємо…', 'Controleren…') : tr(lang, 'Увійти', 'Aanmelden')}</button>
        {foutRegel}
      </form>}
    </div>;
  }
  const k = KNOP[id];
  /* Ключ доступу стоїть на головній поруч із Google і Telegram (місце «hoofd»): та сама пігулка
   * [логотип · один рядок · стрілка], а не картка з другим рядком пояснення. Пояснення лишається в title. */
  const pil = id === 'passkey' || Boolean(opHoofd);
  const alsKnop = pil || hoofd;
  return <div data-aanmeld-zonder-google={id}>
    {id === 'github' && githubKeuzeOpen ? (
      <div className='mr-sign-in-scope-dialoog' role='dialog' aria-label={tr(lang, 'Оберіть обсяг доступу GitHub', 'Kies GitHub-toegang')}>
        <p className='mr-sign-in-scope-titel'>{tr(lang, 'Як ви хочете використовувати GitHub?', 'Hoe wilt u GitHub gebruiken?')}</p>
        <div className='mr-sign-in-scope-opties'>
          {Object.values(GITHUB_AANMELD_BEREIKEN).map((opt) => (
            <button key={opt.id} type='button' className='mr-sign-in-scope-knop' disabled={bezig} onClick={() => { setGithubKeuzeOpen(false); void extern('github', opt.id); }}>
              <strong>{tr(lang, opt.titelUk, opt.titelNl)}</strong>
              <small>{tr(lang, opt.uitlegUk, opt.uitlegNl)}</small>
            </button>
          ))}
        </div>
        <button type='button' className='mr-sign-in-scope-annuleer' onClick={() => setGithubKeuzeOpen(false)}>
          {tr(lang, 'Скасувати', 'Annuleren')}
        </button>
      </div>
    ) : null}
    <button type='button' className={alsKnop ? 'mr-sign-in-main-button mr-sign-in-zonder-google' : 'mr-sign-in-optie'} data-hoofdactie={pil ? (hoofd ? 'true' : 'false') : undefined} disabled={bezig} aria-busy={bezig} title={pil ? tr(lang, k.uitleg[0], k.uitleg[1]) : undefined} onClick={() => {
      if (id === 'passkey') void passkey();
      else if (id === 'github') setGithubKeuzeOpen((v) => !v);
      else void extern(id);
    }}>
      <span className={alsKnop ? 'mr-sign-in-logo' : 'mr-sign-in-optie-logo'} aria-hidden='true'>{k.merk ? <MethodeMerk merk={k.merk} naam={k.nl.replace('Aanmelden met ', '')} maat={20} terugval={null} /> : <Fingerprint />}</span>
      {pil
        ? <span className='mr-sign-in-main-tekst'>{bezig ? tr(lang, 'Зачекайте…', 'Even geduld…') : tr(lang, k.uk, k.nl)}</span>
        : <span className={hoofd ? 'mr-sign-in-main-tekst' : 'mr-sign-in-optie-tekst'}><strong>{bezig ? tr(lang, 'Зачекайте…', 'Even geduld…') : tr(lang, k.uk, k.nl)}</strong>{!hoofd && <small>{tr(lang, k.uitleg[0], k.uitleg[1])}</small>}</span>}
      {pil && <span className='mr-sign-in-arrow' aria-hidden='true'><ArrowRight aria-hidden='true' /></span>}
    </button>
    {id === 'passkey' && bezig ? (
      <button type='button' className='mr-sign-in-scope-annuleer' onClick={() => { passkeyAbortRef.current?.abort(); setFout(''); }}>
        {tr(lang, 'Скасувати вхід ключем', 'Aanmelden met toegangssleutel annuleren')}
      </button>
    ) : null}
    {foutRegel}
  </div>;
}
