import { encode as encodeHtml } from 'html-entities';
// ADR-001 (Етапи 3 і 5, §3.2, §4.2–4.3, §7.2, §9.3, §10.0–10.9):
// двомовні шаблони листів підтвердження (uk/nl) для всіх 8 контекстних сцен Розділу 10,
// сповіщення на стару адресу пошти з 1-годинним вікном скасування, перевірка одруківок домену (Левенштейн <= 2),
// multipart/alternative (text/plain -> text/x-amp-html -> text/html), маскування коду 12**89
// та єдиний брендинг «Мій простір» / «Mijn Ruimte» без зовнішніх зображень.
import {
  EMAIL_AFZENDER_ADRES,
  EMAIL_AFZENDER_NAAM_STANDAARD,
  valideerEnCodeerAfzenderNaam,
  valideerKopWaarde,
} from './email-bevestiging-bezorging';
import type { EmailCodeContext } from './email-bevestiging-dienst';
import { canoniekeEmailActieBasis } from './email-bevestiging-kern';

export type EmailContextAccent = 'blauw' | 'amber' | 'rood';

export type EmailContextBeleid = {
  context: EmailCodeContext;
  heeftBrief: boolean;
  ttlMinuten: number;
  maxPogingen: number;
  accent: EmailContextAccent;
  dupliceerSiteEnTelegram: boolean;
  onderwerpUk: (extra?: { land?: string; actie?: string }) => string;
  onderwerpNl: (extra?: { land?: string; actie?: string }) => string;
  titelUk: string;
  titelNl: string;
  uitlegUk: (ttl: number, extra?: { land?: string; actie?: string }) => string;
  uitlegNl: (ttl: number, extra?: { land?: string; actie?: string }) => string;
};

const ACCENT_KLEUREN: Readonly<Record<EmailContextAccent, { rand: string; knop: string; vlak: string }>> = Object.freeze({
  blauw: { rand: '#1d4ed8', knop: '#1d4ed8', vlak: '#eff6ff' },
  amber: { rand: '#b45309', knop: '#b45309', vlak: '#fffbeb' },
  rood: { rand: '#b91c1c', knop: '#991b1b', vlak: '#fef2f2' },
});

