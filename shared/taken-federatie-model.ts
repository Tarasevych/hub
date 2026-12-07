// Pure gedeeld contract en normalisatie voor Task Federation (`taken-federatie-v1`).
// ZERO Node-imports: veilig voor zowel server als browser-bundel.

export type TaakBronSoort =
  | 'bord'
  | 'geheugen'
  | 'notities'
  | 'crm'
  | 'afstemming'
  | 'github'
  | 'agenda'
  | 'nahaduvannya';

export type TaakBronStatus =
  | 'ok'
  | 'uit'
  | 'bevroren'
  | 'sleutelkluis_gesloten'
  | 'fout';

export type TaakMutatieActie =
  | 'status'
  | 'aanmaken'
  | 'bijwerken'
  | 'plannen_agenda';

export type TaakStatusNorm = 'open' | 'bezig' | 'geblokkeerd' | 'afgerond';

export type TaakPrioriteitNorm = 'laag' | 'normaal' | 'hoog' | 'dringend';

export interface TweetaligLabel {
  nl: string;
  uk: string;
}

export interface TaakBronMogelijkheid {
  bron: TaakBronSoort;
  kanLezen: boolean;
  kanAanmaken: boolean;
  kanStatusWijzigen: boolean;
  kanBijwerken: boolean;
  kanPlannenInAgenda: boolean;
  vereistSleutelkluis: boolean;
  alleenLezenVoorwaardelijk: boolean;
  standaardDienst: string;
}

export interface GefedereerdeTaak {
  sleutel: string;
  uri: string;
  bron: TaakBronSoort;
  externId: string;
  ruimte: 'prive' | 'technisch';
  titel: string;
  beschrijving?: string;
  status: TaakStatusNorm;
  bronStatus: string;
  prioriteit: TaakPrioriteitNorm;
  vervalOp?: string | null;
  bijgewerktOp?: string | null;
  inhoudHash: string;
  alleenLezen: boolean;
  alleenLezenReden?: string | null;
  bronRoute?: string | null;
  project?: string | null;
  tags?: string[];
  meta?: Record<string, unknown>;
}

export interface TaakBronOverzichtStatus {
  bron: TaakBronSoort;
  status: TaakBronStatus;
  aantal: number;
  alleenLezen: boolean;
  foutCode?: string | null;
  uitleg?: string | null;
}

export const ALLE_TAAK_BRONNEN: readonly TaakBronSoort[] = [
  'bord',
  'geheugen',
  'notities',
  'crm',
  'afstemming',
  'github',
  'agenda',
  'nahaduvannya',
] as const;

