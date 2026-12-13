// UITROL-005 (А1): synchroniseer() закриває пропозицію через status.json, не викликаючи meldGeinstalleerd / meldMislukt.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { randomBytes, randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checker } from './hulp/nep-google';
import { getPool } from '../../server/platform/pg';
import { registreerMelder } from '../../backend/melder';

export async function main(): Promise<number> {
  const { check, einde } = checker('uitrol-005-a1');
  const T = mkdtempSync(join(tmpdir(), 'mr-a1-'));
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
  let ownerEmail = '';
  let grantId = '';
  const vid1 = randomUUID();
  const vid2 = randomUUID();

  const meldingen: Array<{ wie: string; soort: string; titel: string; tekst: string }> = [];
  try {
    const existing = (await sys.query(`SELECT id, data->>'email' AS email FROM app.records WHERE tbl = 'users' AND data->>'role' = 'owner' LIMIT 1`)).rows[0];
    if (existing) {
      ownerId = String(existing.id);
      ownerEmail = String(existing.email || 'owner@example.invalid');
    } else {
      createdOwner = true;
      ownerEmail = `owner-a1-${randomBytes(3).toString('hex')}@example.invalid`;
      await sys.query(`INSERT INTO app.records (id, tbl, data) VALUES ($1, 'users', $2::jsonb)`, [ownerId, JSON.stringify({ email: ownerEmail, role: 'owner', status: 'approved' })]);
    }
    const g = await sys.query(
      `INSERT INTO app.uitrol_voorbereiders (soort, onderwerp, account_id, label, gegeven_door, verloopt_op)
       VALUES ('account', $1, $1, 'TestA1', 'test', now() + interval '1 day') RETURNING id`,
      [ownerId],
    );
    grantId = String(g.rows[0].id);

    registreerMelder(async (wie, _e, soort, titel, tekst) => {
      meldingen.push({ wie, soort, titel, tekst });
    });

    const { synchroniseer } = await import('../../backend/uitrol-goedkeuring');

    // Сценарій 1: status.json каже 'klaar' без рядків у stappen.jsonl → synchroniseer() закриває пропозицію, але МАЄ надіслати сповіщення
    await sys.query(
      `INSERT INTO app.uitrol_voorstellen (id, versie, status, bytes, sha256, voorbereider_id, voorbereider_label, account_id, beslist_op, beslist_door)
       VALUES ($1, '20991210-090100', 'goedgekeurd', 100, $2, $3, 'TestA1', $4, now() - interval '1 minute', $5)`,
      [vid1, 'a'.repeat(64), grantId, ownerId, ownerEmail],
    );
    writeFileSync(join(statusDir, 'status.json'), JSON.stringify({
      staat: 'klaar',
      code: 'OK',
      versie: '20991210-090100',
      methode: 'passkey',
      uk: 'Встановлено успішно',
      nl: 'Succesvol geïnstalleerd',
      tijd: new Date().toISOString(),
    }));

    await synchroniseer(true);

    const st1 = (await sys.query(`SELECT status FROM app.uitrol_voorstellen WHERE id = $1`, [vid1])).rows[0]?.status;
    const okMelding = meldingen.find((m) => m.soort === 'uitrol' && m.titel.includes('20991210-090100'));
    check('synchroniseer() (klaar у status.json) закриває пропозицію І доставляє meldGeinstalleerd',
      st1 === 'geinstalleerd' && Boolean(okMelding),
      `status=${st1} meldingen=${JSON.stringify(meldingen)}`);

    // Сценарій 2: status.json каже 'mislukt' → synchroniseer() МАЄ надіслати meldMislukt
    meldingen.length = 0;
    await sys.query(
      `INSERT INTO app.uitrol_voorstellen (id, versie, status, bytes, sha256, voorbereider_id, voorbereider_label, account_id, beslist_op, beslist_door)
       VALUES ($1, '20991210-090200', 'goedgekeurd', 100, $2, $3, 'TestA1', $4, now() - interval '1 minute', $5)`,
      [vid2, 'b'.repeat(64), grantId, ownerId, ownerEmail],
    );
    writeFileSync(join(statusDir, 'status.json'), JSON.stringify({
      staat: 'mislukt',
      code: 'INSTALLATIE_MISLUKT',
      versie: '20991210-090200',
      methode: 'passkey',
      uk: 'Помилка збірки',
      nl: 'Bouwen mislukt',
      tijd: new Date().toISOString(),
    }));

    await synchroniseer(true);

    const st2 = (await sys.query(`SELECT status FROM app.uitrol_voorstellen WHERE id = $1`, [vid2])).rows[0]?.status;
    const foutMelding = meldingen.find((m) => m.soort === 'uitrol.mislukt' && m.titel.includes('20991210-090200'));
    check('synchroniseer() (mislukt у status.json) закриває пропозицію І доставляє meldMislukt',
      st2 === 'mislukt' && Boolean(foutMelding),
      `status=${st2} meldingen=${JSON.stringify(meldingen)}`);
  } finally {
    registreerMelder(async () => undefined);
    await sys.query(`DELETE FROM app.uitrol_voorstellen WHERE id IN ($1, $2)`, [vid1, vid2]).catch(() => undefined);
    if (grantId) await sys.query(`DELETE FROM app.uitrol_voorbereiders WHERE id = $1`, [grantId]).catch(() => undefined);
    if (createdOwner) await sys.query(`DELETE FROM app.records WHERE id = $1`, [ownerId]).catch(() => undefined);
    if (prevStatus === undefined) delete process.env.OPDRACHT_STATUS_DIR; else process.env.OPDRACHT_STATUS_DIR = prevStatus;
    if (prevUploads === undefined) delete process.env.UPLOADS_DIR; else process.env.UPLOADS_DIR = prevUploads;
    rmSync(T, { recursive: true, force: true });
  }

  return einde();
}
