// EENHEID-004 (01.01.2027): één paneel «Доступ агента / Toegang van de agent». Pure logica zonder database of DOM: de server
// (backend/agent-toegang-paneel.ts) verzamelt de feiten, de site (src/agenten/centraal/AgentToegangPaneel.tsx) toont precies
// hetzelfde. Eenheidstests: tests/eenheid/eenheid-004-een-toegangspaneel.test.ts.
//
// Єдина панель доступу агента. Власник сам обирає РЕЖИМ доступу за часом (картки нижче); режим узгоджено виставляє всі таймери,
// що впливають на технічний доступ агента: делегування ШІ (строк + правила), окремий строк агента, а за бажанням — і строк
// технічного сеансу власника. Мовчазних типових значень, які потім несподівано скидають доступ, більше немає: кожна картка
// показує свої правила явно, і саме їх сервер зберігає. Технічного доступу без живого входу власника на сайт не існує — цей
// інваріант лишається (shared/ai-delegatie.ts → beoordeel).
import { AiInvoerFout, INACTIEF_KEUZES, isBijAfmelden, isBijPauze, type AiInvoer, type AiRegels, type AiTermijn, type BijAfmelden, type BijPauze } from './ai-delegatie';

export type Tweetalig = { uk: string; nl: string };
const t2 = (uk: string, nl: string): Tweetalig => ({ uk, nl });

/** Режими доступу за часом, з яких обирає власник (у панелі та під час підключення агента). */
export type ToegangModus = 'onbeperkt' | 'tot-afmelden' | 'tijd' | 'technische-sessie';
export const TOEGANG_MODI: readonly ToegangModus[] = Object.freeze(['onbeperkt', 'tot-afmelden', 'tijd', 'technische-sessie']);
export const isToegangModus = (v: unknown): v is ToegangModus => typeof v === 'string' && (TOEGANG_MODI as readonly string[]).includes(v);

/** Вибір власника: режим + (для «На час») тривалість або дата + додаткові правила. */
export type ModusKeuze = {
  modus: ToegangModus;
  /** лише для «tijd»: хвилини від зараз */
  minuten?: number | null;
  /** лише для «tijd»: точний момент закінчення (мс) */
  eindOp?: number | null;
  regels: AiRegels;
};

/** Картки режимів: назва й одне речення про те, що саме станеться. `gevaar` — чесне попередження, а не заборона. */
export const MODUS_KAARTEN: ReadonlyArray<{ id: ToegangModus; naam: Tweetalig; zin: Tweetalig; gevaar?: boolean }> = Object.freeze([
  {
    id: 'onbeperkt',
    naam: t2('Без обмежень за часом', 'Zonder tijdslimiet'),
    zin: t2(
      'Діє, поки ви увійшли на сайт; бездіяльність агента доступ не скидає, а «Пауза» технічного режиму лише призупиняє — після «Продовжити» доступ відновлюється сам.',
      'Geldt zolang u op de site bent aangemeld; inactiviteit van de agent trekt niets in en «Pauze» van de technische modus pauzeert alleen — na «Doorgaan» komt de toegang vanzelf terug.',
    ),
    gevaar: true,
  },
  {
    id: 'tot-afmelden',
    naam: t2('До виходу з облікового запису', 'Tot afmelden van het account'),
    zin: t2(
      'Діє, поки ви увійшли на сайт хоч де-небудь; доступ скидається, якщо агент нічого не робить протягом вибраного строку бездіяльності.',
      'Geldt zolang u ergens op de site bent aangemeld; de toegang vervalt als de agent gedurende de gekozen inactiviteitstermijn niets doet.',
    ),
  },
  {
    id: 'tijd',
    naam: t2('На час', 'Voor een tijd'),
    zin: t2(
      'Доступ сам закінчиться у вибраний момент: через 1 год, 8 год, добу, тиждень або у вказану дату й годину.',
      'De toegang stopt vanzelf op het gekozen moment: na 1 u, 8 u, een dag, een week of op de gekozen datum en het uur.',
    ),
  },
  {
    id: 'technische-sessie',
    naam: t2('Лише на поточний технічний сеанс', 'Alleen voor de huidige technische sessie'),
    zin: t2(
      'Найобережніший режим: доступ закінчиться разом із технічним сеансом, у якому ви його дали.',
      'De voorzichtigste modus: de toegang stopt samen met de technische sessie waarin u hem gaf.',
    ),
  },
]);

