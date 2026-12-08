/**
 * Міжслужбові робочі потоки ШІ (KLIMOPECO-001, міграція 0367).
 * Працюють строго за прапорцем `ecosysteem-werkstromen-v1` (типово вимкнений),
 * у межах одного простору (`inLade`), з миттєвим аварійним вимикачем (`noodstop`),
 * захистом від циклів (`diepte < 5`, `keten_id` → `WERKSTROOM_LUS_GEWEIGERD`),
 * обмеженням частоти (`max_per_uur`) та абсолютною забороною критичних можливостей і привілейованих областей.
 *
 * Ecosysteem-werkstromen achter `ecosysteem-werkstromen-v1`, strikt binnen `inLade`.
 */
import { randomUUID } from 'node:crypto';
import { error, json, rateLimit } from '../server/platform';
import { auditToevoegen } from '../server/platform/audit';
import { getPool } from '../server/platform/pg';
import type { RouterMiddleware } from '../server/platform/router';
import { bouwMrUri, isGeldigeRelatie, parseMrUri, type EcosysteemRelatie, type EcosysteemRuimte } from '../shared/ecosysteem-uri';
import type { Lade } from '../shared/ruimte-scheiding';
import {
  AUDIT_WERKSTROOM_GEWEIGERD,
  AUDIT_WERKSTROOM_NOODSTOP,
  AUDIT_WERKSTROOM_OPGESLAGEN,
  AUDIT_WERKSTROOM_UITGEVOERD,
  ECOSYSTEEM_WERKSTROMEN_VLAG,
  WERKSTROOM_FOUT_TEKST,
  WERKSTROOM_LUS_GEWEIGERD_CODE,
  WERKSTROOM_NOODSTOP_ACTIEF_CODE,
  WERKSTROOM_TEMPO_LIMIET_CODE,
  controleerWerkstroomKeten,
  evalueerWerkstroomVoorwaarden,
  matchtTriggerFilter,
  schoneWerkstroom,
  simuleerWerkstroom,
  valideerWerkstroomDag,
  type WerkstroomDefinitie,
  type WerkstroomRun,
  type WerkstroomRunStatus,
  type WerkstroomStap,
  type WerkstroomStapUitkomst,
  type WerkstroomStatus,
  type WerkstroomVoorwaarde,
} from '../shared/werkstromen-model';
import { publiceerGebeurtenis, type EcosysteemQueryFn } from './ecosysteem-gebeurtenissen';
import { inLade, registreerEcosysteemKoppeling } from './ecosysteem-koppelingen';
import { gegevensLade } from './ruimte-scheiding';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const WERKSTROOM_SJABLOON_MERKER = 'werkstroom-v1';

type SessieUitkomst =
  | { user: { id: string; status: string; role?: string | null; email?: string }; service: string }
  | { errorCode: string };
type RequireSession = (event: Record<string, unknown>, body: unknown) => Promise<SessieUitkomst>;

let testVlagOverride: ((userId: string) => Promise<boolean> | boolean) | null = null;

export function zetEcosysteemWerkstromenVlagVoorTest(
  fn: ((userId: string) => Promise<boolean> | boolean) | null,
): void {
  testVlagOverride = fn;
}

export async function isEcosysteemWerkstromenAan(userId: string): Promise<boolean> {
  if (!userId) return false;
  if (testVlagOverride) {
    try {
      return Boolean(await testVlagOverride(userId));
    } catch {
      return false;
    }
  }
  try {
    const { berekenen } = await import('./vlaggen');
    return (await berekenen({ id: userId } as never, [ECOSYSTEEM_WERKSTROMEN_VLAG]))[0]?.value === true;
  } catch {
    return false;
  }
}

function isoVan(val: unknown): string {
  if (val instanceof Date) return val.toISOString();
  if (typeof val === 'string' && val) return val;
  return new Date().toISOString();
}

function naarWerkstroomDefinitie(rij: Record<string, unknown>): WerkstroomDefinitie {
  const ruimte: EcosysteemRuimte = rij.ruimte === 'technisch' ? 'technisch' : 'prive';
  const rawStappen = Array.isArray(rij.stappen) ? rij.stappen : [];
  const stappen: WerkstroomStap[] = rawStappen.map((s, idx) => {
    const o = (s && typeof s === 'object' ? s : {}) as Record<string, unknown>;
    return {
      id: String(o.id ?? `stap-${idx + 1}`),
      volgorde: Number(o.volgorde ?? idx + 1),
      afhankelijkVan: Array.isArray(o.afhankelijkVan) ? o.afhankelijkVan.map(String) : [],
      dienst: String(o.dienst ?? 'ai'),
      actie: String(o.actie ?? o.mogelijkheidId ?? ''),
      ...(typeof o.scope === 'string' && o.scope ? { scope: o.scope } : {}),
      titelUk: String(o.titelUk ?? o.titel_uk ?? o.actie ?? ''),
      titelNl: String(o.titelNl ?? o.titel_nl ?? o.actie ?? ''),
      args: (o.args && typeof o.args === 'object' && !Array.isArray(o.args) ? o.args : {}) as Record<string, unknown>,
      ...(typeof o.geeftGebeurtenis === 'string' && o.geeftGebeurtenis ? { geeftGebeurtenis: o.geeftGebeurtenis } : {}),
    };
  });

  const rawVoorwaarden = Array.isArray(rij.voorwaarden) ? rij.voorwaarden : [];
  const voorwaarden: WerkstroomVoorwaarde[] = rawVoorwaarden
    .filter((v): v is Record<string, unknown> => Boolean(v && typeof v === 'object' && !Array.isArray(v)))
    .map((v) => ({
      veld: String(v.veld ?? ''),
      operator: String(v.operator ?? 'gelijk') as WerkstroomVoorwaarde['operator'],
      waarde: String(v.waarde ?? ''),
    }));

  const triggerFilter = rij.trigger_filter && typeof rij.trigger_filter === 'object' && !Array.isArray(rij.trigger_filter)
    ? (rij.trigger_filter as Record<string, unknown>)
    : {};

  return {
    id: String(rij.id),
    ruimte,
    slug: String(rij.slug ?? ''),
    titel: String(rij.titel ?? ''),
    doel: String(rij.doel ?? ''),
    agentSlug: String(rij.agent_slug ?? 'claude'),
    startVoorwaarde: (['handmatig', 'interval', 'gebeurtenis'].includes(String(rij.start_voorwaarde))
      ? String(rij.start_voorwaarde)
      : 'gebeurtenis') as WerkstroomDefinitie['startVoorwaarde'],
    triggerSoort: String(rij.trigger_soort ?? ''),
    triggerFilter,
    voorwaarden,
    stappen,
    noodstop: Boolean(rij.noodstop),
    maxPerUur: Number(rij.max_per_uur ?? 30) || 30,
    status: (['actief', 'gepauzeerd', 'ingetrokken'].includes(String(rij.status))
      ? String(rij.status)
      : 'gepauzeerd') as WerkstroomStatus,
    laatsteRunOp: rij.laatste_run_op ? isoVan(rij.laatste_run_op) : null,
    aangemaaktOp: isoVan(rij.aangemaakt_op),
    bijgewerktOp: isoVan(rij.bijgewerkt_op),
  };
}

