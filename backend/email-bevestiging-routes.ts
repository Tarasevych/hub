// ADR-001 (Етап 2): серверні маршрути поштового підтвердження входу (9-й спосіб email_code),
// одноразового погашення URL-токенів та керування блокуваннями й чергою доставки.
import { createHash, createHmac, randomBytes } from 'node:crypto';
import { error, json } from '../server/platform';
import { huidigeContext } from '../server/platform/context';
import { getPool } from '../server/platform/pg';
import type { RouterContext, RouterMiddleware, RouterResponse } from '../server/platform/router';
import { ipVan, type AanmeldWegDeps } from './aanmelden-methoden';
import { laadActieveBezorgingProfielen, verwerkEmailWachtrij } from './email-bevestiging-bezorging';
import {
  isVertrouwdApparaatVoorGebruiker,
  ontgrendelEmailCodeBlokkade,
  verbruikEmailActieToken,
  verifieerEmailCode,
  vraagEmailCodeAan,
  type EmailActieDoel,
  type EmailCodeContext,
} from './email-bevestiging-dienst';
import {
  canoniekeEmailActieBasis,
  EMAIL_CODE_VLAG,
  emailSleutelsGereed,
  leesEmailKanaalGereedheid,
} from './email-bevestiging-kern';

type SessionOk = {
  service: string;
  user: { id: string; role: string; status: string; email?: string };
  session?: { id: string; createdAt: number } | null;
  tabSession?: { id: string; createdAt: number } | null;
};
type RequireSession = (event: unknown, body: unknown) => Promise<SessionOk | { errorCode: string }>;
type StepUpFn = (ctx: unknown, auth: SessionOk) => Promise<RouterResponse | null>;

