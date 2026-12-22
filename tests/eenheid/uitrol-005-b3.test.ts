// UITROL-005 (Б3): узгоджений порядок етапів (Файл → Завантаження → Перевірка → Схвалення → Встановлення),
// фіналізація останнього підетапу конвеєра, правильний вузол для gestopt, відсутність `|| true` та єдиний % прогресу.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { checker } from './hulp/nep-google';
import { conveyorStand, installerOnderdelen } from '../../src/uitrol/lopendeband-stand';
import { voortgangStand } from '../../src/uitrol/terminal-voortgang';
import type { Regel, Run } from '../../src/uitrol/typen';

const iso = (ms: number) => new Date(ms).toISOString();
const T0 = Date.parse('2026-12-10T10:00:00Z');
const mkRun = (extra: Partial<Run>): Run => ({
  id: 'r-b3',
  methode: 'passkey',
  versie: '20261210-100000',
  release: '',
  staat: 'bezig',
  stap: 'installeren',
  sub: '',
  pct: 80,
  code: '',
  uk: '',
  nl: '',
  stappen: [{ stap: 'ontvangen', staat: 'ok', pct: 5, tijd: iso(T0), uk: '', nl: '' }],
  voorstelId: 'v-b3',
  sha256: 'a'.repeat(64),
  bytes: 1,
  commit: '',
  voorbereider: '',
  goedgekeurdDoor: 'eigenaar',
  wijzigingen: '',
  wie: '',
  adres: '',
  logRegels: 0,
  gestart: iso(T0),
  bijgewerkt: iso(T0 + 60_000),
  geeindigd: '',
  ...extra,
} as Run);

export async function main(): Promise<number> {
  const { check, einde } = checker('uitrol-005-b3');

  // 1. Порядок кроків у Oplaad.tsx: Завантаження передує Перевірці (controle), а під час серверної перевірки actief === 'controle'
  const uploadTsx = readFileSync(resolve('src/uitrol/Oplaad.tsx'), 'utf8');
  const stappenIdxUpload = uploadTsx.indexOf("id: 'upload'");
  const stappenIdxControle = uploadTsx.indexOf("id: 'controle'");
  check('Oplaad.tsx: STAPPEN має порядок upload до controle (Файл → Завантаження → Перевірка → Схвалення → Встановлення)',
    stappenIdxUpload > 0 && stappenIdxControle > stappenIdxUpload && uploadTsx.includes('WIZARD_KETEN_ORDE'),
    `uploadIdx=${stappenIdxUpload}, controleIdx=${stappenIdxControle}`);

  check("Oplaad.tsx: під час серверної передперевірки (ghOvergang.knoop === 'controle' / voortgang === 100) actief === 'controle'",
    /inServerVoorcontrole\s*=\s*Boolean\([\s\S]{0,200}?ghOvergang\.knoop === 'controle'[\s\S]{0,250}?const actief:\s*StapId[\s\S]{0,200}?inServerVoorcontrole\s*\?\s*'controle'/.test(uploadTsx),
    'actief не перемикає на controle під час серверної передперевірки');

  // 2. LopendeBand.tsx: без `|| true` у kanOpen
  const convTsx = readFileSync(resolve('src/uitrol/LopendeBand.tsx'), 'utf8');
  check('LopendeBand.tsx: kanOpen не містить заглушки `|| true`',
    !/kanOpen[\s\S]{0,120}\|\|\s*true/.test(convTsx),
    'знайдено `|| true` у kanOpen');

  // 3. lopendeband-stand.ts: gestopt успадковує вузол останнього підкроку ('database'), а завершений run не лишає 'actief' у підкроках
  const logsStopDb: Regel[] = [
    { nr: 1, tijd: iso(T0 + 1000), niveau: 'info', tekst: '[installeer] stap: proef (44%)' },
    { nr: 2, tijd: iso(T0 + 2000), niveau: 'info', tekst: '[installeer] stap: backup (76%)' },
    { nr: 3, tijd: iso(T0 + 3000), niveau: 'info', tekst: '[installeer] stap: gestopt (76%)' },
  ];
  const ondStop = installerOnderdelen(logsStopDb, iso(T0 + 4000), T0 + 10_000);
  const kStop = conveyorStand({
    run: mkRun({ staat: 'mislukt', code: 'GESTOPT', pct: 76, geeindigd: iso(T0 + 4000) }),
    regels: logsStopDb,
    nieuweFlow: false,
    wachtend: 0,
    goedgekeurd: 0,
    nu: T0 + 10_000,
  });
  check("conveyorStand: зупинка під час backup/migraties позначає вузол 'database' як gestopt (не повертає назад на voorbereiding)",
    ondStop.find((o) => o.id === 'gestopt')?.knoop === 'database'
    && kStop.find((k) => k.id === 'database')?.stand === 'gestopt',
    JSON.stringify({ gestoptKnoop: ondStop.find((o) => o.id === 'gestopt')?.knoop, dbStand: kStop.find((k) => k.id === 'database')?.stand }));

  const kMislukt = conveyorStand({
    run: mkRun({ staat: 'mislukt', code: 'MIGRATIE', pct: 80, geeindigd: iso(T0 + 5000) }),
    regels: logsStopDb.slice(0, 2),
    nieuweFlow: false,
    wachtend: 0,
    goedgekeurd: 0,
    nu: T0 + 20_000,
  });
  const actieveOnderdelenNaEinde = kMislukt.flatMap((k) => k.onderdelen).filter((o) => o.stand === 'actief');
  check('conveyorStand: коли run.staat !== bezig, жоден підетап більше не крутиться зі станом actief',
    actieveOnderdelenNaEinde.length === 0,
    JSON.stringify(actieveOnderdelenNaEinde.map((o) => ({ id: o.id, stand: o.stand }))));

  // 4. terminal-voortgang.ts: при обрізанні журналу до останніх рядків або при свіжішому run.pct використовується run.pct, а не старий root 5%
  const runTrunc = mkRun({
    staat: 'bezig',
    stap: 'installeren',
    sub: 'migraties',
    pct: 86,
    stappen: [{ stap: 'ontvangen', staat: 'ok', pct: 5, tijd: iso(T0), uk: '', nl: '' }],
  });
  const tvTrunc = voortgangStand(runTrunc, [{ nr: 99, tijd: iso(T0 + 40_000), niveau: 'info', tekst: 'psql: notice' }], null, T0 + 50_000);
  const tvAhead = voortgangStand(
    mkRun({ staat: 'bezig', stap: 'installeren', pct: 74 }),
    [{ nr: 2, tijd: iso(T0 + 10_000), niveau: 'info', tekst: '[installeer] stap: npm (55%)' }],
    null,
    T0 + 50_000,
  );
  check('terminal-voortgang: при зникненні stap-рядків або відставанні логу показує єдиний актуальний run.pct замість старого 5%',
    tvTrunc?.pct === 86 && tvAhead?.pct === 74,
    JSON.stringify({ truncPct: tvTrunc?.pct, aheadPct: tvAhead?.pct }));

  return einde();
}