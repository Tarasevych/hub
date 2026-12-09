/**
 * VERRIJK-001 (Хвиля 3A): 360°-досьє клієнта CRM (`/api/owner/klantrelatiebeheer/dossier`).
 *
 * Агрегує у межах `Lade (userId, ruimte)` через `inLade`:
 *   - пов’язані листи (`mail_dienstbruggen`, `mail_items_v1`, `mr://`);
 *   - файли та вкладення Хмари (`cloud_items_v1`, `mr://`);
 *   - події Календаря (`google_suite_calendar_events_v1`, `app.agenda_externe_gebeurtenis`, `momenten`, `mr://`);
 *   - нотатки (`app.notities`, `mr://`);
 *   - завдання (`Vervolgtaak`, `app.mcp_console_items`, `app.geheugen_taken`, `mr://`);
 *   - граф посилань `mr://` (`app.ecosysteem_koppelingen`).
 *
 * Суворо закрито за:
 *   1) прапорцем `crm-ecosysteem-dossier-v1` (типово вимкнений);
 *   2) відкритим DEK `Sleutelkluis` (`423 SLEUTELKLUIS_GESLOTEN`, коли сховище замкнене або вимкнене);
 *   3) ізоляцією `Lade` та правами служб (`zelfdeKlantlade` + `can`).
 *
 * 360° CRM-klantdossier achter vlag `crm-ecosysteem-dossier-v1` en ontgrendelde Sleutelkluis DEK (`423 SLEUTELKLUIS_GESLOTEN`).
 */
import { db, error, json, rateLimit } from '../server/platform';
import type { RouterMiddleware, RouterRoutes } from '../server/platform/router';
import { alsGebruiker } from './ai-toestemmingen';
import { journaalSchrijf } from './beheer-journaal';
import {
  inLade,
  lijstEcosysteemKoppelingen,
  type EcosysteemKoppelingItem,
} from './ecosysteem-koppelingen';
import type { FactuurKetenRoutes, FactuurStatus } from '../shared/eenvoudige-factuur-model';
import { facturenVoorDossier, isEenvoudigeFacturenAan } from './eenvoudige-facturen';
import { kenmerk, Klantfout } from './klantrelatiebeheer-invoer';
import { leesKlantgegevens } from './klantrelatiebeheer-opslag';
import { klanttoegang, type Klantsessie } from './klantrelatiebeheer-toegang';
import { can } from './rbac';
import { gegevensLade } from './ruimte-scheiding';
import { kluisStand, sleutelOpen } from './sleutelkluis';
import { mrUriNaarRoute } from '../shared/ecosysteem-uri';
import {
  klantdossier,
  type Contactmoment,
  type Klant,
  type Verkoopkans,
  type Vervolgtaak,
} from '../shared/klantrelatiebeheer';
import { zelfdeKlantlade } from '../shared/klantrelatie-koppelingen';
import { hoortBij, ladeFilter, type DeelbareDienst, type Lade } from '../shared/ruimte-scheiding';
import type { KluisStand } from '../shared/sleutelkluis';

export const CRM_DOSSIER_VLAG = 'crm-ecosysteem-dossier-v1';

type Q = Parameters<Parameters<typeof alsGebruiker>[1]>[0];

let testVlagOverride: ((userId: string) => Promise<boolean> | boolean) | null = null;
export function zetKlantDossierVlagVoorTest(
  fn: ((userId: string) => Promise<boolean> | boolean) | null,
): void {
  testVlagOverride = fn;
}

let vlagResolver: ((userId: string) => Promise<boolean> | boolean) | null = null;
export function zetKlantDossierVlagResolver(
  fn: ((userId: string) => Promise<boolean> | boolean) | null,
): void {
  vlagResolver = fn;
}

export async function isKlantDossierAan(userId: string): Promise<boolean> {
  if (!userId) return false;
  const fn = testVlagOverride ?? vlagResolver;
  if (!fn) return false;
  try {
    return Boolean(await fn(userId));
  } catch {
    return false;
  }
}

export interface DossierMailItem {
  id: string;
  onderwerp: string;
  afzender: string;
  ontvangenOp: string;
  bron: 'brug' | 'graf' | 'postvak';
  route: string | null;
}

