// DOMEIN-001, Віха 4, частина 4.3 — маршрути керування DNS власного домену й перевірки, чи зайнятий домен.
// DOMEIN-001, mijlpaal 4, deel 4.3 — routes voor DNS-beheer van een eigen domein en de beschikbaarheidscontrole.
//
//   POST /api/owner/domeinen/dns/plan            — різниця «було → стане» без запису · verschil zonder schrijven
//   POST /api/owner/domeinen/dns/toepassen       — знімок → запис → перевірка (сильне підтвердження) · met sterke bevestiging
//   POST /api/owner/domeinen/dns/herstel         — повернути зону до знімка (сильне підтвердження) · terug naar momentopname
//   POST /api/owner/domeinen/dns/bind            — файл зони: вивантажити або прочитати завантажений · zonebestand uit/in
//   POST /api/owner/domeinen/dns/momentopnamen   — список знімків (щонайбільше 20, міграція 0347) · lijst momentopnamen
//   POST /api/owner/domeinen/beschikbaarheid     — DNS + RDAP (backend/domein-rdap.ts) · beschikbaarheid
//   POST /api/owner/domeinen/lijst               — власні домени людини з постачальником (частина 4.9) · eigen domeinen met aanbieder
//
// Правила · Regels:
//   • прапорець eigen-domeinen-v1 вимкнено — 404 для всіх шляхів; vlag uit = 404;
//   • лише на системному домені: сеанс власного домену відхиляється, а міст (eigen-domein-brug.ts) ці шляхи не пропускає;
//     alleen op het systeemdomein;
//   • межі частоти на людину; у журнал — лише коди, лічильники й ASCII-ім'я домену, без значень записів і ключів;
//     frequentiegrenzen per mens; in het journaal alleen codes, tellers en de ASCII-domeinnaam;
//   • «Застосувати» вимагає точного підсумку різниці, яку людина бачила (`verwacht`), інакше 409 DNS_PLAN_VEROUDERD.
//     «Toepassen» vereist de samenvatting die de mens zag, anders 409.
import { DnsFout, berekenPlan, herstelPlan, normaliseerRecord, recordSleutel, voerPlanUit, zoneAscii, type DnsAanbieder, type DnsRecord, type DnsWijzigingPlan } from './dns-aanbieders/poort';
import { HandmatigeAanbieder, kopieerKaarten, zoneBestandLezen, zoneBestandMaken } from './dns-aanbieders/bind';
import { controleerBeschikbaarheid, type RdapUitslag } from './domein-rdap';

export const DNS_PADEN = {
  plan: '/api/owner/domeinen/dns/plan',
  toepassen: '/api/owner/domeinen/dns/toepassen',
  herstel: '/api/owner/domeinen/dns/herstel',
  bind: '/api/owner/domeinen/dns/bind',
  momentopnamen: '/api/owner/domeinen/dns/momentopnamen',
  beschikbaarheid: '/api/owner/domeinen/beschikbaarheid',
  lijst: '/api/owner/domeinen/lijst',
} as const;
export const DNS_GRENZEN = { plan: [60, 600], schrijven: [10, 600], beschikbaarheid: [20, 600] } as const;
export const MAX_GEWENSTE_RECORDS = 200;
export const MAX_BIND_TEKST = 262144;

export type DomeinRij = { id: string; userId: string; ruimte: 'prive' | 'technisch'; domeinAscii: string; status: string; dnsKoppelingId: string | null };
/** Рядок переліку доменів для інтерфейсу, без секретів. · Rij voor de domeinlijst, zonder geheimen. */
export type DomeinOverzicht = { id: string; domeinAscii: string; domeinUnicode: string; status: string; ruimte: 'prive' | 'technisch'; aanbieder: string | null; etiket: string | null;
  /** Частина 4.10: стан TLS і піддомени (маршрути режиму А). · TLS-stand en subdomeinen. */
  tls?: { status: string; verlooptOp: string | null; fout: string }; subdomeinen?: Array<{ ascii: string; unicode: string; dienst: string; actief: boolean }> };
