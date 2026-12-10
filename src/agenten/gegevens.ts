// Gegevens voor /agents. Gedeelde singleton-pollers / SWR-caches per (ruimte, filterKey), nooit dubbele verzoeken
// bij herhaald mounten of wisselen tussen secties; rustig op de achtergrond (60 s / 30 s) en gepauzeerd bij verborgen/ingeklapt tabblad.
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { api } from '../platform/client';
import { maakGedeeldePoller, sessionBody, standaardAgentenService } from '../agenten-gegevens';
import { CANONICAL_AUTH_CHANGE } from '../canoniek-gebeurtenissen';
import { weergaveAccountNu } from '../gedeelde-voorkeuren';
import { huidigeRuimte, RUIMTE_WISSEL_GEBEURTENIS } from '../tech/ruimtes/ruimte-signaal';
import type { LogoKind } from '../mcp-ui';
import { ruimteOf, type AiRuimte } from '../../shared/ai-ruimte';
import { agentSlugUitNaam } from '../../shared/markering-agenten';
import type { AgentSlug } from '../../shared/connector-v2/agenten';
import type { AgentToegangDiagnose } from '../../shared/ai-toegang-diagnose';
import { isRechtFout } from './fouten';

export type OauthVerbinding = { id: string; clientId: string; clientName: string; scope: string; createdAt: number; lastUsedAt: number | null; expiresAt: number | null; accessExpiresAt: number | null; revokedAt: number | null; status: 'active' | 'revoked' | 'expired'; ruimte?: AiRuimte };
export type Losgekoppeld = { id: string; name: string; platform: string | null; version: string | null; createdAt: number | null; revokedAt: number | null; lastSeenAt: number | null; reason: string; pairingId: string | null };
export type Overzicht = { oauth: OauthVerbinding[]; losgekoppeld: Losgekoppeld[]; toestemmingen: Record<string, { actief: number; altijd: number; eersteEinde: number | null }>; mcpUrl: string; now: number };
/** TERMIJN-001: expiresAt null = «Завжди» (zonder einde, tot intrekken of «Стоп»). */
export function tokenLevend(t: { revokedAt?: string | null; expiresAt?: string | null }, nu = Date.now()): boolean {
  return !t.revokedAt && (t.expiresAt === null || (isoMs(t.expiresAt) ?? 0) > nu);
}
export type DeurToken = { id: string; name: string; prefix: string; scopes?: string[] | string | null; createdAt: string; expiresAt: string | null; revokedAt: string; calls: number; lastSeenAt: string; ruimte?: AiRuimte };
/** Alleen de rijen van één ruimte (shared/ai-ruimte.ts): de accountruimte toont nooit technische verbindingen, en omgekeerd. */
export const inRuimte = <T extends { ruimte?: unknown }>(lijst: readonly T[] | null | undefined, ruimte: AiRuimte): T[] => (lijst ?? []).filter((x) => ruimteOf(x.ruimte) === ruimte);
export type JournaalItem = {
  id: string; at: number; actie: string; soort: string; resultaat: string;
  onderwerp: { id: string; naam: string; soort: 'apparaat' | 'ai' | 'token'; platform: string | null } | null;
  details: Record<string, unknown>; ipHash: string | null; apparaat: string | null; dienst: string | null;
};

const RUSTIG_MS = 60_000;
const RUSTIG_TTL_MS = 30_000;
const JOURNAAL_MS = 30_000;
const JOURNAAL_TTL_MS = 20_000;
const JOURNAAL_MAX_ITEMS = 500;
const noopSubscribe = () => () => undefined;

type Poller<T> = ReturnType<typeof maakGedeeldePoller<T>>;
type DeurTokensData = { tokens: DeurToken[]; rechten: Record<string, boolean>; catalogus: Array<{ id: string; uk: string; nl: string; group?: string }>; bestand: string };

