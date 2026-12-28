// Єдиний рушій кластеризації та передбачуваного сортування листів усередині групи (MAILGROEP-002):
// підтримує режими «Підгрупи → дата», «Тема → дата», «Дата», «Отримувачі → дата», «Відправник → дата», «А→Я» та «Вручну».
import {
  mailAdressenUitTekst,
  normaliseerOnderwerpKern,
  type MailOndubbeldBericht,
} from '../../shared/mail-groepering';
import type { MailGroepOverzichtRij } from './MailGroepenBoom';

export type GroepInhoudSorteerModus =
  | 'subgroepen_datum'
  | 'onderwerp_datum'
  | 'datum'
  | 'ontvangers_datum'
  | 'afzenders_datum'
  | 'az'
  | 'handmatig';

export type SorteerRichting = 'nieuwste' | 'oudste';
export type OnderwerpClusterVolgorde = 'datum' | 'az';

export type MailGroepInhoudCluster = {
  sleutel: string;
  soort: 'subgroep' | 'zonder-subgroep' | 'onderwerp' | 'ontvangers' | 'afzender' | 'plat';
  titel: string;
  subtitel?: string;
  subgroep?: MailGroepOverzichtRij;
  berichten: MailOndubbeldBericht[];
  ongelezenAantal: number;
  bijlagenAantal: number;
  nieuwsteOp: number;
  oudsteOp: number;
  uniekeOnderwerpen: string[];
};

function korteNaamVanAdres(raw: string): string {
  const s = String(raw || '').trim();
  if (!s) return '—';
  if (s.includes('<')) {
    const naam = s.slice(0, s.indexOf('<')).replace(/^"|"$/g, '').trim();
    if (naam) return naam;
  }
  return s;
}

function korteDatumStr(ts: number, nl: boolean): string {
  if (!ts || !Number.isFinite(ts)) return '';
  try {
    return new Intl.DateTimeFormat(nl ? 'nl-BE' : 'uk-UA', {
      day: '2-digit',
      month: 'short',
    }).format(new Date(ts));
  } catch {
    return '';
  }
}

export function formateerClusterDatumBereik(oudsteOp: number, nieuwsteOp: number, nl: boolean): string {
  const a = korteDatumStr(oudsteOp, nl);
  const b = korteDatumStr(nieuwsteOp, nl);
  if (!a && !b) return '';
  if (!a || !b || a === b) return b || a;
  return `${a} — ${b}`;
}

export function normaliseerOntvangersSleutel(b: MailOndubbeldBericht): {
  sleutel: string;
  titel: string;
  adressen: string[];
} {
  const aan = mailAdressenUitTekst(b.aan || '');
  const cc = mailAdressenUitTekst(b.cc || '');
  const alles = [...new Set([...aan, ...cc])];
  if (!alles.length) {
    const fallback = (b.accountAdres || '').trim().toLowerCase();
    return {
      sleutel: fallback || '__zonder_ontvanger__',
      titel: fallback || 'Без отримувачів',
      adressen: fallback ? [fallback] : [],
    };
  }
  const gesorteerd = [...alles].sort((x, y) => x.localeCompare(y));
  const titel =
    alles.length <= 2
      ? alles.join(', ')
      : `${alles.slice(0, 2).join(', ')} (+${alles.length - 2})`;
  return {
    sleutel: gesorteerd.join('|'),
    titel,
    adressen: gesorteerd,
  };
}

function maakClusterVelden(
  berichten: MailOndubbeldBericht[],
): Pick<MailGroepInhoudCluster, 'ongelezenAantal' | 'bijlagenAantal' | 'nieuwsteOp' | 'oudsteOp' | 'uniekeOnderwerpen'> {
  let ongelezenAantal = 0;
  let bijlagenAantal = 0;
  let nieuwsteOp = 0;
  let oudsteOp = 0;
  const ondSet = new Set<string>();
  for (const b of berichten) {
    if (b.ongelezen) ongelezenAantal += 1;
    if (b.heeftBijlage) bijlagenAantal += 1;
    const ts = Number(b.ontvangenOp || 0);
    if (ts > 0) {
      if (!nieuwsteOp || ts > nieuwsteOp) nieuwsteOp = ts;
      if (!oudsteOp || ts < oudsteOp) oudsteOp = ts;
    }
    const o = (b.onderwerp || '').trim();
    if (o) ondSet.add(o);
  }
  return {
    ongelezenAantal,
    bijlagenAantal,
    nieuwsteOp,
    oudsteOp,
    uniekeOnderwerpen: [...ondSet],
  };
}

