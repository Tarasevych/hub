// Feature flags (etap F): opslag, berekening per gebruiker, beheer en tests. Zie shared/vlaggen.ts voor het waarom.
// Regels hier, op de server:
//  - berekenen: elke ingelogde, goedgekeurde gebruiker, alleen voor ZICHZELF (user_id uit de sessie, nooit uit de body);
//  - beheren (aanmaken, wijzigen, verwijderen): actief technisch profiel in dit tabblad met diensten.beheren (Адміністратор, Власник);
//  - testen voor zichzelf: actief technisch profiel met flags.test; de test vervalt met het einde van die activering;
//  - lijst bekijken: een van beide rechten.
// Deze module wordt door geen enkele autorisatiemodule geïmporteerd (tests/eenheid/vlaggen.test.ts): een vlag is nooit een recht.
import { error, json } from '../server/platform';
import type { RouterMiddleware } from '../server/platform/router';
import { getPool } from '../server/platform/pg';
import { auditToevoegen } from '../server/platform/audit';
import {
  evalueer, MAX_GEBRUIKERS, moetVlagOpruimen, SLEUTEL_RE, valideerVlaggenCombinatie, VLAG_REGELS, vlagFout, vlagRegel,
  type Uitkomst, type Vlag, type VlagValidatieUitkomst,
} from '../shared/vlaggen';
import { isEmailAdres } from '../shared/adres-controle';
import { actieveActivatie, isEigenaar, TAB_RE, TechFout, type Gebruiker } from './tech-profiel';

const sys = () => getPool('systeem');
class VlagFout extends TechFout {
  constructor(code: string, status = 409, public readonly details?: Record<string, unknown>) {
    super(code, status);
  }
}
const fout = (code: string, status = 400): never => { throw new TechFout(code, status); };
const audit = (actorId: string, action: string, details: Record<string, unknown>, result: 'success' | 'rejected' = 'success') =>
  auditToevoegen({ ownerId: actorId, actorId, action, type: 'beveiliging', result, details }).catch(() => undefined);

const effectiefActief = (v: Vlag): boolean => v.aan && (v.standaard || v.percentage > 0 || v.gebruikers.length > 0);

const vlagUit = (r: any): Vlag => ({
  sleutel: String(r.sleutel), omschrijving: String(r.omschrijving ?? ''), aan: r.aan === true, standaard: r.standaard === true,
  percentage: Number(r.percentage) || 0, gebruikers: Array.isArray(r.gebruikers) ? r.gebruikers.map(String) : [],
});
/** Alleen weergave (migratie 0124): evalueer leest dit nooit. */
const gearchiveerd = new Map<string, boolean>();
const gearchiveerdOp = new Map<string, string | null>();
/** «Voor iedereen aan»: hoofdschakelaar aan en (100 % of standaard aan zonder procent-uitrol). Zelfde regel als evalueer. */
export const voorIedereen = (v: Vlag) => v.aan && (v.percentage >= 100 || (v.percentage === 0 && v.standaard));

// VLAG-001 (B-027) · ЧАСТКОВО ПЕРЕВІРЕНО 22.11.2026 (Claude Opus 5.5 (High) через Google Antigravity): перевірка типів сервера
// й чисті тести vlaggen пройдено; поведінку пам'яті з живою базою PostgreSQL у цьому середовищі не перевірено (бази немає).
// прапорці не мають гальмувати сторінку й
// навантажувати сервер — таблиця прапорців береться з пам'яті процесу (до 15 с), а не окремим запитом до бази на кожне звертання.
// Будь-яка зміна через це вікно (zetten, standZetten, archiveren, verwijderen) одразу очищає пам'ять, тож власник бачить зміну відразу.
// Особисті перевірки (feature_flag_tests) — як і раніше, з бази: вони стосуються однієї людини й рідкісні.
import {
  alleGecacheteVlagRijen,
  registreerVlagGeheugenLuisteraar as registreerGeheugenLuisteraar,
  wisVlagGeheugen,
} from './vlaggen-geheugen';

export const registreerVlagGeheugenLuisteraar = registreerGeheugenLuisteraar;
export const vlagGeheugenLeeg = (): void => { wisVlagGeheugen(); };
async function alleVlagRijen(): Promise<Record<string, unknown>[]> {
  return alleGecacheteVlagRijen();
}

