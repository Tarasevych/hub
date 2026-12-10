// PROACTIEF-002 (10.12.2026) — voorstellen (acties naar buiten) en hun uitvoering.
// • Elke actie naar buiten begint als voorstel «wacht-op-eigenaar», BEHALVE als er voor die bron een geldige toestemming
//   RECHT_VAN_VOORSTEL[soort] bestaat: dan «goedgekeurd» door «toestemming» en meteen uitgevoerd via DEZELFDE functie als na een
//   handmatig «Схвалити» (voerUit), met dezelfde controles (hash, geheimschrift, versie). Nooit opnieuw vragen als er al toestemming is.
// • Parameters alleen als geheimschrift (verzegel, v1./dek1.); de client krijgt beschrijving en hash.
// • Precies één keer: de overgang naar «bezig» is één UPDATE … WHERE status IN (…) RETURNING; de agenda-aanroep draagt bovendien
//   de idempotente sleutel «proactief-<id>» (koppelClaim in backend/agenda-google.ts).
// • Agenda: versieconflict → niets overschreven, het voorstel blijft wachten. Terugdraaien zet de oude tijd terug, ook met versiecontrole.
import { createHash } from 'node:crypto';
import type { Q } from './poort';
import { fout } from './poort';
import { schrijfJournaal } from './journaal';
import { voorstelVan, type VoorstelRij, UUID_RE } from './opslag';
import { actieveToestemming } from './toestemming';
import { verzegel, ontzegel } from '../sleutelkluis';
import { gebeurtenisLees, gebeurtenisWijzigen, type AgendaContext } from '../agenda-google';
import { saveDraft, sendNow, type ComposeInput } from '../mail-opstel';
import {
  RECHT_VAN_VOORSTEL, RISICO_VAN_VOORSTEL, VOORSTEL_WACHT_DAGEN, type Tweetalig, type VoorstelSoort,
} from '../../shared/proactief/model';
import type { VoorstelDetail } from '../../shared/proactief/contract';

const TABEL = 'proactief_voorstel';
const sleutelNaam = () => (process.env.AI_BEVESTIGING_SLEUTEL_V1 ? 'AI_BEVESTIGING_SLEUTEL_V1' : 'TOTP_ENCRYPTION_KEY_V1');
const aad = (userId: string, bronSleutel: string) => 'proactief|' + userId + '|prive|' + bronSleutel + '|parameters';

export type AgendaParams = { agendaId: string; gebeurtenisId: string; etag: string; tijdzone: string; oud: { begin: string; einde: string }; nieuw: { begin: string; einde: string } };
export type MailParams = ComposeInput & { localId?: string };
export type VoorstelParams = AgendaParams | MailParams;

export function voorstelHash(v: { soort: VoorstelSoort; bron: string; titel: Tweetalig; samenvatting: Tweetalig; details: VoorstelDetail[]; params: VoorstelParams }): string {
  return createHash('sha256').update(JSON.stringify([v.soort, v.bron, v.titel, v.samenvatting, v.details, v.params]), 'utf8').digest('hex');
}

// ------------------------------------------------------------------------------------------------ uitvoerders (vervangbaar in tests)
type UitvoerDeps = {
  email: (q: Q, userId: string) => Promise<string>;
  agendaLees: (ctx: AgendaContext, agendaId: string, id: string) => ReturnType<typeof gebeurtenisLees>;
  agendaWijzig: typeof gebeurtenisWijzigen;
  concept: typeof saveDraft;
  verzend: typeof sendNow;
};
const echt: UitvoerDeps = {
  email: async (q, userId) => String((await q("SELECT data->>'email' AS email FROM app.records WHERE tbl = 'users' AND id = $1", [userId]).catch(() => ({ rows: [] as any[] }))).rows[0]?.email || ''),
  agendaLees: gebeurtenisLees, agendaWijzig: gebeurtenisWijzigen, concept: saveDraft, verzend: sendNow,
};
let deps: UitvoerDeps = echt;
/** Alleen voor tests. */
export function zetUitvoerDeps(d: Partial<UitvoerDeps> | null): void { deps = d ? { ...echt, ...d } : echt; }

// ------------------------------------------------------------------------------------------------ aanmaken
export type NieuwVoorstel = { regelId: string; soort: VoorstelSoort; bron: string; bronSleutel: string; titel: Tweetalig; samenvatting: Tweetalig; details: VoorstelDetail[]; params: VoorstelParams; uiterlijk?: number };

