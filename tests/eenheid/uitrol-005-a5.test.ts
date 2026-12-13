// UITROL-005 (А5): 30-хвилинний фантом 'Завантаження з GitHub…' від webhook без auto-fetch та обірваних завантажень.
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checker } from './hulp/nep-google';
import { getPool } from '../../server/platform/pg';

export async function main(): Promise<number> {
  const { check, einde } = checker('uitrol-005-a5');
  const T = mkdtempSync(join(tmpdir(), 'mr-a5-'));
  const statusDir = join(T, 'status');
  mkdirSync(statusDir, { recursive: true });
  const prevStatus = process.env.OPDRACHT_STATUS_DIR;
  const prevWebhook = process.env.UITROL_GITHUB_WEBHOOK_GEHEIM;
  process.env.OPDRACHT_STATUS_DIR = statusDir;
  const webhookSecret = 'test-webhook-secret-a5-0123456789';
  process.env.UITROL_GITHUB_WEBHOOK_GEHEIM = webhookSecret;

  const sys = getPool('systeem');
  let ownerId = randomUUID();
  let createdOwner = false;
  const tag = `uitrol-20991210-0915`;
  const deliveryId = `deliv-a5-${randomBytes(4).toString('hex')}`;
  const repo = `Tarasevych/test-a5-${randomBytes(3).toString('hex')}`;
  let hadPrevSettings = false;
  let prevSettings: any = null;

  try {
    const existing = (await sys.query(`SELECT id FROM app.records WHERE tbl = 'users' AND data->>'role' = 'owner' LIMIT 1`)).rows[0];
    if (existing) {
      ownerId = String(existing.id);
    } else {
      createdOwner = true;
      await sys.query(`INSERT INTO app.records (id, tbl, data) VALUES ($1, 'users', $2::jsonb)`, [ownerId, JSON.stringify({ email: `owner-a5-${randomBytes(3).toString('hex')}@example.invalid`, role: 'owner', status: 'approved' })]);
    }
    prevSettings = (await sys.query(`SELECT * FROM app.uitrol_github_instellingen WHERE eigenaar_id = $1`, [ownerId])).rows[0] || null;
    hadPrevSettings = Boolean(prevSettings);
    await sys.query(
      `INSERT INTO app.uitrol_github_instellingen (eigenaar_id, repo, webhook_aan, webhook_auto_ophalen)
       VALUES ($1, $2, true, false)
       ON CONFLICT (eigenaar_id) DO UPDATE SET repo = $2, webhook_aan = true, webhook_auto_ophalen = false`,
      [ownerId, repo],
    );

    const { verwerkGithubUitrolWebhook } = await import('../../backend/uitrol-github-ontvangen');
    const { achtergrondStand } = await import('../../backend/uitrol-goedkeuring');

    // 1. Webhook без auto-fetch не повинен створювати 'ontvangen'-фантом у githubBezig
    const payload = JSON.stringify({
      action: 'published',
      repository: { full_name: repo },
      release: { id: 9912345, tag_name: tag, draft: false },
    });
    const sig = 'sha256=' + createHmac('sha256', webhookSecret).update(payload, 'utf8').digest('hex');
    const res = await verwerkGithubUitrolWebhook({
      gebeurtenis: 'release',
      leveringId: deliveryId,
      handtekening: sig,
      rauwLichaam: payload,
    });
    check('webhook з вимкненим автозавантаженням повертає ok', Boolean(res.ok), JSON.stringify(res));

    const ghRow = (await sys.query(`SELECT status, fout_code FROM app.uitrol_github_ontvangen WHERE user_id = $1 AND tag = $2 ORDER BY aangemaakt_op DESC LIMIT 1`, [ownerId, tag])).rows[0];
    const ag1 = await achtergrondStand(ownerId);
    check('webhook без auto-fetch зберігає status != ontvangen і githubBezig порожній',
      ghRow?.status === 'overgeslagen' && ag1.githubBezig.length === 0,
      `status=${ghRow?.status} fout_code=${ghRow?.fout_code} githubBezig=${JSON.stringify(ag1.githubBezig)}`);

    // 2. Осиротілий запис 'ontvangen' віком 10 хв (без активного worker у пам'яті) НЕ потрапляє в githubBezig
    await sys.query(
      `INSERT INTO app.uitrol_github_ontvangen (user_id, ruimte, bron, repo, tag, versie, release_id, status, bijgewerkt_op)
       VALUES ($1, 'technisch', 'handmatig', $2, 'uitrol-20991210-0916', '20991210-091600', 0, 'ontvangen', now() - interval '10 minutes')`,
      [ownerId, repo],
    );
    const ag2 = await achtergrondStand(ownerId);
    check('осиротілий запис status=ontvangen (10 хв без процесу в пам’яті) очищується й не дає фантом githubBezig',
      ag2.githubBezig.length === 0,
      `githubBezig=${JSON.stringify(ag2.githubBezig)}`);
  } finally {
    await sys.query(`DELETE FROM app.uitrol_github_ontvangen WHERE user_id = $1 AND repo = $2`, [ownerId, repo]).catch(() => undefined);
    await sys.query(`DELETE FROM app.uitrol_github_webhook_leveringen WHERE delivery_id = $1`, [deliveryId]).catch(() => undefined);
    if (hadPrevSettings && prevSettings) {
      await sys.query(`UPDATE app.uitrol_github_instellingen SET repo = $2, webhook_aan = $3, webhook_auto_ophalen = $4 WHERE eigenaar_id = $1`, [ownerId, prevSettings.repo, prevSettings.webhook_aan, prevSettings.webhook_auto_ophalen]).catch(() => undefined);
    } else {
      await sys.query(`DELETE FROM app.uitrol_github_instellingen WHERE eigenaar_id = $1 AND repo = $2`, [ownerId, repo]).catch(() => undefined);
    }
    if (createdOwner) await sys.query(`DELETE FROM app.records WHERE id = $1`, [ownerId]).catch(() => undefined);
    if (prevStatus === undefined) delete process.env.OPDRACHT_STATUS_DIR; else process.env.OPDRACHT_STATUS_DIR = prevStatus;
    if (prevWebhook === undefined) delete process.env.UITROL_GITHUB_WEBHOOK_GEHEIM; else process.env.UITROL_GITHUB_WEBHOOK_GEHEIM = prevWebhook;
    rmSync(T, { recursive: true, force: true });
  }

  return einde();
}
