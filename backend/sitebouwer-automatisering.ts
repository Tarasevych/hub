// SITEBOUWER-009 (Блок 5) — візуальні автоматизації сайту (DAG: тригер -> умова / затримка -> дія),
// відкладене виконання в cron (`verwerkDueAutomatiseringRuns`) та мости до екосистеми Mijn Ruimte.
// Суворий FORCE RLS за (user_id, ruimte).
import { randomUUID } from 'node:crypto';
import { error, json } from '../server/platform';
import { auditToevoegen } from '../server/platform/audit';
import { rateLimit } from '../server/platform/beveiliging';
import { getPool } from '../server/platform/pg';
import type { Lade } from '../shared/ruimte-scheiding';
import { jsonbTekst } from '../shared/tekst-veilig';
import {
  evalueerAutomatiseringVoorwaarde,
  isVeiligePubliekeWebhookUrl,
  normaliseerAutomatiseringSleutel,
  valideerAutomatiseringDag,
  type AutomatiseringActieSoort,
  type AutomatiseringKnoop,
  type AutomatiseringRun,
  type AutomatiseringRunLogItem,
  type AutomatiseringRunStatus,
  type AutomatiseringTriggerSoort,
  type AutomatiseringVerbinding,
  type SiteAutomatisering,
} from '../shared/sitebouwer-automatisering';
import { alsGebruiker } from './ai-toestemmingen';
import { SERVICE_HOSTS } from './deployment-identiteit';
import { maakPgTakenOpslag } from './geheugen-taken';
import { meld } from './melder';
import { slaGebeurtenisOp } from './meldingen-ecosysteem';
import { notitieMaken } from './notities-vnext';
import { gegevensRuimteVeilig } from './ruimte-scheiding';
import { verwerkSiteBouwerCrmEnMeldingBrug } from './sitebouwer-hulp-brug';
import { SiteBouwerFout } from './sitebouwer-opslag';
import { pinnedFetch } from './veilige-fetch';

type SessionOk = {
  user: { id: string; email?: string; role?: string; name?: string };
  service?: string;
};
type RequireSession = (event: Record<string, unknown>, body: unknown) => Promise<SessionOk | { errorCode: string }>;
type Ctx = { event: Record<string, unknown>; body: unknown };
type Q = (sql: string, params?: unknown[]) => Promise<{ rows: any[]; rowCount: number | null }>; // eslint-disable-line @typescript-eslint/no-explicit-any

export interface AutomatiseringBrugDeps {
  crmLead?: (lade: Lade, config: Record<string, unknown>, context: Record<string, unknown>) => Promise<string>;
  mailSturen?: (lade: Lade, config: Record<string, unknown>, context: Record<string, unknown>) => Promise<string>;
  agendaAfspraak?: (lade: Lade, config: Record<string, unknown>, context: Record<string, unknown>) => Promise<string>;
  taakAanmaken?: (lade: Lade, config: Record<string, unknown>, context: Record<string, unknown>) => Promise<string>;
  meldingSturen?: (lade: Lade, config: Record<string, unknown>, context: Record<string, unknown>) => Promise<string>;
  werkbladNotitie?: (lade: Lade, config: Record<string, unknown>, context: Record<string, unknown>) => Promise<string>;
  httpWebhook?: (url: string, payload: Record<string, unknown>, config: Record<string, unknown>) => Promise<{ status: number }>;
}

export interface SiteBouwerAutomatiseringOpslag {
  lijstAutomatiseringen(lade: Lade, siteId: string): Promise<SiteAutomatisering[]>;
  haalAutomatisering(lade: Lade, siteId: string, id: string): Promise<SiteAutomatisering | null>;
  bewaarAutomatisering(
    lade: Lade,
    invoer: {
      siteId: string;
      id?: string;
      sleutel?: string;
      titel: string;
      omschrijving?: string;
      triggerSoort: AutomatiseringTriggerSoort;
      triggerConfig?: Record<string, unknown>;
      knopen: AutomatiseringKnoop[];
      verbindingen: AutomatiseringVerbinding[];
      actief?: boolean;
    },
  ): Promise<SiteAutomatisering>;
  verwijderAutomatisering(lade: Lade, siteId: string, id: string): Promise<boolean>;
  lijstRuns(lade: Lade, siteId: string, automatiseringId?: string): Promise<AutomatiseringRun[]>;

  vindActieveVoorTrigger(
    lade: Lade,
    siteId: string,
    triggerSoort: AutomatiseringTriggerSoort,
  ): Promise<SiteAutomatisering[]>;
  maakRun(
    lade: Lade,
    invoer: {
      automatiseringId: string;
      siteId: string;
      triggerSleutel: string;
      idempotentieSleutel?: string;
      status: AutomatiseringRunStatus;
      huidigeKnoopId: string;
      context: Record<string, unknown>;
      log: AutomatiseringRunLogItem[];
      uitvoerenNa: string;
    },
  ): Promise<{ run: AutomatiseringRun; nieuw: boolean }>;
  werkRunBij(
    runId: string,
    patch: {
      status: AutomatiseringRunStatus;
      huidigeKnoopId?: string;
      context?: Record<string, unknown>;
      log?: AutomatiseringRunLogItem[];
      fout?: string;
      uitvoerenNa?: string;
      afgerondOp?: string | null;
    },
  ): Promise<AutomatiseringRun | null>;
  claimDueRuns(limiet: number, nuIso: string): Promise<Array<{ run: AutomatiseringRun; automatisering: SiteAutomatisering; lade: Lade }>>;
}

const kloon = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const eigenaarSleutel = (l: Lade) => `${l.userId}::${l.ruimte}`;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID_RE.test(v);
const bObj = (b: unknown): Record<string, unknown> => (b && typeof b === 'object' && !Array.isArray(b) ? (b as Record<string, unknown>) : {});

const metLade = <T>(lade: Lade, fn: (q: Q) => Promise<T>): Promise<T> =>
  alsGebruiker(lade.userId, async (q) => {
    await q(`SELECT set_config('app.ruimte', $1, true)`, [lade.ruimte]);
    return fn(q);
  });

