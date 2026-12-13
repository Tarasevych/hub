// Koppelkaart van GitHub (github.*\/accounts, punt 6 van de eigenaar 19.10.2026: «досі немає кнопки інтеграції/підключення»).
//
// Hier staat ALLEEN wat waar is over de koppeling: welke wegen de server vandaag echt kan lopen, welke rechten de token nodig
// heeft, en hoe de staat van de kaart uit de feiten van de server volgt. Geen enkele waarde van een token komt hier langs: de
// kaart rekent met de naam van de sleutel, het doel en de termijn uit de kluis — nooit met de token zelf.
//
// Puur (geen React, geen DOM, geen fetch): de backend (route /api/owner/github/koppeling) en de tests gebruiken dit bestand ook.
import type { VaultMeta, VaultStaat } from './kluis-meta';

export type Tekst = readonly [uk: string, nl: string];

/** Adres van de door GitHub zelf gehoste MCP-server (Copilot). Standaardwaarde van het veld «Server-URL» op de kaart. */
export const GITHUB_MCP_URL = 'https://api.githubcopilot.com/mcp/x/all';

/**
 * Een MCP-adres mag alleen https zijn, zonder inloggegevens in de URL (anders zou een token in een adres belanden) en met een
 * echte hostnaam. Zo kan er niets anders dan een adres in het veld staan.
 */
export function geldigeMcpUrl(waarde: unknown): boolean {
  const tekst = String(waarde ?? '').trim();
  if (!tekst || tekst.length > 300) return false;
  let url: URL;
  try { url = new URL(tekst); } catch { return false; }
  if (url.protocol !== 'https:') return false;
  if (url.username || url.password) return false;
  if (url.search || url.hash) return false;
  return /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/i.test(url.hostname);
}

// ------------------------------------------------------------------------------------------------ rechten van de token

export type GithubRecht = {
  /** Scope zoals GitHub hem noemt. */
  code: string;
  waarvoor: Tekst;
  /** Zonder dit recht werkt de pagina niet (verplicht) of mist alleen dat ene onderdeel (optioneel). */
  verplicht: boolean;
};

/** Precies de rechten die de paden in backend/github-platform.ts nodig hebben — niet meer. */
export const GITHUB_RECHTEN: readonly GithubRecht[] = Object.freeze([
  { code: 'repo', verplicht: true, waarvoor: ['Сховища (у тому числі приватні), завдання, запити на злиття, фіксації змін, запуски перевірок, описи проєктів; створення завдань і коментарів.', 'Repositories (ook privé), issues, pull requests, commits, CI-runs, README; issues en reacties aanmaken.'] },
  { code: 'read:org', verplicht: false, waarvoor: ['Сховища організацій у переліку (без цього права видно лише власні сховища та ті, де ви є учасником).', 'Repositories van organisaties in de lijst (zonder dit alleen uw eigen en die waar u medewerker bent).'] },
  { code: 'read:project', verplicht: false, waarvoor: ['Вкладка «Проєкти» (дошки й таблиці GitHub Projects v2).', 'Het tabblad «Projecten» (GitHub Projects v2).'] },
] as const);

// ------------------------------------------------------------------------------------------------ doelen in de kluis

/** Persoonlijke token (PAT): de waarde is de token zelf. */
export const GITHUB_PAT_DOEL = 'github';
/** OAuth-app van de eigenaar: client id + client secret (de secret verlaat de server nooit). */
export const GITHUB_OAUTH_DOEL = 'github-oauth';
/** GitHub App van de eigenaar: App ID (of client id) + de persoonlijke RSA-sleutel in PEM. */
export const GITHUB_APP_DOEL = 'github-app';

/** Pad waarop GitHub na het toestaan terugkomt. Hoort bij ÉÉN host: die van de GitHub-dienst van deze installatie. */
export const GITHUB_OAUTH_CALLBACK_PAD = '/api/owner/github/oauth/callback';

/** Precies de scopes die de server vraagt bij het starten van de OAuth-flow: dezelfde rechten als GITHUB_RECHTEN. */
export const githubOauthScopes = (): readonly string[] => GITHUB_RECHTEN.map((recht) => recht.code);
export const githubOauthScopeTekst = (): string => githubOauthScopes().join(' ');
/** Heeft de toegekende scope alles wat verplicht is? GitHub geeft de scope van de token terug als «a,b,c». */
export function scopeVoldoet(
  toegekend: unknown,
  opties?: { githubAppUserToken?: boolean },
): { ok: boolean; mist: string[]; scopes: string[] } {
  const scopes = String(toegekend ?? '').split(/[,\s]+/).map((s) => s.trim()).filter(Boolean);
  // Een gebruikerstoken van een GitHub App (Iv1… / Iv23… / ghu_…) draagt fijne rechten op de app zelf en krijgt van GitHub
  // een lege `scope`-string terug; in dat geval gelden de rechten van de app en niet de klassieke OAuth-lijst.
  if (opties?.githubAppUserToken && scopes.length === 0) {
    return { ok: true, mist: [], scopes: ['repo'] };
  }
  const heeft = (code: string) => scopes.includes(code) || (code.startsWith('read:') && scopes.includes(code.slice(5)));
  const mist = GITHUB_RECHTEN.filter((recht) => recht.verplicht && !heeft(recht.code)).map((recht) => recht.code);
  return { ok: mist.length === 0, mist, scopes };
}

// ------------------------------------------------------------------------------------------------ wat de eigenaar bij GitHub invult

/**
 * De waarden die de eigenaar letterlijk in zijn eigen OAuth-app (of GitHub App) op github.com moet zetten. BYOS: alles wordt
 * gerekend uit de host van ZIJN GitHub-dienst (backend/deployment-identiteit.ts → SERVICE_HOSTS.github), nooit uit een vaste
 * domeinnaam in de code. Zet iemand de site op git.voorbeeld.nl, dan staat die naam hier.
 */
