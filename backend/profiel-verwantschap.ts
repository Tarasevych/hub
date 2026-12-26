// AANMELD-001 · Розумна екосистема профілів: виявлення споріднених облікових записів за патернами,
// криптографічне підтвердження володіння, безвтратне об’єднання з 1-разовим вибором вигляду,
// відновлення видаленого профілю, негайне очищення зайвих дублів та 8-рівневе автовидалення за неактивністю.
import { createHmac, randomBytes } from 'node:crypto';
import { gelijkeTijdVeilig } from './tijd-gelijk';
import { db, error, json } from '../server/platform';
import { auditToevoegen } from '../server/platform/audit';
import { alsSysteem } from '../server/platform/context';
import { getPool } from '../server/platform/pg';
import type { RouterMiddleware } from '../server/platform/router';
import { isOwnerEmail } from '../server/platform';
import { magEigenToegang } from '../shared/eigen-toegang';
import {
  berekenVerwantschapScore,
  INACTIVITEIT_OPTIES,
  isGeldigInactiviteitBeleid,
  isProfielInactiefVerlopen,
  type InactiviteitBeleidId,
  type ProfielSignaalSoort,
  type SamenvoegWeergaveKeuze,
  type SignaalMatch,
} from '../shared/profiel-slim-model';
import { accountMeteenWissen } from './account-wissen';
import { maskLabel } from './aanmeld-koppel';

type SessionOk = { user: { id: string; email?: string; role?: string; status?: string }; service: string };
type SessionFail = { errorCode: string };
type RequireSession = (event: Record<string, unknown>, body: unknown) => Promise<SessionOk | SessionFail>;
type Ctx = { event: Record<string, unknown>; body: unknown };
type Resp = ReturnType<typeof json>;

export type ProfielVerwantschapDeps = {
  stepUp?: (ctx: unknown, auth: unknown) => Promise<Resp | null>;
  herstelAccount?: (userId: string, mode: 'restore' | 'fresh') => Promise<{ id: string; status: string } | null>;
  verifieerWachtwoord?: (userId: string, wachtwoord: string) => Promise<boolean>;
  browserAccountIds?: (event: Record<string, unknown>) => Promise<string[]>;
};

const PROFIEL_BEWIJS_TABEL = 'profiel_verwantschap_bewijs_v1';
const KOPPELINGEN = 'aanmeld_koppelingen_v1';
const OWNER_UI_PREFS = 'owner_ui_preferences_v1';
const BEWIJS_TTL_MS = 10 * 60 * 1000;
const LAATST_ACTIEF_CACHE = new Map<string, number>();

const str = (v: unknown, max = 240): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');

function signaalSleutel(): string {
  const s = String(process.env.SESSION_SECRET || process.env.OWNER_VAULT_ENCRYPTION_KEY_V1 || '').trim();
  return s || 'mijn-ruimte-dev-signaal-sleutel';
}

export function hashProfielSignaal(soort: ProfielSignaalSoort, waarde: string): string {
  const norm = waarde.trim().toLowerCase();
  return createHmac('sha256', signaalSleutel()).update(`${soort}:${norm}`).digest('hex');
}

export function ipNaarPrefix(ip: string): string {
  const clean = String(ip || '').trim().split(',')[0].trim();
  if (!clean) return '';
  if (clean.includes('.')) {
    const d = clean.split('.');
    return d.length === 4 ? `${d[0]}.${d[1]}.${d[2]}.0/24` : '';
  }
  if (clean.includes(':')) {
    const d = clean.split(':').filter(Boolean);
    return d.length >= 3 ? `${d.slice(0, 3).join(':')}::/48` : '';
  }
  return '';
}

export type SignaalInvoer = {
  soort: ProfielSignaalSoort;
  waarde: string;
  labelMasker?: string;
  gewicht?: number;
};

const GEWICHT_MAP: Record<ProfielSignaalSoort, number> = {
  koppeling: 55,
  email: 45,
  telefoon: 45,
  apparaat: 30,
  handle: 25,
  naam: 20,
  geboortedatum: 20,
  dienst: 12,
  ip_prefix: 10,
};