export const TAAK_BRON_MOGELIJKHEDEN: Record<TaakBronSoort, TaakBronMogelijkheid> = {
  bord: {
    bron: 'bord',
    kanLezen: true,
    kanAanmaken: true,
    kanStatusWijzigen: true,
    kanBijwerken: true,
    kanPlannenInAgenda: true,
    vereistSleutelkluis: false,
    alleenLezenVoorwaardelijk: false,
    standaardDienst: 'bord',
  },
  geheugen: {
    bron: 'geheugen',
    kanLezen: true,
    kanAanmaken: true,
    kanStatusWijzigen: true,
    kanBijwerken: true,
    kanPlannenInAgenda: true,
    vereistSleutelkluis: false,
    alleenLezenVoorwaardelijk: false,
    standaardDienst: 'geheugen',
  },
  notities: {
    bron: 'notities',
    kanLezen: true,
    kanAanmaken: true,
    kanStatusWijzigen: true,
    kanBijwerken: true,
    kanPlannenInAgenda: true,
    vereistSleutelkluis: false,
    alleenLezenVoorwaardelijk: false,
    standaardDienst: 'notities',
  },
  crm: {
    bron: 'crm',
    kanLezen: true,
    kanAanmaken: true,
    kanStatusWijzigen: true,
    kanBijwerken: true,
    kanPlannenInAgenda: true,
    vereistSleutelkluis: true,
    alleenLezenVoorwaardelijk: false,
    standaardDienst: 'crm',
  },
  afstemming: {
    bron: 'afstemming',
    kanLezen: true,
    kanAanmaken: true,
    kanStatusWijzigen: true,
    kanBijwerken: true,
    kanPlannenInAgenda: true,
    vereistSleutelkluis: false,
    alleenLezenVoorwaardelijk: false,
    standaardDienst: 'afstemming',
  },
  github: {
    bron: 'github',
    kanLezen: true,
    kanAanmaken: true,
    kanStatusWijzigen: true,
    kanBijwerken: true,
    kanPlannenInAgenda: true,
    vereistSleutelkluis: true,
    alleenLezenVoorwaardelijk: true,
    standaardDienst: 'github',
  },
  agenda: {
    bron: 'agenda',
    kanLezen: true,
    kanAanmaken: true,
    kanStatusWijzigen: true,
    kanBijwerken: true,
    kanPlannenInAgenda: false,
    vereistSleutelkluis: false,
    alleenLezenVoorwaardelijk: true,
    standaardDienst: 'agenda',
  },
  nahaduvannya: {
    bron: 'nahaduvannya',
    kanLezen: true,
    kanAanmaken: true,
    kanStatusWijzigen: true,
    kanBijwerken: true,
    kanPlannenInAgenda: true,
    vereistSleutelkluis: false,
    alleenLezenVoorwaardelijk: false,
    standaardDienst: 'bord',
  },
};

export const BRON_LABELS: Record<TaakBronSoort, TweetaligLabel> = {
  bord: { nl: 'Bord', uk: 'Дошка' },
  geheugen: { nl: 'Geheugen', uk: 'Памʼять' },
  notities: { nl: 'Notities', uk: 'Нотатки' },
  crm: { nl: 'CRM', uk: 'CRM' },
  afstemming: { nl: 'Afstemming', uk: 'Узгодження' },
  github: { nl: 'GitHub', uk: 'GitHub' },
  agenda: { nl: 'Agenda', uk: 'Календар' },
  nahaduvannya: { nl: 'NAHADUVANNYA.md', uk: 'NAHADUVANNYA.md' },
};

export const STATUS_LABELS: Record<TaakStatusNorm, TweetaligLabel> = {
  open: { nl: 'Open', uk: 'Відкрито' },
  bezig: { nl: 'Bezig', uk: 'У роботі' },
  geblokkeerd: { nl: 'Geblokkeerd', uk: 'Заблоковано' },
  afgerond: { nl: 'Afgerond', uk: 'Виконано' },
};

export const PRIORITEIT_LABELS: Record<TaakPrioriteitNorm, TweetaligLabel> = {
  laag: { nl: 'Laag', uk: 'Низький' },
  normaal: { nl: 'Normaal', uk: 'Звичайний' },
  hoog: { nl: 'Hoog', uk: 'Високий' },
  dringend: { nl: 'Dringend', uk: 'Терміновий' },
};

export const BRON_STATUS_LABELS: Record<TaakBronStatus, TweetaligLabel> = {
  ok: { nl: 'Actief', uk: 'Активно' },
  uit: { nl: 'Uitgeschakeld', uk: 'Вимкнено' },
  bevroren: { nl: 'Bevroren', uk: 'Заморожено' },
  sleutelkluis_gesloten: { nl: 'Sleutelkluis gesloten', uk: 'Сейф ключів закритий' },
  fout: { nl: 'Fout', uk: 'Помилка' },
};

export function isTaakBronSoort(waarde: unknown): waarde is TaakBronSoort {
  return typeof waarde === 'string' && (ALLE_TAAK_BRONNEN as readonly string[]).includes(waarde);
}

