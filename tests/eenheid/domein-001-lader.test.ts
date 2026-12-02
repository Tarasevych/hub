// DOMEIN-001, Віха 2, частина 2.5 — модульні випробування наповнення сховища (server/platform/eigen-domein-lader.ts).
// DOMEIN-001, mijlpaal 2, deel 2.5 — eenheidstests voor het vullen van het register.
// Частина А — підставні джерела (без бази). Частина Б — справжня база PostgreSQL, якщо задано DATABASE_URL (інакше пропускається).
// Deel A — nepbronnen (zonder database). Deel B — echte PostgreSQL als DATABASE_URL gezet is (anders overgeslagen).
import { domainToASCII } from 'node:url';
import { EigenDomeinRegister, type RegisterInvoer } from '../../server/platform/eigen-domein-poort';
import { databaseBronnen, maakEigenDomeinLader, type LaderBronnen } from '../../server/platform/eigen-domein-lader';
import { closePool, getPool } from '../../server/platform/pg';

const resultaten: Array<{ naam: string; ok: boolean }> = [];
const check = (naam: string, ok: boolean, info = '') => { resultaten.push({ naam, ok }); console.log(`${ok ? 'OK  ' : 'FOUT'} ${naam}${info ? ` — ${info}` : ''}`); };
const A = (d: string) => domainToASCII(d);
const wacht = (ms: number) => new Promise((r) => setTimeout(r, ms));

const invoer = (ascii: string, unicode: string): RegisterInvoer => ({
  domein: { id: `d-${ascii}`, user_id: 'u1', domein_ascii: ascii, domein_unicode: unicode, routering_modus: 'A', taal_bundel: 'uk', status: 'actief', txt_bevestigd_op: '2026-11-30T10:00:00Z' },
  routes: [], mail: null,
});

