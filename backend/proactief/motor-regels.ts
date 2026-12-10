// PROACTIEF-002 (10.12.2026) — motor «Правила на сервері»: zuivere regels, er gaat niets weg van de server.
import type { AnalyseMotor, AnalysePakket, AnalyseUitslag } from '../../shared/proactief/model';
import { analyseerPrijs } from '../../shared/proactief/prijs-herkenning';
import { analyseerOverlap } from '../../shared/proactief/agenda-overlap';

export function regelsMotor(extraWoorden: readonly string[] = []): AnalyseMotor {
  return {
    id: 'regels',
    async analyseer(p: AnalysePakket): Promise<AnalyseUitslag> {
      return p.soort === 'prijs-mail' ? analyseerPrijs(p, extraWoorden) : analyseerOverlap(p);
    },
  };
}
