// Реальна React-передпереглядка mail.tarasevych.com із інтегрованими гнучкими групами (MAILGROEP-002).
// Використовує СПРАВЖНІ компоненти CanonicalChrome, MailSidebarNavigation, MailFunctionalView і MailComposeFloat,
// справжню систему тем/палітр (paletten.css + tokens.css) та офіційні логотипи (<Merk vorm="rond" />).
import '../../src/index.css';
import '../../src/ontwerp/fundament.css';
import '../../src/mobiel-ux.css';
import '../../src/maquette-kern/maquette-tokens.css';
import '../../src/maquette-kern/maquette-oppervlakken.css';
import '../../src/maquette-kern/maquette-klassiek.css';
import '../../src/platform/sluitknop.css';
import '../../src/thema/paletten.css';
import '../../src/platform/vensters.css';
import '../../src/ui-golf-11.css';
import '../../src/mail/mail-kern.css';
import '../../src/mail/mail-groepen-werk.css';

import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import CanonicalChrome, { type ShellTab, type ShellTheme } from '../../src/CanoniekOmlijsting';
import CanonicalAccountMenu from '../../src/CanoniekAccountMenu';
import MailTopProfielEnKanalenHub from '../../src/mail/MailTopProfielEnKanalenHub';
import MailSidebarNavigation from '../../src/MailZijbalkNavigatie';
import MailFunctionalView from '../../src/MailFunctioneelWeergave';
import MailComposeFloat from '../../src/MailOpstelZwevend';
import { defaultMenuPreferences } from '../../src/menu-voorkeuren';
import { idForTab, serviceTabs } from '../../src/canoniek-dienst';
import {
  MAIL_NAVIGEER_TAB_EVENT,
  mailGroepenWerkruimteBeheer,
} from '../../src/mail/mail-groepen-werkruimte-staat';
import {
  installeerMailGroep002Mock,
  resetMockState,
  simulateIncomingMessage,
} from './mailgroep-002-mock-api';

