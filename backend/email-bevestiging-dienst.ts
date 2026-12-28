// ADR-001 (Етап 2, §2.1–2.2, §3.2): сервіс 6-значних кодів підтвердження, ліміти без глобальної квоти,
// експоненціальне блокування app.email_code_blokkades та підписані одноразові URL-токени (256 біт, Base64Url).
import { createHmac } from 'node:crypto';
import { auditToevoegen, type AuditGebeurtenis } from '../server/platform/audit';
import { getPool } from '../server/platform/pg';
import { limietSleutel } from '../shared/ip-limiet';
import { apparaatCookieHash } from './apparaat-cookie';
import { maskeerEmailAdres, planEmailInWachtrij } from './email-bevestiging-bezorging';
import {
  actieveEmailSleutels,
  berekenEmailCodeHash,
  berekenEmailUrlTokenHash,
  canoniekeEmailActieBasis,
  emailSleutelsGereed,
  filterEmailAuditDetails,
  genereerEmailCode6,
  genereerEmailUrlToken,
  isEmailAdresBevestigdVoorAanmelden,
  isEmailKanaalBevroren,
  verifieerAanmeldBindingHash,
  verifieerEmailCodeHash,
  versleutelEmailCodePakket,
} from './email-bevestiging-kern';
import { leesEmailContextBeleid } from './email-bevestiging-sjablonen';
import { eigenaarUserId } from './integraties-kluis';
import { meld } from './melder';
import { apparaatCookieSleutel } from './nieuw-apparaat';
import { SERVICE_HOSTS } from './uitrol-identiteit';

export const EMAIL_CODE_TTL_MS = 10 * 60 * 1000;
export const EMAIL_CODE_MAX_POGINGEN = 4;
export const EMAIL_CODE_COOLDOWN_MS = 60 * 1000;
export const EMAIL_CODE_IDEMPOTENCY_MS = 60 * 1000;
export const EMAIL_CODE_MAX_PER_UUR_ONVERTROUWD = 10;
export const EMAIL_CODE_MAX_PER_DAG_ONVERTROUWD = 25;
export const EMAIL_CODE_PER_IP_MAX_PER_MIN = 5;
export const EMAIL_CODE_EIGENAAR_RESERVE_PER_UUR = 30;
/** Сходи ескалації блокування (хвилини): 30 хв -> 1 год -> 2 год -> 4 год -> 8 год -> 16 год -> стеля 24 год (ADR-001 §2.2). */
export const EMAIL_CODE_BLOKKADE_STAPPEN_MIN = Object.freeze([30, 60, 120, 240, 480, 960, 1440] as const);

export type EmailCodeContext =
  | 'nieuw_apparaat'
  | 'bekend_apparaat'
  | 'afstand_inlog'
  | 'email_wijzigen'
  | 'wachtwoord_herstel'
  | 'registratie'
  | 'terugkeer_inactief'
  | 'stap_op_actie';

export type EmailActieDoel = 'email_actie_ja' | 'email_actie_nee';

// ------------------------------------------------------------------------------------------------ ліміти без спільної глобальної квоти
export type LimietUitslag =
  | { ok: true; emmer: 'eigenaar_reserve' | 'standaard' }
  | { ok: false; reden: 'ACCOUNT_COOLDOWN' | 'IP_LIMIET' | 'ACCOUNT_UUR_PLAFOND' | 'ACCOUNT_DAG_PLAFOND' | 'EIGENAAR_RESERVE_LIMIET'; retryAfter: number };

/**
 * Незалежний облік частоти запитів без спільної глобальної квоти вузла (ADR-001 §2.2):
 *   • 1 код/хв на обліковий запис;
 *   • окрема недоторканна резервна квота для власника з перевіреного довіреного пристрою (__Secure-tsv_apparaat);
 *   • жодного імунітету лише за адресою власника без довіреного пристрою;
 *   • per-IP ліміт із /64-нормалізацією IPv6 (limietSleutel) та стелі 10/год і 25/добу на userId з недовірених пристроїв.
 */
export class EmailCodeLimietBeheer {
  private readonly accountLaatste = new Map<string, number>();
  private readonly accountUur = new Map<string, number[]>();
  private readonly accountDag = new Map<string, number[]>();
  private readonly ipMinuut = new Map<string, number[]>();
  private readonly eigenaarReserveUur = new Map<string, number[]>();

  private snoei(lijst: number[], nu: number, vensterMs: number): number[] {
    const grens = nu - vensterMs;
    return lijst.filter((t) => t > grens);
  }

