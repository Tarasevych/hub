// PROACTIEF-002 (10.12.2026) — journaal van de Proactieve AI-assistent: «що зараз робить і за чим стежить».
// Alleen samenvattingen in beide talen en aantallen; nooit onderwerpen, adressen of tekst van brieven. Bewaard JOURNAAL_BEWAAR_DAGEN.
import type { Q } from './poort';
import { JOURNAAL_BEWAAR_DAGEN, type JournaalSoort, type Tweetalig } from '../../shared/proactief/model';
import type { JournaalRij } from '../../shared/proactief/contract';
import { UUID_RE, journaalVan } from './opslag';
import { auditToevoegen } from '../../server/platform/audit';

export type JournaalInvoer = {
  soort: JournaalSoort; samenvatting: Tweetalig; aantal?: number; regelId?: string | null; gebeurtenisId?: string | null;
  voorstelId?: string | null; toestemmingId?: string | null; terugdraaibaar?: boolean;
};

export async function schrijfJournaal(q: Q, userId: string, j: JournaalInvoer): Promise<string> {
  const r = await q(
    'INSERT INTO app.proactief_journaal (user_id, regel_id, soort, samenvatting, aantal, gebeurtenis_id, voorstel_id, toestemming_id, terugdraaibaar) VALUES ($1, $2, $3, $4::jsonb, $5, $6, $7, $8, $9) RETURNING id',
    [userId, j.regelId ?? null, j.soort, JSON.stringify([String(j.samenvatting[0]).slice(0, 500), String(j.samenvatting[1]).slice(0, 500)]), Math.max(0, Math.floor(j.aantal ?? 0)),
      j.gebeurtenisId && UUID_RE.test(j.gebeurtenisId) ? j.gebeurtenisId : null, j.voorstelId ?? null, j.toestemmingId ?? null, j.terugdraaibaar === true],
  );
  const id = String(r.rows[0].id);
  // Спільний журнал (app.audit, фільтр «proactief» у #journaal): той самий запис, без тексту листів. proactiefId — для скасування
  // через journaal/terugdraaien; terugdraaibaar — чи можна скасувати.
  await auditToevoegen({ ownerId: userId, actorId: null, action: 'owner.proactief.journaal.' + j.soort, type: 'ai', result: j.soort === 'fout' ? 'failure' : 'success',
    details: { proactiefId: id, terugdraaibaar: j.terugdraaibaar === true, samenvatting: [String(j.samenvatting[0]).slice(0, 500), String(j.samenvatting[1]).slice(0, 500)],
      aantal: Math.max(0, Math.floor(j.aantal ?? 0)), regelId: j.regelId ?? null, voorstelId: j.voorstelId ?? null, toestemmingId: j.toestemmingId ?? null } })
    .catch((e) => console.error('[proactief] спільний журнал недоступний:', (e as Error)?.message || 'fout'));
  return id;
}

export async function lijstJournaal(q: Q, userId: string, f: { regelId?: string; voor?: number; limiet?: number }): Promise<{ rijen: JournaalRij[]; volgendeVoor: number | null }> {
  const limiet = Math.min(100, Math.max(1, Math.floor(Number(f.limiet) || 50)));
  const params: unknown[] = [userId];
  let waar = 'user_id = $1';
  if (f.regelId && UUID_RE.test(f.regelId)) { params.push(f.regelId); waar += ' AND regel_id = $' + params.length; }
  if (typeof f.voor === 'number' && Number.isFinite(f.voor)) { params.push(new Date(f.voor).toISOString()); waar += ' AND op < $' + params.length; }
  params.push(limiet + 1);
  const r = await q('SELECT * FROM app.proactief_journaal WHERE ' + waar + ' ORDER BY op DESC, id DESC LIMIT $' + params.length, params);
  const rijen = r.rows.slice(0, limiet).map(journaalVan);
  return { rijen, volgendeVoor: r.rows.length > limiet ? rijen[rijen.length - 1].op : null };
}

/** Wist alleen eigen regels (RLS en user_id); ongeldige id's tellen niet mee. */
export async function wisJournaal(q: Q, userId: string, ids: string[]): Promise<number> {
  const geldig = [...new Set(ids.filter((id) => typeof id === 'string' && UUID_RE.test(id)))].slice(0, 200);
  if (!geldig.length) return 0;
  const r = await q('DELETE FROM app.proactief_journaal WHERE user_id = $1 AND id = ANY($2::uuid[])', [userId, geldig]);
  return r.rowCount ?? 0;
}

export async function ruimJournaalOp(q: Q, userId: string): Promise<number> {
  const r = await q("DELETE FROM app.proactief_journaal WHERE user_id = $1 AND op < now() - make_interval(days => $2)", [userId, JOURNAAL_BEWAAR_DAGEN]);
  return r.rowCount ?? 0;
}