/** Maakt het voorstel (idempotent op bronSleutel). Met geldige toestemming: meteen uitgevoerd. */
export async function maakVoorstel(q: Q, userId: string, n: NieuwVoorstel, nu: number): Promise<{ rij: VoorstelRij; nieuw: boolean; automatisch: boolean }> {
  const bestaand = (await q('SELECT * FROM app.proactief_voorstel WHERE user_id = $1 AND bron_sleutel = $2', [userId, n.bronSleutel])).rows[0];
  if (bestaand) return { rij: voorstelVan(bestaand), nieuw: false, automatisch: false };
  const hash = voorstelHash(n);
  const parameters = await verzegel({ userId, ruimte: 'prive' }, TABEL, JSON.stringify(n.params), aad(userId, n.bronSleutel), sleutelNaam());
  const verloopt = Math.min(nu + VOORSTEL_WACHT_DAGEN * 86_400_000, n.uiterlijk ?? Infinity);
  const toestemming = await actieveToestemming(q, userId, n.bron, RECHT_VAN_VOORSTEL[n.soort], nu);
  const ins = await q(
    "INSERT INTO app.proactief_voorstel (user_id, regel_id, soort, bron, bron_sleutel, titel, samenvatting, details, risico, parameters, hash, status, verloopt_op, besloten_op, besloten_door, toestemming_id) VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8::jsonb, $9, $10, $11, $12, to_timestamp($13 / 1000.0), CASE WHEN $14::uuid IS NULL THEN NULL ELSE now() END, CASE WHEN $14::uuid IS NULL THEN NULL ELSE 'toestemming' END, $14::uuid) ON CONFLICT (user_id, bron_sleutel) DO NOTHING RETURNING *",
    [userId, n.regelId, n.soort, n.bron, n.bronSleutel, JSON.stringify(n.titel), JSON.stringify(n.samenvatting), JSON.stringify(n.details), RISICO_VAN_VOORSTEL[n.soort], parameters, hash,
      toestemming ? 'goedgekeurd' : 'wacht-op-eigenaar', verloopt, toestemming ? toestemming.id : null],
  );
  if (!ins.rows[0]) return { rij: voorstelVan((await q('SELECT * FROM app.proactief_voorstel WHERE user_id = $1 AND bron_sleutel = $2', [userId, n.bronSleutel])).rows[0]), nieuw: false, automatisch: false };
  let rij = voorstelVan(ins.rows[0]);
  if (!toestemming) {
    await schrijfJournaal(q, userId, { soort: 'voorstel', regelId: n.regelId, voorstelId: rij.id, samenvatting: [
      'Нова пропозиція чекає вашого рішення: ' + n.titel[0] + '.', 'Nieuw voorstel wacht op uw besluit: ' + n.titel[1] + '.'] });
    return { rij, nieuw: true, automatisch: false };
  }
  rij = await voerUit(q, userId, rij, { door: 'toestemming', toestemmingId: toestemming.id });
  return { rij, nieuw: true, automatisch: true };
}

// ------------------------------------------------------------------------------------------------ uitvoeren (één pad voor hand en toestemming)
export type Besluit = { door: 'eigenaar' } | { door: 'toestemming'; toestemmingId: string };

export async function voerUit(q: Q, userId: string, v: VoorstelRij, b: Besluit): Promise<VoorstelRij> {
  // Precies één keer: alleen wie de overgang naar «bezig» wint, voert uit.
  const claim = await q(
    "UPDATE app.proactief_voorstel SET status = 'bezig', besloten_op = COALESCE(besloten_op, now()), besloten_door = $3, toestemming_id = COALESCE(toestemming_id, $4::uuid) WHERE user_id = $1 AND id = $2 AND status IN ('wacht-op-eigenaar', 'goedgekeurd') AND verloopt_op > now() RETURNING *",
    [userId, v.id, b.door, b.door === 'toestemming' ? b.toestemmingId : null],
  );
  if (!claim.rows[0]) fout('PROACTIEF_VOORSTEL_AL_BESLOTEN');
  const rij = voorstelVan(claim.rows[0]);
  let params: VoorstelParams;
  try { params = JSON.parse(await ontzegel({ userId, ruimte: 'prive' }, TABEL, rij.parameters, aad(userId, rij.bronSleutel), sleutelNaam())) as VoorstelParams; }
  catch { return afsluiten(q, userId, rij, 'mislukt', { fout: 'PARAMETERS_ONLEESBAAR' }, b); }
  if (voorstelHash({ soort: rij.soort, bron: rij.bron, titel: rij.titel, samenvatting: rij.samenvatting, details: rij.details, params }) !== rij.hash) {
    return afsluiten(q, userId, rij, 'mislukt', { fout: 'PARAMETERS_GEWIJZIGD' }, b);
  }
  if (rij.soort === 'agenda.verplaatsen') {
    const p = params as AgendaParams;
    const ctx = { ownerUserId: userId, email: await deps.email(q, userId) };
    const lees = await deps.agendaLees(ctx, p.agendaId, p.gebeurtenisId);
    if ('fout' in lees) return afsluiten(q, userId, rij, 'mislukt', { fout: lees.fout }, b);
    if (lees.vorm.etag && p.etag && lees.vorm.etag !== p.etag) return terugNaarWachten(q, userId, rij, 'conflict');
    const w = await deps.agendaWijzig(ctx, { sleutel: 'proactief-' + rij.id, agendaId: p.agendaId, gebeurtenisId: p.gebeurtenisId, etag: p.etag || lees.vorm.etag, vorm: { ...lees.vorm, begin: p.nieuw.begin, einde: p.nieuw.einde, tijdzone: p.tijdzone } });
    if (!w.ok && w.uitslag === 'conflict') return terugNaarWachten(q, userId, rij, 'conflict');
    if (!w.ok) return afsluiten(q, userId, rij, 'mislukt', { fout: w.fout || w.uitslag }, b);
    return afsluiten(q, userId, rij, 'uitgevoerd', { oud: p.oud, nieuw: p.nieuw, agendaId: p.agendaId, gebeurtenisId: p.gebeurtenisId, tijdzone: p.tijdzone }, b, true);
  }
  const m = params as MailParams;
  const res = rij.soort === 'mail.concept'
    ? await deps.concept(userId, { ...m, localId: m.localId || ('pai' + rij.id.replace(/-/g, '')).slice(0, 40) })
    : await deps.verzend(userId, m, 'proactief-' + rij.id);
  if ('error' in res) return afsluiten(q, userId, rij, 'mislukt', { fout: res.error }, b);
  return afsluiten(q, userId, rij, 'uitgevoerd', { gedaan: rij.soort }, b, false);
}

