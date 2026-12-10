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
import { controleerVerlenen, toestemmingNaarBuiten, toestemmingenVan, trekAllesIn, trekIn, verleen } from './toestemming';
import { regelNaarBuiten, regelsVan } from './opslag';
import { lijstJournaal, schrijfJournaal, wisGegevens } from './journaal';
import { besluitVraagtStapOp, draaiTerug, keurGoed, lijstVoorstellen, voorstelNaarBuiten, voorstelVanId, wijsAf } from './voorstellen';
import { aantalOpenVanSoort, trekInVanSoort } from '../ai-bevestiging';
import { beschikbaarheidUit, motorInfo, motorMetingen, naarContract } from './motoren';
import { alleBronnen, bronLabel } from './bronnen';
import { FOUT_TEKST } from '../../shared/proactief/teksten';
import { PROACTIEF_VLAG, RECHT_INFO, isPaiGegeven, type PaiGegeven } from '../../shared/proactief/model';
import { PROACTIEF_ROUTE_NAMEN, PROACTIEF_ROUTE_VOORVOEGSEL, ROUTES_ZONDER_WIZARD, type MotorStatusUit, type OverzichtUit, type ProactiefRouteNaam } from '../../shared/proactief/contract';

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
  const statussen = await motorMetingen(q, v.userId, instelling, t);
  const bronnen = await alleBronnen(v.userId);
  const toestemmingen = (await toestemmingenVan(q, v.userId)).map((x) => toestemmingNaarBuiten(x, bronLabel(bronnen, x.bron), t));
  const open = await aantalOpenVanSoort(v.userId, 'proactief.');
  return {
    vlagAan: true, vlaggen: v.vlaggen, instelling, motoren: motorInfo(statussen), wizardStap: await wizardStap(q, v.userId, instelling, t),
    bronnen, regels: (await regelsVan(q, v.userId)).map(regelNaarBuiten), toestemmingen, openVoorstellen: open,
  };
}

