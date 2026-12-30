// ADR-001 (Етапи 2–3): серверні маршрути поштового підтвердження входу (9-й спосіб email_code),
// безпечна сторінка GET /email-actie, одноразове погашення URL-токенів, show-on-demand,
// вибір каналів дублювання коду та керування блокуваннями й чергою доставки.
import { createHash, createHmac, generateKeyPairSync, randomBytes, randomUUID } from 'node:crypto';
import { resolveTxt } from 'node:dns/promises';
import { error, json } from '../server/platform';
import { auditControle, auditToevoegen } from '../server/platform/audit';
import { alsSysteem, huidigeContext } from '../server/platform/context';
import { getPool } from '../server/platform/pg';
import type { RouterContext, RouterMiddleware, RouterResponse } from '../server/platform/router';
import { ipVan, type AanmeldWegDeps } from './aanmelden-methoden';
import {
  bewaarTransactiePlaatsBevestiging,
  evalueerApparaatVertrouwen,
  leesTransactiePlaatsBevestiging,
} from './apparaat-vertrouwen';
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
import {
  EMAIL_AFZENDER_DOMEIN,
  laadActieveBezorgingProfielen,
  ruimVerlopenEmailSporenOp,
  versleutelEmailVeld,
  verwerkEmailWachtrij,
} from './email-bevestiging-bezorging';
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
  EMAIL_BEZORGING_PROFIELEN,
  EMAIL_CODE_VLAG,
  emailSleutelsGereed,
  filterEmailAuditDetails,
  isEmailAdresBevestigdVoorAanmelden,
  leesEmailKanaalGereedheid,
  type EmailBezorgingProfielId,
} from './email-bevestiging-kern';
import { controleerEmailDomeinTypfout, leesEmailContextBeleid } from './email-bevestiging-sjablonen';
import { gebruikerVeldenZetten } from './gebruiker-schrijven';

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
  const canoniekUrl = new URL(canoniekeEmailActieBasis());
  const canoniekHost = canoniekUrl.host.toLowerCase();
  const canoniekHostnaam = canoniekUrl.hostname.toLowerCase();
  const eigenStand = canoniekHostnaam !== 'id.tarasevych.com';
  const reqHost = leesHeader(rc, 'host').toLowerCase();
  const reqHostnaam = reqHost.replace(/:\d+$/, '');
  const origin = leesHeader(rc, 'origin').toLowerCase();
  const ampSender = leesHeader(rc, 'amp-email-sender');
  if (
    reqHost &&
    reqHost !== canoniekHost &&
    !(eigenStand && reqHostnaam === canoniekHostnaam) &&
    !reqHost.startsWith('127.0.0.1:') &&
    !reqHost.startsWith('localhost:')
  ) {
    return false;
  }
  if (origin) {
    if (ampSender && AMP_TOEGESTANE_ORIGINS.has(origin)) return true;
    try {
      const originUrl = new URL(origin);
      const originHost = originUrl.host.toLowerCase();
      if (originHost !== canoniekHost && !(eigenStand && originUrl.hostname.toLowerCase() === canoniekHostnaam)) {
        return false;
      }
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

async function zoekActieveConnectUitnodigingVoorEmail(
  email: string,
  userId?: string,
): Promise<{ familieEigenaarId: string } | null> {
  const schoon = email.trim().toLowerCase();
  if (!schoon && !userId) return null;
  try {
    const r = await getPool('systeem').query<{ familie_eigenaar_id: string }>(
      `SELECT familie_eigenaar_id
         FROM app.connect_familie_leden
        WHERE status = 'uitgenodigd'
          AND (uitnodiging_verloopt_op IS NULL OR uitnodiging_verloopt_op > now())
          AND (
            ($1 <> '' AND lower(uitnodiging_email) = $1)
            OR ($2 <> '' AND user_id = $2)
          )
        ORDER BY bijgewerkt_op DESC
        LIMIT 1`,
      [schoon, String(userId || '').trim()],
    );
    return r.rows[0]?.familie_eigenaar_id
      ? { familieEigenaarId: String(r.rows[0].familie_eigenaar_id) }
      : null;
  } catch {
    return null;
  }
}

async function maakPendingGebruikerVoorConnectUitnodiging(
  email: string,
): Promise<{ id: string; email: string; role: string; status: string } | null> {
  const schoon = email.trim().toLowerCase();
  if (!schoon || !/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(schoon)) return null;
  const nu = Date.now();
  const nieuwId = `u-${randomUUID()}`;
  const naam = schoon.split('@')[0] || schoon;
  const record = {
    id: nieuwId,
    userId: nieuwId,
    email: schoon,
    sub: `email_code:${createHash('sha256').update(schoon, 'utf8').digest('hex').slice(0, 24)}`,
    name: naam,
    picture: '',
    providerPicture: '',
    role: 'member',
    status: 'pending',
    accessLevel: 'full',
    createdAt: nu,
    updatedAt: nu,
  };
  await getPool('systeem').query(
    `INSERT INTO app.records (tbl, id, data) VALUES ('users', $1, $2::jsonb)`,
    [nieuwId, JSON.stringify(record)],
  );
  return { id: nieuwId, email: schoon, role: 'member', status: 'pending' };
}

export function emailBevestigingRoutes(deps: EmailBevestigingRoutesDeps): Record<string, RouterMiddleware[]> {
  const r = (fn: (rc: RouterContext) => Promise<RouterResponse>): RouterMiddleware[] => [
    fn as unknown as RouterMiddleware,
  ];

  const sessieLichaam = (rc: RouterContext): Record<string, unknown> => {
    const b = lichaam(rc);
    if (typeof b.service === 'string' && b.service) return b;
    const q = ((rc.event as unknown as { queryStringParameters?: Record<string, unknown> })?.queryStringParameters || {}) as Record<string, unknown>;
    return {
      ...q,
      ...b,
      ...(typeof b.service === 'string' && b.service ? {} : typeof q.service === 'string' && q.service ? { service: q.service } : {}),
      ...(typeof b.tabContext === 'string' && b.tabContext ? {} : typeof q.tabContext === 'string' && q.tabContext ? { tabContext: q.tabContext } : {}),
      ...(typeof b.sourceOrigin === 'string' && b.sourceOrigin ? {} : typeof q.sourceOrigin === 'string' && q.sourceOrigin ? { sourceOrigin: q.sourceOrigin } : {}),
    };
  };

  const aangemeldRoute = (
    fn: (rc: RouterContext, auth: SessionOk, body: Record<string, unknown>) => Promise<RouterResponse>,
  ): RouterMiddleware[] => [
    (async (rc: RouterContext) => {
      if (huidigeContext()?.impersonatie) {
        return error('IMPERSONATIE_VERBODEN', 403);
      }
      const b = sessieLichaam(rc);
      const auth = await deps.requireSession(rc.event, b);
      if ('errorCode' in auth) return error('OWNER_IDENTITY_SESSION_REQUIRED', 401);
      return fn(rc, auth, b);
    }) as unknown as RouterMiddleware,
  ];

  const eigenaarRoute = (
    fn: (rc: RouterContext, auth: SessionOk, body: Record<string, unknown>) => Promise<RouterResponse>,
  ): RouterMiddleware[] => [
    (async (rc: RouterContext) => {
      if (huidigeContext()?.impersonatie) {
        return error('IMPERSONATIE_VERBODEN', 403);
      }
      const b = sessieLichaam(rc);
      const auth = await deps.requireSession(rc.event, b);
      if ('errorCode' in auth) return error('OWNER_IDENTITY_SESSION_REQUIRED', 401);
      if (auth.user.role !== 'owner') return error('OWNER_REQUIRED', 403);
      return fn(rc, auth, b);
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
    const ruweVerwacht = str(d.context, 40) as EmailCodeContext;
    const verwachteContext = ruweVerwacht && CONTEXTEN.has(ruweVerwacht) ? ruweVerwacht : undefined;

    const uit = await verifieerEmailCode({
      codeId,
      code,
      aanmeldBindingHash: bindingHash,
      ip,
      vertrouwdApparaat: false,
      ...(verwachteContext ? { verwachteContext } : {}),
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

    // Успішна перевірка 6-значного поштового коду підтверджує володіння поштовою скринькою без підвищення ролі чи обходу статусу pending.
    await alsSysteem(() =>
      gebruikerVeldenZetten(uit.userId, {
        emailVerified: true,
        emailBevestigdOp: Date.now(),
        updatedAt: Date.now(),
      }),
    ).catch(() => false);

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
      const transactieId = str(d.transactieId ?? d.pogingId, 120);
      const taal: 'uk' | 'nl' = d.locale === 'nl' ? 'nl' : 'uk';
      const ruweContext = str(d.context, 40) as EmailCodeContext;
      let context: EmailCodeContext = CONTEXTEN.has(ruweContext) ? ruweContext : 'nieuw_apparaat';

      if (!email || !email.includes('@') || !transactieId) {
        await wachtMinimaal(startMs, 120);
        return json({ ok: true, verzonden: true });
      }

      const bindingOk = await deps.aanmeld.bindingKlopt(rc, transactieId, 'email_code').catch(() => false);
      if (!bindingOk) return error('ANDERE_BROWSER', 403);

      let gebruiker = await zoekGebruikerOpEmail(email);
      const uitnodiging = await zoekActieveConnectUitnodigingVoorEmail(email, gebruiker?.id);
      if (!gebruiker && uitnodiging) {
        gebruiker = await maakPendingGebruikerVoorConnectUitnodiging(email);
      }
      if (!gebruiker) {
        createHmac('sha256', randomBytes(32)).update(email, 'utf8').digest('hex');
        await wachtMinimaal(startMs, 120);
        return json({ ok: true, verzonden: true });
      }

      if (
        !CONTEXTEN.has(ruweContext) &&
        (gebruiker.status === 'pending' || gebruiker.status === 'new') &&
        !(await isEmailAdresBevestigdVoorAanmelden(gebruiker.id, gebruiker.email))
      ) {
        context = 'registratie';
      }

      const vlagEigen = await deps.aanmeld.vlagAan(gebruiker.id, EMAIL_CODE_VLAG).catch(() => false);
      const vlagViaUitnodiger =
        !vlagEigen && uitnodiging
          ? await deps.aanmeld.vlagAan(uitnodiging.familieEigenaarId, EMAIL_CODE_VLAG).catch(() => false)
          : false;
      const vlagAan = vlagEigen || vlagViaUitnodiger;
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
        landTekst: str(d.landTekst, 60) || leesHeader(rc, 'cf-ipcountry') || undefined,
        actieTekst: str(d.actieTekst, 80) || undefined,
        vlagAan,
      });

      const contextBeleid = leesEmailContextBeleid(context);
      if (uit.ok && !uit.idempotent && uit.codeVoorGeheugen && contextBeleid.dupliceerSiteEnTelegram) {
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

    // 2b. М’яка перевірка домену електронної пошти на одруківки (Левенштейн <= 2, ADR-001 §9.3) та 30-хв кеш геолокації транзакції (§6.2).
    'POST /api/aanmelden/email-code/typfout-controle': r(async (rc) => {
      const d = lichaam(rc);
      const email = str(d.email, 254);
      return json({ ok: true, ...controleerEmailDomeinTypfout(email) });
    }),
    'POST /api/aanmelden/email-code/plaats': r(async (rc) => {
      const d = lichaam(rc);
      const transactieId = str(d.transactieId, 120);
      const userId = str(d.userId, 120) || 'transactie';
      if (!transactieId) return error('TRANSACTIE_VEREIST', 400);
      if (d.lat !== undefined && d.lon !== undefined) {
        const opgeslagen = bewaarTransactiePlaatsBevestiging({
          transactieId,
          userId,
          lat: Number(d.lat),
          lon: Number(d.lon),
          nauwkeurigheidM: Number(d.nauwkeurigheidM || 0),
        });
        if (!opgeslagen) return error('PLAATS_ONGELDIG', 400);
        return json({ ok: true, bevestigd: true, verlooptOp: new Date(opgeslagen.verlooptOp).toISOString() });
      }
      const bestaand = leesTransactiePlaatsBevestiging(transactieId, userId);
      return json({
        ok: true,
        bevestigd: Boolean(bestaand),
        ...(bestaand ? { verlooptOp: new Date(bestaand.verlooptOp).toISOString() } : {}),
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

    // 8. Стан поштового каналу, черги, метрик p50/p95, ключів DKIM та блокувань (лише власник; заблоковано в AGENT_VERBODEN та impersonatie).
    'GET /api/owner/email-bevestiging/status': eigenaarRoute(async (rc, auth) => {
      const pool = getPool('systeem');
      const vlagAan = await deps.aanmeld.vlagAan(auth.user.id, EMAIL_CODE_VLAG).catch(() => false);
      const [gereedheid, vertrouwen] = await Promise.all([
        leesEmailKanaalGereedheid(vlagAan),
        evalueerApparaatVertrouwen({ userId: auth.user.id, event: rc.event as unknown as Record<string, unknown> }).catch(() => null),
      ]);
      const profielen = (await laadActieveBezorgingProfielen().catch(() => [])).map((p) => ({
        id: p.id,
        prioriteit: p.prioriteit,
        actief: p.actief,
        alleenEigenaarAdressen: p.alleenEigenaarAdressen,
        requireTLS: p.requireTLS,
        rejectUnauthorized: p.rejectUnauthorized,
      }));
      const [alleProfR, bestuurR, metriekR, dkimR, blk] = await Promise.all([
        pool
          .query<{
            id: EmailBezorgingProfielId;
            prioriteit: number;
            actief: boolean;
            alleen_eigenaar_adressen: boolean;
            require_tls: boolean;
            reject_unauthorized: boolean;
            config_enc: string;
            proef_geslaagd_op: Date | null;
            laatste_controle_op: Date | null;
            laatste_fout: string;
          }>(
            `SELECT id, prioriteit, actief, alleen_eigenaar_adressen, require_tls, reject_unauthorized,
                    config_enc, proef_geslaagd_op, laatste_controle_op, laatste_fout
               FROM app.email_bezorging_profielen
              ORDER BY prioriteit ASC`,
          )
          .catch(() => ({ rows: [] })),
        pool
          .query<{
            kanaal_bevroren: boolean;
            bevroren_op: Date | null;
            bevroren_reden: string;
            inactief_dagen: number;
            beginner_modus: boolean;
            opeenvolgende_fouten: number;
          }>(
            `SELECT kanaal_bevroren, bevroren_op, bevroren_reden, inactief_dagen, beginner_modus, opeenvolgende_fouten
               FROM app.email_kanaal_bestuur
              WHERE id = 'globaal'
              LIMIT 1`,
          )
          .catch(() => ({ rows: [] })),
        pool
          .query<{
            wachtrij_diepte: number;
            verzonden_15m: number;
            mislukt_15m: number;
            p50_ms: number | null;
            p95_ms: number | null;
          }>(
            `SELECT
               count(*) FILTER (WHERE status IN ('wachtend', 'bezig', 'bevroren'))::int AS wachtrij_diepte,
               count(*) FILTER (WHERE status = 'verzonden' AND geleverd_op > now() - interval '15 minutes')::int AS verzonden_15m,
               count(*) FILTER (WHERE status = 'mislukt' AND aangemaakt_op > now() - interval '15 minutes')::int AS mislukt_15m,
               percentile_cont(0.50) WITHIN GROUP (ORDER BY EXTRACT(EPOCH FROM (geleverd_op - aangemaakt_op)) * 1000)
                 FILTER (WHERE status = 'verzonden' AND geleverd_op IS NOT NULL AND aangemaakt_op > now() - interval '24 hours') AS p50_ms,
               percentile_cont(0.95) WITHIN GROUP (ORDER BY EXTRACT(EPOCH FROM (geleverd_op - aangemaakt_op)) * 1000)
                 FILTER (WHERE status = 'verzonden' AND geleverd_op IS NOT NULL AND aangemaakt_op > now() - interval '24 hours') AS p95_ms
             FROM app.email_wachtrij`,
          )
          .catch(() => ({ rows: [] })),
        pool
          .query<{
            selector: string;
            domein: string;
            algoritme: string;
            publieke_sleutel_txt: string;
            status: string;
            dns_geverifieerd_op: Date | null;
            geactiveerd_op: Date | null;
            behouden_tot: Date | null;
            aangemaakt_op: Date;
          }>(
            `SELECT selector, domein, algoritme, publieke_sleutel_txt, status,
                    dns_geverifieerd_op, geactiveerd_op, behouden_tot, aangemaakt_op
               FROM app.email_dkim_sleutels
              WHERE status <> 'ingetrokken'
              ORDER BY aangemaakt_op DESC
              LIMIT 10`,
          )
          .catch(() => ({ rows: [] })),
        pool
          .query<{ user_id: string; ip_hash: string; escalatie_niveau: number; handmatig_vereist: boolean; geblokkeerd_tot: Date }>(
            `SELECT user_id, ip_hash, escalatie_niveau, handmatig_vereist, geblokkeerd_tot
               FROM app.email_code_blokkades
              WHERE vrijgegeven_op IS NULL AND (handmatig_vereist = true OR geblokkeerd_tot > now())
              ORDER BY geblokkeerd_tot DESC
              LIMIT 50`,
          )
          .catch(() => ({ rows: [] })),
      ]);

      const bs = bestuurR.rows[0];
      const mt = metriekR.rows[0];
      const totaal15m = Number(mt?.verzonden_15m || 0) + Number(mt?.mislukt_15m || 0);
      const sleutelsOk = emailSleutelsGereed();
      const kanaalReden = gereedheid.bevroren
        ? 'EMAIL_KANAAL_BEVROREN'
        : !vlagAan
          ? 'VLAG_UIT'
          : !sleutelsOk
            ? 'SLEUTELS_ONTBREKEN'
            : !gereedheid.actiefProfiel
              ? 'PROFIEL_NIET_GEPROEFD'
              : 'OK';
      return json({
        ok: true,
        kanaal: {
          ...gereedheid,
          vlagAan,
          sleutelsAanwezig: sleutelsOk,
          actiefProfielAanwezig: Boolean(gereedheid.actiefProfiel),
          bevroren: Boolean(gereedheid.bevroren),
          gereed: gereedheid.klaar,
          reden: kanaalReden,
        },
        vertrouwen,
        bestuur: {
          kanaalBevroren: bs?.kanaal_bevroren === true,
          bevrorenOp: bs?.bevroren_op ? new Date(bs.bevroren_op).toISOString() : null,
          bevrorenReden: String(bs?.bevroren_reden || ''),
          inactiefDagen: Number(bs?.inactief_dagen || 90),
          beginnerModus: bs ? bs.beginner_modus === true : true,
          opeenvolgendeFouten: Number(bs?.opeenvolgende_fouten || 0),
        },
        metriek: {
          wachtrijDiepte: Number(mt?.wachtrij_diepte || 0),
          verzonden15m: Number(mt?.verzonden_15m || 0),
          mislukt15m: Number(mt?.mislukt_15m || 0),
          foutPercentage15m: totaal15m > 0 ? Math.round((Number(mt?.mislukt_15m || 0) / totaal15m) * 1000) / 10 : 0,
          p50Ms: mt?.p50_ms !== null && mt?.p50_ms !== undefined ? Math.round(Number(mt.p50_ms)) : null,
          p95Ms: mt?.p95_ms !== null && mt?.p95_ms !== undefined ? Math.round(Number(mt.p95_ms)) : null,
        },
        profielen,
        alleProfielen: alleProfR.rows.map((p) => ({
          id: p.id,
          prioriteit: Number(p.prioriteit),
          actief: p.actief === true,
          alleenEigenaarAdressen: p.alleen_eigenaar_adressen === true,
          requireTLS: p.require_tls === true,
          rejectUnauthorized: p.reject_unauthorized === true,
          geconfigureerd: Boolean(p.config_enc),
          proefGeslaagdOp: p.proef_geslaagd_op ? new Date(p.proef_geslaagd_op).toISOString() : null,
          laatsteControleOp: p.laatste_controle_op ? new Date(p.laatste_controle_op).toISOString() : null,
          laatsteFout: String(p.laatste_fout || ''),
        })),
        dkimSleutels: dkimR.rows.map((k) => ({
          selector: k.selector,
          domein: k.domein,
          dnsHost: `${k.selector}._domainkey.${k.domein}`,
          algoritme: k.algoritme,
          publiekeSleutelTxt: k.publieke_sleutel_txt,
          status: k.status,
          dnsGeverifieerdOp: k.dns_geverifieerd_op ? new Date(k.dns_geverifieerd_op).toISOString() : null,
          geactiveerdOp: k.geactiveerd_op ? new Date(k.geactiveerd_op).toISOString() : null,
          behoudenTot: k.behouden_tot ? new Date(k.behouden_tot).toISOString() : null,
          aangemaaktOp: new Date(k.aangemaakt_op).toISOString(),
        })),
        actieveBlokkades: blk.rows,
      });
    }),

    // 8b. Режим новачка та поріг неактивності пристроїв (ADR-001 §5.1, §10.8).
    'POST /api/owner/email-bevestiging/bestuur': eigenaarRoute(async (rc, auth, d) => {
      const pool = getPool('systeem');
      if (d.inactiefDagen !== undefined) {
        const stap = await deps.stepUp(rc, auth);
        if (stap) return stap;
        const dagen = Math.round(Number(d.inactiefDagen));
        if (!Number.isFinite(dagen) || dagen < 7 || dagen > 730) {
          return error('INACTIEF_DAGEN_ONGELDIG', 400);
        }
        await pool.query(
          `INSERT INTO app.email_kanaal_bestuur (id, inactief_dagen, bijgewerkt_op)
           VALUES ('globaal', $1, now())
           ON CONFLICT (id) DO UPDATE SET inactief_dagen = EXCLUDED.inactief_dagen, bijgewerkt_op = now()`,
          [dagen],
        );
        await auditToevoegen({
          ownerId: auth.user.id,
          actorId: auth.user.id,
          action: 'aanmelden.email-code.inactief-drempel',
          type: 'security',
          result: 'ok',
          service: 'admin',
          details: filterEmailAuditDetails({ context: 'bestuur', result: `${dagen}d` }),
        });
      }
      if (typeof d.beginnerModus === 'boolean') {
        await pool.query(
          `INSERT INTO app.email_kanaal_bestuur (id, beginner_modus, bijgewerkt_op)
           VALUES ('globaal', $1, now())
           ON CONFLICT (id) DO UPDATE SET beginner_modus = EXCLUDED.beginner_modus, bijgewerkt_op = now()`,
          [d.beginnerModus],
        );
      }
      return json({ ok: true });
    }),

    // 8c. Аварійна заморозка або розморожування поштового каналу (ADR-001 §5.2 п.1).
    'POST /api/owner/email-bevestiging/bevriezing': eigenaarRoute(async (rc, auth, d) => {
      const stap = await deps.stepUp(rc, auth);
      if (stap) return stap;
      const bevriezen = d.bevriezen === true;
      const reden = str(d.reden, 300);
      const pool = getPool('systeem');

      if (bevriezen) {
        // Не можна заморозити поштовий канал, якщо це єдиний робочий спосіб входу власника без підтвердженої альтернативи.
        const [pkR, tgR] = await Promise.all([
          pool.query('SELECT count(*)::int AS n FROM app.passkeys WHERE user_id = $1', [auth.user.id]).catch(() => ({ rows: [{ n: 0 }] })),
          pool.query('SELECT count(*)::int AS n FROM app.tg_koppelingen WHERE user_id = $1 AND aanmelden = true', [auth.user.id]).catch(() => ({ rows: [{ n: 0 }] })),
        ]);
        const heeftAlternatief = Number(pkR.rows[0]?.n || 0) > 0 || Number(tgR.rows[0]?.n || 0) > 0 || d.bevestigAlternatief === true;
        if (!heeftAlternatief) {
          return error('LAST_LOGIN_METHOD_PROTECTED', 409);
        }
      }

      await pool.query(
        `INSERT INTO app.email_kanaal_bestuur (id, kanaal_bevroren, bevroren_op, bevroren_door, bevroren_reden, bijgewerkt_op)
         VALUES ('globaal', $1, CASE WHEN $1 THEN now() ELSE NULL END, $2, $3, now())
         ON CONFLICT (id) DO UPDATE SET
           kanaal_bevroren = EXCLUDED.kanaal_bevroren,
           bevroren_op = CASE WHEN EXCLUDED.kanaal_bevroren THEN now() ELSE NULL END,
           bevroren_door = EXCLUDED.bevroren_door,
           bevroren_reden = CASE WHEN EXCLUDED.kanaal_bevroren THEN EXCLUDED.bevroren_reden ELSE '' END,
           bijgewerkt_op = now()`,
        [bevriezen, auth.user.id, bevriezen ? reden : ''],
      );
      if (bevriezen) {
        await pool.query("UPDATE app.email_wachtrij SET status = 'bevroren' WHERE status = 'wachtend'");
      } else {
        await pool.query("UPDATE app.email_wachtrij SET status = 'wachtend' WHERE status = 'bevroren' AND verloopt_op > now()");
      }
      await auditToevoegen({
        ownerId: auth.user.id,
        actorId: auth.user.id,
        action: bevriezen ? 'aanmelden.email-code.kanaal-bevroren' : 'aanmelden.email-code.kanaal-ontdooid',
        type: 'security',
        result: 'ok',
        service: 'admin',
        details: filterEmailAuditDetails({ context: 'bevriezing', result: bevriezen ? 'frozen' : 'unfrozen' }),
      });
      return json({ ok: true, kanaalBevroren: bevriezen });
    }),

    // 8d. Керування порядком профілів доставки, пресетами та конфігурацією Netcup із повторним підтвердженням 2FA (ADR-001 §5.1–5.2).
    'POST /api/owner/email-bevestiging/profielen/volgorde': eigenaarRoute(async (rc, auth, d) => {
      const stap = await deps.stepUp(rc, auth);
      if (stap) return stap;
      const pool = getPool('systeem');
      const preset = str(d.preset, 40);

      if (preset === 'netcup_standaard') {
        await pool.query("UPDATE app.email_bezorging_profielen SET prioriteit = 1, actief = true, gewijzigd_door = $1, bijgewerkt_op = now() WHERE id = 'netcup_smtp_relay'", [auth.user.id]);
        await pool.query("UPDATE app.email_bezorging_profielen SET prioriteit = 2, actief = false, alleen_eigenaar_adressen = true, gewijzigd_door = $1, bijgewerkt_op = now() WHERE id = 'local_smtp_relay'", [auth.user.id]);
        await pool.query("UPDATE app.email_bezorging_profielen SET prioriteit = 3, actief = false, alleen_eigenaar_adressen = true, gewijzigd_door = $1, bijgewerkt_op = now() WHERE id = 'cloudflare_worker_email'", [auth.user.id]);
      } else if (preset === 'lokaal_reserve') {
        if (d.bevestigThuisIpRisico !== true) {
          return error('HOME_IP_EXPOSURE_CONFIRMATION_REQUIRED', 400);
        }
        await pool.query("UPDATE app.email_bezorging_profielen SET prioriteit = 1, actief = true, gewijzigd_door = $1, bijgewerkt_op = now() WHERE id = 'netcup_smtp_relay'", [auth.user.id]);
        await pool.query("UPDATE app.email_bezorging_profielen SET prioriteit = 2, actief = true, alleen_eigenaar_adressen = true, gewijzigd_door = $1, bijgewerkt_op = now() WHERE id = 'local_smtp_relay'", [auth.user.id]);
      } else if (preset === 'netcup_assistent') {
        if (!emailSleutelsGereed()) return error('EMAIL_SLEUTELS_ONTBREKEN', 503);
        const host = str(d.host, 190);
        const poort = Math.round(Number(d.poort || 465));
        const versleuteling = d.versleuteling === 'starttls' ? 'starttls' : 'tls';
        const gebruiker = str(d.gebruiker, 190);
        const wachtwoord = typeof d.wachtwoord === 'string' ? d.wachtwoord.slice(0, 256) : '';
        if (!host || !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(host) || poort < 1 || poort > 65535) {
          return error('SMTP_CONFIG_ONGELDIG', 400);
        }
        const cfgPayload = JSON.stringify({
          host,
          poort,
          versleuteling,
          ...(gebruiker ? { gebruiker } : {}),
          ...(wachtwoord ? { wachtwoord } : {}),
          requireTLS: true,
          rejectUnauthorized: true,
        });
        const { enc } = versleutelEmailVeld('email-profiel:v1:netcup_smtp_relay', cfgPayload);
        await pool.query(
          `UPDATE app.email_bezorging_profielen
              SET config_enc = $1,
                  prioriteit = 1,
                  actief = $2,
                  proef_geslaagd_op = CASE WHEN $3 THEN now() ELSE proef_geslaagd_op END,
                  laatste_controle_op = now(),
                  gewijzigd_door = $4,
                  bijgewerkt_op = now()
            WHERE id = 'netcup_smtp_relay'`,
          [enc, d.activeerDirect === true, d.markeerProefGeslaagd === true, auth.user.id],
        );
      } else if (Array.isArray(d.profielen)) {
        for (const item of d.profielen) {
          const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
          const id = str(obj.id, 40) as EmailBezorgingProfielId;
          if (!(EMAIL_BEZORGING_PROFIELEN as readonly string[]).includes(id)) continue;
          const actief = obj.actief === true;
          if (id === 'local_smtp_relay' && actief && d.bevestigThuisIpRisico !== true) {
            return error('HOME_IP_EXPOSURE_CONFIRMATION_REQUIRED', 400);
          }
          const prio = Math.max(1, Math.min(10, Math.round(Number(obj.prioriteit || 1))));
          await pool.query(
            `UPDATE app.email_bezorging_profielen
                SET prioriteit = $2,
                    actief = $3,
                    alleen_eigenaar_adressen = CASE WHEN $1 = 'netcup_smtp_relay' THEN alleen_eigenaar_adressen ELSE true END,
                    gewijzigd_door = $4,
                    bijgewerkt_op = now()
              WHERE id = $1`,
            [id, prio, actief, auth.user.id],
          );
        }
      } else {
        return error('PROFIEL_WIJZIGING_LEEG', 400);
      }

      await auditToevoegen({
        ownerId: auth.user.id,
        actorId: auth.user.id,
        action: 'aanmelden.email-code.profielen-gewijzigd',
        type: 'security',
        result: 'ok',
        service: 'admin',
        details: filterEmailAuditDetails({ context: 'profielen', provider: preset || 'volgorde', result: 'updated' }),
      });
      return json({ ok: true });
    }),

    // 8e. Ротація ключів підпису DKIM (Ed25519) із перевіркою DNS TXT та 48-годинним утриманням старого ключа (ADR-001 §5.2 п.4).
    'POST /api/owner/email-bevestiging/dkim/roteer': eigenaarRoute(async (rc, auth, d) => {
      const stap = await deps.stepUp(rc, auth);
      if (stap) return stap;
      if (!emailSleutelsGereed()) return error('EMAIL_SLEUTELS_ONTBREKEN', 503);
      const pool = getPool('systeem');
      const actie = str(d.actie, 32) || 'genereer';

      if (actie === 'activeer') {
        const selector = str(d.selector, 32).toLowerCase();
        if (!/^[a-z0-9]{4,32}$/.test(selector)) return error('DKIM_SELECTOR_ONGELDIG', 400);
        const rijR = await pool.query<{ selector: string; domein: string; publieke_sleutel_txt: string }>(
          'SELECT selector, domein, publieke_sleutel_txt FROM app.email_dkim_sleutels WHERE selector = $1 LIMIT 1',
          [selector],
        );
        const rij = rijR.rows[0];
        if (!rij) return error('DKIM_SELECTOR_NIET_GEVONDEN', 404);
        const dnsHost = `${rij.selector}._domainkey.${rij.domein}`;
        let dnsGevonden = d.slaDnsControleOver === true;
        if (!dnsGevonden) {
          const txtRijen = await resolveTxt(dnsHost).catch(() => [] as string[][]);
          const samengevoegd = txtRijen.map((stukken) => stukken.join('')).join(' ');
          const verwachtP = rij.publieke_sleutel_txt.split('p=')[1]?.trim() || '';
          dnsGevonden = Boolean(verwachtP && samengevoegd.includes(verwachtP));
        }
        if (!dnsGevonden) {
          return error('DKIM_DNS_TXT_NOG_NIET_ZICHTBAAR', 409);
        }
        await pool.query(
          `UPDATE app.email_dkim_sleutels
              SET status = 'verificatie_48u',
                  behouden_tot = now() + interval '48 hours'
            WHERE status = 'actief' AND selector <> $1`,
          [selector],
        );
        await pool.query(
          `UPDATE app.email_dkim_sleutels
              SET status = 'actief',
                  dns_geverifieerd_op = now(),
                  geactiveerd_op = now()
            WHERE selector = $1`,
          [selector],
        );
        await auditToevoegen({
          ownerId: auth.user.id,
          actorId: auth.user.id,
          action: 'aanmelden.email-code.dkim-geactiveerd',
          type: 'security',
          result: 'ok',
          service: 'admin',
          details: filterEmailAuditDetails({ context: 'dkim', provider: selector, result: 'activated_48h_grace' }),
        });
        return json({ ok: true, selector, status: 'actief' });
      }

      const nu = new Date();
      const standaardSelector = `mr${nu.getUTCFullYear()}${String(nu.getUTCMonth() + 1).padStart(2, '0')}${randomBytes(2).toString('hex')}`;
      const selector = (str(d.selector, 32).toLowerCase() || standaardSelector).replace(/[^a-z0-9]/g, '').slice(0, 32);
      if (selector.length < 4) return error('DKIM_SELECTOR_ONGELDIG', 400);

      const { publicKey, privateKey } = generateKeyPairSync('ed25519');
      const spkiDer = publicKey.export({ type: 'spki', format: 'der' });
      // Останні 32 байти SPKI Ed25519 — чистий відкритий ключ RFC 8463.
      const rauwePub32 = spkiDer.subarray(spkiDer.length - 32).toString('base64');
      const publiekeTxt = `v=DKIM1; k=ed25519; p=${rauwePub32}`;
      const privePem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
      const { enc, keyVersion } = versleutelEmailVeld(`email-dkim:v1:${selector}`, privePem);

      await pool.query(
        `INSERT INTO app.email_dkim_sleutels
           (selector, domein, algoritme, publieke_sleutel_txt, prive_sleutel_enc, key_version, status, aangemaakt_door)
         VALUES ($1, $2, 'ed25519-sha256', $3, $4, $5, 'wacht_op_dns', $6)`,
        [selector, EMAIL_AFZENDER_DOMEIN, publiekeTxt, enc, keyVersion, auth.user.id],
      );
      await auditToevoegen({
        ownerId: auth.user.id,
        actorId: auth.user.id,
        action: 'aanmelden.email-code.dkim-geroteerd',
        type: 'security',
        result: 'ok',
        service: 'admin',
        details: filterEmailAuditDetails({ context: 'dkim', provider: selector, result: 'generated' }),
      });
      return json({
        ok: true,
        selector,
        domein: EMAIL_AFZENDER_DOMEIN,
        dnsHost: `${selector}._domainkey.${EMAIL_AFZENDER_DOMEIN}`,
        publiekeSleutelTxt: publiekeTxt,
        status: 'wacht_op_dns',
      });
    }),

    // 8f. Експорт журналу доставки та аудиту у відкритому форматі JSONL або CSV з перевіркою хеш-ланцюжка (ADR-001 §5.2 п.3).
    'POST /api/owner/email-bevestiging/export': eigenaarRoute(async (_rc, auth, d) => {
      const formaat: 'jsonl' | 'csv' = d.formaat === 'csv' ? 'csv' : 'jsonl';
      const pool = getPool('systeem');
      const [wachtrijR, auditR, integriteit] = await Promise.all([
        pool.query<{
          id: string;
          context: string;
          prioriteit: string;
          actief_profiel: string | null;
          status: string;
          pogingen: number;
          aangemaakt_op: Date;
          geleverd_op: Date | null;
          laatste_fout: string;
        }>(
          `SELECT id, context, prioriteit, actief_profiel, status, pogingen, aangemaakt_op, geleverd_op, laatste_fout
             FROM app.email_wachtrij
            ORDER BY aangemaakt_op DESC
            LIMIT 500`,
        ),
        pool.query<{
          id: string;
          actie: string;
          uitkomst: string;
          dienst: string;
          details: Record<string, unknown>;
          tijd: Date;
        }>(
          `SELECT id::text AS id, action AS actie, result AS uitkomst, COALESCE(service, '') AS dienst, details, created_at AS tijd
             FROM app.audit
            WHERE action LIKE 'aanmelden.email-code.%'
            ORDER BY id DESC
            LIMIT 500`,
        ).catch(() => ({ rows: [] })),
        auditControle(auth.user.id).catch(() => ({ totaal: 0, hashFout: 0, schakelFout: 0, onverklaardeGaten: 0, geldig: true })),
      ]);

      await auditToevoegen({
        ownerId: auth.user.id,
        actorId: auth.user.id,
        action: 'aanmelden.email-code.journaal-export',
        type: 'security',
        result: 'ok',
        service: 'admin',
        details: filterEmailAuditDetails({ context: 'export', result: formaat }),
      });

      const rijen = [
        ...wachtrijR.rows.map((w) => ({
          soort: 'bezorging',
          id: w.id,
          tijd: new Date(w.aangemaakt_op).toISOString(),
          actie: `wachtrij.${w.context}`,
          status: w.status,
          profiel: w.actief_profiel || '',
          vertragingMs: w.geleverd_op ? Math.max(0, new Date(w.geleverd_op).getTime() - new Date(w.aangemaakt_op).getTime()) : null,
          maskedEmail: '***',
          detail: w.laatste_fout || '',
        })),
        ...auditR.rows.map((a) => ({
          soort: 'audit',
          id: a.id,
          tijd: new Date(a.tijd).toISOString(),
          actie: a.actie,
          status: a.uitkomst,
          profiel: String(a.details?.provider || ''),
          vertragingMs: null,
          maskedEmail: String(a.details?.maskedEmail || ''),
          detail: String(a.details?.result || ''),
        })),
      ].sort((a, b) => (a.tijd < b.tijd ? 1 : -1));

      if (formaat === 'csv') {
        const csvEsc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""').replace(/[\r\n]+/g, ' ')}"`;
        const kop = 'soort,id,tijd,actie,status,profiel,vertragingMs,maskedEmail,detail,ketenGeldig';
        const lijnen = rijen.map((r) =>
          [r.soort, r.id, r.tijd, r.actie, r.status, r.profiel, r.vertragingMs ?? '', r.maskedEmail, r.detail, Boolean((integriteit as { geldig?: boolean }).geldig)]
            .map(csvEsc)
            .join(','),
        );
        return json({
          ok: true,
          formaat: 'csv',
          ketenIntegriteit: integriteit,
          aantal: rijen.length,
          inhoud: [kop, ...lijnen].join('\n'),
        });
      }

      const lijnen = [
        JSON.stringify({ soort: 'keten_integriteit', gecontroleerdOp: new Date().toISOString(), ...integriteit }),
        ...rijen.map((r) => JSON.stringify(r)),
      ];
      return json({
        ok: true,
        formaat: 'jsonl',
        ketenIntegriteit: integriteit,
        aantal: rijen.length,
        inhoud: lijnen.join('\n'),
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

    // 10. Ручний запуск обробки черги доставки, контролю завислих відкриттів > 5 хв та GDPR-очищення власником.
    'POST /api/owner/email-bevestiging/wachtrij/verwerk': eigenaarRoute(async (_rc, _auth, d) => {
      const limiet = Math.min(50, Math.max(1, Number(d.limiet || 20)));
      const [uit, hangend, opgeruimd] = await Promise.all([
        verwerkEmailWachtrij(limiet),
        controleerHangendeEmailOpeningen().catch(() => ({ afgehandeld: 0 })),
        d.ruimOp === true ? ruimVerlopenEmailSporenOp().catch(() => null) : Promise.resolve(null),
      ]);
      return json({
        ok: true,
        ...uit,
        hangendeOpeningenAfgehandeld: hangend.afgehandeld,
        ...(opgeruimd ? { opgeruimd } : {}),
      });
    }),
  };
}
