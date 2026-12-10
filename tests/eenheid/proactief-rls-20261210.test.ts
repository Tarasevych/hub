// PROACTIEF-002 (10.12.2026, herzien voor 0383) — strikte RLS op de twee EIGEN tabellen van ПАІ (proactief_instelling, proactief_regel)
// en de gedeelde diensten die de parallelle tabellen vervangen (app.ai_grants voor toestemmingen, app.ai_bevestiging voor voorstellen,
// app.audit voor het journaal). Bewijst met een wegwerp-PG (DATABASE_URL_APP = mijnruimte_app onder RLS):
//   1. ENABLE én FORCE RLS op beide eigen tabellen, één beleid zonder uitzondering voor de beheerder;
//   2. de parallelle tabellen proactief_toestemming, proactief_voorstel en proactief_journaal bestaan NIET meer (0383);
//   3. een tweede gebruiker ziet, wijzigt en verwijdert NIETS van de eerste in de eigen tabellen. (app.ai_bevestiging is een bestaande
//      dienst die met de systeemrol en een user_id-filter in backend/ai-bevestiging.ts werkt; de app-rol heeft er GEEN rechten op — ook dat wordt bewezen);
//   4. zonder app.user_id ziet de app-rol niets; ruimte «technisch» wordt geweigerd;
//   5. ai_bevestiging: «чекає власника» voor proactief.* mag hoogstens 7 dagen (+1 min) open staan, andere soorten hoogstens 31 minuten;
//      parameters alleen als v1./dek1.-geheimschrift; bron_sleutel is uniek per mens (geen dubbele voorstellen);
//   6. geen code in backend/proactief/ raakt de systeempool aan (die heeft BYPASSRLS), behalve kandidaten.ts (alleen app.records).
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { checker } from './hulp/nep-google';

const TABELLEN = ['proactief_instelling', 'proactief_regel'] as const;
const WEG = ['proactief_toestemming', 'proactief_voorstel', 'proactief_journaal'] as const;
const H = 'a'.repeat(64);

