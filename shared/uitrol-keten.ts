// UITROL-005: єдиний канонічний контракт фаз, підкроків, міток і монотонних відсотків системи розгортання.
// Усі шари (deploy/, backend/, shared/, src/) імпортують або генеруються з цього модуля.
// Eén canonieke bron voor fasen, deelstappen, tags en monotone percentages van het uitrolsysteem.

export type KetenKnoopId =
  | 'vereisten'
  | 'upload'
  | 'controle'
  | 'goedkeuring'
  | 'voorbereiding'
  | 'database'
  | 'overschakelen'
  | 'gezondheid';

export type KetenSub = '' | 'bron' | 'bouwen' | 'backup' | 'migraties' | 'actief';

export const KETEN_SUB_VOLGORDE: readonly Exclude<KetenSub, ''>[] = [
  'bron',
  'bouwen',
  'backup',
  'migraties',
  'actief',
] as const;

export type KetenTagId =
  | 'root'
  | 'installer'
  | 'geheimen'
  | 'proef'
  | 'kopie'
  | 'npm'
  | 'bouwen'
  | 'pgversie'
  | 'backup'
  | 'migraties'
  | 'activeren'
  | 'gezondheid'
  | 'nabewaken'
  | 'rook'
  | 'afronden'
  | 'stop'
  | 'systemd'
  | 'db'
  | 'vite'
  | 'fout';

export type KetenWizardStapId = 'bestand' | 'upload' | 'controle' | 'goedkeuren' | 'installeren';

export const WIZARD_KETEN_ORDE: readonly KetenWizardStapId[] = [
  'bestand',
  'upload',
  'controle',
  'goedkeuren',
  'installeren',
] as const;

export const INSTALLEREN_START_PCT = 42;
export const STOP_GRENS_PCT = 90;
export const KLAAR_PCT = 100;

export type RootKetenStapDef = {
  id: 'ontvangen' | 'kopie' | 'echtheid' | 'inhoud';
  pct: number;
  pctBezig: number;
  uk: string;
  nl: string;
};

export const ROOT_KETEN_STAPPEN: readonly RootKetenStapDef[] = [
  {
    id: 'ontvangen',
    pct: 5,
    pctBezig: 5,
    uk: 'пакет отримано',
    nl: 'pakket ontvangen',
  },
  {
    id: 'kopie',
    pct: 12,
    pctBezig: 8,
    uk: 'копія в робочу теку root',
    nl: 'kopie naar de werkmap van root',
  },
  {
    id: 'echtheid',
    pct: 25,
    pctBezig: 15,
    uk: 'перевірка ключа доступу і sha256',
    nl: 'passkey en sha256 controleren',
  },
  {
    id: 'inhoud',
    pct: 40,
    pctBezig: 28,
    uk: 'перевірка вмісту',
    nl: 'inhoud controleren',
  },
] as const;

export const ROOT_KETEN_MAP: Record<RootKetenStapDef['id'], RootKetenStapDef> = Object.fromEntries(
  ROOT_KETEN_STAPPEN.map((s) => [s.id, s]),
) as Record<RootKetenStapDef['id'], RootKetenStapDef>;

export type InstalleerKetenOnderdeelDef = {
  id:
    | 'geheimen'
    | 'proef'
    | 'kopie'
    | 'npm'
    | 'bouwen'
    | 'pgversie'
    | 'backup'
    | 'migraties'
    | 'activeren'
    | 'gezondheid'
    | 'nabewaken'
    | 'rook'
    | 'afronden'
    | 'gestopt';
  pct: number | null;
  knoop: KetenKnoopId | null;
  sub: Exclude<KetenSub, ''> | '';
  tag: KetenTagId;
  uk: string;
  nl: string;
  stapUk: string;
  stapNl: string;
};

