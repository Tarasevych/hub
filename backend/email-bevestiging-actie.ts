// ADR-001 (Етап 3, §3.2, §4.1–4.3): легка сторінка підтвердження GET /email-actie,
// моніторинг атак (поріг 3 недійсні токени / 5 хв), журналювання 3 подій життєвого циклу,
// контроль завислого відкриття > 5 хв, дублювання коду в сповіщення з show-on-demand і вибір каналів.
import { auditToevoegen, type AuditGebeurtenis } from '../server/platform/audit';
import { getPool } from '../server/platform/pg';
import { limietSleutel } from '../shared/ip-limiet';
import {
  canoniekeEmailActieBasis,
  filterEmailAuditDetails,
  ontsleutelEmailCode,
} from './email-bevestiging-kern';
import { canoniekeSessiesUrl, maskeerEmailCode } from './email-bevestiging-sjablonen';
import { gebruikerVeldenZetten } from './gebruiker-schrijven';
import { meld } from './melder';
import { naarTelegrams } from './telegram-aanmelden/meldingen';

/** Суворий CSP для сторінок підтвердження GET /email-actie та AMP-частин (ADR-001 §3.2). */
export const EMAIL_ACTIE_CSP =
  "default-src 'none'; script-src 'self' https://cdn.ampproject.org; style-src 'self'; img-src 'self' data:; form-action 'self' https://id.tarasevych.com; frame-ancestors 'none'; frame-src 'none'; base-uri 'none'";

export const EMAIL_ACTIE_AANVAL_DREMPEL = 3;
export const EMAIL_ACTIE_AANVAL_VENSTER_MS = 5 * 60 * 1000;
export const EMAIL_ACTIE_HANGEND_MS = 5 * 60 * 1000;
export const EMAIL_CODE_SHOW_ON_DEMAND_SEC = 10;

export const AMP_TOEGESTANE_ORIGINS: ReadonlySet<string> = new Set([
  'https://mail.google.com',
  'https://amp.gmail.dev',
  'https://mail.yahoo.com',
]);

export type EmailKanaalVoorkeuren = {
  /** Центр сповіщень сайту — завжди увімкнений і не вимикається (ADR-001 §4.1–4.2). */
  siteMeldingen: true;
  /** Додаткове дублювання активного коду в Telegram (типово вимкнено). */
  telegram: boolean;
  /** Показувати 6-значний код у темі листа Subject (типово вимкнено). */
  toonCodeInOnderwerp: boolean;
};

export const STANDAARD_EMAIL_VOORKEUREN: EmailKanaalVoorkeuren = Object.freeze({
  siteMeldingen: true,
  telegram: false,
  toonCodeInOnderwerp: false,
});

// ------------------------------------------------------------------------------------------------ моніторинг атак на /email-actie
/**
 * Лічильники атак на сторінку підтвердження id.tarasevych.com (ADR-001 §3.2):
 * поріг 3 і більше недійсних токенів на одну адресу/ціль за 5 хвилин вмикає підвищений захист
 * із обов'язковим записом у app.audit через fail-closed auditToevoegen.
 */
export class EmailActieAanvalMonitor {
  private readonly ongeldigPerDoel = new Map<string, number[]>();
  private readonly ongeldigPerIp = new Map<string, number[]>();
  private readonly verhoogdeIps = new Map<string, number>();

  private snoei(lijst: number[], nu: number): number[] {
    const grens = nu - EMAIL_ACTIE_AANVAL_VENSTER_MS;
    return lijst.filter((t) => t > grens);
  }

