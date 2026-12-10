// PROACTIEF-003 (10.12.2026) — toestemmingen van de Proactieve AI-assistent op de GEDEELDE toestemmingen van de site (app.ai_grants).
// Besluit eigenaar (t531u): geen eigen tabel. Elk recht van ПАІ is een gewone grant van de agent «ПАІ» (app.agents, platform 'proactief',
// één per mens, zonder sleutel: token_hash kan nooit overeenkomen en token_expires_at is NULL) met mogelijkheid RECHT_CAPABILITY[recht]
// en scope { bron, recht }. Daardoor gelden automatisch: dezelfde termijnen (shared/termijnen.ts; «Завжди» = expires_at NULL, echt zonder
// einde), het plafond per mogelijkheid (user_ai_settings.capabilities), blokkeren (blocked_at), «Стоп» (stopAll trekt alle grants in)
// en de lijst «Дозволи ШІ». Een recht met RECHT_INFO[recht].stapOp vraagt bij het geven een verse login-bevestiging (de route
// controleert die; addGrants weigert «always» zonder steppedUp). Intrekken vraagt niets.
import { randomUUID } from 'node:crypto';
import type { Q } from './poort';
import { ProactiefFout, fout, metGebruiker } from './poort';
import { schrijfJournaal } from './journaal';
import { UUID_RE, ms } from './opslag';
import { addGrants, alsGebruiker, bijNoodstop, getSettings, revokeGrants, type GrantRow } from '../ai-toestemmingen';
import {
  RECHT_CAPABILITY, RECHT_INFO, isRecht, isTermijn, rechtPastBijBron, toestemmingActief, toestemmingStand,
  type Recht, type Termijn, type ToestemmingRij,
} from '../../shared/proactief/model';
import type { ProactiefToestemming } from '../../shared/proactief/contract';
import { RECHT_NAAM, TERMIJN_NAAM, toestemmingUitleg } from '../../shared/proactief/teksten';

export type StapOpBewijs = { at: number; methode: string };
export const PAI_AGENT_NAAM = 'ПАІ';
export const PAI_PLATFORM = 'proactief';

/** De agentrij «ПАІ» van deze mens (aangemaakt bij de eerste toestemming; na blokkeren opnieuw). null = (nog) geen. */
export async function paiAgent(userId: string, maken = true): Promise<string | null> {
  return alsGebruiker(userId, async (q) => {
    const r = await q("SELECT id FROM app.agents WHERE user_id = $1 AND platform = 'proactief' AND revoked_at IS NULL ORDER BY created_at LIMIT 1", [userId]);
    if (r.rows[0]) return String(r.rows[0].id);
    if (!maken) return null;
    const ins = await q("INSERT INTO app.agents (user_id, name, platform, token_hash, token_expires_at, ruimte, status) VALUES ($1, $2, 'proactief', $3, NULL, 'prive', 'disconnected') RETURNING id",
      [userId, PAI_AGENT_NAAM, 'proactief-zonder-sleutel:' + randomUUID()]);
    return String(ins.rows[0].id);
  });
}

const GRANTS_VAN_PAI = "SELECT g.* FROM app.ai_grants g JOIN app.agents a ON a.id = g.agent_id AND a.user_id = g.user_id WHERE g.user_id = $1 AND a.platform = 'proactief'";

/** Grant → toestemming zoals het contract haar toont. null = geen grant van ПАІ (scope zonder bron/recht). */
export function toestemmingVanGrant(g: GrantRow & { scope: Record<string, unknown> }): ToestemmingRij | null {
  const sc = (g.scope || {}) as Record<string, unknown>;
  if (!isRecht(sc.recht) || typeof sc.bron !== 'string') return null;
  const termijn: Termijn = isTermijn(g.termijn) ? g.termijn : (g.expires_at ? '1d' : 'altijd');
  return {
    id: String(g.id), bron: sc.bron, recht: sc.recht, termijn,
    verleendOp: ms(g.granted_at) ?? 0, verlooptOp: ms(g.expires_at), ingetrokkenOp: ms(g.revoked_at),
    stapOpAt: typeof sc.stapOpAt === 'number' ? sc.stapOpAt : null,
  };
}