export const INSTALLEER_KETEN_ONDERDELEN: readonly InstalleerKetenOnderdeelDef[] = [
  {
    id: 'geheimen',
    pct: 43,
    knoop: 'voorbereiding',
    sub: 'bron',
    tag: 'geheimen',
    uk: 'перевірка змінних і секретів',
    nl: 'geheimen en omgevingsvariabelen controleren',
    stapUk: 'Перевірка серверних секретів і змінних середовища…',
    stapNl: 'Servergeheimen en omgevingsvariabelen controleren…',
  },
  {
    id: 'proef',
    pct: 45,
    knoop: 'voorbereiding',
    sub: 'bron',
    tag: 'proef',
    uk: 'проба міграцій на копії схеми',
    nl: 'migratieproef op een kopie van het schema',
    stapUk: 'Перевірка нових міграцій на тимчасовій копії схеми…',
    stapNl: 'Nieuwe migraties vooraf proberen op wegwerpkopie…',
  },
  {
    id: 'kopie',
    pct: 48,
    knoop: 'voorbereiding',
    sub: 'bron',
    tag: 'kopie',
    uk: 'копіювання коду',
    nl: 'broncode kopiëren',
    stapUk: 'Копіювання коду в нову теку релізу…',
    stapNl: 'Broncode naar nieuwe releasemap kopiëren…',
  },
  {
    id: 'npm',
    pct: 58,
    knoop: 'voorbereiding',
    sub: 'bouwen',
    tag: 'npm',
    uk: 'npm ci (залежності)',
    nl: 'npm ci (afhankelijkheden)',
    stapUk: 'Встановлення пакетів (npm ci)…',
    stapNl: 'Pakketten installeren (npm ci)…',
  },
  {
    id: 'bouwen',
    pct: 70,
    knoop: 'voorbereiding',
    sub: 'bouwen',
    tag: 'bouwen',
    uk: 'збірка (vite, сервер)',
    nl: 'bouwen (vite, server)',
    stapUk: 'Збирання фронтенду і сервера…',
    stapNl: 'Frontend en server bouwen…',
  },
  {
    id: 'pgversie',
    pct: 74,
    knoop: 'database',
    sub: 'backup',
    tag: 'pgversie',
    uk: 'перевірка версії PostgreSQL',
    nl: 'PostgreSQL-versie controleren',
    stapUk: 'Перевірка основної версії PostgreSQL…',
    stapNl: 'PostgreSQL-hoofdversie controleren…',
  },
  {
    id: 'backup',
    pct: 76,
    knoop: 'database',
    sub: 'backup',
    tag: 'backup',
    uk: 'резервна копія бази',
    nl: 'back-up van de database',
    stapUk: 'Резервна копія бази перед міграціями…',
    stapNl: 'Back-up van de database vóór migraties…',
  },
  {
    id: 'migraties',
    pct: 82,
    knoop: 'database',
    sub: 'migraties',
    tag: 'migraties',
    uk: 'міграції бази даних',
    nl: 'databasemigraties',
    stapUk: 'Виконання міграцій бази даних…',
    stapNl: 'Databasemigraties uitvoeren…',
  },
  {
    id: 'activeren',
    pct: 90,
    knoop: 'overschakelen',
    sub: 'actief',
    tag: 'activeren',
    uk: 'перемикання й перезапуск служби',
    nl: 'overschakelen en de dienst herstarten',
    stapUk: 'Перемикання релізу і перезапуск служби…',
    stapNl: 'Release activeren en dienst herstarten…',
  },
  {
    id: 'gezondheid',
    pct: 93,
    knoop: 'gezondheid',
    sub: 'actief',
    tag: 'gezondheid',
    uk: 'перевірка роботи сайту',
    nl: 'gezondheidscontrole',
    stapUk: 'Перевірка відповіді сервера…',
    stapNl: 'Gezondheidscontrole van de site…',
  },
  {
    id: 'nabewaken',
    pct: 95,
    knoop: 'gezondheid',
    sub: 'actief',
    tag: 'nabewaken',
    uk: 'нагляд за новим випуском',
    nl: 'nabewaking van de nieuwe release',
    stapUk: 'Спостереження 40 с, що сервер не падає…',
    stapNl: '40 s bewaken dat het proces niet crasht…',
  },
  {
    id: 'rook',
    pct: 97,
    knoop: 'gezondheid',
    sub: 'actief',
    tag: 'rook',
    uk: 'перевірка рендерингу у браузері',
    nl: 'rendercontrole in echte browser',
    stapUk: 'Перевірка рендерингу в справжньому браузері…',
    stapNl: 'Rendercontrole in echte browser…',
  },
  {
    id: 'afronden',
    pct: 99,
    knoop: 'gezondheid',
    sub: 'actief',
    tag: 'afronden',
    uk: 'завершення налаштування служб',
    nl: 'systeemdiensten afronden',
    stapUk: 'Завершення налаштування служб і очищення…',
    stapNl: 'Systeemdiensten bijwerken en afronden…',
  },
  {
    id: 'gestopt',
    pct: null,
    knoop: null,
    sub: '',
    tag: 'stop',
    uk: 'зупинено власником',
    nl: 'gestopt door de eigenaar',
    stapUk: 'Встановлення зупинено власником.',
    stapNl: 'Installatie gestopt door de eigenaar.',
  },
] as const;

