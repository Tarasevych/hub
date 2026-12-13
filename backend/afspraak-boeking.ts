// AFSPRAAK-001 — бекенд запису на зустріч: профілі доступності, публічна сторінка /afspraak/:slug,
// API слотів і бронювання, двосторонній звʼязок із Календарем, CRM (KLANT-001),
// міжслужбовим графом (app.ecosysteem_koppelingen), Центром сповіщень і Telegram (opt-in).
//
// Модуль прапорців сюди не імпортується напряму: стан прапорця `afspraak-boeking-v1` передається через deps.
import { createHash, randomUUID } from 'node:crypto';
import { error, json } from '../server/platform';
import { rateLimit } from '../server/platform/beveiliging';
import { getPool } from '../server/platform/pg';
import type { RouterMiddleware } from '../server/platform/router';
import {
  AFSPRAAK_BOEKING_VLAG,
  AFSPRAAK_DATUM_RE,
  AFSPRAAK_STATUS_LABEL,
  berekenBeschikbareSloten,
  isGeldigeAfspraakSlug,
  normaliseerBoekingInvoer,
  normaliseerProfielInvoer,
  normaliseerWerkdagen,
  standaardWerkdagen,
  type AfspraakBoeking,
  type AfspraakBoekingStatus,
  type AfspraakKalenderBron,
  type AfspraakProfiel,
  type AfspraakSlot,
  type GenormaliseerdProfielInvoer,
} from '../shared/afspraak-boeking-model';
import { normaliseerDeelnemers } from '../shared/agenda-model';
import type { Lade } from '../shared/ruimte-scheiding';
import { escHtml } from '../shared/sitebouwer-compiler';
import { veiligeMrUriId } from '../shared/ecosysteem-uri';
import { caldavBewaarGebeurtenis, caldavWisGebeurtenis, isAgendaKoppelingenVlagAan } from './agenda-caldav-schrijven';
import { caldavLijst } from './agenda-caldav';
import { gebeurtenisAanmaken, gebeurtenisVerwijderen } from './agenda-google';
import { spiegelLeg, spiegelWis, type SpiegelRij } from './agenda-spiegel';
import { alsGebruiker } from './ai-toestemmingen';
import { journaalSchrijf } from './beheer-journaal';
import { SERVICE_HOSTS } from './deployment-identiteit';
import { registreerEcosysteemKoppeling } from './ecosysteem-koppelingen';
import { googleSuiteAgendaScopeStatusVoorEmail } from './google-suite-inrichting';
import { vindOfMaakKlantVoorAfspraak, voegAfspraakNotitieToeAanKlant } from './klantrelatiebeheer-opslag';
import { meld, meldingVoorkeurenVan } from './melder';
import { leesProfiel as leesMeldingProfiel, slaGebeurtenisOp } from './meldingen-ecosysteem';
import { denyMutation, rejectForeignOwnerUserId } from './rbac';
import { metLade } from './ruimte-cloud-agenda';
import { gegevensRuimteVeilig } from './ruimte-scheiding';
import { botAanroep } from './telegram-aanmelden/bot-api';
import { koppelingenVanGebruiker } from './telegram-aanmelden/opslag';
import { botSleutel } from './telegram-aanmelden/sleutels';

export const AFSPRAAK_VITRINE_CSP =
  "default-src 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; font-src 'self' data:; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";

const sys = () => getPool('systeem');
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const kort = (v: unknown, max = 500) => String(v ?? '').replace(/\u0000/g, '').trim().slice(0, max);

export class AfspraakFout extends Error {
  constructor(public code: string, public status = 400) {
    super(code);
  }
}

export interface AfspraakBoekingOpslag {
  lijstProfielen(lade: Lade): Promise<AfspraakProfiel[]>;
  haalProfiel(lade: Lade, id: string): Promise<AfspraakProfiel | null>;
  haalPubliekProfielOpSlug(slug: string): Promise<AfspraakProfiel | null>;
  bewaarProfiel(lade: Lade, invoer: GenormaliseerdProfielInvoer): Promise<AfspraakProfiel>;
  verwijderProfiel(lade: Lade, id: string): Promise<boolean>;
  lijstBoekingen(lade: Lade, filter?: { profielId?: string; status?: string; agendaUid?: string }): Promise<AfspraakBoeking[]>;
  haalBoeking(lade: Lade, id: string): Promise<AfspraakBoeking | null>;
  haalBoekingOpAgendaUid(lade: Lade, agendaUid: string): Promise<AfspraakBoeking | null>;
  lijstBezetteTijdenVoorProfiel(profielId: string, vanIso: string, totIso: string): Promise<Array<{ start: string; eind: string }>>;
  maakBoeking(
    profiel: AfspraakProfiel,
    data: {
      id?: string;
      startTijd: string;
      eindTijd: string;
      gastNaam: string;
      gastEmail: string;
      notitie: string;
      klantId: string | null;
      agendaUid: string | null;
      kalenderBron: AfspraakKalenderBron | null;
      status: AfspraakBoekingStatus;
    },
  ): Promise<AfspraakBoeking>;
  werkBoekingBij(
    lade: Lade,
    id: string,
    patch: Partial<Pick<AfspraakBoeking, 'status' | 'klantId' | 'agendaUid' | 'kalenderBron'>>,
  ): Promise<AfspraakBoeking | null>;
}

export interface AfspraakIntegraties {
  syncNaarKalender?: (
    lade: Lade,
    profiel: AfspraakProfiel,
    boeking: { id: string; startTijd: string; eindTijd: string; gastNaam: string; gastEmail: string; notitie: string },
  ) => Promise<{ agendaUid: string; kalenderBron: AfspraakKalenderBron; agendaId: string }>;
  verwijderUitKalender?: (lade: Lade, boeking: AfspraakBoeking) => Promise<void>;
  syncNaarCrm?: (
    lade: Lade,
    boeking: { id: string; startTijd: string; gastNaam: string; gastEmail: string; notitie: string; titel: string; agendaUid: string | null; kalenderBron: AfspraakKalenderBron | null },
  ) => Promise<{ klantId: string; klantHref: string }>;
  voegCrmNotitieToe?: (lade: Lade, invoer: { klantId: string; boekingId: string; tekst: string; agendaUid?: string | null; kalenderBron?: AfspraakKalenderBron | null }) => Promise<void>;
  registreerKoppeling?: (
    lade: Lade,
    params: { boekingId: string; klantId: string; klantHref: string; agendaHref: string; profielId: string; agendaUid: string | null; titel: string },
  ) => Promise<void>;
  slaMeldingOp?: typeof slaGebeurtenisOp;
  meldBel?: typeof meld;
  stuurTelegramOptIn?: (lade: Lade, titel: string, bericht: string, agendaHref: string) => Promise<number>;
  journaal?: typeof journaalSchrijf;
}

function klantHrefVoor(klantId: string | null): string | null {
  return klantId ? `/klanten?klant=${encodeURIComponent(klantId)}` : null;
}

function agendaHrefVoor(boekingId: string, agendaUid: string | null, kalenderBron: AfspraakKalenderBron | null): string {
  if (kalenderBron === 'google' && agendaUid) {
    const eventId = `google:primary:${agendaUid}`;
    return `/agenda?open_event_id=${encodeURIComponent(eventId)}&afspraak=${encodeURIComponent(boekingId)}`;
  }
  return `/agenda?afspraak=${encodeURIComponent(boekingId)}`;
}

function mapProfielRij(r: Record<string, unknown>): AfspraakProfiel {
  return {
    id: String(r.id),
    userId: String(r.user_id),
    ruimte: r.ruimte === 'technisch' ? 'technisch' : 'prive',
    slug: String(r.slug),
    titel: String(r.titel),
    omschrijving: String(r.omschrijving ?? ''),
    duurMinuten: Number(r.duur_minuten || 30),
    bufferMinuten: Number(r.buffer_minuten ?? 10),
    tijdzone: String(r.tijdzone || 'Europe/Kyiv'),
    werkdagen: normaliseerWerkdagen(r.werkdagen_json),
    kalenderDoel: (['auto', 'google', 'caldav', 'spiegel'].includes(String(r.kalender_doel)) ? String(r.kalender_doel) : 'auto') as AfspraakProfiel['kalenderDoel'],
    kalenderId: String(r.kalender_id || 'primary'),
    actief: r.actief !== false,
    aangemaaktOp: new Date(String(r.aangemaakt_op || Date.now())).toISOString(),
    bijgewerktOp: new Date(String(r.bijgewerkt_op || Date.now())).toISOString(),
  };
}

function mapBoekingRij(r: Record<string, unknown>): AfspraakBoeking {
  const id = String(r.id);
  const klantId = r.klant_id ? String(r.klant_id) : null;
  const agendaUid = r.agenda_uid ? String(r.agenda_uid) : null;
  const bronRaw = r.kalender_bron ? String(r.kalender_bron) : null;
  const kalenderBron = bronRaw === 'google' || bronRaw === 'caldav' || bronRaw === 'spiegel' ? bronRaw : null;
  return {
    id,
    userId: String(r.user_id),
    ruimte: r.ruimte === 'technisch' ? 'technisch' : 'prive',
    profielId: String(r.profiel_id),
    ...(r.profiel_slug ? { profielSlug: String(r.profiel_slug) } : {}),
    ...(r.profiel_titel ? { profielTitel: String(r.profiel_titel) } : {}),
    klantId,
    klantHref: klantHrefVoor(klantId),
    agendaUid,
    agendaHref: agendaHrefVoor(id, agendaUid, kalenderBron),
    kalenderBron,
    status: (['gepland', 'bevestigd', 'geannuleerd', 'afgerond'].includes(String(r.status)) ? String(r.status) : 'gepland') as AfspraakBoekingStatus,
    startTijd: new Date(String(r.start_tijd)).toISOString(),
    eindTijd: new Date(String(r.eind_tijd)).toISOString(),
    gastNaam: String(r.gast_naam),
    gastEmail: String(r.gast_email),
    notitie: String(r.notitie ?? ''),
    aangemaaktOp: new Date(String(r.aangemaakt_op || Date.now())).toISOString(),
    bijgewerktOp: new Date(String(r.bijgewerkt_op || r.aangemaakt_op || Date.now())).toISOString(),
  };
}