  public controleerEnRegistreer(o: {
    userId: string;
    ip: string;
    isEigenaar: boolean;
    vertrouwdApparaat: boolean;
    nu?: number;
  }): LimietUitslag {
    const nu = o.nu ?? Date.now();
    const userId = String(o.userId || '').trim();
    const ipSleutel = limietSleutel(o.ip) || 'onbekend';

    // 1. 1 код на хвилину на один обліковий запис.
    const laatst = this.accountLaatste.get(userId) ?? 0;
    if (laatst > 0 && nu - laatst < EMAIL_CODE_COOLDOWN_MS) {
      return { ok: false, reden: 'ACCOUNT_COOLDOWN', retryAfter: Math.max(1, Math.ceil((EMAIL_CODE_COOLDOWN_MS - (nu - laatst)) / 1000)) };
    }

    // 2. Власник із перевіреного довіреного пристрою -> окремий недоторканний резерв (не перетинається з чужими IP).
    if (o.isEigenaar && o.vertrouwdApparaat) {
      const res = this.snoei(this.eigenaarReserveUur.get(userId) ?? [], nu, 3_600_000);
      if (res.length >= EMAIL_CODE_EIGENAAR_RESERVE_PER_UUR) {
        const oudste = res[0] ?? nu;
        return { ok: false, reden: 'EIGENAAR_RESERVE_LIMIET', retryAfter: Math.max(1, Math.ceil((3_600_000 - (nu - oudste)) / 1000)) };
      }
      res.push(nu);
      this.eigenaarReserveUur.set(userId, res);
      this.accountLaatste.set(userId, nu);
      return { ok: true, emmer: 'eigenaar_reserve' };
    }

    // 3. Недовірені пристрої (зокрема запити на адресу власника без __Secure-tsv_apparaat): per-IP + стелі 10/год та 25/добу.
    const ipLijst = this.snoei(this.ipMinuut.get(ipSleutel) ?? [], nu, 60_000);
    if (ipLijst.length >= EMAIL_CODE_PER_IP_MAX_PER_MIN) {
      const oudste = ipLijst[0] ?? nu;
      return { ok: false, reden: 'IP_LIMIET', retryAfter: Math.max(1, Math.ceil((60_000 - (nu - oudste)) / 1000)) };
    }

    const uurLijst = this.snoei(this.accountUur.get(userId) ?? [], nu, 3_600_000);
    if (uurLijst.length >= EMAIL_CODE_MAX_PER_UUR_ONVERTROUWD) {
      const oudste = uurLijst[0] ?? nu;
      return { ok: false, reden: 'ACCOUNT_UUR_PLAFOND', retryAfter: Math.max(1, Math.ceil((3_600_000 - (nu - oudste)) / 1000)) };
    }

    const dagLijst = this.snoei(this.accountDag.get(userId) ?? [], nu, 86_400_000);
    if (dagLijst.length >= EMAIL_CODE_MAX_PER_DAG_ONVERTROUWD) {
      const oudste = dagLijst[0] ?? nu;
      return { ok: false, reden: 'ACCOUNT_DAG_PLAFOND', retryAfter: Math.max(1, Math.ceil((86_400_000 - (nu - oudste)) / 1000)) };
    }

    ipLijst.push(nu);
    uurLijst.push(nu);
    dagLijst.push(nu);
    this.ipMinuut.set(ipSleutel, ipLijst);
    this.accountUur.set(userId, uurLijst);
    this.accountDag.set(userId, dagLijst);
    this.accountLaatste.set(userId, nu);
    return { ok: true, emmer: 'standaard' };
  }

  public wis(): void {
    this.accountLaatste.clear();
    this.accountUur.clear();
    this.accountDag.clear();
    this.ipMinuut.clear();
    this.eigenaarReserveUur.clear();
  }
}

export const standaardEmailLimieten = new EmailCodeLimietBeheer();

// ------------------------------------------------------------------------------------------------ експоненціальне блокування
export type BlokkadeEscalatie = {
  niveau: number;
  duurMinuten: number;
  handmatigVereist: boolean;
  geblokkeerdTot: Date;
};

/** Обчислює наступний крок експоненціального блокування (30 хв -> 1..16 год -> стеля 24 год). */
export function berekenBlokkadeEscalatie(huidigNiveau: number, nu = Date.now()): BlokkadeEscalatie {
  const stap = Math.max(1, Math.min(EMAIL_CODE_BLOKKADE_STAPPEN_MIN.length, Math.floor(huidigNiveau) + 1));
  const duurMinuten = EMAIL_CODE_BLOKKADE_STAPPEN_MIN[stap - 1];
  const handmatigVereist = stap >= EMAIL_CODE_BLOKKADE_STAPPEN_MIN.length;
  return {
    niveau: stap,
    duurMinuten,
    handmatigVereist,
    geblokkeerdTot: new Date(nu + duurMinuten * 60_000),
  };
}

/** Хешування IP із обов'язковою /64-нормалізацією IPv6 (limietSleutel) для app.email_code_blokkades. */
export function berekenEmailIpHash(ip: string): string {
  const genorm = limietSleutel(ip) || 'onbekend';
  const sleutels = actieveEmailSleutels();
  if (!sleutels) throw new Error('EMAIL_SLEUTELS_ONTBREKEN');
  return createHmac('sha256', sleutels.hmac).update(`email-ip:v1:${genorm}`, 'utf8').digest('hex');
}

export function berekenDoelEmailHash(email: string): string {
  const schoon = String(email || '').trim().toLowerCase();
  const sleutels = actieveEmailSleutels();
  if (!sleutels) throw new Error('EMAIL_SLEUTELS_ONTBREKEN');
  return createHmac('sha256', sleutels.hmac).update(`email-doel:v1:${schoon}`, 'utf8').digest('hex');
}