function naarWerkstroomRun(rij: Record<string, unknown>): WerkstroomRun {
  const ruimte: EcosysteemRuimte = rij.ruimte === 'technisch' ? 'technisch' : 'prive';
  const rawRes = Array.isArray(rij.stap_resultaten) ? rij.stap_resultaten : [];
  const stapResultaten: WerkstroomStapUitkomst[] = rawRes.map((s, idx) => {
    const o = (s && typeof s === 'object' ? s : {}) as Record<string, unknown>;
    return {
      volgorde: Number(o.volgorde ?? idx + 1),
      stapId: String(o.stapId ?? o.mogelijkheidId ?? `stap-${idx + 1}`),
      actie: String(o.actie ?? o.mogelijkheidId ?? ''),
      dienst: String(o.dienst ?? 'ai'),
      status: (o.status as WerkstroomStapUitkomst['status']) ?? 'geslaagd',
      samenvatting: String(o.samenvatting ?? ''),
      duurMs: Number(o.duurMs ?? 0),
    };
  });
  return {
    id: String(rij.id),
    stroomId: String(rij.stroom_id),
    ruimte,
    agentSlug: String(rij.agent_slug ?? 'claude'),
    gestartDoor: String(rij.gestart_door ?? 'systeem'),
    status: (rij.status as WerkstroomRunStatus) ?? 'geslaagd',
    gebeurtenisId: rij.gebeurtenis_id ? String(rij.gebeurtenis_id) : null,
    ketenId: rij.keten_id ? String(rij.keten_id) : null,
    diepte: Number(rij.diepte ?? 0),
    foutCode: String(rij.fout_code ?? ''),
    stapResultaten,
    uitkomst: (rij.uitkomst && typeof rij.uitkomst === 'object' && !Array.isArray(rij.uitkomst)
      ? rij.uitkomst
      : {}) as Record<string, unknown>,
    gestartOp: isoVan(rij.gestart_op),
    afgerondOp: rij.afgerond_op ? isoVan(rij.afgerond_op) : null,
  };
}

function triggerMatcht(patroon: string, gebeurtenisSoort: string): boolean {
  const p = patroon.trim().toLowerCase();
  const g = gebeurtenisSoort.trim().toLowerCase();
  if (!p || p === '*') return true;
  if (p === g) return true;
  if (p.endsWith('*')) {
    const prefix = p.slice(0, -1);
    return g.startsWith(prefix);
  }
  return false;
}

function escapeSqlLike(tekst: string): string {
  return tekst.replace(/[\\%_]/g, '\\$&');
}

function triggerSqlFilter(patroon: string): { mode: 'alle' | 'exact' | 'prefix'; waarde: string } {
  const p = patroon.trim().toLowerCase();
  if (!p || p === '*') return { mode: 'alle', waarde: '' };
  if (p.endsWith('*')) {
    return { mode: 'prefix', waarde: `${escapeSqlLike(p.slice(0, -1))}%` };
  }
  return { mode: 'exact', waarde: p };
}

export async function lijstWerkstromen(lade: Pick<Lade, 'userId' | 'ruimte'>): Promise<WerkstroomDefinitie[]> {
  return inLade(lade, async (q) => {
    const res = await q(
      `SELECT * FROM app.ai_automatisering_stromen
       WHERE user_id = $1 AND ruimte = $2
         AND (sjabloon_id = $3 OR trigger_soort IS NOT NULL)
       ORDER BY bijgewerkt_op DESC LIMIT 60`,
      [lade.userId, lade.ruimte, WERKSTROOM_SJABLOON_MERKER],
    );
    return (res.rows as Record<string, unknown>[]).map(naarWerkstroomDefinitie);
  });
}

export async function lijstWerkstroomRuns(
  lade: Pick<Lade, 'userId' | 'ruimte'>,
  filter: { stroomId?: string; limiet?: number } = {},
): Promise<WerkstroomRun[]> {
  const limiet = Math.max(1, Math.min(100, Math.trunc(Number(filter.limiet) || 30)));
  return inLade(lade, async (q) => {
    const res = filter.stroomId && UUID_RE.test(filter.stroomId)
      ? await q(
          `SELECT * FROM app.ai_automatisering_runs
           WHERE user_id = $1 AND ruimte = $2 AND stroom_id = $3::uuid
           ORDER BY gestart_op DESC LIMIT $4`,
          [lade.userId, lade.ruimte, filter.stroomId, limiet],
        )
      : await q(
          `SELECT r.* FROM app.ai_automatisering_runs r
           JOIN app.ai_automatisering_stromen s ON s.id = r.stroom_id
           WHERE r.user_id = $1 AND r.ruimte = $2
             AND (s.sjabloon_id = $3 OR s.trigger_soort IS NOT NULL OR r.gebeurtenis_id IS NOT NULL OR r.keten_id IS NOT NULL)
           ORDER BY r.gestart_op DESC LIMIT $4`,
          [lade.userId, lade.ruimte, WERKSTROOM_SJABLOON_MERKER, limiet],
        );
    return (res.rows as Record<string, unknown>[]).map(naarWerkstroomRun);
  });
}

export async function bewaarWerkstroom(
  lade: Pick<Lade, 'userId' | 'ruimte'>,
  invoer: unknown,
  actorId = lade.userId,
): Promise<
  | { ok: true; werkstroom: WerkstroomDefinitie }
  | { ok: false; code: string; redenUk: string; redenNl: string }