  public async registreerOngeldigToken(
    o: { doelSleutel: string; ip: string; ownerId?: string | null; codeId?: string | null; nu?: number },
    auditFn: (g: AuditGebeurtenis) => Promise<unknown> = auditToevoegen,
  ): Promise<{ aantalDoel: number; aantalIp: number; drempelBereikt: boolean }> {
    const nu = o.nu ?? Date.now();
    const doel = String(o.doelSleutel || 'onbekend').trim().toLowerCase().slice(0, 128);
    const ipNorm = limietSleutel(o.ip) || 'onbekend';

    const dLijst = this.snoei(this.ongeldigPerDoel.get(doel) ?? [], nu);
    dLijst.push(nu);
    this.ongeldigPerDoel.set(doel, dLijst);

    const iLijst = this.snoei(this.ongeldigPerIp.get(ipNorm) ?? [], nu);
    iLijst.push(nu);
    this.ongeldigPerIp.set(ipNorm, iLijst);

    const drempelBereikt = dLijst.length >= EMAIL_ACTIE_AANVAL_DREMPEL || iLijst.length >= EMAIL_ACTIE_AANVAL_DREMPEL;
    if (drempelBereikt) {
      this.verhoogdeIps.set(ipNorm, nu + EMAIL_ACTIE_AANVAL_VENSTER_MS);
      await auditFn({
        ownerId: o.ownerId ?? null,
        actorId: null,
        action: 'aanmelden.email-code.aanval-drempel',
        type: 'security',
        result: 'denied',
        service: 'identity',
        details: filterEmailAuditDetails({
          context: 'email_actie_aanval',
          codeId: o.codeId ?? null,
          provider: 'email_actie',
          result: 'threshold_reached',
          attemptNr: dLijst.length,
        }),
      });
    }
    return { aantalDoel: dLijst.length, aantalIp: iLijst.length, drempelBereikt };
  }

  public isIpVerhoogd(ip: string, nu = Date.now()): boolean {
    const ipNorm = limietSleutel(ip) || 'onbekend';
    const tot = this.verhoogdeIps.get(ipNorm) ?? 0;
    if (tot <= nu) {
      this.verhoogdeIps.delete(ipNorm);
      return false;
    }
    return true;
  }

  public wis(): void {
    this.ongeldigPerDoel.clear();
    this.ongeldigPerIp.clear();
    this.verhoogdeIps.clear();
  }
}

export const standaardActieAanvalMonitor = new EmailActieAanvalMonitor();

// ------------------------------------------------------------------------------------------------ безпечна сторінка GET /email-actie
const htmlEsc = (s: string): string =>
  String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

/**
 * Рендерить легку WCAG 2.2 AA сторінку підтвердження для безпечного GET /email-actie (ADR-001 §3.2):
 *   • GET ніколи не змінює стан і не погашає токен (захист від поштових автосканерів);
 *   • дія («Це я» / «Це не я») виконується виключно через POST на канонічний хост;
 *   • жодного розкриття внутрішнього етапу (доставлено / відкрито / прострочено / використано);
 *   • жодного вбудованого <script> або <style> (відповідає суворому CSP без 'unsafe-inline').
 */