/** Публічна перевірка «увімкнено хоч для когось» із того самого 15-секундного сховища в пам'яті (для способів входу без активного сеансу). */
export async function vlagPubliekActief(sleutel: string): Promise<boolean> {
  try {
    const alle = await alleVlagRijen();
    const r = alle.find((x) => String(x.sleutel) === sleutel);
    if (!r) return false;
    const v = vlagUit(r);
    return v.aan && (v.standaard || v.percentage > 0 || v.gebruikers.length > 0);
  } catch {
    return false;
  }
}

async function vlaggen(sleutels?: string[]): Promise<Map<string, Vlag>> {
  const alle = await alleVlagRijen();
  const rows = sleutels ? alle.filter((r) => sleutels.includes(String(r.sleutel))) : alle;
  for (const r of rows) {
    const sl = String(r.sleutel);
    const op = r.gearchiveerd_op ? new Date(String(r.gearchiveerd_op)).toISOString() : null;
    gearchiveerd.set(sl, !!op);
    gearchiveerdOp.set(sl, op);
  }
  return new Map(rows.map((r) => [String(r.sleutel), vlagUit(r)]));
}

async function eigenTests(userId: string): Promise<Map<string, { waarde: boolean; tot: number }>> {
  const rows = (await sys().query('SELECT sleutel, waarde, tot FROM app.feature_flag_tests WHERE user_id = $1 AND tot > now()', [userId])).rows;
  return new Map(rows.map((r) => [String(r.sleutel), { waarde: r.waarde === true, tot: new Date(r.tot).getTime() }]));
}

/** Waarden voor de gebruiker zelf. Zonder sleutels: alle vlaggen. Met sleutels: precies die (onbekend = FLAG_NOT_FOUND, false). */
export async function berekenen(u: Gebruiker, sleutels?: unknown): Promise<Uitkomst[]> {
  let lijst: string[] | undefined;
  if (sleutels !== undefined) {
    if (!Array.isArray(sleutels) || sleutels.length > 100 || !sleutels.every((s) => typeof s === 'string' && SLEUTEL_RE.test(s))) fout('SLEUTEL_ONGELDIG');
    lijst = [...new Set(sleutels as string[])];
  }
  const [v, t] = await Promise.all([vlaggen(lijst), eigenTests(u.id)]);
  return (lijst ?? [...v.keys()]).map((k) => evalueer(k, v.get(k), u.id, t.get(k)?.waarde ?? null));
}

async function rechten(u: Gebruiker, tab: string) {
  if (!TAB_RE.test(tab)) fout('TAB_ONGELDIG');
  const a = await actieveActivatie(u.id, tab);
  const beheren = !!a?.mogelijkheden.includes('diensten.beheren');
  const testen = !!a?.mogelijkheden.includes('flags.test');
  return { a, beheren, testen };
}

/** Een test mag hoogstens 8 uur lopen (CHECK in migratie 0038). Profielen «tot uitloggen» / «tot verlaten» hebben een technisch
 *  einde over 366 dagen; zonder deze grens gaf «Тест: так» een databasefout (500). Iets korter dan 8 uur voor klokruimte. */
export const TEST_MAX_MS = 8 * 3600_000 - 60_000;
export const testEinde = (eind: number, nu = Date.now()) => Math.min(eind, nu + TEST_MAX_MS);

async function emailsVan(ids: string[]): Promise<Map<string, string>> {
  if (!ids.length) return new Map();
  const rows = (await sys().query(`SELECT id, data->>'email' AS email FROM app.records WHERE tbl = 'users' AND id = ANY($1::text[])`, [ids])).rows;
  return new Map(rows.map((r) => [String(r.id), String(r.email || '')]));
}

export type VlagDiagnostiek = {
  tijdstip: number;
  totaal: number;
  actief: number;
  validatie: VlagValidatieUitkomst;
  verouderdActief: Array<{ sleutel: string; vervanger?: string; redenUk: string; redenNl: string }>;
  opruimenKandidaten: Array<{ sleutel: string; gearchiveerdOp: string | null }>;
  onbekendeSleutels: string[];
};

