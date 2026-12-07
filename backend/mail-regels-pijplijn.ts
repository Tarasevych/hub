/**
 * VERRIJK-001 (Хвиля 3A): Конвеєр збагачення «Пошта/Вкладення → Хмара → CRM → Календар/Завдання»
 * та правила фільтрації з `shared/mail-acties.ts`.
 *
 * Виконується виключно в межах `Lade (userId, ruimte)` через `inLade`, під прапорцем `crm-ecosysteem-dossier-v1`
 * (типово вимкненим), із суворою відмовою при закритій `Sleutelkluis` на кроці CRM (`207 SLEUTELKLUIS_GESLOTEN`):
 * кроки Пошти й Хмари завершуються та зберігаються нормально, а незашифровані ПДн CRM не записуються поза DEK.
 *
 * Pijplijn Post/Bijlage → Cloud → CRM → Agenda/Taken binnen `Lade` (`inLade`) achter vlag `crm-ecosysteem-dossier-v1`.
 */
import { createHash, randomBytes } from 'node:crypto';
import { db, error, json, rateLimit, storage } from '../server/platform';
import { isAlleenLezen } from '../server/platform/context';
import type { RouterMiddleware, RouterRoutes } from '../server/platform/router';
import { alsGebruiker } from './ai-toestemmingen';
import { journaalSchrijf } from './beheer-journaal';
import { gebeurtenisAanmaken } from './agenda-google';
import {
  inLade,
  registreerEcosysteemKoppeling,
  type EcosysteemKoppelingRij,
  type RegistreerKoppelingParams,
} from './ecosysteem-koppelingen';
import { leesKlantgegevens, schrijfKlantopdracht } from './klantrelatiebeheer-opslag';
import { denyMutation, rejectForeignOwnerUserId } from './rbac';
import { cloudVoorvoegsel, metLade as metAgendaLade } from './ruimte-cloud-agenda';
import { gegevensLade } from './ruimte-scheiding';
import { kluisStand, sleutelOpen } from './sleutelkluis';
import { geldigeTijdzone, legeVorm, normaliseerVorm, vormFouten } from '../shared/agenda-model';
import { mimeToegestaan, schoneNaam, veiligeMime, veiligUploadMime } from '../shared/cloud-vnext-model';
import { bouwMrUri, parseMrUri } from '../shared/ecosysteem-uri';
import {
  MAIL_FILTER_GRENZEN,
  MAIL_TRANSPORT_GRENZEN,
  evalueerMailRegels,
  valideerMailFilterVoorwaarden,
  valideerSnoozeTot,
  type MailFilterKandidaat,
  type MailFilterRegel,
  type MailFocusLevel,
} from '../shared/mail-acties';
import { hoortBij, ladeFilter, ladeVelden, type DeelbareDienst, type Lade } from '../shared/ruimte-scheiding';
import type { KluisStand } from '../shared/sleutelkluis';

export const CRM_ECOSYSTEEM_DOSSIER_VLAG = 'crm-ecosysteem-dossier-v1';

const REGELS_TABEL = 'mail_filter_regels_v1';
const PIJPLIJN_TABEL = 'mail_pijplijn_uitvoeringen_v1';
const CLOUD_ITEMS_TABEL = 'cloud_items_v1';

type Q = Parameters<Parameters<typeof alsGebruiker>[1]>[0];
type SessieGebruiker = { id: string; email?: string; role?: string; status: string };
export type MailPijplijnRequireSession = (
  event: Record<string, unknown>,
  body: unknown,
) => Promise<{ service: string; user: SessieGebruiker } | { errorCode: string }>;

let testVlagOverride: ((userId: string) => Promise<boolean> | boolean) | null = null;

export function zetMailPijplijnVlagVoorTest(
  fn: ((userId: string) => Promise<boolean> | boolean) | null,
): void {
  testVlagOverride = fn;
}

let vlagResolver: ((userId: string) => Promise<boolean> | boolean) | null = null;

export function zetMailPijplijnVlagResolver(
  fn: ((userId: string) => Promise<boolean> | boolean) | null,
): void {
  vlagResolver = fn;
}

export async function isCrmEcosysteemDossierAan(userId: string): Promise<boolean> {
  if (!userId) return false;
  const fn = testVlagOverride ?? vlagResolver;
  if (!fn) return false;
  try {
    return Boolean(await fn(userId));
  } catch {
    return false;
  }
}

export class MailPijplijnFout extends Error {
  constructor(
    public code: string,
    public status = 400,
    public extra?: Record<string, unknown>,
  ) {
    super(code);
  }
}

const bodyOf = (body: unknown): Record<string, unknown> =>
  body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>) : {};

const schoon = (v: unknown, max = 500): string =>
  String(v ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, max);

const veiligAccountId = (v: string): boolean => /^[A-Za-z0-9._:@+-]{2,300}$/.test(v);
const veiligBerichtId = (v: string): boolean => /^[A-Za-z0-9._:@+=-]{2,300}$/.test(v);

function veiligeUriId(raw: string): string {
  const s = raw.trim();
  if (s && parseMrUri(`mr://prive/mail/bericht/${s}`)) return s;
  return `id_${createHash('sha256').update(s || 'leeg').digest('hex').slice(0, 32)}`;
}

export function deterministischePijplijnUuid(zaad: string): string {
  const hex = createHash('sha256').update(zaad).digest('hex');
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `4${hex.slice(13, 16)}`,
    `${((parseInt(hex.slice(16, 17), 16) & 0x3) | 0x8).toString(16)}${hex.slice(17, 20)}`,
    hex.slice(20, 32),
  ].join('-');
}

function normaliseerPijplijnSleutel(ruw: unknown, delen: readonly string[]): string {
  const kandidaat = schoon(ruw, 160).replace(/[^A-Za-z0-9._:-]/g, '');
  if (kandidaat.length >= 8 && kandidaat.length <= 160) return kandidaat;
  return `pijplijn-${createHash('sha256').update(JSON.stringify(delen)).digest('hex').slice(0, 40)}`;
}

function extensieVan(naam: string): string {
  const m = /\.([A-Za-z0-9]{1,10})$/.exec(naam);
  return m ? `.${m[1].toLowerCase()}` : '';
}

