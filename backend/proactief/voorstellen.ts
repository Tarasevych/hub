// PROACTIEF-003 (10.12.2026) — voorstellen (acties naar buiten) van de Proactieve AI-assistent op de GEDEELDE bevestigingswachtrij
// app.ai_bevestiging (backend/ai-bevestiging.ts). Besluit eigenaar (t531u): geen eigen tabel.
// • Elk voorstel IS een verzoek van soort proactief.agenda-verplaatsen / proactief.mail-concept / proactief.mail-verzenden (agent
//   «proactief», klant «ПАІ»). voorstel.id = bevestigingId. Het staat dus ook in «Підтвердження на сайті», met dezelfde regels.
// • «Чекає власника»: deze soorten wachten tot 7 dagen (BEVESTIG_TERMIJN_PROACTIEF_MS = VOORSTEL_WACHT_DAGEN; DB-CHECK 0383) en nooit
//   langer dan het voorstel zin heeft (uiterlijk, bv. het begin van de afspraak).
// • Met een geldige toestemming (app.ai_grants, backend/proactief/toestemming.ts) voert de assistent het verzoek meteen uit via
//   voerUitMetToestemming — DEZELFDE uitvoering als na «Підтвердити» (hash, geheimschrift, lade, één keer), zonder klik.
// • Parameters alleen als geheimschrift in ai_bevestiging; de client krijgt beschrijving en hash.
// • Agenda: versieconflict → niets overschreven, het verzoek eindigt als «mislukt» met AGENDA_CONFLICT (de volgende ronde ziet de nieuwe
//   stand en stelt zo nodig opnieuw voor). Terugdraaien zet de oude tijd terug, ook met versiecontrole, en schrijft een NIEUW journaalrecord.
import type { Q } from './poort';
import { fout, metGebruiker } from './poort';
import { schrijfJournaal, journaalRecord, isTeruggedraaid } from './journaal';
import { UUID_RE } from './opslag';
import { actieveToestemming } from './toestemming';
import { registreerOverlapHaak } from './ronde';
import {
  BevestigFout, bevestig, lijstVanSoort, registreerBevestigSoort, resultaatVoor, vraagBevestiging, voerUitMetToestemming, weiger,
  type UitvoerUitslag,
} from '../ai-bevestiging';
import { gebeurtenisLees, gebeurtenisWijzigen, type AgendaContext } from '../agenda-google';
import { saveDraft, sendNow, type ComposeInput } from '../mail-opstel';
import {
  BRON_RE, RECHT_VAN_VOORSTEL, RISICO_VAN_VOORSTEL, VOORSTEL_SOORTEN, VOORSTEL_WACHT_DAGEN, isVoorstelStatus,
  type Risico, type Tweetalig, type VoorstelSoort, type VoorstelStatus,
} from '../../shared/proactief/model';
import type { Voorstel, VoorstelDetail } from '../../shared/proactief/contract';
import type { BevestigStatus, BevestigingWeergave } from '../../shared/ai-bevestiging';

export const PAI_AGENT = 'proactief';
export const PAI_KLANT = 'ПАІ';
export const BEVESTIG_SOORT: Readonly<Record<VoorstelSoort, string>> = {
  'agenda.verplaatsen': 'proactief.agenda-verplaatsen', 'mail.concept': 'proactief.mail-concept', 'mail.verzenden': 'proactief.mail-verzenden',
};
const VOORSTEL_VAN_SOORT = Object.fromEntries(Object.entries(BEVESTIG_SOORT).map(([k, v]) => [v, k])) as Record<string, VoorstelSoort>;

export type AgendaParams = { agendaId: string; gebeurtenisId: string; etag: string; tijdzone: string; oud: { begin: string; einde: string }; nieuw: { begin: string; einde: string } };
export type MailParams = ComposeInput & { localId?: string };
export type VoorstelParams = AgendaParams | MailParams;
/** Wat in ai_bevestiging (versleuteld) staat: de beschrijving voor het scherm en de actie zelf. */
export type PaiParams = { regelId: string; bron: string; titel: Tweetalig; samenvatting: Tweetalig; details: VoorstelDetail[]; actie: VoorstelParams };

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
const emailVan = (userId: string) => metGebruiker(userId, (q) => deps.email(q, userId));

