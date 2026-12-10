// Local Machine Connector: routes voor de eigenaar-UI (sessie + recht 'api-platform') en het koppelen van een agent.
// Alle routes zijn POST met de gebruikelijke sessie-body ({service:'api', ...}), zoals de overige /api/owner/api-platform/*.
import { error, json, rateLimit } from '../server/platform';
import { auditLijst, auditToevoegen } from '../server/platform/audit';
import { aiBron, SITE_RUIS, siteEventsFromAudit } from './site-activiteit';
import { GEEN_RECHT, heeftApiRecht, weigerCode } from './api-recht';
import { approveCommand, CommandRefused, rejectCommand, submitCommand, waitForCommand } from './connectors-opdrachten';
import { geheimVerzoek, geheimVerzoekenVan, haalTicket, maakTicket, ticketSoort, vergeetTicket, verzoekPubliek } from './apps-overdracht';
import { newCommandKey, normalizePairingCode, pairingCode, randomToken, sealCommandKey, sha256 } from './connectors-crypto';
import { agentOnline, COMMAND_TYPES, disconnectAgent, issueWsTicket } from './connectors-gateway';
import * as grants from './ai-toestemmingen';
import { archiveDiagnostics } from './browser-diag-archief';
import * as store from './connectors-opslag';
import { BROWSER_AUTO_APPROVABLE, BROWSER_DEFAULT_AUTO, BROWSER_TYPES, enabledTypes } from './browser-mogelijkheden';
import { defaultChatDeps, runChat, sanitizeHistory } from './connectors-chat';
import { callTool, listTools } from './connectors-hulpmiddelen';
import { listUserGrantHistory, listUserGrants, RESOURCE as MCP_URL } from './mcp-connector';
import { aiTechnischToegestaan, aiVerbindingRuimte } from './ai-ruimte-poort';
import { ruimteOf } from '../shared/ai-ruimte';
import { getPool } from '../server/platform/pg';
import { actieveActivatie, profielVan } from './tech-profiel';
import { meldingenLade } from './meldingen-ruimte';
import { meld } from './melder';
import { TECHNISCHE_ACTIE, activiteitenVanSfeer, sfeerVanActiviteit } from '../shared/meldingen-soorten';
import { V2_OPTIES } from '../shared/connector-v2/catalogus';
import { veiligeWebUrl } from '../shared/adres-controle';

/** 23.10.2026 (sfeer): interne hulpmiddelen die UITSLUITEND aan de beheerkant van de koppeling bestaan (catalogus v2: kanten = ['beheer']).
 *  Hun wachtrij-aanroepen (app.connector_tool_calls kent geen ruimte) zijn dus altijd technisch; een hulpmiddel van beide kanten blijft
 *  persoonlijk (de rij zegt niet langs welke kant het kwam — de auditregel owner.mcp.tool wél, zie backend/site-activiteit.ts). */
export const ALLEEN_BEHEER_HULPMIDDELEN: ReadonlySet<string> = (() => {
  const kanten = new Map<string, Set<string>>();
  for (const o of V2_OPTIES) if (o.intern) { const k = kanten.get(o.intern) ?? new Set<string>(); k.add(o.kant); kanten.set(o.intern, k); }
  return new Set([...kanten].filter(([, k]) => k.size === 1 && k.has('beheer')).map(([naam]) => naam));
})();

// ---- journaal (/agents → Журнал) ----
export const JOURNAAL_SOORTEN = ['werk', 'ai', 'token', 'apparaat', 'browser', 'toestemming', 'noodstop', 'hulpmiddelen', 'toegang', 'proactief'] as const;
export type JournaalSoort = typeof JOURNAAL_SOORTEN[number];
/** Welke auditacties in het journaal komen, met hun soort. Alles wat hier niet staat (mail, inloggen, …) blijft buiten deze pagina. */
export const JOURNAAL_ACTIES: Record<string, JournaalSoort> = {
  // Elke aanroep van een MCP-hulpmiddel door een AI (Claude, Grok, …): wie (verbinding), wat (hulpmiddel, soort, veilig doel).
  'owner.mcp.tool': 'werk',
  // PROACTIEF (t527u п. 8): AI-асистент у спільному журналі — фільтр «proactief». details.proactiefId, details.terugdraaibaar.
  'owner.proactief.instelling.opgeslagen': 'proactief', 'owner.proactief.instelling.afgerond': 'proactief', 'owner.proactief.regel.opgeslagen': 'proactief', 'owner.proactief.regel.gestopt': 'proactief', 'owner.proactief.toestemming.verleend': 'proactief', 'owner.proactief.toestemming.ingetrokken': 'proactief', 'owner.proactief.alles.gestopt': 'proactief', 'owner.proactief.voorstel.besloten': 'proactief', 'owner.proactief.voorstel.automatisch': 'proactief', 'owner.proactief.extern.aanroep': 'proactief', 'owner.proactief.journaal.controle': 'proactief', 'owner.proactief.journaal.vondst': 'proactief', 'owner.proactief.journaal.voorstel': 'proactief', 'owner.proactief.journaal.besluit': 'proactief', 'owner.proactief.journaal.automatisch': 'proactief', 'owner.proactief.journaal.telegram': 'proactief', 'owner.proactief.journaal.instelling': 'proactief', 'owner.proactief.journaal.fout': 'proactief', 'owner.proactief.journaal.stop': 'proactief',
  'owner.mcp.grant.approved': 'ai', 'owner.mcp.grant.denied': 'ai', 'owner.mcp.grant.connected': 'ai', 'owner.mcp.grant.revoked': 'ai',
  // MCP-deur (/Grok, /claude, …) «в один клік» via het venster van de site, en de duur per AI (13.10.2026).
  'owner.mcp.deur.approved': 'ai', 'owner.mcp.deur.denied': 'ai', 'owner.mcp.deur.revoked': 'ai', 'owner.mcp.duur.setting': 'ai',
  // Technisch profiel (tweede identiteit in hetzelfde account): toekennen, aanzetten, uitzetten, intrekken, kleur van de band.
  'owner.tech.toegekend': 'toegang', 'owner.tech.geactiveerd': 'toegang', 'owner.tech.beeindigd': 'toegang', 'owner.tech.ingetrokken': 'toegang', 'owner.tech.band': 'toegang',
  'owner.tech.geerfd': 'toegang', 'owner.tech.gedeeld': 'toegang',
  // Diagnose (etap 4): verslag verstuurd; verslagen van gebruikers gelezen (alleen in een technisch profiel).
  'owner.diagnose.gemeld': 'toegang', 'owner.diagnose.gelezen': 'toegang',
  // «Підтримка від імені» (etap 7): bij de gebruiker én de ondersteuner.
  'owner.beleid.geweigerd': 'toegang',
  'owner.ssh-ca.uitgegeven': 'toegang', 'owner.ssh-ca.geweigerd': 'toegang',
  'owner.flags.gewijzigd': 'toegang', 'owner.flags.verwijderd': 'toegang', 'owner.flags.getest': 'toegang',
  'owner.terminal.geopend': 'toegang', 'owner.terminal.gesloten': 'toegang', 'owner.terminal.opname.bekeken': 'toegang',
  'owner.ondersteuning.gevraagd': 'toegang', 'owner.ondersteuning.nood': 'toegang', 'owner.ondersteuning.toegestaan': 'toegang', 'owner.ondersteuning.geweigerd': 'toegang', 'owner.ondersteuning.beeindigd': 'toegang', 'owner.ondersteuning.bekeken': 'toegang',
  mcp_console_token_issued: 'token', mcp_console_token_revoked: 'token',
  'owner.app.geheim': 'apparaat',
  'owner.agent.paired': 'apparaat', 'owner.agent.revoked': 'apparaat', 'owner.agent.opgeruimd': 'apparaat', 'owner.agent.updated': 'apparaat', 'owner.agent.policy': 'apparaat', 'owner.agent.pairing_code': 'apparaat',
  'owner.browser.enabled': 'browser', 'owner.browser.disabled': 'browser',
  // Extensie 0.5 (0072): ontgrendeld met een eigen passkey, geweigerd (met reden), ingetrokken (site, extensie, einde activering, noodstop).
  'owner.extensie.ontgrendeld': 'browser', 'owner.extensie.geweigerd': 'browser', 'owner.extensie.ingetrokken': 'browser',
  // Extensie 0.6 (0073): beleid en beheer door eigenaar/users.manage (bij de gebruiker én bij wie het deed), verlengen, bekijken, weigeringen.
  'owner.extensie.beleid': 'toegang', 'owner.extensie.beheer.ingetrokken': 'toegang', 'owner.extensie.verlengd': 'toegang',
  'owner.extensie.beheer.bekeken': 'toegang', 'owner.extensie.beheer.geweigerd': 'toegang',
  ai_grant_added: 'toestemming', ai_grant_always_enabled: 'toestemming', ai_grants_revoked: 'toestemming', ai_capabilities_changed: 'toestemming',
  ai_stop_all: 'noodstop', ai_user_blocked: 'noodstop', ai_user_unblocked: 'noodstop',
  'owner.mcp.tool.setting': 'hulpmiddelen', 'owner.mcp.tool.setting_all': 'hulpmiddelen',
  // §13.10: rechten om updates goed te keuren / voor te bereiden (wie, wanneer, waarom, welke sleutel) en «Це був не я».
  goedkeur_recht_ingetrokken: 'toegang', goedkeur_passkey_verwijderd: 'toegang', uitrol_passkey_intrekken_gevraagd: 'toegang',
  uitrol_voorbereider_gegeven: 'toegang', uitrol_voorbereider_ingetrokken: 'toegang', toegang_wijziging_ongedaan: 'toegang',
  // §13.11: toegangscodes voor anderen (aanmaken, eerste en volgende keren inwisselen, verloop wijzigen, intrekken) en gastsessies beëindigen.
  toegangscode_aangemaakt: 'toegang', toegangscode_ingewisseld: 'toegang', toegangscode_gewijzigd: 'toegang', toegangscode_ingetrokken: 'toegang', gast_sessie_ingetrokken: 'toegang',
  gast_actie: 'toegang', gast_geweigerd: 'toegang',
};
export type JournaalItem = {
  id: string; at: number; actie: string; soort: JournaalSoort; resultaat: string;
  onderwerp: { id: string; naam: string; soort: 'apparaat' | 'ai' | 'token'; platform: string | null } | null;
  details: Record<string, unknown>; ipHash: string | null; apparaat: string | null; dienst: string | null;
};
const GEHEIM = /(token(?!Id)|secret|cookie|proof|nonce|pkce|authorization|password|hash|code(?!s)|key)/i;
/** Eén auditregel → journaalregel met leesbaar onderwerp. Geheim-achtige velden gaan er nooit uit; ip alleen als korte hash. */
export function journaalItem(r: { id: string; action: string; result: string; createdAt: number; details?: Record<string, unknown>; ipHash?: string | null; device?: string | null; service?: string | null },
  namen: { agents: Map<string, { name: string; platform: string | null }>; tokens: Map<string, string>; oauth: Map<string, string> }): JournaalItem {
  const d = (r.details || {}) as Record<string, unknown>;
  const s = (v: unknown) => (typeof v === 'string' ? v : '');
  let onderwerp: JournaalItem['onderwerp'] = null;
  if (s(d.agentId)) { const a = namen.agents.get(s(d.agentId)); onderwerp = { id: s(d.agentId), naam: a?.name || s(d.name), soort: 'apparaat', platform: a?.platform ?? (s(d.platform) || null) }; }
  else if ((r.action.startsWith('owner.mcp.grant.') || r.action === 'owner.mcp.tool') && s(d.grantId)) onderwerp = { id: s(d.grantId), naam: namen.oauth.get(s(d.grantId)) || s(d.clientName) || s(d.client), soort: 'ai', platform: null };
  else if (r.action.startsWith('mcp_console_token_') && s(d.tokenId)) onderwerp = { id: s(d.tokenId), naam: namen.tokens.get(s(d.tokenId)) || s(d.name), soort: 'token', platform: null };
  const details = Object.fromEntries(Object.entries(d).filter(([k]) => !GEHEIM.test(k)));
  return { id: `audit:${r.id}`, at: r.createdAt, actie: r.action, soort: JOURNAAL_ACTIES[r.action] ?? 'apparaat', resultaat: r.result, onderwerp, details, ipHash: r.ipHash ? String(r.ipHash).slice(0, 12) : null, apparaat: r.device ?? null, dienst: r.service ?? null };
}

