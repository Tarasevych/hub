// Серверне ядро, сховище PostgreSQL (під RLS) і API-маршрути єдиної екосистеми сповіщень (GEMINI-002).
// Усі операції читання й запису виконуються через `alsGebruiker(lade.userId, ...)` із `WHERE user_id = $1 AND ruimte = $2`.
// Сигнали від ПК-агента, розширення оглядача, ШІ, пошти, сховища та вебсайту проходять через `interpreteerGebeurtenis`.

import { createHash } from 'node:crypto';
import { error, json, rateLimit } from '../server/platform';
import { auditToevoegen } from '../server/platform/audit';
import { db } from '../server/platform/db';
import type { RouterMiddleware } from '../server/platform/router';
import { alsGebruiker } from './ai-toestemmingen';
import { stuurBijlageMeldingNaarTelegram, stuurKritiekeMeldingNaarTelegram } from './bijlage-telegram-melding';
import { defaultChatDeps } from './connectors-chat';
import { gegevensRuimteVeilig, RuimteFout, technischeRechten } from './ruimte-scheiding';
import { AI_AANBIEDER_BIJ_ID, type AiAanbiederId } from '../shared/ai-aanbieders';
import type { Lade } from '../shared/ruimte-scheiding';
import { jsonbTekst } from '../shared/tekst-veilig';
import { zichtbaarVoor, type Ontvanger as MeldingOntvanger } from '../shared/melding-soorten';
import { sfeerVanRij } from '../shared/meldingen-soorten';
import {
  bepaalOntvangstStaat,
  bouwAiPromptVoorGebeurtenis,
  GEBEURTENIS_STATUSSEN,
  herkenKanaal,
  interneAiAnalyse,
  interpreteerGebeurtenis,
  MELDING_KAPSEL_AFLEVERING_VLAG,
  normaliseerGebeurtenis,
  normaliseerProfiel,
  standaardProfiel,
  type MeldingAiSamenvatting,
  type MeldingEcosysteemGebeurtenis,
  type MeldingEcosysteemProfiel,
  type MeldingGebeurtenisStatus,
  type MeldingKanaal,
  type MeldingPrioriteit,
  type MeldingSubdomein,
  type OntvangstStaat,
  type RuimteType,
} from '../shared/meldingen-ecosysteem';

type Auth = { errorCode: string } | { user: { id: string; status?: string; role?: string; email?: string }; tab?: string };
type RequireSession = (event: unknown, body: unknown) => Promise<Auth>;

