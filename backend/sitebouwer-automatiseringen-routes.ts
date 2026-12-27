// SITEBOUWER-008 (`SB-VNEXT-55`, `SB-VNEXT-56`) — серверний рушій DAG-автоматизацій,
// сховище в пам’яті та PostgreSQL (alsGebruiker + FORCE RLS за (user_id, ruimte)),
// жорсткий SSRF-захист вихідних вебхуків, мости екосистеми та маршрути `/api/owner/sitebouwer/automatiseringen/*`.
// Без прямого імпорту `vlaggen` — `vlagAan` передається через `deps`.
import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';
import { error, json } from '../server/platform';
import { auditToevoegen } from '../server/platform/audit';
import { rateLimit } from '../server/platform/beveiliging';
import { getPool } from '../server/platform/pg';
import { gebeurtenisAanmaken } from './agenda-google';
import { spiegelLeg } from './agenda-spiegel';
import { alsGebruiker } from './ai-toestemmingen';
import { PUBLIC_DOMAIN, SERVICE_HOSTS } from './uitrol-identiteit';
import { schrijfKlantopdracht } from './klantrelatiebeheer-opslag';
import { enqueue } from './mail-opstel';
import { meld } from './melder';
import { slaGebeurtenisOp } from './meldingen-ecosysteem';
import { metLade as metAgendaLade } from './ruimte-cloud-agenda';
import { gegevensRuimteVeilig } from './ruimte-scheiding';
import { pgSiteBouwerCmsOpslag } from './sitebouwer-cms-opslag';
import { SiteBouwerFout } from './sitebouwer-opslag';
import { werkWerkbladBlokViaAutomatiseringBij } from './sitebouwer-werkblad-brug';
import { pinnedFetch } from './veilig-ophalen';
import { normaliseerDeelnemers } from '../shared/agenda-model';
import { adresSoort, ipv4Getal, ipv6Groepen } from '../shared/extern-bureaublad';
import type { Lade } from '../shared/ruimte-scheiding';
import {
  AUTOMATISERING_SJABLONEN,
  evalueerVoorwaarde,
  evalueerVoorwaardeGroep,
  isGeldigeTriggerSoort,
  leesVeldPad,
  valideerAutomatiseringDag,
  type AutomatiseringActieSoort,
  type AutomatiseringKnoop,
  type AutomatiseringRand,
  type AutomatiseringRunStap,
  type AutomatiseringRunStatus,
  type SiteAutomatisering,
  type SiteAutomatiseringRun,
  type TriggerSoort,
} from '../shared/sitebouwer-automatiseringen';
import { jsonbTekst, knipVeilig } from '../shared/tekst-veilig';

type SessionOk = {
  user: { id: string; email?: string; role?: string; name?: string };
  service?: string;
};
type RequireSession = (event: Record<string, unknown>, body: unknown) => Promise<SessionOk | { errorCode: string }>;
type Ctx = { event: Record<string, unknown>; body: unknown; params?: Record<string, string> };
type Q = (sql: string, params?: unknown[]) => Promise<{ rows: any[]; rowCount: number | null }>; // eslint-disable-line @typescript-eslint/no-explicit-any

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID_RE.test(v.trim());
const kloon = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const bObj = (b: unknown): Record<string, unknown> => (b && typeof b === 'object' && !Array.isArray(b) ? (b as Record<string, unknown>) : {});
const normRuimte = (r: string): 'prive' | 'technisch' => (r === 'technisch' ? 'technisch' : 'prive');

export const AUTOMATISERING_WEBHOOK_HEADER = 'X-MijnRuimte-Signature';
export const AUTOMATISERING_REPLAY_VENSTER_SEC = 300;

export interface VeiligeWebhookUrlOpties {
  staLokaalTestHttpToe?: boolean;
  toegestaneTestUrls?: readonly string[];
  taal?: 'uk' | 'nl';
}

/**
 * Жорсткий захист від SSRF для вихідних HTTP-вебхуків автоматизацій:
 * - приймає ЛИШЕ `https://` (або в явному тестовому режимі — виключно URL із `toegestaneTestUrls`);
 * - блокує `localhost`, `.local`, `.internal`, `.localdomain`, `metadata.goog*`,
 *   IPv4 loopback (127.0.0.0/8), приватні мережі (10/8, 172.16/12, 192.168/16),
 *   link-local/metadata (169.254/16, 0/8), IPv6 loopback/ULA/link-local (::1, fc00::/7, fe80::/10)
 *   та IPv4-in-IPv6 обхідні форми.
 */
export function controleerVeiligeWebhookUrl(
  rawUrl: unknown,
  opties: VeiligeWebhookUrlOpties = {},
): { ok: true; url: string } | { ok: false; code: 'WEBHOOK_URL_ONGELDIG' | 'WEBHOOK_PROTOCOL_ONGELDIG' | 'WEBHOOK_SSRF_GEWEIGERD'; reden: string } {
  const nl = opties.taal === 'nl';
  if (typeof rawUrl !== 'string') {
    return { ok: false, code: 'WEBHOOK_URL_ONGELDIG', reden: nl ? 'URL moet een tekenreeks zijn.' : 'URL має бути рядком.' };
  }
  const schoon = rawUrl.trim();
  if (!schoon || schoon.length > 2000 || /[\u0000-\u001f\u007f\\]/.test(schoon)) {
    return { ok: false, code: 'WEBHOOK_URL_ONGELDIG', reden: nl ? 'Lege of onveilige URL.' : 'Порожній або небезпечний URL.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(schoon);
  } catch {
    return { ok: false, code: 'WEBHOOK_URL_ONGELDIG', reden: nl ? 'Ongeldige URL-syntaxis.' : 'Некоректний синтаксис URL.' };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, code: 'WEBHOOK_URL_ONGELDIG', reden: nl ? 'Inloggegevens in de URL zijn niet toegestaan.' : 'Облікові дані в URL заборонені.' };
  }

  const genormHref = parsed.toString();
  if (opties.staLokaalTestHttpToe === true && parsed.protocol === 'http:') {
    const toegestaan = (opties.toegestaneTestUrls ?? []).some((u) => {
      try {
        return new URL(u).toString() === genormHref;
      } catch {
        return false;
      }
    });
    if (toegestaan) {
      return { ok: true, url: genormHref };
    }
    return {
      ok: false,
      code: 'WEBHOOK_SSRF_GEWEIGERD',
      reden: nl ? 'Lokale HTTP is alleen toegestaan voor gecontroleerde test-URL’s.' : 'Локальний HTTP дозволено лише для перевірених тестових URL.',
    };
  }

  if (parsed.protocol !== 'https:') {
    return { ok: false, code: 'WEBHOOK_PROTOCOL_ONGELDIG', reden: nl ? 'Alleen het protocol https:// is toegestaan.' : 'Дозволено лише протокол https://.' };
  }

  const host = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase().replace(/\.+$/, '');
  if (!host) {
    return { ok: false, code: 'WEBHOOK_URL_ONGELDIG', reden: nl ? 'Hostnaam ontbreekt in de URL.' : 'Відсутній хост URL.' };
  }

  if (
    host === 'localhost'
    || host.endsWith('.localhost')
    || host === 'local'
    || host.endsWith('.local')
    || host === 'internal'
    || host.endsWith('.internal')
    || host.endsWith('.localdomain')
    || host === 'metadata.google.internal'
    || host === 'metadata.goog'
    || host === 'instance-data'
  ) {
    return {
      ok: false,
      code: 'WEBHOOK_SSRF_GEWEIGERD',
      reden: nl ? `Interne of lokale host is niet toegestaan (${host}).` : `Внутрішній або локальний хост заборонено (${host}).`,
    };
  }

  // Блокування нестандартних числових/шістнадцяткових/вісімкових IP-форм
  if (/^(?:\d+|0x[0-9a-f]+)(?:\.(?:\d+|0x[0-9a-f]+))*$/i.test(host) && ipv4Getal(host) === null) {
    return {
      ok: false,
      code: 'WEBHOOK_SSRF_GEWEIGERD',
      reden: nl ? 'Niet-standaard numeriek IP-adres is niet toegestaan.' : 'Нестандартна числова IP-адреса заборонена.',
    };
  }

  if (isIP(host) !== 0 || ipv6Groepen(host) !== null) {
    const soort = adresSoort(host);
    if (soort !== 'publiek') {
      return {
        ok: false,
        code: 'WEBHOOK_SSRF_GEWEIGERD',
        reden: nl ? `Niet-openbaar IP-adres (${soort}) geblokkeerd door SSRF-beveiliging.` : `Непублічна IP-адреса (${soort}) заблокована захистом SSRF.`,
      };
    }
  }

  return { ok: true, url: genormHref };
}

export function controleerWebhookKnopenSsrf(
  knopen: readonly AutomatiseringKnoop[],
  opties: VeiligeWebhookUrlOpties = {},
): { ok: true } | { ok: false; code: string; knoopId: string; reden: string } {
  for (let i = 0; i < knopen.length; i += 1) {
    const k = knopen[i];
    if (k.soort === 'actie' && k.actieSoort === 'uitgaande_webhook') {
      const url = k.config?.url;
      const check = controleerVeiligeWebhookUrl(url, opties);
      if (!check.ok) {
        return { ok: false, code: check.code, knoopId: k.id, reden: check.reden };
      }
    }
  }
  return { ok: true };
}

export function signeerAutomatiseringWebhook(geheim: string, timestampSec: number, bodyStr: string): string {
  const t = Math.floor(timestampSec);
  const sig = createHmac('sha256', geheim).update(`${t}.${bodyStr}`, 'utf8').digest('hex');
  return `t=${t},v1=${sig}`;
}

export function verifieerAutomatiseringWebhook(
  geheim: string,
  signatureHeader: unknown,
  bodyStr: string,
  nowSec: number = Math.floor(Date.now() / 1000),
  maxSkewSec: number = AUTOMATISERING_REPLAY_VENSTER_SEC,
): { ok: true; timestampSec: number } | { ok: false; code: 'WEBHOOK_SIGNATURE_MISSING' | 'WEBHOOK_SIGNATURE_INVALID' | 'WEBHOOK_REPLAY_EXPIRED' } {
  if (!signatureHeader || typeof signatureHeader !== 'string' || !signatureHeader.trim()) {
    return { ok: false, code: 'WEBHOOK_SIGNATURE_MISSING' };
  }
  const tekst = signatureHeader.trim();
  if (tekst.length > 300) return { ok: false, code: 'WEBHOOK_SIGNATURE_INVALID' };
  let tVal = '';
  let v1Val = '';
  for (const deel of tekst.split(',')) {
    const eq = deel.indexOf('=');
    if (eq <= 0) continue;
    const k = deel.slice(0, eq).trim();
    const v = deel.slice(eq + 1).trim();
    if (k === 't') tVal = v;
    else if (k === 'v1') v1Val = v;
  }
  if (!/^\d{9,13}$/.test(tVal) || !/^[a-f0-9]{64}$/i.test(v1Val)) {
    return { ok: false, code: 'WEBHOOK_SIGNATURE_INVALID' };
  }
  const timestampSec = Number(tVal);
  if (!Number.isSafeInteger(timestampSec) || timestampSec <= 0) {
    return { ok: false, code: 'WEBHOOK_SIGNATURE_INVALID' };
  }
  if (Math.abs(Math.floor(nowSec) - timestampSec) > maxSkewSec) {
    return { ok: false, code: 'WEBHOOK_REPLAY_EXPIRED' };
  }
  const verwachtHex = createHmac('sha256', geheim)
    .update(`${timestampSec}.${bodyStr}`, 'utf8')
    .digest('hex');
  const a = Buffer.from(v1Val.toLowerCase(), 'hex');
  const b = Buffer.from(verwachtHex, 'hex');
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return { ok: false, code: 'WEBHOOK_SIGNATURE_INVALID' };
  }
  return { ok: true, timestampSec };
}