type Q = (sql: string, params?: unknown[]) => Promise<{ rows: any[]; rowCount: number | null }>; // eslint-disable-line @typescript-eslint/no-explicit-any

const metGebruikersLade = <T>(lade: Lade, werk: (q: Q) => Promise<T>): Promise<T> =>
  alsGebruiker(lade.userId, async (q) => {
    await q("SELECT set_config('app.ruimte', $1, true)", [lade.ruimte]);
    return werk(q);
  });

export const pgAfspraakBoekingOpslag: AfspraakBoekingOpslag = {
  async lijstProfielen(lade) {
    return metGebruikersLade(lade, async (q) => {
      const { rows } = await q(
        `SELECT * FROM app.afspraak_profielen
         WHERE user_id = $1::uuid AND ruimte = $2
         ORDER BY aangemaakt_op DESC`,
        [lade.userId, lade.ruimte],
      );
      return rows.map((r) => mapProfielRij(r as Record<string, unknown>));
    });
  },

  async haalProfiel(lade, id) {
    if (!UUID_RE.test(id)) return null;
    return metGebruikersLade(lade, async (q) => {
      const { rows } = await q(
        `SELECT * FROM app.afspraak_profielen
         WHERE id = $1::uuid AND user_id = $2::uuid AND ruimte = $3
         LIMIT 1`,
        [id, lade.userId, lade.ruimte],
      );
      return rows[0] ? mapProfielRij(rows[0] as Record<string, unknown>) : null;
    });
  },

  async haalPubliekProfielOpSlug(slug) {
    if (!isGeldigeAfspraakSlug(slug)) return null;
    const { rows } = await sys().query(
      `SELECT * FROM app.afspraak_profielen WHERE slug = $1 AND actief = true LIMIT 1`,
      [slug.trim().toLowerCase()],
    );
    return rows[0] ? mapProfielRij(rows[0] as Record<string, unknown>) : null;
  },

  async bewaarProfiel(lade, invoer) {
    return metGebruikersLade(lade, async (q) => {
      const werkdagenJson = JSON.stringify(invoer.werkdagen?.length ? invoer.werkdagen : standaardWerkdagen());
      if (invoer.id) {
        if (!UUID_RE.test(invoer.id)) throw new AfspraakFout('AFSPRAAK_PROFIEL_NIET_GEVONDEN', 404);
        try {
          const { rows } = await q(
            `UPDATE app.afspraak_profielen
             SET slug = $4, titel = $5, omschrijving = $6, duur_minuten = $7, buffer_minuten = $8,
                 tijdzone = $9, werkdagen_json = $10::jsonb, kalender_doel = $11, kalender_id = $12,
                 actief = $13, bijgewerkt_op = now()
             WHERE id = $1::uuid AND user_id = $2::uuid AND ruimte = $3
             RETURNING *`,
            [
              invoer.id, lade.userId, lade.ruimte, invoer.slug, invoer.titel, invoer.omschrijving,
              invoer.duurMinuten, invoer.bufferMinuten, invoer.tijdzone, werkdagenJson,
              invoer.kalenderDoel, invoer.kalenderId, invoer.actief,
            ],
          );
          if (!rows[0]) throw new AfspraakFout('AFSPRAAK_PROFIEL_NIET_GEVONDEN', 404);
          return mapProfielRij(rows[0] as Record<string, unknown>);
        } catch (err) {
          if ((err as { code?: string })?.code === '23505') throw new AfspraakFout('AFSPRAAK_SLUG_BESTAAT', 409);
          throw err;
        }
      }
      try {
        const { rows } = await q(
          `INSERT INTO app.afspraak_profielen
             (user_id, ruimte, slug, titel, omschrijving, duur_minuten, buffer_minuten, tijdzone, werkdagen_json, kalender_doel, kalender_id, actief)
           VALUES ($1::uuid, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10, $11, $12)
           RETURNING *`,
          [
            lade.userId, lade.ruimte, invoer.slug, invoer.titel, invoer.omschrijving,
            invoer.duurMinuten, invoer.bufferMinuten, invoer.tijdzone, werkdagenJson,
            invoer.kalenderDoel, invoer.kalenderId, invoer.actief,
          ],
        );
        return mapProfielRij(rows[0] as Record<string, unknown>);
      } catch (err) {
        if ((err as { code?: string })?.code === '23505') throw new AfspraakFout('AFSPRAAK_SLUG_BESTAAT', 409);
        throw err;
      }
    });
  },

  async verwijderProfiel(lade, id) {
    if (!UUID_RE.test(id)) return false;
    return metGebruikersLade(lade, async (q) => {
      const res = await q(
        `DELETE FROM app.afspraak_profielen WHERE id = $1::uuid AND user_id = $2::uuid AND ruimte = $3`,
        [id, lade.userId, lade.ruimte],
      );
      return Number(res.rowCount || 0) > 0;
    });
  },

  async lijstBoekingen(lade, filter = {}) {
    return metGebruikersLade(lade, async (q) => {
      const conds = ['b.user_id = $1::uuid', 'b.ruimte = $2'];
      const params: unknown[] = [lade.userId, lade.ruimte];
      if (filter.profielId && UUID_RE.test(filter.profielId)) {
        params.push(filter.profielId);
        conds.push(`b.profiel_id = $${params.length}::uuid`);
      }
      if (filter.status) {
        params.push(filter.status);
        conds.push(`b.status = $${params.length}`);
      }
      if (filter.agendaUid) {
        params.push(filter.agendaUid);
        conds.push(`b.agenda_uid = $${params.length}`);
      }
      const { rows } = await q(
        `SELECT b.*, p.slug AS profiel_slug, p.titel AS profiel_titel
         FROM app.afspraak_boekingen b
         LEFT JOIN app.afspraak_profielen p ON p.id = b.profiel_id
         WHERE ${conds.join(' AND ')}
         ORDER BY b.start_tijd DESC
         LIMIT 500`,
        params,
      );
      return rows.map((r) => mapBoekingRij(r as Record<string, unknown>));
    });
  },

  async haalBoeking(lade, id) {
    if (!UUID_RE.test(id)) return null;
    return metGebruikersLade(lade, async (q) => {
      const { rows } = await q(
        `SELECT b.*, p.slug AS profiel_slug, p.titel AS profiel_titel
         FROM app.afspraak_boekingen b
         LEFT JOIN app.afspraak_profielen p ON p.id = b.profiel_id
         WHERE b.id = $1::uuid AND b.user_id = $2::uuid AND b.ruimte = $3
         LIMIT 1`,
        [id, lade.userId, lade.ruimte],
      );
      return rows[0] ? mapBoekingRij(rows[0] as Record<string, unknown>) : null;
    });
  },

  async haalBoekingOpAgendaUid(lade, agendaUid) {
    const uid = kort(agendaUid, 500);
    if (!uid) return null;
    return metGebruikersLade(lade, async (q) => {
      const { rows } = await q(
        `SELECT b.*, p.slug AS profiel_slug, p.titel AS profiel_titel
         FROM app.afspraak_boekingen b
         LEFT JOIN app.afspraak_profielen p ON p.id = b.profiel_id
         WHERE b.user_id = $1::uuid AND b.ruimte = $2 AND b.agenda_uid = $3
         LIMIT 1`,
        [lade.userId, lade.ruimte, uid],
      );
      return rows[0] ? mapBoekingRij(rows[0] as Record<string, unknown>) : null;
    });
  },

  async lijstBezetteTijdenVoorProfiel(profielId, vanIso, totIso) {
    if (!UUID_RE.test(profielId)) return [];
    const { rows } = await sys().query(
      `SELECT start_tijd, eind_tijd FROM app.afspraak_boekingen
       WHERE profiel_id = $1::uuid
         AND status <> 'geannuleerd'
         AND eind_tijd > $2::timestamptz
         AND start_tijd < $3::timestamptz`,
      [profielId, vanIso, totIso],
    );
    return rows.map((r) => ({
      start: new Date(String((r as Record<string, unknown>).start_tijd)).toISOString(),
      eind: new Date(String((r as Record<string, unknown>).eind_tijd)).toISOString(),
    }));
  },

  async maakBoeking(profiel, data) {
    const id = data.id && UUID_RE.test(data.id) ? data.id : randomUUID();
    const { rows } = await sys().query(
      `INSERT INTO app.afspraak_boekingen
         (id, user_id, ruimte, profiel_id, klant_id, agenda_uid, kalender_bron, status, start_tijd, eind_tijd, gast_naam, gast_email, notitie)
       VALUES ($1::uuid, $2::uuid, $3, $4::uuid, $5::uuid, $6, $7, $8, $9::timestamptz, $10::timestamptz, $11, $12, $13)
       RETURNING *`,
      [
        id,
        profiel.userId,
        profiel.ruimte,
        profiel.id,
        data.klantId,
        data.agendaUid,
        data.kalenderBron,
        data.status,
        data.startTijd,
        data.eindTijd,
        data.gastNaam,
        data.gastEmail,
        data.notitie,
      ],
    );
    return mapBoekingRij({ ...(rows[0] as Record<string, unknown>), profiel_slug: profiel.slug, profiel_titel: profiel.titel });
  },

  async werkBoekingBij(lade, id, patch) {
    if (!UUID_RE.test(id)) return null;
    return metGebruikersLade(lade, async (q) => {
      const velden: string[] = ['bijgewerkt_op = now()'];
      const params: unknown[] = [id, lade.userId, lade.ruimte];
      if (patch.status !== undefined) {
        params.push(patch.status);
        velden.push(`status = $${params.length}`);
      }
      if (patch.klantId !== undefined) {
        params.push(patch.klantId);
        velden.push(`klant_id = $${params.length}::uuid`);
      }
      if (patch.agendaUid !== undefined) {
        params.push(patch.agendaUid);
        velden.push(`agenda_uid = $${params.length}`);
      }
      if (patch.kalenderBron !== undefined) {
        params.push(patch.kalenderBron);
        velden.push(`kalender_bron = $${params.length}`);
      }
      const { rows } = await q(
        `UPDATE app.afspraak_boekingen
         SET ${velden.join(', ')}
         WHERE id = $1::uuid AND user_id = $2::uuid AND ruimte = $3
         RETURNING *`,
        params,
      );
      if (!rows[0]) return null;
      return mapBoekingRij(rows[0] as Record<string, unknown>);
    });
  },
};

