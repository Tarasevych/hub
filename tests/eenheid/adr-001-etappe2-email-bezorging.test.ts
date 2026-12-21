import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

const testen: Array<{ naam: string; fn: () => void | Promise<void> }> = [];
const test = (naam: string, fn: () => void | Promise<void>) => { testen.push({ naam, fn }); };

import { agentRouteVerboden } from '../../backend/agent-namens';
import {
  bouwMultipartAlternatiefMime,
  cloudflareWorkerAdapter,
  controleerSmtpTlsBeleid,
  EMAIL_AFZENDER_ADRES,
  localSmtpAdapter,
  netcupSmtpAdapter,
  ontsleutelEmailVeld,
  valideerEnCodeerAfzenderNaam,
  valideerKopWaarde,
  versleutelEmailVeld,
  verzendMetFallback,
  type EmailBezorgOpdracht,
  type EmailProfielInvoer,
} from '../../backend/email-bevestiging-bezorging';
import {
  berekenBlokkadeEscalatie,
  berekenEmailIpHash,
  EMAIL_CODE_BLOKKADE_STAPPEN_MIN,
  EmailCodeLimietBeheer,
  maakEmailActieTokenPaar,
} from '../../backend/email-bevestiging-dienst';
import {
  verifieerEmailUrlTokenHash,
  verifieerWorkerVerzoekHmac,
} from '../../backend/email-bevestiging-kern';

const wortel = process.cwd();
const lees = (rel: string) => readFileSync(path.join(wortel, rel), 'utf8');

function metTijdelijkeSleutels<T>(fn: () => T | Promise<T>): Promise<T> {
  const oudH1 = process.env.EMAIL_CODE_HMAC_PEPPER_V1;
  const oudE1 = process.env.EMAIL_CODE_ENC_KEY_V1;
  const oudH2 = process.env.EMAIL_CODE_HMAC_PEPPER_V2;
  const oudE2 = process.env.EMAIL_CODE_ENC_KEY_V2;
  process.env.EMAIL_CODE_HMAC_PEPPER_V1 = randomBytes(32).toString('hex');
  process.env.EMAIL_CODE_ENC_KEY_V1 = randomBytes(32).toString('hex');
  delete process.env.EMAIL_CODE_HMAC_PEPPER_V2;
  delete process.env.EMAIL_CODE_ENC_KEY_V2;
  const herstel = () => {
    if (oudH1 === undefined) delete process.env.EMAIL_CODE_HMAC_PEPPER_V1; else process.env.EMAIL_CODE_HMAC_PEPPER_V1 = oudH1;
    if (oudE1 === undefined) delete process.env.EMAIL_CODE_ENC_KEY_V1; else process.env.EMAIL_CODE_ENC_KEY_V1 = oudE1;
    if (oudH2 === undefined) delete process.env.EMAIL_CODE_HMAC_PEPPER_V2; else process.env.EMAIL_CODE_HMAC_PEPPER_V2 = oudH2;
    if (oudE2 === undefined) delete process.env.EMAIL_CODE_ENC_KEY_V2; else process.env.EMAIL_CODE_ENC_KEY_V2 = oudE2;
  };
  return Promise.resolve().then(fn).finally(herstel);
}

const basisOpdracht = (over: Partial<EmailBezorgOpdracht> = {}): EmailBezorgOpdracht => ({
  wachtrijId: '11111111-1111-4111-8111-111111111111',
  ownerId: 'owner-1',
  context: 'nieuw_apparaat',
  codeId: '22222222-2222-4222-8222-222222222222',
  ontvanger: 'eigenaar@example.com',
  eigenaarAdresBevestigd: true,
  onderwerp: 'Код підтвердження входу',
  tekstLichaam: 'Ваш код: 123456',
  htmlLichaam: '<p>Ваш код: <strong>123456</strong></p>',
  taal: 'uk',
  ...over,
});

const drieProfielen = (): EmailProfielInvoer[] => [
  {
    id: 'netcup_smtp_relay',
    prioriteit: 1,
    actief: true,
    alleenEigenaarAdressen: false,
    requireTLS: true,
    rejectUnauthorized: true,
    config: { host: 'smtp.netcup.example', poort: 587, versleuteling: 'starttls', requireTLS: true, rejectUnauthorized: true },
  },
  {
    id: 'local_smtp_relay',
    prioriteit: 2,
    actief: true,
    alleenEigenaarAdressen: true,
    requireTLS: true,
    rejectUnauthorized: true,
    config: { host: '127.0.0.1', poort: 587, versleuteling: 'starttls', requireTLS: true, rejectUnauthorized: true },
  },
  {
    id: 'cloudflare_worker_email',
    prioriteit: 3,
    actief: true,
    alleenEigenaarAdressen: true,
    requireTLS: true,
    rejectUnauthorized: true,
    config: { url: 'https://email-worker.example.workers.dev/send', hmacGeheim: randomBytes(32).toString('hex') },
  },
];

