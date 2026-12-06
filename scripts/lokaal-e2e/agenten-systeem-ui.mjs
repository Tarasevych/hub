// Оглядачева перевірка центральної системи керування агентами ШІ Mijn Ruimte (AGENTEN-001).
// Browserproef voor het centrale AI-agentenbeheersysteem op ai.tarasevych.com/agenten en mcp.tarasevych.com/agenten.
// Працює виключно локально проти тестового сервера й бази PostgreSQL (ніколи проти робочого сервера).

import pg from 'pg';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';

const pwPad = process.env.PLAYWRIGHT_CORE
  ? (process.env.PLAYWRIGHT_CORE.endsWith('.js') || process.env.PLAYWRIGHT_CORE.endsWith('.mjs')
      ? process.env.PLAYWRIGHT_CORE
      : `${process.env.PLAYWRIGHT_CORE.replace(/\/+$/, '')}/index.js`)
  : 'playwright-core';
const pwMod = await import(pwPad);
const chromium = pwMod.chromium ?? pwMod.default?.chromium;
const POORT = process.env.E2E_PROXY_PORT || '8496';
const UIT = process.env.E2E_UIT || '/tmp/pw-agenten-001';
mkdirSync(UIT, { recursive: true });

const sha = (v) => createHash('sha256').update(v).digest('hex');
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL_SYSTEM || process.env.DATABASE_URL });
const res = [];
const check = (naam, ok, info = '') => {
  res.push(Boolean(ok));
  console.log(`${ok ? 'OK  ' : 'FOUT'} ${naam}${info ? ' — ' + info : ''}`);
};

const ownerEmail = String(process.env.OWNER_EMAIL || 'e2e-agenten-eigenaar@example.test').trim().toLowerCase();
const browser = await chromium.launch({
  executablePath: '/usr/bin/google-chrome',
  args: [
    `--host-resolver-rules=MAP *.tarasevych.com 127.0.0.1:${POORT}, MAP tarasevych.com 127.0.0.1:${POORT}, MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1`,
    '--no-sandbox',
  ],
});

const nu = Date.now();
const bestaand = (await pool.query("SELECT id, data FROM app.records WHERE tbl = 'users' AND data->>'role' = 'owner' LIMIT 1")).rows[0];
const uid = bestaand ? bestaand.id : randomUUID();
const origineelOwnerData = bestaand ? bestaand.data : null;
const sid = randomUUID();
const token = randomBytes(32).toString('base64url');
const vlagVoor = (await pool.query("SELECT aan, standaard, gebruikers FROM app.feature_flags WHERE sleutel = 'agenten-systeem-v1'")).rows[0] ?? null;

if (!bestaand) {
  await pool.query('INSERT INTO app.records (tbl, id, data) VALUES ($1, $2, $3)', [
    'users',
    uid,
    {
      email: ownerEmail,
      sub: 'e2e-ag001',
      name: 'Власник Тест',
      picture: '',
      role: 'owner',
      status: 'approved',
      accessLevel: 'full',
      entitlements: ['api-platform'],
      createdAt: nu,
      updatedAt: nu,
    },
  ]);
} else {
  await pool.query(
    `UPDATE app.records
     SET data = jsonb_set(jsonb_set(data, '{email}', to_jsonb($2::text)), '{entitlements}', '["api-platform"]'::jsonb)
     WHERE tbl = 'users' AND id = $1`,
    [uid, ownerEmail],
  );
}

await pool.query('INSERT INTO app.records (tbl, id, data) VALUES ($1, $2, $3)', [
  'owner_service_sessions_v1',
  sid,
  {
    tokenHash: sha(token),
    userId: uid,
    service: 'mcp',
    sourceOrigin: 'https://mcp.tarasevych.com',
    tabHash: sha('ecosystem'),
    createdAt: nu,
    authenticatedAt: nu,
    lastSeenAt: nu,
    idleExpiresAt: nu + 864e5,
    absoluteExpiresAt: nu + 7 * 864e5,
    rotation: 0,
    version: 1,
    revocationEpoch: 0,
    ip: '198.51.100.9',
    userAgent: 'e2e-agenten-001',
    authMethod: 'google',
    scope: 'ecosystem',
  },
]);