function bouwDiagnostiekVanRijen(rows: Record<string, unknown>[], nu = Date.now()): VlagDiagnostiek {
  const standen: Record<string, boolean> = {};
  const opruimenKandidaten: Array<{ sleutel: string; gearchiveerdOp: string | null }> = [];
  const onbekendeSleutels: string[] = [];
  let actief = 0;

  for (const r of rows) {
    const v = vlagUit(r);
    const isActief = effectiefActief(v);
    standen[v.sleutel] = isActief;
    if (isActief) actief += 1;
    const gearchOp = r.gearchiveerd_op ? new Date(String(r.gearchiveerd_op)).toISOString() : null;
    const isGearchiveerd = Boolean(gearchOp);
    const regel = vlagRegel(v.sleutel);
    if (!regel) onbekendeSleutels.push(v.sleutel);
    if (moetVlagOpruimen({ gearchiveerd: isGearchiveerd, gearchiveerd_op: gearchOp }, nu) || regel?.status === 'opruimen') {
      opruimenKandidaten.push({ sleutel: v.sleutel, gearchiveerdOp: gearchOp });
    }
  }

  const validatie = valideerVlaggenCombinatie(standen);
  const verouderdActief = validatie.waarschuwingen
    .filter((w) => w.code === 'VLAG_VEROUDERD')
    .map((w) => ({ sleutel: w.sleutel, vervanger: w.vervanger, redenUk: w.redenUk, redenNl: w.redenNl }));

  return {
    tijdstip: nu,
    totaal: rows.length,
    actief,
    validatie,
    verouderdActief,
    opruimenKandidaten,
    onbekendeSleutels,
  };
}

export async function beheerDiagnostiek(u: Gebruiker, tab: string): Promise<VlagDiagnostiek> {
  if (!isEigenaar(u)) {
    const { beheren, testen: magTesten } = await rechten(u, tab);
    if (!beheren && !magTesten) fout('TECH_FLAGS_VEREIST', 403);
  }
  const alle = await alleVlagRijen();
  return bouwDiagnostiekVanRijen(alle);
}

async function valideerEnAuditWijziging(u: Gebruiker, voorgesteld: Vlag): Promise<void> {
  const alle = await alleVlagRijen();
  const standen: Record<string, boolean> = {};
  for (const r of alle) {
    const v = vlagUit(r);
    standen[v.sleutel] = v.sleutel === voorgesteld.sleutel ? effectiefActief(voorgesteld) : effectiefActief(v);
  }
  standen[voorgesteld.sleutel] = effectiefActief(voorgesteld);

  const res = valideerVlaggenCombinatie(standen);
  const cLijst = res.conflicten.filter((c) => c.sleutel === voorgesteld.sleutel || c.tegenhanger === voorgesteld.sleutel);
  if (cLijst.length > 0) {
    const conflictSleutels = cLijst.map((x) => (x.sleutel === voorgesteld.sleutel ? x.tegenhanger : x.sleutel));
    await audit(u.id, 'owner.flags.conflict_geweigerd', {
      sleutel: voorgesteld.sleutel,
      code: 'VLAG_CONFLICT',
      tegenhangers: conflictSleutels,
    }, 'rejected');
    throw new VlagFout('VLAG_CONFLICT', 409, {
      sleutel: voorgesteld.sleutel,
      conflicten: cLijst,
      conflictSleutels,
      redenUk: cLijst.map((x) => x.redenUk).join(' '),
      redenNl: cLijst.map((x) => x.redenNl).join(' '),
    });
  }

  const vLijst = res.ontbrekendeVereisten.filter((d) => d.sleutel === voorgesteld.sleutel || d.vereist === voorgesteld.sleutel);
  if (vLijst.length > 0) {
    const vereisteSleutels = vLijst.map((x) => (x.sleutel === voorgesteld.sleutel ? x.vereist : x.sleutel));
    await audit(u.id, 'owner.flags.conflict_geweigerd', {
      sleutel: voorgesteld.sleutel,
      code: 'VLAG_VEREIST_ONTBREEKT',
      vereisten: vLijst.map((x) => ({ sleutel: x.sleutel, vereist: x.vereist })),
    }, 'rejected');
    throw new VlagFout('VLAG_VEREIST_ONTBREEKT', 409, {
      sleutel: voorgesteld.sleutel,
      ontbrekendeVereisten: vLijst,
      ontbreekt: vLijst,
      vereisteSleutels,
      redenUk: vLijst.map((x) => x.redenUk).join(' '),
      redenNl: vLijst.map((x) => x.redenNl).join(' '),
    });
  }
}