/** Безпечна інтерполяція `{{поле}}` для шаблонів листів, завдань, сповіщень і вебхуків. */
export function interpoleerSjabloonTekst(sjabloon: string, context: Record<string, unknown>): string {
  return String(sjabloon || '').replace(/\{\{\s*([a-zA-Z0-9_.-]{1,80})\s*\}\}/g, (_m, pad: string) => {
    const waarde = leesVeldPad(context, pad);
    if (waarde === undefined || waarde === null || typeof waarde === 'object') return '';
    return String(waarde).slice(0, 500);
  });
}

// ---------------------------------------------------------------------------
// Сховище автоматизацій та журналу запусків (пам’ять + PostgreSQL FORCE RLS)
// ---------------------------------------------------------------------------

export interface AutomatiseringOpslaanInvoer {
  id?: string;
  siteId: string;
  naam: string;
  actief?: boolean;
  triggerSoort: TriggerSoort;
  triggerConfig?: Record<string, unknown>;
  knopen: AutomatiseringKnoop[];
  randen: AutomatiseringRand[];
  verwachteVersie?: number;
}

export interface UitgesteldeAutomatiseringTaak {
  id: string;
  lade: Lade;
  siteId: string;
  automatiseringId: string;
  knoopId: string;
  actieSoort: string;
  config: Record<string, unknown>;
  payload: Record<string, unknown>;
  uitvoerenOp: string;
  status: 'wachtend' | 'bezig' | 'voltooid' | 'mislukt';
  pogingen: number;
  foutmelding: string;
}

export interface SiteBouwerAutomatiseringOpslag {
  lijstAutomatiseringen(lade: Lade, siteId: string): Promise<SiteAutomatisering[]>;
  haalAutomatisering(lade: Lade, siteId: string, automatiseringId: string): Promise<SiteAutomatisering | null>;
  lijstActieveVoorTrigger(lade: Lade, siteId: string, triggerSoort: TriggerSoort): Promise<SiteAutomatisering[]>;
  slaAutomatiseringOp(lade: Lade, invoer: AutomatiseringOpslaanInvoer): Promise<SiteAutomatisering>;
  verwijderAutomatisering(lade: Lade, siteId: string, automatiseringId: string): Promise<boolean>;
  lijstRuns(lade: Lade, siteId: string, automatiseringId?: string, limiet?: number): Promise<SiteAutomatiseringRun[]>;
  registreerRun(
    lade: Lade,
    run: Omit<SiteAutomatiseringRun, 'id'> & { id?: string },
  ): Promise<SiteAutomatiseringRun>;
  verhoogUitvoeringenTeller(lade: Lade, siteId: string, automatiseringId: string): Promise<void>;
  vindPubliekeAutomatisering(
    siteId: string,
    automatiseringId: string,
  ): Promise<{ eigenaar: Lade; automatisering: SiteAutomatisering } | null>;
  planVertraging?(
    lade: Lade,
    invoer: {
      siteId: string;
      automatiseringId: string;
      knoopId: string;
      actieSoort: string;
      config: Record<string, unknown>;
      payload: Record<string, unknown>;
      vertragingSec: number;
    },
  ): Promise<string>;
  claimWachtendeTaken?(limiet?: number): Promise<UitgesteldeAutomatiseringTaak[]>;
  rondWachtrijTaakAf?(id: string, status: 'voltooid' | 'mislukt', foutmelding?: string): Promise<void>;
}

const bereidTriggerConfig = (
  triggerSoort: TriggerSoort,
  ruwConfig?: Record<string, unknown>,
  bestaandConfig?: Record<string, unknown>,
): Record<string, unknown> => {
  const basis = { ...(bestaandConfig || {}), ...(ruwConfig || {}) };
  if (triggerSoort === 'inkomende_webhook') {
    const bestaandGeheim = typeof basis.geheim === 'string' && basis.geheim.trim() ? basis.geheim.trim() : '';
    if (!bestaandGeheim) {
      basis.geheim = `sbwh_${randomBytes(20).toString('hex')}`;
    }
  }
  return basis;
};

const bereidKnopenVoorOpslag = (
  knopen: readonly AutomatiseringKnoop[],
  bestaandeKnopen: readonly AutomatiseringKnoop[] = [],
): AutomatiseringKnoop[] => {
  const oudOpId = new Map(bestaandeKnopen.map((k) => [k.id, k]));
  return kloon([...knopen]).map((k) => {
    if (k.soort !== 'actie' || k.actieSoort !== 'uitgaande_webhook') return k;
    const cfg = { ...(k.config || {}) };
    const oudCfg = (oudOpId.get(k.id)?.config || {}) as Record<string, unknown>;
    const ruwGeheim = typeof cfg.geheim === 'string' ? cfg.geheim.trim() : '';
    const vorigGeheim = typeof oudCfg.geheim === 'string' ? oudCfg.geheim.trim() : '';
    cfg.geheim = ruwGeheim || vorigGeheim || `sbout_${randomBytes(24).toString('hex')}`;
    return { ...k, config: cfg };
  });
};

export interface AutomatiseringOpslagOpties {
  isSiteGepubliceerd?: (siteId: string) => Promise<boolean> | boolean;
}

/** Сховище автоматизацій у пам’яті з ізоляцією за `(userId, ruimte)` для швидких модульних тестів. */
export function geheugenSiteBouwerAutomatiseringOpslag(opties: AutomatiseringOpslagOpties = {}): SiteBouwerAutomatiseringOpslag {
  type OpgeslagenAut = { eigenaar: string; userId: string; ruimte: string; data: SiteAutomatisering };
  type OpgeslagenRun = { eigenaar: string; userId: string; ruimte: string; data: SiteAutomatiseringRun };

  const automatiseringen = new Map<string, OpgeslagenAut>();
  const runs = new Map<string, OpgeslagenRun>();
  const wachtrij = new Map<string, UitgesteldeAutomatiseringTaak & { uitvoerenOpMs: number }>();
  const sleutel = (l: Lade) => `${l.userId}::${l.ruimte}`;

  return {
    async lijstAutomatiseringen(lade, siteId) {
      const k = sleutel(lade);
      return [...automatiseringen.values()]
        .filter((r) => r.eigenaar === k && r.data.siteId === siteId)
        .sort((a, b) => (b.data.bijgewerktOp || '').localeCompare(a.data.bijgewerktOp || ''))
        .map((r) => kloon(r.data));
    },

    async haalAutomatisering(lade, siteId, automatiseringId) {
      const r = automatiseringen.get(automatiseringId);
      if (!r || r.eigenaar !== sleutel(lade) || r.data.siteId !== siteId) return null;
      return kloon(r.data);
    },

    async lijstActieveVoorTrigger(lade, siteId, triggerSoort) {
      const k = sleutel(lade);
      return [...automatiseringen.values()]
        .filter((r) => r.eigenaar === k && r.data.siteId === siteId && r.data.actief && r.data.triggerSoort === triggerSoort)
        .map((r) => kloon(r.data));
    },

    async slaAutomatiseringOp(lade, invoer) {
      const naam = knipVeilig(invoer.naam, 140).trim();
      if (!naam) throw new SiteBouwerFout('AUTOMATISERING_NAAM_ONTBREEKT', 400);
      if (!invoer.siteId || !String(invoer.siteId).trim()) {
        throw new SiteBouwerFout('SITE_NIET_GEVONDEN', 404);
      }
      if (!isGeldigeTriggerSoort(invoer.triggerSoort)) {
        throw new SiteBouwerFout('TRIGGER_ONGELDIG', 400);
      }
      const dagCheck = valideerAutomatiseringDag(invoer.knopen, invoer.randen);
      if (!dagCheck.ok) {
        throw new SiteBouwerFout('AUTOMATISERING_DAG_ONGELDIG', 400, dagCheck.fouten);
      }
      const ssrfCheck = controleerWebhookKnopenSsrf(invoer.knopen);
      if (!ssrfCheck.ok) {
        throw new SiteBouwerFout(ssrfCheck.code, 400, ssrfCheck);
      }

      const k = sleutel(lade);
      const nu = new Date().toISOString();

      if (invoer.id) {
        const bestaand = automatiseringen.get(invoer.id);
        if (!bestaand || bestaand.eigenaar !== k || bestaand.data.siteId !== invoer.siteId) {
          throw new SiteBouwerFout('AUTOMATISERING_NIET_GEVONDEN', 404);
        }
        if (typeof invoer.verwachteVersie === 'number' && bestaand.data.versie !== invoer.verwachteVersie) {
          throw new SiteBouwerFout('SITEBOUWER_VEROUDERD', 409, bestaand.data);
        }
        const schoneKnopen = bereidKnopenVoorOpslag(invoer.knopen, bestaand.data.knopen);
        const bijgewerkt: SiteAutomatisering = {
          ...bestaand.data,
          naam,
          actief: invoer.actief !== undefined ? Boolean(invoer.actief) : bestaand.data.actief,
          triggerSoort: invoer.triggerSoort,
          triggerConfig: bereidTriggerConfig(invoer.triggerSoort, invoer.triggerConfig, bestaand.data.triggerConfig),
          knopen: schoneKnopen,
          randen: kloon(invoer.randen),
          versie: bestaand.data.versie + 1,
          bijgewerktOp: nu,
        };
        automatiseringen.set(bijgewerkt.id, { eigenaar: k, userId: lade.userId, ruimte: lade.ruimte, data: bijgewerkt });
        return kloon(bijgewerkt);
      }

      const id = randomUUID();
      const nieuw: SiteAutomatisering = {
        id,
        siteId: invoer.siteId,
        naam,
        actief: invoer.actief !== false,
        triggerSoort: invoer.triggerSoort,
        triggerConfig: bereidTriggerConfig(invoer.triggerSoort, invoer.triggerConfig),
        knopen: bereidKnopenVoorOpslag(invoer.knopen),
        randen: kloon(invoer.randen),
        versie: 1,
        uitvoeringenTeller: 0,
        aangemaaktOp: nu,
        bijgewerktOp: nu,
      };
      automatiseringen.set(id, { eigenaar: k, userId: lade.userId, ruimte: lade.ruimte, data: nieuw });
      return kloon(nieuw);
    },

    async verwijderAutomatisering(lade, siteId, automatiseringId) {
      const r = automatiseringen.get(automatiseringId);
      if (!r || r.eigenaar !== sleutel(lade) || r.data.siteId !== siteId) return false;
      automatiseringen.delete(automatiseringId);
      return true;
    },

    async lijstRuns(lade, siteId, automatiseringId, limiet = 50) {
      const k = sleutel(lade);
      return [...runs.values()]
        .filter((r) =>
          r.eigenaar === k
          && r.data.siteId === siteId
          && (!automatiseringId || r.data.automatiseringId === automatiseringId))
        .sort((a, b) => b.data.gestartOp.localeCompare(a.data.gestartOp))
        .slice(0, Math.max(1, Math.min(200, limiet)))
        .map((r) => kloon(r.data));
    },

    async registreerRun(lade, runInvoer) {
      const id = runInvoer.id || randomUUID();
      const record: SiteAutomatiseringRun = {
        ...kloon(runInvoer),
        id,
      };
      runs.set(id, { eigenaar: sleutel(lade), userId: lade.userId, ruimte: lade.ruimte, data: record });
      return kloon(record);
    },

    async verhoogUitvoeringenTeller(lade, siteId, automatiseringId) {
      const r = automatiseringen.get(automatiseringId);
      if (r && r.eigenaar === sleutel(lade) && r.data.siteId === siteId) {
        r.data.uitvoeringenTeller += 1;
        r.data.bijgewerktOp = new Date().toISOString();
      }
    },

    async vindPubliekeAutomatisering(siteId, automatiseringId) {
      const r = automatiseringen.get(automatiseringId);
      if (!r || r.data.siteId !== siteId || !r.data.actief) return null;
      if (opties.isSiteGepubliceerd) {
        const ok = await opties.isSiteGepubliceerd(siteId);
        if (!ok) return null;
      }
      return {
        eigenaar: { userId: r.userId, ruimte: normRuimte(r.ruimte) },
        automatisering: kloon(r.data),
      };
    },

    async planVertraging(lade, invoer) {
      const id = randomUUID();
      const vertragingSec = Math.max(1, Math.min(86_400, Math.round(invoer.vertragingSec || 0)));
      const uitvoerenOpMs = Date.now() + vertragingSec * 1000;
      wachtrij.set(id, {
        id,
        lade: { userId: lade.userId, ruimte: normRuimte(lade.ruimte) },
        siteId: invoer.siteId,
        automatiseringId: invoer.automatiseringId,
        knoopId: invoer.knoopId,
        actieSoort: invoer.actieSoort,
        config: kloon(invoer.config),
        payload: kloon(invoer.payload),
        uitvoerenOp: new Date(uitvoerenOpMs).toISOString(),
        uitvoerenOpMs,
        status: 'wachtend',
        pogingen: 0,
        foutmelding: '',
      });
      return id;
    },

    async claimWachtendeTaken(limiet = 20) {
      const nu = Date.now();
      const max = Math.max(1, Math.min(100, Math.round(limiet)));
      const geclaimd: UitgesteldeAutomatiseringTaak[] = [];
      const gesorteerd = [...wachtrij.values()]
        .filter((t) => t.status === 'wachtend' && t.uitvoerenOpMs <= nu)
        .sort((a, b) => a.uitvoerenOpMs - b.uitvoerenOpMs)
        .slice(0, max);
      for (const taak of gesorteerd) {
        taak.status = 'bezig';
        taak.pogingen += 1;
        const { uitvoerenOpMs: _ms, ...pub } = taak;
        geclaimd.push(kloon(pub));
      }
      return geclaimd;
    },

    async rondWachtrijTaakAf(id, status, foutmelding = '') {
      const t = wachtrij.get(id);
      if (!t) return;
      t.status = status;
      t.foutmelding = knipVeilig(foutmelding, 1000);
    },
  };
}

