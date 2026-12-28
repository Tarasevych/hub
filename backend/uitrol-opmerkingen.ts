// Адміністративний чат коментарів випусків оновлення сервера (UITROL-006, R1–R14, міграція 0382).
// Administratieve bespreking bij uitrollen (UITROL-006, R1–R14, migratie 0382):
//   - R7: пошук у межах одного випуску та впоперек усіх випусків;
//   - R8: повна історія попередніх версій тексту та підписаний SHA-256 запис прочитання;
//   - R9: ефемерний стан присутності й набору тексту (у пам’яті) та синхронізація чернеток між пристроями;
//   - R10: ковзне обмеження частоти, сповільнений режим гілки, приглушення учасника та позначка на модерацію;
//   - R11 + R12: контроль SLA критичних коментарів, ескалація moderator → admin → owner та сповіщення сайту;
//   - R13: вибірковий експорт історії за датою, учасником і тоном.

import { createHash, randomUUID } from 'node:crypto';
import { auditToevoegen } from '../server/platform/audit';
import { getPool, poolUrl } from '../server/platform/pg';
import { slaGebeurtenisOp } from './meldingen-ecosysteem';
import { defaultChatDeps } from './connectors-chat';
import { AI_AANBIEDERS, type AiAanbiederId } from '../shared/ai-aanbieders';
import {
  berekenSlaEnEscalatie,
  bouwCanoniekeLeesbewijsString,
  evalueerFrequentieLimiet,
  evalueerVertraagdeModus,
  filterOpmerkingenZoekopdracht,
  STANDAARD_SLA_DREMPEL_MS,
  vindVermeldingenInTekst,
  type EscalatieRol,
  type OndertekendLeesBewijs,
  type UitrolAanwezigheid,
  type UitrolBijlage,
  type UitrolDiscussieInstellingen,
  type UitrolOpmerking,
  type UitrolOpmerkingGelezen,
  type UitrolOpmerkingReactie,
  type UitrolOpmerkingVersie,
  type UitrolRol,
  type UitrolTakenlijst,
  type UitrolToon,
  type UitrolVerkennenArtefact,
} from '../shared/uitrol-opmerkingen';
import { meld } from './melder';
import { zuiverTekstVoorExtern } from './vertaal-adapters';

export class UitrolOpmerkingFout extends Error {
  constructor(
    public code: string,
    public status = 400,
    public extra?: Record<string, unknown>,
  ) {
    super(code);
  }
}

function fout(code: string, status = 400, extra?: Record<string, unknown>): never {
  throw new UitrolOpmerkingFout(code, status, extra);
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TONEN: readonly UitrolToon[] = ['note', 'ok', 'warn', 'danger', 'idea'];
const ROLLEN: readonly UitrolRol[] = ['owner', 'admin', 'moderator', 'user'];
const VERTRAAGD_OPTIES = [0, 10, 30, 60, 120] as const;

const schoon = (v: unknown, max: number) =>
  String(v ?? '')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .trim()
    .slice(0, max);

const sys = () => getPool('systeem');

export type OpmerkingActeur = {
  id: string;
  email?: string;
  naam?: string;
  rol?: UitrolRol;
};

// Ефемерний стан присутності, набору тексту та ковзних лімітів частоти (не записується в історію повідомлень).
const aanwezigheidGeheugen = new Map<string, UitrolAanwezigheid>();
const berichtFrequentieMap = new Map<string, number[]>();
const reactieFrequentieMap = new Map<string, number[]>();
const laatsteBerichtPerDiscussie = new Map<string, number>();

// Резервне сховище в пам’яті для середовищ модульних випробувань без підключеної PostgreSQL.
const geheugenOpmerkingen = new Map<string, UitrolOpmerking>();
const geheugenVersies = new Map<string, UitrolOpmerkingVersie[]>();
const geheugenGeheimWaarden = new Map<string, string>();
const geheugenDiscussies = new Map<string, UitrolDiscussieInstellingen & { concepten: Record<string, string> }>();
const geheugenVerkennen = new Map<string, UitrolVerkennenArtefact>();
let geheugenVerkennenGeinitialiseerd = false;

async function markeerVerkennenSeedVoltooid(): Promise<void> {
  if (!poolUrl('systeem')) {
    geheugenVerkennenGeinitialiseerd = true;
    return;
  }
  await sys()
    .query(
      `INSERT INTO app.records (tbl, id, data)
       VALUES ('uitrol_verkennen_beheer_v1', 'seed-status', $1::jsonb)
       ON CONFLICT (tbl, id) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`,
      [JSON.stringify({ seedVoltooid: true, bijgewerktOp: new Date().toISOString() })],
    )
    .catch(() => undefined);
}

async function isVerkennenSeedVoltooid(): Promise<boolean> {
  if (!poolUrl('systeem')) return geheugenVerkennenGeinitialiseerd;
  try {
    const { rows } = await sys().query(
      `SELECT data FROM app.records WHERE tbl = 'uitrol_verkennen_beheer_v1' AND id = 'seed-status' LIMIT 1`,
    );
    return Boolean(rows[0]?.data?.seedVoltooid);
  } catch {
    return false;
  }
}

async function opmerkingBelMelden(invoer: {
  userId: string;
  externeSleutel: string;
  bron: string;
  soort: 'uitrol.opmerking' | 'uitrol.opmerking.vermelding' | 'uitrol.opmerking.escalatie';
  ernst: 'info' | 'hoog' | 'warning' | 'kritiek';
  titel: string;
  bericht: string;
  uitrolSleutel: string;
  opmerkingId: string;
  versie?: string;
  meta?: Record<string, unknown>;
}): Promise<void> {
  if (!poolUrl('systeem') && !poolUrl('app')) return;
  if (!invoer.userId) return;
  try {
    const link = `https://admin.tarasevych.com/updates?uitrol=${encodeURIComponent(invoer.uitrolSleutel)}&opmerking=${encodeURIComponent(invoer.opmerkingId)}`;
    await slaGebeurtenisOp(
      { userId: invoer.userId, ruimte: 'technisch' },
      {
        externeSleutel: invoer.externeSleutel,
        kanaal: 'systeem',
        subdomein: 'admin',
        bron: invoer.bron,
        soort: invoer.soort,
        ernst: invoer.ernst,
        titel: invoer.titel,
        bericht: invoer.bericht,
        contextLabel: `Оновлення · ${invoer.versie || invoer.uitrolSleutel}`,
        link,
        meta: {
          uitrolSleutel: invoer.uitrolSleutel,
          versie: invoer.versie || '',
          opmerkingId: invoer.opmerkingId,
          ...(invoer.meta || {}),
        },
      },
    );
  } catch (err) {
    console.warn('[uitrol-opmerkingen] slaGebeurtenisOp waarschuwing:', (err as Error).message);
  }
}

function normaliseerRijkeStaat(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  try {
    const json = JSON.stringify(raw);
    if (!json || json.length > 96_000) return {};
    return JSON.parse(json) as Record<string, unknown>;
  } catch {
    return {};
  }
}

async function heeftRijkeStaatKolom(): Promise<boolean> {
  if (!poolUrl('systeem')) return false;
  try {
    const { rows } = await sys().query(
      `SELECT 1 FROM information_schema.columns WHERE table_schema = 'app' AND table_name = 'uitrol_opmerkingen' AND column_name = 'rijke_staat'`,
    );
    return Boolean(rows[0]);
  } catch {
    return false;
  }
}

async function heeftVerkennenTabel(): Promise<boolean> {
  if (!poolUrl('systeem')) return false;
  try {
    const { rows } = await sys().query(`SELECT to_regclass('app.uitrol_verkennen_artefacten') AS tbl`);
    return Boolean(rows[0]?.tbl);
  } catch {
    return false;
  }
}

async function heeftPgTabel(): Promise<boolean> {
  if (!poolUrl('systeem')) return false;
  try {
    const { rows } = await sys().query(`SELECT to_regclass('app.uitrol_opmerkingen') AS tbl`);
    return Boolean(rows[0]?.tbl);
  } catch {
    return false;
  }
}

async function auditeer(
  acteurId: string,
  actie: string,
  details: Record<string, unknown>,
): Promise<void> {
  await auditToevoegen({
    ownerId: acteurId,
    actorId: acteurId,
    action: actie,
    type: 'beveiliging',
    result: 'ok',
    details,
    service: 'admin',
  }).catch(() => undefined);
}

function maskeerGeheimeBijlagen(
  opmerkingId: string,
  bijlagen: readonly UitrolBijlage[],
): UitrolBijlage[] {
  return bijlagen.map((b) => {
    if (b.soort !== 'geheim') return b;
    const ruwe = String(b.inhoud ?? '');
    if (ruwe && !ruwe.includes('••••')) {
      geheugenGeheimWaarden.set(`${opmerkingId}:${b.id}`, ruwe);
    }
    const voorv = ruwe.length > 8 ? `${ruwe.slice(0, 4)}••••••${ruwe.slice(-3)}` : '••••••••';
    return {
      ...b,
      inhoud: voorv,
      gemaskeerd: true,
    };
  });
}

function normaliseerBijlagen(raw: unknown): UitrolBijlage[] {
  if (!Array.isArray(raw)) return [];
  const uit: UitrolBijlage[] = [];
  for (const item of raw.slice(0, 12)) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    const soortRaw = String(r.soort ?? 'bestand');
    const soort: UitrolBijlage['soort'] = (
      ['bestand', 'afbeelding', 'code', 'geheim', 'koppeling'] as const
    ).includes(soortRaw as UitrolBijlage['soort'])
      ? (soortRaw as UitrolBijlage['soort'])
      : 'bestand';
    uit.push({
      id: schoon(r.id || randomUUID(), 64),
      naam: schoon(r.naam || 'bijlage', 180) || 'bijlage',
      soort,
      omvangTekst: schoon(r.omvangTekst, 48) || undefined,
      inhoud: schoon(r.inhoud, 6000) || undefined,
      gemaskeerd: soort === 'geheim' ? true : Boolean(r.gemaskeerd),
    });
  }
  return uit;
}

function normaliseerTakenlijst(raw: unknown): UitrolTakenlijst | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const titel = schoon(r.titel, 180);
  const puntenRaw = Array.isArray(r.punten) ? r.punten : [];
  if (!titel && puntenRaw.length === 0) return null;
  return {
    titel: titel || 'Перелік завдань випуску',
    punten: puntenRaw.slice(0, 30).map((p, idx) => {
      const pr = (p && typeof p === 'object' ? p : {}) as Record<string, unknown>;
      return {
        id: schoon(pr.id || `pt-${idx + 1}`, 48),
        tekst: schoon(pr.tekst, 300) || `Завдання ${idx + 1}`,
        klaar: Boolean(pr.klaar),
        doorNaam: schoon(pr.doorNaam, 120) || undefined,
        tijdcodeSec:
          typeof pr.tijdcodeSec === 'number' && Number.isFinite(pr.tijdcodeSec)
            ? Math.max(0, Math.trunc(pr.tijdcodeSec))
            : undefined,
      };
    }),
  };
}