/** Швидкі строки для «На час» (хвилини). */
export const TIJD_SNEL: ReadonlyArray<{ id: string; minuten: number; label: Tweetalig }> = Object.freeze([
  { id: '1u', minuten: 60, label: t2('1 год', '1 u') },
  { id: '8u', minuten: 480, label: t2('8 год', '8 u') },
  { id: '1d', minuten: 1440, label: t2('Доба', '1 dag') },
  { id: '1w', minuten: 10080, label: t2('Тиждень', '1 week') },
]);

/** Варіанти правила бездіяльності в панелі (null = ніколи). */
export const INACTIEF_PANEEL: ReadonlyArray<number | null> = Object.freeze([null, 60, 480, 1440, ...INACTIEF_KEUZES.filter((m) => m !== 60 && m !== 480 && m !== 1440)]);

/** Правила, які картка показує ВИДИМО обраними, щойно власник її натискає (жодних прихованих значень). */
export function zichtbareRegels(modus: ToegangModus): AiRegels {
  switch (modus) {
    case 'onbeperkt': return { bijPauze: 'pauzeren', inactiefMinuten: null, bijAfmelden: 'intrekken' };
    case 'tot-afmelden': return { bijPauze: 'pauzeren', inactiefMinuten: 480, bijAfmelden: 'intrekken' };
    case 'tijd': return { bijPauze: 'pauzeren', inactiefMinuten: null, bijAfmelden: 'intrekken' };
    case 'technische-sessie': return { bijPauze: 'pauzeren', inactiefMinuten: 60, bijAfmelden: 'intrekken' };
  }
}

/** Термін делегування ШІ (shared/ai-delegatie.ts), що відповідає режиму. */
export const TERMIJN_VAN_MODUS: Readonly<Record<ToegangModus, AiTermijn>> = Object.freeze({
  onbeperkt: 'onbepaald',
  'tot-afmelden': 'tot-account-uitloggen',
  tijd: 'tijd',
  'technische-sessie': 'tot-technisch-einde',
});

/**
 * Сирий запит → перевірений вибір. Правила обов’язкові для «Без обмежень» (бездіяльність лише «ніколи») і для «До виходу»
 * (бездіяльність обов’язкова, не «ніколи»). Кидає AiInvoerFout з кодом MODUS_ONGELDIG / REGEL_ONGELDIG / DUUR_ONGELDIG.
 */
export function leesModusKeuze(raw: unknown): ModusKeuze {
  const b = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  if (!isToegangModus(b.modus)) throw new AiInvoerFout('MODUS_ONGELDIG');
  const modus = b.modus;
  const basis = zichtbareRegels(modus);
  const r = (b.regels && typeof b.regels === 'object' ? b.regels : {}) as Record<string, unknown>;
  const bijPauze = (r.bijPauze ?? basis.bijPauze) as BijPauze;
  const bijAfmelden = (r.bijAfmelden ?? basis.bijAfmelden) as BijAfmelden;
  if (!isBijPauze(bijPauze) || !isBijAfmelden(bijAfmelden)) throw new AiInvoerFout('REGEL_ONGELDIG');
  let inactiefMinuten: number | null = r.inactiefMinuten === undefined ? basis.inactiefMinuten : (r.inactiefMinuten === null ? null : Math.round(Number(r.inactiefMinuten)));
  if (inactiefMinuten !== null && (!Number.isFinite(inactiefMinuten) || inactiefMinuten < 5 || inactiefMinuten > 10080)) throw new AiInvoerFout('REGEL_ONGELDIG');
  if (modus === 'onbeperkt') inactiefMinuten = null;
  if (modus === 'tot-afmelden' && inactiefMinuten === null) throw new AiInvoerFout('REGEL_ONGELDIG');
  const uit: ModusKeuze = { modus, regels: { bijPauze, inactiefMinuten, bijAfmelden } };
  if (modus === 'tijd') {
    const eind = b.eindOp === undefined || b.eindOp === null || b.eindOp === '' ? null : (typeof b.eindOp === 'string' ? Date.parse(b.eindOp) : Number(b.eindOp));
    const min = b.minuten === undefined || b.minuten === null ? null : Math.round(Number(b.minuten));
    if (eind !== null && Number.isFinite(eind)) uit.eindOp = eind;
    else if (min !== null && Number.isFinite(min)) uit.minuten = min;
    else throw new AiInvoerFout('DUUR_ONGELDIG');
  }
  return uit;
}