export interface DossierBestandItem {
  id: string;
  naam: string;
  mimeType: string;
  bytes: number;
  bron: string;
  bijgewerktOp: string;
  route: string | null;
}

export interface DossierAfspraakItem {
  id: string;
  titel: string;
  begin: string;
  einde: string;
  bron: 'google' | 'extern' | 'crm' | 'graf';
  route: string | null;
}

export interface DossierNotitieItem {
  id: string;
  titel: string;
  soort: string;
  bijgewerktOp: string;
  route: string | null;
}

export interface DossierTaakItem {
  id: string;
  titel: string;
  klaar: boolean;
  status: string;
  termijn: string;
  bron: 'crm' | 'bord' | 'geheugen' | 'graf';
  route: string | null;
}

export type DossierBronToegang = 'ok' | 'afgeschermd';

export interface DossierFactuurItem {
  id: string;
  factuurnummer: string;
  titel: string;
  totaalCent: number;
  valuta: string;
  status: FactuurStatus;
  mailBerichtId: string;
  aiVerwerkingId: string;
  verzondenOp: string | null;
  betaaldOp: string | null;
  routes: FactuurKetenRoutes;
}

export interface KlantDossier360Data {
  ok: true;
  ruimte: 'prive' | 'technisch';
  klant: Klant;
  kansen: Verkoopkans[];
  momenten: Contactmoment[];
  mails: DossierMailItem[];
  bestanden: DossierBestandItem[];
  afspraken: DossierAfspraakItem[];
  notities: DossierNotitieItem[];
  taken: DossierTaakItem[];
  facturen: DossierFactuurItem[];
  koppelingen: EcosysteemKoppelingItem[];
  bronnenStatus: {
    mail: DossierBronToegang;
    cloud: DossierBronToegang;
    agenda: DossierBronToegang;
    notities: DossierBronToegang;
    taken: DossierBronToegang;
    koppelingen: DossierBronToegang;
  };
  samenvatting: {
    mails: number;
    bestanden: number;
    afspraken: number;
    notities: number;
    taken: number;
    facturen: number;
    koppelingen: number;
  };
}

export interface KlantDossierAdapters {
  kluisStand?: (lade: Lade) => Promise<KluisStand>;
  sleutelIsOpen?: (lade: Lade) => boolean;
  leesCrmGegevens?: (lade: Lade) => Promise<{
    klanten: Klant[];
    kansen: Verkoopkans[];
    momenten: Contactmoment[];
    taken: Vervolgtaak[];
  }>;
  lijstKoppelingen?: (lade: Lade, klantId: string) => Promise<EcosysteemKoppelingItem[]>;
  dienstToegankelijk?: (
    user: { id: string; role?: string },
    lade: Lade,
    dienst: DeelbareDienst,
    tabContext: unknown,
  ) => Promise<boolean>;
  leesBronnenInLade?: (
    lade: Lade,
    klant: Klant,
    gelinkteIds: {
      mailIds: Set<string>;
      cloudIds: Set<string>;
      agendaIds: Set<string>;
      notitieIds: Set<string>;
      bordTaakIds: Set<string>;
      geheugenTaakIds: Set<string>;
    },
    toegang: { mail: boolean; cloud: boolean; agenda: boolean; notities: boolean; bord: boolean; geheugen: boolean },
  ) => Promise<{
    mails: DossierMailItem[];
    bestanden: DossierBestandItem[];
    afspraken: DossierAfspraakItem[];
    notities: DossierNotitieItem[];
    taken: DossierTaakItem[];
  }>;
  leesFacturen?: (lade: Lade, klantId: string) => Promise<DossierFactuurItem[]>;
  audit?: (userId: string, klantId: string, ruimte: 'prive' | 'technisch') => Promise<void>;
}

const isoVan = (v: unknown): string => {
  if (!v) return '';
  if (typeof v === 'number' && Number.isFinite(v) && v > 0) return new Date(v).toISOString();
  if (v instanceof Date) return v.toISOString();
  const s = String(v);
  const parsed = Date.parse(s);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : s;
};