/** Сховище бронювань у памʼяті з ізоляцією (userId, ruimte) — для швидких одиничних тестів. */
export function geheugenAfspraakBoekingOpslag(): AfspraakBoekingOpslag {
  const profielen = new Map<string, AfspraakProfiel>();
  const boekingen = new Map<string, AfspraakBoeking>();

  const eigenaarMatch = (lade: Lade, item: { userId: string; ruimte: string }) =>
    item.userId === lade.userId && item.ruimte === lade.ruimte;

  return {
    async lijstProfielen(lade) {
      return [...profielen.values()]
        .filter((p) => eigenaarMatch(lade, p))
        .sort((a, b) => b.aangemaaktOp.localeCompare(a.aangemaaktOp));
    },
    async haalProfiel(lade, id) {
      const p = profielen.get(id);
      return p && eigenaarMatch(lade, p) ? { ...p } : null;
    },
    async haalPubliekProfielOpSlug(slug) {
      const s = slug.trim().toLowerCase();
      const p = [...profielen.values()].find((x) => x.slug === s && x.actief);
      return p ? { ...p } : null;
    },
    async bewaarProfiel(lade, invoer) {
      const nu = new Date().toISOString();
      const conflict = [...profielen.values()].find((x) => x.slug === invoer.slug && x.id !== invoer.id);
      if (conflict) throw new AfspraakFout('AFSPRAAK_SLUG_BESTAAT', 409);
      if (invoer.id) {
        const bestaand = profielen.get(invoer.id);
        if (!bestaand || !eigenaarMatch(lade, bestaand)) throw new AfspraakFout('AFSPRAAK_PROFIEL_NIET_GEVONDEN', 404);
        const bijgewerkt: AfspraakProfiel = { ...bestaand, ...invoer, id: bestaand.id, bijgewerktOp: nu };
        profielen.set(bijgewerkt.id, bijgewerkt);
        return { ...bijgewerkt };
      }
      const nieuw: AfspraakProfiel = {
        id: randomUUID(),
        userId: lade.userId,
        ruimte: lade.ruimte,
        slug: invoer.slug,
        titel: invoer.titel,
        omschrijving: invoer.omschrijving,
        duurMinuten: invoer.duurMinuten,
        bufferMinuten: invoer.bufferMinuten,
        tijdzone: invoer.tijdzone,
        werkdagen: invoer.werkdagen,
        kalenderDoel: invoer.kalenderDoel,
        kalenderId: invoer.kalenderId,
        actief: invoer.actief,
        aangemaaktOp: nu,
        bijgewerktOp: nu,
      };
      profielen.set(nieuw.id, nieuw);
      return { ...nieuw };
    },
    async verwijderProfiel(lade, id) {
      const p = profielen.get(id);
      if (!p || !eigenaarMatch(lade, p)) return false;
      profielen.delete(id);
      return true;
    },
    async lijstBoekingen(lade, filter = {}) {
      return [...boekingen.values()]
        .filter((b) => eigenaarMatch(lade, b))
        .filter((b) => (!filter.profielId || b.profielId === filter.profielId))
        .filter((b) => (!filter.status || b.status === filter.status))
        .filter((b) => (!filter.agendaUid || b.agendaUid === filter.agendaUid))
        .sort((a, b) => b.startTijd.localeCompare(a.startTijd));
    },
    async haalBoeking(lade, id) {
      const b = boekingen.get(id);
      return b && eigenaarMatch(lade, b) ? { ...b } : null;
    },
    async haalBoekingOpAgendaUid(lade, agendaUid) {
      const b = [...boekingen.values()].find((x) => eigenaarMatch(lade, x) && x.agendaUid === agendaUid);
      return b ? { ...b } : null;
    },
    async lijstBezetteTijdenVoorProfiel(profielId, vanIso, totIso) {
      const van = Date.parse(vanIso);
      const tot = Date.parse(totIso);
      return [...boekingen.values()]
        .filter((b) => b.profielId === profielId && b.status !== 'geannuleerd')
        .filter((b) => Date.parse(b.eindTijd) > van && Date.parse(b.startTijd) < tot)
        .map((b) => ({ start: b.startTijd, eind: b.eindTijd }));
    },
    async maakBoeking(profiel, data) {
      const nu = new Date().toISOString();
      const id = data.id || randomUUID();
      const nieuw: AfspraakBoeking = {
        id,
        userId: profiel.userId,
        ruimte: profiel.ruimte,
        profielId: profiel.id,
        profielSlug: profiel.slug,
        profielTitel: profiel.titel,
        klantId: data.klantId,
        klantHref: klantHrefVoor(data.klantId),
        agendaUid: data.agendaUid,
        agendaHref: agendaHrefVoor(id, data.agendaUid, data.kalenderBron),
        kalenderBron: data.kalenderBron,
        status: data.status,
        startTijd: data.startTijd,
        eindTijd: data.eindTijd,
        gastNaam: data.gastNaam,
        gastEmail: data.gastEmail,
        notitie: data.notitie,
        aangemaaktOp: nu,
        bijgewerktOp: nu,
      };
      boekingen.set(id, nieuw);
      return { ...nieuw };
    },
    async werkBoekingBij(lade, id, patch) {
      const bestaand = boekingen.get(id);
      if (!bestaand || !eigenaarMatch(lade, bestaand)) return null;
      const bijgewerkt: AfspraakBoeking = {
        ...bestaand,
        ...patch,
        klantHref: klantHrefVoor(patch.klantId !== undefined ? patch.klantId : bestaand.klantId),
        agendaHref: agendaHrefVoor(
          bestaand.id,
          patch.agendaUid !== undefined ? patch.agendaUid : bestaand.agendaUid,
          patch.kalenderBron !== undefined ? patch.kalenderBron : bestaand.kalenderBron,
        ),
        bijgewerktOp: new Date().toISOString(),
      };
      boekingen.set(id, bijgewerkt);
      return { ...bijgewerkt };
    },
  };
}

// ---------------------------------------------------------------------------
// Стандартні інтеграційні містки (Календар, CRM, Екосистема, Сповіщення, Telegram)
// ---------------------------------------------------------------------------

function maakSpiegelUid(boekingId: string): string {
  const digest = createHash('sha256').update(`afspraak-spiegel:${boekingId}`).digest('hex').slice(0, 20);
  return `afspraak-${digest}`;
}

async function leesEigenaarEmail(userId: string): Promise<string> {
  try {
    const { rows } = await sys().query(
      `SELECT data->>'email' AS email FROM app.records WHERE tbl = 'users' AND id = $1 LIMIT 1`,
      [userId],
    );
    return String(rows[0]?.email || '');
  } catch {
    return '';
  }
}