// ───────────────────────── Правила фільтрації (MailFilterRegel) ─────────────────────────

type OpgeslagenRegelRecord = MailFilterRegel & {
  ownerUserId?: string;
  ruimte?: 'prive' | 'technisch';
};

export async function leesMailFilterRegels(lade: Lade): Promise<MailFilterRegel[]> {
  const rows = await db.list<OpgeslagenRegelRecord>(REGELS_TABEL, {
    filter: ladeFilter(lade),
    limit: MAIL_FILTER_GRENZEN.MAX_RULES * 2,
  });
  return rows.items
    .filter((r) => hoortBij(r, lade))
    .slice(0, MAIL_FILTER_GRENZEN.MAX_RULES)
    .map((r) => ({
      id: String(r.id),
      name: schoon(r.name, MAIL_FILTER_GRENZEN.MAX_NAME_CHARS),
      enabled: r.enabled !== false,
      priority: (['critical', 'high', 'medium', 'low'].includes(String(r.priority))
        ? r.priority
        : 'medium') as MailFocusLevel,
      match: r.match === 'any' ? 'any' : 'all',
      conditions: r.conditions || {},
      updatedAt: Number(r.updatedAt || 0),
    }));
}

export async function bewaarMailFilterRegel(
  lade: Lade,
  invoer: {
    id?: string;
    name: string;
    enabled?: boolean;
    priority?: MailFocusLevel;
    match?: 'all' | 'any';
    conditions: Record<string, unknown>;
  },
): Promise<MailFilterRegel> {
  const naam = schoon(invoer.name, MAIL_FILTER_GRENZEN.MAX_NAME_CHARS);
  if (!naam) throw new MailPijplijnFout('MAIL_REGEL_NAAM_VEREIST', 400);
  const condCheck = valideerMailFilterVoorwaarden({
    fromEmail: typeof invoer.conditions?.fromEmail === 'string' ? invoer.conditions.fromEmail : undefined,
    fromDomain: typeof invoer.conditions?.fromDomain === 'string' ? invoer.conditions.fromDomain : undefined,
    subjectContains:
      typeof invoer.conditions?.subjectContains === 'string' ? invoer.conditions.subjectContains : undefined,
    labelId: typeof invoer.conditions?.labelId === 'string' ? invoer.conditions.labelId : undefined,
  });
  if (!condCheck.ok) throw new MailPijplijnFout('MAIL_REGEL_VOORWAARDEN_ONGELDIG', 400, { fout: condCheck.fout });

  const priority: MailFocusLevel = (['critical', 'high', 'medium', 'low'].includes(String(invoer.priority))
    ? invoer.priority
    : 'medium') as MailFocusLevel;
  const match = invoer.match === 'any' ? 'any' : 'all';
  const enabled = invoer.enabled !== false;
  const now = Date.now();
  const bestaande = await leesMailFilterRegels(lade);
  const targetId = schoon(invoer.id, 120);

  if (targetId) {
    const [raw] = await db.get<OpgeslagenRegelRecord>(REGELS_TABEL, [targetId]);
    if (raw && hoortBij(raw, lade)) {
      const record: OpgeslagenRegelRecord = {
        ...ladeVelden(lade),
        id: targetId,
        name: naam,
        enabled,
        priority,
        match,
        conditions: condCheck.conditions,
        updatedAt: now,
      };
      await db.update(REGELS_TABEL, [{ id: targetId, record: record as unknown as Record<string, unknown> }]);
      return { id: targetId, name: naam, enabled, priority, match, conditions: condCheck.conditions, updatedAt: now };
    }
  }

  if (bestaande.length >= MAIL_FILTER_GRENZEN.MAX_RULES) {
    throw new MailPijplijnFout('MAIL_REGEL_LIMIET_BEREIKT', 400);
  }

  const nieuwRecord: Omit<OpgeslagenRegelRecord, 'id'> = {
    ...ladeVelden(lade),
    name: naam,
    enabled,
    priority,
    match,
    conditions: condCheck.conditions,
    updatedAt: now,
  };
  const [nieuwId] = await db.add(REGELS_TABEL, [nieuwRecord]);
  if (!nieuwId) throw new MailPijplijnFout('MAIL_REGEL_OPSLAAN_MISLUKT', 500);
  return {
    id: nieuwId,
    name: naam,
    enabled,
    priority,
    match,
    conditions: condCheck.conditions,
    updatedAt: now,
  };
}

export async function verwijderMailFilterRegel(lade: Lade, id: string): Promise<boolean> {
  const schoonId = schoon(id, 120);
  if (!schoonId) return false;
  const [raw] = await db.get<OpgeslagenRegelRecord>(REGELS_TABEL, [schoonId]);
  if (!raw || !hoortBij(raw, lade)) return false;
  const [ok] = await db.delete(REGELS_TABEL, [schoonId]);
  return Boolean(ok);
}

// ───────────────────────── Типи й адаптери конвеєра ─────────────────────────

export interface MailPijplijnBijlageInvoer {
  bijlageId?: string;
  filename: string;
  mimeType: string;
  bytesBase64?: string;
  bytes?: Buffer;
}

export interface MailPijplijnInvoer {
  accountId: string;
  messageId: string;
  senderEmail: string;
  senderName?: string;
  organisatie?: string;
  telefoon?: string;
  subject: string;
  snippet?: string;
  labelIds?: string[];
  bijlage?: MailPijplijnBijlageInvoer;
  regels?: MailFilterRegel[];
  crm?: {
    maakAanvraag?: boolean;
    titel?: string;
    notitieTekst?: string;
  };
  agenda?: {
    titel: string;
    datum?: string;
    beginTijd?: string;
    eindTijd?: string;
    tijdzone?: string;
    heleDag?: boolean;
    beschrijving?: string;
    agendaId?: string;
  };
  taak?: {
    titel: string;
    beschrijving?: string;
    termijn?: string;
  };
  snoozeUntil?: number;
  idempotentieSleutel?: string;
  actorUserId?: string;
  actorEmail?: string;
}

export type PijplijnStapStatus = 'ok' | 'overgeslagen' | 'sleutelkluis_gesloten' | 'niet_beschikbaar';