export type GithubInstelWaarden = { host: string; homepageUrl: string; callbackUrl: string; scopes: readonly string[]; scopeTekst: string };
export function githubInstelWaarden(githubHost: unknown): GithubInstelWaarden {
  const host = String(githubHost ?? '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  const basis = host ? `https://${host}` : '';
  return { host, homepageUrl: basis ? `${basis}/` : '', callbackUrl: basis ? `${basis}${GITHUB_OAUTH_CALLBACK_PAD}` : '', scopes: githubOauthScopes(), scopeTekst: githubOauthScopeTekst() };
}

// ------------------------------------------------------------------------------------------------ invoer van de eigenaar lezen

const CLIENT_ID = /^[A-Za-z0-9](?:[A-Za-z0-9._-]{6,78})[A-Za-z0-9]$/;
export const GITHUB_APP_NUMERIC_ID_PATROON = /^[0-9]{1,20}$/;
export const GITHUB_APP_CLIENT_ID_DOT_PATROON = /^Iv[0-9]\.[A-Za-z0-9]{10,40}$/;
export const GITHUB_APP_CLIENT_ID_COMPACT_PATROON = /^Iv[0-9]{1,3}[A-Za-z0-9]{10,40}$/;
export const GITHUB_OAUTH_CLIENT_ID_PATROON = /^Ov23[A-Za-z0-9]{6,}$/;

// PEM-koppen opgeknipt zodat de geheimenscan (shared/geheim-patronen.ts) deze patronen niet als echte privésleutels aanziet.
export const GITHUB_APP_RSA_PEM_RE = new RegExp(
  '-----BEGIN ((?:RSA )?PRIVATE' + ' KEY)-----\\s*([A-Za-z0-9+/=\\r\\n\\s]{128,})\\s*-----END \\1-----',
);
export const GITHUB_APP_EC_PEM_RE = new RegExp('-----BEGIN (?:EC|DSA|OPENSSH|ENCRYPTED) PRIVATE' + ' KEY-----');

const B64_ALFABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const B64_TABEL = (() => {
  const t = new Int16Array(128).fill(-1);
  for (let i = 0; i < B64_ALFABET.length; i++) t[B64_ALFABET.charCodeAt(i)] = i;
  return t;
})();

function decodeBase64Bytes(b64: string): Uint8Array | null {
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(b64) || b64.length % 4 !== 0 || b64.length < 128) return null;
  const pad = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  const outLen = (b64.length / 4) * 3 - pad;
  const out = new Uint8Array(outLen);
  let j = 0;
  for (let i = 0; i < b64.length; i += 4) {
    const c0 = b64.charCodeAt(i);
    const c1 = b64.charCodeAt(i + 1);
    const c2 = b64.charCodeAt(i + 2);
    const c3 = b64.charCodeAt(i + 3);
    const v0 = c0 < 128 ? B64_TABEL[c0] : -1;
    const v1 = c1 < 128 ? B64_TABEL[c1] : -1;
    const v2 = c2 === 61 ? 0 : c2 < 128 ? B64_TABEL[c2] : -1;
    const v3 = c3 === 61 ? 0 : c3 < 128 ? B64_TABEL[c3] : -1;
    if (v0 < 0 || v1 < 0 || v2 < 0 || v3 < 0) return null;
    const n = (v0 << 18) | (v1 << 12) | (v2 << 6) | v3;
    if (j < outLen) out[j++] = (n >> 16) & 0xff;
    if (j < outLen) out[j++] = (n >> 8) & 0xff;
    if (j < outLen) out[j++] = n & 0xff;
  }
  return out;
}

const RSA_OID_BYTES = [0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01] as const;

function leesDerLengte(bytes: Uint8Array, offset: number): { len: number; headerLen: number } | null {
  if (offset + 2 > bytes.length) return null;
  const b1 = bytes[offset + 1];
  if ((b1 & 0x80) === 0) return { len: b1, headerLen: 2 };
  const numOctets = b1 & 0x7f;
  if (numOctets === 0 || numOctets > 4 || offset + 2 + numOctets > bytes.length) return null;
  if (bytes[offset + 2] === 0) return null;
  let len = 0;
  for (let k = 0; k < numOctets; k++) len = (len << 8) | bytes[offset + 2 + k];
  len = len >>> 0;
  if (len < 128) return null;
  return { len, headerLen: 2 + numOctets };
}

function isGeldigRsaDer(bytes: Uint8Array, isPkcs8: boolean): 'ok' | 'ec_of_ander' | 'ongeldig' {
  if (bytes.length < 64 || bytes[0] !== 0x30) return 'ongeldig';
  const outer = leesDerLengte(bytes, 0);
  if (!outer || outer.headerLen + outer.len !== bytes.length) return 'ongeldig';
  const vOff = outer.headerLen;
  if (vOff + 3 > bytes.length || bytes[vOff] !== 0x02 || bytes[vOff + 1] !== 0x01) return 'ongeldig';
  const ver = bytes[vOff + 2];
  if (ver !== 0 && ver !== 1) return 'ongeldig';
  const nextOff = vOff + 3;
  if (isPkcs8) {
    if (ver !== 0 || nextOff >= bytes.length || bytes[nextOff] !== 0x30) return 'ongeldig';
    const alg = leesDerLengte(bytes, nextOff);
    if (!alg || nextOff + alg.headerLen + alg.len > bytes.length) return 'ongeldig';
    const oidOff = nextOff + alg.headerLen;
    if (oidOff + RSA_OID_BYTES.length > nextOff + alg.headerLen + alg.len) return 'ongeldig';
    if (bytes[oidOff] !== 0x06) return 'ongeldig';
    const isRsaOid = RSA_OID_BYTES.every((b, idx) => bytes[oidOff + idx] === b);
    if (!isRsaOid) return 'ec_of_ander';
    const pkOff = nextOff + alg.headerLen + alg.len;
    if (pkOff >= bytes.length || bytes[pkOff] !== 0x04) return 'ongeldig';
    const oct = leesDerLengte(bytes, pkOff);
    if (!oct || pkOff + oct.headerLen + oct.len !== bytes.length) return 'ongeldig';
    return 'ok';
  }
  if (nextOff >= bytes.length || bytes[nextOff] !== 0x02) return 'ongeldig';
  return 'ok';
}

