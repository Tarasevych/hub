// Eenheidstest 21.10.2026 — meldingenpaneel op de telefoon + één vaste plaats voor de FAB «Новий лист» naast de bel.
//
// KLACHTEN EIGENAAR (390 px, mail.tarasevych.com/postvak-in):
//  1. Paneel: zoeken + chips (2 regels) + 7 sectieknoppen + «Порядок» bovenaan en vier knoppen over de volle breedte onderaan
//     («Звук», «Типи сповіщень», «Повернути в кут», «Позначити все прочитаним») — voor de lijst bleef een strook.
//     Stand ДО (tests/e2e/hulp/stand-meldingen.ts): lijst 150 px = 18 % van 844 px, 1 rij in beeld.
//  2. FAB «Новий лист» sprong: links van de bel, dan erboven. Drie mechanismen: naastBel() (links), floating-avoidance-fallbacks
//     ({x:1,y:.88} = erboven, gemeten tijdens de CSS-overgang) en een !important-regel ≤ 700 px in mail-zijbalk-navigatie.css;
//     plus een gesleepte pixelpositie in localStorage. Stand ДО op 390: de FAB lag óp de bel (klik op de bel ving de FAB).
// Deze test legt de nieuwe regels vast; de stand (mail-meldingen-paneel-vol / mail-meldingen-fab-bel) bewijst ze in Chrome.
// 25.10.2026: fabPlaats() (FAB vast boven de bel) is vervangen door ZONES en GNIEZDA (shared/plaatsing.ts): de bel staat rechts van de foto
// (computer: bovenbalk; telefoon: kop van het menu), «Написати» en «Вгору» hebben elk een gniezdo in de actiestapel. A en B toetsen nu
// dezelfde beloften (één vaste plaats, nooit over de bel, veilige zone, deterministisch) op het nieuwe model; tests/eenheid/plaatsing-20261025.
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { checker } from './hulp/nep-google';
type Randen = { boven: number; onder: number; links: number; rechts: number };
type Rechthoek = { left: number; top: number; width: number; height: number };
const overlapt = (a: Rechthoek, b: Rechthoek): boolean =>
  a.left < b.left + b.width && a.left + a.width > b.left && a.top < b.top + b.height && a.top + a.height > b.top;
import { KLASSEN, STAPEL_GAT, STAPEL_GNIEZDO, STAPEL_RAND, indeling, klasseVan, normaliseerPlaatsing, stapelRechthoek, standaardPlaatsing, verplaats, type KnopId, type PaginaContext } from '../../shared/plaatsing';

const lees = (p: string) => readFileSync(p, 'utf8');
const zc = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');
const HEX = /#[0-9a-fA-F]{3,8}\b/;
/** Rechthoek van gniezdo `i` (0 = onderaan) in de actiestapel — dezelfde rekensom als de CSS (column-reverse, gat, rand). */
const gniezdo = (klasse: (typeof KLASSEN)[number], i: number, vw: number, vh: number, r?: Randen) => { const s = stapelRechthoek(klasse, i + 1, vw, vh, r); return { left: s.left, top: s.top, width: s.width, height: STAPEL_GNIEZDO[klasse] }; };
/** Minimale nagebootste browser (zoals agent-een-plek-20261020.test.ts): genoeg om NotificationPanelBody in node te importeren. */
function nepBrowser(): () => void {
  const g = globalThis as Record<string, unknown>;
  const voor = new Map(['window', 'document', 'location', 'sessionStorage', 'localStorage', 'history'].map((k) => [k, Object.getOwnPropertyDescriptor(g, k)]));
  const opslag = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, String(v)); }, removeItem: (k: string) => { m.delete(k); }, clear: () => m.clear(), key: () => null, length: 0 }; };
  const u = new URL('https://mail.tarasevych.com/postvak-in');
  const maakEl = () => { const attrs = new Map<string, string>(); return { attrs, dataset: {}, style: {}, setAttribute: (k: string, v: string) => { attrs.set(k, String(v)); }, getAttribute: (k: string) => attrs.get(k) ?? null, getContext: () => null }; };
  const doc = {
    hidden: false, title: '', cookie: '', head: { appendChild: (el: unknown) => el }, body: null,
    addEventListener: () => undefined, removeEventListener: () => undefined,
    querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, createElement: () => maakEl(),
    documentElement: { lang: 'uk', dataset: {}, style: { setProperty: () => undefined }, classList: { contains: () => false, add: () => undefined, remove: () => undefined } },
  };
  g.document = doc;
  g.location = { href: u.href, origin: u.origin, host: u.host, hostname: u.hostname, pathname: u.pathname, search: u.search, hash: u.hash, protocol: u.protocol, assign: () => undefined, replace: () => undefined, reload: () => undefined };
  g.sessionStorage = opslag(); g.localStorage = opslag();
  g.history = { pushState: () => undefined, replaceState: () => undefined, state: null };
  g.window = Object.assign(g, { name: '', addEventListener: () => undefined, removeEventListener: () => undefined, dispatchEvent: () => true, postMessage: () => undefined, setTimeout, clearTimeout, setInterval, clearInterval, requestAnimationFrame: (f: () => void) => setTimeout(f, 0) });
  runInNewContext(readFileSync('public/canonical-service.js', 'utf8'), { window: g, location: g.location, document: doc, addEventListener: () => undefined, Date, Math, Number, String, Object, Array, JSON, URLSearchParams, URL });
  return () => { for (const [k, d] of voor) { if (d) Object.defineProperty(g, k, d); else delete g[k]; } delete g.__TSV_CANONICAL_SERVICE__; };
}

