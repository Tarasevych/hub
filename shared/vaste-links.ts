// SLEUTELKAART-001 (05.12.2026) · Сталі посилання /go/<назва>.
// Vaste links /go/<naam>: een agent of instructie verwijst naar een vaste naam; de server stuurt door naar waar de pagina NU staat.
//
// Навіщо: інтерфейс змінюється, сторінки переїжджають, і посилання в інструкціях агентів ламаються. Стала назва лишається
// назавжди; змінюється лише `pad` тут. Стара назва після перейменування лишається в `vorigeNamen` назавжди.
// Переадресація 302 (не 301/308): браузер не запам'ятовує ціль, тож після переїзду сторінки посилання одразу веде на нове місце.
// Тест tests/eenheid/sleutelkaart-001-20261205.test.ts перевіряє, що кожна ціль — справжня сторінка (не 404) за canonical-service.js.
// Lege of onbekende naam → 404. Vlag vaste-links-v1 uit → het pad /go gedraagt zich zoals vroeger (404).

export const VLAG_VASTE_LINKS = 'vaste-links-v1';
export const VASTE_LINK_PREFIX = '/go';

export type VasteLinkDienst = 'hub' | 'identity' | 'ai' | 'api' | 'admin' | 'mcp';
export type VasteLink = {
  naam: string;
  dienst: VasteLinkDienst;
  /** Поточний шлях на хості служби, напр. «/contour». */
  pad: string;
  /** Необов'язковий якір або параметр вкладки, напр. «?weergave=sleutelkaart». */
  achter?: string;
  titel: readonly [string, string];
  /** Попередні назви цього ж посилання — працюють назавжди. */
  vorigeNamen?: readonly string[];
};

export const VASTE_LINK_NAAM_RE = /^[a-z0-9][a-z0-9-]{1,47}$/;

export const VASTE_LINKS: readonly VasteLink[] = Object.freeze([
  { naam: 'geheimen', dienst: 'admin', pad: '/contour', titel: ['Секрети й ключі', 'Geheimen en sleutels'] },
  { naam: 'sleutelkaart', dienst: 'admin', pad: '/contour', achter: '?weergave=sleutelkaart', titel: ['Карта ключів', 'Sleutelkaart'] },
  { naam: 'vaste-links', dienst: 'admin', pad: '/contour', achter: '?weergave=vaste-links', titel: ['Сталі посилання', 'Vaste links'] },
  { naam: 'updates', dienst: 'admin', pad: '/updates', titel: ['Оновлення сайту', 'Updates van de site'] },
  { naam: 'ai-toegang', dienst: 'admin', pad: '/ai', titel: ['Доступ ШІ', 'AI-toegang'] },
  { naam: 'logboek', dienst: 'admin', pad: '/audit', titel: ['Журнал дій', 'Logboek'] },
  { naam: 'diagnostiek', dienst: 'admin', pad: '/diagnostics', titel: ['Діагностика', 'Diagnostiek'] },
  { naam: 'beheer', dienst: 'admin', pad: '/', titel: ['Адміністрування: огляд', 'Beheer: overzicht'] },
  { naam: 'aanmeldmethoden', dienst: 'identity', pad: '/methods', titel: ['Способи входу й ключі доступу', 'Aanmeldmethoden en passkeys'] },
  { naam: 'machinesleutels', dienst: 'api', pad: '/', titel: ['Машинні ключі доступу', 'Machinesleutels'] },
  { naam: 'agenten', dienst: 'ai', pad: '/agents', titel: ['ШІ-агенти', 'AI-agenten'] },
  { naam: 'mcp', dienst: 'mcp', pad: '/', titel: ['Підключення MCP', 'MCP-koppelingen'] },
  { naam: 'start', dienst: 'hub', pad: '/', titel: ['Головна', 'Startpagina'] },
]);

const index = (): Map<string, VasteLink> => {
  const m = new Map<string, VasteLink>();
  for (const l of VASTE_LINKS) { m.set(l.naam, l); for (const v of l.vorigeNamen ?? []) m.set(v, l); }
  return m;
};
let idx: Map<string, VasteLink> | null = null;

export const vasteLinkVoorNaam = (naam: string): VasteLink | null => {
  const n = String(naam || '').trim().toLowerCase();
  if (!VASTE_LINK_NAAM_RE.test(n)) return null;
  return (idx ??= index()).get(n) ?? null;
};

export const vasteLinkUrl = (l: VasteLink, hosts: Readonly<Record<VasteLinkDienst, string>>): string =>
  `https://${hosts[l.dienst]}${l.pad}${l.achter ?? ''}`;

export type VasteLinkBesluit =
  | { soort: 'geen' }
  | { soort: 'lijst' }
  | { soort: 'door'; naar: string; naam: string }
  | { soort: 'onbekend'; naam: string };

/** Чисте рішення для шляху: не наш шлях → «geen»; «/go» → список; «/go/<назва>» → переадресація або 404. */
export function vasteLinkBesluit(pad: string, hosts: Readonly<Record<VasteLinkDienst, string>>): VasteLinkBesluit {
  const p = String(pad || '');
  if (p === VASTE_LINK_PREFIX || p === `${VASTE_LINK_PREFIX}/`) return { soort: 'lijst' };
  if (!p.startsWith(`${VASTE_LINK_PREFIX}/`)) return { soort: 'geen' };
  const rest = p.slice(VASTE_LINK_PREFIX.length + 1).replace(/\/+$/, '');
  let naam = rest;
  try { naam = decodeURIComponent(rest); } catch { return { soort: 'onbekend', naam: '' }; }
  const l = vasteLinkVoorNaam(naam);
  return l ? { soort: 'door', naar: vasteLinkUrl(l, hosts), naam: l.naam } : { soort: 'onbekend', naam: naam.slice(0, 48) };
}

/** Відкритий перелік (без секретів) для агентів: GET /go. */
export const vasteLinksLijst = (hosts: Readonly<Record<VasteLinkDienst, string>>) => ({
  schema: 1,
  uitleg: ['Сталі посилання: відкривайте /go/<назва>, і сервер переведе туди, де сторінка зараз.', 'Vaste links: open /go/<naam> en de server stuurt door naar waar de pagina nu staat.'],
  links: VASTE_LINKS.map((l) => ({ naam: l.naam, adres: `${VASTE_LINK_PREFIX}/${l.naam}`, naar: vasteLinkUrl(l, hosts), titel: { uk: l.titel[0], nl: l.titel[1] }, vorigeNamen: l.vorigeNamen ?? [] })),
});
