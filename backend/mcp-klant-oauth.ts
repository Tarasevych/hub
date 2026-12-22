/**
 * OAuth 2.1 + PKCE (`S256`) клієнт для зовнішніх MCP-серверів (`mcp-klant-oauth-v1`, міграція 0366).
 * - `code_verifier_envelop` запечатується через `sealWithEnvKey` (`AAD = [userId, ruimte, state]`).
 * - Сесія PKCE споживається атомарно одним `UPDATE ... WHERE verbruikt_op IS NULL AND verloopt_op > now() RETURNING *`.
 * - Отримані токени (`accessToken`, `refreshToken`) зберігаються в `owner_vault_v1`.
 * - Усі зовнішні URL проходять SSRF-/host-перевірку `keurAdres` і виконуються через `pinnedFetch`.
 */
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { envSleutelBeschikbaar, openWithEnvKey, sealWithEnvKey } from '../server/platform/beveiliging';
import { MCP_FOUT } from '../shared/mcp-klant-model';
import type { EcosysteemRuimte } from '../shared/ecosysteem-uri';
import {
  ownerVaultBewarenIntern,
  ownerVaultVerwijderenIntern,
  readOwnerVaultPlaintext,
} from './api-platform-kluis';
import { inLade } from './ecosysteem-koppelingen';
import { keurAdres, toegestaneHosts } from './mcp-klant/klant';
import * as store from './mcp-klant-opslag';
import { pinnedFetch } from './veilig-ophalen';

export const MCP_KLANT_OAUTH_VLAG = 'mcp-klant-oauth-v1';
const SESSIE_TTL_MS = 10 * 60 * 1000;

let oauthVlagOverride: ((userId: string) => Promise<boolean> | boolean) | null = null;
let oauthVlagResolver: ((userId: string) => Promise<boolean> | boolean) | null = null;

export function zetMcpKlantOauthVlagResolver(fn: ((userId: string) => Promise<boolean> | boolean) | null): void {
  oauthVlagResolver = fn;
}

export function zetMcpKlantOauthVlagVoorTest(fn: ((userId: string) => Promise<boolean> | boolean) | null): void {
  oauthVlagOverride = fn;
}

export async function isMcpKlantOauthAan(userId: string): Promise<boolean> {
  if (!userId) return false;
  if (oauthVlagOverride) {
    try {
      return Boolean(await oauthVlagOverride(userId));
    } catch {
      return false;
    }
  }
  if (!oauthVlagResolver) return false;
  try {
    return Boolean(await oauthVlagResolver(userId));
  } catch {
    return false;
  }
}

const SLEUTEL = () =>
  envSleutelBeschikbaar('MCP_KLANT_OAUTH_KEY_V1')
    ? 'MCP_KLANT_OAUTH_KEY_V1'
    : 'TOTP_ENCRYPTION_KEY_V1';

export function oauthVerifierAad(userId: string, ruimte: EcosysteemRuimte, state: string): string {
  return JSON.stringify([userId, ruimte, state]);
}

export function berekenPkceS256(codeVerifier: string): string {
  return createHash('sha256').update(codeVerifier, 'ascii').digest('base64url');
}

export function genereerPkcePaar(): { codeVerifier: string; codeChallenge: string; method: 'S256' } {
  const codeVerifier = randomBytes(32).toString('base64url');
  return {
    codeVerifier,
    codeChallenge: berekenPkceS256(codeVerifier),
    method: 'S256',
  };
}