function mapAutoRow(r: Record<string, unknown>): SiteAutomatisering {
  return {
    id: String(r.id),
    siteId: String(r.site_id),
    sleutel: String(r.sleutel),
    titel: String(r.titel),
    omschrijving: String(r.omschrijving || ''),
    triggerSoort: String(r.trigger_soort || 'formulier.ingezonden') as AutomatiseringTriggerSoort,
    triggerConfig: (r.trigger_config_json && typeof r.trigger_config_json === 'object' ? r.trigger_config_json : {}) as Record<string, unknown>,
    knopen: (Array.isArray(r.knopen_json) ? r.knopen_json : []) as AutomatiseringKnoop[],
    verbindingen: (Array.isArray(r.verbindingen_json) ? r.verbindingen_json : []) as AutomatiseringVerbinding[],
    actief: r.actief !== false,
    versie: Math.max(1, Number(r.versie || 1)),
    aangemaaktOp: r.aangemaakt_op ? new Date(String(r.aangemaakt_op)).toISOString() : undefined,
    bijgewerktOp: r.bijgewerkt_op ? new Date(String(r.bijgewerkt_op)).toISOString() : undefined,
  };
}

function mapRunRow(r: Record<string, unknown>): AutomatiseringRun {
  const statusRuw = String(r.status || 'wachtend');
  const status: AutomatiseringRunStatus = ['wachtend', 'bezig', 'voltooid', 'mislukt', 'geannuleerd'].includes(statusRuw)
    ? (statusRuw as AutomatiseringRunStatus)
    : 'wachtend';
  return {
    id: String(r.id),
    automatiseringId: String(r.automatisering_id),
    siteId: String(r.site_id),
    triggerSleutel: String(r.trigger_sleutel || ''),
    idempotentieSleutel: String(r.idempotentie_sleutel || ''),
    status,
    huidigeKnoopId: String(r.huidige_knoop_id || ''),
    context: (r.context_json && typeof r.context_json === 'object' ? r.context_json : {}) as Record<string, unknown>,
    log: (Array.isArray(r.log_json) ? r.log_json : []) as AutomatiseringRunLogItem[],
    fout: String(r.fout || ''),
    uitvoerenNa: r.uitvoeren_na ? new Date(String(r.uitvoeren_na)).toISOString() : new Date().toISOString(),
    aangemaaktOp: r.aangemaakt_op ? new Date(String(r.aangemaakt_op)).toISOString() : new Date().toISOString(),
    bijgewerktOp: r.bijgewerkt_op ? new Date(String(r.bijgewerkt_op)).toISOString() : new Date().toISOString(),
    afgerondOp: r.afgerond_op ? new Date(String(r.afgerond_op)).toISOString() : null,
  };
}

/** Сховище автоматизацій в пам’яті для модульних і cron-тестів. */
export function geheugenSiteBouwerAutomatiseringOpslag(): SiteBouwerAutomatiseringOpslag {
  type AutoRec = { eigenaar: string; userId: string; ruimte: Lade['ruimte']; data: SiteAutomatisering };
  type RunRec = { eigenaar: string; userId: string; ruimte: Lade['ruimte']; data: AutomatiseringRun };

  const stromen = new Map<string, AutoRec>();
  const runs = new Map<string, RunRec>();

  return {
    async lijstAutomatiseringen(lade, siteId) {
      const eig = eigenaarSleutel(lade);
      return [...stromen.values()]
        .filter((r) => r.eigenaar === eig && r.data.siteId === siteId)
        .map((r) => kloon(r.data));
    },

    async haalAutomatisering(lade, siteId, id) {
      const eig = eigenaarSleutel(lade);
      const r = stromen.get(id);
      if (!r || r.eigenaar !== eig || r.data.siteId !== siteId) return null;
      return kloon(r.data);
    },

    async bewaarAutomatisering(lade, invoer) {
      const eig = eigenaarSleutel(lade);
      const dagCheck = valideerAutomatiseringDag(invoer.knopen, invoer.verbindingen);
      if (!dagCheck.ok) {
        throw new SiteBouwerFout(dagCheck.fout || 'AUTOMATISERING_ONGELDIG', 400, dagCheck.fouten);
      }
      const titel = String(invoer.titel || '').trim();
      if (!titel) throw new SiteBouwerFout('AUTOMATISERING_TITEL_ONTBREEKT', 400);
      const sleutel = normaliseerAutomatiseringSleutel(invoer.sleutel || titel);
      const nu = new Date().toISOString();

      if (invoer.id) {
        const cur = stromen.get(invoer.id);
        if (!cur || cur.eigenaar !== eig || cur.data.siteId !== invoer.siteId) {
          throw new SiteBouwerFout('AUTOMATISERING_NIET_GEVONDEN', 404);
        }
        cur.data = {
          ...cur.data,
          sleutel,
          titel,
          omschrijving: String(invoer.omschrijving ?? cur.data.omschrijving).trim(),
          triggerSoort: invoer.triggerSoort,
          triggerConfig: kloon(invoer.triggerConfig || {}),
          knopen: kloon(invoer.knopen),
          verbindingen: kloon(invoer.verbindingen),
          actief: invoer.actief !== false,
          versie: cur.data.versie + 1,
          bijgewerktOp: nu,
        };
        return kloon(cur.data);
      }

      const dup = [...stromen.values()].some((r) => r.eigenaar === eig && r.data.siteId === invoer.siteId && r.data.sleutel === sleutel);
      if (dup) throw new SiteBouwerFout('AUTOMATISERING_BESTAAT', 409);

      const nieuw: SiteAutomatisering = {
        id: randomUUID(),
        siteId: invoer.siteId,
        sleutel,
        titel,
        omschrijving: String(invoer.omschrijving || '').trim(),
        triggerSoort: invoer.triggerSoort,
        triggerConfig: kloon(invoer.triggerConfig || {}),
        knopen: kloon(invoer.knopen),
        verbindingen: kloon(invoer.verbindingen),
        actief: invoer.actief !== false,
        versie: 1,
        aangemaaktOp: nu,
        bijgewerktOp: nu,
      };
      stromen.set(nieuw.id, { eigenaar: eig, userId: lade.userId, ruimte: lade.ruimte, data: nieuw });
      return kloon(nieuw);
    },

    async verwijderAutomatisering(lade, siteId, id) {
      const eig = eigenaarSleutel(lade);
      const r = stromen.get(id);
      if (!r || r.eigenaar !== eig || r.data.siteId !== siteId) return false;
      stromen.delete(id);
      for (const [rid, rr] of runs.entries()) {
        if (rr.data.automatiseringId === id) runs.delete(rid);
      }
      return true;
    },

    async lijstRuns(lade, siteId, automatiseringId) {
      const eig = eigenaarSleutel(lade);
      return [...runs.values()]
        .filter((r) => r.eigenaar === eig && r.data.siteId === siteId && (!automatiseringId || r.data.automatiseringId === automatiseringId))
        .map((r) => kloon(r.data))
        .sort((a, b) => b.aangemaaktOp.localeCompare(a.aangemaaktOp));
    },

    async vindActieveVoorTrigger(lade, siteId, triggerSoort) {
      const eig = eigenaarSleutel(lade);
      return [...stromen.values()]
        .filter((r) => r.eigenaar === eig && r.data.siteId === siteId && r.data.actief && r.data.triggerSoort === triggerSoort)
        .map((r) => kloon(r.data));
    },

    async maakRun(lade, invoer) {
      const eig = eigenaarSleutel(lade);
      const idemp = String(invoer.idempotentieSleutel || '').trim();
      if (idemp) {
        const bestaand = [...runs.values()].find(
          (r) => r.data.automatiseringId === invoer.automatiseringId && r.data.idempotentieSleutel === idemp,
        );
        if (bestaand) return { run: kloon(bestaand.data), nieuw: false };
      }
      const nu = new Date().toISOString();
      const nieuw: AutomatiseringRun = {
        id: randomUUID(),
        automatiseringId: invoer.automatiseringId,
        siteId: invoer.siteId,
        triggerSleutel: invoer.triggerSleutel,
        idempotentieSleutel: idemp,
        status: invoer.status,
        huidigeKnoopId: invoer.huidigeKnoopId,
        context: kloon(invoer.context),
        log: kloon(invoer.log),
        fout: '',
        uitvoerenNa: invoer.uitvoerenNa,
        aangemaaktOp: nu,
        bijgewerktOp: nu,
        afgerondOp: invoer.status === 'voltooid' || invoer.status === 'mislukt' ? nu : null,
      };
      runs.set(nieuw.id, { eigenaar: eig, userId: lade.userId, ruimte: lade.ruimte, data: nieuw });
      return { run: kloon(nieuw), nieuw: true };
    },

    async werkRunBij(runId, patch) {
      const r = runs.get(runId);
      if (!r) return null;
      const nu = new Date().toISOString();
      r.data = {
        ...r.data,
        status: patch.status,
        huidigeKnoopId: patch.huidigeKnoopId ?? r.data.huidigeKnoopId,
        context: patch.context ? kloon(patch.context) : r.data.context,
        log: patch.log ? kloon(patch.log) : r.data.log,
        fout: patch.fout ?? r.data.fout,
        uitvoerenNa: patch.uitvoerenNa ?? r.data.uitvoerenNa,
        bijgewerktOp: nu,
        afgerondOp: patch.afgerondOp !== undefined ? patch.afgerondOp : r.data.afgerondOp,
      };
      return kloon(r.data);
    },

    async claimDueRuns(limiet, nuIso) {
      const nuMs = Date.parse(nuIso);
      const uit: Array<{ run: AutomatiseringRun; automatisering: SiteAutomatisering; lade: Lade }> = [];
      for (const r of runs.values()) {
        if (uit.length >= limiet) break;
        if (r.data.status !== 'wachtend') continue;
        if (Date.parse(r.data.uitvoerenNa) > nuMs) continue;
        const stroom = stromen.get(r.data.automatiseringId);
        if (!stroom || !stroom.data.actief) continue;
        r.data.status = 'bezig';
        r.data.bijgewerktOp = nuIso;
        uit.push({
          run: kloon(r.data),
          automatisering: kloon(stroom.data),
          lade: { userId: r.userId, ruimte: r.ruimte },
        });
      }
      return uit;
    },
  };
}

