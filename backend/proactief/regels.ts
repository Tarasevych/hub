// PROACTIEF-002 (10.12.2026) — regels van de Proactieve AI-assistent: invoer controleren, opslaan, stoppen.
// Een regel leest ALLEEN de bronnen die de mens erbij koos. Post: alleen met een actieve toestemming «lezen.koppen» voor DIE bron.
// Agenda: het contract kent geen leesrecht voor de agenda (RECHT_INFO.lezen.koppen hoort bij post); de toestemming is hier de regel
// zelf, door de mens aangezet met die agenda als bron (in het rapport gemeld als punt voor het contract).
import type { Q } from './poort';
import { fout, nu as nuNu } from './poort';
import { schrijfJournaal } from './journaal';
import { regelVan, regelVanId, type RegelRij } from './opslag';
import { actieveToestemming } from './toestemming';
import {
  ADVERTENTIE_NAAM, ADVERTENTIE_PLATFORMEN, MAX_ADVERTENTIE_WOORDEN, REGEL_ADVERTENTIE, isRegelSoortUitgebreid, type RegelSoortUitgebreid,
} from './aanvulling';
import {
  MAX_BRONNEN_PER_REGEL, MAX_INSTRUCTIE, MAX_INTERVAL_MIN, MAX_TREFWOORDEN, MIN_INTERVAL_MIN, PROACTIEF_VLAG_PRIJS_MAIL, VLAG_VAN_REGEL,
  bronSoortVan, type ProactiefVlag, type Tweetalig,
} from '../../shared/proactief/model';
import { REGEL_NAAM } from '../../shared/proactief/teksten';
import type { ProactiefBron } from '../../shared/proactief/contract';

export const regelNaam = (s: RegelSoortUitgebreid): Tweetalig => (s === REGEL_ADVERTENTIE ? ADVERTENTIE_NAAM : REGEL_NAAM[s]);
/** Vlag van een regelsoort. «advertentie-mail» heeft (nog) geen eigen vlag in shared/vlaggen.ts: tot de coördinator
 * «proactief-advertenties-v1» toevoegt, valt hij onder de vlag van de prijsregel (beide lezen alleen koppen van post). */
export const vlagVanRegel = (s: RegelSoortUitgebreid): ProactiefVlag => (s === REGEL_ADVERTENTIE ? PROACTIEF_VLAG_PRIJS_MAIL : VLAG_VAN_REGEL[s]);
/** Welke soort bron een regel mag lezen. De ochtendbriefing leest wat de mens kiest: post en/of agenda. */
export const BRON_SOORT_VAN_REGEL: Record<RegelSoortUitgebreid, readonly string[]> = {
  'prijs-mail': ['mail'], 'agenda-overlap': ['agenda'], 'ochtend-briefing': ['mail', 'agenda'], [REGEL_ADVERTENTIE]: ['mail'],
};

const woorden = (v: unknown, max: number): string[] | undefined => {
  if (v == null) return undefined;
  if (!Array.isArray(v) || v.length > max) fout('PROACTIEF_REGEL_ONGELDIG');
  const uit = (v as unknown[]).map((w) => (typeof w === 'string' ? w.trim() : ''));
  if (uit.some((w) => !w || w.length > 60 || /[<>]/.test(w))) fout('PROACTIEF_REGEL_ONGELDIG');
  return [...new Set(uit)];
};
const getal = (v: unknown, min: number, max: number): number | undefined => {
  if (v == null) return undefined;
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) fout('PROACTIEF_REGEL_ONGELDIG');
  return v as number;
};

export type RegelInvoer = { id?: string; soort: RegelSoortUitgebreid; aan: boolean; bronnen: string[]; criteria: Record<string, unknown>; intervalMin: number };

/** Controle van «regel/opslaan». Niets wordt «slim» aangevuld; alleen het interval heeft een vaste, zichtbare standaard (60 min). */
export function controleerRegel(b: Record<string, unknown>, bronnen: readonly ProactiefBron[], vlaggen: Readonly<Record<string, boolean>>): RegelInvoer {
  if (!isRegelSoortUitgebreid(b.soort) || typeof b.aan !== 'boolean' || !Array.isArray(b.bronnen)) fout('PROACTIEF_REGEL_ONGELDIG');
  const soort = b.soort as RegelSoortUitgebreid;
  if (!vlaggen[vlagVanRegel(soort)]) fout('PROACTIEF_VLAG_UIT');
  if (b.id != null && (typeof b.id !== 'string' || !b.id)) fout('PROACTIEF_REGEL_ONGELDIG');
  const ids = [...new Set((b.bronnen as unknown[]).map(String))];
  if (ids.length > MAX_BRONNEN_PER_REGEL) fout('PROACTIEF_REGEL_ONGELDIG');
  if (b.aan && ids.length === 0 && soort !== 'ochtend-briefing') fout('PROACTIEF_REGEL_ONGELDIG');
  for (const id of ids) {
    if (!bronnen.some((x) => x.id === id)) fout('PROACTIEF_BRON_ONBEKEND');
    if (!BRON_SOORT_VAN_REGEL[soort].includes(String(bronSoortVan(id)))) fout('PROACTIEF_REGEL_ONGELDIG');
  }
  const c = (b.criteria && typeof b.criteria === 'object' && !Array.isArray(b.criteria) ? b.criteria : {}) as Record<string, unknown>;
  const criteria: Record<string, unknown> = {};
  const zet = (k: string, v: unknown) => { if (v !== undefined) criteria[k] = v; };
  if (typeof c.instructie === 'string') { if (c.instructie.length > MAX_INSTRUCTIE) fout('PROACTIEF_REGEL_ONGELDIG'); zet('instructie', c.instructie.replace(/[<>]/g, '')); }
  if (soort === 'prijs-mail') {
    zet('minVerschilProcent', getal(c.minVerschilProcent, 0, 100));
    zet('trefwoorden', woorden(c.trefwoorden, MAX_TREFWOORDEN));
  } else if (soort === 'agenda-overlap') {
    zet('vensterDagen', getal(c.vensterDagen, 1, 30));
  } else if (soort === REGEL_ADVERTENTIE) {
    zet('trefwoorden', woorden(c.trefwoorden, MAX_ADVERTENTIE_WOORDEN));
    zet('uitsluiten', woorden(c.uitsluiten, MAX_ADVERTENTIE_WOORDEN));
    zet('minPrijs', getal(c.minPrijs, 0, 1e9));
    zet('maxPrijs', getal(c.maxPrijs, 0, 1e9));
    if (typeof criteria.minPrijs === 'number' && typeof criteria.maxPrijs === 'number' && criteria.minPrijs > criteria.maxPrijs) fout('PROACTIEF_REGEL_ONGELDIG');
    const p = woorden(c.platformen, ADVERTENTIE_PLATFORMEN.length);
    if (p && p.some((id) => !ADVERTENTIE_PLATFORMEN.some((x) => x.id === id))) fout('PROACTIEF_REGEL_ONGELDIG');
    zet('platformen', p);
  }
  const intervalMin = getal(b.intervalMin, MIN_INTERVAL_MIN, MAX_INTERVAL_MIN) ?? 60;
  return { ...(typeof b.id === 'string' ? { id: b.id } : {}), soort, aan: b.aan as boolean, bronnen: ids, criteria, intervalMin: Math.floor(intervalMin) };
}

