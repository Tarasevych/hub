/** Розмір спливного перегляду вкладення (блок 3, п. 6.2). S — як було до 26.10. */
export const BIJLAGE_MATEN = ['S', 'M', 'L', 'XL', 'scherm'] as const;
export type BijlageMaat = (typeof BIJLAGE_MATEN)[number];

const VAST: Record<Exclude<BijlageMaat, 'scherm'>, { w: number; h: number }> = {
  S: { w: 320, h: 224 },
  M: { w: 480, h: 336 },
  L: { w: 720, h: 504 },
  XL: { w: 960, h: 672 },
};

export const BIJLAGE_KAART_SCHAAL: Record<BijlageMaat, { breedte: number; hoogte: number }> = {
  S: { breedte: 136, hoogte: 90 },
  M: { breedte: 180, hoogte: 120 },
  L: { breedte: 240, hoogte: 160 },
  XL: { breedte: 318, hoogte: 212 },
  scherm: { breedte: 450, hoogte: 300 },
};

const STAP: Record<BijlageMaat, BijlageMaat> = { S: 'M', M: 'L', L: 'XL', XL: 'scherm', scherm: 'scherm' };

export function bijlageMaatVan(v: unknown): BijlageMaat {
  return BIJLAGE_MATEN.includes(v as BijlageMaat) ? (v as BijlageMaat) : 'S';
}

/** Колесо на S стрибає одразу на L — так було до вибору розміру. Далі крок на один. */
export function effectieveMaat(maat: BijlageMaat, groot = false): BijlageMaat {
  if (!groot) return maat;
  if (maat === 'S') return 'L';
  return STAP[maat];
}

/** Ширина картки в пікселях. `groot` (колесо) — крок угору. */
export function voorbeeldBreedte(maat: BijlageMaat, innerWidth: number, groot = false): number {
  const gekozen = effectieveMaat(maat, groot);
  const basis = gekozen === 'scherm' ? Math.min(Math.round(innerWidth * 0.9), 1440) : VAST[gekozen].w;
  return Math.min(basis, Math.max(220, innerWidth - 16));
}

export function voorbeeldHoogte(maat: BijlageMaat, innerHeight: number, groot = false): number {
  const gekozen = effectieveMaat(maat, groot);
  const basis = gekozen === 'scherm' ? Math.min(Math.round(innerHeight * 0.86), 960) : VAST[gekozen].h;
  return Math.min(basis, Math.max(120, innerHeight - 50));
}

const GROOTTE_EENHEDEN = { uk: ['Б', 'КБ', 'МБ', 'ГБ'], nl: ['B', 'KB', 'MB', 'GB'] } as const;

export function formatMailAttachmentSize(value: number, lang?: 'uk' | 'nl'): string {
  const taal: 'uk' | 'nl' =
    lang
    || (typeof document !== 'undefined' && document.documentElement?.lang?.startsWith('nl')
      ? 'nl'
      : 'uk');
  const eenheden = GROOTTE_EENHEDEN[taal];
  if (!Number.isFinite(value) || value <= 0) return `0\u00a0${eenheden[0]}`;
  const macht = Math.min(eenheden.length - 1, Math.floor(Math.log(value) / Math.log(1024)));
  const getal = (value / 1024 ** macht).toFixed(macht ? 1 : 0).replace('.', ',');
  return `${getal}\u00a0${eenheden[macht]}`;
}