/** PostgreSQL-сховище автоматизацій під FORCE RLS за (user_id, ruimte). */
export const pgSiteBouwerAutomatiseringOpslag: SiteBouwerAutomatiseringOpslag = {
  async lijstAutomatiseringen(lade, siteId) {
    if (!isUuid(siteId)) return [];
    return metLade(lade, async (q) => {
      const { rows } = await q(
        `SELECT * FROM app.sitebouwer_automatiseringen WHERE site_id = $1 AND user_id = $2 AND ruimte = $3 ORDER BY bijgewerkt_op DESC`,
        [siteId, lade.userId, lade.ruimte],
      );
      return rows.map(mapAutoRow);
    });
  },

  async haalAutomatisering(lade, siteId, id) {
    if (!isUuid(siteId) || !isUuid(id)) return null;
    return metLade(lade, async (q) => {
      const row = (await q(
        `SELECT * FROM app.sitebouwer_automatiseringen WHERE id = $1 AND site_id = $2 AND user_id = $3 AND ruimte = $4 LIMIT 1`,
        [id, siteId, lade.userId, lade.ruimte],
      )).rows[0];
      return row ? mapAutoRow(row) : null;
    });
  },

  async bewaarAutomatisering(lade, invoer) {
    if (!isUuid(invoer.siteId)) throw new SiteBouwerFout('SITE_NIET_GEVONDEN', 404);
    const dagCheck = valideerAutomatiseringDag(invoer.knopen, invoer.verbindingen);
    if (!dagCheck.ok) throw new SiteBouwerFout(dagCheck.fout || 'AUTOMATISERING_ONGELDIG', 400, dagCheck.fouten);
    const titel = String(invoer.titel || '').trim();
    if (!titel) throw new SiteBouwerFout('AUTOMATISERING_TITEL_ONTBREEKT', 400);
    const sleutel = normaliseerAutomatiseringSleutel(invoer.sleutel || titel);

    try {
      return await metLade(lade, async (q) => {
        if (invoer.id) {
          if (!isUuid(invoer.id)) throw new SiteBouwerFout('AUTOMATISERING_NIET_GEVONDEN', 404);
          const upd = (await q(
            `UPDATE app.sitebouwer_automatiseringen
             SET sleutel = $5, titel = $6, omschrijving = $7, trigger_soort = $8, trigger_config_json = $9::jsonb,
                 knopen_json = $10::jsonb, verbindingen_json = $11::jsonb, actief = $12, versie = versie + 1, bijgewerkt_op = now()
             WHERE id = $1 AND site_id = $2 AND user_id = $3 AND ruimte = $4
             RETURNING *`,
            [
              invoer.id,
              invoer.siteId,
              lade.userId,
              lade.ruimte,
              sleutel,
              titel,
              String(invoer.omschrijving || '').trim(),
              invoer.triggerSoort,
              jsonbTekst(invoer.triggerConfig || {}),
              jsonbTekst(invoer.knopen),
              jsonbTekst(invoer.verbindingen),
              invoer.actief !== false,
            ],
          )).rows[0];
          if (!upd) throw new SiteBouwerFout('AUTOMATISERING_NIET_GEVONDEN', 404);
          return mapAutoRow(upd);
        }

        const ins = (await q(
          `INSERT INTO app.sitebouwer_automatiseringen (
             site_id, user_id, ruimte, sleutel, titel, omschrijving, trigger_soort,
             trigger_config_json, knopen_json, verbindingen_json, actief
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10::jsonb, $11)
           RETURNING *`,
          [
            invoer.siteId,
            lade.userId,
            lade.ruimte,
            sleutel,
            titel,
            String(invoer.omschrijving || '').trim(),
            invoer.triggerSoort,
            jsonbTekst(invoer.triggerConfig || {}),
            jsonbTekst(invoer.knopen),
            jsonbTekst(invoer.verbindingen),
            invoer.actief !== false,
          ],
        )).rows[0];
        return mapAutoRow(ins);
      });
    } catch (err) {
      if ((err as { code?: string })?.code === '23505') throw new SiteBouwerFout('AUTOMATISERING_BESTAAT', 409);
      throw err;
    }
  },

  async verwijderAutomatisering(lade, siteId, id) {
    if (!isUuid(siteId) || !isUuid(id)) return false;
    return metLade(lade, async (q) => {
      const r = await q(
        `DELETE FROM app.sitebouwer_automatiseringen WHERE id = $1 AND site_id = $2 AND user_id = $3 AND ruimte = $4`,
        [id, siteId, lade.userId, lade.ruimte],
      );
      return (r.rowCount ?? 0) > 0;
    });
  },

  async lijstRuns(lade, siteId, automatiseringId) {
    if (!isUuid(siteId)) return [];
    return metLade(lade, async (q) => {
      const params: unknown[] = [siteId, lade.userId, lade.ruimte];
      let where = `site_id = $1 AND user_id = $2 AND ruimte = $3`;
      if (automatiseringId && isUuid(automatiseringId)) {
        params.push(automatiseringId);
        where += ` AND automatisering_id = $${params.length}`;
      }
      const { rows } = await q(
        `SELECT * FROM app.sitebouwer_automatisering_runs WHERE ${where} ORDER BY aangemaakt_op DESC LIMIT 200`,
        params,
      );
      return rows.map(mapRunRow);
    });
  },

  async vindActieveVoorTrigger(lade, siteId, triggerSoort) {
    if (!isUuid(siteId)) return [];
    return metLade(lade, async (q) => {
      const { rows } = await q(
        `SELECT * FROM app.sitebouwer_automatiseringen
         WHERE site_id = $1 AND user_id = $2 AND ruimte = $3 AND actief = true AND trigger_soort = $4`,
        [siteId, lade.userId, lade.ruimte, triggerSoort],
      );
      return rows.map(mapAutoRow);
    });
  },

  async maakRun(lade, invoer) {
    const sys = getPool('systeem');
    const idemp = String(invoer.idempotentieSleutel || '').trim();
    if (idemp) {
      const ex = (await sys.query(
        `SELECT * FROM app.sitebouwer_automatisering_runs WHERE automatisering_id = $1 AND idempotentie_sleutel = $2 LIMIT 1`,
        [invoer.automatiseringId, idemp],
      )).rows[0];
      if (ex) return { run: mapRunRow(ex), nieuw: false };
    }
    const row = (await sys.query(
      `INSERT INTO app.sitebouwer_automatisering_runs (
         automatisering_id, site_id, user_id, ruimte, trigger_sleutel, idempotentie_sleutel,
         status, huidige_knoop_id, context_json, log_json, uitvoeren_na,
         afgerond_op
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10::jsonb, $11::timestamptz,
                 CASE WHEN $7 IN ('voltooid', 'mislukt') THEN now() ELSE NULL END)
       RETURNING *`,
      [
        invoer.automatiseringId,
        invoer.siteId,
        lade.userId,
        lade.ruimte,
        invoer.triggerSleutel,
        idemp,
        invoer.status,
        invoer.huidigeKnoopId,
        jsonbTekst(invoer.context),
        jsonbTekst(invoer.log),
        invoer.uitvoerenNa,
      ],
    )).rows[0];
    return { run: mapRunRow(row), nieuw: true };
  },

  async werkRunBij(runId, patch) {
    if (!isUuid(runId)) return null;
    const sys = getPool('systeem');
    const row = (await sys.query(
      `UPDATE app.sitebouwer_automatisering_runs
       SET status = $2,
           huidige_knoop_id = COALESCE($3, huidige_knoop_id),
           context_json = COALESCE($4::jsonb, context_json),
           log_json = COALESCE($5::jsonb, log_json),
           fout = COALESCE($6, fout),
           uitvoeren_na = COALESCE($7::timestamptz, uitvoeren_na),
           afgerond_op = CASE WHEN $2 IN ('voltooid', 'mislukt', 'geannuleerd') THEN now() ELSE afgerond_op END,
           bijgewerkt_op = now()
       WHERE id = $1
       RETURNING *`,
      [
        runId,
        patch.status,
        patch.huidigeKnoopId ?? null,
        patch.context ? jsonbTekst(patch.context) : null,
        patch.log ? jsonbTekst(patch.log) : null,
        patch.fout ?? null,
        patch.uitvoerenNa ?? null,
      ],
    )).rows[0];
    return row ? mapRunRow(row) : null;
  },

  async claimDueRuns(limiet, nuIso) {
    const sys = getPool('systeem');
    const { rows } = await sys.query(
      `WITH te_claimen AS (
         SELECT r.id
         FROM app.sitebouwer_automatisering_runs r
         JOIN app.sitebouwer_automatiseringen a ON a.id = r.automatisering_id
         WHERE r.status = 'wachtend'
           AND r.uitvoeren_na <= $1::timestamptz
           AND a.actief = true
         ORDER BY r.uitvoeren_na ASC
         LIMIT $2
         FOR UPDATE OF r SKIP LOCKED
       )
       UPDATE app.sitebouwer_automatisering_runs r
       SET status = 'bezig', bijgewerkt_op = now()
       FROM te_claimen tc
       WHERE r.id = tc.id
       RETURNING r.*`,
      [nuIso, Math.max(1, Math.min(100, limiet))],
    );
    const out: Array<{ run: AutomatiseringRun; automatisering: SiteAutomatisering; lade: Lade }> = [];
    for (const r of rows) {
      const aRow = (await sys.query(`SELECT * FROM app.sitebouwer_automatiseringen WHERE id = $1 LIMIT 1`, [r.automatisering_id])).rows[0];
      if (!aRow) continue;
      out.push({
        run: mapRunRow(r),
        automatisering: mapAutoRow(aRow),
        lade: { userId: String(r.user_id), ruimte: r.ruimte === 'technisch' ? 'technisch' : 'prive' },
      });
    }
    return out;
  },
};

