// Чистий рушій групування дублікатів і виявлення конфліктів сховища (R2).
// Puur (geen node:* imports, geen DOM, geen DB): werkt identiek op de server, in de browser en in eenheidstests.
import { DOEL_INFO, isVaultDoel, type Tekst } from './geheimen';
import type { KluisBewerker } from './geheimen';
import type { VaultMeta } from './kluis-meta';

export const CONFLICT_KINDS = [
  'identical_duplicate',
  'value_conflict',
  'metadata_drift',
  'shadowed_by_env',
  'format_mismatch',
  'status_conflict',
] as const;

export type ConflictKind = typeof CONFLICT_KINDS[number];

export const CONFLICT_KIND_LABELS: Record<
  ConflictKind,
  { titel: Tekst; uitleg: Tekst; ernst: 'fout' | 'waarschuwing' | 'info' }
> = {
  identical_duplicate: {
    titel: ['Ідентичний дублікат', 'Identiek duplicaat'],
    uitleg: [
      'Кілька активних записів мають однакове значення ключа та метадані.',
      'Meerdere actieve records hebben dezelfde sleutelwaarde en metadata.',
    ],
    ernst: 'waarschuwing',
  },
  value_conflict: {
    titel: ['Два активні ключі з різними значеннями', 'Twee actieve sleutels met verschillende waarden'],
    uitleg: [
      'Два або більше активних записи для одного призначення містять різні секрети — сервіс може брати не той ключ.',
      'Twee of meer actieve records voor hetzelfde doel bevatten verschillende geheimen — een dienst kan het verkeerde gebruiken.',
    ],
    ernst: 'fout',
  },
  metadata_drift: {
    titel: ['Розбіжність метаданих при однаковому секреті', 'Afwijkende metadata bij gelijk geheim'],
    uitleg: [
      'Секрет однаковий, але відрізняються назва, відповідальний або строк дії.',
      'Het geheim is gelijk, maar de naam, verantwoordelijke of einddatum verschilt.',
    ],
    ernst: 'waarschuwing',
  },
  shadowed_by_env: {
    titel: ['Перекрито змінною середовища (env)', 'Overschaduwd door omgevingsvariabele (env)'],
    uitleg: [
      'На сервері задано змінну середовища для цього сервісу — вона має пріоритет над записом у сховищі.',
      'Er is een omgevingsvariabele op de server ingesteld — die gaat vóór de waarde in de kluis.',
    ],
    ernst: 'info',
  },
  format_mismatch: {
    titel: ['Формат не відповідає очікуваному', 'Formaat wijkt af van het verwachte'],
    uitleg: [
      'Запис не вдається розшифрувати або його формат не відповідає очікуваному типу (наприклад, невірний PEM або OAuth замість GitHub App).',
      'Het record kan niet worden ontsleuteld of het formaat klopt niet (bijv. ongeldige PEM of OAuth-ID in GitHub App).',
    ],
    ernst: 'fout',
  },
  status_conflict: {
    titel: ['Конфлікт статусів (прострочений або відкликаний поруч з активним)', 'Statusconflict (verlopen of ingetrokken naast actief)'],
    uitleg: [
      'Поруч із активним записом у кластері лишається прострочений, відкликаний або нечитабельний варіант.',
      'Naast een actief record staat nog een verlopen, ingetrokken of onleesbare variant in hetzelfde cluster.',
    ],
    ernst: 'waarschuwing',
  },
};

export type ConflictVariantSource = 'vault' | 'wizard' | 'verbindingen' | 'env' | 'platform';
export type ConflictVariantStatus = 'active' | 'expired' | 'revoked' | 'deprecated' | 'unreadable';

export type ConflictVariant = {
  recordId: string;
  keyName: string;
  purpose: string;
  usedBy: string;
  source: ConflictVariantSource;
  updatedAt: number;
  createdAt: number;
  rotatedAt: number;
  lastEditedBy?: KluisBewerker;
  meta: VaultMeta;
  status: ConflictVariantStatus;
  deprecated: boolean;
  isCanonical: boolean;
  decryptError?: boolean;
  formatError?: string;
  fingerprintShort: string;
  parsedIdentity?: string;
};