async function veiligeSavepointQuery<T = Record<string, unknown>>(
  q: Q,
  naam: string,
  sql: string,
  params: unknown[],
): Promise<T[]> {
  await q(`SAVEPOINT ${naam}`);
  try {
    const res = await q(sql, params);
    await q(`RELEASE SAVEPOINT ${naam}`);
    return res.rows as T[];
  } catch (err) {
    await q(`ROLLBACK TO SAVEPOINT ${naam}`);
    if ((err as { code?: string })?.code === '42P01') return [];
    throw err;
  }
}

async function standaardDienstToegankelijk(
  user: { id: string; role?: string },
  lade: Lade,
  dienst: DeelbareDienst,
  tabContext: unknown,
): Promise<boolean> {
  const perm =
    dienst === 'mail'
      ? 'mail.read'
      : dienst === 'cloud'
        ? 'cloud.read'
        : dienst === 'agenda'
          ? 'calendar.read'
          : 'workspace.read';
  if (!can(user as never, perm)) return false;
  const tab = typeof tabContext === 'string' && tabContext.trim() ? tabContext.trim() : null;
  const besluit = await gegevensLade({
    userId: user.id,
    rol: user.role ?? null,
    tabContext: tab,
    dienst,
  });
  return zelfdeKlantlade(lade, besluit);
}

