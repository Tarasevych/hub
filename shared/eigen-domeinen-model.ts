// DOMEIN-001, Віха 2, частина 2.2 — чиста модель режимів маршрутизації А/Б/В для власних доменів.
// DOMEIN-001, mijlpaal 2, deel 2.2 — zuiver model van de routeringsmodi A/B/C voor eigen domeinen.
//
// Режими (у базі 'A', 'B', 'C'; українською А, Б, В) · Modi (in de database 'A', 'B', 'C'):
//   А / A — кожна служба на своєму піддомені: пошта.мійдомен.укр/вхідні; корінь домену → hub.
//           elke dienst op een eigen subdomein: post.mijndomein.nl/postvak-in; het hoofddomein → hub.
//   Б / B — один домен, служба в першому сегменті шляху: мійдомен.укр/пошта/вхідні; «/» → hub.
//           één domein, de dienst in het eerste padsegment: mijndomein.nl/post/postvak-in; «/» → hub.
//   В / C — домен або піддомен веде до однієї цілі: служби, спільної теки Хмари або вітрини.
//           een (sub)domein leidt naar één doel: een dienst, een gedeelde Wolk-map of een etalage.
//
// Внутрішні ідентифікатори служб і вкладок (mail, inbox…) не змінюються; нідерландські сегменти TAB_SLUG
// з public/canonical-service.js завжди лишаються дійсними синонімами.
// Interne dienst- en tabblad-id's blijven gelijk; de Nederlandse TAB_SLUG-segmenten blijven altijd geldige synoniemen.
//
// Без node:* — карту читають і сервер (/__domein-kaart.js, onbekend-pad.ts), і оглядач (canonical-service.js).
// Zonder node:* — server en browser lezen dezelfde kaart.
import { canoniekDomein, canoniekSubdomein } from './domein-idna';

export type RouteringModus = 'A' | 'B' | 'C';
export type TaalBundel = 'uk' | 'nl' | 'eigen';
/** Ті самі значення, що в CHECK doel_dienst міграції 0344. · Zelfde waarden als de CHECK doel_dienst in 0344. */
export const DOEL_DIENSTEN = ['hub', 'identity', 'ai', 'mail', 'cloud', 'github', 'crm', 'huis', 'connect', 'api', 'admin', 'mcp', 'gedeeld_map', 'vitrine'] as const;
export type DoelDienst = typeof DOEL_DIENSTEN[number];

/** Зарезервовані системні префікси шляху: їх обробляє сервер, а не карта. · Gereserveerde systeempaden: de server, niet de kaart. */
export const GERESERVEERDE_PADEN = /^\/(?:(?:api|assets|downloads|\.well-known)(?:\/|$)|__)/i;

// ------------------------------------------------------------------------------------------------ готові мовні набори
// Пропозиція набору; власник може змінити слова, внутрішні id лишаються. · Voorstel; de eigenaar kan woorden wijzigen.
export type MovnyiNabir = { diensten: Partial<Record<DoelDienst, string>>; tabs: Record<string, string> };

export const TAAL_BUNDELS: Readonly<Record<'uk' | 'nl', MovnyiNabir>> = Object.freeze({
  uk: {
    diensten: { mail: 'пошта', cloud: 'хмара', ai: 'ші', identity: 'налаштування', crm: 'клієнти', huis: 'дім', connect: 'звязок', github: 'розробка' },
    tabs: {
      overview: 'огляд', inbox: 'вхідні', sent: 'надіслані', drafts: 'чернетки', archive: 'архів', trash: 'кошик', starred: 'з-зіркою',
      spam: 'спам', settings: 'налаштування', contacts: 'контакти', files: 'файли', shared: 'спільні', photos: 'фото',
      calendar: 'календар', notes: 'нотатки', tasks: 'завдання', search: 'пошук', domeinen: 'домени', security: 'безпека',
      sessions: 'сеанси', themes: 'теми', languages: 'мови', workspace: 'робоча-область', agents: 'агенти', telegram: 'телеграм',
      devices: 'пристрої', family: 'родина', quota: 'квота', node: 'вузол', history: 'історія',
    },
  },
  nl: {
    diensten: { mail: 'post', cloud: 'wolk', ai: 'ai', identity: 'instellingen', crm: 'klanten', huis: 'huis', connect: 'verbinden', github: 'ontwikkeling' },
    tabs: {
      overview: 'overzicht', inbox: 'postvak-in', sent: 'verzonden', drafts: 'concepten', archive: 'archief', trash: 'prullenbak',
      starred: 'met-ster', settings: 'instellingen', contacts: 'contacten', files: 'bestanden', shared: 'gedeeld', photos: 'fotos',
      calendar: 'agenda', notes: 'notities', tasks: 'taken', search: 'zoeken', domeinen: 'domeinen', security: 'beveiliging',
      sessions: 'sessies', themes: 'themas', languages: 'talen', workspace: 'werkgebied', agents: 'agenten', telegram: 'telegram',
      devices: 'apparaten', family: 'familie', quota: 'quotum', node: 'knooppunt', history: 'geschiedenis',
    },
  },
});

