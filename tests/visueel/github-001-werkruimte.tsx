// Справжні екрани робочого простору GitHub та консолі нагляду зі штучними знеособленими відповідями мережі.
import { createRoot } from 'react-dom/client';
import GitHubView from '../../src/GitHubWeergave';
import GithubBeheerPaneel from '../../src/integraties/GithubBeheerPaneel';
import '../../src/index.css';
import '../../src/ontwerp/fundament.css';
import '../../src/github-weergave.css';
import '../../src/github/github-overzicht-maquette.css';

const zoek = new URLSearchParams(location.search);
const nl = zoek.get('lang') === 'nl';
const taal: 'uk' | 'nl' = nl ? 'nl' : 'uk';
const thema = 'theme-' + (zoek.get('thema') || 'light');
const deel = zoek.get('deel') || 'pulls';
const tr = (uk: string, nederlands: string) => (nl ? nederlands : uk);

document.documentElement.lang = taal;
document.documentElement.className = thema;

createRoot(document.getElementById('root')!).render(
  <main className={'canonical-chrome ' + thema} style={{ position: 'relative', minHeight: '100vh', overflowX: 'hidden', padding: 12 }}>
    <div className="canonical-content" style={{ minWidth: 0, maxWidth: 1380, margin: '0 auto' }}>
      {deel === 'admin' ? <GithubBeheerPaneel lang={taal} context={{ service: 'hub' }} /> : <GitHubView tab={deel} tr={tr} />}
    </div>
  </main>,
);