async function terugNaarWachten(q: Q, userId: string, rij: VoorstelRij, reden: string): Promise<VoorstelRij> {
  const r = await q("UPDATE app.proactief_voorstel SET status = 'wacht-op-eigenaar', besloten_op = NULL, besloten_door = NULL, uitkomst = uitkomst || $3::jsonb WHERE user_id = $1 AND id = $2 RETURNING *", [userId, rij.id, JSON.stringify({ laatsteReden: reden })]);
  await schrijfJournaal(q, userId, { soort: 'fout', regelId: rij.regelId, voorstelId: rij.id, samenvatting: [
    'Подію тим часом змінено в календарі, тому нічого не перезаписано. Пропозиція чекає далі.', 'De afspraak is intussen in de agenda gewijzigd; er is niets overschreven. Het voorstel blijft wachten.'] });
  return voorstelVan(r.rows[0]);
}

async function afsluiten(q: Q, userId: string, rij: VoorstelRij, status: 'uitgevoerd' | 'mislukt', uitkomst: Record<string, unknown>, b: Besluit, terugdraaibaar = false): Promise<VoorstelRij> {
  const r = await q('UPDATE app.proactief_voorstel SET status = $3, uitkomst = $4::jsonb WHERE user_id = $1 AND id = $2 RETURNING *', [userId, rij.id, status, JSON.stringify(uitkomst)]);
  const ok = status === 'uitgevoerd';
  const auto = b.door === 'toestemming';
  await schrijfJournaal(q, userId, {
    soort: auto ? 'automatisch' : ok ? 'besluit' : 'fout', regelId: rij.regelId, voorstelId: rij.id, toestemmingId: auto ? b.toestemmingId : null,
    terugdraaibaar: ok && terugdraaibaar,
    samenvatting: ok
      ? [(auto ? 'Виконано автоматично за вашим дозволом: ' : 'Виконано після вашого схвалення: ') + rij.titel[0] + '.', (auto ? 'Automatisch uitgevoerd met uw toestemming: ' : 'Uitgevoerd na uw goedkeuring: ') + rij.titel[1] + '.']
      : ['Не вдалося виконати: ' + rij.titel[0] + '. Нічого не змінено.', 'Uitvoeren mislukt: ' + rij.titel[1] + '. Er is niets gewijzigd.'],
  });
  return voorstelVan(r.rows[0]);
}

// ------------------------------------------------------------------------------------------------ besluit, lijst, terugdraaien
export async function lijstVoorstellen(q: Q, userId: string, status?: unknown): Promise<VoorstelRij[]> {
  await q("UPDATE app.proactief_voorstel SET status = 'verlopen' WHERE user_id = $1 AND status = 'wacht-op-eigenaar' AND verloopt_op <= now()", [userId]);
  const params: unknown[] = [userId];
  let waar = 'user_id = $1';
  if (typeof status === 'string') { params.push(status); waar += ' AND status = $2'; }
  return (await q('SELECT * FROM app.proactief_voorstel WHERE ' + waar + ' ORDER BY aangemaakt_op DESC LIMIT 100', params)).rows.map(voorstelVan);
}