const overzichtPollers = new Map<string, Poller<Overzicht>>();
const v2OverzichtPollers = new Map<string, Poller<V2OverzichtData>>();
const deurTokensPollers = new Map<string, Poller<DeurTokensData>>();

const contextLuisteraars = new Set<() => void>();
let contextTik = 0;
let geluisterdOpWindow: unknown = null;
const bijContextWissel = () => { resetAgentenGegevensCache(); };
function zorgContextLuisteraars() {
  if (typeof window === 'undefined' || geluisterdOpWindow === window) return;
  geluisterdOpWindow = window;
  window.addEventListener(RUIMTE_WISSEL_GEBEURTENIS, bijContextWissel);
  window.addEventListener(CANONICAL_AUTH_CHANGE, bijContextWissel);
}
if (typeof window !== 'undefined') zorgContextLuisteraars();
const abonneerContext = (f: () => void) => {
  zorgContextLuisteraars();
  contextLuisteraars.add(f);
  return () => { contextLuisteraars.delete(f); };
};
const geefContextTik = () => contextTik;

function cacheSleutel(ruimte?: string, filterKey = ''): string {
  const dienst = standaardAgentenService();
  const ownerUserId = weergaveAccountNu() || 'anon';
  const r = ruimte || huidigeRuimte();
  return `${dienst}:${ownerUserId}:${r}${filterKey ? `:${filterKey}` : ''}`;
}

function haalOfMaakPoller<T>(kaart: Map<string, Poller<T>>, sleutel: string, laadFn: () => Promise<T>, interval = RUSTIG_MS, ttlMs = RUSTIG_TTL_MS): Poller<T> {
  zorgContextLuisteraars();
  let p = kaart.get(sleutel);
  if (!p) {
    p = maakGedeeldePoller<T>(laadFn, interval, { ttlMs });
    kaart.set(sleutel, p);
  }
  return p;
}

function useGedeeldRustig<T>(kaart: Map<string, Poller<T>>, ruimte: string | undefined, filterKey: string, laadFn: () => Promise<T>, opties?: { actief?: boolean }) {
  useSyncExternalStore(abonneerContext, geefContextTik, geefContextTik);
  const actief = opties?.actief !== false;
  const p = haalOfMaakPoller(kaart, cacheSleutel(ruimte, filterKey), laadFn);
  useSyncExternalStore(actief ? p.subscribe : noopSubscribe, p.versie, p.versie);
  const laad = useCallback(async () => p.laad(), [p]);
  return { data: p.get(), fout: p.fout(), laad };
}

export const useOverzicht = (opties?: { actief?: boolean; ruimte?: string }) =>
  useGedeeldRustig<Overzicht>(
    overzichtPollers,
    opties?.ruimte,
    '',
    async () => (await api.post('/api/owner/agents/overzicht', sessionBody())).data as Overzicht,
    opties,
  );

/** De stand van connector v2 per agent (zelfde verzoek als «Конектори» en de pagina van één agent): voor de ingangen op het overzicht. */
export const useV2Overzicht = (opties?: { actief?: boolean; ruimte?: string }) =>
  useGedeeldRustig<V2OverzichtData>(
    v2OverzichtPollers,
    opties?.ruimte,
    '',
    async () => (await api.post('/api/owner/connector-v2/overzicht', sessionBody())).data as V2OverzichtData,
    opties,
  );
export type V2OverzichtData = { agenten: Array<{ slug: AgentSlug; koppelingen: unknown[]; erfenis?: unknown[]; deur?: unknown[] | null; voorkeur: { herverbinden: boolean } | null; diagnose?: AgentToegangDiagnose }>; poort?: { ruimte: AiRuimte; stand: string; code: string | null } };