/** Вибір → вхід для делегування ШІ (normaliseerInvoer у shared/ai-delegatie.ts перевіряє межі ще раз). */
export function modusNaarInvoer(k: ModusKeuze): AiInvoer {
  return {
    termijn: TERMIJN_VAN_MODUS[k.modus],
    ...(k.modus === 'tijd' ? (k.eindOp ? { eindOp: k.eindOp } : { minuten: k.minuten ?? null }) : {}),
    regels: { ...k.regels },
  };
}

/** Зворотне відображення: який режим відповідає збереженому делегуванню (для підсвічування поточної картки). */
export function modusVanDelegatie(d: { termijn: AiTermijn; regels: AiRegels } | null | undefined): ToegangModus | null {
  if (!d) return null;
  if (d.termijn === 'tijd') return 'tijd';
  if (d.termijn === 'tot-technisch-einde') return 'technische-sessie';
  if (d.termijn === 'onbepaald') return d.regels.inactiefMinuten === null ? 'onbeperkt' : 'tot-afmelden';
  if (d.termijn === 'tot-account-uitloggen' || d.termijn === 'tot-site-uitloggen') return d.regels.inactiefMinuten === null ? 'onbeperkt' : 'tot-afmelden';
  return null;
}

// ------------------------------------------------------------------------------------------------ таймери та «найраніше закінчення»
export type TimerSoort = 'tech-sessie' | 'delegatie' | 'agent-termijn' | 'beleid' | 'uitrol-recht';
export const TIMER_NAAM: Readonly<Record<TimerSoort, Tweetalig>> = Object.freeze({
  'tech-sessie': t2('Ваш технічний сеанс', 'Uw technische sessie'),
  delegatie: t2('Делегування ШІ (строк і правила)', 'AI-delegatie (termijn en regels)'),
  'agent-termijn': t2('Окремий строк доступу агента', 'Aparte toegangstermijn van de agent'),
  beleid: t2('Підписана політика «Доступ ШІ»', 'Ondertekend beleid «AI-toegang»'),
  'uitrol-recht': t2('Делеговане право оновлень', 'Gedelegeerd updaterecht'),
});

/** Один таймер так, як його бачить панель. */
export type ToegangTimer = {
  soort: TimerSoort;
  /** чи ця ланка зараз дозволяє (true) або саме вона блокує (false) */
  actief: boolean;
  /** абсолютний кінець за годинником (мс) або null, якщо годинника немає */
  eindOp: number | null;
  /** як закінчиться без годинника */
  voorwaarde: 'afmelden' | 'technisch-einde' | 'eigenaar' | 'geen' | null;
  /** коли почав діяти (для «минуло») */
  sinds: number | null;
  /** чи впливає на технічний доступ агента (право оновлень — окреме, не впливає) */
  telt: boolean;
  /** що саме зараз налаштовано, людською мовою */
  waarde: Tweetalig;
  /** для делегування: чи найраніший кінець — це правило бездіяльності */
  doorInactiviteit?: boolean;
};

/** Найраніший годинниковий кінець серед таймерів, що впливають на технічний доступ і зараз його дозволяють. */
export function vroegsteEinde(timers: readonly ToegangTimer[], nu: number): ToegangTimer | null {
  const kandidaten = timers.filter((x) => x.telt && x.actief && x.eindOp !== null && x.eindOp > nu);
  if (!kandidaten.length) return null;
  return kandidaten.reduce((a, b) => ((b.eindOp as number) < (a.eindOp as number) ? b : a));
}

/** Перша ланка, яка зараз блокує технічний доступ (у порядку перевірки сервера). */
export function blokkerendeTimer(timers: readonly ToegangTimer[]): ToegangTimer | null {
  const volgorde: TimerSoort[] = ['agent-termijn', 'tech-sessie', 'delegatie', 'beleid'];
  for (const s of volgorde) {
    const x = timers.find((t) => t.soort === s && t.telt && !t.actief);
    if (x) return x;
  }
  return null;
}

