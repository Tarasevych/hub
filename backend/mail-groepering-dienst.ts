// Едина багатопровайдерна поштова служба, гнучке ієрархічне групування, розумне паркування відключених скриньок
// та групові/персональні відповіді з урахуванням лімітів провайдерів (MAILGROEP-001, міграція 0389).
// Eengemaakte multi-provider maildienst, flexibele hiërarchische groepering, behoud van losgekoppelde postbussen en aanbiederlimieten.
import { randomUUID } from 'node:crypto';
import { db, error, json, rateLimit } from '../server/platform';
import { getPool } from '../server/platform/pg';
import { can, denyMutation, rejectForeignOwnerUserId } from './rbac';
import { googleSuiteMailProviderSnapshot } from './google-suite-inrichting';
import { mailImapLijst } from './mail-imap';
import { mailImapBericht, mailImapBerichten, type ImapMapSoort } from './mail-imap-lezen';
import { leesMailFilterRegels } from './mail-regels-pijplijn';
import { enqueueGroepWachtrijVeel, herberekenGroepsverzendingStatus, runMailQueue } from './mail-opstel';
import { kluisStand } from './sleutelkluis';
import { ladeVereist } from './mail-ruimte';
import { mailAanbieder, type MailImapKoppelingPubliek } from '../shared/mail-aanbieders';
import {
  OPEN_CC_VEILIGE_GRENS,
  bepaalAanbiederSoort,
  berekenGroepsverzendingVluchtplan,
  mailAanbiederGrensVoor,
  type GroepOntvangerDoel,
  type MailAanbiederSoort,
  type MailKanaalPaspoort,
  type MailKanaalStatus,
  type MailKanaalVervoer,
  type MailVerzendingModus,
} from '../shared/mail-aanbieder-grenzen';
import {
  berekenGroepLidmaatschap,
  MAIL_GROEP_MAP_BRONNEN,
  maakLegeWerkruimteServerStaat,
  normaliseerAntwoordOnderwerp,
  normaliseerWerkruimteServerStaat,
  ontdubbelInkomendeBerichten,
  valideerEnCompileerVeiligeRegex,
  valideerGroepBoomGeenCyclus,
  vanOudeMailFilterRegel,
  verzamelVoorouderGroepIds,
  voegWerkruimteServerStaatSamen,
  vouwGroepsverzendingenSamen,
  vulPersoonlijkSjabloonIn,
  type MailBerichtVoorGroep,
  type MailGroepDefinitie,
  type MailGroepFilterKnoop,
  type MailGroepInsluitingen,
  type MailGroepMapBron,
  type MailGroepUitsluitingen,
  type MailGroepenWerkruimteServerStaat,
  type MailGroepsverzendingKaart,
  type MailLijstEenheid,
  type MailVastgezetBerichtMeta,
} from '../shared/mail-groepering';

const sys = () => getPool('systeem');

const TOEGESTANE_DIENSTEN = ['mail', 'hub'];
const WERKRUIMTE_STAAT_TABEL = 'mail_groepen_werkruimte_staat_v1';

type OpgeslagenWerkruimteStaatRecord = {
  id: string;
  ownerUserId: string;
  ruimte: 'prive' | 'technisch';
  staat: MailGroepenWerkruimteServerStaat;
  bijgewerktOp: number;
};

async function vindWerkruimteStaatRecord(
  userId: string,
  ruimte: 'prive' | 'technisch',
): Promise<OpgeslagenWerkruimteStaatRecord | null> {
  const r = await db.list<Omit<OpgeslagenWerkruimteStaatRecord, 'id'>>(WERKRUIMTE_STAAT_TABEL, {
    filter: { ownerUserId: userId, ruimte },
    limit: 5,
    nieuwsteEerst: true,
  });
  const items = (r.items as OpgeslagenWerkruimteStaatRecord[]).sort(
    (a, b) => Number(b.bijgewerktOp || 0) - Number(a.bijgewerktOp || 0),
  );
  return items[0] || null;
}

async function leesWerkruimteServerStaat(
  userId: string,
  ruimte: 'prive' | 'technisch',
): Promise<MailGroepenWerkruimteServerStaat> {
  const rec = await vindWerkruimteStaatRecord(userId, ruimte).catch(() => null);
  return rec ? normaliseerWerkruimteServerStaat(rec.staat) : maakLegeWerkruimteServerStaat();
}

async function schrijfWerkruimteServerStaat(
  userId: string,
  ruimte: 'prive' | 'technisch',
  inkomend: MailGroepenWerkruimteServerStaat,
): Promise<MailGroepenWerkruimteServerStaat | null> {
  const bestaand = await vindWerkruimteStaatRecord(userId, ruimte).catch(() => null);
  const huidig = bestaand ? normaliseerWerkruimteServerStaat(bestaand.staat) : maakLegeWerkruimteServerStaat();
  const samengevoegd = voegWerkruimteServerStaatSamen(huidig, inkomend);
  const record: Omit<OpgeslagenWerkruimteStaatRecord, 'id'> = {
    ownerUserId: userId,
    ruimte,
    staat: samengevoegd,
    bijgewerktOp: samengevoegd.bijgewerktOp,
  };
  if (bestaand?.id) {
    const [ok] = await db.update(WERKRUIMTE_STAAT_TABEL, [{ id: bestaand.id, record }]);
    return ok ? samengevoegd : null;
  }
  const [nieuwId] = await db.add(WERKRUIMTE_STAAT_TABEL, [record]);
  return nieuwId ? samengevoegd : null;
}
const PG_KANAAL_SOORTEN = new Set([
  'google',
  'microsoft',
  'icloud',
  'ukrnet',
  'yahoo',
  'iua',
  'fastmail',
  'onlineua',
  'proton',
  'eigen_domein',
  'imap',
]);

export type ConnectorAccountSamenvatting = {
  id: string;
  provider: 'google' | 'microsoft';
  email: string;
  primary: boolean;
  status: string;
  lastErrorCode?: string;
};

export type ConnectorMailItemSamenvatting = {
  id: string;
  source: 'manual' | 'qa' | 'provider';
  mailAccountId?: string;
  providerMessageId?: string;
  providerThreadId?: string;
  internetMessageId?: string;
  labelIds?: string[];
  hasAttachments?: boolean;
  to?: string;
  cc?: string;
  senderName: string;
  senderEmail: string;
  subject: string;
  receivedAt: number;
  body: string;
  unread: boolean;
  triage?: string;
};

type SessieGebruiker = { id: string; email?: string; role?: string; status: string };
type Authorize = (
  event: Record<string, unknown>,
  body: unknown,
) => Promise<{ service: string; user: SessieGebruiker } | { errorCode: string }>;

export type MailGroeperingDeps = {
  requireSession: Authorize;
  audit: (userId: string, action: string, result: string, details?: Record<string, unknown>) => Promise<unknown>;
  vlagAan: (userId: string) => Promise<boolean>;
  leesConnectorAccounts: (userId: string) => Promise<ConnectorAccountSamenvatting[]>;
  leesConnectorItems: (userId: string) => Promise<ConnectorMailItemSamenvatting[]>;
};

type Context = { event: Record<string, unknown>; body: unknown; params: Record<string, string> };

const lichaam = (body: unknown): Record<string, unknown> =>
  body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>) : {};

const schoonTekst = (v: unknown, max = 500): string =>
  String(v ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, max);

const uuidGeldig = (v: unknown): string => {
  const s = String(v ?? '').trim();
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s) ? s : '';
};

const normKanaalSoortPg = (aanbieder: string): string => {
  const s = schoonTekst(aanbieder, 40).toLowerCase();
  if (PG_KANAAL_SOORTEN.has(s)) return s;
  if (s === 'gmail') return 'google';
  if (s === 'outlook' || s === 'microsoftoutlook') return 'microsoft';
  return 'imap';
};

const parseAdressenLijst = (raw: unknown): string[] => {
  if (Array.isArray(raw)) {
    return raw.map((x) => schoonTekst(x, 320)).filter(Boolean).slice(0, 200);
  }
  return String(raw ?? '')
    .split(/[,\n;]+/)
    .map((x) => schoonTekst(x, 320))
    .filter(Boolean)
    .slice(0, 200);
};

function normaliseerModus(raw: unknown): MailVerzendingModus {
  if (raw === 'persoonlijk_1op1') return 'persoonlijk_1op1';
  if (raw === 'open_cc') return 'open_cc';
  return 'verborgen_bcc';
}

function normaliseerUitsluitingen(raw: unknown): MailGroepUitsluitingen {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const lijst = (arr: unknown, max: number) =>
    Array.isArray(arr) ? [...new Set(arr.map((x) => schoonTekst(x, 300)).filter(Boolean))].slice(0, max) : [];
  return {
    afzenders: lijst(obj.afzenders, 500).map((a) => a.toLowerCase()),
    draden: lijst(obj.draden, 500),
    berichten: lijst(obj.berichten, 1000),
  };
}

function normaliseerBerichtenMeta(
  raw: unknown,
  toegestaan?: ReadonlySet<string>,
): Record<string, MailVastgezetBerichtMeta> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const uit: Record<string, MailVastgezetBerichtMeta> = {};
  let teller = 0;
  for (const [rawId, val] of Object.entries(raw as Record<string, unknown>)) {
    if (teller >= 1000) break;
    const id = schoonTekst(rawId, 300);
    if (!id || (toegestaan && !toegestaan.has(id))) continue;
    if (!val || typeof val !== 'object' || Array.isArray(val)) continue;
    const o = val as Record<string, unknown>;
    const onderwerp = schoonTekst(o.onderwerp, 240);
    const van = schoonTekst(o.van, 240);
    if (!onderwerp && !van) continue;
    const item: MailVastgezetBerichtMeta = { onderwerp, van };
    if (typeof o.ontvangenOp === 'number' && Number.isFinite(o.ontvangenOp) && o.ontvangenOp > 0) {
      item.ontvangenOp = Math.trunc(o.ontvangenOp);
    }
    const merk = schoonTekst(o.merk, 32).toLowerCase();
    if (merk) item.merk = merk;
    const accountAdres = schoonTekst(o.accountAdres, 140);
    if (accountAdres) item.accountAdres = accountAdres;
    uit[id] = item;
    teller += 1;
  }
  return teller > 0 ? uit : undefined;
}

function valideerFilterKnoop(
  knoop: unknown,
  diepte = 0,
): { ok: true; knoop: MailGroepFilterKnoop } | { ok: false; foutCode: string; fout: readonly [string, string] } {
  if (diepte > 8) {
    return {
      ok: false,
      foutCode: 'FILTER_TE_DIEP',
      fout: ['Правило фільтрації надто глибоке (макс. 8 рівнів).', 'De filterregel is te diep genest (max. 8 niveaus).'],
    };
  }
  if (!knoop || typeof knoop !== 'object' || Array.isArray(knoop)) {
    return { ok: true, knoop: { soort: 'groep', operator: 'ALLE', kinderen: [] } };
  }
  const o = knoop as Record<string, unknown>;
  if (o.soort === 'niet') {
    const kindRes = valideerFilterKnoop(o.kind, diepte + 1);
    if (!kindRes.ok) return kindRes;
    return { ok: true, knoop: { soort: 'niet', kind: kindRes.knoop } };
  }
  if (o.soort === 'groep') {
    const op = o.operator === 'EEN_VAN' ? 'EEN_VAN' : 'ALLE';
    const ruweKinderen = Array.isArray(o.kinderen) ? o.kinderen.slice(0, 60) : [];
    const kinderen: MailGroepFilterKnoop[] = [];
    for (const k of ruweKinderen) {
      const r = valideerFilterKnoop(k, diepte + 1);
      if (!r.ok) return r;
      kinderen.push(r.knoop);
    }
    const geldigeMappen = new Set<string>(MAIL_GROEP_MAP_BRONNEN.map((b) => b.id));
    const mappen = Array.isArray(o.mappen)
      ? [...new Set(o.mappen.map((m) => String(m || '').trim()).filter((m): m is MailGroepMapBron => geldigeMappen.has(m)))]
      : [];
    const labels = Array.isArray(o.labels)
      ? [...new Set(o.labels.map((l) => schoonTekst(l, 80).toUpperCase()).filter(Boolean))].slice(0, 100)
      : [];
    const kanalen = Array.isArray(o.kanalen)
      ? [...new Set(o.kanalen.map((k) => schoonTekst(k, 140).toLowerCase()).filter(Boolean))].slice(0, 100)
      : [];
    const ruwOp = o.opgenomen && typeof o.opgenomen === 'object' && !Array.isArray(o.opgenomen)
      ? (o.opgenomen as Record<string, unknown>)
      : null;
    const normLijst = (v: unknown, maxLen: number, maxItems: number, lower = false) =>
      Array.isArray(v)
        ? [...new Set(v.map((x) => {
            const s = schoonTekst(x, maxLen);
            return lower ? s.toLowerCase() : s;
          }).filter(Boolean))].slice(0, maxItems)
        : [];
    const opgenomenAfz = ruwOp ? normLijst(ruwOp.afzenders, 320, 500, true) : [];
    const opgenomenOnd = ruwOp ? normLijst(ruwOp.onderwerpen, 300, 500) : [];
    const opgenomenDraden = ruwOp ? normLijst(ruwOp.draden, 300, 500) : [];
    const opgenomenBerichten = ruwOp ? normLijst(ruwOp.berichten, 300, 1000) : [];
    const toegestaanMeta = new Set([...opgenomenBerichten, ...opgenomenDraden]);
    const berichtenMeta = ruwOp ? normaliseerBerichtenMeta(ruwOp.berichtenMeta, toegestaanMeta) : undefined;
    const handmatigeVolgorde = Array.isArray(o.handmatigeVolgorde)
      ? [...new Set(o.handmatigeVolgorde.map((x) => schoonTekst(x, 300)).filter(Boolean))].slice(0, 1000)
      : [];
    const knoopUit: MailGroepFilterKnoop = { soort: 'groep', operator: op, kinderen };
    if (mappen.length) knoopUit.mappen = mappen;
    if (labels.length) knoopUit.labels = labels;
    if (kanalen.length) knoopUit.kanalen = kanalen;
    if (handmatigeVolgorde.length) knoopUit.handmatigeVolgorde = handmatigeVolgorde;
    if (opgenomenAfz.length || opgenomenOnd.length || opgenomenDraden.length || opgenomenBerichten.length) {
      const opObj: Partial<MailGroepInsluitingen> = {};
      if (opgenomenAfz.length) opObj.afzenders = opgenomenAfz;
      if (opgenomenOnd.length) opObj.onderwerpen = opgenomenOnd;
      if (opgenomenDraden.length) opObj.draden = opgenomenDraden;
      if (opgenomenBerichten.length) opObj.berichten = opgenomenBerichten;
      if (berichtenMeta) opObj.berichtenMeta = berichtenMeta;
      knoopUit.opgenomen = opObj;
    }
    return { ok: true, knoop: knoopUit };
  }
  const veld = String(o.veld || 'van');
  if (veld === 'datum_bereik') {
    return {
      ok: true,
      knoop: {
        soort: 'voorwaarde',
        veld: 'datum_bereik',
        vanafMs: typeof o.vanafMs === 'number' && Number.isFinite(o.vanafMs) ? o.vanafMs : null,
        totMs: typeof o.totMs === 'number' && Number.isFinite(o.totMs) ? o.totMs : null,
      },
    };
  }
  if (veld === 'heeft_bijlage' || veld === 'ongelezen' || veld === 'ster') {
    return {
      ok: true,
      knoop: {
        soort: 'voorwaarde',
        veld,
        operator: o.operator === 'onwaar' ? 'onwaar' : 'waar',
      },
    };
  }
  const geldigeVelden = new Set([
    'van',
    'aan',
    'cc',
    'deelnemer',
    'onderwerp',
    'tekst',
    'domein',
    'categorie',
    'account_sleutel',
    'aanbieder',
    'adres_lijst',
  ]);
  const schoonVeld = (geldigeVelden.has(veld) ? veld : 'van') as Extract<
    MailGroepFilterKnoop,
    { soort: 'voorwaarde'; waarde: string }
  >['veld'];
  const op = String(o.operator || 'bevat');
  const geldigeOps = new Set(['bevat', 'gelijk', 'begint_met', 'eindigt_met', 'regex', 'in_lijst']);
  const schoonOp = (geldigeOps.has(op) ? op : 'bevat') as Extract<
    MailGroepFilterKnoop,
    { soort: 'voorwaarde'; waarde: string }
  >['operator'];
  const waarde = schoonTekst(o.waarde, 400);
  if (schoonOp === 'regex') {
    const check = valideerEnCompileerVeiligeRegex(waarde);
    if (!check.ok) return { ok: false, foutCode: check.foutCode, fout: check.fout };
  }
  const waarden = Array.isArray(o.waarden)
    ? o.waarden.map((x) => schoonTekst(x, 240)).filter(Boolean).slice(0, 200)
    : undefined;
  return {
    ok: true,
    knoop: {
      soort: 'voorwaarde',
      veld: schoonVeld,
      operator: schoonOp,
      waarde,
      ...(waarden?.length ? { waarden } : {}),
    },
  };
}

