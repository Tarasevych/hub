import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

const testen: Array<{ naam: string; fn: () => void | Promise<void> }> = [];
const test = (naam: string, fn: () => void | Promise<void>) => { testen.push({ naam, fn }); };

import {
  bouwEmailActieHtml,
  EMAIL_ACTIE_AANVAL_DREMPEL,
  EMAIL_ACTIE_CSP,
  EmailActieAanvalMonitor,
  toonEmailCodeOpAanvraag,
} from '../../backend/email-bevestiging-actie';
import { bouwMultipartAlternatiefMime, EMAIL_AFZENDER_ADRES } from '../../backend/email-bevestiging-bezorging';
import {
  bouwBevestigingsEmailSjabloon,
  canoniekeSessiesUrl,
  maskeerEmailCode,
} from '../../backend/email-bevestiging-sjablonen';

const wortel = process.cwd();
const lees = (rel: string) => readFileSync(path.join(wortel, rel), 'utf8');

test('Етап 3.1: двомовні шаблони листів (uk/nl), порядок multipart/alternative та тема без коду за замовчуванням', () => {
  const uk = bouwBevestigingsEmailSjabloon({
    taal: 'uk',
    code: '482915',
    codeId: '11111111-1111-4111-8111-111111111111',
    tijdTekst: '21.12.2026 06:30 UTC+1',
    locatieTekst: 'Антверпен, Бельгія',
    apparaatTekst: 'Chrome / Android',
    urlJa: 'https://id.tarasevych.com/email-actie?id=11111111-1111-4111-8111-111111111111&doel=ja&t=abc',
    urlNee: 'https://id.tarasevych.com/email-actie?id=11111111-1111-4111-8111-111111111111&doel=nee&t=def',
  });
  assert.equal(uk.afzenderAdres, EMAIL_AFZENDER_ADRES);
  assert.equal(uk.sessiesUrl, canoniekeSessiesUrl());
  assert.ok(!uk.onderwerp.includes('482915'), 'Типово тема листа не має містити 6-значний код');
  assert.ok(uk.tekstLichaam.includes('482915'));
  assert.ok(uk.htmlLichaam.includes('Це я') && uk.htmlLichaam.includes('Це не я') && uk.htmlLichaam.includes('Мої пристрої'));
  assert.ok(uk.ampHtmlLichaam.includes('⚡4email') && uk.ampHtmlLichaam.includes('https://cdn.ampproject.org/v0.js'));

  const nlMetCode = bouwBevestigingsEmailSjabloon({
    taal: 'nl',
    code: '482915',
    codeId: '11111111-1111-4111-8111-111111111111',
    tijdTekst: '21-12-2026 06:30 UTC+1',
    urlJa: 'https://id.tarasevych.com/email-actie?id=11111111-1111-4111-8111-111111111111&doel=ja&t=abc',
    urlNee: 'https://id.tarasevych.com/email-actie?id=11111111-1111-4111-8111-111111111111&doel=nee&t=def',
    toonCodeInOnderwerp: true,
  });
  assert.ok(nlMetCode.onderwerp.includes('482915'), 'Лише після явного ввімкнення код може бути в темі Subject');
  assert.ok(nlMetCode.htmlLichaam.includes('Dit ben ik') && nlMetCode.htmlLichaam.includes('Dit ben ik niet'));

  const { rawMime } = bouwMultipartAlternatiefMime({
    ownerId: 'u1',
    context: 'nieuw_apparaat',
    ontvanger: 'user@example.com',
    eigenaarAdresBevestigd: false,
    onderwerp: uk.onderwerp,
    tekstLichaam: uk.tekstLichaam,
    htmlLichaam: uk.htmlLichaam,
    ampHtmlLichaam: uk.ampHtmlLichaam,
    taal: 'uk',
  });
  const iPlain = rawMime.indexOf('Content-Type: text/plain');
  const iAmp = rawMime.indexOf('Content-Type: text/x-amp-html');
  const iHtml = rawMime.indexOf('Content-Type: text/html');
  assert.ok(iPlain > 0 && iAmp > iPlain && iHtml > iAmp, 'Порядок частин MIME: text/plain -> text/x-amp-html -> text/html');
});