const mapAutomatiseringRij = (r: Record<string, unknown>): SiteAutomatisering => ({
  id: String(r.id),
  siteId: String(r.site_id),
  naam: String(r.naam ?? ''),
  actief: r.actief !== false,
  triggerSoort: (isGeldigeTriggerSoort(r.trigger_soort) ? r.trigger_soort : 'formulier_inzending') as TriggerSoort,
  triggerConfig: (r.trigger_config_json && typeof r.trigger_config_json === 'object' ? r.trigger_config_json : {}) as Record<string, unknown>,
  knopen: (Array.isArray(r.knopen_json) ? r.knopen_json : []) as AutomatiseringKnoop[],
  randen: (Array.isArray(r.randen_json) ? r.randen_json : []) as AutomatiseringRand[],
  versie: Number(r.versie ?? 1),
  uitvoeringenTeller: Number(r.uitvoeringen_teller ?? 0),
  aangemaaktOp: r.aangemaakt_op ? new Date(String(r.aangemaakt_op)).toISOString() : undefined,
  bijgewerktOp: r.bijgewerkt_op ? new Date(String(r.bijgewerkt_op)).toISOString() : undefined,
});

const mapRunRij = (r: Record<string, unknown>): SiteAutomatiseringRun => ({
  id: String(r.id),
  siteId: String(r.site_id),
  automatiseringId: String(r.automatisering_id),
  status: (['bezig', 'geslaagd', 'mislukt', 'overgeslagen'].includes(String(r.status)) ? String(r.status) : 'geslaagd') as AutomatiseringRunStatus,
  bronGebeurtenis: String(r.bron_gebeurtenis ?? ''),
  stappenLog: (Array.isArray(r.stappen_log_json) ? r.stappen_log_json : []) as AutomatiseringRunStap[],
  foutTekst: String(r.fout_tekst ?? ''),
  gestartOp: r.gestart_op ? new Date(String(r.gestart_op)).toISOString() : new Date().toISOString(),
  voltooidOp: r.voltooid_op ? new Date(String(r.voltooid_op)).toISOString() : undefined,
});

function pgAutomatiseringFout(err: unknown): never {
  const code = (err as { code?: string })?.code;
  if (code === '23503') throw new SiteBouwerFout('SITE_NIET_GEVONDEN', 404);
  if (code === '22P02') throw new SiteBouwerFout('ONGELDIG_ID', 400);
  if (code === '23505') throw new SiteBouwerFout('AUTOMATISERING_BESTAAT', 409);
  throw err;
}

