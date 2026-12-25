// Blok «Розблокування розширення» in het extensiepaneel (mcp.tarasevych.com/agents#extension, extensie 0.5–0.9.8).
//  - Statuskaart: de 4 staten (STAAT_TEKST), aftellen, mogelijkheden en domeinen, «ШІ-агент підключено» met namen. Altijd live
//    (src/extensie/extensie-live.ts: extensie via de brug + server elke 10 s + PING), nooit herladen nodig.
//  - Ontgrendelen: duur (nooit voorbij het einde van de technische activering), domeinen, lokale agent (alleen lezen) en
//    «Розблокувати ключем доступу» → POST uitdaging → passkeyBevestigen (UV) → POST ontgrendeling. Weigering = uitleg (uk/nl) + wat te doen,
//    ook al vóór het klikken als de server zegt dat het niet mag (recht.magOntgrendelen === false).
//  - «Відкликати зараз»: zonder passkey, direct.
//  - EXT098-001: domeinenHerzien werkt de pagina's van een lopende ontgrendeling meteen bij zonder de resterende duur te resetten.
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { KeyRound, Lock, LockOpen, Bot, ShieldOff, Laptop } from 'lucide-react';
import { api, ApiError } from '../platform/client';
import { passkeyBevestigen, type AssertieOpties } from '../platform/webauthn';
import { openTechVenster, techBody, useTech } from '../tech/tech-opslag';
import HulpVraag from '../hulp/HulpVraag';
import HostSchakelaar from './HostSchakelaar';
import PeriodeKiezer, { minuutKeuzes } from './PeriodeKiezer';
import { versionAtLeast } from '../extensie-toestand';
import {
  ADMIN_HOSTS_STANDAARD, ADMIN_HOSTS_TOEGESTAAN, DUUR_KEUZES, MAX_MINUTEN, MIN_EXTENSIE_VERSIE, STAAT_TEKST, STANDAARD_MINUTEN, WEIGER_UITLEG,
  isWeigercode, weigerUitleg, type BrowserCap, type ExtensieAgentStatus, type ExtensieStaat,
} from '../../shared/extensie-ontgrendeling';
import { eindeWeergave } from '../../shared/extensie-matrix';
import { weigeringZin } from '../../shared/weigering-tekst';
import { extensieLive, restTekst, useExtensieLive, type ExtensieLive, type ExtensieLiveStore, type Slot } from './extensie-live';
import './ExtensieOntgrendeling.css';
import '../agenten/agenten-toegang-maquette.css';

type Tr = (uk: string, nl: string) => string;
type Tekst2 = { uk: string; nl: string };
export type Weigering = Tekst2 & { code: string; actie?: Tekst2 & { url: string } };

export const CAP_TEKST: Readonly<Record<BrowserCap, readonly [string, string]>> = Object.freeze({
  'browser.read': ['читання сторінок', 'pagina’s lezen'],
  'browser.navigate': ['перехід між сторінками та групи вкладок', 'navigeren en tabbladgroepen'],
  'browser.interact': ['натискання й введення', 'klikken en invoeren'],
  'browser.screenshot': ['знімки екрана', 'schermafbeeldingen'],
  'browser.console': ['консоль і мережа', 'console en netwerk'],
  'browser.debug': ['налагодження (DevTools)', 'debuggen (DevTools)'],
  'browser.script': ['скрипти (evaluate_script)', 'scripts (evaluate_script)'],
});

// ------------------------------------------------------------------------------------------------ acties (los testbaar)
export type OntgrendelDeps = {
  post: (url: string, data: Record<string, unknown>) => Promise<{ data: unknown }>;
  bevestig: (pk: AssertieOpties) => Promise<unknown>;
  body: () => Record<string, unknown>;
  store: () => ExtensieLiveStore;
  /** Step-up-venster openen; true = bevestigd. Standaard niet nodig: client.ts (api.post) doet het zelf en herhaalt één keer. */
  stapOp?: (body: Record<string, unknown>) => Promise<boolean>;
};
const STANDAARD_DEPS: OntgrendelDeps = { post: (u, d) => api.post(u, d), bevestig: (pk) => passkeyBevestigen(pk), body: () => techBody(), store: () => extensieLive() };
let deps: OntgrendelDeps = STANDAARD_DEPS;
/** Voor tests: fetch/passkey/body/store vervangen (null = standaard). */
export function zetOntgrendelDeps(d: Partial<OntgrendelDeps> | null): void { deps = d ? { ...STANDAARD_DEPS, ...d } : STANDAARD_DEPS; }

