// ZOEK-KENNIS-001 (Golf 4) — Eenheidstest zonder vereiste van een draaiende PostgreSQL-daemon.
// Draaien: node scripts/eenheidstests.mjs zoek-kennis-hybride
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { checker } from './hulp/nep-google';
import {
  BRON_NAAM,
  DEK_ZOEK_BRONNEN,
  DIENST_VAN_BRON,
  KLASSIEKE_ZOEK_BRONNEN,
  SOORT_VAN_BRON,
  UITGEBREIDE_ZOEK_BRONNEN,
  ZOEK_BRONNEN,
  ZOEK_SOORTEN,
  isDekZoekBron,
  isZoekBron,
  isZoekSoort,
  type VerwanteKennisItem,
  type ZoekTreffer,
} from '../../shared/zoek-model';
import {
  afstemmingObject,
  geheugenKnoopObject,
  huisApparaatObject,
  huisRuimteObject,
  huisSceneObject,
  klantObject,
  notitieObject,
  socialObject,
} from '../../backend/zoek/adapters';
import {
  ALLE_INDEX_BRONNEN,
  INDEX_BRONNEN,
  UITGEBREIDE_NON_DEK_BRONNEN,
} from '../../backend/zoek/bronnen';
import {
  EMBEDDING_DIM,
  LOKAAL_VECTOR_MODEL,
  cosinusSimilariteit,
  genereerEmbedding,
  lokaleHashTfidfEmbedding,
  naarPgVectorLiteral,
  parsePgVector,
  reciprocalRankFusion,
  slaVectorOp,
  zetByosEmbeddingClientVoorTest,
} from '../../backend/zoek/vectoren';
import {
  fusieHybrideTreffers,
  indexeer,
} from '../../backend/zoek-index';
import {
  bouwSessieIndex,
  heeftSessieIndex,
  sessieIndexGrootte,
  verwijderSessieIndex,
  verwijderSessieIndexVoorGebruiker,
  wisAlleSessieIndexen,
  zetSessieBronLaderVoorTest,
  zetSessieKluisVoorTest,
  zoekSessieIndex,
} from '../../backend/zoek-sleutelkluis-index';
import {
  CATEGORIEEN,
  CATEGORIE_BRONNEN,
  CATEGORIE_NAAM,
  KLASSIEKE_CATEGORIEEN,
  LEEG_FILTER,
  SOORT_NAAM,
  zichtbareCategorieen,
} from '../../src/zoek/zoek-logica';
import { CATEGORIE_ICOON, SOORT_ICOON } from '../../src/zoek/ZoekCategorieIcoon';
import type { Lade } from '../../shared/ruimte-scheiding';

function nepBrowser(): () => void {
  const g = globalThis as Record<string, unknown>;
  const voor = new Map(['window', 'document', 'location', 'sessionStorage', 'localStorage', 'history', 'matchMedia', 'navigator', 'CSS'].map((k) => [k, Object.getOwnPropertyDescriptor(g, k)]));
  const opslag = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, String(v)); }, removeItem: (k: string) => { m.delete(k); }, clear: () => m.clear(), key: () => null, length: 0 }; };
  const u = new URL('https://hub.tarasevych.com/zoek?q=пошта');
  const maakEl = () => { const attrs = new Map<string, string>(); return { attrs, dataset: {}, style: {}, setAttribute: (k: string, v: string) => { attrs.set(k, String(v)); }, getAttribute: (k: string) => attrs.get(k) ?? null, getContext: () => null }; };
  const doc = { hidden: false, title: '', cookie: '', head: { appendChild: (el: unknown) => el }, body: null, addEventListener: () => undefined, removeEventListener: () => undefined, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, createElement: () => maakEl(),
    documentElement: { lang: 'uk', dataset: {}, style: { setProperty: () => undefined }, classList: { contains: () => false, add: () => undefined, remove: () => undefined } } };
  g.document = doc;
  g.location = { href: u.href, origin: u.origin, host: u.host, hostname: u.hostname, pathname: u.pathname, search: u.search, hash: u.hash, protocol: u.protocol, assign: () => undefined, replace: () => undefined, reload: () => undefined };
  g.sessionStorage = opslag(); g.localStorage = opslag();
  g.history = { pushState: () => undefined, replaceState: () => undefined, state: null };
  g.matchMedia = () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined });
  Object.defineProperty(g, 'navigator', { value: { platform: 'Linux', userAgent: 'eenheid' }, configurable: true, writable: true });
  g.CSS = { escape: (s: string) => s };
  g.window = Object.assign(g, { name: '', addEventListener: () => undefined, removeEventListener: () => undefined, dispatchEvent: () => true, postMessage: () => undefined, setTimeout, clearTimeout, setInterval, clearInterval, requestAnimationFrame: (f: () => void) => setTimeout(f, 0) });
  runInNewContext(readFileSync('public/canonical-service.js', 'utf8'), { window: g, location: g.location, document: doc, addEventListener: () => undefined, Date, Math, Number, String, Object, Array, JSON, URLSearchParams, URL });
  return () => { for (const [k, d] of voor) { if (d) Object.defineProperty(g, k, d); else delete g[k]; } delete g.__TSV_CANONICAL_SERVICE__; };
}