/** Перевіряє, чи запит надійшов із уже відомого підтвердженого пристрою (__Secure-tsv_apparaat -> app.bekende_apparaten.sleutel). */
export async function isVertrouwdApparaatVoorGebruiker(
  event: Record<string, unknown> | null | undefined,
  userId: string,
): Promise<boolean> {
  if (!userId || !event) return false;
  const hash = apparaatCookieHash(event);
  if (!hash) return false;
  const sleutel = apparaatCookieSleutel(userId, hash);
  try {
    const r = await getPool('systeem').query(
      `SELECT 1 FROM app.bekende_apparaten
        WHERE user_id = $1
          AND sleutel = $2
          AND bevestigd_op IS NOT NULL
          AND laatst_gezien > now() - (
            COALESCE((SELECT inactief_dagen FROM app.email_kanaal_bestuur WHERE id = 'globaal' LIMIT 1), 90) || ' days'
          )::interval
        LIMIT 1`,
      [userId, sleutel],
    );
    return (r.rowCount || 0) > 0;
  } catch {
    return false;
  }
}

// ------------------------------------------------------------------------------------------------ підписані одноразові URL-токени (§3.2)
export type EmailActieTokenPaar = {
  tokenJa: string;
  tokenNee: string;
  tokenJaHash: string;
  tokenNeeHash: string;
  urlJa: string;
  urlNee: string;
  keyVersion: 1 | 2;
};

export function maakEmailActieTokenPaar(o: {
  codeId: string;
  verlooptOp: Date;
  keyVersion?: 1 | 2;
}): EmailActieTokenPaar {
  const tokenJa = genereerEmailUrlToken();
  const tokenNee = genereerEmailUrlToken();
  const verlooptOpIso = o.verlooptOp.toISOString();
  const ja = berekenEmailUrlTokenHash({
    doel: 'email_actie_ja',
    id: o.codeId,
    verlooptOpIso,
    token: tokenJa,
    keyVersion: o.keyVersion,
  });
  const nee = berekenEmailUrlTokenHash({
    doel: 'email_actie_nee',
    id: o.codeId,
    verlooptOpIso,
    token: tokenNee,
    keyVersion: ja.keyVersion,
  });
  const basis = canoniekeEmailActieBasis();
  return {
    tokenJa,
    tokenNee,
    tokenJaHash: ja.tokenHash,
    tokenNeeHash: nee.tokenHash,
    urlJa: `${basis}/email-actie?id=${encodeURIComponent(o.codeId)}&doel=ja&t=${tokenJa}`,
    urlNee: `${basis}/email-actie?id=${encodeURIComponent(o.codeId)}&doel=nee&t=${tokenNee}`,
    keyVersion: ja.keyVersion,
  };
}

// ------------------------------------------------------------------------------------------------ основні операції з кодами й токенами
export type EmailDienstDeps = {
  audit?: (g: AuditGebeurtenis) => Promise<unknown>;
  limieten?: EmailCodeLimietBeheer;
  meldEigenaar?: (o: { titel: string; bericht: string; link?: string }) => Promise<unknown>;
};

async function standaardMeldEigenaarDienst(o: { titel: string; bericht: string; link?: string }): Promise<void> {
  const ownerId = await eigenaarUserId().catch(() => null);
  if (!ownerId) return;
  const link = o.link || `https://${SERVICE_HOSTS.admin}/sso`;
  await meld(ownerId, 'security', o.titel, o.bericht, link).catch(() => undefined);
}

export async function vraagEmailCodeAan(
  o: {
    userId: string;
    email: string;
    transactieId: string;
    context: EmailCodeContext;
    aanmeldBindingHash: string;
    ip: string;
    isEigenaar: boolean;
    vertrouwdApparaat: boolean;
    idempotencySleutel?: string | null;
    taal?: 'uk' | 'nl';
    landTekst?: string;
    actieTekst?: string;
    locatieTekst?: string;
    apparaatTekst?: string;
    vlagAan: boolean;
  },
  deps: EmailDienstDeps = {},
): Promise<
  | { ok: true; codeId: string; verlooptOp: string; idempotent: boolean; codeVoorGeheugen?: string; urlJa?: string; urlNee?: string }
  | { ok: false; fout: string; http: number; retryAfter?: number; geblokkeerdTot?: string; handmatigVereist?: boolean }