/** Lijst voor het venster «Прапорці»: alleen in een actief technisch profiel met diensten.beheren of flags.test. */
export async function beheerLijst(u: Gebruiker, tab: string) {
  const { a, beheren, testen } = await rechten(u, tab);
  if (!beheren && !testen) fout('TECH_FLAGS_VEREIST', 403);
  const [alleRijen, v, t] = await Promise.all([alleVlagRijen(), vlaggen(), eigenTests(u.id)]);
  const mails = beheren ? await emailsVan([...new Set([...v.values()].flatMap((x) => x.gebruikers))]) : new Map<string, string>();
  const diagnostiek = bouwDiagnostiekVanRijen(alleRijen);
  return {
    magBeheren: beheren, magTesten: testen, testTot: testEinde(a!.eind),
    rollen: a!.rollen, eigenaar: isEigenaar(u),
    diagnostiek,
    vlaggen: [...v.values()].map((x) => {
      const gearch = gearchiveerd.get(x.sleutel) === true;
      const gearchOp = gearchiveerdOp.get(x.sleutel) ?? null;
      return {
        sleutel: x.sleutel, omschrijving: x.omschrijving, aan: x.aan, standaard: x.standaard, percentage: x.percentage,
        // Testers zien alleen het aantal gerichte gebruikers, niet wie (dat is beheer).
        gebruikers: beheren ? x.gebruikers.map((id) => mails.get(id) || id) : [], aantalGebruikers: x.gebruikers.length,
        voorMij: evalueer(x.sleutel, x, u.id, t.get(x.sleutel)?.waarde ?? null),
        mijnTest: t.has(x.sleutel) ? t.get(x.sleutel)!.waarde : null,
        mijnTestTot: t.get(x.sleutel)?.tot ?? null,
        ikInLijst: x.gebruikers.includes(u.id), alleenIk: x.gebruikers.length === 1 && x.gebruikers[0] === u.id,
        voorIedereen: voorIedereen(x), gearchiveerd: gearch,
        gearchiveerd_op: gearchOp,
        regel: vlagRegel(x.sleutel) ?? VLAG_REGELS[x.sleutel] ?? null,
        opruimenNodig: moetVlagOpruimen({ gearchiveerd: gearch, gearchiveerd_op: gearchOp }),
      };
    }),
  };
}

async function idsVanEmails(emails: unknown): Promise<string[]> {
  if (!Array.isArray(emails) || emails.length > MAX_GEBRUIKERS) fout('GEBRUIKERS_ONGELDIG');
  const schoon = [...new Set((emails as unknown[]).map((e) => String(e ?? '').trim().toLowerCase()).filter(Boolean))];
  if (schoon.some((e) => !isEmailAdres(e, 200)) /* SEC-002 (aanv-gat-c-02): lengte eerst, lineair */) fout('EMAIL_ONGELDIG');
  if (!schoon.length) return [];
  const rows = (await sys().query(`SELECT id, lower(data->>'email') AS email FROM app.records WHERE tbl = 'users' AND lower(data->>'email') = ANY($1::text[])
      AND COALESCE((data->>'deletedAt')::numeric, 0) = 0`, [schoon])).rows;
  const per = new Map<string, string[]>();
  for (const r of rows) per.set(String(r.email), [...(per.get(String(r.email)) ?? []), String(r.id)]);
  const onbekend = schoon.filter((e) => (per.get(e)?.length ?? 0) !== 1);
  if (onbekend.length) throw new TechFout(`GEBRUIKER_NIET_GEVONDEN:${onbekend[0]}`, 404);
  return schoon.map((e) => per.get(e)![0]);
}

