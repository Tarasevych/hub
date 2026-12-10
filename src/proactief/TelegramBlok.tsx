// Telegram voor de briefing. Sinds 10.12.2026 is er geen apart recht «kanaal.telegram» meer: de briefing gaat via het bestaande pad
// naarTelegrams() — alleen naar gekoppelde chats met het recht «Сповіщення», niet in de stille uren. De stand komt van de server
// (samenhang, plek «proactief»): geen eigen schakelaar die iets belooft wat de server anders afhandelt.
import { SamenhangRij, useSamenhang } from '../gedeeld/Samenhang';
import { proactiefTekst as pt, UI } from '../../shared/proactief/teksten';
import type { Taal } from '../../shared/proactief/model';
import { TELEGRAM_UITLEG } from './journaal-tekst';

const IDS = ['telegram.meldingen', 'briefing.telegram', 'meldingen.stille-uren'] as const;

export function TelegramBlok({ taal, titels }: { taal: Taal; titels?: React.ReactNode }) {
  const sh = useSamenhang('proactief');
  const rijen = (sh.data?.items ?? []).filter((i) => (IDS as readonly string[]).includes(i.id));
  return <div className='pai-blok' data-pai-telegram-blok>
    <h4>{pt(UI.telegramKop, taal)}</h4>
    <p className='pai-klein'>{pt(TELEGRAM_UITLEG, taal)}</p>
    {rijen.map((i) => <SamenhangRij key={i.id} taal={taal} item={i} isEigenaar={false} onVernieuwd={sh.herlaad} />)}
    {titels}
  </div>;
}
