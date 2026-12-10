// «Перевипустити» op de sleutelpagina: kies een termijn, bevestig (step-up doet de client zelf), de server geeft een nieuwe sleutel
// en trekt de oude in. Zelfde route als «Змінити тут» in de samenhangmelding (src/gedeeld/sleutel-client.ts).
import { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { TokenTermijnKiezer } from '../gedeeld/TokenTermijn';
import { useTokenTermijnen } from '../gedeeld/useServerTermijnen';
import { foutSleutelVernieuwen, vernieuwSleutel, type VernieuwdeSleutel } from '../gedeeld/sleutel-client';
import { resterendTekst } from '../../shared/toestemming-termijn';
import type { Tr } from '../mcp-ui';
import { Knop } from './ui';
import type { DeurToken } from './gegevens';

type Stand = { s: 'rust' | 'bezig' | 'ok' | 'fout'; tekst: string };

export function SleutelVernieuwen({ tr, t, naActie, onNieuw }: { tr: Tr; t: DeurToken; naActie: () => Promise<void>; onNieuw: (n: VernieuwdeSleutel) => void }) {
  const taal = tr('uk', 'nl') === 'uk' ? 'uk' : 'nl';
  const opties = useTokenTermijnen();
  const [termijn, setTermijn] = useState('');
  const [stand, setStand] = useState<Stand>({ s: 'rust', tekst: '' });
  const doe = async () => {
    if (!termijn) { setStand({ s: 'fout', tekst: tr('Оберіть строк дії нового ключа.', 'Kies hoe lang de nieuwe sleutel geldt.') }); return; }
    setStand({ s: 'bezig', tekst: tr('Випускаю новий ключ і відкликаю старий…', 'Nieuwe sleutel uitgeven en de oude intrekken…') });
    const u = await vernieuwSleutel(t.id, termijn, t.ruimte === 'technisch' ? 'technisch' : 'prive');
    if (!u.ok) { setStand({ s: 'fout', tekst: foutSleutelVernieuwen(u.code, taal) ?? tr('Не вдалося перевипустити ключ (' + u.code + '). Старий ключ не змінено.', 'Vernieuwen mislukt (' + u.code + '). De oude sleutel is niet gewijzigd.') }); return; }
    const einde = u.data.token.expiresAt === null ? null : Date.parse(u.data.token.expiresAt);
    onNieuw(u.data);
    setStand({ s: 'ok', tekst: tr('Готово. Новий ключ діє: ', 'Klaar. De nieuwe sleutel geldt: ') + resterendTekst(einde, Date.now(), taal) + '.' });
    setTermijn('');
    await naActie();
  };
  return <div className='ag-vernieuw' data-sleutel-vernieuwen={t.id}>
    <p className='hub-meta'>{tr('Новий ключ матиме ті самі права. Старий перестане діяти одразу; нового покажуть один раз.', 'De nieuwe sleutel krijgt dezelfde rechten. De oude werkt meteen niet meer; de nieuwe wordt één keer getoond.')}</p>
    <TokenTermijnKiezer taal={taal} opties={opties} waarde={termijn} onKies={setTermijn} bezig={stand.s === 'bezig'} data='sleutel-vernieuwen' />
    <Knop toon='primary' icoon={<RefreshCw />} bezig={stand.s === 'bezig'} disabled={!termijn || stand.s === 'bezig'} onClick={() => void doe()} data='sleutel-vernieuwen-knop'>{tr('Перевипустити ключ', 'Sleutel opnieuw uitgeven')}</Knop>
    {stand.s !== 'rust' ? <p className='hub-meta' role='status' aria-live='polite' data-vernieuw-stand={stand.s}>{stand.tekst}</p> : null}
  </div>;
}