export function bouwEmailActieHtml(o: {
  taal: 'uk' | 'nl';
  codeId: string;
  doel: 'ja' | 'nee';
  token: string;
}): string {
  const taal: 'uk' | 'nl' = o.taal === 'nl' ? 'nl' : 'uk';
  const titel = taal === 'nl' ? 'Bevestig uw keuze — Mijn Ruimte' : 'Підтвердьте дію — Мій простір';
  const kop =
    o.doel === 'nee'
      ? taal === 'nl'
        ? 'Bevestig dat u dit niet was'
        : 'Підтвердьте, що це були не ви'
      : taal === 'nl'
        ? 'Bevestig dat u dit was'
        : 'Підтвердьте, що це були ви';
  const uitleg =
    taal === 'nl'
      ? 'Deze pagina wijzigt niets zolang u niet op de bevestigingsknop drukt. Klik hieronder om de actie veilig te voltooien.'
      : 'Відкриття цієї сторінки нічого не змінює. Натисніть кнопку нижче, щоб безпечно підтвердити обрану дію.';
  const knopTekst =
    o.doel === 'nee'
      ? taal === 'nl'
        ? 'Bevestigen: Dit ben ik niet'
        : 'Підтвердити: Це не я'
      : taal === 'nl'
        ? 'Bevestigen: Dit ben ik'
        : 'Підтвердити: Це я';
  const sessiesTekst = taal === 'nl' ? 'Mijn apparaten bekijken' : 'Переглянути «Мої пристрої»';
  const actieUrl = `${canoniekeEmailActieBasis()}/api/email-actie/verbruik`;
  const sessiesUrl = canoniekeSessiesUrl();

  return `<!doctype html>
<html lang="${taal}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <meta name="referrer" content="no-referrer" />
  <title>${htmlEsc(titel)}</title>
</head>
<body>
  <main role="main" aria-labelledby="email-actie-kop">
    <h1 id="email-actie-kop">${htmlEsc(kop)}</h1>
    <p>${htmlEsc(uitleg)}</p>
    <form method="post" action="${htmlEsc(actieUrl)}">
      <input type="hidden" name="codeId" value="${htmlEsc(o.codeId)}" />
      <input type="hidden" name="doel" value="${htmlEsc(o.doel)}" />
      <input type="hidden" name="token" value="${htmlEsc(o.token)}" />
      <button type="submit">${htmlEsc(knopTekst)}</button>
    </form>
    <p><a href="${htmlEsc(sessiesUrl)}">${htmlEsc(sessiesTekst)}</a></p>
  </main>
</body>
</html>`;
}

/**
 * Подія 2 життєвого циклу: посилання відкрито (безпечний GET /email-actie).
 * Фіксує geopend_op у базі та записує подію в app.audit через fail-closed auditToevoegen,
 * ніколи не списуючи токен і не розкриваючи стан у відповіді.
 */
export async function registreerEmailActieGeopend(
  o: { codeId: string; ip: string },
  auditFn: (g: AuditGebeurtenis) => Promise<unknown> = auditToevoegen,
): Promise<void> {
  if (!/^[0-9a-f-]{36}$/i.test(String(o.codeId || ''))) return;
  try {
    const r = await getPool('systeem').query<{ id: string; user_id: string; context: string }>(
      `UPDATE app.email_aanmeld_codes
          SET geopend_op = COALESCE(geopend_op, now())
        WHERE id = $1
          AND gebruikt_op IS NULL
          AND ingetrokken_op IS NULL
          AND verloopt_op > now()
       RETURNING id, user_id, context`,
      [o.codeId],
    );
    const rij = r.rows[0];
    if (!rij) return;
    await auditFn({
      ownerId: rij.user_id,
      actorId: null,
      action: 'aanmelden.email-code.link-geopend',
      type: 'security',
      result: 'ok',
      service: 'identity',
      details: filterEmailAuditDetails({
        context: rij.context,
        codeId: rij.id,
        provider: 'email_actie',
        result: 'opened',
      }),
    });
  } catch {
    /* нейтральна відповідь не розкриває внутрішнього стану */
  }
}

/**
 * Контроль завислого відкриття понад 5 хвилин (ADR-001 §3.2):
 * якщо посилання відкрито (GET), але дію (POST) не обрано понад 5 хвилин,
 * заморожує/відкликає токен, записує подію в app.audit і надсилає нагадування користувачу.
 */