export async function voorstelVoorBesluit(q: Q, userId: string, id: unknown, hash: unknown, nu: number): Promise<VoorstelRij> {
  if (typeof id !== 'string' || !UUID_RE.test(id)) fout('PROACTIEF_VOORSTEL_ONBEKEND');
  const r = (await q('SELECT * FROM app.proactief_voorstel WHERE user_id = $1 AND id = $2', [userId, id])).rows[0];
  if (!r) fout('PROACTIEF_VOORSTEL_ONBEKEND');
  const v = voorstelVan(r);
  if (v.status !== 'wacht-op-eigenaar') fout('PROACTIEF_VOORSTEL_AL_BESLOTEN');
  if (v.verlooptOp <= nu) {
    await q("UPDATE app.proactief_voorstel SET status = 'verlopen' WHERE user_id = $1 AND id = $2 AND status = 'wacht-op-eigenaar'", [userId, v.id]);
    fout('PROACTIEF_VOORSTEL_VERLOPEN');
  }
  if (typeof hash !== 'string' || hash !== v.hash) fout('PROACTIEF_HASH_KLOPT_NIET');
  return v;
}

export async function wijsAf(q: Q, userId: string, v: VoorstelRij): Promise<VoorstelRij> {
  const r = await q("UPDATE app.proactief_voorstel SET status = 'afgewezen', besloten_op = now(), besloten_door = 'eigenaar' WHERE user_id = $1 AND id = $2 AND status = 'wacht-op-eigenaar' RETURNING *", [userId, v.id]);
  if (!r.rows[0]) fout('PROACTIEF_VOORSTEL_AL_BESLOTEN');
  await schrijfJournaal(q, userId, { soort: 'besluit', regelId: v.regelId, voorstelId: v.id, samenvatting: ['Пропозицію відхилено вами: ' + v.titel[0] + '. Нічого не змінено.', 'Voorstel door u afgewezen: ' + v.titel[1] + '. Er is niets gewijzigd.'] });
  return voorstelVan(r.rows[0]);
}

/** Een automatische, terugdraaibare actie ongedaan maken. false = kon niet zonder iets te overschrijven. */
export async function draaiTerug(q: Q, userId: string, journaalId: unknown): Promise<boolean> {
  if (typeof journaalId !== 'string' || !UUID_RE.test(journaalId)) fout('PROACTIEF_INVOER_ONGELDIG');
  const j = (await q('SELECT * FROM app.proactief_journaal WHERE user_id = $1 AND id = $2', [userId, journaalId])).rows[0];
  if (!j || !j.terugdraaibaar || !j.voorstel_id) fout('PROACTIEF_INVOER_ONGELDIG');
  const r = (await q('SELECT * FROM app.proactief_voorstel WHERE user_id = $1 AND id = $2', [userId, j.voorstel_id])).rows[0];
  if (!r) fout('PROACTIEF_VOORSTEL_ONBEKEND');
  const v = voorstelVan(r);
  const u = v.uitkomst as { oud?: { begin: string; einde: string }; nieuw?: { begin: string; einde: string }; agendaId?: string; gebeurtenisId?: string; tijdzone?: string };
  if (v.soort !== 'agenda.verplaatsen' || v.status !== 'uitgevoerd' || !u.oud || !u.agendaId || !u.gebeurtenisId) fout('PROACTIEF_INVOER_ONGELDIG');
  const ctx = { ownerUserId: userId, email: await deps.email(q, userId) };
  const lees = await deps.agendaLees(ctx, u.agendaId!, u.gebeurtenisId!);
  if ('fout' in lees) return false;
  // Alleen terugzetten als de afspraak nog op de tijd staat die de assistent koos (anders wijzigde de mens haar zelf).
  if (u.nieuw && (lees.vorm.begin !== u.nieuw.begin || lees.vorm.einde !== u.nieuw.einde)) return false;
  const w = await deps.agendaWijzig(ctx, { sleutel: 'proactief-terug-' + v.id, agendaId: u.agendaId!, gebeurtenisId: u.gebeurtenisId!, etag: lees.vorm.etag, vorm: { ...lees.vorm, begin: u.oud!.begin, einde: u.oud!.einde, tijdzone: u.tijdzone || lees.vorm.tijdzone } });
  if (!w.ok) return false;
  await q('UPDATE app.proactief_journaal SET terugdraaibaar = false WHERE user_id = $1 AND id = $2', [userId, journaalId]);
  await q("UPDATE app.proactief_voorstel SET uitkomst = uitkomst || '{\"teruggedraaid\": true}'::jsonb WHERE user_id = $1 AND id = $2", [userId, v.id]);
  await schrijfJournaal(q, userId, { soort: 'besluit', regelId: v.regelId, voorstelId: v.id, samenvatting: ['Скасовано на ваше прохання: подію повернуто на попередній час.', 'Op uw vraag ongedaan gemaakt: de afspraak staat weer op het oude tijdstip.'] });
  return true;
}
