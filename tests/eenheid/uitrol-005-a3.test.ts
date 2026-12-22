// UITROL-005 (А3): єдиний канонічний контракт фаз, підкроків, міток і монотонних відсотків без відкату 42%→5% та 98%→97%.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { checker } from './hulp/nep-google';
import {
  genereerUitrolKetenEnv,
  INSTALLEER_KETEN_ONDERDELEN,
  INSTALLEER_KETEN_MAP,
  ROOT_KETEN_STAPPEN,
  KLAAR_PCT,
} from '../../shared/uitrol-keten';

const BASH = process.platform === 'win32' && existsSync('C:\\Program Files\\Git\\bin\\bash.exe')
  ? 'C:\\Program Files\\Git\\bin\\bash.exe'
  : 'bash';

export async function main(): Promise<number> {
  const { check, einde } = checker('uitrol-005-a3');

  // 1. Згенерований shell-контракт deploy/uitrol/uitrol-keten.env
  const envPad = resolve('deploy/uitrol/uitrol-keten.env');
  const verwachtEnv = genereerUitrolKetenEnv();
  check('deploy/uitrol/uitrol-keten.env існує і збігається з genereerUitrolKetenEnv()',
    existsSync(envPad) && readFileSync(envPad, 'utf8') === verwachtEnv,
    existsSync(envPad) ? 'вміст розходиться з shared/uitrol-keten.ts' : 'файл відсутній');

  // 2. Скрипти deploy/ мають посилатися на uitrol-keten.env і тримати монотонні відсотки без 42→5 чи 98→97
  const inst = readFileSync(resolve('deploy/installeer-app.sh'), 'utf8');
  const uitrol = readFileSync(resolve('deploy/uitrol/mijn-ruimte-uitrol.sh'), 'utf8');
  check('bash -n без помилок і без CRLF у deploy/installeer-app.sh та mijn-ruimte-uitrol.sh',
    !inst.includes('\r\n') && !uitrol.includes('\r\n')
    && spawnSync(BASH, ['-n', resolve('deploy/installeer-app.sh')], { encoding: 'utf8' }).status === 0
    && spawnSync(BASH, ['-n', resolve('deploy/uitrol/mijn-ruimte-uitrol.sh')], { encoding: 'utf8' }).status === 0);

  check('installeer-app.sh не містить старого відкату geheimen (5%) і proef (44%) чи nabewaken (98%)',
    !/voortgang geheimen 5\b/.test(inst)
    && !/voortgang proef 44\b/.test(inst)
    && !/voortgang nabewaken 98\b/.test(inst)
    && !/stap: npm \(55%\)/.test(inst)
    && !/stap: bouwen \(70%\)/.test(inst),
    'знайдено старі жорстко зашиті відсотки');

  // Перевіряємо канонічні значення (або змінні середовища зі значенням за замовчуванням із контракту)
  const verwachtInst: Array<[string, number]> = [
    ['geheimen', INSTALLEER_KETEN_MAP.geheimen.pct!],
    ['proef', INSTALLEER_KETEN_MAP.proef.pct!],
    ['kopie', INSTALLEER_KETEN_MAP.kopie.pct!],
    ['npm', INSTALLEER_KETEN_MAP.npm.pct!],
    ['bouwen', INSTALLEER_KETEN_MAP.bouwen.pct!],
    ['pgversie', INSTALLEER_KETEN_MAP.pgversie.pct!],
    ['backup', INSTALLEER_KETEN_MAP.backup.pct!],
    ['migraties', INSTALLEER_KETEN_MAP.migraties.pct!],
    ['activeren', INSTALLEER_KETEN_MAP.activeren.pct!],
    ['gezondheid', INSTALLEER_KETEN_MAP.gezondheid.pct!],
    ['nabewaken', INSTALLEER_KETEN_MAP.nabewaken.pct!],
    ['rook', INSTALLEER_KETEN_MAP.rook.pct!],
    ['afronden', INSTALLEER_KETEN_MAP.afronden.pct!],
  ];
  const instVolgorde = [
    inst.includes('UITROL_KETEN_PCT_GEHEIMEN:-43'),
    inst.includes('UITROL_KETEN_PCT_PROEF:-45'),
    inst.includes('UITROL_KETEN_PCT_KOPIE:-48'),
    inst.includes('UITROL_KETEN_PCT_NPM:-58'),
    inst.includes('UITROL_KETEN_PCT_BOUWEN:-70'),
    inst.includes('UITROL_KETEN_PCT_PGVERSIE:-74'),
    inst.includes('UITROL_KETEN_PCT_BACKUP:-76'),
    inst.includes('UITROL_KETEN_PCT_MIGRATIES:-82'),
    inst.includes('UITROL_KETEN_PCT_ACTIVEREN:-90'),
    inst.includes('UITROL_KETEN_PCT_GEZONDHEID:-93'),
    inst.includes('UITROL_KETEN_PCT_NABEWAKEN:-95'),
    inst.includes('UITROL_KETEN_PCT_ROOK:-97'),
    inst.includes('UITROL_KETEN_PCT_AFRONDEN:-99'),
  ];
  check('installeer-app.sh використовує канонічні відсотки 43→45→48→58→70→74→76→82→90→93→95→97→99',
    instVolgorde.every(Boolean),
    verwachtInst.map(([id, pct], i) => `${id}(${pct}%)=${instVolgorde[i]}`).join(', '));

  // Послідовність усіх відсотків у контракті строго монотонна від root(5..40) через installeren(42..99) до klaar(100)
  const pctSeq = [
    ...ROOT_KETEN_STAPPEN.flatMap((r) => [r.pctBezig, r.pct]),
    42,
    ...INSTALLEER_KETEN_ONDERDELEN.map((o) => o.pct).filter((x): x is number => typeof x === 'number'),
    KLAAR_PCT,
  ];
  const monotoon = pctSeq.every((p, i) => i === 0 || p >= pctSeq[i - 1]);
  check('повна шкала відсотків контракту строго неспадна (5% → 100%)', monotoon, pctSeq.join('→'));

  // 3. mijn-ruimte-uitrol.sh підтримує geheimen/afronden і виставляє 99% перед klaar 100%
  check('mijn-ruimte-uitrol.sh: підтримує [a-z-]+, geheimen і afronden, без 98% перед 100%',
    uitrol.includes('geheimen)') && uitrol.includes('afronden)') && !/stap installeren ok 98\b/.test(uitrol)
    && /\^\[\s*\\\[installeer\\\]\s*\].*\[a-z-\]\+/.test(uitrol.replace(/\s+/g, ' '))
      ? true
      : uitrol.includes('geheimen)') && uitrol.includes('afronden)') && uitrol.includes('[a-z-]+') && !/stap installeren ok 98\b/.test(uitrol),
    'бракує geheimen/afronden/[a-z-]+ або лишився ok 98');

  // 4. Backend parser & tags (shared/terminal-kenmerken.ts + backend/uitrol-uitvoeringen.ts + shared/uitrol-duur.ts)
  const runsMod = await import('../../backend/uitrol-uitvoeringen');
  check('backend subVanRegel покриває geheimen, proef, pgversie, rook, afronden',
    runsMod.subVanRegel('[installeer] stap: geheimen (43%)') === 'bron'
    && runsMod.subVanRegel('[installeer] stap: proef (45%)') === 'bron'
    && runsMod.subVanRegel('[installeer] stap: pgversie (74%)') === 'backup'
    && runsMod.subVanRegel('[installeer] stap: rook (97%)') === 'actief'
    && runsMod.subVanRegel('[installeer] stap: afronden (99%)') === 'actief',
    JSON.stringify({
      geheimen: runsMod.subVanRegel('[installeer] stap: geheimen (43%)'),
      proef: runsMod.subVanRegel('[installeer] stap: proef (45%)'),
      pgversie: runsMod.subVanRegel('[installeer] stap: pgversie (74%)'),
      rook: runsMod.subVanRegel('[installeer] stap: rook (97%)'),
      afronden: runsMod.subVanRegel('[installeer] stap: afronden (99%)'),
    }));

  const tagsMod = await import('../../shared/terminal-kenmerken');
  const [tagRook] = tagsMod.regelTags(['[installeer] stap: rook (97%)']);
  const [tagGeh] = tagsMod.regelTags(['[installeer] stap: geheimen (43%)']);
  const [tagAfr] = tagsMod.regelTags(['[installeer] stap: afronden (99%)']);
  check('shared/terminal-kenmerken покриває geheimen, rook і afronden',
    tagRook?.some((t) => t.id === 'rook')
    && tagGeh?.some((t) => t.id === 'geheimen')
    && tagAfr?.some((t) => t.id === 'afronden'),
    JSON.stringify({ tagRook, tagGeh, tagAfr }));

  // 5. Frontend lopendeband-stand.ts знає всі канонічні підкроки включно з geheimen і afronden
  const convMod = await import('../../src/uitrol/lopendeband-stand');
  const ond = convMod.installerOnderdelen([
    { nr: 1, tijd: '2026-12-10T08:00:01.000Z', niveau: 'info', tekst: '[installeer] stap: geheimen (43%)' },
    { nr: 2, tijd: '2026-12-10T08:00:02.000Z', niveau: 'info', tekst: '[installeer] stap: proef (45%)' },
    { nr: 3, tijd: '2026-12-10T08:00:03.000Z', niveau: 'info', tekst: '[installeer] stap: rook (97%)' },
    { nr: 4, tijd: '2026-12-10T08:00:04.000Z', niveau: 'info', tekst: '[installeer] stap: afronden (99%)' },
  ]);
  check('conveyor installerOnderdelen відображає geheimen/rook/afronden із правильними вузлами',
    ond.map((o) => o.id).join(',') === 'geheimen,proef,rook,afronden'
    && ond[0].knoop === 'voorbereiding'
    && ond[2].knoop === 'gezondheid'
    && ond[3].knoop === 'gezondheid',
    JSON.stringify(ond));

  // 6. types.ts використовує єдиний контракт ketenSubVanRegel / KETEN_SUB_VOLGORDE без паралельного SUB_REGEL
  const typesBron = readFileSync(resolve('src/uitrol/typen.ts'), 'utf8');
  const typesMod = await import('../../src/uitrol/typen');
  const st = typesMod.subTijden([
    { nr: 1, tijd: '2026-12-10T08:00:01.000Z', niveau: 'info', tekst: '[installeer] stap: geheimen (43%)' },
    { nr: 2, tijd: '2026-12-10T08:00:02.000Z', niveau: 'info', tekst: '[installeer] stap: bouwen (70%)' },
    { nr: 3, tijd: '2026-12-10T08:00:03.000Z', niveau: 'info', tekst: '[installeer] stap: pgversie (74%)' },
    { nr: 4, tijd: '2026-12-10T08:00:04.000Z', niveau: 'info', tekst: '[installeer] stap: rook (97%)' },
  ]);
  check('types.ts subTijden делегує до shared/uitrol-keten і не має паралельного SUB_REGEL',
    !typesBron.includes('SUB_REGEL')
    && typesBron.includes('ketenSubVanRegel')
    && Boolean(st.bron?.tijd) && Boolean(st.bouwen?.tijd) && Boolean(st.backup?.tijd) && Boolean(st.actief?.tijd),
    JSON.stringify(st));

  return einde();
}
