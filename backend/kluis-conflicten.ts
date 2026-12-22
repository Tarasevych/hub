import { createHmac, createPrivateKey } from 'node:crypto';
import { db, isOwnerEmail, secrets } from '../server/platform';
import { getPool } from '../server/platform/pg';
import { heeftApiRecht } from './api-recht';
import {
  OWNER_VAULT_TABLE,
  apiPlatformVaultItems,
  decryptValue,
  gevoelig,
  kiesKanoniekeKluisRij,
  requestHost,
  resolveVaultSecret,
  revealHostAllowed,
  vaultKey,
  type OwnerVaultRecord,
} from './api-platform-kluis';
import { maakKluisReservekopie, type ReservekopieRecordInvoer } from './kluis-reservekopie';
import { kluisCacheWissen } from './integraties-kluis';
import { meld } from './melder';
import {
  GITHUB_APP_EC_PEM_RE,
  extraheerEnValideerRsaPem,
  isGithubOauthClientId,
  leesAppSleutel,
  leesOauthApp,
} from '../shared/github-koppeling';
import { leesGoogleKluis } from '../shared/integraties-stappenplan';
import { leegMeta, metaUitRecord, normaliseerVaultMeta, vaultStaat, type VaultMeta } from '../shared/kluis-meta';
import {
  CONFLICT_KINDS,
  classificeerCluster,
  clusterKluisVariants,
  normaliseerClusterSleutel,
  type ConflictCompareResponse,
  type ConflictCompareVariant,
  type ConflictResolutionAction,
  type ConflictStatus,
  type ConflictSummary,
  type ConflictVariant,
  type ConflictVariantStatus,
  type ExistingConflictResolution,
} from '../shared/kluis-conflicten';

export { kiesKanoniekeKluisRij };
const GELDIGE_CONFLICT_SOORTEN = new Set<string>(CONFLICT_KINDS);

type SessionOk = {
  user: { id: string; email: string; name?: string; role: string; status: string; entitlements?: unknown };
  service: string;
};
type SessionResult = { errorCode: string } | SessionOk;

const TOEGESTANE_DIENSTEN = new Set(['api', 'admin', 'github', 'ai', 'mcp']);
const GELDIGE_ACTIES = new Set<ConflictResolutionAction>([
  'mark_deprecated',
  'merge_meta',
  'promote_canonical',
  'delete_deprecated',
]);

const ENV_SCHADUW_PER_CLUSTER: Readonly<Record<string, ReadonlyArray<string>>> = {
  google: ['GOOGLE_OAUTH_CLIENT_ID', 'GOOGLE_OAUTH_CLIENT_SECRET'],
  'github-oauth': ['GITHUB_OAUTH_CLIENT_ID', 'GITHUB_PLATFORM_CLIENT_ID'],
  github: ['GITHUB_TOKEN', 'GH_TOKEN'],
  openai: ['OPENAI_API_KEY'],
  anthropic: ['ANTHROPIC_API_KEY'],
  gemini: ['GEMINI_API_KEY'],
  grok: ['XAI_API_KEY', 'GROK_API_KEY'],
  telegram: ['TELEGRAM_BOT_TOKEN'],
};

function hasVaultAccess(auth: SessionResult): auth is SessionOk {
  if ('errorCode' in auth) return false;
  if (auth.user.status !== 'approved') return false;
  if (!TOEGESTANE_DIENSTEN.has(auth.service)) return false;
  if (auth.service === 'admin') {
    return auth.user.role === 'owner' && isOwnerEmail(auth.user.email);
  }
  return heeftApiRecht(auth.user as never);
}