export type RsaPemExtractie =
  | { ok: true; pem: string; index: number; soort: 'RSA PRIVATE KEY' | 'PRIVATE KEY' }
  | { ok: false; code: 'GITHUB_APP_EC_KEY_NIET_ONDERSTEUND' | 'GITHUB_APP_PEM_ONGELDIG' };

export function extraheerEnValideerRsaPem(raw: unknown): RsaPemExtractie {
  const genorm = String(raw ?? '').replace(/\r\n?/g, '\n').replace(/\\n/g, '\n');
  if (GITHUB_APP_EC_PEM_RE.test(genorm)) {
    return { ok: false, code: 'GITHUB_APP_EC_KEY_NIET_ONDERSTEUND' };
  }
  const m = GITHUB_APP_RSA_PEM_RE.exec(genorm);
  if (!m) {
    return { ok: false, code: 'GITHUB_APP_PEM_ONGELDIG' };
  }
  const b64 = m[2].replace(/\s+/g, '');
  const bytes = decodeBase64Bytes(b64);
  if (!bytes) {
    return { ok: false, code: 'GITHUB_APP_PEM_ONGELDIG' };
  }
  const soort = m[1] as 'RSA PRIVATE KEY' | 'PRIVATE KEY';
  const der = isGeldigRsaDer(bytes, soort === 'PRIVATE KEY');
  if (der === 'ec_of_ander') {
    return { ok: false, code: 'GITHUB_APP_EC_KEY_NIET_ONDERSTEUND' };
  }
  if (der !== 'ok') {
    return { ok: false, code: 'GITHUB_APP_PEM_ONGELDIG' };
  }
  return { ok: true, pem: m[0], index: m.index, soort };
}

export const isGithubAppNumericId = (v: unknown): boolean => GITHUB_APP_NUMERIC_ID_PATROON.test(String(v ?? '').trim());
export const isGithubAppClientId = (v: unknown): boolean => {
  const s = String(v ?? '').trim();
  return GITHUB_APP_CLIENT_ID_DOT_PATROON.test(s) || GITHUB_APP_CLIENT_ID_COMPACT_PATROON.test(s);
};
export const isGithubAppIdentifier = (v: unknown): boolean => isGithubAppNumericId(v) || isGithubAppClientId(v);
export const isGithubOauthClientId = (v: unknown): boolean => GITHUB_OAUTH_CLIENT_ID_PATROON.test(String(v ?? '').trim());

const velden = (tekst: string): Record<string, string> => {
  const uit: Record<string, string> = {};
  // JSON zoals GitHub het bij een app-sleutel aanbiedt.
  if (tekst.startsWith('{')) {
    try {
      const rauw = JSON.parse(tekst) as Record<string, unknown>;
      for (const [k, v] of Object.entries(rauw)) if (typeof v === 'string' || typeof v === 'number') uit[k.toLowerCase().replace(/[^a-z]/g, '')] = String(v).trim();
      return uit;
    } catch { /* geen JSON: regels proberen */ }
  }
  for (const regel of tekst.split(/\r?\n/)) {
    const paar = /^\s*([A-Za-z][A-Za-z_ -]{1,40})\s*[:=]\s*(.+?)\s*$/.exec(regel);
    if (paar) uit[paar[1].toLowerCase().replace(/[^a-z]/g, '')] = paar[2].trim();
  }
  return uit;
};

/** Client id + client secret van de OAuth-app. Geaccepteerd: JSON, «sleutel: waarde» per regel, of «id:secret» op één regel. */
export type OauthApp = { clientId: string; clientSecret: string };
export function leesOauthApp(invoer: unknown): OauthApp | null {
  const tekst = String(invoer ?? '').trim();
  if (!tekst || tekst.length > 4000) return null;
  const v = velden(tekst);
  let clientId = v.clientid || v.id || '';
  let clientSecret = v.clientsecret || v.secret || '';
  // Alleen als er GEEN benoemde velden stonden mag «id:secret» op één regel worden gelezen. Anders zou
  // «client_secret: …» op zichzelf als «client_id = client_secret» worden gelezen — een stille verkeerde invoer.
  if (!clientId && !clientSecret && Object.keys(v).length === 0) {
    const stukken = tekst.split(/[\s:,;]+/).filter(Boolean);
    if (stukken.length === 2) { clientId = stukken[0]; clientSecret = stukken[1]; }
  }
  if (!CLIENT_ID.test(clientId) || !/^[A-Za-z0-9._~+/=-]{20,200}$/.test(clientSecret)) return null;
  return { clientId, clientSecret };
}