// ------------------------------------------------------------------------------------------------ soorten in de gedeelde wachtrij
const isPaar = (v: unknown): v is Tweetalig => Array.isArray(v) && v.length === 2 && v.every((x) => typeof x === 'string' && x.length <= 400);
function valideer(ruw: unknown): { ok: true; params: PaiParams } | { ok: false; fout: string } {
  const p = (ruw && typeof ruw === 'object' ? ruw : {}) as Record<string, unknown>;
  if (typeof p.regelId !== 'string' || !UUID_RE.test(p.regelId)) return { ok: false, fout: 'PROACTIEF_INVOER_ONGELDIG' };
  if (typeof p.bron !== 'string' || !BRON_RE.test(p.bron)) return { ok: false, fout: 'PROACTIEF_INVOER_ONGELDIG' };
  if (!isPaar(p.titel) || !isPaar(p.samenvatting)) return { ok: false, fout: 'PROACTIEF_INVOER_ONGELDIG' };
  if (!Array.isArray(p.details) || p.details.length > 20 || !p.details.every((d: any) => isPaar(d?.label) && typeof d?.waarde === 'string')) return { ok: false, fout: 'PROACTIEF_INVOER_ONGELDIG' };
  if (!p.actie || typeof p.actie !== 'object') return { ok: false, fout: 'PROACTIEF_INVOER_ONGELDIG' };
  return { ok: true, params: { regelId: p.regelId, bron: p.bron, titel: p.titel, samenvatting: p.samenvatting, details: (p.details as VoorstelDetail[]).map((d) => ({ label: d.label, waarde: d.waarde.slice(0, 400) })), actie: p.actie as VoorstelParams } };
}
const beschrijf = (p: PaiParams) => ({
  titel: { uk: p.titel[0], nl: p.titel[1] }, samenvatting: { uk: p.samenvatting[0], nl: p.samenvatting[1] },
  details: p.details.map((d) => ({ label: { uk: d.label[0], nl: d.label[1] }, waarde: d.waarde })),
});

async function voerActieUit(soort: VoorstelSoort, id: string, userId: string, p: PaiParams): Promise<UitvoerUitslag & { terugdraaibaar?: boolean }> {
  if (soort === 'agenda.verplaatsen') {
    const a = p.actie as AgendaParams;
    const ctx = { ownerUserId: userId, email: await emailVan(userId) };
    const lees = await deps.agendaLees(ctx, a.agendaId, a.gebeurtenisId);
    if ('fout' in lees) return { ok: false, fout: 'AGENDA_NIET_LEESBAAR' };
    if (lees.vorm.etag && a.etag && lees.vorm.etag !== a.etag) return { ok: false, fout: 'AGENDA_CONFLICT' };
    const w = await deps.agendaWijzig(ctx, { sleutel: 'proactief-' + id, agendaId: a.agendaId, gebeurtenisId: a.gebeurtenisId, etag: a.etag || lees.vorm.etag, vorm: { ...lees.vorm, begin: a.nieuw.begin, einde: a.nieuw.einde, tijdzone: a.tijdzone } });
    if (!w.ok && w.uitslag === 'conflict') return { ok: false, fout: 'AGENDA_CONFLICT' };
    if (!w.ok) return { ok: false, fout: 'AGENDA_WIJZIGEN_MISLUKT' };
    return { ok: true, resultaat: { oud: a.oud, nieuw: a.nieuw, agendaId: a.agendaId, gebeurtenisId: a.gebeurtenisId, tijdzone: a.tijdzone }, terugdraaibaar: true };
  }
  const m = p.actie as MailParams;
  const res = soort === 'mail.concept'
    ? await deps.concept(userId, { ...m, localId: m.localId || ('pai' + id.replace(/-/g, '')).slice(0, 40) })
    : await deps.verzend(userId, m, 'proactief-' + id);
  if ('error' in res) return { ok: false, fout: /^[A-Z0-9_]{1,80}$/.test(res.error) ? res.error : 'MAIL_MISLUKT' };
  return { ok: true, resultaat: { gedaan: soort } };
}

