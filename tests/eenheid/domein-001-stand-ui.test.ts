// DOMEIN-001, Віха 4, частина 4.10 — випробування клієнта й вигляду живих станів, піддоменів і довідки-картки:
// шляхи як на сервері, текст для кожного коду, готові записи зі змінних, Unicode замість Punycode, «?» картка закрита
// за замовчуванням, стилі частини 4.10 лише на змінних теми.
// DOMEIN-001, mijlpaal 4, deel 4.10 — tests van client en weergave: paden, teksten per code, kant-en-klare records,
// Unicode, hulpkaart dicht bij start, stijlen alleen op themavariabelen.
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { STAND_PADEN, DOEL_DIENSTEN, STAND_SOORTEN } from '../../backend/eigen-domein-stand';
import { EIGEN_API_VERBODEN } from '../../backend/eigen-domein-brug';
import {
  STAND_API, STAND_TEKSTEN, DIENST_LABELS, STAND_SOORTEN_UI, maakStandClient, standTekst, toonNaam, isPunycode, beginLetter,
  gereedRecords, recordRegel, GEEN_VARIABELEN, type StandClient, type StandUi,
} from '../../src/domeinen/eigen-domein-stand-client';
import { FOUT_TEKSTEN } from '../../src/domeinen/eigen-domein-dns-client';

const resultaten: Array<{ naam: string; ok: boolean }> = [];
const check = (naam: string, ok: boolean, info = '') => { resultaten.push({ naam, ok }); console.log(`${ok ? 'OK  ' : 'FOUT'} ${naam}${info ? ` — ${info}` : ''}`); };
const uk = (a: string) => a;
const nl = (_a: string, b: string) => b;

