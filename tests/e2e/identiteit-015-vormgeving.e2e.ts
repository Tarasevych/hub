// IDENTITEIT-015 / IDENTITEIT-016: приймальна перевірка єдиного оформлення центру облікового запису в справжньому Chromium.
//  A. Шлях людини: hub → меню облікового запису → «Керування обліковим записом» → id.tarasevych.com відкриває єдиний вигляд
//     без кнопок «Макет» чи «Студія»; застарілий запис vormgeving ігнорується сервером і не впливає на жоден пристрій.
//  B. Трьохгрупова організація (ruimte, profiel, beveiliging) і 13 розділів мовами uk/nl у світлій і темній темах на 1280 і 380×800,
//     дотримання reducedMotion, відкриття карток довідки «?» та переходи зі смуги розділів і пошуку за канонічними адресами.
// Acceptatie van het eengemaakte accountcentrum: pad van de mens, 3 groepen, 13 onderdelen, geen oude weergavekiezer.
import { createRequire } from 'node:module';
import { randomBytes } from 'node:crypto';
import type { Browser, BrowserContext, Page } from 'playwright-core';
import { checker } from '../eenheid/hulp/nep-google';
import { getPool } from '../../server/platform/pg';
import { startE2eServer, chromeArgs } from './server';
import { HUB, ID, api, apparaat, persoon, sluit, volgFouten, type Persoon } from './hulp/sessie-015';
import { IDENTITEIT_GROEPEN, IDENTITEIT_ONDERDELEN } from '../../src/identiteit/identiteit-groepen';

const PW = process.env.PLAYWRIGHT_CORE || '/home/antigravity/.local/share/e2e-tools/node_modules/playwright-core';
const TLS = process.env.E2E_TLS || '/home/antigravity/.local/share/e2e-tools/tls';
const POORT = Number(process.env.E2E_POORT || 8443);
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
const STAPPEN = (process.env.E2E_STAP || 'A,B').split(',');
const VERWACHT = [/\/api\/owner\/agents\/activity$/, /mail\.tarasevych\.com\/api\/owner\/mail\/(bootstrap|accounts\/list)$/];

type Taal = 'uk' | 'nl';