/** Aanmaken of wijzigen (diensten.beheren). Gebruikers komen als e-mail binnen en worden id's. */
async function zettenIntern(u: Gebruiker, tab: string, input: Record<string, unknown>) {
  const { beheren } = await rechten(u, tab);
  if (!beheren) fout('TECH_FLAGS_BEHEER_VEREIST', 403);
  const gebruikers = await idsVanEmails(input.gebruikers ?? []);
  const v: Vlag = {
    sleutel: String(input.sleutel ?? ''), omschrijving: String(input.omschrijving ?? '').trim(),
    aan: input.aan === true, standaard: input.standaard === true, percentage: Number(input.percentage ?? 0), gebruikers,
  };
  const f = vlagFout(v);
  if (f) fout(f);
  await valideerEnAuditWijziging(u, v);
  const r = (await sys().query(`INSERT INTO app.feature_flags (sleutel, omschrijving, aan, standaard, percentage, gebruikers, gewijzigd_door)
      VALUES ($1, $2, $3, $4, $5, $6, $7)
      ON CONFLICT (sleutel) DO UPDATE SET omschrijving = EXCLUDED.omschrijving, aan = EXCLUDED.aan, standaard = EXCLUDED.standaard,
        percentage = EXCLUDED.percentage, gebruikers = EXCLUDED.gebruikers, gewijzigd_door = EXCLUDED.gewijzigd_door, gewijzigd_op = now()
      RETURNING (xmax = 0) AS nieuw`, [v.sleutel, v.omschrijving, v.aan, v.standaard, v.percentage, v.gebruikers, u.id])).rows[0];
  if (!voorIedereen(v)) await sys().query('UPDATE app.feature_flags SET gearchiveerd_op = NULL WHERE sleutel = $1', [v.sleutel]);
  vlagGeheugenLeeg();
  await audit(u.id, 'owner.flags.gewijzigd', { sleutel: v.sleutel, nieuw: r?.nieuw === true, aan: v.aan, standaard: v.standaard, percentage: v.percentage, gebruikers: v.gebruikers.length });
  return beheerLijst(u, tab);
}

/**
 * Eén stand in gewone woorden (venster «Перемикачі функцій», 20261028). Vertaalt naar dezelfde velden als «zetten»:
 *  uit   → hoofdschakelaar uit (lijst en procent blijven bewaard, zodat «terug aan» niets kwijt is);
 *  mij   → aan, alleen de beheerder zelf in de lijst, geen procent, standaard uit;
 *  lijst → aan, precies deze e-mails, geen procent, standaard uit;
 *  deel  → aan, procent 1–99, standaard uit (lijst blijft: die mensen houden het);
 *  alle  → aan, procent 0, standaard aan (lijst blijft).
 * Niet meer «voor iedereen» → uit het archief. Geen nieuwe berekening: evalueer blijft de enige regel.
 */
export const STANDEN = ['uit', 'mij', 'lijst', 'deel', 'alle'] as const;
export type Stand = typeof STANDEN[number];
async function standZettenIntern(u: Gebruiker, tab: string, input: Record<string, unknown>) {
  const { beheren } = await rechten(u, tab);
  if (!beheren) fout('TECH_FLAGS_BEHEER_VEREIST', 403);
  const s = String(input.sleutel ?? '');
  if (!SLEUTEL_RE.test(s)) fout('SLEUTEL_ONGELDIG');
  const stand = String(input.stand ?? '') as Stand;
  if (!STANDEN.includes(stand)) fout('STAND_ONGELDIG');
  const oud = (await vlaggen([s])).get(s);
  if (!oud) fout('VLAG_NIET_GEVONDEN', 404);
  const v: Vlag = { ...oud! };
  if (stand === 'uit') v.aan = false;
  else if (stand === 'mij') Object.assign(v, { aan: true, gebruikers: [u.id], percentage: 0, standaard: false });
  else if (stand === 'lijst') {
    const ids = await idsVanEmails(input.gebruikers ?? []);
    if (!ids.length) fout('LIJST_LEEG');
    Object.assign(v, { aan: true, gebruikers: ids, percentage: 0, standaard: false });
  } else if (stand === 'deel') {
    const p = Number(input.percentage);
    if (!Number.isInteger(p) || p < 1 || p > 99) fout('PERCENTAGE_ONGELDIG');
    Object.assign(v, { aan: true, percentage: p, standaard: false });
  } else Object.assign(v, { aan: true, percentage: 0, standaard: true });
  const f = vlagFout(v);
  if (f) fout(f);
  await valideerEnAuditWijziging(u, v);
  await sys().query(`UPDATE app.feature_flags SET aan = $2, standaard = $3, percentage = $4, gebruikers = $5, gewijzigd_door = $6, gewijzigd_op = now(),
      gearchiveerd_op = CASE WHEN $7 THEN gearchiveerd_op ELSE NULL END WHERE sleutel = $1`,
    [s, v.aan, v.standaard, v.percentage, v.gebruikers, u.id, voorIedereen(v)]);
  vlagGeheugenLeeg();
  await audit(u.id, 'owner.flags.stand', { sleutel: s, stand, percentage: v.percentage, gebruikers: v.gebruikers.length });
  return beheerLijst(u, tab);
}