const eigenSite = (u: unknown): u is string => { try { const x = new URL(String(u)); return x.protocol === 'https:' && (x.hostname === 'tarasevych.com' || x.hostname.endsWith('.tarasevych.com')); } catch { return false; } };
const isTekst2 = (v: unknown): v is Tekst2 => !!v && typeof (v as Tekst2).uk === 'string' && typeof (v as Tekst2).nl === 'string' && (v as Tekst2).uk.length > 0 && (v as Tekst2).nl.length > 0;
/** Weigering van de server (403/409 {error, uitleg, actie?}) of van de passkey-dialoog → uitleg in gewone taal. Links alleen naar de eigen site. */
export function weigeringVan(e: unknown, ruimte?: 'prive' | 'technisch'): Weigering {
  const naam = (e as { name?: unknown })?.name;
  if (naam === 'NotAllowedError' || naam === 'AbortError' || naam === 'TimeoutError') {
    return { code: 'PASSKEY_GEANNULEERD', uk: 'Підтвердження ключем доступу скасовано або час минув. Нічого не відкрито.', nl: 'De passkey-bevestiging is geannuleerd of verlopen. Er is niets geopend.' };
  }
  const data = (e instanceof ApiError ? e.response.data : (e as { response?: { data?: unknown } })?.response?.data) as Record<string, unknown> | null | undefined;
  const code = String(data?.error || (e as Error)?.message || 'FOUT');
  const vast = isWeigercode(code) ? weigerUitleg(code, ruimte) : null;
  const uitleg = isTekst2(data?.uitleg) ? { uk: String(data!.uitleg.uk).slice(0, 400), nl: String(data!.uitleg.nl).slice(0, 400) } : vast ? { uk: vast.uk, nl: vast.nl } : null;
  const a = data?.actie as (Tekst2 & { url?: unknown }) | undefined;
  const actie = a && isTekst2(a) && eigenSite(a.url) ? { uk: a.uk.slice(0, 80), nl: a.nl.slice(0, 80), url: String(a.url) } : vast?.actie;
  if (uitleg) return { code, ...uitleg, ...(actie ? { actie } : {}) };
  if (code === 'NETWORK_ERROR') return { code, uk: 'Немає зв’язку із сервером. Перевірте мережу й спробуйте ще раз.', nl: 'Geen verbinding met de server. Controleer het netwerk en probeer opnieuw.' };
  const bekendUk = weigeringZin('uk', code), bekendNl = weigeringZin('nl', code);
  if (bekendUk && bekendNl) return { code, uk: bekendUk, nl: bekendNl };
  return { code, uk: `Не вдалося (${code}). Нічого не змінено.`, nl: `Mislukt (${code}). Er is niets gewijzigd.` };
}

/** 0.7.0: `termijn` (id uit ONTGRENDEL_TERMIJNEN, shared/extensie-matrix.ts) gaat vóór `minuten`. */
/** EXTUI-001: `tot` — власний момент закриття з календаря (мс від епохи); тоді `minuten` лише для старих серверів. */
export type OntgrendelInvoer = { agentId: string; minuten: number; domeinen: string[]; lokaal: boolean; termijn?: string | null; tot?: number | null };
export type Uitkomst =
  | { ok: true; ontgrendeling: ExtensieAgentStatus['ontgrendeling']; verzonden: boolean; gekapt?: boolean; beleidPlafondMs?: number }
  | { ok: false; weigering: Weigering };