function standaardInstellingen(uitrolSleutel: string): UitrolDiscussieInstellingen & { concepten: Record<string, string> } {
  return {
    uitrolSleutel,
    vertraagdSeconden: 0,
    gedempteDeelnemers: [],
    kopieerBeveiligd: false,
    concepten: {},
  };
}

async function laadDiscussieInstellingen(
  uitrolSleutel: string,
): Promise<UitrolDiscussieInstellingen & { concepten: Record<string, string> }> {
  if (await heeftPgTabel()) {
    const { rows } = await sys().query(
      `SELECT vertraagd_seconden, gedempte_deelnemers, kopieer_beveiligd, concepten
         FROM app.uitrol_discussie_instellingen
        WHERE uitrol_sleutel = $1`,
      [uitrolSleutel],
    );
    if (rows[0]) {
      const r = rows[0];
      const vSec = Number(r.vertraagd_seconden || 0);
      return {
        uitrolSleutel,
        vertraagdSeconden: (VERTRAAGD_OPTIES as readonly number[]).includes(vSec)
          ? (vSec as UitrolDiscussieInstellingen['vertraagdSeconden'])
          : 0,
        gedempteDeelnemers: Array.isArray(r.gedempte_deelnemers)
          ? r.gedempte_deelnemers.map((x: unknown) => String(x))
          : [],
        kopieerBeveiligd: Boolean(r.kopieer_beveiligd),
        concepten:
          r.concepten && typeof r.concepten === 'object' && !Array.isArray(r.concepten)
            ? (r.concepten as Record<string, string>)
            : {},
      };
    }
  }
  return geheugenDiscussies.get(uitrolSleutel) ?? standaardInstellingen(uitrolSleutel);
}

async function bewaarDiscussieInstellingen(
  inst: UitrolDiscussieInstellingen & { concepten: Record<string, string> },
): Promise<void> {
  geheugenDiscussies.set(inst.uitrolSleutel, inst);
  if (await heeftPgTabel()) {
    await sys().query(
      `INSERT INTO app.uitrol_discussie_instellingen
        (uitrol_sleutel, vertraagd_seconden, gedempte_deelnemers, kopieer_beveiligd, concepten, bijgewerkt_op)
       VALUES ($1, $2, $3::jsonb, $4, $5::jsonb, now())
       ON CONFLICT (uitrol_sleutel) DO UPDATE
          SET vertraagd_seconden = EXCLUDED.vertraagd_seconden,
              gedempte_deelnemers = EXCLUDED.gedempte_deelnemers,
              kopieer_beveiligd = EXCLUDED.kopieer_beveiligd,
              concepten = EXCLUDED.concepten,
              bijgewerkt_op = now()`,
      [
        inst.uitrolSleutel,
        inst.vertraagdSeconden,
        JSON.stringify(inst.gedempteDeelnemers),
        inst.kopieerBeveiligd,
        JSON.stringify(inst.concepten),
      ],
    );
  }
}

async function stuurOpmerkingPlaatsingsMeldingen(invoer: {
  id: string;
  uitrolSleutel: string;
  versie: string;
  auteurId: string;
  auteurNaam: string;
  toon: UitrolToon;
  tekst: string;
}): Promise<void> {
  const vermeldingen = vindVermeldingenInTekst(invoer.tekst);
  const labelVersie = invoer.versie || invoer.uitrolSleutel;
  const opmerkingDeepLink = `https://admin.tarasevych.com/updates?uitrol=${encodeURIComponent(invoer.uitrolSleutel)}&opmerking=${encodeURIComponent(invoer.id)}`;
  const heeftVermelding = vermeldingen.heeftGroep || vermeldingen.termen.length > 0;
  if (invoer.toon === 'danger') {
    await meld(
      invoer.auteurId,
      'uitrol.mislukt',
      `Критичний коментар до випуску ${labelVersie} / Kritieke opmerking bij uitgave ${labelVersie}`,
      `${invoer.auteurNaam}: ${invoer.tekst.slice(0, 140)}`,
      opmerkingDeepLink,
    ).catch(() => undefined);
  } else if (heeftVermelding) {
    await meld(
      invoer.auteurId,
      'uitrol',
      `Нова згадка в обговоренні випуску ${labelVersie} / Nieuwe vermelding in uitgave ${labelVersie}`,
      `${invoer.auteurNaam}: ${invoer.tekst.slice(0, 140)}`,
      opmerkingDeepLink,
    ).catch(() => undefined);
  }
  await opmerkingBelMelden({
    userId: invoer.auteurId,
    externeSleutel: `uitrol:opmerking:${invoer.id}`,
    bron: invoer.toon === 'danger' ? 'uitrol.opmerking.kritiek' : heeftVermelding ? 'uitrol.opmerking.vermelding' : 'uitrol.opmerking',
    soort: heeftVermelding ? 'uitrol.opmerking.vermelding' : 'uitrol.opmerking',
    ernst: invoer.toon === 'danger' ? 'kritiek' : heeftVermelding ? 'hoog' : 'info',
    titel:
      invoer.toon === 'danger'
        ? `Критичний коментар до випуску ${labelVersie} / Kritieke opmerking bij uitgave ${labelVersie}`
        : heeftVermelding
          ? `Згадка @ в обговоренні випуску ${labelVersie} / Vermelding in uitgave ${labelVersie}`
          : `Новий коментар до випуску ${labelVersie} / Nieuwe opmerking bij uitgave ${labelVersie}`,
    bericht: `${invoer.auteurNaam}: ${invoer.tekst.slice(0, 180)}`,
    uitrolSleutel: invoer.uitrolSleutel,
    opmerkingId: invoer.id,
    versie: invoer.versie,
    meta: { toon: invoer.toon, heeftVermelding, vermeldingen: vermeldingen.termen },
  });
}

/** Автоматично доставляє заплановані коментарі, час яких настав, та надсилає сповіщення в центр сповіщень сайту. */
export async function verwerkGeplandeUitrolOpmerkingen(): Promise<number> {
  if (await heeftPgTabel()) {
    const { rows } = await sys().query(
      `UPDATE app.uitrol_opmerkingen
          SET geplaatst_op = gepland_voor, gepland_voor = NULL
        WHERE gepland_voor IS NOT NULL AND gepland_voor <= now()
        RETURNING id, uitrol_sleutel, versie, auteur_id, auteur_naam, toon, tekst, verwijderd_op`,
    );
    for (const r of rows) {
      if (r.verwijderd_op) continue;
      const toon = (TONEN.includes(r.toon as UitrolToon) ? r.toon : 'note') as UitrolToon;
      await stuurOpmerkingPlaatsingsMeldingen({
        id: String(r.id),
        uitrolSleutel: String(r.uitrol_sleutel || ''),
        versie: String(r.versie || ''),
        auteurId: String(r.auteur_id || ''),
        auteurNaam: String(r.auteur_naam || 'Власник'),
        toon,
        tekst: String(r.tekst || ''),
      }).catch(() => undefined);
    }
    return rows.length;
  }

  const nuMs = Date.now();
  const afgeleverd: UitrolOpmerking[] = [];
  for (const c of geheugenOpmerkingen.values()) {
    if (c.geplandVoor && Date.parse(c.geplandVoor) <= nuMs) {
      const bij: UitrolOpmerking = { ...c, geplaatstOp: c.geplandVoor, geplandVoor: null };
      geheugenOpmerkingen.set(c.id, bij);
      if (!bij.verwijderdOp) afgeleverd.push(bij);
    }
  }
  for (const c of afgeleverd) {
    await stuurOpmerkingPlaatsingsMeldingen({
      id: c.id,
      uitrolSleutel: c.uitrolSleutel,
      versie: c.versie,
      auteurId: c.auteurId,
      auteurNaam: c.auteurNaam || 'Власник',
      toon: c.toon,
      tekst: c.tekst,
    }).catch(() => undefined);
  }
  return afgeleverd.length;
}

async function laadOpmerkingenUitOpslag(uitrolSleutel?: string): Promise<UitrolOpmerking[]> {
  const nuIso = new Date().toISOString();
  await verwerkGeplandeUitrolOpmerkingen().catch(() => undefined);
  if (await heeftPgTabel()) {
    const params: unknown[] = [];
    const waar = uitrolSleutel ? `WHERE o.uitrol_sleutel = $1` : '';
    if (uitrolSleutel) params.push(uitrolSleutel);
    const { rows } = await sys().query(
      `SELECT o.*,
              COALESCE((SELECT count(*)::int FROM app.uitrol_opmerking_versies v WHERE v.opmerking_id = o.id), 0) AS versies_aantal,
              COALESCE((
                SELECT jsonb_agg(jsonb_build_object(
                  'gebruikerId', r.gebruiker_id,
                  'gebruikerNaam', r.gebruiker_naam,
                  'emoji', r.emoji,
                  'aangemaaktOp', r.aangemaakt_op
                ) ORDER BY r.aangemaakt_op ASC)
                FROM app.uitrol_opmerking_reacties r WHERE r.opmerking_id = o.id
              ), '[]'::jsonb) AS reacties_json,
              COALESCE((
                SELECT jsonb_agg(jsonb_build_object(
                  'gebruikerId', g.gebruiker_id,
                  'gebruikerNaam', g.gebruiker_naam,
                  'gebruikerRol', g.gebruiker_rol,
                  'gelezenOp', g.gelezen_op
                ) ORDER BY g.gelezen_op ASC)
                FROM app.uitrol_opmerking_gelezen g WHERE g.opmerking_id = o.id
              ), '[]'::jsonb) AS gelezen_json
         FROM app.uitrol_opmerkingen o
         ${waar}
        ORDER BY o.geplaatst_op ASC`,
      params,
    );
    return rows.map((r: Record<string, unknown>) => {
      const id = String(r.id);
      const ruweBijlagen = normaliseerBijlagen(r.bijlagen);
      return {
        id,
        uitrolSleutel: String(r.uitrol_sleutel),
        versie: String(r.versie || ''),
        auteurId: String(r.auteur_id),
        auteurNaam: String(r.auteur_naam || ''),
        auteurRol: (ROLLEN.includes(r.auteur_rol as UitrolRol) ? r.auteur_rol : 'owner') as UitrolRol,
        toon: (TONEN.includes(r.toon as UitrolToon) ? r.toon : 'note') as UitrolToon,
        tekst: r.verwijderd_op ? '' : String(r.tekst || ''),
        antwoordOpId: r.antwoord_op_id ? String(r.antwoord_op_id) : null,
        citaatTekst: String(r.citaat_tekst || ''),
        bijlagen: r.verwijderd_op ? [] : maskeerGeheimeBijlagen(id, ruweBijlagen),
        takenlijst: r.verwijderd_op ? null : normaliseerTakenlijst(r.takenlijst),
        vastgezet: Boolean(r.vastgezet),
        geplandVoor: r.gepland_voor ? new Date(r.gepland_voor as string).toISOString() : null,
        geplaatstOp: r.geplaatst_op ? new Date(r.geplaatst_op as string).toISOString() : nuIso,
        bewerktOp: r.bewerkt_op ? new Date(r.bewerkt_op as string).toISOString() : null,
        verwijderdOp: r.verwijderd_op ? new Date(r.verwijderd_op as string).toISOString() : null,
        verwijderdDoor: r.verwijderd_door ? String(r.verwijderd_door) : null,
        moderatieVlag: Boolean(r.moderatie_vlag),
        moderatieDoor: r.moderatie_door ? String(r.moderatie_door) : null,
        slaAfgehandeldDoor: r.sla_afgehandeld_door ? String(r.sla_afgehandeld_door) : null,
        slaAfgehandeldOp: r.sla_afgehandeld_op ? new Date(r.sla_afgehandeld_op as string).toISOString() : null,
        escalatieRol: (r.escalatie_rol as EscalatieRol | null) || null,
        escalatieOp: r.escalatie_op ? new Date(r.escalatie_op as string).toISOString() : null,
        versiesAantal: Number(r.versies_aantal || 0),
        reacties: Array.isArray(r.reacties_json) ? (r.reacties_json as UitrolOpmerkingReactie[]) : [],
        gelezenDoor: Array.isArray(r.gelezen_json) ? (r.gelezen_json as UitrolOpmerkingGelezen[]) : [],
        rijkeStaat: r.verwijderd_op ? {} : normaliseerRijkeStaat(r.rijke_staat),
      };
    });
  }

  const lijst = [...geheugenOpmerkingen.values()]
    .filter((c) => !uitrolSleutel || c.uitrolSleutel === uitrolSleutel)
    .sort((a, b) => Date.parse(a.geplaatstOp) - Date.parse(b.geplaatstOp));

  return lijst.map((c) => ({
    ...c,
    tekst: c.verwijderdOp ? '' : c.tekst,
    bijlagen: c.verwijderdOp ? [] : maskeerGeheimeBijlagen(c.id, c.bijlagen),
  }));
}