/** Індексує HMAC-сигнали для поточного профілю без збереження відкритих значень між профілями. */
export async function indexeerProfielSignalen(userId: string, signalen: readonly SignaalInvoer[]): Promise<void> {
  if (!userId || !signalen.length) return;
  const sysPool = getPool('systeem');
  await sysPool.query(
    `INSERT INTO app.profiel_levenscyclus (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING`,
    [userId],
  ).catch(() => undefined);

  for (const s of signalen) {
    const ruw = String(s.waarde || '').trim();
    if (!ruw) continue;
    const hash = hashProfielSignaal(s.soort, ruw);
    const masker = String(s.labelMasker ?? maskLabel(ruw)).slice(0, 160);
    const gewicht = Math.max(1, Math.min(100, Math.round(s.gewicht ?? GEWICHT_MAP[s.soort] ?? 10)));
    await sysPool.query(
      `INSERT INTO app.profiel_signalen (user_id, soort, hash, label_masker, gewicht, laatst_gezien_op)
       VALUES ($1, $2, $3, $4, $5, now())
       ON CONFLICT (user_id, soort, hash) DO UPDATE
         SET label_masker = CASE WHEN EXCLUDED.label_masker <> '' THEN EXCLUDED.label_masker ELSE app.profiel_signalen.label_masker END,
             gewicht = GREATEST(app.profiel_signalen.gewicht, EXCLUDED.gewicht),
             laatst_gezien_op = now()`,
      [userId, s.soort, hash, masker, gewicht],
    ).catch(() => undefined);
  }
}

/** Легке оновлення мітки останньої активності (не частіше 1 разу на 15 хв у пам’яті). */
export async function raaktProfielActief(userId: string, nu = Date.now()): Promise<void> {
  if (!userId) return;
  const vorig = LAATST_ACTIEF_CACHE.get(userId) || 0;
  if (nu - vorig < 15 * 60 * 1000) return;
  LAATST_ACTIEF_CACHE.set(userId, nu);
  await getPool('systeem').query(
    `INSERT INTO app.profiel_levenscyclus (user_id, laatst_actief_op, bijgewerkt_op)
     VALUES ($1, to_timestamp($2 / 1000.0), now())
     ON CONFLICT (user_id) DO UPDATE
       SET laatst_actief_op = to_timestamp($2 / 1000.0), bijgewerkt_op = now()`,
    [userId, nu],
  ).catch(() => undefined);
}

export async function levenscyclusLezen(userId: string): Promise<{
  inactiviteitBeleid: InactiviteitBeleidId;
  laatstActiefOp: string;
  genegeerdeVerwanten: string[];
}> {
  const { rows } = await getPool('systeem').query(
    `SELECT inactiviteit_beleid, laatst_actief_op, genegeerde_verwanten
       FROM app.profiel_levenscyclus WHERE user_id = $1`,
    [userId],
  );
  const r = rows[0] as { inactiviteit_beleid?: string; laatst_actief_op?: Date | string; genegeerde_verwanten?: unknown } | undefined;
  const beleid = isGeldigInactiviteitBeleid(r?.inactiviteit_beleid) ? r!.inactiviteit_beleid! : 'nooit';
  const ts = r?.laatst_actief_op ? new Date(r.laatst_actief_op).toISOString() : new Date().toISOString();
  const genegeerd = Array.isArray(r?.genegeerde_verwanten) ? r!.genegeerde_verwanten.map(String) : [];
  return { inactiviteitBeleid: beleid, laatstActiefOp: ts, genegeerdeVerwanten: genegeerd };
}

export async function inactiviteitInstellen(userId: string, beleid: unknown): Promise<{ inactiviteitBeleid: InactiviteitBeleidId }> {
  if (!isGeldigInactiviteitBeleid(beleid)) throw new Error('INACTIVITEIT_BELEID_ONGELDIG');
  await getPool('systeem').query(
    `INSERT INTO app.profiel_levenscyclus (user_id, inactiviteit_beleid, bijgewerkt_op)
     VALUES ($1, $2, now())
     ON CONFLICT (user_id) DO UPDATE SET inactiviteit_beleid = EXCLUDED.inactiviteit_beleid, bijgewerkt_op = now()`,
    [userId, beleid],
  );
  await auditToevoegen({
    ownerId: userId,
    actorId: userId,
    action: 'owner.profiel.inactiviteit',
    type: 'identity',
    result: 'ok',
    details: { beleid },
  }).catch(() => undefined);
  return { inactiviteitBeleid: beleid };
}

export type VerwanteProfielSamenvatting = {
  userId: string;
  labelMasker: string;
  naamMasker: string;
  status: string;
  herstelbaar: boolean;
  isEigenaar: boolean;
  score: number;
  vertrouwen: 'hoog' | 'middel' | 'laag';
  signalenUk: string[];
  signalenNl: string[];
  aantalKoppelingen: number;
};