export interface MailPijplijnStappen {
  mail: {
    status: 'ok';
    uri: string;
    regelEvaluatie: ReturnType<typeof evalueerMailRegels>;
    snoozeUntil?: number;
  };
  cloud: {
    status: 'ok' | 'overgeslagen';
    bestandId?: string;
    uri?: string;
    sha256?: string;
    bytes?: number;
    mimeType?: string;
    al?: boolean;
  };
  crm: {
    status: 'ok' | 'sleutelkluis_gesloten';
    klantId?: string;
    bestaand?: boolean;
    uri?: string;
    code?: string;
    kluisStand?: KluisStand;
  };
  agenda: {
    status: PijplijnStapStatus;
    afspraakId?: string;
    uri?: string;
    reden?: string;
  };
  taken: {
    status: PijplijnStapStatus;
    taakId?: string;
    uri?: string;
    reden?: string;
  };
}

export interface MailPijplijnUitkomst {
  ok: boolean;
  partial: boolean;
  statusCode: 200 | 207;
  al: boolean;
  ruimte: 'prive' | 'technisch';
  sleutel: string;
  error?: string;
  code?: string;
  stappen: MailPijplijnStappen;
  koppelingen: EcosysteemKoppelingRij[];
}

export interface PijplijnLedgerRij {
  id?: string;
  ownerUserId?: string;
  ruimte?: 'prive' | 'technisch';
  sleutel: string;
  voltooid: boolean;
  uitkomst: MailPijplijnUitkomst;
  updatedAt: number;
}

export interface MailPijplijnAdapters {
  leesRegels?: (lade: Lade) => Promise<MailFilterRegel[]>;
  bewaarCloudBestand?: (
    lade: Lade,
    invoer: { filename: string; mimeType: string; bytes: Buffer; messageId: string; accountId: string },
  ) => Promise<{ bestandId: string; sha256: string; mimeType: string; bytes: number }>;
  kluisStand?: (lade: Lade) => Promise<KluisStand>;
  sleutelIsOpen?: (lade: Lade) => boolean;
  verwerkCrm?: (
    lade: Lade,
    invoer: {
      sleutel: string;
      mail: string;
      naam: string;
      organisatie: string;
      telefoon: string;
      onderwerp: string;
      notitieTekst: string;
    },
  ) => Promise<{ klantId: string; bestaand: boolean }>;
  maakAgendaAfspraak?: (
    lade: Lade,
    invoer: {
      sleutel: string;
      actorUserId: string;
      actorEmail: string;
      titel: string;
      beschrijving: string;
      datum: string;
      beginTijd: string;
      eindTijd: string;
      tijdzone: string;
      heleDag: boolean;
      agendaId: string;
    },
  ) => Promise<{ ok: boolean; afspraakId?: string; reden?: string }>;
  maakBordTaak?: (
    lade: Lade,
    invoer: { sleutel: string; titel: string; beschrijving: string; tags: string[] },
  ) => Promise<{ taakId: string }>;
  registreerKoppeling?: (
    lade: Lade,
    params: RegistreerKoppelingParams,
  ) => Promise<EcosysteemKoppelingRij>;
  leesLedger?: (lade: Lade, sleutel: string) => Promise<PijplijnLedgerRij | null>;
  schrijfLedger?: (lade: Lade, rij: PijplijnLedgerRij) => Promise<void>;
  audit?: (params: {
    userId: string;
    resultaat: 'success' | 'gedeeltelijk' | 'denied';
    details: Record<string, unknown>;
  }) => Promise<void>;
}

// ───────────────────────── Стандартні реалізації адаптерів ─────────────────────────

async function standaardBewaarCloudBestand(
  lade: Lade,
  invoer: { filename: string; mimeType: string; bytes: Buffer; messageId: string; accountId: string },
): Promise<{ bestandId: string; sha256: string; mimeType: string; bytes: number }> {
  const bestandsnaam = schoneNaam(invoer.filename) || 'bijlage';
  const mimeIn = veiligeMime(veiligUploadMime(invoer.mimeType, bestandsnaam));
  if (!mimeToegestaan(mimeIn)) {
    throw new MailPijplijnFout('MAIL_PIJPLIJN_BIJLAGE_MIME_ONGELDIG', 400);
  }
  const storagePath = `${cloudVoorvoegsel(lade)}/${Date.now()}-${randomBytes(10).toString('hex')}${extensieVan(bestandsnaam)}`;
  const [geschreven] = await storage.write([
    { path: storagePath, content: invoer.bytes.toString('base64'), contentType: mimeIn, ownerId: lade.userId },
  ]);
  if (!geschreven) throw new MailPijplijnFout('CLOUD_OPSLAG_MISLUKT', 500);

  const sha256 = createHash('sha256').update(invoer.bytes).digest('hex');
  const nu = Date.now();
  const record = {
    ...ladeVelden(lade),
    workspaceId: '',
    suggestedWorkspaceId: '',
    kind: 'file' as const,
    title: bestandsnaam,
    originalName: bestandsnaam,
    description: `Mailbijlage ${invoer.accountId}`,
    textContent: '',
    sourceUrl: '',
    mimeType: mimeIn,
    sizeBytes: invoer.bytes.length,
    storagePath,
    tags: ['mail', 'bijlage'],
    people: [],
    status: 'captured' as const,
    aiState: 'fallback' as const,
    aiConfidence: 0,
    createdAt: nu,
    updatedAt: nu,
    openedAt: 0,
    mapId: null,
    favoriet: false,
    verwijderdOp: null,
    versies: [],
    sha256,
    bron: 'mail.pijplijn',
  };
  const [bestandId] = await db.add(CLOUD_ITEMS_TABEL, [record]);
  if (!bestandId) {
    await storage.delete([storagePath]).catch(() => undefined);
    throw new MailPijplijnFout('CLOUD_ITEM_AANMAKEN_MISLUKT', 500);
  }
  return { bestandId, sha256, mimeType: mimeIn, bytes: invoer.bytes.length };
}