function actieveAanwezigheidLijst(uitrolSleutel: string, nuMs = Date.now()): UitrolAanwezigheid[] {
  const uit: UitrolAanwezigheid[] = [];
  for (const [k, rec] of aanwezigheidGeheugen.entries()) {
    if (nuMs - rec.laatstGezienMs > 120_000) {
      aanwezigheidGeheugen.delete(k);
      continue;
    }
    const aanHetTypen = rec.aanHetTypen && rec.uitrolSleutel === uitrolSleutel && nuMs - rec.laatstGezienMs <= 4500;
    uit.push({
      ...rec,
      aanHetTypen,
      online: nuMs - rec.laatstGezienMs <= 90_000,
    });
  }
  return uit;
}

/** POST /api/owner/uitrol/opmerkingen/lijst */
export async function opmerkingenLijst(acteur: OpmerkingActeur, invoer: Record<string, unknown>) {
  const uitrolSleutel = schoon(invoer.uitrolSleutel, 120);
  if (!uitrolSleutel) fout('SLEUTEL_VEREIST', 400);
  const [opmerkingen, inst] = await Promise.all([
    laadOpmerkingenUitOpslag(uitrolSleutel),
    laadDiscussieInstellingen(uitrolSleutel),
  ]);
  const zichtbareOpmerkingen = opmerkingen.filter((c) => !c.geplandVoor || c.auteurId === acteur.id);
  return {
    uitrolSleutel,
    opmerkingen: zichtbareOpmerkingen,
    instellingen: {
      uitrolSleutel,
      vertraagdSeconden: inst.vertraagdSeconden,
      gedempteDeelnemers: inst.gedempteDeelnemers,
      kopieerBeveiligd: inst.kopieerBeveiligd,
    },
    concept: inst.concepten[acteur.id] || '',
    aanwezigheid: actieveAanwezigheidLijst(uitrolSleutel),
  };
}

/** R7: POST /api/owner/uitrol/opmerkingen/zoeken */
export async function opmerkingenZoeken(invoer: Record<string, unknown>) {
  const bereik = invoer.bereik === 'alle' ? 'alle' : 'huidig';
  const huidigeSleutel = schoon(invoer.uitrolSleutel, 120);
  const bronLijst = await laadOpmerkingenUitOpslag(bereik === 'huidig' && huidigeSleutel ? huidigeSleutel : undefined);
  const resultaten = filterOpmerkingenZoekopdracht(
    bronLijst.filter((c) => !c.geplandVoor),
    {
      zoekterm: schoon(invoer.zoekterm, 160),
      bereik,
      huidigeSleutel,
      auteurId: schoon(invoer.auteurId, 80) || 'alle',
      toon: TONEN.includes(invoer.toon as UitrolToon) ? (invoer.toon as UitrolToon) : 'alle',
      vanDatum: schoon(invoer.vanDatum, 20),
      totDatum: schoon(invoer.totDatum, 20),
    },
  );
  return {
    bereik,
    totaal: resultaten.length,
    resultaten: resultaten.slice(0, 100),
  };
}

/** R1 / R10 / R12: POST /api/owner/uitrol/opmerkingen/plaatsen */
export async function opmerkingPlaatsen(acteur: OpmerkingActeur, invoer: Record<string, unknown>) {
  const uitrolSleutel = schoon(invoer.uitrolSleutel, 120);
  if (!uitrolSleutel) fout('SLEUTEL_VEREIST', 400);
  const versie = schoon(invoer.versie, 64);
  const tekstVal = schoon(invoer.tekst, 12000);
  const bijlagen = normaliseerBijlagen(invoer.bijlagen);
  const takenlijst = normaliseerTakenlijst(invoer.takenlijst);
  if (!tekstVal && bijlagen.length === 0 && !takenlijst) fout('TEKST_LEEG', 400);

  const rol: UitrolRol = ROLLEN.includes(acteur.rol as UitrolRol) ? (acteur.rol as UitrolRol) : 'owner';
  const toon: UitrolToon = TONEN.includes(invoer.toon as UitrolToon) ? (invoer.toon as UitrolToon) : 'note';
  const inst = await laadDiscussieInstellingen(uitrolSleutel);

  if (inst.gedempteDeelnemers.includes(acteur.id)) {
    fout('DEELNEMER_GEDEMPT', 403);
  }

  const nuMs = Date.now();
  const vertraagdSleutel = `${uitrolSleutel}:${acteur.id}`;
  const vertraagdCheck = evalueerVertraagdeModus(
    laatsteBerichtPerDiscussie.get(vertraagdSleutel),
    nuMs,
    inst.vertraagdSeconden,
    rol,
  );
  if (!vertraagdCheck.toegestaan) {
    fout('VERTRAAGDE_MODUS_ACTIEF', 429, { wachtSeconden: vertraagdCheck.wachtSeconden });
  }

  const freqCheck = evalueerFrequentieLimiet(berichtFrequentieMap.get(acteur.id) ?? [], nuMs);
  if (!freqCheck.toegestaan) {
    fout('FREQUENTIE_BEGRENSD', 429, { wachtSeconden: freqCheck.wachtSeconden });
  }
  berichtFrequentieMap.set(acteur.id, freqCheck.nieuweStempels);
  laatsteBerichtPerDiscussie.set(vertraagdSleutel, nuMs);

  const geplandRaw = schoon(invoer.geplandVoor, 40);
  const geplandMs = geplandRaw ? Date.parse(geplandRaw) : 0;
  const geplandVoor = geplandMs > nuMs + 5000 ? new Date(geplandMs).toISOString() : null;

  const id = randomUUID();
  const auteurNaam = schoon(acteur.naam || acteur.email || 'Власник', 160);
  const antwoordOpId = UUID_RE.test(String(invoer.antwoordOpId ?? '')) ? String(invoer.antwoordOpId) : null;
  const citaatTekst = schoon(invoer.citaatTekst, 2000);
  const uiteindelijkeTekst = tekstVal || takenlijst?.titel || bijlagen[0]?.naam || '—';

  for (const b of bijlagen) {
    if (b.soort === 'geheim' && b.inhoud) {
      geheugenGeheimWaarden.set(`${id}:${b.id}`, b.inhoud);
    }
  }

  const rijkeStaat = normaliseerRijkeStaat(invoer.rijkeStaat);
  const nuIso = new Date(nuMs).toISOString();
  if (await heeftPgTabel()) {
    if (await heeftRijkeStaatKolom()) {
      await sys().query(
        `INSERT INTO app.uitrol_opmerkingen
          (id, uitrol_sleutel, versie, auteur_id, auteur_naam, auteur_rol, toon, tekst, antwoord_op_id, citaat_tekst, bijlagen, takenlijst, rijke_staat, gepland_voor, geplaatst_op)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12::jsonb, $13::jsonb, $14, $15)`,
        [
          id,
          uitrolSleutel,
          versie,
          acteur.id,
          auteurNaam,
          rol,
          toon,
          uiteindelijkeTekst,
          antwoordOpId,
          citaatTekst,
          JSON.stringify(maskeerGeheimeBijlagen(id, bijlagen)),
          takenlijst ? JSON.stringify(takenlijst) : null,
          JSON.stringify(rijkeStaat),
          geplandVoor,
          nuIso,
        ],
      );
    } else {
      await sys().query(
        `INSERT INTO app.uitrol_opmerkingen
          (id, uitrol_sleutel, versie, auteur_id, auteur_naam, auteur_rol, toon, tekst, antwoord_op_id, citaat_tekst, bijlagen, takenlijst, gepland_voor, geplaatst_op)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12::jsonb, $13, $14)`,
        [
          id,
          uitrolSleutel,
          versie,
          acteur.id,
          auteurNaam,
          rol,
          toon,
          uiteindelijkeTekst,
          antwoordOpId,
          citaatTekst,
          JSON.stringify(maskeerGeheimeBijlagen(id, bijlagen)),
          takenlijst ? JSON.stringify(takenlijst) : null,
          geplandVoor,
          nuIso,
        ],
      );
    }
    await sys().query(
      `INSERT INTO app.uitrol_opmerking_gelezen (opmerking_id, gebruiker_id, gebruiker_naam, gebruiker_rol, gelezen_op)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT DO NOTHING`,
      [id, acteur.id, auteurNaam, rol, nuIso],
    );
  } else {
    geheugenOpmerkingen.set(id, {
      id,
      uitrolSleutel,
      versie,
      auteurId: acteur.id,
      auteurNaam,
      auteurRol: rol,
      toon,
      tekst: uiteindelijkeTekst,
      antwoordOpId,
      citaatTekst,
      bijlagen: maskeerGeheimeBijlagen(id, bijlagen),
      takenlijst,
      vastgezet: false,
      geplandVoor,
      geplaatstOp: nuIso,
      bewerktOp: null,
      verwijderdOp: null,
      verwijderdDoor: null,
      moderatieVlag: false,
      moderatieDoor: null,
      slaAfgehandeldDoor: null,
      slaAfgehandeldOp: null,
      escalatieRol: null,
      escalatieOp: null,
      versiesAantal: 0,
      reacties: [],
      gelezenDoor: [{ gebruikerId: acteur.id, gebruikerNaam: auteurNaam, gebruikerRol: rol, gelezenOp: nuIso }],
      rijkeStaat,
    });
  }

  // Очищення чернетки після публікації.
  if (inst.concepten[acteur.id]) {
    delete inst.concepten[acteur.id];
    await bewaarDiscussieInstellingen(inst);
  }

  await auditeer(acteur.id, 'owner.uitrol.opmerking.plaatsen', {
    uitrolSleutel,
    versie,
    opmerkingId: id,
    toon,
    gepland: Boolean(geplandVoor),
  });

  // R12: Запис у загальносайтовий центр сповіщень (legacy site_notifications + єдиний дзвіночок slaGebeurtenisOp).
  if (!geplandVoor) {
    await stuurOpmerkingPlaatsingsMeldingen({
      id,
      uitrolSleutel,
      versie,
      auteurId: acteur.id,
      auteurNaam,
      toon,
      tekst: uiteindelijkeTekst,
    });
  }

  const lijst = await laadOpmerkingenUitOpslag(uitrolSleutel);
  return {
    opmerking: lijst.find((x) => x.id === id) || null,
    frequentieWaarschuwing: freqCheck.waarschuwing,
  };
}