async function standaardLeesBronnenInLade(
  lade: Lade,
  klant: Klant,
  gelinkteIds: {
    mailIds: Set<string>;
    cloudIds: Set<string>;
    agendaIds: Set<string>;
    notitieIds: Set<string>;
    bordTaakIds: Set<string>;
    geheugenTaakIds: Set<string>;
  },
  toegang: { mail: boolean; cloud: boolean; agenda: boolean; notities: boolean; bord: boolean; geheugen: boolean },
): Promise<{
  mails: DossierMailItem[];
  bestanden: DossierBestandItem[];
  afspraken: DossierAfspraakItem[];
  notities: DossierNotitieItem[];
  taken: DossierTaakItem[];
}> {
  const klantMail = String(klant.mail || '').trim().toLowerCase();
  const klantNaam = String(klant.naam || '').trim().toLowerCase();
  const klantOrg = String(klant.organisatie || '').trim().toLowerCase();

  return inLade(lade, async (q) => {
    const mails: DossierMailItem[] = [];
    const gezieneMails = new Set<string>();
    const bestanden: DossierBestandItem[] = [];
    const gezieneBestanden = new Set<string>();
    const afspraken: DossierAfspraakItem[] = [];
    const gezieneAfspraken = new Set<string>();
    const notities: DossierNotitieItem[] = [];
    const gezieneNotities = new Set<string>();
    const taken: DossierTaakItem[] = [];
    const gezieneTaken = new Set<string>();

    // 1. Поштові мости (`app.mail_dienstbruggen`) + листи (`mail_items_v1`)
    if (toegang.mail) {
      const bruggen = await veiligeSavepointQuery<{
        account_id: string;
        message_id: string;
        aangemaakt_op: unknown;
      }>(
        q,
        'dossier_mail_bruggen',
        `SELECT account_id, message_id, aangemaakt_op
           FROM app.mail_dienstbruggen
          WHERE gebruiker_id = $1 AND ruimte = $2 AND doel_soort = 'klant' AND doel_id = $3
          ORDER BY aangemaakt_op DESC
          LIMIT 50`,
        [lade.userId, lade.ruimte, klant.id],
      );
      for (const b of bruggen) {
        const key = `${b.account_id}:${b.message_id}`;
        if (gezieneMails.has(key)) continue;
        gezieneMails.add(key);
        mails.push({
          id: b.message_id,
          onderwerp: b.message_id,
          afzender: klantMail || klant.naam,
          ontvangenOp: isoVan(b.aangemaakt_op),
          bron: 'brug',
          route: `/mail?ruimte=${lade.ruimte}&bericht=${encodeURIComponent(b.message_id)}`,
        });
      }

      const mailRecords = await db
        .list<Record<string, unknown>>('mail_items_v1', { filter: ladeFilter(lade), limit: 500 })
        .catch(() => ({ items: [] as Array<Record<string, unknown> & { id: string }> }));
      for (const r of mailRecords.items) {
        if (!hoortBij(r as { ownerUserId?: unknown; userId?: unknown; ruimte?: unknown }, lade)) continue;
        const sender = String(r.senderEmail || '').trim().toLowerCase();
        const msgId = String(r.providerMessageId || r.id || '');
        const matchMail = Boolean(klantMail && sender === klantMail);
        const matchLink = Boolean(msgId && gelinkteIds.mailIds.has(msgId));
        if (!matchMail && !matchLink) continue;
        if (gezieneMails.has(msgId)) continue;
        gezieneMails.add(msgId);
        mails.push({
          id: msgId,
          onderwerp: String(r.subject || '(без теми)'),
          afzender: String(r.senderEmail || r.senderName || ''),
          ontvangenOp: isoVan(r.receivedAt || r.createdAt),
          bron: matchLink ? 'graf' : 'postvak',
          route: `/mail?ruimte=${lade.ruimte}&bericht=${encodeURIComponent(msgId)}`,
        });
      }
    }

    // 2. Хмара (`cloud_items_v1`)
    if (toegang.cloud) {
      const cloudRecords = await db
        .list<Record<string, unknown>>('cloud_items_v1', { filter: ladeFilter(lade), limit: 500 })
        .catch(() => ({ items: [] as Array<Record<string, unknown> & { id: string }> }));
      for (const r of cloudRecords.items) {
        if (!hoortBij(r as { ownerUserId?: unknown; userId?: unknown; ruimte?: unknown }, lade) || r.verwijderdOp) continue;
        const id = String(r.id);
        const naam = String(r.title || r.originalName || '');
        const haystack = `${naam} ${String(r.description || '')} ${(Array.isArray(r.people) ? r.people : []).join(' ')}`.toLowerCase();
        const matchLink = gelinkteIds.cloudIds.has(id);
        const matchKlant =
          (klantMail && haystack.includes(klantMail)) ||
          (klantOrg && haystack.includes(klantOrg)) ||
          (klantNaam && klantNaam.length >= 3 && haystack.includes(klantNaam));
        if (!matchLink && !matchKlant) continue;
        if (gezieneBestanden.has(id)) continue;
        gezieneBestanden.add(id);
        bestanden.push({
          id,
          naam: naam || 'Bestand',
          mimeType: String(r.mimeType || 'application/octet-stream'),
          bytes: Number(r.sizeBytes || 0),
          bron: String(r.bron || 'cloud'),
          bijgewerktOp: isoVan(r.updatedAt || r.createdAt),
          route: `/cloud?ruimte=${lade.ruimte}&item=${encodeURIComponent(id)}`,
        });
      }
    }

    // 3. Календар (`google_suite_calendar_events_v1`, `app.agenda_externe_gebeurtenis`)
    if (toegang.agenda) {
      const googleEvents = await db
        .list<Record<string, unknown>>('google_suite_calendar_events_v1', { filter: ladeFilter(lade), limit: 500 })
        .catch(() => ({ items: [] as Array<Record<string, unknown> & { id: string }> }));
      for (const r of googleEvents.items) {
        if (!hoortBij(r as { ownerUserId?: unknown; userId?: unknown; ruimte?: unknown }, lade) || r.status === 'cancelled') continue;
        const eventId = `google:${String(r.calendarId || 'primary')}:${String(r.providerEventId || r.id)}`;
        const desc = `${String(r.summary || '')} ${String(r.description || '')}`.toLowerCase();
        const matchLink = gelinkteIds.agendaIds.has(eventId) || gelinkteIds.agendaIds.has(String(r.id));
        const matchKlant =
          desc.includes(klant.id.toLowerCase()) ||
          (klantMail && desc.includes(klantMail)) ||
          (klantNaam && klantNaam.length >= 3 && desc.includes(klantNaam));
        if (!matchLink && !matchKlant) continue;
        if (gezieneAfspraken.has(eventId)) continue;
        gezieneAfspraken.add(eventId);
        afspraken.push({
          id: eventId,
          titel: String(r.summary || 'Afspraak'),
          begin: String(r.start || ''),
          einde: String(r.end || ''),
          bron: 'google',
          route: `/agenda?ruimte=${lade.ruimte}&afspraak=${encodeURIComponent(eventId)}`,
        });
      }
    }

    // 4. Нотатки (`app.notities`)
    if (toegang.notities) {
      const notitieRijen = await veiligeSavepointQuery<{
        id: string;
        titel: string;
        soort: string;
        updated_at: unknown;
        inhoud_plat: string;
      }>(
        q,
        'dossier_notities',
        `SELECT id::text AS id, titel, soort, updated_at, inhoud_plat
           FROM app.notities
          WHERE user_id = $1 AND ruimte = $2 AND verwijderd_op IS NULL
          ORDER BY updated_at DESC
          LIMIT 250`,
        [lade.userId, lade.ruimte],
      );
      for (const n of notitieRijen) {
        const tekst = `${n.titel} ${n.inhoud_plat}`.toLowerCase();
        const matchLink = gelinkteIds.notitieIds.has(n.id);
        const matchKlant =
          tekst.includes(klant.id.toLowerCase()) ||
          (klantMail && tekst.includes(klantMail)) ||
          (klantNaam && klantNaam.length >= 3 && tekst.includes(klantNaam));
        if (!matchLink && !matchKlant) continue;
        if (gezieneNotities.has(n.id)) continue;
        gezieneNotities.add(n.id);
        notities.push({
          id: n.id,
          titel: n.titel || 'Notitie',
          soort: n.soort || 'tekst',
          bijgewerktOp: isoVan(n.updated_at),
          route: `/notities?ruimte=${lade.ruimte}&item=${encodeURIComponent(n.id)}`,
        });
      }
    }

    // 5. Завдання дошки (`app.mcp_console_items`) і пам’яті (`app.geheugen_taken`)
    if (toegang.bord) {
      const bordTaken = await veiligeSavepointQuery<{
        id: string;
        title: string;
        body: string;
        status: string | null;
      }>(
        q,
        'dossier_bord_taken',
        `SELECT id::text AS id, title, body, status
           FROM app.mcp_console_items
          WHERE user_id = $1 AND COALESCE(ruimte, 'prive') = $2 AND kind = 'task'
          ORDER BY updated_at DESC
          LIMIT 250`,
        [lade.userId, lade.ruimte],
      );
      for (const t of bordTaken) {
        const tekst = `${t.title} ${t.body}`.toLowerCase();
        const matchLink = gelinkteIds.bordTaakIds.has(t.id);
        const matchKlant =
          tekst.includes(klant.id.toLowerCase()) ||
          (klantMail && tekst.includes(klantMail)) ||
          (klantNaam && klantNaam.length >= 3 && tekst.includes(klantNaam));
        if (!matchLink && !matchKlant) continue;
        if (gezieneTaken.has(t.id)) continue;
        gezieneTaken.add(t.id);
        const st = String(t.status || 'backlog');
        taken.push({
          id: t.id,
          titel: t.title,
          klaar: st === 'done',
          status: st,
          termijn: '',
          bron: 'bord',
          route: `/bord?ruimte=${lade.ruimte}&bron=${encodeURIComponent(t.id)}`,
        });
      }
    }

    if (toegang.geheugen) {
      const gehTaken = await veiligeSavepointQuery<{
        id: string;
        taak_sleutel: string;
        titel: string;
        doel: string;
        status: string;
      }>(
        q,
        'dossier_geheugen_taken',
        `SELECT id::text AS id, taak_sleutel, titel, doel, status
           FROM app.geheugen_taken
          WHERE user_id = $1 AND ruimte = $2
          ORDER BY bijgewerkt_op DESC
          LIMIT 200`,
        [lade.userId, lade.ruimte],
      );
      for (const g of gehTaken) {
        const tekst = `${g.titel} ${g.doel}`.toLowerCase();
        const matchLink = gelinkteIds.geheugenTaakIds.has(g.id) || gelinkteIds.geheugenTaakIds.has(g.taak_sleutel);
        const matchKlant =
          tekst.includes(klant.id.toLowerCase()) ||
          (klantNaam && klantNaam.length >= 3 && tekst.includes(klantNaam));
        if (!matchLink && !matchKlant) continue;
        if (gezieneTaken.has(g.id)) continue;
        gezieneTaken.add(g.id);
        const st = String(g.status || 'open');
        taken.push({
          id: g.id,
          titel: g.titel,
          klaar: st === 'klaar' || st === 'done' || st === 'afgerond',
          status: st,
          termijn: '',
          bron: 'geheugen',
          route: `/taken?ruimte=${lade.ruimte}&bron=${encodeURIComponent(g.taak_sleutel)}`,
        });
      }
    }

    return { mails, bestanden, afspraken, notities, taken };
  });
}