export async function controleerHangendeEmailOpeningen(
  auditFn: (g: AuditGebeurtenis) => Promise<unknown> = auditToevoegen,
): Promise<{ afgehandeld: number }> {
  const pool = getPool('systeem');
  const r = await pool.query<{ id: string; user_id: string; context: string }>(
    `UPDATE app.email_aanmeld_codes
        SET ingetrokken_op = now(),
            code_enc = NULL,
            token_ja_hash = NULL,
            token_nee_hash = NULL,
            reden = 'hangend_geopend'
      WHERE geopend_op IS NOT NULL
        AND gebruikt_op IS NULL
        AND ingetrokken_op IS NULL
        AND verloopt_op > now()
        AND geopend_op < now() - interval '5 minutes'
     RETURNING id, user_id, context`,
  );
  for (const rij of r.rows) {
    await auditFn({
      ownerId: rij.user_id,
      actorId: null,
      action: 'aanmelden.email-code.hangend-geopend',
      type: 'security',
      result: 'ok',
      service: 'identity',
      details: filterEmailAuditDetails({
        context: rij.context,
        codeId: rij.id,
        provider: 'email_actie',
        result: 'stalled_frozen',
      }),
    }).catch(() => undefined);
    await meld(
      rij.user_id,
      'security',
      'Посилання підтвердження відкрито без вибору дії / Bevestigingslink geopend zonder keuze',
      'Посилання з листа підтвердження відкривали понад 5 хвилин тому, але дію не обрали — для безпеки токен зупинено. / Een link uit de bevestigingsmail werd meer dan 5 minuten geleden geopend zonder keuze — het token is uit voorzorg geblokkeerd.',
      canoniekeSessiesUrl(),
    ).catch(() => undefined);
  }
  return { afgehandeld: r.rows.length };
}

// ------------------------------------------------------------------------------------------------ дублювання коду в сповіщення, show-on-demand і вибір каналів (§4.2–4.3)
export async function leesEmailKanaalVoorkeuren(userId: string): Promise<EmailKanaalVoorkeuren> {
  if (!userId) return { ...STANDAARD_EMAIL_VOORKEUREN };
  try {
    const r = await getPool('systeem').query<{ data: Record<string, unknown> }>(
      "SELECT data FROM app.records WHERE tbl = 'users' AND id = $1 LIMIT 1",
      [userId],
    );
    const raw = (r.rows[0]?.data?.emailCodeVoorkeuren || {}) as Record<string, unknown>;
    return {
      siteMeldingen: true, // центр сповіщень сайту завжди активний і не вимикається
      telegram: raw.telegram === true,
      toonCodeInOnderwerp: raw.toonCodeInOnderwerp === true,
    };
  } catch {
    return { ...STANDAARD_EMAIL_VOORKEUREN };
  }
}

export async function bewaarEmailKanaalVoorkeuren(
  userId: string,
  invoer: Partial<Pick<EmailKanaalVoorkeuren, 'telegram' | 'toonCodeInOnderwerp'>>,
  auditFn: (g: AuditGebeurtenis) => Promise<unknown> = auditToevoegen,
): Promise<EmailKanaalVoorkeuren> {
  const huidig = await leesEmailKanaalVoorkeuren(userId);
  const nieuw: EmailKanaalVoorkeuren = {
    siteMeldingen: true,
    telegram: typeof invoer.telegram === 'boolean' ? invoer.telegram : huidig.telegram,
    toonCodeInOnderwerp:
      typeof invoer.toonCodeInOnderwerp === 'boolean' ? invoer.toonCodeInOnderwerp : huidig.toonCodeInOnderwerp,
  };
  await gebruikerVeldenZetten(userId, { emailCodeVoorkeuren: nieuw, updatedAt: Date.now() });
  await auditFn({
    ownerId: userId,
    actorId: userId,
    action: 'aanmelden.email-code.voorkeuren-gewijzigd',
    type: 'security',
    result: 'ok',
    service: 'identity',
    details: filterEmailAuditDetails({
      context: 'voorkeuren',
      provider: nieuw.telegram ? 'site+telegram' : 'site',
      result: nieuw.toonCodeInOnderwerp ? 'subject_code_aan' : 'subject_code_uit',
    }),
  });
  return nieuw;
}

/**
 * Обов'язкове дублювання коду в панель сповіщень сайту (лише маскований вигляд 12**89)
 * та опційне дублювання в Telegram, якщо користувач увімкнув додатковий канал (ADR-001 §4.2–4.3).
 */