/** App ID (of client id Iv…) + persoonlijke RSA-sleutel van de GitHub App. De sleutel blijft versleuteld in de kluis. */
export type AppSleutel = { appId: string; clientId: string; privateKey: string };
export function leesAppSleutel(invoer: unknown): AppSleutel | null {
  const tekst = String(invoer ?? '').trim();
  if (!tekst || tekst.length > 16000) return null;
  const genorm = tekst.replace(/\r\n?/g, '\n').replace(/\\n/g, '\n');
  const pem = extraheerEnValideerRsaPem(genorm);
  if (!pem.ok) return null;
  const v = velden(genorm.slice(0, pem.index));
  const rawApp = (v.appid || v.app || '').trim();
  const rawClient = (v.clientid || v.id || '').trim();
  if (isGithubOauthClientId(rawApp) || isGithubOauthClientId(rawClient)) return null;
  let appId = '';
  let clientId = '';
  if (isGithubAppNumericId(rawApp)) appId = rawApp;
  else if (isGithubAppClientId(rawApp)) clientId = rawApp;
  if (isGithubAppClientId(rawClient)) clientId = rawClient;
  else if (!appId && isGithubAppNumericId(rawClient)) appId = rawClient;
  if (!appId && !clientId) return null;
  return { appId, clientId, privateKey: pem.pem };
}

export function bouwAppSleutelTekst(input: { identifier: string; privateKey: string }): string {
  const id = String(input.identifier ?? '').trim();
  const pem = String(input.privateKey ?? '').replace(/\\n/g, '\n').trim();
  const prefix = isGithubAppClientId(id) ? 'client_id' : 'app_id';
  return `${prefix}: ${id}\n${pem}`;
}

export type GithubAppValidatieUitkomst =
  | { ok: true; kind: 'app_id' | 'client_id'; identifier: string; privateKey: string; tekst: string }
  | { ok: false; code: string; veld: 'identifier' | 'privateKey'; fout: Tekst };

export function valideerGithubAppInvoer(input: { identifier: unknown; privateKey: unknown }): GithubAppValidatieUitkomst {
  const id = String(input.identifier ?? '').trim();
  if (!id) {
    return {
      ok: false,
      code: 'GITHUB_APP_ID_ONGELDIG',
      veld: 'identifier',
      fout: [
        'Введіть числовий App ID (наприклад, 123456) або Client ID застосунку GitHub App (формату Iv1.… чи Iv23li…).',
        'Voer het numerieke App ID (bijv. 123456) of het Client ID van uw GitHub App in (formaat Iv1.… of Iv23li…).',
      ],
    };
  }
  if (isGithubOauthClientId(id)) {
    return {
      ok: false,
      code: 'GITHUB_APP_OAUTH_ID_VERKEERD_VELD',
      veld: 'identifier',
      fout: [
        'Ідентифікатор формату Ov23… належить OAuth-застосунку (GitHub OAuth + Client Secret), а не GitHub App. Перейдіть на вкладку «GitHub — OAuth-застосунок» або вставте App ID / Iv… із налаштувань GitHub App.',
        'Een ID met formaat Ov23… hoort bij een GitHub OAuth-app (met Client Secret), niet bij een GitHub App. Gebruik het tabblad «GitHub — OAuth-app» of vul het App ID / Iv… van uw GitHub App in.',
      ],
    };
  }
  if (!isGithubAppIdentifier(id)) {
    return {
      ok: false,
      code: 'GITHUB_APP_ID_ONGELDIG',
      veld: 'identifier',
      fout: [
        'Неправильний формат ідентифікатора GitHub App: очікується число (App ID, напр. 123456) або Client ID формату Iv1.… / Iv23li….',
        'Ongeldig formaat voor GitHub App: verwacht een getal (App ID, bijv. 123456) of een Client ID zoals Iv1.… / Iv23li….',
      ],
    };
  }

  const pemRaw = String(input.privateKey ?? '').replace(/\r\n?/g, '\n').replace(/\\n/g, '\n').trim();
  const pem = extraheerEnValideerRsaPem(pemRaw);
  if (!pem.ok) {
    if (pem.code === 'GITHUB_APP_EC_KEY_NIET_ONDERSTEUND') {
      return {
        ok: false,
        code: 'GITHUB_APP_EC_KEY_NIET_ONDERSTEUND',
        veld: 'privateKey',
        fout: [
          'Ключі EC / DSA / OpenSSH не підтримуються: для підпису JWT (RS256) GitHub App потрібен приватний ключ RSA або PKCS#8 PEM.',
          'EC- / DSA- / OpenSSH-sleutels worden niet ondersteund: voor de GitHub App-JWT (RS256) is een RSA- of PKCS#8-PEM-privésleutel vereist.',
        ],
      };
    }
    return {
      ok: false,
      code: 'GITHUB_APP_PEM_ONGELDIG',
      veld: 'privateKey',
      fout: [
        'Завантажте .pem-файл або вставте дійсний приватний ключ RSA/PKCS#8 PEM (блок -----BEGIN RSA PRIVATE' + ' KEY----- або -----BEGIN PRIVATE' + ' KEY----- без пошкоджень).',
        'Upload een .pem-bestand of plak een geldige RSA/PKCS#8-PEM-privésleutel (blok -----BEGIN RSA PRIVATE' + ' KEY----- of -----BEGIN PRIVATE' + ' KEY----- zonder beschadigingen).',
      ],
    };
  }

  const tekst = bouwAppSleutelTekst({ identifier: id, privateKey: pem.pem });
  if (!leesAppSleutel(tekst)) {
    return {
      ok: false,
      code: 'GITHUB_APP_SLEUTEL_ONLEESBAAR',
      veld: 'privateKey',
      fout: [
        'Ключ GitHub App не розпізнано: перевірте ідентифікатор застосунку та PEM-блок приватного ключа.',
        'GitHub-App-sleutel niet herkend: controleer het app-ID en het PEM-blok van de privésleutel.',
      ],
    };
  }

  return {
    ok: true,
    kind: isGithubAppClientId(id) ? 'client_id' : 'app_id',
    identifier: id,
    privateKey: pem.pem,
    tekst,
  };
}

