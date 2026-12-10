import { isOwnerEmail } from '../server/platform';
import { getPool } from '../server/platform/pg';
import { heeftApiRecht } from './api-recht';
import { eigenaarUserId } from './integraties-kluis';
import { fotoVeilig, kiesAccountFoto } from '../shared/uitrol-manifest';
import {
  isKluisNotitieScope,
  normaliseerRecordKey,
  valideerNotitieInvoer,
  type KluisNotitie,
  type KluisNotitieAuteur,
  type KluisNotitieScope,
} from '../shared/kluis-notities';

type SessionOk = {
  user: { id: string; email: string; name?: string; role: string; status: string; entitlements?: unknown };
  service: string;
};
type SessionResult = { errorCode: string } | SessionOk;
type AdminCapability = 'admin.read' | 'apps.manage' | 'directories.manage';
type AdminContextResult = { errorCode: string } | (SessionOk & { adminRole?: string; capabilities?: string[] });

const TOEGESTANE_DIENSTEN = new Set(['api', 'admin', 'github', 'ai', 'mcp']);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type NotitieRij = {
  id: string;
  owner_user_id: string;
  record_scope: KluisNotitieScope;
  record_key: string;
  author_user_id: string;
  tekst: string;
  created_at: Date | string;
  updated_at: Date | string;
  edited_at: Date | string | null;
};

async function laadAuteurs(userIds: string[]): Promise<Map<string, KluisNotitieAuteur>> {
  const uniek = [...new Set(userIds.filter(Boolean))];
  const map = new Map<string, KluisNotitieAuteur>();
  if (!uniek.length) return map;
  try {
    const { rows } = await getPool('systeem').query(
      `SELECT id, data FROM app.records WHERE tbl = 'users' AND id = ANY($1::text[])`,
      [uniek]
    );
    for (const row of rows as Array<{ id: string; data: Record<string, unknown> }>) {
      const uid = String(row.id);
      const d = (row.data || {}) as Record<string, unknown>;
      const geenFoto = Boolean(d.geenFoto);
      const foto = geenFoto ? '' : kiesAccountFoto(d) || fotoVeilig(d.picture);
      map.set(uid, {
        userId: uid,
        naam: String(d.name || d.email || uid),
        email: String(d.email || ''),
        foto,
      });
    }
  } catch {
    /* als auteurs niet geladen kunnen worden, gebruik fallback */
  }
  return map;
}

function naarPubliekeNotitie(
  row: NotitieRij,
  actorUserId: string,
  auteurs: Map<string, KluisNotitieAuteur>
): KluisNotitie {
  const authorId = String(row.author_user_id);
  const auteur: KluisNotitieAuteur = auteurs.get(authorId) || {
    userId: authorId,
    naam: authorId.slice(0, 12),
    email: '',
    foto: '',
  };
  const isAuteur = authorId === actorUserId;
  return {
    id: String(row.id),
    ownerUserId: String(row.owner_user_id),
    recordScope: row.record_scope,
    recordKey: String(row.record_key),
    authorUserId: authorId,
    auteur,
    tekst: String(row.tekst || ''),
    createdAt: new Date(row.created_at).getTime(),
    updatedAt: new Date(row.updated_at).getTime(),
    editedAt: row.edited_at ? new Date(row.edited_at).getTime() : null,
    canEdit: isAuteur,
    canDelete: isAuteur,
  };
}

