// Paginabouwer — RLS-afgedwongen databaseopslag (app.paginabouwer_*) + publieke lezers en formulierinvoer.
// Elke geauthenticeerde bewerking draait via alsGebruiker() + set_config('app.ruimte', ..., true)
// én draagt expliciete WHERE user_id = $... AND ruimte = $... voorwaarden.

import { randomBytes } from 'node:crypto';
import { getPool } from '../server/platform/pg';
import { alsGebruiker } from './ai-toestemmingen';
import type { Lade } from '../shared/ruimte-scheiding';
import { jsonbTekst } from '../shared/tekst-veilig';
import {
  PAGINABOUWER_LIMIETEN,
  normaliseerBladBoom,
  normaliseerSiteThema,
  schoonTekst,
  standaardBladBoom,
  standaardSiteThema,
  type BladBoom,
  type SiteThema,
} from '../shared/paginabouwer-model';
import {
  bouwSjabloonVoorTaal,
  maakPortaalVanWerkbladV3,
  type BouwerTaal,
} from '../shared/paginabouwer-sjablonen';
import {
  exporteerPakket,
  importeerPakket,
  type PaginabouwerPakket,
} from '../shared/paginabouwer-uitvoer';
import type { ApparaatKlasse, CanvasLayout } from '../shared/werkblad-v3-types';

type Q = (sql: string, params?: unknown[]) => Promise<{ rows: any[]; rowCount: number | null }>; // eslint-disable-line @typescript-eslint/no-explicit-any

export class PaginabouwerFout extends Error {
  readonly code: string;
  readonly status: number;
  readonly extra: Record<string, unknown>;

  constructor(
    code: string,
    status = 400,
    extra: Record<string, unknown> = {},
  ) {
    super(code);
    this.name = 'PaginabouwerFout';
    this.code = code;
    this.status = status;
    this.extra = extra;
  }
}

export type OpnameReden = 'handmatig' | 'publicatie' | 'ai' | 'voor_terugdraai' | 'portaal_koppeling';

export interface PaginabouwerRuimteRij {
  id: string;
  userId: string;
  ruimte: 'prive' | 'technisch';
  slug: string;
  titel: string;
  beschrijving: string;
  soort: 'los' | 'portaal';
  portaalWerkruimteId: string | null;
  eigenDomein: string | null;
  thema: SiteThema;
  seo: Record<string, string>;
  gepubliceerd: boolean;
  gepubliceerdOp: number | null;
  versie: number;
  aangemaaktOp: number;
  bijgewerktOp: number;
  bladenAantal?: number;
}

export interface PaginabouwerBladRij {
  id: string;
  ruimteId: string;
  padSlug: string;
  titel: string;
  isStartpagina: boolean;
  volgorde: number;
  boom: BladBoom;
  gepubliceerdeBoom: BladBoom | null;
  seo: Record<string, string>;
  versie: number;
  aangemaaktOp: number;
  bijgewerktOp: number;
}

export interface PaginabouwerOpnameRij {
  id: string;
  ruimteId: string;
  reden: OpnameReden;
  label: string;
  aangemaaktOp: number;
}

export interface PaginabouwerCollectieRij {
  id: string;
  ruimteId: string;
  slug: string;
  naam: string;
  soort: 'collectie' | 'inzendingen';
  velden: Array<{ sleutel: string; label: string; soort: string; verplicht?: boolean; opties?: string[] }>;
  aangemaaktOp: number;
  bijgewerktOp: number;
}

export interface PaginabouwerGegevenRij {
  id: string;
  collectieId: string;
  ruimteId: string;
  waarden: Record<string, unknown>;
  gepubliceerd: boolean;
  volgorde: number;
  bron: 'beheer' | 'formulier' | 'import';
  aangemaaktOp: number;
  bijgewerktOp: number;
}

export interface GeladenRuimte {
  ruimte: PaginabouwerRuimteRij;
  bladen: PaginabouwerBladRij[];
  opnamen: PaginabouwerOpnameRij[];
  collecties: PaginabouwerCollectieRij[];
  gegevens: PaginabouwerGegevenRij[];
}

export interface PubliekeSite {
  id: string;
  titel: string;
  beschrijving: string;
  slug: string;
  thema: SiteThema;
  seo: Record<string, string>;
  eigenDomein: string | null;
  gepubliceerdOp: number | null;
  bladen: Array<{
    id: string;
    padSlug: string;
    titel: string;
    isStartpagina: boolean;
    volgorde: number;
    boom: BladBoom;
    seo: Record<string, string>;
  }>;
  cmsGegevens: Record<string, Array<Record<string, unknown>>>;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,62}$/;
const PAD_SLUG_RE = /^[a-z0-9][a-z0-9-]{0,62}$/;
const COLLECTIE_SLUG_RE = /^[a-z0-9][a-z0-9_-]{1,62}$/;
const DOMEIN_RE = /^[a-z0-9.-]{3,253}$/;
const MAX_RUIMTES_PER_LADE = 30;
const MAX_OPNAMEN_PER_RUIMTE = 50;
const MAX_RIJEN_PER_COLLECTIE = 500;

const ms = (v: unknown): number => (v ? new Date(String(v)).getTime() : 0);
const msOrNull = (v: unknown): number | null => (v ? new Date(String(v)).getTime() : null);

function eisUuid(v: unknown, foutCode: string): string {
  const s = typeof v === 'string' ? v.trim() : '';
  if (!UUID_RE.test(s)) throw new PaginabouwerFout(foutCode, 400);
  return s;
}

export function eisPositiefGeheel(v: unknown, foutCode = 'VERWACHTE_VERSIE_ONGELDIG'): number {
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 1) {
    throw new PaginabouwerFout(foutCode, 400);
  }
  return v;
}

function maakSlugBasis(titel: string, voorvoegsel = 'site'): string {
  const s = titel
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 44);
  const basis = s.length >= 2 ? s : voorvoegsel;
  const suffix = randomBytes(3).toString('hex');
  return `${basis}-${suffix}`.slice(0, 63);
}

function schoonSeo(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const uit: Record<string, string> = {};
  let n = 0;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (n >= 20) break;
    if (!/^[a-zA-Z0-9_-]{1,40}$/.test(k) || k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
    if (typeof v === 'string') {
      const s = schoonTekst(v, 500);
      if (s) {
        uit[k] = s;
        n += 1;
      }
    }
  }
  return uit;
}

function schoonCollectieVelden(
  raw: unknown,
): Array<{ sleutel: string; label: string; soort: string; verplicht?: boolean; opties?: string[] }> {
  if (!Array.isArray(raw)) return [];
  const uit: Array<{ sleutel: string; label: string; soort: string; verplicht?: boolean; opties?: string[] }> = [];
  const gezien = new Set<string>();
  const geldigeSoorten = new Set(['tekst', 'email', 'telefoon', 'lang_tekst', 'keuze', 'url', 'getal']);
  for (const item of raw.slice(0, 30)) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const o = item as Record<string, unknown>;
    const sleutel = schoonTekst(o.sleutel, 40).replace(/[^a-zA-Z0-9_-]/g, '');
    const label = schoonTekst(o.label, 120);
    if (!sleutel || !label || gezien.has(sleutel)) continue;
    gezien.add(sleutel);
    const soort = typeof o.soort === 'string' && geldigeSoorten.has(o.soort) ? o.soort : 'tekst';
    const opties =
      soort === 'keuze' && Array.isArray(o.opties)
        ? o.opties.map((x) => schoonTekst(x, 80)).filter(Boolean).slice(0, 20)
        : undefined;
    uit.push({
      sleutel,
      label,
      soort,
      ...(o.verplicht === true ? { verplicht: true } : {}),
      ...(opties?.length ? { opties } : {}),
    });
  }
  return uit;
}

function schoonRijWaarden(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const uit: Record<string, unknown> = {};
  let n = 0;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (n >= 40) break;
    if (!/^[a-zA-Z0-9_-]{1,40}$/.test(k) || k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
    if (typeof v === 'string') uit[k] = schoonTekst(v, 4000);
    else if (typeof v === 'number' && Number.isFinite(v)) uit[k] = v;
    else if (typeof v === 'boolean') uit[k] = v;
    else continue;
    n += 1;
  }
  return uit;
}

function mapRuimte(r: Record<string, unknown>): PaginabouwerRuimteRij {
  return {
    id: String(r.id),
    userId: String(r.user_id),
    ruimte: r.ruimte === 'technisch' ? 'technisch' : 'prive',
    slug: String(r.slug),
    titel: String(r.titel),
    beschrijving: String(r.beschrijving || ''),
    soort: r.soort === 'portaal' ? 'portaal' : 'los',
    portaalWerkruimteId: r.portaal_werkruimte_id ? String(r.portaal_werkruimte_id) : null,
    eigenDomein: r.eigen_domein ? String(r.eigen_domein) : null,
    thema: normaliseerSiteThema(r.thema),
    seo: schoonSeo(r.seo),
    gepubliceerd: r.gepubliceerd === true,
    gepubliceerdOp: msOrNull(r.gepubliceerd_op),
    versie: Number(r.versie || 1),
    aangemaaktOp: ms(r.aangemaakt_op),
    bijgewerktOp: ms(r.bijgewerkt_op),
    ...(r.bladen_aantal !== undefined ? { bladenAantal: Number(r.bladen_aantal || 0) } : {}),
  };
}

function mapBlad(r: Record<string, unknown>): PaginabouwerBladRij {
  return {
    id: String(r.id),
    ruimteId: String(r.ruimte_id),
    padSlug: String(r.pad_slug),
    titel: String(r.titel),
    isStartpagina: r.is_startpagina === true,
    volgorde: Number(r.volgorde || 0),
    boom: normaliseerBladBoom(r.boom),
    gepubliceerdeBoom: r.gepubliceerde_boom ? normaliseerBladBoom(r.gepubliceerde_boom) : null,
    seo: schoonSeo(r.seo),
    versie: Number(r.versie || 1),
    aangemaaktOp: ms(r.aangemaakt_op),
    bijgewerktOp: ms(r.bijgewerkt_op),
  };
}

function mapOpname(r: Record<string, unknown>): PaginabouwerOpnameRij {
  return {
    id: String(r.id),
    ruimteId: String(r.ruimte_id),
    reden: (String(r.reden || 'handmatig') as OpnameReden),
    label: String(r.label || ''),
    aangemaaktOp: ms(r.aangemaakt_op),
  };
}

function mapCollectie(r: Record<string, unknown>): PaginabouwerCollectieRij {
  return {
    id: String(r.id),
    ruimteId: String(r.ruimte_id),
    slug: String(r.slug),
    naam: String(r.naam),
    soort: r.soort === 'inzendingen' ? 'inzendingen' : 'collectie',
    velden: schoonCollectieVelden(r.velden),
    aangemaaktOp: ms(r.aangemaakt_op),
    bijgewerktOp: ms(r.bijgewerkt_op),
  };
}