type SessionAuth = { errorCode: string } | { user: { id: string; email: string; role: string; status: string }; service: string };
type Deps = {
  requireSession: (event: Record<string, unknown>, body: unknown) => Promise<SessionAuth>;
  respond: (data: unknown, status?: number) => any;
  fail: (message: string, status?: number) => any;
  audit: (userId: string, action: string, result: string, details?: Record<string, unknown>) => Promise<unknown>;
  body: (body: unknown) => Record<string, unknown>;
  /** Step-up (audit C2/H4): geeft een 403 STEP_UP_REQUIRED-antwoord terug als de sessie niet recent opnieuw bevestigd is, anders null. */
  stepUp?: (ctx: unknown, auth: any) => Promise<any | null>;
};

const MAX_PARAM_BYTES = 6 * 1024 * 1024;
export const AUTO_APPROVABLE_MACHINE = ['fs.read', 'fs.list', 'fs.stat', 'fs.search', 'sys.info', 'sys.metrics', 'docker.ps', 'apps.list', 'apps.status', 'apps.logs', 'apps.versions', 'apps.secret.list'] as const;
export const AUTO_APPROVABLE_BROWSER = BROWSER_AUTO_APPROVABLE;
const MAX_NAME = 80;
/** SEC-002 interface-02: de mens zelf vanaf de site (test, formulier «Додатки») — het scherm zegt dan «Ви (сайт)», geen AI-naam. */
const SITE_AANVRAGER: store.Aanvrager = { client: store.AANVRAGER_SITE, grant: '', agent: '' };
/** Wie een wachtend verzoek vroeg, voor het scherm: klantnaam (van de geauthenticeerde verbinding), agent en een kort stuk van het verbindings-id. */
export const aanvragerUit = store.aanvragerVoorScherm;
/** Naam voor het activiteitenoverzicht: de echte klant; onbekend blijft eerlijk onbekend (geen hard «Claude» meer). */
export const aanvragerNaam = (r: { aanvrager_client?: unknown }) => { const c = String(r.aanvrager_client ?? '').trim(); return c && c !== store.AANVRAGER_SITE ? c.slice(0, 80) : (c ? 'Ви (сайт) / U (site)' : 'ШІ (клієнт невідомий) / AI (klant onbekend)'); };

const bearerOf = (ctx: any) => {
  const h = (ctx.event?.headers || {}) as Record<string, string>;
  return String(Object.entries(h).find(([k]) => k.toLowerCase() === 'authorization')?.[1] ?? '').replace(/^Bearer\s+/i, '').trim();
};
const PAIRING_ID = /^[A-Za-z0-9_-]{8,80}$/;

/** Heeft dit account een (niet ingetrokken) technisch profiel? De eigenaar altijd (tech-profiel.ts maakt het aan). Fout → false (veilige richting). */
async function heeftTechProfiel(userId: string): Promise<boolean> {
  try {
    const r = (await getPool('systeem').query(`SELECT data->>'email' AS email, data->>'role' AS role FROM app.records WHERE tbl = 'users' AND id = $1`, [userId])).rows[0];
    const p = await profielVan({ id: userId, email: r?.email ?? undefined, role: r?.role ?? undefined });
    return !!p && !p.ingetrokkenOp;
  } catch { return false; }
}

async function agentSelf(token: string) {
  if (token.length < 20 || token.length > 200) return error('TOKEN_INVALID', 401);
  const agent = await store.findAgentByTokenHash(sha256(token));
  if (!agent || agent.platform !== 'browser') return error('TOKEN_INVALID', 401);
  const armed = agent.browser_enabled === true && !!agent.armed_until && new Date(agent.armed_until).getTime() > Date.now();
  // 0.6: ruimte = het slot van deze koppeling (migratie van een enkele 0.5-koppeling); techRecht = mag dit account een technisch slot hebben
  // (de extensie toont de kaart «Технічний профіль» alleen dan of als dat slot al gekoppeld is). Geen andere persoonsgegevens.
  return json({ name: agent.name, enabled: agent.browser_enabled === true, active: armed, capabilities: enabledTypes(agent.policy), ruimte: ruimteOf(agent.ruimte), techRecht: await heeftTechProfiel(agent.user_id) });
}

/** Очищує список додатків від небезпечних схем URL (javascript:/data:/vbscript:/file:), повернутих агентом. */
export function schoonAppLijst(rawApps: unknown): unknown[] {
  if (!Array.isArray(rawApps)) return [];
  return rawApps.map((item) => {
    if (!item || typeof item !== 'object') return item;
    const r = item as Record<string, unknown>;
    return {
      ...r,
      url: veiligeWebUrl(r.url, { max: 500, alleHttp: true }) ?? '',
      localUrl: veiligeWebUrl(r.localUrl, { max: 500, lokaalHttp: true }) ?? '',
    };
  });
}