/** R8: POST /api/owner/uitrol/opmerkingen/bewerken (із повним збереженням кожної попередньої версії тексту). */
export async function opmerkingBewerken(acteur: OpmerkingActeur, invoer: Record<string, unknown>) {
  const opmerkingId = schoon(invoer.opmerkingId, 64);
  const nieuweTekst = schoon(invoer.tekst, 12000);
  if (!UUID_RE.test(opmerkingId) || !nieuweTekst) fout('ONGELDIGE_INVOER', 400);
  const nieuweToon: UitrolToon | undefined = TONEN.includes(invoer.toon as UitrolToon)
    ? (invoer.toon as UitrolToon)
    : undefined;
  const nuIso = new Date().toISOString();

  if (await heeftPgTabel()) {
    const { rows } = await sys().query(
      `SELECT id, uitrol_sleutel, auteur_id, tekst, toon, verwijderd_op FROM app.uitrol_opmerkingen WHERE id = $1`,
      [opmerkingId],
    );
    const cur = rows[0];
    if (!cur || cur.verwijderd_op) fout('NIET_GEVONDEN', 404);
    if (String(cur.auteur_id) !== acteur.id && acteur.rol !== 'owner') fout('GEEN_TOEGANG', 403);

    const { rows: vRows } = await sys().query(
      `SELECT COALESCE(max(versie_nr), 0)::int + 1 AS volgende FROM app.uitrol_opmerking_versies WHERE opmerking_id = $1`,
      [opmerkingId],
    );
    const volgendeNr = Number(vRows[0]?.volgende || 1);
    await sys().query(
      `INSERT INTO app.uitrol_opmerking_versies (opmerking_id, versie_nr, oude_tekst, oude_toon, bewerkt_door, bewaard_op)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [opmerkingId, volgendeNr, String(cur.tekst), String(cur.toon || 'note'), acteur.id, nuIso],
    );
    await sys().query(
      `UPDATE app.uitrol_opmerkingen
          SET tekst = $2, toon = COALESCE($3, toon), bewerkt_op = $4
        WHERE id = $1`,
      [opmerkingId, nieuweTekst, nieuweToon ?? null, nuIso],
    );
    await auditeer(acteur.id, 'owner.uitrol.opmerking.bewerken', {
      opmerkingId,
      versieNr: volgendeNr,
      uitrolSleutel: String(cur.uitrol_sleutel),
    });
    const lijst = await laadOpmerkingenUitOpslag(String(cur.uitrol_sleutel));
    return { opmerking: lijst.find((x) => x.id === opmerkingId) || null };
  }

  const mem = geheugenOpmerkingen.get(opmerkingId);
  if (!mem || mem.verwijderdOp) fout('NIET_GEVONDEN', 404);
  const hist = geheugenVersies.get(opmerkingId) ?? [];
  hist.push({
    id: randomUUID(),
    versieNr: hist.length + 1,
    oudeTekst: mem.tekst,
    oudeToon: mem.toon,
    bewerktDoor: acteur.id,
    bewaardOp: nuIso,
  });
  geheugenVersies.set(opmerkingId, hist);
  mem.tekst = nieuweTekst;
  if (nieuweToon) mem.toon = nieuweToon;
  mem.bewerktOp = nuIso;
  mem.versiesAantal = hist.length;
  await auditeer(acteur.id, 'owner.uitrol.opmerking.bewerken', {
    opmerkingId,
    versieNr: hist.length,
    uitrolSleutel: mem.uitrolSleutel,
  });
  return { opmerking: { ...mem } };
}

/** R8: POST /api/owner/uitrol/opmerkingen/versies */
export async function opmerkingVersiesLijst(invoer: Record<string, unknown>) {
  const opmerkingId = schoon(invoer.opmerkingId, 64);
  if (!UUID_RE.test(opmerkingId)) fout('ONGELDIGE_ID', 400);

  if (await heeftPgTabel()) {
    const [curRes, verRes] = await Promise.all([
      sys().query(
        `SELECT id, tekst, toon, auteur_naam, geplaatst_op, bewerkt_op FROM app.uitrol_opmerkingen WHERE id = $1`,
        [opmerkingId],
      ),
      sys().query(
        `SELECT id, versie_nr, oude_tekst, oude_toon, bewerkt_door, bewaard_op
           FROM app.uitrol_opmerking_versies
          WHERE opmerking_id = $1
          ORDER BY versie_nr ASC`,
        [opmerkingId],
      ),
    ]);
    if (!curRes.rows[0]) fout('NIET_GEVONDEN', 404);
    const c = curRes.rows[0];
    return {
      opmerkingId,
      vorigeVersies: verRes.rows.map((r: Record<string, unknown>) => ({
        id: String(r.id),
        versieNr: Number(r.versie_nr),
        oudeTekst: String(r.oude_tekst),
        oudeToon: String(r.oude_toon || 'note') as UitrolToon,
        bewerktDoor: String(r.bewerkt_door),
        bewaardOp: new Date(r.bewaard_op as string).toISOString(),
      })),
      huidig: {
        tekst: String(c.tekst || ''),
        toon: String(c.toon || 'note') as UitrolToon,
        auteurNaam: String(c.auteur_naam || ''),
        tijd: c.bewerkt_op
          ? new Date(c.bewerkt_op as string).toISOString()
          : new Date(c.geplaatst_op as string).toISOString(),
      },
    };
  }

  const mem = geheugenOpmerkingen.get(opmerkingId);
  if (!mem) fout('NIET_GEVONDEN', 404);
  return {
    opmerkingId,
    vorigeVersies: geheugenVersies.get(opmerkingId) ?? [],
    huidig: {
      tekst: mem.tekst,
      toon: mem.toon,
      auteurNaam: mem.auteurNaam,
      tijd: mem.bewerktOp || mem.geplaatstOp,
    },
  };
}

/** М’яке видалення з аудит-позначкою (без фізичного стирання запису): POST /api/owner/uitrol/opmerkingen/verwijderen */
export async function opmerkingVerwijderen(acteur: OpmerkingActeur, invoer: Record<string, unknown>) {
  const opmerkingId = schoon(invoer.opmerkingId, 64);
  if (!UUID_RE.test(opmerkingId)) fout('ONGELDIGE_ID', 400);
  const doorNaam = schoon(acteur.naam || acteur.email || 'Власник', 160);
  const nuIso = new Date().toISOString();

  if (await heeftPgTabel()) {
    const { rows } = await sys().query(
      `UPDATE app.uitrol_opmerkingen
          SET verwijderd_op = $2, verwijderd_door = $3, vastgezet = false
        WHERE id = $1 AND verwijderd_op IS NULL
        RETURNING uitrol_sleutel`,
      [opmerkingId, nuIso, doorNaam],
    );
    if (!rows[0]) fout('NIET_GEVONDEN', 404);
    await auditeer(acteur.id, 'owner.uitrol.opmerking.verwijderen', {
      opmerkingId,
      uitrolSleutel: String(rows[0].uitrol_sleutel),
    });
    return { verwijderd: true, opmerkingId, verwijderdOp: nuIso, verwijderdDoor: doorNaam };
  }

  const mem = geheugenOpmerkingen.get(opmerkingId);
  if (!mem) fout('NIET_GEVONDEN', 404);
  mem.verwijderdOp = nuIso;
  mem.verwijderdDoor = doorNaam;
  mem.vastgezet = false;
  await auditeer(acteur.id, 'owner.uitrol.opmerking.verwijderen', {
    opmerkingId,
    uitrolSleutel: mem.uitrolSleutel,
  });
  return { verwijderd: true, opmerkingId, verwijderdOp: nuIso, verwijderdDoor: doorNaam };
}

/** Закріплення / відкріплення коментаря: POST /api/owner/uitrol/opmerkingen/vastzetten */
export async function opmerkingVastzetten(acteur: OpmerkingActeur, invoer: Record<string, unknown>) {
  const opmerkingId = schoon(invoer.opmerkingId, 64);
  if (!UUID_RE.test(opmerkingId)) fout('ONGELDIGE_ID', 400);
  const vastgezet = Boolean(invoer.vastgezet);

  if (await heeftPgTabel()) {
    const { rows } = await sys().query(
      `UPDATE app.uitrol_opmerkingen SET vastgezet = $2 WHERE id = $1 RETURNING uitrol_sleutel`,
      [opmerkingId, vastgezet],
    );
    if (!rows[0]) fout('NIET_GEVONDEN', 404);
    await auditeer(acteur.id, 'owner.uitrol.opmerking.vastzetten', { opmerkingId, vastgezet });
    return { opmerkingId, vastgezet };
  }

  const mem = geheugenOpmerkingen.get(opmerkingId);
  if (!mem) fout('NIET_GEVONDEN', 404);
  mem.vastgezet = vastgezet;
  await auditeer(acteur.id, 'owner.uitrol.opmerking.vastzetten', { opmerkingId, vastgezet });
  return { opmerkingId, vastgezet };
}

/** Реакція емодзі з захистом від спаму: POST /api/owner/uitrol/opmerkingen/reactie */
export async function opmerkingReactieWisselen(acteur: OpmerkingActeur, invoer: Record<string, unknown>) {
  const opmerkingId = schoon(invoer.opmerkingId, 64);
  const emoji = schoon(invoer.emoji, 24);
  if (!UUID_RE.test(opmerkingId) || !emoji) fout('ONGELDIGE_INVOER', 400);

  const nuMs = Date.now();
  const rCheck = evalueerFrequentieLimiet(reactieFrequentieMap.get(acteur.id) ?? [], nuMs, 6000, 7, 10);
  if (!rCheck.toegestaan) {
    fout('REACTIE_BEGRENSD', 429, { wachtSeconden: rCheck.wachtSeconden });
  }
  reactieFrequentieMap.set(acteur.id, rCheck.nieuweStempels);
  const naam = schoon(acteur.naam || acteur.email || 'Власник', 160);

  if (await heeftPgTabel()) {
    const del = await sys().query(
      `DELETE FROM app.uitrol_opmerking_reacties WHERE opmerking_id = $1 AND gebruiker_id = $2 AND emoji = $3`,
      [opmerkingId, acteur.id, emoji],
    );
    if ((del.rowCount ?? 0) === 0) {
      await sys().query(
        `INSERT INTO app.uitrol_opmerking_reacties (opmerking_id, gebruiker_id, gebruiker_naam, emoji)
         VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING`,
        [opmerkingId, acteur.id, naam, emoji],
      );
    }
    const { rows } = await sys().query(
      `SELECT gebruiker_id AS "gebruikerId", gebruiker_naam AS "gebruikerNaam", emoji, aangemaakt_op AS "aangemaaktOp"
         FROM app.uitrol_opmerking_reacties WHERE opmerking_id = $1 ORDER BY aangemaakt_op ASC`,
      [opmerkingId],
    );
    return { opmerkingId, reacties: rows };
  }

  const mem = geheugenOpmerkingen.get(opmerkingId);
  if (!mem) fout('NIET_GEVONDEN', 404);
  const idx = mem.reacties.findIndex((r) => r.gebruikerId === acteur.id && r.emoji === emoji);
  if (idx >= 0) mem.reacties.splice(idx, 1);
  else mem.reacties.push({ gebruikerId: acteur.id, gebruikerNaam: naam, emoji, aangemaaktOp: new Date(nuMs).toISOString() });
  return { opmerkingId, reacties: [...mem.reacties] };
}

/** R8: Фіксація квитанції прочитання: POST /api/owner/uitrol/opmerkingen/gelezen */
export async function opmerkingGelezenMarkeren(acteur: OpmerkingActeur, invoer: Record<string, unknown>) {
  const ids = Array.isArray(invoer.opmerkingIds)
    ? invoer.opmerkingIds.map((x) => schoon(x, 64)).filter((x) => UUID_RE.test(x)).slice(0, 100)
    : [];
  const naam = schoon(acteur.naam || acteur.email || 'Власник', 160);
  const rol: UitrolRol = ROLLEN.includes(acteur.rol as UitrolRol) ? (acteur.rol as UitrolRol) : 'owner';
  const nuIso = new Date().toISOString();

  if (await heeftPgTabel()) {
    for (const id of ids) {
      await sys().query(
        `INSERT INTO app.uitrol_opmerking_gelezen (opmerking_id, gebruiker_id, gebruiker_naam, gebruiker_rol, gelezen_op)
         VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING`,
        [id, acteur.id, naam, rol, nuIso],
      );
    }
    return { gemarkeerd: ids.length };
  }

  for (const id of ids) {
    const mem = geheugenOpmerkingen.get(id);
    if (mem && !mem.gelezenDoor.some((g) => g.gebruikerId === acteur.id)) {
      mem.gelezenDoor.push({ gebruikerId: acteur.id, gebruikerNaam: naam, gebruikerRol: rol, gelezenOp: nuIso });
    }
  }
  return { gemarkeerd: ids.length };
}

/** R8: Експорт підписаного SHA-256 запису прочитання коментаря: POST /api/owner/uitrol/opmerkingen/gelezen-export */
export async function opmerkingGelezenExporteren(
  acteur: OpmerkingActeur,
  invoer: Record<string, unknown>,
): Promise<OndertekendLeesBewijs> {
  const opmerkingId = schoon(invoer.opmerkingId, 64);
  if (!UUID_RE.test(opmerkingId)) fout('ONGELDIGE_ID', 400);

  const alle = await laadOpmerkingenUitOpslag();
  const c = alle.find((x) => x.id === opmerkingId);
  if (!c) fout('NIET_GEVONDEN', 404);

  const basis = {
    uitrolSleutel: c.uitrolSleutel,
    versie: c.versie,
    opmerkingId: c.id,
    auteurId: c.auteurId,
    geplaatstOp: c.geplaatstOp,
    bewerktOp: c.bewerktOp,
    lezers: c.gelezenDoor,
  };
  const canoniek = bouwCanoniekeLeesbewijsString(basis);
  const sha256 = createHash('sha256').update(canoniek, 'utf8').digest('hex');

  await auditeer(acteur.id, 'owner.uitrol.opmerking.gelezen_export', {
    opmerkingId,
    uitrolSleutel: c.uitrolSleutel,
    sha256,
  });

  return {
    schema: 'mijn-ruimte.uitrol.leesbewijs.v1',
    ...basis,
    sha256,
    uitgevoerdOp: new Date().toISOString(),
  };
}

/** R9: Ефемерна присутність і стан набору тексту: POST /api/owner/uitrol/opmerkingen/aanwezigheid */
export async function opmerkingAanwezigheidBijwerken(acteur: OpmerkingActeur, invoer: Record<string, unknown>) {
  const uitrolSleutel = schoon(invoer.uitrolSleutel, 120);
  if (!uitrolSleutel) fout('SLEUTEL_VEREIST', 400);
  const nuMs = Date.now();
  const rol: UitrolRol = ROLLEN.includes(acteur.rol as UitrolRol) ? (acteur.rol as UitrolRol) : 'owner';
  aanwezigheidGeheugen.set(acteur.id, {
    gebruikerId: acteur.id,
    gebruikerNaam: schoon(acteur.naam || acteur.email || 'Власник', 160),
    gebruikerRol: rol,
    uitrolSleutel,
    aanHetTypen: Boolean(invoer.aanHetTypen),
    laatstGezienMs: nuMs,
    online: true,
  });
  return { aanwezigheid: actieveAanwezigheidLijst(uitrolSleutel, nuMs) };
}

/** R9: Синхронізація чернетки між вкладками й пристроями: POST /api/owner/uitrol/opmerkingen/concept */
export async function opmerkingConceptOpslaan(acteur: OpmerkingActeur, invoer: Record<string, unknown>) {
  const uitrolSleutel = schoon(invoer.uitrolSleutel, 120);
  if (!uitrolSleutel) fout('SLEUTEL_VEREIST', 400);
  const tekstConcept = schoon(invoer.tekst, 12000);
  const inst = await laadDiscussieInstellingen(uitrolSleutel);
  if (tekstConcept) inst.concepten[acteur.id] = tekstConcept;
  else delete inst.concepten[acteur.id];
  await bewaarDiscussieInstellingen(inst);
  return { opgeslagen: true, tekst: tekstConcept };
}

/** R10 + R11: Налаштування сповільненого режиму, приглушення учасника, позначки модерації та опрацювання SLA. */
export async function opmerkingModeratieUitvoeren(acteur: OpmerkingActeur, invoer: Record<string, unknown>) {
  const uitrolSleutel = schoon(invoer.uitrolSleutel, 120);
  const handeling = schoon(invoer.handeling, 40);
  if (!uitrolSleutel || !handeling) fout('ONGELDIGE_INVOER', 400);

  if (handeling === 'vertraagde-modus') {
    const sec = Number(invoer.vertraagdSeconden || 0);
    if (!(VERTRAAGD_OPTIES as readonly number[]).includes(sec)) fout('ONGELDIGE_WAARDE', 400);
    const inst = await laadDiscussieInstellingen(uitrolSleutel);
    inst.vertraagdSeconden = sec as UitrolDiscussieInstellingen['vertraagdSeconden'];
    await bewaarDiscussieInstellingen(inst);
    await auditeer(acteur.id, 'owner.uitrol.opmerking.moderatie', { uitrolSleutel, handeling, vertraagdSeconden: sec });
    return { ok: true, instellingen: inst };
  }

  if (handeling === 'deelnemer-dempen') {
    const doelGebruikerId = schoon(invoer.doelGebruikerId, 120);
    if (!doelGebruikerId) fout('ONGELDIGE_INVOER', 400);
    const inst = await laadDiscussieInstellingen(uitrolSleutel);
    const bestaat = inst.gedempteDeelnemers.includes(doelGebruikerId);
    inst.gedempteDeelnemers = bestaat
      ? inst.gedempteDeelnemers.filter((x) => x !== doelGebruikerId)
      : [...inst.gedempteDeelnemers, doelGebruikerId];
    await bewaarDiscussieInstellingen(inst);
    await auditeer(acteur.id, 'owner.uitrol.opmerking.moderatie', {
      uitrolSleutel,
      handeling,
      doelGebruikerId,
      gedempt: !bestaat,
    });
    return { ok: true, gedempt: !bestaat, instellingen: inst };
  }

  if (handeling === 'kopieer-beveiliging') {
    const inst = await laadDiscussieInstellingen(uitrolSleutel);
    const nieuw = typeof invoer.kopieerBeveiligd === 'boolean' ? invoer.kopieerBeveiligd : !inst.kopieerBeveiligd;
    inst.kopieerBeveiligd = nieuw;
    await bewaarDiscussieInstellingen(inst);
    await auditeer(acteur.id, 'owner.uitrol.opmerking.moderatie', {
      uitrolSleutel,
      handeling,
      kopieerBeveiligd: nieuw,
    });
    return { ok: true, kopieerBeveiligd: nieuw, instellingen: inst };
  }

  if (handeling === 'verwijderd-audit-wissen') {
    if (acteur.rol && acteur.rol !== 'owner') fout('GEEN_TOEGANG', 403);
    const doelIds = Array.isArray(invoer.opmerkingIds)
      ? invoer.opmerkingIds.map((x) => schoon(x, 64)).filter((x) => UUID_RE.test(x)).slice(0, 500)
      : [];
    let gewistAantal = 0;
    if (await heeftPgTabel()) {
      const del = doelIds.length > 0
        ? await sys().query(
            `DELETE FROM app.uitrol_opmerkingen
              WHERE uitrol_sleutel = $1 AND verwijderd_op IS NOT NULL AND id = ANY($2::uuid[])`,
            [uitrolSleutel, doelIds],
          )
        : await sys().query(
            `DELETE FROM app.uitrol_opmerkingen
              WHERE uitrol_sleutel = $1 AND verwijderd_op IS NOT NULL`,
            [uitrolSleutel],
          );
      gewistAantal = del.rowCount ?? 0;
    } else {
      const doelSet = doelIds.length > 0 ? new Set(doelIds) : null;
      for (const [cid, rec] of geheugenOpmerkingen.entries()) {
        if (rec.uitrolSleutel !== uitrolSleutel || !rec.verwijderdOp) continue;
        if (doelSet && !doelSet.has(cid)) continue;
        geheugenOpmerkingen.delete(cid);
        gewistAantal += 1;
      }
    }
    await auditeer(acteur.id, 'owner.uitrol.opmerking.moderatie', {
      uitrolSleutel,
      handeling,
      gewistAantal,
    });
    return { ok: true, gewistAantal };
  }

  const opmerkingId = schoon(invoer.opmerkingId, 64);
  if (!UUID_RE.test(opmerkingId)) fout('ONGELDIGE_ID', 400);
  const doorNaam = schoon(acteur.naam || acteur.email || 'Власник', 160);
  const nuIso = new Date().toISOString();

  if (handeling === 'markeer-moderatie') {
    if (await heeftPgTabel()) {
      await sys().query(
        `UPDATE app.uitrol_opmerkingen
            SET moderatie_vlag = NOT moderatie_vlag,
                moderatie_door = CASE WHEN moderatie_vlag THEN NULL ELSE $2 END
          WHERE id = $1`,
        [opmerkingId, doorNaam],
      );
    } else {
      const mem = geheugenOpmerkingen.get(opmerkingId);
      if (!mem) fout('NIET_GEVONDEN', 404);
      mem.moderatieVlag = !mem.moderatieVlag;
      mem.moderatieDoor = mem.moderatieVlag ? doorNaam : null;
    }
    await auditeer(acteur.id, 'owner.uitrol.opmerking.moderatie', { uitrolSleutel, handeling, opmerkingId });
    return { ok: true, opmerkingId };
  }

  if (handeling === 'sla-afhandelen') {
    if (await heeftPgTabel()) {
      await sys().query(
        `UPDATE app.uitrol_opmerkingen
            SET sla_afgehandeld_door = $2, sla_afgehandeld_op = $3
          WHERE id = $1`,
        [opmerkingId, doorNaam, nuIso],
      );
    } else {
      const mem = geheugenOpmerkingen.get(opmerkingId);
      if (!mem) fout('NIET_GEVONDEN', 404);
      mem.slaAfgehandeldDoor = doorNaam;
      mem.slaAfgehandeldOp = nuIso;
    }
    await auditeer(acteur.id, 'owner.uitrol.opmerking.moderatie', { uitrolSleutel, handeling, opmerkingId });
    return { ok: true, opmerkingId, slaAfgehandeldDoor: doorNaam, slaAfgehandeldOp: nuIso };
  }

  fout('ONBEKENDE_HANDELING', 400);
}

/** R11 + R12: Перевірка прострочених критичних коментарів та ескалація moderator → admin → owner. */
export async function opmerkingenEscalatieControle(
  acteur: OpmerkingActeur,
  invoer: Record<string, unknown>,
) {
  const uitrolSleutel = schoon(invoer.uitrolSleutel, 120) || undefined;
  const drempelMs = Math.max(
    1000,
    Number(invoer.drempelMs || STANDAARD_SLA_DREMPEL_MS) || STANDAARD_SLA_DREMPEL_MS,
  );
  const lijst = await laadOpmerkingenUitOpslag(uitrolSleutel);
  const nuMs = Date.now();
  const nuIso = new Date(nuMs).toISOString();
  const geescaleerd: Array<{ opmerkingId: string; uitrolSleutel: string; doelRol: EscalatieRol }> = [];

  for (let i = 0; i < lijst.length; i++) {
    const c = lijst[i];
    const latere = lijst.slice(i + 1).filter((nx) => nx.uitrolSleutel === c.uitrolSleutel);
    const sla = berekenSlaEnEscalatie(c, latere, nuMs, drempelMs);
    if (sla.staat === 'wacht_antwoord' && c.escalatieRol !== sla.doelRol) {
      if (await heeftPgTabel()) {
        await sys().query(
          `UPDATE app.uitrol_opmerkingen SET escalatie_rol = $2, escalatie_op = $3 WHERE id = $1`,
          [c.id, sla.doelRol, nuIso],
        );
      } else {
        const mem = geheugenOpmerkingen.get(c.id);
        if (mem) {
          mem.escalatieRol = sla.doelRol;
          mem.escalatieOp = nuIso;
        }
      }
      geescaleerd.push({ opmerkingId: c.id, uitrolSleutel: c.uitrolSleutel, doelRol: sla.doelRol });
      const escLink = `https://admin.tarasevych.com/updates?uitrol=${encodeURIComponent(c.uitrolSleutel)}&opmerking=${encodeURIComponent(c.id)}`;
      await meld(
        acteur.id,
        'uitrol.mislukt',
        `Ескалація коментаря випуску (${sla.doelRol}) / Escalatie uitrolopmerking (${sla.doelRol})`,
        `${c.auteurNaam} (${c.versie || c.uitrolSleutel}): ${c.tekst.slice(0, 130)}`,
        escLink,
      ).catch(() => undefined);
      await opmerkingBelMelden({
        userId: acteur.id,
        externeSleutel: `uitrol:opmerking:${c.id}:escalatie:${sla.doelRol}`,
        bron: 'uitrol.opmerking.escalatie',
        soort: 'uitrol.opmerking.escalatie',
        ernst: 'kritiek',
        titel: `Ескалація коментаря випуску (${sla.doelRol}) / Escalatie uitrolopmerking (${sla.doelRol})`,
        bericht: `${c.auteurNaam} (${c.versie || c.uitrolSleutel}): ${c.tekst.slice(0, 160)}`,
        uitrolSleutel: c.uitrolSleutel,
        opmerkingId: c.id,
        versie: c.versie,
        meta: { doelRol: sla.doelRol },
      });
    }
  }

  return { gecontroleerd: lijst.length, geescaleerd };
}