async function leesBestaandeResoluties(
  ownerUserId: string
): Promise<Map<string, ExistingConflictResolution & { rawStatus: ConflictStatus; rawKind: string }>> {
  const map = new Map<string, ExistingConflictResolution & { rawStatus: ConflictStatus; rawKind: string }>();
  const { rows } = await getPool('systeem').query(
    `SELECT cluster_key, canonical_record_id, deprecated_record_ids, conflict_kind, status, resolution_action, backup_path, resolved_by, detected_at, resolved_at
     FROM app.kluis_conflicten
     WHERE owner_user_id = $1`,
    [ownerUserId]
  );
  for (const row of rows as Array<Record<string, unknown>>) {
    const clusterKey = String(row.cluster_key || '');
    if (!clusterKey) continue;
    const rawDep = Array.isArray(row.deprecated_record_ids) ? row.deprecated_record_ids : [];
    const status = (['open', 'resolved', 'deprecated'].includes(String(row.status))
      ? String(row.status)
      : 'open') as ConflictStatus;
    map.set(clusterKey, {
      clusterKey,
      canonicalRecordId: row.canonical_record_id ? String(row.canonical_record_id) : null,
      deprecatedRecordIds: rawDep.map((x) => String(x)),
      status,
      rawStatus: status,
      rawKind: String(row.conflict_kind || ''),
      resolutionAction: row.resolution_action ? String(row.resolution_action) : null,
      backupPath: row.backup_path ? String(row.backup_path) : null,
      resolvedBy: row.resolved_by ? String(row.resolved_by) : null,
      detectedAt: row.detected_at ? new Date(String(row.detected_at)).getTime() : undefined,
      resolvedAt: row.resolved_at ? new Date(String(row.resolved_at)).getTime() : null,
    });
  }
  return map;
}

type OpgebouwdVariant = {
  variant: ConflictVariant;
  record: OwnerVaultRecord;
  plaintext: string | null;
};