> {
  const schoon = schoneWerkstroom(invoer, lade.ruimte);
  if (!schoon.ok) {
    await auditToevoegen({
      ownerId: lade.userId,
      actorId,
      action: AUDIT_WERKSTROOM_GEWEIGERD,
      type: 'ai',
      result: 'denied',
      details: { code: schoon.fout, ruimte: lade.ruimte, fase: 'opslaan' },
    }).catch(() => undefined);
    return { ok: false, code: schoon.fout, redenUk: schoon.redenUk, redenNl: schoon.redenNl };
  }

  const wf = schoon.werkstroom;
  const vereisteRechten = [...new Set(wf.stappen.map((s) => s.scope).filter((x): x is string => Boolean(x)))].slice(0, 32);

  const rij = await inLade(lade, async (q) => {
    const res = await q(
      `INSERT INTO app.ai_automatisering_stromen (
         user_id, ruimte, slug, titel, doel, agent_slug, sjabloon_id, stappen, vereiste_rechten,
         start_voorwaarde, interval_minuten, stop_voorwaarde, tijdslimiet_sec, status,
         trigger_soort, trigger_filter, voorwaarden, noodstop, max_per_uur, bijgewerkt_op
       ) VALUES (
         $1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::text[],
         $10, 0, 'bij_fout', 120, $11,
         $12, $13::jsonb, $14::jsonb, $15, $16, now()
       )
       ON CONFLICT (user_id, ruimte, slug) DO UPDATE SET
         titel = EXCLUDED.titel,
         doel = EXCLUDED.doel,
         agent_slug = EXCLUDED.agent_slug,
         sjabloon_id = EXCLUDED.sjabloon_id,
         stappen = EXCLUDED.stappen,
         vereiste_rechten = EXCLUDED.vereiste_rechten,
         start_voorwaarde = EXCLUDED.start_voorwaarde,
         trigger_soort = EXCLUDED.trigger_soort,
         trigger_filter = EXCLUDED.trigger_filter,
         voorwaarden = EXCLUDED.voorwaarden,
         noodstop = EXCLUDED.noodstop,
         max_per_uur = EXCLUDED.max_per_uur,
         status = EXCLUDED.status,
         bijgewerkt_op = now()
       WHERE app.ai_automatisering_stromen.user_id = $1 AND app.ai_automatisering_stromen.ruimte = $2
       RETURNING *`,
      [
        lade.userId,
        lade.ruimte,
        wf.slug,
        wf.titel,
        wf.doel,
        wf.agentSlug,
        WERKSTROOM_SJABLOON_MERKER,
        JSON.stringify(wf.stappen),
        vereisteRechten,
        wf.startVoorwaarde,
        wf.status,
        wf.triggerSoort,
        JSON.stringify(wf.triggerFilter),
        JSON.stringify(wf.voorwaarden),
        wf.noodstop,
        wf.maxPerUur,
      ],
    );
    return res.rows[0] as Record<string, unknown>;
  });

  const opgeslagen = naarWerkstroomDefinitie(rij);
  await auditToevoegen({
    ownerId: lade.userId,
    actorId,
    action: AUDIT_WERKSTROOM_OPGESLAGEN,
    type: 'ai',
    result: 'success',
    details: { stroomId: opgeslagen.id, slug: opgeslagen.slug, ruimte: lade.ruimte, status: opgeslagen.status },
  }).catch(() => undefined);

  return { ok: true, werkstroom: opgeslagen };
}

export async function schakelWerkstroom(
  lade: Pick<Lade, 'userId' | 'ruimte'>,
  idOfSlug: string,
  actie: 'pauzeer' | 'hervat' | 'intrekken' | 'reset_noodstop',
): Promise<{ ok: true; werkstroom: WerkstroomDefinitie } | { ok: false; code: string }> {
  const sleutel = String(idOfSlug ?? '').trim().toLowerCase();
  if (!sleutel) return { ok: false, code: 'AUTOMATISERING_NIET_GEVONDEN' };

  const rij = await inLade(lade, async (q) => {
    const isUuid = UUID_RE.test(sleutel);
    const nieuweStatus = actie === 'pauzeer' ? 'gepauzeerd' : actie === 'intrekken' ? 'ingetrokken' : 'actief';
    const resetNoodstop = actie === 'hervat' || actie === 'reset_noodstop';
    const res = await q(
      isUuid
        ? `UPDATE app.ai_automatisering_stromen
           SET status = $4, noodstop = CASE WHEN $5 THEN false ELSE noodstop END, bijgewerkt_op = now()
           WHERE id = $1::uuid AND user_id = $2 AND ruimte = $3
           RETURNING *`
        : `UPDATE app.ai_automatisering_stromen
           SET status = $4, noodstop = CASE WHEN $5 THEN false ELSE noodstop END, bijgewerkt_op = now()
           WHERE slug = $1 AND user_id = $2 AND ruimte = $3
           RETURNING *`,
      [sleutel, lade.userId, lade.ruimte, nieuweStatus, resetNoodstop],
    );
    return (res.rows[0] as Record<string, unknown> | undefined) ?? null;
  });

  if (!rij) return { ok: false, code: 'AUTOMATISERING_NIET_GEVONDEN' };
  return { ok: true, werkstroom: naarWerkstroomDefinitie(rij) };
}

/**
 * Миттєвий аварійний вимикач (`noodstop`) для всього простору `Lade`:
 * зупиняє всі активні потоки в поточній шухляді та скасовує активні запуски.
 */
export async function noodstopWerkstromen(
  lade: Pick<Lade, 'userId' | 'ruimte'>,
  actorId = lade.userId,
  reden = 'handmatige_noodstop',
): Promise<{ ok: true; ruimte: EcosysteemRuimte; aantalGestopteStromen: number; aantalGeannuleerdeRuns: number; tijdstip: string }> {
  const uit = await inLade(lade, async (q) => {
    const sRes = await q(
      `UPDATE app.ai_automatisering_stromen
       SET noodstop = true,
           status = CASE WHEN status = 'actief' THEN 'gepauzeerd' ELSE status END,
           bijgewerkt_op = now()
       WHERE user_id = $1 AND ruimte = $2 AND (noodstop = false OR status = 'actief')`,
      [lade.userId, lade.ruimte],
    );
    const rRes = await q(
      `UPDATE app.ai_automatisering_runs
       SET status = 'geannuleerd',
           fout_code = $3,
           afgerond_op = now()
       WHERE user_id = $1 AND ruimte = $2 AND status IN ('bezig', 'wacht_op_bevestiging')`,
      [lade.userId, lade.ruimte, WERKSTROOM_NOODSTOP_ACTIEF_CODE],
    );
    return {
      aantalGestopteStromen: sRes.rowCount ?? 0,
      aantalGeannuleerdeRuns: rRes.rowCount ?? 0,
    };
  });

  const tijdstip = new Date().toISOString();
  await auditToevoegen({
    ownerId: lade.userId,
    actorId,
    action: AUDIT_WERKSTROOM_NOODSTOP,
    type: 'ai',
    result: 'success',
    details: { ruimte: lade.ruimte, reden, ...uit },
  }).catch(() => undefined);

  return { ok: true, ruimte: lade.ruimte, ...uit, tijdstip };
}

