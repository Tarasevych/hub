// DOMEIN-001, Віха 2, частина 2.2 — модульні випробування моделі режимів А/Б/В (shared/eigen-domeinen-model.ts).
// DOMEIN-001, mijlpaal 2, deel 2.2 — eenheidstests voor het model van de modi A/B/C.
import { domainToASCII } from 'node:url';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import {
  adresVoor, bouwDomeinKaart, domeinKaartScript, herkenAdres, type EigenDomeinRij, type EigenDomeinRouteRij,
} from '../../shared/eigen-domeinen-model';

const resultaten: Array<{ naam: string; ok: boolean }> = [];
const check = (naam: string, ok: boolean, info = '') => { resultaten.push({ naam, ok }); console.log(`${ok ? 'OK  ' : 'FOUT'} ${naam}${info ? ` — ${info}` : ''}`); };
const A = (d: string) => domainToASCII(d);

const domein = (o: Partial<EigenDomeinRij> = {}): EigenDomeinRij => ({
  domein_ascii: A('мійдомен.укр'), domein_unicode: 'мійдомен.укр', routering_modus: 'A', taal_bundel: 'uk',
  status: 'actief', txt_bevestigd_op: '2026-11-30T10:00:00Z', ...o,
});
const route = (o: Partial<EigenDomeinRouteRij>): EigenDomeinRouteRij => ({
  subdomein_ascii: '', pad_voorvoegsel: '', doel_dienst: 'hub', vaste_tab: '', doel_pad_code: '', tab_aliassen: {}, actief: true, ...o,
});

// TAB_SLUG і tabs беремо з самого public/canonical-service.js — одне джерело правди. · Uit canonical-service.js zelf.
function canoniek(): { TAB_SLUG: Record<string, string>; tabs: Record<string, string[]> } {
  const bron = readFileSync('public/canonical-service.js', 'utf8');
  const leeg: unknown = new Proxy(function leeg() { /* заглушка */ }, { get: (_d, k) => (k === Symbol.iterator ? function* () { /* */ } : k === Symbol.toPrimitive ? () => '' : k === 'then' ? undefined : leeg), apply: () => leeg, construct: () => leeg as object, set: () => true });
  const opgeslagen: Record<string | symbol, unknown> = {};
  const venster = new Proxy(opgeslagen, { get: (o, k) => (k in o ? o[k] : leeg), set: (o, k, v) => { o[k] = v; return true; } });
  vm.runInContext(bron, vm.createContext({ window: venster, URL, URLSearchParams, document: leeg, navigator: leeg, sessionStorage: leeg, localStorage: leeg, matchMedia: leeg, location: { hostname: '', pathname: '/', search: '' } }), { timeout: 500 });
  const c = opgeslagen.__TSV_CANONICAL_SERVICE__ as { tabs: Record<string, string[]>; tabSlug: (id: string) => string };
  const TAB_SLUG: Record<string, string> = {};
  for (const lijst of Object.values(c.tabs)) for (const id of lijst) { const s = c.tabSlug(id); if (s !== id) TAB_SLUG[s] = id; }
  return { TAB_SLUG, tabs: c.tabs };
}

