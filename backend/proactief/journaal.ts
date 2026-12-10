// PROACTIEF-003 (10.12.2026) — het journaal van de Proactieve AI-assistent IS het gedeelde journaal van de site (app.audit).
// Besluit eigenaar: geen eigen tabel. Elk record is owner.proactief.journaal.<soort> (type 'ai') met alleen samenvattingen in beide talen
// en aantallen — nooit onderwerpen, adressen of tekst van brieven. Het gedeelde journaal is alleen-toevoegen (hashketen): records worden
// nooit gewijzigd of gewist. «Ongedaan maken» schrijft een NIEUW record (details.teruggedraaidVan); «Видалити» in het privacycentrum
// wist de gegevens van ПАІ (gegevens/wissen), niet deze records. Het filter «proactief» in #journaal toont dezelfde records.
import type { Q } from './poort';
import { metGebruiker } from './poort';
import { type JournaalSoort, type PaiGegeven, type Tweetalig, JOURNAAL_SOORTEN } from '../../shared/proactief/model';
import type { JournaalRij } from '../../shared/proactief/contract';
import { UUID_RE } from './opslag';
import { auditLijst, auditToevoegen, type AuditRij } from '../../server/platform/audit';

export const JOURNAAL_ACTIE = 'owner.proactief.journaal.';
export type JournaalInvoer = {
  soort: JournaalSoort; samenvatting: Tweetalig; aantal?: number; regelId?: string | null; gebeurtenisId?: string | null;
  voorstelId?: string | null; toestemmingId?: string | null; terugdraaibaar?: boolean;
  /** Waar het record over gaat (bij een voorstel: de bevestiging). Standaard = voorstelId. */
  proactiefId?: string | null;
  /** Alleen bij «ongedaan gemaakt»: het proactiefId van de actie die is teruggedraaid. */
  teruggedraaidVan?: string | null;
};

/** Schrijft één record in het gedeelde journaal. Geeft het id van het record ('' als het journaal even niet bereikbaar is). */
export async function schrijfJournaal(_q: Q | null, userId: string, j: JournaalInvoer): Promise<string> {
  const samenvatting = [String(j.samenvatting[0]).slice(0, 500), String(j.samenvatting[1]).slice(0, 500)];
  try {
    const r = await auditToevoegen({ ownerId: userId, actorId: null, action: JOURNAAL_ACTIE + j.soort, type: 'ai', result: j.soort === 'fout' ? 'failure' : 'success',
      details: {
        proactiefId: j.proactiefId ?? j.voorstelId ?? null, terugdraaibaar: j.terugdraaibaar === true, samenvatting, aantal: Math.max(0, Math.floor(j.aantal ?? 0)),
        regelId: j.regelId ?? null, voorstelId: j.voorstelId ?? null, toestemmingId: j.toestemmingId ?? null, gebeurtenisId: j.gebeurtenisId ?? null,
        ...(j.teruggedraaidVan ? { teruggedraaidVan: j.teruggedraaidVan } : {}),
      } });
    return r.id;
  } catch (e) {
    console.error('[proactief] gedeeld journaal niet bereikbaar:', (e as Error)?.message || 'fout');
    return '';
  }
}

const tekst = (v: unknown): string => (typeof v === 'string' ? v : '');
const paar = (v: unknown): Tweetalig => (Array.isArray(v) && v.length === 2 ? [String(v[0]), String(v[1])] : ['', '']);
const soortVan = (actie: string): JournaalSoort | null => {
  const s = actie.startsWith(JOURNAAL_ACTIE) ? actie.slice(JOURNAAL_ACTIE.length) : '';
  return (JOURNAAL_SOORTEN as readonly string[]).includes(s) ? s as JournaalSoort : null;
};

/** proactiefId's die al zijn teruggedraaid (een record met details.teruggedraaidVan). */
async function teruggedraaid(userId: string): Promise<Set<string>> {
  const r = await auditLijst({ ownerId: userId, action: JOURNAAL_ACTIE + 'besluit', limit: 500 });
  return new Set(r.items.map((i) => tekst(i.details.teruggedraaidVan)).filter(Boolean));
}

export function journaalRijVan(a: AuditRij, terug: Set<string>): JournaalRij | null {
  const soort = soortVan(a.action);
  if (!soort) return null;
  const d = a.details || {};
  const proactiefId = tekst(d.proactiefId) || null;
  return {
    id: a.id, proactiefId, regelId: tekst(d.regelId) || null, soort, samenvatting: paar(d.samenvatting), aantal: Number(d.aantal) || 0,
    gebeurtenisId: tekst(d.gebeurtenisId) || null, voorstelId: tekst(d.voorstelId) || null, op: a.createdAt, toestemmingId: tekst(d.toestemmingId) || null,
    terugdraaibaar: d.terugdraaibaar === true && !!proactiefId && !terug.has(proactiefId),
  };
}