function mapGegeven(r: Record<string, unknown>): PaginabouwerGegevenRij {
  const bron = r.bron === 'formulier' || r.bron === 'import' ? r.bron : 'beheer';
  return {
    id: String(r.id),
    collectieId: String(r.collectie_id),
    ruimteId: String(r.ruimte_id),
    waarden: schoonRijWaarden(r.waarden),
    gepubliceerd: r.gepubliceerd !== false,
    volgorde: Number(r.volgorde || 0),
    bron,
    aangemaaktOp: ms(r.aangemaakt_op),
    bijgewerktOp: ms(r.bijgewerkt_op),
  };
}

async function inLade<T>(lade: Lade, fn: (q: Q) => Promise<T>): Promise<T> {
  return alsGebruiker(lade.userId, async (q) => {
    await q("SELECT set_config('app.ruimte', $1, true)", [lade.ruimte]);
    return fn(q);
  });
}

async function laadRuimteMetQ(q: Q, lade: Lade, ruimteId: string): Promise<GeladenRuimte> {
  const rRows = (
    await q(
      `SELECT * FROM app.paginabouwer_ruimtes
        WHERE id = $1 AND user_id = $2 AND ruimte = $3
        LIMIT 1`,
      [ruimteId, lade.userId, lade.ruimte],
    )
  ).rows;
  if (!rRows[0]) throw new PaginabouwerFout('RUIMTE_NIET_GEVONDEN', 404);
  const ruimte = mapRuimte(rRows[0]);

  const [bOut, oOut, cOut, gOut] = await Promise.all([
    q(
      `SELECT * FROM app.paginabouwer_bladen
        WHERE ruimte_id = $1 AND user_id = $2 AND ruimte = $3
        ORDER BY volgorde ASC, aangemaakt_op ASC`,
      [ruimteId, lade.userId, lade.ruimte],
    ),
    q(
      `SELECT id, ruimte_id, reden, label, aangemaakt_op
         FROM app.paginabouwer_opnamen
        WHERE ruimte_id = $1 AND user_id = $2 AND ruimte = $3
        ORDER BY aangemaakt_op DESC
        LIMIT $4`,
      [ruimteId, lade.userId, lade.ruimte, MAX_OPNAMEN_PER_RUIMTE],
    ),
    q(
      `SELECT * FROM app.paginabouwer_collecties
        WHERE ruimte_id = $1 AND user_id = $2 AND ruimte = $3
        ORDER BY aangemaakt_op ASC`,
      [ruimteId, lade.userId, lade.ruimte],
    ),
    q(
      `SELECT * FROM app.paginabouwer_gegevens
        WHERE ruimte_id = $1 AND user_id = $2 AND ruimte = $3
        ORDER BY volgorde ASC, aangemaakt_op DESC
        LIMIT 1000`,
      [ruimteId, lade.userId, lade.ruimte],
    ),
  ]);

  return {
    ruimte,
    bladen: bOut.rows.map(mapBlad),
    opnamen: oOut.rows.map(mapOpname),
    collecties: cOut.rows.map(mapCollectie),
    gegevens: gOut.rows.map(mapGegeven),
  };
}

async function maakOpnameMetQ(
  q: Q,
  lade: Lade,
  ruimteId: string,
  reden: OpnameReden,
  label: string,
): Promise<PaginabouwerOpnameRij> {
  const geladen = await laadRuimteMetQ(q, lade, ruimteId);
  const byColl = new Map<string, PaginabouwerGegevenRij[]>();
  for (const g of geladen.gegevens) {
    const arr = byColl.get(g.collectieId) ?? [];
    arr.push(g);
    byColl.set(g.collectieId, arr);
  }
  const pakket = exporteerPakket({
    titel: geladen.ruimte.titel,
    beschrijving: geladen.ruimte.beschrijving,
    slug: geladen.ruimte.slug,
    thema: geladen.ruimte.thema,
    seo: geladen.ruimte.seo,
    bladen: geladen.bladen.map((b) => ({
      padSlug: b.padSlug,
      titel: b.titel,
      isStartpagina: b.isStartpagina,
      volgorde: b.volgorde,
      boom: b.boom,
      seo: b.seo,
    })),
    collecties: geladen.collecties.map((c) => ({
      slug: c.slug,
      naam: c.naam,
      soort: c.soort,
      velden: c.velden,
      rijen: (byColl.get(c.id) ?? []).map((r) => ({
        waarden: r.waarden,
        gepubliceerd: r.gepubliceerd,
        volgorde: r.volgorde,
      })),
    })),
  });

  const ins = (
    await q(
      `INSERT INTO app.paginabouwer_opnamen (ruimte_id, user_id, ruimte, reden, label, pakket)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb)
       RETURNING id, ruimte_id, reden, label, aangemaakt_op`,
      [ruimteId, lade.userId, lade.ruimte, reden, schoonTekst(label, 160), jsonbTekst(pakket)],
    )
  ).rows[0];

  // Houd hoogstens 50 opnamen per ruimte
  await q(
    `DELETE FROM app.paginabouwer_opnamen
      WHERE ruimte_id = $1 AND user_id = $2 AND ruimte = $3
        AND id IN (
          SELECT id FROM app.paginabouwer_opnamen
           WHERE ruimte_id = $1 AND user_id = $2 AND ruimte = $3
           ORDER BY aangemaakt_op DESC
           OFFSET $4
        )`,
    [ruimteId, lade.userId, lade.ruimte, MAX_OPNAMEN_PER_RUIMTE],
  );

  return mapOpname(ins);
}

// ---------- Geauthenticeerde eigenaarsoperaties ----------

export async function lijstRuimtes(lade: Lade): Promise<PaginabouwerRuimteRij[]> {
  return inLade(lade, async (q) => {
    const { rows } = await q(
      `SELECT r.*,
              (SELECT count(*)::int FROM app.paginabouwer_bladen b
                WHERE b.ruimte_id = r.id AND b.user_id = r.user_id AND b.ruimte = r.ruimte) AS bladen_aantal
         FROM app.paginabouwer_ruimtes r
        WHERE r.user_id = $1 AND r.ruimte = $2
        ORDER BY r.bijgewerkt_op DESC`,
      [lade.userId, lade.ruimte],
    );
    return rows.map(mapRuimte);
  });
}

export async function laadRuimte(lade: Lade, ruimteId: string): Promise<GeladenRuimte> {
  const id = eisUuid(ruimteId, 'RUIMTE_ID_ONGELDIG');
  return inLade(lade, (q) => laadRuimteMetQ(q, lade, id));
}

