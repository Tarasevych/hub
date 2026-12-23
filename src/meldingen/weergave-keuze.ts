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

export interface PortaalUiterlijkSnapshot {
  themaKlas: 'theme-light' | 'theme-dark' | 'theme-plum-light' | 'theme-plum-dark';
  omlijstKlassen: string[];
  dataAccent: string;
  inlineTokens: Record<string, string>;
}

const PORTAAL_KLEUR_VARIABELEN = [
  '--bg',
  '--panel',
  '--surface',
  '--surface2',
  '--line',
  '--text',
  '--muted',
  '--faint',
  '--accent',
  '--accentText',
  '--accent-soft',
  '--good',
  '--danger',
  '--shadow',
  '--nav-hover',
  '--nav-active',
  '--staat-goed',
  '--staat-let',
  '--staat-fout',
] as const;

const PORTAAL_THEMA_KLASSEN = [
  'theme-plum-light',
  'theme-plum-dark',
  'theme-light',
  'theme-dark',
] as const;

const BEKENDE_PALET_KLASSEN = [
  'palet-kleur',
  'palet-maquette',
  'palet-klassiek-wit',
  'palet-klassiek-zwart',
  'theme-plum-light',
  'theme-plum-dark',
  'theme-light',
  'theme-dark',
] as const;

function leesAttribuutVeilig(el: Element | null, naam: string): string {
  if (!el) return '';
  if (typeof el.getAttribute === 'function') {
    return el.getAttribute(naam) || '';
  }
  if (naam === 'data-accent') {
    const dataset = (el as unknown as { dataset?: Record<string, string> }).dataset;
    if (dataset && typeof dataset.accent === 'string') return dataset.accent;
  }
  return '';
}

function verzamelPaletKlassen(bron: Element | null, doel: Set<string>): void {
  if (!bron) return;
  const classList = (bron as { classList?: { forEach?: (cb: (k: string) => void) => void; contains?: (k: string) => boolean } }).classList;
  if (classList && typeof classList.forEach === 'function') {
    classList.forEach((klas) => {
      if (
        klas.startsWith('palet-') ||
        klas.startsWith('theme-') ||
        klas.startsWith('dienst-')
      ) {
        doel.add(klas);
      }
    });
    return;
  }
  const className = (bron as { className?: unknown }).className;
  if (typeof className === 'string' && className.trim()) {
    for (const klas of className.split(/\s+/)) {
      if (
        klas.startsWith('palet-') ||
        klas.startsWith('theme-') ||
        klas.startsWith('dienst-')
      ) {
        doel.add(klas);
      }
    }
    return;
  }
  if (classList && typeof classList.contains === 'function') {
    for (const kandidaat of BEKENDE_PALET_KLASSEN) {
      if (classList.contains(kandidaat)) {
        doel.add(kandidaat);
      }
    }
  }
}

function handtekeningVanUiterlijk(u: PortaalUiterlijkSnapshot): string {
  const tokenParen = Object.keys(u.inlineTokens)
    .sort()
    .map((sleutel) => `${sleutel}:${u.inlineTokens[sleutel]}`)
    .join(';');
  return `${u.themaKlas}|${u.omlijstKlassen.join(',')}|${u.dataAccent}|${tokenParen}`;
}

