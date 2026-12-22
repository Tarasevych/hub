// «Сайт оновлено» (18.10.2026): een tabblad dat vóór een installatie geopend was, draaide live nog een uur de oude code (de
// oplossing voor het springen van de pagina leek «niet te werken»). Bewijst de beslisregels, de detectie van onopgeslagen invoer,
// dat de build zijn versie meegeeft, dat de strook als eigen root start en dat de service worker HTML eerst uit de eigen cache
// geeft (het scherm blijft) en daarna op de achtergrond ververst. /api/ blijft buiten de cache.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { checker } from './hulp/nep-google';
import { INTERVAL_MS, MIN_TUSSEN_MS, beslis, heeftOnopgeslagen, isServerStoring, meldServerAntwoord, opServerStoring, serverStoring, veldGewijzigd } from '../../src/platform/nieuwe-versie';

const W = process.cwd();
const lees = (p: string) => readFileSync(join(W, p), 'utf8');

export async function main(): Promise<number> {
  const { check, einde } = checker('nieuwe-versie');
  const oud = '20261018-151122', nieuw = '20261018-153026';
  const b = (o: Partial<Parameters<typeof beslis>[0]>) => beslis({ ingebouwd: oud, server: nieuw, zichtbaar: true, onopgeslagen: false, uitgesteld: '', ...o });
  check('oud gedrag nagebootst: zonder vergelijking merkt een open tabblad niets (zelfde versie = niets)', b({ server: oud }) === 'niets');
  check('nieuwe serverversie + zichtbaar → strook tonen (nooit vanzelf herladen terwijl de gebruiker kijkt)', b({}) === 'toon');
  check('nieuwe versie + verborgen + niets onopgeslagen → vanzelf herladen', b({ zichtbaar: false }) === 'herlaad');
  check('nieuwe versie + verborgen + onopgeslagen invoer → NIET herladen, strook tonen', b({ zichtbaar: false, onopgeslagen: true }) === 'toon');
  check('«Пізніше» voor deze versie → niets; bij een volgende versie weer tonen', b({ uitgesteld: nieuw }) === 'niets' && b({ uitgesteld: nieuw, server: '20261018-170000' }) === 'toon');
  check('geen of ongeldige versie (build zonder UITROL-VERSIE, foutpagina) → nooit een valse melding', b({ ingebouwd: '' }) === 'niets' && b({ server: '' }) === 'niets' && b({ server: '<html>' }) === 'niets' && b({ ingebouwd: 'dev' }) === 'niets');
  check(`interval ${INTERVAL_MS / 1000} s, nooit vaker dan elke ${MIN_TUSSEN_MS / 1000} s`, INTERVAL_MS === 60_000 && MIN_TUSSEN_MS >= 10_000);

  const veld = (o: Record<string, unknown>) => ({ tagName: 'INPUT', type: 'text', value: '', defaultValue: '', hasAttribute: () => false, ...o });
  check('veld: ongewijzigd tekstveld → niets onopgeslagen', veldGewijzigd(veld({})) === false && veldGewijzigd(veld({ value: 'x', defaultValue: 'x' })) === false);
  check('veld: getypte tekst → onopgeslagen', veldGewijzigd(veld({ value: 'concept' })) === true);
  check('veld: textarea met nieuwe tekst of met data-concept → onopgeslagen', veldGewijzigd({ tagName: 'TEXTAREA', value: 'brief', defaultValue: '' }) && veldGewijzigd({ tagName: 'TEXTAREA', value: 'x', defaultValue: 'x', hasAttribute: (n: string) => n === 'data-concept' }));
  check('veld: verborgen/knop/bestand tellen niet', !veldGewijzigd(veld({ type: 'hidden', value: 'a' })) && !veldGewijzigd(veld({ type: 'submit', value: 'a' })) && !veldGewijzigd(veld({ type: 'file', value: 'C:\\\\x' })));
  check('veld: aangevinkt vakje anders dan standaard → onopgeslagen', veldGewijzigd(veld({ type: 'checkbox', checked: true, defaultChecked: false })) && !veldGewijzigd(veld({ type: 'checkbox', checked: true, defaultChecked: true })));
  check('veld: contenteditable met inhoud → onopgeslagen', veldGewijzigd({ tagName: 'DIV', isContentEditable: true, textContent: 'tekst' }) && !veldGewijzigd({ tagName: 'DIV', isContentEditable: true, textContent: '  ' }));
  check('document: één gewijzigd veld volstaat', heeftOnopgeslagen({ querySelectorAll: () => [veld({}), veld({ value: 'x' })] }) && !heeftOnopgeslagen({ querySelectorAll: () => [veld({})] }));

  const vite = lees('vite.config.ts'), main = lees('src/hoofd.tsx'), band = lees('src/platform/NieuweVersieBand.tsx'), sw = lees('public/service-worker.js');
  check('build zet de eigen versie in de bundel (__MR_BOUW_VERSIE__ uit UITROL-VERSIE)', /define:\s*\{\s*__MR_BOUW_VERSIE__/.test(vite) && /readFileSync\('UITROL-VERSIE'/.test(vite));
  check('strook start als eigen root (na de app)', main.includes("import('./platform/NieuweVersieBand')"));
  check('controle bij terugkeer naar het tabblad + interval alleen als zichtbaar', /visibilitychange/.test(band) && /document\.visibilityState === 'visible'\) void controleer\(\)/.test(band));
  check('/api/version zonder cache (no-store)', /fetch\('\/api\/version', \{ cache: 'no-store'/.test(band));
  check('service worker: navigatie netwerk-eerst met terugval op eigen cache (geolocation=(self)) zonder verbinding; /api/ nooit uit de cache; skipWaiting + clients.claim', /request\.mode==='navigate'\)\{[\s\S]{0,1200}?geolocation=\\\(self\\\)/.test(sw) && sw.indexOf('const fresh=await netwerk;if(fresh)return fresh') < sw.indexOf('cache.match(stableRequest)') && /fetch\(request,\{cache:'no-cache'\}\)/.test(sw) && /pathname\.startsWith\('\/api\/'\)/.test(sw) && /skipWaiting\(\)/.test(sw) && /clients\.claim\(\)/.test(sw));
  check('build vult bouwstempel in dist/service-worker.js in (serviceWorkerBuildPlugin → __MR_SW_BUILD__)', sw.includes("BUILD_STAMP='__MR_SW_BUILD__'") && vite.includes('serviceWorkerBuildPlugin'));

  // R2: поведінкова симуляція service-worker.js (застаріле HTML після 5+ випусків, очищення Cloudflare JSD, автономний режим, інвалідація за відбитком складання).
  {
    const opslag = new Map<string, Map<string, Response>>();
    opslag.set('tsv-canonical-shell-v10', new Map([
      ['https://huis.tarasevych.com/', new Response('<!doctype html><script type="module" src="./assets/index-CThUxtw_.js"></script>', {
        status: 200,
        headers: { 'Content-Type': 'text/html; charset=utf-8', 'Permissions-Policy': 'geolocation=(self)' },
      })],
    ]));
    const gestempeldeSw = sw.replace('__MR_SW_BUILD__', '20261212-172000-abcdef123456');
    const luisteraars: Record<string, (ev: Record<string, unknown>) => void> = {};
    let online = true;
    const nepCaches = {
      async open(naam: string) {
        let m = opslag.get(naam);
        if (!m) { m = new Map(); opslag.set(naam, m); }
        const sleutel = (r: Request | string) => typeof r === 'string' ? r : r.url;
        return {
          async match(r: Request | string) { const hit = m!.get(sleutel(r)); return hit ? hit.clone() : undefined; },
          async put(r: Request | string, resp: Response) { m!.set(sleutel(r), resp.clone()); },
          async addAll() { /* niet nodig voor fetch/activate-proef */ },
        };
      },
      async keys() { return [...opslag.keys()]; },
      async delete(naam: string) { return opslag.delete(naam); },
    };
    const nepSelf = {
      location: { href: 'https://huis.tarasevych.com/service-worker.js', origin: 'https://huis.tarasevych.com' },
      addEventListener(type: string, fn: (ev: Record<string, unknown>) => void) { luisteraars[type] = fn; },
      skipWaiting: async () => undefined,
      clients: { claim: async () => undefined },
    };
    runInNewContext(gestempeldeSw, {
      self: nepSelf,
      caches: nepCaches,
      URL,
      Request,
      Response,
      Headers,
      fetch: async () => {
        if (!online) throw new TypeError('Failed to fetch');
        return new Response(
          '<!doctype html><head><script src="./canonical-security.js"></script></head><body><script type="module" src="./assets/index-NIEUW999.js"></script><script>(function(){window.__CF$cv$params={r:"1"};var a=document.createElement("script");a.src="/cdn-cgi/challenge-platform/scripts/jsd/main.js";})();</script></body>',
          { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Permissions-Policy': 'geolocation=(self)' } },
        );
      },
    });
    // 1. Навіть якщо старе проміжне сховище ще присутнє до activate, навігація в мережі віддає свіжий пакунок і вирізає вбудований сценарій Cloudflare JSD.
    let antwoordPromise: Promise<Response> | null = null;
    const navReq = Object.assign(new Request('https://huis.tarasevych.com/overzicht', { method: 'GET' }), {});
    Object.defineProperty(navReq, 'mode', { value: 'navigate' });
    luisteraars.fetch({ request: navReq, waitUntil: () => undefined, respondWith: (p: Promise<Response>) => { antwoordPromise = p; } });
    const onlineHtml = await (await antwoordPromise!).text();
    check('R2: online navigatie op huis.tarasevych.com geeft verse index-NIEUW999.js (nooit verouderde index-CThUxtw_.js) en verwijdert inline Cloudflare-JSD',
      onlineHtml.includes('index-NIEUW999.js') && !onlineHtml.includes('index-CThUxtw_.js') && !onlineHtml.includes('__CF$cv$params'));

    // 2. Автономний режим: повертає збережену оболонку без помилки мережі.
    online = false;
    antwoordPromise = null;
    luisteraars.fetch({ request: navReq, waitUntil: () => undefined, respondWith: (p: Promise<Response>) => { antwoordPromise = p; } });
    const offlineHtml = await (await antwoordPromise!).text();
    check('R2: offline navigatie valt veilig terug op de laatst bewaarde en opgeschoonde shell',
      offlineHtml.includes('index-NIEUW999.js') && !offlineHtml.includes('__CF$cv$params'));

    // 3. Подія activate із новим відбитком складання видаляє старе проміжне сховище tsv-canonical-shell-v10.
    let actPromise: Promise<unknown> | null = null;
    luisteraars.activate({ waitUntil: (p: Promise<unknown>) => { actPromise = p; } });
    await actPromise;
    check('R2: activate met nieuwe bouwstempel verwijdert oude tsv-canonical-shell-v10-cache gegarandeerd',
      !opslag.has('tsv-canonical-shell-v10') && opslag.has('tsv-canonical-shell-v10-20261212-172000-abcdef123456'));
  }
  check('bij een nieuwe versie wordt ook de service worker bijgewerkt', /getRegistration\?\.\(\)\.then\(\(reg\) => reg\?\.update\(\)\)/.test(band));
  // G4 (audit 19.10.2026): strook «Сервер тимчасово недоступний» bij 502/503/504/520–530, weg bij de volgende geslaagde respons.
  check('G4: isServerStoring: 502/503/504/520/530 ja; 200/401/404/500 nee', [502, 503, 504, 520, 530].every(isServerStoring) && ![200, 401, 404, 500, 429].some(isServerStoring));
  const gezien: boolean[] = []; const los = opServerStoring((v) => gezien.push(v));
  meldServerAntwoord(200); meldServerAntwoord(502); meldServerAntwoord(503); meldServerAntwoord(404); meldServerAntwoord(200); los();
  check('G4: storing wordt één keer gemeld, herstel bij de eerste niet-storing-respons (ook 404)', gezien.join() === 'true,false' && !serverStoring());
  const cl = readFileSync(join('src', 'platform', 'client.ts'), 'utf8'); const bn = readFileSync(join('src', 'CanoniekVerbindingBand.tsx'), 'utf8');
  // Punt 3 van de audit 19.10.2026: de plakkaat zegt niet meer «Сервер тимчасово недоступний — Імовірно, встановлюється
  // оновлення», want dat was een gok. De melding komt nu uit shared/foutuitleg.ts met de code, de dienst, het tijdstip en het
  // pogingnummer, en elke respons meldt die feiten mee (route, code, rauw lichaam). Zie tests/eenheid/foutuitleg-20261019.test.ts.
  check('G4: client.ts meldt elke respons MET de feiten; versie-poll meldt en pollt sneller bij storing; banner toont de server-fase', /meldServerAntwoord\(response\.status, \{ route,/.test(cl) && /meldServerAntwoord\(r\.status, \{ route: 'GET \/api\/version' \}\)/.test(band) && /STORING_POLL_MS/.test(band)
    && /opServerStoring\(zet\)/.test(bn) && /legUit\(taal, feiten\)/.test(bn) && !/Сервер тимчасово недоступний/.test(bn.replace(/\/\/.*$/gm, '')) && /data-connection='server'/.test(readFileSync(join('src', 'canoniek-omlijsting.css'), 'utf8')));
  return einde();
}