function maakStandaardBrugDeps(): Required<AutomatiseringBrugDeps> {
  return {
    async crmLead(lade, config, context) {
      const contactRaw = (context.contact && typeof context.contact === 'object' ? context.contact : {}) as Record<string, unknown>;
      const res = await verwerkSiteBouwerCrmEnMeldingBrug({
        ownerUserId: lade.userId,
        ruimte: lade.ruimte,
        bronSoort: 'formulier',
        bronId: String(context.bronId || randomUUID()),
        siteId: String(context.siteId || ''),
        titel: String(config.titel || context.titel || 'Автоматизація SiteBouwer'),
        contact: {
          naam: String(contactRaw.naam || context.naam || 'Веб-контакт'),
          email: String(contactRaw.email || context.email || ''),
          telefoon: String(contactRaw.telefoon || context.telefoon || ''),
        },
        berichtTekst: String(config.bericht || context.samenvatting || 'Контакт з автоматизації SiteBouwer'),
        crmSync: true,
      });
      return `CRM: ${res.crmStatus}${res.klantId ? ` (${res.klantId})` : ''}`;
    },
    async mailSturen(lade, config, context) {
      const ontvanger = String(config.aan || (context.contact as Record<string, unknown> | undefined)?.email || '').trim();
      const onderwerp = String(config.onderwerp || 'Повідомлення з сайту').slice(0, 200);
      await slaGebeurtenisOp(lade, {
        externeSleutel: `sitebouwer:auto-mail:${randomUUID()}`,
        kanaal: 'app',
        subdomein: 'hub',
        bron: 'sitebouwer.automatisering',
        soort: 'sitebouwer.automatisering.mail',
        ernst: 'info',
        titel: `Підготовлено лист: ${onderwerp}`,
        bericht: ontvanger ? `Отримувач: ${ontvanger}` : 'Лист із потоку автоматизації',
        contextLabel: 'SiteBouwer · Пошта',
        link: `https://${SERVICE_HOSTS.mail}/`,
      }).catch(() => undefined);
      return ontvanger ? `Пошта → ${ontvanger}` : 'Пошта підготовлена';
    },
    async agendaAfspraak(lade, config, context) {
      const titel = String(config.titel || context.titel || 'Подія з автоматизації сайту').slice(0, 200);
      await slaGebeurtenisOp(lade, {
        externeSleutel: `sitebouwer:auto-agenda:${randomUUID()}`,
        kanaal: 'app',
        subdomein: 'hub',
        bron: 'sitebouwer.automatisering',
        soort: 'sitebouwer.automatisering.agenda',
        ernst: 'info',
        titel: `Календар: ${titel}`,
        bericht: 'Додано нагадування для Календаря та бронювання.',
        contextLabel: 'SiteBouwer · Календар',
        link: `https://${SERVICE_HOSTS.hub}/agenda`,
      }).catch(() => undefined);
      return `Календар: ${titel}`;
    },
    async taakAanmaken(lade, config, context) {
      const opslag = maakPgTakenOpslag();
      const sleutel = `sb-auto-${randomUUID().slice(0, 8)}`;
      const titel = String(config.titel || context.titel || 'Обробити звернення з сайту').slice(0, 160);
      await opslag.opslaan(lade, {
        taakSleutel: sleutel,
        titel,
        doel: String(config.doel || context.samenvatting || 'Створено автоматизацією SiteBouwer').slice(0, 500),
        status: 'open',
        prioriteit: 'normaal',
      });
      return `Завдання: ${sleutel}`;
    },
    async meldingSturen(lade, config, context) {
      const titel = String(config.titel || context.titel || 'Сповіщення автоматизації SiteBouwer').slice(0, 200);
      const bericht = String(config.bericht || context.samenvatting || 'Потік автоматизації виконав дію.').slice(0, 500);
      await slaGebeurtenisOp(lade, {
        externeSleutel: `sitebouwer:auto-melding:${randomUUID()}`,
        kanaal: 'app',
        subdomein: 'hub',
        bron: 'sitebouwer.automatisering',
        soort: 'sitebouwer.automatisering.melding',
        ernst: 'info',
        titel,
        bericht,
        contextLabel: 'SiteBouwer · Автоматизація',
        link: `https://${SERVICE_HOSTS.hub}/sites`,
      }).catch(() => undefined);
      await meld(lade.userId, 'sitebouwer_automatisering', titel, bericht, `https://${SERVICE_HOSTS.hub}/sites`).catch(() => undefined);
      return `Сповіщення: ${titel}`;
    },
    async werkbladNotitie(lade, config, context) {
      const titel = String(config.titel || context.titel || 'Нотатка з сайту').slice(0, 200);
      const inhoud = String(config.inhoud || context.samenvatting || JSON.stringify(context).slice(0, 1000));
      await notitieMaken(lade, {
        titel,
        inhoud,
        soort: 'tekst',
        kleur: 'geen',
        etiketten: ['sitebouwer', 'automatisering'],
        mapId: null,
        vast: false,
      }).catch(() => undefined);
      return `Werkblad-нотатка: ${titel}`;
    },
    async httpWebhook(url, payload) {
      const chk = isVeiligePubliekeWebhookUrl(url);
      if (!chk.ok) throw new Error(chk.reden || 'WEBHOOK_SSRF_GEWEIGERD');
      const res = await pinnedFetch(
        url,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        },
        10_000,
        1_048_576,
      );
      return { status: res.status };
    },
  };
}

