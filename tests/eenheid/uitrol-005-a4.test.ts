// UITROL-005 (А4): liveStand() має закривати пропозицію після фінішу run і не віддавати старий завершений запуск,
// поки щойно схвалена пропозиція чекає старту root.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { randomBytes, randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checker } from './hulp/nep-google';
import { getPool } from '../../server/platform/pg';

export async function main(): Promise<number> {
  const { check, einde } = checker('uitrol-005-a4');
  const T = mkdtempSync(join(tmpdir(), 'mr-a4-'));
  const statusDir = join(T, 'status');
  const uploadsDir = join(T, 'uploads');
  mkdirSync(join(statusDir, 'runs'), { recursive: true });
  mkdirSync(join(uploadsDir, 'uitrol-voorstellen'), { recursive: true });
  const prevStatus = process.env.OPDRACHT_STATUS_DIR;
  const prevUploads = process.env.UPLOADS_DIR;
  process.env.OPDRACHT_STATUS_DIR = statusDir;
  process.env.UPLOADS_DIR = uploadsDir;

  const sys = getPool('systeem');
  let ownerId = randomUUID();
  let createdOwner = false;
  let ownerEmail = `owner-a4-${randomBytes(3).toString('hex')}@example.invalid`;
  let grantId = '';
  const vid1 = randomUUID();
  const vid2 = randomUUID();
  const RUN_OLD = '20991210T090000Z-aaaa0001';

  try {
    const existing = (await sys.query(`SELECT id, data->>'email' AS email FROM app.records WHERE tbl = 'users' AND data->>'role' = 'owner' LIMIT 1`)).rows[0];
    if (existing) {
      ownerId = String(existing.id);
      ownerEmail = String(existing.email || ownerEmail);
    } else {
      createdOwner = true;
      await sys.query(`INSERT INTO app.records (id, tbl, data) VALUES ($1, 'users', $2::jsonb)`, [ownerId, JSON.stringify({ email: ownerEmail, role: 'owner', status: 'approved' })]);
    }
    const g = await sys.query(
      `INSERT INTO app.uitrol_voorbereiders (soort, onderwerp, account_id, label, gegeven_door, verloopt_op)
       VALUES ('account', $1, $1, 'TestA4', 'test', now() + interval '1 day') RETURNING id`,
      [ownerId],
    );
    grantId = String(g.rows[0].id);

    const { liveStand, runsSynchroniseren } = await import('../../backend/uitrol-uitvoeringen');

    // Сценарій 1: run RUN_OLD перейшов у 'klaar', але викликано ЛИШЕ liveStand() (без overzicht/synchroniseer)
    const t0 = Date.now() - 120_000;
    await sys.query(
      `INSERT INTO app.uitrol_voorstellen (id, versie, status, bytes, sha256, voorbereider_id, voorbereider_label, account_id, beslist_op, beslist_door)
       VALUES ($1, '20991210-091100', 'goedgekeurd', 100, $2, $3, 'TestA4', $4, $5, $6)`,
      [vid1, 'd'.repeat(64), grantId, ownerId, new Date(t0 - 5000).toISOString(), ownerEmail],
    );
    writeFileSync(join(statusDir, 'stappen.jsonl'), [
      { run: RUN_OLD, tijd: new Date(t0).toISOString(), versie: '20991210-091100', methode: 'passkey', stap: 'ontvangen', staat: 'ok', pct: 5, uk: 'ok', nl: 'ok' },
      { run: RUN_OLD, tijd: new Date(t0 + 10_000).toISOString(), versie: '20991210-091100', methode: 'passkey', stap: 'klaar', staat: 'ok', pct: 100, uk: 'ok', nl: 'ok' },
    ].map((x) => JSON.stringify(x)).join('\n') + '\n');
    await runsSynchroniseren(true);

    // Повторний виклик liveStand('', 0) має закрити пропозицію vid1 → 'geinstalleerd'
    await liveStand('', 0);
    const st1 = (await sys.query(`SELECT status FROM app.uitrol_voorstellen WHERE id = $1`, [vid1])).rows[0]?.status;
    check('liveStand() синхронізує фіналізацію пропозицій після завершеного запуску',
      st1 === 'geinstalleerd',
      `status=${st1}`);

    // Сценарій 2: щойно схвалено нову версію 20991210-091200, root ще не створив run у stappen.jsonl →
    // liveStand('', 0) НЕ повинен показувати старий RUN_OLD як активний live-запуск
    await sys.query(
      `INSERT INTO app.uitrol_voorstellen (id, versie, status, bytes, sha256, voorbereider_id, voorbereider_label, account_id, beslist_op, beslist_door)
       VALUES ($1, '20991210-091200', 'goedgekeurd', 100, $2, $3, 'TestA4', $4, now(), $5)`,
      [vid2, 'e'.repeat(64), grantId, ownerId, ownerEmail],
    );
    const live = await liveStand('', 0) as { run: { id?: string } | null; wachtOpRoot?: { versie?: string } | null };
    check('liveStand() при очікуванні запуску root НЕ повертає старий завершений RUN_OLD',
      live.run === null && live.wachtOpRoot?.versie === '20991210-091200',
      JSON.stringify({ runId: live.run?.id ?? null, wachtOpRoot: live.wachtOpRoot ?? null }));
  } finally {
    await sys.query(`DELETE FROM app.uitrol_runs WHERE id = $1`, [RUN_OLD]).catch(() => undefined);
    await sys.query(`DELETE FROM app.uitrol_voorstellen WHERE id IN ($1, $2)`, [vid1, vid2]).catch(() => undefined);
    if (grantId) await sys.query(`DELETE FROM app.uitrol_voorbereiders WHERE id = $1`, [grantId]).catch(() => undefined);
    if (createdOwner) await sys.query(`DELETE FROM app.records WHERE id = $1`, [ownerId]).catch(() => undefined);
    if (prevStatus === undefined) delete process.env.OPDRACHT_STATUS_DIR; else process.env.OPDRACHT_STATUS_DIR = prevStatus;
    if (prevUploads === undefined) delete process.env.UPLOADS_DIR; else process.env.UPLOADS_DIR = prevUploads;
    rmSync(T, { recursive: true, force: true });
  }

  return einde();
}