export function leesPortaalUiterlijk(): PortaalUiterlijkSnapshot {
  if (typeof document === 'undefined') {
    return {
      themaKlas: 'theme-light',
      omlijstKlassen: ['theme-light', 'palet-kleur'],
      dataAccent: '',
      inlineTokens: {},
    };
  }

  const root = document.documentElement ?? null;
  const chrome = typeof document.querySelector === 'function' ? document.querySelector<HTMLElement>('.canonical-chrome') : null;
  const body = document.body ?? null;

  let themaKlas: PortaalUiterlijkSnapshot['themaKlas'] = 'theme-light';
  let themaGevonden = false;
  for (const el of [chrome, root, body]) {
    if (!el || themaGevonden || typeof el.classList?.contains !== 'function') continue;
    for (const kandidaat of PORTAAL_THEMA_KLASSEN) {
      if (el.classList.contains(kandidaat)) {
        themaKlas = kandidaat;
        themaGevonden = true;
        break;
      }
    }
  }
  if (
    !themaGevonden &&
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches
  ) {
    themaKlas = 'theme-dark';
  }

  const klassenSet = new Set<string>([themaKlas]);
  verzamelPaletKlassen(root, klassenSet);
  verzamelPaletKlassen(body, klassenSet);
  verzamelPaletKlassen(chrome, klassenSet);
  // Якщо палітра не виставлена явно, успадковуємо канонічну кольорову палітру сайту.
  const heeftPalet = Array.from(klassenSet).some((k) => k.startsWith('palet-'));
  if (!heeftPalet) {
    klassenSet.add('palet-kleur');
  }

  const dataAccent =
    leesAttribuutVeilig(chrome, 'data-accent') ||
    leesAttribuutVeilig(root, 'data-accent') ||
    leesAttribuutVeilig(body, 'data-accent') ||
    '';

  const inlineTokens: Record<string, string> = {};
  if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
    const primair = chrome ? window.getComputedStyle(chrome) : null;
    const secundair = root ? window.getComputedStyle(root) : null;
    for (const varNaam of PORTAAL_KLEUR_VARIABELEN) {
      const waarde = (
        primair?.getPropertyValue(varNaam) ||
        secundair?.getPropertyValue(varNaam) ||
        ''
      ).trim();
      if (waarde) {
        inlineTokens[varNaam] = waarde;
      }
    }
  }

  return {
    themaKlas,
    omlijstKlassen: Array.from(klassenSet),
    dataAccent,
    inlineTokens,
  };
}

export function usePortaalUiterlijk(actief = true): PortaalUiterlijkSnapshot {
  const [uiterlijk, setUiterlijk] = useState<PortaalUiterlijkSnapshot>(() =>
    leesPortaalUiterlijk()
  );

  useEffect(() => {
    if (typeof document === 'undefined') return;
    let actieveHandtekening = handtekeningVanUiterlijk(uiterlijk);

    const ververs = () => {
      const nieuw = leesPortaalUiterlijk();
      const handtekening = handtekeningVanUiterlijk(nieuw);
      if (handtekening !== actieveHandtekening) {
        actieveHandtekening = handtekening;
        setUiterlijk(nieuw);
      }
    };

    ververs();
    if (!actief) return;

    const observatoren: MutationObserver[] = [];
    if (typeof MutationObserver !== 'undefined') {
      const attrFilter = ['class', 'data-accent', 'style', 'data-thema'];
      try {
        if (document.documentElement) {
          const rootObs = new MutationObserver(ververs);
          rootObs.observe(document.documentElement, {
            attributes: true,
            attributeFilter: attrFilter,
          });
          observatoren.push(rootObs);
        }
      } catch {
        /* ігноруємо не-DOM макети в тестах */
      }

      try {
        const chromeEl = typeof document.querySelector === 'function' ? document.querySelector('.canonical-chrome') : null;
        if (chromeEl) {
          const chromeObs = new MutationObserver(ververs);
          chromeObs.observe(chromeEl, {
            attributes: true,
            attributeFilter: attrFilter,
          });
          observatoren.push(chromeObs);
        }
      } catch {
        /* ігноруємо не-DOM макети в тестах */
      }
    }

    const mediaQuery =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-color-scheme: dark)')
        : null;
    const onSchema = () => ververs();
    mediaQuery?.addEventListener?.('change', onSchema);
    if (typeof window !== 'undefined') {
      window.addEventListener?.('mijn-ruimte:thema-gewijzigd', onSchema);
      window.addEventListener?.('storage', onSchema);
    }

    return () => {
      for (const obs of observatoren) obs.disconnect?.();
      mediaQuery?.removeEventListener?.('change', onSchema);
      if (typeof window !== 'undefined') {
        window.removeEventListener?.('mijn-ruimte:thema-gewijzigd', onSchema);
        window.removeEventListener?.('storage', onSchema);
      }
    };
  }, [actief]);

  return uiterlijk;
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