export function verifieerPkceS256(codeVerifier: string, expectedChallenge: string): boolean {
  if (!codeVerifier || !expectedChallenge) return false;
  const actual = berekenPkceS256(codeVerifier);
  const a = Buffer.from(actual, 'utf8');
  const b = Buffer.from(expectedChallenge, 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}

export type VerzegeldOauthPakket = {
  cv: string;
  verbindingId: string;
  tokenEndpoint: string;
  revocationEndpoint?: string;
};

export function verzegelCodeVerifierPakket(
  userId: string,
  ruimte: EcosysteemRuimte,
  state: string,
  pakket: VerzegeldOauthPakket,
): string {
  return sealWithEnvKey(SLEUTEL(), JSON.stringify(pakket), oauthVerifierAad(userId, ruimte, state));
}

export function ontzegelCodeVerifierPakket(
  userId: string,
  ruimte: EcosysteemRuimte,
  state: string,
  envelop: string,
): VerzegeldOauthPakket {
  const raw = openWithEnvKey(SLEUTEL(), envelop, oauthVerifierAad(userId, ruimte, state));
  const parsed = JSON.parse(raw) as Partial<VerzegeldOauthPakket>;
  if (!parsed || typeof parsed.cv !== 'string' || !parsed.cv || typeof parsed.tokenEndpoint !== 'string') {
    throw new Error('OAUTH_PKCE_PAKKET_ONGELDIG');
  }
  return {
    cv: parsed.cv,
    verbindingId: String(parsed.verbindingId || ''),
    tokenEndpoint: parsed.tokenEndpoint,
    ...(parsed.revocationEndpoint ? { revocationEndpoint: String(parsed.revocationEndpoint) } : {}),
  };
}

export type OauthSessieRecord = {
  state: string;
  userId: string;
  ruimte: EcosysteemRuimte;
  codeVerifierEnvelop: string;
  codeChallenge: string;
  clientId: string;
  redirectUri: string;
  scopes: string[];
  verlooptOp: string;
  verbruiktOp: string | null;
};

export interface OauthSessieStore {
  opslaan(sessie: Omit<OauthSessieRecord, 'verbruiktOp'>): Promise<void>;
  consumeerAtomisch(state: string, userId: string, ruimte: EcosysteemRuimte): Promise<OauthSessieRecord | null>;
}

export const pgOauthSessieStore: OauthSessieStore = {
  async opslaan(s) {
    await inLade({ userId: s.userId, ruimte: s.ruimte }, async (q) => {
      await q(
        `INSERT INTO app.mcp_klant_oauth_sessies
           (state, user_id, ruimte, code_verifier_envelop, code_challenge, client_id, redirect_uri, scopes, verloopt_op)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8::text[], $9::timestamptz)`,
        [
          s.state,
          s.userId,
          s.ruimte,
          s.codeVerifierEnvelop,
          s.codeChallenge,
          s.clientId,
          s.redirectUri,
          s.scopes,
          s.verlooptOp,
        ],
      );
    });
  },

  async consumeerAtomisch(state, userId, ruimte) {
    return inLade({ userId, ruimte }, async (q) => {
      const res = await q(
        `UPDATE app.mcp_klant_oauth_sessies
         SET verbruikt_op = now()
         WHERE state = $1 AND user_id = $2 AND ruimte = $3
           AND verbruikt_op IS NULL AND verloopt_op > now()
         RETURNING state, user_id, ruimte, code_verifier_envelop, code_challenge,
                   client_id, redirect_uri, scopes, verloopt_op, verbruikt_op`,
        [state, userId, ruimte],
      );
      if (!res.rows[0]) return null;
      const r = res.rows[0] as Record<string, unknown>;
      return {
        state: String(r.state),
        userId: String(r.user_id),
        ruimte: r.ruimte === 'technisch' ? 'technisch' : 'prive',
        codeVerifierEnvelop: String(r.code_verifier_envelop),
        codeChallenge: String(r.code_challenge),
        clientId: String(r.client_id),
        redirectUri: String(r.redirect_uri),
        scopes: Array.isArray(r.scopes) ? r.scopes.map(String) : [],
        verlooptOp: r.verloopt_op instanceof Date ? r.verloopt_op.toISOString() : String(r.verloopt_op),
        verbruiktOp: r.verbruikt_op ? (r.verbruikt_op instanceof Date ? r.verbruikt_op.toISOString() : String(r.verbruikt_op)) : null,
      };
    });
  },
};

export function maakInGeheugenOauthSessieStore(): OauthSessieStore {
  const map = new Map<string, OauthSessieRecord>();
  return {
    async opslaan(s) {
      map.set(s.state, { ...s, verbruiktOp: null });
    },
    async consumeerAtomisch(state, userId, ruimte) {
      const r = map.get(state);
      if (!r || r.userId !== userId || r.ruimte !== ruimte) return null;
      if (r.verbruiktOp !== null) return null;
      if (Date.parse(r.verlooptOp) <= Date.now()) return null;
      const nu = new Date().toISOString();
      r.verbruiktOp = nu;
      return { ...r };
    },
  };
}

export class OauthKlantFout extends Error {
  readonly code: string;
  readonly status: number;
  constructor(code: string, status = 400) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

export type OauthHttpHaler = (
  url: string,
  init: { method: string; headers?: Record<string, string>; body?: string },
) => Promise<{ status: number; ok: boolean; json: () => Promise<unknown> }>;

const standaardHaler: OauthHttpHaler = async (url, init) => {
  const res = await pinnedFetch(
    url,
    { method: init.method, headers: init.headers, body: init.body },
    10_000,
    512 * 1024,
    MCP_FOUT.teGroot,
  );
  return {
    status: res.status,
    ok: res.ok,
    json: () => res.json(),
  };
};

export type OauthTokenBundel = {
  type: 'oauth2';
  accessToken: string;
  refreshToken?: string;
  tokenType: string;
  expiresAt: number;
  scope?: string;
  tokenEndpoint: string;
  revocationEndpoint?: string;
  clientId: string;
  verbindingId: string;
};

export interface OauthVaultAdapter {
  bewaar(userId: string, sleutelNaam: string, value: string): Promise<void>;
  lees(userId: string, sleutelNaam: string): Promise<string>;
  verwijder(userId: string, sleutelNaam: string): Promise<boolean>;
}

const standaardVault: OauthVaultAdapter = {
  async bewaar(userId, sleutelNaam, value) {
    await ownerVaultBewarenIntern(userId, sleutelNaam, 'other', 'externe-mcp-oauth', value);
  },
  async lees(userId, sleutelNaam) {
    return readOwnerVaultPlaintext(userId, sleutelNaam);
  },
  async verwijder(userId, sleutelNaam) {
    return ownerVaultVerwijderenIntern(userId, sleutelNaam);
  },
};

export const sleutelNaamVoorOauth = (verbindingId: string): string =>
  `EXTERNE_MCP_${String(verbindingId).replace(/[^A-Za-z0-9]/g, '').slice(0, 12).toUpperCase()}_TOKEN`;

export function parseOauthTokenBundel(plaintext: string): OauthTokenBundel | null {
  try {
    const o = JSON.parse(plaintext) as Partial<OauthTokenBundel>;
    if (!o || o.type !== 'oauth2' || typeof o.accessToken !== 'string' || !o.accessToken) return null;
    return {
      type: 'oauth2',
      accessToken: o.accessToken,
      ...(typeof o.refreshToken === 'string' && o.refreshToken ? { refreshToken: o.refreshToken } : {}),
      tokenType: typeof o.tokenType === 'string' && o.tokenType ? o.tokenType : 'Bearer',
      expiresAt: Number(o.expiresAt) || 0,
      ...(typeof o.scope === 'string' ? { scope: o.scope } : {}),
      tokenEndpoint: String(o.tokenEndpoint || ''),
      ...(typeof o.revocationEndpoint === 'string' && o.revocationEndpoint ? { revocationEndpoint: o.revocationEndpoint } : {}),
      clientId: String(o.clientId || ''),
      verbindingId: String(o.verbindingId || ''),
    };
  } catch {
    return null;
  }
}

function keurUrlMetHosts(raw: unknown, hosts: readonly string[]): string {
  const { adres, fout } = keurAdres(raw, hosts);
  if (fout) {
    throw new OauthKlantFout(fout, fout === MCP_FOUT.hostNietToegestaan ? 403 : 400);
  }
  return adres;
}

function keurRedirectUri(raw: unknown): string {
  const s = String(raw || '').trim();
  let u: URL;
  try {
    u = new URL(s);
  } catch {
    throw new OauthKlantFout('OAUTH_REDIRECT_URI_ONGELDIG', 400);
  }
  const prod = process.env.NODE_ENV === 'production';
  if (prod && u.protocol !== 'https:') {
    throw new OauthKlantFout('OAUTH_REDIRECT_URI_ONGELDIG', 400);
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') {
    throw new OauthKlantFout('OAUTH_REDIRECT_URI_ONGELDIG', 400);
  }
  if (u.username || u.password || u.hash) {
    throw new OauthKlantFout('OAUTH_REDIRECT_URI_ONGELDIG', 400);
  }
  return u.toString();
}

export async function ontdekOauthMetadata(
  mcpAdres: string,
  opties: { hosts?: readonly string[]; haler?: OauthHttpHaler } = {},
): Promise<{
  authorizationEndpoint: string;
  tokenEndpoint: string;
  revocationEndpoint?: string;
}> {
  const hosts = opties.hosts ?? toegestaneHosts();
  const schoonMcp = keurUrlMetHosts(mcpAdres, hosts);
  const u = new URL(schoonMcp);
  const origin = `${u.protocol}//${u.host}`;
  const haler = opties.haler ?? standaardHaler;

  let authServerOrigin = origin;
  try {
    const pr = await haler(`${origin}/.well-known/oauth-protected-resource`, { method: 'GET' });
    if (pr.ok) {
      const prJson = (await pr.json()) as { authorization_servers?: unknown };
      if (Array.isArray(prJson?.authorization_servers) && prJson.authorization_servers[0]) {
        const gekeurd = keurUrlMetHosts(prJson.authorization_servers[0], hosts);
        const asU = new URL(gekeurd);
        authServerOrigin = `${asU.protocol}//${asU.host}`;
      }
    }
  } catch (err) {
    if (err instanceof OauthKlantFout) throw err;
  }

  const metaRes = await haler(`${authServerOrigin}/.well-known/oauth-authorization-server`, { method: 'GET' });
  if (!metaRes.ok) {
    throw new OauthKlantFout('OAUTH_METADATA_ONBEREIKBAAR', 502);
  }
  const meta = (await metaRes.json()) as {
    authorization_endpoint?: unknown;
    token_endpoint?: unknown;
    revocation_endpoint?: unknown;
  };
  const authorizationEndpoint = keurUrlMetHosts(meta.authorization_endpoint, hosts);
  const tokenEndpoint = keurUrlMetHosts(meta.token_endpoint, hosts);
  const revocationEndpoint = meta.revocation_endpoint
    ? keurUrlMetHosts(meta.revocation_endpoint, hosts)
    : undefined;

  return { authorizationEndpoint, tokenEndpoint, revocationEndpoint };
}

export async function startMcpOauthFlow(params: {
  userId: string;
  ruimte: EcosysteemRuimte;
  verbindingId: string;
  mcpAdres: string;
  clientId: string;
  redirectUri: string;
  scopes?: string[];
  authorizationEndpoint?: string;
  tokenEndpoint?: string;
  revocationEndpoint?: string;
}, deps: {
  hosts?: readonly string[];
  haler?: OauthHttpHaler;
  sessieStore?: OauthSessieStore;
  vlagCheck?: (userId: string) => Promise<boolean>;
} = {}): Promise<{
  state: string;
  authorizationUrl: string;
  codeChallenge: string;
  codeChallengeMethod: 'S256';
  expiresAt: string;
}> {
  const aan = deps.vlagCheck ? await deps.vlagCheck(params.userId) : await isMcpKlantOauthAan(params.userId);
  if (!aan) {
    throw new OauthKlantFout(MCP_FOUT.oauthNietKlaar, 400);
  }

  const clientId = String(params.clientId || '').trim().slice(0, 200);
  if (!clientId) throw new OauthKlantFout('OAUTH_CLIENT_ID_ONTBREEKT', 400);
  const redirectUri = keurRedirectUri(params.redirectUri);
  const hosts = deps.hosts ?? toegestaneHosts();
  keurUrlMetHosts(params.mcpAdres, hosts);

  let authorizationEndpoint = params.authorizationEndpoint
    ? keurUrlMetHosts(params.authorizationEndpoint, hosts)
    : '';
  let tokenEndpoint = params.tokenEndpoint
    ? keurUrlMetHosts(params.tokenEndpoint, hosts)
    : '';
  let revocationEndpoint = params.revocationEndpoint
    ? keurUrlMetHosts(params.revocationEndpoint, hosts)
    : undefined;

  if (!authorizationEndpoint || !tokenEndpoint) {
    const ontdekt = await ontdekOauthMetadata(params.mcpAdres, { hosts, haler: deps.haler });
    authorizationEndpoint = authorizationEndpoint || ontdekt.authorizationEndpoint;
    tokenEndpoint = tokenEndpoint || ontdekt.tokenEndpoint;
    revocationEndpoint = revocationEndpoint || ontdekt.revocationEndpoint;
  }

  const scopes = [...new Set((params.scopes ?? ['mcp.tools']).map((s) => String(s || '').trim()).filter(Boolean))].slice(0, 20);
  const state = randomBytes(24).toString('base64url');
  const pkce = genereerPkcePaar();
  const expiresAt = new Date(Date.now() + SESSIE_TTL_MS).toISOString();

  const codeVerifierEnvelop = verzegelCodeVerifierPakket(params.userId, params.ruimte, state, {
    cv: pkce.codeVerifier,
    verbindingId: params.verbindingId,
    tokenEndpoint,
    ...(revocationEndpoint ? { revocationEndpoint } : {}),
  });

  const sessieStore = deps.sessieStore ?? pgOauthSessieStore;
  await sessieStore.opslaan({
    state,
    userId: params.userId,
    ruimte: params.ruimte,
    codeVerifierEnvelop,
    codeChallenge: pkce.codeChallenge,
    clientId,
    redirectUri,
    scopes,
    verlooptOp: expiresAt,
  });

  const authUrl = new URL(authorizationEndpoint);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('client_id', clientId);
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('state', state);
  authUrl.searchParams.set('code_challenge', pkce.codeChallenge);
  authUrl.searchParams.set('code_challenge_method', 'S256');
  if (scopes.length) authUrl.searchParams.set('scope', scopes.join(' '));

  return {
    state,
    authorizationUrl: authUrl.toString(),
    codeChallenge: pkce.codeChallenge,
    codeChallengeMethod: 'S256',
    expiresAt,
  };
}

export async function voltooiMcpOauthCallback(params: {
  userId: string;
  ruimte: EcosysteemRuimte;
  state: string;
  code: string;
}, deps: {
  hosts?: readonly string[];
  haler?: OauthHttpHaler;
  sessieStore?: OauthSessieStore;
  vault?: OauthVaultAdapter;
  koppelSleutel?: (userId: string, verbindingId: string, sleutelNaam: string) => Promise<boolean>;
  vlagCheck?: (userId: string) => Promise<boolean>;
} = {}): Promise<{
  ok: true;
  verbindingId: string;
  sleutelNaam: string;
  expiresAt: number;
  scope: string;
}> {
  const aan = deps.vlagCheck ? await deps.vlagCheck(params.userId) : await isMcpKlantOauthAan(params.userId);
  if (!aan) {
    throw new OauthKlantFout(MCP_FOUT.oauthNietKlaar, 400);
  }
  const state = String(params.state || '').trim();
  const code = String(params.code || '').trim();
  if (!state || !code) {
    throw new OauthKlantFout('OAUTH_CALLBACK_INVOER_ONGELDIG', 400);
  }

  const sessieStore = deps.sessieStore ?? pgOauthSessieStore;
  const sessie = await sessieStore.consumeerAtomisch(state, params.userId, params.ruimte);
  if (!sessie) {
    throw new OauthKlantFout('OAUTH_STATE_ONGELDIG_OF_VERBRUIKT', 409);
  }

  let pakket: VerzegeldOauthPakket;
  try {
    pakket = ontzegelCodeVerifierPakket(params.userId, params.ruimte, state, sessie.codeVerifierEnvelop);
  } catch {
    throw new OauthKlantFout('OAUTH_PKCE_ENVELOP_ONGELDIG', 400);
  }
  if (!verifieerPkceS256(pakket.cv, sessie.codeChallenge)) {
    throw new OauthKlantFout('OAUTH_PKCE_MISMATCH', 400);
  }

  const hosts = deps.hosts ?? toegestaneHosts();
  const tokenEndpoint = keurUrlMetHosts(pakket.tokenEndpoint, hosts);
  const haler = deps.haler ?? standaardHaler;

  const form = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    redirect_uri: sessie.redirectUri,
    client_id: sessie.clientId,
    code_verifier: pakket.cv,
  });
  const tokenRes = await haler(tokenEndpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: form.toString(),
  });
  if (!tokenRes.ok) {
    throw new OauthKlantFout('OAUTH_TOKEN_WISSEL_MISLUKT', 502);
  }
  const json = (await tokenRes.json()) as {
    access_token?: unknown;
    refresh_token?: unknown;
    token_type?: unknown;
    expires_in?: unknown;
    scope?: unknown;
  };
  const accessToken = typeof json?.access_token === 'string' ? json.access_token.trim() : '';
  if (!accessToken) {
    throw new OauthKlantFout('OAUTH_ACCESS_TOKEN_ONTBREEKT', 502);
  }
  const expiresIn = Number(json.expires_in);
  const expiresAt = Number.isFinite(expiresIn) && expiresIn > 0
    ? Date.now() + Math.floor(expiresIn) * 1000
    : Date.now() + 3600 * 1000;
  const scope = typeof json.scope === 'string' ? json.scope.trim() : sessie.scopes.join(' ');
  const bundel: OauthTokenBundel = {
    type: 'oauth2',
    accessToken,
    ...(typeof json.refresh_token === 'string' && json.refresh_token.trim()
      ? { refreshToken: json.refresh_token.trim() }
      : {}),
    tokenType: typeof json.token_type === 'string' && json.token_type ? json.token_type : 'Bearer',
    expiresAt,
    scope,
    tokenEndpoint,
    ...(pakket.revocationEndpoint ? { revocationEndpoint: pakket.revocationEndpoint } : {}),
    clientId: sessie.clientId,
    verbindingId: pakket.verbindingId,
  };

  const sleutelNaam = sleutelNaamVoorOauth(pakket.verbindingId);
  const vault = deps.vault ?? standaardVault;
  await vault.bewaar(params.userId, sleutelNaam, JSON.stringify(bundel));
  const koppel = deps.koppelSleutel ?? ((uid, vid, sn) => store.sleutelZetten(uid, vid, sn));
  await koppel(params.userId, pakket.verbindingId, sleutelNaam);

  return {
    ok: true,
    verbindingId: pakket.verbindingId,
    sleutelNaam,
    expiresAt,
    scope,
  };
}

