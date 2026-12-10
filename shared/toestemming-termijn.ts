// Eén termijnkeuze voor alle toestemmingen van de site (dozvoly ШІ in #toegang, ПАІ, sleutels): besluit van de eigenaar 10.12.2026.
// Regels (t525u, t528u):
//   • De SERVER bepaalt welke termijnen bestaan: de keuzes komen uit zijn catalogus (catalog.termijnen). Hier staat geen enkel
//     plafond. Een oudere server zonder die lijst geeft alleen zijn grens (limits.maxDays); dan tonen we enkel de kandidaten die
//     daarbinnen vallen en «Завжди» alleen als de server zegt dat een toestemming zonder einde kan (zonderEinde / maxDays = null).
//   • Wat de mens ziet na het opslaan, is wat de server teruggeeft: de echte vervaldatum (resterende tijd) of «безстроково».
//   • minuten = null betekent echt zonder einde, nooit een verborgen 30 of 90 dagen.
// Puur (geen DOM/Node), getest in tests/eenheid/toestemming-termijn-20261210.test.ts.

export type Taal = 'uk' | 'nl';
export type Tweetalig = readonly [string, string];
export type TermijnOptie = { id: string; minuten: number | null };

/** Kandidaten voor een server zonder eigen lijst: alleen een voorstel, de server beslist wat ervan overblijft. */
const KANDIDATEN: readonly TermijnOptie[] = [
  { id: '1d', minuten: 1440 }, { id: '7d', minuten: 7 * 1440 }, { id: '30d', minuten: 30 * 1440 }, { id: '90d', minuten: 90 * 1440 },
  { id: 'altijd', minuten: null },
];

export type ServerTermijnCatalogus = {
  /** Echte vorm van de server (TERMIJN-001, shared/termijnen.ts): ['1d','7d','30d','90d','altijd']; objecten {id, minuten} blijven ook geldig. */
  termijnen?: ReadonlyArray<string | { id?: unknown; minuten?: unknown }> | null;
  limits?: { maxDays?: number | null; zonderEinde?: boolean; termijnen?: ReadonlyArray<string> | null } | null;
} | null | undefined;

const geldigeMinuten = (m: unknown): m is number => typeof m === 'number' && Number.isFinite(m) && m > 0;

/** De termijnen die deze server echt aanvaardt, in oplopende volgorde; «Завжди» (minuten null) als laatste. */
export function termijnOptiesVanServer(cat: ServerTermijnCatalogus): TermijnOptie[] {
  const lijst = cat?.termijnen ?? cat?.limits?.termijnen;
  if (Array.isArray(lijst) && lijst.length) {
    const uit: TermijnOptie[] = [];
    for (const t of lijst) {
      if (typeof t === 'string') { const o = optieUitId(t); if (o) uit.push(o); continue; }
      const id = typeof t?.id === 'string' && /^[a-z0-9-]{1,20}$/.test(t.id) ? t.id : null;
      if (!id) continue;
      if (t.minuten === null) uit.push({ id, minuten: null });
      else if (geldigeMinuten(t.minuten)) uit.push({ id, minuten: Math.floor(t.minuten) });
    }
    return sorteer(uit);
  }
  const max = cat?.limits?.maxDays;
  const zonderEinde = cat?.limits?.zonderEinde === true || max === null;
  return KANDIDATEN.filter((k) => k.minuten === null ? zonderEinde : (max == null || k.minuten <= max * 1440));
}

/** Een termijn-id van de server: 'altijd' = zonder einde, '<n>d' = n dagen, '<n>h' of '<n>u' = n uur; iets anders wordt niet getoond. */
export function optieUitId(id: string): TermijnOptie | null {
  if (id === 'altijd') return { id, minuten: null };
  const m = /^([1-9][0-9]{0,4})(d|u|h)$/.exec(id);
  return m ? { id, minuten: Number(m[1]) * (m[2] === 'd' ? 1440 : 60) } : null;
}

