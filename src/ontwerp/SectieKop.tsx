// Канонічна тиха однорядкова шапка розділу (36–40 px) для всіх 11 служб та всіх 4 палітр (ONTWERP-001).
// Замінює вітринні плакати на 220–340 px: нуль 3D-ілюстрацій, нуль декоративних ліній і слоганів, нуль «Згорнути вітрину».
// Щонайбільше 1 коротка головна дія з текстом + компактні піктограмні кнопки IcoonActieKnop із миттєвою підказкою.

import type { ReactNode } from 'react';
import { ArrowUpRight } from 'lucide-react';
import IcoonActieKnop from './IcoonActieKnop';

export type SectieDienstSoort =
  | 'hub'
  | 'mail'
  | 'cloud'
  | 'ai'
  | 'huis'
  | 'github'
  | 'mcp'
  | 'agenten'
  | 'api'
  | 'admin'
  | 'verbindingen'
  | 'afstemming'
  | 'identiteit';

export interface SectieKopActie {
  label: string;
  onClick: () => void;
  icoon?: string;
}

export interface SectieKopStatistiek {
  waarde: string | number;
  label: string;
}

export interface SectieKopProps {
  id?: string;
  lang: 'uk' | 'nl';
  dienst: SectieDienstSoort;
  titelVoor: string;
  titelCursief?: string;
  titelNa?: string;
  primair?: SectieKopActie;
  secundair?: { label: string; onClick: () => void; icoon?: ReactNode };
  statistieken?: ReadonlyArray<SectieKopStatistiek>;
  extraActies?: ReactNode;
  titelKlas?: string;
  kopNiveau?: 1 | 2;
  className?: string;
}

export function SectieKop({
  id,
  dienst,
  titelVoor,
  titelCursief,
  titelNa,
  primair,
  secundair,
  statistieken,
  extraActies,
  titelKlas,
  kopNiveau = 1,
  className = '',
}: SectieKopProps) {
  const KopTag = kopNiveau === 2 ? 'h2' : 'h1';
  const heeftStatistieken = Boolean(statistieken && statistieken.length > 0);
  const kopKlassen = ['mq-held-titel', titelKlas].filter(Boolean).join(' ');
  const klassen = ['mq-held', 'is-compact', 'is-klassiek', className].filter(Boolean).join(' ');
  const voorTekst = titelVoor.trim();
  const cursiefTekst = (titelCursief || '').trim();
  const naTekst = (titelNa || '').trim();

  return (
    <section id={id} className={klassen} data-mq-dienst={dienst}>
      <div className="mq-held-compact-links">
        <div className="mq-held-compact-kop">
          <KopTag className={kopKlassen}>
            {voorTekst}
            {voorTekst && cursiefTekst ? ' ' : ''}
            {cursiefTekst ? <span className="mq-held-titel-nadruk">{cursiefTekst}</span> : null}
            {naTekst ? ` ${naTekst}` : ''}
          </KopTag>
        </div>
      </div>

      {heeftStatistieken ? (
        <div className="mq-held-compact-stats">
          {statistieken!.map((stat, idx) => (
            <span key={`${stat.label}-${idx}`} className="mq-held-stat-pil">
              <b>{stat.waarde}</b>
              <span>{stat.label}</span>
            </span>
          ))}
        </div>
      ) : null}

      {primair || secundair || extraActies ? (
        <div className="mq-held-compact-acties">
          {primair ? (
            <button type="button" className="mq-knop-primair" onClick={primair.onClick}>
              <span>{primair.label}</span>
              {primair.icoon ? <span aria-hidden="true">{primair.icoon}</span> : null}
            </button>
          ) : null}
          {secundair ? (
            <IcoonActieKnop
              icoon={secundair.icoon ?? <ArrowUpRight size={15} aria-hidden="true" />}
              label={secundair.label}
              onClick={secundair.onClick}
            />
          ) : null}
          {extraActies}
        </div>
      ) : null}
    </section>
  );
}

export default SectieKop;
