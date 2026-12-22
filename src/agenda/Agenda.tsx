// Hub → «Календар» (hub.tarasevych.com/agenda).
// OPRUIM-001: зафіксовано єдину сучасну сторінку AgendaPagina (v3) без застарілої гілки AgendaOud;
// спільні форми AgendaVenster.tsx, ICloudVenster.tsx, agenda-client.ts і abonnement-fouten.ts залишаються в src/agenda/.
import { Suspense, lazy } from 'react';
import './agenda.css';
import './agenda-maquette.css';

const AgendaPagina = lazy(() => import('./v3/AgendaPagina'));

type Lang = 'uk' | 'nl';

export default function Agenda({ lang, ownerUserId }: { lang: Lang; ownerUserId: string }) {
  return (
    <Suspense fallback={<div className='agv-laden' role='status' aria-busy='true' />}>
      <AgendaPagina lang={lang} ownerUserId={ownerUserId} />
    </Suspense>
  );
}