export async function main() {
  // ------------------------------------------------------------------------------------------- A: model
  check('paden: client gelijk aan server', JSON.stringify(Object.entries(STAND_API).sort()) === JSON.stringify(Object.entries(STAND_PADEN).sort()));
  check('paden: verboden op een eigen domein', Object.values(STAND_API).every((p) => EIGEN_API_VERBODEN.test(p)));
  check('soorten: gelijk aan server', JSON.stringify([...STAND_SOORTEN_UI]) === JSON.stringify([...STAND_SOORTEN]));
  check('diensten: elk doel heeft een naam', JSON.stringify(Object.keys(DIENST_LABELS).sort()) === JSON.stringify([...DOEL_DIENSTEN].sort()));
  const bron = readFileSync('backend/eigen-domein-stand.ts', 'utf8');
  const codes = [...new Set([...bron.matchAll(/'((?:STAND|FAVICON|SUBDOMEIN|DOMEIN)_[A-Z_]+)'/g)].map((m) => m[1]!))];
  const zonder = codes.filter((c) => !STAND_TEKSTEN[c] && !FOUT_TEKSTEN[c]);
  check('teksten: elke servercode van stand heeft een tekst', codes.length >= 25 && zonder.length === 0, zonder.join(', '));
  check('teksten: vier delen, niet leeg, uk ≠ nl', Object.values(STAND_TEKSTEN).every((v) => v.length === 4 && v.every((x) => x.length > 2) && v[2] !== v[3]));

  const s = (code: string, waarden: string[] = [], extra: Partial<StandUi> = {}): StandUi => ({ soort: 'dns', host: 'h', toon: 'goed', code, waarden, gecontroleerdOp: '', ...extra });
  check('standTekst: waarden ingevuld', standTekst(s('STAND_DNS_WIJST_ELDERS', ['203.0.113.9']), uk).reden.includes('203.0.113.9'));
  check('standTekst: dagen ingevuld', standTekst(s('STAND_TLS_BIJNA_VERLOPEN', [], { dagen: 9 }), nl).reden.includes('9 dagen'));
  check('standTekst: doorgestuurd noemt doel', standTekst(s('STAND_BEREIK_DOORGESTUURD', ['301', 'www.voorbeeld.nl']), uk).reden.includes('www.voorbeeld.nl'));
  check('standTekst: null = nog niet gecontroleerd', standTekst(null, nl).kort === 'nog niet gecontroleerd');
  check('standTekst: onbekende code noemt de code', standTekst(s('STAND_X'), uk).reden.includes('STAND_X'));
  check('standTekst: ontbrekende waarde wordt «—»', standTekst(s('STAND_DNS_WIJST_HIER'), uk).reden.includes('—'));

  check('toonNaam: Punycode → Unicode', toonNaam('xn--80a1acn3a.xn--80aswg.xn--j1amh') === 'пошта.сайт.укр');
  check('toonNaam: ASCII blijft', toonNaam('www.voorbeeld.nl') === 'www.voorbeeld.nl' && toonNaam('@') === '@');
  check('isPunycode', isPunycode('xn--80aswg.xn--j1amh') && !isPunycode('voorbeeld.nl'));
  check('beginLetter: eerste letter, www overgeslagen', beginLetter('сайт.укр') === 'С' && beginLetter('www.tarasevych.nl') === 'T' && beginLetter('--') === '?');

  const v = { ipv4: '198.51.100.24', ipv6: '2001:db8::24', cnameDoel: 'app.voorbeeld.net.', appNaam: ['Мій простір', 'Mijn ruimte'] as [string, string] };
  const g = gereedRecords('voorbeeld.nl', v, [{ ascii: 'shop' }, { ascii: 'www' }, { ascii: 'xn--80a1acn3a' }]);
  check('gereed: A, AAAA, www en subdomeinen', g.records.map(recordRegel).join('|') === '@ A 198.51.100.24|@ AAAA 2001:db8::24|www CNAME app.voorbeeld.net.|shop CNAME app.voorbeeld.net.|xn--80a1acn3a CNAME app.voorbeeld.net.' && g.ontbreekt.length === 0);
  const g2 = gereedRecords('voorbeeld.nl', { ...v, cnameDoel: '', ipv6: '' }, [{ ascii: 'shop' }]);
  check('gereed: zonder CNAME-doel wijst CNAME naar het domein', g2.records.some((r) => r.naam === 'shop' && r.waarde === 'voorbeeld.nl.') && g2.ontbreekt.join() === 'EIGEN_DOMEINEN_DOEL_IPV6,EIGEN_DOMEINEN_DOEL_CNAME');
  const g3 = gereedRecords('voorbeeld.nl', GEEN_VARIABELEN, [{ ascii: 'shop' }]);
  check('gereed: niets ingesteld → geen records, drie namen', g3.records.length === 0 && g3.ontbreekt.length === 3);

  const posts: Array<[string, Record<string, unknown>]> = [];
  const nep = maakStandClient({ service: 'identity', tabContext: 'tc', sourceOrigin: 'https://proef.invalid' }, async (url, data) => {
    posts.push([url, data as Record<string, unknown>]);
    return { data: url.endsWith('status') ? { uitslag: s('STAND_DNS_WIJST_HIER', ['1.2.3.4']) } : url.endsWith('favicon') ? { geen: true, reden: 'FAVICON_TE_GROOT' } : { subdomein: { ascii: 'shop', unicode: 'shop', dienst: 'hub' }, voorstel: { naam: 'shop', type: 'CNAME', waarde: 'voorbeeld.nl.' } } };
  });
  const u = await nep.status('d1', 'tls', 'shop');
  const f = await nep.favicon('d1');
  const m = await nep.subdomeinMaken('d1', 'shop', 'hub');
  check('client: status stuurt soort, subdomein en context', posts[0]![0] === STAND_API.status && posts[0]![1].soort === 'tls' && posts[0]![1].subdomein === 'shop' && posts[0]![1].tabContext === 'tc' && u.code === 'STAND_DNS_WIJST_HIER');
  check('client: favicon geeft het antwoord zelf', posts[1]![0] === STAND_API.favicon && 'geen' in f && f.reden === 'FAVICON_TE_GROOT');
  check('client: subdomein met dienst en voorstel', posts[2]![1].dienst === 'hub' && m.voorstel.type === 'CNAME');

  // ------------------------------------------------------------------------------------------- B: weergave (SSR)
  const gl = globalThis as Record<string, unknown>;
  if (!gl.window) {
    const niets = () => {};
    Object.assign(gl, { window: globalThis, addEventListener: niets, removeEventListener: niets, matchMedia: () => ({ matches: false, addEventListener: niets, removeEventListener: niets }),
      document: { addEventListener: niets, removeEventListener: niets, documentElement: { style: {}, classList: { contains: () => false, add: niets, remove: niets }, lang: 'uk' }, body: {} },
      location: { origin: 'https://proef.invalid', hostname: 'proef.invalid', host: 'proef.invalid', protocol: 'https:', pathname: '/', search: '', hash: '', href: 'https://proef.invalid/' },
      __TSV_CANONICAL_SERVICE__: new Proxy({}, { get: (_d, k) => (k === 'serviceIds' || k === 'publicServiceIds' ? [] : k === 'domains' || k === 'defaults' || k === 'tabs' ? {} : () => '') }) });
  }
  const { InfoTip } = await import('../../src/InfoTip');
  const { Standen, Naam, Favicoon, SubdomeinVorm } = await import('../../src/domeinen/DomeinBoom');
  const { Stappen } = await import('../../src/domeinen/DomeinHulp');
  const sc = new Proxy({}, { get: () => async () => { throw new Error('niet in SSR'); } }) as unknown as StandClient;

  const kort = renderToString(createElement(InfoTip, { label: 'Wat' }, 'tekst'));
  check('InfoTip zonder kaart: ongewijzigd (tooltip, verborgen)', kort.includes('role="tooltip"') && kort.includes('hidden') && !kort.includes('aria-haspopup'));
  const kaart = renderToString(createElement(InfoTip, { label: 'Wat', kaart: 'Titel' }, 'tekst'));
  check('InfoTip kaart: knop met dialog, dicht bij start', kaart.includes('aria-haspopup="dialog"') && kaart.includes('aria-expanded="false"') && !kaart.includes('role="dialog"') && !kaart.includes('tekst'));
  check('InfoTip kaart: dezelfde ronde knop', kaart.includes('class="info-tip-knop"') && kaart.includes('info-tip--kaart'));

  const standen = renderToString(createElement(Standen, { s: sc, t: uk, domeinId: 'd1', soorten: ['dns', 'tls', 'mail'], auto: false,
    begin: { dns: s('STAND_DNS_WIJST_HIER', ['198.51.100.24']), tls: s('STAND_TLS_BIJNA_VERLOPEN', [], { toon: 'wacht', soort: 'tls', dagen: 6 }) } }));
  check('standen: stip en «Зараз: …» per soort', (standen.match(/class="edd-stip"/g) || []).length === 3 && standen.includes('Зараз: <!-- -->Вказує сюди') && standen.includes('Скоро спливе'));
  check('standen: kleur per toon, niet gecontroleerd = stil', standen.includes('edd-chip is-goed') && standen.includes('edd-chip is-wacht') && standen.includes('edd-chip is-stil') && standen.includes('ще не перевірено'));
  check('standen: knop zegt dat tikken opnieuw controleert', standen.includes('Натисніть, щоб перевірити ще раз'));

  const naam = renderToString(createElement(Naam, { ascii: 'xn--80a1acn3a.xn--80aswg.xn--j1amh', unicode: 'пошта', zone: 'сайт.укр' }));
  check('naam: Unicode groot, Punycode als kleine label', naam.includes('пошта') && naam.includes('сайт.укр') && naam.includes('class="edd-puny"') && naam.indexOf('пошта') < naam.indexOf('xn--'));
  check('naam: geen label bij ASCII', !renderToString(createElement(Naam, { ascii: 'shop.voorbeeld.nl' })).includes('edd-puny'));
  const fav = renderToString(createElement(Favicoon, { s: sc, domeinId: 'd1', naam: 'сайт.укр', auto: false }));
  check('favicon: letter als terugval', fav.includes('is-letter') && fav.includes('С'));
  const vorm = renderToString(createElement(SubdomeinVorm, { s: sc, t: nl, domeinId: 'd1', domeinUnicode: 'voorbeeld.nl', onKlaar: () => {}, onAnnuleer: () => {} }));
  check('subdomeinvorm: veld, zone en dienstkeuze', vorm.includes('id="edd-sub-veld-d1"') && vorm.includes('edd-subvorm-zone">.<!-- -->voorbeeld.nl') && (vorm.match(/<option/g) || []).length === DOEL_DIENSTEN.length);
  const stappen = renderToString(createElement(Stappen, { stappen: [{ icoon: 'dns', tekst: 'Een', naar: { veld: 'x', label: 'Ga' } }, { icoon: 'vink', tekst: 'Twee' }], tip: 'Tip' }));
  check('stappen: genummerd, pictogram, verwijzing', (stappen.match(/<li/g) || []).length === 2 && (stappen.match(/<svg/g) || []).length === 3 && stappen.includes('edd-hulp-naar') && stappen.includes('Tip'));

  // ------------------------------------------------------------------------------------------- C: stijlen en bronnen
  const css = readFileSync('src/domeinen/eigen-domeinen.css', 'utf8');
  const deel = css.slice(css.indexOf('Частина 4.10'));
  const knop = readFileSync('src/hulp/hulp-knop.css', 'utf8');
  const kaartCss = knop.slice(knop.indexOf('deel 4.10'));
  const kleur = /#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(|(?<!-)\bwhite\b(?!-)|\bblack\b/i;
  check('css 4.10: alleen themavariabelen (geen eigen kleuren)', deel.length > 1000 && !kleur.test(deel.replace(/\/\*[\s\S]*?\*\//g, '')));
  check('css kaart: alleen themavariabelen', kaartCss.length > 500 && !kleur.test(kaartCss.replace(/\/\*[\s\S]*?\*\//g, '')));
  check('css 4.10: geen !important, geen position: fixed', !/!important|position:\s*fixed/.test(deel));
  check('css: GeheimInvoer krijgt themakleuren binnen .edd', /\.edd \.geheim-invoer input[^{]*\{[^}]*background: var\(--bg\)[^}]*color: var\(--text\)/.test(deel) && /\[data-scherm-toetsenbord\][^{]*\{[^}]*var\(--surface\)/.test(deel));
  check('css kaart: onderblad op smal scherm', /\.info-kaart\.is-blad\{[^}]*bottom:0/.test(kaartCss));
  const pagina = readFileSync('src/domeinen/EigenDomeinenDns.tsx', 'utf8') + readFileSync('src/domeinen/DnsDomeinPaneel.tsx', 'utf8') + readFileSync('src/domeinen/DnsRecords.tsx', 'utf8');
  check('bron: elke InfoTip op de pagina is een kaart', (pagina.match(/<InfoTip /g) || []).length === 6 && (pagina.match(/<InfoTip [^>]*kaart=/g) || []).length === 6);
  check('bron: verwijzingen wijzen naar bestaande id’s', [...pagina.matchAll(/veld: '([a-z-]+)'/g)].map((x) => x[1]!).every((id) => id === 'edd-sub-veld' || (id.startsWith('edd-tab-') && pagina.includes('id={`edd-tab-${id}`}')) || pagina.includes(`id='${id}'`) || pagina.includes(`id={\`${id}`)));

  const fout = resultaten.filter((r) => !r.ok);
  console.log(`${resultaten.length - fout.length}/${resultaten.length} geslaagd (domein-001-stand-ui)`);
  if (fout.length) process.exitCode = 1;
}