export type ConflictStatus = 'open' | 'resolved' | 'deprecated';

export type ConflictResolutionAction =
  | 'mark_deprecated'
  | 'merge_meta'
  | 'promote_canonical'
  | 'delete_deprecated';

export type ExistingConflictResolution = {
  clusterKey: string;
  canonicalRecordId: string | null;
  deprecatedRecordIds: string[];
  status: ConflictStatus;
  resolutionAction?: string | null;
  backupPath?: string | null;
  resolvedBy?: string | null;
  detectedAt?: number;
  resolvedAt?: number | null;
};

export type ConflictCluster = {
  clusterKey: string;
  purpose: string;
  label: Tekst;
  variants: ConflictVariant[];
  conflictKind: ConflictKind | null;
  hasConflict: boolean;
  status: ConflictStatus;
  canonicalRecordId: string | null;
  deprecatedRecordIds: string[];
  envShadowed: boolean;
  detectedAt: number;
  resolvedAt: number | null;
  resolutionAction?: string | null;
  backupPath?: string | null;
  resolvedBy?: string | null;
};

export type ConflictSummary = {
  totalClusters: number;
  openConflicts: number;
  deprecatedCount: number;
};

export type ConflictCompareVariant = ConflictVariant & {
  revealedValue?: string;
};

export type ConflictCompareResponse = {
  ok: true;
  clusterKey: string;
  conflictKind: ConflictKind | null;
  status: ConflictStatus;
  valueMatches: boolean;
  plaintextReturned: boolean;
  variants: ConflictCompareVariant[];
};

export type ConflictResolveRequest = {
  clusterKey: string;
  actie: ConflictResolutionAction;
  canonicalRecordId: string;
  targetRecordIds: string[];
  mergedMeta?: Partial<VaultMeta>;
  mergedUsedBy?: string;
  reason?: string;
  confirmation?: string;
};

const ALIAS_NAAR_DOEL: Record<string, string> = {
  'github-app': 'github-app',
  'github-app-sleutel': 'github-app',
  'github_app': 'github-app',
  'github-oauth': 'github-oauth',
  'github-oauth-app': 'github-oauth',
  'github_oauth': 'github-oauth',
  github: 'github',
  'github-pat': 'github',
  'github-uitrol': 'github-uitrol',
  google: 'google',
  'google-oauth': 'google',
  'google-oauth-client': 'google',
  google_oauth_client_id: 'google',
  google_oauth_client_secret: 'google',
  microsoft: 'microsoft',
  'microsoft-oauth': 'microsoft',
  microsoft_graph_client_id: 'microsoft',
  microsoft_graph_client_secret: 'microsoft',
  telegram: 'telegram',
  'telegram-bot-token': 'telegram',
  telegram_bot_token: 'telegram',
  anthropic: 'anthropic',
  'anthropic-api-key': 'anthropic',
  anthropic_api_key: 'anthropic',
  openai: 'openai',
  'openai-api-key': 'openai',
  openai_api_key: 'openai',
  gemini: 'gemini',
  'gemini-api-key': 'gemini',
  gemini_api_key: 'gemini',
  grok: 'grok',
  'grok-api-key': 'grok',
  autoclaw: 'autoclaw',
  'autoclaw-api-key': 'autoclaw',
  'home-assistant': 'home-assistant',
  'home-assistant-token': 'home-assistant',
  home_assistant_token: 'home-assistant',
  cloudflare: 'cloudflare',
  'cloudflare-api-token': 'cloudflare',
  stripe: 'stripe',
  'stripe-beperkt': 'stripe',
  'stripe-api-key': 'stripe',
  stripe_api_key: 'stripe',
  smtp: 'smtp',
  'smtp-wachtwoord': 'smtp',
  database: 'database',
  'database-secret': 'database',
  ssh: 'ssh',
  'ssh-sleutel': 'ssh',
  webhook: 'webhook',
  'webhook-signing-secret': 'webhook',
};