test('Етап 2.1: захист заголовків MIME від CRLF/NEL, RFC 2047 та порядок частин multipart/alternative', () => {
  assert.throws(() => valideerKopWaarde('test\r\nBcc: evil@example.com', 'Subject'), /EMAIL_KOP_INJECTIE_VERBODEN/);
  assert.throws(() => valideerKopWaarde('test\u0085evil', 'To'), /EMAIL_KOP_INJECTIE_VERBODEN/);
  assert.throws(() => valideerEnCodeerAfzenderNaam('A'.repeat(65)), /EMAIL_AFZENDER_NAAM_TE_LANG/);
  assert.throws(() => valideerEnCodeerAfzenderNaam('Назва <evil>'), /EMAIL_AFZENDER_NAAM_ONGELDIG/);

  const naamUk = valideerEnCodeerAfzenderNaam('Мій простір', 'uk');
  assert.match(naamUk, /^=\?UTF-8\?B\?[A-Za-z0-9+/=]+\?=$/);

  const { rawMime, fromHeader } = bouwMultipartAlternatiefMime(
    basisOpdracht({ ampHtmlLichaam: '<html amp4email><body>AMP</body></html>' }),
  );
  assert.ok(fromHeader.includes(`<${EMAIL_AFZENDER_ADRES}>`));
  const idxPlain = rawMime.indexOf('Content-Type: text/plain');
  const idxAmp = rawMime.indexOf('Content-Type: text/x-amp-html');
  const idxHtml = rawMime.indexOf('Content-Type: text/html');
  assert.ok(idxPlain > 0 && idxAmp > idxPlain && idxHtml > idxAmp, 'Порядок частин має бути text/plain -> text/x-amp-html -> text/html');
});

test('Етап 2.2: суворе дотримання requireTLS: true та rejectUnauthorized: true на SMTP-адаптерах', async () => {
  assert.throws(
    () => controleerSmtpTlsBeleid({ host: '127.0.0.1', poort: 587, versleuteling: 'starttls', requireTLS: false as never, rejectUnauthorized: true }),
    /EMAIL_TLS_VERPLICHT/,
  );
  assert.throws(
    () => controleerSmtpTlsBeleid({ host: '127.0.0.1', poort: 587, versleuteling: 'starttls', requireTLS: true, rejectUnauthorized: false as never }),
    /EMAIL_TLS_CERT_VERPLICHT/,
  );

  const onveiligProfiel: EmailProfielInvoer = {
    id: 'netcup_smtp_relay',
    prioriteit: 1,
    actief: true,
    alleenEigenaarAdressen: false,
    requireTLS: false,
    rejectUnauthorized: true,
    config: null,
  };
  const r1 = await netcupSmtpAdapter(onveiligProfiel, basisOpdracht(), 'MIME');
  assert.equal(r1.ok, false);
  if (!r1.ok) assert.equal(r1.fout, 'EMAIL_TLS_VERPLICHT');

  const r2 = await localSmtpAdapter({ ...onveiligProfiel, id: 'local_smtp_relay', alleenEigenaarAdressen: true }, basisOpdracht(), 'MIME');
  assert.equal(r2.ok, false);
  if (!r2.ok) assert.equal(r2.fout, 'EMAIL_TLS_VERPLICHT');
});

