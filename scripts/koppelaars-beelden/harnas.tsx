// KOPPELAARS-001 — макетна сторінка для знімків екрана: справжні компоненти ConnectorsTab і AgentVerbinden; відповіді /api/* підставляє
// сценарій maak-beelden.mjs (page.route), мережі назовні немає. Адреса: index.html?scene=lijst|zcode|antigravity&taal=uk|nl&thema=light|dark
// KOPPELAARS-001 — maquettepagina voor schermbeelden met de echte componenten; /api/* wordt door maak-beelden.mjs ingevuld.
import { createRoot } from 'react-dom/client';
import { Suspense } from 'react';
import '../../src/ontwerp/tokens.css';
import '../../src/maquette-kern/maquette-tokens.css';
import '../../src/maquette-kern/maquette-klassiek.css';
import '../../src/thema/paletten.css';
import '../domein-beelden/harnas.css';
import ConnectorsTab from '../../src/connector-v2/ConnectorsTab';
import AgentVerbinden from '../../src/agenten/AgentVerbinden';
import { vlaggenGebruiker } from '../../src/functievlag-lezen';
import { setEcosystemSessionLikely } from '../../src/tab-context';

const q = new URLSearchParams(location.search);
const scene = q.get('scene') || 'lijst';
const lang = q.get('taal') === 'nl' ? 'nl' : 'uk';
const thema = q.get('thema') === 'dark' ? 'dark' : 'light';
const html = document.documentElement;
html.className = '';
html.classList.add('palet-maquette', `theme-${thema}`);
html.dataset.maquetteStijl = 'studio';
html.style.colorScheme = thema;
html.lang = lang;
// Макет «увійшов»: прапорці беруться з підставного /api/flags. · Maquette «ingelogd»: vlaggen uit de nep-/api/flags.
setEcosystemSessionLikely(true);
vlaggenGebruiker('maquette');
const tr = (uk: string, nl: string) => (lang === 'uk' ? uk : nl);

function Pagina() {
  return (
    <div className='harnas'>
      <header className='harnas-kop'><span className='harnas-merk'>{tr('Агенти', 'Agenten')}</span>
        <nav className='harnas-tabs'><span>{tr('Огляд', 'Overzicht')}</span><span className={scene === 'lijst' ? 'is-actief' : ''}>{tr('Конектори', 'Connectors')}</span><span className={scene !== 'lijst' ? 'is-actief' : ''}>{scene === 'antigravity' ? 'Antigravity' : 'ZCode'}</span></nav></header>
      <main className='harnas-inhoud'>
        <Suspense fallback={null}>
          {scene === 'lijst' ? <ConnectorsTab tr={tr} /> : <AgentVerbinden tr={tr} slug={scene === 'antigravity' ? 'antigravity' : 'zcode'} />}
        </Suspense>
      </main>
    </div>
  );
}
createRoot(document.getElementById('wortel')!).render(<Pagina />);