const tijdTekst = (ms: number, nu: number, taal: 'uk' | 'nl') => {
  const d = new Date(ms), n = new Date(nu);
  const zelfdeDag = d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth() && d.getDate() === n.getDate();
  const uur = d.toLocaleTimeString(taal === 'uk' ? 'uk-UA' : 'nl-BE', { hour: '2-digit', minute: '2-digit', hour12: false });
  if (zelfdeDag) return uur;
  const datum = d.toLocaleDateString(taal === 'uk' ? 'uk-UA' : 'nl-BE', { day: '2-digit', month: '2-digit', year: d.getFullYear() === n.getFullYear() ? undefined : 'numeric' });
  return `${datum} ${uur}`;
};
export const momentTekst = tijdTekst;

/** «ще 3 год 5 хв» / «nog 3 u 5 min» (або доби для довгих строків). */
export function duurTekst(ms: number, taal: 'uk' | 'nl'): string {
  const m = Math.max(0, Math.round(ms / 60_000));
  if (m >= 2 * 1440) { const d = Math.floor(m / 1440), u = Math.floor((m % 1440) / 60); return taal === 'uk' ? `${d} дн${u ? ` ${u} год` : ''}` : `${d} d${u ? ` ${u} u` : ''}`; }
  const u = Math.floor(m / 60), r = m % 60;
  if (!u) return taal === 'uk' ? `${r} хв` : `${r} min`;
  return taal === 'uk' ? `${u} год${r ? ` ${r} хв` : ''}` : `${u} u${r ? ` ${r} min` : ''}`;
}

const REDEN_VAN_SOORT: Readonly<Record<TimerSoort, Tweetalig>> = Object.freeze({
  'tech-sessie': t2('закінчиться ваш технічний сеанс', 'uw technische sessie stopt'),
  delegatie: t2('закінчиться строк делегування ШІ', 'de termijn van de AI-delegatie stopt'),
  'agent-termijn': t2('закінчиться окремий строк доступу агента', 'de aparte toegangstermijn van de agent stopt'),
  beleid: t2('закінчиться таймер у підписаній політиці «Доступ ШІ»', 'de timer in het ondertekende beleid «AI-toegang» stopt'),
  'uitrol-recht': t2('закінчиться делеговане право оновлень', 'het gedelegeerde updaterecht stopt'),
});

/** Головний рядок стану людською мовою: коли і через що доступ закінчиться найраніше. */
export function eindeZin(timers: readonly ToegangTimer[], nu: number, taal: 'uk' | 'nl'): string {
  const v = vroegsteEinde(timers, nu);
  if (v) {
    const wanneer = tijdTekst(v.eindOp as number, nu, taal);
    if (v.soort === 'delegatie' && v.doorInactiviteit) {
      return taal === 'uk' ? `о ${wanneer}, якщо агент до того нічого не робитиме — спрацює правило бездіяльності` : `om ${wanneer} als de agent tot dan niets doet — de inactiviteitsregel grijpt in`;
    }
    return taal === 'uk' ? `до ${wanneer} — ${REDEN_VAN_SOORT[v.soort].uk}` : `tot ${wanneer} — ${REDEN_VAN_SOORT[v.soort].nl}`;
  }
  const sessie = timers.find((x) => x.soort === 'tech-sessie');
  const deleg = timers.find((x) => x.soort === 'delegatie');
  if (deleg?.voorwaarde === 'technisch-einde' || sessie?.voorwaarde === 'technisch-einde') {
    return taal === 'uk' ? 'без годинника — доки ви не завершите технічний сеанс' : 'zonder klok — tot u de technische sessie beëindigt';
  }
  return taal === 'uk' ? 'ніколи за часом — лише коли ви вийдете з облікового запису' : 'nooit door de tijd — alleen wanneer u zich afmeldt van het account';
}

/** Яку дію пропонує панель, якщо доступу зараз немає. */
export type HerstelActie = 'modus-kiezen' | 'tech-sessie-starten' | 'tech-sessie-hervatten' | 'agent-termijn-wissen' | 'beleid-ondertekenen' | 'agent-hervatten' | 'verbinden' | null;

