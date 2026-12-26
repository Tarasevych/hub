// AANMELD-001 · Чисті типи, константи і розрахунки для вибору прав GitHub, виявлення споріднених профілів,
// безвтратного об’єднання та 8-рівневого автовидалення через неактивність (shared, без секретів).

export type GithubAanmeldBereik = 'alleen-aanmelden' | 'aanmelden-en-code';

export type GithubBereikOptie = {
  readonly id: GithubAanmeldBereik;
  readonly scopes: readonly string[];
  readonly titelUk: string;
  readonly titelNl: string;
  readonly uitlegUk: string;
  readonly uitlegNl: string;
};

export const GITHUB_AANMELD_BEREIKEN: Readonly<Record<GithubAanmeldBereik, GithubBereikOptie>> = {
  'alleen-aanmelden': {
    id: 'alleen-aanmelden',
    scopes: ['read:user', 'user:email'],
    titelUk: 'Лише для входу в профіль',
    titelNl: 'Alleen voor aanmelden',
    uitlegUk: 'Лише ім’я та адреса для входу на сайт. Сервіс коду на github.tarasevych.com лишається необов’язковим — пізніше туди можна підключити цей або зовсім інший обліковий запис GitHub.',
    uitlegNl: 'Alleen naam en e-mail om in te loggen. De codewerkruimte op github.tarasevych.com blijft optioneel — later kunt u dit of een heel ander GitHub-account koppelen.',
  },
  'aanmelden-en-code': {
    id: 'aanmelden-en-code',
    scopes: ['repo', 'read:org', 'read:project', 'read:user', 'user:email'],
    titelUk: 'Вхід + підключити сховища коду',
    titelNl: 'Aanmelden + codeopslagplaatsen koppelen',
    uitlegUk: 'Одразу вмикає і вхід у профіль, і роботу з репозиторіями та проєктами на github.tarasevych.com (можна будь-коли від’єднати чи додати інший обліковий запис).',
    uitlegNl: 'Schakelt direct zowel aanmelden als toegang tot repositories en projecten op github.tarasevych.com in (altijd los te koppelen of uit te breiden).',
  },
};

export function githubScopesVoorBereik(bereik?: string | null): readonly string[] {
  return bereik === 'aanmelden-en-code'
    ? GITHUB_AANMELD_BEREIKEN['aanmelden-en-code'].scopes
    : GITHUB_AANMELD_BEREIKEN['alleen-aanmelden'].scopes;
}

export type InactiviteitBeleidId = '1m' | '3m' | '6m' | '1y' | '2y' | '5y' | '10y' | 'nooit';

export type InactiviteitOptie = {
  readonly id: InactiviteitBeleidId;
  readonly dagen: number | null;
  readonly uk: string;
  readonly nl: string;
};

const DAG_MS = 86_400_000;

export const INACTIVITEIT_OPTIES: readonly InactiviteitOptie[] = [
  { id: '1m', dagen: 30, uk: '1 місяць', nl: '1 maand' },
  { id: '3m', dagen: 91, uk: '3 місяці', nl: '3 maanden' },
  { id: '6m', dagen: 183, uk: 'Пів року', nl: 'Half jaar' },
  { id: '1y', dagen: 365, uk: '1 рік', nl: '1 jaar' },
  { id: '2y', dagen: 730, uk: '2 роки', nl: '2 jaar' },
  { id: '5y', dagen: 1826, uk: '5 років', nl: '5 jaar' },
  { id: '10y', dagen: 3652, uk: '10 років', nl: '10 jaar' },
  { id: 'nooit', dagen: null, uk: 'Не видаляти зовсім', nl: 'Nooit verwijderen' },
];

export function isGeldigInactiviteitBeleid(v: unknown): v is InactiviteitBeleidId {
  return typeof v === 'string' && INACTIVITEIT_OPTIES.some((o) => o.id === v);
}

export function inactiviteitDrempelMs(beleid: string | null | undefined): number | null {
  const opt = INACTIVITEIT_OPTIES.find((o) => o.id === beleid);
  if (!opt || opt.dagen === null) return null;
  return opt.dagen * DAG_MS;
}

export function isProfielInactiefVerlopen(
  beleid: string | null | undefined,
  laatstActiefOp: string | number | Date | null | undefined,
  nu = Date.now(),
): boolean {
  const drempel = inactiviteitDrempelMs(beleid);
  if (drempel === null) return false;
  const ts = typeof laatstActiefOp === 'number'
    ? laatstActiefOp
    : laatstActiefOp instanceof Date
      ? laatstActiefOp.getTime()
      : Date.parse(String(laatstActiefOp || ''));
  if (!Number.isFinite(ts) || ts <= 0) return false;
  return nu - ts >= drempel;
}