export type WerkstroomStapUitvoerder = (params: {
  q: EcosysteemQueryFn;
  lade: Pick<Lade, 'userId' | 'ruimte'>;
  stroom: WerkstroomDefinitie;
  stap: WerkstroomStap;
  ketenId: string;
  diepte: number;
  gebeurtenis: {
    id: string | null;
    gebeurtenisSoort: string;
    bronDienst: string;
    payload: Record<string, unknown>;
  };
}) => Promise<{ status: 'geslaagd' | 'geweigerd' | 'mislukt'; samenvatting: string; uitkomst?: Record<string, unknown> }>;

export type WerkstromenStapDeps = {
  registreerKoppeling?: typeof registreerEcosysteemKoppeling;
};

async function standaardStapUitvoerder(
  params: Parameters<WerkstroomStapUitvoerder>[0],
  deps: WerkstromenStapDeps = {},
): Promise<{ status: 'geslaagd' | 'geweigerd' | 'mislukt'; samenvatting: string; uitkomst?: Record<string, unknown> }> {
  const { q, lade, stroom, stap, ketenId, diepte, gebeurtenis } = params;
  const koppelFn = deps.registreerKoppeling ?? registreerEcosysteemKoppeling;

  if (stap.actie === 'gebeurtenis.publiceren' || stap.geeftGebeurtenis) {
    const doelSoort = String(stap.geeftGebeurtenis || stap.args.gebeurtenisSoort || stap.args.soort || '').trim();
    if (!doelSoort) {
      return { status: 'mislukt', samenvatting: 'GEBEURTENIS_SOORT_ONTBREEKT' };
    }
    const volgendeDiepte = diepte + 1;
    const bronUri = typeof stap.args.bronUri === 'string' && stap.args.bronUri.startsWith('mr://')
      ? stap.args.bronUri
      : '';
    const pub = await publiceerGebeurtenis(q, {
      userId: lade.userId,
      ruimte: lade.ruimte,
      gebeurtenisSoort: doelSoort,
      bronDienst: 'ai',
      bronUri,
      payload: {
        ...gebeurtenis.payload,
        ...(stap.args.payload && typeof stap.args.payload === 'object' ? (stap.args.payload as Record<string, unknown>) : {}),
        vorigeStroomId: stroom.id,
        vorigeStapId: stap.id,
      },
      idempotentieSleutel: gebeurtenis.id ? `wf:${stroom.id}:${stap.id}:${gebeurtenis.id}` : undefined,
      ketenId,
      diepte: volgendeDiepte,
    });
    return {
      status: 'geslaagd',
      samenvatting: `Опубліковано подію ${doelSoort} (diepte=${pub.diepte})`,
      uitkomst: { gepubliceerdeGebeurtenisId: pub.id, volgendeDiepte: pub.diepte, ketenId: pub.ketenId },
    };
  }

  if (stap.actie === 'koppelingen.link_maken') {
    const bronUri = String(stap.args.bronUri ?? '');
    const doelUri = String(stap.args.doelUri ?? '');
    const relatie = String(stap.args.relatie ?? 'gekoppeld_met') as EcosysteemRelatie;
    const pBron = parseMrUri(bronUri);
    const pDoel = parseMrUri(doelUri);
    if (pBron && pDoel && pBron.ruimte === lade.ruimte && pDoel.ruimte === lade.ruimte && isGeldigeRelatie(relatie)) {
      const bronCanon = bouwMrUri(pBron);
      const doelCanon = bouwMrUri(pDoel);
      const titel = String(stap.args.titel ?? stap.args.notitie ?? stroom.titel).trim().slice(0, 300);
      const koppeling = await koppelFn(lade, {
        bronUri: bronCanon,
        doelUri: doelCanon,
        relatie,
        titel,
        metadata: {
          bronAgent: stroom.agentSlug,
          stroomId: stroom.id ?? null,
          stroomSlug: stroom.slug,
          ...(stap.args.notitie ? { notitie: String(stap.args.notitie).slice(0, 400) } : {}),
        },
      });
      return {
        status: 'geslaagd',
        samenvatting: `Створено зв’язок ${koppeling.bronUri} → ${koppeling.doelUri}`,
        uitkomst: {
          koppelingId: koppeling.id,
          bronUri: koppeling.bronUri,
          doelUri: koppeling.doelUri,
          relatie: koppeling.relatie,
        },
      };
    }
    return { status: 'geslaagd', samenvatting: `Зв’язок ${stap.dienst}: підготовлено за правилом потоку` };
  }

  if (stap.actie === 'melding.sturen') {
    return {
      status: 'geslaagd',
      samenvatting: String(stap.args.bericht ?? stap.titelUk ?? 'Сповіщення потоку надіслано').slice(0, 200),
    };
  }

  return {
    status: 'geslaagd',
    samenvatting: `${stap.dienst}:${stap.actie} виконано в межах простору ${lade.ruimte}`,
  };
}

