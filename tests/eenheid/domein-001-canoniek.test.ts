// DOMEIN-001, Віха 2, частина 2.4 — карта власного домену в public/canonical-service.js та server/platform/onbekend-pad.ts.
// DOMEIN-001, mijlpaal 2, deel 2.4 — kaart van een eigen domein in canonical-service.js en onbekend-pad.ts.
// Звіряє правила оглядача (resolveEigen) з herkenAdres і перевіряє, що без карти поведінка не змінилася.
// Vergelijkt de browserregels met herkenAdres en controleert dat zonder kaart niets verandert.
import { domainToASCII } from 'node:url';
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { bouwDomeinKaart, herkenAdres, type DomeinKaart, type EigenDomeinRij } from '../../shared/eigen-domeinen-model';
import { onbekendAppPad, onbekendEigenDomeinPad } from '../../server/platform/onbekend-pad';

const resultaten: Array<{ naam: string; ok: boolean }> = [];
const check = (naam: string, ok: boolean, info = '') => { resultaten.push({ naam, ok }); console.log(`${ok ? 'OK  ' : 'FOUT'} ${naam}${info ? ` — ${info}` : ''}`); };
const A = (d: string) => domainToASCII(d);
const BRON = readFileSync('public/canonical-service.js', 'utf8');

type Runtime = {
  resolve: (loc: { hostname: string; pathname: string; search: string }) => { service: string; tab: string; onbekend: boolean; production: boolean; eigenDomein?: boolean; pathTab: string };
  tabs: Record<string, string[]>; tabSlug: (id: string) => string; domeinKaart: unknown;
};
function laad(kaart: DomeinKaart | null): Runtime {
  const leeg: unknown = new Proxy(function leeg() { /* заглушка */ }, { get: (_d, k) => (k === Symbol.iterator ? function* () { /* */ } : k === Symbol.toPrimitive ? () => '' : k === 'then' ? undefined : leeg), apply: () => leeg, construct: () => leeg as object, set: () => true });
  const opgeslagen: Record<string | symbol, unknown> = kaart ? { __TSV_DOMEIN_KAART__: Object.freeze(JSON.parse(JSON.stringify(kaart))) } : {};
  const venster = new Proxy(opgeslagen, { get: (o, k) => (k in o ? o[k] : leeg), set: (o, k, v) => { o[k] = v; return true; } });
  vm.runInContext(BRON, vm.createContext({ window: venster, URL, URLSearchParams, document: leeg, navigator: leeg, sessionStorage: leeg, localStorage: leeg, matchMedia: leeg, location: { hostname: '', pathname: '/', search: '' } }), { timeout: 500 });
  return opgeslagen.__TSV_CANONICAL_SERVICE__ as Runtime;
}
const domein = (o: Partial<EigenDomeinRij> = {}): EigenDomeinRij => ({ domein_ascii: A('мійдомен.укр'), domein_unicode: 'мійдомен.укр', routering_modus: 'A', taal_bundel: 'uk', status: 'actief', txt_bevestigd_op: '2026-11-30', ...o });
const enc = (s: string) => s.split('/').map((d) => encodeURIComponent(d)).join('/');

