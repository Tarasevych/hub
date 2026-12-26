// Gezamenlijk lezen van de zichtbare functievlaggen. Geen beheermogelijkheden of rechten.
// Dit bestand is openbaar. Het technische beheervenster gebruikt dezelfde cache via zijn verwijzer.
// Let op: geen module-top-level imports van canoniek-navigatie/tab-context (die vragen window.__TSV_CANONICAL_SERVICE__),
// zodat geïsoleerde Node-tests deze module veilig zonder volledige browseromgeving kunnen laden.
import { useEffect, useState } from 'react';
import type { Uitkomst } from '../shared/vlaggen';

let cache: Map<string, Uitkomst> | null = null;
let bezig: Promise<Map<string, Uitkomst>> | null = null;
let gebruikerId: string | null | undefined = undefined;
let laatsteFetchOp = 0;
let vlagEpoch = 0;
const TTL_MS = 30_000;
const luisteraars = new Set<() => void>();

const meldLuisteraars = () => {
  luisteraars.forEach((f) => {
    try { f(); } catch { /* luisteraarfout isoleren */ }
  });
};

export function abonneerVlaggen(fn: () => void): () => void {
  luisteraars.add(fn);
  return () => { luisteraars.delete(fn); };
}

function wisVlagOpslag(): void {
  try {
    if (typeof sessionStorage === 'undefined') return;
    const sleutels: string[] = [];
    for (let i = 0; i < sessionStorage.length; i++) {
      const k = sessionStorage.key(i);
      if (k && k.startsWith('mr-vlag:')) sleutels.push(k);
    }
    for (const k of sleutels) sessionStorage.removeItem(k);
  } catch { /* поза оглядачем або сховище недоступне */ }
}

function schrijfVlagOpslag(m: Map<string, Uitkomst>): void {
  try {
    if (typeof sessionStorage === 'undefined') return;
    for (const [k, u] of m) {
      sessionStorage.setItem(`mr-vlag:${k}`, u.value ? '1' : '0');
    }
  } catch { /* поза оглядачем або сховище недоступне */ }
}

function stuurVernieuwdEvent(m?: Map<string, Uitkomst>): void {
  wisVlagOpslag();
  if (m && m.size > 0) schrijfVlagOpslag(m);
  try { window.dispatchEvent(new CustomEvent('mr:vlaggen-vernieuwd', { detail: { intern: true } })); } catch { /* поза оглядачем */ }
}

function flagsEqual(a: Map<string, Uitkomst> | null, b: Map<string, Uitkomst>): boolean {
  if (!a || a.size !== b.size) return false;
  for (const [k, v] of b) {
    const prev = a.get(k);
    if (!prev || prev.value !== v.value) return false;
  }
  return true;
}

function normaliseerVlaggen(items: unknown): Map<string, Uitkomst> | null {
  if (Array.isArray(items)) {
    const m = new Map<string, Uitkomst>();
    for (const raw of items) {
      if (!raw || typeof raw !== 'object') continue;
      const x = raw as Partial<Uitkomst>;
      if (typeof x.key !== 'string' || !x.key) continue;
      const val = x.value === true;
      m.set(x.key, {
        key: x.key,
        value: val,
        variant: x.variant === 'aan' || x.variant === 'uit' ? x.variant : (val ? 'aan' : 'uit'),
        reason: x.reason || (val ? 'STATIC' : 'DISABLED'),
        ...(x.errorCode ? { errorCode: x.errorCode } : {}),
        ...(x.metadata ? { metadata: x.metadata } : {}),
      });
    }
    return m;
  }
  if (items && typeof items === 'object') {
    const m = new Map<string, Uitkomst>();
    for (const [k, raw] of Object.entries(items as Record<string, unknown>)) {
      if (!k) continue;
      if (typeof raw === 'boolean') {
        m.set(k, { key: k, value: raw, variant: raw ? 'aan' : 'uit', reason: raw ? 'STATIC' : 'DISABLED' });
      } else if (raw && typeof raw === 'object' && 'value' in raw) {
        const x = raw as Partial<Uitkomst>;
        const val = x.value === true;
        m.set(k, {
          key: k,
          value: val,
          variant: x.variant === 'aan' || x.variant === 'uit' ? x.variant : (val ? 'aan' : 'uit'),
          reason: x.reason || (val ? 'STATIC' : 'DISABLED'),
          ...(x.errorCode ? { errorCode: x.errorCode } : {}),
          ...(x.metadata ? { metadata: x.metadata } : {}),
        });
      }
    }
    return m;
  }
  return null;
}