/** Фабрика PostgreSQL-сховища автоматизацій (FORCE RLS за `(user_id, ruimte)` через `alsGebruiker`). */
export function maakPgSiteBouwerAutomatiseringOpslag(opties: {
  metLadeFn?: <T>(lade: Lade, fn: (q: Q) => Promise<T>) => Promise<T>;
  sysQueryFn?: (sql: string, params?: unknown[]) => Promise<{ rows: any[]; rowCount: number | null }>; // eslint-disable-line @typescript-eslint/no-explicit-any
} = {}): SiteBouwerAutomatiseringOpslag {
  const metLade = opties.metLadeFn ?? (async <T>(lade: Lade, fn: (q: Q) => Promise<T>): Promise<T> => {
    const ruimte = normRuimte(lade.ruimte);
    return alsGebruiker(lade.userId, async (q) => {
      await q("SELECT set_config('app.ruimte', $1, true)", [ruimte]);
      return fn(q);
    });
  });

  const sysQ = opties.sysQueryFn ?? ((sql: string, params: unknown[] = []) => getPool('systeem').query(sql, params));

  return {
    async lijstAutomatiseringen(lade, siteId) {
      if (!isUuid(siteId)) return [];
      const ruimte = normRuimte(lade.ruimte);
      return metLade({ userId: lade.userId, ruimte }, async (q) => {
        const { rows } = await q(
          `SELECT * FROM app.sitebouwer_automatiseringen
           WHERE site_id = $1 AND user_id = $2 AND ruimte = $3
           ORDER BY bijgewerkt_op DESC`,
          [siteId, lade.userId, ruimte],
        );
        return rows.map(mapAutomatiseringRij);
      });
    },

    async haalAutomatisering(lade, siteId, automatiseringId) {
      if (!isUuid(siteId) || !isUuid(automatiseringId)) return null;
      const ruimte = normRuimte(lade.ruimte);
      return metLade({ userId: lade.userId, ruimte }, async (q) => {
        const row = (await q(
          `SELECT * FROM app.sitebouwer_automatiseringen
           WHERE id = $1 AND site_id = $2 AND user_id = $3 AND ruimte = $4`,
          [automatiseringId, siteId, lade.userId, ruimte],
        )).rows[0];
        return row ? mapAutomatiseringRij(row) : null;
      });
    },

    async lijstActieveVoorTrigger(lade, siteId, triggerSoort) {
      if (!isUuid(siteId)) return [];
      const ruimte = normRuimte(lade.ruimte);
      return metLade({ userId: lade.userId, ruimte }, async (q) => {
        const { rows } = await q(
          `SELECT * FROM app.sitebouwer_automatiseringen
           WHERE site_id = $1 AND user_id = $2 AND ruimte = $3 AND actief = true AND trigger_soort = $4
           ORDER BY aangemaakt_op ASC`,
          [siteId, lade.userId, ruimte, triggerSoort],
        );
        return rows.map(mapAutomatiseringRij);
      });
    },

    async slaAutomatiseringOp(lade, invoer) {
      if (!isUuid(invoer.siteId)) throw new SiteBouwerFout('SITE_NIET_GEVONDEN', 404);
      const naam = knipVeilig(invoer.naam, 140).trim();
      if (!naam) throw new SiteBouwerFout('AUTOMATISERING_NAAM_ONTBREEKT', 400);
      if (!isGeldigeTriggerSoort(invoer.triggerSoort)) throw new SiteBouwerFout('TRIGGER_ONGELDIG', 400);

      const dagCheck = valideerAutomatiseringDag(invoer.knopen, invoer.randen);
      if (!dagCheck.ok) throw new SiteBouwerFout('AUTOMATISERING_DAG_ONGELDIG', 400, dagCheck.fouten);

      const ssrfCheck = controleerWebhookKnopenSsrf(invoer.knopen);
      if (!ssrfCheck.ok) throw new SiteBouwerFout(ssrfCheck.code, 400, ssrfCheck);

      const ruimte = normRuimte(lade.ruimte);
      try {
        return await metLade({ userId: lade.userId, ruimte }, async (q) => {
          if (invoer.id) {
            if (!isUuid(invoer.id)) throw new SiteBouwerFout('AUTOMATISERING_NIET_GEVONDEN', 404);
            const cur = (await q(
              `SELECT * FROM app.sitebouwer_automatiseringen
               WHERE id = $1 AND site_id = $2 AND user_id = $3 AND ruimte = $4
               FOR UPDATE`,
              [invoer.id, invoer.siteId, lade.userId, ruimte],
            )).rows[0];
            if (!cur) throw new SiteBouwerFout('AUTOMATISERING_NIET_GEVONDEN', 404);
            if (typeof invoer.verwachteVersie === 'number' && Number(cur.versie) !== invoer.verwachteVersie) {
              throw new SiteBouwerFout('SITEBOUWER_VEROUDERD', 409, mapAutomatiseringRij(cur));
            }
            const bestaandCfg = (cur.trigger_config_json && typeof cur.trigger_config_json === 'object'
              ? cur.trigger_config_json
              : {}) as Record<string, unknown>;
            const bestaandeKnopen = (Array.isArray(cur.knopen_json) ? cur.knopen_json : []) as AutomatiseringKnoop[];
            const nextCfg = bereidTriggerConfig(invoer.triggerSoort, invoer.triggerConfig, bestaandCfg);
            const nextKnopen = bereidKnopenVoorOpslag(invoer.knopen, bestaandeKnopen);
            const nextActief = invoer.actief !== undefined ? Boolean(invoer.actief) : cur.actief !== false;

            const upd = (await q(
              `UPDATE app.sitebouwer_automatiseringen
               SET naam = $5, actief = $6, trigger_soort = $7, trigger_config_json = $8::jsonb,
                   knopen_json = $9::jsonb, randen_json = $10::jsonb, versie = versie + 1, bijgewerkt_op = now()
               WHERE id = $1 AND site_id = $2 AND user_id = $3 AND ruimte = $4
               RETURNING *`,
              [
                invoer.id,
                invoer.siteId,
                lade.userId,
                ruimte,
                naam,
                nextActief,
                invoer.triggerSoort,
                jsonbTekst(nextCfg),
                jsonbTekst(nextKnopen),
                jsonbTekst(invoer.randen),
              ],
            )).rows[0];
            return mapAutomatiseringRij(upd);
          }

          const cfg = bereidTriggerConfig(invoer.triggerSoort, invoer.triggerConfig);
          const initKnopen = bereidKnopenVoorOpslag(invoer.knopen);
          const row = (await q(
            `INSERT INTO app.sitebouwer_automatiseringen
              (user_id, ruimte, site_id, naam, actief, trigger_soort, trigger_config_json, knopen_json, randen_json)
             VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9::jsonb)
             RETURNING *`,
            [
              lade.userId,
              ruimte,
              invoer.siteId,
              naam,
              invoer.actief !== false,
              invoer.triggerSoort,
              jsonbTekst(cfg),
              jsonbTekst(initKnopen),
              jsonbTekst(invoer.randen),
            ],
          )).rows[0];
          return mapAutomatiseringRij(row);
        });
      } catch (err) {
        if (err instanceof SiteBouwerFout) throw err;
        pgAutomatiseringFout(err);
      }
    },

    async verwijderAutomatisering(lade, siteId, automatiseringId) {
      if (!isUuid(siteId) || !isUuid(automatiseringId)) return false;
      const ruimte = normRuimte(lade.ruimte);
      return metLade({ userId: lade.userId, ruimte }, async (q) => {
        const res = await q(
          `DELETE FROM app.sitebouwer_automatiseringen
           WHERE id = $1 AND site_id = $2 AND user_id = $3 AND ruimte = $4`,
          [automatiseringId, siteId, lade.userId, ruimte],
        );
        return (res.rowCount ?? 0) > 0;
      });
    },

    async lijstRuns(lade, siteId, automatiseringId, limiet = 50) {
      if (!isUuid(siteId)) return [];
      const ruimte = normRuimte(lade.ruimte);
      const safeLimiet = Math.max(1, Math.min(200, Math.round(limiet || 50)));
      return metLade({ userId: lade.userId, ruimte }, async (q) => {
        const params: unknown[] = [siteId, lade.userId, ruimte];
        let extra = '';
        if (automatiseringId && isUuid(automatiseringId)) {
          params.push(automatiseringId);
          extra = ` AND automatisering_id = $${params.length}`;
        }
        params.push(safeLimiet);
        const { rows } = await q(
          `SELECT * FROM app.sitebouwer_automatisering_runs
           WHERE site_id = $1 AND user_id = $2 AND ruimte = $3${extra}
           ORDER BY gestart_op DESC
           LIMIT $${params.length}`,
          params,
        );
        return rows.map(mapRunRij);
      });
    },

    async registreerRun(lade, runInvoer) {
      if (!isUuid(runInvoer.siteId) || !isUuid(runInvoer.automatiseringId)) {
        throw new SiteBouwerFout('ONGELDIG_ID', 400);
      }
      const ruimte = normRuimte(lade.ruimte);
      return metLade({ userId: lade.userId, ruimte }, async (q) => {
        const row = (await q(
          `INSERT INTO app.sitebouwer_automatisering_runs
            (user_id, ruimte, site_id, automatisering_id, status, bron_gebeurtenis, stappen_log_json, fout_tekst, gestart_op, voltooid_op)
           VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9::timestamptz, $10::timestamptz)
           RETURNING *`,
          [
            lade.userId,
            ruimte,
            runInvoer.siteId,
            runInvoer.automatiseringId,
            runInvoer.status,
            knipVeilig(runInvoer.bronGebeurtenis, 160),
            jsonbTekst(runInvoer.stappenLog),
            knipVeilig(runInvoer.foutTekst, 1000),
            runInvoer.gestartOp,
            runInvoer.voltooidOp ?? new Date().toISOString(),
          ],
        )).rows[0];
        return mapRunRij(row);
      });
    },

    async verhoogUitvoeringenTeller(lade, siteId, automatiseringId) {
      if (!isUuid(siteId) || !isUuid(automatiseringId)) return;
      const ruimte = normRuimte(lade.ruimte);
      await metLade({ userId: lade.userId, ruimte }, async (q) => {
        await q(
          `UPDATE app.sitebouwer_automatiseringen
           SET uitvoeringen_teller = uitvoeringen_teller + 1, bijgewerkt_op = now()
           WHERE id = $1 AND site_id = $2 AND user_id = $3 AND ruimte = $4`,
          [automatiseringId, siteId, lade.userId, ruimte],
        );
      });
    },

    async vindPubliekeAutomatisering(siteId, automatiseringId) {
      if (!isUuid(siteId) || !isUuid(automatiseringId)) return null;
      const row = (await sysQ(
        `SELECT a.* FROM app.sitebouwer_automatiseringen a
         JOIN app.sitebouwer_sites s ON s.id = a.site_id
         WHERE a.id = $1 AND a.site_id = $2 AND a.actief = true AND s.status = 'gepubliceerd'
         LIMIT 1`,
        [automatiseringId, siteId],
      )).rows[0];
      if (!row) return null;
      return {
        eigenaar: { userId: String(row.user_id), ruimte: normRuimte(String(row.ruimte)) },
        automatisering: mapAutomatiseringRij(row),
      };
    },

    async planVertraging(lade, invoer) {
      if (!isUuid(invoer.siteId) || !isUuid(invoer.automatiseringId)) {
        throw new SiteBouwerFout('ONGELDIG_ID', 400);
      }
      const ruimte = normRuimte(lade.ruimte);
      const sec = Math.max(1, Math.min(86_400, Math.round(invoer.vertragingSec || 0)));
      return metLade({ userId: lade.userId, ruimte }, async (q) => {
        const row = (await q(
          `INSERT INTO app.sitebouwer_automatisering_wachtrij
             (user_id, ruimte, site_id, automatisering_id, knoop_id, actie_soort, config_json, payload_json, uitvoeren_op, status)
           VALUES ($1, $2, $3::uuid, $4::uuid, $5, $6, $7::jsonb, $8::jsonb, now() + make_interval(secs => $9), 'wachtend')
           RETURNING id`,
          [
            lade.userId,
            ruimte,
            invoer.siteId,
            invoer.automatiseringId,
            knipVeilig(invoer.knoopId, 120),
            knipVeilig(invoer.actieSoort, 80),
            jsonbTekst(invoer.config),
            jsonbTekst(invoer.payload),
            sec,
          ],
        )).rows[0];
        return String(row.id);
      });
    },

    async claimWachtendeTaken(limiet = 20) {
      const safeLim = Math.max(1, Math.min(100, Math.round(limiet)));
      const { rows } = await sysQ(
        `UPDATE app.sitebouwer_automatisering_wachtrij
         SET status = 'bezig',
             pogingen = pogingen + 1
         WHERE id IN (
           SELECT id
           FROM app.sitebouwer_automatisering_wachtrij
           WHERE status = 'wachtend' AND uitvoeren_op <= now()
           ORDER BY uitvoeren_op ASC
           LIMIT $1
           FOR UPDATE SKIP LOCKED
         )
         RETURNING *`,
        [safeLim],
      );
      return rows.map((r: Record<string, unknown>): UitgesteldeAutomatiseringTaak => ({
        id: String(r.id),
        lade: { userId: String(r.user_id), ruimte: normRuimte(String(r.ruimte)) },
        siteId: String(r.site_id),
        automatiseringId: String(r.automatisering_id),
        knoopId: String(r.knoop_id || ''),
        actieSoort: String(r.actie_soort || 'vertraging_hervat'),
        config: (r.config_json && typeof r.config_json === 'object' ? r.config_json : {}) as Record<string, unknown>,
        payload: (r.payload_json && typeof r.payload_json === 'object' ? r.payload_json : {}) as Record<string, unknown>,
        uitvoerenOp: r.uitvoeren_op ? new Date(String(r.uitvoeren_op)).toISOString() : new Date().toISOString(),
        status: 'bezig',
        pogingen: Number(r.pogingen || 1),
        foutmelding: String(r.foutmelding || ''),
      }));
    },

    async rondWachtrijTaakAf(id, status, foutmelding = '') {
      if (!isUuid(id)) return;
      await sysQ(
        `UPDATE app.sitebouwer_automatisering_wachtrij
         SET status = $2,
             foutmelding = $3,
             afgerond_op = now()
         WHERE id = $1::uuid`,
        [id, status, knipVeilig(foutmelding, 1000)],
      );
    },
  };
}

export const pgSiteBouwerAutomatiseringOpslag = maakPgSiteBouwerAutomatiseringOpslag();

// ---------------------------------------------------------------------------
// Виконавець графа DAG з мостами до служб Mijn Ruimte
// ---------------------------------------------------------------------------

export interface SiteBouwerAutomatiseringUitvoerDeps {
  opslag?: SiteBouwerAutomatiseringOpslag;
  slaapFn?: (ms: number) => Promise<void>;
  webhookOpties?: VeiligeWebhookUrlOpties;
  webhookFetchFn?: (
    url: string,
    init: { method: string; headers: Record<string, string>; body: string },
  ) => Promise<{ ok: boolean; status: number }>;
  crmContactOpslaanFn?: (invoer: {
    lade: Lade;
    siteId: string;
    naam: string;
    email: string;
    telefoon: string;
    notitie: string;
    payload: Record<string, unknown>;
    testModus: boolean;
  }) => Promise<Record<string, unknown>>;
  mailVersturenFn?: (invoer: {
    lade: Lade;
    siteId: string;
    aan: string;
    onderwerp: string;
    tekst: string;
    payload: Record<string, unknown>;
    testModus: boolean;
  }) => Promise<Record<string, unknown>>;
  agendaBoekingFn?: (invoer: {
    lade: Lade;
    siteId: string;
    titel: string;
    duurMin: number;
    deelnemerEmail: string;
    payload: Record<string, unknown>;
    testModus: boolean;
  }) => Promise<Record<string, unknown>>;
  taakAanmakenFn?: (invoer: {
    lade: Lade;
    siteId: string;
    titel: string;
    beschrijving: string;
    prioriteit: string;
    payload: Record<string, unknown>;
    testModus: boolean;
  }) => Promise<Record<string, unknown>>;
  meldingSturenFn?: (invoer: {
    lade: Lade;
    siteId: string;
    titel: string;
    bericht: string;
    payload: Record<string, unknown>;
    testModus: boolean;
  }) => Promise<Record<string, unknown>>;
  werkbladBlokBijwerkenFn?: (invoer: {
    lade: Lade;
    siteId: string;
    blokId: string;
    titel: string;
    bericht: string;
    payload: Record<string, unknown>;
    testModus: boolean;
  }) => Promise<Record<string, unknown>>;
  cmsItemBijwerkenFn?: (invoer: {
    lade: Lade;
    siteId: string;
    collectieSleutel: string;
    status: string;
    waarden: Record<string, unknown>;
    payload: Record<string, unknown>;
    testModus: boolean;
  }) => Promise<Record<string, unknown>>;
}

async function standaardCrmActie(invoer: {
  lade: Lade;
  naam: string;
  email: string;
  telefoon: string;
  notitie: string;
  testModus: boolean;
}): Promise<Record<string, unknown>> {
  if (invoer.testModus) {
    return { gesimuleerd: true, naam: invoer.naam, email: invoer.email };
  }
  const uit = await schrijfKlantopdracht(
    { userId: invoer.lade.userId, ruimte: normRuimte(invoer.lade.ruimte) },
    'klant',
    {
      naam: invoer.naam || invoer.email || 'Контакт сайту',
      email: invoer.email,
      telefoon: invoer.telefoon,
      notitie: invoer.notitie,
    },
  );
  return { klantId: uit.id };
}