/** R13: Вибірковий експорт історії за датою, учасником і тоном + зведення непрочитаних згадок. */
export async function opmerkingenExporteren(acteur: OpmerkingActeur, invoer: Record<string, unknown>) {
  const bereik = invoer.bereik === 'alle' ? 'alle' : 'huidig';
  const uitrolSleutel = schoon(invoer.uitrolSleutel, 120);
  const formaat = invoer.formaat === 'tekst' ? 'tekst' : 'json';
  const bron = await laadOpmerkingenUitOpslag(bereik === 'huidig' && uitrolSleutel ? uitrolSleutel : undefined);
  const zichtbareBron = bron.filter((c) => !c.geplandVoor || c.auteurId === acteur.id);
  const gefilterd = filterOpmerkingenZoekopdracht(zichtbareBron, {
    zoekterm: schoon(invoer.zoekterm, 160),
    bereik,
    huidigeSleutel: uitrolSleutel,
    auteurId: schoon(invoer.auteurId, 80) || 'alle',
    toon: TONEN.includes(invoer.toon as UitrolToon) ? (invoer.toon as UitrolToon) : 'alle',
    vanDatum: schoon(invoer.vanDatum, 20),
    totDatum: schoon(invoer.totDatum, 20),
  });

  const ongelezenVermeldingen = gefilterd.filter((c) => {
    const heeftGelezen = c.gelezenDoor.some((g) => g.gebruikerId === acteur.id);
    if (heeftGelezen) return false;
    const v = vindVermeldingenInTekst(c.tekst);
    return v.heeftGroep || v.termen.length > 0;
  });

  await auditeer(acteur.id, 'owner.uitrol.opmerking.exporteren', {
    uitrolSleutel,
    bereik,
    formaat,
    aantal: gefilterd.length,
  });

  const inhoud =
    formaat === 'tekst'
      ? gefilterd
          .map(
            (c) =>
              `[${c.geplaatstOp}] (${c.versie || c.uitrolSleutel}) ${c.auteurNaam} [${c.toon}]: ${c.tekst}`,
          )
          .join('\n')
      : JSON.stringify(
          {
            schema: 'mijn-ruimte.uitrol.opmerkingen-export.v1',
            uitgevoerdOp: new Date().toISOString(),
            bereik,
            uitrolSleutel,
            totaal: gefilterd.length,
            ongelezenVermeldingenAantal: ongelezenVermeldingen.length,
            opmerkingen: gefilterd,
          },
          null,
          2,
        );

  return {
    formaat,
    totaal: gefilterd.length,
    ongelezenVermeldingenAantal: ongelezenVermeldingen.length,
    bestandsnaam: `uitrol-opmerkingen-${uitrolSleutel || 'alle'}.${formaat === 'tekst' ? 'txt' : 'json'}`,
    inhoud,
  };
}

