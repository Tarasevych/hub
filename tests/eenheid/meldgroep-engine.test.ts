// MELDGROEP-001 — модульні випробування рушія ієрархічного групування сповіщень,
// класифікації 14 типів, часових вікон, користувацьких комбінацій, захисту критичної безпеки
// та ієрархічного лічильника дзвіночка (`belTellerModus: 'groepen' | 'meldingen'`).

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checker } from './hulp/nep-google';
import {
  BEL_TELLER_MODI,
  GROEP_DIMENSIES,
  GROEP_MODI,
  GROEP_TIJD_VENSTERS,
  GROEP_TYPESLEUTELS,
  GROEP_TYPE_META,
  berekenBelTeller,
  classificeerTypeSleutel,
  groepeerMeldingen,
  interpreteerGebeurtenis,
  isKritiekBeveiliging,
  normaliseerGroeperingVoorkeuren,
  normaliseerProfiel,
  standaardGroeperingVoorkeuren,
  standaardProfiel,
  type MeldingEcosysteemGebeurtenis,
  type MeldingGroeperingVoorkeuren,
} from '../../shared/meldingen-ecosysteem';

const VERBODEN_LETTERS = /[\u0401\u0451\u042a\u044a\u042b\u044b\u042d\u044d]/;
const lees = (pad: string) => readFileSync(join(process.cwd(), pad), 'utf8');

function maakGeb(
  overrides: Partial<MeldingEcosysteemGebeurtenis> & { id: string },
): MeldingEcosysteemGebeurtenis {
  const base = interpreteerGebeurtenis(
    {
      id: overrides.id,
      bron: overrides.bron ?? 'systeem',
      kanaal: overrides.kanaal ?? 'systeem',
      subdomein: overrides.subdomein ?? 'hub',
      titel: overrides.titel ?? `Подія ${overrides.id}`,
      bericht: overrides.bericht ?? `Опис ${overrides.id}`,
      status: overrides.status ?? 'nieuw',
      aangemaaktOp: overrides.aangemaaktOp ?? 1_700_000_000_000,
      bijgewerktOp: overrides.bijgewerktOp ?? overrides.aangemaaktOp ?? 1_700_000_000_000,
      meta: overrides.meta ?? {},
    },
    overrides.ruimte ?? 'prive',
  );
  return {
    ...base,
    ...overrides,
  };
}