/** Знаходить споріднені профілі за захешованими патернами (ніколи не розкриває повні дані й не зливає тихо). */
export async function vindVerwanteProfielen(
  userId: string,
  opties: { toonGenegeerd?: boolean } = {},
): Promise<{ verwanten: VerwanteProfielSamenvatting[]; herstelbare: VerwanteProfielSamenvatting[] }> {
  const sysPool = getPool('systeem');
  const lc = await levenscyclusLezen(userId);
  const genegeerd = new Set(opties.toonGenegeerd ? [] : lc.genegeerdeVerwanten);

  // Збираємо власні сигнали + сигнали email з картки користувача.
  const { rows: mijnSignalen } = await sysPool.query(
    `SELECT soort, hash, label_masker, gewicht FROM app.profiel_signalen WHERE user_id = $1`,
    [userId],
  );
  const eigenHashes = new Map<string, { soort: ProfielSignaalSoort; hash: string }>();
  for (const r of mijnSignalen) {
    eigenHashes.set(`${r.soort}:${r.hash}`, { soort: r.soort as ProfielSignaalSoort, hash: String(r.hash) });
  }

  // Автоматично додаємо email користувача як базовий сигнал, якщо його ще не було проіндексовано.
  const [uRaw] = await alsSysteem(() => db.get<Record<string, unknown>>('users', [userId]));
  if (uRaw) {
    const init: SignaalInvoer[] = [];
    if (typeof uRaw.email === 'string' && uRaw.email.trim()) {
      init.push({ soort: 'email', waarde: uRaw.email, labelMasker: maskLabel(uRaw.email) });
    }
    if (typeof uRaw.name === 'string' && uRaw.name.trim()) {
      init.push({ soort: 'naam', waarde: uRaw.name, labelMasker: maskLabel(uRaw.name) });
    }
    if (init.length) {
      await indexeerProfielSignalen(userId, init);
      for (const s of init) {
        const h = hashProfielSignaal(s.soort, s.waarde);
        eigenHashes.set(`${s.soort}:${h}`, { soort: s.soort, hash: h });
      }
    }
  }

  if (!eigenHashes.size) return { verwanten: [], herstelbare: [] };

  const hashes = [...new Set([...eigenHashes.values()].map((x) => x.hash))];
  const { rows: hits } = await sysPool.query(
    `SELECT user_id, soort, hash, label_masker, gewicht
       FROM app.profiel_signalen
      WHERE hash = ANY($1::text[]) AND user_id <> $2`,
    [hashes, userId],
  );

  const perKandidaat = new Map<string, SignaalMatch[]>();
  for (const h of hits) {
    const key = `${h.soort}:${h.hash}`;
    if (!eigenHashes.has(key)) continue;
    const lijst = perKandidaat.get(String(h.user_id)) || [];
    lijst.push({
      soort: h.soort as ProfielSignaalSoort,
      labelMasker: String(h.label_masker || ''),
      gewicht: Number(h.gewicht || 10),
    });
    perKandidaat.set(String(h.user_id), lijst);
  }

  const verwanten: VerwanteProfielSamenvatting[] = [];
  const herstelbare: VerwanteProfielSamenvatting[] = [];

  for (const [kandidaatId, matches] of perKandidaat.entries()) {
    const [raw] = await alsSysteem(() => db.get<Record<string, unknown>>('users', [kandidaatId]));
    if (!raw || Number(raw.retiredAt || 0) > 0) continue;
    const beoordeling = berekenVerwantschapScore(matches);
    const status = String(raw.status || 'new');
    const recUntil = Number(raw.recoverableUntil || 0);
    const herstelbaar = status === 'deleted' && (!recUntil || recUntil > Date.now());
    const koppelingen = await alsSysteem(() => db.list<Record<string, unknown>>(KOPPELINGEN, { filter: { ownerUserId: kandidaatId }, limit: 20 }));

    const item: VerwanteProfielSamenvatting = {
      userId: kandidaatId,
      labelMasker: maskLabel(String(raw.email || kandidaatId)),
      naamMasker: maskLabel(String(raw.name || raw.email || kandidaatId)),
      status,
      herstelbaar,
      isEigenaar: raw.role === 'owner' || isOwnerEmail(String(raw.email || '')),
      score: beoordeling.score,
      vertrouwen: beoordeling.vertrouwen,
      signalenUk: beoordeling.signalenUk,
      signalenNl: beoordeling.signalenNl,
      aantalKoppelingen: koppelingen.items.length,
    };

    if (herstelbaar) herstelbare.push(item);
    else if (!genegeerd.has(kandidaatId) && beoordeling.score >= 20) verwanten.push(item);
  }

  verwanten.sort((a, b) => b.score - a.score);
  herstelbare.sort((a, b) => b.score - a.score);
  return { verwanten, herstelbare };
}

export async function verwerpVerwant(userId: string, verwantUserId: string, herstel = false): Promise<void> {
  if (!verwantUserId) throw new Error('VERWANT_ONGELDIG');
  const lc = await levenscyclusLezen(userId);
  const set = new Set(lc.genegeerdeVerwanten);
  if (herstel) set.delete(verwantUserId);
  else set.add(verwantUserId);
  await getPool('systeem').query(
    `INSERT INTO app.profiel_levenscyclus (user_id, genegeerde_verwanten, bijgewerkt_op)
     VALUES ($1, $2::jsonb, now())
     ON CONFLICT (user_id) DO UPDATE SET genegeerde_verwanten = EXCLUDED.genegeerde_verwanten, bijgewerkt_op = now()`,
    [userId, JSON.stringify([...set])],
  );
}

