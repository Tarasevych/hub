// De routes van de MCP-KLANT: /api/owner/externe-mcp/*. Hiermee beheert de gebruiker zijn vreemde MCP-servers
// op mcp.*/agents → «Зовнішні MCP» (src/agenten/TabExternMcp.tsx).
//
// Niets hier is cosmetisch:
//   • «Перевірити» verbindt ECHT (initialize + tools/list) en de stand komt uit dat resultaat;
//   • een adres dat niet mag (geen https, geheim in de URL, host niet op de witte lijst van de eigenaar) komt
//     de database niet in en krijgt zijn eigen code;
//   • een token gaat rechtstreeks naar de eigen kluis (owner_vault_v1) en komt NOOIT terug in een antwoord;
//   • OAuth 2.1 met dynamische clientregistratie is niet geïmplementeerd: de route weigert die keuze met de
//     lijst van wat er nog voor nodig is (MCP_OAUTH_ONTBREEKT). Er is geen knop die niets doet.
import { error, json } from '../server/platform';
import { auditToevoegen } from '../server/platform/audit';
import { denyMutation, rejectForeignOwnerUserId } from './rbac';
import { ownerVaultBewarenIntern, ownerVaultVerwijderenIntern } from './api-platform-kluis';
import {
  isMcpKlantOauthAan,
  OauthKlantFout,
  startMcpOauthFlow,
  trekMcpOauthTokenIn,
  vernieuwMcpOauthToken,
  voltooiMcpOauthCallback,
} from './mcp-klant-oauth';
import {
  MCP_AUTH_WIJZEN, MCP_FOUT, MCP_GRENZEN, MCP_KLANT_VERSIES, MCP_KLANT_VOORKEUR, MCP_OAUTH_ONTBREEKT,
  externeToolNaam, type McpAuthWijze,
} from '../shared/mcp-klant-model';
import { ruimteOf } from '../shared/ai-ruimte';
import { aiVerbindingRuimte } from './ai-ruimte-poort';
import { externeMcpMogelijkheden, keurAdres, toegestaneHosts, verbindingTesten } from './mcp-klant';
import * as store from './mcp-klant-opslag';

type User = { id: string; status: string; email?: string; role?: string };
type AuthSuccess = { service: string; user: User };
type AuthFailure = { errorCode: string };
type Authorize = (event: Record<string, unknown>, body: unknown) => Promise<AuthSuccess | AuthFailure>;
type Context = { event: Record<string, unknown>; body: unknown; params: Record<string, string> };

/** De hub «Підключення ШІ» staat op mcp.*; de hub zelf mag er ook bij (dezelfde accountruimte). */
const TOEGESTANE_DIENSTEN = ['mcp', 'hub', 'ai', 'admin'];
const lichaam = (body: unknown) => (body && typeof body === 'object' ? (body as Record<string, unknown>) : {});
const kort = (waarde: unknown, max = 200) => String(waarde ?? '').replace(/\u0000/g, '').trim().slice(0, max);

const auth = async (authorize: Authorize, ctx: Context) => {
  const uitslag = await authorize(ctx.event, ctx.body);
  if ('errorCode' in uitslag) return null;
  if (!TOEGESTANE_DIENSTEN.includes(uitslag.service) || uitslag.user.status !== 'approved') return null;
  return uitslag;
};
/** Tweede hek voor elke wijzigende route: de rol van de gebruiker en geen vreemde `ownerUserId` in het lichaam. */
const mutatieGeweigerd = (gebruiker: AuthSuccess, body: unknown) =>
  rejectForeignOwnerUserId(gebruiker.user, body) || denyMutation(gebruiker.user, 'workspace.write');

/** De naam van de kluissleutel van één verbinding. Vast patroon, zodat opruimen altijd lukt. */
export const sleutelNaamVoor = (verbindingId: string) => `EXTERNE_MCP_${String(verbindingId).replace(/[^A-Za-z0-9]/g, '').slice(0, 12).toUpperCase()}_TOKEN`;