/** Archief: alleen weergave. In het archief zetten mag alleen als de functie voor iedereen aan staat (anders verdwijnt iets halfs uit beeld). */
async function archiverenIntern(u: Gebruiker, tab: string, sleutel: unknown, inArchief: unknown) {
  const { beheren } = await rechten(u, tab);
  if (!beheren) fout('TECH_FLAGS_BEHEER_VEREIST', 403);
  const s = String(sleutel ?? '');
  if (!SLEUTEL_RE.test(s)) fout('SLEUTEL_ONGELDIG');
  if (typeof inArchief !== 'boolean') fout('WAARDE_ONGELDIG');
  const v = (await vlaggen([s])).get(s);
  if (!v) fout('VLAG_NIET_GEVONDEN', 404);
  if (inArchief && !voorIedereen(v!)) fout('ARCHIEF_ALLEEN_VOOR_IEDEREEN');
  await sys().query(`UPDATE app.feature_flags SET gearchiveerd_op = ${inArchief ? 'now()' : 'NULL'}, gewijzigd_door = $2, gewijzigd_op = now() WHERE sleutel = $1`, [s, u.id]);
  vlagGeheugenLeeg();
  await audit(u.id, 'owner.flags.archief', { sleutel: s, inArchief });
  return beheerLijst(u, tab);
}

async function verwijderenIntern(u: Gebruiker, tab: string, sleutel: unknown) {
  const { beheren } = await rechten(u, tab);
  if (!beheren) fout('TECH_FLAGS_BEHEER_VEREIST', 403);
  const s = String(sleutel ?? '');
  if (!SLEUTEL_RE.test(s)) fout('SLEUTEL_ONGELDIG');
  const alle = await alleVlagRijen();
  const standen: Record<string, boolean> = {};
  for (const r of alle) {
    const v = vlagUit(r);
    standen[v.sleutel] = v.sleutel === s ? false : effectiefActief(v);
  }
  const res = valideerVlaggenCombinatie(standen);
  const afh = res.ontbrekendeVereisten.filter((d) => d.vereist === s);
  if (afh.length > 0) {
    await audit(u.id, 'owner.flags.conflict_geweigerd', {
      sleutel: s,
      code: 'VLAG_VEREIST_ONTBREEKT',
      vereisten: afh.map((x) => ({ sleutel: x.sleutel, vereist: x.vereist })),
    }, 'rejected');
    throw new VlagFout('VLAG_VEREIST_ONTBREEKT', 409, {
      sleutel: s,
      ontbrekendeVereisten: afh,
      ontbreekt: afh,
      vereisteSleutels: afh.map((x) => x.sleutel),
      redenUk: afh.map((x) => x.redenUk).join(' '),
      redenNl: afh.map((x) => x.redenNl).join(' '),
    });
  }
  const n = (await sys().query('DELETE FROM app.feature_flags WHERE sleutel = $1', [s])).rowCount ?? 0;
  if (!n) fout('VLAG_NIET_GEVONDEN', 404);
  vlagGeheugenLeeg();
  await audit(u.id, 'owner.flags.verwijderd', { sleutel: s });
  return beheerLijst(u, tab);
}

