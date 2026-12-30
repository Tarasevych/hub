// TELEGRAM-AANMELDEN v1 — DE centrale poort. Elke bewaakte route roept poort() aan via bewaakt(); er bestaat geen andere weg.
// tests/eenheid/telegram-beleid-poort.test.ts somt alle routes van backend/telegram-aanmelden/routes.ts op en faalt als een
// niet-publieke route niet door bewaakt() of alleenSessie() (lezen van eigen gegevens) loopt.
//
// Wat telt als «voldaan» voor een handeling in DEZE sessie:
//   toegangssleutel  — passkeyStapOpGeldig (backend/stap-op.ts): binnen 5 minuten op deze sessie met een eigen toegangssleutel bevestigd.
//              Google, TOTP, herstelcode of «onthouden browser» tellen NIET (gevoelige handelingen: punt D).
//   telegram — een rij in app.tg_bevestigingen (methode telegram) voor dezelfde gebruiker + sessie + handeling, bevestigd binnen
//              5 minuten met een tik in Telegram op een eenmalige knop, nog niet gebruikt;
//   code     — idem met methode code (geheime code op de site ingevoerd, nooit in de chat).
// Een sessie die via Telegram is aangemaakt krijgt GEEN extra bevestiging (backend/index.ts geeft voor Telegram geen Google-tijd door),
// dus alles wat gevoelig is vraagt daar vanzelf nog een toegangssleutel.
import { passkeyStapOpGeldig, stapOpSessieId, type StapOpAuth } from '../stap-op';
import { passkeyRp } from '../toegangssleutels';
import { actieSoorten, instellingen, sql } from './opslag';
// APPARAAT-001: vierde methode «apparaat» (bevestigen vanaf een ander apparaat) in dezelfde poort; geen tweede waarheid.
import { apparaatBeschikbaar, voldaan as apparaatVoldaan, verbruik as apparaatVerbruik } from '../apparaat-bevestiging/kern';
import { plaatsEisSchoon, type PlaatsEisMethode } from '../../shared/aanmeld-plaats-eis';
import type { Reden } from '../../shared/telegram-aanmelden/redenen';
import { eisZonderTelegram, eisVan, beoordeel, werkelijkeEis, type ActieSoort, type Beoordeling, type KeuzeId, type Methode } from '../../shared/telegram-aanmelden/beleid';

export const BEVESTIGING_GELDIG_MS = 5 * 60 * 1000;
export type PoortAuth = StapOpAuth & { user: { id: string; role?: string; email?: string } };

/** TELEGRAM-004 (0299): bij welke aanmeldmethoden eist dit account de plaats van het toestel? Standaard bij geen enkele. */
export async function plaatsEisMethoden(userId: string): Promise<PlaatsEisMethode[]> {
  const [r] = await sql<{ p: string[] }>('SELECT plaats_eis AS p FROM app.tg_matrix WHERE user_id = $1', [userId]);
  return plaatsEisSchoon(r?.p);
}
export async function plaatsEisZetten(userId: string, methoden: readonly string[]): Promise<PlaatsEisMethode[]> {
  const schoon = plaatsEisSchoon(methoden);
  await sql("INSERT INTO app.tg_matrix (user_id, keuzes, plaats_eis) VALUES ($1,'{}'::jsonb,$2) ON CONFLICT (user_id) DO UPDATE SET plaats_eis = EXCLUDED.plaats_eis, gewijzigd_op = now()", [userId, schoon]);
  return schoon;
}
/** Eist dit account de plaats bij DEZE methode? (zonder methode: Telegram — de eerste vorm van de eis) */
export async function plaatsVerplicht(userId: string, methode: PlaatsEisMethode = 'telegram'): Promise<boolean> {
  return (await plaatsEisMethoden(userId)).includes(methode);
}
/** Eén methode aan of uit, de andere blijven zoals ze waren. */
export async function plaatsVerplichtZetten(userId: string, aan: boolean, methode: PlaatsEisMethode = 'telegram'): Promise<void> {
  const nu = new Set<string>(await plaatsEisMethoden(userId));
  if (aan) nu.add(methode); else nu.delete(methode);
  await plaatsEisZetten(userId, [...nu]);
}

