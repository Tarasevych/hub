// AUDIT-005 — перевірка виправлень однорядкової шапки читача пошти (варіант B),
// скидання зсуву кнопки закриття ×, капсули навігації, зазору біля нижнього доку,
// паритету вкладок Хмари, ієрархії заголовків h1 -> h2, темної теми /privacy і /terms
// та мовної чистоти нідерландських і українських підписів.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { PRIVACY_HTML, TERMS_HTML, metJuridischThema } from '../../backend/juridisch';
import type { RouterContext } from '../../server/platform/router';
import { checker } from './hulp/nep-google';
import { nepBrowser } from './hulp/nep-browser';

const lees = (pad: string) => readFileSync(join(process.cwd(), pad), 'utf8');
const zc = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');
const VERBODEN_LETTERS = /[\u0401\u0451\u042a\u044a\u042b\u044b\u042d\u044d]/;

const maakJuridischCtx = (cookie: string, host = 'hub.tarasevych.com'): RouterContext => ({
  body: null,
  query: {},
  params: {},
  event: {
    headers: cookie ? { host, cookie } : { host },
    body: '',
    isBase64Encoded: false,
    rawPath: '/privacy',
    rawQueryString: '',
    queryStringParameters: {},
    requestContext: { http: { method: 'GET', path: '/privacy', sourceIp: '127.0.0.1', userAgent: 'eenheid' } },
  },
});