function evalueerFormaat(
  purpose: string,
  plaintext: string,
  keyName = ''
): { formatError?: string; parsedIdentity?: string } {
  if (purpose === 'github-app') {
    const norm = plaintext.replace(/\r\n?/g, '\n').replace(/\\n/g, '\n');
    const pemCheck = extraheerEnValideerRsaPem(norm);
    if (!pemCheck.ok && pemCheck.code === 'GITHUB_APP_EC_KEY_NIET_ONDERSTEUND') {
      return { formatError: 'GITHUB_APP_EC_KEY_NIET_ONDERSTEUND' };
    }
    const app = leesAppSleutel(plaintext);
    if (app) {
      try {
        const keyObj = createPrivateKey({ key: app.privateKey, format: 'pem' });
        if (keyObj.asymmetricKeyType === 'ec') {
          return { formatError: 'GITHUB_APP_EC_KEY_NIET_ONDERSTEUND' };
        }
        if (keyObj.asymmetricKeyType !== 'rsa') {
          return { formatError: 'GITHUB_APP_PEM_ONGELDIG' };
        }
      } catch {
        return { formatError: 'GITHUB_APP_PEM_ONGELDIG' };
      }
      const idText = app.appId
        ? `App ID ${app.appId}`
        : app.clientId
          ? `Client ID ${app.clientId}`
          : undefined;
      return { parsedIdentity: idText };
    }
    if (GITHUB_APP_EC_PEM_RE.test(norm)) {
      return { formatError: 'GITHUB_APP_EC_KEY_NIET_ONDERSTEUND' };
    }
    const mId = /^\s*(?:app_id|client_id)\s*[:=]\s*([^\s#]+)\s*$/im.exec(plaintext);
    if (mId && isGithubOauthClientId(mId[1])) {
      return { formatError: 'GITHUB_APP_OAUTH_ID_VERKEERD_VELD' };
    }
    return { formatError: 'GITHUB_APP_SLEUTEL_ONLEESBAAR' };
  }
  if (purpose === 'github-oauth') {
    const trimmed = plaintext.trim();
    if (/(?:^|[-_.])client[-_.]id$/i.test(keyName)) {
      if (isGithubOauthClientId(trimmed)) return { parsedIdentity: `Client ID ${trimmed}` };
      return { formatError: 'GITHUB_OAUTH_ONGELDIG' };
    }
    if (/(?:^|[-_.])client[-_.]secret$/i.test(keyName)) {
      if (trimmed.length >= 16 && !/\s/.test(trimmed)) return {};
      return { formatError: 'GITHUB_OAUTH_ONGELDIG' };
    }
    const oauth = leesOauthApp(plaintext);
    if (oauth) {
      return { parsedIdentity: `Client ID ${oauth.clientId}` };
    }
    return { formatError: 'GITHUB_OAUTH_ONGELDIG' };
  }
  if (purpose === 'google') {
    const g = leesGoogleKluis(plaintext);
    if (g) {
      const prefix = g.clientId.length > 20 ? `${g.clientId.slice(0, 20)}…` : g.clientId;
      return { parsedIdentity: `Client ID ${prefix}` };
    }
    return { formatError: 'GOOGLE_CLIENT_ONGELDIG' };
  }
  return {};
}

async function verzamelVarianten(
  ownerUserId: string,
  items: OwnerVaultRecord[],
  now = Date.now()
): Promise<{
  opgebouwd: OpgebouwdVariant[];
  alleVarianten: ConflictVariant[];
}> {
  const resolved = await resolveVaultSecret().catch(() => ({ secret: '', keySource: '', ready: false as const }));
  let hmacKey: Buffer | null = null;
  if (resolved.ready) {
    try {
      hmacKey = vaultKey(resolved.secret);
    } catch {
      hmacKey = null;
    }
  }

  let secretNames = new Set<string>();
  try {
    secretNames = new Set(await secrets.listSecretNames());
  } catch {
    secretNames = new Set();
  }

  const opgebouwd: OpgebouwdVariant[] = [];
  const clustersMetVault = new Set<string>();

  for (const item of items) {
    const meta = metaUitRecord(item.meta);
    const vs = vaultStaat(meta, now);
    let plaintext: string | null = null;
    let decryptError = false;

    if (!resolved.ready || !hmacKey) {
      decryptError = true;
    } else {
      try {
        plaintext = decryptValue(item, resolved.secret, ownerUserId, item.keyName);
      } catch {
        decryptError = true;
        plaintext = null;
      }
    }

    const fingerprintShort =
      plaintext !== null && hmacKey
        ? createHmac('sha256', hmacKey).update(plaintext).digest('hex').slice(0, 8)
        : '';

    const fmt = plaintext !== null ? evalueerFormaat(item.purpose, plaintext, item.keyName) : {};
    const status: ConflictVariantStatus = item.deprecated
      ? 'deprecated'
      : decryptError
        ? 'unreadable'
        : vs.staat === 'verlopen'
          ? 'expired'
          : 'active';

    const clusterKey = normaliseerClusterSleutel({
      purpose: item.purpose,
      keyName: item.keyName,
      usedBy: item.usedBy,
    });
    clustersMetVault.add(clusterKey);

    const variant: ConflictVariant = {
      recordId: item.id,
      keyName: item.keyName,
      purpose: item.purpose,
      usedBy: item.usedBy || item.purpose,
      source: 'vault',
      updatedAt: Number(item.updatedAt || item.createdAt || 0),
      createdAt: Number(item.createdAt || 0),
      rotatedAt: Number(item.rotatedAt || item.createdAt || 0),
      ...(item.lastEditedBy ? { lastEditedBy: item.lastEditedBy } : {}),
      meta,
      status,
      deprecated: Boolean(item.deprecated),
      isCanonical: Boolean(item.canonicalId && item.canonicalId === item.id && !item.deprecated),
      ...(decryptError ? { decryptError: true } : {}),
      ...(fmt.formatError ? { formatError: fmt.formatError } : {}),
      fingerprintShort,
      ...(fmt.parsedIdentity ? { parsedIdentity: fmt.parsedIdentity } : {}),
    };

    opgebouwd.push({ variant, record: item, plaintext });
  }

  const alleVarianten: ConflictVariant[] = opgebouwd.map((o) => o.variant);

  for (const clusterKey of clustersMetVault) {
    const envVars = ENV_SCHADUW_PER_CLUSTER[clusterKey];
    if (!envVars?.length) continue;
    const aanwezige = envVars.filter(
      (name) => secretNames.has(name) || Boolean(String(process.env[name] || '').trim())
    );
    if (aanwezige.length > 0) {
      alleVarianten.push({
        recordId: `env:${aanwezige[0]}`,
        keyName: aanwezige.join(' + '),
        purpose: clusterKey,
        usedBy: 'env',
        source: 'env',
        updatedAt: now,
        createdAt: now,
        rotatedAt: now,
        meta: leegMeta(),
        status: 'active',
        deprecated: false,
        isCanonical: false,
        fingerprintShort: 'env',
      });
    }
  }

  return { opgebouwd, alleVarianten };
}

export async function conflictOverzichtVoorEigenaar(
  ownerUserId: string
): Promise<{
  summary: ConflictSummary;
  openClustersByPurpose: Map<string, number>;
  canonicalByPurpose: Map<string, string>;
}> {
  const openClustersByPurpose = new Map<string, number>();
  const canonicalByPurpose = new Map<string, string>();
  const emptySummary: ConflictSummary = { totalClusters: 0, openConflicts: 0, deprecatedCount: 0 };
  if (!ownerUserId) {
    return { summary: emptySummary, openClustersByPurpose, canonicalByPurpose };
  }
  try {
    const [items, resMap] = await Promise.all([
      apiPlatformVaultItems(ownerUserId),
      leesBestaandeResoluties(ownerUserId).catch(() => new Map()),
    ]);
    const { alleVarianten } = await verzamelVarianten(ownerUserId, items);
    const { clusters, summary } = clusterKluisVariants(alleVarianten, resMap);
    const actieveOpenSleutels = new Set(
      clusters.filter((c) => c.status === 'open' && c.hasConflict).map((c) => c.clusterKey),
    );
    const verouderdeOpenSleutels = [...resMap.values()]
      .filter((r) => r.rawStatus === 'open' && !actieveOpenSleutels.has(r.clusterKey))
      .map((r) => r.clusterKey);
    if (verouderdeOpenSleutels.length > 0) {
      await getPool('systeem')
        .query(
          `DELETE FROM app.kluis_conflicten
            WHERE owner_user_id = $1 AND status = 'open' AND cluster_key = ANY($2::text[])`,
          [ownerUserId, verouderdeOpenSleutels],
        )
        .catch(() => undefined);
    }
    for (const c of clusters) {
      if (c.canonicalRecordId) {
        canonicalByPurpose.set(c.purpose, c.canonicalRecordId);
      }
      if (c.status === 'open' && c.hasConflict) {
        openClustersByPurpose.set(c.purpose, (openClustersByPurpose.get(c.purpose) || 0) + 1);
      }
    }
    return { summary, openClustersByPurpose, canonicalByPurpose };
  } catch {
    return { summary: emptySummary, openClustersByPurpose, canonicalByPurpose };
  }
}

export function kluisConflictenRoutes(deps: {
  requireSession: (event: Record<string, unknown>, body: unknown) => Promise<SessionResult>;
  respond: (data: unknown, status?: number) => any;
  fail: (message: string, status?: number) => any;
  audit: (userId: string, action: string, result: string, details?: Record<string, unknown>) => Promise<unknown>;
  body: (body: unknown) => Record<string, unknown>;
}) {
  const gate = async (event: Record<string, unknown>, body: unknown): Promise<SessionOk | null> => {
    const auth = await deps.requireSession(event, body);
    if (!hasVaultAccess(auth)) return null;
    return auth;
  };

  return {
    'POST /api/owner/kluis/conflicten/lijst': [
      async (ctx: { event: Record<string, unknown>; body: unknown }) => {
        const body = deps.body(ctx.body);
        const auth = await gate(ctx.event, body);
        if (!auth) {
          return deps.fail('OWNER_KLUIS_CONFLICTEN_FORBIDDEN', 403);
        }

        const now = Date.now();
        const items = await apiPlatformVaultItems(auth.user.id);
        let resMap = new Map<string, ExistingConflictResolution & { rawStatus: ConflictStatus; rawKind: string }>();
        try {
          resMap = await leesBestaandeResoluties(auth.user.id);
        } catch (err) {
          console.error('[kluis-conflicten] lezen app.kluis_conflicten mislukt:', (err as Error).message);
          return deps.fail('KLUIS_CONFLICTEN_DB_MISLUKT', 500);
        }

        const { alleVarianten } = await verzamelVarianten(auth.user.id, items, now);
        const volledigOverzicht = clusterKluisVariants(alleVarianten, resMap, {
          includeSingletons: true,
          nu: now,
        });
        const actieveOpenSleutels = new Set(
          volledigOverzicht.clusters.filter((c) => c.status === 'open' && c.hasConflict).map((c) => c.clusterKey),
        );
        const { clusters, summary } = body.includeSingletons === true
          ? volledigOverzicht
          : clusterKluisVariants(alleVarianten, resMap, { includeSingletons: false, nu: now });

        let anyNewlyOpened = false;
        const pool = getPool('systeem');

        const verouderdeOpenSleutels = [...resMap.values()]
          .filter((r) => r.rawStatus === 'open' && !actieveOpenSleutels.has(r.clusterKey))
          .map((r) => r.clusterKey);
        if (verouderdeOpenSleutels.length > 0) {
          await pool.query(
            `DELETE FROM app.kluis_conflicten
              WHERE owner_user_id = $1 AND status = 'open' AND cluster_key = ANY($2::text[])`,
            [auth.user.id, verouderdeOpenSleutels],
          );
        }

        for (const cluster of clusters) {
          if (cluster.status === 'open' && cluster.hasConflict && cluster.conflictKind) {
            const prev = resMap.get(cluster.clusterKey);
            const detailsPayload = {
              purpose: cluster.purpose,
              variantCount: cluster.variants.length,
              envShadowed: cluster.envShadowed,
            };
            await pool.query(
              `INSERT INTO app.kluis_conflicten (
                 owner_user_id, cluster_key, canonical_record_id, deprecated_record_ids,
                 conflict_kind, status, details, detected_at, resolved_at
               )
               VALUES ($1, $2, NULL, $3::jsonb, $4, 'open', $5::jsonb, now(), NULL)
               ON CONFLICT (owner_user_id, cluster_key) DO UPDATE SET
                 canonical_record_id = NULL,
                 deprecated_record_ids = EXCLUDED.deprecated_record_ids,
                 conflict_kind = EXCLUDED.conflict_kind,
                 status = 'open',
                 resolved_at = NULL,
                 details = EXCLUDED.details`,
              [
                auth.user.id,
                cluster.clusterKey,
                JSON.stringify(cluster.deprecatedRecordIds),
                cluster.conflictKind,
                JSON.stringify(detailsPayload),
              ]
            );

            if (!prev || prev.rawStatus !== 'open') {
              anyNewlyOpened = true;
              await deps
                .audit(auth.user.id, 'owner.kluis.conflict.detected', 'success', {
                  clusterKey: cluster.clusterKey,
                  purpose: cluster.purpose,
                  conflictKind: cluster.conflictKind,
                  variantCount: cluster.variants.length,
                  reopened: Boolean(prev),
                })
                .catch(() => undefined);
            }
          }
        }

        if (summary.openConflicts > 0 && anyNewlyOpened) {
          try {
            await meld(
              auth.user.id,
              'vault_conflict_detected',
              'Виявлено конфлікт або дублікат у сховищі / Conflict of duplicaat in de kluis gedetecteerd',
              `У сховищі знайдено відкритих конфліктів: ${summary.openConflicts}. Відкрийте розділ «Конфлікти сховища» для перевірки та обʼєднання. / Er zijn ${summary.openConflicts} open kluisconflict(en) gevonden. Open «Kluisconflicten» om te controleren en samen te voegen.`,
              'https://api.tarasevych.com/vault'
            );
          } catch {
            /* melding is best-effort */
          }
        }

        return deps.respond({
          ok: true,
          clusters,
          summary,
          plaintextReturned: false,
        });
      },
    ],

    'POST /api/owner/kluis/conflicten/vergelijk': [
      async (ctx: { event: Record<string, unknown>; body: unknown }) => {
        const body = deps.body(ctx.body);
        const auth = await gate(ctx.event, body);
        if (!auth) {
          return deps.fail('OWNER_KLUIS_CONFLICTEN_FORBIDDEN', 403);
        }

        const clusterKey = String(body.clusterKey || '').trim().toLowerCase();
        if (!clusterKey) {
          return deps.fail('KLUIS_CLUSTER_SLEUTEL_VEREIST', 400);
        }

        const includeSecrets = body.includeSecrets === true;
        if (includeSecrets) {
          if (auth.user.role !== 'owner' || !isOwnerEmail(auth.user.email)) {
            return deps.fail('OWNER_VAULT_REVEAL_FORBIDDEN', 403);
          }
          if (!revealHostAllowed(ctx.event)) {
            return deps.fail('OWNER_VAULT_REVEAL_HOST_FORBIDDEN', 403);
          }
          if (String(body.confirm || '') !== 'REVEAL_SECRET') {
            return deps.fail('OWNER_VAULT_REVEAL_CONFIRM_REQUIRED', 400);
          }
        }

        const items = await apiPlatformVaultItems(auth.user.id);
        let resMap = new Map<string, ExistingConflictResolution>();
        try {
          resMap = await leesBestaandeResoluties(auth.user.id);
        } catch {
          resMap = new Map();
        }

        const now = Date.now();
        const { opgebouwd, alleVarianten } = await verzamelVarianten(auth.user.id, items, now);
        const clusterVarianten = alleVarianten.filter(
          (v) =>
            normaliseerClusterSleutel({ purpose: v.purpose, keyName: v.keyName, usedBy: v.usedBy }) === clusterKey
        );
        if (!clusterVarianten.length) {
          return deps.fail('KLUIS_CLUSTER_NIET_GEVONDEN', 404);
        }

        let stapMethode = '';
        if (includeSecrets) {
          const stap = await gevoelig(auth);
          if (stap.fout) {
            return deps.fail(stap.fout, 403);
          }
          stapMethode = stap.methode;
        }

        const cluster = classificeerCluster(clusterKey, clusterVarianten, resMap.get(clusterKey) ?? null, now);
        const plaintextByRecord = new Map<string, string | null>(
          opgebouwd.map((o) => [o.variant.recordId, o.plaintext])
        );

        const variants: ConflictCompareVariant[] = [];
        for (const v of cluster.variants) {
          const pt = plaintextByRecord.get(v.recordId) ?? null;
          if (includeSecrets && v.source === 'vault' && pt !== null) {
            await deps
              .audit(auth.user.id, 'owner.api.vault.revealed', 'success', {
                vaultId: v.recordId,
                recordId: v.recordId,
                keyName: v.keyName,
                purpose: v.purpose,
                clusterKey,
                plaintextLogged: false,
                methode: stapMethode,
                method: stapMethode,
                actorUserId: auth.user.id,
                actorEmail: auth.user.email,
                actorName: String(auth.user.name || auth.user.email || ''),
                host: requestHost(ctx.event),
                timestamp: Date.now(),
              })
              .catch(() => undefined);
            variants.push({ ...v, revealedValue: pt });
          } else {
            variants.push({ ...v });
          }
        }

        const vaultVariants = variants.filter((v) => v.source === 'vault' && !v.deprecated);
        const fps = new Set(vaultVariants.map((v) => v.fingerprintShort).filter(Boolean));
        const valueMatches =
          vaultVariants.length > 0 &&
          fps.size === 1 &&
          vaultVariants.every((v) => !v.decryptError && Boolean(v.fingerprintShort));

        const response: ConflictCompareResponse = {
          ok: true,
          clusterKey,
          conflictKind: cluster.conflictKind,
          status: cluster.status,
          valueMatches,
          plaintextReturned: includeSecrets,
          variants,
        };
        return deps.respond(response, 200);
      },
    ],

    'POST /api/owner/kluis/conflicten/oplossen': [
      async (ctx: { event: Record<string, unknown>; body: unknown }) => {
        const body = deps.body(ctx.body);
        const auth = await gate(ctx.event, body);
        if (!auth) {
          return deps.fail('OWNER_KLUIS_CONFLICTEN_FORBIDDEN', 403);
        }

        const clusterKey = String(body.clusterKey || '').trim().toLowerCase();
        const actie = String(body.actie || '').trim() as ConflictResolutionAction;
        const canonicalRecordId = String(body.canonicalRecordId || '').trim();
        const targetRecordIdsRaw = Array.isArray(body.targetRecordIds)
          ? body.targetRecordIds.map((x) => String(x || '').trim()).filter(Boolean)
          : [];
        const targetRecordIds = [...new Set(targetRecordIdsRaw.filter((id) => id !== canonicalRecordId))];

        if (!clusterKey || !GELDIGE_ACTIES.has(actie) || !canonicalRecordId) {
          return deps.fail('KLUIS_OPLOSSING_INVOER_ONGELDIG', 400);
        }
        if (actie === 'delete_deprecated' && body.confirmation !== 'CONFIRM_ARCHIVE_DELETE') {
          return deps.fail('KLUIS_DELETE_CONFIRMATION_REQUIRED', 400);
        }
        if ((actie === 'mark_deprecated' || actie === 'delete_deprecated') && targetRecordIds.length === 0) {
          return deps.fail('KLUIS_DOELRECORDS_VEREIST', 400);
        }

        const items = await apiPlatformVaultItems(auth.user.id);
        const clusterItems = items.filter(
          (item) =>
            normaliseerClusterSleutel({ purpose: item.purpose, keyName: item.keyName, usedBy: item.usedBy }) ===
            clusterKey
        );
        const canonicalRecord = clusterItems.find((item) => item.id === canonicalRecordId) || null;
        if (!canonicalRecord) {
          return deps.fail('KLUIS_CANONIEK_RECORD_NIET_GEVONDEN', 404);
        }
        for (const tid of targetRecordIds) {
          if (!clusterItems.some((item) => item.id === tid)) {
            return deps.fail('KLUIS_DOELRECORD_NIET_IN_CLUSTER', 400);
          }
        }

        let mergedMetaResult: VaultMeta | null = null;
        if (actie === 'merge_meta' && body.mergedMeta && typeof body.mergedMeta === 'object') {
          const check = normaliseerVaultMeta(body.mergedMeta, metaUitRecord(canonicalRecord.meta));
          if ('fout' in check) {
            return deps.fail(check.fout, 400);
          }
          mergedMetaResult = check.meta;
        }

        const stap = await gevoelig(auth);
        if (stap.fout) {
          return deps.fail(stap.fout, 403);
        }

        const bestaandeRes = (await leesBestaandeResoluties(auth.user.id).catch(() => new Map())).get(clusterKey);
        const { alleVarianten: voorVarianten } = await verzamelVarianten(auth.user.id, clusterItems);
        const voorCluster = classificeerCluster(clusterKey, voorVarianten, bestaandeRes ?? null);

        let backupPath = '';
        if (actie === 'merge_meta' || actie === 'delete_deprecated') {
          const resolved = await resolveVaultSecret().catch(() => ({ secret: '', keySource: '', ready: false as const }));
          const backupRecords: ReservekopieRecordInvoer[] = clusterItems.map((item) => {
            let plaintext: string | null = null;
            let decryptError = false;
            if (resolved.ready) {
              try {
                plaintext = decryptValue(item, resolved.secret, auth.user.id, item.keyName);
              } catch {
                decryptError = true;
              }
            } else {
              decryptError = true;
            }
            return {
              id: item.id,
              keyName: item.keyName,
              purpose: item.purpose,
              usedBy: item.usedBy,
              createdAt: item.createdAt,
              updatedAt: item.updatedAt,
              rotatedAt: item.rotatedAt,
              version: item.version,
              deprecated: item.deprecated,
              canonicalId: item.canonicalId,
              meta: item.meta,
              plaintext,
              decryptError,
              envelope: {
                algorithm: item.algorithm,
                keyVersion: item.keyVersion,
                keySource: item.keySource,
                ciphertext: item.ciphertext,
                iv: item.iv,
                authTag: item.authTag,
              },
            };
          });

          const backup = await maakKluisReservekopie({
            ownerUserId: auth.user.id,
            actorUserId: auth.user.id,
            actorEmail: auth.user.email,
            clusterKey,
            reason: actie,
            audit: deps.audit,
            records: backupRecords,
          });
          if (!backup.ok) {
            return deps.fail('KLUIS_BACKUP_MISLUKT', 500);
          }
          backupPath = backup.backupPath;
        }

        const now = Date.now();
        const editor = {
          userId: auth.user.id,
          naam: String(auth.user.name || auth.user.email || ''),
          email: auth.user.email,
          bron: 'kluis' as const,
        };

        const updates: Array<{ id: string; record: Omit<OwnerVaultRecord, 'id'> }> = [];
        const addUpdate = (rec: OwnerVaultRecord) => {
          const { id, ...rest } = rec;
          updates.push({ id, record: rest });
        };

        if (actie === 'delete_deprecated') {
          await db.delete(OWNER_VAULT_TABLE, targetRecordIds);
          if (canonicalRecord.deprecated || canonicalRecord.canonicalId !== canonicalRecord.id) {
            addUpdate({
              ...canonicalRecord,
              deprecated: false,
              canonicalId: canonicalRecord.id,
              version: Number(canonicalRecord.version || 1) + 1,
              lastEditedBy: editor,
              updatedAt: now,
            });
          }
        } else {
          const mergedUsedBy =
            actie === 'merge_meta' && typeof body.mergedUsedBy === 'string' && body.mergedUsedBy.trim()
              ? body.mergedUsedBy.trim().slice(0, 80)
              : canonicalRecord.usedBy;
          addUpdate({
            ...canonicalRecord,
            deprecated: false,
            canonicalId: canonicalRecord.id,
            usedBy: mergedUsedBy,
            ...(mergedMetaResult ? { meta: mergedMetaResult, gemeld: {} } : {}),
            version: Number(canonicalRecord.version || 1) + 1,
            lastEditedBy: editor,
            updatedAt: now,
          });

          const depIds =
            actie === 'promote_canonical' && targetRecordIds.length === 0
              ? clusterItems.filter((i) => i.id !== canonicalRecord.id && !i.deprecated).map((i) => i.id)
              : targetRecordIds;
          for (const tid of depIds) {
            const target = clusterItems.find((i) => i.id === tid);
            if (!target) continue;
            addUpdate({
              ...target,
              deprecated: true,
              canonicalId: canonicalRecord.id,
              version: Number(target.version || 1) + 1,
              lastEditedBy: editor,
              updatedAt: now,
            });
          }
        }

        if (updates.length > 0) {
          const results = await db.update(OWNER_VAULT_TABLE, updates);
          if (!results.every(Boolean)) {
            return deps.fail('OWNER_VAULT_WRITE_FAILED', 500);
          }
        }

        kluisCacheWissen();

        // Herbereken de clusterstatus na de wijziging zodat app.kluis_conflicten klopt.
        const freshItems = (await apiPlatformVaultItems(auth.user.id)).filter(
          (item) =>
            normaliseerClusterSleutel({ purpose: item.purpose, keyName: item.keyName, usedBy: item.usedBy }) ===
            clusterKey
        );
        const { alleVarianten } = await verzamelVarianten(auth.user.id, freshItems, now);
        const deprecatedIds = freshItems.filter((i) => Boolean(i.deprecated)).map((i) => i.id);
        const nextCluster = classificeerCluster(
          clusterKey,
          alleVarianten,
          {
            clusterKey,
            canonicalRecordId: canonicalRecord.id,
            deprecatedRecordIds: deprecatedIds,
            status: 'resolved',
            resolutionAction: actie,
            backupPath: backupPath || null,
            resolvedBy: auth.user.id,
            resolvedAt: now,
          },
          now
        );

        const nextStatus: ConflictStatus =
          nextCluster.hasConflict && nextCluster.conflictKind !== 'shadowed_by_env' ? 'open' : 'resolved';
        const priorKind =
          bestaandeRes?.rawKind && GELDIGE_CONFLICT_SOORTEN.has(bestaandeRes.rawKind) ? bestaandeRes.rawKind : null;
        const nextKind = nextCluster.conflictKind || voorCluster.conflictKind || priorKind || 'identical_duplicate';

        await getPool('systeem').query(
          `INSERT INTO app.kluis_conflicten (
             owner_user_id, cluster_key, canonical_record_id, deprecated_record_ids,
             conflict_kind, status, resolution_action, backup_path, resolved_by, details, detected_at, resolved_at
           )
           VALUES ($1, $2, $3, $4::jsonb, $5, $6, $7, $8, $9, $10::jsonb, now(), $11)
           ON CONFLICT (owner_user_id, cluster_key) DO UPDATE SET
             canonical_record_id = EXCLUDED.canonical_record_id,
             deprecated_record_ids = EXCLUDED.deprecated_record_ids,
             conflict_kind = EXCLUDED.conflict_kind,
             status = EXCLUDED.status,
             resolution_action = EXCLUDED.resolution_action,
             backup_path = COALESCE(NULLIF(EXCLUDED.backup_path, ''), app.kluis_conflicten.backup_path),
             resolved_by = EXCLUDED.resolved_by,
             details = EXCLUDED.details,
             resolved_at = EXCLUDED.resolved_at`,
          [
            auth.user.id,
            clusterKey,
            canonicalRecord.id,
            JSON.stringify(deprecatedIds),
            nextKind,
            nextStatus,
            actie,
            backupPath || null,
            auth.user.id,
            JSON.stringify({
              reason: typeof body.reason === 'string' ? body.reason.slice(0, 500) : '',
              targetRecordIds,
            }),
            nextStatus === 'resolved' ? new Date(now) : null,
          ]
        );

        await deps
          .audit(auth.user.id, 'owner.kluis.conflict.resolved', 'success', {
            clusterKey,
            actie,
            canonicalRecordId: canonicalRecord.id,
            targetRecordIds,
            backupPath: backupPath || undefined,
            status: nextStatus,
            methode: stap.methode,
          })
          .catch(() => undefined);

        return deps.respond({
          ok: true,
          clusterKey,
          status: nextStatus,
          canonicalRecordId: canonicalRecord.id,
          deprecatedRecordIds: deprecatedIds,
          backupPath: backupPath || undefined,
          cluster: nextCluster,
        });
      },
    ],
  };
}
