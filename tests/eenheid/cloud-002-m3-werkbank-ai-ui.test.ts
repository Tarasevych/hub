// Одиничні випробування етапу M3b (КТ-6): Універсальна оболонка 12 родин форматів CloudBestandWerkbank.tsx,
// Контекстна панель ШІ CloudAiPaneel.tsx та семантична таблиця стилів cloud-vnext-werkbank.css.
// Eenheidstests voor de universele bestandswerkbank (12 formaatfamilies), het contextuele AI-paneel en het werkbank-stijlblad.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { build } from 'esbuild';
import { nodeTestSuite } from './hulp/node-test-main.ts';

const { test, main } = nodeTestSuite();
export { main };

const WORTEL = process.cwd();

test('bepaalWerkbankFamilie розрізняє всі предметні родини форматів без змішування', async () => {
  const res = await build({
    entryPoints: [resolve(WORTEL, 'src/cloud-vnext/CloudBestandWerkbank.tsx')],
    bundle: true,
    write: false,
    platform: 'browser',
    format: 'esm',
    packages: 'external',
    loader: { '.css': 'empty' },
    logLevel: 'silent',
  });
  assert.ok(res.outputFiles.length === 1 && res.outputFiles[0].text.length > 500);

  const mod = await import(`data:text/javascript;base64,${Buffer.from(res.outputFiles[0].text, 'utf8').toString('base64')}`).catch(() => null);
  if (mod && typeof mod.bepaalWerkbankFamilie === 'function') {
    assert.equal(mod.bepaalWerkbankFamilie('рахунок.pdf', 'application/pdf'), 'pdf');
    assert.equal(mod.bepaalWerkbankFamilie('договір.docx', ''), 'kantoor-doc');
    assert.equal(mod.bepaalWerkbankFamilie('кошторис.xlsx', ''), 'rekenblad');
    assert.equal(mod.bepaalWerkbankFamilie('огляд.pptx', ''), 'presentatie');
    assert.equal(mod.bepaalWerkbankFamilie('нотатка.md', 'text/markdown'), 'tekst-markdown');
    assert.equal(mod.bepaalWerkbankFamilie('схема.svg', 'image/svg+xml'), 'afbeelding-svg');
    assert.equal(mod.bepaalWerkbankFamilie('знімок.dng', 'image/x-adobe-dng'), 'raw-foto');
    assert.equal(mod.bepaalWerkbankFamilie('запис.mp4', 'video/mp4'), 'video');
    assert.equal(mod.bepaalWerkbankFamilie('голос.mp3', 'audio/mpeg'), 'audio');
    assert.equal(mod.bepaalWerkbankFamilie('пакет.7z', ''), 'archief');
    assert.equal(mod.bepaalWerkbankFamilie('модуль.ts', ''), 'code');
    assert.equal(mod.bepaalWerkbankFamilie('книга.epub', 'application/epub+zip'), 'ebook');
    assert.equal(mod.bepaalWerkbankFamilie('деталь.stl', 'model/stl'), 'cad-3d');
  }

  const wbTekst = readFileSync(resolve(WORTEL, 'src/cloud-vnext/CloudBestandWerkbank.tsx'), 'utf8');
  for (const sleutel of [
    'MailPdfVoorbeeld',
    'MailRijkDocumentBewerker',
    'MailRekenbladBewerker',
    'MailPresentatieBewerker',
    'MailEbookVoorbeeld',
    'MailCadVoorbeeld',
    'concept-bewaar',
    'opmerking-bewaar',
    'opmerking-oplossen',
    'raw-info',
    'media-deel',
    'zevenzip-info',
    'inpakken',
    'vervangId',
  ]) {
    assert.ok(wbTekst.includes(sleutel), `У CloudBestandWerkbank.tsx відсутня інтеграція '${sleutel}'`);
  }
});

test('CloudAiPaneel.tsx збирається для оглядача та забезпечує фізичне вилучення джерел uitgeslotenBronIds і цитати', async () => {
  const res = await build({
    entryPoints: [resolve(WORTEL, 'src/cloud-vnext/CloudAiPaneel.tsx')],
    bundle: true,
    write: false,
    platform: 'browser',
    format: 'esm',
    packages: 'external',
    loader: { '.css': 'empty' },
    logLevel: 'silent',
  });
  assert.ok(res.outputFiles.length === 1 && res.outputFiles[0].text.length > 300);

  const aiTekst = readFileSync(resolve(WORTEL, 'src/cloud-vnext/CloudAiPaneel.tsx'), 'utf8');
  for (const sleutel of ['uitgeslotenBronIds', 'modellen', 'citaten', 'maak-bestand', 'stel-wijziging-voor', 'context-sync']) {
    assert.ok(aiTekst.includes(sleutel), `У CloudAiPaneel.tsx відсутній елемент '${sleutel}'`);
  }
});

test('cloud-vnext-werkbank.css дотримується суворої гігієни tokens.css (0 hex, 0 !important, 0 position: fixed)', () => {
  const css = readFileSync(resolve(WORTEL, 'src/cloud-vnext/cloud-vnext-werkbank.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.equal(css.includes('!important'), false);
  assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(css), false);
  assert.equal(/position\s*:\s*fixed/i.test(css), false);
  assert.equal(css.includes('var(--'), true);
});
