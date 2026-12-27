// SNELHEID-001: легкий кореневий вхід застосунку без примусового завантаження Hub-моноліту на 10 інших піддоменах.
// На hub.* ліниво завантажується лише HubApp (src/App.tsx), на mail/cloud/ai/id/mcp/crm/huis/github/api/admin — лише VerenigdDienstApp.
import { Suspense, lazy, useEffect, useState } from 'react';
import { resolveCanonicalRoute } from './canoniek-dienst';
import { markeerOauthTerug } from './google-terug-markering';
import { PortaalFoutGrens } from './platform/PortaalFoutGrens';
import { WerkruimteFoutGrens } from './platform/WerkruimteFoutGrens';
import { installVisibleLinkPrefetch } from './zichtbaar-voorladen';

const HubApp = lazy(() => import('./App').then((m) => ({ default: m.HubApp })));
const UnifiedServiceApp = lazy(() => import('./VerenigdDienstApp'));
const OwnerIdentityCallback = lazy(() => import('./EigenaarIdentiteitTerug'));
const OwnerIdentityAuthorize = lazy(() => import('./EigenaarIdentiteitAutoriseer'));
const CodewoordPoort = lazy(() => import('./geheim/CodewoordPoort'));
const TweedeFactorPoort = lazy(() => import('./geheim/TweedeFactorPoort'));
const EigenDomeinOverdracht = lazy(() => import('./domeinen/EigenDomeinOverdracht'));
const EigenDomeinAanmelden = lazy(() => import('./domeinen/EigenDomeinAanmelden'));

function CanoniekGerouteerdeIngang() {
  const [route, setRoute] = useState(resolveCanonicalRoute);
  useEffect(() => installVisibleLinkPrefetch(), []);
  useEffect(() => {
    const sync = () => setRoute(resolveCanonicalRoute());
    window.addEventListener('popstate', sync);
    window.addEventListener('pageshow', sync);
    return () => {
      window.removeEventListener('popstate', sync);
      window.removeEventListener('pageshow', sync);
    };
  }, []);
  return route.service === 'hub' ? (
    <Suspense fallback={null}>
      <HubApp active />
    </Suspense>
  ) : (
    <Suspense fallback={null}>
      <UnifiedServiceApp active />
    </Suspense>
  );
}

export default function AppIngang() {
  const query = new URLSearchParams(location.search);
  const host = location.hostname.toLowerCase();
  const callbackState = query.get('state') || '';
  const knownGoogleState = /^(?:v2|mailg\.v1|mailm\.v1|cloudg\.v1|gsuite\.v2)\./.test(callbackState);
  const googleReturn = host === 'id.tarasevych.com' && knownGoogleState && (query.has('code') || query.has('error'));
  if (googleReturn) markeerOauthTerug();
  const customAuthorize = host === 'id.tarasevych.com' && query.get('tab') === 'authorize';
  const content = googleReturn ? (
    <Suspense fallback={null}>
      <OwnerIdentityCallback />
    </Suspense>
  ) : customAuthorize ? (
    <Suspense fallback={null}>
      <OwnerIdentityAuthorize lang={query.get('lang') === 'nl' ? 'nl' : 'uk'} />
    </Suspense>
  ) : (
    <CanoniekGerouteerdeIngang />
  );
  return (
    <>
      <WerkruimteFoutGrens naam='app-ingang' sleutel={location.pathname + location.search}>
        {content}
      </WerkruimteFoutGrens>
      <PortaalFoutGrens naam='toegangspoorten'>
        <Suspense fallback={null}>
          <CodewoordPoort />
          <TweedeFactorPoort />
          <EigenDomeinOverdracht />
          <EigenDomeinAanmelden />
        </Suspense>
      </PortaalFoutGrens>
    </>
  );
}