> {
  if (!o.vlagAan) return { ok: false, fout: 'EMAIL_CODE_VLAG_UIT', http: 403 };
  if (!emailSleutelsGereed()) return { ok: false, fout: 'EMAIL_SLEUTELS_ONTBREKEN', http: 503 };
  if (await isEmailKanaalBevroren()) return { ok: false, fout: 'EMAIL_KANAAL_BEVROREN', http: 503 };

  const contextBeleid = leesEmailContextBeleid(o.context);
  if (!contextBeleid.heeftBrief) {
    return { ok: false, fout: 'CONTEXT_VEREIST_GEEN_CODE', http: 400 };
  }

  const vereistBevestigd = o.context !== 'registratie' && o.context !== 'email_wijzigen';
  if (vereistBevestigd) {
    const bevestigd = await isEmailAdresBevestigdVoorAanmelden(o.userId, o.email);
    if (!bevestigd) return { ok: false, fout: 'EMAIL_ADRES_NIET_BEVESTIGD', http: 403 };
  }

  const pool = getPool('systeem');
  if (o.context === 'registratie') {
    const doelHashCheck = berekenDoelEmailHash(o.email);
    const regBlk = await pool
      .query('SELECT 1 FROM app.email_registratie_blokkades WHERE doel_email_hash = $1 AND geblokkeerd_tot > now() LIMIT 1', [doelHashCheck])
      .catch(() => ({ rowCount: 0 }));
    if ((regBlk.rowCount || 0) > 0) {
      return { ok: false, fout: 'EMAIL_REGISTRATIE_AFGEWEZEN_30D', http: 403 };
    }
  }
  const auditFn = deps.audit ?? auditToevoegen;
  const limieten = deps.limieten ?? standaardEmailLimieten;
  const ipHash = berekenEmailIpHash(o.ip);
  const maskedEmail = maskeerEmailAdres(o.email);

  // 1. Ідемпотентність протягом 60 секунд за Idempotency-Key.
  const idem = String(o.idempotencySleutel || '').trim().slice(0, 80);
  if (idem) {
    const bestaand = await pool.query<{ id: string; verloopt_op: Date }>(
      `SELECT id, verloopt_op
         FROM app.email_aanmeld_codes
        WHERE user_id = $1
          AND idempotency_sleutel = $2
          AND aangemaakt_op > now() - interval '60 seconds'
          AND gebruikt_op IS NULL
          AND ingetrokken_op IS NULL
          AND verloopt_op > now()
        LIMIT 1`,
      [o.userId, idem],
    );
    if (bestaand.rows[0]) {
      return {
        ok: true,
        codeId: bestaand.rows[0].id,
        verlooptOp: new Date(bestaand.rows[0].verloopt_op).toISOString(),
        idempotent: true,
      };
    }
  }

  // 2. Перевірка активного блокування (userId, ip_hash) для недовірених пристроїв.
  if (!o.vertrouwdApparaat) {
    const blk = await pool.query<{ geblokkeerd_tot: Date; handmatig_vereist: boolean }>(
      `SELECT geblokkeerd_tot, handmatig_vereist
         FROM app.email_code_blokkades
        WHERE user_id = $1 AND ip_hash = $2 AND vrijgegeven_op IS NULL
          AND (handmatig_vereist = true OR geblokkeerd_tot > now())
        LIMIT 1`,
      [o.userId, ipHash],
    );
    if (blk.rows[0]) {
      return {
        ok: false,
        fout: 'EMAIL_CODE_GEBLOKKEERD',
        http: 429,
        geblokkeerdTot: new Date(blk.rows[0].geblokkeerd_tot).toISOString(),
        handmatigVereist: blk.rows[0].handmatig_vereist === true,
      };
    }
  }

  // 3. Ліміти без глобальної квоти (недоторканний резерв власника з довіреного пристрою).
  const lim = limieten.controleerEnRegistreer({
    userId: o.userId,
    ip: o.ip,
    isEigenaar: o.isEigenaar,
    vertrouwdApparaat: o.vertrouwdApparaat,
  });
  if (!lim.ok) {
    return { ok: false, fout: lim.reden, http: 429, retryAfter: lim.retryAfter };
  }

  // 4. Автоматичне скасування всіх попередніх активних кодів користувача + затирання code_enc.
  await pool.query(
    `UPDATE app.email_aanmeld_codes
        SET ingetrokken_op = now(), code_enc = NULL, reden = 'vervangen'
      WHERE user_id = $1 AND gebruikt_op IS NULL AND ingetrokken_op IS NULL`,
    [o.userId],
  );

  // 5. Генерація коду, HMAC-хешу, короткочасного конверта AES-256-GCM та пари URL-токенів за правилами сцени (ADR-001 §10.1).
  const code = genereerEmailCode6();
  const { codeHash, keyVersion } = berekenEmailCodeHash({ userId: o.userId, transactieId: o.transactieId, code });
  const ttlMs = Math.max(60_000, contextBeleid.ttlMinuten * 60_000);
  const maxPogingen = Math.max(1, contextBeleid.maxPogingen || EMAIL_CODE_MAX_POGINGEN);
  const verlooptOp = new Date(Date.now() + ttlMs);
  const doelEmailHash = berekenDoelEmailHash(o.email);

  const ins = await pool.query<{ id: string }>(
    `INSERT INTO app.email_aanmeld_codes
       (user_id, transactie_id, context, doel_email_hash, code_hash, code_enc, key_version,
        aanmeld_binding_hash, ip_hash, idempotency_sleutel, max_pogingen, verloopt_op)
     VALUES ($1, $2, $3, $4, $5, NULL, $6, $7, $8, $9, $10, $11)
     RETURNING id`,
    [
      o.userId,
      o.transactieId,
      o.context,
      doelEmailHash,
      codeHash,
      keyVersion,
      o.aanmeldBindingHash,
      ipHash,
      idem || null,
      maxPogingen,
      verlooptOp.toISOString(),
    ],
  );
  const codeId = ins.rows[0].id;
  const paar = maakEmailActieTokenPaar({ codeId, verlooptOp, keyVersion });
  const { codeEnc } = versleutelEmailCodePakket({
    userId: o.userId,
    transactieId: o.transactieId,
    code,
    tokenJa: paar.tokenJa,
    tokenNee: paar.tokenNee,
    keyVersion,
  });

  await pool.query(
    `UPDATE app.email_aanmeld_codes
        SET code_enc = $2, token_ja_hash = $3, token_nee_hash = $4
      WHERE id = $1`,
    [codeId, codeEnc, paar.tokenJaHash, paar.tokenNeeHash],
  );

  // 6. Постановка в пріоритетну чергу app.email_wachtrij без відкритого коду.
  await planEmailInWachtrij({
    userId: o.userId,
    codeId,
    context: o.context,
    prioriteit: 'kritiek',
    ontvangerEmail: o.email,
    eigenaarAdresBevestigd: o.isEigenaar && vereistBevestigd,
    verlooptOp,
    metadata: {
      taal: o.taal || 'uk',
      context: o.context,
      ttlMinuten: contextBeleid.ttlMinuten,
      ...(o.landTekst ? { land: o.landTekst } : {}),
      ...(o.actieTekst ? { actie: o.actieTekst } : {}),
      ...(o.locatieTekst ? { locatie: o.locatieTekst } : {}),
      ...(o.apparaatTekst ? { apparaat: o.apparaatTekst } : {}),
    },
  });

  // 7. Fail-closed аудит із білим списком полів details.
  await auditFn({
    ownerId: o.userId,
    actorId: o.userId,
    action: 'aanmelden.email-code.aangevraagd',
    type: 'security',
    result: 'ok',
    service: 'identity',
    details: filterEmailAuditDetails({
      context: o.context,
      codeId,
      provider: 'wachtrij',
      result: lim.emmer,
      attemptNr: 0,
      maskedEmail,
    }),
  });

  return {
    ok: true,
    codeId,
    verlooptOp: verlooptOp.toISOString(),
    idempotent: false,
    codeVoorGeheugen: code,
    urlJa: paar.urlJa,
    urlNee: paar.urlNee,
  };
}