async function leesDagCapaciteit(
  userId: string,
  ruimte: 'prive' | 'technisch',
): Promise<Map<string, { ontvangers: number; berichten: number }>> {
  const r = await sys().query(
    `SELECT account_id, vervoer_soort, message_payload
     FROM app.mail_queue
     WHERE user_id = $1 AND ruimte = $2
       AND status IN ('sent', 'sending', 'scheduled')
       AND COALESCE(sent_at, created_at) >= now() - interval '24 hours'`,
    [userId, ruimte],
  );
  const perSleutel = new Map<string, { ontvangers: number; berichten: number }>();
  for (const rij of r.rows as Array<{
    account_id: string;
    vervoer_soort?: string;
    message_payload?: { to?: unknown[]; cc?: unknown[]; bcc?: unknown[] };
  }>) {
    const prefix = rij.vervoer_soort === 'microsoft' ? 'microsoft' : rij.vervoer_soort === 'smtp' ? 'imap' : 'google';
    const sleutel = `${prefix}:${String(rij.account_id || '')}`;
    const p = rij.message_payload || {};
    const aantal = Math.max(
      1,
      (Array.isArray(p.to) ? p.to.length : 0) + (Array.isArray(p.cc) ? p.cc.length : 0) + (Array.isArray(p.bcc) ? p.bcc.length : 0),
    );
    const cur = perSleutel.get(sleutel) || { ontvangers: 0, berichten: 0 };
    cur.ontvangers += aantal;
    cur.berichten += 1;
    perSleutel.set(sleutel, cur);
  }
  return perSleutel;
}

async function verzamelKanalen(
  deps: MailGroeperingDeps,
  userId: string,
  ruimte: 'prive' | 'technisch',
): Promise<{
  kanalen: MailKanaalPaspoort[];
  imapLijst: MailImapKoppelingPubliek[];
  kluisDicht: boolean;
}> {
  const [snapshot, connectors, imapLijst, capaciteit, indexKanalen, stand] = await Promise.all([
    googleSuiteMailProviderSnapshot(userId).catch(() => ({ accounts: [], inactiveAccounts: [], account: null })),
    deps.leesConnectorAccounts(userId).catch(() => [] as ConnectorAccountSamenvatting[]),
    mailImapLijst(userId, ruimte).catch(() => [] as MailImapKoppelingPubliek[]),
    leesDagCapaciteit(userId, ruimte),
    sys().query(
      `SELECT account_sleutel, max(account_id) AS account_id, max(kanaal_soort) AS kanaal_soort,
              max(kanaal_email) AS kanaal_email, max(kanaal_status) AS kanaal_status
       FROM app.mail_berichten_index
       WHERE user_id = $1 AND ruimte = $2
       GROUP BY account_sleutel`,
      [userId, ruimte],
    ),
    kluisStand({ userId, ruimte }).catch(() => 'uit' as const),
  ]);

  const kluisDicht = stand === 'gesloten';
  const kanalen: MailKanaalPaspoort[] = [];
  const bekendSleutels = new Set<string>();
  const bekendEmails = new Set<string>();

  const voegToe = (k: Omit<MailKanaalPaspoort, 'verzondenVandaagOntvangers' | 'verzondenVandaagBerichten'>) => {
    const cap = capaciteit.get(k.sleutel) || { ontvangers: 0, berichten: 0 };
    kanalen.push({
      ...k,
      verzondenVandaagOntvangers: cap.ontvangers,
      verzondenVandaagBerichten: cap.berichten,
    });
    bekendSleutels.add(k.sleutel);
    if (k.email) bekendEmails.add(k.email.toLowerCase());
  };

  for (const acc of (snapshot.accounts || []) as Array<{ id: string; email: string; status?: string }>) {
    const sleutel = `google:${acc.id}`;
    const soort = bepaalAanbiederSoort({ soort: 'google', email: acc.email });
    const grens = mailAanbiederGrensVoor({ soort: 'google', aanbieder: 'gmail', email: acc.email });
    voegToe({
      sleutel,
      accountId: acc.id,
      soort: 'google',
      aanbieder: 'gmail',
      aanbiederSoort: soort,
      merk: grens.merk,
      dienstNaam: grens.naam[0],
      email: String(acc.email || '').toLowerCase(),
      status: acc.status === 'reauth_required' ? 'herverbinden_nodig' : 'verbonden',
    });
  }

  for (const inactief of (snapshot.inactiveAccounts || []) as Array<{ id: string; email: string; status?: string; reasonCode?: string }>) {
    const email = String(inactief.email || '').toLowerCase();
    const sleutel = `google:${inactief.id}`;
    if (bekendSleutels.has(sleutel) || (email && bekendEmails.has(email))) continue;
    const soort = bepaalAanbiederSoort({ soort: 'google', email });
    const grens = mailAanbiederGrensVoor({ soort: 'google', aanbieder: 'gmail', email });
    voegToe({
      sleutel,
      accountId: inactief.id,
      soort: 'google',
      aanbieder: 'gmail',
      aanbiederSoort: soort,
      merk: grens.merk,
      dienstNaam: grens.naam[0],
      email,
      status: inactief.status === 'reauth_required' ? 'herverbinden_nodig' : 'ontkoppeld',
      foutCode: inactief.reasonCode || '',
    });
  }

  for (const c of connectors) {
    if (c.provider !== 'microsoft') continue;
    const sleutel = `microsoft:${c.id}`;
    const email = String(c.email || '').toLowerCase();
    if (bekendSleutels.has(sleutel)) continue;
    const status: MailKanaalStatus =
      c.status === 'connected' || c.status === 'initial_sync' || c.status === 'degraded'
        ? 'verbonden'
        : c.status === 'reauth_required'
          ? 'herverbinden_nodig'
          : 'ontkoppeld';
    const soort: MailAanbiederSoort = bepaalAanbiederSoort({ soort: 'microsoft', email });
    const grens = mailAanbiederGrensVoor({ soort: 'microsoft', aanbieder: 'outlook', email });
    voegToe({
      sleutel,
      accountId: c.id,
      soort: 'microsoft',
      aanbieder: 'outlook',
      aanbiederSoort: soort,
      merk: grens.merk,
      dienstNaam: grens.naam[0],
      email,
      status,
      foutCode: c.lastErrorCode || '',
    });
  }

  for (const m of imapLijst) {
    const sleutel = `imap:${m.id}`;
    const d = mailAanbieder(m.aanbieder);
    const soort = bepaalAanbiederSoort({ soort: 'imap', aanbieder: m.aanbieder, email: m.adres });
    const grens = mailAanbiederGrensVoor({ soort: 'imap', aanbieder: m.aanbieder, email: m.adres });
    let status: MailKanaalStatus = m.actief === false ? 'ontkoppeld' : 'verbonden';
    if (status === 'verbonden' && m.fout) status = 'herverbinden_nodig';
    if (status === 'verbonden' && kluisDicht) status = 'kluis_gesloten';
    voegToe({
      sleutel,
      accountId: m.id,
      soort: 'imap',
      aanbieder: m.aanbieder,
      aanbiederSoort: soort,
      merk: d?.merk || grens.merk,
      dienstNaam: d?.naam || grens.naam[0],
      email: m.adres.toLowerCase(),
      status,
      foutCode: m.fout || '',
    });
  }

  for (const rij of indexKanalen.rows as Array<{
    account_sleutel: string;
    account_id: string;
    kanaal_soort: string;
    kanaal_email: string;
    kanaal_status: string;
  }>) {
    if (bekendSleutels.has(rij.account_sleutel)) continue;
    const isGoogle = rij.account_sleutel.startsWith('google:') || rij.kanaal_soort === 'google';
    const isMs = rij.account_sleutel.startsWith('microsoft:') || rij.kanaal_soort === 'microsoft';
    const baseSoort: 'google' | 'microsoft' | 'imap' = isGoogle ? 'google' : isMs ? 'microsoft' : 'imap';
    const aanbiederNaam = isGoogle ? 'gmail' : isMs ? 'outlook' : rij.kanaal_soort;
    const grens = mailAanbiederGrensVoor({ soort: baseSoort, aanbieder: aanbiederNaam, email: rij.kanaal_email });
    const d = mailAanbieder(aanbiederNaam);
    voegToe({
      sleutel: rij.account_sleutel,
      accountId: rij.account_id,
      soort: baseSoort,
      aanbieder: aanbiederNaam,
      aanbiederSoort: bepaalAanbiederSoort({ soort: baseSoort, aanbieder: aanbiederNaam, email: rij.kanaal_email }),
      merk: d?.merk || grens.merk,
      dienstNaam: d?.naam || grens.naam[0],
      email: String(rij.kanaal_email || '').toLowerCase(),
      status: 'ontkoppeld',
    });
  }

  return { kanalen, imapLijst, kluisDicht };
}

type IndexUpsertRij = {
  accountSleutel: string;
  accountId: string;
  kanaalSoort: string;
  kanaalEmail: string;
  providerBerichtId: string;
  rfcBerichtId: string;
  gesprekId: string;
  afzenderNaam: string;
  afzenderEmail: string;
  aanLijst: string[];
  ccLijst: string[];
  onderwerp: string;
  uittreksel: string;
  categorie: string;
  ontvangenOpMs: number;
  ongelezen: boolean;
  ster: boolean;
  heeftBijlage: boolean;
  labelIds: string[];
  uitgaand: boolean;
  kanaalStatus: MailKanaalStatus;
};

