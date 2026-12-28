// Модульні випробування адміністративного чату коментарів випусків UITROL-006 (вимоги R7–R14, міграція 0382).
// Eenheidstests voor administratieve uitrolopmerkingen UITROL-006 (vereisten R7–R14, migratie 0382).

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checker } from './hulp/nep-google';
import { taalFouten } from './hulp/taalcontrole';
import {
  berekenSlaEnEscalatie,
  bouwCanoniekeLeesbewijsString,
  evalueerFrequentieLimiet,
  evalueerVertraagdeModus,
  filterOpmerkingenZoekopdracht,
} from '../../shared/uitrol-opmerkingen';
import { VLAG_UITLEG } from '../../shared/vlaggen';
import { hulpVan } from '../../shared/hulp-register';
import {
  UitrolOpmerkingFout,
  opmerkingAanwezigheidBijwerken,
  opmerkingBewerken,
  opmerkingConceptOpslaan,
  opmerkingenEscalatieControle,
  opmerkingenExporteren,
  opmerkingenLijst,
  opmerkingenZoeken,
  opmerkingGeheimTonen,
  opmerkingGelezenExporteren,
  opmerkingGelezenMarkeren,
  opmerkingModeratieUitvoeren,
  opmerkingPlaatsen,
  opmerkingVersiesLijst,
  opmerkingVerwijderen,
  resetUitrolOpmerkingenGeheugenVoorTests,
} from '../../backend/uitrol-opmerkingen';

