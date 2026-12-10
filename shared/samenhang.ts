// Samenhang van instellingen (10.12.2026, besluit van de eigenaar t527u/t529u): de SERVER zegt per instelling wat ze vereist, wat
// haar beperkt, waarom, waar dat geregeld wordt en wat een wijziging aan- of uitzet. De interface verzint niets: zonder antwoord van
// de server toont ze geen oplossing. Vorm afgesproken in docs/proactieve-assistent/СУМІСНІСТЬ.uk.md; route
// GET /api/owner/proactief/samenhang?plek=<plek> (achterkant, in aanbouw). Tot die er is, bootst de macket precies deze vorm na.
// Puur (geen DOM/Node), getest in tests/eenheid/samenhang-20261210.test.ts.

export type Taal = 'uk' | 'nl';
export type Tweetalig = readonly [string, string];

/** Pagina's waar samenhangmeldingen verschijnen. */
export const SAMENHANG_PLEKKEN = ['proactief', 'toegang', 'sleutels', 'mcp', 'meldingen'] as const;
export type SamenhangPlek = (typeof SAMENHANG_PLEKKEN)[number];
export const isSamenhangPlek = (v: unknown): v is SamenhangPlek => typeof v === 'string' && (SAMENHANG_PLEKKEN as readonly string[]).includes(v);

export type SamenhangStaat = 'aan' | 'uit' | 'onbeschikbaar' | 'deels';
export type Gevolgen = { aan: Tweetalig[]; uit: Tweetalig[] };

/** «Змінити тут»: de server geeft de BESTAANDE route van de eigen pagina mee (bv. de sleutel opnieuw uitgeven voor de gekozen
 *  termijn) — nooit een nieuwe, dubbele route. stapOp = de server zal om een verse bevestiging van de aanmelding vragen. */
export type SamenhangActie = { tekst: Tweetalig; route: string; lichaam: Record<string, unknown>; stapOp: boolean; gevolgen: Gevolgen };

export type SamenhangConflict = {
  /** id van de instelling die beperkt (bv. 'sleutel:<id>'). */
  met: string;
  /** Wat beperkt, in gewone woorden («Ключ «Claude» діє до 09.01.2027»). */
  beperkend: Tweetalig;
  reden: Tweetalig;
  /** Exacte plek van die instelling (volledig adres of pad met #anker); null = niets te openen. */
  deepLink: string | null;
  /** Waarheen «Повернутися» op de doelpagina leidt; null/weg = de huidige pagina. */
  terugPad?: string | null;
  oplossingActie?: SamenhangActie | null;
};

export type SamenhangItem = {
  id: string;
  naam: Tweetalig;
  plekken: SamenhangPlek[];
  staat: SamenhangStaat;
  vereist: string[];
  conflicten: SamenhangConflict[];
  /** Waarom onbeschikbaar of deels; null bij 'aan'/'uit' zonder beperking. */
  reden: Tweetalig | null;
  instellenPad: string | null;
  voordelen: Tweetalig[];
  nadelen: Tweetalig[];
  /** Wie dit kan veranderen: de mens zelf of alleen de eigenaar van de site (dan geen dode knop, maar uitleg). */
  wieKan: 'gebruiker' | 'eigenaar';
};

export type SamenhangUit = { items: SamenhangItem[]; gemetenOp: number };

const ROUTE_RE = /^\/api\/(owner|mcp)\/[a-z0-9][a-z0-9/_-]{0,120}$/;
/** Alleen bestaande eigen API-routes onder /api/owner/ of /api/mcp/ (geen ander domein, geen query). */
export const veiligeRoute = (r: unknown): r is string => typeof r === 'string' && ROUTE_RE.test(r) && !r.includes('..');

/** Alleen eigen adressen: een pad op deze site of https op tarasevych.com (of een subdomein). */
export function veiligAdres(a: unknown): string | null {
  if (typeof a !== 'string' || !a) return null;
  if (a.startsWith('/') && !a.startsWith('//')) return a;
  try {
    const u = new URL(a);
    return u.protocol === 'https:' && (u.hostname === 'tarasevych.com' || u.hostname.endsWith('.tarasevych.com')) ? u.toString() : null;
  } catch { return null; }
}

/** Voegt ?terug=<adres> toe vóór het #anker, zodat de doelpagina «Повернутися» kan tonen. */
export function metTerug(doel: string, terug: string): string {
  const veilig = veiligAdres(doel);
  if (!veilig) return '';
  const t = veiligAdres(terug);
  if (!t) return veilig;
  const h = veilig.indexOf('#');
  const voor = h >= 0 ? veilig.slice(0, h) : veilig;
  const anker = h >= 0 ? veilig.slice(h) : '';
  return voor + (voor.includes('?') ? '&' : '?') + 'terug=' + encodeURIComponent(t) + anker;
}

