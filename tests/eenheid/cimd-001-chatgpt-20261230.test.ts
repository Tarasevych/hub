// CIMD-001 (30.12.2026): сумісність OAuth 2.1 / CIMD (SEP-991 + SEP-3149) для ChatGPT Connectors / Apps на https://mcp.tarasevych.com/gpt.
//  1. Чисті модульні випробування (без бази даних і без зовнішньої мережі):
//     - точний документ https://chatgpt.com/oauth/client.json (token_endpoint_auth_method: "private_key_jwt" +
//       token_endpoint_auth_methods_supported: ["none", "private_key_jwt"] + grant_types із jwt-bearer) → узгоджує "none";
//     - збереження зворотної сумісності з Claude та іншими публічними CIMD-документами без масиву підтримуваних методів;
//     - відхилення всіх небезпечних і несумісних CIMD (відсутність "none", старий client_secret_basic, grant_types без authorization_code,
//       response_types без code, client_secret у публічному документі, розбіжність client_id, SSRF, недозволений redirect_uri, підробка client_name);
//     - узгодженість маршрутів OAuth Discovery (/.well-known/oauth-authorization-server, /.well-known/oauth-authorization-server/oauth2,
//       /.well-known/openid-configuration, /.well-known/oauth-protected-resource/gpt) у server/start.ts та deploy/mcp/server.mjs;
//     - очищення проміжного сховища метаданих (cache / mislukt) та відсутність секретів і маркерів у veiligeCimdUrlVoorLog.
//  2. Наскрізне інтеграційне випробування (проти PostgreSQL 18.6, коли задано DATABASE_URL):
//     - точний запит ChatGPT /oauth2/authorize?...&resource=https%3A%2F%2Fmcp.tarasevych.com%2Fgpt... → схвалення згоди →
//       обмін коду з PKCE S256 на /oauth2/token → оновлення за refresh_token → виклик /gpt MCP initialize, tools/list і whoami →
//       відкликання на /oauth2/revoke → перевірка записів owner.mcp.cimd.denied у app.audit без жодних секретів.
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { spawn, type ChildProcess } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import http from 'node:http';
import net from 'node:net';
import { join } from 'node:path';
import {
  _cimdCacheStand,
  _legeCimdCache,
  CACHE_MAX,
  CimdFoutmelding,
  cimdKlant,
  diagnoseCimdAdres,
  httpsOphaler,
  isCimdClientId,
  isNietPubliekIp,
  valideerCimd,
  veiligeCimdUrlVoorLog,
  veiligeLookup,
  type CimdOorzaak,
  type Ophaler,
} from '../../backend/mcp-cimd';
import * as c from '../../backend/mcp-connector';
import * as st from '../../backend/mcp-connector-opslag';
import * as v2 from '../../backend/connector-v2';
import { _resetDemping } from '../../backend/beheer-journaal';
import { agentPrmUrl, agentUrl, redirectPastBijAgent, slugUitResource } from '../../shared/connector-v2/agenten';
import { STANDAARD } from '../../shared/connector-v2/rechten';
import { closePool, getPool } from '../../server/platform/pg';

const CHATGPT_CLIENT_ID = 'https://chatgpt.com/oauth/client.json';
const CHATGPT_REDIRECT_URI = 'https://chatgpt.com/connector_platform_oauth_redirect';
const CHATGPT_RESOURCE = 'https://mcp.tarasevych.com/gpt';

/** Het exacte metadatadocument van https://chatgpt.com/oauth/client.json (30.12.2026). */
const CHATGPT_CLIENT_JSON = Object.freeze({
  client_id: CHATGPT_CLIENT_ID,
  client_uri: 'https://chatgpt.com/',
  client_ip_ranges_uri: 'https://openai.com/chatgpt-connectors-oauth.json',
  redirect_uris: [CHATGPT_REDIRECT_URI],
  client_name: 'ChatGPT',
  logo_uri: 'https://persistent.oaistatic.com/sonic/misc/openai-logo.png',
  token_endpoint_auth_method: 'private_key_jwt',
  token_endpoint_auth_methods_supported: ['none', 'private_key_jwt'],
  grant_types: ['authorization_code', 'refresh_token', 'urn:ietf:params:oauth:grant-type:jwt-bearer'],
  response_types: ['code'],
  token_endpoint_auth_signing_alg: 'RS256',
  jwks_uri: 'https://chatgpt.com/oauth/jwks.json',
});

/** De exacte authorize-aanvraag van ChatGPT Connectors naar https://mcp.tarasevych.com/oauth2/authorize. */
const EXACTE_CHATGPT_AUTHORIZE_URL =
  'https://mcp.tarasevych.com/oauth2/authorize?response_type=code' +
  '&client_id=https%3A%2F%2Fchatgpt.com%2Foauth%2Fclient.json' +
  '&redirect_uri=https%3A%2F%2Fchatgpt.com%2Fconnector_platform_oauth_redirect' +
  '&scope=machines' +
  '&code_challenge=Pw-fGx3qpgzziuAy8fgn4F8-gHAL0UT-5qfEvr_tsU8' +
  '&code_challenge_method=S256' +
  '&resource=https%3A%2F%2Fmcp.tarasevych.com%2Fgpt' +
  '&state=oauth_s_6b34ce17552881918ee66b8b5f6cfdac' +
  '&ui_locales=uk-UA';

const CLAUDE_CLIENT_ID = 'https://claude.ai/oauth/mcp-client.json';
const CLAUDE_REDIRECT_URI = 'https://claude.ai/api/mcp/auth_callback';
const CLAUDE_CLIENT_JSON = Object.freeze({
  client_id: CLAUDE_CLIENT_ID,
  client_name: 'Claude',
  redirect_uris: [CLAUDE_REDIRECT_URI],
  token_endpoint_auth_method: 'none',
});

const pkce = () => {
  const verifier = randomBytes(32).toString('base64url');
  return { verifier, challenge: createHash('sha256').update(verifier).digest('base64url') };
};
const parseBody = (r: { body: string }) => (r.body ? JSON.parse(r.body) : null);
const kop = (r: { headers: Record<string, string> }, naam: string) =>
  Object.entries(r.headers).find(([k]) => k.toLowerCase() === naam.toLowerCase())?.[1] ?? '';
const form = (o: Record<string, string>) => new URLSearchParams(o).toString();

const vrijPoort = (): Promise<number> => new Promise((res, rej) => {
  const s = net.createServer();
  s.listen(0, '127.0.0.1', () => {
    const p = (s.address() as net.AddressInfo).port;
    s.close((err) => (err ? rej(err) : res(p)));
  });
});

function httpVerzoek(
  poort: number,
  method: string,
  pad: string,
  opties: { headers?: Record<string, string>; body?: string } = {},
): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: string }> {
  return new Promise((res, rej) => {
    const req = http.request({ host: '127.0.0.1', port: poort, method, path: pad, headers: opties.headers }, (antw) => {
      const delen: Buffer[] = [];
      antw.on('data', (d) => delen.push(d));
      antw.on('end', () => res({ status: antw.statusCode ?? 0, headers: antw.headers, body: Buffer.concat(delen).toString('utf8') }));
    });
    req.on('error', rej);
    if (opties.body) req.write(opties.body);
    req.end();
  });
}

