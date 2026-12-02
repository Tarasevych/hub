// Перемикач між класичною сторінкою хмари та єдиним розумним простором Cloud vNext (прапорець cloud-vnext, міграція 0130).
// За вимкненого прапорця повертається класична сторінка; за увімкненого або невідомого стану в новій вкладці — CloudPagina без мерехтіння.
// De wissel naar de enige schil CloudPagina zonder onderschepping van accounts en zonder flikkering bij een lege sessie.
import { Suspense, lazy } from 'react';
import { useCloudVnext } from './cloud-vnext/cloud-vlag';
import './cloud-klassiek-maquette.css';

const Oud = lazy(() => import('./CloudFunctioneelWeergave'));
const Nieuw = lazy(() => import('./cloud-vnext/CloudPagina'));

const VNEXT_ALLEEN_TABS = new Set(['files', 'shared', 'assistant', 'automations', 'activity', 'settings']);

type Props = {
  lang: 'uk' | 'nl';
  tab: string;
  userEmail: string;
  sourceOrigin: string;
  tabContext: string;
  onFocusChange: (aan: boolean) => void;
  onNavigateTab: (id: string) => void;
};

export default function CloudVnextWissel(props: Props) {
  const vnext = useCloudVnext();
  const wachten = <p className='cloud-wissel-wachten' role='status' aria-busy='true' style={{ margin: 16 }}>…</p>;
  if (vnext || props.tab === 'files' || props.tab === 'shared' || VNEXT_ALLEEN_TABS.has(props.tab)) {
    return (
      <Suspense fallback={wachten}>
        <Nieuw
          lang={props.lang}
          tab={props.tab}
          userEmail={props.userEmail}
          sourceOrigin={props.sourceOrigin}
          tabContext={props.tabContext}
          onNavigateTab={props.onNavigateTab}
        />
      </Suspense>
    );
  }
  return (
    <Suspense fallback={wachten}>
      <Oud {...props} tab={VNEXT_ALLEEN_TABS.has(props.tab) ? 'overview' : props.tab} />
    </Suspense>
  );
}