export async function main() {
  // ---------------------------------------------------------------- Частина А · Deel A
  let vlag = false, domeinen: RegisterInvoer[] = [invoer(A('мійдомен.укр'), 'мійдомен.укр')], luisterAantal = 0, afgemeld = 0;
  let wijziging: (() => void) | null = null, fout: ((e: Error) => void) | null = null, leesFout = false, luisterFout = false;
  const bronnen: LaderBronnen = {
    leesVlag: async () => vlag,
    leesDomeinen: async () => { if (leesFout) throw new Error('kapot'); return domeinen; },
    luister: async (w, f) => { if (luisterFout) throw new Error('geen verbinding'); luisterAantal++; wijziging = w; fout = f; return async () => { afgemeld++; }; },
  };
  const reg = new EigenDomeinRegister();
  let poortVlag: boolean | null = null;
  const lader = maakEigenDomeinLader(reg, (aan) => { poortVlag = aan; }, bronnen, { debounceMs: 20, herverbindMs: 30 });

  await lader.ververs();
  check('A: vlag uit → poort uit, register leeg, niet luisteren', poortVlag === false && reg.aantalHosts === 0 && luisterAantal === 0);
  vlag = true;
  await lader.ververs();
  check('A: vlag aan → poort aan, hosts geladen, luistert', poortVlag === true && reg.zoek(A('пошта.мійдомен.укр')) !== null && luisterAantal === 1 && lader.stand().luistert);
  await lader.ververs();
  check('A: tweede verversing opent geen tweede luisteraar', luisterAantal === 1);

  domeinen = [...domeinen, invoer('voorbeeld.nl', 'voorbeeld.nl')];
  wijziging?.(); wijziging?.(); wijziging?.();
  await wacht(80);
  check('A: melding via LISTEN → register ververst (samengevoegd)', reg.zoek('voorbeeld.nl') !== null && lader.stand().domeinen === 2);

  leesFout = true;
  await lader.ververs();
  check('A: leesfout → poort uit en register leeg (geen verouderde kaart)', poortVlag === false && reg.aantalHosts === 0 && lader.stand().laatsteFout.startsWith('domeinen:'));
  leesFout = false;
  await lader.ververs();
  check('A: na herstel weer aan', poortVlag === true && reg.aantalHosts > 0);

  fout?.(new Error('VERBINDING_GESLOTEN'));
  check('A: verbroken luisteraar → afgemeld en niet meer luisterend', afgemeld === 1 && !lader.stand().luistert);
  await wacht(120);
  check('A: na 30 ms nieuwe poging → luistert weer', luisterAantal === 2 && lader.stand().luistert, JSON.stringify(lader.stand()));

  vlag = false;
  await lader.ververs();
  check('A: vlag weer uit → luisteraar afgemeld, register leeg', afgemeld === 2 && reg.aantalHosts === 0 && poortVlag === false);

  luisterFout = true; vlag = true;
  await lader.ververs();
  check('A: luisteren mislukt → poort toch aan (minuutlezing blijft reserve)', poortVlag === true && !lader.stand().luistert && lader.stand().laatsteFout.startsWith('luisteren:'));
  await lader.stop();
  luisterFout = false;

  // ---------------------------------------------------------------- Частина Б · Deel B
  if (!process.env.DATABASE_URL) {
    console.log('OVERGESLAGEN deel B: geen DATABASE_URL');
  } else {
    const pool = getPool('systeem');
    const token = `mr-domein-v1=${'A'.repeat(43)}`;
    const ascii = A('лабораторія-тест.укр');
    await pool.query('DELETE FROM app.eigen_domeinen WHERE domein_ascii = ANY($1)', [[ascii, 'wacht-test.nl']]);
    await pool.query("UPDATE app.feature_flags SET aan = true WHERE sleutel = 'eigen-domeinen-v1'");
    try {
      const { rows } = await pool.query(
        `INSERT INTO app.eigen_domeinen (user_id, ruimte, domein_ascii, domein_unicode, routering_modus, taal_bundel, verificatie_token, txt_bevestigd_op, status)
         VALUES ('test-gebruiker', 'prive', $1, 'лабораторія-тест.укр', 'B', 'uk', $2, now(), 'actief') RETURNING id::text`, [ascii, token]);
      const id = rows[0].id as string;
      await pool.query(`INSERT INTO app.eigen_domeinen (user_id, ruimte, domein_ascii, domein_unicode, verificatie_token) VALUES ('test-gebruiker', 'prive', 'wacht-test.nl', 'wacht-test.nl', $1)`, [token]);
      await pool.query(`INSERT INTO app.eigen_domein_mail_profiel (domein_id, user_id, ruimte, mta_sts_modus, mta_sts_mx) VALUES ($1, 'test-gebruiker', 'prive', 'testing', '["mx.voorbeeld-post.nl"]')`, [id]);

      const echteReg = new EigenDomeinRegister();
      let echteVlag = false;
      const echte = maakEigenDomeinLader(echteReg, (aan) => { echteVlag = aan; }, databaseBronnen(), { debounceMs: 50 });
      await echte.ververs();
      check('B: vlag uit de database gelezen (aan)', echteVlag === true);
      check('B: actief domein geladen, wachtend domein niet', echteReg.zoek(ascii) !== null && echteReg.zoek('wacht-test.nl') === null, JSON.stringify(echte.stand()));
      check('B: mta-sts-host aanwezig uit mailprofiel', echteReg.mtaStsVoor(`mta-sts.${ascii}`)?.mta_sts_modus === 'testing');
      check('B: modus B uit de database', echteReg.kaartVoor(ascii)?.modus === 'B');
      check('B: luistert via LISTEN', echte.stand().luistert);

      await pool.query(`INSERT INTO app.eigen_domein_routes (domein_id, user_id, ruimte, pad_voorvoegsel, doel_dienst) VALUES ($1, 'test-gebruiker', 'prive', '/листи', 'mail')`, [id]);
      await wacht(600);
      check('B: NOTIFY na nieuwe route → kaart ververst zonder handmatige aanroep', echteReg.kaartVoor(ascii)?.padNaarDienst['листи'] === 'mail', JSON.stringify(echteReg.kaartVoor(ascii)?.padNaarDienst));

      await pool.query("UPDATE app.eigen_domeinen SET status = 'opgeschort_gebruiker' WHERE id = $1", [id]);
      await wacht(600);
      check('B: NOTIFY na opschorting → domein uit het register', echteReg.zoek(ascii) === null);

      await pool.query("UPDATE app.feature_flags SET aan = false WHERE sleutel = 'eigen-domeinen-v1'");
      await echte.ververs();
      check('B: vlag uit in de database → poort uit, niet luisterend', echteVlag === false && !echte.stand().luistert);
      await echte.stop();
    } finally {
      await pool.query('DELETE FROM app.eigen_domeinen WHERE domein_ascii = ANY($1)', [[ascii, 'wacht-test.nl']]);
      await pool.query("UPDATE app.feature_flags SET aan = false WHERE sleutel = 'eigen-domeinen-v1'");
      await closePool();
    }
  }

  const mis = resultaten.filter((r) => !r.ok).length;
  console.log(`\n${resultaten.length - mis}/${resultaten.length} geslaagd (domein-001-lader)`);
  return mis ? 1 : 0;
}
