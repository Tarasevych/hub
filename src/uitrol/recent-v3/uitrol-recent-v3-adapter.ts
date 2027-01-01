// Міст даних між живими маршрутами сервера Mijn Ruimte та блоком «Останні розгортання» v3 (UITROL-008).
// Перетворює справжні запуски (Run), обірвані спроби (PogingUit), пропозиції (Voorstel), журнали встановлення
// (/api/owner/uitrol/run/regels, перекладені через shared/terminal-taal.ts) та коментарі (/api/owner/uitrol/opmerkingen/*)
// у живу модель робочого простору винятково зі справжніми обліковими записами сайту.

import { api } from '../../platform/client';
import { vertaalRegel } from '../../../shared/terminal-taal';
import { regelTags } from '../../../shared/terminal-kenmerken';
import { leesToestelNetwerkSignalen, berekenAdaptiefProfiel } from '../adaptief-laden';
import {
  KETEN_STAGES,
  normaliseerKetenDurenMs,
  type KetenDurenMs,
  type WachtrijStandAntwoord,
} from '../../../shared/uitrol-wachtrij';
import type {
  OndertekendLeesBewijs,
  UitrolDiscussieInstellingen,
  UitrolOpmerking,
  UitrolOpmerkingVersie,
  UitrolToon,
  UitrolVerkennenArtefact,
} from '../../../shared/uitrol-opmerkingen';
import { etappeTekst, pogingActie, pogingOorzaak, type PogingUit } from '../../../shared/uitrol-pogingen';
import { isAgentSlug, type AgentSlug } from '../../../shared/connector-v2/agenten';
import {
  datum,
  duur,
  mb,
  methodeTekst,
  runDuur,
  subTijden,
  tijdKort,
  tr,
  type Lang,
  type Overzicht,
  type PakketMetaUit,
  type Regel,
  type Run,
  type Voorstel,
} from '../typen';

export type RuntimeLogRegel = {
  nr: number;
  time: string;
  tag: string;
  lvl: 'info' | 'ok' | 'warn' | 'error';
  text: string;
  rawText?: string;
  vertaald?: boolean;
};

export type ReeleDeelnemer = {
  id: string;
  name: string;
  short: string;
  roleUk: string;
  roleNl: string;
  effectiveRole: 'owner' | 'admin' | 'moderator' | 'user';
  provider: string;
  providerLabelUk: string;
  providerLabelNl: string;
  avatar: string;
  color: string;
  initials: string;
  isAiAgent?: boolean;
};

export type RuntimeReleaseItem = {
  id: string;
  uitrolSleutel: string;
  rawRunId?: string;
  voorstelId?: string;
  isRealServerItem: boolean;
  pakketBewaard?: boolean;
  githubReleaseUrl?: string;
  seq: number;
  version: string;
  kind: 'klaar' | 'bezig' | 'wacht' | 'wachtrij' | 'pauze' | 'mislukt' | 'afgebroken' | 'ingehaald';
  statusLabel: string;
  stageIndex: number;
  stageSub: string;
  pct: number;
  source: string;
  sourceBrand: string;
  sourceDetails?: {
    osKey?: string;
    osLabel?: string;
    deviceName?: string;
    brandModel?: string;
    apiInfo?: string;
  };
  method: string;
  preparer: string;
  author: string;
  agent: string;
  agentLabel: string;
  approver: string;
  when: string;
  duration: string;
  size: string;
  commit: string;
  commitRemote: boolean;
  gitBranch: string | null;
  taakId?: string | null;
  ketenDurenMs?: KetenDurenMs;
  ketenDetailDurenMs?: Record<string, number | null>;
  logRegelsTotaal?: number;
  sha256: string;
  tests: string;
  risk: string;
  summary: string;
  stepTimes: string[];
  stepDurs: string[];
  failedAt: number;
  abortedAt: number;
  selectedStage: number;
  note: string;
  logLines: RuntimeLogRegel[];
  resumable: boolean;
  expanded: boolean;
  attemptNumber?: number;
};

type RunMetKeten = Run & {
  ketenDurenMs?: KetenDurenMs;
  ketenDetailDurenMs?: Record<string, number | null>;
  gitBranch?: string | null;
  taakId?: string | null;
};

type VoorstelMetKeten = Voorstel & {
  ketenDurenMs?: KetenDurenMs;
  ketenDetailDurenMs?: Record<string, number | null>;
  gitBranch?: string | null;
  taakId?: string | null;
};

function formateerKetenDuur(ms: number | null | undefined, lang: Lang): string {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0) return '—';
  if (ms > 0 && ms < 1000) {
    return `${(ms / 1000).toFixed(1)} ${lang === 'uk' ? 'с' : 's'}`;
  }
  return duur(ms, lang);
}

function bouwStepDursUitKeten(
  keten: KetenDurenMs,
  opts: { lang: Lang; foutIdx?: number; afgebrokenIdx?: number; actiefIdx?: number; wachtIdx?: number },
): string[] {
  return KETEN_STAGES.map((stageKey, idx) => {
    const ms = keten[stageKey];
    if (typeof ms === 'number' && Number.isFinite(ms) && ms >= 0) {
      return formateerKetenDuur(ms, opts.lang);
    }
    if (opts.foutIdx === idx) return tr(opts.lang, 'помилка', 'fout');
    if (opts.afgebrokenIdx === idx) return tr(opts.lang, 'обрив', 'afgebroken');
    if (opts.wachtIdx === idx) return tr(opts.lang, 'чекає', 'wacht');
    if (opts.actiefIdx === idx) return '';
    return '—';
  });
}

function leesMetaGitEnTaak(obj: unknown, pakketMeta?: unknown): { gitBranch: string | null; taakId: string | null } {
  const o = obj && typeof obj === 'object' ? (obj as Record<string, unknown>) : null;
  const pm = pakketMeta && typeof pakketMeta === 'object' ? (pakketMeta as Record<string, unknown>) : null;
  const rawBranch = typeof o?.gitBranch === 'string'
    ? o.gitBranch
    : typeof pm?.gitBranch === 'string'
      ? pm.gitBranch
      : typeof pm?.tak === 'string'
        ? pm.tak
        : '';
  const gitBranch = rawBranch.trim() || null;
  const rawTaak = typeof o?.taakId === 'string'
    ? o.taakId
    : typeof pm?.taakId === 'string'
      ? pm.taakId
      : '';
  const taakId = rawTaak.trim() || null;
  return { gitBranch, taakId };
}

