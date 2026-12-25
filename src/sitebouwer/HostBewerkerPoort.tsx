// SNELHEID-001: легкі ворота живого редактора сайту (HostBewerkerPoort).
// Замість безумовного завантаження 501 КБ HostBewerkerSchil.tsx + 61 КБ sitebouwer.css і 3 постійних MutationObserver
// на кожній сторінці, цей модуль кешує легку перевірку `/api/sitebouwer/host/actief` на 60 с і підвантажує важкий
// конструктор лише тоді, коли власник справді натиснув «Редактор сайту», відкрив ?sb_pag= або має опубліковані правки сторінки.
import { Suspense, lazy, useEffect, useState, type ReactNode } from 'react';
import type { HostSiteOntwerp } from '../../shared/sitebouwer-host-model';
import type { BouwerTaal } from '../../shared/sitebouwer-model';
import { api } from '../platform/client';

const HostBewerkerSchil = lazy(() => import('./HostBewerkerSchil'));

export interface HostBewerkerPoortProps {
  lang: BouwerTaal;
  current: string;
  activeTab: string;
  signedOut: boolean;
  vlagAan: boolean;
  tabContext: string;
  workspaceEl: HTMLElement | null;
  bewerkModus: boolean;
  onSetBewerkModus: (v: boolean) => void;
  onKanBewerkenChange?: (kan: boolean) => void;
  children: ReactNode;
}

type ActiefAntwoord = {
  actief: boolean;
  magBewerken: boolean;
  heeftGepubliceerdeWijzigingen: boolean;
  op: number;
};

const ACTIEF_CACHE_TTL_MS = 60_000;
const actiefCache = new Map<string, ActiefAntwoord>();
const actiefLopend = new Map<string, Promise<ActiefAntwoord | null>>();

export function heeftGepubliceerdeHostWijzigingen(ontwerp: HostSiteOntwerp | null | undefined): boolean {
  if (!ontwerp || typeof ontwerp !== 'object') return false;
  if (ontwerp.thema && Object.keys(ontwerp.thema).length > 0) return true;
  if (ontwerp.merkSysteem) return true;
  if (Array.isArray(ontwerp.aangepastePaginas) && ontwerp.aangepastePaginas.length > 0) return true;
  if (ontwerp.paginas && typeof ontwerp.paginas === 'object') {
    for (const pag of Object.values(ontwerp.paginas)) {
      if (!pag || typeof pag !== 'object') continue;
      if (pag.elementen && Object.keys(pag.elementen).length > 0) return true;
      if (Array.isArray(pag.secties) && pag.secties.length > 0) return true;
    }
  }
  return false;
}

async function leesHostActiefStatus(tabContext: string, cacheSleutel: string): Promise<ActiefAntwoord | null> {
  const nu = Date.now();
  const bestaand = actiefCache.get(cacheSleutel);
  if (bestaand && nu - bestaand.op < ACTIEF_CACHE_TTL_MS) return bestaand;
  const bezig = actiefLopend.get(cacheSleutel);
  if (bezig) return bezig;
  const belofte = api
    .post('/api/sitebouwer/host/actief', { service: 'hub', tabContext }, { achtergrond: true })
    .then((res) => {
      const d = (res.data || {}) as {
        actief?: unknown;
        magBewerken?: unknown;
        gepubliceerd?: HostSiteOntwerp | null;
      };
      const waarde: ActiefAntwoord = {
        actief: Boolean(d.actief),
        magBewerken: Boolean(d.magBewerken),
        heeftGepubliceerdeWijzigingen: Boolean(d.actief) && heeftGepubliceerdeHostWijzigingen(d.gepubliceerd),
        op: Date.now(),
      };
      actiefCache.set(cacheSleutel, waarde);
      return waarde;
    })
    .catch(() => null)
    .finally(() => {
      if (actiefLopend.get(cacheSleutel) === belofte) actiefLopend.delete(cacheSleutel);
    });
  actiefLopend.set(cacheSleutel, belofte);
  return belofte;
}

function leesUrlHostVlaggen(): { sbPag: boolean; sbEdit: boolean } {
  if (typeof window === 'undefined') return { sbPag: false, sbEdit: false };
  const qp = new URLSearchParams(window.location.search);
  return {
    sbPag: Boolean(qp.get('sb_pag')),
    sbEdit: qp.get('sb_edit') === '1',
  };
}

export default function HostBewerkerPoort(props: HostBewerkerPoortProps) {
  const { vlagAan, signedOut, tabContext, bewerkModus, onSetBewerkModus, onKanBewerkenChange, children } = props;
  const cacheSleutel = `${signedOut ? 'gast' : 'sessie'}:${signedOut ? 'pub' : tabContext || 'tab'}`;
  const [status, setStatus] = useState<ActiefAntwoord | null>(() => actiefCache.get(cacheSleutel) ?? null);
  const [ooitGeopend, setOoitGeopend] = useState(() => bewerkModus || leesUrlHostVlaggen().sbPag);

  useEffect(() => {
    if (bewerkModus) setOoitGeopend(true);
  }, [bewerkModus]);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const syncPop = () => {
      if (leesUrlHostVlaggen().sbPag) setOoitGeopend(true);
    };
    window.addEventListener('popstate', syncPop);
    return () => window.removeEventListener('popstate', syncPop);
  }, []);

  useEffect(() => {
    if (!vlagAan) return undefined;
    let actief = true;
    void leesHostActiefStatus(tabContext, cacheSleutel).then((uitkomst) => {
      if (!actief || !uitkomst) return;
      setStatus(uitkomst);
      onKanBewerkenChange?.(uitkomst.magBewerken);
      if (uitkomst.magBewerken && leesUrlHostVlaggen().sbEdit && !bewerkModus) {
        onSetBewerkModus(true);
      }
    });
    return () => {
      actief = false;
    };
  }, [vlagAan, tabContext, cacheSleutel, bewerkModus, onSetBewerkModus, onKanBewerkenChange]);

  const urlVlaggen = leesUrlHostVlaggen();
  const schilNodig =
    vlagAan &&
    (bewerkModus ||
      ooitGeopend ||
      urlVlaggen.sbPag ||
      (urlVlaggen.sbEdit && Boolean(status?.magBewerken)) ||
      Boolean(status?.actief && status.heeftGepubliceerdeWijzigingen));

  if (!schilNodig) return <>{children}</>;

  return (
    <Suspense fallback={children}>
      <HostBewerkerSchil {...props}>{children}</HostBewerkerSchil>
    </Suspense>
  );
}