export async function main(): Promise<number> {
  const { check, einde } = checker('audit-005-werkbalken-en-rest');

  nepBrowser('https://mail.tarasevych.com', 'uk');

  const { default: VertaalStrook } = await import('../../src/mail/VertaalStrook');
  const { default: LeesVenster } = await import('../../src/mail/LeesVenster');
  const { serviceTabLabel } = await import('../../src/dienst-tab-labels');
  const { default: ExtensieTechAanbod } = await import('../../src/agenten/ExtensieTechAanbod');

  // 1. VertaalStrook: SSR / !kopHost inline + варіант B (компактна пілюля на midden, повний портал на breed)
  const ssrStrook = renderToStaticMarkup(
    createElement(VertaalStrook, {
      lang: 'uk',
      modus: 'origineel',
      bronTaal: 'en',
      doelTaal: 'uk',
      kan: true,
      bezig: false,
      onModus: () => undefined,
      onSluit: () => undefined,
    }),
  );
  const vertaalBron = lees('src/mail/VertaalStrook.tsx');
  check(
    '1a. VertaalStrook без kopHost рендерить повну вбудовану смугу без data-in-kop та з кнопкою закриття',
    ssrStrook.includes('class="vertaal-strook"')
      && !ssrStrook.includes('data-in-kop="ja"')
      && ssrStrook.includes('data-strook-sluit="taal"')
      && ssrStrook.includes('Англійська → Українська'),
  );
  check(
    '1b. VertaalStrook реалізує варіант B: на breedte === "midden" монтує компактну пілюлю .mail-kop-dropdown[data-kop-soort="taal"] із кодом мов і випадаючою панеллю, а на breed — data-in-kop="ja"',
    vertaalBron.includes("lv?.breedte === 'midden'")
      && vertaalBron.includes("lv.modus !== 'telefoon' && lv.breedte !== 'smal'")
      && vertaalBron.includes("data-kop-soort='taal'")
      && vertaalBron.includes("className='mail-kop-pil-code'")
      && vertaalBron.includes("className='mail-kop-paneel'")
      && vertaalBron.includes("data-in-kop={inKop ? 'ja' : undefined}"),
  );

  // 2. mail-lezer-compact-kop.css: скидання transform: none на ×, однорядковий <= 960px, збереження priority+
  const kopCss = zc(lees('src/mail/mail-lezer-compact-kop.css'));
  const sluitBlok = /button\.mail-strook-sluit\[data-strook-sluit\]:not\(:disabled\)\s*\{([^}]*)\}/.exec(kopCss)?.[1] || '';
  const mq960Start = kopCss.indexOf('@media (max-width: 960px)');
  const mq520Start = kopCss.indexOf('@media (max-width: 520px)');
  const mq960 = mq960Start >= 0 && mq520Start > mq960Start ? kopCss.slice(mq960Start, mq520Start) : '';
  check(
    '2a. mail-lezer-compact-kop.css скидає inset/top/right і transform: none на кнопці × у шапці (без виступу matrix -13px)',
    /position:\s*static/.test(sluitBlok)
      && /inset:\s*auto/.test(sluitBlok)
      && /top:\s*auto/.test(sluitBlok)
      && /transform:\s*none/.test(sluitBlok),
  );
  check(
    '2b. mail-lezer-compact-kop.css утримує однорядкову шапку на <= 960px (flex-wrap: nowrap), не ламає priority+ (.surface-header) і приховує дублікат перекладу для [data-kop-soort="taal"]',
    Boolean(mq960)
      && !/flex-wrap:\s*wrap/.test(mq960)
      && /flex-wrap:\s*nowrap/.test(mq960)
      && !/\.surface-header\s*\{\s*flex:\s*0\s+1\s+auto/.test(kopCss)
      && kopCss.includes("[data-kop-soort='taal']")
      && !/#[0-9a-f]{3,8}\b/i.test(kopCss)
      && !/prefers-color-scheme/.test(kopCss),
  );

  // 3. Капсула .mail-reader-navigatie, кнопки в .vertaal-strook, футер відповіді та перенесення дій у ⋮ на midden
  const gesprekCss = zc(lees('src/mail/gesprek-opmaak.css'));
  const maquetteMailCss = zc(lees('src/mail/mail-lezer-opstel-maquette.css'));
  const werkbalkBron = lees('src/MailLezerWerkbalk.tsx');
  check(
    '3a. Капсула .mail-reader-navigatie має overflow: hidden та безрамкові дочірні кнопки, а .vertaal-strook не обводить × квадратною рамкою 10px/11px',
    /\.mail-reader-navigatie\s*\{[^}]*overflow:\s*hidden/.test(gesprekCss)
      && /\.mail-reader-navigatie\s*>\s*\.mail-reader-icon-action\s*\{[^}]*border-color:\s*transparent/.test(gesprekCss)
      && /html\.palet-maquette body \.mail-reader-navigatie\s*\{[^}]*overflow:\s*hidden/.test(maquetteMailCss)
      && maquetteMailCss.includes('button:not(.mail-strook-sluit):not(.vertaal-strook-info)'),
  );
  check(
    '3b. Футер швидкої відповіді .mail-thread-reply>footer підтримує flex-wrap: wrap для .mail-input-tools (1 0 100%), а на midden Вигляд/вікно доступні в ⋮',
    /\.mail-thread-reply>footer\{[^}]*flex-wrap:wrap/.test(gesprekCss)
      && gesprekCss.includes("[data-lees-breedte='midden'] .mail-reader-toolbar>:is(.mail-reader-weergave,.mail-reader-minimize,.mail-reader-venster){display:none}")
      && werkbalkBron.includes("lv&&(lv.modus==='telefoon'||lv.breedte!=='breed')&&<><WeergaveBlok"),
  );

  // 4. Зазор 80px біля нижнього доку у повноекранному читачі (LeesVenster + lees-venster.css)
  const g = globalThis as Record<string, unknown>;
  Object.defineProperty(g, 'innerWidth', { value: 902, configurable: true, writable: true });
  Object.defineProperty(g, 'innerHeight', { value: 891, configurable: true, writable: true });
  const renderVol = (randen: { links: number; rechts: number; boven: number; onder: number }) =>
    renderToStaticMarkup(
      createElement(
        LeesVenster,
        {
          lang: 'uk',
          berichtId: 'm-audit-5',
          laden: false,
          paneel: 'none',
          geminimaliseerd: false,
          randen,
          onMinimaliseer: () => undefined,
          onSluit: () => undefined,
        },
        createElement('div', null, 'inhoud'),
      ),
    );
  const stijlVan = (h: string) => /<div[^>]*class="google-mail-reader-backdrop[^"]*"[^>]*style="([^"]*)"/.exec(h)?.[1] ?? '';
  const stLinks = stijlVan(renderVol({ links: 60, rechts: 0, boven: 0, onder: 0 }));
  const stBoven = stijlVan(renderVol({ links: 0, rechts: 0, boven: 78, onder: 0 }));
  const stOnder = stijlVan(renderVol({ links: 0, rechts: 0, boven: 0, onder: 80 }));
  const lvCss = zc(lees('src/mail/lees-venster.css'));
  check(
    '4. LeesVenster у режимі volledig прибирає нижній зазор 80px при dock onder (--lees-dock-onder:80px без inline bottom), зберігаючи left:60px та top:78px',
    /^left:60px;?$/.test(stLinks)
      && /left:0px/.test(stBoven)
      && /top:78px/.test(stBoven)
      && !/bottom:/.test(stOnder)
      && /--lees-dock-onder:80px/.test(stOnder)
      && lvCss.includes('var(--lees-dock-onder,0px)'),
  );

  // 5. Паритет вкладок Cloud, заголовки h1 -> h2 без пропусків та висота кнопок >= 40px
  const vdaBron = lees('src/VerenigdDienstApp.tsx');
  const cloudVdaRegel = /cloud:\[\{id:'overview'[^\]]+\]/.exec(vdaBron)?.[0] || '';
  const ovBron = lees('src/cloud-vnext/onderdelen/Overzicht.tsx');
  const cfBron = lees('src/CloudFunctioneelWeergave.tsx');
  const techVerbBron = lees('src/agenten/TechVerbindingen.tsx');
  const extHtml = renderToStaticMarkup(createElement(ExtensieTechAanbod, { tr: (u: string) => u }));
  const ghCss = zc(lees('src/github-weergave.css'));
  const mqCss = zc(lees('src/maquette-kern/maquette-oppervlakken.css'));
  const bv2Css = zc(lees('src/bijlage-v2/bijlage-v2.css'));
  check(
    '5a. VerenigdDienstApp має вкладки google, onedrive, dropbox для cloud; Overzicht, CloudFunctioneelWeergave, ExtensieTechAanbod і TechVerbindingen не пропускають рівень h2',
    cloudVdaRegel.includes("id:'google'")
      && cloudVdaRegel.includes("id:'onedrive'")
      && cloudVdaRegel.includes("id:'dropbox'")
      && !/<h3\b/.test(ovBron)
      && /<h2\b/.test(ovBron)
      && cfBron.includes("<h2>{t('Останні матеріали','Recente materialen')}</h2>")
      && extHtml.includes('<h1>') && extHtml.includes('<h2>') && !extHtml.includes('<h3>')
      && techVerbBron.includes("const BlokKop = ingebed ? 'h3' : 'h2';"),
  );
  check(
    '5b. Цілі натискання .gh-icon, .mq-held-wissel та компактних кнопок .mq-held.is-compact піднято до 40px, а .bv2-pagina-onderpil має overflow: hidden',
    /\.gh-icon\{[^}]*width:40px;height:40px;min-width:40px;min-height:40px/.test(ghCss)
      && /\.mq-held-wissel\s*\{\s*min-height:\s*40px;/.test(mqCss)
      && /\.mq-held\.is-compact\s*:is\(\.mq-knop-primair,\s*\.mq-knop-secundair\)\s*\{\s*min-height:\s*40px;/.test(mqCss)
      && /\.bv2-pagina-onderpil\{[^}]*overflow:hidden;/.test(bv2Css),
  );

  // 6. Темна/світла тема на публічних юридичних сторінках /privacy і /terms за реп'яшком (cookie) без <script>
  const donkerCookie = `tsv_ecosystem_preferences=${encodeURIComponent(
    JSON.stringify({
      versie: 3,
      revisie: 1,
      accountPerDienst: { hub: 'u-1234abcd' },
      accounts: {},
      ruimtes: { 'u-1234abcd|gebruiker': { versie: 1, modus: 'dark', op: 1 } },
    }),
  )}`;
  const lichtCookie = `tsv_ecosystem_preferences=${encodeURIComponent(
    JSON.stringify({
      versie: 3,
      revisie: 1,
      accountPerDienst: { hub: 'u-1234abcd' },
      accounts: {},
      ruimtes: { 'u-1234abcd|gebruiker': { versie: 1, modus: 'light', op: 1 } },
    }),
  )}`;
  const jurCss = lees('public/juridisch.css');
  const htmlDonker = metJuridischThema(PRIVACY_HTML, maakJuridischCtx(donkerCookie));
  const htmlLicht = metJuridischThema(TERMS_HTML, maakJuridischCtx(lichtCookie));
  const htmlZonder = metJuridischThema(PRIVACY_HTML, maakJuridischCtx(''));
  check(
    '6. Юридичні сторінки /privacy та /terms застосовують html.theme-dark / html.theme-light на сервері без <script> і зберігають термін «реп\'яшки (cookie)»',
    htmlDonker.includes('<html lang="uk" class="theme-dark">')
      && htmlLicht.includes('<html lang="uk" class="theme-light">')
      && htmlZonder.includes('<html lang="uk">')
      && !/<script/i.test(htmlDonker)
      && PRIVACY_HTML.includes("реп'яшки (cookie)")
      && jurCss.includes('html.theme-dark body{background:#14181d;color:#f3f6f8}')
      && jurCss.includes('html.theme-light body{background:#f7f8fa;color:#17212b}')
      && jurCss.includes('.kop nav>a.hoofdactie{background:#99c7c4;color:#14181d}'),
  );

  // 7. Мовна чистота нідерландських підписів і відсутність російських літер у змінених файлах
  const gewijzigdePadLijst = [
    'backend/juridisch.ts',
    'public/juridisch.css',
    'src/CloudFunctioneelWeergave.tsx',
    'src/MailLezerWerkbalk.tsx',
    'src/VerenigdDienstApp.tsx',
    'src/agenten/ExtensieTechAanbod.tsx',
    'src/agenten/TechVerbindingen.tsx',
    'src/bijlage-v2/bijlage-v2.css',
    'src/cloud-vnext/onderdelen/Overzicht.tsx',
    'src/dienst-tab-labels.ts',
    'src/github-weergave.css',
    'src/mail/LeesVenster.tsx',
    'src/mail/VertaalStrook.tsx',
    'src/mail/gesprek-opmaak.css',
    'src/mail/lees-venster.css',
    'src/mail/mail-lezer-compact-kop.css',
    'src/mail/mail-lezer-opstel-maquette.css',
    'src/maquette-kern/maquette-oppervlakken.css',
    'tests/eenheid/audit-005-werkbalken-en-rest.test.ts',
  ];
  check(
    '7. Нідерландські вкладки dashboard/roadmap/download очищені від англіцизмів, а всі змінені файли не містять російських літер',
    serviceTabLabel('dashboard', 'nl') === 'Uitroloverzicht'
      && serviceTabLabel('roadmap', 'nl') === 'Routekaart'
      && serviceTabLabel('download', 'nl') === 'Ophalen'
      && gewijzigdePadLijst.every((p) => !VERBODEN_LETTERS.test(lees(p))),
  );

  return einde();
}