async function voerActieUit(
  actieSoort: AutomatiseringActieSoort,
  lade: Lade,
  config: Record<string, unknown>,
  context: Record<string, unknown>,
  bruggen: Required<AutomatiseringBrugDeps>,
): Promise<string> {
  switch (actieSoort) {
    case 'crm.lead':
      return bruggen.crmLead(lade, config, context);
    case 'mail.sturen':
      return bruggen.mailSturen(lade, config, context);
    case 'agenda.afspraak':
      return bruggen.agendaAfspraak(lade, config, context);
    case 'taak.aanmaken':
      return bruggen.taakAanmaken(lade, config, context);
    case 'melding.sturen':
      return bruggen.meldingSturen(lade, config, context);
    case 'werkblad.notitie':
      return bruggen.werkbladNotitie(lade, config, context);
    case 'http.webhook': {
      const url = String(config.url || config.webhookUrl || '');
      const chk = isVeiligePubliekeWebhookUrl(url);
      if (!chk.ok) throw new Error(chk.reden || 'WEBHOOK_SSRF_GEWEIGERD');
      const res = await bruggen.httpWebhook(url, context, config);
      return `Webhook HTTP ${res.status}`;
    }
  }
}

async function voerDagVanafKnoopUit(
  lade: Lade,
  stroom: SiteAutomatisering,
  startKnoopId: string,
  context: Record<string, unknown>,
  log: AutomatiseringRunLogItem[],
  bruggen: Required<AutomatiseringBrugDeps>,
  nuMs: number,
  hervatVanVertraging = false,
): Promise<{
  status: AutomatiseringRunStatus;
  huidigeKnoopId: string;
  uitvoerenNa: string;
  fout: string;
}> {
  const knoopMap = new Map(stroom.knopen.map((k) => [k.id, k]));
  const uitgevoerdeSet = new Set<string>(
    Array.isArray(context._uitgevoerdeKnopen) ? context._uitgevoerdeKnopen.map(String) : [],
  );

  const uitgaande = (id: string, takFilter?: 'ja' | 'nee') =>
    stroom.verbindingen
      .filter((v) => {
        if (v.vanKnoopId !== id) return false;
        if (!takFilter) return true;
        return v.tak === takFilter || (!v.tak && takFilter === 'ja') || (v.tak === 'volgende' && takFilter === 'ja');
      })
      .map((v) => v.naarKnoopId);

  const wachtrij: string[] = [startKnoopId];
  let eersteKnoop = true;

  while (wachtrij.length > 0) {
    const id = wachtrij.shift()!;
    const knoop = knoopMap.get(id);
    if (!knoop) continue;
    const isHervatteVertraging = eersteKnoop && hervatVanVertraging && knoop.soort === 'vertraging';
    eersteKnoop = false;

    if (!isHervatteVertraging && uitgevoerdeSet.has(id)) continue;

    if (knoop.soort === 'trigger') {
      uitgevoerdeSet.add(id);
      log.push({ tijdstip: new Date(nuMs).toISOString(), knoopId: id, soort: 'trigger', status: 'uitgevoerd', samenvatting: knoop.label });
      for (const next of uitgaande(id)) wachtrij.push(next);
      continue;
    }

    if (knoop.soort === 'voorwaarde') {
      const waar = evalueerAutomatiseringVoorwaarde(knoop.config, context);
      uitgevoerdeSet.add(id);
      log.push({
        tijdstip: new Date(nuMs).toISOString(),
        knoopId: id,
        soort: 'voorwaarde',
        status: 'uitgevoerd',
        samenvatting: `${knoop.label} -> ${waar ? 'ja' : 'nee'}`,
      });
      for (const next of uitgaande(id, waar ? 'ja' : 'nee')) wachtrij.push(next);
      continue;
    }

    if (knoop.soort === 'vertraging') {
      const min = Math.max(0, Number(knoop.config?.minuten ?? knoop.config?.delayMinutes ?? 0));
      if (!isHervatteVertraging && min > 0) {
        const uitvoerenNa = new Date(nuMs + min * 60_000).toISOString();
        log.push({
          tijdstip: new Date(nuMs).toISOString(),
          knoopId: id,
          soort: 'vertraging',
          status: 'wachtend',
          samenvatting: `Пауза ${min} хв до ${uitvoerenNa}`,
        });
        context._uitgevoerdeKnopen = [...uitgevoerdeSet];
        return { status: 'wachtend', huidigeKnoopId: id, uitvoerenNa, fout: '' };
      }
      uitgevoerdeSet.add(id);
      log.push({ tijdstip: new Date(nuMs).toISOString(), knoopId: id, soort: 'vertraging', status: 'uitgevoerd', samenvatting: `${knoop.label} (завершено)` });
      for (const next of uitgaande(id)) wachtrij.push(next);
      continue;
    }

    if (knoop.soort === 'actie' && knoop.actieSoort) {
      try {
        const samenvatting = await voerActieUit(knoop.actieSoort, lade, knoop.config, context, bruggen);
        uitgevoerdeSet.add(id);
        log.push({ tijdstip: new Date(nuMs).toISOString(), knoopId: id, soort: 'actie', status: 'uitgevoerd', samenvatting });
        for (const next of uitgaande(id)) wachtrij.push(next);
      } catch (err) {
        const fout = err instanceof Error ? err.message : String(err);
        log.push({ tijdstip: new Date(nuMs).toISOString(), knoopId: id, soort: 'actie', status: 'mislukt', samenvatting: fout });
        context._uitgevoerdeKnopen = [...uitgevoerdeSet];
        return { status: 'mislukt', huidigeKnoopId: id, uitvoerenNa: new Date(nuMs).toISOString(), fout };
      }
    }
  }

  context._uitgevoerdeKnopen = [...uitgevoerdeSet];
  return { status: 'voltooid', huidigeKnoopId: '', uitvoerenNa: new Date(nuMs).toISOString(), fout: '' };
}