export type SamenvoegWeergaveKeuze = 'doel' | 'bron' | 'standaard';

export type SamenvoegWeergaveOptie = {
  readonly id: SamenvoegWeergaveKeuze;
  readonly uk: string;
  readonly nl: string;
  readonly uitlegUk: string;
  readonly uitlegNl: string;
};

export const SAMENVOEG_WEERGAVE_OPTIES: readonly SamenvoegWeergaveOptie[] = [
  {
    id: 'doel',
    uk: 'Залишити вигляд поточного профілю',
    nl: 'Weergave van huidig profiel behouden',
    uitlegUk: 'Тема, палітра, розташування меню й налаштування інтерфейсу лишаються як зараз.',
    uitlegNl: 'Thema, palet, menupositie en weergave-instellingen blijven zoals ze nu zijn.',
  },
  {
    id: 'bron',
    uk: 'Взяти вигляд приєднуваного профілю',
    nl: 'Weergave van het samengevoegde profiel overnemen',
    uitlegUk: 'Одноразово перенести тему, кольори й меню зі старого або другого профілю.',
    uitlegNl: 'Eenmalig thema, kleuren en menu overnemen uit het andere profiel.',
  },
  {
    id: 'standaard',
    uk: 'Скинути вигляд до стандартних',
    nl: 'Weergave terugzetten naar standaardwaarden',
    uitlegUk: 'Чистий стандартний вигляд платформи без старих налаштувань оформлення.',
    uitlegNl: 'Schone standaardweergave van het platform zonder oude opmaakinstellingen.',
  },
];

export type ProfielSignaalSoort =
  | 'email'
  | 'naam'
  | 'handle'
  | 'geboortedatum'
  | 'telefoon'
  | 'apparaat'
  | 'ip_prefix'
  | 'dienst'
  | 'koppeling';

export const SIGNAAL_GEWICHTEN: Readonly<Record<ProfielSignaalSoort, { gewicht: number; uk: string; nl: string }>> = {
  koppeling: { gewicht: 55, uk: 'Та сама зовнішня прив’язка', nl: 'Zelfde externe koppeling' },
  email: { gewicht: 45, uk: 'Та сама поштова адреса', nl: 'Zelfde e-mailadres' },
  telefoon: { gewicht: 45, uk: 'Той самий номер телефону', nl: 'Zelfde telefoonnummer' },
  apparaat: { gewicht: 30, uk: 'Відомий пристрій', nl: 'Bekend apparaat' },
  handle: { gewicht: 25, uk: 'Спільне ім’я / нік', nl: 'Gelijke gebruikersnaam / handle' },
  naam: { gewicht: 20, uk: 'Збіг імені профілю', nl: 'Overeenkomst profielnaam' },
  geboortedatum: { gewicht: 20, uk: 'Збіг дати народження', nl: 'Zelfde geboortedatum' },
  dienst: { gewicht: 12, uk: 'Спільна підключена служба', nl: 'Gedeelde gekoppelde dienst' },
  ip_prefix: { gewicht: 10, uk: 'Та сама мережа входу', nl: 'Zelfde aanmeldnetwerk' },
};

export type SignaalMatch = {
  soort: ProfielSignaalSoort;
  labelMasker?: string;
  gewicht?: number;
};

export type VerwantschapBeoordeling = {
  score: number;
  vertrouwen: 'hoog' | 'middel' | 'laag';
  signalenUk: string[];
  signalenNl: string[];
};

export function berekenVerwantschapScore(matches: readonly SignaalMatch[]): VerwantschapBeoordeling {
  const uniek = new Map<ProfielSignaalSoort, SignaalMatch>();
  for (const m of matches) {
    if (!uniek.has(m.soort)) uniek.set(m.soort, m);
  }
  let score = 0;
  const signalenUk: string[] = [];
  const signalenNl: string[] = [];
  for (const [soort, match] of uniek.entries()) {
    const meta = SIGNAAL_GEWICHTEN[soort];
    score += Math.min(100, match.gewicht ?? meta.gewicht);
    signalenUk.push(match.labelMasker ? `${meta.uk} (${match.labelMasker})` : meta.uk);
    signalenNl.push(match.labelMasker ? `${meta.nl} (${match.labelMasker})` : meta.nl);
  }
  score = Math.min(100, score);
  // Кілька непрямих збігів (напр. ім’я + пристрій = 50) дають середній рівень; 55+ — високий.
  const vertrouwen: 'hoog' | 'middel' | 'laag' = score >= 55 ? 'hoog' : score >= 25 ? 'middel' : 'laag';
  return { score, vertrouwen, signalenUk, signalenNl };
}