export type MomentopnameRij = { id: string; bron: string; samenvatting: string; aangemaaktOp: string; aantal: number };
export type DnsBronnen = {
  vlagAan: () => Promise<boolean>;
  domein: (userId: string, id: string) => Promise<DomeinRij | null>;
  /** null = handmatige modus (geen koppeling); fout DNS_AANBIEDER_NIET_BESCHIKBAAR als de koppeling niet te openen is. */
  aanbieder: (d: DomeinRij) => Promise<DnsAanbieder | null>;
  momentopnameOpslaan: (d: DomeinRij, bron: 'voor_wijziging' | 'handmatig' | 'bind_import' | 'herstel', records: DnsRecord[], samenvatting: string) => Promise<string>;
  momentopname: (d: DomeinRij, id: string) => Promise<DnsRecord[] | null>;
  laatsteMomentopname: (d: DomeinRij) => Promise<DnsRecord[] | null>;
  momentopnamen: (d: DomeinRij) => Promise<MomentopnameRij[]>;
  rateLimit: (sleutel: string, max: number, vensterSec: number) => Promise<{ ok: boolean; retryAfter?: number }>;
  audit: (userId: string, actie: string, uitslag: 'success' | 'denied' | 'failure', details: Record<string, unknown>) => Promise<void>;
  beschikbaarheid?: (domein: string) => Promise<RdapUitslag>;
  /** Власні домени людини в обох просторах (частина 4.9). · Eigen domeinen in beide ruimtes. */
  domeinen?: (userId: string) => Promise<DomeinOverzicht[]>;
  /** Змінні для готових записів (частина 4.10). · Variabelen voor kant-en-klare records. */
  variabelen?: () => { ipv4: string; ipv6: string; cnameDoel: string; appNaam: [string, string] };
};
export type DnsAntwoord = { status: number; data: Record<string, unknown> };
const ok = (data: Record<string, unknown>): DnsAntwoord => ({ status: 200, data });
const fout = (status: number, code: string, extra: Record<string, unknown> = {}): DnsAntwoord => ({ status, data: { error: code, ...extra } });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type Ctx = { userId: string; body: Record<string, unknown> };

async function grens(b: DnsBronnen, soort: keyof typeof DNS_GRENZEN, userId: string): Promise<DnsAntwoord | null> {
  const [max, venster] = DNS_GRENZEN[soort];
  const r = await b.rateLimit(`eigen-domein-${soort}:${userId}`, max, venster);
  return r.ok ? null : fout(429, 'RATE_LIMITED', { retryAfter: r.retryAfter ?? venster });
}

export async function laadDomein(b: Pick<DnsBronnen, 'domein'>, c: Ctx): Promise<DomeinRij | DnsAntwoord> {
  const id = String(c.body.domeinId ?? '');
  if (!UUID.test(id)) return fout(400, 'DOMEIN_ID_ONGELDIG');
  const d = await b.domein(c.userId, id);
  if (!d || d.userId !== c.userId) return fout(404, 'DOMEIN_ONBEKEND');
  if (d.status === 'opgeschort_beheer') return fout(423, 'DOMEIN_OPGESCHORT');
  return d;
}

/** Handmatig of alleen kaarten (NIC.UA): toepassen = kaarten voor de mens. · Ручний режим або лише картки. */
const alleenKaarten = (a: DnsAanbieder) => a.id === 'handmatig' || (a as { alleenKaarten?: boolean }).alleenKaarten === true;

/** Aanbieder of handmatige modus op basis van de laatste momentopname. */
async function aanbiederVoor(b: DnsBronnen, d: DomeinRij): Promise<DnsAanbieder> {
  const a = await b.aanbieder(d);
  if (a) return a;
  return new HandmatigeAanbieder((await b.laatsteMomentopname(d)) ?? []);
}

