// KERN-GRAF-001 (07.12.2026) — перевірка Хвилі 1 (M1):
//   1) Канонічні URI `mr://<ruimte>/<dienst>/<soort>/<id>`, захист від обходу шляху, PII та секретів;
//   2) Ядро просторів (13 служб, двомовні DIENST_NAAM, самостійна служба `notities` та розширений список `DIENSTEN`);
//   3) Типово вимкнений прапорець `ecosysteem-koppelingen-v1`, маршрути API, 9 UI-панелей та реєстр сповіщень;
//   4) Міграція 0362 (ідемпотентність, права, FORCE ROW LEVEL SECURITY), `inLade` та ізоляція між користувачами й просторами.
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checker } from './hulp/nep-google';
import {
  ECOSYSTEEM_RELATIES,
  MR_URI_RE,
  RELATIE_NAAM,
  bouwMrUri,
  isGeldigeRelatie,
  isMrUri,
  mrUriNaarRoute,
  parseMrUri,
  veiligeMailUriId,
  veiligeMrUriId,
} from '../../shared/ecosysteem-uri';
import {
  DEELBARE_DIENSTEN,
  DIENST_ALIAS,
  DIENST_NAAM,
  dienstOf,
} from '../../shared/ruimte-scheiding';
import { VLAG_UITLEG } from '../../shared/vlaggen';
import { ACTIE_LABELS, categorieVan } from '../../shared/beheer-journaal';
import { MELDINGEN } from '../../shared/meldingen-catalogus';
import {
  EcosysteemKoppelingFout,
  ecosysteemKoppelingenRoutes,
  inLade,
  isEcosysteemKoppelingenAan,
  lijstEcosysteemKoppelingen,
  registreerEcosysteemKoppeling,
  verwijderEcosysteemKoppeling,
  zetEcosysteemKoppelingenVlagVoorTest,
} from '../../backend/ecosysteem-koppelingen';
import { getPool } from '../../server/platform/pg';

const lees = (rel: string) => readFileSync(join(process.cwd(), rel), 'utf8');

function gooit(fn: () => unknown): boolean {
  try {
    fn();
    return false;
  } catch {
    return true;
  }
}