export async function maakRuimte(
  lade: Lade,
  invoer: {
    titel?: unknown;
    beschrijving?: unknown;
    slug?: unknown;
    soort?: unknown;
    sjabloonId?: unknown;
    pakket?: unknown;
    portaalWerkruimteId?: unknown;
    werkbladLayouts?: unknown;
    hergebruikBestaand?: boolean;
    taal?: BouwerTaal;
  },
): Promise<{ geladen: GeladenRuimte; bestondAl: boolean }> {
  const taal: BouwerTaal = invoer.taal === 'uk' ? 'uk' : 'nl';
  const soort: 'los' | 'portaal' = invoer.soort === 'portaal' ? 'portaal' : 'los';
  const portaalWerkruimteId =
    typeof invoer.portaalWerkruimteId === 'string' && invoer.portaalWerkruimteId.trim()
      ? schoonTekst(invoer.portaalWerkruimteId, 120)
      : null;

  return inLade(lade, async (q) => {
    if (soort === 'portaal' && portaalWerkruimteId && invoer.hergebruikBestaand === true) {
      const bestaand = (
        await q(
          `SELECT id FROM app.paginabouwer_ruimtes
            WHERE user_id = $1 AND ruimte = $2 AND soort = 'portaal' AND portaal_werkruimte_id = $3
            ORDER BY bijgewerkt_op DESC LIMIT 1`,
          [lade.userId, lade.ruimte, portaalWerkruimteId],
        )
      ).rows[0];
      if (bestaand) {
        return { geladen: await laadRuimteMetQ(q, lade, String(bestaand.id)), bestondAl: true };
      }
    }

    const aantalRij = (
      await q(
        `SELECT count(*)::int AS n FROM app.paginabouwer_ruimtes WHERE user_id = $1 AND ruimte = $2`,
        [lade.userId, lade.ruimte],
      )
    ).rows[0];
    if (Number(aantalRij?.n || 0) >= MAX_RUIMTES_PER_LADE) {
      throw new PaginabouwerFout('RUIMTES_LIMIET_BEREIKT', 400);
    }

    let titel = schoonTekst(invoer.titel, 160);
    let beschrijving = schoonTekst(invoer.beschrijving, 500);
    let thema: SiteThema = standaardSiteThema();
    let seo: Record<string, string> = {};
    let bladenInvoer: Array<{
      padSlug: string;
      titel: string;
      isStartpagina: boolean;
      volgorde: number;
      boom: BladBoom;
      seo?: Record<string, string>;
    }> = [];
    let collectiesInvoer: Array<{
      slug: string;
      naam: string;
      soort: 'collectie' | 'inzendingen';
      velden: unknown[];
      rijen: Array<{ waarden: Record<string, unknown>; gepubliceerd: boolean; volgorde: number }>;
    }> = [];

    if (invoer.pakket !== undefined) {
      const res = importeerPakket(invoer.pakket);
      if (!res.ok) throw new PaginabouwerFout('PAKKET_ONGELDIG', 400, { fout: res.fout });
      const p = res.pakket;
      titel = titel || p.titel;
      beschrijving = beschrijving || p.beschrijving;
      thema = p.thema;
      seo = p.seo;
      bladenInvoer = p.bladen;
      collectiesInvoer = p.collecties;
    } else if (soort === 'portaal' || invoer.werkbladLayouts !== undefined) {
      const portaalNaam = titel || (taal === 'uk' ? 'Мій портал' : 'Mijn portaal');
      const conv = maakPortaalVanWerkbladV3({
        naam: portaalNaam,
        layouts:
          invoer.werkbladLayouts && typeof invoer.werkbladLayouts === 'object'
            ? (invoer.werkbladLayouts as Partial<Record<ApparaatKlasse, CanvasLayout>>)
            : {},
        taal,
      });
      titel = portaalNaam;
      thema = conv.thema;
      bladenInvoer = [
        {
          padSlug: 'start',
          titel: portaalNaam,
          isStartpagina: true,
          volgorde: 0,
          boom: conv.boom,
        },
      ];
    } else if (typeof invoer.sjabloonId === 'string' && invoer.sjabloonId.trim()) {
      const sj = bouwSjabloonVoorTaal(invoer.sjabloonId.trim(), taal);
      if (!sj) throw new PaginabouwerFout('SJABLOON_ONBEKEND', 404);
      titel = titel || sj.naam[taal];
      beschrijving = beschrijving || sj.beschrijving[taal];
      thema = sj.thema;
      bladenInvoer = sj.bladen.map((b, i) => ({
        padSlug: b.padSlug,
        titel: b.titel,
        isStartpagina: b.isStartpagina,
        volgorde: i,
        boom: b.boom,
      }));
      collectiesInvoer = sj.collecties.map((c) => ({
        slug: c.slug,
        naam: c.naam,
        soort: c.soort,
        velden: c.velden,
        rijen: c.rijen.map((r, idx) => ({ waarden: r, gepubliceerd: true, volgorde: idx })),
      }));
    } else {
      titel = titel || (taal === 'uk' ? 'Новий сайт' : 'Nieuwe site');
      bladenInvoer = [
        {
          padSlug: 'start',
          titel: taal === 'uk' ? 'Головна' : 'Start',
          isStartpagina: true,
          volgorde: 0,
          boom: standaardBladBoom(),
        },
      ];
    }

    let slug = typeof invoer.slug === 'string' && invoer.slug.trim() ? invoer.slug.trim().toLowerCase() : '';
    if (slug) {
      if (!SLUG_RE.test(slug)) throw new PaginabouwerFout('SLUG_ONGELDIG', 400);
    } else {
      slug = maakSlugBasis(titel, soort === 'portaal' ? 'portaal' : 'site');
    }

    let rRow: Record<string, unknown> | undefined;
    try {
      rRow = (
        await q(
          `INSERT INTO app.paginabouwer_ruimtes
             (user_id, ruimte, slug, titel, beschrijving, soort, portaal_werkruimte_id, thema, seo)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb)
           RETURNING *`,
          [
            lade.userId,
            lade.ruimte,
            slug,
            titel,
            beschrijving,
            soort,
            portaalWerkruimteId,
            jsonbTekst(thema),
            jsonbTekst(seo),
          ],
        )
      ).rows[0];
    } catch (err) {
      if ((err as { code?: string })?.code === '23505') {
        throw new PaginabouwerFout('SLUG_BESTAAT_AL', 409);
      }
      throw err;
    }

    const ruimteId = String(rRow!.id);

    // Zorg dat exact 1 blad startpagina is
    let heeftStart = false;
    for (let i = 0; i < bladenInvoer.length; i += 1) {
      const b = bladenInvoer[i];
      const padSlug = PAD_SLUG_RE.test(b.padSlug) ? b.padSlug : i === 0 ? 'start' : `blad-${i + 1}`;
      const isStart = b.isStartpagina && !heeftStart;
      if (isStart) heeftStart = true;
      await q(
        `INSERT INTO app.paginabouwer_bladen
           (ruimte_id, user_id, ruimte, pad_slug, titel, is_startpagina, volgorde, boom, seo)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb)`,
        [
          ruimteId,
          lade.userId,
          lade.ruimte,
          padSlug,
          schoonTekst(b.titel, 160) || padSlug,
          isStart || (!heeftStart && i === bladenInvoer.length - 1),
          i,
          jsonbTekst(normaliseerBladBoom(b.boom)),
          jsonbTekst(schoonSeo(b.seo)),
        ],
      );
      if (!heeftStart && i === bladenInvoer.length - 1) heeftStart = true;
    }

    for (const c of collectiesInvoer.slice(0, PAGINABOUWER_LIMIETEN.maxCollectiesPerRuimte)) {
      const cSlug = COLLECTIE_SLUG_RE.test(c.slug) ? c.slug : `col_${randomBytes(3).toString('hex')}`;
      let cRow: Record<string, unknown> | undefined;
      try {
        cRow = (
          await q(
            `INSERT INTO app.paginabouwer_collecties
               (ruimte_id, user_id, ruimte, slug, naam, soort, velden)
             VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)
             RETURNING id`,
            [
              ruimteId,
              lade.userId,
              lade.ruimte,
              cSlug,
              schoonTekst(c.naam, 120) || cSlug,
              c.soort === 'inzendingen' ? 'inzendingen' : 'collectie',
              jsonbTekst(schoonCollectieVelden(c.velden)),
            ],
          )
        ).rows[0];
      } catch (err) {
        if ((err as { code?: string })?.code === '23505') {
          throw new PaginabouwerFout('COLLECTIE_SLUG_BESTAAT_AL', 400);
        }
        throw err;
      }
      const collId = String(cRow!.id);
      for (const r of c.rijen.slice(0, MAX_RIJEN_PER_COLLECTIE)) {
        await q(
          `INSERT INTO app.paginabouwer_gegevens
             (collectie_id, ruimte_id, user_id, ruimte, waarden, gepubliceerd, volgorde, bron)
           VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, 'import')`,
          [
            collId,
            ruimteId,
            lade.userId,
            lade.ruimte,
            jsonbTekst(schoonRijWaarden(r.waarden)),
            r.gepubliceerd !== false,
            Math.round(Number(r.volgorde || 0)),
          ],
        );
      }
    }

    if (soort === 'portaal') {
      await maakOpnameMetQ(q, lade, ruimteId, 'portaal_koppeling', titel);
    }

    return { geladen: await laadRuimteMetQ(q, lade, ruimteId), bestondAl: false };
  });
}

export async function slaBladOp(
  lade: Lade,
  invoer: {
    ruimteId: string;
    bladId: string;
    verwachteVersie: number;
    boom?: unknown;
    titel?: unknown;
    seo?: unknown;
  },
): Promise<{ blad: PaginabouwerBladRij; ruimte: PaginabouwerRuimteRij }> {
  const ruimteId = eisUuid(invoer.ruimteId, 'RUIMTE_ID_ONGELDIG');
  const bladId = eisUuid(invoer.bladId, 'BLAD_ID_ONGELDIG');
  const verwachteVersie = eisPositiefGeheel(invoer.verwachteVersie, 'VERWACHTE_VERSIE_ONGELDIG');

  return inLade(lade, async (q) => {
    const huidigRows = (
      await q(
        `SELECT * FROM app.paginabouwer_bladen
          WHERE id = $1 AND ruimte_id = $2 AND user_id = $3 AND ruimte = $4
          FOR UPDATE`,
        [bladId, ruimteId, lade.userId, lade.ruimte],
      )
    ).rows;
    if (!huidigRows[0]) throw new PaginabouwerFout('BLAD_NIET_GEVONDEN', 404);
    const huidig = mapBlad(huidigRows[0]);

    if (huidig.versie !== verwachteVersie) {
      throw new PaginabouwerFout('VERSIE_CONFLICT', 409, {
        actueleVersie: huidig.versie,
        actueleBoom: huidig.boom,
        actueleTitel: huidig.titel,
      });
    }

    const boom = invoer.boom !== undefined ? normaliseerBladBoom(invoer.boom) : huidig.boom;
    const titel =
      typeof invoer.titel === 'string' && schoonTekst(invoer.titel, 160)
        ? schoonTekst(invoer.titel, 160)
        : huidig.titel;
    const seo = invoer.seo !== undefined ? schoonSeo(invoer.seo) : huidig.seo;

    const upd = (
      await q(
        `UPDATE app.paginabouwer_bladen
            SET boom = $5::jsonb,
                titel = $6,
                seo = $7::jsonb,
                versie = versie + 1,
                bijgewerkt_op = now()
          WHERE id = $1 AND ruimte_id = $2 AND user_id = $3 AND ruimte = $4 AND versie = $8
          RETURNING *`,
        [bladId, ruimteId, lade.userId, lade.ruimte, jsonbTekst(boom), titel, jsonbTekst(seo), verwachteVersie],
      )
    ).rows[0];

    if (!upd) {
      const vers = (
        await q(
          `SELECT * FROM app.paginabouwer_bladen WHERE id = $1 AND ruimte_id = $2 AND user_id = $3 AND ruimte = $4`,
          [bladId, ruimteId, lade.userId, lade.ruimte],
        )
      ).rows[0];
      throw new PaginabouwerFout('VERSIE_CONFLICT', 409, {
        actueleVersie: Number(vers?.versie || huidig.versie),
        actueleBoom: vers ? normaliseerBladBoom(vers.boom) : huidig.boom,
      });
    }

    const rUpd = (
      await q(
        `UPDATE app.paginabouwer_ruimtes
            SET bijgewerkt_op = now()
          WHERE id = $1 AND user_id = $2 AND ruimte = $3
          RETURNING *`,
        [ruimteId, lade.userId, lade.ruimte],
      )
    ).rows[0];

    return { blad: mapBlad(upd), ruimte: mapRuimte(rUpd) };
  });
}

export async function slaRuimteOp(
  lade: Lade,
  invoer: {
    ruimteId: string;
    verwachteVersie: number;
    titel?: unknown;
    beschrijving?: unknown;
    thema?: unknown;
    seo?: unknown;
    slug?: unknown;
  },
): Promise<PaginabouwerRuimteRij> {
  const ruimteId = eisUuid(invoer.ruimteId, 'RUIMTE_ID_ONGELDIG');
  const verwachteVersie = eisPositiefGeheel(invoer.verwachteVersie, 'VERWACHTE_VERSIE_ONGELDIG');

  return inLade(lade, async (q) => {
    const rRows = (
      await q(
        `SELECT * FROM app.paginabouwer_ruimtes
          WHERE id = $1 AND user_id = $2 AND ruimte = $3
          FOR UPDATE`,
        [ruimteId, lade.userId, lade.ruimte],
      )
    ).rows;
    if (!rRows[0]) throw new PaginabouwerFout('RUIMTE_NIET_GEVONDEN', 404);
    const huidig = mapRuimte(rRows[0]);

    if (huidig.versie !== verwachteVersie) {
      throw new PaginabouwerFout('VERSIE_CONFLICT', 409, {
        actueleVersie: huidig.versie,
        actueleThema: huidig.thema,
        actueleTitel: huidig.titel,
      });
    }

    const titel =
      typeof invoer.titel === 'string' && schoonTekst(invoer.titel, 160)
        ? schoonTekst(invoer.titel, 160)
        : huidig.titel;
    const beschrijving =
      typeof invoer.beschrijving === 'string' ? schoonTekst(invoer.beschrijving, 500) : huidig.beschrijving;
    const thema = invoer.thema !== undefined ? normaliseerSiteThema(invoer.thema) : huidig.thema;
    const seo = invoer.seo !== undefined ? schoonSeo(invoer.seo) : huidig.seo;
    let slug = huidig.slug;
    if (typeof invoer.slug === 'string' && invoer.slug.trim()) {
      const cand = invoer.slug.trim().toLowerCase();
      if (!SLUG_RE.test(cand)) throw new PaginabouwerFout('SLUG_ONGELDIG', 400);
      slug = cand;
    }

    try {
      const upd = (
        await q(
          `UPDATE app.paginabouwer_ruimtes
              SET titel = $4,
                  beschrijving = $5,
                  thema = $6::jsonb,
                  seo = $7::jsonb,
                  slug = $8,
                  versie = versie + 1,
                  bijgewerkt_op = now()
            WHERE id = $1 AND user_id = $2 AND ruimte = $3 AND versie = $9
            RETURNING *`,
          [
            ruimteId,
            lade.userId,
            lade.ruimte,
            titel,
            beschrijving,
            jsonbTekst(thema),
            jsonbTekst(seo),
            slug,
            verwachteVersie,
          ],
        )
      ).rows[0];
      if (!upd) {
        const vers = (
          await q(
            `SELECT * FROM app.paginabouwer_ruimtes WHERE id = $1 AND user_id = $2 AND ruimte = $3`,
            [ruimteId, lade.userId, lade.ruimte],
          )
        ).rows[0];
        throw new PaginabouwerFout('VERSIE_CONFLICT', 409, {
          actueleVersie: Number(vers?.versie || huidig.versie),
          actueleThema: vers ? normaliseerSiteThema(vers.thema) : huidig.thema,
          actueleTitel: vers ? String(vers.titel || huidig.titel) : huidig.titel,
        });
      }
      return mapRuimte(upd);
    } catch (err) {
      if ((err as { code?: string })?.code === '23505') {
        throw new PaginabouwerFout('SLUG_BESTAAT_AL', 409);
      }
      throw err;
    }
  });
}

