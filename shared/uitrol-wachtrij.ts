// UPD-010: розумна кумулятивна черга оновлень та гнучкі права агентів.
// Чистий спільний модуль для сервера і клієнта (без доступу до БД чи DOM).

export type ToegangNiveau = 'uploaden' | 'installeren';
export type LimietModus = 'periode' | 'eenmalig' | 'aantal' | 'bevestiging_per_keer';

export type GrantRechten = {
  toegangNiveau: ToegangNiveau;
  limietModus: LimietModus;
  maxAantal: number | null;
  gebruiktAantal: number;
  bevestigingPerKeer: boolean;
};

export const TOEGANG_NIVEAUS: readonly ToegangNiveau[] = ['uploaden', 'installeren'];
export const LIMIET_MODI: readonly LimietModus[] = ['periode', 'eenmalig', 'aantal', 'bevestiging_per_keer'];

export const STANDAARD_GRANT_RECHTEN: GrantRechten = Object.freeze({
  toegangNiveau: 'uploaden',
  limietModus: 'periode',
  maxAantal: null,
  gebruiktAantal: 0,
  bevestigingPerKeer: false,
});

export function normaliseerGrantRechten(invoer: {
  toegangNiveau?: unknown;
  limietModus?: unknown;
  maxAantal?: unknown;
  gebruiktAantal?: unknown;
  bevestigingPerKeer?: unknown;
}): { ok: true; waarde: GrantRechten } | { ok: false; code: string } {
  const niveauRaw = invoer.toegangNiveau === undefined ? 'uploaden' : String(invoer.toegangNiveau);
  if (!TOEGANG_NIVEAUS.includes(niveauRaw as ToegangNiveau)) {
    return { ok: false, code: 'TOEGANG_NIVEAU_ONGELDIG' };
  }
  const toegangNiveau = niveauRaw as ToegangNiveau;

  const modusRaw = invoer.limietModus === undefined ? 'periode' : String(invoer.limietModus);
  if (!LIMIET_MODI.includes(modusRaw as LimietModus)) {
    return { ok: false, code: 'LIMIET_MODUS_ONGELDIG' };
  }
  const limietModus = modusRaw as LimietModus;

  const gebruiktRaw = invoer.gebruiktAantal === undefined ? 0 : Number(invoer.gebruiktAantal);
  const gebruiktAantal = Number.isInteger(gebruiktRaw) && gebruiktRaw >= 0 ? gebruiktRaw : 0;

  let maxAantal: number | null = null;
  if (limietModus === 'eenmalig') {
    maxAantal = 1;
  } else if (limietModus === 'aantal') {
    const n = Number(invoer.maxAantal);
    if (!Number.isInteger(n) || n < 1 || n > 1000) {
      return { ok: false, code: 'MAX_AANTAL_ONGELDIG' };
    }
    maxAantal = n;
  } else if (invoer.maxAantal !== undefined && invoer.maxAantal !== null && invoer.maxAantal !== '') {
    const n = Number(invoer.maxAantal);
    if (!Number.isInteger(n) || n < 1 || n > 1000) {
      return { ok: false, code: 'MAX_AANTAL_ONGELDIG' };
    }
    maxAantal = n;
  }

  const bevestigingPerKeer =
    limietModus === 'bevestiging_per_keer'
      ? true
      : invoer.bevestigingPerKeer === true;

  return {
    ok: true,
    waarde: {
      toegangNiveau,
      limietModus,
      maxAantal,
      gebruiktAantal,
      bevestigingPerKeer,
    },
  };
}

export function isGrantUitgeput(g: {
  limietModus?: LimietModus;
  maxAantal?: number | null;
  gebruiktAantal?: number;
}): boolean {
  const max = g.limietModus === 'eenmalig' ? 1 : (g.maxAantal ?? null);
  if (max === null) return false;
  return (g.gebruiktAantal ?? 0) >= max;
}

