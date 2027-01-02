// Безпечне отримання випусків із GitHub (вхідний приймач сповіщень HMAC-SHA256, ручне завантаження або MCP-інструмент).
// Veilige ontvangst van releases uit GitHub (webhook HMAC-SHA256, handmatig ophalen of MCP-hulpmiddel).
import { execFile } from 'node:child_process';
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { copyFile, mkdir, open, rename, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { error, json } from '../server/platform';
import { rateLimit } from '../server/platform/beveiliging';
import { getPool, poolUrl } from '../server/platform/pg';
import type { RouterMiddleware } from '../server/platform/router';
import { extraheerGitMetadata, leegKetenDurenMs, type ToegangNiveau } from '../shared/uitrol-wachtrij';
import { isAgentSlug, v2Agent, type AgentSlug } from '../shared/connector-v2/agenten';
import { slaGebeurtenisOp } from './meldingen-ecosysteem';
import { alsGebruiker } from './ai-toestemmingen';
import {
  apiPlatformVaultItems,
  ownerVaultBewarenIntern,
  readOwnerVaultPlaintext,
} from './api-platform-kluis';
import { schrijfBeheerAudit } from './audit-gebeurtenis';
import { SERVICE_HOSTS } from './uitrol-identiteit';
import { meld, meldingenSluiten } from './melder';
import { gedelegeerdeSessie } from './site-aanroep';
import { releaseInfo } from './uitgave-info';
import { REPO, uitrolArchiefToken } from './uitrol-github';
import { UITROL_LIMIETEN, actieveGrant, verbruiktGrantEenheid, type Onderwerp } from './uitrol-goedkeuring';
import { proefVoorArchief } from './uitrol-vereisten';
import { geinstalleerdeRelease } from './uitrol-risico';
import { pakketVoorcontrole } from './uitrol-voorcontrole';

const execFileAsync = promisify(execFile);

const API = 'https://api.github.com';
const VERSIE_RE = /^\d{8}-\d{6}$/;
const SHA256_RE = /^[0-9a-f]{64}$/;
const TAG_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/;
const MAX_REDIRECTS = 5;
const MAX_WEBHOOK_BYTES = 2 * 1024 * 1024;
const TOEGESTANE_DOWNLOAD_HOSTS = new Set([
  'api.github.com',
  'github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
  'github-releases.githubusercontent.com',
  'codeload.github.com',
]);

export const VAULT_WEBHOOK_GEHEIM_NAAM = 'GITHUB_UITROL_WEBHOOK_GEHEIM';

const sys = () => getPool('systeem');
const voorstelDir = () => process.env.UITROL_VOORSTEL_DIR || path.join(process.env.UPLOADS_DIR || '/srv/data/uploads', 'uitrol-voorstellen');
const pakketPad = (id: string) => path.join(voorstelDir(), `${id}.tar.gz`);
const isOntbrekendeTabel = (e: unknown) => String((e as { code?: string })?.code || '') === '42P01';
const tekst = (v: unknown, n: number) => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').slice(0, n);

export class GithubOntvangstFout extends Error {
  constructor(public code: string, public status = 400) {
    super(code);
  }
}

type WebhookGeheimBron = (eigenaarId: string) => Promise<string | null>;
type GhTokenBron = (eigenaarId: string) => Promise<string | undefined>;
type ArchiefControleFn = NonNullable<NonNullable<Parameters<typeof pakketVoorcontrole>[1]>['archiefControle']>;
type VoorcontroleFn = typeof pakketVoorcontrole;

let doFetch: typeof fetch = (...a) => fetch(...a);
let geheimBronOverride: WebhookGeheimBron | null = null;
let ghTokenOverride: GhTokenBron | null = null;
let archiefControleOverride: ArchiefControleFn | null = null;
let voorcontroleOverride: VoorcontroleFn | null = null;

/** Лише для модульних тестів. */
export function setUitrolGithubOntvangenDeps(d: {
  fetch?: typeof fetch;
  webhookGeheim?: WebhookGeheimBron;
  ghToken?: GhTokenBron;
  archiefControle?: ArchiefControleFn;
  voorcontrole?: VoorcontroleFn;
} | null) {
  doFetch = d?.fetch ?? ((...a) => fetch(...a));
  geheimBronOverride = d?.webhookGeheim ?? null;
  ghTokenOverride = d?.ghToken ?? null;
  archiefControleOverride = d?.archiefControle ?? null;
  voorcontroleOverride = d?.voorcontrole ?? null;
}

async function leesWebhookGeheim(eigenaarId: string): Promise<string | null> {
  if (geheimBronOverride) return geheimBronOverride(eigenaarId);
  try {
    const items = await apiPlatformVaultItems(eigenaarId);
    const item = items.find((i) => i.keyName === VAULT_WEBHOOK_GEHEIM_NAAM);
    if (item) {
      const val = (await readOwnerVaultPlaintext(eigenaarId, item.keyName, item.purpose)).trim();
      if (val) return val;
    }
  } catch { /* спробуємо резервну змінну оточення */ }
  const envVal = String(process.env.UITROL_GITHUB_WEBHOOK_GEHEIM || '').trim();
  return envVal || null;
}

async function leesGhToken(eigenaarId: string): Promise<string | undefined> {
  if (ghTokenOverride) return ghTokenOverride(eigenaarId);
  return uitrolArchiefToken(eigenaarId);
}

// ------------------------------------------------------------------------------------------------ налаштування та стан
export type GithubOntvangstInstellingen = {
  repo: string;
  webhookAan: boolean;
  webhookAutoOphalen: boolean;
  toegestaneTagPrefix: string;
};

export async function githubOntvangstInstellingenVan(eigenaarId: string): Promise<GithubOntvangstInstellingen> {
  try {
    const { rows } = await sys().query(
      `SELECT repo, webhook_aan, webhook_auto_ophalen, toegestane_tag_prefix
         FROM app.uitrol_github_instellingen
        WHERE eigenaar_id = $1 LIMIT 1`,
      [eigenaarId],
    );
    const r = rows[0];
    return {
      repo: String(r?.repo || ''),
      webhookAan: Boolean(r?.webhook_aan),
      webhookAutoOphalen: r?.webhook_auto_ophalen === undefined ? true : Boolean(r.webhook_auto_ophalen),
      toegestaneTagPrefix: r?.toegestane_tag_prefix !== undefined ? String(r.toegestane_tag_prefix) : '',
    };
  } catch (e) {
    if (isOntbrekendeTabel(e)) {
      return { repo: '', webhookAan: false, webhookAutoOphalen: true, toegestaneTagPrefix: '' };
    }
    throw e;
  }
}

export async function githubOntvangstStand(eigenaarId: string) {
  const inst = await githubOntvangstInstellingenVan(eigenaarId);
  const items = await apiPlatformVaultItems(eigenaarId).catch(() => []);
  const webhookGeheimAanwezig = Boolean(
    items.find((i) => i.keyName === VAULT_WEBHOOK_GEHEIM_NAAM)
    || String(process.env.UITROL_GITHUB_WEBHOOK_GEHEIM || '').trim(),
  );
  let ontvangen: Array<Record<string, unknown>> = [];
  let leveringen: Array<Record<string, unknown>> = [];
  try {
    const r1 = await sys().query(
      `SELECT id, bron, repo, tag, versie, release_id, asset_naam, asset_sha256, asset_bytes,
              voorstel_id, status, fout_code, samenvatting_uk, samenvatting_nl, aangemaakt_op, bijgewerkt_op
         FROM app.uitrol_github_ontvangen
        WHERE user_id = $1
        ORDER BY aangemaakt_op DESC
        LIMIT 20`,
      [eigenaarId],
    );
    ontvangen = r1.rows.map((r) => ({
      id: String(r.id),
      bron: String(r.bron),
      repo: String(r.repo),
      tag: String(r.tag),
      versie: String(r.versie || ''),
      releaseId: Number(r.release_id || 0),
      assetNaam: String(r.asset_naam || ''),
      assetSha256: String(r.asset_sha256 || ''),
      assetBytes: Number(r.asset_bytes || 0),
      voorstelId: r.voorstel_id ? String(r.voorstel_id) : null,
      status: String(r.status),
      foutCode: String(r.fout_code || ''),
      samenvattingUk: String(r.samenvatting_uk || ''),
      samenvattingNl: String(r.samenvatting_nl || ''),
      aangemaaktOp: new Date(r.aangemaakt_op).toISOString(),
      bijgewerktOp: new Date(r.bijgewerkt_op).toISOString(),
    }));
    const r2 = await sys().query(
      `SELECT delivery_id, gebeurtenis, repo, tag, uitkomst, ontvangen_op
         FROM app.uitrol_github_webhook_leveringen
        WHERE user_id = $1
        ORDER BY ontvangen_op DESC
        LIMIT 15`,
      [eigenaarId],
    );
    leveringen = r2.rows.map((r) => ({
      deliveryId: String(r.delivery_id),
      gebeurtenis: String(r.gebeurtenis),
      repo: String(r.repo),
      tag: String(r.tag),
      uitkomst: String(r.uitkomst),
      ontvangenOp: new Date(r.ontvangen_op).toISOString(),
    }));
  } catch (e) {
    if (!isOntbrekendeTabel(e)) throw e;
  }

  return {
    ...inst,
    webhookGeheimAanwezig,
    webhookUrl: `https://${SERVICE_HOSTS.api || 'api.tarasevych.com'}/api/uitrol/github/webhook`,
    actieveDownloads: leesActieveGithubDownloads(eigenaarId),
    ontvangen,
    leveringen,
  };
}

export async function githubOntvangstInstellen(
  eigenaar: { id: string; email?: string },
  invoer: {
    repo?: unknown;
    webhookAan?: unknown;
    webhookAutoOphalen?: unknown;
    toegestaneTagPrefix?: unknown;
    webhookGeheim?: unknown;
    genereerGeheim?: unknown;
  },
) {
  const voor = await githubOntvangstInstellingenVan(eigenaar.id);
  const repo = invoer.repo !== undefined ? String(invoer.repo ?? '').trim() : voor.repo;
  if (repo && !REPO.test(repo)) throw new GithubOntvangstFout('REPO_ONGELDIG', 400);

  const webhookAan = invoer.webhookAan === undefined ? voor.webhookAan : invoer.webhookAan === true;
  const webhookAutoOphalen = invoer.webhookAutoOphalen === undefined ? voor.webhookAutoOphalen : invoer.webhookAutoOphalen === true;
  const prefixRaw = invoer.toegestaneTagPrefix !== undefined ? String(invoer.toegestaneTagPrefix ?? '').trim() : voor.toegestaneTagPrefix;
  if (prefixRaw && !/^[A-Za-z0-9._-]{1,40}$/.test(prefixRaw)) throw new GithubOntvangstFout('TAG_PREFIX_ONGELDIG', 400);

  let eenmaligWebhookGeheim = '';
  const geheimRaw = String(invoer.webhookGeheim ?? '').trim();
  if (invoer.genereerGeheim === true) {
    eenmaligWebhookGeheim = randomBytes(32).toString('hex');
    await ownerVaultBewarenIntern(eigenaar.id, VAULT_WEBHOOK_GEHEIM_NAAM, 'webhook', 'Uitrol-GitHub-webhook', eenmaligWebhookGeheim);
  } else if (geheimRaw) {
    if (geheimRaw.length < 16 || geheimRaw.length > 256) throw new GithubOntvangstFout('GITHUB_WEBHOOK_GEHEIM_ONTBREEKT', 400);
    await ownerVaultBewarenIntern(eigenaar.id, VAULT_WEBHOOK_GEHEIM_NAAM, 'webhook', 'Uitrol-GitHub-webhook', geheimRaw);
  }

  if (webhookAan && !(eenmaligWebhookGeheim || geheimRaw || (await leesWebhookGeheim(eigenaar.id)))) {
    throw new GithubOntvangstFout('GITHUB_WEBHOOK_GEHEIM_ONTBREEKT', 400);
  }

  await sys().query(
    `INSERT INTO app.uitrol_github_instellingen (eigenaar_id, repo, webhook_aan, webhook_auto_ophalen, toegestane_tag_prefix, bijgewerkt_op)
     VALUES ($1, $2, $3, $4, $5, now())
     ON CONFLICT (eigenaar_id) DO UPDATE SET
       repo = EXCLUDED.repo,
       webhook_aan = EXCLUDED.webhook_aan,
       webhook_auto_ophalen = EXCLUDED.webhook_auto_ophalen,
       toegestane_tag_prefix = EXCLUDED.toegestane_tag_prefix,
       bijgewerkt_op = now()`,
    [eigenaar.id, repo, webhookAan, webhookAutoOphalen, prefixRaw],
  );

  await schrijfBeheerAudit({
    actor: eigenaar,
    actie: 'owner.uitrol.github.ontvangst.instellingen',
    doel: { soort: 'github', id: repo || '—' },
    voor: { webhookAan: voor.webhookAan, webhookAutoOphalen: voor.webhookAutoOphalen, prefix: voor.toegestaneTagPrefix },
    na: { webhookAan, webhookAutoOphalen, prefix: prefixRaw, geheimGewijzigd: Boolean(eenmaligWebhookGeheim || geheimRaw) },
    service: 'admin',
  });

  const stand = await githubOntvangstStand(eigenaar.id);
  return eenmaligWebhookGeheim ? { ...stand, eenmaligWebhookGeheim } : stand;
}

export type ActieveGithubDownload = {
  ontvangstId: string;
  eigenaarId: string;
  repo: string;
  tag: string;
  versie: string;
  assetNaam: string;
  ontvangenBytes: number;
  totaalBytes: number;
  pct: number;
  fase: 'verbinden' | 'ophalen' | 'voorcontrole' | 'klaar' | 'geannuleerd' | 'fout';
  substap: string;
  substapUk: string;
  substapNl: string;
  gestartOp: number;
  bijgewerktOp: number;
  voorstelId: string | null;
  hervatVanBytes: number;
  controller: AbortController;
};

const actieveGithubDownloads = new Map<string, ActieveGithubDownload>();

export function leesActieveGithubDownloads(eigenaarId?: string): Array<Omit<ActieveGithubDownload, 'controller'>> {
  const uit: Array<Omit<ActieveGithubDownload, 'controller'>> = [];
  for (const d of actieveGithubDownloads.values()) {
    if (eigenaarId && d.eigenaarId !== eigenaarId) continue;
    const { controller: _c, ...rest } = d;
    uit.push(rest);
  }
  return uit;
}

// ------------------------------------------------------------------------------------------------ безпечне завантаження та розбір архіву
function downloadHostToegestaan(urlStr: string): boolean {
  try {
    const u = new URL(urlStr);
    if (u.protocol === 'https:') return TOEGESTANE_DOWNLOAD_HOSTS.has(u.hostname.toLowerCase());
    // Лише тестові запуски з локальним імітаційним сервером через явно заданий тестовий прапор або підміною fetch
    if (process.env.UITROL_TEST_TOESTAAN_LOCAL_HTTP === '1' && u.protocol === 'http:' && (u.hostname === '127.0.0.1' || u.hostname === 'localhost')) return true;
    return false;
  } catch {
    return false;
  }
}

// GitHub-запити: за офіційними правилами (docs.github.com, «Rate limits» і «Best practices») — умовні запити ETag/If-None-Match
// (відповідь 304 з маркером доступу не зараховується до ліміту), короткий кеш одного й того самого запиту (у фоні та при частих
// натисканнях не йдемо до GitHub щоразу) і пауза після 403/429 за заголовками retry-after та x-ratelimit-reset, з показом
// останніх відомих даних замість помилки. Ліміти: без маркера 60 на годину на адресу, з маркером 5000; вторинні — серійні сплески.
type GhКешЗапис = { etag: string; data: any; status: number; тіло: number };
const GH_КЕШ = new Map<string, GhКешЗапис>();
const GH_СВІЖІСТЬ_МС = 120_000;
const ONGEAUTH_MIN_FRIS_MS = 15_000;
let ghПаузаДо = 0;
export const ghСтанЛіміту = () => ({ паузаДо: ghПаузаДо > Date.now() ? ghПаузаДо : 0 });
export const ghКешСкинути = () => { GH_КЕШ.clear(); ghПаузаДо = 0; };

async function ghApiJson(token: string | undefined, padUrl: string, forceer = false): Promise<{ status: number; data: any; застарілі?: boolean }> {
  const sleutel = `${token ? 'T' : 'A'}|${padUrl}`;
  const inCache = GH_КЕШ.get(sleutel);
  const nu = Date.now();
  if (!token && inCache && nu - inCache.тіло < ONGEAUTH_MIN_FRIS_MS) return { status: inCache.status, data: inCache.data };
  if (!forceer && inCache && nu - inCache.тіло < GH_СВІЖІСТЬ_МС) return { status: inCache.status, data: inCache.data };
  if (ghПаузаДо > nu) {
    if (inCache) return { status: inCache.status, data: inCache.data, застарілі: true };
    return { status: 429, data: null };
  }
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'mijn-ruimte-uitrol-ontvanger',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (inCache?.etag) headers['If-None-Match'] = inCache.etag;
  const res = await doFetch(padUrl, { method: 'GET', redirect: 'error', headers, signal: AbortSignal.timeout(30_000) });
  const hdr = (n: string) => (res.headers && typeof res.headers.get === 'function' ? res.headers.get(n) : null);
  if (res.status === 304 && inCache) { inCache.тіло = Date.now(); return { status: inCache.status, data: inCache.data }; }
  const data = await res.json().catch(() => null);
  if (res.status === 403 || res.status === 429) {
    const retry = Number(hdr('retry-after') || 0);
    const rest = hdr('x-ratelimit-remaining');
    const reset = Number(hdr('x-ratelimit-reset') || 0);
    const bericht = String((data as { message?: unknown } | null)?.message || '').toLowerCase();
    const isLimiet = res.status === 429 || retry > 0 || rest === '0' || /rate limit|abuse|secondary/.test(bericht);
    if (isLimiet) {
      // Офіційно: чекати retry-after; інакше до x-ratelimit-reset; інакше щонайменше 1 хвилину (потім довше). Не більше 1 години.
      const мс = retry > 0 ? retry * 1000 : reset > 0 ? Math.max(60_000, reset * 1000 - Date.now()) : 60_000;
      ghПаузаДо = Date.now() + Math.min(мс, 3_600_000);
      if (inCache) return { status: inCache.status, data: inCache.data, застарілі: true };
      return { status: 429, data };
    }
    return { status: res.status, data };
  }
  if ((res.status >= 200 && res.status < 300) || (res.status === 404 && padUrl.endsWith('/releases/latest'))) {
    GH_КЕШ.set(sleutel, { etag: hdr('etag') || '', data, status: res.status, тіло: Date.now() });
  }
  return { status: res.status, data };
}

async function leesActieveVersieVanSysteem(): Promise<string> {
  const standV = await import('./uitrol-bron')
    .then((m) => m.huidigeStand({ vers: false }).then((s) => String(s.versie || '').trim()))
    .catch(() => '');
  return standV || releaseInfo().versie || '';
}

/** Витягує номер версії РРРРММДД-ГГХХСС та цільовий .tar.gz-архів із об'єкта випуску GitHub. */
export function extraheerReleaseVersieEnAsset(release: Record<string, any> | null | undefined): {
  tag: string;
  versie: string;
  asset: Record<string, any> | null;
  assetNaam: string;
  assetBytes: number;
  gepubliceerdOp: string;
} {
  if (!release || typeof release !== 'object') {
    return { tag: '', versie: '', asset: null, assetNaam: '', assetBytes: 0, gepubliceerdOp: '' };
  }
  const tag = String(release.tag_name || '').trim();
  const assets = Array.isArray(release.assets) ? (release.assets as Array<Record<string, any>>) : [];
  const asset = assets.find((a) => /^mijn-ruimte-\d{8}-\d{6}\.tar\.gz$/.test(String(a.name || '')))
    || assets.find((a) => /\.tar\.gz$/i.test(String(a.name || '')))
    || null;
  const assetNaam = String(asset?.name || '');
  const mAsset = /(\d{8}-\d{6})/.exec(assetNaam);
  const mTag = /(\d{8}-\d{6})/.exec(tag);
  const versie = mAsset?.[1] || mTag?.[1] || '';
  const assetBytes = Number(asset?.size || 0);
  const gepubliceerdOp = String(release.published_at || release.created_at || '');
  return { tag, versie, asset, assetNaam, assetBytes, gepubliceerdOp };
}

export type GithubReleaseOverzichtItem = {
  tag: string;
  versie: string;
  naam: string;
  assetNaam: string;
  assetBytes: number;
  gepubliceerdOp: string;
  rol: 'laatste' | 'tussen' | 'geinstalleerd' | 'ouder';
  voorstelId: string | null;
  voorstelStatus: string | null;
  uitkomstCode?: string | null;
  voorcontroleOk?: boolean | null;
  pakketAanwezig: boolean;
};

/**
 * Знаходить справді найновіший випуск на GitHub та повертає відсортований перелік доступних випусків:
 * запитує список /releases?per_page=30 та /releases/latest паралельно, відкидає чернетки і випуски без .tar.gz,
 * і сортує за номером версії РРРРММДД-ГГХХСС за спаданням (а за рівності — за часом оприлюднення),
 * щоб застарілий прапорець Latest на GitHub або старі теги uitrol-* ніколи не підсовували стару версію.
 */
export async function vindNieuwsteGithubRelease(
  token: string | undefined,
  repo: string,
  toegestaneTagPrefix = '',
  forceer = false,
): Promise<{
  status: number;
  release: Record<string, any> | null;
  alleReleases: Array<Record<string, any>>;
  bron: 'lijst-versie' | 'latest' | 'geen';
}> {
  const [lijstRes, latestRes] = await Promise.all([
    ghApiJson(token, `${API}/repos/${repo}/releases?per_page=30`, forceer).catch(() => ({ status: 0, data: null })),
    ghApiJson(token, `${API}/repos/${repo}/releases/latest`, forceer).catch(() => ({ status: 0, data: null })),
  ]);

  const kandidatenMap = new Map<string, Record<string, any>>();
  if (lijstRes.status >= 200 && lijstRes.status < 300 && Array.isArray(lijstRes.data)) {
    for (const r of lijstRes.data) {
      if (r && typeof r === 'object' && !r.draft) {
        const sleutel = String(r.tag_name || r.id || '');
        if (sleutel) kandidatenMap.set(sleutel, r as Record<string, any>);
      }
    }
  }
  if (latestRes.status >= 200 && latestRes.status < 300 && latestRes.data && typeof latestRes.data === 'object' && !latestRes.data.draft) {
    const sleutel = String(latestRes.data.tag_name || latestRes.data.id || 'latest');
    if (!kandidatenMap.has(sleutel)) kandidatenMap.set(sleutel, latestRes.data as Record<string, any>);
  }

  const prefix = String(toegestaneTagPrefix || '').trim();
  const geschikt: Array<{ rel: Record<string, any>; versie: string; heeftTar: boolean; tijdMs: number; geenUitrolKopie: boolean }> = [];
  for (const rel of kandidatenMap.values()) {
    const info = extraheerReleaseVersieEnAsset(rel);
    if (prefix && !info.tag.startsWith(prefix)) continue;
    const heeftTar = Boolean(info.asset);
    const tijdMs = Date.parse(info.gepubliceerdOp) || 0;
    const geenUitrolKopie = !info.tag.toLowerCase().startsWith('uitrol-');
    geschikt.push({ rel, versie: info.versie, heeftTar, tijdMs, geenUitrolKopie });
  }

  // Пріоритет: 1) є .tar.gz, 2) найбільша версія РРРРММДД-ГГХХСС, 3) прямий випуск перед uitrol-копією тієї самої версії, 4) новіший час публікації
  geschikt.sort((a, b) => {
    if (a.heeftTar !== b.heeftTar) return a.heeftTar ? -1 : 1;
    if (a.versie && b.versie && a.versie !== b.versie) return b.versie.localeCompare(a.versie);
    if (a.versie && !b.versie) return -1;
    if (!a.versie && b.versie) return 1;
    if (a.geenUitrolKopie !== b.geenUitrolKopie) return a.geenUitrolKopie ? -1 : 1;
    return b.tijdMs - a.tijdMs;
  });

  // Прибираємо дублікати тієї самої версії (наприклад, прямий випуск і його uitrol-копія)
  const gezienVersie = new Set<string>();
  const uniek: Array<Record<string, any>> = [];
  for (const g of geschikt) {
    const k = g.versie || String(g.rel.tag_name || '');
    if (k && gezienVersie.has(k)) continue;
    if (k) gezienVersie.add(k);
    uniek.push(g.rel);
  }

  if (geschikt.length > 0) {
    return {
      status: 200,
      release: geschikt[0].rel,
      alleReleases: uniek.slice(0, 18),
      bron: lijstRes.status === 200 ? 'lijst-versie' : 'latest',
    };
  }
  const foutStatus = latestRes.status || lijstRes.status || 502;
  return { status: foutStatus, release: null, alleReleases: [], bron: 'geen' };
}

/**
 * Попередній перегляд випуску на GitHub ДО початку завантаження:
 * показує власникові, яку саме версію система вважає останньою (або за вказаною міткою), її розмір, дату,
 * чи вже є цей архів або частково завантажений .deel-файл на сервері, а також повертає компактний
 * перелік останніх випусків (останній, проміжні, встановлений, попередні).
 */
export async function haalLaatsteGithubReleaseInfo(invoer: {
  eigenaarId: string;
  repo?: string;
  tag?: string;
  forceer?: boolean;
}) {
  const inst = await githubOntvangstInstellingenVan(invoer.eigenaarId);
  const explicieteRepo = String(invoer.repo || '').trim();
  const ingesteldeRepo = String(inst.repo || '').trim();
  const repo = String(explicieteRepo || ingesteldeRepo || 'Tarasevych/hub').trim();
  if (!repo || !REPO.test(repo)) throw new GithubOntvangstFout('REPO_ONGELDIG', 400);
  if (explicieteRepo && ingesteldeRepo && explicieteRepo.toLowerCase() !== ingesteldeRepo.toLowerCase()) {
    throw new GithubOntvangstFout('GITHUB_ONJUISTE_BRON', 403);
  }
  if (explicieteRepo && !ingesteldeRepo && explicieteRepo.toLowerCase() !== 'tarasevych/hub') {
    throw new GithubOntvangstFout('GITHUB_ONJUISTE_BRON', 403);
  }

  const token = await leesGhToken(invoer.eigenaarId);
  const gevraagdeTag = schoonGithubReleaseTag(invoer.tag);
  if (gevraagdeTag && !TAG_RE.test(gevraagdeTag)) throw new GithubOntvangstFout('TAG_ONGELDIG', 400);

  const gevonden = await vindNieuwsteGithubRelease(token, repo, inst.toegestaneTagPrefix, invoer.forceer === true);
  let release: Record<string, any> | null = null;
  let bepalingBron: 'expliciete-tag' | 'lijst-versie' | 'latest' = 'lijst-versie';
  if (gevraagdeTag) {
    const uitLijst = gevonden.alleReleases.find((r) => {
      const inf = extraheerReleaseVersieEnAsset(r);
      return inf.tag === gevraagdeTag || inf.versie === gevraagdeTag;
    });
    if (uitLijst) {
      release = uitLijst;
      bepalingBron = 'expliciete-tag';
    } else {
      const res = await ghApiJson(token, `${API}/repos/${repo}/releases/tags/${encodeURIComponent(gevraagdeTag)}`, invoer.forceer === true);
      if (res.status < 200 || res.status >= 300 || !res.data) {
        throw new GithubOntvangstFout(`GITHUB_HTTP_${res.status || 502}`, res.status === 404 ? 404 : 502);
      }
      release = res.data as Record<string, any>;
      bepalingBron = 'expliciete-tag';
    }
  } else {
    if (!gevonden.release) {
      throw new GithubOntvangstFout(`GITHUB_HTTP_${gevonden.status || 502}`, gevonden.status === 404 ? 404 : 502);
    }
    release = gevonden.release;
    bepalingBron = gevonden.bron === 'latest' ? 'latest' : 'lijst-versie';
  }

  const info = extraheerReleaseVersieEnAsset(release);
  const body = String(release.body || '');
  const mSha = /sha256[:\s`*=]+([0-9a-f]{64})/i.exec(body);
  const digestRaw = String(info.asset?.digest || '');
  const mDigest = /^sha256:([0-9a-f]{64})$/i.exec(digestRaw);
  const assetSha256 = (mDigest?.[1] || mSha?.[1] || '').toLowerCase();
  const actieveVersie = await leesActieveVersieVanSysteem();
  const nieuwsteInfo = gevonden.release ? extraheerReleaseVersieEnAsset(gevonden.release) : info;
  const hoogsteVersie = nieuwsteInfo.versie || info.versie;

  // Збираємо стан пропозицій на сервері для всіх випусків зі списку
  const versieLijst = Array.from(
    new Set(
      [info.versie, ...gevonden.alleReleases.map((r) => extraheerReleaseVersieEnAsset(r).versie)].filter(Boolean),
    ),
  );
  const voorstelPerVersie = new Map<
    string,
    { id: string; status: string; bytes: number; ontvangen: number; pakketAanwezig: boolean; uitkomstCode?: string | null; voorcontroleOk?: boolean | null }
  >();
  let bestaandVoorstel: { id: string; status: string; bytes: number; ontvangen: number; pakketAanwezig: boolean; uitkomstCode?: string | null; voorcontroleOk?: boolean | null } | null = null;
  let hervatOntvangst: { id: string; ontvangenBytes: number; totaalBytes: number; status: string } | null = null;
  if (versieLijst.length > 0) {
    try {
      const [vRes, oRes] = await Promise.all([
        sys().query(
          `SELECT id, versie, status, bytes, ontvangen, uitkomst_code, (voorcontrole->>'ok')::boolean AS vc_ok FROM app.uitrol_voorstellen WHERE versie = ANY($1::text[]) ORDER BY aangemaakt_op DESC`,
          [versieLijst],
        ),
        info.versie
          ? sys().query(
              `SELECT id, asset_bytes, status, versie FROM app.uitrol_github_ontvangen
                WHERE user_id = $1 AND repo = $2 AND (tag = $3 OR versie = $4)
                ORDER BY bijgewerkt_op DESC LIMIT 3`,
              [invoer.eigenaarId, repo, info.tag, info.versie],
            )
          : Promise.resolve({ rows: [] as any[] }),
      ]);
      // UITROL-003: паралельна перевірка fs.stat по унікальних версіях замість послідовного циклу.
      const eerstePerVersie: Array<Record<string, any>> = [];
      const gezienV = new Set<string>();
      for (const row of vRes.rows) {
        const ver = String(row.versie || '');
        if (!ver || gezienV.has(ver)) continue;
        gezienV.add(ver);
        eerstePerVersie.push(row);
      }
      const [vStats, oStats] = await Promise.all([
        Promise.all(eerstePerVersie.map(async (row) => {
          const vid = String(row.id);
          const vbytes = Number(row.bytes || 0);
          const st = await stat(pakketPad(vid)).catch(() => null);
          return {
            ver: String(row.versie || ''),
            item: {
              id: vid,
              status: String(row.status),
              bytes: vbytes,
              ontvangen: Number(row.ontvangen || 0),
              pakketAanwezig: Boolean(st && st.isFile() && (vbytes === 0 || st.size === vbytes)),
              uitkomstCode: row.uitkomst_code ? String(row.uitkomst_code) : null,
              voorcontroleOk: typeof row.vc_ok === 'boolean' ? row.vc_ok : null,
            },
          };
        })),
        Promise.all(oRes.rows.map(async (r: Record<string, any>) => {
          const oid = String(r.id);
          const deelSt = await stat(path.join(voorstelDir(), `gh-${oid}.deel`)).catch(() => null);
          return { r, oid, deelSt };
        })),
      ]);
      for (const { ver, item } of vStats) voorstelPerVersie.set(ver, item);
      if (info.versie) {
        bestaandVoorstel = voorstelPerVersie.get(info.versie) || null;
      }
      const hervatBlokkadeStatussen = new Set(['voorcontrole_mislukt', 'geweigerd', 'overgeslagen', 'gedownload', 'voorcontrole_ok']);
      for (const { r, oid, deelSt } of oStats) {
        const rStatus = String(r.status || '').toLowerCase();
        const rVersie = String(r.versie || info.versie || '').trim();
        if (hervatBlokkadeStatussen.has(rStatus)) continue;
        if (actieveVersie && rVersie && rVersie <= actieveVersie) continue;
        if (actieveVersie && info.versie && info.versie <= actieveVersie) continue;
        if (deelSt && deelSt.isFile() && deelSt.size > 0) {
          hervatOntvangst = {
            id: oid,
            ontvangenBytes: deelSt.size,
            totaalBytes: info.assetBytes || Number(r.asset_bytes || 0),
            status: String(r.status || ''),
          };
          break;
        }
      }
    } catch { /* таблиця необов'язкова */ }
  }

  const uitgaven: GithubReleaseOverzichtItem[] = gevonden.alleReleases.map((rel) => {
    const rInfo = extraheerReleaseVersieEnAsset(rel);
    const v = rInfo.versie || rInfo.tag;
    const vst = voorstelPerVersie.get(v) || null;
    const rol: GithubReleaseOverzichtItem['rol'] =
      actieveVersie && v === actieveVersie
        ? 'geinstalleerd'
        : v === hoogsteVersie
          ? 'laatste'
          : !actieveVersie || v > actieveVersie
            ? 'tussen'
            : 'ouder';
    return {
      tag: rInfo.tag,
      versie: v,
      naam: tekst(rel.name || rInfo.tag, 200),
      assetNaam: rInfo.assetNaam,
      assetBytes: rInfo.assetBytes,
      gepubliceerdOp: rInfo.gepubliceerdOp,
      rol,
      voorstelId: vst?.id || null,
      voorstelStatus: vst?.status || null,
      uitkomstCode: vst?.uitkomstCode ?? null,
      voorcontroleOk: vst?.voorcontroleOk ?? null,
      pakketAanwezig: vst?.pakketAanwezig || false,
    };
  });

  return {
    ok: true,
    repo,
    tag: info.tag,
    versie: info.versie || info.tag,
    naam: tekst(release.name || info.tag, 200),
    assetNaam: info.assetNaam,
    assetBytes: info.assetBytes,
    assetSha256,
    gepubliceerdOp: info.gepubliceerdOp,
    htmlUrl: tekst(release.html_url || `https://github.com/${repo}/releases/tag/${encodeURIComponent(info.tag)}`, 300),
    bepalingBron,
    actieveVersie,
    isNieuwerDanActief: Boolean(info.versie && (!actieveVersie || info.versie > actieveVersie)),
    bestaandVoorstel,
    hervatOntvangst,
    uitgaven,
  };
}

async function sha256BestandDeel(pad: string, maxBytes?: number): Promise<{ hash: ReturnType<typeof createHash>; gelezen: number }> {
  const hash = createHash('sha256');
  let gelezen = 0;
  await new Promise<void>((resolve, reject) => {
    const rs = createReadStream(pad, maxBytes !== undefined && maxBytes > 0 ? { start: 0, end: maxBytes - 1 } : undefined);
    rs.on('data', (chunk: Buffer | string) => {
      const b = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;
      gelezen += b.byteLength;
      hash.update(b);
    });
    rs.on('end', () => resolve());
    rs.on('error', reject);
  });
  return { hash, gelezen };
}

async function downloadAssetMetLimiet(
  urlIn: string,
  token: string | undefined,
  doelPad: string,
  acceptHeader = 'application/octet-stream',
  opties?: {
    verwachteTotaalBytes?: number;
    hervatten?: boolean;
    signal?: AbortSignal;
    onVoortgang?: (ontvangenBytes: number, totaalBytes: number) => void;
    bewaarDeelBijFout?: boolean;
  },
): Promise<{ bytes: number; sha256: string; hervatVanBytes: number }> {
  await mkdir(path.dirname(doelPad), { recursive: true, mode: 0o750 });
  let bestaandeBytes = 0;
  if (opties?.hervatten !== false) {
    const st = await stat(doelPad).catch(() => null);
    if (st && st.isFile() && st.size > 0 && st.size < UITROL_LIMIETEN.maxBytes) {
      bestaandeBytes = st.size;
    }
  }

  // Якщо весь файл уже лежить на диску і його розмір точно дорівнює очікуваному розміру asset — не качаємо заново
  if (bestaandeBytes > 0 && opties?.verwachteTotaalBytes && bestaandeBytes === opties.verwachteTotaalBytes) {
    const { hash, gelezen } = await sha256BestandDeel(doelPad);
    opties.onVoortgang?.(gelezen, gelezen);
    return { bytes: gelezen, sha256: hash.digest('hex'), hervatVanBytes: bestaandeBytes };
  }

  let huidigUrl = urlIn;
  let res: Response | null = null;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (!downloadHostToegestaan(huidigUrl)) throw new GithubOntvangstFout('GITHUB_DOWNLOAD_HOST_GEWEIGERD', 400);
    const u = new URL(huidigUrl);
    const headers: Record<string, string> = {
      Accept: acceptHeader,
      'User-Agent': 'mijn-ruimte-uitrol-ontvanger',
    };
    if (bestaandeBytes > 0) {
      headers.Range = `bytes=${bestaandeBytes}-`;
    }
    // Ключ доступу GitHub ніколи не передається на CDN або сторонні хости перенаправлення.
    if (token && u.hostname.toLowerCase() === 'api.github.com') {
      headers.Authorization = `Bearer ${token}`;
      headers['X-GitHub-Api-Version'] = '2022-11-28';
    }
    const timeoutSig = AbortSignal.timeout(180_000);
    const combinedSig = opties?.signal ? AbortSignal.any([opties.signal, timeoutSig]) : timeoutSig;
    res = await doFetch(huidigUrl, { method: 'GET', redirect: 'manual', headers, signal: combinedSig });
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location') || '';
      if (!loc) throw new GithubOntvangstFout('GITHUB_REDIRECT_ONGELDIG', 502);
      huidigUrl = new URL(loc, huidigUrl).toString();
      res = null;
      continue;
    }
    break;
  }

  // 416 Range Not Satisfiable: можливо, файл уже завантажений або змінений — пробуємо з нуля
  if (res && res.status === 416 && bestaandeBytes > 0) {
    await rm(doelPad, { force: true }).catch(() => undefined);
    return downloadAssetMetLimiet(urlIn, token, doelPad, acceptHeader, { ...opties, hervatten: false });
  }

  if (!res || (!res.ok && res.status !== 206) || !res.body) {
    throw new GithubOntvangstFout(`GITHUB_HTTP_${res?.status || 502}`, 502);
  }

  const isPartial = res.status === 206 && bestaandeBytes > 0;
  const cl = Number(res.headers.get('content-length') || 0);
  const totaalBytes = isPartial
    ? (cl > 0 ? bestaandeBytes + cl : (opties?.verwachteTotaalBytes || bestaandeBytes))
    : (cl > 0 ? cl : (opties?.verwachteTotaalBytes || 0));
  if (totaalBytes > UITROL_LIMIETEN.maxBytes) throw new GithubOntvangstFout('GITHUB_TE_GROOT', 413);

  let hash = createHash('sha256');
  let bytes = 0;
  let hervatVanBytes = 0;
  if (isPartial) {
    const deelHash = await sha256BestandDeel(doelPad, bestaandeBytes);
    hash = deelHash.hash;
    bytes = deelHash.gelezen;
    hervatVanBytes = bytes;
  }

  const ws = createWriteStream(doelPad, { flags: isPartial ? 'a' : 'w', mode: 0o600 });
  opties?.onVoortgang?.(bytes, totaalBytes);

  try {
    const reader = res.body.getReader();
    let laatsteMelding = Date.now();
    while (true) {
      if (opties?.signal?.aborted) {
        throw new GithubOntvangstFout('GITHUB_GEANNULEERD', 499);
      }
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || !value.byteLength) continue;
      bytes += value.byteLength;
      if (bytes > UITROL_LIMIETEN.maxBytes) throw new GithubOntvangstFout('GITHUB_TE_GROOT', 413);
      hash.update(value);
      if (!ws.write(value)) {
        // P2-4 (QA-004): verwijder de tijdelijke error/drain-luisteraar zodra de andere afgaat (voorkomt MaxListenersExceededWarning op 90+ MB archieven).
        await new Promise<void>((resolve, reject) => {
          const onDrain = () => { ws.off('error', onErr); resolve(); };
          const onErr = (err: Error) => { ws.off('drain', onDrain); reject(err); };
          ws.once('drain', onDrain);
          ws.once('error', onErr);
        });
      }
      const nu = Date.now();
      if (nu - laatsteMelding >= 250 || (totaalBytes > 0 && bytes >= totaalBytes)) {
        laatsteMelding = nu;
        opties?.onVoortgang?.(bytes, totaalBytes || bytes);
      }
    }
    await new Promise<void>((resolve, reject) => {
      ws.end(() => resolve());
      ws.once('error', reject);
    });
    opties?.onVoortgang?.(bytes, totaalBytes || bytes);
  } catch (e) {
    ws.destroy();
    const isAbort = (e instanceof GithubOntvangstFout && e.code === 'GITHUB_GEANNULEERD')
      || (e as { name?: string })?.name === 'AbortError'
      || opties?.signal?.aborted;
    if (!opties?.bewaarDeelBijFout) {
      await rm(doelPad, { force: true }).catch(() => undefined);
    }
    if (isAbort) throw new GithubOntvangstFout('GITHUB_GEANNULEERD', 499);
    throw e;
  }

  return { bytes, sha256: hash.digest('hex'), hervatVanBytes };
}

