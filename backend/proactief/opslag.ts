// PROACTIEF-002 (10.12.2026) — opslag van de Proactieve AI-assistent: rijen van app.proactief_* naar de vormen van het contract.
// Elke functie krijgt q uit metGebruiker() (poort.ts): RLS van de mens zelf, nooit de systeemrol. Geen inhoud van brieven.
import type { Q } from './poort';
import {
  LEGE_INSTELLING, isMotorId, isRecht, isTermijn, isVoorstelStatus,
  type Instelling, type ToestemmingRij, type Tweetalig, type VoorstelSoort, type Risico,
} from '../../shared/proactief/model';
import type { JournaalRij, ProactiefRegel, Voorstel, VoorstelDetail } from '../../shared/proactief/contract';
import type { AiAanbiederId } from '../../shared/ai-aanbieders';
import { AI_AANBIEDER_BIJ_ID } from '../../shared/ai-aanbieders';
import { isRegelSoortUitgebreid, type RegelSoortUitgebreid } from '../../shared/proactief/aanvulling';

export const ms = (v: unknown): number | null => (v == null ? null : new Date(v as string).getTime());
const paar = (v: unknown): Tweetalig => (Array.isArray(v) && v.length === 2 ? [String(v[0]), String(v[1])] : ['', '']);

// ---------------------------------------------------------------------------------------------- instelling
export function instellingVan(r: Record<string, unknown> | undefined): Instelling {
  if (!r) return { ...LEGE_INSTELLING };
  const aanbieder = typeof r.extern_aanbieder === 'string' && r.extern_aanbieder in AI_AANBIEDER_BIJ_ID ? (r.extern_aanbieder as AiAanbiederId) : null;
  return {
    ingesteldOp: ms(r.ingesteld_op),
    motor: isMotorId(r.analyse_motor) ? r.analyse_motor : null,
    externAanbieder: aanbieder,
    briefingTijd: typeof r.briefing_tijd === 'string' ? r.briefing_tijd : null,
    telegramTitels: r.telegram_titels === true,
    bijgewerkt: ms(r.bijgewerkt_op) ?? 0,
  };
}
export async function leesInstellingRij(q: Q, userId: string): Promise<Record<string, unknown> | undefined> {
  return (await q('SELECT * FROM app.proactief_instelling WHERE user_id = $1', [userId])).rows[0];
}

// ---------------------------------------------------------------------------------------------- regels
export type RegelRij = ProactiefRegel & { soort: RegelSoortUitgebreid; toestand: Record<string, unknown> };
export function regelVan(r: Record<string, unknown>): RegelRij {
  return {
    id: String(r.id),
    soort: (isRegelSoortUitgebreid(r.soort) ? r.soort : 'prijs-mail') as RegelSoortUitgebreid as never,
    aan: r.aan === true,
    bronnen: Array.isArray(r.bronnen) ? (r.bronnen as unknown[]).map(String) : [],
    criteria: (r.criteria && typeof r.criteria === 'object' ? r.criteria : {}) as ProactiefRegel['criteria'],
    intervalMin: Number(r.interval_min) || 60,
    laatstOp: ms(r.laatst_op),
    volgendeOp: ms(r.volgende_op),
    gestoptOp: ms(r.gestopt_op),
    aangemaakt: ms(r.aangemaakt_op) ?? 0,
    toestand: (r.toestand && typeof r.toestand === 'object' ? r.toestand : {}) as Record<string, unknown>,
  };
}
/** Het contract kent «toestand» niet: die blijft op de server. */
export const regelNaarBuiten = (r: RegelRij): ProactiefRegel => {
  const { toestand: _t, ...rest } = r;
  return rest as ProactiefRegel;
};
export async function regelsVan(q: Q, userId: string): Promise<RegelRij[]> {
  return (await q('SELECT * FROM app.proactief_regel WHERE user_id = $1 ORDER BY aangemaakt_op', [userId])).rows.map(regelVan);
}
export async function regelVanId(q: Q, userId: string, id: string): Promise<RegelRij | null> {
  if (!UUID_RE.test(id)) return null;
  const r = (await q('SELECT * FROM app.proactief_regel WHERE user_id = $1 AND id = $2', [userId, id])).rows[0];
  return r ? regelVan(r) : null;
}
export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ---------------------------------------------------------------------------------------------- toestemmingen
export function toestemmingVan(r: Record<string, unknown>): ToestemmingRij {
  return {
    id: String(r.id),
    bron: String(r.bron),
    recht: isRecht(r.recht) ? r.recht : 'lezen.koppen',
    termijn: isTermijn(r.termijn) ? r.termijn : '1d',
    verleendOp: ms(r.verleend_op) ?? 0,
    verlooptOp: ms(r.verloopt_op),
    ingetrokkenOp: ms(r.ingetrokken_op),
    stapOpAt: ms(r.stap_op_at),
  };
}
export async function toestemmingenVan(q: Q, userId: string): Promise<ToestemmingRij[]> {
  return (await q('SELECT * FROM app.proactief_toestemming WHERE user_id = $1 ORDER BY verleend_op', [userId])).rows.map(toestemmingVan);
}