/** R1: Розкриття замаскованого секрету в чаті випуску після підтвердження доступу (stepUp: true). */
export async function opmerkingGeheimTonen(acteur: OpmerkingActeur, invoer: Record<string, unknown>) {
  const opmerkingId = schoon(invoer.opmerkingId, 64);
  const bijlageId = schoon(invoer.bijlageId, 64);
  if (!UUID_RE.test(opmerkingId) || !bijlageId) fout('ONGELDIGE_INVOER', 400);

  const waarde = geheugenGeheimWaarden.get(`${opmerkingId}:${bijlageId}`) || '';
  await auditeer(acteur.id, 'owner.uitrol.opmerking.geheim_tonen', {
    opmerkingId,
    bijlageId,
  });
  return {
    opmerkingId,
    bijlageId,
    waarde: waarde || '(значення доступне лише у сховищі ключів)',
    ttlSeconden: 15,
  };
}

const STANDAARD_VERKENNEN_ARTEFACTEN: ReadonlyArray<Omit<UitrolVerkennenArtefact, 'id' | 'bijgewerktOp'>> = [
  {
    sleutel: 'pqc-sshd-dropin',
    soort: 'config',
    titelUk: 'Постквантовий обмін ключами OpenSSH 10.2 (mlkem768x25519-sha256)',
    titelNl: 'Postkwantum-sleuteluitwisseling OpenSSH 10.2 (mlkem768x25519-sha256)',
    samenvattingUk: 'Перевірений конфігураційний файл 20-mijn-ruimte-postkwantum.conf зі збереженням сумісності curve25519-sha256.',
    samenvattingNl: 'Geverifieerd configuratiebestand 20-mijn-ruimte-postkwantum.conf met behoud van curve25519-sha256.',
    inhoud: 'KexAlgorithms mlkem768x25519-sha256,curve25519-sha256\nCiphers chacha20-poly1305@openssh.com',
    auteurId: 'owner',
    auteurNaam: 'Павло Тарасевич',
    etiketten: ['ssh', 'pqc', 'безпека'],
    aanpassingenTeller: 4,
  },
  {
    sleutel: 'pg18-migratie-proef-lijst',
    soort: 'checklist',
    titelUk: 'Список перевірки міграцій PostgreSQL 18.6 перед випуском',
    titelNl: 'Controlelijst PostgreSQL 18.6-migraties vóór uitgave',
    samenvattingUk: 'Послідовна перевірка ідемпотентності, обмежень таблиці feature_flags (<= 300) та FORCE ROW LEVEL SECURITY.',
    samenvattingNl: 'Stapsgewijze controle van idempotentie, feature_flags-grenzen (<= 300) en FORCE ROW LEVEL SECURITY.',
    inhoud: '1. Два послідовні прогони міграції на чистій схемі\n2. Перевірка char_length(omschrijving) <= 300\n3. Відмова доступу для ролі mijnruimte_app',
    auteurId: 'owner',
    auteurNaam: 'Павло Тарасевич',
    etiketten: ['postgresql', 'rls', 'міграції'],
    aanpassingenTeller: 7,
  },
  {
    sleutel: 'cloudflared-pqc-gezondheid',
    soort: 'script',
    titelUk: 'Перевірка здоров’я тунелю cloudflared --post-quantum та /api/version',
    titelNl: 'Gezondheidscontrole cloudflared --post-quantum en /api/version',
    samenvattingUk: 'Швидка діагностика готових з’єднань тунелю, статусу служби systemd та відповіді живої версії.',
    samenvattingNl: 'Snelle diagnose van actieve tunnelverbindingen, systemd-status en antwoord van de live versie.',
    inhoud: 'cloudflared tunnel ingress validate\nsystemctl is-active cloudflared mijn-ruimte\ncurl -fsS https://hub.tarasevych.com/api/version',
    auteurId: 'antigravity',
    auteurNaam: 'Antigravity',
    etiketten: ['cloudflared', 'systemd', 'здоров’я'],
    aanpassingenTeller: 5,
  },
];

