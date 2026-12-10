// PROACTIEF-002 (10.12.2026) — strikte RLS op de vijf tabellen van de Proactieve AI-assistent (migratie 0380).
// Bewijst met een wegwerp-PG (DATABASE_URL_APP = mijnruimte_app onder RLS):
//   1. ENABLE én FORCE RLS op alle vijf tabellen, één beleid zonder uitzondering voor de beheerder;
//   2. een tweede gebruiker ziet, wijzigt en verwijdert NIETS van de eerste, in geen enkele tabel, en kan niets op diens naam schrijven;
//   3. zonder app.user_id ziet de app-rol niets;
//   4. ruimte is altijd «prive» (technisch wordt geweigerd);
//   5. «Завжди» = verloopt_op NULL wordt bewaard; er is geen plafond op de termijn, alleen samenhang («altijd» ⇔ geen einde);
//   6. parameters van een voorstel alleen als v1./dek1.-geheimschrift;
//   7. geen code in backend/proactief/ raakt de systeempool aan (die heeft BYPASSRLS): alleen opslag.ts via alsGebruiker.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { checker } from './hulp/nep-google';

const TABELLEN = ['proactief_instelling', 'proactief_regel', 'proactief_toestemming', 'proactief_journaal', 'proactief_voorstel'] as const;

