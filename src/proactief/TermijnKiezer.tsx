// PROACTIEF-003 — ПАІ gebruikt de GEDEELDE termijnkeuze (src/gedeeld/TermijnKiezer.tsx), dezelfde als «Доступи» (#toegang).
// De opties zijn de termijnen die de ПАІ-server aanvaardt (contract: TERMIJNEN met TERMIJN_DAGEN; «altijd» = zonder einde).
// Zodra de server de ПАІ-rechten als gewone AI-toestemmingen bewaart, komen de opties uit dezelfde catalogus als in #toegang.
// Na het opslaan staat de echte vervaldatum van de server eronder («безстроково» of de resterende tijd).
import { TERMIJNEN, TERMIJN_DAGEN, type Recht, type Taal, type TermijnKeuze } from '../../shared/proactief/model';
import { STOP_KNOP, rechtRisicoTekst } from '../../shared/proactief/teksten';
import type { TermijnOptie } from '../../shared/toestemming-termijn';
import { TermijnKiezer as GedeeldeKiezer } from '../gedeeld/TermijnKiezer';
import { toonUitroepteken } from './proactief-client';
import type { Voortgang } from './useProactief';

export function VoortgangTekst({ v }: { v: Voortgang | undefined }) {
  return <p className='pai-status' role='status' aria-live='polite' data-stand={v?.stand ?? ''}>{v?.tekst ?? ''}</p>;
}

/** Opties uit het contract: de dagen van de server, «altijd» = minuten null. */
export const PAI_TERMIJN_OPTIES: readonly TermijnOptie[] = TERMIJNEN.map((t) => ({ id: t, minuten: t === 'altijd' ? null : TERMIJN_DAGEN[t] * 1440 }));

export function TermijnKiezer({ taal, recht, waarde, onKies, bezig, label, stand }: {
  taal: Taal; recht: Recht; waarde: TermijnKeuze | null; onKies: (k: TermijnKeuze) => void; bezig?: boolean; label: string; stand?: string;
}) {
  const risico = waarde != null && waarde !== 'uit' && toonUitroepteken(recht, waarde) ? rechtRisicoTekst(recht) : null;
  return <div className='pai-termijn' data-pai-termijn={recht}>
    <GedeeldeKiezer taal={taal} opties={PAI_TERMIJN_OPTIES} metUit waarde={waarde} onKies={(id) => onKies(id as TermijnKeuze)} bezig={bezig}
      label={label} stand={stand} risico={risico} stopTekst={STOP_KNOP} onStop={() => onKies('uit')} data={recht} />
  </div>;
}