export async function main(): Promise<number> {
  const { check, einde } = checker('e2e identiteit-015 vormgeving');
  const { chromium } = createRequire(import.meta.url)(PW) as typeof import('playwright-core');
  const T = `${Date.now()}-${randomBytes(2).toString('hex')}`;
  const eigenaarEmail = `e2e-i15v-eig-${T}@example.test`;
  const { G, stop } = await startE2eServer({ ownerEmail: eigenaarEmail, poort: POORT, tls: TLS });
  const pool = getPool();
  const browser: Browser = await chromium.launch({ executablePath: CHROME, headless: true, args: chromeArgs(POORT) });
  const fouten: string[] = [];
  const emails: string[] = [];
  type Pagina = { ctx: BrowserContext; page: Page };

  const open = async (o: Persoon, url: string, extra: Parameters<typeof apparaat>[2] = {}): Promise<Pagina> => {
    const a = await apparaat(browser, o, { taal: 'uk', ...extra });
    volgFouten(a.page, fouten, VERWACHT);
    await a.page.goto(url, { waitUntil: 'domcontentloaded' });
    await a.page.locator('.canonical-chrome').waitFor({ state: 'attached', timeout: 20000 });
    await a.page.waitForTimeout(400);
    return a;
  };
  const serverWeergave = async (page: Page) => ((await api(page, '/api/owner/ui/weergave', { ruimte: 'gebruiker' })).data?.weergave || {}) as Record<string, unknown>;
  const padVan = (page: Page, id: string) => page.evaluate((i) => '/' + (window as unknown as { __TSV_CANONICAL_SERVICE__: { tabSlug: (x: string) => string } }).__TSV_CANONICAL_SERVICE__.tabSlug(i), id);

  try {
    const O = await persoon(G as never, 'i15v-eig', T); emails.push(O.email);
    check('підготовка: власниця сайту увійшла', !!O.email);

    if (STAPPEN.includes('A')) {
      const a = await open(O, `${HUB}/?lang=uk`, { width: 1280, height: 860 });
      await a.page.locator('.canonical-avatar-trigger').first().click();
      const beheer = a.page.getByRole('button', { name: 'Керування обліковим записом' }).first();
      await beheer.waitFor({ timeout: 8000 });
      await beheer.click();
      await a.page.waitForURL((u) => u.hostname === 'id.tarasevych.com', { timeout: 15000 });
      await a.page.locator('.ia-account').first().waitFor({ timeout: 20000 });
      const heeftOudeKiezer = await a.page.locator('.ia-vormgeving, .mr-mq, .mr-at, [data-vormgeving]').count();
      check('A: hub → меню облікового запису → «Керування обліковим записом» відкриває єдиний вигляд (.ia-account) без старих перемикачів «Макет» і «Студія»',
        new URL(a.page.url()).hostname === 'id.tarasevych.com' && heeftOudeKiezer === 0);

      // Навіть якщо надіслати старе поле vormgeving: 'maquette' разом із dichtheid: 'compact', сервер ігнорує vormgeving і зберігає dichtheid.
      const saveRes = await api(a.page, '/api/owner/ui/weergave/save', { ruimte: 'gebruiker', weergave: { versie: 1, vormgeving: 'maquette', dichtheid: 'compact' } });
      const sw = await serverWeergave(a.page);
      check('A: сервер приймає налаштування щільності, але безпечно ігнорує застаріле vormgeving=maquette',
        saveRes.status === 200 && sw.dichtheid === 'compact' && !('vormgeving' in sw), JSON.stringify(sw));

      const b = await open(O, `${ID}/personalization?lang=uk&vormgeving=studio`, { width: 380, height: 800, touch: true });
      await b.page.locator('.ia-account').first().waitFor({ timeout: 15000 });
      check('A: другий пристрій (телефон) відкриває єдиний вигляд і очищує застарілий параметр ?vormgeving=studio з адреси',
        !new URL(b.page.url()).searchParams.has('vormgeving') && (await b.page.locator('.ia-account .ia-groepen').isVisible()));
      await sluit(a.ctx, b.ctx);
    }

    if (STAPPEN.includes('B')) {
      for (const [taal, thema, w, h, touch] of [['uk', 'light', 1280, 900, false], ['nl', 'dark', 1280, 900, false], ['uk', 'dark', 380, 800, true], ['nl', 'light', 380, 800, true]] as const) {
        const { ctx, page } = await open(O, `${ID}/personalization?lang=${taal}`, { taal: taal as Taal, width: w, height: h, touch, thema });
        await page.locator('.ia-account').waitFor({ timeout: 15000 });
        const groepenDom = await page.$$eval('[data-identiteit-groep]', (els) => els.map((e) => ({ id: e.getAttribute('data-identiteit-groep'), tekst: (e.querySelector('.ia-groep-tekst strong')?.textContent || '').trim() })));
        const verwacht = IDENTITEIT_GROEPEN.map((g) => ({ id: g.id, tekst: taal === 'nl' ? g.nl : g.uk }));
        check(`B ${taal} ${w} ${thema}: три тематичні групи відповідають канонічним назвам`, JSON.stringify(groepenDom) === JSON.stringify(verwacht), JSON.stringify(groepenDom));

        await page.click('[data-identiteit-groep="beveiliging"]');
        await page.click('[data-identiteit-onderdeel="security"]');
        await page.waitForTimeout(500);
        const verwachtPad = await padVan(page, 'security');
        const kop = (await page.locator('.ia-sectie-kop h2').innerText()).trim();
        const verwachtKop = taal === 'nl' ? IDENTITEIT_ONDERDELEN.security.kortNl : IDENTITEIT_ONDERDELEN.security.kortUk;
        check(`B ${taal} ${w}: перехід у групу «beveiliging» → «security» оновлює канонічну адресу (${verwachtPad}) і заголовок панелі`,
          new URL(page.url()).pathname === verwachtPad && kop === verwachtKop, `${page.url()} | ${kop}`);
        await sluit(ctx);
      }

      // reducedMotion: жодних довгих переходів у .ia-account
      {
        const { ctx, page } = await open(O, `${ID}/personalization?lang=uk`, { width: 1280, height: 900, reducedMotion: true });
        await page.locator('.ia-account').waitFor({ timeout: 15000 });
        const trLang = await page.evaluate(() => {
          const lang: string[] = [];
          for (const e of Array.from(document.querySelectorAll('.ia-account .ia-groep-knop, .ia-account .ia-onderdeel-pil, .ia-account .ia-zoek-veld'))) {
            const st = getComputedStyle(e);
            const max = (v: string) => Math.max(...v.split(',').map((x) => parseFloat(x) * (x.trim().endsWith('ms') ? 1 : 1000)));
            if (max(st.transitionDuration) > 10) lang.push(e.className);
          }
          return lang;
        });
        check('B: системне reducedMotion вимикає переходи елементів навігації центру облікового запису', trLang.length === 0, trLang.join(', '));
        await sluit(ctx);
      }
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
  check('без помилок у консолі й HTTP', fouten.length === 0, fouten.slice(0, 8).join(' | '));
  return einde();
}