export async function standaardSyncNaarKalender(
  lade: Lade,
  profiel: AfspraakProfiel,
  boeking: { id: string; startTijd: string; eindTijd: string; gastNaam: string; gastEmail: string; notitie: string },
): Promise<{ agendaUid: string; kalenderBron: AfspraakKalenderBron; agendaId: string }> {
  const titel = `${profiel.titel} · ${boeking.gastNaam}`.slice(0, 180);
  const beschrijving = [
    `Гість / Gast: ${boeking.gastNaam} (${boeking.gastEmail})`,
    boeking.notitie ? `Примітка / Notitie: ${boeking.notitie}` : '',
    `Запис / Boeking: /agenda?afspraak=${boeking.id}`,
  ].filter(Boolean).join('\n');

  const eigenaarEmail = await leesEigenaarEmail(lade.userId);
  const sleutel = `afspraak-boeking-${boeking.id}`.slice(0, 120);

  // 1) Спроба запису у Google Calendar (якщо підʼєднано з правом запису і профіль це дозволяє).
  if ((profiel.kalenderDoel === 'auto' || profiel.kalenderDoel === 'google') && eigenaarEmail) {
    try {
      const recht = await metLade(lade, 'agenda', () => googleSuiteAgendaScopeStatusVoorEmail(lade.userId, eigenaarEmail));
      if (recht.schrijven) {
        const gRes = await metLade(lade, 'agenda', () =>
          gebeurtenisAanmaken(
            { ownerUserId: lade.userId, email: eigenaarEmail },
            {
              sleutel,
              lokaalId: boeking.id,
              meldDeelnemers: 'none',
              vorm: {
                agendaId: profiel.kalenderId || 'primary',
                titel,
                beschrijving,
                locatie: '',
                heleDag: false,
                begin: boeking.startTijd,
                einde: boeking.eindTijd,
                tijdzone: profiel.tijdzone,
                deelnemers: [{ email: boeking.gastEmail, naam: boeking.gastNaam }],
              },
            },
          ),
        );
        if (gRes.ok && gRes.gebeurtenisId) {
          return {
            agendaUid: gRes.gebeurtenisId,
            kalenderBron: 'google',
            agendaId: gRes.agendaId || profiel.kalenderId || 'primary',
          };
        }
      }
    } catch {
      /* переходимо до безпечного запису в дзеркало календаря */
    }
  }

  // 2) Спроба запису у CalDAV (якщо вибрано або увімкнено `agenda-koppelingen-v1`).
  if (profiel.kalenderDoel === 'caldav' || profiel.kalenderDoel === 'auto') {
    try {
      const caldavAan = await isAgendaKoppelingenVlagAan(lade.userId);
      if (caldavAan) {
        const accounts = await metLade(lade, 'agenda', () => caldavLijst(lade.userId));
        const doelAcc = accounts[0];
        const doelAg = doelAcc?.agendas.find((a) => !profiel.kalenderId || profiel.kalenderId === 'primary' || a.url === profiel.kalenderId);
        if (doelAcc && doelAg) {
          const cUid = maakSpiegelUid(boeking.id);
          const cRes = await metLade(lade, 'agenda', () =>
            caldavBewaarGebeurtenis(lade.userId, {
              sleutel,
              accountId: doelAcc.id,
              agendaUrl: doelAg.url,
              uid: cUid,
              organisatorEmail: eigenaarEmail,
              vorm: {
                agendaId: doelAg.url,
                titel,
                beschrijving,
                locatie: '',
                heleDag: false,
                begin: boeking.startTijd,
                einde: boeking.eindTijd,
                tijdzone: profiel.tijdzone,
              },
            }),
          );
          if (cRes.ok) {
            return { agendaUid: cUid, kalenderBron: 'caldav', agendaId: doelAg.url };
          }
        }
      }
    } catch {
      /* переходимо до безпечного запису в дзеркало календаря */
    }
  }

  // 3) Обовʼязкове створення події у власному дзеркалі Календаря (безвідмовно, локально й у тестах).
  const agendaUid = maakSpiegelUid(boeking.id);
  const calendarId = profiel.kalenderId || 'primary';
  const spiegelRij: Omit<SpiegelRij, 'id'> = {
    ownerUserId: lade.userId,
    ruimte: lade.ruimte,
    principalId: `afspraak:${lade.userId}`,
    calendarId,
    calendarNaam: profiel.titel,
    providerEventId: agendaUid,
    iCalUID: `${agendaUid}@afspraak.tarasevych.com`,
    etag: `"afspraak-${boeking.id}"`,
    status: 'confirmed',
    summary: titel,
    description: beschrijving,
    location: '',
    start: boeking.startTijd,
    end: boeking.eindTijd,
    heleDag: false,
    tijdzone: profiel.tijdzone,
    recurrence: '',
    attendees: normaliseerDeelnemers([{ email: boeking.gastEmail, naam: boeking.gastNaam, antwoord: 'accepted' }]),
    organisator: eigenaarEmail,
    htmlLink: `/agenda?afspraak=${encodeURIComponent(boeking.id)}`,
    lokaalId: boeking.id,
    updatedAt: Date.now(),
    providerUpdatedAt: Date.now(),
  };

  try {
    await metLade(lade, 'agenda', () => spiegelLeg(lade.userId, spiegelRij));
  } catch {
    /* якщо БД дзеркала не ініціалізована у безбазовому тесті — повертаємо чистий agendaUid */
  }
  return { agendaUid, kalenderBron: 'spiegel', agendaId: calendarId };
}

export async function standaardVerwijderUitKalender(lade: Lade, boeking: AfspraakBoeking): Promise<void> {
  if (!boeking.agendaUid) return;
  const eigenaarEmail = await leesEigenaarEmail(lade.userId);
  const sleutel = `afspraak-annuleer-${boeking.id}`.slice(0, 120);
  if (boeking.kalenderBron === 'google' && eigenaarEmail) {
    await metLade(lade, 'agenda', () =>
      gebeurtenisVerwijderen(
        { ownerUserId: lade.userId, email: eigenaarEmail },
        { sleutel, agendaId: 'primary', gebeurtenisId: boeking.agendaUid!, negeerVersie: true, meldDeelnemers: 'none' },
      ),
    ).catch(() => undefined);
    return;
  }
  if (boeking.kalenderBron === 'caldav') {
    const accounts = await metLade(lade, 'agenda', () => caldavLijst(lade.userId)).catch(() => []);
    const doelAcc = accounts[0];
    const doelAg = doelAcc?.agendas[0];
    if (doelAcc && doelAg) {
      await metLade(lade, 'agenda', () =>
        caldavWisGebeurtenis(lade.userId, {
          sleutel,
          accountId: doelAcc.id,
          agendaUrl: doelAg.url,
          uid: boeking.agendaUid!,
          negeerVersie: true,
        }),
      ).catch(() => undefined);
    }
    return;
  }
  await metLade(lade, 'agenda', () => spiegelWis(lade.userId, 'primary', boeking.agendaUid!)).catch(() => undefined);
}

export async function standaardStuurTelegramOptIn(
  lade: Lade,
  titel: string,
  bericht: string,
  agendaHref: string,
): Promise<number> {
  try {
    const [profiel, voorkeuren, koppelingen, sleutel] = await Promise.all([
      leesMeldingProfiel(lade).catch(() => null),
      meldingVoorkeurenVan(lade.userId).catch(() => undefined),
      koppelingenVanGebruiker(lade.userId).catch(() => []),
      botSleutel().catch(() => ''),
    ]);
    if (!sleutel) return 0;
    if (profiel?.kanalen?.app?.actief === false) return 0;
    if (voorkeuren && (voorkeuren.aan === false || voorkeuren.soorten?.agenda?.tonen === false)) return 0;
    const ontvangers = koppelingen.filter((k) => Array.isArray(k.rechten) && k.rechten.includes('meldingen'));
    if (ontvangers.length === 0) return 0;

    const veiligeUrl = `https://${SERVICE_HOSTS.hub}${agendaHref.startsWith('/') ? agendaHref : '/agenda'}`;
    const tekst = `<b>${escHtml(titel)}</b>\n${escHtml(bericht)}`;
    let verzonden = 0;
    for (const k of ontvangers) {
      try {
        await botAanroep(sleutel, 'sendMessage', {
          chat_id: k.chat_id,
          text: tekst,
          parse_mode: 'HTML',
          reply_markup: {
            inline_keyboard: [[{ text: k.site_taal === 'nl' ? 'Openen in Agenda' : 'Відкрити в Календарі', url: veiligeUrl }]],
          },
        });
        verzonden += 1;
      } catch {
        /* збій окремого чату не блокує інші */
      }
    }
    return verzonden;
  } catch {
    return 0;
  }
}

function standaardIntegraties(): Required<AfspraakIntegraties> {
  return {
    syncNaarKalender: standaardSyncNaarKalender,
    verwijderUitKalender: standaardVerwijderUitKalender,
    syncNaarCrm: async (lade, b) => {
      const datum = String(b.startTijd || '').slice(0, 10);
      const afspraakId = b.agendaUid
        ? `${b.kalenderBron === 'google' ? 'google' : b.kalenderBron === 'caldav' ? 'caldav' : 'spiegel'}:primary:${b.agendaUid}`
        : undefined;
      const res = await vindOfMaakKlantVoorAfspraak(lade, {
        sleutel: b.id,
        naam: b.gastNaam,
        email: b.gastEmail,
        notitie: b.notitie,
        titel: b.titel,
        datum,
        afspraakId,
      });
      return { klantId: res.klantId, klantHref: `/klanten?klant=${res.klantId}` };
    },
    voegCrmNotitieToe: async (lade, invoer) => {
      const bron = invoer.kalenderBron === 'google' ? 'google' : invoer.kalenderBron === 'caldav' ? 'caldav' : 'spiegel';
      await voegAfspraakNotitieToeAanKlant(lade, {
        sleutel: `${invoer.boekingId}-${Date.now()}`,
        klantId: invoer.klantId,
        tekst: invoer.tekst,
        ...(invoer.agendaUid ? { afspraakId: `${bron}:primary:${invoer.agendaUid}` } : {}),
      });
    },
    registreerKoppeling: async (lade, p) => {
      await registreerEcosysteemKoppeling(lade, {
        bron: { dienst: 'agenda', soort: 'afspraak', id: p.boekingId },
        doel: { dienst: 'crm', soort: 'klant', id: p.klantId },
        relatie: 'hoort_bij',
        titel: p.titel,
        metadata: {
          bron: 'afspraak',
          doel: 'klant',
          klantHref: p.klantHref,
          agendaHref: p.agendaHref,
          profielId: p.profielId,
          ...(p.agendaUid ? { agendaUid: veiligeMrUriId(p.agendaUid) } : {}),
        },
        idempotentieSleutel: `afspraak-klant:${p.boekingId}:${p.klantId}`,
      }).catch(() => undefined);
    },
    slaMeldingOp: slaGebeurtenisOp,
    meldBel: meld,
    stuurTelegramOptIn: standaardStuurTelegramOptIn,
    journaal: journaalSchrijf,
  };
}

let actieveOpslag: AfspraakBoekingOpslag = pgAfspraakBoekingOpslag;
let actieveIntegraties: Required<AfspraakIntegraties> = standaardIntegraties();

/** Реєстрація сховища та інтеграцій для модульних тестів. */
export function zetAfspraakBoekingTestDeps(deps: { opslag?: AfspraakBoekingOpslag; integraties?: AfspraakIntegraties } | null): void {
  actieveOpslag = deps?.opslag ?? pgAfspraakBoekingOpslag;
  actieveIntegraties = { ...standaardIntegraties(), ...(deps?.integraties ?? {}) };
}

