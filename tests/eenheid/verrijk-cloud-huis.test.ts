// VERRIJK-001 (Хвиля 3, трек 3B): міграція 0364, живе дерево й фонові перенесення WebDAV/S3,
// паритет каталогу інтеграцій, міст MQTT/Zigbee2MQTT та виконавець некритичних правил «Дому».
// VERRIJK-001 (Track 3B): migratie 0364, WebDAV/S3-boom & overdrachten, cataloguspariteit,
// MQTT/Zigbee2MQTT-brug en strikte weigering van KRITIEKE_SOORTEN in huis-regels-uitvoerder.

import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import {
  webdavBoomLijst,
  webdavLeesBestand,
  webdavLijst,
  webdavSchrijfBestand,
  webdavVerwijderBestand,
  type BinaireHaal,
} from '../../backend/verbinding-adapters/webdav';
import {
  s3BoomLijst,
  s3LeesObject,
  s3Onderteken,
  s3SchrijfObject,
  s3VerwijderObject,
} from '../../backend/verbinding-adapters/s3';
import {
  adapterBoomVoorLade,
  cloudVnextBestandenRoutes,
} from '../../backend/cloud-vnext-bestanden';
import {
  cloudVnextTakenProef,
  cloudVnextTakenRoutes,
} from '../../backend/cloud-vnext-taken';
import {
  ontleedMqttTopicEnPayload,
  verwerkMqttBericht,
  verwerkZigbee2MqttApparaten,
  type MqttDbUitvoerder,
} from '../../backend/huis-mqtt-brug';
import {
  AUDIT_AUTOMATISERING_GEWEIGERD_KRITIEK,
  AUDIT_AUTOMATISERING_UITGEVOERD,
  KRITIEK_GEWEIGERD_CODE,
  evalueerEnVoerRegelUit,
  huisRegelsCron,
  type RegelApparaatInfo,
  type RegelSceneStap,
} from '../../backend/huis-regels-uitvoerder';
import { INTEGRATIES, integratie } from '../../shared/integraties-catalogus';
import { registerVan } from '../../shared/integraties-register';
import { KRITIEKE_SOORTEN, schoneRegel } from '../../shared/huis-model';
import { OVERDRACHT_GRENZEN } from '../../shared/cloud-overdracht-model';
import type { Lade } from '../../shared/ruimte-scheiding';
import { checker } from './hulp/nep-google';

