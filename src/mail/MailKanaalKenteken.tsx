// Відображає канал(и) отримання чи відправлення листа з круглим логотипом сервісу (<Merk vorm="rond">)
// та чесним сірим індикатором при втраті підключення або закритті Сховища ключів (MAILGROEP-001).
// Toont het gebruikte e-mailkanaal met rond dienstlogo (<Merk vorm="rond">) en grijze herverbind-status.
import { KeyRound, RefreshCw } from 'lucide-react';
import Merk from '../merk/Merk';
import { kanaalStatusTekst, type MailKanaalStatus } from '../../shared/mail-aanbieder-grenzen';
import type { MailKanaalVerwijzing } from '../../shared/mail-groepering';

type Taal = 'uk' | 'nl';

export type KanaalBadgeDoel = Pick<MailKanaalVerwijzing, 'kanaalSleutel' | 'accountId' | 'email' | 'merk' | 'aanbieder' | 'status'> & {
  berichtId?: string;
};

type Props = {
  taal: Taal;
  kanalen: readonly KanaalBadgeDoel[];
  compact?: boolean;
  opHerverbinden?: (kanaal: KanaalBadgeDoel) => void;
};

function korteStatus(status: MailKanaalStatus, taal: Taal): string {
  const nl = taal === 'nl';
  if (status === 'kluis_gesloten') return nl ? 'Kluis dicht' : 'Сховище зачинене';
  if (status === 'herverbinden_nodig') return nl ? 'Opnieuw inloggen' : 'Потрібен повторний вхід';
  return nl ? 'Losgekoppeld' : 'Відключено';
}

export default function MailKanaalKenteken({ taal, kanalen, compact = false, opHerverbinden }: Props) {
  if (!kanalen.length) return null;
  const zichtbaar = kanalen.slice(0, 3);
  const restAantal = Math.max(0, kanalen.length - zichtbaar.length);

  return (
    <span className={compact ? 'mail-kanalen-rij is-compact' : 'mail-kanalen-rij'}>
      {zichtbaar.map((k) => {
        const ontkoppeld = k.status !== 'verbonden';
        const uitleg = kanaalStatusTekst(k.status, k.email, k.aanbieder)[taal === 'uk' ? 0 : 1];
        const kluis = k.status === 'kluis_gesloten';
        return (
          <span
            key={`${k.kanaalSleutel}:${k.email}`}
            className={ontkoppeld ? 'mail-kanaal-pil mail-kanaal-pil-ontkoppeld' : 'mail-kanaal-pil'}
            title={uitleg}
            data-kanaal-status={k.status}
          >
            <Merk
              merk={k.merk}
              naam={k.aanbieder || k.email}
              maat={compact ? 15 : 18}
              vorm="rond"
              titel={k.aanbieder}
            />
            <span className="mail-kanaal-adres">{k.email || k.aanbieder}</span>
            {ontkoppeld && (
              <>
                <span className="mail-kanaal-status-tekst">{korteStatus(k.status, taal)}</span>
                {opHerverbinden && (
                  <button
                    type="button"
                    className="mail-kanaal-herverbind-knop"
                    title={uitleg}
                    aria-label={`${kluis ? (taal === 'uk' ? 'Відкрити сховище для' : 'Kluis openen voor') : (taal === 'uk' ? 'Перепідключити' : 'Opnieuw koppelen')} ${k.email}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      opHerverbinden(k);
                    }}
                  >
                    {kluis ? <KeyRound size={12} aria-hidden="true" /> : <RefreshCw size={12} aria-hidden="true" />}
                    <span>{kluis ? (taal === 'uk' ? 'Сховище' : 'Kluis') : (taal === 'uk' ? 'Підключити' : 'Herstel')}</span>
                  </button>
                )}
              </>
            )}
          </span>
        );
      })}
      {restAantal > 0 && (
        <span className="mail-kanaal-meer" aria-label={`+${restAantal}`}>
          +{restAantal}
        </span>
      )}
    </span>
  );
}
