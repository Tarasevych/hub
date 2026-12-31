// Захищені серверні маршрути окремої служби «Connect для родини» (CONNECT-001, Фази 1–9, 27 вимог P0–P1).
// Усі запити користувача виконуються через inLade / alsGebruiker під роллю mijnruimte_app (FORCE ROW LEVEL SECURITY).
// Читання /overzicht ніколи не створює пулу й не бронює трафік. При вимкненому прапорці connect-familie-v1
// кожен маршрут /api/owner/verbinden/* повертає 404 CONNECT_UIT.
//
// Beveiligde serverroutes van de losse dienst «Connect voor familie» (CONNECT-001, Fasen 1–9, 27 eisen P0–P1).
// Alle gebruikersqueries draaien via inLade / alsGebruiker onder mijnruimte_app (FORCE ROW LEVEL SECURITY).
// Lezen van /overzicht maakt nooit een pool aan en reserveert nooit verkeer. Staat connect-familie-v1 uit,
// dan antwoordt elke route onder /api/owner/verbinden/* met 404 CONNECT_UIT.

import { createCipheriv, createHash, hkdfSync, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { error, json } from '../server/platform';
import { envKey32, gcmOpenStrikt } from '../server/platform/beveiliging';
import { alsSysteem, huidigeContext } from '../server/platform/context';
import { getPool, poolUrl } from '../server/platform/pg';
import type { RouterContext, RouterMiddleware, RouterResponse, RouterRoutes } from '../server/platform/router';
import {
  GI_BYTES,
  PLATFORM_VERGOEDING_BPS,
  aggregeerRegioVoordeel,
  controleerConnectVoorwaarden,
  filterOndersteundeModulen,
  isConnectRol,
  normaliseerFamilieDiensten,
  normaliseerPeriodeSleutel,
  rekenVerkeerDrieLagen,
  type ConnectRol,
  type ConnectToegestaneDienst,
} from '../shared/verbinden-familie-model';
import { inLade } from './ecosysteem-koppelingen';
import { gebruikerVeldenZetten } from './gebruiker-schrijven';
import { rejectForeignOwnerUserId } from './rbac';
import { PUBLIC_DOMAIN } from './uitrol-identiteit';
import {
  MTG_METRIEK_POORT_MAX,
  MTG_METRIEK_POORT_MIN,
  MTG_SLOT_POORT_MAX,
  MTG_SLOT_POORT_MIN,
  MtgKoppelaarFout,
  bouwMtgVerbindingInfo,
  genereerMtgGeheim,
  isMtgBinairBeschikbaar,
  kiesVrijeMtgSlotPoorten,
  leesMtgCapabilities,
  leesMtgPrometheusMetriek,
  leesMtgSlotStatus,
  leesMtgSniRouterStatus,
  lijstActieveMtgSloten,
  maakUniekeMtgSniHost,
  ontleedMtgFakeTlsSni,
  startMtgSlot,
  stopMtgSlot,
} from './verbinden-mtg-koppelaar';

export type VerbindenGebruiker = {
  id: string;
  email?: string;
  name?: string;
  role?: string;
  status?: string;
  accessLevel?: string;
  toegestaneDiensten?: readonly string[] | null;
  connectUitnodigingGoedgekeurd?: boolean;
};

export type VerbindenSessieUitkomst =
  | { service: string; user: VerbindenGebruiker; tab?: string; session?: { id?: string } }
  | { errorCode: string; status?: number };

export type VerbindenFamilieDeps = {
  requireSession: (event: Record<string, unknown>, body: unknown) => Promise<VerbindenSessieUitkomst>;
  vlagAan: (user: VerbindenGebruiker) => Promise<boolean>;
  vlagDirectAan?: (user: VerbindenGebruiker) => Promise<boolean>;
  audit: (
    userId: string,
    action: string,
    result: string,
    details?: Record<string, unknown>,
  ) => Promise<unknown>;
};

type DbQueryFn = (
  sql: string,
  params?: unknown[],
) => Promise<{ rows: Record<string, unknown>[]; rowCount: number | null }>;

type ConnectRuimte = 'prive' | 'technisch';

type PoortContext = {
  user: VerbindenGebruiker;
  service: string;
  body: Record<string, unknown>;
  ruimte: ConnectRuimte;
  ctx: RouterContext;
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CODE_RE = /^[a-z0-9][a-z0-9._:-]{1,79}$/;
const KNOOPPUNT_ID_RE = /^[A-Za-z0-9._:-]{2,80}$/;

const CONNECT_TOEGESTANE_DIENSTEN: ReadonlySet<string> = new Set([
  'connect',
  'hub',
  'huis',
  'identity',
  'admin',
]);

/** Структуровані строки зберігання для відповіді виходу та вивантаження шаблону (вимога T59, §8 juridisch.ts). */
export const BEWAARTERMIJNEN_CONNECT = Object.freeze([
  Object.freeze({
    onderdeel: 'connect_transport_toegangen',
    termijn: 'direct_ingetrokken_bij_uittreden',
    uk: 'Транспортні доступи пристроїв Connect відкликаються негайно під час виходу або скасування; відкриті секрети на сервері не зберігаються.',
    nl: 'Transporttoegangen van Connect-apparaten worden direct ingetrokken bij uittreden of annulering; onversleutelde geheimen staan nooit op de server.',
  }),
  Object.freeze({
    onderdeel: 'verwijderd_account',
    termijn: '30d_herstel_daarna_definitief',
    uk: 'Вилучений обліковий запис можна відновити протягом 30 днів; після цього всі записи остаточно стираються.',
    nl: 'Een verwijderd account kan gedurende 30 dagen worden hersteld; daarna worden alle gegevens definitief gewist.',
  }),
  Object.freeze({
    onderdeel: 'versleutelde_reservekopieen',
    termijn: '7d_server_30d_dagelijks_12m_maandelijks',
    uk: 'Зашифровані запасні копії (age): 7 днів на сервері, до 30 щоденних і до 12 місячних копій.',
    nl: 'Versleutelde reservekopieën (age): 7 dagen op de server, tot 30 dagelijkse en tot 12 maandelijkse kopieën.',
  }),
  Object.freeze({
    onderdeel: 'beveiligingslogboek',
    termijn: 'bewaard_voor_misbruikpreventie',
    uk: 'Журнал безпеки зберігається для захисту від зловживань без збереження транспортних секретів чи IP-адрес у відкритому вигляді.',
    nl: 'Het beveiligingslogboek blijft bewaard voor misbruikpreventie zonder transportgeheimen of onversleutelde IP-adressen.',
  }),
]);

function sha256Hex(tekst: string): string {
  return createHash('sha256').update(tekst, 'utf8').digest('hex');
}

function lijfObject(body: unknown): Record<string, unknown> {
  return body && typeof body === 'object' && !Array.isArray(body)
    ? (body as Record<string, unknown>)
    : {};
}

function schoneTekst(waarde: unknown, maxLengte: number): string {
  return String(waarde ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLengte);
}

function naarNietNegatieveInt(waarde: unknown): number | null {
  if (waarde === undefined || waarde === null || waarde === '') return null;
  const n = Number(waarde);
  if (!Number.isFinite(n) || n < 0 || !Number.isSafeInteger(Math.trunc(n))) return null;
  return Math.trunc(n);
}

function naarPositieveInt(waarde: unknown): number | null {
  const n = naarNietNegatieveInt(waarde);
  return n !== null && n > 0 ? n : null;
}

function naarIso(waarde: unknown): string | null {
  if (!waarde) return null;
  const d = waarde instanceof Date ? waarde : new Date(String(waarde));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function heeftBetaalkaartVelden(body: Record<string, unknown>): boolean {
  const verboden = ['kaartNummer', 'cardNumber', 'cvv', 'cvc', 'iban', 'pan', 'stripeToken'];
  return verboden.some((veld) => body[veld] !== undefined && body[veld] !== null && body[veld] !== '');
}

function huidigeRuimte(): ConnectRuimte {
  return huidigeContext()?.ruimte === 'technisch' ? 'technisch' : 'prive';
}

function isPlatformBeheerder(user: VerbindenGebruiker): boolean {
  return user.role === 'owner' || user.role === 'admin';
}

class ConnectFout extends Error {
  constructor(
    public readonly code: string,
    public readonly status = 400,
  ) {
    super(code);
    this.name = 'ConnectFout';
  }
}

const CONNECT_SLEUTEL_BRONNEN = [
  { basis: 'CONNECT_SLOT_SLEUTEL_V', tag: 'cs' },
  { basis: 'OWNER_VAULT_ENCRYPTION_KEY_V', tag: 'ov' },
  { basis: 'SLEUTELKLUIS_SLEUTEL_V', tag: 'sk' },
  { basis: 'TOTP_ENCRYPTION_KEY_V', tag: 'tp' },
] as const;

type ConnectSleutelTag = (typeof CONNECT_SLEUTEL_BRONNEN)[number]['tag'];

function leesConnectBronSleutel(naam: string): Buffer | null {
  const direct = envKey32(naam);
  if (direct) return direct;
  const ruw = String(process.env[naam] || '').trim();
  if (ruw.length >= 32) {
    return createHash('sha256').update(ruw, 'utf8').digest();
  }
  return null;
}

function kiesActieveConnectHoofdSleutel(): {
  sleutel: Buffer;
  versie: number;
  tag: ConnectSleutelTag;
  naam: string;
} | null {
  for (const bron of CONNECT_SLEUTEL_BRONNEN) {
    for (let versie = 9; versie >= 1; versie -= 1) {
      const naam = `${bron.basis}${versie}`;
      const sleutel = leesConnectBronSleutel(naam);
      if (sleutel) {
        return { sleutel, versie, tag: bron.tag, naam };
      }
    }
  }
  return null;
}

export function heeftConnectEnvelopSleutel(): boolean {
  return kiesActieveConnectHoofdSleutel() !== null;
}

function leidConnectSlotSubsleutelAf(
  hoofdSleutel: Buffer,
  toegangId: string,
  familieEigenaarId: string,
): Buffer {
  const afgeleid = hkdfSync(
    'sha256',
    hoofdSleutel,
    Buffer.from(`connect-slot-zout-v1|${familieEigenaarId}`, 'utf8'),
    Buffer.from(`mijn-ruimte-connect-slot-geheim-v1|${toegangId}`, 'utf8'),
    32,
  );
  return Buffer.from(afgeleid);
}

function bouwConnectSlotAad(toegangId: string, familieEigenaarId: string): Buffer {
  return Buffer.from(`connect-toegang-geheim-v1|${toegangId}|${familieEigenaarId}`, 'utf8');
}

export function versleutelConnectSlotGeheim(invoer: {
  geheim: string;
  toegangId: string;
  familieEigenaarId: string;
}): string {
  const geheim = String(invoer.geheim || '').trim();
  const toegangId = String(invoer.toegangId || '').trim();
  const familieEigenaarId = String(invoer.familieEigenaarId || '').trim();
  if (!geheim || !toegangId || !familieEigenaarId) {
    throw new ConnectFout('CONNECT_ENVELOP_INVOER_ONGELDIG', 400);
  }
  const actief = kiesActieveConnectHoofdSleutel();
  if (!actief) {
    throw new ConnectFout('CONNECT_ENVELOP_SLEUTEL_ONTBREEKT', 503);
  }
  const subSleutel = leidConnectSlotSubsleutelAf(actief.sleutel, toegangId, familieEigenaarId);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', subSleutel, iv);
  cipher.setAAD(bouwConnectSlotAad(toegangId, familieEigenaarId));
  const ct = Buffer.concat([cipher.update(geheim, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v${actief.versie}.${actief.tag}:${iv.toString('base64url')}.${ct.toString('base64url')}.${tag.toString('base64url')}`;
}

export function ontsleutelConnectSlotGeheim(invoer: {
  envelop: string;
  toegangId: string;
  familieEigenaarId: string;
}): string {
  const envelop = String(invoer.envelop || '').trim();
  const toegangId = String(invoer.toegangId || '').trim();
  const familieEigenaarId = String(invoer.familieEigenaarId || '').trim();
  const match = /^v([1-9])\.(cs|ov|sk|tp):([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/.exec(
    envelop,
  );
  if (!match || !toegangId || !familieEigenaarId) {
    throw new ConnectFout('CONNECT_ENVELOP_ONGELDIG', 400);
  }
  const versie = Number(match[1]);
  const tagCode = match[2] as ConnectSleutelTag;
  const bron = CONNECT_SLEUTEL_BRONNEN.find((b) => b.tag === tagCode);
  if (!bron) {
    throw new ConnectFout('CONNECT_ENVELOP_ONGELDIG', 400);
  }
  const hoofdSleutel = leesConnectBronSleutel(`${bron.basis}${versie}`);
  if (!hoofdSleutel) {
    throw new ConnectFout('CONNECT_ENVELOP_SLEUTEL_ONTBREEKT', 503);
  }
  const subSleutel = leidConnectSlotSubsleutelAf(hoofdSleutel, toegangId, familieEigenaarId);
  let tekst = '';
  try {
    tekst = gcmOpenStrikt(
      subSleutel,
      Buffer.from(match[3], 'base64url'),
      Buffer.from(match[5], 'base64url'),
      Buffer.from(match[4], 'base64url'),
      bouwConnectSlotAad(toegangId, familieEigenaarId),
    ).toString('utf8');
  } catch {
    throw new ConnectFout('CONNECT_ENVELOP_ONGELDIG', 400);
  }
  if (!/^(?:ee|dd)?[0-9a-fA-F]{32,320}$|^[A-Za-z0-9_-]{22,240}$/.test(tekst)) {
    throw new ConnectFout('CONNECT_ENVELOP_ONGELDIG', 400);
  }
  return tekst;
}

type SlotVerkeerTellerStaat = {
  procesBootId: string;
  intervalBootId: string;
  resetGeneratie: number;
  volgnummer: number;
  laatstKlantBytes: number;
  laatstVanKlantBytes: number;
  laatstNaarKlantBytes: number;
  laatstTijdstipIso: string;
};

const verkeerTellerPerToegang = new Map<string, SlotVerkeerTellerStaat>();

function vergeetConnectVerkeerSlot(toegangId: string): void {
  const schoon = String(toegangId || '').trim();
  if (schoon) verkeerTellerPerToegang.delete(schoon);
}

export function resetConnectVerkeerTellerGeheugen(): void {
  verkeerTellerPerToegang.clear();
}

type FamilieContext = {
  rol: ConnectRol;
  familieEigenaarId: string;
  eigenLidRij: Record<string, unknown> | null;
  heeftIngetrokkenOperator: boolean;
};

const ROL_PRIORITEIT: Readonly<Record<ConnectRol, number>> = {
  eigenaar: 5,
  gastheer: 4,
  familie: 3,
  operator: 2,
  sponsor: 1,
};

async function stopSlotenDirect(rijen: readonly Record<string, unknown>[]): Promise<number> {
  let gestopt = 0;
  for (const rij of rijen) {
    const tid = String(rij.id || '');
    if (tid) vergeetConnectVerkeerSlot(tid);
    const s1 = tid ? await stopMtgSlot(tid, tid) : { gestopt: false };
    const s2 =
      rij.slot_poort !== null && rij.slot_poort !== undefined
        ? await stopMtgSlot(Number(rij.slot_poort), tid || undefined)
        : { gestopt: false };
    if (s1.gestopt || s2.gestopt) gestopt += 1;
  }
  return gestopt;
}

async function stopSlotenVanRijen(
  rijen: readonly Record<string, unknown>[],
  opties: { zonderSpoelen?: boolean; periodeSleutel?: string; audit?: VerbindenFamilieDeps['audit'] } = {},
): Promise<number> {
  if (!opties.zonderSpoelen && rijen.length > 0 && poolUrl('systeem')) {
    const actieveSet = new Set(lijstActieveMtgSloten().map((s) => s.toegangId));
    const teSpoelenIds = rijen
      .map((r) => String(r.id || '').trim())
      .filter((id) => id.length > 0 && actieveSet.has(id));
    if (teSpoelenIds.length > 0) {
      await spoelConnectVerkeerVoorToegangen(teSpoelenIds, {
        periodeSleutel: opties.periodeSleutel,
        audit: opties.audit,
      }).catch(() => undefined);
    }
  }
  return stopSlotenDirect(rijen);
}

async function leesBezetteConnectSniHosts(uitsluitToegangId = ''): Promise<Set<string>> {
  const bezet = new Set<string>();
  for (const s of lijstActieveMtgSloten()) {
    if (s.toegangId !== uitsluitToegangId && s.sniHost) {
      bezet.add(s.sniHost.toLowerCase());
    }
  }
  if (!poolUrl('systeem') || !heeftConnectEnvelopSleutel()) {
    return bezet;
  }
  try {
    const res = await getPool('systeem').query(
      `SELECT id, familie_eigenaar_id, geheim_envelop
         FROM app.connect_toegangen
        WHERE status <> 'ingetrokken' AND geheim_envelop <> ''`,
    );
    for (const r of res.rows) {
      const tid = String(r.id || '').trim();
      if (!tid || tid === uitsluitToegangId) continue;
      const famId = String(r.familie_eigenaar_id || '').trim();
      const env = String(r.geheim_envelop || '').trim();
      if (!famId || !env) continue;
      try {
        const geheim = ontsleutelConnectSlotGeheim({
          envelop: env,
          toegangId: tid,
          familieEigenaarId: famId,
        });
        const sni = ontleedMtgFakeTlsSni(geheim);
        if (sni) bezet.add(sni.toLowerCase());
      } catch {
        // Недійсний або зашифрований іншим ключем рядок не блокує підбір нового SNI.
      }
    }
  } catch {
    // У модульному стенді без таблиці connect_toegangen використовуємо активні слоти з пам’яті.
  }
  return bezet;
}

async function heeftActieveSlotLeaseRuimte(
  q: DbQueryFn,
  poolId: string,
  slotPoort: number | null,
): Promise<boolean> {
  if (!poolId || slotPoort === null || !Number.isInteger(slotPoort)) return false;
  const knooppuntId = `mtg-slot-${slotPoort}`;
  const leaseRes = await q(
    `SELECT status, lease_bytes, verbruikt_bytes
       FROM app.connect_knooppunt_leases
      WHERE pool_id = $1 AND knooppunt_id = $2`,
    [poolId, knooppuntId],
  );
  return leaseRes.rows.some((ls) => {
    const st = String(ls.status || '');
    if (st !== 'actief' && st !== 'bevroren') return false;
    return BigInt(String(ls.lease_bytes ?? '0')) > BigInt(String(ls.verbruikt_bytes ?? '0'));
  });
}

async function isFamilieQuotaUitgeputVoorSlot(
  q: DbQueryFn,
  familieEigenaarId: string,
  ruimte: ConnectRuimte,
  periodeSleutel: string,
  slotPoort: number | null,
): Promise<boolean> {
  const poolControle = await q(
    `SELECT id, limiet_bytes, gereserveerd_bytes, verbruikt_bytes
       FROM app.connect_quota_pools
      WHERE user_id = $1 AND ruimte = $2 AND periode_sleutel = $3
      LIMIT 1`,
    [familieEigenaarId, ruimte, periodeSleutel],
  );
  const pRij = poolControle.rows[0];
  if (!pRij) return false;
  const limietBig = BigInt(String(pRij.limiet_bytes ?? '0'));
  const gereserveerdBig = BigInt(String(pRij.gereserveerd_bytes ?? '0'));
  const verbruiktBig = BigInt(String(pRij.verbruikt_bytes ?? '0'));
  if (verbruiktBig + gereserveerdBig < limietBig) {
    return false;
  }
  if (gereserveerdBig > 0n && slotPoort !== null) {
    const eigenLease = await heeftActieveSlotLeaseRuimte(q, String(pRij.id || ''), slotPoort);
    if (eigenLease) return false;
  }
  return true;
}

async function stopFamilieSlotenBijBereikteLimiet(
  ruimte: ConnectRuimte,
  familieEigenaarId: string,
  auditFn?: VerbindenFamilieDeps['audit'],
  actorId?: string,
  periodeSleutel?: string,
  verbruiktBytes?: number,
  limietBytes?: number,
  zonderSpoelen = false,
): Promise<number> {
  if (lijstActieveMtgSloten().length === 0) return 0;
  const actieveToegangen = await getPool('systeem').query(
    `SELECT id, slot_poort FROM app.connect_toegangen
      WHERE ruimte = $1
        AND familie_eigenaar_id = $2
        AND status <> 'ingetrokken'
        AND slot_poort IS NOT NULL`,
    [ruimte, familieEigenaarId],
  );
  const gestopt = await stopSlotenVanRijen(actieveToegangen.rows, {
    zonderSpoelen,
    periodeSleutel,
    audit: auditFn,
  });
  if (gestopt > 0 && auditFn) {
    await auditFn(
      actorId || familieEigenaarId,
      'owner.ecosysteem.verbinden.quota.limiet_gestopt',
      'success',
      {
        familieEigenaarId,
        periodeSleutel,
        verbruiktBytes,
        limietBytes,
        gestopteSlotenAantal: gestopt,
      },
    ).catch(() => undefined);
  }
  return gestopt;
}

async function leesSysteemGebruikerData(
  userId: string,
): Promise<{ bestaat: boolean; data: Record<string, unknown> | null }> {
  const res = await getPool('systeem').query(
    `SELECT data FROM app.records WHERE tbl = 'users' AND id = $1 LIMIT 1`,
    [userId],
  );
  if (!res.rows[0]) {
    return { bestaat: false, data: null };
  }
  const data =
    res.rows[0].data && typeof res.rows[0].data === 'object'
      ? (res.rows[0].data as Record<string, unknown>)
      : {};
  return { bestaat: true, data };
}

async function synchroniseerGebruikerDienstenNaVertrek(
  doelUserId: string,
  opties: { trekAlleExtraDienstenIn?: boolean } = {},
): Promise<void> {
  if (!doelUserId || doelUserId.startsWith('uitnodiging:')) return;
  const { bestaat, data } = await leesSysteemGebruikerData(doelUserId);
  if (!bestaat || !data) return;
  const rol = String(data.role || '');
  if (rol === 'owner' || rol === 'admin') return;
  if (!Array.isArray(data.toegestaneDiensten) && data.connectUitnodigingGoedgekeurd !== true) {
    return;
  }

  const nogActiefRes = await getPool('systeem').query(
    `SELECT rol, toegestane_diensten
       FROM app.connect_familie_leden
      WHERE user_id = $1 AND status = 'actief'`,
    [doelUserId],
  );

  let volgendeDiensten: string[];
  if (nogActiefRes.rows.length > 0) {
    const verenigd = new Set<string>(['identity', 'connect']);
    for (const r of nogActiefRes.rows) {
      const rRol: ConnectRol = isConnectRol(r.rol) ? r.rol : 'familie';
      for (const d of normaliseerFamilieDiensten(r.toegestane_diensten, rRol)) {
        verenigd.add(d);
      }
    }
    volgendeDiensten = [...verenigd];
  } else if (opties.trekAlleExtraDienstenIn) {
    volgendeDiensten = ['identity'];
  } else {
    const huidig = Array.isArray(data.toegestaneDiensten) ? data.toegestaneDiensten : [];
    volgendeDiensten = normaliseerFamilieDiensten(huidig, 'familie', { sluitConnectIn: false });
  }

  await alsSysteem(() =>
    gebruikerVeldenZetten(doelUserId, {
      toegestaneDiensten: volgendeDiensten,
      updatedAt: Date.now(),
    }),
  );
}

async function bepaalFamilieContext(
  q: DbQueryFn,
  user: VerbindenGebruiker,
  ruimte: ConnectRuimte,
  gevraagdeEigenaarId?: string,
): Promise<FamilieContext> {
  const ledenRes = await q(
    `SELECT * FROM app.connect_familie_leden
      WHERE ruimte = $1 AND user_id = $2
      ORDER BY bijgewerkt_op DESC, aangemaakt_op DESC`,
    [ruimte, user.id],
  );
  const eigenRijen = ledenRes.rows;
  const heeftIngetrokkenOperator = eigenRijen.some(
    (r) => r.rol === 'operator' && r.status === 'ingetrokken',
  );

  const doelEigenaar = schoneTekst(gevraagdeEigenaarId, 160);
  if (doelEigenaar && doelEigenaar !== user.id) {
    const actieveVoorDoel = eigenRijen
      .filter((r) => String(r.familie_eigenaar_id) === doelEigenaar && r.status === 'actief' && isConnectRol(r.rol))
      .sort((a, b) => ROL_PRIORITEIT[b.rol as ConnectRol] - ROL_PRIORITEIT[a.rol as ConnectRol]);

    if (actieveVoorDoel.length > 0) {
      return {
        rol: actieveVoorDoel[0].rol as ConnectRol,
        familieEigenaarId: doelEigenaar,
        eigenLidRij: actieveVoorDoel[0],
        heeftIngetrokkenOperator,
      };
    }

    const ingetrokkenOperatorVoorDoel = eigenRijen.some(
      (r) => String(r.familie_eigenaar_id) === doelEigenaar && r.rol === 'operator' && r.status === 'ingetrokken',
    );
    if (ingetrokkenOperatorVoorDoel) {
      throw new ConnectFout('OPERATOR_TOEGANG_INGETROKKEN', 401);
    }

    // D5: лише активні або поставлені на паузу фізичні активи Edge Box надають ролі (втрачені 'verloren' — ні).
    const actiefRes = await q(
      `SELECT * FROM app.connect_actieven
        WHERE ruimte = $1 AND eigenaar_user_id = $2 AND status IN ('actief', 'gepauzeerd')
        ORDER BY aangemaakt_op DESC LIMIT 1`,
      [ruimte, doelEigenaar],
    );
    const actief = actiefRes.rows[0];
    if (actief) {
      if (String(actief.gastheer_user_id || '') === user.id) {
        return { rol: 'gastheer', familieEigenaarId: doelEigenaar, eigenLidRij: null, heeftIngetrokkenOperator };
      }
      if (String(actief.operator_user_id || '') === user.id) {
        return { rol: 'operator', familieEigenaarId: doelEigenaar, eigenLidRij: null, heeftIngetrokkenOperator };
      }
      if (String(actief.betaler_user_id || '') === user.id) {
        return { rol: 'sponsor', familieEigenaarId: doelEigenaar, eigenLidRij: null, heeftIngetrokkenOperator };
      }
    }

    throw new ConnectFout('FAMILIE_TOEGANG_GEWEIGERD', 403);
  }

  const eigenEigenaarRij = eigenRijen.find(
    (r) => String(r.familie_eigenaar_id) === user.id && r.rol === 'eigenaar' && r.status === 'actief',
  );
  if (eigenEigenaarRij && isPlatformBeheerder(user)) {
    return {
      rol: 'eigenaar',
      familieEigenaarId: user.id,
      eigenLidRij: eigenEigenaarRij,
      heeftIngetrokkenOperator,
    };
  }

  // D3 (BD-02-01): діяти як власник сімейного кореня (rol: 'eigenaar', familieEigenaarId = user.id) може ВИКЛЮЧНО owner або admin платформи.
  if (doelEigenaar === user.id) {
    if (!isPlatformBeheerder(user)) {
      throw new ConnectFout('FAMILIE_TOEGANG_GEWEIGERD', 403);
    }
    return {
      rol: 'eigenaar',
      familieEigenaarId: user.id,
      eigenLidRij: null,
      heeftIngetrokkenOperator,
    };
  }

  // Активна участь у родині іншого власника (familie, gastheer, sponsor, operator).
  const vreemdeActieve = eigenRijen
    .filter((r) => String(r.familie_eigenaar_id) !== user.id && r.status === 'actief' && isConnectRol(r.rol))
    .sort((a, b) => ROL_PRIORITEIT[b.rol as ConnectRol] - ROL_PRIORITEIT[a.rol as ConnectRol]);

  if (vreemdeActieve.length > 0 && !isPlatformBeheerder(user)) {
    const gekozen = vreemdeActieve[0];
    return {
      rol: gekozen.rol as ConnectRol,
      familieEigenaarId: String(gekozen.familie_eigenaar_id),
      eigenLidRij: gekozen,
      heeftIngetrokkenOperator,
    };
  }

  // Призначення у фізичному активі іншого власника (лише status IN ('actief', 'gepauzeerd'), D5).
  if (!isPlatformBeheerder(user)) {
    const actiefRes = await q(
      `SELECT * FROM app.connect_actieven
        WHERE ruimte = $1 AND eigenaar_user_id <> $2 AND status IN ('actief', 'gepauzeerd')
        ORDER BY aangemaakt_op DESC LIMIT 1`,
      [ruimte, user.id],
    );
    const actief = actiefRes.rows[0];
    if (actief) {
      const eigId = String(actief.eigenaar_user_id);
      if (String(actief.gastheer_user_id || '') === user.id) {
        return { rol: 'gastheer', familieEigenaarId: eigId, eigenLidRij: null, heeftIngetrokkenOperator };
      }
      if (String(actief.operator_user_id || '') === user.id) {
        return { rol: 'operator', familieEigenaarId: eigId, eigenLidRij: null, heeftIngetrokkenOperator };
      }
      if (String(actief.betaler_user_id || '') === user.id) {
        return { rol: 'sponsor', familieEigenaarId: eigId, eigenLidRij: null, heeftIngetrokkenOperator };
      }
    }
  }

  if (
    !isPlatformBeheerder(user) &&
    eigenRijen.length > 0 &&
    eigenRijen.every((r) => r.rol === 'operator' && r.status === 'ingetrokken')
  ) {
    throw new ConnectFout('OPERATOR_TOEGANG_INGETROKKEN', 401);
  }

  if (!isPlatformBeheerder(user)) {
    throw new ConnectFout('FAMILIE_TOEGANG_GEWEIGERD', 403);
  }

  return {
    rol: 'eigenaar',
    familieEigenaarId: user.id,
    eigenLidRij: null,
    heeftIngetrokkenOperator,
  };
}

function berekenQuotaBalansSha256(pools: readonly Record<string, unknown>[]): string {
  const canoniek = [...pools]
    .map((p) => ({
      periodeSleutel: String(p.periode_sleutel || ''),
      limietBytes: String(p.limiet_bytes ?? '0'),
      gereserveerdBytes: String(p.gereserveerd_bytes ?? '0'),
      verbruiktBytes: String(p.verbruikt_bytes ?? '0'),
    }))
    .sort((a, b) => a.periodeSleutel.localeCompare(b.periodeSleutel));
  return sha256Hex(JSON.stringify(canoniek));
}

function bouwQuotaWeergave(
  poolRij: Record<string, unknown> | undefined,
  leasesRijen: readonly Record<string, unknown>[],
  wanGemetenBytes?: number,
) {
  if (!poolRij) {
    return {
      quotaStatus: 'geen_gegevens' as const,
      quota: null,
    };
  }
  const limiet = Math.max(0, Number(poolRij.limiet_bytes ?? 0));
  const gereserveerd = Math.max(0, Number(poolRij.gereserveerd_bytes ?? 0));
  const verbruikt = Math.max(0, Number(poolRij.verbruikt_bytes ?? 0));
  const beschikbaar = Math.max(0, limiet - gereserveerd - verbruikt);
  const nuMs = Date.now();
  let bevrorenLeaseBytes = 0;
  for (const l of leasesRijen) {
    const st = String(l.status || '');
    const verlopen = l.verloopt_op ? new Date(String(l.verloopt_op)).getTime() <= nuMs : false;
    if (st === 'bevroren' || (st === 'actief' && verlopen)) {
      const lb = Math.max(0, Number(l.lease_bytes ?? 0));
      const vb = Math.max(0, Number(l.verbruikt_bytes ?? 0));
      bevrorenLeaseBytes += Math.max(0, lb - vb);
    }
  }
  const quotaStatus = beschikbaar === 0 ? ('uitgeput' as const) : ('beschikbaar' as const);
  const balansSha256 = berekenQuotaBalansSha256([poolRij]);
  const drieLagen = rekenVerkeerDrieLagen(verbruikt, wanGemetenBytes);
  return {
    quotaStatus,
    quota: {
      poolId: String(poolRij.id),
      periodeSleutel: String(poolRij.periode_sleutel),
      periodeStart: naarIso(poolRij.periode_start),
      periodeEind: naarIso(poolRij.periode_eind),
      limietBytes: limiet,
      gereserveerdBytes: gereserveerd,
      verbruiktBytes: verbruikt,
      beschikbaarBytes: beschikbaar,
      bevrorenLeaseBytes,
      klantBytes: drieLagen.klant.bytes,
      wanBytes: drieLagen.wanKnooppunt.bytes,
      ispBytes: drieLagen.providerRaming.bytes,
      limietGib: Math.round((limiet / GI_BYTES) * 10_000) / 10_000,
      gereserveerdGib: Math.round((gereserveerd / GI_BYTES) * 10_000) / 10_000,
      verbruiktGib: Math.round((verbruikt / GI_BYTES) * 10_000) / 10_000,
      beschikbaarGib: Math.round((beschikbaar / GI_BYTES) * 10_000) / 10_000,
      drieLagen,
      balansSha256,
      bijgewerktOp: naarIso(poolRij.bijgewerkt_op),
    },
  };
}

function toegangVoorWeergave(rij: Record<string, unknown>) {
  const slotPoort = rij.slot_poort !== null && rij.slot_poort !== undefined ? Number(rij.slot_poort) : null;
  const metriekPoort =
    rij.metriek_poort !== null && rij.metriek_poort !== undefined ? Number(rij.metriek_poort) : null;
  const hash = String(rij.geheim_hash || '');
  const verbinding = bouwMtgVerbindingInfo(slotPoort);
  return {
    id: String(rij.id),
    userId: String(rij.user_id),
    familieEigenaarId: String(rij.familie_eigenaar_id),
    apparaatNaam: String(rij.apparaat_naam),
    motorSoort: String(rij.motor_soort || 'mtg-2.3.0'),
    geheimHashKort: hash.slice(0, 12),
    heeftGeheimEnvelop: Boolean(rij.geheim_envelop && String(rij.geheim_envelop).trim().length > 0),
    slotPoort,
    metriekPoort,
    knooppuntBereik: verbinding.knooppuntBereik,
    publiekHost: verbinding.publiekHost,
    publiekPoort: verbinding.publiekPoort,
    status: String(rij.status),
    verlooptOp: naarIso(rij.verloopt_op),
    ingetrokkenOp: naarIso(rij.ingetrokken_op),
    ingetrokkenReden: String(rij.ingetrokken_reden || ''),
    rotatieVolgnummer: Number(rij.rotatie_volgnummer ?? 1),
    sjabloonCode: String(rij.sjabloon_code || ''),
    aangemaaktOp: naarIso(rij.aangemaakt_op),
    bijgewerktOp: naarIso(rij.bijgewerkt_op),
  };
}

function lidVoorWeergave(rij: Record<string, unknown>, verbergEmail = false) {
  const spiegel = Boolean(rij.toestemming_spiegel);
  const relais = Boolean(rij.toestemming_relais);
  const betaald = Boolean(rij.toestemming_betaald);
  const rol: ConnectRol = isConnectRol(rij.rol) ? rij.rol : 'familie';
  const toegestaneDiensten: ConnectToegestaneDienst[] = normaliseerFamilieDiensten(
    rij.toegestane_diensten,
    rol,
  );
  return {
    id: String(rij.id),
    userId: String(rij.user_id),
    familieEigenaarId: String(rij.familie_eigenaar_id),
    rol,
    status: String(rij.status),
    uitnodigingEmail: verbergEmail ? '' : String(rij.uitnodiging_email || ''),
    uitnodigingVerlooptOp: naarIso(rij.uitnodiging_verloopt_op),
    toestemmingSpiegel: spiegel,
    toestemmingRelais: relais,
    toestemmingBetaald: betaald,
    toestemming: {
      spiegel,
      relais,
      betaald,
    },
    toegestaneDiensten,
    platformVergoedingBps: PLATFORM_VERGOEDING_BPS,
    lijnLimietBytes: Math.max(0, Number(rij.lijn_limiet_bytes ?? 0)),
    aangemaaktOp: naarIso(rij.aangemaakt_op),
    bijgewerktOp: naarIso(rij.bijgewerkt_op),
  };
}

function actiefVoorWeergave(rij: Record<string, unknown>) {
  return {
    id: String(rij.id),
    naam: String(rij.naam),
    serieCode: String(rij.serie_code),
    eigenaarUserId: String(rij.eigenaar_user_id),
    gastheerUserId: rij.gastheer_user_id ? String(rij.gastheer_user_id) : null,
    betalerUserId: rij.betaler_user_id ? String(rij.betaler_user_id) : null,
    operatorUserId: rij.operator_user_id ? String(rij.operator_user_id) : null,
    status: String(rij.status),
    verliesGemeldOp: naarIso(rij.verlies_gemeld_op),
    verliesReden: String(rij.verlies_reden || ''),
    aangemaaktOp: naarIso(rij.aangemaakt_op),
    bijgewerktOp: naarIso(rij.bijgewerkt_op),
  };
}

function pauzeVoorWeergave(rij: Record<string, unknown>) {
  const verlooptIso = naarIso(rij.verloopt_op_utc ?? rij.verloopt_op);
  const verlopen = verlooptIso ? Date.parse(verlooptIso) <= Date.now() : false;
  const ruwHervatIso = naarIso(rij.hervat_op_utc);
  const alHervat = ruwHervatIso ? Date.parse(ruwHervatIso) <= Date.now() : false;
  const hervatIso = ruwHervatIso ?? (verlopen ? verlooptIso : null);
  const actiefVlag = rij.actief === undefined || rij.actief === null ? true : Boolean(rij.actief);
  return {
    id: String(rij.id),
    knooppuntId: String(rij.knooppunt_id),
    gepauzeerdOpUtc: naarIso(rij.gepauzeerd_op_utc),
    hervatOpUtc: hervatIso,
    reden: String(rij.reden),
    thuisVoorrangActief: Boolean(rij.thuis_voorrang_actief),
    verlooptOpUtc: verlooptIso,
    verlopen,
    actief: actiefVlag && !alHervat && !verlopen,
    bronGebeurtenisId: String(rij.bron_gebeurtenis_id),
    aangemaaktOp: naarIso(rij.aangemaakt_op),
  };
}

function incidentVoorWeergave(rij: Record<string, unknown>) {
  const storingen = Array.isArray(rij.dienst_storingen) ? rij.dienst_storingen : [];
  return {
    id: String(rij.id),
    actiefId: String(rij.actief_id),
    titel: String(rij.titel),
    actiefVerlies: Boolean(rij.actief_verlies),
    dienstStoringen: storingen,
    dienstStoringenAantal: storingen.length,
    aangemaaktOp: naarIso(rij.aangemaakt_op),
  };
}

function poortVoorWeergave(rij: Record<string, unknown>) {
  return {
    id: String(rij.id),
    soort: String(rij.soort),
    code: String(rij.code),
    titel: String(rij.titel),
    verantwoordelijke: String(rij.verantwoordelijke || ''),
    status: String(rij.status),
    limietTekst: String(rij.limiet_tekst || ''),
    bewijsPad: String(rij.bewijs_pad || ''),
    gegevens: rij.gegevens && typeof rij.gegevens === 'object' ? rij.gegevens : {},
    aangemaaktOp: naarIso(rij.aangemaakt_op),
    bijgewerktOp: naarIso(rij.bijgewerkt_op),
  };
}

function leaseVoorWeergave(rij: Record<string, unknown>) {
  const verlooptIso = naarIso(rij.verloopt_op);
  const verlopen = verlooptIso ? Date.parse(verlooptIso) <= Date.now() : false;
  const ruwStatus = String(rij.status || 'actief');
  const effectieveStatus = ruwStatus === 'actief' && verlopen ? 'bevroren' : ruwStatus;
  return {
    id: String(rij.id),
    poolId: String(rij.pool_id),
    knooppuntId: String(rij.knooppunt_id),
    leaseSleutel: String(rij.lease_sleutel),
    leaseBytes: Math.max(0, Number(rij.lease_bytes ?? 0)),
    verbruiktBytes: Math.max(0, Number(rij.verbruikt_bytes ?? 0)),
    status: effectieveStatus,
    verlooptOp: verlooptIso,
    afgestemdOp: naarIso(rij.afgestemd_op),
    aangemaaktOp: naarIso(rij.aangemaakt_op),
  };
}

async function leesFamiliePoortenVoorwaarden(
  q: DbQueryFn,
  ruimte: ConnectRuimte,
  familieEigenaarId: string,
  isEigenaar: boolean,
): Promise<{
  rijen: Record<string, unknown>[];
  voorwaarden: ReturnType<typeof controleerConnectVoorwaarden>;
}> {
  const res = isEigenaar
    ? await q(
        `SELECT * FROM app.connect_risicos_en_poorten
          WHERE ruimte = $1 AND user_id = $2
          ORDER BY bijgewerkt_op DESC LIMIT 100`,
        [ruimte, familieEigenaarId],
      )
    : await getPool('systeem').query(
        `SELECT soort, code, titel, verantwoordelijke, status
           FROM app.connect_risicos_en_poorten
          WHERE ruimte = $1 AND user_id = $2
          ORDER BY bijgewerkt_op DESC LIMIT 100`,
        [ruimte, familieEigenaarId],
      );
  const voorwaarden = controleerConnectVoorwaarden({
    poorten: res.rows.map((r) => ({
      soort: String(r.soort),
      code: String(r.code),
      titel: String(r.titel || ''),
      verantwoordelijke: String(r.verantwoordelijke || ''),
      status: String(r.status),
    })),
  });
  return { rijen: res.rows, voorwaarden };
}

async function controleerFamilieStopPoortenEnSjabloon(
  q: DbQueryFn,
  ruimte: ConnectRuimte,
  familieEigenaarId: string,
  isEigenaar: boolean,
  sjabloonCode?: string,
): Promise<void> {
  const { rijen, voorwaarden } = await leesFamiliePoortenVoorwaarden(
    q,
    ruimte,
    familieEigenaarId,
    isEigenaar,
  );
  if (voorwaarden.geblokkeerd) {
    throw new ConnectFout(voorwaarden.foutCode || 'PILOT_GEBLOKKEERD', 409);
  }
  const schoonSjabloon = String(sjabloonCode || '').trim();
  if (schoonSjabloon) {
    const sjab = rijen.find(
      (r) => String(r.soort) === 'sjabloon' && String(r.code) === schoonSjabloon,
    );
    if (!sjab || String(sjab.status) !== 'actief') {
      throw new ConnectFout('SJABLOON_UITGESCHAKELD', 404);
    }
  }
}

async function zoekActieveKnooppuntPauze(
  q: DbQueryFn,
  ruimte: ConnectRuimte,
  familieEigenaarId: string,
): Promise<Record<string, unknown> | null> {
  const res = await q(
    `SELECT * FROM app.connect_knooppunt_pauzes
      WHERE ruimte = $1
        AND familie_eigenaar_id = $2
        AND COALESCE(actief, true) = true
        AND (hervat_op_utc IS NULL OR hervat_op_utc > now())
        AND (verloopt_op_utc IS NULL OR verloopt_op_utc > now())
      ORDER BY gepauzeerd_op_utc DESC
      LIMIT 1`,
    [ruimte, familieEigenaarId],
  );
  return res.rows[0] ?? null;
}

async function voerQuotaTransactieUit<T>(
  userId: string,
  ruimte: ConnectRuimte,
  rol: ConnectRol,
  fn: (q: DbQueryFn) => Promise<T>,
): Promise<T> {
  if (rol === 'eigenaar' || rol === 'operator') {
    return inLade({ userId, ruimte }, fn);
  }
  const client = await getPool('systeem').connect();
  try {
    await client.query('BEGIN');
    const q: DbQueryFn = async (sql, params) => {
      const r = await client.query(sql, params as unknown[]);
      return { rows: r.rows as Record<string, unknown>[], rowCount: r.rowCount };
    };
    const uit = await fn(q);
    await client.query('COMMIT');
    return uit;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}

export function createVerbindenFamilieRoutes(deps: VerbindenFamilieDeps): RouterRoutes {
  const isVlagDirectAan = deps.vlagDirectAan ?? deps.vlagAan;

  async function poort(
    ctx: RouterContext,
    opties: { staNietGoedgekeurdToe?: boolean; slaVlagControleOver?: boolean } = {},
  ): Promise<{ ok: true; waarde: PoortContext } | { ok: false; res: RouterResponse }> {
    const auth = await deps.requireSession(ctx.event as unknown as Record<string, unknown>, ctx.body);
    if ('errorCode' in auth) {
      return { ok: false, res: error(auth.errorCode || 'OWNER_SESSION_REQUIRED', auth.status || 401) };
    }
    const dienst = String(auth.service || '').trim().toLowerCase();
    if (dienst && !CONNECT_TOEGESTANE_DIENSTEN.has(dienst)) {
      return { ok: false, res: error('CONNECT_DIENST_NIET_TOEGESTAAN', 403) };
    }
    const userStatus = String(auth.user?.status || '');
    if (userStatus === 'blocked' || userStatus === 'deleted') {
      return { ok: false, res: error('OWNER_ACCOUNT_BLOCKED', 403) };
    }
    if (!opties.staNietGoedgekeurdToe && userStatus !== 'approved') {
      return { ok: false, res: error('OWNER_APPROVED_SESSION_REQUIRED', 403) };
    }
    const vreemd = rejectForeignOwnerUserId(auth.user, ctx.body);
    if (vreemd) return { ok: false, res: vreemd };

    if (!opties.slaVlagControleOver && !(await deps.vlagAan(auth.user))) {
      return { ok: false, res: error('CONNECT_UIT', 404) };
    }

    return {
      ok: true,
      waarde: {
        user: auth.user,
        service: auth.service,
        body: lijfObject(ctx.body),
        ruimte: huidigeRuimte(),
        ctx,
      },
    };
  }

  function connectRoute(
    fn: (p: PoortContext) => Promise<RouterResponse>,
    opties?: { staNietGoedgekeurdToe?: boolean; slaVlagControleOver?: boolean },
  ): RouterMiddleware[] {
    return [
      async (ctx) => {
        try {
          const p = await poort(ctx, opties);
          if (!p.ok) return p.res;
          return await fn(p.waarde);
        } catch (err) {
          if (err instanceof ConnectFout) {
            return error(err.code, err.status);
          }
          if (err instanceof MtgKoppelaarFout) {
            return error(err.code, err.status);
          }
          throw err;
        }
      },
    ];
  }

  async function controleerMagFamilieBeheren(user: VerbindenGebruiker): Promise<void> {
    if (!isPlatformBeheerder(user) || !(await isVlagDirectAan(user))) {
      throw new ConnectFout('ALLEEN_BEHEERDER_MAG_UITNODIGEN', 403);
    }
  }

  async function aanvaardUitnodigingKern(p: PoortContext): Promise<RouterResponse> {
    const { user, body, ruimte } = p;
    if (heeftBetaalkaartVelden(body)) {
      return error('BETAALKAART_NIET_TOEGESTAAN', 400);
    }

    const ruweCode = schoneTekst(body.uitnodigingCode ?? body.code, 200);
    if (!ruweCode || ruweCode.length < 8) {
      if (!(await deps.vlagAan(user))) {
        return error('CONNECT_UIT', 404);
      }
      return error('UITNODIGING_CODE_ONGELDIG', 400);
    }
    const codeHash = sha256Hex(ruweCode);

    const client = await getPool('systeem').connect();
    let bijgewerktLid: Record<string, unknown>;
    try {
      await client.query('BEGIN');
      const zoek = await client.query(
        `SELECT * FROM app.connect_familie_leden
          WHERE uitnodiging_code_hash = $1
            AND ruimte = $2
            AND status = 'uitgenodigd'
            AND (uitnodiging_verloopt_op IS NULL OR uitnodiging_verloopt_op > now())
          FOR UPDATE`,
        [codeHash, ruimte],
      );
      const uitnodiging = zoek.rows[0];
      if (!uitnodiging) {
        await client.query('ROLLBACK');
        if (!(await deps.vlagAan(user))) {
          return error('CONNECT_UIT', 404);
        }
        return error('UITNODIGING_NIET_GEVONDEN_OF_VERLOPEN', 404);
      }

      const eigenaarId = String(uitnodiging.familie_eigenaar_id);
      if (!(await isVlagDirectAan({ id: eigenaarId }))) {
        await client.query('ROLLBACK');
        return error('CONNECT_UIT', 404);
      }

      // D3 (BD-02-01): запрошення дійсне лише якщо запис власника реально існує в users і належить схваленому owner або admin.
      const eigenaarRecord = await leesSysteemGebruikerData(eigenaarId);
      if (!eigenaarRecord.bestaat || !eigenaarRecord.data) {
        await client.query('ROLLBACK');
        return error('ALLEEN_BEHEERDER_MAG_UITNODIGEN', 403);
      }
      const eigStatus = String(eigenaarRecord.data.status || '');
      const eigRol = String(eigenaarRecord.data.role || '');
      if (eigStatus !== 'approved' || (eigRol !== 'owner' && eigRol !== 'admin')) {
        await client.query('ROLLBACK');
        return error('ALLEEN_BEHEERDER_MAG_UITNODIGEN', 403);
      }

      const verwachtEmail = String(uitnodiging.uitnodiging_email || '').trim().toLowerCase();
      const gebruikerEmail = String(user.email || '').trim().toLowerCase();
      if (
        verwachtEmail &&
        String(uitnodiging.user_id) !== user.id &&
        (!gebruikerEmail || verwachtEmail !== gebruikerEmail)
      ) {
        await client.query('ROLLBACK');
        return error('UITNODIGING_EMAIL_KOMT_NIET_OVEREEN', 403);
      }

      if (eigenaarId === user.id) {
        await client.query('ROLLBACK');
        return error('EIGENAAR_KAN_EIGEN_UITNODIGING_NIET_AANVAARDEN', 400);
      }

      await client.query(
        `DELETE FROM app.connect_familie_leden
          WHERE ruimte = $1 AND familie_eigenaar_id = $2 AND user_id = $3 AND rol = $4 AND id <> $5`,
        [ruimte, eigenaarId, user.id, uitnodiging.rol, uitnodiging.id],
      );

      const lidRol: ConnectRol = isConnectRol(uitnodiging.rol) ? uitnodiging.rol : 'familie';
      const genormaliseerdeDiensten = normaliseerFamilieDiensten(
        uitnodiging.toegestane_diensten,
        lidRol,
      );

      const upd = await client.query(
        `UPDATE app.connect_familie_leden
            SET user_id = $1,
                status = 'actief',
                uitnodiging_code_hash = NULL,
                platform_vergoeding_bps = 0,
                toegestane_diensten = $3::text[],
                bijgewerkt_op = now()
          WHERE id = $2
          RETURNING *`,
        [user.id, uitnodiging.id, genormaliseerdeDiensten],
      );
      bijgewerktLid = upd.rows[0];
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw err;
    } finally {
      client.release();
    }

    const lidRol: ConnectRol = isConnectRol(bijgewerktLid.rol) ? bijgewerktLid.rol : 'familie';
    const uitnodigingDiensten = normaliseerFamilieDiensten(
      bijgewerktLid.toegestane_diensten,
      lidRol,
    );
    const bestaandGebruiker = await leesSysteemGebruikerData(user.id);

    // Директива 7 + Вада №9: новий запрошений родич схвалюється з роллю 'member' та адресним переліком дозволених служб
    // (типово лише мінімальний набір Connect/ID/Hub [+Huis для господаря]), без автоматичного відкриття Пошти, Хмари, ШІ, GitHub чи CRM.
    if (user.status !== 'approved') {
      const veiligeRol = user.role === 'owner' ? 'owner' : 'member';
      const beperkt = veiligeRol !== 'owner';
      await alsSysteem(() =>
        gebruikerVeldenZetten(user.id, {
          status: 'approved',
          role: veiligeRol,
          accessLevel: 'full',
          toegestaneDiensten: beperkt ? uitnodigingDiensten : null,
          connectUitnodigingGoedgekeurd: beperkt,
          updatedAt: Date.now(),
        }),
      );
    } else if (
      !isPlatformBeheerder(user) &&
      bestaandGebruiker.data &&
      Array.isArray(bestaandGebruiker.data.toegestaneDiensten)
    ) {
      const samengevoegd = normaliseerFamilieDiensten(
        [...bestaandGebruiker.data.toegestaneDiensten, ...uitnodigingDiensten],
        lidRol,
      );
      await alsSysteem(() =>
        gebruikerVeldenZetten(user.id, {
          toegestaneDiensten: samengevoegd,
          updatedAt: Date.now(),
        }),
      );
    }

    await deps.audit(user.id, 'owner.ecosysteem.verbinden.uitnodiging.aanvaard', 'success', {
      lidId: String(bijgewerktLid.id),
      familieEigenaarId: String(bijgewerktLid.familie_eigenaar_id),
      rol: String(bijgewerktLid.rol),
      toegestaneDiensten: uitnodigingDiensten,
      platformVergoedingBps: PLATFORM_VERGOEDING_BPS,
    });

    return json({
      ok: true,
      goedgekeurd: true,
      lid: lidVoorWeergave(bijgewerktLid),
      toegestaneDiensten: uitnodigingDiensten,
      platformVergoedingBps: PLATFORM_VERGOEDING_BPS,
    });
  }

  return {
    // -------------------------------------------------------------------------
    // 1. Огляд для Connect, Hub, Huis та ID (ЧИТАННЯ БЕЗ СТВОРЕННЯ ПУЛУ Й БЕЗ РЕЗЕРВУВАННЯ!)
    // -------------------------------------------------------------------------
    'POST /api/owner/verbinden/overzicht': connectRoute(async ({ user, body, ruimte, ctx }) => {
      const periode = normaliseerPeriodeSleutel(body.periodeSleutel ?? ctx.query?.periode);
      const gedeeldePoortModus =
        typeof body.gedeeldePoortModus === 'boolean' ? body.gedeeldePoortModus : undefined;
      const motor = leesMtgCapabilities({ gedeeldePoortModus });
      const ondersteundeModulen = filterOndersteundeModulen({
        platform: process.platform,
        architectuur: process.arch,
        heeftContainerMotor: false,
        heeftMtgBinair: isMtgBinairBeschikbaar(),
      });

      const resultaat = await inLade({ userId: user.id, ruimte }, async (q) => {
        const fam = await bepaalFamilieContext(
          q,
          user,
          ruimte,
          typeof body.familieEigenaarId === 'string' ? body.familieEigenaarId : undefined,
        );
        const { rol, familieEigenaarId, eigenLidRij } = fam;

        const poolRes = await q(
          `SELECT * FROM app.connect_quota_pools
            WHERE user_id = $1 AND ruimte = $2 AND periode_sleutel = $3
            LIMIT 1`,
          [familieEigenaarId, ruimte, periode.sleutel],
        );
        const poolRij = poolRes.rows[0];

        const leasesRes = poolRij
          ? await q(
              `SELECT * FROM app.connect_knooppunt_leases
                WHERE pool_id = $1
                ORDER BY aangemaakt_op DESC LIMIT 50`,
              [poolRij.id],
            )
          : { rows: [] };

        const intervallenRes = poolRij
          ? await q(
              `SELECT * FROM app.connect_gebruik_intervallen
                WHERE pool_id = $1
                ORDER BY periode_start DESC, volgnummer DESC LIMIT 500`,
              [poolRij.id],
            )
          : { rows: [] };

        let wanGemeten: number | undefined;
        if (intervallenRes.rows.length > 0) {
          wanGemeten = intervallenRes.rows.reduce(
            (som, r) => som + Math.max(0, Number(r.rx_bytes ?? 0)) + Math.max(0, Number(r.tx_bytes ?? 0)),
            0,
          );
        }

        const { quotaStatus, quota } = bouwQuotaWeergave(poolRij, leasesRes.rows, wanGemeten);

        const { rijen: poortenRijen, voorwaarden: familieVoorwaarden } =
          await leesFamiliePoortenVoorwaarden(
            q,
            ruimte,
            familieEigenaarId,
            rol === 'eigenaar' && familieEigenaarId === user.id,
          );

        const toestemmingStand = {
          spiegel: Boolean(eigenLidRij?.toestemming_spiegel),
          relais: Boolean(eigenLidRij?.toestemming_relais),
          betaald: Boolean(eigenLidRij?.toestemming_betaald),
          platformVergoedingBps: PLATFORM_VERGOEDING_BPS,
        };

        // Спонсор бачить ВИКЛЮЧНО ліміт спонсорованої лінії та 0 % комісії платформи без пристроїв і вузлів (T03, T36).
        if (rol === 'sponsor') {
          const lijnLimietBytes = Math.max(
            0,
            Number(eigenLidRij?.lijn_limiet_bytes ?? poolRij?.limiet_bytes ?? 0),
          );
          const laatsteOp = poolRij ? naarIso(poolRij.bijgewerkt_op) : null;
          return {
            ok: true,
            rol,
            familieEigenaarId,
            periodeSleutel: periode.sleutel,
            periode,
            platformVergoedingBps: PLATFORM_VERGOEDING_BPS,
            lijnLimietBytes,
            lijnLimietGib: Math.round((lijnLimietBytes / GI_BYTES) * 10_000) / 10_000,
            motor,
            capabilities: motor,
            ondersteundeModulen: [],
            knooppuntVerbonden: Boolean(poolRij),
            knooppuntId: '',
            knooppuntGepauzeerd: false,
            thuisVoorrangActief: false,
            laatsteAfstemmingOp: laatsteOp,
            laatstAfgestemdOp: laatsteOp,
            quotaStatus,
            quota: quota
              ? {
                  periodeSleutel: quota.periodeSleutel,
                  limietBytes: lijnLimietBytes || quota.limietBytes,
                  beschikbaarBytes: quota.beschikbaarBytes,
                  limietGib: quota.limietGib,
                  beschikbaarGib: quota.beschikbaarGib,
                }
              : null,
            regioVoordeel: null,
            toestemming: toestemmingStand,
            mijnToestemming: toestemmingStand,
            toegangen: [],
            leden: eigenLidRij ? [lidVoorWeergave(eigenLidRij)] : [],
            actieven: [],
            actievePauze: null,
            pauzes: [],
            incidenten: [],
            leases: [],
            poorten: [],
            voorwaarden: familieVoorwaarden,
          };
        }

        const actievenRes = await q(
          `SELECT * FROM app.connect_actieven
            WHERE ruimte = $1 AND eigenaar_user_id = $2
            ORDER BY aangemaakt_op DESC LIMIT 50`,
          [ruimte, familieEigenaarId],
        );

        const pauzesRes = await q(
          `SELECT * FROM app.connect_knooppunt_pauzes
            WHERE ruimte = $1 AND familie_eigenaar_id = $2
            ORDER BY gepauzeerd_op_utc DESC LIMIT 50`,
          [ruimte, familieEigenaarId],
        );
        const pauzes = pauzesRes.rows.map(pauzeVoorWeergave);
        const actievePauze = pauzes.find((item) => item.actief) ?? null;

        const toegangenRes =
          rol === 'operator'
            ? { rows: [] }
            : rol === 'eigenaar'
              ? await q(
                  `SELECT * FROM app.connect_toegangen
                    WHERE ruimte = $1 AND familie_eigenaar_id = $2
                    ORDER BY aangemaakt_op DESC LIMIT 100`,
                  [ruimte, familieEigenaarId],
                )
              : await q(
                  `SELECT * FROM app.connect_toegangen
                    WHERE ruimte = $1 AND familie_eigenaar_id = $2 AND user_id = $3
                    ORDER BY aangemaakt_op DESC LIMIT 100`,
                  [ruimte, familieEigenaarId, user.id],
                );

        const toegangen = [];
        let heeftLevendMtgSlot = false;
        for (const r of toegangenRes.rows) {
          const basis = toegangVoorWeergave(r);
          if (basis.status !== 'ingetrokken' && basis.slotPoort !== null) {
            const slotOpId = await leesMtgSlotStatus(basis.id);
            const slotSt = slotOpId.bekend ? slotOpId : await leesMtgSlotStatus(basis.slotPoort);
            const eigenOpen =
              slotSt.tcpOpen && (!slotSt.bekend || slotSt.toegangId === basis.id);
            if (eigenOpen) heeftLevendMtgSlot = true;
            toegangen.push({ ...basis, slotTcpOpen: eigenOpen });
          } else {
            toegangen.push({ ...basis, slotTcpOpen: false });
          }
        }

        const heeftActiefApparaat = actievenRes.rows.some(
          (a) => a.status === 'actief' || a.status === 'gepauzeerd',
        );
        const heeftActieveLease = leasesRes.rows.some((l) => l.status === 'actief');
        const knooppuntVerbonden =
          heeftActiefApparaat || heeftLevendMtgSlot || heeftActieveLease || intervallenRes.rows.length > 0;

        const laatsteAfstemmingOp =
          naarIso(intervallenRes.rows[0]?.aangemaakt_op) ??
          naarIso(leasesRes.rows[0]?.afgestemd_op) ??
          (poolRij ? naarIso(poolRij.bijgewerkt_op) : null);

        const regioVoordeel = aggregeerRegioVoordeel(
          intervallenRes.rows.map((r) => ({
            regioCode: String(r.regio_code || 'ONBEKEND'),
            knooppuntId: String(r.knooppunt_id || ''),
            klantBytes: Number(r.klant_bytes ?? 0),
            rxBytes: Number(r.rx_bytes ?? 0),
            txBytes: Number(r.tx_bytes ?? 0),
          })),
        );

        const primairKnooppuntId =
          actievePauze?.knooppuntId ||
          pauzes[0]?.knooppuntId ||
          (actievenRes.rows[0]?.serie_code ? String(actievenRes.rows[0].serie_code) : '') ||
          (leasesRes.rows[0]?.knooppunt_id ? String(leasesRes.rows[0].knooppunt_id) : '') ||
          (intervallenRes.rows[0]?.knooppunt_id ? String(intervallenRes.rows[0].knooppunt_id) : '');
        const knooppuntGepauzeerd = Boolean(
          actievePauze || actievenRes.rows.some((a) => a.status === 'gepauzeerd'),
        );
        const thuisVoorrangActief = Boolean(actievePauze?.thuisVoorrangActief);
        const knooppuntSamenvatting = {
          verbonden: knooppuntVerbonden,
          gepauzeerd: knooppuntGepauzeerd,
          knooppuntId: primairKnooppuntId,
          thuisVoorrangActief,
        };

        // Оператор бачить лише знеособлений операційний зріз із 0 секретів і без особистих пристроїв/пошти.
        if (rol === 'operator') {
          return {
            ok: true,
            rol,
            familieEigenaarId,
            periodeSleutel: periode.sleutel,
            periode,
            platformVergoedingBps: PLATFORM_VERGOEDING_BPS,
            lijnLimietBytes: 0,
            motor,
            capabilities: motor,
            ondersteundeModulen,
            knooppuntVerbonden,
            knooppuntId: primairKnooppuntId,
            knooppuntGepauzeerd,
            thuisVoorrangActief,
            knooppunt: knooppuntSamenvatting,
            laatsteAfstemmingOp,
            laatstAfgestemdOp: laatsteAfstemmingOp,
            quotaStatus,
            quota,
            regioVoordeel,
            toestemming: toestemmingStand,
            mijnToestemming: toestemmingStand,
            toegangen: [],
            leden: [],
            actieven: actievenRes.rows.map(actiefVoorWeergave),
            actievePauze,
            pauzes,
            incidenten: [],
            leases: leasesRes.rows.map(leaseVoorWeergave),
            poorten: [],
            voorwaarden: familieVoorwaarden,
          };
        }

        const ledenRes =
          rol === 'eigenaar'
            ? await q(
                `SELECT * FROM app.connect_familie_leden
                  WHERE ruimte = $1 AND familie_eigenaar_id = $2
                  ORDER BY aangemaakt_op ASC LIMIT 100`,
                [ruimte, familieEigenaarId],
              )
            : { rows: eigenLidRij ? [eigenLidRij] : [] };

        const incidentenRes =
          rol === 'eigenaar' || rol === 'gastheer'
            ? await q(
                `SELECT * FROM app.connect_incidenten
                  WHERE ruimte = $1
                  ORDER BY aangemaakt_op DESC LIMIT 50`,
                [ruimte],
              )
            : { rows: [] };

        const poorten =
          rol === 'eigenaar' && familieEigenaarId === user.id
            ? poortenRijen.map(poortVoorWeergave)
            : [];

        return {
          ok: true,
          rol,
          familieEigenaarId,
          periodeSleutel: periode.sleutel,
          periode,
          platformVergoedingBps: PLATFORM_VERGOEDING_BPS,
          lijnLimietBytes: Math.max(0, Number(eigenLidRij?.lijn_limiet_bytes ?? 0)),
          motor,
          capabilities: motor,
          ondersteundeModulen,
          knooppuntVerbonden,
          knooppuntId: primairKnooppuntId,
          knooppuntGepauzeerd,
          thuisVoorrangActief,
          knooppunt: knooppuntSamenvatting,
          laatsteAfstemmingOp,
          laatstAfgestemdOp: laatsteAfstemmingOp,
          quotaStatus,
          quota,
          regioVoordeel,
          toestemming: toestemmingStand,
          mijnToestemming: toestemmingStand,
          toegangen,
          leden: ledenRes.rows.map((r) => lidVoorWeergave(r, rol !== 'eigenaar')),
          actieven: rol === 'eigenaar' || rol === 'gastheer' ? actievenRes.rows.map(actiefVoorWeergave) : [],
          actievePauze,
          pauzes,
          incidenten: incidentenRes.rows.map(incidentVoorWeergave),
          leases: rol === 'eigenaar' || rol === 'gastheer' ? leasesRes.rows.map(leaseVoorWeergave) : [],
          poorten,
          voorwaarden: familieVoorwaarden,
        };
      });

      return json(resultaat);
    }),

    // -------------------------------------------------------------------------
    // 2. Родинні запрошення, прийняття, гнучкі дозволи служб, згоди та вихід (T03, T36, T58, T59, T62, Директива 7)
    // -------------------------------------------------------------------------
    'POST /api/owner/verbinden/familie/uitnodigen': connectRoute(async ({ user, body, ruimte }) => {
      await controleerMagFamilieBeheren(user);

      if (heeftBetaalkaartVelden(body)) {
        return error('BETAALKAART_NIET_TOEGESTAAN', 400);
      }
      if (body.platformVergoedingBps !== undefined && Number(body.platformVergoedingBps) !== 0) {
        return error('PLATFORM_VERGOEDING_MOET_NUL_ZIJN', 400);
      }

      const doelRolRaw = String(body.rol || 'familie').trim().toLowerCase();
      if (!isConnectRol(doelRolRaw) || doelRolRaw === 'eigenaar') {
        return error('FAMILIE_ROL_ONGELDIG', 400);
      }
      const doelRol: ConnectRol = doelRolRaw;
      const uitnodigingEmail = schoneTekst(body.email ?? body.uitnodigingEmail, 254).toLowerCase();
      if (uitnodigingEmail && !/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(uitnodigingEmail)) {
        return error('UITNODIGING_EMAIL_ONGELDIG', 400);
      }
      const lijnLimietBytes =
        naarNietNegatieveInt(body.lijnLimietBytes) ??
        (naarNietNegatieveInt(body.lijnLimietGib) !== null
          ? naarNietNegatieveInt(body.lijnLimietGib)! * GI_BYTES
          : 0);
      const toegestaneDiensten = normaliseerFamilieDiensten(body.toegestaneDiensten, doelRol);

      let doelUserId = schoneTekst(body.doelUserId ?? body.userId, 160);
      if (!doelUserId && uitnodigingEmail) {
        const gevonden = await getPool('systeem').query(
          `SELECT id FROM app.records
            WHERE tbl = 'users' AND lower(COALESCE(data->>'email', '')) = $1
            ORDER BY seq ASC LIMIT 1`,
          [uitnodigingEmail],
        );
        if (gevonden.rows[0]?.id) {
          doelUserId = String(gevonden.rows[0].id);
        }
      }
      if (!doelUserId) {
        doelUserId = `uitnodiging:${randomUUID()}`;
      }
      if (doelUserId === user.id) {
        return error('ZELF_UITNODIGEN_NIET_NODIG', 400);
      }

      const uitnodigingCode = `mr-conn-${randomBytes(18).toString('base64url')}`;
      const uitnodigingCodeHash = sha256Hex(uitnodigingCode);
      const geldigDagen = Math.max(1, Math.min(30, Number(body.geldigDagen) || 7));
      const verlooptOp = new Date(Date.now() + geldigDagen * 86_400_000).toISOString();

      const lidRij = await inLade({ userId: user.id, ruimte }, async (q) => {
        const fam = await bepaalFamilieContext(q, user, ruimte);
        if (fam.rol !== 'eigenaar' || fam.familieEigenaarId !== user.id) {
          throw new ConnectFout('ALLEEN_FAMILIE_EIGENAAR', 403);
        }

        await q(
          `INSERT INTO app.connect_familie_leden
            (user_id, familie_eigenaar_id, ruimte, rol, status, platform_vergoeding_bps)
           VALUES ($1, $1, $2, 'eigenaar', 'actief', 0)
           ON CONFLICT (ruimte, familie_eigenaar_id, user_id, rol) DO NOTHING`,
          [user.id, ruimte],
        );

        const ins = await q(
          `INSERT INTO app.connect_familie_leden
            (user_id, familie_eigenaar_id, ruimte, rol, status, uitnodiging_email,
             uitnodiging_code_hash, uitnodiging_verloopt_op, toestemming_spiegel,
             toestemming_relais, toestemming_betaald, platform_vergoeding_bps,
             lijn_limiet_bytes, toegestane_diensten)
           VALUES ($1, $2, $3, $4, 'uitgenodigd', $5, $6, $7, false, false, false, 0, $8, $9::text[])
           ON CONFLICT (ruimte, familie_eigenaar_id, user_id, rol)
           DO UPDATE SET
             status = 'uitgenodigd',
             uitnodiging_email = EXCLUDED.uitnodiging_email,
             uitnodiging_code_hash = EXCLUDED.uitnodiging_code_hash,
             uitnodiging_verloopt_op = EXCLUDED.uitnodiging_verloopt_op,
             platform_vergoeding_bps = 0,
             lijn_limiet_bytes = EXCLUDED.lijn_limiet_bytes,
             toegestane_diensten = EXCLUDED.toegestane_diensten,
             bijgewerkt_op = now()
           RETURNING *`,
          [
            doelUserId,
            user.id,
            ruimte,
            doelRol,
            uitnodigingEmail,
            uitnodigingCodeHash,
            verlooptOp,
            lijnLimietBytes,
            toegestaneDiensten,
          ],
        );
        return ins.rows[0];
      });

      await deps.audit(user.id, 'owner.ecosysteem.verbinden.uitnodiging.gemaakt', 'success', {
        lidId: String(lidRij.id),
        rol: doelRol,
        toegestaneDiensten,
        platformVergoedingBps: PLATFORM_VERGOEDING_BPS,
        lijnLimietBytes,
      });

      return json({
        ok: true,
        lid: lidVoorWeergave(lidRij),
        uitnodigingCode,
        verlooptOp,
        toegestaneDiensten,
        platformVergoedingBps: PLATFORM_VERGOEDING_BPS,
      });
    }),

    'POST /api/verbinden/familie/aanvaarden': connectRoute(aanvaardUitnodigingKern, {
      staNietGoedgekeurdToe: true,
      slaVlagControleOver: true,
    }),

    'POST /api/owner/verbinden/familie/aanvaarden': connectRoute(aanvaardUitnodigingKern, {
      staNietGoedgekeurdToe: true,
      slaVlagControleOver: true,
    }),

    'POST /api/owner/verbinden/familie/diensten': connectRoute(async ({ user, body, ruimte }) => {
      await controleerMagFamilieBeheren(user);

      const lidId = schoneTekst(body.lidId ?? body.id, 80);
      const lidUserId = schoneTekst(body.lidUserId ?? body.userId, 160);
      if (!UUID_RE.test(lidId) && !lidUserId) {
        return error('LID_ID_VEREIST', 400);
      }
      if (!Array.isArray(body.toegestaneDiensten)) {
        return error('DIENSTEN_LIJST_VEREIST', 400);
      }

      const bijgewerkt = await inLade({ userId: user.id, ruimte }, async (q) => {
        const fam = await bepaalFamilieContext(q, user, ruimte);
        if (fam.rol !== 'eigenaar' || fam.familieEigenaarId !== user.id) {
          throw new ConnectFout('ALLEEN_FAMILIE_EIGENAAR', 403);
        }

        const zoek = UUID_RE.test(lidId)
          ? await q(
              `SELECT * FROM app.connect_familie_leden
                WHERE id = $1 AND familie_eigenaar_id = $2 AND ruimte = $3
                FOR UPDATE`,
              [lidId, user.id, ruimte],
            )
          : await q(
              `SELECT * FROM app.connect_familie_leden
                WHERE user_id = $1 AND familie_eigenaar_id = $2 AND ruimte = $3
                ORDER BY bijgewerkt_op DESC LIMIT 1
                FOR UPDATE`,
              [lidUserId, user.id, ruimte],
            );
        const doelRij = zoek.rows[0];
        if (!doelRij) {
          throw new ConnectFout('LID_NIET_GEVONDEN', 404);
        }
        if (String(doelRij.user_id) === user.id || doelRij.rol === 'eigenaar') {
          throw new ConnectFout('EIGENAAR_DIENSTEN_ONBEPERKT', 400);
        }

        const lidRol: ConnectRol = isConnectRol(doelRij.rol) ? doelRij.rol : 'familie';
        const nieuweDiensten = normaliseerFamilieDiensten(body.toegestaneDiensten, lidRol);

        const upd = await q(
          `UPDATE app.connect_familie_leden
              SET toegestane_diensten = $4::text[],
                  bijgewerkt_op = now()
            WHERE familie_eigenaar_id = $1 AND ruimte = $2 AND user_id = $3
            RETURNING *`,
          [user.id, ruimte, String(doelRij.user_id), nieuweDiensten],
        );
        const hoofdRij =
          upd.rows.find((r) => String(r.id) === String(doelRij.id)) ?? upd.rows[0] ?? doelRij;
        return { rij: hoofdRij, doelUserId: String(doelRij.user_id), nieuweDiensten };
      });

      if (!bijgewerkt.doelUserId.startsWith('uitnodiging:')) {
        const doelRecord = await leesSysteemGebruikerData(bijgewerkt.doelUserId);
        if (doelRecord.bestaat && doelRecord.data) {
          const doelRol = String(doelRecord.data.role || '');
          if (
            doelRol !== 'owner' &&
            doelRol !== 'admin' &&
            (doelRecord.data.connectUitnodigingGoedgekeurd === true ||
              Array.isArray(doelRecord.data.toegestaneDiensten) ||
              body.pasDirectToeOpAccount === true)
          ) {
            await synchroniseerGebruikerDienstenNaVertrek(bijgewerkt.doelUserId);
            // Якщо членство ще в стані 'uitgenodigd', одразу фіксуємо масив і для майбутнього входу.
            if (String(bijgewerkt.rij.status) === 'uitgenodigd') {
              await alsSysteem(() =>
                gebruikerVeldenZetten(bijgewerkt.doelUserId, {
                  toegestaneDiensten: bijgewerkt.nieuweDiensten,
                  updatedAt: Date.now(),
                }),
              );
            }
          }
        }
      }

      await deps.audit(
        user.id,
        'owner.ecosysteem.verbinden.lid.diensten_bijgewerkt',
        'success',
        {
          lidId: String(bijgewerkt.rij.id),
          lidUserId: bijgewerkt.doelUserId,
          toegestaneDiensten: bijgewerkt.nieuweDiensten,
        },
      );

      return json({
        ok: true,
        lid: lidVoorWeergave(bijgewerkt.rij),
        toegestaneDiensten: bijgewerkt.nieuweDiensten,
      });
    }),

    'POST /api/owner/verbinden/familie/lid/intrekken': connectRoute(async ({ user, body, ruimte }) => {
      await controleerMagFamilieBeheren(user);

      const lidId = schoneTekst(body.lidId ?? body.id, 80);
      const lidUserIdInvoer = schoneTekst(body.lidUserId ?? body.userId, 160);
      if (!UUID_RE.test(lidId) && !lidUserIdInvoer) {
        return error('LID_ID_VEREIST', 400);
      }

      const uitkomst = await inLade({ userId: user.id, ruimte }, async (q) => {
        const fam = await bepaalFamilieContext(q, user, ruimte);
        if (fam.rol !== 'eigenaar' || fam.familieEigenaarId !== user.id) {
          throw new ConnectFout('ALLEEN_FAMILIE_EIGENAAR', 403);
        }

        const zoek = UUID_RE.test(lidId)
          ? await q(
              `SELECT * FROM app.connect_familie_leden
                WHERE id = $1 AND familie_eigenaar_id = $2 AND ruimte = $3
                FOR UPDATE`,
              [lidId, user.id, ruimte],
            )
          : await q(
              `SELECT * FROM app.connect_familie_leden
                WHERE user_id = $1 AND familie_eigenaar_id = $2 AND ruimte = $3
                ORDER BY bijgewerkt_op DESC LIMIT 1
                FOR UPDATE`,
              [lidUserIdInvoer, user.id, ruimte],
            );
        const doelRij = zoek.rows[0];
        if (!doelRij) {
          throw new ConnectFout('LID_NIET_GEVONDEN', 404);
        }
        const doelUserId = String(doelRij.user_id);
        if (doelUserId === user.id || doelRij.rol === 'eigenaar') {
          throw new ConnectFout('EIGENAAR_KAN_ZICHZELF_NIET_INTREKKEN', 400);
        }

        const ledenUpd = await q(
          `UPDATE app.connect_familie_leden
              SET status = 'ingetrokken',
                  uitnodiging_code_hash = NULL,
                  toestemming_spiegel = false,
                  toestemming_relais = false,
                  toestemming_betaald = false,
                  bijgewerkt_op = now()
            WHERE familie_eigenaar_id = $1 AND ruimte = $2 AND user_id = $3
            RETURNING *`,
          [user.id, ruimte, doelUserId],
        );

        const toegangenUpd = await q(
          `UPDATE app.connect_toegangen
              SET status = 'ingetrokken',
                  geheim_envelop = '',
                  ingetrokken_op = COALESCE(ingetrokken_op, now()),
                  ingetrokken_reden = 'lid_ingetrokken_door_eigenaar',
                  bijgewerkt_op = now()
            WHERE familie_eigenaar_id = $1 AND ruimte = $2 AND user_id = $3 AND status <> 'ingetrokken'
            RETURNING id, slot_poort`,
          [user.id, ruimte, doelUserId],
        );

        await q(
          `UPDATE app.connect_actieven
              SET gastheer_user_id = CASE WHEN gastheer_user_id = $3 THEN NULL ELSE gastheer_user_id END,
                  betaler_user_id = CASE WHEN betaler_user_id = $3 THEN NULL ELSE betaler_user_id END,
                  operator_user_id = CASE WHEN operator_user_id = $3 THEN NULL ELSE operator_user_id END,
                  bijgewerkt_op = now()
            WHERE eigenaar_user_id = $1 AND ruimte = $2
              AND (gastheer_user_id = $3 OR betaler_user_id = $3 OR operator_user_id = $3)`,
          [user.id, ruimte, doelUserId],
        );

        return {
          doelUserId,
          ingetrokkenLeden: ledenUpd.rowCount ?? 0,
          ingetrokkenToegangen: toegangenUpd.rows,
          lid: ledenUpd.rows[0] ?? doelRij,
        };
      });

      await stopSlotenVanRijen(uitkomst.ingetrokkenToegangen);
      await synchroniseerGebruikerDienstenNaVertrek(uitkomst.doelUserId, {
        trekAlleExtraDienstenIn: body.trekAlleExtraDienstenIn === true,
      });

      await deps.audit(user.id, 'owner.ecosysteem.verbinden.lid.ingetrokken', 'success', {
        lidUserId: uitkomst.doelUserId,
        ingetrokkenLeden: uitkomst.ingetrokkenLeden,
        ingetrokkenToegangenAantal: uitkomst.ingetrokkenToegangen.length,
      });

      return json({
        ok: true,
        lid: lidVoorWeergave(uitkomst.lid),
        ingetrokkenLeden: uitkomst.ingetrokkenLeden,
        ingetrokkenToegangenAantal: uitkomst.ingetrokkenToegangen.length,
      });
    }),

    'POST /api/owner/verbinden/familie/toestemming': connectRoute(async ({ user, body, ruimte }) => {
      if (heeftBetaalkaartVelden(body)) {
        return error('BETAALKAART_NIET_TOEGESTAAN', 400);
      }
      if (body.platformVergoedingBps !== undefined && Number(body.platformVergoedingBps) !== 0) {
        return error('PLATFORM_VERGOEDING_MOET_NUL_ZIJN', 400);
      }

      const spiegel = body.spiegel === true || body.toestemmingSpiegel === true;
      const relais = body.relais === true || body.toestemmingRelais === true;
      const betaald = body.betaald === true || body.toestemmingBetaald === true;

      const rij = await inLade({ userId: user.id, ruimte }, async (q) => {
        const fam = await bepaalFamilieContext(
          q,
          user,
          ruimte,
          typeof body.familieEigenaarId === 'string' ? body.familieEigenaarId : undefined,
        );
        if (fam.eigenLidRij?.id) {
          const upd = await q(
            `UPDATE app.connect_familie_leden
                SET toestemming_spiegel = $2,
                    toestemming_relais = $3,
                    toestemming_betaald = $4,
                    platform_vergoeding_bps = 0,
                    bijgewerkt_op = now()
              WHERE id = $1 AND user_id = $5 AND ruimte = $6
              RETURNING *`,
            [fam.eigenLidRij.id, spiegel, relais, betaald, user.id, ruimte],
          );
          if (upd.rows[0]) return upd.rows[0];
        }
        const standaardDiensten = normaliseerFamilieDiensten(undefined, fam.rol);
        if (fam.familieEigenaarId !== user.id) {
          const sysUpsert = await getPool('systeem').query(
            `INSERT INTO app.connect_familie_leden
              (user_id, familie_eigenaar_id, ruimte, rol, status, toestemming_spiegel,
               toestemming_relais, toestemming_betaald, platform_vergoeding_bps, toegestane_diensten)
             VALUES ($1, $2, $3, $4, 'actief', $5, $6, $7, 0, $8::text[])
             ON CONFLICT (ruimte, familie_eigenaar_id, user_id, rol)
             DO UPDATE SET
               toestemming_spiegel = EXCLUDED.toestemming_spiegel,
               toestemming_relais = EXCLUDED.toestemming_relais,
               toestemming_betaald = EXCLUDED.toestemming_betaald,
               platform_vergoeding_bps = 0,
               bijgewerkt_op = now()
             RETURNING *`,
            [user.id, fam.familieEigenaarId, ruimte, fam.rol, spiegel, relais, betaald, standaardDiensten],
          );
          return sysUpsert.rows[0];
        }
        const upsert = await q(
          `INSERT INTO app.connect_familie_leden
            (user_id, familie_eigenaar_id, ruimte, rol, status, toestemming_spiegel,
             toestemming_relais, toestemming_betaald, platform_vergoeding_bps, toegestane_diensten)
           VALUES ($1, $2, $3, $4, 'actief', $5, $6, $7, 0, $8::text[])
           ON CONFLICT (ruimte, familie_eigenaar_id, user_id, rol)
           DO UPDATE SET
             toestemming_spiegel = EXCLUDED.toestemming_spiegel,
             toestemming_relais = EXCLUDED.toestemming_relais,
             toestemming_betaald = EXCLUDED.toestemming_betaald,
             platform_vergoeding_bps = 0,
             bijgewerkt_op = now()
           RETURNING *`,
          [user.id, fam.familieEigenaarId, ruimte, fam.rol, spiegel, relais, betaald, standaardDiensten],
        );
        return upsert.rows[0];
      });

      await deps.audit(user.id, 'owner.ecosysteem.verbinden.toestemming.bewaard', 'success', {
        spiegel,
        relais,
        betaald,
        platformVergoedingBps: PLATFORM_VERGOEDING_BPS,
      });

      return json({
        ok: true,
        toestemming: {
          spiegel: Boolean(rij.toestemming_spiegel),
          relais: Boolean(rij.toestemming_relais),
          betaald: Boolean(rij.toestemming_betaald),
          platformVergoedingBps: PLATFORM_VERGOEDING_BPS,
        },
        lid: lidVoorWeergave(rij),
      });
    }),

    'POST /api/owner/verbinden/familie/uittreden': connectRoute(async ({ user, body, ruimte }) => {
      const uitkomst = await inLade({ userId: user.id, ruimte }, async (q) => {
        const doelEigenaar = schoneTekst(body.familieEigenaarId, 160);
        const toegangenUpd = doelEigenaar
          ? await q(
              `UPDATE app.connect_toegangen
                  SET status = 'ingetrokken',
                      geheim_envelop = '',
                      ingetrokken_op = COALESCE(ingetrokken_op, now()),
                      ingetrokken_reden = 'lid_uitgetreden',
                      bijgewerkt_op = now()
                WHERE ruimte = $1 AND user_id = $2 AND familie_eigenaar_id = $3 AND status <> 'ingetrokken'
                RETURNING id, slot_poort`,
              [ruimte, user.id, doelEigenaar],
            )
          : await q(
              `UPDATE app.connect_toegangen
                  SET status = 'ingetrokken',
                      geheim_envelop = '',
                      ingetrokken_op = COALESCE(ingetrokken_op, now()),
                      ingetrokken_reden = 'lid_uitgetreden',
                      bijgewerkt_op = now()
                WHERE ruimte = $1 AND user_id = $2 AND status <> 'ingetrokken'
                RETURNING id, slot_poort`,
              [ruimte, user.id],
            );

        const ledenUpd = doelEigenaar
          ? await q(
              `UPDATE app.connect_familie_leden
                  SET status = 'uitgetreden',
                      toestemming_spiegel = false,
                      toestemming_relais = false,
                      toestemming_betaald = false,
                      bijgewerkt_op = now()
                WHERE ruimte = $1 AND user_id = $2 AND familie_eigenaar_id = $3
                RETURNING id`,
              [ruimte, user.id, doelEigenaar],
            )
          : await q(
              `UPDATE app.connect_familie_leden
                  SET status = 'uitgetreden',
                      toestemming_spiegel = false,
                      toestemming_relais = false,
                      toestemming_betaald = false,
                      bijgewerkt_op = now()
                WHERE ruimte = $1 AND user_id = $2
                RETURNING id`,
              [ruimte, user.id],
            );

        return {
          uitgetredenLeden: ledenUpd.rowCount ?? 0,
          ingetrokkenToegangen: toegangenUpd.rows,
        };
      });

      await stopSlotenVanRijen(uitkomst.ingetrokkenToegangen);
      await synchroniseerGebruikerDienstenNaVertrek(user.id);

      await deps.audit(user.id, 'owner.ecosysteem.verbinden.lid.uitgetreden', 'success', {
        uitgetredenLeden: uitkomst.uitgetredenLeden,
        ingetrokkenToegangen: uitkomst.ingetrokkenToegangen.length,
        accountBehouden: true,
      });

      return json({
        ok: true,
        status: 'uitgetreden',
        accountBehouden: true,
        ingetrokkenToegangenAantal: uitkomst.ingetrokkenToegangen.length,
        bewaartermijnen: BEWAARTERMIJNEN_CONNECT,
      });
    }),

    // -------------------------------------------------------------------------
    // 3. Поіменні транспортні доступи пристроїв і слоти mtg 2.3.0 (T05, T15, T21, T22, T62)
    // -------------------------------------------------------------------------
    'POST /api/owner/verbinden/toegang/uitgeven': connectRoute(async ({ user, body, ruimte }) => {
      const apparaatNaam = schoneTekst(body.apparaatNaam ?? body.naam, 120);
      if (!apparaatNaam) {
        return error('APPARAAT_NAAM_VEREIST', 400);
      }
      const sjabloonCode = schoneTekst(body.sjabloonCode, 80);
      if (sjabloonCode && !CODE_RE.test(sjabloonCode)) {
        return error('SJABLOON_CODE_ONGELDIG', 400);
      }
      const wilRelaisModus =
        body.relais === true || String(body.modus || '').trim().toLowerCase() === 'relais';
      const voorstelToegangId = randomUUID();
      const bezetteSni = await leesBezetteConnectSniHosts(voorstelToegangId);
      const explicieteHostNaam = schoneTekst(body.hostNaam, 120);
      if (
        explicieteHostNaam &&
        leesMtgSniRouterStatus().actief &&
        bezetteSni.has(explicieteHostNaam.toLowerCase())
      ) {
        return error('MTG_SNI_HOST_BEZET', 409);
      }
      const hostNaam = explicieteHostNaam || maakUniekeMtgSniHost(PUBLIC_DOMAIN, bezetteSni);
      const { geheim, geheimHash } = await genereerMtgGeheim(hostNaam);
      const wilSlotStarten =
        body.startSlot === true || (body.startSlot !== false && isMtgBinairBeschikbaar());

      const opgeslagen = await inLade({ userId: user.id, ruimte }, async (q) => {
        const fam = await bepaalFamilieContext(
          q,
          user,
          ruimte,
          typeof body.familieEigenaarId === 'string' ? body.familieEigenaarId : undefined,
        );

        await controleerFamilieStopPoortenEnSjabloon(
          q,
          ruimte,
          fam.familieEigenaarId,
          fam.rol === 'eigenaar' && fam.familieEigenaarId === user.id,
          sjabloonCode,
        );

        if (fam.rol === 'sponsor' || fam.rol === 'operator') {
          throw new ConnectFout('ROL_MAG_GEEN_APPARAAT_UITGEVEN', 403);
        }

        // D7: режим транзитної ретрансляції вимагає явної добровільної згоди toestemming_relais = true (T58).
        if (wilRelaisModus && Boolean(fam.eigenLidRij?.toestemming_relais) !== true) {
          throw new ConnectFout('TOESTEMMING_RELAIS_VEREIST', 403);
        }

        const actievePauze = await zoekActieveKnooppuntPauze(q, ruimte, fam.familieEigenaarId);
        if (actievePauze) {
          throw new ConnectFout('KNOOPPUNT_GEPAUZEERD', 409);
        }

        let slotPoort: number | null =
          body.slotPoort !== undefined && body.slotPoort !== null ? Number(body.slotPoort) : null;
        let metriekPoort: number | null =
          body.metriekPoort !== undefined && body.metriekPoort !== null ? Number(body.metriekPoort) : null;

        if (slotPoort === 8091 || metriekPoort === 8091) {
          throw new ConnectFout('MTG_POORT_8091_VERBODEN', 400);
        }
        if (
          slotPoort !== null &&
          (!Number.isInteger(slotPoort) || slotPoort < MTG_SLOT_POORT_MIN || slotPoort > MTG_SLOT_POORT_MAX)
        ) {
          throw new ConnectFout('MTG_SLOT_POORT_BUITEN_BEREIK', 400);
        }
        if (
          metriekPoort !== null &&
          (!Number.isInteger(metriekPoort) ||
            metriekPoort < MTG_METRIEK_POORT_MIN ||
            metriekPoort > MTG_METRIEK_POORT_MAX)
        ) {
          throw new ConnectFout('MTG_METRIEK_POORT_BUITEN_BEREIK', 400);
        }

        if (slotPoort !== null) {
          const alBezet = await getPool('systeem').query(
            `SELECT id FROM app.connect_toegangen
              WHERE status <> 'ingetrokken' AND slot_poort = $1
              LIMIT 1`,
            [slotPoort],
          );
          if (alBezet.rows[0]) {
            throw new ConnectFout('MTG_SLOT_POORT_BEZET', 409);
          }
          if (metriekPoort === null) {
            metriekPoort = MTG_METRIEK_POORT_MIN + (slotPoort - MTG_SLOT_POORT_MIN);
          }
        } else if (wilSlotStarten) {
          const bezetRes = await getPool('systeem').query(
            `SELECT slot_poort FROM app.connect_toegangen
              WHERE status <> 'ingetrokken' AND slot_poort IS NOT NULL`,
          );
          const bezet = bezetRes.rows.map((r) => Number(r.slot_poort));
          const vrij = kiesVrijeMtgSlotPoorten(bezet);
          if (!vrij) {
            throw new ConnectFout('MTG_SLOT_POORT_BEZET', 409);
          }
          slotPoort = vrij.slotPoort;
          metriekPoort = vrij.metriekPoort;
        }

        if (wilSlotStarten) {
          const huidigePeriode = normaliseerPeriodeSleutel(body.periodeSleutel);
          if (
            await isFamilieQuotaUitgeputVoorSlot(
              q,
              fam.familieEigenaarId,
              ruimte,
              huidigePeriode.sleutel,
              slotPoort,
            )
          ) {
            throw new ConnectFout('QUOTA_BEREIKT', 409);
          }
        }

        const beginStatus = body.directActief === true ? 'actief' : 'wacht_op_bevestiging';
        const geheimEnvelop =
          heeftConnectEnvelopSleutel() || body.vereisEnvelop === true
            ? versleutelConnectSlotGeheim({
                geheim,
                toegangId: voorstelToegangId,
                familieEigenaarId: fam.familieEigenaarId,
              })
            : '';
        try {
          const ins = await q(
            `INSERT INTO app.connect_toegangen
              (user_id, familie_eigenaar_id, ruimte, apparaat_naam, motor_soort,
               geheim_hash, geheim_envelop, slot_poort, metriek_poort, status, sjabloon_code, id)
             VALUES ($1, $2, $3, $4, 'mtg-2.3.0', $5, $11, $6, $7, $8, $9, $10)
             RETURNING *`,
            [
              user.id,
              fam.familieEigenaarId,
              ruimte,
              apparaatNaam,
              geheimHash,
              slotPoort,
              metriekPoort,
              beginStatus,
              sjabloonCode,
              voorstelToegangId,
              geheimEnvelop,
            ],
          );
          return ins.rows[0];
        } catch (dbErr) {
          if ((dbErr as { code?: string })?.code === '23505') {
            throw new ConnectFout('MTG_SLOT_POORT_BEZET', 409);
          }
          throw dbErr;
        }
      });

      let slotStatus = null;
      if (wilSlotStarten && opgeslagen.slot_poort !== null && opgeslagen.slot_poort !== undefined) {
        try {
          slotStatus = await startMtgSlot({
            toegangId: String(opgeslagen.id),
            geheim,
            slotPoort: Number(opgeslagen.slot_poort),
            metriekPoort:
              opgeslagen.metriek_poort !== null && opgeslagen.metriek_poort !== undefined
                ? Number(opgeslagen.metriek_poort)
                : undefined,
          });
        } catch (startErr) {
          await inLade({ userId: user.id, ruimte }, (q) =>
            q(`DELETE FROM app.connect_toegangen WHERE id = $1`, [opgeslagen.id]),
          ).catch(() =>
            getPool('systeem')
              .query(`DELETE FROM app.connect_toegangen WHERE id = $1`, [opgeslagen.id])
              .catch(() => undefined),
          );
          await deps.audit(user.id, 'owner.ecosysteem.verbinden.toegang.uitgegeven', 'failed', {
            apparaatNaam,
            slotPoort: opgeslagen.slot_poort ?? null,
            reden: startErr instanceof MtgKoppelaarFout ? startErr.code : 'MTG_NIET_BESCHIKBAAR',
          });
          if (
            startErr instanceof MtgKoppelaarFout &&
            startErr.status >= 400 &&
            startErr.status < 500
          ) {
            return error(startErr.code, startErr.status);
          }
          return error('MTG_NIET_BESCHIKBAAR', 503);
        }
      }

      const verbinding = bouwMtgVerbindingInfo(
        opgeslagen.slot_poort !== null && opgeslagen.slot_poort !== undefined
          ? Number(opgeslagen.slot_poort)
          : null,
        geheim,
      );

      await deps.audit(user.id, 'owner.ecosysteem.verbinden.toegang.uitgegeven', 'success', {
        toegangId: String(opgeslagen.id),
        apparaatNaam,
        slotPoort: opgeslagen.slot_poort ?? null,
        knooppuntBereik: verbinding.knooppuntBereik,
        geheimHashKort: geheimHash.slice(0, 12),
        sjabloonCode: sjabloonCode || undefined,
      });

      return json({
        ok: true,
        toegang: toegangVoorWeergave(opgeslagen),
        eenmaligGeheim: geheim,
        geheim,
        slot: slotStatus,
        knooppuntBereik: verbinding.knooppuntBereik,
        tgProxyUrl: verbinding.tgProxyUrl,
        tMeProxyUrl: verbinding.tMeProxyUrl,
      });
    }),

    'POST /api/owner/verbinden/toegang/bevestigen': connectRoute(async ({ user, body, ruimte }) => {
      const toegangId = schoneTekst(body.toegangId ?? body.id, 80);
      if (!UUID_RE.test(toegangId)) {
        return error('TOEGANG_ID_ONGELDIG', 400);
      }

      const bijgewerkt = await inLade({ userId: user.id, ruimte }, async (q) => {
        const zoek = await q(
          `SELECT * FROM app.connect_toegangen WHERE id = $1 AND ruimte = $2 FOR UPDATE`,
          [toegangId, ruimte],
        );
        const rij = zoek.rows[0];
        if (!rij) throw new ConnectFout('TOEGANG_NIET_GEVONDEN', 404);
        if (rij.status === 'ingetrokken') {
          throw new ConnectFout('TOEGANG_AL_INGETROKKEN', 409);
        }
        const upd = await q(
          `UPDATE app.connect_toegangen
              SET status = 'actief', bijgewerkt_op = now()
            WHERE id = $1
            RETURNING *`,
          [toegangId],
        );
        return upd.rows[0];
      });

      await deps.audit(user.id, 'owner.ecosysteem.verbinden.toegang.bevestigd', 'success', {
        toegangId,
        apparaatNaam: String(bijgewerkt.apparaat_naam),
      });

      return json({
        ok: true,
        toegang: toegangVoorWeergave(bijgewerkt),
      });
    }),

    'POST /api/owner/verbinden/toegang/intrekken': connectRoute(async ({ user, body, ruimte }) => {
      const gedeeldePoortModus =
        typeof body.gedeeldePoortModus === 'boolean' ? body.gedeeldePoortModus : undefined;
      const motor = leesMtgCapabilities({ gedeeldePoortModus });
      if (!motor.individualRevocation) {
        return error('INDIVIDUELE_INTREKKING_NIET_ONDERSTEUND', 409);
      }

      const toegangId = schoneTekst(body.toegangId ?? body.id, 80);
      if (!UUID_RE.test(toegangId)) {
        return error('TOEGANG_ID_ONGELDIG', 400);
      }
      const reden = schoneTekst(body.reden, 300) || 'ingetrokken_door_gebruiker';

      const ingetrokken = await inLade({ userId: user.id, ruimte }, async (q) => {
        const zoek = await q(
          `SELECT * FROM app.connect_toegangen WHERE id = $1 AND ruimte = $2 FOR UPDATE`,
          [toegangId, ruimte],
        );
        const rij = zoek.rows[0];
        if (!rij) throw new ConnectFout('TOEGANG_NIET_GEVONDEN', 404);
        const upd = await q(
          `UPDATE app.connect_toegangen
              SET status = 'ingetrokken',
                  geheim_envelop = '',
                  ingetrokken_op = COALESCE(ingetrokken_op, now()),
                  ingetrokken_reden = CASE WHEN ingetrokken_reden = '' THEN $2 ELSE ingetrokken_reden END,
                  bijgewerkt_op = now()
            WHERE id = $1
            RETURNING *`,
          [toegangId, reden],
        );
        return upd.rows[0];
      });

      const gestopt = await stopSlotenVanRijen([ingetrokken]);

      await deps.audit(user.id, 'owner.ecosysteem.verbinden.toegang.ingetrokken', 'success', {
        toegangId,
        apparaatNaam: String(ingetrokken.apparaat_naam),
        slotPoort: ingetrokken.slot_poort ?? null,
        reden,
      });

      return json({
        ok: true,
        toegang: toegangVoorWeergave(ingetrokken),
        slotGestopt: gestopt > 0,
      });
    }),

    'POST /api/owner/verbinden/toegang/roteren': connectRoute(async ({ user, body, ruimte }) => {
      const toegangId = schoneTekst(body.toegangId ?? body.id, 80);
      if (!UUID_RE.test(toegangId)) {
        return error('TOEGANG_ID_ONGELDIG', 400);
      }
      if (
        poolUrl('systeem') &&
        lijstActieveMtgSloten().some((s) => s.toegangId === toegangId)
      ) {
        await spoelConnectVerkeerVoorToegangen([toegangId], {
          periodeSleutel:
            typeof body.periodeSleutel === 'string' ? body.periodeSleutel : undefined,
          audit: deps.audit,
        }).catch(() => undefined);
      }
      const bezetteSni = await leesBezetteConnectSniHosts(toegangId);
      const explicieteHostNaam = schoneTekst(body.hostNaam, 120);
      if (
        explicieteHostNaam &&
        leesMtgSniRouterStatus().actief &&
        bezetteSni.has(explicieteHostNaam.toLowerCase())
      ) {
        return error('MTG_SNI_HOST_BEZET', 409);
      }
      const hostNaam = explicieteHostNaam || maakUniekeMtgSniHost(PUBLIC_DOMAIN, bezetteSni);
      const { geheim, geheimHash } = await genereerMtgGeheim(hostNaam);
      const wilSlotStarten =
        body.startSlot === true || (body.startSlot !== false && isMtgBinairBeschikbaar());

      const { vorigeRij, geroteerd } = await inLade({ userId: user.id, ruimte }, async (q) => {
        const zoek = await q(
          `SELECT * FROM app.connect_toegangen WHERE id = $1 AND ruimte = $2 FOR UPDATE`,
          [toegangId, ruimte],
        );
        const rij = zoek.rows[0];
        if (!rij) throw new ConnectFout('TOEGANG_NIET_GEVONDEN', 404);
        if (rij.status === 'ingetrokken') {
          throw new ConnectFout('TOEGANG_AL_INGETROKKEN', 409);
        }
        const famEigenaar = String(rij.familie_eigenaar_id);
        await controleerFamilieStopPoortenEnSjabloon(
          q,
          ruimte,
          famEigenaar,
          famEigenaar === user.id,
          String(rij.sjabloon_code || ''),
        );
        const actievePauze = await zoekActieveKnooppuntPauze(q, ruimte, famEigenaar);
        if (actievePauze) {
          throw new ConnectFout('KNOOPPUNT_GEPAUZEERD', 409);
        }
        let doelSlotPoort: number | null =
          rij.slot_poort !== null && rij.slot_poort !== undefined ? Number(rij.slot_poort) : null;
        let doelMetriekPoort: number | null =
          rij.metriek_poort !== null && rij.metriek_poort !== undefined
            ? Number(rij.metriek_poort)
            : doelSlotPoort !== null
              ? MTG_METRIEK_POORT_MIN + (doelSlotPoort - MTG_SLOT_POORT_MIN)
              : null;

        if (wilSlotStarten && doelSlotPoort === null) {
          const bezetRes = await getPool('systeem').query(
            `SELECT slot_poort FROM app.connect_toegangen
              WHERE status <> 'ingetrokken' AND slot_poort IS NOT NULL`,
          );
          const bezet = bezetRes.rows.map((r) => Number(r.slot_poort));
          const vrij = kiesVrijeMtgSlotPoorten(bezet);
          if (!vrij) {
            throw new ConnectFout('MTG_SLOT_POORT_BEZET', 409);
          }
          doelSlotPoort = vrij.slotPoort;
          doelMetriekPoort = vrij.metriekPoort;
        }

        if (wilSlotStarten) {
          const huidigePeriode = normaliseerPeriodeSleutel(body.periodeSleutel);
          if (
            await isFamilieQuotaUitgeputVoorSlot(
              q,
              famEigenaar,
              ruimte,
              huidigePeriode.sleutel,
              doelSlotPoort,
            )
          ) {
            throw new ConnectFout('QUOTA_BEREIKT', 409);
          }
        }
        const geheimEnvelop =
          heeftConnectEnvelopSleutel() || body.vereisEnvelop === true
            ? versleutelConnectSlotGeheim({
                geheim,
                toegangId,
                familieEigenaarId: famEigenaar,
              })
            : '';
        try {
          const upd = await q(
            `UPDATE app.connect_toegangen
                SET geheim_hash = $2,
                    geheim_envelop = $3,
                    slot_poort = $4,
                    metriek_poort = $5,
                    rotatie_volgnummer = rotatie_volgnummer + 1,
                    bijgewerkt_op = now()
              WHERE id = $1
              RETURNING *`,
            [toegangId, geheimHash, geheimEnvelop, doelSlotPoort, doelMetriekPoort],
          );
          return { vorigeRij: rij, geroteerd: upd.rows[0] };
        } catch (dbErr) {
          if ((dbErr as { code?: string })?.code === '23505') {
            throw new ConnectFout('MTG_SLOT_POORT_BEZET', 409);
          }
          throw dbErr;
        }
      });

      let slotStatus = null;
      if (wilSlotStarten && geroteerd.slot_poort !== null && geroteerd.slot_poort !== undefined) {
        try {
          vergeetConnectVerkeerSlot(toegangId);
          slotStatus = await startMtgSlot({
            toegangId,
            geheim,
            slotPoort: Number(geroteerd.slot_poort),
            metriekPoort:
              geroteerd.metriek_poort !== null && geroteerd.metriek_poort !== undefined
                ? Number(geroteerd.metriek_poort)
                : undefined,
          });
        } catch (startErr) {
          await inLade({ userId: user.id, ruimte }, (q) =>
            q(
              `UPDATE app.connect_toegangen
                  SET geheim_hash = $2,
                      geheim_envelop = $3,
                      rotatie_volgnummer = $4,
                      slot_poort = $5,
                      metriek_poort = $6,
                      bijgewerkt_op = now()
                WHERE id = $1`,
              [
                toegangId,
                vorigeRij.geheim_hash,
                String(vorigeRij.geheim_envelop || ''),
                vorigeRij.rotatie_volgnummer,
                vorigeRij.slot_poort ?? null,
                vorigeRij.metriek_poort ?? null,
              ],
            ),
          ).catch(() => undefined);
          if (
            startErr instanceof MtgKoppelaarFout &&
            startErr.status >= 400 &&
            startErr.status < 500
          ) {
            return error(startErr.code, startErr.status);
          }
          return error('MTG_NIET_BESCHIKBAAR', 503);
        }
      }

      const verbinding = bouwMtgVerbindingInfo(
        geroteerd.slot_poort !== null && geroteerd.slot_poort !== undefined
          ? Number(geroteerd.slot_poort)
          : null,
        geheim,
      );

      await deps.audit(user.id, 'owner.ecosysteem.verbinden.toegang.geroteerd', 'success', {
        toegangId,
        apparaatNaam: String(geroteerd.apparaat_naam),
        rotatieVolgnummer: Number(geroteerd.rotatie_volgnummer),
        geheimHashKort: geheimHash.slice(0, 12),
      });

      return json({
        ok: true,
        toegang: toegangVoorWeergave(geroteerd),
        eenmaligGeheim: geheim,
        geheim,
        slot: slotStatus,
        knooppuntBereik: verbinding.knooppuntBereik,
        tgProxyUrl: verbinding.tgProxyUrl,
        tMeProxyUrl: verbinding.tMeProxyUrl,
      });
    }),

    // -------------------------------------------------------------------------
    // 4. Спільна сімейна квота, бронювання під FOR UPDATE, частки вузлів та інтервали (T02, T13, T16, T49, T63)
    // -------------------------------------------------------------------------
    'POST /api/owner/verbinden/quota/instellen': connectRoute(async ({ user, body, ruimte }) => {
      const periode = normaliseerPeriodeSleutel(body.periodeSleutel);
      const explicieteBytes = naarNietNegatieveInt(body.limietBytes);
      const explicieteGib = naarNietNegatieveInt(body.limietGib ?? body.limietGiB);
      const limietBytes =
        explicieteBytes !== null
          ? explicieteBytes
          : explicieteGib !== null
            ? explicieteGib * GI_BYTES
            : null;
      if (limietBytes === null) {
        return error('LIMIET_BYTES_ONGELDIG', 400);
      }

      const resultaat = await inLade({ userId: user.id, ruimte }, async (q) => {
        const fam = await bepaalFamilieContext(q, user, ruimte);
        if (fam.rol !== 'eigenaar' || fam.familieEigenaarId !== user.id) {
          throw new ConnectFout('ALLEEN_FAMILIE_EIGENAAR', 403);
        }

        const bestaand = await q(
          `SELECT * FROM app.connect_quota_pools
            WHERE user_id = $1 AND ruimte = $2 AND periode_sleutel = $3
            FOR UPDATE`,
          [user.id, ruimte, periode.sleutel],
        );
        const huidigeRij = bestaand.rows[0];
        if (
          huidigeRij &&
          BigInt(limietBytes) <
            BigInt(String(huidigeRij.gereserveerd_bytes ?? '0')) +
              BigInt(String(huidigeRij.verbruikt_bytes ?? '0'))
        ) {
          throw new ConnectFout('LIMIET_ONDER_GERESERVEERD', 409);
        }

        const upsert = await q(
          `INSERT INTO app.connect_quota_pools
            (user_id, ruimte, periode_sleutel, periode_start, periode_eind, limiet_bytes)
           VALUES ($1, $2, $3, $4, $5, $6)
           ON CONFLICT (user_id, ruimte, periode_sleutel)
           DO UPDATE SET
             limiet_bytes = EXCLUDED.limiet_bytes,
             bijgewerkt_op = now()
           RETURNING *`,
          [user.id, ruimte, periode.sleutel, periode.startIso, periode.eindIso, limietBytes],
        );
        const leasesRes = await q(
          `SELECT * FROM app.connect_knooppunt_leases WHERE pool_id = $1`,
          [upsert.rows[0].id],
        );
        return bouwQuotaWeergave(upsert.rows[0], leasesRes.rows);
      });

      await deps.audit(user.id, 'owner.ecosysteem.verbinden.quota.ingesteld', 'success', {
        periodeSleutel: periode.sleutel,
        limietBytes,
      });

      if (resultaat.quota && resultaat.quota.verbruiktBytes >= resultaat.quota.limietBytes) {
        await stopFamilieSlotenBijBereikteLimiet(
          ruimte,
          user.id,
          deps.audit,
          user.id,
          periode.sleutel,
          resultaat.quota.verbruiktBytes,
          resultaat.quota.limietBytes,
        );
      }

      return json({
        ok: true,
        ...resultaat,
      });
    }),

    'POST /api/owner/verbinden/quota/reserveren': connectRoute(async ({ user, body, ruimte }) => {
      const periode = normaliseerPeriodeSleutel(body.periodeSleutel);
      const idempotencySleutel = schoneTekst(
        body.idempotencySleutel ?? body.idempotencyKey,
        120,
      );
      if (idempotencySleutel.length < 4) {
        return error('IDEMPOTENCY_SLEUTEL_ONGELDIG', 400);
      }
      const bytes =
        naarPositieveInt(body.bytes) ??
        (naarPositieveInt(body.gib) !== null ? naarPositieveInt(body.gib)! * GI_BYTES : null);
      if (bytes === null) {
        return error('RESERVE_BYTES_ONGELDIG', 400);
      }
      const knooppuntId = schoneTekst(body.knooppuntId, 80);

      const fam = await inLade({ userId: user.id, ruimte }, async (q) => {
        const ctxFam = await bepaalFamilieContext(
          q,
          user,
          ruimte,
          typeof body.familieEigenaarId === 'string' ? body.familieEigenaarId : undefined,
        );
        if (ctxFam.rol === 'sponsor') {
          throw new ConnectFout('ROL_MAG_GEEN_QUOTA_RESERVEREN', 403);
        }
        const zichtbaar = await q(
          `SELECT id FROM app.connect_quota_pools
            WHERE user_id = $1 AND ruimte = $2 AND periode_sleutel = $3
            LIMIT 1`,
          [ctxFam.familieEigenaarId, ruimte, periode.sleutel],
        );
        if (!zichtbaar.rows[0]) {
          throw new ConnectFout('QUOTA_POOL_NIET_GEVONDEN', 404);
        }
        return ctxFam;
      });

      const uitkomst = await voerQuotaTransactieUit(user.id, ruimte, fam.rol, async (q) => {
        const poolRes = await q(
          `SELECT * FROM app.connect_quota_pools
            WHERE user_id = $1 AND ruimte = $2 AND periode_sleutel = $3
            FOR UPDATE`,
          [fam.familieEigenaarId, ruimte, periode.sleutel],
        );
        const pool = poolRes.rows[0];
        if (!pool) {
          throw new ConnectFout('QUOTA_POOL_NIET_GEVONDEN', 404);
        }

        const alAanwezig = await q(
          `SELECT * FROM app.connect_allocaties
            WHERE pool_id = $1 AND idempotency_sleutel = $2
            LIMIT 1`,
          [pool.id, idempotencySleutel],
        );
        if (alAanwezig.rows[0]) {
          const leasesRes = await q(
            `SELECT * FROM app.connect_knooppunt_leases WHERE pool_id = $1`,
            [pool.id],
          );
          return {
            geweigerd: false as const,
            herhaald: true,
            allocatie: alAanwezig.rows[0],
            ...bouwQuotaWeergave(pool, leasesRes.rows),
          };
        }

        const limiet = BigInt(String(pool.limiet_bytes ?? '0'));
        const gereserveerd = BigInt(String(pool.gereserveerd_bytes ?? '0'));
        const verbruikt = BigInt(String(pool.verbruikt_bytes ?? '0'));
        const beschikbaar = limiet - gereserveerd - verbruikt;

        if (beschikbaar < BigInt(bytes)) {
          return {
            geweigerd: true as const,
            beschikbaarBytes: beschikbaar > 0n ? Number(beschikbaar) : 0,
          };
        }

        const insAlloc = await q(
          `INSERT INTO app.connect_allocaties
            (pool_id, user_id, ruimte, idempotency_sleutel, bytes, knooppunt_id, status)
           VALUES ($1, $2, $3, $4, $5, $6, 'bevestigd')
           ON CONFLICT (pool_id, idempotency_sleutel) DO NOTHING
           RETURNING *`,
          [pool.id, user.id, ruimte, idempotencySleutel, bytes, knooppuntId],
        );
        if (!insAlloc.rows[0]) {
          throw new ConnectFout('IDEMPOTENCY_SLEUTEL_CONFLICT', 409);
        }

        const updPool = await q(
          `UPDATE app.connect_quota_pools
              SET gereserveerd_bytes = gereserveerd_bytes + $2,
                  bijgewerkt_op = now()
            WHERE id = $1
            RETURNING *`,
          [pool.id, bytes],
        );
        const leasesRes = await q(
          `SELECT * FROM app.connect_knooppunt_leases WHERE pool_id = $1`,
          [pool.id],
        );
        return {
          geweigerd: false as const,
          herhaald: false,
          allocatie: insAlloc.rows[0],
          ...bouwQuotaWeergave(updPool.rows[0], leasesRes.rows),
        };
      });

      if (uitkomst.geweigerd) {
        await deps.audit(user.id, 'owner.ecosysteem.verbinden.quota.gereserveerd', 'denied', {
          periodeSleutel: periode.sleutel,
          gevraagdBytes: bytes,
          beschikbaarBytes: uitkomst.beschikbaarBytes,
          reden: 'QUOTA_BEREIKT',
        });
        return error('QUOTA_BEREIKT', 409);
      }

      if (!uitkomst.herhaald) {
        await deps.audit(user.id, 'owner.ecosysteem.verbinden.quota.gereserveerd', 'success', {
          periodeSleutel: periode.sleutel,
          allocatieId: String(uitkomst.allocatie.id),
          bytes,
        });
      }

      return json({
        ok: true,
        herhaald: uitkomst.herhaald,
        allocatie: {
          id: String(uitkomst.allocatie.id),
          poolId: String(uitkomst.allocatie.pool_id),
          idempotencySleutel: String(uitkomst.allocatie.idempotency_sleutel),
          bytes: Number(uitkomst.allocatie.bytes),
          knooppuntId: String(uitkomst.allocatie.knooppunt_id || ''),
          status: String(uitkomst.allocatie.status),
          aangemaaktOp: naarIso(uitkomst.allocatie.aangemaakt_op),
        },
        quotaStatus: uitkomst.quotaStatus,
        quota: uitkomst.quota,
      });
    }),

    'POST /api/owner/verbinden/quota/lease': connectRoute(async ({ user, body, ruimte }) => {
      const periode = normaliseerPeriodeSleutel(body.periodeSleutel);
      const knooppuntId = schoneTekst(body.knooppuntId, 80);
      if (!KNOOPPUNT_ID_RE.test(knooppuntId)) {
        return error('KNOOPPUNT_ID_ONGELDIG', 400);
      }
      const leaseSleutel = schoneTekst(body.leaseSleutel, 120);
      if (leaseSleutel.length < 4) {
        return error('LEASE_SLEUTEL_ONGELDIG', 400);
      }
      const leaseBytes =
        naarPositieveInt(body.leaseBytes) ??
        (naarPositieveInt(body.leaseGib) !== null ? naarPositieveInt(body.leaseGib)! * GI_BYTES : null);
      if (leaseBytes === null) {
        return error('LEASE_BYTES_ONGELDIG', 400);
      }
      const duurSeconden = Math.max(1, Math.min(86_400, Number(body.duurSeconden) || 900));
      const explicieteVerloopt = naarIso(body.verlooptOpUtc);
      const verlooptOp = explicieteVerloopt ?? new Date(Date.now() + duurSeconden * 1000).toISOString();

      const fam = await inLade({ userId: user.id, ruimte }, async (q) => {
        const ctxFam = await bepaalFamilieContext(
          q,
          user,
          ruimte,
          typeof body.familieEigenaarId === 'string' ? body.familieEigenaarId : undefined,
        );
        if (ctxFam.rol !== 'eigenaar' && ctxFam.rol !== 'gastheer' && ctxFam.rol !== 'operator') {
          throw new ConnectFout('ROL_MAG_GEEN_LEASE_AANVRAGEN', 403);
        }
        const actievePauze = await zoekActieveKnooppuntPauze(q, ruimte, ctxFam.familieEigenaarId);
        if (actievePauze) {
          throw new ConnectFout('KNOOPPUNT_GEPAUZEERD', 409);
        }
        const zichtbaar = await q(
          `SELECT id FROM app.connect_quota_pools
            WHERE user_id = $1 AND ruimte = $2 AND periode_sleutel = $3
            LIMIT 1`,
          [ctxFam.familieEigenaarId, ruimte, periode.sleutel],
        );
        if (!zichtbaar.rows[0]) throw new ConnectFout('QUOTA_POOL_NIET_GEVONDEN', 404);
        return ctxFam;
      });

      const uitkomst = await voerQuotaTransactieUit(user.id, ruimte, fam.rol, async (q) => {
        const poolRes = await q(
          `SELECT * FROM app.connect_quota_pools
            WHERE user_id = $1 AND ruimte = $2 AND periode_sleutel = $3
            FOR UPDATE`,
          [fam.familieEigenaarId, ruimte, periode.sleutel],
        );
        const pool = poolRes.rows[0];
        if (!pool) throw new ConnectFout('QUOTA_POOL_NIET_GEVONDEN', 404);

        const bestaand = await q(
          `SELECT * FROM app.connect_knooppunt_leases
            WHERE pool_id = $1 AND lease_sleutel = $2
            LIMIT 1`,
          [pool.id, leaseSleutel],
        );
        if (bestaand.rows[0]) {
          const alleLeases = await q(
            `SELECT * FROM app.connect_knooppunt_leases WHERE pool_id = $1`,
            [pool.id],
          );
          return {
            geweigerd: false as const,
            herhaald: true,
            lease: bestaand.rows[0],
            ...bouwQuotaWeergave(pool, alleLeases.rows),
          };
        }

        const beschikbaar =
          BigInt(String(pool.limiet_bytes ?? '0')) -
          BigInt(String(pool.gereserveerd_bytes ?? '0')) -
          BigInt(String(pool.verbruikt_bytes ?? '0'));

        if (beschikbaar < BigInt(leaseBytes)) {
          return { geweigerd: true as const };
        }

        const insLease = await q(
          `INSERT INTO app.connect_knooppunt_leases
            (pool_id, user_id, ruimte, knooppunt_id, lease_sleutel, lease_bytes, verbruikt_bytes, status, verloopt_op)
           VALUES ($1, $2, $3, $4, $5, $6, 0, 'actief', $7)
           ON CONFLICT (pool_id, lease_sleutel) DO NOTHING
           RETURNING *`,
          [pool.id, user.id, ruimte, knooppuntId, leaseSleutel, leaseBytes, verlooptOp],
        );
        if (!insLease.rows[0]) {
          throw new ConnectFout('LEASE_SLEUTEL_CONFLICT', 409);
        }

        const updPool = await q(
          `UPDATE app.connect_quota_pools
              SET gereserveerd_bytes = gereserveerd_bytes + $2,
                  bijgewerkt_op = now()
            WHERE id = $1
            RETURNING *`,
          [pool.id, leaseBytes],
        );
        const alleLeases = await q(
          `SELECT * FROM app.connect_knooppunt_leases WHERE pool_id = $1`,
          [pool.id],
        );
        return {
          geweigerd: false as const,
          herhaald: false,
          lease: insLease.rows[0],
          ...bouwQuotaWeergave(updPool.rows[0], alleLeases.rows),
        };
      });

      if (uitkomst.geweigerd) {
        await deps.audit(user.id, 'owner.ecosysteem.verbinden.quota.lease', 'denied', {
          knooppuntId,
          leaseBytes,
          reden: 'QUOTA_BEREIKT',
        });
        return error('QUOTA_BEREIKT', 409);
      }

      if (!uitkomst.herhaald) {
        await deps.audit(user.id, 'owner.ecosysteem.verbinden.quota.lease', 'success', {
          leaseId: String(uitkomst.lease.id),
          knooppuntId,
          leaseBytes,
        });
      }

      return json({
        ok: true,
        herhaald: uitkomst.herhaald,
        lease: leaseVoorWeergave(uitkomst.lease),
        quotaStatus: uitkomst.quotaStatus,
        quota: uitkomst.quota,
      });
    }),

    'POST /api/owner/verbinden/quota/afstemmen': connectRoute(async ({ user, body, ruimte }) => {
      const periode = normaliseerPeriodeSleutel(body.periodeSleutel);
      const leaseSleutel = schoneTekst(body.leaseSleutel, 120);
      const leaseId = schoneTekst(body.leaseId, 80);

      const fam = await inLade({ userId: user.id, ruimte }, async (q) => {
        const ctxFam = await bepaalFamilieContext(
          q,
          user,
          ruimte,
          typeof body.familieEigenaarId === 'string' ? body.familieEigenaarId : undefined,
        );
        if (ctxFam.rol !== 'eigenaar' && ctxFam.rol !== 'gastheer' && ctxFam.rol !== 'operator') {
          throw new ConnectFout('ROL_MAG_GEEN_LEASE_AFSTEMMEN', 403);
        }
        const zichtbaar = await q(
          `SELECT id FROM app.connect_quota_pools
            WHERE user_id = $1 AND ruimte = $2 AND periode_sleutel = $3
            LIMIT 1`,
          [ctxFam.familieEigenaarId, ruimte, periode.sleutel],
        );
        if (!zichtbaar.rows[0]) throw new ConnectFout('QUOTA_POOL_NIET_GEVONDEN', 404);
        return ctxFam;
      });

      if (body.bevries === true && (leaseSleutel || UUID_RE.test(leaseId))) {
        const bevroren = await voerQuotaTransactieUit(user.id, ruimte, fam.rol, async (q) => {
          const poolRes = await q(
            `SELECT * FROM app.connect_quota_pools
              WHERE user_id = $1 AND ruimte = $2 AND periode_sleutel = $3
              FOR UPDATE`,
            [fam.familieEigenaarId, ruimte, periode.sleutel],
          );
          const pool = poolRes.rows[0];
          if (!pool) throw new ConnectFout('QUOTA_POOL_NIET_GEVONDEN', 404);
          const upd = await q(
            `UPDATE app.connect_knooppunt_leases
                SET status = 'bevroren', user_id = $1
              WHERE pool_id = $2
                AND status = 'actief'
                AND (${UUID_RE.test(leaseId) ? 'id = $3' : 'lease_sleutel = $3'})
              RETURNING *`,
            [user.id, pool.id, UUID_RE.test(leaseId) ? leaseId : leaseSleutel],
          );
          if (!upd.rows[0]) throw new ConnectFout('LEASE_NIET_GEVONDEN', 404);
          const alleLeases = await q(
            `SELECT * FROM app.connect_knooppunt_leases WHERE pool_id = $1`,
            [pool.id],
          );
          return {
            lease: upd.rows[0],
            ...bouwQuotaWeergave(pool, alleLeases.rows),
          };
        });

        await deps.audit(user.id, 'owner.ecosysteem.verbinden.quota.afgestemd', 'success', {
          leaseId: String(bevroren.lease.id),
          status: 'bevroren',
        });

        return json({
          ok: true,
          herhaald: false,
          lease: leaseVoorWeergave(bevroren.lease),
          quotaStatus: bevroren.quotaStatus,
          quota: bevroren.quota,
        });
      }

      if (!leaseSleutel && !UUID_RE.test(leaseId)) {
        return error('LEASE_SLEUTEL_VEREIST', 400);
      }
      const verbruiktBytes =
        naarNietNegatieveInt(body.verbruiktBytes) ??
        (naarNietNegatieveInt(body.verbruiktGib) !== null
          ? naarNietNegatieveInt(body.verbruiktGib)! * GI_BYTES
          : null);
      if (verbruiktBytes === null) {
        return error('LEASE_VERBRUIKT_BYTES_ONGELDIG', 400);
      }

      const afgestemd = await voerQuotaTransactieUit(user.id, ruimte, fam.rol, async (q) => {
        const poolRes = await q(
          `SELECT * FROM app.connect_quota_pools
            WHERE user_id = $1 AND ruimte = $2 AND periode_sleutel = $3
            FOR UPDATE`,
          [fam.familieEigenaarId, ruimte, periode.sleutel],
        );
        const pool = poolRes.rows[0];
        if (!pool) throw new ConnectFout('QUOTA_POOL_NIET_GEVONDEN', 404);

        const zoekLease = UUID_RE.test(leaseId)
          ? await q(
              `SELECT * FROM app.connect_knooppunt_leases
                WHERE pool_id = $1 AND id = $2 FOR UPDATE`,
              [pool.id, leaseId],
            )
          : await q(
              `SELECT * FROM app.connect_knooppunt_leases
                WHERE pool_id = $1 AND lease_sleutel = $2 FOR UPDATE`,
              [pool.id, leaseSleutel],
            );
        const lease = zoekLease.rows[0];
        if (!lease) throw new ConnectFout('LEASE_NIET_GEVONDEN', 404);

        if (lease.status === 'afgestemd') {
          const alleLeases = await q(
            `SELECT * FROM app.connect_knooppunt_leases WHERE pool_id = $1`,
            [pool.id],
          );
          return {
            herhaald: true,
            lease,
            ...bouwQuotaWeergave(pool, alleLeases.rows),
          };
        }

        const maxLeaseBig = BigInt(String(lease.lease_bytes ?? '0'));
        const gevraagdVerbruiktBig = BigInt(verbruiktBytes);
        if (gevraagdVerbruiktBig > maxLeaseBig) {
          throw new ConnectFout('LEASE_VERBRUIK_OVERSCHRIJDT_DEEL', 409);
        }

        const alViaIntervalBig = BigInt(String(lease.verbruikt_bytes ?? '0'));
        const eindLeaseVerbruikBig =
          gevraagdVerbruiktBig > alViaIntervalBig ? gevraagdVerbruiktBig : alViaIntervalBig;
        const nogGereserveerdVanLeaseBig =
          maxLeaseBig > alViaIntervalBig ? maxLeaseBig - alViaIntervalBig : 0n;
        const extraVerbruikBijAfstemmenBig = eindLeaseVerbruikBig - alViaIntervalBig;

        const updLease = await q(
          `UPDATE app.connect_knooppunt_leases
              SET verbruikt_bytes = $2,
                  status = 'afgestemd',
                  afgestemd_op = now(),
                  user_id = $3
            WHERE id = $1
            RETURNING *`,
          [lease.id, eindLeaseVerbruikBig.toString(), user.id],
        );

        const updPool = await q(
          `UPDATE app.connect_quota_pools
              SET gereserveerd_bytes = GREATEST(0, gereserveerd_bytes - $2::bigint),
                  verbruikt_bytes = verbruikt_bytes + $3::bigint,
                  bijgewerkt_op = now()
            WHERE id = $1
            RETURNING *`,
          [pool.id, nogGereserveerdVanLeaseBig.toString(), extraVerbruikBijAfstemmenBig.toString()],
        );

        const alleLeases = await q(
          `SELECT * FROM app.connect_knooppunt_leases WHERE pool_id = $1`,
          [pool.id],
        );
        return {
          herhaald: false,
          lease: updLease.rows[0],
          ...bouwQuotaWeergave(updPool.rows[0], alleLeases.rows),
        };
      });

      if (!afgestemd.herhaald) {
        await deps.audit(user.id, 'owner.ecosysteem.verbinden.quota.afgestemd', 'success', {
          leaseId: String(afgestemd.lease.id),
          knooppuntId: String(afgestemd.lease.knooppunt_id),
          verbruiktBytes,
        });
      }

      if (afgestemd.quota && afgestemd.quota.verbruiktBytes >= afgestemd.quota.limietBytes) {
        await stopFamilieSlotenBijBereikteLimiet(
          ruimte,
          fam.familieEigenaarId,
          deps.audit,
          user.id,
          periode.sleutel,
          afgestemd.quota.verbruiktBytes,
          afgestemd.quota.limietBytes,
        );
      }

      return json({
        ok: true,
        herhaald: afgestemd.herhaald,
        lease: leaseVoorWeergave(afgestemd.lease),
        quotaStatus: afgestemd.quotaStatus,
        quota: afgestemd.quota,
      });
    }),

    'POST /api/owner/verbinden/gebruik/interval': connectRoute(async ({ user, body, ruimte }) => {
      const periode = normaliseerPeriodeSleutel(body.periodeSleutel);
      const knooppuntId = schoneTekst(body.knooppuntId ?? body.nodeId, 80);
      const bootId = schoneTekst(body.bootId, 80);
      const volgnummer = naarNietNegatieveInt(body.volgnummer ?? body.sequence);
      if (!KNOOPPUNT_ID_RE.test(knooppuntId) || !KNOOPPUNT_ID_RE.test(bootId) || volgnummer === null) {
        return error('INTERVAL_SLEUTEL_ONGELDIG', 400);
      }

      const ruwRx = naarNietNegatieveInt(body.rxBytes) ?? 0;
      const ruwTx = naarNietNegatieveInt(body.txBytes) ?? 0;
      const ruwKlant =
        naarNietNegatieveInt(body.klantBytes) ?? Math.floor((ruwRx + ruwTx) / 2);
      const ruweRegio = schoneTekst(body.regioCode, 32).toUpperCase() || 'ONBEKEND';
      const regioCode = /^[A-Z0-9_-]{2,32}$/.test(ruweRegio) ? ruweRegio : 'ONBEKEND';
      const periodeStart = naarIso(body.periodeStart) ?? periode.startIso;
      const periodeEind = naarIso(body.periodeEind) ?? new Date().toISOString();
      if (Date.parse(periodeEind) < Date.parse(periodeStart)) {
        return error('INTERVAL_PERIODE_ONGELDIG', 400);
      }

      const explicieteLeaseId = schoneTekst(body.leaseId, 80);
      const explicieteLeaseSleutel = schoneTekst(body.leaseSleutel, 120);
      if (explicieteLeaseId && !UUID_RE.test(explicieteLeaseId)) {
        return error('LEASE_ID_ONGELDIG', 400);
      }

      const fam = await inLade({ userId: user.id, ruimte }, async (q) => {
        const ctxFam = await bepaalFamilieContext(
          q,
          user,
          ruimte,
          typeof body.familieEigenaarId === 'string' ? body.familieEigenaarId : undefined,
        );
        if (ctxFam.rol === 'sponsor') {
          throw new ConnectFout('ROL_MAG_GEEN_INTERVAL_MELDEN', 403);
        }
        const zichtbaar = await q(
          `SELECT id FROM app.connect_quota_pools
            WHERE user_id = $1 AND ruimte = $2 AND periode_sleutel = $3
            LIMIT 1`,
          [ctxFam.familieEigenaarId, ruimte, periode.sleutel],
        );
        if (!zichtbaar.rows[0]) throw new ConnectFout('QUOTA_POOL_NIET_GEVONDEN', 404);
        return ctxFam;
      });

      const uitkomst = await voerQuotaTransactieUit(user.id, ruimte, fam.rol, async (q) => {
        const poolRes = await q(
          `SELECT * FROM app.connect_quota_pools
            WHERE user_id = $1 AND ruimte = $2 AND periode_sleutel = $3
            FOR UPDATE`,
          [fam.familieEigenaarId, ruimte, periode.sleutel],
        );
        const pool = poolRes.rows[0];
        if (!pool) throw new ConnectFout('QUOTA_POOL_NIET_GEVONDEN', 404);

        const reedsBestaand = await q(
          `SELECT * FROM app.connect_gebruik_intervallen
            WHERE knooppunt_id = $1 AND boot_id = $2 AND volgnummer = $3
            LIMIT 1`,
          [knooppuntId, bootId, volgnummer],
        );
        if (reedsBestaand.rows[0]) {
          const leasesRes = await q(
            `SELECT * FROM app.connect_knooppunt_leases WHERE pool_id = $1`,
            [pool.id],
          );
          return {
            herhaald: true,
            aangerekendBytes: 0,
            interval: reedsBestaand.rows[0],
            ...bouwQuotaWeergave(pool, leasesRes.rows),
          };
        }

        let deltaRx = ruwRx;
        let deltaTx = ruwTx;
        let deltaKlant = ruwKlant;
        if (body.cumulatief === true) {
          const vorigeRes = await q(
            `SELECT COALESCE(SUM(rx_bytes), 0) AS som_rx,
                    COALESCE(SUM(tx_bytes), 0) AS som_tx,
                    COALESCE(SUM(klant_bytes), 0) AS som_klant
               FROM app.connect_gebruik_intervallen
              WHERE pool_id = $1 AND knooppunt_id = $2 AND boot_id = $3 AND volgnummer < $4`,
            [pool.id, knooppuntId, bootId, volgnummer],
          );
          const somRx = Number(vorigeRes.rows[0]?.som_rx ?? 0);
          const somTx = Number(vorigeRes.rows[0]?.som_tx ?? 0);
          const somKlant = Number(vorigeRes.rows[0]?.som_klant ?? 0);
          deltaRx = ruwRx >= somRx ? ruwRx - somRx : ruwRx;
          deltaTx = ruwTx >= somTx ? ruwTx - somTx : ruwTx;
          deltaKlant = ruwKlant >= somKlant ? ruwKlant - somKlant : ruwKlant;
        }

        const aangerekendBytes = deltaKlant > 0 ? deltaKlant : deltaRx + deltaTx;

        const kandidaatLeasesRes = explicieteLeaseId
          ? await q(
              `SELECT * FROM app.connect_knooppunt_leases
                WHERE pool_id = $1 AND id = $2
                FOR UPDATE`,
              [pool.id, explicieteLeaseId],
            )
          : explicieteLeaseSleutel
            ? await q(
                `SELECT * FROM app.connect_knooppunt_leases
                  WHERE pool_id = $1 AND lease_sleutel = $2
                  FOR UPDATE`,
                [pool.id, explicieteLeaseSleutel],
              )
            : await q(
                `SELECT * FROM app.connect_knooppunt_leases
                  WHERE pool_id = $1 AND knooppunt_id = $2
                  ORDER BY aangemaakt_op ASC
                  FOR UPDATE`,
                [pool.id, knooppuntId],
              );

        if ((explicieteLeaseId || explicieteLeaseSleutel) && kandidaatLeasesRes.rows.length === 0) {
          throw new ConnectFout('LEASE_NIET_GEVONDEN', 404);
        }

        let restant = BigInt(aangerekendBytes);
        let totaalUitActieveLease = 0n;
        const leaseMutaties: Array<{ id: string; nieuwVerbruikt: bigint; nieuwGedekt: bigint }> = [];

        if (explicieteLeaseId || explicieteLeaseSleutel) {
          for (const ls of kandidaatLeasesRes.rows) {
            if (restant <= 0n) break;
            if (String(ls.status) !== 'afgestemd') continue;
            const lsVerbruikt = BigInt(String(ls.verbruikt_bytes ?? '0'));
            const lsGedekt = BigInt(String(ls.interval_gedekt_bytes ?? '0'));
            if (lsVerbruikt > lsGedekt) {
              const vrijGedekt = lsVerbruikt - lsGedekt;
              const neem = restant < vrijGedekt ? restant : vrijGedekt;
              restant -= neem;
              leaseMutaties.push({
                id: String(ls.id),
                nieuwVerbruikt: lsVerbruikt,
                nieuwGedekt: lsGedekt + neem,
              });
            }
          }
        }

        for (const ls of kandidaatLeasesRes.rows) {
          if (restant <= 0n) break;
          const st = String(ls.status);
          if (st !== 'actief' && st !== 'bevroren') continue;
          const lsMax = BigInt(String(ls.lease_bytes ?? '0'));
          const lsVerbruikt = BigInt(String(ls.verbruikt_bytes ?? '0'));
          const lsGedekt = BigInt(String(ls.interval_gedekt_bytes ?? '0'));
          if (lsMax > lsVerbruikt) {
            const vrijOpLease = lsMax - lsVerbruikt;
            const neem = restant < vrijOpLease ? restant : vrijOpLease;
            restant -= neem;
            totaalUitActieveLease += neem;
            const nieuwVerbruikt = lsVerbruikt + neem;
            const nieuwGedekt = lsGedekt + neem <= lsMax ? lsGedekt + neem : lsMax;
            leaseMutaties.push({
              id: String(ls.id),
              nieuwVerbruikt,
              nieuwGedekt,
            });
          }
        }

        const limietBig = BigInt(String(pool.limiet_bytes ?? '0'));
        const huidigGereserveerdBig = BigInt(String(pool.gereserveerd_bytes ?? '0'));
        const huidigVerbruiktBig = BigInt(String(pool.verbruikt_bytes ?? '0'));
        const nieuwGereserveerdBig =
          huidigGereserveerdBig > totaalUitActieveLease
            ? huidigGereserveerdBig - totaalUitActieveLease
            : 0n;
        const extraPoolVerbruikBig = totaalUitActieveLease + restant;
        const nieuwVerbruiktBig = huidigVerbruiktBig + extraPoolVerbruikBig;

        if (nieuwVerbruiktBig + nieuwGereserveerdBig > limietBig) {
          throw new ConnectFout('QUOTA_OVERSCHREDEN', 409);
        }

        const ins = await q(
          `INSERT INTO app.connect_gebruik_intervallen
            (pool_id, user_id, ruimte, knooppunt_id, boot_id, volgnummer,
             rx_bytes, tx_bytes, klant_bytes, regio_code, periode_start, periode_eind)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
           ON CONFLICT (knooppunt_id, boot_id, volgnummer) DO NOTHING
           RETURNING *`,
          [
            pool.id,
            user.id,
            ruimte,
            knooppuntId,
            bootId,
            volgnummer,
            deltaRx,
            deltaTx,
            deltaKlant,
            regioCode,
            periodeStart,
            periodeEind,
          ],
        );

        if (!ins.rows[0]) {
          const bestaand = await q(
            `SELECT * FROM app.connect_gebruik_intervallen
              WHERE knooppunt_id = $1 AND boot_id = $2 AND volgnummer = $3
              LIMIT 1`,
            [knooppuntId, bootId, volgnummer],
          );
          const leasesRes = await q(
            `SELECT * FROM app.connect_knooppunt_leases WHERE pool_id = $1`,
            [pool.id],
          );
          return {
            herhaald: true,
            aangerekendBytes: 0,
            interval: bestaand.rows[0] ?? null,
            ...bouwQuotaWeergave(pool, leasesRes.rows),
          };
        }

        for (const mut of leaseMutaties) {
          await q(
            `UPDATE app.connect_knooppunt_leases
                SET verbruikt_bytes = $2::bigint,
                    interval_gedekt_bytes = $3::bigint
              WHERE id = $1`,
            [mut.id, mut.nieuwVerbruikt.toString(), mut.nieuwGedekt.toString()],
          );
        }

        const updPool = await q(
          `UPDATE app.connect_quota_pools
              SET gereserveerd_bytes = $2::bigint,
                  verbruikt_bytes = $3::bigint,
                  bijgewerkt_op = now()
            WHERE id = $1
            RETURNING *`,
          [pool.id, nieuwGereserveerdBig.toString(), nieuwVerbruiktBig.toString()],
        );
        const leasesRes = await q(
          `SELECT * FROM app.connect_knooppunt_leases WHERE pool_id = $1`,
          [pool.id],
        );
        return {
          herhaald: false,
          aangerekendBytes: Number(extraPoolVerbruikBig),
          interval: ins.rows[0],
          ...bouwQuotaWeergave(updPool.rows[0], leasesRes.rows),
        };
      });

      if (!uitkomst.herhaald) {
        await deps.audit(user.id, 'owner.ecosysteem.verbinden.quota.interval', 'success', {
          knooppuntId,
          bootId,
          volgnummer,
          aangerekendBytes: uitkomst.aangerekendBytes,
        });
      }

      if (uitkomst.quota && uitkomst.quota.verbruiktBytes >= uitkomst.quota.limietBytes) {
        await stopFamilieSlotenBijBereikteLimiet(
          ruimte,
          fam.familieEigenaarId,
          deps.audit,
          user.id,
          periode.sleutel,
          uitkomst.quota.verbruiktBytes,
          uitkomst.quota.limietBytes,
        );
      }

      return json({
        ok: true,
        herhaald: uitkomst.herhaald,
        aangerekendBytes: uitkomst.aangerekendBytes,
        interval: uitkomst.interval
          ? {
              id: String(uitkomst.interval.id),
              knooppuntId: String(uitkomst.interval.knooppunt_id),
              bootId: String(uitkomst.interval.boot_id),
              volgnummer: Number(uitkomst.interval.volgnummer),
              rxBytes: Number(uitkomst.interval.rx_bytes),
              txBytes: Number(uitkomst.interval.tx_bytes),
              klantBytes: Number(uitkomst.interval.klant_bytes),
              regioCode: String(uitkomst.interval.regio_code),
            }
          : null,
        quotaStatus: uitkomst.quotaStatus,
        quota: uitkomst.quota,
      });
    }),

    // -------------------------------------------------------------------------
    // 5. Локальна пауза домашнього вузла з повторостійкою синхронізацією (T04, T08, T14)
    // -------------------------------------------------------------------------
    'POST /api/owner/verbinden/knooppunt/status': connectRoute(async ({ user, body, ruimte }) => {
      const stand = await inLade({ userId: user.id, ruimte }, async (q) => {
        const fam = await bepaalFamilieContext(
          q,
          user,
          ruimte,
          typeof body.familieEigenaarId === 'string' ? body.familieEigenaarId : undefined,
        );
        if (fam.rol === 'sponsor') {
          return {
            ok: true,
            rol: fam.rol,
            familieEigenaarId: fam.familieEigenaarId,
            gepauzeerd: false,
            knooppuntGepauzeerd: false,
            knooppuntVerbonden: false,
            knooppuntId: '',
            thuisVoorrangActief: false,
            actievePauze: null,
            pauzes: [],
          };
        }
        const pauzesRes = await q(
          `SELECT * FROM app.connect_knooppunt_pauzes
            WHERE ruimte = $1 AND familie_eigenaar_id = $2
            ORDER BY gepauzeerd_op_utc DESC LIMIT 25`,
          [ruimte, fam.familieEigenaarId],
        );
        const actievenRes = await q(
          `SELECT serie_code, status FROM app.connect_actieven
            WHERE ruimte = $1 AND eigenaar_user_id = $2
            ORDER BY aangemaakt_op DESC LIMIT 10`,
          [ruimte, fam.familieEigenaarId],
        );
        const pauzes = pauzesRes.rows.map(pauzeVoorWeergave);
        const actievePauze = pauzes.find((item) => item.actief) ?? null;
        const heeftActiefApparaat = actievenRes.rows.some(
          (a) => a.status === 'actief' || a.status === 'gepauzeerd',
        );
        const gepauzeerd = Boolean(
          actievePauze || actievenRes.rows.some((a) => a.status === 'gepauzeerd'),
        );
        const knooppuntId =
          actievePauze?.knooppuntId ||
          pauzes[0]?.knooppuntId ||
          (actievenRes.rows[0]?.serie_code ? String(actievenRes.rows[0].serie_code) : '');
        return {
          ok: true,
          rol: fam.rol,
          familieEigenaarId: fam.familieEigenaarId,
          gepauzeerd,
          knooppuntGepauzeerd: gepauzeerd,
          knooppuntVerbonden: heeftActiefApparaat,
          knooppuntId,
          thuisVoorrangActief: Boolean(actievePauze?.thuisVoorrangActief),
          actievePauze,
          pauzes,
        };
      });
      return json(stand);
    }),

    'POST /api/owner/verbinden/knooppunt/pauze': connectRoute(async ({ user, body, ruimte }) => {
      const explicieteKnooppuntId = schoneTekst(body.knooppuntId, 80);
      const knooppuntId = explicieteKnooppuntId || 'thuis-knooppunt-01';
      if (!KNOOPPUNT_ID_RE.test(knooppuntId)) {
        return error('KNOOPPUNT_ID_ONGELDIG', 400);
      }
      const explicieteBronId = schoneTekst(body.bronGebeurtenisId ?? body.eventId, 120);
      const bronGebeurtenisId = explicieteBronId || `pauze-${randomUUID()}`;
      if (bronGebeurtenisId.length < 2) {
        return error('BRON_GEBEURTENIS_ID_ONGELDIG', 400);
      }
      const reden = schoneTekst(body.reden, 300) || 'Локальна пауза домашнього вузла';
      const gepauzeerdOpUtc = naarIso(body.gepauzeerdOpUtc) ?? new Date().toISOString();
      const verlooptOpUtc = naarIso(body.verlooptOpUtc ?? body.verlooptOp);
      const alVerlopen = verlooptOpUtc ? Date.parse(verlooptOpUtc) <= Date.now() : false;
      const wilHervatten = body.hervat === true || body.actief === false;
      const hervatOpUtc = wilHervatten
        ? naarIso(body.hervatOpUtc) ?? new Date().toISOString()
        : naarIso(body.hervatOpUtc) ?? (alVerlopen ? verlooptOpUtc : null);
      const isActief = !wilHervatten && !hervatOpUtc && !alVerlopen;
      const thuisVoorrangActief = body.thuisVoorrangActief === true;

      const uitkomst = await inLade({ userId: user.id, ruimte }, async (q) => {
        const fam = await bepaalFamilieContext(
          q,
          user,
          ruimte,
          typeof body.familieEigenaarId === 'string' ? body.familieEigenaarId : undefined,
        );
        if (fam.rol !== 'eigenaar' && fam.rol !== 'gastheer' && fam.rol !== 'operator') {
          throw new ConnectFout('ALLEEN_GASTHEER_OF_EIGENAAR', 403);
        }

        if (wilHervatten && !explicieteBronId) {
          const hervatRes = await q(
            `UPDATE app.connect_knooppunt_pauzes
                SET actief = false,
                    hervat_op_utc = COALESCE(hervat_op_utc, $3)
              WHERE ruimte = $1
                AND familie_eigenaar_id = $2
                AND COALESCE(actief, true) = true
                AND (hervat_op_utc IS NULL OR hervat_op_utc > now())
                AND ($4 = '' OR knooppunt_id = $4)
              RETURNING *`,
            [ruimte, fam.familieEigenaarId, hervatOpUtc, explicieteKnooppuntId],
          );
          if (hervatRes.rows[0]) {
            return {
              herhaald: false,
              familieEigenaarId: fam.familieEigenaarId,
              pauze: hervatRes.rows[0],
            };
          }
          const alleHervatRes = await q(
            `UPDATE app.connect_knooppunt_pauzes
                SET actief = false,
                    hervat_op_utc = COALESCE(hervat_op_utc, $3)
              WHERE ruimte = $1
                AND familie_eigenaar_id = $2
                AND COALESCE(actief, true) = true
                AND (hervat_op_utc IS NULL OR hervat_op_utc > now())
              RETURNING *`,
            [ruimte, fam.familieEigenaarId, hervatOpUtc],
          );
          if (alleHervatRes.rows[0]) {
            return {
              herhaald: false,
              familieEigenaarId: fam.familieEigenaarId,
              pauze: alleHervatRes.rows[0],
            };
          }
        }

        if (wilHervatten && explicieteBronId) {
          const updBestaand = await q(
            `UPDATE app.connect_knooppunt_pauzes
                SET actief = false,
                    hervat_op_utc = COALESCE(hervat_op_utc, $3)
              WHERE knooppunt_id = $1 AND bron_gebeurtenis_id = $2
              RETURNING *`,
            [knooppuntId, explicieteBronId, hervatOpUtc],
          );
          if (updBestaand.rows[0]) {
            return {
              herhaald: false,
              familieEigenaarId: fam.familieEigenaarId,
              pauze: updBestaand.rows[0],
            };
          }
        }

        const ins = await q(
          `INSERT INTO app.connect_knooppunt_pauzes
            (user_id, familie_eigenaar_id, ruimte, knooppunt_id, actief, gepauzeerd_op_utc,
             hervat_op_utc, reden, thuis_voorrang_actief, verloopt_op_utc, bron_gebeurtenis_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
           ON CONFLICT (knooppunt_id, bron_gebeurtenis_id) DO NOTHING
           RETURNING *`,
          [
            user.id,
            fam.familieEigenaarId,
            ruimte,
            knooppuntId,
            isActief,
            gepauzeerdOpUtc,
            hervatOpUtc,
            reden,
            thuisVoorrangActief,
            verlooptOpUtc,
            bronGebeurtenisId,
          ],
        );

        if (ins.rows[0]) {
          return {
            herhaald: false,
            familieEigenaarId: fam.familieEigenaarId,
            pauze: ins.rows[0],
          };
        }

        const bestaand = await q(
          `SELECT * FROM app.connect_knooppunt_pauzes
            WHERE knooppunt_id = $1 AND bron_gebeurtenis_id = $2
            LIMIT 1`,
          [knooppuntId, bronGebeurtenisId],
        );
        const gevonden = bestaand.rows[0];
        if (!gevonden) {
          throw new ConnectFout('PAUZE_CONFLICT', 409);
        }

        if (hervatOpUtc && (!gevonden.hervat_op_utc || gevonden.actief !== false)) {
          const upd = await q(
            `UPDATE app.connect_knooppunt_pauzes
                SET actief = false,
                    hervat_op_utc = COALESCE(hervat_op_utc, $2)
              WHERE id = $1
              RETURNING *`,
            [gevonden.id, hervatOpUtc],
          );
          return {
            herhaald: false,
            familieEigenaarId: fam.familieEigenaarId,
            pauze: upd.rows[0] ?? gevonden,
          };
        }

        return {
          herhaald: true,
          familieEigenaarId: fam.familieEigenaarId,
          pauze: gevonden,
        };
      });

      let gestopteSlotenAantal = 0;
      let hersteldeSlotenAantal = 0;
      const pauzeWeergave = pauzeVoorWeergave(uitkomst.pauze);
      if (pauzeWeergave.actief) {
        const actieveToegangen = await getPool('systeem').query(
          `SELECT id, slot_poort FROM app.connect_toegangen
            WHERE ruimte = $1
              AND familie_eigenaar_id = $2
              AND status <> 'ingetrokken'
              AND slot_poort IS NOT NULL`,
          [ruimte, uitkomst.familieEigenaarId],
        );
        gestopteSlotenAantal = await stopSlotenVanRijen(actieveToegangen.rows);
      } else if (wilHervatten && isMtgBinairBeschikbaar() && heeftConnectEnvelopSleutel()) {
        const herstel = await herstelActieveConnectSlotenBijStart({
          familieEigenaarId: uitkomst.familieEigenaarId,
          ruimte,
          audit: deps.audit,
        });
        hersteldeSlotenAantal = herstel.hersteld;
      }

      if (!uitkomst.herhaald) {
        await deps.audit(user.id, 'owner.ecosysteem.verbinden.knooppunt.pauze', 'success', {
          pauzeId: String(uitkomst.pauze.id),
          knooppuntId,
          bronGebeurtenisId,
          actief: pauzeWeergave.actief,
          thuisVoorrangActief,
          verlopen: alVerlopen,
          gestopteSlotenAantal,
          hersteldeSlotenAantal,
        });
      }

      return json({
        ok: true,
        herhaald: uitkomst.herhaald,
        verlopen: alVerlopen,
        gestopteSlotenAantal,
        hersteldeSlotenAantal,
        pauze: pauzeWeergave,
      });
    }),

    // -------------------------------------------------------------------------
    // 6. Фізичні активи Edge Box та інциденти простоїв (T23, T29)
    // -------------------------------------------------------------------------
    'POST /api/owner/verbinden/actief/bewaren': connectRoute(async ({ user, body, ruimte }) => {
      const naam = schoneTekst(body.naam, 160);
      const serieCode = schoneTekst(body.serieCode, 80);
      if (naam.length < 2 || serieCode.length < 2) {
        return error('ACTIEF_GEGEVENS_ONGELDIG', 400);
      }
      const gastheerUserId = schoneTekst(body.gastheerUserId, 160) || null;
      const betalerUserId = schoneTekst(body.betalerUserId, 160) || null;
      const operatorUserId = schoneTekst(body.operatorUserId, 160) || null;
      const ruwStatus = String(body.status || 'actief').trim();
      const status = ['actief', 'gepauzeerd', 'verloren', 'ingetrokken'].includes(ruwStatus)
        ? ruwStatus
        : 'actief';

      const opgeslagen = await inLade({ userId: user.id, ruimte }, async (q) => {
        const fam = await bepaalFamilieContext(q, user, ruimte);
        if (fam.rol !== 'eigenaar' || fam.familieEigenaarId !== user.id) {
          throw new ConnectFout('ASSET_NOT_OWNER', 403);
        }
        const upsert = await q(
          `INSERT INTO app.connect_actieven
            (user_id, ruimte, naam, serie_code, eigenaar_user_id,
             gastheer_user_id, betaler_user_id, operator_user_id, status)
           VALUES ($1, $2, $3, $4, $1, $5, $6, $7, $8)
           ON CONFLICT (user_id, ruimte, serie_code)
           DO UPDATE SET
             naam = EXCLUDED.naam,
             gastheer_user_id = EXCLUDED.gastheer_user_id,
             betaler_user_id = EXCLUDED.betaler_user_id,
             operator_user_id = EXCLUDED.operator_user_id,
             status = EXCLUDED.status,
             bijgewerkt_op = now()
           RETURNING *`,
          [user.id, ruimte, naam, serieCode, gastheerUserId, betalerUserId, operatorUserId, status],
        );
        return upsert.rows[0];
      });

      await deps.audit(user.id, 'owner.ecosysteem.verbinden.actief.bewaard', 'success', {
        actiefId: String(opgeslagen.id),
        serieCode,
        gastheerUserId,
      });

      return json({
        ok: true,
        actief: actiefVoorWeergave(opgeslagen),
      });
    }),

    'POST /api/owner/verbinden/actief/verlies': connectRoute(async ({ user, body, ruimte }) => {
      const actiefId = schoneTekst(body.actiefId ?? body.id, 80);
      if (!UUID_RE.test(actiefId)) {
        return error('ACTIEF_ID_ONGELDIG', 400);
      }
      const reden = schoneTekst(body.reden ?? body.verliesReden, 400) || 'Втрата фізичного вузла';

      const bijgewerkt = await inLade({ userId: user.id, ruimte }, async (q) => {
        const zoek = await q(
          `SELECT * FROM app.connect_actieven WHERE id = $1 AND ruimte = $2 FOR UPDATE`,
          [actiefId, ruimte],
        );
        const rij = zoek.rows[0];
        if (!rij) throw new ConnectFout('ACTIEF_NIET_GEVONDEN', 404);
        if (
          String(rij.eigenaar_user_id) !== user.id &&
          String(rij.gastheer_user_id || '') !== user.id
        ) {
          throw new ConnectFout('ACTIEF_VERLIES_NIET_TOEGESTAAN', 403);
        }
        const upd = await q(
          `UPDATE app.connect_actieven
              SET status = 'verloren',
                  verlies_gemeld_op = COALESCE(verlies_gemeld_op, now()),
                  verlies_reden = $2,
                  bijgewerkt_op = now()
            WHERE id = $1
            RETURNING *`,
          [actiefId, reden],
        );
        return upd.rows[0];
      });

      await deps.audit(user.id, 'owner.ecosysteem.verbinden.actief.verlies', 'success', {
        actiefId,
        gemeldDoor: user.id,
        reden,
      });

      return json({
        ok: true,
        actief: actiefVoorWeergave(bijgewerkt),
      });
    }),

    'POST /api/owner/verbinden/actief/overdragen': connectRoute(async ({ user, body, ruimte }) => {
      const actiefId = schoneTekst(body.actiefId ?? body.id, 80);
      if (!UUID_RE.test(actiefId)) {
        return error('ACTIEF_ID_ONGELDIG', 400);
      }
      const nieuweEigenaarUserId = schoneTekst(body.nieuweEigenaarUserId, 160);

      const controle = await inLade({ userId: user.id, ruimte }, async (q) => {
        const zoek = await q(
          `SELECT * FROM app.connect_actieven WHERE id = $1 AND ruimte = $2`,
          [actiefId, ruimte],
        );
        return zoek.rows[0] ?? null;
      });

      if (!controle || String(controle.eigenaar_user_id) !== user.id) {
        const bestaatElders =
          controle !== null ||
          ((
            await getPool('systeem').query(
              `SELECT 1 FROM app.connect_actieven WHERE id = $1 AND ruimte = $2 LIMIT 1`,
              [actiefId, ruimte],
            )
          ).rowCount ?? 0) > 0;

        if (bestaatElders) {
          await deps.audit(
            user.id,
            'owner.ecosysteem.verbinden.actief.overdracht_geweigerd',
            'denied',
            {
              actiefId,
              pogingDoor: user.id,
              reden: 'ASSET_NOT_OWNER',
            },
          );
          return error('ASSET_NOT_OWNER', 403);
        }
        return error('ACTIEF_NIET_GEVONDEN', 404);
      }

      if (!nieuweEigenaarUserId) {
        return error('NIEUWE_EIGENAAR_VEREIST', 400);
      }

      // D5: під час передавання права власності іншому власникові очищаємо старі призначення попередньої родини.
      const overgedragen = await getPool('systeem').query(
        `UPDATE app.connect_actieven
            SET user_id = $2,
                eigenaar_user_id = $2,
                gastheer_user_id = NULL,
                betaler_user_id = NULL,
                operator_user_id = NULL,
                bijgewerkt_op = now()
          WHERE id = $1 AND eigenaar_user_id = $3 AND ruimte = $4
          RETURNING *`,
        [actiefId, nieuweEigenaarUserId, user.id, ruimte],
      );
      if (!overgedragen.rows[0]) {
        return error('ACTIEF_NIET_GEVONDEN', 404);
      }

      await deps.audit(user.id, 'owner.ecosysteem.verbinden.actief.bewaard', 'success', {
        actiefId,
        overgedragenNaar: nieuweEigenaarUserId,
      });

      return json({
        ok: true,
        actief: actiefVoorWeergave(overgedragen.rows[0]),
      });
    }),

    'POST /api/owner/verbinden/incident/melden': connectRoute(async ({ user, body, ruimte }) => {
      const actiefId = schoneTekst(body.actiefId, 80);
      const titel = schoneTekst(body.titel, 240);
      if (!UUID_RE.test(actiefId) || titel.length < 2) {
        return error('INCIDENT_GEGEVENS_ONGELDIG', 400);
      }
      const ruweStoringen = Array.isArray(body.dienstStoringen) ? body.dienstStoringen : [];
      const dienstStoringen = ruweStoringen.slice(0, 20).map((item, idx) => {
        const rec = lijfObject(item);
        const tekst = schoneTekst(rec.omschrijving ?? rec.reden, 240);
        return {
          volgorde: idx + 1,
          dienst: schoneTekst(rec.dienst, 40) || 'connect',
          startUtc: naarIso(rec.startUtc) ?? new Date().toISOString(),
          eindUtc: naarIso(rec.eindUtc),
          reden: tekst,
          omschrijving: tekst,
        };
      });
      const gevraagdVerlies = body.actiefVerlies === true;

      const gemeld = await inLade({ userId: user.id, ruimte }, async (q) => {
        const zoekActief = await q(
          `SELECT * FROM app.connect_actieven WHERE id = $1 AND ruimte = $2 FOR UPDATE`,
          [actiefId, ruimte],
        );
        const actief = zoekActief.rows[0];
        if (!actief) throw new ConnectFout('ACTIEF_NIET_GEVONDEN', 404);
        if (
          String(actief.eigenaar_user_id) !== user.id &&
          String(actief.gastheer_user_id || '') !== user.id
        ) {
          throw new ConnectFout('INCIDENT_MELDEN_NIET_TOEGESTAAN', 403);
        }

        const eerdereVerliezen = await q(
          `SELECT count(*)::int AS aantal
             FROM app.connect_incidenten
            WHERE actief_id = $1 AND ruimte = $2 AND actief_verlies = true`,
          [actiefId, ruimte],
        );
        const reedsVerloren =
          actief.status === 'verloren' || Number(eerdereVerliezen.rows[0]?.aantal ?? 0) > 0;
        const effectiefActiefVerlies = gevraagdVerlies && !reedsVerloren;

        if (gevraagdVerlies && actief.status !== 'verloren') {
          await q(
            `UPDATE app.connect_actieven
                SET status = 'verloren',
                    verlies_gemeld_op = COALESCE(verlies_gemeld_op, now()),
                    verlies_reden = CASE WHEN verlies_reden = '' THEN $2 ELSE verlies_reden END,
                    bijgewerkt_op = now()
              WHERE id = $1`,
            [actiefId, titel],
          );
        }

        const ins = await q(
          `INSERT INTO app.connect_incidenten
            (user_id, ruimte, actief_id, titel, actief_verlies, dienst_storingen)
           VALUES ($1, $2, $3, $4, $5, $6::jsonb)
           RETURNING *`,
          [
            user.id,
            ruimte,
            actiefId,
            titel,
            effectiefActiefVerlies,
            JSON.stringify(dienstStoringen),
          ],
        );

        return {
          incident: ins.rows[0],
          reedsAfgeschreven: gevraagdVerlies && reedsVerloren,
          actiefVerliesTelling: gevraagdVerlies || reedsVerloren ? 1 : 0,
        };
      });

      await deps.audit(user.id, 'owner.ecosysteem.verbinden.incident.gemeld', 'success', {
        incidentId: String(gemeld.incident.id),
        actiefId,
        actiefVerlies: Boolean(gemeld.incident.actief_verlies),
        dienstStoringenAantal: dienstStoringen.length,
      });

      return json({
        ok: true,
        incident: incidentVoorWeergave(gemeld.incident),
        actiefVerliesTelling: gemeld.actiefVerliesTelling,
        dienstStoringenTelling: dienstStoringen.length,
        reedsAfgeschreven: gemeld.reedsAfgeschreven,
      });
    }),

    // -------------------------------------------------------------------------
    // 7. Ворота зупинки, ризики, життєвий цикл шаблону та передача зміни оператора (T15, T18, T20, T48, T61)
    // -------------------------------------------------------------------------
    'POST /api/owner/verbinden/poort/bewaren': connectRoute(async ({ user, body, ruimte }) => {
      const soort = String(body.soort || '').trim();
      if (soort !== 'herstel_poort' && soort !== 'risico') {
        return error('POORT_SOORT_ONGELDIG', 400);
      }
      const code = schoneTekst(body.code, 80).toLowerCase();
      const titel = schoneTekst(body.titel, 240);
      if (!CODE_RE.test(code) || titel.length < 2) {
        return error('POORT_CODE_OF_TITEL_ONGELDIG', 400);
      }
      const verantwoordelijke = schoneTekst(body.verantwoordelijke, 160);
      const ruwStatus = String(body.status || 'open').trim();
      const status = ['open', 'gesloten', 'actief', 'uitgeschakeld'].includes(ruwStatus)
        ? ruwStatus
        : 'open';
      const limietTekst = schoneTekst(body.limietTekst, 300);
      const bewijsPad = schoneTekst(body.bewijsPad, 400);
      const gegevens = lijfObject(body.gegevens);

      if (soort === 'risico' && status !== 'uitgeschakeld' && status !== 'gesloten' && !verantwoordelijke) {
        await deps.audit(user.id, 'owner.ecosysteem.verbinden.poort.bewaard', 'denied', {
          soort,
          code,
          reden: 'RISK_OWNER_REQUIRED',
        });
        return error('RISK_OWNER_REQUIRED', 409);
      }

      const resultaat = await inLade({ userId: user.id, ruimte }, async (q) => {
        const fam = await bepaalFamilieContext(q, user, ruimte);
        if (fam.rol !== 'eigenaar' || fam.familieEigenaarId !== user.id) {
          throw new ConnectFout('ALLEEN_FAMILIE_EIGENAAR', 403);
        }

        const upsert = await q(
          `INSERT INTO app.connect_risicos_en_poorten
            (user_id, ruimte, soort, code, titel, verantwoordelijke, status, limiet_tekst, bewijs_pad, gegevens)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb)
           ON CONFLICT (user_id, ruimte, soort, code)
           DO UPDATE SET
             titel = EXCLUDED.titel,
             verantwoordelijke = EXCLUDED.verantwoordelijke,
             status = EXCLUDED.status,
             limiet_tekst = EXCLUDED.limiet_tekst,
             bewijs_pad = EXCLUDED.bewijs_pad,
             gegevens = EXCLUDED.gegevens,
             bijgewerkt_op = now()
           RETURNING *`,
          [
            user.id,
            ruimte,
            soort,
            code,
            titel,
            verantwoordelijke,
            status,
            limietTekst,
            bewijsPad,
            JSON.stringify(gegevens),
          ],
        );

        const alleRes = await q(
          `SELECT * FROM app.connect_risicos_en_poorten WHERE user_id = $1 AND ruimte = $2`,
          [user.id, ruimte],
        );
        const voorwaarden = controleerConnectVoorwaarden({
          poorten: alleRes.rows.map((r) => ({
            soort: String(r.soort),
            code: String(r.code),
            titel: String(r.titel),
            verantwoordelijke: String(r.verantwoordelijke || ''),
            status: String(r.status),
          })),
        });

        return {
          poort: poortVoorWeergave(upsert.rows[0]),
          voorwaarden,
        };
      });

      await deps.audit(user.id, 'owner.ecosysteem.verbinden.poort.bewaard', 'success', {
        soort,
        code,
        status,
        besluit: resultaat.voorwaarden.besluit,
      });

      return json({
        ok: true,
        ...resultaat,
      });
    }),

    'POST /api/owner/verbinden/sjabloon/levenscyclus': connectRoute(async ({ user, body, ruimte }) => {
      const actie = String(body.actie || '').trim().toLowerCase();
      if (actie !== 'installeer' && actie !== 'exporteer' && actie !== 'verwijder') {
        return error('SJABLOON_ACTIE_ONGELDIG', 400);
      }
      const sjabloonCode = schoneTekst(body.sjabloonCode ?? body.code, 80).toLowerCase();
      if (!CODE_RE.test(sjabloonCode)) {
        return error('SJABLOON_CODE_ONGELDIG', 400);
      }
      const titel = schoneTekst(body.titel, 240) || `Шаблон ${sjabloonCode}`;

      const uitkomst = await inLade({ userId: user.id, ruimte }, async (q) => {
        const fam = await bepaalFamilieContext(q, user, ruimte);
        if (fam.rol !== 'eigenaar' || fam.familieEigenaarId !== user.id) {
          throw new ConnectFout('ALLEEN_FAMILIE_EIGENAAR', 403);
        }

        if (actie === 'installeer') {
          const ins = await q(
            `INSERT INTO app.connect_risicos_en_poorten
              (user_id, ruimte, soort, code, titel, verantwoordelijke, status, gegevens)
             VALUES ($1, $2, 'sjabloon', $3, $4, $5, 'actief', $6::jsonb)
             ON CONFLICT (user_id, ruimte, soort, code)
             DO UPDATE SET
               titel = EXCLUDED.titel,
               status = 'actief',
               bijgewerkt_op = now()
             RETURNING *`,
            [
              user.id,
              ruimte,
              sjabloonCode,
              titel,
              schoneTekst(body.verantwoordelijke, 160) || user.id,
              JSON.stringify(lijfObject(body.gegevens)),
            ],
          );
          return {
            sjabloon: poortVoorWeergave(ins.rows[0]),
            exportPakket: null,
            ingetrokkenToegangen: [] as Record<string, unknown>[],
          };
        }

        if (actie === 'exporteer') {
          const sjabRes = await q(
            `SELECT * FROM app.connect_risicos_en_poorten
              WHERE user_id = $1 AND ruimte = $2 AND soort = 'sjabloon' AND code = $3
              LIMIT 1`,
            [user.id, ruimte, sjabloonCode],
          );
          const sjabRij = sjabRes.rows[0];
          if (!sjabRij) throw new ConnectFout('SJABLOON_NIET_GEVONDEN', 404);
          const toegangenRes = await q(
            `SELECT * FROM app.connect_toegangen
              WHERE familie_eigenaar_id = $1 AND ruimte = $2 AND sjabloon_code = $3
              ORDER BY aangemaakt_op ASC`,
            [user.id, ruimte, sjabloonCode],
          );
          return {
            sjabloon: poortVoorWeergave(sjabRij),
            exportPakket: {
              formaat: 'mijn-ruimte-connect-sjabloon-v1',
              geexporteerdOp: new Date().toISOString(),
              bevatGeheimen: false,
              sjabloon: poortVoorWeergave(sjabRij),
              toegangen: toegangenRes.rows.map(toegangVoorWeergave),
              bewaartermijnen: BEWAARTERMIJNEN_CONNECT,
            },
            ingetrokkenToegangen: [] as Record<string, unknown>[],
          };
        }

        const sjabUpd = await q(
          `UPDATE app.connect_risicos_en_poorten
              SET status = 'uitgeschakeld', bijgewerkt_op = now()
            WHERE user_id = $1 AND ruimte = $2 AND soort = 'sjabloon' AND code = $3
            RETURNING *`,
          [user.id, ruimte, sjabloonCode],
        );
        if (!sjabUpd.rows[0]) throw new ConnectFout('SJABLOON_NIET_GEVONDEN', 404);

        const ingetrokkenRes = await q(
          `UPDATE app.connect_toegangen
              SET status = 'ingetrokken',
                  geheim_envelop = '',
                  ingetrokken_op = COALESCE(ingetrokken_op, now()),
                  ingetrokken_reden = 'sjabloon_verwijderd',
                  bijgewerkt_op = now()
            WHERE familie_eigenaar_id = $1 AND ruimte = $2 AND sjabloon_code = $3 AND status <> 'ingetrokken'
            RETURNING id, slot_poort`,
          [user.id, ruimte, sjabloonCode],
        );

        return {
          sjabloon: poortVoorWeergave(sjabUpd.rows[0]),
          exportPakket: null,
          ingetrokkenToegangen: ingetrokkenRes.rows,
        };
      });

      await stopSlotenVanRijen(uitkomst.ingetrokkenToegangen);

      await deps.audit(user.id, 'owner.ecosysteem.verbinden.sjabloon.levenscyclus', 'success', {
        actie,
        sjabloonCode,
        ingetrokkenToegangenAantal: uitkomst.ingetrokkenToegangen.length,
      });

      return json({
        ok: true,
        actie,
        sjabloon: uitkomst.sjabloon,
        ...(uitkomst.exportPakket ? { exportPakket: uitkomst.exportPakket } : {}),
        ingetrokkenToegangenAantal: uitkomst.ingetrokkenToegangen.length,
      });
    }),

    'POST /api/owner/verbinden/operator/zicht': connectRoute(async ({ user, body, ruimte }) => {
      const zicht = await inLade({ userId: user.id, ruimte }, async (q) => {
        const eigenOperatorRijen = await q(
          `SELECT * FROM app.connect_familie_leden
            WHERE ruimte = $1 AND user_id = $2 AND rol = 'operator'
            ORDER BY bijgewerkt_op DESC`,
          [ruimte, user.id],
        );

        const fam = await bepaalFamilieContext(
          q,
          user,
          ruimte,
          typeof body.familieEigenaarId === 'string' ? body.familieEigenaarId : undefined,
        );

        if (
          fam.rol !== 'operator' &&
          eigenOperatorRijen.rows.length > 0 &&
          eigenOperatorRijen.rows.every((r) => r.status === 'ingetrokken')
        ) {
          throw new ConnectFout('OPERATOR_TOEGANG_INGETROKKEN', 401);
        }

        if (fam.rol !== 'operator' && fam.rol !== 'eigenaar') {
          throw new ConnectFout('OPERATOR_ROL_VEREIST', 403);
        }

        const poolsRes = await q(
          `SELECT periode_sleutel, limiet_bytes, gereserveerd_bytes, verbruikt_bytes, bijgewerkt_op
             FROM app.connect_quota_pools
            WHERE user_id = $1 AND ruimte = $2
            ORDER BY periode_sleutel ASC`,
          [fam.familieEigenaarId, ruimte],
        );
        const balansSha256 = berekenQuotaBalansSha256(poolsRes.rows);

        const actievenRes = await q(
          `SELECT id, serie_code, status
             FROM app.connect_actieven
            WHERE eigenaar_user_id = $1 AND ruimte = $2
            ORDER BY aangemaakt_op ASC`,
          [fam.familieEigenaarId, ruimte],
        );

        const pauzesRes = await q(
          `SELECT knooppunt_id, gepauzeerd_op_utc, hervat_op_utc, thuis_voorrang_actief, verloopt_op_utc
             FROM app.connect_knooppunt_pauzes
            WHERE familie_eigenaar_id = $1 AND ruimte = $2
            ORDER BY gepauzeerd_op_utc DESC LIMIT 25`,
          [fam.familieEigenaarId, ruimte],
        );

        return {
          ok: true,
          rol: fam.rol,
          familieEigenaarId: fam.familieEigenaarId,
          bevatGeheimen: false,
          bevatHerstelsleutels: false,
          bevatPriveBestanden: false,
          balansSha256,
          quotaPools: poolsRes.rows.map((r) => ({
            periodeSleutel: String(r.periode_sleutel),
            limietBytes: Number(r.limiet_bytes ?? 0),
            gereserveerdBytes: Number(r.gereserveerd_bytes ?? 0),
            verbruiktBytes: Number(r.verbruikt_bytes ?? 0),
            beschikbaarBytes: Math.max(
              0,
              Number(r.limiet_bytes ?? 0) -
                Number(r.gereserveerd_bytes ?? 0) -
                Number(r.verbruikt_bytes ?? 0),
            ),
            bijgewerktOp: naarIso(r.bijgewerkt_op),
          })),
          knooppuntActieven: actievenRes.rows.map((a) => ({
            id: String(a.id),
            serieCode: String(a.serie_code),
            status: String(a.status),
          })),
          knooppuntPauzes: pauzesRes.rows.map((pz) => ({
            knooppuntId: String(pz.knooppunt_id),
            gepauzeerdOpUtc: naarIso(pz.gepauzeerd_op_utc),
            hervatOpUtc: naarIso(pz.hervat_op_utc),
            thuisVoorrangActief: Boolean(pz.thuis_voorrang_actief),
          })),
        };
      });

      return json(zicht);
    }),

    'POST /api/owner/verbinden/operator/overdracht': connectRoute(async ({ user, body, ruimte }) => {
      let nieuweOperatorUserId = schoneTekst(body.nieuweOperatorUserId, 160);
      const nieuweOperatorEmail = schoneTekst(body.nieuweOperatorEmail, 254).toLowerCase();
      if (!nieuweOperatorUserId && nieuweOperatorEmail) {
        const gevonden = await getPool('systeem').query(
          `SELECT id FROM app.records
            WHERE tbl = 'users' AND lower(COALESCE(data->>'email', '')) = $1
            ORDER BY seq ASC LIMIT 1`,
          [nieuweOperatorEmail],
        );
        if (gevonden.rows[0]?.id) {
          nieuweOperatorUserId = String(gevonden.rows[0].id);
        }
      }
      if (!nieuweOperatorUserId) {
        return error('NIEUWE_OPERATOR_VEREIST', 400);
      }

      const ruweVerwachteSha =
        typeof body.verwachteBalansSha256 === 'string'
          ? body.verwachteBalansSha256.trim().toLowerCase()
          : '';
      if (!/^[0-9a-f]{64}$/.test(ruweVerwachteSha)) {
        return error('VERWACHTE_BALANS_SHA256_VEREIST', 400);
      }

      const machtiging = await inLade({ userId: user.id, ruimte }, async (q) => {
        const eigenOp = await q(
          `SELECT * FROM app.connect_familie_leden
            WHERE ruimte = $1 AND user_id = $2 AND rol = 'operator'`,
          [ruimte, user.id],
        );
        const fam = await bepaalFamilieContext(
          q,
          user,
          ruimte,
          typeof body.familieEigenaarId === 'string' ? body.familieEigenaarId : undefined,
        );
        if (
          fam.rol !== 'operator' &&
          eigenOp.rows.length > 0 &&
          eigenOp.rows.every((r) => r.status === 'ingetrokken')
        ) {
          throw new ConnectFout('OPERATOR_TOEGANG_INGETROKKEN', 401);
        }
        if (fam.rol !== 'eigenaar' && fam.rol !== 'operator') {
          throw new ConnectFout('OPERATOR_OVERDRACHT_GEWEIGERD', 403);
        }

        const poolsRes = await q(
          `SELECT periode_sleutel, limiet_bytes, gereserveerd_bytes, verbruikt_bytes
             FROM app.connect_quota_pools
            WHERE user_id = $1 AND ruimte = $2
            ORDER BY periode_sleutel ASC`,
          [fam.familieEigenaarId, ruimte],
        );
        return {
          oproeperRol: fam.rol,
          familieEigenaarId: fam.familieEigenaarId,
          balansSha256: berekenQuotaBalansSha256(poolsRes.rows),
        };
      });

      // D3: заборонено автоматично схвалювати нові/несхвалені облікові записи через /operator/overdracht!
      const kandidaatRecord = await leesSysteemGebruikerData(nieuweOperatorUserId);
      if (!kandidaatRecord.bestaat || String(kandidaatRecord.data?.status || '') !== 'approved') {
        return error('NIEUWE_OPERATOR_NIET_GOEDGEKEURD', 403);
      }

      if (machtiging.oproeperRol !== 'eigenaar') {
        const alLidRes = await getPool('systeem').query(
          `SELECT 1 FROM app.connect_familie_leden
            WHERE ruimte = $1 AND familie_eigenaar_id = $2 AND user_id = $3 AND status = 'actief'
            UNION ALL
           SELECT 1 FROM app.connect_actieven
            WHERE ruimte = $1 AND eigenaar_user_id = $2
              AND status IN ('actief', 'gepauzeerd')
              AND (gastheer_user_id = $3 OR operator_user_id = $3 OR betaler_user_id = $3)
            LIMIT 1`,
          [ruimte, machtiging.familieEigenaarId, nieuweOperatorUserId],
        );
        if ((alLidRes.rowCount ?? 0) === 0 && nieuweOperatorUserId !== machtiging.familieEigenaarId) {
          return error('NIEUWE_OPERATOR_NIET_GOEDGEKEURD', 403);
        }
      }

      const checksumKlopt = timingSafeEqual(
        Buffer.from(ruweVerwachteSha, 'hex'),
        Buffer.from(machtiging.balansSha256, 'hex'),
      );
      if (!checksumKlopt) {
        return json(
          {
            ok: false,
            error: 'BALANS_CHECKSUM_AFWIJKING',
            code: 'BALANS_CHECKSUM_AFWIJKING',
            reasonCode: 'QUOTA_CHECKSUM_AFWIJKING',
            checksumGeverifieerd: false,
          },
          409,
        );
      }

      const client = await getPool('systeem').connect();
      let ingetrokkenOperatoren: string[] = [];
      let ingetrokkenToegangen: Record<string, unknown>[] = [];
      try {
        await client.query('BEGIN');
        const oudRes = await client.query(
          `UPDATE app.connect_familie_leden
              SET status = 'ingetrokken', bijgewerkt_op = now()
            WHERE familie_eigenaar_id = $1
              AND ruimte = $2
              AND rol = 'operator'
              AND user_id <> $3
              AND status <> 'ingetrokken'
            RETURNING user_id`,
          [machtiging.familieEigenaarId, ruimte, nieuweOperatorUserId],
        );
        ingetrokkenOperatoren = oudRes.rows.map((r) => String(r.user_id));

        if (ingetrokkenOperatoren.length > 0) {
          const toegRes = await client.query(
            `UPDATE app.connect_toegangen
                SET status = 'ingetrokken',
                    geheim_envelop = '',
                    ingetrokken_op = COALESCE(ingetrokken_op, now()),
                    ingetrokken_reden = 'operator_overdracht',
                    bijgewerkt_op = now()
              WHERE familie_eigenaar_id = $1
                AND ruimte = $2
                AND user_id = ANY($3::text[])
                AND status <> 'ingetrokken'
              RETURNING id, slot_poort`,
            [machtiging.familieEigenaarId, ruimte, ingetrokkenOperatoren],
          );
          ingetrokkenToegangen = toegRes.rows;
        }

        await client.query(
          `INSERT INTO app.connect_familie_leden
            (user_id, familie_eigenaar_id, ruimte, rol, status, platform_vergoeding_bps)
           VALUES ($1, $2, $3, 'operator', 'actief', 0)
           ON CONFLICT (ruimte, familie_eigenaar_id, user_id, rol)
           DO UPDATE SET
             status = 'actief',
             platform_vergoeding_bps = 0,
             bijgewerkt_op = now()`,
          [nieuweOperatorUserId, machtiging.familieEigenaarId, ruimte],
        );

        await client.query(
          `UPDATE app.connect_actieven
              SET operator_user_id = $1, bijgewerkt_op = now()
            WHERE eigenaar_user_id = $2 AND ruimte = $3`,
          [nieuweOperatorUserId, machtiging.familieEigenaarId, ruimte],
        );

        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw err;
      } finally {
        client.release();
      }

      await stopSlotenVanRijen(ingetrokkenToegangen);
      await synchroniseerGebruikerDienstenNaVertrek(nieuweOperatorUserId);
      for (const oudOperatorId of ingetrokkenOperatoren) {
        await synchroniseerGebruikerDienstenNaVertrek(oudOperatorId);
      }

      await deps.audit(user.id, 'owner.ecosysteem.verbinden.operator.overdracht', 'success', {
        familieEigenaarId: machtiging.familieEigenaarId,
        nieuweOperatorUserId,
        ingetrokkenOperatoren,
        balansSha256: machtiging.balansSha256,
      });

      return json({
        ok: true,
        familieEigenaarId: machtiging.familieEigenaarId,
        nieuweOperatorUserId,
        ingetrokkenOperatoren,
        ingetrokkenToegangenAantal: ingetrokkenToegangen.length,
        balansSha256: machtiging.balansSha256,
        checksumGeverifieerd: checksumKlopt,
      });
    }),
  };
}

export type ConnectSlotHerstelOpties = {
  familieEigenaarId?: string;
  ruimte?: ConnectRuimte;
  periodeSleutel?: string;
  isFamilieVlagAan?: (familieEigenaarId: string) => Promise<boolean>;
  audit?: VerbindenFamilieDeps['audit'];
};

export type ConnectSlotHerstelUitkomst = {
  gecontroleerd: number;
  hersteld: number;
  reedsActief: number;
  overgeslagenZonderEnvelop: number;
  overgeslagenGepauzeerd: number;
  overgeslagenQuotaUitgeput: number;
  overgeslagenVoorwaarden: number;
  mislukt: number;
  hersteldeToegangIds: string[];
};

export async function herstelActieveConnectSlotenBijStart(
  opties: ConnectSlotHerstelOpties = {},
): Promise<ConnectSlotHerstelUitkomst> {
  const uitkomst: ConnectSlotHerstelUitkomst = {
    gecontroleerd: 0,
    hersteld: 0,
    reedsActief: 0,
    overgeslagenZonderEnvelop: 0,
    overgeslagenGepauzeerd: 0,
    overgeslagenQuotaUitgeput: 0,
    overgeslagenVoorwaarden: 0,
    mislukt: 0,
    hersteldeToegangIds: [],
  };

  if (!isMtgBinairBeschikbaar() || !heeftConnectEnvelopSleutel()) {
    return uitkomst;
  }

  const sys = getPool('systeem');
  const sysQ: DbQueryFn = async (sql, params) => {
    const r = await sys.query(sql, params as unknown[]);
    return { rows: r.rows as Record<string, unknown>[], rowCount: r.rowCount };
  };

  let rijen: Record<string, unknown>[] = [];
  try {
    const doelEigenaar = schoneTekst(opties.familieEigenaarId, 160);
    const doelRuimte: ConnectRuimte = opties.ruimte === 'technisch' ? 'technisch' : 'prive';
    const res = doelEigenaar
      ? await sysQ(
          `SELECT * FROM app.connect_toegangen
            WHERE ruimte = $1
              AND familie_eigenaar_id = $2
              AND status <> 'ingetrokken'
              AND slot_poort IS NOT NULL
              AND (verloopt_op IS NULL OR verloopt_op > now())
            ORDER BY aangemaakt_op ASC`,
          [doelRuimte, doelEigenaar],
        )
      : await sysQ(
          `SELECT * FROM app.connect_toegangen
            WHERE status <> 'ingetrokken'
              AND slot_poort IS NOT NULL
              AND (verloopt_op IS NULL OR verloopt_op > now())
            ORDER BY aangemaakt_op ASC`,
        );
    rijen = res.rows;
  } catch {
    return uitkomst;
  }

  const huidigePeriode = normaliseerPeriodeSleutel(opties.periodeSleutel);
  type FamilieHerstelStand = {
    vlagAan: boolean;
    poortenRijen: Record<string, unknown>[];
    voorwaardenGeblokkeerd: boolean;
    gepauzeerd: boolean;
    quotaUitgeput: boolean;
    poolId: string;
    heeftGereserveerd: boolean;
  };
  const familieStandGeheugen = new Map<string, FamilieHerstelStand>();

  async function leesFamilieStand(
    ruimte: ConnectRuimte,
    familieEigenaarId: string,
  ): Promise<FamilieHerstelStand> {
    const sleutel = `${ruimte}|${familieEigenaarId}`;
    const bestaand = familieStandGeheugen.get(sleutel);
    if (bestaand) return bestaand;

    let vlagAan = true;
    if (opties.isFamilieVlagAan) {
      vlagAan = await opties.isFamilieVlagAan(familieEigenaarId).catch(() => false);
    }

    const { rijen: poortenRijen, voorwaarden } = await leesFamiliePoortenVoorwaarden(
      sysQ,
      ruimte,
      familieEigenaarId,
      false,
    );
    const actievePauze = await zoekActieveKnooppuntPauze(sysQ, ruimte, familieEigenaarId);
    const poolRes = await sysQ(
      `SELECT id, limiet_bytes, gereserveerd_bytes, verbruikt_bytes
         FROM app.connect_quota_pools
        WHERE user_id = $1 AND ruimte = $2 AND periode_sleutel = $3
        LIMIT 1`,
      [familieEigenaarId, ruimte, huidigePeriode.sleutel],
    );
    const pool = poolRes.rows[0];
    const quotaUitgeput = Boolean(
      pool &&
        BigInt(String(pool.verbruikt_bytes ?? '0')) +
          BigInt(String(pool.gereserveerd_bytes ?? '0')) >=
          BigInt(String(pool.limiet_bytes ?? '0')),
    );

    const stand: FamilieHerstelStand = {
      vlagAan,
      poortenRijen,
      voorwaardenGeblokkeerd: voorwaarden.geblokkeerd,
      gepauzeerd: Boolean(actievePauze),
      quotaUitgeput,
      poolId: pool ? String(pool.id || '') : '',
      heeftGereserveerd: Boolean(pool && BigInt(String(pool.gereserveerd_bytes ?? '0')) > 0n),
    };
    familieStandGeheugen.set(sleutel, stand);
    return stand;
  }

  for (const rij of rijen) {
    if (String(rij.status || '') === 'ingetrokken') continue;
    if (rij.slot_poort === null || rij.slot_poort === undefined) continue;
    if (rij.verloopt_op && Date.parse(String(rij.verloopt_op)) <= Date.now()) continue;

    uitkomst.gecontroleerd += 1;
    const toegangId = String(rij.id || '').trim();
    const familieEigenaarId = String(rij.familie_eigenaar_id || '').trim();
    const ruimte: ConnectRuimte = rij.ruimte === 'technisch' ? 'technisch' : 'prive';
    const slotPoort = Number(rij.slot_poort);
    const metriekPoort =
      rij.metriek_poort !== null && rij.metriek_poort !== undefined
        ? Number(rij.metriek_poort)
        : MTG_METRIEK_POORT_MIN + (slotPoort - MTG_SLOT_POORT_MIN);
    const envelop = String(rij.geheim_envelop || '').trim();

    if (!envelop) {
      uitkomst.overgeslagenZonderEnvelop += 1;
      continue;
    }

    const reeds = await leesMtgSlotStatus(toegangId);
    if (reeds.bekend && reeds.actief && reeds.slotPoort === slotPoort) {
      uitkomst.reedsActief += 1;
      continue;
    }

    let stand: FamilieHerstelStand;
    try {
      stand = await leesFamilieStand(ruimte, familieEigenaarId);
    } catch {
      uitkomst.mislukt += 1;
      continue;
    }

    if (!stand.vlagAan || stand.voorwaardenGeblokkeerd) {
      uitkomst.overgeslagenVoorwaarden += 1;
      continue;
    }
    const sjabloonCode = String(rij.sjabloon_code || '').trim();
    if (sjabloonCode) {
      const sjab = stand.poortenRijen.find(
        (r) => String(r.soort) === 'sjabloon' && String(r.code) === sjabloonCode,
      );
      if (!sjab || String(sjab.status) !== 'actief') {
        uitkomst.overgeslagenVoorwaarden += 1;
        continue;
      }
    }
    if (stand.gepauzeerd) {
      uitkomst.overgeslagenGepauzeerd += 1;
      continue;
    }
    if (stand.quotaUitgeput) {
      const eigenLeaseRuimte =
        stand.heeftGereserveerd && stand.poolId
          ? await heeftActieveSlotLeaseRuimte(sysQ, stand.poolId, slotPoort).catch(() => false)
          : false;
      if (!eigenLeaseRuimte) {
        uitkomst.overgeslagenQuotaUitgeput += 1;
        continue;
      }
    }

    try {
      const geheim = ontsleutelConnectSlotGeheim({
        envelop,
        toegangId,
        familieEigenaarId,
      });
      const verwachtHash = String(rij.geheim_hash || '').trim();
      if (verwachtHash && sha256Hex(geheim) !== verwachtHash) {
        uitkomst.mislukt += 1;
        continue;
      }
      vergeetConnectVerkeerSlot(toegangId);
      await startMtgSlot({
        toegangId,
        geheim,
        slotPoort,
        metriekPoort,
      });
      uitkomst.hersteld += 1;
      uitkomst.hersteldeToegangIds.push(toegangId);
      if (opties.audit) {
        await opties
          .audit(
            String(rij.user_id || familieEigenaarId),
            'owner.ecosysteem.verbinden.toegang.hersteld',
            'success',
            {
              toegangId,
              familieEigenaarId,
              slotPoort,
            },
          )
          .catch(() => undefined);
      }
    } catch {
      uitkomst.mislukt += 1;
    }
  }

  return uitkomst;
}

export type ConnectVerkeerRondeOpties = {
  periodeSleutel?: string;
  audit?: VerbindenFamilieDeps['audit'];
  doelToegangIds?: ReadonlySet<string>;
  alleenSpoelen?: boolean;
};

export type ConnectVerkeerRondeUitkomst = {
  gecontroleerdeSloten: number;
  geschrevenIntervallen: number;
  aangerekendeBytes: number;
  gestopteSloten: number;
};

let verkeerRondeBelofte: Promise<ConnectVerkeerRondeUitkomst> | null = null;

function maakIntervalBootId(procesBootId: string, resetGeneratie: number): string {
  const basis = String(procesBootId || 'mtg-boot')
    .replace(/[^A-Za-z0-9._:-]/g, '-')
    .slice(0, 68);
  return resetGeneratie <= 0 ? basis : `${basis}-r${resetGeneratie}`.slice(0, 80);
}

async function voerVerkeerRondeKernUit(
  opties: ConnectVerkeerRondeOpties = {},
): Promise<ConnectVerkeerRondeUitkomst> {
  const alleActieveSloten = lijstActieveMtgSloten();
  const actieveToegangSet = new Set(alleActieveSloten.map((s) => s.toegangId));
  for (const bekendeId of [...verkeerTellerPerToegang.keys()]) {
    if (!actieveToegangSet.has(bekendeId)) {
      verkeerTellerPerToegang.delete(bekendeId);
    }
  }
  const actieveSloten = opties.doelToegangIds
    ? alleActieveSloten.filter((s) => opties.doelToegangIds!.has(s.toegangId))
    : alleActieveSloten;

  const uitkomst: ConnectVerkeerRondeUitkomst = {
    gecontroleerdeSloten: actieveSloten.length,
    geschrevenIntervallen: 0,
    aangerekendeBytes: 0,
    gestopteSloten: 0,
  };
  if (actieveSloten.length === 0 || !poolUrl('systeem')) {
    return uitkomst;
  }

  const sys = getPool('systeem');
  const sysQ: DbQueryFn = async (sql, params) => {
    const r = await sys.query(sql, params as unknown[]);
    return { rows: r.rows as Record<string, unknown>[], rowCount: r.rowCount };
  };

  const huidigePeriode = normaliseerPeriodeSleutel(opties.periodeSleutel);
  const losTeStoppen: Array<{ id: string; slot_poort: number }> = [];
  const pauzeFamilies = new Map<string, { ruimte: ConnectRuimte; familieEigenaarId: string }>();
  const limietFamilies = new Map<
    string,
    {
      ruimte: ConnectRuimte;
      familieEigenaarId: string;
      verbruiktBytes: number;
      limietBytes: number;
    }
  >();

  for (const slot of actieveSloten) {
    const nuIso = new Date().toISOString();
    const zoekToegang = await sys.query(
      `SELECT id, user_id, familie_eigenaar_id, ruimte, slot_poort, status, verloopt_op
         FROM app.connect_toegangen
        WHERE id = $1
        LIMIT 1`,
      [slot.toegangId],
    );
    const toegangRij = zoekToegang.rows[0] as Record<string, unknown> | undefined;
    if (!toegangRij) {
      if (!opties.alleenSpoelen) {
        uitkomst.gestopteSloten += await stopSlotenDirect([
          { id: slot.toegangId, slot_poort: slot.slotPoort },
        ]);
      }
      continue;
    }

    const verlopen = Boolean(
      toegangRij.verloopt_op && Date.parse(String(toegangRij.verloopt_op)) <= Date.now(),
    );
    const isIngetrokkenOfVerlopen =
      String(toegangRij.status || '') === 'ingetrokken' || verlopen;

    const ruimte: ConnectRuimte = toegangRij.ruimte === 'technisch' ? 'technisch' : 'prive';
    const familieEigenaarId = String(toegangRij.familie_eigenaar_id);
    const userId = String(toegangRij.user_id);
    const famSleutel = `${ruimte}|${familieEigenaarId}`;

    const actievePauze = opties.alleenSpoelen
      ? null
      : await zoekActieveKnooppuntPauze(sysQ, ruimte, familieEigenaarId);

    const metriek = await leesMtgPrometheusMetriek(slot.metriekPoort);
    const vorigeStaat = verkeerTellerPerToegang.get(slot.toegangId);

    let deltaKlant = 0;
    let deltaRx = 0;
    let deltaTx = 0;
    let volgendeStaat: SlotVerkeerTellerStaat | null = null;
    let periodeStartIso = vorigeStaat?.laatstTijdstipIso || slot.gestartOp || nuIso;
    if (Date.parse(periodeStartIso) > Date.parse(nuIso)) {
      periodeStartIso = nuIso;
    }

    if (metriek.bereikbaar) {
      const nuKlant = Math.max(0, Math.trunc(metriek.klantBytes));
      const nuRx = Math.max(0, Math.trunc(metriek.vanKlantBytes));
      const nuTx = Math.max(0, Math.trunc(metriek.naarKlantBytes));

      if (!vorigeStaat) {
        deltaKlant = nuKlant;
        deltaRx = nuRx;
        deltaTx = nuTx;
        volgendeStaat = {
          procesBootId: slot.bootId,
          intervalBootId: maakIntervalBootId(slot.bootId, 0),
          resetGeneratie: 0,
          volgnummer: deltaKlant > 0 || deltaRx > 0 || deltaTx > 0 ? 1 : 0,
          laatstKlantBytes: nuKlant,
          laatstVanKlantBytes: nuRx,
          laatstNaarKlantBytes: nuTx,
          laatstTijdstipIso: nuIso,
        };
      } else if (
        vorigeStaat.procesBootId !== slot.bootId ||
        nuKlant < vorigeStaat.laatstKlantBytes ||
        nuRx < vorigeStaat.laatstVanKlantBytes ||
        nuTx < vorigeStaat.laatstNaarKlantBytes
      ) {
        const nieuweGen =
          vorigeStaat.procesBootId !== slot.bootId ? 0 : vorigeStaat.resetGeneratie + 1;
        deltaKlant = nuKlant;
        deltaRx = nuRx;
        deltaTx = nuTx;
        periodeStartIso =
          vorigeStaat.procesBootId !== slot.bootId
            ? slot.gestartOp || nuIso
            : vorigeStaat.laatstTijdstipIso;
        if (Date.parse(periodeStartIso) > Date.parse(nuIso)) {
          periodeStartIso = nuIso;
        }
        volgendeStaat = {
          procesBootId: slot.bootId,
          intervalBootId: maakIntervalBootId(slot.bootId, nieuweGen),
          resetGeneratie: nieuweGen,
          volgnummer: deltaKlant > 0 || deltaRx > 0 || deltaTx > 0 ? 1 : 0,
          laatstKlantBytes: nuKlant,
          laatstVanKlantBytes: nuRx,
          laatstNaarKlantBytes: nuTx,
          laatstTijdstipIso: nuIso,
        };
      } else {
        deltaKlant = nuKlant - vorigeStaat.laatstKlantBytes;
        deltaRx = Math.max(0, nuRx - vorigeStaat.laatstVanKlantBytes);
        deltaTx = Math.max(0, nuTx - vorigeStaat.laatstNaarKlantBytes);
        const heeftDelta = deltaKlant > 0 || deltaRx > 0 || deltaTx > 0;
        volgendeStaat = {
          procesBootId: slot.bootId,
          intervalBootId: vorigeStaat.intervalBootId,
          resetGeneratie: vorigeStaat.resetGeneratie,
          volgnummer: heeftDelta ? vorigeStaat.volgnummer + 1 : vorigeStaat.volgnummer,
          laatstKlantBytes: nuKlant,
          laatstVanKlantBytes: nuRx,
          laatstNaarKlantBytes: nuTx,
          laatstTijdstipIso: heeftDelta ? nuIso : vorigeStaat.laatstTijdstipIso,
        };
      }
    }

    const client = await sys.connect();
    let moetFamilieStoppen = false;
    let eindVerbruiktVoorAudit = 0;
    let eindLimietVoorAudit = 0;

    try {
      await client.query('BEGIN');
      const poolRes = await client.query(
        `SELECT * FROM app.connect_quota_pools
          WHERE user_id = $1 AND ruimte = $2 AND periode_sleutel = $3
          FOR UPDATE`,
        [familieEigenaarId, ruimte, huidigePeriode.sleutel],
      );
      const pool = poolRes.rows[0] as Record<string, unknown> | undefined;

      if (!pool) {
        await client.query('COMMIT');
        if (volgendeStaat) {
          verkeerTellerPerToegang.set(slot.toegangId, volgendeStaat);
        }
        continue;
      }

      const limietBig = BigInt(String(pool.limiet_bytes ?? '0'));
      const huidigGereserveerdBig = BigInt(String(pool.gereserveerd_bytes ?? '0'));
      const huidigVerbruiktBig = BigInt(String(pool.verbruikt_bytes ?? '0'));
      const heeftDelta = deltaKlant > 0 || deltaRx > 0 || deltaTx > 0;

      if (heeftDelta && volgendeStaat) {
        const knooppuntId = `mtg-slot-${slot.slotPoort}`;
        const aangerekendBytes = deltaKlant > 0 ? deltaKlant : deltaRx + deltaTx;

        const reeds = await client.query(
          `SELECT id FROM app.connect_gebruik_intervallen
            WHERE knooppunt_id = $1 AND boot_id = $2 AND volgnummer = $3
            LIMIT 1`,
          [knooppuntId, volgendeStaat.intervalBootId, volgendeStaat.volgnummer],
        );

        if (!reeds.rows[0]) {
          const leasesRes = await client.query(
            `SELECT * FROM app.connect_knooppunt_leases
              WHERE pool_id = $1 AND knooppunt_id = $2
              ORDER BY aangemaakt_op ASC
              FOR UPDATE`,
            [pool.id, knooppuntId],
          );

          let restant = BigInt(aangerekendBytes);
          let totaalUitActieveLease = 0n;
          const leaseMutaties: Array<{ id: string; nieuwVerbruikt: bigint; nieuwGedekt: bigint }> = [];

          for (const ls of leasesRes.rows) {
            if (restant <= 0n) break;
            const st = String(ls.status);
            if (st !== 'actief' && st !== 'bevroren') continue;
            const lsMax = BigInt(String(ls.lease_bytes ?? '0'));
            const lsVerbruikt = BigInt(String(ls.verbruikt_bytes ?? '0'));
            const lsGedekt = BigInt(String(ls.interval_gedekt_bytes ?? '0'));
            if (lsMax > lsVerbruikt) {
              const vrijOpLease = lsMax - lsVerbruikt;
              const neem = restant < vrijOpLease ? restant : vrijOpLease;
              restant -= neem;
              totaalUitActieveLease += neem;
              const nieuwVerbruikt = lsVerbruikt + neem;
              const nieuwGedekt = lsGedekt + neem <= lsMax ? lsGedekt + neem : lsMax;
              leaseMutaties.push({
                id: String(ls.id),
                nieuwVerbruikt,
                nieuwGedekt,
              });
            }
          }

          const nieuwGereserveerdBig =
            huidigGereserveerdBig > totaalUitActieveLease
              ? huidigGereserveerdBig - totaalUitActieveLease
              : 0n;
          const extraPoolVerbruikBig = totaalUitActieveLease + restant;
          const ongeclampedVerbruiktBig = huidigVerbruiktBig + extraPoolVerbruikBig;
          const plafondVoorVerbruiktBig =
            limietBig > nieuwGereserveerdBig ? limietBig - nieuwGereserveerdBig : 0n;
          const nieuwVerbruiktBig =
            ongeclampedVerbruiktBig > plafondVoorVerbruiktBig
              ? plafondVoorVerbruiktBig
              : ongeclampedVerbruiktBig;

          const ins = await client.query(
            `INSERT INTO app.connect_gebruik_intervallen
              (pool_id, user_id, ruimte, knooppunt_id, boot_id, volgnummer,
               rx_bytes, tx_bytes, klant_bytes, regio_code, periode_start, periode_eind)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'LOKAAL_MTG', $10, $11)
             ON CONFLICT (knooppunt_id, boot_id, volgnummer) DO NOTHING
             RETURNING id`,
            [
              pool.id,
              userId,
              ruimte,
              knooppuntId,
              volgendeStaat.intervalBootId,
              volgendeStaat.volgnummer,
              deltaRx,
              deltaTx,
              deltaKlant,
              periodeStartIso,
              nuIso,
            ],
          );

          if (ins.rows[0]) {
            for (const mut of leaseMutaties) {
              await client.query(
                `UPDATE app.connect_knooppunt_leases
                    SET verbruikt_bytes = $2::bigint,
                        interval_gedekt_bytes = $3::bigint
                  WHERE id = $1`,
                [mut.id, mut.nieuwVerbruikt.toString(), mut.nieuwGedekt.toString()],
              );
            }

            await client.query(
              `UPDATE app.connect_quota_pools
                  SET gereserveerd_bytes = $2::bigint,
                      verbruikt_bytes = $3::bigint,
                      bijgewerkt_op = now()
                WHERE id = $1`,
              [pool.id, nieuwGereserveerdBig.toString(), nieuwVerbruiktBig.toString()],
            );

            uitkomst.geschrevenIntervallen += 1;
            uitkomst.aangerekendeBytes += Number(nieuwVerbruiktBig - huidigVerbruiktBig);

            if (
              nieuwVerbruiktBig >= limietBig ||
              ongeclampedVerbruiktBig + nieuwGereserveerdBig >= limietBig
            ) {
              moetFamilieStoppen = true;
              eindVerbruiktVoorAudit = Number(nieuwVerbruiktBig);
              eindLimietVoorAudit = Number(limietBig);
            }
          }
        }
      } else if (huidigVerbruiktBig + huidigGereserveerdBig >= limietBig) {
        const clientQ: DbQueryFn = async (sql, params) => {
          const r = await client.query(sql, params as unknown[]);
          return { rows: r.rows as Record<string, unknown>[], rowCount: r.rowCount };
        };
        const eigenLease =
          huidigGereserveerdBig > 0n
            ? await heeftActieveSlotLeaseRuimte(clientQ, String(pool.id), slot.slotPoort)
            : false;
        if (!eigenLease) {
          moetFamilieStoppen = true;
          eindVerbruiktVoorAudit = Number(huidigVerbruiktBig);
          eindLimietVoorAudit = Number(limietBig);
        }
      }

      await client.query('COMMIT');
      if (volgendeStaat) {
        verkeerTellerPerToegang.set(slot.toegangId, volgendeStaat);
      }
    } catch (err) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw err;
    } finally {
      client.release();
    }

    if (!opties.alleenSpoelen) {
      if (isIngetrokkenOfVerlopen) {
        losTeStoppen.push({ id: slot.toegangId, slot_poort: slot.slotPoort });
      }
      if (actievePauze) {
        pauzeFamilies.set(famSleutel, { ruimte, familieEigenaarId });
      } else if (moetFamilieStoppen) {
        limietFamilies.set(famSleutel, {
          ruimte,
          familieEigenaarId,
          verbruiktBytes: eindVerbruiktVoorAudit,
          limietBytes: eindLimietVoorAudit,
        });
      }
    }
  }

  if (!opties.alleenSpoelen) {
    if (losTeStoppen.length > 0) {
      uitkomst.gestopteSloten += await stopSlotenDirect(losTeStoppen);
    }
    for (const fam of pauzeFamilies.values()) {
      const famToegangen = await sys.query(
        `SELECT id, slot_poort FROM app.connect_toegangen
          WHERE ruimte = $1
            AND familie_eigenaar_id = $2
            AND status <> 'ingetrokken'
            AND slot_poort IS NOT NULL`,
        [fam.ruimte, fam.familieEigenaarId],
      );
      uitkomst.gestopteSloten += await stopSlotenDirect(famToegangen.rows);
    }
    for (const [sleutel, fam] of limietFamilies.entries()) {
      if (pauzeFamilies.has(sleutel)) continue;
      uitkomst.gestopteSloten += await stopFamilieSlotenBijBereikteLimiet(
        fam.ruimte,
        fam.familieEigenaarId,
        opties.audit,
        fam.familieEigenaarId,
        huidigePeriode.sleutel,
        fam.verbruiktBytes,
        fam.limietBytes,
        true,
      );
    }
  }

  return uitkomst;
}

async function spoelConnectVerkeerVoorToegangen(
  toegangIds: readonly string[],
  opties: { periodeSleutel?: string; audit?: VerbindenFamilieDeps['audit'] } = {},
): Promise<ConnectVerkeerRondeUitkomst> {
  const doelSet = new Set(toegangIds.map((s) => String(s || '').trim()).filter(Boolean));
  if (doelSet.size === 0 || !poolUrl('systeem')) {
    return {
      gecontroleerdeSloten: 0,
      geschrevenIntervallen: 0,
      aangerekendeBytes: 0,
      gestopteSloten: 0,
    };
  }
  await wachtOpLopendeConnectVerkeerRonde();
  const lopend = voerVerkeerRondeKernUit({
    periodeSleutel: opties.periodeSleutel,
    audit: opties.audit,
    doelToegangIds: doelSet,
    alleenSpoelen: true,
  }).finally(() => {
    if (verkeerRondeBelofte === lopend) {
      verkeerRondeBelofte = null;
    }
  });
  verkeerRondeBelofte = lopend;
  return lopend;
}

export async function spoelAlleActieveConnectVerkeerBijStop(
  audit?: VerbindenFamilieDeps['audit'],
): Promise<ConnectVerkeerRondeUitkomst> {
  const ids = lijstActieveMtgSloten().map((s) => s.toegangId);
  return spoelConnectVerkeerVoorToegangen(ids, { audit });
}

export function verzamelActieveMtgVerkeerRonde(
  opties: ConnectVerkeerRondeOpties = {},
): Promise<ConnectVerkeerRondeUitkomst> {
  if (verkeerRondeBelofte) {
    return verkeerRondeBelofte;
  }
  const lopend = voerVerkeerRondeKernUit(opties).finally(() => {
    if (verkeerRondeBelofte === lopend) {
      verkeerRondeBelofte = null;
    }
  });
  verkeerRondeBelofte = lopend;
  return lopend;
}

let connectVerkeerTimer: ReturnType<typeof setInterval> | null = null;

export function startConnectVerkeerLoper(
  opties: { intervalMs?: number; audit?: VerbindenFamilieDeps['audit'] } = {},
): void {
  stopConnectVerkeerLoper();
  const intervalMs = Math.max(1_000, Math.trunc(Number(opties.intervalMs) || 60_000));
  connectVerkeerTimer = setInterval(() => {
    if (lijstActieveMtgSloten().length === 0) return;
    void verzamelActieveMtgVerkeerRonde({ audit: opties.audit }).catch((err) =>
      console.error('[connect-verkeer] ronde mislukt:', (err as Error)?.message || err),
    );
  }, intervalMs);
  connectVerkeerTimer.unref?.();
}

export function stopConnectVerkeerLoper(): boolean {
  if (!connectVerkeerTimer) return false;
  clearInterval(connectVerkeerTimer);
  connectVerkeerTimer = null;
  return true;
}

export async function wachtOpLopendeConnectVerkeerRonde(): Promise<void> {
  if (verkeerRondeBelofte) {
    await verkeerRondeBelofte.catch(() => undefined);
  }
}
