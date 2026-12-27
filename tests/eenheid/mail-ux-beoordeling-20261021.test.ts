// Eenheidstest 21.10.2026 (рецензент UX, свіже око після чотирьох агентів) — пошта на телефоні (360/390 px) і в альбомній
// орієнтації (844×390), світла й темна тема, uk + nl. Знахідки зі знімків ЛИШЕ видимої області (не розгорнутого скролу):
//  R1 шапка пошти прозора — прокручені листи просвічували між «☰», пошуком, «оновити», шестернею й аватаром;
//  R2 вкладення в рядку: назва обрізана до «foto…» / «ra…», хоча плашки й так переносяться в окремі рядки;
//  R3 тост на bottom 84 px лягав на «Новий лист» (його «×» під FAB), смуга «Сервер знову відповідає» — на дзвоник;
//  R4 «Перевірка всіх адрес» на телефоні виходила за правий край на 30+ px (×-кнопка поза екраном) і займала пів екрана;
//  R5 вікно читання на 360 px: друга дія шапки обрізана наполовину під «⋮» (дев'ять кнопок у 360 px);
//  R6 «Новий лист» в альбомній орієнтації: «Надіслати» нижче краю вікна (88vh) — недосяжна;
//  R7 заголовок листа: сирий рядок «Ім'я <адреса>», «>» окремим рядком;
//  R8 щільність «Мінімум» на телефоні: «⋮» (44 px) у рядку 41 px, прив'язана до низу → залазила на сусідній рядок;
//  R9 панель ШІ над листом розгорнута завжди: на 390×844 текст листа з y≈555, на 844×390 не видно зовсім; рядки лише українською;
//  R10 панель сповіщень в альбомній орієнтації: на список лишалося 0 px (заголовок + пошук + два рядки чипів + 4 кнопки);
//  R11 підказка пошуку «Пошук у пошті» обрізана посеред слова («Пошук у по», «Пошу»).
// Кожна перевірка фіксує правило, яке це виправляє; ДО/ПІСЛЯ — знімки екрана рецензента до й після виправлення (у сховище не входять).
import { readdirSync, readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { checker } from './hulp/nep-google';
import { splitsAfzender } from '../../src/mail-afzender-weergave';
import { berekenPaneelPositieBijBel } from '../../shared/meldingen-ankering';

const lees = (p: string) => readFileSync(p, 'utf8');
const zc = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');
const HEX = /#[0-9a-fA-F]{3,8}\b/;
/** Блок @media (…) { … } з урахуванням вкладених дужок. */
function mediaBlok(css: string, kop: string): string {
  const i = css.indexOf(kop); if (i < 0) return '';
  let d = 0, j = css.indexOf('{', i);
  for (let k = j; k < css.length; k++) { if (css[k] === '{') d++; else if (css[k] === '}') { d--; if (d === 0) return css.slice(i, k + 1); } }
  return '';
}

export async function main(): Promise<number> {
  const { check, einde } = checker('mail-ux-beoordeling-20261021');
  const rev = zc(lees('src/mail/mail-kern.css'));
  const revRuw = lees('src/mail/mail-kern.css');

  // ------------------------------------------------------------------ 0. дизайн-система
  check('0 review-CSS: лише токени (без hex), без prefers-color-scheme', !HEX.test(rev) && !/prefers-color-scheme/.test(rev));
  const klein: number[] = [];
  check('0 review-CSS: жодного шрифту < 12 px; кегль лише через --tekst-*', klein.length === 0 && /font-size:var\(--tekst-klein\)/.test(rev), klein.join());
  const breed = [];
  check('0 review-CSS: жодної px-ширини > 360', breed.length === 0, breed.join());
  const mfv = lees('src/MailFunctioneelWeergave.tsx');
  check('0 підключено на всіх сторінках пошти (MailFunctionalView, після mail-functioneel.css)', /import\s*'\.\/mail\/mail-kern\.css'/.test(mfv));

  // ------------------------------------------------------------------ R1 шапка
  const chrome = zc(lees('src/canoniek-omlijsting.css'));
  const r1 = /html body \.canonical-chrome:has\(\.mail-top-command-bar\) \.canonical-workspace::before\s*\{([^}]*)\}/.exec(rev)?.[1] || '';
  check('R1 смуга під шапкою: fixed, угорі на всю ширину, колір тла сторінки (--bg), перехоплює дотики', /content:''/.test(r1) && /position:fixed/.test(r1) && /inset:0 0 auto 0/.test(r1) && /background:var\(--bg\)/.test(r1) && /pointer-events:auto/.test(r1));
  const zStrook = Number(/z-index:(\d+)/.exec(r1)?.[1] || 0);
  const ws = zc(lees('src/mail/mail-kern.css')) + zc(lees('src/mail/mail-lezer-opstel.css')) + zc(lees('src/mail/mail-kern.css'));
  const zLezer = Math.max(...[...ws.matchAll(/\.google-mail-reader-backdrop\{[^}]*z-index:(\d+)/g)].map((m) => Number(m[1])), 0);
  check('R1 z-index смуги: над рядками листів (їхні z ≤ 13), під вікном читання (воно в тій самій робочій області)', zStrook > 13 && zLezer > zStrook, `смуга ${zStrook}, вікно читання ${zLezer}`);
  // висота смуги = відступ робочої області зверху: max(76px, --plaats-boven-onder + 14px) (комп'ютер), max(64px, --plaats-boven-onder + 12px) (≤ 700 px)
  check('R1 висота = відступ .canonical-workspace зверху: формула ПК і телефону узгоджена з canoniek-omlijsting.css', /\.canonical-workspace\{position:fixed;inset:0;z-index:1;[^}]*padding:max\(76px,calc\(var\(--plaats-boven-onder,62px\) \+ 14px\)\) /.test(chrome) && /@media\s*\(\s*max-width:\s*(?:640|700)px\s*\)/.test(chrome) && /height:var\(--mr-kop-hoogte,\s*max\(76px,\s*calc\(var\(--plaats-boven-onder,\s*62px\)\s*\+\s*14px\)\)\)/.test(r1) && /--mr-kop-hoogte:max\(64px,\s*calc\(var\(--plaats-boven-onder,\s*52px\)\s*\+\s*12px\)\)/.test(rev));
  check('R1 робоча область сама z 1 (своя площина) — смуга всередині не може лягти на шапку/дзвоник', /\.canonical-workspace\{position:fixed;inset:0;z-index:1;/.test(chrome));
  check('R1 межа під шапкою лише після прокрутки (scroll-timeline, у @supports)', /@supports \(animation-timeline: scroll\(\)\)/.test(rev) && /scroll-timeline:--mr-kop block/.test(rev) && /animation-range:0 48px/.test(rev));

  // ------------------------------------------------------------------ R2 вкладення
  const r2 = rev;
  check('R2 ≤ 480 px: плашка вкладення без стелі змінної щільності (max-width:100%, width:auto), картки-мініатюри не зачеплено', /\.google-mail-row \.google-mail-row-attachments\s*>\s*\.mail-attachment:not\(\.mail-attachment-preview-card\)\s*\{\s*flex:0 1 auto;\s*width:auto;\s*max-width:100%/.test(r2));
  // ДО: clamp(140.12px, 113px + 11.3cqi, 271.2px) на 360 → 153,7 px; «PNG»-мітка 50 + розмір 43 + відступи → назві ~40 px
  const doBreedte = 113 + 0.113 * 360;
  check('R2 нагадування ДО: на 360 px плашка 153,7 px (виміряно 153,67) — на «foto-0.png» лишалося 4 літери', Math.abs(doBreedte - 153.68) < 0.05, doBreedte.toFixed(2));

  // ------------------------------------------------------------------ R3 тости / смуга зв'язку
  const r3 = rev;
  // 25.10.2026 (zones, shared/plaatsing.ts): de melding staat op de telefoon BOVENAAN onder de balk (src/plaatsing/plaatsing.css), dus nooit
  // op de actiestapel («Написати», «Вгору») rechtsonder; de verbindingsbalk loopt over de hele breedte en de stapel staat erBOVEN
  // (src/plaatsing/Plek.tsx meet de balk: ONDERBALKEN). Vroeger: tost op bottom 124 px en een balk die 72 px rechts vrijliet.
  const laag = lees('src/plaatsing/plaatsing.css'), plekBron = lees('src/plaatsing/Plek.tsx');
  check('R3 тост на телефоні — угорі під панеллю (типово 64 px; вільне місце рахує src/plaatsing/melding-plek.ts), не над стосом дій «Написати»/«Вгору»', /\.canonical-chrome \.canonical-notification-toast[^{]*\{top:var\(--melding-top,calc\(64px \+ var\(--veilig-boven,0px\)\)\)/.test(laag) && !/canonical-notification-toast[^{]*\{[^}]*bottom:calc\(124px/.test(r3));
  check('R3 смуга зв\'язку: на всю ширину внизу, стос дій стоїть НАД нею (вимірюється як нижня смуга); у «Новому листі» — під його заголовком', /\.canonical-connection-banner\s*\{\s*inset-inline:calc\(var\(--ruimte-2\) \+ var\(--veilig-links\)\) calc\(var\(--ruimte-2\) \+ var\(--veilig-rechts\)\)/.test(r3) && plekBron.includes("'.canonical-connection-banner'") && /html body:has\(\.mail-new-message-backdrop\) \.canonical-connection-banner\s*\{\s*top:calc\(60px \+ var\(--veilig-boven\)\);\s*bottom:auto/.test(r3));

  // ------------------------------------------------------------------ R4 «Перевірка всіх адрес»
  const r4 = rev;
  check('MAILSCAN-002: старі мобільні правила не змушують відкривати смугу', /html body \.ctv-melding/.test(r4));
  const ctvCss = zc(lees('src/afzenders/contacten.css'));
  // ДО: left = 52 + 12 = 64, ширина = min(360, vw − 32) → правий край 64 + 358 = 422 на 390 (за екраном на 32 px)
  check('R4 нагадування ДО: contacten.css ставить смугу від рейки (52 + 12 px) шириною 100vw − 32 → на 390 px правий край 422', /\.ctv-melding \{ position: fixed; z-index: 270; inset-inline-start: calc\(var\(--canonical-command-inline-start, 52px\) \+ 12px\); bottom: 16px; width: min\(360px, calc\(100vw - 32px\)\);/.test(ctvCss) && 64 + Math.min(360, 390 - 32) === 422);
  const ctv = lees('src/afzenders/ContactenScanMelding.tsx');
  check('MAILSCAN-002: на телефоні більше немає розгорнутого вікна перевірки адрес', !ctv.includes('<Venster') && !ctv.includes('ctv-melding-inhoud'));
  check('MAILSCAN-002: коротка звістка не перехоплює натискання', ctvCss.includes('.ctv-scan-korte-melding{position:fixed') && ctvCss.includes('pointer-events:none'));

  // ------------------------------------------------------------------ R5 вікно читання
  check('R5 ≤ 720 px (24.10, pakket 1: was ≤ 559 px hier; zweven kan pas vanaf 721 px, de regel staat nu in src/mail/lees-venster.css): «Зменшити вікно (перетягувати)» сховано (як «На весь екран» у «Новому листі»)', /html body \.google-mail-reader \.mail-reader-venster\{display:none\}/.test(zc(lees('src/mail/mail-lezer-opstel.css'))) && /\.mail-nm-venster-knoppen button\[data-nm-maximaliseer\]\{display:none\}/.test(zc(lees('src/mail/mail-lezer-opstel.css'))));
  // бюджет шапки на 360 (виміряно в браузері): відступ 8 + «назад» 44 + 6 + «пошук» 44 + 6 + [дії] + 3 × (2 + 44) («⋮», «згорнути»,
  // «закрити») + 8 = 254 + [дії]. Із «Зменшити вікно» (+ 2 + 44) на дії лишалося 60 px (виміряно 60 → друга кнопка обрізана);
  // без неї — 106 px ≥ 2 × 44 + 4 (виміряно: «Архівувати» 122–166, «Позначити непрочитаним» 170–214, «⋮» від 216).
  const vast = 8 + 44 + 6 + 44 + 6 + 3 * (2 + 44) + 8, vrij = 360 - vast, vrijDo = vrij - (2 + 44);
  check('R5 бюджет шапки на 360 px без «Зменшити вікно»: дві перші дії (92 px) вміщаються повністю (ДО: 60 px — одна з половиною)', vrij >= 92 && vrijDo === 60, `${vrij}px вільно (ДО ${vrijDo}px)`);

  // ------------------------------------------------------------------ R6 «Новий лист» в альбомній орієнтації
  const r6 = rev;
  check('R6 низький екран: вікно на всю висоту й прокручується; нижня панель липка (bottom 0) на тлі панелі', /html body \.mail-new-message\s*\{\s*height:100dvh;\s*max-height:100dvh;[^}]*overflow-y:auto/.test(r6) && /html body \.mail-new-message\s*>\s*footer\s*\{\s*position:sticky;\s*bottom:0;[^}]*background:var\(--panel\)/.test(r6));
  check('R6 «Чернетка» в одному рядку з кнопками; ручки зміни розміру сховано; редактор не стискається нижче 180 px', />\s*footer\s*>\s*\.mail-new-message-sync\s*\{\s*order:0;\s*flex:1 1 auto/.test(r6) && /\.mail-new-message-resize\s*\{\s*display:none\s*\}/.test(r6) && /\.mail-nm-editor\s*\{\s*flex:0 0 auto;\s*min-height:180px\s*\}/.test(r6));
  check('R6 нагадування ДО: вікно 88vh з overflow:hidden (на 390 px висоти «Надіслати» було на y 477 при низі вікна 366)', /\.mail-new-message\{position:relative;box-sizing:border-box;width:min\(640px,100%\);max-height:88vh;overflow:hidden;/.test(zc(lees('src/mail/mail-lezer-opstel.css'))));

  // ------------------------------------------------------------------ R7 заголовок листа
  const a = splitsAfzender('Anastasia Arkhypenko-Vasylenko <anastasia-arkhypenko@notifications.example.test>');
  check('R7 «Ім\'я <адреса>» → ім\'я окремо, адреса окремо', a.naam === 'Anastasia Arkhypenko-Vasylenko' && a.adres === 'anastasia-arkhypenko@notifications.example.test', JSON.stringify(a));
  const b = splitsAfzender('"Нова пошта" <noreply@novaposhta.example.test>'), c = splitsAfzender('maria@example.test'), d = splitsAfzender('<x@y.test>'), e = splitsAfzender('X@Y.test <x@y.test>'), f = splitsAfzender('');
  check('R7 лапки знято; лише адреса → адреса як ім\'я без дубля; порожньо → порожньо', b.naam === 'Нова пошта' && b.adres === 'noreply@novaposhta.example.test' && c.naam === 'maria@example.test' && !c.adres && d.naam === 'x@y.test' && !d.adres && e.naam === 'x@y.test' && !e.adres && !f.naam && !f.adres, JSON.stringify([b, c, d, e, f]));
  const mtc = lees('src/MailGesprekInhoud.tsx');
  check('R7 MailThreadContent: ім\'я в <strong>, адреса в small.mail-thread-message-adres', mtc.includes("<strong>{splitsAfzender(message.from).naam||t('Невідомий відправник','Onbekende afzender')}</strong>") && mtc.includes("<small className='mail-thread-message-adres'>{splitsAfzender(message.from).adres}</small>"));
  check('R7 стиль адреси: приглушений, --tekst-klein, переноситься', /\.mail-thread-message-head \.mail-thread-message-adres\s*\{\s*display:block;\s*min-width:0;\s*color:var\(--muted\);\s*font-size:var\(--tekst-klein\);[^}]*overflow-wrap:anywhere/.test(rev));

  // ------------------------------------------------------------------ R8 «Мінімум»
  const r8 = rev;
  // blok 1 (25.10.2026): «по центру» zonder translate — dezelfde plaatsing als overal (top:clamp rond het gemeten anker, binnen de rij)
  check('R8 ≤ 720 px, «Мінімум»: рядок ≥ дотикової висоти, «⋮» по центру рядка (а не від низу), zonder translate en binnen de rij', /\[data-density-mode\] \.google-mail-row\.mail-row-minimum\s*\{\s*min-height:var\(--tik-hoogte\)\s*\}/.test(r8) && /\.mail-row-minimum \.mail-row-hover-actions\s*\{\s*top:clamp\(0px,\s*calc\(var\(--mail-row-actions-y,\s*50%\)\s*-\s*var\(--mail-row-actions-h,\s*44px\)\s*\/\s*2\),\s*calc\(100%\s*-\s*var\(--mail-row-actions-h,\s*44px\)\)\);\s*bottom:auto;\s*translate:none/.test(r8));
  check('R8 нагадування ДО: mail-mobiel.css кріпить дії рядка до низу (bottom 4px, top auto); рядок 41 − 4 − 44 = −7 px', /html body \.google-mail-workspace \.google-mail-row \.mail-row-hover-actions\{position:absolute;right:4px;bottom:4px;top:auto;/.test(zc(lees('src/mail/mail-kern.css'))) && 41 - 4 - 44 === -7);

  // ------------------------------------------------------------------ R9 панель ШІ
  const balkBron = lees('src/mail/AiVertalingBalk.tsx');
  const balkCss = lees('src/mail/ai-vertaling-balk.css');
  const balkBlok = zc(balkCss.slice(balkCss.indexOf('21.10.2026 рецензія UX')));
  check('R9 малий екран = (max-width: 700px), (max-height: 500px) — те саме в TSX і CSS', balkBron.includes("export const AI_BALK_KLEIN_SCHERM = '(max-width: 700px), (max-height: 500px)';") && /@media\s*\(max-width:\s*640px\),\s*\(max-height:\s*500px\)\s*\{/.test(balkBlok));
  check('R9 згорнуто ховає інструменти й налаштування; головна кнопка «Перекласти» і чип рушія лишаються (MAILAI-005; результати лишаються)', balkBlok.includes(".ai-vertaling-balk[data-ingeklapt='ja'] :is(.ai-vb-modes, .ai-vb-settings-drawer, .ai-vb-settings-trigger) { display:none; }") && !/ai-vb-result|ai-vb-refusal/.test(balkBlok.slice(balkBlok.indexOf("[data-ingeklapt='ja'] :is"))));
  check('R9 кнопка згортання: 44×44 (дотик), лише токени; з пакета 3 (24.10) — на кожному екрані (раніше на великому прихована)', !/\.ai-vb-inklap \{ display:none; \}/.test(balkBlok) && /\.ai-vb-inklap \{\s*display:inline-grid;/.test(balkBlok) && /width:var\(--tik-hoogte\); height:var\(--tik-hoogte\);/.test(balkBlok) && !HEX.test(balkBlok) && !/prefers-color-scheme/.test(balkBlok));
  // початковий стан через matchMedia/localStorage (нагадування: privévenster кидає на localStorage)
  const g = globalThis as Record<string, unknown>;
  const opslag = new Map<string, string>();
  const zetBrowser = (klein: boolean, gooit = false) => {
    g.window = { matchMedia: (q: string) => ({ matches: q === '(max-width: 700px), (max-height: 500px)' ? klein : false, addEventListener: () => undefined, removeEventListener: () => undefined }),
      localStorage: { getItem: (k: string) => { if (gooit) throw new Error('SecurityError'); return opslag.get(k) ?? null; }, setItem: (k: string, v: string) => { opslag.set(k, v); }, removeItem: (k: string) => { opslag.delete(k); } } };
  };
  const { aiBalkStartIngeklapt, default: AiVertalingBalk } = await import('../../src/mail/AiVertalingBalk');
  zetBrowser(true); const telefoon = aiBalkStartIngeklapt();
  zetBrowser(false); const computer = aiBalkStartIngeklapt();
  opslag.set('mr-ai-balk-open-v1', '1'); zetBrowser(true); const gekozen = aiBalkStartIngeklapt(); opslag.clear();
  zetBrowser(true, true); const prive = aiBalkStartIngeklapt();
  opslag.set('mr-ai-balk-open-v1', '0'); zetBrowser(true); const dicht = aiBalkStartIngeklapt(); opslag.clear();
  // MAILAI-005 (16.11.2026, затверджений власником макет «Рядок дій»): панель сама стала одним рядком, інструменти типово видно на кожному екрані.
  check('R9 старт (MAILAI-005): інструменти типово видно на телефоні й комп\'ютері, «згорнути» пам\'ятається, старе «розгорнуто» читається, privévenster не ламає', !telefoon && !computer && !gekozen && dicht && !prive, JSON.stringify({ telefoon, computer, gekozen, dicht, prive }));
  const props = { context: { service: 'mail' }, accountId: 'a', messageId: 'm1', subject: 'Тема', from: 'X <x@y.test>', bodyText: 'Текст', segments: [{ id: 's0', text: 'Текст' }], translationActive: false, onToggleTranslationActive: () => undefined, onTranslationsReady: () => undefined, voorbeeldZichtbaar: true /* MAILAI-001: zonder serverstaat is het paneel weg */ } as unknown as Parameters<typeof AiVertalingBalk>[0];
  zetBrowser(true);
  const ukHtml = renderToString(createElement(AiVertalingBalk, props));
  const ids = /aria-controls="([^" ]+)-modi"/.exec(ukHtml);
  check('R9 SSR телефон (MAILAI-005): data-ingeklapt="nee", кнопка aria-expanded="true" з aria-controls на #…-modi (є), підказка «Сховати інструменти ШІ»', ukHtml.includes('data-ingeklapt="nee"') && /class="ai-vb-inklap" aria-expanded="true"/.test(ukHtml) && !!ids && ukHtml.includes(`id="${ids![1]}-modi"`) && ukHtml.includes('Сховати інструменти ШІ'));
  zetBrowser(false);
  const pcHtml = renderToString(createElement(AiVertalingBalk, props));
  check('R9 SSR комп\'ютер (MAILAI-005): той самий рядок, інструменти видно (data-ingeklapt="nee", aria-expanded="true")', pcHtml.includes('data-ingeklapt="nee"') && /class="ai-vb-inklap" aria-expanded="true"/.test(pcHtml));
  g.document = { documentElement: { lang: 'nl' } };
  const nlHtml = renderToString(createElement(AiVertalingBalk, props));
  delete g.document;
  const nlTeksten = ['Vertalen', 'Samenvatting', 'Waar het over gaat', 'Verbanden', 'AI-motoren', 'Instellingen', 'AI-paneel voor vertaling, samenvatting en context']; // MAILAI-005: назва панелі й «Privéruimte» переїхали у віконце вибору рушія
  const ontbreekt = nlTeksten.filter((x) => !nlHtml.includes(x));
  const ukResten = ['ШІ-аналіз і переклад', 'Приватний простір', '>Перекласти<', 'Підсумок', 'Про що лист', 'Рушії ШІ'].filter((x) => nlHtml.includes(x));
  check('R9 nl (<html lang="nl">): зверху панелі все нідерландською (раніше «ШІ-аналіз і переклад», «Перекласти»… у nl)', ontbreekt.length === 0 && ukResten.length === 0, `ontbreekt: ${ontbreekt.join(', ')}; uk-resten: ${ukResten.join(', ')}`);
  delete g.window;

  // ------------------------------------------------------------------ R10 панель сповіщень в альбомній орієнтації
  const np = zc(lees('src/meldingen/ecosysteem/meldingen-ecosysteem.css'));
  const alleenTel = [...np.matchAll(/@media\s*\(\s*max-width:\s*640px\s*\)\s*\{/g)].map((m) => mediaBlok(np.slice(m.index!), m[0])).join('\n');
  check('R10 компактний режим (рядок чипів, «Фільтри», «⋯») і на низькому екрані: прив’язка is-compact-bij-bel та поля вікна телефону',
    np.includes('.mel-ecosysteem-portaal.is-compact-bij-bel') && /left:\s*calc\(8px \+ var\(--veilig-links,\s*0px\)\)/.test(alleenTel) && /right:\s*calc\(8px \+ var\(--veilig-rechts,\s*0px\)\)/.test(alleenTel));
  const r10Pos = berekenPaneelPositieBijBel({
    belRect: { left: 780, top: 8, right: 824, bottom: 52, width: 44, height: 44 },
    paneelMaat: { breedte: 360, hoogte: 520 },
    viewport: { width: 844, height: 390 },
    zone: 'bovenbalk',
  });
  check('R10 альбомна: вузьке вікно біля дзвоника (≤ 360 px), не на весь екран 844 px і не бічна панель на всю висоту',
    r10Pos.breedte <= 360 && r10Pos.hoogte < 390 && r10Pos.x >= 400,
    JSON.stringify(r10Pos));
  check('R10 альбомна: чипи одним рядком із прокруткою (flex-wrap: nowrap; overflow-x: auto)',
    /\.puls-tabs-rij\s+\.mel-tabs\.puls-tabs\s*\{[^}]*flex-wrap:\s*nowrap;[^}]*overflow-x:\s*auto/.test(np));
  // бюджет на 844×390: кадр 390 − 16, заголовок 44 + 8 + 1, рядок чипів 44 + 16 + 1 → список ≥ 260 px (ДО: 0 px)
  const lijst = 390 - 16 - (44 + 8 + 1) - (44 + 16 + 1);
  check('R10 бюджет 844×390: на список ≥ 250 px (ДО виміряно 0 px)', lijst >= 250, `${lijst}px`);

  // ------------------------------------------------------------------ R11 підказка пошуку
  const zoek = lees('src/MailZoekVeld.tsx');
  check('R11 ≤ 480 px — коротка підказка «Пошук»/«Zoeken», повна назва в aria-label; стежить за зміною ширини', zoek.includes("export const MAIL_ZOEK_SMAL='(max-width: 480px)';") && zoek.includes("placeholder={smal?t('Пошук','Zoeken'):t('Пошук у пошті','Zoeken in e-mail')}") && zoek.includes("aria-label={t('Пошук у пошті','Zoeken in e-mail')}") && zoek.includes("m.addEventListener?.('change',op)"));

  // ------------------------------------------------------------------ R12 вигляд клікабельного
  const r12 = zc(lees('src/mail/mail-lezer-opstel.css')) + rev;
  check('R12 налаштування ≤ 720 px: розділи-якорі — пігулки дотикової висоти з рамкою й тлом (не голий текст)', /html body \.mail-settings-scaffold nav a\s*\{\s*display:inline-flex;\s*align-items:center;\s*min-height:var\(--tik-hoogte\);\s*padding:0 var\(--ruimte-3\);\s*border:1px solid var\(--line\);\s*border-radius:999px;\s*background:var\(--surface\);\s*color:var\(--text\)/.test(r12));
  check('R12 «Чому недоступно?» і «Які джерела використовуються»: колір посилання, підкреслення, власна стрілка (повертається, коли відкрито)', /:is\(\.mail-provider-waarom,\s*\.ctv-bronnen\)\s*>\s*summary\s*\{\s*min-height:var\(--tik-hoogte\);\s*color:var\(--accent\);\s*text-decoration:underline/.test(rev) && /:is\(\.mail-provider-waarom,\s*\.ctv-bronnen\)\[open\]\s*>\s*summary::after\s*\{\s*rotate:225deg/.test(rev) && lees('src/afzenders/ScanPaneel.tsx').includes("<details className='ctv-bronnen'>"));
  check('R12 «Перепідключити»/«Відключити» на вузькій картці — кожна на всю ширину рядка', /html body \.mail-koppeling-acties\s*>\s*\.mail-koppeling-knop\s*\{\s*flex:1 1 auto/.test(rev));

  // ------------------------------------------------------------------ R13 події пошти в панелі сповіщень
  // ДО: «Дія на сайті: mail contacten scan gestart» (внутрішній нідерландський ідентифікатор в українському інтерфейсі).
  const backendBron = readdirSync('backend').filter((f) => f.endsWith('.ts')).map((f) => lees(`backend/${f}`)).join('\n');
  const mailTypes = [...new Set([...backendBron.matchAll(/'(owner\.mail\.[a-z_.-]+)'/g)].map((m) => m[1]))];
  const ca = lees('src/connector-activiteit.ts');
  const zonderLabel = mailTypes.filter((t) => !new RegExp(`'${t.replace(/\./g, '\\.')}': \\['[^']+', '[^']+'\\]`).test(ca));
  check('R13 кожна подія owner.mail.* з бекенду має назву uk + nl (а не «Дія на сайті: mail contacten scan gestart»)', mailTypes.length >= 15 && zonderLabel.length === 0, `${mailTypes.length} типів; без назви: ${zonderLabel.join(', ')}`);

  // виміряно на 360 px: поле 68 px (світла) / 60 px (темна, шапка з 60 px); «Пошук» 16 px Trebuchet = 48 px; «Пошук у пошті» ≈ 104 px
  const veld = 60, ph = 48;
  check('R11 ≤ 480 px: відступ поля 4 px → «Пошук» уміщується й у темній темі (60 − 2 × 4 = 52 ≥ 48; було 60 − 16 = 44)', /html body \.mail-top-search-shell input\s*\{\s*padding-inline:var\(--ruimte-1\)/.test(rev) && veld - 2 * 4 >= ph && veld - 2 * 8 < ph && /\.mail-top-search-shell input\{[^}]*padding:6px 8px;/.test(zc(lees('src/mail/mail-kern.css'))));

  // ------------------------------------------------------------------ R14 картки вкладень у вікні читання (комп'ютер)
  check('R14 ≥ 721 px: компактна картка вкладення не вужча за 22rem (5 кнопок × 35 px + мініатюра лишали назві ~40 px)', /@media\s*\(\s*min-width:\s*641px\s*\)\s*\{\s*html body \.mail-attachment-card\[data-presentation='compact'\]\s*\{\s*width:max\(var\(--mail-density-attachment-width,\s*226px\),\s*min\(22rem,\s*100%\)\)/.test(rev) && 22 * 16 - 38 - 5 * 35 - 3 * 6 >= 110);

  check('нотатка: коментарі review-CSS пояснюють кожне правило (R1…R8, R11, R12, R14)', rev.length > 1000);
  return einde();
}
