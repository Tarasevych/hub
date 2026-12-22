/**
 * Гібридний семантичний шар пошуку (ZOEK-KENNIS-001, міграція 0365).
 *  - Локальний клієнт BYOS-ембедінгів (через `pinnedFetch` з `backend/veilig-ophalen.ts`) із детермінованим
 *    резервним векторизатором (hash + TF-IDF + триграми, 384 виміри, одинична L2-норма) без жодних хмарних викликів.
 *  - Побічна таблиця `app.zoek_vectoren` під суворим `FORCE RLS` через `inLade`.
 *  - Пошук через `pgvector` (`<=>` косинусна відстань) із прозорим JS-фолбеком по `real[]`, коли розширення відсутнє.
 *  - Reciprocal Rank Fusion (RRF) для об'єднання лексичного (`ts_rank`), триграмного та векторного ранжування.
 *  - Жорстка заборона збереження DEK-джерел ('klant', 'geheugen') на диск.
 */
import { createHash } from 'node:crypto';
import { inLade } from '../ecosysteem-koppelingen';
import { journaalSchrijf } from '../beheer-journaal';
import { pinnedFetch } from '../veilig-ophalen';
import { maskeerGeheimen } from '../../shared/geheim-patronen';
import type { Lade } from '../../shared/ruimte-scheiding';
import {
  ZOEK_BRONNEN,
  isDekZoekBron,
  isZoekBron,
  isZoekSoort,
  type ZoekBron,
  type ZoekRoute,
  type ZoekSoort,
} from '../../shared/zoek-model';
import { lichteStam, zoekNorm, zoekWoorden } from '../../shared/zoek-normalisatie';
import { trigrammen } from '../../shared/zoek-rangschikking';

export const EMBEDDING_DIM = 384;
export const LOKAAL_VECTOR_MODEL = 'lokaal-hash-tfidf-384-v1';
export const RRF_K = 60;

export type VectorModus = 'pgvector' | 'js_fallback';

export type VectorKandidaat = {
  zoekObjectId: number;
  bron: ZoekBron;
  bronId: string;
  soort: ZoekSoort;
  titel: string;
  titels: Record<string, string>;
  omschrijving: string;
  pad: string;
  route: ZoekRoute | null;
  taal: string;
  formaat: string;
  bijgewerktOp: number;
  extra: Record<string, unknown>;
  integratie: string;
  similariteit: number;
};

type Q = Parameters<Parameters<typeof inLade>[1]>[0];

type ByosClientFn = (tekst: string, opties: { url: string; model: string }) => Promise<number[] | null>;
let testByosClient: ByosClientFn | null = null;
let testPgvectorOverride: boolean | null = null;
let cachedPgvector: { ok: boolean; tot: number } | null = null;

export function zetByosEmbeddingClientVoorTest(fn: ByosClientFn | null): void {
  testByosClient = fn;
}

export function zetPgvectorBeschikbaarVoorTest(ok: boolean | null): void {
  testPgvectorOverride = ok;
  cachedPgvector = null;
}

