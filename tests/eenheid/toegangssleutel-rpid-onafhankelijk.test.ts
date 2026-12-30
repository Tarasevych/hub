// Регресійне випробування Пакет С2-1 (CONNECT-001): динамічний passkeyRp().rpId у всіх 7 модулях
// (без жорсткого прив’язування до 'tarasevych.com'), підтримка W3C WebAuthn rpId = 'localhost'
// на локальному стенді http://localhost:18190 (MR_LOKAAL_VOORVERTONING=1) та збереження суворої
// HTTPS-перевірки для всіх справжніх доменів.
// Regressietest Pakket C2-1: dynamische passkeyRp().rpId, localhost-stand en domeinscheiding.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import * as kern from '../../deploy/goedkeuring/webauthn-kern.mjs';
import { aanmeldBindingKlopt, aanmeldBindingVoorAanmaken, aanmeldBindingWissen } from '../../backend/aanmeld-binding';
import { closePool, getPool } from '../../server/platform/pg';
import { passkeyAantal, passkeyRp, registratieOpties, registreren, stapOp, stapOpOpties, verwijderen } from '../../backend/toegangssleutels';
import { bevestig, nieuwePasskey, registreer } from './hulp/nep-toegangssleutel';

const resultaten: Array<{ naam: string; ok: boolean }> = [];
const check = (naam: string, ok: boolean, info = '') => {
  resultaten.push({ naam, ok });
  console.log(`${ok ? 'OK  ' : 'FOUT'} ${naam}${info ? ` — ${info}` : ''}`);
};

const HARDCODED_FILES = [
  'backend/toegangssleutels.ts',
  'backend/toegang-routes.ts',
  'backend/extensie-ontgrendeling.ts',
  'backend/sleutelkluis-routes.ts',
  'backend/aanmelden-methoden.ts',
  'backend/telegram-aanmelden/beleid-poort.ts',
  'backend/telegram-aanmelden/ontkoppelen.ts',
];