function gewenstUit(body: Record<string, unknown>, zone: string): DnsRecord[] {
  const lijst = body.gewenst;
  if (!Array.isArray(lijst) || lijst.length > MAX_GEWENSTE_RECORDS) throw new DnsFout('DNS_GEWENST_ONGELDIG', 400);
  return lijst.map((r) => normaliseerRecord((r && typeof r === 'object' ? r : {}) as DnsRecord, zone));
}

const planUit = (zone: string, p: DnsWijzigingPlan, handmatig: boolean) => ({
  samenvatting: p.samenvatting, toevoegen: p.toevoegen, verwijderen: p.verwijderen, ongewijzigd: p.ongewijzigd,
  handmatig, ...(handmatig ? { kaarten: kopieerKaarten(zone, p) } : {}),
});

export async function veilig(run: () => Promise<DnsAntwoord>): Promise<DnsAntwoord> {
  try { return await run(); }
  catch (e) {
    if (e instanceof DnsFout) return fout(e.status, e.code);
    const code = String((e as { code?: string })?.code || '');
    // Сховище ключів вимкнене (409) або закрите (423), конверт пошкоджений — чесний код без подробиць.
    if (/^(SLEUTELKLUIS_|ENVELOP_)/.test(code)) return fout(code === 'SLEUTELKLUIS_UIT' ? 409 : 423, code);
    console.error('[eigen-domein-dns]', (e as Error)?.message);
    return fout(500, 'DNS_FOUT');
  }
}