for (const soort of VOORSTEL_SOORTEN) {
  registreerBevestigSoort<PaiParams>({
    soort: BEVESTIG_SOORT[soort], dienst: soort === 'agenda.verplaatsen' ? 'agenda' : 'mail', ruimtes: ['prive'], risico: RISICO_VAN_VOORSTEL[soort],
    valideer, beschrijf, termijnMs: VOORSTEL_WACHT_DAGEN * 86_400_000,
    voerUit: async ({ userId, params, aanvraag }) => {
      const auto = !!aanvraag.grantId;
      const u = await voerActieUit(soort, aanvraag.id, userId, params);
      await schrijfJournaal(null, userId, {
        soort: auto ? (u.ok ? 'automatisch' : 'fout') : (u.ok ? 'besluit' : 'fout'), regelId: params.regelId, voorstelId: aanvraag.id,
        toestemmingId: auto ? aanvraag.grantId : null, terugdraaibaar: u.ok && u.terugdraaibaar === true,
        samenvatting: u.ok
          ? [(auto ? 'Виконано автоматично за вашим дозволом: ' : 'Виконано після вашого схвалення: ') + params.titel[0] + '.', (auto ? 'Automatisch uitgevoerd met uw toestemming: ' : 'Uitgevoerd na uw goedkeuring: ') + params.titel[1] + '.']
          : u.fout === 'AGENDA_CONFLICT'
            ? ['Подію тим часом змінено в календарі, тому нічого не перезаписано: ' + params.titel[0] + '.', 'De afspraak is intussen gewijzigd; er is niets overschreven: ' + params.titel[1] + '.']
            : ['Не вдалося виконати: ' + params.titel[0] + '. Нічого не змінено.', 'Uitvoeren mislukt: ' + params.titel[1] + '. Er is niets gewijzigd.'],
      });
      const { terugdraaibaar: _t, ...uitslag } = u;
      return uitslag as UitvoerUitslag;
    },
  });
}

// ------------------------------------------------------------------------------------------------ weergave
const STATUS_VAN: Readonly<Record<BevestigStatus, VoorstelStatus>> = {
  wacht: 'wacht-op-eigenaar', bezig: 'bezig', uitgevoerd: 'uitgevoerd', mislukt: 'mislukt', geweigerd: 'afgewezen', ingetrokken: 'afgewezen', verlopen: 'verlopen',
};
export type VoorstelRij = Voorstel & { bron: string };
function voorstelVan(x: { weergave: BevestigingWeergave; params: unknown; grantId: string; beslotenDoor: string }): VoorstelRij | null {
  const soort = VOORSTEL_VAN_SOORT[x.weergave.soort];
  const p = x.params as PaiParams | null;
  if (!soort || !p) return null;
  const w = x.weergave;
  const doorToestemming = x.beslotenDoor === 'toestemming';
  return {
    id: w.id, bevestigingId: w.id, regelId: p.regelId, gebeurtenisId: null, soort, titel: p.titel, samenvatting: p.samenvatting, details: p.details,
    risico: (w.risico === 'kritiek' ? 'hoog' : w.risico) as Risico, status: STATUS_VAN[w.status], hash: w.hash, aangemaakt: w.aangemaaktOp, verlooptOp: w.verlooptOp,
    besloten: w.beslotenOp && w.status !== 'verlopen' ? { op: w.beslotenOp, door: doorToestemming ? 'toestemming' : 'eigenaar', ...(doorToestemming && x.grantId ? { toestemmingId: x.grantId } : {}) } : null,
    bron: p.bron,
  };
}
export const voorstelNaarBuiten = (v: VoorstelRij): Voorstel => { const { bron: _b, ...rest } = v; return rest; };