class LimietFout extends Error {
  readonly retryAfter: number;
  constructor(retryAfter?: number) {
    super('RATE_LIMITED');
    this.retryAfter = typeof retryAfter === 'number' && Number.isFinite(retryAfter) && retryAfter > 0 ? Math.ceil(retryAfter) : 60;
  }
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DEDUP_VENSTER_MS = 10 * 60 * 1000;
const SITE_NOTIF_MAX_BRONS = 12;
const siteNotifVenster = new Map<string, { vensterStart: number; telling: number }>();

export type SiteNotifLimietResult = {
  toegestaan: boolean;
  telling: number;
  vingerafdruk: string;
};

export function siteNotificatieVingerafdruk(invoer: {
  userId: string;
  kind: string;
  title: string;
  message?: string;
  vensterMs?: number;
}): string {
  const vensterMs = Math.max(60_000, invoer.vensterMs ?? DEDUP_VENSTER_MS);
  const bucket = Math.floor(Date.now() / vensterMs);
  const hash = createHash('sha256')
    .update(`${invoer.userId}|${invoer.kind}|${invoer.title}|${invoer.message ?? ''}|${bucket}`)
    .digest('hex')
    .slice(0, 32);
  return `notif:${hash}`;
}

function schrijfLokaalVensterTelling(sleutel: string, max: number, vensterMs: number): { ok: boolean; telling: number } {
  const nu = Date.now();
  if (siteNotifVenster.size > 2000) {
    for (const [k, v] of siteNotifVenster) {
      if (nu - v.vensterStart >= vensterMs) siteNotifVenster.delete(k);
    }
    if (siteNotifVenster.size > 2000) siteNotifVenster.clear();
  }
  const bestaand = siteNotifVenster.get(sleutel);
  if (!bestaand || nu - bestaand.vensterStart >= vensterMs) {
    siteNotifVenster.set(sleutel, { vensterStart: nu, telling: 1 });
    return { ok: true, telling: 1 };
  }
  bestaand.telling += 1;
  return { ok: bestaand.telling <= max, telling: bestaand.telling };
}

/**
 * Повторно використовуваний обмежувач і дедуплікатор для `site_notifications` (AUDIT-007 R2):
 * глушить повтори однакових сповіщень і хвилі >N подій одного виду в межах 10-хвилинного вікна.
 */
export async function magSiteNotificatieAanmaken(invoer: {
  userId: string;
  kind: string;
  title: string;
  message?: string;
  maxPerVingerafdruk?: number;
  maxPerBron?: number;
  vensterMs?: number;
}): Promise<SiteNotifLimietResult> {
  const vensterMs = Math.max(60_000, invoer.vensterMs ?? DEDUP_VENSTER_MS);
  const vensterSec = Math.max(60, Math.round(vensterMs / 1000));
  const maxFp = Math.max(1, invoer.maxPerVingerafdruk ?? 1);
  const maxBron = Math.max(1, invoer.maxPerBron ?? SITE_NOTIF_MAX_BRONS);
  const vingerafdruk = siteNotificatieVingerafdruk({ ...invoer, vensterMs });
  const fpLokaal = schrijfLokaalVensterTelling(vingerafdruk, maxFp, vensterMs);
  if (!fpLokaal.ok) {
    return { toegestaan: false, telling: fpLokaal.telling, vingerafdruk };
  }
  const bronSleutel = `site-notif-bron:${invoer.userId}:${invoer.kind}`;
  const bronLokaal = schrijfLokaalVensterTelling(bronSleutel, maxBron, vensterMs);
  if (!bronLokaal.ok) {
    return { toegestaan: false, telling: bronLokaal.telling, vingerafdruk };
  }
  try {
    const [fpLim, bronLim] = await Promise.all([
      rateLimit(vingerafdruk, maxFp, vensterSec),
      rateLimit(bronSleutel, maxBron, vensterSec),
    ]);
    if (!fpLim.ok || !bronLim.ok) {
      return { toegestaan: false, telling: Math.max(fpLokaal.telling, bronLokaal.telling), vingerafdruk };
    }
  } catch {
    /* в ізольованих тестах без PG спираємося на вікно пам’яті */
  }
  return { toegestaan: true, telling: fpLokaal.telling, vingerafdruk };
}

function bouwDedupSleutelVoorGebeurtenis(
  userId: string,
  ruimte: RuimteType,
  bron: string,
  kanaal: string,
  soort: string,
  titel: string,
  bericht: string,
): string {
  const venster = Math.floor(Date.now() / DEDUP_VENSTER_MS);
  const digest = createHash('sha256')
    .update(`${userId}|${ruimte}|${bron}|${kanaal}|${soort}|${titel}|${bericht}|${venster}`)
    .digest('hex')
    .slice(0, 40);
  return `dedup:${digest}`;
}

export async function meldingLade(
  userId: string,
  body: unknown,
  fallbackTab?: string,
  opties: { isProfielBeheer?: boolean } = {},
): Promise<Lade> {
  const b = body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
  const tab = String(b.tabContext ?? fallbackTab ?? '');
  let actieveRuimte: RuimteType = 'prive';
  try {
    actieveRuimte = await gegevensRuimteVeilig(userId, { tabContext: tab });
  } catch {
    actieveRuimte = 'prive';
  }
  const gevraagd = b.ruimte === 'technisch' ? 'technisch' : b.ruimte === 'prive' ? 'prive' : null;
  if (gevraagd === 'prive') return { userId, ruimte: 'prive' };
  if (gevraagd === 'technisch' && actieveRuimte !== 'technisch') {
    if (opties.isProfielBeheer) {
      const r = await technischeRechten(userId).catch(() => ({ ok: false as const }));
      if (r.ok) return { userId, ruimte: 'technisch' };
    }
    throw new RuimteFout('TECHNISCHE_RUIMTE_VEREIST', 403);
  }
  return { userId, ruimte: actieveRuimte };
}

export async function leesProfiel(lade: Lade): Promise<MeldingEcosysteemProfiel> {
  return alsGebruiker(lade.userId, async (q) => {
    const res = await q(
      `SELECT instellingen, (extract(epoch FROM bijgewerkt_op) * 1000)::bigint AS bijgewerkt
         FROM app.melding_ecosysteem_profiel
        WHERE user_id = $1 AND ruimte = $2`,
      [lade.userId, lade.ruimte],
    );
    if (!res.rows[0]) return standaardProfiel(lade.ruimte);
    const r = res.rows[0] as Record<string, unknown>;
    const raw = (r.instellingen && typeof r.instellingen === 'object' ? r.instellingen : {}) as Record<string, unknown>;
    return normaliseerProfiel({ ...raw, bijgewerktOp: Number(r.bijgewerkt || raw.bijgewerktOp || 0) }, lade.ruimte);
  });
}

export async function schrijfProfiel(lade: Lade, invoer: unknown): Promise<MeldingEcosysteemProfiel> {
  const profiel = normaliseerProfiel(invoer, lade.ruimte);
  const opslag = { ...profiel, bijgewerktOp: Date.now() };
  await alsGebruiker(lade.userId, async (q) => {
    await q(
      `INSERT INTO app.melding_ecosysteem_profiel (user_id, ruimte, instellingen, bijgewerkt_op)
       VALUES ($1, $2, $3::jsonb, now())
       ON CONFLICT (user_id, ruimte)
       DO UPDATE SET instellingen = EXCLUDED.instellingen, bijgewerkt_op = now()`,
      [lade.userId, lade.ruimte, jsonbTekst(opslag)],
    );
  });
  return opslag;
}

const KOLOMMEN = `
  id, ruimte, externe_sleutel, kanaal, subdomein, bron, prioriteit, status,
  titel, bericht, uitleg, context_label, herhalingen,
  uitgesteld_tot, auto_gearchiveerd,
  (extract(epoch FROM afgeleverd_op) * 1000)::bigint AS afgeleverd_op,
  (extract(epoch FROM gelezen_op) * 1000)::bigint AS gelezen_op,
  bijlagen, acties, meta, ai_samenvatting,
  (extract(epoch FROM aangemaakt_op) * 1000)::bigint AS aangemaakt_op,
  (extract(epoch FROM bijgewerkt_op) * 1000)::bigint AS bijgewerkt_op
`;

export async function slaGebeurtenisOp(
  lade: Lade,
  invoer: Record<string, unknown>,
): Promise<MeldingEcosysteemGebeurtenis> {
  const ruweSoort = typeof invoer.soort === 'string' ? invoer.soort : undefined;
  const geb = interpreteerGebeurtenis(
    {
      ruimte: lade.ruimte,
      externeSleutel: typeof invoer.externeSleutel === 'string' ? invoer.externeSleutel : undefined,
      bron: typeof invoer.bron === 'string' ? invoer.bron : undefined,
      kanaal: typeof invoer.kanaal === 'string' ? (invoer.kanaal as MeldingKanaal) : undefined,
      subdomein: typeof invoer.subdomein === 'string' ? (invoer.subdomein as MeldingSubdomein) : undefined,
      soort: ruweSoort,
      ernst: typeof invoer.ernst === 'string' ? invoer.ernst : undefined,
      status: typeof invoer.status === 'string' ? (invoer.status as MeldingGebeurtenisStatus) : undefined,
      herhalingen: typeof invoer.herhalingen === 'number' ? invoer.herhalingen : undefined,
      aangemaaktOp: typeof invoer.aangemaaktOp === 'number' ? invoer.aangemaaktOp : undefined,
      bijgewerktOp: typeof invoer.bijgewerktOp === 'number' ? invoer.bijgewerktOp : undefined,
      titel: typeof invoer.titel === 'string' ? invoer.titel : undefined,
      bericht: typeof invoer.bericht === 'string' ? invoer.bericht : undefined,
      uitleg: typeof invoer.uitleg === 'string' ? invoer.uitleg : undefined,
      contextLabel: typeof invoer.contextLabel === 'string' ? invoer.contextLabel : undefined,
      link: typeof invoer.link === 'string' ? invoer.link : undefined,
      bijlagen: Array.isArray(invoer.bijlagen) ? invoer.bijlagen : undefined,
      acties: Array.isArray(invoer.acties) ? invoer.acties : undefined,
      meta: {
        ...(typeof invoer.service === 'string' && invoer.service ? { service: invoer.service } : {}),
        ...(invoer.meta && typeof invoer.meta === 'object' ? (invoer.meta as Record<string, unknown>) : {}),
      },
    },
    lade.ruimte,
  );

  // Якщо канал некритичного сповіщення вимкнений у профілі користувача, воно автоматично відправляється в архів (auto_gearchiveerd = true),
  // зберігаючи чесні мітки доставки (✓) та прочитання (✓✓) без фальшивого позначення прочитаним.
  const profiel = await leesProfiel(lade).catch(() => standaardProfiel(lade.ruimte));
  const kanaalGefilterd =
    geb.kanaal !== 'beveiliging' &&
    geb.prioriteit !== 'kritiek' &&
    profiel.kanalen[geb.kanaal]?.actief === false;
  const autoGearchiveerd = Boolean(invoer.autoGearchiveerd) || kanaalGefilterd;
  const doelStatus: MeldingGebeurtenisStatus =
    autoGearchiveerd && geb.status === 'nieuw' ? 'archief' : geb.status;
  const aantalHerhalingen = Math.max(1, geb.herhalingen);

  const effectieveSleutel =
    geb.externeSleutel ||
    bouwDedupSleutelVoorGebeurtenis(
      lade.userId,
      lade.ruimte,
      geb.bron,
      geb.kanaal,
      ruweSoort || '',
      geb.titel,
      geb.bericht,
    );

  const opgeslagen = await alsGebruiker(lade.userId, async (q) => {
    if (!geb.externeSleutel) {
      const coalesced = await q(
        `UPDATE app.melding_ecosysteem_gebeurtenissen
            SET herhalingen = COALESCE(herhalingen, 1) + 1,
                prioriteit = CASE
                  WHEN $6 = 'kritiek' THEN 'kritiek'
                  ELSE prioriteit
                END,
                uitleg = CASE WHEN $7 <> '' THEN $7 ELSE uitleg END,
                context_label = CASE WHEN $8 <> '' THEN $8 ELSE context_label END,
                meta = meta || $9::jsonb,
                bijgewerkt_op = now()
          WHERE id = (
            SELECT id
              FROM app.melding_ecosysteem_gebeurtenissen
             WHERE user_id = $1
               AND ruimte = $2
               AND bron = $3
               AND titel = $4
               AND bericht = $5
               AND status = 'nieuw'
               AND bijgewerkt_op >= now() - interval '10 minutes'
             ORDER BY bijgewerkt_op DESC
             LIMIT 1
          )
         RETURNING ${KOLOMMEN}`,
        [
          lade.userId,
          lade.ruimte,
          geb.bron,
          geb.titel,
          geb.bericht,
          geb.prioriteit,
          geb.uitleg,
          geb.contextLabel,
          jsonbTekst(geb.meta),
        ],
      );
      if (coalesced?.rows?.length) {
        return normaliseerGebeurtenis(coalesced.rows[0] as Record<string, unknown>);
      }
    }

    if (geb.prioriteit !== 'kritiek' && geb.kanaal !== 'beveiliging') {
      const burstCheck = await q(
        `SELECT COUNT(*)::int AS aantal
           FROM app.melding_ecosysteem_gebeurtenissen
          WHERE user_id = $1
            AND ruimte = $2
            AND bron = $3
            AND status = 'nieuw'
            AND aangemaakt_op >= now() - interval '60 seconds'`,
        [lade.userId, lade.ruimte, geb.bron],
      );
      if (Number(burstCheck?.rows?.[0]?.aantal || 0) >= 12) {
        const burstCoalesced = await q(
          `UPDATE app.melding_ecosysteem_gebeurtenissen
              SET herhalingen = COALESCE(herhalingen, 1) + 1,
                  uitleg = CASE WHEN $4 <> '' THEN $4 ELSE uitleg END,
                  context_label = CASE WHEN $5 <> '' THEN $5 ELSE context_label END,
                  meta = meta || $6::jsonb,
                  bijgewerkt_op = now()
            WHERE id = (
              SELECT id
                FROM app.melding_ecosysteem_gebeurtenissen
               WHERE user_id = $1
                 AND ruimte = $2
                 AND bron = $3
                 AND status = 'nieuw'
               ORDER BY bijgewerkt_op DESC
               LIMIT 1
            )
           RETURNING ${KOLOMMEN}`,
          [lade.userId, lade.ruimte, geb.bron, geb.uitleg, geb.contextLabel, jsonbTekst(geb.meta)],
        );
        if (burstCoalesced?.rows?.length) {
          return normaliseerGebeurtenis(burstCoalesced.rows[0] as Record<string, unknown>);
        }
      }
    }

    const r = await q(
      `INSERT INTO app.melding_ecosysteem_gebeurtenissen
        (user_id, ruimte, externe_sleutel, kanaal, subdomein, bron, prioriteit, status, titel, bericht, uitleg, context_label, herhalingen, bijlagen, acties, meta, auto_gearchiveerd)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14::jsonb, $15::jsonb, $16::jsonb, $17)
         ON CONFLICT (user_id, ruimte, externe_sleutel) WHERE externe_sleutel <> ''
         DO UPDATE SET
           herhalingen = GREATEST(app.melding_ecosysteem_gebeurtenissen.herhalingen + 1, EXCLUDED.herhalingen),
           prioriteit = CASE
             WHEN EXCLUDED.prioriteit = 'kritiek' THEN 'kritiek'
             ELSE app.melding_ecosysteem_gebeurtenissen.prioriteit
           END,
           status = CASE
             WHEN EXCLUDED.status = 'opgelost' THEN 'opgelost'
             WHEN app.melding_ecosysteem_gebeurtenissen.status = 'opgelost' THEN EXCLUDED.status
             ELSE app.melding_ecosysteem_gebeurtenissen.status
           END,
           auto_gearchiveerd = app.melding_ecosysteem_gebeurtenissen.auto_gearchiveerd OR EXCLUDED.auto_gearchiveerd,
           titel = CASE WHEN EXCLUDED.titel <> '' THEN EXCLUDED.titel ELSE app.melding_ecosysteem_gebeurtenissen.titel END,
           bericht = CASE WHEN EXCLUDED.bericht <> '' THEN EXCLUDED.bericht ELSE app.melding_ecosysteem_gebeurtenissen.bericht END,
           uitleg = CASE WHEN EXCLUDED.uitleg <> '' THEN EXCLUDED.uitleg ELSE app.melding_ecosysteem_gebeurtenissen.uitleg END,
           context_label = CASE WHEN EXCLUDED.context_label <> '' THEN EXCLUDED.context_label ELSE app.melding_ecosysteem_gebeurtenissen.context_label END,
           bijlagen = CASE WHEN jsonb_array_length(EXCLUDED.bijlagen) > 0 THEN EXCLUDED.bijlagen ELSE app.melding_ecosysteem_gebeurtenissen.bijlagen END,
           acties = CASE WHEN jsonb_array_length(EXCLUDED.acties) > 0 THEN EXCLUDED.acties ELSE app.melding_ecosysteem_gebeurtenissen.acties END,
           meta = app.melding_ecosysteem_gebeurtenissen.meta || EXCLUDED.meta,
           bijgewerkt_op = now()
         RETURNING ${KOLOMMEN}`,
      [
        lade.userId,
        lade.ruimte,
        effectieveSleutel,
        geb.kanaal,
        geb.subdomein,
        geb.bron,
        geb.prioriteit,
        doelStatus,
        geb.titel,
        geb.bericht,
        geb.uitleg,
        geb.contextLabel,
        aantalHerhalingen,
        jsonbTekst(geb.bijlagen),
        jsonbTekst(geb.acties),
        jsonbTekst(geb.meta),
        autoGearchiveerd,
      ],
    );
    return normaliseerGebeurtenis(r.rows[0] as Record<string, unknown>);
  });

  if (geb.bron === 'verbinding-bewijs') {
    const m = (geb.meta || {}) as Record<string, unknown>;
    const soortCode = ruweSoort || String(m.soort || 'server_storing');
    const bewijsDetails = {
      ruimte: lade.ruimte,
      externeSleutel: opgeslagen.externeSleutel,
      dienst: String(m.dienst || opgeslagen.subdomein || '').slice(0, 64),
      foutCode: String(m.foutCode || '').slice(0, 80),
      statusCode: Number.isFinite(Number(m.statusCode)) ? Math.trunc(Number(m.statusCode)) : 0,
      duurMs: Number.isFinite(Number(m.duurMs)) ? Math.max(0, Math.trunc(Number(m.duurMs))) : null,
      pogingenAantal: Math.max(1, Number.isFinite(Number(m.pogingenAantal)) ? Math.trunc(Number(m.pogingenAantal)) : opgeslagen.herhalingen),
      route: String(m.route || '').slice(0, 200),
    };
    if (soortCode === 'netwerk_offline') {
      await auditToevoegen({
        ownerId: lade.userId,
        actorId: lade.userId,
        action: 'owner.systeem.verbinding.offline',
        type: 'diagnose',
        result: 'failure',
        details: bewijsDetails,
      }).catch(() => undefined);
    } else {
      await auditToevoegen({
        ownerId: lade.userId,
        actorId: lade.userId,
        action: 'owner.systeem.verbinding.storing',
        type: 'diagnose',
        result: 'failure',
        details: bewijsDetails,
      }).catch(() => undefined);
    }
    if (opgeslagen.status === 'opgelost') {
      await auditToevoegen({
        ownerId: lade.userId,
        actorId: lade.userId,
        action: 'owner.systeem.verbinding.hersteld',
        type: 'diagnose',
        result: 'success',
        details: bewijsDetails,
      }).catch(() => undefined);
    }
  }

  return opgeslagen;
}

export async function lijstStroom(
  lade: Lade,
  opties: {
    kanaal?: string;
    subdomein?: string;
    status?: string;
    zoek?: string;
    limiet?: number;
    sinds?: number;
    bekendAantal?: number;
    ontvanger?: MeldingOntvanger;
  } = {},
): Promise<{ gebeurtenissen?: MeldingEcosysteemGebeurtenis[]; ongelezen: number; ongewijzigd?: boolean; serverTijd?: number }> {
  const limiet = Math.max(1, Math.min(120, Math.trunc(Number(opties.limiet) || 60)));
  return alsGebruiker(lade.userId, async (q) => {
    // Автоматично пробуджуємо події, чий термін відкладення вже настав.
    const gewekt = await q(
      `UPDATE app.melding_ecosysteem_gebeurtenissen
          SET status = 'nieuw', uitgesteld_tot = NULL, bijgewerkt_op = now()
        WHERE user_id = $1 AND ruimte = $2 AND status = 'uitgesteld' AND uitgesteld_tot IS NOT NULL AND uitgesteld_tot <= now()`,
      [lade.userId, lade.ruimte],
    ).catch(() => null);

    const zonderFilter =
      (!opties.kanaal || opties.kanaal === 'alle') &&
      (!opties.subdomein || opties.subdomein === 'alle') &&
      !opties.status &&
      !(opties.zoek && opties.zoek.trim());
    const sinds = typeof opties.sinds === 'number' && Number.isFinite(opties.sinds) && opties.sinds > 0 ? Math.trunc(opties.sinds) : 0;

    let dbMaxOp = 0;
    let dbOngelezen = 0;
    let dbTotaal = 0;
    try {
      const metaRes = await q(
        `SELECT COALESCE((EXTRACT(EPOCH FROM MAX(bijgewerkt_op)) * 1000)::bigint, 0) AS max_op,
                COUNT(*) FILTER (WHERE status = 'nieuw')::int AS ongelezen,
                COUNT(*)::int AS totaal
           FROM app.melding_ecosysteem_gebeurtenissen
          WHERE user_id = $1 AND ruimte = $2`,
        [lade.userId, lade.ruimte],
      );
      const mr = (metaRes?.rows?.[0] || {}) as Record<string, unknown>;
      dbMaxOp = Number(mr.max_op || 0);
      dbOngelezen = Number(mr.ongelezen || 0);
      dbTotaal = Number(mr.totaal || 0);
    } catch {
      /* безпечний резерв для ізольованих моків БД у модульних тестах */
    }

    let serverMeldItems: Array<Record<string, unknown>> = [];
    let siteMaxOp = 0;
    let siteOngelezenExtra = 0;
    try {
      const serverMeld = await db.list<Record<string, unknown>>('site_notifications', {
        filter: { recipientUserId: lade.userId },
        limit: 25,
        nieuwsteEerst: true,
      });
      serverMeldItems = serverMeld.items;
      for (const s of serverMeldItems) {
        if (sfeerVanRij(s) !== lade.ruimte) continue;
        if (opties.ontvanger && !zichtbaarVoor(s.kind, opties.ontvanger)) continue;
        const ts = Math.max(Number(s.updatedAt || 0), Number(s.readAt || 0), Number(s.createdAt || 0));
        if (ts > siteMaxOp) siteMaxOp = ts;
        if (s.read !== true) siteOngelezenExtra++;
      }
    } catch {
      /* якщо site_notifications недоступна в ізольованому тесті — працюємо чисто на новій таблиці */
    }

    const hoogsteTijd = Math.max(dbMaxOp, siteMaxOp);
    if (
      sinds > 0 &&
      zonderFilter &&
      (gewekt?.rowCount ?? 0) === 0 &&
      hoogsteTijd > 0 &&
      hoogsteTijd <= sinds &&
      (opties.bekendAantal === undefined || Math.min(limiet, dbTotaal) <= opties.bekendAantal)
    ) {
      return {
        ongewijzigd: true,
        ongelezen: dbOngelezen + siteOngelezenExtra,
        serverTijd: hoogsteTijd,
      };
    }

    const conds = ['user_id = $1', 'ruimte = $2'];
    const params: unknown[] = [lade.userId, lade.ruimte];
    if (opties.kanaal && opties.kanaal !== 'alle') {
      params.push(String(opties.kanaal));
      conds.push(`kanaal = $${params.length}`);
    }
    if (opties.subdomein && opties.subdomein !== 'alle') {
      params.push(String(opties.subdomein));
      conds.push(`subdomein = $${params.length}`);
    }
    if (opties.status && (GEBEURTENIS_STATUSSEN as readonly string[]).includes(opties.status)) {
      params.push(opties.status);
      conds.push(`status = $${params.length}`);
    }
    const zoekNorm = opties.zoek ? opties.zoek.trim().slice(0, 80) : '';
    if (zoekNorm) {
      const escaped = zoekNorm.replace(/[%_\\]/g, '\\$&');
      params.push(`%${escaped}%`);
      const idx = params.length;
      conds.push(`(titel ILIKE $${idx} ESCAPE '\\' OR bericht ILIKE $${idx} ESCAPE '\\' OR bron ILIKE $${idx} ESCAPE '\\' OR context_label ILIKE $${idx} ESCAPE '\\')`);
    }
    params.push(limiet);
    const res = await q(
      `SELECT ${KOLOMMEN}
         FROM app.melding_ecosysteem_gebeurtenissen
        WHERE ${conds.join(' AND ')}
        ORDER BY
          CASE status WHEN 'nieuw' THEN 0 WHEN 'uitgesteld' THEN 1 WHEN 'gelezen' THEN 2 WHEN 'opgelost' THEN 3 ELSE 4 END,
          CASE prioriteit WHEN 'kritiek' THEN 0 WHEN 'hoog' THEN 1 WHEN 'normaal' THEN 2 ELSE 3 END,
          bijgewerkt_op DESC
        LIMIT $${params.length}`,
      params,
    );
    const gebeurtenissen = res.rows.map((r) => normaliseerGebeurtenis(r as Record<string, unknown>));

    // Також підтягуємо останні непрочитані серверні сповіщення з `site_notifications` цієї ж просторової полички,
    // якщо вони ще не записані як події потоку, щоб панель бачила 100% подій сайту без розривів.
    const bekendeSleutels = new Set(gebeurtenissen.map((g) => g.externeSleutel).filter(Boolean));
    const zoekLaag = zoekNorm.toLowerCase();
    for (const s of serverMeldItems) {
      const sRuimte: RuimteType = sfeerVanRij(s);
      if (sRuimte !== lade.ruimte) continue;
      if (opties.ontvanger && !zichtbaarVoor(s.kind, opties.ontvanger)) continue;
      const sleutel = `site_notif:${s.id}`;
      if (bekendeSleutels.has(sleutel)) continue;
      const geb = interpreteerGebeurtenis(
        {
          id: sleutel,
          externeSleutel: sleutel,
          ruimte: sRuimte,
          bron: String(s.kind || 'systeem'),
          soort: String(s.kind || ''),
          titel: String(s.title || ''),
          bericht: String(s.message || ''),
          link: typeof s.link === 'string' ? s.link : undefined,
          aangemaaktOp: Number(s.createdAt) || Date.now(),
          gelezen: s.read === true,
        },
        lade.ruimte,
      );
      if (opties.kanaal && opties.kanaal !== 'alle' && geb.kanaal !== opties.kanaal) continue;
      if (opties.subdomein && opties.subdomein !== 'alle' && geb.subdomein !== opties.subdomein) continue;
      if (opties.status && (GEBEURTENIS_STATUSSEN as readonly string[]).includes(opties.status) && geb.status !== opties.status) continue;
      if (zoekLaag) {
        const hay = `${geb.titel} ${geb.bericht} ${geb.bron} ${geb.contextLabel}`.toLowerCase();
        if (!hay.includes(zoekLaag)) continue;
      }
      gebeurtenissen.push(geb);
    }

    const ongelezen = gebeurtenissen.filter((g) => g.status === 'nieuw').length;
    const maxRijOp = gebeurtenissen.reduce((acc, g) => Math.max(acc, Number(g.bijgewerktOp || g.aangemaaktOp || 0)), hoogsteTijd);
    return { gebeurtenissen: gebeurtenissen.slice(0, limiet), ongelezen, serverTijd: maxRijOp || Date.now() };
  });
}

export async function voerActieUit(
  lade: Lade,
  body: Record<string, unknown>,
): Promise<{ ok: boolean; gebeurtenis?: MeldingEcosysteemGebeurtenis }> {
  const rawId = String(body.id || '').trim();
  const actie = String(body.actie || 'statusBijwerken').trim().slice(0, 80);
  const statusDoel = typeof body.status === 'string' && (GEBEURTENIS_STATUSSEN as readonly string[]).includes(body.status)
    ? (body.status as MeldingGebeurtenisStatus)
    : undefined;
  const uitstelMinuten = Math.max(1, Math.min(43_200, Math.trunc(Number(body.uitstelMinuten) || 30)));
  const uitgesteldTot = statusDoel === 'uitgesteld' ? new Date(Date.now() + uitstelMinuten * 60_000).toISOString() : null;

  let bijgewerkt: MeldingEcosysteemGebeurtenis | undefined;
  let uuidLogId: string | null = UUID_RE.test(rawId) ? rawId : null;

  await alsGebruiker(lade.userId, async (q) => {
    if (actie === 'allesGelezen') {
      await q(
        `UPDATE app.melding_ecosysteem_gebeurtenissen
            SET status = 'gelezen',
                afgeleverd_op = COALESCE(afgeleverd_op, now()),
                gelezen_op = COALESCE(gelezen_op, now()),
                bijgewerkt_op = now()
          WHERE user_id = $1 AND ruimte = $2 AND status = 'nieuw'`,
        [lade.userId, lade.ruimte],
      );
    } else if (UUID_RE.test(rawId) && statusDoel) {
      const r = await q(
        `UPDATE app.melding_ecosysteem_gebeurtenissen
            SET status = $3,
                uitgesteld_tot = $4::timestamptz,
                afgeleverd_op = COALESCE(afgeleverd_op, now()),
                gelezen_op = CASE
                  WHEN $3 IN ('gelezen', 'opgelost') THEN COALESCE(gelezen_op, now())
                  WHEN $3 = 'nieuw' THEN NULL
                  ELSE gelezen_op
                END,
                bijgewerkt_op = now()
          WHERE id = $1::uuid AND user_id = $2 AND ruimte = $5
          RETURNING ${KOLOMMEN}`,
        [rawId, lade.userId, statusDoel, uitgesteldTot, lade.ruimte],
      );
      if (r.rows[0]) bijgewerkt = normaliseerGebeurtenis(r.rows[0] as Record<string, unknown>);
    } else if (rawId && statusDoel) {
      // Подія з іншого джерела або синтетична картка без UUID — оновлюємо за externe_sleutel або створюємо зафіксований стан.
      const r = await q(
        `UPDATE app.melding_ecosysteem_gebeurtenissen
            SET status = $3,
                uitgesteld_tot = $4::timestamptz,
                afgeleverd_op = COALESCE(afgeleverd_op, now()),
                gelezen_op = CASE
                  WHEN $3 IN ('gelezen', 'opgelost') THEN COALESCE(gelezen_op, now())
                  WHEN $3 = 'nieuw' THEN NULL
                  ELSE gelezen_op
                END,
                bijgewerkt_op = now()
          WHERE externe_sleutel = $1 AND user_id = $2 AND ruimte = $5
          RETURNING ${KOLOMMEN}`,
        [rawId.slice(0, 180), lade.userId, statusDoel, uitgesteldTot, lade.ruimte],
      );
      if (r.rows[0]) {
        bijgewerkt = normaliseerGebeurtenis(r.rows[0] as Record<string, unknown>);
        uuidLogId = bijgewerkt.id;
      }
    }

    await q(
      `INSERT INTO app.melding_ecosysteem_actie_log (user_id, ruimte, gebeurtenis_id, actie, kanaal, details)
       VALUES ($1, $2, $3::uuid, $4, $5, $6::jsonb)`,
      [
        lade.userId,
        lade.ruimte,
        uuidLogId,
        actie,
        String(body.kanaal || '').slice(0, 64),
        jsonbTekst({ status: statusDoel || null, bronId: rawId.slice(0, 120) }),
      ],
    );
  });

  await auditToevoegen({
    ownerId: lade.userId,
    actorId: lade.userId,
    action: 'owner.meldingen.ecosysteem.actie',
    type: 'instelling',
    result: 'success',
    details: { ruimte: lade.ruimte, actie, status: statusDoel || null },
  }).catch(() => undefined);

  return { ok: true, ...(bijgewerkt ? { gebeurtenis: bijgewerkt } : {}) };
}

export async function voerStatusBulkUit(
  lade: Lade,
  body: Record<string, unknown>,
): Promise<{ ok: boolean; bijgewerkt: number }> {
  const statusDoel =
    typeof body.status === 'string' && (GEBEURTENIS_STATUSSEN as readonly string[]).includes(body.status)
      ? (body.status as MeldingGebeurtenisStatus)
      : undefined;
  if (!statusDoel) return { ok: false, bijgewerkt: 0 };
  const rawItems = Array.isArray(body.items) ? body.items.slice(0, 200) : [];
  const uuids = new Set<string>();
  const sleutels = new Set<string>();
  for (const entry of rawItems) {
    const obj = entry && typeof entry === 'object' ? (entry as Record<string, unknown>) : {};
    const id = String(obj.id || '').trim().slice(0, 180);
    const ext = String(obj.externeSleutel || '').trim().slice(0, 180);
    if (UUID_RE.test(id)) uuids.add(id);
    else if (id) sleutels.add(id);
    if (ext) {
      if (UUID_RE.test(ext)) uuids.add(ext);
      else sleutels.add(ext);
    }
  }
  const uuidLijst = Array.from(uuids);
  const sleutelLijst = Array.from(sleutels);
  if (!uuidLijst.length && !sleutelLijst.length) return { ok: true, bijgewerkt: 0 };
  const uitstelMinuten = Math.max(1, Math.min(43_200, Math.trunc(Number(body.uitstelMinuten) || 30)));
  const uitgesteldTot = statusDoel === 'uitgesteld' ? new Date(Date.now() + uitstelMinuten * 60_000).toISOString() : null;
  let bijgewerkt = 0;

  await alsGebruiker(lade.userId, async (q) => {
    const r = await q(
      `UPDATE app.melding_ecosysteem_gebeurtenissen
          SET status = $3,
              uitgesteld_tot = $4::timestamptz,
              afgeleverd_op = COALESCE(afgeleverd_op, now()),
              gelezen_op = CASE
                WHEN $3 IN ('gelezen', 'opgelost') THEN COALESCE(gelezen_op, now())
                WHEN $3 = 'nieuw' THEN NULL
                ELSE gelezen_op
              END,
              bijgewerkt_op = now()
        WHERE user_id = $1
          AND ruimte = $5
          AND (
            (cardinality($2::uuid[]) > 0 AND id = ANY($2::uuid[]))
            OR (cardinality($6::text[]) > 0 AND externe_sleutel = ANY($6::text[]))
          )`,
      [lade.userId, uuidLijst, statusDoel, uitgesteldTot, lade.ruimte, sleutelLijst],
    );
    bijgewerkt = Number(r?.rowCount ?? (Array.isArray(r?.rows) ? r.rows.length : 0));
    await q(
      `INSERT INTO app.melding_ecosysteem_actie_log (user_id, ruimte, gebeurtenis_id, actie, kanaal, details)
       VALUES ($1, $2, NULL, $3, '', $4::jsonb)`,
      [lade.userId, lade.ruimte, `statusBulk:${statusDoel}`, jsonbTekst({ status: statusDoel, aantal: bijgewerkt })],
    );
  });

  await auditToevoegen({
    ownerId: lade.userId,
    actorId: lade.userId,
    action: 'owner.meldingen.ecosysteem.status_bulk',
    type: 'instelling',
    result: 'success',
    details: { ruimte: lade.ruimte, status: statusDoel, aantal: bijgewerkt },
  }).catch(() => undefined);

  return { ok: true, bijgewerkt };
}

function naarAanbiederId(keuze?: string): AiAanbiederId {
  if (keuze === 'claude') return 'anthropic';
  if (keuze === 'gemini' || keuze === 'openai' || keuze === 'grok' || keuze === 'autoclaw') return keuze;
  return 'gemini';
}

async function externAiVerzoek(
  aanbiederId: AiAanbiederId,
  apiKey: string,
  systeem: string,
  vraag: string,
): Promise<Partial<MeldingAiSamenvatting> | null> {
  const meta = AI_AANBIEDER_BIJ_ID[aanbiederId];
  const model = meta.standaardVertaalModel || meta.standaardModel;
  let tekst = '';

  if (aanbiederId === 'gemini') {
    const res = await fetch(`${meta.eindpunt}/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: { 'x-goog-api-key': apiKey, 'content-type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systeem }] },
        contents: [{ role: 'user', parts: [{ text: vraag }] }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0.2 },
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) return null;
    const j = (await res.json().catch(() => null)) as any;
    tekst = j?.candidates?.[0]?.content?.parts?.map((p: any) => p?.text || '').join('') || '';
  } else if (aanbiederId === 'anthropic') {
    const res = await fetch(meta.eindpunt, {
      method: 'POST',
      headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model, max_tokens: 700, system: systeem, messages: [{ role: 'user', content: vraag }] }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) return null;
    const j = (await res.json().catch(() => null)) as any;
    tekst = Array.isArray(j?.content) ? j.content.filter((c: any) => c.type === 'text').map((c: any) => c.text).join('') : '';
  } else {
    const res = await fetch(meta.eindpunt, {
      method: 'POST',
      headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        model,
        max_tokens: 700,
        messages: [
          { role: 'system', content: systeem },
          { role: 'user', content: vraag },
        ],
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) return null;
    const j = (await res.json().catch(() => null)) as any;
    tekst = String(j?.choices?.[0]?.message?.content || '');
  }

  const jsonMatch = /\{[\s\S]*\}/.exec(tekst);
  if (!jsonMatch) return null;
  try {
    const parsed = JSON.parse(jsonMatch[0]) as Record<string, unknown>;
    return {
      bron: 'extern',
      aanbieder: meta.naamNl,
      samenvatting: String(parsed.samenvatting || '').slice(0, 1400),
      oorzaak: String(parsed.oorzaak || '').slice(0, 900),
      advies: String(parsed.advies || '').slice(0, 1400),
      aanbevolenActies: Array.isArray(parsed.aanbevolenActies) ? parsed.aanbevolenActies.map((x) => String(x).slice(0, 180)).slice(0, 6) : [],
      risico: ['kritiek', 'hoog', 'normaal', 'laag'].includes(String(parsed.risico)) ? (parsed.risico as MeldingPrioriteit) : 'normaal',
      opgesteldOp: Date.now(),
      geschoond: true,
    };
  } catch {
    return null;
  }
}

export async function analyseerMetAi(
  lade: Lade,
  body: Record<string, unknown>,
): Promise<MeldingAiSamenvatting> {
  const lang = body.lang === 'nl' ? 'nl' : 'uk';
  const profiel = await leesProfiel(lade);
  let geb: MeldingEcosysteemGebeurtenis | null = null;
  const id = String(body.id || '').trim();

  if (UUID_RE.test(id)) {
    const r = await alsGebruiker(lade.userId, (q) =>
      q(`SELECT ${KOLOMMEN} FROM app.melding_ecosysteem_gebeurtenissen WHERE id = $1::uuid AND user_id = $2 AND ruimte = $3`, [id, lade.userId, lade.ruimte]),
    );
    if (r.rows[0]) geb = normaliseerGebeurtenis(r.rows[0] as Record<string, unknown>);
  }
  if (!geb) {
    geb = interpreteerGebeurtenis(
      {
        ruimte: lade.ruimte,
        titel: typeof body.titel === 'string' ? body.titel : '',
        bericht: typeof body.bericht === 'string' ? body.bericht : '',
        uitleg: typeof body.uitleg === 'string' ? body.uitleg : '',
        bron: typeof body.bron === 'string' ? body.bron : 'systeem',
        kanaal: typeof body.kanaal === 'string' ? (body.kanaal as MeldingKanaal) : undefined,
        subdomein: typeof body.subdomein === 'string' ? (body.subdomein as MeldingSubdomein) : undefined,
        bijlagen: Array.isArray(body.bijlagen) ? body.bijlagen : [],
      },
      lade.ruimte,
    );
  }

  let uitslag = interneAiAnalyse(geb, lang);
  const modus =
    profiel.ai.modus === 'uit'
      ? 'uit'
      : profiel.ai.modus === 'intern'
        ? 'intern'
        : typeof body.modus === 'string'
          ? body.modus
          : profiel.ai.modus;
  const vermoedtBeveiliging =
    geb.kanaal === 'beveiliging' ||
    herkenKanaal(geb.bron, `${String(body.soort || '')} ${geb.titel}`, geb.subdomein) === 'beveiliging';
  const beveiligingsBlok = profiel.ai.alleenLokaalVoorBeveiliging && vermoedtBeveiliging;

  if (!beveiligingsBlok && (modus === 'extern' || modus === 'beide') && defaultChatDeps.getApiKeyForPurpose) {
    const aanbiederId = naarAanbiederId(typeof body.aanbieder === 'string' ? body.aanbieder : profiel.ai.aanbieder);
    try {
      const apiKey = await defaultChatDeps.getApiKeyForPurpose(lade.userId, aanbiederId);
      if (apiKey) {
        const { systeem, vraag } = bouwAiPromptVoorGebeurtenis(geb, lang);
        const ext = await externAiVerzoek(aanbiederId, apiKey, systeem, vraag);
        if (ext?.samenvatting) {
          uitslag = { ...uitslag, ...ext, bron: 'extern', geschoond: true };
        }
      }
    } catch {
      /* залишаємо миттєвий безпечний локальний розбір */
    }
  }

  if (UUID_RE.test(id)) {
    await alsGebruiker(lade.userId, async (q) => {
      await q(
        `UPDATE app.melding_ecosysteem_gebeurtenissen
            SET ai_samenvatting = $3::jsonb, bijgewerkt_op = now()
          WHERE id = $1::uuid AND user_id = $2 AND ruimte = $4`,
        [id, lade.userId, jsonbTekst(uitslag), lade.ruimte],
      );
      await q(
        `INSERT INTO app.melding_ecosysteem_actie_log (user_id, ruimte, gebeurtenis_id, actie, kanaal, details)
         VALUES ($1, $2, $3::uuid, 'ai-ontleden', $4, $5::jsonb)`,
        [lade.userId, lade.ruimte, id, geb!.kanaal, jsonbTekst({ bron: uitslag.bron, aanbieder: uitslag.aanbieder || '' })],
      );
    }).catch(() => undefined);
  }

  return uitslag;
}

/** Приймає повідомлення про подію від ПК-агента або розширення оглядача через захищений WebSocket-шлюз. */
export async function verwerkAgentMelding(invoer: {
  userId: string;
  agentId: string;
  platform: string | null;
  agentRuimte?: RuimteType;
  msg: Record<string, unknown>;
}): Promise<void> {
  const m = invoer.msg;
  const ruimte: RuimteType = invoer.agentRuimte
    ? invoer.agentRuimte
    : m.ruimte === 'technisch'
      ? 'technisch'
      : 'prive';
  if (ruimte === 'technisch') {
    const rechten = await technischeRechten(invoer.userId).catch(() => ({ ok: false as const }));
    if (!rechten.ok) return;
  }
  const isBrowser = invoer.platform === 'browser';
  const opgeslagen = await slaGebeurtenisOp(
    { userId: invoer.userId, ruimte },
    {
      externeSleutel: typeof m.sleutel === 'string' && m.sleutel ? m.sleutel : `ws:${invoer.agentId}:${String(m.id || Date.now())}`,
      bron: isBrowser ? 'extensie' : 'pc_agent',
      kanaal: isBrowser ? 'extensie' : 'pc_agent',
      subdomein: 'mcp',
      soort: typeof m.soort === 'string' ? m.soort : 'systeem',
      ernst: typeof m.ernst === 'string' ? m.ernst : 'info',
      titel: typeof m.titel === 'string' && m.titel ? m.titel : isBrowser ? 'Сигнал розширення оглядача / Signaal van browserextensie' : 'Сигнал ПК-агента / Signaal van pc-agent',
      bericht: typeof m.bericht === 'string' ? m.bericht : '',
      uitleg: typeof m.uitleg === 'string' ? m.uitleg : '',
      contextLabel: typeof m.context === 'string' ? m.context : `${invoer.platform || 'apparaat'} (${invoer.agentId.slice(0, 8)})`,
      link: typeof m.link === 'string' ? m.link : 'https://mcp.tarasevych.com/',
      bijlagen: Array.isArray(m.bijlagen) ? m.bijlagen : [],
      meta: { agentId: invoer.agentId, platform: invoer.platform || 'onbekend' },
    },
  );
  if (geregistreerdeBijlageVlag && opgeslagen.bijlagen.length > 0 && opgeslagen.herhalingen <= 1) {
    void stuurBijlageMeldingNaarTelegram({ userId: invoer.userId, ruimte }, opgeslagen, {
      vlagAan: geregistreerdeBijlageVlag,
      leesProfielFn: leesProfiel,
    }).catch(() => undefined);
  }
}

function schoonSleutelLijst(raw: unknown, max = 120): { uuids: string[]; sleutels: string[]; siteNotifIds: string[] } {
  if (!Array.isArray(raw)) return { uuids: [], sleutels: [], siteNotifIds: [] };
  const uuids = new Set<string>();
  const sleutels = new Set<string>();
  const siteNotifIds = new Set<string>();
  for (const item of raw.slice(0, max)) {
    const s = String(item || '').trim().slice(0, 180);
    if (!s) continue;
    if (UUID_RE.test(s)) {
      uuids.add(s);
      continue;
    }
    if (s.startsWith('s:') && s.length > 2) {
      const sid = s.slice(2);
      siteNotifIds.add(sid);
      sleutels.add(`site_notif:${sid}`);
      continue;
    }
    if (s.startsWith('site_notif:') && s.length > 'site_notif:'.length) {
      siteNotifIds.add(s.slice('site_notif:'.length));
    }
    sleutels.add(s);
  }
  return {
    uuids: Array.from(uuids),
    sleutels: Array.from(sleutels),
    siteNotifIds: Array.from(siteNotifIds),
  };
}

/**
 * Фіксує квитанції доставки в клієнтську панель (✓ afgeleverd_op) та фактичного перегляду очима (✓✓ gelezen_op),
 * включно зі сповіщеннями, автоматично відправленими в архів за правилами фільтрів.
 */
export async function bevestigOntvangstEnLezing(
  lade: Lade,
  body: Record<string, unknown>,
): Promise<{ ok: boolean; vlag: string; afgeleverdBijgewerkt: number; gelezenBijgewerkt: number; tijdstip: number }> {
  const afgeleverd = schoonSleutelLijst(body.afgeleverdIds, 120);
  const gelezen = schoonSleutelLijst(body.gelezenIds, 120);
  const nu = Date.now();
  let afgeleverdBijgewerkt = 0;
  let gelezenBijgewerkt = 0;

  await alsGebruiker(lade.userId, async (q) => {
    if (afgeleverd.uuids.length > 0 || afgeleverd.sleutels.length > 0) {
      const r = await q(
        `UPDATE app.melding_ecosysteem_gebeurtenissen
            SET afgeleverd_op = COALESCE(afgeleverd_op, now())
          WHERE user_id = $1
            AND ruimte = $2
            AND afgeleverd_op IS NULL
            AND (id::text = ANY($3::text[]) OR (externe_sleutel <> '' AND externe_sleutel = ANY($4::text[])))`,
        [lade.userId, lade.ruimte, afgeleverd.uuids, afgeleverd.sleutels],
      );
      afgeleverdBijgewerkt += Number(r.rowCount || 0);
    }

    if (gelezen.uuids.length > 0 || gelezen.sleutels.length > 0) {
      const r = await q(
        `UPDATE app.melding_ecosysteem_gebeurtenissen
            SET afgeleverd_op = COALESCE(afgeleverd_op, now()),
                gelezen_op = COALESCE(gelezen_op, now()),
                status = CASE WHEN status = 'nieuw' THEN 'gelezen' ELSE status END,
                bijgewerkt_op = now()
          WHERE user_id = $1
            AND ruimte = $2
            AND (gelezen_op IS NULL OR status = 'nieuw')
            AND (id::text = ANY($3::text[]) OR (externe_sleutel <> '' AND externe_sleutel = ANY($4::text[])))`,
        [lade.userId, lade.ruimte, gelezen.uuids, gelezen.sleutels],
      );
      gelezenBijgewerkt += Number(r.rowCount || 0);
    }
  });

  if (gelezen.siteNotifIds.length > 0) {
    try {
      const sids = gelezen.siteNotifIds.slice(0, 40);
      const rijen = await db.get<Record<string, unknown>>('site_notifications', sids);
      const teSchrijven: { id: string; record: Record<string, unknown> }[] = [];
      for (let i = 0; i < sids.length; i += 1) {
        const rij = rijen[i];
        const sid = sids[i];
        if (rij && rij.recipientUserId === lade.userId && rij.read !== true) {
          const { id: _id, ...record } = rij;
          teSchrijven.push({ id: sid, record: { ...record, read: true, readAt: nu } });
        }
      }
      if (teSchrijven.length > 0) {
        await db.update('site_notifications', teSchrijven);
      }
    } catch {
      /* у чистому модульному тесті колекція може бути порожньою */
    }
  }

  if (afgeleverdBijgewerkt > 0 || gelezenBijgewerkt > 0) {
    await auditToevoegen({
      ownerId: lade.userId,
      actorId: lade.userId,
      action: 'owner.meldingen.ecosysteem.ontvangst',
      type: 'instelling',
      result: 'success',
      details: {
        ruimte: lade.ruimte,
        afgeleverdBijgewerkt,
        gelezenBijgewerkt,
      },
    }).catch(() => undefined);
  }

  return {
    ok: true,
    vlag: MELDING_KAPSEL_AFLEVERING_VLAG,
    afgeleverdBijgewerkt,
    gelezenBijgewerkt,
    tijdstip: nu,
  };
}

export type AfleveringGebruikerSamenvatting = {
  userId: string;
  label: string;
  totaal: number;
  wachtOpAflevering: number;
  afgeleverdOngelezen: number;
  gelezen: number;
  autoGearchiveerdOngelezen: number;
  laatsteAfleveringOp: number | null;
};

export type AfleveringOverzichtItem = {
  id: string;
  userId: string;
  gebruikerLabel: string;
  ruimte: RuimteType;
  kanaal: MeldingKanaal;
  subdomein: MeldingSubdomein;
  status: MeldingGebeurtenisStatus;
  ontvangstStaat: OntvangstStaat;
  autoGearchiveerd: boolean;
  titel: string;
  aangemaaktOp: number;
  afgeleverdOp: number | null;
  gelezenOp: number | null;
};

/**
 * Адміністративний контроль доставки та перегляду сповіщень по користувачах:
 * дозволяє адміністраторові точно бачити, чи сповіщення надійшло в клієнтську панель (✓),
 * чи переглянуто людиною (✓✓), чи тихо заархівовано фільтром без перегляду, чи застрягло без доставки (⏳).
 */
export async function leesAfleveringOverzichtVoorBeheer(
  adminUserId: string,
  body: Record<string, unknown>,
): Promise<{
  ok: true;
  samenvatting: {
    totaal: number;
    wachtOpAflevering: number;
    afgeleverdOngelezen: number;
    gelezen: number;
    autoGearchiveerdOngelezen: number;
  };
  perGebruiker: AfleveringGebruikerSamenvatting[];
  items: AfleveringOverzichtItem[];
}> {
  const rechten = await technischeRechten(adminUserId).catch(() => ({ ok: false as const }));
  if (!rechten.ok) throw new RuimteFout('TECHNISCHE_RUIMTE_VEREIST', 403);

  const ruimteFilter = body.ruimte === 'prive' || body.ruimte === 'technisch' ? (body.ruimte as RuimteType) : null;
  const alleenAandacht = Boolean(body.alleenOngelezen);
  const limiet = Math.max(5, Math.min(80, Math.trunc(Number(body.limiet) || 40)));

  const gebruikersMap = new Map<string, string>();
  gebruikersMap.set(adminUserId, adminUserId.slice(0, 8));
  try {
    const gebruikers = await db.list<Record<string, unknown>>('users', { limit: 80 });
    for (const u of gebruikers.items) {
      const uid = String(u.id || '').trim();
      if (!uid) continue;
      if (u.status && u.status !== 'approved') continue;
      const naam = String(u.displayName || u.name || u.email || uid.slice(0, 8)).trim();
      gebruikersMap.set(uid, naam.slice(0, 80));
    }
  } catch {
    /* якщо колекція users недоступна в ізольованому тесті — перевіряємо поточного адміністратора */
  }
  if (typeof body.doelUserId === 'string' && body.doelUserId.trim()) {
    const doel = body.doelUserId.trim().slice(0, 80);
    if (!gebruikersMap.has(doel)) gebruikersMap.set(doel, doel.slice(0, 16));
  }

  const perGebruiker: AfleveringGebruikerSamenvatting[] = [];
  const alleItems: AfleveringOverzichtItem[] = [];
  let totaal = 0;
  let wachtOpAflevering = 0;
  let afgeleverdOngelezen = 0;
  let gelezen = 0;
  let autoGearchiveerdOngelezen = 0;

  for (const [uid, label] of gebruikersMap.entries()) {
    await alsGebruiker(uid, async (q) => {
      const ruimteCond = ruimteFilter ? 'AND ruimte = $2' : '';
      const params: unknown[] = ruimteFilter ? [uid, ruimteFilter] : [uid];
      const telRes = await q(
        `SELECT
           COUNT(*)::int AS totaal,
           COUNT(*) FILTER (WHERE afgeleverd_op IS NULL AND gelezen_op IS NULL AND status <> 'gelezen')::int AS wacht,
           COUNT(*) FILTER (WHERE afgeleverd_op IS NOT NULL AND gelezen_op IS NULL AND status <> 'gelezen')::int AS afgeleverd_ongelezen,
           COUNT(*) FILTER (WHERE gelezen_op IS NOT NULL OR status = 'gelezen')::int AS gelezen,
           COUNT(*) FILTER (WHERE auto_gearchiveerd = true AND gelezen_op IS NULL AND status <> 'gelezen')::int AS auto_archief_ongelezen,
           (extract(epoch FROM MAX(afgeleverd_op)) * 1000)::bigint AS laatste_aflevering
         FROM app.melding_ecosysteem_gebeurtenissen
         WHERE user_id = $1 ${ruimteCond}`,
        params,
      );
      const tr = (telRes.rows[0] || {}) as Record<string, unknown>;
      const uTotaal = Number(tr.totaal || 0);
      const uWacht = Number(tr.wacht || 0);
      const uAfg = Number(tr.afgeleverd_ongelezen || 0);
      const uGel = Number(tr.gelezen || 0);
      const uAuto = Number(tr.auto_archief_ongelezen || 0);
      const uLaatste = tr.laatste_aflevering ? Number(tr.laatste_aflevering) : null;

      totaal += uTotaal;
      wachtOpAflevering += uWacht;
      afgeleverdOngelezen += uAfg;
      gelezen += uGel;
      autoGearchiveerdOngelezen += uAuto;

      if (uTotaal > 0 || uid === adminUserId) {
        perGebruiker.push({
          userId: uid,
          label,
          totaal: uTotaal,
          wachtOpAflevering: uWacht,
          afgeleverdOngelezen: uAfg,
          gelezen: uGel,
          autoGearchiveerdOngelezen: uAuto,
          laatsteAfleveringOp: uLaatste && uLaatste > 0 ? uLaatste : null,
        });
      }

      const aandachtCond = alleenAandacht ? `AND (gelezen_op IS NULL AND status <> 'gelezen')` : '';
      const lijstParams = [...params, limiet];
      const rijenRes = await q(
        `SELECT ${KOLOMMEN}
           FROM app.melding_ecosysteem_gebeurtenissen
          WHERE user_id = $1 ${ruimteCond} ${aandachtCond}
          ORDER BY
            CASE
              WHEN afgeleverd_op IS NULL AND gelezen_op IS NULL AND status <> 'gelezen' THEN 0
              WHEN gelezen_op IS NULL AND status <> 'gelezen' THEN 1
              ELSE 2
            END,
            aangemaakt_op DESC
          LIMIT $${lijstParams.length}`,
        lijstParams,
      );
      for (const r of rijenRes.rows) {
        const g = normaliseerGebeurtenis(r as Record<string, unknown>);
        alleItems.push({
          id: g.id,
          userId: uid,
          gebruikerLabel: label,
          ruimte: g.ruimte,
          kanaal: g.kanaal,
          subdomein: g.subdomein,
          status: g.status,
          ontvangstStaat: bepaalOntvangstStaat(g),
          autoGearchiveerd: Boolean(g.autoGearchiveerd),
          titel: g.titel,
          aangemaaktOp: g.aangemaaktOp,
          afgeleverdOp: g.afgeleverdOp ?? null,
          gelezenOp: g.gelezenOp ?? null,
        });
      }
    });
  }

  const rangStaat: Record<OntvangstStaat, number> = { wacht: 0, afgeleverd: 1, gelezen: 2 };
  alleItems.sort((a, b) => {
    const rDiff = rangStaat[a.ontvangstStaat] - rangStaat[b.ontvangstStaat];
    if (rDiff !== 0) return rDiff;
    return b.aangemaaktOp - a.aangemaaktOp;
  });

  await auditToevoegen({
    ownerId: adminUserId,
    actorId: adminUserId,
    action: 'owner.meldingen.ecosysteem.aflevering_overzicht',
    type: 'diagnose',
    result: 'success',
    details: { ruimteFilter: ruimteFilter || 'alle', totaal, wachtOpAflevering, afgeleverdOngelezen },
  }).catch(() => undefined);

  return {
    ok: true,
    samenvatting: {
      totaal,
      wachtOpAflevering,
      afgeleverdOngelezen,
      gelezen,
      autoGearchiveerdOngelezen,
    },
    perGebruiker,
    items: alleItems.slice(0, limiet),
  };
}

let geregistreerdeBijlageVlag: ((u: { id: string }) => Promise<boolean>) | undefined;

export function meldingEcosysteemRoutes(deps: {
  requireSession: RequireSession;
  ontvanger?: (user: { id: string; email?: string; role?: string }) => Promise<MeldingOntvanger>;
  rateLimit?: typeof rateLimit;
  bijlageWeergaveVlag?: (u: { id: string }) => Promise<boolean>;
}): Record<string, RouterMiddleware[]> {
  if (deps.bijlageWeergaveVlag) geregistreerdeBijlageVlag = deps.bijlageWeergaveVlag;
  const limietControle = deps.rateLimit ?? rateLimit;
  const metSessie = (
    fn: (lade: Lade, body: Record<string, unknown>, user: { id: string; role?: string; email?: string }) => Promise<unknown>,
    opties: { isProfielBeheer?: boolean } = {},
  ) =>
    (async (raw: unknown) => {
      const ctx = raw as { event: unknown; body: unknown };
      const auth = await deps.requireSession(ctx.event, ctx.body);
      if ('errorCode' in auth) return error(auth.errorCode, 401);
      if (auth.user.status !== 'approved') return error('OWNER_SESSION_REQUIRED', 401);
      const body = (ctx.body && typeof ctx.body === 'object' ? ctx.body : {}) as Record<string, unknown>;
      try {
        const lade = await meldingLade(auth.user.id, body, auth.tab, opties);
        return json(await fn(lade, body, auth.user));
      } catch (e) {
        if (e instanceof RuimteFout) return error(e.code, e.status);
        if (e instanceof LimietFout) return error('RATE_LIMITED', 429, { retryAfter: e.retryAfter });
        console.error('[meldingen-ecosysteem] помилка маршруту:', (e as Error).message);
        return error('MELDING_ECOSYSTEEM_MISLUKT', 500);
      }
    }) as unknown as RouterMiddleware;

  return {
    'POST /api/owner/meldingen/ecosysteem/profiel': [
      metSessie(async (lade) => ({ ok: true, ruimte: lade.ruimte, profiel: await leesProfiel(lade) }), { isProfielBeheer: true }),
    ],
    'POST /api/owner/meldingen/ecosysteem/profiel/opslaan': [
      metSessie(
        async (lade, body) => {
          const profiel = await schrijfProfiel(lade, body.profiel ?? body);
          return { ok: true, ruimte: lade.ruimte, profiel };
        },
        { isProfielBeheer: true },
      ),
    ],
    'POST /api/owner/meldingen/ecosysteem/stroom': [
      metSessie(async (lade, body, user) => ({
        ok: true,
        ruimte: lade.ruimte,
        ...(await lijstStroom(lade, {
          kanaal: typeof body.kanaal === 'string' ? body.kanaal : undefined,
          subdomein: typeof body.subdomein === 'string' ? body.subdomein : undefined,
          status: typeof body.status === 'string' ? body.status : undefined,
          zoek: typeof body.zoek === 'string' ? body.zoek : undefined,
          limiet: Number(body.limiet) || 60,
          sinds: typeof body.sinds === 'number' && Number.isFinite(body.sinds) ? body.sinds : undefined,
          bekendAantal: typeof body.bekendAantal === 'number' && Number.isFinite(body.bekendAantal) ? body.bekendAantal : undefined,
          ontvanger: deps.ontvanger ? await deps.ontvanger(user).catch(() => undefined) : undefined,
        })),
      })),
    ],
    'POST /api/owner/meldingen/ecosysteem/gebeurtenis': [
      metSessie(async (lade, body) => {
        const limiet = await limietControle(`melding-event:${lade.userId}`, 60, 60);
        if (!limiet.ok) throw new LimietFout(limiet.retryAfter);
        const gebeurtenis = await slaGebeurtenisOp(lade, body);
        if (
          deps.bijlageWeergaveVlag &&
          gebeurtenis.bijlagen.length > 0 &&
          gebeurtenis.herhalingen <= 1 &&
          gebeurtenis.status !== 'opgelost'
        ) {
          void stuurBijlageMeldingNaarTelegram(lade, gebeurtenis, {
            vlagAan: deps.bijlageWeergaveVlag,
            leesProfielFn: leesProfiel,
          }).catch(() => undefined);
        } else if (
          gebeurtenis.bijlagen.length === 0 &&
          gebeurtenis.prioriteit === 'kritiek' &&
          gebeurtenis.herhalingen <= 1 &&
          gebeurtenis.status !== 'opgelost'
        ) {
          void stuurKritiekeMeldingNaarTelegram(lade, gebeurtenis, {
            leesProfielFn: leesProfiel,
          }).catch(() => undefined);
        }
        return { ok: true, ruimte: lade.ruimte, gebeurtenis };
      }),
    ],
    'POST /api/owner/meldingen/ecosysteem/actie': [
      metSessie(async (lade, body) => ({ ruimte: lade.ruimte, ...(await voerActieUit(lade, body)) })),
    ],
    'POST /api/owner/meldingen/ecosysteem/status-bulk': [
      metSessie(async (lade, body) => ({ ruimte: lade.ruimte, ...(await voerStatusBulkUit(lade, body)) })),
    ],
    'POST /api/owner/meldingen/ecosysteem/ontvangst': [
      metSessie(async (lade, body) => ({
        ruimte: lade.ruimte,
        ...(await bevestigOntvangstEnLezing(lade, body)),
      })),
    ],
    'POST /api/owner/meldingen/ecosysteem/aflevering-overzicht': [
      metSessie(
        async (_lade, body, user) => await leesAfleveringOverzichtVoorBeheer(user.id, body),
        { isProfielBeheer: true },
      ),
    ],
    'POST /api/owner/meldingen/ecosysteem/ai-ontleden': [
      metSessie(async (lade, body) => {
        const limiet = await limietControle(`melding-ai:${lade.userId}`, 40, 3600);
        if (!limiet.ok) throw new LimietFout(limiet.retryAfter);
        const samenvatting = await analyseerMetAi(lade, body);
        return { ok: true, ruimte: lade.ruimte, samenvatting };
      }),
    ],
  };
}
