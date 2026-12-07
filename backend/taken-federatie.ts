// Федерація завдань із 8 джерел (`taken-federatie-v1`, TAKENFED-001).
// Джерела: bord, geheugen, notities, crm (під Sleutelkluis), afstemming, github, agenda, nahaduvannya.
// Всі запити до БД йдуть через `inLade(lade, fn)`, ресурси ідентифікуються `mr://`-URI,
// кожне джерело ізольоване від збоїв інших, секрети блокуються.

import { randomUUID } from 'node:crypto';
import { error, json, rateLimit } from '../server/platform';
import type { RouterMiddleware } from '../server/platform/router';
import { bouwMrUri, mrUriNaarRoute } from '../shared/ecosysteem-uri';
import {
  ALLE_TAAK_BRONNEN,
  TAAK_BRON_MOGELIJKHEDEN,
  berekenTaakConflictHash,
  denormaliseerStatusVoorBron,
  isTaakBronSoort,
  normaliseerTaakPrioriteit,
  normaliseerTaakStatus,
  veiligTaakMrId,
  type GefedereerdeTaak,
  type TaakBronOverzichtStatus,
  type TaakBronSoort,
  type TaakMutatieActie,
  type TaakPrioriteitNorm,
  type TaakStatusNorm,
} from '../shared/taken-federatie-model';
import { sqlLadeWaar, type Lade, type LadeBesluit } from '../shared/ruimte-scheiding';
import { lijstRegelOmzetten, lijstRegels } from '../shared/notities-vnext-model';
import { afstemmingTekst } from '../shared/afstemming-model';
import {
  detecteerGeheimen,
  parseNahaduvannyaMd,
  pasNahaduvannyaMutatieToe,
  sha256Tekst,
} from '../scripts/nahaduvannya-sync.mjs';
import { inLade, registreerEcosysteemKoppeling } from './ecosysteem-koppelingen';
import { gegevensLade } from './ruimte-scheiding';
import { journaalSchrijf } from './beheer-journaal';
import { slaGebeurtenisOp } from './meldingen-ecosysteem';
import { denyMutation, rejectForeignOwnerUserId } from './rbac';
import { maakPgTakenOpslag } from './geheugen-taken';
import { notitieLezen, notitieMaken, notitiesLijst, notitieWijzigen } from './notities-vnext';
import { leesKlantgegevens, schrijfKlantopdracht } from './klantrelatiebeheer-opslag';
import { kluisStand } from './sleutelkluis';
import {
  eigenKaarten,
  eenKaartRecord,
  kaartBijwerken,
  kaartUit,
  nieuweKaartMetRevisie,
  schrijfGebeurtenis,
  volgendKrtNummer,
} from './afstemming-opslag';
import { ghZaakBijwerken } from './github-werkruimte';
import {
  ghComment,
  ghCreateIssue,
  ghIssues,
  ghRepos,
} from './github-platform';
import { agendaItems } from './agenda-spiegel';
import { gebeurtenisAanmaken, gebeurtenisWijzigen } from './agenda-google';
import { caldavBewaarGebeurtenis } from './agenda-caldav-schrijven';
import { googleSuiteAgendaScopeStatusVoorEmail } from './google-suite-inrichting';
import { metLade } from './ruimte-cloud-agenda';

export const TAKEN_FEDERATIE_VLAG = 'taken-federatie-v1';

export type SessieGebruiker = {
  id: string;
  email?: string;
  name?: string;
  status: string;
  role?: string | null;
};

export type SessieUitkomst =
  | { service: string; user: SessieGebruiker }
  | { errorCode: string };

export type RequireSessionFn = (
  event: Record<string, unknown>,
  body: unknown,
) => Promise<SessieUitkomst>;

export interface TakenFederatieFoutSpec {
  status: number;
  error: string;
  details?: Record<string, unknown>;
}

export class TakenFederatieFout extends Error {
  status: number;
  code: string;
  details?: Record<string, unknown>;