/** Nieuwste eerst. voor = tijdstip (ms) van het oudste getoonde record; regelId filtert op één regel. */
export async function lijstJournaal(userId: string, f: { regelId?: string; voor?: number; limiet?: number }): Promise<{ rijen: JournaalRij[]; volgendeVoor: number | null }> {
  const limiet = Math.min(100, Math.max(1, Math.floor(Number(f.limiet) || 50)));
  const regelId = f.regelId && UUID_RE.test(f.regelId) ? f.regelId : '';
  const terug = await teruggedraaid(userId);
  const rijen: JournaalRij[] = [];
  let tot = typeof f.voor === 'number' && Number.isFinite(f.voor) ? f.voor : undefined;
  let meer = false;
  for (let ronde = 0; ronde < 5 && rijen.length <= limiet; ronde++) {
    const r = await auditLijst({ ownerId: userId, action: JOURNAAL_ACTIE + '*', ...(tot ? { tot } : {}), limit: 200 });
    for (const a of r.items) {
      const j = journaalRijVan(a, terug);
      if (j && (!regelId || j.regelId === regelId)) rijen.push(j);
    }
    if (!r.nextCursor || !r.items.length) { meer = false; break; }
    meer = true;
    tot = r.items[r.items.length - 1].createdAt;
  }
  const uit = rijen.slice(0, limiet);
  return { rijen: uit, volgendeVoor: rijen.length > limiet || (meer && uit.length === limiet) ? uit[uit.length - 1].op : null };
}

/** Eén record van deze mens (id = id in het gedeelde journaal), of null. */
export async function journaalRecord(userId: string, id: string): Promise<JournaalRij | null> {
  if (!/^\d{1,19}$/.test(id)) return null;
  const terug = await teruggedraaid(userId);
  let tot: number | undefined;
  for (let ronde = 0; ronde < 10; ronde++) {
    const r = await auditLijst({ ownerId: userId, action: JOURNAAL_ACTIE + '*', ...(tot ? { tot } : {}), limit: 500 });
    const a = r.items.find((x) => x.id === id);
    if (a) return journaalRijVan(a, terug);
    if (!r.nextCursor || !r.items.length || BigInt(r.items[r.items.length - 1].id) < BigInt(id)) return null;
    tot = r.items[r.items.length - 1].createdAt;
  }
  return null;
}
export const isTeruggedraaid = async (userId: string, proactiefId: string): Promise<boolean> => (await teruggedraaid(userId)).has(proactiefId);

/** «Видалити дані асистента»: regels, inzichten (kaarten in het meldingencentrum) en bewaarde samenvattingen (briefings). Geen journaal. */
export async function wisGegevens(userId: string, wat: readonly PaiGegeven[]): Promise<{ regels: number; inzichten: number; samenvattingen: number }> {
  const uit = await metGebruiker(userId, async (q) => {
    const regels = wat.includes('regels') ? (await q('DELETE FROM app.proactief_regel WHERE user_id = $1', [userId])).rowCount ?? 0 : 0;
    const inzichten = wat.includes('inzichten')
      ? (await q("DELETE FROM app.melding_ecosysteem_gebeurtenissen WHERE user_id = $1 AND kanaal = 'proactief' AND COALESCE(externe_sleutel, '') NOT LIKE 'proactief:briefing:%'", [userId])).rowCount ?? 0 : 0;
    let samenvattingen = 0;
    if (wat.includes('samenvattingen')) {
      samenvattingen = (await q("DELETE FROM app.melding_ecosysteem_gebeurtenissen WHERE user_id = $1 AND kanaal = 'proactief' AND externe_sleutel LIKE 'proactief:briefing:%'", [userId])).rowCount ?? 0;
      await q('UPDATE app.proactief_instelling SET laatste_briefing = NULL WHERE user_id = $1', [userId]);
    }
    return { regels, inzichten, samenvattingen };
  });
  await schrijfJournaal(null, userId, { soort: 'stop', aantal: uit.regels + uit.inzichten + uit.samenvattingen, samenvatting: [
    'Дані асистента видалено: правил ' + uit.regels + ', знахідок ' + uit.inzichten + ', брифінгів ' + uit.samenvattingen + '. Записи журналу лишаються.',
    'Gegevens van de assistent gewist: regels ' + uit.regels + ', bevindingen ' + uit.inzichten + ', briefings ' + uit.samenvattingen + '. De logboekrecords blijven.'] });
  return uit;
}
