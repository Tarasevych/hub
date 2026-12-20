import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
const testen: Array<{ naam: string; fn: () => void | Promise<void> }> = [];
const test = (naam: string, fn: () => void | Promise<void>) => { testen.push({ naam, fn }); };
import { PLAATS_EIS_METHODEN } from '../../shared/aanmeld-plaats-eis';
import { METHODEN, plaatsingNormaliseren } from '../../shared/aanmeld-plaatsing/plaatsing';
import { VLAG_REGELS, VLAG_UITLEG } from '../../shared/vlaggen';
import {
  berekenEmailCodeHash,
  berekenEmailUrlTokenHash,
  berekenWorkerVerzoekHmac,
  emailSleutelsGereed,
  filterEmailAuditDetails,
  genereerEmailCode6,
  genereerEmailUrlToken,
  ontsleutelEmailCode,
  verifieerAanmeldBindingHash,
  verifieerEmailCodeHash,
  verifieerEmailUrlTokenHash,
  verifieerWorkerVerzoekHmac,
  versleutelEmailCode,
} from '../../backend/email-bevestiging-kern';

const wortel = process.cwd();
const lees = (rel: string) => readFileSync(path.join(wortel, rel), 'utf8');

test('Етап 1.1: email_code зареєстрований як 9-й спосіб автентифікації з перевіркою підтвердженої адреси та реєстром прапорців', () => {
  assert.equal(PLAATS_EIS_METHODEN.length, 9);
  assert.ok(PLAATS_EIS_METHODEN.includes('email_code'));
  assert.equal(METHODEN.length, 9);
  assert.ok(METHODEN.includes('email_code'));
  assert.ok('aanmelden-email-code' in VLAG_UITLEG);
  assert.ok('aanmelden-email-code' in VLAG_REGELS);
  const genorm = plaatsingNormaliseren({ volgorde: ['google', 'telegram'], plek: { google: 'hoofd' } });
  assert.equal(genorm.plek.email_code, 'andere');
  const toegangslaag = lees('backend/toegangslaag.ts');
  assert.match(toegangslaag, /isEmailAdresBevestigdVoorAanmelden/);
  assert.match(toegangslaag, /needs_verified_email/);
});

test('Етап 1.2: POST /api/owner/identity/security/emergency-revoke викликає ownerAllesIntrekken і розводить точкове та повне відкликання', () => {
  const idx = lees('backend/index.ts');
  const start = idx.indexOf("'POST /api/owner/identity/security/emergency-revoke':");
  assert.ok(start > 0, 'Маршрут emergency-revoke має бути в backend/index.ts');
  const fragment = idx.slice(start, start + 3500);
  assert.match(fragment, /ownerAllesIntrekken\(auth\.user\.id,\s*now\)/);
  assert.match(fragment, /modus==='gericht'/);
  assert.match(fragment, /NIET_IK_DAGLIMIET_BEREIKT/);
});

test('Етап 1.3: універсальний захист LAST_LOGIN_METHOD_PROTECTED у policy/save, koppelingAanpassen, telegram/ontkoppelen та картках інтерфейсу', () => {
  const toegangslaag = lees('backend/toegangslaag.ts');
  const policyPos = toegangslaag.indexOf("'POST /api/owner/access/policy/save':");
  assert.ok(policyPos > 0);
  const policyFragment = toegangslaag.slice(policyPos, policyPos + 2600);
  assert.match(policyFragment, /LAST_LOGIN_METHOD_PROTECTED/);

  const ontkoppelen = lees('backend/telegram-aanmelden/ontkoppelen.ts');
  assert.match(ontkoppelen, /LAST_LOGIN_METHOD_PROTECTED/);
  assert.match(ontkoppelen, /BEVEILIGING_MELDING_VERPLICHT/);

  const tgRoutes = lees('backend/telegram-aanmelden/routes.ts');
  assert.doesNotMatch(tgRoutes, /r === 'laatste' \? 'LAATSTE_METHODE'/);
  assert.match(tgRoutes, /r === 'laatste' \? 'LAST_LOGIN_METHOD_PROTECTED'/);

  const panelen = lees('src/toegangslaag-panelen.tsx');
  assert.match(panelen, /data-laatste-aanmeld-methode/);
  const tgSectie = lees('src/telegram-aanmelden/TelegramSectie.tsx');
  assert.match(tgSectie, /data-laatste-aanmeld-methode/);

  const tgApi = lees('src/telegram-aanmelden/api.ts');
  assert.match(tgApi, /LAST_LOGIN_METHOD_PROTECTED\s*:/);
  assert.match(tgApi, /export function isLaatsteAanmeldMethodeFout/);
  assert.match(tgApi, /c === 'LAST_LOGIN_METHOD_PROTECTED' \|\| c === 'LAATSTE_METHODE'/);
});

test('Етап 1.4: міграція 0387 створює 5 таблиць з key_version, FORCE RLS та запобіжник beveiliging_melding_verplicht', () => {
  const sql = lees('migrations/0387_email_bevestiging_etappe1_v1.sql');
  for (const tabel of [
    'app.email_bezorging_profielen',
    'app.email_wachtrij',
    'app.email_aanmeld_codes',
    'app.email_code_blokkades',
    'app.kritieke_wijziging_verzoeken',
  ]) {
    assert.ok(sql.includes(`CREATE TABLE IF NOT EXISTS ${tabel}`), `Таблиця ${tabel} має бути в міграції 0387`);
    assert.ok(sql.includes(`ALTER TABLE ${tabel} FORCE ROW LEVEL SECURITY`), `FORCE RLS обов'язковий для ${tabel}`);
  }
  assert.match(sql, /key_version\s+smallint\s+NOT NULL DEFAULT 1/);
  assert.match(sql, /beveiliging_melding_verplicht\s+boolean\s+NOT NULL DEFAULT true/);
});