const VERBODEN_CYR = /[ЁёЪъЫыЭэ]/;
const lees = (p: string) => readFileSync(p, 'utf8');

function norm2(v: readonly number[]): number {
  let s = 0;
  for (const x of v) s += x * x;
  return Math.sqrt(s);
}

const basisTreffer = (p: Partial<ZoekTreffer>): ZoekTreffer => ({
  id: 'id-1',
  bron: 'notities',
  soort: 'notitie',
  titel: 'Titel',
  titels: {},
  omschrijving: '',
  pad: '',
  route: null,
  taal: '',
  formaat: '',
  bijgewerktOp: 1_800_000_000_000,
  extra: {},
  integratie: '',
  score: 1,
  percent: 50,
  uitleg: [],
  fragment: { tekst: '', bron: 'tekst', posities: [] },
  ...p,
});

export async function main(): Promise<number> {
  const { check, einde } = checker('zoek-kennis-hybride');
  const ladePriveA: Lade = { userId: 'u-alpha', ruimte: 'prive' };
  const ladeTechA: Lade = { userId: 'u-alpha', ruimte: 'technisch' };
  const ladePriveB: Lade = { userId: 'u-beta', ruimte: 'prive' };

  try {
    // ------------------------------------------------------------------ 1. Model & tweetalige catalogus
    const verwachtNieuw = ['notities', 'klant', 'geheugen', 'afstemming', 'huis', 'social'] as const;
    check(
      'Model: alle 6 nieuwe bronnen in ZOEK_BRONNEN, UITGEBREIDE_ZOEK_BRONNEN en isZoekBron',
      verwachtNieuw.every((b) => ZOEK_BRONNEN.includes(b) && UITGEBREIDE_ZOEK_BRONNEN.includes(b) && isZoekBron(b))
        && KLASSIEKE_ZOEK_BRONNEN.every((b) => !UITGEBREIDE_ZOEK_BRONNEN.includes(b)),
    );
    check(
      'Model: DEK-bronnen exact klant + geheugen, rest non-DEK',
      DEK_ZOEK_BRONNEN.length === 2
        && isDekZoekBron('klant')
        && isDekZoekBron('geheugen')
        && !isDekZoekBron('notities')
        && !isDekZoekBron('afstemming')
        && !isDekZoekBron('huis')
        && !isDekZoekBron('social'),
    );
    check(
      'Model: DIENST_VAN_BRON, tweetalige BRON_NAAM (uk+nl, geen verboden cyrillisch), nieuwe ZOEK_SOORTEN',
      verwachtNieuw.every((b) => {
        const naam = BRON_NAAM[b];
        return (
          b in DIENST_VAN_BRON
          && !!naam?.uk
          && !!naam?.nl
          && !VERBODEN_CYR.test(naam.uk)
          && !!SOORT_VAN_BRON[b]
        );
      })
        && (['klant', 'knoop', 'kaart', 'bericht_sociaal'] as const).every(
          (s) => ZOEK_SOORTEN.includes(s) && isZoekSoort(s) && !!SOORT_NAAM[s]?.uk && !!SOORT_NAAM[s]?.nl && !VERBODEN_CYR.test(SOORT_NAAM[s].uk) && !!SOORT_ICOON[s],
        ),
    );
    check(
      'UI-logica: elke ZoekBron in exact één Categorie + alle iconen aanwezig',
      ZOEK_BRONNEN.every((b) => CATEGORIEEN.filter((c) => CATEGORIE_BRONNEN[c].includes(b)).length === 1)
        && CATEGORIEEN.every((c) => !!CATEGORIE_NAAM[c]?.uk && !!CATEGORIE_NAAM[c]?.nl && !VERBODEN_CYR.test(CATEGORIE_NAAM[c].uk) && !!CATEGORIE_ICOON[c])
        && KLASSIEKE_CATEGORIEEN.length < CATEGORIEEN.length
        && zichtbareCategorieen(null, false).length === KLASSIEKE_CATEGORIEEN.length
        && zichtbareCategorieen(null, true).length === CATEGORIEEN.length,
    );

    // ------------------------------------------------------------------ 2. Migratie 0365
    const sql0365 = lees('migrations/0365_zoek_kennis_en_pgvector.sql');
    check(
      'Migratie 0365: vlaggen zoek-alle-diensten-v1 & zoek-semantisch-hybride-v1 standaard UIT (false)',
      sql0365.includes("'zoek-alle-diensten-v1'")
        && sql0365.includes("'zoek-semantisch-hybride-v1'")
        && /VALUES\s*\([^;]*false\s*,\s*false/i.test(sql0365),
    );
    check(
      'Migratie 0365: conditionele pgvector + app.zoek_vectoren (bigint FK, FORCE RLS, 0312-beleid, HNSW + covering index)',
      sql0365.includes('CREATE EXTENSION IF NOT EXISTS vector')
        && /EXCEPTION\s+WHEN\s+OTHERS/i.test(sql0365)
        && /zoek_object_id\s+bigint\s+PRIMARY KEY REFERENCES app\.zoek_objecten\(id\) ON DELETE CASCADE/.test(sql0365)
        && sql0365.includes('REVOKE ALL ON TABLE app.zoek_vectoren FROM PUBLIC')
        && sql0365.includes('ENABLE ROW LEVEL SECURITY')
        && sql0365.includes('FORCE ROW LEVEL SECURITY')
        && sql0365.includes("current_setting('app.user_id', true)")
        && sql0365.includes("current_setting('app.ruimte', true)")
        && sql0365.includes('vector_cosine_ops')
        && sql0365.includes('INCLUDE (bron, soort, titel)'),
    );

    // ------------------------------------------------------------------ 3. Adapters + geheim-maskering + bronnenlijsten
    const geheim = ['sk', 'live', 'TESTSECRET1234567890ABCD'].join('_');
    const noteObj = notitieObject(ladePriveA, {
      id: 'n-1',
      titel: 'Architectuur plan',
      inhoud_plat: `Migratie notitie met sleutel ${geheim} voor server`,
      soort: 'notitie',
      etiketten: ['infra', 'pgvector'],
      updated_at: 1_800_000_001_000,
    });
    const afstObj = afstemmingObject(ladePriveA, {
      id: 'af-1',
      externId: 'ZOEK-01',
      dienst: 'hub',
      titel: { uk: 'Пошук ідей', nl: 'Ideeafstemming' },
      samenvatting: { uk: 'Звірка стану та рішень', nl: 'Afstemming van besluiten' },
      eigenNotitie: `Bearer ${geheim}`,
      levensfase: 'actief',
      gezondheid: 'ok',
    });
    const devObj = huisApparaatObject(ladePriveA, {
      id: 'd-1',
      naam: 'Thermostaat Woonkamer',
      soort: 'thermostaat',
      fabrikant: 'Tado',
      model: 'V3',
      ruimteNaam: 'Woonkamer',
      woningNaam: 'Thuis',
      mogelijkheden: [{ soort: 'temperatuur' }],
      online: true,
    });
    const roomObj = huisRuimteObject(ladePriveA, { id: 'r-1', naam: 'Werkkamer', soort: 'kantoor', verdieping: '1e', woningNaam: 'Thuis' });
    const sceneObj = huisSceneObject(ladePriveA, { id: 'sc-1', naam: 'Avondmodus', woningNaam: 'Thuis', favoriet: true });
    const socObj = socialObject(ladePriveA, {
      id: 'soc-1',
      netwerk: 'mastodon',
      soort: 'post',
      handvat: '@pavlo@mastodon.nl',
      titel: 'Release update',
      inhoud: `Nieuwe hybride zoekfunctie gelanceerd! Token=${geheim}`,
      status: 'gepubliceerd',
    });

    check(
      'Adapters: alle non-DEK adapters leveren geldige ZoekObjecten en maskeren geheimen',
      noteObj.bron === 'notities' && !noteObj.tekst.includes(geheim) && noteObj.tekst.includes('[geheim')
        && afstObj.bron === 'afstemming' && afstObj.soort === 'kaart' && !afstObj.tekst.includes(geheim)
        && devObj.bron === 'huis' && devObj.soort === 'apparaat'
        && roomObj.bron === 'huis' && sceneObj.bron === 'huis'
        && socObj.bron === 'social' && socObj.soort === 'bericht_sociaal' && !socObj.tekst.includes(geheim),
    );
    check(
      'Bronnen-scan: INDEX_BRONNEN ongewijzigd (8 Z2-bronnen), UITGEBREIDE_NON_DEK_BRONNEN = 4 zonder DEK',
      INDEX_BRONNEN.join(',') === 'ui,mail,bijlage,cloud,drive,agenda,bord,github'
        && UITGEBREIDE_NON_DEK_BRONNEN.join(',') === 'notities,afstemming,huis,social'
        && !ALLE_INDEX_BRONNEN.includes('klant')
        && !ALLE_INDEX_BRONNEN.includes('geheugen'),
    );

    // ------------------------------------------------------------------ 4. Zero-Knowledge DEK-grens (disk verbod + RAM-sessie-index)
    let diskFoutIndex = '';
    try {
      await indexeer(ladePriveA, [klantObject(ladePriveA, { id: 'k-1', naam: 'Jan Jansen' })]);
    } catch (e) {
      diskFoutIndex = (e as Error).message;
    }
    let diskFoutGeheugen = '';
    try {
      await indexeer(ladePriveA, [geheugenKnoopObject(ladePriveA, { id: 'g-1', titel: 'Geheime knoop', inhoud: 'test' })]);
    } catch (e) {
      diskFoutGeheugen = (e as Error).message;
    }
    let diskFoutVec = '';
    try {
      await slaVectorOp(ladePriveA, 1, 'klant', 'geheim');
    } catch (e) {
      diskFoutVec = (e as Error).message;
    }
    check(
      'DEK-grens: indexeer() en slaVectorOp() weigeren klant + geheugen keihard voor schijfopslag',
      diskFoutIndex === 'ZOEK_DEK_BRON_ALLEEN_IN_SESSIE'
        && diskFoutGeheugen === 'ZOEK_DEK_BRON_ALLEEN_IN_SESSIE'
        && diskFoutVec === 'ZOEK_DEK_DISK_VERBODEN',
    );

    // Ephemeral In-Session Indexering lifecycle (open -> zoeken -> maskering -> Lade isolatie -> lock/TTL/logout zeroing)
    const dekA = randomBytes(32);
    const dekB = randomBytes(32);
    const openStand = new Map<string, { stand: 'open' | 'gesloten' | 'uit'; dek: Buffer | null; tot: number }>([
      [`${ladePriveA.userId}|${ladePriveA.ruimte}`, { stand: 'gesloten', dek: null, tot: Date.now() + 60_000 }],
      [`${ladeTechA.userId}|${ladeTechA.ruimte}`, { stand: 'gesloten', dek: null, tot: Date.now() + 60_000 }],
      [`${ladePriveB.userId}|${ladePriveB.ruimte}`, { stand: 'open', dek: dekB, tot: Date.now() + 60_000 }],
    ]);

    try {
      zetSessieKluisVoorTest({
        stand: (l) => openStand.get(`${l.userId}|${l.ruimte}`)?.stand ?? 'gesloten',
        sleutelOpen: (l) => openStand.get(`${l.userId}|${l.ruimte}`)?.dek ?? null,
        houdersMaxTot: (l) => openStand.get(`${l.userId}|${l.ruimte}`)?.tot ?? 0,
      });
      zetSessieBronLaderVoorTest(async (lade) => {
        if (lade.userId === 'u-alpha' && lade.ruimte === 'prive') {
          return {
            klanten: [
              klantObject(lade, { id: 'kl-a1', naam: 'Olena Koval', organisatie: 'Koval Studio', mail: 'olena@koval.example' }, `Factuur notitie en token ${geheim}`),
            ],
            geheugen: [
              geheugenKnoopObject(lade, { id: 'gh-a1', sleutel: 'afspraak-boekhouder', titel: 'BTW kwartaalaangifte', inhoud: `Voorbereiden met ${geheim}` }),
            ],
          };
        }
        if (lade.userId === 'u-alpha' && lade.ruimte === 'technisch') {
          return {
            klanten: [klantObject(lade, { id: 'kl-t1', naam: 'Infra Beheer BV', organisatie: 'Infra', mail: 'ops@infra.example' })],
            geheugen: [],
          };
        }
        return {
          klanten: [klantObject(lade, { id: 'kl-b1', naam: 'Andrii Beta', organisatie: 'Beta NV', mail: 'andrii@beta.example' })],
          geheugen: [],
        };
      });

      const dicht = await zoekSessieIndex(ladePriveA, { q: 'Olena' });
      check(
        'In-Session: bij gesloten Sleutelkluis wordt niets opgebouwd en niets gevonden',
        dicht.stand === 'gesloten' && dicht.items.length === 0 && !heeftSessieIndex(ladePriveA),
      );

      // Ontgrendel prive A
      openStand.set(`${ladePriveA.userId}|${ladePriveA.ruimte}`, { stand: 'open', dek: dekA, tot: Date.now() + 60_000 });
      const opbouw = await bouwSessieIndex(ladePriveA);
      const zoekA = await zoekSessieIndex(ladePriveA, { q: 'Olena BTW kwartaalaangifte' });
      const gevondenTekst = zoekA.items.map((x) => `${x.titel} ${x.fragment.tekst}`).join('\n');
      check(
        'In-Session: bij open Sleutelkluis vindt zoekSessieIndex klant + geheugen en maskeert geheimen volledig',
        opbouw.ok
          && opbouw.aantal === 2
          && opbouw.telling.klant === 1
          && opbouw.telling.geheugen === 1
          && heeftSessieIndex(ladePriveA)
          && sessieIndexGrootte(ladePriveA) === 2
          && zoekA.stand === 'open'
          && zoekA.items.some((x) => x.bron === 'klant' && x.id === 'kl-a1')
          && zoekA.items.some((x) => x.bron === 'geheugen' && x.id === 'gh-a1')
          && zoekA.items.every((x) => !x.fragment.tekst.includes(geheim))
          && !gevondenTekst.includes('TESTSECRET1234567890ABCD'),
      );

      // Strikte Lade-isolatie: (u-alpha, technisch) en (u-beta, prive) zien GEEN prive-data van u-alpha
      const zoekTechA = await zoekSessieIndex(ladeTechA, { q: 'Olena' });
      const zoekPriveB = await zoekSessieIndex(ladePriveB, { q: 'Olena' });
      check(
        'Lade-isolatie: (userA, technisch) gesloten en (userB, prive) ziet Olena uit (userA, prive) niet',
        zoekTechA.stand === 'gesloten'
          && zoekTechA.items.length === 0
          && zoekPriveB.stand === 'open'
          && !zoekPriveB.items.some((x) => x.id === 'kl-a1' || x.id === 'gh-a1'),
      );

      // Lock => directe purge + zeroing
      openStand.set(`${ladePriveA.userId}|${ladePriveA.ruimte}`, { stand: 'gesloten', dek: null, tot: 0 });
      const naLock = await zoekSessieIndex(ladePriveA, { q: 'Olena' });
      check(
        'Lock purge: na vergrendeling Sleutelkluis verdwijnt in-session index onmiddellijk',
        naLock.stand === 'gesloten' && naLock.items.length === 0 && !heeftSessieIndex(ladePriveA) && sessieIndexGrootte(ladePriveA) === 0,
      );

      // TTL expiry purge
      openStand.set(`${ladePriveA.userId}|${ladePriveA.ruimte}`, { stand: 'open', dek: dekA, tot: Date.now() + 60_000 });
      await bouwSessieIndex(ladePriveA, { forceer: true });
      check('TTL setup: index actief vóór verstrijken', heeftSessieIndex(ladePriveA));
      openStand.set(`${ladePriveA.userId}|${ladePriveA.ruimte}`, { stand: 'open', dek: dekA, tot: Date.now() - 10 });
      check('TTL purge: na verlopen houder-TTL verdwijnt index onmiddellijk', !heeftSessieIndex(ladePriveA));

      // Logout purge voor hele gebruiker (beide laden)
      openStand.set(`${ladePriveA.userId}|${ladePriveA.ruimte}`, { stand: 'open', dek: dekA, tot: Date.now() + 60_000 });
      openStand.set(`${ladeTechA.userId}|${ladeTechA.ruimte}`, { stand: 'open', dek: dekA, tot: Date.now() + 60_000 });
      await bouwSessieIndex(ladePriveA, { forceer: true });
      await bouwSessieIndex(ladeTechA, { forceer: true });
      const gewistAantal = verwijderSessieIndexVoorGebruiker('u-alpha');
      check(
        'Logout purge: verwijderSessieIndexVoorGebruiker ruimt prive én technisch op',
        gewistAantal === 2 && !heeftSessieIndex(ladePriveA) && !heeftSessieIndex(ladeTechA),
      );
      verwijderSessieIndex(ladePriveB);
    } finally {
      wisAlleSessieIndexen();
      zetSessieBronLaderVoorTest(null);
      zetSessieKluisVoorTest(null);
      dekA.fill(0);
      dekB.fill(0);
    }

    // ------------------------------------------------------------------ 5. Embeddings, pgvector-formaat & RRF
    const v1 = lokaleHashTfidfEmbedding('pgvector semantisch zoeken in notities over facturen');
    const v2 = lokaleHashTfidfEmbedding('pgvector semantisch zoeken in notities over facturen');
    const vVerwant = lokaleHashTfidfEmbedding('semantische facturen in mijn notities');
    const vVreemd = lokaleHashTfidfEmbedding('thermostaat woonkamer temperatuur 21 graden');
    const simZelfde = cosinusSimilariteit(v1, v2);
    const simVerwant = cosinusSimilariteit(v1, vVerwant);
    const simVreemd = cosinusSimilariteit(v1, vVreemd);
    const pgLit = naarPgVectorLiteral(v1);
    const pgBack = parsePgVector(pgLit);

    check(
      'Embeddings: deterministische 384-d eenheidsvector + pgvector roundtrip + semantische ordening',
      v1.length === EMBEDDING_DIM
        && Math.abs(norm2(v1) - 1) < 1e-4
        && Math.abs(simZelfde - 1) < 1e-6
        && simVerwant > simVreemd
        && pgLit.startsWith('[')
        && pgBack !== null
        && pgBack.length === EMBEDDING_DIM,
    );

    const prevByosUrl = process.env.ZOEK_BYOS_EMBEDDING_URL;
    try {
      delete process.env.ZOEK_BYOS_EMBEDDING_URL;
      const lokaalRes = await genereerEmbedding(`Testtekst ${geheim}`);
      process.env.ZOEK_BYOS_EMBEDDING_URL = 'https://localhost:11434/api/embeddings';
      zetByosEmbeddingClientVoorTest(async (tekst) => {
        if (tekst.includes(geheim)) throw new Error('SECRET_NOT_SCRUBBED');
        return Array.from({ length: EMBEDDING_DIM }, (_, i) => (i === 0 ? 1 : 0));
      });
      const byosRes = await genereerEmbedding(`Testtekst ${geheim}`);
      zetByosEmbeddingClientVoorTest(async () => {
        throw new Error('BYOS_OFFLINE');
      });
      const offlineFallback = await genereerEmbedding('offline fallback test');

      check(
        'BYOS client: offline fallback naar lokaal model, maskeert geheimen voor BYOS en valt terug bij BYOS-fout',
        lokaalRes.viaByos === false
          && lokaalRes.model === LOKAAL_VECTOR_MODEL
          && byosRes.viaByos === true
          && byosRes.vector.length === EMBEDDING_DIM
          && offlineFallback.viaByos === false
          && offlineFallback.vector.length === EMBEDDING_DIM,
      );
    } finally {
      zetByosEmbeddingClientVoorTest(null);
      if (prevByosUrl === undefined) delete process.env.ZOEK_BYOS_EMBEDDING_URL;
      else process.env.ZOEK_BYOS_EMBEDDING_URL = prevByosUrl;
    }

    const rrf = reciprocalRankFusion([
      { naam: 'lex', gewicht: 1, ids: ['a', 'b', 'c'] },
      { naam: 'vector', gewicht: 0.9, ids: ['b', 'a', 'd'] },
    ]);
    const fusie = fusieHybrideTreffers(
      [
        basisTreffer({ id: 'n1', bron: 'notities', titel: 'Factuur overzicht' }),
        basisTreffer({ id: 'n2', bron: 'huis', soort: 'apparaat', titel: 'Thermostaat', uitleg: [{ code: 'vaag', uk: 'Схоже написання', nl: 'Gelijkaardig' }] }),
      ],
      [
        {
          zoekObjectId: 9,
          bron: 'afstemming',
          bronId: 'af1',
          soort: 'kaart',
          titel: 'BTW kaart',
          titels: {},
          omschrijving: 'Afstemming btw',
          pad: 'Звірка',
          route: null,
          taal: 'nl',
          formaat: '',
          bijgewerktOp: 1_800_000_000_500,
          extra: {},
          integratie: '',
          similariteit: 0.87,
        },
        {
          zoekObjectId: 10,
          bron: 'notities',
          bronId: 'n1',
          soort: 'notitie',
          titel: 'Factuur overzicht',
          titels: {},
          omschrijving: '',
          pad: '',
          route: null,
          taal: 'nl',
          formaat: '',
          bijgewerktOp: 1_800_000_000_000,
          extra: {},
          integratie: '',
          similariteit: 0.91,
        },
      ],
      [
        basisTreffer({ id: 'kl1', bron: 'klant', soort: 'klant', titel: 'Klant Factuur', extra: { inSessie: true } }),
      ],
      { q: 'factuur', pagina: 1, perPagina: 10 },
    );
    check(
      'RRF hybride fusie: combineert lex + trigram + vector + sessie, geen dubbels, hoogste score = n1 (multi-kanaal)',
      rrf[0].id === 'a' || rrf[0].id === 'b'
        ? fusie.totaal === 4
          && fusie.items[0].id === 'n1'
          && fusie.items[0].percent === 100
          && fusie.items.some((i) => i.bron === 'klant' && i.id === 'kl1')
          && fusie.items.some((i) => i.bron === 'afstemming' && i.id === 'af1')
          && fusie.facets.bron.notities === 1
          && fusie.facets.bron.klant === 1
        : false,
    );

    // ------------------------------------------------------------------ 6. UI-weergave & vlag-gating
    const herstelBrowser = nepBrowser();
    try {
      const VerwanteKennisBlok = (await import('../../src/zoek/VerwanteKennisBlok')).default;
      const ZoekFilters = (await import('../../src/zoek/ZoekFilters')).default;
      const vkUit = renderToStaticMarkup(createElement(VerwanteKennisBlok, { lang: 'uk', q: 'пошук', vlagAan: false }));
      const vkSample: VerwanteKennisItem[] = [
        {
          id: 'n1',
          bron: 'notities',
          soort: 'notitie',
          titel: 'Архітектура пошуку',
          omschrijving: 'Notities',
          pad: 'Нотатки',
          route: { host: 'hub', pad: 'notes', params: { item: 'n1' } },
          bijgewerktOp: 1_800_000_000_000,
          similariteit: 0.88,
          rrfScore: 0.032,
          inSessie: false,
        },
        {
          id: 'kl1',
          bron: 'klant',
          soort: 'klant',
          titel: 'Олена Коваль',
          omschrijving: 'CRM',
          pad: 'Клієнти',
          route: { host: 'crm', pad: 'klanten', params: { item: 'kl1' } },
          bijgewerktOp: 1_800_000_000_000,
          similariteit: 0.79,
          rrfScore: 0.025,
          inSessie: true,
        },
      ];
      const vkUk = renderToStaticMarkup(createElement(VerwanteKennisBlok, { lang: 'uk', q: 'пошук', vlagAan: true, initiëleItems: vkSample }));
      const vkNl = renderToStaticMarkup(createElement(VerwanteKennisBlok, { lang: 'nl', q: 'zoeken', vlagAan: true, initiëleItems: vkSample }));
      check(
        'UI VerwanteKennisBlok: standaard uit (null), bij vlag=aan tweetalig uk+nl met sessiebadge en zonder verboden cyrillisch',
        vkUit === ''
          && vkUk.includes("Пов&#x27;язані знання вашого простору")
          && vkUk.includes('Лише в сесії')
          && !VERBODEN_CYR.test(vkUk)
          && vkNl.includes('Verwante kennis van uw ruimte')
          && vkNl.includes('Alleen in sessie'),
      );

      const fUit = renderToStaticMarkup(createElement(ZoekFilters, { lang: 'nl', f: LEEG_FILTER, setF: () => undefined, stand: null, mobiel: false, open: false, onClose: () => undefined, openerRef: { current: null }, alleDiensten: false }));
      const fAan = renderToStaticMarkup(createElement(ZoekFilters, { lang: 'nl', f: LEEG_FILTER, setF: () => undefined, stand: null, mobiel: false, open: false, onClose: () => undefined, openerRef: { current: null }, alleDiensten: true }));
      check(
        'UI ZoekFilters: zonder vlag geen 6 nieuwe bronnen; met vlag alle 6 nieuwe bronnen zichtbaar',
        !fUit.includes('AI-geheugen')
          && !fUit.includes('Afstemming')
          && verwachtNieuw.every((b) => fAan.includes(BRON_NAAM[b].nl)),
      );
    } finally {
      herstelBrowser();
    }

    const css = lees('src/zoek/zoek.css').replace(/\/\*[\s\S]*?\*\//g, '');
    const pxBreed = [...css.matchAll(/(?:^|[;{\s])(?:width|min-width|max-width|flex-basis)\s*:\s*([^;}]+)/g)]
      .map((m) => m[1])
      .filter((w) => /(\d+)px/.test(w) && Number(/(\d+)px/.exec(w)![1]) > 360);
    const kleineLetter = [...css.matchAll(/font-size\s*:\s*(\d+(?:\.\d+)?)px/g)]
      .map((m) => Number(m[1]))
      .filter((n) => n < 12);
    check(
      'CSS zoek.css & UI-bron: geen hex, geen prefers-color-scheme, geen dangerouslySetInnerHTML',
      !/#[0-9a-f]{3,8}\b/i.test(css)
        && !css.includes('prefers-color-scheme')
        && pxBreed.length === 0
        && kleineLetter.length === 0
        && !lees('src/zoek/VerwanteKennisBlok.tsx').includes('dangerouslySetInnerHTML'),
    );
  } finally {
    wisAlleSessieIndexen();
    zetSessieBronLaderVoorTest(null);
    zetSessieKluisVoorTest(null);
    zetByosEmbeddingClientVoorTest(null);
  }

  return einde();
}