const UITROL_AGENT_NAMEN: Readonly<Record<AgentSlug, string>> = Object.freeze({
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

export function herkenUitrolAgent(
  voorbereider?: string | null,
  pakketMeta?: PakketMetaUit | Record<string, unknown> | null,
): { slug: AgentSlug; naam: string } | null {
  const metaRec = pakketMeta && typeof pakketMeta === 'object' ? (pakketMeta as Record<string, unknown>) : null;
  const rawMetaSlug = typeof metaRec?.mcpAgentSlug === 'string' ? metaRec.mcpAgentSlug.trim().toLowerCase() : '';
  const rawMetaNaam = typeof metaRec?.mcpAgentNaam === 'string' ? metaRec.mcpAgentNaam.trim() : '';
  if (isAgentSlug(rawMetaSlug)) {
    return { slug: rawMetaSlug, naam: rawMetaNaam || UITROL_AGENT_NAMEN[rawMetaSlug] };
  }
  const v = String(voorbereider || '').trim();
  if (!v) return null;
  const l = v.toLowerCase();
  const patronen: ReadonlyArray<readonly [RegExp, AgentSlug]> = [
    [/antigravity|jetski/i, 'antigravity'],
    [/claude|anthropic/i, 'claude'],
    [/\bcodex\b/i, 'codex'],
    [/\bgemini\b/i, 'gemini'],
    [/chatgpt|openai|\bgpt\b/i, 'gpt'],
    [/\bgrok\b|\bxai\b/i, 'grok'],
    [/microsoft\s+copilot|mscopilot|copilot\s+studio/i, 'mscopilot'],
    [/github\s+copilot|\bcopilot\b/i, 'copilot'],
    [/\bcursor\b/i, 'cursor'],
    [/autoclaw|openclaw/i, 'autoclaw'],
    [/windsurf|codeium/i, 'windsurf'],
    [/\bcline\b|roo\s+code/i, 'cline'],
    [/\bdevin\b/i, 'devin'],
    [/opencode/i, 'opencode'],
    [/\bzcode\b|z-code/i, 'zcode'],
  ];
  for (const [re, slug] of patronen) {
    if (re.test(l)) {
      return { slug, naam: rawMetaNaam || UITROL_AGENT_NAMEN[slug] };
    }
  }
  return null;
}

export function bepaalBronMerk(
  voorbereider: string,
  methode: string,
  lang: Lang,
  pakketMeta?: PakketMetaUit | null,
): {
  source: string;
  sourceBrand: string;
  sourceDetails?: RuntimeReleaseItem['sourceDetails'];
} {
  const ag = herkenUitrolAgent(voorbereider, pakketMeta);
  const v = `${voorbereider} ${methode}`.toLowerCase();
  if (ag) {
    const viaGithub = v.includes('github') || methode === 'gitops';
    return {
      source: viaGithub ? `${ag.naam} · GitHub` : `${ag.naam} (MCP)`,
      sourceBrand: ag.slug,
      sourceDetails: {
        ...(viaGithub ? { osKey: 'github' } : {}),
        osLabel: viaGithub
          ? tr(lang, 'З’єднувач MCP · GitHub Releases', 'MCP-koppeling · GitHub Releases')
          : tr(lang, 'З’єднувач MCP OAuth 2.1', 'MCP OAuth 2.1-koppeling'),
        deviceName: `${ag.naam} (MCP)`,
        brandModel: ag.naam,
        apiInfo:
          pakketMeta?.delegatieNiveau === 'installeren'
            ? tr(lang, 'Делеговане право встановлення · живий супровід', 'Gedelegeerd installatierecht · live begeleiding')
            : tr(lang, 'Підготовка випуску та живий супровід через MCP', 'Voorbereiding en live begeleiding via MCP'),
      },
    };
  }
  if (v.includes('github') || methode === 'gitops') return { source: 'GitHub', sourceBrand: 'github' };
  if (v.includes('googledrive') || v.includes('google drive') || v.includes('gdrive')) {
    return { source: 'Google Drive', sourceBrand: 'google' };
  }
  if (v.includes('dropbox')) return { source: 'Dropbox', sourceBrand: 'dropbox' };
  if (v.includes('onedrive')) return { source: 'OneDrive', sourceBrand: 'onedrive' };
  if (v.includes('icloud')) return { source: 'iCloud Drive', sourceBrand: 'icloud' };
  if (v.includes('iphone') || v.includes('android') || v.includes('telefoon') || v.includes('телефон')) {
    return { source: tr(lang, 'Телефон', 'Telefoon'), sourceBrand: 'phone' };
  }
  if (methode === 'ssh' || methode === 'nazorg') return { source: tr(lang, 'Сервер', 'Server'), sourceBrand: 'server' };
  return {
    source: voorbereider ? tr(lang, 'ПК / Сайт', 'Pc / Site') : 'GitHub',
    sourceBrand: voorbereider ? 'pc' : 'github',
  };
}

export function bepaalAgentMerk(
  rawAgent: string,
  voorbereider?: string,
  pakketMeta?: PakketMetaUit | null,
): { agent: string; agentLabel: string } {
  const herkend = herkenUitrolAgent(voorbereider, pakketMeta) || herkenUitrolAgent(rawAgent, null);
  if (herkend) return { agent: herkend.slug, agentLabel: herkend.naam };
  return { agent: 'antigravity', agentLabel: rawAgent || 'Antigravity' };
}

function bepaalConveyorIndexVanRun(r: Run): number {
  if (r.staat === 'klaar') return 7;
  const sub = String(r.sub || '').toLowerCase();
  const stap = String(r.stap || '').toLowerCase();
  if (sub === 'actief' || sub === 'klaar') return 7;
  if (sub === 'migraties' || sub === 'backup') return 6;
  if (sub === 'bouwen' || sub === 'bron' || stap === 'installeren') return 5;
  if (stap === 'inhoud' || stap === 'echtheid') return 3;
  if (stap === 'kopie') return 2;
  if (stap === 'ontvangen') return 1;
  if (r.pct >= 90) return 7;
  if (r.pct >= 72) return 6;
  if (r.pct >= 52) return 5;
  if (r.pct >= 35) return 3;
  if (r.pct >= 15) return 2;
  return 0;
}

function bepaalConveyorIndexVanPoging(etappe: string): number {
  const e = String(etappe || '').toLowerCase();
  if (e.includes('goedkeur')) return 4;
  if (e.includes('control') || e.includes('klaar')) return 3;
  if (e.includes('stuk') || e.includes('upload')) return 2;
  if (e.includes('begin')) return 1;
  return 0;
}

function tagUitLogTekst(tekst: string): string {
  const m = /^\[([a-z0-9_-]+)\]/i.exec(String(tekst || '').trim());
  return m ? m[1].toLowerCase() : 'installeer';
}

const MAX_VERTAAL_CACHE = 2048;
const vertaalRegelCache = new Map<string, { tekst: string; vertaald: boolean }>();

export function converteerServerRegels(regels: readonly Regel[], lang: Lang): RuntimeLogRegel[] {
  const alleTags = regelTags(regels.map((r) => r.tekst));
  return regels.map((r, idx) => {
    const cacheKey = `${lang}\x00${r.tekst}`;
    let vert = vertaalRegelCache.get(cacheKey);
    if (!vert) {
      vert = vertaalRegel(r.tekst, lang);
      if (vertaalRegelCache.size >= MAX_VERTAAL_CACHE) {
        vertaalRegelCache.clear();
      }
      vertaalRegelCache.set(cacheKey, vert);
    }
    const tList = alleTags[idx] || [];
    const primaryTag = tList[tList.length - 1]?.id || tagUitLogTekst(r.tekst);
    const rawLvl = r.niveau || (r as unknown as { lvl?: string }).lvl;
    return {
      nr: r.nr,
      time: r.tijd ? tijdKort(lang, r.tijd) : '--:--:--',
      tag: primaryTag,
      lvl: rawLvl === 'ok' ? 'ok' : rawLvl === 'warn' ? 'warn' : rawLvl === 'error' ? 'error' : 'info',
      text: vert.tekst,
      rawText: r.tekst,
      vertaald: vert.vertaald,
    };
  });
}

function maakKorteNaam(naam: string): { short: string; initials: string } {
  const clean = String(naam || '').trim();
  if (!clean) return { short: '—', initials: 'МР' };
  const base = clean.includes('@') ? clean.split('@')[0].replace(/[._-]+/g, ' ') : clean;
  const parts = base.split(/\s+/).filter(Boolean);
  const short = parts.length >= 2 ? `${parts[0]} ${parts[1][0].toUpperCase()}.` : parts[0] || clean;
  const initials =
    parts.length >= 2
      ? `${parts[0][0] || ''}${parts[1][0] || ''}`.toUpperCase()
      : clean.slice(0, 2).toUpperCase();
  return { short, initials: initials || 'МР' };
}

const DEELNEMER_KLEUREN = ['#2563eb', '#0d9488', '#7c3aed', '#0284c7', '#059669', '#d97706', '#4f46e5'];

/** Побудова списку винятково справжніх облікових записів сайту та підключених ШІ-агентів із Overzicht (без жодних макетних профілів). */
export function bouwReeleDeelnemers(data: Overzicht): ReeleDeelnemer[] {
  const map = new Map<string, ReeleDeelnemer>();
  const ik = data.ik;
  const ownerNaam = String(ik?.naam || ik?.email || 'Павло Тарасевич').trim();
  const ownerKort = maakKorteNaam(ownerNaam);
  map.set('owner', {
    id: 'owner',
    name: ownerNaam,
    short: ownerKort.short,
    roleUk: 'Власник',
    roleNl: 'Eigenaar',
    effectiveRole: 'owner',
    provider: 'passkey',
    providerLabelUk: ik?.email || 'Ключ доступу власника',
    providerLabelNl: ik?.email || 'Toegangssleutel eigenaar',
    avatar: ik?.foto || '',
    color: '#2563eb',
    initials: ownerKort.initials,
  });

  let colorIdx = 1;
  // Реальні вповноважені підготовники (облікові записи з активним правом розгортання)
  for (const g of data.voorbereiders || []) {
    if (g.status !== 'actief' || g.soort !== 'account') continue;
    const accNaam = String(g.eigenaar?.naam || g.label || g.eigenaar?.email || '').trim();
    if (!accNaam || accNaam === ownerNaam || (ik?.email && g.eigenaar?.email === ik.email)) continue;
    const key = `acc_${g.onderwerp || accNaam.toLowerCase().replace(/[^a-z0-9а-яіїєґ]+/gi, '_')}`;
    if (map.has(key)) continue;
    const kort = maakKorteNaam(accNaam);
    const isAdminGrant = g.toegangNiveau === 'installeren';
    map.set(key, {
      id: key,
      name: accNaam,
      short: kort.short,
      roleUk: isAdminGrant ? 'Адмін' : 'Підготовник',
      roleNl: isAdminGrant ? 'Beheerder' : 'Voorbereider',
      effectiveRole: isAdminGrant ? 'admin' : 'moderator',
      provider: 'browser',
      providerLabelUk: g.eigenaar?.email || 'Обліковий запис сайту',
      providerLabelNl: g.eigenaar?.email || 'Siteaccount',
      avatar: g.eigenaar?.foto || '',
      color: DEELNEMER_KLEUREN[colorIdx++ % DEELNEMER_KLEUREN.length],
      initials: kort.initials,
    });
  }

  // Реальні схвалені облікові записи сайту з data.kandidaten.accounts
  for (const acc of data.kandidaten?.accounts || []) {
    const rawNaam = String(acc.naam || acc.label || '').replace(/\s*\([^)]*@[^)]*\)\s*$/, '').trim();
    if (!rawNaam || rawNaam === ownerNaam || (ik?.id && acc.id === ik.id)) continue;
    const key = `acc_${acc.id}`;
    if (map.has(key)) continue;
    const kort = maakKorteNaam(rawNaam);
    map.set(key, {
      id: key,
      name: rawNaam,
      short: kort.short,
      roleUk: 'Учасник сайту',
      roleNl: 'Sitedeelnemer',
      effectiveRole: 'user',
      provider: 'browser',
      providerLabelUk: acc.label || 'Обліковий запис сайту',
      providerLabelNl: acc.label || 'Siteaccount',
      avatar: acc.foto || '',
      color: DEELNEMER_KLEUREN[colorIdx++ % DEELNEMER_KLEUREN.length],
      initials: kort.initials,
    });
  }

  // Підключені ШІ-агенти з підписаної політики data.beleid?.tegels (ті, що мають активні з'єднання або дозвіл)
  for (const tegel of data.beleid?.tegels || []) {
    const heeftKoppeling = (tegel.verbindingen?.technisch || 0) > 0 || Boolean(tegel.recht) || tegel.modus === 'always' || tegel.modus === 'ask';
    if (!heeftKoppeling) continue;
    const slug = String(tegel.slug || '').toLowerCase();
    if (!slug) continue;
    const key = `ai_${slug}`;
    if (map.has(key)) continue;
    const kort = maakKorteNaam(tegel.naam || slug);
    map.set(key, {
      id: key,
      name: tegel.naam || slug,
      short: tegel.naam || slug,
      roleUk: tegel.modus === 'always' ? 'ШІ-агент · Авто' : 'ШІ-агент',
      roleNl: tegel.modus === 'always' ? 'AI-agent · Auto' : 'AI-agent',
      effectiveRole: tegel.modus === 'always' ? 'moderator' : 'user',
      provider: slug,
      providerLabelUk: 'Підключений ШІ-агент (MCP)',
      providerLabelNl: 'Gekoppelde AI-agent (MCP)',
      avatar: '',
      color: DEELNEMER_KLEUREN[colorIdx++ % DEELNEMER_KLEUREN.length],
      initials: kort.initials,
      isAiAgent: true,
    });
  }

  return Array.from(map.values());
}

