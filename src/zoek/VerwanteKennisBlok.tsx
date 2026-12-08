// /zoek — «Пов'язані знання вашого простору» / «Verwante kennis van uw ruimte» (ZOEK-KENNIS-001).
// Alleen zichtbaar wanneer `zoek-semantisch-hybride-v1` actief is. Zero-knowledge: DEK-bronnen (klant/geheugen) verschijnen
// uitsluitend wanneer de Sleutelkluis in deze sessie open is en de server inSessie-items teruggeeft.
import { useEffect, useId, useState } from 'react';
import { Lock, Sparkles } from 'lucide-react';
import { BRON_NAAM, type VerwanteKennisItem, type ZoekBron } from '../../shared/zoek-model';
import { useVlag } from '../functievlag-lezen';
import { verwanteKennis } from './zoek-api';
import { routeUrl, type Lang } from './zoek-kern';
import { SOORT_NAAM } from './zoek-logica';
import { SOORT_ICOON } from './ZoekCategorieIcoon';

const T = {
  uk: {
    titel: "Пов'язані знання вашого простору",
    sub: 'Семантичні зв’язки та гібридний підбір у межах вашої активної шухляди.',
    laadt: 'Шукаємо пов’язані матеріали…',
    leeg: 'Поки немає пов’язаних матеріалів для цього запиту.',
    sessie: 'Лише в сесії',
    gelijkenis: (p: number) => `${p}% зв’язок`,
  },
  nl: {
    titel: 'Verwante kennis van uw ruimte',
    sub: 'Semantische verbanden en hybride ranking binnen uw actieve lade.',
    laadt: 'Verwante kennis ophalen…',
    leeg: 'Nog geen verwante kennis gevonden voor deze zoekopdracht.',
    sessie: 'Alleen in sessie',
    gelijkenis: (p: number) => `${p}% verwant`,
  },
} as const;

export interface VerwanteKennisBlokProps {
  lang: Lang;
  q: string;
  bron?: ZoekBron;
  bronId?: string;
  limiet?: number;
  vlagAan?: boolean;
  initiëleItems?: readonly VerwanteKennisItem[];
}

export default function VerwanteKennisBlok({
  lang,
  q,
  bron,
  bronId,
  limiet = 5,
  vlagAan,
  initiëleItems,
}: VerwanteKennisBlokProps) {
  const serverVlag = useVlag('zoek-semantisch-hybride-v1', false);
  const actief = typeof vlagAan === 'boolean' ? vlagAan : serverVlag;
  const uid = useId();
  const t = T[lang];
  const [items, setItems] = useState<VerwanteKennisItem[]>(() => (initiëleItems ? [...initiëleItems] : []));
  const [bezig, setBezig] = useState(false);

  useEffect(() => {
    if (!actief || initiëleItems) return;
    const schoon = q.trim();
    if (schoon.length < 2 && (!bron || !bronId)) {
      setItems([]);
      return;
    }
    const ctrl = new AbortController();
    setBezig(true);
    verwanteKennis({ q: schoon, bron, bronId, limiet }, { signal: ctrl.signal })
      .then((res) => {
        if (!ctrl.signal.aborted) setItems(res.items);
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setItems([]);
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setBezig(false);
      });
    return () => ctrl.abort();
  }, [actief, q, bron, bronId, limiet, initiëleItems]);

  if (!actief) return null;
  if (!bezig && items.length === 0 && q.trim().length < 2 && (!bron || !bronId)) return null;

  return (
    <section className='kaart zk-verwant' aria-labelledby={`${uid}-vk`} data-zoek-verwant='1'>
      <div className='zk-verwant-kop'>
        <h2 id={`${uid}-vk`}>
          <Sparkles aria-hidden='true' />
          <span>{t.titel}</span>
        </h2>
        <p className='zk-verwant-sub'>{t.sub}</p>
      </div>
      {bezig && items.length === 0 ? (
        <p className='zk-verwant-status'>{t.laadt}</p>
      ) : items.length === 0 ? (
        <p className='zk-verwant-status'>{t.leeg}</p>
      ) : (
        <ul className='zk-verwant-lijst'>
          {items.map((item) => {
            const Icoon = SOORT_ICOON[item.soort] || SOORT_ICOON.overig;
            const url = item.route ? routeUrl(item.route, lang) : '';
            const pct = Math.max(0, Math.min(100, Math.round((item.similariteit || 0) * 100)));
            return (
              <li key={`${item.bron}:${item.id}`} className='zk-verwant-item'>
                <span className='zk-verwant-ic' aria-hidden='true'>
                  <Icoon />
                </span>
                <div className='zk-verwant-body'>
                  <div className='zk-verwant-titel'>
                    {url ? (
                      <a href={url}>{item.titel || BRON_NAAM[item.bron]?.[lang] || item.bron}</a>
                    ) : (
                      <span>{item.titel || BRON_NAAM[item.bron]?.[lang] || item.bron}</span>
                    )}
                  </div>
                  <div className='zk-verwant-meta'>
                    <span className='pil pil-stil'>{BRON_NAAM[item.bron]?.[lang] || item.bron}</span>
                    <span>{SOORT_NAAM[item.soort]?.[lang] || item.soort}</span>
                    {pct > 0 && <span>· {t.gelijkenis(pct)}</span>}
                    {item.inSessie && (
                      <span className='pil pil-info'>
                        <Lock aria-hidden='true' /> {t.sessie}
                      </span>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
