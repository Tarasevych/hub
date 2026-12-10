// PROACTIEF-002 (10.12.2026) — toestemmingen van de Proactieve AI-assistent: wie, welk recht, uit welke bron, tot wanneer.
// Beslissing van de eigenaar (t525u): de TERMIJN kiest de mens — 1 dag, 7 dagen, 30 dagen of «Завжди» = verloopt_op NULL, echt zonder
// einde. Er is hier geen plafond en geen stille omzetting. Een recht met RECHT_INFO[recht].stapOp vraagt bij het geven een verse
// login-bevestiging (de route controleert die; hier wordt alleen het tijdstip en de methode bewaard). Intrekken vraagt niets.
import type { Q } from './poort';
import { fout } from './poort';
import { schrijfJournaal } from './journaal';
import { toestemmingVan, toestemmingenVan, UUID_RE } from './opslag';
import {
  RECHT_INFO, isRecht, isTermijn, rechtPastBijBron, toestemmingActief, toestemmingStand, verlooptOpVan,
  type Recht, type Termijn, type ToestemmingRij,
} from '../../shared/proactief/model';
import type { ProactiefToestemming } from '../../shared/proactief/contract';
import { RECHT_NAAM, TERMIJN_NAAM, toestemmingUitleg } from '../../shared/proactief/teksten';

export type StapOpBewijs = { at: number; methode: string };

export function toestemmingNaarBuiten(t: ToestemmingRij, bronLabel: string, nu: number): ProactiefToestemming {
  const stand = toestemmingStand(t, nu);
  return { ...t, stand, risico: RECHT_INFO[t.recht].risico, uitroepteken: RECHT_INFO[t.recht].uitroepteken, uitleg: toestemmingUitleg(t.recht, bronLabel, t.verlooptOp, stand) };
}

/** Controleert de invoer; gooit de juiste contractfout. Geen standaardwaarden. */
export function controleerVerlenen(b: Record<string, unknown>): { bron: string; recht: Recht; termijn: Termijn } {
  if (!isRecht(b.recht) || typeof b.bron !== 'string') fout('PROACTIEF_TOESTEMMING_ONGELDIG');
  if (!isTermijn(b.termijn)) fout('PROACTIEF_TERMIJN_ONGELDIG');
  const recht = b.recht as Recht, bron = String(b.bron);
  if (!rechtPastBijBron(recht, bron)) fout('PROACTIEF_TOESTEMMING_ONGELDIG');
  return { bron, recht, termijn: b.termijn as Termijn };
}

export async function verleen(q: Q, userId: string, inv: { bron: string; recht: Recht; termijn: Termijn }, stapOp: StapOpBewijs | null, nu: number, bronLabel: string): Promise<ToestemmingRij> {
  if (RECHT_INFO[inv.recht].stapOp && !stapOp) fout('STEP_UP_STRONG_REQUIRED');
  const tot = verlooptOpVan(inv.termijn, nu);
  const r = await q(
    `INSERT INTO app.proactief_toestemming (user_id, bron, recht, termijn, verleend_op, verloopt_op, ingetrokken_op, stap_op_at, stap_op_methode, verlopen_gemeld_op)
     VALUES ($1, $2, $3, $4, to_timestamp($5 / 1000.0), CASE WHEN $6::bigint IS NULL THEN NULL ELSE to_timestamp($6::bigint / 1000.0) END, NULL,
             CASE WHEN $7::bigint IS NULL THEN NULL ELSE to_timestamp($7::bigint / 1000.0) END, $8, NULL)
     ON CONFLICT (user_id, bron, recht) DO UPDATE SET termijn = EXCLUDED.termijn, verleend_op = EXCLUDED.verleend_op, verloopt_op = EXCLUDED.verloopt_op,
       ingetrokken_op = NULL, stap_op_at = EXCLUDED.stap_op_at, stap_op_methode = EXCLUDED.stap_op_methode, verlopen_gemeld_op = NULL
     RETURNING *`,
    [userId, inv.bron, inv.recht, inv.termijn, nu, tot, stapOp ? stapOp.at : null, stapOp ? stapOp.methode.slice(0, 40) : null],
  );
  const t = toestemmingVan(r.rows[0]);
  const uitleg = toestemmingUitleg(t.recht, bronLabel, t.verlooptOp, toestemmingStand(t, nu));
  await schrijfJournaal(q, userId, {
    soort: 'instelling', toestemmingId: t.id,
    samenvatting: ['Дозвіл надано (' + TERMIJN_NAAM[inv.termijn][0] + ', ' + RECHT_NAAM[inv.recht][0] + '). ' + uitleg[0], 'Toestemming gegeven (' + TERMIJN_NAAM[inv.termijn][1] + ', ' + RECHT_NAAM[inv.recht][1] + '). ' + uitleg[1]],
  });
  return t;
}

/** Intrekken: per id of alle rechten van één bron. Geen verse bevestiging nodig (stoppen kan altijd). */
export async function trekIn(q: Q, userId: string, b: Record<string, unknown>): Promise<number> {
  let r;
  if (typeof b.id === 'string') {
    if (!UUID_RE.test(b.id)) fout('PROACTIEF_TOESTEMMING_ONGELDIG');
    r = await q('UPDATE app.proactief_toestemming SET ingetrokken_op = now() WHERE user_id = $1 AND id = $2 AND ingetrokken_op IS NULL', [userId, b.id]);
  } else if (typeof b.bron === 'string' && b.bron.length <= 140) {
    r = await q('UPDATE app.proactief_toestemming SET ingetrokken_op = now() WHERE user_id = $1 AND bron = $2 AND ingetrokken_op IS NULL', [userId, b.bron]);
  } else return fout('PROACTIEF_INVOER_ONGELDIG');
  const n = r.rowCount ?? 0;
  if (n) await schrijfJournaal(q, userId, { soort: 'stop', aantal: n, samenvatting: ['Знято дозволів: ' + n + '. Асистент більше не може цього робити без вашого схвалення.', 'Toestemmingen ingetrokken: ' + n + '. De assistent doet dit niet meer zonder uw goedkeuring.'] });
  return n;
}

/**
 * Het ENIGE punt waar de assistent vraagt «mag ik dit?». Actief = niet ingetrokken en (geen einde of einde in de toekomst).
 * Een verlopen toestemming werkt niet; het journaal krijgt daar één keer een regel over.
 */
export async function actieveToestemming(q: Q, userId: string, bron: string, recht: Recht, nu: number): Promise<ToestemmingRij | null> {
  const r = (await q('SELECT * FROM app.proactief_toestemming WHERE user_id = $1 AND bron = $2 AND recht = $3', [userId, bron, recht])).rows[0];
  if (!r) return null;
  const t = toestemmingVan(r);
  if (toestemmingActief(t, nu)) return t;
  if (toestemmingStand(t, nu) === 'verlopen' && !r.verlopen_gemeld_op) {
    const upd = await q('UPDATE app.proactief_toestemming SET verlopen_gemeld_op = now() WHERE user_id = $1 AND id = $2 AND verlopen_gemeld_op IS NULL', [userId, t.id]);
    if (upd.rowCount) await schrijfJournaal(q, userId, { soort: 'instelling', toestemmingId: t.id, samenvatting: ['Строк дозволу минув (' + RECHT_NAAM[recht][0] + '). Тепер асистент знову питатиме вас.', 'De toestemming is verlopen (' + RECHT_NAAM[recht][1] + '). De assistent vraagt het u nu weer.'] });
  }
  return null;
}

export const alleToestemmingen = toestemmingenVan;