const normSlug = (v: unknown): string =>
  String(v ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '');

/**
 * Виділяє структурну підроль у межах одного призначення (R25):
 * окремі поля OAuth/Entra (`client-id`, `tenant`, `aanmeld-*-client-secret`) або окремі підсистеми Telegram
 * (`peper`, `webhook-geheim`, `aanmeld-bot`, `uitrol-bot`) не є дублікатами одного й того самого ключа.
 */
function subRolUitSleutel(doel: string, rawKey: string, rawUsedBy: string): string {
  if (!rawKey && !rawUsedBy) return '';
  if (/(?:^|[-_.])client[-_.]id$/.test(rawKey)) return ':client-id';
  if (/(?:^|[-_.])tenant(?:[-_.]id)?$/.test(rawKey)) return ':tenant';
  if (/(?:^|[-_.])client[-_.]secret$/.test(rawKey) && (rawKey.startsWith('aanmeld-') || rawUsedBy.startsWith('aanmeld-'))) {
    return ':aanmeld-client-secret';
  }
  if (doel === 'telegram') {
    if (/(?:^|[-_.])peper$/.test(rawKey)) return ':peper';
    if (/(?:^|[-_.])webhook(?:[-_.](?:geheim|secret))?$/.test(rawKey)) return ':webhook-geheim';
    if (rawKey.includes('aanmeld') || rawUsedBy.includes('aanmeld')) return ':aanmeld-bot';
    if (rawKey.includes('uitrol') || rawUsedBy.includes('uitrol')) return ':uitrol-bot';
  }
  return '';
}

/**
 * Повертає канонічний ключ кластера для групування дублікатів (наприклад, `github-app` + `github-app-sleutel` -> `purpose:github-app`).
 */
export function normaliseerClusterSleutel(input: {
  purpose?: string;
  keyName?: string;
  usedBy?: string;
}): string {
  const rawPurpose = normSlug(input.purpose);
  const rawKey = normSlug(input.keyName);
  const rawKeyUnderscore = String(input.keyName ?? '').trim().toLowerCase();
  const rawUsedBy = normSlug(input.usedBy);

  if (rawPurpose && rawPurpose !== 'other') {
    const mapped = ALIAS_NAAR_DOEL[rawPurpose] || rawPurpose;
    return `purpose:${mapped}${subRolUitSleutel(mapped, rawKey, rawUsedBy)}`;
  }

  for (const cand of [rawKeyUnderscore, rawKey, rawUsedBy]) {
    if (cand && ALIAS_NAAR_DOEL[cand]) {
      const mapped = ALIAS_NAAR_DOEL[cand];
      return `purpose:${mapped}${subRolUitSleutel(mapped, rawKey, rawUsedBy)}`;
    }
  }

  if (rawKey) return `name:${rawKey}`;
  if (rawUsedBy && rawUsedBy !== 'other') return `purpose:${rawUsedBy}`;
  return 'name:onbekend';
}

function clusterPurpose(clusterKey: string, variants: readonly ConflictVariant[]): string {
  if (clusterKey.startsWith('purpose:')) return clusterKey.slice('purpose:'.length).split(':')[0] || 'other';
  const nietOther = variants.find((v) => v.purpose && v.purpose !== 'other');
  return nietOther?.purpose || 'other';
}

function clusterLabel(clusterKey: string, purpose: string, variants: readonly ConflictVariant[]): Tekst {
  if (isVaultDoel(purpose) && DOEL_INFO[purpose]) {
    return DOEL_INFO[purpose].naam;
  }
  const eerste = variants[0]?.keyName || clusterKey.replace(/^(?:purpose|name):/, '');
  return [eerste, eerste];
}

function metaSignature(meta: VaultMeta): string {
  return JSON.stringify([
    meta.geldigVan || '',
    meta.geldigTot || '',
    meta.soort || '',
    meta.van || '',
    meta.verantwoordelijke || '',
    meta.notitie || '',
  ]);
}