export async function main(): Promise<number> {
  const { check, einde } = checker('proactief-rls-20261210');

  const map = join(process.cwd(), 'backend/proactief');
  const bestanden = existsSync(map) ? readdirSync(map).filter((f) => f.endsWith('.ts')) : [];
  const overtreders = bestanden.filter((f) => /getPool\s*\(|alsSysteem\s*\(|opts\s*:\s*\{\s*systeem|systeem\s*:\s*true/.test(readFileSync(join(map, f), 'utf8')));
  const echteOvertreders = overtreders.filter((f) => f !== 'kandidaten.ts');
  check('geen bestand in backend/proactief/ gebruikt getPool(…), alsSysteem(…) of { systeem: true } (BYPASSRLS), behalve kandidaten.ts', echteOvertreders.length === 0, echteOvertreders.join(', '));
  const kand = existsSync(join(map, 'kandidaten.ts')) ? readFileSync(join(map, 'kandidaten.ts'), 'utf8').split('\n').filter((l) => !l.trim().startsWith('//')).join('\n') : '';
  check('kandidaten.ts raakt met de systeemrol geen tabel van de assistent (alleen app.records)', !/proactief_/.test(kand) && (!kand || /app\.records/.test(kand)));
  const zonderCommentaar = (f: string) => readFileSync(join(process.cwd(), 'migrations', f), 'utf8').split('\n').filter((l) => !l.trim().startsWith('--')).join('\n');
  check('migratie 0380 kent geen uitzondering «current_user <> mijnruimte_app» (buiten commentaar)', !/current_user\s*<>/i.test(zonderCommentaar('0380_proactief_v1.sql')));
  check('migratie 0380 maakt geen parallelle tabel voor toestemmingen, voorstellen of journaal', !WEG.some((t) => new RegExp('CREATE TABLE[^;]*' + t, 'i').test(zonderCommentaar('0380_proactief_v1.sql'))));
  const code = bestanden.map((f) => readFileSync(join(map, f), 'utf8').split('\n').filter((l) => !l.trim().startsWith('//') && !l.trim().startsWith('*')).join('\n')).join('\n');
  check('geen code in backend/proactief/ verwijst nog naar een parallelle tabel', !WEG.some((t) => code.includes('app.' + t)));

  if (!process.env.DATABASE_URL_APP) { console.log('OVERGESLAGEN proactief-rls (integratie): geen DATABASE_URL_APP'); return einde(); }
  const sys = new pg.Client({ connectionString: process.env.DATABASE_URL_SYSTEM || process.env.DATABASE_URL });
  const app = new pg.Client({ connectionString: process.env.DATABASE_URL_APP });
  await sys.connect(); await app.connect();
  const A = 'rls-a-' + randomUUID(), B = 'rls-b-' + randomUUID();
  try {
    const r1 = await sys.query("SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'app' AND c.relname = ANY($1)", [TABELLEN]);
    check('beide eigen tabellen: ENABLE en FORCE RLS', r1.rows.length === 2 && r1.rows.every((r) => r.relrowsecurity && r.relforcerowsecurity));
    const r2 = await sys.query("SELECT tablename, qual, with_check FROM pg_policies WHERE schemaname = 'app' AND tablename = ANY($1)", [TABELLEN]);
    check('per eigen tabel precies één beleid, zonder uitzondering voor een rol', r2.rows.length === 2 && r2.rows.every((r) => /huidige_gebruiker/.test(r.qual) && !/current_user/.test(String(r.qual) + String(r.with_check))));
    const weg = await sys.query('SELECT ' + WEG.map((t) => "to_regclass('app." + t + "') AS " + t).join(', '));
    check('0383: de parallelle tabellen bestaan niet meer', WEG.every((t) => weg.rows[0][t] === null), JSON.stringify(weg.rows[0]));

    const alsGebr = async <T>(uid: string, fn: () => Promise<T>): Promise<T> => {
      await app.query('BEGIN');
      try { await app.query("SELECT set_config('app.user_id', $1, true)", [uid]); const out = await fn(); await app.query('COMMIT'); return out; }
      catch (e) { await app.query('ROLLBACK'); throw e; }
    };
    const fout = async (fn: () => Promise<unknown>): Promise<string> => { try { await fn(); return ''; } catch (e) { return String((e as { code?: string }).code || (e as Error).message); } };
    const bev = (uid: string, soort: string, termijn: string, extra = "'v1.abc', NULL") =>
      sys.query("INSERT INTO app.ai_bevestiging (id, user_id, agent, klant, soort, risico, parameters, bron_sleutel, hash, verloopt_op) VALUES (gen_random_uuid(), $1, 'proactief', 'ПАІ', $2, 'hoog', " + extra + ", $3, now() + interval '" + termijn + "') RETURNING id", [uid, soort, H]);

    const ids = await alsGebr(A, async () => {
      await app.query("INSERT INTO app.proactief_instelling (user_id) VALUES ($1)", [A]);
      const regel = (await app.query("INSERT INTO app.proactief_regel (user_id, soort, bronnen) VALUES ($1, 'prijs-mail', '[\"mail:x\"]') RETURNING id", [A])).rows[0].id as string;
      const b = (await bev(A, 'proactief.agenda-verplaatsen', '7 days', "'v1.abc', 'agenda:k1:e1'")).rows[0].id as string;
      return { regel, b };
    });
    // 5
    check('proactief.*: «чекає власника» 7 dagen wordt bewaard', !!ids.b);
    check('proactief.*: 8 dagen wordt door de CHECK geweigerd (geen verborgen langere wachttijd)', (await fout(() => (bev(A, 'proactief.mail-concept', '8 days')))) === '23514');
    check('andere soorten blijven op hoogstens 31 minuten (1 uur wordt geweigerd)', (await fout(() => (bev(A, 'mail.verzenden', '1 hour')))) === '23514');
    check('parameters in klare tekst worden geweigerd (alleen v1./dek1.)', (await fout(() => (bev(A, 'proactief.mail-concept', '1 day', "'{\"aan\":\"x\"}', NULL")))) === '23514');
    check('bron_sleutel uniek per mens: hetzelfde voorstel kan niet twee keer open staan', (await fout(() => (bev(A, 'proactief.agenda-verplaatsen', '1 day', "'v1.abc', 'agenda:k1:e1'")))) === '23505');
    check('dezelfde bron_sleutel bij een andere mens mag wel', (await fout(() => (bev(B, 'proactief.agenda-verplaatsen', '1 day', "'v1.abc', 'agenda:k1:e1'")))) === '');
    // 4
    const tech = await fout(() => alsGebr(A, () => app.query("INSERT INTO app.proactief_regel (user_id, ruimte, soort, bronnen) VALUES ($1, 'technisch', 'prijs-mail', '[]')", [A])));
    check('ruimte technisch wordt geweigerd', tech === '23514' || tech === '42501');
    // 3
    for (const t of TABELLEN) {
      const zicht = await alsGebr(B, () => app.query('SELECT count(*)::int AS n FROM app.' + t + ' WHERE user_id = $1', [A]));
      const upd = await alsGebr(B, () => app.query('UPDATE app.' + t + ' SET user_id = user_id WHERE user_id = $1', [A]));
      const del = await alsGebr(B, () => app.query('DELETE FROM app.' + t + ' WHERE user_id = $1', [A]));
      check(t + ': B ziet 0 rijen, wijzigt 0 en verwijdert 0 van A', zicht.rows[0].n === 0 && upd.rowCount === 0 && del.rowCount === 0);
    }
    const opNaam = await fout(() => alsGebr(B, () => app.query("INSERT INTO app.proactief_regel (user_id, soort, bronnen) VALUES ($1, 'prijs-mail', '[]')", [A])));
    check('B kan niets op naam van A schrijven (WITH CHECK)', opNaam === '42501');
    const steel = await fout(() => alsGebr(A, () => app.query("UPDATE app.proactief_regel SET user_id = $2 WHERE user_id = $1", [A, B])));
    check('A kan een rij niet aan B geven (WITH CHECK bij UPDATE)', steel === '42501');
    await app.query('BEGIN');
    const leeg = await app.query('SELECT (SELECT count(*) FROM app.proactief_regel)::int + (SELECT count(*) FROM app.proactief_instelling)::int AS n');
    await app.query('COMMIT');
    check('zonder app.user_id ziet de app-rol niets in de eigen tabellen', leeg.rows[0].n === 0);
    check('de app-rol heeft geen enkel recht op app.ai_bevestiging (alleen de dienst zelf schrijft erin)', (await fout(() => alsGebr(A, () => app.query('SELECT 1 FROM app.ai_bevestiging LIMIT 1')))) === '42501');
    const eigen = await sys.query("SELECT count(*)::int AS n FROM app.ai_bevestiging WHERE user_id = $1 AND soort LIKE 'proactief.%'", [A]);
    check('het voorstel van A staat in de gedeelde wachtrij', eigen.rows[0].n === 1);
  } finally {
    for (const t of [...TABELLEN, 'ai_bevestiging']) await sys.query('DELETE FROM app.' + t + ' WHERE user_id = ANY($1)', [[A, B]]).catch(() => undefined);
    await app.end(); await sys.end();
  }
  return einde();
}
