// PROACTIEF-002 (10.12.2026) — routes van de Proactieve AI-assistent (ПАІ): /api/owner/proactief/… (shared/proactief/contract.ts).
// Poorten, in deze volgorde, voor ELKE route:
//   1. nooit een agent (gedelegeerde sessie) en nooit een beheerder die meekijkt (impersonatie): alleen de mens zelf;
//   2. sessie (requireSession) en status «approved»; user_id komt uit de sessie, nooit uit de body;
//   3. ruimte uit het tabblad + live berekening (gegevensRuimteVeilig): technisch → PROACTIEF_RUIMTE_TECHNISCH;
//   4. hoofdvlag (overzicht geeft dan { vlagAan: false }) en gescheiden databaserollen (anders PROACTIEF_VLAG_UIT, reden «rollen»);
//   5. wizard afgerond, behalve ROUTES_ZONDER_WIZARD;
//   6. hoogstens 60 verzoeken per minuut per mens.
// Alle lezen en schrijven van ПАІ-gegevens loopt via metGebruiker → alsGebruiker (rol mijnruimte_app, strikte RLS).
import { error, json } from '../../server/platform';
import type { RouterMiddleware } from '../../server/platform/router';
import { huidigeContext } from '../../server/platform/context';
import { rateLimit } from '../../server/platform/beveiliging';
import { gegevensRuimteVeilig } from '../ruimte-scheiding';
import { gedelegeerdeSessie } from '../site-aanroep';
import { metStapOpEenmalig, sterkeStapOpGeldig, stapOpMethode, type StapOpAuth } from '../stap-op';
import { ProactiefFout, metGebruiker, nu, rollenGescheiden, vlaggenVoor, type Q } from './poort';
import { leesInstelling, rondAf, slaInstellingOp, wizardStap } from './instellen';
import { controleerVerlenen, toestemmingNaarBuiten, trekIn, verleen } from './toestemming';
import { regelNaarBuiten, regelsVan, toestemmingenVan } from './opslag';
import { schrijfJournaal } from './journaal';
import { beschikbaarheidUit, motorInfo, motorStatussen } from './motoren';
import { alleBronnen, bronLabel } from './bronnen';
import { MOTOR_STATUS_ROUTE, type MotorStatusUit } from './aanvulling';
import { FOUT_TEKST } from '../../shared/proactief/teksten';
import { PROACTIEF_VLAG, RECHT_INFO, isMotorId, type MotorId } from '../../shared/proactief/model';
import { PROACTIEF_ROUTE_NAMEN, PROACTIEF_ROUTE_VOORVOEGSEL, ROUTES_ZONDER_WIZARD, type OverzichtUit, type ProactiefRouteNaam } from '../../shared/proactief/contract';

type SessionOk = StapOpAuth & { user: { id: string; email?: string; role?: string; status?: string }; service: string };
type RequireSession = (event: Record<string, unknown>, body: unknown) => Promise<SessionOk | { errorCode: string }>;
type Ctx = { event: Record<string, unknown>; body: unknown };
type Resp = ReturnType<typeof json>;
export type ProactiefRouteDeps = {
  requireSession: RequireSession;
  /** Verse sterke bevestiging (passkey/app-code/herstelcode) — index.ts: sterkeStapOpVereist. */
  sterkeStapOp?: (ctx: unknown, auth: SessionOk) => Promise<Resp | null>;
};
/** Wat elke handler krijgt na de poorten. */
export type Verzoek = { auth: SessionOk; userId: string; b: Record<string, unknown>; ctx: Ctx; vlaggen: Record<string, boolean>; deps: ProactiefRouteDeps };
export type Handler = (v: Verzoek) => Promise<Record<string, unknown> | Resp>;

const lichaam = (b: unknown): Record<string, unknown> => (b && typeof b === 'object' && !Array.isArray(b) ? b as Record<string, unknown> : {});
export const isResp = (v: unknown): v is Resp => !!v && typeof v === 'object' && 'statusCode' in (v as object) && 'body' in (v as object);

export function foutAntwoord(e: unknown): Resp {
  if (e instanceof ProactiefFout) {
    const tekst = (FOUT_TEKST as Record<string, readonly [string, string]>)[e.code];
    return json({ error: e.code, reasonCode: e.code, ...(e.reden ? { reden: e.reden } : {}), ...(tekst ? { uitleg: tekst } : {}) }, e.status);
  }
  console.error('[proactief]', (e as Error)?.message || 'onbekende fout');
  return error('PROACTIEF_INTERNE_FOUT', 500);
}