export async function main() {
  const oudRp = process.env.PASSKEY_RP_ID;
  const oudOrigins = process.env.PASSKEY_ORIGINS;
  try {
    // 1. Жодного жорсткого rp_id = 'tarasevych.com' у SQL-запитах 7 загальних модулів
    for (const pad of HARDCODED_FILES) {
      const bron = readFileSync(pad, 'utf8');
      const heeftHardcoded = /WHERE[\s\S]{0,80}rp_id\s*=\s*\\?'tarasevych\.com\\?'/.test(bron);
      check(`geen hardcoded SQL rp_id in ${pad}`, !heeftHardcoded);
    }

    // 2. originHoortBijRp: суворий HTTPS без порту для справжніх доменів, але http://localhost:18190 дозволено лише для rpId === 'localhost'
    check(
      'originHoortBijRp: localhost met poort alleen voor rpId=localhost',
      kern.originHoortBijRp('http://localhost:18190', 'localhost') &&
        kern.originHoortBijRp('http://localhost', 'localhost') &&
        kern.originHoortBijRp('https://localhost:18190', 'localhost') &&
        !kern.originHoortBijRp('http://127.0.0.1:18190', 'localhost') &&
        !kern.originHoortBijRp('http://evil.localhost:18190', 'localhost') &&
        !kern.originHoortBijRp('http://localhost:18190/pad', 'localhost') &&
        !kern.originHoortBijRp('http://localhost:18190', 'tarasevych.com') &&
        !kern.originHoortBijRp('http://voorbeeld.nl:18190', 'voorbeeld.nl') &&
        kern.originHoortBijRp('https://id.voorbeeld.nl', 'voorbeeld.nl'),
    );

    // 3. passkeyRp() з PASSKEY_RP_ID=localhost та PASSKEY_ORIGINS=http://localhost:18190
    process.env.PASSKEY_RP_ID = 'localhost';
    process.env.PASSKEY_ORIGINS = 'http://localhost:18190';
    const rp = passkeyRp();
    check('passkeyRp() leest PASSKEY_RP_ID=localhost en http://localhost:18190', rp.rpId === 'localhost' && rp.origins.length === 1 && rp.origins[0] === 'http://localhost:18190', JSON.stringify(rp));

    // 4. aanmeldBinding: lokaal vs productie
    const txHash = createHash('sha256').update('tx-c2-1').digest('hex');
    const tabHash = createHash('sha256').update('tab-c2-1').digest('hex');
    const prodBind = aanmeldBindingVoorAanmaken(txHash, tabHash);
    const lokBind = aanmeldBindingVoorAanmaken(txHash, tabHash, { lokaal: true });
    const lokCookieWaarde = lokBind.setCookie.split(';')[0];
    check(
      'aanmeldBinding: productie houdt __Secure- + Secure, lokaal werkt op http://localhost zonder Domain=.tarasevych.com',
      prodBind.cookieNaam.startsWith('__Secure-') &&
        prodBind.setCookie.includes('Secure') &&
        lokBind.cookieNaam.startsWith('tsv_aanmeld_binding_') &&
        !lokBind.setCookie.includes('Domain=') &&
        !lokBind.setCookie.includes('Secure') &&
        !aanmeldBindingKlopt({ headers: { cookie: lokCookieWaarde } }, { transactionHash: txHash, tabHash, bindingHash: lokBind.bindingHash }, { lokaal: false }) &&
        aanmeldBindingKlopt({ headers: { cookie: lokCookieWaarde } }, { transactionHash: txHash, tabHash, bindingHash: lokBind.bindingHash }, { lokaal: true }) &&
        !aanmeldBindingWissen(txHash, { lokaal: true }).includes('Secure'),
    );

    // 5. Жива перевірка з PostgreSQL (якщо підключено стенд 127.0.0.1:15433)
    if (process.env.DATABASE_URL_SYSTEM || process.env.DATABASE_URL) {
      const sys = getPool('systeem');
      const userId = 'u-c201rpid';
      const sessieId = 'sess-c201rpid-12345678';
      await sys.query('DELETE FROM app.passkeys WHERE user_id = $1', [userId]);
      await sys.query('DELETE FROM app.passkey_uitdagingen WHERE user_id = $1', [userId]);
      await sys.query(
        `INSERT INTO app.records (tbl, id, data)
         VALUES ('users', $1, $2::jsonb)
         ON CONFLICT (tbl, id) DO UPDATE SET data = EXCLUDED.data`,
        [userId, JSON.stringify({ id: userId, userId, email: 'c2-rpid@stand.invalid', name: 'C2 Passkey Proef', role: 'member', status: 'approved', sub: 'google-sub-c2' })],
      );
      await sys.query(
        `INSERT INTO app.records (tbl, id, data)
         VALUES ('owner_service_sessions_v1', $1, $2::jsonb)
         ON CONFLICT (tbl, id) DO UPDATE SET data = EXCLUDED.data`,
        [sessieId, JSON.stringify({ id: sessieId, userId, service: 'hub', status: 'active', createdAt: Date.now(), idleExpiresAt: Date.now() + 3600_000, absoluteExpiresAt: Date.now() + 3600_000 })],
      );
      try {
        const auth = {
          user: { id: userId, email: 'c2-rpid@stand.invalid', name: 'C2 Passkey Proef', role: 'member', status: 'approved' },
          service: 'hub',
          session: { id: sessieId, createdAt: Date.now() },
          tabSession: null,
        };
        const opt = await registratieOpties(auth);
        check('DB registratieOpties geeft rp.id = localhost', opt.publicKey.rp.id === 'localhost');
        const pk = nieuwePasskey('es256');
        const att = registreer(pk, opt.publicKey.challenge, { rpId: 'localhost', origin: 'http://localhost:18190', be: true, bs: false });
        const reg = await registreren(auth, { ...att, uitdagingId: opt.uitdagingId, naam: 'C2 Localhost Sleutel', transports: ['internal'] });
        const opgeslagenRp = (await sys.query('SELECT rp_id FROM app.passkeys WHERE id = $1::uuid', [reg.passkey.id])).rows[0]?.rp_id;
        check('DB registreren slaat rp_id = localhost op en passkeyAantal telt hem', opgeslagenRp === 'localhost' && (await passkeyAantal(userId)) === 1, String(opgeslagenRp));

        // Sleutel van ander domein mag niet meetellen onder rpId=localhost
        await sys.query(
          `INSERT INTO app.passkeys (user_id, credential_id, alg, jwk, vingerafdruk, naam, rp_id)
           VALUES ($1, $2, -7, $3::jsonb, $4, 'Ander domein', 'tarasevych.com')`,
          [userId, 'cred-ander-c201-domein-proef-0001', JSON.stringify({ kty: 'EC', crv: 'P-256', x: 'aa', y: 'bb' }), createHash('sha256').update('ander-c201').digest('hex')],
        );
        check('DB scheiding: sleutel van tarasevych.com telt niet mee onder rpId=localhost', (await passkeyAantal(userId)) === 1);

        const suOpt = await stapOpOpties(auth);
        const ass = bevestig(pk, suOpt.publicKey.challenge, { rpId: 'localhost', origin: 'http://localhost:18190', teller: 1 });
        const su = await stapOp(auth, { uitdagingId: suOpt.uitdagingId, assertie: ass, actie: 'proef' });
        check('DB stapOp met rpId=localhost en origin=http://localhost:18190 slaagt', su.ok === true);

        // Zonder tweede localhost-sleutel of Google-OAuth beschermt laatsteWegFout de laatste localhost-sleutel (bewijst dat tarasevych.com-sleutel niet meetelt!)
        let beschermd = '';
        try { await verwijderen(auth, { id: reg.passkey.id }); } catch (e) { beschermd = String((e as { code?: string }).code || ''); }
        check('DB laatsteWegFout beschermt laatste localhost-sleutel (ander domein telt niet mee)', beschermd === 'LAST_LOGIN_METHOD_PROTECTED', beschermd);

        // Met tweede localhost-sleutel kan de eerste veilig verwijderd worden zonder tarasevych.com-rij aan te raken
        const opt2 = await registratieOpties(auth);
        const pk2 = nieuwePasskey('ed25519');
        const att2 = registreer(pk2, opt2.publicKey.challenge, { rpId: 'localhost', origin: 'http://localhost:18190', be: true, bs: false });
        await registreren(auth, { ...att2, uitdagingId: opt2.uitdagingId, naam: 'C2 Tweede Sleutel', transports: ['internal'] });
        const del = await verwijderen(auth, { id: reg.passkey.id });
        const overigeTotaal = Number((await sys.query('SELECT count(*)::int AS n FROM app.passkeys WHERE user_id = $1', [userId])).rows[0]?.n || 0);
        check('DB verwijderen verwijdert localhost-sleutel zonder ander domein te raken', del.ok === true && (await passkeyAantal(userId)) === 1 && overigeTotaal === 2);
      } finally {
        await sys.query('DELETE FROM app.passkeys WHERE user_id = $1', [userId]);
        await sys.query('DELETE FROM app.passkey_uitdagingen WHERE user_id = $1', [userId]);
        await sys.query('DELETE FROM app.records WHERE id = $1 OR id = $2 OR owner_id = $1', [userId, sessieId]);
      }
    }
  } finally {
    if (oudRp === undefined) delete process.env.PASSKEY_RP_ID; else process.env.PASSKEY_RP_ID = oudRp;
    if (oudOrigins === undefined) delete process.env.PASSKEY_ORIGINS; else process.env.PASSKEY_ORIGINS = oudOrigins;
    await closePool();
  }

  const mis = resultaten.filter((r) => !r.ok).length;
  console.log(`\n${resultaten.length - mis}/${resultaten.length} geslaagd (toegangssleutel-rpid-onafhankelijk)`);
  return mis ? 1 : 0;
}