const zetVlag = async (aan) => {
  await pool.query("UPDATE app.feature_flags SET aan = $1, standaard = $1 WHERE sleutel = 'agenten-systeem-v1'", [aan]);
  await pool.query(
    `INSERT INTO app.feature_flag_tests (user_id, sleutel, waarde, tot)
     VALUES ($1, 'agenten-systeem-v1', $2, now() + interval '10 minutes')
     ON CONFLICT (user_id, sleutel) DO UPDATE SET waarde = EXCLUDED.waarde, gezet_op = now(), tot = EXCLUDED.tot`,
    [uid, aan],
  );
};

const fouten = [];
async function maakContext(w, h, schema) {
  const ctx = await browser.newContext({
    ignoreHTTPSErrors: true,
    viewport: { width: w, height: h },
    colorScheme: schema,
    locale: 'uk-UA',
  });
  await ctx.addCookies([
    {
      name: '__Secure-tsv_ecosystem_migrated-bg2v4h',
      value: encodeURIComponent(`${sid}.${token}`),
      domain: '.tarasevych.com',
      path: '/',
      secure: true,
      httpOnly: true,
      sameSite: 'Lax',
    },
  ]);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => fouten.push('pageerror: ' + e.message.slice(0, 200)));
  p.on('console', (m) => {
    if (m.type() === 'error' && !/favicon|401|404|SSL certificate error|WebSocket/.test(m.text())) {
      fouten.push(m.text().slice(0, 200));
    }
  });
  return { ctx, p };
}

const openUrl = async (p, url) => {
  await p.goto(url, { waitUntil: 'domcontentloaded' }).catch(() => {});
  await p.waitForTimeout(2200);
};