/** Uitdaging → passkey (UV) → ontgrendeling. Bij succes meteen in de live-store (geen herladen), daarna opnieuw bij de server. */
export async function ontgrendelen(inv: OntgrendelInvoer, opVoortgang?: (stap: 'uitdaging' | 'passkey' | 'bevestigen') => void): Promise<Uitkomst> {
  const store = deps.store();
  try {
    opVoortgang?.('uitdaging');
    const u = (await deps.post('/api/owner/agents/ontgrendeling/uitdaging', { ...deps.body(), agentId: inv.agentId, minuten: inv.minuten, domeinen: inv.domeinen, lokaal: inv.lokaal, ...(inv.termijn ? { termijn: inv.termijn } : {}), ...(inv.tot ? { tot: inv.tot } : {}) })).data as { uitdagingId?: unknown; publicKey?: AssertieOpties; gekapt?: unknown; beleidPlafondMs?: unknown };
    if (typeof u?.uitdagingId !== 'string' || !u.publicKey) return { ok: false, weigering: weigeringVan(new ApiError(500, '', { error: 'UITDAGING_ONGELDIG' }, '')) };
    opVoortgang?.('passkey');
    const assertie = await deps.bevestig(u.publicKey);
    opVoortgang?.('bevestigen');
    const r = (await deps.post('/api/owner/agents/ontgrendeling', { ...deps.body(), agentId: inv.agentId, uitdagingId: u.uitdagingId, assertie })).data as { ontgrendeling?: ExtensieAgentStatus['ontgrendeling']; verzonden?: unknown };
    const o = r?.ontgrendeling ?? null;
    if (o) store.zetAgent(inv.agentId, { ontgrendeling: o, staat: 'ontgrendeld' });
    void store.vernieuw().catch(() => undefined);
    return { ok: true, ontgrendeling: o, verzonden: r?.verzonden === true, gekapt: u.gekapt === true, ...(typeof u.beleidPlafondMs === 'number' ? { beleidPlafondMs: u.beleidPlafondMs } : {}) };
  } catch (e) {
    void store.vernieuw().catch(() => undefined);
    return { ok: false, weigering: weigeringVan(e, 'technisch') };
  }
}

// ------------------------------------------------------------------------------------------------ slot «як користувач» (0.6)
export type PriveInvoer = { agentId: string; dagen: number; domeinen: string[]; lokaal: boolean; termijn?: string | null; tot?: number | null };
const STAP_OP_HERHALINGEN = 1;
const isStapOp = (e: unknown) => {
  const d = (e instanceof ApiError ? e.response.data : (e as { response?: { data?: unknown } })?.response?.data) as { error?: unknown } | null | undefined;
  const c = String(d?.error || (e as Error)?.message || '');
  return c === 'STEP_UP_REQUIRED' || c === 'STEP_UP_STRONG_REQUIRED';
};
export async function ontgrendelenPrive(inv: PriveInvoer): Promise<Uitkomst> {
  const store = deps.store();
  const body = () => ({ ...deps.body(), agentId: inv.agentId, dagen: inv.dagen, domeinen: inv.domeinen, lokaal: inv.lokaal, ...(inv.termijn ? { termijn: inv.termijn } : {}), ...(inv.tot ? { tot: inv.tot } : {}) });
  try {
    let r: { data: unknown } | null = null;
    for (let poging = 0; ; poging++) {
      try { r = await deps.post('/api/owner/agents/ontgrendeling/prive', body()); break; }
      catch (e) {
        if (!isStapOp(e) || poging >= STAP_OP_HERHALINGEN || !deps.stapOp || !(await deps.stapOp(body()))) throw e;
      }
    }
    const d = (r?.data ?? null) as { ontgrendeling?: ExtensieAgentStatus['ontgrendeling']; verzonden?: unknown; gekapt?: unknown; beleidPlafondMs?: unknown } | null;
    const o = d?.ontgrendeling ?? null;
    if (o) store.zetAgent(inv.agentId, { ontgrendeling: o, staat: 'ontgrendeld' });
    void store.vernieuw().catch(() => undefined);
    return { ok: true, ontgrendeling: o, verzonden: d?.verzonden === true, gekapt: d?.gekapt === true, ...(typeof d?.beleidPlafondMs === 'number' ? { beleidPlafondMs: d.beleidPlafondMs } : {}) };
  } catch (e) {
    void store.vernieuw().catch(() => undefined);
    return { ok: false, weigering: weigeringVan(e, 'prive') };
  }
}

/** EXT098-001: pagina's van een lopende ontgrendeling bijwerken zonder de resterende termijn te wijzigen. */
export async function domeinenBijwerken(agentId: string, ruimte: 'prive' | 'technisch', domeinen: string[]): Promise<Uitkomst> {
  const store = deps.store();
  const body = () => ({ ...deps.body(), agentId, domeinen });
  try {
    let r: { data: unknown } | null = null;
    for (let poging = 0; ; poging++) {
      try { r = await deps.post('/api/owner/agents/ontgrendeling/domeinen', body()); break; }
      catch (e) {
        if (!isStapOp(e) || poging >= STAP_OP_HERHALINGEN || !deps.stapOp || !(await deps.stapOp(body()))) throw e;
      }
    }
    const d = (r?.data ?? null) as { ontgrendeling?: ExtensieAgentStatus['ontgrendeling']; verzonden?: unknown } | null;
    const o = d?.ontgrendeling ?? null;
    if (o) store.zetAgent(agentId, { ontgrendeling: o, staat: 'ontgrendeld' });
    void store.vernieuw().catch(() => undefined);
    return { ok: true, ontgrendeling: o, verzonden: d?.verzonden === true };
  } catch (e) {
    void store.vernieuw().catch(() => undefined);
    return { ok: false, weigering: weigeringVan(e, ruimte) };
  }
}

