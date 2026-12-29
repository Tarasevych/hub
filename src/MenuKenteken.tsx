// Компактний значок непрочитаних сповіщень на пункті меню без синхронного завантаження великого каталогу MELDINGEN (188 КБ).
// Compact kenteken op een menu-item zonder de volledige meldingencatalogus (188 KB) synchroon bij koud opstarten te laden.

import type { MouseEvent as RMouseEvent, PointerEvent as RPointerEvent } from 'react';
import { badgeTekst, type Badge, type BadgeStijl } from '../shared/menu-meldingen';

type Lang = 'uk' | 'nl';

export const badgeLabel = (lang: Lang, n: number): string =>
  lang === 'uk'
    ? `${n} ${n % 10 >= 1 && n % 10 <= 4 && !(n % 100 >= 11 && n % 100 <= 14) ? 'сповіщення' : 'сповіщень'}`
    : `${n} ${n === 1 ? 'melding' : 'meldingen'}`;

export function MenuBadge({
  badge,
  stijl,
  knipper,
  herinner,
  onOpen,
  onHoverStart,
  onHoverEnd,
}: {
  badge: Badge;
  stijl: BadgeStijl;
  knipper: boolean;
  herinner: boolean;
  onOpen?: (el: HTMLElement) => void;
  onHoverStart?: (el: HTMLElement) => void;
  onHoverEnd?: () => void;
}) {
  const getal = stijl === 'getal';
  const klik = onOpen
    ? (e: RMouseEvent<HTMLSpanElement>) => {
        e.preventDefault();
        e.stopPropagation();
        onOpen(e.currentTarget);
      }
    : undefined;
  const over = onHoverStart
    ? (e: RPointerEvent<HTMLSpanElement>) => {
        if (e.pointerType === 'mouse') onHoverStart(e.currentTarget);
      }
    : undefined;
  const uit = onHoverEnd
    ? (e: RPointerEvent<HTMLSpanElement>) => {
        if (e.pointerType === 'mouse') onHoverEnd();
      }
    : undefined;
  return (
    <span
      className={`menu-badge${getal ? ' getal' : ' punt'}`}
      data-menu-badge={badge.item}
      data-categorie={badge.categorieen[0]}
      data-meer-categorieen={badge.categorieen.length > 1 ? 'ja' : undefined}
      data-knipper={knipper ? 'ja' : undefined}
      data-herinner={herinner ? 'ja' : undefined}
      data-klik={onOpen ? 'ja' : undefined}
      aria-hidden='true'
      onClick={klik}
      onPointerEnter={over}
      onPointerLeave={uit}
    >
      {getal ? badgeTekst(badge.aantal) : null}
    </span>
  );
}