export async function lijstVoorstellen(userId: string, status?: unknown): Promise<VoorstelRij[]> {
  const alle = (await lijstVanSoort(userId, 'proactief.', { limiet: 100 })).map(voorstelVan).filter((v): v is VoorstelRij => !!v);
  return isVoorstelStatus(status) ? alle.filter((v) => v.status === status) : alle;
}
export async function voorstelVanId(userId: string, id: unknown): Promise<VoorstelRij> {
  if (typeof id !== 'string' || !UUID_RE.test(id)) fout('PROACTIEF_VOORSTEL_ONBEKEND');
  const x = (await lijstVanSoort(userId, 'proactief.', { id: id as string, limiet: 1 }))[0];
  const v = x ? voorstelVan(x) : null;
  if (!v) fout('PROACTIEF_VOORSTEL_ONBEKEND');
  return v!;
}

// ------------------------------------------------------------------------------------------------ aanmaken
export type NieuwVoorstel = { regelId: string; soort: VoorstelSoort; bron: string; bronSleutel: string; titel: Tweetalig; samenvatting: Tweetalig; details: VoorstelDetail[]; params: VoorstelParams; uiterlijk?: number };
export type Aangemaakt = { id: string; hash: string; verlooptOp: number; nieuw: boolean; automatisch: boolean };

/** Maakt het voorstel in de gedeelde wachtrij (idempotent op bronSleutel). Met geldige toestemming: meteen uitgevoerd, zonder melding. */
export async function maakVoorstel(userId: string, n: NieuwVoorstel, nu: number): Promise<Aangemaakt | null> {
  const toestemming = await actieveToestemming(null, userId, n.bron, RECHT_VAN_VOORSTEL[n.soort], nu);
  const v = await vraagBevestiging({
    userId, ruimte: 'prive', soort: BEVESTIG_SOORT[n.soort], tool: 'proactief', agent: PAI_AGENT, klant: PAI_KLANT, grantId: '',
    bronSleutel: n.bronSleutel, uiterlijk: Math.min(nu + VOORSTEL_WACHT_DAGEN * 86_400_000, n.uiterlijk ?? Infinity), stil: !!toestemming,
    params: { regelId: n.regelId, bron: n.bron, titel: n.titel, samenvatting: n.samenvatting, details: n.details, actie: n.params } satisfies PaiParams,
  });
  if (!v.ok) return null;
  if (v.bestaand) return { id: v.id, hash: v.hash, verlooptOp: v.verlooptOp, nieuw: false, automatisch: false };
  if (!toestemming) {
    await schrijfJournaal(null, userId, { soort: 'voorstel', regelId: n.regelId, voorstelId: v.id, samenvatting: [
      'Нова пропозиція чекає вашого рішення: ' + n.titel[0] + '.', 'Nieuw voorstel wacht op uw besluit: ' + n.titel[1] + '.'] });
    return { id: v.id, hash: v.hash, verlooptOp: v.verlooptOp, nieuw: true, automatisch: false };
  }
  await voerUitMetToestemming({ userId, id: v.id, grantId: toestemming.id }).catch(() => undefined);
  return { id: v.id, hash: v.hash, verlooptOp: v.verlooptOp, nieuw: true, automatisch: true };
}

// ------------------------------------------------------------------------------------------------ besluit
const FOUT_VAN: Readonly<Record<string, Parameters<typeof fout>[0]>> = {
  BEVESTIGING_ONBEKEND: 'PROACTIEF_VOORSTEL_ONBEKEND', BEVESTIGING_NIET_OPEN: 'PROACTIEF_VOORSTEL_AL_BESLOTEN', BEVESTIGING_VERLOPEN: 'PROACTIEF_VOORSTEL_VERLOPEN',
  BEVESTIGING_PARAMETERS_GEWIJZIGD: 'PROACTIEF_HASH_KLOPT_NIET', STEP_UP_STRONG_REQUIRED: 'STEP_UP_STRONG_REQUIRED',
};
/** Vertaalt een fout van de gedeelde wachtrij naar de contractfout van ПАІ (onbekende codes gaan ongewijzigd door). */
export function vertaalFout(e: unknown): never {
  if (e instanceof BevestigFout && FOUT_VAN[e.code]) fout(FOUT_VAN[e.code]);
  throw e;
}
/** Vraagt dit voorstel bij «Схвалити» een verse sterke bevestiging? (zelfde regel als de gedeelde wachtrij: hoog/kritiek) */
export const besluitVraagtStapOp = (v: VoorstelRij): boolean => v.risico === 'hoog';