async function upsertBerichtenInIndex(
  userId: string,
  ruimte: 'prive' | 'technisch',
  rijen: IndexUpsertRij[],
): Promise<void> {
  if (!rijen.length) return;
  for (let i = 0; i < rijen.length; i += 200) {
    const stuk = rijen.slice(i, i + 200);
    await sys().query(
      `INSERT INTO app.mail_berichten_index (
         user_id, ruimte, account_sleutel, account_id, kanaal_soort, kanaal_email,
         provider_bericht_id, rfc_bericht_id, gesprek_id, afzender_naam, afzender_email,
         aan_lijst, cc_lijst, onderwerp, uittreksel, categorie, ontvangen_op,
         ongelezen, ster, heeft_bijlage, label_ids, uitgaand, kanaal_status
       )
       SELECT
         $1, $2, u.account_sleutel, u.account_id, u.kanaal_soort, u.kanaal_email,
         u.provider_bericht_id, u.rfc_bericht_id, u.gesprek_id, u.afzender_naam, u.afzender_email,
         u.aan_lijst, u.cc_lijst, u.onderwerp, u.uittreksel, u.categorie, to_timestamp(u.ontvangen_op_ms / 1000.0),
         u.ongelezen, u.ster, u.heeft_bijlage, u.label_ids, u.uitgaand, u.kanaal_status
       FROM unnest(
         $3::text[], $4::text[], $5::text[], $6::text[], $7::text[], $8::text[],
         $9::text[], $10::text[], $11::text[], $12::jsonb[], $13::jsonb[], $14::text[],
         $15::text[], $16::text[], $17::double precision[], $18::boolean[], $19::boolean[],
         $20::boolean[], $21::jsonb[], $22::boolean[], $23::text[]
       ) AS u(
         account_sleutel, account_id, kanaal_soort, kanaal_email, provider_bericht_id, rfc_bericht_id,
         gesprek_id, afzender_naam, afzender_email, aan_lijst, cc_lijst, onderwerp,
         uittreksel, categorie, ontvangen_op_ms, ongelezen, ster, heeft_bijlage,
         label_ids, uitgaand, kanaal_status
       )
       ON CONFLICT (user_id, ruimte, account_sleutel, provider_bericht_id) DO UPDATE SET
         kanaal_email = CASE WHEN EXCLUDED.kanaal_email <> '' THEN EXCLUDED.kanaal_email ELSE app.mail_berichten_index.kanaal_email END,
         rfc_bericht_id = CASE WHEN EXCLUDED.rfc_bericht_id <> '' THEN EXCLUDED.rfc_bericht_id ELSE app.mail_berichten_index.rfc_bericht_id END,
         afzender_naam = COALESCE(NULLIF(EXCLUDED.afzender_naam, ''), app.mail_berichten_index.afzender_naam),
         afzender_email = COALESCE(NULLIF(EXCLUDED.afzender_email, ''), app.mail_berichten_index.afzender_email),
         onderwerp = EXCLUDED.onderwerp,
         uittreksel = EXCLUDED.uittreksel,
         ongelezen = EXCLUDED.ongelezen,
         ster = EXCLUDED.ster,
         heeft_bijlage = EXCLUDED.heeft_bijlage,
         label_ids = EXCLUDED.label_ids,
         kanaal_status = EXCLUDED.kanaal_status,
         bijgewerkt_op = now()`,
      [
        userId,
        ruimte,
        stuk.map((s) => s.accountSleutel.slice(0, 140)),
        stuk.map((s) => s.accountId.slice(0, 140)),
        stuk.map((s) => normKanaalSoortPg(s.kanaalSoort)),
        stuk.map((s) => s.kanaalEmail.slice(0, 320)),
        stuk.map((s) => s.providerBerichtId.slice(0, 300)),
        stuk.map((s) => s.rfcBerichtId.slice(0, 320)),
        stuk.map((s) => s.gesprekId.slice(0, 300)),
        stuk.map((s) => s.afzenderNaam.slice(0, 240)),
        stuk.map((s) => s.afzenderEmail.slice(0, 320)),
        stuk.map((s) => JSON.stringify(s.aanLijst)),
        stuk.map((s) => JSON.stringify(s.ccLijst)),
        stuk.map((s) => s.onderwerp.slice(0, 500)),
        stuk.map((s) => s.uittreksel.slice(0, 1200)),
        stuk.map((s) => s.categorie.slice(0, 64)),
        stuk.map((s) => (Number.isFinite(s.ontvangenOpMs) && s.ontvangenOpMs > 0 ? s.ontvangenOpMs : Date.now())),
        stuk.map((s) => s.ongelezen),
        stuk.map((s) => s.ster),
        stuk.map((s) => s.heeftBijlage),
        stuk.map((s) => JSON.stringify(s.labelIds)),
        stuk.map((s) => s.uitgaand),
        stuk.map((s) => s.kanaalStatus),
      ],
    );
  }
}

async function leesOpgeslagenGroepen(userId: string, ruimte: 'prive' | 'technisch'): Promise<Array<MailGroepDefinitie & { standaardAntwoordModus: MailVerzendingModus; standaardKanaalSleutel: string; beschrijving: string }>> {
  const r = await sys().query(
    `SELECT id, ouder_groep_id, naam, kleur, icoon, beschrijving, filter_json, uitgesloten_json,
            standaard_antwoord_modus, standaard_kanaal_sleutel, volgorde, actief
     FROM app.mail_groepen
     WHERE user_id = $1 AND ruimte = $2
     ORDER BY volgorde ASC, aangemaakt_op ASC`,
    [userId, ruimte],
  );
  return (r.rows as Array<Record<string, unknown>>).map((row) => ({
    id: String(row.id),
    ouderGroepId: row.ouder_groep_id ? String(row.ouder_groep_id) : null,
    naam: String(row.naam || ''),
    kleur: String(row.kleur || '#2563eb'),
    icoon: String(row.icoon || ''),
    beschrijving: String(row.beschrijving || ''),
    volgorde: Number(row.volgorde || 0),
    actief: row.actief !== false,
    filter: (row.filter_json as MailGroepFilterKnoop) || { soort: 'groep', operator: 'ALLE', kinderen: [] },
    uitgesloten: normaliseerUitsluitingen(row.uitgesloten_json),
    standaardAntwoordModus: normaliseerModus(row.standaard_antwoord_modus),
    standaardKanaalSleutel: String(row.standaard_kanaal_sleutel || ''),
  }));
}

async function leesGroepsverzendingKaarten(
  userId: string,
  ruimte: 'prive' | 'technisch',
  limiet = 50,
): Promise<MailGroepsverzendingKaart[]> {
  const r = await sys().query(
    `SELECT id, groep_id, modus, onderwerp_sjabloon, totaal_ontvangers, verzonden_aantal,
            in_wachtrij_aantal, mislukt_aantal, geannuleerd_aantal, beantwoord_aantal,
            status, volgende_gepland_op, aangemaakt_op, kanalen_json
     FROM app.mail_groepsverzendingen
     WHERE user_id = $1 AND ruimte = $2
     ORDER BY aangemaakt_op DESC
     LIMIT $3`,
    [userId, ruimte, Math.min(200, Math.max(1, limiet))],
  );
  return (r.rows as Array<Record<string, unknown>>).map((row) => ({
    id: String(row.id),
    groepId: row.groep_id ? String(row.groep_id) : null,
    modus: normaliseerModus(row.modus),
    onderwerp: String(row.onderwerp_sjabloon || ''),
    totaalOntvangers: Number(row.totaal_ontvangers || 0),
    verzondenAantal: Number(row.verzonden_aantal || 0),
    wachtrijAantal: Number(row.in_wachtrij_aantal || 0),
    misluktAantal: Number(row.mislukt_aantal || 0),
    geannuleerdAantal: Number(row.geannuleerd_aantal || 0),
    antwoordAantal: Number(row.beantwoord_aantal || 0),
    aangemaaktOp: row.aangemaakt_op ? new Date(String(row.aangemaakt_op)).getTime() : Date.now(),
    volgendeGeplandOp: row.volgende_gepland_op ? new Date(String(row.volgende_gepland_op)).getTime() : null,
    kanalen: Array.isArray(row.kanalen_json) ? row.kanalen_json : [],
  }));
}

function indexRijNaarBericht(
  row: Record<string, unknown>,
  kanaalPerSleutel: Map<string, MailKanaalPaspoort>,
): MailBerichtVoorGroep {
  const accountSleutel = String(row.account_sleutel || '');
  const k = kanaalPerSleutel.get(accountSleutel);
  const rawStatus = String(row.kanaal_status || 'verbonden');
  const status: MailKanaalStatus = k
    ? k.status
    : rawStatus === 'herverbinden_nodig' || rawStatus === 'kluis_gesloten' || rawStatus === 'ontkoppeld'
      ? rawStatus
      : 'ontkoppeld';
  const aanLijst = Array.isArray(row.aan_lijst) ? row.aan_lijst.map(String) : [];
  const ccLijst = Array.isArray(row.cc_lijst) ? row.cc_lijst.map(String) : [];
  const labelIds = Array.isArray(row.label_ids) ? row.label_ids.map(String) : [];
  const afzNaam = String(row.afzender_naam || '');
  const afzEmail = String(row.afzender_email || '');
  const van = afzNaam && afzEmail && afzNaam !== afzEmail ? `${afzNaam} <${afzEmail}>` : afzEmail || afzNaam;
  return {
    id: String(row.provider_bericht_id || row.id),
    draadId: String(row.gesprek_id || row.provider_bericht_id || row.id),
    rfcBerichtId: String(row.rfc_bericht_id || ''),
    accountSleutel,
    accountAdres: String(row.kanaal_email || k?.email || ''),
    aanbieder: String(row.kanaal_soort || k?.aanbieder || 'imap'),
    merk: k?.merk || normKanaalSoortPg(String(row.kanaal_soort || 'imap')),
    kanaalStatus: status,
    van,
    aan: aanLijst.join(', '),
    cc: ccLijst.join(', '),
    onderwerp: String(row.onderwerp || ''),
    uittreksel: String(row.uittreksel || ''),
    categorie: String(row.categorie || ''),
    ontvangenOp: row.ontvangen_op ? new Date(String(row.ontvangen_op)).getTime() : Date.now(),
    ongelezen: row.ongelezen === true,
    ster: row.ster === true,
    heeftBijlage: row.heeft_bijlage === true,
    labelIds,
    uitgaand: row.uitgaand === true,
    verzendingId: row.verzending_id ? String(row.verzending_id) : undefined,
  };
}

function bouwDoelenVoorGroepSend(
  body: Record<string, unknown>,
  berichten: readonly MailBerichtVoorGroep[],
  lidmaatschap: ReturnType<typeof berekenGroepLidmaatschap>,
  kanaalPerSleutel: Map<string, MailKanaalPaspoort>,
  uitgeslotenEmails: Set<string>,
): GroepOntvangerDoel[] {
  const handmatig = Array.isArray(body.ontvangers) ? body.ontvangers : null;
  if (handmatig && handmatig.length) {
    const out: GroepOntvangerDoel[] = [];
    for (const r of handmatig.slice(0, 20_000)) {
      if (!r || typeof r !== 'object') continue;
      const o = r as Record<string, unknown>;
      const email = schoonTekst(o.email, 320).toLowerCase();
      if (!email || !email.includes('@') || uitgeslotenEmails.has(email)) continue;
      out.push({
        email,
        naam: schoonTekst(o.naam, 240),
        bedrijf: schoonTekst(o.bedrijf, 240),
        bronKanaalSleutel: schoonTekst(o.bronKanaalSleutel, 140),
        bronBerichtId: schoonTekst(o.bronBerichtId, 300),
        laatsteBerichtCitaat: schoonTekst(o.laatsteBerichtCitaat, 800),
        categorie: schoonTekst(o.categorie, 64),
      });
    }
    return out;
  }

  const groepId = schoonTekst(body.groepId, 120);
  const subgroepId = schoonTekst(body.subgroepId, 120);
  const extraGroepIds = Array.isArray(body.extraGroepIds)
    ? body.extraGroepIds.map((x) => schoonTekst(x, 120)).filter(Boolean).slice(0, 40)
    : [];
  const doelGroepLijst = [
    ...(subgroepId ? [subgroepId] : groepId ? [groepId] : []),
    ...extraGroepIds,
  ].filter(Boolean);
  const doelIds = doelGroepLijst.length
    ? new Set(doelGroepLijst.flatMap((gid) => lidmaatschap.perGroep.get(gid) || []))
    : null;

  const eigenAdressen = new Set([...kanaalPerSleutel.values()].map((k) => k.email.toLowerCase()).filter(Boolean));
  const doelCategorie = schoonTekst(body.categorie, 64).toLowerCase();
  const uit: GroepOntvangerDoel[] = [];
  const gezien = new Set<string>();

  for (const b of berichten) {
    if (b.verzendingId || b.uitgaand) continue;
    if (doelIds && !doelIds.has(b.id)) continue;
    if (doelCategorie && String(b.categorie || '').toLowerCase() !== doelCategorie) continue;
    const m = /<([^<>@\s]+@[^<>@\s]+)>/.exec(b.van) || /^([^<>\s@]+@[^<>\s@]+)$/.exec(b.van.trim());
    const email = (m ? m[1] : '').trim().toLowerCase();
    if (!email || eigenAdressen.has(email) || uitgeslotenEmails.has(email) || gezien.has(email)) continue;
    gezien.add(email);
    const naamDeel = b.van.includes('<') ? b.van.slice(0, b.van.indexOf('<')).replace(/^"|"$/g, '').trim() : '';
    uit.push({
      email,
      naam: naamDeel,
      bedrijf: '',
      bronKanaalSleutel: b.accountSleutel,
      bronBerichtId: b.id,
      laatsteBerichtCitaat: String(b.uittreksel || '').slice(0, 400),
      categorie: b.categorie || '',
    });
  }
  return uit;
}

