// Huis vNext: єдина сучасна консоль HuisPagina (src/huis/HuisPagina.tsx, OPRUIM-001).
import { Suspense, lazy } from 'react';
import './domotica.css';
import './huis/domotica-maquette.css';

const HuisPagina = lazy(() => import('./huis/HuisPagina'));

type Props = { lang: 'uk' | 'nl'; tab?: string; onNavigateTab?: (id: string) => void };

export default function SmartHomeView({ lang, tab, onNavigateTab }: Props) {
  const laden = (
    <section className='hv' data-hv-pagina='laden' aria-busy='true'>
      <p role='status' style={{ margin: 16 }}>{lang === 'uk' ? 'Завантаження...' : 'Laden...'}</p>
    </section>
  );
  return (
    <Suspense fallback={laden}>
      <HuisPagina lang={lang} tab={tab || 'overview'} onNavigateTab={onNavigateTab || (() => {})} />
    </Suspense>
  );
}
