// Публічна безскриптова довідка служби «Connect для родини» та публічний стан готовності (CONNECT-001, T01, TS-01).
// Працює до входу без JavaScript і без Telegram:
//   - GET /verbinden-hulp — двомовна сторінка (#uk та #nl за зразком backend/juridisch.ts);
//   - GET /verbinden-hulp?download=1 — автономний HTML із вбудованим адаптивним <style> (360..1440 px, світла й темна теми),
//     точним SHA-256 CSP для цього <style> та Content-Disposition: attachment; filename="verbinden-hulp.html" для роботи через file://;
//   - GET /api/verbinden/status — публічний JSON готовності без жодних приватних пристроїв, запрошень чи залишків квот.
//
// Publieke scriptloze hulppagina van «Connect voor familie» en publieke gereedheidsstatus (CONNECT-001, T01, TS-01).
// Werkt vóór aanmelding zonder JavaScript en zonder Telegram.

import { createHash } from 'node:crypto';
import { json } from '../server/platform/antwoord';
import type { RouterContext, RouterResponse, RouterRoutes } from '../server/platform/router';
import { CONNECT_FAMILIE_VLAG, PLATFORM_VERGOEDING_BPS } from '../shared/verbinden-familie-model';
import { vlagPubliekActief } from './vlaggen';

export const VERBINDEN_HULP_BIJGEWERKT = '2026-12-30';

export const VERBINDEN_HULP_OFFLINE_CSS = [
  '*,*::before,*::after{box-sizing:border-box}',
  ':root{color-scheme:light dark;font-family:Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;line-height:1.55}',
  'html,body{margin:0;padding:0;max-width:100%;overflow-x:clip;background:#f7f8fa;color:#17212b}',
  'a{color:#23575a;overflow-wrap:anywhere}',
  '.kop{position:sticky;top:0;z-index:10;background:#ffffff;border-bottom:1px solid #dce1e6}',
  '.kop nav{display:flex;flex-wrap:wrap;gap:8px 14px;align-items:center;max-width:860px;margin:0 auto;padding:10px 16px;font-size:.94rem}',
  '.kop nav a{font-weight:600;text-decoration:none;display:inline-flex;align-items:center;min-height:24px}',
  '.kop nav a.hoofdactie,a.hoofdactie{background:#23575a;color:#ffffff;padding:6px 14px;border-radius:999px;min-height:34px;font-weight:700;text-decoration:none;display:inline-flex;align-items:center}',
  'main{max-width:860px;width:100%;margin:0 auto;padding:14px 16px 36px}',
  'section,section[id],h1[id],h2[id]{scroll-margin-top:88px}',
  'h1,h2.juridisch-h1{font-size:clamp(1.32rem,5.8vw,1.68rem);margin:20px 0 6px;line-height:1.25}',
  'h2:not(.juridisch-h1){font-size:1.12rem;margin:22px 0 8px;line-height:1.3}',
  'h1,h2,p,li,dd,dt{overflow-wrap:break-word;word-break:normal;hyphens:auto}',
  '.datum{color:#58636e;margin:0 0 14px;font-size:.92rem}',
  '.actie-rij{display:flex;flex-wrap:wrap;gap:10px;margin:14px 0 18px;align-items:center}',
  '.kaart{background:#ffffff;border:1px solid #dce1e6;border-radius:12px;padding:12px 14px;margin:12px 0}',
  'ol,ul{padding-left:20px;margin:8px 0}',
  'li{margin:6px 0}',
  'code{background:#eef1f4;padding:1px 5px;border-radius:5px;font-size:.88em;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;overflow-wrap:anywhere}',
  'hr{margin:34px 0;border:0;border-top:1px solid #dce1e6}',
  '.voet{border-top:1px solid #dce1e6;background:#ffffff;padding:14px 16px;text-align:center;font-size:.88rem}',
  '.voet p{margin:4px 0}',
  '@media(max-width:640px){.kop nav{gap:4px 10px;padding:6px 12px;font-size:.875rem;line-height:1.35}.kop nav a{min-height:20px}.kop nav a.hoofdactie,a.hoofdactie{padding:5px 12px;min-height:30px}main{padding:12px 14px 28px}h1,h2.juridisch-h1{margin:16px 0 6px}section,section[id],h1[id],h2[id]{scroll-margin-top:140px}}',
  '@media(prefers-color-scheme:dark){html,body{background:#14181d;color:#f3f6f8}a{color:#8dbab7}.kop,.voet,.kaart{background:#20262d;border-color:#46515c}.kop nav a.hoofdactie,a.hoofdactie{background:#99c7c4;color:#14181d}code{background:#29313a}.datum{color:#a3adb7}hr{border-color:#46515c}}',
  'html.theme-dark,html.theme-dark body{background:#14181d;color:#f3f6f8}html.theme-dark a{color:#8dbab7}html.theme-dark .kop,html.theme-dark .voet,html.theme-dark .kaart{background:#20262d;border-color:#46515c}html.theme-dark .kop nav a.hoofdactie,html.theme-dark a.hoofdactie{background:#99c7c4;color:#14181d}html.theme-dark code{background:#29313a}html.theme-dark .datum{color:#a3adb7}html.theme-dark hr{border-color:#46515c}',
  'html.theme-light,html.theme-light body{background:#f7f8fa;color:#17212b}html.theme-light a{color:#23575a}html.theme-light .kop,html.theme-light .voet,html.theme-light .kaart{background:#ffffff;border-color:#dce1e6}html.theme-light .kop nav a.hoofdactie,html.theme-light a.hoofdactie{background:#23575a;color:#ffffff}html.theme-light code{background:#eef1f4}html.theme-light .datum{color:#58636e}html.theme-light hr{border-color:#dce1e6}',
].join('\n');