export function bouwServerReleaseItems(opts: {
  lang: Lang;
  recent: readonly Run[];
  pogingen: readonly PogingUit[];
  data: Overzicht;
  actieveRun: Run | null;
}): RuntimeReleaseItem[] {
  const { lang, recent, pogingen, data, actieveRun } = opts;
  const actieveVersie = String(data.actieveVersie || '').trim();
  const voorstellen = data.voorstellen || [];

  type RuwEntry =
    | { soort: 'voorstel'; tijd: number; voorstel: Voorstel }
    | { soort: 'run'; tijd: number; run: Run }
    | { soort: 'poging'; tijd: number; poging: PogingUit };

  const entries: RuwEntry[] = [];

  for (const v of voorstellen) {
    if (v.status !== 'wacht-op-goedkeuring' && v.status !== 'goedgekeurd') continue;
    const heeftRun = recent.some((r) => r.voorstelId === v.id || (v.versie && r.versie === v.versie && r.staat === 'bezig'));
    if (!heeftRun) {
      entries.push({
        soort: 'voorstel',
        tijd: Date.parse(v.bijgewerktOp || v.aangemaaktOp) || Date.now(),
        voorstel: v,
      });
    }
  }

  const runMap = new Map<string, Run>();
  for (const r of recent) runMap.set(r.id, r);
  if (actieveRun && !runMap.has(actieveRun.id)) {
    runMap.set(actieveRun.id, actieveRun);
  }
  for (const r of runMap.values()) {
    entries.push({
      soort: 'run',
      tijd: Date.parse(r.gestart) || 0,
      run: r,
    });
  }

  for (const p of pogingen) {
    const dubbel = [...runMap.values()].some(
      (r) => r.voorstelId && r.voorstelId === p.voorstelId && Math.abs((Date.parse(r.gestart) || 0) - (Date.parse(p.tijd) || 0)) < 15 * 60_000,
    );
    if (!dubbel) {
      entries.push({
        soort: 'poging',
        tijd: Date.parse(p.tijd) || 0,
        poging: p,
      });
    }
  }

  entries.sort((a, b) => b.tijd - a.tijd);
  const totaal = entries.length;
  let klaarGezien = false;

  return entries.map((entry, idx) => {
    const seq = Math.max(1, totaal - idx);

    if (entry.soort === 'voorstel') {
      const v = entry.voorstel as VoorstelMetKeten;
      const meta = v.pakketMeta;
      const bron = bepaalBronMerk(v.voorbereider || '', 'passkey', lang, meta);
      const ag = bepaalAgentMerk(meta?.agent || 'antigravity', v.voorbereider || '', meta);
      const agBron = herkenUitrolAgent(v.voorbereider, meta);
      const isGoedgekeurd = v.status === 'goedgekeurd';
      const stIdx = isGoedgekeurd ? 5 : 4;
      const keten = normaliseerKetenDurenMs(v.ketenDurenMs);
      const { gitBranch, taakId } = leesMetaGitEnTaak(v, meta);
      const gevuldeKetenAantal = KETEN_STAGES.filter((k) => keten[k] !== null).length;
      const echtePct = isGoedgekeurd
        ? Math.max(58, Math.min(88, Math.round((Math.max(5, gevuldeKetenAantal) / KETEN_STAGES.length) * 100)))
        : Math.max(25, Math.min(57, Math.round(((gevuldeKetenAantal > 0 ? gevuldeKetenAantal : (v.voorcontrole ? 3.5 : 3)) / KETEN_STAGES.length) * 100)));
      const testsTxt =
        meta && typeof v.tests?.geslaagd === 'number'
          ? `${v.tests.geslaagd}/${(v.tests.geslaagd || 0) + (v.tests.mislukt || 0)} ${tr(lang, 'пройдено', 'geslaagd')}`
          : v.tests?.samenvatting || tr(lang, 'Перевірено передконтролем', 'Gecontroleerd bij voorcontrole');
      const riskTxt = v.voorcontrole
        ? v.voorcontrole.fouten > 0
          ? `${tr(lang, 'Критичний · помилок:', 'Kritiek · fouten:')} ${v.voorcontrole.fouten}`
          : v.voorcontrole.waarschuwingen > 0
            ? `${tr(lang, 'Помірний · попереджень:', 'Matig · waarschuwingen:')} ${v.voorcontrole.waarschuwingen}`
            : tr(lang, 'Низький · 0 зауважень', 'Laag · 0 opmerkingen')
        : tr(lang, 'Низький', 'Laag');
      const logMsg = tr(
        lang,
        `[voorcontrole] Пакет ${v.versie} (${v.bytes > 0 ? mb(v.bytes) : 'архів'}) підготовлено: ${v.voorbereider || 'GitHub'}`,
        `[voorcontrole] Pakket ${v.versie} (${v.bytes > 0 ? mb(v.bytes) : 'archief'}) voorbereid: ${v.voorbereider || 'GitHub'}`,
      );
      const stepTimes = [tijdKort(lang, v.aangemaaktOp), '', '', '', isGoedgekeurd && v.beslistOp ? tijdKort(lang, v.beslistOp) : '', '', '', ''];
      const stepDurs = bouwStepDursUitKeten(keten, {
        lang,
        foutIdx: v.voorcontrole?.ok === false ? 3 : undefined,
        wachtIdx: isGoedgekeurd ? undefined : 4,
        actiefIdx: isGoedgekeurd ? 5 : undefined,
      });
      return {
        id: `voorstel-${v.id}`,
        uitrolSleutel: `voorstel:${v.id}`,
        voorstelId: v.id,
        isRealServerItem: true,
        pakketBewaard: Boolean(v.pakketAanwezig),
        seq,
        version: v.versie || '—',
        kind: isGoedgekeurd ? 'bezig' : 'wacht',
        statusLabel: isGoedgekeurd
          ? tr(lang, 'Схвалено · у черзі', 'Goedgekeurd · in wachtrij')
          : tr(lang, 'Чекає Passkey', 'Wacht op Passkey'),
        stageIndex: stIdx,
        stageSub: isGoedgekeurd
          ? agBron
            ? tr(
                lang,
                `Схвалено · супроводжує ${agBron.naam}, очікує запуску служби встановлення`,
                `Goedgekeurd · begeleid door ${agBron.naam}, wacht op installatieservice`,
              )
            : tr(lang, 'Схвалено, очікує запуску служби встановлення', 'Goedgekeurd, wacht op installatieservice')
          : agBron
            ? meta?.delegatieNiveau === 'installeren'
              ? tr(
                  lang,
                  `Підготував і супроводжує ${agBron.naam} (делеговано встановлення) · очікує ключа доступу власника`,
                  `Voorbereid en begeleid door ${agBron.naam} (installatie gedelegeerd) · wacht op passkey van eigenaar`,
                )
              : tr(
                  lang,
                  `Підготував і супроводжує ${agBron.naam} · очікує схвалення ключем доступу власника`,
                  `Voorbereid en begeleid door ${agBron.naam} · wacht op goedkeuring met passkey`,
                )
            : tr(lang, 'Очікує схвалення ключем доступу власника', 'Wacht op goedkeuring met passkey'),
        pct: echtePct,
        source: bron.source,
        sourceBrand: bron.sourceBrand,
        ...(bron.sourceDetails ? { sourceDetails: bron.sourceDetails } : {}),
        method: 'Passkey',
        preparer: v.voorbereider || meta?.auteur || tr(lang, 'Власник', 'Eigenaar'),
        author: meta?.auteur || v.voorbereider || data.ik?.naam || 'Павло Тарасевич',
        agent: ag.agent,
        agentLabel: ag.agentLabel,
        approver: v.beslistDoor || '—',
        when: datum(lang, v.bijgewerktOp || v.aangemaaktOp),
        duration: tr(lang, 'чекає…', 'wacht…'),
        size: v.bytes > 0 ? mb(v.bytes) : '—',
        commit: (v.commit || meta?.commit || '').slice(0, 12) || '—',
        commitRemote: true,
        gitBranch,
        taakId,
        ketenDurenMs: keten,
        ketenDetailDurenMs: v.ketenDetailDurenMs,
        sha256: v.sha256 || '',
        tests: testsTxt,
        risk: riskTxt,
        summary: meta?.manifest?.beschrijving?.[lang]?.samenvatting || meta?.samenvatting || v.wijzigingen || '',
        stepTimes,
        stepDurs,
        failedAt: -1,
        abortedAt: -1,
        selectedStage: stIdx,
        note: v.wijzigingen || '',
        logLines: [
          {
            nr: 1,
            time: tijdKort(lang, v.aangemaaktOp),
            tag: 'voorcontrole',
            lvl: v.voorcontrole?.ok === false ? 'error' : 'ok',
            text: logMsg,
            rawText: logMsg,
          },
        ],
        resumable: Boolean(v.pakketAanwezig),
        expanded: false,
      };
    }

    if (entry.soort === 'poging') {
      const p = entry.poging;
      const oorzaak = pogingOorzaak(lang, p.code, p.redenBekend);
      const bewaardV = voorstellen.find((v) => (v.id === p.voorstelId || (p.versie && v.versie === p.versie)) && v.pakketAanwezig === true);
      const hervat = pogingActie(p) === 'hervatten' || Boolean(bewaardV);
      const stIdx = bepaalConveyorIndexVanPoging(p.etappe);
      const bron = bepaalBronMerk(p.voorbereider || '', 'passkey', lang, bewaardV?.pakketMeta);
      const ag = bepaalAgentMerk(bewaardV?.pakketMeta?.agent || 'antigravity', p.voorbereider || '', bewaardV?.pakketMeta);
      const pct = Math.max(5, Math.min(95, Number(p.procent || 0) || (stIdx + 1) * 12));
      const stepTimes = ['', '', '', '', '', '', '', ''];
      const pogingKeten = normaliseerKetenDurenMs((bewaardV as VoorstelMetKeten | undefined)?.ketenDurenMs);
      const { gitBranch: pogBranch, taakId: pogTaak } = leesMetaGitEnTaak(bewaardV, bewaardV?.pakketMeta);
      const stepDurs = bouwStepDursUitKeten(pogingKeten, { lang, afgebrokenIdx: stIdx });
      stepTimes[stIdx] = tijdKort(lang, p.tijd);
      const rawLine = `[${p.etappe || 'poging'}] ${oorzaak.waarom}`;
      return {
        id: `poging-${p.id}`,
        uitrolSleutel: `poging:${p.id}`,
        voorstelId: bewaardV?.id || p.voorstelId || '',
        isRealServerItem: true,
        pakketBewaard: Boolean(bewaardV?.pakketAanwezig),
        seq,
        version: p.versie || tr(lang, 'версія невідома', 'versie onbekend'),
        kind: 'afgebroken',
        statusLabel: `${tr(lang, 'Обрив', 'Afgebroken')} · ${pct}%`,
        stageIndex: stIdx,
        stageSub: oorzaak.waarom,
        pct,
        source: bron.source,
        sourceBrand: bron.sourceBrand,
        ...(bron.sourceDetails ? { sourceDetails: bron.sourceDetails } : {}),
        method: etappeTekst(lang, p.etappe),
        preparer: p.voorbereider || tr(lang, 'Власник', 'Eigenaar'),
        author: bewaardV?.pakketMeta?.auteur || p.voorbereider || data.ik?.naam || 'Павло Тарасевич',
        agent: ag.agent,
        agentLabel: ag.agentLabel,
        approver: '—',
        when: datum(lang, p.tijd),
        duration: '—',
        size: p.bytes > 0 ? mb(p.bytes) : '—',
        commit: (bewaardV?.commit || '').slice(0, 12) || '—',
        commitRemote: Boolean(bewaardV?.commit),
        gitBranch: pogBranch,
        taakId: pogTaak,
        ketenDurenMs: pogingKeten,
        sha256: bewaardV?.sha256 || '',
        tests: tr(lang, 'перевірку зупинено', 'controle gestopt'),
        risk: p.code || 'AFGEBROKEN',
        summary: oorzaak.waarom,
        stepTimes,
        stepDurs,
        failedAt: -1,
        abortedAt: stIdx,
        selectedStage: stIdx,
        note: oorzaak.waarom,
        logLines: [
          {
            nr: 1,
            time: tijdKort(lang, p.tijd),
            tag: 'stop',
            lvl: 'warn',
            text: rawLine,
            rawText: rawLine,
          },
        ],
        resumable: hervat,
        expanded: false,
      };
    }

    // soort === 'run'
    const r = entry.run as RunMetKeten;
    const v = voorstellen.find((x) => (r.voorstelId && x.id === r.voorstelId) || (r.versie && x.versie === r.versie)) as VoorstelMetKeten | undefined;
    const meta = v?.pakketMeta;
    const bron = bepaalBronMerk(r.voorbereider || v?.voorbereider || '', r.methode, lang, meta);
    const ag = bepaalAgentMerk(meta?.agent || 'antigravity', r.voorbereider || v?.voorbereider || '', meta);
    const stIdx = bepaalConveyorIndexVanRun(r);
    const isActieveVersie = r.staat === 'klaar' && (!klaarGezien && (!actieveVersie || r.versie === actieveVersie));
    if (r.staat === 'klaar') klaarGezien = true;

    let kind: RuntimeReleaseItem['kind'] = 'klaar';
    let statusLabel = tr(lang, 'На сайті зараз', 'Live op de site');
    if (r.staat === 'bezig') {
      kind = 'bezig';
      statusLabel = `${tr(lang, 'Триває', 'Bezig')} · ${Math.round(r.pct || 0)}%`;
    } else if (r.staat === 'klaar') {
      kind = 'klaar';
      statusLabel = isActieveVersie
        ? tr(lang, 'На сайті зараз', 'Live op de site')
        : tr(lang, 'Замінено новішим', 'Vervangen door nieuwere');
    } else if (r.staat === 'afgebroken') {
      kind = 'afgebroken';
      statusLabel = `${tr(lang, 'Перервано', 'Afgebroken')} · ${Math.round(r.pct || 0)}%`;
    } else {
      kind = 'mislukt';
      statusLabel = tr(lang, 'Помилка під час встановлення', 'Fout tijdens installatie');
    }

    const runKeten = normaliseerKetenDurenMs(r.ketenDurenMs || v?.ketenDurenMs);
    const metaRun = leesMetaGitEnTaak(r, meta);
    const metaV = leesMetaGitEnTaak(v, meta);
    const gitBranch = metaRun.gitBranch || metaV.gitBranch || null;
    const taakId = metaRun.taakId || metaV.taakId || null;

    const stepTimes = ['', '', '', '', '', '', '', ''];
    for (const s of r.stappen || []) {
      const idxMap =
        s.stap === 'ontvangen'
          ? 0
          : s.stap === 'kopie'
            ? 2
            : s.stap === 'echtheid' || s.stap === 'inhoud'
              ? 3
              : s.stap === 'installeren'
                ? 5
                : -1;
      if (idxMap >= 0 && s.tijd) {
        stepTimes[idxMap] = tijdKort(lang, s.tijd);
      }
    }
    if (r.staat === 'klaar' && r.geeindigd) {
      stepTimes[7] = tijdKort(lang, r.geeindigd);
    }
    const stepDurs = bouwStepDursUitKeten(runKeten, {
      lang,
      foutIdx: kind === 'mislukt' ? stIdx : undefined,
      afgebrokenIdx: kind === 'afgebroken' ? stIdx : undefined,
      actiefIdx: kind === 'bezig' ? stIdx : undefined,
    });

    const basisLogs: RuntimeLogRegel[] = [];
    if (r.reden) {
      const vertReden = vertaalRegel(r.reden, lang);
      basisLogs.push({
        nr: 1,
        time: tijdKort(lang, r.geeindigd || r.bijgewerkt || r.gestart),
        tag: tagUitLogTekst(r.reden),
        lvl: r.staat === 'klaar' ? 'ok' : 'error',
        text: vertReden.tekst,
        rawText: r.reden,
        vertaald: vertReden.vertaald,
      });
    }
    if (Array.isArray(r.context)) {
      r.context.forEach((regelTekst, cIdx) => {
        const vertCtx = vertaalRegel(regelTekst, lang);
        basisLogs.push({
          nr: cIdx + 2,
          time: tijdKort(lang, r.bijgewerkt || r.gestart),
          tag: tagUitLogTekst(regelTekst),
          lvl: /FOUT|ERROR/i.test(regelTekst) ? 'error' : 'info',
          text: vertCtx.tekst,
          rawText: regelTekst,
          vertaald: vertCtx.vertaald,
        });
      });
    }
    if (basisLogs.length === 0) {
      const defLine = (lang === 'uk' ? r.uk : r.nl) || tr(lang, `Випуск ${r.versie || r.id}`, `Release ${r.versie || r.id}`);
      basisLogs.push({
        nr: 1,
        time: tijdKort(lang, r.gestart),
        tag: 'installeer',
        lvl: r.staat === 'klaar' ? 'ok' : r.staat === 'mislukt' ? 'error' : 'info',
        text: defLine,
        rawText: defLine,
      });
    }

    const bewaardVoorstel = voorstellen.find(
      (x) => ((r.voorstelId && x.id === r.voorstelId) || (r.versie && x.versie === r.versie)) && x.pakketAanwezig === true,
    );

    const testsTxt =
      v && typeof v.tests?.geslaagd === 'number'
        ? `${v.tests.geslaagd}/${(v.tests.geslaagd || 0) + (v.tests.mislukt || 0)} ${tr(lang, 'пройдено', 'geslaagd')}`
        : v?.tests?.samenvatting || (r.staat === 'klaar' ? tr(lang, 'Перевірено', 'Gecontroleerd') : '—');
    const riskTxt = v?.voorcontrole
      ? v.voorcontrole.fouten > 0
        ? `${tr(lang, 'Критичний · помилок:', 'Kritiek · fouten:')} ${v.voorcontrole.fouten}`
        : v.voorcontrole.waarschuwingen > 0
          ? `${tr(lang, 'Помірний · попереджень:', 'Matig · waarschuwingen:')} ${v.voorcontrole.waarschuwingen}`
          : tr(lang, 'Низький · 0 зауважень', 'Laag · 0 opmerkingen')
      : tr(lang, 'Низький', 'Laag');

    const rawSub = isActieveVersie
      ? tr(lang, 'Активна версія на сервері', 'Actieve versie op de server')
      : (lang === 'uk' ? r.uk : r.nl) || (r.reden ? vertaalRegel(r.reden, lang).tekst : '');

    return {
      id: `run-${r.id}`,
      uitrolSleutel: `run:${r.id}`,
      rawRunId: r.id,
      voorstelId: bewaardVoorstel?.id || r.voorstelId || v?.id || '',
      isRealServerItem: true,
      pakketBewaard: Boolean(r.pakket?.bewaard || bewaardVoorstel?.pakketAanwezig),
      githubReleaseUrl: r.github?.url || '',
      seq,
      version: r.versie || r.release || '—',
      kind,
      statusLabel,
      stageIndex: stIdx,
      stageSub: rawSub,
      pct: r.staat === 'klaar' ? 100 : Math.max(0, Math.min(100, Math.round(r.pct || 0))),
      source: bron.source,
      sourceBrand: bron.sourceBrand,
      ...(bron.sourceDetails ? { sourceDetails: bron.sourceDetails } : {}),
      method: methodeTekst(lang, r.methode),
      preparer: r.voorbereider || v?.voorbereider || 'GitHub',
      author: meta?.auteur || r.voorbereider || data.ik?.naam || 'Павло Тарасевич',
      agent: ag.agent,
      agentLabel: ag.agentLabel,
      approver: r.goedgekeurdDoor || v?.beslistDoor || r.wie || data.ik?.naam || 'Павло Тарасевич',
      when: datum(lang, r.gestart),
      duration: runDuur(r, lang),
      size: (r.bytes || r.pakket?.grootte || v?.bytes || 0) > 0 ? mb(r.bytes || r.pakket?.grootte || v?.bytes || 0) : '—',
      commit: (r.commit || v?.commit || meta?.commit || '').slice(0, 12) || '—',
      commitRemote: Boolean(r.github?.url || r.commit),
      gitBranch,
      taakId,
      ketenDurenMs: runKeten,
      ketenDetailDurenMs: r.ketenDetailDurenMs || v?.ketenDetailDurenMs,
      logRegelsTotaal: Number(r.logRegels || 0),
      sha256: r.sha256 || r.pakket?.sha256 || v?.sha256 || '',
      tests: testsTxt,
      risk: riskTxt,
      summary:
        meta?.manifest?.beschrijving?.[lang]?.samenvatting ||
        meta?.samenvatting ||
        r.wijzigingen ||
        (lang === 'uk' ? r.uk : r.nl) ||
        '',
      stepTimes,
      stepDurs,
      failedAt: kind === 'mislukt' ? stIdx : -1,
      abortedAt: kind === 'afgebroken' ? stIdx : -1,
      selectedStage: stIdx,
      note: (lang === 'uk' ? r.uk : r.nl) || '',
      logLines: basisLogs,
      resumable: (r.staat === 'mislukt' || r.staat === 'afgebroken' || r.staat === 'geweigerd') && Boolean(bewaardVoorstel),
      expanded: false,
    };
  });
}

