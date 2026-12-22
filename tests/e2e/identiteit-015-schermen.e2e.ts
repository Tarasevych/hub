// IDENTITEIT-015 / IDENTITEIT-016: перевірка всіх 13 розділів єдиного центру облікового запису у справжньому Chromium,
// зі справжнім сервером і тестовою базою PostgreSQL.
// Штучна власниця (@example.test) із простором, 2 блоками, запрошенням, ключем доступу (віртуальний WebAuthn CDP) та кодами відновлення.
// Для кожного з 13 розділів: відкрити канонічну адресу, переконатися, що активна панель .ia-paneel змонтована й видима,
// немає горизонтальної прокрутки, немає помилок консолі й HTTP.
// Schermafdrukken en controle van alle 13 onderdelen in het eengemaakte accountcentrum.
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import type { Browser, BrowserContext, Page } from 'playwright-core';
import { checker } from '../eenheid/hulp/nep-google';
import { getPool } from '../../server/platform/pg';
import { startE2eServer, chromeArgs } from './server';
import { ID, apparaat, horizontaal, persoon, sluit, verberg, volgFouten, type Persoon } from './hulp/sessie-015';
import { IDENTITEIT_TABS } from '../../src/identiteit/identiteit-tabbladen';

const PW = process.env.PLAYWRIGHT_CORE || '/home/antigravity/.local/share/e2e-tools/node_modules/playwright-core';
const TLS = process.env.E2E_TLS || '/home/antigravity/.local/share/e2e-tools/tls';
const POORT = Number(process.env.E2E_POORT || 8443);
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
const UIT = 'tests/e2e/знімки-015';
const VERWACHT = [/\/api\/owner\/agents\/activity$/, /mail\.tarasevych\.com\/api\/owner\/mail\/(bootstrap|accounts\/list)$/];
const SECTIES = IDENTITEIT_TABS.map((s) => s.id);
const FOTO_SECTIE: Record<string, string> = { security: 'beveiliging', sessions: 'sessies', widgets: 'onderdelen', methods: 'aanmeldmethoden', recovery: 'herstel', themes: 'themas', languages: 'talen', sharing: 'delen' };
const VARIANTEN = [
  { taal: 'uk' as const, thema: 'light' as const, width: 380, height: 800, touch: true, naam: 'uk-licht-380' },
  { taal: 'nl' as const, thema: 'dark' as const, width: 1280, height: 860, touch: false, naam: 'nl-donker-1280' },
];