export async function main(): Promise<number> {
  const { check, einde } = checker('proactief-rls-20261210');

  // 7 (zonder database): statische controle van de broncode.
  const map = join(process.cwd(), 'backend/proactief');
  const bestanden = existsSync(map) ? readdirSync(map).filter((f) => f.endsWith('.ts')) : [];
  const overtreders = bestanden.filter((f) => {
    const s = readFileSync(join(map, f), 'utf8');
    return /getPool\s*\(|alsSysteem\s*\(|opts\s*:\s*\{\s*systeem|systeem\s*:\s*true/.test(s);
  });
  // Eén uitzondering: kandidaten.ts leest met de systeemrol ALLEEN app.records (welke accounts goedgekeurd zijn), nooit app.proactief_*.
  const echteOvertreders = overtreders.filter((f) => f !== 'kandidaten.ts');
  check('geen bestand in backend/proactief/ gebruikt getPool(…), alsSysteem(…) of { systeem: true } (BYPASSRLS), behalve kandidaten.ts', echteOvertreders.length === 0, echteOvertreders.join(', '));
  const kand = existsSync(join(map, 'kandidaten.ts')) ? readFileSync(join(map, 'kandidaten.ts'), 'utf8').split('\n').filter((l) => !l.trim().startsWith('//')).join('\n') : '';
  check('kandidaten.ts raakt met de systeemrol geen tabel van de assistent (alleen app.records)', !/proactief_/.test(kand) && (!kand || /app\.records/.test(kand)));
  const migratie = readFileSync(join(process.cwd(), 'migrations/0380_proactief_v1.sql'), 'utf8');
  const zonderCommentaar = migratie.split('\n').filter((l) => !l.trim().startsWith('--')).join('\n');
  check('migratie 0380 kent geen uitzondering «current_user <> mijnruimte_app» (buiten commentaar)', !/current_user\s*<>/i.test(zonderCommentaar));

  if (!process.env.DATABASE_URL_APP) { console.log('OVERGESLAGEN proactief-rls (integratie): geen DATABASE_URL_APP'); return einde(); }
  const sys = new pg.Client({ connectionString: process.env.DATABASE_URL_SYSTEM || process.env.DATABASE_URL });
  const app = new pg.Client({ connectionString: process.env.DATABASE_URL_APP });
  await sys.connect(); await app.connect();
  const A = 'rls-a-' + randomUUID(), B = 'rls-b-' + randomUUID();
  try {
    // 1
    const r1 = await sys.query("SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'app' AND c.relname = ANY($1)", [TABELLEN]);
    check('alle vijf tabellen: ENABLE en FORCE RLS', r1.rows.length === 5 && r1.rows.every((r) => r.relrowsecurity && r.relforcerowsecurity));
    const r2 = await sys.query("SELECT tablename, qual, with_check FROM pg_policies WHERE schemaname = 'app' AND tablename = ANY($1)", [TABELLEN]);
    check('per tabel precies één beleid, zonder uitzondering voor een rol', r2.rows.length === 5 && r2.rows.every((r) => /huidige_gebruiker/.test(r.qual) && !/current_user/.test(String(r.qual) + String(r.with_check))));

    const alsGebr = async <T>(uid: string, fn: () => Promise<T>): Promise<T> => {
      await app.query('BEGIN');
      try {
        await app.query("SELECT set_config('app.user_id', $1, true)", [uid]);
        const out = await fn();
        await app.query('COMMIT');
        return out;
      } catch (e) { await app.query('ROLLBACK'); throw e; }
    };
    const fout = async (fn: () => Promise<unknown>): Promise<string> => { try { await fn(); return ''; } catch (e) { return String((e as { code?: string }).code || (e as Error).message); } };

    // Rijen van A (als A, via de app-rol).
    const ids = await alsGebr(A, async () => {
      await app.query("INSERT INTO app.proactief_instelling (user_id) VALUES ($1)", [A]);
      const regel = (await app.query("INSERT INTO app.proactief_regel (user_id, soort, bronnen) VALUES ($1, 'prijs-mail', '[\"mail:x\"]') RETURNING id", [A])).rows[0].id as string;
      const altijd = (await app.query("INSERT INTO app.proactief_toestemming (user_id, bron, recht, termijn, verloopt_op) VALUES ($1, 'agenda:k1', 'agenda.verplaatsen', 'altijd', NULL) RETURNING id, verloopt_op", [A])).rows[0];
      await app.query("INSERT INTO app.proactief_journaal (user_id, soort, samenvatting) VALUES ($1, 'controle', '[\"т\",\"t\"]')", [A]);
      await app.query("INSERT INTO app.proactief_voorstel (user_id, regel_id, soort, bron, bron_sleutel, titel, samenvatting, risico, parameters, hash, status, verloopt_op) VALUES ($1, $2, 'agenda.verplaatsen', 'agenda:k1', 'k1', '[\"\",\"\"]', '[\"\",\"\"]', 'hoog', 'v1.abc', repeat('a', 64), 'wacht-op-eigenaar', now() + interval '7 days')", [A, regel]);
      return { regel, altijd };
    });
    // 5
    check('«Завжди»: termijn altijd met verloopt_op NULL wordt bewaard', ids.altijd.verloopt_op === null);
    const ver = await fout(() => alsGebr(A, () => app.query("INSERT INTO app.proactief_toestemming (user_id, bron, recht, termijn, verloopt_op) VALUES ($1, 'mail:m1', 'lezen.koppen', '30d', now() + interval '3650 days')", [A])));
    check('geen plafond: een termijn van 30d met een einde ver weg wordt niet door een CHECK begrensd', ver === '');
    const samen = await fout(() => alsGebr(A, () => app.query("INSERT INTO app.proactief_toestemming (user_id, bron, recht, termijn, verloopt_op) VALUES ($1, 'mail:m2', 'lezen.koppen', 'altijd', now())", [A])));
    check('samenhang: «altijd» met een einde wordt geweigerd (Завжди kan niets verbergen)', samen === '23514');
    // 6
    const klaar = await fout(() => alsGebr(A, () => app.query("INSERT INTO app.proactief_voorstel (user_id, regel_id, soort, bron, bron_sleutel, titel, samenvatting, risico, parameters, hash, status, verloopt_op) VALUES ($1, $2, 'mail.concept', 'mail:x', 'k2', '[\"\",\"\"]', '[\"\",\"\"]', 'midden', '{\"aan\":\"x\"}', repeat('a', 64), 'wacht-op-eigenaar', now())", [A, ids.regel])));
    check('parameters in klare tekst worden geweigerd (alleen v1./dek1.)', klaar === '23514');
    // 4
    const tech = await fout(() => alsGebr(A, () => app.query("INSERT INTO app.proactief_journaal (user_id, ruimte, soort, samenvatting) VALUES ($1, 'technisch', 'controle', '[\"\",\"\"]')", [A])));
    check('ruimte technisch wordt geweigerd', tech === '23514' || tech === '42501');

    // 2
    for (const t of TABELLEN) {
      const zicht = await alsGebr(B, () => app.query(`SELECT count(*)::int AS n FROM app.${t}`));
      const upd = await alsGebr(B, () => app.query(`UPDATE app.${t} SET user_id = user_id WHERE user_id = $1`, [A]));
      const del = await alsGebr(B, () => app.query(`DELETE FROM app.${t} WHERE user_id = $1`, [A]));
      check(`${t}: B ziet 0 rijen, wijzigt 0 en verwijdert 0 van A`, zicht.rows[0].n === 0 && upd.rowCount === 0 && del.rowCount === 0);
    }
    const opNaam = await fout(() => alsGebr(B, () => app.query("INSERT INTO app.proactief_journaal (user_id, soort, samenvatting) VALUES ($1, 'controle', '[\"\",\"\"]')", [A])));
    check('B kan niets op naam van A schrijven (WITH CHECK)', opNaam === '42501');
    const steel = await fout(() => alsGebr(A, () => app.query("UPDATE app.proactief_regel SET user_id = $2 WHERE user_id = $1", [A, B])));
    check('A kan een rij niet aan B geven (WITH CHECK bij UPDATE)', steel === '42501');
    // 3
    await app.query('BEGIN');
    const leeg = await app.query('SELECT count(*)::int AS n FROM app.proactief_toestemming');
    await app.query('COMMIT');
    check('zonder app.user_id ziet de app-rol niets', leeg.rows[0].n === 0);
    const eigen = await alsGebr(A, () => app.query('SELECT count(*)::int AS n FROM app.proactief_toestemming'));
    check('A ziet zijn eigen rijen wel', eigen.rows[0].n >= 2);
  } finally {
    for (const t of TABELLEN) await sys.query(`DELETE FROM app.${t} WHERE user_id = ANY($1)`, [[A, B]]).catch(() => undefined);
    await app.end(); await sys.end();
  }
  return einde();
}