export async function verifieerEmailCode(
  o: {
    codeId: string;
    code: string;
    aanmeldBindingHash: string;
    ip: string;
    vertrouwdApparaat: boolean;
    verwachteContext?: EmailCodeContext;
  },
  deps: EmailDienstDeps = {},
): Promise<
  | { ok: true; codeId: string; userId: string; transactieId: string; context: string }
  | { ok: false; fout: string; http: number; pogingNummer?: number; maxPogingen?: number; geblokkeerdTot?: string; handmatigVereist?: boolean }
> {
  if (!emailSleutelsGereed()) return { ok: false, fout: 'EMAIL_SLEUTELS_ONTBREKEN', http: 503 };
  if (await isEmailKanaalBevroren()) return { ok: false, fout: 'EMAIL_KANAAL_BEVROREN', http: 503 };
  const pool = getPool('systeem');
  const auditFn = deps.audit ?? auditToevoegen;
  const meldFn = deps.meldEigenaar ?? standaardMeldEigenaarDienst;

  const r = await pool.query<{
    id: string;
    user_id: string;
    transactie_id: string;
    context: string;
    code_hash: string;
    key_version: number;
    aanmeld_binding_hash: string;
    fout_pogingen: number;
    max_pogingen: number;
    verloopt_op: Date;
    gebruikt_op: Date | null;
    ingetrokken_op: Date | null;
  }>(
    `SELECT id, user_id, transactie_id, context, code_hash, key_version, aanmeld_binding_hash,
            fout_pogingen, max_pogingen, verloopt_op, gebruikt_op, ingetrokken_op
       FROM app.email_aanmeld_codes
      WHERE id = $1
      LIMIT 1`,
    [o.codeId],
  );
  const rij = r.rows[0];
  if (!rij || rij.gebruikt_op || rij.ingetrokken_op || new Date(rij.verloopt_op).getTime() <= Date.now()) {
    return { ok: false, fout: 'EMAIL_CODE_VERLOPEN_OF_GEBRUIKT', http: 401 };
  }

  // 0. Сувора ізоляція контекстних сцен (ADR-001 §10.0): код однієї сцени заборонено погашати в іншій.
  if (o.verwachteContext && rij.context !== o.verwachteContext) {
    return { ok: false, fout: 'EMAIL_CONTEXT_KOMT_NIET_OVEREEN', http: 403 };
  }

  // 1. Прив'язка до браузера через binding-cookie (gelijkeHash).
  if (rij.aanmeld_binding_hash && !verifieerAanmeldBindingHash(o.aanmeldBindingHash, rij.aanmeld_binding_hash)) {
    return { ok: false, fout: 'ANDERE_BROWSER', http: 403 };
  }

  const ipHash = berekenEmailIpHash(o.ip);

  // 2. Перевірка блокування для недовірених пристроїв.
  if (!o.vertrouwdApparaat) {
    const blk = await pool.query<{ geblokkeerd_tot: Date; handmatig_vereist: boolean }>(
      `SELECT geblokkeerd_tot, handmatig_vereist
         FROM app.email_code_blokkades
        WHERE user_id = $1 AND ip_hash = $2 AND vrijgegeven_op IS NULL
          AND (handmatig_vereist = true OR geblokkeerd_tot > now())
        LIMIT 1`,
      [rij.user_id, ipHash],
    );
    if (blk.rows[0]) {
      return {
        ok: false,
        fout: 'EMAIL_CODE_GEBLOKKEERD',
        http: 429,
        geblokkeerdTot: new Date(blk.rows[0].geblokkeerd_tot).toISOString(),
        handmatigVereist: blk.rows[0].handmatig_vereist === true,
      };
    }
  }

  // 3. Перевірка code_hash у постійний час за збереженим key_version.
  const geldig = verifieerEmailCodeHash({
    userId: rij.user_id,
    transactieId: rij.transactie_id,
    code: o.code,
    verwachtHash: rij.code_hash,
    keyVersion: rij.key_version,
  });

  if (!geldig) {
    const inc = await pool.query<{ fout_pogingen: number; max_pogingen: number }>(
      `UPDATE app.email_aanmeld_codes
          SET fout_pogingen = fout_pogingen + 1,
              ingetrokken_op = CASE WHEN fout_pogingen + 1 >= max_pogingen THEN now() ELSE ingetrokken_op END,
              code_enc = CASE WHEN fout_pogingen + 1 >= max_pogingen THEN NULL ELSE code_enc END,
              reden = CASE WHEN fout_pogingen + 1 >= max_pogingen THEN 'te_veel_pogingen' ELSE reden END
        WHERE id = $1 AND gebruikt_op IS NULL AND ingetrokken_op IS NULL
       RETURNING fout_pogingen, max_pogingen`,
      [rij.id],
    );
    const pogingNummer = inc.rows[0]?.fout_pogingen ?? rij.fout_pogingen + 1;
    const maxPogingen = inc.rows[0]?.max_pogingen ?? rij.max_pogingen;

    if (pogingNummer >= maxPogingen && !o.vertrouwdApparaat) {
      const huidig = await pool.query<{ escalatie_niveau: number; fout_reeksen: number }>(
        `SELECT escalatie_niveau, fout_reeksen
           FROM app.email_code_blokkades
          WHERE user_id = $1 AND ip_hash = $2 AND vrijgegeven_op IS NULL
          LIMIT 1`,
        [rij.user_id, ipHash],
      );
      const vorigNiveau = huidig.rows[0]?.escalatie_niveau ?? 0;
      const esc = berekenBlokkadeEscalatie(vorigNiveau);
      await pool.query(
        `INSERT INTO app.email_code_blokkades
           (user_id, ip_hash, escalatie_niveau, fout_reeksen, handmatig_vereist, geblokkeerd_tot, laatste_fout_op, vrijgegeven_op, vrijgegeven_door)
         VALUES ($1, $2, $3, 1, $4, $5, now(), NULL, NULL)
         ON CONFLICT (user_id, ip_hash) DO UPDATE SET
           escalatie_niveau = EXCLUDED.escalatie_niveau,
           fout_reeksen = app.email_code_blokkades.fout_reeksen + 1,
           handmatig_vereist = EXCLUDED.handmatig_vereist,
           geblokkeerd_tot = EXCLUDED.geblokkeerd_tot,
           laatste_fout_op = now(),
           vrijgegeven_op = NULL,
           vrijgegeven_door = NULL`,
        [rij.user_id, ipHash, esc.niveau, esc.handmatigVereist, esc.geblokkeerdTot.toISOString()],
      );

      await auditFn({
        ownerId: rij.user_id,
        actorId: rij.user_id,
        action: esc.handmatigVereist ? 'aanmelden.email-code.blokkade-plafond' : 'aanmelden.email-code.blokkade',
        type: 'security',
        result: 'denied',
        service: 'identity',
        details: filterEmailAuditDetails({
          context: rij.context,
          codeId: rij.id,
          provider: 'email_code',
          result: `niveau_${esc.niveau}_${esc.duurMinuten}m`,
          attemptNr: pogingNummer,
        }),
      });

      if (esc.handmatigVereist) {
        await meldFn({
          titel: 'Досягнуто стелю блокування email-коду (24 год)',
          bericht: 'Для невідомого пристрою досягнуто 24-годинну стелю блокування входу за кодом пошти. Потрібне ручне розблокування власником; ваші довірені пристрої та passkey працюють без обмежень.',
          link: `https://${SERVICE_HOSTS.admin}/sso`,
        }).catch(() => undefined);
      }

      return {
        ok: false,
        fout: 'EMAIL_CODE_TE_VEEL_POGINGEN',
        http: 429,
        pogingNummer,
        maxPogingen,
        geblokkeerdTot: esc.geblokkeerdTot.toISOString(),
        handmatigVereist: esc.handmatigVereist,
      };
    }

    await auditFn({
      ownerId: rij.user_id,
      actorId: rij.user_id,
      action: 'aanmelden.email-code.geweigerd',
      type: 'security',
      result: 'denied',
      service: 'identity',
      details: filterEmailAuditDetails({
        context: rij.context,
        codeId: rij.id,
        provider: 'email_code',
        result: 'invalid_code',
        attemptNr: pogingNummer,
      }),
    });

    return { ok: false, fout: 'EMAIL_CODE_ONGELDIG', http: 401, pogingNummer, maxPogingen };
  }

  // 4. Атомарне одноразове погашення коду + затирання code_enc = NULL (ADR-001 §2.1).
  const verbruikt = await pool.query<{ id: string; user_id: string; transactie_id: string; context: string }>(
    `UPDATE app.email_aanmeld_codes
        SET gebruikt_op = now(), code_enc = NULL
      WHERE id = $1
        AND gebruikt_op IS NULL
        AND ingetrokken_op IS NULL
        AND verloopt_op > now()
        AND fout_pogingen < max_pogingen
     RETURNING id, user_id, transactie_id, context`,
    [rij.id],
  );
  if (!verbruikt.rows[0]) {
    return { ok: false, fout: 'EMAIL_CODE_VERLOPEN_OF_GEBRUIKT', http: 401 };
  }

  // 5. Скидання лічильника ескалації після успішного входу (ADR-001 §2.2 п.4).
  await pool.query(
    'DELETE FROM app.email_code_blokkades WHERE user_id = $1 AND ip_hash = $2',
    [rij.user_id, ipHash],
  );

  await auditFn({
    ownerId: rij.user_id,
    actorId: rij.user_id,
    action: 'aanmelden.email-code.geverifieerd',
    type: 'security',
    result: 'ok',
    service: 'identity',
    details: filterEmailAuditDetails({
      context: rij.context,
      codeId: rij.id,
      provider: 'email_code',
      result: 'verified',
      attemptNr: rij.fout_pogingen + 1,
    }),
  });

  return {
    ok: true,
    codeId: verbruikt.rows[0].id,
    userId: verbruikt.rows[0].user_id,
    transactieId: verbruikt.rows[0].transactie_id,
    context: verbruikt.rows[0].context,
  };
}