export function useDeurTokens(opties?: { actief?: boolean; ruimte?: string }) {
  return useGedeeldRustig<DeurTokensData>(
    deurTokensPollers,
    opties?.ruimte,
    '',
    async () => {
      const [r, t] = await Promise.all([api.post('/api/mcp/permissions', sessionBody()), api.post('/api/mcp/tokens/list', sessionBody())]);
      return { tokens: (t.data?.tokens ?? []) as DeurToken[], rechten: r.data?.permissions ?? {}, catalogus: r.data?.catalog ?? [], bestand: String(r.data?.file || '') };
    },
    opties,
  );
}

type JournaalBron = {
  items: JournaalItem[] | null;
  volgende: string | null;
  fout: unknown;
  bezig: boolean;
  laatstOp: number;
  versie: number;
  generatie: number;
  timer: number | undefined;
  inFlight: Promise<void> | null;
  luisteraars: Set<() => void>;
  actieveAbonnees: number;
  laad: (voor?: string, forceer?: boolean) => Promise<void>;
  meld: () => void;
  startTimer: () => void;
  stopTimer: () => void;
};

const journaalBronnen = new Map<string, JournaalBron>();

function mergeDeltaJournaal(oud: JournaalItem[] | null, nieuw: JournaalItem[]): JournaalItem[] {
  if (!oud || oud.length === 0) return nieuw.slice(0, JOURNAAL_MAX_ITEMS);
  const nieuwIds = new Set(nieuw.map((x) => x.id));
  const oudsteNieuwAt = nieuw.length > 0 ? nieuw[nieuw.length - 1].at : 0;
  // Bewaar reeds ingeladen oudere pagina's onder de nieuwste 100 zonder duplicaten.
  const staart = oud.filter((x) => !nieuwIds.has(x.id) && (nieuw.length < 100 || x.at <= oudsteNieuwAt));
  return [...nieuw, ...staart].slice(0, JOURNAAL_MAX_ITEMS);
}

function haalJournaalBron(soort: string, onderwerp: string, ruimte?: string, gevraagdeLimiet?: number): JournaalBron {
  zorgContextLuisteraars();
  const limiet = Math.min(100, Math.max(100, Number(gevraagdeLimiet) || 100));
  const sleutel = cacheSleutel(ruimte, `j:${soort}|${onderwerp}`);
  const bestaand = journaalBronnen.get(sleutel);
  if (bestaand) return bestaand;
  const bron: JournaalBron = {
    items: null,
    volgende: null,
    fout: null,
    bezig: false,
    laatstOp: 0,
    versie: 0,
    generatie: 0,
    timer: undefined,
    inFlight: null,
    luisteraars: new Set(),
    actieveAbonnees: 0,
    meld() {
      bron.versie += 1;
      for (const f of bron.luisteraars) f();
    },
    async laad(voor?: string, forceer = false) {
      if (!voor && bron.inFlight) return bron.inFlight;
      if (!voor && !forceer && bron.items !== null && !bron.fout && Date.now() - bron.laatstOp < 2_000) {
        return;
      }
      const gen = bron.generatie;
      const p = (async () => {
        bron.bezig = true;
        bron.meld();
        try {
          // Superset limit=100 zodat Overzicht (slice 0..10) en Journaal éénzelfde verzoek en cache delen.
          const r = await api.post('/api/owner/agents/journaal', { ...sessionBody(), soort, onderwerp, limit: limiet, ...(voor ? { voor } : {}) });
          if (gen !== bron.generatie) return;
          const lijst = (r.data?.items ?? []) as JournaalItem[];
          if (voor && bron.items) {
            bron.items = [...bron.items, ...lijst.filter((x) => !bron.items!.some((o) => o.id === x.id))].slice(0, JOURNAAL_MAX_ITEMS);
            bron.volgende = r.data?.nextCursor ?? null;
          } else {
            const hadItems = bron.items !== null && bron.items.length > 0;
            bron.items = mergeDeltaJournaal(bron.items, lijst);
            if (!hadItems || bron.volgende === null) bron.volgende = r.data?.nextCursor ?? null;
          }
          bron.fout = null;
          bron.laatstOp = Date.now();
        } catch (e) {
          if (gen !== bron.generatie) return;
          bron.fout = e;
          if (isRechtFout(e)) {
            bron.items = bron.items ?? [];
            bron.stopTimer();
          }
        } finally {
          if (gen === bron.generatie) {
            bron.bezig = false;
            if (!voor) bron.inFlight = null;
            bron.meld();
          }
        }
      })();
      if (!voor) bron.inFlight = p;
      return p;
    },
    startTimer() {
      if (bron.timer !== undefined || typeof window === 'undefined') return;
      const tick = () => {
        if (typeof document !== 'undefined' && document.hidden) return;
        if (isRechtFout(bron.fout)) return;
        if (Date.now() - bron.laatstOp < JOURNAAL_TTL_MS) return;
        void bron.laad(undefined, true);
      };
      const zichtbaar = () => {
        if (typeof document !== 'undefined' && !document.hidden && Date.now() - bron.laatstOp >= JOURNAAL_TTL_MS && !isRechtFout(bron.fout)) {
          void bron.laad(undefined, true);
        }
      };
      bron.timer = window.setInterval(tick, JOURNAAL_MS);
      if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', zichtbaar);
        (bron as JournaalBron & { _vis?: () => void })._vis = zichtbaar;
      }
    },
    stopTimer() {
      if (bron.timer !== undefined && typeof window !== 'undefined') {
        window.clearInterval(bron.timer);
        bron.timer = undefined;
      }
      const vis = (bron as JournaalBron & { _vis?: () => void })._vis;
      if (vis && typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', vis);
        delete (bron as JournaalBron & { _vis?: () => void })._vis;
      }
    },
  };
  journaalBronnen.set(sleutel, bron);
  return bron;
}

