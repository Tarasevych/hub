import './extensie-welkom-opslag'; // eerst: legt ?extension=welcome (na het installeren van de extensie) vast vóór het aanmelden
import './mcp-toestemming-opslag'; // eerst: legt ?consent=<id> van Claude vast vóór het aanmelden en vóór andere modules de URL aanpassen
import { Suspense, lazy, useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { isOAuthTerug, verwerkOAuthTerug } from './oauth-terug';
import './ai-site-acties'; // acties voor AI-assistenten via de browserextensie (postMessage) en WebMCP
import './browser-agent-hartslag'; // bevestigt vanuit een ingelogde pagina dat de aangezette browserextensie actief mag blijven
import { CANONICAL_AUTH_CHANGE, listenCanonicalAuthChanges } from './canoniek-gebeurtenissen';
import { ecosystemSessionLikely, wachtOpSessieHint } from './tab-context';
import { installeerUitklapGeheugen } from './platform/uitklap'; // punt 4: uitklapblokken onthouden + #anker opent het juiste blok
import { installeerEenMenu } from './platform/een-menu';
import { startImpersonatieModus } from './impersonatie/modus'; // «Подивитися як користувач»: vóór de app, anders gaan de eerste aanroepen als de beheerder zelf
import { installeerMobielVeilig } from './mobiel-veilig/vlag'; // MOBIEL-BREEDTE-VEILIG v1 (vlag 0302): <html data-mobiel-breedte-veilig> vóór de eerste lay-out
import { releaseBootShell } from './opstart-schil';
import { PortaalFoutGrens } from './platform/PortaalFoutGrens';
import './index.css';
import './ontwerp/fundament.css'; // фундамент дизайну 20.10.2026: токени → примітиви → мобільна верстка (після preflight)
import './mobiel-ux.css';
import './maquette-kern/maquette-tokens.css';
import './maquette-kern/maquette-oppervlakken.css';
import './maquette-kern/maquette-aanmelden.css';
import './maquette-kern/maquette-klassiek.css';
import './platform/sluitknop.css'; // gecentreerde sluitknoppen (specificiteit 0)
import './tech/tech.css';
import './tech/strook.css';
import './centrering-globaal.css'; // UPD-009: єдине симетричне центрування та стабільність макета всіх сторінок без совгання
import './afdruk.css'; // afdrukken (Ctrl+P): de hele pagina op papier, schil weg (zoekronde 02.11.2026; herzien INTEG-001 print)
import { installeerAfdruk } from './platform/afdruk'; // vlak vóór het afdrukken: vaste/afgeknipte vakken vrijmaken, knoppen sorteren (INTEG-001 print)

installeerAfdruk(); // beforeprint/afterprint + Ctrl+P; op elke pagina en elk subdomein, ook de gastpagina

const ToestemmingBand = lazy(() => import('./toestemming/ToestemmingBand'));
const GastToegang = lazy(() => import('./GastToegang'));
const App = lazy(() => (location.hostname.toLowerCase().startsWith('hub.') ? import('./App') : import('./AppIngang')));
const TechLaag = lazy(() => import('./tech/TechLaag'));
const ExtensieUpdateBand = lazy(() => import('./ExtensieBijwerkBand'));
const NieuweVersieBand = lazy(() => import('./platform/NieuweVersieBand'));
const UitrolAchtergrondBand = lazy(() => import('./platform/UitrolAchtergrondBand'));

function zorgPortaalVak(id: string): HTMLElement {
  const bestaand = document.getElementById(id);
  if (bestaand) return bestaand;
  const el = document.createElement('div');
  el.id = id;
  document.body.appendChild(el);
  return el;
}

function PortaalBand({ id, children }: { id: string; children: ReactNode }) {
  const [doel, setDoel] = useState<HTMLElement | null>(() =>
    typeof document !== 'undefined' ? zorgPortaalVak(id) : null,
  );
  useEffect(() => {
    setDoel(zorgPortaalVak(id));
  }, [id]);
  if (!doel) return null;
  return createPortal(
    <PortaalFoutGrens naam={id}>
      <Suspense fallback={null}>{children}</Suspense>
    </PortaalFoutGrens>,
    doel,
  );
}

function GastMount() {
  useEffect(() => {
    releaseBootShell();
  }, []);
  return <GastToegang />;
}

function AppMount() {
  useEffect(() => {
    installeerUitklapGeheugen();
    installeerEenMenu();
    const fallback = window.setTimeout(() => releaseBootShell(), 4000);
    return () => window.clearTimeout(fallback);
  }, []);
  return <App />;
}

function RootShell({ gastPagina }: { gastPagina: boolean }) {
  const [techZichtbaar, setTechZichtbaar] = useState(() => !gastPagina && ecosystemSessionLikely());

  useEffect(() => {
    if (gastPagina) return undefined;
    listenCanonicalAuthChanges();
    const controleer = () => {
      if (ecosystemSessionLikely()) setTechZichtbaar(true);
    };
    controleer();
    void wachtOpSessieHint().then((h) => {
      if (h === 'known') setTechZichtbaar(true);
    });
    window.addEventListener(CANONICAL_AUTH_CHANGE, controleer);
    return () => window.removeEventListener(CANONICAL_AUTH_CHANGE, controleer);
  }, [gastPagina]);

  return (
    <>
      <Suspense fallback={null}>{gastPagina ? <GastMount /> : <AppMount />}</Suspense>
      <PortaalBand id="toestemming-band">
        <ToestemmingBand />
      </PortaalBand>
      {!gastPagina && techZichtbaar ? (
        <PortaalBand id="tech-laag">
          <TechLaag />
        </PortaalBand>
      ) : null}
      {!gastPagina ? (
        <PortaalBand id="ext-update-band">
          <ExtensieUpdateBand />
        </PortaalBand>
      ) : null}
      {!gastPagina ? (
        <PortaalBand id="nieuwe-versie-band">
          <NieuweVersieBand />
          <UitrolAchtergrondBand />
        </PortaalBand>
      ) : null}
    </>
  );
}

// Menu v2 fase B1: als deze pagina vooraf wordt voorbereid (Speculation Rules «prerender», alleen als de eigenaar dat aanzet),
// start de app — en dus elk API-verzoek, sessie- of tabbladwerk — pas wanneer de gebruiker de pagina echt opent (activering).
const naActivering = (doe: () => void) => {
  const d = document as Document & { prerendering?: boolean };
  if (d.prerendering) document.addEventListener('prerenderingchange', () => doe(), { once: true }); else doe();
};

// Gastpagina (toegangscode inwisselen, §13.11): eigen, losse weergave zonder de app-shell en zonder eigenaarssessie.
const gastPagina = location.pathname === '/toegang' && (location.hostname === 'id.tarasevych.com' || location.hostname === 'localhost');

naActivering(() => {
  // «Підключити автоматично»: terugkeer van OAuth in het popupvenster — geen app-shell, alleen de code doorgeven aan de opener.
  if (isOAuthTerug()) { verwerkOAuthTerug(); return; }
  if (!gastPagina) {
    startImpersonatieModus();
    installeerMobielVeilig();
  }
  const rootEl = document.getElementById('root')!;
  createRoot(rootEl).render(<RootShell gastPagina={gastPagina} />);
});

const callbackQuery=/[?&](?:code|state|token|proof|transaction|redeem|handoff)=/i.test(location.search);if('serviceWorker'in navigator&&location.protocol==='https:'&&!callbackQuery){window.addEventListener('load',()=>{const script=new URL('./service-worker.js',location.href);void navigator.serviceWorker.register(script,{scope:'./',updateViaCache:'none'}).then(registration=>{const update=()=>{void registration?.update?.().catch(()=>undefined)};const ric=(window as Window&{requestIdleCallback?:(cb:()=>void,opts?:{timeout:number})=>void}).requestIdleCallback;if(ric)ric(update,{timeout:4000});else window.setTimeout(update,2500)}).catch(()=>undefined)},{once:true})}