/** Ручне розблокування пари (userId, ip_hash) власником (ADR-001 §2.2 п.5). */
export async function ontgrendelEmailCodeBlokkade(
  o: { userId: string; ipHash: string; actorId: string },
  deps: EmailDienstDeps = {},
): Promise<{ ok: boolean; vrijgegeven: boolean }> {
  const auditFn = deps.audit ?? auditToevoegen;
  const r = await getPool('systeem').query(
    `UPDATE app.email_code_blokkades
        SET vrijgegeven_op = now(),
            vrijgegeven_door = $3,
            handmatig_vereist = false,
            geblokkeerd_tot = now(),
            escalatie_niveau = 1
      WHERE user_id = $1 AND ip_hash = $2 AND vrijgegeven_op IS NULL
     RETURNING user_id`,
    [o.userId, o.ipHash, o.actorId],
  );
  const vrijgegeven = (r.rowCount || 0) > 0;
  await auditFn({
    ownerId: o.userId,
    actorId: o.actorId,
    action: 'aanmelden.email-code.blokkade-ontgrendeld',
    type: 'security',
    result: vrijgegeven ? 'ok' : 'noop',
    service: 'identity',
    details: filterEmailAuditDetails({
      context: 'blokkade_ontgrendelen',
      provider: 'email_code',
      result: vrijgegeven ? 'unlocked' : 'not_found',
    }),
  });
  return { ok: true, vrijgegeven };
}