/** Bewijs van een verse sterke bevestiging, of een antwoord dat erom vraagt. Wordt bij gebruik verbruikt (metStapOpEenmalig). */
async function vraagStapOp(v: Verzoek): Promise<Resp | null> {
  if (!v.deps.sterkeStapOp) return error('STEP_UP_STRONG_REQUIRED', 403);
  const su = await v.deps.sterkeStapOp(v.ctx, v.auth);
  if (su) return su;
  if (!(await sterkeStapOpGeldig(v.auth))) return error('STEP_UP_STRONG_REQUIRED', 403);
  return null;
}

// ------------------------------------------------------------------------------------------------ handlers stap 3
async function overzicht(v: Verzoek, q: Q): Promise<OverzichtUit> {
  const t = nu();
  const instelling = await leesInstelling(q, v.userId);
  const statussen = await motorStatussen(q, v.userId, instelling, t);
  const bronnen = await alleBronnen(v.userId);
  const toestemmingen = (await toestemmingenVan(q, v.userId)).map((x) => toestemmingNaarBuiten(x, bronLabel(bronnen, x.bron), t));
  const open = await q("SELECT count(*)::int AS n FROM app.proactief_voorstel WHERE user_id = $1 AND status = 'wacht-op-eigenaar' AND verloopt_op > now()", [v.userId]);
  return {
    vlagAan: true, vlaggen: v.vlaggen, instelling, motoren: motorInfo(statussen), wizardStap: await wizardStap(q, v.userId, instelling, t),
    bronnen, regels: (await regelsVan(q, v.userId)).map(regelNaarBuiten), toestemmingen, openVoorstellen: Number(open.rows[0]?.n || 0),
  };
}

export const HANDLERS_STAP3: Partial<Record<ProactiefRouteNaam | typeof MOTOR_STATUS_ROUTE, Handler>> = {
  overzicht: (v) => metGebruiker(v.userId, async (q) => overzicht(v, q) as unknown as Record<string, unknown>),
  'instellen/opslaan': (v) => metGebruiker(v.userId, async (q) => {
    const i = await leesInstelling(q, v.userId);
    const b = beschikbaarheidUit(await motorStatussen(q, v.userId, { ...i, ...(typeof v.b.externAanbieder === 'string' ? { externAanbieder: v.b.externAanbieder as never } : {}) }, nu()));
    return { instelling: await slaInstellingOp(q, v.userId, v.b, b) };
  }),
  'instellen/afronden': (v) => metGebruiker(v.userId, async (q) => {
    const i = await leesInstelling(q, v.userId);
    return { instelling: await rondAf(q, v.userId, beschikbaarheidUit(await motorStatussen(q, v.userId, i, nu())), nu()) };
  }),
  'toestemming/verlenen': async (v) => {
    const inv = (() => { try { return controleerVerlenen(v.b); } catch (e) { return e as ProactiefFout; } })();
    if (inv instanceof ProactiefFout) throw inv;
    const label = bronLabel(await alleBronnen(v.userId), inv.bron);
    const geef = (bewijs: { at: number; methode: string } | null) => metGebruiker(v.userId, async (q) => ({ toestemming: toestemmingNaarBuiten(await verleen(q, v.userId, inv, bewijs, nu(), label), label, nu()) }));
    if (!RECHT_INFO[inv.recht].stapOp) return geef(null);
    const vraag = await vraagStapOp(v);
    if (vraag) return vraag;
    const methode = (await stapOpMethode(v.auth)) || 'onbekend';
    const stap = await metStapOpEenmalig(v.auth, sterkeStapOpGeldig, () => geef({ at: nu(), methode }));
    if (!stap.ok) return error('STEP_UP_STRONG_REQUIRED', 403);
    return stap.uit;
  },
  'toestemming/intrekken': (v) => metGebruiker(v.userId, async (q) => ({ ingetrokken: await trekIn(q, v.userId, v.b) })),
  'alles-stoppen': (v) => metGebruiker(v.userId, async (q) => {
    const r = await q("UPDATE app.proactief_regel SET aan = false, gestopt_op = now(), bijgewerkt_op = now() WHERE user_id = $1 AND (aan OR gestopt_op IS NULL)", [v.userId]);
    const t = await q('UPDATE app.proactief_toestemming SET ingetrokken_op = now() WHERE user_id = $1 AND ingetrokken_op IS NULL', [v.userId]);
    const p = await q("UPDATE app.proactief_voorstel SET status = 'afgewezen', besloten_op = now(), besloten_door = 'eigenaar' WHERE user_id = $1 AND status = 'wacht-op-eigenaar'", [v.userId]);
    const uit = { regelsGestopt: r.rowCount ?? 0, toestemmingenIngetrokken: t.rowCount ?? 0, voorstellenAfgewezen: p.rowCount ?? 0 };
    await schrijfJournaal(q, v.userId, { soort: 'instelling', samenvatting: [
      'Усе зупинено: правил ' + uit.regelsGestopt + ', дозволів відкликано ' + uit.toestemmingenIngetrokken + ', пропозицій відхилено ' + uit.voorstellenAfgewezen + '.',
      'Alles gestopt: regels ' + uit.regelsGestopt + ', toestemmingen ingetrokken ' + uit.toestemmingenIngetrokken + ', voorstellen afgewezen ' + uit.voorstellenAfgewezen + '.'] });
    return uit;
  }),
  [MOTOR_STATUS_ROUTE]: (v) => metGebruiker(v.userId, async (q): Promise<MotorStatusUit> => {
    const alleen = isMotorId(v.b.motor) ? (v.b.motor as MotorId) : undefined;
    return { motoren: await motorStatussen(q, v.userId, await leesInstelling(q, v.userId), nu(), alleen) };
  }) as unknown as Promise<Record<string, unknown>>,
};

