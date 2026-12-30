// Centrale toegangspoort (beveiliging fase 2).
//
// 1) requireAuth({ service, status, perm }): middleware die een geldige sessie eist (via de sessiecontrole die
//    backend/index.ts registreert), optioneel status 'approved' en een recht uit backend/rbac.ts. Zet ctx.user.
// 2) PUBLIEKE_ROUTES: expliciete allowlist van routes die zonder sessie mogen slagen, met reden.
// 3) Vangnet in de router (poortNaVerzoek): een route buiten de allowlist die een verzoek ZONDER gecontroleerde
//    referentie toch met 2xx beantwoordt, is een vergeten controle. Audit-fix 8: "gecontroleerd" = in dit verzoek
//    heeft een sessiecontrole zetGebruiker()/sessieGeverifieerd() aangeroepen (of een API-token is geldig bevonden);
//    alleen een Cookie- of Authorization-kop meesturen telt niet meer.
//    Standaard wordt dat gemeld ([auth-poort] + app.rls_audit, actie 'anoniem-2xx'); met AUTH_POORT_AFDWINGEN=1
//    wordt het antwoord vervangen door 401. tests/eenheid/routes.test.ts faalt op elke zulke route.
import type { LambdaEvent, RouterContext, RouterMiddleware, RouterResponse } from './router';
import { error } from './router';
import { isSessieGeverifieerd, sessieGeverifieerd } from './context';
import { schakelaarAan } from './schakelaars';
import { telPoort401 } from './antwoord-teller';