/** Зведена таблиця 8 контекстних сцен Розділу 10 ADR-001 (§10.1–10.9). */
export const EMAIL_CONTEXT_BELEID: Readonly<Record<EmailCodeContext, EmailContextBeleid>> = Object.freeze({
  nieuw_apparaat: {
    context: 'nieuw_apparaat',
    heeftBrief: true,
    ttlMinuten: 10,
    maxPogingen: 4,
    accent: 'amber',
    dupliceerSiteEnTelegram: true,
    onderwerpUk: () => 'Мій простір: код входу з нового пристрою',
    onderwerpNl: () => 'Mijn Ruimte: inlogcode voor een nieuw apparaat',
    titelUk: 'Підтвердьте вхід із нового пристрою',
    titelNl: 'Bevestig aanmelding op een nieuw apparaat',
    uitlegUk: (ttl) => `Ми помітили вхід із нового браузера або пристрою. Введіть цей одноразовий код протягом ${ttl} хвилин.`,
    uitlegNl: (ttl) => `We zagen een aanmelding vanaf een nieuw apparaat of nieuwe browser. Gebruik deze eenmalige code binnen ${ttl} minuten.`,
  },
  bekend_apparaat: {
    context: 'bekend_apparaat',
    heeftBrief: false,
    ttlMinuten: 0,
    maxPogingen: 0,
    accent: 'blauw',
    dupliceerSiteEnTelegram: false,
    onderwerpUk: () => 'Мій простір: вхід із відомого пристрою',
    onderwerpNl: () => 'Mijn Ruimte: aanmelding vanaf een bekend apparaat',
    titelUk: 'Вхід із відомого пристрою',
    titelNl: 'Aanmelding vanaf een bekend apparaat',
    uitlegUk: () => 'Лист не надсилається для підтвердженого пристрою; подію зафіксовано в історії сеансів.',
    uitlegNl: () => 'Voor een bevestigd apparaat wordt geen brief verzonden; de aanmelding staat in uw sessieoverzicht.',
  },
  afstand_inlog: {
    context: 'afstand_inlog',
    heeftBrief: true,
    ttlMinuten: 5,
    maxPogingen: 3,
    accent: 'rood',
    dupliceerSiteEnTelegram: true,
    onderwerpUk: (e) => `Мій простір: спроба входу з іншої країни (${e?.land || 'невідомий регіон'}) — підтвердьте`,
    onderwerpNl: (e) => `Mijn Ruimte: inlogpoging vanuit een ander land (${e?.land || 'onbekende regio'}) — bevestig`,
    titelUk: 'Потрібне підтвердження віддаленого входу',
    titelNl: 'Bevestig deze aanmelding op afstand',
    uitlegUk: (ttl) => `Зафіксовано спробу входу з незвичної мережі, іншої країни або іншого екрана. Код діє скорочено — ${ttl} хвилин.`,
    uitlegNl: (ttl) => `Er is een aanmeldpoging vanuit een ongebruikelijk netwerk, ander land of ander scherm. Deze code is ${ttl} minuten geldig.`,
  },
  email_wijzigen: {
    context: 'email_wijzigen',
    heeftBrief: true,
    ttlMinuten: 10,
    maxPogingen: 4,
    accent: 'rood',
    dupliceerSiteEnTelegram: true,
    onderwerpUk: () => 'Мій простір: підтвердьте нову адресу пошти',
    onderwerpNl: () => 'Mijn Ruimte: bevestig uw nieuwe e-mailadres',
    titelUk: 'Підтвердьте нову електронну адресу',
    titelNl: 'Bevestig uw nieuwe e-mailadres',
    uitlegUk: (ttl) => `Введіть цей код протягом ${ttl} хвилин для підтвердження нової адреси. На попередню пошту одночасно надіслано лист із 1-годинним вікном скасування.`,
    uitlegNl: (ttl) => `Vul deze code binnen ${ttl} minuten in om uw nieuwe adres te bevestigen. Naar uw vorige adres is een waarschuwing met 1 uur annuleringstijd gestuurd.`,
  },
  wachtwoord_herstel: {
    context: 'wachtwoord_herstel',
    heeftBrief: true,
    ttlMinuten: 10,
    maxPogingen: 4,
    accent: 'amber',
    dupliceerSiteEnTelegram: true,
    onderwerpUk: () => 'Мій простір: відновлення доступу до облікового запису',
    onderwerpNl: () => 'Mijn Ruimte: herstel van toegang tot uw account',
    titelUk: 'Відновлення доступу до облікового запису',
    titelNl: 'Toegang tot uw account herstellen',
    uitlegUk: (ttl) => `Використайте цей одноразовий код протягом ${ttl} хвилин у тому самому браузері, з якого подано запит на відновлення.`,
    uitlegNl: (ttl) => `Gebruik deze eenmalige code binnen ${ttl} minuten in dezelfde browser waarin u het herstel hebt aangevraagd.`,
  },
  registratie: {
    context: 'registratie',
    heeftBrief: true,
    ttlMinuten: 30,
    maxPogingen: 4,
    accent: 'blauw',
    dupliceerSiteEnTelegram: false,
    onderwerpUk: () => 'Ласкаво просимо до «Мій простір»: підтвердьте адресу',
    onderwerpNl: () => 'Welkom bij Mijn Ruimte: bevestig uw e-mailadres',
    titelUk: 'Підтвердьте електронну адресу для завершення реєстрації',
    titelNl: 'Bevestig uw e-mailadres om de registratie te voltooien',
    uitlegUk: (ttl) => `Дякуємо за реєстрацію! Код дійсний протягом ${ttl} хвилин. Якщо ви не створювали обліковий запис — натисніть «Це не я».`,
    uitlegNl: (ttl) => `Welkom! Deze code blijft ${ttl} minuten geldig. Hebt u geen account aangemaakt, kies dan «Dit ben ik niet».`,
  },
  terugkeer_inactief: {
    context: 'terugkeer_inactief',
    heeftBrief: true,
    ttlMinuten: 10,
    maxPogingen: 4,
    accent: 'amber',
    dupliceerSiteEnTelegram: true,
    onderwerpUk: () => 'Мій простір: з поверненням! Код для входу',
    onderwerpNl: () => 'Mijn Ruimte: welkom terug! Uw inlogcode',
    titelUk: 'З поверненням у «Мій простір»',
    titelNl: 'Welkom terug bij Mijn Ruimte',
    uitlegUk: (ttl) => `Минуло чимало часу від останнього входу, тому ми просимо коротко підтвердити особу. Код дійсний протягом ${ttl} хвилин.`,
    uitlegNl: (ttl) => `Uw laatste aanmelding was langere tijd geleden; bevestig daarom kort uw identiteit. Deze code is ${ttl} minuten geldig.`,
  },
  stap_op_actie: {
    context: 'stap_op_actie',
    heeftBrief: true,
    ttlMinuten: 5,
    maxPogingen: 3,
    accent: 'rood',
    dupliceerSiteEnTelegram: true,
    onderwerpUk: (e) => `Мій простір: підтвердьте дію — ${e?.actie || 'чутлива зміна безпеки'}`,
    onderwerpNl: (e) => `Mijn Ruimte: bevestig de actie — ${e?.actie || 'gevoelige beveiligingswijziging'}`,
    titelUk: 'Повторне підтвердження чутливої дії',
    titelNl: 'Extra bevestiging voor een gevoelige actie',
    uitlegUk: (ttl, e) => `Цей одноразовий код дійсний протягом ${ttl} хвилин виключно для дії «${e?.actie || 'чутлива зміна безпеки'}» у поточному сеансі.`,
    uitlegNl: (ttl, e) => `Deze eenmalige code is ${ttl} minuten geldig, uitsluitend voor «${e?.actie || 'gevoelige beveiligingswijziging'}» in uw huidige sessie.`,
  },
});