async function haalExpectedSha256(
  release: Record<string, any>,
  assets: Array<Record<string, any>>,
  gekozenAssetNaam: string,
  token: string | undefined,
  expliciet?: string,
): Promise<string> {
  if (expliciet && SHA256_RE.test(expliciet.toLowerCase())) return expliciet.toLowerCase();

  const chosenAsset = assets.find((a) => String(a.name || '') === gekozenAssetNaam);
  const digestRaw = String(chosenAsset?.digest || '');
  const mDigest = /^sha256:([0-9a-f]{64})$/i.exec(digestRaw);
  if (mDigest) return mDigest[1].toLowerCase();

  const shaAsset = assets.find((a) => String(a.name || '') === `${gekozenAssetNaam}.sha256`)
    || assets.find((a) => /\.sha256$/i.test(String(a.name || '')));
  if (shaAsset?.url) {
    const tmp = path.join(voorstelDir(), `sha-${randomBytes(8).toString('hex')}.tmp`);
    try {
      await downloadAssetMetLimiet(String(shaAsset.url), token, tmp, 'application/octet-stream', { hervatten: false });
      const fh = await open(tmp, 'r');
      const buf = Buffer.alloc(512);
      const { bytesRead } = await fh.read(buf, 0, 512, 0);
      await fh.close();
      const txt = buf.subarray(0, bytesRead).toString('utf8');
      const m = /\b([0-9a-f]{64})\b/i.exec(txt);
      if (m) return m[1].toLowerCase();
    } catch { /* спробуємо з опису випуску */ }
    finally { await rm(tmp, { force: true }).catch(() => undefined); }
  }

  const body = String(release.body || '');
  const mBody = /sha256[:\s`*=]+([0-9a-f]{64})/i.exec(body);
  return mBody ? mBody[1].toLowerCase() : '';
}

async function leesVersieUitArchief(archiefPad: string, fallbackTag: string, assetNaam: string): Promise<string> {
  try {
    const { stdout: lijstOut } = await execFileAsync('tar', ['-tzf', archiefPad], { timeout: 10_000, maxBuffer: 4 * 1024 * 1024 });
    const regels = lijstOut.split(/\r?\n/).filter(Boolean);
    const hit = regels.find((p) => /^[^/]+\/UITROL-VERSIE$/.test(p) || p === 'UITROL-VERSIE');
    if (hit) {
      const { stdout: vOut } = await execFileAsync('tar', ['-xOzf', archiefPad, hit], { timeout: 5_000, maxBuffer: 4096 });
      const v = vOut.trim();
      if (VERSIE_RE.test(v)) return v;
    }
  } catch { /* запасний розбір із імені або мітки */ }
  const mNaam = /(\d{8}-\d{6})/.exec(assetNaam) || /(\d{8}-\d{6})/.exec(fallbackTag);
  return mNaam ? mNaam[1] : '';
}

async function eigenaarVoorbereiderGrant(eigenaarId: string): Promise<{ id: string; label: string }> {
  const { rows } = await sys().query(
    `SELECT id, label FROM app.uitrol_voorbereiders
      WHERE soort = 'account' AND onderwerp = $1 AND account_id = $1 AND ingetrokken_op IS NULL AND verloopt_op > now()
      ORDER BY verloopt_op DESC LIMIT 1`,
    [eigenaarId],
  );
  if (rows[0]) return { id: String(rows[0].id), label: String(rows[0].label || 'GitHub') };

  const uRes = await sys().query(`SELECT data->>'email' AS email FROM app.records WHERE tbl = 'users' AND id = $1 LIMIT 1`, [eigenaarId]);
  const label = tekst(uRes.rows[0]?.email || 'eigenaar', 80);
  const ins = await sys().query(
    `INSERT INTO app.uitrol_voorbereiders (soort, onderwerp, account_id, label, gegeven_door, verloopt_op, onbepaald, bron)
     VALUES ('account', $1, $1, $2, 'github-ontvangst', now() + interval '7 days', false, 'handmatig')
     RETURNING id, label`,
    [eigenaarId, label],
  );
  return { id: String(ins.rows[0].id), label: String(ins.rows[0].label) };
}

const AGENT_VOLLEDIGE_NAAM: Readonly<Record<AgentSlug, string>> = Object.freeze({
  antigravity: 'Google Antigravity',
  gemini: 'Google Gemini',
  claude: 'Claude',
  gpt: 'ChatGPT',
  codex: 'OpenAI Codex',
  grok: 'Grok',
  copilot: 'GitHub Copilot',
  mscopilot: 'Microsoft Copilot',
  cursor: 'Cursor',
  autoclaw: 'AutoClaw',
  windsurf: 'Windsurf',
  cline: 'Cline',
  devin: 'Devin',
  opencode: 'OpenCode',
  zcode: 'ZCode',
});

export function volledigeAgentNaam(rawSlug: string | undefined, fallbackLabel?: string): string {
  const s = String(rawSlug || '').trim().toLowerCase();
  if (isAgentSlug(s)) return AGENT_VOLLEDIGE_NAAM[s] || v2Agent(s).naam;
  const fb = String(fallbackLabel || '').trim();
  return fb || '';
}

async function vindAgentUitrolGrant(
  eigenaarId: string,
  rawAgentSlug: string,
): Promise<{ id: string; label: string; toegangNiveau: ToegangNiveau } | null> {
  const slug = String(rawAgentSlug || '').trim().toLowerCase();
  if (!slug || !eigenaarId) return null;
  const onderwerpen: Onderwerp[] = [{ soort: 'agent', id: slug, accountId: eigenaarId }];
  try {
    const { rows } = await sys().query(
      `SELECT id::text AS id
         FROM app.mcp_oauth_tokens
        WHERE user_id = $1
          AND agent = $2
          AND ruimte = 'technisch'
          AND revoked_at IS NULL
          AND refresh_expires_at > now()
        ORDER BY created_at DESC
        LIMIT 10`,
      [eigenaarId, slug],
    );
    for (const r of rows) {
      if (r.id) onderwerpen.push({ soort: 'mcp-koppeling', id: String(r.id), accountId: eigenaarId });
    }
  } catch { /* таблиця необов'язкова у чистих модульних прогонах */ }
  const g = await actieveGrant(onderwerpen).catch(() => null);
  return g ? { id: g.id, label: g.label, toegangNiveau: g.toegangNiveau } : null;
}

async function meldAgentOphalenStart(invoer: {
  eigenaarId: string;
  ontvangstId: string;
  repo: string;
  tagLabel: string;
  agentSlug: string;
  agentNaam: string;
}) {
  const link = 'https://admin.tarasevych.com/updates';
  await meld(
    invoer.eigenaarId,
    'uitrol',
    `Агент ${invoer.agentNaam} розпочав підготовку випуску ${invoer.tagLabel} / Agent ${invoer.agentNaam} start voorbereiding van release ${invoer.tagLabel}`,
    `Агент ${invoer.agentNaam} завантажує архів ${invoer.repo}@${invoer.tagLabel} із GitHub на попередню перевірку сервера. / Agent ${invoer.agentNaam} haalt archief ${invoer.repo}@${invoer.tagLabel} uit GitHub op voor voorcontrole op de server.`,
    link,
  ).catch(() => undefined);
  if (poolUrl('systeem') || poolUrl('app')) {
    await slaGebeurtenisOp(
      { userId: invoer.eigenaarId, ruimte: 'technisch' },
      {
        externeSleutel: `uitrol:github:ophalen:${invoer.ontvangstId}`,
        kanaal: 'systeem',
        subdomein: 'admin',
        bron: 'uitrol.wachtrij',
        soort: 'uitrol.wachtrij',
        ernst: 'info',
        titel: `Агент ${invoer.agentNaam} завантажує випуск ${invoer.tagLabel} / Agent ${invoer.agentNaam} haalt release ${invoer.tagLabel} op`,
        bericht: `Отримання та попередня перевірка ${invoer.repo}@${invoer.tagLabel} із GitHub.`,
        contextLabel: `${invoer.agentNaam} · GitHub (${invoer.repo})`,
        link,
        meta: { ontvangstId: invoer.ontvangstId, repo: invoer.repo, tag: invoer.tagLabel, mcpAgentSlug: invoer.agentSlug, mcpAgentNaam: invoer.agentNaam },
      },
    ).catch(() => undefined);
  }
}

async function sluitAgentOphalenStart(eigenaarId: string, ontvangstId: string, tagLabel: string) {
  if (tagLabel) {
    await meldingenSluiten('uitrol', `розпочав підготовку випуску ${tagLabel}`).catch(() => undefined);
  }
  if (!ontvangstId || (!poolUrl('systeem') && !poolUrl('app'))) return;
  await alsGebruiker(eigenaarId, async (q) => {
    await q(
      `UPDATE app.melding_ecosysteem_gebeurtenissen
          SET status = 'opgelost', bijgewerkt_op = now()
        WHERE user_id = $1 AND ruimte = 'technisch' AND externe_sleutel = $2 AND status <> 'opgelost'`,
      [eigenaarId, `uitrol:github:ophalen:${ontvangstId}`],
    );
  }).catch(() => undefined);
}

// ------------------------------------------------------------------------------------------------ основний потік приймання випуску
/** Нормалізує введену користувачем мітку випуску GitHub (приймає URL випуску, назву файла mijn-ruimte-…tar.gz або дату з пробілом «20261122 122237»). */
export function schoonGithubReleaseTag(rauw: unknown): string {
  let s = String(rauw ?? '').trim();
  if (!s) return '';
  try {
    if (/^https?:\/\//i.test(s)) {
      const u = new URL(s);
      const mTag = /\/releases\/(?:tag|download)\/([^/?#]+)/i.exec(u.pathname);
      if (mTag?.[1]) s = decodeURIComponent(mTag[1]).trim();
    }
  } catch {
    /* залишаємо рядок як є */
  }
  s = s.replace(/\.tar\.gz$/i, '').replace(/\.tgz$/i, '').trim();
  if (/^mijn-ruimte-\d{8}[- ]\d{6}$/i.test(s)) {
    s = s.replace(/^mijn-ruimte-/i, '');
  }
  const mSpatie = /^(\d{8})\s+(\d{6})$/.exec(s);
  if (mSpatie) {
    s = `${mSpatie[1]}-${mSpatie[2]}`;
  }
  if (s.toLowerCase() === 'latest') return '';
  return s;
}

/** Скасовує активне завантаження з GitHub; за замовчуванням зберігає .deel-файл, щоб можна було продовжити з місця зупинки. */
export async function annuleerGithubReleaseOp(invoer: {
  eigenaarId: string;
  ontvangstId?: string;
  wisDeel?: boolean;
}) {
  const doelId = String(invoer.ontvangstId || '').trim();
  const gevonden: ActieveGithubDownload[] = [];
  for (const d of actieveGithubDownloads.values()) {
    if (d.eigenaarId !== invoer.eigenaarId) continue;
    if (!doelId || d.ontvangstId === doelId) gevonden.push(d);
  }
  for (const d of gevonden) {
    d.fase = 'geannuleerd';
    d.controller.abort();
    actieveGithubDownloads.delete(d.ontvangstId);
    if (invoer.wisDeel) {
      await rm(path.join(voorstelDir(), `gh-${d.ontvangstId}.deel`), { force: true }).catch(() => undefined);
    }
    await sys().query(
      `UPDATE app.uitrol_github_ontvangen
          SET status = 'geannuleerd', fout_code = 'GITHUB_GEANNULEERD',
              asset_bytes = CASE WHEN $2 > 0 THEN $2 ELSE asset_bytes END,
              samenvatting_uk = $3, samenvatting_nl = $4, bijgewerkt_op = now()
        WHERE id = $1 AND user_id = $5`,
      [
        d.ontvangstId,
        d.ontvangenBytes,
        invoer.wisDeel
          ? `Завантаження ${d.tag || d.versie} із GitHub скасовано, тимчасовий файл прибрано.`
          : `Завантаження ${d.tag || d.versie} із GitHub призупинено на ${d.pct}% — можна продовжити з місця зупинки.`,
        invoer.wisDeel
          ? `Ophalen van ${d.tag || d.versie} uit GitHub geannuleerd, tijdelijk bestand verwijderd.`
          : `Ophalen van ${d.tag || d.versie} uit GitHub gepauzeerd op ${d.pct}% — kan worden hervat.`,
        invoer.eigenaarId,
      ],
    ).catch(() => undefined);
  }
  if (!gevonden.length && doelId) {
    if (invoer.wisDeel) {
      await rm(path.join(voorstelDir(), `gh-${doelId}.deel`), { force: true }).catch(() => undefined);
    }
    await sys().query(
      `UPDATE app.uitrol_github_ontvangen
          SET status = 'geannuleerd', fout_code = 'GITHUB_GEANNULEERD',
              samenvatting_uk = 'Завантаження з GitHub скасовано власником.',
              samenvatting_nl = 'Ophalen uit GitHub geannuleerd door de eigenaar.',
              bijgewerkt_op = now()
        WHERE id = $1 AND user_id = $2 AND status IN ('ontvangen', 'geannuleerd', 'fout')`,
      [doelId, invoer.eigenaarId],
    ).catch(() => undefined);
  }
  return {
    ok: true,
    geannuleerd: gevonden.map((d) => ({ ontvangstId: d.ontvangstId, tag: d.tag, versie: d.versie, pct: d.pct, ontvangenBytes: d.ontvangenBytes, totaalBytes: d.totaalBytes })),
  };
}

export async function haalGithubReleaseOp(invoer: {
  eigenaarId: string;
  actor?: { id: string; email?: string } | null;
  bron: 'webhook' | 'handmatig' | 'mcp';
  repo?: string;
  tag?: string;
  expectedSha256?: string;
  releasePayload?: Record<string, any> | null;
  agentSlug?: string;
  bestaandeOntvangstId?: string;
}) {
  const ontvangstStartMs = Date.now();
  const inst = await githubOntvangstInstellingenVan(invoer.eigenaarId);
  const explicieteRepo = String(invoer.repo || '').trim();
  const ingesteldeRepo = String(inst.repo || '').trim();
  const standaardHandmatigRepo =
    (invoer.bron === 'handmatig' || invoer.bron === 'mcp') && !explicieteRepo && !ingesteldeRepo
      ? 'Tarasevych/hub'
      : '';
  const repo = String(explicieteRepo || ingesteldeRepo || standaardHandmatigRepo).trim();
  if (!repo || !REPO.test(repo)) throw new GithubOntvangstFout('REPO_ONGELDIG', 400);
  if (explicieteRepo) {
    if (ingesteldeRepo && explicieteRepo.toLowerCase() !== ingesteldeRepo.toLowerCase()) {
      throw new GithubOntvangstFout('GITHUB_ONJUISTE_BRON', 403);
    }
    if ((invoer.bron === 'mcp' || invoer.bron === 'handmatig') && !ingesteldeRepo && explicieteRepo.toLowerCase() !== 'tarasevych/hub') {
      throw new GithubOntvangstFout('GITHUB_ONJUISTE_BRON', 403);
    }
  }

  const cleanAgentSlug = invoer.bron === 'mcp' && invoer.agentSlug ? String(invoer.agentSlug).trim().toLowerCase() : '';
  let agentGrant: { id: string; label: string; toegangNiveau: ToegangNiveau } | null = null;
  if (cleanAgentSlug) {
    agentGrant = await vindAgentUitrolGrant(invoer.eigenaarId, cleanAgentSlug);
  }
  const agentNaam = cleanAgentSlug ? volledigeAgentNaam(cleanAgentSlug, agentGrant?.label) : '';

  const token = await leesGhToken(invoer.eigenaarId);
  let release = invoer.releasePayload || null;

  if (!release) {
    const tag = schoonGithubReleaseTag(invoer.tag);
    if (tag && !TAG_RE.test(tag)) throw new GithubOntvangstFout('TAG_ONGELDIG', 400);
    if (tag) {
      const res = await ghApiJson(token, `${API}/repos/${repo}/releases/tags/${encodeURIComponent(tag)}`);
      if (res.status < 200 || res.status >= 300 || !res.data) {
        throw new GithubOntvangstFout(`GITHUB_HTTP_${res.status || 502}`, res.status === 404 ? 404 : 502);
      }
      release = res.data as Record<string, any>;
    } else {
      const gevonden = await vindNieuwsteGithubRelease(token, repo, inst.toegestaneTagPrefix);
      if (!gevonden.release) {
        throw new GithubOntvangstFout(`GITHUB_HTTP_${gevonden.status || 502}`, gevonden.status === 404 ? 404 : 502);
      }
      release = gevonden.release;
    }
  }

  const relInfo = extraheerReleaseVersieEnAsset(release);
  const tag = relInfo.tag || schoonGithubReleaseTag(invoer.tag);
  const releaseId = Number(release.id || 0);
  if (!tag || !TAG_RE.test(tag)) throw new GithubOntvangstFout('TAG_ONGELDIG', 400);

  const assets = Array.isArray(release.assets) ? (release.assets as Array<Record<string, any>>) : [];
  const asset = relInfo.asset;

  // Поновлення .deel виконується виключно за явним hervatOntvangstId (без прихованого автопідхоплення старих обривів).
  let ontvangstId = String(invoer.bestaandeOntvangstId || '');

  const wasAchtergrondStart = Boolean(invoer.bestaandeOntvangstId);
  if (ontvangstId) {
    await sys().query(
      `UPDATE app.uitrol_github_ontvangen
          SET repo = $2, tag = $3, versie = COALESCE(NULLIF($4, ''), versie), release_id = $5, asset_id = $6, asset_naam = $7,
              status = 'ontvangen', fout_code = '', samenvatting_uk = $8, samenvatting_nl = $9, bijgewerkt_op = now()
        WHERE id = $1`,
      [
        ontvangstId,
        repo,
        tag,
        relInfo.versie,
        Number.isSafeInteger(releaseId) ? releaseId : 0,
        Number(asset?.id || 0),
        tekst(asset?.name || '', 200),
        agentNaam
          ? `Агент ${agentNaam} завантажує випуск ${relInfo.versie || tag} із ${repo}…`
          : `Завантаження випуску ${relInfo.versie || tag} із ${repo}…`,
        agentNaam
          ? `Agent ${agentNaam} haalt release ${relInfo.versie || tag} uit ${repo} op…`
          : `Release ${relInfo.versie || tag} uit ${repo} wordt opgehaald…`,
      ],
    );
  } else {
    ontvangstId = (await sys().query(
      `INSERT INTO app.uitrol_github_ontvangen (user_id, ruimte, bron, repo, tag, versie, release_id, asset_id, asset_naam, status, samenvatting_uk, samenvatting_nl)
       VALUES ($1, 'technisch', $2, $3, $4, $5, $6, $7, $8, 'ontvangen', $9, $10)
       RETURNING id`,
      [
        invoer.eigenaarId,
        invoer.bron,
        repo,
        tag,
        relInfo.versie,
        Number.isSafeInteger(releaseId) ? releaseId : 0,
        Number(asset?.id || 0),
        tekst(asset?.name || '', 200),
        agentNaam
          ? `Агент ${agentNaam} отримав випуск ${relInfo.versie || tag} із ${repo}.`
          : `Отримано випуск ${relInfo.versie || tag} із ${repo}.`,
        agentNaam
          ? `Agent ${agentNaam} heeft release ${relInfo.versie || tag} uit ${repo} ontvangen.`
          : `Release ${relInfo.versie || tag} uit ${repo} ontvangen.`,
      ],
    )).rows[0].id as string;
  }
  const startTagLabel = relInfo.versie || tag;
  if (agentNaam && !wasAchtergrondStart) {
    await meldAgentOphalenStart({
      eigenaarId: invoer.eigenaarId,
      ontvangstId,
      repo,
      tagLabel: startTagLabel,
      agentSlug: cleanAgentSlug,
      agentNaam,
    });
  }

  const bijwerk = async (velden: {
    versie?: string;
    sha?: string;
    bytes?: number;
    voorstelId?: string | null;
    status: string;
    foutCode?: string;
    uk: string;
    nl: string;
  }) => {
    await sys().query(
      `UPDATE app.uitrol_github_ontvangen
          SET versie = COALESCE(NULLIF($2, ''), versie),
              asset_sha256 = COALESCE(NULLIF($3, ''), asset_sha256),
              asset_bytes = CASE WHEN $4 > 0 THEN $4 ELSE asset_bytes END,
              voorstel_id = COALESCE($5, voorstel_id),
              status = $6,
              fout_code = $7,
              samenvatting_uk = $8,
              samenvatting_nl = $9,
              bijgewerkt_op = now()
        WHERE id = $1`,
      [
        ontvangstId,
        velden.versie || '',
        velden.sha || '',
        velden.bytes || 0,
        velden.voorstelId || null,
        velden.status,
        tekst(velden.foutCode || '', 80),
        tekst(velden.uk, 800),
        tekst(velden.nl, 800),
      ],
    );
  };

  if (!asset || !asset.url) {
    await bijwerk({
      status: 'fout',
      foutCode: 'GITHUB_ASSET_ONTBREEKT',
      uk: `У випуску ${tag} немає архіву .tar.gz.`,
      nl: `Release ${tag} bevat geen .tar.gz-archief.`,
    });
    throw new GithubOntvangstFout('GITHUB_ASSET_ONTBREEKT', 404);
  }

  const assetNaam = String(asset.name || 'release.tar.gz');
  const tmpPad = path.join(voorstelDir(), `gh-${ontvangstId}.deel`);
  const controller = new AbortController();
  const actiefItem: ActieveGithubDownload = {
    ontvangstId,
    eigenaarId: invoer.eigenaarId,
    repo,
    tag,
    versie: relInfo.versie || tag,
    assetNaam,
    ontvangenBytes: 0,
    totaalBytes: relInfo.assetBytes,
    pct: 0,
    fase: 'ophalen',
    substap: 'verbinden',
    substapUk: 'З’єднання з GitHub Releases та початок завантаження архіву…',
    substapNl: 'Verbinden met GitHub Releases en starten van archiefdownload…',
    gestartOp: Date.now(),
    bijgewerktOp: Date.now(),
    voorstelId: null,
    hervatVanBytes: 0,
    controller,
  };
  actieveGithubDownloads.set(ontvangstId, actiefItem);

  const zetSubstap = (substap: string, substapUk: string, substapNl: string) => {
    actiefItem.substap = substap;
    actiefItem.substapUk = substapUk;
    actiefItem.substapNl = substapNl;
    actiefItem.bijgewerktOp = Date.now();
  };

  let schoonTmpInFinally = true;
  try {
    let laatsteDbUpdate = 0;
    const dl = await downloadAssetMetLimiet(String(asset.url), token, tmpPad, 'application/octet-stream', {
      verwachteTotaalBytes: relInfo.assetBytes || undefined,
      hervatten: true,
      signal: controller.signal,
      bewaarDeelBijFout: true,
      onVoortgang: (ontvangen, totaal) => {
        actiefItem.ontvangenBytes = ontvangen;
        actiefItem.totaalBytes = totaal || relInfo.assetBytes || ontvangen;
        actiefItem.pct = actiefItem.totaalBytes > 0 ? Math.min(100, Math.round((ontvangen / actiefItem.totaalBytes) * 100)) : 0;
        actiefItem.substap = 'stream';
        actiefItem.substapUk = `Отримання потоку архіву з GitHub (${actiefItem.pct}%)…`;
        actiefItem.substapNl = `Archiefstroom uit GitHub ontvangen (${actiefItem.pct}%)…`;
        actiefItem.bijgewerktOp = Date.now();
        if (actiefItem.bijgewerktOp - laatsteDbUpdate >= 1000) {
          laatsteDbUpdate = actiefItem.bijgewerktOp;
          void sys().query(
            `UPDATE app.uitrol_github_ontvangen SET asset_bytes = $2, bijgewerkt_op = now() WHERE id = $1 AND status = 'ontvangen'`,
            [ontvangstId, ontvangen],
          ).catch(() => undefined);
        }
      },
    });
    actiefItem.hervatVanBytes = dl.hervatVanBytes;
    const downloadEindMs = Date.now();
    actiefItem.ontvangenBytes = dl.bytes;
    actiefItem.totaalBytes = dl.bytes;
    actiefItem.pct = 100;
    actiefItem.fase = 'voorcontrole';
    zetSubstap(
      'sha256-verificatie',
      'Завантаження завершено (100%). Звірка контрольної суми SHA-256 архіву…',
      'Download voltooid (100%). SHA-256-controlesom van het archief verifiëren…',
    );
    void sys().query(
      `UPDATE app.uitrol_github_ontvangen
          SET asset_bytes = $2,
              samenvatting_uk = $3,
              samenvatting_nl = $4,
              bijgewerkt_op = now()
        WHERE id = $1 AND status = 'ontvangen'`,
      [ontvangstId, dl.bytes, actiefItem.substapUk, actiefItem.substapNl],
    ).catch(() => undefined);

    // Перевірка магічних байтів gzip
    const kop = Buffer.alloc(2);
    const fh = await open(tmpPad, 'r');
    try { await fh.read(kop, 0, 2, 0); } finally { await fh.close(); }
    if (kop[0] !== 0x1f || kop[1] !== 0x8b) {
      await bijwerk({
        bytes: dl.bytes,
        sha: dl.sha256,
        status: 'geweigerd',
        foutCode: 'GEEN_GZIP',
        uk: `Файл ${assetNaam} із GitHub не є архівом gzip.`,
        nl: `Bestand ${assetNaam} uit GitHub is geen geldig gzip-archief.`,
      });
      throw new GithubOntvangstFout('GEEN_GZIP', 400);
    }

    const expectedSha = await haalExpectedSha256(release, assets, assetNaam, token, invoer.expectedSha256);
    if (expectedSha && expectedSha !== dl.sha256) {
      await bijwerk({
        bytes: dl.bytes,
        sha: dl.sha256,
        status: 'geweigerd',
        foutCode: 'GITHUB_SHA256_VERSCHILT',
        uk: `SHA-256 файлу ${assetNaam} не збігається з очікуваним у випуску.`,
        nl: `SHA-256 van ${assetNaam} komt niet overeen met de opgegeven controlesom.`,
      });
      throw new GithubOntvangstFout('GITHUB_SHA256_VERSCHILT', 422);
    }

    zetSubstap(
      'versie-lezen',
      'SHA-256 підтверджено. Читання UITROL-VERSIE з архіву…',
      'SHA-256 bevestigd. UITROL-VERSIE uit het archief lezen…',
    );
    const versie = await leesVersieUitArchief(tmpPad, tag, assetNaam);
    if (!VERSIE_RE.test(versie)) {
      await bijwerk({
        bytes: dl.bytes,
        sha: dl.sha256,
        status: 'geweigerd',
        foutCode: 'VERSIE_ONGELDIG',
        uk: `У пакеті з GitHub не знайдено коректний UITROL-VERSIE (очікується YYYYMMDD-HHMMSS).`,
        nl: `Geen geldige UITROL-VERSIE (verwacht YYYYMMDD-HHMMSS) in het pakket uit GitHub gevonden.`,
      });
      throw new GithubOntvangstFout('VERSIE_ONGELDIG', 400);
    }
    actiefItem.versie = versie;

    let toegepast: Set<string> | null = null;
    try { toegepast = new Set((await sys().query('SELECT version FROM app.schema_migrations')).rows.map((r: { version: string }) => String(r.version))); } catch { toegepast = null; }
    const proef = proefVoorArchief(dl.sha256);
    const vcStartMs = Date.now();
    const vcFn = voorcontroleOverride ?? pakketVoorcontrole;
    const vc = await vcFn(tmpPad, {
      versie,
      actieveVersie: releaseInfo().versie || undefined,
      actieveCommit: releaseInfo().commit || undefined,
      toegepasteMigraties: toegepast,
      archiefToken: token,
      geinstalleerd: geinstalleerdeRelease(),
      ...(archiefControleOverride ? { archiefControle: archiefControleOverride } : {}),
      proef,
      onStap: (st) => {
        zetSubstap(st.id, st.uk, st.nl);
      },
    });
    const vcEndMs = Date.now();

    const grant = agentGrant || await eigenaarVoorbereiderGrant(invoer.eigenaarId);
    const delegatieNiveau: ToegangNiveau = agentGrant?.toegangNiveau ?? 'uploaden';
    const voorbereiderLabel = agentNaam
      ? tekst(`${agentNaam} · GitHub (${repo}@${tag})`, 80)
      : tekst(`GitHub (${invoer.bron}): ${repo}@${tag}`, 80);
    const beschrijving = (vc.meta.samenvatting || String(release.body || '')).slice(0, 8000);
    const commit = vc.meta.commit && /^[0-9a-f]{7,64}$/i.test(vc.meta.commit) ? vc.meta.commit.toLowerCase() : null;
    const targetCommitish = typeof release.target_commitish === 'string' ? release.target_commitish.trim() : '';
    const gitMeta = extraheerGitMetadata({
      pakketMeta: vc.meta,
      targetCommitish,
      wijzigingen: beschrijving,
      voorbereider: voorbereiderLabel,
    });
    const ketenDurenMs = {
      ...leegKetenDurenMs(),
      selected: Math.max(0, actiefItem.gestartOp - ontvangstStartMs),
      transfer: Math.max(0, downloadEindMs - actiefItem.gestartOp),
      verify: Math.max(0, vcEndMs - vcStartMs),
    };
    const verrijktMeta = {
      ...vc.meta,
      gitBranch: gitMeta.gitBranch,
      taakId: gitMeta.taakId,
      ketenDurenMs,
      herkomstKanaal: invoer.bron,
      ...(cleanAgentSlug
        ? {
            mcpAgentSlug: cleanAgentSlug,
            mcpAgentNaam: agentNaam,
            delegatieNiveau,
          }
        : {}),
    };

    if (!vc.resultaat.ok) {
      await sluitAgentOphalenStart(invoer.eigenaarId, ontvangstId, startTagLabel);
      const foutLijst = vc.resultaat.controles.filter((c) => c.niveau === 'fout').map((c) => c.id).join(', ').slice(0, 200);
      // Зберігаємо архів у пропозиції зі статусом 'afgebroken' (VOORCONTROLE_MISLUKT), щоб власник міг натиснути «Спробувати знову з останнім завантаженим архівом» без повторного завантаження
      let bewaardVoorstelId: string | null = null;
      try {
        const bestaande = await sys().query(`SELECT id FROM app.uitrol_voorstellen WHERE versie = $1 LIMIT 1`, [versie]);
        if (bestaande.rows[0]) {
          bewaardVoorstelId = String(bestaande.rows[0].id);
          await sys().query(
            `UPDATE app.uitrol_voorstellen
                SET status = 'afgebroken', bytes = $2, sha256 = $3, ontvangen = $2,
                    uitkomst_code = 'VOORCONTROLE_MISLUKT', voorcontrole = $4::jsonb, pakket_meta = $5::jsonb, bijgewerkt_op = now()
              WHERE id = $1 AND status NOT IN ('goedgekeurd', 'geinstalleerd')`,
            [bewaardVoorstelId, dl.bytes, dl.sha256, JSON.stringify(vc.resultaat), JSON.stringify(verrijktMeta)],
          );
        } else {
          const insMislukt = await sys().query(
            `INSERT INTO app.uitrol_voorstellen
               (versie, status, bytes, sha256, ontvangen, voorbereider_id, voorbereider_label, account_id, bron_commit, wijzigingen, tests, diff_samenvatting, uitkomst_code, voorcontrole, pakket_meta)
             VALUES ($1, 'afgebroken', $2, $3, $2, $4, $5, $6, $7, $8, '{}'::jsonb, '', 'VOORCONTROLE_MISLUKT', $9::jsonb, $10::jsonb)
             RETURNING id`,
            [versie, dl.bytes, dl.sha256, grant.id, voorbereiderLabel, invoer.eigenaarId, commit, beschrijving, JSON.stringify(vc.resultaat), JSON.stringify(verrijktMeta)],
          );
          bewaardVoorstelId = String(insMislukt.rows[0].id);
        }
        if (bewaardVoorstelId) {
          await copyFile(tmpPad, pakketPad(bewaardVoorstelId)).catch(() => undefined);
        }
      } catch { /* якщо не вдалося зберегти пропозицію, основний потік не падає */ }

      await bijwerk({
        versie,
        bytes: dl.bytes,
        sha: dl.sha256,
        voorstelId: bewaardVoorstelId,
        status: 'voorcontrole_mislukt',
        foutCode: 'VOORCONTROLE_MISLUKT',
        uk: `Перевірка відхилила випуск ${versie} із GitHub: ${foutLijst}. Архів збережено на сервері для повторної спроби.`,
        nl: `Voorcontrole weigerde release ${versie} uit GitHub: ${foutLijst}. Archief op de server bewaard om opnieuw te proberen.`,
      });
      await import('./uitrol-stroom').then((s) => s.stroomVastleggenVanExternBewijs(invoer.eigenaarId, {
        versie,
        ...(bewaardVoorstelId ? { voorstelId: bewaardVoorstelId } : {}),
        soort: 'github-ontvangst',
        bron: `github:${invoer.bron}`,
        status: 'mislukt',
        samenvattingUk: `Отримано ${repo}@${tag}, але voorcontrole виявила помилки: ${foutLijst}.`,
        samenvattingNl: `${repo}@${tag} opgehaald, maar voorcontrole vond fouten: ${foutLijst}.`,
        pakketSha256: dl.sha256,
        bewijsData: { repo, tag, bron: invoer.bron, foutLijst, controles: vc.resultaat.controles.map((c) => ({ id: c.id, niveau: c.niveau })) },
      })).catch(() => undefined);
      const misluktSleutel = bewaardVoorstelId ? `voorstel:${bewaardVoorstelId}` : versie;
      const misluktLink = bewaardVoorstelId
        ? `https://admin.tarasevych.com/updates?uitrol=voorstel:${bewaardVoorstelId}`
        : `https://admin.tarasevych.com/updates?uitrol=${encodeURIComponent(misluktSleutel)}`;
      const misluktTitel = agentNaam
        ? `Агент ${agentNaam}: випуск ${versie} з GitHub не пройшов перевірку / Agent ${agentNaam}: release ${versie} uit GitHub geweigerd`
        : `Випуск ${versie} з GitHub не пройшов перевірку / Release ${versie} uit GitHub geweigerd`;
      await meld(
        invoer.eigenaarId,
        'uitrol.mislukt',
        misluktTitel,
        `Випуск ${repo}@${tag} завантажено, але попередня перевірка зупинила його (${foutLijst}). / Release ${repo}@${tag} is opgehaald, maar door de voorcontrole geweigerd (${foutLijst}).`,
        misluktLink,
      ).catch(() => undefined);
      if (poolUrl('systeem') || poolUrl('app')) {
        await slaGebeurtenisOp(
          { userId: invoer.eigenaarId, ruimte: 'technisch' },
          {
            externeSleutel: `uitrol:github:${versie}:voorcontrole_fout`,
            kanaal: 'systeem',
            subdomein: 'admin',
            bron: 'uitrol.github.voorcontrole_mislukt',
            soort: 'uitrol.mislukt',
            ernst: 'kritiek',
            titel: misluktTitel,
            bericht: `Випуск ${repo}@${tag} зупинено перевіркою (${foutLijst}).`,
            contextLabel: agentNaam ? `${agentNaam} · GitHub (${repo})` : `GitHub · ${repo}`,
            link: misluktLink,
            meta: { uitrolSleutel: misluktSleutel, voorstelId: bewaardVoorstelId, versie, repo, tag, foutLijst, ...(cleanAgentSlug ? { mcpAgentSlug: cleanAgentSlug, mcpAgentNaam: agentNaam } : {}) },
          },
        ).catch((err) => {
          console.warn('[uitrol-github-ontvangen] slaGebeurtenisOp waarschuwing:', (err as Error).message);
        });
      }
      return {
        ok: false,
        ontvangstId,
        voorstelId: bewaardVoorstelId,
        versie,
        status: 'voorcontrole_mislukt',
        code: 'VOORCONTROLE_MISLUKT',
        voorcontrole: vc.resultaat,
      };
    }

    // Попередня перевірка успішна -> створюємо пропозицію «wacht-op-goedkeuring» (установлення без passkey ніколи не запускається).
    let voorstelId = '';
    try {
      const ins = await sys().query(
        `INSERT INTO app.uitrol_voorstellen
           (versie, status, bytes, sha256, ontvangen, voorbereider_id, voorbereider_label, account_id, bron_commit, wijzigingen, tests, diff_samenvatting, voorcontrole, pakket_meta)
         VALUES ($1, 'wacht-op-goedkeuring', $2, $3, $2, $4, $5, $6, $7, $8, '{}'::jsonb, '', $9::jsonb, $10::jsonb)
         RETURNING id`,
        [
          versie,
          dl.bytes,
          dl.sha256,
          grant.id,
          voorbereiderLabel,
          invoer.eigenaarId,
          commit,
          beschrijving,
          JSON.stringify(vc.resultaat),
          JSON.stringify(verrijktMeta),
        ],
      );
      voorstelId = String(ins.rows[0].id);
    } catch (err) {
      if (String((err as { code?: string }).code) === '23505') {
        const bestRes = await sys().query(`SELECT id, status FROM app.uitrol_voorstellen WHERE versie = $1 ORDER BY aangemaakt_op DESC LIMIT 1`, [versie]).catch(() => ({ rows: [] as any[] }));
        const bestId = bestRes.rows[0] ? String(bestRes.rows[0].id) : null;
        const bestStatus = bestRes.rows[0] ? String(bestRes.rows[0].status || '') : '';
        if (bestId && bestStatus !== 'goedgekeurd' && bestStatus !== 'geinstalleerd') {
          await copyFile(tmpPad, pakketPad(bestId)).catch(() => undefined);
        }
        await bijwerk({
          versie,
          bytes: dl.bytes,
          sha: dl.sha256,
          voorstelId: bestId,
          status: 'overgeslagen',
          foutCode: 'VERSIE_BESTAAT_AL',
          uk: `Версія ${versie} уже є у списку пропозицій на сервері.`,
          nl: `Versie ${versie} bestaat al in de lijst met voorstellen.`,
        });
        return { ok: true, overgeslagen: true, code: 'VERSIE_BESTAAT_AL', ontvangstId, voorstelId: bestId, versie };
      }
      throw err;
    }

    await rename(tmpPad, pakketPad(voorstelId));
    await sluitAgentOphalenStart(invoer.eigenaarId, ontvangstId, startTagLabel);
    await import('./uitrol-selectief-terugdraaien').then((m) => m.releaseWijzigingVastleggen({
      versie,
      voorstelId,
      commitSha: commit || undefined,
      herkomstKanaal: invoer.bron === 'mcp' ? 'mcp' : 'github',
      auteur: String(vc.meta.auteur || agentNaam || grant.label || ''),
      agent: String(cleanAgentSlug || vc.meta.agent || ''),
      samenvattingUk: beschrijving,
      samenvattingNl: beschrijving,
      status: 'wacht',
    })).catch(() => undefined);
    actiefItem.voorstelId = voorstelId;
    actiefItem.fase = 'klaar';
    if (agentGrant) await verbruiktGrantEenheid(agentGrant.id);
    await bijwerk({
      versie,
      bytes: dl.bytes,
      sha: dl.sha256,
      voorstelId,
      status: 'voorcontrole_ok',
      uk: `Завантажено з GitHub (${repo}@${tag}), перевірку пройдено — чекає схвалення passkey.`,
      nl: `Uit GitHub opgehaald (${repo}@${tag}), voorcontrole geslaagd — wacht op passkey-goedkeuring.`,
    });

    await schrijfBeheerAudit({
      actor: invoer.actor || null,
      eigenaar: invoer.eigenaarId,
      actie: 'owner.uitrol.github.ontvangen',
      doel: { soort: 'release', id: versie, naam: repo },
      details: { bron: invoer.bron, tag, voorstelId, sha256: dl.sha256, bytes: dl.bytes, hervatVanBytes: dl.hervatVanBytes },
      service: 'admin',
    });

    await import('./uitrol-stroom').then(async (s) => {
      await s.stroomVastleggenVanVoorstel(voorstelId, 'klaar', invoer.eigenaarId);
      await s.stroomVastleggenVanExternBewijs(invoer.eigenaarId, {
        versie,
        voorstelId,
        soort: 'github-ontvangst',
        bron: `github:${invoer.bron}`,
        status: 'geslaagd',
        samenvattingUk: `Випуск ${repo}@${tag} отримано й перевірено (SHA-256 ${dl.sha256.slice(0, 12)}…); передано на схвалення passkey.`,
        samenvattingNl: `Release ${repo}@${tag} opgehaald en gecontroleerd (SHA-256 ${dl.sha256.slice(0, 12)}…); klaar voor passkey-goedkeuring.`,
        pakketSha256: dl.sha256,
        bewijsData: { repo, tag, bron: invoer.bron, assetNaam, voorstelId, bytes: dl.bytes },
      });
    }).catch(() => undefined);

    const actieveV = releaseInfo().versie || '';
    const alVerder = (actieveV && versie <= actieveV) || Boolean(
      (await sys().query(
        `SELECT 1 FROM app.uitrol_runs WHERE versie = $1 AND staat IN ('bezig', 'klaar') LIMIT 1`,
        [versie],
      ).catch(() => ({ rows: [] as any[] }))).rows[0],
    );
    if (!alVerder) {
      const klaarSleutel = `voorstel:${voorstelId}`;
      const klaarLink = `https://admin.tarasevych.com/updates?uitrol=voorstel:${voorstelId}`;
      const klaarTitel = agentNaam
        ? `Агент ${agentNaam} підготував випуск ${versie} — готовий до схвалення / Agent ${agentNaam} heeft release ${versie} voorbereid — klaar voor goedkeuring`
        : `Випуск ${versie} із GitHub готовий до схвалення / Release ${versie} uit GitHub klaar voor goedkeuring`;
      const klaarBerichtMeld = agentNaam
        ? delegatieNiveau === 'installeren'
          ? `Агент ${agentNaam} підготував випуск ${versie} (${repo}@${tag}), перевірку пройдено. Делеговане право встановлення активне — натисніть, щоб підтвердити запуск ключем доступу та спостерігати встановлення наживо. / Agent ${agentNaam} heeft release ${versie} (${repo}@${tag}) voorbereid, voorcontrole geslaagd. Gedelegeerd installatierecht is actief — klik om de start met uw toegangssleutel te bevestigen en de installatie live te volgen.`
          : `Агент ${agentNaam} підготував випуск ${versie} (${repo}@${tag}). Перевірку пройдено — відкрийте «Оновлення» й схваліть ключем доступу. / Agent ${agentNaam} heeft release ${versie} (${repo}@${tag}) voorbereid. Voorcontrole geslaagd — open «Updates» en keur goed met uw toegangssleutel.`
        : `Отримано ${repo}@${tag} (${invoer.bron}). Перевірку пройдено — відкрийте «Оновлення» й схваліть passkey. / ${repo}@${tag} ontvangen (${invoer.bron}). Voorcontrole geslaagd — open «Updates» en keur goed met uw passkey.`;
      const klaarBerichtEco = agentNaam
        ? delegatieNiveau === 'installeren'
          ? `Агент ${agentNaam} підготував випуск ${versie} (${repo}@${tag}). Делеговане право встановлення активне — натисніть, щоб підтвердити запуск ключем доступу та спостерігати встановлення наживо.`
          : `Агент ${agentNaam} підготував випуск ${versie} (${repo}@${tag}). Перевірку пройдено — очікує схвалення ключем доступу.`
        : `Отримано ${repo}@${tag} (${invoer.bron}). Перевірку пройдено — очікує схвалення passkey.`;
      await meld(
        invoer.eigenaarId,
        'uitrol',
        klaarTitel,
        klaarBerichtMeld,
        klaarLink,
      ).catch(() => undefined);
      if (poolUrl('systeem') || poolUrl('app')) {
        await slaGebeurtenisOp(
          { userId: invoer.eigenaarId, ruimte: 'technisch' },
          {
            externeSleutel: `uitrol:voorstel:${voorstelId}:wacht`,
            kanaal: 'systeem',
            subdomein: 'admin',
            bron: 'uitrol.wacht',
            soort: 'uitrol.wacht',
            ernst: 'hoog',
            titel: klaarTitel,
            bericht: klaarBerichtEco,
            contextLabel: agentNaam ? `${agentNaam} · GitHub (${repo})` : `GitHub · ${repo}`,
            link: klaarLink,
            meta: {
              uitrolSleutel: klaarSleutel,
              voorstelId,
              versie,
              repo,
              tag,
              gitBranch: gitMeta.gitBranch,
              taakId: gitMeta.taakId,
              ...(cleanAgentSlug ? { mcpAgentSlug: cleanAgentSlug, mcpAgentNaam: agentNaam, delegatieNiveau } : {}),
            },
          },
        ).catch((err) => {
          console.warn('[uitrol-github-ontvangen] slaGebeurtenisOp waarschuwing:', (err as Error).message);
        });
      }
    }

    return {
      ok: true,
      ontvangstId,
      voorstelId,
      versie,
      repo,
      tag,
      sha256: dl.sha256,
      bytes: dl.bytes,
      hervatVanBytes: dl.hervatVanBytes,
      status: 'wacht-op-goedkeuring',
    };
  } catch (e) {
    // Якщо завантаження було скасовано або обірвалося під час мережевого читання — залишаємо .deel-файл для продовження з місця зупинки!
    const code = e instanceof GithubOntvangstFout ? e.code : '';
    if (code === 'GITHUB_GEANNULEERD' || code.startsWith('GITHUB_HTTP_') || !code) {
      schoonTmpInFinally = false;
    }
    throw e;
  } finally {
    actieveGithubDownloads.delete(ontvangstId);
    if (schoonTmpInFinally) {
      await rm(tmpPad, { force: true }).catch(() => undefined);
    }
  }
}