/** Запускає відповідні активні автоматизації для події тригера (виконує миттєві вузли та планує відкладені). */
export async function startAutomatiseringTrigger(
  opslag: SiteBouwerAutomatiseringOpslag,
  lade: Lade,
  invoer: {
    siteId: string;
    triggerSoort: AutomatiseringTriggerSoort;
    context: Record<string, unknown>;
    idempotentieSleutel?: string;
    automatiseringId?: string;
  },
  opties: { brugDeps?: AutomatiseringBrugDeps; nuMs?: number } = {},
): Promise<AutomatiseringRun[]> {
  const nuMs = opties.nuMs ?? Date.now();
  const bruggen: Required<AutomatiseringBrugDeps> = { ...maakStandaardBrugDeps(), ...(opties.brugDeps || {}) };
  const kandidaten = invoer.automatiseringId
    ? ([await opslag.haalAutomatisering(lade, invoer.siteId, invoer.automatiseringId)].filter(Boolean) as SiteAutomatisering[])
    : await opslag.vindActieveVoorTrigger(lade, invoer.siteId, invoer.triggerSoort);

  const gestarteRuns: AutomatiseringRun[] = [];
  for (const stroom of kandidaten) {
    const triggerKnoop = stroom.knopen.find((k) => k.soort === 'trigger') ?? stroom.knopen[0];
    if (!triggerKnoop) continue;
    const context = kloon(invoer.context);
    const log: AutomatiseringRunLogItem[] = [];
    const res = await voerDagVanafKnoopUit(lade, stroom, triggerKnoop.id, context, log, bruggen, nuMs, false);
    const aangemaakt = await opslag.maakRun(lade, {
      automatiseringId: stroom.id,
      siteId: stroom.siteId,
      triggerSleutel: invoer.triggerSoort,
      idempotentieSleutel: invoer.idempotentieSleutel ? `${stroom.id}:${invoer.idempotentieSleutel}` : '',
      status: res.status,
      huidigeKnoopId: res.huidigeKnoopId,
      context,
      log,
      uitvoerenNa: res.uitvoerenNa,
    });
    if (res.fout && aangemaakt.nieuw) {
      const bijgewerkt = await opslag.werkRunBij(aangemaakt.run.id, { status: res.status, fout: res.fout });
      gestarteRuns.push(bijgewerkt ?? aangemaakt.run);
    } else {
      gestarteRuns.push(aangemaakt.run);
    }
  }
  return gestarteRuns;
}

