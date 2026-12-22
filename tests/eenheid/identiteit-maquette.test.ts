// IDENTITEIT-007 / IDENTITEIT-016: перевірка остаточного видалення застарілого макета центру облікового запису («Макет»),
// його генераторів і стилів при збереженні історичної цілісності міграцій бази даних і всіх 13 розділів.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { VLAG_UITLEG } from '../../shared/vlaggen';
import { IDENTITEIT_TABS } from '../../src/identiteit/identiteit-tabbladen';
import { checker } from './hulp/nep-google';

export async function main(): Promise<number> {
  const { check, einde } = checker('identiteit-maquette');
  const pagina = readFileSync('src/identiteit/IdentiteitAccountPagina.tsx', 'utf8');
  const weergave = readFileSync('src/InstellingencentrumWeergave.tsx', 'utf8');
  const app = readFileSync('src/VerenigdDienstApp.tsx', 'utf8');
  const registratie = JSON.parse(readFileSync('scripts/plaatsing-vaste-elementen.json', 'utf8')) as { toegestaan: { sleutel: string; reden: string }[] };

  check('компоненти, двигун, таблиці стилів і генератори старого «Макета» ідентичності повністю видалені',
    !existsSync('src/identiteit/maquette') &&
    !existsSync('scripts/identiteit-maquette') &&
    !existsSync('src/identiteit/IdentiteitKlassiekMaquette.tsx') &&
    !existsSync('src/identiteit/identiteit-klassiek-maquette.css') &&
    !existsSync('src/identiteit/VormgevingKiezer.tsx') &&
    !existsSync('src/identiteit/identiteit-vormgeving.ts'));

  check('реєстр закріплених елементів більше не містить селекторів вилучених таблиць identiteit-atelier.css та maquette-stijlen.css',
    !registratie.toegestaan.some((t) => t.sleutel.startsWith('src/identiteit/identiteit-atelier.css') || t.sleutel.startsWith('src/identiteit/maquette/')));

  check('VerenigdDienstApp більше не слухає застарілу подію GA_NAAR_DIENST від вилученого макета',
    !app.includes('GA_NAAR_DIENST'));

  check('IdentiteitAccountPagina має лише єдиний узгоджений вигляд для всіх 13 розділів і передає відомості користувача з облікового запису',
    IDENTITEIT_TABS.length === 13 &&
    !pagina.includes('<IdentiteitMaquette') &&
    !pagina.includes('<IdentiteitAtelier') &&
    !pagina.includes('<IdentiteitKlassiekMaquette') &&
    !pagina.includes('VormgevingKiezer') &&
    weergave.includes('gebruiker={{naam:p.user.name,foto:p.user.picture'));

  check('словник прапорців зберігає двомовне пояснення історичного прапорця identiteit-account-maquette для архіву',
    Boolean(VLAG_UITLEG['identiteit-account-maquette']) && VLAG_UITLEG['identiteit-account-maquette'].gevolg.every((t) => t.length > 40));

  const migratie = readFileSync('migrations/0200_identiteit_account_maquette.sql', 'utf8');
  check('міграція 0200 залишається незмінною та безпечною в історії міграцій',
    migratie.includes("'identiteit-account-maquette'") &&
    /INSERT INTO app\.feature_flags \(sleutel, omschrijving, aan, standaard\)/.test(migratie) &&
    /false, false\)\s*ON CONFLICT \(sleutel\) DO NOTHING;/.test(migratie));

  const schema = readFileSync('migrations/0038_feature_flags.sql', 'utf8');
  const grens = Number(/char_length\(omschrijving\) <= (\d+)/.exec(schema)?.[1] ?? 0);
  const omschrijvingen = (sql: string): string[] => {
    const uit: string[] = [];
    for (const blok of sql.matchAll(/INSERT INTO app\.feature_flags\s*\(([^)]*)\)\s*VALUES\s*\(((?:[^;']|'(?:[^']|'')*')*)\)/gi)) {
      const kolommen = blok[1].split(',').map((k) => k.trim());
      const waarden = [...blok[2].matchAll(/'((?:[^']|'')*)'/g)].map((w) => w[1].replace(/''/g, "'"));
      const i = kolommen.indexOf('omschrijving');
      if (i >= 0 && waarden[i] !== undefined) uit.push(waarden[i]);
    }
    return uit;
  };
  const eigen = omschrijvingen(migratie);
  check('опис перемикача в міграції 0200 вкладається в межу схеми (CHECK char_length ≤ ' + grens + ')',
    grens > 0 && eigen.length === 1 && [...eigen[0]].length <= grens && eigen[0].includes(' | '));
  const teLang = readdirSync('migrations').filter((n) => n.endsWith('.sql')).flatMap((n) => omschrijvingen(readFileSync('migrations/' + n, 'utf8')).filter((o) => [...o].length > grens).map((o) => n + ' (' + [...o].length + ')'));
  check('жодна міграція не вставляє опис перемикача довший за межу схеми', teLang.length === 0, teLang.join(', '));

  return einde();
}