export function maakDnsDienst(b: DnsBronnen) {
  const metDomein = (soort: keyof typeof DNS_GRENZEN, werk: (c: Ctx, d: DomeinRij) => Promise<DnsAntwoord>) => async (c: Ctx): Promise<DnsAntwoord> => {
    if (!(await b.vlagAan().catch(() => false))) return fout(404, 'NOT_FOUND');
    const g = await grens(b, soort, c.userId); if (g) return g;
    return veilig(async () => { const d = await laadDomein(b, c); return 'status' in d && 'data' in d ? d : werk(c, d as DomeinRij); });
  };
  return {
    plan: metDomein('plan', async (c, d) => {
      const zone = zoneAscii(d.domeinAscii);
      const a = await aanbiederVoor(b, d);
      const u = await voerPlanUit({ aanbieder: a, zone, gewenst: gewenstUit(c.body, zone), alleenVoorbeeld: true, momentopname: async () => '' });
      return ok({ plan: planUit(zone, u.plan, alleenKaarten(a)) });
    }),
    toepassen: metDomein('schrijven', async (c, d) => {
      const zone = zoneAscii(d.domeinAscii);
      const a = await aanbiederVoor(b, d);
      const gewenst = gewenstUit(c.body, zone);
      const voorbeeld = berekenPlan((await a.leesZone(zone)).map((r) => normaliseerRecord(r, zone)), gewenst);
      if (String(c.body.verwacht ?? '') !== voorbeeld.samenvatting) return fout(409, 'DNS_PLAN_VEROUDERD', { plan: planUit(zone, voorbeeld, alleenKaarten(a)) });
      const u = await voerPlanUit({ aanbieder: a, zone, gewenst, momentopname: (huidig, p) => b.momentopnameOpslaan(d, 'voor_wijziging', huidig, p.samenvatting) });
      await b.audit(c.userId, 'owner.domein.dns.toegepast', 'success', { domein: d.domeinAscii, aanbieder: a.id, samenvatting: u.plan.samenvatting, gecontroleerd: u.gecontroleerd, ontbrekend: u.ontbrekend.length });
      return ok({ plan: planUit(zone, u.plan, alleenKaarten(a)), momentopnameId: u.momentopnameId, toegepast: u.toegepast, gecontroleerd: u.gecontroleerd, ontbrekend: u.ontbrekend });
    }),
    herstel: metDomein('schrijven', async (c, d) => {
      const zone = zoneAscii(d.domeinAscii);
      const id = String(c.body.momentopnameId ?? '');
      if (!UUID.test(id)) return fout(400, 'MOMENTOPNAME_ID_ONGELDIG');
      const doel = await b.momentopname(d, id);
      if (!doel) return fout(404, 'MOMENTOPNAME_ONBEKEND');
      const a = await aanbiederVoor(b, d);
      const huidig = (await a.leesZone(zone)).map((r) => normaliseerRecord(r, zone));
      const plan = herstelPlan(huidig, doel);
      if (String(c.body.verwacht ?? '') !== plan.samenvatting) return fout(409, 'DNS_PLAN_VEROUDERD', { plan: planUit(zone, plan, alleenKaarten(a)) });
      if (!plan.toevoegen.length && !plan.verwijderen.length) return ok({ plan: planUit(zone, plan, alleenKaarten(a)), toegepast: false, gecontroleerd: true, ontbrekend: [] });
      let nieuwId = '';
      try { nieuwId = await b.momentopnameOpslaan(d, 'herstel', huidig, plan.samenvatting); } catch { /* hieronder */ }
      if (!nieuwId) return fout(500, 'DNS_MOMENTOPNAME_MISLUKT');
      await a.pasToe(zone, plan);
      const na = new Set((await a.leesZone(zone)).map((r) => recordSleutel(normaliseerRecord(r, zone))));
      const ontbrekend = doel.filter((r) => !na.has(recordSleutel(r)));
      await b.audit(c.userId, 'owner.domein.dns.hersteld', 'success', { domein: d.domeinAscii, aanbieder: a.id, samenvatting: plan.samenvatting, gecontroleerd: ontbrekend.length === 0 });
      return ok({ plan: planUit(zone, plan, alleenKaarten(a)), momentopnameId: nieuwId, toegepast: true, gecontroleerd: ontbrekend.length === 0, ontbrekend });
    }),
    bind: metDomein('plan', async (c, d) => {
      const zone = zoneAscii(d.domeinAscii);
      if (c.body.actie === 'uitvoer') {
        const a = await aanbiederVoor(b, d);
        return ok({ bestandsnaam: `${zone}.zone`, tekst: zoneBestandMaken(zone, await a.leesZone(zone)) });
      }
      if (c.body.actie !== 'invoer') return fout(400, 'BIND_ACTIE_ONGELDIG');
      const tekst = String(c.body.tekst ?? '');
      if (!tekst.trim() || tekst.length > MAX_BIND_TEKST) return fout(400, 'BIND_TEKST_ONGELDIG');
      const { records, overgeslagen } = zoneBestandLezen(tekst, zone);
      if (records.length > MAX_GEWENSTE_RECORDS) return fout(400, 'DNS_GEWENST_ONGELDIG');
      // Завантажений файл ні в що не пишеться, лише зберігається як знімок і показується різниця.
      // Het bestand wordt nergens geschreven, alleen bewaard als momentopname en als verschil getoond.
      const a = await aanbiederVoor(b, d);
      const plan = herstelPlan((await a.leesZone(zone)).map((r) => normaliseerRecord(r, zone)), records);
      const id = await b.momentopnameOpslaan(d, 'bind_import', records, plan.samenvatting);
      await b.audit(c.userId, 'owner.domein.dns.bind_gelezen', 'success', { domein: d.domeinAscii, records: records.length, overgeslagen });
      return ok({ records, overgeslagen, momentopnameId: id, plan: planUit(zone, plan, alleenKaarten(a)) });
    }),
    momentopnamen: metDomein('plan', async (_c, d) => ok({ momentopnamen: await b.momentopnamen(d) })),
    lijst: async (c: Ctx): Promise<DnsAntwoord> => {
      if (!(await b.vlagAan().catch(() => false))) return fout(404, 'NOT_FOUND');
      const g = await grens(b, 'plan', c.userId); if (g) return g;
      return veilig(async () => ok({ domeinen: b.domeinen ? await b.domeinen(c.userId) : [], variabelen: b.variabelen ? b.variabelen() : { ipv4: '', ipv6: '', cnameDoel: '', appNaam: ['Мій простір', 'Mijn ruimte'] } }));
    },
    beschikbaarheid: async (c: Ctx): Promise<DnsAntwoord> => {
      if (!(await b.vlagAan().catch(() => false))) return fout(404, 'NOT_FOUND');
      const g = await grens(b, 'beschikbaarheid', c.userId); if (g) return g;
      return veilig(async () => {
        const u = await (b.beschikbaarheid ?? controleerBeschikbaarheid)(String(c.body.domein ?? ''));
        await b.audit(c.userId, 'owner.domein.rdap.gecontroleerd', 'success', { domein: u.domein, stand: u.stand, bron: u.bron, reden: u.reden ?? '' });
        return ok({ uitslag: u });
      });
    },
  };
}