async function standaardMeldingActie(invoer: {
  lade: Lade;
  siteId: string;
  titel: string;
  bericht: string;
  testModus: boolean;
}): Promise<Record<string, unknown>> {
  if (invoer.testModus) {
    return { gesimuleerd: true, titel: invoer.titel };
  }
  const hubUrl = `https://${SERVICE_HOSTS.hub}/sites`;
  const ev = await slaGebeurtenisOp(invoer.lade, {
    kanaal: 'app',
    subdomein: 'hub',
    bron: 'sitebouwer.automatisering',
    soort: 'sitebouwer.automatisering',
    ernst: 'info',
    titel: invoer.titel || 'Подія автоматизації SiteBouwer',
    bericht: invoer.bericht || invoer.titel || 'Потік автоматизації успішно спрацював.',
    link: hubUrl,
    meta: { siteId: invoer.siteId },
  }).catch(() => null);
  await meld(invoer.lade.userId, 'sitebouwer.automatisering', invoer.titel, invoer.bericht, hubUrl).catch(() => undefined);
  return { meldingEventId: ev?.id ?? null };
}

async function standaardWerkbladActie(invoer: {
  lade: Lade;
  blokId: string;
  titel: string;
  bericht: string;
  testModus: boolean;
}): Promise<Record<string, unknown>> {
  if (invoer.testModus) {
    return { gesimuleerd: true, blokId: invoer.blokId, titel: invoer.titel };
  }
  const res = await werkWerkbladBlokViaAutomatiseringBij({
    lade: invoer.lade,
    blokId: invoer.blokId,
    titel: invoer.titel,
    bericht: invoer.bericht,
  });
  if (!res.ok) {
    throw new Error(`${res.code}:${res.fouten.join(',')}`);
  }
  return { blokId: res.blok.wortel.id, ruimte: res.ruimte, testModus: invoer.testModus };
}

async function voerKnoopActieUit(
  knoop: AutomatiseringKnoop,
  invoer: { lade: Lade; siteId: string; gebeurtenis: string; runId: string; payload: Record<string, unknown>; testModus: boolean; stuurTestWebhook?: boolean },
  deps: SiteBouwerAutomatiseringUitvoerDeps,
): Promise<Record<string, unknown>> {
  const actie = knoop.actieSoort as AutomatiseringActieSoort;
  const cfg = knoop.config || {};
  const ctx = { ...invoer.payload, payload: invoer.payload, gebeurtenis: invoer.gebeurtenis };
  const tpl = (sleutel: string, fallback = '') =>
    interpoleerSjabloonTekst(typeof cfg[sleutel] === 'string' ? (cfg[sleutel] as string) : fallback, ctx);

  switch (actie) {
    case 'crm_contact_opslaan': {
      const naam = tpl('naam', String(leesVeldPad(ctx, 'contact.naam') ?? leesVeldPad(ctx, 'naam') ?? ''));
      const email = tpl('email', String(leesVeldPad(ctx, 'contact.email') ?? leesVeldPad(ctx, 'email') ?? ''));
      const telefoon = tpl('telefoon', String(leesVeldPad(ctx, 'contact.telefoon') ?? leesVeldPad(ctx, 'telefoon') ?? ''));
      const notitie = tpl('notitie');
      const fn = deps.crmContactOpslaanFn ?? standaardCrmActie;
      return fn({ lade: invoer.lade, siteId: invoer.siteId, naam, email, telefoon, notitie, payload: invoer.payload, testModus: invoer.testModus });
    }
    case 'mail_versturen': {
      const aan = tpl('aan', String(leesVeldPad(ctx, 'contact.email') ?? leesVeldPad(ctx, 'email') ?? ''));
      const onderwerp = tpl('onderwerp', 'Повідомлення з сайту');
      const tekst = tpl('tekst', '');
      if (deps.mailVersturenFn) {
        return deps.mailVersturenFn({ lade: invoer.lade, siteId: invoer.siteId, aan, onderwerp, tekst, payload: invoer.payload, testModus: invoer.testModus });
      }
      if (invoer.testModus) {
        return { gesimuleerd: true, aan, onderwerp };
      }
      throw new Error('MAIL_TRANSPORT_NIET_GECONFIGUREERD');
    }
    case 'agenda_boeking': {
      const titel = tpl('titel', 'Зустріч із сайту');
      const duurMin = Math.max(5, Math.min(480, Number(cfg.duurMin || 30) || 30));
      const deelnemerEmail = tpl('deelnemerEmail', String(leesVeldPad(ctx, 'contact.email') ?? leesVeldPad(ctx, 'klantEmail') ?? ''));
      if (deps.agendaBoekingFn) {
        return deps.agendaBoekingFn({ lade: invoer.lade, siteId: invoer.siteId, titel, duurMin, deelnemerEmail, payload: invoer.payload, testModus: invoer.testModus });
      }
      if (invoer.testModus) {
        return { gesimuleerd: true, titel, duurMin, deelnemerEmail };
      }
      return standaardMeldingActie({
        lade: invoer.lade,
        siteId: invoer.siteId,
        titel: `Календар: ${titel}`,
        bericht: `Тривалість: ${duurMin} хв · ${deelnemerEmail}`.trim(),
        testModus: false,
      });
    }
    case 'taak_aanmaken': {
      const titel = tpl('titel', 'Завдання із сайту');
      const beschrijving = tpl('beschrijving', '');
      const prioriteit = tpl('prioriteit', 'normaal');
      if (deps.taakAanmakenFn) {
        return deps.taakAanmakenFn({ lade: invoer.lade, siteId: invoer.siteId, titel, beschrijving, prioriteit, payload: invoer.payload, testModus: invoer.testModus });
      }
      if (invoer.testModus) {
        return { gesimuleerd: true, titel, prioriteit };
      }
      return standaardMeldingActie({
        lade: invoer.lade,
        siteId: invoer.siteId,
        titel: `Завдання: ${titel}`,
        bericht: beschrijving || `Пріоритет: ${prioriteit}`,
        testModus: false,
      });
    }
    case 'melding_sturen': {
      const titel = tpl('titel', 'Сповіщення SiteBouwer');
      const bericht = tpl('bericht', '');
      const fn = deps.meldingSturenFn ?? standaardMeldingActie;
      return fn({ lade: invoer.lade, siteId: invoer.siteId, titel, bericht, payload: invoer.payload, testModus: invoer.testModus });
    }
    case 'werkblad_blok_bijwerken': {
      const blokId = tpl('blokId', 'sb-auto-blok');
      const titel = tpl('titel', 'Оновлення сайту');
      const bericht = tpl('bericht', invoer.gebeurtenis);
      const fn = deps.werkbladBlokBijwerkenFn ?? standaardWerkbladActie;
      return fn({ lade: invoer.lade, siteId: invoer.siteId, blokId, titel, bericht, payload: invoer.payload, testModus: invoer.testModus });
    }
    case 'uitgaande_webhook': {
      const ruweUrl = tpl('url', typeof cfg.url === 'string' ? cfg.url : '');
      const urlCheck = controleerVeiligeWebhookUrl(ruweUrl, deps.webhookOpties);
      if (!urlCheck.ok) {
        throw new Error(`${urlCheck.code}:${urlCheck.reden}`);
      }
      const geheim = typeof cfg.geheim === 'string' && cfg.geheim.trim()
        ? cfg.geheim.trim()
        : `sbout_${randomBytes(24).toString('hex')}`;
      const bodyStr = JSON.stringify({
        runId: invoer.runId,
        siteId: invoer.siteId,
        gebeurtenis: invoer.gebeurtenis,
        tijdstip: new Date().toISOString(),
        payload: invoer.payload,
      });
      const ts = Math.floor(Date.now() / 1000);
      const handtekening = signeerAutomatiseringWebhook(geheim, ts, bodyStr);

      if (invoer.testModus && !invoer.stuurTestWebhook) {
        return { gesimuleerd: true, url: urlCheck.url, ondertekend: true };
      }
      const fetcher = deps.webhookFetchFn ?? (async (url, init) => {
        const res = await pinnedFetch(url, { method: init.method, headers: init.headers, body: init.body }, 10_000, 128 * 1024);
        return { ok: res.ok, status: res.status };
      });
      const resp = await fetcher(urlCheck.url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          [AUTOMATISERING_WEBHOOK_HEADER]: handtekening,
          'X-SiteBouwer-Event': invoer.gebeurtenis,
          'X-SiteBouwer-Run': invoer.runId,
        },
        body: bodyStr,
      });
      if (!resp.ok) {
        throw new Error(`WEBHOOK_HTTP_${resp.status}`);
      }
      return { url: urlCheck.url, status: resp.status };
    }
    case 'cms_item_bijwerken': {
      const collectieSleutel = tpl('collectieSleutel', 'algemeen');
      const status = tpl('status', 'gepubliceerd');
      const waarden = (cfg.waarden && typeof cfg.waarden === 'object' ? cfg.waarden : {}) as Record<string, unknown>;
      if (deps.cmsItemBijwerkenFn) {
        return deps.cmsItemBijwerkenFn({
          lade: invoer.lade,
          siteId: invoer.siteId,
          collectieSleutel,
          status,
          waarden,
          payload: invoer.payload,
          testModus: invoer.testModus,
        });
      }
      return { collectieSleutel, status, gesimuleerd: invoer.testModus };
    }
  }
}