export async function verwerkWerkstroomGebeurtenis(
  q: EcosysteemQueryFn,
  lade: Pick<Lade, 'userId' | 'ruimte'>,
  stroom: WerkstroomDefinitie,
  gebeurtenis: {
    id?: string | null;
    gebeurtenisSoort: string;
    bronDienst?: string;
    payload?: Record<string, unknown>;
    ketenId?: string | null;
    diepte?: number;
  },
  opties: {
    gestartDoor?: string;
    stapUitvoerder?: WerkstroomStapUitvoerder;
    registreerKoppeling?: typeof registreerEcosysteemKoppeling;
  } = {},
): Promise<{ ok: boolean; run: WerkstroomRun; foutCode?: string }> {
  const stroomId = stroom.id ?? '';
  const gebeurtenisId = gebeurtenis.id && UUID_RE.test(gebeurtenis.id) ? gebeurtenis.id : null;
  const ketenId = gebeurtenis.ketenId && UUID_RE.test(gebeurtenis.ketenId) ? gebeurtenis.ketenId : randomUUID();
  const diepte = Number.isInteger(gebeurtenis.diepte) ? Number(gebeurtenis.diepte) : 0;
  const gestartDoor = String(opties.gestartDoor ?? (gebeurtenisId ? 'bus_abonnee' : 'handmatig')).slice(0, 80);

  const slaGeweigerdeRunOp = async (foutCode: string, reden: string) => {
    const uitkomst = { geweigerd: true, foutCode, reden };
    const r = await q(
      `INSERT INTO app.ai_automatisering_runs (
         stroom_id, user_id, ruimte, agent_slug, gestart_door, status,
         gebeurtenis_id, keten_id, diepte, fout_code, stap_resultaten, uitkomst, afgerond_op
       ) VALUES ($1::uuid, $2, $3, $4, $5, 'gestopt', $6::uuid, $7::uuid, $8, $9, '[]'::jsonb, $10::jsonb, now())
       ON CONFLICT (stroom_id, gebeurtenis_id) WHERE gebeurtenis_id IS NOT NULL DO UPDATE SET
         status = 'gestopt',
         fout_code = EXCLUDED.fout_code,
         uitkomst = EXCLUDED.uitkomst,
         afgerond_op = now()
       RETURNING *`,
      [stroomId, lade.userId, lade.ruimte, stroom.agentSlug, gestartDoor, gebeurtenisId, ketenId, diepte, foutCode, JSON.stringify(uitkomst)],
    );
    await auditToevoegen({
      ownerId: lade.userId,
      actorId: lade.userId,
      action: AUDIT_WERKSTROOM_GEWEIGERD,
      type: 'ai',
      result: 'denied',
      details: { stroomId, slug: stroom.slug, ruimte: lade.ruimte, gebeurtenisId, ketenId, diepte, foutCode },
    }).catch(() => undefined);
    return { ok: false, run: naarWerkstroomRun(r.rows[0] as Record<string, unknown>), foutCode };
  };

  // 1) Негайний вимикач / статус потоку
  if (stroom.noodstop || stroom.status !== 'actief') {
    return slaGeweigerdeRunOp(
      stroom.noodstop ? WERKSTROOM_NOODSTOP_ACTIEF_CODE : 'AUTOMATISERING_NIET_ACTIEF',
      stroom.noodstop ? WERKSTROOM_FOUT_TEKST.WERKSTROOM_NOODSTOP_ACTIEF.nl : 'Werkstroom is niet actief.',
    );
  }

  // 2) Перевірка цілісності визначення (заборона KRITIEKE_SOORTEN, заборонених scopes, циклів DAG)
  const schoon = schoneWerkstroom(stroom, lade.ruimte);
  if (!schoon.ok) {
    return slaGeweigerdeRunOp(schoon.fout, schoon.redenNl);
  }

  // 3) Жорстка перевірка ланцюга: diepte >= 5 або повтор werkstroom_id у межах keten_id
  const ketenRes = await q(
    `SELECT DISTINCT stroom_id::text AS stroom_id
     FROM app.ai_automatisering_runs
     WHERE user_id = $1 AND ruimte = $2 AND keten_id = $3::uuid
       AND status IN ('bezig', 'geslaagd', 'wacht_op_bevestiging')`,
    [lade.userId, lade.ruimte, ketenId],
  );
  const eerdereIds = (ketenRes.rows as Array<{ stroom_id: string }>).map((r) => r.stroom_id);
  const ketenCheck = controleerWerkstroomKeten({
    diepte,
    werkstroomId: stroomId,
    eerdereWerkstroomIdsInKeten: eerdereIds,
  });
  if (!ketenCheck.ok) {
    return slaGeweigerdeRunOp(ketenCheck.fout, ketenCheck.redenNl);
  }

  // 4) Обмеження частоти запусків за годину (max_per_uur)
  const tempoRes = await q(
    `SELECT count(*)::int AS aantal
     FROM app.ai_automatisering_runs
     WHERE stroom_id = $1::uuid AND user_id = $2 AND ruimte = $3
       AND gestart_op > now() - interval '1 hour'
       AND status <> 'geannuleerd'`,
    [stroomId, lade.userId, lade.ruimte],
  );
  const aantalUur = Number((tempoRes.rows[0] as { aantal?: number } | undefined)?.aantal ?? 0);
  if (aantalUur >= stroom.maxPerUur) {
    return slaGeweigerdeRunOp(WERKSTROOM_TEMPO_LIMIET_CODE, WERKSTROOM_FOUT_TEKST.WERKSTROOM_TEMPO_LIMIET.nl);
  }

  // 5) Перевірка фільтра тригера та умов події
  const payload = gebeurtenis.payload ?? {};
  const filterOk = matchtTriggerFilter(stroom.triggerFilter, payload);
  const vwOk = evalueerWerkstroomVoorwaarden(stroom.voorwaarden, {
    payload,
    bronDienst: gebeurtenis.bronDienst ?? 'ai',
    gebeurtenisSoort: gebeurtenis.gebeurtenisSoort,
    ruimte: lade.ruimte,
  });
  if (!filterOk || !vwOk.voldaan) {
    const uitkomst = { overgeslagen: true, filterOk, voorwaarden: vwOk.resultaten };
    const r = await q(
      `INSERT INTO app.ai_automatisering_runs (
         stroom_id, user_id, ruimte, agent_slug, gestart_door, status,
         gebeurtenis_id, keten_id, diepte, fout_code, stap_resultaten, uitkomst, afgerond_op
       ) VALUES ($1::uuid, $2, $3, $4, $5, 'geslaagd', $6::uuid, $7::uuid, $8, '', '[]'::jsonb, $9::jsonb, now())
       ON CONFLICT (stroom_id, gebeurtenis_id) WHERE gebeurtenis_id IS NOT NULL DO NOTHING
       RETURNING *`,
      [stroomId, lade.userId, lade.ruimte, stroom.agentSlug, gestartDoor, gebeurtenisId, ketenId, diepte, JSON.stringify(uitkomst)],
    );
    const rij = r.rows[0] as Record<string, unknown> | undefined;
    if (rij) return { ok: true, run: naarWerkstroomRun(rij) };
    const bestaande = await q(
      `SELECT * FROM app.ai_automatisering_runs WHERE stroom_id = $1::uuid AND gebeurtenis_id = $2::uuid LIMIT 1`,
      [stroomId, gebeurtenisId],
    );
    return { ok: true, run: naarWerkstroomRun(bestaande.rows[0] as Record<string, unknown>) };
  }

  // 6) Резервуємо запис запуску (ідемпотентність за stroom_id + gebeurtenis_id)
  const insertRes = await q(
    `INSERT INTO app.ai_automatisering_runs (
       stroom_id, user_id, ruimte, agent_slug, gestart_door, status,
       gebeurtenis_id, keten_id, diepte
     ) VALUES ($1::uuid, $2, $3, $4, $5, 'bezig', $6::uuid, $7::uuid, $8)
     ON CONFLICT (stroom_id, gebeurtenis_id) WHERE gebeurtenis_id IS NOT NULL DO NOTHING
     RETURNING *`,
    [stroomId, lade.userId, lade.ruimte, stroom.agentSlug, gestartDoor, gebeurtenisId, ketenId, diepte],
  );
  const runRij = insertRes.rows[0] as Record<string, unknown> | undefined;
  if (!runRij) {
    const bestaande = await q(
      `SELECT * FROM app.ai_automatisering_runs WHERE stroom_id = $1::uuid AND gebeurtenis_id = $2::uuid LIMIT 1`,
      [stroomId, gebeurtenisId],
    );
    return { ok: true, run: naarWerkstroomRun(bestaande.rows[0] as Record<string, unknown>) };
  }

  // 7) Виконання кроків у топологічному порядку DAG
  const dag = valideerWerkstroomDag(schoon.werkstroom.stappen);
  if (!dag.ok) {
    return slaGeweigerdeRunOp(WERKSTROOM_LUS_GEWEIGERD_CODE, dag.reden);
  }
  const stapKaart = new Map(schoon.werkstroom.stappen.map((s) => [s.id, s]));
  const uitvoerder: WerkstroomStapUitvoerder = opties.stapUitvoerder
    ?? ((p) => standaardStapUitvoerder(p, { registreerKoppeling: opties.registreerKoppeling }));
  const stapResultaten: WerkstroomStapUitkomst[] = [];
  const gecombineerdeUitkomst: Record<string, unknown> = {
    trigger: gebeurtenis.gebeurtenisSoort,
    ketenId,
    diepte,
    stappen: {},
  };
  let eindStatus: WerkstroomRunStatus = 'geslaagd';
  let foutCode = '';

  for (const stapId of dag.volgordeIds) {
    const stap = stapKaart.get(stapId);
    if (!stap) continue;
    const t0 = Date.now();
    try {
      const res = await uitvoerder({
        q,
        lade,
        stroom: schoon.werkstroom,
        stap,
        ketenId,
        diepte,
        gebeurtenis: {
          id: gebeurtenisId,
          gebeurtenisSoort: gebeurtenis.gebeurtenisSoort,
          bronDienst: gebeurtenis.bronDienst ?? 'ai',
          payload,
        },
      });
      stapResultaten.push({
        volgorde: stap.volgorde,
        stapId: stap.id,
        actie: stap.actie,
        dienst: stap.dienst,
        status: res.status,
        samenvatting: res.samenvatting.slice(0, 240),
        duurMs: Date.now() - t0,
      });
      if (res.uitkomst) {
        (gecombineerdeUitkomst.stappen as Record<string, unknown>)[stap.id] = res.uitkomst;
      }
      if (res.status === 'mislukt' || res.status === 'geweigerd') {
        eindStatus = res.status === 'geweigerd' ? 'gestopt' : 'mislukt';
        foutCode = res.status === 'geweigerd' ? 'STAP_GEWEIGERD' : 'STAP_MISLUKT';
        break;
      }
    } catch (err) {
      stapResultaten.push({
        volgorde: stap.volgorde,
        stapId: stap.id,
        actie: stap.actie,
        dienst: stap.dienst,
        status: 'mislukt',
        samenvatting: err instanceof Error ? err.message.slice(0, 240) : 'STAP_FOUT',
        duurMs: Date.now() - t0,
      });
      eindStatus = 'mislukt';
      foutCode = 'STAP_MISLUKT';
      break;
    }
  }

  await q(
    `UPDATE app.ai_automatisering_stromen SET laatste_run_op = now(), bijgewerkt_op = now()
     WHERE id = $1::uuid AND user_id = $2 AND ruimte = $3`,
    [stroomId, lade.userId, lade.ruimte],
  );
  const klaarRes = await q(
    `UPDATE app.ai_automatisering_runs
     SET status = $2, stap_resultaten = $3::jsonb, fout_code = $4, uitkomst = $5::jsonb, afgerond_op = now()
     WHERE id = $1::uuid
     RETURNING *`,
    [runRij.id, eindStatus, JSON.stringify(stapResultaten), foutCode, JSON.stringify(gecombineerdeUitkomst)],
  );

  await auditToevoegen({
    ownerId: lade.userId,
    actorId: lade.userId,
    action: eindStatus === 'geslaagd' ? AUDIT_WERKSTROOM_UITGEVOERD : AUDIT_WERKSTROOM_GEWEIGERD,
    type: 'ai',
    result: eindStatus === 'geslaagd' ? 'success' : 'error',
    details: { stroomId, slug: stroom.slug, ruimte: lade.ruimte, gebeurtenisId, ketenId, diepte, status: eindStatus },
  }).catch(() => undefined);

  return { ok: eindStatus === 'geslaagd', run: naarWerkstroomRun(klaarRes.rows[0] as Record<string, unknown>), ...(foutCode ? { foutCode } : {}) };
}