export function useJournaal(filter: { soort: string; onderwerp: string; limit?: number; ruimte?: string }, actief: boolean, versie: number) {
  useSyncExternalStore(abonneerContext, geefContextTik, geefContextTik);
  const bron = haalJournaalBron(filter.soort, filter.onderwerp, filter.ruimte, filter.limit);
  const [, setTik] = useState(0);
  const prevBronRef = useRef<JournaalBron>(bron);
  const prevVersieRef = useRef<number>(versie);
  if (prevBronRef.current !== bron) {
    prevBronRef.current = bron;
    prevVersieRef.current = versie;
  }

  useEffect(() => {
    const f = () => setTik((n) => n + 1);
    bron.luisteraars.add(f);
    return () => { bron.luisteraars.delete(f); };
  }, [bron]);

  useEffect(() => {
    if (!actief) return undefined;
    bron.actieveAbonnees += 1;
    if (bron.actieveAbonnees === 1) bron.startTimer();
    const versieGewijzigd = versie > prevVersieRef.current;
    prevVersieRef.current = versie;
    const verlopen = bron.items === null || Date.now() - bron.laatstOp >= JOURNAAL_TTL_MS;
    if ((versieGewijzigd || verlopen) && !isRechtFout(bron.fout)) {
      void bron.laad(undefined, versieGewijzigd);
    }
    return () => {
      bron.actieveAbonnees = Math.max(0, bron.actieveAbonnees - 1);
      if (bron.actieveAbonnees === 0) bron.stopTimer();
    };
  }, [bron, actief, versie]);

  const laad = useCallback(async (voor?: string) => bron.laad(voor, true), [bron]);
  return { items: bron.items, volgende: bron.volgende, fout: bron.fout, bezig: bron.bezig, laad };
}