export function leesEmailContextBeleid(context?: EmailCodeContext): EmailContextBeleid {
  if (context && context in EMAIL_CONTEXT_BELEID) {
    return EMAIL_CONTEXT_BELEID[context];
  }
  return EMAIL_CONTEXT_BELEID.nieuw_apparaat;
}

export type EmailSjabloonInvoer = {
  taal: 'uk' | 'nl';
  code: string;
  codeId: string;
  context?: EmailCodeContext;
  landTekst?: string;
  actieTekst?: string;
  tijdTekst: string;
  locatieTekst?: string;
  apparaatTekst?: string;
  ttlMinuten?: number;
  urlJa: string;
  urlNee: string;
  tokenJa?: string;
  tokenNee?: string;
  toonCodeInOnderwerp?: boolean;
  afzenderNaam?: string;
};

export type GebouwdEmailSjabloon = {
  onderwerp: string;
  afzenderNaamGecodeerd: string;
  afzenderAdres: string;
  tekstLichaam: string;
  htmlLichaam: string;
  ampHtmlLichaam: string;
  sessiesUrl: string;
  accent: EmailContextAccent;
};

const htmlEsc = (s: string): string => encodeHtml(String(s || ''), { level: 'html5' });

/** Маскує 6-значний код для центру сповіщень сайту: видимі лише перші 2 й останні 2 цифри (12**89, ADR-001 §4.3). */
export function maskeerEmailCode(code: string): string {
  const schoon = String(code || '').replace(/\D/g, '');
  if (schoon.length !== 6) return '******';
  return `${schoon.slice(0, 2)}**${schoon.slice(4, 6)}`;
}

export function canoniekeSessiesUrl(): string {
  return `${canoniekeEmailActieBasis()}/sessions`;
}