export async function main(): Promise<number> {
  const { check, einde } = checker('verrijk-cloud-huis');
  const lade: Lade = { userId: 'gebruiker-verrijk-1', ruimte: 'prive' };

  // ================================================================ 1. Migratie 0364
  const sql0364 = readFileSync('migrations/0364_verrijk_vlaggen.sql', 'utf8');
  const verwachteVlaggen = [
    'crm-ecosysteem-dossier-v1',
    'cloud-adapters-boom-v1',
    'huis-levende-regels-v1',
    'github-afstemming-stroom-v1',
  ];
  check(
    'migratie 0364 bevat alle 4 Wave-3-vlaggen standaard uit en ON CONFLICT DO NOTHING',
    verwachteVlaggen.every((v) => sql0364.includes(`'${v}'`))
      && /false,\s*false/i.test(sql0364)
      && /ON CONFLICT \(sleutel\) DO NOTHING/i.test(sql0364),
  );
  check(
    'migratie 0364 maakt app.huis_mqtt_koppelingen met FORCE RLS en app.huis_is_lid(woning_id)',
    sql0364.includes('CREATE TABLE IF NOT EXISTS app.huis_mqtt_koppelingen')
      && sql0364.includes("CHECK (protocol IN ('mqtt', 'zigbee2mqtt'))")
      && sql0364.includes('UNIQUE (woning_id, protocol, topic, eigenschap)')
      && sql0364.includes('REVOKE ALL ON TABLE app.huis_mqtt_koppelingen FROM PUBLIC')
      && sql0364.includes('ENABLE ROW LEVEL SECURITY')
      && sql0364.includes('FORCE ROW LEVEL SECURITY')
      && sql0364.includes("current_user::text <> 'mijnruimte_app' OR app.huis_is_lid(woning_id)"),
  );

  // ================================================================ 2. WebDAV & S3 adapters (SSRF, bounds, boom, lezen, schrijven)
  const ssrfHttp = await webdavBoomLijst(null, 'http://wolk.example.com/dav/', 'u', 'w');
  const ssrfPrive = await webdavBoomLijst(null, 'https://127.0.0.1/dav/', 'u', 'w');
  const travPad = await webdavLeesBestand(null, 'https://wolk.example.com/dav/', 'u', 'w', '../geheim.txt');
  check(
    'WebDAV weigert http://, privé-IP (SSRF) en padtraversal',
    !ssrfHttp.ok && ssrfHttp.fout === 'WEBDAV_ADRES_ONGELDIG'
      && !ssrfPrive.ok && ssrfPrive.fout === 'WEBDAV_ADRES_ONGELDIG'
      && !travPad.ok && travPad.fout === 'WEBDAV_PAD_ONGELDIG',
  );

  const webdavStore = new Map<string, { buf: Buffer; ct: string }>();
  const nepWebdavHaal: BinaireHaal = async (url, init) => {
    const u = new URL(url);
    if (init.method === 'PROPFIND') {
      if (u.pathname.endsWith('/docs/')) {
        return new Response(
          `<?xml version="1.0"?><d:multistatus xmlns:d="DAV:">
            <d:response><d:href>/dav/docs/</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop></d:propstat></d:response>
            <d:response><d:href>/dav/docs/rapport.pdf</d:href><d:propstat><d:prop><d:resourcetype/><d:getcontentlength>1024</d:getcontentlength><d:getlastmodified>Mon, 01 Dec 2026 10:00:00 GMT</d:getlastmodified></d:prop></d:propstat></d:response>
          </d:multistatus>`,
          { status: 207 },
        );
      }
      return new Response(
        `<?xml version="1.0"?><d:multistatus xmlns:d="DAV:">
          <d:response><d:href>/dav/</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop></d:propstat></d:response>
          <d:response><d:href>/dav/docs/</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop></d:propstat></d:response>
          <d:response><d:href>/dav/notitie.txt</d:href><d:propstat><d:prop><d:resourcetype/><d:getcontentlength>12</d:getcontentlength></d:prop></d:propstat></d:response>
        </d:multistatus>`,
        { status: 207 },
      );
    }
    if (init.method === 'PUT') {
      const b = Buffer.isBuffer(init.body) ? init.body : Buffer.from(init.body || '');
      webdavStore.set(u.pathname, { buf: b, ct: init.headers?.['Content-Type'] || 'application/octet-stream' });
      return new Response(null, { status: 201, headers: { etag: '"nc-etag-1"' } });
    }
    if (init.method === 'GET') {
      const gevonden = webdavStore.get(u.pathname);
      if (!gevonden) return new Response('not found', { status: 404 });
      return new Response(new Uint8Array(gevonden.buf), {
        status: 200,
        headers: { 'content-type': gevonden.ct, 'content-length': String(gevonden.buf.length) },
      });
    }
    if (init.method === 'DELETE') {
      const bestond = webdavStore.delete(u.pathname);
      return new Response(null, { status: bestond ? 204 : 404 });
    }
    return new Response('method not allowed', { status: 405 });
  };

  const xxeHaal: BinaireHaal = async () =>
    new Response('<?xml version="1.0"?><!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><d:multistatus/>', { status: 207 });
  const xxeRes = await webdavBoomLijst(xxeHaal, 'https://wolk.example.com/dav/', 'u', 'w');
  check('WebDAV weigert XXE DOCTYPE/ENTITY', !xxeRes.ok && xxeRes.fout === 'WEBDAV_ANTWOORD_ONGELDIG');

  const boomDiep = await webdavBoomLijst(nepWebdavHaal, 'https://wolk.example.com/dav/', 'alice', 'geheim', { diepte: 2, maxItems: 50 });
  check(
    'WebDAV boom diepte 2 geeft map + genest bestand terug',
    boomDiep.ok
      && boomDiep.waarde.items.some((i) => i.pad === 'docs/' && i.map)
      && boomDiep.waarde.items.some((i) => i.pad === 'docs/rapport.pdf' && !i.map && i.grootte === 1024),
  );

  const schrijfNc = await webdavSchrijfBestand(nepWebdavHaal, 'https://wolk.example.com/dav/', 'alice', 'geheim', 'inbox/hallo.txt', Buffer.from('Hallo WebDAV'), { contentType: 'text/plain' });
  const leesNc = await webdavLeesBestand(nepWebdavHaal, 'https://wolk.example.com/dav/', 'alice', 'geheim', 'inbox/hallo.txt');
  const teGrootNc = await webdavSchrijfBestand(nepWebdavHaal, 'https://wolk.example.com/dav/', 'alice', 'geheim', 'inbox/groot.bin', Buffer.alloc(1024), { maxBytes: 512 });
  check(
    'WebDAV schrijven/lezen en groottegrens werken',
    schrijfNc.ok && schrijfNc.waarde.bytes === 12
      && leesNc.ok && leesNc.waarde.buffer.toString('utf8') === 'Hallo WebDAV'
      && !teGrootNc.ok && teGrootNc.fout === 'WEBDAV_BESTAND_TE_GROOT',
  );

  // S3 SigV4 PUT + ListObjectsV2 boom + lees/schrijf
  const s3Store = new Map<string, { buf: Buffer; ct: string }>();
  const s3Sleutel = { toegangsId: 'TESTKEY', geheim: 'TESTSECRET1234567890', regio: 'eu-west-1' };
  const putHeaders = s3Onderteken(new URL('https://s3.example.com/mijn-emmer/test.txt'), s3Sleutel, new Date('2026-12-07T00:00:00Z'), 's3', {
    methode: 'PUT',
    payloadHash: createHash('sha256').update('abc').digest('hex'),
    contentType: 'text/plain',
  });
  check(
    's3Onderteken ondersteunt PUT met payload-SHA256 en signed content-type',
    putHeaders['x-amz-content-sha256'] === createHash('sha256').update('abc').digest('hex')
      && putHeaders.Authorization.includes('SignedHeaders=content-type;host;x-amz-content-sha256;x-amz-date'),
  );

  const nepS3Haal: BinaireHaal = async (url, init) => {
    const u = new URL(url);
    if (init.method === 'GET' && u.searchParams.get('list-type') === '2') {
      return new Response(
        `<?xml version="1.0"?><ListBucketResult>
          <IsTruncated>true</IsTruncated>
          <NextContinuationToken>tok-2</NextContinuationToken>
          <CommonPrefixes><Prefix>backups/</Prefix></CommonPrefixes>
          <Contents><Key>foto.jpg</Key><Size>2048</Size><LastModified>2026-12-06T20:00:00Z</LastModified></Contents>
        </ListBucketResult>`,
        { status: 200 },
      );
    }
    if (init.method === 'PUT') {
      const b = Buffer.isBuffer(init.body) ? init.body : Buffer.from(init.body || '');
      s3Store.set(u.pathname, { buf: b, ct: init.headers?.['Content-Type'] || 'application/octet-stream' });
      return new Response(null, { status: 200, headers: { etag: '"s3-etag-1"' } });
    }
    if (init.method === 'GET') {
      const hit = s3Store.get(u.pathname);
      if (!hit) return new Response('', { status: 404 });
      return new Response(new Uint8Array(hit.buf), {
        status: 200,
        headers: { 'content-type': hit.ct, 'content-length': String(hit.buf.length), etag: '"s3-etag-1"' },
      });
    }
    if (init.method === 'DELETE') {
      const bestond = s3Store.delete(u.pathname);
      return new Response(null, { status: bestond ? 204 : 404 });
    }
    return new Response('', { status: 405 });
  };

  const s3Boom = await s3BoomLijst(nepS3Haal, 'https://s3.example.com', 'mijn-emmer', s3Sleutel);
  const s3Schrijf = await s3SchrijfObject(nepS3Haal, 'https://s3.example.com', 'mijn-emmer', s3Sleutel, 'backups/plan.txt', Buffer.from('S3 inhoud'), { contentType: 'text/plain' });
  const s3Lees = await s3LeesObject(nepS3Haal, 'https://s3.example.com', 'mijn-emmer', s3Sleutel, 'backups/plan.txt');
  const s3TeGroot = await s3LeesObject(nepS3Haal, 'https://s3.example.com', 'mijn-emmer', s3Sleutel, 'backups/plan.txt', { maxBytes: 4 });
  check(
    'S3 boom, schrijven, lezen en groottebeperking werken',
    s3Boom.ok && s3Boom.waarde.mappen[0] === 'backups/' && s3Boom.waarde.objecten[0].sleutel === 'foto.jpg' && s3Boom.waarde.volgendeToken === 'tok-2'
      && s3Schrijf.ok && s3Schrijf.waarde.sleutel === 'backups/plan.txt'
      && s3Lees.ok && s3Lees.waarde.buffer.toString('utf8') === 'S3 inhoud'
      && !s3TeGroot.ok && s3TeGroot.fout === 'S3_BESTAND_TE_GROOT',
  );

  // Sanitization van `..` traversal in webdavLijst & s3BoomLijst server-antwoorden + SSRF-safe DELETE
  const travWebdavHaal: BinaireHaal = async () =>
    new Response(
      `<?xml version="1.0"?><d:multistatus xmlns:d="DAV:">
        <d:response><d:href>/dav/</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop></d:propstat></d:response>
        <d:response><d:href>/dav/../../etc/passwd</d:href><d:propstat><d:prop><d:resourcetype/><d:getcontentlength>10</d:getcontentlength></d:prop></d:propstat></d:response>
        <d:response><d:href>/dav/veilig.txt</d:href><d:propstat><d:prop><d:resourcetype/><d:getcontentlength>5</d:getcontentlength></d:prop></d:propstat></d:response>
      </d:multistatus>`,
      { status: 207 },
    );
  const wlRes = await webdavLijst(travWebdavHaal as never, 'https://wolk.example.com/dav/', 'alice', 'geheim');
  const travS3Haal: BinaireHaal = async () =>
    new Response(
      `<?xml version="1.0"?><ListBucketResult>
        <CommonPrefixes><Prefix>../geheim/</Prefix></CommonPrefixes>
        <CommonPrefixes><Prefix>ok/</Prefix></CommonPrefixes>
        <Contents><Key>../../etc/shadow</Key><Size>10</Size></Contents>
        <Contents><Key>ok/bestand.txt</Key><Size>12</Size></Contents>
      </ListBucketResult>`,
      { status: 200 },
    );
  const s3TravRes = await s3BoomLijst(travS3Haal, 'https://s3.example.com', 'mijn-emmer', s3Sleutel);
  const delWebdavSsrf = await webdavVerwijderBestand(null, 'https://127.0.0.1/dav/', 'u', 'w', 'a.txt');
  const delS3Ssrf = await s3VerwijderObject(null, 'https://169.254.169.254', 'mijn-emmer', s3Sleutel, 'a.txt');
  check(
    'webdavLijst & s3BoomLijst filteren ..-segmenten en DELETE weigert SSRF',
    wlRes.ok && wlRes.waarde.items.length === 1 && wlRes.waarde.items[0].pad === '/dav/veilig.txt'
      && s3TravRes.ok && s3TravRes.waarde.mappen.length === 1 && s3TravRes.waarde.mappen[0] === 'ok/'
      && s3TravRes.waarde.objecten.length === 1 && s3TravRes.waarde.objecten[0].sleutel === 'ok/bestand.txt'
      && !delWebdavSsrf.ok && delWebdavSsrf.fout === 'WEBDAV_ADRES_ONGELDIG'
      && !delS3Ssrf.ok && delS3Ssrf.fout === 'S3_ADRES_ONGELDIG',
  );

  // ================================================================ 3. cloud-vnext-bestanden: adapterBoomVoorLade & vlagpoort
  const boomUi = await adapterBoomVoorLade(
    lade,
    { aanbieder: 'nextcloud', diepte: 2 },
    {
      haal: nepWebdavHaal,
      leesKoppeling: async () => ({
        aanbieder: 'nextcloud',
        koppelingId: 'nc-1',
        naam: 'Mijn Nextcloud',
        adres: 'https://wolk.example.com/dav/',
        gebruiker: 'alice',
        wachtwoord: 'geheim',
      }),
    },
  );
  check(
    'adapterBoomVoorLade geeft genormaliseerde boom zonder geheimen terug',
    boomUi.aanbieder === 'nextcloud'
      && boomUi.bronNaam === 'Mijn Nextcloud'
      && boomUi.ingangen.some((i) => i.naam === 'rapport.pdf' && !i.map)
      && !JSON.stringify(boomUi).includes('geheim'),
  );

  const bestandenRoutesUit = cloudVnextBestandenRoutes(
    async () => ({ user: { id: lade.userId, role: 'owner', status: 'approved' }, service: 'cloud' }),
    { vlagAan: async () => true, adaptersVlagAan: async () => false },
  );
  const boomPoortUit = await (bestandenRoutesUit['POST /api/owner/cloud/vnext/adapter-boom'][0] as unknown as (c: unknown) => Promise<{ statusCode: number; body: string }>)({
    event: {},
    body: { aanbieder: 'nextcloud' },
  });
  check('route /adapter-boom weigert met 404 CLOUD_ADAPTERS_UIT als vlag uit staat', boomPoortUit.statusCode === 404 && JSON.parse(boomPoortUit.body).error === 'CLOUD_ADAPTERS_UIT');

  // ================================================================ 4. cloud-vnext-taken: overdrachten eigen <-> nextcloud <-> s3 + mr:// + audit
  const gemaakteLinks: unknown[] = [];
  const auditLogs: Array<Record<string, unknown>> = [];
  const taakUpdates: Array<Record<string, unknown>> = [];
  const eigenBestanden = new Map<string, { naam: string; mime: string; buf: Buffer; verwijderd?: boolean }>([
    ['eigen-1', { naam: 'contract.txt', mime: 'text/plain', buf: Buffer.from('Contract inhoud Wave 3') }],
  ]);

  cloudVnextTakenProef.zetKlok(false);
  cloudVnextTakenProef.zetAdapterConfigLezer(async (_l, aanbieder) =>
    aanbieder === 'nextcloud'
      ? { aanbieder: 'nextcloud', koppelingId: 'nc-1', naam: 'Nextcloud', adres: 'https://wolk.example.com/dav/', gebruiker: 'alice', wachtwoord: 'geheim' }
      : { aanbieder: 's3', koppelingId: 's3-1', naam: 'S3', eindpunt: 'https://s3.example.com', emmer: 'mijn-emmer', regio: 'eu-west-1', toegangsId: 'TESTKEY', geheim: 'TESTSECRET1234567890' },
  );
  cloudVnextTakenProef.zetAdapterHaal(async (url, init) => {
    const u = new URL(url);
    if (u.hostname === 'wolk.example.com') return nepWebdavHaal(url, init);
    return nepS3Haal(url, init);
  });
  cloudVnextTakenProef.zetAdapterKoppelingSchrijver(async (_l, p) => { gemaakteLinks.push(p); return p; });
  cloudVnextTakenProef.zetAdapterAuditSchrijver(async (e) => { auditLogs.push(e as unknown as Record<string, unknown>); return 'audit-1'; });

  try {
    const directDeps = {
      leesEigen: async (_l: Lade, id: string) => {
        const x = eigenBestanden.get(id);
        return x && !x.verwijderd ? { naam: x.naam, mime: x.mime, bytes: x.buf.length, buf: x.buf } : null;
      },
      schrijfEigen: async (_l: Lade, _mapId: string | null, naam: string, mime: string, buf: Buffer) => {
        const nieuwId = `eigen-${eigenBestanden.size + 1}`;
        eigenBestanden.set(nieuwId, { naam, mime, buf });
        return { id: nieuwId, naam };
      },
      verwijderEigen: async (_l: Lade, id: string) => {
        const x = eigenBestanden.get(id);
        if (x) x.verwijderd = true;
      },
      taakBijwerken: async (t: Record<string, unknown>, delta: Record<string, unknown>) => {
        const merged = { ...t, ...delta };
        taakUpdates.push(merged);
        return merged as never;
      },
      isGeannuleerd: async () => false,
    };

    // 4a. eigen -> nextcloud
    await cloudVnextTakenProef.voerInLadeDirect(
      {
        id: 'taak-1',
        ownerUserId: lade.userId,
        ruimte: 'prive',
        soort: 'kopie',
        bron: { dienst: 'eigen', id: 'eigen-1' },
        doel: { dienst: 'nextcloud', koppelingId: 'nc-1', mapPad: 'archief' },
      },
      lade,
      directDeps,
    );
    // 4b. nextcloud -> s3
    await cloudVnextTakenProef.voerInLadeDirect(
      {
        id: 'taak-2',
        ownerUserId: lade.userId,
        ruimte: 'prive',
        soort: 'kopie',
        bron: { dienst: 'nextcloud', koppelingId: 'nc-1', pad: 'archief/contract.txt' },
        doel: { dienst: 's3', koppelingId: 's3-1', mapPad: 'kluis' },
      },
      lade,
      directDeps,
    );
    // 4c. s3 -> eigen
    await cloudVnextTakenProef.voerInLadeDirect(
      {
        id: 'taak-3',
        ownerUserId: lade.userId,
        ruimte: 'prive',
        soort: 'kopie',
        bron: { dienst: 's3', koppelingId: 's3-1', sleutel: 'kluis/contract.txt' },
        doel: { dienst: 'eigen', mapId: null },
      },
      lade,
      directDeps,
    );

    const terugInEigen = eigenBestanden.get('eigen-2');
    check(
      'overdrachtsketen eigen -> nextcloud -> s3 -> eigen behoudt bytes exact',
      terugInEigen?.buf.toString('utf8') === 'Contract inhoud Wave 3'
        && webdavStore.has('/dav/archief/contract.txt')
        && s3Store.has('/mijn-emmer/kluis/contract.txt'),
    );
    check(
      'overdrachten registreren mr://-koppelingen (gemaakt_uit) en audit owner.cloud.adapter.overdracht',
      gemaakteLinks.length === 3
        && (gemaakteLinks[0] as { relatie: string }).relatie === 'gemaakt_uit'
        && auditLogs.length === 3
        && auditLogs.every((a) => a.actie === 'owner.cloud.adapter.overdracht'),
    );
    check(
      'OVERDRACHT_GRENZEN bevat eerlijke limieten voor nextcloud en s3',
      OVERDRACHT_GRENZEN.nextcloud?.uploadMaxBytes === 32 * 1024 * 1024
        && OVERDRACHT_GRENZEN.s3?.downloadMaxBytes === 32 * 1024 * 1024,
    );

    // 4d. verplaats van nextcloud -> s3 verwijdert bron pas NA geslaagde schrijf
    await cloudVnextTakenProef.voerInLadeDirect(
      {
        id: 'taak-verplaats-nc-s3',
        ownerUserId: lade.userId,
        ruimte: 'prive',
        soort: 'verplaats',
        bron: { dienst: 'nextcloud', koppelingId: 'nc-1', pad: 'archief/contract.txt' },
        doel: { dienst: 's3', koppelingId: 's3-1', mapPad: 'verplaatst' },
      },
      lade,
      directDeps,
    );
    check(
      'verplaats nextcloud -> s3 schrijft doel en verwijdert externe bron pas na succes',
      s3Store.get('/mijn-emmer/verplaatst/contract.txt')?.buf.toString('utf8') === 'Contract inhoud Wave 3'
        && !webdavStore.has('/dav/archief/contract.txt'),
    );

    const takenRoutesUit = cloudVnextTakenRoutes(
      async () => ({ user: { id: lade.userId, role: 'owner', status: 'approved' }, service: 'cloud' }),
      { vlagAan: async () => true, adaptersVlagAan: async () => false },
    );
    const takenPoortUit = await (takenRoutesUit['POST /api/owner/cloud/vnext/taken'][0] as unknown as (c: unknown) => Promise<{ statusCode: number; body: string }>)({
      event: {},
      body: {
        actie: 'nieuw',
        soort: 'kopie',
        bron: { dienst: 'nextcloud', pad: 'a.txt' },
        doel: { dienst: 'eigen' },
      },
    });
    check('taken-route weigert nextcloud/s3 met 404 CLOUD_ADAPTERS_UIT als vlag uit staat', takenPoortUit.statusCode === 404 && JSON.parse(takenPoortUit.body).error === 'CLOUD_ADAPTERS_UIT');
  } finally {
    cloudVnextTakenProef.zetAdapterConfigLezer(null);
    cloudVnextTakenProef.zetAdapterHaal(null);
    cloudVnextTakenProef.zetAdapterAuditSchrijver(null);
    cloudVnextTakenProef.zetAdapterKoppelingSchrijver(null);
  }

  // ================================================================ 5. integraties-catalogus & register pariteit
  check(
    'integraties-catalogus & register stemmen overeen voor nextcloud, s3, mqtt, zigbee2mqtt',
    (['nextcloud', 's3', 'mqtt', 'zigbee2mqtt'] as const).every((id) => {
      const cat = integratie(id);
      const reg = registerVan(id);
      return Boolean(cat && reg && cat.status === 'klaar' && reg.uitvoering === 'werkend' && cat.doel?.soort === 'pagina');
    }) && INTEGRATIES.length === 169,
  );

  // ================================================================ 6. Huis MQTT & Zigbee2MQTT brug
  const woningId = randomUUID();
  const nepApparaten = new Map<string, { id: string; bron_id: string; naam: string; soort: string; kritiek: boolean; mogelijkheden: unknown }>();
  const nepKoppelingen = new Map<string, { id: string; woning_id: string; protocol: string; topic: string; apparaat_id: string; eigenschap: string; eenheid: string; metadata: Record<string, unknown>; actief: boolean }>();
  const nepToestanden: Array<{ apparaat_id: string; kenmerk: string; waarde: unknown; eenheid: string; kwaliteit: string }> = [];

  const nepMqttQ: MqttDbUitvoerder = async (sql, params = []) => {
    if (sql.includes('SELECT id::text AS id FROM app.huis_apparaten')) {
      const bronId = String(params[1]);
      for (const a of nepApparaten.values()) {
        if (a.bron_id === bronId) return { rows: [{ id: a.id }] };
      }
      return { rows: [] };
    }
    if (sql.includes('INSERT INTO app.huis_apparaten')) {
      const id = randomUUID();
      nepApparaten.set(id, {
        id,
        bron_id: String(params[1]),
        naam: String(params[2]),
        soort: String(params[3]),
        mogelijkheden: JSON.parse(String(params[6])),
        kritiek: Boolean(params[7]),
      });
      return { rows: [{ id }] };
    }
    if (sql.includes('UPDATE app.huis_apparaten')) {
      return { rows: [], rowCount: 1 };
    }
    if (sql.includes('INSERT INTO app.huis_mqtt_koppelingen')) {
      const key = `${params[0]}|${params[1]}|${params[2]}|${params[4]}`;
      const existing = nepKoppelingen.get(key);
      const id = existing?.id || randomUUID();
      const row = {
        id,
        woning_id: String(params[0]),
        protocol: sql.includes("'zigbee2mqtt'") ? 'zigbee2mqtt' : String(params[1]),
        topic: sql.includes("'zigbee2mqtt'") ? String(params[1]) : String(params[2]),
        apparaat_id: sql.includes("'zigbee2mqtt'") ? String(params[2]) : String(params[3]),
        eigenschap: sql.includes("'zigbee2mqtt'") ? String(params[3]) : String(params[4]),
        eenheid: sql.includes("'zigbee2mqtt'") ? String(params[4]) : String(params[5]),
        metadata: JSON.parse(sql.includes("'zigbee2mqtt'") ? String(params[5]) : String(params[6])),
        actief: true,
      };
      nepKoppelingen.set(key, row);
      return { rows: [row] };
    }
    if (sql.includes('SELECT * FROM app.huis_mqtt_koppelingen')) {
      const protocol = String(params[1]);
      const topic = String(params[2]);
      const matches = [...nepKoppelingen.values()].filter((k) => k.protocol === protocol && k.topic === topic && k.actief);
      return { rows: matches };
    }
    if (sql.includes('INSERT INTO app.huis_toestanden')) {
      nepToestanden.push({
        apparaat_id: String(params[0]),
        kenmerk: String(params[2]),
        waarde: JSON.parse(String(params[3])),
        eenheid: String(params[4]),
        kwaliteit: 'gemeten',
      });
      return { rows: [], rowCount: 1 };
    }
    return { rows: [] };
  };

  const z2mRes = await verwerkZigbee2MqttApparaten(
    woningId,
    [
      { type: 'Coordinator', ieee_address: '0x00', friendly_name: 'Coordinator' },
      {
        ieee_address: '0x01',
        friendly_name: 'Woonkamer Lamp',
        type: 'Router',
        definition: {
          vendor: 'IKEA',
          model: 'LED1836G9',
          exposes: [
            { type: 'light', features: [{ property: 'state', access: 7 }, { property: 'brightness', unit: '%', access: 7, value_min: 0, value_max: 254 }] },
          ],
        },
      },
      {
        ieee_address: '0x02',
        friendly_name: 'Hal Rookmelder',
        type: 'EndDevice',
        definition: {
          vendor: 'Heiman',
          model: 'HS1SA',
          exposes: [{ property: 'smoke', access: 1 }, { property: 'battery', unit: '%', access: 1 }],
        },
      },
    ],
    { q: nepMqttQ },
  );
  check(
    'Zigbee2MQTT-ontdekking slaat coördinator over, markeert rookmelder kritiek en maakt koppelingen',
    z2mRes.verwerkt === 2 && z2mRes.kritiekeApparaten === 1 && nepKoppelingen.size >= 4,
  );

  const z2mBericht = await verwerkMqttBericht(
    woningId,
    {
      protocol: 'zigbee2mqtt',
      topic: 'zigbee2mqtt/Woonkamer Lamp',
      payload: JSON.stringify({ state: 'ON', brightness: 180 }),
    },
    { q: nepMqttQ },
  );
  check(
    'MQTT/Zigbee2MQTT bericht schrijft genormaliseerde toestanden met kwaliteit = gemeten',
    z2mBericht.bijgewerkteToestanden === 2
      && nepToestanden.some((t) => t.kenmerk === 'aan' && t.waarde === true && t.kwaliteit === 'gemeten')
      && nepToestanden.some((t) => t.kenmerk === 'helderheid' && t.waarde === 180 && t.kwaliteit === 'gemeten'),
  );

  // Directe JS-array payload (zoals JSON-parsed HTTP body voor zigbee2mqtt/bridge/devices)
  const arrayOntleed = ontleedMqttTopicEnPayload('zigbee2mqtt/bridge/devices', [
    { ieee_address: '0x03', friendly_name: 'Keuken Schakelaar' },
  ]);
  const z2mHttpArray = await verwerkMqttBericht(
    woningId,
    {
      protocol: 'zigbee2mqtt',
      topic: 'zigbee2mqtt/bridge/devices',
      payload: [
        {
          ieee_address: '0x03',
          friendly_name: 'Keuken Schakelaar',
          type: 'Router',
          definition: {
            vendor: 'Sonoff',
            model: 'ZBMINI',
            exposes: [{ type: 'switch', features: [{ property: 'state', access: 7 }] }],
          },
        },
      ],
    },
    { q: nepMqttQ },
  );
  check(
    'ontleedMqttTopicEnPayload en verwerkMqttBericht verwerken JS-arrays via { _lijst }',
    Array.isArray(arrayOntleed.object._lijst) && z2mHttpArray.apparaten.length === 1,
  );

  // ================================================================ 7. Huis regels uitvoerder: cooldown, daglimiet & HARDE UITSLUITING KRITIEKE_SOORTEN
  const lampId = z2mRes.apparaatIds[0];
  const slotId = randomUUID();
  const apparatenMap = new Map<string, RegelApparaatInfo>([
    [
      lampId,
      {
        id: lampId,
        naam: 'Woonkamer Lamp',
        kritiek: false,
        mogelijkheden: [{ soort: 'aan_uit', lezen: true, schrijven: true }, { soort: 'temperatuur', lezen: true, schrijven: false }],
        toestanden: { aan: false, temperatuur: 23.5 },
      },
    ],
    [
      slotId,
      {
        id: slotId,
        naam: 'Voordeur Slot',
        kritiek: true,
        mogelijkheden: [{ soort: 'vergrendeld', lezen: true, schrijven: true, kritiek: true }],
        toestanden: { vergrendeld: true },
      },
    ],
  ]);

  const uitgevoerdeOpdrachten: unknown[] = [];
  const huisAudits: Array<Record<string, unknown>> = [];
  const huisEvents: Array<Record<string, unknown>> = [];
  const runOpslag: Array<Record<string, unknown>> = [];
  const nuBasis = new Date('2026-12-07T14:00:00Z');

  const basisRegel = {
    wanneer: [{ soort: 'drempel', apparaatId: lampId, kenmerk: 'temperatuur', boven: 20 }],
    als: [],
    alsModus: 'alle',
    dan: [{ soort: 'opdracht', apparaatId: lampId, mogelijkheid: 'aan_uit', waarde: { aan: true } }],
    instellingen: { afkoelMinuten: 10, maxPerDag: 2, vertragingSeconden: 0 },
  };

  const normaleUitvoer = await evalueerEnVoerRegelUit(
    {
      id: 'regel-1',
      woningId,
      eigenaarUserId: lade.userId,
      tijdzone: 'Europe/Brussels',
      naam: 'Lamp bij warmte',
      regel: basisRegel,
      stand: 'aan',
      laatsteRun: {},
    },
    apparatenMap,
    new Map(),
    {
      nu: () => nuBasis,
      opdrachtUitvoerder: async (_u, _w, v) => { uitgevoerdeOpdrachten.push(v); return { ok: true }; },
      auditSchrijver: async (e) => { huisAudits.push(e as unknown as Record<string, unknown>); return 'a'; },
      gebeurtenisSchrijver: async (_w, g) => { huisEvents.push(g as unknown as Record<string, unknown>); },
      runOpslag: async (_id, _w, u) => { runOpslag.push(u as unknown as Record<string, unknown>); },
    },
  );
  check(
    'niet-kritieke regel wordt uitgevoerd en geauditeerd (owner.huis.automatisering.uitgevoerd)',
    normaleUitvoer.uitkomst === 'uitgevoerd'
      && uitgevoerdeOpdrachten.length === 1
      && huisAudits[0]?.actie === AUDIT_AUTOMATISERING_UITGEVOERD,
  );

  // Cooldown controle (5 min geleden < 10 min afkoelMinuten)
  const afkoelUit = await evalueerEnVoerRegelUit(
    {
      id: 'regel-1',
      woningId,
      eigenaarUserId: lade.userId,
      tijdzone: 'Europe/Brussels',
      naam: 'Lamp bij warmte',
      regel: basisRegel,
      stand: 'aan',
      laatsteRun: { op: new Date(nuBasis.getTime() - 5 * 60_000).toISOString(), dag: '2026-12-07', aantalVandaag: 1 },
    },
    apparatenMap,
    new Map(),
    {
      nu: () => nuBasis,
      opdrachtUitvoerder: async (_u, _w, v) => { uitgevoerdeOpdrachten.push(v); return { ok: true }; },
    },
  );
  check('afkoelMinuten voorkomt te snelle heruitvoering', afkoelUit.uitkomst === 'overgeslagen_afkoel' && uitgevoerdeOpdrachten.length === 1);

  // maxPerDag controle (aantalVandaag === 2 >= maxPerDag 2, met afkoeltijd verstreken)
  const dagLimietUit = await evalueerEnVoerRegelUit(
    {
      id: 'regel-1',
      woningId,
      eigenaarUserId: lade.userId,
      tijdzone: 'Europe/Brussels',
      naam: 'Lamp bij warmte',
      regel: basisRegel,
      stand: 'aan',
      laatsteRun: { op: new Date(nuBasis.getTime() - 30 * 60_000).toISOString(), dag: '2026-12-07', aantalVandaag: 2 },
    },
    apparatenMap,
    new Map(),
    {
      nu: () => nuBasis,
      opdrachtUitvoerder: async (_u, _w, v) => { uitgevoerdeOpdrachten.push(v); return { ok: true }; },
    },
  );
  check('maxPerDag blokkeert verdere uitvoeringen op dezelfde dag', dagLimietUit.uitkomst === 'overgeslagen_daglimiet' && uitgevoerdeOpdrachten.length === 1);

  // STRIKTE HARDE BLOKKADE VOOR ALLE KRITIEKE_SOORTEN ('vergrendeld', 'alarm', 'rook', 'gas')
  const voorAantalOpdrachten = uitgevoerdeOpdrachten.length;
  for (const kritiekeSoort of KRITIEKE_SOORTEN) {
    const auditsKritiek: Array<Record<string, unknown>> = [];
    const standen: string[] = [];
    const uit = await evalueerEnVoerRegelUit(
      {
        id: `regel-krit-${kritiekeSoort}`,
        woningId,
        eigenaarUserId: lade.userId,
        tijdzone: 'Europe/Brussels',
        naam: `Verboden ${kritiekeSoort}`,
        regel: {
          wanneer: [{ soort: 'drempel', apparaatId: lampId, kenmerk: 'temperatuur', boven: 20 }],
          als: [],
          alsModus: 'alle',
          dan: [{ soort: 'opdracht', apparaatId: slotId, mogelijkheid: kritiekeSoort, waarde: { aan: false } }],
          instellingen: { afkoelMinuten: 0, maxPerDag: 50, vertragingSeconden: 0 },
        },
        stand: 'aan',
        laatsteRun: {},
      },
      apparatenMap,
      new Map(),
      {
        nu: () => nuBasis,
        opdrachtUitvoerder: async (_u, _w, v) => { uitgevoerdeOpdrachten.push(v); return { ok: true }; },
        auditSchrijver: async (e) => { auditsKritiek.push(e as unknown as Record<string, unknown>); return 'k'; },
        gebeurtenisSchrijver: async () => undefined,
        runOpslag: async (_id, _w, u) => { if (u.stand) standen.push(u.stand); },
      },
    );
    check(
      `KRITIEKE_SOORTEN '${kritiekeSoort}' wordt hard geblokkeerd (${KRITIEK_GEWEIGERD_CODE}) en geauditeerd`,
      uit.uitkomst === 'geweigerd_kritiek'
        && uit.fout === KRITIEK_GEWEIGERD_CODE
        && uitgevoerdeOpdrachten.length === voorAantalOpdrachten
        && standen[0] === 'fout'
        && auditsKritiek[0]?.actie === AUDIT_AUTOMATISERING_GEWEIGERD_KRITIEK,
    );
  }

  // Ook kritieke scène-stap blokkeren
  const scenesMap = new Map<string, RegelSceneStap[]>([
    ['scene-gevaar', [{ apparaatId: slotId, mogelijkheid: 'vergrendeld', waarde: { aan: false } }]],
  ]);
  const sceneBlok = await evalueerEnVoerRegelUit(
    {
      id: 'regel-scene-krit',
      woningId,
      eigenaarUserId: lade.userId,
      tijdzone: 'Europe/Brussels',
      naam: 'Verboden scène',
      regel: {
        wanneer: [{ soort: 'drempel', apparaatId: lampId, kenmerk: 'temperatuur', boven: 20 }],
        als: [],
        alsModus: 'alle',
        dan: [{ soort: 'scene', sceneId: 'scene-gevaar' }],
        instellingen: { afkoelMinuten: 0, maxPerDag: 50, vertragingSeconden: 0 },
      },
      stand: 'aan',
      laatsteRun: {},
    },
    apparatenMap,
    scenesMap,
    {
      nu: () => nuBasis,
      sceneUitvoerder: async () => { uitgevoerdeOpdrachten.push('scene'); return { uitkomst: 'voltooid' }; },
      auditSchrijver: async () => 'a',
      gebeurtenisSchrijver: async () => undefined,
      runOpslag: async () => undefined,
    },
  );
  check(
    'scène met kritieke stap wordt ook hard geblokkeerd zonder sceneUitvoerder aan te roepen',
    sceneBlok.uitkomst === 'geweigerd_kritiek'
      && sceneBlok.fout === KRITIEK_GEWEIGERD_CODE
      && uitgevoerdeOpdrachten.length === voorAantalOpdrachten,
  );

  // Hoofdletters en spaties rondom mogelijkheid ('VERGRENDELD', ' rook ') worden ook hard geblokkeerd in scènes én schoneRegel
  const scenesCaseMap = new Map<string, RegelSceneStap[]>([
    ['scene-upper', [{ apparaatId: lampId, mogelijkheid: 'VERGRENDELD', waarde: { aan: false } }]],
    ['scene-ws', [{ apparaatId: lampId, mogelijkheid: ' rook ', waarde: { aan: true } }]],
  ]);
  for (const sceneId of ['scene-upper', 'scene-ws']) {
    const caseAudits: Array<Record<string, unknown>> = [];
    const uitCase = await evalueerEnVoerRegelUit(
      {
        id: `regel-${sceneId}`,
        woningId,
        eigenaarUserId: lade.userId,
        tijdzone: 'Europe/Brussels',
        naam: `Verboden ${sceneId}`,
        regel: {
          wanneer: [{ soort: 'drempel', apparaatId: lampId, kenmerk: 'temperatuur', boven: 20 }],
          als: [],
          alsModus: 'alle',
          dan: [{ soort: 'scene', sceneId }],
          instellingen: { afkoelMinuten: 0, maxPerDag: 50, vertragingSeconden: 0 },
        },
        stand: 'aan',
        laatsteRun: {},
      },
      apparatenMap,
      scenesCaseMap,
      {
        nu: () => nuBasis,
        sceneUitvoerder: async () => { uitgevoerdeOpdrachten.push('scene-bypass'); return { uitkomst: 'voltooid' }; },
        auditSchrijver: async (e) => { caseAudits.push(e as unknown as Record<string, unknown>); return 'a'; },
        gebeurtenisSchrijver: async () => undefined,
        runOpslag: async () => undefined,
      },
    );
    check(
      `scène '${sceneId}' met hoofdletters/spaties wordt hard geblokkeerd (${KRITIEK_GEWEIGERD_CODE})`,
      uitCase.uitkomst === 'geweigerd_kritiek'
        && uitCase.fout === KRITIEK_GEWEIGERD_CODE
        && uitgevoerdeOpdrachten.length === voorAantalOpdrachten
        && caseAudits[0]?.actie === AUDIT_AUTOMATISERING_GEWEIGERD_KRITIEK,
    );
  }

  const schoneUpper = schoneRegel({
    wanneer: [{ soort: 'drempel', apparaatId: lampId, kenmerk: 'temperatuur', boven: 20 }],
    als: [],
    alsModus: 'alle',
    dan: [{ soort: 'opdracht', apparaatId: lampId, mogelijkheid: 'VERGRENDELD', waarde: { aan: false } }],
    instellingen: { afkoelMinuten: 0, maxPerDag: 1, vertragingSeconden: 0 },
  });
  const schoneZeroDag = schoneRegel({
    wanneer: [{ soort: 'drempel', apparaatId: lampId, kenmerk: 'temperatuur', boven: 20 }],
    als: [],
    alsModus: 'alle',
    dan: [{ soort: 'opdracht', apparaatId: lampId, mogelijkheid: 'aan_uit', waarde: { aan: true } }],
    instellingen: { afkoelMinuten: 0, maxPerDag: 0, vertragingSeconden: 0 },
  });
  check(
    'schoneRegel blokkeert VERGRENDELD en klemt maxPerDag: 0 naar 1 (niet 50)',
    !schoneUpper.ok && schoneUpper.fout === KRITIEK_GEWEIGERD_CODE
      && schoneZeroDag.ok && schoneZeroDag.regel.instellingen.maxPerDag === 1,
  );

  // huisRegelsCron vlag-uit no-op
  const cronUit = await huisRegelsCron({}, { vlagAan: async () => false });
  check(
    'huisRegelsCron slaat netjes over als huis-levende-regels-v1 uit staat',
    cronUit.statusCode === 200 && JSON.parse(cronUit.body).overgeslagen === 'VLAG_UIT',
  );

  return einde();
}