export async function haalRunVolledigLogboek(
  context: Record<string, unknown>,
  runId: string,
  eindTijd: string | undefined,
  lang: Lang,
  opties?: {
    signal?: AbortSignal;
    chunkSize?: number;
    totaalVerwacht?: number;
    onProgress?: (geladen: number, totaal: number, logLines: RuntimeLogRegel[]) => void;
  },
): Promise<{ logLines: RuntimeLogRegel[]; stepTimes?: Record<string, string>; stepDurs?: Record<string, string>; volledig: boolean }> {
  const signal = opties?.signal;
  const profiel = berekenAdaptiefProfiel(leesToestelNetwerkSignalen());
  const limiet = Math.max(120, Math.min(2000, Number(opties?.chunkSize || profiel.logChunkSize || 2000)));
  const maxChunks = Math.max(40, Math.min(500, Math.ceil(100_000 / limiet)));
  const alle: Regel[] = [];
  const geconverteerd: RuntimeLogRegel[] = [];
  let cursor = -1;
  let totaalVerwacht = Math.max(0, Math.trunc(Number(opties?.totaalVerwacht || 0)));
  let laatsteProgressMs = 0;

  for (let i = 0; i < maxChunks; i++) {
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    const r = (
      await api.post(
        '/api/owner/uitrol/run/regels',
        { ...context, id: runId, na: cursor, limiet },
        { signal, achtergrond: true },
      )
    ).data as {
      regels?: Regel[];
    };
    const chunk = r?.regels ?? [];
    if (!chunk.length) break;
    cursor = chunk[chunk.length - 1].nr;
    for (let k = 0; k < chunk.length; k++) alle.push(chunk[k]);
    if (alle.length > totaalVerwacht) totaalVerwacht = alle.length;

    const part = converteerServerRegels(chunk, lang);
    for (let k = 0; k < part.length; k++) geconverteerd.push(part[k]);

    const nuMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (opties?.onProgress && (i === 0 || nuMs - laatsteProgressMs >= 180)) {
      laatsteProgressMs = nuMs;
      opties.onProgress(geconverteerd.length, Math.max(totaalVerwacht, geconverteerd.length), geconverteerd);
    }

    if (chunk.length < limiet) break;
    await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
  }

  const subT = subTijden(alle, eindTijd);
  const stepDurs: Record<string, string> = {};
  const stepTimes: Record<string, string> = {};
  for (const [k, info] of Object.entries(subT)) {
    if (info.tijd) stepTimes[k] = tijdKort(lang, info.tijd);
    if (info.duurMs !== null) stepDurs[k] = formateerKetenDuur(info.duurMs, lang);
  }
  return {
    logLines: geconverteerd,
    stepTimes,
    stepDurs,
    volledig: true,
  };
}