/**
 * UPD-010: фоновий запуск отримання випуску з GitHub на сервері.
 * Одразу створює запис 'ontvangen' (або продовжує попередній перерваний із .deel-файлом) і повертає керування оглядачу,
 * тож перехід на іншу вкладку або піддомен ніколи не обриває завантаження й перевірку випуску.
 */
export async function startGithubReleaseAchtergrond(invoer: {
  eigenaarId: string;
  actor?: { id: string; email?: string } | null;
  bron: 'webhook' | 'handmatig' | 'mcp';
  repo?: string;
  tag?: string;
  expectedSha256?: string;
  agentSlug?: string;
  hervatOntvangstId?: string;
}) {
  const inst = await githubOntvangstInstellingenVan(invoer.eigenaarId);
  const explicieteRepo = String(invoer.repo || '').trim();
  const ingesteldeRepo = String(inst.repo || '').trim();
  const standaardHandmatigRepo =
    (invoer.bron === 'handmatig' || invoer.bron === 'mcp') && !explicieteRepo && !ingesteldeRepo
      ? 'Tarasevych/hub'
      : '';
  const repo = String(explicieteRepo || ingesteldeRepo || standaardHandmatigRepo).trim();
  if (!repo || !REPO.test(repo)) throw new GithubOntvangstFout('REPO_ONGELDIG', 400);
  if (explicieteRepo) {
    if (ingesteldeRepo && explicieteRepo.toLowerCase() !== ingesteldeRepo.toLowerCase()) {
      throw new GithubOntvangstFout('GITHUB_ONJUISTE_BRON', 403);
    }
    if ((invoer.bron === 'mcp' || invoer.bron === 'handmatig') && !ingesteldeRepo && explicieteRepo.toLowerCase() !== 'tarasevych/hub') {
      throw new GithubOntvangstFout('GITHUB_ONJUISTE_BRON', 403);
    }
  }
  const tag = schoonGithubReleaseTag(invoer.tag);
  if (tag && !TAG_RE.test(tag)) throw new GithubOntvangstFout('TAG_ONGELDIG', 400);

  let ontvangstId = String(invoer.hervatOntvangstId || '').trim();
  if (ontvangstId) {
    const check = await sys().query(
      `SELECT id, tag FROM app.uitrol_github_ontvangen WHERE id = $1 AND user_id = $2 LIMIT 1`,
      [ontvangstId, invoer.eigenaarId],
    ).catch(() => ({ rows: [] as any[] }));
    if (!check.rows[0]) ontvangstId = '';
  }

  if (ontvangstId) {
    await sys().query(
      `UPDATE app.uitrol_github_ontvangen
          SET status = 'ontvangen', fout_code = '',
              samenvatting_uk = $2, samenvatting_nl = $3, bijgewerkt_op = now()
        WHERE id = $1`,
      [
        ontvangstId,
        `Продовжено завантаження ${tag || 'останнього випуску'} із ${repo} з місця зупинки…`,
        `Ophalen van ${tag || 'nieuwste release'} uit ${repo} hervat vanaf het stoppunt…`,
      ],
    );
  } else {
    ontvangstId = (await sys().query(
      `INSERT INTO app.uitrol_github_ontvangen (user_id, ruimte, bron, repo, tag, release_id, asset_id, asset_naam, status, samenvatting_uk, samenvatting_nl)
       VALUES ($1, 'technisch', $2, $3, $4, 0, 0, '', 'ontvangen', $5, $6)
       RETURNING id`,
      [
        invoer.eigenaarId,
        invoer.bron,
        repo,
        tag || 'latest',
        `Запущено фонове завантаження ${tag || 'останнього випуску'} із ${repo}…`,
        `Ophalen op de achtergrond gestart voor ${tag || 'nieuwste release'} uit ${repo}…`,
      ],
    )).rows[0].id as string;
  }

  const startAgentSlug = invoer.bron === 'mcp' && invoer.agentSlug ? String(invoer.agentSlug).trim().toLowerCase() : '';
  const startAgentNaam = startAgentSlug ? volledigeAgentNaam(startAgentSlug) : '';
  if (startAgentNaam) {
    await meldAgentOphalenStart({
      eigenaarId: invoer.eigenaarId,
      ontvangstId,
      repo,
      tagLabel: tag || 'latest',
      agentSlug: startAgentSlug,
      agentNaam: startAgentNaam,
    });
  }

  void haalGithubReleaseOp({ ...invoer, repo, tag: tag || undefined, bestaandeOntvangstId: ontvangstId }).catch(async (e) => {
    await sluitAgentOphalenStart(invoer.eigenaarId, ontvangstId, tag || 'latest');
    const code = e instanceof GithubOntvangstFout ? e.code : 'UITROL_GITHUB_FOUT';
    if (code === 'GITHUB_GEANNULEERD') return;
    await sys().query(
      `UPDATE app.uitrol_github_ontvangen
          SET status = 'fout', fout_code = $2, samenvatting_uk = $3, samenvatting_nl = $4, bijgewerkt_op = now()
        WHERE id = $1 AND status = 'ontvangen'`,
      [
        ontvangstId,
        tekst(code, 80),
        `Фонове завантаження з GitHub перервалося (${code}) — можна продовжити з місця зупинки.`,
        `Ophalen uit GitHub op de achtergrond is onderbroken (${code}) — kan vanaf het stoppunt worden hervat.`,
      ],
    ).catch(() => undefined);
  });

  return { ok: true, achtergrond: true, gestart: true, ontvangstId, repo, tag: tag || 'latest' };
}

