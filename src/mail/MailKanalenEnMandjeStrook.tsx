// Компактний банер кошика відповіді (antwoordMandje) над списком листів у MailWerkruimte (MAILGROEP-002).
// Вибір поштових каналів тепер об’єднано в єдиному верхньому меню профілю (MailTopProfielEnKanalenHub) без дублювання над листами.
import { useMemo } from 'react';
import { Send, X } from 'lucide-react';
import type { MailKanaalPaspoort } from '../../shared/mail-aanbieder-grenzen';
import { GroepIcoonWeergave } from './mail-groep-icoon-catalogus';
import {
  mailGroepenWerkruimteBeheer,
  useMailGroepenWerkruimte,
} from './mail-groepen-werkruimte-staat';
import type { MailGroepOverzichtRij } from './MailGroepenBoom';

type Taal = 'uk' | 'nl';

export default function MailKanalenEnMandjeStrook({
  taal,
  kanalen: _kanalen,
  groepen,
  actiefKanaalFilter: _actiefKanaalFilter,
  opKiesKanaal: _opKiesKanaal,
  opHerverbindKanaal: _opHerverbindKanaal,
}: {
  taal: Taal;
  kanalen: readonly MailKanaalPaspoort[];
  groepen: readonly MailGroepOverzichtRij[];
  actiefKanaalFilter: string;
  opKiesKanaal: (sleutel: string) => void;
  opHerverbindKanaal?: (kanaal: MailKanaalPaspoort) => void;
}) {
  const nl = taal === 'nl';
  const t = (uk: string, n: string) => (nl ? n : uk);
  const staat = useMailGroepenWerkruimte();

  const groepMap = useMemo(() => new Map(groepen.map((g) => [g.id, g])), [groepen]);
  const mandjeGroepen = staat.antwoordMandje.groepIds
    .map((id) => groepMap.get(id))
    .filter((g): g is MailGroepOverzichtRij => Boolean(g));
  const mandjeBerichtAantal = staat.antwoordMandje.berichtIds.length;
  const heeftMandje = mandjeGroepen.length > 0 || mandjeBerichtAantal > 0;

  if (!heeftMandje) return null;

  return (
    <div className="mail-kanalen-mandje-houder">
      <div
        className="mail-antwoord-mandje-balk"
        data-mail-drop-antwoord="1"
        role="region"
        aria-label={t('Кошик отримувачів відповіді', 'Antwoordselectie')}
      >
        <div className="mail-antwoord-mandje-chips">
          <strong className="mail-antwoord-mandje-kop">
            {t('До відповіді:', 'Voor antwoord:')}
          </strong>
          {mandjeGroepen.map((g) => (
            <span key={`mg:${g.id}`} className="mail-antwoord-mandje-pil">
              <GroepIcoonWeergave icoon={g.icoon} kleur={g.kleur} eigenLogos={staat.eigenLogos} maat={13} taal={taal} />
              <span>{g.naam}</span>
              <button
                type="button"
                aria-label={`${t('Прибрати', 'Verwijderen')} ${g.naam}`}
                onClick={() => mailGroepenWerkruimteBeheer.wisselGroepInMandje(g.id)}
              >
                <X size={11} aria-hidden="true" />
              </button>
            </span>
          ))}
          {mandjeBerichtAantal > 0 && (
            <span className="mail-antwoord-mandje-pil">
              <span>{t(`Окремих листів: ${mandjeBerichtAantal}`, `Losse berichten: ${mandjeBerichtAantal}`)}</span>
            </span>
          )}
        </div>
        <div className="mail-antwoord-mandje-acties">
          <button
            type="button"
            className="mail-groep-actie-primair is-compact"
            onClick={() => {
              const doelId = mandjeGroepen[0]?.id || groepen[0]?.id || '';
              if (doelId) mailGroepenWerkruimteBeheer.openAntwoord(doelId);
            }}
          >
            <Send size={13} aria-hidden="true" />
            <span>{t('Відкрити відповідь', 'Antwoord openen')}</span>
          </button>
          <button
            type="button"
            className="mail-groep-actie is-compact"
            onClick={() => mailGroepenWerkruimteBeheer.wisAntwoordMandje()}
          >
            {t('Очистити', 'Wissen')}
          </button>
        </div>
      </div>
    </div>
  );
}
