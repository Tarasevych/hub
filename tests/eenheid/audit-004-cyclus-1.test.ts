// AUDIT-004 (цикл 1): перевірка виправлень типографіки, доступності, навігації [ТЕХ] та інформаційної архітектури.
import { readFileSync } from 'node:fs';
import { checker } from './hulp/nep-google';
import { serviceTabLabel } from '../../src/dienst-tab-labels';

const VERBODEN_LETTERS = /[\u0401\u0451\u042a\u044a\u042b\u044b\u042d\u044d]/;
const lees = (pad: string) => readFileSync(pad, 'utf8');

export async function main(): Promise<number> {
  const { check, einde } = checker('audit-004-cyclus-1');

  // Крок 2: CSS-типографіка, мінімальний розмір міток, цільові кнопки 40px, 4-рівнева ієрархія карток
  const indexCss = lees('src/index.css');
  const ecosysteemCss = lees('src/ecosysteem-productie.css');
  const mailLezerCss = lees('src/mail/mail-lezer-opstel.css');
  const mailMinCss = lees('src/mail/mail-kern.css');
  check(
    '1a. Базові таблиці стилів не містять застарілих системних шрифтів (Trebuchet MS, Calibri, Arial, Georgia)',
    ![indexCss, ecosysteemCss, mailLezerCss, mailMinCss].some((css) =>
      /(Trebuchet\s+MS|Calibri|Arial|Georgia)/i.test(css),
    ),
  );

  const omlijstingCss = lees('src/canoniek-omlijsting.css');
  const maquetteOppCss = lees('src/maquette-kern/maquette-oppervlakken.css');
  const meldingenEcoCss = lees('src/meldingen/ecosysteem/meldingen-ecosysteem.css');
  const techMaquetteCss = lees('src/tech/tech-maquette.css');
  check(
    '1b. Дрібні текстові мітки піднято до токена var(--tekst-mini) (>= 12px)',
    /\.canonical-signed-out-remember\s+small[\s\S]*?var\(--tekst-mini/.test(omlijstingCss)
      && /\.mq-held-bovenregel[\s\S]*?var\(--tekst-mini/.test(maquetteOppCss)
      && /\.mel-kop-titel\s+small[\s\S]*?var\(--tekst-mini/.test(meldingenEcoCss)
      && /\.rw-aanuit[\s\S]*?var\(--tekst-mini/.test(techMaquetteCss),
  );

  const githubCss = lees('src/github-weergave.css');
  const uitrolCss = lees('src/uitrol/uitrol.css');
  const primitievenCss = lees('src/ontwerp/primitieven.css');
  const agentenCentraalCss = lees('src/agenten/centraal/agenten-centraal.css');
  check(
    '1c. Кнопки настільної версії (.gh-btn, .admin-uitrol .ut-knop) мають висоту не менше --tik-hoogte',
    /\.gh-btn\s*\{[\s\S]*?min-height:\s*var\(--tik-hoogte/.test(githubCss)
      && /\.admin-uitrol\s+\.ut-knop[^{]*\{[\s\S]*?min-height:\s*var\(--tik-hoogte/.test(uitrolCss),
  );
  check(
    '1d. Визначено 4-рівневу ієрархію карток (:where(.kaart-kpi), :where(.kaart-actie) та акценти панелей)',
    primitievenCss.includes(':where(.kaart-kpi)')
      && primitievenCss.includes(':where(.kaart-actie)')
      && agentenCentraalCss.includes('.acs-stat-kaart')
      && githubCss.includes('.gh-aandacht-paneel'),
  );

  // Крок 3: Орієнтири <main>, унікальний <h1>, ієрархія h1->h2, поля форм id/name, Passkey, прапорець CRM
  const nietGevonden = lees('src/NietGevonden.tsx');
  const beheerConsole = lees('src/BeheerConsoleWeergave.tsx');
  const zoekPagina = lees('src/zoek/ZoekPagina.tsx');
  const cloudWeergave = lees('src/cloud-vnext/CloudPagina.tsx');
  const mailInstGeraamte = lees('src/MailInstellingenGeraamte.tsx');
  const mailInstCss = lees('src/mail-instellingen-geraamte.css');
  const mailPanelenCss = lees('src/mail/mail-kern.css');
  check(
    '2a. Немає вкладених <main> у піддоменних представленнях; NietGevonden містить crm та умовний role=main',
    nietGevonden.includes('crm:')
      && nietGevonden.includes("role={los ? 'main' : undefined}")
      && !/<main[\s>]/i.test(beheerConsole)
      && !/<main[\s>]/i.test(zoekPagina)
      && !/<main[\s>]/i.test(cloudWeergave)
      && !/<main[\s>]/i.test(mailInstGeraamte)
      && mailInstGeraamte.includes('mail-settings-main')
      && /:is\(main,\s*\.mail-settings-main\)/.test(mailInstCss)
      && /:is\(main,\s*\.mail-settings-main\)/.test(mailPanelenCss),
  );

  const juridischTs = lees('backend/juridisch.ts');
  const juridischCss = lees('public/juridisch.css');
  const sectieKop = lees('src/ontwerp/SectieKop.tsx');
  const gmailWerkruimte = lees('src/MailWerkruimte.tsx');
  const mailFunctioneel = lees('src/MailFunctioneelWeergave.tsx');
  check(
    '2b. Єдиний <h1> на сторінці: SectieKop підтримує kopNiveau={2}, MailWerkruimte без дубльованого h1 вітрини, юридичні документи без другого h1, прибрано "Inbox Functional"',
    juridischTs.includes('juridisch-h1')
      && juridischCss.includes('h2.juridisch-h1')
      && sectieKop.includes('kopNiveau')
      && !gmailWerkruimte.includes('<SectieKop')
      && !gmailWerkruimte.includes('<MaquetteHeld')
      && mailFunctioneel.includes('kopNiveau={2}')
      && !mailFunctioneel.includes('Inbox Functional'),
  );

  const dashboard = lees('src/overzicht/Dashboard.tsx');
  const overzichtCss = lees('src/overzicht/overzicht.css');
  const crm = lees('src/klantrelatiebeheer/Klantrelatiebeheer.tsx');
  const huisPagina = lees('src/huis/HuisPagina.tsx');
  const huisOverzicht = lees('src/huis/onderdelen/Overzicht.tsx');
  const githubWeergave = lees('src/GitHubWeergave.tsx');
  check(
    '2c. Послідовна ієрархія заголовків h1 -> h2 без пропусків у Dashboard, CRM, Huis та GitHub',
    overzichtCss.includes('.ov-w-kop h2')
      && dashboard.includes('<h2')
      && crm.includes('<h2')
      && huisPagina.includes('<h2')
      && huisOverzicht.includes('<h2')
      && githubWeergave.includes('<h2'),
  );

  const omlijstingTsx = lees('src/CanoniekOmlijsting.tsx');
  const aanmeldTsx = lees('src/aanmelden/AanmeldZonderGoogle.tsx');
  const mcpTsx = lees('src/McpDienstWeergave.tsx');
  const instTsx = lees('src/InstellingencentrumWeergave.tsx');
  const dienstApp = lees('src/VerenigdDienstApp.tsx');
  const alleInstVeldenMetNaam = [...instTsx.matchAll(/<(input|select|textarea)\b([^>]*)/g)].every(
    (m) => /\bname=/.test(m[2]),
  );
  check(
    '2d. Поля форм мають name/id, Passkey має AbortController/таймаут/скасування, а CRM очікує прапорець klantrelatiebeheer-v1',
    omlijstingTsx.includes("id='mr-remember-browser'")
      && omlijstingTsx.includes("name='rememberBrowser'")
      && aanmeldTsx.includes("name='email'")
      && aanmeldTsx.includes("name='code'")
      && mcpTsx.includes('boardTitle')
      && mcpTsx.includes('boardBody')
      && mcpTsx.includes('toolArgs')
      && alleInstVeldenMetNaam
      && aanmeldTsx.includes('AbortController')
      && aanmeldTsx.includes('45000')
      && aanmeldTsx.includes('Promise.race')
      && /useVlagStaat\('klantrelatiebeheer-v1',\s*false\)/.test(dienstApp),
  );

  // Крок 4: IA-мітки вкладок, відсутні вкладки пошти, локальна навігація [ТЕХ], каталог MCP, майбутні вкладки налаштувань
  check(
    '3a. serviceTabLabel розрізняє ai/runs та ai/workflows, а також ai/api/mcp verbindingen і локалізує unread/scheduled/settings пошти',
    serviceTabLabel('runs', 'uk', 'ai') !== serviceTabLabel('workflows', 'uk', 'ai')
      && serviceTabLabel('runs', 'nl', 'ai') !== serviceTabLabel('workflows', 'nl', 'ai')
      && new Set([
        serviceTabLabel('verbindingen', 'uk', 'ai'),
        serviceTabLabel('verbindingen', 'uk', 'api'),
        serviceTabLabel('verbindingen', 'uk', 'mcp'),
      ]).size === 3
      && serviceTabLabel('unread', 'uk', 'mail') !== 'unread'
      && serviceTabLabel('scheduled', 'uk', 'mail') !== 'scheduled'
      && serviceTabLabel('settings', 'uk', 'mail') !== 'settings',
  );

  const catalogusUi = lees('backend/zoek/catalogus-ui.ts');
  const mcpCatalogus = lees('src/mcp-catalogus.ts');
  check(
    '3b. VerenigdDienstApp додає вкладки unread/scheduled/settings пошти, [ТЕХ] тримає локальні сторінки активного піддомену, а каталог і settings-future узгоджені',
    dienstApp.includes("'unread'")
      && dienstApp.includes("'scheduled'")
      && dienstApp.includes("'settings'")
      && dienstApp.includes("label:tr('Вітрина','Toonzaal')")
      && omlijstingTsx.includes("!r.kopie&&r.dienst===current&&!isSiteBeheer(current)&&current!=='mcp'&&!!r.pagina&&!isBeheerPagina(r.dienst,r.pagina)")
      && catalogusUi.includes('tabNaam = (tab: string, dienst?: string)')
      && mcpCatalogus.includes('id: "crm"')
      && !mcpCatalogus.includes('Дашборд')
      && !mcpCatalogus.includes('маєтку')
      && /serviceTabLabel\(p\.tab,\s*p\.lang,\s*'identity'\)/.test(instTsx)
      && instTsx.includes("p.onNavigate('personalization')"),
  );

  const testZelf = lees('tests/eenheid/audit-004-cyclus-1.test.ts');
  check(
    '3c. Тест та оновлені текстові мітки не містять заборонених неукраїнських літер',
    !VERBODEN_LETTERS.test(testZelf)
      && !VERBODEN_LETTERS.test(mcpCatalogus)
      && !VERBODEN_LETTERS.test(lees('src/dienst-tab-labels.ts')),
  );

  return einde();
}