export async function vernieuwMcpOauthToken(params: {
  userId: string;
  verbindingId: string;
  sleutelNaam?: string;
}, deps: {
  hosts?: readonly string[];
  haler?: OauthHttpHaler;
  vault?: OauthVaultAdapter;
  vlagCheck?: (userId: string) => Promise<boolean>;
} = {}): Promise<{ ok: true; accessToken: string; expiresAt: number }> {
  const aan = deps.vlagCheck ? await deps.vlagCheck(params.userId) : await isMcpKlantOauthAan(params.userId);
  if (!aan) throw new OauthKlantFout(MCP_FOUT.oauthNietKlaar, 400);

  const sleutelNaam = params.sleutelNaam || sleutelNaamVoorOauth(params.verbindingId);
  const vault = deps.vault ?? standaardVault;
  const raw = await vault.lees(params.userId, sleutelNaam).catch(() => '');
  const bundel = parseOauthTokenBundel(raw);
  if (!bundel || !bundel.refreshToken || !bundel.tokenEndpoint) {
    throw new OauthKlantFout('OAUTH_REFRESH_NIET_BESCHIKBAAR', 400);
  }

  const hosts = deps.hosts ?? toegestaneHosts();
  const tokenEndpoint = keurUrlMetHosts(bundel.tokenEndpoint, hosts);
  const haler = deps.haler ?? standaardHaler;
  const form = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: bundel.refreshToken,
    client_id: bundel.clientId,
  });
  const res = await haler(tokenEndpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: form.toString(),
  });
  if (!res.ok) throw new OauthKlantFout('OAUTH_REFRESH_MISLUKT', 502);
  const json = (await res.json()) as {
    access_token?: unknown;
    refresh_token?: unknown;
    expires_in?: unknown;
    scope?: unknown;
  };
  const accessToken = typeof json?.access_token === 'string' ? json.access_token.trim() : '';
  if (!accessToken) throw new OauthKlantFout('OAUTH_ACCESS_TOKEN_ONTBREEKT', 502);

  const expiresIn = Number(json.expires_in);
  const expiresAt = Number.isFinite(expiresIn) && expiresIn > 0
    ? Date.now() + Math.floor(expiresIn) * 1000
    : Date.now() + 3600 * 1000;
  const bijgewerkt: OauthTokenBundel = {
    ...bundel,
    accessToken,
    refreshToken: typeof json.refresh_token === 'string' && json.refresh_token.trim()
      ? json.refresh_token.trim()
      : bundel.refreshToken,
    expiresAt,
    ...(typeof json.scope === 'string' ? { scope: json.scope.trim() } : {}),
  };
  await vault.bewaar(params.userId, sleutelNaam, JSON.stringify(bundel === bijgewerkt ? bundel : bijgewerkt));
  return { ok: true, accessToken, expiresAt };
}

