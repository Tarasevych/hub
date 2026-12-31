// Випробування CONNECT-002 (Кроки 1 + 2 без Кроку 3):
//   • Крок 1.3: загальносерверна ознака connectFamilieIngeschakeld у початковому стані сесії для нових і неочікувано
//     зайшлих гостей без попередньо вписаної пошти на id., hub. та connect. + прийняття коду mr-conn-... прямо з id.
//   • Крок 2.1: шифрування секретів слотів у app.connect_toegangen.geheim_envelop (HKDF-SHA-256 + AES-256-GCM + AAD),
//     ротація версій ключів, затирання при відкликанні та автовідновлення слотів під час запуску сервера з безпечним
//     пропуском старих записів із порожнім geheim_envelop = ''.
//   • Крок 2.2 + 2.3: розширений пул із 100 внутрішніх портів (19441..19540 / 19541..19640), вбудований TCP TLS SNI-
//     маршрутизатор для спільного зовнішнього порту (:443), живий облік байтів зі справжнього виконуваного файла
//     /usr/local/bin/mtg (2.3.0) у WSL2 Ubuntu-26.04 у реальну PostgreSQL 18.6, стійкість до скидання лічильника в 0,
//     незалежне відкликання Телефона А без переривання Телефона Б та автозупинка при паузі вузла й вичерпанні квоти.

import { spawn, type ChildProcess } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import net from 'node:net';
import { resolve } from 'node:path';
import tls from 'node:tls';
import { handler } from '../../backend/index';
import { ECOSYSTEM_COOKIE } from '../../backend/uitrol-identiteit';
import {
  createVerbindenFamilieRoutes,
  heeftConnectEnvelopSleutel,
  herstelActieveConnectSlotenBijStart,
  ontsleutelConnectSlotGeheim,
  resetConnectVerkeerTellerGeheugen,
  spoelAlleActieveConnectVerkeerBijStop,
  startConnectVerkeerLoper,
  stopConnectVerkeerLoper,
  versleutelConnectSlotGeheim,
  verzamelActieveMtgVerkeerRonde,
  wachtOpLopendeConnectVerkeerRonde,
  type VerbindenGebruiker,
} from '../../backend/verbinden-familie';
import {
  MTG_METRIEK_POORT_MAX,
  MTG_METRIEK_POORT_MIN,
  MTG_SLOT_POORT_MAX,
  MTG_SLOT_POORT_MIN,
  bouwMtgVerbindingInfo,
  isMtgBinairBeschikbaar,
  kiesVrijeMtgSlotPoorten,
  leesMtgPrometheusMetriek,
  leesMtgSlotStatus,
  leesMtgSniRouterStatus,
  maakUniekeMtgSniHost,
  ontleedMtgFakeTlsSni,
  ontleedMtgPrometheusTekst,
  ontleedTlsClientHelloSni,
  startMtgSniRouter,
  stopAlleMtgSloten,
  stopMtgSniRouter,
  winPadNaarWslPad,
  zetMtgTestRunner,
} from '../../backend/verbinden-mtg-koppelaar';
import { vlagGeheugenLeeg } from '../../backend/vlaggen';
import { alsSysteem, metVerzoek, zetGebruiker, zetRuimte } from '../../server/platform/context';
import { closePool, getPool } from '../../server/platform/pg';
import type { RouterContext, RouterMiddleware, RouterResponse, RouterRoutes } from '../../server/platform/router';
import { ACTIE_LABELS } from '../../shared/beheer-journaal';
import { normaliseerPeriodeSleutel } from '../../shared/verbinden-familie-model';
import { SLEUTELKLUIS_REGISTER, isServerEnvelop } from '../../shared/sleutelkluis';
import { checker } from './hulp/nep-google';

const RU_LETTERS_RE = /[\u0401\u0451\u042a\u044a\u042b\u044b\u042d\u044d]/;
const AVG_VERSLEUTELD_RE = /^(v[1-9]\.[^.\s]+\.[^.\s]+\.[^.\s]+|dek1\.|omslag1\.)/;

function sha256Hex(tekst: string): string {
  return createHash('sha256').update(tekst, 'utf8').digest('hex');
}

function bouwTlsClientHelloBuffer(serverName: string | null): Buffer {
  let extBlok: Buffer = Buffer.alloc(0);
  if (serverName !== null) {
    const sni = Buffer.from(serverName, 'ascii');
    const sniLijst = Buffer.alloc(5 + sni.length);
    sniLijst.writeUInt16BE(3 + sni.length, 0);
    sniLijst[2] = 0x00;
    sniLijst.writeUInt16BE(sni.length, 3);
    sni.copy(sniLijst, 5);

    const ext0 = Buffer.alloc(4 + sniLijst.length);
    ext0.writeUInt16BE(0x0000, 0);
    ext0.writeUInt16BE(sniLijst.length, 2);
    sniLijst.copy(ext0, 4);

    const extLen = Buffer.alloc(2);
    extLen.writeUInt16BE(ext0.length, 0);
    extBlok = Buffer.concat([extLen, ext0]);
  }

  const sessId = randomBytes(32);
  const body = Buffer.concat([
    Buffer.from([0x03, 0x03]),
    randomBytes(32),
    Buffer.from([sessId.length]),
    sessId,
    Buffer.from([0x00, 0x02, 0x13, 0x01]),
    Buffer.from([0x01, 0x00]),
    extBlok,
  ]);

  const hs = Buffer.alloc(4 + body.length);
  hs[0] = 0x01;
  hs[1] = (body.length >> 16) & 0xff;
  hs[2] = (body.length >> 8) & 0xff;
  hs[3] = body.length & 0xff;
  body.copy(hs, 4);

  const rec = Buffer.alloc(5 + hs.length);
  rec[0] = 0x16;
  rec[1] = 0x03;
  rec[2] = 0x01;
  rec.writeUInt16BE(hs.length, 3);
  hs.copy(rec, 5);
  return rec;
}

function stuurEchtTlsVerkeerViaPoort(
  poort: number,
  sniHost: string,
  extraLadingBytes = 1200,
): Promise<{ verbonden: boolean; ontvangenBytes: number }> {
  return new Promise((resolve) => {
    let ontvangenBytes = 0;
    let verbonden = false;
    let afgerond = false;
    const klaar = () => {
      if (afgerond) return;
      afgerond = true;
      resolve({ verbonden, ontvangenBytes });
    };

    const sock = tls.connect(
      {
        host: '127.0.0.1',
        port: poort,
        servername: sniHost,
        rejectUnauthorized: false,
      },
      () => {
        verbonden = true;
        sock.write(Buffer.alloc(extraLadingBytes, 0x51));
      },
    );

    sock.on('data', (stuk: Buffer) => {
      verbonden = true;
      ontvangenBytes += stuk.length;
    });
    sock.on('secureConnect', () => {
      verbonden = true;
    });
    sock.on('error', () => {
      // При domain-fronting локальний відлунювач відповідає власним пакетом і закриває з’єднання після обміну байтами.
      klaar();
    });
    sock.on('close', klaar);
    setTimeout(() => {
      try {
        sock.destroy();
      } catch {
        // Уже закрито.
      }
      klaar();
    }, 1500);
  });
}

function maakNepCtx(body: Record<string, unknown> = {}, host = 'connect.tarasevych.com'): RouterContext {
  return {
    event: {
      headers: { host },
      requestContext: { http: { sourceIp: '127.0.0.1' } },
    },
    body,
    params: {},
    query: {},
  } as unknown as RouterContext;
}

