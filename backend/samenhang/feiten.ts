// SAMENHANG-002 — de echte toestand voor kern.ts verzamelen. Alles onder strikte RLS als de mens zelf (alsGebruiker), behalve de
// gedeelde registers (vlaggen, Telegram-koppelingen), die hun eigen, al bestaande lezers gebruiken. Geen geheimen, geen inhoud.
import { alsGebruiker } from '../ai-toestemmingen';
import { leesToegang } from '../ai-toegang';
import { SERVICE_HOSTS } from '../deployment-identiteit';
import { VLAG_REGELS } from '../../shared/vlaggen';
import { isSiteTermijn } from '../../shared/termijnen';
import { PROACTIEF_VLAG, PROACTIEF_VLAGGEN } from '../../shared/proactief/model';
import type { Tweetalig } from '../../shared/samenhang';
import type { AgentFeit, Feiten, GrantFeit, Hosts } from './kern';

export type SamenhangDeps = {
  nu: () => number;
  vlaggen: (userId: string, sleutels: string[]) => Promise<Record<string, boolean>>;
  telegram: (userId: string) => Promise<{ koppelingen: number; metMeldingen: number }>;
  stil: (userId: string) => Promise<Feiten['stil']>;
  pai: (userId: string) => Promise<Feiten['pai']>;
  hosts: Hosts;
};

const standaard: SamenhangDeps = {
  nu: () => Date.now(),
  vlaggen: async (userId, sleutels) => {
    const { berekenen } = await import('../vlaggen');
    const uit: Record<string, boolean> = {};
    for (const r of await berekenen({ id: userId } as never, sleutels).catch(() => [])) uit[(r as { key: string }).key] = (r as { value: unknown }).value === true;
    return uit;
  },
  telegram: async (userId) => {
    const { koppelingenVanGebruiker } = await import('../telegram-aanmelden/opslag');
    const k = await koppelingenVanGebruiker(userId).catch(() => []);
    return { koppelingen: k.length, metMeldingen: k.filter((x) => Array.isArray(x.rechten) && x.rechten.includes('meldingen' as never)).length };
  },
  stil: async (userId) => {
    const { meldingVoorkeurenVan } = await import('../melder');
    const v = await meldingVoorkeurenVan(userId);
    return v?.stil ? { aan: v.stil.aan === true, van: String(v.stil.van), tot: String(v.stil.tot) } : null;
  },
  pai: async (userId) => {
    const { metGebruiker, nu } = await import('../proactief/poort');
    const { leesInstelling } = await import('../proactief/instellen');
    const { motorMetingen, naarContract } = await import('../proactief/motoren');
    return metGebruiker(userId, async (q) => {
      const i = await leesInstelling(q, userId);
      const m = await motorMetingen(q, userId, i, nu());
      return { ingesteld: i.ingesteldOp != null, motor: i.motor, briefingTijd: i.briefingTijd, motoren: m.map(naarContract) };
    });
  },
  hosts: { hub: SERVICE_HOSTS.hub, mcp: SERVICE_HOSTS.mcp, admin: SERVICE_HOSTS.admin },
};
let deps: SamenhangDeps = standaard;
/** Alleen voor tests. */
export function zetSamenhangDeps(d: Partial<SamenhangDeps> | null): void { deps = d ? { ...standaard, ...d } : standaard; }
export const samenhangHosts = (): Hosts => deps.hosts;

/** Vlaggen die de samenhang toont: ПАІ en Telegram (met hun afhankelijkheden uit het register). */
const VLAG_SLEUTELS = [...PROACTIEF_VLAGGEN, 'telegram-v2'];
const ms = (v: unknown): number | null => (v == null ? null : new Date(v as string).getTime());