export function bouwBevestigingsEmailSjabloon(o: EmailSjabloonInvoer): GebouwdEmailSjabloon {
  const taal: 'uk' | 'nl' = o.taal === 'nl' ? 'nl' : 'uk';
  const code = String(o.code || '').trim();
  if (!/^\d{6}$/.test(code)) throw new Error('EMAIL_SJABLOON_CODE_ONGELDIG');

  const beleid = leesEmailContextBeleid(o.context);
  const ttl = Math.max(1, Math.min(60, Number(o.ttlMinuten || beleid.ttlMinuten || 10)));
  const sessiesUrl = canoniekeSessiesUrl();
  const locatie = String(o.locatieTekst || (taal === 'nl' ? 'Onbekende locatie' : 'Невідоме місце')).slice(0, 120);
  const apparaat = String(o.apparaatTekst || (taal === 'nl' ? 'Onbekende browser' : 'Невідомий браузер')).slice(0, 120);
  const tijd = String(o.tijdTekst || new Date().toISOString()).slice(0, 80);
  const extra = {
    land: String(o.landTekst || '').trim().slice(0, 60) || undefined,
    actie: String(o.actieTekst || '').trim().slice(0, 80) || undefined,
  };
  const urlJa = valideerKopWaarde(o.urlJa, 'urlJa');
  const urlNee = valideerKopWaarde(o.urlNee, 'urlNee');

  // Тема листа без коду за замовчуванням; код у темі лише за свідомою згодою користувача (ADR-001 §4.2, §10.0).
  const basisOnderwerp = o.context
    ? taal === 'nl'
      ? beleid.onderwerpNl(extra)
      : beleid.onderwerpUk(extra)
    : taal === 'nl'
      ? 'Bevestigingscode voor aanmelden bij Mijn Ruimte'
      : 'Код підтвердження входу в «Мій простір»';
  const onderwerp = o.toonCodeInOnderwerp === true ? `${basisOnderwerp} — ${code}` : basisOnderwerp;
  valideerKopWaarde(onderwerp, 'Subject');

  const afzenderNaamGecodeerd = valideerEnCodeerAfzenderNaam(o.afzenderNaam, taal);
  const merk = taal === 'nl' ? EMAIL_AFZENDER_NAAM_STANDAARD.nl : EMAIL_AFZENDER_NAAM_STANDAARD.uk;
  const kleuren = ACCENT_KLEUREN[beleid.accent];

  const titelHtml = o.context
    ? taal === 'nl'
      ? beleid.titelNl
      : beleid.titelUk
    : taal === 'nl'
      ? 'Bevestig uw aanmelding'
      : 'Підтвердьте вхід';
  const subTekst = o.context
    ? taal === 'nl'
      ? beleid.uitlegNl(ttl, extra)
      : beleid.uitlegUk(ttl, extra)
    : taal === 'nl'
      ? `Gebruik deze eenmalige code op het aanmeldscherm. Geldig gedurende ${ttl} minuten.`
      : `Введіть цей одноразовий код на сторінці входу. Код дійсний протягом ${ttl} хвилин.`;

  const tekstLichaam =
    taal === 'nl'
      ? [
          `${merk} — ${titelHtml}`,
          '',
          subTekst,
          `Uw eenmalige 6-cijferige code: ${code}`,
          `Geldig gedurende ${ttl} minuten.`,
          '',
          `Tijdstip: ${tijd}`,
          `Locatie: ${locatie}`,
          `Apparaat: ${apparaat}`,
          '',
          `Dit ben ik: ${urlJa}`,
          `Dit ben ik niet: ${urlNee}`,
          `Mijn apparaten: ${sessiesUrl}`,
          '',
          'Deel deze code met niemand. Als u deze actie niet startte, kies dan «Dit ben ik niet».',
        ].join('\n')
      : [
          `${merk} — ${titelHtml}`,
          '',
          subTekst,
          `Ваш одноразовий 6-значний код: ${code}`,
          `Дійсний протягом ${ttl} хвилин.`,
          '',
          `Час запиту: ${tijd}`,
          `Місце: ${locatie}`,
          `Пристрій: ${apparaat}`,
          '',
          `Це я: ${urlJa}`,
          `Це не я: ${urlNee}`,
          `Мої пристрої: ${sessiesUrl}`,
          '',
          'Нікому не передавайте цей код. Якщо ви не починали цю дію — натисніть «Це не я».',
        ].join('\n');

  const lblTijd = taal === 'nl' ? 'Tijdstip' : 'Час';
  const lblPlaats = taal === 'nl' ? 'Locatie' : 'Місце';
  const lblApparaat = taal === 'nl' ? 'Apparaat' : 'Пристрій';
  const btnJa = taal === 'nl' ? 'Dit ben ik' : 'Це я';
  const btnNee = taal === 'nl' ? 'Dit ben ik niet' : 'Це не я';
  const btnSessies = taal === 'nl' ? 'Mijn apparaten' : 'Мої пристрої';
  const voet =
    taal === 'nl'
      ? 'Verzonden door Mijn Ruimte (bevestiging.id.tarasevych.com). Deel deze code nooit met anderen.'
      : 'Надіслано системою «Мій простір» (bevestiging.id.tarasevych.com). Ніколи не передавайте цей код стороннім.';

  const htmlLichaam = `<!doctype html>
<html lang="${taal}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${htmlEsc(titelHtml)}</title>
</head>
<body style="margin:0;padding:16px;background:#f8fafc;color:#0f172a;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:480px;margin:0 auto;background:#ffffff;border:1px solid #cbd5e1;border-top:4px solid ${kleuren.rand};border-radius:12px;">
    <tr>
      <td style="padding:20px 20px 12px 20px;border-bottom:1px solid #e2e8f0;">
        <strong style="font-size:16px;color:#0f172a;">${htmlEsc(merk)}</strong>
      </td>
    </tr>
    <tr>
      <td style="padding:20px;">
        <h1 style="margin:0 0 8px 0;font-size:20px;line-height:1.3;color:#0f172a;">${htmlEsc(titelHtml)}</h1>
        <p style="margin:0 0 16px 0;font-size:14px;line-height:1.5;color:#334155;">${htmlEsc(subTekst)}</p>
        <div style="margin:16px 0;padding:16px;background:${kleuren.vlak};border:1px solid ${kleuren.rand};border-radius:10px;text-align:center;">
          <span style="font-size:32px;font-weight:700;letter-spacing:6px;color:#0f172a;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;">${htmlEsc(code)}</span>
        </div>
        <table role="presentation" width="100%" cellspacing="0" cellpadding="4" style="font-size:13px;color:#334155;margin:0 0 18px 0;">
          <tr><td style="color:#475569;width:90px;">${htmlEsc(lblTijd)}:</td><td>${htmlEsc(tijd)}</td></tr>
          <tr><td style="color:#475569;">${htmlEsc(lblPlaats)}:</td><td>${htmlEsc(locatie)}</td></tr>
          <tr><td style="color:#475569;">${htmlEsc(lblApparaat)}:</td><td>${htmlEsc(apparaat)}</td></tr>
        </table>
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
          <tr>
            <td style="padding:0 0 10px 0;">
              <a href="${htmlEsc(urlJa)}" style="display:block;text-align:center;padding:12px 16px;background:${kleuren.knop};color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;border-radius:8px;">${htmlEsc(btnJa)}</a>
            </td>
          </tr>
          <tr>
            <td style="padding:0 0 10px 0;">
              <a href="${htmlEsc(urlNee)}" style="display:block;text-align:center;padding:12px 16px;background:#b91c1c;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;border-radius:8px;">${htmlEsc(btnNee)}</a>
            </td>
          </tr>
          <tr>
            <td>
              <a href="${htmlEsc(sessiesUrl)}" style="display:block;text-align:center;padding:10px 14px;background:#f1f5f9;color:#0f172a;text-decoration:none;font-weight:600;font-size:14px;border:1px solid #94a3b8;border-radius:8px;">${htmlEsc(btnSessies)}</a>
            </td>
          </tr>
        </table>
      </td>
    </tr>
    <tr>
      <td style="padding:14px 20px;border-top:1px solid #e2e8f0;font-size:12px;color:#475569;line-height:1.4;">
        ${htmlEsc(voet)}
      </td>
    </tr>
  </table>
</body>
</html>`;

  const actieEndpoint = `${canoniekeEmailActieBasis()}/api/email-actie/verbruik`;
  const ampHtmlLichaam = `<!doctype html>
<html ⚡4email data-css-strict lang="${taal}">
<head>
  <meta charset="utf-8" />
  <script async src="https://cdn.ampproject.org/v0.js"></script>
  <script async custom-element="amp-form" src="https://cdn.ampproject.org/v0/amp-form-0.1.js"></script>
  <style amp4email-boilerplate>body{visibility:hidden}</style>
  <style amp-custom>
    body{margin:0;padding:16px;background:#f8fafc;color:#0f172a;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif}
    .kaart{max-width:480px;margin:0 auto;background:#ffffff;border:1px solid #cbd5e1;border-top:4px solid ${kleuren.rand};border-radius:12px;padding:20px}
    .code{margin:16px 0;padding:16px;background:${kleuren.vlak};border:1px solid ${kleuren.rand};border-radius:10px;text-align:center;font-size:32px;font-weight:700;letter-spacing:6px}
    .btn{display:block;width:100%;padding:12px 16px;border:0;border-radius:8px;font-size:15px;font-weight:600;cursor:pointer;margin-bottom:10px}
    .ja{background:${kleuren.knop};color:#ffffff}
    .nee{background:#b91c1c;color:#ffffff}
    .link{display:block;text-align:center;padding:10px 14px;background:#f1f5f9;color:#0f172a;text-decoration:none;border:1px solid #94a3b8;border-radius:8px;font-weight:600}
  </style>
</head>
<body>
  <div class="kaart">
    <p><strong>${htmlEsc(merk)}</strong></p>
    <h1>${htmlEsc(titelHtml)}</h1>
    <p>${htmlEsc(subTekst)}</p>
    <div class="code">${htmlEsc(code)}</div>
    <p>${htmlEsc(lblTijd)}: ${htmlEsc(tijd)} · ${htmlEsc(lblPlaats)}: ${htmlEsc(locatie)} · ${htmlEsc(lblApparaat)}: ${htmlEsc(apparaat)}</p>
    <form method="post" action-xhr="${htmlEsc(actieEndpoint)}">
      <input type="hidden" name="codeId" value="${htmlEsc(o.codeId)}" />
      <input type="hidden" name="doel" value="ja" />
      <input type="hidden" name="token" value="${htmlEsc(o.tokenJa || '')}" />
      <button type="submit" class="btn ja">${htmlEsc(btnJa)}</button>
    </form>
    <form method="post" action-xhr="${htmlEsc(actieEndpoint)}">
      <input type="hidden" name="codeId" value="${htmlEsc(o.codeId)}" />
      <input type="hidden" name="doel" value="nee" />
      <input type="hidden" name="token" value="${htmlEsc(o.tokenNee || '')}" />
      <button type="submit" class="btn nee">${htmlEsc(btnNee)}</button>
    </form>
    <a class="link" href="${htmlEsc(sessiesUrl)}">${htmlEsc(btnSessies)}</a>
  </div>
</body>
</html>`;

  return {
    onderwerp,
    afzenderNaamGecodeerd,
    afzenderAdres: EMAIL_AFZENDER_ADRES,
    tekstLichaam,
    htmlLichaam,
    ampHtmlLichaam,
    sessiesUrl,
    accent: beleid.accent,
  };
}