async function standaardVerwerkCrm(
  lade: Lade,
  invoer: {
    sleutel: string;
    mail: string;
    naam: string;
    organisatie: string;
    telefoon: string;
    onderwerp: string;
    notitieTekst: string;
  },
): Promise<{ klantId: string; bestaand: boolean }> {
  const gegevens = await leesKlantgegevens(lade);
  const gevonden = invoer.mail
    ? gegevens.klanten.find((k) => String(k.mail || '').trim().toLowerCase() === invoer.mail)
    : gegevens.klanten.find((k) => k.naam.trim().toLowerCase() === invoer.naam.toLowerCase());

  const opdrachtSleutel = deterministischePijplijnUuid(`pijplijn-crm|${lade.userId}|${lade.ruimte}|${invoer.sleutel}`);
  if (gevonden) {
    await schrijfKlantopdracht(lade, 'contact', {
      sleutel: opdrachtSleutel,
      klantId: gevonden.id,
      kanaal: 'post',
      richting: 'in',
      tekst: invoer.notitieTekst,
      minuten: 0,
    });
    return { klantId: gevonden.id, bestaand: true };
  }
  const uit = await schrijfKlantopdracht(lade, 'aanvraag', {
    sleutel: opdrachtSleutel,
    naam: invoer.naam,
    organisatie: invoer.organisatie,
    mail: invoer.mail,
    telefoon: invoer.telefoon,
    kanaal: 'post',
    titel: invoer.onderwerp,
    tekst: invoer.notitieTekst,
    datum: '',
  });
  return { klantId: uit.id, bestaand: false };
}

async function standaardMaakAgendaAfspraak(
  lade: Lade,
  invoer: {
    sleutel: string;
    actorUserId: string;
    actorEmail: string;
    titel: string;
    beschrijving: string;
    datum: string;
    beginTijd: string;
    eindTijd: string;
    tijdzone: string;
    heleDag: boolean;
    agendaId: string;
  },
): Promise<{ ok: boolean; afspraakId?: string; reden?: string }> {
  const tijdzone = geldigeTijdzone(invoer.tijdzone, 'Europe/Brussels');
  const datum = /^\d{4}-\d{2}-\d{2}$/.test(invoer.datum) ? invoer.datum : new Date().toISOString().slice(0, 10);
  const heeftTijd = /^\d{2}:\d{2}$/.test(invoer.beginTijd);
  const heleDag = invoer.heleDag || !heeftTijd;
  const basis = legeVorm(tijdzone);
  const vorm = normaliseerVorm({
    ...basis,
    agendaId: invoer.agendaId || 'primary',
    titel: invoer.titel,
    beschrijving: invoer.beschrijving,
    heleDag,
    begin: heleDag ? datum : `${datum}T${invoer.beginTijd}`,
    einde: heleDag ? datum : `${datum}T${/^\d{2}:\d{2}$/.test(invoer.eindTijd) ? invoer.eindTijd : invoer.beginTijd}`,
    tijdzone,
  });
  if (!heleDag && vorm.einde <= vorm.begin) {
    const [uurStr, minStr] = invoer.beginTijd.split(':');
    const volgendeUur = Math.min(23, Number(uurStr) + 1);
    const eindMin = Number(uurStr) >= 23 ? '59' : minStr;
    vorm.einde = `${datum}T${String(volgendeUur).padStart(2, '0')}:${eindMin}`;
  }
  const fouten = vormFouten(vorm);
  if (fouten.length) return { ok: false, reden: fouten[0] };

  const uit = await metAgendaLade(lade, 'agenda', () =>
    gebeurtenisAanmaken(
      { ownerUserId: invoer.actorUserId, email: invoer.actorEmail },
      {
        sleutel: deterministischePijplijnUuid(`pijplijn-agenda|${lade.userId}|${lade.ruimte}|${invoer.sleutel}`),
        vorm,
        meldDeelnemers: 'none',
      },
    ),
  );
  if (!uit.ok || !uit.gebeurtenisId) {
    return { ok: false, reden: uit.fout || 'AGENDA_NIET_BESCHIKBAAR' };
  }
  return { ok: true, afspraakId: `google:${uit.agendaId || 'primary'}:${uit.gebeurtenisId}` };
}

async function standaardMaakBordTaak(
  lade: Lade,
  invoer: { sleutel: string; titel: string; beschrijving: string; tags: string[] },
): Promise<{ taakId: string }> {
  const taakId = deterministischePijplijnUuid(`pijplijn-taak|${lade.userId}|${lade.ruimte}|${invoer.sleutel}`);
  await inLade(lade, async (q: Q) => {
    await q(
      `INSERT INTO app.mcp_console_items (id, user_id, kind, title, body, status, author, tags, ruimte, created_at, updated_at)
       VALUES ($1::uuid, $2, 'task', $3, $4, 'backlog', 'mail', $5, $6, now(), now())
       ON CONFLICT (id) DO NOTHING`,
      [taakId, lade.userId, invoer.titel.slice(0, 160), invoer.beschrijving.slice(0, 4000), invoer.tags, lade.ruimte],
    );
  });
  return { taakId };
}

async function standaardLeesLedger(lade: Lade, sleutel: string): Promise<PijplijnLedgerRij | null> {
  const rows = await db.list<PijplijnLedgerRij>(PIJPLIJN_TABEL, {
    filter: { ...ladeFilter(lade), sleutel },
    limit: 5,
  });
  const match = rows.items.find((r) => hoortBij(r, lade) && r.sleutel === sleutel);
  return match ?? null;
}

async function standaardSchrijfLedger(lade: Lade, rij: PijplijnLedgerRij): Promise<void> {
  const bestaand = await standaardLeesLedger(lade, rij.sleutel);
  const record = { ...ladeVelden(lade), sleutel: rij.sleutel, voltooid: rij.voltooid, uitkomst: rij.uitkomst, updatedAt: rij.updatedAt };
  if (bestaand?.id) {
    await db.update(PIJPLIJN_TABEL, [{ id: bestaand.id, record }]);
  } else {
    await db.add(PIJPLIJN_TABEL, [record]);
  }
}

async function veiligRegistreerKoppeling(
  lade: Lade,
  params: RegistreerKoppelingParams,
  fn: (l: Lade, p: RegistreerKoppelingParams) => Promise<EcosysteemKoppelingRij>,
): Promise<EcosysteemKoppelingRij | null> {
  try {
    return await fn(lade, params);
  } catch (err) {
    if ((err as { code?: string })?.code === '42P01') return null;
    throw err;
  }
}

