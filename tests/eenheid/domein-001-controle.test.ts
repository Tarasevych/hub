// DOMEIN-001, Віха 2, частина 2.6 — модульні випробування перевірки DNS TXT (backend/eigen-domein-controle.ts).
// DOMEIN-001, mijlpaal 2, deel 2.6 — eenheidstests voor de DNS-TXT-controle.
// Частина Б працює на справжній базі, якщо задано DATABASE_URL; DNS завжди підставний. · Deel B op een echte database; DNS altijd nep.
import { readFileSync } from 'node:fs';
import { domainToASCII } from 'node:url';
import {
  TXT_ONTBREEKT, besluitVoor, bevestigingsNaam, databaseControleBronnen, eigenDomeinControleRonde, txtBevatToken, type ControleRij,
} from '../../backend/eigen-domein-controle';
import { closePool, getPool } from '../../server/platform/pg';

const resultaten: Array<{ naam: string; ok: boolean }> = [];
const check = (naam: string, ok: boolean, info = '') => { resultaten.push({ naam, ok }); console.log(`${ok ? 'OK  ' : 'FOUT'} ${naam}${info ? ` — ${info}` : ''}`); };
const TOKEN = `mr-domein-v1=${'b'.repeat(43)}`;
const rij = (o: Partial<ControleRij>): ControleRij => ({ id: '1', domein_ascii: 'voorbeeld.nl', status: 'wacht_op_txt', verificatie_token: TOKEN, tls_laatste_fout: '', ...o });