/** Окремий тривожний шаблон без коду на стару адресу пошти при запиті email_wijzigen (1 година на скасування, ADR-001 §7.2, §10.5). */
export function bouwOudeEmailWaarschuwingSjabloon(o: {
  taal: 'uk' | 'nl';
  gemaskeerdeNieuweEmail: string;
  tijdTekst: string;
  annuleerUrl: string;
  afzenderNaam?: string;
}): Omit<GebouwdEmailSjabloon, 'ampHtmlLichaam'> {
  const taal: 'uk' | 'nl' = o.taal === 'nl' ? 'nl' : 'uk';
  const onderwerp =
    taal === 'nl'
      ? 'Mijn Ruimte: uw e-mailadres wordt over 1 uur gewijzigd'
      : 'Мій простір: адресу пошти буде змінено через 1 годину';
  valideerKopWaarde(onderwerp, 'Subject');
  const annuleerUrl = valideerKopWaarde(o.annuleerUrl, 'annuleerUrl');
  const sessiesUrl = canoniekeSessiesUrl();
  const merk = taal === 'nl' ? EMAIL_AFZENDER_NAAM_STANDAARD.nl : EMAIL_AFZENDER_NAAM_STANDAARD.uk;
  const nieuwMask = String(o.gemaskeerdeNieuweEmail || '***').slice(0, 120);
  const tijd = String(o.tijdTekst || new Date().toISOString()).slice(0, 80);

  const titel =
    taal === 'nl'
      ? 'Uw e-mailadres wordt over 1 uur gewijzigd'
      : 'Адресу пошти буде змінено через 1 годину';
  const uitleg =
    taal === 'nl'
      ? `Er is een aanvraag ingediend om het primaire e-mailadres van uw account te wijzigen naar ${nieuwMask} (${tijd}). De wijziging wordt pas na 1 uur afkoelingstijd definitief.`
      : `Подано запит на зміну основної електронної адреси вашого облікового запису на ${nieuwMask} (${tijd}). Зміна набуде чинності лише після 1-годинного вікна охолодження.`;
  const btnAnnuleer =
    taal === 'nl'
      ? 'Wijziging annuleren en sessies blokkeren'
      : 'Скасувати зміну та заблокувати сесії';

  const tekstLichaam = [
    `${merk} — ${titel}`,
    '',
    uitleg,
    '',
    `${btnAnnuleer}: ${annuleerUrl}`,
    `${taal === 'nl' ? 'Mijn apparaten' : 'Мої пристрої'}: ${sessiesUrl}`,
  ].join('\n');

  const htmlLichaam = `<!doctype html>
<html lang="${taal}">
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /><title>${htmlEsc(titel)}</title></head>
<body style="margin:0;padding:16px;background:#fef2f2;color:#0f172a;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:480px;margin:0 auto;background:#ffffff;border:1px solid #fca5a5;border-top:4px solid #b91c1c;border-radius:12px;">
    <tr><td style="padding:20px;">
      <strong style="font-size:16px;color:#0f172a;">${htmlEsc(merk)}</strong>
      <h1 style="margin:12px 0 8px 0;font-size:20px;color:#991b1b;">${htmlEsc(titel)}</h1>
      <p style="margin:0 0 18px 0;font-size:14px;line-height:1.5;color:#334155;">${htmlEsc(uitleg)}</p>
      <a href="${htmlEsc(annuleerUrl)}" style="display:block;text-align:center;padding:12px 16px;background:#b91c1c;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;border-radius:8px;margin-bottom:10px;">${htmlEsc(btnAnnuleer)}</a>
      <a href="${htmlEsc(sessiesUrl)}" style="display:block;text-align:center;padding:10px 14px;background:#f1f5f9;color:#0f172a;text-decoration:none;font-weight:600;font-size:14px;border:1px solid #94a3b8;border-radius:8px;">${htmlEsc(taal === 'nl' ? 'Mijn apparaten' : 'Мої пристрої')}</a>
    </td></tr>
  </table>
</body>
</html>`;

  return {
    onderwerp,
    afzenderNaamGecodeerd: valideerEnCodeerAfzenderNaam(o.afzenderNaam, taal),
    afzenderAdres: EMAIL_AFZENDER_ADRES,
    tekstLichaam,
    htmlLichaam,
    sessiesUrl,
    accent: 'rood',
  };
}

