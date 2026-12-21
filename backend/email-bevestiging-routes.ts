// ADR-001 (Етапи 2–3): серверні маршрути поштового підтвердження входу (9-й спосіб email_code),
// безпечна сторінка GET /email-actie, одноразове погашення URL-токенів, show-on-demand,
// вибір каналів дублювання коду та керування блокуваннями й чергою доставки.
import { createHash, createHmac, randomBytes } from 'node:crypto';
import { error, json } from '../server/platform';
import { huidigeContext } from '../server/platform/context';
import { getPool } from '../server/platform/pg';
import type { RouterContext, RouterMiddleware, RouterResponse } from '../server/platform/router';
import { ipVan, type AanmeldWegDeps } from './aanmelden-methoden';
import {
  AMP_TOEGESTANE_ORIGINS,
  bewaarEmailKanaalVoorkeuren,
  bouwEmailActieHtml,
  controleerHangendeEmailOpeningen,
  dupliceerCodeNaarMeldingen,
  EMAIL_ACTIE_CSP,
  leesEmailKanaalVoorkeuren,
  registreerEmailActieGeopend,
  standaardActieAanvalMonitor,
  toonEmailCodeOpAanvraag,
} from './email-bevestiging-actie';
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

function leesQuery(rc: RouterContext, naam: string): string {
  const q = ((rc.event as unknown as { queryStringParameters?: Record<string, unknown> })?.queryStringParameters || {}) as Record<string, unknown>;
  return typeof q[naam] === 'string' ? String(q[naam]).trim() : '';
}

function bindingHashUitVerzoek(rc: RouterContext, transactieId: string): string {
  const cookie = leesHeader(rc, 'cookie');
  return createHash('sha256').update(`email-binding:v1:${transactieId}:${cookie}`, 'utf8').digest('hex');
}

async function wachtMinimaal(startMs: number, minMs: number): Promise<void> {
  const rest = minMs - (Date.now() - startMs);
  if (rest > 0) await new Promise((r) => setTimeout(r, rest));
}

function neutraleActieKoppen(resp: RouterResponse, rc?: RouterContext): RouterResponse {
  const extra: Record<string, string> = {
    'Referrer-Policy': 'no-referrer',
    'Cache-Control': 'no-store',
    'X-Frame-Options': 'DENY',
    'Content-Security-Policy': EMAIL_ACTIE_CSP,
  };
  if (rc) {
    const origin = leesHeader(rc, 'origin').toLowerCase();
    const ampSender = leesHeader(rc, 'amp-email-sender');
    if (ampSender && AMP_TOEGESTANE_ORIGINS.has(origin)) {
      extra['Access-Control-Allow-Origin'] = origin;
      extra['AMP-Access-Control-Allow-Source-Origin'] = ampSender;
      extra['Access-Control-Expose-Headers'] = 'AMP-Access-Control-Allow-Source-Origin';
    }
  }
  resp.headers = { ...resp.headers, ...extra };
  return resp;
}