/** Alle toestemmingen van ПАІ voor deze mens: per bron en recht de nieuwste grant (ook ingetrokken of verlopen, voor de stand). */
export async function toestemmingenVan(_q: Q | null, userId: string): Promise<ToestemmingRij[]> {
  const rijen = await alsGebruiker(userId, async (q) => (await q(GRANTS_VAN_PAI + ' ORDER BY g.granted_at DESC LIMIT 500', [userId])).rows);
  const gezien = new Set<string>();
  const uit: ToestemmingRij[] = [];
  for (const g of rijen) {
    const t = toestemmingVanGrant(g);
    if (!t || gezien.has(t.bron + '|' + t.recht)) continue;
    gezien.add(t.bron + '|' + t.recht);
    uit.push(t);
  }
  return uit.sort((a, b) => a.verleendOp - b.verleendOp);
}
export const alleToestemmingen = toestemmingenVan;

export function toestemmingNaarBuiten(t: ToestemmingRij, bronLabel: string, nu: number): ProactiefToestemming {
  const stand = toestemmingStand(t, nu);
  return { ...t, stand, risico: RECHT_INFO[t.recht].risico, uitroepteken: RECHT_INFO[t.recht].uitroepteken, uitleg: toestemmingUitleg(t.recht, bronLabel, t.verlooptOp, stand) };
}

/** Controleert de invoer; gooit de juiste contractfout. Geen standaardwaarden. */
export function controleerVerlenen(b: Record<string, unknown>): { bron: string; recht: Recht; termijn: Termijn } {
  if (!isRecht(b.recht) || typeof b.bron !== 'string') fout('PROACTIEF_TOESTEMMING_ONGELDIG');
  if (!isTermijn(b.termijn)) fout('PROACTIEF_TERMIJN_ONGELDIG');
  const recht = b.recht as Recht, bron = String(b.bron);
  if (!rechtPastBijBron(recht, bron)) fout('PROACTIEF_TOESTEMMING_ONGELDIG');
  return { bron, recht, termijn: b.termijn as Termijn };
}

async function actieveIds(userId: string, w: { bron?: string; recht?: Recht }): Promise<string[]> {
  return alsGebruiker(userId, async (q) => (await q(GRANTS_VAN_PAI + " AND g.revoked_at IS NULL AND ($2::text IS NULL OR g.scope->>'bron' = $2) AND ($3::text IS NULL OR g.scope->>'recht' = $3)",
    [userId, w.bron ?? null, w.recht ?? null])).rows.map((r: { id: string }) => String(r.id)));
}

/** Geeft (of vervangt) de toestemming voor één bron en recht. Eén geldige grant per bron en recht: een vorige wordt eerst ingetrokken. */
export async function verleen(_q: Q | null, userId: string, inv: { bron: string; recht: Recht; termijn: Termijn }, stapOp: StapOpBewijs | null, nu: number, bronLabel: string): Promise<ToestemmingRij> {
  if (RECHT_INFO[inv.recht].stapOp && !stapOp) fout('STEP_UP_STRONG_REQUIRED');
  const agentId = await paiAgent(userId);
  if (!agentId) fout('PROACTIEF_TOESTEMMING_ONGELDIG');
  for (const id of await actieveIds(userId, { bron: inv.bron, recht: inv.recht })) await revokeGrants(userId, userId, { grantId: id, reason: 'proactief:vervangen' }, { push: false });
  let grant: GrantRow;
  try {
    const uit = await addGrants(userId, userId, [{
      agentId: agentId!, capability: RECHT_CAPABILITY[inv.recht], termijn: inv.termijn, always: RECHT_INFO[inv.recht].stapOp, preset: 'handmatig',
      scope: { bron: inv.bron, recht: inv.recht, ...(stapOp ? { stapOpAt: stapOp.at, stapOpMethode: stapOp.methode.slice(0, 40) } : {}) },
    }], { steppedUp: !!stapOp });
    grant = uit.grants[0];
  } catch (e) {
    const c = (e as Error)?.message || '';
    if (c === 'USER_BLOCKED') throw new ProactiefFout('PROACTIEF_TOESTEMMING_ONGELDIG', 'geblokkeerd');
    if (c === 'STEP_UP_REQUIRED') fout('STEP_UP_STRONG_REQUIRED');
    throw e;
  }
  const t = toestemmingVanGrant(grant as GrantRow & { scope: Record<string, unknown> })!;
  const uitleg = toestemmingUitleg(t.recht, bronLabel, t.verlooptOp, toestemmingStand(t, nu));
  await schrijfJournaal(null, userId, {
    soort: 'instelling', toestemmingId: t.id,
    samenvatting: ['Дозвіл надано (' + TERMIJN_NAAM[inv.termijn][0] + ', ' + RECHT_NAAM[inv.recht][0] + '). ' + uitleg[0], 'Toestemming gegeven (' + TERMIJN_NAAM[inv.termijn][1] + ', ' + RECHT_NAAM[inv.recht][1] + '). ' + uitleg[1]],
  });
  return t;
}