export const geenSessieVerwacht = (pad: string, hint: string | undefined): boolean =>
  hint === 'out' || (/^\/toegang\/?$/.test(pad) && hint !== 'known');

async function vlagContextOphalen(): Promise<{
  uitgeschakeld: boolean;
  lichaam: { service: string; tabContext: string; sourceOrigin: string };
}> {
  if (gebruikerId === null) {
    return { uitgeschakeld: true, lichaam: { service: 'hub', tabContext: '', sourceOrigin: '' } };
  }
  let hint: 'known' | 'out' | '' = '';
  let tabContext = '';
  let service = 'hub';
  let origin = '';
  if (typeof window !== 'undefined') {
    const presSession = (window as unknown as { __TSV_PRESENTATION__?: { session?: string } }).__TSV_PRESENTATION__?.session;
    try {
      const { ecosystemSessionHint, ecosystemTabContext } = await import('./tab-context');
      hint = ecosystemSessionHint();
      tabContext = ecosystemTabContext();
      if (presSession === 'out' && hint !== 'known') {
        return { uitgeschakeld: true, lichaam: { service, tabContext, sourceOrigin: origin } };
      }
      if (gebruikerId === undefined && typeof location !== 'undefined' && geenSessieVerwacht(location.pathname, hint)) {
        return { uitgeschakeld: true, lichaam: { service, tabContext, sourceOrigin: origin } };
      }
    } catch {
      if (presSession === 'out') {
        return { uitgeschakeld: true, lichaam: { service, tabContext, sourceOrigin: origin } };
      }
    }
    try {
      if ((window as unknown as { __TSV_CANONICAL_SERVICE__?: unknown }).__TSV_CANONICAL_SERVICE__) {
        const { sessieDienst } = await import('./canoniek-navigatie');
        service = sessieDienst();
      }
    } catch { /* fallback hub */ }
    try {
      origin = typeof location !== 'undefined' ? location.origin : '';
    } catch { origin = ''; }
  }
  return { uitgeschakeld: false, lichaam: { service, tabContext, sourceOrigin: origin } };
}

/**
 * Hydrateert de centrale vlagcache synchroon vanuit /api/owner/session/bootstrap of /api/flags.
 * Emiteert `mr:vlaggen-vernieuwd` en wist `mr-vlag:*` ALLEEN wanneer waarden daadwerkelijk wijzigen.
 */
export function hydrateVlaggen(userId: string | null | undefined, items: unknown): void {
  ensureVernieuwdLuisteraar();
  const nieuwMap = normaliseerVlaggen(items);
  if (!nieuwMap) return;
  if (userId !== undefined) {
    gebruikerId = userId ? String(userId) : null;
  }
  vlagEpoch += 1;
  const prev = cache;
  const gelijk = flagsEqual(prev, nieuwMap);
  cache = nieuwMap;
  bezig = null;
  laatsteFetchOp = Date.now();
  if (gebruikerId === null || nieuwMap.size === 0) {
    wisVlagOpslag();
  } else {
    schrijfVlagOpslag(nieuwMap);
  }
  if (prev === null || !gelijk) {
    meldLuisteraars();
  }
  if (prev !== null && !gelijk) {
    stuurVernieuwdEvent(nieuwMap);
  }
}

/** Geeft true als de cache enkel leeg is en de 30s TTL is verstreken (zodat herstel niet blijft steken). */
export const vlagCacheVerlopen = (): boolean =>
  cache !== null && cache.size === 0 && Date.now() - laatsteFetchOp >= TTL_MS;

