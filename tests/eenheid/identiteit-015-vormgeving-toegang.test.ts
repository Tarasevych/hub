// IDENTITEIT-015 / IDENTITEIT-016: перевірка доступності, клавіатурного керування, зменшення руху та канонічних адрес
// для всіх 13 розділів єдиного центру облікового запису id.tarasevych.com.
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { checker } from './hulp/nep-google';

export async function main(): Promise<number> {
  const { check, einde } = checker('identiteit-015-vormgeving-toegang');
  const pagina = readFileSync('src/identiteit/IdentiteitAccountPagina.tsx', 'utf8');
  const accountCss = readFileSync('src/identiteit/identiteit-account.css', 'utf8');
  const weergaveCss = readFileSync('src/thema/weergave-stijl.css', 'utf8');
  const infoTip = readFileSync('src/InfoTip.tsx', 'utf8');

  check('групи налаштувань оформлені як доступний tablist із клавіатурними переходами ArrowLeft / ArrowRight / Home / End',
    pagina.includes("role='tablist'") &&
    pagina.includes("role='tab'") &&
    pagina.includes('aria-selected={isActief}') &&
    pagina.includes("e.key === 'ArrowRight'") &&
    pagina.includes("e.key === 'ArrowLeft'") &&
    pagina.includes("e.key === 'Home'") &&
    pagina.includes("e.key === 'End'"));

  check('розділи вибраної групи підтримують aria-current="page", клавіатурну навігацію та видимий контур фокусу',
    pagina.includes("aria-current={isActief ? 'page' : undefined}") &&
    pagina.includes('bijOnderdeelToets') &&
    accountCss.includes('.ia-onderdeel-pil:focus-visible') &&
    accountCss.includes('.ia-groep-knop:focus-visible'));

  check('довідкові картки «?» повертають фокус на кнопку-відкривач після закриття клавішею Escape або кнопкою ×',
    infoTip.includes("knop.current?.focus()") &&
    infoTip.includes("e.key==='Escape'") &&
    pagina.includes('<InfoTip'));

  check('системне «зменшити рух» (prefers-reduced-motion) вимикає переходи в загальній темі та на сторінці облікового запису',
    /@media \(prefers-reduced-motion: reduce\)/.test(weergaveCss) &&
    /@media \(prefers-reduced-motion: reduce\)/.test(accountCss));

  // Пошук розділу на id: адреса — канонічний нідерландський slug, як у меню й смузі розділів (не «/security»).
  const zoek = readFileSync('src/zoek/ZoekGlobaal.tsx', 'utf8');
  check('пошук розділів (id): маршрут — id розділу без «/» (routeUrl робить /<slug>), не англійська адреса',
    /route: \{ host: 'id', pad: tab\.id \}/.test(zoek) && !zoek.includes("pad: `/${tab.id}`"));

  const g = globalThis as Record<string, unknown>;
  const wasWindow = Object.getOwnPropertyDescriptor(g, 'window');
  try {
    const win: Record<string, unknown> = { addEventListener: () => undefined, removeEventListener: () => undefined };
    const loc = { href: 'https://id.tarasevych.com/personalisatie', origin: 'https://id.tarasevych.com', host: 'id.tarasevych.com', hostname: 'id.tarasevych.com', pathname: '/personalisatie', search: '', hash: '', protocol: 'https:' };
    const maakEl = (): Record<string, unknown> => ({ setAttribute: () => undefined, appendChild: () => undefined, remove: () => undefined, style: {}, dataset: {} });
    const doc = { cookie: '', title: '', addEventListener: () => undefined, documentElement: { lang: 'uk', dataset: {}, style: { setProperty: () => undefined } }, head: { appendChild: () => undefined }, body: maakEl(), querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, createElement: () => maakEl() };
    runInNewContext(readFileSync('public/canonical-service.js', 'utf8'), { window: win, location: loc, document: doc, addEventListener: () => undefined, Date, Math, Number, String, Object, Array, JSON, URLSearchParams, URL });
    Object.defineProperty(g, 'window', { value: win, configurable: true, writable: true });
    const { routeUrl } = await import('../../src/zoek/zoek-kern');
    const { IDENTITEIT_TABS } = await import('../../src/identiteit/identiteit-tabbladen');
    const paden = IDENTITEIT_TABS.map((t) => [t.id, new URL(routeUrl({ host: 'id', pad: t.id } as never, 'uk') || 'https://x/').pathname] as const);
    const slug = (win.__TSV_CANONICAL_SERVICE__ as { tabSlug: (id: string) => string }).tabSlug;
    const fout = paden.filter(([id, p]) => p !== `/${slug(id)}` || p === '/');
    check(`пошук розділів: 13 адрес — канонічні slug (security → ${paden.find(([id]) => id === 'security')?.[1]}, languages → ${paden.find(([id]) => id === 'languages')?.[1]})`, paden.length === 13 && fout.length === 0, JSON.stringify(fout));
  } catch (e) {
    check('пошук розділів: адреси (неочікувана помилка)', false, String((e as Error)?.message || e).slice(0, 300));
  } finally {
    if (wasWindow) Object.defineProperty(g, 'window', wasWindow); else delete g.window;
  }
  return einde();
}