export async function slaBladEnRuimteOp(
  lade: Lade,
  invoer: {
    ruimteId: string;
    bladId: string;
    verwachteVersie: number;
    ruimteVersie: number;
    boom?: unknown;
    bladTitel?: unknown;
    bladSeo?: unknown;
    titel?: unknown;
    beschrijving?: unknown;
    thema?: unknown;
    seo?: unknown;
    slug?: unknown;
  },
): Promise<{ blad: PaginabouwerBladRij; ruimte: PaginabouwerRuimteRij }> {
  const ruimteId = eisUuid(invoer.ruimteId, 'RUIMTE_ID_ONGELDIG');
  const bladId = eisUuid(invoer.bladId, 'BLAD_ID_ONGELDIG');
  const verwachteVersie = eisPositiefGeheel(invoer.verwachteVersie, 'VERWACHTE_VERSIE_ONGELDIG');
  const ruimteVersie = eisPositiefGeheel(invoer.ruimteVersie, 'VERWACHTE_VERSIE_ONGELDIG');

  return inLade(lade, async (q) => {
    const bRows = (
      await q(
        `SELECT * FROM app.paginabouwer_bladen
          WHERE id = $1 AND ruimte_id = $2 AND user_id = $3 AND ruimte = $4
          FOR UPDATE`,
        [bladId, ruimteId, lade.userId, lade.ruimte],
      )
    ).rows;
    if (!bRows[0]) throw new PaginabouwerFout('BLAD_NIET_GEVONDEN', 404);
    const huidigBlad = mapBlad(bRows[0]);

    const rRows = (
      await q(
        `SELECT * FROM app.paginabouwer_ruimtes
          WHERE id = $1 AND user_id = $2 AND ruimte = $3
          FOR UPDATE`,
        [ruimteId, lade.userId, lade.ruimte],
      )
    ).rows;
    if (!rRows[0]) throw new PaginabouwerFout('RUIMTE_NIET_GEVONDEN', 404);
    const huidigRuimte = mapRuimte(rRows[0]);

    if (huidigBlad.versie !== verwachteVersie) {
      throw new PaginabouwerFout('VERSIE_CONFLICT', 409, {
        actueleVersie: huidigBlad.versie,
        actueleBoom: huidigBlad.boom,
        actueleTitel: huidigBlad.titel,
      });
    }
    if (huidigRuimte.versie !== ruimteVersie) {
      throw new PaginabouwerFout('VERSIE_CONFLICT', 409, {
        actueleVersie: huidigRuimte.versie,
        actueleThema: huidigRuimte.thema,
        actueleTitel: huidigRuimte.titel,
      });
    }

    const boom = invoer.boom !== undefined ? normaliseerBladBoom(invoer.boom) : huidigBlad.boom;
    const bladTitel =
      typeof invoer.bladTitel === 'string' && schoonTekst(invoer.bladTitel, 160)
        ? schoonTekst(invoer.bladTitel, 160)
        : huidigBlad.titel;
    const bladSeo = invoer.bladSeo !== undefined ? schoonSeo(invoer.bladSeo) : huidigBlad.seo;

    const bUpd = (
      await q(
        `UPDATE app.paginabouwer_bladen
            SET boom = $5::jsonb,
                titel = $6,
                seo = $7::jsonb,
                versie = versie + 1,
                bijgewerkt_op = now()
          WHERE id = $1 AND ruimte_id = $2 AND user_id = $3 AND ruimte = $4 AND versie = $8
          RETURNING *`,
        [
          bladId,
          ruimteId,
          lade.userId,
          lade.ruimte,
          jsonbTekst(boom),
          bladTitel,
          jsonbTekst(bladSeo),
          verwachteVersie,
        ],
      )
    ).rows[0];
    if (!bUpd) {
      throw new PaginabouwerFout('VERSIE_CONFLICT', 409, {
        actueleVersie: huidigBlad.versie,
        actueleBoom: huidigBlad.boom,
      });
    }

    const titel =
      typeof invoer.titel === 'string' && schoonTekst(invoer.titel, 160)
        ? schoonTekst(invoer.titel, 160)
        : huidigRuimte.titel;
    const beschrijving =
      typeof invoer.beschrijving === 'string'
        ? schoonTekst(invoer.beschrijving, 500)
        : huidigRuimte.beschrijving;
    const thema = invoer.thema !== undefined ? normaliseerSiteThema(invoer.thema) : huidigRuimte.thema;
    const seo = invoer.seo !== undefined ? schoonSeo(invoer.seo) : huidigRuimte.seo;
    let slug = huidigRuimte.slug;
    if (typeof invoer.slug === 'string' && invoer.slug.trim()) {
      const cand = invoer.slug.trim().toLowerCase();
      if (!SLUG_RE.test(cand)) throw new PaginabouwerFout('SLUG_ONGELDIG', 400);
      slug = cand;
    }

    try {
      const rUpd = (
        await q(
          `UPDATE app.paginabouwer_ruimtes
              SET titel = $4,
                  beschrijving = $5,
                  thema = $6::jsonb,
                  seo = $7::jsonb,
                  slug = $8,
                  versie = versie + 1,
                  bijgewerkt_op = now()
            WHERE id = $1 AND user_id = $2 AND ruimte = $3 AND versie = $9
            RETURNING *`,
          [
            ruimteId,
            lade.userId,
            lade.ruimte,
            titel,
            beschrijving,
            jsonbTekst(thema),
            jsonbTekst(seo),
            slug,
            ruimteVersie,
          ],
        )
      ).rows[0];
      if (!rUpd) {
        throw new PaginabouwerFout('VERSIE_CONFLICT', 409, {
          actueleVersie: huidigRuimte.versie,
          actueleThema: huidigRuimte.thema,
          actueleTitel: huidigRuimte.titel,
        });
      }
      return { blad: mapBlad(bUpd), ruimte: mapRuimte(rUpd) };
    } catch (err) {
      if ((err as { code?: string })?.code === '23505') {
        throw new PaginabouwerFout('SLUG_BESTAAT_AL', 409);
      }
      throw err;
    }
  });
}