function detectConflictKind(variants: readonly ConflictVariant[]): ConflictKind | null {
  const actieveNietDeprecated = variants.filter(
    (v) => !v.deprecated && v.status !== 'deprecated',
  );
  const vaultVariants = actieveNietDeprecated.filter(
    (v) => v.source !== 'env' && v.source !== 'platform',
  );
  const envVariants = actieveNietDeprecated.filter(
    (v) => v.source === 'env' || v.source === 'platform',
  );

  // 1. format_mismatch: decryptError, formatError, of status unreadable op een niet-verouderde kluisvariant.
  if (
    vaultVariants.some(
      (v) => v.decryptError === true || Boolean(v.formatError) || v.status === 'unreadable',
    )
  ) {
    return 'format_mismatch';
  }

  // 2. status_conflict: een niet-actieve (verlopen/ingetrokken/unreadable) variant naast een actieve kluisvariant.
  const heeftActief = vaultVariants.some((v) => v.status === 'active');
  const heeftNietActief = vaultVariants.some(
    (v) => v.status === 'expired' || v.status === 'revoked' || v.status === 'unreadable',
  );
  if (heeftActief && heeftNietActief) {
    return 'status_conflict';
  }

  // 3. value_conflict: >= 2 niet-verouderde kluisvarianten met verschillende fingerprints.
  if (vaultVariants.length >= 2) {
    const fingerprints = new Set(
      vaultVariants.map((v) => v.fingerprintShort).filter((fp) => fp !== ''),
    );
    if (fingerprints.size >= 2) {
      return 'value_conflict';
    }

    // 4. metadata_drift: zelfde fingerprint, maar andere keyName of andere metadata.
    const metaSigs = new Set(vaultVariants.map((v) => metaSignature(v.meta)));
    const keyNames = new Set(vaultVariants.map((v) => v.keyName));
    if (fingerprints.size === 1 && (metaSigs.size > 1 || keyNames.size > 1)) {
      return 'metadata_drift';
    }

    // 5. identical_duplicate: >= 2 niet-verouderde kluisvarianten met gelijke waarde & metadata.
    return 'identical_duplicate';
  }

  // 6. shadowed_by_env: kluisvariant wordt overschaduwd door een ingestelde env/platform-variabele.
  if (vaultVariants.length >= 1 && envVariants.some((e) => e.status === 'active')) {
    return 'shadowed_by_env';
  }

  return null;
}

