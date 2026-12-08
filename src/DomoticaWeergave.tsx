// Huis vNext (vlag huis-vnext): altijd via de moderne uniforme HuisPagina-console (src/huis/HuisPagina.tsx, lui geladen).
// Na vlagresolutie (klaar === true) opent altijd HuisPagina; tijdens het laden van de vlaggen blijft alleen het lichte skelet staan.
import { Suspense, lazy } from 'react';
import './domotica.css';
import './huis/domotica-maquette.css';
import { useHuisVnextStaat } from './huis/huis-vlag';

const HuisPagina = lazy(() => import('./huis/HuisPagina'));

type Props = { lang: 'uk' | 'nl'; tab?: string; onNavigateTab?: (id: string) => void };

export default function SmartHomeView({ lang, tab, onNavigateTab }: Props) {
  const { klaar } = useHuisVnextStaat();
  const laden = (
    <section className='hv' data-hv-pagina='laden' aria-busy='true'>
      <p role='status' style={{ margin: 16 }}>{lang === 'uk' ? 'Завантаження...' : 'Laden...'}</p>
    </section>
  );
  if (!klaar) return laden;
  return (
    <Suspense fallback={laden}>
      <HuisPagina lang={lang} tab={tab || 'overview'} onNavigateTab={onNavigateTab || (() => {})} />
    </Suspense>
  );
}