export async function bewerkBlad(
  lade: Lade,
  invoer: {
    ruimteId: string;
    actie: 'toevoegen' | 'herbenoemen' | 'volgorde' | 'verwijderen';
    bladId?: unknown;
    titel?: unknown;
    padSlug?: unknown;
    isStartpagina?: unknown;
    volgordeIds?: unknown;
    seo?: unknown;
    boom?: unknown;
  },
): Promise<{ bladen: PaginabouwerBladRij[]; blad?: PaginabouwerBladRij }> {
  const ruimteId = eisUuid(invoer.ruimteId, 'RUIMTE_ID_ONGELDIG');

  return inLade(lade, async (q) => {
    const r = (
      await q(
        `SELECT id FROM app.paginabouwer_ruimtes
          WHERE id = $1 AND user_id = $2 AND ruimte = $3
          FOR UPDATE`,
        [ruimteId, lade.userId, lade.ruimte],
      )
    ).rows[0];
    if (!r) throw new PaginabouwerFout('RUIMTE_NIET_GEVONDEN', 404);

    if (invoer.actie === 'toevoegen') {
      const cnt = (
        await q(
          `SELECT count(*)::int AS n, COALESCE(max(volgorde), -1)::int AS max_v
             FROM app.paginabouwer_bladen
            WHERE ruimte_id = $1 AND user_id = $2 AND ruimte = $3`,
          [ruimteId, lade.userId, lade.ruimte],
        )
      ).rows[0];
      if (Number(cnt?.n || 0) >= PAGINABOUWER_LIMIETEN.maxBladenPerRuimte) {
        throw new PaginabouwerFout('BLADEN_LIMIET_BEREIKT', 400);
      }
      const titel = schoonTekst(invoer.titel, 160) || `Blad ${Number(cnt?.n || 0) + 1}`;
      const padSlugRaw =
        typeof invoer.padSlug === 'string' && invoer.padSlug.trim()
          ? invoer.padSlug.trim().toLowerCase()
          : maakSlugBasis(titel, 'blad').slice(0, 48);
      if (!PAD_SLUG_RE.test(padSlugRaw)) throw new PaginabouwerFout('PAD_SLUG_ONGELDIG', 400);
      const isStart = invoer.isStartpagina === true;
      if (isStart) {
        await q(
          `UPDATE app.paginabouwer_bladen SET is_startpagina = false
            WHERE ruimte_id = $1 AND user_id = $2 AND ruimte = $3 AND is_startpagina = true`,
          [ruimteId, lade.userId, lade.ruimte],
        );
      }
      const boom = invoer.boom ? normaliseerBladBoom(invoer.boom) : standaardBladBoom();
      try {
        const ins = (
          await q(
            `INSERT INTO app.paginabouwer_bladen
               (ruimte_id, user_id, ruimte, pad_slug, titel, is_startpagina, volgorde, boom, seo)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb)
             RETURNING *`,
            [
              ruimteId,
              lade.userId,
              lade.ruimte,
              padSlugRaw,
              titel,
              isStart,
              Number(cnt?.max_v ?? -1) + 1,
              jsonbTekst(boom),
              jsonbTekst(schoonSeo(invoer.seo)),
            ],
          )
        ).rows[0];
        const alle = (
          await q(
            `SELECT * FROM app.paginabouwer_bladen
              WHERE ruimte_id = $1 AND user_id = $2 AND ruimte = $3
              ORDER BY volgorde ASC, aangemaakt_op ASC`,
            [ruimteId, lade.userId, lade.ruimte],
          )
        ).rows.map(mapBlad);
        return { bladen: alle, blad: mapBlad(ins) };
      } catch (err) {
        if ((err as { code?: string })?.code === '23505') {
          throw new PaginabouwerFout('PAD_SLUG_BESTAAT_AL', 409);
        }
        throw err;
      }
    }

    if (invoer.actie === 'herbenoemen') {
      const bladId = eisUuid(invoer.bladId, 'BLAD_ID_ONGELDIG');
      const huidig = (
        await q(
          `SELECT * FROM app.paginabouwer_bladen
            WHERE id = $1 AND ruimte_id = $2 AND user_id = $3 AND ruimte = $4`,
          [bladId, ruimteId, lade.userId, lade.ruimte],
        )
      ).rows[0];
      if (!huidig) throw new PaginabouwerFout('BLAD_NIET_GEVONDEN', 404);

      const titel =
        typeof invoer.titel === 'string' && schoonTekst(invoer.titel, 160)
          ? schoonTekst(invoer.titel, 160)
          : String(huidig.titel);
      let padSlug = String(huidig.pad_slug);
      if (typeof invoer.padSlug === 'string' && invoer.padSlug.trim()) {
        const cand = invoer.padSlug.trim().toLowerCase();
        if (!PAD_SLUG_RE.test(cand)) throw new PaginabouwerFout('PAD_SLUG_ONGELDIG', 400);
        padSlug = cand;
      }
      const seo = invoer.seo !== undefined ? schoonSeo(invoer.seo) : schoonSeo(huidig.seo);
      let isStart = Boolean(huidig.is_startpagina);
      if (invoer.isStartpagina === true && !isStart) {
        await q(
          `UPDATE app.paginabouwer_bladen SET is_startpagina = false
            WHERE ruimte_id = $1 AND user_id = $2 AND ruimte = $3 AND is_startpagina = true`,
          [ruimteId, lade.userId, lade.ruimte],
        );
        isStart = true;
      }
      try {
        const upd = (
          await q(
            `UPDATE app.paginabouwer_bladen
                SET titel = $5, pad_slug = $6, is_startpagina = $7, seo = $8::jsonb,
                    versie = versie + 1, bijgewerkt_op = now()
              WHERE id = $1 AND ruimte_id = $2 AND user_id = $3 AND ruimte = $4
              RETURNING *`,
            [bladId, ruimteId, lade.userId, lade.ruimte, titel, padSlug, isStart, jsonbTekst(seo)],
          )
        ).rows[0];
        const alle = (
          await q(
            `SELECT * FROM app.paginabouwer_bladen
              WHERE ruimte_id = $1 AND user_id = $2 AND ruimte = $3
              ORDER BY volgorde ASC, aangemaakt_op ASC`,
            [ruimteId, lade.userId, lade.ruimte],
          )
        ).rows.map(mapBlad);
        return { bladen: alle, blad: mapBlad(upd) };
      } catch (err) {
        if ((err as { code?: string })?.code === '23505') {
          throw new PaginabouwerFout('PAD_SLUG_BESTAAT_AL', 409);
        }
        throw err;
      }
    }

    if (invoer.actie === 'volgorde') {
      if (!Array.isArray(invoer.volgordeIds)) throw new PaginabouwerFout('VOLGORDE_ONGELDIG', 400);
      const ids = invoer.volgordeIds
        .filter((x): x is string => typeof x === 'string' && UUID_RE.test(x))
        .slice(0, PAGINABOUWER_LIMIETEN.maxBladenPerRuimte);
      for (let i = 0; i < ids.length; i += 1) {
        await q(
          `UPDATE app.paginabouwer_bladen SET volgorde = $5
            WHERE id = $1 AND ruimte_id = $2 AND user_id = $3 AND ruimte = $4`,
          [ids[i], ruimteId, lade.userId, lade.ruimte, i],
        );
      }
      const alle = (
        await q(
          `SELECT * FROM app.paginabouwer_bladen
            WHERE ruimte_id = $1 AND user_id = $2 AND ruimte = $3
            ORDER BY volgorde ASC, aangemaakt_op ASC`,
          [ruimteId, lade.userId, lade.ruimte],
        )
      ).rows.map(mapBlad);
      return { bladen: alle };
    }

    if (invoer.actie === 'verwijderen') {
      const bladId = eisUuid(invoer.bladId, 'BLAD_ID_ONGELDIG');
      const huidige = (
        await q(
          `SELECT id, is_startpagina FROM app.paginabouwer_bladen
            WHERE ruimte_id = $1 AND user_id = $2 AND ruimte = $3
            ORDER BY volgorde ASC, aangemaakt_op ASC`,
          [ruimteId, lade.userId, lade.ruimte],
        )
      ).rows;
      if (huidige.length <= 1) throw new PaginabouwerFout('LAATSTE_BLAD_VERBODEN', 400);
      const doel = huidige.find((x) => String(x.id) === bladId);
      if (!doel) throw new PaginabouwerFout('BLAD_NIET_GEVONDEN', 404);
      await q(
        `DELETE FROM app.paginabouwer_bladen
          WHERE id = $1 AND ruimte_id = $2 AND user_id = $3 AND ruimte = $4`,
        [bladId, ruimteId, lade.userId, lade.ruimte],
      );
      if (doel.is_startpagina) {
        const eerste = huidige.find((x) => String(x.id) !== bladId);
        if (eerste) {
          await q(
            `UPDATE app.paginabouwer_bladen SET is_startpagina = true
              WHERE id = $1 AND ruimte_id = $2 AND user_id = $3 AND ruimte = $4`,
            [eerste.id, ruimteId, lade.userId, lade.ruimte],
          );
        }
      }
      const alle = (
        await q(
          `SELECT * FROM app.paginabouwer_bladen
            WHERE ruimte_id = $1 AND user_id = $2 AND ruimte = $3
            ORDER BY volgorde ASC, aangemaakt_op ASC`,
          [ruimteId, lade.userId, lade.ruimte],
        )
      ).rows.map(mapBlad);
      return { bladen: alle };
    }

    throw new PaginabouwerFout('ACTIE_ONGELDIG', 400);
  });
}

export async function lijstOpnamen(lade: Lade, ruimteId: string): Promise<PaginabouwerOpnameRij[]> {
  const id = eisUuid(ruimteId, 'RUIMTE_ID_ONGELDIG');
  return inLade(lade, async (q) => {
    const { rows } = await q(
      `SELECT id, ruimte_id, reden, label, aangemaakt_op
         FROM app.paginabouwer_opnamen
        WHERE ruimte_id = $1 AND user_id = $2 AND ruimte = $3
        ORDER BY aangemaakt_op DESC
        LIMIT $4`,
      [id, lade.userId, lade.ruimte, MAX_OPNAMEN_PER_RUIMTE],
    );
    return rows.map(mapOpname);
  });
}

export async function maakOpname(
  lade: Lade,
  invoer: { ruimteId: string; reden?: OpnameReden; label?: string },
): Promise<PaginabouwerOpnameRij> {
  const id = eisUuid(invoer.ruimteId, 'RUIMTE_ID_ONGELDIG');
  const reden: OpnameReden =
    invoer.reden && ['handmatig', 'publicatie', 'ai', 'voor_terugdraai', 'portaal_koppeling'].includes(invoer.reden)
      ? invoer.reden
      : 'handmatig';
  const label = schoonTekst(invoer.label, 160) || new Date().toISOString().slice(0, 16).replace('T', ' ');
  return inLade(lade, (q) => maakOpnameMetQ(q, lade, id, reden, label));
}

export async function draaiTerugNaarOpname(
  lade: Lade,
  ruimteIdRaw: string,
  opnameIdRaw: string,
): Promise<GeladenRuimte> {
  const ruimteId = eisUuid(ruimteIdRaw, 'RUIMTE_ID_ONGELDIG');
  const opnameId = eisUuid(opnameIdRaw, 'OPNAME_ID_ONGELDIG');

  return inLade(lade, async (q) => {
    const rRows = (
      await q(
        `SELECT id, gepubliceerd FROM app.paginabouwer_ruimtes
          WHERE id = $1 AND user_id = $2 AND ruimte = $3
          FOR UPDATE`,
        [ruimteId, lade.userId, lade.ruimte],
      )
    ).rows;
    if (!rRows[0]) throw new PaginabouwerFout('RUIMTE_NIET_GEVONDEN', 404);
    const wasGepubliceerd = rRows[0].gepubliceerd === true;

    const opRows = (
      await q(
        `SELECT * FROM app.paginabouwer_opnamen
          WHERE id = $1 AND ruimte_id = $2 AND user_id = $3 AND ruimte = $4`,
        [opnameId, ruimteId, lade.userId, lade.ruimte],
      )
    ).rows;
    if (!opRows[0]) throw new PaginabouwerFout('OPNAME_NIET_GEVONDEN', 404);

    const pakketRes = importeerPakket(opRows[0].pakket);
    if (!pakketRes.ok) throw new PaginabouwerFout('OPNAME_ONGELDIG', 400);
    const p = pakketRes.pakket;

    // Maak altijd eerst een veiligheidsopname van de huidige staat
    await maakOpnameMetQ(
      q,
      lade,
      ruimteId,
      'voor_terugdraai',
      schoonTekst(`Voor terugdraai (${String(opRows[0].label || opnameId.slice(0, 8))})`, 160),
    );

    await q(
      `UPDATE app.paginabouwer_ruimtes
          SET titel = $4,
              beschrijving = $5,
              thema = $6::jsonb,
              seo = $7::jsonb,
              versie = versie + 1,
              bijgewerkt_op = now()
        WHERE id = $1 AND user_id = $2 AND ruimte = $3`,
      [ruimteId, lade.userId, lade.ruimte, p.titel, p.beschrijving, jsonbTekst(p.thema), jsonbTekst(p.seo)],
    );

    await q(
      `DELETE FROM app.paginabouwer_bladen
        WHERE ruimte_id = $1 AND user_id = $2 AND ruimte = $3`,
      [ruimteId, lade.userId, lade.ruimte],
    );

    for (let i = 0; i < p.bladen.length; i += 1) {
      const b = p.bladen[i];
      const genormBoom = jsonbTekst(normaliseerBladBoom(b.boom));
      await q(
        `INSERT INTO app.paginabouwer_bladen
           (ruimte_id, user_id, ruimte, pad_slug, titel, is_startpagina, volgorde, boom, gepubliceerde_boom, seo)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10::jsonb)`,
        [
          ruimteId,
          lade.userId,
          lade.ruimte,
          b.padSlug,
          b.titel,
          b.isStartpagina,
          b.volgorde ?? i,
          genormBoom,
          wasGepubliceerd ? genormBoom : null,
          jsonbTekst(schoonSeo(b.seo)),
        ],
      );
    }

    return laadRuimteMetQ(q, lade, ruimteId);
  });
}