export type ToegangOverzicht = {
  agent: string;
  eigenaar: boolean;
  verbonden: boolean;
  wilTechnisch: boolean;
  technischNu: boolean;
  /** код причини, якщо технічного доступу немає */
  code: string | null;
  blokkade: TimerSoort | 'agent-pauze' | 'verbinding' | null;
  herstel: HerstelActie;
  timers: ToegangTimer[];
  huidigeModus: ToegangModus | null;
  gekozenModus: ModusKeuze | null;
  delegatie: null | { termijn: AiTermijn; eindOp: number | null; regels: AiRegels; ingetrokkenOp: number | null; laatstGebruiktOp: number | null; gezetOp: number; stand: string };
  techSessie: null | { modus: string; eindOp: number | null; sinds: number; gepauzeerd: boolean; dezeSessie: boolean };
  nu: number;
};

/** Текст причини блокування (головний рядок, коли доступу немає). */
export const BLOKKADE_ZIN: Readonly<Record<NonNullable<ToegangOverzicht['blokkade']>, Tweetalig>> = Object.freeze({
  'agent-pauze': t2('Агента призупинено вами — спершу відновіть його роботу.', 'De agent is door u gepauzeerd — hervat hem eerst.'),
  verbinding: t2('Агент ще не підключений до «Мого простору».', 'De agent is nog niet aan Mijn Ruimte gekoppeld.'),
  'agent-termijn': t2('Минув окремий строк доступу агента.', 'De aparte toegangstermijn van de agent is verlopen.'),
  'tech-sessie': t2('Ваш технічний сеанс не відкритий або стоїть на паузі.', 'Uw technische sessie is niet open of staat op pauze.'),
  delegatie: t2('Делегування технічного простору цьому агентові не діє.', 'De delegatie van de technische ruimte aan deze agent geldt niet.'),
  beleid: t2('Підписана політика «Доступ ШІ» не дозволяє цього агента.', 'Het ondertekende beleid «AI-toegang» staat deze agent niet toe.'),
  'uitrol-recht': t2('Делеговане право оновлень не діє.', 'Het gedelegeerde updaterecht geldt niet.'),
});

export const HERSTEL_KNOP: Readonly<Record<NonNullable<HerstelActie>, Tweetalig>> = Object.freeze({
  'modus-kiezen': t2('Обрати режим і дозволити', 'Modus kiezen en toestaan'),
  'tech-sessie-starten': t2('Відкрити технічний сеанс', 'Technische sessie openen'),
  'tech-sessie-hervatten': t2('Продовжити технічний сеанс', 'Technische sessie hervatten'),
  'agent-termijn-wissen': t2('Зняти окремий строк агента', 'Aparte termijn van de agent opheffen'),
  'beleid-ondertekenen': t2('Підписати політику на місці', 'Beleid hier ondertekenen'),
  'agent-hervatten': t2('Відновити роботу агента', 'Agent hervatten'),
  verbinden: t2('Підключити агента', 'Agent koppelen'),
});

/** Чи варто запропонувати змінити строк технічного сеансу: обраний режим триває довше, ніж поточний сеанс. */
export function sessieKorterDanModus(k: Pick<ModusKeuze, 'modus' | 'minuten' | 'eindOp'>, sessie: ToegangOverzicht['techSessie'], nu: number): boolean {
  if (k.modus === 'technische-sessie') return false;
  if (!sessie) return k.modus === 'onbeperkt' || k.modus === 'tot-afmelden';
  if (sessie.modus !== 'tijd' || sessie.eindOp === null) return false;
  if (k.modus === 'onbeperkt' || k.modus === 'tot-afmelden') return true;
  const eind = k.eindOp ?? (k.minuten ? nu + k.minuten * 60_000 : null);
  return eind !== null && eind > sessie.eindOp;
}

/** Чи окремий строк агента закінчиться раніше, ніж обраний режим (тоді панель пропонує його зняти). */
export function agentTermijnKorter(k: Pick<ModusKeuze, 'modus' | 'minuten' | 'eindOp'>, agentEind: number | null, nu: number): boolean {
  if (agentEind === null) return false;
  if (k.modus !== 'tijd') return true;
  const eind = k.eindOp ?? (k.minuten ? nu + k.minuten * 60_000 : null);
  return eind === null || agentEind < eind;
}