test('Етап 3.2: часткове маскування коду 12**89 та заборона show-on-demand на недовіреному пристрої', async () => {
  assert.equal(maskeerEmailCode('123489'), '12**89');
  assert.equal(maskeerEmailCode('009911'), '00**11');
  assert.equal(maskeerEmailCode('bad'), '******');

  const geweigerd = await toonEmailCodeOpAanvraag({
    userId: 'u1',
    codeId: '11111111-1111-4111-8111-111111111111',
    vertrouwdApparaat: false,
  });
  assert.equal(geweigerd.ok, false);
  if (!geweigerd.ok) {
    assert.equal(geweigerd.fout, 'VERTROUWD_APPARAAT_VEREIST');
    assert.equal(geweigerd.http, 403);
  }
});

test('Етап 3.3: безпечна сторінка GET /email-actie, суворий CSP та відсутність вбудованих скриптів', () => {
  assert.ok(EMAIL_ACTIE_CSP.includes("script-src 'self' https://cdn.ampproject.org"));
  assert.ok(!EMAIL_ACTIE_CSP.includes('unsafe-inline'));
  assert.ok(!EMAIL_ACTIE_CSP.includes('unsafe-eval'));
  assert.ok(EMAIL_ACTIE_CSP.includes("frame-ancestors 'none'"));

  const html = bouwEmailActieHtml({
    taal: 'uk',
    codeId: '11111111-1111-4111-8111-111111111111',
    doel: 'nee',
    token: 'A'.repeat(43),
  });
  assert.match(html, /<html lang="uk">/);
  assert.ok(html.includes('<form method="post" action="https://id.tarasevych.com/api/email-actie/verbruik">'));
  assert.doesNotMatch(html, /<script/i);
  assert.doesNotMatch(html, /<style/i);
  const sessiesLink = html.match(/<a href="([^"]+)">/);
  assert.ok(sessiesLink);
  const sessiesUrl = new URL(sessiesLink[1]);
  assert.equal(sessiesUrl.origin, 'https://id.tarasevych.com');
  assert.equal(sessiesUrl.pathname, '/sessions');
});

test('Етап 3.4: моніторинг атак (поріг 3 недійсні токени за 5 хв) із /64 IPv6 та аудитом', async () => {
  const monitor = new EmailActieAanvalMonitor();
  const auditEvents: string[] = [];
  const t0 = 1_760_000_000_000;

  assert.equal(EMAIL_ACTIE_AANVAL_DREMPEL, 3);
  const r1 = await monitor.registreerOngeldigToken({ doelSleutel: 'code-1', ip: '2001:db8:cafe:0001::1', nu: t0 }, async (g) => { auditEvents.push(g.action); });
  const r2 = await monitor.registreerOngeldigToken({ doelSleutel: 'code-1', ip: '2001:db8:cafe:0001::2', nu: t0 + 1000 }, async (g) => { auditEvents.push(g.action); });
  assert.equal(r1.drempelBereikt, false);
  assert.equal(r2.drempelBereikt, false);
  assert.equal(monitor.isIpVerhoogd('2001:db8:cafe:0001::99', t0 + 2000), false);

  const r3 = await monitor.registreerOngeldigToken({ doelSleutel: 'code-1', ip: '2001:db8:cafe:0001::3', nu: t0 + 2000 }, async (g) => { auditEvents.push(g.action); });
  assert.equal(r3.drempelBereikt, true);
  assert.equal(monitor.isIpVerhoogd('2001:db8:cafe:0001::ff', t0 + 3000), true);
  assert.deepEqual(auditEvents, ['aanmelden.email-code.aanval-drempel']);
});