async function stuurAfspraakMeldingen(
  lade: Lade,
  soort: 'owner.afspraak.nieuw' | 'owner.afspraak.geannuleerd',
  boeking: AfspraakBoeking,
  profielTitel: string,
  integ: Required<AfspraakIntegraties>,
): Promise<void> {
  const agendaHref = agendaHrefVoor(boeking.id, boeking.agendaUid, boeking.kalenderBron);
  const klantHref = klantHrefVoor(boeking.klantId);
  const tijdTekst = `${boeking.startTijd.slice(0, 16).replace('T', ' ')}`;
  const isNieuw = soort === 'owner.afspraak.nieuw';

  const titel = isNieuw
    ? `Нове бронювання: ${profielTitel} (${boeking.gastNaam}) / Nieuwe afspraak: ${profielTitel} (${boeking.gastNaam})`
    : `Скасовано бронювання: ${profielTitel} (${boeking.gastNaam}) / Afspraak geannuleerd: ${profielTitel} (${boeking.gastNaam})`;
  const bericht = isNieuw
    ? `Гість ${boeking.gastNaam} (${boeking.gastEmail}) записався на ${tijdTekst}. Переглянути в Календарі або CRM. / Gast ${boeking.gastNaam} (${boeking.gastEmail}) boekte op ${tijdTekst}. Bekijk in Agenda of CRM.`
    : `Зустріч із ${boeking.gastNaam} на ${tijdTekst} скасовано. Статус оновлено в Календарі та CRM. / Afspraak met ${boeking.gastNaam} op ${tijdTekst} is geannuleerd. Status bijgewerkt in Agenda en CRM.`;

  const acties = [
    {
      id: 'open-agenda',
      labelUk: 'Відкрити в Календарі',
      labelNl: 'Openen in Agenda',
      soort: 'navigeer' as const,
      href: agendaHref,
    },
    ...(klantHref
      ? [
          {
            id: 'open-crm',
            labelUk: 'Відкрити картку CRM',
            labelNl: 'CRM-klantkaart openen',
            soort: 'navigeer' as const,
            href: klantHref,
          },
        ]
      : []),
  ];

  await integ.slaMeldingOp(lade, {
    externeSleutel: `afspraak:${soort}:${boeking.id}`,
    kanaal: 'app',
    subdomein: 'hub',
    bron: 'afspraak-boeking',
    soort,
    service: 'calendar:google',
    ernst: isNieuw ? 'normaal' : 'hoog',
    titel,
    bericht,
    contextLabel: 'Календар · Запис на зустріч / Agenda · Afsprakenboeking',
    link: agendaHref,
    acties,
    meta: {
      service: 'calendar:google',
      bron: 'afspraak',
      boekingId: boeking.id,
      profielId: boeking.profielId,
      klantId: boeking.klantId,
      klantHref,
      agendaUid: boeking.agendaUid,
      agendaHref,
    },
  } as Record<string, unknown>).catch(() => undefined);

  const belUrl = `https://${SERVICE_HOSTS.hub}/agenda?afspraak=${encodeURIComponent(boeking.id)}`;
  if (isNieuw) {
    if (integ.meldBel === meld) {
      await meld(lade.userId, 'afspraak_nieuw', titel, bericht, belUrl).catch(() => undefined);
    } else {
      await integ.meldBel(lade.userId, 'afspraak_nieuw', titel, bericht, belUrl).catch(() => undefined);
    }
  } else {
    if (integ.meldBel === meld) {
      await meld(lade.userId, 'afspraak_geannuleerd', titel, bericht, belUrl).catch(() => undefined);
    } else {
      await integ.meldBel(lade.userId, 'afspraak_geannuleerd', titel, bericht, belUrl).catch(() => undefined);
    }
  }

  await integ.stuurTelegramOptIn(lade, titel, bericht, agendaHref).catch(() => 0);
}

/**
 * Повний цикл створення бронювання (використовується публічним маршрутом і тестами):
 * валідація -> перевірка вільного слота -> створення події в Календарі ->
 * створення/пошук картки клієнта в CRM + запис в app.ecosysteem_koppelingen ->
 * збереження бронювання -> Центр сповіщень + Telegram opt-in + журнал.
 */
export async function verwerkNieuweBoeking(
  invoer: Record<string, unknown>,
  deps: { opslag?: AfspraakBoekingOpslag; integraties?: AfspraakIntegraties } = {},
): Promise<{ ok: true; boeking: AfspraakBoeking; klantId: string; klantHref: string; agendaUid: string; agendaHref: string } | { ok: false; error: string; status: number }> {
  const opslag = deps.opslag ?? actieveOpslag;
  const integ = { ...actieveIntegraties, ...(deps.integraties ?? {}) };

  const ruweSlug = kort(invoer.slug, 48).toLowerCase();
  if (!isGeldigeAfspraakSlug(ruweSlug)) {
    return { ok: false, error: 'AFSPRAAK_SLUG_ONGELDIG', status: 400 };
  }
  const profiel = await opslag.haalPubliekProfielOpSlug(ruweSlug);
  if (!profiel) {
    return { ok: false, error: 'AFSPRAAK_PROFIEL_NIET_GEVONDEN', status: 404 };
  }

  const parsed = normaliseerBoekingInvoer(invoer, profiel.duurMinuten);
  if (!parsed.ok) {
    return { ok: false, error: parsed.fout, status: 400 };
  }

  // Перевірка конфлікту часу з уже запланованими бронюваннями (враховуючи буфер).
  const startMs = Date.parse(parsed.data.startTijd);
  const eindMs = Date.parse(parsed.data.eindTijd);
  const bufferMs = (profiel.bufferMinuten || 0) * 60_000;
  const bezette = await opslag.lijstBezetteTijdenVoorProfiel(
    profiel.id,
    new Date(startMs - bufferMs).toISOString(),
    new Date(eindMs + bufferMs).toISOString(),
  );
  if (bezette.length > 0) {
    return { ok: false, error: 'AFSPRAAK_SLOT_BEZET', status: 409 };
  }

  const lade: Lade = { userId: profiel.userId, ruimte: profiel.ruimte };
  const boekingId = randomUUID();

  // 1) Календар (Google / CalDAV / дзеркало)
  const kalenderRes = await integ.syncNaarKalender(lade, profiel, {
    id: boekingId,
    startTijd: parsed.data.startTijd,
    eindTijd: parsed.data.eindTijd,
    gastNaam: parsed.data.gastNaam,
    gastEmail: parsed.data.gastEmail,
    notitie: parsed.data.notitie,
  });

  // 2) CRM (KLANT-001)
  const crmRes = await integ.syncNaarCrm(lade, {
    id: boekingId,
    startTijd: parsed.data.startTijd,
    gastNaam: parsed.data.gastNaam,
    gastEmail: parsed.data.gastEmail,
    notitie: parsed.data.notitie,
    titel: profiel.titel,
    agendaUid: kalenderRes.agendaUid,
    kalenderBron: kalenderRes.kalenderBron,
  });

  // 3) Збереження бронювання
  const boeking = await opslag.maakBoeking(profiel, {
    id: boekingId,
    startTijd: parsed.data.startTijd,
    eindTijd: parsed.data.eindTijd,
    gastNaam: parsed.data.gastNaam,
    gastEmail: parsed.data.gastEmail,
    notitie: parsed.data.notitie,
    klantId: crmRes.klantId,
    agendaUid: kalenderRes.agendaUid,
    kalenderBron: kalenderRes.kalenderBron,
    status: 'gepland',
  });

  const agendaHref = agendaHrefVoor(boeking.id, kalenderRes.agendaUid, kalenderRes.kalenderBron);

  // 4) Граф звʼязків екосистеми (app.ecosysteem_koppelingen)
  await integ.registreerKoppeling(lade, {
    boekingId: boeking.id,
    klantId: crmRes.klantId,
    klantHref: crmRes.klantHref,
    agendaHref,
    profielId: profiel.id,
    agendaUid: kalenderRes.agendaUid,
    titel: `${profiel.titel} · ${boeking.gastNaam}`,
  });

  // 5) Центр сповіщень + Telegram opt-in + Журнал
  await stuurAfspraakMeldingen(lade, 'owner.afspraak.nieuw', boeking, profiel.titel, integ);
  await integ.journaal({
    actie: 'owner.afspraak.nieuw',
    actor: profiel.userId,
    eigenaar: profiel.userId,
    resultaat: 'success',
    doel: { soort: 'afspraak', id: boeking.id, naam: profiel.titel },
    details: {
      ruimte: profiel.ruimte,
      profielId: profiel.id,
      klantId: crmRes.klantId,
      agendaUid: kalenderRes.agendaUid,
      kalenderBron: kalenderRes.kalenderBron,
    },
    service: 'hub',
  });

  return {
    ok: true,
    boeking: { ...boeking, klantHref: crmRes.klantHref, agendaHref },
    klantId: crmRes.klantId,
    klantHref: crmRes.klantHref,
    agendaUid: kalenderRes.agendaUid,
    agendaHref,
  };
}

function ontleedAgendaUidKandidaten(raw: string): string[] {
  const schoon = kort(raw, 500);
  if (!schoon) return [];
  const lijst = new Set<string>([schoon]);
  if (schoon.startsWith('google:') || schoon.startsWith('spiegel:')) {
    const delen = schoon.split(':');
    if (delen.length >= 3) lijst.add(delen.slice(2).join(':'));
  } else if (schoon.startsWith('caldav:') || schoon.startsWith('ics:')) {
    const delen = schoon.split(':');
    if (delen.length >= 4) lijst.add(delen.slice(3).join(':'));
  }
  return [...lijst];
}

