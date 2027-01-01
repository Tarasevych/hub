// Єдине канонічне визначення активної служби піддомену, контексту сеансу та перевірки префікса 'anon'
// для всіх панелей пам’яті, робочих потоків, екосистеми ШІ та керування агентами (mcp.*, ai.*, hub.*, admin.*).
import { serviceIds, type CanonicalService } from '../canoniek-dienst';
import { sessieDienst } from '../canoniek-navigatie';
import { viewAccountForService } from '../domein-weergave-cache';
import { weergaveAccountNu } from '../gedeelde-voorkeuren';
import { ecosystemSessionHint, ecosystemTabContext } from '../tab-context';
import { zijbalkScopeNu, zijbalkServerDienst } from '../zijbalk-voorkeuren';
import { foutCode, RECHT_CODE, RECHT_UITLEG } from '../agenten/fouten';

type Tr = (uk: string, nl: string) => string;

const HOST_VOORVOEGSELS: Readonly<Record<string, CanonicalService>> = {
  hub: 'hub',
  ai: 'ai',
  mail: 'mail',
  cloud: 'cloud',
  github: 'github',
  crm: 'crm',
  huis: 'huis',
  connect: 'connect',
  id: 'identity',
  identity: 'identity',
  api: 'api',
  admin: 'admin',
  mcp: 'mcp',
};

function isCanonicalService(waarde: string): waarde is CanonicalService {
  return (serviceIds as readonly string[]).includes(waarde);
}

/**
 * Повертає канонічну службу поточного піддомену, щоб `body.service` у запитах `/api/owner/*`
 * завжди точно збігався з очікуванням `ownerRequireSession` (`ownerService`).
 */
export function huidigeHostDienst(fallback: CanonicalService = 'ai'): CanonicalService {
  const bevestigd = zijbalkServerDienst();
  if (bevestigd && isCanonicalService(bevestigd)) return bevestigd;

  if (typeof window !== 'undefined' && window.__TSV_CANONICAL_SERVICE__) {
    try {
      const d = sessieDienst();
      if (d && isCanonicalService(d)) return d;
    } catch {
      /* перехід до розбору location */
    }
  }

  if (typeof location !== 'undefined') {
    const host = String(location.hostname || '').trim().toLowerCase();
    if (host === 'localhost' || host === '127.0.0.1' || host === '[::1]') {
      try {
        const q = String(new URLSearchParams(location.search || '').get('service') || '').trim().toLowerCase();
        if (q && isCanonicalService(q)) return q;
      } catch {
        /* ігноруємо пошкоджений рядок запиту */
      }
      return fallback;
    }
    const eersteDeel = host.split('.')[0] || '';
    const gemapt = HOST_VOORVOEGSELS[eersteDeel];
    if (gemapt) return gemapt;
  }

  return fallback;
}

export function ecosysteemSessieLichaam(fallback: CanonicalService = 'ai'): {
  service: CanonicalService;
  tabContext: string;
  sourceOrigin: string;
} {
  return {
    service: huidigeHostDienst(fallback),
    tabContext: ecosystemTabContext(),
    sourceOrigin: typeof location !== 'undefined' ? location.origin : '',
  };
}

/** Інженерний інваріант: перевірка неавтентифікованого стану виключно через префікс ('anon' або 'anon:*'). */
export function isAnoniemScope(scope?: string | null): boolean {
  const s = String(scope ?? '').trim();
  return !s || s === 'anon' || s.startsWith('anon:') || s.startsWith('anon|');
}

/**
 * Чи перебуває вкладка у явно неавтентифікованому стані (до підтвердженого сеансу або після виходу),
 * коли не слід запускати `/api/owner/*` і показувати помилки сеансу.
 */
export function isEcosysteemSessieOnbevestigd(fallback: CanonicalService = 'ai'): boolean {
  if (ecosystemSessionHint() === 'out') return true;
  const zbScope = zijbalkScopeNu();
  if (zbScope && !isAnoniemScope(zbScope)) return false;
  const dienst = huidigeHostDienst(fallback);
  const dienstAcc = viewAccountForService(dienst);
  if (dienstAcc && !isAnoniemScope(dienstAcc)) return false;
  const weergaveAcc = weergaveAccountNu();
  if (weergaveAcc && !isAnoniemScope(weergaveAcc)) return false;
  if (ecosystemSessionHint() === 'known') return false;
  return typeof window !== 'undefined';
}

/**
 * Перетворює помилки сеансу (`OWNER_API_SESSION_REQUIRED`, `SESSION_EXPIRED`, HTTP 401 тощо)
 * та прав платформи (`API_RECHT_VEREIST`) на зрозуміле двомовне пояснення без сирих кодів.
 * Повертає `null`, якщо помилка належить до предметної логіки панелі.
 */
export function leesbareEcosysteemSessieFout(e: unknown, tr: Tr): string | null {
  const { code, status } = foutCode(e);
  if (code === RECHT_CODE) {
    return tr(RECHT_UITLEG[0], RECHT_UITLEG[1]);
  }
  if (
    code === 'OWNER_API_SESSION_REQUIRED' ||
    code === 'OWNER_APPROVED_SESSION_REQUIRED' ||
    code === 'SESSION_REQUIRED' ||
    code === 'SESSION_EXPIRED' ||
    code === 'SESSION_INVALID' ||
    status === 401
  ) {
    return tr(
      'Сеанс на цьому піддомені ще не підтверджено або його час вичерпано. Оновіть сторінку або увійдіть повторно.',
      'De sessie op dit subdomein is nog niet bevestigd of is verlopen. Ververs de pagina of meld u opnieuw aan.',
    );
  }
  return null;
}