// ------------------------------------------------------------------------------------------------ wegen om te koppelen

export type KoppelPadId = 'pat' | 'oauth' | 'github-app' | 'mcp-server';
export type KoppelPad = {
  id: KoppelPadId;
  naam: Tekst;
  uitleg: Tekst;
  /** Kan de server deze weg vandaag echt lopen? */
  beschikbaar: boolean;
  /**
   * Waar de knop heen gaat. 'kluis' = de sleutelkluis op api.* (veilig veld, passkey/TOTP); 'oauth' = de OAuth-flow starten;
   * 'app' = de installatie van de GitHub App ophalen; 'geen' = er hoort hier geen knop.
   */
  actie: 'kluis' | 'oauth' | 'app' | 'geen';
  /** Wat er op de server nog ontbreekt. Alleen gevuld als `beschikbaar` niet waar is. */
  ontbreekt?: Tekst;
  /** Wat de eigenaar éérst in de kluis moet zetten voordat deze weg iets kan doen (doel in de kluis). */
  doel?: string;
};

/**
 * De vier wegen die mensen van een koppelkaart verwachten. Drie kan de server echt lopen (PAT, OAuth-app, GitHub App); de
 * vierde staat er met de reden waarom ze nog niet kan, zodat de kaart geen knop-zonder-inhoud toont.
 *
 * BYOS: bij OAuth en GitHub App registreert de EIGENAAR de app op zijn eigen GitHub-account en zet hij de gegevens in zijn
 * eigen kluis. Er staat geen enkele gedeelde client id of sleutel in deze code: elke installatie van «Mijn Ruimte» heeft
 * haar eigen app, op haar eigen domein.
 */
export const KOPPEL_PADEN: readonly KoppelPad[] = Object.freeze([
  {
    id: 'pat',
    beschikbaar: true,
    actie: 'kluis',
    doel: GITHUB_PAT_DOEL,
    naam: ['Особистий ключ доступу (PAT) у сховищі ключів', 'Persoonlijke toegangssleutel (PAT) in de sleutelkluis'],
    uitleg: ['Ключ доступу вводиться в захищеному полі сховища (Кабінет → Служба програмних інтерфейсів → Сховище ключів, призначення «github»): підтвердження ключем входу або одноразовим кодом, значення шифрується і залишається на сервері. Розділ GitHub та інструменти штучного інтелекту читають той самий ключ.',
      'De toegangssleutel wordt in het beveiligde veld van de kluis ingevoerd (Account → API-platform → Sleutelkluis, doel «github»): bevestiging met toegangssleutel of TOTP, de waarde wordt versleuteld en blijft op de server. Deze pagina en de AI-instrumenten lezen dezelfde sleutel.'],
  },
  {
    id: 'oauth',
    beschikbaar: true,
    actie: 'oauth',
    doel: GITHUB_OAUTH_DOEL,
    naam: ['Вхід через GitHub (OAuth)', 'Aanmelden met GitHub (OAuth)'],
    uitleg: ['Кнопка «Увійти через GitHub»: сервер сам обмінює код на маркер доступу, сам оновлює його і сам відкликає під час від’єднання. Спершу зареєструйте власний застосунок OAuth на своєму обліковому записі GitHub і покладіть ідентифікатор та таємницю клієнта у сховище (призначення «github-oauth») — точні значення для вашого домену наведені нижче.',
      'Een knop «Aanmelden met GitHub»: de server wisselt de code zelf in voor een toegangstoken, vernieuwt die zelf en trekt die bij ontkoppelen zelf in. Registreer eerst uw eigen OAuth-toepassing op uw eigen GitHub-account en zet client id + client secret in de kluis (doel «github-oauth») — de exacte waarden voor uw domein staan hieronder.'],
  },
  {
    id: 'github-app',
    beschikbaar: true,
    actie: 'app',
    doel: GITHUB_APP_DOEL,
    naam: ['Застосунок GitHub App на вибрані сховища', 'GitHub App op gekozen opslagplaatsen'],
    uitleg: ['Застосунок встановлюється на окремі сховища; сервер підписує квиток RS256 вашим особистим ключем і сам обмінює його на короткочасний маркер встановлення (≈1 год), оновлюючи до завершення дії. Покладіть ідентифікатор застосунку та особистий ключ у сховище (призначення «github-app»).',
      'De toepassing wordt op losse opslagplaatsen geïnstalleerd; de server ondertekent een JWT (RS256) met uw eigen sleutel en wisselt die zelf in voor een installatietoken (≈1 uur), dat vóór het verlopen wordt vernieuwd. Zet App ID en de persoonlijke sleutel in de kluis (doel «github-app»).'],
  },
  {
    id: 'mcp-server',
    beschikbaar: false,
    actie: 'geen',
    naam: ['Прямий зовнішній вхід OAuth 2.1 до MCP-сервера GitHub', 'Rechtstreekse OAuth 2.1 naar de externe MCP-server van GitHub'],
    uitleg: ['Адресу нижче можна підключити через вбудований клієнт зовнішніх серверів MCP із власним ключем доступу або вставити у клієнт штучного інтелекту.', 'Het adres hieronder kunt u via de ingebouwde MCP-klant met een eigen toegangssleutel koppelen of in uw AI-client plaatsen.'],
    ontbreekt: ['динамічна реєстрація OAuth 2.1 без попереднього ключа для зовнішнього MCP ще не ввімкнена; використовуйте панель з’єднувачів MCP із ключем зі сховища.',
      'dynamische OAuth 2.1-registratie zonder eigen sleutel voor externe MCP is nog niet ingeschakeld; gebruik het MCP-koppelpaneel met een kluissleutel.'],
  },
] as const);