/** Voor tests en ruimte-/sessiewissels: wis alle gedeelde agent/journaal-caches en stop actieve pollers/timers. */
export function resetAgentenGegevensCache(): void {
  for (const p of overzichtPollers.values()) p.stop();
  overzichtPollers.clear();
  for (const p of v2OverzichtPollers.values()) p.stop();
  v2OverzichtPollers.clear();
  for (const p of deurTokensPollers.values()) p.stop();
  deurTokensPollers.clear();
  for (const b of journaalBronnen.values()) {
    b.generatie += 1;
    b.stopTimer();
    b.inFlight = null;
    b.bezig = false;
  }
  journaalBronnen.clear();
  contextTik += 1;
  for (const f of contextLuisteraars) f();
}

/** HUB-02: ÉÉN teller «ШІ підключено» voor overzicht, tabrij en connectors: het aantal VERSCHILLENDE AI-clients met een actieve
 * verbinding (Claude ×3 + een token van Claude = 1), niet het aantal grants + tokens. */
export function aiTeller(
  oauth: readonly { clientName: string; status?: string }[] | null | undefined,
  tokens: readonly { name: string; revokedAt?: string | null; expiresAt?: string | null }[] | null | undefined = [],
  nu = Date.now(),
  v2Agenten?: V2OverzichtData['agenten'] | null,
): number {
  const sleutel = (naam: string) => { const k = aiLogo(naam); return k === 'aiclient' ? `naam:${naam.trim().toLowerCase()}` : k; };
  const s = new Set<string>();
  for (const g of oauth ?? []) if (g.status === undefined || g.status === 'active') s.add(sleutel(g.clientName));
  for (const t of tokens ?? []) if (tokenLevend(t, nu) && aiLogo(t.name) !== 'aiclient') s.add(sleutel(t.name));
  for (const a of v2Agenten ?? []) {
    if ((Array.isArray(a.koppelingen) && a.koppelingen.length > 0) || (Array.isArray(a.deur) && a.deur.length > 0)) {
      s.add(sleutel(a.slug));
    }
  }
  return s.size;
}

/**
 * Merkteken voor een AI-client op naam (Claude, Grok, Cursor, ChatGPT, Gemini, Copilot…); onbekend = generiek. Dezelfde naamregel
 * als de logo's en de markering (shared/markering-agenten.ts), zodat Gemini en Copilot geen «pseudo-logo» (sterretje) meer krijgen
 * maar hun merk uit het ene register (src/merk). De sleutels zijn die van het merkregister (`gpt` heet daar 'openai' als alias).
 */
const LOGO_PER_SLUG: Readonly<Record<AgentSlug, LogoKind>> = Object.freeze({
  claude: 'claude', gpt: 'openai', codex: 'codex', grok: 'grok', gemini: 'gemini', copilot: 'copilot', cursor: 'cursor',
  antigravity: 'antigravity', autoclaw: 'autoclaw', windsurf: 'windsurf', cline: 'cline', devin: 'devin', opencode: 'opencode', mscopilot: 'mscopilot', zcode: 'zcode',
});
export function aiLogo(naam: string): LogoKind {
  const slug = agentSlugUitNaam(naam);
  return slug ? LOGO_PER_SLUG[slug] : 'aiclient';
}
const EIGENAAR_PER_SLUG: Readonly<Record<AgentSlug, string>> = Object.freeze({
  claude: 'Anthropic', gpt: 'OpenAI', codex: 'OpenAI', grok: 'xAI', gemini: 'Google', copilot: 'GitHub / Microsoft', cursor: 'Anysphere',
  antigravity: 'Google DeepMind', autoclaw: 'Z.ai (Zhipu AI)', windsurf: 'Windsurf (Codeium)', cline: 'Cline', devin: 'Cognition', opencode: 'OpenCode', mscopilot: 'Microsoft', zcode: 'Z.ai (ZCode)',
});
export function aiEigenaar(naam: string): string {
  const slug = agentSlugUitNaam(naam);
  return slug ? EIGENAAR_PER_SLUG[slug] : '';
}
export const isoMs = (v: string | null | undefined) => { if (!v) return null; const t = new Date(v).getTime(); return Number.isNaN(t) ? null : t; };
