// UITROL-005 (А6): хибна критична тривога розсинхрону версій під час штатного встановлення (90–99%).
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checker } from './hulp/nep-google';
import { getPool } from '../../server/platform/pg';

export async function main(): Promise<number> {
  const { check, einde } = checker('uitrol-005-a6');
  const T = mkdtempSync(join(tmpdir(), 'mr-a6-'));
  const statusDir = join(T, 'status');
  const appRoot = join(T, 'srv');
  mkdirSync(join(statusDir, 'runs'), { recursive: true });
  mkdirSync(join(appRoot, 'releases'), { recursive: true });
  const prevStatus = process.env.OPDRACHT_STATUS_DIR;
  const prevRoot = process.env.UITROL_APP_ROOT;
  process.env.OPDRACHT_STATUS_DIR = statusDir;
  process.env.UITROL_APP_ROOT = appRoot;

  const sys = getPool('systeem');
  const RUN_OK = '20991210T090000Z-aaaa1111';
  const RUN_BEZIG = '20991210T092000Z-bbbb2222';

  try {
    const rA = join(appRoot, 'releases', '20991210-091000');
    const rB = join(appRoot, 'releases', '20991210-092000');
    mkdirSync(join(rA, 'dist-server'), { recursive: true });
    mkdirSync(join(rB, 'dist-server'), { recursive: true });
    writeFileSync(join(rA, 'UITROL-VERSIE'), '20991210-091000\n');
    writeFileSync(join(rB, 'UITROL-VERSIE'), '20991210-092000\n');
    symlinkSync(rB, join(appRoot, 'current')); // 90%: current вже перемкнуто на новий випуск

    // У БД є попередній завершений run 091000 та активний run 092000 зі станом 'bezig' (крок 90-97%)
    const t0 = Date.now() - 120_000;
    await sys.query(
      `INSERT INTO app.uitrol_runs (id, methode, versie, release, staat, stap, pct, gestart_op, bijgewerkt_op, geeindigd_op)
       VALUES
         ($1, 'passkey', '20991210-091000', '20991210-091000', 'klaar', 'klaar', 100, $2, $3, $3),
         ($4, 'passkey', '20991210-092000', '', 'bezig', 'installeren', 95, $5, now(), NULL)`,
      [RUN_OK, new Date(t0).toISOString(), new Date(t0 + 60_000).toISOString(), RUN_BEZIG, new Date(t0 + 90_000).toISOString()],
    );

    const { huidigeStand, _resetStand } = await import('../../backend/uitrol-bron');
    _resetStand();
    const stand = await huidigeStand({ vers: true, nu: Date.now() });
    const errors = stand.afwijkingen.filter((a) => a.bron === 'releasemap' && a.ernst === 'error');
    check('під час штатного перемикання (bezig на 90–99%) current→V2 проти runs→V1 НЕ дає ernst=error',
      errors.length === 0,
      `errors=${JSON.stringify(errors)}`);
  } finally {
    await sys.query(`DELETE FROM app.uitrol_runs WHERE id IN ($1, $2)`, [RUN_OK, RUN_BEZIG]).catch(() => undefined);
    if (prevStatus === undefined) delete process.env.OPDRACHT_STATUS_DIR; else process.env.OPDRACHT_STATUS_DIR = prevStatus;
    if (prevRoot === undefined) delete process.env.UITROL_APP_ROOT; else process.env.UITROL_APP_ROOT = prevRoot;
    rmSync(T, { recursive: true, force: true });
  }

  return einde();
}
