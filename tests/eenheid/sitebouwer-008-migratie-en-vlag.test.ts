// SITEBOUWER-008 (Трек 5A) — перевірка адитивної міграції 0384_sitebouwer_vnext_v1.sql,
// прапорця sitebouwer-vnext-v1 у shared/vlaggen.ts, прав у migrations/rechten.sql та мовного закону.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checker } from './hulp/nep-google';
import { SQL_RISICO } from '../../backend/uitrol-voorcontrole';
import {
  VLAG_REGELS,
  VLAG_UITLEG,
  valideerVlaggenCombinatie,
} from '../../shared/vlaggen';

const RU_LETTERS = /[\u0401\u0451\u042a\u044a\u042b\u044b\u042d\u044d]/;

const NIEUWE_TABELLEN = [
  'sitebouwer_blog_berichten',
  'sitebouwer_blog_reacties',
  'sitebouwer_automatiseringen',
  'sitebouwer_automatisering_runs',
  'sitebouwer_bezoeken_statistiek',
] as const;

export async function main(): Promise<number> {
  const { check, einde } = checker('sitebouwer-008-migratie-en-vlag');
  const wortel = process.cwd();

  const migratiePad = join(wortel, 'migrations', '0384_sitebouwer_vnext_v1.sql');
  const rechtenPad = join(wortel, 'migrations', 'rechten.sql');
  const vlaggenPad = join(wortel, 'shared', 'vlaggen.ts');
  const testPad = join(wortel, 'tests', 'eenheid', 'sitebouwer-008-migratie-en-vlag.test.ts');

  const migratieBestaat = existsSync(migratiePad);
  check('Міграція migrations/0384_sitebouwer_vnext_v1.sql існує', migratieBestaat);
  if (!migratieBestaat) return einde();

  const sql = readFileSync(migratiePad, 'utf8');
  const sqlZonderOpmerkingen = sql.replace(/--[^\n]*/g, '');

  // 1. Прапорець sitebouwer-vnext-v1 згідно з VLAG-001 (aan=false, standaard=false, omschrijving <= 300)
  const vlagMatch = /INSERT\s+INTO\s+app\.feature_flags\s*\([^)]+\)\s*VALUES\s*\(\s*'sitebouwer-vnext-v1'\s*,\s*'((?:[^']|'')*)'\s*,\s*(true|false)\s*,\s*(true|false)\s*\)\s*ON\s+CONFLICT\s*\(\s*sleutel\s*\)\s*DO\s+NOTHING/i.exec(sql);
  const omschrijving = vlagMatch ? vlagMatch[1].replace(/''/g, "'") : '';
  check(
    'Прапорець sitebouwer-vnext-v1 додається ідемпотентно з aan=false, standaard=false та omschrijving <= 300 символів',
    Boolean(vlagMatch)
      && vlagMatch?.[2]?.toLowerCase() === 'false'
      && vlagMatch?.[3]?.toLowerCase() === 'false'
      && omschrijving.length > 0
      && omschrijving.length <= 300,
    `omschrijving.length=${omschrijving.length}`,
  );

  // 2. Перевірка SQL_RISICO (адитивна та зворотно-сумісна міграція)
  const risicoTreffers = SQL_RISICO.filter(([re]) => re.test(sql)).map(([, , nl]) => nl);
  check(
    '0384_sitebouwer_vnext_v1.sql проходить перевірку SQL_RISICO (без руйнівних або перейменувальних команд)',
    risicoTreffers.length === 0,
    risicoTreffers.join(', '),
  );

  // 3. Адитивні колонки на наявних таблицях зі IF NOT EXISTS та DEFAULT
  const verwachteKolommen: Array<[string, string[]]> = [
    ['app.sitebouwer_sites', ['merk_tokens_json', 'aangepaste_code_json', 'robots_txt', 'privacy_instellingen_json']],
    ['app.sitebouwer_cms_collecties', ['dynamische_route']],
    ['app.sitebouwer_formulieren', ['voorwaardelijke_regels_json', 'voorbeeld_modus']],
    ['app.sitebouwer_media', ['map_pad', 'verwijderd_op', 'tags_json', 'focal_point_json', 'bewerkingen_json']],
    ['app.sitebouwer_redirects', ['is_prefix']],
  ];
  const ontbrekendeKolommen: string[] = [];
  for (const [tabel, kolommen] of verwachteKolommen) {
    const tabelEsc = tabel.replace('.', '\\.');
    const blokRe = new RegExp(`ALTER\\s+TABLE\\s+${tabelEsc}\\s+([\\s\\S]*?);`, 'gi');
    const blokken = [...sqlZonderOpmerkingen.matchAll(blokRe)].map((m) => m[1]).join('\n');
    for (const kol of kolommen) {
      const kolRe = new RegExp(`ADD\\s+COLUMN\\s+IF\\s+NOT\\s+EXISTS\\s+${kol}\\b`, 'i');
      if (!kolRe.test(blokken)) {
        ontbrekendeKolommen.push(`${tabel}.${kol}`);
      } else if (kol !== 'verwijderd_op') {
        const defRe = new RegExp(`ADD\\s+COLUMN\\s+IF\\s+NOT\\s+EXISTS\\s+${kol}\\b[^,;]*\\bDEFAULT\\b`, 'i');
        if (!defRe.test(blokken)) ontbrekendeKolommen.push(`${tabel}.${kol} (без DEFAULT)`);
      }
    }
  }
  check(
    'Усі 13 адитивних колонок додаються з IF NOT EXISTS і безпечними DEFAULT',
    ontbrekendeKolommen.length === 0,
    ontbrekendeKolommen.join(', '),
  );

  // 4. 5 нових таблиць + суворий FORCE RLS + REVOKE PUBLIC + політика (user_id, ruimte) + індекси
  const alleTabellenAanwezig = NIEUWE_TABELLEN.every((t) =>
    new RegExp(`CREATE\\s+TABLE\\s+IF\\s+NOT\\s+EXISTS\\s+app\\.${t}\\b`, 'i').test(sqlZonderOpmerkingen),
  );
  const alleRlsAan = NIEUWE_TABELLEN.every((t) =>
    new RegExp(`ALTER\\s+TABLE\\s+app\\.${t}\\s+ENABLE\\s+ROW\\s+LEVEL\\s+SECURITY`, 'i').test(sqlZonderOpmerkingen)
      && new RegExp(`ALTER\\s+TABLE\\s+app\\.${t}\\s+FORCE\\s+ROW\\s+LEVEL\\s+SECURITY`, 'i').test(sqlZonderOpmerkingen),
  );
  const allePolicies = NIEUWE_TABELLEN.every((t) =>
    new RegExp(
      `CREATE\\s+POLICY\\s+${t}_eigen\\s+ON\\s+app\\.${t}[\\s\\S]*?current_setting\\('app\\.user_id',\\s*true\\)[\\s\\S]*?current_setting\\('app\\.ruimte',\\s*true\\)`,
      'i',
    ).test(sqlZonderOpmerkingen),
  );
  const alleRevokePublic = NIEUWE_TABELLEN.every((t) =>
    sqlZonderOpmerkingen.includes(`app.${t}`) && /REVOKE\s+ALL\s+ON\s+TABLE[\s\S]*?FROM\s+PUBLIC/i.test(sqlZonderOpmerkingen),
  );
  const alleGrants = /GRANT\s+SELECT,\s*INSERT,\s*UPDATE,\s*DELETE\s+ON[\s\S]*?TO\s+mijnruimte_app/i.test(sqlZonderOpmerkingen)
    && /GRANT\s+SELECT,\s*INSERT,\s*UPDATE,\s*DELETE\s+ON[\s\S]*?TO\s+mijnruimte_system/i.test(sqlZonderOpmerkingen);
  const alleIndexen = NIEUWE_TABELLEN.every((t) =>
    new RegExp(`CREATE\\s+INDEX\\s+IF\\s+NOT\\s+EXISTS\\s+idx_sitebouwer_[a-z0-9_]+\\s+ON\\s+app\\.${t}\\b`, 'i').test(sqlZonderOpmerkingen),
  );
  check('Створено всі 5 нових таблиць app.sitebouwer_*', alleTabellenAanwezig);
  check('Для всіх 5 нових таблиць увімкнено ENABLE + FORCE ROW LEVEL SECURITY', alleRlsAan);
  check('Для всіх 5 нових таблиць задано RLS-політику за (app.user_id, app.ruimte)', allePolicies);
  check('Закрито доступ PUBLIC та надано DML ролям mijnruimte_app і mijnruimte_system', alleRevokePublic && alleGrants);
  check('Створено індекси idx_sitebouwer_* з IF NOT EXISTS для всіх 5 нових таблиць', alleIndexen);

  // 5. Приватність статистики: жодного ip_adres, лише лічильник унікальних хешованих сесій
  const heeftIpAdres = /ip_adres/i.test(sql);
  const heeftSessieHashTeller = /unieke_sessies_hash_teller\s+integer\s+NOT\s+NULL\s+DEFAULT\s+0/i.test(sqlZonderOpmerkingen);
  check(
    'Міграція не зберігає сирих ip_adres і використовує unieke_sessies_hash_teller',
    !heeftIpAdres && heeftSessieHashTeller,
  );

  // 6. Перевірка специфічних обмежень нових таблиць
  const constraintsOk =
    /UNIQUE\s*\(\s*site_id\s*,\s*slug\s*\)/i.test(sqlZonderOpmerkingen)
    && /status\s+text\s+NOT\s+NULL\s+DEFAULT\s+'concept'\s+CHECK\s*\(\s*status\s+IN\s*\(\s*'concept'\s*,\s*'gepubliceerd'\s*\)\s*\)/i.test(sqlZonderOpmerkingen)
    && /status\s+text\s+NOT\s+NULL\s+DEFAULT\s+'in_afwachting'\s+CHECK\s*\(\s*status\s+IN\s*\(\s*'in_afwachting'\s*,\s*'goedgekeurd'\s*,\s*'spam'\s*\)\s*\)/i.test(sqlZonderOpmerkingen)
    && /status\s+text\s+NOT\s+NULL\s+DEFAULT\s+'bezig'\s+CHECK\s*\(\s*status\s+IN\s*\(\s*'bezig'\s*,\s*'geslaagd'\s*,\s*'mislukt'\s*,\s*'overgeslagen'\s*\)\s*\)/i.test(sqlZonderOpmerkingen)
    && /apparaat\s+text\s+NOT\s+NULL\s+DEFAULT\s+'computer'\s+CHECK\s*\(\s*apparaat\s+IN\s*\(\s*'computer'\s*,\s*'tablet'\s*,\s*'telefoon'\s*\)\s*\)/i.test(sqlZonderOpmerkingen);
  check('CHECK-обмеження та UNIQUE(site_id, slug) нових таблиць відповідають специфікації', constraintsOk);

  // 7. Прапорець sitebouwer-vnext-v1 переведено у постійний код і вилучено з реєстру opruimen (ONTWERP-001, міграція 0392); базовий sitebouwer-v1 лишається активним
  const uitleg = VLAG_UITLEG['sitebouwer-v1'];
  const regel = VLAG_REGELS['sitebouwer-v1'];
  const opgeruimd = !('sitebouwer-vnext-v1' in VLAG_UITLEG) && !('sitebouwer-vnext-v1' in VLAG_REGELS);
  const uitlegOk = Boolean(
    opgeruimd
    && uitleg
    && uitleg.naam[0]?.trim() && uitleg.naam[1]?.trim()
    && uitleg.wat[0]?.trim() && uitleg.wat[1]?.trim()
    && uitleg.wanneer[0]?.trim() && uitleg.wanneer[1]?.trim()
    && uitleg.gevolg[0]?.trim() && uitleg.gevolg[1]?.trim(),
  );
  const comboZonder = valideerVlaggenCombinatie({ 'sitebouwer-hulp-v1': true, 'sitebouwer-v1': false });
  const comboMet = valideerVlaggenCombinatie({ 'sitebouwer-hulp-v1': true, 'sitebouwer-v1': true });
  check('sitebouwer-vnext-v1 прибрано з opruimen, а sitebouwer-v1 зареєстрований у VLAG_UITLEG із чистими двомовними описами uk/nl', uitlegOk);
  check(
    'sitebouwer-v1 у VLAG_REGELS керує залежними можливостями конструктора без залишків opruimen',
    Boolean(regel) && !comboZonder.ok && comboMet.ok,
  );

  // 8. Права у migrations/rechten.sql для всіх 5 нових таблиць
  const rechten = readFileSync(rechtenPad, 'utf8');
  const rechtenAppOk = NIEUWE_TABELLEN.every((t) =>
    new RegExp(`to_regclass\\('app\\.${t}'\\)\\s+IS\\s+NOT\\s+NULL[\\s\\S]{0,220}GRANT\\s+SELECT,\\s*INSERT,\\s*UPDATE,\\s*DELETE\\s+ON\\s+app\\.${t}\\s+TO\\s+mijnruimte_app`, 'i').test(rechten),
  );
  const rechtenSysOk = NIEUWE_TABELLEN.every((t) =>
    new RegExp(`to_regclass\\('app\\.${t}'\\)\\s+IS\\s+NOT\\s+NULL[\\s\\S]{0,220}GRANT\\s+SELECT,\\s*INSERT,\\s*UPDATE,\\s*DELETE\\s+ON\\s+app\\.${t}\\s+TO\\s+mijnruimte_system`, 'i').test(rechten),
  );
  check('migrations/rechten.sql надає ідемпотентні права для всіх 5 нових таблиць ролям mijnruimte_app і mijnruimte_system', rechtenAppOk && rechtenSysOk);

  // 9. Мовний закон (жодної забороненої літери з переліку RU_LETTERS)
  const gecontroleerdeBestanden = [migratiePad, rechtenPad, vlaggenPad, testPad];
  const metRuLetters = gecontroleerdeBestanden.filter((pad) => RU_LETTERS.test(readFileSync(pad, 'utf8')));
  check(
    'Жодної російської літери у всіх 4 файлах Треку 5A',
    metRuLetters.length === 0,
    metRuLetters.join(', '),
  );

  return einde();
}