/** UITROL-007: Перелік напрацювань колег для вкладки «Огляд · Напрацювання колег»: POST /api/owner/uitrol/opmerkingen/verkennen */
export async function verkennenArtefactenLijst(): Promise<{ artefacten: UitrolVerkennenArtefact[] }> {
  const nuIso = new Date().toISOString();
  if (await heeftVerkennenTabel()) {
    const { rows: cntRows } = await sys().query(`SELECT count(*)::int AS cnt FROM app.uitrol_verkennen_artefacten`);
    if (Number(cntRows[0]?.cnt || 0) === 0 && !(await isVerkennenSeedVoltooid())) {
      for (const st of STANDAARD_VERKENNEN_ARTEFACTEN) {
        await sys().query(
          `INSERT INTO app.uitrol_verkennen_artefacten
            (sleutel, soort, titel_uk, titel_nl, samenvatting_uk, samenvatting_nl, inhoud, auteur_id, auteur_naam, etiketten, aanpassingen_teller)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11)
           ON CONFLICT (sleutel) DO NOTHING`,
          [
            st.sleutel,
            st.soort,
            st.titelUk,
            st.titelNl,
            st.samenvattingUk,
            st.samenvattingNl,
            st.inhoud,
            st.auteurId,
            st.auteurNaam,
            JSON.stringify(st.etiketten),
            st.aanpassingenTeller,
          ],
        );
      }
      await markeerVerkennenSeedVoltooid();
    }
    const { rows } = await sys().query(
      `SELECT * FROM app.uitrol_verkennen_artefacten ORDER BY aanpassingen_teller DESC, aangemaakt_op ASC`,
    );
    return {
      artefacten: rows.map((r: Record<string, unknown>) => ({
        id: String(r.id),
        sleutel: String(r.sleutel),
        soort: (['config', 'checklist', 'prompt', 'script'].includes(String(r.soort))
          ? String(r.soort)
          : 'config') as UitrolVerkennenArtefact['soort'],
        titelUk: String(r.titel_uk || ''),
        titelNl: String(r.titel_nl || ''),
        samenvattingUk: String(r.samenvatting_uk || ''),
        samenvattingNl: String(r.samenvatting_nl || ''),
        inhoud: String(r.inhoud || ''),
        auteurId: ['admin', 'moderator', 'user'].includes(String(r.auteur_id || '')) && ['Олександр Коваль', 'Марія Сидоренко', 'Іван Мельник'].includes(String(r.auteur_naam || ''))
          ? 'owner'
          : String(r.auteur_id || 'owner'),
        auteurNaam: ['Олександр Коваль', 'Марія Сидоренко', 'Іван Мельник'].includes(String(r.auteur_naam || ''))
          ? 'Павло Тарасевич'
          : String(r.auteur_naam || 'Павло Тарасевич'),
        etiketten: Array.isArray(r.etiketten) ? r.etiketten.map((x: unknown) => String(x)) : [],
        aanpassingenTeller: Number(r.aanpassingen_teller || 0),
        bijgewerktOp: r.bijgewerkt_op ? new Date(r.bijgewerkt_op as string).toISOString() : nuIso,
      })),
    };
  }
  if (geheugenVerkennen.size === 0 && !geheugenVerkennenGeinitialiseerd) {
    for (const st of STANDAARD_VERKENNEN_ARTEFACTEN) {
      geheugenVerkennen.set(st.sleutel, {
        ...st,
        id: randomUUID(),
        bijgewerktOp: nuIso,
      });
    }
    geheugenVerkennenGeinitialiseerd = true;
  }
  return { artefacten: [...geheugenVerkennen.values()] };
}

/** UITROL-007: Фіксація адаптації напрацювання колеги під обраний випуск: POST /api/owner/uitrol/opmerkingen/verkennen-aanpassen */
export async function verkennenArtefactAanpassen(
  acteur: OpmerkingActeur,
  invoer: Record<string, unknown>,
): Promise<{ ok: boolean; sleutel: string; aanpassingenTeller: number }> {
  const sleutel = schoon(invoer.sleutel, 120);
  if (!sleutel) fout('SLEUTEL_VEREIST', 400);
  let teller = 1;
  if (await heeftVerkennenTabel()) {
    const { rows } = await sys().query(
      `UPDATE app.uitrol_verkennen_artefacten
          SET aanpassingen_teller = aanpassingen_teller + 1, bijgewerkt_op = now()
        WHERE sleutel = $1
        RETURNING aanpassingen_teller`,
      [sleutel],
    );
    teller = Number(rows[0]?.aanpassingen_teller || 1);
  } else {
    const cur = geheugenVerkennen.get(sleutel);
    if (cur) {
      cur.aanpassingenTeller += 1;
      cur.bijgewerktOp = new Date().toISOString();
      teller = cur.aanpassingenTeller;
    }
  }
  await auditeer(acteur.id, 'owner.uitrol.verkennen.aanpassen', {
    sleutel,
    doelUitrol: schoon(invoer.uitrolSleutel, 120),
    aanpassingenTeller: teller,
  });
  return { ok: true, sleutel, aanpassingenTeller: teller };
}

/** UITROL-008: Збереження нового або адаптованого напрацювання у БД: POST /api/owner/uitrol/opmerkingen/verkennen-opslaan */
export async function verkennenArtefactOpslaan(
  acteur: OpmerkingActeur,
  invoer: Record<string, unknown>,
): Promise<{ ok: boolean; artefact: UitrolVerkennenArtefact }> {
  const titelUk = schoon(invoer.titelUk || invoer.titel, 220);
  const titelNl = schoon(invoer.titelNl || titelUk, 220);
  const inhoud = schoon(invoer.inhoud, 16000);
  if (!titelUk || !inhoud) fout('ONGELDIGE_INVOER', 400);
  const soortRaw = String(invoer.soort || 'config');
  const soort = (['config', 'checklist', 'prompt', 'script'].includes(soortRaw) ? soortRaw : 'config') as UitrolVerkennenArtefact['soort'];
  const samenvattingUk = schoon(invoer.samenvattingUk || invoer.samenvatting || titelUk, 600);
  const samenvattingNl = schoon(invoer.samenvattingNl || samenvattingUk, 600);
  const sleutel = schoon(invoer.sleutel, 120) || `art-${Date.now().toString(36)}-${randomUUID().slice(0, 6)}`;
  const auteurNaam = schoon(acteur.naam || acteur.email || 'Павло Тарасевич', 160);
  const etiketten = Array.isArray(invoer.etiketten)
    ? invoer.etiketten.map((x) => schoon(x, 36)).filter(Boolean).slice(0, 8)
    : [];
  const nuIso = new Date().toISOString();

  let id: string = randomUUID();
  let aanpassingenTeller = 1;
  if (await heeftVerkennenTabel()) {
    const { rows } = await sys().query(
      `INSERT INTO app.uitrol_verkennen_artefacten
        (sleutel, soort, titel_uk, titel_nl, samenvatting_uk, samenvatting_nl, inhoud, auteur_id, auteur_naam, etiketten, aanpassingen_teller)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, 1)
       ON CONFLICT (sleutel) DO UPDATE
         SET titel_uk = EXCLUDED.titel_uk,
             titel_nl = EXCLUDED.titel_nl,
             samenvatting_uk = EXCLUDED.samenvatting_uk,
             samenvatting_nl = EXCLUDED.samenvatting_nl,
             inhoud = EXCLUDED.inhoud,
             bijgewerkt_op = now(),
             aanpassingen_teller = app.uitrol_verkennen_artefacten.aanpassingen_teller + 1
       RETURNING id, aanpassingen_teller`,
      [sleutel, soort, titelUk, titelNl, samenvattingUk, samenvattingNl, inhoud, acteur.id, auteurNaam, JSON.stringify(etiketten)],
    );
    if (rows[0]?.id) id = String(rows[0].id);
    if (rows[0]?.aanpassingen_teller) aanpassingenTeller = Number(rows[0].aanpassingen_teller);
  } else {
    geheugenVerkennen.set(sleutel, {
      id,
      sleutel,
      soort,
      titelUk,
      titelNl,
      samenvattingUk,
      samenvattingNl,
      inhoud,
      auteurId: acteur.id,
      auteurNaam,
      etiketten,
      aanpassingenTeller,
      bijgewerktOp: nuIso,
    });
  }
  await auditeer(acteur.id, 'owner.uitrol.verkennen.opslaan', { sleutel, soort });
  return {
    ok: true,
    artefact: {
      id,
      sleutel,
      soort,
      titelUk,
      titelNl,
      samenvattingUk,
      samenvattingNl,
      inhoud,
      auteurId: acteur.id,
      auteurNaam,
      etiketten,
      aanpassingenTeller,
      bijgewerktOp: nuIso,
    },
  };
}

