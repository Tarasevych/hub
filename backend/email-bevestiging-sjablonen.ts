// ADR-001 (Етап 3, §3.2, §4.2–4.3): двомовні шаблони листів підтвердження (uk/nl),
// multipart/alternative (text/plain -> text/x-amp-html -> text/html), маскування коду 12**89
// та єдиний брендинг «Мій простір» / «Mijn Ruimte» без важких зовнішніх зображень.
import {
  EMAIL_AFZENDER_ADRES,
  EMAIL_AFZENDER_NAAM_STANDAARD,
  valideerEnCodeerAfzenderNaam,
  valideerKopWaarde,
} from './email-bevestiging-bezorging';
import { canoniekeEmailActieBasis } from './email-bevestiging-kern';

export type EmailSjabloonInvoer = {
  taal: 'uk' | 'nl';
  code: string;
  codeId: string;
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
};

const htmlEsc = (s: string): string =>
  String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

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
  const ttl = Math.max(1, Math.min(60, Number(o.ttlMinuten || 10)));
  const sessiesUrl = canoniekeSessiesUrl();
  const locatie = String(o.locatieTekst || (taal === 'nl' ? 'Onbekende locatie' : 'Невідоме місце')).slice(0, 120);
  const apparaat = String(o.apparaatTekst || (taal === 'nl' ? 'Onbekende browser' : 'Невідомий браузер')).slice(0, 120);
  const tijd = String(o.tijdTekst || new Date().toISOString()).slice(0, 80);
  const urlJa = valideerKopWaarde(o.urlJa, 'urlJa');
  const urlNee = valideerKopWaarde(o.urlNee, 'urlNee');

  // Тема листа без коду за замовчуванням; код у темі лише за свідомою згодою користувача (ADR-001 §4.2).
  const basisOnderwerp =
    taal === 'nl'
      ? 'Bevestigingscode voor aanmelden bij Mijn Ruimte'
      : 'Код підтвердження входу в «Мій простір»';
  const onderwerp = o.toonCodeInOnderwerp === true ? `${code} — ${basisOnderwerp}` : basisOnderwerp;
  valideerKopWaarde(onderwerp, 'Subject');

  const afzenderNaamGecodeerd = valideerEnCodeerAfzenderNaam(o.afzenderNaam, taal);
  const merk = taal === 'nl' ? EMAIL_AFZENDER_NAAM_STANDAARD.nl : EMAIL_AFZENDER_NAAM_STANDAARD.uk;

  const tekstLichaam =
    taal === 'nl'
      ? [
          `${merk} — Aanmeldbevestiging`,
          '',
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
          'Deel deze code met niemand. Als u niet probeerde aan te melden, kies dan «Dit ben ik niet».',
        ].join('\n')
      : [
          `${merk} — Підтвердження входу`,
          '',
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
          'Нікому не передавайте цей код. Якщо ви не намагалися увійти — натисніть «Це не я».',
        ].join('\n');

  const titelHtml = taal === 'nl' ? 'Bevestig uw aanmelding' : 'Підтвердьте вхід';
  const subTekst =
    taal === 'nl'
      ? `Gebruik deze eenmalige code op het aanmeldscherm. Geldig gedurende ${ttl} minuten.`
      : `Введіть цей одноразовий код на сторінці входу. Код дійсний протягом ${ttl} хвилин.`;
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
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:480px;margin:0 auto;background:#ffffff;border:1px solid #cbd5e1;border-radius:12px;">
    <tr>
      <td style="padding:20px 20px 12px 20px;border-bottom:1px solid #e2e8f0;">
        <strong style="font-size:16px;color:#0f172a;">${htmlEsc(merk)}</strong>
      </td>
    </tr>
    <tr>
      <td style="padding:20px;">
        <h1 style="margin:0 0 8px 0;font-size:20px;line-height:1.3;color:#0f172a;">${htmlEsc(titelHtml)}</h1>
        <p style="margin:0 0 16px 0;font-size:14px;line-height:1.5;color:#334155;">${htmlEsc(subTekst)}</p>
        <div style="margin:16px 0;padding:16px;background:#f1f5f9;border:1px solid #94a3b8;border-radius:10px;text-align:center;">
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
              <a href="${htmlEsc(urlJa)}" style="display:block;text-align:center;padding:12px 16px;background:#1d4ed8;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;border-radius:8px;">${htmlEsc(btnJa)}</a>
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
    .kaart{max-width:480px;margin:0 auto;background:#ffffff;border:1px solid #cbd5e1;border-radius:12px;padding:20px}
    .code{margin:16px 0;padding:16px;background:#f1f5f9;border:1px solid #94a3b8;border-radius:10px;text-align:center;font-size:32px;font-weight:700;letter-spacing:6px}
    .btn{display:block;width:100%;padding:12px 16px;border:0;border-radius:8px;font-size:15px;font-weight:600;cursor:pointer;margin-bottom:10px}
    .ja{background:#1d4ed8;color:#ffffff}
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
  };
}
