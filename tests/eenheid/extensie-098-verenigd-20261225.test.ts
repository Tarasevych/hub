// EXT098-001 (25.12.2026): перевірка об’єднаного робочого середовища «Оглядач і розширення» (Варіант Б),
// розширення 0.9.8 (дії на сайтах ШІ за матрицею, кольоровий вказівник агента, групи вкладок Chrome, діагностичний журнал дій),
// зворотної сумісності підпису доменів із 0.9.7, міграції стелі 0390 та людських назв прав у розділі «Доступи».
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { checker } from './hulp/nep-google';
import { nepBrowser } from './hulp/nep-browser';
import { signCommand } from '../../backend/connectors-crypto';
import * as TS from '../../shared/extensie-ontgrendeling';
import { extensieFoutUitleg } from '../../shared/extensie-matrix';
import { MARKERING_ACTIES } from '../../shared/markering-agenten';
import { filterPubliek } from '../../src/extensie/extensie-live';
import { bouwRijen, capMens, normExtStatus } from '../../src/agenten/toegang/model';
import { techDuren } from '../../src/agenten/toegang/MijnToegang';
import { domeinenVoorVersie } from '../../backend/extensie-ontgrendeling';

const W = process.cwd();
const ID = 'ofpffonakgjioahgfejmiblfmbkobmmi';
const BASIS = `chrome-extension://${ID}/`;
const USER = 'user-098';
const KP = randomBytes(32).toString('base64url');
const CYRILLISCH = /[Ѐ-ӿ]/;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function tot(fn: () => boolean, ms = 3000) {
  const eind = Date.now() + ms;
  while (Date.now() < eind) { if (fn()) return true; await sleep(10); }
  return false;
}