// ───────────────────────── Агрегатор 360°-досьє ─────────────────────────

export async function bouwKlantDossier360(
  lade: Lade,
  user: { id: string; role?: string },
  klantIdInput: string,
  tabContext: unknown = '',
  adapters: KlantDossierAdapters = {},
): Promise<KlantDossier360Data> {
  const standFn = adapters.kluisStand ?? kluisStand;
  const dekOpenFn = adapters.sleutelIsOpen ?? ((l: Lade) => Boolean(sleutelOpen(l)));
  const stand = await standFn(lade);
  if (stand !== 'open' || !dekOpenFn(lade)) {
    throw new Klantfout('SLEUTELKLUIS_GESLOTEN', 423);
  }

  const klantId = kenmerk(klantIdInput);
  const crmLezer = adapters.leesCrmGegevens ?? leesKlantgegevens;
  const alleCrm = await crmLezer(lade);
  const dossier = klantdossier(alleCrm, klantId);
  const klant = dossier.klanten[0];
  if (!klant) {
    throw new Klantfout('KLANT_NIET_GEVONDEN', 404);
  }

  const lijstKoppelingenFn =
    adapters.lijstKoppelingen ??
    (async (l: Lade, id: string) => {
      try {
        const res = await lijstEcosysteemKoppelingen(l, { dienst: 'crm', soort: 'klant', id });
        return res.items;
      } catch (err) {
        if ((err as { code?: string })?.code === '42P01') return [];
        throw err;
      }
    });
  const koppelingen = await lijstKoppelingenFn(lade, klant.id);

  const mailIds = new Set<string>();
  const cloudIds = new Set<string>();
  const agendaIds = new Set<string>();
  const notitieIds = new Set<string>();
  const bordTaakIds = new Set<string>();
  const geheugenTaakIds = new Set<string>();

  for (const k of koppelingen) {
    if (k.tegenpartijDienst === 'mail') mailIds.add(k.tegenpartijId);
    if (k.tegenpartijDienst === 'cloud') cloudIds.add(k.tegenpartijId);
    if (k.tegenpartijDienst === 'agenda') agendaIds.add(k.tegenpartijId);
    if (k.tegenpartijDienst === 'notities') notitieIds.add(k.tegenpartijId);
    if (k.tegenpartijDienst === 'bord') bordTaakIds.add(k.tegenpartijId);
    if (k.tegenpartijDienst === 'geheugen') geheugenTaakIds.add(k.tegenpartijId);
  }

  const checkDienst = adapters.dienstToegankelijk ?? standaardDienstToegankelijk;
  const [mailOk, cloudOk, agendaOk, notitiesOk, bordOk, geheugenOk] = await Promise.all([
    checkDienst(user, lade, 'mail', tabContext),
    checkDienst(user, lade, 'cloud', tabContext),
    checkDienst(user, lade, 'agenda', tabContext),
    checkDienst(user, lade, 'notities', tabContext),
    checkDienst(user, lade, 'bord', tabContext),
    checkDienst(user, lade, 'geheugen', tabContext),
  ]);

  const leesBronnen = adapters.leesBronnenInLade ?? standaardLeesBronnenInLade;
  const bronnen = await leesBronnen(
    lade,
    klant,
    { mailIds, cloudIds, agendaIds, notitieIds, bordTaakIds, geheugenTaakIds },
    { mail: mailOk, cloud: cloudOk, agenda: agendaOk, notities: notitiesOk, bord: bordOk, geheugen: geheugenOk },
  );

  // Додаємо події, зафіксовані безпосередньо в розшифрованих CRM-моментах (з `afspraakId`), та посилання з графа `mr://`
  const afspraken = [...bronnen.afspraken];
  const gezieneAfspraakIds = new Set(afspraken.map((a) => a.id));
  if (agendaOk) {
    for (const m of dossier.momenten) {
      if (m.afspraakId && !gezieneAfspraakIds.has(m.afspraakId)) {
        gezieneAfspraakIds.add(m.afspraakId);
        afspraken.push({
          id: m.afspraakId,
          titel: m.tekst.slice(0, 140),
          begin: isoVan(m.aangemaakt),
          einde: '',
          bron: 'crm',
          route: `/agenda?ruimte=${lade.ruimte}&afspraak=${encodeURIComponent(m.afspraakId)}`,
        });
      }
    }
    for (const k of koppelingen) {
      if (k.tegenpartijDienst === 'agenda' && !gezieneAfspraakIds.has(k.tegenpartijId)) {
        gezieneAfspraakIds.add(k.tegenpartijId);
        afspraken.push({
          id: k.tegenpartijId,
          titel: k.titel || k.tegenpartijId,
          begin: k.bijgewerktOp,
          einde: '',
          bron: 'graf',
          route: k.route ?? mrUriNaarRoute(k.tegenpartijUri),
        });
      }
    }
  }

  // Зводимо CRM-завдання (`Vervolgtaak`) із завданнями простору/пам’яті та графом `mr://`
  const taken: DossierTaakItem[] = dossier.taken.map((t) => ({
    id: t.id,
    titel: t.titel,
    klaar: Boolean(t.klaar),
    status: t.klaar ? 'done' : 'open',
    termijn: t.datum || '',
    bron: 'crm',
    route: `/klanten?klant=${encodeURIComponent(klant.id)}`,
  }));
  const gezieneTaakIds = new Set(taken.map((t) => t.id));
  for (const t of bronnen.taken) {
    if (!gezieneTaakIds.has(t.id)) {
      gezieneTaakIds.add(t.id);
      taken.push(t);
    }
  }
  for (const k of koppelingen) {
    if ((k.tegenpartijDienst === 'bord' || k.tegenpartijDienst === 'geheugen') && !gezieneTaakIds.has(k.tegenpartijId)) {
      gezieneTaakIds.add(k.tegenpartijId);
      taken.push({
        id: k.tegenpartijId,
        titel: k.titel || k.tegenpartijId,
        klaar: false,
        status: 'open',
        termijn: '',
        bron: 'graf',
        route: k.route ?? mrUriNaarRoute(k.tegenpartijUri),
      });
    }
  }

  // Додаємо графові посилання для пошти/хмари/нотаток, якщо суміжний запис не знайдено локально
  const mails = [...bronnen.mails];
  const gezieneMails = new Set(mails.map((m) => m.id));
  if (mailOk) {
    for (const k of koppelingen) {
      if (k.tegenpartijDienst === 'mail' && !gezieneMails.has(k.tegenpartijId)) {
        gezieneMails.add(k.tegenpartijId);
        mails.push({
          id: k.tegenpartijId,
          onderwerp: k.titel || k.tegenpartijId,
          afzender: klant.mail || klant.naam,
          ontvangenOp: k.bijgewerktOp,
          bron: 'graf',
          route: k.route ?? mrUriNaarRoute(k.tegenpartijUri),
        });
      }
    }
  }

  const bestanden = [...bronnen.bestanden];
  const gezieneBestanden = new Set(bestanden.map((b) => b.id));
  if (cloudOk) {
    for (const k of koppelingen) {
      if (k.tegenpartijDienst === 'cloud' && !gezieneBestanden.has(k.tegenpartijId)) {
        gezieneBestanden.add(k.tegenpartijId);
        bestanden.push({
          id: k.tegenpartijId,
          naam: k.titel || k.tegenpartijId,
          mimeType: 'application/octet-stream',
          bytes: 0,
          bron: 'graf',
          bijgewerktOp: k.bijgewerktOp,
          route: k.route ?? mrUriNaarRoute(k.tegenpartijUri),
        });
      }
    }
  }

  const notities = [...bronnen.notities];
  const gezieneNotities = new Set(notities.map((n) => n.id));
  if (notitiesOk) {
    for (const k of koppelingen) {
      if (k.tegenpartijDienst === 'notities' && !gezieneNotities.has(k.tegenpartijId)) {
        gezieneNotities.add(k.tegenpartijId);
        notities.push({
          id: k.tegenpartijId,
          titel: k.titel || k.tegenpartijId,
          soort: 'tekst',
          bijgewerktOp: k.bijgewerktOp,
          route: k.route ?? mrUriNaarRoute(k.tegenpartijUri),
        });
      }
    }
  }

  const auditFn =
    adapters.audit ??
    (async (uid: string, kid: string, r: 'prive' | 'technisch') => {
      await journaalSchrijf({
        actie: 'owner.crm.dossier.bekeken',
        actor: uid,
        doel: { soort: 'klant', id: kid },
        details: { ruimte: r },
        service: 'crm',
      });
    });
  await auditFn(user.id, klant.id, lade.ruimte);

  const facturen: DossierFactuurItem[] = adapters.leesFacturen
    ? await adapters.leesFacturen(lade, klant.id).catch(() => [])
    : (await isEenvoudigeFacturenAan(user.id).catch(() => false))
      ? (await facturenVoorDossier(lade, klant.id).catch(() => [])).map((f) => ({
          id: f.id,
          factuurnummer: f.factuurnummer,
          titel: f.titel,
          totaalCent: f.totaalCent,
          valuta: f.valuta,
          status: f.status,
          mailBerichtId: f.mailBerichtId,
          aiVerwerkingId: f.aiVerwerkingId,
          verzondenOp: f.verzondenOp,
          betaaldOp: f.betaaldOp,
          routes: f.routes,
        }))
      : [];

  return {
    ok: true,
    ruimte: lade.ruimte,
    klant,
    kansen: dossier.kansen,
    momenten: dossier.momenten,
    mails,
    bestanden,
    afspraken,
    notities,
    taken,
    facturen,
    koppelingen,
    bronnenStatus: {
      mail: mailOk ? 'ok' : 'afgeschermd',
      cloud: cloudOk ? 'ok' : 'afgeschermd',
      agenda: agendaOk ? 'ok' : 'afgeschermd',
      notities: notitiesOk ? 'ok' : 'afgeschermd',
      taken: bordOk || geheugenOk ? 'ok' : 'afgeschermd',
      koppelingen: 'ok',
    },
    samenvatting: {
      mails: mails.length,
      bestanden: bestanden.length,
      afspraken: afspraken.length,
      notities: notities.length,
      taken: taken.length,
      facturen: facturen.length,
      koppelingen: koppelingen.length,
    },
  };
}