export async function keurGoed(userId: string, v: VoorstelRij, hash: unknown, stapOp: { methode: string } | null): Promise<VoorstelRij> {
  if (typeof hash !== 'string' || hash !== v.hash) fout('PROACTIEF_HASH_KLOPT_NIET');
  if (v.status === 'verlopen') fout('PROACTIEF_VOORSTEL_VERLOPEN');
  if (v.status !== 'wacht-op-eigenaar') fout('PROACTIEF_VOORSTEL_AL_BESLOTEN');
  await bevestig({ userId, id: v.id, ruimte: 'prive', hash: hash as string, stapOp: !!stapOp, ...(stapOp ? { bevestiger: { stapOpMethode: stapOp.methode } } : {}) }).catch(vertaalFout);
  return voorstelVanId(userId, v.id);
}

export async function wijsAf(userId: string, v: VoorstelRij, hash: unknown): Promise<VoorstelRij> {
  if (typeof hash !== 'string' || hash !== v.hash) fout('PROACTIEF_HASH_KLOPT_NIET');
  if (v.status === 'verlopen') fout('PROACTIEF_VOORSTEL_VERLOPEN');
  if (v.status !== 'wacht-op-eigenaar') fout('PROACTIEF_VOORSTEL_AL_BESLOTEN');
  await weiger({ userId, id: v.id, ruimte: 'prive' }).catch(vertaalFout);
  await schrijfJournaal(null, userId, { soort: 'besluit', regelId: v.regelId, voorstelId: v.id, samenvatting: ['Пропозицію відхилено вами: ' + v.titel[0] + '. Нічого не змінено.', 'Voorstel door u afgewezen: ' + v.titel[1] + '. Er is niets gewijzigd.'] });
  return voorstelVanId(userId, v.id);
}

// ------------------------------------------------------------------------------------------------ terugdraaien
/**
 * Een uitgevoerde, terugdraaibare actie ongedaan maken. id = het journaalrecord (id in het gedeelde journaal) of direct het
 * bevestigingId. false = kon niet zonder iets te overschrijven (de mens wijzigde de afspraak zelf, of de agenda weigert).
 */
export async function draaiTerug(userId: string, id: unknown): Promise<boolean> {
  if (typeof id !== 'string') fout('PROACTIEF_INVOER_ONGELDIG');
  let proactiefId = '';
  if (UUID_RE.test(id as string)) proactiefId = id as string;
  else {
    const j = await journaalRecord(userId, id as string);
    if (!j || !j.terugdraaibaar || !j.proactiefId) fout('PROACTIEF_INVOER_ONGELDIG');
    proactiefId = j!.proactiefId!;
  }
  const v = await voorstelVanId(userId, proactiefId);
  if (v.soort !== 'agenda.verplaatsen' || v.status !== 'uitgevoerd' || (await isTeruggedraaid(userId, v.id))) fout('PROACTIEF_INVOER_ONGELDIG');
  const u = ((await resultaatVoor(userId, v.id))?.resultaat ?? {}) as { oud?: { begin: string; einde: string }; nieuw?: { begin: string; einde: string }; agendaId?: string; gebeurtenisId?: string; tijdzone?: string };
  if (!u.oud || !u.agendaId || !u.gebeurtenisId) fout('PROACTIEF_INVOER_ONGELDIG');
  const ctx = { ownerUserId: userId, email: await emailVan(userId) };
  const lees = await deps.agendaLees(ctx, u.agendaId!, u.gebeurtenisId!);
  if ('fout' in lees) return false;
  // Alleen terugzetten als de afspraak nog op de tijd staat die de assistent koos (anders wijzigde de mens haar zelf).
  if (u.nieuw && (lees.vorm.begin !== u.nieuw.begin || lees.vorm.einde !== u.nieuw.einde)) return false;
  const w = await deps.agendaWijzig(ctx, { sleutel: 'proactief-terug-' + v.id, agendaId: u.agendaId!, gebeurtenisId: u.gebeurtenisId!, etag: lees.vorm.etag, vorm: { ...lees.vorm, begin: u.oud!.begin, einde: u.oud!.einde, tijdzone: u.tijdzone || lees.vorm.tijdzone } });
  if (!w.ok) return false;
  await schrijfJournaal(null, userId, { soort: 'besluit', regelId: v.regelId, voorstelId: v.id, proactiefId: v.id, teruggedraaidVan: v.id, samenvatting: ['Скасовано на ваше прохання: подію повернуто на попередній час.', 'Op uw vraag ongedaan gemaakt: de afspraak staat weer op het oude tijdstip.'] });
  return true;
}

