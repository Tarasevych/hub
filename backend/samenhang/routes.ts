// SAMENHANG-002 — GET/POST /api/owner/proactief/samenhang?plek=<plek> (vorm: shared/samenhang.ts). Werkt voor de hele site, ook als ПАІ uit
// staat. Alleen de mens zelf (geen agent-sessie, geen meekijkende beheerder), alleen lezen; de oplossingen zijn routes van de
// eigen pagina's (die doen zelf hun step-up). Маршрут лише читає; виправлення виконують рідні маршрути сторінок.
import { error, json } from '../../server/platform';
import type { RouterMiddleware } from '../../server/platform/router';
import { huidigeContext } from '../../server/platform/context';
import { rateLimit } from '../../server/platform/beveiliging';
import { gedelegeerdeSessie } from '../site-aanroep';
import { isSamenhangPlek, type SamenhangUit } from '../../shared/samenhang';
import { bouwSamenhang } from './kern';
import { samenhangHosts, verzamelFeiten } from './feiten';

type Sessie = { user: { id: string; role?: string; status?: string; email?: string } };
type RequireSession = (event: Record<string, unknown>, body: unknown) => Promise<Sessie | { errorCode: string }>;
type Ctx = { event: Record<string, unknown>; body: unknown; query?: Record<string, unknown> };

export const SAMENHANG_ROUTE = '/api/owner/proactief/samenhang';

export async function samenhangVoor(userId: string, isEigenaar: boolean, plek: unknown): Promise<SamenhangUit> {
  const f = await verzamelFeiten(userId, isEigenaar);
  const items = bouwSamenhang(f, samenhangHosts());
  return { items: isSamenhangPlek(plek) ? items.filter((i) => i.plekken.includes(plek)) : items, gemetenOp: f.nu };
}

export function samenhangRoutes(deps: { requireSession: RequireSession; isEigenaar?: (u: Sessie['user']) => boolean }): Record<string, RouterMiddleware[]> {
  const h = (async (raw: unknown) => {
    const ctx = raw as Ctx;
    if (gedelegeerdeSessie(ctx.event)) return error('AGENT_NIET_TOEGESTAAN', 403);
    if (huidigeContext()?.impersonatie) return error('IMPERSONATIE_NIET_TOEGESTAAN', 403);
    const auth = await deps.requireSession(ctx.event, ctx.body);
    if ('errorCode' in auth) return error(auth.errorCode || 'OWNER_SESSION_REQUIRED', 401);
    if (auth.user.status && auth.user.status !== 'approved' && auth.user.role !== 'owner') return error('ACCOUNT_NOT_APPROVED', 403);
    const rl = await rateLimit('samenhang:' + auth.user.id, 60, 60);
    if (!rl.ok) return error('TE_VEEL_VERZOEKEN', 429);
    const b = (ctx.body && typeof ctx.body === 'object' ? ctx.body : {}) as Record<string, unknown>;
    const plek = ctx.query?.plek ?? b.plek;
    if (plek !== undefined && plek !== '' && !isSamenhangPlek(plek)) return error('PLEK_ONBEKEND', 400);
    const eigenaar = deps.isEigenaar ? deps.isEigenaar(auth.user) : auth.user.role === 'owner';
    try { return json({ ok: true, ...(await samenhangVoor(auth.user.id, eigenaar, plek)) }); }
    catch (e) { console.error('[samenhang]', (e as Error)?.message || 'fout'); return error('SAMENHANG_FOUT', 500); }
  }) as RouterMiddleware;
  return { ['GET ' + SAMENHANG_ROUTE]: [h], ['POST ' + SAMENHANG_ROUTE]: [h] };
}