export function normaliseerTaakStatus(bron: TaakBronSoort, rauw: unknown): TaakStatusNorm {
  const s = String(rauw ?? '').trim().toLowerCase();
  if (!s) return 'open';

  if (
    s === 'done' ||
    s === 'closed' ||
    s === 'afgerond' ||
    s === 'voltooid' ||
    s === 'klaar' ||
    s === 'completed' ||
    s === 'gearchiveerd' ||
    s === 'виконано' ||
    s === 'x' ||
    s === 'true'
  ) {
    return 'afgerond';
  }
  if (
    s === 'blocked' ||
    s === 'geblokkeerd' ||
    s === 'gepauzeerd' ||
    s === 'wacht_op_eigenaar' ||
    s === 'wachtend' ||
    s === 'uitgesteld' ||
    s === 'заблоковано'
  ) {
    return 'geblokkeerd';
  }
  if (
    s === 'doing' ||
    s === 'in_progress' ||
    s === 'in progress' ||
    s === 'bezig' ||
    s === 'actief_werk' ||
    s === 'lopend' ||
    s === 'у роботі' ||
    s === 'в роботі'
  ) {
    return 'bezig';
  }
  if (bron === 'afstemming' && (s === 'besloten' || s === 'akkoord' || s === 'afgewezen')) {
    return 'afgerond';
  }
  if (bron === 'afstemming' && (s === 'in_afstemming' || s === 'openstaand' || s === 'onderzoek')) {
    return 'bezig';
  }
  return 'open';
}

export function denormaliseerStatusVoorBron(bron: TaakBronSoort, status: TaakStatusNorm): string {
  switch (bron) {
    case 'bord':
      if (status === 'afgerond') return 'done';
      if (status === 'geblokkeerd') return 'blocked';
      if (status === 'bezig') return 'doing';
      return 'backlog';
    case 'geheugen':
      if (status === 'afgerond') return 'klaar';
      if (status === 'bezig') return 'bezig';
      if (status === 'geblokkeerd') return 'gepauzeerd';
      return 'open';
    case 'notities':
      return status === 'afgerond' ? 'afgerond' : 'open';
    case 'crm':
      return status === 'afgerond' ? 'done' : 'open';
    case 'afstemming':
      if (status === 'afgerond') return 'afgerond';
      if (status === 'bezig') return 'bezig';
      if (status === 'geblokkeerd') return 'geblokkeerd';
      return 'open';
    case 'github':
      return status === 'afgerond' ? 'closed' : 'open';
    case 'agenda':
      return status === 'afgerond' ? 'afgerond' : 'open';
    case 'nahaduvannya':
      return status === 'afgerond' ? 'afgerond' : status;
  }
}

export function normaliseerTaakPrioriteit(rauw: unknown): TaakPrioriteitNorm {
  if (typeof rauw === 'number') {
    if (rauw >= 4 || rauw === 1) return rauw === 1 ? 'dringend' : 'hoog';
    if (rauw <= 0) return 'laag';
    return 'normaal';
  }
  const s = String(rauw ?? '').trim().toLowerCase();
  if (!s) return 'normaal';
  if (
    s === 'dringend' ||
    s === 'urgent' ||
    s === 'kritiek' ||
    s === 'p0' ||
    s === 'p1' ||
    s.includes('термінов') ||
    s.includes('критич')
  ) {
    return 'dringend';
  }
  if (
    s === 'hoog' ||
    s === 'high' ||
    s === 'p2' ||
    s.includes('висок')
  ) {
    return 'hoog';
  }
  if (
    s === 'laag' ||
    s === 'low' ||
    s === 'p4' ||
    s.includes('низьк')
  ) {
    return 'laag';
  }
  return 'normaal';
}

export function formatteerPrioriteitVoorBron(
  prioriteit: TaakPrioriteitNorm,
  lang: 'uk' | 'nl' = 'uk',
): string {
  return PRIORITEIT_LABELS[prioriteit][lang];
}