// ------------------------------------------------------------------------------------------------ перевірка одруківок доменів пошти (§9.3)
const BEKENDE_TYPFOTEN: Readonly<Record<string, string>> = Object.freeze({
  'gmial.com': 'gmail.com',
  'gamil.com': 'gmail.com',
  'gnail.com': 'gmail.com',
  'gmail.co': 'gmail.com',
  'gmail.con': 'gmail.com',
  'ukr.nte': 'ukr.net',
  'ukrt.net': 'ukr.net',
  'outlok.com': 'outlook.com',
  'oultook.com': 'outlook.com',
  'hotmial.com': 'hotmail.com',
  'hotmal.com': 'hotmail.com',
  'iclod.com': 'icloud.com',
  'icoud.com': 'icloud.com',
  'tarasevich.com': 'tarasevych.com',
  'tarasevyc.com': 'tarasevych.com',
});

const POPULAIRE_DOMEINEN: readonly string[] = Object.freeze([
  'gmail.com',
  'ukr.net',
  'outlook.com',
  'hotmail.com',
  'icloud.com',
  'tarasevych.com',
  'proton.me',
  'protonmail.com',
  'yahoo.com',
  'telenet.be',
  'proximus.be',
]);

function levenshteinAfstand(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const rij = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let vorige = i;
    for (let j = 1; j <= b.length; j++) {
      const kosten = a[i - 1] === b[j - 1] ? 0 : 1;
      const huidige = Math.min(rij[j] + 1, vorige + 1, rij[j - 1] + kosten);
      rij[j - 1] = vorige;
      vorige = huidige;
    }
    rij[b.length] = vorige;
  }
  return rij[b.length];
}