// Безпечний захист сховища й history для роботи під file:// та у пісочниці
try {
  window.localStorage.getItem('__probe__');
} catch {
  const mem = new Map<string, string>();
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => { mem.set(k, String(v)); },
      removeItem: (k: string) => { mem.delete(k); },
      clear: () => { mem.clear(); },
      key: (i: number) => [...mem.keys()][i] ?? null,
      get length() { return mem.size; },
    },
  });
}
try {
  window.sessionStorage.getItem('__probe__');
} catch {
  const mem = new Map<string, string>();
  Object.defineProperty(window, 'sessionStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => { mem.set(k, String(v)); },
      removeItem: (k: string) => { mem.delete(k); },
      clear: () => { mem.clear(); },
      key: (i: number) => [...mem.keys()][i] ?? null,
      get length() { return mem.size; },
    },
  });
}
(() => {
  const opaqueOrigin = !window.location.origin || window.location.origin === 'null';
  let cachesBlocked = opaqueOrigin;
  if (!cachesBlocked && 'caches' in window) {
    try {
      void window.caches.has('__probe__').catch(() => undefined);
    } catch {
      cachesBlocked = true;
    }
  }
  if (opaqueOrigin || cachesBlocked || !('caches' in window)) {
    const stores = new Map<string, Map<string, Response>>();
    const cacheFor = (name: string) => {
      let bag = stores.get(name);
      if (!bag) { bag = new Map(); stores.set(name, bag); }
      const keyOf = (req: RequestInfo | URL) => (req instanceof Request ? req.url : String(req));
      return {
        match: async (req: RequestInfo | URL) => bag!.get(keyOf(req))?.clone(),
        put: async (req: RequestInfo | URL, resp: Response) => { bag!.set(keyOf(req), resp.clone()); },
        delete: async (req: RequestInfo | URL) => bag!.delete(keyOf(req)),
        keys: async () => [...bag!.keys()].map((u) => new Request(u)),
        add: async () => undefined,
        addAll: async () => undefined,
        matchAll: async () => [] as Response[],
      };
    };
    try {
      Object.defineProperty(window, 'caches', {
        configurable: true,
        value: {
          open: async (name: string) => cacheFor(String(name)),
          has: async (name: string) => stores.has(String(name)),
          delete: async (name: string) => stores.delete(String(name)),
          keys: async () => [...stores.keys()],
          match: async () => undefined,
        },
      });
    } catch { /* negeer */ }
  }
  let bcBlocked = false;
  if ('BroadcastChannel' in window) {
    try {
      const ch = new BroadcastChannel('__probe__');
      ch.close();
    } catch {
      bcBlocked = true;
    }
  }
  if (bcBlocked || !('BroadcastChannel' in window)) {
    const bus = new Map<string, Set<{ onmessage: ((ev: MessageEvent) => void) | null; emit: (data: unknown) => void }>>();
    class MockBroadcastChannel {
      name: string;
      onmessage: ((ev: MessageEvent) => void) | null = null;
      private listeners = new Set<(ev: MessageEvent) => void>();
      constructor(name: string) {
        this.name = String(name);
        let set = bus.get(this.name);
        if (!set) { set = new Set(); bus.set(this.name, set); }
        set.add(this as any);
      }
      emit = (data: unknown) => {
        const ev = new MessageEvent('message', { data });
        this.onmessage?.(ev);
        for (const fn of this.listeners) fn(ev);
      };
      postMessage(data: unknown) {
        for (const peer of bus.get(this.name) || []) {
          if (peer !== (this as any)) peer.emit(data);
        }
      }
      close() { bus.get(this.name)?.delete(this as any); }
      addEventListener(_t: string, fn: EventListenerOrEventListenerObject) {
        if (typeof fn === 'function') this.listeners.add(fn as any);
      }
      removeEventListener(_t: string, fn: EventListenerOrEventListenerObject) {
        if (typeof fn === 'function') this.listeners.delete(fn as any);
      }
      dispatchEvent() { return true; }
    }
    try {
      Object.defineProperty(window, 'BroadcastChannel', { configurable: true, value: MockBroadcastChannel });
    } catch { /* negeer */ }
  }
  try {
    void document.cookie;
  } catch {
    const cookieJar = new Map<string, string>();
    try {
      Object.defineProperty(document, 'cookie', {
        configurable: true,
        get: () => [...cookieJar.entries()].map(([k, v]) => `${k}=${v}`).join('; '),
        set: (raw: string) => {
          const part = String(raw || '').split(';')[0] || '';
          const eq = part.indexOf('=');
          if (eq <= 0) return;
          const k = part.slice(0, eq).trim();
          const v = part.slice(eq + 1).trim();
          if (/max-age=0/i.test(String(raw)) || /expires=Thu,\s*01 Jan 1970/i.test(String(raw))) cookieJar.delete(k);
          else cookieJar.set(k, v);
        },
      });
    } catch { /* negeer */ }
  }
  try {
    const req = window.indexedDB?.open('__probe__');
    if (req) req.onerror = () => undefined;
  } catch {
    try {
      Object.defineProperty(window, 'indexedDB', { configurable: true, value: undefined });
    } catch { /* negeer */ }
  }
})();
const origPush = window.history.pushState.bind(window.history);
const origReplace = window.history.replaceState.bind(window.history);
function dispatchPreviewRoute(u?: string | URL | null) {
  if (!u) return;
  try {
    const raw = String(u);
    const parsed = raw.startsWith('http://') || raw.startsWith('https://')
      ? new URL(raw)
      : new URL(raw, 'https://mail.tarasevych.com');
    window.dispatchEvent(new CustomEvent('tsv:preview-route', {
      detail: { path: parsed.pathname, hash: parsed.hash },
    }));
  } catch { /* negeer */ }
}
window.history.pushState = (s, t, u) => {
  dispatchPreviewRoute(u);
  try { origPush(s, t, u); } catch { /* file:// */ }
};
window.history.replaceState = (s, t, u) => {
  dispatchPreviewRoute(u);
  try { origReplace(s, t, u); } catch { /* file:// */ }
};