export const INSTALLEER_KETEN_MAP: Record<
  InstalleerKetenOnderdeelDef['id'],
  InstalleerKetenOnderdeelDef
> = Object.fromEntries(
  INSTALLEER_KETEN_ONDERDELEN.map((o) => [o.id, o]),
) as Record<InstalleerKetenOnderdeelDef['id'], InstalleerKetenOnderdeelDef>;

export const KETEN_STAP_REGEL_RE = /^\[installeer\] stap: ([a-z-]+) \((\d+)%\)/;

export function parseInstalleerStapRegel(regel: string): { id: string; pct: number } | null {
  const m = KETEN_STAP_REGEL_RE.exec(String(regel || '').trim());
  if (!m) return null;
  const pct = Number(m[2]);
  return { id: m[1], pct: Number.isFinite(pct) ? Math.max(0, Math.min(100, Math.trunc(pct))) : 0 };
}

export function ketenOnderdeel(id: string): InstalleerKetenOnderdeelDef | null {
  return (INSTALLEER_KETEN_MAP as Record<string, InstalleerKetenOnderdeelDef | undefined>)[id] ?? null;
}

export function ketenSubVanRegel(regel: string): KetenSub | 'klaar' | '' {
  const stap = parseInstalleerStapRegel(regel);
  if (stap) return ketenOnderdeel(stap.id)?.sub ?? '';
  if (/^\[installeer\] actief:/.test(regel)) return 'actief';
  if (/^\[installeer\] klaar: release/.test(regel)) return 'klaar';
  if (/^\[installeer\] migraties uitvoeren/.test(regel)) return 'migraties';
  if (/^\[installeer\] back-up vóór migratie/.test(regel)) return 'backup';
  if (/^\[installeer\] bouwen \(/.test(regel)) return 'bouwen';
  if (/^\[installeer\] bron kopiëren/.test(regel)) return 'bron';
  return '';
}

export function ketenPctVanOnderdeel(id: string, fallback = INSTALLEREN_START_PCT): number {
  const d = ketenOnderdeel(id);
  return typeof d?.pct === 'number' ? d.pct : fallback;
}

export function ketenPctVoorSub(sub: KetenSub): number {
  switch (sub) {
    case 'bron':
      return INSTALLEER_KETEN_MAP.kopie.pct ?? 48;
    case 'bouwen':
      return INSTALLEER_KETEN_MAP.bouwen.pct ?? 70;
    case 'backup':
      return INSTALLEER_KETEN_MAP.backup.pct ?? 76;
    case 'migraties':
      return INSTALLEER_KETEN_MAP.migraties.pct ?? 82;
    case 'actief':
      return INSTALLEER_KETEN_MAP.gezondheid.pct ?? 93;
    default:
      return INSTALLEREN_START_PCT;
  }
}

export function ketenTagVanStapId(id: string): KetenTagId | null {
  const d = ketenOnderdeel(id);
  return d ? d.tag : null;
}

export function genereerUitrolKetenEnv(): string {
  const r = [
    '# AUTOGENERATED FROM shared/uitrol-keten.ts — DO NOT EDIT MANUALLY',
    '# Згенеровано з shared/uitrol-keten.ts (UITROL-005).',
    `UITROL_KETEN_INSTALLEREN_START_PCT=${INSTALLEREN_START_PCT}`,
    `UITROL_KETEN_STOP_GRENS_PCT=${STOP_GRENS_PCT}`,
    `UITROL_KETEN_KLAAR_PCT=${KLAAR_PCT}`,
  ];
  for (const s of ROOT_KETEN_STAPPEN) {
    const k = s.id.toUpperCase();
    r.push(`UITROL_KETEN_ROOT_${k}_PCT=${s.pct}`);
    r.push(`UITROL_KETEN_ROOT_${k}_BEZIG_PCT=${s.pctBezig}`);
  }
  for (const o of INSTALLEER_KETEN_ONDERDELEN) {
    if (typeof o.pct === 'number') {
      r.push(`UITROL_KETEN_PCT_${o.id.toUpperCase()}=${o.pct}`);
    }
    r.push(`UITROL_KETEN_STAP_UK_${o.id.toUpperCase()}=${JSON.stringify(o.stapUk)}`);
    r.push(`UITROL_KETEN_STAP_NL_${o.id.toUpperCase()}=${JSON.stringify(o.stapNl)}`);
  }
  return r.join('\n') + '\n';
}