/** UITROL-009: Видалення напрацювання команди з БД: POST /api/owner/uitrol/opmerkingen/verkennen-verwijderen */
export async function verkennenArtefactVerwijderen(
  acteur: OpmerkingActeur,
  invoer: Record<string, unknown>,
): Promise<{
  ok: true;
  id: string;
  sleutel: string;
  verwijderdOp: string;
  bericht: { uk: string; nl: string };
}> {
  const idRuw = schoon(invoer.id, 64);
  const sleutelRuw = schoon(invoer.sleutel ?? invoer.key, 120);
  if (idRuw && !UUID_RE.test(idRuw) && !sleutelRuw) fout('ONGELDIGE_INVOER', 400);
  if (!idRuw && !sleutelRuw) fout('ONGELDIGE_INVOER', 400);
  const nuIso = new Date().toISOString();

  let verwijderdId = '';
  let verwijderdSleutel = '';
  let verwijderdSoort = '';
  let titelUk = '';
  let titelNl = '';
  let auteurId = '';

  if (await heeftVerkennenTabel()) {
    const { rows } = UUID_RE.test(idRuw)
      ? await sys().query(
          `SELECT id, sleutel, soort, titel_uk, titel_nl, auteur_id FROM app.uitrol_verkennen_artefacten WHERE id = $1 LIMIT 1`,
          [idRuw],
        )
      : await sys().query(
          `SELECT id, sleutel, soort, titel_uk, titel_nl, auteur_id FROM app.uitrol_verkennen_artefacten WHERE sleutel = $1 LIMIT 1`,
          [sleutelRuw],
        );
    const cur = rows[0];
    if (!cur) fout('NIET_GEVONDEN', 404);
    const magVerwijderen =
      acteur.rol === 'owner' ||
      String(cur.auteur_id || '') === acteur.id;
    if (!magVerwijderen) fout('GEEN_TOEGANG', 403);

    verwijderdId = String(cur.id);
    verwijderdSleutel = String(cur.sleutel);
    verwijderdSoort = String(cur.soort || '');
    titelUk = String(cur.titel_uk || '');
    titelNl = String(cur.titel_nl || '');
    auteurId = String(cur.auteur_id || '');

    await markeerVerkennenSeedVoltooid();
    await sys().query(`DELETE FROM app.uitrol_verkennen_artefacten WHERE id = $1`, [verwijderdId]);
  } else {
    let targetKey = sleutelRuw;
    let found = targetKey ? geheugenVerkennen.get(targetKey) : undefined;
    if (!found && idRuw) {
      for (const [k, v] of geheugenVerkennen.entries()) {
        if (v.id === idRuw) {
          targetKey = k;
          found = v;
          break;
        }
      }
    }
    if (!found) fout('NIET_GEVONDEN', 404);
    const magVerwijderen =
      acteur.rol === 'owner' ||
      found.auteurId === acteur.id;
    if (!magVerwijderen) fout('GEEN_TOEGANG', 403);

    verwijderdId = found.id;
    verwijderdSleutel = found.sleutel;
    verwijderdSoort = found.soort;
    titelUk = found.titelUk;
    titelNl = found.titelNl;
    auteurId = found.auteurId;
    geheugenVerkennenGeinitialiseerd = true;
    geheugenVerkennen.delete(targetKey || found.sleutel);
  }

  await auditeer(acteur.id, 'owner.uitrol.verkennen.verwijderen', {
    id: verwijderdId,
    sleutel: verwijderdSleutel,
    soort: verwijderdSoort,
    titelUk,
    titelNl,
    auteurId,
  });

  return {
    ok: true,
    id: verwijderdId,
    sleutel: verwijderdSleutel,
    verwijderdOp: nuIso,
    bericht: {
      uk: `Напрацювання «${titelUk || verwijderdSleutel}» видалено.`,
      nl: `Teamartefact «${titelNl || verwijderdSleutel}» verwijderd.`,
    },
  };
}

const OMGEVING_AI_SLEUTELS: Readonly<Record<AiAanbiederId, readonly string[]>> = {
  anthropic: ['ANTHROPIC_API_KEY'],
  gemini: ['GEMINI_API_KEY', 'GOOGLE_AI_API_KEY'],
  openai: ['OPENAI_API_KEY'],
  grok: ['GROK_API_KEY', 'XAI_API_KEY'],
  autoclaw: ['AUTOCLAW_API_KEY', 'ZHIPU_API_KEY'],
};

async function losAiSleutelVoorHerschrijvenOp(
  userId: string,
  voorkeur?: string,
  kluisLezer: (uid: string, purpose: AiAanbiederId) => Promise<string | null> = async (uid, purpose) =>
    (await defaultChatDeps.getApiKeyForPurpose?.(uid, purpose)) ?? null,
): Promise<{ aanbieder: AiAanbiederId; sleutel: string } | null> {
  const volgorde = voorkeur && AI_AANBIEDERS.some((a) => a.id === voorkeur)
    ? [
        ...AI_AANBIEDERS.filter((a) => a.id === voorkeur),
        ...AI_AANBIEDERS.filter((a) => a.id !== voorkeur),
      ]
    : AI_AANBIEDERS;

  if (userId) {
    for (const meta of volgorde) {
      const kluisSleutel = String((await kluisLezer(userId, meta.id).catch(() => null)) || '').trim();
      if (kluisSleutel) return { aanbieder: meta.id, sleutel: kluisSleutel };
    }
  }
  for (const meta of volgorde) {
    for (const envNaam of OMGEVING_AI_SLEUTELS[meta.id]) {
      const envWaarde = String(process.env[envNaam] || '').trim();
      if (envWaarde) return { aanbieder: meta.id, sleutel: envWaarde };
    }
  }
  return null;
}

/** ШІ-покращення чернетки коментаря через особистий сейф власника (Sleutelkluis) або серверну змінну (без вигаданого тексту за відсутності ключа). */
export async function opmerkingHerschrijvenMetAi(
  acteur: OpmerkingActeur,
  invoer: Record<string, unknown>,
  deps?: {
    getApiKeyForPurpose?: (userId: string, purpose: AiAanbiederId) => Promise<string | null>;
    fetchImpl?: typeof fetch;
  },
) {
  const tekst = schoon(invoer.tekst, 6000);
  if (!tekst) fout('TEKST_LEEG', 400);
  const taal: 'uk' | 'nl' = invoer.taal === 'nl' ? 'nl' : 'uk';
  const gezuiverd = zuiverTekstVoorExtern(tekst);
  const voorkeur = schoon(invoer.aanbieder, 32).toLowerCase();

  const gekozen = await losAiSleutelVoorHerschrijvenOp(
    acteur.id,
    voorkeur,
    deps?.getApiKeyForPurpose,
  );

  if (!gekozen) {
    return {
      ok: false,
      code: 'AI_NIET_GECONFIGUREERD',
      bericht: {
        uk: 'У сейфі ключів не підключено жодного постачальника ШІ (Anthropic Claude, Google Gemini, OpenAI, xAI Grok або AutoClaw). Чернетку залишено без змін.',
        nl: 'Er is geen AI-sleutel gekoppeld in de sleutelkluis (Anthropic Claude, Google Gemini, OpenAI, xAI Grok of AutoClaw). Het concept blijft ongewijzigd.',
      },
    };
  }

  const instructie =
    taal === 'nl'
      ? 'Herschrijf deze technische uitrolopmerking helder, beknopt en zakelijk in zuiver Nederlands. Behoud alle @vermeldingen, #tags, [[...]]-markeringen en technische waarden exact. Geef uitsluitend de herschreven tekst terug zonder uitleg.'
      : 'Переформулюй цей технічний коментар випуску стисло, чітко й діловою українською мовою без суржику чи жаргону. Збережи всі @згадки, #позначки, маркери [[...]] і технічні значення без змін. Поверни лише готовий текст без пояснень.';

  const fetchFn = deps?.fetchImpl ?? fetch;
  const { aanbieder, sleutel } = gekozen;
  const meta = AI_AANBIEDERS.find((a) => a.id === aanbieder) ?? AI_AANBIEDERS[0];
  let herschreven = '';
  try {
    if (aanbieder === 'anthropic') {
      const r = await fetchFn(meta.eindpunt, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(12_000),
        headers: {
          'content-type': 'application/json',
          'x-api-key': sleutel,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model: process.env.ANTHROPIC_HERSCHRIJF_MODEL || meta.standaardVertaalModel,
          max_tokens: 1024,
          system: instructie,
          messages: [{ role: 'user', content: gezuiverd }],
        }),
      });
      if (r.ok) {
        const j = (await r.json()) as { content?: Array<{ type?: string; text?: string }> };
        herschreven = schoon(j.content?.find((b) => b.type === 'text')?.text || '', 6000);
      }
    } else if (aanbieder === 'gemini') {
      const model = encodeURIComponent(process.env.GEMINI_HERSCHRIJF_MODEL || meta.standaardVertaalModel);
      const r = await fetchFn(`${meta.eindpunt}/${model}:generateContent`, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(12_000),
        headers: {
          'content-type': 'application/json',
          'x-goog-api-key': sleutel,
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: instructie }] },
          contents: [{ role: 'user', parts: [{ text: gezuiverd }] }],
        }),
      });
      if (r.ok) {
        const j = (await r.json()) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
        herschreven = schoon(j.candidates?.[0]?.content?.parts?.[0]?.text || '', 6000);
      }
    } else {
      const envModel =
        aanbieder === 'openai'
          ? process.env.OPENAI_HERSCHRIJF_MODEL
          : aanbieder === 'grok'
            ? process.env.GROK_HERSCHRIJF_MODEL
            : process.env.AUTOCLAW_HERSCHRIJF_MODEL;
      const r = await fetchFn(meta.eindpunt, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(12_000),
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${sleutel}`,
        },
        body: JSON.stringify({
          model: envModel || meta.standaardVertaalModel,
          temperature: 0.2,
          messages: [
            { role: 'system', content: instructie },
            { role: 'user', content: gezuiverd },
          ],
        }),
      });
      if (r.ok) {
        const j = (await r.json()) as { choices?: Array<{ message?: { content?: string } }> };
        herschreven = schoon(j.choices?.[0]?.message?.content || '', 6000);
      }
    }
  } catch {
    return {
      ok: false,
      code: 'AI_VERZOEK_MISLUKT',
      bericht: {
        uk: 'Зовнішня служба ШІ тимчасово недоступна. Чернетку залишено без змін.',
        nl: 'De externe AI-dienst is tijdelijk onbereikbaar. Het concept blijft ongewijzigd.',
      },
    };
  }

  if (!herschreven) {
    return {
      ok: false,
      code: 'AI_LEEG_ANTWOORD',
      bericht: {
        uk: 'Служба ШІ не повернула переформульований текст. Чернетку залишено без змін.',
        nl: 'De AI-dienst gaf geen herschreven tekst terug. Het concept blijft ongewijzigd.',
      },
    };
  }

  await auditeer(acteur.id, 'owner.uitrol.opmerking.herschrijven', { aanbieder, taal, lengte: herschreven.length });
  return { ok: true, tekst: herschreven, aanbieder };
}

/** Допоміжне очищення пам’яті для модульних випробувань. */
export function resetUitrolOpmerkingenGeheugenVoorTests(): void {
  aanwezigheidGeheugen.clear();
  berichtFrequentieMap.clear();
  reactieFrequentieMap.clear();
  laatsteBerichtPerDiscussie.clear();
  geheugenOpmerkingen.clear();
  geheugenVersies.clear();
  geheugenGeheimWaarden.clear();
  geheugenDiscussies.clear();
  geheugenVerkennen.clear();
  geheugenVerkennenGeinitialiseerd = false;
}