// ------------------------------------------------------------------------------------------- маршрути · routes
export type Auth = { user: { id: string; status?: string; role?: string }; service?: string; session?: { scope?: string; eigenDomeinId?: string } | null } | { errorCode: string };
export type DnsRouteDeps = {
  requireSession: (event: Record<string, unknown>, body: unknown) => Promise<Auth>;
  sterkeStapOp: (ctx: unknown, auth: never) => Promise<unknown | null>;
  respond: (data: unknown, status?: number) => unknown;
  fail: (message: string, status?: number, extra?: Record<string, unknown>) => unknown;
  body: (body: unknown) => Record<string, unknown>;
  bronnen: () => DnsBronnen;
};
export const DNS_DIENSTEN = new Set(['identity', 'hub', 'admin']);

export function eigenDomeinDnsRoutes(deps: DnsRouteDeps) {
  const route = (sterk: boolean, kies: (d: ReturnType<typeof maakDnsDienst>) => (c: Ctx) => Promise<DnsAntwoord>) => [async (ctx: { event: Record<string, unknown>; body: unknown }) => {
    const auth = await deps.requireSession(ctx.event, ctx.body);
    if ('errorCode' in auth) return deps.fail(auth.errorCode, 401);
    if (auth.session?.scope === 'eigen_domein' || auth.session?.eigenDomeinId) return deps.fail('NOT_FOUND', 404);
    if (!DNS_DIENSTEN.has(String(auth.service || ''))) return deps.fail('SERVICE_NOT_ALLOWED', 403);
    if (auth.user.status !== 'approved' && auth.user.role !== 'owner') return deps.fail('ACCOUNT_NOT_APPROVED', 403);
    const bronnen = deps.bronnen();
    if (!(await bronnen.vlagAan().catch(() => false))) return deps.fail('NOT_FOUND', 404);
    const dienst = maakDnsDienst(bronnen);
    if (sterk) { const su = await deps.sterkeStapOp(ctx, auth as never); if (su) return su; }
    const r = await kies(dienst)({ userId: auth.user.id, body: deps.body(ctx.body) });
    if (r.status === 200) return deps.respond(r.data);
    const { error: code, ...rest } = r.data as { error: string };
    return deps.fail(code, r.status, rest);
  }];
  return {
    [`POST ${DNS_PADEN.plan}`]: route(false, (d) => d.plan),
    [`POST ${DNS_PADEN.toepassen}`]: route(true, (d) => d.toepassen),
    [`POST ${DNS_PADEN.herstel}`]: route(true, (d) => d.herstel),
    [`POST ${DNS_PADEN.bind}`]: route(false, (d) => d.bind),
    [`POST ${DNS_PADEN.momentopnamen}`]: route(false, (d) => d.momentopnamen),
    [`POST ${DNS_PADEN.beschikbaarheid}`]: route(false, (d) => d.beschikbaarheid),
    [`POST ${DNS_PADEN.lijst}`]: route(false, (d) => d.lijst),
  };
}