/** Geeft de huidige generatie-epoch en gebruikers-id om verouderde netwerkantwoorden in client.ts te negeren. */
export const huidigeVlagEpoch = (): number => vlagEpoch;
export const huidigeVlagGebruiker = (): string | null | undefined => gebruikerId;

/** Geeft één gecachete uitkomst voor lokaal kortsluiten van OFREP-aanroepen in client.ts. */
export const vlagUitCache = (sleutel: string): Uitkomst | undefined => cache?.get(sleutel);

/** Geeft een lijst uitkomsten voor lokaal kortsluiten van POST /api/flags in client.ts. */
export function vlaggenUitCache(sleutels?: readonly string[]): Uitkomst[] {
  if (!cache) return [];
  if (!sleutels) return [...cache.values()];
  return sleutels.map((k) => cache!.get(k) ?? { key: k, value: false, variant: 'uit', reason: 'ERROR', errorCode: 'FLAG_NOT_FOUND' });
}

/** Alle vlaggen voor deze gebruiker. Bij een fout of zonder sessie: leeg (alles «uit»), nooit een kapotte pagina of verzoeklus. */
export function laadVlaggen(opnieuw = false): Promise<Map<string, Uitkomst>> {
  ensureVernieuwdLuisteraar();
  const legeCacheVerlopen = vlagCacheVerlopen();
  if (!opnieuw && !legeCacheVerlopen && cache && (cache.size > 0 || Date.now() - laatsteFetchOp < TTL_MS)) {
    return Promise.resolve(cache);
  }
  if (bezig && !opnieuw && !legeCacheVerlopen) return bezig;
  const forceer = opnieuw || legeCacheVerlopen;
  if (forceer) {
    vlagEpoch += 1;
    if (legeCacheVerlopen && !opnieuw) {
      cache = null;
      laatsteFetchOp = 0;
    }
  }
  const mijnEpoch = vlagEpoch;
  const vorige = cache;
  let taak!: Promise<Map<string, Uitkomst>>;
  taak = (async () => {
    try {
      const ctx = await vlagContextOphalen();
      if (gebruikerId === null || mijnEpoch !== vlagEpoch) {
        return cache ?? new Map<string, Uitkomst>();
      }
      if (ctx.uitgeschakeld) {
        if (!cache) {
          cache = new Map();
          meldLuisteraars();
        }
        return cache;
      }
      const { api, wachtOpBootstrap } = await import('./platform/client');
      if (!forceer) {
        await wachtOpBootstrap();
      }
      if (gebruikerId === null || mijnEpoch !== vlagEpoch) {
        return cache ?? new Map<string, Uitkomst>();
      }
      if (!forceer && cache && (cache.size > 0 || Date.now() - laatsteFetchOp < TTL_MS)) {
        return cache;
      }
      const r = await api.post('/api/flags', ctx.lichaam, { achtergrond: true, forceerVlag: forceer });
      if (gebruikerId === null || mijnEpoch !== vlagEpoch) {
        return cache ?? new Map<string, Uitkomst>();
      }
      const m = normaliseerVlaggen(r.data?.vlaggen) ?? new Map<string, Uitkomst>();
      const gelijk = flagsEqual(vorige, m);
      cache = m;
      laatsteFetchOp = Date.now();
      schrijfVlagOpslag(m);
      if (vorige === null || !gelijk) {
        meldLuisteraars();
      }
      return m;
    } catch {
      if (gebruikerId === null || mijnEpoch !== vlagEpoch) {
        return cache ?? new Map<string, Uitkomst>();
      }
      const terug = cache ?? vorige ?? new Map<string, Uitkomst>();
      if (cache === null) {
        cache = terug;
        laatsteFetchOp = Date.now();
        meldLuisteraars();
      }
      return terug;
    } finally {
      if (bezig === taak) bezig = null;
    }
  })();
  bezig = taak;
  return taak;
}