/** Видає короткоживучий одноразовий доказ володіння другим профілем (через активний браузерний грант або пароль). */
export async function maakProfielBewijs(
  huidigeUserId: string,
  doelProfielId: string,
  methode: 'browser' | 'wachtwoord',
  wachtwoord?: string,
  deps?: ProfielVerwantschapDeps,
  event?: Record<string, unknown>,
): Promise<{ bewijsId: string; verlooptOp: number }> {
  if (!doelProfielId) throw new Error('PROFIEL_ONGELDIG');
  if (methode === 'browser') {
    const ids = deps?.browserAccountIds && event ? await deps.browserAccountIds(event) : [];
    if (!ids.includes(doelProfielId)) throw new Error('PROFIEL_NIET_AANGEMELD_IN_BROWSER');
  } else {
    if (!wachtwoord || !deps?.verifieerWachtwoord) throw new Error('WACHTWOORD_ONGELDIG');
    const ok = await deps.verifieerWachtwoord(doelProfielId, wachtwoord);
    if (!ok) throw new Error('WACHTWOORD_ONGELDIG');
  }
  const secret = randomBytes(24).toString('base64url');
  const now = Date.now();
  const [id] = await alsSysteem(() =>
    db.add(PROFIEL_BEWIJS_TABEL, [{
      doorUserId: huidigeUserId,
      doelProfielId,
      secretHash: createHmac('sha256', signaalSleutel()).update(secret).digest('hex'),
      verlooptOp: now + BEWIJS_TTL_MS,
      gebruiktOp: 0,
    }]),
  );
  if (!id) throw new Error('BEWIJS_MISLUKT');
  return { bewijsId: `${id}.${secret}`, verlooptOp: now + BEWIJS_TTL_MS };
}

async function consumeerProfielBewijs(
  huidigeUserId: string,
  doelProfielId: string,
  bewijsToken?: string,
  deps?: ProfielVerwantschapDeps,
  event?: Record<string, unknown>,
): Promise<boolean> {
  // Якщо в цьому ж браузері є активний вхід у другий профіль, дозволяємо підтвердження напряму з урахуванням step-up.
  if (!bewijsToken && deps?.browserAccountIds && event) {
    const ids = await deps.browserAccountIds(event);
    if (ids.includes(doelProfielId)) return true;
  }
  if (!bewijsToken || !bewijsToken.includes('.')) return false;
  const [id, secret] = bewijsToken.split('.');
  if (!id || !secret) return false;
  const hash = createHmac('sha256', signaalSleutel()).update(secret).digest('hex');
  // Атомарне списання одноразового токена (FOR UPDATE SKIP LOCKED) усуває гонитву TOCTOU при паралельних запитах.
  const rij = await alsSysteem(() =>
    db.takeOne<Record<string, unknown>>(PROFIEL_BEWIJS_TABEL, {
      doorUserId: huidigeUserId,
      doelProfielId,
      secretHash: hash,
      gebruiktOp: 0,
    }),
  );
  if (!rij) return false;
  if (rij.id !== id || !gelijkeTijdVeilig(rij.secretHash, hash)) return false;
  if (Number(rij.gebruiktOp || 0) > 0 || Number(rij.verlooptOp || 0) <= Date.now()) return false;
  return true;
}

/**
 * Безвтратне об’єднання профілів (bronUserId -> doelUserId) з 1-разовим вибором інтерфейсу ('doel' | 'bron' | 'standaard').
 * Ніколи не видаляє профіль власника (`role === 'owner'`) як джерело.
 */
