// ADR-001 (Етапи 4–5) та зведене доведення зрізів 1–5 (SNELHEID-001 / ONTWERP-001 / двомовність uk-nl):
//   1. Служба оцінки довіри пристроїв (backend/apparaat-vertrouwen.ts) без клієнтських відбитків,
//      30-хвилинне серверне сховище округлених координат транзакції та перехідники для всіх 6 способів входу.
//   2. Усі 8 контекстних сцен листів Розділу 10 ADR-001 (backend/email-bevestiging-sjablonen.ts),
//      сповіщення на стару адресу пошти (1 година на скасування, без коду), перевірка одруківок домену (Левенштейн <= 2)
//      та шифрування пакета коду й підписаних маркерів дій (versleutelEmailCodePakket / ontsleutelEmailCodePakket).
//   3. Адмін-панель керування доставкою (src/beheer/BeheerEmailBezorgingPaneel.tsx), реєстр повторного підтвердження
//      особи (shared/stap-op-beschrijving.ts) та міграція 0393 (werkstaat-continuiteit-v1 увімкнено типово + FORCE RLS).
//   4. Двомовні відповіді спільного маршрутизатора (server/platform/router.ts: 404 / 405 uk ↔ nl),
//      двомовний розбір пропозицій (backend/afstemming-uitbreiding.ts), <a href> у бічному меню (CanoniekOmlijsting.tsx),
//      схуднення реп’яшка tsv_ecosystem_preferences (<= 760 байтів) та мовний закон (0 російських літер, 0 CRLF).
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  AANMELD_VERTROUWEN_ADAPTERS,
  berekenApparaatVertrouwenUitSignalen,
  bewaarTransactiePlaatsBevestiging,
  leesTransactiePlaatsBevestiging,
  wisTransactiePlaatsCache,
  type ApparaatVertrouwenSignalen,
} from '../../backend/apparaat-vertrouwen';
import {
  EMAIL_CONTEXT_BELEID,
  bouwBevestigingsEmailSjabloon,
  bouwOudeEmailWaarschuwingSjabloon,
  controleerEmailDomeinTypfout,
  maskeerEmailCode,
} from '../../backend/email-bevestiging-sjablonen';
import {
  genereerEmailUrlToken,
  ontsleutelEmailCodePakket,
  versleutelEmailCodePakket,
} from '../../backend/email-bevestiging-kern';
import { kuisGeheimenUitTekst, ontleedTekstLokaal } from '../../backend/afstemming-uitbreiding';
import { leesRouterTaal, router, type LambdaEvent } from '../../server/platform/router';
import { json } from '../../server/platform/antwoord';
import { beschrijfStapOp } from '../../shared/stap-op-beschrijving';
import { MAX_COOKIE } from '../../src/gedeelde-voorkeuren';
import { checker } from './hulp/nep-google';

const RU_LETTERS = /[\u0401\u0451\u042a\u044a\u042b\u044b\u042d\u044d]/;

function basisSignalen(extra: Partial<ApparaatVertrouwenSignalen> = {}): ApparaatVertrouwenSignalen {
  return {
    apparaatAanwezig: true,
    apparaatBevestigd: true,
    apparaatLeeftijdDagen: 21,
    dagenSindsLaatstGezien: 2,
    succesvolleSessiesAantal: 5,
    bekendeLanden: new Set(['BE']),
    huidigLand: 'BE',
    anderSchermOfAnoniemNetwerk: false,
    plaatsBevestigdInTransactie: false,
    actieveBlokkadesAantal: 0,
    recentNee24uAantal: 0,
    recentNee7dAantal: 0,
    inactiefDrempelDagen: 90,
    ...extra,
  };
}

function maakLambdaEvent(method: string, pad: string, headers: Record<string, string> = {}): LambdaEvent {
  return {
    headers,
    body: '',
    isBase64Encoded: false,
    rawPath: pad,
    rawQueryString: '',
    queryStringParameters: {},
    requestContext: {
      http: {
        method,
        path: pad,
        sourceIp: '127.0.0.1',
        userAgent: 'mr-eenheidstest',
      },
    },
  };
}

