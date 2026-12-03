// DOMEIN-001, Віха 4, частина 4.9 — випробування вигляду сторінки DNS: прапорець вимкнений = нічого, таблиця «було → стане»,
// один «?» на блок, стилі лише на змінних теми (без !important, без position: fixed, без власних кольорів).
// DOMEIN-001, mijlpaal 4, deel 4.9 — tests van de weergave: vlag uit = niets, tabel «was → wordt», één «?» per blok,
// stijlen alleen op themavariabelen.
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import type { DnsClient, PlanUi } from '../../src/domeinen/eigen-domein-dns-client';
import { controleerTekst } from '../../scripts/hulp-vraagtekens-controle.mjs';

const resultaten: Array<{ naam: string; ok: boolean }> = [];
const check = (naam: string, ok: boolean, info = '') => { resultaten.push({ naam, ok }); console.log(`${ok ? 'OK  ' : 'FOUT'} ${naam}${info ? ` — ${info}` : ''}`); };
const uk = (a: string) => a;
const nl = (_a: string, b: string) => b;
const Z = 'voorbeeld.nl';

export async function main() {
  // Мінімальне оточення оглядача для модулів, що читають window під час завантаження. · Minimale browseromgeving.
  const g = globalThis as Record<string, unknown>;
  if (!g.window) {
    const niets = () => {};
    const opslag = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, removeItem: (k: string) => { m.delete(k); }, key: () => null, length: 0, clear: () => m.clear() }; };
    Object.assign(g, {
      window: globalThis, addEventListener: niets, removeEventListener: niets, dispatchEvent: () => true,
      location: { origin: 'https://proef.invalid', hostname: 'proef.invalid', host: 'proef.invalid', protocol: 'https:', pathname: '/', search: '', hash: '', href: 'https://proef.invalid/' },
      document: { addEventListener: niets, removeEventListener: niets, documentElement: { style: {}, classList: { contains: () => false, add: niets, remove: niets }, lang: 'uk' }, body: {}, visibilityState: 'visible', cookie: '' },
      __TSV_CANONICAL_SERVICE__: new Proxy({}, { get: (_d, k) => (k === 'serviceIds' || k === 'publicServiceIds' ? [] : k === 'domains' || k === 'defaults' || k === 'tabs' ? {} : () => '') }),
      sessionStorage: opslag(), localStorage: opslag(), matchMedia: () => ({ matches: false, addEventListener: niets, removeEventListener: niets }),
    });
  }
  const { default: EigenDomeinenDns } = await import('../../src/domeinen/EigenDomeinenDns');
  const { Verschil } = await import('../../src/domeinen/DnsDomeinPaneel');
  const aanroepen: string[] = [];
  const client = new Proxy({}, { get: (_d, k) => async () => { aanroepen.push(String(k)); return []; } }) as unknown as DnsClient;
  const basis = { lang: 'uk' as const, tabContext: 't', sourceOrigin: 'https://proef.invalid', client };

  const uit = renderToString(createElement(EigenDomeinenDns, { ...basis, vlagAan: false }));
  check('vlag uit: niets getekend', uit === '');
  const aan = renderToString(createElement(EigenDomeinenDns, { ...basis, vlagAan: true }));
  // Редизайн: заголовок сторінки з одним «?»; перевірка доступності — у панелі «Додати домен». · Herontwerp: kop met één «?».
  check('vlag aan: kop, omschrijving en «Додати домен»', aan.includes('Власні домени') && aan.includes('Керування доменами') && aan.includes('Додати домен'));
  check('vlag aan: één (?) op de pagina', (aan.match(/aria-expanded/g) || []).length === 1, String((aan.match(/aria-expanded/g) || []).length));
  check('vlag aan: eerst laden, nog geen verzoek tijdens tekenen', aan.includes('Завантаження доменів') && aanroepen.length === 0);
  const aanNl = renderToString(createElement(EigenDomeinenDns, { ...basis, lang: 'nl', vlagAan: true }));
  check('nl: Nederlandse koppen, geen Cyrillisch', aanNl.includes('Eigen domeinen') && aanNl.includes('Domein toevoegen') && !/\p{Script=Cyrillic}/u.test(aanNl));

  const plan: PlanUi = {
    samenvatting: '+2 −1 =4', ongewijzigd: 4, handmatig: false,
    verwijderen: [{ naam: Z, type: 'A', waarde: '192.0.2.1', ttl: 3600 }],
    toevoegen: [{ naam: Z, type: 'A', waarde: '192.0.2.9', ttl: 300 }, { naam: `www.${Z}`, type: 'CNAME', waarde: `${Z}.`, ttl: 3600 }],
  };
  const v = renderToString(createElement(Verschil, { plan, zone: Z, t: uk }));
  check('verschil: was doorgestreept-kolom en wordt-kolom', v.includes('edd-verschil-was') && v.includes('192.0.2.1') && v.includes('edd-verschil-wordt') && v.includes('192.0.2.9'));
  check('verschil: pijl en soorten', v.includes('→') && v.includes('змінити') && v.includes('нове') && v.includes('Додати 2, видалити 1, без змін 4.'));
  const leeg = renderToString(createElement(Verschil, { plan: { ...plan, toevoegen: [], verwijderen: [] }, zone: Z, t: nl }));
  check('verschil: leeg plan noemt de reden', leeg.includes('Geen wijzigingen') && leeg.includes('4 records'));

  // Статичні правила · Statische regels
  const css = readFileSync('src/domeinen/eigen-domeinen.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  check('css: geen !important', !css.includes('!important'));
  check('css: geen position: fixed', !/position\s*:\s*fixed/.test(css));
  check('css: geen eigen kleuren (alleen variabelen)', !/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i.test(css), (css.match(/#[0-9a-f]{3,8}\b|rgba?\(/gi) || []).join(' '));
  for (const f of ['src/domeinen/EigenDomeinenDns.tsx', 'src/domeinen/DnsDomeinPaneel.tsx']) {
    const s = readFileSync(f, 'utf8');
    check(`${f}: geen kleuren in de code`, !/#[0-9a-f]{6}\b|rgba?\(/i.test(s));
    check(`${f}: één (?) per kop (hulp-vraagtekens)`, controleerTekst(s).length === 0, JSON.stringify(controleerTekst(s)));
    check(`${f}: geen Engelse knopteksten`, !/>\s*(Save|Cancel|Apply|Delete|Copy|Export|Import|Loading)\b/.test(s));
  }
  const vda = readFileSync('src/VerenigdDienstApp.tsx', 'utf8');
  check('inbouw: tabblad alleen met de vlag', /\.\.\.\(domeinVlag\?\[\{id:'domeinen'/.test(vda) && /tab==='domeinen'&&domeinVlag\)return <EigenDomeinenDns/.test(vda));
  check('t-functies: uk en nl', uk('a', 'b') === 'a' && nl('a', 'b') === 'b');

  const mis = resultaten.filter((x) => !x.ok).length;
  console.log(`\n${resultaten.length - mis}/${resultaten.length} geslaagd (domein-001-dns-ui-weergave)`);
  return mis ? 1 : 0;
}