export async function profielenSamenvoegen(o: {
  doelUserId: string;
  bronUserId: string;
  weergaveKeuze: SamenvoegWeergaveKeuze;
  bewijsToken?: string;
  deps?: ProfielVerwantschapDeps;
  event?: Record<string, unknown>;
  directZonderBewijsInTest?: boolean;
}): Promise<{ ok: true; overgedragen: Record<string, number>; weergaveKeuze: SamenvoegWeergaveKeuze }> {
  const { doelUserId, bronUserId, weergaveKeuze } = o;
  if (!doelUserId || !bronUserId || doelUserId === bronUserId) throw new Error('PROFIEL_SAMENVOEGEN_ONGELDIG');
  if (!['doel', 'bron', 'standaard'].includes(weergaveKeuze)) throw new Error('WEERGAVE_KEUZE_ONGELDIG');

  const [[doelUser], [bronUser]] = await alsSysteem(() =>
    Promise.all([
      db.get<Record<string, unknown>>('users', [doelUserId]),
      db.get<Record<string, unknown>>('users', [bronUserId]),
    ]),
  );
  if (!doelUser || !bronUser) throw new Error('PROFIEL_NIET_GEVONDEN');
  if (bronUser.role === 'owner' || isOwnerEmail(String(bronUser.email || ''))) {
    throw new Error('EIGENAAR_MAG_NIET_VERWIJDERD_ALS_BRON');
  }

  if (!o.directZonderBewijsInTest) {
    const bewijsOk = await consumeerProfielBewijs(doelUserId, bronUserId, o.bewijsToken, o.deps, o.event);
    if (!bewijsOk) throw new Error('PROFIEL_BEWIJS_VEREIST');
  }

  const sysPool = getPool('systeem');
  const overgedragen: Record<string, number> = {};

  // 1) UI-вигляд (1-разовий вибір).
  if (weergaveKeuze === 'bron') {
    const { rows: wRows } = await sysPool.query(`SELECT modus FROM app.ui_weergave WHERE user_id = $1`, [bronUserId]);
    if (wRows[0]?.modus) {
      await sysPool.query(
        `INSERT INTO app.ui_weergave (user_id, modus) VALUES ($1, $2)
         ON CONFLICT (user_id) DO UPDATE SET modus = EXCLUDED.modus, gewijzigd_op = now()`,
        [doelUserId, String(wRows[0].modus)],
      ).catch(() => undefined);
    }
    const { items: prefBron } = await alsSysteem(() => db.list<Record<string, unknown>>(OWNER_UI_PREFS, { filter: { userId: bronUserId }, limit: 1 }));
    const { items: prefDoel } = await alsSysteem(() => db.list<Record<string, unknown>>(OWNER_UI_PREFS, { filter: { userId: doelUserId }, limit: 1 }));
    if (prefBron[0]) {
      const bronPref = prefBron[0] as Record<string, unknown>;
      const doelPref = prefDoel[0] as ({ id?: string } & Record<string, unknown>) | undefined;
      const nieuw = {
        ...(doelPref ? (() => { const { id: _i, ...rest } = doelPref; return rest; })() : { userId: doelUserId, createdAt: Date.now() }),
        menu: bronPref.menu ?? doelPref?.menu ?? [],
        language: bronPref.language ?? doelPref?.language ?? 'uk',
        sidebar: bronPref.sidebar ?? doelPref?.sidebar,
        weergave: bronPref.weergave ?? doelPref?.weergave,
        updatedAt: Date.now(),
      };
      if (doelPref?.id) await alsSysteem(() => db.update(OWNER_UI_PREFS, [{ id: doelPref.id!, record: nieuw }]));
      else await alsSysteem(() => db.add(OWNER_UI_PREFS, [nieuw]));
    }
  } else if (weergaveKeuze === 'standaard') {
    await sysPool.query(`DELETE FROM app.ui_weergave WHERE user_id = $1`, [doelUserId]).catch(() => undefined);
    const { items: prefDoel } = await alsSysteem(() => db.list<Record<string, unknown>>(OWNER_UI_PREFS, { filter: { userId: doelUserId }, limit: 1 }));
    const d0 = prefDoel[0] as ({ id?: string } & Record<string, unknown>) | undefined;
    if (d0?.id) {
      const { id: _id, sidebar: _s, weergave: _w, ...rest } = d0;
      await alsSysteem(() => db.update(OWNER_UI_PREFS, [{ id: d0.id!, record: { ...rest, updatedAt: Date.now() } }]));
    }
  }

  // 2) Переносимо зовнішні прив’язки (aanmeld_koppelingen_v1 та account_identities).
  const koppelingenBron = await alsSysteem(() => db.list<Record<string, unknown>>(KOPPELINGEN, { filter: { ownerUserId: bronUserId }, limit: 100 }));
  const koppelingenDoel = await alsSysteem(() => db.list<Record<string, unknown>>(KOPPELINGEN, { filter: { ownerUserId: doelUserId }, limit: 100 }));
  const bestaandeParen = new Set(koppelingenDoel.items.map((k) => `${k.aanbieder}:${k.subject}`));
  let kopCount = 0;
  for (const k of koppelingenBron.items) {
    const id = String((k as { id?: string }).id || '');
    const paar = `${k.aanbieder}:${k.subject}`;
    if (!bestaandeParen.has(paar)) {
      bestaandeParen.add(paar);
      const { id: _i, ...rest } = k as Record<string, unknown>;
      await alsSysteem(() => db.update(KOPPELINGEN, [{ id, record: { ...rest, ownerUserId: doelUserId } }]));
      kopCount += 1;
    }
  }
  overgedragen.koppelingen = kopCount;

  const identBron = await alsSysteem(() => db.list<Record<string, unknown>>('account_identities', { filter: { accountId: bronUserId }, limit: 100 }));
  const identDoel = await alsSysteem(() => db.list<Record<string, unknown>>('account_identities', { filter: { accountId: doelUserId }, limit: 100 }));
  const identParen = new Set(identDoel.items.map((i) => `${i.provider}:${i.subject}`));
  let identCount = 0;
  for (const it of identBron.items) {
    const id = String((it as { id?: string }).id || '');
    const paar = `${it.provider}:${it.subject}`;
    if (!identParen.has(paar)) {
      identParen.add(paar);
      const { id: _i, ...rest } = it as Record<string, unknown>;
      await alsSysteem(() => db.update('account_identities', [{ id, record: { ...rest, accountId: doelUserId, updatedAt: Date.now() } }]));
      identCount += 1;
    }
  }
  overgedragen.identiteiten = identCount;

  // 3) Переносимо міжслужбові зв’язки, дані завдань і простірні записи (без утрат і конфліктів ключів).
  const eco = await sysPool.query(
    `UPDATE app.ecosysteem_koppelingen e SET user_id = $1
      WHERE e.user_id = $2
        AND NOT EXISTS (
          SELECT 1 FROM app.ecosysteem_koppelingen d
           WHERE d.user_id = $1 AND d.ruimte = e.ruimte
             AND (d.idempotentie_sleutel = e.idempotentie_sleutel OR (d.bron_uri = e.bron_uri AND d.doel_uri = e.doel_uri AND d.relatie = e.relatie))
        )`,
    [doelUserId, bronUserId],
  ).catch(() => ({ rowCount: 0 }));
  overgedragen.ecosysteem = eco.rowCount || 0;

  // Переносимо призначення інших записів app.records (нотатки, клієнти, файли, тощо — крім системних таблиць сесій/вилучення).
  const sysTabellen = [
    'users', 'owner_service_sessions_v1', 'owner_tab_sessions_v1', 'owner_browser_grants_v1',
    'owner_auth_transactions_v1', 'owner_revocation_state_v1', 'aanmeld_states_v1', KOPPELINGEN,
    'account_identities', OWNER_UI_PREFS, PROFIEL_BEWIJS_TABEL,
  ];
  const recMove = await sysPool.query(
    `UPDATE app.records
        SET data = CASE
              WHEN data ? 'ownerUserId' AND data ? 'userId' THEN jsonb_set(jsonb_set(data, '{ownerUserId}', to_jsonb($1::text)), '{userId}', to_jsonb($1::text))
              WHEN data ? 'ownerUserId' THEN jsonb_set(data, '{ownerUserId}', to_jsonb($1::text))
              WHEN data ? 'userId' THEN jsonb_set(data, '{userId}', to_jsonb($1::text))
              WHEN data ? 'ownerId' THEN jsonb_set(data, '{ownerId}', to_jsonb($1::text))
              ELSE data
            END,
            updated_at = now()
      WHERE tbl <> ALL($3::text[])
        AND (data->>'ownerUserId' = $2 OR data->>'userId' = $2 OR data->>'ownerId' = $2)`,
    [doelUserId, bronUserId, sysTabellen],
  ).catch(() => ({ rowCount: 0 }));
  overgedragen.records = recMove.rowCount || 0;

  // Фіксуємо походження злиття та чистимо порожній старий профіль.
  await sysPool.query(
    `INSERT INTO app.profiel_levenscyclus (user_id, uit_samenvoeging_bron, weergave_keuze, bijgewerkt_op)
     VALUES ($1, $2, $3, now())
     ON CONFLICT (user_id) DO UPDATE SET uit_samenvoeging_bron = EXCLUDED.uit_samenvoeging_bron, weergave_keuze = EXCLUDED.weergave_keuze, bijgewerkt_op = now()`,
    [doelUserId, bronUserId, weergaveKeuze],
  );
  await sysPool.query(`DELETE FROM app.profiel_signalen WHERE user_id = $1`, [bronUserId]).catch(() => undefined);
  await sysPool.query(`DELETE FROM app.profiel_levenscyclus WHERE user_id = $1`, [bronUserId]).catch(() => undefined);

  await alsSysteem(() => accountMeteenWissen(bronUserId, String(bronUser.email || `merged-${bronUserId}@invalid`), Date.now()));
  await auditToevoegen({
    ownerId: doelUserId,
    actorId: doelUserId,
    action: 'owner.profiel.samenvoegen',
    type: 'identity',
    result: 'ok',
    details: { bronUserId, weergaveKeuze, overgedragen },
  }).catch(() => undefined);

  return { ok: true, overgedragen, weergaveKeuze };
}

