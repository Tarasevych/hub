/**
 * Клієнтські запити конструктора робочих потоків (/api/owner/ai/werkstromen/*).
 * Client-aanroepen voor de ecosysteem-werkstromenbouwer.
 */
import { api } from '../platform/client';
import { ecosystemTabContext } from '../tab-context';
import type { EcosysteemRuimte } from '../../shared/ecosysteem-uri';
import type {
  WerkstroomDefinitie,
  WerkstroomRun,
  WerkstroomSimulatieUitkomst,
} from '../../shared/werkstromen-model';

const sessieBasis = () => ({
  service: 'ai',
  tabContext: ecosystemTabContext(),
  sourceOrigin: typeof location !== 'undefined' ? location.origin : '',
});

export interface WerkstromenOverzichtAntwoord {
  ok: boolean;
  ruimte: EcosysteemRuimte;
  stromen: WerkstroomDefinitie[];
  runs: WerkstroomRun[];
}

export async function haalWerkstromenOp(): Promise<WerkstromenOverzichtAntwoord> {
  const res = await api.post('/api/owner/ai/werkstromen/lijst', sessieBasis());
  return res.data as WerkstromenOverzichtAntwoord;
}

export async function slaWerkstroomOp(
  werkstroom: Partial<WerkstroomDefinitie>,
): Promise<{ ok: boolean; ruimte: EcosysteemRuimte; werkstroom: WerkstroomDefinitie }> {
  const res = await api.post('/api/owner/ai/werkstromen/opslaan', {
    ...sessieBasis(),
    werkstroom,
  });
  return res.data as { ok: boolean; ruimte: EcosysteemRuimte; werkstroom: WerkstroomDefinitie };
}

export async function schakelWerkstroomStatus(
  idOfSlug: string,
  actie: 'pauzeer' | 'hervat' | 'intrekken' | 'reset_noodstop',
): Promise<{ ok: boolean; ruimte: EcosysteemRuimte; werkstroom: WerkstroomDefinitie }> {
  const res = await api.post('/api/owner/ai/werkstromen/schakelen', {
    ...sessieBasis(),
    id: idOfSlug,
    actie,
  });
  return res.data as { ok: boolean; ruimte: EcosysteemRuimte; werkstroom: WerkstroomDefinitie };
}

export async function activeerWerkstroomNoodstop(
  reden = 'handmatige_noodstop',
): Promise<{
  ok: boolean;
  ruimte: EcosysteemRuimte;
  aantalGestopteStromen: number;
  aantalGeannuleerdeRuns: number;
  tijdstip: string;
}> {
  const res = await api.post('/api/owner/ai/werkstromen/noodstop', {
    ...sessieBasis(),
    reden,
  });
  return res.data as {
    ok: boolean;
    ruimte: EcosysteemRuimte;
    aantalGestopteStromen: number;
    aantalGeannuleerdeRuns: number;
    tijdstip: string;
  };
}

export async function simuleerWerkstroomVoorbeeld(
  werkstroom: Partial<WerkstroomDefinitie>,
  gebeurtenis: { gebeurtenisSoort?: string; bronDienst?: string; payload?: Record<string, unknown>; diepte?: number },
): Promise<WerkstroomSimulatieUitkomst> {
  const res = await api.post('/api/owner/ai/werkstromen/simuleren', {
    ...sessieBasis(),
    werkstroom,
    gebeurtenis,
  });
  return res.data as WerkstroomSimulatieUitkomst;
}

export async function voerWerkstroomNuUit(
  idOfSlug: string,
  gebeurtenis?: { gebeurtenisSoort?: string; payload?: Record<string, unknown> },
): Promise<{ ok: boolean; ruimte: EcosysteemRuimte; run: WerkstroomRun }> {
  const res = await api.post('/api/owner/ai/werkstromen/uitvoeren', {
    ...sessieBasis(),
    id: idOfSlug,
    gebeurtenis,
  });
  return res.data as { ok: boolean; ruimte: EcosysteemRuimte; run: WerkstroomRun };
}