export async function main(): Promise<number> {
  const { check, einde } = checker('uitrol-opmerkingen-r7-r14');

  // Забезпечуємо роботу в пам’яті без зачіпання реальної бази під час модульного прогону.
  const oudeDbUrl = process.env.DATABASE_URL;
  const oudeSysteemUrl = process.env.DATABASE_URL_SYSTEM;
  delete process.env.DATABASE_URL;
  delete process.env.DATABASE_URL_SYSTEM;

  try {
    resetUitrolOpmerkingenGeheugenVoorTests();

    const eigenaar = { id: 'usr-owner-1', naam: 'Павло Тарасевич', rol: 'owner' as const };
    const moderator = { id: 'usr-mod-2', naam: 'Марія Сидоренко', rol: 'moderator' as const };
    const deelnemer = { id: 'usr-user-3', naam: 'Іван Мельник', rol: 'user' as const };

    // ── R9: Синхронізація чернетки та ефемерна присутність (без запису в історію)
    await opmerkingConceptOpslaan(eigenaar, {
      uitrolSleutel: 'run:46',
      tekst: 'Чернетка між вкладками R9',
    });
    await opmerkingAanwezigheidBijwerken(moderator, {
      uitrolSleutel: 'run:46',
      aanHetTypen: true,
    });
    const standVooraf = await opmerkingenLijst(eigenaar, { uitrolSleutel: 'run:46' });
    check('R9: чернетка зберігається між сесіями', standVooraf.concept === 'Чернетка між вкладками R9');
    check(
      'R9: індикатор набору тексту присутній і не створює записів в історії',
      standVooraf.aanwezigheid.some((a) => a.gebruikerId === moderator.id && a.aanHetTypen) &&
        standVooraf.opmerkingen.length === 0,
    );

    // ── R1 + R7 + R8: Публікація у двох випусках, маскування секрету, 2 редагування (3 версії) та пошук
    const geplaatst46 = await opmerkingPlaatsen(eigenaar, {
      uitrolSleutel: 'run:46',
      versie: '20261211-085000',
      toon: 'ok',
      tekst: 'Версія 1: перевірка тунелю та запасної копії',
      bijlagen: [
        {
          id: 'geheim-1',
          naam: 'AGE_SLEUTEL',
          soort: 'geheim',
          inhoud: 'age1pq1geheimetestwaarde99887766',
        },
      ],
    });
    const opmId = geplaatst46.opmerking?.id || '';
    check('R1: коментар створено, а секрет замасковано у відповіді списку', Boolean(opmId) && geplaatst46.opmerking?.bijlagen[0]?.gemaskeerd === true && !String(geplaatst46.opmerking?.bijlagen[0]?.inhoud).includes('geheimetestwaarde'));

    const onthuld = await opmerkingGeheimTonen(eigenaar, { opmerkingId: opmId, bijlageId: 'geheim-1' });
    check('R1: секрет розкривається лише через захищений виклик із TTL 15 с', onthuld.waarde === 'age1pq1geheimetestwaarde99887766' && onthuld.ttlSeconden === 15);

    await opmerkingBewerken(eigenaar, {
      opmerkingId: opmId,
      tekst: 'Версія 2: уточнено контрольні суми #PQC',
    });
    await opmerkingBewerken(eigenaar, {
      opmerkingId: opmId,
      tekst: 'Версія 3: фінальне підтвердження #PQC для @Марія',
    });

    const versies = await opmerkingVersiesLijst({ opmerkingId: opmId });
    check(
      'R8: збережено всі попередні версії тексту коментаря при редагуваннях',
      versies.vorigeVersies.length === 2 &&
        versies.vorigeVersies[0]?.oudeTekst.includes('Версія 1') &&
        versies.vorigeVersies[1]?.oudeTekst.includes('Версія 2') &&
        versies.huidig.tekst.includes('Версія 3'),
    );

    // Коментар в іншому випуску для перевірки cross-release пошуку (R7)
    const geplaatst45 = await opmerkingPlaatsen(moderator, {
      uitrolSleutel: 'run:45',
      versie: '20261210-064800',
      toon: 'danger',
      tekst: 'Виявлено зупинку попередньої перевірки @усі у старому випуску',
    });
    check('R7: створено коментар у другому випуску run:45', Boolean(geplaatst45.opmerking?.id));

    const zoekHuidig = await opmerkingenZoeken({
      uitrolSleutel: 'run:46',
      bereik: 'huidig',
      zoekterm: 'старому випуску',
    });
    const zoekAlle = await opmerkingenZoeken({
      uitrolSleutel: 'run:46',
      bereik: 'alle',
      zoekterm: 'старому випуску',
    });
    check(
      'R7: пошук розрізняє поточний випуск та пошук упоперек усіх випусків',
      zoekHuidig.totaal === 0 && zoekAlle.totaal === 1 && zoekAlle.resultaten[0]?.uitrolSleutel === 'run:45',
    );

    // ── R8: Квитанції прочитання та підписаний SHA-256 запис
    await opmerkingGelezenMarkeren(moderator, { opmerkingIds: [opmId] });
    const leesExport = await opmerkingGelezenExporteren(eigenaar, { opmerkingId: opmId });
    const verwachteHash = createHash('sha256')
      .update(
        bouwCanoniekeLeesbewijsString({
          uitrolSleutel: leesExport.uitrolSleutel,
          versie: leesExport.versie,
          opmerkingId: leesExport.opmerkingId,
          auteurId: leesExport.auteurId,
          geplaatstOp: leesExport.geplaatstOp,
          bewerktOp: leesExport.bewerktOp,
          lezers: leesExport.lezers,
        }),
        'utf8',
      )
      .digest('hex');
    check(
      'R8: експортований журнал прочитання містить обох читачів і точний підпис SHA-256',
      leesExport.lezers.length === 2 && /^[0-9a-f]{64}$/.test(leesExport.sha256) && leesExport.sha256 === verwachteHash,
    );

    // ── R10: Перевірка захисту від спаму (5 повідомлень проходять, 6-те блокується без втрати 5 попередніх)
    let zagWaarschuwing = false;
    let zesdeGeblokkeerd = false;
    for (let k = 1; k <= 6; k++) {
      try {
        const res = await opmerkingPlaatsen(deelnemer, {
          uitrolSleutel: 'run:46',
          versie: '20261211-085000',
          toon: k === 1 ? 'danger' : 'note',
          tekst: `Серійне повідомлення перевірки ліміту №${k} @Павло`,
        });
        if (res.frequentieWaarschuwing) zagWaarschuwing = true;
      } catch (e) {
        if (e instanceof UitrolOpmerkingFout && e.code === 'FREQUENTIE_BEGRENSD' && k === 6) {
          zesdeGeblokkeerd = true;
        }
      }
    }
    const lijstNaFlood = await opmerkingenLijst(eigenaar, { uitrolSleutel: 'run:46' });
    check(
      'R10: антиспам попереджає на 3-му і блокує 6-те повідомлення без втрати 5 надісланих',
      zagWaarschuwing &&
        zesdeGeblokkeerd &&
        lijstNaFlood.opmerkingen.filter((c) => c.auteurId === deelnemer.id).length === 5,
    );

    // Перевірка сповільненого режиму та приглушення учасника в гілці (R10)
    const puurVertraagd = evalueerVertraagdeModus(10_000, 15_000, 30, 'moderator');
    const puurEigenaarVrij = evalueerVertraagdeModus(10_000, 15_000, 30, 'owner');
    const puurFreq = evalueerFrequentieLimiet([1000, 1500, 2000, 2500, 3000], 3500, 8000, 3, 5);
    check(
      'R10: сповільнений режим діє для ролей нижче власника і не блокує власника',
      !puurVertraagd.toegestaan && puurVertraagd.wachtSeconden === 25 && puurEigenaarVrij.toegestaan && !puurFreq.toegestaan,
    );

    await opmerkingModeratieUitvoeren(eigenaar, {
      uitrolSleutel: 'run:46',
      handeling: 'deelnemer-dempen',
      doelGebruikerId: moderator.id,
    });
    let gedemptGeweigerd = false;
    try {
      await opmerkingPlaatsen(moderator, { uitrolSleutel: 'run:46', tekst: 'Спроба під час приглушення' });
    } catch (e) {
      if (e instanceof UitrolOpmerkingFout && e.code === 'DEELNEMER_GEDEMPT') gedemptGeweigerd = true;
    }
    check('R10: приглушений у гілці учасник тимчасово не може публікувати', gedemptGeweigerd);

    // ── R11: SLA на критичні коментарі та ескалація moderator → admin → owner
    const basisTijd = Date.parse('2026-12-12T00:00:00.000Z');
    const kritiekeKaart = {
      id: 'c-sla-1',
      auteurId: deelnemer.id,
      auteurRol: 'user' as const,
      toon: 'danger' as const,
      geplaatstOp: new Date(basisTijd).toISOString(),
      verwijderdOp: null,
      slaAfgehandeldDoor: null,
      slaAfgehandeldOp: null,
      reacties: [],
    };
    const slaStap1 = berekenSlaEnEscalatie(kritiekeKaart, [], basisTijd + 3600_000, 3600_000);
    const slaStap2 = berekenSlaEnEscalatie(kritiekeKaart, [], basisTijd + 2 * 3600_000, 3600_000);
    const slaStap3 = berekenSlaEnEscalatie(kritiekeKaart, [], basisTijd + 3 * 3600_000, 3600_000);
    check(
      'R11: ескалація критичного коментаря без відповіді проходить moderator → admin → owner',
      slaStap1.staat === 'wacht_antwoord' &&
        slaStap1.doelRol === 'moderator' &&
        slaStap2.staat === 'wacht_antwoord' &&
        slaStap2.doelRol === 'admin' &&
        slaStap3.staat === 'wacht_antwoord' &&
        slaStap3.doelRol === 'owner',
    );

    await new Promise((r) => setTimeout(r, 1100));
    const escUitkomst = await opmerkingenEscalatieControle(eigenaar, {
      drempelMs: 1000,
    });
    check('R11: серверна перевірка SLA фіксує ескалацію прострочених критичних коментарів', escUitkomst.geescaleerd.length >= 1);

    // ── R13: Вибірковий експорт та м’яке видалення
    const exportJson = await opmerkingenExporteren(moderator, {
      uitrolSleutel: 'run:46',
      bereik: 'huidig',
      formaat: 'json',
      toon: 'danger',
    });
    check(
      'R13: вибірковий експорт фільтрує за тоном та рахує непрочитані згадки',
      exportJson.totaal === 1 && exportJson.ongelezenVermeldingenAantal === 1,
    );

    const verw = await opmerkingVerwijderen(eigenaar, { opmerkingId: opmId });
    const naVerw = await opmerkingenLijst(eigenaar, { uitrolSleutel: 'run:46' });
    const verwijderdeKaart = naVerw.opmerkingen.find((c) => c.id === opmId);
    check(
      'R1: м’яке видалення очищує текст і залишає аудит-позначку замість фізичного стирання',
      verw.verwijderd && Boolean(verwijderdeKaart?.verwijderdOp) && verwijderdeKaart?.tekst === '',
    );

    // ── Міграція 0382 (VLAG-001 + feature_flags_omschrijving_check <= 300 + FORCE RLS) та мовний закон (taalFouten)
    const mig0382 = readFileSync(join(process.cwd(), 'migrations/0382_uitrol_opmerkingen_v1.sql'), 'utf8');
    const omschrijvingMatch = /'uitrol-opmerkingen-v1'\s*,\s*'([^']+)'/.exec(mig0382);
    const omschrijvingLen = omschrijvingMatch ? omschrijvingMatch[1].length : 999;
    check(
      'VLAG-001 + RLS: міграція 0382 реєструє uitrol-opmerkingen-v1 вимкненим, omschrijving <= 300 і вмикає FORCE ROW LEVEL SECURITY',
      /'uitrol-opmerkingen-v1'/.test(mig0382) &&
        omschrijvingLen > 20 &&
        omschrijvingLen <= 300 &&
        /false,\s*false/.test(mig0382) &&
        (mig0382.match(/FORCE ROW LEVEL SECURITY/g) || []).length === 5,
    );

    const vlagUitleg = VLAG_UITLEG['uitrol-opmerkingen-v1'];
    const hulp1 = hulpVan('uitrol.opmerkingen.vertraagd');
    const hulp2 = hulpVan('uitrol.opmerkingen.knoplabels');
    const tf = [
      ...taalFouten('vlag.naam', vlagUitleg.naam[0], vlagUitleg.naam[1]),
      ...taalFouten('vlag.wat', vlagUitleg.wat[0], vlagUitleg.wat[1]),
      ...taalFouten('vlag.wanneer', vlagUitleg.wanneer[0], vlagUitleg.wanneer[1]),
      ...taalFouten('vlag.gevolg', vlagUitleg.gevolg[0], vlagUitleg.gevolg[1]),
      ...(hulp1 ? taalFouten('hulp1.wat', hulp1.wat[0], hulp1.wat[1]) : ['hulp1 ontbreekt']),
      ...(hulp2 ? taalFouten('hulp2.wat', hulp2.wat[0], hulp2.wat[1]) : ['hulp2 ontbreekt']),
    ];
    check(`Мовний закон (taalFouten): 0 помилок у двомовних текстах (${tf.join('; ')})`, tf.length === 0);
    check(
      'Пошукова фільтрація працює чисто для #тегу й @автора',
      filterOpmerkingenZoekopdracht(
        [
          {
            ...geplaatst45.opmerking!,
            tekst: 'Готово #PQC-001 для @Олександр',
          },
        ],
        { bereik: 'alle', zoekterm: '#pqc-001' },
      ).length === 1,
    );
  } finally {
    if (oudeDbUrl !== undefined) process.env.DATABASE_URL = oudeDbUrl;
    if (oudeSysteemUrl !== undefined) process.env.DATABASE_URL_SYSTEM = oudeSysteemUrl;
    resetUitrolOpmerkingenGeheugenVoorTests();
  }

  return einde();
}