/**
 * Зворотний двосторонній звʼязок (Календар → Запис на зустріч + CRM + Сповіщення):
 * коли подію видаляють/скасовують у Календарі, автоматично переводить повʼязане бронювання
 * в статус `geannuleerd`, додає запис у Центр сповіщень і примітку в CRM.
 */
export async function annuleerAfspraakBijAgendaVerwijdering(
  lade: Lade,
  invoer: { agendaUid?: string; itemId?: string; gebeurtenisId?: string; reden?: string },
  deps: { opslag?: AfspraakBoekingOpslag; integraties?: AfspraakIntegraties } = {},
): Promise<{ geannuleerd: boolean; boeking: AfspraakBoeking | null }> {
  const opslag = deps.opslag ?? actieveOpslag;
  const integ = { ...actieveIntegraties, ...(deps.integraties ?? {}) };

  const kandidaten = [
    ...ontleedAgendaUidKandidaten(String(invoer.agendaUid || '')),
    ...ontleedAgendaUidKandidaten(String(invoer.gebeurtenisId || '')),
    ...ontleedAgendaUidKandidaten(String(invoer.itemId || '')),
  ];
  let gevonden: AfspraakBoeking | null = null;
  for (const uid of kandidaten) {
    gevonden = await opslag.haalBoekingOpAgendaUid(lade, uid);
    if (gevonden) break;
  }
  if (!gevonden || gevonden.status === 'geannuleerd') {
    return { geannuleerd: false, boeking: gevonden };
  }

  const bijgewerkt = await opslag.werkBoekingBij(lade, gevonden.id, { status: 'geannuleerd' });
  if (!bijgewerkt) return { geannuleerd: false, boeking: null };

  const profielTitel = gevonden.profielTitel || 'Зустріч / Afspraak';
  const reden = kort(invoer.reden, 300) || 'Подію скасовано в Календарі / Gebeurtenis verwijderd in Agenda';

  if (bijgewerkt.klantId) {
    await integ.voegCrmNotitieToe(lade, {
      klantId: bijgewerkt.klantId,
      boekingId: bijgewerkt.id,
      agendaUid: bijgewerkt.agendaUid,
      kalenderBron: bijgewerkt.kalenderBron,
      tekst: `${reden} (${bijgewerkt.startTijd.slice(0, 16).replace('T', ' ')})`,
    }).catch(() => undefined);
  }

  await stuurAfspraakMeldingen(lade, 'owner.afspraak.geannuleerd', bijgewerkt, profielTitel, integ);
  await integ.journaal({
    actie: 'owner.afspraak.geannuleerd',
    actor: lade.userId,
    eigenaar: lade.userId,
    resultaat: 'success',
    doel: { soort: 'afspraak', id: bijgewerkt.id, naam: profielTitel },
    reden,
    details: {
      ruimte: lade.ruimte,
      bron: 'agenda',
      agendaUid: bijgewerkt.agendaUid,
      klantId: bijgewerkt.klantId,
    },
    service: 'hub',
  });

  return { geannuleerd: true, boeking: bijgewerkt };
}

// ---------------------------------------------------------------------------
// Публічний рендерер вітрини бронювання (/afspraak/:slug) та блок для SiteBouwer
// ---------------------------------------------------------------------------

export function bouwAfspraakVitrineHtml(
  profiel: AfspraakProfiel,
  opties: {
    datum?: string;
    slots?: AfspraakSlot[];
    bevestiging?: { gastNaam: string; startTijd: string; eindTijd: string } | null;
    foutTekst?: string;
    taal?: 'uk' | 'nl';
  } = {},
): string {
  const taal = opties.taal === 'nl' ? 'nl' : 'uk';
  const datum = opties.datum && AFSPRAAK_DATUM_RE.test(opties.datum)
    ? opties.datum
    : new Date().toISOString().slice(0, 10);
  const slots = opties.slots ?? [];
  const t = (uk: string, nl: string) => (taal === 'nl' ? nl : uk);

  const datumOpties = Array.from({ length: 14 }, (_, idx) => {
    const d = new Date(Date.now() + idx * 86_400_000).toISOString().slice(0, 10);
    return `<a class="ab-dag${d === datum ? ' is-actief' : ''}" href="/afspraak/${encodeURIComponent(profiel.slug)}?datum=${encodeURIComponent(d)}">${escHtml(d)}</a>`;
  }).join('');

  const slotLijst = slots.filter((s) => s.beschikbaar);
  const slotHtml = slotLijst.length > 0
    ? slotLijst.map((s, idx) => `
        <label class="ab-slot">
          <input type="radio" name="startTijd" value="${escHtml(s.startTijd)}"${idx === 0 ? ' checked' : ''} required />
          <span>${escHtml(s.label)}</span>
        </label>`).join('')
    : `<p class="ab-leeg">${escHtml(t('На вибрану дату вільних проміжків немає. Оберіть інший день.', 'Geen vrije tijdslots op de gekozen datum. Kies een andere dag.'))}</p>`;

  const bevestigingBlok = opties.bevestiging
    ? `<section class="ab-ok" role="status">
         <h2>${escHtml(t('Зустріч заплановано!', 'Afspraak ingepland!'))}</h2>
         <p>${escHtml(opties.bevestiging.gastNaam)} · ${escHtml(opties.bevestiging.startTijd.slice(0, 16).replace('T', ' '))} (${escHtml(profiel.tijdzone)})</p>
       </section>`
    : '';

  const foutBlok = opties.foutTekst
    ? `<p class="ab-fout" role="alert">${escHtml(opties.foutTekst)}</p>`
    : '';

  return `<!DOCTYPE html>
<html lang="${taal}">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escHtml(profiel.titel)} — ${escHtml(t('Запис на зустріч', 'Afspraak boeken'))}</title>
<style>
*{box-sizing:border-box}
body{margin:0;padding:24px;font-family:system-ui,-apple-system,Segoe UI,sans-serif;background:#f8fafc;color:#0f172a;line-height:1.5}
.ab-kaart{max-width:680px;margin:0 auto;background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:28px;display:grid;gap:18px;box-shadow:0 10px 30px rgba(15,23,42,.06)}
.ab-kop h1{margin:0 0 6px;font-size:24px}
.ab-meta{color:#475569;font-size:14px;margin:0}
.ab-dagen{display:flex;flex-wrap:wrap;gap:6px}
.ab-dag{padding:6px 10px;border-radius:8px;border:1px solid #cbd5e1;text-decoration:none;color:#0f172a;font-size:13px}
.ab-dag.is-actief{background:#2563eb;border-color:#2563eb;color:#fff;font-weight:600}
.ab-form{display:grid;gap:14px}
.ab-slots{display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:8px}
.ab-slot{display:flex;align-items:center;gap:6px;padding:8px 10px;border:1px solid #cbd5e1;border-radius:10px;cursor:pointer;font-size:14px}
.ab-veld{display:grid;gap:6px;font-size:14px;font-weight:600}
.ab-veld input,.ab-veld textarea{padding:10px 12px;border:1px solid #cbd5e1;border-radius:10px;font:inherit}
.ab-knop{padding:12px 18px;border:0;border-radius:10px;background:#2563eb;color:#fff;font:inherit;font-weight:600;cursor:pointer;justify-self:start}
.ab-ok{padding:14px 16px;border-radius:12px;background:#ecfdf5;border:1px solid #10b981;color:#065f46}
.ab-fout{padding:12px 14px;border-radius:10px;background:#fef2f2;border:1px solid #ef4444;color:#991b1b}
.ab-leeg{color:#64748b;margin:0}
</style>
</head>
<body>
<main class="ab-kaart">
  <header class="ab-kop">
    <h1>${escHtml(profiel.titel)}</h1>
    ${profiel.omschrijving ? `<p>${escHtml(profiel.omschrijving)}</p>` : ''}
    <p class="ab-meta">${profiel.duurMinuten} ${escHtml(t('хв', 'min'))} · ${escHtml(profiel.tijdzone)}</p>
  </header>
  ${bevestigingBlok}
  ${foutBlok}
  <section>
    <p class="ab-meta">${escHtml(t('Оберіть дату:', 'Kies een datum:'))}</p>
    <nav class="ab-dagen" aria-label="${escHtml(t('Доступні дні', 'Beschikbare dagen'))}">${datumOpties}</nav>
  </section>
  <form class="ab-form" method="POST" action="/api/vitrine/afspraak/boek">
    <input type="hidden" name="slug" value="${escHtml(profiel.slug)}" />
    <div class="ab-slots" role="radiogroup" aria-label="${escHtml(t('Вільні проміжки', 'Vrije tijdslots'))}">${slotHtml}</div>
    <label class="ab-veld">
      <span>${escHtml(t('Ваше імʼя', 'Uw naam'))}</span>
      <input type="text" name="gastNaam" required maxlength="160" />
    </label>
    <label class="ab-veld">
      <span>${escHtml(t('Електронна пошта', 'E-mailadres'))}</span>
      <input type="email" name="gastEmail" required maxlength="254" />
    </label>
    <label class="ab-veld">
      <span>${escHtml(t('Коментар до зустрічі', 'Opmerking'))}</span>
      <textarea name="notitie" rows="3" maxlength="2000"></textarea>
    </label>
    <button type="submit" class="ab-knop"${slotLijst.length === 0 ? ' disabled' : ''}>${escHtml(t('Забронювати зустріч', 'Afspraak boeken'))}</button>
  </form>
</main>
</body>
</html>`;
}

export function bouwAfspraakSiteBouwerKoppeling(profiel: Pick<AfspraakProfiel, 'slug' | 'titel' | 'duurMinuten'>): {
  pad: string;
  url: string;
  embedHtml: string;
} {
  const pad = `/afspraak/${encodeURIComponent(profiel.slug)}`;
  const url = `https://${SERVICE_HOSTS.hub}${pad}`;
  const embedHtml = `<a class="sb-knop" href="${escHtml(pad)}">${escHtml(profiel.titel)} (${profiel.duurMinuten} хв)</a>`;
  return { pad, url, embedHtml };
}