/** Mag deze weg een werkende knop hebben? Een nog niet gebouwde weg krijgt er nooit een. */
export const padKnopActief = (pad: KoppelPad): boolean => pad.beschikbaar && pad.actie !== 'geen';

export const koppelPad = (id: KoppelPadId): KoppelPad => KOPPEL_PADEN.find((p) => p.id === id)!;

// ------------------------------------------------------------------------------------------------ staat van de kaart

/** Wat /api/owner/github/status over de persoon zegt. Nooit een token. */
export type GithubStatusFeiten = {
  connected: boolean;
  login?: string;
  name?: string;
  avatar?: string;
  url?: string;
  publicRepos?: number;
  privateRepos?: number;
  followers?: number;
};

/** Wat er over de sleutel in de kluis bekend is: naam, doel en termijn — nooit de waarde. */
export type GithubSleutelFeiten = {
  keyName: string;
  purpose: string;
  meta: VaultMeta;
  staat: VaultStaat;
  dagenOver: number | null;
  bijgewerktOp: number;
  aangemaaktOp: number;
};

/** Langs welke weg de server op dit moment met GitHub praat. '' = langs geen enkele. */
export type GithubVia = 'oauth' | 'app' | 'pat' | '';
export const VIA_NAAM: Record<Exclude<GithubVia, ''>, Tekst> = {
  oauth: ['через застосунок OAuth', 'via de OAuth-toepassing'],
  app: ['через застосунок GitHub App', 'via de GitHub App'],
  pat: ['через особистий ключ доступу (PAT)', 'via de persoonlijke toegangssleutel (PAT)'],
};

/**
 * De verbinding zelf, zoals de server haar kent: langs welke weg, welke scopes zijn toegekend, wanneer de token verloopt en of
 * hij vernieuwd kan worden. Nooit een token: alleen feiten erover.
 */
export type GithubVerbindingFeiten = {
  via: GithubVia;
  scopes: string[];
  /** Millisecondenstempel waarop de huidige token verloopt; 0 = zonder termijn (klassieke PAT of niet-verlopende OAuth-token). */
  verlooptOp: number;
  /** Is er een vernieuwingstoken (OAuth met expiration) of kan de server zelf een nieuw installatietoken halen (App)? */
  vernieuwbaar: boolean;
  /** GitHub App: het installatienummer en de repositories waar de installatie bij mag; anders 0 / leeg. */
  installatie: number;
  repos: string[];
  /** Wanneer de server deze weg voor het laatst gebruikte of vernieuwde. */
  bijgewerktOp: number;
};

/** Antwoord van /api/owner/github/koppeling. */
export type GithubKoppelingFeiten = GithubStatusFeiten & {
  sleutel: GithubSleutelFeiten | null;
  /** Foutcode van GitHub (GITHUB_TOKEN_INVALID …) als het ophalen van de persoon niet lukte. Nooit een tokenwaarde. */
  fout?: string;
  /** De actieve weg en wat erover bekend is; null als er nog niets gekoppeld is. */
  verbinding?: GithubVerbindingFeiten | null;
  /** Staat de OAuth-app van de eigenaar in de kluis (client id bekend; de secret blijft op de server)? */
  oauthKlaar?: boolean;
  /** Client id van de OAuth-app — publiek, staat ook in de adresbalk van GitHub; de secret staat hier nooit. */
  oauthClientId?: string;
  /** Staat de sleutel van de GitHub App in de kluis? */
  appKlaar?: boolean;
  /** App ID van de GitHub App (publiek). */
  appId?: string;
  /** Wat de eigenaar bij GitHub moet invullen, gerekend uit het domein van DEZE installatie. */
  instel?: GithubInstelWaarden;
  /** Feiten over éénkliks koppelen zonder handmatig sleutels te kopiëren (platform-OAuth, App-manifest, apparaatcode). */
  eenklik?: {
    modus: 'platform-oauth' | 'eigen-oauth' | 'eigen-app' | 'manifest';
    directKlaar: boolean;
    platformOauthKlaar: boolean;
    apparaatCodeKlaar: boolean;
    eigenAppKlaar: boolean;
  };
};

export type KaartInvoer = { laden: boolean; fout: string; feiten: GithubKoppelingFeiten | null };
export type KaartSoort = 'laden' | 'geen-sleutel' | 'sleutel-ongeldig' | 'sleutel-verlopen' | 'sleutel-bijna' | 'gekoppeld' | 'fout';
export type KaartToon = 'neutraal' | 'ok' | 'waarschuwing' | 'fout';
export type KaartStaat = {
  soort: KaartSoort;
  toon: KaartToon;
  /** @login van de persoon, als de server die kent. */
  login: string;
  sleutelNaam: string;
  doel: string;
  /** Foutcode (GITHUB_…) om naast de kaart in woorden te zetten; '' als er niets mis is. */
  reden: string;
  termijn: VaultStaat | '';
  dagenOver: number | null;
  /** Mag «Підключити» / «Замінити токен» nu iets doen? */
  kanVerbinden: boolean;
  /** Is er een sleutel die ontkoppelen kan worden? */
  kanOntkoppelen: boolean;
  /** Langs welke weg de server nu praat (voor «Підключено як @user через …»). */
  via: GithubVia;
  /** Termijn van de huidige token in ms; 0 = zonder termijn. */
  verlooptOp: number;
  /** Toegekende scopes van de huidige token. */
  scopes: string[];
};

const TOON: Record<KaartSoort, KaartToon> = {
  laden: 'neutraal', 'geen-sleutel': 'neutraal', 'sleutel-ongeldig': 'fout', 'sleutel-verlopen': 'fout',
  'sleutel-bijna': 'waarschuwing', gekoppeld: 'ok', fout: 'fout',
};