export async function verzamelFeiten(userId: string, isEigenaar: boolean): Promise<Feiten> {
  const nu = deps.nu();
  const db = await alsGebruiker(userId, async (q) => {
    const blok = (await q('SELECT blocked_at, blocked_reason FROM app.user_ai_settings WHERE user_id = $1', [userId])).rows[0];
    const agenten = (await q("SELECT id, name, platform, token_expires_at FROM app.agents WHERE user_id = $1 AND revoked_at IS NULL AND platform <> 'proactief'", [userId])).rows;
    const grants = (await q('SELECT id, agent_id, capability, scope, always, expires_at, termijn FROM app.ai_grants WHERE user_id = $1 AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at > now())', [userId])).rows;
    const sleutels = (await q(`SELECT t.id, t.name, t.ruimte, t.expires_at
       FROM app.mcp_console_tokens t WHERE t.user_id = $1 AND t.revoked_at IS NULL AND (t.expires_at IS NULL OR t.expires_at > now()) ORDER BY t.created_at`, [userId])).rows;
    return { blok, agenten, grants, sleutels };
  });
  // Rechten per sleutel: app.ai_toegang is alleen leesbaar via ai-toegang.ts (systeemlezer), per id van een EIGEN sleutel.
  const rechten = await Promise.all(db.sleutels.map((x) => leesToegang({ soort: 'agenttoken', id: String(x.id) }).then((l) => l.length).catch(() => 0)));
  // MCP-verbindingen: alleen via de bestaande lezer van mcp-connector.ts (de tabel is niet leesbaar voor de app-rol).
  const { listUserGrants } = await import('../mcp-connector');
  const verbindingen = await listUserGrants(userId).catch(() => []);
  const perAgent = new Map<string, GrantFeit[]>();
  for (const g of db.grants) {
    const lijst = perAgent.get(String(g.agent_id)) ?? [];
    lijst.push({ id: String(g.id), capability: String(g.capability), tot: ms(g.expires_at), termijn: isSiteTermijn(g.termijn) ? g.termijn : null, always: g.always === true,
      domains: Array.isArray(g.scope?.domains) ? g.scope.domains.map(String) : [] });
    perAgent.set(String(g.agent_id), lijst);
  }
  const agenten: AgentFeit[] = db.agenten.map((a) => ({ id: String(a.id), naam: String(a.name || 'Agent'), platform: String(a.platform || ''), tokenTot: ms(a.token_expires_at), grants: perAgent.get(String(a.id)) ?? [] }));
  const [vl, telegram, stil] = await Promise.all([deps.vlaggen(userId, VLAG_SLEUTELS), deps.telegram(userId).catch(() => ({ koppelingen: 0, metMeldingen: 0 })), deps.stil(userId).catch(() => null)]);
  const vlaggen = VLAG_SLEUTELS.filter((k) => VLAG_REGELS[k]).map((k) => ({
    sleutel: k, aan: vl[k] === true, vereist: (VLAG_REGELS[k].vereist ?? []).filter((x) => VLAG_SLEUTELS.includes(x)), functie: VLAG_REGELS[k].functie as unknown as Tweetalig,
  }));
  const pai = vl[PROACTIEF_VLAG] === true ? await deps.pai(userId).catch(() => null) : null;
  return {
    nu, isEigenaar,
    geblokkeerd: db.blok?.blocked_at ? { op: ms(db.blok.blocked_at)!, reden: String(db.blok.blocked_reason || '') } : null,
    agenten,
    sleutels: db.sleutels.map((s, i) => ({ id: String(s.id), naam: String(s.name || 'Agent'), ruimte: s.ruimte === 'technisch' ? 'technisch' : 'prive', tot: ms(s.expires_at), rechten: rechten[i] ?? 0 })),
    verbindingen: verbindingen.filter((v) => v.expiresAt === null || v.expiresAt > nu).map((v) => ({ id: String(v.id), naam: String(v.clientName || 'AI'), tot: v.expiresAt, duur: v.duur ?? null })),
    telegram, stil, vlaggen, pai,
  };
}
