// KOPPELAARS-001 (03.12.2026): welke agenten de pagina's tonen. zcode alleen met de vlag koppelaar-zcode-v1 aan (voor deze
// gebruiker, zoals /api/flags hem uitrekent). De server filtert zijn overzichten ook (backend/connector-v2.ts → zichtbareV2Agenten);
// dit is de tweede laag voor lijsten die uit de gedeelde catalogus komen (V2_AGENTEN, BORD_AGENTEN, INTEGRATIES).
import { useMemo } from 'react';
import { V2_AGENTEN, type V2Agent } from '../../shared/connector-v2/agenten';
import { VLAG_ZCODE, zichtbaarMetVlag } from '../../shared/connector-v2/nieuwe-koppelaars';
import { useVlag, vlagNu } from '../functievlag-lezen';
import { INTEGRATIES, type Integratie } from '../../shared/integraties-catalogus';

/** Zonder hook: leest de vlaggencache van dit moment (nog niet geladen = verborgen). */
export const agentZichtbaar = (id: string): boolean => zichtbaarMetVlag(id, (s) => vlagNu(s));
export const zichtbareV2Agenten = (): readonly V2Agent[] => V2_AGENTEN.filter((a) => agentZichtbaar(a.slug));
export const filterZichtbaar = <T,>(lijst: readonly T[], id: (x: T) => string): T[] => lijst.filter((x) => agentZichtbaar(id(x)));

/** Met hook: de component tekent opnieuw zodra de vlaggen binnen zijn of wijzigen. */
export function useAgentZichtbaar(): (id: string) => boolean {
  const zcode = useVlag(VLAG_ZCODE);
  return useMemo(() => (id: string) => zichtbaarMetVlag(id, (s) => (s === VLAG_ZCODE ? zcode : vlagNu(s))), [zcode]);
}
export function useZichtbareV2Agenten(): readonly V2Agent[] {
  const zichtbaar = useAgentZichtbaar();
  return useMemo(() => V2_AGENTEN.filter((a) => zichtbaar(a.slug)), [zichtbaar]);
}

/** De integratiecatalogus zonder de regels achter een uitgezette vlag (zelfde id als de agent: 'zcode'). */
export function useZichtbareIntegraties(): readonly Integratie[] {
  const zichtbaar = useAgentZichtbaar();
  return useMemo(() => INTEGRATIES.filter((i) => zichtbaar(i.id)), [zichtbaar]);
}