// ---------------------------------------------------------------------------
// Маршрути API (захищені маршрути власника + публічні маршрути вітрини)
// ---------------------------------------------------------------------------

type SessionOk = {
  user: { id: string; email?: string; role?: string; name?: string; status?: string };
  service?: string;
};
type RequireSession = (event: Record<string, unknown>, body: unknown) => Promise<SessionOk | { errorCode: string }>;
type Ctx = { event: Record<string, unknown>; body: unknown; params: Record<string, string>; query?: Record<string, string> };

export interface AfspraakRouteDeps {
  requireSession: RequireSession;
  vlagAan: (user: { id: string }) => Promise<boolean>;
  vlagPubliekAan: () => Promise<boolean>;
  opslag?: AfspraakBoekingOpslag;
  integraties?: AfspraakIntegraties;
  ladeFn?: (userId: string, body: unknown) => Promise<Lade>;
  rateLimitFn?: typeof rateLimit;
}

const bObj = (b: unknown): Record<string, unknown> => (b && typeof b === 'object' ? (b as Record<string, unknown>) : {});

async function standaardLade(userId: string, body: unknown): Promise<Lade> {
  const tab = bObj(body).tabContext;
  try {
    return { userId, ruimte: await gegevensRuimteVeilig(userId, { tabContext: typeof tab === 'string' ? tab : '' }) };
  } catch {
    return { userId, ruimte: 'prive' };
  }
}

export async function behandelPubliekeAfspraakSlots(
  params: { slug?: string; datum?: string },
  deps: { vlagPubliekAan: () => Promise<boolean>; opslag?: AfspraakBoekingOpslag },
) {
  const vlagAan = await deps.vlagPubliekAan().catch(() => false);
  if (!vlagAan) {
    return json({ ok: false, error: 'AFSPRAAK_VLAG_UIT' }, 404);
  }
  const opslag = deps.opslag ?? actieveOpslag;
  const slug = kort(params.slug, 48).toLowerCase();
  if (!isGeldigeAfspraakSlug(slug)) return json({ ok: false, error: 'AFSPRAAK_SLUG_ONGELDIG' }, 400);
  const profiel = await opslag.haalPubliekProfielOpSlug(slug);
  if (!profiel) return json({ ok: false, error: 'AFSPRAAK_PROFIEL_NIET_GEVONDEN' }, 404);

  const datum = params.datum && AFSPRAAK_DATUM_RE.test(params.datum) ? params.datum : new Date().toISOString().slice(0, 10);
  const dagStart = `${datum}T00:00:00.000Z`;
  const dagEind = new Date(Date.parse(dagStart) + 36 * 3600_000).toISOString();
  const voorStart = new Date(Date.parse(dagStart) - 12 * 3600_000).toISOString();
  const bezette = await opslag.lijstBezetteTijdenVoorProfiel(profiel.id, voorStart, dagEind);
  const slots = berekenBeschikbareSloten(profiel, datum, bezette);

  return json({
    ok: true,
    profiel: {
      id: profiel.id,
      slug: profiel.slug,
      titel: profiel.titel,
      omschrijving: profiel.omschrijving,
      duurMinuten: profiel.duurMinuten,
      bufferMinuten: profiel.bufferMinuten,
      tijdzone: profiel.tijdzone,
    },
    datum,
    slots,
  });
}

export async function behandelPubliekAfspraakBoek(
  ctx: { event: Record<string, unknown>; body: unknown },
  deps: { vlagPubliekAan: () => Promise<boolean>; opslag?: AfspraakBoekingOpslag; integraties?: AfspraakIntegraties; rateLimitFn?: typeof rateLimit },
) {
  const vlagAan = await deps.vlagPubliekAan().catch(() => false);
  if (!vlagAan) {
    return json({ ok: false, error: 'AFSPRAAK_VLAG_UIT' }, 404);
  }
  const rlFn = deps.rateLimitFn ?? rateLimit;
  const ip = kort((ctx.event.requestContext as { http?: { sourceIp?: string } } | undefined)?.http?.sourceIp || '0.0.0.0', 64);
  const lim = await rlFn(`afspraak-publiek:${ip}`, 20, 60).catch(() => ({ ok: true, retryAfter: 0 }));
  if (!lim.ok) return json({ ok: false, error: 'RATE_LIMITED', retryAfter: lim.retryAfter }, 429);

  const body = bObj(ctx.body);
  const uit = await verwerkNieuweBoeking(body, { opslag: deps.opslag, integraties: deps.integraties });
  const headers = (ctx.event.headers || {}) as Record<string, string | undefined>;
  const accept = String(headers.accept || headers.Accept || '');
  const ct = String(headers['content-type'] || headers['Content-Type'] || '');
  const wilHtml = /application\/x-www-form-urlencoded/i.test(ct) || (accept.includes('text/html') && !accept.includes('application/json'));

  if (!uit.ok) {
    if (wilHtml && body.slug) {
      const opslag = deps.opslag ?? actieveOpslag;
      const profiel = await opslag.haalPubliekProfielOpSlug(kort(body.slug, 48).toLowerCase()).catch(() => null);
      if (profiel) {
        return {
          statusCode: uit.status,
          headers: { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': AFSPRAAK_VITRINE_CSP, 'Cache-Control': 'no-store' },
          body: bouwAfspraakVitrineHtml(profiel, { foutTekst: uit.error }),
        };
      }
    }
    return json({ ok: false, error: uit.error }, uit.status);
  }

  if (wilHtml) {
    const opslag = deps.opslag ?? actieveOpslag;
    const profiel = await opslag.haalPubliekProfielOpSlug(kort(body.slug, 48).toLowerCase()).catch(() => null);
    if (profiel) {
      return {
        statusCode: 200,
        headers: { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': AFSPRAAK_VITRINE_CSP, 'Cache-Control': 'no-store' },
        body: bouwAfspraakVitrineHtml(profiel, {
          bevestiging: {
            gastNaam: uit.boeking.gastNaam,
            startTijd: uit.boeking.startTijd,
            eindTijd: uit.boeking.eindTijd,
          },
        }),
      };
    }
  }

  return json({
    ok: true,
    boeking: uit.boeking,
    klantId: uit.klantId,
    klantHref: uit.klantHref,
    agendaUid: uit.agendaUid,
    agendaHref: uit.agendaHref,
  });
}

export async function behandelPubliekeAfspraakPagina(
  slugRaw: string,
  datumRaw: string | undefined,
  deps: { vlagPubliekAan: () => Promise<boolean>; opslag?: AfspraakBoekingOpslag },
): Promise<{ statusCode: number; headers: Record<string, string>; body: string }> {
  const vlagAan = await deps.vlagPubliekAan().catch(() => false);
  if (!vlagAan) {
    return {
      statusCode: 404,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
      body: 'Niet gevonden',
    };
  }
  const opslag = deps.opslag ?? actieveOpslag;
  const slug = kort(slugRaw, 48).toLowerCase();
  if (!isGeldigeAfspraakSlug(slug)) {
    return { statusCode: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }, body: 'Niet gevonden' };
  }
  const profiel = await opslag.haalPubliekProfielOpSlug(slug);
  if (!profiel) {
    return { statusCode: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }, body: 'Niet gevonden' };
  }
  const datum = datumRaw && AFSPRAAK_DATUM_RE.test(datumRaw) ? datumRaw : new Date().toISOString().slice(0, 10);
  const dagStart = `${datum}T00:00:00.000Z`;
  const bezette = await opslag.lijstBezetteTijdenVoorProfiel(
    profiel.id,
    new Date(Date.parse(dagStart) - 12 * 3600_000).toISOString(),
    new Date(Date.parse(dagStart) + 36 * 3600_000).toISOString(),
  );
  const slots = berekenBeschikbareSloten(profiel, datum, bezette);
  return {
    statusCode: 200,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': AFSPRAAK_VITRINE_CSP, 'Cache-Control': 'no-cache' },
    body: bouwAfspraakVitrineHtml(profiel, { datum, slots }),
  };
}

