// REGELS-RELEASES-001: звірення основи пакета з живим /api/version.
import { controleerLevendeBasis, parseLevendeVersie } from '../../scripts/orch/pakket.mjs';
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

  return einde();
}