export async function dupliceerCodeNaarMeldingen(o: {
  userId: string;
  codeId: string;
  code: string;
  taal?: 'uk' | 'nl';
}): Promise<{ gemaskeerd: string; telegramVerzonden: boolean }> {
  const gemaskeerd = maskeerEmailCode(o.code);
  const taal: 'uk' | 'nl' = o.taal === 'nl' ? 'nl' : 'uk';
  await meld(
    o.userId,
    'security',
    taal === 'nl' ? 'Bevestigingscode voor aanmelden' : 'Код підтвердження входу',
    taal === 'nl'
      ? `Actieve code: ${gemaskeerd} (10 min geldig). Op een vertrouwd apparaat kunt u de volledige code tijdelijk 10 seconden tonen.`
      : `Активний код: ${gemaskeerd} (дійсний 10 хв). На довіреному пристрої можна тимчасово показати повний код на 10 секунд.`,
    `${canoniekeEmailActieBasis()}/sessions?codeId=${encodeURIComponent(o.codeId)}`,
  ).catch(() => undefined);

  const voork = await leesEmailKanaalVoorkeuren(o.userId);
  let telegramVerzonden = false;
  if (voork.telegram) {
    const n = await naarTelegrams(
      o.userId,
      (tgTaal) =>
        tgTaal === 'nl'
          ? `Bevestigingscode voor aanmelden: ${o.code} (10 min geldig). Deel deze code met niemand.`
          : `Код підтвердження входу: ${o.code} (дійсний 10 хв). Нікому не передавайте цей код.`,
      'gewoon',
      undefined,
      undefined,
      { stil: true },
    ).catch(() => 0);
    telegramVerzonden = n > 0;
  }
  return { gemaskeerd, telegramVerzonden };
}

/**
 * Тимчасовий показ коду за запитом (show-on-demand, 10 секунд) виключно на довіреному пристрої (ADR-001 §4.3).
 * Кожен показ фіксується через fail-closed auditToevoegen лише з дозволеними полями білого списку.
 */
export async function toonEmailCodeOpAanvraag(
  o: { userId: string; codeId: string; vertrouwdApparaat: boolean },
  auditFn: (g: AuditGebeurtenis) => Promise<unknown> = auditToevoegen,
): Promise<{ ok: true; code: string; toonSeconden: number } | { ok: false; fout: string; http: number }> {
  if (!o.vertrouwdApparaat) {
    return { ok: false, fout: 'VERTROUWD_APPARAAT_VEREIST', http: 403 };
  }
  const r = await getPool('systeem').query<{
    id: string;
    user_id: string;
    transactie_id: string;
    context: string;
    code_enc: string | null;
    key_version: number;
    verloopt_op: Date;
    gebruikt_op: Date | null;
    ingetrokken_op: Date | null;
  }>(
    `SELECT id, user_id, transactie_id, context, code_enc, key_version, verloopt_op, gebruikt_op, ingetrokken_op
       FROM app.email_aanmeld_codes
      WHERE id = $1 AND user_id = $2
      LIMIT 1`,
    [o.codeId, o.userId],
  );
  const rij = r.rows[0];
  if (!rij || rij.gebruikt_op || rij.ingetrokken_op || new Date(rij.verloopt_op).getTime() <= Date.now() || !rij.code_enc) {
    return { ok: false, fout: 'EMAIL_CODE_NIET_BESCHIKBAAR', http: 404 };
  }
  const code = ontsleutelEmailCode({
    userId: rij.user_id,
    transactieId: rij.transactie_id,
    codeEnc: rij.code_enc,
    keyVersion: rij.key_version,
  });
  if (!code) return { ok: false, fout: 'EMAIL_CODE_NIET_BESCHIKBAAR', http: 404 };

  await auditFn({
    ownerId: o.userId,
    actorId: o.userId,
    action: 'aanmelden.email-code.getoond',
    type: 'security',
    result: 'ok',
    service: 'identity',
    details: filterEmailAuditDetails({
      context: rij.context,
      codeId: rij.id,
      provider: 'show_on_demand',
      result: 'revealed_10s',
    }),
  });

  return { ok: true, code, toonSeconden: EMAIL_CODE_SHOW_ON_DEMAND_SEC };
}