/** Негайно видаляє зайвий/дубльований профіль без об’єднання даних після підтвердження володіння ним. */
export async function extraProfielVerwijderen(o: {
  eigenaarSessieUserId: string;
  doelProfielId: string;
  bewijsToken?: string;
  deps?: ProfielVerwantschapDeps;
  event?: Record<string, unknown>;
  directZonderBewijsInTest?: boolean;
}): Promise<{ ok: true; verwijderd: { opdrachten: number; rijen: number; bestanden: number } }> {
  const { eigenaarSessieUserId, doelProfielId } = o;
  if (!doelProfielId || doelProfielId === eigenaarSessieUserId) throw new Error('EIGEN_PROFIEL_NIET_ALS_EXTRA');
  const [target] = await alsSysteem(() => db.get<Record<string, unknown>>('users', [doelProfielId]));
  if (!target) throw new Error('PROFIEL_NIET_GEVONDEN');
  if (target.role === 'owner' || isOwnerEmail(String(target.email || ''))) {
    throw new Error('EIGENAAR_MAG_NIET_VERWIJDERD');
  }
  if (!o.directZonderBewijsInTest) {
    const bewijsOk = await consumeerProfielBewijs(eigenaarSessieUserId, doelProfielId, o.bewijsToken, o.deps, o.event);
    if (!bewijsOk) throw new Error('PROFIEL_BEWIJS_VEREIST');
  }
  const sysPool = getPool('systeem');
  await sysPool.query(`DELETE FROM app.profiel_signalen WHERE user_id = $1`, [doelProfielId]).catch(() => undefined);
  await sysPool.query(`DELETE FROM app.profiel_levenscyclus WHERE user_id = $1`, [doelProfielId]).catch(() => undefined);
  const verwijderd = await alsSysteem(() => accountMeteenWissen(doelProfielId, String(target.email || ''), Date.now()));
  await auditToevoegen({
    ownerId: eigenaarSessieUserId,
    actorId: eigenaarSessieUserId,
    action: 'owner.profiel.verwijder-extra',
    type: 'identity',
    result: 'ok',
    details: { doelProfielId, verwijderd },
  }).catch(() => undefined);
  return { ok: true, verwijderd };
}

