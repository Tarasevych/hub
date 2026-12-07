// Regressietests Gate 2 Shard 3 (07.12.2026):
// 1. dist-server/achtergrond-werker.mjs: werkerPad() in gesplitste chunk mist worker_threads-bundel (heeftThread === false).
// 2. src/mail-aanbieder-toestand.ts + src/mail-bijlage-cache.ts: in-memory SWR-caches (mem/latest) overleven clearAllMailPrivateCaches(),
//    en in-flight fetches vóór invalidateMailAccountsSwrCache() schrijven oude data terug na invalidatie.
// 3. src/platform/kluis-poort.tsx: openKluisKaart() overschrijft naarPaneel()/naarChip() met toon('kaart').
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import vm from 'node:vm';
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { checker } from './hulp/nep-google';

function geheugenOpslag(): Storage {
  const m = new Map<string, string>();
  return {
    get length() { return m.size; },
    clear: () => { m.clear(); },
    getItem: (k: string) => m.get(k) ?? null,
    key: (i: number) => Array.from(m.keys())[i] ?? null,
    removeItem: (k: string) => { m.delete(k); },
    setItem: (k: string, v: string) => { m.set(k, String(v)); },
  };
}

class MiniNode {
  nodeType: number;
  tagName: string;
  nodeName: string;
  namespaceURI = 'http://www.w3.org/1999/xhtml';
  ownerDocument: unknown;
  parentNode: MiniNode | null = null;
  childNodes: MiniNode[] = [];
  attributes = new Map<string, string>();
  style: Record<string, string> = {};
  dataset: Record<string, string> = {};
  listeners = new Map<string, Set<Function>>();
  nodeValue = '';
  textContent = '';
  className = '';
  id = '';
  href = '';
  type = '';
  disabled = false;
  value = '';
  constructor(nodeType: number, tagName: string, ownerDocument: unknown) {
    this.nodeType = nodeType;
    this.tagName = tagName;
    this.nodeName = tagName;
    this.ownerDocument = ownerDocument;
  }
  get firstChild() { return this.childNodes[0] ?? null; }
  get lastChild() { return this.childNodes[this.childNodes.length - 1] ?? null; }
  get nextSibling() {
    if (!this.parentNode) return null;
    const i = this.parentNode.childNodes.indexOf(this);
    return i >= 0 ? this.parentNode.childNodes[i + 1] ?? null : null;
  }
  get previousSibling() {
    if (!this.parentNode) return null;
    const i = this.parentNode.childNodes.indexOf(this);
    return i > 0 ? this.parentNode.childNodes[i - 1] ?? null : null;
  }
  appendChild(child: MiniNode) {
    if (child.parentNode) child.parentNode.removeChild(child);
    child.parentNode = this;
    this.childNodes.push(child);
    return child;
  }
  insertBefore(child: MiniNode, ref: MiniNode | null) {
    if (!ref) return this.appendChild(child);
    if (child.parentNode) child.parentNode.removeChild(child);
    const i = this.childNodes.indexOf(ref);
    child.parentNode = this;
    if (i < 0) this.childNodes.push(child);
    else this.childNodes.splice(i, 0, child);
    return child;
  }
  removeChild(child: MiniNode) {
    const i = this.childNodes.indexOf(child);
    if (i >= 0) {
      this.childNodes.splice(i, 1);
      child.parentNode = null;
    }
    return child;
  }
  contains(other: MiniNode | null): boolean {
    let cur = other;
    while (cur) {
      if (cur === this) return true;
      cur = cur.parentNode;
    }
    return false;
  }
  setAttribute(k: string, v: string) {
    this.attributes.set(k, String(v));
    if (k === 'class') this.className = String(v);
    if (k === 'id') this.id = String(v);
    if (k.startsWith('data-')) this.dataset[k.slice(5)] = String(v);
  }
  getAttribute(k: string) {
    if (k === 'class') return this.attributes.get('class') ?? (this.className || null);
    if (k === 'id') return this.attributes.get('id') ?? (this.id || null);
    return this.attributes.get(k) ?? null;
  }
  removeAttribute(k: string) { this.attributes.delete(k); }
  addEventListener(t: string, fn: Function) {
    if (!this.listeners.has(t)) this.listeners.set(t, new Set());
    this.listeners.get(t)!.add(fn);
  }
  removeEventListener(t: string, fn: Function) { this.listeners.get(t)?.delete(fn); }
  dispatchEvent(ev: unknown) {
    const t = (ev as { type?: string })?.type ?? '';
    for (const fn of [...(this.listeners.get(t) ?? [])]) fn(ev);
    return true;
  }
  focus() {}
  blur() {}
  click() {}
  querySelectorAll(sel: string): MiniNode[] {
    const res: MiniNode[] = [];
    const attrMatch = sel.match(/^\[([^=\]]+)(?:="([^"]*)")?\]$/);
    const classMatch = sel.startsWith('.') ? sel.slice(1) : null;
    const visit = (n: MiniNode) => {
      if (n.nodeType === 1) {
        if (attrMatch) {
          const val = n.getAttribute(attrMatch[1]);
          if (val !== null && (attrMatch[2] === undefined || val === attrMatch[2])) res.push(n);
        } else if (classMatch) {
          if (n.className.split(/\s+/).includes(classMatch)) res.push(n);
        } else if (n.tagName.toLowerCase() === sel.toLowerCase()) {
          res.push(n);
        }
      }
      for (const c of n.childNodes) visit(c);
    };
    visit(this);
    return res;
  }
  querySelector(sel: string): MiniNode | null {
    return this.querySelectorAll(sel)[0] ?? null;
  }
}