/** Intrekken: per id (een grant van ПАІ) of alle rechten van één bron. Geen verse bevestiging nodig (stoppen kan altijd). */
export async function trekIn(_q: Q | null, userId: string, b: Record<string, unknown>): Promise<number> {
  let ids: string[];
  if (typeof b.id === 'string') {
    if (!UUID_RE.test(b.id)) fout('PROACTIEF_TOESTEMMING_ONGELDIG');
    ids = (await actieveIds(userId, {})).filter((id) => id === b.id);
  } else if (typeof b.bron === 'string' && b.bron.length <= 140) {
    ids = await actieveIds(userId, { bron: b.bron });
  } else return fout('PROACTIEF_INVOER_ONGELDIG');
  let n = 0;
  for (const id of ids) n += (await revokeGrants(userId, userId, { grantId: id, reason: 'proactief:ingetrokken' })).revoked.length;
  if (n) await schrijfJournaal(null, userId, { soort: 'stop', aantal: n, samenvatting: ['Знято дозволів: ' + n + '. Асистент більше не може цього робити без вашого схвалення.', 'Toestemmingen ingetrokken: ' + n + '. De assistent kan dit niet meer zonder uw goedkeuring.'] });
  return n;
}

/** Alle grants van ПАІ intrekken («Зупинити все» van ПАІ). */
export async function trekAllesIn(userId: string): Promise<number> {
  const agentId = await paiAgent(userId, false);
  if (!agentId) return 0;
  return (await revokeGrants(userId, userId, { agentId, reason: 'proactief:alles-stoppen' })).revoked.length;
}

/**
 * Het ENIGE punt waar de assistent vraagt «mag ik dit?». Actief = een niet-ingetrokken grant van ПАІ voor deze bron en dit recht,
 * zonder einde of met een einde in de toekomst, de mens niet geblokkeerd en de mogelijkheid niet door het eigen plafond uitgezet.
 */
export async function actieveToestemming(_q: Q | null, userId: string, bron: string, recht: Recht, nu: number): Promise<ToestemmingRij | null> {
  return alsGebruiker(userId, async (q) => {
    const s = await getSettings(userId, q);
    if (s.blocked_at) return null;
    if (s.capabilities[RECHT_CAPABILITY[recht]] === false) return null;
    const r = (await q(GRANTS_VAN_PAI + " AND g.revoked_at IS NULL AND (g.expires_at IS NULL OR g.expires_at > now()) AND g.capability = $2 AND g.scope->>'bron' = $3 AND g.scope->>'recht' = $4 ORDER BY g.granted_at DESC LIMIT 1",
      [userId, RECHT_CAPABILITY[recht], bron, recht])).rows[0];
    const t = r ? toestemmingVanGrant(r) : null;
    return t && toestemmingActief(t, nu) ? t : null;
  });
}

// «Стоп» voor alle AI en blokkeren (backend/ai-toestemmingen.ts): de grants van ПАІ trekt stopAll/blockUser al in, en de open voorstellen
// (ai_bevestiging) trekt ai-bevestiging zelf in. Hier: ook de regels van ПАІ stoppen, zodat er na «Стоп» niets meer gecontroleerd wordt.
export async function stopRegelsBijNoodstop(userId: string): Promise<number> {
  const n = await metGebruiker(userId, async (q) => (await q('UPDATE app.proactief_regel SET aan = false, gestopt_op = now(), bijgewerkt_op = now() WHERE user_id = $1 AND aan', [userId])).rowCount ?? 0);
  if (n) await schrijfJournaal(null, userId, { soort: 'stop', aantal: n, samenvatting: ['«Стоп» для всіх ШІ: правила асистента зупинено (' + n + ').', '«Stop» voor alle AI: regels van de assistent gestopt (' + n + ').'] });
  return n;
}
bijNoodstop((userId) => stopRegelsBijNoodstop(userId).catch((e) => { console.error('[proactief] regels stoppen bij noodstop mislukt:', (e as Error)?.message || 'fout'); return 0; }));