function fnv1a32(tekst: string, seed = 2166136261): number {
  let h = seed >>> 0;
  for (let i = 0; i < tekst.length; i += 1) {
    h ^= tekst.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

/**
 * Детермінований локальний генератор 384-вимірних одиничних векторів (hash-trick + TF-IDF-ваги + триграми).
 * Секрети маскуються через `maskeerGeheimen` перед векторизацією.
 */
export function lokaleHashTfidfEmbedding(ruweTekst: string, dim = EMBEDDING_DIM): number[] {
  const schoon = maskeerGeheimen(String(ruweTekst ?? '').slice(0, 20000)).tekst;
  const norm = zoekNorm(schoon, 20000);
  const vec = new Float64Array(dim);
  if (!norm) return Array.from(vec);

  const woorden = zoekWoorden(norm);
  const gewichten = new Map<string, number>();
  const voeg = (kenmerk: string, gewicht: number) => {
    gewichten.set(kenmerk, (gewichten.get(kenmerk) ?? 0) + gewicht);
  };

  for (const w of woorden) {
    if (w.length < 2) continue;
    voeg(`w:${w}`, 2.0);
    const stam = lichteStam(w);
    if (stam && stam !== w) voeg(`s:${stam}`, 1.5);
  }
  for (const tg of trigrammen(norm)) {
    voeg(`t:${tg}`, 0.85);
  }

  for (const [kenmerk, ruweTf] of gewichten) {
    const tf = 1 + Math.log(1 + ruweTf);
    const h1 = fnv1a32(kenmerk, 2166136261);
    const h2 = fnv1a32(kenmerk, 3735928559);
    const idx1 = h1 % dim;
    const idx2 = h2 % dim;
    const sign1 = (h1 & 1) === 0 ? 1 : -1;
    const sign2 = (h2 & 1) === 0 ? 1 : -1;
    vec[idx1] += sign1 * tf;
    vec[idx2] += sign2 * tf * 0.5;
  }

  let somKw = 0;
  for (let i = 0; i < dim; i += 1) somKw += vec[i] * vec[i];
  if (somKw <= 0) return Array.from(vec);
  const normFactor = 1 / Math.sqrt(somKw);
  const uit = new Array<number>(dim);
  for (let i = 0; i < dim; i += 1) {
    uit[i] = Math.fround(vec[i] * normFactor);
  }
  return uit;
}

export function cosinusSimilariteit(a: readonly number[], b: readonly number[]): number {
  const n = Math.min(a.length, b.length);
  if (n === 0) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < n; i += 1) {
    const x = Number(a[i]) || 0;
    const y = Number(b[i]) || 0;
    dot += x * y;
    na += x * x;
    nb += y * y;
  }
  if (na <= 0 || nb <= 0) return 0;
  return Math.max(-1, Math.min(1, dot / Math.sqrt(na * nb)));
}

function normalizeerVector(raw: unknown, dim = EMBEDDING_DIM): number[] | null {
  if (!Array.isArray(raw) || raw.length !== dim) return null;
  let som = 0;
  const out = new Array<number>(dim);
  for (let i = 0; i < dim; i += 1) {
    const v = Number(raw[i]);
    if (!Number.isFinite(v)) return null;
    out[i] = v;
    som += v * v;
  }
  if (som <= 0) return null;
  const inv = 1 / Math.sqrt(som);
  for (let i = 0; i < dim; i += 1) out[i] = Math.fround(out[i] * inv);
  return out;
}

export function naarPgVectorLiteral(vec: readonly number[]): string {
  return `[${vec.map((x) => (Number.isFinite(x) ? Number(x.toFixed(6)) : 0)).join(',')}]`;
}

export function parsePgVector(raw: unknown): number[] | null {
  if (Array.isArray(raw)) return normalizeerVector(raw);
  if (typeof raw === 'string') {
    const schoon = raw.trim().replace(/^\[|\]$/g, '');
    if (!schoon) return null;
    return normalizeerVector(schoon.split(',').map(Number));
  }
  return null;
}

function leesByosConfig(): { url: string; model: string } | null {
  const url = String(process.env.ZOEK_BYOS_EMBEDDING_URL || '').trim();
  if (!url) return null;
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:') return null;
    const model = String(process.env.ZOEK_BYOS_EMBEDDING_MODEL || 'nomic-embed-text').trim().slice(0, 100);
    return { url: u.toString(), model };
  } catch {
    return null;
  }
}

/**
 * Генерує вектор 384-d через налаштований локальний BYOS-кінцевий пункт (Ollama/TEI через `pinnedFetch`),
 * або повертається до детермінованого локального хеш/TF-IDF-вектора (без зовнішніх хмарних запитів).
 */
