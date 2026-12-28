// Відображає канал(и) отримання чи відправлення листа з круглим логотипом сервісу (<Merk vorm="rond">)
// та чесним сірим індикатором при втраті підключення або закритті Сховища ключів (MAILGROEP-001).
// Toont het gebruikte e-mailkanaal met rond dienstlogo (<Merk vorm="rond">) en grijze herverbind-status.
import { useState } from 'react';
import { Info, KeyRound, RefreshCw } from 'lucide-react';
import Merk from '../merk/Merk';
import { kanaalStatusTekst, type MailKanaalStatus } from '../../shared/mail-aanbieder-grenzen';
import type { MailKanaalVerwijzing } from '../../shared/mail-groepering';
import { MailKanaalInfoPopover, type KanaalPopoverDoel } from './mail-groep-contextmenu';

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
  const [infoDoel, setInfoDoel] = useState<KanaalPopoverDoel | null>(null);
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
            className={[
              'mail-kanaal-pil',
              ontkoppeld ? 'mail-kanaal-pil-ontkoppeld' : '',
              compact ? 'is-icoon-pil' : '',
            ].filter(Boolean).join(' ')}
            title={uitleg}
            data-kanaal-status={k.status}
          >
            <Merk
              merk={k.merk}
              naam={k.aanbieder || k.email}
              maat={compact ? 14 : 18}
              vorm="rond"
              titel={k.aanbieder}
            />
            {!compact && <span className="mail-kanaal-adres">{k.email || k.aanbieder}</span>}
            {ontkoppeld && (
              <>
                {!compact && <span className="mail-kanaal-status-tekst">{korteStatus(k.status, taal)}</span>}
                <button
                  type="button"
                  className="mail-kanaal-info-knop is-mini"
                  title={taal === 'uk' ? 'Чому відключено — деталі й перевхід' : 'Waarom losgekoppeld — details'}
                  aria-label={`${taal === 'uk' ? 'Деталі каналу' : 'Kanaaldetails'}: ${k.email}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    setInfoDoel({
                      kanaalSleutel: k.kanaalSleutel,
                      email: k.email,
                      merk: k.merk,
                      aanbieder: k.aanbieder,
                      status: k.status,
                      ankerRect: e.currentTarget.getBoundingClientRect(),
                    });
                  }}
                >
                  <Info size={compact ? 11 : 12} aria-hidden="true" />
                </button>
                {!compact && opHerverbinden && (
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
      <MailKanaalInfoPopover
        taal={taal}
        doel={infoDoel}
        opSluit={() => setInfoDoel(null)}
        opHerverbind={(sleutel) => {
          const k = kanalen.find((x) => x.kanaalSleutel === sleutel);
          if (k && opHerverbinden) opHerverbinden(k);
        }}
      />
    </span>
  );
}