// ───────────────────────── Головний оркестратор конвеєра ─────────────────────────

export async function voerMailRegelsPijplijnUit(
  lade: Lade,
  invoer: MailPijplijnInvoer,
  adapters: MailPijplijnAdapters = {},
): Promise<MailPijplijnUitkomst> {
  const accountId = schoon(invoer.accountId, 300);
  const messageId = schoon(invoer.messageId, 300);
  if (!veiligAccountId(accountId) || !veiligBerichtId(messageId)) {
    throw new MailPijplijnFout('MAIL_PIJPLIJN_INVOER_ONGELDIG', 400);
  }

  const ruweMail = schoon(invoer.senderEmail, 254).toLowerCase();
  const senderEmail = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(ruweMail) ? ruweMail : '';
  const senderName = schoon(invoer.senderName, 180) || (senderEmail ? senderEmail.split('@')[0] : '');
  if (!senderName && !senderEmail) {
    throw new MailPijplijnFout('MAIL_PIJPLIJN_AFZENDER_VEREIST', 400);
  }

  const subject = schoon(invoer.subject, MAIL_TRANSPORT_GRENZEN.MAX_SUBJECT_CHARS) || 'Звернення з пошти';
  const snippet = schoon(invoer.snippet, 4000);
  if (invoer.snoozeUntil !== undefined) {
    const snoozeCheck = valideerSnoozeTot(invoer.snoozeUntil);
    if (!snoozeCheck.ok) {
      throw new MailPijplijnFout(snoozeCheck.code, 400, { fout: snoozeCheck.fout });
    }
  }

  const bijlage = invoer.bijlage;
  let bijlageBytes: Buffer | null = null;
  let bijlageNaam = '';
  let bijlageMime = '';
  if (bijlage) {
    bijlageNaam = schoneNaam(bijlage.filename) || 'bijlage';
    bijlageMime = veiligeMime(veiligUploadMime(bijlage.mimeType || 'application/octet-stream', bijlageNaam));
    if (!mimeToegestaan(bijlageMime)) {
      throw new MailPijplijnFout('MAIL_PIJPLIJN_BIJLAGE_MIME_ONGELDIG', 400);
    }
    if (Buffer.isBuffer(bijlage.bytes)) {
      bijlageBytes = bijlage.bytes;
    } else if (typeof bijlage.bytesBase64 === 'string' && bijlage.bytesBase64.trim()) {
      const b64 = bijlage.bytesBase64.replace(/\s+/g, '');
      if (!/^[A-Za-z0-9+/]*={0,2}$/.test(b64)) {
        throw new MailPijplijnFout('MAIL_PIJPLIJN_BIJLAGE_ONGELDIG', 400);
      }
      bijlageBytes = Buffer.from(b64, 'base64');
    } else {
      throw new MailPijplijnFout('MAIL_PIJPLIJN_BIJLAGE_LEEG', 400);
    }
    if (bijlageBytes.length === 0 || bijlageBytes.length > MAIL_TRANSPORT_GRENZEN.MAX_INCOMING_ATTACHMENT_BYTES) {
      throw new MailPijplijnFout('MAIL_PIJPLIJN_BIJLAGE_TE_GROOT', 413);
    }
  }

  const sleutel = normaliseerPijplijnSleutel(invoer.idempotentieSleutel, [
    lade.userId,
    lade.ruimte,
    accountId,
    messageId,
    bijlage?.bijlageId || bijlageNaam,
    senderEmail || senderName,
  ]);

  const leesLedger = adapters.leesLedger ?? standaardLeesLedger;
  const schrijfLedger = adapters.schrijfLedger ?? standaardSchrijfLedger;
  const auditFn =
    adapters.audit ??
    (async (p) => {
      await journaalSchrijf({
        actie: 'owner.mail.pijplijn.uitgevoerd',
        actor: p.userId,
        resultaat: p.resultaat,
        details: p.details,
        service: 'mail',
      });
    });

  const eerder = await leesLedger(lade, sleutel);
  if (eerder?.voltooid) {
    return { ...eerder.uitkomst, al: true };
  }

  // Крок 1: Оцінка правил пошти (Mail)
  const regelsBron = invoer.regels ?? (await (adapters.leesRegels ?? leesMailFilterRegels)(lade));
  const kandidaat: MailFilterKandidaat = {
    senderEmail,
    subject,
    labelIds: Array.isArray(invoer.labelIds) ? invoer.labelIds.map(String) : [],
  };
  const regelEvaluatie = evalueerMailRegels(regelsBron.slice(0, MAIL_FILTER_GRENZEN.MAX_RULES), kandidaat);
  const mailUri = bouwMrUri({
    ruimte: lade.ruimte,
    dienst: 'mail',
    soort: 'bericht',
    id: veiligeUriId(`${accountId}:${messageId}`),
  });

  const regKoppeling = adapters.registreerKoppeling ?? registreerEcosysteemKoppeling;
  const koppelingen: EcosysteemKoppelingRij[] = [];

  // Крок 2: Збереження вкладення у Хмару (Cloud) — виконується ДО перевірки Sleutelkluis, щоб при замкненому сховищі вкладення вже збереглося
  let cloudStap: MailPijplijnStappen['cloud'] = { status: 'overgeslagen' };
  const eerdereCloud = eerder?.uitkomst?.stappen?.cloud;
  if (eerdereCloud && eerdereCloud.status === 'ok' && eerdereCloud.bestandId && eerdereCloud.uri) {
    cloudStap = { ...eerdereCloud, al: true };
  } else if (bijlageBytes) {
    const cloudOpslaan = adapters.bewaarCloudBestand ?? standaardBewaarCloudBestand;
    const opgeslagen = await cloudOpslaan(lade, {
      filename: bijlageNaam,
      mimeType: bijlageMime,
      bytes: bijlageBytes,
      messageId,
      accountId,
    });
    const cloudUri = bouwMrUri({
      ruimte: lade.ruimte,
      dienst: 'cloud',
      soort: 'bestand',
      id: veiligeUriId(opgeslagen.bestandId),
    });
    cloudStap = {
      status: 'ok',
      bestandId: opgeslagen.bestandId,
      uri: cloudUri,
      sha256: opgeslagen.sha256,
      bytes: opgeslagen.bytes,
      mimeType: opgeslagen.mimeType,
      al: false,
    };
    const bronUriMail = bijlage?.bijlageId
      ? bouwMrUri({
          ruimte: lade.ruimte,
          dienst: 'mail',
          soort: 'bijlage',
          id: veiligeUriId(`${accountId}:${messageId}:${bijlage.bijlageId}`),
        })
      : mailUri;
    const k = await veiligRegistreerKoppeling(
      lade,
      {
        bronUri: bronUriMail,
        doelUri: cloudUri,
        relatie: 'gemaakt_uit',
        titel: bijlageNaam,
        metadata: { herkomst: 'mail.pijplijn', stap: 'cloud' },
        idempotentieSleutel: `mp:${sleutel}:mail-cloud`.slice(0, 200),
      },
      regKoppeling,
    );
    if (k) koppelingen.push(k);
  }

  // Крок 3: CRM (fail-closed при закритому Sleutelkluis -> HTTP 207 SLEUTELKLUIS_GESLOTEN, без жодного ПДн поза DEK)
  const kluisStandFn = adapters.kluisStand ?? kluisStand;
  const sleutelOpenCheck = adapters.sleutelIsOpen ?? ((l: Lade) => Boolean(sleutelOpen(l)));
  const stand = await kluisStandFn(lade);
  const dekOpen = stand === 'open' && sleutelOpenCheck(lade);

  if (stand !== 'open' || !dekOpen) {
    const partialResult: MailPijplijnUitkomst = {
      ok: false,
      partial: true,
      statusCode: 207,
      al: false,
      ruimte: lade.ruimte,
      sleutel,
      error: 'SLEUTELKLUIS_GESLOTEN',
      code: 'SLEUTELKLUIS_GESLOTEN',
      stappen: {
        mail: {
          status: 'ok',
          uri: mailUri,
          regelEvaluatie,
          ...(invoer.snoozeUntil !== undefined ? { snoozeUntil: invoer.snoozeUntil } : {}),
        },
        cloud: cloudStap,
        crm: {
          status: 'sleutelkluis_gesloten',
          code: 'SLEUTELKLUIS_GESLOTEN',
          kluisStand: stand,
        },
        agenda: { status: 'overgeslagen', reden: 'SLEUTELKLUIS_GESLOTEN' },
        taken: { status: 'overgeslagen', reden: 'SLEUTELKLUIS_GESLOTEN' },
      },
      koppelingen,
    };
    await schrijfLedger(lade, {
      sleutel,
      voltooid: false,
      uitkomst: partialResult,
      updatedAt: Date.now(),
    });
    await auditFn({
      userId: lade.userId,
      resultaat: 'gedeeltelijk',
      details: {
        ruimte: lade.ruimte,
        code: 'SLEUTELKLUIS_GESLOTEN',
        cloudOpgeslagen: cloudStap.status === 'ok',
        prioriteit: regelEvaluatie.priority,
      },
    });
    return partialResult;
  }

  const crmFn = adapters.verwerkCrm ?? standaardVerwerkCrm;
  const crmUit = await crmFn(lade, {
    sleutel,
    mail: senderEmail,
    naam: senderName,
    organisatie: schoon(invoer.organisatie, 200),
    telefoon: schoon(invoer.telefoon, 80),
    onderwerp: schoon(invoer.crm?.titel, 220) || subject,
    notitieTekst: schoon(invoer.crm?.notitieTekst, 6000) || snippet || subject,
  });
  const crmUri = bouwMrUri({
    ruimte: lade.ruimte,
    dienst: 'crm',
    soort: 'klant',
    id: veiligeUriId(crmUit.klantId),
  });

  const kMailCrm = await veiligRegistreerKoppeling(
    lade,
    {
      bronUri: mailUri,
      doelUri: crmUri,
      relatie: 'gemaakt_uit',
      titel: subject.slice(0, 120),
      metadata: { herkomst: 'mail.pijplijn', stap: 'crm', bestaand: crmUit.bestaand },
      idempotentieSleutel: `mp:${sleutel}:mail-crm`.slice(0, 200),
    },
    regKoppeling,
  );
  if (kMailCrm) koppelingen.push(kMailCrm);

  if (cloudStap.status === 'ok' && cloudStap.uri) {
    const kCloudCrm = await veiligRegistreerKoppeling(
      lade,
      {
        bronUri: cloudStap.uri,
        doelUri: crmUri,
        relatie: 'hoort_bij',
        titel: bijlageNaam || 'Bijlage',
        metadata: { herkomst: 'mail.pijplijn', stap: 'cloud-crm' },
        idempotentieSleutel: `mp:${sleutel}:cloud-crm`.slice(0, 200),
      },
      regKoppeling,
    );
    if (kCloudCrm) koppelingen.push(kCloudCrm);
  }

  // Крок 4: Календар і Завдання
  let agendaStap: MailPijplijnStappen['agenda'] = { status: 'overgeslagen' };
  if (invoer.agenda?.titel) {
    const agendaFn = adapters.maakAgendaAfspraak ?? standaardMaakAgendaAfspraak;
    const agendaUit = await agendaFn(lade, {
      sleutel,
      actorUserId: invoer.actorUserId || lade.userId,
      actorEmail: invoer.actorEmail || '',
      titel: schoon(invoer.agenda.titel, 240),
      beschrijving: schoon(invoer.agenda.beschrijving, 3500) || snippet || subject,
      datum: schoon(invoer.agenda.datum, 10),
      beginTijd: schoon(invoer.agenda.beginTijd, 5),
      eindTijd: schoon(invoer.agenda.eindTijd, 5),
      tijdzone: schoon(invoer.agenda.tijdzone, 80) || 'Europe/Brussels',
      heleDag: Boolean(invoer.agenda.heleDag),
      agendaId: schoon(invoer.agenda.agendaId, 200) || 'primary',
    });
    if (agendaUit.ok && agendaUit.afspraakId) {
      const agendaUri = bouwMrUri({
        ruimte: lade.ruimte,
        dienst: 'agenda',
        soort: 'afspraak',
        id: veiligeUriId(agendaUit.afspraakId),
      });
      agendaStap = { status: 'ok', afspraakId: agendaUit.afspraakId, uri: agendaUri };
      const kCrmAgenda = await veiligRegistreerKoppeling(
        lade,
        {
          bronUri: crmUri,
          doelUri: agendaUri,
          relatie: 'gekoppeld_met',
          titel: schoon(invoer.agenda.titel, 120),
          metadata: { herkomst: 'mail.pijplijn', stap: 'agenda' },
          idempotentieSleutel: `mp:${sleutel}:crm-agenda`.slice(0, 200),
        },
        regKoppeling,
      );
      if (kCrmAgenda) koppelingen.push(kCrmAgenda);
    } else {
      agendaStap = { status: 'niet_beschikbaar', reden: agendaUit.reden || 'AGENDA_NIET_BESCHIKBAAR' };
    }
  }

  let takenStap: MailPijplijnStappen['taken'] = { status: 'overgeslagen' };
  if (invoer.taak?.titel) {
    const taakFn = adapters.maakBordTaak ?? standaardMaakBordTaak;
    const termijn = schoon(invoer.taak.termijn, 20);
    const tags = ['mail', 'pijplijn', ...(/^\d{4}-\d{2}-\d{2}$/.test(termijn) ? [`termijn:${termijn}`] : [])];
    const taakUit = await taakFn(lade, {
      sleutel,
      titel: schoon(invoer.taak.titel, 160),
      beschrijving: schoon(invoer.taak.beschrijving, 3800) || snippet || subject,
      tags,
    });
    const taakUri = bouwMrUri({
      ruimte: lade.ruimte,
      dienst: 'bord',
      soort: 'taak',
      id: veiligeUriId(taakUit.taakId),
    });
    takenStap = { status: 'ok', taakId: taakUit.taakId, uri: taakUri };
    const kCrmTaak = await veiligRegistreerKoppeling(
      lade,
      {
        bronUri: crmUri,
        doelUri: taakUri,
        relatie: 'gekoppeld_met',
        titel: schoon(invoer.taak.titel, 120),
        metadata: { herkomst: 'mail.pijplijn', stap: 'taak' },
        idempotentieSleutel: `mp:${sleutel}:crm-taak`.slice(0, 200),
      },
      regKoppeling,
    );
    if (kCrmTaak) koppelingen.push(kCrmTaak);
  }

  const resultaat: MailPijplijnUitkomst = {
    ok: true,
    partial: false,
    statusCode: 200,
    al: false,
    ruimte: lade.ruimte,
    sleutel,
    stappen: {
      mail: {
        status: 'ok',
        uri: mailUri,
        regelEvaluatie,
        ...(invoer.snoozeUntil !== undefined ? { snoozeUntil: invoer.snoozeUntil } : {}),
      },
      cloud: cloudStap,
      crm: {
        status: 'ok',
        klantId: crmUit.klantId,
        bestaand: crmUit.bestaand,
        uri: crmUri,
      },
      agenda: agendaStap,
      taken: takenStap,
    },
    koppelingen,
  };

  await schrijfLedger(lade, {
    sleutel,
    voltooid: true,
    uitkomst: resultaat,
    updatedAt: Date.now(),
  });
  await auditFn({
    userId: lade.userId,
    resultaat: 'success',
    details: {
      ruimte: lade.ruimte,
      bestaandKlant: crmUit.bestaand,
      cloudOpgeslagen: cloudStap.status === 'ok',
      agendaAangemaakt: agendaStap.status === 'ok',
      taakAangemaakt: takenStap.status === 'ok',
      prioriteit: regelEvaluatie.priority,
    },
  });
  return resultaat;
}