export async function genereerEmbedding(
  tekst: string,
): Promise<{ vector: number[]; model: string; viaByos: boolean }> {
  const schoon = maskeerGeheimen(String(tekst ?? '').slice(0, 20000)).tekst;
  const cfg = leesByosConfig();

  if (testByosClient && cfg) {
    try {
      const res = await testByosClient(schoon, cfg);
      const norm = normalizeerVector(res);
      if (norm) return { vector: norm, model: cfg.model, viaByos: true };
    } catch {
      /* безпечний відкат на локальний детермінований вектор */
    }
  }

  if (cfg && !testByosClient) {
    try {
      const resp = await pinnedFetch(
        cfg.url,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ model: cfg.model, input: schoon, prompt: schoon }),
        },
        4000,
        2 * 1024 * 1024,
      );
      if (resp.ok) {
        const data = (await resp.json().catch(() => null)) as {
          embedding?: unknown;
          embeddings?: unknown[];
          data?: Array<{ embedding?: unknown }>;
        } | null;
        const cand =
          data?.embedding ??
          (Array.isArray(data?.embeddings) ? data.embeddings[0] : undefined) ??
          (Array.isArray(data?.data) ? data.data[0]?.embedding : undefined);
        const norm = normalizeerVector(cand);
        if (norm) return { vector: norm, model: cfg.model, viaByos: true };
      }
    } catch {
      /* офлайн / SSRF-блокування / таймаут → детермінований локальний фолбек */
    }
  }

  return {
    vector: lokaleHashTfidfEmbedding(schoon),
    model: LOKAAL_VECTOR_MODEL,
    viaByos: false,
  };
}

export async function pgvectorBeschikbaar(q?: Q): Promise<boolean> {
  if (testPgvectorOverride !== null) return testPgvectorOverride;
  const nu = Date.now();
  if (cachedPgvector && cachedPgvector.tot > nu) return cachedPgvector.ok;
  if (!q) return false;
  try {
    const r = await q(
      `SELECT (
        EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'vector')
        AND EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_schema = 'app' AND table_name = 'zoek_vectoren' AND column_name = 'embedding_v1' AND udt_name = 'vector'
        )
      ) AS ok`,
    );
    const ok = r.rows[0]?.ok === true;
    cachedPgvector = { ok, tot: nu + 60_000 };
    return ok;
  } catch {
    return false;
  }
}

export type RrfKanaal = {
  naam: string;
  gewicht?: number;
  ids: readonly string[];
};

/**
 * Reciprocal Rank Fusion (RRF): поєднує кілька ранжованих списків ідентифікаторів.
 */
export function reciprocalRankFusion(
  kanalen: readonly RrfKanaal[],
  k = RRF_K,
): Array<{ id: string; score: number; bronnen: string[] }> {
  const scores = new Map<string, { score: number; bronnen: Set<string> }>();
  const kk = Math.max(1, k);

  for (const kanaal of kanalen) {
    const w = typeof kanaal.gewicht === 'number' && Number.isFinite(kanaal.gewicht) && kanaal.gewicht > 0 ? kanaal.gewicht : 1;
    const gezien = new Set<string>();
    let rang = 0;
    for (const id of kanaal.ids) {
      if (!id || gezien.has(id)) continue;
      gezien.add(id);
      rang += 1;
      const contrib = w / (kk + rang);
      const cur = scores.get(id) ?? { score: 0, bronnen: new Set<string>() };
      cur.score += contrib;
      cur.bronnen.add(kanaal.naam);
      scores.set(id, cur);
    }
  }

  return [...scores.entries()]
    .map(([id, v]) => ({ id, score: v.score, bronnen: [...v.bronnen] }))
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
}

