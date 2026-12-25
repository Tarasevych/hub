// UI-014 fase 2B (vlag meldingen-uitleg-v3): blijvende status per melding in de browser = cache van de server
// (backend/meldingen-status.ts). Wijzigen = meteen zichtbaar (optimistisch); mislukt de server, dan terug naar de vorige stand
// en het paneel zegt dat. Andere tabbladen volgen via BroadcastChannel; terug naar het tabblad = opnieuw lezen.
// SNELHEID-001: delta-verversing met `sinds` + tabbladcache per account zodat 224 KB JSON niet telkens opnieuw over de lijn gaat.
import { useEffect, useState } from 'react';
import { leesCacheAccountId } from '../../lees-cache';
import { api } from '../../platform/client';
import { meldingLichaam } from '../sessie-context';
import { legeStatus, normaliseerStatus, zetStatus, type StatusStand, type StatusWijziging } from '../../../shared/meldingen-v2/status';

const SESSIE_SLEUTEL = (acc: string) => `mr-meldingen-status-v1:${acc || 'anon'}`;

let actiefAccount = '';
let stand: StatusStand = legeStatus();
let heeftServerStand = false;
const luisteraars = new Set<(s: StatusStand) => void>();
const kanaal: BroadcastChannel | null = (() => { try { return typeof BroadcastChannel === 'function' ? new BroadcastChannel('mr-meldingen-status') : null; } catch { return null; } })();

function schrijfSessie(acc: string, s: StatusStand) {
  if (!acc) return;
  try {
    if (typeof sessionStorage !== 'undefined') sessionStorage.setItem(SESSIE_SLEUTEL(acc), JSON.stringify(s));
  } catch { /* quota */ }
}

function leesSessie(acc: string): StatusStand | null {
  if (!acc) return null;
  try {
    const ruw = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(SESSIE_SLEUTEL(acc)) : null;
    return ruw ? normaliseerStatus(JSON.parse(ruw)) : null;
  } catch {
    return null;
  }
}

function zorgAccount(): string {
  const acc = leesCacheAccountId();
  if (acc !== actiefAccount) {
    actiefAccount = acc;
    geladen = null;
    const gecachet = leesSessie(acc);
    if (gecachet) {
      stand = gecachet;
      heeftServerStand = gecachet.bijgewerkt > 0;
    } else {
      stand = legeStatus();
      heeftServerStand = false;
    }
  }
  return acc;
}

const zet = (s: StatusStand, uitzenden = true, vanServer = false) => {
  const acc = zorgAccount();
  stand = s;
  if (vanServer) {
    heeftServerStand = true;
    schrijfSessie(acc, s);
  }
  luisteraars.forEach((f) => f(s));
  if (uitzenden) try { kanaal?.postMessage({ account: acc, stand: s }); } catch { /* geen kanaal */ }
};

kanaal?.addEventListener('message', (e) => {
  const d = e.data as { account?: unknown; stand?: unknown } | null;
  const acc = zorgAccount();
  if (d && typeof d === 'object' && 'stand' in d) {
    if (typeof d.account === 'string' && d.account && acc && d.account !== acc) return;
    zet(normaliseerStatus(d.stand), false, true);
    return;
  }
  zet(normaliseerStatus(e.data), false, true);
});

let geladen: Promise<void> | null = null;

export const statusNu = () => { zorgAccount(); return stand; };
export function laadStatus(opnieuw = false): Promise<void> {
  zorgAccount();
  if (geladen && !opnieuw) return geladen;
  const lichaam = heeftServerStand && stand.bijgewerkt > 0 ? meldingLichaam({ sinds: stand.bijgewerkt }) : meldingLichaam();
  geladen = api.post('/api/owner/meldingen/status', lichaam).then((r) => {
    if (r.data?.ongewijzigd === true) return;
    if (r.data?.stand) zet(normaliseerStatus(r.data.stand), true, true);
  }, () => { geladen = null; });
  return geladen;
}
export async function wijzigStatus(w: StatusWijziging): Promise<boolean> {
  zorgAccount();
  const vorige = stand; zet(zetStatus(stand, w, 'eigenaar'));
  try { const r = await api.post('/api/owner/meldingen/status/zetten', meldingLichaam({ ...w })); if (!r.data?.stand) throw new Error('geen antwoord'); zet(normaliseerStatus(r.data.stand), true, true); return true; }
  catch { zet(vorige); return false; }
}
export async function zetBewaarDagen(dagen: number): Promise<boolean> {
  zorgAccount();
  const vorige = stand; zet({ ...stand, bewaarDagen: dagen });
  try { const r = await api.post('/api/owner/meldingen/status/zetten', meldingLichaam({ bewaarDagen: dagen })); if (!r.data?.stand) throw new Error('geen antwoord'); zet(normaliseerStatus(r.data.stand), true, true); return true; }
  catch { zet(vorige); return false; }
}
export function useStatusStand(actief: boolean): StatusStand {
  const [s, setS] = useState(() => statusNu());
  useEffect(() => {
    if (!actief) return;
    setS(statusNu());
    luisteraars.add(setS); void laadStatus();
    const zicht = () => { if (!document.hidden) void laadStatus(true); };
    document.addEventListener('visibilitychange', zicht);
    return () => { luisteraars.delete(setS); document.removeEventListener('visibilitychange', zicht); };
  }, [actief]);
  return s;
}
