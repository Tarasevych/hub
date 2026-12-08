/**
 * Транзакційна шина подій екосистеми (`app.ecosysteem_gebeurtenissen`, міграція 0366).
 * Подія завжди записується в тій самій транзакції БД, що й основна мутація, із захистом глибини ланцюга (0..5)
 * та очищенням таємниць перед збереженням.
 *
 * Transactionele gebeurtenissenbus (`app.ecosysteem_gebeurtenissen`, migratie 0366).
 */
import { randomUUID } from 'node:crypto';
import { parseMrUri, type EcosysteemRuimte } from '../shared/ecosysteem-uri';
import { maskeerGeheimen } from '../shared/geheim-patronen';
import { zonderGeheimeSleutels } from './beheer-journaal';
import { inLade } from './ecosysteem-koppelingen';

export type EcosysteemQueryFn = (sql: string, params?: unknown[]) => Promise<{ rows: any[]; rowCount: number | null }>;

export const MAX_KETEN_DIEPTE = 5;
export const MAX_POGINGEN = 5;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type GebeurtenisStatus = 'nieuw' | 'bezig' | 'afgeleverd' | 'mislukt' | 'dood';

export interface EcosysteemGebeurtenisRij {
  id: string;
  userId: string;
  ruimte: EcosysteemRuimte;
  gebeurtenisSoort: string;
  bronDienst: string;
  bronUri: string;
  payload: Record<string, unknown>;
  idempotentieSleutel: string | null;
  ketenId: string;
  diepte: number;
  status: GebeurtenisStatus;
  pogingen: number;
  volgendePogingOp: string;
  laatsteFout: string;
  aangemaaktOp: string;
  verwerktOp: string | null;
}

export interface PubliceerGebeurtenisParams {
  userId: string;
  ruimte: EcosysteemRuimte;
  gebeurtenisSoort: string;
  bronDienst: string;
  bronUri?: string;
  payload?: Record<string, unknown>;
  idempotentieSleutel?: string;
  ketenId?: string;
  diepte?: number;
}

export class GebeurtenisFout extends Error {
  constructor(
    public code: string,
    public status = 400,
    bericht?: string,
  ) {
    super(bericht ?? code);
  }
}

function schoonWaarde(v: unknown, diepte = 0): unknown {
  if (v === null || v === undefined) return v;
  if (typeof v === 'string') return maskeerGeheimen(v.slice(0, 1000)).tekst;
  if (typeof v === 'number' || typeof v === 'boolean') return v;
  if (diepte > 4) return '[genest]';
  if (Array.isArray(v)) return v.slice(0, 50).map((x) => schoonWaarde(x, diepte + 1));
  if (typeof v === 'object') {
    const schoon = zonderGeheimeSleutels(v);
    if (!schoon || typeof schoon !== 'object' || Array.isArray(schoon)) return {};
    const uit: Record<string, unknown> = {};
    for (const [k, w] of Object.entries(schoon as Record<string, unknown>).slice(0, 50)) {
      uit[String(k).slice(0, 80)] = schoonWaarde(w, diepte + 1);
    }
    return uit;
  }
  return maskeerGeheimen(String(v).slice(0, 400)).tekst;
}

export function schoonGebeurtenisPayload(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const uit = schoonWaarde(raw, 0);
  if (!uit || typeof uit !== 'object' || Array.isArray(uit)) return {};
  const tekst = JSON.stringify(uit);
  if (tekst.length > 16_000) return { afgekapt: true };
  return uit as Record<string, unknown>;
}