/** Wat de pagina van één verbinding mag zien. Nooit het token, nooit de naam van de sleutel als waarde. */
const publiek = (rij: store.VerbindingRij, tools: store.ToolRij[]) => ({
  id: rij.id, naam: rij.naam, adres: rij.adres, host: hostVan(rij.adres), ruimte: rij.ruimte,
  authWijze: rij.authWijze, sleutelIngesteld: Boolean(rij.sleutelNaam),
  vervoer: rij.vervoer, protocolVersie: rij.protocolVersie, serverNaam: rij.serverNaam, serverVersie: rij.serverVersie,
  mogelijkheden: rij.mogelijkheden, instructies: rij.instructies, actief: rij.actief, staat: rij.staat, fout: rij.fout,
  laatstOkOp: rij.laatstOkOp, laatstFoutOp: rij.laatstFoutOp, toolsBijgewerktOp: rij.toolsBijgewerktOp,
  aantalTools: rij.aantalTools,
  hulpmiddelen: tools.map((tool) => ({
    naam: tool.naam, titel: tool.titel, beschrijving: tool.beschrijving, alleenLezen: tool.alleenLezen,
    destructief: tool.destructief, aan: tool.aan, gezienOp: tool.gezienOp,
    // Zo heet dit hulpmiddel voor de AI; de eigenaar kan het in het journaal terugvinden.
    aiNaam: externeToolNaam(rij.id, tool.naam),
  })),
});
const hostVan = (adres: string) => { try { return new URL(adres).hostname; } catch { return ''; } };