export async function main() {
  const { TAB_SLUG, tabs } = canoniek();
  check('canonical-service.js geladen (TAB_SLUG bevat postvak-in → inbox)', TAB_SLUG['postvak-in'] === 'inbox');

  // Режим А, готовий набір uk · modus A, taalset uk
  const a = bouwDomeinKaart(domein(), []);
  check('modus A: kaart gebouwd', a.ok);
  if (a.ok) {
    const k = a.kaart;
    const post = herkenAdres(k, A('пошта.мійдомен.укр'), '/%D0%B2%D1%85%D1%96%D0%B4%D0%BD%D1%96', TAB_SLUG, tabs);
    check('A: пошта.мійдомен.укр/вхідні → mail/inbox', post.soort === 'dienst' && post.dienst === 'mail' && post.tab === 'inbox' && !post.onbekend, JSON.stringify(post));
    const nlSyn = herkenAdres(k, A('пошта.мійдомен.укр'), '/postvak-in', TAB_SLUG, tabs);
    check('A: oud Nederlands segment postvak-in blijft geldig', nlSyn.soort === 'dienst' && nlSyn.tab === 'inbox' && !nlSyn.onbekend);
    const hub = herkenAdres(k, A('мійдомен.укр'), '/', TAB_SLUG, tabs);
    check('A: hoofddomein → hub', hub.soort === 'dienst' && hub.dienst === 'hub' && hub.tab === '');
    const wolk = herkenAdres(k, A('хмара.мійдомен.укр'), '/файли', TAB_SLUG, tabs);
    check('A: хмара.мійдомен.укр/файли → cloud/files', wolk.soort === 'dienst' && wolk.dienst === 'cloud' && wolk.tab === 'files');
    const inst = herkenAdres(k, A('налаштування.мійдомен.укр'), '/домени', TAB_SLUG);
    check('A: налаштування.мійдомен.укр/домени → identity/domeinen', inst.soort === 'dienst' && inst.dienst === 'identity' && inst.tab === 'domeinen');
    const fout = herkenAdres(k, A('пошта.мійдомен.укр'), '/немає-такої', TAB_SLUG, tabs);
    check('A: onbekend tabblad → onbekend = true (404)', fout.soort === 'dienst' && fout.onbekend === true);
    check('A: onbekende host → onbekend-host', herkenAdres(k, A('інше.мійдомен.укр'), '/', TAB_SLUG).soort === 'onbekend-host');
    check('A: systeempad /api/… → systeem', herkenAdres(k, A('пошта.мійдомен.укр'), '/api/mail', TAB_SLUG).soort === 'systeem');
    check('A: /__domein-kaart.js → systeem', herkenAdres(k, A('мійдомен.укр'), '/__domein-kaart.js').soort === 'systeem');
    check('A: /.well-known/mta-sts.txt → systeem', herkenAdres(k, A('mta-sts.мійдомен.укр'), '/.well-known/mta-sts.txt').soort === 'systeem');
    check('A: Unicode-host als invoer werkt ook', herkenAdres(k, 'пошта.мійдомен.укр', '/').soort === 'dienst');
    check('A: host met poort werkt', herkenAdres(k, `${A('пошта.мійдомен.укр')}:443`, '/').soort === 'dienst');
    check('A: adresVoor(mail, inbox)', adresVoor(k, 'mail', 'inbox') === `https://${A('пошта.мійдомен.укр')}/${encodeURIComponent('вхідні')}`, String(adresVoor(k, 'mail', 'inbox')));
    check('A: adresVoor(hub)', adresVoor(k, 'hub') === `https://${A('мійдомен.укр')}/`);
  }

  // Режим А, набір nl · modus A, taalset nl
  const n = bouwDomeinKaart(domein({ domein_ascii: 'mijndomein.nl', domein_unicode: 'mijndomein.nl', taal_bundel: 'nl' }), []);
  check('A/nl: post.mijndomein.nl/postvak-in → mail/inbox', n.ok && (() => { const r = herkenAdres(n.kaart, 'post.mijndomein.nl', '/postvak-in', TAB_SLUG, tabs); return r.soort === 'dienst' && r.dienst === 'mail' && r.tab === 'inbox'; })());
  check('A/nl: wolk.mijndomein.nl/bestanden → cloud/files', n.ok && (() => { const r = herkenAdres(n.kaart, 'wolk.mijndomein.nl', '/bestanden', TAB_SLUG, tabs); return r.soort === 'dienst' && r.dienst === 'cloud' && r.tab === 'files'; })());

  // Режим Б · modus B
  const b = bouwDomeinKaart(domein({ routering_modus: 'B' }), []);
  check('modus B: kaart gebouwd', b.ok);
  if (b.ok) {
    const r = herkenAdres(b.kaart, A('мійдомен.укр'), '/пошта/вхідні', TAB_SLUG, tabs);
    check('B: мійдомен.укр/пошта/вхідні → mail/inbox', r.soort === 'dienst' && r.dienst === 'mail' && r.tab === 'inbox', JSON.stringify(r));
    const w = herkenAdres(b.kaart, A('мійдомен.укр'), '/хмара/файли', TAB_SLUG, tabs);
    check('B: мійдомен.укр/хмара/файли → cloud/files', w.soort === 'dienst' && w.dienst === 'cloud' && w.tab === 'files');
    const h = herkenAdres(b.kaart, A('мійдомен.укр'), '/', TAB_SLUG, tabs);
    check('B: «/» → hub', h.soort === 'dienst' && h.dienst === 'hub');
    const hk = herkenAdres(b.kaart, A('мійдомен.укр'), '/календар', TAB_SLUG, tabs);
    check('B: /календар → hub/calendar', hk.soort === 'dienst' && hk.dienst === 'hub' && hk.tab === 'calendar');
    check('B: geen subdomeinen in de kaart', Object.keys(b.kaart.hosts).length === 1);
    check('B: adresVoor(mail, inbox)', adresVoor(b.kaart, 'mail', 'inbox') === `https://${A('мійдомен.укр')}/${encodeURIComponent('пошта')}/${encodeURIComponent('вхідні')}`);
  }

  // Режим В · modus C
  const c = bouwDomeinKaart(domein({ routering_modus: 'C', domein_ascii: A('пошта-родини.укр'), domein_unicode: 'пошта-родини.укр' }), [route({ doel_dienst: 'mail' })]);
  check('C: пошта-родини.укр → meteen mail', c.ok && (() => { const r = herkenAdres(c.kaart, A('пошта-родини.укр'), '/', TAB_SLUG, tabs); return r.soort === 'dienst' && r.dienst === 'mail'; })());
  const cg = bouwDomeinKaart(domein({ routering_modus: 'C' }), [route({ subdomein_ascii: A('фото.x').split('.')[0], doel_dienst: 'gedeeld_map', doel_pad_code: 'AbCdEfGhIjKlMnOpQr' })]);
  check('C: фото.мійдомен.укр → gedeelde map, hele pad naar doel', cg.ok && (() => { const r = herkenAdres(cg.kaart, A('фото.мійдомен.укр'), '/album/1'); return r.soort === 'dienst' && r.dienst === 'gedeeld_map' && r.rest.join('/') === 'album/1'; })());
  const cv = bouwDomeinKaart(domein({ routering_modus: 'C' }), [route({ subdomein_ascii: 'post', doel_dienst: 'mail', vaste_tab: 'inbox' })]);
  check('C: vaste tab → altijd inbox', cv.ok && (() => { const r = herkenAdres(cv.kaart, `post.${A('мійдомен.укр')}`, '/wat-dan-ook'); return r.soort === 'dienst' && r.tab === 'inbox'; })());

  // Власні псевдоніми вкладок і піддоменів · eigen aliassen
  const eigen = bouwDomeinKaart(domein({ taal_bundel: 'eigen' }), [route({ subdomein_ascii: A('листи.x').split('.')[0], doel_dienst: 'mail', tab_aliassen: { inbox: 'головні' } }), route({ doel_dienst: 'hub' })]);
  check('eigen: листи.мійдомен.укр/головні → mail/inbox', eigen.ok && (() => { const r = herkenAdres(eigen.kaart, A('листи.мійдомен.укр'), '/головні', TAB_SLUG, tabs); return r.soort === 'dienst' && r.dienst === 'mail' && r.tab === 'inbox'; })());

  // Відмови · weigeringen
  check('niet actief → KAART_DOMEIN_NIET_ACTIEF', (() => { const r = bouwDomeinKaart(domein({ status: 'wacht_op_txt' }), []); return !r.ok && r.fout.code === 'KAART_DOMEIN_NIET_ACTIEF'; })());
  check('zonder bevestigde TXT → KAART_DOMEIN_NIET_ACTIEF', (() => { const r = bouwDomeinKaart(domein({ txt_bevestigd_op: null }), []); return !r.ok; })());
  check('systeemdomein → KAART_DOMEIN_ONGELDIG', (() => { const r = bouwDomeinKaart(domein({ domein_ascii: 'hub.tarasevych.com' }), []); return !r.ok && r.fout.code === 'KAART_DOMEIN_ONGELDIG'; })());
  check('gereserveerd pad /api in route → KAART_ROUTE_ONGELDIG', (() => { const r = bouwDomeinKaart(domein({ routering_modus: 'B' }), [route({ pad_voorvoegsel: '/api', doel_dienst: 'mail' })]); return !r.ok && r.fout.code === 'KAART_ROUTE_ONGELDIG'; })());
  check('route met gemengd schrift → KAART_ROUTE_ONGELDIG', (() => { const r = bouwDomeinKaart(domein(), [route({ subdomein_ascii: domainToASCII('пoштa.x').split('.')[0], doel_dienst: 'mail' })]); return !r.ok; })());

  // /__domein-kaart.js
  check('script zonder kaart = /* standaard */', domeinKaartScript(null).trim() === '/* standaard */');
  if (a.ok) {
    const kwaad = { ...a.kaart, basisUnicode: '</script><script>alert(1)</script>\u2028' };
    const s = domeinKaartScript(kwaad);
    check('script: geen </script> en geen U+2028 in de uitvoer', !s.includes('</') && !s.includes('\u2028') && !s.includes('<'));
    const venster: Record<string, unknown> = {};
    vm.runInContext(s, vm.createContext({ window: venster }));
    const terug = venster.__TSV_DOMEIN_KAART__ as { basisUnicode: string };
    check('script: kaart komt ongeschonden terug en is bevroren', terug.basisUnicode === kwaad.basisUnicode && Object.isFrozen(terug));
  }

  const bron = readFileSync('shared/eigen-domeinen-model.ts', 'utf8');
  check('shared/eigen-domeinen-model.ts importeert niets uit node:*', !/from\s+['"]node:/.test(bron));

  const mis = resultaten.filter((r) => !r.ok).length;
  console.log(`\n${resultaten.length - mis}/${resultaten.length} geslaagd (domein-001-model)`);
  return mis ? 1 : 0;
}