export function createAgentRoutes(deps: Deps) {
  const ownerGate = async (event: Record<string, unknown>, body: unknown) => {
    const auth = await deps.requireSession(event, body);
    // Beheer staat op mcp.* (verbindingen, agenten, tools); de chat op ai.*; 'api' blijft toegestaan voor programmatische clients.
    if ('errorCode' in auth || !['mcp', 'ai', 'api'].includes(auth.service) || auth.user.status !== 'approved') return null;
    if (!heeftApiRecht(auth.user as never)) return GEEN_RECHT;
    return auth;
  };
  // Voor het bevestigen van een browseragent (heartbeat): een geldige sessie op ELKE dienst van de site (de gebruiker kan op mail.*
  // zitten), met hetzelfde recht als de rest. Zonder geldige sessie geen bevestiging, dus geen actieve browser.
  const sessionGateAny = async (event: Record<string, unknown>, body: unknown) => {
    const auth = await deps.requireSession(event, body);
    if ('errorCode' in auth || auth.user.status !== 'approved') return null;
    if (!heeftApiRecht(auth.user as never)) return GEEN_RECHT;
    return auth;
  };
  // Audit 19.10 (U-03): geldige sessie zonder recht → API_RECHT_VEREIST; anders OWNER_API_SESSION_REQUIRED.
  const denied = (auth?: unknown) => deps.fail(weigerCode(auth), 403);
  // Zonder step-up-afhankelijkheid (tests, oude aanroepers) weigeren we wat step-up vereist: veilig standaard.
  const stepUp = async (ctx: unknown, auth: any) => (deps.stepUp ? deps.stepUp(ctx, auth) : deps.fail('STEP_UP_REQUIRED', 403));
  const isOwner = (auth: any) => auth?.user?.role === 'owner';
  const refused = (err: unknown) => (err instanceof CommandRefused ? deps.fail(err.code, err.code === 'RATE_LIMITED' ? 429 : 403) : null);

  const publicAgent = (a: store.AgentRow) => ({
    id: a.id, name: a.name, platform: a.platform, policy: a.policy, capabilities: a.capabilities,
    // De waarheid over "online" is het levende kanaal, niet alleen de kolom in de database.
    status: agentOnline(a.id) ? 'connected' : 'disconnected',
    // Alleen voor browseragents: door de gebruiker aangezet, en tot wanneer een ingelogde sessie dat bevestigd heeft.
    enabled: a.browser_enabled === true,
    // De mogelijkheden die de gebruiker voor deze browser heeft aangezet (standaard: alleen lezen/kijken).
    enabledCapabilities: a.platform === 'browser' ? enabledTypes(a.policy) : undefined,
    armedUntil: a.armed_until ? new Date(a.armed_until).getTime() : null,
    lastSeenAt: a.last_seen_at ? new Date(a.last_seen_at).getTime() : null,
    createdAt: new Date(a.created_at).getTime(),
    // Technische details voor /agents (uitklapbare rij): versie, tokentermijn en een ingekorte installatie-id (nooit het token).
    version: a.agent_version ?? null,
    tokenExpiresAt: a.token_expires_at ? new Date(a.token_expires_at).getTime() : null,
    pairingId: a.pairing_id ? `${String(a.pairing_id).slice(0, 6)}…` : null,
    // Ruimte van het apparaat (0042): 'prive' hoort bij de accountruimte, 'technisch' bij de technische ruimte (server/beheer).
    ruimte: ruimteOf(a.ruimte),
  });

  return {
    // Overzicht: apparaten + opdrachten die op goedkeuring wachten.
    'POST /api/owner/agents/list': [async (ctx: any) => {
      const auth = await ownerGate(ctx.event, ctx.body);
      if (!auth || 'errorCode' in auth) return denied(auth);
      const [agents, pending, last] = await Promise.all([
        store.listAgents(auth.user.id), store.listPendingCommands(auth.user.id), store.lastCommandPerAgent(auth.user.id),
      ]);
      return deps.respond({
        agents: agents.map(publicAgent),
        // Alleen een korte voorvertoning: een resultaat (bijv. fs.read) kan tot 2 MB groot zijn.
        last: last.map((c: any) => ({
          id: c.id, agentId: c.agent_id, type: c.type, status: c.status,
          preview: c.result ? JSON.stringify(c.result).slice(0, 600) : '',
          createdAt: new Date(c.created_at).getTime(),
        })),
        // SEC-002 interface-02: bij elk wachtend verzoek WIE het vroeg (naam van de klant + agent), zodat het scherm niet meer hard «Claude» schrijft.
        pending: pending.map((c: any) => ({ id: c.id, agentId: c.agent_id, agentName: c.agent_name, type: c.type, params: c.params, createdAt: new Date(c.created_at).getTime(), aanvrager: aanvragerUit(c) })),
        limits: store.AGENT_LIMITS,
      });
    }],

    // Eenmalige koppelcode (5 min, AGENT_LIMITS.pairingCodeTtlMin). Maximaal 5 per 10 minuten en 10 apparaten per gebruiker.
    'POST /api/owner/agents/pairing-code': [async (ctx: any) => {
      const auth = await ownerGate(ctx.event, ctx.body);
      if (!auth || 'errorCode' in auth) return denied(auth);
      // SEC-002 extensie-09: de code is het ENIGE geheim van de publieke inwisselroute (/agents/pair) en levert een apparaat in dit
      // account op. Vroeger kon elke klik (ook die van een AI met «Клік і введення») hem zonder bevestiging ophalen; nu altijd een
      // verse bevestiging van de mens (pad 'pairing-code' wordt nooit «onthouden», shared/stap-op-acties.ts).
      { const su = await stepUp(ctx, auth); if (su) return su; }
      if ((await store.countAgents(auth.user.id)) >= store.AGENT_LIMITS.agentsPerUser) return deps.fail('AGENT_LIMIT_REACHED', 409);
      // De ruimte van het nieuwe apparaat kiest de mens hier; 'technisch' (server/beheer) kan alleen de eigenaar met een actief technisch profiel.
      // Extensie 0.6: {ruimte:'technisch', doel:'extensie'} = het technische SLOT van de browserextensie. Dat mag iedereen met een lopende
      // technische activering in dit tabblad (niet alleen de eigenaar); de code werkt dan alleen voor een browser (alleen_platform, 0073).
      const body = deps.body(ctx.body);
      const extensieSlot = body.doel === 'extensie' && body.ruimte === 'technisch';
      // 20.10.2026: beide wegen zijn ondergeschikt aan de stand van de dienst «ai» in de technische gegevensruimte
      // (app.ruimte_dienst_stand, backend/ai-ruimte-poort.ts). Staat die op 'uit' of 'bevroren', dan bestaan er in de
      // technische ruimte geen apparaten en komt er dus ook geen nieuw slot bij; staat zij op 'gedeeld', dan gebruikt de
      // technische ruimte juist de PERSOONLIJKE apparaten en zou een nieuwe technische rij onzichtbaar blijven.
      const poort = extensieSlot
        ? ((await actieveActivatie(auth.user.id, String(body.tabContext ?? ''))) && (await aiTechnischToegestaan(auth.user.id, String(body.tabContext ?? '')))
          ? { ruimte: 'technisch' as const } : { fout: 'TECH_PROFIEL_VEREIST', status: 403 as const })
        : await aiVerbindingRuimte(auth.user, body);
      if ('fout' in poort) return deps.fail(poort.fout, poort.status);
      const code = pairingCode();
      const expiresAt = await store.createPairingCode(auth.user.id, sha256(code), poort.ruimte, extensieSlot ? 'browser' : null);
      if (!expiresAt) return deps.fail('PAIRING_CODE_RATE_LIMITED', 429);
      store.purgeOldPairingCodes().catch(() => undefined);
      await deps.audit(auth.user.id, 'owner.agent.pairing_code', 'success', { ruimte: poort.ruimte, ...(extensieSlot ? { doel: 'extensie' } : {}) });
      return deps.respond({ code, expiresAt: new Date(expiresAt).getTime(), ruimte: poort.ruimte });
    }],

    // Publiek (zie PUBLIEKE_ROUTES): de agent wisselt de koppelcode in voor een eigen token.
    // De code hoort bij precies één gebruiker; het nieuwe apparaat is daarmee alleen van die gebruiker.
    'POST /api/owner/agents/pair': [async (ctx: any) => {
      const body = deps.body(ctx.body);
      const code = normalizePairingCode(body.code);
      const platform = body.platform ? String(body.platform).slice(0, 40) : null;
      // Een code voor het technische slot van de extensie (alleen_platform 'browser') werkt niet voor een ander soort apparaat.
      const ingewisseld = code.length === 8 ? await store.consumePairingCode(sha256(code), platform) : null;
      if (!ingewisseld) return error('PAIRING_CODE_INVALID', 400);
      const { userId, ruimte } = ingewisseld;
      if ((await store.countAgents(userId)) >= store.AGENT_LIMITS.agentsPerUser) return error('AGENT_LIMIT_REACHED', 409);
      const token = randomToken(32);
      const name = String(body.name || 'Mijn apparaat').trim().slice(0, MAX_NAME) || 'Mijn apparaat';
      const capabilities = body.capabilities && typeof body.capabilities === 'object' ? body.capabilities as object : {};
      const pairingId = typeof body.pairingId === 'string' && PAIRING_ID.test(body.pairingId) ? body.pairingId : null;
      const version = typeof body.version === 'string' ? body.version.slice(0, 40) : null;
      // Een browserextensie begint voorzichtig: alleen lezen (snapshot) gaat direct; navigeren en handelen wachten op een klik.
      const policy = platform === 'browser' ? { autoApprove: [...BROWSER_DEFAULT_AUTO].sort() } : undefined;
      // Opdrachtsleutel (audit H3): de agent krijgt hem één keer; de server bewaart hem alleen verzegeld.
      const commandKey = newCommandKey();
      const tokenHash = sha256(token);
      // De ruimte komt van de koppelcode (door de mens gekozen op de site), nooit van het apparaat zelf.
      const agent = await store.createAgent(userId, name, platform, tokenHash, capabilities, policy, { pairingId, commandKeyEnc: sealCommandKey(commandKey, userId, tokenHash), version, ruimte });
      // Opnieuw koppelen trekt het vorige token van dezelfde installatie in (pairing_id; oude extensies: zelfde naam).
      // 0.6: alleen de vorige koppeling van HETZELFDE slot (ruimte) van deze installatie; het andere slot blijft.
      const replaced = await store.revokePreviousPairing(userId, agent.id, pairingId, name, platform, platform === 'browser' ? ruimte : null);
      for (const old of replaced) disconnectAgent(old);
      // Een nieuwe koppeling start met alleen lezen (30 dagen); meer geeft de gebruiker zelf (presets of per mogelijkheid).
      await grants.applyPreset(userId, 'pairing', agent.id, 'spostericach').catch(() => undefined);
      await auditToevoegen({ ownerId: userId, actorId: null, action: 'owner.agent.paired', result: 'success', details: { agentId: agent.id, name, platform, version, ruimte, replaced: replaced.length, replacedIds: replaced, pairingId: pairingId ? 'ja' : 'nee' } });
      // SEC-002 extensie-09: een koppelcode is het ENIGE geheim van deze publieke route. Elke nieuwe koppeling komt daarom als
      // beveiligingsmelding bij de mens zelf: een apparaat dat hij niet zelf koppelde (code afgelezen door een AI of meekijker) valt
      // zo meteen op, met de weg om het los te koppelen. De naam komt van het apparaat zelf en gaat dus tussen «» zonder opmaak.
      const veiligeNaam = name.replace(/[\u0000-\u001f\u007f<>]/g, ' ').slice(0, 60);
      await meld(userId, 'security',
        'Новий пристрій або браузер підключено до ШІ / Nieuw apparaat of browser gekoppeld voor AI',
        `«${veiligeNaam}» (${platform || 'невідома платформа / onbekend platform'}) щойно підключено за одноразовим кодом. Якщо це були не ви — негайно відключіть його: mcp → Агенти → Пристрої. / «${veiligeNaam}» is zojuist gekoppeld met een eenmalige code. Was u dit niet? Koppel het meteen los: mcp → Agenten → Apparaten.`,
        'https://mcp.tarasevych.com/agents#apparaten');
      // userId: voor de accountclaim (<meta name="mjn-account">): de extensie weigert opdrachten op een pagina van een ander account.
      // ruimte (0.6): in welk slot de extensie deze koppeling bewaart ('prive' | 'technisch').
      return json({ agentId: agent.id, userId, token, commandKey, ruimte, tokenExpiresAt: agent.token_expires_at ? new Date(agent.token_expires_at).getTime() : null });
    }],

    // De gebruiker zet een gekoppelde browser aan of uit voor AI-gebruik. Standaard uit na het koppelen.
    'POST /api/owner/agents/:id/browser-enabled': [async (ctx: any) => {
      const auth = await ownerGate(ctx.event, ctx.body);
      if (!auth || 'errorCode' in auth) return denied(auth);
      // Aanzetten = AI de browser laten besturen: step-up. Uitzetten kan altijd (veilige richting).
      if (deps.body(ctx.body).enabled === true) { const su = await stepUp(ctx, auth); if (su) return su; }
      const enabled = deps.body(ctx.body).enabled;
      if (typeof enabled !== 'boolean') return deps.fail('BROWSER_ENABLED_INVALID', 400);
      // Duur kiest de eigenaar: null = tot hij zelf uitzet (standaard), een aantal minuten = vaste termijn,
      // 'sessie' = alleen zolang er een ingelogde pagina van de site open is (oude, strengste stand).
      const raw = deps.body(ctx.body).duur;
      const duur: store.BrowserDuur = raw === undefined || raw === null ? null : raw === 'sessie' ? 'sessie'
        : (typeof raw === 'number' && Number.isInteger(raw) && raw >= 10 && raw <= store.BROWSER_MAX_MINUTEN) ? raw : 'ongeldig' as never;
      if ((duur as unknown) === 'ongeldig') return deps.fail('BROWSER_DUUR_INVALID', 400);
      const ok = await store.setBrowserEnabled(auth.user.id, ctx.params.id, enabled, duur);
      if (!ok) return deps.fail('AGENT_NOT_FOUND', 404);
      await deps.audit(auth.user.id, enabled ? 'owner.browser.enabled' : 'owner.browser.disabled', 'success', { agentId: ctx.params.id, ...(enabled ? { duur: duur ?? 'tot-uitzetten' } : {}) });
      return deps.respond({ ok: true, enabled, duur });
    }],

    // Elke paar minuten vanuit een ingelogde pagina van de site: houdt een door de gebruiker aangezette browser actief.
    // Zonder geldige sessie komt hier een 403 en verloopt de activering vanzelf (zie 0013).
    'POST /api/owner/agents/:id/heartbeat': [async (ctx: any) => {
      const auth = await sessionGateAny(ctx.event, ctx.body);
      if (!auth || 'errorCode' in auth) return denied(auth);
      const armed = await store.armBrowserAgent(auth.user.id, ctx.params.id);
      return deps.respond({ ok: true, armed });
    }],

    // Alles wat Claude en uw apparaten of browsers recent deden, als één lijst met stand en duur. Voedt het meldingencentrum op elke pagina (daarom een sessie op elke dienst, net als de heartbeat).
    // 22.10.2026 (sfeer, shared/meldingen-soorten.ts): elke regel draagt `sfeer` en de server levert ALLEEN de sfeer van dit tabblad —
    // persoonlijk tabblad → alleen wat de mens zelf aangaat; technisch tabblad → alleen beheer/uitrol/diagnose/SIEM/звірка (dezelfde
    // poort als de meldingen: meldingenLade). Zo komt «Дія на сайті: admin …» of «діагностика» nooit meer in de bel van de gebruiker.
    'POST /api/owner/agents/activity': [async (ctx: any) => {
      const auth = await sessionGateAny(ctx.event, ctx.body);
      if (!auth || 'errorCode' in auth) return denied(auth);
      const userId = auth.user.id;
      // 23.10 (integratie, stand H-EIND): vroeger de nieuwste 120 auditregels van ALLES en pas daarna de sfeer — ruis (46 × «owner.ruimte.geweigerd»
      // per paginalading) en de andere sfeer vulden het venster, en de technische acties vielen uit het paneel van de band. Nu eerst de lade,
      // dan in SQL ruis eruit en een voorfilter op de sfeer van DEZE lade; de JS-indeling hieronder blijft de beslissing.
      const lade = await meldingenLade(userId, { tabContext: deps.body(ctx.body).tabContext, rol: auth.user.role });
      const [commands, toolCalls, grants, audit] = await Promise.all([store.listRecentCommands(userId, 60), store.listToolCalls(userId, 40), listUserGrants(userId),
        auditLijst({ ownerId: userId, van: Date.now() - 3 * 86_400_000, limit: 200, nietActie: SITE_RUIS.source, sfeer: { technisch: lade.ruimte === 'technisch', actieRe: TECHNISCHE_ACTIE.source } }).then((r) => r.items).catch(() => [])]);
      const ms = (v: unknown) => (v ? new Date(v as string).getTime() : null);
      const alles = [
        ...commands.map((r: any) => ({ id: `cmd:${r.id}`, source: r.platform === 'browser' ? 'browser' : 'agent', platform: r.platform || '', kind: 'command', type: r.type, subject: r.agent_name, status: r.status, createdAt: ms(r.created_at), finishedAt: ms(r.finished_at), ruimte: ruimteOf(r.ruimte), ...(r.pad ? { doel: String(r.pad) } : {}), ...(r.fout && r.status === 'failed' ? { reden: String(r.fout) } : {}) })),
        ...toolCalls.map((r: any) => ({ id: `tool:${r.id}`, source: aiBron({ agent: r.agent, client: aanvragerNaam(r) }), kind: 'tool', type: r.tool, subject: aanvragerNaam(r), status: r.status, createdAt: ms(r.created_at), finishedAt: ms(r.finished_at), ...(ALLEEN_BEHEER_HULPMIDDELEN.has(String(r.tool)) ? { ruimte: 'technisch' as const } : {}) })),
        ...grants.map((g: any) => ({ id: `grant:${g.id}`, source: aiBron({ agent: g.agent, client: g.clientName }), kind: 'grant', type: 'grant', subject: g.clientName, status: 'active', createdAt: g.createdAt, finishedAt: null })),
        ...siteEventsFromAudit(audit),
      ].map((e) => ({ ...e, sfeer: sfeerVanActiviteit(e) }));
      const events = activiteitenVanSfeer(alles, lade.ruimte).map((e) => { const { ruimte: _r, ...rest } = e as typeof e & { ruimte?: unknown }; return rest; }).sort((x, y) => Number(y.createdAt) - Number(x.createdAt)).slice(0, 140);
      return deps.respond({ events, now: Date.now(), sfeer: lade.ruimte });
    }],

    // Pagina /agents: alles wat niet al in agents/list zit, in één verzoek: OAuth-verbindingen (ook ingetrokken/verlopen, 90 dagen),
    // losgekoppelde apparaten (90 dagen) en per apparaat de geldige toestemmingen. Alleen bij openen en na een actie, niet in een lus.
    'POST /api/owner/agents/overzicht': [async (ctx: any) => {
      const auth = await ownerGate(ctx.event, ctx.body);
      if (!auth || 'errorCode' in auth) return denied(auth);
      const userId = auth.user.id;
      const [oauth, weg, lijst] = await Promise.all([listUserGrantHistory(userId), store.listRevokedAgents(userId), grants.listGrants(userId)]);
      const ms = (v: Date | null | undefined) => (v ? new Date(v).getTime() : null);
      const nu = Date.now();
      const tellers: Record<string, { actief: number; altijd: number; eersteEinde: number | null }> = {};
      for (const g of lijst) {
        // TERMIJN-001: expires_at NULL = zonder einde; telt als actief en geeft geen «eerste einde».
        const eind = g.expires_at ? new Date(g.expires_at).getTime() : null;
        if (g.revoked_at || (eind !== null && eind <= nu)) continue;
        const t = (tellers[g.agent_id] ??= { actief: 0, altijd: 0, eersteEinde: null });
        t.actief += 1; if (g.always) t.altijd += 1;
        if (eind !== null) t.eersteEinde = t.eersteEinde === null ? eind : Math.min(t.eersteEinde, eind);
      }
      return deps.respond({
        oauth,
        losgekoppeld: weg.map((a) => ({ id: a.id, name: a.name, platform: a.platform, version: a.agent_version, createdAt: ms(a.created_at), revokedAt: ms(a.revoked_at), lastSeenAt: ms(a.last_seen_at), reason: a.revoke_reason || 'user', pairingId: a.pairing_id ? `${String(a.pairing_id).slice(0, 6)}…` : null })),
        toestemmingen: tellers,
        mcpUrl: MCP_URL,
        now: nu,
      });
    }],

    // Journaal op /agents: één tijdlijn uit app.audit met alleen gebeurtenissen rond agents (tokens, apparaten, extensie, toestemmingen,
    // AI aan/uit, noodstop), plus verlopen toestemmingen/verbindingen (die schrijven zelf geen auditregel). Filters: soort en onderwerp.
    'POST /api/owner/agents/journaal': [async (ctx: any) => {
      const auth = await ownerGate(ctx.event, ctx.body);
      if (!auth || 'errorCode' in auth) return denied(auth);
      const userId = auth.user.id;
      const b = deps.body(ctx.body);
      const soort = typeof b.soort === 'string' && JOURNAAL_SOORTEN.includes(b.soort as JournaalSoort) ? b.soort as JournaalSoort : '';
      const onderwerp = typeof b.onderwerp === 'string' ? b.onderwerp.slice(0, 80) : '';
      const voor = typeof b.voor === 'string' && /^\d{1,19}$/.test(b.voor) ? b.voor : undefined;
      const limit = Math.max(5, Math.min(100, Number(b.limit) || 50));
      const acties = Object.keys(JOURNAAL_ACTIES).filter((a) => !soort || JOURNAAL_ACTIES[a] === soort);
      const [audit, namen, alle, oauth] = await Promise.all([
        auditLijst({ ownerId: userId, acties, voor, limit: onderwerp ? 300 : limit }),
        store.journaalNamen(userId),
        voor || (soort && soort !== 'toestemming') ? Promise.resolve([]) : grants.listGrants(userId, { includeInactive: true }),
        voor || (soort && soort !== 'ai') ? Promise.resolve([]) : listUserGrantHistory(userId),
      ]);
      const nu = Date.now();
      let items = audit.items.map((r) => journaalItem(r, namen));
      if (!voor) {
        // Verlopen (niet ingetrokken) in de laatste 90 dagen: als gebeurtenis op het moment van verlopen.
        for (const g of alle) {
          if (!g.expires_at) continue; // zonder einde verloopt nooit
          const eind = new Date(g.expires_at).getTime();
          if (g.revoked_at || eind > nu || eind < nu - 90 * 86_400_000) continue;
          const a = namen.agents.get(g.agent_id);
          items.push({ id: `verlopen:${g.id}`, at: eind, actie: 'ai_grant_expired', soort: 'toestemming', resultaat: 'ok', onderwerp: { id: g.agent_id, naam: a?.name ?? '', soort: 'apparaat', platform: a?.platform ?? null }, details: { grantId: g.id, capability: g.capability, always: g.always, preset: g.preset }, ipHash: null, apparaat: null, dienst: null });
        }
        for (const g of oauth) {
          if (g.status !== 'expired' || g.expiresAt === null || g.expiresAt < nu - 90 * 86_400_000) continue;
          items.push({ id: `verlopen-oauth:${g.id}`, at: g.expiresAt, actie: 'owner.mcp.grant.expired', soort: 'ai', resultaat: 'ok', onderwerp: { id: g.id, naam: g.clientName, soort: 'ai', platform: null }, details: { grantId: g.id, clientName: g.clientName, scope: g.scope }, ipHash: null, apparaat: null, dienst: null });
        }
      }
      if (onderwerp) items = items.filter((x) => x.onderwerp?.id === onderwerp);
      items.sort((x, y) => y.at - x.at);
      return deps.respond({ items: items.slice(0, limit), nextCursor: audit.nextCursor ?? null, soorten: JOURNAAL_SOORTEN, now: nu });
    }],

    // Welke opdrachttypes direct mogen (zonder klik). Schrijven, uitvoeren, Docker-beheer, klikken en typen kunnen nooit automatisch.
    'POST /api/owner/agents/:id/policy': [async (ctx: any) => {
      const auth = await ownerGate(ctx.event, ctx.body);
      if (!auth || 'errorCode' in auth) return denied(auth);
      const agent = await store.getAgent(auth.user.id, ctx.params.id);
      if (!agent) return deps.fail('AGENT_NOT_FOUND', 404);
      const body = deps.body(ctx.body);
      const asked = body.autoApprove;
      if (!Array.isArray(asked) || asked.length > 30 || asked.some((v) => typeof v !== 'string')) return deps.fail('POLICY_INVALID', 400);
      const browser = agent.platform === 'browser';
      const allowed: readonly string[] = browser ? AUTO_APPROVABLE_BROWSER : AUTO_APPROVABLE_MACHINE;
      if (asked.some((v: string) => !allowed.includes(v))) return deps.fail('POLICY_TYPE_NOT_ALLOWED', 400);
      // Alleen browseragents: welke mogelijkheden AAN staan. Automatisch goedkeuren kan alleen voor wat ook aan staat.
      let enabled: string[] | undefined;
      if (browser && body.enabled !== undefined) {
        if (!Array.isArray(body.enabled) || body.enabled.length > 30 || body.enabled.some((v) => !(BROWSER_TYPES as readonly string[]).includes(String(v)))) return deps.fail('POLICY_CAPABILITY_UNKNOWN', 400);
        enabled = [...new Set(body.enabled as string[])].sort();
      } else if (!browser && body.enabled !== undefined) return deps.fail('POLICY_INVALID', 400);
      const autoApprove = [...new Set(asked as string[])].filter((t) => !browser || (enabled ?? enabledTypes(agent.policy)).includes(t)).sort();
      await store.setAgentPolicy(auth.user.id, agent.id, autoApprove, enabled);
      await deps.audit(auth.user.id, 'owner.agent.policy', 'success', { agentId: agent.id, autoApprove, ...(enabled ? { enabled } : {}) });
      return deps.respond({ ok: true, policy: { autoApprove, ...(browser ? { enabled: enabled ?? enabledTypes(agent.policy) } : {}) } });
    }],

    // Publiek (zie PUBLIEKE_ROUTES): de extensie vraagt met haar eigen token wat de gebruiker heeft aangezet, zodat het popupvenster
    // kan uitleggen wat er nog moet gebeuren (aanzetten, of inloggen op de site). Geeft geen gegevens van de gebruiker terug.
    // GET met het token in de Authorization-header: het is een leesactie, dus de CSRF-controle (alleen voor wijzigende methoden) is hier terecht
    // niet van toepassing, terwijl de service worker van een extensie bij POST altijd een chrome-extension://-Origin meestuurt (zie server/start.ts).
    // De POST-variant (token in de body) blijft bestaan voor oudere extensies.
    'GET /api/owner/agents/self': [async (ctx: any) => {
      const h = (ctx.event?.headers || {}) as Record<string, string>;
      const raw = Object.entries(h).find(([k]) => k.toLowerCase() === 'authorization')?.[1] ?? '';
      return agentSelf(String(raw).replace(/^Bearer\s+/i, '').trim());
    }],
    'POST /api/owner/agents/self': [async (ctx: any) => agentSelf(String(deps.body(ctx.body).token ?? ''))],

    // Publiek (zie PUBLIEKE_ROUTES): eenmalig WebSocket-ticket (60 s) in ruil voor het agenttoken in de Authorization-header.
    // Zo gaat het langlevende token nooit over het WebSocket-kanaal of in een URL; het ticket werkt één keer.
    'GET /api/owner/agents/ws-ticket': [async (ctx: any) => {
      const token = bearerOf(ctx);
      if (token.length < 20 || token.length > 200) return error('TOKEN_INVALID', 401);
      const agent = await store.findAgentByTokenHash(sha256(token));
      if (!agent) return error('TOKEN_INVALID', 401);
      const limit = await rateLimit(`ws-ticket:${agent.id}`, 30, 60);
      if (!limit.ok) return error('RATE_LIMITED', 429);
      return json(issueWsTicket(agent.id));
    }],

    // Publiek (zie PUBLIEKE_ROUTES): «Додатки» — de agent haalt met zijn eigen token EENMAAL de inhoud van een ticket op (bestanden van
    // een uitrol, of een geheim dat de eigenaar typte). Alleen een ticket dat voor precies deze agent gemaakt is; daarna is het weg.
    'POST /api/owner/agents/overdracht': [async (ctx: any) => {
      const token = bearerOf(ctx);
      if (token.length < 20 || token.length > 200) return error('TOKEN_INVALID', 401);
      const agent = await store.findAgentByTokenHash(sha256(token));
      if (!agent) return error('TOKEN_INVALID', 401);
      const limit = await rateLimit(`overdracht:${agent.id}`, 60, 60);
      if (!limit.ok) return error('RATE_LIMITED', 429);
      // LAI-CON-001: de browserextensie mag ALLEEN tickets van de soort 'lokale-ai' ophalen (tekst voor browser_local_ai);
      // bundels en geheimen blijven voor pc-agents. Andere agents nooit 'lokale-ai'.
      const ticketId = String(deps.body(ctx.body).ticket ?? '');
      // UPD-003: een browser die om een bundel of geheim vraagt, krijgt 401 zonder dat het ticket opgebruikt wordt (zoals vóór #137) —
      // anders kon elke extensie met een geldig token het eenmalige ticket van een pc-agent onbruikbaar maken.
      // Розширення, що просить чужий пакет чи секрет, отримує 401, а квиток лишається живим для свого агента.
      if (agent.platform === 'browser' && ticketSoort(ticketId) !== 'lokale-ai') return error('TOKEN_INVALID', 401);
      const inhoud = haalTicket(agent.id, ticketId, agent.platform === 'browser' ? ['lokale-ai'] : ['bundel', 'geheim']);
      if (!inhoud) return error('TICKET_ONGELDIG', 404);
      return json(inhoud);
    }],

    // «Додатки»: geheimen die een AI vroeg (app_secret_request). De eigenaar ziet ze hier en typt de waarde zelf; die gaat via een
    // eenmalig ticket rechtstreeks naar het apparaat en komt nooit in de database, het journaal of de chat.
    // «Додатки»: één overzicht van alle apparaten met apps (parallel), voor de pagina mcp.*/apps. Per apparaat de apps of een
    // foutcode (NO_GRANT → de pagina toont een knop om toestemming te geven). Leest alleen; niets wordt gewijzigd.
    'POST /api/owner/apps/overzicht': [async (ctx: any) => {
      const auth = await ownerGate(ctx.event, ctx.body);
      if (!auth || 'errorCode' in auth) return denied(auth);
      const limit = await rateLimit(`apps-overzicht:${auth.user.id}`, 30, 60);
      if (!limit.ok) return deps.fail('RATE_LIMITED', 429);
      const lijst = (await store.listAgents(auth.user.id)).filter((a) => a.platform !== 'browser');
      const apparaten = await Promise.all(lijst.map(async (a) => {
        const caps = (a.capabilities ?? {}) as { apps?: unknown; version?: unknown };
        const basis = { id: a.id, name: a.name, platform: a.platform, online: agentOnline(a.id), apps: caps.apps === true, version: a.agent_version ?? (typeof caps.version === 'string' ? caps.version : null) };
        if (!basis.apps || !basis.online) return basis;
        try {
          const { command } = await submitCommand(a, auth.user.id, 'apps.list', {}, { aanvrager: SITE_AANVRAGER });
          const klaar = (await waitForCommand(auth.user.id, command.id, 20_000)) ?? command;
          if (klaar.status === 'succeeded') {
            return { ...basis, lijst: schoonAppLijst((klaar.result?.data as { apps?: unknown[] } | undefined)?.apps) };
          }
          return { ...basis, fout: klaar.status === 'pending_approval' ? 'WACHT_OP_GOEDKEURING' : String(klaar.result?.error ?? klaar.status).slice(0, 200) };
        } catch (err) { if (err instanceof CommandRefused) return { ...basis, fout: err.code }; throw err; }
      }));
      return deps.respond({ apparaten, at: Date.now() });
    }],

    'POST /api/owner/apps/geheimen': [async (ctx: any) => {
      const auth = await ownerGate(ctx.event, ctx.body);
      if (!auth || 'errorCode' in auth) return denied(auth);
      return deps.respond({ verzoeken: geheimVerzoekenVan(auth.user.id).map(verzoekPubliek) });
    }],
    'POST /api/owner/apps/geheimen/:id': [async (ctx: any) => {
      const auth = await ownerGate(ctx.event, ctx.body);
      if (!auth || 'errorCode' in auth) return denied(auth);
      const v = geheimVerzoek(auth.user.id, String(ctx.params.id));
      return v ? deps.respond({ verzoek: verzoekPubliek(v) }) : deps.fail('VERZOEK_ONBEKEND', 404);
    }],
    'POST /api/owner/apps/geheimen/:id/invullen': [async (ctx: any) => {
      const auth = await ownerGate(ctx.event, ctx.body);
      if (!auth || 'errorCode' in auth) return denied(auth);
      const v = geheimVerzoek(auth.user.id, String(ctx.params.id));
      if (!v) return deps.fail('VERZOEK_ONBEKEND', 404);
      if (v.status !== 'open') return deps.fail(v.status === 'verlopen' ? 'VERZOEK_VERLOPEN' : 'VERZOEK_AL_INGEVULD', 409);
      const waarde = deps.body(ctx.body).waarde;
      if (typeof waarde !== 'string' || !waarde || waarde.length > 8192 || /[\r\n\0]/.test(waarde)) return deps.fail('WAARDE_ONGELDIG', 400);
      // Een geheim naar een apparaat sturen is een gevoelige handeling: recente bevestiging (step-up) zoals bij goedkeuren.
      const su = await stepUp(ctx, auth); if (su) return su;
      const agent = await store.getAgent(auth.user.id, v.agentId);
      if (!agent || !agentOnline(agent.id)) return deps.fail('AGENT_OFFLINE', 409);
      const ticket = maakTicket(agent.id, auth.user.id, 'geheim', { key: v.sleutel, value: waarde });
      let command;
      try {
        ({ command } = await submitCommand(agent, auth.user.id, 'apps.secret.set', { name: v.app, key: v.sleutel, ticket }, { aanvrager: SITE_AANVRAGER }));
      } catch (err) { vergeetTicket(ticket); const r = refused(err); if (r) return r; throw err; }
      // De eigenaar typte de waarde zelf en bevestigde met step-up: dat IS de goedkeuring van deze ene opdracht.
      if (command.status === 'pending_approval') command = (await approveCommand(auth.user.id, command.id)) ?? command;
      const klaar = (await waitForCommand(auth.user.id, command.id, 20_000)) ?? command;
      if (klaar.status === 'succeeded') { v.status = 'ingevuld'; v.commandId = command.id; }
      await deps.audit(auth.user.id, 'owner.app.geheim', klaar.status === 'succeeded' ? 'success' : 'failure', { agentId: agent.id, app: v.app, variabele: v.sleutel, commandId: command.id });
      return deps.respond({ status: klaar.status, verzoek: verzoekPubliek(v), fout: klaar.status === 'succeeded' ? null : String(klaar.result?.error ?? klaar.status).slice(0, 300) });
    }],

    // Publiek: de extensie levert haar diagnosebuffer (≤ 200 items) aan; versleuteld per gebruiker bewaard, 90 dagen.
    'POST /api/owner/agents/diagnostics/archive': [async (ctx: any) => {
      const token = bearerOf(ctx) || String(deps.body(ctx.body).token ?? '');
      const agent = token.length >= 20 && token.length <= 200 ? await store.findAgentByTokenHash(sha256(token)) : null;
      if (!agent || agent.platform !== 'browser') return error('TOKEN_INVALID', 401);
      const limit = await rateLimit(`diag-archief:${agent.id}`, 12, 3600);
      if (!limit.ok) return error('RATE_LIMITED', 429);
      const entries = deps.body(ctx.body).entries;
      if (!Array.isArray(entries) || entries.length > 200) return error('ENTRIES_INVALID', 400);
      try { return json(await archiveDiagnostics(agent.user_id, agent.id, entries)); }
      catch (err) { return error((err as Error).message || 'ARCHIVE_FAILED', 400); }
    }],

    // ---- toestemmingen (grants), presets, 'altijd', noodstop, blokkeren ----
    'POST /api/owner/ai/grants/list': [async (ctx: any) => {
      const auth = await ownerGate(ctx.event, ctx.body);
      if (!auth || 'errorCode' in auth) return denied(auth);
      const userId = auth.user.id;
      const [settings, list, agents] = await Promise.all([grants.getSettings(userId), grants.listGrants(userId, { includeInactive: !!deps.body(ctx.body).history }), store.listAgents(userId)]);
      return deps.respond({
        settings: { capabilities: settings.capabilities, epoch: settings.epoch, blocked: !!settings.blocked_at },
        grants: list.map((g) => ({ id: g.id, agentId: g.agent_id, capability: g.capability, domains: g.scope?.domains ?? [], always: g.always, preset: g.preset,
          grantedAt: new Date(g.granted_at).getTime(), expiresAt: g.expires_at ? new Date(g.expires_at).getTime() : null, termijn: g.termijn ?? null, revokedAt: g.revoked_at ? new Date(g.revoked_at).getTime() : null })),
        agents: agents.map((a) => ({ id: a.id, name: a.name, platform: a.platform, online: agentOnline(a.id), version: a.agent_version ?? null,
          lastSeenAt: a.last_seen_at ? new Date(a.last_seen_at).getTime() : null, tokenExpiresAt: a.token_expires_at ? new Date(a.token_expires_at).getTime() : null })),
        catalog: { capabilities: grants.CAPABILITIES.filter((c) => !grants.isProactiefCapability(c)), destructive: [...grants.DESTRUCTIVE], presets: grants.PRESETS, limits: grants.GRANT_LIMITS, termijnen: grants.GRANT_LIMITS.termijnen },
      });
    }],
    'POST /api/owner/ai/grants/add': [async (ctx: any) => {
      const auth = await ownerGate(ctx.event, ctx.body);
      if (!auth || 'errorCode' in auth) return denied(auth);
      const b = deps.body(ctx.body);
      const list = Array.isArray(b.grants) ? b.grants as any[] : [b];
      if (!list.length || list.length > 20) return deps.fail('GRANTS_INVALID', 400);
      // TERMIJN-001: de mens kiest de termijn (1/7/30/90 dagen of «Завжди» = zonder einde); geen verborgen vervaldatum.
      // SEC-002 extensie-02 (na de toets g10a-2): ELK nieuw AI-recht vraagt een verse bevestiging van de mens — ook machine.read of
      // browser.read. Vroeger alleen «altijd»/destructief: een AI met «Клік і введення» gaf zichzelf zo leesrechten op de pc met één
      // (script)klik. Het pad /ai/grants/… wordt nooit «onthouden» (actieVoorPad = 'onbekend').
      { const su = await stepUp(ctx, auth); if (su) return su; }
      try {
        const out = await grants.addGrants(auth.user.id, auth.user.id, list.map((g) => ({ agentId: String(g.agentId || ''), capability: g.capability, domains: g.domains, always: g.always === true, ...(g.termijn !== undefined ? { termijn: g.termijn } : {}), minutes: g.minutes == null ? undefined : Number(g.minutes) })).filter((g) => !grants.isProactiefCapability(g.capability)), { steppedUp: true });
        return deps.respond({ ok: true, epoch: out.epoch, ids: out.grants.map((g) => g.id) });
      } catch (err) { return deps.fail((err as Error).message, 400); }
    }],
    'POST /api/owner/ai/grants/preset': [async (ctx: any) => {
      const auth = await ownerGate(ctx.event, ctx.body);
      if (!auth || 'errorCode' in auth) return denied(auth);
      const b = deps.body(ctx.body);
      const preset = String(b.preset || '') as grants.PresetId;
      if (!grants.PRESETS[preset]) return deps.fail('PRESET_INVALID', 400);
      // SEC-002 extensie-02 (g10a-2): elke set geeft rechten (ook «Спостерігач»: lezen op pc en browser) → altijd een verse bevestiging.
      { const su = await stepUp(ctx, auth); if (su) return su; }
      try {
        const out = await grants.applyPreset(auth.user.id, auth.user.id, String(b.agentId || ''), preset, { minutes: b.minutes == null ? undefined : Number(b.minutes), domains: b.domains, replace: b.replace !== false });
        return deps.respond({ ok: true, epoch: out.epoch });
      } catch (err) { return deps.fail((err as Error).message, 400); }
    }],
    'POST /api/owner/ai/grants/revoke': [async (ctx: any) => {
      const auth = await ownerGate(ctx.event, ctx.body);
      if (!auth || 'errorCode' in auth) return denied(auth);
      const b = deps.body(ctx.body);
      if (!b.grantId && !b.agentId && !b.capability && b.all !== true) return deps.fail('REVOKE_TARGET_REQUIRED', 400);
      const out = await grants.revokeGrants(auth.user.id, auth.user.id, { grantId: b.grantId ? String(b.grantId) : undefined, agentId: b.agentId ? String(b.agentId) : undefined, capability: grants.isCapability(b.capability) ? b.capability : undefined, reason: 'ui' });
      return deps.respond({ ok: true, epoch: out.epoch, revoked: out.revoked.length });
    }],
    'POST /api/owner/ai/settings': [async (ctx: any) => {
      const auth = await ownerGate(ctx.event, ctx.body);
      if (!auth || 'errorCode' in auth) return denied(auth);
      const changes = deps.body(ctx.body).capabilities;
      if (!changes || typeof changes !== 'object') return deps.fail('SETTINGS_INVALID', 400);
      // Iets AANzetten in het plafond = step-up; uitzetten mag altijd.
      if (Object.values(changes as Record<string, unknown>).some((v) => v === true)) { const su = await stepUp(ctx, auth); if (su) return su; }
      try { return deps.respond({ ok: true, ...(await grants.setCapabilityCeiling(auth.user.id, auth.user.id, changes as never)) }); }
      catch (err) { return deps.fail((err as Error).message, 400); }
    }],
    // Noodstop 'Стоп': geen step-up (stoppen moet altijd en meteen kunnen).
    'POST /api/owner/ai/stop': [async (ctx: any) => {
      const auth = await sessionGateAny(ctx.event, ctx.body);
      if (!auth || 'errorCode' in auth) return denied(auth);
      return deps.respond({ ok: true, ...(await grants.stopAll(auth.user.id, auth.user.id)) });
    }],
    // Eigenaar blokkeert de AI-toegang van een account (alle tokens + grants in één transactie, daarna verbindingen dicht).
    'POST /api/owner/ai/block': [async (ctx: any) => {
      const auth = await ownerGate(ctx.event, ctx.body);
      if (!auth || 'errorCode' in auth || !isOwner(auth)) return denied(auth);
      const su = await stepUp(ctx, auth); if (su) return su;
      const b = deps.body(ctx.body);
      const target = String(b.userId || '');
      if (!target) return deps.fail('USER_REQUIRED', 400);
      if (b.unblock === true) return deps.respond({ ok: true, ...(await grants.unblockUser(target, auth.user.id)) });
      return deps.respond({ ok: true, ...(await grants.blockUser(target, auth.user.id, String(b.reason || 'owner'))) });
    }],

    'POST /api/owner/agents/:id/revoke': [async (ctx: any) => {
      const auth = await ownerGate(ctx.event, ctx.body);
      if (!auth || 'errorCode' in auth) return denied(auth);
      const agent = await store.getAgent(auth.user.id, ctx.params.id);
      const ok = await store.revokeAgent(auth.user.id, ctx.params.id);
      if (ok) { disconnectAgent(ctx.params.id); await deps.audit(auth.user.id, 'owner.agent.revoked', 'success', { agentId: ctx.params.id, name: agent?.name ?? '', platform: agent?.platform ?? null, version: agent?.agent_version ?? null, reason: 'user' }); }
      return deps.respond({ ok, revokedAt: ok ? Date.now() : null });
    }],

    // Opruimen van de groep «Відключені й перевстановлені» (+ apparaten > 7 dagen niet verbonden): de rijen weg, één journaalregel met de namen.
    'POST /api/owner/agents/opruimen': [async (ctx: any) => {
      const auth = await ownerGate(ctx.event, ctx.body);
      if (!auth || 'errorCode' in auth) return denied(auth);
      const weg = await store.opruimenAgents(auth.user.id, 7);
      for (const a of weg) disconnectAgent(a.id);
      if (weg.length) await deps.audit(auth.user.id, 'owner.agent.opgeruimd', 'success', { aantal: weg.length, losgekoppeld: weg.filter((a) => a.revoked).length, verouderd: weg.filter((a) => !a.revoked).length, namen: weg.slice(0, 50).map((a) => a.name), dagen: 7 });
      return deps.respond({ ok: true, aantal: weg.length, losgekoppeld: weg.filter((a) => a.revoked).length, verouderd: weg.filter((a) => !a.revoked).length });
    }],

    // Opdracht voor een agent (bijv. vanuit de UI of een ander onderdeel van de app).
    'POST /api/owner/agents/:id/command': [async (ctx: any) => {
      const auth = await ownerGate(ctx.event, ctx.body);
      if (!auth || 'errorCode' in auth) return denied(auth);
      const agent = await store.getAgent(auth.user.id, ctx.params.id);
      if (!agent) return deps.fail('AGENT_NOT_FOUND', 404);
      const body = deps.body(ctx.body);
      const type = String(body.type ?? '');
      if (!(COMMAND_TYPES as readonly string[]).includes(type)) return deps.fail('COMMAND_TYPE_UNKNOWN', 400);
      const params = body.params && typeof body.params === 'object' ? body.params as object : {};
      if (Buffer.byteLength(JSON.stringify(params)) > MAX_PARAM_BYTES) return deps.fail('COMMAND_PARAMS_TOO_LARGE', 413);
      // «Додатки»: een geheime waarde of de bestanden van een uitrol horen nooit in een bewaarde opdracht (alleen via een eenmalig ticket).
      // Daarom kunnen apps.secret.set (formulier «Додатки») en apps.deploy (hulpmiddel app_deploy) hier niet.
      if (type === 'apps.secret.set' || type === 'apps.deploy') return deps.fail('ALLEEN_VIA_EIGEN_ROUTE', 400);
      if (!agentOnline(agent.id)) return deps.fail('AGENT_OFFLINE', 409);
      if (type.startsWith('browser.') && !(await store.browserActive(agent.id))) return deps.fail('BROWSER_NOT_ACTIVE', 409);
      let command, auto;
      try { ({ command, auto } = await submitCommand(agent, auth.user.id, type, params, { aanvrager: SITE_AANVRAGER })); }
      catch (err) { const r = refused(err); if (r) return r; throw err; }
      await deps.audit(auth.user.id, 'owner.agent.command', 'success', { agentId: agent.id, commandId: command.id, type, auto });
      return deps.respond({ command });
    }],

    'POST /api/owner/agents/:id/commands': [async (ctx: any) => {
      const auth = await ownerGate(ctx.event, ctx.body);
      if (!auth || 'errorCode' in auth) return denied(auth);
      return deps.respond({ commands: await store.listCommands(auth.user.id, ctx.params.id) });
    }],

    'POST /api/owner/agents/commands/:id/approve': [async (ctx: any) => {
      const auth = await ownerGate(ctx.event, ctx.body);
      if (!auth || 'errorCode' in auth) return denied(auth);
      // Verse goedkeuring van een (destructieve) opdracht: step-up van ten hoogste 5 minuten oud (audit C2).
      const su = await stepUp(ctx, auth); if (su) return su;
      const command = await approveCommand(auth.user.id, ctx.params.id);
      if (!command) return deps.fail('COMMAND_NOT_PENDING', 409);
      if (command.status === 'failed') return deps.respond({ command, error: 'NOT_DISPATCHED' });
      await deps.audit(auth.user.id, 'owner.agent.command.approved', 'success', { commandId: command.id, type: command.type });
      return deps.respond({ command });
    }],

    'POST /api/owner/agents/commands/:id/reject': [async (ctx: any) => {
      const auth = await ownerGate(ctx.event, ctx.body);
      if (!auth || 'errorCode' in auth) return denied(auth);
      const command = await rejectCommand(auth.user.id, ctx.params.id);
      if (!command) return deps.fail('COMMAND_NOT_PENDING', 409);
      await deps.audit(auth.user.id, 'owner.agent.command.rejected', 'success', { commandId: command.id, type: command.type });
      return deps.respond({ command });
    }],

    // Chat op ai.*: sleutel (BYOK) uit de kluis, hulpmiddelen voor eigen apparaten. De client stuurt alleen platte tekst.
    'POST /api/owner/agents/chat/status': [async (ctx: any) => {
      const auth = await ownerGate(ctx.event, ctx.body);
      if (!auth || 'errorCode' in auth) return denied(auth);
      const [key, tools, agents] = await Promise.all([defaultChatDeps.getApiKey(auth.user.id), listTools(auth.user.id), store.listAgents(auth.user.id)]);
      return deps.respond({
        hasKey: !!key, tools: tools.map((t) => t.name),
        machines: { total: agents.length, online: agents.filter((a) => agentOnline(a.id)).length },
      });
    }],

    'POST /api/owner/agents/chat': [async (ctx: any) => {
      const auth = await ownerGate(ctx.event, ctx.body);
      if (!auth || 'errorCode' in auth) return denied(auth);
      // Elk verzoek kost de gebruiker tokens op zijn eigen sleutel; begrens per gebruiker.
      const limit = await rateLimit(`chat:${auth.user.id}`, 20, 60);
      if (!limit.ok) return deps.fail('CHAT_RATE_LIMITED', 429);
      const messages = sanitizeHistory(deps.body(ctx.body).messages);
      if (!messages.length || messages[messages.length - 1].role !== 'user') return deps.fail('CHAT_LAST_MESSAGE_MUST_BE_USER', 400);
      const out = await runChat(defaultChatDeps, auth.user.id, messages);
      if ('error' in out) {
        await deps.audit(auth.user.id, 'owner.agent.chat', 'failure', { error: out.error });
        return out.error === 'no_api_key' ? deps.fail('CHAT_NO_API_KEY', 409) : deps.fail(`CHAT_PROVIDER_ERROR_${out.status}`, 502);
      }
      await deps.audit(auth.user.id, 'owner.agent.chat', 'success', { steps: out.steps.map((s) => s.tool) });
      return deps.respond(out);
    }],

    // AI-tools (MCP-formaat) van de ingelogde gebruiker. Voor het AI-werkruimtescherm van de site.
    'POST /api/owner/agents/tools/list': [async (ctx: any) => {
      const auth = await ownerGate(ctx.event, ctx.body);
      if (!auth || 'errorCode' in auth) return denied(auth);
      return deps.respond({ tools: await listTools(auth.user.id) });
    }],

    'POST /api/owner/agents/tools/call': [async (ctx: any) => {
      const auth = await ownerGate(ctx.event, ctx.body);
      if (!auth || 'errorCode' in auth) return denied(auth);
      const body = deps.body(ctx.body);
      const name = String(body.name ?? '');
      // De ingelogde mens zelf (geen AI): het AI-beleid geldt hier niet, de gewone instellingen wel.
      const result = await callTool(auth.user.id, name, body.arguments && typeof body.arguments === 'object' ? body.arguments : {}, { eigenaarZelf: true });
      await deps.audit(auth.user.id, 'owner.agent.tool', result.isError ? 'failure' : 'success', { tool: name });
      return deps.respond(result);
    }],
  };
}
