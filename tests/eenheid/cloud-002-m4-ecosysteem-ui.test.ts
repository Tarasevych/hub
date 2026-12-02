// Одиничні випробування етапу M4 (КТ-7 та КТ-8): робочий простір Справи ZaakWerkruimte.tsx,
// центр 7 груп служб Integraties.tsx, безпечний обмін DeelVenster.tsx, поштовий міст MailExternOpslaanDialoog.tsx
// та повна відсутність системних вікон confirm/prompt у складниках хмари.
// Eenheidstests voor ZaakWerkruimte, zeven dienstgroepen in Integraties, veilig DeelVenster en MailExternOpslaanDialoog.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { build } from 'esbuild';
import { nodeTestSuite } from './hulp/node-test-main.ts';

const { test, main } = nodeTestSuite();
export { main };

const WORTEL = process.cwd();

async function bundelVoorBrowser(relatiefPad: string): Promise<string> {
  const res = await build({
    entryPoints: [resolve(WORTEL, relatiefPad)],
    bundle: true,
    write: false,
    platform: 'browser',
    format: 'esm',
    packages: 'external',
    loader: { '.css': 'empty' },
    logLevel: 'silent',
  });
  assert.equal(res.outputFiles.length, 1);
  assert.ok(res.outputFiles[0].text.length > 300, `Зібраний пакунок ${relatiefPad} порожній`);
  return res.outputFiles[0].text;
}

test('ZaakWerkruimte.tsx збирається для оглядача та містить строки, нагадування, платежі, нотатки, підсумок ШІ й учасників справи', async () => {
  await bundelVoorBrowser('src/cloud-vnext/ZaakWerkruimte.tsx');
  const tekst = readFileSync(resolve(WORTEL, 'src/cloud-vnext/ZaakWerkruimte.tsx'), 'utf8');
  for (const sleutel of [
    'detail',
    'termijn-bewaar',
    'termijn-afvinken',
    'maak-agenda-herinnering',
    'betaling-bewaar',
    'notitie-bewaar',
    'ai-samenvatting-bewaar',
    'lid-bewaar',
  ]) {
    assert.ok(tekst.includes(sleutel), `У ZaakWerkruimte.tsx відсутній елемент '${sleutel}'`);
  }
});

test('Integraties.tsx збирається для оглядача, відображає 7 груп служб через MerkLogo, SFTP з відбитком ключа та прийом документів UA/BE', async () => {
  await bundelVoorBrowser('src/cloud-vnext/onderdelen/Integraties.tsx');
  const tekst = readFileSync(resolve(WORTEL, 'src/cloud-vnext/onderdelen/Integraties.tsx'), 'utf8');
  for (const sleutel of [
    'CLOUD_EXTERNE_DIENSTEN',
    'EXTERNE_DIENST_GROEPEN',
    'MerkLogo',
    'hostKeyFingerprint',
    'sftp-verbind',
    'officieel-document-invoer',
    'export function SleutelsChecklist',
  ]) {
    assert.ok(tekst.includes(sleutel), `У Integraties.tsx відсутній елемент '${sleutel}'`);
  }
});

test('DeelVenster.tsx та MailExternOpslaanDialoog.tsx збираються для оглядача й підтримують захищений обмін і прямий запис у Справу', async () => {
  await bundelVoorBrowser('src/cloud-vnext/DeelVenster.tsx');
  await bundelVoorBrowser('src/MailExternOpslaanDialoog.tsx');

  const deelTekst = readFileSync(resolve(WORTEL, 'src/cloud-vnext/DeelVenster.tsx'), 'utf8');
  for (const sleutel of ['gevoeligWaarschuwing', 'bevestigGevoelig', '7d', 'zaak']) {
    assert.ok(deelTekst.includes(sleutel), `У DeelVenster.tsx відсутній елемент '${sleutel}'`);
  }

  const mailTekst = readFileSync(resolve(WORTEL, 'src/MailExternOpslaanDialoog.tsx'), 'utf8');
  for (const sleutel of ['/api/owner/cloud/vnext/inkomend', 'inclusiefDoelen', 'zaakId', 'doelDienst']) {
    assert.ok(mailTekst.includes(sleutel), `У MailExternOpslaanDialoog.tsx відсутній елемент '${sleutel}'`);
  }
});

test('Оновлені складники хмари не використовують системні вікна window.confirm та window.prompt', () => {
  const paden = [
    'src/cloud/CloudBeheerM6.tsx',
    'src/cloud/CloudVerbindingCentrum.tsx',
    'src/CloudFunctioneelWeergave.tsx',
    'src/DriveBrowser.tsx',
  ];
  for (const pad of paden) {
    const inhoud = readFileSync(resolve(WORTEL, pad), 'utf8');
    assert.equal(/\bwindow\.(confirm|prompt)\s*\(/.test(inhoud), false, `Знайдено системний виклик у ${pad}`);
  }
});
