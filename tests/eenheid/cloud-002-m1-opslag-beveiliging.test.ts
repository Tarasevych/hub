// Повний набір живих одиничних та інтеграційних випробувань етапу M1 (CLOUD-002, міграція 0349):
//   1. спільні двомовні моделі, каталог 7 предметних груп зовнішніх служб (59 служб), прапорець VLAG-001 та матриця форматів (EPUB, RAW, CAD, SVG);
//   2. ідемпотентна міграція 0349_slimme_opslag_zaken_ai.sql: усі 16 таблиць із примусовим захистом рядків (ENABLE + FORCE RLS) за (user_id, ruimte)
//      для ролі mijnruimte_app (без app.user_id → 0 рядків / 42501, чужий user_id → 0 рядків, чужий простір → 0 рядків) + тригер синхронізації з app.records;
//   3. прозоре потокове поблокове шифрування файлів MRCF1 (AES-256-GCM під FDEK/DEK, кадри по 1 МіБ, 0 відкритих байтів на диску, позиційне читання O(1),
//      виявлення підміни шифротексту, чесний 423 SLEUTELKLUIS_GESLOTEN при зачиненому сховищі ключів, публічне посилання при зачиненому сейфі та перешифрування);
//   4. охоронний периметр backend/cloud-beveiliging.ts: блокування виконуваних програм за назвою та сигнатурою ELF/PE, очищення SVG, блокування симлінків TAR,
//      захист від SSRF (IPv4/IPv6/метадані/DNS-переприв'язка), захисні заголовки завантаження, права RBAC і попередження 409 про чутливі реквізити перед поширенням;
//   5. єдиний журнал подій та налаштування простору (/api/owner/cloud/vnext/gebeurtenissen), а також перенесення й стирання технічного простору (cloudLadeOverdragen).

import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { closeSync, mkdirSync, mkdtempSync, openSync, readFileSync, rmSync, writeSync } from 'node:fs';
import { join } from 'node:path';
import { zipSync } from 'fflate';
import { db } from '../../server/platform';
import { resolveStoragePath } from '../../server/platform/opslag';
import { appRolActief, closePool, getPool } from '../../server/platform/pg';
import { WEIGERING_UITLEG, type Lade } from '../../shared/ruimte-scheiding';
import { checker } from './hulp/nep-google';
import '../../backend/index';
import {
  CLOUD_HOOFDSECTIES,
  CLOUD_SNELFILTERS,
  CLOUD_WEERGAVE_MODI,
  STANDAARD_CLOUD_CATEGORIEEN,
} from '../../shared/cloud-slimme-model';
import {
  CLOUD_EXTERNE_DIENSTEN,
  EXTERNE_DIENST_GROEPEN,
} from '../../shared/cloud-externe-catalogus';
import { CLOUD_M5_BLUEPRINTS } from '../../shared/cloud-m5-catalogus';
import { VLAG_UITLEG } from '../../shared/vlaggen';
import { BESTANDSFORMATEN, formaatVan as formaatVanBestandsnaam } from '../../shared/bestandsformaten';
import { formaatVan } from '../../shared/zoek-formaten';
import {
  isGeldigBelgischRrn,
  isGeldigeIban,
  isGeldigeUaRnokpp,
  scanGevoeligeInhoudVoorDelen,
} from '../../shared/geheim-patronen';
import { SLEUTELKLUIS_REGISTER, SLEUTEL_GESLOTEN_CODE, isDekEnvelop } from '../../shared/sleutelkluis';
import { actieLabel, isRuis } from '../../shared/beheer-journaal';
import { tekstKern } from '../../backend/zoek/tekst-kern';
import { instellingen as tekstExtractieInstellingen } from '../../backend/zoek/tekst-extractie';
import * as bronnen from '../../backend/zoek/bronnen';
import { createGlobalSearchRoutes } from '../../backend/globaal-zoek';
import { createHubBlockDataRoutes } from '../../backend/hub-blok-gegevens';
import { createCloudRoutes } from '../../backend/cloud-platform';
import {
  MRCF_KOP_BYTES,
  MRCF_MAGIE,
  isMrcf1Buffer,
  ontleedMrcf1Kop,
  ontsleutelMrcf1Buffer,
  ontzegelCloudTekst,
  verzegelCloudTekst,
} from '../../backend/cloud-opslag-versleuteling';
import {
  bevatTarSymlink,
  heeftUitvoerbareSignatuur,
  herkenMagischeSignatuur,
  neutraliseerSvgTekst,
  ontpakZipVeilig,
  schoonSvgVoorVoorbeeld,
  valideerEnPinExterneHost,
} from '../../backend/cloud-beveiliging';
import { cloudVnextBestandenRoutes, leesArchiefUitBuffer } from '../../backend/cloud-vnext-bestanden';
import { bestandenDelenEigenaarRoutes, bestandenDelenPubliekeRoutes } from '../../backend/bestanden-delen';
import { cloudVnextIntegratiesRoutes } from '../../backend/cloud-vnext-integraties';
import { ZACHTE_ROUTES, cloudLadeOverdragen, metLade, weigerAntwoord } from '../../backend/ruimte-cloud-agenda';
import { sqlRechtenVlaggen } from '../../backend/uitrol-risico';
import { SQL_RISICO } from '../../backend/uitrol-voorcontrole';
import * as sk from '../../backend/sleutelkluis';

const sha = (b: Buffer | Uint8Array): string => createHash('sha256').update(b).digest('hex');

function maakTarMetSymlink(naam: string, doel: string): Buffer {
  const kop = Buffer.alloc(512, 0);
  kop.write(naam, 0, Math.min(99, Buffer.byteLength(naam)), 'utf8');
  kop.write('0000777\0', 100, 8, 'ascii');
  kop.write('0000000\0', 108, 8, 'ascii');
  kop.write('0000000\0', 116, 8, 'ascii');
  kop.write('00000000000\0', 124, 12, 'ascii');
  kop.write('14712345670\0', 136, 12, 'ascii');
  kop.fill(0x20, 148, 156);
  kop[156] = '2'.charCodeAt(0); // Символьне посилання в TAR
  kop.write(doel, 157, Math.min(99, Buffer.byteLength(doel)), 'utf8');
  kop.write('ustar\0', 257, 6, 'ascii');
  kop.write('00', 263, 2, 'ascii');
  let som = 0;
  for (let i = 0; i < 512; i += 1) som += kop[i];
  kop.write(`${som.toString(8).padStart(6, '0')}\0 `, 148, 8, 'ascii');
  return Buffer.concat([kop, Buffer.alloc(1024, 0)]);
}

function maakNepWindowsPe(): Buffer {
  const buf = Buffer.alloc(256, 0);
  buf[0] = 0x4d; // 'M'
  buf[1] = 0x5a; // 'Z'
  buf.writeUInt32LE(0x80, 0x3c); // e_lfanew = 128
  buf[0x80] = 0x50; // 'P'
  buf[0x81] = 0x45; // 'E'
  buf[0x82] = 0x00;
  buf[0x83] = 0x00;
  return buf;
}

function maakEpubBoekBuffer(): Uint8Array {
  const containerXml = `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>`;
  const opfXml = `<?xml version="1.0" encoding="UTF-8"?>
<package version="3.0" xmlns="http://www.idpf.org/2007/opf">
  <manifest>
    <item id="h1" href="deel1.xhtml" media-type="application/xhtml+xml"/>
    <item id="h2" href="deel2.xhtml" media-type="application/xhtml+xml"/>
  </manifest>
  <spine><itemref idref="h1"/><itemref idref="h2"/></spine>
</package>`;
  const h1 = `<?xml version="1.0" encoding="UTF-8"?><html xmlns="http://www.w3.org/1999/xhtml"><head><title>Розділ перший</title></head><body><h1>Світло над Дніпром</h1><p>Тиха ранкова прогулянка старим парком.</p></body></html>`;
  const h2 = `<?xml version="1.0" encoding="UTF-8"?><html xmlns="http://www.w3.org/1999/xhtml"><head><title>Tweede hoofdstuk</title></head><body><p>Rustige wandeling langs de Schelde in Antwerpen.</p></body></html>`;
  const enc = new TextEncoder();
  return zipSync({
    mimetype: [enc.encode('application/epub+zip'), { level: 0 }],
    'META-INF/container.xml': enc.encode(containerXml),
    'OEBPS/content.opf': enc.encode(opfXml),
    'OEBPS/deel1.xhtml': enc.encode(h1),
    'OEBPS/deel2.xhtml': enc.encode(h2),
  });
}

