// Адаптивний завантажувач мережі та пристрою · Adaptieve netwerk- en toestellader
export type LaadProfielTier = 'laag' | 'normaal' | 'hoog';

export interface ToestelNetwerkSignalen {
  effectiveType?: string;
  saveData?: boolean;
  downlinkMbps?: number;
  deviceMemoryGb?: number;
  hardwareConcurrency?: number;
  isVerborgen?: boolean;
}

export interface AdaptiefLaadProfiel {
  tier: LaadProfielTier;
  logChunkSize: number;
  maxInitieelItems: number;
  pollIntervalIdleMs: number;
  pollIntervalActiveMs: number;
  prefetchToegestaan: boolean;
  gepauzeerd: boolean;
}

interface NetwerkInfoLike {
  effectiveType?: string;
  saveData?: boolean;
  downlink?: number;
}

type NavigatorMetSignalen = Navigator & {
  connection?: NetwerkInfoLike;
  mozConnection?: NetwerkInfoLike;
  webkitConnection?: NetwerkInfoLike;
  deviceMemory?: number;
};

const POLL_ACTIEF_MS = 4000;

export function leesToestelNetwerkSignalen(): ToestelNetwerkSignalen {
  if (typeof navigator === 'undefined') {
    return {
      isVerborgen: typeof document !== 'undefined' ? document.visibilityState === 'hidden' || Boolean(document.hidden) : false,
    };
  }

  const nav = navigator as NavigatorMetSignalen;
  const conn = nav.connection || nav.mozConnection || nav.webkitConnection;

  const effectiveType = typeof conn?.effectiveType === 'string' ? conn.effectiveType.trim().toLowerCase() : undefined;
  const saveData = typeof conn?.saveData === 'boolean' ? conn.saveData : undefined;
  const downlinkMbps = typeof conn?.downlink === 'number' && Number.isFinite(conn.downlink) ? conn.downlink : undefined;
  const deviceMemoryGb =
    typeof nav.deviceMemory === 'number' && Number.isFinite(nav.deviceMemory) && nav.deviceMemory > 0
      ? nav.deviceMemory
      : undefined;
  const hardwareConcurrency =
    typeof nav.hardwareConcurrency === 'number' && Number.isFinite(nav.hardwareConcurrency) && nav.hardwareConcurrency > 0
      ? nav.hardwareConcurrency
      : undefined;
  const isVerborgen =
    typeof document !== 'undefined' ? document.visibilityState === 'hidden' || Boolean(document.hidden) : false;

  return {
    effectiveType,
    saveData,
    downlinkMbps,
    deviceMemoryGb,
    hardwareConcurrency,
    isVerborgen,
  };
}

export function berekenAdaptiefProfiel(signalen?: ToestelNetwerkSignalen): AdaptiefLaadProfiel {
  const bron = signalen ?? leesToestelNetwerkSignalen();
  const effectiveType = typeof bron.effectiveType === 'string' ? bron.effectiveType.trim().toLowerCase() : undefined;
  const saveData = Boolean(bron.saveData);
  const downlinkMbps =
    typeof bron.downlinkMbps === 'number' && Number.isFinite(bron.downlinkMbps) ? bron.downlinkMbps : undefined;
  const deviceMemoryGb =
    typeof bron.deviceMemoryGb === 'number' && Number.isFinite(bron.deviceMemoryGb) && bron.deviceMemoryGb > 0
      ? bron.deviceMemoryGb
      : undefined;
  const hardwareConcurrency =
    typeof bron.hardwareConcurrency === 'number' &&
    Number.isFinite(bron.hardwareConcurrency) &&
    bron.hardwareConcurrency > 0
      ? bron.hardwareConcurrency
      : undefined;
  const gepauzeerd = Boolean(bron.isVerborgen);

  // Економний режим: Save-Data, повільна мережа (2g/slow-2g) або обмежена пам'ять · Laag profiel bij Save-Data, 2g of <= 2GB RAM
  const isLangzameVerbinding =
    effectiveType === 'slow-2g' ||
    effectiveType === '2g' ||
    (downlinkMbps !== undefined && downlinkMbps > 0 && downlinkMbps < 0.4);
  const isBeperktGeheugen = deviceMemoryGb !== undefined && deviceMemoryGb <= 2;

  if (saveData || isLangzameVerbinding || isBeperktGeheugen) {
    return {
      tier: 'laag',
      logChunkSize: 120,
      maxInitieelItems: 5,
      pollIntervalIdleMs: 60000,
      pollIntervalActiveMs: POLL_ACTIEF_MS,
      prefetchToegestaan: false,
      gepauzeerd,
    };
  }

  // Потужний профіль: 4g (або швидкий канал) + >= 8GB ОЗП або >= 6 ядер · Hoog profiel bij 4g + >= 8GB RAM of >= 6 cores
  const isSnelleVerbinding =
    effectiveType === '4g' || (!effectiveType && downlinkMbps !== undefined && downlinkMbps >= 10);
  const isKrachtigToestel =
    (deviceMemoryGb !== undefined && deviceMemoryGb >= 8) ||
    (hardwareConcurrency !== undefined && hardwareConcurrency >= 6);

  if (isSnelleVerbinding && isKrachtigToestel) {
    return {
      tier: 'hoog',
      logChunkSize: 600,
      maxInitieelItems: 15,
      pollIntervalIdleMs: 30000,
      pollIntervalActiveMs: POLL_ACTIEF_MS,
      prefetchToegestaan: !gepauzeerd,
      gepauzeerd,
    };
  }

  return {
    tier: 'normaal',
    logChunkSize: 300,
    maxInitieelItems: 10,
    pollIntervalIdleMs: 45000,
    pollIntervalActiveMs: POLL_ACTIEF_MS,
    prefetchToegestaan: !gepauzeerd,
    gepauzeerd,
  };
}