// ------------------------------------------------------------------------------------------------ рядки бази · databaserijen
/** Рядок app.eigen_domeinen (лише потрібні поля). · Rij uit app.eigen_domeinen (alleen nodige velden). */
export type EigenDomeinRij = {
  domein_ascii: string; domein_unicode: string; routering_modus: RouteringModus; taal_bundel: TaalBundel;
  status: string; txt_bevestigd_op: string | Date | null;
};
/**
 * Рядок app.eigen_domein_routes. tab_aliassen = { внутрішній id вкладки: власне слово } (наприклад { "inbox": "головні" }).
 * Rij uit app.eigen_domein_routes. tab_aliassen = { intern tabblad-id: eigen woord }.
 */
export type EigenDomeinRouteRij = {
  subdomein_ascii: string; pad_voorvoegsel: string; doel_dienst: DoelDienst; vaste_tab: string; doel_pad_code: string;
  tab_aliassen: Record<string, string> | null; actief: boolean;
};

// ------------------------------------------------------------------------------------------------ карта · kaart
export type HostDoel = { dienst: DoelDienst; vasteTab: string; doelPadCode: string };

/** Компактна карта для /__domein-kaart.js (JSON, без функцій). · Compacte kaart voor /__domein-kaart.js. */
export type DomeinKaart = {
  versie: 1;
  modus: RouteringModus;
  basisAscii: string;
  basisUnicode: string;
  /** повний ascii-хост → ціль (режими А і В). · volledige ascii-host → doel (modi A en C). */
  hosts: Record<string, HostDoel>;
  /** сегмент шляху (NFC, малі літери) → служба (режим Б). · padsegment → dienst (modus B). */
  padNaarDienst: Record<string, DoelDienst>;
  /** служба → піддомен (А) або сегмент (Б), у Unicode. · dienst → subdomein (A) of segment (B), in Unicode. */
  dienstNaarPad: Record<string, string>;
  /** служба → { слово → id вкладки }. · dienst → { woord → tabblad-id }. */
  padNaarTab: Record<string, Record<string, string>>;
  /** служба → { id вкладки → слово }. · dienst → { tabblad-id → woord }. */
  tabNaarPad: Record<string, Record<string, string>>;
};

export type KaartFout = { code: 'KAART_DOMEIN_NIET_ACTIEF' | 'KAART_DOMEIN_ONGELDIG' | 'KAART_ROUTE_ONGELDIG'; route?: number };

/** Сегмент шляху до порівняльного вигляду: декодування, NFC, малі літери. · Padsegment naar vergelijkbare vorm. */
export function normaliseerSegment(segment: string): string {
  let s = segment;
  try { s = decodeURIComponent(segment); } catch { /* лишаємо як є · ongewijzigd laten */ }
  return s.normalize('NFC').trim().toLowerCase();
}

/** Чи активний домен для карти: лише status = 'actief' і підтверджений TXT. · Alleen actief en met bevestigde TXT. */
export const domeinIsActief = (rij: Pick<EigenDomeinRij, 'status' | 'txt_bevestigd_op'>): boolean => rij.status === 'actief' && rij.txt_bevestigd_op != null;

/**
 * Складає карту з рядків бази. Порожні маршрути означають готовий мовний набір (uk або nl).
 * Bouwt de kaart uit databaserijen. Zonder routes geldt de kant-en-klare taalset (uk of nl).
 */