test('Етап 3.5: тихі Telegram-сповіщення в nieuw-apparaat.ts, 3 події життєвого циклу та контроль завислого відкриття', () => {
  const berichten = lees('backend/telegram-aanmelden/berichten.ts');
  assert.ok(berichten.includes('disable_notification: true'));

  const nieuwApp = lees('backend/nieuw-apparaat.ts');
  assert.match(nieuwApp, /naarTelegrams/);
  assert.ok(nieuwApp.includes('stil: true'));

  const actie = lees('backend/email-bevestiging-actie.ts');
  assert.match(actie, /aanmelden.email-code.link-geopend/);
  assert.match(actie, /aanmelden.email-code.hangend-geopend/);
  assert.match(actie, /interval '5 minutes'/);

  const start = lees('server/start.ts');
  assert.ok(start.includes("url.pathname === '/email-actie'"));
  assert.match(start, /amp-email-sender/);
});

test('Етап 3.6: інтерфейс введення 6 цифр (WCAG 2.2 AA), вибір каналів та відсутність заглушок «Скоро»', () => {
  const invoer = lees('src/aanmelden/EmailCodeInvoer.tsx');
  assert.match(invoer, /inputMode="numeric"/);
  assert.match(invoer, /autoComplete="one-time-code"/);
  assert.match(invoer, /aria-live="polite"/);
  assert.match(invoer, /aria-label=/);
  assert.match(invoer, /lang={lang}/);
  assert.match(invoer, /<details className="mr-email-code-details"/);
  assert.doesNotMatch(invoer, /Скоро/);

  const css = lees('src/aanmelden/email-code-invoer.css');
  assert.match(css, /:focus-visible/);
  assert.doesNotMatch(css, /position:\s*fixed/);

  const kanalen = lees('src/aanmelden/EmailCodeKanalenPaneel.tsx');
  assert.ok(kanalen.includes('/api/owner/email-bevestiging/voorkeuren'));
  assert.match(kanalen, /data-email-code-conflict="1"/);
  assert.ok(kanalen.includes('12**89'));

  const weergave = lees('src/ToegangslaagWeergave.tsx');
  assert.doesNotMatch(weergave, /honest:'needs_email_contour'/);

  const panelen = lees('src/toegangslaag-panelen.tsx');
  assert.match(panelen, /EmailCodeKanalenPaneel/);

  const azg = lees('src/aanmelden/AanmeldZonderGoogle.tsx');
  assert.match(azg, /EmailCodeInvoer/);
});

test('Етап 3.7: документація піддомену bevestiging.id.tarasevych.com (SPF/DKIM/DMARC p=reject і AMP)', () => {
  assert.ok(existsSync(path.join(wortel, 'infra/email-bevestiging-dns/README.uk.md')));
  assert.ok(existsSync(path.join(wortel, 'infra/email-bevestiging-dns/dns-records.json')));
  const dns = JSON.parse(lees('infra/email-bevestiging-dns/dns-records.json')) as {
    subdomain: string;
    sender: string;
    canonicalActionHost: string;
    records: Array<{ type: string; value?: string }>;
  };
  assert.equal(dns.subdomain, 'bevestiging.id.tarasevych.com');
  assert.equal(dns.sender, 'geen-antwoord@bevestiging.id.tarasevych.com');
  assert.equal(dns.canonicalActionHost, 'https://id.tarasevych.com');
  assert.ok(dns.records.some((r) => String(r.value || '').includes('p=reject')));
});

export async function main(): Promise<number> {
  let mislukt = 0;
  for (const t of testen) {
    try {
      await t.fn();
      console.log(`  ✓ ${t.naam}`);
    } catch (e) {
      mislukt += 1;
      console.error(`  ✗ ${t.naam}:`, e);
    }
  }
  console.log(`${testen.length - mislukt}/${testen.length} geslaagd (adr-001-etappe3-email-ui-actie)`);
  return mislukt > 0 ? 1 : 0;
}