function isCanoniekeActieHost(rc: RouterContext): boolean {
  const canoniekHost = new URL(canoniekeEmailActieBasis()).host.toLowerCase();
  const reqHost = leesHeader(rc, 'host').toLowerCase();
  const origin = leesHeader(rc, 'origin').toLowerCase();
  const ampSender = leesHeader(rc, 'amp-email-sender');
  if (reqHost && reqHost !== canoniekHost && !reqHost.startsWith('127.0.0.1:') && !reqHost.startsWith('localhost:')) {
    return false;
  }
  if (origin) {
    if (ampSender && AMP_TOEGESTANE_ORIGINS.has(origin)) return true;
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

  const aangemeldRoute = (
    fn: (rc: RouterContext, auth: SessionOk, body: Record<string, unknown>) => Promise<RouterResponse>,
  ): RouterMiddleware[] => [
    (async (rc: RouterContext) => {
      if (huidigeContext()?.impersonatie) {
        return error('IMPERSONATIE_VERBODEN', 403);
      }
      const auth = await deps.requireSession(rc.event, rc.body);
      if ('errorCode' in auth) return error('OWNER_IDENTITY_SESSION_REQUIRED', 401);
      return fn(rc, auth, lichaam(rc));
    }) as unknown as RouterMiddleware,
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

    // 2. Видача та постановка в чергу 6-значного коду + дублювання в центр сповіщень (масковано 12**89) та опційний Telegram.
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

      if (uit.ok && !uit.idempotent && uit.codeVoorGeheugen) {
        await dupliceerCodeNaarMeldingen({
          userId: gebruiker.id,
          codeId: uit.codeId,
          code: uit.codeVoorGeheugen,
          taal,
        }).catch(() => undefined);
      }

      await wachtMinimaal(startMs, 120);

      if (!uit.ok) {
        if (uit.fout === 'EMAIL_ADRES_NIET_BEVESTIGD' || uit.fout === 'EMAIL_CODE_VLAG_UIT') {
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

    // 4. Безпечна сторінка підтвердження GET /email-actie (ADR-001 §3.2):
    // ніколи не змінює стан по GET, повертає суворий CSP та нейтральну відповідь без розкриття етапу.
    'GET /email-actie': r(async (rc) => {
      const startMs = Date.now();
      if (!isCanoniekeActieHost(rc)) {
        await wachtMinimaal(startMs, 80);
        return neutraleActieKoppen(json({ ok: false, error: 'ACTIE_NIET_BESCHIKBAAR' }, 403));
      }
      const codeId = str(leesQuery(rc, 'id'), 64);
      const token = str(leesQuery(rc, 't'), 80);
      const doel: 'ja' | 'nee' = leesQuery(rc, 'doel') === 'nee' ? 'nee' : 'ja';
      const taal: 'uk' | 'nl' = leesQuery(rc, 'lang') === 'nl' ? 'nl' : 'uk';
      if (UUID.test(codeId)) {
        await registreerEmailActieGeopend({ codeId, ip: ipVan(rc) });
      }
      await wachtMinimaal(startMs, 80);
      const html = bouwEmailActieHtml({ taal, codeId, doel, token });
      return neutraleActieKoppen({
        statusCode: 200,
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
        body: html,
      });
    }),

    // 5. Атомарне одноразове погашення підписаного URL-токена (ADR-001 §3.2) + моніторинг атак (поріг 3/5 хв).
    'POST /api/email-actie/verbruik': r(async (rc) => {
      const startMs = Date.now();
      const ip = ipVan(rc);
      if (!isCanoniekeActieHost(rc)) {
        await wachtMinimaal(startMs, 80);
        return neutraleActieKoppen(json({ ok: false, error: 'ACTIE_NIET_BESCHIKBAAR' }, 403), rc);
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
      if (standaardActieAanvalMonitor.isIpVerhoogd(ip)) {
        await wachtMinimaal(startMs, 80);
        return neutraleActieKoppen(json({ ok: false, error: 'ACTIE_NIET_BESCHIKBAAR' }, 400), rc);
      }
      if (!UUID.test(codeId) || !doel || !/^[A-Za-z0-9_-]{43}$/.test(token)) {
        await standaardActieAanvalMonitor.registreerOngeldigToken({ doelSleutel: codeId || 'onbekend', ip, codeId: UUID.test(codeId) ? codeId : null }).catch(() => undefined);
        await wachtMinimaal(startMs, 80);
        return neutraleActieKoppen(json({ ok: false, error: 'ACTIE_NIET_BESCHIKBAAR' }, 400), rc);
      }
      const uit = await verbruikEmailActieToken({ codeId, doel, token });
      if (!uit.ok) {
        await standaardActieAanvalMonitor.registreerOngeldigToken({ doelSleutel: codeId, ip, codeId }).catch(() => undefined);
        await wachtMinimaal(startMs, 80);
        return neutraleActieKoppen(json({ ok: false, error: 'ACTIE_NIET_BESCHIKBAAR' }, 400), rc);
      }
      await wachtMinimaal(startMs, 80);
      return neutraleActieKoppen(json({ ok: true, verwerkt: true }), rc);
    }),

    // 6. Тимчасовий показ коду за запитом (show-on-demand, 10 с) на довіреному пристрої (ADR-001 §4.3).
    'POST /api/owner/email-bevestiging/code/toon': aangemeldRoute(async (rc, auth, d) => {
      const codeId = str(d.codeId, 64);
      if (!UUID.test(codeId)) return error('EMAIL_CODE_NIET_BESCHIKBAAR', 400);
      const vertrouwd = await isVertrouwdApparaatVoorGebruiker(
        rc.event as unknown as Record<string, unknown>,
        auth.user.id,
      );
      const uit = await toonEmailCodeOpAanvraag({ userId: auth.user.id, codeId, vertrouwdApparaat: vertrouwd });
      if (!uit.ok) return error(uit.fout, uit.http);
      const resp = json(uit);
      resp.headers['Cache-Control'] = 'no-store';
      return resp;
    }),

    // 7. Єдині налаштування каналів дублювання коду та теми листа (ADR-001 §4.2).
    'GET /api/owner/email-bevestiging/voorkeuren': aangemeldRoute(async (_rc, auth) => {
      const voorkeuren = await leesEmailKanaalVoorkeuren(auth.user.id);
      return json({ ok: true, voorkeuren });
    }),
    'POST /api/owner/email-bevestiging/voorkeuren': aangemeldRoute(async (_rc, auth, d) => {
      const voorkeuren = await bewaarEmailKanaalVoorkeuren(auth.user.id, {
        ...(typeof d.telegram === 'boolean' ? { telegram: d.telegram } : {}),
        ...(typeof d.toonCodeInOnderwerp === 'boolean' ? { toonCodeInOnderwerp: d.toonCodeInOnderwerp } : {}),
      });
      return json({ ok: true, voorkeuren });
    }),

    // 8. Стан поштового каналу, черги та блокувань (лише власник; заблоковано в AGENT_VERBODEN та impersonatie).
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

    // 9. Ручне розблокування (userId, ip_hash) власником із обов'язковим step-up (ADR-001 §2.2 п.5).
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

    // 10. Ручний запуск обробки черги доставки та контролю завислих відкриттів > 5 хв власником.
    'POST /api/owner/email-bevestiging/wachtrij/verwerk': eigenaarRoute(async (_rc, _auth, d) => {
      const limiet = Math.min(50, Math.max(1, Number(d.limiet || 20)));
      const [uit, hangend] = await Promise.all([
        verwerkEmailWachtrij(limiet),
        controleerHangendeEmailOpeningen().catch(() => ({ afgehandeld: 0 })),
      ]);
      return json({ ok: true, ...uit, hangendeOpeningenAfgehandeld: hangend.afgehandeld });
    }),
  };
}