installeerMailGroep002Mock();

type ThemaOptie = {
  id: string;
  label: string;
  palet: 'kleur' | 'maquette' | 'klassiek-wit' | 'klassiek-zwart';
  modus: 'light' | 'dark';
};

const THEMA_OPTIES: ThemaOptie[] = [
  { id: 'kleur-light', label: 'Колір · Світла', palet: 'kleur', modus: 'light' },
  { id: 'kleur-dark', label: 'Колір · Темна', palet: 'kleur', modus: 'dark' },
  { id: 'maquette-light', label: 'Макет · Світла', palet: 'maquette', modus: 'light' },
  { id: 'maquette-dark', label: 'Макет · Темна', palet: 'maquette', modus: 'dark' },
  { id: 'wit-light', label: 'Біла класика', palet: 'klassiek-wit', modus: 'light' },
  { id: 'zwart-dark', label: 'Чорна класика', palet: 'klassiek-zwart', modus: 'dark' },
];

function pasThemaToe(opt: ThemaOptie) {
  const root = document.documentElement;
  root.classList.remove(
    'palet-kleur', 'palet-maquette', 'palet-klassiek-wit', 'palet-klassiek-zwart',
    'theme-light', 'theme-dark', 'donker',
  );
  root.classList.add(`palet-${opt.palet}`, `theme-${opt.modus}`);
  if (opt.modus === 'dark') root.classList.add('donker');
  root.setAttribute('data-presentation-service', 'mail');
  root.lang = 'uk';
}

const MAIL_TABS: ShellTab[] = [
  { id: 'inbox', label: 'Вхідні', icon: 'inbox' },
  { id: 'starred', label: 'Із зірочкою', icon: 'star' },
  { id: 'sent', label: 'Надіслані', icon: 'sent' },
  { id: 'drafts', label: 'Чернетки', icon: 'drafts' },
  { id: 'accounts', label: 'Скриньки', icon: 'accounts' },
  { id: 'settings', label: 'Налаштування', icon: 'settings' },
];