export async function main(): Promise<number> {
  const { check, einde } = checker('extensie-098-verenigd-20261225');

  // ---------------------------------------------------------------- 1. Міграція 0390 та сумісність доменів 0.9.7 ↔ 0.9.8
  {
    const sql = readFileSync(join(W, 'migrations/0390_extensie_098_plafond_herstel.sql'), 'utf8');
    check(
      '0390: ідемпотентне підняття стелі 30 дн / 480 хв → 366 дн / 527040 хв і розширення agent_commands_type_check',
      sql.includes('527040') && sql.includes('366') && sql.includes("'browser.tab_group'") && sql.includes("'browser.action_log'") && !/\r\n/.test(sql),
    );

    const alle11 = [...TS.ADMIN_HOSTS_TOEGESTAAN];
    const voor097 = domeinenVoorVersie(alle11, 'technisch', '0.9.7');
    const voor098 = domeinenVoorVersie(alle11, 'technisch', '0.9.8');
    const voorOnbekend = domeinenVoorVersie(alle11, 'technisch', null);
    check(
      'domeinenVoorVersie: 0.9.7 отримує ≤ 10 піддоменів без crm.tarasevych.com; 0.9.8 і нова сесія — усі 11 піддоменів',
      alle11.length === 11 && voor097.length === 10 && !voor097.includes('crm.tarasevych.com')
      && voor098.length === 11 && voor098.includes('crm.tarasevych.com') && voorOnbekend.length === 11,
      JSON.stringify({ voor097, voor098 }),
    );
  }

  // ---------------------------------------------------------------- 2. Точне пояснення EXTENSIE_HOST та синхронізація markering-agenten
  {
    const foutAdminInPrive = extensieFoutUitleg('EXTENSIE_HOST: admin.tarasevych.com is outside allowed hosts', {
      ruimte: 'prive',
      doel: 'https://admin.tarasevych.com/updates',
    });
    const foutGewoon = extensieFoutUitleg('EXTENSIE_HOST: claude.ai is outside allowed hosts', {
      ruimte: 'prive',
      doel: 'https://claude.ai/new',
    });
    check(
      'extensieFoutUitleg: пояснює звернення приватного слота до admin.*/api.* окремо від звичайної вимкненої сторінки',
      !!foutAdminInPrive && /технічн/i.test(foutAdminInPrive.uk) && /technisch/i.test(foutAdminInPrive.nl)
      && !!foutGewoon && /сторінк/i.test(foutGewoon.uk),
      JSON.stringify({ foutAdminInPrive, foutGewoon }),
    );

    const extMark = await import(pathToFileURL(join(W, 'extension/markering-agenten.js')).href);
    check(
      'markering-agenten: TS і JS мають однакові підписи для всіх команд включно з browser.tab_group і browser.action_log',
      JSON.stringify(MARKERING_ACTIES) === JSON.stringify(extMark.MARKERING_ACTIES)
      && Array.isArray(MARKERING_ACTIES['browser.tab_group']) && Array.isArray(MARKERING_ACTIES['browser.action_log']),
    );
  }

  // ---------------------------------------------------------------- 3. extensie-live.ts та людські підписи у #toegang
  {
    const pub = filterPubliek({
      versie: '0.9.8',
      aiSitesRecht: true,
      prive: {
        gekoppeld: true,
        verbonden: true,
        staat: 'ontgrendeld',
        domeinen: ['hub.tarasevych.com', 'crm.tarasevych.com', 'claude.ai', 'evil.example'],
      },
    });
    check(
      'filterPubliek: зберігає crm.tarasevych.com і claude.ai у prive.domeinen, відкидає сторонні домени й читає aiSitesRecht',
      pub?.aiSitesRecht === true
      && JSON.stringify(pub?.prive?.domeinen) === '["hub.tarasevych.com","crm.tarasevych.com","claude.ai"]',
      JSON.stringify(pub),
    );

    const nu = Date.now();
    const rijen = bouwRijen({
      oauth: [{ id: 'o1', naam: 'Claude', scope: 'machines mail', ruimte: 'prive', sinds: nu - 1000, laatst: nu, tot: nu + 86_400_000 }],
      tokens: [],
      apparaten: [],
      grants: [],
      ext: normExtStatus({ agenten: [], recht: { prive: { mag: true, caps: ['browser.read'], maxDagen: 366 }, technisch: null }, nu }),
    }, nu);
    check(
      'toegang/model: перекладає scope "machines" і "mail" людською мовою, знає browser.console/script і не обрізає maxDagen=366 до 30',
      rijen[0]?.wat[0]?.[0] === 'пристрої та оглядач' && rijen[0]?.wat[0]?.[1] === 'apparaten en browser'
      && rijen[0]?.wat[1]?.[0] === 'пошта'
      && capMens('browser.console')[0] === 'консоль і мережа' && capMens('browser.script')[0] === 'виконувати скрипти'
      && normExtStatus({ recht: { prive: { mag: true, maxDagen: 366 } } }).recht.prive.maxDagen === 366
      && techDuren(nu + 2000 * 60_000, nu).includes(1440),
      JSON.stringify(rijen[0]?.wat),
    );
  }

  // ---------------------------------------------------------------- 4. Варіант Б: єдиний екран в AgentenCentraalSysteem і BrowserEnAgenten
  {
    nepBrowser('https://mcp.tarasevych.com/agents#extensie');
    const { default: BrowserEnAgenten } = await import('../../src/extensie/BrowserEnAgenten');
    const { default: AgentenCentraalSysteem } = await import('../../src/agenten/centraal/AgentenCentraalSysteem');

    const htmlBeaUk = renderToStaticMarkup(createElement(BrowserEnAgenten, { tr: (u: string) => u, verenigd: true }));
    const htmlBeaNl = renderToStaticMarkup(createElement(BrowserEnAgenten, { tr: (_u: string, n: string) => n, verenigd: true }));
    const nlTekst = htmlBeaNl.replace(/<[^>]*?\b(?:title|aria-label|placeholder)="([^"]*)"[^>]*>/g, ' $1 ').replace(/<[^>]+>/g, ' ');
    check(
      'BrowserEnAgenten (verenigd): рендерить шапку розширення, підключення, слоти, матрицю, журнал, кольори та вбудований ШІ без <h2>, <style> і кирилиці в nl',
      htmlBeaUk.includes('data-bea-verenigd="1"')
      && htmlBeaUk.includes('data-ag-blok="browser-verbinding"')
      && htmlBeaUk.includes('data-ag-blok="browser-sloten"')
      && htmlBeaUk.includes('data-ag-blok="browser-matrix"')
      && htmlBeaUk.includes('data-ag-blok="browser-weigeringen"')
      && htmlBeaUk.includes('data-lai-compact="1"')
      && !htmlBeaUk.includes('<h2') && !/<style[\s>]/.test(htmlBeaUk)
      && !CYRILLISCH.test(nlTekst),
      CYRILLISCH.test(nlTekst) ? nlTekst.match(/[Ѐ-ӿ][^\s]{0,30}/)?.[0] : '',
    );

    const htmlCentraalUk = renderToStaticMarkup(createElement(AgentenCentraalSysteem, { tr: (u: string) => u, eigenaarProp: true }));
    check(
      'AgentenCentraalSysteem: хеш #extensie відкриває єдиний об’єднаний екран «Оглядач і розширення» (Варіант Б)',
      htmlCentraalUk.includes('data-bea-verenigd="1"') && htmlCentraalUk.includes('Підключені оглядачі та встановлення розширення'),
    );
  }

  // ---------------------------------------------------------------- 5. Розширення 0.9.8: browser.tab_group з кольором агента
  {
    class NepWS {
      static alle: NepWS[] = [];
      static OPEN = 1;
      readyState = 0; sent: any[] = [];
      onopen: ((...a: any[]) => any) | null = null;
      onmessage: ((...a: any[]) => any) | null = null;
      onclose: ((...a: any[]) => any) | null = null;
      constructor(_url: string) { NepWS.alle.push(this); setTimeout(() => { this.readyState = 1; void this.onopen?.(); }, 0); }
      send(s: string) { this.sent.push(JSON.parse(s)); }
      close() { this.readyState = 3; void this.onclose?.({ code: 1000 }); }
      ontvang(m: unknown) { void this.onmessage?.({ data: JSON.stringify(m) }); }
    }
    const g = globalThis as Record<string, any>;
    const oud = { chrome: g.chrome, fetch: g.fetch, WebSocket: g.WebSocket, indexedDB: g.indexedDB };
    const tabs: Array<{ id: number; url: string; active: boolean; windowId: number; title: string; groupId?: number }> = [
      { id: 21, url: 'https://hub.tarasevych.com/', active: true, windowId: 1, title: 'Hub', groupId: -1 },
    ];
    const groepen: Array<{ id: number; title: string; color: string; collapsed: boolean; windowId: number }> = [];
    const L = { intern: [] as Array<(...a: any[]) => any>, extern: [] as Array<(...a: any[]) => any> };
    const ev = (lijst?: Array<(...a: any[]) => any>) => ({ addListener: (f: (...a: any[]) => any) => { lijst?.push(f); }, removeListener: () => undefined });
    const leeg = (): any => new Proxy(function () { /* nep */ }, { get: (_t, k) => (k === 'then' ? undefined : leeg()), apply: () => Promise.resolve(undefined) });
    const opslag = (o: Record<string, any>) => ({
      get: async (k?: string | string[]) => { if (k === undefined) return { ...o }; const ks = Array.isArray(k) ? k : [k]; return Object.fromEntries(ks.filter((x) => x in o).map((x) => [x, structuredClone(o[x])])); },
      set: async (n: Record<string, any>) => { for (const [k, v] of Object.entries(n)) o[k] = structuredClone(v); },
      remove: async (k: string | string[]) => { for (const x of Array.isArray(k) ? k : [k]) delete o[x]; },
      setAccessLevel: async () => undefined,
    });
    const dbs = new Map<string, Map<string, Map<string, unknown>>>();
    g.indexedDB = {
      open(naam: string) {
        const r: any = {};
        setTimeout(() => {
          const nieuw = !dbs.has(naam);
          if (nieuw) dbs.set(naam, new Map());
          const stores = dbs.get(naam)!;
          r.result = {
            objectStoreNames: { contains: (n: string) => stores.has(n) },
            createObjectStore: (n: string) => { stores.set(n, new Map()); },
            transaction: (n: string) => {
              const m = stores.get(n)!; const tx: any = {};
              tx.objectStore = () => ({ get: (k: string) => ({ result: structuredClone(m.get(k)) }), put: (v: unknown, k: string) => { m.set(k, structuredClone(v)); return {}; }, delete: (k: string) => { m.delete(k); return {}; } });
              setTimeout(() => tx.oncomplete?.(), 0);
              return tx;
            },
          };
          if (nieuw) r.onupgradeneeded?.();
          r.onsuccess?.();
        }, 0);
        return r;
      },
    };
    g.fetch = async (url: string) => {
      const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });
      const u = String(url);
      if (u.endsWith('/api/owner/agents/pair')) return json({ token: 'tok-p', agentId: 'ag-p', userId: USER, commandKey: KP, ruimte: 'prive' });
      if (u.endsWith('/api/owner/agents/ws-ticket')) return json({ ticket: 't-p' });
      if (u.endsWith('/api/owner/agents/self')) return json({ enabled: true, active: true, ruimte: 'prive', techRecht: false, email: 'u@test.invalid' });
      return json({}, 404);
    };
    g.WebSocket = NepWS;
    g.chrome = new Proxy({
      runtime: {
        id: ID, getURL: (p: string) => `${BASIS}${p}`, getManifest: () => JSON.parse(readFileSync(join(W, 'extension/manifest.json'), 'utf8')),
        onMessage: ev(L.intern), onMessageExternal: ev(L.extern), onInstalled: ev(), onStartup: ev(), openOptionsPage: async () => undefined, sendMessage: async () => undefined,
      },
      storage: { local: opslag({}), session: opslag({}), onChanged: ev() },
      alarms: { create: () => undefined, clear: async () => true, onAlarm: ev() },
      tabs: {
        query: async () => tabs.map((t) => ({ ...t })),
        get: async (id: number) => ({ ...tabs.find((t) => t.id === id)! }),
        sendMessage: async () => ({ ok: true, data: { claim: `${USER}:s`, profiel: 'gebruiker' } }),
        create: async (o: any) => { const nt = { id: 22, url: o.url, active: true, windowId: 1, title: 'Mail', groupId: -1 }; tabs.push(nt); return { ...nt }; },
        group: async (o: any) => {
          const gid = o.groupId ?? 77;
          if (!groepen.some((x) => x.id === gid)) groepen.push({ id: gid, title: '', color: 'grey', collapsed: false, windowId: 1 });
          for (const id of o.tabIds) { const t = tabs.find((x) => x.id === id); if (t) t.groupId = gid; }
          return gid;
        },
        ungroup: async (ids: number[]) => { for (const id of ids) { const t = tabs.find((x) => x.id === id); if (t) t.groupId = -1; } },
        onUpdated: { addListener: (f: any) => { setTimeout(() => f(22, { status: 'complete' }), 10); }, removeListener: () => undefined },
        onRemoved: ev(), onActivated: ev(),
      },
      tabGroups: {
        query: async (q: any = {}) => groepen.filter((gr) => !q.title || gr.title === q.title).map((gr) => ({ ...gr })),
        update: async (gid: number, upd: any) => { const gr = groepen.find((x) => x.id === gid); if (gr) Object.assign(gr, upd); return gr; },
      },
      permissions: { contains: async () => false, onAdded: ev(), onRemoved: ev() },
      scripting: { executeScript: async () => [{}] },
      webRequest: { onBeforeRequest: ev(), onCompleted: ev(), onErrorOccurred: ev() },
      debugger: leeg(), action: leeg(), sidePanel: leeg(), windows: leeg(),
    } as Record<string, unknown>, { get: (t, k) => (k in t ? t[k as string] : leeg()) });

    try {
      const map = mkdtempSync(join(tmpdir(), 'mr-ext098-'));
      cpSync(join(W, 'extension'), map, { recursive: true });
      writeFileSync(join(map, 'native.js'), `export function maakNative() { return { start() { return this.info(); }, stop() { return this.info(); }, info() { return { toegestaan: false, verbonden: false }; } }; }\n`);
      await import(`${pathToFileURL(join(map, 'background.js')).href}?v=${Date.now()}`);
      const vraag = (f: (...a: any[]) => any, m: unknown, s: unknown) => new Promise<any>((kl) => { f(m, s, kl); setTimeout(() => kl('TIMEOUT'), 4000); });
      await vraag(L.extern[0], { type: 'PAIR', code: 'CODE098A', name: 'Chrome' }, { origin: 'https://mcp.tarasevych.com', url: 'https://mcp.tarasevych.com/agents' });
      await tot(() => NepWS.alle.length === 1);
      const ws = NepWS.alle[0];
      ws.ontvang({ t: 'ready' });
      await sleep(40);
      await vraag(L.intern[0], { op: 'account', claim: { userId: USER, sessionTag: 's' }, profiel: 'gebruiker' }, { id: ID, url: tabs[0].url, origin: 'https://hub.tarasevych.com', tab: { id: 21, url: tabs[0].url } });
      ws.ontvang({ t: 'settings', epoch: 1, caps: [{ capability: 'browser.read', domains: [] }, { capability: 'browser.navigate', domains: [] }], blocked: false });
      const gr: TS.Ontgrendeling = {
        v: 2, gid: randomUUID(), agentId: 'ag-p', userId: USER, ruimte: 'prive',
        caps: ['browser.read', 'browser.navigate'], domeinen: ['hub.tarasevych.com', 'mail.tarasevych.com'],
        lokaal: false, iat: Date.now() - 1000, exp: Date.now() + 600_000, nonce: randomBytes(16).toString('base64url'),
      };
      const sig = createHmac('sha256', Buffer.from(KP, 'base64url')).update(TS.ontgrendelTekst(gr)).digest('hex');
      ws.ontvang({ t: 'ontgrendeling', grant: gr, sig });
      await sleep(40);

      const id = 'tg-1'; const exp = Date.now() + 60_000;
      const params = { action: 'open', url: 'https://mail.tarasevych.com/' };
      ws.ontvang({ t: 'cmd', id, type: 'browser.tab_group', params, exp, sig: signCommand(KP, id, 'browser.tab_group', params, exp), ai: { naam: 'Claude', slug: 'claude' } });
      await tot(() => ws.sent.some((m) => m.t === 'result' && m.id === id));
      const res = ws.sent.find((m) => m.t === 'result' && m.id === id);
      check(
        'browser.tab_group (open): відкриває вкладку у групі з назвою та кольором активного агента (Claude → orange)',
        res?.ok === true && res.data?.groupId === 77 && res.data?.title === 'Claude' && res.data?.color === 'orange',
        JSON.stringify(res),
      );
    } finally {
      g.chrome = oud.chrome; g.fetch = oud.fetch; g.WebSocket = oud.WebSocket; g.indexedDB = oud.indexedDB;
    }
  }

  return einde();
}