/**
 * Cron-виконавець відкладених вузлів `vertraging` (`status = 'wachtend' -> 'bezig' -> 'voltooid' | 'mislukt'`).
 * Приймає або PG pool (`verwerkDueAutomatiseringRuns(pool, { limiet })`), або опції `{ opslag, limiet, nuMs, brugDeps }`.
 */
export async function verwerkDueAutomatiseringRuns(
  poolOrOpties:
    | { query?: Q }
    | { opslag?: SiteBouwerAutomatiseringOpslag; limiet?: number; nuMs?: number; brugDeps?: AutomatiseringBrugDeps } = {},
  extraOpties: { opslag?: SiteBouwerAutomatiseringOpslag; limiet?: number; nuMs?: number; brugDeps?: AutomatiseringBrugDeps } = {},
): Promise<{ geclaimd: number; voltooid: number; wachtend: number; mislukt: number }> {
  const isPool = Boolean(poolOrOpties && typeof (poolOrOpties as { query?: unknown }).query === 'function');
  const opts = isPool ? extraOpties : (poolOrOpties as typeof extraOpties);
  const opslag = opts.opslag ?? pgSiteBouwerAutomatiseringOpslag;
  const limiet = Math.max(1, Math.min(100, Number(opts.limiet ?? 25) || 25));
  const nuMs = opts.nuMs ?? Date.now();
  const nuIso = new Date(nuMs).toISOString();
  const bruggen: Required<AutomatiseringBrugDeps> = { ...maakStandaardBrugDeps(), ...(opts.brugDeps || {}) };

  const geclaimde = await opslag.claimDueRuns(limiet, nuIso);
  let voltooid = 0;
  let wachtend = 0;
  let mislukt = 0;

  for (const item of geclaimde) {
    const context = kloon(item.run.context);
    const log = [...item.run.log];
    const startId = item.run.huidigeKnoopId || item.automatisering.knopen[0]?.id || '';
    const res = await voerDagVanafKnoopUit(item.lade, item.automatisering, startId, context, log, bruggen, nuMs, true);
    await opslag.werkRunBij(item.run.id, {
      status: res.status,
      huidigeKnoopId: res.huidigeKnoopId,
      context,
      log,
      fout: res.fout,
      uitvoerenNa: res.uitvoerenNa,
      afgerondOp: res.status === 'voltooid' || res.status === 'mislukt' ? new Date(nuMs).toISOString() : null,
    });
    if (res.status === 'voltooid') voltooid += 1;
    else if (res.status === 'wachtend') wachtend += 1;
    else if (res.status === 'mislukt') mislukt += 1;
  }

  return { geclaimd: geclaimde.length, voltooid, wachtend, mislukt };
}

/** Cron-обробник для `cron.json` (`sitebouwer-automatisering`) та `server/cron.ts`. */
export async function sitebouwerAutomatiseringCron(
  event: Record<string, unknown> = {},
): Promise<{ statusCode: number; body: string }> {
  try {
    const payload = (event.payload && typeof event.payload === 'object' ? event.payload : {}) as Record<string, unknown>;
    const limiet = Math.max(1, Math.min(100, Number(payload.limiet ?? payload.batchLimit ?? 25) || 25));
    const uitslag = await verwerkDueAutomatiseringRuns(getPool('systeem'), { limiet });
    return { statusCode: 200, body: JSON.stringify({ ok: true, ...uitslag }) };
  } catch (err) {
    return {
      statusCode: 200,
      body: JSON.stringify({
        ok: false,
        reason: err instanceof Error ? err.message.slice(0, 120) : 'SITEBOUWER_AUTO_CRON_FAILED',
      }),
    };
  }
}

// ---------------------------------------------------------------------------
// Захищені маршрути власника: /api/owner/sitebouwer/automatisering/*
// ---------------------------------------------------------------------------

export interface SiteBouwerAutomatiseringRouteDeps {
  requireSession: RequireSession;
  vlagAan: (user: { id: string }) => Promise<boolean>;
  opslag?: SiteBouwerAutomatiseringOpslag;
  ladeFn?: (userId: string, body: unknown) => Promise<Lade>;
  auditFn?: typeof auditToevoegen;
  rateLimitFn?: typeof rateLimit;
  brugDeps?: AutomatiseringBrugDeps;
}