/** Виконує DAG-потік автоматизації від тригера до дій із галуженням умов і журналюванням кожного кроку. */
export async function voerAutomatiseringUit(
  invoer: {
    lade: Lade;
    automatisering: SiteAutomatisering;
    gebeurtenis: string;
    payload: Record<string, unknown>;
    testModus?: boolean;
    stuurTestWebhook?: boolean;
    hervatVanafKnoopIds?: string[];
    bezochtVooraf?: string[];
  },
  deps: SiteBouwerAutomatiseringUitvoerDeps = {},
): Promise<SiteAutomatiseringRun> {
  const gestartOp = new Date().toISOString();
  const runId = randomUUID();
  const testModus = invoer.testModus === true;
  const bronGebeurtenis = testModus ? `test:${invoer.gebeurtenis}` : invoer.gebeurtenis;
  const aut = invoer.automatisering;
  const stappenLog: AutomatiseringRunStap[] = [];

  const bewaarEnRetourneer = async (
    status: AutomatiseringRunStatus,
    foutTekst: string,
  ): Promise<SiteAutomatiseringRun> => {
    const runConcept: Omit<SiteAutomatiseringRun, 'id'> & { id?: string } = {
      id: runId,
      siteId: aut.siteId,
      automatiseringId: aut.id,
      status,
      bronGebeurtenis,
      stappenLog,
      foutTekst,
      gestartOp,
      voltooidOp: new Date().toISOString(),
    };
    if (deps.opslag && isUuid(aut.id)) {
      const opgeslagen = await deps.opslag.registreerRun(invoer.lade, runConcept).catch(() => ({ ...runConcept, id: runId } as SiteAutomatiseringRun));
      if (!testModus && status === 'geslaagd') {
        await deps.opslag.verhoogUitvoeringenTeller(invoer.lade, aut.siteId, aut.id).catch(() => undefined);
      }
      return opgeslagen;
    }
    return { ...runConcept, id: runId } as SiteAutomatiseringRun;
  };

  if (!aut.actief && !testModus) {
    return bewaarEnRetourneer('overgeslagen', 'AUTOMATISERING_UITGESCHAKELD');
  }

  const dagCheck = valideerAutomatiseringDag(aut.knopen, aut.randen);
  if (!dagCheck.ok) {
    return bewaarEnRetourneer('mislukt', dagCheck.fouten.join('; '));
  }

  const knoopKaart = new Map<string, AutomatiseringKnoop>(aut.knopen.map((k) => [k.id, k]));
  const uitRanden = new Map<string, AutomatiseringRand[]>();
  for (let i = 0; i < aut.randen.length; i += 1) {
    const r = aut.randen[i];
    const lijst = uitRanden.get(r.vanKnoopId) ?? [];
    lijst.push(r);
    uitRanden.set(r.vanKnoopId, lijst);
  }

  const startKnopen = aut.knopen.filter((k) => k.soort === 'trigger');
  const wachtrij: string[] = Array.isArray(invoer.hervatVanafKnoopIds) && invoer.hervatVanafKnoopIds.length > 0
    ? [...invoer.hervatVanafKnoopIds]
    : startKnopen.map((k) => k.id);
  const bezocht = new Set<string>(Array.isArray(invoer.bezochtVooraf) ? invoer.bezochtVooraf : []);
  const ctx = { ...invoer.payload, payload: invoer.payload, gebeurtenis: invoer.gebeurtenis };
  let misluktAantal = 0;
  let uitgevoerdeActies = 0;
  let uitgesteldeTakken = 0;
  let eersteFout = '';

  while (wachtrij.length > 0) {
    const id = wachtrij.shift()!;
    if (bezocht.has(id)) continue;
    bezocht.add(id);

    const knoop = knoopKaart.get(id);
    if (!knoop) continue;
    const startMs = Date.now();
    const randenVan = uitRanden.get(id) ?? [];

    if (knoop.soort === 'trigger') {
      stappenLog.push({
        knoopId: knoop.id,
        soort: 'trigger',
        titel: knoop.titel || invoer.gebeurtenis,
        status: 'geslaagd',
        duurMs: Date.now() - startMs,
        uitkomst: { triggerSoort: knoop.triggerSoort ?? aut.triggerSoort },
      });
      for (let i = 0; i < randenVan.length; i += 1) {
        wachtrij.push(randenVan[i].naarKnoopId);
      }
      continue;
    }

    if (knoop.soort === 'voorwaarde') {
      const lijst = knoop.voorwaarden && knoop.voorwaarden.length > 0
        ? knoop.voorwaarden
        : knoop.voorwaarde
          ? [knoop.voorwaarde]
          : [];
      const uitkomst = lijst.length === 1
        ? evalueerVoorwaarde(lijst[0], ctx)
        : evalueerVoorwaardeGroep(lijst, knoop.combineerMet ?? 'all', ctx);
      stappenLog.push({
        knoopId: knoop.id,
        soort: 'voorwaarde',
        titel: knoop.titel || 'Умова',
        status: 'geslaagd',
        duurMs: Date.now() - startMs,
        uitkomst: { voldaan: uitkomst },
      });
      for (let i = 0; i < randenVan.length; i += 1) {
        const rand = randenVan[i];
        const tak = rand.tak ?? 'altijd';
        if (tak === 'ja' && uitkomst) wachtrij.push(rand.naarKnoopId);
        else if (tak === 'nee' && !uitkomst) wachtrij.push(rand.naarKnoopId);
        else if (tak === 'altijd' && uitkomst) wachtrij.push(rand.naarKnoopId);
      }
      continue;
    }

    if (knoop.soort === 'vertraging') {
      const sec = Math.max(0, Math.min(86_400, Number(knoop.vertragingSec ?? 0) || 0));
      const directUitvoeren = testModus || Boolean(deps.slaapFn) || sec <= 0;
      if (directUitvoeren) {
        const wachtMs = sec > 0 ? Math.min(sec * 10, 20) : 0;
        if (wachtMs > 0 && deps.slaapFn) {
          await deps.slaapFn(wachtMs);
        } else if (wachtMs > 0) {
          await new Promise<void>((resolve) => setTimeout(resolve, wachtMs));
        }
        stappenLog.push({
          knoopId: knoop.id,
          soort: 'vertraging',
          titel: knoop.titel || 'Затримка',
          status: 'geslaagd',
          duurMs: Date.now() - startMs,
          uitkomst: { vertragingSec: sec },
        });
        for (let i = 0; i < randenVan.length; i += 1) {
          wachtrij.push(randenVan[i].naarKnoopId);
        }
      } else {
        const volgendeKnopen = randenVan.map((r) => r.naarKnoopId);
        let wachtrijId = '';
        if (volgendeKnopen.length > 0) {
          const queueOpslag = deps.opslag ?? pgSiteBouwerAutomatiseringOpslag;
          if (queueOpslag.planVertraging) {
            wachtrijId = await queueOpslag.planVertraging(invoer.lade, {
              siteId: aut.siteId,
              automatiseringId: aut.id,
              knoopId: knoop.id,
              actieSoort: 'vertraging_hervat',
              config: {
                vanafKnoopIds: volgendeKnopen,
                gebeurtenis: invoer.gebeurtenis,
                bezocht: [...bezocht],
                runId,
              },
              payload: invoer.payload,
              vertragingSec: sec,
            });
          }
          uitgesteldeTakken += 1;
        }
        stappenLog.push({
          knoopId: knoop.id,
          soort: 'vertraging',
          titel: knoop.titel || 'Затримка',
          status: 'geslaagd',
          duurMs: Date.now() - startMs,
          uitkomst: { vertragingSec: sec, ingepland: true, ...(wachtrijId ? { wachtrijId } : {}) },
        });
      }
      continue;
    }

    // Дія (actie)
    try {
      const resultaat = await voerKnoopActieUit(
        knoop,
        {
          lade: invoer.lade,
          siteId: aut.siteId,
          gebeurtenis: invoer.gebeurtenis,
          runId,
          payload: invoer.payload,
          testModus,
          stuurTestWebhook: invoer.stuurTestWebhook,
        },
        deps,
      );
      uitgevoerdeActies += 1;
      stappenLog.push({
        knoopId: knoop.id,
        soort: 'actie',
        actieSoort: knoop.actieSoort,
        titel: knoop.titel || (knoop.actieSoort ?? 'actie'),
        status: 'geslaagd',
        duurMs: Date.now() - startMs,
        uitkomst: resultaat,
      });
      for (let i = 0; i < randenVan.length; i += 1) {
        wachtrij.push(randenVan[i].naarKnoopId);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      misluktAantal += 1;
      if (!eersteFout) eersteFout = msg;
      stappenLog.push({
        knoopId: knoop.id,
        soort: 'actie',
        actieSoort: knoop.actieSoort,
        titel: knoop.titel || (knoop.actieSoort ?? 'actie'),
        status: 'mislukt',
        duurMs: Date.now() - startMs,
        fout: msg,
      });
    }
  }

  const eindStatus: AutomatiseringRunStatus = misluktAantal > 0
    ? 'mislukt'
    : uitgevoerdeActies === 0 && uitgesteldeTakken === 0
      ? 'overgeslagen'
      : 'geslaagd';

  return bewaarEnRetourneer(eindStatus, eersteFout);
}

/** Вибирає готові відкладені кроки з `app.sitebouwer_automatisering_wachtrij` (`FOR UPDATE SKIP LOCKED`) та продовжує їх DAG. */
export async function verwerkWachtendeAutomatiseringen(
  deps: SiteBouwerAutomatiseringUitvoerDeps & { limiet?: number } = {},
): Promise<{ verwerkt: number; voltooid: number; mislukt: number }> {
  const opslag = deps.opslag ?? pgSiteBouwerAutomatiseringOpslag;
  if (!opslag.claimWachtendeTaken || !opslag.rondWachtrijTaakAf) {
    return { verwerkt: 0, voltooid: 0, mislukt: 0 };
  }
  const taken = await opslag.claimWachtendeTaken(deps.limiet ?? 20).catch(() => []);
  let voltooid = 0;
  let mislukt = 0;
  for (const taak of taken) {
    try {
      const aut = await opslag.haalAutomatisering(taak.lade, taak.siteId, taak.automatiseringId);
      if (!aut || !aut.actief) {
        await opslag.rondWachtrijTaakAf(taak.id, 'mislukt', 'AUTOMATISERING_NIET_BESCHIKBAAR');
        mislukt += 1;
        continue;
      }
      const vanaf = Array.isArray(taak.config.vanafKnoopIds)
        ? taak.config.vanafKnoopIds.map((x) => String(x)).filter(Boolean)
        : [];
      const bezochtVooraf = Array.isArray(taak.config.bezocht)
        ? taak.config.bezocht.map((x) => String(x)).filter(Boolean)
        : [];
      const gebeurtenis = String(taak.config.gebeurtenis || aut.triggerSoort || 'vertraging_hervat');
      if (!vanaf.length) {
        await opslag.rondWachtrijTaakAf(taak.id, 'voltooid', '');
        voltooid += 1;
        continue;
      }
      const run = await voerAutomatiseringUit(
        {
          lade: taak.lade,
          automatisering: aut,
          gebeurtenis,
          payload: taak.payload,
          testModus: false,
          hervatVanafKnoopIds: vanaf,
          bezochtVooraf,
        },
        { ...deps, opslag },
      );
      if (run.status === 'mislukt') {
        await opslag.rondWachtrijTaakAf(taak.id, 'mislukt', run.foutTekst || 'RUN_MISLUKT');
        mislukt += 1;
      } else {
        await opslag.rondWachtrijTaakAf(taak.id, 'voltooid', '');
        voltooid += 1;
      }
    } catch (err) {
      await opslag.rondWachtrijTaakAf(taak.id, 'mislukt', err instanceof Error ? err.message : String(err)).catch(() => undefined);
      mislukt += 1;
    }
  }
  return { verwerkt: taken.length, voltooid, mislukt };
}

/** Запускає неблокуючий інтервал обробки черги автоматизацій з `.unref()`, щоб не тримати Node-процес. */
export function startAutomatiseringWachtrijLoper(
  deps: SiteBouwerAutomatiseringUitvoerDeps & { intervalMs?: number } = {},
): { stop: () => void } {
  let bezig = false;
  const tick = () => {
    if (bezig) return;
    bezig = true;
    void verwerkWachtendeAutomatiseringen(deps)
      .catch(() => undefined)
      .finally(() => { bezig = false; });
  };
  const timer = setInterval(tick, Math.max(5_000, deps.intervalMs ?? 15_000));
  timer.unref();
  return {
    stop: () => clearInterval(timer),
  };
}

/** Виробничі мости екосистеми Mijn Ruimte для всіх 8 дій DAG-автоматизацій (без імітацій). */
export function maakProductieAutomatiseringBruggen(): Pick<
  SiteBouwerAutomatiseringUitvoerDeps,
  'mailVersturenFn' | 'agendaBoekingFn' | 'taakAanmakenFn' | 'cmsItemBijwerkenFn' | 'werkbladBlokBijwerkenFn'
> {
  return {
    mailVersturenFn: async (invoer) => {
      if (invoer.testModus) {
        return { gesimuleerd: true, aan: invoer.aan, onderwerp: invoer.onderwerp };
      }
      const ontvanger = String(invoer.aan || '').trim();
      if (!ontvanger || !ontvanger.includes('@')) {
        return { verzonden: false, wachtrij: false, reden: 'ONTVANGER_ONTBREEKT' };
      }
      const { rows } = await getPool('systeem').query(
        `SELECT id, data->>'accountId' AS account_id, data->>'email' AS email
         FROM app.records
         WHERE tbl = 'mail_accounts_v1'
           AND data->>'ownerUserId' = $1
           AND data->>'status' IN ('connected', 'initial_sync', 'degraded')
         LIMIT 1`,
        [invoer.lade.userId],
      ).catch(() => ({ rows: [] as Record<string, unknown>[] }));
      const acc = rows[0];
      if (!acc) {
        return { verzonden: false, wachtrij: false, status: 'geen_gekoppelde_mailbox', reden: 'MAIL_ACCOUNT_NIET_GEKOPPELD' };
      }
      const reqId = `sb-auto-${createHash('sha256')
        .update(`${invoer.siteId}:${ontvanger}:${invoer.onderwerp}:${Math.floor(Date.now() / 5000)}`)
        .digest('hex')
        .slice(0, 16)}`;
      const out = await metAgendaLade(invoer.lade, 'mail', () =>
        enqueue(
          invoer.lade.userId,
          {
            to: ontvanger,
            subject: invoer.onderwerp || 'Повідомлення з сайту',
            plainText: invoer.tekst || invoer.onderwerp || '',
            accountId: String(acc.account_id || acc.id || ''),
          },
          Date.now(),
          reqId,
        ),
      );
      if ('error' in out) {
        return { verzonden: false, wachtrij: false, reden: out.error };
      }
      return { verzonden: true, wachtrij: true, wachtrijId: out.item.id, status: out.item.status };
    },

    agendaBoekingFn: async (invoer) => {
      if (invoer.testModus) {
        return { gesimuleerd: true, titel: invoer.titel, duurMin: invoer.duurMin, deelnemerEmail: invoer.deelnemerEmail };
      }
      const pStart = typeof invoer.payload.startTijd === 'string' && invoer.payload.startTijd.trim()
        ? invoer.payload.startTijd.trim()
        : typeof invoer.payload.datum === 'string' && invoer.payload.datum.trim()
          ? invoer.payload.datum.trim()
          : '';
      const startMs = pStart && Number.isFinite(Date.parse(pStart)) ? Date.parse(pStart) : Date.now() + 86_400_000;
      const startIso = new Date(startMs).toISOString();
      const eindIso = new Date(startMs + invoer.duurMin * 60_000).toISOString();
      const uid = `sb-${createHash('sha256').update(`${invoer.siteId}:${invoer.titel}:${startIso}:${randomUUID()}`).digest('hex').slice(0, 20)}`;

      try {
        const gRes = await metAgendaLade(invoer.lade, 'agenda', () =>
          gebeurtenisAanmaken(
            { ownerUserId: invoer.lade.userId, email: '' },
            {
              sleutel: `sb-auto-${uid}`,
              meldDeelnemers: 'none',
              vorm: {
                agendaId: 'primary',
                titel: invoer.titel,
                beschrijving: `SiteBouwer (${invoer.siteId})`,
                locatie: '',
                heleDag: false,
                begin: startIso,
                einde: eindIso,
                tijdzone: 'Europe/Amsterdam',
                deelnemers: invoer.deelnemerEmail ? [{ email: invoer.deelnemerEmail, naam: '' }] : [],
              },
            },
          ),
        );
        if (gRes.ok) {
          return { geboekt: true, gebeurtenisId: gRes.gebeurtenisId || uid, bron: 'google' };
        }
      } catch {
        /* безпечний перехід у локальне дзеркало календаря */
      }

      const spiegelId = await metAgendaLade(invoer.lade, 'agenda', () =>
        spiegelLeg(invoer.lade.userId, {
          ownerUserId: invoer.lade.userId,
          ruimte: normRuimte(invoer.lade.ruimte),
          principalId: `sitebouwer:${invoer.lade.userId}`,
          calendarId: 'primary',
          calendarNaam: 'SiteBouwer',
          providerEventId: uid,
          iCalUID: `${uid}@sitebouwer.${PUBLIC_DOMAIN}`,
          etag: `"${uid}"`,
          status: 'confirmed',
          summary: invoer.titel,
          description: `SiteBouwer (${invoer.siteId})${invoer.deelnemerEmail ? ` · ${invoer.deelnemerEmail}` : ''}`,
          location: '',
          start: startIso,
          end: eindIso,
          heleDag: false,
          tijdzone: 'Europe/Amsterdam',
          recurrence: '',
          attendees: normaliseerDeelnemers(invoer.deelnemerEmail ? [{ email: invoer.deelnemerEmail, naam: '', antwoord: 'needsAction' }] : []),
          organisator: '',
          htmlLink: '',
          lokaalId: uid,
          updatedAt: Date.now(),
          providerUpdatedAt: Date.now(),
        }),
      );
      return { geboekt: true, gebeurtenisId: spiegelId || uid, bron: 'kalender_spiegel' };
    },

    taakAanmakenFn: async (invoer) => {
      if (invoer.testModus) {
        return { gesimuleerd: true, titel: invoer.titel, prioriteit: invoer.prioriteit };
      }
      const hubUrl = `https://${SERVICE_HOSTS.hub}/sites`;
      const ernst = invoer.prioriteit === 'hoog' ? 'waarschuwing' : 'info';
      const ev = await slaGebeurtenisOp(invoer.lade, {
        kanaal: 'app',
        subdomein: 'hub',
        bron: 'sitebouwer.taak',
        soort: 'sitebouwer.taak',
        ernst,
        titel: invoer.titel || 'Завдання із сайту',
        bericht: invoer.beschrijving || `Пріоритет: ${invoer.prioriteit}`,
        link: hubUrl,
        meta: { siteId: invoer.siteId, prioriteit: invoer.prioriteit },
      }).catch(() => null);
      await meld(invoer.lade.userId, 'sitebouwer.taak', invoer.titel, invoer.beschrijving || `Пріоритет: ${invoer.prioriteit}`, hubUrl).catch(() => undefined);
      return { taakEventId: ev?.id ?? null, status: 'aangemaakt', prioriteit: invoer.prioriteit };
    },

    cmsItemBijwerkenFn: async (invoer) => {
      if (invoer.testModus) {
        return { gesimuleerd: true, collectieSleutel: invoer.collectieSleutel, status: invoer.status };
      }
      const collecties = await pgSiteBouwerCmsOpslag.lijstCollecties(invoer.lade, invoer.siteId);
      const col = collecties.find((c) => c.sleutel === invoer.collectieSleutel) ?? collecties[0];
      if (!col) {
        return { bijgewerkt: false, reden: 'CMS_COLLECTIE_NIET_GEVONDEN', collectieSleutel: invoer.collectieSleutel };
      }
      const contact = (invoer.payload.contact && typeof invoer.payload.contact === 'object' ? invoer.payload.contact : {}) as Record<string, unknown>;
      const waardenSamengevoegd: Record<string, unknown> = { ...contact, ...invoer.waarden };
      const itemId = typeof invoer.payload.itemId === 'string' && isUuid(invoer.payload.itemId)
        ? invoer.payload.itemId
        : typeof invoer.waarden.id === 'string' && isUuid(invoer.waarden.id)
          ? invoer.waarden.id
          : '';
      const gewenstStatus = invoer.status === 'concept' ? 'concept' : 'gepubliceerd';
      if (itemId) {
        const lijst = await pgSiteBouwerCmsOpslag.lijstItems(invoer.lade, { siteId: invoer.siteId, collectieId: col.id, limiet: 200 });
        const bestaand = lijst.items.find((it) => it.id === itemId);
        if (bestaand) {
          const bewaard = await pgSiteBouwerCmsOpslag.bewaarItem(invoer.lade, {
            siteId: invoer.siteId,
            collectieId: col.id,
            itemId: bestaand.id,
            waarden: { ...bestaand.waarden, ...waardenSamengevoegd },
            verwachteVersie: bestaand.versie,
          });
          if (gewenstStatus === 'gepubliceerd' && bewaard.status !== 'gepubliceerd') {
            await pgSiteBouwerCmsOpslag.publiceerCmsItems(invoer.lade, {
              siteId: invoer.siteId,
              collectieId: col.id,
              itemIds: [bewaard.id],
              actie: 'publiceer',
            });
          }
          return { bijgewerkt: true, collectieId: col.id, itemId: bewaard.id, status: gewenstStatus };
        }
      }
      const nieuw = await pgSiteBouwerCmsOpslag.maakItem(invoer.lade, {
        siteId: invoer.siteId,
        collectieId: col.id,
        waarden: waardenSamengevoegd,
        status: gewenstStatus,
      });
      return { bijgewerkt: true, collectieId: col.id, itemId: nieuw.id, status: nieuw.status };
    },

    werkbladBlokBijwerkenFn: async (invoer) =>
      standaardWerkbladActie({
        lade: invoer.lade,
        blokId: invoer.blokId,
        titel: invoer.titel,
        bericht: invoer.bericht,
        testModus: invoer.testModus,
      }),
  };
}

// ---------------------------------------------------------------------------
// Маршрути автоматизацій + публічний прийом підписаного вхідного вебхука
// ---------------------------------------------------------------------------

export interface SiteBouwerAutomatiseringRouteDeps extends SiteBouwerAutomatiseringUitvoerDeps {
  requireSession: RequireSession;
  vlagAan: (user: { id: string }) => Promise<boolean>;
  vlagPubliekAan?: () => Promise<boolean>;
  ladeFn?: (userId: string, body: unknown) => Promise<Lade>;
  auditFn?: typeof auditToevoegen;
  rateLimitFn?: typeof rateLimit;
}

async function standaardLade(userId: string, body: unknown): Promise<Lade> {
  const tab = bObj(body).tabContext;
  try {
    return { userId, ruimte: await gegevensRuimteVeilig(userId, { tabContext: typeof tab === 'string' ? tab : '' }) };
  } catch {
    return { userId, ruimte: 'prive' };
  }
}

function haalHeader(event: Record<string, unknown>, naam: string): string {
  const headers = (event.headers || {}) as Record<string, unknown>;
  const doel = naam.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === doel) return String(v ?? '');
  }
  return '';
}