/** Het terugadres uit de huidige adresbalk (query of query in het #anker), alleen als het een eigen adres is. */
export function terugUitAdres(search: string, hash: string): string | null {
  const uit = (q: string) => { try { return new URLSearchParams(q).get('terug'); } catch { return null; } };
  const q = uit(search.replace(/^\?/, ''));
  const hq = hash.includes('?') ? uit(hash.slice(hash.indexOf('?') + 1)) : null;
  return veiligAdres(q ?? hq ?? '');
}

/** Alle instellingen die (ook via een keten) van id afhangen en nu aan staan: die vallen uit als id uitgaat. */
export function watValtUit(items: readonly SamenhangItem[], id: string): SamenhangItem[] {
  const uit = new Map<string, SamenhangItem>();
  const rij = [id];
  while (rij.length) {
    const x = rij.shift()!;
    for (const it of items) {
      if (it.vereist.includes(x) && !uit.has(it.id) && it.id !== id) {
        if (it.staat === 'aan' || it.staat === 'deels') uit.set(it.id, it);
        rij.push(it.id);
      }
    }
  }
  return [...uit.values()];
}

/** Kan de mens dit zelf aan- of uitzetten? Onbeschikbaar of alleen-eigenaar → geen schakelaar. */
export const schakelbaar = (it: SamenhangItem, isEigenaar: boolean): boolean => it.staat !== 'onbeschikbaar' && (it.wieKan === 'gebruiker' || isEigenaar);

/** Conflicten voor één pagina, zonder dubbels (zelfde 'met' en reden). */
export function conflictenVoor(items: readonly SamenhangItem[], plek: SamenhangPlek): Array<{ item: SamenhangItem; conflict: SamenhangConflict }> {
  const gezien = new Set<string>();
  const uit: Array<{ item: SamenhangItem; conflict: SamenhangConflict }> = [];
  for (const item of items) {
    if (!item.plekken.includes(plek)) continue;
    for (const c of item.conflicten) {
      const k = c.met + '|' + c.reden[0];
      if (gezien.has(k)) continue;
      gezien.add(k);
      uit.push({ item, conflict: c });
    }
  }
  return uit;
}

/** Controle van een antwoord van de server: alles wat niet klopt valt weg (liever niets tonen dan iets verzonnen). */
export function leesSamenhang(raw: unknown): SamenhangUit | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as { items?: unknown; gemetenOp?: unknown };
  if (!Array.isArray(r.items)) return null;
  const tw = (x: unknown): x is Tweetalig => Array.isArray(x) && x.length === 2 && typeof x[0] === 'string' && typeof x[1] === 'string';
  const twl = (x: unknown): Tweetalig[] => (Array.isArray(x) ? x.filter(tw) : []);
  const gev = (x: unknown): Gevolgen => ({ aan: twl((x as Gevolgen | undefined)?.aan), uit: twl((x as Gevolgen | undefined)?.uit) });
  const items: SamenhangItem[] = [];
  for (const i of r.items as Array<Record<string, unknown>>) {
    if (!i || typeof i.id !== 'string' || !tw(i.naam)) continue;
    const staat = (['aan', 'uit', 'onbeschikbaar', 'deels'] as const).find((s) => s === i.staat);
    if (!staat) continue;
    const conflicten: SamenhangConflict[] = [];
    for (const c of Array.isArray(i.conflicten) ? i.conflicten as Array<Record<string, unknown>> : []) {
      if (!c || typeof c.met !== 'string' || !tw(c.beperkend) || !tw(c.reden)) continue;
      const a = c.oplossingActie as Record<string, unknown> | null | undefined;
      const actie: SamenhangActie | null = a && tw(a.tekst) && veiligeRoute(a.route) && a.lichaam && typeof a.lichaam === 'object'
        ? { tekst: a.tekst, route: a.route, lichaam: a.lichaam as Record<string, unknown>, stapOp: a.stapOp === true, gevolgen: gev(a.gevolgen) } : null;
      conflicten.push({ met: c.met, beperkend: c.beperkend, reden: c.reden, deepLink: veiligAdres(c.deepLink), terugPad: veiligAdres(c.terugPad), oplossingActie: actie });
    }
    items.push({
      id: i.id, naam: i.naam, plekken: (Array.isArray(i.plekken) ? i.plekken : []).filter(isSamenhangPlek), staat,
      vereist: (Array.isArray(i.vereist) ? i.vereist : []).filter((x): x is string => typeof x === 'string'), conflicten,
      reden: tw(i.reden) ? i.reden : null, instellenPad: veiligAdres(i.instellenPad), voordelen: twl(i.voordelen), nadelen: twl(i.nadelen),
      wieKan: i.wieKan === 'eigenaar' ? 'eigenaar' : 'gebruiker',
    });
  }
  return { items, gemetenOp: typeof r.gemetenOp === 'number' ? r.gemetenOp : Date.now() };
}