function naarRij(r: Record<string, unknown>): EcosysteemGebeurtenisRij {
  const iso = (v: unknown) => (v instanceof Date ? v.toISOString() : v ? String(v) : '');
  return {
    id: String(r.id),
    userId: String(r.user_id),
    ruimte: r.ruimte === 'technisch' ? 'technisch' : 'prive',
    gebeurtenisSoort: String(r.gebeurtenis_soort),
    bronDienst: String(r.bron_dienst),
    bronUri: String(r.bron_uri ?? ''),
    payload: (r.payload && typeof r.payload === 'object' && !Array.isArray(r.payload) ? r.payload : {}) as Record<string, unknown>,
    idempotentieSleutel: r.idempotentie_sleutel ? String(r.idempotentie_sleutel) : null,
    ketenId: String(r.keten_id),
    diepte: Number(r.diepte ?? 0),
    status: (['nieuw', 'bezig', 'afgeleverd', 'mislukt', 'dood'].includes(String(r.status))
      ? String(r.status)
      : 'nieuw') as GebeurtenisStatus,
    pogingen: Number(r.pogingen ?? 0),
    volgendePogingOp: iso(r.volgende_poging_op),
    laatsteFout: String(r.laatste_fout ?? ''),
    aangemaaktOp: iso(r.aangemaakt_op),
    verwerktOp: r.verwerkt_op ? iso(r.verwerkt_op) : null,
  };
}

/**
 * Публікує подію всередині поточної транзакції БД.
 * Перевіряє простір, `bron_uri` (mr://), глибину ланцюга (0..5) та очищує payload від таємниць.
 */
export async function publiceerGebeurtenis(
  q: EcosysteemQueryFn,
  params: PubliceerGebeurtenisParams,
): Promise<EcosysteemGebeurtenisRij> {
  if (!params.userId) throw new GebeurtenisFout('GEEN_GEBRUIKER', 403);
  if (params.ruimte !== 'prive' && params.ruimte !== 'technisch') {
    throw new GebeurtenisFout('RUIMTE_ONGELDIG', 400);
  }
  const soort = String(params.gebeurtenisSoort ?? '').trim().slice(0, 120);
  if (!/^[a-z0-9][a-z0-9._:-]{1,119}$/i.test(soort)) {
    throw new GebeurtenisFout('GEBEURTENIS_SOORT_ONGELDIG', 400);
  }
  const bronDienst = String(params.bronDienst ?? '').trim().toLowerCase().slice(0, 40);
  if (!/^[a-z0-9_-]{1,40}$/.test(bronDienst)) {
    throw new GebeurtenisFout('BRON_DIENST_ONGELDIG', 400);
  }
  const bronUri = String(params.bronUri ?? '').trim();
  if (bronUri) {
    const parsed = parseMrUri(bronUri);
    if (!parsed) throw new GebeurtenisFout('MR_URI_ONGELDIG', 400);
    if (parsed.ruimte !== params.ruimte) throw new GebeurtenisFout('RUIMTE_KRUIS_WEIGERING', 403);
  }
  const diepte = Number.isInteger(params.diepte) ? Number(params.diepte) : 0;
  if (diepte < 0 || diepte > MAX_KETEN_DIEPTE) {
    throw new GebeurtenisFout('LUS_DIEPTE_OVERSCHREDEN', 422);
  }
  const ketenId = params.ketenId && UUID_RE.test(params.ketenId) ? params.ketenId : randomUUID();
  const idemp = typeof params.idempotentieSleutel === 'string' && params.idempotentieSleutel.trim()
    ? params.idempotentieSleutel.trim().slice(0, 200)
    : null;
  const payload = schoonGebeurtenisPayload(params.payload);

  const res = await q(
    `INSERT INTO app.ecosysteem_gebeurtenissen (
      user_id, ruimte, gebeurtenis_soort, bron_dienst, bron_uri,
      payload, idempotentie_sleutel, keten_id, diepte
    ) VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8::uuid, $9)
    ON CONFLICT (user_id, ruimte, idempotentie_sleutel) WHERE idempotentie_sleutel IS NOT NULL
    DO NOTHING
    RETURNING *`,
    [params.userId, params.ruimte, soort, bronDienst, bronUri, JSON.stringify(payload), idemp, ketenId, diepte],
  );
  if (res.rows[0]) return naarRij(res.rows[0]);
  const bestaand = await q(
    `SELECT * FROM app.ecosysteem_gebeurtenissen
     WHERE user_id = $1 AND ruimte = $2 AND idempotentie_sleutel = $3`,
    [params.userId, params.ruimte, idemp],
  );
  if (!bestaand.rows[0]) throw new GebeurtenisFout('GEBEURTENIS_OPSLAG_MISLUKT', 500);
  return naarRij(bestaand.rows[0]);
}