/** HERSTEL-001 (TG-2): mag deze gebruiker een actief aanmeldverzoek rechtstreeks in de bot oproepen zonder sitelink? Standaard UIT (false). */
export async function rechtstreeksBevestigenVoor(userId: string): Promise<boolean> {
  const [r] = await sql<{ aan: boolean }>('SELECT rechtstreeks_bevestigen AS aan FROM app.tg_matrix WHERE user_id = $1', [userId]);
  return r?.aan === true;
}
export async function rechtstreeksBevestigenZetten(userId: string, aan: boolean): Promise<boolean> {
  const waarde = aan === true;
  await sql(
    "INSERT INTO app.tg_matrix (user_id, keuzes, rechtstreeks_bevestigen) VALUES ($1,'{}'::jsonb,$2) ON CONFLICT (user_id) DO UPDATE SET rechtstreeks_bevestigen = EXCLUDED.rechtstreeks_bevestigen, gewijzigd_op = now()",
    [userId, waarde],
  );
  return waarde;
}

export async function keuzesVan(userId: string): Promise<Record<string, KeuzeId>> {
  const [r] = await sql<{ keuzes: Record<string, KeuzeId> }>('SELECT keuzes FROM app.tg_matrix WHERE user_id = $1', [userId]);
  return r?.keuzes && typeof r.keuzes === 'object' ? r.keuzes : {};
}

export async function soortVan(actie: string): Promise<ActieSoort | null> {
  return (await actieSoorten()).find((s) => s.sleutel === actie) ?? null;
}

export async function eisVoor(userId: string, actie: string) {
  const soort = await soortVan(actie);
  if (!soort) return null;
  const inst = await instellingen();
  const keuzes = await keuzesVan(userId);
  return { soort, eis: werkelijkeEis(soort, keuzes[actie], { codeVerplicht: inst.code.verplichtVoor.includes(actie) }) };
}

/** Welke methoden heeft deze gebruiker en werken ze nu? Met de ECHTE reden per methode die niet werkt (nooit een stille «nee»). */
export async function beschikbaarMetRedenen(userId: string, rol?: string): Promise<{ set: Set<Methode>; redenen: Reden[] }> {
  const uit = new Set<Methode>();
  const redenen: Reden[] = [];
  // Ander apparaat: vlag, noodschakelaar, voorkeur, teller én minstens één andere levende browser (backend/apparaat-bevestiging/kern.ts).
  if (await apparaatBeschikbaar(userId, rol).catch(() => false)) uit.add('apparaat'); else redenen.push({ methode: 'apparaat', code: 'APPARAAT_NIET_BESCHIKBAAR' });
  const inst = await instellingen();
  const [tg] = await sql("SELECT count(*)::int AS n FROM app.tg_koppelingen WHERE user_id = $1 AND stand = 'actief' AND 'bevestigen' = ANY(rechten)", [userId]);
  const [st] = await sql<{ stand: string; soort: string }>("SELECT stand, soort FROM app.tg_status WHERE methode = 'telegram'");
  const telegramWerkt = !st || st.stand === 'werkt' || st.stand === 'traag' || st.stand === 'onbekend';
  const [c] = await sql<{ uitgeschakeld: boolean; pauze_tot: Date | null; reden: string }>('SELECT uitgeschakeld, pauze_tot, reden FROM app.tg_geheime_codes WHERE user_id = $1', [userId]);
  // Te veel foute codes of een code in de chat gezien: Telegram-bevestiging staat uit tot een aanmelding met toegangssleutel (punt F).
  const telegramGesloten = !!c && c.uitgeschakeld && (c.reden === 'te-veel-pogingen' || c.reden === 'in-chat-gezien' || c.reden === 'alarm');
  if (inst.aan && Number(tg?.n || 0) > 0 && telegramWerkt && !telegramGesloten) uit.add('telegram');
  else redenen.push({ methode: 'telegram', code: !inst.aan ? 'TELEGRAM_UIT' : Number(tg?.n || 0) === 0 ? 'TELEGRAM_NIET_GEKOPPELD' : !telegramWerkt ? 'TELEGRAM_STORING' : 'TELEGRAM_GESLOTEN' });
  let pkFout = false;
  const [pk] = await sql('SELECT count(*)::int AS n FROM app.passkeys WHERE user_id = $1 AND rp_id = $2', [userId, passkeyRp().rpId]).catch((e: unknown) => {
    pkFout = true;
    console.error('[poort] controle toegangssleutels mislukt (PASSKEY_CONTROLE_MISLUKT):', e instanceof Error ? e.message : String(e));
    return [{ n: 0 }];
  });
  if (Number(pk?.n || 0) > 0) uit.add('passkey'); else redenen.push({ methode: 'passkey', code: pkFout ? 'PASSKEY_CONTROLE_MISLUKT' : 'PASSKEY_GEEN_SLEUTEL' });
  if (c && !c.uitgeschakeld && (!c.pauze_tot || new Date(c.pauze_tot).getTime() < Date.now())) uit.add('code');
  else redenen.push({ methode: 'code', code: c && !c.uitgeschakeld ? 'CODE_PAUZE' : 'CODE_NIET_INGESTELD' });
  return { set: uit, redenen };
}