export async function publiceerRuimte(
  lade: Lade,
  invoer: { ruimteId: string; gepubliceerd: boolean; eigenDomein?: string | null },
): Promise<{ ruimte: PaginabouwerRuimteRij; publiekeUrl: string }> {
  const ruimteId = eisUuid(invoer.ruimteId, 'RUIMTE_ID_ONGELDIG');

  return inLade(lade, async (q) => {
    const rRows = (
      await q(
        `SELECT * FROM app.paginabouwer_ruimtes
          WHERE id = $1 AND user_id = $2 AND ruimte = $3
          FOR UPDATE`,
        [ruimteId, lade.userId, lade.ruimte],
      )
    ).rows;
    if (!rRows[0]) throw new PaginabouwerFout('RUIMTE_NIET_GEVONDEN', 404);
    const huidig = mapRuimte(rRows[0]);

    let nieuwEigenDomein: string | null | undefined;
    if (invoer.eigenDomein !== undefined) {
      if (invoer.eigenDomein === null || invoer.eigenDomein === '') {
        nieuwEigenDomein = null;
      } else {
        const domein = String(invoer.eigenDomein).trim().toLowerCase();
        if (!DOMEIN_RE.test(domein)) throw new PaginabouwerFout('DOMEIN_ONGELDIG', 400);
        const domCheck = (
          await q(
            `SELECT id FROM app.eigen_domeinen
              WHERE domein_ascii = $1
                AND user_id = $2
                AND ruimte = $3
                AND status = 'actief'
                AND txt_bevestigd_op IS NOT NULL
              LIMIT 1`,
            [domein, lade.userId, lade.ruimte],
          )
        ).rows;
        if (!domCheck[0]) throw new PaginabouwerFout('DOMEIN_NIET_ACTIEF', 400);
        nieuwEigenDomein = domein;
      }
    }

    if (invoer.gepubliceerd) {
      await q(
        `UPDATE app.paginabouwer_bladen
            SET gepubliceerde_boom = boom,
                bijgewerkt_op = now()
          WHERE ruimte_id = $1 AND user_id = $2 AND ruimte = $3`,
        [ruimteId, lade.userId, lade.ruimte],
      );
    }

    let upd: Record<string, unknown>;
    try {
      upd = (
        await q(
          `UPDATE app.paginabouwer_ruimtes
              SET gepubliceerd = $4,
                  gepubliceerd_op = CASE WHEN $4 THEN COALESCE(gepubliceerd_op, now()) ELSE gepubliceerd_op END,
                  eigen_domein = CASE WHEN $5::boolean THEN $6 ELSE eigen_domein END,
                  versie = versie + 1,
                  bijgewerkt_op = now()
            WHERE id = $1 AND user_id = $2 AND ruimte = $3
            RETURNING *`,
          [
            ruimteId,
            lade.userId,
            lade.ruimte,
            invoer.gepubliceerd,
            nieuwEigenDomein !== undefined,
            nieuwEigenDomein ?? null,
          ],
        )
      ).rows[0];
    } catch (err) {
      if ((err as { code?: string })?.code === '23505') {
        throw new PaginabouwerFout('DOMEIN_AL_GEBONDEN', 409);
      }
      throw err;
    }

    if (invoer.gepubliceerd) {
      await maakOpnameMetQ(q, lade, ruimteId, 'publicatie', `Publicatie v${Number(upd.versie || huidig.versie + 1)}`);
    }

    const ruimte = mapRuimte(upd);
    return {
      ruimte,
      publiekeUrl: `/p/${ruimte.slug}`,
    };
  });
}

export async function verwijderRuimte(
  lade: Lade,
  ruimteIdRaw: string,
): Promise<{ id: string; slug: string; titel: string }> {
  const ruimteId = eisUuid(ruimteIdRaw, 'RUIMTE_ID_ONGELDIG');
  return inLade(lade, async (q) => {
    const { rows } = await q(
      `DELETE FROM app.paginabouwer_ruimtes
        WHERE id = $1 AND user_id = $2 AND ruimte = $3
        RETURNING id, slug, titel`,
      [ruimteId, lade.userId, lade.ruimte],
    );
    if (!rows[0]) throw new PaginabouwerFout('RUIMTE_NIET_GEVONDEN', 404);
    return { id: String(rows[0].id), slug: String(rows[0].slug), titel: String(rows[0].titel) };
  });
}

export async function bewerkCollectie(
  lade: Lade,
  invoer: {
    ruimteId: string;
    actie: 'toevoegen' | 'bijwerken' | 'verwijderen';
    collectieId?: unknown;
    slug?: unknown;
    naam?: unknown;
    soort?: unknown;
    velden?: unknown;
  },
): Promise<{ collecties: PaginabouwerCollectieRij[]; collectie?: PaginabouwerCollectieRij }> {
  const ruimteId = eisUuid(invoer.ruimteId, 'RUIMTE_ID_ONGELDIG');

  return inLade(lade, async (q) => {
    const r = (
      await q(
        `SELECT id FROM app.paginabouwer_ruimtes WHERE id = $1 AND user_id = $2 AND ruimte = $3 FOR UPDATE`,
        [ruimteId, lade.userId, lade.ruimte],
      )
    ).rows[0];
    if (!r) throw new PaginabouwerFout('RUIMTE_NIET_GEVONDEN', 404);

    if (invoer.actie === 'toevoegen') {
      const cnt = (
        await q(
          `SELECT count(*)::int AS n FROM app.paginabouwer_collecties
            WHERE ruimte_id = $1 AND user_id = $2 AND ruimte = $3`,
          [ruimteId, lade.userId, lade.ruimte],
        )
      ).rows[0];
      if (Number(cnt?.n || 0) >= PAGINABOUWER_LIMIETEN.maxCollectiesPerRuimte) {
        throw new PaginabouwerFout('COLLECTIES_LIMIET_BEREIKT', 400);
      }
      const naam = schoonTekst(invoer.naam, 120) || 'Collectie';
      const slugRaw =
        typeof invoer.slug === 'string' && invoer.slug.trim()
          ? invoer.slug.trim().toLowerCase()
          : maakSlugBasis(naam, 'col').replace(/-/g, '_');
      if (!COLLECTIE_SLUG_RE.test(slugRaw)) throw new PaginabouwerFout('COLLECTIE_SLUG_ONGELDIG', 400);
      const soort = invoer.soort === 'inzendingen' ? 'inzendingen' : 'collectie';
      const velden = schoonCollectieVelden(invoer.velden);
      try {
        const ins = (
          await q(
            `INSERT INTO app.paginabouwer_collecties
               (ruimte_id, user_id, ruimte, slug, naam, soort, velden)
             VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)
             RETURNING *`,
            [ruimteId, lade.userId, lade.ruimte, slugRaw, naam, soort, jsonbTekst(velden)],
          )
        ).rows[0];
        const alle = (
          await q(
            `SELECT * FROM app.paginabouwer_collecties
              WHERE ruimte_id = $1 AND user_id = $2 AND ruimte = $3
              ORDER BY aangemaakt_op ASC`,
            [ruimteId, lade.userId, lade.ruimte],
          )
        ).rows.map(mapCollectie);
        return { collecties: alle, collectie: mapCollectie(ins) };
      } catch (err) {
        if ((err as { code?: string })?.code === '23505') {
          throw new PaginabouwerFout('COLLECTIE_SLUG_BESTAAT_AL', 409);
        }
        throw err;
      }
    }

    if (invoer.actie === 'bijwerken') {
      const collectieId = eisUuid(invoer.collectieId, 'COLLECTIE_ID_ONGELDIG');
      const huidig = (
        await q(
          `SELECT * FROM app.paginabouwer_collecties
            WHERE id = $1 AND ruimte_id = $2 AND user_id = $3 AND ruimte = $4`,
          [collectieId, ruimteId, lade.userId, lade.ruimte],
        )
      ).rows[0];
      if (!huidig) throw new PaginabouwerFout('COLLECTIE_NIET_GEVONDEN', 404);
      const naam =
        typeof invoer.naam === 'string' && schoonTekst(invoer.naam, 120)
          ? schoonTekst(invoer.naam, 120)
          : String(huidig.naam);
      const velden = invoer.velden !== undefined ? schoonCollectieVelden(invoer.velden) : huidig.velden;
      const upd = (
        await q(
          `UPDATE app.paginabouwer_collecties
              SET naam = $5, velden = $6::jsonb, bijgewerkt_op = now()
            WHERE id = $1 AND ruimte_id = $2 AND user_id = $3 AND ruimte = $4
            RETURNING *`,
          [collectieId, ruimteId, lade.userId, lade.ruimte, naam, jsonbTekst(velden)],
        )
      ).rows[0];
      const alle = (
        await q(
          `SELECT * FROM app.paginabouwer_collecties
            WHERE ruimte_id = $1 AND user_id = $2 AND ruimte = $3
            ORDER BY aangemaakt_op ASC`,
          [ruimteId, lade.userId, lade.ruimte],
        )
      ).rows.map(mapCollectie);
      return { collecties: alle, collectie: mapCollectie(upd) };
    }

    if (invoer.actie === 'verwijderen') {
      const collectieId = eisUuid(invoer.collectieId, 'COLLECTIE_ID_ONGELDIG');
      const del = (
        await q(
          `DELETE FROM app.paginabouwer_collecties
            WHERE id = $1 AND ruimte_id = $2 AND user_id = $3 AND ruimte = $4
            RETURNING id`,
          [collectieId, ruimteId, lade.userId, lade.ruimte],
        )
      ).rows[0];
      if (!del) throw new PaginabouwerFout('COLLECTIE_NIET_GEVONDEN', 404);
      const alle = (
        await q(
          `SELECT * FROM app.paginabouwer_collecties
            WHERE ruimte_id = $1 AND user_id = $2 AND ruimte = $3
            ORDER BY aangemaakt_op ASC`,
          [ruimteId, lade.userId, lade.ruimte],
        )
      ).rows.map(mapCollectie);
      return { collecties: alle };
    }

    throw new PaginabouwerFout('ACTIE_ONGELDIG', 400);
  });
}

export async function lijstCollectieRijen(
  lade: Lade,
  invoer: { ruimteId: string; collectieId?: unknown; collectieSlug?: unknown },
): Promise<PaginabouwerGegevenRij[]> {
  const ruimteId = eisUuid(invoer.ruimteId, 'RUIMTE_ID_ONGELDIG');
  return inLade(lade, async (q) => {
    let collectieId = typeof invoer.collectieId === 'string' && UUID_RE.test(invoer.collectieId)
      ? invoer.collectieId
      : '';
    if (!collectieId && typeof invoer.collectieSlug === 'string' && invoer.collectieSlug.trim()) {
      const c = (
        await q(
          `SELECT id FROM app.paginabouwer_collecties
            WHERE ruimte_id = $1 AND user_id = $2 AND ruimte = $3 AND slug = $4
            LIMIT 1`,
          [ruimteId, lade.userId, lade.ruimte, invoer.collectieSlug.trim().toLowerCase()],
        )
      ).rows[0];
      if (c) collectieId = String(c.id);
    }
    const { rows } = collectieId
      ? await q(
          `SELECT * FROM app.paginabouwer_gegevens
            WHERE ruimte_id = $1 AND user_id = $2 AND ruimte = $3 AND collectie_id = $4
            ORDER BY volgorde ASC, aangemaakt_op DESC
            LIMIT $5`,
          [ruimteId, lade.userId, lade.ruimte, collectieId, MAX_RIJEN_PER_COLLECTIE],
        )
      : await q(
          `SELECT * FROM app.paginabouwer_gegevens
            WHERE ruimte_id = $1 AND user_id = $2 AND ruimte = $3
            ORDER BY volgorde ASC, aangemaakt_op DESC
            LIMIT $4`,
          [ruimteId, lade.userId, lade.ruimte, MAX_RIJEN_PER_COLLECTIE],
        );
    return rows.map(mapGegeven);
  });
}

