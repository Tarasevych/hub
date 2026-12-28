// Спільне розумне форматування дати/часу з наведенням (одне джерело для рядків, груп і плаваючих вікон).
import type { CSSProperties } from 'react';
import type { MailDateMode, MailTextStyle } from '../mail-dichtheid-profiel';

export const pluralUk = (n: number, one: string, few: string, many: string): string => {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && !(mod100 >= 12 && mod100 <= 14)) return few;
  return many;
};

export const dateView = (
  mode: MailDateMode,
  date: string,
  time: string,
  fallback: string,
  auto: { primary: string; alternate: string },
): { primary: string; alternate: string } =>
  mode === 'hidden'
    ? { primary: '', alternate: '' }
    : mode === 'auto'
      ? { primary: auto.primary || fallback, alternate: auto.alternate }
      : mode === 'date'
        ? { primary: date || fallback, alternate: '' }
        : mode === 'time'
          ? { primary: time || fallback, alternate: '' }
          : mode === 'date-time'
            ? {
                primary: date && time ? `${date} · ${time}` : fallback,
                alternate: '',
              }
            : mode === 'date-hover-time'
              ? { primary: date || fallback, alternate: time }
              : { primary: time || fallback, alternate: date };

export const smartDate = (
  stamp: Date | null,
  lang: 'uk' | 'nl',
): { primary: string; alternate: string } => {
  if (!stamp) return { primary: '', alternate: '' };
  const locale = lang === 'uk' ? 'uk-UA' : 'nl-BE';
  const now = new Date();
  const startOfDay = (value: Date) =>
    new Date(value.getFullYear(), value.getMonth(), value.getDate());
  const dayDiff = Math.round(
    (startOfDay(now).getTime() - startOfDay(stamp).getTime()) / 86400000,
  );
  const time = stamp.toLocaleTimeString(locale, {
    hour: '2-digit',
    minute: '2-digit',
  });
  const sameYear = stamp.getFullYear() === now.getFullYear();
  const weekdayLong = new Intl.DateTimeFormat(locale, {
    weekday: 'long',
  }).format(stamp);
  const dayMonth = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
  }).format(stamp);
  const alternate = `${weekdayLong}, ${dayMonth}${sameYear ? '' : ' ' + stamp.getFullYear()} · ${time}`;
  if (dayDiff <= 0) {
    const minutesAgo = Math.floor((now.getTime() - stamp.getTime()) / 60000);
    const hoursAgo = Math.floor(minutesAgo / 60);
    if (minutesAgo < 2) {
      return { primary: lang === 'uk' ? 'Щойно' : 'Zojuist', alternate };
    }
    if (hoursAgo < 1) {
      return {
        primary: lang === 'uk' ? `${minutesAgo} хв тому` : `${minutesAgo} min geleden`,
        alternate,
      };
    }
    return {
      primary:
        lang === 'uk'
          ? `${hoursAgo} ${pluralUk(hoursAgo, 'годину', 'години', 'годин')} тому`
          : `${hoursAgo} uur geleden`,
      alternate,
    };
  }
  const weekday = stamp.getDay();
  const wasWeekend = weekday === 0 || weekday === 6;
  if (dayDiff === 1) {
    return { primary: lang === 'uk' ? 'Вчора' : 'Gisteren', alternate };
  }
  if (dayDiff === 2) {
    return { primary: lang === 'uk' ? 'Позавчора' : 'Eergisteren', alternate };
  }
  if (wasWeekend && dayDiff >= 3 && dayDiff <= 9) {
    return {
      primary: lang === 'uk' ? 'Тими вихідними' : 'Afgelopen weekend',
      alternate,
    };
  }
  if (dayDiff <= 5) {
    return {
      primary:
        lang === 'uk'
          ? `${dayDiff} ${pluralUk(dayDiff, 'день', 'дні', 'днів')} тому`
          : `${dayDiff} dagen geleden`,
      alternate,
    };
  }
  if (dayDiff <= 13) {
    return { primary: alternate, alternate: lang === 'uk' ? 'Тиждень тому' : 'Een week geleden' };
  }
  if (dayDiff <= 20) {
    return {
      primary: alternate,
      alternate: lang === 'uk' ? 'Два тижні тому' : 'Twee weken geleden',
    };
  }
  if (dayDiff <= 45) {
    return { primary: alternate, alternate: lang === 'uk' ? 'Місяць тому' : 'Een maand geleden' };
  }
  if (dayDiff <= 330) {
    return {
      primary: alternate,
      alternate: `${dayMonth}${sameYear ? '' : ' ' + stamp.getFullYear()}`,
    };
  }
  const years = Math.max(1, Math.round(dayDiff / 365.25));
  return {
    primary: alternate,
    alternate:
      lang === 'uk'
        ? years === 1
          ? 'Рік тому'
          : `${years} ${pluralUk(years, 'рік', 'роки', 'років')} тому`
        : years === 1
          ? 'Jaar geleden'
          : `${years} jaar geleden`,
  };
};

export function MailSlimmeDatum({
  timestamp,
  lang,
  dateMode = 'auto',
  fallback = '',
  className = '',
  style,
}: {
  timestamp: number;
  lang: 'uk' | 'nl';
  dateMode?: MailDateMode;
  fallback?: string;
  className?: string;
  style?: CSSProperties;
}) {
  const stamp = Number.isFinite(timestamp) && timestamp > 0 ? new Date(timestamp) : null;
  const locale = lang === 'uk' ? 'uk-UA' : 'nl-BE';
  const dateOnly = stamp?.toLocaleDateString(locale, { day: '2-digit', month: '2-digit', year: '2-digit' }) || '';
  const timeOnly = stamp?.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' }) || '';
  const state = dateView(dateMode, dateOnly, timeOnly, fallback, smartDate(stamp, lang));
  if (!state.primary) return null;
  const hasHover = Boolean(state.alternate);
  return (
    <time
      className={`mail-row-date-mode${className ? ` ${className}` : ''}`}
      data-mail-original-date="true"
      data-date-mode={dateMode}
      tabIndex={hasHover ? 0 : undefined}
      title={hasHover ? state.alternate : state.primary}
      aria-label={
        hasHover
          ? `${state.primary}; ${lang === 'uk' ? 'при наведенні або фокусі' : 'bij aanwijzen of focus'}: ${state.alternate}`
          : state.primary
      }
      style={style}
    >
      <span>{state.primary}</span>
      {state.alternate && <span>{state.alternate}</span>}
    </time>
  );
}

export const mailTextStyleClass = (value?: MailTextStyle): string =>
  value?.spoiler ? 'mail-density-text mail-density-spoiler' : 'mail-density-text';