/** Post-bronnen zonder actieve «lezen.koppen» → PROACTIEF_TOESTEMMING_ONTBREEKT (alleen bij aanzetten). */
export async function controleerLeesrecht(q: Q, userId: string, bronnen: readonly string[], nu: number): Promise<void> {
  for (const b of bronnen) if (bronSoortVan(b) === 'mail' && !(await actieveToestemming(q, userId, b, 'lezen.koppen', nu))) fout('PROACTIEF_TOESTEMMING_ONTBREEKT');
}

export async function slaRegelOp(q: Q, userId: string, inv: RegelInvoer, nu = nuNu()): Promise<RegelRij> {
  if (inv.aan) await controleerLeesrecht(q, userId, inv.bronnen, nu);
  let rij: Record<string, unknown> | undefined;
  if (inv.id) {
    const oud = await regelVanId(q, userId, inv.id);
    if (!oud) fout('PROACTIEF_REGEL_ONBEKEND');
    if (oud!.soort !== inv.soort) fout('PROACTIEF_REGEL_ONGELDIG');
    rij = (await q(
      'UPDATE app.proactief_regel SET aan = $3, bronnen = $4::jsonb, criteria = $5::jsonb, interval_min = $6, gestopt_op = CASE WHEN $3 THEN NULL ELSE COALESCE(gestopt_op, now()) END, volgende_op = CASE WHEN $3 THEN now() ELSE NULL END, bijgewerkt_op = now() WHERE user_id = $1 AND id = $2 RETURNING *',
      [userId, inv.id, inv.aan, JSON.stringify(inv.bronnen), JSON.stringify(inv.criteria), inv.intervalMin],
    )).rows[0];
  } else {
    rij = (await q(
      'INSERT INTO app.proactief_regel (user_id, soort, aan, bronnen, criteria, interval_min, volgende_op) VALUES ($1, $2, $3, $4::jsonb, $5::jsonb, $6, CASE WHEN $3 THEN now() ELSE NULL END) RETURNING *',
      [userId, inv.soort, inv.aan, JSON.stringify(inv.bronnen), JSON.stringify(inv.criteria), inv.intervalMin],
    )).rows[0];
  }
  const r = regelVan(rij!);
  const naam = regelNaam(r.soort);
  await schrijfJournaal(q, userId, { soort: 'instelling', regelId: r.id, aantal: r.bronnen.length, samenvatting: [
    'Правило «' + naam[0] + '» ' + (r.aan ? 'увімкнено' : 'збережено вимкненим') + ': джерел ' + r.bronnen.length + ', перевірка раз на ' + r.intervalMin + ' хв.',
    'Regel «' + naam[1] + '» ' + (r.aan ? 'aangezet' : 'uit opgeslagen') + ': bronnen ' + r.bronnen.length + ', controle elke ' + r.intervalMin + ' min.'] });
  return r;
}

export async function stopRegel(q: Q, userId: string, id: string, reden?: Tweetalig): Promise<RegelRij> {
  const oud = await regelVanId(q, userId, id);
  if (!oud) fout('PROACTIEF_REGEL_ONBEKEND');
  const rij = (await q('UPDATE app.proactief_regel SET aan = false, gestopt_op = now(), volgende_op = NULL, bijgewerkt_op = now() WHERE user_id = $1 AND id = $2 RETURNING *', [userId, id])).rows[0];
  const r = regelVan(rij);
  const naam = regelNaam(r.soort);
  await schrijfJournaal(q, userId, { soort: 'stop', regelId: r.id, samenvatting: reden
    ? ['Правило «' + naam[0] + '» зупинено: ' + reden[0], 'Regel «' + naam[1] + '» gestopt: ' + reden[1]]
    : ['Правило «' + naam[0] + '» зупинено вами.', 'Regel «' + naam[1] + '» door u gestopt.'] });
  return r;
}