export function kluisNotitiesRoutes(deps: {
  requireSession: (event: Record<string, unknown>, body: unknown) => Promise<SessionResult>;
  adminContext: (
    event: Record<string, unknown>,
    body: unknown,
    capability: AdminCapability
  ) => Promise<AdminContextResult>;
  respond: (data: unknown, status?: number) => any;
  fail: (message: string, status?: number) => any;
  audit: (userId: string, action: string, result: string, details?: Record<string, unknown>) => Promise<unknown>;
  body: (body: unknown) => Record<string, unknown>;
}) {
  async function controleerToegang(
    event: Record<string, unknown>,
    body: Record<string, unknown>,
    scope: KluisNotitieScope
  ): Promise<{ user: SessionOk['user']; ownerUserId: string } | null> {
    const auth = await deps.requireSession(event, body);
    const geldigeSessie =
      !('errorCode' in auth) &&
      auth.user.status === 'approved' &&
      TOEGESTANE_DIENSTEN.has(auth.service);

    if (scope === 'vault') {
      if (!geldigeSessie) return null;
      if (!heeftApiRecht(auth.user as never)) return null;
      return { user: auth.user, ownerUserId: auth.user.id };
    }

    if (scope === 'wizard') {
      const isEigenaar =
        geldigeSessie && auth.user.role === 'owner' && isOwnerEmail(auth.user.email);
      if (isEigenaar) {
        const ownerUserId = (await eigenaarUserId()) || auth.user.id;
        return { user: auth.user, ownerUserId };
      }
      for (const cap of ['directories.manage', 'apps.manage', 'admin.read'] as const) {
        const adminAuth = await deps.adminContext(event, body, cap).catch(() => ({ errorCode: 'DENIED' as const }));
        if (!('errorCode' in adminAuth)) {
          const ownerUserId = (await eigenaarUserId()) || adminAuth.user.id;
          return { user: adminAuth.user, ownerUserId };
        }
      }
      return null;
    }

    // Scope 'connection'
    if (geldigeSessie && heeftApiRecht(auth.user as never)) {
      const isEigenaar = auth.user.role === 'owner' && isOwnerEmail(auth.user.email);
      const ownerUserId = isEigenaar
        ? (await eigenaarUserId()) || auth.user.id
        : auth.user.id;
      return { user: auth.user, ownerUserId };
    }

    for (const cap of ['directories.manage', 'apps.manage', 'admin.read'] as const) {
      const adminAuth = await deps.adminContext(event, body, cap).catch(() => ({ errorCode: 'DENIED' as const }));
      if (!('errorCode' in adminAuth)) {
        const ownerUserId = (await eigenaarUserId()) || adminAuth.user.id;
        return { user: adminAuth.user, ownerUserId };
      }
    }

    return null;
  }

  return {
    'POST /api/owner/kluis/notities/lijst': [
      async (ctx: { event: Record<string, unknown>; body: unknown }) => {
        const body = deps.body(ctx.body);
        if (!isKluisNotitieScope(body.recordScope)) {
          return deps.fail('NOTITIE_SCOPE_ONGELDIG', 400);
        }
        const recordScope = body.recordScope;
        const recordKey = normaliseerRecordKey(body.recordKey);
        if (!recordKey) {
          return deps.fail('NOTITIE_RECORD_KEY_ONGELDIG', 400);
        }

        const toegang = await controleerToegang(ctx.event, body, recordScope);
        if (!toegang) {
          return deps.fail('NOTITIE_TOEGANG_GEWEIGERD', 403);
        }

        const { rows } = await getPool('systeem').query(
          `SELECT id, owner_user_id, record_scope, record_key, author_user_id, tekst, created_at, updated_at, edited_at
           FROM app.kluis_notities
           WHERE owner_user_id = $1 AND record_scope = $2 AND record_key = $3
           ORDER BY created_at ASC, id ASC`,
          [toegang.ownerUserId, recordScope, recordKey]
        );
        const rijen = rows as NotitieRij[];
        const auteurs = await laadAuteurs(rijen.map((r) => r.author_user_id));
        const items = rijen.map((r) => naarPubliekeNotitie(r, toegang.user.id, auteurs));

        return deps.respond({ ok: true, items });
      },
    ],

    'POST /api/owner/kluis/notities/toevoegen': [
      async (ctx: { event: Record<string, unknown>; body: unknown }) => {
        const body = deps.body(ctx.body);
        if (!isKluisNotitieScope(body.recordScope)) {
          return deps.fail('NOTITIE_SCOPE_ONGELDIG', 400);
        }
        const recordScope = body.recordScope;
        const recordKey = normaliseerRecordKey(body.recordKey);
        if (!recordKey) {
          return deps.fail('NOTITIE_RECORD_KEY_ONGELDIG', 400);
        }
        const check = valideerNotitieInvoer(body.tekst);
        if (!check.ok) {
          return deps.fail(check.code, 400);
        }

        const toegang = await controleerToegang(ctx.event, body, recordScope);
        if (!toegang) {
          return deps.fail('NOTITIE_TOEGANG_GEWEIGERD', 403);
        }

        const { rows } = await getPool('systeem').query(
          `INSERT INTO app.kluis_notities (owner_user_id, record_scope, record_key, author_user_id, tekst)
           VALUES ($1, $2, $3, $4, $5)
           RETURNING id, owner_user_id, record_scope, record_key, author_user_id, tekst, created_at, updated_at, edited_at`,
          [toegang.ownerUserId, recordScope, recordKey, toegang.user.id, check.tekst]
        );
        const rij = rows[0] as NotitieRij;
        const auteurs = await laadAuteurs([toegang.user.id]);
        const item = naarPubliekeNotitie(rij, toegang.user.id, auteurs);

        await deps
          .audit(toegang.user.id, 'owner.kluis.notitie.toegevoegd', 'success', {
            notitieId: item.id,
            recordScope,
            recordKey,
          })
          .catch(() => undefined);

        return deps.respond({ ok: true, item });
      },
    ],

    'POST /api/owner/kluis/notities/bewerken': [
      async (ctx: { event: Record<string, unknown>; body: unknown }) => {
        const body = deps.body(ctx.body);
        const id = String(body.id || '').trim();
        if (!UUID_RE.test(id)) {
          return deps.fail('NOTITIE_ID_ONGELDIG', 400);
        }
        const check = valideerNotitieInvoer(body.tekst);
        if (!check.ok) {
          return deps.fail(check.code, 400);
        }

        // Controleer eerst basissessie vóór we de rij ophalen
        const basisAuth = await deps.requireSession(ctx.event, body);
        if (
          'errorCode' in basisAuth ||
          basisAuth.user.status !== 'approved' ||
          !TOEGESTANE_DIENSTEN.has(basisAuth.service)
        ) {
          return deps.fail('NOTITIE_TOEGANG_GEWEIGERD', 403);
        }

        const pool = getPool('systeem');
        const found = await pool.query(
          `SELECT id, owner_user_id, record_scope, record_key, author_user_id, tekst, created_at, updated_at, edited_at
           FROM app.kluis_notities WHERE id = $1::uuid`,
          [id]
        );
        const bestaand = found.rows[0] as NotitieRij | undefined;
        if (!bestaand) {
          return deps.fail('NOTITIE_NIET_GEVONDEN', 404);
        }

        const toegang = await controleerToegang(ctx.event, body, bestaand.record_scope);
        if (!toegang || (bestaand.record_scope === 'vault' && bestaand.owner_user_id !== toegang.user.id)) {
          return deps.fail('NOTITIE_TOEGANG_GEWEIGERD', 403);
        }
        if (bestaand.author_user_id !== toegang.user.id) {
          return deps.fail('NOTITIE_ALLEEN_AUTEUR', 403);
        }

        const updated = await pool.query(
          `UPDATE app.kluis_notities
           SET tekst = $2, updated_at = now(), edited_at = now()
           WHERE id = $1::uuid AND author_user_id = $3
           RETURNING id, owner_user_id, record_scope, record_key, author_user_id, tekst, created_at, updated_at, edited_at`,
          [id, check.tekst, toegang.user.id]
        );
        const rij = updated.rows[0] as NotitieRij | undefined;
        if (!rij) {
          return deps.fail('NOTITIE_NIET_GEVONDEN', 404);
        }

        const auteurs = await laadAuteurs([toegang.user.id]);
        const item = naarPubliekeNotitie(rij, toegang.user.id, auteurs);

        await deps
          .audit(toegang.user.id, 'owner.kluis.notitie.bewerkt', 'success', {
            notitieId: item.id,
            recordScope: item.recordScope,
            recordKey: item.recordKey,
          })
          .catch(() => undefined);

        return deps.respond({ ok: true, item });
      },
    ],

    'POST /api/owner/kluis/notities/verwijderen': [
      async (ctx: { event: Record<string, unknown>; body: unknown }) => {
        const body = deps.body(ctx.body);
        const id = String(body.id || '').trim();
        if (!UUID_RE.test(id)) {
          return deps.fail('NOTITIE_ID_ONGELDIG', 400);
        }

        const basisAuth = await deps.requireSession(ctx.event, body);
        if (
          'errorCode' in basisAuth ||
          basisAuth.user.status !== 'approved' ||
          !TOEGESTANE_DIENSTEN.has(basisAuth.service)
        ) {
          return deps.fail('NOTITIE_TOEGANG_GEWEIGERD', 403);
        }

        const pool = getPool('systeem');
        const found = await pool.query(
          `SELECT id, owner_user_id, record_scope, record_key, author_user_id
           FROM app.kluis_notities WHERE id = $1::uuid`,
          [id]
        );
        const bestaand = found.rows[0] as Pick<
          NotitieRij,
          'id' | 'owner_user_id' | 'record_scope' | 'record_key' | 'author_user_id'
        > | undefined;
        if (!bestaand) {
          return deps.fail('NOTITIE_NIET_GEVONDEN', 404);
        }

        const toegang = await controleerToegang(ctx.event, body, bestaand.record_scope);
        if (!toegang || (bestaand.record_scope === 'vault' && bestaand.owner_user_id !== toegang.user.id)) {
          return deps.fail('NOTITIE_TOEGANG_GEWEIGERD', 403);
        }
        if (bestaand.author_user_id !== toegang.user.id) {
          return deps.fail('NOTITIE_ALLEEN_AUTEUR', 403);
        }

        await pool.query(
          `DELETE FROM app.kluis_notities WHERE id = $1::uuid AND author_user_id = $2`,
          [id, toegang.user.id]
        );

        await deps
          .audit(toegang.user.id, 'owner.kluis.notitie.verwijderd', 'success', {
            notitieId: id,
            recordScope: bestaand.record_scope,
            recordKey: bestaand.record_key,
          })
          .catch(() => undefined);

        return deps.respond({ ok: true, id });
      },
    ],
  };
}