export const createExterneMcpRoutes = (authorize: Authorize) => ({
  /** Alles wat de pagina nodig heeft in één verzoek: de verbindingen, de witte lijst en wat de klant echt kan. */
  'POST /api/owner/externe-mcp/overzicht': [async (ctx: Context) => {
    const gebruiker = await auth(authorize, ctx);
    if (!gebruiker) return error('OWNER_EXTERNE_MCP_SESSIE_VEREIST', 403);
    const rijen = await store.lijst(gebruiker.user.id);
    const verbindingen = [];
    for (const rij of rijen) verbindingen.push(publiek(rij, await store.toolsLijst(gebruiker.user.id, rij.id)));
    const hosts = toegestaneHosts();
    const oauthAan = await isMcpKlantOauthAan(gebruiker.user.id);
    return json({
      observedAt: Date.now(),
      verbindingen,
      // De witte lijst houdt de EIGENAAR bij in een bestand op de server; de site kan haar niet wijzigen.
      witteLijst: { hosts, bron: externeMcpMogelijkheden.witteLijstBron, leeg: hosts.length === 0 },
      mogelijkheden: externeMcpMogelijkheden,
      protocol: { versies: MCP_KLANT_VERSIES, voorkeur: MCP_KLANT_VOORKEUR },
      grenzen: MCP_GRENZEN,
      authWijzen: MCP_AUTH_WIJZEN,
      oauth: oauthAan
        ? { geimplementeerd: true, pkce: 'S256', vlag: 'mcp-klant-oauth-v1' }
        : { geimplementeerd: false, code: MCP_FOUT.oauthNietKlaar, ontbreekt: MCP_OAUTH_ONTBREEKT },
      ruimte: 'prive',
    });
  }],

  /** Toevoegen. Het adres wordt eerst gekeurd (https, geen geheim, witte lijst van de eigenaar). */
  'POST /api/owner/externe-mcp/toevoegen': [async (ctx: Context) => {
    const gebruiker = await auth(authorize, ctx);
    if (!gebruiker) return error('OWNER_EXTERNE_MCP_SESSIE_VEREIST', 403);
    const geweigerd = mutatieGeweigerd(gebruiker, ctx.body);
    if (geweigerd) return geweigerd;
    const body = lichaam(ctx.body);
    const authWijze = (MCP_AUTH_WIJZEN as readonly string[]).includes(String(body.authWijze)) ? String(body.authWijze) as McpAuthWijze : 'geen';
    const oauthAan = await isMcpKlantOauthAan(gebruiker.user.id);
    if (!oauthAan && authWijze === 'oauth') return json({ ok: false, fout: MCP_FOUT.oauthNietKlaar, ontbreekt: MCP_OAUTH_ONTBREEKT }, 400);
    const { adres, fout } = keurAdres(body.adres);
    if (fout) return json({ ok: false, fout, witteLijst: fout === MCP_FOUT.hostNietToegestaan ? toegestaneHosts() : undefined }, 400);
    const token = typeof body.token === 'string' ? body.token.trim() : '';
    if (authWijze === 'bearer' && (!token || token.length > 4096)) return json({ ok: false, fout: MCP_FOUT.geenToegang }, 400);
    // DE RUIMTE WORDT HIER GEKOZEN, dus hier hoort ook de poort. Tot 20.10.2026 nam deze route `body.ruimte` zonder enige
    // controle over: iedereen met een sessie kon een vreemde MCP-server in de TECHNISCHE ruimte registreren. Nu beslist
    // dezelfde keten als bij elk ander AI-apparaat: eigenaar + actief technisch profiel + de stand van de dienst «ai» in de
    // technische gegevensruimte ('eigen'). Op 'gedeeld' gebruikt de technische ruimte de PERSOONLIJKE servers, dus hoort een
    // nieuwe technische rij daar niet; op 'uit' of 'bevroren' bestaat die ruimte helemaal niet.
    const poort = await aiVerbindingRuimte(gebruiker.user, { ...body, ruimte: ruimteOf(body.ruimte) });
    if ('fout' in poort) return json({ ok: false, fout: poort.fout, ...(poort.uitleg ? { uitleg: poort.uitleg } : {}) }, poort.status);
    const uitslag = await store.toevoegen(gebruiker.user.id, {
      adres, naam: kort(body.naam, 200), ruimte: poort.ruimte, authWijze, sleutelNaam: '',
    });
    if (!uitslag.ok) return json({ ok: false, fout: uitslag.fout }, 400);
    // Het token gaat naar de eigen kluis; alleen de NAAM komt bij de verbinding te staan.
    if (authWijze === 'bearer') {
      const sleutelNaam = sleutelNaamVoor(uitslag.verbinding.id);
      try { await ownerVaultBewarenIntern(gebruiker.user.id, sleutelNaam, 'other', 'externe-mcp', token); }
      catch (err) {
        await store.verwijderen(gebruiker.user.id, uitslag.verbinding.id);
        return json({ ok: false, fout: (err as Error).message.slice(0, 60) }, 400);
      }
      await store.sleutelZetten(gebruiker.user.id, uitslag.verbinding.id, sleutelNaam);
    }
    const rij = await store.een(gebruiker.user.id, uitslag.verbinding.id);
    return json({ ok: true, verbinding: rij ? publiek(rij, []) : null, plaintextReturned: false });
  }],

  /** Echt verbinden en de lijst met hulpmiddelen vernieuwen. */
  'POST /api/owner/externe-mcp/testen': [async (ctx: Context) => {
    const gebruiker = await auth(authorize, ctx);
    if (!gebruiker) return error('OWNER_EXTERNE_MCP_SESSIE_VEREIST', 403);
    const geweigerd = mutatieGeweigerd(gebruiker, ctx.body);
    if (geweigerd) return geweigerd;
    const id = kort(lichaam(ctx.body).id, 120);
    const rij = await store.een(gebruiker.user.id, id);
    if (!rij) return json({ ok: false, fout: MCP_FOUT.onbekendeVerbinding }, 404);
    const uitslag = await verbindingTesten(gebruiker.user.id, id);
    const na = await store.een(gebruiker.user.id, id);
    return json({
      ok: uitslag.ok, fout: uitslag.fout,
      vervoer: uitslag.vervoer, protocol: uitslag.protocol, server: uitslag.server, afgekapt: uitslag.afgekapt,
      resources: uitslag.resources, prompts: uitslag.prompts, lijstGewijzigd: uitslag.lijstGewijzigd, sessie: uitslag.sessieId,
      verbinding: na ? publiek(na, await store.toolsLijst(gebruiker.user.id, id)) : null,
    });
  }],

  /** De hele verbinding aan of uit. Uit = de AI ziet er niets meer van. */
  'POST /api/owner/externe-mcp/schakelen': [async (ctx: Context) => {
    const gebruiker = await auth(authorize, ctx);
    if (!gebruiker) return error('OWNER_EXTERNE_MCP_SESSIE_VEREIST', 403);
    const geweigerd = mutatieGeweigerd(gebruiker, ctx.body);
    if (geweigerd) return geweigerd;
    const body = lichaam(ctx.body);
    const ok = await store.schakelen(gebruiker.user.id, kort(body.id, 120), body.actief === true);
    return json({ ok, fout: ok ? '' : MCP_FOUT.onbekendeVerbinding }, ok ? 200 : 404);
  }],

  /** Eén hulpmiddel aan of uit: dit is de keuze van de gebruiker, niet van de vreemde server. */
  'POST /api/owner/externe-mcp/hulpmiddel': [async (ctx: Context) => {
    const gebruiker = await auth(authorize, ctx);
    if (!gebruiker) return error('OWNER_EXTERNE_MCP_SESSIE_VEREIST', 403);
    const geweigerd = mutatieGeweigerd(gebruiker, ctx.body);
    if (geweigerd) return geweigerd;
    const body = lichaam(ctx.body);
    const ok = await store.toolSchakelen(gebruiker.user.id, kort(body.id, 120), kort(body.naam, 120), body.aan === true);
    return json({ ok, fout: ok ? '' : MCP_FOUT.geenTools }, ok ? 200 : 404);
  }],

  /** Loskoppelen: de verbinding weg, het geheugen van hulpmiddelen weg, en de sleutel uit de kluis weg. */
  'POST /api/owner/externe-mcp/verwijderen': [async (ctx: Context) => {
    const gebruiker = await auth(authorize, ctx);
    if (!gebruiker) return error('OWNER_EXTERNE_MCP_SESSIE_VEREIST', 403);
    const geweigerd = mutatieGeweigerd(gebruiker, ctx.body);
    if (geweigerd) return geweigerd;
    const id = kort(lichaam(ctx.body).id, 120);
    const rij = await store.een(gebruiker.user.id, id);
    if (!rij) return json({ ok: false, fout: MCP_FOUT.onbekendeVerbinding }, 404);
    const weg = await store.verwijderen(gebruiker.user.id, id);
    if (rij.sleutelNaam) await ownerVaultVerwijderenIntern(gebruiker.user.id, rij.sleutelNaam).catch(() => false);
    return json({ ok: weg, hulpmiddelen: (await store.toolsLijst(gebruiker.user.id, id)).length });
  }],

  /** Start OAuth 2.1 + PKCE (S256) flow voor een externe MCP-verbinding (achter mcp-klant-oauth-v1). */
  'POST /api/owner/externe-mcp/oauth/start': [async (ctx: Context) => {
    const gebruiker = await auth(authorize, ctx);
    if (!gebruiker) return error('OWNER_EXTERNE_MCP_SESSIE_VEREIST', 403);
    const geweigerd = mutatieGeweigerd(gebruiker, ctx.body);
    if (geweigerd) return geweigerd;
    const body = lichaam(ctx.body);
    const id = kort(body.id, 120);
    const rij = await store.een(gebruiker.user.id, id);
    if (!rij) return json({ ok: false, fout: MCP_FOUT.onbekendeVerbinding }, 404);
    try {
      const start = await startMcpOauthFlow({
        userId: gebruiker.user.id,
        ruimte: rij.ruimte,
        verbindingId: rij.id,
        mcpAdres: rij.adres,
        clientId: kort(body.clientId, 200),
        redirectUri: kort(body.redirectUri, 400),
        scopes: Array.isArray(body.scopes) ? body.scopes.map((s) => kort(s, 80)).filter(Boolean) : undefined,
        authorizationEndpoint: body.authorizationEndpoint ? kort(body.authorizationEndpoint, 400) : undefined,
        tokenEndpoint: body.tokenEndpoint ? kort(body.tokenEndpoint, 400) : undefined,
        revocationEndpoint: body.revocationEndpoint ? kort(body.revocationEndpoint, 400) : undefined,
      });
      await auditToevoegen({
        ownerId: gebruiker.user.id,
        actorId: gebruiker.user.id,
        action: 'owner.mcp.klant.oauth.gestart',
        type: 'integraties',
        result: 'success',
        details: { verbindingId: rij.id, ruimte: rij.ruimte },
      }).catch(() => undefined);
      return json({ ok: true, ...start });
    } catch (err) {
      if (err instanceof OauthKlantFout) return json({ ok: false, fout: err.code }, err.status);
      return json({ ok: false, fout: MCP_FOUT.onbekend }, 400);
    }
  }],

  /** Wisselt authorization code + verzegelde code_verifier in voor OAuth-tokens in owner_vault_v1. */
  'POST /api/owner/externe-mcp/oauth/callback': [async (ctx: Context) => {
    const gebruiker = await auth(authorize, ctx);
    if (!gebruiker) return error('OWNER_EXTERNE_MCP_SESSIE_VEREIST', 403);
    const geweigerd = mutatieGeweigerd(gebruiker, ctx.body);
    if (geweigerd) return geweigerd;
    const body = lichaam(ctx.body);
    const ruimte = body.ruimte ? ruimteOf(body.ruimte) : 'prive';
    try {
      const uit = await voltooiMcpOauthCallback({
        userId: gebruiker.user.id,
        ruimte,
        state: kort(body.state, 200),
        code: kort(body.code, 1000),
      });
      await auditToevoegen({
        ownerId: gebruiker.user.id,
        actorId: gebruiker.user.id,
        action: 'owner.mcp.klant.oauth.verbonden',
        type: 'integraties',
        result: 'success',
        details: { verbindingId: uit.verbindingId, ruimte, scope: uit.scope },
      }).catch(() => undefined);
      return json({ ok: true, verbindingId: uit.verbindingId, expiresAt: uit.expiresAt, scope: uit.scope, plaintextReturned: false });
    } catch (err) {
      if (err instanceof OauthKlantFout) return json({ ok: false, fout: err.code }, err.status);
      return json({ ok: false, fout: MCP_FOUT.onbekend }, 400);
    }
  }],

  /** Vernieuwt het opgeslagen OAuth-toegangstoken met de refresh_token uit owner_vault_v1. */
  'POST /api/owner/externe-mcp/oauth/vernieuwen': [async (ctx: Context) => {
    const gebruiker = await auth(authorize, ctx);
    if (!gebruiker) return error('OWNER_EXTERNE_MCP_SESSIE_VEREIST', 403);
    const geweigerd = mutatieGeweigerd(gebruiker, ctx.body);
    if (geweigerd) return geweigerd;
    const id = kort(lichaam(ctx.body).id, 120);
    const rij = await store.een(gebruiker.user.id, id);
    if (!rij) return json({ ok: false, fout: MCP_FOUT.onbekendeVerbinding }, 404);
    try {
      const uit = await vernieuwMcpOauthToken({
        userId: gebruiker.user.id,
        verbindingId: rij.id,
      });
      return json({ ok: true, expiresAt: uit.expiresAt, plaintextReturned: false });
    } catch (err) {
      if (err instanceof OauthKlantFout) return json({ ok: false, fout: err.code }, err.status);
      return json({ ok: false, fout: MCP_FOUT.onbekend }, 400);
    }
  }],

  /** Trekt het OAuth-token in (op afstand indien mogelijk) en wist het uit owner_vault_v1. */
  'POST /api/owner/externe-mcp/oauth/intrekken': [async (ctx: Context) => {
    const gebruiker = await auth(authorize, ctx);
    if (!gebruiker) return error('OWNER_EXTERNE_MCP_SESSIE_VEREIST', 403);
    const geweigerd = mutatieGeweigerd(gebruiker, ctx.body);
    if (geweigerd) return geweigerd;
    const id = kort(lichaam(ctx.body).id, 120);
    const rij = await store.een(gebruiker.user.id, id);
    if (!rij) return json({ ok: false, fout: MCP_FOUT.onbekendeVerbinding }, 404);
    try {
      const uit = await trekMcpOauthTokenIn({
        userId: gebruiker.user.id,
        verbindingId: rij.id,
      });
      return json(uit);
    } catch (err) {
      if (err instanceof OauthKlantFout) return json({ ok: false, fout: err.code }, err.status);
      return json({ ok: false, fout: MCP_FOUT.onbekend }, 400);
    }
  }],
});