export async function beschikbaarVoor(userId: string, rol?: string): Promise<Set<Methode>> {
  return (await beschikbaarMetRedenen(userId, rol)).set;
}

export async function voldaanVoor(auth: PoortAuth, actie: string, nu = Date.now()): Promise<Set<Methode>> {
  const uit = new Set<Methode>();
  if (await passkeyStapOpGeldig(auth, nu)) uit.add('passkey');
  const sessie = stapOpSessieId(auth);
  if (sessie) {
    const rijen = await sql<{ methode: Methode }>(`SELECT DISTINCT methode FROM app.tg_bevestigingen WHERE user_id = $1 AND sessie_id = $2 AND actie = $3
      AND stand = 'bevestigd' AND bevestigd_op > $4`, [auth.user.id, sessie, actie, new Date(nu - BEVESTIGING_GELDIG_MS)]);
    for (const r of rijen) uit.add(r.methode);
    if (await apparaatVoldaan(auth.user.id, sessie, actie, nu).catch(() => false)) uit.add('apparaat');
  }
  return uit;
}

export type PoortUitkomst = { ok: true; beoordeling: Beoordeling } | { ok: false; status: number; fout: string; beoordeling: Beoordeling | null; redenen?: Reden[]; vanGebruiker?: boolean };

/** DE beslissing. Volgorde: onbekende handeling → weigeren; dan beoordeel(); toegangssleutel eerst (de browser opent het venster vanzelf). */
export async function poort(auth: PoortAuth, actie: string): Promise<PoortUitkomst> {
  const e = await eisVoor(auth.user.id, actie);
  if (!e) return { ok: false, status: 400, fout: 'ONBEKENDE_ACTIE', beoordeling: null };
  const bv = await beschikbaarMetRedenen(auth.user.id, auth.user.role);
  // Telegram blijft een optie voor het koppelen alleen als er al een Telegram gekoppeld is.
  const nietGekoppeld = bv.redenen.some((r) => r.methode === 'telegram' && r.code === 'TELEGRAM_NIET_GEKOPPELD');
  const eis = actie === 'koppelen' && nietGekoppeld ? eisZonderTelegram(e.eis, eisVan(e.soort.minimum)) : e.eis;
  const b = beoordeel(eis, await voldaanVoor(auth, actie), bv.set);
  if (b.toegestaan) return { ok: true, beoordeling: b };
  // ALLE niet-werkende methoden met reden (niets verborgen); die de handeling zelf vraagt zijn gemarkeerd.
  const inEis = new Set(b.eis.flat());
  const redenen: Reden[] = bv.redenen.map((r) => ({ ...r, inEis: inEis.has(r.methode) }));
  const vanGebruiker = !!(await keuzesVan(auth.user.id))[actie];
  if (b.geblokkeerd) return { ok: false, status: 409, fout: 'METHODE_ONBESCHIKBAAR', beoordeling: b, redenen, vanGebruiker };
  if (b.ontbreekt.includes('passkey')) return { ok: false, status: 403, fout: 'STEP_UP_PASSKEY_REQUIRED', beoordeling: b, redenen, vanGebruiker };
  return { ok: false, status: 403, fout: 'TELEGRAM_BEVESTIGING_NODIG', beoordeling: b, redenen, vanGebruiker };
}

/** Na een geslaagde handeling: Telegram- en codebevestigingen voor deze handeling zijn verbruikt (eenmalig). */
export async function verbruik(auth: PoortAuth, actie: string): Promise<void> {
  const sessie = stapOpSessieId(auth);
  if (!sessie) return;
  await sql("UPDATE app.tg_bevestigingen SET stand = 'gebruikt' WHERE user_id = $1 AND sessie_id = $2 AND actie = $3 AND stand = 'bevestigd'", [auth.user.id, sessie, actie]);
  await apparaatVerbruik(auth.user.id, sessie, actie).catch(() => undefined);
}

/** Merkteken op routes die door de poort lopen (de test leest het uit). */
export const BEWAAKT = Symbol.for('telegram-aanmelden.bewaakt');
export const ALLEEN_SESSIE = Symbol.for('telegram-aanmelden.alleen-sessie');
export const OPENBAAR = Symbol.for('telegram-aanmelden.openbaar');