/** Фонова чистка неактивних профілів за вибраною політикою (1m..10y; 'nooit' і власник захищені). */
export async function verlopenInactieveProfielenOpruimen(
  nu = Date.now(),
  uitvoeren = process.env.ACCOUNT_DEFINITIEF_WISSEN !== '0',
): Promise<{ accounts: string[]; uitgevoerd: boolean }> {
  const sysPool = getPool('systeem');
  const { rows } = await sysPool.query(
    `SELECT l.user_id, l.inactiviteit_beleid, l.laatst_actief_op, u.data
       FROM app.profiel_levenscyclus l
       JOIN app.records u ON u.tbl = 'users' AND u.id = l.user_id
      WHERE l.inactiviteit_beleid <> 'nooit'`,
  ).catch(() => ({ rows: [] as Array<Record<string, unknown>> }));

  const accounts: string[] = [];
  for (const r of rows) {
    const uData = (r.data || {}) as Record<string, unknown>;
    const userId = String(r.user_id || '');
    const email = String(uData.email || '');
    if (!userId || uData.role === 'owner' || isOwnerEmail(email) || Number(uData.retiredAt || 0) > 0) continue;
    const uTs = Number(uData.lastLoginAt || uData.updatedAt || uData.createdAt || 0);
    const lcTs = r.laatst_actief_op ? new Date(String(r.laatst_actief_op)).getTime() : 0;
    const laatsteActiviteit = Math.max(Number.isFinite(uTs) ? uTs : 0, Number.isFinite(lcTs) ? lcTs : 0);
    if (!isProfielInactiefVerlopen(String(r.inactiviteit_beleid || ''), laatsteActiviteit, nu)) continue;
    accounts.push(userId);
    if (uitvoeren) {
      await sysPool.query(`DELETE FROM app.profiel_signalen WHERE user_id = $1`, [userId]).catch(() => undefined);
      await sysPool.query(`DELETE FROM app.profiel_levenscyclus WHERE user_id = $1`, [userId]).catch(() => undefined);
      await alsSysteem(() => accountMeteenWissen(userId, email, nu)).catch(() => undefined);
    }
  }
  return { accounts, uitgevoerd: uitvoeren };
}