/** «Відкликати зараз»: geen passkey. Meteen vergrendeld tonen; de server duwt {t:'vergrendel'} naar de extensie. */
export async function intrekken(agentId: string, gid?: string): Promise<Uitkomst> {
  const store = deps.store();
  try {
    await deps.post('/api/owner/agents/ontgrendeling/intrekken', { ...deps.body(), agentId, ...(gid ? { gid } : {}) });
    store.zetAgent(agentId, { ontgrendeling: null, staat: 'vergrendeld', ai: { verbonden: false, agenten: [] } });
    void store.vernieuw().catch(() => undefined);
    return { ok: true, ontgrendeling: null, verzonden: true };
  } catch (e) {
    void store.vernieuw().catch(() => undefined);
    return { ok: false, weigering: weigeringVan(e) };
  }
}

/** Duurkeuzes die binnen de technische activering vallen (servertijd). Geen keuze past maar er is nog ≥ 1 min → die rest. */
export function duurKeuzes(activatieTot: number | null, nuServer: number): number[] {
  const rest = activatieTot ? Math.floor((activatieTot - nuServer) / 60000) : MAX_MINUTEN;
  const max = Math.min(MAX_MINUTEN, rest);
  const k = DUUR_KEUZES.filter((d) => d <= max);
  return k.length ? k : max >= 1 ? [max] : [];
}

/** Waarom ontgrendelen nu (nog vóór klikken) niet kan, of null. */
export function blokkade(live: ExtensieLive): Weigering | null {
  if (live.fout === 'NIET_INGELOGD') return { code: 'NIET_INGELOGD', ...WEIGER_UITLEG.NIET_INGELOGD };
  if (live.recht && live.recht.magOntgrendelen === false) {
    const code = live.recht.code && isWeigercode(live.recht.code) ? live.recht.code : 'GEEN_TECH_PROFIEL';
    return { code, ...WEIGER_UITLEG[code] };
  }
  if (live.dezeBrowser && live.versie && !versionAtLeast(live.versie, MIN_EXTENSIE_VERSIE)) return { code: 'EXTENSIE_TE_OUD', ...WEIGER_UITLEG.EXTENSIE_TE_OUD };
  return null;
}

const tijd = (ms: number, uk: boolean) => new Date(ms).toLocaleTimeString(uk ? 'uk-UA' : 'nl-NL', { hour: '2-digit', minute: '2-digit' });
const staatVan = (s: ExtensieStaat | 'onbekend'): ExtensieStaat => (s === 'onbekend' ? 'vergrendeld' : s);
const leesVraag = () => {
  if (typeof location === 'undefined') return false;
  const zoek = new URLSearchParams(location.search);
  const hash = location.hash.includes('?') ? new URLSearchParams(location.hash.split('?')[1]) : null;
  return zoek.get('ontgrendelen') === '1' || hash?.get('ontgrendelen') === '1';
};

