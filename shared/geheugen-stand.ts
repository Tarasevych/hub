// GEHEUGEN-001 (03.12.2026): zuivere lezing van /proc/meminfo voor de kaart «Сервер».
// Echte bezetting = MemTotal − MemAvailable (cache telt niet als bezet). Cache = Buffers + Cached + SReclaimable
// (zelfde som als `free`). Wisselgeheugen = SwapTotal − SwapFree. Zonder meminfo: terugval op os.totalmem/os.freemem.
// NL: zuivere rekenkern, zonder bestands- of OS-aanroepen — die blijven in backend/werkblad.ts.

/** Sleutel van de typisch uitgeschakelde functievlag (migratie 0356, VLAG-001). */
export const TECH_SERVER_GEHEUGEN_VLAG = 'tech-server-geheugen-v1';

/** Waarde uit /proc/meminfo-tekst in kB. Ontbrekende of ongeldige regel → NaN. */
export function meminfoKb(tekst: string, sleutel: string): number {
  const m = new RegExp(`^${sleutel}:\\s+(\\d+)\\s*kB`, 'm').exec(tekst);
  return m ? Number(m[1]) : NaN;
}

const kbNaarMb = (kb: number): number => Math.round(kb / 1024);

export type GeheugenBron = 'meminfo' | 'os';

export type GeheugenStand = {
  totaalMb: number;
  /** (totaal − beschikbaar) / totaal, 0–100. */
  echtPct: number;
  /** (totaal − vrij volgens os.freemem) / totaal — oude weergave, cache telt als bezet. */
  oudPct: number;
  cacheMb: number | null;
  beschikbaarMb: number | null;
  vrijMb: number | null;
  swapTotaalMb: number | null;
  swapGebruiktMb: number | null;
  bron: GeheugenBron;
};

/** Oude formule van de kaart «Сервер»: os.totalmem − os.freemem. */
export function oudGeheugenPct(totaalBytes: number, vrijBytes: number): number {
  if (!totaalBytes || totaalBytes <= 0) return 0;
  const vrij = Math.max(0, vrijBytes);
  return Math.round(((totaalBytes - vrij) / totaalBytes) * 100);
}

export function geheugenStandVanOs(totaalBytes: number, vrijBytes: number): GeheugenStand {
  const pct = oudGeheugenPct(totaalBytes, vrijBytes);
  return {
    totaalMb: Math.round(Math.max(0, totaalBytes) / 1048576),
    echtPct: pct,
    oudPct: pct,
    cacheMb: null,
    beschikbaarMb: null,
    vrijMb: Math.round(Math.max(0, vrijBytes) / 1048576),
    swapTotaalMb: null,
    swapGebruiktMb: null,
    bron: 'os',
  };
}

export function geheugenStandVanMeminfo(tekst: string): GeheugenStand | null {
  const totaal = meminfoKb(tekst, 'MemTotal');
  const beschikbaar = meminfoKb(tekst, 'MemAvailable');
  if (!Number.isFinite(totaal) || totaal <= 0 || !Number.isFinite(beschikbaar) || beschikbaar < 0) return null;
  const vrij = meminfoKb(tekst, 'MemFree');
  const buffers = meminfoKb(tekst, 'Buffers');
  const cached = meminfoKb(tekst, 'Cached');
  const sreclaim = meminfoKb(tekst, 'SReclaimable');
  const heeftCache = Number.isFinite(buffers) || Number.isFinite(cached) || Number.isFinite(sreclaim);
  const cacheKb = (Number.isFinite(buffers) ? buffers : 0) + (Number.isFinite(cached) ? cached : 0) + (Number.isFinite(sreclaim) ? sreclaim : 0);
  const swapTotaal = meminfoKb(tekst, 'SwapTotal');
  const swapVrij = meminfoKb(tekst, 'SwapFree');
  const heeftSwap = Number.isFinite(swapTotaal) && swapTotaal >= 0;
  const gebruikt = Math.max(0, totaal - Math.min(beschikbaar, totaal));
  const echtPct = Math.round((gebruikt / totaal) * 100);
  const oudPct = Number.isFinite(vrij) ? Math.round(((totaal - Math.max(0, vrij)) / totaal) * 100) : echtPct;
  return {
    totaalMb: kbNaarMb(totaal),
    echtPct,
    oudPct,
    cacheMb: heeftCache ? kbNaarMb(cacheKb) : null,
    beschikbaarMb: kbNaarMb(beschikbaar),
    vrijMb: Number.isFinite(vrij) ? kbNaarMb(vrij) : null,
    swapTotaalMb: heeftSwap ? kbNaarMb(swapTotaal) : null,
    swapGebruiktMb: heeftSwap && Number.isFinite(swapVrij) ? kbNaarMb(Math.max(0, swapTotaal - swapVrij)) : null,
    bron: 'meminfo',
  };
}

/**
 * Verkiest /proc/meminfo als die leesbaar is. `oudPct` komt altijd uit os.totalmem/os.freemem,
 * zodat de oude weergave (vlag uit) bit-voor-bit gelijk blijft.
 */
export function kiesGeheugenStand(meminfo: string | null | undefined, totaalBytes: number, vrijBytes: number): GeheugenStand {
  const osStand = geheugenStandVanOs(totaalBytes, vrijBytes);
  if (meminfo) {
    const s = geheugenStandVanMeminfo(meminfo);
    if (s) return { ...s, oudPct: osStand.oudPct };
  }
  return osStand;
}

/** Leesbare omvang: MB onder 1024, anders GB met één cijfer achter de punt (zoals de huidige kaart). */
export function omvangMb(mb: number): string {
  if (!Number.isFinite(mb) || mb < 0) return '—';
  if (mb < 1024) return `${Math.round(mb)} MB`;
  return `${Math.round((mb / 1024) * 10) / 10} GB`;
}