export async function main(): Promise<number> {
  const { check, einde } = checker('meldgroep-engine');

  // 1. Модель і зворотна сумісність normaliseerProfiel / normaliseerGroeperingVoorkeuren
  const stdProfiel = standaardProfiel('prive');
  const stdGroep = standaardGroeperingVoorkeuren();
  const oudProfielZonderGroepering = normaliseerProfiel(
    {
      versie: 3,
      ruimte: 'prive',
      geometrie: { x: 100, y: 120, breedte: 440, hoogte: 580, modus: 'normaal', vastgepind: false, minimalePil: false },
      toastSeconden: 6,
    },
    'prive',
  );
  const ongeldigGenorm = normaliseerGroeperingVoorkeuren({
    modus: 'onbekend',
    belTellerModus: 'iets',
    tijdVenster: '99d',
    beveiligingKritiekApart: 'ja',
    dimensies: ['onbekend', 'ernst', 'ernst'],
    aangepasteBundels: [
      { id: '  ', naamUk: '   ', naamNl: '' }, // порожня назва — відкидається
      { id: 'Dev & Code!!', naamUk: 'Розробка', naamNl: 'Ontwikkeling', icoon: 'github', types: ['github', 'uitrol', 'github', 'nep'] },
    ],
    perTypeRegels: {
      github: { groeperen: true, dimensies: [], tijdVenster: '1u', customBundelId: 'dev-code' },
      mail: { groeperen: false, dimensies: [], tijdVenster: 'ongeldig', customBundelId: 'niet-bestaand' },
    },
  });
  const leegDimFallback = normaliseerGroeperingVoorkeuren({ modus: 'slim', dimensies: [] });
  const leegDimUit = normaliseerGroeperingVoorkeuren({ modus: 'uit', dimensies: [] });
  const capBundels = normaliseerGroeperingVoorkeuren({
    aangepasteBundels: Array.from({ length: 25 }, (_, i) => ({
      id: `bundel-${i + 1}`,
      naamUk: `Група ${i + 1}`,
      naamNl: `Groep ${i + 1}`,
      icoon: 'layers',
      types: [...GROEP_TYPESLEUTELS, 'systeem'],
    })),
  });

  check(
    '1a. normaliseerProfiel зберігає зворотну сумісність (versie: 3) і валідує межі, власні об’єднання та висячі посилання',
    stdProfiel.versie === 3 &&
      stdGroep.modus === 'slim' &&
      stdGroep.belTellerModus === 'groepen' &&
      stdGroep.tijdVenster === '24u' &&
      stdGroep.beveiligingKritiekApart === true &&
      oudProfielZonderGroepering.versie === 3 &&
      oudProfielZonderGroepering.groepering.modus === 'slim' &&
      oudProfielZonderGroepering.toastSeconden === 6 &&
      GROEP_MODI.length === 4 &&
      BEL_TELLER_MODI.length === 2 &&
      GROEP_TIJD_VENSTERS.length === 5 &&
      GROEP_DIMENSIES.length === 5 &&
      GROEP_TYPESLEUTELS.length === 14 &&
      ongeldigGenorm.modus === 'slim' &&
      ongeldigGenorm.belTellerModus === 'groepen' &&
      ongeldigGenorm.tijdVenster === '24u' &&
      ongeldigGenorm.dimensies.length === 1 &&
      ongeldigGenorm.dimensies[0] === 'ernst' &&
      ongeldigGenorm.aangepasteBundels.length === 1 &&
      ongeldigGenorm.aangepasteBundels[0].id === 'dev-code' &&
      ongeldigGenorm.aangepasteBundels[0].types.length === 2 &&
      ongeldigGenorm.perTypeRegels.github?.customBundelId === 'dev-code' &&
      ongeldigGenorm.perTypeRegels.github?.dimensies[0] === 'dienst' &&
      ongeldigGenorm.perTypeRegels.mail?.groeperen === false &&
      ongeldigGenorm.perTypeRegels.mail?.dimensies.length === 0 &&
      ongeldigGenorm.perTypeRegels.mail?.customBundelId === undefined &&
      leegDimFallback.dimensies[0] === 'dienst' &&
      leegDimUit.dimensies.length === 0 &&
      capBundels.aangepasteBundels.length === 20 &&
      capBundels.aangepasteBundels[0].types.length === 14,
  );

  // 1b. Мовна чистота без жодних російських літер та повні uk/nl мітки для всіх 14 типів
  const modelSrc = lees('shared/meldingen-ecosysteem/model.ts');
  const groeperingSrc = lees('shared/meldingen-groepering.ts');
  const kernSrc = lees('shared/meldingen-puls/kern.ts');
  const alleMetaOk = GROEP_TYPESLEUTELS.every((k) => Boolean(GROEP_TYPE_META[k]?.naamUk && GROEP_TYPE_META[k]?.naamNl));
  check(
    '1b. Усі 14 типів мають двомовні мітки uk/nl і нуль російських літер у коді',
    alleMetaOk &&
      !VERBODEN_LETTERS.test(modelSrc) &&
      !VERBODEN_LETTERS.test(groeperingSrc) &&
      !VERBODEN_LETTERS.test(kernSrc),
  );

  // 2. Класифікація усіх 14 канонічних типів + критична безпека
  const typeVoorbeelden: Array<[MeldingEcosysteemGebeurtenis, (typeof GROEP_TYPESLEUTELS)[number]]> = [
    [maakGeb({ id: 't-bev', kanaal: 'beveiliging', subdomein: 'id', bron: 'security.policy', titel: 'Зміна політики безпеки' }), 'beveiliging'],
    [maakGeb({ id: 't-aanm', kanaal: 'beveiliging', subdomein: 'id', bron: 'aanmelden.passkey', titel: 'Успішний вхід через Passkey' }), 'aanmelding'],
    [maakGeb({ id: 't-kluis', kanaal: 'beveiliging', subdomein: 'id', bron: 'sleutelkluis.ontsleuteld', titel: 'Сховище ключів розблоковано' }), 'sleutelkluis'],
    [maakGeb({ id: 't-gh', kanaal: 'github', subdomein: 'github', bron: 'github.push', titel: 'Новий коміт у main' }), 'github'],
    [maakGeb({ id: 't-mail', kanaal: 'mail', subdomein: 'mail', bron: 'gmail.sync', titel: 'Новий лист у скриньці' }), 'mail'],
    [maakGeb({ id: 't-tg', kanaal: 'systeem', subdomein: 'hub', bron: 'uitrolbot.telegram', titel: 'Звіт бота Telegram' }), 'telegram'],
    [maakGeb({ id: 't-uitrol', kanaal: 'systeem', subdomein: 'admin', bron: 'uitrol.voorcontrole', titel: 'Пакет оновлення готовий' }), 'uitrol'],
    [maakGeb({ id: 't-ai', kanaal: 'ai', subdomein: 'ai', bron: 'claude.sonnet', titel: 'Claude завершив аналіз' }), 'ai'],
    [maakGeb({ id: 't-cloud', kanaal: 'cloud', subdomein: 'cloud', bron: 'googledrive.sync', titel: 'Файли синхронізовано' }), 'cloud'],
    [maakGeb({ id: 't-mcp', kanaal: 'mcp', subdomein: 'mcp', bron: 'mcp.tool', titel: 'Запит дозволу MCP' }), 'mcp'],
    [maakGeb({ id: 't-huis', kanaal: 'huis', subdomein: 'huis', bron: 'homeassistant', titel: 'Сценарій освітлення' }), 'huis'],
    [maakGeb({ id: 't-pc', kanaal: 'pc_agent', subdomein: 'mcp', bron: 'pc-agent', titel: 'Стан локального вузла ПК' }), 'pc_agent'],
    [maakGeb({ id: 't-ext', kanaal: 'extensie', subdomein: 'mcp', bron: 'chrome-extensie', titel: 'Оновлено розширення' }), 'extensie'],
    [maakGeb({ id: 't-sys', kanaal: 'systeem', subdomein: 'systeem', bron: 'docker.health', titel: 'Перевірка здоров’я вузла' }), 'systeem'],
  ];
  const classifMismatches = typeVoorbeelden
    .map(([g, verwacht]) => ({ id: g.id, verwacht, kreeg: classificeerTypeSleutel(g) }))
    .filter((x) => x.verwacht !== x.kreeg);
  const classifOk = classifMismatches.length === 0;

  const kritiekApparaat = maakGeb({
    id: 'k-1',
    kanaal: 'beveiliging',
    subdomein: 'id',
    bron: 'owner.apparaat.nieuw',
    prioriteit: 'kritiek',
    status: 'nieuw',
    titel: 'Новий вхід з незнайомого пристрою · Це я / Це не я',
  });
  const routineKluis = maakGeb({
    id: 'r-1',
    kanaal: 'beveiliging',
    subdomein: 'id',
    bron: 'sleutelkluis.ontsleuteld',
    prioriteit: 'normaal',
    status: 'nieuw',
    titel: 'Сховище ключів розблоковано для сеансу',
  });
  const routineLogin = maakGeb({
    id: 'r-2',
    kanaal: 'beveiliging',
    subdomein: 'id',
    bron: 'aanmelden.passkey',
    prioriteit: 'normaal',
    status: 'nieuw',
    titel: 'Успішний вхід через Passkey',
  });
  check(
    '2. classificeerTypeSleutel точно розпізнає всі 14 типів і відокремлює критичну безпеку від штатних входів/сховища',
    classifOk &&
      isKritiekBeveiliging(kritiekApparaat) === true &&
      isKritiekBeveiliging(routineKluis) === false &&
      isKritiekBeveiliging(routineLogin) === false,
    JSON.stringify({
      classifMismatches,
      k1: isKritiekBeveiliging(kritiekApparaat),
      r1: isKritiekBeveiliging(routineKluis),
      r2: isKritiekBeveiliging(routineLogin),
    }),
  );

  // 3. Ієрархічний лічильник дзвіночка: 18 GitHub + 9 Sleutelkluis + 4 Mail -> 3 групи / 31 подія
  const nu = 1_734_200_000_000;
  const stroom31: MeldingEcosysteemGebeurtenis[] = [
    ...Array.from({ length: 18 }, (_, i) =>
      maakGeb({
        id: `gh-${i + 1}`,
        kanaal: 'github',
        subdomein: 'github',
        bron: 'github.commit',
        titel: `Коміт #${i + 1} у repo`,
        aangemaaktOp: nu - i * 30_000,
        bijgewerktOp: nu - i * 30_000,
      }),
    ),
    ...Array.from({ length: 9 }, (_, i) =>
      maakGeb({
        id: `kl-${i + 1}`,
        kanaal: 'beveiliging',
        subdomein: 'id',
        bron: 'sleutelkluis.ontsleuteld',
        prioriteit: 'normaal',
        titel: `Сховище ключів розблоковано #${i + 1}`,
        aangemaaktOp: nu - 10_000 - i * 30_000,
        bijgewerktOp: nu - 10_000 - i * 30_000,
      }),
    ),
    ...Array.from({ length: 4 }, (_, i) =>
      maakGeb({
        id: `ml-${i + 1}`,
        kanaal: 'mail',
        subdomein: 'mail',
        bron: 'gmail.inbox',
        titel: `Новий лист #${i + 1}`,
        aangemaaktOp: nu - 20_000 - i * 30_000,
        bijgewerktOp: nu - 20_000 - i * 30_000,
      }),
    ),
  ];
  const resGroepenBel = groepeerMeldingen(stroom31, stdGroep, { lang: 'uk', nu });
  const resMeldingenBel = groepeerMeldingen(stroom31, { ...stdGroep, belTellerModus: 'meldingen' }, { lang: 'uk', nu });
  const belStandaard = berekenBelTeller(stroom31, stdGroep, { lang: 'uk', nu });
  const belMeldingen = berekenBelTeller(stroom31, { ...stdGroep, belTellerModus: 'meldingen' }, { lang: 'uk', nu });

  // Позначаємо всі 9 Сховища ключів прочитаними — лічильник груп на дзвіночку падає з 3 до 2
  const naKluisGelezen = stroom31.map((g) => (g.id.startsWith('kl-') ? { ...g, status: 'gelezen' as const } : g));
  const belNaGelezen = berekenBelTeller(naKluisGelezen, stdGroep, { lang: 'uk', nu });

  // Прочитані/архівні події всередині потоку не можуть склеювати розірване часове вікно у berekenBelTeller
  const gemengdMetGelezen = [
    maakGeb({ id: 'u1', kanaal: 'mail', subdomein: 'mail', bron: 'gmail', status: 'nieuw', bijgewerktOp: nu }),
    maakGeb({ id: 'r-bridge', kanaal: 'mail', subdomein: 'mail', bron: 'gmail', status: 'gelezen', bijgewerktOp: nu - 10 * 60_000 }),
    maakGeb({ id: 'u2', kanaal: 'mail', subdomein: 'mail', bron: 'gmail', status: 'nieuw', bijgewerktOp: nu - 20 * 60_000 }),
  ];
  const belVenster15m = berekenBelTeller(gemengdMetGelezen, { ...stdGroep, tijdVenster: '15m' }, { lang: 'uk', nu });

  check(
    '3. 18 GitHub + 9 Сховище ключів + 4 Пошта дають 3 групи на дзвіночку (belTeller=3), 31 у режимі meldingen, і миттєво зменшуються після прочитання',
    resGroepenBel.totaalMeldingen === 31 &&
      resGroepenBel.totaalGroepen === 3 &&
      resGroepenBel.ongelezenGroepen === 3 &&
      resGroepenBel.belTeller === 3 &&
      resGroepenBel.groepen.every((gr) => gr.totaalAantal === gr.leden.length && gr.hoofd.id === gr.leden[0].id) &&
      resMeldingenBel.belTeller === 31 &&
      belStandaard.belTeller === 3 &&
      belStandaard.ongelezenGroepen === 3 &&
      belStandaard.ongelezenMeldingen === 31 &&
      belMeldingen.belTeller === 31 &&
      belNaGelezen.ongelezenGroepen === 2 &&
      belNaGelezen.belTeller === 2 &&
      belNaGelezen.ongelezenMeldingen === 22 &&
      belVenster15m.ongelezenGroepen === 2 &&
      belVenster15m.ongelezenMeldingen === 2,
  );

  // 4. Усі 4 режими групування ('slim', 'per_dienst', 'aangepast', 'uit') + oorzaak-keten
  const ketenStroom: MeldingEcosysteemGebeurtenis[] = [
    maakGeb({
      id: 'ket-auth',
      kanaal: 'beveiliging',
      subdomein: 'id',
      bron: 'google.oauth',
      prioriteit: 'hoog',
      titel: 'Ключ Google відкликано — увійдіть повторно',
      bericht: 'Потрібне підтвердження доступу Google',
      aangemaaktOp: nu - 60_000,
      bijgewerktOp: nu - 60_000,
    }),
    maakGeb({
      id: 'ket-mail',
      kanaal: 'mail',
      subdomein: 'mail',
      bron: 'gmail.sync',
      prioriteit: 'hoog',
      titel: 'Пошта Gmail не синхронізується',
      bericht: 'Помилка токена Google',
      aangemaaktOp: nu - 40_000,
      bijgewerktOp: nu - 40_000,
    }),
    maakGeb({
      id: 'ket-cloud',
      kanaal: 'cloud',
      subdomein: 'cloud',
      bron: 'googledrive.sync',
      prioriteit: 'hoog',
      titel: 'Google Диск призупинив оновлення',
      bericht: 'Помилка токена Google',
      aangemaaktOp: nu - 20_000,
      bijgewerktOp: nu - 20_000,
    }),
  ];
  const slimKetenRes = groepeerMeldingen(ketenStroom, stdGroep, { lang: 'uk', tab: 'actief', nu });

  const perDienstMixed = [
    maakGeb({ id: 'pd-1', kanaal: 'github', subdomein: 'github', bron: 'github.push', meta: { actieCode: 'push' }, bijgewerktOp: nu }),
    maakGeb({ id: 'pd-2', kanaal: 'github', subdomein: 'github', bron: 'github.pr', meta: { actieCode: 'pr' }, bijgewerktOp: nu - 5000 }),
    maakGeb({ id: 'pd-3', kanaal: 'mail', subdomein: 'mail', bron: 'gmail.sync', bijgewerktOp: nu - 10_000 }),
  ];
  const perDienstRes = groepeerMeldingen(perDienstMixed, { ...stdGroep, modus: 'per_dienst' }, { lang: 'uk', nu });
  const uitRes = groepeerMeldingen(perDienstMixed, { ...stdGroep, modus: 'uit' }, { lang: 'uk', nu });
  const aangepastPerTypeUit = groepeerMeldingen(
    perDienstMixed,
    {
      ...stdGroep,
      modus: 'aangepast',
      perTypeRegels: {
        github: { groeperen: false, dimensies: [], tijdVenster: '24u' },
      },
    },
    { lang: 'uk', nu },
  );

  check(
    '4. Усі 4 режими (slim із oorzaak-keten, per_dienst, aangepast із perTypeRegels.groeperen=false, uit) працюють детерміновано',
    slimKetenRes.groepen.length === 1 &&
      slimKetenRes.groepen[0].soort === 'oorzaak-keten' &&
      slimKetenRes.groepen[0].totaalAantal === 3 &&
      perDienstRes.groepen.length === 2 &&
      uitRes.groepen.length === 3 &&
      uitRes.groepen.every((g) => g.soort === 'los' && g.totaalAantal === 1) &&
      uitRes.ongelezenGroepen === uitRes.ongelezenMeldingen &&
      aangepastPerTypeUit.groepen.length === 3 &&
      aangepastPerTypeUit.groepen.every((g) => g.soort === 'los'),
  );

  // 5. Часові вікна (gap clustering, зокрема через північ) і розмірність bronOfAccount
  const middernachtBasis = Date.parse('2026-12-14T23:55:00Z');
  const middernachtItems = [
    maakGeb({ id: 'mn-1', kanaal: 'mail', subdomein: 'mail', bron: 'gmail', bijgewerktOp: middernachtBasis }),
    maakGeb({ id: 'mn-2', kanaal: 'mail', subdomein: 'mail', bron: 'gmail', bijgewerktOp: middernachtBasis + 10 * 60_000 }), // +10 хв (00:05)
    maakGeb({ id: 'mn-3', kanaal: 'mail', subdomein: 'mail', bron: 'gmail', bijgewerktOp: middernachtBasis + 30 * 60_000 }), // розрив 20 хв від mn-2
  ];
  const venster15m = groepeerMeldingen(middernachtItems, { ...stdGroep, tijdVenster: '15m' }, { lang: 'uk' });
  const venster1u = groepeerMeldingen(middernachtItems, { ...stdGroep, tijdVenster: '1u' }, { lang: 'uk' });
  const vensterAlles = groepeerMeldingen(
    [
      maakGeb({ id: 'va-1', kanaal: 'mail', subdomein: 'mail', bron: 'gmail', bijgewerktOp: nu }),
      maakGeb({ id: 'va-2', kanaal: 'mail', subdomein: 'mail', bron: 'gmail', bijgewerktOp: nu - 10 * 24 * 3600_000 }),
    ],
    { ...stdGroep, tijdVenster: 'alles' },
    { lang: 'uk' },
  );

  const accountItems = [
    maakGeb({ id: 'acc-1', kanaal: 'mail', subdomein: 'mail', bron: 'gmail', meta: { account: 'work@example.com' }, bijgewerktOp: nu }),
    maakGeb({ id: 'acc-2', kanaal: 'mail', subdomein: 'mail', bron: 'gmail', meta: { account: 'work@example.com' }, bijgewerktOp: nu - 5000 }),
    maakGeb({ id: 'acc-3', kanaal: 'mail', subdomein: 'mail', bron: 'gmail', meta: { account: 'home@example.com' }, bijgewerktOp: nu - 1000 }),
  ];
  const perAccountRes = groepeerMeldingen(
    accountItems,
    { ...stdGroep, modus: 'aangepast', dimensies: ['dienst', 'bronOfAccount'] },
    { lang: 'uk' },
  );

  check(
    '5. Gap-кластеризація tijdVenster (15m не ламається через північ, 20хв розрив ділить, alles об’єднує) і вісь bronOfAccount',
    venster15m.groepen.length === 2 &&
      venster15m.groepen.find((g) => g.leden.some((x) => x.id === 'mn-2'))?.totaalAantal === 2 &&
      venster1u.groepen.length === 1 &&
      venster1u.groepen[0].totaalAantal === 3 &&
      vensterAlles.groepen.length === 1 &&
      vensterAlles.groepen[0].totaalAantal === 2 &&
      perAccountRes.groepen.length === 2,
  );

  // 6. Власні комбіновані групи (aangepasteBundels) та захист критичної безпеки (beveiligingKritiekApart)
  const devVoorkeuren: MeldingGroeperingVoorkeuren = {
    ...stdGroep,
    modus: 'aangepast',
    aangepasteBundels: [
      {
        id: 'dev-code',
        naamUk: 'Розробка та код',
        naamNl: 'Ontwikkeling en code',
        icoon: 'github',
        types: ['github', 'uitrol', 'ai'],
      },
    ],
  };
  const devEnBeveiliging = [
    maakGeb({ id: 'd-gh', kanaal: 'github', subdomein: 'github', bron: 'github.pr', bijgewerktOp: nu }),
    maakGeb({ id: 'd-uit', kanaal: 'systeem', subdomein: 'admin', bron: 'uitrol.voorcontrole', bijgewerktOp: nu - 1000 }),
    maakGeb({ id: 'd-ai', kanaal: 'ai', subdomein: 'ai', bron: 'codex', bijgewerktOp: nu - 2000 }),
    ...Array.from({ length: 3 }, (_, i) =>
      maakGeb({
        id: `kl-safe-${i}`,
        kanaal: 'beveiliging',
        subdomein: 'id',
        bron: 'sleutelkluis.ontsleuteld',
        prioriteit: 'normaal',
        titel: 'Сховище ключів розблоковано',
        bijgewerktOp: nu - 3000 - i * 1000,
      }),
    ),
    maakGeb({
      id: 'sec-crit-1',
      kanaal: 'beveiliging',
      subdomein: 'id',
      bron: 'owner.apparaat.nieuw',
      prioriteit: 'kritiek',
      status: 'nieuw',
      titel: 'Підозрілий вхід із незнайомого пристрою (Це не я / Це я)',
      bijgewerktOp: nu - 500,
    }),
    maakGeb({
      id: 'sec-crit-2',
      kanaal: 'beveiliging',
      subdomein: 'id',
      bron: 'security_warning',
      prioriteit: 'kritiek',
      status: 'nieuw',
      titel: 'Критичне попередження безпеки (Це не я)',
      bijgewerktOp: nu - 600,
    }),
  ];
  const bundelRes = groepeerMeldingen(devEnBeveiliging, devVoorkeuren, { lang: 'uk' });
  const devGroep = bundelRes.groepen.find((g) => g.soort === 'aangepaste-bundel');
  const critGroep = bundelRes.groepen.find((g) => g.soort === 'beveiliging-kritiek');
  const kluisGroep = bundelRes.groepen.find((g) => g.typeSleutel === 'sleutelkluis');

  // При beveiligingKritiekApart: false критична подія потрапляє у звичайний тип (aanmelding / beveiliging)
  const zonderApartRes = groepeerMeldingen(
    [routineLogin, kritiekApparaat],
    { ...stdGroep, modus: 'per_dienst', beveiligingKritiekApart: false },
    { lang: 'uk' },
  );

  check(
    '6. Власна комбінована група збирає GitHub+Uitrol+AI, а критичні запити безпеки не ховаються у Сховищі ключів чи рутинному вході',
    devGroep?.customBundelId === 'dev-code' &&
      devGroep.titelUk === 'Розробка та код' &&
      devGroep.titelNl === 'Ontwikkeling en code' &&
      devGroep.totaalAantal === 3 &&
      critGroep?.totaalAantal === 2 &&
      kluisGroep?.totaalAantal === 3 &&
      !kluisGroep.leden.some((l) => l.id.startsWith('sec-crit')) &&
      zonderApartRes.groepen.length === 1 &&
      zonderApartRes.groepen[0].typeSleutel === 'aanmelding' &&
      zonderApartRes.groepen[0].totaalAantal === 2,
  );

  // 7. Групування працює в історії/архіві (`archief`, `opgelost`, `uitgesteld`, `alle`) та при пошуку (`zoekHits`)
  const historieItems: MeldingEcosysteemGebeurtenis[] = [
    maakGeb({ id: 'ar-1', kanaal: 'github', subdomein: 'github', bron: 'github.push', status: 'archief', titel: 'GitHub release 1', bijgewerktOp: nu }),
    maakGeb({ id: 'ar-2', kanaal: 'github', subdomein: 'github', bron: 'github.push', status: 'archief', titel: 'GitHub release 2', bijgewerktOp: nu - 1000 }),
    maakGeb({ id: 'ar-3', kanaal: 'mail', subdomein: 'mail', bron: 'gmail', status: 'archief', titel: 'Архівний лист', bijgewerktOp: nu - 2000 }),
    maakGeb({ id: 'op-1', kanaal: 'mail', subdomein: 'mail', bron: 'gmail', status: 'opgelost', titel: 'Вирішено 1', bijgewerktOp: nu - 3000 }),
    maakGeb({ id: 'op-2', kanaal: 'mail', subdomein: 'mail', bron: 'gmail', status: 'opgelost', titel: 'Вирішено 2', bijgewerktOp: nu - 4000 }),
    maakGeb({ id: 'ui-1', kanaal: 'ai', subdomein: 'ai', bron: 'gemini', status: 'uitgesteld', titel: 'Відкладено 1', bijgewerktOp: nu - 5000 }),
    maakGeb({ id: 'ui-2', kanaal: 'ai', subdomein: 'ai', bron: 'gemini', status: 'uitgesteld', titel: 'Відкладено 2', bijgewerktOp: nu - 6000 }),
  ];
  const archiefRes = groepeerMeldingen(historieItems, stdGroep, { lang: 'uk', tab: 'archief' });
  const opgelostRes = groepeerMeldingen(historieItems, stdGroep, { lang: 'uk', tab: 'opgelost' });
  const uitgesteldRes = groepeerMeldingen(historieItems, stdGroep, { lang: 'uk', tab: 'uitgesteld' });
  const alleZoekRes = groepeerMeldingen(historieItems, stdGroep, { lang: 'uk', tab: 'alle', zoek: 'release' });

  check(
    '7. Групування діє на вкладках archief, opgelost, uitgesteld та alle і рахує zoekHits при пошуку',
    archiefRes.totaalMeldingen === 3 &&
      archiefRes.groepen.length === 2 &&
      archiefRes.groepen[0].totaalAantal === 2 &&
      opgelostRes.groepen.length === 1 &&
      opgelostRes.groepen[0].totaalAantal === 2 &&
      uitgesteldRes.groepen.length === 1 &&
      uitgesteldRes.groepen[0].totaalAantal === 2 &&
      alleZoekRes.groepen.length === 1 &&
      alleZoekRes.groepen[0].zoekHits === 2 &&
      alleZoekRes.groepen[0].totaalAantal === 2,
  );

  return einde();
}