export async function bewerkRij(
  lade: Lade,
  invoer: {
    ruimteId: string;
    collectieId?: unknown;
    rijId?: unknown;
    actie: 'toevoegen' | 'bijwerken' | 'verwijderen' | 'volgorde' | 'lijst';
    waarden?: unknown;
    gepubliceerd?: unknown;
    volgorde?: unknown;
    volgordeIds?: unknown;
  },
): Promise<{ rijen: PaginabouwerGegevenRij[]; rij?: PaginabouwerGegevenRij }> {
  const ruimteId = eisUuid(invoer.ruimteId, 'RUIMTE_ID_ONGELDIG');

  if (invoer.actie === 'lijst') {
    const rijen = await lijstCollectieRijen(lade, { ruimteId, collectieId: invoer.collectieId });
    return { rijen };
  }

  return inLade(lade, async (q) => {
    const collectieId = eisUuid(invoer.collectieId, 'COLLECTIE_ID_ONGELDIG');
    const col = (
      await q(
        `SELECT id FROM app.paginabouwer_collecties
          WHERE id = $1 AND ruimte_id = $2 AND user_id = $3 AND ruimte = $4`,
        [collectieId, ruimteId, lade.userId, lade.ruimte],
      )
    ).rows[0];
    if (!col) throw new PaginabouwerFout('COLLECTIE_NIET_GEVONDEN', 404);

    if (invoer.actie === 'toevoegen') {
      const cnt = (
        await q(
          `SELECT count(*)::int AS n, COALESCE(max(volgorde), -1)::int AS max_v
             FROM app.paginabouwer_gegevens
            WHERE collectie_id = $1 AND ruimte_id = $2 AND user_id = $3 AND ruimte = $4`,
          [collectieId, ruimteId, lade.userId, lade.ruimte],
        )
      ).rows[0];
      if (Number(cnt?.n || 0) >= MAX_RIJEN_PER_COLLECTIE) {
        throw new PaginabouwerFout('RIJEN_LIMIET_BEREIKT', 400);
      }
      const waarden = schoonRijWaarden(invoer.waarden);
      const gepubliceerd = invoer.gepubliceerd !== false;
      const volgorde =
        typeof invoer.volgorde === 'number' && Number.isFinite(invoer.volgorde)
          ? Math.round(invoer.volgorde)
          : Number(cnt?.max_v ?? -1) + 1;
      const ins = (
        await q(
          `INSERT INTO app.paginabouwer_gegevens
             (collectie_id, ruimte_id, user_id, ruimte, waarden, gepubliceerd, volgorde, bron)
           VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, 'beheer')
           RETURNING *`,
          [collectieId, ruimteId, lade.userId, lade.ruimte, jsonbTekst(waarden), gepubliceerd, volgorde],
        )
      ).rows[0];
      const alle = (
        await q(
          `SELECT * FROM app.paginabouwer_gegevens
            WHERE collectie_id = $1 AND ruimte_id = $2 AND user_id = $3 AND ruimte = $4
            ORDER BY volgorde ASC, aangemaakt_op DESC`,
          [collectieId, ruimteId, lade.userId, lade.ruimte],
        )
      ).rows.map(mapGegeven);
      return { rijen: alle, rij: mapGegeven(ins) };
    }

    if (invoer.actie === 'bijwerken') {
      const rijId = eisUuid(invoer.rijId, 'RIJ_ID_ONGELDIG');
      const huidig = (
        await q(
          `SELECT * FROM app.paginabouwer_gegevens
            WHERE id = $1 AND collectie_id = $2 AND ruimte_id = $3 AND user_id = $4 AND ruimte = $5`,
          [rijId, collectieId, ruimteId, lade.userId, lade.ruimte],
        )
      ).rows[0];
      if (!huidig) throw new PaginabouwerFout('RIJ_NIET_GEVONDEN', 404);
      const waarden = invoer.waarden !== undefined ? schoonRijWaarden(invoer.waarden) : schoonRijWaarden(huidig.waarden);
      const gepubliceerd =
        typeof invoer.gepubliceerd === 'boolean' ? invoer.gepubliceerd : Boolean(huidig.gepubliceerd);
      const volgorde =
        typeof invoer.volgorde === 'number' && Number.isFinite(invoer.volgorde)
          ? Math.round(invoer.volgorde)
          : Number(huidig.volgorde || 0);
      const upd = (
        await q(
          `UPDATE app.paginabouwer_gegevens
              SET waarden = $6::jsonb, gepubliceerd = $7, volgorde = $8, bijgewerkt_op = now()
            WHERE id = $1 AND collectie_id = $2 AND ruimte_id = $3 AND user_id = $4 AND ruimte = $5
            RETURNING *`,
          [rijId, collectieId, ruimteId, lade.userId, lade.ruimte, jsonbTekst(waarden), gepubliceerd, volgorde],
        )
      ).rows[0];
      const alle = (
        await q(
          `SELECT * FROM app.paginabouwer_gegevens
            WHERE collectie_id = $1 AND ruimte_id = $2 AND user_id = $3 AND ruimte = $4
            ORDER BY volgorde ASC, aangemaakt_op DESC`,
          [collectieId, ruimteId, lade.userId, lade.ruimte],
        )
      ).rows.map(mapGegeven);
      return { rijen: alle, rij: mapGegeven(upd) };
    }

    if (invoer.actie === 'verwijderen') {
      const rijId = eisUuid(invoer.rijId, 'RIJ_ID_ONGELDIG');
      const del = (
        await q(
          `DELETE FROM app.paginabouwer_gegevens
            WHERE id = $1 AND collectie_id = $2 AND ruimte_id = $3 AND user_id = $4 AND ruimte = $5
            RETURNING id`,
          [rijId, collectieId, ruimteId, lade.userId, lade.ruimte],
        )
      ).rows[0];
      if (!del) throw new PaginabouwerFout('RIJ_NIET_GEVONDEN', 404);
      const alle = (
        await q(
          `SELECT * FROM app.paginabouwer_gegevens
            WHERE collectie_id = $1 AND ruimte_id = $2 AND user_id = $3 AND ruimte = $4
            ORDER BY volgorde ASC, aangemaakt_op DESC`,
          [collectieId, ruimteId, lade.userId, lade.ruimte],
        )
      ).rows.map(mapGegeven);
      return { rijen: alle };
    }

    if (invoer.actie === 'volgorde') {
      if (!Array.isArray(invoer.volgordeIds)) throw new PaginabouwerFout('VOLGORDE_ONGELDIG', 400);
      const ids = invoer.volgordeIds
        .filter((x): x is string => typeof x === 'string' && UUID_RE.test(x))
        .slice(0, MAX_RIJEN_PER_COLLECTIE);
      for (let i = 0; i < ids.length; i += 1) {
        await q(
          `UPDATE app.paginabouwer_gegevens SET volgorde = $6
            WHERE id = $1 AND collectie_id = $2 AND ruimte_id = $3 AND user_id = $4 AND ruimte = $5`,
          [ids[i], collectieId, ruimteId, lade.userId, lade.ruimte, i],
        );
      }
      const alle = (
        await q(
          `SELECT * FROM app.paginabouwer_gegevens
            WHERE collectie_id = $1 AND ruimte_id = $2 AND user_id = $3 AND ruimte = $4
            ORDER BY volgorde ASC, aangemaakt_op DESC`,
          [collectieId, ruimteId, lade.userId, lade.ruimte],
        )
      ).rows.map(mapGegeven);
      return { rijen: alle };
    }

    throw new PaginabouwerFout('ACTIE_ONGELDIG', 400);
  });
}

export async function exporteerRuimtePakket(
  lade: Lade,
  ruimteIdRaw: string,
): Promise<{ pakket: PaginabouwerPakket; cmsGegevens: Record<string, Array<Record<string, unknown>>> }> {
  const geladen = await laadRuimte(lade, ruimteIdRaw);
  const byColl = new Map<string, PaginabouwerGegevenRij[]>();
  for (const g of geladen.gegevens) {
    const arr = byColl.get(g.collectieId) ?? [];
    arr.push(g);
    byColl.set(g.collectieId, arr);
  }
  const cmsGegevens: Record<string, Array<Record<string, unknown>>> = {};
  for (const c of geladen.collecties) {
    if (c.soort !== 'collectie') continue;
    cmsGegevens[c.slug] = (byColl.get(c.id) ?? []).filter((r) => r.gepubliceerd).map((r) => r.waarden);
  }

  const pakket = exporteerPakket({
    titel: geladen.ruimte.titel,
    beschrijving: geladen.ruimte.beschrijving,
    slug: geladen.ruimte.slug,
    thema: geladen.ruimte.thema,
    seo: geladen.ruimte.seo,
    bladen: geladen.bladen.map((b) => ({
      padSlug: b.padSlug,
      titel: b.titel,
      isStartpagina: b.isStartpagina,
      volgorde: b.volgorde,
      boom: b.boom,
      seo: b.seo,
    })),
    collecties: geladen.collecties.map((c) => ({
      slug: c.slug,
      naam: c.naam,
      soort: c.soort,
      velden: c.velden,
      rijen: (byColl.get(c.id) ?? []).map((r) => ({
        waarden: r.waarden,
        gepubliceerd: r.gepubliceerd,
        volgorde: r.volgorde,
      })),
    })),
  });
  return { pakket, cmsGegevens };
}