function haalClientIp(event: Record<string, unknown>): string {
  const rc = (event.requestContext || {}) as { http?: { sourceIp?: string } };
  const cf = haalHeader(event, 'cf-connecting-ip').trim();
  const xff = haalHeader(event, 'x-forwarded-for').split(',')[0].trim();
  return String(rc.http?.sourceIp || '').trim() || cf || xff || 'onbekend';
}

const veiligDecodeWebhookSegment = (s: string): string => {
  try {
    return decodeURIComponent(s);
  } catch {
    return '';
  }
};

function haalWebhookParams(ctx: Ctx): { siteId: string; autId: string } {
  const p = ctx.params || {};
  if (p.siteId && p.autId) {
    return { siteId: String(p.siteId), autId: String(p.autId) };
  }
  const rc = (ctx.event.requestContext || {}) as { http?: { path?: string } };
  const pad = String(ctx.event.rawPath || rc.http?.path || '');
  const m = /^\/api\/vitrine\/webhook\/([^/]+)\/([^/]+)$/.exec(pad);
  if (m) {
    return { siteId: veiligDecodeWebhookSegment(m[1]), autId: veiligDecodeWebhookSegment(m[2]) };
  }
  return { siteId: '', autId: '' };
}

/** Публічний обробник підписаного вхідного вебхука `POST /api/vitrine/webhook/:siteId/:autId`. */
export async function behandelPubliekeAutomatiseringWebhook(
  ctx: Ctx,
  deps: Pick<
    SiteBouwerAutomatiseringRouteDeps,
    | 'opslag'
    | 'rateLimitFn'
    | 'auditFn'
    | 'vlagPubliekAan'
    | 'slaapFn'
    | 'webhookOpties'
    | 'webhookFetchFn'
    | 'crmContactOpslaanFn'
    | 'mailVersturenFn'
    | 'agendaBoekingFn'
    | 'taakAanmakenFn'
    | 'meldingSturenFn'
    | 'werkbladBlokBijwerkenFn'
    | 'cmsItemBijwerkenFn'
  > = {},
) {
  if (deps.vlagPubliekAan) {
    const aan = await deps.vlagPubliekAan().catch(() => false);
    if (!aan) return json({ ok: false, error: 'VLAG_UIT' }, 403);
  }

  const opslag = deps.opslag ?? pgSiteBouwerAutomatiseringOpslag;
  const rlFn = deps.rateLimitFn ?? rateLimit;
  const auditFn = deps.auditFn ?? auditToevoegen;
  const { siteId, autId } = haalWebhookParams(ctx);
  if (!siteId || !autId) {
    return json({ ok: false, error: 'WEBHOOK_DOEL_ONGELDIG' }, 400);
  }

  const ip = haalClientIp(ctx.event);
  const lim = await rlFn(`vitrine:aut-webhook:${ip}:${autId}`, 45, 60);
  if (!lim.ok) {
    return json({ ok: false, error: 'RATE_LIMITED', retryAfter: lim.retryAfter }, 429);
  }

  const gevonden = await opslag.vindPubliekeAutomatisering(siteId, autId);
  if (!gevonden || gevonden.automatisering.triggerSoort !== 'inkomende_webhook') {
    return json({ ok: false, error: 'AUTOMATISERING_NIET_GEVONDEN' }, 404);
  }

  const geheim = typeof gevonden.automatisering.triggerConfig.geheim === 'string'
    ? gevonden.automatisering.triggerConfig.geheim.trim()
    : '';
  if (!geheim) {
    return json({ ok: false, error: 'WEBHOOK_GEHEIM_ONTBREEKT' }, 403);
  }

  const rawBody = typeof ctx.event.body === 'string'
    ? ctx.event.body
    : JSON.stringify(ctx.body ?? {});
  const sigHeader = haalHeader(ctx.event, AUTOMATISERING_WEBHOOK_HEADER) || haalHeader(ctx.event, 'x-sitebouwer-signature');
  const sigCheck = verifieerAutomatiseringWebhook(geheim, sigHeader, rawBody);
  if (!sigCheck.ok) {
    return json({ ok: false, error: sigCheck.code }, 401);
  }

  const payload = ctx.body && typeof ctx.body === 'object' && !Array.isArray(ctx.body)
    ? (ctx.body as Record<string, unknown>)
    : {};

  const run = await voerAutomatiseringUit(
    {
      lade: gevonden.eigenaar,
      automatisering: gevonden.automatisering,
      gebeurtenis: 'inkomende_webhook',
      payload,
      testModus: false,
    },
    { ...deps, opslag },
  );

  await auditFn({
    ownerId: gevonden.eigenaar.userId,
    actorId: 'vitrine-webhook',
    action: 'owner.sitebouwer.automatisering.webhook',
    type: 'sitebouwer',
    result: run.status === 'mislukt' ? 'failure' : 'success',
    details: {
      siteId,
      automatiseringId: autId,
      runId: run.id,
      status: run.status,
      ruimte: gevonden.eigenaar.ruimte,
    },
  }).catch(() => undefined);

  return json({
    ok: run.status !== 'mislukt',
    runId: run.id,
    status: run.status,
  }, run.status === 'mislukt' ? 502 : 200);
}