export async function main(): Promise<number> {
  const { check, einde } = checker('adr-001-etappe4-5-en-volledige-afronding');
  const wortel = process.cwd();
  const lees = (rel: string) => readFileSync(join(wortel, rel), 'utf8');

  // ---------------------------------------------------------------------------
  // 1. ADR-001 Етап 4: оцінка довіри пристроїв (apparaat-vertrouwen.ts)
  // ---------------------------------------------------------------------------
  const hoog = berekenApparaatVertrouwenUitSignalen(basisSignalen());
  check(
    'apparaat-vertrouwen: підтверджений пристрій із >=3 входами та знайомою країною отримує рівень hoog і рішення toestaan',
    hoog.vertrouwensScore >= 75 &&
      hoog.niveau === 'hoog' &&
      hoog.beslissing === 'toestaan' &&
      hoog.contextAdvies === 'bekend_apparaat',
    JSON.stringify(hoog),
  );

  const nieuw = berekenApparaatVertrouwenUitSignalen(
    basisSignalen({ apparaatAanwezig: false, apparaatBevestigd: false, apparaatLeeftijdDagen: 0 }),
  );
  check(
    'apparaat-vertrouwen: новий пристрій без __Secure-tsv_apparaat вимагає extra_factor і контекст nieuw_apparaat',
    nieuw.niveau === 'laag' &&
      nieuw.beslissing === 'extra_factor' &&
      nieuw.contextAdvies === 'nieuw_apparaat',
    JSON.stringify(nieuw),
  );

  const afstand = berekenApparaatVertrouwenUitSignalen(
    basisSignalen({ huidigLand: 'US', bekendeLanden: new Set(['BE', 'UA']) }),
  );
  check(
    'apparaat-vertrouwen: інша країна переводить контекст у afstand_inlog із зниженою оцінкою',
    afstand.landGewijzigd === true &&
      afstand.contextAdvies === 'afstand_inlog' &&
      afstand.niveau !== 'hoog',
    JSON.stringify(afstand),
  );

  const inactief = berekenApparaatVertrouwenUitSignalen(
    basisSignalen({ dagenSindsLaatstGezien: 120, inactiefDrempelDagen: 90 }),
  );
  check(
    'apparaat-vertrouwen: пристрій після >90 днів неактивності втрачає автоматичну довіру й отримує сцену terugkeer_inactief',
    inactief.apparaatVerlopenInactief === true &&
      inactief.apparaatCookieGeldig === false &&
      inactief.contextAdvies === 'terugkeer_inactief' &&
      inactief.beslissing === 'extra_factor',
    JSON.stringify(inactief),
  );

  const stapOp = berekenApparaatVertrouwenUitSignalen(basisSignalen(), { stapOpActie: true });
  check(
    'apparaat-vertrouwen: чутлива дія з повторним підтвердженням особи отримує контекст stap_op_actie',
    stapOp.contextAdvies === 'stap_op_actie',
    JSON.stringify(stapOp),
  );

  wisTransactiePlaatsCache();
  const nuMs = 1_750_000_000_000;
  const ongeldigPlaats = bewaarTransactiePlaatsBevestiging({
    transactieId: 'tx-1',
    userId: 'u-1',
    lat: 98.5,
    lon: 4.4,
    nu: nuMs,
  });
  const geldigPlaats = bewaarTransactiePlaatsBevestiging({
    transactieId: 'tx-1',
    userId: 'u-1',
    lat: 50.850346,
    lon: 4.351721,
    nauwkeurigheidM: 25,
    nu: nuMs,
  });
  check(
    'apparaat-vertrouwen: 30-хв серверне сховище місцезнаходження округлює координати до 0.01° та ізолює транзакцію й користувача',
    ongeldigPlaats === null &&
      geldigPlaats !== null &&
      geldigPlaats.afgerondeLat === 50.85 &&
      geldigPlaats.afgerondeLon === 4.35 &&
      leesTransactiePlaatsBevestiging('tx-1', 'u-1', nuMs + 10 * 60_000) !== null &&
      leesTransactiePlaatsBevestiging('tx-1', 'u-2', nuMs + 10 * 60_000) === null &&
      leesTransactiePlaatsBevestiging('tx-1', 'u-1', nuMs + 31 * 60_000) === null,
  );
  wisTransactiePlaatsCache();

  const adapterMethoden = Object.keys(AANMELD_VERTROUWEN_ADAPTERS).sort().join(',');
  const viaPasskeyAdapter = await AANMELD_VERTROUWEN_ADAPTERS.passkey.evalueer({
    userId: '',
    voorgeladenSignalen: basisSignalen({ succesvolleSessiesAantal: 1 }),
  });
  check(
    'apparaat-vertrouwen: зареєстровано всі 6 перехідників способів входу (email_code,google,oauth,passkey,password,telegram)',
    adapterMethoden === 'email_code,google,oauth,passkey,password,telegram' &&
      viaPasskeyAdapter.factoren.includes('cryptografische_passkey'),
    adapterMethoden,
  );

  const vertrouwenBron = lees('backend/apparaat-vertrouwen.ts');
  check(
    'apparaat-vertrouwen: повна відмова від клієнтських відбитків (Canvas, WebGL, AudioContext, navigator.plugins не використовуються у логіці оцінки)',
    !/toDataURL|WebGLRenderingContext|AudioContext|navigator\.plugins|screen\.width/i.test(vertrouwenBron),
  );

  // ---------------------------------------------------------------------------
  // 2. ADR-001 Етап 5: усі 8 контекстних сцен листів, стара пошта (1 год), одруківки та пакет шифрування
  // ---------------------------------------------------------------------------
  const alle8Contexten = [
    'nieuw_apparaat',
    'bekend_apparaat',
    'afstand_inlog',
    'email_wijzigen',
    'wachtwoord_herstel',
    'registratie',
    'terugkeer_inactief',
    'stap_op_actie',
  ] as const;

  check(
    'email-bevestiging-sjablonen: визначено всі 8 контекстних сцен Розділу 10 ADR-001 із власними TTL та лімітами спроб',
    alle8Contexten.every((c) => c in EMAIL_CONTEXT_BELEID) &&
      EMAIL_CONTEXT_BELEID.bekend_apparaat.heeftBrief === false &&
      EMAIL_CONTEXT_BELEID.afstand_inlog.ttlMinuten === 5 &&
      EMAIL_CONTEXT_BELEID.afstand_inlog.maxPogingen === 3 &&
      EMAIL_CONTEXT_BELEID.nieuw_apparaat.ttlMinuten === 10 &&
      EMAIL_CONTEXT_BELEID.registratie.dupliceerSiteEnTelegram === false,
  );

  for (const ctxNaam of alle8Contexten) {
    if (!EMAIL_CONTEXT_BELEID[ctxNaam].heeftBrief) continue;
    const sjUk = bouwBevestigingsEmailSjabloon({
      taal: 'uk',
      code: '482915',
      codeId: '11111111-2222-4333-8444-555555555555',
      context: ctxNaam,
      urlJa: 'https://id.tarasevych.com/email-actie?id=11111111-2222-4333-8444-555555555555&doel=ja&t=abc',
      urlNee: 'https://id.tarasevych.com/email-actie?id=11111111-2222-4333-8444-555555555555&doel=nee&t=def',
      landTekst: 'NL',
      actieTekst: 'Ротація ключів',
    });
    const sjNlMetCode = bouwBevestigingsEmailSjabloon({
      taal: 'nl',
      code: '482915',
      codeId: '11111111-2222-4333-8444-555555555555',
      context: ctxNaam,
      toonCodeInOnderwerp: true,
      urlJa: 'https://id.tarasevych.com/email-actie?id=11111111-2222-4333-8444-555555555555&doel=ja&t=abc',
      urlNee: 'https://id.tarasevych.com/email-actie?id=11111111-2222-4333-8444-555555555555&doel=nee&t=def',
      landTekst: 'NL',
      actieTekst: 'Sleutelrotatie',
    });
    check(
      `email-sjabloon (${ctxNaam}): тема без коду типово (uk), з кодом лише за toonCodeInOnderwerp=true (nl), має plain+HTML+AMP`,
      !sjUk.onderwerp.includes('482915') &&
        sjNlMetCode.onderwerp.includes('482915') &&
        sjUk.htmlLichaam.includes('482915') &&
        sjUk.tekstLichaam.includes('482915') &&
        sjUk.ampHtmlLichaam.includes('amp4email'),
    );
  }

  const oudeMailUk = bouwOudeEmailWaarschuwingSjabloon({
    taal: 'uk',
    gemaskeerdeNieuweEmail: 'n***@tarasevych.com',
    tijdTekst: '2026-12-28 01:00',
    annuleerUrl: 'https://id.tarasevych.com/email-actie?id=11111111-2222-4333-8444-555555555555&doel=nee&t=xyz',
  });
  const oudeMailNl = bouwOudeEmailWaarschuwingSjabloon({
    taal: 'nl',
    gemaskeerdeNieuweEmail: 'n***@tarasevych.com',
    tijdTekst: '2026-12-28 01:00',
    annuleerUrl: 'https://id.tarasevych.com/email-actie?id=11111111-2222-4333-8444-555555555555&doel=nee&t=xyz',
  });
  check(
    'email-sjabloon старої пошти (§10.5): попереджає про 1-годинне вікно охолодження uk/nl і не містить 6-значного коду входу',
    oudeMailUk.onderwerp.includes('1 годину') &&
      oudeMailNl.onderwerp.includes('1 uur') &&
      oudeMailUk.htmlLichaam.includes('n***@tarasevych.com') &&
      !/\b\d{6}\b/.test(oudeMailUk.tekstLichaam),
  );

  const typ1 = controleerEmailDomeinTypfout('pavlo@gmial.com');
  const typ2 = controleerEmailDomeinTypfout('eigenaar@tarasevyc.com');
  const typOk = controleerEmailDomeinTypfout('pavlo@tarasevych.com');
  check(
    'controleerEmailDomeinTypfout (§9.3): розпізнає словникові та Левенштейн <= 2 одруківки доменів і пропускає коректні адреси',
    typ1.heeftTypfout === true &&
      typ1.voorgesteldEmail === 'pavlo@gmail.com' &&
      typ2.heeftTypfout === true &&
      typ2.voorgesteldDomein === 'tarasevych.com' &&
      typOk.heeftTypfout === false &&
      maskeerEmailCode('739184') === '73**84',
  );

  const oudPepper = process.env.EMAIL_CODE_HMAC_PEPPER_V1;
  const oudAes = process.env.EMAIL_CODE_ENC_KEY_V1;
  try {
    process.env.EMAIL_CODE_HMAC_PEPPER_V1 = randomBytes(32).toString('hex');
    process.env.EMAIL_CODE_ENC_KEY_V1 = randomBytes(32).toString('hex');
    const tJa = genereerEmailUrlToken();
    const tNee = genereerEmailUrlToken();
    const pak = versleutelEmailCodePakket({
      userId: 'gebruiker-42',
      transactieId: 'tx-99',
      code: '610428',
      tokenJa: tJa,
      tokenNee: tNee,
    });
    const openOk = ontsleutelEmailCodePakket({
      userId: 'gebruiker-42',
      transactieId: 'tx-99',
      codeEnc: pak.codeEnc,
      keyVersion: pak.keyVersion,
    });
    const openVerkeerdAad = ontsleutelEmailCodePakket({
      userId: 'andere-gebruiker',
      transactieId: 'tx-99',
      codeEnc: pak.codeEnc,
      keyVersion: pak.keyVersion,
    });
    check(
      'versleutelEmailCodePakket: AES-256-GCM захищає код і підписані маркери посилань із прив’язкою AAD до користувача й транзакції',
      tJa.length === 43 &&
        openOk?.code === '610428' &&
        openOk?.tokenJa === tJa &&
        openOk?.tokenNee === tNee &&
        openVerkeerdAad === null,
    );
  } finally {
    if (oudPepper === undefined) delete process.env.EMAIL_CODE_HMAC_PEPPER_V1;
    else process.env.EMAIL_CODE_HMAC_PEPPER_V1 = oudPepper;
    if (oudAes === undefined) delete process.env.EMAIL_CODE_ENC_KEY_V1;
    else process.env.EMAIL_CODE_ENC_KEY_V1 = oudAes;
  }

  // ---------------------------------------------------------------------------
  // 3. Зріз 4: двомовний маршрутизатор (404 / 405 uk ↔ nl) та двомовний розбір пропозицій
  // ---------------------------------------------------------------------------
  const proefRouter = router({
    'POST /api/proef': [async () => json({ ok: true })],
  });
  const r404Uk = await proefRouter(maakLambdaEvent('GET', '/api/onbekend', { 'Accept-Language': 'uk-UA,uk;q=0.9' }));
  const r404Nl = await proefRouter(maakLambdaEvent('GET', '/api/onbekend', { Cookie: 'tsv_lang=nl' }));
  const r405Uk = await proefRouter(maakLambdaEvent('GET', '/api/proef', { Cookie: 'tsv_ecosystem_preferences=%7B%22lang%22%3A%22uk%22%7D' }));
  const r405Nl = await proefRouter(maakLambdaEvent('GET', '/api/proef', { 'Accept-Language': 'nl-BE,nl;q=0.9' }));

  check(
    'server/platform/router.ts: повертає двомовні 404 і 405 (uk ↔ nl) без англійського "Not found" чи "Method not allowed"',
    leesRouterTaal({ Cookie: 'tsv_lang=nl' }) === 'nl' &&
      leesRouterTaal({ 'Accept-Language': 'uk,nl;q=0.8' }) === 'uk' &&
      r404Uk.statusCode === 404 &&
      r404Uk.body.includes('Маршрут не знайдено') &&
      r404Nl.statusCode === 404 &&
      r404Nl.body.includes('Route niet gevonden') &&
      r405Uk.statusCode === 405 &&
      r405Uk.body.includes('Метод запиту не дозволено') &&
      r405Nl.statusCode === 405 &&
      r405Nl.body.includes('Methode niet toegestaan'),
  );

  const gekuistNl = kuisGeheimenUitTekst('password=zeergeheim123', 'nl');
  const gekuistUk = kuisGeheimenUitTekst('пароль: дуже_таємно_123', 'uk');
  const ontleedUk = ontleedTekstLokaal('Критична безпека пошти: сервер має перевіряти підпис.', 'uk');
  const ontleedNl = ontleedTekstLokaal('Kritieke beveiliging van mail: de server moet de handtekening controleren.', 'nl');
  check(
    'backend/afstemming-uitbreiding.ts: маскує таємниці й класифікує картки чистою українською та нідерландською мовами',
    gekuistNl.geschoond.includes('[verborgen]') &&
      gekuistUk.geschoond.includes('[приховано]') &&
      ontleedUk.categorie === 'безпека' &&
      ontleedNl.categorie === 'beveiliging' &&
      ontleedUk.prioriteit === 'P0' &&
      ontleedNl.prioriteit === 'P0',
  );

  // ---------------------------------------------------------------------------
  // 4. Реєстр повторного підтвердження особи, міграція 0393, бічне меню <a href> та мовний закон
  // ---------------------------------------------------------------------------
  const stapOpPaden = [
    '/api/owner/email-bevestiging/blokkades/ontgrendelen',
    '/api/owner/email-bevestiging/bestuur',
    '/api/owner/email-bevestiging/bevriezing',
    '/api/owner/email-bevestiging/profielen/volgorde',
    '/api/owner/email-bevestiging/dkim/roteer',
  ];
  check(
    'shared/stap-op-beschrijving.ts: усі 5 захищених маршрутів поштового каналу мають власний двомовний опис із наслідками',
    stapOpPaden.every((p) => {
      const b = beschrijfStapOp(undefined, p, { bevriezen: true });
      return b.bekend === true && !b.algemeen && b.uk.length > 10 && b.nl.length > 10;
    }),
  );

  const mig0393 = lees('migrations/0393_werkstaat_standaard_aan_en_email_etappe4_5.sql');
  const rechtenSql = lees('migrations/rechten.sql');
  const omlijsting = lees('src/CanoniekOmlijsting.tsx');
  const gedeeldeVoork = lees('src/gedeelde-voorkeuren.ts');
  const instellingenWeergave = lees('src/InstellingencentrumWeergave.tsx');

  check(
    'migrations/0393 + rechten.sql: werkstaat-continuiteit-v1 увімкнено типово (aan = true, standaard = true) і всі 3 нові поштові таблиці під FORCE ROW LEVEL SECURITY',
    mig0393.includes("WHERE sleutel = 'werkstaat-continuiteit-v1'") &&
      mig0393.includes('SET aan = true') &&
      mig0393.includes('email_kanaal_bestuur ENABLE ROW LEVEL SECURITY') &&
      mig0393.includes('email_kanaal_bestuur FORCE ROW LEVEL SECURITY') &&
      mig0393.includes('email_dkim_sleutels FORCE ROW LEVEL SECURITY') &&
      mig0393.includes('email_registratie_blokkades FORCE ROW LEVEL SECURITY') &&
      rechtenSql.includes('app.email_kanaal_bestuur') &&
      rechtenSql.includes('app.email_dkim_sleutels') &&
      rechtenSql.includes('app.email_registratie_blokkades'),
  );

  check(
    'CanoniekOmlijsting (<a href>), gedeelde-voorkeuren (MAX_COOKIE = 760) та InstellingencentrumWeergave (без заглушки settings-future)',
    omlijsting.includes('isNieuwTabbladKlik') &&
      omlijsting.includes('<a href={doelHref||') &&
      MAX_COOKIE === 760 &&
      gedeeldeVoork.includes('MAX_COOKIE=760') &&
      !instellingenWeergave.includes('data-settings-future'),
  );

  const gecontroleerdeBestanden = [
    'migrations/0393_werkstaat_standaard_aan_en_email_etappe4_5.sql',
    'migrations/rechten.sql',
    'backend/apparaat-vertrouwen.ts',
    'backend/email-bevestiging-kern.ts',
    'backend/email-bevestiging-sjablonen.ts',
    'backend/email-bevestiging-dienst.ts',
    'backend/email-bevestiging-bezorging.ts',
    'backend/email-bevestiging-routes.ts',
    'backend/afstemming-uitbreiding.ts',
    'backend/uitrol-opmerkingen.ts',
    'backend/uitrol-goedkeuring.ts',
    'backend/uitrol-github.ts',
    'backend/sitebouwer-media.ts',
    'server/platform/router.ts',
    'shared/beheer-journaal.ts',
    'shared/cloud-gedeeld-pad.ts',
    'shared/stap-op-beschrijving.ts',
    'src/beheer/BeheerEmailBezorgingPaneel.tsx',
    'src/BeheerConsoleWeergave.tsx',
    'src/CanoniekOmlijsting.tsx',
    'src/gedeelde-voorkeuren.ts',
    'src/InstellingencentrumWeergave.tsx',
    'src/platform/werkstaat-opslag.ts',
    'src/agenten/VaardighedenBeheer.tsx',
    'tests/eenheid/adr-001-etappe4-5-en-volledige-afronding.test.ts',
  ];
  const metRu = gecontroleerdeBestanden.filter((p) => RU_LETTERS.test(lees(p)));
  const metCrlf = gecontroleerdeBestanden.filter((p) => lees(p).includes('\r\n'));
  check(
    'Мовний закон та LF-інваріант: 0 російських літер і 0 CRLF у всіх 25 змінених і нових файлах зрізів 1–5',
    metRu.length === 0 && metCrlf.length === 0,
    `ru=${metRu.join(',')} crlf=${metCrlf.join(',')}`,
  );

  // ---------------------------------------------------------------------------
  // 5. Наскрізне доведення на живій PostgreSQL 18.6 та FORCE RLS (коли підключена БД)
  // ---------------------------------------------------------------------------
  if (process.env.DATABASE_URL_SYSTEM && process.env.DATABASE_URL_APP) {
    const { getPool, closePool } = await import('../../server/platform/pg');
    const { alsGebruiker } = await import('../../backend/ai-toestemmingen');
    const { opmerkingenLijst, opmerkingPlaatsen, opmerkingModeratieUitvoeren } = await import('../../backend/uitrol-opmerkingen');
    const { markUitrolSiteNotificationsRead } = await import('../../backend/uitrol-goedkeuring');
    const { maakPgSiteBouwerMediaOpslag } = await import('../../backend/sitebouwer-media');
    const { vraagEmailCodeAan, verifieerEmailCode } = await import('../../backend/email-bevestiging-dienst');
    const { leesEmailKanaalGereedheid } = await import('../../backend/email-bevestiging-kern');
    const { emailBevestigingRoutes } = await import('../../backend/email-bevestiging-routes');

    const oudHmac = process.env.EMAIL_CODE_HMAC_PEPPER_V1;
    const oudEnc = process.env.EMAIL_CODE_ENC_KEY_V1;
    process.env.EMAIL_CODE_HMAC_PEPPER_V1 = oudHmac || randomBytes(32).toString('hex');
    process.env.EMAIL_CODE_ENC_KEY_V1 = oudEnc || randomBytes(32).toString('hex');

    const sys = getPool('systeem');
    const appPool = getPool('app');
    const testUserA = 'usr_pg18_test_owner_a';
    const testUserB = 'usr_pg18_test_member_b';
    const testRelease = '20991231-235959';
    const ecoUuid = '00000000-0000-4000-8000-000000009391';
    const siteId = '00000000-0000-4000-8000-000000009393';

    try {
      let alleGeweigerd = true;
      for (const tbl of ['email_dkim_sleutels', 'email_kanaal_bestuur', 'email_registratie_blokkades']) {
        try {
          await appPool.query(`SELECT count(*) FROM app.${tbl}`);
          alleGeweigerd = false;
        } catch (e: unknown) {
          if ((e as { code?: string })?.code !== '42501') alleGeweigerd = false;
        }
      }
      check(
        'PostgreSQL 18.6 FORCE RLS: роль mijnruimte_app отримує відмову 42501 на всіх 3 системних поштових таблицях 0393',
        alleGeweigerd,
      );

      await alsGebruiker(testUserA, async (q) => {
        await q(`SELECT set_config('app.ruimte', 'prive', true)`);
        await q(
          `INSERT INTO app.melding_ecosysteem_gebeurtenissen
             (id, user_id, ruimte, kanaal, subdomein, bron, status, titel, bericht, meta, gelezen_op)
           VALUES ($1::uuid, $2, 'prive', 'bel', 'admin', 'updates', 'nieuw', 'Оновлення', 'Перевірка', '{"soort":"uitrol_opmerking"}'::jsonb, NULL)
           ON CONFLICT (id) DO UPDATE SET status = 'nieuw', gelezen_op = NULL`,
          [ecoUuid, testUserA],
        );
      });
      await markUitrolSiteNotificationsRead(testUserA);
      const gelezenR = await alsGebruiker(testUserA, async (q) => {
        await q(`SELECT set_config('app.ruimte', 'prive', true)`);
        return q(`SELECT status, gelezen_op FROM app.melding_ecosysteem_gebeurtenissen WHERE id = $1::uuid`, [ecoUuid]);
      });
      check(
        'PostgreSQL 18.6 FORCE RLS: markUitrolSiteNotificationsRead гасить непрочитану подію розгортань під alsGebruiker',
        gelezenR.rows[0]?.status === 'gelezen' && Boolean(gelezenR.rows[0]?.gelezen_op),
      );

      const acteurA = { id: testUserA, naam: 'Власник А', email: 'a@tarasevych.com', rol: 'owner' as const };
      const acteurB = { id: testUserB, naam: 'Учасник Б', email: 'b@tarasevych.com', rol: 'user' as const };
      const toekomstIso = new Date(Date.now() + 3600_000).toISOString();
      const nieuw = await opmerkingPlaatsen(acteurA, {
        uitrolSleutel: testRelease,
        versie: testRelease,
        tekst: 'Запланований майбутній коментар',
        geplandVoor: toekomstIso,
      });
      const lijstVoorAuteur = await opmerkingenLijst(acteurA, { uitrolSleutel: testRelease });
      const lijstVoorAnder = await opmerkingenLijst(acteurB, { uitrolSleutel: testRelease });
      const opmId = nieuw.opmerking.id;
      await sys.query(`UPDATE app.uitrol_opmerkingen SET verwijderd_op = now(), verwijderd_door = 'Власник А' WHERE id = $1::uuid`, [opmId]);
      const wis = await opmerkingModeratieUitvoeren(acteurA, {
        uitrolSleutel: testRelease,
        handeling: 'verwijderd-audit-wissen',
      });
      const naWis = await opmerkingenLijst(acteurA, { uitrolSleutel: testRelease });
      check(
        'PostgreSQL 18.6: майбутній запланований коментар бачить лише автор, а очищення видалених коментарів зберігається в БД',
        Boolean(opmId) &&
          lijstVoorAuteur.opmerkingen.some((r) => r.tekst === 'Запланований майбутній коментар') &&
          !lijstVoorAnder.opmerkingen.some((r) => r.tekst === 'Запланований майбутній коментар') &&
          wis.ok === true &&
          Number((wis as { gewistAantal?: number }).gewistAantal || 0) >= 1 &&
          !naWis.opmerkingen.some((r) => r.id === opmId),
      );

      const mediaOpslag = maakPgSiteBouwerMediaOpslag();
      const ladeA = { userId: testUserA, ruimte: 'prive' as const };
      const ladeB = { userId: testUserB, ruimte: 'prive' as const };
      await alsGebruiker(testUserA, async (q) => {
        await q(`SELECT set_config('app.ruimte', 'prive', true)`);
        await q(
          `INSERT INTO app.sitebouwer_sites (id, user_id, ruimte, slug, titel, status)
           VALUES ($1::uuid, $2, 'prive', 'pg18-proef-site', 'Пробний сайт', 'concept')
           ON CONFLICT (id) DO NOTHING`,
          [siteId, testUserA],
        );
      });
      const gemaakteMappen = await mediaOpslag.maakMap(ladeA, { siteId, mapPad: '/galerij-2026' });
      const mediaA = await mediaOpslag.lijstMedia(ladeA, siteId);
      const mediaB = await mediaOpslag.lijstMedia(ladeB, siteId);
      check(
        'PostgreSQL 18.6 FORCE RLS: порожня тека бібліотеки медіа SiteBouwer зберігається в БД і ізольована від іншого користувача',
        gemaakteMappen.includes('/galerij-2026') &&
          mediaA.mappen.includes('/galerij-2026') &&
          !mediaB.mappen.includes('/galerij-2026'),
      );

      const bindingHash = 'a'.repeat(64);
      const aanvraag = await vraagEmailCodeAan({
        userId: testUserA,
        email: 'a@tarasevych.com',
        context: 'registratie',
        transactieId: 'tx_pg18_ctx_iso_1',
        aanmeldBindingHash: bindingHash,
        ip: '127.0.0.1',
        isEigenaar: false,
        vertrouwdApparaat: false,
        vlagAan: true,
        taal: 'uk',
      });
      let contextGeisoleerd = false;
      if (aanvraag.ok && aanvraag.codeVoorGeheugen) {
        const verkeerdeCtx = await verifieerEmailCode({
          codeId: aanvraag.codeId,
          code: aanvraag.codeVoorGeheugen,
          aanmeldBindingHash: bindingHash,
          ip: '127.0.0.1',
          vertrouwdApparaat: false,
          verwachteContext: 'wachtwoord_herstel',
        });
        const juisteCtx = await verifieerEmailCode({
          codeId: aanvraag.codeId,
          code: aanvraag.codeVoorGeheugen,
          aanmeldBindingHash: bindingHash,
          ip: '127.0.0.1',
          vertrouwdApparaat: false,
          verwachteContext: 'registratie',
        });
        contextGeisoleerd = verkeerdeCtx.ok === false && juisteCtx.ok === true;
      }

      await sys.query(`UPDATE app.email_kanaal_bestuur SET kanaal_bevroren = true, bevroren_reden = 'PG18 перевірка' WHERE id = 'globaal'`);
      const gereedBevroren = await leesEmailKanaalGereedheid(true);
      const routes = emailBevestigingRoutes({
        requireSession: async () => ({ ok: true, user: { id: testUserA, email: 'a@tarasevych.com', role: 'owner' } } as never),
        stepUp: async () => null,
        aanmeld: {
          vlagAan: async () => true,
          bindingKlopt: async () => true,
          voltooiAanmelding: async () => ({ statusCode: 200, headers: {}, body: '{}' }),
        } as never,
      });
      const statusHandler = routes['GET /api/owner/email-bevestiging/status'][0] as unknown as (rc: unknown) => Promise<{ body: string }>;
      const statusResp = await statusHandler({
        event: { httpMethod: 'GET', path: '/api/owner/email-bevestiging/status', headers: {}, queryStringParameters: { service: 'admin' } },
        body: {},
      });
      const statusJson = JSON.parse(statusResp.body) as {
        ok: boolean;
        kanaal: { bevroren: boolean; gereed: boolean; reden: string };
        bestuur: { kanaalBevroren: boolean };
      };
      check(
        'PostgreSQL 18.6 ADR-001: контекст коду ізольовано між сценами, а аварійна заморозка каналу миттєво відбивається у статусі адмін-панелі',
        contextGeisoleerd &&
          gereedBevroren.bevroren === true &&
          gereedBevroren.klaar === false &&
          statusJson.ok === true &&
          statusJson.kanaal.bevroren === true &&
          statusJson.kanaal.gereed === false &&
          statusJson.kanaal.reden === 'EMAIL_KANAAL_BEVROREN' &&
          statusJson.bestuur.kanaalBevroren === true,
      );
    } finally {
      await sys.query(`UPDATE app.email_kanaal_bestuur SET kanaal_bevroren = false, bevroren_op = NULL, bevroren_reden = '' WHERE id = 'globaal'`).catch(() => undefined);
      await sys.query(`DELETE FROM app.melding_ecosysteem_gebeurtenissen WHERE id = $1::uuid`, [ecoUuid]).catch(() => undefined);
      await sys.query(`DELETE FROM app.uitrol_opmerkingen WHERE uitrol_sleutel = $1`, [testRelease]).catch(() => undefined);
      await sys.query(`DELETE FROM app.sitebouwer_sites WHERE id = $1::uuid`, [siteId]).catch(() => undefined);
      await sys.query(`DELETE FROM app.email_wachtrij WHERE code_id IN (SELECT id FROM app.email_aanmeld_codes WHERE user_id = $1)`, [testUserA]).catch(() => undefined);
      await sys.query(`DELETE FROM app.email_aanmeld_codes WHERE user_id = $1`, [testUserA]).catch(() => undefined);
      await closePool().catch(() => undefined);
      if (oudHmac === undefined) delete process.env.EMAIL_CODE_HMAC_PEPPER_V1;
      else process.env.EMAIL_CODE_HMAC_PEPPER_V1 = oudHmac;
      if (oudEnc === undefined) delete process.env.EMAIL_CODE_ENC_KEY_V1;
      else process.env.EMAIL_CODE_ENC_KEY_V1 = oudEnc;
    }
  }

  return einde();
}
