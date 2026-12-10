// Wat uitvalt als een bron of toestemming van de assistent uitgaat. De server (samenhang, SAMENHANG-002) kent de keten
// «bron → regel» niet als aparte rijen; die staat wel in het overzicht van de assistent zelf (regel.bronnen, toestemmingen).
// Hier worden daaruit alleen rijen AFGELEID voor de waarschuwing «Ця зміна вимкне також: …»; ze worden nooit als schakelaar of rij
// getoond en bevatten geen eigen waarheid: alles komt uit het overzicht dat de server net gaf.
// Що вимкнеться разом із джерелом: ланцюжок «джерело → правило» береться з огляду асистента (regel.bronnen, дозволи).
import type { OverzichtUit } from '../../shared/proactief/contract';
import { toestemmingActief } from '../../shared/proactief/model';
import { REGEL_NAAM } from '../../shared/proactief/teksten';
import type { SamenhangItem } from '../../shared/samenhang';

const rij = (id: string, naam: readonly [string, string], staat: SamenhangItem['staat'], vereist: string[]): SamenhangItem => ({
  id, naam: [naam[0], naam[1]], plekken: ['proactief'], staat, vereist, conflicten: [], reden: null, instellenPad: null, voordelen: [], nadelen: [], wieKan: 'gebruiker',
});

export function afgeleideRijen(o: Pick<OverzichtUit, 'bronnen' | 'regels' | 'toestemmingen'>, nu: number): SamenhangItem[] {
  const lijst: SamenhangItem[] = [];
  for (const b of o.bronnen) {
    if (b.soort !== 'mail' && b.soort !== 'agenda') continue;
    const leest = o.toestemmingen.some((t) => t.bron === b.id && t.recht === 'lezen.koppen' && toestemmingActief(t, nu));
    lijst.push(rij('bron.' + b.id, [b.label, b.label], leest ? 'aan' : 'uit', ['pai']));
  }
  for (const r of o.regels) lijst.push(rij('regel.' + r.id, REGEL_NAAM[r.soort], r.aan && !r.gestoptOp ? 'aan' : 'uit', ['pai', ...r.bronnen.map((b) => 'bron.' + b)]));
  return lijst;
}