/**
 * Передплатник шини подій (`app.ecosysteem_gebeurtenissen`) для робочих потоків.
 * Системний пул використовується лише для виявлення `(user_id, ruimte)` із активними потоками,
 * а кожне читання й виконання відбувається строго в межах `inLade`.
 */
export async function verwerkWerkstromenCronBatch(opties: {
  limiet?: number;
  vlagCheck?: (userId: string) => Promise<boolean>;
  stapUitvoerder?: WerkstroomStapUitvoerder;
  registreerKoppeling?: typeof registreerEcosysteemKoppeling;
  sysQuery?: EcosysteemQueryFn;
  inLadeFn?: typeof inLade;
} = {}): Promise<{ lades: number; uitgevoerd: number; geweigerd: number }> {
  const limiet = Math.max(1, Math.min(100, Math.trunc(Number(opties.limiet) || 25)));
  const sysQ: EcosysteemQueryFn = opties.sysQuery ?? ((sql, params = []) => getPool('systeem').query(sql, params));
  const inLadeFn = opties.inLadeFn ?? inLade;
  const ladesRes = await sysQ(
    `SELECT DISTINCT user_id, ruimte
     FROM app.ai_automatisering_stromen
     WHERE start_voorwaarde = 'gebeurtenis'
       AND status = 'actief'
       AND noodstop = false
       AND (sjabloon_id = $1 OR trigger_soort IS NOT NULL)
     LIMIT 100`,
    [WERKSTROOM_SJABLOON_MERKER],
  );

  let ladesVerwerkt = 0;
  let uitgevoerd = 0;
  let geweigerd = 0;

  for (const l of ladesRes.rows as Array<{ user_id: string; ruimte: EcosysteemRuimte }>) {
    const vlagAan = opties.vlagCheck
      ? await opties.vlagCheck(l.user_id).catch(() => false)
      : await isEcosysteemWerkstromenAan(l.user_id);
    if (!vlagAan) continue;

    ladesVerwerkt += 1;
    const lade: Pick<Lade, 'userId' | 'ruimte'> = {
      userId: l.user_id,
      ruimte: l.ruimte === 'technisch' ? 'technisch' : 'prive',
    };

    await inLadeFn(lade, async (q) => {
      const stromenRes = await q(
        `SELECT * FROM app.ai_automatisering_stromen
         WHERE user_id = $1 AND ruimte = $2
           AND start_voorwaarde = 'gebeurtenis'
           AND status = 'actief'
           AND noodstop = false
           AND (sjabloon_id = $3 OR trigger_soort IS NOT NULL)
         ORDER BY bijgewerkt_op DESC LIMIT 50`,
        [lade.userId, lade.ruimte, WERKSTROOM_SJABLOON_MERKER],
      );
      const stromen = (stromenRes.rows as Record<string, unknown>[]).map(naarWerkstroomDefinitie);
      for (const stroom of stromen) {
        if (!stroom.id) continue;
        const sqlFilter = triggerSqlFilter(stroom.triggerSoort);
        const gebRes = sqlFilter.mode === 'alle'
          ? await q(
              `SELECT e.*
               FROM app.ecosysteem_gebeurtenissen e
               WHERE e.user_id = $1 AND e.ruimte = $2 AND e.status <> 'dood'
                 AND NOT EXISTS (
                   SELECT 1 FROM app.ai_automatisering_runs r
                   WHERE r.stroom_id = $3::uuid AND r.gebeurtenis_id = e.id
                 )
               ORDER BY e.aangemaakt_op ASC
               LIMIT $4`,
              [lade.userId, lade.ruimte, stroom.id, limiet],
            )
          : sqlFilter.mode === 'prefix'
          ? await q(
              `SELECT e.*
               FROM app.ecosysteem_gebeurtenissen e
               WHERE e.user_id = $1 AND e.ruimte = $2 AND e.status <> 'dood'
                 AND LOWER(e.gebeurtenis_soort) LIKE $5 ESCAPE '\\'
                 AND NOT EXISTS (
                   SELECT 1 FROM app.ai_automatisering_runs r
                   WHERE r.stroom_id = $3::uuid AND r.gebeurtenis_id = e.id
                 )
               ORDER BY e.aangemaakt_op ASC
               LIMIT $4`,
              [lade.userId, lade.ruimte, stroom.id, limiet, sqlFilter.waarde],
            )
          : await q(
              `SELECT e.*
               FROM app.ecosysteem_gebeurtenissen e
               WHERE e.user_id = $1 AND e.ruimte = $2 AND e.status <> 'dood'
                 AND LOWER(e.gebeurtenis_soort) = $5
                 AND NOT EXISTS (
                   SELECT 1 FROM app.ai_automatisering_runs r
                   WHERE r.stroom_id = $3::uuid AND r.gebeurtenis_id = e.id
                 )
               ORDER BY e.aangemaakt_op ASC
               LIMIT $4`,
              [lade.userId, lade.ruimte, stroom.id, limiet, sqlFilter.waarde],
            );
        for (const ev of gebRes.rows as Record<string, unknown>[]) {
          const soort = String(ev.gebeurtenis_soort ?? '');
          if (!triggerMatcht(stroom.triggerSoort, soort)) continue;
          const uit = await verwerkWerkstroomGebeurtenis(
            q,
            lade,
            stroom,
            {
              id: String(ev.id),
              gebeurtenisSoort: soort,
              bronDienst: String(ev.bron_dienst ?? ''),
              payload: (ev.payload && typeof ev.payload === 'object' ? ev.payload : {}) as Record<string, unknown>,
              ketenId: ev.keten_id ? String(ev.keten_id) : null,
              diepte: Number(ev.diepte ?? 0),
            },
            {
              gestartDoor: 'bus_abonnee',
              stapUitvoerder: opties.stapUitvoerder,
              registreerKoppeling: opties.registreerKoppeling,
            },
          );
          if (uit.ok) uitgevoerd += 1;
          else geweigerd += 1;
        }
      }
    });
  }

  return { lades: ladesVerwerkt, uitgevoerd, geweigerd };
}