export async function slaVectorOp(
  lade: Pick<Lade, 'userId' | 'ruimte'>,
  zoekObjectId: number,
  bron: ZoekBron,
  tekst: string,
): Promise<{ ok: true; model: string } | { ok: false; fout: string }> {
  if (isDekZoekBron(bron)) {
    throw new Error('ZOEK_DEK_DISK_VERBODEN');
  }
  const emb = await genereerEmbedding(tekst);
  return inLade(lade, async (q) => {
    const heeftPgv = await pgvectorBeschikbaar(q);
    if (heeftPgv) {
      await q(
        `INSERT INTO app.zoek_vectoren (zoek_object_id, user_id, ruimte, embedding_v1, model, bijgewerkt_op)
         VALUES ($1, $2, $3, $4::vector, $5, now())
         ON CONFLICT (zoek_object_id) DO UPDATE
           SET embedding_v1 = EXCLUDED.embedding_v1,
               model = EXCLUDED.model,
               bijgewerkt_op = now()`,
        [zoekObjectId, lade.userId, lade.ruimte, naarPgVectorLiteral(emb.vector), emb.model],
      );
    } else {
      await q(
        `INSERT INTO app.zoek_vectoren (zoek_object_id, user_id, ruimte, embedding_v1, model, bijgewerkt_op)
         VALUES ($1, $2, $3, $4::real[], $5, now())
         ON CONFLICT (zoek_object_id) DO UPDATE
           SET embedding_v1 = EXCLUDED.embedding_v1,
               model = EXCLUDED.model,
               bijgewerkt_op = now()`,
        [zoekObjectId, lade.userId, lade.ruimte, emb.vector, emb.model],
      );
    }
    return { ok: true as const, model: emb.model };
  });
}

export async function herbouwVectorenVoorLade(
  lade: Pick<Lade, 'userId' | 'ruimte'>,
  limiet = 250,
): Promise<{ verwerkt: number; model: string }> {
  const max = Math.max(1, Math.min(1000, Math.floor(limiet)));
  const rijen = await inLade(lade, async (q) => {
    const res = await q(
      `SELECT o.id, o.bron, o.titel, o.omschrijving, left(o.tekst, 4000) AS tekst, o.trefwoorden
         FROM app.zoek_objecten o
         LEFT JOIN app.zoek_vectoren v ON v.zoek_object_id = o.id
        WHERE o.user_id = $1
          AND o.ruimte = $2
          AND o.bron NOT IN ('klant', 'geheugen')
          AND (v.zoek_object_id IS NULL OR v.bijgewerkt_op < o.geindexeerd_op)
        ORDER BY o.bijgewerkt_op DESC
        LIMIT $3`,
      [lade.userId, lade.ruimte, max],
    );
    return res.rows;
  });

  let verwerkt = 0;
  let laatsteModel = LOKAAL_VECTOR_MODEL;
  for (const r of rijen) {
    const bron = String(r.bron || '');
    if (!isZoekBron(bron) || isDekZoekBron(bron)) continue;
    const tekst = [r.titel, r.omschrijving, r.trefwoorden, r.tekst].filter(Boolean).join('\n');
    const res = await slaVectorOp(lade, Number(r.id), bron, tekst);
    if (res.ok) {
      verwerkt += 1;
      laatsteModel = res.model;
    }
  }

  if (verwerkt > 0) {
    void journaalSchrijf({
      actie: 'owner.zoek.semantisch.opgebouwd',
      actor: lade.userId,
      service: 'hub',
      details: { ruimte: lade.ruimte, verwerkt, model: laatsteModel },
    });
  }
  return { verwerkt, model: laatsteModel };
}