export type EmailTypfoutControle = {
  heeftTypfout: boolean;
  voorgesteldEmail: string | null;
  voorgesteldDomein: string | null;
  afstand: number;
};

/** М’яка перевірка домену пошти на типові одруківки (словник + відстань Левенштейна <= 2, ADR-001 §9.3). */
export function controleerEmailDomeinTypfout(email: string): EmailTypfoutControle {
  const schoon = String(email || '').trim().toLowerCase();
  const at = schoon.lastIndexOf('@');
  if (at <= 0 || at === schoon.length - 1) {
    return { heeftTypfout: false, voorgesteldEmail: null, voorgesteldDomein: null, afstand: 0 };
  }
  const lokaal = schoon.slice(0, at);
  const domein = schoon.slice(at + 1);
  if (POPULAIRE_DOMEINEN.includes(domein)) {
    return { heeftTypfout: false, voorgesteldEmail: null, voorgesteldDomein: null, afstand: 0 };
  }
  const uitWoordenboek = BEKENDE_TYPFOTEN[domein];
  if (uitWoordenboek) {
    return {
      heeftTypfout: true,
      voorgesteldEmail: `${lokaal}@${uitWoordenboek}`,
      voorgesteldDomein: uitWoordenboek,
      afstand: Math.max(1, levenshteinAfstand(domein, uitWoordenboek)),
    };
  }
  let besteDomein: string | null = null;
  let besteAfstand = 99;
  for (const kandidaat of POPULAIRE_DOMEINEN) {
    if (Math.abs(kandidaat.length - domein.length) > 2) continue;
    const d = levenshteinAfstand(domein, kandidaat);
    if (d > 0 && d <= 2 && d < besteAfstand) {
      besteAfstand = d;
      besteDomein = kandidaat;
    }
  }
  if (besteDomein) {
    return {
      heeftTypfout: true,
      voorgesteldEmail: `${lokaal}@${besteDomein}`,
      voorgesteldDomein: besteDomein,
      afstand: besteAfstand,
    };
  }
  return { heeftTypfout: false, voorgesteldEmail: null, voorgesteldDomein: null, afstand: 0 };
}