export const HANDLERS_STAP3: Partial<Record<ProactiefRouteNaam, Handler>> = {
  overzicht: (v) => metGebruiker(v.userId, async (q) => overzicht(v, q) as unknown as Record<string, unknown>),
  'instellen/opslaan': (v) => metGebruiker(v.userId, async (q) => {
    const i = await leesInstelling(q, v.userId);
    const b = beschikbaarheidUit(await motorMetingen(q, v.userId, { ...i, ...(typeof v.b.externAanbieder === 'string' ? { externAanbieder: v.b.externAanbieder as never } : {}) }, nu()));
    return { instelling: await slaInstellingOp(q, v.userId, v.b, b) };
  }),
  'instellen/afronden': (v) => metGebruiker(v.userId, async (q) => {
    const i = await leesInstelling(q, v.userId);
    return { instelling: await rondAf(q, v.userId, beschikbaarheidUit(await motorMetingen(q, v.userId, i, nu())), nu()) };
  }),
  'toestemming/verlenen': async (v) => {
    const inv = (() => { try { return controleerVerlenen(v.b); } catch (e) { return e as ProactiefFout; } })();
    if (inv instanceof ProactiefFout) throw inv;
    const label = bronLabel(await alleBronnen(v.userId), inv.bron);
    const geef = async (bewijs: { at: number; methode: string } | null) => ({ toestemming: toestemmingNaarBuiten(await verleen(null, v.userId, inv, bewijs, nu(), label), label, nu()) });
    if (!RECHT_INFO[inv.recht].stapOp) return geef(null);
    const vraag = await vraagStapOp(v);
    if (vraag) return vraag;
    const methode = (await stapOpMethode(v.auth)) || 'onbekend';
    const stap = await metStapOpEenmalig(v.auth, sterkeStapOpGeldig, () => geef({ at: nu(), methode }));
    if (!stap.ok) return error('STEP_UP_STRONG_REQUIRED', 403);
    return stap.uit;
  },
  'toestemming/intrekken': async (v) => ({ ingetrokken: await trekIn(null, v.userId, v.b) }),
  // «Зупинити все» van ПАІ: regels stoppen + de grants van de agent ПАІ intrekken (revokeGrants, app.ai_grants) + open voorstellen in de
  // gedeelde wachtrij intrekken (ai_bevestiging, status «ingetrokken»). Andere AI blijft werken; «Стоп» voor alle AI is POST /api/owner/ai/stop.
  'alles-stoppen': async (v) => {
    const r = await metGebruiker(v.userId, async (q) => (await q("UPDATE app.proactief_regel SET aan = false, gestopt_op = now(), bijgewerkt_op = now() WHERE user_id = $1 AND (aan OR gestopt_op IS NULL)", [v.userId])).rowCount ?? 0);
    const t = await trekAllesIn(v.userId);
    const p = await trekInVanSoort(v.userId, 'proactief.');
    const uit = { regelsGestopt: r, toestemmingenIngetrokken: t, voorstellenAfgewezen: p };
    await schrijfJournaal(null, v.userId, { soort: 'stop', samenvatting: [
      'Усе зупинено: правил ' + uit.regelsGestopt + ', дозволів відкликано ' + uit.toestemmingenIngetrokken + ', пропозицій відхилено ' + uit.voorstellenAfgewezen + '.',
      'Alles gestopt: regels ' + uit.regelsGestopt + ', toestemmingen ingetrokken ' + uit.toestemmingenIngetrokken + ', voorstellen afgewezen ' + uit.voorstellenAfgewezen + '.'] });
    return uit;
  },
  journaal: async (v) => lijstJournaal(v.userId, { regelId: typeof v.b.regelId === 'string' ? v.b.regelId : undefined, voor: typeof v.b.voor === 'number' ? v.b.voor : undefined, limiet: typeof v.b.limiet === 'number' ? v.b.limiet : undefined }),
  'gegevens/wissen': async (v) => {
    const wat = Array.isArray(v.b.wat) ? [...new Set(v.b.wat)] : [];
    if (!wat.length || !wat.every(isPaiGegeven)) throw new ProactiefFout('PROACTIEF_INVOER_ONGELDIG');
    return wisGegevens(v.userId, wat as PaiGegeven[]);
  },
  voorstellen: async (v) => ({ voorstellen: (await lijstVoorstellen(v.userId, v.b.status)).map(voorstelNaarBuiten) }),
  'voorstel/besluit': async (v) => {
    if (v.b.keuze !== 'goedkeuren' && v.b.keuze !== 'afwijzen') throw new ProactiefFout('PROACTIEF_INVOER_ONGELDIG');
    const vs = await voorstelVanId(v.userId, v.b.id);
    if (v.b.keuze === 'afwijzen') { const w = await wijsAf(v.userId, vs, v.b.hash); return { voorstel: voorstelNaarBuiten(w), bevestigingId: w.bevestigingId }; }
    if (typeof v.b.hash !== 'string' || v.b.hash !== vs.hash) throw new ProactiefFout('PROACTIEF_HASH_KLOPT_NIET');
    // Zelfde regel als «Підтвердити» in de gedeelde wachtrij: hoog risico vraagt een verse sterke bevestiging (eenmalig verbruikt).
    if (!besluitVraagtStapOp(vs)) { const g = await keurGoed(v.userId, vs, v.b.hash, null); return { voorstel: voorstelNaarBuiten(g), bevestigingId: g.bevestigingId }; }
    const vraag = await vraagStapOp(v);
    if (vraag) return vraag;
    const methode = (await stapOpMethode(v.auth)) || 'sterk';
    const stap = await metStapOpEenmalig(v.auth, sterkeStapOpGeldig, () => keurGoed(v.userId, vs, v.b.hash, { methode }));
    if (!stap.ok) return error('STEP_UP_STRONG_REQUIRED', 403);
    return { voorstel: voorstelNaarBuiten(stap.uit), bevestigingId: stap.uit.bevestigingId };
  },
  'journaal/terugdraaien': async (v) => ({ teruggedraaid: await draaiTerug(v.userId, v.b.id) }),
  'motor/status': (v) => metGebruiker(v.userId, async (q): Promise<MotorStatusUit> => ({
    statussen: (await motorMetingen(q, v.userId, await leesInstelling(q, v.userId), nu(), v.b.opnieuw === true)).map(naarContract),
  })) as unknown as Promise<Record<string, unknown>>,
};

/** Extra handlers van latere stappen (regels, voorstellen, briefing) melden zich hier aan. */
const HANDLERS: Partial<Record<string, Handler>> = { ...HANDLERS_STAP3 };
export function registreerHandlers(h: Partial<Record<string, Handler>>): void { Object.assign(HANDLERS, h); }
export const ROUTES_ZONDER_WIZARD_UITGEBREID: readonly string[] = ROUTES_ZONDER_WIZARD;

/** Alleen voor tests: de ruimte van het tabblad nabootsen (technisch). */
let ruimteVan: typeof gegevensRuimteVeilig = gegevensRuimteVeilig;
export function zetRuimteDeps(f: typeof gegevensRuimteVeilig | null): void { ruimteVan = f ?? gegevensRuimteVeilig; }
export const ALLE_ROUTES: readonly string[] = PROACTIEF_ROUTE_NAMEN;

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