export async function main(): Promise<number> {
  const { check, einde } = checker('poort2-deel3-regressies-20261207');

  // --- Regressie 1: dist-server/achtergrond-werker.mjs werkerPad() in gesplitste chunk ---
  const distWerkerPad = resolve(process.cwd(), 'dist-server/achtergrond-werker.mjs');
  if (existsSync(distWerkerPad)) {
    const prevOverride = process.env.ACHTERGROND_WERKER_PAD;
    delete process.env.ACHTERGROND_WERKER_PAD;
    try {
      const mod = await import(pathToFileURL(distWerkerPad).href) as {
        maakAchtergrondWerker: () => { heeftThread: boolean; sluiten: () => Promise<void> };
      };
      const w = mod.maakAchtergrondWerker();
      check(
        'dist-server/achtergrond-werker.mjs start standaard een worker_thread (heeftThread === true)',
        w.heeftThread === true,
        `heeftThread=${w.heeftThread}`,
      );
      await w.sluiten();
    } finally {
      if (prevOverride !== undefined) process.env.ACHTERGROND_WERKER_PAD = prevOverride;
    }
  } else {
    check('dist-server/achtergrond-werker.mjs aanwezig voor regressiecontrole', false, distWerkerPad);
  }

  // --- Omgeving opzetten voor client-regressies ---
  const g = globalThis as Record<string, unknown>;
  const sessStorage = geheugenOpslag();
  const locStorage = geheugenOpslag();
  const docEl = new MiniNode(1, 'HTML', null);
  const headEl = new MiniNode(1, 'HEAD', null);
  const bodyEl = new MiniNode(1, 'BODY', null);
  docEl.appendChild(headEl);
  docEl.appendChild(bodyEl);
  const docListeners = new Map<string, Set<Function>>();
  const winListeners = new Map<string, Set<Function>>();

  const docMock: Record<string, unknown> = {
    nodeType: 9,
    documentElement: docEl,
    head: headEl,
    body: bodyEl,
    cookie: '',
    defaultView: null as unknown,
    activeElement: bodyEl,
    hidden: false,
    createElement: (tag: string) => new MiniNode(1, String(tag).toUpperCase(), docMock),
    createElementNS: (_ns: string, tag: string) => new MiniNode(1, String(tag).toUpperCase(), docMock),
    createTextNode: (t: string) => {
      const n = new MiniNode(3, '#text', docMock);
      n.nodeValue = String(t);
      return n;
    },
    createComment: (t: string) => {
      const n = new MiniNode(8, '#comment', docMock);
      n.nodeValue = String(t);
      return n;
    },
    querySelectorAll: (sel: string) => docEl.querySelectorAll(sel),
    querySelector: (sel: string) => docEl.querySelector(sel),
    addEventListener: (t: string, fn: Function) => {
      if (!docListeners.has(t)) docListeners.set(t, new Set());
      docListeners.get(t)!.add(fn);
    },
    removeEventListener: (t: string, fn: Function) => { docListeners.get(t)?.delete(fn); },
    dispatchEvent: (ev: { type: string }) => {
      for (const fn of [...(docListeners.get(ev.type) ?? [])]) fn(ev);
      return true;
    },
  };
  docEl.ownerDocument = docMock;
  headEl.ownerDocument = docMock;
  bodyEl.ownerDocument = docMock;

  const winMock: Record<string, unknown> = {
    document: docMock,
    location: { hostname: 'mail.tarasevych.com', origin: 'https://mail.tarasevych.com', pathname: '/', search: '', hash: '', href: 'https://mail.tarasevych.com/' },
    name: '',
    innerWidth: 1280,
    innerHeight: 800,
    addEventListener: (t: string, fn: Function) => {
      if (!winListeners.has(t)) winListeners.set(t, new Set());
      winListeners.get(t)!.add(fn);
    },
    removeEventListener: (t: string, fn: Function) => { winListeners.get(t)?.delete(fn); },
    dispatchEvent: (ev: { type: string; detail?: unknown }) => {
      for (const fn of [...(winListeners.get(ev.type) ?? [])]) fn(ev);
      return true;
    },
    setInterval: globalThis.setInterval.bind(globalThis),
    clearInterval: globalThis.clearInterval.bind(globalThis),
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
    Event: class Event { type: string; constructor(t: string) { this.type = t; } },
    CustomEvent: class CustomEvent { type: string; detail: unknown; constructor(t: string, i?: { detail?: unknown }) { this.type = t; this.detail = i?.detail; } },
    HTMLIFrameElement: class HTMLIFrameElement extends MiniNode {},
    HTMLElement: MiniNode,
    Element: MiniNode,
    Node: MiniNode,
  };
  docMock.defaultView = winMock;
  g.window = winMock;
  g.document = docMock;
  g.location = winMock.location;
  g.sessionStorage = sessStorage;
  g.localStorage = locStorage;
  Object.defineProperty(g, 'navigator', { value: { userAgent: 'node-regression' }, configurable: true, writable: true });
  g.Event = winMock.Event;
  g.CustomEvent = winMock.CustomEvent;
  g.HTMLIFrameElement = winMock.HTMLIFrameElement;
  g.HTMLElement = MiniNode;
  g.Element = MiniNode;
  g.Node = MiniNode;
  g.IS_REACT_ACT_ENVIRONMENT = false;
  vm.runInThisContext(readFileSync(resolve(process.cwd(), 'public/canonical-service.js'), 'utf8'));

  // --- Regressie 2: mail SWR in-memory cache lekt na clearAllMailPrivateCaches() + in-flight race ---
  const mailState = await import('../../src/mail-aanbieder-toestand');
  const mailCache = await import('../../src/mail-bijlage-cache');
  mailState.invalidateMailAccountsSwrCache();

  const mailCtx = { service: 'mail', sourceOrigin: 'https://mail.tarasevych.com', tabContext: 'tab-reg-1' };
  let googleCalls = 0;
  await mailState.loadMailGoogleAccountsCached(mailCtx, async () => {
    googleCalls += 1;
    return { accounts: [{ id: 'g-userA', email: 'userA@gmail.com' }] };
  });

  g.fetch = async (input: unknown) => {
    if (String(input).includes('google-suite/labels')) {
      return new Response(JSON.stringify({
        labels: [{ id: 'INBOX', name: 'INBOX', type: 'system', messagesTotal: 5, messagesUnread: 2 }],
        snapshot: { accountId: 'acc-userA', observedAt: Date.now(), source: 'gmail.labels.get' },
        activity: {},
      }), { status: 200 });
    }
    return new Response('{}', { status: 200 });
  };
  await mailState.loadMailProviderLabelSnapshot(mailCtx, 'acc-userA');

  // Uitloggen roept clearAllMailPrivateCaches() aan
  mailCache.clearAllMailPrivateCaches();

  const naClearGoogle = await mailState.loadMailGoogleAccountsCached(mailCtx, async () => {
    googleCalls += 1;
    return { accounts: [{ id: 'g-userB', email: 'userB@gmail.com' }] };
  });
  check(
    'clearAllMailPrivateCaches wist ook in-memory mail SWR-accounts voor volgende gebruiker',
    googleCalls === 2 && (naClearGoogle as { accounts: Array<{ id: string }> }).accounts[0]?.id === 'g-userB',
    `googleCalls=${googleCalls}, res=${JSON.stringify(naClearGoogle)}`,
  );

  const naClearLabels = mailState.readCachedMailProviderLabelSnapshot('acc-userA');
  check(
    'clearAllMailPrivateCaches wist ook in-memory label-snapshots (latest)',
    naClearLabels === null,
    `naClearLabels=${naClearLabels ? 'gelekt' : 'null'}`,
  );

  // In-flight vs invalidateMailAccountsSwrCache() race
  mailState.invalidateMailAccountsSwrCache();
  let resolveStale!: (v: unknown) => void;
  const inflightPromise = mailState.loadMailGoogleAccountsCached(
    mailCtx,
    () => new Promise((r) => { resolveStale = r; }),
  );
  mailState.invalidateMailAccountsSwrCache();
  resolveStale({ accounts: [{ id: 'stale-userA' }] });
  await inflightPromise;

  let afterRaceCalls = 0;
  const afterRace = await mailState.loadMailGoogleAccountsCached(mailCtx, async () => {
    afterRaceCalls += 1;
    return { accounts: [{ id: 'fresh-userB' }] };
  });
  check(
    'in-flight fetch gestart vóór invalidateMailAccountsSwrCache schrijft geen oude data terug in cache',
    afterRaceCalls === 1 && (afterRace as { accounts: Array<{ id: string }> }).accounts[0]?.id === 'fresh-userB',
    `afterRaceCalls=${afterRaceCalls}, res=${JSON.stringify(afterRace)}`,
  );

  // --- Regressie 3: openKluisKaart() overschrijft naarPaneel()/naarChip() met toon('kaart') ---
  const kluisPoort = await import('../../src/platform/kluis-poort');
  kluisPoort.kluisPoortReset();
  kluisPoort.kluisPoortTestPost(async (url: string) => {
    if (url.endsWith('/stand')) {
      return { data: { ruimte: 'prive', stand: 'gesloten', omslagen: { herstelcode: true, passkeys: [] } } };
    }
    return { data: {} };
  });

  const openPromise = kluisPoort.openKluisKaart({
    service: 'crm',
    tabContext: 'tab-crm-reg',
    sourceOrigin: 'https://crm.tarasevych.com',
  });
  let paneelBtn: MiniNode | null = null;
  for (let i = 0; i < 100 && !paneelBtn; i += 1) {
    await new Promise((r) => setTimeout(r, 10));
    paneelBtn = docEl.querySelector('[data-kluis-naar-paneel="1"]');
  }
  check('kluis-poort kaart rendert [data-kluis-naar-paneel="1"]', Boolean(paneelBtn));
  if (paneelBtn) {
    const reactPropsKey = Object.keys(paneelBtn).find((k) => k.startsWith('__reactProps$'))!;
    flushSync(() => {
      (paneelBtn as unknown as Record<string, { onClick: () => void }>)[reactPropsKey].onClick();
    });
    const geopend = await openPromise;
    check(
      'openKluisKaart behoudt stand="paneel" en sessiekeuze na klik op naarPaneel',
      geopend === false && kluisPoort.kluisPoortStandNu() === 'paneel' && sessStorage.getItem('mr-kluis-naar-paneel:prive') === '1',
      `geopend=${geopend}, stand=${kluisPoort.kluisPoortStandNu()}, keuze=${sessStorage.getItem('mr-kluis-naar-paneel:prive')}`,
    );
  }
  kluisPoort.kluisPoortReset();

  // --- Regressie 4: agenten/gegevens.ts ruimte+account-isolatie + useJournaal prevVersieRef ---
  const voorkMod = await import('../../src/gedeelde-voorkeuren');
  const ruimteMod = await import('../../src/tech/ruimtes/ruimte-signaal');
  const evtMod = await import('../../src/canoniek-gebeurtenissen');
  const gegevensMod = await import('../../src/agenten/gegevens');

  voorkMod.zetWeergaveAccount('u-aaaaaaaa');
  ruimteMod.meldRuimte('prive');
  gegevensMod.resetAgentenGegevensCache();

  let jCalls = 0;
  let oCalls = 0;
  let jLastBody: Record<string, unknown> = {};
  const jRespByKey = (account: string, ruimte: string, soort: string) => ({
    items: [{ id: `j-${account}-${ruimte}-${soort || 'all'}`, at: Date.now(), actie: 'owner.mcp.tool', soort: soort || 'werk', resultaat: 'ok', onderwerp: null, details: {}, ipHash: null, apparaat: null, dienst: 'mcp' }],
    nextCursor: null,
  });
  g.fetch = async (input: unknown, init?: RequestInit) => {
    const url = String(input);
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : {};
    if (url === '/api/owner/agents/overzicht') {
      oCalls += 1;
      const acct = voorkMod.weergaveAccountNu() || 'anon';
      return new Response(JSON.stringify({ oauth: [], losgekoppeld: [], toestemmingen: {}, mcpUrl: `${acct}:${ruimteMod.huidigeRuimte()}`, now: Date.now() }), { status: 200 });
    }
    if (url === '/api/owner/agents/journaal') {
      jCalls += 1;
      jLastBody = body;
      const acct = voorkMod.weergaveAccountNu() || 'anon';
      return new Response(JSON.stringify(jRespByKey(acct, ruimteMod.huidigeRuimte(), String(body.soort || ''))), { status: 200 });
    }
    return new Response('{}', { status: 200 });
  };

  let ovSnap: { mcpUrl?: string } | null = null;
  let jSnap: ReturnType<typeof gegevensMod.useJournaal> | null = null;
  function ProbeAgenten({ soort, versie }: { soort: string; versie: number }) {
    ovSnap = gegevensMod.useOverzicht().data as { mcpUrl?: string } | null;
    jSnap = gegevensMod.useJournaal({ soort, onderwerp: '', limit: 100 }, true, versie);
    return createElement('div', null, 'agenten-probe');
  }
  const agHost = docMock.createElement('div') as unknown as Element;
  const agRoot = createRoot(agHost);
  flushSync(() => { agRoot.render(createElement(ProbeAgenten, { soort: '', versie: 0 })); });
  await new Promise((r) => setTimeout(r, 30));
  check(
    'agenten/gegevens laadt account+ruimte sleutel voor u-aaaaaaaa prive',
    oCalls === 1 && jCalls === 1 && ovSnap?.mcpUrl === 'u-aaaaaaaa:prive' && jSnap?.items?.[0]?.id === 'j-u-aaaaaaaa-prive-all',
    `o=${oCalls}, j=${jCalls}, url=${ovSnap?.mcpUrl}, jId=${jSnap?.items?.[0]?.id}`,
  );

  // Wissel naar technische ruimte (zelfde account): MOET nieuwe data ophalen, geen prive-cache lekken
  ruimteMod.meldRuimte('technisch');
  await new Promise((r) => setTimeout(r, 30));
  check(
    'RUIMTE_WISSEL_GEBEURTENIS isoleert overzicht+journaal per ruimte',
    oCalls === 2 && jCalls === 2 && ovSnap?.mcpUrl === 'u-aaaaaaaa:technisch' && jSnap?.items?.[0]?.id === 'j-u-aaaaaaaa-technisch-all',
    `o=${oCalls}, j=${jCalls}, url=${ovSnap?.mcpUrl}, jId=${jSnap?.items?.[0]?.id}`,
  );

  // Wissel naar u-bbbbbbbb + CANONICAL_AUTH_CHANGE: MOET nieuwe data ophalen, geen u-aaaaaaaa lekken
  voorkMod.zetWeergaveAccount('u-bbbbbbbb');
  (winMock.dispatchEvent as Function)(new (winMock.Event as { new(t: string): unknown })(evtMod.CANONICAL_AUTH_CHANGE));
  await new Promise((r) => setTimeout(r, 30));
  check(
    'CANONICAL_AUTH_CHANGE isoleert overzicht+journaal per account',
    oCalls === 3 && jCalls === 3 && ovSnap?.mcpUrl === 'u-bbbbbbbb:technisch' && jSnap?.items?.[0]?.id === 'j-u-bbbbbbbb-technisch-all',
    `o=${oCalls}, j=${jCalls}, url=${ovSnap?.mcpUrl}, jId=${jSnap?.items?.[0]?.id}`,
  );

  // useJournaal prevVersieRef: versie verhogen forceert refresh (jCalls 3 -> 4), filter wisselen laadt nieuwe bron (jCalls 4 -> 5),
  // en terugwisselen naar recente verse bron (versie ongewijzigd!) gebruikt cache zonder overbodige fetch (jCalls blijft 5).
  flushSync(() => { agRoot.render(createElement(ProbeAgenten, { soort: '', versie: 1 })); });
  await new Promise((r) => setTimeout(r, 25));
  const naVersieBump = jCalls;
  flushSync(() => { agRoot.render(createElement(ProbeAgenten, { soort: 'token', versie: 1 })); });
  await new Promise((r) => setTimeout(r, 25));
  const naFilterNaarToken = jCalls;
  flushSync(() => { agRoot.render(createElement(ProbeAgenten, { soort: '', versie: 1 })); });
  await new Promise((r) => setTimeout(r, 25));
  const naTerugNaarAll = jCalls;
  check(
    'useJournaal prevVersieRef vernieuwt bij versie-bump en hergebruikt verse cache bij filterterugkeer',
    naVersieBump === 4 && naFilterNaarToken === 5 && naTerugNaarAll === 5 && jLastBody.soort === 'token',
    `naVersieBump=${naVersieBump}, naFilterNaarToken=${naFilterNaarToken}, naTerugNaarAll=${naTerugNaarAll}`,
  );

  flushSync(() => { agRoot.unmount(); });
  ruimteMod.meldRuimte('prive');
  gegevensMod.resetAgentenGegevensCache();

  return einde();
}