// ---------------------------------------------------------------------------------------------- journaal
export function journaalVan(r: Record<string, unknown>): JournaalRij {
  return {
    id: String(r.id),
    regelId: r.regel_id ? String(r.regel_id) : null,
    soort: String(r.soort) as JournaalRij['soort'],
    samenvatting: paar(r.samenvatting),
    aantal: Number(r.aantal) || 0,
    gebeurtenisId: r.gebeurtenis_id ? String(r.gebeurtenis_id) : null,
    voorstelId: r.voorstel_id ? String(r.voorstel_id) : null,
    op: ms(r.op) ?? 0,
    toestemmingId: r.toestemming_id ? String(r.toestemming_id) : null,
    terugdraaibaar: r.terugdraaibaar === true,
  };
}

// ---------------------------------------------------------------------------------------------- voorstellen
export type VoorstelRij = Voorstel & { bron: string; bronSleutel: string; parameters: string; uitkomst: Record<string, unknown> };
export function voorstelVan(r: Record<string, unknown>): VoorstelRij {
  const status = isVoorstelStatus(r.status) ? r.status : 'mislukt';
  const besloten = r.besloten_op
    ? { op: ms(r.besloten_op) ?? 0, door: (r.besloten_door === 'toestemming' ? 'toestemming' : 'eigenaar') as 'eigenaar' | 'toestemming', ...(r.toestemming_id ? { toestemmingId: String(r.toestemming_id) } : {}) }
    : null;
  return {
    id: String(r.id),
    regelId: String(r.regel_id),
    gebeurtenisId: r.gebeurtenis_id ? String(r.gebeurtenis_id) : null,
    soort: String(r.soort) as VoorstelSoort,
    titel: paar(r.titel),
    samenvatting: paar(r.samenvatting),
    details: (Array.isArray(r.details) ? r.details : []).map((d: any) => ({ label: paar(d?.label), waarde: String(d?.waarde ?? '') })) as VoorstelDetail[],
    risico: String(r.risico) as Risico,
    status,
    hash: String(r.hash),
    aangemaakt: ms(r.aangemaakt_op) ?? 0,
    verlooptOp: ms(r.verloopt_op) ?? 0,
    besloten,
    bron: String(r.bron),
    bronSleutel: String(r.bron_sleutel),
    parameters: String(r.parameters),
    uitkomst: (r.uitkomst && typeof r.uitkomst === 'object' ? r.uitkomst : {}) as Record<string, unknown>,
  };
}
/** Naar buiten: zonder geheimschrift, bron-sleutel of uitkomst. */
export const voorstelNaarBuiten = (v: VoorstelRij): Voorstel => {
  const { bron: _b, bronSleutel: _s, parameters: _p, uitkomst: _u, ...rest } = v;
  return rest;
};