export function bouwDomeinKaart(domein: EigenDomeinRij, routes: readonly EigenDomeinRouteRij[]): { ok: true; kaart: DomeinKaart } | { ok: false; fout: KaartFout } {
  if (!domeinIsActief(domein)) return { ok: false, fout: { code: 'KAART_DOMEIN_NIET_ACTIEF' } };
  const basis = canoniekDomein(domein.domein_ascii);
  if (!basis.ok || basis.ascii !== domein.domein_ascii) return { ok: false, fout: { code: 'KAART_DOMEIN_ONGELDIG' } };
  const modus = domein.routering_modus;
  const nabir = TAAL_BUNDELS[domein.taal_bundel === 'nl' ? 'nl' : 'uk'];
  const kaart: DomeinKaart = { versie: 1, modus, basisAscii: basis.ascii, basisUnicode: basis.unicode, hosts: {}, padNaarDienst: {}, dienstNaarPad: {}, padNaarTab: {}, tabNaarPad: {} };

  // Вкладки: спершу готовий набір, потім власні псевдоніми маршрутів. · Tabbladen: eerst de taalset, daarna eigen aliassen.
  const zetTab = (dienst: string, id: string, woord: string) => {
    const w = normaliseerSegment(woord);
    if (!w || w.includes('/')) return;
    (kaart.padNaarTab[dienst] ??= {})[w] = id;
    (kaart.tabNaarPad[dienst] ??= {})[id] = w;
  };
  const dienstenMetTabs: DoelDienst[] = ['hub', 'identity', 'ai', 'mail', 'cloud', 'github', 'crm', 'huis', 'connect', 'api', 'admin', 'mcp'];
  if (domein.taal_bundel !== 'eigen') for (const d of dienstenMetTabs) for (const [id, woord] of Object.entries(nabir.tabs)) zetTab(d, id, woord);

  const actieve = routes.filter((r) => r.actief);
  if (actieve.length === 0 && modus !== 'C') {
    // Готовий набір: hub на корені, решта служб на піддоменах (А) або сегментах (Б). · Standaardset.
    kaart.hosts[basis.ascii] = { dienst: 'hub', vasteTab: '', doelPadCode: '' };
    for (const [dienst, woord] of Object.entries(nabir.diensten) as Array<[DoelDienst, string]>) {
      if (modus === 'A') {
        const sub = canoniekSubdomein(woord);
        if (!sub.ok) continue;
        kaart.hosts[`${sub.ascii}.${basis.ascii}`] = { dienst, vasteTab: '', doelPadCode: '' };
        kaart.dienstNaarPad[dienst] = sub.unicode;
      } else {
        kaart.padNaarDienst[normaliseerSegment(woord)] = dienst;
        kaart.dienstNaarPad[dienst] = normaliseerSegment(woord);
      }
    }
    return { ok: true, kaart };
  }

  for (const [i, r] of actieve.entries()) {
    if (!DOEL_DIENSTEN.includes(r.doel_dienst)) return { ok: false, fout: { code: 'KAART_ROUTE_ONGELDIG', route: i } };
    const sub = canoniekSubdomein(r.subdomein_ascii);
    if (!sub.ok || sub.ascii !== r.subdomein_ascii) return { ok: false, fout: { code: 'KAART_ROUTE_ONGELDIG', route: i } };
    if (r.pad_voorvoegsel && GERESERVEERDE_PADEN.test(r.pad_voorvoegsel)) return { ok: false, fout: { code: 'KAART_ROUTE_ONGELDIG', route: i } };
    const host = sub.ascii ? `${sub.ascii}.${basis.ascii}` : basis.ascii;
    const doel: HostDoel = { dienst: r.doel_dienst, vasteTab: r.vaste_tab || '', doelPadCode: r.doel_pad_code || '' };
    if (modus === 'B' && r.pad_voorvoegsel) {
      const seg = normaliseerSegment(r.pad_voorvoegsel.slice(1).split('/')[0]);
      if (!seg) return { ok: false, fout: { code: 'KAART_ROUTE_ONGELDIG', route: i } };
      kaart.padNaarDienst[seg] = r.doel_dienst;
      kaart.dienstNaarPad[r.doel_dienst] ??= seg;
      kaart.hosts[host] ??= { dienst: 'hub', vasteTab: '', doelPadCode: '' };
    } else {
      kaart.hosts[host] = doel;
      if (modus === 'A') kaart.dienstNaarPad[r.doel_dienst] ??= sub.unicode;
    }
    for (const [id, woord] of Object.entries(r.tab_aliassen ?? {})) if (typeof woord === 'string') zetTab(r.doel_dienst, id, woord);
  }
  return { ok: true, kaart };
}

// ------------------------------------------------------------------------------------------------ розпізнавання · herkenning
export type Herkenning =
  | { soort: 'systeem' }
  | { soort: 'onbekend-host' }
  | { soort: 'dienst'; dienst: DoelDienst; tab: string; tabWoord: string; rest: string[]; onbekend: boolean };