// Deterministische 64-bit FNV-1a-achtige pure browser-safe conflict hash
// (voor NAHADUVANNYA.md round-trip gebruikt de server/sync SHA-256).
export function berekenTaakConflictHash(invoer: {
  bron: TaakBronSoort;
  externId: string;
  titel: string;
  status: string;
  prioriteit?: string | null;
  vervalOp?: string | null;
  beschrijving?: string | null;
}): string {
  const canon = [
    invoer.bron,
    invoer.externId.trim(),
    invoer.titel.trim(),
    invoer.status.trim().toLowerCase(),
    (invoer.prioriteit ?? 'normaal').trim().toLowerCase(),
    (invoer.vervalOp ?? '').trim(),
    (invoer.beschrijving ?? '').trim(),
  ].join('\u001f');

  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < canon.length; i += 1) {
    const c = canon.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

const GEHEIM_IN_ID_RE =
  /(?:gh[pousr]_[A-Za-z0-9]{10,}|github_pat_[A-Za-z0-9_]{10,}|sk-(?:proj-|ant-|live-|test-)?[A-Za-z0-9_-]{12,}|(?:sk|rk|pk)_(?:live|test)_[A-Za-z0-9]{12,}|AIza[A-Za-z0-9_-]{16,}|Bearer\s+[A-Za-z0-9._-]+|-----BEGIN\s+[A-Z ]+-----|xox[abprse]-[A-Za-z0-9-]{10,}|glpat-[A-Za-z0-9_-]{10,}|AKIA[0-9A-Z]{16}|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}|AGE-SECRET-KEY-1[0-9A-Z]{20,})/i;
const EMAIL_IN_ID_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const VEILIG_MR_ID_RE = /^[A-Za-z0-9._:@+=~-]{1,240}$/;
const ONVEILIG_MR_ID_RE = /(?:\.\.|%2f|%2e|%5c|\\|\?|#|\s|[\u0000-\u001f\u007f])/i;

function fnv64Hex(tekst: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < tekst.length; i += 1) {
    const c = tekst.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

/**
 * Normaliseert een willekeurige taak-externId deterministisch naar een geldige `mr://` id-segment
 * (`[A-Za-z0-9._:@+=~-]{1,240}`) zonder `/`, `#`, `?`, `..`, geheimen of e-mailadressen.
 */
export function veiligTaakMrId(raw: unknown): string {
  const ruw = String(raw ?? '').trim();
  if (
    ruw &&
    ruw !== '.' &&
    ruw !== '..' &&
    VEILIG_MR_ID_RE.test(ruw) &&
    !ONVEILIG_MR_ID_RE.test(ruw) &&
    !EMAIL_IN_ID_RE.test(ruw) &&
    !GEHEIM_IN_ID_RE.test(ruw)
  ) {
    return ruw;
  }
  const suffix = fnv64Hex(ruw || 'leeg').slice(0, 10);
  if (!ruw || GEHEIM_IN_ID_RE.test(ruw)) {
    return `ref_${suffix}`;
  }
  let schoon = ruw
    .replace(/%2f|%2e|%5c/gi, '_')
    .replace(/@/g, '_at_')
    .replace(/[/\\?#\s]+/g, '_')
    .replace(/[^A-Za-z0-9._:@+=~-]/g, '_')
    .replace(/\.{2,}/g, '.')
    .replace(/^_+|_+$/g, '');
  if (!schoon || schoon === '.' || schoon === '..') {
    schoon = 'item';
  }
  const maxPrefix = 240 - 1 - suffix.length;
  const geknipt = schoon.slice(0, maxPrefix).replace(/\.+$/g, '') || 'item';
  const kandidaat = `${geknipt}_${suffix}`;
  return VEILIG_MR_ID_RE.test(kandidaat) &&
    !ONVEILIG_MR_ID_RE.test(kandidaat) &&
    !EMAIL_IN_ID_RE.test(kandidaat)
    ? kandidaat
    : `ref_${suffix}`;
}
