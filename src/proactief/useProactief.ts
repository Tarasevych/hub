// PROACTIEF-003 (10.12.2026) — toestand van de ПАІ-schermen: overzicht, motorstatus, voortgang per knop, optimistische wijzigingen.
// Hoofdvlag uit → niets ophalen en niets tonen (overzicht wordt dan niet eens gevraagd).
// Elke knop krijgt een sleutel; voortgang(sleutel) geeft «Виконується…», «Готово» of de echte fouttekst — nooit stil.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useVlag } from '../functievlag-lezen';
import { PROACTIEF_VLAG, type MotorId, type Taal } from '../../shared/proactief/model';
import type { OverzichtUit, ProactiefRegel } from '../../shared/proactief/contract';
import { VOORTGANG, proactiefTekst } from '../../shared/proactief/teksten';
import { foutTekst, proactiefAanroep, proactiefMacketAan, type FoutCodeUi, type ProactiefRoutesUi, type ProactiefRouteNaamUi, type Uitkomst } from './proactief-client';
import type { MotorStatus } from '../../shared/proactief/model';

export type Voortgang = { stand: 'bezig' | 'gelukt' | 'mislukt'; tekst: string; code?: FoutCodeUi };
export type ProactiefStaat = ReturnType<typeof useProactief>;

/** Vlag aan? In de ontwikkeling met de macket telt de vlag als aan (de macket heeft geen echte vlaggen). */
export function useProactiefVlag(): boolean {
  const vlag = useVlag(PROACTIEF_VLAG);
  return vlag || proactiefMacketAan() || macketUrl();
}
const macketUrl = (): boolean => {
  try { return Boolean((import.meta as unknown as { env?: { DEV?: boolean } }).env?.DEV) && typeof window !== 'undefined' && (new URLSearchParams(window.location.search).get('proactief-macket') === '1' || window.localStorage.getItem('proactief-macket') === '1'); } catch { return false; }
};

export function useProactief(taal: Taal) {
  const vlag = useProactiefVlag();
  const [overzicht, setOverzicht] = useState<OverzichtUit | null>(null);
  const [statussen, setStatussen] = useState<MotorStatus[] | null>(null);
  const [laden, setLaden] = useState(false);
  const [fout, setFout] = useState<string | null>(null);
  const [voortgang, setVoortgang] = useState<Record<string, Voortgang>>({});
  const timers = useRef<Record<string, number>>({});
  const levend = useRef(true);
  useEffect(() => () => { levend.current = false; for (const t of Object.values(timers.current)) clearTimeout(t); }, []);

  const zet = useCallback((sleutel: string, v: Voortgang | null) => {
    if (!levend.current) return;
    if (timers.current[sleutel]) clearTimeout(timers.current[sleutel]);
    setVoortgang((oud) => { const n = { ...oud }; if (v) n[sleutel] = v; else delete n[sleutel]; return n; });
    // «Готово» blijft 4 s staan; een fout blijft staan tot de volgende poging (de mens moet hem kunnen lezen).
    if (v?.stand === 'gelukt') timers.current[sleutel] = window.setTimeout(() => zet(sleutel, null), 4000);
  }, []);

  const herlaad = useCallback(async () => {
    if (!vlag) return;
    setLaden(true);
    const [o, s] = await Promise.all([proactiefAanroep('overzicht', {}), proactiefAanroep('motor/status', {})]);
    if (!levend.current) return;
    setLaden(false);
    if (o.ok) { setOverzicht(o); setFout(null); } else setFout(foutTekst(o.code, taal));
    if (s.ok) setStatussen(s.statussen);
  }, [vlag, taal]);
  useEffect(() => { void herlaad(); }, [herlaad]);

  /** Voert een aanroep uit met voortgang onder «sleutel». na: wat er bij succes lokaal verandert (zonder te wachten op herladen). */
  const doe = useCallback(async <N extends ProactiefRouteNaamUi>(
    sleutel: string, naam: N, invoer: ProactiefRoutesUi[N]['in'],
    opties: { herladen?: boolean; optimistisch?: (o: OverzichtUit) => OverzichtUit; gelukt?: string } = {},
  ): Promise<Uitkomst<ProactiefRoutesUi[N]['uit']>> => {
    zet(sleutel, { stand: 'bezig', tekst: proactiefTekst(VOORTGANG.bezig, taal) });
    let terug: OverzichtUit | null = null;
    if (opties.optimistisch) setOverzicht((o) => { terug = o; return o ? opties.optimistisch!(o) : o; });
    const u = await proactiefAanroep(naam, invoer);
    if (u.ok) {
      zet(sleutel, { stand: 'gelukt', tekst: opties.gelukt ?? proactiefTekst(VOORTGANG.gelukt, taal) });
      if (opties.herladen !== false) void herlaad();
    } else {
      if (terug) setOverzicht(terug);
      zet(sleutel, { stand: 'mislukt', tekst: foutTekst(u.code, taal), code: u.code });
    }
    return u;
  }, [herlaad, taal, zet]);

  const statusVan = useCallback((m: MotorId) => statussen?.find((s) => s.motor === m), [statussen]);
  const controleerMotoren = useCallback(async () => {
    const u = await doe('motor-status', 'motor/status', { opnieuw: true }, { herladen: false });
    if (u.ok) setStatussen(u.statussen);
    return u;
  }, [doe]);

  /** Optimistisch: regel aan/uit meteen in beeld, terug bij een fout. */
  const zetRegel = useCallback((r: ProactiefRegel, aan: boolean) => doe('regel-' + r.id, 'regel/opslaan',
    { id: r.id, soort: r.soort, aan, bronnen: r.bronnen, criteria: r.criteria, intervalMin: r.intervalMin },
    { optimistisch: (o) => ({ ...o, regels: o.regels.map((x) => (x.id === r.id ? { ...x, aan } : x)) }) }), [doe]);

  return { vlag, overzicht, statussen, laden, fout, voortgang, zet, herlaad, doe, statusVan, controleerMotoren, zetRegel };
}
