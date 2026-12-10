// Strook voor de termijn van een SLEUTEL (tvh_-token, bordsleutel, vernieuwen): dezelfde keuze als voor toestemmingen (TermijnKiezer),
// met de termijnen van de server; geen eigen constanten. Plus het blok «nieuwe sleutel, één keer zichtbaar» voor elke plek die een
// sleutel uitgeeft of vernieuwt (sleutelpagina, bord, samenhangmelding).
// Вибір строку ключа — той самий, що для дозволів; строки лише від сервера. Блок «новий ключ видно один раз» — для кожного місця,
// що видає чи перевипускає ключ.
import { KopieerKnop } from '../platform/KopieerKnop';
import { resterendTekst, type Taal, type TermijnOptie } from '../../shared/toestemming-termijn';
import { TermijnKiezer } from './TermijnKiezer';

const RISICO_ALTIJD = ['Без кінця: ключ діє, доки ви його не відкличете або не натиснете «Стоп». Кожен виклик пишеться в журнал.', 'Zonder einde: de sleutel geldt tot u hem intrekt of op «Stop» drukt. Elke aanroep staat in het journaal.'] as const;

export function TokenTermijnKiezer({ taal, opties, waarde, onKies, bezig, data }: { taal: Taal; opties: readonly TermijnOptie[] | null; waarde: string; onKies: (id: string) => void; bezig?: boolean; data?: string }) {
  if (!opties) return <p className='hub-meta' role='status'>{taal === 'uk' ? 'Завантажую строки із сервера…' : 'Termijnen van de server laden…'}</p>;
  if (!opties.length) return <p className='hub-meta' role='alert'>{taal === 'uk' ? 'Сервер не дав жодного строку — ключ не можна випустити.' : 'De server gaf geen enkele termijn — de sleutel kan niet worden uitgegeven.'}</p>;
  return <TermijnKiezer taal={taal} opties={opties} waarde={waarde || null} onKies={onKies} bezig={bezig} data={data ?? 'sleutel'}
    label={taal === 'uk' ? 'Строк дії ключа' : 'Geldigheid van de sleutel'} risico={waarde === 'altijd' ? RISICO_ALTIJD : null} />;
}

/** Het nieuwe geheim, één keer: wie de pagina herlaadt of sluit, ziet het niet meer terug. */
export function NieuweSleutelBlok({ taal, naam, token, expiresAt, onSluit }: { taal: Taal; naam: string; token: string; /** ISO van de server; null = zonder einde */ expiresAt: string | null; onSluit?: () => void }) {
  const uk = taal === 'uk';
  const ms = expiresAt ? Date.parse(expiresAt) : null;
  const stand = resterendTekst(ms !== null && Number.isFinite(ms) ? ms : null, Date.now(), taal);
  return <div className='ag-kaart ag-vers' data-nieuwe-sleutel role='status' aria-live='polite'>
    <b>{uk ? 'Новий ключ «' + naam + '» — видно лише зараз' : 'Nieuwe sleutel «' + naam + '» — alleen nu zichtbaar'}</b>
    <span className='ag-verbind-adres'><code className='hub-code' data-token='1'>{token}</code><KopieerKnop tekst={token} lang={taal} compact testId='nieuwe-sleutel-kopieer' /></span>
    <small className='hub-meta'>{uk ? 'Діє: ' + stand + '. Старий ключ перестав діяти одразу — вставте новий у ШІ.' : 'Geldt: ' + stand + '. De oude sleutel werkt niet meer — zet de nieuwe in de AI.'}</small>
    {onSluit ? <button type='button' className='tk-knop' onClick={onSluit} data-nieuwe-sleutel-sluit>{uk ? 'Я скопіював(ла), сховати' : 'Ik heb hem gekopieerd, verberg'}</button> : null}
  </div>;
}
