// PROACTIEF-002 (10.12.2026) — inzichten van de Proactieve AI-assistent in het BESTAANDE meldingencentrum (kanaal «proactief»).
// Geen eigen tabel: slaGebeurtenisOp(lade, …) met externe_sleutel = inzichtSleutel(soort, hash) (dubbel = herhaling, geen nieuwe kaart),
// een «uitleg» die zegt wat er gevonden is en wat het betekent, knoppen (goedkeuren/afwijzen/regel uit/bron openen) en
// meta { voorstelId, voorstelHash, regelId }. De velden titel/bericht/uitleg zijn Oekraïens (zoals de rest van het centrum);
// de Nederlandse tekst staat in meta.nl voor de interface. Nooit adressen of tekst van brieven.
import { createHash } from 'node:crypto';
import { slaGebeurtenisOp } from '../meldingen-ecosysteem';
import { PROACTIEF_ROUTE_VOORVOEGSEL } from '../../shared/proactief/contract';
import { inzichtSleutel, type RegelSoort, type Tweetalig } from '../../shared/proactief/model';
import { KNOP } from '../../shared/proactief/teksten';
import type { RegelSoortUitgebreid } from './aanvulling';

export const korteHash = (...delen: unknown[]): string => createHash('sha256').update(delen.map(String).join('|')).digest('hex').slice(0, 40);
export const PAGINA = '/proactief';

export type Inzicht = {
  soort: RegelSoortUitgebreid | 'motor' | 'briefing';
  sleutel: string;
  titel: Tweetalig; bericht: Tweetalig; uitleg: Tweetalig;
  ernst?: 'info' | 'waarschuwing' | 'kritiek';
  regelId?: string | null;
  voorstel?: { id: string; hash: string; verlooptOp: number } | null;
  bronLink?: string | null;
  knoppen?: boolean;
};
type Melder = (userId: string, invoer: Record<string, unknown>) => Promise<{ id: string }>;
const echt: Melder = async (userId, invoer) => slaGebeurtenisOp({ userId, ruimte: 'prive' } as never, invoer);
let melder: Melder = echt;
/** Alleen voor tests. */
export function zetMelder(m: Melder | null): void { melder = m ?? echt; }

export const sleutelVoor = (soort: Inzicht['soort'], hash: string): string =>
  soort === 'motor' || soort === 'briefing' ? ('proactief:' + soort + ':' + hash).slice(0, 180) : inzichtSleutel(soort as RegelSoort, hash);

export async function schrijfInzicht(userId: string, i: Inzicht): Promise<string | null> {
  const acties: Record<string, unknown>[] = [];
  if (i.voorstel) {
    acties.push({ id: 'proactief.goedkeuren', labelUk: KNOP.goedkeuren[0], labelNl: KNOP.goedkeuren[1], soort: 'api', href: PROACTIEF_ROUTE_VOORVOEGSEL + 'voorstel/besluit', bevestigingNodig: true, verlooptOp: i.voorstel.verlooptOp });
    acties.push({ id: 'proactief.afwijzen', labelUk: KNOP.afwijzen[0], labelNl: KNOP.afwijzen[1], soort: 'api', href: PROACTIEF_ROUTE_VOORVOEGSEL + 'voorstel/besluit', verlooptOp: i.voorstel.verlooptOp });
  }
  if (i.regelId && i.knoppen !== false) acties.push({ id: 'proactief.regel-uit', labelUk: KNOP.regelUit[0], labelNl: KNOP.regelUit[1], soort: 'api', href: PROACTIEF_ROUTE_VOORVOEGSEL + 'regel/stoppen', bevestigingNodig: true });
  acties.push({ id: 'proactief.bron-openen', labelUk: KNOP.bronOpenen[0], labelNl: KNOP.bronOpenen[1], soort: 'navigeer', href: i.bronLink || PAGINA });
  try {
    const g = await melder(userId, {
      externeSleutel: sleutelVoor(i.soort, i.sleutel), kanaal: 'proactief', subdomein: 'ai', bron: 'proactief:' + i.soort,
      soort: 'proactief.' + i.soort, ernst: i.ernst ?? 'info', titel: i.titel[0], bericht: i.bericht[0], uitleg: i.uitleg[0],
      contextLabel: 'AI-асистент', link: i.voorstel ? PAGINA + '?voorstel=' + i.voorstel.id : PAGINA, acties,
      meta: { voorstelId: i.voorstel?.id ?? null, voorstelHash: i.voorstel?.hash ?? null, regelId: i.regelId ?? null, nl: { titel: i.titel[1], bericht: i.bericht[1], uitleg: i.uitleg[1] } },
    });
    return g?.id ? String(g.id) : null;
  } catch (e) {
    console.error('[proactief] inzicht niet opgeslagen:', (e as Error)?.message || 'fout');
    return null;
  }
}