  constructor(code: string, status = 400, details?: Record<string, unknown>) {
    super(code);
    this.name = 'TakenFederatieFout';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export interface TakenFederatieDeps {
  gegevensLade: typeof gegevensLade;
  inLade: typeof inLade;
  rateLimit: typeof rateLimit;
  journaalSchrijf: typeof journaalSchrijf;
  slaGebeurtenisOp: typeof slaGebeurtenisOp;
  registreerKoppeling: typeof registreerEcosysteemKoppeling;
  leesBordTaken: (lade: Lade) => Promise<GefedereerdeTaak[]>;
  muteerBordTaak: (
    lade: Lade,
    actor: string,
    invoer: MutatieUitvoerInvoer,
  ) => Promise<GefedereerdeTaak>;
  leesGeheugenTaken: (lade: Lade) => Promise<GefedereerdeTaak[]>;
  muteerGeheugenTaak: (
    lade: Lade,
    actor: string,
    invoer: MutatieUitvoerInvoer,
  ) => Promise<GefedereerdeTaak>;
  leesNotitieTaken: (lade: Lade) => Promise<GefedereerdeTaak[]>;
  muteerNotitieTaak: (
    lade: Lade,
    actor: string,
    invoer: MutatieUitvoerInvoer,
  ) => Promise<GefedereerdeTaak>;
  leesCrmStand: (lade: Lade) => Promise<'uit' | 'gesloten' | 'open'>;
  leesCrmTaken: (lade: Lade) => Promise<GefedereerdeTaak[]>;
  muteerCrmTaak: (
    lade: Lade,
    invoer: MutatieUitvoerInvoer,
  ) => Promise<GefedereerdeTaak>;
  leesAfstemmingTaken: (lade: Lade) => Promise<GefedereerdeTaak[]>;
  muteerAfstemmingTaak: (
    lade: Lade,
    actor: string,
    invoer: MutatieUitvoerInvoer,
  ) => Promise<GefedereerdeTaak>;
  leesGithubTaken: (
    lade: Lade,
  ) => Promise<{
    items: GefedereerdeTaak[];
    alleenLezen?: boolean;
    foutCode?: string;
    statusOverride?: TaakBronOverzichtStatus['status'];
  }>;
  muteerGithubTaak: (
    lade: Lade,
    invoer: MutatieUitvoerInvoer,
  ) => Promise<GefedereerdeTaak>;
  leesAgendaTaken: (
    lade: Lade,
    email: string,
  ) => Promise<GefedereerdeTaak[]>;
  muteerAgendaTaak: (
    lade: Lade,
    email: string,
    invoer: MutatieUitvoerInvoer,
  ) => Promise<GefedereerdeTaak>;
  planTaakInAgenda: (
    lade: Lade,
    email: string,
    invoer: {
      bronUri: string;
      titel: string;
      begin: string;
      einde: string;
      beschrijving?: string;
      agendaId?: string;
      caldavAccountId?: string;
      caldavAgendaUrl?: string;
      sleutel: string;
    },
  ) => Promise<{
    ok: boolean;
    eventId?: string;
    eventUri?: string;
    agendaId?: string;
    fout?: string;
    status?: number;
  }>;
  leesNahaduvannyaTaken: (lade: Lade) => Promise<GefedereerdeTaak[]>;
  upsertNahaduvannyaSpiegel: (
    lade: Lade,
    items: Array<{
      externId: string;
      titel: string;
      status: TaakStatusNorm;
      prioriteit: TaakPrioriteitNorm;
      vervalOp?: string | null;
      inhoudHash: string;
      metadata: Record<string, unknown>;
    }>,
    bestandSha256?: string | null,
  ) => Promise<void>;
  muteerNahaduvannyaTaak: (
    lade: Lade,
    invoer: MutatieUitvoerInvoer,
  ) => Promise<{
    taak: GefedereerdeTaak;
    bijgewerktMarkdown?: string;
    nieuwSha256?: string;
  }>;
}

export interface MutatieUitvoerInvoer {
  bron: TaakBronSoort;
  actie: TaakMutatieActie;
  externId?: string;
  titel?: string;
  beschrijving?: string;
  status?: TaakStatusNorm;
  prioriteit?: TaakPrioriteitNorm;
  vervalOp?: string | null;
  verwachteHash?: string | null;
  verwachteSha256?: string | null;
  huidigeTekst?: string | null;
  reactieTekst?: string | null;
  meta?: Record<string, unknown>;
}

const kort = (v: unknown, max = 500) =>
  String(v ?? '')
    .replace(/\u0000/g, '')
    .trim()
    .slice(0, max);

const asIso = (v: unknown): string | null => {
  if (!v) return null;
  if (typeof v === 'number' && Number.isFinite(v)) {
    return new Date(v).toISOString();
  }
  const s = String(v).trim();
  if (!s) return null;
  const ms = Date.parse(s);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : s;
};

let vlagOverride: ((userId: string) => Promise<boolean>) | null = null;
export function zetTakenFederatieVlagVoorTest(
  fn: ((userId: string) => Promise<boolean>) | null,
): void {
  vlagOverride = fn;
}

export async function isTakenFederatieAan(userId: string): Promise<boolean> {
  if (vlagOverride) return vlagOverride(userId);
  try {
    const { berekenen } = await import('./vlaggen');
    const resultaat = await berekenen(
      { id: userId } as never,
      [TAKEN_FEDERATIE_VLAG],
    );
    return Boolean(resultaat.find((r) => r.key === TAKEN_FEDERATIE_VLAG)?.value);
  } catch {
    return false;
  }
}

const standaardGeheugenOpslag = maakPgTakenOpslag();

function standaardDeps(): TakenFederatieDeps {
  return {
    gegevensLade,
    inLade,
    rateLimit,
    journaalSchrijf,
    slaGebeurtenisOp,
    registreerKoppeling: registreerEcosysteemKoppeling,

    async leesBordTaken(lade) {
      return inLade(lade, async (q) => {
        const res = await q(
          `SELECT id, title, body, status, tags, author, created_at, updated_at
           FROM app.mcp_console_items
           WHERE kind = 'task' AND ${sqlLadeWaar('ruimte', lade, 1)}
           ORDER BY updated_at DESC NULLS LAST, created_at DESC
           LIMIT 200`,
          [lade.userId],
        );
        return (res.rows as Record<string, unknown>[]).map((r) => {
          const externId = String(r.id);
          const titel = kort(r.title, 300) || '—';
          const beschrijving = kort(r.body, 2000);
          const status = normaliseerTaakStatus('bord', r.status);
          const tags = Array.isArray(r.tags) ? r.tags.map(String) : [];
          const prioriteit = normaliseerTaakPrioriteit(
            tags.find((t) => /dringend|urgent|hoog|high|laag|low/i.test(t)),
          );
          const uri = bouwMrUri({
            ruimte: lade.ruimte,
            dienst: 'bord',
            soort: 'taak',
            id: veiligTaakMrId(externId),
          });
          return {
            sleutel: `bord:${externId}`,
            uri,
            bron: 'bord',
            externId,
            ruimte: lade.ruimte,
            titel,
            beschrijving,
            status,
            bronStatus: String(r.status || 'backlog'),
            prioriteit,
            vervalOp: null,
            bijgewerktOp: asIso(r.updated_at || r.created_at),
            inhoudHash: berekenTaakConflictHash({
              bron: 'bord',
              externId,
              titel,
              status,
              prioriteit,
              beschrijving,
            }),
            alleenLezen: false,
            bronRoute: mrUriNaarRoute(uri),
            tags,
          };
        });
      });
    },

    async muteerBordTaak(lade, actor, invoer) {
      return inLade(lade, async (q) => {
        const statusBron = denormaliseerStatusVoorBron(
          'bord',
          invoer.status ?? 'open',
        );
        if (invoer.actie === 'aanmaken' || !invoer.externId) {
          const titel = kort(invoer.titel, 160);
          if (!titel) throw new TakenFederatieFout('TITEL_VERPLICHT', 400);
          const body = kort(invoer.beschrijving, 4000);
          const res = await q(
            `INSERT INTO app.mcp_console_items
               (user_id, ruimte, kind, title, body, status, author, created_at, updated_at)
             VALUES ($1, $2, 'task', $3, $4, $5, $6, now(), now())
             RETURNING id, title, body, status, tags, created_at, updated_at`,
            [lade.userId, lade.ruimte, titel, body, statusBron, kort(actor, 80) || 'operator'],
          );
          const r = res.rows[0] as Record<string, unknown>;
          const externId = String(r.id);
          const uri = bouwMrUri({
            ruimte: lade.ruimte,
            dienst: 'bord',
            soort: 'taak',
            id: veiligTaakMrId(externId),
          });
          const status = normaliseerTaakStatus('bord', r.status);
          return {
            sleutel: `bord:${externId}`,
            uri,
            bron: 'bord',
            externId,
            ruimte: lade.ruimte,
            titel: String(r.title),
            beschrijving: String(r.body ?? ''),
            status,
            bronStatus: String(r.status),
            prioriteit: invoer.prioriteit ?? 'normaal',
            vervalOp: null,
            bijgewerktOp: asIso(r.updated_at),
            inhoudHash: berekenTaakConflictHash({
              bron: 'bord',
              externId,
              titel: String(r.title),
              status,
              prioriteit: invoer.prioriteit ?? 'normaal',
              beschrijving: String(r.body ?? ''),
            }),
            alleenLezen: false,
            bronRoute: mrUriNaarRoute(uri),
          };
        }

        const bestaand = await q(
          `SELECT id, title, body, status, tags, updated_at
           FROM app.mcp_console_items
           WHERE id::text = $2 AND kind = 'task' AND ${sqlLadeWaar('ruimte', lade, 1)}`,
          [lade.userId, invoer.externId],
        );
        if (!bestaand.rows[0]) {
          throw new TakenFederatieFout('BORD_TAAK_NIET_GEVONDEN', 404);
        }
        const cur = bestaand.rows[0] as Record<string, unknown>;
        const nieuwTitel = invoer.titel ? kort(invoer.titel, 160) : String(cur.title);
        const nieuwBody =
          typeof invoer.beschrijving === 'string'
            ? kort(invoer.beschrijving, 4000)
            : String(cur.body ?? '');
        const nieuwStatus = invoer.status
          ? denormaliseerStatusVoorBron('bord', invoer.status)
          : String(cur.status || 'backlog');
        const upd = await q(
          `UPDATE app.mcp_console_items
           SET title = $3, body = $4, status = $5, updated_at = now()
           WHERE id::text = $2 AND kind = 'task' AND ${sqlLadeWaar('ruimte', lade, 1)}
           RETURNING id, title, body, status, tags, updated_at`,
          [lade.userId, invoer.externId, nieuwTitel, nieuwBody, nieuwStatus],
        );
        const r = upd.rows[0] as Record<string, unknown>;
        const externId = String(r.id);
        const uri = bouwMrUri({
          ruimte: lade.ruimte,
          dienst: 'bord',
          soort: 'taak',
          id: veiligTaakMrId(externId),
        });
        const status = normaliseerTaakStatus('bord', r.status);
        return {
          sleutel: `bord:${externId}`,
          uri,
          bron: 'bord',
          externId,
          ruimte: lade.ruimte,
          titel: String(r.title),
          beschrijving: String(r.body ?? ''),
          status,
          bronStatus: String(r.status),
          prioriteit: invoer.prioriteit ?? 'normaal',
          vervalOp: null,
          bijgewerktOp: asIso(r.updated_at),
          inhoudHash: berekenTaakConflictHash({
            bron: 'bord',
            externId,
            titel: String(r.title),
            status,
            prioriteit: invoer.prioriteit ?? 'normaal',
            beschrijving: String(r.body ?? ''),
          }),
          alleenLezen: false,
          bronRoute: mrUriNaarRoute(uri),
        };
      });
    },

    async leesGeheugenTaken(lade) {
      const { taken } = await standaardGeheugenOpslag.overzicht(lade, { limiet: 100 });
      return taken.map((t) => {
        const externId = t.taakSleutel || t.id;
        const status = normaliseerTaakStatus('geheugen', t.status);
        const prioriteit = normaliseerTaakPrioriteit(t.prioriteit);
        const uri = bouwMrUri({
          ruimte: lade.ruimte,
          dienst: 'geheugen',
          soort: 'taak',
          id: veiligTaakMrId(externId),
        });
        return {
          sleutel: `geheugen:${externId}`,
          uri,
          bron: 'geheugen',
          externId,
          ruimte: lade.ruimte,
          titel: t.titel,
          beschrijving: t.doel,
          status,
          bronStatus: t.status,
          prioriteit,
          vervalOp: null,
          bijgewerktOp: asIso(t.bijgewerktOp),
          inhoudHash: berekenTaakConflictHash({
            bron: 'geheugen',
            externId,
            titel: t.titel,
            status,
            prioriteit,
            beschrijving: t.doel,
          }),
          alleenLezen: false,
          bronRoute: mrUriNaarRoute(uri),
          meta: { taakId: t.id, taakSleutel: t.taakSleutel, agent: t.huidigeAgent },
        };
      });
    },

    async muteerGeheugenTaak(lade, actor, invoer) {
      const sleutel =
        kort(invoer.externId, 100) ||
        `fed-${Date.now().toString(36)}-${randomUUID().slice(0, 6)}`;
      let titel = kort(invoer.titel, 240);
      let doel = kort(invoer.beschrijving, 4000);
      if (invoer.actie !== 'aanmaken' && (!titel || invoer.beschrijving === undefined)) {
        const bestaand = await standaardGeheugenOpslag.detail(lade, sleutel);
        if (!bestaand.ok) {
          throw new TakenFederatieFout(bestaand.code, bestaand.httpStatus);
        }
        if (!titel) titel = bestaand.pakket.taak.titel;
        if (invoer.beschrijving === undefined) doel = bestaand.pakket.taak.doel;
      }
      if (!titel) throw new TakenFederatieFout('TITEL_VERPLICHT', 400);
      const statusBron = denormaliseerStatusVoorBron(
        'geheugen',
        invoer.status ?? 'open',
      );
      const res = await standaardGeheugenOpslag.opslaan(
        lade,
        {
          taakSleutel: sleutel,
          titel,
          doel,
          status: statusBron as never,
          prioriteit: invoer.prioriteit === 'dringend' ? 'kritiek' : (invoer.prioriteit ?? 'normaal'),
        },
        kort(actor, 60) || 'operator',
      );
      if (!res.ok) {
        throw new TakenFederatieFout(res.code, res.httpStatus);
      }
      const t = res.pakket.taak;
      const status = normaliseerTaakStatus('geheugen', t.status);
      const prioriteit = normaliseerTaakPrioriteit(t.prioriteit);
      const uri = bouwMrUri({
        ruimte: lade.ruimte,
        dienst: 'geheugen',
        soort: 'taak',
        id: veiligTaakMrId(t.taakSleutel),
      });
      return {
        sleutel: `geheugen:${t.taakSleutel}`,
        uri,
        bron: 'geheugen',
        externId: t.taakSleutel,
        ruimte: lade.ruimte,
        titel: t.titel,
        beschrijving: t.doel,
        status,
        bronStatus: t.status,
        prioriteit,
        vervalOp: null,
        bijgewerktOp: asIso(t.bijgewerktOp),
        inhoudHash: berekenTaakConflictHash({
          bron: 'geheugen',
          externId: t.taakSleutel,
          titel: t.titel,
          status,
          prioriteit,
          beschrijving: t.doel,
        }),
        alleenLezen: false,
        bronRoute: mrUriNaarRoute(uri),
      };
    },

    async leesNotitieTaken(lade) {
      const lijst = await notitiesLijst(lade, { weergave: 'alle', limiet: 80 });
      const uit: GefedereerdeTaak[] = [];
      for (const n of lijst.notities) {
        const regels = lijstRegels(n.inhoud);
        if (regels.length === 0) continue;
        for (const r of regels) {
          const externId = `${n.id}::${r.regel}`;
          const status: TaakStatusNorm = r.af ? 'afgerond' : 'open';
          const uri = bouwMrUri({
            ruimte: lade.ruimte,
            dienst: 'notities',
            soort: 'notitie',
            id: veiligTaakMrId(n.id),
          });
          uit.push({
            sleutel: `notities:${externId}`,
            uri,
            bron: 'notities',
            externId,
            ruimte: lade.ruimte,
            titel: r.tekst,
            beschrijving: n.titel,
            status,
            bronStatus: r.af ? 'x' : ' ',
            prioriteit: n.vast ? 'hoog' : 'normaal',
            vervalOp: null,
            bijgewerktOp: asIso(n.gewijzigdOp),
            inhoudHash: berekenTaakConflictHash({
              bron: 'notities',
              externId,
              titel: r.tekst,
              status,
              beschrijving: n.titel,
            }),
            alleenLezen: false,
            bronRoute: mrUriNaarRoute(uri),
            tags: n.etiketten,
            meta: { notitieId: n.id, notitieTitel: n.titel, regel: r.regel },
          });
        }
      }
      return uit;
    },

    async muteerNotitieTaak(lade, actor, invoer) {
      if (invoer.actie === 'aanmaken' || !invoer.externId) {
        const titel = kort(invoer.titel, 200);
        if (!titel) throw new TakenFederatieFout('TITEL_VERPLICHT', 400);
        const checkbox = invoer.status === 'afgerond' ? 'x' : ' ';
        const aangemaakt = await notitieMaken(
          lade,
          {
            titel,
            inhoud: `- [${checkbox}] ${titel}${invoer.beschrijving ? `\n${kort(invoer.beschrijving, 1500)}` : ''}`,
            soort: 'lijst',
            kleur: 'geen',
            etiketten: ['taak'],
            mapId: null,
            vast: invoer.prioriteit === 'hoog' || invoer.prioriteit === 'dringend',
          },
          { auteur: kort(actor, 80) || 'operator', herkomst: { bron: 'taken-federatie' } },
        );
        if ('fout' in aangemaakt) {
          throw new TakenFederatieFout(aangemaakt.fout, 400);
        }
        const externId = `${aangemaakt.id}::0`;
        const uri = bouwMrUri({
          ruimte: lade.ruimte,
          dienst: 'notities',
          soort: 'notitie',
          id: veiligTaakMrId(aangemaakt.id),
        });
        const status = invoer.status ?? 'open';
        return {
          sleutel: `notities:${externId}`,
          uri,
          bron: 'notities',
          externId,
          ruimte: lade.ruimte,
          titel,
          beschrijving: aangemaakt.titel,
          status,
          bronStatus: checkbox,
          prioriteit: invoer.prioriteit ?? 'normaal',
          vervalOp: null,
          bijgewerktOp: asIso(aangemaakt.gewijzigdOp),
          inhoudHash: berekenTaakConflictHash({
            bron: 'notities',
            externId,
            titel,
            status,
            beschrijving: aangemaakt.titel,
          }),
          alleenLezen: false,
          bronRoute: mrUriNaarRoute(uri),
        };
      }

      const [notitieId, regelStr] = String(invoer.externId).split('::');
      const regelNr = Number.parseInt(regelStr ?? '0', 10);
      const gelezen = await notitieLezen(lade, notitieId);
      if (!gelezen) throw new TakenFederatieFout('NOTITIE_NIET_GEVONDEN', 404);
      const regels = lijstRegels(gelezen.inhoud);
      const doelRegel = regels.find((x) => x.regel === regelNr) ?? regels[0];
      if (!doelRegel) {
        throw new TakenFederatieFout('NOTITIE_CHECKLISTREGEL_NIET_GEVONDEN', 404);
      }

      let nieuwInhoud = gelezen.inhoud;
      const gewenstAf = invoer.status === 'afgerond';
      if (invoer.status !== undefined && doelRegel.af !== gewenstAf) {
        nieuwInhoud = lijstRegelOmzetten(nieuwInhoud, doelRegel.regel);
      }
      if (typeof invoer.titel === 'string' && invoer.titel.trim()) {
        const lijnen = nieuwInhoud.split('\n');
        const vink = (invoer.status ? gewenstAf : doelRegel.af) ? 'x' : ' ';
        lijnen[doelRegel.regel] = `- [${vink}] ${kort(invoer.titel, 200)}`;
        nieuwInhoud = lijnen.join('\n');
      }
      const wijzig = await notitieWijzigen(
        lade,
        notitieId,
        { inhoud: nieuwInhoud },
        null,
        { auteur: kort(actor, 80) || 'operator', reden: 'taken-federatie' },
      );
      if (!wijzig.ok) {
        throw new TakenFederatieFout(wijzig.fout, wijzig.fout === 'VERSIE_VEROUDERD' ? 409 : 400);
      }
      const bijgewerktRegel =
        lijstRegels(wijzig.notitie.inhoud).find((x) => x.regel === doelRegel.regel) ?? doelRegel;
      const externId = `${wijzig.notitie.id}::${bijgewerktRegel.regel}`;
      const status: TaakStatusNorm = bijgewerktRegel.af ? 'afgerond' : 'open';
      const uri = bouwMrUri({
        ruimte: lade.ruimte,
        dienst: 'notities',
        soort: 'notitie',
        id: veiligTaakMrId(wijzig.notitie.id),
      });
      return {
        sleutel: `notities:${externId}`,
        uri,
        bron: 'notities',
        externId,
        ruimte: lade.ruimte,
        titel: bijgewerktRegel.tekst,
        beschrijving: wijzig.notitie.titel,
        status,
        bronStatus: bijgewerktRegel.af ? 'x' : ' ',
        prioriteit: wijzig.notitie.vast ? 'hoog' : 'normaal',
        vervalOp: null,
        bijgewerktOp: asIso(wijzig.notitie.gewijzigdOp),
        inhoudHash: berekenTaakConflictHash({
          bron: 'notities',
          externId,
          titel: bijgewerktRegel.tekst,
          status,
          beschrijving: wijzig.notitie.titel,
        }),
        alleenLezen: false,
        bronRoute: mrUriNaarRoute(uri),
      };
    },

    async leesCrmStand(lade) {
      return kluisStand(lade);
    },

    async leesCrmTaken(lade) {
      const gegevens = await leesKlantgegevens(lade);
      return gegevens.taken.map((t) => {
        const status: TaakStatusNorm = t.klaar ? 'afgerond' : 'open';
        const uri = bouwMrUri({
          ruimte: lade.ruimte,
          dienst: 'crm',
          soort: 'taak',
          id: veiligTaakMrId(t.id),
        });
        return {
          sleutel: `crm:${t.id}`,
          uri,
          bron: 'crm',
          externId: t.id,
          ruimte: lade.ruimte,
          titel: t.titel,
          beschrijving: t.datum ? `Datum: ${t.datum}` : '',
          status,
          bronStatus: t.klaar ? 'done' : 'open',
          prioriteit: 'normaal',
          vervalOp: asIso(t.datum),
          bijgewerktOp: asIso(t.aangemaakt),
          inhoudHash: berekenTaakConflictHash({
            bron: 'crm',
            externId: t.id,
            titel: t.titel,
            status,
            vervalOp: t.datum,
          }),
          alleenLezen: t.klaar,
          alleenLezenReden: t.klaar ? 'CRM_ALLEEN_AFRONDEN' : null,
          bronRoute: mrUriNaarRoute(uri),
          meta: { klantId: t.klantId, kansId: t.kansId },
        };
      });
    },

    async muteerCrmTaak(lade, invoer) {
      const stand = await kluisStand(lade);
      if (stand !== 'open') {
        throw new TakenFederatieFout('SLEUTELKLUIS_GESLOTEN', 423);
      }
      if (invoer.actie === 'aanmaken' || !invoer.externId) {
        const klantId = kort(invoer.meta?.klantId, 120);
        if (!klantId) throw new TakenFederatieFout('KLANT_ID_VEREIST', 400);
        const titel = kort(invoer.titel, 200);
        if (!titel) throw new TakenFederatieFout('TITEL_VERPLICHT', 400);
        const sleutel = kort(invoer.meta?.idempotentieSleutel, 120) || `fed-${randomUUID()}`;
        const out = await schrijfKlantopdracht(lade, 'taak', {
          klantId,
          kansId: kort(invoer.meta?.kansId, 120),
          titel,
          datum: invoer.vervalOp ? String(invoer.vervalOp).slice(0, 10) : '',
          sleutel,
        });
        const id = out.id;
        const uri = bouwMrUri({
          ruimte: lade.ruimte,
          dienst: 'crm',
          soort: 'taak',
          id: veiligTaakMrId(id),
        });
        return {
          sleutel: `crm:${id}`,
          uri,
          bron: 'crm',
          externId: id,
          ruimte: lade.ruimte,
          titel,
          status: 'open',
          bronStatus: 'open',
          prioriteit: invoer.prioriteit ?? 'normaal',
          vervalOp: asIso(invoer.vervalOp),
          bijgewerktOp: new Date().toISOString(),
          inhoudHash: berekenTaakConflictHash({
            bron: 'crm',
            externId: id,
            titel,
            status: 'open',
            vervalOp: invoer.vervalOp ?? null,
          }),
          alleenLezen: false,
          bronRoute: mrUriNaarRoute(uri),
          meta: { klantId },
        };
      }

      if (invoer.status && invoer.status !== 'afgerond') {
        throw new TakenFederatieFout('CRM_ALLEEN_AFRONDEN', 422);
      }
      const sleutel = kort(invoer.meta?.idempotentieSleutel, 120) || `fed-${randomUUID()}`;
      await schrijfKlantopdracht(lade, 'afronden', {
        taakId: invoer.externId,
        sleutel,
      });
      const gegevens = await leesKlantgegevens(lade);
      const gevonden = gegevens.taken.find((x) => x.id === invoer.externId);
      const titel = gevonden?.titel || kort(invoer.titel, 200) || invoer.externId;
      const uri = bouwMrUri({
        ruimte: lade.ruimte,
        dienst: 'crm',
        soort: 'taak',
        id: veiligTaakMrId(invoer.externId),
      });
      return {
        sleutel: `crm:${invoer.externId}`,
        uri,
        bron: 'crm',
        externId: invoer.externId,
        ruimte: lade.ruimte,
        titel,
        status: 'afgerond',
        bronStatus: 'done',
        prioriteit: 'normaal',
        vervalOp: asIso(gevonden?.datum),
        bijgewerktOp: new Date().toISOString(),
        inhoudHash: berekenTaakConflictHash({
          bron: 'crm',
          externId: invoer.externId,
          titel,
          status: 'afgerond',
          vervalOp: gevonden?.datum ?? null,
        }),
        alleenLezen: true,
        alleenLezenReden: 'CRM_ALLEEN_AFRONDEN',
        bronRoute: mrUriNaarRoute(uri),
      };
    },

    async leesAfstemmingTaken(lade) {
      const kaarten = await eigenKaarten(lade.userId);
      return kaarten.map((rec) => {
        const k = kaartUit(rec);
        const titel = afstemmingTekst(k.titel, 'uk') || k.externId || k.id;
        const beschrijving = afstemmingTekst(k.samenvatting, 'uk');
        const status = normaliseerTaakStatus('afstemming', k.levensfase);
        const prioriteit = normaliseerTaakPrioriteit(k.prioriteit);
        const uri = bouwMrUri({
          ruimte: lade.ruimte,
          dienst: 'afstemming',
          soort: 'kaart',
          id: veiligTaakMrId(k.id),
        });
        return {
          sleutel: `afstemming:${k.id}`,
          uri,
          bron: 'afstemming',
          externId: k.id,
          ruimte: lade.ruimte,
          titel,
          beschrijving,
          status,
          bronStatus: k.levensfase,
          prioriteit,
          vervalOp: null,
          bijgewerktOp: asIso(k.bijgewerktOp),
          inhoudHash: berekenTaakConflictHash({
            bron: 'afstemming',
            externId: k.id,
            titel,
            status,
            prioriteit,
            beschrijving,
          }),
          alleenLezen: false,
          bronRoute: mrUriNaarRoute(uri),
          meta: { externId: k.externId, dienst: k.dienst, categorie: k.categorie },
        };
      });
    },

    async muteerAfstemmingTaak(lade, actor, invoer) {
      const actorObj = { id: actor, soort: 'eigenaar' as const, naam: actor };
      if (invoer.actie === 'aanmaken' || !invoer.externId) {
        const titel = kort(invoer.titel, 200);
        if (!titel) throw new TakenFederatieFout('TITEL_VERPLICHT', 400);
        const bestaand = await eigenKaarten(lade.userId);
        const externId = volgendKrtNummer(bestaand);
        const samenvatting = kort(invoer.beschrijving, 1200) || titel;
        const prio =
          invoer.prioriteit === 'dringend'
            ? 'P0'
            : invoer.prioriteit === 'hoog'
              ? 'P1'
              : invoer.prioriteit === 'laag'
                ? 'P3'
                : 'P2';
        const { kaart } = await nieuweKaartMetRevisie(lade.userId, {
          externId,
          titel: [titel, titel],
          samenvatting: [samenvatting, samenvatting],
          bedoeling: samenvatting,
          verwachtGedrag: samenvatting,
          criteria: [],
          dienst: 'taken',
          categorie: 'taak',
          prioriteit: prio,
          bronSoort: 'agent',
          provenance: 'taken-federatie',
          actor: actorObj,
        });
        const status = normaliseerTaakStatus('afstemming', kaart.levensfase);
        const uri = bouwMrUri({
          ruimte: lade.ruimte,
          dienst: 'afstemming',
          soort: 'kaart',
          id: veiligTaakMrId(kaart.id),
        });
        return {
          sleutel: `afstemming:${kaart.id}`,
          uri,
          bron: 'afstemming',
          externId: kaart.id,
          ruimte: lade.ruimte,
          titel,
          beschrijving: samenvatting,
          status,
          bronStatus: kaart.levensfase,
          prioriteit: normaliseerTaakPrioriteit(kaart.prioriteit),
          vervalOp: null,
          bijgewerktOp: asIso(kaart.bijgewerktOp),
          inhoudHash: berekenTaakConflictHash({
            bron: 'afstemming',
            externId: kaart.id,
            titel,
            status,
            beschrijving: samenvatting,
          }),
          alleenLezen: false,
          bronRoute: mrUriNaarRoute(uri),
        };
      }

      const kaart = await eenKaartRecord(lade.userId, invoer.externId);
      if (!kaart) throw new TakenFederatieFout('AFSTEMMING_KAART_NIET_GEVONDEN', 404);
      const levensfase =
        invoer.status === 'afgerond'
          ? 'released'
          : invoer.status === 'bezig'
            ? 'in_review'
            : invoer.status === 'geblokkeerd'
              ? 'blocked'
              : 'draft';
      const patch: Partial<typeof kaart> = {
        ...(invoer.status ? { levensfase: levensfase as never } : {}),
        ...(invoer.titel ? { titel: [kort(invoer.titel, 200), kort(invoer.titel, 200)] } : {}),
        ...(typeof invoer.beschrijving === 'string'
          ? { samenvatting: [kort(invoer.beschrijving, 1200), kort(invoer.beschrijving, 1200)] }
          : {}),
      };
      const bijgewerkt = await kaartBijwerken(lade.userId, kaart, patch);
      await schrijfGebeurtenis(
        lade.userId,
        bijgewerkt.id,
        'fase',
        actorObj,
        'taken-federatie',
        { levensfase: bijgewerkt.levensfase },
      );
      const titel = afstemmingTekst(bijgewerkt.titel, 'uk') || bijgewerkt.externId;
      const beschrijving = afstemmingTekst(bijgewerkt.samenvatting, 'uk');
      const status = normaliseerTaakStatus('afstemming', bijgewerkt.levensfase);
      const uri = bouwMrUri({
        ruimte: lade.ruimte,
        dienst: 'afstemming',
        soort: 'kaart',
        id: veiligTaakMrId(bijgewerkt.id),
      });
      return {
        sleutel: `afstemming:${bijgewerkt.id}`,
        uri,
        bron: 'afstemming',
        externId: bijgewerkt.id,
        ruimte: lade.ruimte,
        titel,
        beschrijving,
        status,
        bronStatus: bijgewerkt.levensfase,
        prioriteit: normaliseerTaakPrioriteit(bijgewerkt.prioriteit),
        vervalOp: null,
        bijgewerktOp: asIso(bijgewerkt.bijgewerktOp),
        inhoudHash: berekenTaakConflictHash({
          bron: 'afstemming',
          externId: bijgewerkt.id,
          titel,
          status,
          beschrijving,
        }),
        alleenLezen: false,
        bronRoute: mrUriNaarRoute(uri),
      };
    },

    async leesGithubTaken(lade) {
      const wie = { userId: lade.userId, ruimte: lade.ruimte };
      const reposRes = await ghRepos(wie, { page: 1 });
      if (!reposRes.ok) {
        if (reposRes.error === 'SLEUTELKLUIS_GESLOTEN') {
          return {
            items: [],
            statusOverride: 'sleutelkluis_gesloten',
            foutCode: 'SLEUTELKLUIS_GESLOTEN',
          };
        }
        if (reposRes.error === 'GITHUB_TOKEN_MISSING') {
          return { items: [], statusOverride: 'uit', foutCode: 'GITHUB_TOKEN_MISSING' };
        }
        return { items: [], statusOverride: 'fout', foutCode: reposRes.error };
      }

      const reposList = Array.isArray(reposRes.data?.repos)
        ? (reposRes.data.repos as Array<{
            fullName: string;
            permissions?: { push?: boolean };
          }>)
        : [];
      const repos = reposList.slice(0, 6);
      const items: GefedereerdeTaak[] = [];
      for (const repo of repos) {
        const iss = await ghIssues(wie, repo.fullName, { state: 'open', kind: 'issue' });
        if (!iss.ok) continue;
        const alleenLezen = repo.permissions ? repo.permissions.push === false : false;
        const issueLijst = Array.isArray(iss.data?.items)
          ? (iss.data.items as Array<{
              number: number;
              title: string;
              body?: string;
              state: string;
              updatedAt?: string;
              url?: string;
              labels?: Array<{ name: string }>;
            }>)
          : [];
        for (const it of issueLijst.slice(0, 25)) {
          const externId = `${repo.fullName}#${it.number}`;
          const status = normaliseerTaakStatus('github', it.state);
          const uri = bouwMrUri({
            ruimte: lade.ruimte,
            dienst: 'github',
            soort: 'issue',
            id: veiligTaakMrId(externId),
          });
          items.push({
            sleutel: `github:${externId}`,
            uri,
            bron: 'github',
            externId,
            ruimte: lade.ruimte,
            titel: it.title,
            beschrijving: it.body || '',
            status,
            bronStatus: it.state,
            prioriteit: normaliseerTaakPrioriteit(
              (it.labels || []).map((l) => l.name).join(' '),
            ),
            vervalOp: null,
            bijgewerktOp: asIso(it.updatedAt),
            inhoudHash: berekenTaakConflictHash({
              bron: 'github',
              externId,
              titel: it.title,
              status,
              beschrijving: it.body || '',
            }),
            alleenLezen,
            alleenLezenReden: alleenLezen ? 'GITHUB_ALLEEN_LEZEN' : null,
            bronRoute: mrUriNaarRoute(uri),
            project: repo.fullName,
            tags: (it.labels || []).map((l) => l.name),
            meta: { repo: repo.fullName, number: it.number, url: it.url, alleenLezen },
          });
        }
      }
      return { items };
    },

    async muteerGithubTaak(lade, invoer) {
      if (invoer.meta?.alleenLezen === true) {
        throw new TakenFederatieFout('GITHUB_ALLEEN_LEZEN', 422);
      }
      const wie = { userId: lade.userId, ruimte: lade.ruimte };
      if (invoer.actie === 'aanmaken' || !invoer.externId) {
        const repo = kort(invoer.meta?.repo, 180);
        const titel = kort(invoer.titel, 240);
        if (!repo) throw new TakenFederatieFout('GITHUB_REPO_VEREIST', 400);
        if (!titel) throw new TakenFederatieFout('TITEL_VERPLICHT', 400);
        const res = await ghCreateIssue(wie, repo, titel, kort(invoer.beschrijving, 4000));
        if (!res.ok) {
          if (res.status === 403 || res.error === 'GITHUB_ALLEEN_LEZEN') {
            throw new TakenFederatieFout('GITHUB_ALLEEN_LEZEN', 422);
          }
          throw new TakenFederatieFout(res.error, res.status);
        }
        const externId = `${repo}#${res.data.number}`;
        const uri = bouwMrUri({
          ruimte: lade.ruimte,
          dienst: 'github',
          soort: 'issue',
          id: veiligTaakMrId(externId),
        });
        return {
          sleutel: `github:${externId}`,
          uri,
          bron: 'github',
          externId,
          ruimte: lade.ruimte,
          titel,
          beschrijving: kort(invoer.beschrijving, 4000),
          status: 'open',
          bronStatus: 'open',
          prioriteit: 'normaal',
          vervalOp: null,
          bijgewerktOp: new Date().toISOString(),
          inhoudHash: berekenTaakConflictHash({
            bron: 'github',
            externId,
            titel,
            status: 'open',
          }),
          alleenLezen: false,
          bronRoute: mrUriNaarRoute(uri),
          project: repo,
        };
      }

      const [repo, nrStr] = String(invoer.externId).split('#');
      const nr = Number.parseInt(nrStr ?? '', 10);
      if (!repo || !Number.isFinite(nr)) {
        throw new TakenFederatieFout('GITHUB_EXTERN_ID_ONGELDIG', 400);
      }
      if (invoer.reactieTekst && String(invoer.reactieTekst).trim()) {
        const cRes = await ghComment(wie, repo, nr, kort(invoer.reactieTekst, 4000));
        if (!cRes.ok) {
          if (cRes.status === 403 || cRes.error === 'GITHUB_ALLEEN_LEZEN') {
            throw new TakenFederatieFout('GITHUB_ALLEEN_LEZEN', 422);
          }
          throw new TakenFederatieFout(cRes.error, cRes.status);
        }
      }
      const state = invoer.status
        ? (denormaliseerStatusVoorBron('github', invoer.status) as 'open' | 'closed')
        : undefined;
      const upd = await ghZaakBijwerken(wie, repo, nr, {
        ...(invoer.titel ? { title: kort(invoer.titel, 240) } : {}),
        ...(typeof invoer.beschrijving === 'string'
          ? { body: kort(invoer.beschrijving, 4000) }
          : {}),
        ...(state ? { state } : {}),
      });
      if (!upd.ok) {
        if (upd.status === 403 || upd.error === 'GITHUB_ALLEEN_LEZEN') {
          throw new TakenFederatieFout('GITHUB_ALLEEN_LEZEN', 422);
        }
        throw new TakenFederatieFout(upd.error, upd.status);
      }
      const status = normaliseerTaakStatus('github', upd.data.state);
      const uri = bouwMrUri({
        ruimte: lade.ruimte,
        dienst: 'github',
        soort: 'issue',
        id: veiligTaakMrId(invoer.externId),
      });
      return {
        sleutel: `github:${invoer.externId}`,
        uri,
        bron: 'github',
        externId: invoer.externId,
        ruimte: lade.ruimte,
        titel: upd.data.title,
        beschrijving: upd.data.body || '',
        status,
        bronStatus: upd.data.state,
        prioriteit: 'normaal',
        vervalOp: null,
        bijgewerktOp: asIso(upd.data.updatedAt),
        inhoudHash: berekenTaakConflictHash({
          bron: 'github',
          externId: invoer.externId,
          titel: upd.data.title,
          status,
          beschrijving: upd.data.body || '',
        }),
        alleenLezen: false,
        bronRoute: mrUriNaarRoute(uri),
        project: repo,
      };
    },

    async leesAgendaTaken(lade, email) {
      return metLade(lade, 'agenda', async () => {
        let schrijfbaar = false;
        if (email) {
          const scope = await googleSuiteAgendaScopeStatusVoorEmail(
            lade.userId,
            email,
          ).catch(() => ({ schrijven: false }));
          schrijfbaar = Boolean(scope.schrijven);
        }
        const lijst = await agendaItems(lade.userId, { schrijfbaar });
        const nuMs = Date.now() - 7 * 86_400_000;
        const horizonMs = Date.now() + 90 * 86_400_000;
        return lijst.items
          .filter((it) => {
            const ms = Date.parse(it.begin);
            return !Number.isFinite(ms) || (ms >= nuMs && ms <= horizonMs);
          })
          .slice(0, 80)
          .map((it) => {
            const isIcs = it.bron === 'ics' || it.id.toLowerCase().startsWith('ics:');
            const alleenLezen = isIcs || (!it.schrijfbaar && it.bron !== 'caldav');
            const status = normaliseerTaakStatus('agenda', it.status);
            const uri = bouwMrUri({
              ruimte: lade.ruimte,
              dienst: 'agenda',
              soort: 'afspraak',
              id: veiligTaakMrId(it.id),
            });
            return {
              sleutel: `agenda:${it.id}`,
              uri,
              bron: 'agenda',
              externId: it.id,
              ruimte: lade.ruimte,
              titel: it.titel || '—',
              beschrijving: it.beschrijving || it.locatie || '',
              status,
              bronStatus: it.status,
              prioriteit: 'normaal',
              vervalOp: asIso(it.begin),
              bijgewerktOp: asIso(it.begin),
              inhoudHash: berekenTaakConflictHash({
                bron: 'agenda',
                externId: it.id,
                titel: it.titel || '—',
                status,
                vervalOp: it.begin,
                beschrijving: it.beschrijving || '',
              }),
              alleenLezen,
              alleenLezenReden: isIcs ? 'AGENDA_ALLEEN_LEZEN' : null,
              bronRoute: mrUriNaarRoute(uri),
              meta: {
                agendaBron: it.bron,
                agendaId: it.agendaId,
                etag: it.etag,
                begin: it.begin,
                einde: it.einde,
              },
            };
          });
      });
    },

    async muteerAgendaTaak(lade, email, invoer) {
      const externId = kort(invoer.externId, 500);
      const agendaBron = kort(invoer.meta?.agendaBron, 40).toLowerCase();
      if (agendaBron === 'ics' || externId.toLowerCase().startsWith('ics:')) {
        throw new TakenFederatieFout('AGENDA_ALLEEN_LEZEN', 422);
      }

      return metLade(lade, 'agenda', async () => {
        const begin =
          asIso(invoer.meta?.begin || invoer.vervalOp) ||
          new Date(Date.now() + 3_600_000).toISOString();
        const einde =
          asIso(invoer.meta?.einde) ||
          new Date(Date.parse(begin) + 3_600_000).toISOString();
        const titel = kort(invoer.titel, 300) || 'Taak / Завдання';
        const sleutel =
          kort(invoer.meta?.idempotentieSleutel, 100) ||
          `fed-ag-${Date.now().toString(36)}-${randomUUID().slice(0, 8)}`;

        if (agendaBron === 'caldav' || externId.toLowerCase().startsWith('caldav:')) {
          const caldavAccountId = kort(invoer.meta?.caldavAccountId, 120);
          const caldavAgendaUrl = kort(invoer.meta?.caldavAgendaUrl, 1000);
          if (!caldavAccountId || !caldavAgendaUrl) {
            throw new TakenFederatieFout('AGENDA_CALDAV_PARAMETERS_VEREIST', 400);
          }
          const res = await caldavBewaarGebeurtenis(lade.userId, {
            sleutel,
            accountId: caldavAccountId,
            agendaUrl: caldavAgendaUrl,
            uid: invoer.meta?.caldavUid,
            bronHref: invoer.meta?.caldavHref,
            etag: invoer.meta?.etag,
            vorm: {
              titel,
              beschrijving: kort(invoer.beschrijving, 2000),
              begin,
              einde,
              heleDag: false,
            },
          });
          if (!res.ok) {
            throw new TakenFederatieFout(
              res.fout || 'AGENDA_SCHRIJVEN_MISLUKT',
              res.uitslag === 'conflict' ? 409 : res.uitslag === 'geen-recht' ? 403 : 422,
            );
          }
          const id = res.gebeurtenisId || externId || sleutel;
          const uri = bouwMrUri({
            ruimte: lade.ruimte,
            dienst: 'agenda',
            soort: 'afspraak',
            id: veiligTaakMrId(id),
          });
          return {
            sleutel: `agenda:${id}`,
            uri,
            bron: 'agenda',
            externId: id,
            ruimte: lade.ruimte,
            titel,
            beschrijving: kort(invoer.beschrijving, 2000),
            status: invoer.status ?? 'open',
            bronStatus: 'confirmed',
            prioriteit: invoer.prioriteit ?? 'normaal',
            vervalOp: begin,
            bijgewerktOp: new Date().toISOString(),
            inhoudHash: berekenTaakConflictHash({
              bron: 'agenda',
              externId: id,
              titel,
              status: invoer.status ?? 'open',
              vervalOp: begin,
            }),
            alleenLezen: false,
            bronRoute: mrUriNaarRoute(uri),
          };
        }

        // Google Calendar pad
        const ctx = { ownerUserId: lade.userId, email };
        if (invoer.actie === 'aanmaken' || !externId) {
          const res = await gebeurtenisAanmaken(ctx, {
            sleutel,
            vorm: {
              agendaId: kort(invoer.meta?.agendaId, 200) || 'primary',
              titel,
              beschrijving: kort(invoer.beschrijving, 2000),
              begin,
              einde,
              heleDag: false,
            },
          });
          if (!res.ok) {
            throw new TakenFederatieFout(
              res.fout || 'AGENDA_SCHRIJVEN_MISLUKT',
              res.uitslag === 'conflict' ? 409 : res.uitslag === 'geen-recht' ? 403 : 422,
            );
          }
          const id = `google:${res.agendaId || 'primary'}:${res.gebeurtenisId || sleutel}`;
          const uri = bouwMrUri({
            ruimte: lade.ruimte,
            dienst: 'agenda',
            soort: 'afspraak',
            id: veiligTaakMrId(id),
          });
          return {
            sleutel: `agenda:${id}`,
            uri,
            bron: 'agenda',
            externId: id,
            ruimte: lade.ruimte,
            titel,
            beschrijving: kort(invoer.beschrijving, 2000),
            status: invoer.status ?? 'open',
            bronStatus: 'confirmed',
            prioriteit: invoer.prioriteit ?? 'normaal',
            vervalOp: begin,
            bijgewerktOp: new Date().toISOString(),
            inhoudHash: berekenTaakConflictHash({
              bron: 'agenda',
              externId: id,
              titel,
              status: invoer.status ?? 'open',
              vervalOp: begin,
            }),
            alleenLezen: false,
            bronRoute: mrUriNaarRoute(uri),
          };
        }

        const [, agId = 'primary', evId = externId] = externId.toLowerCase().startsWith('google:')
          ? externId.split(':')
          : ['google', kort(invoer.meta?.agendaId, 200) || 'primary', externId];
        const res = await gebeurtenisWijzigen(ctx, {
          sleutel,
          agendaId: agId,
          gebeurtenisId: evId,
          etag: kort(invoer.meta?.etag, 300),
          vorm: {
            agendaId: agId,
            gebeurtenisId: evId,
            titel,
            beschrijving: kort(invoer.beschrijving, 2000),
            begin,
            einde,
            heleDag: false,
          },
        });
        if (!res.ok) {
          throw new TakenFederatieFout(
            res.fout || 'AGENDA_SCHRIJVEN_MISLUKT',
            res.uitslag === 'conflict' ? 409 : res.uitslag === 'geen-recht' ? 403 : 422,
          );
        }
        const uri = bouwMrUri({
          ruimte: lade.ruimte,
          dienst: 'agenda',
          soort: 'afspraak',
          id: veiligTaakMrId(externId),
        });
        return {
          sleutel: `agenda:${externId}`,
          uri,
          bron: 'agenda',
          externId,
          ruimte: lade.ruimte,
          titel,
          beschrijving: kort(invoer.beschrijving, 2000),
          status: invoer.status ?? 'open',
          bronStatus: 'confirmed',
          prioriteit: invoer.prioriteit ?? 'normaal',
          vervalOp: begin,
          bijgewerktOp: new Date().toISOString(),
          inhoudHash: berekenTaakConflictHash({
            bron: 'agenda',
            externId,
            titel,
            status: invoer.status ?? 'open',
            vervalOp: begin,
          }),
          alleenLezen: false,
          bronRoute: mrUriNaarRoute(uri),
        };
      });
    },

    async planTaakInAgenda(lade, email, invoer) {
      if (kort(invoer.agendaId, 200).toLowerCase().startsWith('ics:')) {
        return { ok: false, fout: 'AGENDA_ALLEEN_LEZEN', status: 422 };
      }
      return metLade(lade, 'agenda', async () => {
        if (invoer.caldavAccountId && invoer.caldavAgendaUrl) {
          const res = await caldavBewaarGebeurtenis(lade.userId, {
            sleutel: invoer.sleutel,
            accountId: invoer.caldavAccountId,
            agendaUrl: invoer.caldavAgendaUrl,
            vorm: {
              titel: invoer.titel,
              beschrijving: invoer.beschrijving || invoer.bronUri,
              begin: invoer.begin,
              einde: invoer.einde,
              heleDag: false,
            },
          });
          if (!res.ok) {
            return {
              ok: false,
              fout: res.fout || 'AGENDA_PLANNEN_MISLUKT',
              status: res.uitslag === 'geen-recht' ? 403 : 422,
            };
          }
          const id = res.gebeurtenisId || invoer.sleutel;
          return {
            ok: true,
            eventId: id,
            agendaId: res.agendaId,
            eventUri: bouwMrUri({
              ruimte: lade.ruimte,
              dienst: 'agenda',
              soort: 'afspraak',
              id: veiligTaakMrId(id),
            }),
          };
        }

        const res = await gebeurtenisAanmaken(
          { ownerUserId: lade.userId, email },
          {
            sleutel: invoer.sleutel,
            vorm: {
              agendaId: invoer.agendaId || 'primary',
              titel: invoer.titel,
              beschrijving: invoer.beschrijving || invoer.bronUri,
              begin: invoer.begin,
              einde: invoer.einde,
              heleDag: false,
            },
          },
        );
        if (!res.ok) {
          return {
            ok: false,
            fout: res.fout || 'AGENDA_PLANNEN_MISLUKT',
            status: res.uitslag === 'geen-recht' ? 403 : 422,
          };
        }
        const id = `google:${res.agendaId || 'primary'}:${res.gebeurtenisId || invoer.sleutel}`;
        return {
          ok: true,
          eventId: id,
          agendaId: res.agendaId || 'primary',
          eventUri: bouwMrUri({
            ruimte: lade.ruimte,
            dienst: 'agenda',
            soort: 'afspraak',
            id: veiligTaakMrId(id),
          }),
        };
      });
    },

    async leesNahaduvannyaTaken(lade) {
      return inLade(lade, async (q) => {
        const res = await q(
          `SELECT extern_id, titel, status, prioriteit, verval_op, inhoud_hash, metadata, bijgewerkt_op
           FROM app.taken_federatie_spiegel
           WHERE user_id = $1 AND ruimte = $2 AND bron = 'nahaduvannya'
           ORDER BY bijgewerkt_op DESC, extern_id ASC`,
          [lade.userId, lade.ruimte],
        );
        return (res.rows as Record<string, unknown>[]).map((r) => {
          const externId = String(r.extern_id);
          const meta =
            r.metadata && typeof r.metadata === 'object'
              ? (r.metadata as Record<string, unknown>)
              : {};
          const status = normaliseerTaakStatus('nahaduvannya', r.status);
          const prioriteit = normaliseerTaakPrioriteit(r.prioriteit);
          const uri = bouwMrUri({
            ruimte: lade.ruimte,
            dienst: 'bord',
            soort: 'nahaduvannya',
            id: veiligTaakMrId(externId),
          });
          return {
            sleutel: `nahaduvannya:${externId}`,
            uri,
            bron: 'nahaduvannya',
            externId,
            ruimte: lade.ruimte,
            titel: String(r.titel),
            beschrijving: typeof meta.beschrijving === 'string' ? meta.beschrijving : '',
            status,
            bronStatus: String(r.status),
            prioriteit,
            vervalOp: asIso(r.verval_op),
            bijgewerktOp: asIso(r.bijgewerkt_op),
            inhoudHash: String(r.inhoud_hash),
            alleenLezen: false,
            bronRoute: '/taken',
            meta,
          };
        });
      });
    },

    async upsertNahaduvannyaSpiegel(lade, items, bestandSha256) {
      await inLade(lade, async (q) => {
        for (const it of items) {
          const meta = {
            ...(it.metadata || {}),
            ...(bestandSha256 ? { bestandSha256 } : {}),
          };
          await q(
            `INSERT INTO app.taken_federatie_spiegel
               (user_id, ruimte, bron, extern_id, titel, status, prioriteit, verval_op, inhoud_hash, metadata, bijgewerkt_op)
             VALUES ($1, $2, 'nahaduvannya', $3, $4, $5, $6, $7, $8, $9::jsonb, now())
             ON CONFLICT (user_id, ruimte, bron, extern_id) DO UPDATE SET
               titel = EXCLUDED.titel,
               status = EXCLUDED.status,
               prioriteit = EXCLUDED.prioriteit,
               verval_op = EXCLUDED.verval_op,
               inhoud_hash = EXCLUDED.inhoud_hash,
               metadata = EXCLUDED.metadata,
               bijgewerkt_op = now()`,
            [
              lade.userId,
              lade.ruimte,
              kort(it.externId, 240),
              kort(it.titel, 500),
              kort(it.status, 64),
              kort(it.prioriteit, 32),
              it.vervalOp || null,
              kort(it.inhoudHash, 128),
              JSON.stringify(meta),
            ],
          );
        }
      });
    },

    async muteerNahaduvannyaTaak(lade, invoer) {
      const geheimen = detecteerGeheimen(
        [invoer.titel, invoer.beschrijving, invoer.huidigeTekst]
          .filter(Boolean)
          .join('\n'),
      );
      if (geheimen.length > 0) {
        throw new TakenFederatieFout('NAHADUVANNYA_GEHEIM_GEWEIGERD', 400, {
          soorten: geheimen,
        });
      }

      if (typeof invoer.huidigeTekst === 'string' && invoer.huidigeTekst.trim()) {
        const res = pasNahaduvannyaMutatieToe(invoer.huidigeTekst, {
          actie: invoer.actie === 'aanmaken' ? 'aanmaken' : invoer.actie === 'status' ? 'status' : 'bijwerken',
          externId: invoer.externId,
          titel: invoer.titel,
          beschrijving: invoer.beschrijving,
          status: invoer.status,
          prioriteit: invoer.prioriteit,
          verwachteSha256: invoer.verwachteSha256,
        });
        if (!res.ok) {
          throw new TakenFederatieFout(res.error, res.status, {
            ...(res.huidigSha256 ? { huidigSha256: res.huidigSha256 } : {}),
          });
        }
        const alle = [
          ...res.doc.actieve.map((it: Record<string, unknown>) => ({
            externId: String(it.externId),
            titel: String(it.titel),
            status: 'open' as TaakStatusNorm,
            prioriteit: normaliseerTaakPrioriteit(it.prioriteit),
            inhoudHash: String(it.inhoudHash || res.sha256),
            metadata: {
              beschrijving: it.beschrijving || '',
              toegevoegdOp: it.toegevoegdOp || null,
            },
          })),
          ...res.doc.afgeronde.map((it: Record<string, unknown>) => ({
            externId: String(it.externId),
            titel: String(it.titel),
            status: 'afgerond' as TaakStatusNorm,
            prioriteit: normaliseerTaakPrioriteit(it.prioriteit),
            inhoudHash: String(it.inhoudHash || res.sha256),
            metadata: {
              beschrijving: it.beschrijving || '',
              toegevoegdOp: it.toegevoegdOp || null,
              voltooidOp: it.voltooidOp || null,
            },
          })),
        ];
        await deps.upsertNahaduvannyaSpiegel(lade, alle, res.sha256);
        const target = res.item;
        const status = target.status === 'afgerond' ? 'afgerond' : 'open';
        const uri = bouwMrUri({
          ruimte: lade.ruimte,
          dienst: 'bord',
          soort: 'nahaduvannya',
          id: veiligTaakMrId(target.externId),
        });
        return {
          taak: {
            sleutel: `nahaduvannya:${target.externId}`,
            uri,
            bron: 'nahaduvannya',
            externId: target.externId,
            ruimte: lade.ruimte,
            titel: target.titel,
            beschrijving: target.beschrijving || '',
            status,
            bronStatus: status,
            prioriteit: normaliseerTaakPrioriteit(target.prioriteit),
            vervalOp: null,
            bijgewerktOp: new Date().toISOString(),
            inhoudHash: target.inhoudHash || res.sha256,
            alleenLezen: false,
            bronRoute: '/taken',
            meta: { bestandSha256: res.sha256 },
          },
          bijgewerktMarkdown: res.tekst,
          nieuwSha256: res.sha256,
        };
      }

      // Spiegel-only mutatie (zonder volledig markdownbestand in request) met optimistische concurrency op hash
      const externId =
        kort(invoer.externId, 240) ||
        `nhd_${sha256Tekst(kort(invoer.titel, 300)).slice(0, 12)}`;
      if (invoer.verwachteHash) {
        const bestaande = await deps.leesNahaduvannyaTaken(lade);
        const match = bestaande.find((x) => x.externId === externId);
        if (match && match.inhoudHash !== invoer.verwachteHash) {
          throw new TakenFederatieFout('NAHADUVANNYA_CONFLICT', 409, {
            huidigHash: match.inhoudHash,
          });
        }
      }
      const titel = kort(invoer.titel, 300) || externId;
      const status: TaakStatusNorm = invoer.status ?? 'open';
      const prioriteit: TaakPrioriteitNorm = invoer.prioriteit ?? 'normaal';
      const beschrijving = kort(invoer.beschrijving, 2000);
      const inhoudHash = berekenTaakConflictHash({
        bron: 'nahaduvannya',
        externId,
        titel,
        status,
        prioriteit,
        beschrijving,
      });
      await deps.upsertNahaduvannyaSpiegel(
        lade,
        [
          {
            externId,
            titel,
            status,
            prioriteit,
            vervalOp: invoer.vervalOp ?? null,
            inhoudHash,
            metadata: { beschrijving },
          },
        ],
        null,
      );
      const uri = bouwMrUri({
        ruimte: lade.ruimte,
        dienst: 'bord',
        soort: 'nahaduvannya',
        id: veiligTaakMrId(externId),
      });
      return {
        taak: {
          sleutel: `nahaduvannya:${externId}`,
          uri,
          bron: 'nahaduvannya',
          externId,
          ruimte: lade.ruimte,
          titel,
          beschrijving,
          status,
          bronStatus: status,
          prioriteit,
          vervalOp: invoer.vervalOp ?? null,
          bijgewerktOp: new Date().toISOString(),
          inhoudHash,
          alleenLezen: false,
          bronRoute: '/taken',
        },
      };
    },
  };
}

let deps: TakenFederatieDeps = standaardDeps();

export function zetTakenFederatieDepsVoorTest(
  partial: Partial<TakenFederatieDeps> | null,
): void {
  deps = partial ? { ...standaardDeps(), ...partial } : standaardDeps();
}

function statusVoorBesluit(
  bron: TaakBronSoort,
  besluit: LadeBesluit,
): TaakBronOverzichtStatus | null {
  if (besluit.ok) return null;
  const status: TaakBronOverzichtStatus['status'] =
    besluit.code === 'BEVROREN'
      ? 'bevroren'
      : besluit.code === 'DIENST_UIT'
        ? 'uit'
        : 'fout';
  return {
    bron,
    status,
    aantal: 0,
    alleenLezen: true,
    foutCode: besluit.code,
    uitleg: besluit.uitleg?.uk || besluit.code,
  };
}

function schatUrgentie(vervalOp: string | null | undefined): boolean {
  if (!vervalOp) return false;
  const ms = Date.parse(vervalOp);
  if (!Number.isFinite(ms)) return false;
  const delta = ms - Date.now();
  return delta >= -3_600_000 && delta <= 48 * 3_600_000;
}

async function stuurTaakMelding(
  lade: Lade,
  soort: 'taak.toegewezen' | 'taak.vervalt' | 'taak.voltooid',
  taak: Pick<GefedereerdeTaak, 'bron' | 'externId' | 'titel' | 'uri' | 'bronRoute'>,
): Promise<void> {
  try {
    await deps.slaGebeurtenisOp(lade, {
      soort,
      bron: 'taken-federatie',
      kanaal: 'app',
      subdomein: 'hub',
      titel: taak.titel,
      bericht: `${taak.bron}: ${taak.titel}`,
      link: taak.bronRoute || '/taken',
      externeSleutel: `taken-fed:${soort}:${taak.bron}:${taak.externId}`,
      meta: { bron: taak.bron, uri: taak.uri },
    });
  } catch {
    // Melding mag primaire mutatie nooit breken.
  }
}

export function takenFederatieRoutes(
  requireSession: RequireSessionFn,
): Record<string, RouterMiddleware[]> {
  async function controleerSessie(ctx: {
    event: Record<string, unknown>;
    body: unknown;
  }) {
    const auth = await requireSession(ctx.event, ctx.body);
    if ('errorCode' in auth || auth.user.status !== 'approved') {
      return { fout: error('OWNER_APPROVED_SESSION_REQUIRED', 403) };
    }
    if (!(await isTakenFederatieAan(auth.user.id))) {
      return { fout: error('TAKEN_FEDERATIE_UIT', 403) };
    }
    const rl = await deps.rateLimit(`taken-federatie:${auth.user.id}`, 120, 60);
    if (!rl.ok) {
      return { fout: error('RATE_LIMITED', 429) };
    }
    const body =
      ctx.body && typeof ctx.body === 'object'
        ? (ctx.body as Record<string, unknown>)
        : {};
    return { auth, body };
  }

  return {
    'POST /api/owner/taken/federatie/overzicht': [
      (async (raw) => {
        const ctx = raw as unknown as {
          event: Record<string, unknown>;
          body: unknown;
        };
        const p = await controleerSessie(ctx);
        if ('fout' in p) return p.fout;

        const { auth, body } = p;
        const tabContext =
          typeof body.tabContext === 'string' ? body.tabContext : null;
        const gevraagdeBronnen = Array.isArray(body.bronnen)
          ? body.bronnen.filter(isTaakBronSoort)
          : [...ALLE_TAAK_BRONNEN];
        const statusFilter = Array.isArray(body.statussen)
          ? new Set(body.statussen.map(String))
          : null;
        const zoek = kort(body.zoek, 120).toLowerCase();
        const inclusiefAfgerond = body.inclusiefAfgerond !== false;

        const resultaten = await Promise.all(
          gevraagdeBronnen.map(
            async (
              bron,
            ): Promise<{
              status: TaakBronOverzichtStatus;
              items: GefedereerdeTaak[];
            }> => {
              const dienst = TAAK_BRON_MOGELIJKHEDEN[bron].standaardDienst;
              const besluit = await deps.gegevensLade({
                userId: auth.user.id,
                rol: auth.user.role ?? null,
                tabContext,
                dienst,
              });
              const geblokkeerd = statusVoorBesluit(bron, besluit);
              if (geblokkeerd || !besluit.ok) {
                return {
                  status: geblokkeerd!,
                  items: [],
                };
              }
              const lade = besluit.lade;

              try {
                switch (bron) {
                  case 'bord': {
                    const items = await deps.leesBordTaken(lade);
                    return {
                      status: {
                        bron,
                        status: 'ok',
                        aantal: items.length,
                        alleenLezen: false,
                      },
                      items,
                    };
                  }
                  case 'geheugen': {
                    const items = await deps.leesGeheugenTaken(lade);
                    return {
                      status: {
                        bron,
                        status: 'ok',
                        aantal: items.length,
                        alleenLezen: false,
                      },
                      items,
                    };
                  }
                  case 'notities': {
                    const items = await deps.leesNotitieTaken(lade);
                    return {
                      status: {
                        bron,
                        status: 'ok',
                        aantal: items.length,
                        alleenLezen: false,
                      },
                      items,
                    };
                  }
                  case 'crm': {
                    const kluis = await deps.leesCrmStand(lade);
                    if (kluis !== 'open') {
                      return {
                        status: {
                          bron,
                          status:
                            kluis === 'uit' ? 'uit' : 'sleutelkluis_gesloten',
                          aantal: 0,
                          alleenLezen: true,
                          foutCode:
                            kluis === 'uit'
                              ? 'DIENST_UIT'
                              : 'SLEUTELKLUIS_GESLOTEN',
                          uitleg:
                            'Відкрийте сейф ключів для перегляду CRM-завдань. / Ontgrendel de Sleutelkluis om CRM-taken te bekijken.',
                        },
                        items: [],
                      };
                    }
                    const items = await deps.leesCrmTaken(lade);
                    return {
                      status: {
                        bron,
                        status: 'ok',
                        aantal: items.length,
                        alleenLezen: false,
                      },
                      items,
                    };
                  }
                  case 'afstemming': {
                    const items = await deps.leesAfstemmingTaken(lade);
                    return {
                      status: {
                        bron,
                        status: 'ok',
                        aantal: items.length,
                        alleenLezen: false,
                      },
                      items,
                    };
                  }
                  case 'github': {
                    const gh = await deps.leesGithubTaken(lade);
                    if (gh.statusOverride) {
                      return {
                        status: {
                          bron,
                          status: gh.statusOverride,
                          aantal: 0,
                          alleenLezen: true,
                          foutCode: gh.foutCode ?? null,
                        },
                        items: [],
                      };
                    }
                    return {
                      status: {
                        bron,
                        status: 'ok',
                        aantal: gh.items.length,
                        alleenLezen: Boolean(gh.alleenLezen),
                      },
                      items: gh.items,
                    };
                  }
                  case 'agenda': {
                    const items = await deps.leesAgendaTaken(
                      lade,
                      String(auth.user.email || ''),
                    );
                    return {
                      status: {
                        bron,
                        status: 'ok',
                        aantal: items.length,
                        alleenLezen: items.every((x) => x.alleenLezen),
                      },
                      items,
                    };
                  }
                  case 'nahaduvannya': {
                    const items = await deps.leesNahaduvannyaTaken(lade);
                    return {
                      status: {
                        bron,
                        status: 'ok',
                        aantal: items.length,
                        alleenLezen: false,
                      },
                      items,
                    };
                  }
                }
              } catch (err) {
                const msg = err instanceof Error ? err.message : 'BRON_FOUT';
                const isKluis = msg.includes('SLEUTELKLUIS');
                return {
                  status: {
                    bron,
                    status: isKluis ? 'sleutelkluis_gesloten' : 'fout',
                    aantal: 0,
                    alleenLezen: true,
                    foutCode: isKluis ? 'SLEUTELKLUIS_GESLOTEN' : msg.slice(0, 80),
                  },
                  items: [],
                };
              }
            },
          ),
        );

        const alleItems = resultaten.flatMap((r) => r.items);
        const gefilterd = alleItems.filter((it) => {
          if (!inclusiefAfgerond && it.status === 'afgerond') return false;
          if (statusFilter && !statusFilter.has(it.status)) return false;
          if (zoek) {
            const blob = `${it.titel} ${it.beschrijving || ''} ${it.project || ''} ${(it.tags || []).join(' ')}`.toLowerCase();
            if (!blob.includes(zoek)) return false;
          }
          return true;
        });

        return json({
          ok: true,
          versie: 1,
          items: gefilterd,
          bronnenStatus: resultaten.map((r) => r.status),
          totaal: gefilterd.length,
          afgerondAantal: alleItems.filter((x) => x.status === 'afgerond').length,
          bijgewerktOp: new Date().toISOString(),
        });
      }) as RouterMiddleware,
    ],

    'POST /api/owner/taken/federatie/muteren': [
      (async (raw) => {
        const ctx = raw as unknown as {
          event: Record<string, unknown>;
          body: unknown;
        };
        const p = await controleerSessie(ctx);
        if ('fout' in p) return p.fout;

        const { auth, body } = p;
        const rbacBlok =
          rejectForeignOwnerUserId(auth.user as never, body) ||
          denyMutation(auth.user as never, 'workspace.write');
        if (rbacBlok) return rbacBlok;

        const bronRaw = body.bron;
        if (!isTaakBronSoort(bronRaw)) {
          return error('TAKEN_ONBEKENDE_BRON', 400);
        }
        const actieRaw = kort(body.actie, 40) as TaakMutatieActie;
        if (
          actieRaw !== 'status' &&
          actieRaw !== 'aanmaken' &&
          actieRaw !== 'bijwerken' &&
          actieRaw !== 'plannen_agenda'
        ) {
          return error('TAKEN_ONGELDIGE_ACTIE', 400);
        }

        const tabContext =
          typeof body.tabContext === 'string' ? body.tabContext : null;
        const dienst =
          actieRaw === 'plannen_agenda'
            ? 'agenda'
            : TAAK_BRON_MOGELIJKHEDEN[bronRaw].standaardDienst;
        const besluit = await deps.gegevensLade({
          userId: auth.user.id,
          rol: auth.user.role ?? null,
          tabContext,
          dienst,
        });
        if (!besluit.ok) {
          return json(
            {
              ok: false,
              error: besluit.code,
              uitleg: besluit.uitleg,
            },
            403,
          );
        }
        const lade = besluit.lade;
        const actor = String(auth.user.email || auth.user.name || auth.user.id);

        if (actieRaw === 'plannen_agenda') {
          const titel = kort(body.titel, 300);
          if (!titel) return error('TITEL_VERPLICHT', 400);
          const begin =
            asIso(body.begin || body.vervalOp) ||
            new Date(Date.now() + 3_600_000).toISOString();
          const einde =
            asIso(body.einde) ||
            new Date(Date.parse(begin) + 3_600_000).toISOString();
          const externId = kort(body.externId, 240) || randomUUID();
          const bronUri =
            kort(body.uri, 300) ||
            bouwMrUri({
              ruimte: lade.ruimte,
              dienst: TAAK_BRON_MOGELIJKHEDEN[bronRaw].standaardDienst,
              soort:
                bronRaw === 'nahaduvannya'
                  ? 'nahaduvannya'
                  : bronRaw === 'notities'
                    ? 'notitie'
                    : bronRaw === 'agenda'
                      ? 'afspraak'
                      : bronRaw === 'github'
                        ? 'issue'
                        : bronRaw === 'crm'
                          ? 'taak'
                          : bronRaw === 'afstemming'
                            ? 'kaart'
                            : 'taak',
              id: veiligTaakMrId(
                bronRaw === 'notities' && externId.includes('::')
                  ? externId.split('::')[0]
                  : externId,
              ),
            });
          const sleutel =
            kort(body.idempotentieSleutel, 100) ||
            `fed-plan-${sha256Tekst(`${lade.userId}:${bronUri}:${begin}`).slice(0, 20)}`;

          const uit = await deps.planTaakInAgenda(
            lade,
            String(auth.user.email || ''),
            {
              bronUri,
              titel,
              begin,
              einde,
              beschrijving: kort(body.beschrijving, 1500),
              agendaId: typeof body.agendaId === 'string' ? body.agendaId : undefined,
              caldavAccountId:
                typeof body.caldavAccountId === 'string'
                  ? body.caldavAccountId
                  : undefined,
              caldavAgendaUrl:
                typeof body.caldavAgendaUrl === 'string'
                  ? body.caldavAgendaUrl
                  : undefined,
              sleutel,
            },
          );
          if (!uit.ok) {
            return json(
              { ok: false, error: uit.fout || 'AGENDA_PLANNEN_MISLUKT' },
              uit.status ?? 422,
            );
          }
          if (uit.eventUri) {
            await deps
              .registreerKoppeling(lade, {
                bronUri,
                doelUri: uit.eventUri,
                relatie: 'ingepland_op',
                titel,
              })
              .catch(() => undefined);
          }
          await stuurTaakMelding(lade, 'taak.vervalt', {
            bron: bronRaw,
            externId,
            titel,
            uri: bronUri,
            bronRoute: '/taken',
          });
          await deps
            .journaalSchrijf({
              actie: 'owner.taken.federatie.mutatie',
              actor: auth.user.id,
              service: auth.service,
              resultaat: 'ok',
              doel: { soort: 'taak', id: bronUri, naam: titel },
              details: { bron: bronRaw, actie: 'plannen_agenda', eventId: uit.eventId },
            })
            .catch(() => undefined);

          return json({
            ok: true,
            actie: 'plannen_agenda',
            bron: bronRaw,
            eventId: uit.eventId,
            eventUri: uit.eventUri,
            agendaId: uit.agendaId,
          });
        }

        const invoer: MutatieUitvoerInvoer = {
          bron: bronRaw,
          actie: actieRaw,
          externId: typeof body.externId === 'string' ? body.externId : undefined,
          titel: typeof body.titel === 'string' ? body.titel : undefined,
          beschrijving:
            typeof body.beschrijving === 'string' ? body.beschrijving : undefined,
          status:
            typeof body.status === 'string'
              ? normaliseerTaakStatus(bronRaw, body.status)
              : undefined,
          prioriteit:
            typeof body.prioriteit === 'string'
              ? normaliseerTaakPrioriteit(body.prioriteit)
              : undefined,
          vervalOp: typeof body.vervalOp === 'string' ? body.vervalOp : null,
          verwachteHash:
            typeof body.verwachteHash === 'string' ? body.verwachteHash : null,
          verwachteSha256:
            typeof body.verwachteSha256 === 'string' ? body.verwachteSha256 : null,
          huidigeTekst:
            typeof body.huidigeTekst === 'string' ? body.huidigeTekst : null,
          reactieTekst:
            typeof body.reactieTekst === 'string' ? body.reactieTekst : null,
          meta:
            body.meta && typeof body.meta === 'object'
              ? (body.meta as Record<string, unknown>)
              : undefined,
        };

        try {
          let taak: GefedereerdeTaak;
          let extra: Record<string, unknown> = {};

          switch (bronRaw) {
            case 'bord':
              taak = await deps.muteerBordTaak(lade, actor, invoer);
              break;
            case 'geheugen':
              taak = await deps.muteerGeheugenTaak(lade, actor, invoer);
              break;
            case 'notities':
              taak = await deps.muteerNotitieTaak(lade, actor, invoer);
              break;
            case 'crm':
              taak = await deps.muteerCrmTaak(lade, invoer);
              break;
            case 'afstemming':
              taak = await deps.muteerAfstemmingTaak(lade, actor, invoer);
              break;
            case 'github':
              taak = await deps.muteerGithubTaak(lade, invoer);
              break;
            case 'agenda':
              taak = await deps.muteerAgendaTaak(
                lade,
                String(auth.user.email || ''),
                invoer,
              );
              break;
            case 'nahaduvannya': {
              const out = await deps.muteerNahaduvannyaTaak(lade, invoer);
              taak = out.taak;
              if (out.bijgewerktMarkdown) {
                extra = {
                  bijgewerktMarkdown: out.bijgewerktMarkdown,
                  nieuwSha256: out.nieuwSha256,
                };
              }
              break;
            }
          }

          if (taak.status === 'afgerond') {
            await stuurTaakMelding(lade, 'taak.voltooid', taak);
          } else if (actieRaw === 'aanmaken') {
            await stuurTaakMelding(lade, 'taak.toegewezen', taak);
          } else if (schatUrgentie(taak.vervalOp)) {
            await stuurTaakMelding(lade, 'taak.vervalt', taak);
          }

          if (bronRaw === 'nahaduvannya') {
            await deps
              .journaalSchrijf({
                actie: 'owner.taken.nahaduvannya.sync',
                actor: auth.user.id,
                service: auth.service,
                resultaat: 'ok',
                doel: { soort: 'taak', id: taak.uri, naam: taak.titel },
                details: { externId: taak.externId, status: taak.status },
              })
              .catch(() => undefined);
          } else {
            await deps
              .journaalSchrijf({
                actie: 'owner.taken.federatie.mutatie',
                actor: auth.user.id,
                service: auth.service,
                resultaat: 'ok',
                doel: { soort: 'taak', id: taak.uri, naam: taak.titel },
                details: { bron: bronRaw, actie: actieRaw, status: taak.status },
              })
              .catch(() => undefined);
          }

          return json({ ok: true, taak, ...extra });
        } catch (err) {
          if (err instanceof TakenFederatieFout) {
            return json(
              { ok: false, error: err.code, ...(err.details || {}) },
              err.status,
            );
          }
          const msg = err instanceof Error ? err.message : 'TAKEN_MUTATIE_MISLUKT';
          const status = msg.includes('SLEUTELKLUIS')
            ? 423
            : msg.includes('ALLEEN_LEZEN')
              ? 422
              : msg.includes('CONFLICT')
                ? 409
                : 500;
          return json({ ok: false, error: msg.slice(0, 120) }, status);
        }
      }) as RouterMiddleware,
    ],

    'POST /api/owner/taken/nahaduvannya/sync': [
      (async (raw) => {
        const ctx = raw as unknown as {
          event: Record<string, unknown>;
          body: unknown;
        };
        const p = await controleerSessie(ctx);
        if ('fout' in p) return p.fout;

        const { auth, body } = p;
        const rbacBlok =
          rejectForeignOwnerUserId(auth.user as never, body) ||
          denyMutation(auth.user as never, 'workspace.write');
        if (rbacBlok) return rbacBlok;

        const markdownTekst =
          typeof body.markdown === 'string' ? body.markdown : '';
        if (!markdownTekst.trim()) {
          return error('NAHADUVANNYA_TEKST_VEREIST', 400);
        }
        const geheimen = detecteerGeheimen(markdownTekst);
        if (geheimen.length > 0) {
          return json(
            { ok: false, error: 'NAHADUVANNYA_GEHEIM_GEWEIGERD', soorten: geheimen },
            400,
          );
        }

        const verwachteSha256 =
          typeof body.verwachteSha256 === 'string'
            ? body.verwachteSha256.trim()
            : '';
        const huidigSha256 = sha256Tekst(markdownTekst);
        if (verwachteSha256 && verwachteSha256 !== huidigSha256) {
          return json(
            {
              ok: false,
              error: 'NAHADUVANNYA_CONFLICT',
              huidigSha256,
            },
            409,
          );
        }

        const tabContext =
          typeof body.tabContext === 'string' ? body.tabContext : null;
        const besluit = await deps.gegevensLade({
          userId: auth.user.id,
          rol: auth.user.role ?? null,
          tabContext,
          dienst: 'bord',
        });
        if (!besluit.ok) {
          return json({ ok: false, error: besluit.code, uitleg: besluit.uitleg }, 403);
        }

        try {
          const doc = parseNahaduvannyaMd(markdownTekst);
          const alle = [
            ...doc.actieve.map((it: Record<string, unknown>) => ({
              externId: String(it.externId),
              titel: String(it.titel),
              status: 'open' as TaakStatusNorm,
              prioriteit: normaliseerTaakPrioriteit(it.prioriteit),
              inhoudHash: String(it.inhoudHash || doc.sha256),
              metadata: {
                beschrijving: it.beschrijving || '',
                toegevoegdOp: it.toegevoegdOp || null,
              },
            })),
            ...doc.afgeronde.map((it: Record<string, unknown>) => ({
              externId: String(it.externId),
              titel: String(it.titel),
              status: 'afgerond' as TaakStatusNorm,
              prioriteit: normaliseerTaakPrioriteit(it.prioriteit),
              inhoudHash: String(it.inhoudHash || doc.sha256),
              metadata: {
                beschrijving: it.beschrijving || '',
                toegevoegdOp: it.toegevoegdOp || null,
                voltooidOp: it.voltooidOp || null,
              },
            })),
          ];

          await deps.upsertNahaduvannyaSpiegel(besluit.lade, alle, doc.sha256);
          await deps
            .journaalSchrijf({
              actie: 'owner.taken.nahaduvannya.sync',
              actor: auth.user.id,
              service: auth.service,
              resultaat: 'ok',
              details: {
                actief: doc.actieve.length,
                afgerond: doc.afgeronde.length,
                sha256: doc.sha256,
              },
            })
            .catch(() => undefined);

          return json({
            ok: true,
            sha256: doc.sha256,
            actiefAantal: doc.actieve.length,
            afgerondAantal: doc.afgeronde.length,
          });
        } catch (err) {
          const code =
            err && typeof err === 'object' && 'code' in err
              ? String((err as { code: unknown }).code)
              : 'NAHADUVANNYA_ONGELDIG_FORMAAT';
          return json({ ok: false, error: code }, 422);
        }
      }) as RouterMiddleware,
    ],
  };
}