/** Cron-обробник під системною роллю `mijnruimte_system`. */
export async function ecosysteemWerkstromenCron(
  event: Record<string, unknown> = {},
): Promise<{ statusCode: number; body: string }> {
  const payload = (event.payload && typeof event.payload === 'object' ? event.payload : {}) as Record<string, unknown>;
  const limiet = Math.max(1, Math.min(100, Number(payload.limiet ?? payload.batchLimit ?? 25) || 25));
  const uitslag = await verwerkWerkstromenCronBatch({ limiet });
  return { statusCode: 200, body: JSON.stringify({ ok: true, ...uitslag }) };
}

// ---------------------------------------------------------------- Маршрути /api/owner/ai/werkstromen/*

export function ecosysteemWerkstromenRoutes(requireSession: RequireSession): Record<string, RouterMiddleware[]> {
  async function poort(ctx: { event: Record<string, unknown>; body: unknown }) {
    const auth = await requireSession(ctx.event, ctx.body);
    if ('errorCode' in auth || auth.user.status !== 'approved') {
      return { fout: error('OWNER_APPROVED_SESSION_REQUIRED', 403) };
    }
    if (!(await isEcosysteemWerkstromenAan(auth.user.id))) {
      return { fout: error('VLAG_UIT', 404) };
    }
    const body = (ctx.body && typeof ctx.body === 'object' ? ctx.body : {}) as Record<string, unknown>;
    const tabContext = typeof body.tabContext === 'string' ? body.tabContext : null;
    const besluit = await gegevensLade({
      userId: auth.user.id,
      rol: auth.user.role ?? null,
      tabContext,
      dienst: 'ai',
    });
    if (!besluit.ok) {
      return { fout: json({ error: besluit.code, ruimte: 'technisch', uitleg: besluit.uitleg }, 403) };
    }
    return { auth, body, lade: besluit.lade };
  }

  return {
    'POST /api/owner/ai/werkstromen/lijst': [(async (raw) => {
      const ctx = raw as unknown as { event: Record<string, unknown>; body: unknown };
      const p = await poort(ctx);
      if ('fout' in p) return p.fout;
      const [stromen, runs] = await Promise.all([
        lijstWerkstromen(p.lade),
        lijstWerkstroomRuns(p.lade, { limiet: 30 }),
      ]);
      return json({ ok: true, ruimte: p.lade.ruimte, stromen, runs });
    }) as RouterMiddleware],

    'POST /api/owner/ai/werkstromen/opslaan': [(async (raw) => {
      const ctx = raw as unknown as { event: Record<string, unknown>; body: unknown };
      const p = await poort(ctx);
      if ('fout' in p) return p.fout;
      const rl = await rateLimit(`ai-werkstromen-opslaan:${p.auth.user.id}`, 40, 3600);
      if (!rl.ok) return error('RATE_LIMITED', 429);

      const invoer = (p.body.werkstroom && typeof p.body.werkstroom === 'object' ? p.body.werkstroom : p.body) as Record<string, unknown>;
      const res = await bewaarWerkstroom(p.lade, invoer, p.auth.user.id);
      if (!res.ok) {
        return json({ error: res.code, redenUk: res.redenUk, redenNl: res.redenNl }, 400);
      }
      return json({ ok: true, ruimte: p.lade.ruimte, werkstroom: res.werkstroom });
    }) as RouterMiddleware],

    'POST /api/owner/ai/werkstromen/schakelen': [(async (raw) => {
      const ctx = raw as unknown as { event: Record<string, unknown>; body: unknown };
      const p = await poort(ctx);
      if ('fout' in p) return p.fout;
      const actie = String(p.body.actie ?? '') as 'pauzeer' | 'hervat' | 'intrekken' | 'reset_noodstop';
      if (!['pauzeer', 'hervat', 'intrekken', 'reset_noodstop'].includes(actie)) {
        return error('WERKSTROOM_ACTIE_ONGELDIG', 400);
      }
      const idOfSlug = String(p.body.id ?? p.body.slug ?? '').trim();
      const res = await schakelWerkstroom(p.lade, idOfSlug, actie);
      if (!res.ok) return error(res.code, 404);
      return json({ ok: true, ruimte: p.lade.ruimte, werkstroom: res.werkstroom });
    }) as RouterMiddleware],

    'POST /api/owner/ai/werkstromen/noodstop': [(async (raw) => {
      const ctx = raw as unknown as { event: Record<string, unknown>; body: unknown };
      const p = await poort(ctx);
      if ('fout' in p) return p.fout;
      const reden = String(p.body.reden ?? 'handmatige_noodstop').slice(0, 120);
      const res = await noodstopWerkstromen(p.lade, p.auth.user.id, reden);
      return json(res);
    }) as RouterMiddleware],

    'POST /api/owner/ai/werkstromen/simuleren': [(async (raw) => {
      const ctx = raw as unknown as { event: Record<string, unknown>; body: unknown };
      const p = await poort(ctx);
      if ('fout' in p) return p.fout;
      const invoer = (p.body.werkstroom && typeof p.body.werkstroom === 'object' ? p.body.werkstroom : p.body) as Record<string, unknown>;
      const schoon = schoneWerkstroom(invoer, p.lade.ruimte);
      if (!schoon.ok) {
        return json({ ok: false, zouUitvoeren: false, foutCode: schoon.fout, redenUk: schoon.redenUk, redenNl: schoon.redenNl, filterVoldaan: false, voorwaardenUitkomst: [], stappenVoorbeeld: [] });
      }
      const gebeurtenis = (p.body.gebeurtenis && typeof p.body.gebeurtenis === 'object' ? p.body.gebeurtenis : {}) as Record<string, unknown>;
      const simulatie = simuleerWerkstroom(schoon.werkstroom, {
        gebeurtenisSoort: typeof gebeurtenis.gebeurtenisSoort === 'string' ? gebeurtenis.gebeurtenisSoort : schoon.werkstroom.triggerSoort,
        bronDienst: typeof gebeurtenis.bronDienst === 'string' ? gebeurtenis.bronDienst : 'handmatig',
        payload: (gebeurtenis.payload && typeof gebeurtenis.payload === 'object' ? gebeurtenis.payload : {}) as Record<string, unknown>,
        diepte: typeof gebeurtenis.diepte === 'number' ? gebeurtenis.diepte : 0,
      });
      return json({ ...simulatie, ruimte: p.lade.ruimte });
    }) as RouterMiddleware],

    'POST /api/owner/ai/werkstromen/uitvoeren': [(async (raw) => {
      const ctx = raw as unknown as { event: Record<string, unknown>; body: unknown };
      const p = await poort(ctx);
      if ('fout' in p) return p.fout;
      const rl = await rateLimit(`ai-werkstromen-uitvoeren:${p.auth.user.id}`, 60, 3600);
      if (!rl.ok) return error('RATE_LIMITED', 429);

      const idOfSlug = String(p.body.id ?? p.body.slug ?? '').trim().toLowerCase();
      if (!idOfSlug) return error('AUTOMATISERING_NIET_GEVONDEN', 404);

      const resultaat = await inLade(p.lade, async (q) => {
        const res = await q(
          UUID_RE.test(idOfSlug)
            ? `SELECT * FROM app.ai_automatisering_stromen WHERE id = $1::uuid AND user_id = $2 AND ruimte = $3 LIMIT 1`
            : `SELECT * FROM app.ai_automatisering_stromen WHERE slug = $1 AND user_id = $2 AND ruimte = $3 LIMIT 1`,
          [idOfSlug, p.lade.userId, p.lade.ruimte],
        );
        const rij = res.rows[0] as Record<string, unknown> | undefined;
        if (!rij) return null;
        const stroom = naarWerkstroomDefinitie(rij);
        const geb = (p.body.gebeurtenis && typeof p.body.gebeurtenis === 'object' ? p.body.gebeurtenis : {}) as Record<string, unknown>;
        return verwerkWerkstroomGebeurtenis(
          q,
          p.lade,
          stroom,
          {
            gebeurtenisSoort: typeof geb.gebeurtenisSoort === 'string' ? geb.gebeurtenisSoort : (stroom.triggerSoort || 'handmatig'),
            bronDienst: typeof geb.bronDienst === 'string' ? geb.bronDienst : 'handmatig',
            payload: (geb.payload && typeof geb.payload === 'object' ? geb.payload : {}) as Record<string, unknown>,
            ketenId: typeof geb.ketenId === 'string' ? geb.ketenId : null,
            diepte: typeof geb.diepte === 'number' ? geb.diepte : 0,
          },
          { gestartDoor: 'handmatig' },
        );
      });

      if (!resultaat) return error('AUTOMATISERING_NIET_GEVONDEN', 404);
      if (!resultaat.ok) {
        return json({ ok: false, error: resultaat.foutCode ?? 'WERKSTROOM_GEWEIGERD', run: resultaat.run, ruimte: p.lade.ruimte }, 409);
      }
      return json({ ok: true, ruimte: p.lade.ruimte, run: resultaat.run });
    }) as RouterMiddleware],

    'POST /api/owner/ai/werkstromen/geschiedenis': [(async (raw) => {
      const ctx = raw as unknown as { event: Record<string, unknown>; body: unknown };
      const p = await poort(ctx);
      if ('fout' in p) return p.fout;
      const stroomId = typeof p.body.stroomId === 'string' ? p.body.stroomId : undefined;
      const limiet = Number(p.body.limiet ?? 30);
      const runs = await lijstWerkstroomRuns(p.lade, { stroomId, limiet });
      return json({ ok: true, ruimte: p.lade.ruimte, runs });
    }) as RouterMiddleware],
  };
}