// ------------------------------------------------------------------------------------------------ weergave
/** Technisch slot: passkey-ontgrendeling (0.5). `ruimte='technisch'` (hub, 0.6) = alleen koppelingen van het technische slot. */
export default function ExtensieOntgrendeling({ tr, agentId, ruimte }: { tr: Tr; agentId?: string; ruimte?: Slot }) {
  const uk = tr('uk', 'nl') === 'uk';
  const live = useExtensieLive(agentId, ruimte);
  const tech = useTech();
  const kopId = useId();
  const rootRef = useRef<HTMLElement | null>(null);
  const kopRef = useRef<HTMLHeadingElement | null>(null);
  const statusRef = useRef<HTMLDivElement | null>(null);
  const [nu, setNu] = useState(() => Date.now());
  const [minuten, setMinuten] = useState(STANDAARD_MINUTEN);
  const [tot, setTot] = useState<number | null>(null);
  const [domeinen, setDomeinen] = useState<string[]>(() => [...ADMIN_HOSTS_STANDAARD]);
  const [lokaal, setLokaal] = useState(false);
  const [bezig, setBezig] = useState<'' | 'uitdaging' | 'passkey' | 'bevestigen' | 'intrekken'>('');
  const [melding, setMelding] = useState<{ ok: boolean; tekst: string; weigering?: Weigering } | null>(null);

  const staat = staatVan(live.staat);
  const o = live.ontgrendeling;
  const nuServer = nu + live.scheef;
  const keuzes = useMemo(() => duurKeuzes(live.recht?.activatieTot ?? null, nuServer), [live.recht?.activatieTot, Math.floor(nuServer / 30000)]); // eslint-disable-line react-hooks/exhaustive-deps
  const gekozen = keuzes.includes(minuten) ? minuten : keuzes.includes(STANDAARD_MINUTEN) ? STANDAARD_MINUTEN : keuzes[keuzes.length - 1] ?? 0;
  const eindKeuze = tot !== null ? Math.min(tot + live.scheef, live.recht?.activatieTot ?? Infinity) : gekozen ? Math.min(nuServer + gekozen * 60000, live.recht?.activatieTot ?? Infinity) : 0;
  const kalMax = Math.min((live.recht?.activatieTot ?? nuServer) - live.scheef, nuServer - live.scheef + MAX_MINUTEN * 60_000);
  const blok = blokkade(live);
  const open = staat === 'ontgrendeld' || staat === 'agent';

  useEffect(() => {
    if (o?.domeinen?.length) setDomeinen(o.domeinen.filter((h) => (ADMIN_HOSTS_TOEGESTAAN as readonly string[]).includes(h)));
  }, [o?.gid]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const i = window.setInterval(() => setNu(Date.now()), open ? 1000 : 30_000); return () => window.clearInterval(i); }, [open]);
  useEffect(() => { void extensieLive().vernieuw().catch(() => undefined); }, [tech.activatie?.id, tech.activatie?.eind]);
  useEffect(() => {
    if (agentId || !leesVraag()) return;
    const h = window.setTimeout(() => { rootRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }); kopRef.current?.focus({ preventScroll: true }); }, 50);
    return () => window.clearTimeout(h);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (!live.heeftBrowser) {
    return (
      <section ref={rootRef} className='eo' id={agentId ? `extensie-ontgrendeling-${agentId}` : 'extensie-ontgrendeling'} data-eo-staat='niet-gekoppeld' aria-labelledby={kopId}>
        <h3 id={kopId} ref={kopRef} tabIndex={-1}>{tr('Розблокування розширення', 'Ontgrendelen van de extensie')}</h3>
        <p className='eo-meta' role='status'>{live.geladen ? tr('Спершу встановіть і підключіть розширення (кроки вище). Без підключення розширення завжди заблоковане.', 'Installeer en koppel eerst de extensie (stappen hierboven). Zonder koppeling is de extensie altijd vergrendeld.') : tr('Перевіряю стан розширення…', 'Stand van de extensie controleren…')}</p>
      </section>
    );
  }

  const doeOntgrendelen = async () => {
    if (bezig || !live.agentId || blok || !gekozen || !domeinen.length) return;
    setMelding(null);
    const r = await ontgrendelen({ agentId: live.agentId, minuten: gekozen, tot: tot !== null ? tot + live.scheef : null, domeinen, lokaal }, (s) => setBezig(s));
    setBezig('');
    if (r.ok) {
      setMelding({ ok: true, tekst: r.verzonden ? tr('Доступ відкрито. Розширення вже отримало підписаний дозвіл.', 'Toegang open. De extensie heeft de ondertekende ontgrendeling al ontvangen.') : tr('Доступ відкрито. Розширення отримає дозвіл, щойно з’єднається із сервером.', 'Toegang open. De extensie krijgt de ontgrendeling zodra ze met de server verbindt.') });
      window.requestAnimationFrame?.(() => statusRef.current?.focus({ preventScroll: true }));
    } else setMelding({ ok: false, tekst: uk ? r.weigering.uk : r.weigering.nl, weigering: r.weigering });
  };
  const doeIntrekken = async () => {
    if (bezig || !live.agentId) return;
    setBezig('intrekken'); setMelding(null);
    const r = await intrekken(live.agentId, o?.gid || undefined);
    setBezig('');
    setMelding(r.ok ? { ok: true, tekst: tr('Доступ відкликано. Розширення заблоковане.', 'Toegang ingetrokken. De extensie is vergrendeld.') } : { ok: false, tekst: uk ? r.weigering.uk : r.weigering.nl, weigering: r.weigering });
  };

  const actieKnop = (w: Weigering) => w.code === 'TECH_NIET_ACTIEF'
    ? <button type='button' className='eo-actie' onClick={() => openTechVenster('activeren')} data-eo-actie={w.code}>{uk ? WEIGER_UITLEG.TECH_NIET_ACTIEF.actie!.uk : WEIGER_UITLEG.TECH_NIET_ACTIEF.actie!.nl}</button>
    : w.actie ? <a className='eo-actie' href={w.actie.url} data-eo-actie={w.code}>{uk ? w.actie.uk : w.actie.nl}</a> : null;
  const uitlegBlok = (w: Weigering, rol: 'alert' | 'note') => (
    <div className='eo-weigering' role={rol === 'alert' ? 'alert' : undefined} data-eo-weigering={w.code}>
      <ShieldOff aria-hidden='true' /><p>{uk ? w.uk : w.nl}</p>{actieKnop(w)}
    </div>
  );
  const rest = o ? Math.max(0, o.eind - nuServer) : 0;
  const stapTekst = bezig === 'uitdaging' ? tr('Готую запит…', 'Verzoek voorbereiden…') : bezig === 'passkey' ? tr('Підтвердьте ключ доступу на пристрої…', 'Bevestig de passkey op uw apparaat…') : bezig === 'bevestigen' ? tr('Перевіряю…', 'Controleren…') : '';
  const knopUit = !!bezig || !!blok || !gekozen || !domeinen.length || !live.agentId;

  return (
    <section ref={rootRef} className='eo' id={agentId ? `extensie-ontgrendeling-${agentId}` : 'extensie-ontgrendeling'} data-eo-staat={staat} data-eo-bron={live.bron} aria-labelledby={kopId}>
      <h3 id={kopId} ref={kopRef} tabIndex={-1}>{tr('Розблокування розширення', 'Ontgrendelen van de extensie')} <HulpVraag k='extensie.ontgrendeling' uk={uk} label={tr('Розблокування', 'Ontgrendelen')} /></h3>

      <div ref={statusRef} tabIndex={-1} className={`eo-kaart is-${staat}`} role='status' aria-live='polite' aria-atomic='true' data-eo-kaart='1'>
        <span className='eo-icoon' aria-hidden='true'>{staat === 'agent' ? <Bot /> : open ? <LockOpen /> : <Lock />}</span>
        <div className='eo-kaart-tekst'>
          <b data-eo-staattekst='1'>{uk ? STAAT_TEKST[staat][0] : STAAT_TEKST[staat][1]}</b>
          {open && o ? <span className='eo-rest' data-eo-rest={Math.ceil(rest / 60000)}>{(() => { const w = eindeWeergave(o.eindeSoort, { uk: `ще ${restTekst(rest, true)} · до ${tijd(o.eind - live.scheef, true)}`, nl: `nog ${restTekst(rest, false)} · tot ${tijd(o.eind - live.scheef, false)}` }, tijd(o.eind - live.scheef, uk)); return uk ? w.uk : w.nl; })()}</span> : null}
          {!open && staat === 'vergrendeld' ? <span className='eo-meta'>{tr('ШІ не може нічого робити в цьому браузері, розширення нічого не збирає.', 'De AI kan niets in deze browser, de extensie verzamelt niets.')}</span> : null}
          {!live.online ? <span className='eo-meta'>{tr('Розширення зараз не з’єднане із сервером.', 'De extensie is nu niet met de server verbonden.')}</span> : null}
        </div>
      </div>
      {open && o ? (
        <dl className='eo-details' data-eo-details='1'>
          <dt>{tr('Можливості', 'Mogelijkheden')}</dt><dd>{o.caps.length ? o.caps.map((c) => <span key={c} className='eo-chip'>{uk ? CAP_TEKST[c]?.[0] ?? c : CAP_TEKST[c]?.[1] ?? c}</span>) : '—'}</dd>
          <dt>{tr('Сторінки', 'Pagina’s')}</dt><dd>{o.domeinen.map((d) => <code key={d} className='eo-chip'>{d}</code>)}</dd>
          <dt>{tr('Локальний агент', 'Lokale agent')}</dt><dd>{o.lokaal ? (live.lokaal.verbonden ? tr('дозволено (лише читання) · підключено', 'toegestaan (alleen lezen) · verbonden') : tr('дозволено (лише читання)', 'toegestaan (alleen lezen)')) : tr('не дозволено', 'niet toegestaan')}</dd>
          {live.ai.verbonden ? <><dt>{tr('ШІ-агент підключено', 'AI-agent verbonden')}</dt><dd data-eo-ai='1'>{live.ai.agenten.length ? live.ai.agenten.map((a) => <span key={a.naam} className='eo-chip'>{a.naam}</span>) : '—'}</dd></> : null}
        </dl>
      ) : null}
      {open ? (
        <div className='eo-knoppen'>
          <button type='button' className='eo-knop is-gevaar' onClick={() => void doeIntrekken()} disabled={!!bezig} aria-busy={bezig === 'intrekken' || undefined} data-eo-knop='intrekken'>
            <Lock aria-hidden='true' />{bezig === 'intrekken' ? tr('Відкликаю…', 'Intrekken…') : tr('Відкликати зараз', 'Nu intrekken')}
          </button>
          <HulpVraag k='extensie.intrekken' uk={uk} label={tr('Відкликати', 'Intrekken')} />
        </div>
      ) : null}

      <form className='eo-form' onSubmit={(e) => { e.preventDefault(); void doeOntgrendelen(); }} data-eo-form='1' aria-describedby={blok ? `${kopId}-blok` : undefined}>
        <p className='eo-lead'>{open ? tr('Нове розблокування замінить поточне.', 'Een nieuwe ontgrendeling vervangt de huidige.') : tr('Розблокувати може лише користувач із технічним профілем, увімкненим у цій вкладці, своїм власним ключем доступу.', 'Alleen een gebruiker met een technisch profiel dat in dit tabblad aan staat kan ontgrendelen, met de eigen passkey.')}</p>
        {blok ? <div id={`${kopId}-blok`}>{uitlegBlok(blok, 'note')}</div> : null}
        {keuzes.length ? (
          <PeriodeKiezer naam={`${kopId}-duur`} keuzes={minuutKeuzes(keuzes, uk)} waarde={gekozen} disabled={!!bezig} onChange={setMinuten}
            hulp='extensie.duur' data={{ 'data-eo-duur': String(gekozen) }}
            kop={<>{tr('Тривалість', 'Duur')} <HulpVraag k='extensie.duur' uk={uk} label={tr('Тривалість', 'Duur')} /></>}
            uitleg={(k) => tr(`Технічний доступ закриється сам через ${k.naam}, але не пізніше кінця технічної активації. Коротший строк — менше ризику, якщо забудете закрити.`, `De technische toegang sluit vanzelf na ${k.naam}, maar niet later dan het einde van de technische activering. Korter = minder risico als u vergeet te sluiten.`)}
            kalender={kalMax > nu + 30 * 60_000 ? { uk, min: nu + 15 * 60_000, max: kalMax, tot, onTot: setTot,
              uitleg: tr('До дати: календар із днем і часом закриття. Технічний доступ однаково не переживе кінця технічної активації — пізніші дні вимкнені.', 'Tot datum: kalender met dag en tijd van sluiten. Technische toegang overleeft het einde van de technische activering toch niet — latere dagen staan uit.') } : undefined}
            einde={<span data-eo-tot='1'>{eindKeuze ? <>{tr('Діятиме до ', 'Geldt tot ')}<b>{tijd(eindKeuze - live.scheef, uk)}</b></> : tr('немає часу: технічна активація закінчується', 'geen tijd: de technische activering loopt af')}
              {live.recht?.activatieTot ? tr(` · технічна активація до ${tijd(live.recht.activatieTot - live.scheef, true)}`, ` · technische activering tot ${tijd(live.recht.activatieTot - live.scheef, false)}`) : ''}</span>} />
        ) : <p className='eo-meta' data-eo-tot='1'>{tr('Немає часу для розблокування: технічна активація закінчується.', 'Geen tijd om te ontgrendelen: de technische activering loopt af.')}</p>}
        <fieldset className='eo-domeinen' disabled={!!bezig}>
          <legend>{tr('Сторінки сайту', 'Pagina’s van de site')} <HulpVraag k='extensie.domeinen' uk={uk} label={tr('Сторінки', 'Pagina’s')} /></legend>
          {ADMIN_HOSTS_TOEGESTAAN.map((h) => (
            <HostSchakelaar key={h} host={h} uk={uk} aan={domeinen.includes(h)}
              onChange={(aan) => setDomeinen((d) => (aan ? [...d, h] : d.filter((x) => x !== h)))}
              uitleg={tr('Увімкнено — ШІ зможе працювати з цією сторінкою в технічному профілі, поки діє доступ. Вимкнено — розширення її не торкається.', 'Aan — de AI kan met deze pagina werken in het technische profiel zolang de toegang geldt. Uit — de extensie raakt ze niet aan.')}
              hulp='extensie.domeinen' data={{ 'data-eo-domein': h }} />
          ))}
          {!domeinen.length ? <small className='eo-fout'>{tr('Оберіть хоча б одну сторінку.', 'Kies minstens één pagina.')}</small> : null}
        </fieldset>
        <label className={`hs-rij eo-lokaal${lokaal ? ' is-aan' : ''}`} title={tr('Увімкнено — локальний агент на вашому комп’ютері зможе лише читати ці сторінки (без натискань і введення). Вимкнено — йому сюди зась.', 'Aan — de lokale agent op uw computer kan deze pagina’s alleen lezen (geen klikken of typen). Uit — hij komt er niet in.')}>
          <span className='hs-logo is-dienst' aria-hidden='true'><Laptop /></span>
          <span className='hs-tekst'><b>{tr('Локальний агент', 'Lokale agent')} <HulpVraag k='extensie.lokaal' uk={uk} label={tr('Локальний агент', 'Lokale agent')} /></b><small>{tr('програма на вашому комп’ютері · лише читання', 'programma op uw computer · alleen lezen')}</small></span>
          <input data-hulp='extensie.lokaal' type='checkbox' role='switch' className='hs-schakel' aria-label={tr('Дозволити локального агента (лише читання)', 'Lokale agent toestaan (alleen lezen)')} checked={lokaal} disabled={!!bezig} onChange={(e) => setLokaal(e.target.checked)} data-eo-lokaal='1' />
        </label>
        {lokaal ? (
          <details className='eo-meta' id={agentId ? `extension-lokaal-${agentId}` : undefined}>
            <summary>{tr('Як підключити локального ШІ-агента (Native Messaging)', 'Lokale AI-agent koppelen (Native Messaging)')}</summary>
            <ol>
              <li><a href='https://mcp.tarasevych.com/downloads/mijn-ruimte-extensie-native.zip'>{tr('Завантажте mijn-ruimte-extensie-native.zip', 'Download mijn-ruimte-extensie-native.zip')}</a>{tr(' і розпакуйте.', ' en pak uit.')}</li>
              <li>{tr('Windows: ', 'Windows: ')}<code>powershell -ExecutionPolicy Bypass -File .\extensie-native\installeer-windows.ps1 -ClaudeDesktop</code>{tr('; Linux/macOS: ', '; Linux/macOS: ')}<code>bash extensie-native/installeer-unix.sh</code></li>
              <li>{tr('Перезапустіть браузер, увімкніть «Локальний ШІ-агент (Native Messaging)» у налаштуваннях розширення і розблокуйте тут із цією позначкою.', 'Herstart de browser, zet «Native Messaging» aan in de extensie-opties en ontgrendel hier met dit vinkje.')}</li>
            </ol>
          </details>
        ) : null}
        {live.recht?.caps?.length ? <p className='eo-meta'>{tr('Ваші ролі дадуть: ', 'Uw rollen geven: ')}{live.recht.caps.map((c) => (uk ? CAP_TEKST[c]?.[0] : CAP_TEKST[c]?.[1]) ?? c).join(', ')}</p> : null}
        <div className='eo-knoppen'>
          <button type='submit' className='eo-knop is-hoofd' disabled={knopUit} aria-disabled={knopUit || undefined} aria-busy={(!!bezig && bezig !== 'intrekken') || undefined} data-eo-knop='ontgrendelen'>
            <KeyRound aria-hidden='true' />{stapTekst || tr('Розблокувати ключем доступу', 'Ontgrendelen met passkey')}
          </button>
        </div>
      </form>
      <div aria-live='assertive' className='eo-melding-plek'>
        {melding ? (melding.ok ? <p className='eo-melding is-ok' role='status' data-eo-melding='ok'>{melding.tekst}</p> : melding.weigering ? uitlegBlok(melding.weigering, 'alert') : <p className='eo-melding' role='alert'>{melding.tekst}</p>) : null}
      </div>
    </section>
  );
}
