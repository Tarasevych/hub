// EXT098-001 (25.12.2026): zastarilij maket AiSitesLevels zamіneno spravzhnіm keruvannjam u z'jednanomu rozdіlі «Ogljadach і rozshirennja»
// (src/extensie/BrowserEnAgenten.tsx): vmykachi AI_SITE_HOSTS u pryvatnomu slotі + matrycja prav agentіv + zhyvyj dozvіl Chrome.
import { ArrowRight, Globe } from 'lucide-react';
import type { Tr } from '../mcp-ui';

export default function AiSitesLevels({ tr }: { tr: Tr }) {
  return (
    <section className='ag-blok' data-ag-blok='ai-sites' aria-labelledby='ai-sites-kop'>
      <header className='ag-blok-kop'>
        <h3 className='ag-blok-titel' id='ai-sites-kop'><Globe aria-hidden='true' /> {tr('Зовнішні сайти ШІ', 'Externe AI-sites')}</h3>
        <p className='ag-blok-uitleg'>{tr('Доступ до Claude, ChatGPT, Gemini, Grok і Microsoft Copilot керується у приватному слоті та матриці можливостей агентів.', 'De toegang tot Claude, ChatGPT, Gemini, Grok en Microsoft Copilot beheert u in het privéslot en de mogelijkhedenmatrix van de agenten.')}</p>
        <div className='ag-knoppen'>
          <a className='ag-knop' href='#browser'>
            <ArrowRight size={16} aria-hidden='true' />{tr('Відкрити керування оглядачем і розширенням', 'Beheer van browser en extensie openen')}
          </a>
        </div>
      </header>
    </section>
  );
}