const sorteer = (l: TermijnOptie[]): TermijnOptie[] => [...l].sort((a, b) => (a.minuten ?? Infinity) - (b.minuten ?? Infinity));

const meervoudUk = (n: number, een: string, paar: string, veel: string): string => {
  const t = n % 100, e = n % 10;
  if (t >= 11 && t <= 14) return veel;
  return e === 1 ? een : e >= 2 && e <= 4 ? paar : veel;
};

/** «7 днів» / «7 dagen»; null = «Завжди». */
export function termijnNaam(minuten: number | null, taal: Taal): string {
  if (minuten === null) return taal === 'uk' ? 'Завжди' : 'Altijd';
  if (minuten % 1440 === 0) { const d = minuten / 1440; return taal === 'uk' ? d + ' ' + meervoudUk(d, 'день', 'дні', 'днів') : d + (d === 1 ? ' dag' : ' dagen'); }
  if (minuten % 60 === 0) { const u = minuten / 60; return taal === 'uk' ? u + ' ' + meervoudUk(u, 'година', 'години', 'годин') : u + ' uur'; }
  return taal === 'uk' ? minuten + ' ' + meervoudUk(minuten, 'хвилина', 'хвилини', 'хвилин') : minuten + (minuten === 1 ? ' minuut' : ' minuten');
}

export const TERMIJN_UIT: Tweetalig = ['Вимкнено', 'Uit'];
export const ZONDER_EINDE: Tweetalig = ['безстроково', 'zonder einde'];
export const VERLOPEN: Tweetalig = ['строк минув', 'verlopen'];

/** Echte resterende tijd uit de vervaldatum van de server: «безстроково», «ще 6 дн. 3 год (до 16.12.2026)», «строк минув». */
export function resterendTekst(verlooptOp: number | null | undefined, nu: number, taal: Taal): string {
  if (verlooptOp === null) return taal === 'uk' ? ZONDER_EINDE[0] : ZONDER_EINDE[1];
  if (typeof verlooptOp !== 'number' || !Number.isFinite(verlooptOp)) return '';
  const rest = verlooptOp - nu;
  if (rest <= 0) return taal === 'uk' ? VERLOPEN[0] : VERLOPEN[1];
  const min = Math.floor(rest / 60000), d = Math.floor(min / 1440), u = Math.floor((min % 1440) / 60), m = min % 60;
  const delen = taal === 'uk'
    ? [d ? d + ' дн.' : '', u ? u + ' год' : '', !d && m ? m + ' хв' : ''].filter(Boolean)
    : [d ? d + ' d' : '', u ? u + ' u' : '', !d && m ? m + ' min' : ''].filter(Boolean);
  const dt = new Date(verlooptOp);
  const datum = String(dt.getDate()).padStart(2, '0') + '.' + String(dt.getMonth() + 1).padStart(2, '0') + '.' + dt.getFullYear();
  const kern = delen.length ? delen.join(' ') : (taal === 'uk' ? 'менше хвилини' : 'minder dan een minuut');
  return taal === 'uk' ? 'ще ' + kern + ' (до ' + datum + ')' : 'nog ' + kern + ' (tot ' + datum + ')';
}

/** Welke optie hoort bij een bestaande toestemming (van de server): zonder einde → de optie met minuten null; anders de kleinste
 * optie die de resterende looptijd dekt bij het verlenen. Alleen voor de markering in de keuze; de tekst komt uit resterendTekst. */
export function optieVoorToestemming(opties: readonly TermijnOptie[], verleendOp: number | null | undefined, verlooptOp: number | null | undefined): string | null {
  if (verlooptOp === null) return opties.find((o) => o.minuten === null)?.id ?? null;
  if (typeof verlooptOp !== 'number' || typeof verleendOp !== 'number') return null;
  const duur = Math.round((verlooptOp - verleendOp) / 60000);
  const treffer = opties.find((o) => o.minuten !== null && Math.abs(o.minuten - duur) <= 5);
  return treffer?.id ?? null;
}
