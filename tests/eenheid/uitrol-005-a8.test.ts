// UITROL-005 (А8): конфлікти flock, залишковий stop.json, витоки .deel/tar.gz,
// фоновий таймер синхронізації у server/start.ts та підтримка 'besluit' у parseRootGebeurtenissen.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { checker } from './hulp/nep-google';
import { getPool } from '../../server/platform/pg';
import * as kern from '../../deploy/goedkeuring/webauthn-kern.mjs';
import { bevestig, nieuwePasskey, registreer } from './hulp/nep-toegangssleutel';

const BASH = process.platform === 'win32' && existsSync('C:\\Program Files\\Git\\bin\\bash.exe')
  ? 'C:\\Program Files\\Git\\bin\\bash.exe'
  : 'bash';

export async function main(): Promise<number> {
  const { check, einde } = checker('uitrol-005-a8');

  // 1. deploy/gitops/gitops-ophalen.sh тримає flock НАВКОЛО виконання ${cmd[@]}, не `flock ... true`
  const gitops = readFileSync(resolve('deploy/gitops/gitops-ophalen.sh'), 'utf8');
  check('gitops-ophalen.sh тримає UITROL_LOCK / INSTALLEER_LOCK навколо самої команди встановлення (а не flock true)',
    !gitops.includes('flock -w 2700 "$INSTALLEER_LOCK" true')
    && /UITROL_LOCK/.test(gitops)
    && !gitops.includes('\r\n')
    && spawnSync(BASH, ['-n', resolve('deploy/gitops/gitops-ophalen.sh')], { encoding: 'utf8' }).status === 0,
    'досі використовує `flock -w 2700 ... true` або не тримає UITROL_LOCK');

  // 2. deploy/opdracht/mijn-ruimte-opdracht.sh блокує або відмовляє через UITROL_LOCK під час terugdraaien
  const opdracht = readFileSync(resolve('deploy/opdracht/mijn-ruimte-opdracht.sh'), 'utf8');
  check('mijn-ruimte-opdracht.sh бере UITROL_LOCK при terugdraaien',
    /terugdraaien\)[\s\S]*?(UITROL_LOCK|mijn-ruimte-uitrol\.lock)/.test(opdracht)
    && !opdracht.includes('\r\n')
    && spawnSync(BASH, ['-n', resolve('deploy/opdracht/mijn-ruimte-opdracht.sh')], { encoding: 'utf8' }).status === 0,
    'terugdraaien не перевіряє UITROL_LOCK');

  // 3. deploy/uitrol/mijn-ruimte-uitrol.sh afsluiten() пише статус і прибирає inbox навіть до встановлення RUN
  const uitrol = readFileSync(resolve('deploy/uitrol/mijn-ruimte-uitrol.sh'), 'utf8');
  check('mijn-ruimte-uitrol.sh afsluiten() обробляє збій і чистить inbox також коли RUN ще порожній за наявності NAAM',
    /afsluiten\(\)[\s\S]*?(NAAM:-|"AFGEBROKEN")[\s\S]*?\[\s*-n\s+"\$\{RUN:-\}"\s*\]\s*\|\|\s*\[\s*-n\s+"\$\{NAAM:-\}"\s*\]/.test(uitrol)
    || /if \[ "\$AFGEROND" -ne 1 \] && \{ \[ -n "\$\{RUN:-\}" \] \|\| \[ -n "\$\{NAAM:-\}" \]; \}/.test(uitrol),
    'afsluiten() пропускає запис і очищення inbox коли RUN порожній');

  // 4. server/start.ts запускає періодичну синхронізацію станів розгортання поза /live
  const startTs = readFileSync(resolve('server/start.ts'), 'utf8');
  check('server/start.ts має періодичний фоновий таймер для synchroniseer() з backend/uitrol-goedkeuring',
    startTs.includes('synchroniseer') && startTs.includes('uitrol-goedkeuring'),
    'server/start.ts не планує фоновий виклик synchroniseer()');

  // 5. backend/server-beheer.ts parseRootGebeurtenissen пропускає bron === "besluit"
  const { parseRootGebeurtenissen } = await import('../../backend/server-beheer');
  const evtBesluit = JSON.stringify({
    id: '20261210T080000000000Z-abcd1234',
    tijd: '2026-12-10T08:00:00.000Z',
    bron: 'besluit',
    code: 'BESLUIT_OK',
    niveau: 'info',
    uk: 'Рішення підтверджено',
    nl: 'Besluit bevestigd',
    tag: '20261210-080000',
  });
  check('parseRootGebeurtenissen приймає bron === "besluit"',
    parseRootGebeurtenissen(evtBesluit).length === 1,
    `повернуто ${parseRootGebeurtenissen(evtBesluit).length} подій замість 1`);

  // 6. Live DB + FS перевірка: grantIntrekken видаляє .deel, а goedkeuren() прибирає старий stop.json
  const T = mkdtempSync(join(tmpdir(), 'mr-a8-'));
  const prevUploads = process.env.UPLOADS_DIR;
  const prevInbox = process.env.GOEDKEUR_INBOX;
  const prevSleutels = process.env.GOEDKEUR_SLEUTELS;
  const prevRechten = process.env.MCP_RECHTEN_PAD;
  const prevStatus = process.env.OPDRACHT_STATUS_DIR;
  const uploads = join(T, 'uploads');
  const inbox = join(T, 'goedkeur-inbox');
  const statusDir = join(T, 'status');
  mkdirSync(join(uploads, 'uitrol-voorstellen'), { recursive: true });
  mkdirSync(inbox, { recursive: true });
  mkdirSync(statusDir, { recursive: true });
  const pk = nieuwePasskey();
  const reg = kern.verifieerRegistratie({ ...registreer(pk, 'c'), verwachteUitdaging: 'c', rpId: 'tarasevych.com', origins: ['https://admin.tarasevych.com'] });
  if (!reg.ok) throw new Error('passkey reg');
  const sleutel = { credentialId: reg.credentialId, alg: reg.alg, jwk: reg.jwk, label: 'test', vingerafdruk: reg.vingerafdruk, toegevoegd: new Date().toISOString(), door: 'test' };
  const sleutelsPad = join(T, 'goedkeur-passkeys.json');
  const rechtenPad = join(T, 'mcp-rechten.json');
  writeFileSync(sleutelsPad, JSON.stringify({ versie: 1, rpId: 'tarasevych.com', origins: ['https://admin.tarasevych.com'], sleutels: [sleutel] }));
  writeFileSync(rechtenPad, JSON.stringify({ uitrol: true, 'passkey-goedkeuring': true }));

  process.env.UPLOADS_DIR = uploads;
  process.env.GOEDKEUR_INBOX = inbox;
  process.env.GOEDKEUR_SLEUTELS = sleutelsPad;
  process.env.MCP_RECHTEN_PAD = rechtenPad;
  process.env.OPDRACHT_STATUS_DIR = statusDir;

  const sys = getPool('systeem');
  let ownerId = randomUUID();
  let createdOwner = false;
  const helperId = randomUUID();
  const vDeelId = randomUUID();
  const vGoedId = randomUUID();
  let grantId = '';
  try {
    const existingOwner = (await sys.query(`SELECT id, data->>'email' AS email FROM app.records WHERE tbl = 'users' AND data->>'role' = 'owner' LIMIT 1`)).rows[0];
    let email = `owner-a8-${randomBytes(3).toString('hex')}@example.invalid`;
    if (existingOwner) {
      ownerId = String(existingOwner.id);
      email = String(existingOwner.email || email);
    } else {
      createdOwner = true;
      await sys.query(`INSERT INTO app.records (id, tbl, data) VALUES ($1, 'users', $2::jsonb)`, [ownerId, JSON.stringify({ email, role: 'owner', status: 'active' })]);
    }
    const helperEmail = `helper-a8-${randomBytes(3).toString('hex')}@example.invalid`;
    await sys.query(
      `INSERT INTO app.records (id, tbl, data) VALUES ($1, 'users', $2::jsonb)`,
      [helperId, JSON.stringify({ ownerId, email: helperEmail, role: 'user', status: 'approved' })],
    );
    const { grantGeven, grantIntrekken, goedkeurUitdaging, goedkeuren } = await import('../../backend/uitrol-goedkeuring');
    const g = await grantGeven({ id: ownerId, email }, { soort: 'account', onderwerp: helperEmail, dagen: 1, reden: 'Тест А8 очищення файлів' });
    grantId = g.id;

    // Засіяти uploaden-пропозицію + .deel файл
    await sys.query(
      `INSERT INTO app.uitrol_voorstellen (id, versie, status, bytes, sha256, ontvangen, voorbereider_id, voorbereider_label, account_id)
       VALUES ($1, '20261210-080100', 'uploaden', 100, $2, 10, $3, 'helper', $4)`,
      [vDeelId, 'a'.repeat(64), grantId, ownerId],
    );
    const deelPad = join(uploads, 'uitrol-voorstellen', `${vDeelId}.tar.gz.deel`);
    writeFileSync(deelPad, 'partial-bytes');

    await grantIntrekken({ id: ownerId, email }, grantId, { reden: 'Відкликання для перевірки А8' });
    check('grantIntrekken видаляє залишковий .deel файл скасованих uploaden-пропозицій',
      !existsSync(deelPad),
      `файл лишився: ${deelPad}`);

    // Засіяти wait-op-goedkeuring пропозицію + старий stop.json у inbox
    const pakketInhalt = Buffer.from('fake-tar-gz-for-a8');
    const pakketSha = createHash('sha256').update(pakketInhalt).digest('hex');
    writeFileSync(join(uploads, 'uitrol-voorstellen', `${vGoedId}.tar.gz`), pakketInhalt);
    await sys.query(
      `INSERT INTO app.uitrol_voorstellen (id, versie, status, bytes, sha256, ontvangen, voorbereider_id, voorbereider_label, account_id, voorcontrole)
       VALUES ($1, '20991210-080200', 'wacht-op-goedkeuring', $2, $3, $2, $4, 'helper', $5, '{"ok":true,"controles":[{"id":"risico","niveau":"ok"}]}'::jsonb)`,
      [vGoedId, pakketInhalt.length, pakketSha, grantId, ownerId],
    );
    const stopPad = join(inbox, 'stop.json');
    writeFileSync(stopPad, JSON.stringify({ doel: 'stoppen', versie: '20991210-080200', tijd: new Date().toISOString(), door: email, reden: 'stale stop' }));

    const uit = await goedkeurUitdaging({ id: ownerId, email }, vGoedId, true);
    await goedkeuren({ id: ownerId, email }, {
      id: vGoedId,
      uitdagingId: uit.uitdagingId,
      assertie: bevestig(pk, uit.publicKey.challenge),
      risicoBevestigd: true,
    });
    check('goedkeuren() видаляє залишковий stop.json з goedkeur-inbox перед записом нового схвалення',
      !existsSync(stopPad),
      'stop.json лишився в goedkeur-inbox після нового goedkeuren()');
  } finally {
    await sys.query(`DELETE FROM app.uitrol_voorstellen WHERE id IN ($1, $2)`, [vDeelId, vGoedId]).catch(() => undefined);
    if (grantId) await sys.query(`DELETE FROM app.uitrol_voorbereiders WHERE id = $1`, [grantId]).catch(() => undefined);
    await sys.query(`DELETE FROM app.audit WHERE actor_id = $1 OR user_id = $1`, [helperId]).catch(() => undefined);
    await sys.query(`DELETE FROM app.notifications WHERE user_id = $1`, [helperId]).catch(() => undefined);
    if (createdOwner) {
      await sys.query(`DELETE FROM app.audit WHERE actor_id = $1 OR user_id = $1`, [ownerId]).catch(() => undefined);
      await sys.query(`DELETE FROM app.notifications WHERE user_id = $1`, [ownerId]).catch(() => undefined);
      await sys.query(`DELETE FROM app.records WHERE id = $1`, [ownerId]).catch(() => undefined);
    }
    await sys.query(`DELETE FROM app.records WHERE id = $1`, [helperId]).catch(() => undefined);
    if (prevUploads === undefined) delete process.env.UPLOADS_DIR; else process.env.UPLOADS_DIR = prevUploads;
    if (prevInbox === undefined) delete process.env.GOEDKEUR_INBOX; else process.env.GOEDKEUR_INBOX = prevInbox;
    if (prevSleutels === undefined) delete process.env.GOEDKEUR_SLEUTELS; else process.env.GOEDKEUR_SLEUTELS = prevSleutels;
    if (prevRechten === undefined) delete process.env.MCP_RECHTEN_PAD; else process.env.MCP_RECHTEN_PAD = prevRechten;
    if (prevStatus === undefined) delete process.env.OPDRACHT_STATUS_DIR; else process.env.OPDRACHT_STATUS_DIR = prevStatus;
    rmSync(T, { recursive: true, force: true });
  }

  return einde();
}
