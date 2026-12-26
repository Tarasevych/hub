// Компактна ділова картка розділу та заголовок групи без 3D-декору й курсивних слоганів (ONTWERP-001).

import type { ReactNode } from 'react';
import { useIsKlassiekMaquette } from './klassiek-hulp';

export type MaquetteKaartAccent =
  | 'violet'
  | 'cyan'
  | 'pink'
  | 'mint'
  | 'amber'
  | 'blue'
  | 'emerald'
  | 'coral';

export interface MaquetteDetailItem {
  id?: string;
  icoon?: ReactNode;
  titel: string;
  waarde: string;
  onClick?: () => void;
}

export interface MaquetteSectieKaartProps {
  id?: string;
  lang?: 'uk' | 'nl';
  index?: string;
  groep?: string;
  symbool?: ReactNode;
  titel: string;
  beschrijving: string;
  accent?: MaquetteKaartAccent;
  actie?: { label: string; onClick: () => void };
  details?: ReadonlyArray<MaquetteDetailItem>;
  children?: ReactNode;
  className?: string;
}

export interface MaquetteGroepKopProps {
  id?: string;
  index: string;
  titel: string;
  className?: string;
}

export interface MaquetteIntermezzoProps {
  voor: string;
  cursief: string;
  na?: string;
  nummer?: string;
  symbool?: string;
  className?: string;
}

export function MaquetteGroepKop({ id, titel, className = '' }: MaquetteGroepKopProps) {
  const isKlassiek = useIsKlassiekMaquette();
  const klassen = ['mq-sectie-kop', 'is-klassiek', isKlassiek ? '' : 'is-eenheid', className]
    .filter(Boolean)
    .join(' ');
  return (
    <div id={id} className={klassen}>
      <span className="mq-sectie-kop-tekst">{titel}</span>
    </div>
  );
}

export function MaquetteIntermezzo(_props: MaquetteIntermezzoProps) {
  return null;
}

export function MaquetteSectieKaart({
  id,
  groep,
  titel,
  beschrijving,
  accent,
  actie,
  details,
  children,
  className = '',
}: MaquetteSectieKaartProps) {
  const isKlassiek = useIsKlassiekMaquette();
  const heeftDetails = Boolean(details && details.length > 0);
  const heeftOnder = heeftDetails || Boolean(children);

  const kaartKlassen = [
    'mq-kaart',
    'is-klassiek',
    isKlassiek ? '' : 'is-eenheid',
    accent ? `mq-accent-${accent}` : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <article id={id} className={kaartKlassen}>
      <div className="mq-kaart-paar" style={{ gridTemplateColumns: 'minmax(0, 1fr)', minHeight: 'auto' }}>
        <div className="mq-kaart-hoofd">
          <div className="mq-kaart-klassiek-koprij">
            <div className="mq-kaart-klassiek-titels">
              {groep ? (
                <div className="mq-kaart-bovenlijn">
                  <span>{groep}</span>
                </div>
              ) : null}
              <h2>{titel}</h2>
            </div>
            {actie ? (
              <button type="button" className="mq-tekst-koppeling" onClick={actie.onClick}>
                <span>{actie.label}</span>
                <span aria-hidden="true">↗</span>
              </button>
            ) : null}
          </div>
          {beschrijving ? <p>{beschrijving}</p> : null}
        </div>
      </div>

      {heeftOnder ? (
        <div className="mq-kaart-onder">
          {heeftDetails ? (
            <div className="mq-detail-raster">
              {details!.map((d, idx) => {
                const sleutel = d.id ?? `${d.titel}-${idx}`;
                const inhoud = (
                  <>
                    {d.icoon ? (
                      <span className="mq-detail-icoon" aria-hidden="true">
                        {d.icoon}
                      </span>
                    ) : null}
                    <span className="mq-detail-tekst">
                      <strong>{d.titel}</strong>
                      <small>{d.waarde}</small>
                    </span>
                    {d.onClick ? (
                      <span className="mq-detail-pijl" aria-hidden="true">
                        ↗
                      </span>
                    ) : null}
                  </>
                );
                return d.onClick ? (
                  <button
                    key={sleutel}
                    type="button"
                    className="mq-detail-tegel is-knop"
                    onClick={d.onClick}
                  >
                    {inhoud}
                  </button>
                ) : (
                  <div key={sleutel} className="mq-detail-tegel">
                    {inhoud}
                  </div>
                );
              })}
            </div>
          ) : null}
          {children ? <div className="mq-kaart-inhoud">{children}</div> : null}
        </div>
      ) : null}
    </article>
  );
}