export function resterendAantal(g: {
  limietModus?: LimietModus;
  maxAantal?: number | null;
  gebruiktAantal?: number;
}): number | null {
  const max = g.limietModus === 'eenmalig' ? 1 : (g.maxAantal ?? null);
  if (max === null) return null;
  return Math.max(0, max - (g.gebruiktAantal ?? 0));
}

export function rechtenSamenvatting(
  lang: 'uk' | 'nl',
  g: {
    toegangNiveau?: ToegangNiveau;
    limietModus?: LimietModus;
    maxAantal?: number | null;
    gebruiktAantal?: number;
    bevestigingPerKeer?: boolean;
  },
): { niveau: string; beperking: string } {
  const t = (uk: string, nl: string) => (lang === 'uk' ? uk : nl);
  const niveau =
    g.toegangNiveau === 'installeren'
      ? t('Завантаження + встановлення', 'Uploaden + installeren')
      : t('Лише завантаження в чергу', 'Alleen uploaden naar wachtrij');

  const modus = g.limietModus || 'periode';
  const gebruikt = g.gebruiktAantal ?? 0;
  const max = modus === 'eenmalig' ? 1 : (g.maxAantal ?? null);

  let beperking = t('За терміном дії', 'Voor gekozen periode');
  if (modus === 'eenmalig') {
    beperking = gebruikt >= 1
      ? t('Одноразово (використано)', 'Eenmalig (verbruikt)')
      : t('Один раз (0/1)', 'Eenmalig (0/1)');
  } else if (modus === 'aantal' && max !== null) {
    beperking = t(
      `Ліміт: ${gebruikt} з ${max}`,
      `Limiet: ${gebruikt} van ${max}`,
    );
  } else if (modus === 'bevestiging_per_keer' || g.bevestigingPerKeer) {
    beperking = t('Підтвердження щоразу', 'Bevestiging per keer');
  }
  return { niveau, beperking };
}

export type WachtrijVoorstelBasis = {
  id: string;
  versie: string;
  status: string;
  aangemaaktOp?: string;
  voorbereider?: string;
};

export type CumulatiefWachtrijItem<T extends WachtrijVoorstelBasis> = {
  voorstel: T;
  /** Номер у черзі від найновішого (1) до найстарішого (N). */
  rang: number;
  /** Чи це найновіша версія в черзі, яка покриває всі попередні. */
  isLaatste: boolean;
  /** Старіші версії в черзі, які будуть включені та закриті як поглинуті після встановлення цієї версії. */
  omvatVersies: string[];
  /** Ідентифікатори старіших очікуючих пропозицій у черзі. */
  omvatIds: string[];
};

/**
 * Будує впорядковану кумулятивну чергу очікуючих оновлень (від найновішого до найстарішого).
 * Кожне наступне оновлення включає всі попередні очікуючі оновлення з меншим номером версії.
 */
export function bouwCumulatieveWachtrij<T extends WachtrijVoorstelBasis>(
  voorstellen: T[],
  verbergId = '',
): CumulatiefWachtrijItem<T>[] {
  const wachtend = voorstellen
    .filter((v) => v.status === 'wacht-op-goedkeuring' && v.id !== verbergId)
    .slice()
    .sort((a, b) => b.versie.localeCompare(a.versie));

  return wachtend.map((v, index) => {
    const oudere = wachtend.filter((x) => x.id !== v.id && x.versie.localeCompare(v.versie) < 0);
    return {
      voorstel: v,
      rang: index + 1,
      isLaatste: index === 0,
      omvatVersies: oudere.map((x) => x.versie),
      omvatIds: oudere.map((x) => x.id),
    };
  });
}

/**
 * Визначає очікуючі пропозиції, які автоматично поглинаються після успішного встановлення обраної версії.
 */
export function bepaalIngehaaldeVoorstellen<T extends WachtrijVoorstelBasis>(
  voorstellen: T[],
  geinstalleerdeVersie: string,
): T[] {
  if (!geinstalleerdeVersie) return [];
  return voorstellen
    .filter((v) => v.status === 'wacht-op-goedkeuring' && v.versie.localeCompare(geinstalleerdeVersie) < 0)
    .sort((a, b) => a.versie.localeCompare(b.versie));
}

