// UITROL-005 (А2): гонка застарілого status.json при повторному схваленні тієї ж версії.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { randomBytes, randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checker } from './hulp/nep-google';
import { getPool } from '../../server/platform/pg';

export async function main(): Promise<number> {
  const { check, einde } = checker('uitrol-005-a2');
  const T = mkdtempSync(join(tmpdir(), 'mr-a2-'));
  const statusDir = join(T, 'status');
  const uploadsDir = join(T, 'uploads');
  mkdirSync(statusDir, { recursive: true });
  mkdirSync(join(uploadsDir, 'uitrol-voorstellen'), { recursive: true });
  const prevStatus = process.env.OPDRACHT_STATUS_DIR;
  const prevUploads = process.env.UPLOADS_DIR;
  process.env.OPDRACHT_STATUS_DIR = statusDir;
  process.env.UPLOADS_DIR = uploadsDir;

  const sys = getPool('systeem');
  let ownerId = randomUUID();
  let createdOwner = false;
  let grantId = '';
  const vid = randomUUID();

  try {
    const existing = (await sys.query(`SELECT id, data->>'email' AS email FROM app.records WHERE tbl = 'users' AND data->>'role' = 'owner' LIMIT 1`)).rows[0];
    let ownerEmail = `owner-a2-${randomBytes(3).toString('hex')}@example.invalid`;
    if (existing) {
      ownerId = String(existing.id);
      ownerEmail = String(existing.email || ownerEmail);
    } else {
      createdOwner = true;
      await sys.query(`INSERT INTO app.records (id, tbl, data) VALUES ($1, 'users', $2::jsonb)`, [ownerId, JSON.stringify({ email: ownerEmail, role: 'owner', status: 'approved' })]);
    }
    const g = await sys.query(
      `INSERT INTO app.uitrol_voorbereiders (soort, onderwerp, account_id, label, gegeven_door, verloopt_op)
       VALUES ('account', $1, $1, 'TestA2', 'test', now() + interval '1 day') RETURNING id`,
      [ownerId],
    );
    grantId = String(g.rows[0].id);

    // Попередня спроба тієї ж версії завершилася помилкою 60 секунд тому (застарілий status.json).
    const nu = Date.now();
    writeFileSync(join(statusDir, 'status.json'), JSON.stringify({
      staat: 'mislukt',
      code: 'INSTALLATIE_MISLUKT',
      versie: '20991210-090300',
      methode: 'passkey',
      uk: 'Стара невдала спроба',
      nl: 'Oude mislukte poging',
      tijd: new Date(nu - 60_000).toISOString(),
    }));

    // Щойно повторно схвалено ту саму версію (beslist_op = зараз)
    await sys.query(
      `INSERT INTO app.uitrol_voorstellen (id, versie, status, bytes, sha256, voorbereider_id, voorbereider_label, account_id, beslist_op, beslist_door)
       VALUES ($1, '20991210-090300', 'goedgekeurd', 100, $2, $3, 'TestA2', $4, $5, $6)`,
      [vid, 'c'.repeat(64), grantId, ownerId, new Date(nu).toISOString(), ownerEmail],
    );

    const { synchroniseer } = await import('../../backend/uitrol-goedkeuring');
    await synchroniseer(true);

    const rij = (await sys.query(`SELECT status, uitkomst_code FROM app.uitrol_voorstellen WHERE id = $1`, [vid])).rows[0];
    check('застарілий status.json (tijd < beslist_op) НЕ закриває щойно повторно схвалену пропозицію тієї ж версії',
      rij?.status === 'goedgekeurd',
      `status=${rij?.status} code=${rij?.uitkomst_code}`);
  } finally {
    await sys.query(`DELETE FROM app.uitrol_voorstellen WHERE id = $1`, [vid]).catch(() => undefined);
    if (grantId) await sys.query(`DELETE FROM app.uitrol_voorbereiders WHERE id = $1`, [grantId]).catch(() => undefined);
    if (createdOwner) await sys.query(`DELETE FROM app.records WHERE id = $1`, [ownerId]).catch(() => undefined);
    if (prevStatus === undefined) delete process.env.OPDRACHT_STATUS_DIR; else process.env.OPDRACHT_STATUS_DIR = prevStatus;
    if (prevUploads === undefined) delete process.env.UPLOADS_DIR; else process.env.UPLOADS_DIR = prevUploads;
    rmSync(T, { recursive: true, force: true });
  }

  return einde();
}