export const uitrolOpmerkingenApi = {
  async lijst(context: Record<string, unknown>, uitrolSleutel: string, opties?: { signal?: AbortSignal }) {
    return (
      await api.post(
        '/api/owner/uitrol/opmerkingen/lijst',
        {
          ...context,
          uitrolSleutel,
        },
        { signal: opties?.signal, achtergrond: true },
      )
    ).data as {
      uitrolSleutel: string;
      opmerkingen: UitrolOpmerking[];
      instellingen: UitrolDiscussieInstellingen;
      concept: string;
    };
  },

  async plaatsen(
    context: Record<string, unknown>,
    payload: {
      uitrolSleutel: string;
      versie: string;
      tekst: string;
      toon: UitrolToon;
      antwoordOpId?: string | null;
      citaatTekst?: string;
      bijlagen?: unknown[];
      takenlijst?: unknown;
      rijkeStaat?: Record<string, unknown>;
      geplandVoor?: string | null;
    },
  ) {
    return (await api.post('/api/owner/uitrol/opmerkingen/plaatsen', { ...context, ...payload })).data as {
      opmerking: UitrolOpmerking | null;
      frequentieWaarschuwing: boolean;
    };
  },

  async bewerken(context: Record<string, unknown>, opmerkingId: string, tekst: string, toon?: UitrolToon) {
    return (
      await api.post('/api/owner/uitrol/opmerkingen/bewerken', {
        ...context,
        opmerkingId,
        tekst,
        toon,
      })
    ).data as { opmerking: UitrolOpmerking | null };
  },

  async versies(context: Record<string, unknown>, opmerkingId: string) {
    return (await api.post('/api/owner/uitrol/opmerkingen/versies', { ...context, opmerkingId })).data as {
      opmerkingId: string;
      vorigeVersies: UitrolOpmerkingVersie[];
    };
  },

  async verwijderen(context: Record<string, unknown>, opmerkingId: string) {
    return (await api.post('/api/owner/uitrol/opmerkingen/verwijderen', { ...context, opmerkingId })).data as {
      verwijderd: boolean;
    };
  },

  async vastzetten(context: Record<string, unknown>, opmerkingId: string, vastgezet: boolean) {
    return (await api.post('/api/owner/uitrol/opmerkingen/vastzetten', { ...context, opmerkingId, vastgezet })).data;
  },

  async reactie(context: Record<string, unknown>, opmerkingId: string, emoji: string) {
    return (await api.post('/api/owner/uitrol/opmerkingen/reactie', { ...context, opmerkingId, emoji })).data;
  },

  async gelezen(context: Record<string, unknown>, opmerkingIds: string[]) {
    if (!opmerkingIds.length) return { gemarkeerd: 0 };
    return (await api.post('/api/owner/uitrol/opmerkingen/gelezen', { ...context, opmerkingIds })).data;
  },

  async gelezenExport(context: Record<string, unknown>, opmerkingId: string) {
    return (
      await api.post('/api/owner/uitrol/opmerkingen/gelezen-export', {
        ...context,
        opmerkingId,
      })
    ).data as OndertekendLeesBewijs;
  },

  async aanwezigheid(context: Record<string, unknown>, uitrolSleutel: string, aanHetTypen: boolean) {
    return (
      await api.post('/api/owner/uitrol/opmerkingen/aanwezigheid', {
        ...context,
        uitrolSleutel,
        aanHetTypen,
      })
    ).data;
  },

  async concept(context: Record<string, unknown>, uitrolSleutel: string, tekst: string) {
    return (
      await api.post('/api/owner/uitrol/opmerkingen/concept', {
        ...context,
        uitrolSleutel,
        tekst,
      })
    ).data;
  },

  async moderatie(context: Record<string, unknown>, payload: Record<string, unknown>) {
    return (await api.post('/api/owner/uitrol/opmerkingen/moderatie', { ...context, ...payload })).data;
  },

  async exporteren(context: Record<string, unknown>, payload: Record<string, unknown>) {
    return (await api.post('/api/owner/uitrol/opmerkingen/exporteren', { ...context, ...payload })).data;
  },

  async herschrijven(context: Record<string, unknown>, payload: { tekst: string; taal: 'uk' | 'nl' }) {
    return (await api.post('/api/owner/uitrol/opmerkingen/herschrijven', { ...context, ...payload })).data as {
      ok: boolean;
      code?: string;
      tekst?: string;
      aanbieder?: string;
      bericht?: { uk: string; nl: string };
    };
  },

  async geheimTonen(context: Record<string, unknown>, opmerkingId: string, bijlageId: string) {
    return (
      await api.post('/api/owner/uitrol/opmerkingen/geheim-tonen', {
        ...context,
        opmerkingId,
        bijlageId,
      })
    ).data as { waarde: string; ttlSeconden: number };
  },

  async verkennenLijst(context: Record<string, unknown>, opties?: { signal?: AbortSignal }) {
    return (
      await api.post('/api/owner/uitrol/opmerkingen/verkennen', { ...context }, { signal: opties?.signal, achtergrond: true })
    ).data as {
      artefacten: UitrolVerkennenArtefact[];
    };
  },

  async verkennenAanpassen(context: Record<string, unknown>, sleutel: string, uitrolSleutel: string, opties?: { signal?: AbortSignal }) {
    return (
      await api.post(
        '/api/owner/uitrol/opmerkingen/verkennen-aanpassen',
        {
          ...context,
          sleutel,
          uitrolSleutel,
        },
        { signal: opties?.signal },
      )
    ).data as { ok: boolean; aanpassingenTeller: number };
  },

  async verkennenOpslaan(
    context: Record<string, unknown>,
    payload: {
      sleutel?: string;
      soort?: string;
      titelUk: string;
      titelNl?: string;
      samenvattingUk?: string;
      samenvattingNl?: string;
      inhoud: string;
      doelVersie?: string;
      etiketten?: string[];
    },
    opties?: { signal?: AbortSignal },
  ) {
    return (
      await api.post(
        '/api/owner/uitrol/opmerkingen/verkennen-opslaan',
        {
          ...context,
          ...payload,
        },
        { signal: opties?.signal },
      )
    ).data as { ok: boolean; artefact: UitrolVerkennenArtefact };
  },

  async verkennenVerwijderen(
    context: Record<string, unknown>,
    payload: { id?: string; sleutel?: string; key?: string },
    opties?: { signal?: AbortSignal },
  ) {
    return (
      await api.post(
        '/api/owner/uitrol/opmerkingen/verkennen-verwijderen',
        {
          ...context,
          ...payload,
        },
        { signal: opties?.signal },
      )
    ).data as { ok: boolean; id: string; sleutel: string; verwijderdOp: string; bericht: { uk: string; nl: string } };
  },
};

export const wachtrijApi = {
  async stand(context: Record<string, unknown>, opties?: { signal?: AbortSignal }) {
    return (
      await api.post('/api/owner/uitrol/wachtrij/stand', { ...context }, { signal: opties?.signal, achtergrond: true })
    ).data as WachtrijStandAntwoord;
  },

  async instellen(
    context: Record<string, unknown>,
    payload: Record<string, unknown>,
    opties?: { signal?: AbortSignal },
  ) {
    return (
      await api.post('/api/owner/uitrol/wachtrij/instellen', { ...context, ...payload }, { signal: opties?.signal })
    ).data as WachtrijStandAntwoord & { bericht?: { uk: string; nl: string } };
  },
};