function PreviewApp() {
  const [heeftOnderDok, setHeeftOnderDok] = useState(false);
  useEffect(() => {
    const meet = () => {
      const el = document.querySelector('.google-mail-reader [data-mail-onder-antwoord-dok], [data-mail-groep-lezer]');
      const r = el?.getBoundingClientRect();
      setHeeftOnderDok(Boolean(r && r.width > 0 && r.height > 0));
    };
    meet();
    const obs = new MutationObserver(meet);
    obs.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'hidden', 'style'] });
    window.addEventListener('resize', meet);
    return () => {
      obs.disconnect();
      window.removeEventListener('resize', meet);
    };
  }, []);
  const [themaId, setThemaId] = useState('kleur-light');
  const [tab, setTab] = useState('inbox');
  const [pendingHash, setPendingHash] = useState('');
  const [resetKey, setResetKey] = useState(0);
  const [demoInfo, setDemoInfo] = useState('');
  const [accountOpenReq, setAccountOpenReq] = useState(0);
  const [accountCloseReq] = useState(0);
  const huidigThema = THEMA_OPTIES.find((x) => x.id === themaId) || THEMA_OPTIES[0];

  useEffect(() => {
    if (accountOpenReq <= 0) return;
    const id = window.setTimeout(() => setAccountOpenReq(0), 0);
    return () => window.clearTimeout(id);
  }, [accountOpenReq]);

  useEffect(() => {
    pasThemaToe(huidigThema);
  }, [huidigThema]);

  useEffect(() => {
    const onNavTab = (e: Event) => {
      const doel = String((e as CustomEvent<{ tab?: string }>).detail?.tab || '').trim();
      if (doel && serviceTabs.mail.includes(doel)) setTab(doel);
    };
    window.addEventListener(MAIL_NAVIGEER_TAB_EVENT, onNavTab);
    return () => window.removeEventListener(MAIL_NAVIGEER_TAB_EVENT, onNavTab);
  }, []);

  useEffect(() => {
    const onRoute = (e: Event) => {
      const det = (e as CustomEvent<{ path?: string; hash?: string }>).detail || {};
      const seg = String(det.path || '').split('/').filter(Boolean).pop() || '';
      const resolved = seg ? idForTab(seg) : 'inbox';
      if (serviceTabs.mail.includes(resolved)) setTab(resolved);
      if (det.hash) setPendingHash(det.hash);
    };
    window.addEventListener('tsv:preview-route', onRoute);
    return () => window.removeEventListener('tsv:preview-route', onRoute);
  }, []);

  useEffect(() => {
    if (!pendingHash) return;
    const id = pendingHash.replace(/^#/, '');
    const timer = window.setTimeout(() => {
      document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      setPendingHash('');
    }, 60);
    return () => window.clearTimeout(timer);
  }, [pendingHash, tab]);

  const shellTheme: ShellTheme = huidigThema.modus;
  const menuItems = defaultMenuPreferences();

  return (
    <>
      <div
        role="region"
        aria-label="Панель керування реальним прев’ю"
        style={{
          position: 'fixed',
          bottom: heeftOnderDok ? 62 : 10,
          left: heeftOnderDok ? 68 : 12,
          maxWidth: 'calc(100vw - 88px)',
          zIndex: 280000,
          display: 'inline-flex',
          alignItems: 'center',
          gap: 6,
          overflowX: 'auto',
          whiteSpace: 'nowrap',
          padding: '5px 10px',
          background: 'color-mix(in srgb, var(--panel) 92%, transparent)',
          backdropFilter: 'blur(14px)',
          border: '1px solid var(--line)',
          borderRadius: 999,
          boxShadow: '0 8px 28px rgba(0,0,0,.16)',
          color: 'var(--text)',
          fontSize: 11.5,
        }}
      >
        <strong style={{ whiteSpace: 'nowrap', fontSize: 11 }}>Прев’ю</strong>
        <select
          aria-label="Тема оформлення"
          value={themaId}
          onChange={(e) => setThemaId(e.target.value)}
          style={{
            height: 26,
            minHeight: 26,
            maxHeight: 26,
            maxWidth: 126,
            padding: '0 8px',
            border: '1px solid var(--line)',
            borderRadius: 999,
            background: 'var(--surface)',
            color: 'var(--text)',
            fontSize: 11.5,
            fontWeight: 600,
            flex: '0 0 auto',
          }}
        >
          {THEMA_OPTIES.map((o) => (
            <option key={o.id} value={o.id}>{o.label}</option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => {
            mailGroepenWerkruimteBeheer.openGroepVenster('grp-auto');
            mailGroepenWerkruimteBeheer.openGroepVenster('grp-peugeot');
            mailGroepenWerkruimteBeheer.zetVensterIngeklapt('groep:grp-auto', false);
            mailGroepenWerkruimteBeheer.zetVensterIngeklapt('groep:grp-peugeot', false);
            setDemoInfo('2 вікна');
          }}
          style={{
            height: 26,
            minHeight: 26,
            maxHeight: 26,
            padding: '0 10px',
            border: '1px solid var(--accent)',
            borderRadius: 999,
            background: 'var(--accent-soft)',
            color: 'var(--text)',
            fontSize: 11.5,
            fontWeight: 650,
            cursor: 'pointer',
            flex: '0 0 auto',
          }}
        >
          Відкрити 2 вікна груп
        </button>
        <button
          type="button"
          onClick={() => {
            const m = simulateIncomingMessage();
            mailGroepenWerkruimteBeheer.vraagHerlaad();
            setDemoInfo(`+${m.id}`);
          }}
          style={{
            height: 26,
            minHeight: 26,
            maxHeight: 26,
            padding: '0 10px',
            border: '1px solid var(--line)',
            borderRadius: 999,
            background: 'var(--surface)',
            color: 'var(--text)',
            fontSize: 11.5,
            fontWeight: 600,
            cursor: 'pointer',
            flex: '0 0 auto',
          }}
        >
          Новий лист (анти-стрибок)
        </button>
        <button
          type="button"
          onClick={() => {
            resetMockState();
            mailGroepenWerkruimteBeheer.vraagHerlaad();
            setResetKey((v) => v + 1);
            setDemoInfo('Скинуто');
          }}
          style={{
            height: 26,
            minHeight: 26,
            maxHeight: 26,
            padding: '0 10px',
            border: '1px solid var(--line)',
            borderRadius: 999,
            background: 'var(--surface)',
            color: 'var(--text)',
            fontSize: 11.5,
            fontWeight: 600,
            cursor: 'pointer',
            flex: '0 0 auto',
          }}
        >
          Скинути демо
        </button>
        {demoInfo && <span style={{ color: 'var(--accent)', fontWeight: 600 }}>{demoInfo}</span>}
      </div>

      <div style={{ minHeight: '100vh' }}>
        <CanonicalChrome
          key={resetKey}
          lang="uk"
          theme={shellTheme}
          current="mail"
          items={menuItems}
          tabs={MAIL_TABS}
          activeTab={tab}
          onNavigateService={() => undefined}
          onNavigateTab={(id) => setTab(id)}
          account={
            <MailTopProfielEnKanalenHub
              enabled
              lang="uk"
              siteUser={{
                name: 'Тарасевич Павло',
                email: 'pavlo@tarasevych.com',
                picture: '',
              }}
              mailAccounts={[
                { id: 'g-main', email: 'tarasevych.pavlo@gmail.com', displayName: 'Тарасевич Павло', picture: '' },
                { id: 'g-work', email: 'tarasevych.work@gmail.com', displayName: 'Павло · Робота', picture: '' },
              ]}
              onOpenSiteAccount={() => setAccountOpenReq((v) => v + 1)}
            >
              <CanonicalAccountMenu
                lang="uk"
                theme={shellTheme}
                user={{
                  id: 'mock-owner',
                  email: 'pavlo@tarasevych.com',
                  name: 'Тарасевич Павло',
                }}
                openRequest={accountOpenReq}
                closeRequest={accountCloseReq}
                onAddAccount={() => setDemoInfo('Додавання нового акаунта у прев’ю')}
                onLanguage={() => undefined}
                onTheme={(next) => {
                  const found = THEMA_OPTIES.find((x) => x.modus === (next === 'dark' || next === 'plum-dark' ? 'dark' : 'light'));
                  if (found) setThemaId(found.id);
                }}
                onLoadAccounts={async () => [
                  {
                    grantId: 'gr-owner',
                    user: {
                      id: 'mock-owner',
                      email: 'pavlo@tarasevych.com',
                      name: 'Тарасевич Павло',
                    },
                    lastUsedAt: Date.now(),
                    expiresAt: Date.now() + 86400_000,
                    current: true,
                  },
                ]}
                onManage={() => setTab('settings')}
                onSettings={() => setTab('settings')}
              />
            </MailTopProfielEnKanalenHub>
          }
          notificationScope="mock-owner"
          localNavigation={
            <MailSidebarNavigation
              lang="uk"
              activeTab={tab}
              sourceOrigin="https://mail.tarasevych.com"
              tabContext="mailgroep-002-preview"
              ownerUserId="mock-owner"
              sessionReady
              onNavigate={(id) => setTab(id)}
            />
          }
        >
          <MailFunctionalView
            lang="uk"
            tab={tab}
            userId="mock-owner"
            userName="Тарасевич Павло"
            sourceOrigin="https://mail.tarasevych.com"
            tabContext="mailgroep-002-preview"
            homeSignal={0}
            sessionReady
            onFocusChange={() => undefined}
          />
        </CanonicalChrome>
        <MailComposeFloat
          lang="uk"
          sourceOrigin="https://mail.tarasevych.com"
          tabContext="mailgroep-002-preview"
          ownerUserId="mock-owner"
          sessionReady
        />
      </div>
    </>
  );
}

pasThemaToe(THEMA_OPTIES[0]);
createRoot(document.getElementById('root')!).render(<PreviewApp />);