async function standaardLade(userId: string, body: unknown): Promise<Lade> {
  const tab = bObj(body).tabContext;
  try {
    return { userId, ruimte: await gegevensRuimteVeilig(userId, { tabContext: typeof tab === 'string' ? tab : '' }) };
  } catch {
    return { userId, ruimte: 'prive' };
  }
}

export function createSiteBouwerAutomatiseringRoutes(deps: SiteBouwerAutomatiseringRouteDeps) {
  const opslag = deps.opslag ?? pgSiteBouwerAutomatiseringOpslag;
  const ladeFn = deps.ladeFn ?? standaardLade;
  const auditFn = deps.auditFn ?? auditToevoegen;
  const rlFn = deps.rateLimitFn ?? rateLimit;

  const toegang = async (ctx: Ctx, sleutelLimiet: string, maxPerMin = 90) => {
    const auth = await deps.requireSession(ctx.event, ctx.body);
    if ('errorCode' in auth) {
      return { fout: error(auth.errorCode, auth.errorCode.includes('FORBIDDEN') ? 403 : 401) };
    }
    const aan = await deps.vlagAan({ id: auth.user.id }).catch(() => false);
    if (!aan) {
      return {
        fout: json(
          {
            ok: false,
            error: 'VLAG_UIT',
            messageUk: 'Функцію SiteBouwer (sitebouwer-v1) ще не ввімкнено.',
            messageNl: 'SiteBouwer (sitebouwer-v1) is nog niet ingeschakeld.',
          },
          403,
        ),
      };
    }
    const lim = await rlFn(`sitebouwer:auto:${sleutelLimiet}:${auth.user.id}`, maxPerMin, 60);
    if (!lim.ok) {
      return { fout: json({ ok: false, error: 'RATE_LIMITED', retryAfter: lim.retryAfter }, 429) };
    }
    const lade = await ladeFn(auth.user.id, ctx.body);
    return { auth, lade, body: bObj(ctx.body) };
  };

  const afhandelen = (err: unknown) => {
    if (err instanceof SiteBouwerFout) {
      return json({ ok: false, error: err.code, details: err.details ?? null }, err.status);
    }
    throw err;
  };

  const audit = async (userId: string, action: string, lade: Lade, details: Record<string, unknown> = {}) => {
    await auditFn({
      ownerId: userId,
      actorId: userId,
      action,
      type: 'sitebouwer',
      result: 'success',
      details: { ...details, ruimte: lade.ruimte },
    }).catch(() => undefined);
  };

  return {
    'POST /api/owner/sitebouwer/automatisering/overzicht': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'overzicht', 120);
      if ('fout' in r) return r.fout;
      try {
        const siteId = String(r.body.siteId || '');
        const [automatiseringen, runs] = await Promise.all([
          opslag.lijstAutomatiseringen(r.lade, siteId),
          opslag.lijstRuns(r.lade, siteId),
        ]);
        return json({ ok: true, ruimte: r.lade.ruimte, automatiseringen, runs });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/automatisering/opslaan': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'opslaan', 60);
      if ('fout' in r) return r.fout;
      try {
        const siteId = String(r.body.siteId || '').trim();
        if (!siteId) return json({ ok: false, error: 'SITE_ID_ONTBREEKT' }, 400);
        const automatisering = await opslag.bewaarAutomatisering(r.lade, {
          siteId,
          id: typeof r.body.id === 'string' ? r.body.id : undefined,
          sleutel: typeof r.body.sleutel === 'string' ? r.body.sleutel : undefined,
          titel: String(r.body.titel || ''),
          omschrijving: typeof r.body.omschrijving === 'string' ? r.body.omschrijving : undefined,
          triggerSoort: String(r.body.triggerSoort || 'formulier.ingezonden') as AutomatiseringTriggerSoort,
          triggerConfig: bObj(r.body.triggerConfig),
          knopen: Array.isArray(r.body.knopen) ? (r.body.knopen as AutomatiseringKnoop[]) : [],
          verbindingen: Array.isArray(r.body.verbindingen) ? (r.body.verbindingen as AutomatiseringVerbinding[]) : [],
          actief: r.body.actief !== false,
        });
        await audit(r.auth.user.id, 'owner.sitebouwer.automatisering.opslaan', r.lade, { siteId, automatiseringId: automatisering.id });
        return json({ ok: true, automatisering });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/automatisering/verwijderen': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'verwijderen', 40);
      if ('fout' in r) return r.fout;
      try {
        const siteId = String(r.body.siteId || '');
        const id = String(r.body.id || '');
        const gewist = await opslag.verwijderAutomatisering(r.lade, siteId, id);
        if (gewist) await audit(r.auth.user.id, 'owner.sitebouwer.automatisering.opslaan', r.lade, { siteId, automatiseringId: id, verwijderd: true });
        return json({ ok: gewist });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/automatisering/uitvoeren': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'uitvoeren', 40);
      if ('fout' in r) return r.fout;
      try {
        const siteId = String(r.body.siteId || '');
        const automatiseringId = typeof r.body.id === 'string' ? r.body.id : undefined;
        const triggerSoort = String(r.body.triggerSoort || 'formulier.ingezonden') as AutomatiseringTriggerSoort;
        const runs = await startAutomatiseringTrigger(
          opslag,
          r.lade,
          {
            siteId,
            triggerSoort,
            automatiseringId,
            context: bObj(r.body.context),
            idempotentieSleutel: typeof r.body.idempotentieSleutel === 'string' ? r.body.idempotentieSleutel : undefined,
          },
          { brugDeps: deps.brugDeps },
        );
        await audit(r.auth.user.id, 'owner.sitebouwer.automatisering.uitvoeren', r.lade, {
          siteId,
          automatiseringId: automatiseringId || '',
          runs: runs.length,
        });
        return json({ ok: true, runs });
      } catch (e) { return afhandelen(e); }
    }],

    'POST /api/owner/sitebouwer/automatisering/runs/overzicht': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'runs', 120);
      if ('fout' in r) return r.fout;
      try {
        const siteId = String(r.body.siteId || '');
        const automatiseringId = typeof r.body.automatiseringId === 'string' ? r.body.automatiseringId : undefined;
        const runs = await opslag.lijstRuns(r.lade, siteId, automatiseringId);
        return json({ ok: true, runs });
      } catch (e) { return afhandelen(e); }
    }],
  };
}