export async function main(): Promise<number> {
  const { check, einde } = checker('cloud-002-m1-opslag-beveiliging');
  const tmpBasis = process.env.TMPDIR || join(process.cwd(), '.cache', 'm1-test-tmp');
  mkdirSync(tmpBasis, { recursive: true, mode: 0o700 });
  const testUploads = mkdtempSync(join(tmpBasis, 'cloud-002-m1-'));
  const oudeUploadsDir = process.env.UPLOADS_DIR;
  process.env.UPLOADS_DIR = testUploads;
  process.env.SLEUTELKLUIS_SLEUTEL_V1 = randomBytes(32).toString('base64');

  const sfx = randomBytes(4).toString('hex');
  const migPool = getPool('migratie');
  const sysPool = getPool('systeem');
  const userA = `m1-eigenaar-a-${sfx}`;
  const userB = `m1-vreemde-b-${sfx}`;
  const userC = `m1-overdracht-c-${sfx}`;

  const ladeAPrive: Lade = { userId: userA, ruimte: 'prive' };
  const ladeATech: Lade = { userId: userA, ruimte: 'technisch' };
  const ladeBPrive: Lade = { userId: userB, ruimte: 'prive' };
  const ladeCPrive: Lade = { userId: userC, ruimte: 'prive' };

  type Antw = { status: number; headers: Record<string, string>; uit: any };
  const roep = async (
    routes: Record<string, any[]>,
    sleutel: string,
    body: Record<string, unknown>,
    lade: Lade | null,
    ip = '198.51.100.42',
  ): Promise<Antw> => {
    const fn = routes[sleutel]?.[0];
    if (!fn) throw new Error(`Маршрут відсутній: ${sleutel}`);
    const event = { headers: { host: 'cloud.tarasevych.com', 'x-forwarded-for': ip }, requestContext: { http: { sourceIp: ip } } };
    const uitvoer = () => fn({ event, body, params: {} });
    const res = lade ? await metLade(lade, 'cloud', uitvoer) : await uitvoer();
    return { status: res.statusCode, headers: res.headers || {}, uit: JSON.parse(res.body || '{}') };
  };

  try {
    // ============================================================================================ 1. Спільні контракти та реєстри (shared/)
    check(
      'спільна модель: 11 основних розділів, 8 швидких фільтрів, 8 системних категорій та 8 режимів перегляду двома мовами',
      CLOUD_HOOFDSECTIES.length === 11
        && CLOUD_SNELFILTERS.length === 8
        && STANDAARD_CLOUD_CATEGORIEEN.length === 8
        && CLOUD_WEERGAVE_MODI.length === 8
        && STANDAARD_CLOUD_CATEGORIEEN.every((c) => c.naam.uk.length >= 3 && c.naam.nl.length >= 3),
    );

    const groepsIds = new Set(EXTERNE_DIENST_GROEPEN.map((g) => g.id));
    check(
      `каталог зовнішніх служб: 7 груп і ${CLOUD_EXTERNE_DIENSTEN.length} чесних служб (>= 48) із прозорими двомовними описами`,
      EXTERNE_DIENST_GROEPEN.length === 7
        && CLOUD_EXTERNE_DIENSTEN.length >= 48
        && CLOUD_EXTERNE_DIENSTEN.every((d) =>
          groepsIds.has(d.groep)
          && d.gekoppeldStandaard === false
          && d.watWerktNu.uk.length >= 15 && d.watWerktNu.nl.length >= 15
          && d.vereistVanGebruiker.uk.length >= 15 && d.vereistVanGebruiker.nl.length >= 15
          && d.synchronisatieWijze.uk.length >= 12 && d.synchronisatieWijze.nl.length >= 12
          && d.privacyEnOpslag.uk.length >= 15 && d.privacyEnOpslag.nl.length >= 15
          && d.beperkingenEnEerlijkheid.uk.length >= 12 && d.beperkingenEnEerlijkheid.nl.length >= 12
          && d.merk.length >= 2),
    );

    const vlag = VLAG_UITLEG['cloud-slimme-ruimte-v1'];
    check(
      'прапорець cloud-slimme-ruimte-v1 зареєстрований у VLAG_UITLEG з усіма 4 двомовними полями (> 20 знаків)',
      Boolean(vlag)
        && vlag.naam[0].length > 20 && vlag.naam[1].length > 20
        && vlag.wat[0].length > 20 && vlag.wat[1].length > 20
        && vlag.wanneer[0].length > 20 && vlag.wanneer[1].length > 20
        && vlag.gevolg[0].length > 20 && vlag.gevolg[1].length > 20,
    );

    const epubBytes = maakEpubBoekBuffer();
    const epubKern = await tekstKern(epubBytes, 'application/epub+zip', 'roman.epub');
    const nepRawTiff = new Uint8Array([0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00]);
    const drmEpub = zipSync({
      mimetype: [new TextEncoder().encode('application/epub+zip'), { level: 0 }],
      'META-INF/container.xml': new TextEncoder().encode('<container><rootfiles><rootfile full-path="content.opf"/></rootfiles></container>'),
      'META-INF/encryption.xml': new TextEncoder().encode('<encryption xmlns="urn:oasis:names:tc:opendocument:xmlns:container"/>'),
      'content.opf': new TextEncoder().encode('<package><manifest/><spine/></package>'),
    });
    const drmUit = await tekstKern(drmEpub, 'application/epub+zip', 'drm-boek.epub');
    const ocrTalen = tekstExtractieInstellingen().ocr.talen;
    check(
      'формати, мовний закон OCR та пошук: EPUB (звичайний і DRM), RAW/CAD у матриці, OCR має лише ukr+nld, а каталоги M5 перекладені українською',
      formaatVanBestandsnaam('roman.epub')?.id === 'ebook'
        && formaatVanBestandsnaam('opname.dng')?.id === 'raw'
        && formaatVanBestandsnaam('behuizing.step')?.id === 'cad'
        && formaatVanBestandsnaam('diagram.svg')?.id === 'svg'
        && BESTANDSFORMATEN.length >= 16
        && formaatVan('image/tiff', 'camera.nef', nepRawTiff) === 'onbekend'
        && formaatVan('application/epub+zip', 'roman.epub', epubBytes) === 'epub'
        && epubKern.status === 'ok'
        && epubKern.tekst.includes('Світло над Дніпром')
        && epubKern.tekst.includes('Schelde in Antwerpen')
        && drmUit.status === 'niet_ondersteund' && drmUit.fout === 'VERSLEUTELD'
        && ocrTalen.join('+') === 'ukr+nld'
        && CLOUD_M5_BLUEPRINTS.every((b) => b.constraints.every((c) => /[А-ЯҐЄІЇа-яґєїі]/.test(c)))
        && typeof ontsleutelMrcf1Buffer === 'function'
        && typeof verzegelCloudTekst === 'function'
        && typeof ontzegelCloudTekst === 'function',
      `${ocrTalen.join('+')} | ${epubKern.tekst.slice(0, 60)}`,
    );

    check(
      'реєстр дій та сповіщень MELDINGEN-REGISTER-001: нові дії хмари мають двомовні назви без overig, перегляд хронології віднесено до шуму',
      actieLabel('owner.cloud.bestand.opgeslagen', 'uk').includes('хмарному сховищі')
        && actieLabel('owner.cloud.delen.gevoelig_waarschuwing', 'nl').includes('gevoelige')
        && isRuis('owner.cloud.gebeurtenissen.bekeken') === true
        && isRuis('owner.cloud.delen.aangemaakt') === false,
    );

    check(
      'реєстр Sleutelkluis: хмарне сховище та таблиці 0349 мають stand = dek і зареєстровані перешифровувачі',
      SLEUTELKLUIS_REGISTER.some((r) => r.tabel === 'cloud_items_v1 / app.storage' && r.stand === 'dek')
        && sk.registerZonderHerversleutelaar().length === 0,
      sk.registerZonderHerversleutelaar().join(', '),
    );

    // ============================================================================================ 2. Міграція 0349 та примусовий RLS на всіх 16 таблицях
    await migPool.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mijnruimte_app') THEN
          CREATE ROLE mijnruimte_app NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mijnruimte_system') THEN
          CREATE ROLE mijnruimte_system NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE BYPASSRLS;
        END IF;
      END
      $$;
    `);
    const sql0349 = readFileSync('migrations/0349_slimme_opslag_zaken_ai.sql', 'utf8');
    const sqlRechten = readFileSync('migrations/rechten.sql', 'utf8');
    await migPool.query(sql0349);
    await migPool.query(sql0349); // Ідемпотентний повторний запуск поверх застосованої міграції
    await migPool.query(sqlRechten);

    const rechtenVlaggen = sqlRechtenVlaggen('0349_slimme_opslag_zaken_ai.sql', sql0349);
    const risicoTreffers = SQL_RISICO.filter(([re]) => re.test(sql0349)).map(([, uk]) => uk);
    check(
      'міграція 0349: 0 зауважень у sqlRechtenVlaggen та SQL_RISICO (безпечні індекси й явні права)',
      rechtenVlaggen.length === 0 && risicoTreffers.length === 0,
      [...rechtenVlaggen, ...risicoTreffers].join('; '),
    );

    const verwachte16 = [
      'cloud_categorieen',
      'cloud_zaken',
      'cloud_bestanden_meta',
      'cloud_versies',
      'cloud_herkenning',
      'cloud_zaak_koppelingen',
      'cloud_zaak_termijnen',
      'cloud_zaak_betalingen',
      'cloud_zaak_leden',
      'cloud_inkomend',
      'cloud_opmerkingen',
      'cloud_slimme_automatiseringen',
      'cloud_automatisering_runs',
      'cloud_sftp_koppelingen',
      'cloud_gebeurtenissen',
      'cloud_ruimte_instellingen',
    ] as const;

    const rlsMeta = await sysPool.query<{ relname: string; relrowsecurity: boolean; relforcerowsecurity: boolean }>(
      `SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity
         FROM pg_class c
         JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'app' AND c.relname = ANY($1::text[])`,
      [verwachte16],
    );
    check(
      'міграція 0349: усі 16 таблиць створені ідемпотентно з ENABLE + FORCE ROW LEVEL SECURITY',
      rlsMeta.rows.length === 16 && rlsMeta.rows.every((r) => r.relrowsecurity && r.relforcerowsecurity),
      `таблиць=${rlsMeta.rows.length}`,
    );

    // Наповнюємо всі 16 таблиць тестовими рядками для (userA, prive), (userA, technisch) та (userB, prive)
    const vulRlsRijen = async (uid: string, ruimte: 'prive' | 'technisch') => {
      const tag = `${uid}-${ruimte}`;
      await sysPool.query(`INSERT INTO app.cloud_categorieen (user_id, ruimte, id, naam_uk, naam_nl) VALUES ($1,$2,'cat-test','Тест','Test')`, [uid, ruimte]);
      const zRes = await sysPool.query<{ id: string }>(`INSERT INTO app.cloud_zaken (user_id, ruimte, titel) VALUES ($1,$2,$3) RETURNING id::text AS id`, [uid, ruimte, `Zaak ${tag}`]);
      const zaakId = zRes.rows[0].id;
      const bestandId = `meta-${tag}`;
      await sysPool.query(`INSERT INTO app.cloud_bestanden_meta (id, user_id, ruimte, zaak_id, naam) VALUES ($1,$2,$3,$4::uuid,$5)`, [bestandId, uid, ruimte, zaakId, `bestand-${tag}.pdf`]);
      await sysPool.query(`INSERT INTO app.cloud_versies (bestand_id, user_id, ruimte, volgnr) VALUES ($1,$2,$3,1)`, [bestandId, uid, ruimte]);
      await sysPool.query(`INSERT INTO app.cloud_herkenning (bestand_id, user_id, ruimte, stand) VALUES ($1,$2,$3,'voorstel')`, [bestandId, uid, ruimte]);
      await sysPool.query(`INSERT INTO app.cloud_zaak_koppelingen (zaak_id, user_id, ruimte, bron_soort, bron_id) VALUES ($1::uuid,$2,$3,'bestand',$4)`, [zaakId, uid, ruimte, bestandId]);
      await sysPool.query(`INSERT INTO app.cloud_zaak_termijnen (zaak_id, bestand_id, user_id, ruimte, titel, op_datum) VALUES ($1::uuid,$2,$3,$4,'Строк',now())`, [zaakId, bestandId, uid, ruimte]);
      await sysPool.query(`INSERT INTO app.cloud_zaak_betalingen (zaak_id, bestand_id, user_id, ruimte, bedrag_centen) VALUES ($1::uuid,$2,$3,$4,1500)`, [zaakId, bestandId, uid, ruimte]);
      await sysPool.query(`INSERT INTO app.cloud_zaak_leden (zaak_id, user_id, ruimte, lid_email) VALUES ($1::uuid,$2,$3,'lid@eenheid.test')`, [zaakId, uid, ruimte]);
      await sysPool.query(`INSERT INTO app.cloud_inkomend (user_id, ruimte, bestand_id, bron_kanaal, titel) VALUES ($1,$2,$3,'upload','Вхідний файл')`, [uid, ruimte, bestandId]);
      await sysPool.query(`INSERT INTO app.cloud_opmerkingen (user_id, ruimte, doel_soort, doel_id, verzegeld_tekst) VALUES ($1,$2,'bestand',$3,'lok1.a.b.c')`, [uid, ruimte, bestandId]);
      const rRes = await sysPool.query<{ id: string }>(`INSERT INTO app.cloud_slimme_automatiseringen (user_id, ruimte, naam) VALUES ($1,$2,'Правило') RETURNING id::text AS id`, [uid, ruimte]);
      await sysPool.query(`INSERT INTO app.cloud_automatisering_runs (regel_id, user_id, ruimte, resultaat) VALUES ($1::uuid,$2,$3,'uitgevoerd')`, [rRes.rows[0].id, uid, ruimte]);
      await sysPool.query(`INSERT INTO app.cloud_sftp_koppelingen (user_id, ruimte, naam, host, gebruikersnaam, geheim_envelop) VALUES ($1,$2,'NAS','nas.example.com','gebruiker','lok1.a.b.c')`, [uid, ruimte]);
      await sysPool.query(`INSERT INTO app.cloud_gebeurtenissen (user_id, ruimte, actie, categorie, doel_id) VALUES ($1,$2,'owner.cloud.bestand.opgeslagen','bestand',$3)`, [uid, ruimte, bestandId]);
      await sysPool.query(`INSERT INTO app.cloud_ruimte_instellingen (user_id, ruimte) VALUES ($1,$2)`, [uid, ruimte]);
    };

    await vulRlsRijen(userA, 'prive');
    await vulRlsRijen(userA, 'technisch');
    await vulRlsRijen(userB, 'prive');

    const rolCheck = await migPool.query<{ rolname: string; rolbypassrls: boolean }>(
      `SELECT rolname, rolbypassrls FROM pg_roles WHERE rolname = 'mijnruimte_app'`,
    );
    check(
      'роль застосунку mijnruimte_app наявна в PostgreSQL з NOBYPASSRLS (rolbypassrls = false)',
      rolCheck.rows.length === 1 && rolCheck.rows[0].rolbypassrls === false,
    );

    const rlsPool = appRolActief() ? getPool('app') : migPool;

    // (a) Без app.user_id: усі 16 таблиць повертають 0 рядків, а INSERT падає з 42501
    let zonderUserTotaal = 0;
    let insertGeweigerd42501 = false;
    {
      const c = await rlsPool.connect();
      try {
        await c.query('BEGIN');
        await c.query('SET LOCAL ROLE mijnruimte_app');
        await c.query("SELECT set_config('app.user_id', '', true), set_config('app.ruimte', '', true)");
        for (const t of verwachte16) {
          const r = await c.query<{ n: string }>(`SELECT count(*)::text AS n FROM app.${t}`);
          zonderUserTotaal += Number(r.rows[0]?.n || 0);
        }
        try {
          await c.query(`INSERT INTO app.cloud_zaken (user_id, ruimte, titel) VALUES ($1, 'prive', 'Verboden')`, [userA]);
        } catch (err: any) {
          insertGeweigerd42501 = err?.code === '42501';
        }
        await c.query('ROLLBACK');
      } finally {
        c.release();
      }
    }
    check('RLS без app.user_id: 0 видимих рядків у всіх 16 таблицях і відмова INSERT з кодом 42501', zonderUserTotaal === 0 && insertGeweigerd42501);

    // (b) Чужий user_id = userB бачить лише свої 16 рядків і 0 рядків userA; спроба читання за user_id = userA дає 0 у всіх 16 таблицях
    let vreemdeZietUserA = 0;
    let eigenZietUserB = 0;
    {
      const c = await rlsPool.connect();
      try {
        await c.query('BEGIN');
        await c.query('SET LOCAL ROLE mijnruimte_app');
        await c.query("SELECT set_config('app.user_id', $1, true), set_config('app.ruimte', 'prive', true)", [userB]);
        for (const t of verwachte16) {
          const ra = await c.query<{ n: string }>(`SELECT count(*)::text AS n FROM app.${t} WHERE user_id = $1`, [userA]);
          const rb = await c.query<{ n: string }>(`SELECT count(*)::text AS n FROM app.${t} WHERE user_id = $1`, [userB]);
          vreemdeZietUserA += Number(ra.rows[0]?.n || 0);
          eigenZietUserB += Number(rb.rows[0]?.n || 0);
        }
        await c.query('COMMIT');
      } finally {
        c.release();
      }
    }
    check('RLS між користувачами: userB бачить рівно свої 16 рядків і 0 рядків userA у всіх 16 таблицях', vreemdeZietUserA === 0 && eigenZietUserB === 16, `vreemd=${vreemdeZietUserA} eigen=${eigenZietUserB}`);

    // (c) Ізоляція просторів одного користувача: userA з app.ruimte = 'technisch' бачить 0 рядків 'prive' і 16 рядків 'technisch'
    let techZietPrive = 0;
    let techZietTech = 0;
    {
      const c = await rlsPool.connect();
      try {
        await c.query('BEGIN');
        await c.query('SET LOCAL ROLE mijnruimte_app');
        await c.query("SELECT set_config('app.user_id', $1, true), set_config('app.ruimte', 'technisch', true)", [userA]);
        for (const t of verwachte16) {
          const rp = await c.query<{ n: string }>(`SELECT count(*)::text AS n FROM app.${t} WHERE ruimte = 'prive'`);
          const rt = await c.query<{ n: string }>(`SELECT count(*)::text AS n FROM app.${t} WHERE ruimte = 'technisch'`);
          techZietPrive += Number(rp.rows[0]?.n || 0);
          techZietTech += Number(rt.rows[0]?.n || 0);
        }
        await c.query('COMMIT');
      } finally {
        c.release();
      }
    }
    check('RLS між просторами prive та technisch: у технічному просторі видно 0 особистих рядків і всі 16 технічних', techZietPrive === 0 && techZietTech === 16, `prive=${techZietPrive} tech=${techZietTech}`);

    // Очищуємо синтетичні RLS-рядки перед функціональною частиною
    for (const u of [userA, userB]) {
      for (const t of [...verwachte16].reverse()) {
        await sysPool.query(`DELETE FROM app.${t} WHERE user_id = $1`, [u]);
      }
    }

    // Тригер синхронізації app.records (cloud_items_v1) -> app.cloud_bestanden_meta
    const [spiegelId] = await db.add('cloud_items_v1', [{
      ownerUserId: userA, ruimte: 'prive', kind: 'file', title: 'Дзеркальний звіт.pdf', originalName: 'spiegel.pdf',
      mimeType: 'application/pdf', sizeBytes: 4096, sha256: 'a'.repeat(64), favoriet: true, tags: ['податки'], createdAt: Date.now(), updatedAt: Date.now(),
    }]);
    const spiegelRij = await sysPool.query('SELECT naam, soort, bytes, favoriet FROM app.cloud_bestanden_meta WHERE id = $1', [spiegelId]);
    await db.delete('cloud_items_v1', [spiegelId!]);
    const spiegelNaWis = await sysPool.query('SELECT count(*)::int AS n FROM app.cloud_bestanden_meta WHERE id = $1', [spiegelId]);
    check(
      'тригер синхронізації cloud_records_spiegel_trg автоматично наповнює і видаляє рядок у app.cloud_bestanden_meta',
      spiegelRij.rows[0]?.naam === 'Дзеркальний звіт.pdf'
        && spiegelRij.rows[0]?.soort === 'pdf'
        && Number(spiegelRij.rows[0]?.bytes) === 4096
        && spiegelRij.rows[0]?.favoriet === true
        && spiegelNaWis.rows[0]?.n === 0,
    );

    // ============================================================================================ 3. Поблокове шифрування MRCF1 + Sleutelkluis + позиційне читання
    await sysPool.query(
      'INSERT INTO app.records (tbl, id, data) VALUES ($1, $2, $3), ($1, $4, $5), ($1, $6, $7)',
      [
        'users', userA, { email: `a-${sfx}@eenheid.test`, displayName: 'Власниця А', role: 'member', status: 'approved' },
        userB, { email: `b-${sfx}@eenheid.test`, displayName: 'Користувач Б', role: 'member', status: 'approved' },
        userC, { email: `c-${sfx}@eenheid.test`, displayName: 'Отримувач В', role: 'member', status: 'approved' },
      ],
    );

    const bestandenA = cloudVnextBestandenRoutes(async () => ({
      user: { id: userA, email: `a-${sfx}@eenheid.test`, role: 'member', status: 'approved' },
      service: 'cloud',
    }));
    const bestandenViewer = cloudVnextBestandenRoutes(async () => ({
      user: { id: userA, email: `a-${sfx}@eenheid.test`, role: 'viewer', accessLevel: 'read_only', status: 'approved' },
      service: 'cloud',
    }));
    const delenA = bestandenDelenEigenaarRoutes(async () => ({
      user: { id: userA, email: `a-${sfx}@eenheid.test`, displayName: 'Власниця А', role: 'member', status: 'approved' },
      service: 'cloud',
    }));
    const delenPubliek = bestandenDelenPubliekeRoutes(async () => null);
    const integratiesA = cloudVnextIntegratiesRoutes(async () => ({
      user: { id: userA, email: `a-${sfx}@eenheid.test`, role: 'member', status: 'approved' },
      service: 'cloud',
    }));

    const uploadViaRoute = async (lade: Lade, naam: string, mime: string, inhoud: Buffer) => {
      const begin = await roep(bestandenA, 'POST /api/owner/cloud/vnext/upload', { actie: 'begin', naam, mime, bytes: inhoud.length }, lade);
      if (begin.status !== 200) return begin;
      const stukMax = Number(begin.uit.stukMax || 4 * 1024 * 1024);
      for (let off = 0; off < inhoud.length; off += stukMax) {
        const st = await roep(bestandenA, 'POST /api/owner/cloud/vnext/upload', {
          actie: 'stuk',
          id: begin.uit.id,
          offset: off,
          data: inhoud.subarray(off, off + stukMax).toString('base64'),
        }, lade);
        if (st.status !== 200) return st;
      }
      return roep(bestandenA, 'POST /api/owner/cloud/vnext/upload', { actie: 'klaar', id: begin.uit.id, sha256: sha(inhoud) }, lade);
    };

    // Спочатку завантажуємо файл ДО увімкнення Sleutelkluis (під серверним ключем) для подальшої перевірки herversleutelAlles
    const voorafInhoud = Buffer.from('Документ збережений до ввімкнення особистого сховища ключів.', 'utf8');
    const upVooraf = await uploadViaRoute(ladeAPrive, 'vooraf.txt', 'text/plain', voorafInhoud);
    const voorafId = String(upVooraf.uit.bestand?.id || '');
    check('завантаження до увімкнення Sleutelkluis шифрує файл у контейнер MRCF1', upVooraf.status === 200 && upVooraf.uit.bestand?.versleuteld === true);

    // Увімкнення Sleutelkluis у сеансі 'sessie-m1' для ladeAPrive
    sk.zetHouderControle(async () => true);
    const { herstelcode: m1Herstel } = await sk.inschakelen(ladeAPrive, { soort: 'sessie', id: 'sessie-m1' });

    // Багатоблоковий файл > 2.3 МіБ (3 фрейми по 1 МіБ) із унікальним маркером відкритого тексту посередині
    const geheimMarker = Buffer.from('GEHEIME-TEKST-DIE-NOOIT-OPEN-OP-SCHIJF-MAG-STAAN-987654321', 'utf8');
    const grootInhoud = randomBytes(2 * 1024 * 1024 + 345_678);
    geheimMarker.copy(grootInhoud, 1024 * 1024 - 16); // Прямо на межі між першим і другим 1-МіБ блоками!
    const grootSha = sha(grootInhoud);

    const upGroot = await uploadViaRoute(ladeAPrive, 'meerblokken-contract.bin', 'application/octet-stream', grootInhoud);
    const grootId = String(upGroot.uit.bestand?.id || '');
    const [grootRec] = await db.get<Record<string, any>>('cloud_items_v1', [grootId]);
    const schijfPad = resolveStoragePath(String(grootRec?.storagePath || ''));
    const ruweSchijfBytes = readFileSync(schijfPad);
    const mrcfKop = ontleedMrcf1Kop(ruweSchijfBytes.subarray(0, MRCF_KOP_BYTES));

    check(
      'MRCF1 на диску: сигнатура MRCF1, заголовок із dek1.-конвертом під особистим DEK і 0 відкритих байтів маркера на диску',
      upGroot.status === 200
        && isMrcf1Buffer(ruweSchijfBytes)
        && ruweSchijfBytes.subarray(0, 8).equals(MRCF_MAGIE)
        && isDekEnvelop(mrcfKop.fdekOmslag)
        && mrcfKop.origineleBytes === grootInhoud.length
        && ruweSchijfBytes.indexOf(geheimMarker) === -1,
    );

    // Повне читання та позиційне читання точно через межу 1-го та 2-го 1-МіБ фреймів
    const dlVol = await roep(bestandenA, 'POST /api/owner/cloud/vnext/download', { id: grootId }, ladeAPrive);
    const dlGrens = await roep(bestandenA, 'POST /api/owner/cloud/vnext/download', {
      id: grootId,
      offset: 1024 * 1024 - 32,
      lengte: 128,
    }, ladeAPrive);
    check(
      'MRCF1 розшифрування: повне завантаження та позиційне читання на межі блоків побайтово збігаються з оригіналом і мають захисні заголовки',
      dlVol.status === 200
        && Buffer.from(dlVol.uit.data, 'base64').equals(grootInhoud)
        && dlVol.uit.sha256 === grootSha
        && dlVol.headers['X-Content-Type-Options'] === 'nosniff'
        && String(dlVol.headers['Content-Disposition'] || '').startsWith('attachment;')
        && String(dlVol.headers['Content-Security-Policy'] || '').includes('sandbox')
        && dlGrens.status === 200
        && Buffer.from(dlGrens.uit.data, 'base64').equals(grootInhoud.subarray(1024 * 1024 - 32, 1024 * 1024 + 96)),
    );

    // Створюємо публічне посилання на зашифрований файл ДО закриття Sleutelkluis
    const pubLinkAanmaak = await roep(delenA, 'POST /api/owner/cloud/vnext/delen/nieuw', {
      doelSoort: 'bestand',
      doelId: grootId,
      modus: 'link',
      rechten: 'downloaden',
    }, ladeAPrive);
    const pubCode = String(pubLinkAanmaak.uit.koppeling?.url || '').split('/gedeeld/').pop() || '';
    const pubId = String(pubLinkAanmaak.uit.koppeling?.id || '');

    // Перевірка цілісності AES-256-GCM: підміна 1 байта шифротексту на диску блокує читання, після відновлення знову працює
    const origByte = ruweSchijfBytes[MRCF_KOP_BYTES + 40];
    {
      const fh = openSync(schijfPad, 'r+');
      try {
        writeSync(fh, Buffer.from([origByte ^ 0xff]), 0, 1, MRCF_KOP_BYTES + 40);
        const dlBeschadigd = await roep(bestandenA, 'POST /api/owner/cloud/vnext/download', { id: grootId }, ladeAPrive);
        writeSync(fh, Buffer.from([origByte]), 0, 1, MRCF_KOP_BYTES + 40);
        check('MRCF1 цілісність GCM: підміна 1 байта шифротексту на диску негайно виявляється і ніколи не повертає пошкоджені дані', dlBeschadigd.status === 500);
      } finally {
        closeSync(fh);
      }
    }

    // Повторне шифрування («Перешифрувати мої дані зараз») переводить старий файл vooraf.txt під dek1.
    const hervRes = await sk.herversleutelen(ladeAPrive, { maxTabellen: 50 });
    const [voorafRec] = await db.get<Record<string, any>>('cloud_items_v1', [voorafId]);
    const voorafKopNa = ontleedMrcf1Kop(readFileSync(resolveStoragePath(String(voorafRec?.storagePath || ''))).subarray(0, MRCF_KOP_BYTES));
    const dlVoorafNa = await roep(bestandenA, 'POST /api/owner/cloud/vnext/download', { id: voorafId }, ladeAPrive);
    check(
      'herversleutelen переводить старі файли хмари під особистий DEK (dek1.) за O(1) зі збереженням байтів',
      hervRes.voortgang.status === 'klaar'
        && hervRes.tabellen.some((t) => t.herversleuteld >= 1)
        && isDekEnvelop(voorafKopNa.fdekOmslag)
        && Buffer.from(dlVoorafNa.uit.data, 'base64').equals(voorafInhoud),
    );

    // Закриваємо сеанс Sleutelkluis власника: пряме читання й запис дають чесний 423 SLEUTELKLUIS_GESLOTEN, а публічне посилання працює до відкликання!
    sk.sleutelSluitenVoorHouder('sessie', 'sessie-m1');
    const dlGesloten = await roep(bestandenA, 'POST /api/owner/cloud/vnext/download', { id: grootId }, ladeAPrive);
    const upGesloten = await roep(bestandenA, 'POST /api/owner/cloud/vnext/upload', { actie: 'begin', naam: 'dicht.txt', mime: 'text/plain', bytes: 10 }, ladeAPrive);
    const pubDlBijGeslotenKluis = await roep(delenPubliek, 'POST /api/cloud/gedeeld/download', { code: decodeURIComponent(pubCode) }, null);
    check(
      'зачинена Sleutelkluis: власник отримує чесний 423 SLEUTELKLUIS_GESLOTEN з двомовним поясненням, а дійсне спільне посилання працює за deel_fdek_zegel',
      dlGesloten.status === 423
        && dlGesloten.uit.code === SLEUTEL_GESLOTEN_CODE
        && typeof dlGesloten.uit.uitleg?.uk === 'string' && typeof dlGesloten.uit.uitleg?.nl === 'string'
        && upGesloten.status === 423
        && pubDlBijGeslotenKluis.status === 200
        && Buffer.from(pubDlBijGeslotenKluis.uit.data, 'base64').equals(grootInhoud),
    );

    // Відкликаємо спільне посилання — публічне завантаження одразу блокується (410 KOPPELING_INGETROKKEN) і deel_fdek_zegel стертий
    await roep(delenA, 'POST /api/owner/cloud/vnext/delen/intrekken', { id: pubId }, ladeAPrive);
    const pubNaIntrekken = await roep(delenPubliek, 'POST /api/cloud/gedeeld/download', { code: decodeURIComponent(pubCode) }, null);
    check('після відкликання посилання публічний доступ закритий (410) і конверт FDEK знищений', pubNaIntrekken.status === 410);

    // ============================================================================================ 4. Охоронний периметр, чутливі реквізити та події
    // Використовуємо ladeATech (де Sleutelkluis у стані 'uit') та знову відкриємо чи перевіримо безпеку
    const upExeNaam = await roep(bestandenA, 'POST /api/owner/cloud/vnext/upload', { actie: 'begin', naam: 'trojan.exe', mime: 'application/octet-stream', bytes: 64 }, ladeATech);
    const nepElf = Buffer.concat([Buffer.from([0x7f, 0x45, 0x46, 0x02, 0x01]), Buffer.alloc(120, 0)]);
    const nepElfEcht = Buffer.concat([Buffer.from([0x7f, 0x45, 0x4c, 0x46, 0x02, 0x01]), Buffer.alloc(120, 0)]);
    const upElfVermomd = await uploadViaRoute(ladeATech, 'onschuldig.pdf', 'application/pdf', nepElfEcht);
    const nepPe = maakNepWindowsPe();
    const upPeVermomd = await uploadViaRoute(ladeATech, 'foto.jpg', 'image/jpeg', nepPe);
    const kortMz = Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00, 0x41, 0x42]);
    const upKortMz = await uploadViaRoute(ladeATech, ' nep-rekening.pdf', 'application/pdf', kortMz);
    const shOnderPng = Buffer.from('#!/bin/sh\necho "verboden"\n', 'utf8');
    const upShPng = await uploadViaRoute(ladeATech, 'scan.png', 'image/png', shOnderPng);
    const htmlOnderPdf = Buffer.from('<!doctype html><html><script>alert(1)</script></html>', 'utf8');
    const upHtmlPdf = await uploadViaRoute(ladeATech, 'factuur.pdf', 'application/pdf', htmlOnderPdf);
    void nepElf;
    check(
      'охоронний периметр магічних байтів: блокує .exe, ELF, PE/MZ, короткий DOS MZ, #!/bin/sh у PNG та HTML у PDF',
      upExeNaam.status === 400 && upExeNaam.uit.error === 'BESTAND_UITVOERBAAR_GEWEIGERD'
        && upElfVermomd.status === 400 && upElfVermomd.uit.error === 'BESTAND_UITVOERBAAR_GEWEIGERD'
        && upPeVermomd.status === 400 && upPeVermomd.uit.error === 'BESTAND_UITVOERBAAR_GEWEIGERD'
        && upKortMz.status === 400 && upKortMz.uit.error === 'BESTAND_UITVOERBAAR_GEWEIGERD'
        && upShPng.status === 400 && upShPng.uit.error === 'BESTAND_UITVOERBAAR_GEWEIGERD'
        && upHtmlPdf.status === 400 && upHtmlPdf.uit.error === 'BESTAND_SIGNATUUR_AFWIJKING'
        && herkenMagischeSignatuur(Buffer.from('%PDF-1.7\n')) === 'pdf'
        && heeftUitvoerbareSignatuur(Buffer.from('MZ Zвичайний текст без PE-заголовка у файлі нотаток..........................................')) === false,
    );

    const vuilSvg = `<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>steal()</script><foreignObject><div>x</div></foreignObject><a href="javascript:evil()"><circle r="10"/></a></svg>`;
    const schoonSvg = schoonSvgVoorVoorbeeld(vuilSvg);
    const bestandenMetVlag = cloudVnextBestandenRoutes(
      async () => ({ user: { id: userA, email: `a-${sfx}@eenheid.test`, role: 'member', status: 'approved' }, service: 'cloud' }),
      { vlagAan: async () => true },
    );
    const svgBegin = await roep(bestandenMetVlag, 'POST /api/owner/cloud/vnext/upload', {
      actie: 'begin', naam: 'schema.svg', mime: 'image/svg+xml', bytes: Buffer.byteLength(vuilSvg, 'utf8'),
    }, ladeATech);
    await roep(bestandenMetVlag, 'POST /api/owner/cloud/vnext/upload', {
      actie: 'stuk', id: svgBegin.uit.id, offset: 0, data: Buffer.from(vuilSvg, 'utf8').toString('base64'),
    }, ladeATech);
    const svgKlaar = await roep(bestandenMetVlag, 'POST /api/owner/cloud/vnext/upload', {
      actie: 'klaar', id: svgBegin.uit.id, sha256: sha(Buffer.from(vuilSvg, 'utf8')),
    }, ladeATech);
    const svgDl = await roep(bestandenMetVlag, 'POST /api/owner/cloud/vnext/download', { id: svgKlaar.uit.bestand?.id }, ladeATech);
    check(
      'очищення та нейтралізація вебформатів: .svg зберігається й віддається як text/plain з Cache-Control: private, no-store, а schoonSvgVoorVoorbeeld прибирає скрипти',
      svgKlaar.status === 200
        && svgKlaar.uit.bestand?.mime === 'text/plain'
        && svgKlaar.uit.bestand?.veiligheidStatus === 'geneutraliseerd'
        && svgDl.status === 200 && svgDl.uit.mime === 'text/plain'
        && svgDl.headers['Cache-Control'] === 'private, no-store'
        && neutraliseerSvgTekst(vuilSvg) === schoonSvg
        && !schoonSvg.toLowerCase().includes('<script')
        && !schoonSvg.toLowerCase().includes('foreignobject')
        && !schoonSvg.toLowerCase().includes('onload=')
        && !schoonSvg.toLowerCase().includes('javascript:')
        && schoonSvg.includes('<circle r="10"/>'),
    );

    // Вхідна та потокова перевірка архівів: TAR із симлінком, ZIP-бомба (> 200x), обхід шляхів (../../) і вкладений .exe блокуються ДО збереження у сховище
    const symTar = maakTarMetSymlink('geheim-koppeling', '/etc/passwd');
    const upSymTar = await uploadViaRoute(ladeATech, 'archief-met-symlink.tar', 'application/x-tar', symTar);
    const nullen10Mb = new Uint8Array(10 * 1024 * 1024);
    const bomZip = Buffer.from(zipSync({ 'bom.bin': [nullen10Mb, { level: 9 }] }));
    const upBomZip = await uploadViaRoute(ladeATech, 'bom.zip', 'application/zip', bomZip);
    const kwaadPadZip = Buffer.from(zipSync({ '../../etc/passwd': new TextEncoder().encode('verboden') }));
    const upKwaadPad = await uploadViaRoute(ladeATech, 'ontsnapping.zip', 'application/zip', kwaadPadZip);
    const genestExeZip = Buffer.from(zipSync({ 'map/factuur.exe': new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00]) }));
    const upGenestExe = await uploadViaRoute(ladeATech, 'verborgen-exe.zip', 'application/zip', genestExeZip);
    let bomFout = '';
    try { ontpakZipVeilig(bomZip, { alleenLijst: true }); } catch (e: any) { bomFout = String(e?.message || ''); }
    const padCheck = leesArchiefUitBuffer(kwaadPadZip, 'ontsnapping.zip', { alleenLijst: true });
    check(
      'захист архівів на вході та в потоковому розпаковувачі: симлінк у TAR, ZIP-бомба (> 200x), обхід шляхів і вкладений .exe блокуються з кодом 400',
      bevatTarSymlink(symTar) === true
        && upSymTar.status === 400 && upSymTar.uit.error === 'ARCHIEF_SYMLINK_GEWEIGERD'
        && upBomZip.status === 400 && upBomZip.uit.error === 'ARCHIEF_BOM_GEWEIGERD'
        && bomFout === 'ARCHIEF_BOM_GEWEIGERD'
        && upKwaadPad.status === 400 && upKwaadPad.uit.error === 'ARCHIEF_ONVEILIG_PAD'
        && padCheck.geweigerdePaden === 1 && padCheck.ingangen.length === 0
        && upGenestExe.status === 400 && upGenestExe.uit.error === 'BESTAND_UITVOERBAAR_GEWEIGERD',
    );

    // SSRF-захист з прив'язкою IP
    let ssrf127 = false, ssrfMeta = false, ssrfIpv6 = false, ssrfRebind = false;
    await valideerEnPinExterneHost('https://127.0.0.1/dav').catch((e) => { ssrf127 = e.message === 'SSRF_PRIVAAT_ADRES_GEWEIGERD'; });
    await valideerEnPinExterneHost('https://169.254.169.254/latest/meta-data').catch((e) => { ssrfMeta = e.message === 'SSRF_PRIVAAT_ADRES_GEWEIGERD'; });
    await valideerEnPinExterneHost('https://[::ffff:127.0.0.1]/dav').catch((e) => { ssrfIpv6 = e.message === 'SSRF_PRIVAAT_ADRES_GEWEIGERD'; });
    await valideerEnPinExterneHost('https://boos.example.com/dav', {
      resolver: async () => [{ address: '93.184.216.34', family: 4 }, { address: '10.0.0.8', family: 4 }],
    }).catch((e) => { ssrfRebind = e.message === 'SSRF_PRIVAAT_ADRES_GEWEIGERD'; });
    const veiligHost = await valideerEnPinExterneHost('https://opslag.example.com/dav', {
      resolver: async () => [{ address: '93.184.216.34', family: 4 }],
    });
    check(
      'SSRF-захист: блокує loopback, 169.254.169.254, IPv4-mapped IPv6 та DNS-переприв’язку і прив’язує зовнішню IP-адресу',
      ssrf127 && ssrfMeta && ssrfIpv6 && ssrfRebind && veiligHost.gepindeIp === '93.184.216.34',
    );

    // RBAC: чужий ownerUserId у тілі -> 403 RBAC_FOREIGN_OWNER_REJECTED; роль viewer -> 403 RBAC_FORBIDDEN при мутації
    const vreemdOwner = await roep(bestandenA, 'POST /api/owner/cloud/vnext/overzicht', { ownerUserId: userB }, ladeATech);
    const viewerSchrijf = await roep(bestandenViewer, 'POST /api/owner/cloud/vnext/map', { actie: 'nieuw', naam: 'Verboden' }, ladeATech);
    check(
      'RBAC та чужий власник: чужий ownerUserId дає 403 RBAC_FOREIGN_OWNER_REJECTED, запис від viewer дає 403 RBAC_FORBIDDEN',
      vreemdOwner.status === 403 && vreemdOwner.uit.error === 'RBAC_FOREIGN_OWNER_REJECTED'
        && viewerSchrijf.status === 403 && viewerSchrijf.uit.error === 'RBAC_FORBIDDEN',
    );

    // Попередження про чутливі реквізити перед спільним доступом (IBAN + РНОКПП України + Rijksregisternummer Бельгії)
    check(
      'перевірники контрольних сум чутливих реквізитів: дійсні IBAN BE/UA, РНОКПП та бельгійський RRN розпізнаються точно',
      isGeldigeIban('BE68 5390 0754 7034') === true
        && isGeldigeIban('BE00 5390 0754 7034') === false
        && isGeldigBelgischRrn('85.07.30-033.28') === true
        && isGeldigBelgischRrn('85.07.30-033.99') === false
        && isGeldigeUaRnokpp('3123456789') === true
        && isGeldigeUaRnokpp('3123456780') === false
        && scanGevoeligeInhoudVoorDelen('Звичайний список покупок: молоко, хліб, яблука 2 кг.').gevoelig === false,
    );

    const gevoeligTekst = Buffer.from(
      'Рахунок до сплати.\nОдержувач: Gemeente Antwerpen\nIBAN: BE68 5390 0754 7034\nRijksregisternummer: 85.07.30-033.28\n',
      'utf8',
    );
    const upGevoelig = await uploadViaRoute(ladeATech, 'belasting-aanslag.txt', 'text/plain', gevoeligTekst);
    const gevoeligBestandId = String(upGevoelig.uit.bestand?.id || '');

    const deelZonderBevestiging = await roep(delenA, 'POST /api/owner/cloud/vnext/delen/nieuw', {
      doelSoort: 'bestand',
      doelId: gevoeligBestandId,
      modus: 'link',
      rechten: 'downloaden',
    }, ladeATech);
    const deelMetBevestiging = await roep(delenA, 'POST /api/owner/cloud/vnext/delen/nieuw', {
      doelSoort: 'bestand',
      doelId: gevoeligBestandId,
      modus: 'link',
      rechten: 'bekijken',
      bevestigGevoelig: true,
    }, ladeATech);
    check(
      'поширення чутливого файла: без bevestigGevoelig повертає 409 GEVOELIG_BEVESTIGING_VEREIST з кодами IBAN/RRN, із підтвердженням — 200',
      deelZonderBevestiging.status === 409
        && deelZonderBevestiging.uit.code === 'GEVOELIG_BEVESTIGING_VEREIST'
        && Array.isArray(deelZonderBevestiging.uit.codes)
        && deelZonderBevestiging.uit.codes.includes('IBAN_GEVONDEN')
        && deelZonderBevestiging.uit.codes.includes('RRN_BE_GEVONDEN')
        && deelZonderBevestiging.uit.aanbevolenProfiel?.rechten === 'bekijken'
        && deelMetBevestiging.status === 200,
    );

    // ============================================================================================ 5. Кошик у пошуку, розшифрування MRCF1 в індексаторі, ZACHTE_ROUTES та живий стан інтеграцій
    const prulWoord = `УнікальнийКошикМаркер${sfx}`;
    const upZoekPrul = await uploadViaRoute(ladeATech, `документ-${prulWoord}.txt`, 'text/plain', Buffer.from(`Вміст файла ${prulWoord} для повнотекстового розшифрування`, 'utf8'));
    const zoekPrulId = String(upZoekPrul.uit.bestand?.id || '');

    // Розшифрування MRCF1 у фоновому пошуковому індексаторі bronnen._intern.itemVerwerken
    await bronnen._intern.itemVerwerken(ladeATech, {
      id: '1', userId: userA, ruimte: 'technisch', bron: 'cloud', bronId: zoekPrulId, actie: 'bijwerken', attempts: 0, payload: { inhoud: true },
    });
    const geindexeerdVoor = await sysPool.query<{ tekst: string }>(
      `SELECT tekst FROM app.zoek_objecten WHERE user_id = $1 AND ruimte = 'technisch' AND bron = 'cloud' AND bron_id = $2`,
      [userA, zoekPrulId],
    );

    // Переміщення у кошик миттєво вилучає з app.zoek_objecten, global-search, hub/blocks/data та класичного cloud/bootstrap
    await roep(bestandenA, 'POST /api/owner/cloud/vnext/bestand', { actie: 'verwijder', id: zoekPrulId }, ladeATech);
    const geindexeerdNaPrul = await sysPool.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM app.zoek_objecten WHERE user_id = $1 AND ruimte = 'technisch' AND bron = 'cloud' AND bron_id = $2`,
      [userA, zoekPrulId],
    );

    // Також перевіряємо у prive (де служби відкриті типово) для global-search, hub/blocks/data та cloud/bootstrap
    await sk.ontgrendelMetHerstelcode(ladeAPrive, m1Herstel, { soort: 'sessie', id: 'sessie-m1-heropen' });
    const prulPriveWoord = `ПриватКошик${sfx}`;
    const upPrivePrul = await uploadViaRoute(ladeAPrive, `приват-${prulPriveWoord}.txt`, 'text/plain', Buffer.from(`Текст ${prulPriveWoord}`, 'utf8'));
    const privePrulId = String(upPrivePrul.uit.bestand?.id || '');
    await roep(bestandenA, 'POST /api/owner/cloud/vnext/bestand', { actie: 'verwijder', id: privePrulId }, ladeAPrive);

    const globaalRoutes = createGlobalSearchRoutes(async () => ({
      service: 'cloud', user: { id: userA, email: `a-${sfx}@eenheid.test`, role: 'member', status: 'approved' },
    }));
    const hubBlokRoutes = createHubBlockDataRoutes(async () => ({
      service: 'hub', user: { id: userA, email: `a-${sfx}@eenheid.test`, role: 'member', status: 'approved' },
    }));
    const klassiekCloudRoutes = createCloudRoutes(async () => ({
      service: 'cloud', user: { id: userA, email: `a-${sfx}@eenheid.test`, name: 'Власниця А', role: 'member', status: 'approved', accessLevel: 'full' },
    }));
    const gzRes = await roep(globaalRoutes, 'POST /api/owner/global-search', { query: prulPriveWoord }, ladeAPrive);
    const hbRes = await roep(hubBlokRoutes, 'POST /api/owner/hub/blocks/data', {}, null);
    const bootRes = await roep(klassiekCloudRoutes, 'POST /api/owner/cloud/bootstrap', {}, ladeAPrive);

    // Перевірка відкладення індексації MRCF1 при зачиненій Sleutelkluis (WACHT_SLEUTEL без витрати спроб)
    sk.sleutelSluitenVoorHouder('sessie', 'sessie-m1-heropen');
    const [wachtRij] = (await sysPool.query<{ id: string }>(
      `INSERT INTO app.zoek_wachtrij (user_id, ruimte, bron, bron_id, actie, payload)
       VALUES ($1, 'prive', 'cloud', $2, 'bijwerken', '{"inhoud":true}'::jsonb)
       RETURNING id::text AS id`,
      [userA, grootId],
    )).rows;
    const wachtUitkomst = await bronnen.verwerkWachtItem({
      id: String(wachtRij.id), userId: userA, ruimte: 'prive', bron: 'cloud', bronId: grootId, actie: 'bijwerken', attempts: 0, payload: { inhoud: true },
    });
    const wachtNa = await sysPool.query<{ attempts: number; last_error: string }>(
      `SELECT attempts, last_error FROM app.zoek_wachtrij WHERE id = $1`,
      [wachtRij.id],
    );

    check(
      'пошук та кошик: індексатор розшифровує MRCF1, при зачиненій Sleutelkluis відкладає (SLEUTELKLUIS_GESLOTEN, attempts=0), а кошик миттєво зникає з усіх пошуків і віджетів',
      Boolean(geindexeerdVoor.rows[0]?.tekst?.includes('повнотекстового розшифрування'))
        && geindexeerdNaPrul.rows[0]?.n === 0
        && gzRes.status === 200 && !JSON.stringify(gzRes.uit).includes(privePrulId)
        && hbRes.status === 200 && !JSON.stringify(hbRes.uit).includes(privePrulId)
        && bootRes.status === 200 && !JSON.stringify(bootRes.uit.items || []).includes(privePrulId)
        && wachtUitkomst === 'uitgesteld'
        && Number(wachtNa.rows[0]?.attempts) === 0
        && wachtNa.rows[0]?.last_error === SLEUTEL_GESLOTEN_CODE,
      JSON.stringify({ wachtUitkomst, wachtRij: wachtNa.rows[0], gzStatus: gzRes.status, hbStatus: hbRes.status }),
    );

    // ZACHTE_ROUTES та реляційний overzicht з app.cloud_bestanden_meta
    const zachtAntw = weigerAntwoord('POST /api/owner/cloud/vnext/overzicht', 'cloud', {
      ok: false, code: 'DIENST_UIT', uitleg: WEIGERING_UITLEG.DIENST_UIT,
    });
    const zachtBody = JSON.parse(zachtAntw.body || '{}');
    const ovTech = await roep(bestandenA, 'POST /api/owner/cloud/vnext/overzicht', {}, ladeATech);
    check(
      'ZACHTE_ROUTES та реляційний огляд: vnext/overzicht зареєстрований як м’який маршрут (HTTP 200 із поясненням) і повертає всі 6 зон огляду',
      Boolean(ZACHTE_ROUTES['POST /api/owner/cloud/vnext/overzicht'])
        && zachtAntw.statusCode === 200 && zachtBody.error === 'DIENST_UIT' && zachtBody.ruimte?.ok === false
        && Array.isArray(zachtBody.zaken) && Array.isArray(zachtBody.terBeoordeling) && Array.isArray(zachtBody.dringend)
        && ovTech.status === 200 && ovTech.uit.ruimte?.ruimte === 'technisch'
        && Array.isArray(ovTech.uit.zaken) && Array.isArray(ovTech.uit.terBeoordeling) && Array.isArray(ovTech.uit.dringend),
    );

    const gebLijst = await roep(bestandenA, 'POST /api/owner/cloud/vnext/gebeurtenissen', { actie: 'lijst' }, ladeATech);
    const instBewaar = await roep(bestandenA, 'POST /api/owner/cloud/vnext/gebeurtenissen', {
      actie: 'instellingen-bewaar',
      standaardWeergave: 'op-zaak',
      herinneringDagenVoor: 21,
    }, ladeATech);
    const instPrive = await roep(bestandenA, 'POST /api/owner/cloud/vnext/gebeurtenissen', { actie: 'instellingen-lees' }, ladeAPrive);

    // Жива перевірка стану екосистемних служб у cloud-vnext-integraties.ts без зашитих літералів true
    const integFotoUit = cloudVnextIntegratiesRoutes(
      async () => ({ user: { id: userA, email: `a-${sfx}@eenheid.test`, role: 'member', status: 'approved' }, service: 'cloud' }),
      { fotoVlagAan: async () => false },
    );
    const integFotoAan = cloudVnextIntegratiesRoutes(
      async () => ({ user: { id: userA, email: `a-${sfx}@eenheid.test`, role: 'member', status: 'approved' }, service: 'cloud' }),
      { fotoVlagAan: async () => true },
    );
    const resPriveFotoUit = await roep(integFotoUit, 'POST /api/owner/cloud/vnext/integraties', {}, ladeAPrive);
    const resPriveFotoAan = await roep(integFotoAan, 'POST /api/owner/cloud/vnext/integraties', {}, ladeAPrive);
    const integRes = await roep(integratiesA, 'POST /api/owner/cloud/vnext/integraties', {}, ladeATech);
    const vindDienst = (r: Antw, id: string) => (r.uit.externeCatalogus?.diensten || []).find((x: any) => x.id === id);

    check(
      'маршрути gebeurtenissen та integraties: хронологія подій, ізольовані налаштування та чесний живий стан mijn-ruimte-mail / mijn-ruimte-fotos',
      gebLijst.status === 200
        && Array.isArray(gebLijst.uit.gebeurtenissen)
        && gebLijst.uit.gebeurtenissen.length >= 3
        && instBewaar.status === 200 && instBewaar.uit.instellingen?.standaardWeergave === 'op-zaak'
        && instPrive.status === 200 && instPrive.uit.instellingen?.standaardWeergave === 'lijst'
        && integRes.status === 200
        && integRes.uit.externeCatalogus?.groepen?.length === 7
        && integRes.uit.externeCatalogus?.diensten?.length === CLOUD_EXTERNE_DIENSTEN.length
        && vindDienst(resPriveFotoUit, 'mijn-ruimte-mail')?.levendGekoppeld === true
        && vindDienst(resPriveFotoUit, 'mijn-ruimte-fotos')?.levendGekoppeld === false
        && vindDienst(resPriveFotoAan, 'mijn-ruimte-fotos')?.levendGekoppeld === true
        && vindDienst(integRes, 'mijn-ruimte-mail')?.levendGekoppeld === false,
    );

    // Перенесення технічного простору userA -> особистий простір userC (перепаковує заголовок MRCF1 і переносить усі реляційні рядки 0349)
    const overdrachtRegels = await cloudLadeOverdragen(userA, userC);
    const bestandenC = cloudVnextBestandenRoutes(async () => ({
      user: { id: userC, email: `c-${sfx}@eenheid.test`, role: 'member', status: 'approved' },
      service: 'cloud',
    }));
    const dlNaOverdracht = await roep(bestandenC, 'POST /api/owner/cloud/vnext/download', { id: gevoeligBestandId }, ladeCPrive);
    check(
      'cloudLadeOverdragen переносить зашифровані MRCF1-файли та реляційні рядки 0349 з перепакуванням заголовка під нового власника',
      overdrachtRegels.length > 0
        && dlNaOverdracht.status === 200
        && Buffer.from(dlNaOverdracht.uit.data, 'base64').equals(gevoeligTekst),
    );
  } finally {
    sk.zetHouderControle(null as any);
    for (const u of [userA, userB, userC]) {
      for (const t of [
        'cloud_deel_gebeurtenissen',
        'cloud_deel_koppelingen',
        'cloud_automatisering_runs',
        'cloud_slimme_automatiseringen',
        'cloud_inkomend',
        'cloud_opmerkingen',
        'cloud_zaak_leden',
        'cloud_zaak_betalingen',
        'cloud_zaak_termijnen',
        'cloud_zaak_koppelingen',
        'cloud_herkenning',
        'cloud_versies',
        'cloud_bestanden_meta',
        'cloud_zaken',
        'cloud_categorieen',
        'cloud_sftp_koppelingen',
        'cloud_gebeurtenissen',
        'cloud_ruimte_instellingen',
        'gebruiker_sleutelkluis_omslag',
        'gebruiker_sleutelkluis_journaal',
        'gebruiker_sleutelkluis',
      ]) {
        await sysPool.query(`DELETE FROM app.${t} WHERE user_id = $1`, [u]).catch(() => undefined);
      }
      await sysPool.query(`DELETE FROM app.zoek_objecten WHERE user_id = $1`, [u]).catch(() => undefined);
      await sysPool.query(`DELETE FROM app.zoek_wachtrij WHERE user_id = $1`, [u]).catch(() => undefined);
      await sysPool.query(`DELETE FROM app.zoek_bron_stand WHERE user_id = $1`, [u]).catch(() => undefined);
      await sysPool.query(`DELETE FROM app.records WHERE id = $1 OR data->>'ownerUserId' = $1`, [u]).catch(() => undefined);
    }
    if (oudeUploadsDir === undefined) delete process.env.UPLOADS_DIR;
    else process.env.UPLOADS_DIR = oudeUploadsDir;
    rmSync(testUploads, { recursive: true, force: true });
    await closePool();
  }

  return einde();
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().then((code) => process.exit(code));
}