function sorteerOpDatum(
  items: readonly MailOndubbeldBericht[],
  richting: SorteerRichting,
): MailOndubbeldBericht[] {
  return [...items].sort((a, b) => {
    const da = Number(a.ontvangenOp || 0);
    const db = Number(b.ontvangenOp || 0);
    return richting === 'oudste' ? da - db : db - da;
  });
}

export function bouwGroepInhoudClusters(opts: {
  berichten: readonly MailOndubbeldBericht[];
  modus: GroepInhoudSorteerModus;
  richting?: SorteerRichting;
  onderwerpVolgorde?: OnderwerpClusterVolgorde;
  subgroepen?: readonly MailGroepOverzichtRij[];
  lidmaatschapPerGroep?: ReadonlyMap<string, ReadonlySet<string> | readonly string[]>;
  handmatigeVolgorde?: readonly string[];
  taal: 'uk' | 'nl';
}): MailGroepInhoudCluster[] {
  const {
    berichten,
    modus,
    richting = 'nieuwste',
    onderwerpVolgorde = 'datum',
    subgroepen = [],
    lidmaatschapPerGroep,
    handmatigeVolgorde = [],
    taal,
  } = opts;
  const nl = taal === 'nl';
  const t = (uk: string, n: string) => (nl ? n : uk);

  if (modus === 'subgroepen_datum' && subgroepen.length > 0 && lidmaatschapPerGroep) {
    const clusters: MailGroepInhoudCluster[] = [];
    const inSub = new Set<string>();
    for (const sg of subgroepen) {
      const sgIds = new Set(lidmaatschapPerGroep.get(sg.id) || []);
      const sgHand = sg.filter.soort === 'groep' && Array.isArray(sg.filter.handmatigeVolgorde) ? sg.filter.handmatigeVolgorde : [];
      const sgRang = new Map(sgHand.map((id, idx) => [id, idx]));
      const ruwe = berichten.filter((b) => sgIds.has(b.id));
      const gesorteerd = sgRang.size > 0
        ? [...ruwe].sort((a, b) => {
            const ra = sgRang.has(a.id) ? sgRang.get(a.id)! : 999999;
            const rb = sgRang.has(b.id) ? sgRang.get(b.id)! : 999999;
            if (ra !== rb) return ra - rb;
            return richting === 'oudste'
              ? Number(a.ontvangenOp || 0) - Number(b.ontvangenOp || 0)
              : Number(b.ontvangenOp || 0) - Number(a.ontvangenOp || 0);
          })
        : sorteerOpDatum(ruwe, richting);
      for (const b of gesorteerd) inSub.add(b.id);
      const stats = maakClusterVelden(gesorteerd);
      clusters.push({
        sleutel: `sub:${sg.id}`,
        soort: 'subgroep',
        titel: sg.naam,
        subtitel: `${gesorteerd.length} ${t('лист.', 'ber.')}`,
        subgroep: sg,
        berichten: gesorteerd,
        ...stats,
      });
    }
    const zonder = sorteerOpDatum(berichten.filter((b) => !inSub.has(b.id)), richting);
    if (zonder.length > 0 || clusters.length > 0) {
      clusters.push({
        sleutel: '__zonder__',
        soort: 'zonder-subgroep',
        titel: t('Інші листи без підгрупи', 'Overige zonder subgroep'),
        subtitel: `${zonder.length} ${t('лист.', 'ber.')}`,
        berichten: zonder,
        ...maakClusterVelden(zonder),
      });
    }
    return clusters;
  }

  if (modus === 'onderwerp_datum') {
    const groepen = new Map<string, { titel: string; items: MailOndubbeldBericht[] }>();
    for (const b of berichten) {
      const ruweOnd = (b.onderwerp || '').trim() || t('(без теми)', '(geen onderwerp)');
      const kern = normaliseerOnderwerpKern(ruweOnd) || ruweOnd;
      const sleutel = kern.toLocaleLowerCase();
      const cur = groepen.get(sleutel);
      if (cur) {
        cur.items.push(b);
      } else {
        groepen.set(sleutel, { titel: kern, items: [b] });
      }
    }
    const clusters: MailGroepInhoudCluster[] = [...groepen.entries()].map(([sleutel, g]) => {
      const gesorteerd = sorteerOpDatum(g.items, richting);
      const stats = maakClusterVelden(gesorteerd);
      return {
        sleutel: `ond:${sleutel}`,
        soort: 'onderwerp',
        titel: g.titel,
        subtitel: formateerClusterDatumBereik(stats.oudsteOp, stats.nieuwsteOp, nl),
        berichten: gesorteerd,
        ...stats,
      };
    });
    clusters.sort((a, b) => {
      if (onderwerpVolgorde === 'az') {
        return a.titel.localeCompare(b.titel, nl ? 'nl' : 'uk');
      }
      return richting === 'oudste'
        ? a.oudsteOp - b.oudsteOp || b.nieuwsteOp - a.nieuwsteOp
        : b.nieuwsteOp - a.nieuwsteOp;
    });
    return clusters;
  }

  if (modus === 'ontvangers_datum') {
    const groepen = new Map<string, { titel: string; items: MailOndubbeldBericht[] }>();
    for (const b of berichten) {
      const info = normaliseerOntvangersSleutel(b);
      const titel = info.adressen.length ? info.titel : t('Без вказаних отримувачів', 'Zonder ontvangers');
      const cur = groepen.get(info.sleutel);
      if (cur) cur.items.push(b);
      else groepen.set(info.sleutel, { titel, items: [b] });
    }
    const clusters: MailGroepInhoudCluster[] = [...groepen.entries()].map(([sleutel, g]) => {
      const gesorteerd = sorteerOpDatum(g.items, richting);
      const stats = maakClusterVelden(gesorteerd);
      return {
        sleutel: `to:${sleutel}`,
        soort: 'ontvangers',
        titel: g.titel,
        subtitel: `${gesorteerd.length} ${t('лист.', 'ber.')} · ${formateerClusterDatumBereik(stats.oudsteOp, stats.nieuwsteOp, nl)}`,
        berichten: gesorteerd,
        ...stats,
      };
    });
    clusters.sort((a, b) => b.nieuwsteOp - a.nieuwsteOp || a.titel.localeCompare(b.titel));
    return clusters;
  }

  if (modus === 'afzenders_datum') {
    const groepen = new Map<string, { titel: string; items: MailOndubbeldBericht[] }>();
    for (const b of berichten) {
      const email = mailAdressenUitTekst(b.van || '')[0] || '';
      const sleutel = email || (b.van || t('Невідомий відправник', 'Onbekende afzender')).toLowerCase();
      const naam = korteNaamVanAdres(b.van || '');
      const titel = email && naam !== email ? `${naam} (${email})` : (naam || email);
      const cur = groepen.get(sleutel);
      if (cur) cur.items.push(b);
      else groepen.set(sleutel, { titel, items: [b] });
    }
    const clusters: MailGroepInhoudCluster[] = [...groepen.entries()].map(([sleutel, g]) => {
      const gesorteerd = sorteerOpDatum(g.items, richting);
      const stats = maakClusterVelden(gesorteerd);
      return {
        sleutel: `from:${sleutel}`,
        soort: 'afzender',
        titel: g.titel,
        subtitel: formateerClusterDatumBereik(stats.oudsteOp, stats.nieuwsteOp, nl),
        berichten: gesorteerd,
        ...stats,
      };
    });
    clusters.sort((a, b) => b.nieuwsteOp - a.nieuwsteOp || a.titel.localeCompare(b.titel));
    return clusters;
  }

  let plat: MailOndubbeldBericht[];
  if (modus === 'az') {
    plat = [...berichten].sort(
      (a, b) =>
        (a.onderwerp || '').localeCompare(b.onderwerp || '', nl ? 'nl' : 'uk') ||
        Number(b.ontvangenOp || 0) - Number(a.ontvangenOp || 0),
    );
  } else if (modus === 'handmatig' && handmatigeVolgorde.length > 0) {
    const rang = new Map(handmatigeVolgorde.map((id, idx) => [id, idx]));
    plat = [...berichten].sort((a, b) => {
      const ra = rang.has(a.id) ? rang.get(a.id)! : 999999;
      const rb = rang.has(b.id) ? rang.get(b.id)! : 999999;
      if (ra !== rb) return ra - rb;
      return Number(b.ontvangenOp || 0) - Number(a.ontvangenOp || 0);
    });
  } else {
    plat = sorteerOpDatum(berichten, richting);
  }

  return [
    {
      sleutel: 'plat',
      soort: 'plat',
      titel: t('Усі листи за датою', 'Alle berichten op datum'),
      berichten: plat,
      ...maakClusterVelden(plat),
    },
  ];
}