export function createAfspraakOwnerRoutes(deps: AfspraakRouteDeps) {
  const opslag = deps.opslag ?? actieveOpslag;
  const integ = { ...actieveIntegraties, ...(deps.integraties ?? {}) };
  const ladeFn = deps.ladeFn ?? standaardLade;
  const rlFn = deps.rateLimitFn ?? rateLimit;

  const toegang = async (ctx: Ctx, sleutel: string, schrijven: boolean) => {
    const auth = await deps.requireSession(ctx.event, ctx.body);
    if ('errorCode' in auth) {
      return { fout: error(auth.errorCode, auth.errorCode.includes('FORBIDDEN') ? 403 : 401) };
    }
    if (auth.user.status && auth.user.status !== 'approved') {
      return { fout: error('OWNER_AGENDA_SESSIE_VEREIST', 403) };
    }
    const aan = await deps.vlagAan({ id: auth.user.id }).catch(() => false);
    if (!aan) {
      return { fout: json({ ok: false, error: 'AFSPRAAK_VLAG_UIT' }, 403) };
    }
    if (schrijven) {
      const geweigerd = rejectForeignOwnerUserId(auth.user, ctx.body) || denyMutation(auth.user, 'calendar.write');
      if (geweigerd) return { fout: geweigerd };
    }
    const lim = await rlFn(`afspraak:${sleutel}:${auth.user.id}`, 90, 60).catch(() => ({ ok: true, retryAfter: 0 }));
    if (!lim.ok) return { fout: json({ ok: false, error: 'RATE_LIMITED', retryAfter: lim.retryAfter }, 429) };
    const lade = await ladeFn(auth.user.id, ctx.body);
    return { auth, lade, body: bObj(ctx.body) };
  };

  const lijstProfielenEnBoekingen = async (lade: Lade, filter?: { profielId?: string; status?: string; agendaUid?: string }) => {
    const [profielen, boekingen] = await Promise.all([
      opslag.lijstProfielen(lade),
      opslag.lijstBoekingen(lade, filter),
    ]);
    return {
      ok: true,
      ruimte: lade.ruimte,
      profielen: profielen.map((p) => ({ ...p, koppeling: bouwAfspraakSiteBouwerKoppeling(p) })),
      boekingen,
    };
  };

  const updateBoekingStatus = async (lade: Lade, actorId: string, boekingId: string, doelStatus: 'bevestigd' | 'geannuleerd', reden = '') => {
    const bestaand = await opslag.haalBoeking(lade, boekingId);
    if (!bestaand) return json({ ok: false, error: 'AFSPRAAK_BOEKING_NIET_GEVONDEN' }, 404);
    if (doelStatus === 'geannuleerd' && bestaand.status === 'geannuleerd') {
      return json({ ok: true, boeking: bestaand });
    }
    const bijgewerkt = await opslag.werkBoekingBij(lade, boekingId, { status: doelStatus });
    if (!bijgewerkt) return json({ ok: false, error: 'AFSPRAAK_BOEKING_NIET_GEVONDEN' }, 404);

    if (doelStatus === 'geannuleerd') {
      await integ.verwijderUitKalender(lade, bijgewerkt).catch(() => undefined);
      if (bijgewerkt.klantId) {
        await integ.voegCrmNotitieToe(lade, {
          klantId: bijgewerkt.klantId,
          boekingId: bijgewerkt.id,
          agendaUid: bijgewerkt.agendaUid,
          kalenderBron: bijgewerkt.kalenderBron,
          tekst: reden || `Бронювання скасовано (${AFSPRAAK_STATUS_LABEL.geannuleerd[0]}) / Boeking geannuleerd`,
        }).catch(() => undefined);
      }
      await stuurAfspraakMeldingen(lade, 'owner.afspraak.geannuleerd', bijgewerkt, bestaand.profielTitel || 'Зустріч', integ);
      await integ.journaal({
        actie: 'owner.afspraak.geannuleerd',
        actor: actorId,
        eigenaar: lade.userId,
        resultaat: 'success',
        doel: { soort: 'afspraak', id: bijgewerkt.id },
        reden: reden || 'Скасовано власником / Geannuleerd door eigenaar',
        details: { ruimte: lade.ruimte, klantId: bijgewerkt.klantId, agendaUid: bijgewerkt.agendaUid },
        service: 'hub',
      });
    } else {
      await integ.journaal({
        actie: 'owner.afspraak.bevestigd',
        actor: actorId,
        eigenaar: lade.userId,
        resultaat: 'success',
        doel: { soort: 'afspraak', id: bijgewerkt.id },
        details: { ruimte: lade.ruimte, klantId: bijgewerkt.klantId, agendaUid: bijgewerkt.agendaUid },
        service: 'hub',
      });
    }
    return json({ ok: true, boeking: bijgewerkt });
  };

  return {
    'POST /api/owner/afspraak/overzicht': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'overzicht', false);
      if ('fout' in r) return r.fout;
      return json(await lijstProfielenEnBoekingen(r.lade));
    }],

    'GET /api/owner/afspraak/profielen': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'profielen-lees', false);
      if ('fout' in r) return r.fout;
      const profielen = await opslag.lijstProfielen(r.lade);
      return json({ ok: true, ruimte: r.lade.ruimte, profielen: profielen.map((p) => ({ ...p, koppeling: bouwAfspraakSiteBouwerKoppeling(p) })) });
    }],

    'POST /api/owner/afspraak/profielen': [async (ctx: Ctx) => {
      // Якщо тіло містить `titel` — створюємо/оновлюємо профіль; інакше повертаємо список профілів.
      const heeftMutatie = Boolean(bObj(ctx.body).titel || bObj(ctx.body).slug);
      const r = await toegang(ctx, 'profielen', heeftMutatie);
      if ('fout' in r) return r.fout;
      if (!heeftMutatie) {
        const profielen = await opslag.lijstProfielen(r.lade);
        return json({ ok: true, ruimte: r.lade.ruimte, profielen: profielen.map((p) => ({ ...p, koppeling: bouwAfspraakSiteBouwerKoppeling(p) })) });
      }
      const parsed = normaliseerProfielInvoer(r.body);
      if (!parsed.ok) return json({ ok: false, error: parsed.fout }, 400);
      try {
        const profiel = await opslag.bewaarProfiel(r.lade, parsed.data);
        await integ.journaal({
          actie: 'owner.afspraak.profiel.opgeslagen',
          actor: r.auth.user.id,
          eigenaar: r.lade.userId,
          resultaat: 'success',
          doel: { soort: 'afspraak_profiel', id: profiel.id, naam: profiel.slug },
          details: { ruimte: r.lade.ruimte, slug: profiel.slug, duurMinuten: profiel.duurMinuten },
          service: 'hub',
        });
        return json({ ok: true, profiel: { ...profiel, koppeling: bouwAfspraakSiteBouwerKoppeling(profiel) } });
      } catch (err) {
        if (err instanceof AfspraakFout) return json({ ok: false, error: err.code }, err.status);
        throw err;
      }
    }],

    'POST /api/owner/afspraak/profielen/verwijderen': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'profiel-verwijder', true);
      if ('fout' in r) return r.fout;
      const id = kort(r.body.id, 80);
      const gewist = await opslag.verwijderProfiel(r.lade, id);
      if (!gewist) return json({ ok: false, error: 'AFSPRAAK_PROFIEL_NIET_GEVONDEN' }, 404);
      await integ.journaal({
        actie: 'owner.afspraak.profiel.verwijderd',
        actor: r.auth.user.id,
        eigenaar: r.lade.userId,
        resultaat: 'success',
        doel: { soort: 'afspraak_profiel', id },
        details: { ruimte: r.lade.ruimte },
        service: 'hub',
      });
      return json({ ok: true });
    }],

    'GET /api/owner/afspraak/boekingen': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'boekingen-lees', false);
      if ('fout' in r) return r.fout;
      const q = ctx.query || {};
      const boekingen = await opslag.lijstBoekingen(r.lade, {
        profielId: kort(q.profielId, 80) || undefined,
        status: kort(q.status, 40) || undefined,
        agendaUid: kort(q.agendaUid, 300) || undefined,
      });
      return json({ ok: true, ruimte: r.lade.ruimte, boekingen });
    }],

    'POST /api/owner/afspraak/boekingen': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'boekingen', false);
      if ('fout' in r) return r.fout;
      const boekingen = await opslag.lijstBoekingen(r.lade, {
        profielId: kort(r.body.profielId, 80) || undefined,
        status: kort(r.body.status, 40) || undefined,
        agendaUid: kort(r.body.agendaUid, 300) || undefined,
      });
      return json({ ok: true, ruimte: r.lade.ruimte, boekingen });
    }],

    'POST /api/owner/afspraak/boekingen/bevestigen': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'bevestig', true);
      if ('fout' in r) return r.fout;
      return updateBoekingStatus(r.lade, r.auth.user.id, kort(r.body.id, 80), 'bevestigd');
    }],

    'POST /api/owner/afspraak/boekingen/annuleren': [async (ctx: Ctx) => {
      const r = await toegang(ctx, 'annuleer', true);
      if ('fout' in r) return r.fout;
      return updateBoekingStatus(r.lade, r.auth.user.id, kort(r.body.id, 80), 'geannuleerd', kort(r.body.reden, 300));
    }],
  };
}

export function createAfspraakVitrineRoutes(deps: Pick<AfspraakRouteDeps, 'vlagPubliekAan' | 'opslag' | 'integraties' | 'rateLimitFn'>) {
  const opslag = deps.opslag ?? actieveOpslag;
  const integ = { ...actieveIntegraties, ...(deps.integraties ?? {}) };
  const rlFn = deps.rateLimitFn ?? rateLimit;

  return {
    'GET /afspraak/:slug': [async (ctx: Ctx) => {
      const ant = await behandelPubliekeAfspraakPagina(ctx.params.slug || '', ctx.query?.datum, {
        vlagPubliekAan: deps.vlagPubliekAan,
        opslag,
      });
      return { statusCode: ant.statusCode, headers: ant.headers, body: ant.body };
    }],

    'GET /api/vitrine/afspraak/slots': [async (ctx: Ctx) => {
      return behandelPubliekeAfspraakSlots(
        { slug: ctx.query?.slug, datum: ctx.query?.datum },
        { vlagPubliekAan: deps.vlagPubliekAan, opslag },
      );
    }],

    'POST /api/vitrine/afspraak/slots': [async (ctx: Ctx) => {
      const body = bObj(ctx.body);
      return behandelPubliekeAfspraakSlots(
        { slug: kort(body.slug, 48), datum: kort(body.datum, 20) },
        { vlagPubliekAan: deps.vlagPubliekAan, opslag },
      );
    }],

    'POST /api/vitrine/afspraak/boek': [async (ctx: Ctx) => {
      return behandelPubliekAfspraakBoek(ctx, {
        vlagPubliekAan: deps.vlagPubliekAan,
        opslag,
        integraties: integ,
        rateLimitFn: rlFn,
      });
    }],
  };
}

export function createAfspraakBoekingRoutes(deps: AfspraakRouteDeps) {
  return {
    ...createAfspraakOwnerRoutes(deps),
    ...createAfspraakVitrineRoutes(deps),
  };
}