export function classificeerCluster(
  clusterKey: string,
  variantsIn: readonly ConflictVariant[],
  existingResolution?: ExistingConflictResolution | null,
  nu = Date.now(),
): ConflictCluster {
  const purpose = clusterPurpose(clusterKey, variantsIn);
  const label = clusterLabel(clusterKey, purpose, variantsIn);

  const canonicalIdFromRes = existingResolution?.canonicalRecordId ?? null;
  const deprecatedSet = new Set(existingResolution?.deprecatedRecordIds ?? []);
  for (const v of variantsIn) {
    if (v.deprecated || v.status === 'deprecated') deprecatedSet.add(v.recordId);
  }

  // Verrijk isCanonical en deprecated consistent met bestaande resolutie en recordvlaggen.
  const variants: ConflictVariant[] = variantsIn
    .map((v) => {
      const isDep = v.deprecated || v.status === 'deprecated';
      const isCan = Boolean(
        !isDep &&
          ((canonicalIdFromRes && v.recordId === canonicalIdFromRes) ||
            (!canonicalIdFromRes && v.isCanonical)),
      );
      return {
        ...v,
        deprecated: isDep,
        isCanonical: isCan,
      };
    })
    .sort((a, b) => {
      if (a.isCanonical !== b.isCanonical) return a.isCanonical ? -1 : 1;
      if (a.deprecated !== b.deprecated) return a.deprecated ? 1 : -1;
      return b.updatedAt - a.updatedAt;
    });

  const envShadowed = variants.some(
    (v) => (v.source === 'env' || v.source === 'platform') && v.status === 'active',
  );
  const conflictKind = detectConflictKind(variants);

  // Heropenen als een eerder opgelost cluster opnieuw een duplicaat/conflict of onbekende actieve variant krijgt.
  let status: ConflictStatus = 'open';
  let resolvedAt: number | null = existingResolution?.resolvedAt ?? null;
  const bekendeIds = new Set<string>([
    ...(canonicalIdFromRes ? [canonicalIdFromRes] : []),
    ...deprecatedSet,
  ]);
  const actieveNietDeprecated = variants.filter(
    (v) => !v.deprecated && v.source !== 'env' && v.source !== 'platform',
  );
  const heeftNieuweOnbekendeVariant = Boolean(
    existingResolution &&
      existingResolution.status === 'resolved' &&
      actieveNietDeprecated.some((v) => !bekendeIds.has(v.recordId)),
  );

  if (conflictKind && conflictKind !== 'shadowed_by_env') {
    status = 'open';
    resolvedAt = null;
  } else if (heeftNieuweOnbekendeVariant) {
    status = 'open';
    resolvedAt = null;
  } else if (existingResolution?.status === 'resolved' && canonicalIdFromRes) {
    const canBestaat = variants.some((v) => v.recordId === canonicalIdFromRes && !v.deprecated);
    if (canBestaat) {
      status = 'resolved';
    } else {
      status = 'open';
      resolvedAt = null;
    }
  } else if (existingResolution?.status === 'deprecated') {
    status = conflictKind ? 'open' : 'deprecated';
    if (status === 'open') resolvedAt = null;
  } else if (!conflictKind && variants.length <= 1 && variants[0]?.deprecated) {
    status = 'deprecated';
  }
  if (status === 'open') resolvedAt = null;

  return {
    clusterKey,
    purpose,
    label,
    variants,
    conflictKind,
    hasConflict: conflictKind !== null,
    status,
    canonicalRecordId:
      variants.find((v) => v.isCanonical && !v.deprecated)?.recordId ?? canonicalIdFromRes,
    deprecatedRecordIds: [...deprecatedSet],
    envShadowed,
    detectedAt: existingResolution?.detectedAt ?? nu,
    resolvedAt,
    resolutionAction: existingResolution?.resolutionAction ?? null,
    backupPath: existingResolution?.backupPath ?? null,
    resolvedBy: existingResolution?.resolvedBy ?? null,
  };
}

export function clusterKluisVariants(
  variants: readonly ConflictVariant[],
  existingResolutions: ReadonlyMap<string, ExistingConflictResolution> | Readonly<Record<string, ExistingConflictResolution>> = {},
  options: { includeSingletons?: boolean; nu?: number } = {},
): { clusters: ConflictCluster[]; summary: ConflictSummary } {
  const groepen = new Map<string, ConflictVariant[]>();
  for (const v of variants) {
    const sleutel = normaliseerClusterSleutel({
      purpose: v.purpose,
      keyName: v.keyName,
      usedBy: v.usedBy,
    });
    const lijst = groepen.get(sleutel) ?? [];
    lijst.push(v);
    groepen.set(sleutel, lijst);
  }

  const resKaart =
    existingResolutions instanceof Map
      ? existingResolutions
      : new Map(Object.entries(existingResolutions));

  const clusters: ConflictCluster[] = [];
  for (const [sleutel, lijst] of groepen.entries()) {
    const res = resKaart.get(sleutel) ?? null;
    const cluster = classificeerCluster(sleutel, lijst, res, options.nu);
    if (
      options.includeSingletons ||
      lijst.length > 1 ||
      cluster.hasConflict ||
      res !== null
    ) {
      clusters.push(cluster);
    }
  }

  clusters.sort((a, b) => {
    if (a.hasConflict !== b.hasConflict) return a.hasConflict ? -1 : 1;
    if (a.status !== b.status) return a.status === 'open' ? -1 : 1;
    return a.clusterKey.localeCompare(b.clusterKey);
  });

  const openConflicts = clusters.filter((c) => c.hasConflict && c.status === 'open').length;
  const deprecatedCount = variants.filter((v) => v.deprecated || v.status === 'deprecated').length;
  return {
    clusters,
    summary: {
      totalClusters: clusters.length,
      openConflicts,
      deprecatedCount,
    },
  };
}