export function profielVerwantschapRoutes(
  requireSession: RequireSession,
  deps: ProfielVerwantschapDeps = {},
): Record<string, RouterMiddleware[]> {
  const route = (run: (ctx: Ctx, auth: SessionOk, d: Record<string, unknown>) => Promise<Resp>, stapOpNodig = false): RouterMiddleware[] => [
    (async (raw: unknown) => {
      const ctx = raw as unknown as Ctx;
      const auth = await requireSession(ctx.event, ctx.body);
      if ('errorCode' in auth) return error(auth.errorCode, auth.errorCode.includes('FORBIDDEN') ? 403 : 401);
      if (!magEigenToegang(auth.user)) return error('ACCOUNT_NOT_APPROVED', 403);
      if (stapOpNodig) {
        const stap = deps.stepUp ? await deps.stepUp(ctx, auth) : error('STEP_UP_REQUIRED', 403);
        if (stap) return stap;
      }
      try {
        return await run(ctx, auth, (ctx.body && typeof ctx.body === 'object' ? ctx.body : {}) as Record<string, unknown>);
      } catch (err) {
        const code = String((err as Error)?.message || 'PROFIEL_FOUT').slice(0, 80);
        const status = code.includes('VEREIST') ? 403 : code.includes('ONGELDIG') || code.includes('MAG_NIET') ? 400 : 500;
        return error(code, status);
      }
    }) as unknown as RouterMiddleware,
  ];

  return {
    'POST /api/owner/profiel/slim/overzicht': route(async (_c, auth, d) => {
      const lc = await levenscyclusLezen(auth.user.id);
      const gevonden = await vindVerwanteProfielen(auth.user.id, { toonGenegeerd: d.toonGenegeerd === true });
      const { items: koppelingen } = await alsSysteem(() =>
        db.list<Record<string, unknown>>(KOPPELINGEN, { filter: { ownerUserId: auth.user.id }, limit: 50 }),
      );
      return json({
        inactiviteit: {
          beleid: lc.inactiviteitBeleid,
          laatstActiefOp: lc.laatstActiefOp,
          opties: INACTIVITEIT_OPTIES,
        },
        verwanten: gevonden.verwanten,
        herstelbare: gevonden.herstelbare,
        koppelingenAantal: koppelingen.length,
        genegeerdeAantal: lc.genegeerdeVerwanten.length,
      });
    }),
    'POST /api/owner/profiel/verwantschap/negeer': route(async (_c, auth, d) => {
      await verwerpVerwant(auth.user.id, str(d.verwantUserId, 80), d.herstel === true);
      return json({ ok: true });
    }),
    'POST /api/owner/profiel/verwantschap/bewijs': route(async (ctx, auth, d) => {
      const methode = d.methode === 'wachtwoord' ? 'wachtwoord' : 'browser';
      const out = await maakProfielBewijs(
        auth.user.id,
        str(d.doelProfielId, 80),
        methode,
        str(d.wachtwoord, 200),
        deps,
        ctx.event,
      );
      return json({ ok: true, ...out });
    }),
    'POST /api/owner/profiel/verwantschap/samenvoegen': route(async (ctx, auth, d) => {
      const keuze = str(d.weergaveKeuze, 20) as SamenvoegWeergaveKeuze;
      const out = await profielenSamenvoegen({
        doelUserId: auth.user.id,
        bronUserId: str(d.bronUserId, 80),
        weergaveKeuze: keuze || 'doel',
        bewijsToken: str(d.bewijsToken, 200) || undefined,
        deps,
        event: ctx.event,
      });
      return json(out);
    }, true),
    'POST /api/owner/profiel/verwantschap/herstellen': route(async (ctx, auth, d) => {
      const targetId = str(d.doelProfielId, 80);
      if (!targetId) throw new Error('PROFIEL_ONGELDIG');
      const bewijsOk = await consumeerProfielBewijs(auth.user.id, targetId, str(d.bewijsToken, 200) || undefined, deps, ctx.event);
      if (!bewijsOk) throw new Error('PROFIEL_BEWIJS_VEREIST');
      if (!deps.herstelAccount) throw new Error('HERSTEL_NIET_BESCHIKBAAR');
      const mode = d.mode === 'fresh' ? 'fresh' : 'restore';
      const hersteld = await deps.herstelAccount(targetId, mode);
      await auditToevoegen({
        ownerId: auth.user.id,
        actorId: auth.user.id,
        action: 'owner.profiel.herstellen',
        type: 'identity',
        result: 'ok',
        details: { targetId, mode },
      }).catch(() => undefined);
      return json({ ok: true, profiel: hersteld });
    }, true),
    'POST /api/owner/profiel/verwantschap/verwijder-extra': route(async (ctx, auth, d) => {
      const out = await extraProfielVerwijderen({
        eigenaarSessieUserId: auth.user.id,
        doelProfielId: str(d.doelProfielId, 80),
        bewijsToken: str(d.bewijsToken, 200) || undefined,
        deps,
        event: ctx.event,
      });
      return json(out);
    }, true),
    'POST /api/owner/profiel/inactiviteit/instellen': route(async (_c, auth, d) => {
      const out = await inactiviteitInstellen(auth.user.id, d.beleid);
      return json({ ok: true, ...out });
    }, true),
  };
}