export async function lijstGebeurtenissen(
  lade: { userId: string; ruimte: EcosysteemRuimte },
  opties: { soort?: string; status?: string; limit?: number } = {},
): Promise<EcosysteemGebeurtenisRij[]> {
  const limit = Math.max(1, Math.min(100, Number(opties.limit) || 40));
  return inLade(lade, async (q) => {
    const res = await q(
      `SELECT * FROM app.ecosysteem_gebeurtenissen
       WHERE user_id = $1 AND ruimte = $2
         AND ($3::text IS NULL OR gebeurtenis_soort = $3)
         AND ($4::text IS NULL OR status = $4)
       ORDER BY aangemaakt_op DESC
       LIMIT $5`,
      [lade.userId, lade.ruimte, opties.soort || null, opties.status || null, limit],
    );
    return res.rows.map(naarRij);
  });
}

export function backoffSecondenVoorPoging(pogingen: number): number {
  const p = Math.max(0, Math.min(10, Math.floor(pogingen)));
  return Math.min(3600, 15 * 2 ** p);
}

export async function claimVolgendeGebeurtenissen(
  q: EcosysteemQueryFn,
  limiet = 25,
): Promise<EcosysteemGebeurtenisRij[]> {
  const max = Math.max(1, Math.min(100, Math.floor(limiet)));
  const res = await q(
    `WITH gepakt AS (
       SELECT id FROM app.ecosysteem_gebeurtenissen
       WHERE status IN ('nieuw', 'mislukt')
         AND volgende_poging_op <= now()
       ORDER BY volgende_poging_op ASC, aangemaakt_op ASC
       LIMIT $1
       FOR UPDATE SKIP LOCKED
     )
     UPDATE app.ecosysteem_gebeurtenissen e
        SET status = 'bezig'
       FROM gepakt
      WHERE e.id = gepakt.id
     RETURNING e.*`,
    [max],
  );
  return res.rows.map(naarRij);
}

export async function markeerGebeurtenisAfgeleverd(q: EcosysteemQueryFn, id: string): Promise<void> {
  await q(
    `UPDATE app.ecosysteem_gebeurtenissen
        SET status = 'afgeleverd', verwerkt_op = now(), laatste_fout = ''
      WHERE id = $1::uuid`,
    [id],
  );
}

export async function markeerGebeurtenisMislukt(
  q: EcosysteemQueryFn,
  id: string,
  huidigePogingen: number,
  foutCode: string,
): Promise<'mislukt' | 'dood'> {
  const nieuwPogingen = Math.max(1, Math.floor(huidigePogingen) + 1);
  const dood = nieuwPogingen >= MAX_POGINGEN;
  const wachtSec = backoffSecondenVoorPoging(nieuwPogingen);
  await q(
    `UPDATE app.ecosysteem_gebeurtenissen
        SET status = $2,
            pogingen = $3,
            laatste_fout = $4,
            volgende_poging_op = now() + make_interval(secs => $5),
            verwerkt_op = CASE WHEN $2 = 'dood' THEN now() ELSE verwerkt_op END
      WHERE id = $1::uuid`,
    [id, dood ? 'dood' : 'mislukt', nieuwPogingen, String(foutCode || 'AFLEVERING_MISLUKT').slice(0, 240), wachtSec],
  );
  return dood ? 'dood' : 'mislukt';
}

export async function ruimVerlopenIdempotentieOp(q: EcosysteemQueryFn): Promise<number> {
  const res = await q('DELETE FROM app.api_idempotentie WHERE verloopt_op <= now()');
  return res.rowCount ?? 0;
}