test('Етап 2.3: заборона переходу на local_smtp_relay та cloudflare_worker_email для зовнішніх одержувачів', async () => {
  const aangeroepen: string[] = [];
  const meldingen: string[] = [];
  const uit = await verzendMetFallback(
    drieProfielen(),
    basisOpdracht({ ontvanger: 'extern@example.org', eigenaarAdresBevestigd: false }),
    {
      audit: async () => undefined,
      meldEigenaar: async (m) => { meldingen.push(m.titel); },
      adapters: {
        netcup_smtp_relay: async () => { aangeroepen.push('netcup_smtp_relay'); return { ok: false, fout: 'SMTP_DOWN', provider: 'netcup_smtp_relay' }; },
        local_smtp_relay: async () => { aangeroepen.push('local_smtp_relay'); return { ok: true, provider: 'local_smtp_relay' }; },
        cloudflare_worker_email: async () => { aangeroepen.push('cloudflare_worker_email'); return { ok: true, provider: 'cloudflare_worker_email' }; },
      },
    },
  );
  assert.equal(uit.ok, false);
  assert.deepEqual(aangeroepen, ['netcup_smtp_relay'], 'Запасні профілі власника не мають викликатися для зовнішнього одержувача');
  assert.equal(uit.overgeslagen.length, 2);
  assert.ok(meldingen.length >= 1, 'Власник має отримати сповіщення про збій доставки');

  const directLocal = await localSmtpAdapter(drieProfielen()[1], basisOpdracht({ eigenaarAdresBevestigd: false }), 'MIME');
  assert.equal(directLocal.ok, false);
  if (!directLocal.ok) assert.equal(directLocal.fout, 'LOCAL_SMTP_ALLEEN_EIGENAAR_ADRES');

  const directCf = await cloudflareWorkerAdapter(drieProfielen()[2], basisOpdracht({ eigenaarAdresBevestigd: false }), 'MIME');
  assert.equal(directCf.ok, false);
  if (!directCf.ok) assert.equal(directCf.fout, 'CLOUDFLARE_WORKER_ALLEEN_EIGENAAR_ADRES');
});

test('Етап 2.4: автоматичний fallback із fail-closed аудитом, сповіщенням власника та HMAC-підписом Cloudflare Worker', async () => {
  const volgorde: string[] = [];
  const auditActies: string[] = [];
  const meldingen: Array<{ titel: string; bericht: string }> = [];

  // 1) Успішний перехід netcup -> local_smtp_relay для підтвердженої адреси власника (аудит ПЕРЕД надсиланням).
  const okLocal = await verzendMetFallback(drieProfielen(), basisOpdracht({ eigenaarAdresBevestigd: true }), {
    audit: async (g) => { volgorde.push(`audit:${g.action}`); auditActies.push(g.action); },
    meldEigenaar: async (m) => { meldingen.push(m); },
    adapters: {
      netcup_smtp_relay: async () => { volgorde.push('send:netcup'); return { ok: false, fout: 'NETCUP_TIMEOUT', provider: 'netcup_smtp_relay' }; },
      local_smtp_relay: async () => { volgorde.push('send:local'); return { ok: true, provider: 'local_smtp_relay' }; },
    },
  });
  assert.equal(okLocal.ok, true);
  assert.equal(okLocal.gebruiktProfiel, 'local_smtp_relay');
  assert.equal(okLocal.fallbackGebruikt, true);
  assert.ok(volgorde.indexOf('audit:aanmelden.email-code.fallback') < volgorde.indexOf('send:local'), 'Fail-closed аудит має виконатися ДО надсилання через local_smtp_relay');
  assert.ok(meldingen.some((m) => m.bericht.includes('Received')), 'Сповіщення про local_smtp_relay має попереджати про заголовок Received');

  // 2) Fail-closed: якщо auditToevoegen падає, local_smtp_relay НЕ викликається взагалі!
  let localCalled = false;
  const failClosed = await verzendMetFallback(drieProfielen(), basisOpdracht({ eigenaarAdresBevestigd: true }), {
    audit: async () => { throw new Error('AUDIT_DB_DOWN'); },
    meldEigenaar: async () => undefined,
    adapters: {
      netcup_smtp_relay: async () => ({ ok: false, fout: 'NETCUP_DOWN', provider: 'netcup_smtp_relay' }),
      local_smtp_relay: async () => { localCalled = true; return { ok: true, provider: 'local_smtp_relay' }; },
    },
  });
  assert.equal(failClosed.ok, false);
  assert.equal(failClosed.fout, 'EMAIL_AUDIT_MISLUKT_FAIL_CLOSED');
  assert.equal(localCalled, false, 'При збої аудиту перехід на local_smtp_relay суворо заборонений');

  // 3) Перехід до 3-го профілю cloudflare_worker_email + перевірка HMAC-підпису запиту.
  const profielen = drieProfielen();
  const cfGeheim = (profielen[2].config as { hmacGeheim: string }).hmacGeheim;
  let geverifieerdHmac = false;
  const okCf = await verzendMetFallback(profielen, basisOpdracht({ eigenaarAdresBevestigd: true }), {
    audit: async () => undefined,
    meldEigenaar: async () => undefined,
    adapters: {
      netcup_smtp_relay: async () => ({ ok: false, fout: 'NETCUP_DOWN', provider: 'netcup_smtp_relay' }),
      local_smtp_relay: async () => ({ ok: false, fout: 'LOCAL_DOWN', provider: 'local_smtp_relay' }),
    },
    fetchFn: (async (_url: unknown, init?: RequestInit) => {
      const h = (init?.headers || {}) as Record<string, string>;
      geverifieerdHmac = verifieerWorkerVerzoekHmac(cfGeheim, h['X-MR-Timestamp'], String(init?.body || ''), h['X-MR-Signature']);
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }) as unknown as typeof fetch,
  });
  assert.equal(okCf.ok, true);
  assert.equal(okCf.gebruiktProfiel, 'cloudflare_worker_email');
  assert.equal(geverifieerdHmac, true, 'Запит до Cloudflare Worker має бути підписаний валідним HMAC-SHA-256');
});

