// «Підключення ШІ» → «Асистент» (#asistent): de enige plek van de AI-assistent (ПАІ), naast «Доступи» en «Журнал»
// (besluit van de eigenaar t527u; voorstel in docs/proactieve-assistent/СУМІСНІСТЬ.uk.md). Inhoud: src/proactief/ProactiefInstellingen.tsx.
import type { Tr } from '../mcp-ui';
import ProactiefInstellingen from '../proactief/ProactiefInstellingen';

export default function TabAssistent({ tr }: { tr: Tr }) {
  return <div className='ag-tab' data-tab-inhoud='asistent'><ProactiefInstellingen lang={tr('uk', 'nl') === 'uk' ? 'uk' : 'nl'} /></div>;
}