// ───────────────────────── HTTP-маршрути `/api/owner/klantrelatiebeheer/dossier` ─────────────────────────

export function klantDossierRoutes(
  sessie: Klantsessie,
  opties: {
    adapters?: KlantDossierAdapters;
    vlagAan?: (user: { id: string }) => Promise<boolean> | boolean;
  } = {},
): RouterRoutes {
  const afhandeling: RouterMiddleware = async (raw) => {
    const ctx = raw as unknown as {
      event: Record<string, unknown>;
      body: unknown;
      query?: Record<string, string | undefined>;
    };
    const body = (ctx.body && typeof ctx.body === 'object' && !Array.isArray(ctx.body)
      ? ctx.body
      : {}) as Record<string, unknown>;
    const toegang = await klanttoegang(sessie, { event: ctx.event, body }, false);
    if ('weigering' in toegang) return toegang.weigering;

    const vlagActief = testVlagOverride
      ? await isKlantDossierAan(toegang.user.id)
      : opties.vlagAan
        ? await Promise.resolve(opties.vlagAan(toegang.user)).catch(() => false)
        : await isKlantDossierAan(toegang.user.id);
    if (!vlagActief) {
      return error('CRM_DOSSIER_UIT', 403);
    }
    const rl = await rateLimit(`crm-dossier:${toegang.user.id}`, 120, 60);
    if (!rl.ok) return error('RATE_LIMITED', 429);

    const klantId = String(body.klantId ?? ctx.query?.klantId ?? '').trim();
    const tabContext = body.tabContext ?? ctx.query?.tabContext ?? toegang.tabContext;

    try {
      const data = await bouwKlantDossier360(
        toegang.lade,
        toegang.user,
        klantId,
        tabContext,
        opties.adapters,
      );
      return json(data);
    } catch (e) {
      if (e instanceof Klantfout) {
        return json(
          {
            error: e.code,
            ruimte: toegang.lade.ruimte,
          },
          e.status,
        );
      }
      return error('KLANT_DOSSIER_FOUT', 500);
    }
  };

  return {
    'POST /api/owner/klantrelatiebeheer/dossier': [afhandeling],
    'GET /api/owner/klantrelatiebeheer/dossier': [afhandeling],
  };
}
