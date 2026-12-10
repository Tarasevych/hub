// PROACTIEF-002 (10.12.2026) — wie de ronde mag bekijken. ENIGE plek in backend/proactief/ met de systeempool, en alleen voor
// app.records (goedgekeurde accounts): nooit een tabel van de assistent (dat bewaakt tests/eenheid/proactief-rls-20261210.test.ts).
// De volgorde draait elk kwartier mee (md5 van id + tijdvak), zodat bij veel accounts iedereen aan de beurt komt.
import { getPool } from '../../server/platform/pg';

type KandidaatDeps = { lijst: (max: number) => Promise<string[]> };
const echt: KandidaatDeps = {
  lijst: async (max) => (await getPool('systeem').query(
    "SELECT id FROM app.records WHERE tbl = 'users' AND coalesce(data->>'status', '') = 'approved' ORDER BY md5(id || to_char(now(), 'YYYYMMDDHH24') || (extract(minute FROM now())::int / 15)::text) LIMIT $1",
    [max],
  )).rows.map((r: { id: string }) => String(r.id)),
};
let deps: KandidaatDeps = echt;
/** Alleen voor tests. */
export function zetKandidaatDeps(d: Partial<KandidaatDeps> | null): void { deps = d ? { ...echt, ...d } : echt; }
export const kandidaten = (max: number): Promise<string[]> => deps.lijst(Math.max(1, Math.min(2000, Math.floor(max))));