/** Захищені маршрути власника для DAG-автоматизацій + публічний вхідний вебхук. */
export function createSiteBouwerAutomatiseringRoutes(deps: SiteBouwerAutomatiseringRouteDeps) {
  const opslag = deps.opslag ?? pgSiteBouwerAutomatiseringOpslag;
  const ladeFn = deps.ladeFn ?? standaardLade;
  const auditFn = deps.auditFn ?? auditToevoegen;
  const rlFn = deps.rateLimitFn ?? rateLimit;

  const toegang = async (ctx: Ctx, sleutelLimiet: string, maxPerMin = 90) => {
    const auth = await deps.requireSession(ctx.event, ctx.body);
    if ('errorCode' in auth) {
      return { fout: error(auth.errorCode, auth.errorCode.includes('FORBIDDEN') ? 403 : 401) };
    }
    const aan = await deps.vlagAan({ id: auth.user.id }).catch(() => false);
    if (!aan) {
      return {
        fout: json(
          {
            ok: false,
            error: 'VLAG_UIT',
            messageUk: 'Функцію SiteBouwer ще не ввімкнено для цього облікового запису.',
            messageNl: 'SiteBouwer is nog niet ingeschakeld voor dit account.',
          },
          403,
        ),
      };
    }
    const lim = await rlFn(`sitebouwer:auto:${sleutelLimiet}:${auth.user.id}`, maxPerMin, 60);
    if (!lim.ok) {
      return { fout: json({ ok: false, error: 'RATE_LIMITED', retryAfter: lim.retryAfter }, 429) };
    }
    const lade = await ladeFn(auth.user.id, ctx.body);
    return { auth, lade, body: bObj(ctx.body) };
  };

  const afhandelen = (err: unknown) => {
    if (err instanceof SiteBouwerFout) {
      return json({ ok: false, error: err.code, details: err.details ?? null }, err.status);
    }
    throw err;
  };

  const audit = async (userId: string, action: string, lade: Lade, details: Record<string, unknown> = {}) => {
    await auditFn({
      ownerId: userId,
      actorId: userId,
      action,
      type: 'sitebouwer',
      result: 'success',
      details: { ...details, ruimte: lade.ruimte },
    }).catch(() => undefined);
  };

  return {
    'POST /api/owner/sitebouwer/automatiseringen/overzicht': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'overzicht', 120);
      if ('fout' in r) return r.fout;
      try {
        const siteId = String(r.body.siteId || '');
        const automatiseringen = siteId ? await opslag.lijstAutomatiseringen(r.lade, siteId) : [];
        return json({
          ok: true,
          ruimte: r.lade.ruimte,
          automatiseringen,
          sjablonen: AUTOMATISERING_SJABLONEN,
        });
      } catch (e) {
        return afhandelen(e);
      }
    }],

    'POST /api/owner/sitebouwer/automatiseringen/opslaan': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'opslaan', 60);
      if ('fout' in r) return r.fout;
      try {
        const aut = await opslag.slaAutomatiseringOp(r.lade, {
          id: typeof r.body.id === 'string' && r.body.id.trim() ? r.body.id.trim() : undefined,
          siteId: String(r.body.siteId || ''),
          naam: String(r.body.naam || ''),
          actief: typeof r.body.actief === 'boolean' ? r.body.actief : undefined,
          triggerSoort: String(r.body.triggerSoort || 'formulier_inzending') as TriggerSoort,
          triggerConfig: r.body.triggerConfig && typeof r.body.triggerConfig === 'object' && !Array.isArray(r.body.triggerConfig)
            ? (r.body.triggerConfig as Record<string, unknown>)
            : {},
          knopen: Array.isArray(r.body.knopen) ? (r.body.knopen as AutomatiseringKnoop[]) : [],
          randen: Array.isArray(r.body.randen) ? (r.body.randen as AutomatiseringRand[]) : [],
          verwachteVersie: typeof r.body.verwachteVersie === 'number' ? r.body.verwachteVersie : undefined,
        });
        await audit(r.auth.user.id, 'owner.sitebouwer.automatisering.opgeslagen', r.lade, {
          siteId: aut.siteId,
          automatiseringId: aut.id,
          triggerSoort: aut.triggerSoort,
          versie: aut.versie,
        });
        return json({ ok: true, automatisering: aut });
      } catch (e) {
        return afhandelen(e);
      }
    }],

    'POST /api/owner/sitebouwer/automatiseringen/verwijderen': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'verwijderen', 40);
      if ('fout' in r) return r.fout;
      try {
        const siteId = String(r.body.siteId || '');
        const automatiseringId = String(r.body.automatiseringId || '');
        const gewist = await opslag.verwijderAutomatisering(r.lade, siteId, automatiseringId);
        if (!gewist) return json({ ok: false, error: 'AUTOMATISERING_NIET_GEVONDEN' }, 404);
        await audit(r.auth.user.id, 'owner.sitebouwer.automatisering.verwijderd', r.lade, {
          siteId,
          automatiseringId,
        });
        return json({ ok: true });
      } catch (e) {
        return afhandelen(e);
      }
    }],

    'POST /api/owner/sitebouwer/automatiseringen/test-uitvoeren': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'test-uitvoeren', 45);
      if ('fout' in r) return r.fout;
      try {
        const siteId = String(r.body.siteId || '');
        const automatiseringId = typeof r.body.automatiseringId === 'string' ? r.body.automatiseringId.trim() : '';
        let doelAut: SiteAutomatisering | null = null;

        if (automatiseringId) {
          doelAut = await opslag.haalAutomatisering(r.lade, siteId, automatiseringId);
          if (!doelAut) return json({ ok: false, error: 'AUTOMATISERING_NIET_GEVONDEN' }, 404);
        } else if (Array.isArray(r.body.knopen)) {
          doelAut = {
            id: 'test-draft',
            siteId,
            naam: String(r.body.naam || 'Тестовий запуск'),
            actief: true,
            triggerSoort: (isGeldigeTriggerSoort(r.body.triggerSoort) ? r.body.triggerSoort : 'formulier_inzending') as TriggerSoort,
            triggerConfig: bObj(r.body.triggerConfig),
            knopen: r.body.knopen as AutomatiseringKnoop[],
            randen: Array.isArray(r.body.randen) ? (r.body.randen as AutomatiseringRand[]) : [],
            versie: 1,
            uitvoeringenTeller: 0,
          };
        } else {
          return json({ ok: false, error: 'AUTOMATISERING_ONTBREEKT' }, 400);
        }

        const payload = bObj(r.body.payload);
        const run = await voerAutomatiseringUit(
          {
            lade: r.lade,
            automatisering: doelAut,
            gebeurtenis: doelAut.triggerSoort,
            payload,
            testModus: true,
            stuurTestWebhook: r.body.stuurTestWebhook === true,
          },
          { ...deps, opslag },
        );

        await audit(r.auth.user.id, 'owner.sitebouwer.automatisering.uitgevoerd', r.lade, {
          siteId,
          automatiseringId: doelAut.id,
          runId: run.id,
          status: run.status,
          testModus: true,
        });
        return json({ ok: true, run });
      } catch (e) {
        return afhandelen(e);
      }
    }],

    'POST /api/owner/sitebouwer/automatiseringen/runs': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'runs', 120);
      if ('fout' in r) return r.fout;
      try {
        const siteId = String(r.body.siteId || '');
        const automatiseringId = typeof r.body.automatiseringId === 'string' && r.body.automatiseringId.trim()
          ? r.body.automatiseringId.trim()
          : undefined;
        const limiet = typeof r.body.limiet === 'number' ? r.body.limiet : 50;
        const runs = siteId ? await opslag.lijstRuns(r.lade, siteId, automatiseringId, limiet) : [];
        return json({ ok: true, runs });
      } catch (e) {
        return afhandelen(e);
      }
    }],

    'POST /api/vitrine/webhook/:siteId/:autId': [async (ctx: Ctx) =>
      behandelPubliekeAutomatiseringWebhook(ctx, deps)],
  };
}
