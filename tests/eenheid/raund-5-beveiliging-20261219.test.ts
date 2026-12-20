import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import type { IncomingMessage } from 'node:http';
import { gelijkeHash } from '../../backend/tijd-gelijk';
import { wsClientIp } from '../../backend/ws-voorauth';
import { isTrustedProxyIp, ipVan } from '../../backend/aanmelden-methoden';
import { haalFotoBytes, isPriveOfGereserveerdIp, _zetFotoNet } from '../../backend/telegram-aanmelden/beeld-decode';
import { schoonTekst } from '../../backend/api-platform-tokens';
import { heeftPemBlok } from '../../backend/api-platform-kluis';
import { eigenaarSlotSleutel, metEigenaarSlot } from '../../backend/eigenaar-slot';
import * as kern from '../../deploy/goedkeuring/webauthn-kern.mjs';

let geslaagd = 0;
async function test(naam: string, fn: () => void | Promise<void>) {
  await fn();
  geslaagd += 1;
  console.log(`  ✓ ${naam}`);
}

export async function main(): Promise<number> {
  console.log('=== Раунд 5: перевірка патчів А.1–А.5, Б.1, Б.7, Б.11, Б.12 ===');

  // 1. А.1 — версії npm-залежностей
  await test('А.1: package-lock.json містить безпечні версії ws, dompurify та vite', () => {
    const lock = JSON.parse(readFileSync('package-lock.json', 'utf8')) as { packages: Record<string, { version?: string }> };
    const semverGe = (v: string, min: [number, number, number]) => {
      const [a, b, c] = v.split('.').map((x) => parseInt(x, 10));
      return a > min[0] || (a === min[0] && (b > min[1] || (b === min[1] && c >= min[2])));
    };
    assert.ok(semverGe(lock.packages['node_modules/ws']?.version || '0.0.0', [8, 23, 0]), 'ws >= 8.23.0');
    assert.ok(semverGe(lock.packages['node_modules/dompurify']?.version || '0.0.0', [3, 5, 0]), 'dompurify >= 3.5.0');
    assert.ok(semverGe(lock.packages['node_modules/vite']?.version || '0.0.0', [6, 4, 6]), 'vite >= 6.4.6');
  });

  // 2. А.2 — WebAuthn signCount у uitrol-goedkeuring.ts
  await test('А.2: kern.tellerOk відхиляє відкат лічильника та підключено в uitrol-goedkeuring.ts', () => {
    assert.equal(kern.tellerOk(10, 11), true);
    assert.equal(kern.tellerOk(10, 10), false);
    assert.equal(kern.tellerOk(10, 9), false);
    assert.equal(kern.tellerOk(0, 0), true);
    const bron = readFileSync('backend/uitrol-goedkeuring.ts', 'utf8');
    const oproepen = bron.split('controleerEnWerkPasskeyTellerBij(').length - 1;
    assert.ok(oproepen >= 3, 'controleerEnWerkPasskeyTellerBij має викликатися в обох точках перевірки (goedkeuren і sleutelVerzoek)');
  });

  // 3. А.3 + А.4 + Б.1(1) — єдина перевірка довіреного проксі (без дублювання LOOPBACK)
  await test('А.3 + Б.1(1): wsClientIp відхиляє підроблений cf-connecting-ip при порожньому або недовіреному remoteAddress', () => {
    const nepReq = (remoteAddress: string, cf?: string) =>
      ({ socket: { remoteAddress }, headers: cf ? { 'cf-connecting-ip': cf } : {} }) as unknown as IncomingMessage;
    assert.equal(wsClientIp(nepReq('', '198.51.100.10')), 'unknown');
    assert.equal(wsClientIp(nepReq('203.0.113.5', '198.51.100.10')), '203.0.113.5');
    assert.equal(wsClientIp(nepReq('127.0.0.1', '198.51.100.10')), '198.51.100.10');
    assert.equal(wsClientIp(nepReq('::ffff:127.0.0.1', '198.51.100.11')), '198.51.100.11');
  });

  await test('А.3 + А.4: isTrustedProxyIp / ipVan (суворий CIDR, симетрія ::ffff:) і відсутність прямого cf-connecting-ip', () => {
    const oud = process.env.TRUSTED_PROXY_IPS;
    try {
      process.env.TRUSTED_PROXY_IPS = '10.20.0.0/16,10.0.0.0/0,invalid/';
      assert.equal(isTrustedProxyIp('10.20.3.4'), true);
      assert.equal(isTrustedProxyIp('::ffff:10.20.3.4'), true);
      assert.equal(isTrustedProxyIp('203.0.113.9'), false);
      assert.equal(isTrustedProxyIp(''), false);
      const rcNep = { event: { requestContext: { http: { sourceIp: '203.0.113.9' } }, headers: { 'cf-connecting-ip': '198.51.100.1', 'x-forwarded-for': '198.51.100.2' } } } as never;
      assert.equal(ipVan(rcNep), '203.0.113.9');
    } finally {
      if (oud === undefined) delete process.env.TRUSTED_PROXY_IPS; else process.env.TRUSTED_PROXY_IPS = oud;
    }
    const wsBron = readFileSync('backend/ws-voorauth.ts', 'utf8');
    assert.equal(wsBron.includes('const LOOPBACK'), false, 'ws-voorauth.ts не повинен дублювати LOOPBACK');
    const startBron = readFileSync('server/start.ts', 'utf8');
    assert.ok(startBron.includes("delete headers['cf-connecting-ip']"), 'server/start.ts має видаляти cf-connecting-ip у buildEvent');
  });

  // 4. А.5 — SSRF, DNS rebinding та OOM-ліміт у beeld-decode.ts
  await test('А.5: isPriveOfGereserveerdIp блокує RFC 1918, RFC 4193, loopback, link-local та ::ffff:', () => {
    for (const ip of ['127.0.0.1', '10.0.0.1', '172.16.0.5', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', 'fe80::1', 'fc00::1', 'fd12::1', '::ffff:127.0.0.1', '::ffff:169.254.169.254']) {
      assert.equal(isPriveOfGereserveerdIp(ip), true, `Очікувалося блокування ${ip}`);
    }
    assert.equal(isPriveOfGereserveerdIp('142.250.185.14'), false);
    assert.equal(isPriveOfGereserveerdIp('2a00:1450:4001:828::200e'), false);
  });

  await test('А.5: haalFotoBytes блокує 302-редирект на 127.0.0.1 / 169.254.169.254 та DNS rebinding', async () => {
    try {
      // Сценарій 1: публічний IP на кроці 1 -> редирект 302 на інший дозволений хост, що резолвиться в 169.254.169.254
      let dnsKrok = 0;
      _zetFotoNet({
        adressen: async () => {
          dnsKrok += 1;
          return dnsKrok === 1
            ? [{ address: '142.250.185.14', family: 4 }]
            : [{ address: '169.254.169.254', family: 4 }];
        },
        verzoek: async () => ({
          status: 302,
          locatie: 'https://lh4.googleusercontent.com/rebind-target',
          bytes: Buffer.alloc(0),
        }),
      });
      const r1 = await haalFotoBytes('https://lh3.googleusercontent.com/a/test-rebind');
      assert.equal(r1, null, 'Редирект на 169.254.169.254 має відхилятися');

      // Сценарій 2: редирект 302 на недозволений хост 127.0.0.1
      _zetFotoNet({
        adressen: async () => [{ address: '142.250.185.14', family: 4 }],
        verzoek: async () => ({
          status: 302,
          locatie: 'https://127.0.0.1/metadata',
          bytes: Buffer.alloc(0),
        }),
      });
      const r2 = await haalFotoBytes('https://lh3.googleusercontent.com/a/test-loopback');
      assert.equal(r2, null, 'Редирект на 127.0.0.1 має відхилятися');

      // Сценарій 3: перевищення ліміту 512 КБ -> null
      _zetFotoNet({
        adressen: async () => [{ address: '142.250.185.14', family: 4 }],
        verzoek: async (_u, _ip, maxBytes) => ({
          status: 200,
          locatie: '',
          bytes: Buffer.alloc(maxBytes + 1024, 0x41),
        }),
      });
      const r3 = await haalFotoBytes('https://lh3.googleusercontent.com/a/test-oom');
      assert.equal(r3, null, 'Відповідь > 512 КБ має відхилятися');

      // Сценарій 4: коректна відповідь у межах 512 КБ
      const valid = Buffer.alloc(64, 0x42);
      _zetFotoNet({
        adressen: async () => [{ address: '142.250.185.14', family: 4 }],
        verzoek: async () => ({ status: 200, locatie: '', bytes: valid }),
      });
      const r4 = await haalFotoBytes('https://lh3.googleusercontent.com/a/test-ok');
      assert.deepEqual(r4, valid);
    } finally {
      _zetFotoNet(null);
    }
  });

  // 5. Б.7 — ReDoS у schoonTekst (api-platform-tokens.ts) та PEM-перевірці (api-platform-kluis.ts)
  await test('Б.7: schoonTekst обробляє 80 КБ незакритих «<» лінійно (< 100 мс) і коректно прибирає теги', () => {
    assert.equal(schoonTekst('<p>Привіт <b>світ</b></p>'), 'Привіт світ');
    const payload = '<'.repeat(80_000) + 'кінець';
    const t0 = performance.now();
    const res = schoonTekst(payload, 50);
    const dt = performance.now() - t0;
    assert.ok(dt < 100, `schoonTekst занадто повільний: ${dt.toFixed(1)} мс`);
    assert.ok(res.length <= 50);
  });

  // 6. Б.11 — gelijkeHash (timingSafeEqual із перевіркою байтової довжини без RangeError)
  await test('Б.11: gelijkeHash безпечно порівнює рядки однакової й різної довжини без RangeError', () => {
    assert.equal(gelijkeHash('abcdef0123456789', 'abcdef0123456789'), true);
    assert.equal(gelijkeHash('abcdef0123456789', 'abcdef0123456780'), false);
    assert.equal(gelijkeHash('короткий', 'значно-довший-рядок-іншої-довжини'), false);
    assert.equal(gelijkeHash('aaaa', 'її'), false); // однакова кількість символів/байтів чи різна — без RangeError
    assert.equal(gelijkeHash('', ''), false);
    assert.equal(gelijkeHash(null, 'abc'), false);
  });

  // 7. Б.1(2) — схема https: у remote-bureaublad.ts
  await test('Б.1(2): remote-bureaublad.ts вимагає схему https: для зовнішнього Origin', () => {
    const rdpBron = readFileSync('backend/remote-bureaublad.ts', 'utf8');
    assert.ok(rdpBron.includes("u.protocol === 'https:'"), 'remote-bureaublad.ts має перевіряти u.protocol === https:');
  });

  // 8. Б.12 — персональний замок на власника (не глобальний) і атомарне списання bewijsToken
  await test('Б.12: eigenaarSlotSleutel прив’язаний до ownerUserId і серіалізує паралельні виклики одного власника', async () => {
    assert.equal(eigenaarSlotSleutel('api_tokens_limit_v1', 'u-1'), 'api_tokens_limit_v1:u-1');
    assert.notEqual(eigenaarSlotSleutel('api_tokens_limit_v1', 'u-1'), eigenaarSlotSleutel('api_tokens_limit_v1', 'u-2'));

    const volgorde: string[] = [];
    await Promise.all([
      metEigenaarSlot('test_slot', 'u-1', async () => {
        volgorde.push('a-start');
        await new Promise((r) => setTimeout(r, 25));
        volgorde.push('a-end');
      }),
      metEigenaarSlot('test_slot', 'u-1', async () => {
        volgorde.push('b-start');
        volgorde.push('b-end');
      }),
    ]);
    assert.deepEqual(volgorde, ['a-start', 'a-end', 'b-start', 'b-end']);

    const pvBron = readFileSync('backend/profiel-verwantschap.ts', 'utf8');
    assert.ok(pvBron.includes('db.takeOne<Record<string, unknown>>(PROFIEL_BEWIJS_TABEL'), 'consumeerProfielBewijs має використовувати атомарний db.takeOne');
  });

  await test('Раунд 6: heeftPemBlok розпізнає повний PEM-блок і працює лінійно на ReDoS-навантаженні', () => {
    const begin = '-----BEGIN ' + 'PRIVATE KEY-----';
    const eind = '-----END ' + 'PRIVATE KEY-----';
    assert.equal(heeftPemBlok(begin + '\nTESTDATA\n' + eind), true, 'повний тестовий блок має бути розпізнано');
    assert.equal(heeftPemBlok('звичайний текст без блоку'), false);
    assert.equal(heeftPemBlok(begin + '\nTESTDATA\n'), false, 'незакритий блок не приймається');
    assert.equal(heeftPemBlok('-----BEGIN CERTIFICATE-----\nTESTDATA'), false, 'незакритий сертифікат не приймається');
    const last = '-----BEGIN '.repeat(100_000);
    const t0 = performance.now();
    assert.equal(heeftPemBlok(last), false);
    const duur = performance.now() - t0;
    assert.ok(duur < 50, 'heeftPemBlok має бути лінійною (< 50 мс), факт: ' + duur.toFixed(1) + ' мс');
  });

  await test('Раунд 6: controleerEnWerkPasskeyTellerBij у блоці catch повертає false (fail-closed)', () => {
    const bron = readFileSync('backend/uitrol-goedkeuring.ts', 'utf8');
    const start = bron.indexOf('export async function controleerEnWerkPasskeyTellerBij');
    assert.ok(start !== -1, 'функцію має бути знайдено');
    const romp = bron.slice(start, bron.indexOf('\n}\n', start));
    const vangBlok = romp.slice(romp.indexOf('} catch'));
    assert.ok(vangBlok.includes('return false;'), 'catch має повертати false');
    assert.ok(!vangBlok.includes('return true;'), 'catch не може повертати true');
  });

  console.log(`Усі ${geslaagd} тестів Раунду 5 успішно пройдено.`);
}