/** Routes die zonder sessie mogen slagen (patroon zoals in de routetabel) → reden. */
export const PUBLIEKE_ROUTES: Readonly<Record<string, string>> = {
  'GET /api/_healthcheck': 'gezondheidscontrole',
  'GET /api/config': 'openbare domein- en subdomeinkaart (geen geheimen of persoonsgegevens)',
  'GET /api/version': 'welke release nu draait (versie en commit openbaar; auteur en manifest alleen met sessie)',
  // Exacte paden (geen prefix): server/start.ts stuurt alleen precies /privacy, /terms en /verbinden-hulp naar de router.
  'GET /privacy': 'privacybeleid (statische HTML, Google OAuth-merkverificatie)',
  'GET /terms': 'gebruiksvoorwaarden (statische HTML)',
  'GET /verbinden-hulp': 'tweetalige familiehandleiding van de verbindingsdienst zonder geheimen (ook ?download=1)',
  'GET /api/verbinden/status': 'openbare statussamenvatting van de verbindingsdienst zonder geheimen of persoonsgegevens',
  'GET /api/auth/methods': 'welke aanmeldmethoden bestaan (aanmeldscherm)',
  'POST /api/owner/access/catalog': 'lijst aanmeldmethoden (aanmeldscherm)',
  'POST /api/owner/access/password/login': 'aanmelden met wachtwoord (referentie in de body)',
  'POST /api/owner/auth/password/login': 'aanmelden met wachtwoord (referentie in de body)',
  'GET /api/owner/auth/google/callback': 'OAuth-terugkeer van Google (state + bindingscookie)',
  'POST /api/owner/auth/google/callback': 'OAuth-terugkeer van Google (state + bindingscookie)',
  'POST /api/owner/google-suite/callback': 'OAuth-terugkeer Google Suite (state + browserbindingscookie)',
  'GET /api/aanmeld/koppel/:aanbieder/terug': 'OAuth-terugkeer externe aanmeldmethode (eenmalige state + browserbindingscookie)',
  'POST /api/aanmeld/koppel/:aanbieder/terug': 'OAuth form_post-terugkeer externe aanmeldmethode (Apple / eenmalige state + browserbindingscookie)',
  // IDENTITEIT-015 (aanmelden): zelfde lijst als AANMELD_METHODEN_PUBLIEKE_ROUTES in backend/aanmelden-methoden.ts (achter vlaggen aanmelden-*).
  'POST /api/aanmelden/passkey/opties': 'aanmelden met toegangssleutel: eenmalige uitdaging + transactie en bindingscookie (vóór de sessie)',
  'POST /api/aanmelden/passkey/voltooien': 'aanmelden met toegangssleutel: handtekening, origin/rpId, UV, teller → sessie (bindingscookie, eenmalig)',
  'POST /api/aanmelden/wachtwoord/start': 'aanmelden met wachtwoord: transactie en bindingscookie (zonder wachtwoord)',
  'POST /api/aanmelden/wachtwoord/voltooien': 'aanmelden met wachtwoord: adres, wachtwoord en tweede factor in één verzoek; lockout',
  'POST /api/aanmelden/extern/start': 'aanmelden met gekoppelde GitHub/Microsoft/Discord/Apple: state + PKCE + nonce, transactie en bindingscookie',
  'POST /api/aanmelden/extern/keuze': 'profielkeuze of nieuwe registratie bekijken na OAuth (transactie + bindingscookie)',
  'POST /api/aanmelden/extern/voltooien': 'profielkeuze of nieuwe registratie afronden na OAuth (eenmalig + bindingscookie)',
  'POST /api/aanmelden/kluis': 'meteen na aanmelden met een passkey: de door de browser geopende gegevenssleutel met een eenmalig token (2 min), gecontroleerd tegen de controlewaarde',
  // EMAIL-001 (backend/email-bevestiging-routes.ts): aanmelden met 6-cijferige e-mailcode en eenmalige bevestigingslink vóór de sessie.
  'POST /api/aanmelden/email-code/start': 'aanmelden met e-mailcode starten (vóór de sessie; transactie + bindingscookie)',
  'POST /api/aanmelden/email-code/versturen': '6-cijferige e-mailcode aanvragen (constante-tijd antwoord zonder enumeratie; gebonden aan transactie + bindingscookie)',
  'POST /api/aanmelden/email-code/bevestigen': '6-cijferige e-mailcode controleren en aanmelding voltooien (transactie + bindingscookie, blokkade bij misbruik)',
  'POST /api/aanmelden/email-code/voltooien': 'alias voor e-mailcode bevestigen en aanmelding voltooien (transactie + bindingscookie)',
  'POST /api/aanmelden/email-code/typfout-controle': 'zachte controle van e-maildomein op typfouten vóór de sessie (geen persoonsgegevens of geheimen)',
  'POST /api/aanmelden/email-code/plaats': 'tijdelijke plaatsbevestiging gebonden aan de aanmeldtransactie vóór de sessie',
  'GET /email-actie': 'veilige bevestigingspagina uit e-mail (wijzigt geen status op GET, eigen strikte CSP)',
  'POST /api/email-actie/verbruik': 'atomair eenmalig inwisselen van een ondertekend e-mailactietoken met misbruikbewaking',
  'POST /api/sitebouwer/host/actief': 'gepubliceerde hostlaag voor bezoekers zonder sessie (concept en revisies alleen na geverifieerde sessie met bewerkrecht)',
  // TELEGRAM-AANMELDEN v1 (achter vlag telegram-aanmelden-v1): zelfde lijst als TELEGRAM_PUBLIEKE_ROUTES in backend/telegram-aanmelden/routes.ts.
  'GET /api/aanmelden/telegram/config': 'Telegram-knop op het aanmeldscherm: zichtbaar ja/nee, botnaam, stand (geen geheimen)',
  'POST /api/aanmelden/telegram/start': 'Telegram-aanmelding starten (vóór de sessie; transactie + bindingscookie)',
  'POST /api/aanmelden/telegram/status': 'Telegram-aanmelding volgen (id + geheim van deze browser)',
  'POST /api/aanmelden/telegram/code': 'geheime code bij Telegram-aanmelding (id + geheim; tellers en pauzes)',
  'POST /api/aanmelden/telegram/plaats': 'plaats van het toestel bij Telegram-aanmelding (id + geheim; alleen na toestemming in de browser)',
  'POST /api/aanmelden/telegram/voltooien': 'Telegram-aanmelding inwisselen (id + geheim + bindingscookie, eenmalig)',
  'GET /api/aanmelden/telegram/widget': 'mini-pagina met het officiële aanmeldvenster van Telegram (eigen smalle CSP)',
  'GET /api/aanmelden/telegram/widget-terug': 'terugkeer uit het aanmeldvenster van Telegram (HMAC-handtekening, 5 min, eenmalig)',
  'POST /api/telegram/webhook': 'terugroepadres voor Telegram (geheime kop X-Telegram-Bot-Api-Secret-Token)',
  'GET /api/telegram/venster': 'beveiligd Telegram-venster (ondertekende verwijzing; eigen smalle CSP, alleen in Telegram Web als frame)',
  'GET /api/telegram/venster.js': 'het ene script van het beveiligde Telegram-venster (geen gegevens)',
  'POST /api/telegram/venster/kies': 'pictogram kiezen in het Telegram-venster (ondertekende verwijzing + initData van Telegram; één poging)',
  'POST /api/telegram/venster/plaats': 'plaats van het toestel rechtstreeks in het Telegram-venster delen op hetzelfde apparaat (ondertekende verwijzing + initData)',
  'POST /api/telegram/venster/code': 'geheime code in het Telegram-venster (ondertekende verwijzing + initData; tellers en pauzes)',
  'POST /api/telegram/venster/weigeren': '«Це не я» in het Telegram-venster (ondertekende verwijzing + initData)',
  'POST /api/owner/identity/transactions/create': 'aanmeldtransactie starten (vóór de sessie)',
  'POST /api/owner/identity/transactions/status': 'aanmeldtransactie volgen (transactie-id + binding)',
  'POST /api/owner/identity/transactions/redeem': 'aanmeldtransactie inwisselen (binding)',
  'POST /api/owner/identity/transactions/attach': 'aanmeldtransactie koppelen (binding)',
  'POST /api/owner/identity/transactions/cancel': 'aanmeldtransactie annuleren (idempotent)',
  'POST /api/owner/identity/transactions/complete-remembered': 'onthouden account voltooien (binding)',
  'POST /api/owner/session/handoff/redeem': 'handoff-code inwisselen (code + bindingscookie)',
  'POST /api/owner/session/logout-current': 'afmelden is altijd toegestaan (idempotent)',
  'POST /api/owner/session/logout-browser-all': 'alles in deze browser afmelden (idempotent; zonder sessie: niets te doen)',
  'POST /api/owner/session/bootstrap': 'sessiestatus; zonder sessie alleen {state:signed_out}',
  'POST /api/owner/session/accounts': 'accountkiezer van deze browser; zonder sessie lege lijst',
  'POST /api/owner/browser/accounts': 'accountkiezer van deze browser; zonder sessie lege lijst',
  // MCP-connector voor Claude: Claude (cloud van Anthropic) heeft geen sessie; elk eindpunt controleert zelf
  // (OAuth-client + PKCE + eenmalige code, of Bearer-token bij /rpc). Zie backend/mcp-connector.ts.
  'GET /api/mcp-connector/prm': 'OAuth protected resource metadata (RFC 9728), openbaar',
  'GET /api/mcp-connector/asm': 'OAuth authorization server metadata (RFC 8414), openbaar',
  'GET /api/mcp-connector/server-card': 'MCP Server Card (ext-server-card, /.well-known/mcp.json), openbaar',
  'GET /api/mcp-connector/registry-server': 'MCP Registry-manifest (/server.json), openbaar',
  'POST /api/mcp-connector/register': 'dynamische clientregistratie (RFC 7591); alleen de callback van Claude is toegestaan',
  'GET /api/mcp-connector/authorize': 'autorisatieverzoek van Claude; redirect naar het toestemmingsscherm, geeft zelf geen toegang',
  'POST /api/mcp-connector/token': 'tokenuitgifte: eenmalige code + PKCE-verifier, of roterend refresh-token',
  'POST /api/mcp-connector/revoke': 'token intrekken (RFC 7009); alleen met een bestaande client_id, antwoordt altijd 200',
  'POST /api/mcp-connector/rpc':'MCP-eindpunt: Bearer-token (OAuth) verplicht, anders 401 met WWW-Authenticate',
  'GET /api/mcp-connector/rpc': 'MCP-eindpunt: altijd 405 buiten SSE event-stream',
  'DELETE /api/mcp-connector/rpc': 'MCP-eindpunt: sessie/SSE-stroom sluiten (Bearer-token verplicht, anders 401)',
  'OPTIONS /api/mcp-connector/rpc': 'MCP-eindpunt: CORS-preflight (204, geen gegevens)',
  // Connector v2 (backend/connector-v2.ts): eigen adres per AI-agent; zelfde OAuth, token gebonden aan het pad.
  'POST /api/connector-v2/:agent/rpc': 'MCP-eindpunt per agent (v2): Bearer-token van DEZE agent verplicht, anders 401 met WWW-Authenticate',
  'GET /api/connector-v2/:agent/rpc': 'MCP-eindpunt per agent: altijd 405 buiten SSE event-stream',
  'DELETE /api/connector-v2/:agent/rpc': 'MCP-eindpunt per agent: sessie/SSE-stroom sluiten (Bearer-token verplicht, anders 401)',
  'OPTIONS /api/connector-v2/:agent/rpc': 'MCP-eindpunt per agent: CORS-preflight (204, geen gegevens)',
  'GET /api/connector-v2/:agent/prm': 'OAuth protected resource metadata per agent (RFC 9728), openbaar',
  'POST /api/mcp/deur/token-check': 'intern: alleen de MCP-deur op loopback met haar sleutel (mcp-state/intern.sleutel), anders 404; antwoordt alleen ok/id/naam van een agenttoken van de eigenaar',
  'POST /api/owner/agents/pair':'agent wisselt een eenmalige koppelcode (5 min, gehasht, één gebruiker) in voor een eigen token',
  'GET /api/owner/agents/self':'zelfde als POST: de browserextensie vraagt met haar eigen token (Authorization-header, leesactie) wat de gebruiker heeft aangezet',
  'POST /api/owner/agents/self':'browserextensie vraagt met haar eigen token (alleen hash-opzoeking) wat de gebruiker heeft aangezet; geen persoonsgegevens',
  'GET /api/owner/agents/ws-ticket':'agent ruilt zijn token (Authorization-header, hash-opzoeking) voor een eenmalig WebSocket-ticket van 60 s; geen persoonsgegevens',
  'POST /api/owner/agents/overdracht':'agent haalt met zijn eigen token (Authorization-header) eenmaal de inhoud van een ticket op dat voor hem gemaakt is (uitrol van een app, geheim van de eigenaar); geen sessie',
  'POST /api/owner/agents/ontgrendeling/intrekken-extensie':'browserextensie trekt met haar eigen token (Authorization-header, hash-opzoeking) haar eigen ontgrendeling in als de WebSocket dicht is; kan alleen vergrendelen, nooit iets openen',
  'POST /api/owner/agents/extensie/chat':'zijpaneel van de extensie 0.7.0: chat met alleen browserhulpmiddelen, met haar eigen agenttoken (Authorization-header, hash-opzoeking) en alleen zolang het slot een lopende ontgrendeling heeft; geen sessie (backend/extensie-zijpaneel.ts)',
  'POST /api/owner/agents/diagnostics/archive':'browserextensie levert met haar eigen token (Authorization-header) een diagnosebuffer aan; versleuteld per gebruiker opgeslagen, 90 dagen',
  'POST /api/owner/mail/microsoft/webhook': 'Microsoft Graph-webhook (clientState-controle)',
  'POST /api/owner/mail/google/pubsub/push': 'Google Pub/Sub-push (OIDC-token in Authorization)',
  'POST /api/github/webhook/:sleutel': 'inkomende GitHub-webhook (verplichte HMAC-SHA256-handtekening in X-Hub-Signature-256)',
  'POST /api/uitrol/github/webhook': 'inkomende GitHub-release-webhook voor uitrolvoorstellen (verplichte HMAC-SHA256-handtekening in X-Hub-Signature-256)',
  'POST /api/uitrol/telegram/webhook': 'inkomende Telegram-webhook van de uitrolbot (verplichte controle van X-Telegram-Bot-Api-Secret-Token met timingSafeEqual; alleen /status en /help in ingestelde groep/topic)',
  'POST /api/telegram-centrum/webhook/:botSleutel': 'inkomende Telegram-webhook van een ingestelde bot van het Telegram-centrum (verplichte controle van X-Telegram-Bot-Api-Secret-Token met timingSafeEqual)',
  // Toegangscodes voor anderen (§13.11): inwisselen heeft (nog) geen sessie; de code zelf is de referentie (alleen hash-opzoeking,
  // strikt per IP begrensd + blokkade). Uitloggen is idempotent. De overige /api/gast/*-routes eisen de gastcookie.
  'POST /api/gast/inwisselen': 'toegangscode inwisselen voor een beperkte gastsessie (code in de body, gehasht opgezocht)',
  'POST /api/gast/uitloggen': 'gastsessie beëindigen (idempotent; zonder sessie niets te doen)',
  // Gedeelde cloudkoppelingen (CLOUD-001, backend/bestanden-delen.ts): referentie is de gehashte 192-bits koppelingscode (+ optioneel scrypt-wachtwoord of accountcontrole + rateLimit per IP).
  'POST /api/cloud/gedeeld/info': 'metadata en toegestane boom van een gedeelde cloudkoppeling (gehashte code + IP-limiet)',
  'POST /api/cloud/gedeeld/inhoud': 'inhoud of afgesneden deel van een gedeelde cloudkoppeling (gehashte code + strikt bereik)',
  'POST /api/cloud/gedeeld/download': 'download van een gedeeld bestand, deel of map-zip (gehashte code + rechten- en limietcontrole)',
  'POST /api/owner/access/webauthn/options': 'passkey-opties (uitgeschakeld: 503)',
  'POST /api/owner/access/webauthn/register': 'passkey registreren (uitgeschakeld: 503)',
};
export const isPubliek = (patroon: string): boolean => Object.prototype.hasOwnProperty.call(PUBLIEKE_ROUTES, patroon);