// ------------------------------------------------------------------------------------------------ voorstel bij een overlap in de agenda
const KWARTIER = 15 * 60_000;
const plaatselijk = (t: number, tz: string): string => {
  const d = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(t).map((p) => [p.type, p.value]));
  return d.year + '-' + d.month + '-' + d.day + 'T' + d.hour + ':' + d.minute;
};
const uurIn = (t: number, tz: string): number => Number(new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', hourCycle: 'h23' }).format(t));
/** Eerste vrije moment (per kwartier, tussen 08:00 en 20:00, binnen 3 dagen) waar de latere afspraak in past. null = geen. */
export function vrijMoment(te: { start: number; einde: number }, alle: ReadonlyArray<{ id: string; start: number; einde: number }>, na: number, tz = 'Europe/Brussels'): number | null {
  const duur = te.einde - te.start;
  let t = Math.ceil(na / KWARTIER) * KWARTIER;
  const grens = na + 3 * 86_400_000;
  for (; t + duur <= grens; t += KWARTIER) {
    const u = uurIn(t, tz), ue = uurIn(t + duur - 1, tz);
    if (u < 8 || ue >= 20 || ue < u) continue;
    if (!alle.some((v) => v.start < t + duur && v.einde > t)) return t;
  }
  return null;
}
registreerOverlapHaak(async (_q, userId, regel, paar, alle, nu) => {
  const [eerste, later] = paar.a.start <= paar.b.start ? [paar.a, paar.b] : [paar.b, paar.a];
  if (!later.schrijfbaar || later.bron !== 'agenda:google' || later.start <= nu) return null;
  const tz = 'Europe/Brussels';
  const t = vrijMoment(later, alle.filter((v) => v.id !== later.id), Math.max(eerste.einde, nu));
  if (t == null) return null;
  const duur = later.einde - later.start;
  const tijd = (x: number) => plaatselijk(x, tz).replace('T', ' ');
  const a = await maakVoorstel(userId, {
    regelId: regel.id, soort: 'agenda.verplaatsen', bron: later.bron, bronSleutel: ('overlap:' + later.id + ':' + later.start).slice(0, 180),
    titel: ['Перенести «' + later.titel.slice(0, 80) + '» на ' + tijd(t), '«' + later.titel.slice(0, 80) + '» verplaatsen naar ' + tijd(t)],
    samenvatting: ['Подія перетинається з «' + eerste.titel.slice(0, 80) + '». Знайдено вільний час тієї ж тривалості.', 'De afspraak overlapt met «' + eerste.titel.slice(0, 80) + '». Er is een vrij moment van dezelfde duur gevonden.'],
    details: [{ label: ['Було', 'Was'], waarde: tijd(later.start) }, { label: ['Стане', 'Wordt'], waarde: tijd(t) }],
    params: { agendaId: later.agendaId, gebeurtenisId: later.id, etag: later.etag, tijdzone: tz, oud: { begin: plaatselijk(later.start, tz), einde: plaatselijk(later.einde, tz) }, nieuw: { begin: plaatselijk(t, tz), einde: plaatselijk(t + duur, tz) } },
    uiterlijk: later.start,
  }, nu);
  return a ? { id: a.id, hash: a.hash, verlooptOp: a.verlooptOp, automatisch: a.automatisch } : null;
});
