// Єдині налаштування масштабу та пояснень єдиної панелі сповіщень (MELDGROEP-001).
// Керує масштабом за замовчуванням (компактна 1-колонкова або розширена 2-колонкова панель) і розширеними поясненнями (uitleg-v3).
// Voorkeur voor de standaardschaal (1-kolom compact of 2-kolommen uitgebreid) en uitgebreide uitleg (uitleg-v3).

import { useEffect, useState } from 'react';
import { useVlag } from '../functievlag-lezen';

export type MeldingWeergaveStijl = 'puls' | 'v2';
export type MeldingPaneelSchaalVoorkeur = 'compact' | 'breed';

export type MeldingWeergaveStaat = {
  stijl: MeldingWeergaveStijl;
  schaal: MeldingPaneelSchaalVoorkeur | null;
  uitlegV3: boolean | null;
};

const OPSLAG_SLEUTEL = 'tsv:melding-weergave-keuze:v1';

const luisteraars = new Set<(staat: MeldingWeergaveStaat) => void>();

const kanaal: BroadcastChannel | null = (() => {
  try {
    return typeof BroadcastChannel === 'function' ? new BroadcastChannel('mr-melding-weergave-keuze') : null;
  } catch {
    return null;
  }
})();

function normaliseer(raw: unknown): MeldingWeergaveStaat {
  if (!raw || typeof raw !== 'object') return { stijl: 'puls', schaal: null, uitlegV3: null };
  const r = raw as { stijl?: unknown; schaal?: unknown; uitlegV3?: unknown };
  const schaal: MeldingPaneelSchaalVoorkeur | null =
    r.schaal === 'breed' ? 'breed' : r.schaal === 'compact' ? 'compact' : r.stijl === 'v2' ? 'compact' : null;
  return {
    stijl: 'puls',
    schaal,
    uitlegV3: typeof r.uitlegV3 === 'boolean' ? r.uitlegV3 : null,
  };
}

export function leesMeldingWeergaveKeuze(): MeldingWeergaveStaat {
  if (typeof window === 'undefined') return { stijl: 'puls', schaal: null, uitlegV3: null };
  try {
    const tekst = window.localStorage.getItem(OPSLAG_SLEUTEL);
    if (!tekst) {
      const stand = window.localStorage.getItem('tsv:melding-ecosysteem:stand:v1');
      return { stijl: 'puls', schaal: stand === 'ecosysteem' ? 'breed' : 'compact', uitlegV3: null };
    }
    return normaliseer(JSON.parse(tekst));
  } catch {
    return { stijl: 'puls', schaal: 'compact', uitlegV3: null };
  }
}

function verwittig(staat: MeldingWeergaveStaat): void {
  for (const fn of luisteraars) {
    try {
      fn(staat);
    } catch {
      /* помилка окремого слухача не зупиняє потік */
    }
  }
}

kanaal?.addEventListener('message', (ev) => {
  const nieuw = normaliseer(ev.data);
  try {
    window.localStorage.setItem(OPSLAG_SLEUTEL, JSON.stringify(nieuw));
  } catch {
    /* сховище недоступне */
  }
  verwittig(nieuw);
});

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (ev) => {
    if (ev.key === OPSLAG_SLEUTEL) {
      verwittig(leesMeldingWeergaveKeuze());
    }
  });
}

export function zetMeldingWeergaveKeuze(wijziging: Partial<MeldingWeergaveStaat>): MeldingWeergaveStaat {
  const huidig = leesMeldingWeergaveKeuze();
  const nieuw: MeldingWeergaveStaat = {
    stijl: 'puls',
    schaal:
      wijziging.schaal !== undefined
        ? wijziging.schaal
        : wijziging.stijl === 'v2'
          ? 'compact'
          : huidig.schaal,
    uitlegV3: wijziging.uitlegV3 !== undefined ? wijziging.uitlegV3 : huidig.uitlegV3,
  };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(OPSLAG_SLEUTEL, JSON.stringify(nieuw));
    } catch {
      /* сховище недоступне */
    }
  }
  verwittig(nieuw);
  try {
    kanaal?.postMessage(nieuw);
  } catch {
    /* канал недоступний */
  }
  return nieuw;
}

export function useMeldingWeergaveKeuze() {
  const vlagV2 = useVlag('meldingen-v2', false);
  const vlagUitlegV3 = useVlag('meldingen-uitleg-v3', false);
  const [staat, setStaat] = useState<MeldingWeergaveStaat>(() => leesMeldingWeergaveKeuze());

  useEffect(() => {
    setStaat(leesMeldingWeergaveKeuze());
    const bijWijziging = (volgende: MeldingWeergaveStaat) => setStaat(volgende);
    luisteraars.add(bijWijziging);
    return () => {
      luisteraars.delete(bijWijziging);
    };
  }, []);

  const eigenUitleg = staat.uitlegV3 !== null;
  const uitlegV3 = staat.uitlegV3 !== null ? staat.uitlegV3 : vlagUitlegV3;

  return {
    stijl: staat.stijl,
    schaal: staat.schaal,
    uitlegV3,
    eigenUitleg,
    vlagV2,
    vlagUitlegV3,
  };
}