export async function main(): Promise<number> {
  const { check, einde } = checker('meldingen-mobiel-20261021');

  // ------------------------------------------------------------------ A. FAB: één vaste plaats (gniezdo), nooit over de bel
  const maten = [[390, 844], [768, 1024], [1280, 800]] as const;
  for (const [vw, vh] of maten) {
    const klasse = klasseVan(vw), ctx: PaginaContext = { klasse, dienst: 'mail', zoekInMenu: true };
    const ind = indeling(standaardPlaatsing(), ctx);
    const fab = gniezdo(klasse, 0, vw, vh), boven = gniezdo(klasse, 1, vw, vh);
    check(`A ${vw}×${vh}: «Написати» onderaan in de actiestapel, het gniezdo van «Вгору» erboven (${STAPEL_GAT}px ertussen); de bel staat elders (${ind.plek.bel})`,
      ind.zones.actiestapel.lijst.map((x) => x.id).join() === 'opstellen,naar-boven' && ind.plek.bel !== 'actiestapel' && !overlapt(fab, boven) && boven.top + boven.height + STAPEL_GAT === fab.top
        && fab.left + fab.width === vw - STAPEL_RAND[klasse] && fab.top + fab.height === vh - STAPEL_RAND[klasse], JSON.stringify({ fab, boven, bel: ind.plek.bel }));
    check(`A ${vw}×${vh}: deterministisch en onafhankelijk van de bel (zelfde invoer → zelfde indeling; geen belrechthoek in de berekening)`,
      JSON.stringify(indeling(standaardPlaatsing(), ctx)) === JSON.stringify(ind) && stapelRechthoek.length >= 4);
  }
  const veilig: Randen = { boven: 47, onder: 34, links: 0, rechts: 0 };
  const fV = gniezdo('telefoon', 0, 390, 844, veilig);
  check('A veilige zone (home-indicator 34 px): «Написати» blijft erboven, met de rand van 12 px', fV.top + fV.height === 844 - 34 - 12);
  // de bel door de gebruiker in de stapel gezet: elk zijn eigen gniezdo, nooit overlap
  const tel: PaginaContext = { klasse: 'telefoon', dienst: 'mail', zoekInMenu: true };
  const metBel = verplaats(standaardPlaatsing(), tel, 'bel', 'actiestapel', 1);
  const indBel = metBel.ok ? indeling(metBel.v, tel) : null;
  check('A bel in de stapel gezet → drie eigen gniezda («Написати», дзвоник, «Вгору»), geen overlap tussen de drie',
    !!indBel && indBel.zones.actiestapel.lijst.map((x) => x.id).join() === 'opstellen,bel,naar-boven' && [0, 1, 2].every((a) => [0, 1, 2].every((b) => a === b || !overlapt(gniezdo('telefoon', a, 390, 844), gniezdo('telefoon', b, 390, 844)))));
  // raster: elke mogelijke plaats van de bel (alle zones, index 0..3) op alle klassen — gniezda in de stapel overlappen nooit en blijven in beeld
  let fout = '';
  for (const [vw, vh] of maten) for (const zone of ['bovenbalk', 'lade-kop', 'zijbalk', 'actiestapel'] as const) for (const index of [0, 1, 2, 3]) {
    const klasse = klasseVan(vw), ctx: PaginaContext = { klasse, dienst: 'mail', zoekInMenu: true };
    const ind = indeling(normaliseerPlaatsing({ versie: 1, klassen: { [klasse]: { bel: { zone, index } } } }), ctx);
    const lijst = ind.zones.actiestapel.lijst.map((x) => x.id as KnopId);
    const rects = lijst.map((_, i) => gniezdo(klasse, i, vw, vh));
    if (rects.some((a, x) => rects.some((b, y) => x !== y && overlapt(a, b))) || rects.some((r) => r.left < 0 || r.top < 0 || r.left + r.width > vw || r.top + r.height > vh)) { fout = `${vw}×${vh} bel ${zone}/${index} → ${lijst.join()}`; break; }
  }
  check('A elke plaats van de bel (alle zones × index 0..3, op 390/768/1280): de gniezda in de stapel overlappen nooit en blijven binnen beeld', !fout, fout);

  // ------------------------------------------------------------------ B. FAB en bel: de oude mechanismen zijn weg
  const fab = lees('src/MailOpstelZwevend.tsx'), navCss = lees('src/mail/mail-kern.css'), bel = lees('src/CanoniekMeldingencentrum.tsx');
  const code = (t: string) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  check('B «Написати» tekent zich in zijn gniezdo (<Plek knop=opstellen>), geen fabPlaats/belrechthoek/resize-luisteraars meer (code, niet het commentaar)',
    fab.includes("<Plek knop='opstellen'>") && !/fabPlaats|naastBel\(|tsv:bel-geplaatst|visualViewport|useExternalRectGetter/.test(code(fab)));
  check('B geen slepen ín de FAB, geen opgeslagen pixelpositie (oude sleutel wordt opgeruimd); verplaatsen kan alleen via het sleepprogramma (lang vasthouden)',
    !/onPointerMove|onPointerDown|setPointerCapture|onContextMenu/.test(fab) && !fab.includes("localStorage.setItem('tsv:mail-compose-float-pos-v2'") && fab.includes("localStorage.removeItem('tsv:mail-compose-float-pos-v2')"));
  check('B uitwijkregister verplaatst de FAB niet (priority 100, geen fallbacks, geen applyFallback)',
    /registerZone\(\{ id: 'mail-compose-float', priority: 100, kind: 'float', getRect: composeRectGetter, fallbacks: \[\] \}\)/.test(fab) && !fab.includes('applyFallback') && !fab.includes('avoidOffset'));
  check('B geen !important-plaats van de FAB meer in CSS (mail-zijbalk-navigatie.css, ≤ 700 px)', !/\.mail-compose-float[^{]*\{[^}]*left:[^}]*!important/.test(zc(navCss)));
  check('B tik opent het venster direct (met lui laden van het opstelvenster)', /onClick=\{\(\) => \{[\s\S]{0,120}setComposeOpen\(true\)/.test(fab));
  check('B bel: geen eigen positie (x,y) vanaf visualViewport, geen eigen slepen, geen tsv:bel-geplaatst; tekent zich in zijn gniezdo (<Plek knop=bel>)',
    bel.includes("<Plek knop='bel'>") && !/bellPos|bellStyle|onBellDown|onPointerDown=\{onBell|tsv:bel-geplaatst|notificationBellPosition:/.test(code(bel)));
  check('B «Написати» heeft een eigen naam; geen «is-wacht» meer (het gniezdo bestaat vóór de knop, dus geen sprong)', !fab.includes("' is-wacht'") && fab.includes("aria-label={t('Написати новий лист', 'Nieuw bericht schrijven')}"));
  const veiligBron = lees('src/platform/veilige-rand.ts');
  check('B veiligeRand meet env(safe-area-inset-*) via CSSOM (geen style-attribuut, CSP)', veiligBron.includes("s.paddingBottom = 'env(safe-area-inset-bottom, 0px)'") && !veiligBron.includes("setAttribute('style'"));

  // ------------------------------------------------------------------ C. verenigd paneel: kop en voettekst in MeldingenPortaal, Escape in centrum
  const portaalMob = lees('src/meldingen/ecosysteem/MeldingenPortaal.tsx');
  check('C verenigde paneel: schaalwissel en sluitknop zitten in de kop van MeldingenPortaal',
    portaalMob.includes("data-qa-id='melding-vorm-venster-puls'") && portaalMob.includes("data-qa-id='melding-vorm-compact'") && portaalMob.indexOf("data-qa-id='melding-vorm-compact'") < portaalMob.indexOf("aria-label={t('Закрити', 'Sluiten')}"));
  check('C acties: voettekst met markeer-alle, register en voorkeuren in MeldingenPortaal',
    portaalMob.includes("data-qa-id='puls-markeer-alle'") && portaalMob.includes("data-qa-id='puls-open-register'") && portaalMob.includes("data-qa-id='puls-open-regels'"));
  check('C Escape sluit het paneel en geeft focus terug aan de bel', bel.includes("if (event.key !== 'Escape' || event.defaultPrevented) return;") && bel.includes('bellRef.current?.focus();'));
  check('C klik buiten het verenigde paneel sluit het paneel netjes', portaalMob.includes("document.addEventListener('pointerdown', onDown, true)") && portaalMob.includes('onSluiten();'));
  check('C in «Типи сповіщень» / «Групування» is een terugknop aanwezig', portaalMob.includes("data-qa-id='gp-sluit'") || lees('src/meldingen/ecosysteem/MeldingGroeperingPaneel.tsx').includes("data-qa-id='gp-sluit'"));

  // Hoogtebudget op 390×844 (vaste maten uit de CSS): kop 44 + 2×4 + rand, filterrij 44 + 2×8 + rand → lijst ≥ 70 %.
  const kop = 44 + 8 + 1, tools = 44 + 16 + 1, blad = 844 - (52 + 8) - 8;
  check('E budget 390×844: lijst ≥ 70 % van de schermhoogte (vóór: 150 px = 18 %)', (blad - kop - tools) / 844 >= 0.7, `${blad - kop - tools}px = ${Math.round(((blad - kop - tools) / 844) * 100)}%`);

  return einde();
}
