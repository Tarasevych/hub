// PROACTIEF-002 (10.12.2026) — opslag van de Proactieve AI-assistent: rijen van app.proactief_instelling en app.proactief_regel naar het contract.
// Elke functie krijgt q uit metGebruiker() (poort.ts): RLS van de mens zelf, nooit de systeemrol. Geen inhoud van brieven.
import type { Q } from './poort';
import { LEGE_INSTELLING, isMotorId, type Instelling } from '../../shared/proactief/model';
import type { ProactiefRegel } from '../../shared/proactief/contract';
import type { AiAanbiederId } from '../../shared/ai-aanbieders';
import { AI_AANBIEDER_BIJ_ID } from '../../shared/ai-aanbieders';
import { isRegelSoortUitgebreid, type RegelSoortUitgebreid } from './aanvulling';

export const ms = (v: unknown): number | null => (v == null ? null : new Date(v as string).getTime());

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
export type RegelRij = Omit<ProactiefRegel, 'soort'> & { soort: RegelSoortUitgebreid; toestand: Record<string, unknown> };
export function regelVan(r: Record<string, unknown>): RegelRij {
  return {
    id: String(r.id),
    soort: (isRegelSoortUitgebreid(r.soort) ? r.soort : 'prijs-mail') as RegelSoortUitgebreid,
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

// Toestemmingen, journaal en voorstellen hebben GEEN eigen tabel meer (0383): app.ai_grants (toestemming.ts), het gedeelde journaal
// app.audit (journaal.ts) en app.ai_bevestiging (voorstellen.ts).