export async function main() {
  // Без карти · zonder kaart
  const zonder = laad(null);
  check('zonder kaart: domeinKaart = null', zonder.domeinKaart === null);
  const sys = zonder.resolve({ hostname: 'mail.tarasevych.com', pathname: '/postvak-in', search: '' });
  check('zonder kaart: mail.tarasevych.com/postvak-in → mail/inbox, productie', sys.service === 'mail' && sys.tab === 'inbox' && sys.production && !sys.onbekend);
  const sysFout = zonder.resolve({ hostname: 'mail.tarasevych.com', pathname: '/bestaat-niet', search: '' });
  check('zonder kaart: onbekend pad op systeemdomein blijft onbekend', sysFout.onbekend === true);
  const vreemd = zonder.resolve({ hostname: 'voorbeeld.nl', pathname: '/x', search: '' });
  check('zonder kaart: vreemde host → hub zoals voorheen, geen eigenDomein', vreemd.service === 'hub' && !vreemd.eigenDomein && !vreemd.onbekend);

  // З картою: звірка з herkenAdres · met kaart: vergelijking met herkenAdres
  const gevallen: Array<[string, Partial<EigenDomeinRij>, string, string]> = [
    ['A', {}, 'пошта.мійдомен.укр', '/вхідні'],
    ['A', {}, 'пошта.мійдомен.укр', '/postvak-in'],
    ['A', {}, 'пошта.мійдомен.укр', '/немає'],
    ['A', {}, 'хмара.мійдомен.укр', '/файли'],
    ['A', {}, 'мійдомен.укр', '/'],
    ['A', {}, 'мійдомен.укр', '/календар'],
    ['B', { routering_modus: 'B' }, 'мійдомен.укр', '/пошта/вхідні'],
    ['B', { routering_modus: 'B' }, 'мійдомен.укр', '/хмара/файли'],
    ['B', { routering_modus: 'B' }, 'мійдомен.укр', '/невідоме'],
    ['nl', { domein_ascii: 'mijndomein.nl', domein_unicode: 'mijndomein.nl', taal_bundel: 'nl' }, 'post.mijndomein.nl', '/postvak-in'],
    ['nl', { domein_ascii: 'mijndomein.nl', domein_unicode: 'mijndomein.nl', taal_bundel: 'nl' }, 'wolk.mijndomein.nl', '/bestanden'],
  ];
  const synoniemen: Record<string, string> = {};
  for (const lijst of Object.values(zonder.tabs)) for (const id of lijst) { const s = zonder.tabSlug(id); if (s !== id) synoniemen[s] = id; }
  const tmp = mkdtempSync(path.join(tmpdir(), 'domein-001-'));
  writeFileSync(path.join(tmp, 'canonical-service.js'), BRON);
  try {
    for (const [soort, o, host, pad] of gevallen) {
      const r = bouwDomeinKaart(domein(o), []);
      if (!r.ok) { check(`${soort} ${host}${pad}: kaart`, false); continue; }
      const rt = laad(r.kaart);
      const b = rt.resolve({ hostname: A(host), pathname: enc(pad), search: '' });
      const h = herkenAdres(r.kaart, A(host), enc(pad), synoniemen, zonder.tabs);
      const zelfde = h.soort === 'dienst' && b.service === h.dienst && b.onbekend === h.onbekend && (h.onbekend || h.tab === '' || b.tab === h.tab);
      check(`${soort} ${host}${pad}: browser = herkenAdres (${b.service}/${b.tab}${b.onbekend ? ', onbekend' : ''})`, zelfde && b.eigenDomein === true && b.production === false, JSON.stringify({ b, h }));
      const server = onbekendEigenDomeinPad(tmp, r.kaart, A(host), new URL(`https://${A(host)}${enc(pad)}`));
      check(`${soort} ${host}${pad}: server-404 = browser`, server === b.onbekend);
    }
    // Системний домен на сервері без змін · systeemdomein op de server ongewijzigd
    check('server: systeemdomein onbekend pad → 404 zoals voorheen', onbekendAppPad(tmp, 'mail.tarasevych.com', new URL('https://mail.tarasevych.com/bestaat-niet')) === true);
    check('server: systeemdomein bekend pad → geen 404', onbekendAppPad(tmp, 'mail.tarasevych.com', new URL('https://mail.tarasevych.com/postvak-in')) === false);
    check('server: zonder kaart nooit 404 voor eigen domein', onbekendEigenDomeinPad(tmp, null, 'voorbeeld.nl', new URL('https://voorbeeld.nl/x')) === false);
  } finally { rmSync(tmp, { recursive: true, force: true }); }

  // Host не з карти при наявній карті · host buiten de kaart
  const k = bouwDomeinKaart(domein(), []);
  if (k.ok) {
    const rt = laad(k.kaart);
    const r = rt.resolve({ hostname: 'mail.tarasevych.com', pathname: '/postvak-in', search: '' });
    check('met kaart: systeemhost blijft systeemgedrag', r.production === true && r.service === 'mail' && !r.eigenDomein);
    const proto = rt.resolve({ hostname: '__proto__', pathname: '/', search: '' });
    check('met kaart: __proto__ als host → geen eigen domein', !proto.eigenDomein);
  }

  // index.html і public/__domein-kaart.js
  const html = readFileSync('index.html', 'utf8');
  check('index.html: __domein-kaart.js vóór canonical-service.js', html.indexOf('<script src="./__domein-kaart.js"></script>') > 0 && html.indexOf('./__domein-kaart.js') < html.indexOf('./canonical-service.js'));
  check('public/__domein-kaart.js = /* standaard */', readFileSync('public/__domein-kaart.js', 'utf8').trim() === '/* standaard */');

  const mis = resultaten.filter((r) => !r.ok).length;
  console.log(`\n${resultaten.length - mis}/${resultaten.length} geslaagd (domein-001-canoniek)`);
  return mis ? 1 : 0;
}