export function bouwVerbindenHulpStyleCsp(): { css: string; sha256Base64: string; csp: string } {
  const sha256Base64 = createHash('sha256').update(VERBINDEN_HULP_OFFLINE_CSS, 'utf8').digest('base64');
  const csp = [
    "default-src 'none'",
    `style-src 'sha256-${sha256Base64}'`,
    'img-src data:',
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join('; ');
  return { css: VERBINDEN_HULP_OFFLINE_CSS, sha256Base64, csp };
}

function ontsnapHtml(ruw: string): string {
  return String(ruw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const DIENST_VAN_HOST: Readonly<Record<string, string>> = {
  'connect.tarasevych.com': 'connect',
  'hub.tarasevych.com': 'hub',
  'id.tarasevych.com': 'identity',
  'huis.tarasevych.com': 'huis',
  'mail.tarasevych.com': 'mail',
  'cloud.tarasevych.com': 'cloud',
  'ai.tarasevych.com': 'ai',
  'github.tarasevych.com': 'github',
  'crm.tarasevych.com': 'crm',
  'api.tarasevych.com': 'api',
  'admin.tarasevych.com': 'admin',
  'mcp.tarasevych.com': 'mcp',
  'connect.localhost': 'connect',
  'hub.localhost': 'hub',
  'huis.localhost': 'huis',
  'id.localhost': 'identity',
  localhost: 'identity',
};

function themaVanModus(modus: unknown): 'theme-dark' | 'theme-light' | '' {
  if (modus === 'dark' || modus === 'plum-dark') return 'theme-dark';
  if (modus === 'light' || modus === 'plum-light') return 'theme-light';
  return '';
}

function themaKlasseUitContext(ctx?: RouterContext): 'theme-dark' | 'theme-light' | '' {
  const cookieHeader = String(ctx?.event?.headers?.cookie || ctx?.event?.headers?.Cookie || '');
  if (!cookieHeader) return '';
  const ruw = cookieHeader
    .split(/;\s*/)
    .find((c) => c.startsWith('tsv_ecosystem_preferences='))
    ?.slice('tsv_ecosystem_preferences='.length);
  if (!ruw) return '';
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(decodeURIComponent(ruw)) as Record<string, unknown>;
  } catch {
    return '';
  }
  if (!parsed || typeof parsed !== 'object') return '';
  if (Number(parsed.versie) !== 3) return themaVanModus(parsed.theme);
  const host = String(ctx?.event?.headers?.host || ctx?.event?.headers?.Host || '')
    .split(':')[0]
    .toLowerCase();
  const dienst = DIENST_VAN_HOST[host] || 'connect';
  const kaart =
    parsed.accountPerDienst && typeof parsed.accountPerDienst === 'object'
      ? (parsed.accountPerDienst as Record<string, unknown>)
      : {};
  const account = String(kaart[dienst] || kaart.hub || 'anon');
  const ruimtes =
    parsed.ruimtes && typeof parsed.ruimtes === 'object'
      ? (parsed.ruimtes as Record<string, unknown>)
      : {};
  const direct = ruimtes[`${account}|gebruiker`];
  if (direct && typeof direct === 'object') {
    const kl = themaVanModus((direct as Record<string, unknown>).modus);
    if (kl) return kl;
  }
  for (const [sleutel, rec] of Object.entries(ruimtes)) {
    if (sleutel.endsWith('|gebruiker') && rec && typeof rec === 'object') {
      const kl = themaVanModus((rec as Record<string, unknown>).modus);
      if (kl) return kl;
    }
  }
  return '';
}

export type BouwVerbindenHulpOpties = {
  download?: boolean;
  themaKlasse?: 'theme-dark' | 'theme-light' | '';
  contactEmail?: string;
  eigenaarNaam?: string;
};

export function bouwVerbindenHulpHtml(opties: BouwVerbindenHulpOpties = {}): string {
  const isOffline = opties.download === true;
  const ruweEmail = String(opties.contactEmail ?? process.env.MR_CONTACT_EMAIL ?? '').trim();
  const veiligeEmail = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(ruweEmail) ? ontsnapHtml(ruweEmail) : '';
  const ruweEigenaar = String(opties.eigenaarNaam ?? process.env.MR_EIGENAAR_NAAM ?? '').trim();
  const eigenaarUk = ruweEigenaar ? ontsnapHtml(ruweEigenaar) : 'власник інсталяції';
  const eigenaarNl = ruweEigenaar ? ontsnapHtml(ruweEigenaar) : 'de eigenaar van deze installatie';

  const contactUkHtml = veiligeEmail
    ? `Електронна пошта підтримки: <a href="mailto:${veiligeEmail}">${veiligeEmail}</a>.`
    : `Зверніться безпосередньо до розпорядника сервісу (${eigenaarUk}) через погоджений сімейний канал зв’язку.`;
  const contactNlHtml = veiligeEmail
    ? `E-mailadres voor ondersteuning: <a href="mailto:${veiligeEmail}">${veiligeEmail}</a>.`
    : `Neem rechtstreeks contact op met de beheerder van de dienst (${eigenaarNl}) via het afgesproken gezinskanaal.`;

  const htmlKlasse = opties.themaKlasse ? ` class="${opties.themaKlasse}"` : '';
  const stijlKop = isOffline
    ? `<link rel="icon" href="data:,">\n<style>${VERBINDEN_HULP_OFFLINE_CSS}</style>`
    : '<link rel="icon" type="image/svg+xml" href="/favicon.svg">\n<link rel="stylesheet" href="/juridisch.css">';

  const aanmeldHref = isOffline ? '#stappen-uk' : '/';
  const aanmeldHrefNl = isOffline ? '#stappen-nl' : '/';
  const downloadKnopUk = isOffline
    ? '<a class="hoofdactie" href="#stappen-uk">Покроковий вхід без Telegram</a>'
    : '<a class="hoofdactie" data-hoofdactie="true" data-verbinden-download="1" href="/verbinden-hulp?download=1" download="verbinden-hulp.html">Завантажити автономну довідку HTML / Offline hulppagina downloaden</a>';

  return `<!doctype html>
<html lang="uk"${htmlKlasse}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Довідка підключення Connect · Verbindingshulp Connect — Мій простір / Mijn Ruimte</title>
<meta name="description" content="Резервна безскриптова інструкція вебвходу без Telegram та довідка служби Connect для родини. · Scriptloze reservehandleiding voor webaanmelding zonder Telegram en gezinsdienst Connect.">
<meta name="theme-color" content="#2f6f73">
${stijlKop}
</head>
<body>
<header class="kop">
<nav aria-label="Навігація довідки / Hulpnavigatie">
<a href="${aanmeldHref}">Мій простір · Connect</a>
<span class="talen"><a href="#uk" hreflang="uk">Українська</a> · <a href="#nl" hreflang="nl">Nederlands</a></span>
<span class="pagina"><a href="#stappen-uk">Вхід без Telegram</a> · <a href="#stappen-nl">Aanmelden zonder Telegram</a></span>
${isOffline ? '' : '<a href="/privacy">Приватність / Privacy</a>'}
</nav>
</header>
<main>
<section id="uk" lang="uk">
<h1>Довідка служби Connect для родини</h1>
<p class="datum">Оновлено: ${VERBINDEN_HULP_BIJGEWERKT}. Працює без сценаріїв оглядача та без месенджера Telegram · <a href="#nl">Nederlandse versie</a></p>
<p class="actie-rij">${downloadKnopUk} <a href="${aanmeldHref}">Перейти до вебвходу</a></p>

<h2 id="doel-uk">1. Призначення служби Connect</h2>
<p>Служба <strong>Connect</strong> (<code>connect.tarasevych.com</code>) — це окремий приватний родинний кабінет у складі «Мого простору». Вона призначена для схвалених учасників родини та дозволяє керувати поіменними транспортними доступами власних пристроїв (наприклад, «Телефон А» та «Телефон Б»), бачити спільну родинну квоту трафіку та перевіряти стан і локальні паузи домашнього вузла.</p>
<ul>
<li><strong>Безоплатний сімейний статут:</strong> комісія платформи становить <code>0 %</code> (<code>${PLATFORM_VERGOEDING_BPS} bps</code>), платіжна картка не запитується.</li>
<li><strong>Чесні межі:</strong> служба надається без реклами та не гарантує доходу, анонімності чи 100 % безперервної доступності домашньої лінії зв’язку.</li>
<li><strong>Приватність до входу:</strong> ця публічна сторінка не розкриває переліку пристроїв, запрошень, адрес учасників чи залишків сімейної квоти.</li>
</ul>

<h2 id="status-uk">2. Стан готовності та перевірка доступності</h2>
<div class="kaart">
<p><strong>Публічна довідка:</strong> доступна автономно без сеансу оглядача. За потреби живий публічний стан готовності (без особистих даних) перевіряється за маршрутом <code>GET /api/verbinden/status</code>. Збережена копія <code>verbinden-hulp.html</code> відкривається безпосередньо з пристрою навіть за повної відсутності мережі.</p>
</div>

<h2 id="stappen-uk">3. Покроковий резервний вебвхід без Telegram</h2>
<p>Якщо месенджер Telegram недоступний, заблокований або вимкнений, вхід і відновлення виконуються виключно через вебслужбу ідентифікації (<code>id.tarasevych.com</code> або локальну адресу вашої інсталяції):</p>
<ol>
<li><strong>Ключ доступу (Passkey):</strong> відкрийте сторінку входу та оберіть вхід ключем доступу, збереженим на цьому пристрої, телефоні поруч або апаратному ключі безпеки.</li>
<li><strong>Поштовий код підтвердження:</strong> якщо ключа доступу під рукою немає, оберіть вхід за електронною поштою та введіть одноразовий шестизначний код із листа.</li>
<li><strong>Пароль і одноразовий код (TOTP або код відновлення):</strong> введіть адресу електронної пошти, власний пароль і шестизначний код із застосунку перевірки або збережений резервний код відновлення.</li>
<li><strong>Зовнішній постачальник входу або інший відкритий оглядач:</strong> скористайтеся прив’язаним обліковим записом (Google, Microsoft, Apple, GitHub) або підтвердьте вхід із іншого свого вже відкритого пристрою.</li>
<li><strong>Прийняття сімейного запрошення та ротація доступу:</strong> після входу ви автоматично повернетеся до вибраного розділу <strong>Connect</strong>, де зможете ввести код сімейного запрошення, замінити транспортний ключ після втрати телефона або поіменно відкликати доступ окремого пристрою.</li>
</ol>
<p><strong>Важлива відмінність:</strong> кнопка «Завершити сеанс» у налаштуваннях входу закриває лише вебсеанс оглядача, тоді як кнопка «Відкликати доступ Connect» у розділі «Пристрої» миттєво закриває транспортний слот конкретного телефона.</p>

<h2 id="contact-uk">4. Підтримка та зв’язок із розпорядником</h2>
<p>${contactUkHtml}</p>
</section>
<hr>
<section id="nl" lang="nl">
<h2 class="juridisch-h1">Verbindingshulp Connect voor familie</h2>
<p class="datum">Bijgewerkt op ${VERBINDEN_HULP_BIJGEWERKT}. Werkt zonder browserscripts en zonder Telegram · <a href="#uk">Українська версія</a></p>
<p class="actie-rij">${isOffline ? '<a class="hoofdactie" href="#stappen-nl">Stappenplan zonder Telegram</a>' : '<a class="hoofdactie" href="/verbinden-hulp?download=1" download="verbinden-hulp.html">Offline hulppagina downloaden (HTML)</a>'} <a href="${aanmeldHrefNl}">Naar webaanmelding</a></p>

<h2 id="doel-nl">1. Doel van de dienst Connect</h2>
<p>De dienst <strong>Connect</strong> (<code>connect.tarasevych.com</code>) is een afzonderlijk besloten gezinskabinet binnen Mijn Ruimte. Goedgekeurde gezinsleden beheren hier benoemde transporttoegangen per apparaat (zoals «Telefoon A» en «Telefoon B»), bekijken het gedeelde verkeersquotum en volgen de status en lokale pauzes van het thuisknooppunt.</p>
<ul>
<li><strong>Kosteloos gezinsstatuut:</strong> de platformvergoeding bedraagt altijd <code>0 %</code> (<code>${PLATFORM_VERGOEDING_BPS} bps</code>) en er wordt nooit om een betaalkaart gevraagd.</li>
<li><strong>Eerlijke grenzen:</strong> de dienst is vrij van advertenties en biedt geen garantie op inkomsten, anonimiteit of 100 % ononderbroken beschikbaarheid van de thuisverbinding.</li>
<li><strong>Geen privégegevens vóór aanmelding:</strong> deze publieke pagina toont nooit apparaten, uitnodigingen, adressen van leden of quotumbalansen.</li>
</ul>

<h2 id="status-nl">2. Gereedheidsstatus en controle</h2>
<div class="kaart">
<p><strong>Publieke hulppagina:</strong> zelfstandig bereikbaar zonder browsersessie. De actuele openbare gereedheidsstatus (zonder persoonsgegevens) is beschikbaar via <code>GET /api/verbinden/status</code>. Het gedownloade bestand <code>verbinden-hulp.html</code> werkt lokaal vanaf uw toestel, ook wanneer de server volledig onbereikbaar is.</p>
</div>

<h2 id="stappen-nl">3. Stapsgewijs aanmelden via het web zonder Telegram</h2>
<p>Wanneer Telegram niet bereikbaar of uitgeschakeld is, verlopen aanmelden en herstel volledig via de webaanmeldingsdienst (<code>id.tarasevych.com</code> of het lokale adres van uw eigen installatie):</p>
<ol>
<li><strong>Toegangssleutel (Passkey):</strong> open het aanmeldscherm en kies aanmelden met een toegangssleutel op dit toestel, uw telefoon in de buurt of een fysieke beveiligingssleutel.</li>
<li><strong>Zescijferige e-mailcode:</strong> kies aanmelden met e-mailcode wanneer u geen toegangssleutel bij de hand hebt en vul de eenmalige code uit het bericht in.</li>
<li><strong>Wachtwoord met TOTP-code of herstelcode:</strong> meld u aan met uw e-mailadres, wachtwoord en een zescijferige code uit uw authenticator-app of een bewaarde herstelcode.</li>
<li><strong>Gekoppelde aanbieder of een andere aangemelde browser:</strong> gebruik een gekoppeld account (Google, Microsoft, Apple, GitHub) of bevestig de aanmelding vanuit een andere reeds geopende browser.</li>
<li><strong>Gezinsuitnodiging aannemen en sleutel roteren:</strong> na aanmelding keert u terug naar het gekozen onderdeel van <strong>Connect</strong> om een uitnodigingscode in te wisselen, een transportsleutel te vervangen na verlies van een toestel of één specifiek apparaat in te trekken.</li>
</ol>
<p><strong>Belangrijk verschil:</strong> «Sessie beëindigen» bij de aanmeldinstellingen sluit alleen de websessie van een browser, terwijl «Connect-toegang intrekken» onder «Apparaten» uitsluitend het transportslot van dat ene toestel sluit.</p>

<h2 id="contact-nl">4. Ondersteuning en contact</h2>
<p>${contactNlHtml}</p>
</section>
</main>
<footer class="voet">
<p><a href="#uk">Українська</a> · <a href="#nl">Nederlands</a>${isOffline ? '' : ' · <a href="/">Головна / Start</a> · <a href="/privacy">Політика конфіденційності / Privacybeleid</a> · <a href="/terms">Умови використання / Gebruiksvoorwaarden</a>'}</p>
<p>${eigenaarUk} / ${eigenaarNl} · ${VERBINDEN_HULP_BIJGEWERKT}</p>
</footer>
</body>
</html>
`;
}

function isDownloadVerzoek(ctx: RouterContext): boolean {
  if (ctx.query?.download === '1') return true;
  const ruw = String(ctx.event?.rawQueryString || '');
  return /(?:^|&)download=1(?:&|$)/.test(ruw);
}

export const verbindenHulpRoutes: RouterRoutes = {
  'GET /verbinden-hulp': [
    (ctx): RouterResponse => {
      const download = isDownloadVerzoek(ctx);
      const themaKlasse = themaKlasseUitContext(ctx);
      const htmlBody = bouwVerbindenHulpHtml({ download, themaKlasse });
      if (download) {
        const { csp } = bouwVerbindenHulpStyleCsp();
        return {
          statusCode: 200,
          headers: {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'no-store',
            'Content-Language': 'uk, nl',
            'Content-Disposition': 'attachment; filename="verbinden-hulp.html"',
            'Content-Security-Policy': csp,
          },
          body: htmlBody,
        };
      }
      return {
        statusCode: 200,
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-cache',
          'Content-Language': 'uk, nl',
        },
        body: htmlBody,
      };
    },
  ],
  'GET /api/verbinden/status': [
    async (): Promise<RouterResponse> => {
      const ruweEmail = String(process.env.MR_CONTACT_EMAIL || '').trim();
      const contactIngesteld = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(ruweEmail);
      const familieIngeschakeld = await vlagPubliekActief(CONNECT_FAMILIE_VLAG).catch(() => false);
      return json({
        ok: true,
        dienst: 'connect',
        gereed: true,
        publiek: true,
        familieIngeschakeld,
        telegramVereist: false,
        hulpPad: '/verbinden-hulp',
        offlineDownloadPad: '/verbinden-hulp?download=1',
        platformVergoedingBps: PLATFORM_VERGOEDING_BPS,
        aanmeldWegenZonderTelegram: ['passkey', 'email_code', 'wachtwoord_totp', 'extern_oauth'],
        ondersteuning: {
          contactIngesteld,
          ...(contactIngesteld ? { contactEmail: ruweEmail } : {}),
          aanwijzingUk: contactIngesteld
            ? `Звертайтеся за адресою ${ruweEmail}.`
            : 'Зверніться безпосередньо до власника цієї інсталяції.',
          aanwijzingNl: contactIngesteld
            ? `Neem contact op via ${ruweEmail}.`
            : 'Neem rechtstreeks contact op met de eigenaar van deze installatie.',
        },
        bevatPriveGegevens: false,
        gecontroleerdOp: new Date().toISOString(),
      });
    },
  ],
};
