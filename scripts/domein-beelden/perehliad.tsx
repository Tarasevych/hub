// DOMEIN-001 — самостійний перегляд сторінки «Власні домени» в оглядачі (один файл HTML, без мережі). Справжній код
// сторінки й справжні клієнти (maakDnsClient, maakStandClient через api.post → fetch); fetch перехоплює вбудована
// підставка maquette-server.ts. Угорі — тонка смуга: тема (справжні змінні тем сайту), мова, позначка «вигадані дані».
// DOMEIN-001 — losse voorvertoning van «Eigen domeinen»: echte paginacode en echte clients; fetch gaat naar de
// ingebouwde nepserver. Bovenaan een smalle balk: thema (echte themavariabelen), taal, melding «verzonnen gegevens».
import { createRoot } from 'react-dom/client';
import { Suspense, useEffect, useState } from 'react';
import '../../src/ontwerp/tokens.css';
import '../../src/maquette-kern/maquette-tokens.css';
import '../../src/maquette-kern/maquette-klassiek.css';
import '../../src/thema/paletten.css';
import EigenDomeinenDns from '../../src/domeinen/EigenDomeinenDns';
import { installeerMaquetteServer } from './maquette-server';
import './harnas.css';
import './perehliad.css';

installeerMaquetteServer();

type Taal = 'uk' | 'nl';
// [sleutel, palet, thema, uk, nl] — як useThema (src/thema/kern.ts PALETTEN) · zoals useThema
const THEMAS: Array<[string, string, 'light' | 'dark', string, string]> = [
  ['licht', 'maquette', 'light', 'Світла', 'Licht'], ['donker', 'maquette', 'dark', 'Темна', 'Donker'],
  ['klassiek-wit', 'klassiek-wit', 'light', 'Класика біла', 'Klassiek wit'], ['klassiek-zwart', 'klassiek-zwart', 'dark', 'Класика чорна', 'Klassiek zwart'],
  ['violet-licht', 'violet', 'light', 'Фіолетова світла', 'Violet licht'], ['violet-donker', 'violet', 'dark', 'Фіолетова темна', 'Violet donker'],
  ['kleur-licht', 'kleur', 'light', 'Кольорова світла', 'Kleur licht'], ['kleur-donker', 'kleur', 'dark', 'Кольорова темна', 'Kleur donker'],
  ['grifel-licht', 'grifel', 'light', 'Грифель світла', 'Grifel licht'], ['grifel-donker', 'grifel', 'dark', 'Грифель темна', 'Grifel donker'],
  ['puur-licht', 'puur', 'light', 'Чиста світла', 'Puur licht'], ['puur-donker', 'puur', 'dark', 'Чиста темна', 'Puur donker'],
];
const presentatie = (palet: string, thema: string) => (palet === 'klassiek-wit' ? 'light' : palet === 'klassiek-zwart' ? 'dark' : palet === 'violet' ? `plum-${thema}` : thema);
function zetThema(sleutel: string, taal: Taal) {
  const [, palet, thema] = THEMAS.find((x) => x[0] === sleutel) ?? THEMAS[0]!;
  const html = document.documentElement;
  html.className = '';
  html.classList.add(`palet-${palet}`, `theme-${presentatie(palet, thema)}`);
  delete html.dataset.maquetteStijl;
  if (palet === 'klassiek-wit' || palet === 'klassiek-zwart') { html.classList.add('palet-maquette'); html.dataset.maquetteStijl = 'klassiek'; }
  else if (palet === 'maquette') html.dataset.maquetteStijl = 'studio';
  html.dataset.presentationService = 'identity';
  html.style.colorScheme = palet === 'klassiek-wit' ? 'light' : palet === 'klassiek-zwart' ? 'dark' : thema;
  html.lang = taal;
  return presentatie(palet, thema);
}
const begin = (() => { try { return JSON.parse(sessionStorage.getItem('perehliad') || '{}') as { thema?: string; taal?: Taal }; } catch { return {}; } })();

function Perehliad() {
  const [thema, setThema] = useState(begin.thema && THEMAS.some((x) => x[0] === begin.thema) ? begin.thema : 'licht');
  const [taal, setTaal] = useState<Taal>(begin.taal === 'nl' ? 'nl' : 'uk');
  const [pres, setPres] = useState(() => zetThema(thema, taal));
  useEffect(() => { setPres(zetThema(thema, taal)); try { sessionStorage.setItem('perehliad', JSON.stringify({ thema, taal })); } catch { /* file:// zonder opslag */ } }, [thema, taal]);
  const t = (uk: string, nl: string) => (taal === 'nl' ? nl : uk);
  return (
    <div className={`canonical-chrome theme-${pres} harnas`}>
      <div className='pv-balk' role='region' aria-label={t('Перегляд', 'Voorvertoning')}>
        <span className='pv-merk'><span className='pv-stip' aria-hidden='true' />{t('Перегляд: вигадані дані, зміни не зберігаються', 'Voorvertoning: verzonnen gegevens, wijzigingen worden niet bewaard')}</span>
        <span className='pv-keuzes'>
          <label className='pv-keuze'>
            <span className='pv-verborgen'>{t('Тема', 'Thema')}</span>
            <select id='pv-thema' value={thema} onChange={(e) => setThema(e.target.value)}>
              {THEMAS.map(([k, , , uk, nl]) => <option key={k} value={k}>{t(uk, nl)}</option>)}
            </select>
          </label>
          <span className='pv-taal' role='group' aria-label={t('Мова', 'Taal')}>
            {(['uk', 'nl'] as const).map((x) => <button key={x} type='button' data-taal={x} aria-pressed={taal === x} onClick={() => setTaal(x)}>{x}</button>)}
          </span>
        </span>
      </div>
      <header className='harnas-kop'>
        <span className='harnas-merk'>{t('Мій простір', 'Mijn ruimte')}</span>
        <nav className='harnas-tabs' aria-label={t('Розділи', 'Onderdelen')}>
          <span>{t('Ідентичність', 'Identiteit')}</span><span>{t('Безпека', 'Beveiliging')}</span><span className='is-actief'>{t('Власні домени', 'Eigen domeinen')}</span>
        </nav>
      </header>
      <main className='harnas-inhoud'>
        <Suspense fallback={null}>
          <EigenDomeinenDns key={taal} lang={taal} tabContext='perehliad' sourceOrigin='https://voorbeeld.invalid' vlagAan />
        </Suspense>
      </main>
    </div>
  );
}
createRoot(document.getElementById('wortel')!).render(<Perehliad />);