/** Test voor zichzelf (flags.test): waarde true/false tot het einde van de activering; null = test weg. */
async function testenIntern(u: Gebruiker, tab: string, sleutel: unknown, waarde: unknown) {
  const { a, testen: mag } = await rechten(u, tab);
  // Geen lopend technisch profiel in dit tabblad (verlopen, gepauzeerd, verlaten): dat is iets anders dan «rol mist het recht».
  if (!a) fout('TECH_PROFIEL_NIET_ACTIEF', 403);
  if (!mag) fout('TECH_FLAGS_TEST_VEREIST', 403);
  const s = String(sleutel ?? '');
  if (!SLEUTEL_RE.test(s)) fout('SLEUTEL_ONGELDIG');
  if (waarde === null) {
    await sys().query('DELETE FROM app.feature_flag_tests WHERE user_id = $1 AND sleutel = $2', [u.id, s]);
  } else {
    if (typeof waarde !== 'boolean') fout('WAARDE_ONGELDIG');
    const r = await sys().query(`INSERT INTO app.feature_flag_tests (user_id, sleutel, waarde, tot)
        SELECT $1, sleutel, $3, to_timestamp($4 / 1000.0) FROM app.feature_flags WHERE sleutel = $2
        ON CONFLICT (user_id, sleutel) DO UPDATE SET waarde = EXCLUDED.waarde, gezet_op = now(), tot = EXCLUDED.tot`, [u.id, s, waarde, testEinde(a!.eind)]);
    if (!r.rowCount) fout('VLAG_NIET_GEVONDEN', 404);
  }
  await audit(u.id, 'owner.flags.getest', { sleutel: s, waarde, tot: waarde === null ? null : testEinde(a!.eind) });
  return beheerLijst(u, tab);
}

// ---------------------------------------------------------------- routes
type SessionOk = { user: Gebruiker; service: string };
type RequireSession = (event: Record<string, unknown>, body: unknown) => Promise<SessionOk | { errorCode: string }>;
type Ctx = { event: Record<string, unknown>; body: unknown; params?: Record<string, string> };
const bodyOf = (b: unknown) => (b && typeof b === 'object' ? b as Record<string, unknown> : {});

export type FlagsRoutesOpties = {
  extraActiefVoorGebruiker?: Record<string, (u: Gebruiker) => Promise<boolean>>;
};