// ------------------------------------------------------------------------------------------------
// UITROL-009: Серверна черга розгортань, режими виконання, пріоритети, блокування та метрики ланцюжка
// ------------------------------------------------------------------------------------------------

export type WachtrijModus = 'slim' | 'sequentieel' | 'parallel';
export type UiWachtrijModusAlias = 'smart' | 'strict' | 'parallel';

export const WACHTRIJ_MODI: readonly WachtrijModus[] = ['slim', 'sequentieel', 'parallel'] as const;

export const WACHTRIJ_UI_ALIAS: Readonly<Record<WachtrijModus, UiWachtrijModusAlias>> = {
  slim: 'smart',
  sequentieel: 'strict',
  parallel: 'parallel',
};

export function normaliseerWachtrijModus(waarde: unknown): WachtrijModus | null {
  const s = String(waarde ?? '').trim().toLowerCase();
  if (s === 'slim' || s === 'smart') return 'slim';
  if (s === 'sequentieel' || s === 'strict' || s === 'seq') return 'sequentieel';
  if (s === 'parallel') return 'parallel';
  return null;
}

export function naarUiWachtrijModus(modus: WachtrijModus): UiWachtrijModusAlias {
  return WACHTRIJ_UI_ALIAS[modus];
}

export type KetenStageId =
  | 'selected'
  | 'preflight'
  | 'transfer'
  | 'verify'
  | 'approval'
  | 'build'
  | 'database'
  | 'activate';

export const KETEN_STAGES: readonly KetenStageId[] = [
  'selected',
  'preflight',
  'transfer',
  'verify',
  'approval',
  'build',
  'database',
  'activate',
] as const;

export type KetenDurenMs = Record<KetenStageId, number | null>;

export function leegKetenDurenMs(): KetenDurenMs {
  return {
    selected: null,
    preflight: null,
    transfer: null,
    verify: null,
    approval: null,
    build: null,
    database: null,
    activate: null,
  };
}

export function normaliseerKetenDurenMs(raw: unknown): KetenDurenMs {
  const basis = leegKetenDurenMs();
  if (!raw || typeof raw !== 'object') return basis;
  const obj = raw as Record<string, unknown>;
  for (const k of KETEN_STAGES) {
    const v = obj[k];
    if (typeof v === 'number' && Number.isFinite(v) && v >= 0) {
      basis[k] = Math.round(v);
    }
  }
  return basis;
}