// ───────────────────────── HTTP-маршрути конвеєра і правил ─────────────────────────

export function mailRegelsPijplijnRoutes(
  requireSession: MailPijplijnRequireSession,
  opties: {
    adapters?: MailPijplijnAdapters;
    vlagAan?: (user: { id: string }) => Promise<boolean> | boolean;
  } = {},
): RouterRoutes {
  async function poort(
    ctx: { event: Record<string, unknown>; body: unknown },
    schrijven: boolean,
    doelDiensten: DeelbareDienst[] = ['mail'],
  ) {
    const auth = await requireSession(ctx.event, ctx.body);
    if ('errorCode' in auth || auth.user.status !== 'approved') {
      return { fout: error('OWNER_MAIL_SESSION_REQUIRED', 403) };
    }
    const vreemd = rejectForeignOwnerUserId(auth.user, ctx.body);
    if (vreemd) return { fout: vreemd };
    const vlagActief = testVlagOverride
      ? await isCrmEcosysteemDossierAan(auth.user.id)
      : opties.vlagAan
        ? await Promise.resolve(opties.vlagAan(auth.user)).catch(() => false)
        : await isCrmEcosysteemDossierAan(auth.user.id);
    if (!vlagActief) {
      return { fout: error('CRM_ECOSYSTEEM_DOSSIER_UIT', 403) };
    }
    if (schrijven) {
      if (isAlleenLezen()) return { fout: error('ALLEEN_LEZEN', 403) };
      const geweigerd = denyMutation(auth.user, 'workspace.write');
      if (geweigerd) return { fout: geweigerd };
    }
    const rl = await rateLimit(`mail-pijplijn:${auth.user.id}`, 90, 60);
    if (!rl.ok) return { fout: error('RATE_LIMITED', 429) };

    const body = bodyOf(ctx.body);
    const tabContext = typeof body.tabContext === 'string' ? body.tabContext : null;
    const mailBesluit = await gegevensLade({
      userId: auth.user.id,
      rol: auth.user.role ?? null,
      tabContext,
      dienst: 'mail',
    });
    if (!mailBesluit.ok) {
      return { fout: json({ error: mailBesluit.code, dienst: 'mail', uitleg: mailBesluit.uitleg }, 403) };
    }
    for (const d of doelDiensten) {
      if (d === 'mail') continue;
      const b = await gegevensLade({
        userId: auth.user.id,
        rol: auth.user.role ?? null,
        tabContext,
        dienst: d,
      });
      if (!b.ok) {
        return { fout: json({ error: b.code, dienst: d, uitleg: b.uitleg }, 403) };
      }
      if (b.lade.ruimte !== mailBesluit.lade.ruimte) {
        return { fout: error('RUIMTE_KRUIS_WEIGERING', 403) };
      }
    }
    return { auth, body, lade: mailBesluit.lade };
  }

  return {
    'POST /api/owner/mail/regels/lijst': [
      (async (raw) => {
        const ctx = raw as unknown as { event: Record<string, unknown>; body: unknown };
        const p = await poort(ctx, false, ['mail']);
        if ('fout' in p) return p.fout;
        const regels = await (opties.adapters?.leesRegels ?? leesMailFilterRegels)(p.lade);
        return json({ ok: true, ruimte: p.lade.ruimte, regels });
      }) as RouterMiddleware,
    ],

    'POST /api/owner/mail/regels/opslaan': [
      (async (raw) => {
        const ctx = raw as unknown as { event: Record<string, unknown>; body: unknown };
        const p = await poort(ctx, true, ['mail']);
        if ('fout' in p) return p.fout;
        try {
          const regel = await bewaarMailFilterRegel(p.lade, {
            id: typeof p.body.id === 'string' ? p.body.id : undefined,
            name: String(p.body.name || ''),
            enabled: p.body.enabled !== false,
            priority: p.body.priority as MailFocusLevel,
            match: p.body.match === 'any' ? 'any' : 'all',
            conditions: (p.body.conditions && typeof p.body.conditions === 'object'
              ? p.body.conditions
              : {}) as Record<string, unknown>,
          });
          return json({ ok: true, ruimte: p.lade.ruimte, regel });
        } catch (e) {
          if (e instanceof MailPijplijnFout) return json({ error: e.code, ...(e.extra || {}) }, e.status);
          return error('MAIL_REGEL_OPSLAAN_MISLUKT', 500);
        }
      }) as RouterMiddleware,
    ],

    'POST /api/owner/mail/regels/verwijderen': [
      (async (raw) => {
        const ctx = raw as unknown as { event: Record<string, unknown>; body: unknown };
        const p = await poort(ctx, true, ['mail']);
        if ('fout' in p) return p.fout;
        const verwijderd = await verwijderMailFilterRegel(p.lade, String(p.body.id || ''));
        return json({ ok: true, verwijderd });
      }) as RouterMiddleware,
    ],

    'POST /api/owner/mail/regels/evalueren': [
      (async (raw) => {
        const ctx = raw as unknown as { event: Record<string, unknown>; body: unknown };
        const p = await poort(ctx, false, ['mail']);
        if ('fout' in p) return p.fout;
        const regels = Array.isArray(p.body.regels)
          ? (p.body.regels as MailFilterRegel[])
          : await (opties.adapters?.leesRegels ?? leesMailFilterRegels)(p.lade);
        const evaluatie = evalueerMailRegels(regels.slice(0, MAIL_FILTER_GRENZEN.MAX_RULES), {
          senderEmail: schoon(p.body.senderEmail, 254),
          subject: schoon(p.body.subject, MAIL_TRANSPORT_GRENZEN.MAX_SUBJECT_CHARS),
          labelIds: Array.isArray(p.body.labelIds) ? p.body.labelIds.map(String) : [],
        });
        return json({ ok: true, ruimte: p.lade.ruimte, evaluatie });
      }) as RouterMiddleware,
    ],

    'POST /api/owner/mail/pijplijn/uitvoeren': [
      (async (raw) => {
        const ctx = raw as unknown as { event: Record<string, unknown>; body: unknown };
        const body = bodyOf(ctx.body);
        const diensten: DeelbareDienst[] = ['mail', 'crm'];
        if (body.bijlage) diensten.push('cloud');
        if (body.agenda) diensten.push('agenda');
        if (body.taak) diensten.push('bord');

        const p = await poort(ctx, true, diensten);
        if ('fout' in p) return p.fout;

        try {
          const uit = await voerMailRegelsPijplijnUit(
            p.lade,
            {
              accountId: String(p.body.accountId || ''),
              messageId: String(p.body.messageId || ''),
              senderEmail: String(p.body.senderEmail || ''),
              senderName: typeof p.body.senderName === 'string' ? p.body.senderName : undefined,
              organisatie: typeof p.body.organisatie === 'string' ? p.body.organisatie : undefined,
              telefoon: typeof p.body.telefoon === 'string' ? p.body.telefoon : undefined,
              subject: String(p.body.subject || ''),
              snippet: typeof p.body.snippet === 'string' ? p.body.snippet : undefined,
              labelIds: Array.isArray(p.body.labelIds) ? p.body.labelIds.map(String) : undefined,
              bijlage:
                p.body.bijlage && typeof p.body.bijlage === 'object'
                  ? (p.body.bijlage as MailPijplijnBijlageInvoer)
                  : undefined,
              regels: Array.isArray(p.body.regels) ? (p.body.regels as MailFilterRegel[]) : undefined,
              crm:
                p.body.crm && typeof p.body.crm === 'object'
                  ? (p.body.crm as MailPijplijnInvoer['crm'])
                  : undefined,
              agenda:
                p.body.agenda && typeof p.body.agenda === 'object'
                  ? (p.body.agenda as MailPijplijnInvoer['agenda'])
                  : undefined,
              taak:
                p.body.taak && typeof p.body.taak === 'object'
                  ? (p.body.taak as MailPijplijnInvoer['taak'])
                  : undefined,
              snoozeUntil: typeof p.body.snoozeUntil === 'number' ? p.body.snoozeUntil : undefined,
              idempotentieSleutel:
                typeof p.body.idempotentieSleutel === 'string' ? p.body.idempotentieSleutel : undefined,
              actorUserId: p.auth.user.id,
              actorEmail: p.auth.user.email || '',
            },
            opties.adapters,
          );
          return json(uit, uit.statusCode);
        } catch (e) {
          if (e instanceof MailPijplijnFout) {
            return json({ error: e.code, ...(e.extra || {}) }, e.status);
          }
          return error('MAIL_PIJPLIJN_MISLUKT', 500);
        }
      }) as RouterMiddleware,
    ],
  };
}