// ------------------------------------------------------------------------------------------------ обробка вхідного приймача подій GitHub
export async function verwerkGithubUitrolWebhook(invoer: {
  handtekening: string;
  gebeurtenis: string;
  leveringId: string;
  rauwLichaam: string;
}): Promise<{ ok: true; resultaat: Record<string, unknown> } | { ok: false; fout: string; status: number }> {
  const handtekening = String(invoer.handtekening || '').trim();
  const gebeurtenis = String(invoer.gebeurtenis || '').trim().slice(0, 60);
  const leveringId = String(invoer.leveringId || '').trim();
  if (!handtekening.startsWith('sha256=')) return { ok: false, fout: 'GITHUB_WEBHOOK_ONGELDIG', status: 401 };
  if (!/^[A-Za-z0-9_.:-]{4,120}$/.test(leveringId)) return { ok: false, fout: 'GITHUB_WEBHOOK_ONGELDIG', status: 400 };
  if (Buffer.byteLength(invoer.rauwLichaam, 'utf8') > MAX_WEBHOOK_BYTES) return { ok: false, fout: 'WEBHOOK_TE_GROOT', status: 413 };

  let payload: any;
  try { payload = JSON.parse(invoer.rauwLichaam); } catch { return { ok: false, fout: 'GITHUB_WEBHOOK_ONGELDIG', status: 400 }; }
  const repoFull = String(payload?.repository?.full_name || '').trim();

  // Шукаємо налаштування власника з увімкненим приймачем подій (для вказаного сховища або єдиного активного).
  const { rows: instRows } = await sys().query(
    `SELECT eigenaar_id, repo, webhook_aan, webhook_auto_ophalen, toegestane_tag_prefix
       FROM app.uitrol_github_instellingen
      WHERE webhook_aan = true AND ($1 = '' OR lower(repo) = lower($1))
      ORDER BY bijgewerkt_op DESC LIMIT 3`,
    [repoFull],
  );
  if (!instRows.length) return { ok: false, fout: 'GITHUB_WEBHOOK_ONGELDIG', status: 403 };

  let matchedInst: any = null;
  for (const r of instRows) {
    const geheim = await leesWebhookGeheim(String(r.eigenaar_id));
    if (!geheim) continue;
    const verwacht = `sha256=${createHmac('sha256', geheim).update(invoer.rauwLichaam, 'utf8').digest('hex')}`;
    const a = Buffer.from(handtekening, 'utf8');
    const b = Buffer.from(verwacht, 'utf8');
    if (a.length === b.length && timingSafeEqual(a, b)) {
      matchedInst = r;
      break;
    }
  }
  if (!matchedInst) return { ok: false, fout: 'GITHUB_WEBHOOK_ONGELDIG', status: 401 };

  const eigenaarId = String(matchedInst.eigenaar_id);
  const tag = String(payload?.release?.tag_name || '').trim().slice(0, 120);

  // Захист від повторної доставки (X-GitHub-Delivery)
  const insLev = await sys().query(
    `INSERT INTO app.uitrol_github_webhook_leveringen (delivery_id, user_id, ruimte, gebeurtenis, repo, tag, uitkomst)
     VALUES ($1, $2, 'technisch', $3, $4, $5, 'ontvangen')
     ON CONFLICT (delivery_id) DO NOTHING RETURNING delivery_id`,
    [leveringId, eigenaarId, gebeurtenis || 'onbekend', repoFull || String(matchedInst.repo || ''), tag],
  );
  if (!insLev.rows[0]) {
    return { ok: true, resultaat: { ok: true, herhaling: true, code: 'GITHUB_WEBHOOK_HERHALING' } };
  }

  const updateLevering = async (uitkomst: string) => {
    await sys().query(
      `UPDATE app.uitrol_github_webhook_leveringen SET uitkomst = $2 WHERE delivery_id = $1`,
      [leveringId, uitkomst.slice(0, 60)],
    ).catch(() => undefined);
  };

  if (gebeurtenis === 'ping') {
    await updateLevering('ping-ok');
    return { ok: true, resultaat: { ok: true, ping: true } };
  }

  if (gebeurtenis !== 'release' || payload?.action !== 'published' || payload?.release?.draft === true) {
    await updateLevering(`genegeerd:${gebeurtenis}:${String(payload?.action || '')}`);
    return { ok: true, resultaat: { ok: true, overgeslagen: true, reden: 'GEBEURTENIS_GENEGEERD' } };
  }

  const prefix = String(matchedInst.toegestane_tag_prefix || '');
  if (prefix && !tag.startsWith(prefix)) {
    await updateLevering('tag-prefix-overgeslagen');
    return { ok: true, resultaat: { ok: true, overgeslagen: true, reden: 'TAG_PREFIX_VERSCHILT' } };
  }

  // EENHEID-005: не підтягувати старі/вже встановлені релізи, власні дзеркала naInstallatie() та вже перевірені/відхилені версії.
  const relInfo = extraheerReleaseVersieEnAsset(payload?.release);
  const relVersie = relInfo.versie || extraheerReleaseVersieEnAsset({ tag_name: tag, assets: [] }).versie;
  const actieveVersie = await leesActieveVersieVanSysteem();
  if (actieveVersie && relVersie && relVersie <= actieveVersie) {
    await updateLevering('overgeslagen:al-actief-of-ouder');
    return { ok: true, resultaat: { ok: true, overgeslagen: true, reden: 'AL_GEINSTALLEERD_OF_OUDER', versie: relVersie, actieveVersie } };
  }
  if (tag || relVersie) {
    const [spiegelRes, klaarRunRes, verwerktVoorstelRes] = await Promise.all([
      sys().query(
        `SELECT 1 FROM app.uitrol_github_publicaties WHERE (tag = $1 AND $1 <> '') OR (versie = $2 AND $2 <> '') LIMIT 1`,
        [tag, relVersie],
      ).catch(() => ({ rows: [] as any[] })),
      relVersie
        ? sys().query(`SELECT 1 FROM app.uitrol_runs WHERE versie = $1 AND staat = 'klaar' LIMIT 1`, [relVersie]).catch(() => ({ rows: [] as any[] }))
        : Promise.resolve({ rows: [] as any[] }),
      relVersie
        ? sys().query(
            `SELECT 1 FROM app.uitrol_voorstellen
              WHERE versie = $1 AND (status IN ('geinstalleerd', 'wacht-op-goedkeuring', 'goedgekeurd') OR uitkomst_code = 'VOORCONTROLE_MISLUKT')
              LIMIT 1`,
            [relVersie],
          ).catch(() => ({ rows: [] as any[] }))
        : Promise.resolve({ rows: [] as any[] }),
    ]);
    if (spiegelRes.rows[0] || klaarRunRes.rows[0]) {
      await updateLevering('overgeslagen:eigen-spiegel');
      return { ok: true, resultaat: { ok: true, overgeslagen: true, reden: 'EIGEN_SPIEGEL_PUBLICATIE', tag, versie: relVersie } };
    }
    if (verwerktVoorstelRes.rows[0]) {
      await updateLevering('overgeslagen:al-verwerkt');
      return { ok: true, resultaat: { ok: true, overgeslagen: true, reden: 'AL_VERWERKT', versie: relVersie } };
    }
  }

  if (matchedInst.webhook_auto_ophalen !== true) {
    // UITROL-005 (А5): коли автозавантаження вимкнене, не ставимо status='ontvangen', щоб не з'являвся 30-хв фантом «Завантаження з GitHub…».
    await sys().query(
      `INSERT INTO app.uitrol_github_ontvangen (user_id, ruimte, bron, repo, tag, release_id, status, fout_code, samenvatting_uk, samenvatting_nl)
       VALUES ($1, 'technisch', 'webhook', $2, $3, $4, 'overgeslagen', 'WEBHOOK_AUTO_OPHALEN_UIT', $5, $6)`,
      [
        eigenaarId,
        repoFull || String(matchedInst.repo),
        tag,
        Number(payload?.release?.id || 0),
        `Отримано сповіщення приймача подій про випуск ${tag} (автозавантаження вимкнено).`,
        `Webhook ontvangen voor release ${tag} (automatisch ophalen staat uit).`,
      ],
    );
    await updateLevering('aangemeld');
    return { ok: true, resultaat: { ok: true, aangemeld: true, tag } };
  }

  try {
    const out = await haalGithubReleaseOp({
      eigenaarId,
      actor: null,
      bron: 'webhook',
      repo: repoFull || String(matchedInst.repo),
      tag,
      releasePayload: payload.release,
    });
    await updateLevering(out.ok ? 'verwerkt' : 'voorcontrole-mislukt');
    return { ok: true, resultaat: out };
  } catch (e) {
    const code = e instanceof GithubOntvangstFout ? e.code : 'FOUT';
    await updateLevering(`fout:${code}`);
    return { ok: true, resultaat: { ok: false, code } };
  }
}

