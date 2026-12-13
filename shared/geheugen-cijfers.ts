// GEHSTAND-001 (03.12.2026) — cijfers van het werkbladwidget «Сервер».
// De oude regel (os.totalmem − os.freemem) telt de Linux-cache als bezet, waardoor de tegel ±91 % toonde
// terwijl programma's maar ±20 % innamen. De echte bezetting is (MemTotal − MemAvailable) / MemTotal.
// Cache = Buffers + Cached + SReclaimable (zelfde som als «buff/cache» in `free`). Swap = SwapTotal − SwapFree.
// Zuivere functies: unit-tests voeren een voorbeeld van /proc/meminfo in, zonder het bestand te lezen.

export const VLAG_GEHEUGENSTAND = 'geheugenstand-v1';

export type GeheugenBron = 'meminfo' | 'os' | 'onbekend';

export type GeheugenCijfers = {
  totaalKb: number;
  beschikbaarKb: number;
  vrijKb: number;
  cacheKb: number;
  swapTotaalKb: number;
  swapGebruiktKb: number;
  /** (totaal − beschikbaar) / totaal, afgerond. Voor bron «os» is beschikbaar = os.freemem. */
  bezetPct: number;
  bron: GeheugenBron;
};

/** Waarde uit /proc/meminfo-tekst in kB. Zelfde vorm als backend/beheer-diagnostiek.ts (niet verwijderd). */
export const meminfoSleutel = (tekst: string, sleutel: string): number => {
  const m = new RegExp(`^${sleutel}:\\s+(\\d+)\\s*kB`, 'm').exec(tekst);
  return m ? Number(m[1]) : NaN;
};

const ofNul = (n: number): number => (Number.isFinite(n) ? n : 0);
const pct = (deel: number, geheel: number): number => (geheel > 0 ? Math.round((deel / geheel) * 100) : 0);

export function cijfersUitOs(totaalBytes: number, vrijBytes: number): GeheugenCijfers {
  const totaalKb = Math.max(0, totaalBytes / 1024);
  const vrijKb = Math.max(0, vrijBytes / 1024);
  return {
    totaalKb, beschikbaarKb: vrijKb, vrijKb, cacheKb: 0, swapTotaalKb: 0, swapGebruiktKb: 0,
    bezetPct: pct(totaalKb - vrijKb, totaalKb), bron: 'os',
  };
}

/** Ontleedt /proc/meminfo. Zonder MemTotal of MemAvailable → null. */
export function cijfersUitMeminfo(tekst: string): GeheugenCijfers | null {
  const totaalKb = meminfoSleutel(tekst, 'MemTotal');
  const beschikbaarKb = meminfoSleutel(tekst, 'MemAvailable');
  if (!Number.isFinite(totaalKb) || totaalKb <= 0 || !Number.isFinite(beschikbaarKb) || beschikbaarKb < 0) return null;
  const vrijKb = ofNul(meminfoSleutel(tekst, 'MemFree'));
  const cacheKb = ofNul(meminfoSleutel(tekst, 'Buffers')) + ofNul(meminfoSleutel(tekst, 'Cached')) + ofNul(meminfoSleutel(tekst, 'SReclaimable'));
  const swapTotaalKb = ofNul(meminfoSleutel(tekst, 'SwapTotal'));
  const swapVrijKb = ofNul(meminfoSleutel(tekst, 'SwapFree'));
  const swapGebruiktKb = Math.max(0, swapTotaalKb - swapVrijKb);
  const beschikbaar = Math.min(beschikbaarKb, totaalKb);
  return {
    totaalKb, beschikbaarKb: beschikbaar, vrijKb, cacheKb, swapTotaalKb, swapGebruiktKb,
    bezetPct: pct(totaalKb - beschikbaar, totaalKb), bron: 'meminfo',
  };
}

export const kbNaarMb = (kb: number): number => Math.round(kb / 1024);

/** Weergave: vanaf 1024 MB in GB met één decimaal, anders gehele MB (zelfde afronding als de oude tegel). */
export function formaatOmvangMb(mb: number): string {
  if (!Number.isFinite(mb) || mb < 0) return '—';
  if (mb >= 1024) return `${Math.round(mb / 1024 * 10) / 10} GB`;
  return `${Math.round(mb)} MB`;
}