/**
 * Хост і шлях на власному домені → служба та вкладка. `nlSynoniemen` — TAB_SLUG з canonical-service.js (slug → id), щоб старі
 * нідерландські посилання не ламалися. `bekendeTabs` (необов'язково) — перелік id вкладок на службу для висновку «onbekend».
 * Host en pad op een eigen domein → dienst en tabblad. `nlSynoniemen` = TAB_SLUG (slug → id) voor oude Nederlandse links.
 */
export function herkenAdres(
  kaart: DomeinKaart, host: string, pad: string,
  nlSynoniemen: Readonly<Record<string, string>> = {}, bekendeTabs?: Readonly<Record<string, readonly string[]>>,
): Herkenning {
  if (GERESERVEERDE_PADEN.test(pad || '/')) return { soort: 'systeem' };
  const h = canoniekDomein(String(host || '').split(':')[0], { minLabels: 2 });
  if (!h.ok) return { soort: 'onbekend-host' };
  const delen = String(pad || '/').split('/').filter(Boolean);
  let doel = kaart.hosts[h.ascii];
  if (!doel) return { soort: 'onbekend-host' };
  if (kaart.modus === 'B' && h.ascii === kaart.basisAscii && doel.dienst === 'hub' && delen.length) {
    const dienst = kaart.padNaarDienst[normaliseerSegment(delen[0])];
    if (dienst) { doel = { dienst, vasteTab: '', doelPadCode: '' }; delen.shift(); }
  }
  const dienst = doel.dienst;
  if (dienst === 'gedeeld_map' || dienst === 'vitrine') {
    // Спільна тека або вітрина: увесь шлях належить цілі. · Gedeelde map of etalage: het hele pad hoort bij het doel.
    return { soort: 'dienst', dienst, tab: dienst === 'gedeeld_map' ? 'shared' : '', tabWoord: '', rest: delen, onbekend: false };
  }
  if (doel.vasteTab) return { soort: 'dienst', dienst, tab: doel.vasteTab, tabWoord: '', rest: delen, onbekend: false };
  const woord = delen.length ? normaliseerSegment(delen[0]) : '';
  const tab = woord ? (kaart.padNaarTab[dienst]?.[woord] ?? nlSynoniemen[woord] ?? woord) : '';
  const lijst = bekendeTabs?.[dienst];
  const onbekend = Boolean(woord && lijst && !lijst.includes(tab));
  return { soort: 'dienst', dienst, tab, tabWoord: woord, rest: delen.slice(1), onbekend };
}

/**
 * Зворотний шлях: служба й вкладка → адреса на власному домені (ascii-хост, шлях у відсотковому кодуванні).
 * Terugweg: dienst en tabblad → adres op het eigen domein. null, als службу на цьому домені не налаштовано.
 */
export function adresVoor(kaart: DomeinKaart, dienst: DoelDienst, tab = ''): string | null {
  const woordTab = tab ? (kaart.tabNaarPad[dienst]?.[tab] ?? tab) : '';
  const seg = (s: string) => `/${encodeURIComponent(s)}`;
  if (kaart.modus === 'B') {
    if (dienst === 'hub') return `https://${kaart.basisAscii}${woordTab ? seg(woordTab) : '/'}`;
    const p = kaart.dienstNaarPad[dienst];
    if (!p) return null;
    return `https://${kaart.basisAscii}${seg(p)}${woordTab ? seg(woordTab) : ''}`;
  }
  const host = Object.entries(kaart.hosts).find(([, d]) => d.dienst === dienst && (!d.vasteTab || d.vasteTab === tab))?.[0];
  if (!host) return null;
  const vast = kaart.hosts[host].vasteTab;
  return `https://${host}${woordTab && !vast ? seg(woordTab) : '/'}`;
}

// ------------------------------------------------------------------------------------------------ /__domein-kaart.js
/**
 * Тіло відповіді /__domein-kaart.js. Без карти — порожній коментар (системний домен, поведінка без змін).
 * JSON екранується так, щоб жоден рядок не міг закрити тег або зламати сценарій (<, >, &, U+2028, U+2029).
 * Body van /__domein-kaart.js. Zonder kaart een leeg commentaar. JSON wordt veilig ge-escaped.
 */
export function domeinKaartScript(kaart: DomeinKaart | null): string {
  if (!kaart) return '/* standaard */\n';
  const json = JSON.stringify(kaart)
    .replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  return `window.__TSV_DOMEIN_KAART__=Object.freeze(${json});\n`;
}