export async function trekMcpOauthTokenIn(params: {
  userId: string;
  verbindingId: string;
  sleutelNaam?: string;
}, deps: {
  hosts?: readonly string[];
  haler?: OauthHttpHaler;
  vault?: OauthVaultAdapter;
  koppelSleutel?: (userId: string, verbindingId: string, sleutelNaam: string) => Promise<boolean>;
  vlagCheck?: (userId: string) => Promise<boolean>;
} = {}): Promise<{ ok: true; opAfstandIngetrokken: boolean }> {
  const aan = deps.vlagCheck ? await deps.vlagCheck(params.userId) : await isMcpKlantOauthAan(params.userId);
  if (!aan) throw new OauthKlantFout(MCP_FOUT.oauthNietKlaar, 400);

  const sleutelNaam = params.sleutelNaam || sleutelNaamVoorOauth(params.verbindingId);
  const vault = deps.vault ?? standaardVault;
  const raw = await vault.lees(params.userId, sleutelNaam).catch(() => '');
  const bundel = parseOauthTokenBundel(raw);

  let opAfstandIngetrokken = false;
  if (bundel?.revocationEndpoint) {
    try {
      const hosts = deps.hosts ?? toegestaneHosts();
      const revUrl = keurUrlMetHosts(bundel.revocationEndpoint, hosts);
      const haler = deps.haler ?? standaardHaler;
      const form = new URLSearchParams({
        token: bundel.refreshToken || bundel.accessToken,
        client_id: bundel.clientId,
      });
      const res = await haler(revUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form.toString(),
      });
      opAfstandIngetrokken = res.ok;
    } catch {
      opAfstandIngetrokken = false;
    }
  }

  await vault.verwijder(params.userId, sleutelNaam).catch(() => false);
  const koppel = deps.koppelSleutel ?? ((uid, vid, sn) => store.sleutelZetten(uid, vid, sn));
  await koppel(params.userId, params.verbindingId, '');
  return { ok: true, opAfstandIngetrokken };
}

export async function leesOauthAccessToken(
  userId: string,
  verbindingId: string,
  sleutelNaam: string,
): Promise<string> {
  const aan = await isMcpKlantOauthAan(userId);
  if (!aan) throw new OauthKlantFout(MCP_FOUT.oauthNietKlaar, 400);
  const raw = await readOwnerVaultPlaintext(userId, sleutelNaam).catch(() => '');
  const bundel = parseOauthTokenBundel(raw);
  if (!bundel) throw new OauthKlantFout(MCP_FOUT.geenToegang, 401);
  if (bundel.expiresAt > 0 && Date.now() >= bundel.expiresAt - 30_000 && bundel.refreshToken && bundel.tokenEndpoint) {
    try {
      const nieuw = await vernieuwMcpOauthToken({ userId, verbindingId, sleutelNaam });
      return nieuw.accessToken;
    } catch {
      // Fallback op nog niet verlopen access token indien refresh faalde
    }
  }
  return bundel.accessToken;
}