try {
  // 1. Прапорець вимкнено (VLAG-001): API повертає 404, центральна оболонка не монтується
  await zetVlag(false);
  let { ctx, p } = await maakContext(1440, 900, 'light');
  await openUrl(p, 'https://mcp.tarasevych.com/agenten');
  const geenCentraalBijUit = (await p.locator('[data-acs-systeem="1"]').count()) === 0;
  const statusBijUit = await p.evaluate(async () => {
    const r = await fetch('/api/owner/agenten-systeem/overzicht', {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ service: 'mcp', tabContext: 'ecosystem', sourceOrigin: location.origin }),
    });
    return r.status;
  });
  check('прапорець ВИМКНЕНО: нова оболонка не активна, API відповідає 404', geenCentraalBijUit && statusBijUit === 404, `status=${statusBijUit}`);
  await ctx.close();

  // 2. Прапорець увімкнено: перевірка на mcp.tarasevych.com/agenten та ai.tarasevych.com/agenten
  await zetVlag(true);
  ({ ctx, p } = await maakContext(1440, 900, 'light'));
  await p.addInitScript(() => {
    for (const k of Object.keys(sessionStorage)) if (k.startsWith('mr-vlag:')) sessionStorage.removeItem(k);
  });

  await openUrl(p, 'https://ai.tarasevych.com/agenten');
  await p.waitForSelector('[data-acs-systeem="1"]', { timeout: 10000 }).catch(() => {});
  await p.waitForSelector('.mq-anker-rail', { timeout: 8000 }).catch(() => {});
  // Якщо класична капсула згорнута — розкриваємо її
  if ((await p.locator('.mq-anker-ingeklapt-pil').count()) > 0) {
    await p.locator('.mq-anker-ingeklapt-pil').click();
  }
  await p.screenshot({ path: `${UIT}/ai-agenten-1440-licht.png` });
  const opAiAanwezig = (await p.locator('[data-acs-systeem="1"]').count()) === 1;
  const kaartenOpAi = await p.locator('[data-acs-agent-kaart]').count();
  const geenLosseNavOpAi = (await p.locator('.acs-nav, .acs-sectie-menu').count()) === 0;
  const ankerRailOpAi = (await p.locator('.mq-anker-rail').count()) === 1;
  check(
    'ai.tarasevych.com/agenten показує 14 агентів і канонічну панель якорів без саморобних смуг кнопок',
    opAiAanwezig && kaartenOpAi === 14 && geenLosseNavOpAi && ankerRailOpAi,
    `kaarten=${kaartenOpAi}, rail=${ankerRailOpAi}`,
  );

  // Перевірка вікна «ПОЛОЖЕННЯ ЯКОРІВ · Розташуйте як зручно» та перемикання країв
  await p.locator('.mq-rail-tandwiel').click();
  await p.waitForSelector('.mq-rail-popover', { timeout: 5000 }).catch(() => {});
  const popoverTekst = await p.locator('.mq-rail-popover').innerText();
  check(
    'шестерня панелі якорів відкриває вікно «ПОЛОЖЕННЯ ЯКОРІВ · Розташуйте як зручно»',
    popoverTekst.includes('ПОЛОЖЕННЯ ЯКОРІВ') && popoverTekst.includes('Розташуйте як зручно'),
  );
  await p.locator('.mq-zijde-knop', { hasText: 'Ліворуч' }).click();
  await p.waitForTimeout(250);
  const zijdeLinks = await p.locator('.mq-anker-rail').getAttribute('data-zijde');
  await p.locator('.mq-zijde-knop', { hasText: 'Праворуч' }).click();
  await p.waitForTimeout(250);
  const zijdeRechts = await p.locator('.mq-anker-rail').getAttribute('data-zijde');
  await p.locator('.mq-popover-sluit').click();
  check('перемикання положення якорів Ліворуч / Праворуч працює канонічно', zijdeLinks === 'links' && zijdeRechts === 'rechts', `${zijdeLinks}->${zijdeRechts}`);

  await openUrl(p, 'https://mcp.tarasevych.com/agenten');
  await p.waitForSelector('[data-acs-systeem="1"]', { timeout: 10000 }).catch(() => {});
  await p.waitForSelector('.mq-anker-rail', { timeout: 8000 }).catch(() => {});
  if ((await p.locator('.mq-anker-ingeklapt-pil').count()) > 0) {
    await p.locator('.mq-anker-ingeklapt-pil').click();
  }
  const opMcpAanwezig = (await p.locator('[data-acs-systeem="1"]').count()) === 1;
  const ankerRailOpMcp = (await p.locator('.mq-anker-rail').count()) === 1;
  check('mcp.tarasevych.com/agenten відкриває те саме середовище з панеллю якорів', opMcpAanwezig && ankerRailOpMcp);

  // Перехід по основних робочих областях через канонічну панель якорів (.mq-anker-rail)
  await p.locator('.mq-anker-rail .mq-anker-knop', { hasText: 'Реєстр можливостей' }).click();
  await p.waitForSelector('[data-acs-mogelijkheden="1"]', { timeout: 8000 }).catch(() => {});
  await p.waitForTimeout(700);
  const regTekst = await p.locator('[data-acs-mogelijkheden="1"]').innerText();
  check('розділ «Реєстр можливостей» завантажує живі операції зі схемами', regTekst.includes('Єдиний реєстр можливостей') || /\b24\d\b/.test(regTekst));
  await p.screenshot({ path: `${UIT}/mogelijkheden-1440-licht.png` });

  await p.locator('.mq-anker-rail .mq-anker-knop', { hasText: 'Знання Mijn Ruimte' }).click();
  await p.waitForSelector('[data-acs-kennis="1"]', { timeout: 8000 }).catch(() => {});
  await p.waitForTimeout(700);
  check('розділ «Знання Mijn Ruimte» показує канонічні джерела простору', (await p.locator('[data-acs-kennis="1"]').count()) === 1);

  const openGroepAlsDicht = async (tekst) => {
    const gr = p.locator('.mq-anker-rail .mq-anker-groep-toggle', { hasText: tekst });
    if ((await gr.getAttribute('aria-expanded')) !== 'true') {
      await gr.click();
      await p.waitForTimeout(150);
    }
  };

  await openGroepAlsDicht('Навички й автоматизація');
  await p.locator('.mq-anker-rail .mq-anker-knop', { hasText: 'Взаємодія й автоматизація' }).click();
  await p.waitForSelector('[data-acs-samenwerking="1"]', { timeout: 8000 }).catch(() => {});
  await p.waitForTimeout(700);
  check(
    'розділ «Взаємодія й автоматизація» відображає обидві підсистеми',
    (await p.locator('[data-acs-samenwerking="1"]').count()) === 1 && (await p.locator('[data-acs-automatisering="1"]').count()) === 1,
  );

  await openGroepAlsDicht('Координація й безпека');
  await p.locator('.mq-anker-rail .mq-anker-knop', { hasText: 'Адміністрування та ORCH' }).click();
  await p.waitForSelector('[data-acs-beheer="1"]', { timeout: 8000 }).catch(() => {});
  await p.waitForTimeout(900);
  const beheerTekst = await p.locator('[data-acs-beheer="1"]').innerText();
  check('розділ «Адміністрування та ORCH» завантажує перевірку реєстру власника', /\b24\d\b/.test(beheerTekst) && (beheerTekst.includes('Адміністративний огляд') || beheerTekst.includes('Beheeroverzicht')));

  const ankerControle = await p.evaluate(() => {
    const nummers = document.querySelectorAll('.mq-anker-rail .mq-anker-badge, .mq-anker-rail .mq-anker-nummer').length;
    const afgekapt = [...document.querySelectorAll('.mq-anker-rail .mq-anker-naam')]
      .filter((el) => el.scrollWidth > el.clientWidth + 1)
      .map((el) => el.textContent?.trim() || '');
    return { nummers, afgekapt };
  });
  check(
    'меню якорів показує повні назви розділів без числових номерів і без обрізання трикрапкою',
    ankerControle.nummers === 0 && ankerControle.afgekapt.length === 0,
    `nummers=${ankerControle.nummers}, afgekapt=${JSON.stringify(ankerControle.afgekapt)}`,
  );

  // Досьє окремого агента з 15 розділами в канонічній панелі якорів
  await openGroepAlsDicht('Огляд і можливості');
  await p.locator('.mq-anker-rail .mq-anker-knop', { hasText: 'Агенти та огляд' }).click();
  await p.waitForSelector('[data-acs-open-agent="claude"]', { timeout: 8000 }).catch(() => {});
  await p.locator('[data-acs-open-agent="claude"]').click();
  await p.waitForSelector('[data-acs-agent-detail="claude"]', { timeout: 8000 }).catch(() => {});
  await p.waitForTimeout(900);
  // Розкриваємо всі 4 змістові групи досьє, щоб переконатися в присутності всіх 15 розділів керування без номерів і без обрізання
  for (const gTekst of ['Паспорт і з’єднання', 'Можливості та дозволи', 'Знання та простори', 'Завдання та налаштування']) {
    await openGroepAlsDicht(gTekst);
  }
  const dossierControle = await p.evaluate(() => {
    const knoppen = document.querySelectorAll('.mq-anker-rail .mq-anker-knop').length;
    const nummers = document.querySelectorAll('.mq-anker-rail .mq-anker-badge, .mq-anker-rail .mq-anker-nummer').length;
    const afgekapt = [...document.querySelectorAll('.mq-anker-rail .mq-anker-naam')]
      .filter((el) => el.scrollWidth > el.clientWidth + 1)
      .map((el) => el.textContent?.trim() || '');
    return { knoppen, nummers, afgekapt };
  });
  const geenZijMenu = (await p.locator('.acs-sectie-menu').count()) === 0;
  check(
    'досьє окремого агента (claude) виносить усі 15 повних назв розділів у «Положення якорів» без номерів',
    dossierControle.knoppen === 15 && dossierControle.nummers === 0 && dossierControle.afgekapt.length === 0 && geenZijMenu,
    `secties=${dossierControle.knoppen}, nummers=${dossierControle.nummers}, afgekapt=${JSON.stringify(dossierControle.afgekapt)}`,
  );
  await p.screenshot({ path: `${UIT}/dossier-claude-1440-licht.png` });

  // Нідерландська мовна версія на mcp.tarasevych.com/agenten?lang=nl — усі назви меню повні й без номерів
  await openUrl(p, 'https://mcp.tarasevych.com/agenten?lang=nl');
  await p.waitForSelector('[data-acs-systeem="1"]', { timeout: 10000 }).catch(() => {});
  await p.waitForSelector('.mq-anker-rail', { timeout: 8000 }).catch(() => {});
  for (const nlGroep of ['Overzicht en mogelijkheden', 'Vaardigheden en stromen', 'Diensten en apparaten', 'Coördinatie en rechten', 'Snelle acties']) {
    await openGroepAlsDicht(nlGroep);
  }
  const nlControle = await p.evaluate(() => {
    const nummers = document.querySelectorAll('.mq-anker-rail .mq-anker-badge, .mq-anker-rail .mq-anker-nummer').length;
    const afgekapt = [...document.querySelectorAll('.mq-anker-rail .mq-anker-naam')]
      .filter((el) => el.scrollWidth > el.clientWidth + 1)
      .map((el) => el.textContent?.trim() || '');
    return { nummers, afgekapt };
  });
  check(
    'нідерландська версія меню якорів показує всі назви повністю без номерів і без обрізання',
    nlControle.nummers === 0 && nlControle.afgekapt.length === 0,
    `nummers=${nlControle.nummers}, afgekapt=${JSON.stringify(nlControle.afgekapt)}`,
  );
  await ctx.close();

  // 3. Перевірка мобільного та настільного вигляду у світлій і темній темах (відсутність горизонтального переповнення)
  for (const [w, h] of [[390, 844], [1440, 900]]) {
    for (const schema of ['light', 'dark']) {
      ({ ctx, p } = await maakContext(w, h, schema));
      await p.addInitScript(() => {
        for (const k of Object.keys(sessionStorage)) if (k.startsWith('mr-vlag:')) sessionStorage.removeItem(k);
      });
      await openUrl(p, 'https://ai.tarasevych.com/agenten');
      await p.waitForSelector('[data-acs-systeem="1"]', { timeout: 10000 }).catch(() => {});
      await p.screenshot({ path: `${UIT}/overzicht-${w}-${schema}.png` });
      const overloop = await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
      check(`відсутнє горизонтальне переповнення @${w}x${h} (${schema})`, !overloop);
      await ctx.close();
    }
  }

  check('відсутні необроблені помилки сторінки чи консолі в оглядачі', fouten.length === 0, fouten.slice(0, 5).join(' | '));
} finally {
  await pool.query("DELETE FROM app.feature_flag_tests WHERE user_id = $1 AND sleutel = 'agenten-systeem-v1'", [uid]).catch(() => {});
  if (vlagVoor) {
    await pool
      .query("UPDATE app.feature_flags SET aan = $1, standaard = $2, gebruikers = $3 WHERE sleutel = 'agenten-systeem-v1'", [
        vlagVoor.aan,
        vlagVoor.standaard,
        vlagVoor.gebruikers,
      ])
      .catch(() => {});
  }
  await pool.query("DELETE FROM app.records WHERE tbl = 'owner_service_sessions_v1' AND id = $1", [sid]).catch(() => {});
  if (origineelOwnerData) {
    await pool.query("UPDATE app.records SET data = $2 WHERE tbl = 'users' AND id = $1", [uid, origineelOwnerData]).catch(() => {});
  } else {
    await pool.query("DELETE FROM app.records WHERE tbl = 'users' AND id = $1", [uid]).catch(() => {});
  }
  await browser.close();
  await pool.end();
}

const geslaagd = res.filter(Boolean).length;
console.log(`${geslaagd}/${res.length} geslaagd (agenten-systeem-ui e2e)`);
process.exit(res.every(Boolean) ? 0 : 1);