test('Етап 1.5: збереження стану геолокації Telegram на сервері та захист від скидання lopend при PLAATS_NODIG', () => {
  const inloggen = lees('backend/telegram-aanmelden/inloggen.ts');
  assert.match(inloggen, /gekozen_pos = \$2, gekozen_acc = \$3, stap = 'plaats_nodig'/);
  const venster = lees('backend/telegram-aanmelden/venster.ts');
  assert.match(venster, /data-gekozen-pos=/);
  const client = lees('src/telegram-aanmelden/AanmeldTelegram.tsx');
  assert.match(client, /c === 'PLAATS_NODIG' \|\| c === 'WACHT_OP_PLAATS'/);
});

test('Етап 1.6 і 1.7: окремі секрети EMAIL_CODE_HMAC_PEPPER_V1 / EMAIL_CODE_ENC_KEY_V1 з ротацією _V2, забороною перевикористання та gelijkeHash', () => {
  const oud = { ...process.env };
  try {
    delete process.env.EMAIL_CODE_HMAC_PEPPER_V1;
    delete process.env.EMAIL_CODE_ENC_KEY_V1;
    delete process.env.EMAIL_CODE_HMAC_PEPPER_V2;
    delete process.env.EMAIL_CODE_ENC_KEY_V2;
    assert.equal(emailSleutelsGereed(), false, 'Без змінних середовища статичний запасний ключ заборонено');

    process.env.RECOVERY_CODE_PEPPER = 'r'.repeat(40);
    process.env.TOTP_ENCRYPTION_KEY_V1 = 't'.repeat(32);
    process.env.EMAIL_CODE_HMAC_PEPPER_V1 = process.env.RECOVERY_CODE_PEPPER;
    process.env.EMAIL_CODE_ENC_KEY_V1 = 'a'.repeat(32);
    assert.equal(emailSleutelsGereed(), false, 'Перевикористання RECOVERY_CODE_PEPPER має відхилятися');

    process.env.EMAIL_CODE_HMAC_PEPPER_V1 = 'h'.repeat(48);
    process.env.EMAIL_CODE_ENC_KEY_V1 = 'e'.repeat(32);
    assert.equal(emailSleutelsGereed(), true);

    const code = genereerEmailCode6();
    const { codeHash, keyVersion } = berekenEmailCodeHash({ userId: 'u1', transactieId: 'tx1', code });
    assert.equal(keyVersion, 1);
    const { codeEnc } = versleutelEmailCode({ userId: 'u1', transactieId: 'tx1', code });

    process.env.EMAIL_CODE_HMAC_PEPPER_V2 = 'n'.repeat(48);
    process.env.EMAIL_CODE_ENC_KEY_V2 = 'k'.repeat(32);
    assert.equal(verifieerEmailCodeHash({ userId: 'u1', transactieId: 'tx1', code, verwachtHash: codeHash, keyVersion: 1 }), true);
    assert.equal(ontsleutelEmailCode({ userId: 'u1', transactieId: 'tx1', codeEnc, keyVersion: 1 }), code);
    assert.equal(ontsleutelEmailCode({ userId: 'u2', transactieId: 'tx1', codeEnc, keyVersion: 1 }), null);

    const urlTok = genereerEmailUrlToken();
    assert.equal(urlTok.length, 43);
    const iso = '2026-12-20T18:00:00.000Z';
    const { tokenHash, keyVersion: kv2 } = berekenEmailUrlTokenHash({ doel: 'ja', id: 'c1', verlooptOpIso: iso, token: urlTok });
    assert.equal(kv2, 2);
    assert.equal(verifieerEmailUrlTokenHash({ doel: 'ja', id: 'c1', verlooptOpIso: iso, token: urlTok, verwachtHash: tokenHash, keyVersion: 2 }), true);
    assert.equal(verifieerEmailUrlTokenHash({ doel: 'nee', id: 'c1', verlooptOpIso: iso, token: urlTok, verwachtHash: tokenHash, keyVersion: 2 }), false);

    assert.equal(verifieerAanmeldBindingHash('abc12345', 'abc12345'), true);
    assert.equal(verifieerAanmeldBindingHash('abc12345', 'kort'), false);
    const workerGeheim = 'w'.repeat(40);
    const sig = berekenWorkerVerzoekHmac(workerGeheim, '1766250000', '{"id":"1"}');
    assert.equal(verifieerWorkerVerzoekHmac(workerGeheim, '1766250000', '{"id":"1"}', sig), true);
    assert.equal(verifieerWorkerVerzoekHmac(workerGeheim, '1766250000', '{"id":"2"}', sig), false);

    const gefilterd = filterEmailAuditDetails({
      context: 'nieuw_apparaat',
      codeId: 'id-1',
      maskedEmail: 'p***@tarasevych.com',
      code: '123456',
      htmlBody: '<p>Таємний лист</p>',
      urlToken: urlTok,
    });
    assert.deepEqual(Object.keys(gefilterd).sort(), ['codeId', 'context', 'maskedEmail']);
  } finally {
    process.env = oud;
  }
});

export async function main(): Promise<number> {
  let fouten = 0;
  for (const t of testen) {
    try {
      await t.fn();
      console.log('  ✓ ' + t.naam);
    } catch (e) {
      fouten++;
      console.error('  ✗ ' + t.naam + ':', e);
    }
  }
  console.log((testen.length - fouten) + '/' + testen.length + ' geslaagd (adr-001-etappe1-email-bevestiging)');
  return fouten ? 1 : 0;
}