test('Етап 2.5: ліміти без спільної глобальної квоти, /64 IPv6 та недоторканний резерв власника', () => {
  const lim = new EmailCodeLimietBeheer();
  const t0 = 1_760_000_000_000;

  // 1) Невідомий IPv6 /64 вичерпує per-IP ліміт (5 запитів/хв для різних користувачів у тій самій /64-підмережі).
  for (let i = 0; i < 5; i += 1) {
    const r = lim.controleerEnRegistreer({
      userId: `gast-${i}`,
      ip: `2001:db8:abcd:0012::${i + 1}`,
      isEigenaar: false,
      vertrouwdApparaat: false,
      nu: t0 + i * 100,
    });
    assert.equal(r.ok, true);
  }
  const blokIp = lim.controleerEnRegistreer({
    userId: 'gast-6',
    ip: '2001:db8:abcd:0012::ff',
    isEigenaar: false,
    vertrouwdApparaat: false,
    nu: t0 + 1000,
  });
  assert.equal(blokIp.ok, false);
  if (!blokIp.ok) assert.equal(blokIp.reden, 'IP_LIMIET');

  // 2) Навіть після атаки з того самого IP, власник із довіреним пристроєм отримує недоторканний резерв!
  const eigenaarOk = lim.controleerEnRegistreer({
    userId: 'owner-1',
    ip: '2001:db8:abcd:0012::ff',
    isEigenaar: true,
    vertrouwdApparaat: true,
    nu: t0 + 2000,
  });
  assert.equal(eigenaarOk.ok, true);
  if (eigenaarOk.ok) assert.equal(eigenaarOk.emmer, 'eigenaar_reserve');

  // 3) 1 код на хвилину на один обліковий запис.
  const teSnel = lim.controleerEnRegistreer({
    userId: 'owner-1',
    ip: '2001:db8:abcd:0012::ff',
    isEigenaar: true,
    vertrouwdApparaat: true,
    nu: t0 + 10_000,
  });
  assert.equal(teSnel.ok, false);
  if (!teSnel.ok) assert.equal(teSnel.reden, 'ACCOUNT_COOLDOWN');

  // 4) Жодного імунітету лише за адресою власника без довіреного пристрою!
  const nepEigenaar = lim.controleerEnRegistreer({
    userId: 'owner-2',
    ip: '2001:db8:abcd:0012::aa',
    isEigenaar: true,
    vertrouwdApparaat: false,
    nu: t0 + 3000,
  });
  assert.equal(nepEigenaar.ok, false);
  if (!nepEigenaar.ok) assert.equal(nepEigenaar.reden, 'IP_LIMIET');
});

test('Етап 2.6: експоненціальне блокування (30 хв -> 1..16 год -> стеля 24 год із ручним розблокуванням)', () => {
  assert.deepEqual([...EMAIL_CODE_BLOKKADE_STAPPEN_MIN], [30, 60, 120, 240, 480, 960, 1440]);
  const nu = 1_760_000_000_000;
  for (let niveau = 0; niveau < 7; niveau += 1) {
    const e = berekenBlokkadeEscalatie(niveau, nu);
    assert.equal(e.niveau, niveau + 1);
    assert.equal(e.duurMinuten, EMAIL_CODE_BLOKKADE_STAPPEN_MIN[niveau]);
    assert.equal(e.handmatigVereist, niveau === 6);
    assert.equal(e.geblokkeerdTot.getTime(), nu + e.duurMinuten * 60_000);
  }
  const bovenPlafond = berekenBlokkadeEscalatie(99, nu);
  assert.equal(bovenPlafond.niveau, 7);
  assert.equal(bovenPlafond.duurMinuten, 1440);
  assert.equal(bovenPlafond.handmatigVereist, true);
});