/**
 * De staat van de kaart volgt uitsluitend uit de feiten van de server: een «підключено як @user» verschijnt alleen als
 * /user echt een login teruggaf, en een termijn alleen als die in de kluis staat. Er wordt niets geraden.
 */
export function koppelKaartStaat(invoer: KaartInvoer): KaartStaat {
  const sleutel = invoer.feiten?.sleutel ?? null;
  const verbinding = invoer.feiten?.verbinding ?? null;
  // Er is iets om te ontkoppelen zodra er een sleutel in de kluis staat OF de server langs een weg praat.
  const koppeling = !!sleutel || !!verbinding?.via;
  const basis: KaartStaat = {
    soort: 'laden', toon: 'neutraal', login: '', sleutelNaam: sleutel?.keyName ?? '', doel: sleutel?.purpose ?? '',
    reden: '', termijn: sleutel?.staat ?? '', dagenOver: sleutel?.dagenOver ?? null,
    kanVerbinden: false, kanOntkoppelen: koppeling,
    via: verbinding?.via ?? '', verlooptOp: verbinding?.verlooptOp ?? 0, scopes: verbinding?.scopes ?? [],
  };
  const af = (soort: KaartSoort, extra: Partial<KaartStaat> = {}): KaartStaat =>
    ({ ...basis, soort, toon: TOON[soort], kanVerbinden: soort !== 'laden', ...extra });

  if (invoer.laden && !invoer.feiten) return af('laden', { kanVerbinden: false, kanOntkoppelen: false });
  const code = String(invoer.feiten?.fout || invoer.fout || '');
  if (code === 'GITHUB_TOKEN_MISSING') return af('geen-sleutel', { reden: '' });
  if (code === 'GITHUB_TOKEN_INVALID') return af('sleutel-ongeldig', { reden: code });
  if (code) return af('fout', { reden: code });
  if (!invoer.feiten) return af('fout', { reden: 'GITHUB_UNREACHABLE' });
  if (!invoer.feiten.connected) return af(koppeling ? 'sleutel-ongeldig' : 'geen-sleutel', { reden: koppeling ? 'GITHUB_TOKEN_INVALID' : '' });

  const login = String(invoer.feiten.login || '');
  if (sleutel?.staat === 'verlopen') return af('sleutel-verlopen', { login });
  if (sleutel?.staat === 'bijna' || sleutel?.staat === 'nog-niet') return af('sleutel-bijna', { login });
  return af('gekoppeld', { login });
}

// ------------------------------------------------------------------------------------------------ foutcodes van de OAuth-flow

/**
 * Wat GitHub (of de server) kan antwoorden bij het koppelen, met de ECHTE oorzaak erbij. Elke code hieronder komt uit de
 * documentatie van GitHub of uit een eigen controle; de kaart zet er woorden bij in plaats van «не вдалося».
 */