export async function main(): Promise<number> {
  let fouten = 0;
  let ok = 0;
  const is = (voorwaarde: boolean, melding: string, detail = '') => {
    if (voorwaarde) ok++;
    else {
      fouten++;
      console.error(`✗ ${melding}${detail ? ` — ${detail}` : ''}`);
    }
  };

  const regels = { redirectToegestaan: c.redirectUriAllowed, naamFout: c.klantNaamFout };

  // ================================================================ 1. SEP-3149: exact ChatGPT client.json en varianten
  {
    const gptKlant = valideerCimd(CHATGPT_CLIENT_JSON, CHATGPT_CLIENT_ID, regels);
    is(
      gptKlant.client_id === CHATGPT_CLIENT_ID
        && gptKlant.client_name === 'ChatGPT'
        && JSON.stringify(gptKlant.redirect_uris) === JSON.stringify([CHATGPT_REDIRECT_URI])
        && gptKlant.token_endpoint_auth_method === 'none',
      'valideerCimd: exact ChatGPT client.json onderhandelt token_endpoint_auth_method = "none"',
      JSON.stringify(gptKlant),
    );

    // Claude en andere publieke CIMD-klanten (met of zonder token_endpoint_auth_method / token_endpoint_auth_methods_supported)
    const claudeKlant = valideerCimd(CLAUDE_CLIENT_JSON, CLAUDE_CLIENT_ID, regels);
    is(
      claudeKlant.client_name === 'Claude' && claudeKlant.token_endpoint_auth_method === 'none',
      'valideerCimd: Claude CIMD met token_endpoint_auth_method = "none" blijft werken',
    );
    const zonderMethode = valideerCimd(
      { client_id: CLAUDE_CLIENT_ID, client_name: 'Claude', redirect_uris: [CLAUDE_REDIRECT_URI] },
      CLAUDE_CLIENT_ID,
      regels,
    );
    is(zonderMethode.token_endpoint_auth_method === 'none', 'valideerCimd: publieke CIMD zonder auth-veld blijft standaard "none"');

    const metLijstZonderVoorkeur = valideerCimd(
      {
        client_id: CHATGPT_CLIENT_ID,
        client_name: 'ChatGPT',
        redirect_uris: [CHATGPT_REDIRECT_URI],
        token_endpoint_auth_methods_supported: ['private_key_jwt', 'none'],
        grant_types: ['authorization_code'],
        response_types: ['code'],
      },
      CHATGPT_CLIENT_ID,
      regels,
    );
    is(
      metLijstZonderVoorkeur.token_endpoint_auth_method === 'none',
      'valideerCimd: token_endpoint_auth_methods_supported met "none" zonder voorkeursveld slaagt',
    );
  }

  // ================================================================ 2. Weigering van onveilige of onverenigbare CIMD-documenten
  {
    const verwachtWeigering = (doc: unknown, id: string, verwachteOorzaak: CimdOorzaak, omschrijving: string) => {
      try {
        valideerCimd(doc, id, regels);
        is(false, `had moeten weigeren: ${omschrijving}`);
      } catch (e) {
        is(
          e instanceof CimdFoutmelding && e.code === 'CIMD_ONGELDIG' && e.oorzaak === verwachteOorzaak,
          `weigert ${omschrijving} → CIMD_ONGELDIG (${verwachteOorzaak})`,
          e instanceof CimdFoutmelding ? `${e.code} / ${e.oorzaak}: ${e.message}` : String(e),
        );
      }
    };

    verwachtWeigering(
      { ...CHATGPT_CLIENT_JSON, token_endpoint_auth_methods_supported: ['private_key_jwt'] },
      CHATGPT_CLIENT_ID,
      'auth_methode_niet_ondersteund',
      'token_endpoint_auth_methods_supported zonder "none"',
    );
    verwachtWeigering(
      { ...CHATGPT_CLIENT_JSON, token_endpoint_auth_methods_supported: ['client_secret_basic', 'client_secret_post'] },
      CHATGPT_CLIENT_ID,
      'auth_methode_niet_ondersteund',
      'alleen client_secret-methoden zonder "none"',
    );
    verwachtWeigering(
      { ...CHATGPT_CLIENT_JSON, token_endpoint_auth_methods_supported: [] },
      CHATGPT_CLIENT_ID,
      'auth_methoden_ongeldig',
      'lege lijst token_endpoint_auth_methods_supported',
    );
    verwachtWeigering(
      { ...CHATGPT_CLIENT_JSON, token_endpoint_auth_methods_supported: 'none' },
      CHATGPT_CLIENT_ID,
      'auth_methoden_ongeldig',
      'token_endpoint_auth_methods_supported als tekenreeks i.p.v. lijst',
    );
    verwachtWeigering(
      { ...CHATGPT_CLIENT_JSON, token_endpoint_auth_methods_supported: ['none', ''] },
      CHATGPT_CLIENT_ID,
      'auth_methoden_ongeldig',
      'lege tekenreeks in token_endpoint_auth_methods_supported',
    );
    verwachtWeigering(
      { ...CHATGPT_CLIENT_JSON, token_endpoint_auth_method: '' },
      CHATGPT_CLIENT_ID,
      'auth_methode_ongeldig',
      'lege token_endpoint_auth_method naast geldige lijst',
    );
    verwachtWeigering(
      { ...CLAUDE_CLIENT_JSON, token_endpoint_auth_method: 'client_secret_basic' },
      CLAUDE_CLIENT_ID,
      'auth_methode_niet_ondersteund',
      'oud formaat token_endpoint_auth_method = "client_secret_basic"',
    );
    verwachtWeigering(
      { ...CLAUDE_CLIENT_JSON, token_endpoint_auth_method: 'private_key_jwt' },
      CLAUDE_CLIENT_ID,
      'auth_methode_niet_ondersteund',
      'oud formaat token_endpoint_auth_method = "private_key_jwt" zonder lijst',
    );
    verwachtWeigering(
      { ...CHATGPT_CLIENT_JSON, grant_types: ['refresh_token', 'urn:ietf:params:oauth:grant-type:jwt-bearer'] },
      CHATGPT_CLIENT_ID,
      'grant_types_zonder_authorization_code',
      'grant_types zonder "authorization_code"',
    );
    verwachtWeigering(
      { ...CHATGPT_CLIENT_JSON, grant_types: [] },
      CHATGPT_CLIENT_ID,
      'grant_types_ongeldig',
      'lege grant_types',
    );
    verwachtWeigering(
      { ...CHATGPT_CLIENT_JSON, response_types: ['token'] },
      CHATGPT_CLIENT_ID,
      'response_types_zonder_code',
      'response_types zonder "code"',
    );
    verwachtWeigering(
      { ...CHATGPT_CLIENT_JSON, response_types: 'code' },
      CHATGPT_CLIENT_ID,
      'response_types_ongeldig',
      'response_types geen lijst',
    );
    verwachtWeigering(
      { ...CHATGPT_CLIENT_JSON, client_secret: 'geheim-mag-nooit-in-cimd' },
      CHATGPT_CLIENT_ID,
      'client_secret_verboden',
      'client_secret in publiek CIMD-document',
    );
    verwachtWeigering(
      { ...CHATGPT_CLIENT_JSON, client_id: 'https://evil.example/oauth/client.json' },
      CHATGPT_CLIENT_ID,
      'client_id_afwijkend',
      'client_id wijkt af van het documentadres',
    );
    verwachtWeigering(
      { ...CHATGPT_CLIENT_JSON, redirect_uris: ['https://evil.example/callback'] },
      CHATGPT_CLIENT_ID,
      'redirect_uris_ongeldig',
      'niet-toegestane redirect_uri',
    );
    verwachtWeigering(
      { ...CHATGPT_CLIENT_JSON, client_name: 'Claude' },
      CHATGPT_CLIENT_ID,
      'client_name_afgewezen',
      'client_name van een andere AI-aanbieder bij chatgpt.com redirect_uri',
    );
    // Cyrillische С (U+0421) in plaats van Latijnse C (ANTISPOOF-001)
    verwachtWeigering(
      { ...CHATGPT_CLIENT_JSON, client_name: '\u0421hatGPT' },
      CHATGPT_CLIENT_ID,
      'client_name_afgewezen',
      'nagebootste client_name met Cyrillische letter',
    );
    verwachtWeigering(
      { ...CHATGPT_CLIENT_JSON, client_name: 'Ви (з сайту)' },
      CHATGPT_CLIENT_ID,
      'client_name_afgewezen',
      'gereserveerde client_name',
    );

    // SSRF- en adrescontroles blijven onverzwakt
    for (const slechtAdres of [
      'https://127.0.0.1/client.json',
      'https://[::1]/client.json',
      'https://10.77.0.10/client.json',
      'https://169.254.169.254/latest/meta-data',
      'http://chatgpt.com/oauth/client.json',
      'https://gebruiker:geheim@chatgpt.com/oauth/client.json',
      'https://chatgpt.com:8443/oauth/client.json',
      'https://chatgpt.com/',
      'https://chatgpt.com/oauth/client.json#frag',
    ]) {
      is(!isCimdClientId(slechtAdres), `isCimdClientId weigert: ${veiligeCimdUrlVoorLog(slechtAdres).adres}`);
    }
    is(diagnoseCimdAdres('https://127.0.0.1/client.json').code === 'CIMD_SSRF_GEBLOKKEERD', 'IP-letterlijk krijgt CIMD_SSRF_GEBLOKKEERD');
    is(diagnoseCimdAdres('http://chatgpt.com/oauth/client.json').code === 'CIMD_ADRES', 'http-adres krijgt CIMD_ADRES');
    for (const ip of ['127.0.0.1', '10.77.0.10', '172.16.5.4', '192.168.0.1', '169.254.169.254', '100.64.0.1', '::1', 'fe80::1', 'fd00::1', '::ffff:127.0.0.1']) {
      is(isNietPubliekIp(ip), `SSRF blokkeert niet-publiek IP ${ip}`);
    }
    const nepDns = (adressen: Array<{ address: string; family: number }>) => ((_h: string, _o: unknown, cb: (e: null, a: unknown) => void) => cb(null, adressen)) as never;
    const dnsCode = await new Promise<string>((res) => veiligeLookup('chatgpt.com', {}, (e) => res(e ? String(e.code) : 'OK'), nepDns([{ address: '104.18.32.47', family: 4 }, { address: '10.77.0.10', family: 4 }])));
    is(dnsCode === 'CIMD_SSRF_GEBLOKKEERD', 'veiligeLookup blokkeert gemengd DNS-antwoord met privé-IP');
    try {
      await httpsOphaler('https://127.0.0.1/client.json');
      is(false, 'httpsOphaler had 127.0.0.1 moeten blokkeren');
    } catch (e) {
      is(e instanceof CimdFoutmelding && e.code === 'CIMD_SSRF_GEBLOKKEERD', 'httpsOphaler blokkeert 127.0.0.1 zonder verbinding');
    }

    // Agentbinding van terugkeeradres en resource
    is(slugUitResource(CHATGPT_RESOURCE) === 'gpt', 'slugUitResource herkent https://mcp.tarasevych.com/gpt als gpt');
    is(redirectPastBijAgent('gpt', CHATGPT_REDIRECT_URI), 'chatgpt.com redirect hoort bij /gpt');
    is(!redirectPastBijAgent('claude', CHATGPT_REDIRECT_URI), 'chatgpt.com redirect wordt geweigerd op /claude');
    is(!redirectPastBijAgent('gpt', CLAUDE_REDIRECT_URI), 'claude.ai redirect wordt geweigerd op /gpt');
  }

  // ================================================================ 3. Geheimvrij logformaat en hygiëne van cache / mislukt
  {
    const metGeheim = 'https://gebruiker:zeer_geheim_wachtwoord@chatgpt.com/oauth/client.json?api_key=sk_live_geheim123&token=mcpa_geheim456#fragment_geheim';
    const veilig = veiligeCimdUrlVoorLog(metGeheim);
    const samengevat = JSON.stringify(veilig);
    is(
      veilig.adres === 'https://chatgpt.com/oauth/client.json'
        && veilig.host === 'chatgpt.com'
        && veilig.heeftQuery === true
        && !/zeer_geheim|sk_live|mcpa_geheim|fragment_geheim/.test(samengevat),
      'veiligeCimdUrlVoorLog verwijdert inloggegevens, query-geheimen en fragment volledig',
      samengevat,
    );
    const kapotMetAtInWachtwoord = 'https://user:geheim@123@bad[host/pad?token=sk_kapot_999#frag_kapot';
    const veiligKapot = veiligeCimdUrlVoorLog(kapotMetAtInWachtwoord);
    is(
      veiligKapot.adres === 'https://bad[host/pad'
        && veiligKapot.heeftQuery === true
        && !/user|geheim|123|sk_kapot_999|frag_kapot/.test(JSON.stringify(veiligKapot)),
      'veiligeCimdUrlVoorLog verwijdert ook wachtwoorden met @ in een ongeldig URL-adres',
      JSON.stringify(veiligKapot),
    );

    _legeCimdCache();
    // Negatief → positief → ongeldig document wist verouderde positieve waarde
    let poging = 0;
    const wisselOphaler: Ophaler = async () => {
      poging++;
      if (poging === 1) return { status: 503, contentType: 'application/json', body: '{}', cacheControl: '' };
      if (poging === 2) return { status: 200, contentType: 'application/json', body: JSON.stringify(CHATGPT_CLIENT_JSON), cacheControl: 'max-age=120' };
      return { status: 200, contentType: 'application/json', body: JSON.stringify({ ...CHATGPT_CLIENT_JSON, token_endpoint_auth_methods_supported: ['private_key_jwt'] }), cacheControl: 'max-age=120' };
    };
    try { await cimdKlant(CHATGPT_CLIENT_ID, regels, wisselOphaler, 1_000_000); is(false, 'poging 1 moest falen'); }
    catch (e) { is(e instanceof CimdFoutmelding && e.code === 'CIMD_STATUS' && e.oorzaak === 'http_status_niet_200', 'mislukte ophaling bewaart code + oorzaak'); }
    is(_cimdCacheStand().negatief === 1 && _cimdCacheStand().positief === 0, 'negatieve ingang staat in mislukt');
    // Binnen 60 s komt dezelfde fout uit mislukt inclusief oorzaak, zonder nieuwe netwerkoproep
    try { await cimdKlant(CHATGPT_CLIENT_ID, regels, wisselOphaler, 1_000_000 + 10_000); is(false, 'negatieve cache moest weigeren'); }
    catch (e) { is(poging === 1 && e instanceof CimdFoutmelding && e.oorzaak === 'http_status_niet_200', 'negatieve opslag geeft dezelfde oorzaak terug zonder ophalen'); }
    // Na 61 s slaagt poging 2 en ruimt zij de oude mislukt-ingang op
    const goed = await cimdKlant(CHATGPT_CLIENT_ID, regels, wisselOphaler, 1_000_000 + 61_000);
    is(goed.token_endpoint_auth_method === 'none' && _cimdCacheStand().positief === 1 && _cimdCacheStand().negatief === 0, 'geslaagde ophaling wist oude mislukt-ingang');
    // Na het verlopen van max-age wordt het document ongeldig (poging 3): de oude positieve waarde moet ook verdwijnen
    try { await cimdKlant(CHATGPT_CLIENT_ID, regels, wisselOphaler, 1_000_000 + 200_000); is(false, 'poging 3 moest weigeren'); }
    catch (e) { is(e instanceof CimdFoutmelding && e.code === 'CIMD_ONGELDIG', 'ongeldig geworden document geweigerd'); }
    is(_cimdCacheStand().positief === 0 && _cimdCacheStand().negatief === 1, 'CIMD_ONGELDIG verwijdert verouderde positieve ingang (veilig bij drukte)');

    // Harde bovengrens CACHE_MAX voor positieve opslag, ook als geen enkele ingang verlopen is
    _legeCimdCache();
    for (let i = 0; i < CACHE_MAX + 25; i++) {
      const cid = `https://klant-${i}.chatgpt.com/oauth/client.json`;
      await cimdKlant(cid, regels, async () => ({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ...CHATGPT_CLIENT_JSON, client_id: cid }),
        cacheControl: 'max-age=3600',
      }), 2_000_000);
    }
    is(_cimdCacheStand().positief === CACHE_MAX, `positieve CIMD-opslag blijft begrensd op ${CACHE_MAX} (${_cimdCacheStand().positief})`);
    _legeCimdCache();
  }

  // ================================================================ 4. OAuth Discovery & Protected Resource Metadata consistentie
  {
    const asm = parseBody(c.authorizationServerMetadata());
    const gptPrm = parseBody(v2.prm('gpt'));
    is(
      asm.issuer === 'https://mcp.tarasevych.com/oauth2'
        && asm.authorization_endpoint === 'https://mcp.tarasevych.com/oauth2/authorize'
        && asm.token_endpoint === 'https://mcp.tarasevych.com/oauth2/token'
        && asm.registration_endpoint === 'https://mcp.tarasevych.com/oauth2/register'
        && asm.revocation_endpoint === 'https://mcp.tarasevych.com/oauth2/revoke'
        && JSON.stringify(asm.token_endpoint_auth_methods_supported) === '["none"]'
        && !asm.token_endpoint_auth_methods_supported.includes('private_key_jwt')
        && JSON.stringify(asm.revocation_endpoint_auth_methods_supported) === '["none"]'
        && JSON.stringify(asm.code_challenge_methods_supported) === '["S256"]'
        && asm.client_id_metadata_document_supported === true
        && asm.authorization_response_iss_parameter_supported === true,
      'authorizationServerMetadata: issuer = https://mcp.tarasevych.com/oauth2, alleen "none" + PKCE S256 + CIMD, geen private_key_jwt',
      JSON.stringify(asm),
    );
    is(
      gptPrm.resource === CHATGPT_RESOURCE
        && JSON.stringify(gptPrm.authorization_servers) === '["https://mcp.tarasevych.com/oauth2"]'
        && gptPrm.scopes_supported.includes('machines'),
      'PRM voor /gpt wijst exact naar resource https://mcp.tarasevych.com/gpt en issuer https://mcp.tarasevych.com/oauth2',
      JSON.stringify(gptPrm),
    );
    const onbekendGpt = v2.unauthorizedV2('gpt');
    is(
      onbekendGpt.statusCode === 401 && kop(onbekendGpt, 'www-authenticate').includes(`resource_metadata="${agentPrmUrl('gpt')}"`),
      '401 op /gpt verwijst naar https://mcp.tarasevych.com/gpt/.well-known/oauth-protected-resource',
    );

    const startBron = readFileSync('server/start.ts', 'utf8');
    for (const pad of [
      '/.well-known/oauth-authorization-server',
      '/.well-known/oauth-authorization-server/oauth2',
      '/oauth2/.well-known/oauth-authorization-server',
      '/.well-known/openid-configuration',
      '/.well-known/openid-configuration/oauth2',
      '/oauth2/.well-known/openid-configuration',
    ]) {
      is(startBron.includes(`'${pad}': '/api/mcp-connector/asm'`), `server/start.ts koppelt ${pad} aan /api/mcp-connector/asm`);
    }

    // Controleer dat deploy/mcp/server.mjs al deze ontdekkingspaden en /gpt naar de hoofdapp doorstuurt (inclusief afsluitende /)
    const nepAppPoort = await vrijPoort();
    const deurPoort = await vrijPoort();
    await mkdir('rapporten', { recursive: true });
    const tmpMap = await mkdtemp(join('rapporten', 'mr-cimd-deur-'));
    const gezienDoorApp: string[] = [];
    const nepApp = http.createServer((req, res) => {
      gezienDoorApp.push(`${req.method} ${req.url}`);
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ doorgestuurd: req.url, host: req.headers.host }));
    });
    await new Promise<void>((r) => nepApp.listen(nepAppPoort, '127.0.0.1', () => r()));
    let deurProc: ChildProcess | null = null;
    try {
      deurProc = spawn(process.execPath, ['deploy/mcp/server.mjs'], {
        env: {
          ...process.env,
          MCP_PORT: String(deurPoort),
          MCP_APP_URL: `http://127.0.0.1:${nepAppPoort}`,
          MCP_ISSUER: 'https://mcp.tarasevych.com',
          MCP_STATE_FILE: join(tmpMap, 'sessions.json'),
          MCP_INTERN_SLEUTEL: join(tmpMap, 'intern.sleutel'),
          MCP_AGENTPADEN: 'app',
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      await new Promise<void>((res, rej) => {
        const timer = setTimeout(() => rej(new Error('tijdslimiet bij starten van deploy/mcp/server.mjs')), 5000);
        deurProc!.stdout!.on('data', (d: Buffer) => {
          if (d.toString('utf8').includes('mijn-ruimte-mcp')) { clearTimeout(timer); res(); }
        });
        deurProc!.once('exit', (code) => { clearTimeout(timer); rej(new Error(`deur stopte vroeg (${code})`)); });
      });
      for (const [vraagPad, verwachtPad] of [
        ['/.well-known/oauth-authorization-server', '/.well-known/oauth-authorization-server'],
        ['/.well-known/oauth-authorization-server/', '/.well-known/oauth-authorization-server'],
        ['/.well-known/oauth-authorization-server/oauth2', '/.well-known/oauth-authorization-server/oauth2'],
        ['/.well-known/oauth-authorization-server/oauth2/', '/.well-known/oauth-authorization-server/oauth2'],
        ['/.well-known/openid-configuration', '/.well-known/openid-configuration'],
        ['/.well-known/openid-configuration/oauth2', '/.well-known/openid-configuration/oauth2'],
        ['/.well-known/oauth-protected-resource/gpt', '/.well-known/oauth-protected-resource/gpt'],
        ['/gpt/.well-known/oauth-protected-resource', '/gpt/.well-known/oauth-protected-resource'],
        ['/gpt', '/gpt'],
        ['/oauth2/authorize?client_id=x', '/oauth2/authorize?client_id=x'],
      ] as const) {
        const antw = await httpVerzoek(deurPoort, 'GET', vraagPad);
        const j = JSON.parse(antw.body || '{}');
        is(
          antw.status === 200 && j.doorgestuurd === verwachtPad && j.host === 'mcp.tarasevych.com',
          `deploy/mcp/server.mjs stuurt ${vraagPad} door als ${verwachtPad}`,
          antw.body,
        );
      }
    } finally {
      if (deurProc) { deurProc.kill(); await new Promise((r) => deurProc!.once('exit', r)); }
      await new Promise<void>((r) => nepApp.close(() => r()));
      await rm(tmpMap, { recursive: true, force: true }).catch(() => undefined);
    }
  }

  // ================================================================ 5. End-to-end integratie tegen PostgreSQL (ChatGPT + Claude + DCR + audit)
  if (!process.env.DATABASE_URL_SYSTEM && !process.env.DATABASE_URL) {
    console.log(`OVERGESLAGEN cimd-001-chatgpt (database-integratie): geen DATABASE_URL; ${ok} pure controles uitgevoerd`);
    if (fouten) { console.error(`cimd-001-chatgpt: ${fouten} fout(en), ${ok} goed`); return 1; }
    console.log(`✓ cimd-001-chatgpt: ${ok} controles goed`);
    return 0;
  }

  const sys = getPool('systeem');
  const gebruikerId = `cimd-gpt-${randomUUID()}`;
  const gebruikteClients = new Set<string>();
  await sys.query(
    "INSERT INTO app.records (tbl, id, data) VALUES ('users', $1, $2)",
    [gebruikerId, { email: `${gebruikerId}@test.invalid`, name: 'CIMD Proefgebruiker', role: 'member', status: 'approved', entitlements: ['api-platform'] }],
  );

  const gptOphaler: Ophaler = async (url) => {
    if (url === CHATGPT_CLIENT_ID) {
      return {
        status: 200,
        contentType: 'application/json; charset=utf-8',
        body: JSON.stringify(CHATGPT_CLIENT_JSON),
        cacheControl: 'public, max-age=3600',
      };
    }
    if (url === CLAUDE_CLIENT_ID) {
      return {
        status: 200,
        contentType: 'application/json; charset=utf-8',
        body: JSON.stringify(CLAUDE_CLIENT_JSON),
        cacheControl: 'public, max-age=3600',
      };
    }
    return { status: 404, contentType: 'application/json', body: '{}', cacheControl: '' };
  };

  try {
    _legeCimdCache();
    _resetDemping();

    // 5a. Exacte vastgelegde ChatGPT authorize-URL (met de originele code_challenge en ui_locales=uk-UA) geeft 302 naar /agents?consent=...
    const exacteUrl = new URL(EXACTE_CHATGPT_AUTHORIZE_URL);
    const exacteQuery = Object.fromEntries(exacteUrl.searchParams.entries());
    const exactAntw = await c.authorize(exacteQuery, '198.51.100.41', gptOphaler);
    gebruikteClients.add(CHATGPT_CLIENT_ID);
    const exactLoc = kop(exactAntw, 'location');
    const exactRid = exactLoc.includes('consent=') ? new URL(exactLoc).searchParams.get('consent') || '' : '';
    is(
      exactAntw.statusCode === 302 && exactLoc.startsWith('https://mcp.tarasevych.com/agents?consent=') && exactRid.length >= 30,
      'exacte ChatGPT /oauth2/authorize-aanvraag geeft 302 naar het toestemmingsvenster (geen 400 CIMD_ONGELDIG)',
      `${exactAntw.statusCode} ${exactLoc || exactAntw.body}`,
    );
    const info = await c.consentInfo(exactRid, gebruikerId);
    is(
      !!info
        && info.clientName === 'ChatGPT'
        && info.naam === 'ChatGPT'
        && info.klant === 'chatgpt'
        && info.agent === 'gpt'
        && info.geverifieerd === true
        && info.redirectHost === 'chatgpt.com'
        && info.redirectAdres === CHATGPT_REDIRECT_URI,
      'consentInfo voor ChatGPT CIMD herkent geverifieerde ChatGPT-identiteit en agent gpt',
      JSON.stringify(info),
    );
    // Weiger dit eerste losse verzoek netjes zodat de rij niet open blijft staan
    const geweigerdBesluit = await c.consentDecide(gebruikerId, exactRid, false);
    is(
      'redirect' in geweigerdBesluit
        && new URL(geweigerdBesluit.redirect).searchParams.get('error') === 'access_denied'
        && new URL(geweigerdBesluit.redirect).searchParams.get('state') === 'oauth_s_6b34ce17552881918ee66b8b5f6cfdac'
        && new URL(geweigerdBesluit.redirect).searchParams.get('iss') === c.ISSUER,
      'afwijzen van toestemming stuurt state en RFC 9207 iss terug naar ChatGPT redirect_uri',
    );

    // 5b. Volledige ChatGPT keten: /oauth2/authorize → purgeStale-veiligheid → toestemming → /oauth2/token (PKCE S256) → refresh_token → /gpt initialize + tools/list + tools/call → /oauth2/revoke
    const gptPkce = pkce();
    const authAntw = await c.authorize({
      ...exacteQuery,
      code_challenge: gptPkce.challenge,
    }, '198.51.100.41', gptOphaler);
    const authCookie = kop(authAntw, 'set-cookie').split(';')[0] || '';
    const rid = new URL(kop(authAntw, 'location')).searchParams.get('consent') || '';
    is(
      rid.length >= 30 && await c.consentBindingKlopt(rid, authCookie) && !(await c.consentBindingKlopt(rid, '')),
      'authorize zet __Host-mr_mcpb-bindingscookie voor dezelfde browser',
    );

    // Zet created_at van de CIMD-klant > 2 dagen terug zonder actief token: purgeStale() mag het lopende autorisatieverzoek NIET wissen!
    await sys.query(`UPDATE app.mcp_oauth_clients SET created_at = now() - interval '3 days' WHERE client_id = $1`, [CHATGPT_CLIENT_ID]);
    await st.purgeStale();
    is((await c.consentInfo(rid, gebruikerId)) !== null, 'purgeStale verwijdert een oudere CIMD-klantrij NIET zolang er een autorisatieverzoek loopt');

    const keuze = { kanten: ['gebruiker'], sleutels: STANDAARD(['gebruiker']) };
    const besluit = await c.consentDecide(gebruikerId, rid, true, '1u', 'prive', keuze);
    is('redirect' in besluit, 'toestemming voor ChatGPT /gpt goedgekeurd', JSON.stringify(besluit));
    const terugUrl = new URL('redirect' in besluit ? besluit.redirect : 'https://invalid.example/');
    const authCode = terugUrl.searchParams.get('code') || '';
    is(
      terugUrl.origin + terugUrl.pathname === CHATGPT_REDIRECT_URI
        && authCode.length >= 32
        && terugUrl.searchParams.get('state') === 'oauth_s_6b34ce17552881918ee66b8b5f6cfdac'
        && terugUrl.searchParams.get('iss') === 'https://mcp.tarasevych.com/oauth2',
      'goedkeuring keert terug naar ChatGPT met eenmalige code, state en iss',
    );

    // Verkeerde resource vóór verbruik (onbekend doel) wordt geweigerd met 400 invalid_target zonder de code te verbranden
    const foutDoel = await c.token(form({
      grant_type: 'authorization_code',
      client_id: CHATGPT_CLIENT_ID,
      code: authCode,
      code_verifier: gptPkce.verifier,
      redirect_uri: CHATGPT_REDIRECT_URI,
      resource: 'https://evil.example/gpt',
    }));
    is(foutDoel.statusCode === 400 && parseBody(foutDoel)?.error === 'invalid_target', 'onbekende resource op /oauth2/token → 400 invalid_target');

    // Echte inwisseling met PKCE S256 als publieke klant ('none')
    const tokAntw = await c.token(form({
      grant_type: 'authorization_code',
      client_id: CHATGPT_CLIENT_ID,
      code: authCode,
      code_verifier: gptPkce.verifier,
      redirect_uri: CHATGPT_REDIRECT_URI,
      resource: CHATGPT_RESOURCE,
    }));
    const tok = parseBody(tokAntw);
    is(
      tokAntw.statusCode === 200
        && tok?.token_type === 'Bearer'
        && /^mcpa_/.test(String(tok?.access_token || ''))
        && /^mcpr_/.test(String(tok?.refresh_token || ''))
        && tok?.scope === 'machines'
        && tok?.expires_in === 3600,
      'ChatGPT wisselt code + PKCE S256 op /oauth2/token in voor Bearer access_token en refresh_token',
      tokAntw.body,
    );

    // Tweede poging met dezelfde code faalt (eenmalige code)
    const herhaalCode = await c.token(form({
      grant_type: 'authorization_code',
      client_id: CHATGPT_CLIENT_ID,
      code: authCode,
      code_verifier: gptPkce.verifier,
      redirect_uri: CHATGPT_REDIRECT_URI,
    }));
    is(herhaalCode.statusCode === 400 && parseBody(herhaalCode)?.error === 'invalid_grant', 'autorisatiecode is strikt eenmalig');

    // Vernieuwen met refresh_token (inclusief RFC 8707 resource-controle)
    const verkeerdeRefreshResource = await c.token(form({
      grant_type: 'refresh_token',
      client_id: CHATGPT_CLIENT_ID,
      refresh_token: tok.refresh_token,
      resource: 'https://mcp.tarasevych.com/claude',
    }));
    is(
      verkeerdeRefreshResource.statusCode === 400 && parseBody(verkeerdeRefreshResource)?.error === 'invalid_target',
      'refresh_token voor /gpt weigert resource van een andere agent (/claude) zonder de grant te breken',
    );

    const verversAntw = await c.token(form({
      grant_type: 'refresh_token',
      client_id: CHATGPT_CLIENT_ID,
      refresh_token: tok.refresh_token,
      resource: CHATGPT_RESOURCE,
    }));
    const ververst = parseBody(verversAntw);
    is(
      verversAntw.statusCode === 200
        && /^mcpa_/.test(String(ververst?.access_token || ''))
        && /^mcpr_/.test(String(ververst?.refresh_token || ''))
        && ververst.access_token !== tok.access_token
        && ververst.refresh_token !== tok.refresh_token,
      'ChatGPT vernieuwt tokens via refresh_token-rotatie als publieke klant',
    );
    // Oude access_token is direct ongeldig op /gpt
    const oudOpGpt = await v2.rpc('gpt', `Bearer ${tok.access_token}`, JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }));
    is(oudOpGpt.statusCode === 401, 'geroteerd oud access_token geeft direct 401 op /gpt');

    // MCP /gpt aanroepen: initialize, tools/list en tools/call (tonen_mijn_account)
    const initAntw = await v2.rpc('gpt', `Bearer ${ververst.access_token}`, JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2025-11-25', clientInfo: { name: 'ChatGPT', version: '1.0' }, capabilities: {} },
    }));
    const initJson = parseBody(initAntw);
    is(
      initAntw.statusCode === 200
        && initJson?.result?.protocolVersion === '2025-11-25'
        && initJson?.result?.serverInfo?.name === 'mijn-ruimte-gpt'
        && typeof initJson?.result?.instructions === 'string'
        && initJson.result.instructions.includes('_gpt_'),
      '/gpt MCP initialize slaagt voor ChatGPT met serverInfo mijn-ruimte-gpt',
      initAntw.body.slice(0, 200),
    );

    const lijstAntw = await v2.rpc('gpt', `Bearer ${ververst.access_token}`, JSON.stringify({
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/list',
      params: {},
    }));
    const lijstTools = (parseBody(lijstAntw)?.result?.tools ?? []) as Array<{ name: string }>;
    const toolNamen = lijstTools.map((t) => t.name);
    is(
      lijstAntw.statusCode === 200
        && toolNamen.length > 0
        && toolNamen.includes('tonen_mijn_account_gpt_ai_tarasevych_com_gebruiker')
        && toolNamen.every((n) => n.includes('_gpt_') && n.endsWith('_tarasevych_com_gebruiker')),
      '/gpt MCP tools/list levert uitsluitend toegestane _gpt_-hulpmiddelen van de gebruiker',
      toolNamen.slice(0, 5).join(','),
    );

    const whoamiAntw = await v2.rpc('gpt', `Bearer ${ververst.access_token}`, JSON.stringify({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: 'tonen_mijn_account_gpt_ai_tarasevych_com_gebruiker', arguments: {} },
    }));
    const whoamiInhoud = JSON.parse(parseBody(whoamiAntw)?.result?.content?.[0]?.text || '{}');
    is(
      whoamiAntw.statusCode === 200
        && whoamiInhoud?.account?.email === `${gebruikerId}@test.invalid`
        && whoamiInhoud?.connection?.agent === 'gpt'
        && whoamiInhoud?.connection?.client === 'ChatGPT',
      '/gpt tools/call tonen_mijn_account bevestigt gekoppeld account en client ChatGPT',
    );

    // Agent-isolatie: ChatGPT-token werkt niet op /claude en niet op /mcp
    is(
      (await v2.rpc('claude', `Bearer ${ververst.access_token}`, JSON.stringify({ jsonrpc: '2.0', id: 4, method: 'tools/list' }))).statusCode === 401
        && (await c.rpcPost(`Bearer ${ververst.access_token}`, JSON.stringify({ jsonrpc: '2.0', id: 5, method: 'tools/list' }))).statusCode === 401,
      'ChatGPT /gpt-token wordt geweigerd op /claude en op het oude /mcp (401)',
    );

    // Intrekken via /oauth2/revoke (ook als JSON-body van een publieke klant)
    const intrekAntw = await c.revoke(JSON.stringify({ client_id: CHATGPT_CLIENT_ID, token: ververst.refresh_token }));
    const naIntrek = await v2.rpc('gpt', `Bearer ${ververst.access_token}`, JSON.stringify({ jsonrpc: '2.0', id: 6, method: 'tools/list' }));
    is(intrekAntw.statusCode === 200 && naIntrek.statusCode === 401, '/oauth2/revoke trekt de CIMD-koppeling van ChatGPT direct in');

    // 5b-http. Echte HTTP-verzoeken op server/start.ts (Host: mcp.tarasevych.com) voor discovery, /oauth2/authorize (uit cache), /oauth2/token en /gpt
    await mkdir('rapporten', { recursive: true });
    const distMap = await mkdtemp(join('rapporten', 'mr-cimd-dist-'));
    await writeFile(join(distMap, 'index.html'), '<!doctype html><title>spa</title>');
    const vorigeDist = process.env.DIST_DIR;
    process.env.DIST_DIR = distMap;
    let echteServer: http.Server | null = null;
    try {
      // Vullen van de positieve CIMD-opslag voor CHATGPT_CLIENT_ID zodat /oauth2/authorize op de echte HTTP-server geen extern netwerk aanroept
      _legeCimdCache();
      await cimdKlant(CHATGPT_CLIENT_ID, regels, gptOphaler);
      echteServer = (await import('../../server/start')).createServer();
      await new Promise<void>((r) => echteServer!.listen(0, '127.0.0.1', () => r()));
      const srvPoort = (echteServer.address() as net.AddressInfo).port;
      const mcpKop = { host: 'mcp.tarasevych.com' };

      for (const asmPad of [
        '/.well-known/oauth-authorization-server',
        '/.well-known/oauth-authorization-server/',
        '/.well-known/oauth-authorization-server/oauth2',
        '/.well-known/oauth-authorization-server/oauth2/',
        '/.well-known/openid-configuration',
        '/.well-known/openid-configuration/oauth2',
      ]) {
        const r = await httpVerzoek(srvPoort, 'GET', asmPad, { headers: mcpKop });
        const j = JSON.parse(r.body || '{}');
        is(
          r.status === 200 && j.issuer === 'https://mcp.tarasevych.com/oauth2' && JSON.stringify(j.token_endpoint_auth_methods_supported) === '["none"]',
          `HTTP GET ${asmPad} op mcp.tarasevych.com geeft RFC 8414 metadata met issuer /oauth2 en auth ["none"]`,
          `${r.status} ${r.body.slice(0, 120)}`,
        );
      }

      for (const prmPad of ['/.well-known/oauth-protected-resource/gpt', '/gpt/.well-known/oauth-protected-resource']) {
        const r = await httpVerzoek(srvPoort, 'GET', prmPad, { headers: mcpKop });
        const j = JSON.parse(r.body || '{}');
        is(
          r.status === 200 && j.resource === CHATGPT_RESOURCE && JSON.stringify(j.authorization_servers) === '["https://mcp.tarasevych.com/oauth2"]',
          `HTTP GET ${prmPad} op mcp.tarasevych.com geeft RFC 9728 metadata voor /gpt`,
        );
      }

      const httpPkce = pkce();
      const httpAuthPad = `/oauth2/authorize?${form({
        response_type: 'code',
        client_id: CHATGPT_CLIENT_ID,
        redirect_uri: CHATGPT_REDIRECT_URI,
        scope: 'machines',
        code_challenge: httpPkce.challenge,
        code_challenge_method: 'S256',
        resource: CHATGPT_RESOURCE,
        state: 'http_e2e_state',
        ui_locales: 'uk-UA',
      })}`;
      const httpAuth = await httpVerzoek(srvPoort, 'GET', httpAuthPad, { headers: mcpKop });
      const httpLoc = String(httpAuth.headers.location || '');
      const httpRid = httpLoc.includes('consent=') ? new URL(httpLoc).searchParams.get('consent') || '' : '';
      is(httpAuth.status === 302 && httpRid.length >= 30, 'HTTP GET /oauth2/authorize op mcp.tarasevych.com geeft 302 met consent-id');
      const httpBesluit = await c.consentDecide(gebruikerId, httpRid, true, '1u', 'prive', keuze);
      const httpCode = 'redirect' in httpBesluit ? new URL(httpBesluit.redirect).searchParams.get('code') || '' : '';

      const httpTokAntw = await httpVerzoek(srvPoort, 'POST', '/oauth2/token', {
        headers: { ...mcpKop, 'content-type': 'application/x-www-form-urlencoded' },
        body: form({
          grant_type: 'authorization_code',
          client_id: CHATGPT_CLIENT_ID,
          code: httpCode,
          code_verifier: httpPkce.verifier,
          redirect_uri: CHATGPT_REDIRECT_URI,
          resource: CHATGPT_RESOURCE,
        }),
      });
      const httpTok = JSON.parse(httpTokAntw.body || '{}');
      is(httpTokAntw.status === 200 && /^mcpa_/.test(String(httpTok.access_token || '')), 'HTTP POST /oauth2/token geeft 200 met Bearer token');

      const httpInit = await httpVerzoek(srvPoort, 'POST', '/gpt', {
        headers: {
          ...mcpKop,
          origin: 'https://chatgpt.com',
          authorization: `Bearer ${httpTok.access_token}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25' } }),
      });
      const httpLijst = await httpVerzoek(srvPoort, 'POST', '/gpt', {
        headers: {
          ...mcpKop,
          authorization: `Bearer ${httpTok.access_token}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} }),
      });
      const httpVreemdeOrigin = await httpVerzoek(srvPoort, 'POST', '/gpt', {
        headers: {
          ...mcpKop,
          origin: 'https://evil.example',
          authorization: `Bearer ${httpTok.access_token}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'ping' }),
      });
      is(
        httpInit.status === 200
          && JSON.parse(httpInit.body)?.result?.serverInfo?.name === 'mijn-ruimte-gpt'
          && httpLijst.status === 200
          && Array.isArray(JSON.parse(httpLijst.body)?.result?.tools)
          && httpVreemdeOrigin.status === 403,
        'HTTP POST /gpt ondersteunt initialize (met Origin https://chatgpt.com), tools/list (server-naar-server) en weigert vreemde Origin met 403',
      );
      await c.revoke(form({ client_id: CHATGPT_CLIENT_ID, token: httpTok.refresh_token }));
    } finally {
      if (echteServer) await new Promise<void>((r) => echteServer!.close(() => r()));
      if (vorigeDist === undefined) delete process.env.DIST_DIR;
      else process.env.DIST_DIR = vorigeDist;
      await rm(distMap, { recursive: true, force: true }).catch(() => undefined);
    }

    // 5c. Compatibiliteit met Claude CIMD én klassieke DCR blijft volledig behouden
    const claudePkce = pkce();
    const claudeAuth = await c.authorize({
      response_type: 'code',
      client_id: CLAUDE_CLIENT_ID,
      redirect_uri: CLAUDE_REDIRECT_URI,
      code_challenge: claudePkce.challenge,
      code_challenge_method: 'S256',
      resource: agentUrl('claude'),
      state: 'claude-cimd-state',
    }, '198.51.100.42', gptOphaler);
    gebruikteClients.add(CLAUDE_CLIENT_ID);
    const claudeRid = new URL(kop(claudeAuth, 'location')).searchParams.get('consent') || '';
    const claudeBesluit = await c.consentDecide(gebruikerId, claudeRid, true, '1u', 'prive', keuze);
    const claudeCode = 'redirect' in claudeBesluit ? new URL(claudeBesluit.redirect).searchParams.get('code') || '' : '';
    const claudeTok = parseBody(await c.token(form({
      grant_type: 'authorization_code',
      client_id: CLAUDE_CLIENT_ID,
      code: claudeCode,
      code_verifier: claudePkce.verifier,
      redirect_uri: CLAUDE_REDIRECT_URI,
    })));
    const claudeInit = parseBody(await v2.rpc('claude', `Bearer ${claudeTok?.access_token}`, JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2025-11-25' },
    })));
    is(
      claudeAuth.statusCode === 302 && !!claudeTok?.access_token && claudeInit?.result?.serverInfo?.name === 'mijn-ruimte-claude',
      'Claude CIMD-koppeling op /claude blijft ongewijzigd werken',
    );

    const dcrReg = parseBody(await c.registerClient(JSON.stringify({ client_name: 'Claude', redirect_uris: [CLAUDE_REDIRECT_URI] }), '198.51.100.43'));
    if (dcrReg?.client_id) gebruikteClients.add(String(dcrReg.client_id));
    is(/^mcpc_/.test(String(dcrReg?.client_id || '')) && dcrReg?.token_endpoint_auth_method === 'none', 'klassieke DCR-registratie blijft ongewijzigd werken');

    // 5d. Auditlogboek owner.mcp.cimd.denied bevat oorzaak en agent, maar NOOIT geheimen of queryparameters
    _legeCimdCache();
    _resetDemping();
    const vijandigBasis = `https://vijandig-${randomUUID().slice(0, 8)}.chatgpt.com/oauth/client.json`;
    const vijandigMetGeheim = `${vijandigBasis}?api_key=sk_geheim_999888&access_token=mcpa_geheim_777666`;
    const vijandigAntw = await c.authorize({
      response_type: 'code',
      client_id: vijandigMetGeheim,
      redirect_uri: CHATGPT_REDIRECT_URI,
      code_challenge: pkce().challenge,
      code_challenge_method: 'S256',
      resource: CHATGPT_RESOURCE,
      state: 'vijandig',
    }, '198.51.100.44', async () => ({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        ...CHATGPT_CLIENT_JSON,
        client_id: vijandigMetGeheim,
        token_endpoint_auth_methods_supported: ['private_key_jwt'],
      }),
      cacheControl: 'no-store',
    }));
    is(
      vijandigAntw.statusCode === 400 && vijandigAntw.body === 'Unknown client (CIMD_ONGELDIG)' && !kop(vijandigAntw, 'location'),
      'onverenigbare CIMD op /oauth2/authorize geeft 400 Unknown client (CIMD_ONGELDIG) en leidt nooit om',
      `${vijandigAntw.statusCode} ${vijandigAntw.body}`,
    );

    const ipPoging = await c.authorize({
      response_type: 'code',
      client_id: 'https://127.0.0.1/client.json?secret=lek_ip_geheim',
      redirect_uri: CHATGPT_REDIRECT_URI,
      code_challenge: pkce().challenge,
      code_challenge_method: 'S256',
      resource: CHATGPT_RESOURCE,
    }, '198.51.100.45');
    is(
      ipPoging.statusCode === 400 && ipPoging.body === 'Unknown client (CIMD_SSRF_GEBLOKKEERD)',
      'IP-letterlijk CIMD-adres op /oauth2/authorize geeft direct 400 Unknown client (CIMD_SSRF_GEBLOKKEERD)',
      `${ipPoging.statusCode} ${ipPoging.body}`,
    );

    const auditRijen = (await sys.query(
      `SELECT details FROM app.audit WHERE action = 'owner.mcp.cimd.denied' ORDER BY id DESC LIMIT 10`,
    )).rows.map((r) => r.details as Record<string, unknown>);
    const vijandigLog = auditRijen.find((d) => d.client === vijandigBasis);
    const ipLog = auditRijen.find((d) => d.client === 'https://127.0.0.1/client.json');
    const alleLogTekst = JSON.stringify(auditRijen);
    is(
      !!vijandigLog
        && vijandigLog.code === 'CIMD_ONGELDIG'
        && vijandigLog.oorzaak === 'auth_methode_niet_ondersteund'
        && vijandigLog.agent === 'gpt'
        && vijandigLog.heeftQuery === true
        && !!ipLog
        && ipLog.code === 'CIMD_SSRF_GEBLOKKEERD'
        && ipLog.oorzaak === 'ip_letterlijk_geblokkeerd'
        && !/sk_geheim_999888|mcpa_geheim_777666|lek_ip_geheim/.test(alleLogTekst),
      'owner.mcp.cimd.denied logt exacte code, oorzaak en agent zonder enig geheim of query-token',
      JSON.stringify({ vijandigLog, ipLog }),
    );

    // 5e. Bescherming van app.audit tegen overstroming vanaf één IP met willekeurige ongeldige of interne URL's
    _resetDemping();
    const voorFloodId = Number((await sys.query(`SELECT COALESCE(MAX(id), 0)::bigint AS m FROM app.audit WHERE action = 'owner.mcp.cimd.denied'`)).rows[0]?.m ?? 0);
    const floodIp = '203.0.113.88';
    for (let i = 0; i < 25; i++) {
      const r = await c.authorize({
        response_type: 'code',
        client_id: `http://flood-${randomUUID()}.example/c.json`,
        redirect_uri: CHATGPT_REDIRECT_URI,
        code_challenge: pkce().challenge,
        code_challenge_method: 'S256',
        resource: CHATGPT_RESOURCE,
      }, floodIp);
      if (r.statusCode !== 400) fouten++;
    }
    for (let i = 0; i < 10; i++) {
      const r = await c.authorize({
        response_type: 'code',
        client_id: `https://127.0.0.1/flood-${randomUUID()}.json`,
        redirect_uri: CHATGPT_REDIRECT_URI,
        code_challenge: pkce().challenge,
        code_challenge_method: 'S256',
        resource: CHATGPT_RESOURCE,
      }, floodIp);
      if (r.statusCode !== 400) fouten++;
    }
    const naFloodRijen = (await sys.query(
      `SELECT details FROM app.audit WHERE action = 'owner.mcp.cimd.denied' AND id > $1 ORDER BY id ASC`,
      [voorFloodId],
    )).rows.map((r) => r.details as Record<string, unknown>);
    is(
      naFloodRijen.length === 2
        && naFloodRijen.filter((d) => d.code === 'CIMD_ADRES').length === 1
        && naFloodRijen.filter((d) => d.code === 'CIMD_SSRF_GEBLOKKEERD').length === 1,
      '25× willekeurige http-URL + 10× 127.0.0.1 vanaf één IP schrijven hoogstens 1 regel per (code, oorzaak) in app.audit',
      `geschreven=${naFloodRijen.length}: ${JSON.stringify(naFloodRijen)}`,
    );
  } finally {
    _legeCimdCache();
    _resetDemping();
    const clientLijst = [...gebruikteClients];
    if (clientLijst.length) {
      await sys.query(
        "DELETE FROM app.ai_toegang WHERE soort = 'mcp-koppeling' AND onderwerp_id IN (SELECT id::text FROM app.mcp_oauth_tokens WHERE user_id = $1)",
        [gebruikerId],
      ).catch(() => undefined);
      await sys.query('DELETE FROM app.mcp_oauth_tokens WHERE user_id = $1', [gebruikerId]).catch(() => undefined);
      await sys.query('DELETE FROM app.mcp_oauth_auth WHERE user_id = $1 OR client_id = ANY($2)', [gebruikerId, clientLijst]).catch(() => undefined);
      await sys.query(
        `DELETE FROM app.mcp_oauth_clients c
          WHERE c.client_id = ANY($1)
            AND NOT EXISTS (SELECT 1 FROM app.mcp_oauth_tokens t WHERE t.client_id = c.client_id)
            AND NOT EXISTS (SELECT 1 FROM app.mcp_oauth_auth a WHERE a.client_id = c.client_id)`,
        [clientLijst],
      ).catch(() => undefined);
    }
    await sys.query('DELETE FROM app.connector_v2_voorkeur WHERE user_id = $1', [gebruikerId]).catch(() => undefined);
    await sys.query('DELETE FROM app.ai_toegang WHERE user_id = $1', [gebruikerId]).catch(() => undefined);
    await sys.query("DELETE FROM app.records WHERE tbl = 'users' AND id = $1", [gebruikerId]).catch(() => undefined);
    await closePool();
  }

  if (fouten) { console.error(`cimd-001-chatgpt: ${fouten} fout(en), ${ok} goed`); return 1; }
  console.log(`✓ cimd-001-chatgpt: ${ok} controles goed`);
  return 0;
}