export async function main(): Promise<number> {
  const { check, einde } = checker('connect-002-envelop-sni-en-verkeer');

  // =========================================================================
  // 1. Крок 1.3 (статична перевірка клієнтського входу на id., hub. та connect.)
  // =========================================================================
  const verenigdSrc = readFileSync(resolve('src/VerenigdDienstApp.tsx'), 'utf8');
  const hubAppSrc = readFileSync(resolve('src/App.tsx'), 'utf8');
  const indexSrc = readFileSync(resolve('backend/index.ts'), 'utf8');

  check(
    'Крок 1.3 (клієнтський контур): VerenigdDienstApp.tsx і App.tsx приймають connectFamilieIngeschakeld, показують форму коду mr-conn-... на connect, identity та hub і передають поточний service без пастки connectVlag === false',
    indexSrc.includes('isConnectFamilieIngeschakeldOpServer')
      && indexSrc.includes('connectFamilieIngeschakeld')
      && verenigdSrc.includes('connectFamilieIngeschakeld')
      && verenigdSrc.includes("service==='connect'||service==='identity'||(service as TargetService)==='hub'")
      && verenigdSrc.includes('(connectVlag||connectFamilieIngeschakeld)')
      && verenigdSrc.includes("navigate('connect','overview',false)")
      && hubAppSrc.includes('connectFamilieIngeschakeld')
      && hubAppSrc.includes("data-connect-poort-aanvaarden='1'")
      && hubAppSrc.includes("openService('connect', 'overview')")
      && Boolean(ACTIE_LABELS['owner.ecosysteem.verbinden.toegang.hersteld'])
      && Boolean(ACTIE_LABELS['owner.ecosysteem.verbinden.quota.limiet_gestopt'])
      && SLEUTELKLUIS_REGISTER.some(
        (r) => r.tabel === 'app.connect_toegangen' && r.stand === 'nog-niet' && !RU_LETTERS_RE.test(r.reden?.uk || ''),
      ),
  );

  // =========================================================================
  // 2. Крок 2.1: HKDF-SHA-256 + AES-256-GCM + AAD(id, familie_eigenaar_id) та ротація ключів
  // =========================================================================
  const bewaardeSleutels: Record<string, string | undefined> = {};
  for (const basis of [
    'CONNECT_SLOT_SLEUTEL_V',
    'OWNER_VAULT_ENCRYPTION_KEY_V',
    'SLEUTELKLUIS_SLEUTEL_V',
    'TOTP_ENCRYPTION_KEY_V',
  ]) {
    for (let v = 1; v <= 9; v += 1) {
      const k = `${basis}${v}`;
      bewaardeSleutels[k] = process.env[k];
      delete process.env[k];
    }
  }

  try {
    const geenSleutel = !heeftConnectEnvelopSleutel();
    const proefGeheim = 'ee' + randomBytes(16).toString('hex') + Buffer.from('hub.tarasevych.com', 'utf8').toString('hex');
    const idA = randomUUID();
    const idB = randomUUID();
    const famA = 'eigenaar-fam-a';
    const famB = 'eigenaar-fam-b';

    // Ланцюжок резервних серверних ключів: TOTP -> SLEUTELKLUIS -> OWNER_VAULT -> CONNECT_SLOT (_V1 -> _V2)
    process.env.TOTP_ENCRYPTION_KEY_V1 = randomBytes(32).toString('hex');
    const envTotp = versleutelConnectSlotGeheim({ geheim: proefGeheim, toegangId: idA, familieEigenaarId: famA });

    process.env.OWNER_VAULT_ENCRYPTION_KEY_V1 = randomBytes(32).toString('base64');
    const envVault = versleutelConnectSlotGeheim({ geheim: proefGeheim, toegangId: idA, familieEigenaarId: famA });

    process.env.CONNECT_SLOT_SLEUTEL_V1 = randomBytes(32).toString('hex');
    const envCsV1 = versleutelConnectSlotGeheim({ geheim: proefGeheim, toegangId: idA, familieEigenaarId: famA });

    process.env.CONNECT_SLOT_SLEUTEL_V2 = randomBytes(32).toString('hex');
    const envCsV2 = versleutelConnectSlotGeheim({ geheim: proefGeheim, toegangId: idA, familieEigenaarId: famA });

    // Усі 4 конверти залишаються розшифровуваними одночасно завдяки збереженню джерела й версії в заголовку v<N>.<bron>:
    const openTotp = ontsleutelConnectSlotGeheim({ envelop: envTotp, toegangId: idA, familieEigenaarId: famA });
    const openVault = ontsleutelConnectSlotGeheim({ envelop: envVault, toegangId: idA, familieEigenaarId: famA });
    const openCsV1 = ontsleutelConnectSlotGeheim({ envelop: envCsV1, toegangId: idA, familieEigenaarId: famA });
    const openCsV2 = ontsleutelConnectSlotGeheim({ envelop: envCsV2, toegangId: idA, familieEigenaarId: famA });

    // Перевірка криптографічної прив’язки AAD та HKDF: підміна toegangId, familieEigenaarId або байтів шифротексту/тегу відхиляється!
    let foutVerkeerdId = false;
    try {
      ontsleutelConnectSlotGeheim({ envelop: envCsV2, toegangId: idB, familieEigenaarId: famA });
    } catch {
      foutVerkeerdId = true;
    }

    let foutVerkeerdeFamilie = false;
    try {
      ontsleutelConnectSlotGeheim({ envelop: envCsV2, toegangId: idA, familieEigenaarId: famB });
    } catch {
      foutVerkeerdeFamilie = true;
    }

    let foutGetamperdTag = false;
    try {
      const delen = envCsV2.split('.');
      const verkorteTag = delen[3].slice(0, 8);
      ontsleutelConnectSlotGeheim({
        envelop: `${delen[0]}.${delen[1]}.${delen[2]}.${verkorteTag}`,
        toegangId: idA,
        familieEigenaarId: famA,
      });
    } catch {
      foutGetamperdTag = true;
    }

    check(
      'Крок 2.1 (криптографія geheim_envelop): HKDF-SHA-256 + AES-256-GCM працює по ланцюжку ключів і ротації V1→V2, сумісний із isServerEnvelop та AVG-маскуванням і відхиляє підміну toegangId, familieEigenaarId або усічений тег',
      geenSleutel
        && envTotp.startsWith('v1.tp:')
        && envVault.startsWith('v1.ov:')
        && envCsV1.startsWith('v1.cs:')
        && envCsV2.startsWith('v2.cs:')
        && isServerEnvelop(envCsV2)
        && AVG_VERSLEUTELD_RE.test(envCsV2)
        && !envCsV2.includes(proefGeheim)
        && openTotp === proefGeheim
        && openVault === proefGeheim
        && openCsV1 === proefGeheim
        && openCsV2 === proefGeheim
        && foutVerkeerdId
        && foutVerkeerdeFamilie
        && foutGetamperdTag,
    );
  } finally {
    for (const [k, v] of Object.entries(bewaardeSleutels)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }

  // =========================================================================
  // 3. Крок 2.3: пул на 100 слотів, розбір TLS ClientHello SNI, Prometheus mtg 2.3.0 та спільний порт :443
  // =========================================================================
  const bezet99: number[] = [];
  for (let i = 0; i < 100; i += 1) {
    const gekozen = kiesVrijeMtgSlotPoorten(bezet99);
    if (gekozen) bezet99.push(gekozen.slotPoort);
  }
  const honderdste = kiesVrijeMtgSlotPoorten(bezet99.slice(0, 99));
  const overvol = kiesVrijeMtgSlotPoorten(bezet99);

  const chVolledig = bouwTlsClientHelloBuffer('connect.tarasevych.com');
  const chDeel1 = chVolledig.subarray(0, 3);
  const chDeel2 = chVolledig.subarray(0, 27);
  const chZonderSni = bouwTlsClientHelloBuffer(null);
  const chGeenTls = Buffer.from('GET / HTTP/1.1\r\nHost: tarasevych.com\r\n\r\n', 'utf8');

  const promMtg23 = ontleedMtgPrometheusTekst(
    [
      '# HELP mtg_domain_fronting_traffic Domain fronting traffic',
      'mtg_domain_fronting_traffic{direction="from_client"} 1500',
      'mtg_domain_fronting_traffic{direction="to_client"} 2500',
      'mtg_telegram_traffic{dc="2",direction="from_client",telegram_ip="149.154.167.50:443"} 4000',
      'mtg_telegram_traffic{dc="2",direction="to_client",telegram_ip="149.154.167.50:443"} 6000',
      'mtg_client_connections{ip_family="ipv4"} 2',
    ].join('\n'),
    MTG_METRIEK_POORT_MIN,
    200,
  );

  const origPubHost = process.env.MR_CONNECT_PUBLIEK_HOST;
  const origPubPoort = process.env.MR_CONNECT_PUBLIEK_POORT;
  let gedeeld443A: ReturnType<typeof bouwMtgVerbindingInfo>;
  let gedeeld443B: ReturnType<typeof bouwMtgVerbindingInfo>;
  try {
    process.env.MR_CONNECT_PUBLIEK_HOST = 'knoop.tarasevych.com';
    process.env.MR_CONNECT_PUBLIEK_POORT = '443';
    const secA = 'ee' + 'aa'.repeat(16) + Buffer.from('hub.tarasevych.com', 'utf8').toString('hex');
    const secB = 'ee' + 'bb'.repeat(16) + Buffer.from('id.tarasevych.com', 'utf8').toString('hex');
    gedeeld443A = bouwMtgVerbindingInfo(MTG_SLOT_POORT_MIN, secA);
    gedeeld443B = bouwMtgVerbindingInfo(MTG_SLOT_POORT_MIN + 1, secB);
  } finally {
    if (origPubHost === undefined) delete process.env.MR_CONNECT_PUBLIEK_HOST;
    else process.env.MR_CONNECT_PUBLIEK_HOST = origPubHost;
    if (origPubPoort === undefined) delete process.env.MR_CONNECT_PUBLIEK_POORT;
    else process.env.MR_CONNECT_PUBLIEK_POORT = origPubPoort;
  }

  const uniek1 = maakUniekeMtgSniHost('tarasevych.com');
  const uniek2 = maakUniekeMtgSniHost('tarasevych.com', [uniek1]);

  check(
    'Крок 2.3 (пул 100 слотів, парсер TLS ClientHello SNI, Prometheus mtg 2.3.0 і спільний порт :443): виділяється 100 портів 19441..19540, фрагментований ClientHello чекає до повного запису, метрики mtg 2.3.0 сумуються точно, а tg://proxy видає спільний :443 з унікальними SNI',
    MTG_SLOT_POORT_MIN === 19441
      && MTG_SLOT_POORT_MAX === 19540
      && MTG_METRIEK_POORT_MIN === 19541
      && MTG_METRIEK_POORT_MAX === 19640
      && bezet99.length === 100
      && honderdste?.slotPoort === 19540
      && honderdste?.metriekPoort === 19640
      && overvol === null
      && ontleedTlsClientHelloSni(chDeel1).status === 'wacht_op_meer_bytes'
      && ontleedTlsClientHelloSni(chDeel2).status === 'wacht_op_meer_bytes'
      && (() => {
        const u = ontleedTlsClientHelloSni(chVolledig);
        return u.status === 'gevonden' && u.sni === 'connect.tarasevych.com';
      })()
      && ontleedTlsClientHelloSni(chZonderSni).status === 'geen_sni'
      && ontleedTlsClientHelloSni(chGeenTls).status === 'geen_tls'
      && promMtg23.klantBytes === 14_000
      && promMtg23.vanKlantBytes === 5_500
      && promMtg23.naarKlantBytes === 8_500
      && promMtg23.actieveVerbindingen === 2
      && gedeeld443A.publiekPoort === 443
      && gedeeld443B.publiekPoort === 443
      && gedeeld443A.gedeeldeSniPoort === true
      && gedeeld443A.sniHost === 'hub.tarasevych.com'
      && gedeeld443B.sniHost === 'id.tarasevych.com'
      && gedeeld443A.tgProxyUrl !== gedeeld443B.tgProxyUrl
      && Boolean(gedeeld443A.tgProxyUrl?.includes('port=443'))
      && uniek1 !== uniek2
      && (process.platform !== 'win32' ||
        winPadNaarWslPad('T:\\mijn-ruimte\\tijdelijke-bestanden\\slot.toml') ===
          '/mnt/t/mijn-ruimte/tijdelijke-bestanden/slot.toml'),
  );

  // =========================================================================
  // 4. Живе інтеграційне випробування: реальна PostgreSQL 18.6 + справжній /usr/local/bin/mtg (2.3.0) у WSL2 Ubuntu-26.04
  // =========================================================================
  const heeftPg = Boolean(process.env.DATABASE_URL_APP && process.env.DATABASE_URL_SYSTEM);
  if (heeftPg) {
    const sys = getPool('systeem');
    const sfx = randomBytes(4).toString('hex');
    const eigId = randomUUID();
    const gastId = randomUUID();
    const eigEmail = String(process.env.OWNER_EMAIL || `eig-${sfx}@voorbeeld.org`).toLowerCase();
    const gastEmail = `gast-zonder-mail-${sfx}@voorbeeld.org`;
    const sessieId = randomUUID();
    const sessieToken = randomBytes(32).toString('base64url');
    const sessieTokenHash = sha256Hex(sessieToken);
    const tabCtx = randomBytes(24).toString('hex');
    let cookieHeader = `${ECOSYSTEM_COOKIE}=${encodeURIComponent(`${sessieId}.${sessieToken}`)}`;

    const origWslDistro = process.env.MR_CONNECT_WSL_DISTRO;
    const origMtgPad = process.env.MR_CONNECT_MTG_PAD;
    const origMtgMap = process.env.MR_CONNECT_MTG_MAP;
    const origSlotSleutel = process.env.CONNECT_SLOT_SLEUTEL_V1;
    const origDfHost = process.env.MR_CONNECT_DOMAIN_FRONTING_HOST;
    const origDfPoort = process.env.MR_CONNECT_DOMAIN_FRONTING_POORT;

    let echoProces: ChildProcess | null = null;
    const aangemaakteGebruikers = [eigId, gastId];
    let vlagBestond = false;
    let vlagVorigeRij: Record<string, unknown> | null = null;

    try {
      zetMtgTestRunner(null);
      resetConnectVerkeerTellerGeheugen();
      process.env.CONNECT_SLOT_SLEUTEL_V1 = randomBytes(32).toString('hex');
      if (process.platform === 'win32') {
        process.env.MR_CONNECT_WSL_DISTRO = process.env.MR_CONNECT_WSL_DISTRO || 'Ubuntu-26.04';
        delete process.env.MR_CONNECT_MTG_PAD;
        process.env.MR_CONNECT_MTG_MAP = `T:\\mijn-ruimte\\tijdelijke-bestanden\\connect-002-mtg-${sfx}`;
      }

      const mtgBeschikbaar = isMtgBinairBeschikbaar();
      check(
        'Живий стенд WSL2: справжній виконуваний файл /usr/local/bin/mtg (2.3.0) доступний без жодних заглушок zetMtgTestRunner',
        mtgBeschikbaar === true,
      );

      // Локальний петльовий TCP-відлунювач на 127.0.0.1:19698 для детермінованого обміну байтами domain-fronting без зовнішньої мережі
      const dfTestPoort = 19698;
      if (process.platform === 'win32') {
        echoProces = spawn(
          'wsl.exe',
          [
            '-d',
            String(process.env.MR_CONNECT_WSL_DISTRO),
            '--',
            'python3',
            '-c',
            `import socket\ns=socket.socket()\ns.setsockopt(socket.SOL_SOCKET,socket.SO_REUSEADDR,1)\ns.bind(("127.0.0.1",${dfTestPoort}))\ns.listen(32)\nwhile True:\n c,_=s.accept()\n d=c.recv(16384)\n c.sendall(b"\\x15\\x03\\x03\\x00\\x02\\x02\\x28"+b"R"*2048)\n c.close()`,
          ],
          { windowsHide: true, stdio: 'ignore' },
        );
      } else {
        const lokaalEcho = net.createServer((c) => {
          c.once('data', () => {
            c.end(Buffer.concat([Buffer.from([0x15, 0x03, 0x03, 0x00, 0x02, 0x02, 0x28]), Buffer.alloc(2048, 0x52)]));
          });
        });
        await new Promise<void>((r) => lokaalEcho.listen(dfTestPoort, '127.0.0.1', () => r()));
        echoProces = {
          kill: () => lokaalEcho.close(),
        } as unknown as ChildProcess;
      }
      await new Promise((r) => setTimeout(r, 350));

      process.env.MR_CONNECT_DOMAIN_FRONTING_HOST = '127.0.0.1';
      process.env.MR_CONNECT_DOMAIN_FRONTING_POORT = String(dfTestPoort);

      // Зберігаємо попередній стан прапорця connect-familie-v1 і вмикаємо його ЛИШЕ для власника eigId (не для гостя!)
      const vlagVoor = await sys.query(`SELECT * FROM app.feature_flags WHERE sleutel = 'connect-familie-v1' LIMIT 1`);
      if (vlagVoor.rows[0]) {
        vlagBestond = true;
        vlagVorigeRij = vlagVoor.rows[0] as Record<string, unknown>;
      }
      await sys.query(
        `INSERT INTO app.feature_flags (sleutel, omschrijving, aan, standaard, percentage, gebruikers)
         VALUES ('connect-familie-v1', 'Connect voor familie', true, false, 0, $1::text[])
         ON CONFLICT (sleutel) DO UPDATE
           SET aan = true, standaard = false, percentage = 0, gebruikers = $1::text[]`,
        [[eigId]],
      );
      vlagGeheugenLeeg();

      const nuMs = Date.now();
      await sys.query(`INSERT INTO app.records (tbl, id, data) VALUES ('users', $1, $2::jsonb)`, [
        eigId,
        JSON.stringify({
          email: eigEmail,
          name: 'Власник Connect 002',
          role: 'owner',
          status: 'approved',
          accessLevel: 'full',
          createdAt: nuMs,
          updatedAt: nuMs,
        }),
      ]);
      await sys.query(`INSERT INTO app.records (tbl, id, data) VALUES ('users', $1, $2::jsonb)`, [
        gastId,
        JSON.stringify({
          email: gastEmail,
          name: 'Гість без пошти в запрошенні',
          role: 'viewer',
          status: 'new',
          accessLevel: 'limited',
          createdAt: nuMs,
          updatedAt: nuMs,
        }),
      ]);
      await sys.query(`INSERT INTO app.records (tbl, id, data) VALUES ('owner_service_sessions_v1', $1, $2::jsonb)`, [
        sessieId,
        JSON.stringify({
          tokenHash: sessieTokenHash,
          userId: gastId,
          service: 'identity',
          sourceOrigin: 'https://id.tarasevych.com',
          tabHash: sha256Hex('ecosystem'),
          grantId: '',
          createdAt: nuMs - 1000,
          authenticatedAt: nuMs - 1000,
          lastSeenAt: nuMs,
          idleExpiresAt: nuMs + 7 * 86400_000,
          absoluteExpiresAt: nuMs + 30 * 86400_000,
          rotation: 0,
          version: 1,
          revocationEpoch: 0,
          scope: 'ecosystem',
          ip: '203.0.113.9',
          userAgent: 'Connect002Test/1.0',
          authMethod: 'google',
        }),
      ]);

      const eigUser: VerbindenGebruiker = {
        id: eigId,
        email: eigEmail,
        role: 'owner',
        status: 'approved',
        accessLevel: 'full',
      };
      const auditRegels: Array<{ actie: string; details?: Record<string, unknown> }> = [];
      const auditFn = async (_uid: string, actie: string, _res: string, details?: Record<string, unknown>) => {
        auditRegels.push({ actie, details });
      };

      let actieveUser: VerbindenGebruiker = eigUser;
      const routes: RouterRoutes = createVerbindenFamilieRoutes({
        requireSession: async () => ({ service: 'connect', user: actieveUser }),
        vlagAan: async () => true,
        vlagDirectAan: async (u) => u.id === eigId,
        audit: auditFn,
      });

      const roepConnectRoute = async (
        sleutel: string,
        gebruiker: VerbindenGebruiker,
        body: Record<string, unknown>,
      ): Promise<{ status: number; data: Record<string, unknown> }> => {
        actieveUser = gebruiker;
        const keten = routes[sleutel] as RouterMiddleware[];
        const antw: RouterResponse = await metVerzoek(sleutel, async () => {
          zetGebruiker(gebruiker.id, 'connect');
          zetRuimte('prive');
          return keten[0](maakNepCtx(body));
        });
        return {
          status: antw.statusCode || 200,
          data: JSON.parse(antw.body || '{}') as Record<string, unknown>,
        };
      };

      // --- Крок 1.3 на живій PostgreSQL 18.6: запрошення БЕЗ пошти + bootstrap на id., hub., connect. + прийняття на id. ---
      const uitnodigingRes = await roepConnectRoute(
        'POST /api/owner/verbinden/familie/uitnodigen',
        eigUser,
        { rol: 'familie' },
      );
      const uitnodigingCode = String(uitnodigingRes.data.uitnodigingCode || '');

      const roepHttpHandler = async (host: string, pad: string, body: Record<string, unknown>) => {
        const res = (await handler({
          headers: {
            host,
            origin: `https://${host}`,
            cookie: cookieHeader,
            'content-type': 'application/json',
            'user-agent': 'Connect002Test/1.0',
          },
          body: JSON.stringify({
            tabContext: tabCtx,
            sourceOrigin: `https://${host}`,
            ...body,
          }),
          isBase64Encoded: false,
          rawPath: pad,
          rawQueryString: '',
          queryStringParameters: {},
          requestContext: {
            http: { method: 'POST', path: pad, sourceIp: '203.0.113.9', userAgent: 'Connect002Test/1.0' },
          },
        } as never)) as RouterResponse;
        const setCookie = String(res.headers?.['Set-Cookie'] || res.headers?.['set-cookie'] || '');
        if (setCookie.includes(`${ECOSYSTEM_COOKIE}=`)) {
          const m = new RegExp(`${ECOSYSTEM_COOKIE}=[^;,\\s]+`).exec(setCookie);
          if (m && !m[0].endsWith('=')) {
            cookieHeader = m[0];
          }
        }
        return {
          status: res.statusCode || 200,
          data: JSON.parse(res.body || '{}') as Record<string, unknown>,
        };
      };

      const bootId = await roepHttpHandler('id.tarasevych.com', '/api/owner/session/bootstrap', {
        service: 'identity',
      });
      const bootHub = await roepHttpHandler('hub.tarasevych.com', '/api/owner/session/bootstrap', {
        service: 'hub',
      });
      const bootConnectVoor = await roepHttpHandler('connect.tarasevych.com', '/api/owner/session/bootstrap', {
        service: 'connect',
      });

      const vlaggenVoor = Array.isArray(bootId.data.featureFlags)
        ? (bootId.data.featureFlags as Array<{ key: string; value: boolean }>)
        : [];
      const eigenVlagVoor = vlaggenVoor.find((f) => f.key === 'connect-familie-v1')?.value === true;

      // Приймаємо код mr-conn-... прямо на id.tarasevych.com з service: 'identity'!
      const aanvaardOpId = await roepHttpHandler('id.tarasevych.com', '/api/verbinden/familie/aanvaarden', {
        service: 'identity',
        uitnodigingCode,
      });
      const bootConnectNa = await roepHttpHandler('connect.tarasevych.com', '/api/owner/session/bootstrap', {
        service: 'connect',
      });
      const vlaggenNa = Array.isArray(bootConnectNa.data.featureFlags)
        ? (bootConnectNa.data.featureFlags as Array<{ key: string; value: boolean }>)
        : [];
      const flagsEndpointNa = await roepHttpHandler('connect.tarasevych.com', '/api/flags', {
        service: 'connect',
        sleutels: ['connect-familie-v1'],
      });
      const flagsLijstNa = Array.isArray(flagsEndpointNa.data.vlaggen)
        ? (flagsEndpointNa.data.vlaggen as Array<{ key: string; value: boolean }>)
        : [];
      const ofrepKeyNa = await roepHttpHandler(
        'connect.tarasevych.com',
        '/api/ofrep/v1/evaluate/flags/connect-familie-v1',
        { service: 'connect' },
      );

      check(
        'Крок 1.3 (жива PostgreSQL 18.6): гість зі станом new без попередньо вписаної пошти бачить connectFamilieIngeschakeld=true на id., hub. і connect. при особистому connectVlag=false, приймає mr-conn-... на id.tarasevych.com і отримує approved + connect-familie-v1=true як у bootstrap, так і в /api/flags та OFREP',
        uitnodigingRes.status === 200
          && uitnodigingCode.startsWith('mr-conn-')
          && eigenVlagVoor === false
          && bootId.status === 200
          && bootId.data.connectFamilieIngeschakeld === true
          && bootHub.status === 200
          && bootHub.data.connectFamilieIngeschakeld === true
          && bootConnectVoor.status === 200
          && bootConnectVoor.data.connectFamilieIngeschakeld === true
          && aanvaardOpId.status === 200
          && aanvaardOpId.data.goedgekeurd === true
          && (bootConnectNa.data.accessGate as { approved?: boolean })?.approved === true
          && vlaggenNa.some((f) => f.key === 'connect-familie-v1' && f.value === true)
          && flagsEndpointNa.status === 200
          && flagsLijstNa.some((f) => f.key === 'connect-familie-v1' && f.value === true)
          && ofrepKeyNa.status === 200
          && ofrepKeyNa.data.value === true,
        JSON.stringify({
          uitnodiging: uitnodigingRes.status,
          eigenVlagVoor,
          bootId: [bootId.status, bootId.data.error, bootId.data.connectFamilieIngeschakeld],
          bootHub: [bootHub.status, bootHub.data.error, bootHub.data.connectFamilieIngeschakeld],
          bootConnectVoor: [bootConnectVoor.status, bootConnectVoor.data.error, bootConnectVoor.data.connectFamilieIngeschakeld],
          aanvaardOpId: [aanvaardOpId.status, aanvaardOpId.data],
          bootConnectNa: [bootConnectNa.status, bootConnectNa.data.accessGate],
          flagsEndpointNa: [flagsEndpointNa.status, flagsLijstNa],
          ofrepKeyNa: [ofrepKeyNa.status, ofrepKeyNa.data],
        }),
      );

      // --- Крок 2.1 + 2.2 + 2.3: спільний SNI-маршрутизатор + 2 справжні слоти mtg 2.3.0 + шифрування + перезапуск + живий облік + відкликання + пауза + квота ---
      const sniRouter = await startMtgSniRouter({ poort: 0, bindAdres: '127.0.0.1' });
      const gedeeldePoort = Number(sniRouter.poort);

      const periode = normaliseerPeriodeSleutel(undefined).sleutel;
      const limietBytes = 40_000;
      const quotaIn = await roepConnectRoute('POST /api/owner/verbinden/quota/instellen', eigUser, {
        periodeSleutel: periode,
        limietBytes,
      });

      const gastGoedgekeurd: VerbindenGebruiker = {
        id: gastId,
        email: gastEmail,
        role: 'member',
        status: 'approved',
        accessLevel: 'full',
        toegestaneDiensten: ['connect', 'identity', 'hub'],
        connectUitnodigingGoedgekeurd: true,
      };

      // Телефон А (власник) та Телефон Б (запрошений родич) отримують автоматичні різні SNI-домени за спільним портом SNI-маршрутизатора
      const uitgifteA = await roepConnectRoute('POST /api/owner/verbinden/toegang/uitgeven', eigUser, {
        apparaatNaam: 'Телефон А власника',
        periodeSleutel: periode,
        startSlot: true,
        directActief: true,
      });
      const uitgifteB = await roepConnectRoute('POST /api/owner/verbinden/toegang/uitgeven', gastGoedgekeurd, {
        apparaatNaam: 'Телефон Б родича',
        periodeSleutel: periode,
        startSlot: true,
        directActief: true,
      });

      const toegangIdA = String((uitgifteA.data.toegang as { id?: string })?.id || '');
      const toegangIdB = String((uitgifteB.data.toegang as { id?: string })?.id || '');
      const geheimA = String(uitgifteA.data.eenmaligGeheim || '');
      const geheimB = String(uitgifteB.data.eenmaligGeheim || '');
      const sniA = ontleedMtgFakeTlsSni(geheimA) || '';
      const sniB = ontleedMtgFakeTlsSni(geheimB) || '';
      const slotPoortA = Number((uitgifteA.data.toegang as { slotPoort?: number })?.slotPoort || 0);
      const slotPoortB = Number((uitgifteB.data.toegang as { slotPoort?: number })?.slotPoort || 0);
      const metriekPoortA = Number((uitgifteA.data.toegang as { metriekPoort?: number })?.metriekPoort || 0);
      const metriekPoortB = Number((uitgifteB.data.toegang as { metriekPoort?: number })?.metriekPoort || 0);

      // Додаємо також історичний запис із порожнім geheim_envelop = '' (для перевірки безпечного пропуску при старті сервера)
      const legacyToegangId = randomUUID();
      await sys.query(
        `INSERT INTO app.connect_toegangen
          (id, user_id, familie_eigenaar_id, ruimte, apparaat_naam, motor_soort,
           geheim_hash, geheim_envelop, slot_poort, metriek_poort, status)
         VALUES ($1, $2, $2, 'prive', 'Старий слот без конверта', 'mtg-2.3.0', $3, '', $4, $5, 'actief')`,
        [legacyToegangId, eigId, '0'.repeat(64), MTG_SLOT_POORT_MAX, MTG_METRIEK_POORT_MAX],
      );

      const dbToegangenVoor = await sys.query(
        `SELECT id::text AS id, geheim_envelop FROM app.connect_toegangen WHERE id = ANY($1::uuid[])`,
        [[toegangIdA, toegangIdB]],
      );
      const envMap = new Map(dbToegangenVoor.rows.map((r) => [String(r.id), String(r.geheim_envelop)]));
      const tomlMap = String(process.env.MR_CONNECT_MTG_MAP || '/tmp/mijn-ruimte-mtg-slots');
      const geenTomlOpSchijf =
        !existsSync(resolve(tomlMap, `slot-${slotPoortA}.toml`)) &&
        !existsSync(resolve(tomlMap, `slot-${slotPoortB}.toml`));

      check(
        'Крок 2.1 + 2.3 (живі слоти mtg 2.3.0 + geheim_envelop): два слоти запущені з різними доменами Fake-TLS SNI за одним спільним SNI-портом, geheim_envelop зашифрований AES-256-GCM у БД, а тимчасові .toml витерті з диска',
        quotaIn.status === 200
          && uitgifteA.status === 200
          && uitgifteB.status === 200
          && gedeeldePoort > 0
          && sniA.length > 3
          && sniB.length > 3
          && sniA !== sniB
          && slotPoortA !== slotPoortB
          && Boolean(envMap.get(toegangIdA)?.startsWith('v1.cs:'))
          && Boolean(envMap.get(toegangIdB)?.startsWith('v1.cs:'))
          && !String(envMap.get(toegangIdA)).includes(geheimA)
          && !String(envMap.get(toegangIdB)).includes(geheimB)
          && geenTomlOpSchijf
          && leesMtgSniRouterStatus().geregistreerdeSniHosts.length === 2,
      );

      // Імітуємо повний перезапуск сервера: зупиняємо всі процеси mtg і відновлюємо їх із зашифрованих geheim_envelop!
      await stopAlleMtgSloten();
      const dichtNaStopA = !(await leesMtgSlotStatus(toegangIdA)).tcpOpen;
      const dichtNaStopB = !(await leesMtgSlotStatus(toegangIdB)).tcpOpen;

      const herstelBijStart = await herstelActieveConnectSlotenBijStart({
        familieEigenaarId: eigId,
        ruimte: 'prive',
        periodeSleutel: periode,
        isFamilieVlagAan: async (id) => id === eigId,
        audit: auditFn,
      });

      const openNaHerstelA = await leesMtgSlotStatus(toegangIdA);
      const openNaHerstelB = await leesMtgSlotStatus(toegangIdB);

      check(
        'Крок 2.1 (автовідновлення при перезапуску сервера): обидва зашифровані слоти mtg 2.3.0 автоматично піднялися з тими самими ключами й SNI-маршрутами, а старий запис із порожнім geheim_envelop="" безпечно пропущено без падіння',
        dichtNaStopA
          && dichtNaStopB
          && herstelBijStart.hersteld === 2
          && herstelBijStart.overgeslagenZonderEnvelop === 1
          && herstelBijStart.mislukt === 0
          && openNaHerstelA.actief === true
          && openNaHerstelA.sniHost === sniA
          && openNaHerstelB.actief === true
          && openNaHerstelB.sniHost === sniB
          && auditRegels.some((a) => a.actie === 'owner.ecosysteem.verbinden.toegang.hersteld'),
      );

      // Пропускаємо справжні TLS-байти через ЄДИНИЙ спільний порт SNI-маршрутизатора окремо на SNI Телефона А і SNI Телефона Б!
      await stuurEchtTlsVerkeerViaPoort(gedeeldePoort, sniA, 500);
      await new Promise((r) => setTimeout(r, 200));
      const promAlleenA = await leesMtgPrometheusMetriek(metriekPoortA);
      const promNogNulB = await leesMtgPrometheusMetriek(metriekPoortB);

      await stuurEchtTlsVerkeerViaPoort(gedeeldePoort, sniB, 500);
      await new Promise((r) => setTimeout(r, 200));
      const promNaVerkeerB = await leesMtgPrometheusMetriek(metriekPoortB);

      const ronde1 = await verzamelActieveMtgVerkeerRonde({ periodeSleutel: periode, audit: auditFn });
      // Повторний збір без нового трафіку має списати 0 байтів (захист від подвійного списання)!
      const ronde1Herhaald = await verzamelActieveMtgVerkeerRonde({ periodeSleutel: periode, audit: auditFn });

      const poolNaRonde1 = await sys.query(
        `SELECT verbruikt_bytes FROM app.connect_quota_pools WHERE user_id = $1 AND ruimte = 'prive' AND periode_sleutel = $2`,
        [eigId, periode],
      );
      const verbruiktNaRonde1 = Number(poolNaRonde1.rows[0]?.verbruikt_bytes ?? 0);

      check(
        'Крок 2.2 + 2.3 (SNI-маршрутизація + живий облік Prometheus у PostgreSQL 18.6): спільний порт спрямовує трафік строго за SNI кожного слота, verzamelActieveMtgVerkeerRonde записує реальні байти в БД, а повторний цикл без трафіку списує 0 байтів',
        promAlleenA.bereikbaar
          && promAlleenA.klantBytes > 0
          && promNogNulB.klantBytes === 0
          && promNaVerkeerB.klantBytes > 0
          && ronde1.geschrevenIntervallen === 2
          && ronde1.aangerekendeBytes === promAlleenA.klantBytes + promNaVerkeerB.klantBytes
          && verbruiktNaRonde1 === ronde1.aangerekendeBytes
          && ronde1Herhaald.geschrevenIntervallen === 0
          && ronde1Herhaald.aangerekendeBytes === 0,
      );

      // Стійкість до перезапуску процесу mtg / ротації ключа (коли лічильник Prometheus скидається в 0):
      const rotatieB = await roepConnectRoute('POST /api/owner/verbinden/toegang/roteren', gastGoedgekeurd, {
        toegangId: toegangIdB,
        hostNaam: sniB,
        periodeSleutel: periode,
        startSlot: true,
      });
      const nieuwGeheimB = String(rotatieB.data.eenmaligGeheim || '');
      const promNaRotatieB = await leesMtgPrometheusMetriek(metriekPoortB);
      await stuurEchtTlsVerkeerViaPoort(gedeeldePoort, sniB, 400);
      await new Promise((r) => setTimeout(r, 200));
      const rondeNaReset = await verzamelActieveMtgVerkeerRonde({ periodeSleutel: periode, audit: auditFn });
      const poolNaReset = await sys.query(
        `SELECT verbruikt_bytes FROM app.connect_quota_pools WHERE user_id = $1 AND ruimte = 'prive' AND periode_sleutel = $2`,
        [eigId, periode],
      );
      const verbruiktNaReset = Number(poolNaReset.rows[0]?.verbruikt_bytes ?? 0);

      check(
        'Крок 2.1 + 2.2 (ротація конверта + скидання лічильника mtg у 0): ротація оновлює geheim_envelop, лічильник нового процесу mtg починається з 0, а наступний інтервал монотонно додає нові байти без від’ємної дельти',
        rotatieB.status === 200
          && nieuwGeheimB !== geheimB
          && promNaRotatieB.klantBytes === 0
          && rondeNaReset.geschrevenIntervallen === 1
          && rondeNaReset.aangerekendeBytes > 0
          && verbruiktNaReset === verbruiktNaRonde1 + rondeNaReset.aangerekendeBytes,
      );

      // Незалежне відкликання Телефона А за спільним SNI-портом без переривання Телефона Б!
      const intrekA = await roepConnectRoute('POST /api/owner/verbinden/toegang/intrekken', eigUser, {
        toegangId: toegangIdA,
        reden: 'Перевірка незалежного відкликання',
      });
      const rijANaIntrek = await sys.query(
        `SELECT status, geheim_envelop FROM app.connect_toegangen WHERE id = $1::uuid`,
        [toegangIdA],
      );
      const promBVoorProef = (await leesMtgPrometheusMetriek(metriekPoortB)).klantBytes;
      await stuurEchtTlsVerkeerViaPoort(gedeeldePoort, sniA, 300);
      await stuurEchtTlsVerkeerViaPoort(gedeeldePoort, sniB, 300);
      await new Promise((r) => setTimeout(r, 200));
      const statusANaIntrek = await leesMtgSlotStatus(toegangIdA);
      const promBNaProef = await leesMtgPrometheusMetriek(metriekPoortB);

      check(
        'Крок 2.1 + 2.3 (незалежне відкликання за спільним портом): відкликання Телефона А очищує geheim_envelop="", зупиняє процес mtg Телефона А і закриває його SNI-маршрут, тоді як Телефон Б безперервно передає трафік через той самий спільний порт',
        intrekA.status === 200
          && String(rijANaIntrek.rows[0]?.status) === 'ingetrokken'
          && String(rijANaIntrek.rows[0]?.geheim_envelop) === ''
          && statusANaIntrek.actief === false
          && statusANaIntrek.tcpOpen === false
          && promBNaProef.bereikbaar === true
          && promBNaProef.klantBytes > promBVoorProef,
        JSON.stringify({
          intrekStatus: intrekA.status,
          rijA: rijANaIntrek.rows[0],
          statusA: [statusANaIntrek.actief, statusANaIntrek.tcpOpen],
          promB: [promBVoorProef, promBNaProef.bereikbaar, promBNaProef.klantBytes],
        }),
      );

      // Перевірка паузи вузла та автоматичного підняття при знятті паузи (hervat: true)
      const pauzeAan = await roepConnectRoute('POST /api/owner/verbinden/knooppunt/pauze', eigUser, {
        knooppuntId: 'thuis-knooppunt-01',
        reden: 'Перевірка зупинки під час паузи',
      });
      const statusBTijdensPauze = await leesMtgSlotStatus(toegangIdB);
      const herstelTijdensPauze = await herstelActieveConnectSlotenBijStart({
        familieEigenaarId: eigId,
        ruimte: 'prive',
        periodeSleutel: periode,
      });
      const pauzeHervat = await roepConnectRoute('POST /api/owner/verbinden/knooppunt/pauze', eigUser, {
        knooppuntId: 'thuis-knooppunt-01',
        hervat: true,
      });
      const statusBNaHervat = await leesMtgSlotStatus(toegangIdB);

      check(
        'Крок 2.1 + 2.2 (пауза та відновлення вузла): пауза негайно зупиняє активний процес mtg і блокує автопідняття при старті, а hervat:true автоматично відновлює слот із geheim_envelop',
        pauzeAan.status === 200
          && statusBTijdensPauze.tcpOpen === false
          && herstelTijdensPauze.hersteld === 0
          && herstelTijdensPauze.overgeslagenGepauzeerd >= 1
          && pauzeHervat.status === 200
          && Number(pauzeHervat.data.hersteldeSlotenAantal) === 1
          && statusBNaHervat.actief === true,
        JSON.stringify({
          pauzeAan: pauzeAan.status,
          tijdensPauze: statusBTijdensPauze.tcpOpen,
          herstelPauze: herstelTijdensPauze,
          pauzeHervat: [pauzeHervat.status, pauzeHervat.data.hersteldeSlotenAantal],
          naHervat: statusBNaHervat.actief,
        }),
      );

      // Примусове дотримання ліміту квоти (verbruikt_bytes >= limiet_bytes) через живий фоновий цикл startConnectVerkeerLoper!
      const poolVoorLimiet = await sys.query(
        `SELECT verbruikt_bytes FROM app.connect_quota_pools WHERE user_id = $1 AND ruimte = 'prive' AND periode_sleutel = $2`,
        [eigId, periode],
      );
      const strakkeLimiet = Number(poolVoorLimiet.rows[0]?.verbruikt_bytes ?? 0) + 2_500;
      await roepConnectRoute('POST /api/owner/verbinden/quota/instellen', eigUser, {
        periodeSleutel: periode,
        limietBytes: strakkeLimiet,
      });

      await stuurEchtTlsVerkeerViaPoort(gedeeldePoort, sniB, 1400);
      await stuurEchtTlsVerkeerViaPoort(gedeeldePoort, sniB, 1400);
      await new Promise((r) => setTimeout(r, 200));

      startConnectVerkeerLoper({ intervalMs: 1_000, audit: auditFn });
      const deadline = Date.now() + 4_500;
      while (Date.now() < deadline) {
        const st = await leesMtgSlotStatus(toegangIdB);
        if (!st.tcpOpen) break;
        await new Promise((r) => setTimeout(r, 250));
      }
      const loperGestopt = stopConnectVerkeerLoper();
      await wachtOpLopendeConnectVerkeerRonde();

      const statusBNaLimiet = await leesMtgSlotStatus(toegangIdB);
      const poolNaLimiet = await sys.query(
        `SELECT limiet_bytes, verbruikt_bytes FROM app.connect_quota_pools WHERE user_id = $1 AND ruimte = 'prive' AND periode_sleutel = $2`,
        [eigId, periode],
      );
      const eindLimiet = Number(poolNaLimiet.rows[0]?.limiet_bytes ?? 0);
      const eindVerbruikt = Number(poolNaLimiet.rows[0]?.verbruikt_bytes ?? 0);

      const nieuweSlotNaLimiet = await roepConnectRoute(
        'POST /api/owner/verbinden/toegang/uitgeven',
        gastGoedgekeurd,
        {
          apparaatNaam: 'Телефон після вичерпання квоти',
          periodeSleutel: periode,
          startSlot: true,
        },
      );
      const herstelNaLimiet = await herstelActieveConnectSlotenBijStart({
        familieEigenaarId: eigId,
        ruimte: 'prive',
        periodeSleutel: periode,
      });

      check(
        'Крок 2.2 (живий фоновий цикл і примусова межа квоти): фоновий таймер записує інтервали в PostgreSQL 18.6, при досягненні verbruikt_bytes === limiet_bytes автоматично зупиняє процес mtg, блокує нові слоти кодом 409 QUOTA_BEREIKT і коректно вимикається через stopConnectVerkeerLoper()',
        loperGestopt === true
          && eindLimiet === strakkeLimiet
          && eindVerbruikt === eindLimiet
          && statusBNaLimiet.actief === false
          && statusBNaLimiet.tcpOpen === false
          && nieuweSlotNaLimiet.status === 409
          && nieuweSlotNaLimiet.data.error === 'QUOTA_BEREIKT'
          && herstelNaLimiet.hersteld === 0
          && herstelNaLimiet.overgeslagenQuotaUitgeput >= 1
          && auditRegels.some((a) => a.actie === 'owner.ecosysteem.verbinden.quota.limiet_gestopt'),
        JSON.stringify({
          loperGestopt,
          eindLimiet,
          eindVerbruikt,
          statusB: [statusBNaLimiet.actief, statusBNaLimiet.tcpOpen],
          nieuweSlot: [nieuweSlotNaLimiet.status, nieuweSlotNaLimiet.data.error],
          herstelNaLimiet,
        }),
      );

      // Регресійні перевірки ревізії CONNECT-002:
      //  • збереження байтів Prometheus перед ротацією, відкликанням і зупинкою сервера без очікування 60-секундного таймера;
      //  • унікальність SNI між збереженими в БД слотами з startSlot:false + чесний код 409 MTG_SNI_HOST_BEZET при явному дублікаті;
      //  • виділення slot_poort під час ротації старого слота з slot_poort=NULL;
      //  • врахування gereserveerd_bytes при перевірці вичерпання квоти під час видачі слота.
      const verhoogdeLimiet = eindVerbruikt + 60_000;
      await roepConnectRoute('POST /api/owner/verbinden/quota/instellen', eigUser, {
        periodeSleutel: periode,
        limietBytes: verhoogdeLimiet,
      });

      const offlineSlot1 = await roepConnectRoute('POST /api/owner/verbinden/toegang/uitgeven', eigUser, {
        apparaatNaam: 'Відкладений слот 1',
        periodeSleutel: periode,
        startSlot: false,
        slotPoort: 19490,
        directActief: true,
      });
      const offlineSlot2 = await roepConnectRoute('POST /api/owner/verbinden/toegang/uitgeven', eigUser, {
        apparaatNaam: 'Відкладений слот 2',
        periodeSleutel: periode,
        startSlot: false,
        slotPoort: 19491,
        directActief: true,
      });
      const sniOffline1 = ontleedMtgFakeTlsSni(String(offlineSlot1.data.eenmaligGeheim || '')) || '';
      const sniOffline2 = ontleedMtgFakeTlsSni(String(offlineSlot2.data.eenmaligGeheim || '')) || '';

      const nulPoortSlot = await roepConnectRoute('POST /api/owner/verbinden/toegang/uitgeven', gastGoedgekeurd, {
        apparaatNaam: 'Старий слот без порту',
        periodeSleutel: periode,
        startSlot: false,
        directActief: true,
      });
      const nulPoortId = String((nulPoortSlot.data.toegang as { id?: string })?.id || '');
      const voorRotPoort = (nulPoortSlot.data.toegang as { slotPoort?: number | null })?.slotPoort ?? null;

      const herstelOfflinePaar = await herstelActieveConnectSlotenBijStart({
        familieEigenaarId: eigId,
        ruimte: 'prive',
        periodeSleutel: periode,
      });

      const dupSniPoging = await roepConnectRoute('POST /api/owner/verbinden/toegang/uitgeven', eigUser, {
        apparaatNaam: 'Дублікат SNI',
        hostNaam: sniOffline1,
        periodeSleutel: periode,
        startSlot: true,
        directActief: true,
      });

      const rotatieNulPoort = await roepConnectRoute('POST /api/owner/verbinden/toegang/roteren', gastGoedgekeurd, {
        toegangId: nulPoortId,
        periodeSleutel: periode,
        startSlot: true,
      });
      const naRotPoort = Number((rotatieNulPoort.data.toegang as { slotPoort?: number | null })?.slotPoort || 0);
      const naRotMetriekPoort = Number(
        (rotatieNulPoort.data.toegang as { metriekPoort?: number | null })?.metriekPoort || 0,
      );
      const naRotSni = ontleedMtgFakeTlsSni(String(rotatieNulPoort.data.eenmaligGeheim || '')) || '';

      // Надсилаємо байти й ОДРАЗУ викликаємо ротацію БЕЗ попереднього виклику verzamelActieveMtgVerkeerRonde():
      const poolVoorDirecteRot = Number(
        (
          await sys.query(
            `SELECT verbruikt_bytes FROM app.connect_quota_pools WHERE user_id = $1 AND ruimte = 'prive' AND periode_sleutel = $2`,
            [eigId, periode],
          )
        ).rows[0]?.verbruikt_bytes ?? 0,
      );
      await stuurEchtTlsVerkeerViaPoort(gedeeldePoort, naRotSni, 700);
      await new Promise((r) => setTimeout(r, 200));
      const promVoorDirecteRot = (await leesMtgPrometheusMetriek(naRotMetriekPoort)).klantBytes;
      const tweedeRotatie = await roepConnectRoute('POST /api/owner/verbinden/toegang/roteren', gastGoedgekeurd, {
        toegangId: nulPoortId,
        periodeSleutel: periode,
        startSlot: true,
      });
      const poolNaDirecteRot = Number(
        (
          await sys.query(
            `SELECT verbruikt_bytes FROM app.connect_quota_pools WHERE user_id = $1 AND ruimte = 'prive' AND periode_sleutel = $2`,
            [eigId, periode],
          )
        ).rows[0]?.verbruikt_bytes ?? 0,
      );

      // Надсилаємо ще байти й перевіряємо фінальне скидання перед зупинкою сервера (spoelAlleActieveConnectVerkeerBijStop):
      const tweedeRotSni = ontleedMtgFakeTlsSni(String(tweedeRotatie.data.eenmaligGeheim || '')) || '';
      await stuurEchtTlsVerkeerViaPoort(gedeeldePoort, tweedeRotSni, 500);
      await new Promise((r) => setTimeout(r, 200));
      const promVoorServerStop = (await leesMtgPrometheusMetriek(naRotMetriekPoort)).klantBytes;
      const spoelBijStop = await spoelAlleActieveConnectVerkeerBijStop(auditFn);
      const poolNaServerStopSpoel = Number(
        (
          await sys.query(
            `SELECT verbruikt_bytes FROM app.connect_quota_pools WHERE user_id = $1 AND ruimte = 'prive' AND periode_sleutel = $2`,
            [eigId, periode],
          )
        ).rows[0]?.verbruikt_bytes ?? 0,
      );

      // Бронюємо весь залишок квоти через /quota/reserveren (beschikbaarBytes === 0) і перевіряємо, що новий слот отримує 409 QUOTA_BEREIKT:
      const restantVoorReservering = verhoogdeLimiet - poolNaServerStopSpoel;
      const resVol = await roepConnectRoute('POST /api/owner/verbinden/quota/reserveren', eigUser, {
        periodeSleutel: periode,
        idempotencySleutel: `vol-res-${sfx}`,
        bytes: restantVoorReservering,
      });
      const uitgifteBijVolGereserveerd = await roepConnectRoute(
        'POST /api/owner/verbinden/toegang/uitgeven',
        gastGoedgekeurd,
        {
          apparaatNaam: 'Слот при зарезервованій стелі',
          periodeSleutel: periode,
          startSlot: true,
        },
      );

      check(
        'Регресія CONNECT-002 (збереження байтів при ротації й зупинці, глобальна унікальність SNI у БД, виділення порту при ротації та квота з бронюванням): 0 втрачених байтів до 60с циклу, 409 MTG_SNI_HOST_BEZET на дублікат SNI, автопризначення порту для старого слота й 409 QUOTA_BEREIKT при 0 доступних байтів',
        sniOffline1.length > 3
          && sniOffline2.length > 3
          && sniOffline1 !== sniOffline2
          && herstelOfflinePaar.hersteld >= 2
          && herstelOfflinePaar.mislukt === 0
          && dupSniPoging.status === 409
          && dupSniPoging.data.error === 'MTG_SNI_HOST_BEZET'
          && voorRotPoort === null
          && rotatieNulPoort.status === 200
          && naRotPoort >= MTG_SLOT_POORT_MIN
          && Boolean((rotatieNulPoort.data.slot as { actief?: boolean })?.actief) === true
          && promVoorDirecteRot > 0
          && tweedeRotatie.status === 200
          && poolNaDirecteRot === poolVoorDirecteRot + promVoorDirecteRot
          && promVoorServerStop > 0
          && spoelBijStop.aangerekendeBytes === promVoorServerStop
          && poolNaServerStopSpoel === poolNaDirecteRot + promVoorServerStop
          && resVol.status === 200
          && uitgifteBijVolGereserveerd.status === 409
          && uitgifteBijVolGereserveerd.data.error === 'QUOTA_BEREIKT',
        JSON.stringify({
          sniOffline: [sniOffline1, sniOffline2],
          herstelOfflinePaar,
          dupSni: [dupSniPoging.status, dupSniPoging.data.error],
          nulPoort: [voorRotPoort, naRotPoort],
          rotSpoel: [poolVoorDirecteRot, promVoorDirecteRot, poolNaDirecteRot],
          stopSpoel: [promVoorServerStop, spoelBijStop.aangerekendeBytes, poolNaServerStopSpoel],
          volRes: [resVol.status, uitgifteBijVolGereserveerd.status, uitgifteBijVolGereserveerd.data.error],
        }),
      );
    } finally {
      stopConnectVerkeerLoper();
      await stopMtgSniRouter().catch(() => undefined);
      await stopAlleMtgSloten().catch(() => undefined);
      resetConnectVerkeerTellerGeheugen();
      if (echoProces) {
        try {
          echoProces.kill();
        } catch {
          // Уже завершено.
        }
      }

      if (origWslDistro === undefined) delete process.env.MR_CONNECT_WSL_DISTRO;
      else process.env.MR_CONNECT_WSL_DISTRO = origWslDistro;
      if (origMtgPad === undefined) delete process.env.MR_CONNECT_MTG_PAD;
      else process.env.MR_CONNECT_MTG_PAD = origMtgPad;
      if (origMtgMap === undefined) delete process.env.MR_CONNECT_MTG_MAP;
      else process.env.MR_CONNECT_MTG_MAP = origMtgMap;
      if (origSlotSleutel === undefined) delete process.env.CONNECT_SLOT_SLEUTEL_V1;
      else process.env.CONNECT_SLOT_SLEUTEL_V1 = origSlotSleutel;
      if (origDfHost === undefined) delete process.env.MR_CONNECT_DOMAIN_FRONTING_HOST;
      else process.env.MR_CONNECT_DOMAIN_FRONTING_HOST = origDfHost;
      if (origDfPoort === undefined) delete process.env.MR_CONNECT_DOMAIN_FRONTING_POORT;
      else process.env.MR_CONNECT_DOMAIN_FRONTING_POORT = origDfPoort;

      // Очищення тестових рядків у PostgreSQL 18.6
      await sys
        .query(`DELETE FROM app.connect_quota_pools WHERE user_id = ANY($1::text[])`, [aangemaakteGebruikers])
        .catch(() => undefined);
      await sys
        .query(`DELETE FROM app.connect_knooppunt_pauzes WHERE familie_eigenaar_id = ANY($1::text[])`, [
          aangemaakteGebruikers,
        ])
        .catch(() => undefined);
      await sys
        .query(`DELETE FROM app.connect_toegangen WHERE familie_eigenaar_id = ANY($1::text[])`, [
          aangemaakteGebruikers,
        ])
        .catch(() => undefined);
      await sys
        .query(`DELETE FROM app.connect_familie_leden WHERE familie_eigenaar_id = ANY($1::text[])`, [
          aangemaakteGebruikers,
        ])
        .catch(() => undefined);
      if (sessieId) {
        await sys
          .query(`DELETE FROM app.records WHERE tbl = 'owner_service_sessions_v1' AND id = $1`, [sessieId])
          .catch(() => undefined);
      }
      await sys
        .query(`DELETE FROM app.records WHERE tbl = 'users' AND id = ANY($1::text[])`, [aangemaakteGebruikers])
        .catch(() => undefined);
      if (vlagBestond && vlagVorigeRij) {
        const vorigeGebruikers = Array.isArray(vlagVorigeRij.gebruikers)
          ? vlagVorigeRij.gebruikers.map(String)
          : [];
        await sys
          .query(
            `UPDATE app.feature_flags
                SET aan = $1, standaard = $2, percentage = $3, gebruikers = $4::text[]
              WHERE sleutel = 'connect-familie-v1'`,
            [
              Boolean(vlagVorigeRij.aan),
              Boolean(vlagVorigeRij.standaard),
              Number(vlagVorigeRij.percentage || 0),
              vorigeGebruikers,
            ],
          )
          .catch(() => undefined);
      } else {
        await sys
          .query(
            `UPDATE app.feature_flags
                SET aan = false, standaard = false, percentage = 0, gebruikers = '{}'::text[]
              WHERE sleutel = 'connect-familie-v1'`,
          )
          .catch(() => undefined);
      }
      vlagGeheugenLeeg();
      await closePool().catch(() => undefined);
    }
  }

  return einde();
}