/** Extra handlers van latere stappen (regels, voorstellen, briefing) melden zich hier aan. */
const HANDLERS: Partial<Record<string, Handler>> = { ...HANDLERS_STAP3 };
export function registreerHandlers(h: Partial<Record<string, Handler>>): void { Object.assign(HANDLERS, h); }
export const ROUTES_ZONDER_WIZARD_UITGEBREID: readonly string[] = [...ROUTES_ZONDER_WIZARD, MOTOR_STATUS_ROUTE];

/** Alleen voor tests: de ruimte van het tabblad nabootsen (technisch). */
let ruimteVan: typeof gegevensRuimteVeilig = gegevensRuimteVeilig;
export function zetRuimteDeps(f: typeof gegevensRuimteVeilig | null): void { ruimteVan = f ?? gegevensRuimteVeilig; }
export const ALLE_ROUTES: readonly string[] = [...PROACTIEF_ROUTE_NAMEN, MOTOR_STATUS_ROUTE];

export function proactiefRoutes(deps: ProactiefRouteDeps, namen: readonly string[] = ALLE_ROUTES): Record<string, RouterMiddleware[]> {
  const uit: Record<string, RouterMiddleware[]> = {};
  for (const naam of namen) {
    uit['POST ' + PROACTIEF_ROUTE_VOORVOEGSEL + naam] = [(async (raw: unknown): Promise<Resp> => {
      const ctx = raw as Ctx;
      if (gedelegeerdeSessie(ctx.event)) return error('AGENT_NIET_TOEGESTAAN', 403);
      if (huidigeContext()?.impersonatie) return error('IMPERSONATIE_NIET_TOEGESTAAN', 403);
      const auth = await deps.requireSession(ctx.event, ctx.body);
      if ('errorCode' in auth) return error(auth.errorCode || 'OWNER_SESSION_REQUIRED', 401);
      if (auth.user.status && auth.user.status !== 'approved' && auth.user.role !== 'owner') return error('ACCOUNT_NOT_APPROVED', 403);
      const userId = auth.user.id;
      const b = lichaam(ctx.body);
      try {
        const ruimte = await ruimteVan(userId, { tabContext: typeof b.tabContext === 'string' ? b.tabContext : '' });
        if (ruimte !== 'prive') throw new ProactiefFout('PROACTIEF_RUIMTE_TECHNISCH');
        const vlaggen = await vlaggenVoor(userId);
        if (!vlaggen[PROACTIEF_VLAG]) {
          if (naam === 'overzicht') return json({ ok: true, vlagAan: false });
          throw new ProactiefFout('PROACTIEF_VLAG_UIT');
        }
        if (!rollenGescheiden()) throw new ProactiefFout('PROACTIEF_VLAG_UIT', 'rollen');
        const rl = await rateLimit('proactief:' + userId, 60, 60);
        if (!rl.ok) throw new ProactiefFout('PROACTIEF_TE_VEEL_VERZOEKEN');
        if (!ROUTES_ZONDER_WIZARD_UITGEBREID.includes(naam)) {
          const klaar = await metGebruiker(userId, async (q) => (await leesInstelling(q, userId)).ingesteldOp != null);
          if (!klaar) throw new ProactiefFout('PROACTIEF_INSTELLEN_NODIG');
        }
        const h = HANDLERS[naam];
        if (!h) return error('NOT_FOUND', 404);
        const r = await h({ auth, userId, b, ctx, vlaggen, deps });
        return isResp(r) ? r : json({ ok: true, ...r });
      } catch (e) {
        return foutAntwoord(e);
      }
    }) as RouterMiddleware];
  }
  return uit;
}