const kop = (event: LambdaEvent, naam: string): string => {
  const h = event?.headers || {};
  for (const [k, v] of Object.entries(h)) if (k.toLowerCase() === naam) return String(v ?? '');
  return '';
};
/** Stuurt het verzoek een cookie of Authorization mee? (alleen informatief; het vangnet kijkt naar isSessieGeverifieerd) */
export const heeftReferenties = (event: LambdaEvent): boolean => Boolean(kop(event, 'cookie').trim() || kop(event, 'authorization').trim());

// 0066: AUTH_POORT_AFDWINGEN=1/0 forceert; anders de schakelaar van de eigenaar (/diagnostiek → «Захист», zonder herstart).
export const poortAfdwingen = (): boolean => schakelaarAan('auth-poort');
const gemeld = new Set<string>();
let melder: ((patroon: string) => void) | null = null;
/** Registreer waar meldingen heen gaan (rls-audit-tabel); los zodat router.ts geen DB nodig heeft. */
export function registreerPoortMelder(fn: (patroon: string) => void): void { melder = fn; }
/** Loopt de schaduw (meldingen naar app.rls_audit)? Voor de gereedheidscontrole. */
export const poortMelderActief = (): boolean => melder !== null;

/** Vangnet na de routeketen (zie kop). Geeft het (eventueel vervangen) antwoord terug. */
export function poortNaVerzoek(patroon: string, event: LambdaEvent, antwoord: RouterResponse): RouterResponse {
  if (antwoord.statusCode < 200 || antwoord.statusCode >= 300 || isPubliek(patroon) || isSessieGeverifieerd()) return antwoord;
  if (!gemeld.has(patroon)) {
    gemeld.add(patroon);
    console.warn(`[auth-poort] anoniem verzoek kreeg ${antwoord.statusCode}: ${patroon} (niet in PUBLIEKE_ROUTES)${poortAfdwingen() ? ' → 401' : ''}`);
  }
  try { melder?.(patroon); } catch { /* melden mag nooit het verzoek breken */ }
  if (!poortAfdwingen()) return antwoord;
  telPoort401(patroon); // zekering: piek in 401 van het vangnet over VERSCHILLENDE routes na het aanzetten → automatisch uit
  return error('AUTH_REQUIRED', 401);
}