export async function importeerInRuimte(
  lade: Lade,
  ruimteIdRaw: string | undefined,
  pakketRuw: unknown,
): Promise<GeladenRuimte> {
  const res = importeerPakket(pakketRuw);
  if (!res.ok) throw new PaginabouwerFout('PAKKET_ONGELDIG', 400, { fout: res.fout });
  if (!ruimteIdRaw) {
    const { geladen } = await maakRuimte(lade, { pakket: res.pakket });
    return geladen;
  }
  const ruimteId = eisUuid(ruimteIdRaw, 'RUIMTE_ID_ONGELDIG');
  const p = res.pakket;

  return inLade(lade, async (q) => {
    const rRows = (
      await q(
        `SELECT id, gepubliceerd FROM app.paginabouwer_ruimtes
          WHERE id = $1 AND user_id = $2 AND ruimte = $3
          FOR UPDATE`,
        [ruimteId, lade.userId, lade.ruimte],
      )
    ).rows;
    if (!rRows[0]) throw new PaginabouwerFout('RUIMTE_NIET_GEVONDEN', 404);
    const wasGepubliceerd = rRows[0].gepubliceerd === true;

    await maakOpnameMetQ(q, lade, ruimteId, 'voor_terugdraai', `Voor import (${p.titel})`);

    await q(
      `UPDATE app.paginabouwer_ruimtes
          SET titel = $4, beschrijving = $5, thema = $6::jsonb, seo = $7::jsonb,
              versie = versie + 1, bijgewerkt_op = now()
        WHERE id = $1 AND user_id = $2 AND ruimte = $3`,
      [ruimteId, lade.userId, lade.ruimte, p.titel, p.beschrijving, jsonbTekst(p.thema), jsonbTekst(p.seo)],
    );

    await q(
      `DELETE FROM app.paginabouwer_bladen WHERE ruimte_id = $1 AND user_id = $2 AND ruimte = $3`,
      [ruimteId, lade.userId, lade.ruimte],
    );
    for (let i = 0; i < p.bladen.length; i += 1) {
      const b = p.bladen[i];
      const genormBoom = jsonbTekst(normaliseerBladBoom(b.boom));
      await q(
        `INSERT INTO app.paginabouwer_bladen
           (ruimte_id, user_id, ruimte, pad_slug, titel, is_startpagina, volgorde, boom, gepubliceerde_boom, seo)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10::jsonb)`,
        [
          ruimteId,
          lade.userId,
          lade.ruimte,
          b.padSlug,
          b.titel,
          b.isStartpagina,
          b.volgorde ?? i,
          genormBoom,
          wasGepubliceerd ? genormBoom : null,
          jsonbTekst(schoonSeo(b.seo)),
        ],
      );
    }

    await q(
      `DELETE FROM app.paginabouwer_collecties WHERE ruimte_id = $1 AND user_id = $2 AND ruimte = $3`,
      [ruimteId, lade.userId, lade.ruimte],
    );
    for (const c of p.collecties) {
      let cRow: Record<string, unknown> | undefined;
      try {
        cRow = (
          await q(
            `INSERT INTO app.paginabouwer_collecties
               (ruimte_id, user_id, ruimte, slug, naam, soort, velden)
             VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)
             RETURNING id`,
            [
              ruimteId,
              lade.userId,
              lade.ruimte,
              COLLECTIE_SLUG_RE.test(c.slug) ? c.slug : `col_${randomBytes(3).toString('hex')}`,
              c.naam,
              c.soort,
              jsonbTekst(schoonCollectieVelden(c.velden)),
            ],
          )
        ).rows[0];
      } catch (err) {
        if ((err as { code?: string })?.code === '23505') {
          throw new PaginabouwerFout('COLLECTIE_SLUG_BESTAAT_AL', 400);
        }
        throw err;
      }
      for (const r of c.rijen.slice(0, MAX_RIJEN_PER_COLLECTIE)) {
        await q(
          `INSERT INTO app.paginabouwer_gegevens
             (collectie_id, ruimte_id, user_id, ruimte, waarden, gepubliceerd, volgorde, bron)
           VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, 'import')`,
          [
            cRow!.id,
            ruimteId,
            lade.userId,
            lade.ruimte,
            jsonbTekst(schoonRijWaarden(r.waarden)),
            r.gepubliceerd !== false,
            Math.round(Number(r.volgorde || 0)),
          ],
        );
      }
    }

    return laadRuimteMetQ(q, lade, ruimteId);
  });
}

// ---------- Publieke lezers & formulierinvoer (getPool('systeem'), strikt gepubliceerde velden) ----------

async function bouwPubliekeSiteUitRij(rRow: Record<string, unknown>): Promise<PubliekeSite | null> {
  const pool = getPool('systeem');
  const ruimteId = String(rRow.id);

  const [bOut, cOut] = await Promise.all([
    pool.query(
      `SELECT id, pad_slug, titel, is_startpagina, volgorde, gepubliceerde_boom, seo
         FROM app.paginabouwer_bladen
        WHERE ruimte_id = $1 AND gepubliceerde_boom IS NOT NULL
        ORDER BY volgorde ASC, aangemaakt_op ASC`,
      [ruimteId],
    ),
    pool.query(
      `SELECT id, slug
         FROM app.paginabouwer_collecties
        WHERE ruimte_id = $1 AND soort = 'collectie'`,
      [ruimteId],
    ),
  ]);

  if (!bOut.rows.length) return null;

  const cmsGegevens: Record<string, Array<Record<string, unknown>>> = {};
  if (cOut.rows.length) {
    const slugBijId = new Map<string, string>();
    for (const c of cOut.rows) {
      const slug = String(c.slug);
      slugBijId.set(String(c.id), slug);
      cmsGegevens[slug] = [];
    }
    const gOut = await pool.query(
      `SELECT collectie_id, waarden
         FROM app.paginabouwer_gegevens
        WHERE ruimte_id = $1
          AND collectie_id = ANY($2::uuid[])
          AND gepubliceerd = true
        ORDER BY volgorde ASC, aangemaakt_op DESC
        LIMIT 500`,
      [ruimteId, [...slugBijId.keys()]],
    );
    for (const g of gOut.rows) {
      const slug = slugBijId.get(String(g.collectie_id));
      if (slug) cmsGegevens[slug].push(schoonRijWaarden(g.waarden));
    }
  }

  return {
    id: ruimteId,
    titel: String(rRow.titel),
    beschrijving: String(rRow.beschrijving || ''),
    slug: String(rRow.slug),
    thema: normaliseerSiteThema(rRow.thema),
    seo: schoonSeo(rRow.seo),
    eigenDomein: rRow.eigen_domein ? String(rRow.eigen_domein) : null,
    gepubliceerdOp: msOrNull(rRow.gepubliceerd_op),
    bladen: bOut.rows.map((b) => ({
      id: String(b.id),
      padSlug: String(b.pad_slug),
      titel: String(b.titel),
      isStartpagina: b.is_startpagina === true,
      volgorde: Number(b.volgorde || 0),
      boom: normaliseerBladBoom(b.gepubliceerde_boom),
      seo: schoonSeo(b.seo),
    })),
    cmsGegevens,
  };
}

export async function leesPubliekeSiteOpSlug(slugRaw: string): Promise<PubliekeSite | null> {
  const slug = String(slugRaw || '').trim().toLowerCase();
  if (!SLUG_RE.test(slug)) return null;
  const { rows } = await getPool('systeem').query(
    `SELECT id, titel, beschrijving, slug, thema, seo, eigen_domein, gepubliceerd_op
       FROM app.paginabouwer_ruimtes
      WHERE slug = $1 AND gepubliceerd = true
      LIMIT 1`,
    [slug],
  );
  if (!rows[0]) return null;
  return bouwPubliekeSiteUitRij(rows[0]);
}

export async function leesPubliekeSiteOpDomein(hostRaw: string): Promise<PubliekeSite | null> {
  const host = String(hostRaw || '').trim().toLowerCase().replace(/:\d+$/, '');
  if (!DOMEIN_RE.test(host)) return null;
  const { rows } = await getPool('systeem').query(
    `SELECT r.id, r.titel, r.beschrijving, r.slug, r.thema, r.seo, r.eigen_domein, r.gepubliceerd_op
       FROM app.paginabouwer_ruimtes r
       JOIN app.eigen_domeinen d
         ON d.domein_ascii = r.eigen_domein
        AND d.user_id = r.user_id
        AND d.ruimte = r.ruimte
      WHERE r.eigen_domein = $1
        AND r.gepubliceerd = true
        AND d.status = 'actief'
        AND d.txt_bevestigd_op IS NOT NULL
      LIMIT 1`,
    [host],
  );
  if (!rows[0]) return null;
  return bouwPubliekeSiteUitRij(rows[0]);
}

export async function actiefEigenDomeinVoorSlug(slugRaw: string): Promise<string | null> {
  const slug = String(slugRaw || '').trim().toLowerCase();
  if (!SLUG_RE.test(slug)) return null;
  const { rows } = await getPool('systeem').query(
    `SELECT r.eigen_domein
       FROM app.paginabouwer_ruimtes r
       JOIN app.eigen_domeinen d
         ON d.domein_ascii = r.eigen_domein
        AND d.user_id = r.user_id
        AND d.ruimte = r.ruimte
      WHERE r.slug = $1
        AND r.gepubliceerd = true
        AND d.status = 'actief'
        AND d.txt_bevestigd_op IS NOT NULL
      LIMIT 1`,
    [slug],
  );
  return rows[0]?.eigen_domein ? String(rows[0].eigen_domein) : null;
}

export async function slaPubliekeInzendingOp(invoer: {
  slug: string;
  waarden: Record<string, string>;
  collectieSlug?: string;
}): Promise<{ ruimteId: string; userId: string; ruimte: string; slug: string; gegevenId: string } | null> {
  const slug = String(invoer.slug || '').trim().toLowerCase();
  if (!SLUG_RE.test(slug)) return null;
  const collSlug =
    invoer.collectieSlug && COLLECTIE_SLUG_RE.test(invoer.collectieSlug.trim().toLowerCase())
      ? invoer.collectieSlug.trim().toLowerCase()
      : 'inzendingen';

  const client = await getPool('systeem').connect();
  try {
    await client.query('BEGIN');
    const rRows = (
      await client.query(
        `SELECT id, user_id, ruimte, slug
           FROM app.paginabouwer_ruimtes
          WHERE slug = $1 AND gepubliceerd = true
          LIMIT 1`,
        [slug],
      )
    ).rows;
    if (!rRows[0]) {
      await client.query('ROLLBACK');
      return null;
    }
    const ruimteId = String(rRows[0].id);
    const userId = String(rRows[0].user_id);
    const ruimte = String(rRows[0].ruimte);

    let cRow = (
      await client.query(
        `SELECT id FROM app.paginabouwer_collecties
          WHERE ruimte_id = $1 AND user_id = $2 AND ruimte = $3 AND slug = $4 AND soort = 'inzendingen'
          LIMIT 1`,
        [ruimteId, userId, ruimte, collSlug],
      )
    ).rows[0];

    if (!cRow) {
      await client.query(
        `INSERT INTO app.paginabouwer_collecties
           (ruimte_id, user_id, ruimte, slug, naam, soort, velden)
         VALUES ($1, $2, $3, 'inzendingen', 'Inzendingen', 'inzendingen', $4::jsonb)
         ON CONFLICT (ruimte_id, slug) DO NOTHING`,
        [
          ruimteId,
          userId,
          ruimte,
          jsonbTekst([
            { sleutel: 'naam', label: 'Naam', soort: 'tekst' },
            { sleutel: 'email', label: 'E-mail', soort: 'email' },
            { sleutel: 'bericht', label: 'Bericht', soort: 'lang_tekst' },
          ]),
        ],
      );
      cRow = (
        await client.query(
          `SELECT id FROM app.paginabouwer_collecties
            WHERE ruimte_id = $1 AND user_id = $2 AND ruimte = $3 AND slug = 'inzendingen' AND soort = 'inzendingen'
            LIMIT 1`,
          [ruimteId, userId, ruimte],
        )
      ).rows[0];
    }

    if (!cRow) {
      await client.query('ROLLBACK');
      return null;
    }

    const ins = (
      await client.query(
        `INSERT INTO app.paginabouwer_gegevens
           (collectie_id, ruimte_id, user_id, ruimte, waarden, gepubliceerd, volgorde, bron)
         VALUES ($1, $2, $3, $4, $5::jsonb, false, 0, 'formulier')
         RETURNING id`,
        [cRow.id, ruimteId, userId, ruimte, jsonbTekst(schoonRijWaarden(invoer.waarden))],
      )
    ).rows[0];

    await client.query('COMMIT');
    return { ruimteId, userId, ruimte, slug, gegevenId: String(ins.id) };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}