export async function semantischeBurenInLaden(
  groepen: ReadonlyArray<{ lade: Lade; bronnen: readonly ZoekBron[] }>,
  queryVector: readonly number[],
  opties: { limiet?: number; minSimilariteit?: number; sluitUitBronId?: { bron: ZoekBron; bronId: string } } = {},
): Promise<{ items: VectorKandidaat[]; modus: VectorModus }> {
  const limiet = Math.max(1, Math.min(100, Number(opties.limiet) || 24));
  // P1-2 (QA-004): bij 384-d hash-embeddings ligt toevalsruis van onzinstrings rond 0.18–0.24; drempel 0.34 filtert ruis weg en behoudt echte overeenkomsten.
  const minSim = Number.isFinite(opties.minSimilariteit) ? Number(opties.minSimilariteit) : 0.34;
  const alle: VectorKandidaat[] = [];
  let gebruikteModus: VectorModus = 'js_fallback';

  for (const g of groepen) {
    const bronnen = g.bronnen.filter((b) => isZoekBron(b) && !isDekZoekBron(b));
    if (!bronnen.length) continue;

    const uit = await inLade(g.lade, async (q) => {
      const heeftPgv = await pgvectorBeschikbaar(q);
      if (heeftPgv) {
        gebruikteModus = 'pgvector';
        const res = await q(
          `SELECT o.id AS zoek_object_id, o.bron, o.bron_id, o.soort, o.titel, o.titels, o.omschrijving,
                  o.pad, o.route, o.taal, o.formaat,
                  (extract(epoch FROM o.bijgewerkt_op) * 1000)::bigint AS bijgewerkt,
                  o.extra, o.integratie,
                  (1.0 - (v.embedding_v1 <=> $3::vector))::double precision AS similariteit
             FROM app.zoek_vectoren v
             JOIN app.zoek_objecten o ON o.id = v.zoek_object_id
            WHERE v.user_id = $1
              AND v.ruimte = $2
              AND o.bron = ANY($4::text[])
            ORDER BY v.embedding_v1 <=> $3::vector ASC
            LIMIT $5`,
          [g.lade.userId, g.lade.ruimte, naarPgVectorLiteral(queryVector), bronnen, limiet * 2],
        );
        return res.rows.map((r) => ({ ...r, _sim: Number(r.similariteit || 0) }));
      }

      const res = await q(
        `SELECT o.id AS zoek_object_id, o.bron, o.bron_id, o.soort, o.titel, o.titels, o.omschrijving,
                o.pad, o.route, o.taal, o.formaat,
                (extract(epoch FROM o.bijgewerkt_op) * 1000)::bigint AS bijgewerkt,
                o.extra, o.integratie,
                v.embedding_v1
           FROM app.zoek_vectoren v
           JOIN app.zoek_objecten o ON o.id = v.zoek_object_id
          WHERE v.user_id = $1
            AND v.ruimte = $2
            AND o.bron = ANY($3::text[])
          ORDER BY v.bijgewerkt_op DESC
          LIMIT 600`,
        [g.lade.userId, g.lade.ruimte, bronnen],
      );
      return res.rows.map((r) => {
        const vec = parsePgVector(r.embedding_v1);
        return { ...r, _sim: vec ? cosinusSimilariteit(queryVector, vec) : 0 };
      });
    }).catch(() => [] as Array<Record<string, unknown>>);

    for (const r of uit) {
      const bron = String(r.bron || '') as ZoekBron;
      const bronId = String(r.bron_id || '');
      const sim = Number(r._sim || 0);
      if (!isZoekBron(bron) || isDekZoekBron(bron) || sim < minSim) continue;
      if (opties.sluitUitBronId && opties.sluitUitBronId.bron === bron && opties.sluitUitBronId.bronId === bronId) {
        continue;
      }
      alle.push({
        zoekObjectId: Number(r.zoek_object_id),
        bron,
        bronId,
        soort: (isZoekSoort(r.soort) ? r.soort : 'overig') as ZoekSoort,
        titel: String(r.titel || ''),
        titels: r.titels && typeof r.titels === 'object' ? (r.titels as Record<string, string>) : {},
        omschrijving: String(r.omschrijving || ''),
        pad: String(r.pad || ''),
        route: r.route && typeof r.route === 'object' ? (r.route as ZoekRoute) : null,
        taal: String(r.taal || ''),
        formaat: String(r.formaat || ''),
        bijgewerktOp: Number(r.bijgewerkt || 0),
        extra: r.extra && typeof r.extra === 'object' ? (r.extra as Record<string, unknown>) : {},
        integratie: String(r.integratie || ''),
        similariteit: sim,
      });
    }
  }

  alle.sort((a, b) => b.similariteit - a.similariteit || b.bijgewerktOp - a.bijgewerktOp);
  return { items: alle.slice(0, limiet), modus: gebruikteModus };
}

export function inhoudHashVoorVector(tekst: string): string {
  return createHash('sha256').update(tekst).digest('hex').slice(0, 32);
}

export const ALLE_VECTOR_BRONNEN: readonly ZoekBron[] = ZOEK_BRONNEN.filter((b) => !isDekZoekBron(b));