export function createMailGroeperingRoutes(deps: MailGroeperingDeps) {
  const authVan = async (ctx: Context) => {
    const res = await deps.requireSession(ctx.event, ctx.body);
    if ('errorCode' in res) return null;
    if (!TOEGESTANE_DIENSTEN.includes(res.service) || res.user.status !== 'approved') return null;
    return res;
  };

  const leesControle = (gebruiker: { user: SessieGebruiker }, body: unknown) =>
    rejectForeignOwnerUserId(gebruiker.user as never, body);

  const schrijfControle = (gebruiker: { user: SessieGebruiker }, body: unknown) =>
    rejectForeignOwnerUserId(gebruiker.user as never, body) || denyMutation(gebruiker.user as never, 'mail.write');

  return {
    'POST /api/owner/mail/postvak/overzicht': [async (ctx: Context) => {
      const g = await authVan(ctx);
      if (!g) return error('OWNER_MAIL_SESSION_REQUIRED', 403);
      const vreemd = leesControle(g, ctx.body);
      if (vreemd) return vreemd;

      const body = lichaam(ctx.body);
      const lade = ladeVereist(g.user.id);
      const ruimte: 'prive' | 'technisch' = lade.ruimte === 'technisch' ? 'technisch' : 'prive';
      const [groeperingActief, kanaalData] = await Promise.all([
        deps.vlagAan(g.user.id).catch(() => false),
        verzamelKanalen(deps, g.user.id, ruimte),
      ]);
      const { kanalen, imapLijst, kluisDicht } = kanaalData;
      const kanaalMap = new Map<string, MailKanaalPaspoort>(kanalen.map((k) => [k.sleutel, k]));
      const magSchrijven = can(g.user as never, 'mail.write');

      // Індексація свіжих листів із підключених джерел (без жодної зміни налаштувань для ролі viewer).
      if (magSchrijven) {
        const upserts: IndexUpsertRij[] = [];
        const heeftMicrosoftKanaal = [...kanaalMap.values()].some((k) => k.soort === 'microsoft');
        const connectorItems = heeftMicrosoftKanaal
          ? await deps.leesConnectorItems(g.user.id).catch(() => [] as ConnectorMailItemSamenvatting[])
          : [];
        for (const item of connectorItems) {
          if (item.source !== 'provider' || !item.mailAccountId) continue;
          const sleutelMs = `microsoft:${item.mailAccountId}`;
          const kMs = kanaalMap.get(sleutelMs);
          if (!kMs || kMs.soort !== 'microsoft') continue;
          upserts.push({
            accountSleutel: kMs.sleutel,
            accountId: kMs.accountId,
            kanaalSoort: 'microsoft',
            kanaalEmail: kMs.email,
            providerBerichtId: schoonTekst(item.providerMessageId || item.id, 300),
            rfcBerichtId: schoonTekst(item.internetMessageId || '', 320),
            gesprekId: schoonTekst(item.providerThreadId || item.id, 300),
            afzenderNaam: schoonTekst(item.senderName, 240),
            afzenderEmail: schoonTekst(item.senderEmail, 320).toLowerCase(),
            aanLijst: parseAdressenLijst(item.to),
            ccLijst: parseAdressenLijst(item.cc),
            onderwerp: schoonTekst(item.subject, 500),
            uittreksel: schoonTekst(item.body, 1200),
            categorie: schoonTekst(item.triage || '', 64),
            ontvangenOpMs: Number(item.receivedAt || Date.now()),
            ongelezen: Boolean(item.unread),
            ster: false,
            heeftBijlage: Boolean(item.hasAttachments),
            labelIds: Array.isArray(item.labelIds) ? item.labelIds.map((l) => schoonTekst(l, 64)) : [],
            uitgaand: false,
            kanaalStatus: kMs.status,
          });
        }

        // Прийняття обмеженого пакета заголовків Google-листів із активного клієнтського перегляду (лише власні облікові записи).
        if (Array.isArray(body.clientBerichten)) {
          for (const rb of body.clientBerichten.slice(0, 500)) {
            if (!rb || typeof rb !== 'object') continue;
            const o = rb as Record<string, unknown>;
            const rawAccountId = schoonTekst(o.accountId, 140);
            const kG = kanaalMap.get(`google:${rawAccountId}`);
            if (!kG) continue;
            const bid = schoonTekst(o.id, 300);
            if (!bid) continue;
            const fromRaw = schoonTekst(o.from, 320);
            const m = /<([^<>@\s]+@[^<>@\s]+)>/.exec(fromRaw) || /^([^<>\s@]+@[^<>\s@]+)$/.exec(fromRaw);
            upserts.push({
              accountSleutel: kG.sleutel,
              accountId: kG.accountId,
              kanaalSoort: 'google',
              kanaalEmail: kG.email,
              providerBerichtId: bid,
              rfcBerichtId: schoonTekst(o.rfcBerichtId || o.internetMessageId || '', 320),
              gesprekId: schoonTekst(o.threadId || bid, 300),
              afzenderNaam: fromRaw.includes('<') ? fromRaw.slice(0, fromRaw.indexOf('<')).trim() : fromRaw,
              afzenderEmail: (m ? m[1] : '').toLowerCase(),
              aanLijst: parseAdressenLijst(o.to),
              ccLijst: parseAdressenLijst(o.cc),
              onderwerp: schoonTekst(o.subject, 500),
              uittreksel: schoonTekst(o.snippet, 1200),
              categorie: schoonTekst(o.categorie || '', 64),
              ontvangenOpMs: Number(o.receivedAt || Date.now()),
              ongelezen: Boolean(o.unread),
              ster: Boolean(o.starred),
              heeftBijlage: Boolean(o.hasAttachments),
              labelIds: Array.isArray(o.labelIds) ? o.labelIds.map((l) => schoonTekst(l, 64)) : [],
              uitgaand: Array.isArray(o.labelIds) && o.labelIds.includes('SENT'),
              kanaalStatus: kG.status,
            });
          }
        }

        // Оновлення IMAP-заголовків лише коли явно попросили синхронізацію або не вказано ophalenImap: false і ключ відкритий.
        const rawMap = schoonTekst(body.map || 'inbox', 32).toLowerCase();
        const imapMap: ImapMapSoort =
          rawMap === 'sent' || rawMap === 'drafts' || rawMap === 'trash' || rawMap === 'spam' || rawMap === 'archive'
            ? rawMap
            : 'inbox';
        const imapMapLabel: Record<ImapMapSoort, string> = {
          inbox: 'INBOX',
          sent: 'SENT',
          drafts: 'DRAFT',
          trash: 'TRASH',
          spam: 'SPAM',
          archive: 'ARCHIVE',
        };
        if (body.ophalenImap === true && !kluisDicht) {
          for (const m of imapLijst.filter((k) => k.actief !== false).slice(0, 6)) {
            const sleutel = `imap:${m.id}`;
            const kImap = kanaalMap.get(sleutel);
            if (!kImap || kImap.status !== 'verbonden') continue;
            const resp = await mailImapBerichten(g.user.id, ruimte, m.id, 0, 25, undefined, imapMap).catch(() => ({ ok: false as const, fout: 'MAIL_IMAP_VERBINDING_MISLUKT' }));
            if (resp.ok) {
              for (const b of resp.berichten) {
                upserts.push({
                  accountSleutel: sleutel,
                  accountId: m.id,
                  kanaalSoort: normKanaalSoortPg(m.aanbieder),
                  kanaalEmail: m.adres.toLowerCase(),
                  providerBerichtId: imapMap === 'inbox' ? `imap-uid:${b.uid}` : `imap-uid:${imapMap}:${b.uid}`,
                  rfcBerichtId: '',
                  gesprekId: imapMap === 'inbox' ? `imap-uid:${b.uid}` : `imap-uid:${imapMap}:${b.uid}`,
                  afzenderNaam: schoonTekst(b.van, 240),
                  afzenderEmail: schoonTekst(b.vanAdres, 320).toLowerCase(),
                  aanLijst: parseAdressenLijst(b.aan),
                  ccLijst: [],
                  onderwerp: schoonTekst(b.onderwerp, 500),
                  uittreksel: '',
                  categorie: '',
                  ontvangenOpMs: Number(b.datum || Date.now()),
                  ongelezen: !b.gelezen,
                  ster: false,
                  heeftBijlage: Boolean(b.bijlage),
                  labelIds: b.gelezen ? [imapMapLabel[imapMap]] : [imapMapLabel[imapMap], 'UNREAD'],
                  uitgaand: imapMap === 'sent',
                  kanaalStatus: 'verbonden',
                });
              }
            } else {
              kImap.status = resp.fout === 'SLEUTELKLUIS_GESLOTEN' ? 'kluis_gesloten' : 'herverbinden_nodig';
              kImap.foutCode = resp.fout;
            }
          }
        }

        if (upserts.length) {
          await upsertBerichtenInIndex(g.user.id, ruimte, upserts).catch(() => undefined);
        }
      }

      const limiet = Math.min(500, Math.max(1, Number(body.limiet || 200)));
      const kanaalFilter = schoonTekst(body.kanaalSleutel, 140);
      const idxRijen = await sys().query(
        `SELECT id, account_sleutel, account_id, kanaal_soort, kanaal_email, provider_bericht_id,
                rfc_bericht_id, gesprek_id, afzender_naam, afzender_email, aan_lijst, cc_lijst,
                onderwerp, uittreksel, categorie, ontvangen_op, ongelezen, ster, heeft_bijlage,
                label_ids, uitgaand, verzending_id, kanaal_status
         FROM app.mail_berichten_index
         WHERE user_id = $1 AND ruimte = $2
           AND ($3 = '' OR account_sleutel = $3)
         ORDER BY ontvangen_op DESC
         LIMIT $4`,
        [g.user.id, ruimte, kanaalFilter === 'all' ? '' : kanaalFilter, limiet],
      );

      const berichten = (idxRijen.rows as Array<Record<string, unknown>>).map((row) => indexRijNaarBericht(row, kanaalMap));
      let groepen = groeperingActief ? await leesOpgeslagenGroepen(g.user.id, ruimte) : [];
      const bekendeIds = new Set(berichten.map((b) => b.id));
      for (const gr of groepen) {
        if (gr.actief === false || gr.filter?.soort !== 'groep' || !gr.filter.opgenomen?.berichtenMeta) continue;
        const metaMap = gr.filter.opgenomen.berichtenMeta;
        const pinIds = gr.filter.opgenomen.berichten || [];
        for (const pid of pinIds) {
          if (bekendeIds.has(pid)) continue;
          const m = metaMap[pid];
          if (!m) continue;
          bekendeIds.add(pid);
          berichten.push({
            id: pid,
            draadId: pid,
            rfcBerichtId: '',
            accountSleutel: '',
            accountAdres: m.accountAdres || '',
            aanbieder: m.merk || 'gmail',
            merk: m.merk || 'gmail',
            kanaalStatus: 'verbonden',
            van: m.van || '',
            aan: '',
            cc: '',
            onderwerp: m.onderwerp || '',
            uittreksel: '',
            categorie: '',
            ontvangenOp: m.ontvangenOp || 0,
            ongelezen: false,
            ster: false,
            heeftBijlage: false,
            labelIds: ['PINNED_META'],
            uitgaand: false,
          });
        }
      }
      const ontdubbeld = ontdubbelInkomendeBerichten(berichten);
      let legacyCompat = false;
      if (groeperingActief && groepen.length === 0) {
        const legacy = await leesMailFilterRegels(lade).catch(() => []);
        if (legacy.length) {
          legacyCompat = true;
          groepen = legacy.map((r) => ({
            ...vanOudeMailFilterRegel(r),
            beschrijving: '',
            standaardAntwoordModus: 'verborgen_bcc' as const,
            standaardKanaalSleutel: '',
          }));
        }
      }

      const actiefGroepen = groepen.filter((gr) => gr.actief !== false);
      const groepsBron = ontdubbeld.filter((b) => {
        const lbls = Array.isArray(b.labelIds) ? b.labelIds : [];
        return !lbls.includes('SPAM') && !lbls.includes('TRASH') && !lbls.includes('DRAFT');
      });
      const lidmaatschap = berekenGroepLidmaatschap(groepsBron, actiefGroepen);
      const [verzendingen, werkruimteStaat] = groeperingActief
        ? await Promise.all([
            leesGroepsverzendingKaarten(g.user.id, ruimte, 50),
            leesWerkruimteServerStaat(g.user.id, ruimte),
          ])
        : [[], maakLegeWerkruimteServerStaat()];
      const eenheden: MailLijstEenheid[] = vouwGroepsverzendingenSamen({
        berichten: ontdubbeld,
        lidmaatschap,
        verzendingen,
      });

      const ongelezenPerGroep = new Map<string, number>();
      for (const b of groepsBron) {
        if (!b.ongelezen) continue;
        for (const gid of lidmaatschap.perBericht.get(b.id) || []) {
          ongelezenPerGroep.set(gid, (ongelezenPerGroep.get(gid) || 0) + 1);
        }
      }

      const geselecteerdeGroep = schoonTekst(body.groepId, 120);
      const gefilterd = !geselecteerdeGroep
        ? eenheden
        : geselecteerdeGroep === 'zonder_groep'
          ? eenheden.filter((e) => e.soort === 'bericht' && lidmaatschap.zonderGroepIds.includes(e.bericht.id))
          : eenheden.filter((e) => e.groepIds.includes(geselecteerdeGroep));

      return json({
        ok: true,
        ruimte,
        groeperingActief,
        legacyCompat,
        kluisDicht,
        kanalen,
        groepen: groepen.map((gr) => ({
          ...gr,
          totaalAantal: (lidmaatschap.perGroep.get(gr.id) || []).length,
          ongelezenAantal: ongelezenPerGroep.get(gr.id) || 0,
        })),
        zonderGroepAantal: lidmaatschap.zonderGroepIds.length,
        eenheden: gefilterd,
        totaalEenheden: gefilterd.length,
        werkruimteStaat,
      });
    }],

    'POST /api/owner/mail/postvak/bericht': [async (ctx: Context) => {
      const g = await authVan(ctx);
      if (!g) return error('OWNER_MAIL_SESSION_REQUIRED', 403);
      const vreemd = leesControle(g, ctx.body);
      if (vreemd) return vreemd;

      const body = lichaam(ctx.body);
      const lade = ladeVereist(g.user.id);
      const ruimte: 'prive' | 'technisch' = lade.ruimte === 'technisch' ? 'technisch' : 'prive';
      const kanaalSleutel = schoonTekst(body.kanaalSleutel, 140);
      const providerBerichtId = schoonTekst(body.berichtId || body.id, 300);
      if (!providerBerichtId) return error('MAIL_MESSAGE_ID_REQUIRED', 400);

      const { kanalen } = await verzamelKanalen(deps, g.user.id, ruimte);
      const k = kanaalSleutel ? kanalen.find((c) => c.sleutel === kanaalSleutel) : undefined;
      const idxR = await sys().query(
        `SELECT * FROM app.mail_berichten_index
         WHERE user_id = $1 AND ruimte = $2 AND provider_bericht_id = $3
           AND ($4 = '' OR account_sleutel = $4)
         LIMIT 1`,
        [g.user.id, ruimte, providerBerichtId, kanaalSleutel],
      );
      const idx = idxR.rows[0] as Record<string, unknown> | undefined;
      const actiefKanaal = k || (idx ? kanalen.find((c) => c.sleutel === String(idx.account_sleutel)) : undefined);

      const imapMatch = /^imap-uid:(?:(inbox|sent|drafts|trash|spam|archive):)?(\d+)$/.exec(providerBerichtId);
      if (actiefKanaal?.soort === 'imap' && actiefKanaal.status === 'verbonden' && imapMatch) {
        const mapSoort = (imapMatch[1] as ImapMapSoort) || 'inbox';
        const uid = Number(imapMatch[2]);
        if (Number.isInteger(uid) && uid > 0) {
          const live = await mailImapBericht(g.user.id, ruimte, actiefKanaal.accountId, uid, undefined, mapSoort).catch(() => null);
          if (live && live.ok) {
            return json({ ok: true, bron: 'imap_live', kanaal: actiefKanaal, bericht: live.bericht });
          }
        }
      }

      if (actiefKanaal?.soort === 'microsoft' && actiefKanaal.status === 'verbonden') {
        const items = await deps.leesConnectorItems(g.user.id).catch(() => []);
        const hit = items.find((i) => i.mailAccountId === actiefKanaal.accountId && (i.providerMessageId === providerBerichtId || i.id === providerBerichtId));
        if (hit) {
          return json({
            ok: true,
            bron: 'microsoft_synced',
            kanaal: actiefKanaal,
            bericht: {
              id: hit.providerMessageId || hit.id,
              onderwerp: hit.subject,
              van: `${hit.senderName} <${hit.senderEmail}>`.trim(),
              aan: hit.to || '',
              cc: hit.cc || '',
              tekst: hit.body,
              datum: hit.receivedAt,
              ongelezen: hit.unread,
            },
          });
        }
      }

      if (!idx) return error('MAIL_MESSAGE_NOT_FOUND', 404);
      const kaart = indexRijNaarBericht(idx, new Map(kanalen.map((x) => [x.sleutel, x])));
      return json({
        ok: true,
        bron: kaart.kanaalStatus === 'verbonden' ? 'index' : 'geparkeerd_ontkoppeld',
        kanaal: actiefKanaal || null,
        herverbindenNodig: kaart.kanaalStatus !== 'verbonden',
        bericht: {
          id: kaart.id,
          onderwerp: kaart.onderwerp,
          van: kaart.van,
          aan: kaart.aan,
          cc: kaart.cc || '',
          tekst: kaart.uittreksel || '',
          datum: kaart.ontvangenOp,
          ongelezen: kaart.ongelezen,
          kanaalStatus: kaart.kanaalStatus,
        },
      });
    }],

    'POST /api/owner/mail/groepen/lijst': [async (ctx: Context) => {
      const g = await authVan(ctx);
      if (!g) return error('OWNER_MAIL_SESSION_REQUIRED', 403);
      const vreemd = leesControle(g, ctx.body);
      if (vreemd) return vreemd;
      if (!(await deps.vlagAan(g.user.id))) return error('MAIL_GROEPERING_NIET_ACTIEF', 404);

      const lade = ladeVereist(g.user.id);
      const ruimte: 'prive' | 'technisch' = lade.ruimte === 'technisch' ? 'technisch' : 'prive';
      const [groepen, verzendingen] = await Promise.all([
        leesOpgeslagenGroepen(g.user.id, ruimte),
        leesGroepsverzendingKaarten(g.user.id, ruimte, 50),
      ]);
      return json({ ok: true, groepen, verzendingen });
    }],

    'POST /api/owner/mail/groepen/opslaan': [async (ctx: Context) => {
      const g = await authVan(ctx);
      if (!g) return error('OWNER_MAIL_SESSION_REQUIRED', 403);
      const geweigerd = schrijfControle(g, ctx.body);
      if (geweigerd) return geweigerd;
      if (!(await deps.vlagAan(g.user.id))) return error('MAIL_GROEPERING_NIET_ACTIEF', 404);

      const body = lichaam(ctx.body);
      const lade = ladeVereist(g.user.id);
      const ruimte: 'prive' | 'technisch' = lade.ruimte === 'technisch' ? 'technisch' : 'prive';

      const id = uuidGeldig(body.id) || randomUUID();
      const naam = schoonTekst(body.naam, 120);
      if (!naam) return json({ ok: false, foutCode: 'GROEP_NAAM_VEREIST', fout: ['Введіть назву групи.', 'Geef de groep een naam.'] }, 400);

      const filterCheck = valideerFilterKnoop(body.filter);
      if (!filterCheck.ok) return json({ ok: false, foutCode: filterCheck.foutCode, fout: filterCheck.fout }, 400);

      const ouderGroepId = uuidGeldig(body.ouderGroepId) || null;
      const kleur = /^#[0-9a-fA-F]{3,8}$/.test(String(body.kleur || '').trim()) ? String(body.kleur).trim() : '#2563eb';
      const icoon = schoonTekst(body.icoon, 64);
      const beschrijving = schoonTekst(body.beschrijving, 500);
      const volgorde = Number.isFinite(Number(body.volgorde)) ? Math.max(-1000, Math.min(10_000, Math.trunc(Number(body.volgorde)))) : 0;
      const actief = body.actief !== false;
      const uitgesloten = normaliseerUitsluitingen(body.uitgesloten);
      const standaardAntwoordModus = normaliseerModus(body.standaardAntwoordModus);
      const standaardKanaalSleutel = schoonTekst(body.standaardKanaalSleutel, 140);

      const bestaande = await leesOpgeslagenGroepen(g.user.id, ruimte);
      if (ouderGroepId && !bestaande.some((b) => b.id === ouderGroepId)) {
        return json({ ok: false, foutCode: 'OUDER_GROEP_ONBEKEND', fout: ['Батьківську групу не знайдено.', 'Bovenliggende groep niet gevonden.'] }, 400);
      }

      const kandidaat: MailGroepDefinitie = {
        id,
        ouderGroepId,
        naam,
        kleur,
        icoon,
        volgorde,
        actief,
        filter: filterCheck.knoop,
        uitgesloten,
      };
      const boomLijst = [...bestaande.filter((b) => b.id !== id), kandidaat];
      const boomCheck = valideerGroepBoomGeenCyclus(boomLijst);
      if (!boomCheck.ok) {
        return json(
          {
            ok: false,
            foutCode: boomCheck.foutCode,
            fout: ['Неможливо зберегти ієрархію груп: виявлено циклічне вкладення.', 'Kan groepshiërarchie niet opslaan: kringverwijzing gedetecteerd.'],
          },
          400,
        );
      }

      await sys().query(
        `INSERT INTO app.mail_groepen (
           id, user_id, ruimte, ouder_groep_id, naam, kleur, icoon, beschrijving,
           filter_json, uitgesloten_json, standaard_antwoord_modus, standaard_kanaal_sleutel, volgorde, actief
         )
         VALUES ($1::uuid, $2, $3, $4::uuid, $5, $6, $7, $8, $9::jsonb, $10::jsonb, $11, $12, $13, $14)
         ON CONFLICT (id) DO UPDATE SET
           ouder_groep_id = EXCLUDED.ouder_groep_id,
           naam = EXCLUDED.naam,
           kleur = EXCLUDED.kleur,
           icoon = EXCLUDED.icoon,
           beschrijving = EXCLUDED.beschrijving,
           filter_json = EXCLUDED.filter_json,
           uitgesloten_json = EXCLUDED.uitgesloten_json,
           standaard_antwoord_modus = EXCLUDED.standaard_antwoord_modus,
           standaard_kanaal_sleutel = EXCLUDED.standaard_kanaal_sleutel,
           volgorde = EXCLUDED.volgorde,
           actief = EXCLUDED.actief,
           bijgewerkt_op = now()
         WHERE app.mail_groepen.user_id = $2 AND app.mail_groepen.ruimte = $3`,
        [
          id,
          g.user.id,
          ruimte,
          ouderGroepId,
          naam,
          kleur,
          icoon,
          beschrijving,
          JSON.stringify(filterCheck.knoop),
          JSON.stringify(uitgesloten),
          standaardAntwoordModus,
          standaardKanaalSleutel,
          volgorde,
          actief,
        ],
      );

      await deps.audit(g.user.id, 'owner.mail.groep.opgeslagen', 'success', {
        groepId: id,
        ouderGroepId: ouderGroepId || '',
        naam,
      });
      return json({
        ok: true,
        groep: { ...kandidaat, beschrijving, standaardAntwoordModus, standaardKanaalSleutel },
      });
    }],

    'POST /api/owner/mail/groepen/verwijderen': [async (ctx: Context) => {
      const g = await authVan(ctx);
      if (!g) return error('OWNER_MAIL_SESSION_REQUIRED', 403);
      const geweigerd = schrijfControle(g, ctx.body);
      if (geweigerd) return geweigerd;
      if (!(await deps.vlagAan(g.user.id))) return error('MAIL_GROEPERING_NIET_ACTIEF', 404);

      const id = uuidGeldig(lichaam(ctx.body).id);
      if (!id) return error('MAIL_GROEP_ONGELDIG', 400);
      const lade = ladeVereist(g.user.id);
      const ruimte: 'prive' | 'technisch' = lade.ruimte === 'technisch' ? 'technisch' : 'prive';
      const del = await sys().query(
        `DELETE FROM app.mail_groepen WHERE user_id = $1 AND ruimte = $2 AND id = $3::uuid RETURNING id`,
        [g.user.id, ruimte, id],
      );
      if (!(del.rowCount ?? 0)) return error('MAIL_GROEP_ONBEKEND', 404);
      await deps.audit(g.user.id, 'owner.mail.groep.verwijderd', 'success', { groepId: id });
      return json({ ok: true, id });
    }],

    'POST /api/owner/mail/groepen/uitsluiten': [async (ctx: Context) => {
      const g = await authVan(ctx);
      if (!g) return error('OWNER_MAIL_SESSION_REQUIRED', 403);
      const geweigerd = schrijfControle(g, ctx.body);
      if (geweigerd) return geweigerd;
      if (!(await deps.vlagAan(g.user.id))) return error('MAIL_GROEPERING_NIET_ACTIEF', 404);

      const body = lichaam(ctx.body);
      const groepId = uuidGeldig(body.groepId || body.id);
      if (!groepId) return error('MAIL_GROEP_ONGELDIG', 400);
      const lade = ladeVereist(g.user.id);
      const ruimte: 'prive' | 'technisch' = lade.ruimte === 'technisch' ? 'technisch' : 'prive';
      const r = await sys().query(
        `SELECT filter_json, uitgesloten_json FROM app.mail_groepen WHERE user_id = $1 AND ruimte = $2 AND id = $3::uuid`,
        [g.user.id, ruimte, groepId],
      );
      if (!r.rows[0]) return error('MAIL_GROEP_ONBEKEND', 404);

      const huidig = normaliseerUitsluitingen(r.rows[0].uitgesloten_json);
      const soort = body.soort === 'draden' ? 'draden' : body.soort === 'berichten' ? 'berichten' : 'afzenders';
      const ruwWaarde = schoonTekst(body.waarde, 300);
      const waarde = soort === 'afzenders' ? ruwWaarde.toLowerCase() : ruwWaarde;
      if (!waarde) return error('MAIL_UITSLUITEN_WAARDE_ONTBREEKT', 400);

      const actie = body.actie === 'verwijderen' ? 'verwijderen' : 'toevoegen';
      const lijst = new Set(huidig[soort]);
      if (actie === 'verwijderen') lijst.delete(waarde);
      else lijst.add(waarde);
      const nieuw: MailGroepUitsluitingen = { ...huidig, [soort]: [...lijst].slice(0, 1000) };

      const filterRes = valideerFilterKnoop(r.rows[0].filter_json);
      let bijgewerktFilter = filterRes.ok ? filterRes.knoop : ({ soort: 'groep', operator: 'ALLE', kinderen: [] } as MailGroepFilterKnoop);
      if (actie === 'toevoegen' && bijgewerktFilter.soort === 'groep' && bijgewerktFilter.opgenomen?.[soort]?.length) {
        const rest = bijgewerktFilter.opgenomen[soort]!.filter((v) => v !== waarde);
        const opObj: Partial<MailGroepInsluitingen> = { ...bijgewerktFilter.opgenomen };
        if (rest.length) opObj[soort] = rest;
        else delete opObj[soort];
        bijgewerktFilter = { ...bijgewerktFilter, opgenomen: Object.keys(opObj).length ? opObj : undefined };
      }

      await sys().query(
        `UPDATE app.mail_groepen SET filter_json = $4::jsonb, uitgesloten_json = $5::jsonb, bijgewerkt_op = now()
         WHERE user_id = $1 AND ruimte = $2 AND id = $3::uuid`,
        [g.user.id, ruimte, groepId, JSON.stringify(bijgewerktFilter), JSON.stringify(nieuw)],
      );
      await deps.audit(g.user.id, 'owner.mail.groep.uitgesloten', 'success', { groepId, soort, actie });
      return json({ ok: true, uitgesloten: nieuw });
    }],

    'POST /api/owner/mail/groepen/leden': [async (ctx: Context) => {
      const g = await authVan(ctx);
      if (!g) return error('OWNER_MAIL_SESSION_REQUIRED', 403);
      const geweigerd = schrijfControle(g, ctx.body);
      if (geweigerd) return geweigerd;
      if (!(await deps.vlagAan(g.user.id))) return error('MAIL_GROEPERING_NIET_ACTIEF', 404);

      const body = lichaam(ctx.body);
      const lade = ladeVereist(g.user.id);
      const ruimte: 'prive' | 'technisch' = lade.ruimte === 'technisch' ? 'technisch' : 'prive';
      const isOnderwerpenSoort = body.soort === 'onderwerpen';
      const soort: 'afzenders' | 'draden' | 'berichten' =
        body.soort === 'draden' ? 'draden' : body.soort === 'afzenders' ? 'afzenders' : 'berichten';
      const ruweWaarden = Array.isArray(body.waarden) ? body.waarden : body.waarde ? [body.waarde] : [];
      const waarden = [...new Set(
        ruweWaarden
          .map((x) => {
            const s = schoonTekst(x, 320);
            return !isOnderwerpenSoort && soort === 'afzenders' ? s.toLowerCase() : s;
          })
          .filter(Boolean),
      )].slice(0, 500);
      const extraAfzenders = Array.isArray(body.extraAfzenders)
        ? [...new Set(body.extraAfzenders.map((x) => schoonTekst(x, 320).toLowerCase()).filter(Boolean))].slice(0, 500)
        : [];
      const extraOnderwerpen = Array.isArray(body.extraOnderwerpen)
        ? [...new Set(body.extraOnderwerpen.map((x) => schoonTekst(x, 300)).filter(Boolean))].slice(0, 500)
        : [];
      if (!waarden.length && !extraAfzenders.length && !extraOnderwerpen.length) {
        return error('MAIL_UITSLUITEN_WAARDE_ONTBREEKT', 400);
      }

      const groepen = await leesOpgeslagenGroepen(g.user.id, ruimte);
      const groepMap = new Map(groepen.map((gr) => [gr.id, gr]));
      const ruwToe = Array.isArray(body.toevoegenGroepIds) ? body.toevoegenGroepIds : [];
      const ruwVer = Array.isArray(body.verwijderenGroepIds) ? body.verwijderenGroepIds : [];
      const verwijderSubVanOuder = uuidGeldig(body.verwijderSubgroepenVanOuderId);
      const plaatsVoorBerichtId = schoonTekst(body.plaatsVoorBerichtId, 300);
      const plaatsNaBerichtId = schoonTekst(body.plaatsNaBerichtId, 300);
      const toeSet = new Set<string>();
      for (const rawId of ruwToe) {
        const gid = uuidGeldig(rawId);
        if (!gid || !groepMap.has(gid)) continue;
        if (soort === 'afzenders' || isOnderwerpenSoort) toeSet.add(gid);
        else for (const anc of verzamelVoorouderGroepIds(groepen, gid)) toeSet.add(anc);
      }
      if (verwijderSubVanOuder && groepMap.has(verwijderSubVanOuder)) {
        for (const anc of verzamelVoorouderGroepIds(groepen, verwijderSubVanOuder)) toeSet.add(anc);
      }
      const verSet = new Set<string>();
      for (const rawId of ruwVer) {
        const gid = uuidGeldig(rawId);
        if (gid && groepMap.has(gid) && !toeSet.has(gid)) verSet.add(gid);
      }
      if (verwijderSubVanOuder && groepMap.has(verwijderSubVanOuder)) {
        const kindSet = new Set<string>([verwijderSubVanOuder]);
        let gegroeid = true;
        while (gegroeid) {
          gegroeid = false;
          for (const gr of groepen) {
            if (gr.ouderGroepId && kindSet.has(gr.ouderGroepId) && !kindSet.has(gr.id)) {
              kindSet.add(gr.id);
              if (!toeSet.has(gr.id)) verSet.add(gr.id);
              gegroeid = true;
            }
          }
        }
      }
      if (!toeSet.size && !verSet.size) return error('MAIL_GROEP_ONGELDIG', 400);

      const uitsluitenBijVerwijderen = body.uitsluitenBijVerwijderen !== false;
      const inkomendeMeta = normaliseerBerichtenMeta(body.berichtenMeta);
      const mutatieIds = [...new Set([...toeSet, ...verSet])];
      const cli = await sys().connect();
      try {
        await cli.query('BEGIN');
        for (const gid of mutatieIds) {
          const gr = groepMap.get(gid)!;
          const basisFilter: Extract<MailGroepFilterKnoop, { soort: 'groep' }> =
            gr.filter && gr.filter.soort === 'groep'
              ? { ...gr.filter }
              : { soort: 'groep', operator: 'ALLE', kinderen: gr.filter ? [gr.filter] : [] };
          const curOp: Partial<MailGroepInsluitingen> = { ...(basisFilter.opgenomen || {}) };
          const curUit = normaliseerUitsluitingen(gr.uitgesloten);
          const opLijst = new Set(isOnderwerpenSoort ? (curOp.onderwerpen || []) : (curOp[soort] || []));
          const uitLijst = new Set(curUit[soort] || []);
          const metaWerk: Record<string, MailVastgezetBerichtMeta> = { ...(curOp.berichtenMeta || {}) };

          if (toeSet.has(gid)) {
            for (const w of waarden) {
              opLijst.add(w);
              if (!isOnderwerpenSoort) {
                uitLijst.delete(w);
                if ((soort === 'berichten' || soort === 'draden') && inkomendeMeta?.[w]) {
                  metaWerk[w] = inkomendeMeta[w];
                }
              }
            }
            if (extraAfzenders.length) {
              const afzSet = new Set(isOnderwerpenSoort || soort !== 'afzenders' ? (curOp.afzenders || []) : [...opLijst]);
              const uitAfzSet = new Set(curUit.afzenders || []);
              for (const ea of extraAfzenders) {
                if (soort === 'afzenders' && !isOnderwerpenSoort) opLijst.add(ea);
                else afzSet.add(ea);
                if (soort === 'afzenders' && !isOnderwerpenSoort) uitLijst.delete(ea);
                else uitAfzSet.delete(ea);
              }
              if (soort !== 'afzenders' || isOnderwerpenSoort) {
                curOp.afzenders = [...afzSet].slice(0, 500);
                curUit.afzenders = [...uitAfzSet].slice(0, 1000);
              }
            }
            if (extraOnderwerpen.length) {
              const ondSet = new Set(isOnderwerpenSoort ? [...opLijst] : (curOp.onderwerpen || []));
              for (const eo of extraOnderwerpen) {
                if (isOnderwerpenSoort) opLijst.add(eo);
                else ondSet.add(eo);
              }
              if (!isOnderwerpenSoort) curOp.onderwerpen = [...ondSet].slice(0, 500);
            }
          } else if (verSet.has(gid)) {
            for (const w of waarden) {
              opLijst.delete(w);
              if (!isOnderwerpenSoort) {
                if (soort === 'berichten' || soort === 'draden') delete metaWerk[w];
                if (uitsluitenBijVerwijderen) uitLijst.add(w);
              }
            }
          }

          if (opLijst.size) {
            if (isOnderwerpenSoort) curOp.onderwerpen = [...opLijst].slice(0, 500);
            else curOp[soort] = [...opLijst].slice(0, 1000);
          } else {
            if (isOnderwerpenSoort) delete curOp.onderwerpen;
            else delete curOp[soort];
          }
          const bewaardMeta = normaliseerBerichtenMeta(
            metaWerk,
            new Set([...(curOp.berichten || []), ...(curOp.draden || [])]),
          );
          if (bewaardMeta) curOp.berichtenMeta = bewaardMeta;
          else delete curOp.berichtenMeta;
          let volgendeVolgorde = Array.isArray(basisFilter.handmatigeVolgorde) ? [...basisFilter.handmatigeVolgorde] : [];
          if (toeSet.has(gid) && !isOnderwerpenSoort && soort === 'berichten' && (plaatsVoorBerichtId || plaatsNaBerichtId)) {
            const verplaatsSet = new Set(waarden);
            volgendeVolgorde = volgendeVolgorde.filter((id) => !verplaatsSet.has(id));
            const ankerId = plaatsVoorBerichtId || plaatsNaBerichtId;
            const ankerIdx = volgendeVolgorde.indexOf(ankerId);
            if (ankerIdx >= 0) {
              const invoegIdx = plaatsVoorBerichtId ? ankerIdx : ankerIdx + 1;
              volgendeVolgorde.splice(invoegIdx, 0, ...waarden);
            } else {
              if (plaatsVoorBerichtId) volgendeVolgorde.push(...waarden, plaatsVoorBerichtId);
              else volgendeVolgorde.push(plaatsNaBerichtId, ...waarden);
            }
            volgendeVolgorde = [...new Set(volgendeVolgorde)].slice(0, 1000);
          } else if (verSet.has(gid) && !isOnderwerpenSoort && soort === 'berichten' && volgendeVolgorde.length) {
            const rmSet = new Set(waarden);
            volgendeVolgorde = volgendeVolgorde.filter((id) => !rmSet.has(id));
          }
          const nieuwFilter: MailGroepFilterKnoop = {
            ...basisFilter,
            ...(volgendeVolgorde.length ? { handmatigeVolgorde: volgendeVolgorde } : { handmatigeVolgorde: undefined }),
            opgenomen: Object.keys(curOp).length ? curOp : undefined,
          };
          const nieuwUit: MailGroepUitsluitingen = isOnderwerpenSoort
            ? curUit
            : {
                ...curUit,
                [soort]: [...uitLijst].slice(0, 1000),
              };
          await cli.query(
            `UPDATE app.mail_groepen
             SET filter_json = $4::jsonb, uitgesloten_json = $5::jsonb, bijgewerkt_op = now()
             WHERE user_id = $1 AND ruimte = $2 AND id = $3::uuid`,
            [g.user.id, ruimte, gid, JSON.stringify(nieuwFilter), JSON.stringify(nieuwUit)],
          );
        }
        await cli.query('COMMIT');
      } catch (e) {
        await cli.query('ROLLBACK').catch(() => undefined);
        throw e;
      } finally {
        cli.release();
      }

      const bijgewerkt = await leesOpgeslagenGroepen(g.user.id, ruimte);
      await deps.audit(g.user.id, 'owner.mail.groep.opgeslagen', 'success', {
        actie: 'leden',
        soort,
        aantalWaarden: waarden.length,
        toegevoegdAan: [...toeSet],
        verwijderdUit: [...verSet],
      });
      return json({ ok: true, groepen: bijgewerkt });
    }],

    'POST /api/owner/mail/groepen/vluchtplan': [async (ctx: Context) => {
      const g = await authVan(ctx);
      if (!g) return error('OWNER_MAIL_SESSION_REQUIRED', 403);
      const vreemd = leesControle(g, ctx.body);
      if (vreemd) return vreemd;
      if (!(await deps.vlagAan(g.user.id))) return error('MAIL_GROEPERING_NIET_ACTIEF', 404);

      const body = lichaam(ctx.body);
      const lade = ladeVereist(g.user.id);
      const ruimte: 'prive' | 'technisch' = lade.ruimte === 'technisch' ? 'technisch' : 'prive';
      const [{ kanalen }, groepen] = await Promise.all([
        verzamelKanalen(deps, g.user.id, ruimte),
        leesOpgeslagenGroepen(g.user.id, ruimte),
      ]);
      const kanaalMap = new Map<string, MailKanaalPaspoort>(kanalen.map((k) => [k.sleutel, k]));
      const idxRijen = await sys().query(
        `SELECT * FROM app.mail_berichten_index WHERE user_id = $1 AND ruimte = $2 ORDER BY ontvangen_op DESC LIMIT 2000`,
        [g.user.id, ruimte],
      );
      const berichten = (idxRijen.rows as Array<Record<string, unknown>>).map((r) => indexRijNaarBericht(r, kanaalMap));
      const lidmaatschap = berekenGroepLidmaatschap(berichten, groepen);
      const uitgeslotenEmails = new Set(
        (Array.isArray(body.uitgeslotenEmails) ? body.uitgeslotenEmails : []).map((x) => schoonTekst(x, 320).toLowerCase()).filter(Boolean),
      );
      const doelen = bouwDoelenVoorGroepSend(body, berichten, lidmaatschap, kanaalMap, uitgeslotenEmails);
      const modus = normaliseerModus(body.modus);
      const rolPerEmail = new Map<string, 'to' | 'cc' | 'bcc'>();
      if (body.rolPerEmail && typeof body.rolPerEmail === 'object' && !Array.isArray(body.rolPerEmail)) {
        for (const [emailKey, rolVal] of Object.entries(body.rolPerEmail as Record<string, unknown>)) {
          const emailNorm = schoonTekst(emailKey, 320).toLowerCase();
          if (!emailNorm) continue;
          if (rolVal === 'to' || rolVal === 'cc' || rolVal === 'bcc') rolPerEmail.set(emailNorm, rolVal);
        }
      }
      if (rolPerEmail.size > 0 && modus !== 'persoonlijk_1op1') {
        let openAantal = 0;
        for (const d of doelen) {
          const r = rolPerEmail.get(d.email.toLowerCase()) || (modus === 'open_cc' ? 'cc' : 'bcc');
          if (r === 'to' || r === 'cc') openAantal += 1;
        }
        if (openAantal > OPEN_CC_VEILIGE_GRENS) {
          return json(
            {
              ok: false,
              foutCode: 'OPEN_CC_BOVEN_VEILIGE_GRENS',
              fout: [
                `Відкритий список Кому/Копія обмежено до ${OPEN_CC_VEILIGE_GRENS} адрес для захисту конфіденційності.`,
                `Openbare Aan/CC is beperkt tot ${OPEN_CC_VEILIGE_GRENS} adressen.`,
              ],
            },
            400,
          );
        }
      }
      const vasteAfzenderKanaalSleutel = schoonTekst(body.vasteAfzenderKanaalSleutel, 140) || undefined;
      const vluchtplan = berekenGroepsverzendingVluchtplan({
        modus,
        ontvangers: doelen,
        kanalen,
        vasteAfzenderKanaalSleutel,
      });

      return json({
        ok: true,
        kanalen,
        openCcVeiligeGrens: OPEN_CC_VEILIGE_GRENS,
        ontvangersAantal: doelen.length,
        vluchtplan,
      });
    }],

    'POST /api/owner/mail/groepen/verzenden': [async (ctx: Context) => {
      const g = await authVan(ctx);
      if (!g) return error('OWNER_MAIL_SESSION_REQUIRED', 403);
      const geweigerd = schrijfControle(g, ctx.body);
      if (geweigerd) return geweigerd;
      if (!(await deps.vlagAan(g.user.id))) return error('MAIL_GROEPERING_NIET_ACTIEF', 404);
      if (!(await rateLimit(`mail-groepsverzending:${g.user.id}`, 30, 600, { failClosed: true })).ok) {
        return error('RATE_LIMITED', 429);
      }

      const body = lichaam(ctx.body);
      const bewaarDraadOnderwerp = body.bewaarDraadOnderwerp === true;
      const handmatigeOnderwerp = schoonTekst(body.onderwerp, 500);
      const onderwerpPerEmail = new Map<string, string>();
      if (body.onderwerpPerEmail && typeof body.onderwerpPerEmail === 'object' && !Array.isArray(body.onderwerpPerEmail)) {
        for (const [emailKey, subjVal] of Object.entries(body.onderwerpPerEmail as Record<string, unknown>)) {
          const emailNorm = schoonTekst(emailKey, 320).toLowerCase();
          const subjNorm = normaliseerAntwoordOnderwerp(schoonTekst(subjVal, 500), true);
          if (emailNorm && subjNorm) onderwerpPerEmail.set(emailNorm, subjNorm);
        }
      }
      const draadIdPerEmail = new Map<string, string>();
      if (body.draadIdPerEmail && typeof body.draadIdPerEmail === 'object' && !Array.isArray(body.draadIdPerEmail)) {
        for (const [emailKey, tidVal] of Object.entries(body.draadIdPerEmail as Record<string, unknown>)) {
          const emailNorm = schoonTekst(emailKey, 320).toLowerCase();
          const tidNorm = schoonTekst(tidVal, 300);
          if (emailNorm && tidNorm) draadIdPerEmail.set(emailNorm, tidNorm);
        }
      }
      const eersteDraadOnderwerp = onderwerpPerEmail.values().next().value || '';
      const onderwerpSjabloon = handmatigeOnderwerp || (bewaarDraadOnderwerp ? eersteDraadOnderwerp : '');
      const tekstSjabloon = String(body.tekst ?? '').replace(/\u0000/g, '').slice(0, 40_000).trim();
      const htmlSjabloon = typeof body.html === 'string' ? body.html.replace(/\u0000/g, '').slice(0, 80_000) : '';
      if ((!onderwerpSjabloon && !bewaarDraadOnderwerp) || !tekstSjabloon) {
        return json(
          { ok: false, foutCode: 'INHOUD_VEREIST', fout: ['Заповніть тему й текст відповіді.', 'Vul zowel een onderwerp als berichttekst in.'] },
          400,
        );
      }

      const fromAliasEmail = schoonTekst(body.fromAliasEmail, 320) || undefined;
      const fromDisplayName = schoonTekst(body.fromDisplayName, 160) || undefined;
      const rawBijlagen = Array.isArray(body.bijlagen)
        ? body.bijlagen
        : Array.isArray(body.attachments)
          ? body.attachments
          : [];
      const attachments = rawBijlagen
        .filter((b): b is Record<string, unknown> => Boolean(b && typeof b === 'object'))
        .slice(0, 20)
        .map((b) => ({
          filename: schoonTekst(b.filename, 200) || 'bijlage',
          contentType: schoonTekst(b.contentType, 120) || 'application/octet-stream',
          data: typeof b.data === 'string' ? b.data : '',
        }))
        .filter((b) => Boolean(b.data));

      const lade = ladeVereist(g.user.id);
      const ruimte: 'prive' | 'technisch' = lade.ruimte === 'technisch' ? 'technisch' : 'prive';
      const [{ kanalen }, groepen] = await Promise.all([
        verzamelKanalen(deps, g.user.id, ruimte),
        leesOpgeslagenGroepen(g.user.id, ruimte),
      ]);
      const kanaalMap = new Map<string, MailKanaalPaspoort>(kanalen.map((k) => [k.sleutel, k]));
      const idxRijen = await sys().query(
        `SELECT * FROM app.mail_berichten_index WHERE user_id = $1 AND ruimte = $2 ORDER BY ontvangen_op DESC LIMIT 2000`,
        [g.user.id, ruimte],
      );
      const berichten = (idxRijen.rows as Array<Record<string, unknown>>).map((r) => indexRijNaarBericht(r, kanaalMap));
      const lidmaatschap = berekenGroepLidmaatschap(berichten, groepen);
      const uitgeslotenEmails = new Set(
        (Array.isArray(body.uitgeslotenEmails) ? body.uitgeslotenEmails : []).map((x) => schoonTekst(x, 320).toLowerCase()).filter(Boolean),
      );
      const doelen = bouwDoelenVoorGroepSend(body, berichten, lidmaatschap, kanaalMap, uitgeslotenEmails);
      const modus = normaliseerModus(body.modus);
      const rolPerEmail = new Map<string, 'to' | 'cc' | 'bcc'>();
      if (body.rolPerEmail && typeof body.rolPerEmail === 'object' && !Array.isArray(body.rolPerEmail)) {
        for (const [emailKey, rolVal] of Object.entries(body.rolPerEmail as Record<string, unknown>)) {
          const emailNorm = schoonTekst(emailKey, 320).toLowerCase();
          if (!emailNorm) continue;
          if (rolVal === 'to' || rolVal === 'cc' || rolVal === 'bcc') rolPerEmail.set(emailNorm, rolVal);
        }
      }
      if (rolPerEmail.size > 0 && modus !== 'persoonlijk_1op1') {
        let openAantal = 0;
        for (const d of doelen) {
          const r = rolPerEmail.get(d.email.toLowerCase()) || (modus === 'open_cc' ? 'cc' : 'bcc');
          if (r === 'to' || r === 'cc') openAantal += 1;
        }
        if (openAantal > OPEN_CC_VEILIGE_GRENS) {
          return json(
            {
              ok: false,
              foutCode: 'OPEN_CC_BOVEN_VEILIGE_GRENS',
              fout: [
                `Відкритий список Кому/Копія обмежено до ${OPEN_CC_VEILIGE_GRENS} адрес для захисту конфіденційності.`,
                `Openbare Aan/CC is beperkt tot ${OPEN_CC_VEILIGE_GRENS} adressen.`,
              ],
            },
            400,
          );
        }
      }
      const vasteAfzenderKanaalSleutel = schoonTekst(body.vasteAfzenderKanaalSleutel, 140) || undefined;
      const vluchtplan = berekenGroepsverzendingVluchtplan({
        modus,
        ontvangers: doelen,
        kanalen,
        vasteAfzenderKanaalSleutel,
      });

      if (!vluchtplan.ok) {
        return json({ ok: false, foutCode: vluchtplan.foutCode, fout: vluchtplan.uitleg, overgeslagenOntkoppeld: vluchtplan.overgeslagenOntkoppeld }, 400);
      }

      const groepId = uuidGeldig(body.groepId) || null;
      const berichtMapVoorSend = new Map(berichten.map((b) => [b.id, b]));
      for (const d of doelen) {
        const emL = d.email.toLowerCase();
        const bron = d.bronBerichtId ? berichtMapVoorSend.get(d.bronBerichtId) : undefined;
        if (bron) {
          if (!onderwerpPerEmail.has(emL) && bron.onderwerp) {
            const gen = normaliseerAntwoordOnderwerp(bron.onderwerp, true);
            if (gen) onderwerpPerEmail.set(emL, gen);
          }
          if (!draadIdPerEmail.has(emL) && bron.draadId) {
            draadIdPerEmail.set(emL, bron.draadId);
          }
        }
      }
      const effectiefOverzichtOnderwerp =
        onderwerpSjabloon || onderwerpPerEmail.values().next().value || 'Re:';
      if (!effectiefOverzichtOnderwerp) {
        return json(
          { ok: false, foutCode: 'INHOUD_VEREIST', fout: ['Заповніть тему й текст відповіді.', 'Vul zowel een onderwerp als berichttekst in.'] },
          400,
        );
      }

      const hoofdRoute = vluchtplan.kanalRoutes[0];
      const hoofdKanaal = kanaalMap.get(hoofdRoute.kanaalSleutel) || kanalen[0];
      const verzendingId = randomUUID();
      const gebruikteKanalenJson = vluchtplan.kanalRoutes.map((r) => {
        const k = kanaalMap.get(r.kanaalSleutel);
        return {
          kanaalSleutel: r.kanaalSleutel,
          accountId: k?.accountId || r.kanaalSleutel,
          berichtId: verzendingId,
          email: r.email,
          merk: r.merk,
          aanbieder: k?.aanbieder || r.merk,
          status: k?.status || ('verbonden' as const),
        };
      });
      const geplandOpRaw = Number(body.geplandOp || 0);
      const handmatigGeplandMs = Number.isFinite(geplandOpRaw) && geplandOpRaw > Date.now() + 5_000 ? Math.floor(geplandOpRaw) : 0;
      const eersteVolgendeMs = handmatigGeplandMs > 0
        ? handmatigGeplandMs
        : (vluchtplan.pakketten.find((p) => p.inWachtrijVolgendeDag)?.geplandOpMs ?? null);
      const initStatus = handmatigGeplandMs > 0 || (vluchtplan.totaalWachtrijVolgendeDag > 0 && vluchtplan.totaalDirectVandaag === 0)
        ? 'gepland_limiet'
        : 'wachtend';

      await sys().query(
        `INSERT INTO app.mail_groepsverzendingen (
           id, user_id, ruimte, groep_id, afzender_kanaal_sleutel, afzender_account_id,
           afzender_kanaal_soort, afzender_email, modus, onderwerp_sjabloon, tekst_sjabloon,
           totaal_ontvangers, in_wachtrij_aantal, status, volgende_gepland_op,
           uitleg_uk, uitleg_nl, vluchtplan_json, kanalen_json
         )
         VALUES ($1::uuid, $2, $3, $4::uuid, $5, $6, $7, $8, $9, $10, $11, $12, $12, $13,
                 CASE WHEN $14::double precision IS NULL THEN NULL ELSE to_timestamp($14::double precision / 1000.0) END,
                 $15, $16, $17::jsonb, $18::jsonb)`,
        [
          verzendingId,
          g.user.id,
          ruimte,
          groepId,
          hoofdKanaal.sleutel,
          hoofdKanaal.accountId,
          hoofdKanaal.soort,
          hoofdKanaal.email,
          modus,
          effectiefOverzichtOnderwerp,
          tekstSjabloon,
          vluchtplan.totaalTeVerzenden,
          initStatus,
          eersteVolgendeMs,
          vluchtplan.samenvatting[0].slice(0, 1200),
          vluchtplan.samenvatting[1].slice(0, 1200),
          JSON.stringify({ ...vluchtplan, pakketten: undefined }),
          JSON.stringify(gebruikteKanalenJson),
        ],
      );

      // Запис усіх отримувачів у БД пакетами через UNNEST та групування черг по кожному провайдеру.
      type OntvangerInsert = {
        id: string;
        email: string;
        naam: string;
        bedrijf: string;
        afzenderKanaalSleutel: string;
        afzenderEmail: string;
        onderwerp: string;
        tekst: string;
        geplandOpMs: number;
        html: string;
        pakketSleutel: number;
      };
      const ontvangerRijen: OntvangerInsert[] = [];
      const wachtrijPerKanaal = new Map<
        string,
        {
          accountId: string;
          vervoerSoort: MailKanaalVervoer;
          items: Array<{
            ontvangerIds: string[];
            to?: string;
            cc?: string;
            bcc?: string;
            subject: string;
            html: string;
            plainText: string;
            sendAtMs: number;
            requestId: string;
            threadId?: string;
          }>;
        }
      >();

      const reqBasis = schoonTekst(body.requestId, 60) || `gv-${verzendingId.slice(0, 12)}`;
      for (const pakket of vluchtplan.pakketten) {
        const effectiefGeplandMs = handmatigGeplandMs > 0 ? Math.max(pakket.geplandOpMs, handmatigGeplandMs) : pakket.geplandOpMs;
        const kanaal = kanaalMap.get(pakket.kanaalSleutel);
        if (!kanaal) continue;
        const vervoerSoort: MailKanaalVervoer = kanaal.soort === 'microsoft' ? 'microsoft' : kanaal.soort === 'imap' ? 'smtp' : 'google';
        let wBucket = wachtrijPerKanaal.get(kanaal.sleutel);
        if (!wBucket) {
          wBucket = { accountId: kanaal.accountId, vervoerSoort, items: [] };
          wachtrijPerKanaal.set(kanaal.sleutel, wBucket);
        }

        const pakketOntvangerMeta: Array<{
          oid: string;
          email: string;
          subject: string;
          threadId?: string;
          html: string;
          plainText: string;
        }> = [];
        for (const o of pakket.ontvangers) {
          const oid = randomUUID();
          const emL = o.email.toLowerCase();
          const eigenDraadSubj = onderwerpPerEmail.get(emL) || '';
          const eigenDraadId = draadIdPerEmail.get(emL) || '';
          const gebruikEigenDraad = Boolean(bewaarDraadOnderwerp && eigenDraadSubj && !handmatigeOnderwerp);
          const itemSubjSjabloon = gebruikEigenDraad ? eigenDraadSubj : (handmatigeOnderwerp || eigenDraadSubj || effectiefOverzichtOnderwerp);
          const ingevuld =
            modus === 'persoonlijk_1op1'
              ? vulPersoonlijkSjabloonIn({
                  onderwerpSjabloon: itemSubjSjabloon,
                  tekstSjabloon,
                  htmlSjabloon,
                  context: {
                    naam: o.naam,
                    email: o.email,
                    bedrijf: o.bedrijf,
                    laatsteBerichtCitaat: o.laatsteBerichtCitaat,
                    onderwerp: eigenDraadSubj || itemSubjSjabloon,
                  },
                })
              : {
                  onderwerp: itemSubjSjabloon,
                  plainText: tekstSjabloon,
                  html: htmlSjabloon || `<p>${tekstSjabloon.replace(/</g, '&lt;').replace(/\n/g, '<br>')}</p>`,
                };
          const cleanSubj = ingevuld.onderwerp.slice(0, 500);
          ontvangerRijen.push({
            id: oid,
            email: o.email,
            naam: o.naam || '',
            bedrijf: o.bedrijf || '',
            afzenderKanaalSleutel: kanaal.sleutel,
            afzenderEmail: kanaal.email,
            onderwerp: cleanSubj,
            tekst: ingevuld.plainText.slice(0, 40_000),
            geplandOpMs: effectiefGeplandMs,
            html: ingevuld.html,
            pakketSleutel: pakket.volgordeNr,
          });
          pakketOntvangerMeta.push({
            oid,
            email: o.email,
            subject: cleanSubj,
            ...(bewaarDraadOnderwerp && eigenDraadId ? { threadId: eigenDraadId } : {}),
            html: ingevuld.html,
            plainText: ingevuld.plainText.slice(0, 40_000),
          });
        }

        if (modus === 'persoonlijk_1op1') {
          for (let i = 0; i < pakketOntvangerMeta.length; i += 1) {
            const m = pakketOntvangerMeta[i];
            wBucket.items.push({
              ontvangerIds: [m.oid],
              to: m.email,
              subject: m.subject,
              html: m.html,
              plainText: m.plainText,
              ...(m.threadId ? { threadId: m.threadId } : {}),
              sendAtMs: effectiefGeplandMs,
              requestId: `${reqBasis}:p:${pakket.volgordeNr}:${i}`,
            });
          }
        } else if (bewaarDraadOnderwerp && !handmatigeOnderwerp) {
          // Розбиваємо пачку за темою/гілкою, щоб кожна відповідь зберігала свою історію (Re: ...) без змішування різних тем
          const perDraad = new Map<string, typeof pakketOntvangerMeta>();
          for (const m of pakketOntvangerMeta) {
            const k = `${m.threadId || ''}::${m.subject}`;
            const arr = perDraad.get(k) || [];
            arr.push(m);
            perDraad.set(k, arr);
          }
          let subNr = 0;
          for (const [, leden] of perDraad) {
            subNr += 1;
            const toList: string[] = [];
            const ccList: string[] = [];
            const bccList: string[] = [];
            leden.forEach((x, idx) => {
              const explicit = rolPerEmail.get(x.email.toLowerCase());
              const role = explicit ?? (modus === 'open_cc' ? (idx === 0 ? 'to' : 'cc') : 'bcc');
              if (role === 'to') toList.push(x.email);
              else if (role === 'cc') ccList.push(x.email);
              else bccList.push(x.email);
            });
            wBucket.items.push({
              ontvangerIds: leden.map((x) => x.oid),
              ...(toList.length ? { to: toList.join(', ') } : {}),
              ...(ccList.length ? { cc: ccList.join(', ') } : {}),
              ...(bccList.length ? { bcc: bccList.join(', ') } : {}),
              subject: leden[0].subject,
              html: leden[0].html,
              plainText: leden[0].plainText,
              ...(leden[0].threadId ? { threadId: leden[0].threadId } : {}),
              sendAtMs: effectiefGeplandMs,
              requestId: `${reqBasis}:${modus === 'open_cc' ? 'cc' : 'bcc'}:${pakket.volgordeNr}:${subNr}`,
            });
          }
        } else {
          const normHtml = htmlSjabloon || `<p>${tekstSjabloon.replace(/</g, '&lt;').replace(/\n/g, '<br>')}</p>`;
          const toList: string[] = [];
          const ccList: string[] = [];
          const bccList: string[] = [];
          pakketOntvangerMeta.forEach((x, idx) => {
            const explicit = rolPerEmail.get(x.email.toLowerCase());
            const role = explicit ?? (modus === 'open_cc' ? (idx === 0 ? 'to' : 'cc') : 'bcc');
            if (role === 'to') toList.push(x.email);
            else if (role === 'cc') ccList.push(x.email);
            else bccList.push(x.email);
          });
          wBucket.items.push({
            ontvangerIds: pakketOntvangerMeta.map((x) => x.oid),
            ...(toList.length ? { to: toList.join(', ') } : {}),
            ...(ccList.length ? { cc: ccList.join(', ') } : {}),
            ...(bccList.length ? { bcc: bccList.join(', ') } : {}),
            subject: effectiefOverzichtOnderwerp,
            html: normHtml,
            plainText: tekstSjabloon,
            sendAtMs: effectiefGeplandMs,
            requestId: `${reqBasis}:${modus === 'open_cc' ? 'cc' : 'bcc'}:${pakket.volgordeNr}`,
          });
        }
      }

      for (let off = 0; off < ontvangerRijen.length; off += 2000) {
        const stuk = ontvangerRijen.slice(off, off + 2000);
        await sys().query(
          `INSERT INTO app.mail_groepsverzending_ontvangers (
             id, user_id, ruimte, verzending_id, ontvanger_email, ontvanger_naam, bedrijf,
             afzender_kanaal_sleutel, afzender_email, persoonlijk_onderwerp, persoonlijke_tekst,
             status, gepland_op
           )
           SELECT u.id, $1, $2, $3::uuid, u.email, u.naam, u.bedrijf, u.kanaal, u.afzender,
                  u.onderwerp, u.tekst, 'in_wachtrij', to_timestamp(u.gepland_ms / 1000.0)
           FROM unnest(
             $4::uuid[], $5::text[], $6::text[], $7::text[], $8::text[],
             $9::text[], $10::text[], $11::text[], $12::double precision[]
           ) AS u(id, email, naam, bedrijf, kanaal, afzender, onderwerp, tekst, gepland_ms)`,
          [
            g.user.id,
            ruimte,
            verzendingId,
            stuk.map((s) => s.id),
            stuk.map((s) => s.email.slice(0, 320)),
            stuk.map((s) => s.naam.slice(0, 240)),
            stuk.map((s) => s.bedrijf.slice(0, 240)),
            stuk.map((s) => s.afzenderKanaalSleutel.slice(0, 140)),
            stuk.map((s) => s.afzenderEmail.slice(0, 320)),
            stuk.map((s) => s.onderwerp.slice(0, 500)),
            stuk.map((s) => s.tekst.slice(0, 40_000)),
            stuk.map((s) => s.geplandOpMs),
          ],
        );
      }

      for (const [, bucket] of wachtrijPerKanaal) {
        const res = await enqueueGroepWachtrijVeel({
          userId: g.user.id,
          ruimte,
          accountId: bucket.accountId,
          vervoerSoort: bucket.vervoerSoort,
          verzendingId,
          fromAliasEmail,
          fromDisplayName,
          attachments: attachments.length ? attachments : undefined,
          items: bucket.items,
        });
        if (!res.ok) return error(res.error, 400);
      }

      // Один зведений індексний рядок, щоб 10 000 листів не засмічували вхідні / надіслані.
      await sys().query(
        `INSERT INTO app.mail_berichten_index (
           user_id, ruimte, account_sleutel, account_id, kanaal_soort, kanaal_email,
           provider_bericht_id, rfc_bericht_id, gesprek_id, afzender_naam, afzender_email,
           aan_lijst, cc_lijst, onderwerp, uittreksel, categorie, ontvangen_op,
           ongelezen, ster, heeft_bijlage, label_ids, uitgaand, verzending_id, kanaal_status
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, '', $7, $8, $6, '[]'::jsonb, '[]'::jsonb,
                 $9, $10, '', now(), false, false, false, '["SENT"]'::jsonb, true, $11::uuid, 'verbonden')
         ON CONFLICT (user_id, ruimte, account_sleutel, provider_bericht_id) DO NOTHING`,
        [
          g.user.id,
          ruimte,
          hoofdKanaal.sleutel,
          hoofdKanaal.accountId,
          normKanaalSoortPg(hoofdKanaal.aanbieder || hoofdKanaal.soort),
          hoofdKanaal.email,
          `gv:${verzendingId}`,
          hoofdKanaal.dienstNaam,
          effectiefOverzichtOnderwerp,
          vluchtplan.samenvatting[0].slice(0, 1200),
          verzendingId,
        ],
      ).catch(() => undefined);

      if (body.directUitvoeren === true && handmatigGeplandMs === 0) {
        await runMailQueue(Math.min(10, Math.max(1, vluchtplan.pakketten.filter((p) => !p.inWachtrijVolgendeDag).length))).catch(() => undefined);
      }
      await herberekenGroepsverzendingStatus(verzendingId);
      const kaarten = await leesGroepsverzendingKaarten(g.user.id, ruimte, 10);
      const kaart = kaarten.find((x) => x.id === verzendingId) || kaarten[0];

      await deps.audit(g.user.id, 'owner.mail.groepsverzending.gestart', 'success', {
        verzendingId,
        modus,
        totaalOntvangers: vluchtplan.totaalTeVerzenden,
        direct: vluchtplan.totaalDirectVandaag,
        wachtrijVolgendeDag: vluchtplan.totaalWachtrijVolgendeDag,
      });

      return json({ ok: true, verzendingId, verzending: kaart, vluchtplan });
    }],

    'POST /api/owner/mail/groepen/verzending/ontvangers': [async (ctx: Context) => {
      const g = await authVan(ctx);
      if (!g) return error('OWNER_MAIL_SESSION_REQUIRED', 403);
      const vreemd = leesControle(g, ctx.body);
      if (vreemd) return vreemd;
      if (!(await deps.vlagAan(g.user.id))) return error('MAIL_GROEPERING_NIET_ACTIEF', 404);

      const body = lichaam(ctx.body);
      const verzendingId = uuidGeldig(body.verzendingId || body.id);
      if (!verzendingId) return error('MAIL_GROEPSVERZENDING_ONGELDIG', 400);

      const lade = ladeVereist(g.user.id);
      const ruimte: 'prive' | 'technisch' = lade.ruimte === 'technisch' ? 'technisch' : 'prive';
      const zoek = schoonTekst(body.zoek, 120).toLowerCase();
      const statusFilter = schoonTekst(body.status, 32);
      const limiet = Math.min(200, Math.max(1, Number(body.limiet || 50)));
      const pagina = Math.max(0, Number(body.pagina || 0));

      const [totaalR, lijstR] = await Promise.all([
        sys().query(
          `SELECT count(*)::int AS totaal
           FROM app.mail_groepsverzending_ontvangers
           WHERE user_id = $1 AND ruimte = $2 AND verzending_id = $3::uuid
             AND ($4 = '' OR status = $4)
             AND ($5 = '' OR lower(ontvanger_email) LIKE '%' || $5 || '%' OR lower(ontvanger_naam) LIKE '%' || $5 || '%')`,
          [g.user.id, ruimte, verzendingId, statusFilter, zoek],
        ),
        sys().query(
          `SELECT id, ontvanger_email, ontvanger_naam, bedrijf, afzender_kanaal_sleutel, afzender_email,
                  persoonlijk_onderwerp, persoonlijke_tekst, status, gepland_op, verzonden_op, beantwoord_op, fout_code
           FROM app.mail_groepsverzending_ontvangers
           WHERE user_id = $1 AND ruimte = $2 AND verzending_id = $3::uuid
             AND ($4 = '' OR status = $4)
             AND ($5 = '' OR lower(ontvanger_email) LIKE '%' || $5 || '%' OR lower(ontvanger_naam) LIKE '%' || $5 || '%')
           ORDER BY aangemaakt_op ASC
           LIMIT $6 OFFSET $7`,
          [g.user.id, ruimte, verzendingId, statusFilter, zoek, limiet, pagina * limiet],
        ),
      ]);

      return json({
        ok: true,
        totaal: Number(totaalR.rows[0]?.totaal || 0),
        pagina,
        limiet,
        ontvangers: (lijstR.rows as Array<Record<string, unknown>>).map((row) => ({
          id: String(row.id),
          email: String(row.ontvanger_email || ''),
          naam: String(row.ontvanger_naam || ''),
          bedrijf: String(row.bedrijf || ''),
          afzenderKanaalSleutel: String(row.afzender_kanaal_sleutel || ''),
          afzenderEmail: String(row.afzender_email || ''),
          onderwerp: String(row.persoonlijk_onderwerp || ''),
          tekst: String(row.persoonlijke_tekst || ''),
          status: String(row.status || 'in_wachtrij'),
          geplandOp: row.gepland_op ? new Date(String(row.gepland_op)).getTime() : null,
          verzondenOp: row.verzonden_op ? new Date(String(row.verzonden_op)).getTime() : null,
          beantwoordOp: row.beantwoord_op ? new Date(String(row.beantwoord_op)).getTime() : null,
          foutCode: String(row.fout_code || ''),
        })),
      });
    }],

    'POST /api/owner/mail/groepen/verzending/annuleren': [async (ctx: Context) => {
      const g = await authVan(ctx);
      if (!g) return error('OWNER_MAIL_SESSION_REQUIRED', 403);
      const geweigerd = schrijfControle(g, ctx.body);
      if (geweigerd) return geweigerd;
      if (!(await deps.vlagAan(g.user.id))) return error('MAIL_GROEPERING_NIET_ACTIEF', 404);

      const verzendingId = uuidGeldig(lichaam(ctx.body).verzendingId || lichaam(ctx.body).id);
      if (!verzendingId) return error('MAIL_GROEPSVERZENDING_ONGELDIG', 400);
      const lade = ladeVereist(g.user.id);
      const ruimte: 'prive' | 'technisch' = lade.ruimte === 'technisch' ? 'technisch' : 'prive';

      const qUpd = await sys().query(
        `UPDATE app.mail_queue
         SET status = 'cancelled', updated_at = now()
         WHERE user_id = $1 AND ruimte = $2 AND verzending_id = $3::uuid AND status = 'scheduled'
         RETURNING id`,
        [g.user.id, ruimte, verzendingId],
      );
      const oUpd = await sys().query(
        `UPDATE app.mail_groepsverzending_ontvangers
         SET status = 'geannuleerd', bijgewerkt_op = now()
         WHERE user_id = $1 AND ruimte = $2 AND verzending_id = $3::uuid AND status = 'in_wachtrij'
         RETURNING id`,
        [g.user.id, ruimte, verzendingId],
      );
      await herberekenGroepsverzendingStatus(verzendingId);
      const kaarten = await leesGroepsverzendingKaarten(g.user.id, ruimte, 20);
      const verzending = kaarten.find((k) => k.id === verzendingId) || null;
      if (!verzending) return error('MAIL_GROEPSVERZENDING_ONBEKEND', 404);

      await deps.audit(g.user.id, 'owner.mail.groepsverzending.geannuleerd', 'success', {
        verzendingId,
        wachtrijGeannuleerd: qUpd.rowCount ?? 0,
        ontvangersGeannuleerd: oUpd.rowCount ?? 0,
      });
      return json({
        ok: true,
        wachtrijGeannuleerd: qUpd.rowCount ?? 0,
        ontvangersGeannuleerd: oUpd.rowCount ?? 0,
        verzending,
      });
    }],

    'POST /api/owner/mail/groepen/werkruimte-staat/laden': [async (ctx: Context) => {
      const g = await authVan(ctx);
      if (!g) return error('OWNER_MAIL_SESSION_REQUIRED', 403);
      const vreemd = leesControle(g, ctx.body);
      if (vreemd) return vreemd;

      const lade = ladeVereist(g.user.id);
      const ruimte: 'prive' | 'technisch' = lade.ruimte === 'technisch' ? 'technisch' : 'prive';
      const staat = await leesWerkruimteServerStaat(g.user.id, ruimte);
      return json({ ok: true, ruimte, staat });
    }],

    'POST /api/owner/mail/groepen/werkruimte-staat/opslaan': [async (ctx: Context) => {
      const g = await authVan(ctx);
      if (!g) return error('OWNER_MAIL_SESSION_REQUIRED', 403);
      const geweigerd = schrijfControle(g, ctx.body);
      if (geweigerd) return geweigerd;
      if (!(await deps.vlagAan(g.user.id))) return error('MAIL_GROEPERING_NIET_ACTIEF', 409);
      if (!(await rateLimit(`mail-werkruimte-staat:${g.user.id}`, 120, 60, { failClosed: false })).ok) {
        return error('RATE_LIMITED', 429);
      }

      const body = lichaam(ctx.body);
      const ruweStaat = body.staat && typeof body.staat === 'object' ? body.staat : body;
      const genorm = normaliseerWerkruimteServerStaat(ruweStaat);
      for (const concept of Object.values(genorm.bewerkerConcepten)) {
        if (concept.gewist) continue;
        const filterCheck = valideerFilterKnoop(concept.filterBoom);
        if (!filterCheck.ok) {
          return json({ ok: false, foutCode: filterCheck.foutCode, fout: filterCheck.fout }, 400);
        }
        concept.filterBoom = filterCheck.knoop.soort === 'groep'
          ? filterCheck.knoop
          : { soort: 'groep', operator: 'ALLE', kinderen: [filterCheck.knoop] };
      }

      const lade = ladeVereist(g.user.id);
      const ruimte: 'prive' | 'technisch' = lade.ruimte === 'technisch' ? 'technisch' : 'prive';
      const opgeslagen = await schrijfWerkruimteServerStaat(g.user.id, ruimte, genorm);
      if (!opgeslagen) return error('MAIL_WERKRUIMTE_STAAT_OPSLAAN_MISLUKT', 500);
      return json({ ok: true, ruimte, staat: opgeslagen });
    }],
  };
}