/** Koppelt de vlaggencache aan het huidige sessie-account zodat inloggen of accountwissel verse vlaggen laadt en uitloggen geen 401-verzoeken stuurt. */
export function vlaggenGebruiker(userId: string | null): void {
  const nieuw = userId ? String(userId) : null;
  if (nieuw === gebruikerId) return;
  const vorig = gebruikerId;
  gebruikerId = nieuw;
  vlagEpoch += 1;
  if (vorig === undefined && cache === null) {
    if (nieuw !== null && luisteraars.size > 0) {
      void laadVlaggen(false);
    }
    return;
  }
  bezig = null;
  if (nieuw === null) {
    const hadWaarden = cache !== null && cache.size > 0;
    cache = new Map();
    meldLuisteraars();
    if (vorig !== undefined && hadWaarden) stuurVernieuwdEvent();
    else wisVlagOpslag();
    return;
  }
  cache = null;
  laatsteFetchOp = 0;
  wisVlagOpslag();
  if (luisteraars.size > 0) {
    void laadVlaggen(true).then((m) => {
      stuurVernieuwdEvent(m);
    });
  } else if (vorig !== undefined) {
    stuurVernieuwdEvent();
  }
}

/** Na een wijziging in het venster: nieuwe waarden ophalen, alle pagina's bijwerken. */
export const vlaggenVernieuwen = () => {
  vlagEpoch += 1;
  wisVlagOpslag();
  return laadVlaggen(true).then((m) => {
    stuurVernieuwdEvent(m);
    return m;
  });
};

let luisteraarGeregistreerd = false;
function ensureVernieuwdLuisteraar(): void {
  if (luisteraarGeregistreerd) return;
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    luisteraarGeregistreerd = true;
    window.addEventListener('mr:vlaggen-vernieuwd', (e: Event) => {
      if ((e as CustomEvent<{ intern?: boolean }>)?.detail?.intern) return;
      wisVlagOpslag();
      cache = null;
      bezig = null;
      laatsteFetchOp = 0;
      if (luisteraars.size > 0) void laadVlaggen(true);
    });
  }
}
ensureVernieuwdLuisteraar();

/** Чи вже відомі прапорці (навіть після помилки — тоді всі «вимкнені»). Is de vlaggenlijst al opgehaald (ook na een fout)? */
export const vlaggenBekend = () => cache !== null;

/**
 * Zonder hook: de waarde die NU in de cache staat (nog niet opgehaald of ontbrekend = `standaard`, dus veilig «uit»). Voor lijsten
 * die geen eigen hook kunnen dragen; een component die moet meeveren met het ophalen gebruikt useVlag.
 */
function leesVlagOpslag(sleutel: string): boolean | undefined {
  try {
    if (typeof sessionStorage === 'undefined') return undefined;
    const v = sessionStorage.getItem(`mr-vlag:${sleutel}`);
    return v === '1' ? true : v === '0' ? false : undefined;
  } catch {
    return undefined;
  }
}

export const vlagNu = (sleutel: string, standaard = false): boolean =>
  cache ? (cache.get(sleutel)?.value ?? standaard) : (leesVlagOpslag(sleutel) ?? standaard);

/** Voor een ontbrekende of nog niet opgehaalde vlag gebruiken we veilig «uit». */
export function useVlag(sleutel: string, standaard = false): boolean {
  const [, setTik] = useState(0);
  useEffect(() => {
    const f = () => setTik((x) => x + 1);
    luisteraars.add(f);
    void laadVlaggen();
    return () => { luisteraars.delete(f); };
  }, []);
  return cache ? (cache.get(sleutel)?.value ?? standaard) : (leesVlagOpslag(sleutel) ?? standaard);
}

/** Synchrone toestand van een vlag inclusief `klaar` (`true` zodra bootstrap of `/api/flags` de vlaggen heeft gehydrateerd). */
export function useVlagStaat(sleutel: string, standaard = false): { aan: boolean; klaar: boolean } {
  const [, setTik] = useState(0);
  useEffect(() => {
    const f = () => setTik((x) => x + 1);
    luisteraars.add(f);
    void laadVlaggen();
    return () => { luisteraars.delete(f); };
  }, []);
  const klaar = cache !== null;
  const aan = cache ? (cache.get(sleutel)?.value ?? standaard) : (leesVlagOpslag(sleutel) ?? standaard);
  return { aan, klaar };
}