export type GeheugenPil = 'ok' | 'warn' | 'fout';
export const geheugenPil = (bezetPct: number): GeheugenPil => (bezetPct > 96 ? 'fout' : bezetPct > 90 ? 'warn' : 'ok');
export const swapPil = (gebruiktMb: number, totaalMb: number): GeheugenPil => geheugenPil(pct(gebruiktMb, totaalMb));

export type TechGeheugenVelden = {
  geheugenPct: number;
  geheugenTotaalMb: number;
  geheugenBezetPct?: number;
  geheugenBeschikbaarMb?: number;
  geheugenCacheMb?: number;
  geheugenSwapTotaalMb?: number;
  geheugenSwapGebruiktMb?: number;
  geheugenBron: GeheugenBron;
};

/**
 * `geheugenPct` blijft ALTIJD de oude formule (os.totalmem − os.freemem), zodat een uitgeschakelde vlag
 * en een oudere client het vorige cijfer blijven zien. Nieuwe velden komen uit meminfo als die er is.
 */
export function veldenVoorTech(meminfo: GeheugenCijfers | null, osTotaalBytes: number, osVrijBytes: number, meminfoVerwacht = false): TechGeheugenVelden {
  const oud = cijfersUitOs(osTotaalBytes, osVrijBytes);
  if (!meminfo) {
    if (meminfoVerwacht) {
      return { geheugenPct: oud.bezetPct, geheugenTotaalMb: kbNaarMb(oud.totaalKb), geheugenBron: 'onbekend' };
    }
    return { geheugenPct: oud.bezetPct, geheugenTotaalMb: kbNaarMb(oud.totaalKb), geheugenBezetPct: oud.bezetPct, geheugenBron: 'os' };
  }
  return {
    geheugenPct: oud.bezetPct,
    geheugenTotaalMb: kbNaarMb(meminfo.totaalKb),
    geheugenBezetPct: meminfo.bezetPct,
    geheugenBeschikbaarMb: kbNaarMb(meminfo.beschikbaarKb),
    geheugenCacheMb: kbNaarMb(meminfo.cacheKb),
    geheugenSwapTotaalMb: kbNaarMb(meminfo.swapTotaalKb),
    geheugenSwapGebruiktMb: kbNaarMb(meminfo.swapGebruiktKb),
    geheugenBron: 'meminfo',
  };
}

export type GeheugenWeergave = {
  nieuw: boolean;
  pct: number;
  totaal: string;
  pil: GeheugenPil;
  cache: string | null;
  swap: { gebruikt: string; totaal: string; pil: GeheugenPil } | null;
};

export function geheugenWeergave(s: Pick<TechGeheugenVelden, 'geheugenPct' | 'geheugenTotaalMb'> & Partial<TechGeheugenVelden>, vlagAan: boolean): GeheugenWeergave {
  const nieuw = vlagAan === true;
  const pctNu = nieuw && typeof s.geheugenBezetPct === 'number' ? s.geheugenBezetPct : s.geheugenPct;
  const cache = nieuw && typeof s.geheugenCacheMb === 'number' ? formaatOmvangMb(s.geheugenCacheMb) : null;
  const swapTotaal = s.geheugenSwapTotaalMb ?? 0;
  const swap = nieuw && swapTotaal > 0
    ? { gebruikt: formaatOmvangMb(s.geheugenSwapGebruiktMb ?? 0), totaal: formaatOmvangMb(swapTotaal), pil: swapPil(s.geheugenSwapGebruiktMb ?? 0, swapTotaal) }
    : null;
  return { nieuw, pct: pctNu, totaal: formaatOmvangMb(s.geheugenTotaalMb), pil: geheugenPil(pctNu), cache, swap };
}

export const GEHEUGEN_TIP: readonly [string, string] = [
  'Цифра показує, скільки пам’яті займають програми. Окремо видно кеш: це копії недавно прочитаних файлів, щоб сайт працював швидше. Кеш звільняється сам, щойно пам’ять знадобиться програмам. «Запас на диску» — додаткова пам’ять на диску; вона повільніша.',
  'Het cijfer toont hoeveel geheugen de programma’s innemen. Apart ziet u de cache: kopieën van onlangs gelezen bestanden, zodat de site sneller werkt. De cache wordt vanzelf vrijgegeven zodra programma’s het geheugen nodig hebben. «Reserve op schijf» is extra geheugen op de schijf; dat is trager.',
];

export const GEHEUGEN_TIP_LABEL: readonly [string, string] = [
  'Що означають ці цифри пам’яті',
  'Wat betekenen deze geheugencijfers',
];