// ---- requireAuth ----
export type PoortGebruiker = { id: string; email?: string; role?: string; status?: string; accessLevel?: string; entitlements?: unknown };
export type SessieControle = (event: LambdaEvent, body: unknown, service?: string) => Promise<{ user: PoortGebruiker; service?: string } | { errorCode: string; status?: number }>;
export type RechtControle = (user: PoortGebruiker, perm: string) => boolean;
let sessieControle: SessieControle | null = null;
let rechtControle: RechtControle | null = null;
/** backend/index.ts registreert hier zijn sessiecontrole (ownerRequireSession) en rbac `can`. */
export function registreerSessieControle(fn: SessieControle, recht?: RechtControle): void { sessieControle = fn; if (recht) rechtControle = recht; }

export type RequireAuthOpties = { service?: string; status?: 'approved'; perm?: string };
export function requireAuth(opties: RequireAuthOpties = {}): RouterMiddleware {
  return async (ctx: RouterContext) => {
    if (!sessieControle) return error('AUTH_NOT_CONFIGURED', 503);
    const body = opties.service && ctx.body && typeof ctx.body === 'object' && !(ctx.body as Record<string, unknown>).service
      ? { ...(ctx.body as Record<string, unknown>), service: opties.service } : ctx.body;
    const uitkomst = await sessieControle(ctx.event, body, opties.service);
    if ('errorCode' in uitkomst) return error(uitkomst.errorCode || 'AUTH_REQUIRED', uitkomst.status || 401);
    const user = uitkomst.user;
    if (opties.service && uitkomst.service && uitkomst.service !== opties.service) return error('AUTH_SERVICE_MISMATCH', 403);
    if (opties.status === 'approved' && user.status !== 'approved') return error('AUTH_APPROVAL_REQUIRED', 403);
    if (opties.perm && !(rechtControle?.(user, opties.perm) ?? false)) return error('AUTH_PERMISSION_REQUIRED', 403);
    sessieGeverifieerd();
    ctx.user = { userId: user.id, email: user.email, scope: uitkomst.service || opties.service || '' };
    (ctx as RouterContext & { auth?: unknown }).auth = uitkomst;
    return undefined;
  };
}