export type EmailBevestigingRoutesDeps = {
  aanmeld: AanmeldWegDeps;
  requireSession: RequireSession;
  stepUp: StepUpFn;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CONTEXTEN = new Set<EmailCodeContext>([
  'nieuw_apparaat',
  'bekend_apparaat',
  'afstand_inlog',
  'email_wijzigen',
  'wachtwoord_herstel',
  'registratie',
  'terugkeer_inactief',
  'stap_op_actie',
]);

const str = (v: unknown, max = 200): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const lichaam = (rc: RouterContext): Record<string, unknown> =>
  rc.body && typeof rc.body === 'object' ? (rc.body as Record<string, unknown>) : {};

function leesHeader(rc: RouterContext, naam: string): string {
  const h = ((rc.event as unknown as { headers?: Record<string, unknown> })?.headers || {}) as Record<string, unknown>;
  const laag = naam.toLowerCase();
  for (const [k, v] of Object.entries(h)) {
    if (k.toLowerCase() === laag) return String(v ?? '').trim();
  }
  return '';
}

function bindingHashUitVerzoek(rc: RouterContext, transactieId: string): string {
  const cookie = leesHeader(rc, 'cookie');
  return createHash('sha256').update(`email-binding:v1:${transactieId}:${cookie}`, 'utf8').digest('hex');
}

async function wachtMinimaal(startMs: number, minMs: number): Promise<void> {
  const rest = minMs - (Date.now() - startMs);
  if (rest > 0) await new Promise((r) => setTimeout(r, rest));
}

function neutraleActieKoppen(resp: RouterResponse): RouterResponse {
  resp.headers = {
    ...resp.headers,
    'Referrer-Policy': 'no-referrer',
    'Cache-Control': 'no-store',
    'X-Frame-Options': 'DENY',
  };
  return resp;
}

function isCanoniekeActieHost(rc: RouterContext): boolean {
  const canoniekHost = new URL(canoniekeEmailActieBasis()).host.toLowerCase();
  const reqHost = leesHeader(rc, 'host').toLowerCase();
  const origin = leesHeader(rc, 'origin').toLowerCase();
  if (reqHost && reqHost !== canoniekHost && !reqHost.startsWith('127.0.0.1:') && !reqHost.startsWith('localhost:')) {
    return false;
  }
  if (origin) {
    try {
      const originHost = new URL(origin).host.toLowerCase();
      if (originHost !== canoniekHost) return false;
    } catch {
      return false;
    }
  }
  return true;
}

async function zoekGebruikerOpEmail(email: string): Promise<{ id: string; email: string; role: string; status: string } | null> {
  const schoon = email.trim().toLowerCase();
  if (!schoon || !schoon.includes('@')) return null;
  const r = await getPool('systeem').query<{ id: string; data: Record<string, unknown> }>(
    `SELECT id, data
       FROM app.records
      WHERE tbl = 'users' AND lower(COALESCE(data->>'email', '')) = $1
      LIMIT 1`,
    [schoon],
  );
  const rij = r.rows[0];
  if (!rij) return null;
  return {
    id: rij.id,
    email: String(rij.data?.email || schoon).trim().toLowerCase(),
    role: String(rij.data?.role || 'user'),
    status: String(rij.data?.status || 'active'),
  };
}

export function emailBevestigingRoutes(deps: EmailBevestigingRoutesDeps): Record<string, RouterMiddleware[]> {
  const r = (fn: (rc: RouterContext) => Promise<RouterResponse>): RouterMiddleware[] => [
    fn as unknown as RouterMiddleware,
  ];

  const eigenaarRoute = (
    fn: (rc: RouterContext, auth: SessionOk, body: Record<string, unknown>) => Promise<RouterResponse>,
  ): RouterMiddleware[] => [
    (async (rc: RouterContext) => {
      if (huidigeContext()?.impersonatie) {
        return error('IMPERSONATIE_VERBODEN', 403);
      }
      const auth = await deps.requireSession(rc.event, rc.body);
      if ('errorCode' in auth) return error('OWNER_IDENTITY_SESSION_REQUIRED', 401);
      if (auth.user.role !== 'owner') return error('OWNER_REQUIRED', 403);
      return fn(rc, auth, lichaam(rc));
    }) as unknown as RouterMiddleware,
  ];

  const verifieerEnVoltooi = async (rc: RouterContext): Promise<RouterResponse> => {
    const d = lichaam(rc);
    const codeId = str(d.codeId, 64);
    const code = str(d.code, 16);
    const transactieId = str(d.transactieId, 120);
    if (!UUID.test(codeId) || !/^\d{6}$/.test(code) || !transactieId) {
      return error('EMAIL_CODE_ONGELDIG', 400);
    }

    const bindingOk = await deps.aanmeld.bindingKlopt(rc, transactieId, 'email_code').catch(() => false);
    if (!bindingOk) {
      return error('ANDERE_BROWSER', 403);
    }

    const bindingHash = bindingHashUitVerzoek(rc, transactieId);
    const ip = ipVan(rc);

    const uit = await verifieerEmailCode({
      codeId,
      code,
      aanmeldBindingHash: bindingHash,
      ip,
      vertrouwdApparaat: false,
    });
    if (!uit.ok) {
      return json(
        {
          ok: false,
          error: uit.fout,
          reasonCode: uit.fout,
          sessionCreated: false,
          ...(uit.pogingNummer !== undefined ? { pogingNummer: uit.pogingNummer } : {}),
          ...(uit.maxPogingen !== undefined ? { maxPogingen: uit.maxPogingen } : {}),
          ...(uit.geblokkeerdTot ? { geblokkeerdTot: uit.geblokkeerdTot } : {}),
          ...(uit.handmatigVereist !== undefined ? { handmatigVereist: uit.handmatigVereist } : {}),
        },
        uit.http,
      );
    }

    if (uit.transactieId !== transactieId) {
      return error('ANDERE_BROWSER', 403);
    }

    const klaar = await deps.aanmeld.voltooien(rc, {
      transactieId: uit.transactieId,
      userId: uit.userId,
      methode: 'email_code',
    });
    return klaar.antwoord;
  };

  return {
    // 1. Початок транзакції входу за email-кодом (створює binding-cookie).
    'POST /api/aanmelden/email-code/start': r(async (rc) => {
      const vlagAan = await deps.aanmeld.vlagPubliek(EMAIL_CODE_VLAG).catch(() => false);
      if (!vlagAan) return error('EMAIL_CODE_VLAG_UIT', 403);
      if (!emailSleutelsGereed()) return error('EMAIL_SLEUTELS_ONTBREKEN', 503);

      const d = lichaam(rc);
      const locale: 'uk' | 'nl' = d.locale === 'nl' ? 'nl' : 'uk';
      const gestart = await deps.aanmeld.start(
        rc,
        {
          tab: str(d.tab, 80) || 'email-code',
          locale,
          remember: d.remember === true,
          intent: d.intent === 'replace-tab' ? 'replace-tab' : 'login',
          returnTo: str(d.returnTo, 400) || undefined,
          sourceOrigin: str(d.sourceOrigin, 200) || undefined,
        },
        'email_code',
      );
      if ('fout' in gestart) return error(gestart.fout, 400);
      const resp = json({ ok: true, transactieId: gestart.transactieId });
      if (gestart.setCookie) resp.headers['Set-Cookie'] = gestart.setCookie;
      return resp;
    }),

    // 2. Видача та постановка в чергу 6-значного коду (із захистом від перебору акаунтів і вирівнюванням часу).
    'POST /api/aanmelden/email-code/versturen': r(async (rc) => {
      const startMs = Date.now();
      const d = lichaam(rc);
      const email = str(d.email, 254).toLowerCase();
      const transactieId = str(d.transactieId, 120);
      const taal: 'uk' | 'nl' = d.locale === 'nl' ? 'nl' : 'uk';
      const ruweContext = str(d.context, 40) as EmailCodeContext;
      const context: EmailCodeContext = CONTEXTEN.has(ruweContext) ? ruweContext : 'nieuw_apparaat';

      if (!email || !email.includes('@') || !transactieId) {
        await wachtMinimaal(startMs, 120);
        return json({ ok: true, verzonden: true });
      }

      const bindingOk = await deps.aanmeld.bindingKlopt(rc, transactieId, 'email_code').catch(() => false);
      if (!bindingOk) return error('ANDERE_BROWSER', 403);

      const gebruiker = await zoekGebruikerOpEmail(email);
      if (!gebruiker) {
        // Фіктивне хешування + вирівнювання часу проти перебору адрес (ADR-001 §2.2).
        createHmac('sha256', randomBytes(32)).update(email, 'utf8').digest('hex');
        await wachtMinimaal(startMs, 120);
        return json({ ok: true, verzonden: true });
      }

      const vlagAan = await deps.aanmeld.vlagAan(gebruiker.id, EMAIL_CODE_VLAG).catch(() => false);
      const vertrouwdApparaat = await isVertrouwdApparaatVoorGebruiker(
        rc.event as unknown as Record<string, unknown>,
        gebruiker.id,
      );
      const idempotencySleutel = leesHeader(rc, 'idempotency-key') || str(d.idempotencyKey, 80) || null;
      const bindingHash = bindingHashUitVerzoek(rc, transactieId);

      const uit = await vraagEmailCodeAan({
        userId: gebruiker.id,
        email: gebruiker.email,
        transactieId,
        context,
        aanmeldBindingHash: bindingHash,
        ip: ipVan(rc),
        isEigenaar: gebruiker.role === 'owner',
        vertrouwdApparaat,
        idempotencySleutel,
        taal,
        vlagAan,
      });

      await wachtMinimaal(startMs, 120);

      if (!uit.ok) {
        if (uit.fout === 'EMAIL_ADRES_NIET_BEVESTIGD' || uit.fout === 'EMAIL_CODE_VLAG_UIT') {
          // Нейтральна відповідь без розкриття стану облікового запису стороннім.
          return json({ ok: true, verzonden: true });
        }
        const resp = json(
          {
            ok: false,
            error: uit.fout,
            reasonCode: uit.fout,
            ...(uit.retryAfter ? { retryAfter: uit.retryAfter } : {}),
            ...(uit.geblokkeerdTot ? { geblokkeerdTot: uit.geblokkeerdTot } : {}),
            ...(uit.handmatigVereist !== undefined ? { handmatigVereist: uit.handmatigVereist } : {}),
          },
          uit.http,
        );
        if (uit.http === 429 && uit.retryAfter) resp.headers['Retry-After'] = String(uit.retryAfter);
        return resp;
      }

      return json({
        ok: true,
        verzonden: true,
        codeId: uit.codeId,
        verlooptOp: uit.verlooptOp,
        idempotent: uit.idempotent,
      });
    }),

    // 3. Перевірка 6-значного коду та завершення входу.
    'POST /api/aanmelden/email-code/bevestigen': r(verifieerEnVoltooi),
    'POST /api/aanmelden/email-code/voltooien': r(verifieerEnVoltooi),

    // 4. Атомарне одноразове погашення підписаного URL-токена (ADR-001 §3.2).
    'POST /api/email-actie/verbruik': r(async (rc) => {
      const startMs = Date.now();
      if (!isCanoniekeActieHost(rc)) {
        await wachtMinimaal(startMs, 80);
        return neutraleActieKoppen(json({ ok: false, error: 'ACTIE_NIET_BESCHIKBAAR' }, 403));
      }
      const d = lichaam(rc);
      const codeId = str(d.codeId, 64);
      const token = str(d.token, 80);
      const doel: EmailActieDoel | null =
        d.doel === 'ja' || d.doel === 'email_actie_ja'
          ? 'email_actie_ja'
          : d.doel === 'nee' || d.doel === 'email_actie_nee'
            ? 'email_actie_nee'
            : null;
      if (!UUID.test(codeId) || !doel || !/^[A-Za-z0-9_-]{43}$/.test(token)) {
        await wachtMinimaal(startMs, 80);
        return neutraleActieKoppen(json({ ok: false, error: 'ACTIE_NIET_BESCHIKBAAR' }, 400));
      }
      const uit = await verbruikEmailActieToken({ codeId, doel, token });
      await wachtMinimaal(startMs, 80);
      if (!uit.ok) {
        return neutraleActieKoppen(json({ ok: false, error: 'ACTIE_NIET_BESCHIKBAAR' }, 400));
      }
      return neutraleActieKoppen(json({ ok: true, verwerkt: true }));
    }),

    // 5. Стан поштового каналу, черги та блокувань (лише власник; заблоковано в AGENT_VERBODEN та impersonatie).
    'GET /api/owner/email-bevestiging/status': eigenaarRoute(async (_rc, auth) => {
      const vlagAan = await deps.aanmeld.vlagAan(auth.user.id, EMAIL_CODE_VLAG).catch(() => false);
      const gereedheid = await leesEmailKanaalGereedheid(vlagAan);
      const profielen = (await laadActieveBezorgingProfielen().catch(() => [])).map((p) => ({
        id: p.id,
        prioriteit: p.prioriteit,
        actief: p.actief,
        alleenEigenaarAdressen: p.alleenEigenaarAdressen,
        requireTLS: p.requireTLS,
        rejectUnauthorized: p.rejectUnauthorized,
      }));
      const blk = await getPool('systeem')
        .query<{ user_id: string; ip_hash: string; escalatie_niveau: number; handmatig_vereist: boolean; geblokkeerd_tot: Date }>(
          `SELECT user_id, ip_hash, escalatie_niveau, handmatig_vereist, geblokkeerd_tot
             FROM app.email_code_blokkades
            WHERE vrijgegeven_op IS NULL AND (handmatig_vereist = true OR geblokkeerd_tot > now())
            ORDER BY geblokkeerd_tot DESC
            LIMIT 50`,
        )
        .catch(() => ({ rows: [] }));
      return json({
        ok: true,
        kanaal: gereedheid,
        profielen,
        actieveBlokkades: blk.rows,
      });
    }),

    // 6. Ручне розблокування (userId, ip_hash) власником із обов'язковим step-up (ADR-001 §2.2 п.5).
    'POST /api/owner/email-bevestiging/blokkades/ontgrendelen': eigenaarRoute(async (rc, auth, d) => {
      const stap = await deps.stepUp(rc, auth);
      if (stap) return stap;
      const userId = str(d.userId, 120);
      const ipHash = str(d.ipHash, 128);
      if (!userId || !/^[a-f0-9]{16,128}$/i.test(ipHash)) {
        return error('BLOKKADE_PARAMETERS_ONGELDIG', 400);
      }
      const uit = await ontgrendelEmailCodeBlokkade({ userId, ipHash, actorId: auth.user.id });
      return json(uit);
    }),

    // 7. Ручний запуск обробки черги доставки власником.
    'POST /api/owner/email-bevestiging/wachtrij/verwerk': eigenaarRoute(async (_rc, _auth, d) => {
      const limiet = Math.min(50, Math.max(1, Number(d.limiet || 20)));
      const uit = await verwerkEmailWachtrij(limiet);
      return json({ ok: true, ...uit });
    }),
  };
}
