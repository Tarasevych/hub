// Termijnen die de server voor AI-toestemmingen aanvaardt (catalogus van /api/owner/ai/grants/list) en de ECHTE vervaldatum van
// toestemmingen na het opslaan. Voor elke plek die een toestemming geeft buiten «Доступи» (apps, serverkoppeling): dezelfde
// keuze, geen eigen constanten (besluit van de eigenaar t528u).
import { useCallback, useEffect, useState } from 'react';
import { api } from '../platform/client';
import { sessionBody } from '../agenten-gegevens';
import { resterendTekst, termijnOptiesVanServer, type ServerTermijnCatalogus, type Taal, type TermijnOptie } from '../../shared/toestemming-termijn';

type LijstGrant = { id: string; agentId: string; capability: string; expiresAt: number | null; revokedAt: number | null };
type Lijst = { grants?: LijstGrant[]; catalog?: ServerTermijnCatalogus };

export function useServerTermijnen(taal: Taal) {
  const [opties, setOpties] = useState<TermijnOptie[] | null>(null);
  const [fout, setFout] = useState(false);
  const laad = useCallback(async (): Promise<Lijst> => (await api.post('/api/owner/ai/grants/list', sessionBody())).data as Lijst, []);
  useEffect(() => { let weg = false; void laad().then((d) => { if (!weg) setOpties(termijnOptiesVanServer(d.catalog)); }).catch(() => { if (!weg) setFout(true); }); return () => { weg = true; }; }, [laad]);
  /** Na het opslaan: wat de server echt vastlegde voor deze agent en mogelijkheden («безстроково» of de resterende tijd). */
  const standNa = useCallback(async (agentId: string, caps: readonly string[]): Promise<string> => {
    const d = await laad();
    const nu = Date.now();
    const g = (d.grants ?? []).filter((x) => x.agentId === agentId && caps.includes(x.capability) && !x.revokedAt && (x.expiresAt === null || x.expiresAt > nu));
    if (!g.length) return '';
    const kortste = g.reduce((a, b) => ((a.expiresAt ?? Infinity) <= (b.expiresAt ?? Infinity) ? a : b));
    return resterendTekst(kortste.expiresAt, nu, taal);
  }, [laad, taal]);
  return { opties, fout, standNa };
}

/** Velden voor /api/owner/ai/grants/add bij een gekozen termijn: minuten null = echt zonder einde. */
/** Wat de server krijgt: de gekozen termijn-id (TERMIJN-001: 'termijn' gaat vóór 'minutes'); minutes alleen als terugval voor een oudere server. */
export const termijnVelden = (o: TermijnOptie) => ({ termijn: o.id, ...(o.minuten === null ? {} : { minutes: o.minuten }) });
