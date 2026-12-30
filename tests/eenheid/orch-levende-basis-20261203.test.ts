// REGELS-RELEASES-001 + B-038 (Варіант 1А): звірення основи пакета з живим /api/version та автогенерація ACTUELE-STAND.md.
import { bepaalActueleBasis, controleerLevendeBasis, parseLevendeVersie } from '../../scripts/orch/pakket.mjs';
import { controleerBasis, maakActueleStand } from '../../scripts/orch/kern.mjs';
import { checker } from './hulp/nep-google';

export async function main(): Promise<number> {
  const { check, einde } = checker('orch-levende-basis');
  const basis = { versie: '20261202-142540', commit: '08229f03954266a3d48dc226749d8cea0cd7d43a' };

  const goed = parseLevendeVersie({ versie: '20261202-142540', commit: '08229f03954266a3d48dc226749d8cea0cd7d43a' });
  check('parseLevendeVersie: дійсні versie і commit', goed.ok === true && goed.versie === '20261202-142540' && goed.commit === basis.commit, JSON.stringify(goed));

  const зПоляReleaseCommit = parseLevendeVersie({ versie: '20261202-142540', releaseCommit: '08229F03954266A3D48DC226749D8CEA0CD7D43A' });
  check('parseLevendeVersie: commit з releaseCommit, великі літери нормалізуються', зПоляReleaseCommit.ok === true && зПоляReleaseCommit.commit === basis.commit, JSON.stringify(зПоляReleaseCommit));

  const пусто = parseLevendeVersie('{');
  check('parseLevendeVersie: зіпсований JSON', пусто.ok === false && пусто.reden === 'json');

  const безВерсії = parseLevendeVersie({ versie: 'niet-geldig', commit: basis.commit });
  check('parseLevendeVersie: погана версія', безВерсії.ok === false && безВерсії.reden === 'versie');

  const збіг = controleerLevendeBasis(basis, goed);
  check('однакова жива основа — без зауважень', збіг.length === 0, JSON.stringify(збіг));

  const застаріла = controleerLevendeBasis(
    { versie: '20261201-220131', commit: '6273425c99a527ad184a47b6e2a84af27c1ffbdd' },
    goed,
  );
  check('застарілий geinstalleerd.json відносно живого сайту — LEVENDE_BASIS_VERSCHILT (помилка, не попередження)',
    застаріла.length === 1 && застаріла[0].code === 'LEVENDE_BASIS_VERSCHILT' && застаріла[0].ernst === 'fout'
    && застаріла[0].uk.includes('20261202-142540') && застаріла[0].uk.includes('20261201-220131')
    && застаріла[0].uk.includes('BASIS_VEROUDERD') && застаріла[0].uk.includes('не агент'),
    JSON.stringify(застаріла));

  const іншийCommit = controleerLevendeBasis(
    { versie: '20261202-142540', commit: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' },
    goed,
  );
  check('та сама версія, інша фіксація змін — теж LEVENDE_BASIS_VERSCHILT',
    іншийCommit.some((z) => z.code === 'LEVENDE_BASIS_VERSCHILT' && z.uk.includes('BASIS_COMMIT_VERSCHILT')),
    JSON.stringify(іншийCommit));

  const неповна = controleerLevendeBasis({ versie: '', commit: '' }, goed);
  check('неповна заявлена основа — LEVENDE_BASIS_ONGELDIG', неповна[0]?.code === 'LEVENDE_BASIS_ONGELDIG', JSON.stringify(неповна));

  const немаєВідповіді = controleerLevendeBasis(basis, { ok: false, reden: 'TIMEOUT' });
  check('недійсна жива відповідь — LEVENDE_VERSIE_ONGELDIG', немаєВідповіді[0]?.code === 'LEVENDE_VERSIE_ONGELDIG', JSON.stringify(немаєВідповіді));

  // B-038 (Варіант 1А): живий /api/version переважає над застарілим geinstalleerd.json без блокування збирання.
  const живийПереважає = bepaalActueleBasis(
    { versie: '20261201-220131', commit: '6273425c99a527ad184a47b6e2a84af27c1ffbdd', bron: 'geinstalleerd.json' },
    goed,
  );
  check('Варіант 1А: живий /api/version стає основою навіть при відставанні geinstalleerd.json (лише попередження GEINSTALLEERD_BESTAND_ACHTER)',
    живийПереважає.basis.versie === '20261202-142540'
    && живийПереважає.basis.commit === basis.commit
    && живийПереважає.zaken.length === 1
    && живийПереважає.zaken[0].code === 'GEINSTALLEERD_BESTAND_ACHTER'
    && живийПереважає.zaken[0].ernst === 'waarschuwing',
    JSON.stringify(живийПереважає));

  const живийЗбіг = bepaalActueleBasis({ versie: basis.versie, commit: basis.commit, bron: 'geinstalleerd.json' }, goed);
  check('Варіант 1А: коли geinstalleerd.json збігається з живим /api/version — 0 попереджень',
    живийЗбіг.basis.versie === basis.versie && живийЗбіг.zaken.length === 0,
    JSON.stringify(живийЗбіг));

  const офлайнОбов = bepaalActueleBasis({ versie: basis.versie, commit: basis.commit, bron: 'geinstalleerd.json' }, { ok: false, reden: 'TIMEOUT' }, { verplicht: true });
  check('Варіант 1А: недоступний /api/version при verplicht=true — помилка LEVENDE_VERSIE_ONBEREIKBAAR',
    офлайнОбов.zaken[0]?.code === 'LEVENDE_VERSIE_ONBEREIKBAAR' && офлайнОбов.zaken[0]?.ernst === 'fout');

  const стендMd = maakActueleStand({
    levend: goed,
    lokaleBasis: { versie: '20261201-220131', bronCommit: '6273425c99a527ad184a47b6e2a84af27c1ffbdd', bron: 'eigenaar' },
    beleid: { regelsVersie: '2.0.1', basis: { versie: basis.versie, bronCommit: basis.commit } },
    lock: { hash: 'a'.repeat(64), eigenaar: null },
    taken: [{ id: 'OPRUIM-002', status: 'in_progress', agent: 'antigravity', tak: 'feature/opruim-002-20261222-173500', bron: 'в роботі' }],
    dossiers: [{ taakId: 'OPRUIM-001', datum: '2026-12-22', titel: 'Спрощення' }],
    bijgewerktOp: '2026-12-22T17:00:00Z',
  });
  check('maakActueleStand генерує ACTUELE-STAND.md з повним посиланням на /api/version, живою версією, досьє й задачами',
    стендMd.includes('https://hub.tarasevych.com/api/version')
    && стендMd.includes('20261202-142540')
    && стендMd.includes('OPRUIM-001')
    && стендMd.includes('OPRUIM-002'));

  // pakket-controleer узгоджує перевірку UITROL-BASIS з тим самим живим /api/version, на якому pakket зібрав архів (B-038).
  const перевіркаЖивої = controleerBasis(
    { versie: goed.versie, commit: goed.commit },
    { versie: goed.versie, bronCommit: goed.commit },
    '20261203-100000',
  );
  check('pakket-controleer з актуальною живою основою з /api/version приймає UITROL-BASIS навіть при застарілому локальному резерві',
    перевіркаЖивої.length === 0,
    JSON.stringify(перевіркаЖивої));

  return einde();
}