export async function main(): Promise<number> {
  const { check, einde } = checker('ecosysteem-uri-en-koppelingen');

  // ------------------------------------------------------------------ 1. mr:// URI та захист
  const geldigeUri = bouwMrUri({
    ruimte: 'prive',
    dienst: 'notities',
    soort: 'notitie',
    id: '11111111-2222-4333-8444-555555555555',
  });
  check(
    'bouwMrUri та parseMrUri коректно збирають і розбирають канонічну адресу mr://',
    geldigeUri === 'mr://prive/notities/notitie/11111111-2222-4333-8444-555555555555'
      && MR_URI_RE.test(geldigeUri)
      && isMrUri(geldigeUri)
      && parseMrUri(geldigeUri)?.dienst === 'notities',
  );

  const techRepoUri = bouwMrUri({
    ruimte: 'technisch',
    dienst: 'github',
    soort: 'repo',
    id: 'owner:mijn-ruimte',
  });
  check(
    'mrUriNaarRoute перетворює перевірений URI на внутрішній маршрут без секретів',
    mrUriNaarRoute(geldigeUri) === '/notities?ruimte=prive&soort=notitie&bron=11111111-2222-4333-8444-555555555555'
      && mrUriNaarRoute(techRepoUri) === '/github?ruimte=technisch&soort=repo&bron=owner%3Amijn-ruimte',
  );

  const onveiligeUris = [
    'https://hub.tarasevych.com/notities/1',
    'mr://ander/notities/notitie/1',
    'mr://prive/notities/notitie/../geheim',
    'mr://prive/notities/notitie/a..b',
    'mr://prive/notities/notitie/a%2fb',
    'mr://prive/notities/notitie/a%2e%2eb',
    'mr://prive/notities/notitie/a/b',
    'mr://prive/notities/notitie/a?x=1',
    'mr://prive/notities/notitie/a#frag',
    'mr://prive/mail/bericht/gebruiker@example.com',
    'mr://technisch/github/repo/ghp_1234567890abcdef',
    'mr://technisch/ai/sleutel/sk-secret1234567890',
    'mr://prive/notities/notitie/..',
    'mr://prive/notities/notitie/',
    'mr://prive/evil_dienst/notitie/1',
    'mr://prive/__proto__/notitie/1',
    'mr://prive/constructor/notitie/1',
    `mr://prive/ai/sessie/${'eyJhbGciOiJIUzI1NiJ9'}.${'eyJzdWIiOiIxMjMifQ'}.signature123456`,
    `mr://prive/cloud/bestand/${'AKIA'}${'IOSFODNN7EXAMPLE'}`,
    `mr://prive/crm/klant/${'sk_live_'}${'1234567890abcdef'}`,
    `mr://prive/crm/klant/${'sk_test_'}${'1234567890abcdef'}`,
  ];
  check(
    'parseMrUri та isMrUri відхиляють обхід шляху, невідому службу/__proto__/constructor, PII (e-mail) і секрети (JWT/AWS/Stripe)',
    onveiligeUris.every((u) => !isMrUri(u) && parseMrUri(u) === null && mrUriNaarRoute(u) === null),
  );

  check(
    'bouwMrUri кидає помилку на обхід шляху, PII, невірний простір або невідому службу/__proto__/constructor',
    gooit(() => bouwMrUri({ ruimte: 'prive', dienst: 'cloud', soort: 'bestand', id: '../secret' }))
      && gooit(() => bouwMrUri({ ruimte: 'prive', dienst: 'mail', soort: 'bericht', id: 'mens@domein.nl' }))
      && gooit(() => bouwMrUri({ ruimte: 'geheim' as 'prive', dienst: 'cloud', soort: 'bestand', id: '1' }))
      && gooit(() => bouwMrUri({ ruimte: 'prive', dienst: 'evil_dienst', soort: 'notitie', id: '1' }))
      && gooit(() => bouwMrUri({ ruimte: 'prive', dienst: '__proto__', soort: 'notitie', id: '1' }))
      && gooit(() => bouwMrUri({ ruimte: 'prive', dienst: 'constructor', soort: 'notitie', id: '1' })),
  );

  check(
    'усі зв’язки ECOSYSTEEM_RELATIES (включно з vervolg_op, bevat, synchroon_met, ingepland_op) мають двомовні підписи uk/nl',
    ECOSYSTEEM_RELATIES.length === 10
      && ['vervolg_op', 'bevat', 'synchroon_met', 'ingepland_op'].every((r) => isGeldigeRelatie(r))
      && ECOSYSTEEM_RELATIES.every((r) => isGeldigeRelatie(r) && Boolean(RELATIE_NAAM[r]?.uk) && Boolean(RELATIE_NAAM[r]?.nl)),
  );

  const mailEmailSha = `m_${createHash('sha256').update('gebruiker@example.com:msg-42').digest('hex').slice(0, 32)}`;
  check(
    'veiligeMailUriId і veiligeMrUriId детерміновані, без Node-імпортів, маскують PII та збігаються з MailDienstBruggen',
    veiligeMailUriId('acc-1', 'msg-1') === 'acc-1:msg-1'
      && veiligeMailUriId('gebruiker@example.com', 'msg-42') === mailEmailSha
      && veiligeMrUriId('acc-1:msg-1') === 'acc-1:msg-1'
      && isMrUri(`mr://prive/mail/bericht/${veiligeMailUriId('gebruiker@example.com', 'msg-42')}`)
      && lees('src/mail/MailDienstBruggen.tsx').includes('veiligeMailUriId(accountId, messageId)')
      && lees('backend/mail-bruggen.ts').includes('veiligeMailUriId('),
  );

  // ------------------------------------------------------------------ 2. Ядро просторів (13 служб) та DIENSTEN
  const verwachteDiensten = [
    'mail', 'cloud', 'agenda', 'contacten', 'ai', 'bord', 'github',
    'notities', 'crm', 'huis', 'social', 'afstemming', 'geheugen',
  ];
  check(
    'DEELBARE_DIENSTEN містить усі 13 унікальних служб із двомовним DIENST_NAAM',
    DEELBARE_DIENSTEN.length === 13
      && new Set(DEELBARE_DIENSTEN).size === 13
      && verwachteDiensten.every((d) => (DEELBARE_DIENSTEN as readonly string[]).includes(d))
      && DEELBARE_DIENSTEN.every((d) => Boolean(DIENST_NAAM[d]?.uk) && Boolean(DIENST_NAAM[d]?.nl)),
  );

  check(
    'DIENST_ALIAS відображає notes→notities, taken→bord, klant→crm, woning→huis, stream→geheugen, zvirka→afstemming',
    DIENST_ALIAS.notes === 'notities'
      && dienstOf('notities') === 'notities'
      && dienstOf('notes') === 'notities'
      && dienstOf('taken') === 'bord'
      && dienstOf('tasks') === 'bord'
      && dienstOf('board') === 'bord'
      && dienstOf('klant') === 'crm'
      && dienstOf('klanten') === 'crm'
      && dienstOf('woning') === 'huis'
      && dienstOf('smarthome') === 'huis'
      && dienstOf('stream') === 'geheugen'
      && dienstOf('zvirka') === 'afstemming',
  );

  const geheugenTakenBron = lees('backend/geheugen-taken.ts');
  check(
    'backend/geheugen-taken.ts розширює DIENSTEN на crm, identity, admin, social, notities, agenda',
    ['crm', 'identity', 'admin', 'social', 'notities', 'agenda'].every((s) => geheugenTakenBron.includes(`'${s}'`)),
  );

  const rbgBron = lees('backend/ruimte-bord-github.ts');
  const notitiesBron = lees('backend/notities-vnext.ts');
  check(
    'notitiePoort / notitieLade підключено в ruimte-bord-github.ts та notities-vnext.ts із спільним inLade',
    rbgBron.includes('export const notitiePoort')
      && rbgBron.includes('export async function notitieLade')
      && notitiesBron.includes('notitieLade')
      && notitiesBron.includes('inLade(')
      && !notitiesBron.includes('bordLade('),
  );

  // ------------------------------------------------------------------ 3. Прапорець, реєстр, межа клієнта й 9 UI-панелей
  check(
    'прапорець ecosysteem-koppelingen-v1 описаний двомовно в shared/vlaggen.ts',
    Boolean(VLAG_UITLEG['ecosysteem-koppelingen-v1']?.naam?.[0])
      && Boolean(VLAG_UITLEG['ecosysteem-koppelingen-v1']?.naam?.[1]),
  );

  check(
    'коди дій owner.ecosysteem.koppeling.* зареєстровані в ACTIE_LABELS, categorie=integraties та MELDINGEN',
    Boolean(ACTIE_LABELS['owner.ecosysteem.koppeling.aangemaakt']?.[0])
      && Boolean(ACTIE_LABELS['owner.ecosysteem.koppeling.verwijderd']?.[1])
      && categorieVan('owner.ecosysteem.koppeling.aangemaakt') === 'integraties'
      && categorieVan('owner.ecosysteem.koppeling.verwijderd') === 'integraties'
      && MELDINGEN.some((m) => m.soort === 'owner.ecosysteem.koppeling.aangemaakt' && m.kanaal === 'activiteit')
      && MELDINGEN.some((m) => m.soort === 'owner.ecosysteem.koppeling.verwijderd' && m.kanaal === 'activiteit'),
  );

  const clientBestanden = [
    'shared/ecosysteem-uri.ts',
    'src/ecosysteem/ecosysteem-koppelingen-client.ts',
    'src/ecosysteem/GekoppeldeMiddelenBalk.tsx',
  ];
  check(
    'клієнтські модулі графа не містять імпортів node:*',
    clientBestanden.every((pad) => !/from ['"]node:/.test(lees(pad))),
  );

  const uiMounts = [
    'src/mail/MailDienstBruggen.tsx',
    'src/cloud-vnext/DetailPaneel.tsx',
    'src/notities/NotitieKoppelingenBlok.tsx',
    'src/agenda/v3/onderdelen/GebeurtenisDetail.tsx',
    'src/klantrelatiebeheer/Koppelingen.tsx',
    'src/ai-ecosysteem/GeheugenTakenPaneel.tsx',
    'src/werkblad/onderdelen/Taken.tsx',
    'src/afstemming-vnext/KaartDetail.tsx',
    'src/github/SpiegelEnBrugPaneel.tsx',
    'src/huis/onderdelen/Apparaten.tsx',
  ];
  check(
    'усі 9 службових поверхонь монтують GekoppeldeMiddelenBalk і передають tabContext',
    uiMounts.every((pad) => {
      const bron = lees(pad);
      return bron.includes('GekoppeldeMiddelenBalk') && bron.includes('tabContext={');
    }),
  );

  check(
    'GekoppeldeMiddelenBalk та ecosysteem-koppelingen-client підставляють ecosystemTabContext() за замовчуванням',
    lees('src/ecosysteem/GekoppeldeMiddelenBalk.tsx').includes('ecosystemTabContext()')
      && lees('src/ecosysteem/ecosysteem-koppelingen-client.ts').includes('ecosystemTabContext()'),
  );

  check(
    'backend/geheugen-taken.ts і backend/mail-bruggen.ts використовують inLade замість прямого alsGebruiker',
    !geheugenTakenBron.includes('alsGebruiker(')
      && geheugenTakenBron.includes('inLade(')
      && !lees('backend/mail-bruggen.ts').includes('alsGebruiker(')
      && lees('backend/mail-bruggen.ts').includes('inLade('),
  );

  // Перевірка маршрутів за вимкненого прапорця (типово вимкнено)
  zetEcosysteemKoppelingenVlagVoorTest(null);
  const routes = ecosysteemKoppelingenRoutes(async () => ({
    service: 'hub',
    user: { id: 'test-user-uit', status: 'approved', role: 'owner' },
  }));
  const uitResp = await routes['POST /api/owner/ecosysteem/koppelingen/lijst'][0]({
    event: {},
    body: { dienst: 'notities', soort: 'notitie', id: 'n1' },
  } as never) as unknown as { statusCode?: number; body?: string };
  check(
    'маршрут /api/owner/ecosysteem/koppelingen/lijst повертає 403 коли прапорець типово вимкнений',
    uitResp?.statusCode === 403 && String(uitResp?.body || '').includes('ECOSYSTEEM_KOPPELINGEN_UIT'),
  );

  // Валідація UUID у verwijderEcosysteemKoppeling повертає 400 до звернення в БД
  let ongeldigeUuid400 = false;
  try {
    await verwijderEcosysteemKoppeling({ userId: 'test-uuid-user', ruimte: 'prive' }, { id: 'niet-een-uuid' });
  } catch (e) {
    ongeldigeUuid400 = e instanceof EcosysteemKoppelingFout && e.code === 'ID_ONGELDIG' && e.status === 400;
  }
  zetEcosysteemKoppelingenVlagVoorTest(async () => true);
  const delRoute400 = await routes['POST /api/owner/ecosysteem/koppelingen/verwijderen'][0]({
    event: {},
    body: { id: 'ongeldige-uuid' },
  } as never) as unknown as { statusCode?: number; body?: string };
  zetEcosysteemKoppelingenVlagVoorTest(null);
  check(
    'verwijderEcosysteemKoppeling відхиляє невалідний UUID з кодом 400 замість 500 22P02',
    ongeldigeUuid400 && delRoute400?.statusCode === 400 && String(delRoute400?.body || '').includes('ID_ONGELDIG'),
  );

  // ------------------------------------------------------------------ 4. База даних PostgreSQL: міграція 0362, RLS та ізоляція
  if (!process.env.DATABASE_URL) {
    console.log('DATABASE_URL відсутній — PG-частина тесту пропущена.');
    return einde();
  }

  const migPool = getPool('migratie');
  const sysPool = getPool('systeem');
  const appPool = getPool('app');

  const mig0362 = lees('migrations/0362_ecosysteem_koppelingen.sql');
  await migPool.query(mig0362);
  await migPool.query(mig0362);

  const vlagRij = (await sysPool.query(
    `SELECT aan, standaard FROM app.feature_flags WHERE sleutel = 'ecosysteem-koppelingen-v1'`,
  )).rows[0];
  check(
    'міграція 0362 ідемпотентна та створює прапорець ecosysteem-koppelingen-v1 типово вимкненим',
    Boolean(vlagRij) && vlagRij.aan === false && vlagRij.standaard === false,
  );

  const checkConstraint = (await sysPool.query(
    `SELECT pg_get_constraintdef(c.oid) AS def
     FROM pg_constraint c
     WHERE c.conrelid = 'app.ruimte_dienst_stand'::regclass
       AND c.conname = 'ruimte_dienst_stand_dienst_check'`,
  )).rows[0];
  check(
    'обмеження app.ruimte_dienst_stand.dienst приймає всі 13 служб',
    verwachteDiensten.every((d) => String(checkConstraint?.def || '').includes(`'${d}'`)),
  );

  const rlsRij = (await sysPool.query(
    `SELECT c.relrowsecurity, c.relforcerowsecurity
     FROM pg_class c
     JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'app' AND c.relname = 'ecosysteem_koppelingen'`,
  )).rows[0];
  check(
    'app.ecosysteem_koppelingen має ENABLE + FORCE ROW LEVEL SECURITY',
    Boolean(rlsRij?.relrowsecurity) && Boolean(rlsRij?.relforcerowsecurity),
  );

  const u1 = `kg-u1-${randomBytes(4).toString('hex')}`;
  const u2 = `kg-u2-${randomBytes(4).toString('hex')}`;

  try {
    // Безпечна перевірка прапорця в БД (без override) → false
    check(
      'isEcosysteemKoppelingenAan повертає false за замовчуванням у БД',
      (await isEcosysteemKoppelingenAan(u1)) === false,
    );

    const notitieId = randomUUID();
    const taakId = randomUUID();

    // Реєстрація зв'язку в prive для u1 під RLS (mijnruimte_app)
    const gemaakt = await registreenTestKoppeling(u1, 'prive', notitieId, taakId, 'Зустріч проєкту');
    check(
      'registreerEcosysteemKoppeling записує зв’язок у межах (user_id, ruimte)',
      gemaakt.userId === u1
        && gemaakt.ruimte === 'prive'
        && gemaakt.bronUri === `mr://prive/notities/notitie/${notitieId}`
        && gemaakt.doelUri === `mr://prive/bord/taak/${taakId}`,
    );

    // Ідемпотентність повторної реєстрації (і за (bron, doel, relatie), і за повторним idempotentieSleutel)
    const opnieuw = await registreenTestKoppeling(u1, 'prive', notitieId, taakId, 'Оновлена назва');
    const idemNotitieId = randomUUID();
    const idemTaakId = randomUUID();
    const zelfdeSleutel1 = await registreerEcosysteemKoppeling(
      { userId: u1, ruimte: 'prive' },
      {
        bron: { dienst: 'notities', soort: 'notitie', id: idemNotitieId },
        doel: { dienst: 'bord', soort: 'taak', id: idemTaakId },
        relatie: 'vervolg_op',
        titel: 'Перша назва зі сталим ключем',
        idempotentieSleutel: `idem-${idemNotitieId}`,
      },
    );
    const zelfdeSleutel2 = await registreerEcosysteemKoppeling(
      { userId: u1, ruimte: 'prive' },
      {
        bron: { dienst: 'notities', soort: 'notitie', id: idemNotitieId },
        doel: { dienst: 'bord', soort: 'taak', id: idemTaakId },
        relatie: 'ingepland_op',
        titel: 'Оновлена назва зі сталим ключем',
        idempotentieSleutel: `idem-${idemNotitieId}`,
      },
    );
    check(
      'повторна реєстрація з тим самим (bron, doel, relatie) або повторним idempotentieSleutel оновлює рядок без 500',
      opnieuw.id === gemaakt.id
        && opnieuw.titel === 'Оновлена назва'
        && zelfdeSleutel2.id === zelfdeSleutel1.id
        && zelfdeSleutel2.titel === 'Оновлена назва зі сталим ключем',
    );

    // Двосторонній пошук: і від нотатки (uitgaand), і від завдання (inkomend)
    const vanBron = await lijstEcosysteemKoppelingen({ userId: u1, ruimte: 'prive' }, {
      dienst: 'notities', soort: 'notitie', id: notitieId,
    });
    const vanDoel = await lijstEcosysteemKoppelingen({ userId: u1, ruimte: 'prive' }, {
      dienst: 'bord', soort: 'taak', id: taakId,
    });
    check(
      'lijstEcosysteemKoppelingen повертає зв’язок з обох боків (uitgaand і inkomend)',
      vanBron.items.length === 1
        && vanBron.items[0].richting === 'uitgaand'
        && vanBron.items[0].tegenpartijDienst === 'bord'
        && vanDoel.items.length === 1
        && vanDoel.items[0].richting === 'inkomend'
        && vanDoel.items[0].tegenpartijDienst === 'notities',
    );

    // Ізоляція просторів: technisch не бачить prive того самого користувача u1
    const inTech = await lijstEcosysteemKoppelingen({ userId: u1, ruimte: 'technisch' }, {
      uri: `mr://technisch/notities/notitie/${notitieId}`,
    });
    const rijenTech = await inLade({ userId: u1, ruimte: 'technisch' }, async (q) =>
      (await q('SELECT id FROM app.ecosysteem_koppelingen')).rows,
    );
    check(
      'RLS ізолює простір technisch від prive навіть у того самого користувача',
      inTech.items.length === 0 && rijenTech.length === 0,
    );

    // Ізоляція користувачів: u2 у prive не бачить рядків u1
    const rijenU2 = await inLade({ userId: u2, ruimte: 'prive' }, async (q) =>
      (await q('SELECT id FROM app.ecosysteem_koppelingen')).rows,
    );
    check(
      'RLS ізолює користувача u2 від рядків u1 у тому ж просторі prive',
      rijenU2.length === 0,
    );

    // Fail-closed: mijnruimte_app без app.ruimte не бачить жодного рядка
    const client = await appPool.connect();
    let failClosedCount = -1;
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.user_id', $1, true)", [u1]);
      await client.query("SELECT set_config('app.ruimte', '', true)");
      failClosedCount = (await client.query('SELECT id FROM app.ecosysteem_koppelingen')).rows.length;
      await client.query('COMMIT');
    } finally {
      client.release();
    }
    check(
      'політика RLS 0312 fail-closed: без app.ruimte роль mijnruimte_app не бачить жодного рядка',
      failClosedCount === 0,
    );

    // Заборона міжпросторового зв’язку
    let kruisFout = false;
    try {
      await registreerEcosysteemKoppeling(
        { userId: u1, ruimte: 'prive' },
        {
          bronUri: `mr://prive/notities/notitie/${notitieId}`,
          doelUri: `mr://technisch/bord/taak/${taakId}`,
          relatie: 'gekoppeld_met',
        },
      );
    } catch (e) {
      kruisFout = e instanceof EcosysteemKoppelingFout && e.code === 'RUIMTE_KRUIS_WEIGERING';
    }
    check('спроба створити міжпросторовий зв’язок prive ↔ technisch відхиляється (RUIMTE_KRUIS_WEIGERING)', kruisFout);

    // Видалення: інший користувач і інший простір видаляють 0; власник у prive видаляє 1
    const delAnder = await verwijderEcosysteemKoppeling({ userId: u2, ruimte: 'prive' }, { id: gemaakt.id });
    const delTech = await verwijderEcosysteemKoppeling({ userId: u1, ruimte: 'technisch' }, { id: gemaakt.id });
    const delEigen = await verwijderEcosysteemKoppeling({ userId: u1, ruimte: 'prive' }, { id: gemaakt.id });
    check(
      'видалення можливе лише власником у відповідному просторі (інші дають 0)',
      delAnder === 0 && delTech === 0 && delEigen === 1,
    );
  } finally {
    zetEcosysteemKoppelingenVlagVoorTest(null);
    await sysPool.query(`DELETE FROM app.ecosysteem_koppelingen WHERE user_id = ANY($1)`, [[u1, u2]]).catch(() => undefined);
  }

  return einde();
}

async function registreenTestKoppeling(
  userId: string,
  ruimte: 'prive' | 'technisch',
  notitieId: string,
  taakId: string,
  titel: string,
) {
  return registreerEcosysteemKoppeling(
    { userId, ruimte },
    {
      bron: { dienst: 'notities', soort: 'notitie', id: notitieId },
      doel: { dienst: 'bord', soort: 'taak', id: taakId },
      relatie: 'gemaakt_uit',
      titel,
    },
  );
}