export function flagsRoutes(
  requireSession: RequireSession,
  opties?: FlagsRoutesOpties,
): Record<string, RouterMiddleware[]> {
  const berekenenVoorGebruiker = async (u: Gebruiker, sleutels?: unknown): Promise<Uitkomst[]> => {
    const lijst = await berekenen(u, sleutels);
    const extra = opties?.extraActiefVoorGebruiker;
    if (!extra) return lijst;
    let kopie: Uitkomst[] | null = null;
    for (let i = 0; i < lijst.length; i += 1) {
      const item = lijst[i];
      if (item.value === true || item.errorCode) continue;
      const fn = extra[item.key];
      if (!fn) continue;
      if (await fn(u).catch(() => false)) {
        if (!kopie) kopie = [...lijst];
        kopie[i] = {
          key: item.key,
          value: true,
          variant: 'aan',
          reason: 'TARGETING_MATCH',
          ...(item.metadata ? { metadata: item.metadata } : {}),
        };
      }
    }
    return kopie ?? lijst;
  };
  const gate = (run: (ctx: Ctx, u: Gebruiker, b: Record<string, unknown>) => Promise<ReturnType<typeof json>>) => (async (raw) => {
    const ctx = raw as unknown as Ctx;
    const auth = await requireSession(ctx.event, ctx.body);
    if ('errorCode' in auth) return error(auth.errorCode, 401);
    if (auth.user.status !== 'approved' && !isEigenaar(auth.user)) return error('ACCOUNT_NOT_APPROVED', 403);
    try { return await run(ctx, auth.user, bodyOf(ctx.body)); }
    catch (err) {
      if (err instanceof VlagFout && err.details) return json({ error: err.code, ...err.details }, err.status);
      if (err instanceof TechFout) return error(err.code, err.status);
      // Geen kale «Internal server error» meer: een vaste code die het venster in gewone woorden uitlegt; details alleen in het serverlog.
      console.error('[vlaggen] onverwachte fout', err);
      return error('VLAG_SERVERFOUT', 500);
    }
  }) as RouterMiddleware;
  // OpenFeature Remote Evaluation Protocol (OFREP): antwoordvorm van de spec; een OFREP-provider met baseUrl https://<host>/api werkt.
  const ofrep = (x: Uitkomst) => ({ key: x.key, value: x.value, reason: x.reason, variant: x.variant, ...(x.errorCode ? { errorCode: x.errorCode, errorDetails: 'flag not found' } : {}), metadata: x.metadata ?? {} });
  return {
    'POST /api/flags': [gate(async (_ctx, u, b) => json({ vlaggen: await berekenenVoorGebruiker(u, b.sleutels) }))],
    'POST /api/ofrep/v1/evaluate/flags': [gate(async (_ctx, u) => json({ flags: (await berekenenVoorGebruiker(u)).map(ofrep) }))],
    'POST /api/ofrep/v1/evaluate/flags/:key': [gate(async (ctx, u) => {
      const key = String(ctx.params?.key ?? '');
      if (!SLEUTEL_RE.test(key)) return json({ key, errorCode: 'INVALID_CONTEXT', errorDetails: 'invalid flag key' }, 400);
      const [x] = await berekenenVoorGebruiker(u, [key]);
      return x.errorCode ? json(ofrep(x), 404) : json(ofrep(x));
    })],
    'POST /api/beheer/flags': [gate(async (_ctx, u, b) => json(await beheerLijst(u, String(b.tabContext || ''))))],
    'POST /api/beheer/flags/lijst': [gate(async (_ctx, u, b) => json(await beheerLijst(u, String(b.tabContext || ''))))],
    'POST /api/beheer/flags/diagnostiek': [gate(async (_ctx, u, b) => json(await beheerDiagnostiek(u, String(b.tabContext || ''))))],
    'POST /api/beheer/flags/zetten': [gate(async (_ctx, u, b) => json(await zetten(u, String(b.tabContext || ''), bodyOf(b.vlag))))],
    'POST /api/beheer/flags/stand': [gate(async (_ctx, u, b) => json(await standZetten(u, String(b.tabContext || ''), b)))],
    'POST /api/beheer/flags/archief': [gate(async (_ctx, u, b) => json(await archiveren(u, String(b.tabContext || ''), b.sleutel, b.inArchief)))],
    'POST /api/beheer/flags/verwijderen': [gate(async (_ctx, u, b) => json(await verwijderen(u, String(b.tabContext || ''), b.sleutel)))],
    'POST /api/beheer/flags/test': [gate(async (_ctx, u, b) => json(await testen(u, String(b.tabContext || ''), b.sleutel, b.waarde === undefined ? null : b.waarde)))],
  };
}

/** VLAG-001: після зміни прапорця пам'ять прапорців очищається (навіть якщо зміна не вдалася). */
export async function zetten(...a: Parameters<typeof zettenIntern>): ReturnType<typeof zettenIntern> {
  try { return await zettenIntern(...a); } finally { vlagGeheugenLeeg(); }
}

/** VLAG-001: після зміни прапорця пам'ять прапорців очищається (навіть якщо зміна не вдалася). */
export async function standZetten(...a: Parameters<typeof standZettenIntern>): ReturnType<typeof standZettenIntern> {
  try { return await standZettenIntern(...a); } finally { vlagGeheugenLeeg(); }
}

/** VLAG-001: після зміни прапорця пам'ять прапорців очищається (навіть якщо зміна не вдалася). */
export async function archiveren(...a: Parameters<typeof archiverenIntern>): ReturnType<typeof archiverenIntern> {
  try { return await archiverenIntern(...a); } finally { vlagGeheugenLeeg(); }
}

/** VLAG-001: після зміни прапорця пам'ять прапорців очищається (навіть якщо зміна не вдалася). */
export async function verwijderen(...a: Parameters<typeof verwijderenIntern>): ReturnType<typeof verwijderenIntern> {
  try { return await verwijderenIntern(...a); } finally { vlagGeheugenLeeg(); }
}

/** VLAG-001: після зміни особистої перевірки пам'ять прапорців очищається. */
export async function testen(...a: Parameters<typeof testenIntern>): ReturnType<typeof testenIntern> {
  try { return await testenIntern(...a); } finally { vlagGeheugenLeeg(); }
}