export async function main() {
  check('bevestigingsnaam', bevestigingsNaam('xn--j1amh.nl') === '_mijnruimte-bevestiging.xn--j1amh.nl');
  check('TXT: exact token gevonden', txtBevatToken([['v=spf1 -all'], [TOKEN]], TOKEN));
  check('TXT: token in delen gesplitst (255-grens)', txtBevatToken([[TOKEN.slice(0, 20), TOKEN.slice(20)]], TOKEN));
  check('TXT: ander token niet', !txtBevatToken([[`mr-domein-v1=${'c'.repeat(43)}`]], TOKEN));
  check('TXT: token als deel van langere tekst niet', !txtBevatToken([[`x ${TOKEN}`]], TOKEN));
  check('TXT: ongeldig token in database nooit geldig', !txtBevatToken([['kort']], 'kort'));

  check('besluit: wacht + gevonden → activeren', besluitVoor(rij({}), true).actie === 'activeren');
  check('besluit: wacht + niet gevonden → niets', besluitVoor(rij({}), false).actie === 'niets');
  check('besluit: actief + niet gevonden → fout_zetten (geen uitschakeling)', besluitVoor(rij({ status: 'actief' }), false).actie === 'fout_zetten');
  check('besluit: actief + niet gevonden, fout al gezet → niets', besluitVoor(rij({ status: 'actief', tls_laatste_fout: TXT_ONTBREEKT }), false).actie === 'niets');
  check('besluit: actief + weer gevonden → fout_wissen', besluitVoor(rij({ status: 'actief', tls_laatste_fout: TXT_ONTBREEKT }), true).actie === 'fout_wissen');
  check('besluit: DNS-storing → niets', besluitVoor(rij({}), null).actie === 'niets' && besluitVoor(rij({ status: 'actief' }), null).actie === 'niets');

  const toegepast: string[] = [];
  const nep = (vlag: boolean, txt: Record<string, string[][] | Error>) => ({
    vlagAan: async () => vlag,
    leesDomeinen: async () => [rij({ id: 'a', domein_ascii: 'a.nl' }), rij({ id: 'b', domein_ascii: 'b.nl' }), rij({ id: 'c', domein_ascii: 'c.nl', status: 'actief' }), rij({ id: 'd', domein_ascii: 'd.nl', status: 'actief' })],
    zoekTxt: async (naam: string) => { const v = txt[naam]; if (v instanceof Error) throw v; return v ?? []; },
    pasToe: async (b: { id: string; actie: string }) => { toegepast.push(`${b.id}:${b.actie}`); },
  });
  const uitR = await eigenDomeinControleRonde(nep(false, {}));
  check('ronde: vlag uit → overgeslagen, niets toegepast', uitR.overgeslagen === 'VLAG_UIT' && toegepast.length === 0);
  const fout = (code: string) => Object.assign(new Error(code), { code });
  const r = await eigenDomeinControleRonde(nep(true, {
    [bevestigingsNaam('a.nl')]: [[TOKEN]], [bevestigingsNaam('b.nl')]: fout('ESERVFAIL'),
    [bevestigingsNaam('c.nl')]: fout('ENOTFOUND'), [bevestigingsNaam('d.nl')]: [[TOKEN]],
  }));
  check('ronde: a geactiveerd, b DNS-storing, c fout gezet, d ongewijzigd', toegepast.join(',') === 'a:activeren,c:fout_zetten' && r.geactiveerd === 1 && r.fouten === 1 && r.dnsFouten === 1 && r.gecontroleerd === 4, JSON.stringify({ toegepast, r }));
  check('ronde: antwoord bevat geen domeinen of tokens', !JSON.stringify(r).includes('.nl') && !JSON.stringify(r).includes('mr-domein'));

  const cron = JSON.parse(readFileSync('cron.json', 'utf8')) as Array<{ name: string; handler: string }>;
  check('cron.json: taak eigen-domein-controle → eigenDomeinControleCron', cron.some((c) => c.name === 'eigen-domein-controle' && c.handler === 'eigenDomeinControleCron'));
  const timer = readFileSync('deploy/mijn-ruimte-domein-controle.timer', 'utf8');
  check('timer: start mijn-ruimte-cron@eigen-domein-controle.service', timer.includes('Unit=mijn-ruimte-cron@eigen-domein-controle.service'));
  check('sjabloon mijn-ruimte-cron@.service heeft RestrictSUIDSGID=no (B-009)', readFileSync('deploy/mijn-ruimte-cron@.service', 'utf8').includes('RestrictSUIDSGID=no'));
  const installeer = readFileSync('deploy/installeer-app.sh', 'utf8');
  const timers = /^TIMERS=\(([^)]*)\)/m.exec(installeer)?.[1] ?? '';
  check('timer staat NIET in TIMERS (niet automatisch ingeschakeld)', timers.length > 0 && !timers.includes('mijn-ruimte-domein-controle.timer'));

  if (!process.env.DATABASE_URL) {
    console.log('OVERGESLAGEN deel B: geen DATABASE_URL');
  } else {
    const pool = getPool('systeem');
    const ascii = domainToASCII('перевірка-txt.укр');
    await pool.query('DELETE FROM app.eigen_domeinen WHERE domein_ascii = $1', [ascii]);
    await pool.query("UPDATE app.feature_flags SET aan = true WHERE sleutel = 'eigen-domeinen-v1'");
    try {
      await pool.query(`INSERT INTO app.eigen_domeinen (user_id, ruimte, domein_ascii, domein_unicode, verificatie_token) VALUES ('test-gebruiker', 'prive', $1, 'перевірка-txt.укр', $2)`, [ascii, TOKEN]);
      const echt = databaseControleBronnen();
      const bronnen = { ...echt, zoekTxt: async (naam: string) => (naam === bevestigingsNaam(ascii) ? [[TOKEN]] : []) };
      await eigenDomeinControleRonde(bronnen);
      const { rows } = await pool.query('SELECT status, txt_bevestigd_op, tls_status FROM app.eigen_domeinen WHERE domein_ascii = $1', [ascii]);
      check('B: wachtend domein met token → actief, txt_bevestigd_op gezet, tls gereed', rows[0]?.status === 'actief' && rows[0]?.txt_bevestigd_op !== null && rows[0]?.tls_status === 'gereed_voor_uitgifte', JSON.stringify(rows[0]));
      await eigenDomeinControleRonde({ ...echt, zoekTxt: async () => { throw Object.assign(new Error('x'), { code: 'ENODATA' }); } });
      const na = await pool.query('SELECT status, tls_laatste_fout FROM app.eigen_domeinen WHERE domein_ascii = $1', [ascii]);
      check('B: token verdwenen → blijft actief, tls_laatste_fout = TXT_ONTBREEKT', na.rows[0]?.status === 'actief' && na.rows[0]?.tls_laatste_fout === TXT_ONTBREEKT);
    } finally {
      await pool.query('DELETE FROM app.eigen_domeinen WHERE domein_ascii = $1', [ascii]);
      await pool.query("UPDATE app.feature_flags SET aan = false WHERE sleutel = 'eigen-domeinen-v1'");
      await closePool();
    }
  }

  const mis = resultaten.filter((x) => !x.ok).length;
  console.log(`\n${resultaten.length - mis}/${resultaten.length} geslaagd (domein-001-controle)`);
  return mis ? 1 : 0;
}