export function extraheerGitMetadata(invoer: {
  pakketMeta?: unknown;
  manifest?: unknown;
  voorbereider?: unknown;
  wijzigingen?: unknown;
  context?: unknown;
  targetCommitish?: unknown;
}): { gitBranch: string | null; taakId: string | null } {
  const pm = invoer.pakketMeta && typeof invoer.pakketMeta === 'object'
    ? (invoer.pakketMeta as Record<string, unknown>)
    : null;
  const m = (invoer.manifest && typeof invoer.manifest === 'object'
    ? invoer.manifest
    : pm?.manifest && typeof pm.manifest === 'object'
      ? pm.manifest
      : null) as Record<string, any> | null;

  const schoonTak = (raw: unknown): string | null => {
    if (typeof raw !== 'string') return null;
    const t = raw.trim().replace(/^refs\/heads\//i, '').slice(0, 120);
    if (!t || /^[0-9a-f]{40}$/i.test(t) || /^v?\d{8}-\d{6}$/i.test(t)) return null;
    return t;
  };
  const schoonTaak = (raw: unknown): string | null => {
    if (typeof raw !== 'string') return null;
    const t = raw.trim().slice(0, 80);
    return t || null;
  };

  let gitBranch: string | null = schoonTak(pm?.gitBranch) || schoonTak(pm?.tak);
  if (!gitBranch && Array.isArray(m?.verwijzingen)) {
    const takRef = m.verwijzingen.find((v: any) => v?.soort === 'tak' && (v?.id || v?.tak));
    const eersteTak = m.verwijzingen.find((v: any) => typeof v?.tak === 'string' && v.tak.trim());
    gitBranch = schoonTak(takRef?.id ?? takRef?.tak ?? eersteTak?.tak);
  }
  if (!gitBranch && Array.isArray(m?.bijdragen)) {
    const bijdrageTak = m.bijdragen.find((b: any) => typeof b?.tak === 'string' && b.tak.trim());
    gitBranch = schoonTak(bijdrageTak?.tak);
  }
  if (!gitBranch && typeof m?.herkomst === 'string') {
    const h = m.herkomst.trim();
    const repoMatch = /[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+@([A-Za-z0-9._/-]+)/.exec(h);
    const labelMatch = /(?:branch|tak|гілка)\s*[:=]\s*([A-Za-z0-9._/-]+)/i.exec(h);
    gitBranch = schoonTak(repoMatch?.[1] || labelMatch?.[1]);
  }
  if (!gitBranch) {
    gitBranch = schoonTak(invoer.targetCommitish);
  }
  if (!gitBranch && Array.isArray(invoer.context)) {
    for (const r of invoer.context) {
      const mCtx = /(?:branch|tak|гілка)\s*[:=]\s*([A-Za-z0-9._/-]+)/i.exec(String(r || ''));
      if (mCtx?.[1]) {
        gitBranch = schoonTak(mCtx[1]);
        if (gitBranch) break;
      }
    }
  }
  if (!gitBranch && typeof invoer.voorbereider === 'string') {
    const vb = invoer.voorbereider.trim();
    const repoMatch = /[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+@([A-Za-z0-9._/-]+)/.exec(vb);
    const labelMatch = /(?:branch|tak|гілка)\s*[:=]\s*([A-Za-z0-9._/-]+)/i.exec(vb);
    gitBranch = schoonTak(repoMatch?.[1] || labelMatch?.[1]);
  }
  if (!gitBranch && typeof invoer.wijzigingen === 'string') {
    const mWijz = /(?:^|[\s(;,])(?:branch|tak|гілка)\s*[:=]\s*([A-Za-z0-9._/-]+)/im.exec(invoer.wijzigingen);
    if (mWijz?.[1]) gitBranch = schoonTak(mWijz[1]);
  }

  let taakId: string | null = schoonTaak(pm?.taakId) || schoonTaak(m?.taakId);
  if (!taakId && Array.isArray(m?.bijdragen)) {
    const eerste = m.bijdragen.find((b: any) => typeof b?.taakId === 'string' && b.taakId.trim());
    taakId = schoonTaak(eerste?.taakId);
  }
  if (!taakId && Array.isArray(m?.verwijzingen)) {
    const taakRef = m.verwijzingen.find((v: any) => v?.soort === 'taak' && v?.id);
    if (taakRef?.id) {
      taakId = schoonTaak(String(taakRef.id));
    } else {
      const metTaken = m.verwijzingen.find((v: any) => Array.isArray(v?.taken) && v.taken.length > 0);
      if (metTaken?.taken?.[0]) taakId = schoonTaak(String(metTaken.taken[0]));
    }
  }
  if (!taakId) {
    const bronnen: string[] = [
      typeof m?.beschrijving?.uk?.titel === 'string' ? m.beschrijving.uk.titel : '',
      typeof m?.beschrijving?.nl?.titel === 'string' ? m.beschrijving.nl.titel : '',
      typeof m?.beschrijving?.uk?.samenvatting === 'string' ? m.beschrijving.uk.samenvatting : '',
      typeof m?.beschrijving?.nl?.samenvatting === 'string' ? m.beschrijving.nl.samenvatting : '',
      typeof m?.herkomst === 'string' ? m.herkomst : '',
      typeof invoer.wijzigingen === 'string' ? invoer.wijzigingen : '',
      typeof invoer.voorbereider === 'string' ? invoer.voorbereider : '',
      ...(Array.isArray(invoer.context) ? invoer.context.map((x) => String(x || '')) : []),
    ];
    for (const s of bronnen) {
      const match = /\b([A-Z][A-Z0-9]{1,9}-\d{3,5})\b/.exec(s);
      if (match?.[1]) {
        taakId = match[1];
        break;
      }
    }
  }

  return { gitBranch: gitBranch || null, taakId: taakId || null };
}

export type WachtrijItemInstelling = {
  sleutel: string;
  voorstelId?: string;
  versie?: string;
  prioriteit: number;
  volgorde: number | null;
  buitenWachtrij: boolean;
  geblokkeerd: boolean;
  blokReden: string;
  faseLimiet: number | null;
  bijgewerktOp: string;
};

export type WachtrijInstellingen = {
  modus: WachtrijModus;
  uiModus: UiWachtrijModusAlias;
  maxGelijktijdig: number;
  items: Record<string, WachtrijItemInstelling>;
  bijgewerktOp: string;
  bijgewerktDoor: string;
};

export const STANDAARD_WACHTRIJ_INSTELLINGEN: WachtrijInstellingen = {
  modus: 'slim',
  uiModus: 'smart',
  maxGelijktijdig: 1,
  items: {},
  bijgewerktOp: '',
  bijgewerktDoor: '',
};

export type WachtrijStandItem = {
  sleutel: string;
  soort: 'run' | 'voorstel';
  id: string;
  versie: string;
  status: string;
  aangemaaktOp: string;
  voorbereider: string;
  bytes: number;
  wachtSec: number;
  rang: number;
  isLaatste: boolean;
  omvatVersies: string[];
  prioriteit: number;
  volgorde: number | null;
  buitenWachtrij: boolean;
  geblokkeerd: boolean;
  blokReden: string;
  faseLimiet: number | null;
  gitBranch: string | null;
  taakId: string | null;
};

export type WachtrijMetrieken = {
  actieveRuns: number;
  goedgekeurdWachtend: number;
  wachtOpGoedkeuring: number;
  lopendeUploads: number;
  geblokkeerdeItems: number;
  buitenWachtrijItems: number;
  totaalInWachtrij: number;
  gemiddeldeWachttijdSec: number | null;
  gemiddeldeInstallatieDuurMs: number | null;
  wachtendeBytes: number;
  actieveUploadBytes: number;
  cumulatieveDekking: {
    nieuwsteVersie: string | null;
    aantalInWachtrij: number;
    ingehaaldeAantal: number;
  };
};

export type WachtrijStandAntwoord = {
  ok: true;
  modus: WachtrijModus;
  uiModus: UiWachtrijModusAlias;
  maxGelijktijdig: number;
  instellingen: WachtrijInstellingen;
  items: WachtrijStandItem[];
  cumulatief: CumulatiefWachtrijItem<WachtrijVoorstelBasis>[];
  metrieken: WachtrijMetrieken;
};

export function sorteerWachtrijItems<
  T extends {
    geblokkeerd: boolean;
    buitenWachtrij: boolean;
    volgorde: number | null;
    prioriteit: number;
    versie: string;
    aangemaaktOp: string;
  },
>(items: readonly T[]): T[] {
  return items.slice().sort((a, b) => {
    if (a.geblokkeerd !== b.geblokkeerd) return a.geblokkeerd ? 1 : -1;
    if (a.buitenWachtrij !== b.buitenWachtrij) return a.buitenWachtrij ? -1 : 1;
    const va = a.volgorde ?? Number.MAX_SAFE_INTEGER;
    const vb = b.volgorde ?? Number.MAX_SAFE_INTEGER;
    if (va !== vb) return va - vb;
    if (a.prioriteit !== b.prioriteit) return b.prioriteit - a.prioriteit;
    const cmp = b.versie.localeCompare(a.versie);
    if (cmp !== 0) return cmp;
    return String(a.aangemaaktOp || '').localeCompare(String(b.aangemaaktOp || ''));
  });
}