test('Етап 2.7: підписані одноразові URL-токени (256 біт, 43 символи Base64Url) та шифрування полів черги', async () => {
  await metTijdelijkeSleutels(() => {
    const verlooptOp = new Date(Date.now() + 10 * 60 * 1000);
    const paar = maakEmailActieTokenPaar({ codeId: '33333333-3333-4333-8333-333333333333', verlooptOp });
    assert.match(paar.tokenJa, /^[A-Za-z0-9_-]{43}$/);
    assert.match(paar.tokenNee, /^[A-Za-z0-9_-]{43}$/);
    assert.notEqual(paar.tokenJa, paar.tokenNee);
    assert.match(paar.tokenJaHash, /^[0-9a-f]{64}$/);
    assert.match(paar.tokenNeeHash, /^[0-9a-f]{64}$/);
    assert.ok(paar.urlJa.startsWith('https://id.tarasevych.com/email-actie?'));

    assert.equal(
      verifieerEmailUrlTokenHash({
        doel: 'email_actie_ja',
        id: '33333333-3333-4333-8333-333333333333',
        verlooptOpIso: verlooptOp.toISOString(),
        token: paar.tokenJa,
        verwachtHash: paar.tokenJaHash,
        keyVersion: paar.keyVersion,
      }),
      true,
    );
    // Інша мета не проходить перевірку.
    assert.equal(
      verifieerEmailUrlTokenHash({
        doel: 'email_actie_nee',
        id: '33333333-3333-4333-8333-333333333333',
        verlooptOpIso: verlooptOp.toISOString(),
        token: paar.tokenJa,
        verwachtHash: paar.tokenJaHash,
        keyVersion: paar.keyVersion,
      }),
      false,
    );

    // /64-нормалізація IPv6 для ip_hash
    const h1 = berekenEmailIpHash('2001:db8:1234:5678::1');
    const h2 = berekenEmailIpHash('2001:db8:1234:5678::9999');
    assert.equal(h1, h2);
    assert.match(h1, /^[0-9a-f]{64}$/);

    // Шифрування поля черги AES-256-GCM
    const { enc } = versleutelEmailVeld('email-wachtrij:v1:u1:c1', 'owner@example.com');
    assert.equal(ontsleutelEmailVeld('email-wachtrij:v1:u1:c1', enc), 'owner@example.com');
    assert.equal(ontsleutelEmailVeld('email-wachtrij:v1:u2:c1', enc), null);
  });
});

test('Етап 2.8: Cloudflare Worker, реєстрація маршрутів, AGENT_VERBODEN, step-up та атомарне погашення', () => {
  assert.ok(existsSync(path.join(wortel, 'infra/cloudflare-email-worker/src/index.ts')));
  assert.ok(existsSync(path.join(wortel, 'infra/cloudflare-email-worker/wrangler.toml')));
  const workerCode = lees('infra/cloudflare-email-worker/src/index.ts');
  assert.match(workerCode, /EMAIL_WORKER_HMAC_SECRET/);
  assert.match(workerCode, /VERIFIED_OWNER_EMAILS/);
  assert.match(workerCode, /bevestiging\.id\.tarasevych\.com/);

  assert.equal(agentRouteVerboden('GET /api/owner/email-bevestiging/status'), true);
  assert.equal(agentRouteVerboden('POST /api/owner/email-bevestiging/blokkades/ontgrendelen'), true);

  const idx = lees('backend/index.ts');
  assert.match(idx, /emailBevestigingRoutes/);

  const dienst = lees('backend/email-bevestiging-dienst.ts');
  assert.match(dienst, /UPDATE app\.email_aanmeld_codes[\s\S]*SET gebruikt_op = now\(\), code_enc = NULL[\s\S]*RETURNING/);
  assert.match(dienst, /token_ja_hash = NULL,[\s\S]*token_nee_hash = NULL/);

  const stapDesc = lees('shared/stap-op-beschrijving.ts');
  assert.ok(stapDesc.includes('email-bevestiging\\/blokkades\\/ontgrendelen'));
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
  console.log(`${testen.length - mislukt}/${testen.length} geslaagd (adr-001-etappe2-email-bezorging)`);
  return mislukt > 0 ? 1 : 0;
}