export async function main(): Promise<number> {
  const { check, einde } = checker('e2e identiteit-015 schermen');
  const { chromium } = createRequire(import.meta.url)(PW) as typeof import('playwright-core');
  const T = `${Date.now()}-${randomBytes(2).toString('hex')}`;
  const eigenaarEmail = `e2e-i15s-eig-${T}@example.test`;
  const { G, stop } = await startE2eServer({ ownerEmail: eigenaarEmail, poort: POORT, tls: TLS });
  const pool = getPool();
  mkdirSync(UIT, { recursive: true });
  const browser: Browser = await chromium.launch({ executablePath: CHROME, headless: true, args: chromeArgs(POORT) });
  const fouten: string[] = [];
  const emails: string[] = [];
  const bestanden: Record<string, string[]> = {};
  const idVanEmail = async (email: string) => String((await pool.query("select id from app.records where tbl='users' and data->>'email'=$1 order by seq desc limit 1", [email])).rows[0]?.id || '');
  const hubApi = (p: Persoon, pd: string, extra: Record<string, unknown> = {}) => p.b.verzoek('hub.tarasevych.com', pd, p.b.ctxBody('hub', extra));
  const foto = async (page: Page, sectie: string, naam: string) => {
    await verberg(page);
    const pd = join(UIT, `${naam}.jpg`);
    await page.screenshot({ path: pd, type: 'jpeg', quality: 70, fullPage: false, animations: 'disabled' });
    (bestanden[sectie] ||= []).push(pd);
  };
  const googleStub = async (ctx: BrowserContext, p: Persoon) => ctx.route('https://accounts.google.com/**', async (route) => {
    const u = new URL(route.request().url());
    const code = (G as unknown as { codeVoor: (s: string, e: string, n: string) => string }).codeVoor(p.sub, p.email, u.searchParams.get('nonce') || '');
    const terug = new URL(u.searchParams.get('redirect_uri') || `${ID}/`);
    terug.searchParams.set('state', u.searchParams.get('state') || ''); terug.searchParams.set('code', code);
    await route.fulfill({ status: 302, headers: { location: terug.href } });
  });
  const bevestig = async (page: Page) => {
    const v = page.getByRole('dialog');
    if (!(await v.waitFor({ state: 'visible', timeout: 6000 }).then(() => true).catch(() => false))) return;
    const knop = v.getByRole('button', { name: /Google|passkey/ }).first();
    if (await knop.count()) await knop.click();
    await v.waitFor({ state: 'detached', timeout: 20000 }).catch(() => undefined);
    await page.waitForURL(/id\.tarasevych\.com\/(methods|aanmeldmethoden)/, { timeout: 20000 }).catch(() => undefined);
  };
  try {
    const O = await persoon(G as never, 'i15s-eig', T); emails.push(O.email);
    const oId = await idVanEmail(O.email);
    await pool.query(`update app.records set data = data || $2::jsonb where tbl='users' and id=$1`, [oId, JSON.stringify({ status: 'approved', name: 'Власниця Проба' })]);
    await hubApi(O, '/api/workspace/load');
    const ws = String((await hubApi(O, '/api/workspace/load')).data.workspace?.id || '');
    const b1 = await hubApi(O, '/api/blocks/add', { workspaceId: ws, sourceType: 'internal', target: 'hub:notes', title: 'Нотатки проби' });
    const b2 = await hubApi(O, '/api/blocks/add', { workspaceId: ws, sourceType: 'external', title: 'Зовнішня сторінка проби', url: 'https://voorbeeld.example.test/' });
    const link = await hubApi(O, '/api/share/link', { workspaceId: ws, workspaceRole: 'viewer' });
    check('підготовка: власниця схвалена, простір, 2 блоки й одне запрошення', !!oId && !!ws && b1.status === 200 && b2.status === 200 && link.status === 200 && !!link.data.code);

    {
      const { ctx, page } = await apparaat(browser, O, { taal: 'uk', width: 1280, height: 860 });
      volgFouten(page, fouten, VERWACHT);
      await googleStub(ctx, O);
      const cdp = await ctx.newCDPSession(page);
      await cdp.send('WebAuthn.enable');
      await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
      await page.goto(`${ID}/recovery?lang=uk`, { waitUntil: 'domcontentloaded' });
      const hs = page.locator('[data-access-section="recovery"]');
      await hs.waitFor({ timeout: 20000 });
      await hs.getByRole('button', { name: 'Створити коди' }).click();
      await page.waitForTimeout(800);
      await bevestig(page);
      const paneel = page.locator('[data-herstel-nieuw]');
      await paneel.waitFor({ timeout: 20000 }).catch(() => undefined);
      if (await paneel.count()) { await paneel.getByLabel('Я зберіг коди').check(); await paneel.getByRole('button', { name: 'Готово' }).click(); }
      await page.locator('[data-herstel-lijst]').waitFor({ timeout: 10000 }).catch(() => undefined);
      check('підготовка: коди відновлення створено (10 у переліку)', await page.locator('[data-herstel-lijst] li').count() === 10);

      await page.goto(`${ID}/methods?lang=uk`, { waitUntil: 'domcontentloaded' });
      const pk = page.locator('[data-access-section="passkeys"]');
      await pk.waitFor({ timeout: 20000 });
      await pk.getByRole('button', { name: 'Додати passkey' }).click();
      await pk.locator('#passkey-naam').fill('Ноутбук проби');
      await pk.getByRole('button', { name: 'Продовжити' }).click();
      await page.waitForTimeout(800);
      await bevestig(page);
      await page.locator('[data-access-section="passkeys"] [data-passkey]').first().waitFor({ timeout: 20000 }).catch(() => undefined);
      check('підготовка: ключ доступу (віртуальний автентифікатор CDP) додано', await page.locator('[data-access-section="passkeys"] [data-passkey]').count() === 1);
      await sluit(ctx);
    }

    for (const v of VARIANTEN) {
      const { ctx, page } = await apparaat(browser, O, { taal: v.taal, thema: v.thema, width: v.width, height: v.height, touch: v.touch });
      volgFouten(page, fouten, VERWACHT);
      await googleStub(ctx, O);
      for (const sectie of SECTIES) {
        const n = `${v.naam}/${sectie}`;
        const voor = fouten.length;
        await page.goto(`${ID}/${sectie}?lang=${v.taal}`, { waitUntil: 'domcontentloaded' });
        await page.locator('.ia-account .ia-paneel').waitFor({ timeout: 20000 });
        const zicht = await page.locator('.ia-inhoud').evaluate((h) => {
          const r = h.getBoundingClientRect();
          return { kind: h.childElementCount, hoogte: Math.round(r.height), tekst: (h as HTMLElement).innerText.trim().length };
        });
        check(`${n}: панель розділу відкрита й видима у єдиному вигляді`, zicht.kind > 0 && zicht.hoogte > 30 && zicht.tekst > 10, JSON.stringify(zicht));
        const hz = await horizontaal(page);
        check(`${n}: без горизонтальної прокрутки`, hz <= 1, String(hz));
        if (process.env.E2E_SCHRIJF_ZNIMKY === '1') {
          await foto(page, sectie, `schermen-${FOTO_SECTIE[sectie] || sectie}-${v.taal}-${v.thema === 'light' ? 'licht' : 'donker'}-${v.width}`);
        }
        check(`${n}: без помилок консолі й HTTP`, fouten.length === voor, fouten.slice(voor, voor + 4).join(' | '));
      }
      await sluit(ctx);
    }
  } catch (e) {
    check('неочікувана помилка', false, String((e as Error)?.stack || e).slice(0, 1500));
  } finally {
    await browser.close().catch(() => undefined);
    const ids = (await pool.query("select id from app.records where tbl='users' and data->>'email' = any($1)", [emails]).catch(() => ({ rows: [] as Array<{ id: string }> }))).rows.map((x: { id: string }) => x.id);
    if (ids.length) {
      await pool.query("delete from app.records where tbl='site_notifications' and data->>'recipientUserId' = any($1)", [ids]).catch(() => undefined);
      await pool.query("delete from app.records where id = any($1) or data->>'accountId' = any($1) or data->>'recipientUserId' = any($1) or data->>'userId' = any($1) or data->>'ownerUserId' = any($1)", [ids]).catch((e: unknown) => console.error('[e2e] opruimen', e));
    }
    await stop();
  }
  return einde();
}