export const GITHUB_OAUTH_FOUTEN: Record<string, Tekst> = {
  GITHUB_OAUTH_APP_ONTBREEKT: ['У сховищі немає застосунку OAuth (призначення «github-oauth»). Скористайтеся кнопкою одноклікового підключення або додайте власний застосунок.',
    'In de kluis staat geen OAuth-app (doel «github-oauth»). Gebruik de éénkliks koppelknop of voeg uw eigen app toe.'],
  GITHUB_OAUTH_APP_ONLEESBAAR: ['Значення ключа «github-oauth» не розпізнано. Потрібні два рядки: «client_id: …» і «client_secret: …».',
    'De waarde van de sleutel «github-oauth» is niet herkend. Nodig zijn twee regels: «client_id: …» en «client_secret: …».'],
  GITHUB_OAUTH_STATE_ONBEKEND: ['Повернення не збіглося з початком потоку (стан невідомий, уже використаний або прострочений). Почніть підключення заново.',
    'De terugkeer paste niet bij de start (state onbekend, al gebruikt of verlopen). Begin het koppelen opnieuw.'],
  GITHUB_OAUTH_STATE_ANDERE_SESSIE: ['Повернення прийшло в інший сеанс, ніж той, що починав потік. Почніть заново у своєму вікні.',
    'De terugkeer kwam in een andere sessie dan die het startte. Begin opnieuw in uw eigen venster.'],
  GITHUB_OAUTH_HOST_ONJUIST: ['Зворотну адресу прийнято лише на домені цього сайту. Перевірте адресу повернення у налаштуваннях застосунку GitHub.',
    'De terugkeeradres wordt alleen op het domein van deze site aangenomen. Controleer «Authorization callback URL» in de GitHub-app.'],
  GITHUB_OAUTH_CODE_ONTBREEKT: ['GitHub повернувся без коду підтвердження (ви могли скасувати надання дозволу).', 'GitHub kwam terug zonder code (u kunt het toestaan hebben afgebroken).'],
  GITHUB_OAUTH_GEWEIGERD: ['Ви не надали дозвіл застосунку на GitHub.', 'U hebt de app op GitHub geen toestemming gegeven.'],
  GITHUB_OAUTH_SCOPE_TE_KLEIN: ['Виданих прав недостатньо: бракує обов’язкового дозволу «repo». Повторіть вхід і підтвердьте всі запитані права.',
    'De toegekende rechten zijn te klein: het verplichte «repo» ontbreekt. Herhaal en geef alle gevraagde rechten.'],
  bad_verification_code: ['Код підтвердження від GitHub недійсний або вже використаний (діє 10 хвилин). Почніть підключення заново.',
    'De code van GitHub is ongeldig of al gebruikt (hij leeft 10 minuten). Begin het koppelen opnieuw.'],
  incorrect_client_credentials: ['GitHub не прийняв ідентифікатор або таємницю клієнта. Перевірте обидва значення у сховищі ключів.',
    'GitHub accepteerde de client id of client secret niet. Controleer beide waarden in de sleutelkluis.'],
  redirect_uri_mismatch: ['Адреса повернення у застосунку GitHub не збігається з адресою цього сайту. Скопіюйте точне значення з картки підключення.',
    'De «Authorization callback URL» in de GitHub-app komt niet overeen met het adres van deze site. Kopieer de exacte waarde van de kaart.'],
  bad_refresh_token: ['Маркер оновлення більше не діє. Підключіться через GitHub повторно.', 'De vernieuwingstoken werkt niet meer. Koppel opnieuw via GitHub.'],
  unverified_user_email: ['Основна поштова скринька облікового запису GitHub не підтверджена.', 'Het hoofd-e-mailadres van het GitHub-account is niet bevestigd.'],
  GITHUB_APP_SLEUTEL_ONTBREEKT: ['У сховищі немає ключа застосунку GitHub App (призначення «github-app»): потрібні App ID та особистий ключ (PEM).',
    'In de kluis staat geen GitHub-App-sleutel (doel «github-app»): App ID en de persoonlijke sleutel (PEM) zijn nodig.'],
  // De PEM-kop is hier opgeknipt zodat de geheimenscan van de uitrol-voorcontrole (shared/geheim-patronen.ts) deze
  // FOUTMELDING niet als privésleutel aanziet; de getoonde tekst blijft gelijk.
  GITHUB_APP_SLEUTEL_ONLEESBAAR: ['Ключ GitHub App не розпізнано: потрібні «app_id: …» або «client_id: Iv…» і блок «-----BEGIN PRIVATE' + ' KEY-----».',
    'De GitHub-App-sleutel is niet herkend: nodig zijn «app_id: …» of «client_id: Iv…» en een blok «-----BEGIN PRIVATE' + ' KEY-----».'],
  GITHUB_APP_OAUTH_ID_VERKEERD_VELD: ['Ідентифікатор Ov23… належить OAuth-застосунку GitHub, а не GitHub App. Використайте форму OAuth або введіть App ID / Client ID (Iv…).',
    'Een ID met Ov23… hoort bij een GitHub OAuth-app, niet bij een GitHub App. Gebruik het OAuth-formulier of vul App ID / Client ID (Iv…) in.'],
  GITHUB_APP_EC_KEY_NIET_ONDERSTEUND: ['Ключі EC / OpenSSH не підтримуються: GitHub App JWT (RS256) потребує ключ RSA або PKCS#8 PEM.',
    'EC- / OpenSSH-sleutels worden niet ondersteund: GitHub App JWT (RS256) vereist een RSA- of PKCS#8-PEM-sleutel.'],
  GITHUB_APP_SLEUTEL_ONGELDIG: ['GitHub не прийняв підпис застосунку. Перевірте App ID і те, що особистий ключ належить саме цьому застосунку.',
    'GitHub accepteerde de ondertekening van de app niet. Controleer het App ID en of de sleutel bij déze app hoort.'],
  GITHUB_APP_GEEN_INSTALLATIE: ['Застосунок ще не встановлений у жодному обліковому записі. Натисніть «Встановити застосунок на GitHub» на картці нижче.',
    'De app is nog nergens geïnstalleerd. Klik hieronder op «App op GitHub installeren».'],
  GITHUB_OAUTH_ONTKOPPELEN_MISLUKT: ['Відкликати маркер доступу на GitHub не вдалося; локальний запис усе одно видалено. Перевірте дозволи на github.com/settings/applications.',
    'De token intrekken bij GitHub lukte niet; het record hier is wel verwijderd. Controleer github.com/settings/applications.'],
  GITHUB_MANIFEST_MISLUKT: ['Обмін одноразового коду опису застосунку GitHub App не вдався або код прострочено. Почніть одноклікове підключення ще раз.',
    'Het inwisselen van de eenmalige GitHub-App-manifestcode lukte niet of de code is verlopen. Start het éénkliks koppelen opnieuw.'],
  GITHUB_DEVICE_VERLOPEN: ['Час очікування коду підтвердження пристрою сплив. Запустіть новий код одним натиском.',
    'De wachttijd voor de apparaatcode is verstreken. Start met één klik een nieuwe code.'],
  SLEUTELKLUIS_GESLOTEN: ['Особисте сховище ключів закрите після входу або перезапуску сервера. Відкрийте сховище ключів ключем доступу чи кодом відновлення та повторіть підключення.',
    'De persoonlijke sleutelkluis is gesloten na aanmelden of herstart van de server. Ontgrendel eerst de sleutelkluis met uw toegangssleutel of herstelcode en koppel opnieuw.'],
  GITHUB_KOPPELING_BEWAREN_MISLUKT: ['Не вдалося безпечно зберегти підключення на сервері. Перевірте стан сховища ключів і повторіть спробу.',
    'De koppeling kon niet veilig op de server worden opgeslagen. Controleer de staat van de sleutelkluis en probeer het opnieuw.'],
};

/** Adres van «Способи входу → Шифрування» op het id-subdomein van DEZE installatie (zonder vaste domeinnaam). */
export function sleutelkluisOntgrendelAdres(origin: string): string {
  try {
    const u = new URL(origin);
    const delen = u.hostname.split('.');
    if (delen.length >= 2) {
      if (delen.length > 2) delen[0] = 'id';
      else delen.unshift('id');
      return `${u.protocol}//${delen.join('.')}${u.port ? `:${u.port}` : ''}/aanmeldmethoden#aanmeldmethoden-sleutelkluis`;
    }
  } catch { /* terugval op relatief pad */ }
  return '/aanmeldmethoden#aanmeldmethoden-sleutelkluis';
}