// ------------------------------------------------------------------------------------------------ маршрути HTTP
type Ctx = { event: Record<string, unknown>; body: unknown; params: Record<string, string> };
type SessionOk = { user: { id: string; email: string; role?: string }; service?: string };
type Resp = Awaited<ReturnType<RouterMiddleware>>;
export type GithubOntvangstRouteDeps = {
  requireSession: (event: Record<string, unknown>, body: unknown) => Promise<SessionOk | { errorCode: string }>;
  isEigenaar: (u: SessionOk['user']) => boolean;
  sterkeStapOp?: (ctx: unknown, auth: SessionOk) => Promise<Resp | null>;
};
const lichaam = (b: unknown) => (b && typeof b === 'object' ? b : {}) as Record<string, unknown>;
const kopVan = (ev: Record<string, unknown>, naam: string): string => {
  const h = (ev?.headers || {}) as Record<string, unknown>;
  for (const [k, v] of Object.entries(h)) if (k.toLowerCase() === naam) return String(v ?? '');
  return '';
};

export function uitrolGithubOntvangenRoutes(deps: GithubOntvangstRouteDeps): Record<string, RouterMiddleware[]> {
  const eigenaar = (opts: { sterk?: boolean; mcpToegestaan?: boolean }, run: (ctx: Ctx, auth: SessionOk, viaMcp: boolean) => Promise<Resp | unknown>) => (async (raw) => {
    const ctx = raw as unknown as Ctx;
    const viaMcp = Boolean(opts.mcpToegestaan && gedelegeerdeSessie(ctx.event));
    const auth = await deps.requireSession(ctx.event, ctx.body);
    if ('errorCode' in auth) return error(auth.errorCode, auth.errorCode.includes('FORBIDDEN') ? 403 : 401);
    if (auth.service !== 'admin') return error('ADMIN_SERVICE_REQUIRED', 403);
    if (!deps.isEigenaar(auth.user)) return error('OWNER_REQUIRED', 403);
    if (opts.sterk && !viaMcp) {
      if (!deps.sterkeStapOp) return error('STEP_UP_STRONG_REQUIRED', 403);
      const su = await deps.sterkeStapOp(ctx, auth);
      if (su) return su;
    }
    try {
      const uit = await run(ctx, auth, viaMcp);
      return uit && typeof uit === 'object' && 'statusCode' in (uit as object) ? uit as Resp : json(uit);
    } catch (e) {
      if (e instanceof GithubOntvangstFout) return error(e.code, e.status >= 400 && e.status < 500 ? e.status : 400);
      console.error('[uitrol-github-ontvangen] route:', (e as Error).message);
      return error('UITROL_GITHUB_FOUT', 500);
    }
  }) as RouterMiddleware;
  const wie = (a: SessionOk) => ({ id: a.user.id, email: a.user.email });

  return {
    'POST /api/owner/uitrol/github/ontvangst/stand': [eigenaar({}, async (_c, a) => githubOntvangstStand(a.user.id))],
    'POST /api/owner/uitrol/github/laatste': [eigenaar({}, async (c, a) => {
      const limiet = await rateLimit(`uitrol-gh-laatste:${a.user.id}`, 30, 600);
      if (!limiet.ok) return error('RATE_LIMITED', 429);
      const b = lichaam(c.body);
      return haalLaatsteGithubReleaseInfo({
        eigenaarId: a.user.id,
        repo: b.repo ? String(b.repo) : undefined,
        tag: b.tag ? String(b.tag) : undefined,
        forceer: b.forceer === true,
      });
    })],
    'POST /api/owner/uitrol/github/annuleren': [eigenaar({}, async (c, a) => {
      const b = lichaam(c.body);
      return annuleerGithubReleaseOp({
        eigenaarId: a.user.id,
        ontvangstId: b.ontvangstId ? String(b.ontvangstId) : (b.id ? String(b.id) : undefined),
        wisDeel: b.wisDeel === true,
      });
    })],
    'POST /api/owner/uitrol/github/ontvangst/instellen': [eigenaar({ sterk: true }, async (c, a) => {
      const b = lichaam(c.body);
      return githubOntvangstInstellen(wie(a), {
        repo: b.repo,
        webhookAan: b.webhookAan,
        webhookAutoOphalen: b.webhookAutoOphalen,
        toegestaneTagPrefix: b.toegestaneTagPrefix,
        webhookGeheim: b.webhookGeheim,
        genereerGeheim: b.genereerGeheim,
      });
    })],
    // UITROL-003: завантаження релізу з GitHub НІКОЛИ не встановлює його (лише кладе в чергу wacht-op-goedkeuring після перевірки SHA-256 і TRACE-001).
    // Власник підтверджує ключ доступу ОДИН раз — при схваленні встановлення (/voorstel/goedkeuren), а не двічі на кожному етапі.
    'POST /api/owner/uitrol/github/ophalen': [eigenaar({ mcpToegestaan: true }, async (c, a, viaMcp) => {
      const limiet = await rateLimit(`uitrol-gh-ophalen:${a.user.id}`, 10, 3600);
      if (!limiet.ok) return error('RATE_LIMITED', 429);
      const b = lichaam(c.body);
      const bron = viaMcp || b.bron === 'mcp' ? 'mcp' : 'handmatig';
      const del = gedelegeerdeSessie(c.event);
      const agentSlug = del?.agent || (typeof b.agent === 'string' ? b.agent.trim() : undefined);
      const hervatId = b.hervatOntvangstId ? String(b.hervatOntvangstId) : undefined;
      const params = {
        eigenaarId: a.user.id,
        actor: wie(a),
        bron: bron as 'handmatig' | 'mcp',
        repo: b.repo ? String(b.repo) : undefined,
        tag: b.tag ? String(b.tag) : undefined,
        expectedSha256: b.sha256 ? String(b.sha256) : undefined,
        agentSlug,
        ...(hervatId ? { hervatOntvangstId: hervatId, bestaandeOntvangstId: hervatId } : {}),
      };
      if (b.achtergrond === true) return startGithubReleaseAchtergrond(params);
      return haalGithubReleaseOp(params);
    })],
    // Публічний вхідний приймач сповіщень GitHub (без сеансу реп'яшків; перевірка підпису виключно через HMAC-SHA256 у X-Hub-Signature-256).
    'POST /api/uitrol/github/webhook': [async (raw) => {
      const ctx = raw as unknown as Ctx;
      if (!(await rateLimit('uitrol-gh-webhook', 120, 60, { failClosed: false })).ok) {
        return error('RATE_LIMITED', 429);
      }
      const rauw = typeof ctx.event?.body === 'string'
        ? ctx.event.body
        : typeof ctx.event?.rawBody === 'string'
          ? ctx.event.rawBody
          : typeof ctx.body === 'string'
            ? ctx.body
            : JSON.stringify(ctx.body ?? {});
      const uit = await verwerkGithubUitrolWebhook({
        handtekening: kopVan(ctx.event, 'x-hub-signature-256'),
        gebeurtenis: kopVan(ctx.event, 'x-github-event'),
        leveringId: kopVan(ctx.event, 'x-github-delivery'),
        rauwLichaam: rauw,
      });
      return uit.ok ? json(uit.resultaat) : error(uit.fout, uit.status);
    }],
  };
}