/**
 * Атомарне одноразове погашення підписаного URL-токена («Це я» / «Це не я», ADR-001 §3.2):
 * зберігається лише token_hash (HMAC-SHA-256), погашення виконується одним UPDATE ... RETURNING
 * із взаємним анулюванням обох токенів пари в одній транзакції.
 */
export async function verbruikEmailActieToken(
  o: { codeId: string; doel: EmailActieDoel; token: string },
  deps: EmailDienstDeps = {},
): Promise<
  | { ok: true; codeId: string; userId: string; transactieId: string; context: string; doel: EmailActieDoel }
  | { ok: false; fout: string }
> {
  if (!/^[A-Za-z0-9_-]{43}$/.test(String(o.token || ''))) {
    return { ok: false, fout: 'TOKEN_ONGELDIG' };
  }
  const pool = getPool('systeem');
  const auditFn = deps.audit ?? auditToevoegen;
  const meta = await pool.query<{ id: string; user_id: string; context: string; doel_email_hash: string; ip_hash: string; verloopt_op: Date; key_version: number }>(
    `SELECT id, user_id, context, doel_email_hash, ip_hash, verloopt_op, key_version
       FROM app.email_aanmeld_codes
      WHERE id = $1
      LIMIT 1`,
    [o.codeId],
  );
  const m = meta.rows[0];
  if (!m) return { ok: false, fout: 'TOKEN_ONGELDIG' };

  if (o.doel === 'email_actie_nee') {
    const dagNee = await pool
      .query<{ n: number }>(
        `SELECT count(*)::int AS n
           FROM app.email_aanmeld_codes
          WHERE user_id = $1
            AND reden = 'email_actie_nee'
            AND gebruikt_op > now() - interval '24 hours'`,
        [m.user_id],
      )
      .catch(() => ({ rows: [{ n: 0 }] }));
    if (Number(dagNee.rows[0]?.n || 0) >= 3) {
      return { ok: false, fout: 'NIET_IK_DAGLIMIET_BEREIKT' };
    }
  }

  let tokenHash = '';
  try {
    const v: 1 | 2 = m.key_version === 2 ? 2 : 1;
    tokenHash = berekenEmailUrlTokenHash({
      doel: o.doel,
      id: m.id,
      verlooptOpIso: new Date(m.verloopt_op).toISOString(),
      token: o.token,
      keyVersion: v,
    }).tokenHash;
  } catch {
    return { ok: false, fout: 'TOKEN_ONGELDIG' };
  }

  const kolom = o.doel === 'email_actie_ja' ? 'token_ja_hash' : 'token_nee_hash';
  const r = await pool.query<{ id: string; user_id: string; transactie_id: string; context: string }>(
    `UPDATE app.email_aanmeld_codes
        SET gebruikt_op = now(),
            code_enc = NULL,
            token_ja_hash = NULL,
            token_nee_hash = NULL,
            reden = $3
      WHERE id = $1
        AND ${kolom} = $2
        AND gebruikt_op IS NULL
        AND ingetrokken_op IS NULL
        AND verloopt_op > now()
     RETURNING id, user_id, transactie_id, context`,
    [m.id, tokenHash, o.doel],
  );

  if (!r.rows[0]) {
    await auditFn({
      ownerId: m.user_id,
      actorId: null,
      action: 'aanmelden.email-code.token-geweigerd',
      type: 'security',
      result: 'denied',
      service: 'identity',
      details: filterEmailAuditDetails({
        context: m.context,
        codeId: m.id,
        provider: 'email_actie',
        result: 'invalid_or_used',
      }),
    }).catch(() => undefined);
    return { ok: false, fout: 'TOKEN_ONGELDIG' };
  }

  await auditFn({
    ownerId: r.rows[0].user_id,
    actorId: r.rows[0].user_id,
    action: 'aanmelden.email-code.token-verbruikt',
    type: 'security',
    result: 'ok',
    service: 'identity',
    details: filterEmailAuditDetails({
      context: r.rows[0].context,
      codeId: r.rows[0].id,
      provider: 'email_actie',
      result: o.doel,
    }),
  });

  // Додаткові захисні дії для «Це не я» за правилами контекстної сцени (ADR-001 §10.2–10.9).
  if (o.doel === 'email_actie_nee') {
    if (r.rows[0].context === 'registratie' && m.doel_email_hash) {
      await pool
        .query(
          `INSERT INTO app.email_registratie_blokkades (doel_email_hash, geblokkeerd_tot)
           VALUES ($1, now() + interval '30 days')
           ON CONFLICT (doel_email_hash) DO UPDATE SET geblokkeerd_tot = EXCLUDED.geblokkeerd_tot`,
          [m.doel_email_hash],
        )
        .catch(() => undefined);
    } else if (m.ip_hash && m.ip_hash.length >= 16) {
      await pool
        .query(
          `INSERT INTO app.email_code_blokkades
             (user_id, ip_hash, escalatie_niveau, fout_reeksen, handmatig_vereist, geblokkeerd_tot, laatste_fout_op)
           VALUES ($1, $2, 7, 1, false, now() + interval '24 hours', now())
           ON CONFLICT (user_id, ip_hash) DO UPDATE SET
             geblokkeerd_tot = GREATEST(app.email_code_blokkades.geblokkeerd_tot, now() + interval '24 hours'),
             laatste_fout_op = now(),
             vrijgegeven_op = NULL`,
          [r.rows[0].user_id, m.ip_hash],
        )
        .catch(() => undefined);
    }
    const meldFn = deps.meldEigenaar ?? standaardMeldEigenaarDienst;
    await meldFn({
      titel: 'Натиснуто «Це не я» в листі безпеки',
      bericht: `Одноразовий код підтвердження (сцена: ${r.rows[0].context}) негайно скасовано, а підозрілу адресу мережі заблоковано на 24 години.`,
      link: `https://${SERVICE_HOSTS.identity}/sessions`,
    }).catch(() => undefined);
  }

  return {
    ok: true,
    codeId: r.rows[0].id,
    userId: r.rows[0].user_id,
    transactieId: r.rows[0].transactie_id,
    context: r.rows[0].context,
    doel: o.doel,
  };
}
