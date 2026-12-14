// SITEBOUWER-001 (Етап 3) + SITEBOUWER-009 (Блок 6) — SEO-рушій, OpenGraph/Twitter/JSON-LD,
// перенаправлення 301/302 (одиночні та префіксні із захистом від петель і ланцюжків), оптимізація «До / Після»,
// SEO-оцінка %, sitemap_index.xml, robots.txt, llms.txt, SKILL.md та WebMCP-маніфест.
// Pure module (без серверних Node-модулів і без DOM, без Array.prototype.at або String.prototype.replaceAll): працює в браузері, на сервері та у вітрині.
import { escHtml } from './sitebouwer-compiler';
import {
  maakId,
  veiligeAfbeeldingSrc,
  veiligeHref,
  wijzigElement,
  type BouwerTaal,
  type SiteDocument,
  type SiteElement,
  type SitePagina,
  type SiteSectie,
} from './sitebouwer-model';

export type SchemaSoort =
  | 'WebSite'
  | 'LocalBusiness'
  | 'Organization'
  | 'Product'
  | 'BlogPosting'
  | 'Event'
  | 'FAQPage';

export const SCHEMA_SOORTEN: readonly SchemaSoort[] = [
  'WebSite',
  'LocalBusiness',
  'Organization',
  'Product',
  'BlogPosting',
  'Event',
  'FAQPage',
];

export type SchemaSoortUitgebreid =
  | SchemaSoort
  | 'Service'
  | 'Article'
  | 'HowTo'
  | 'SoftwareApplication'
  | 'Person';

export const SCHEMA_SOORTEN_UITGEBREID: readonly SchemaSoortUitgebreid[] = [
  ...SCHEMA_SOORTEN,
  'Service',
  'Article',
  'HowTo',
  'SoftwareApplication',
  'Person',
];

export interface SeoAlternate {
  taalCode: string;
  href: string;
}

export interface SeoUitgebreid {
  titel?: string;
  beschrijving?: string;
  noIndex?: boolean;
  canonicalBaseUrl?: string;
  robots?: string;
  robotsTxtRegels?: string;
  ogType?: string;
  ogImage?: string;
  twitterCard?: 'summary' | 'summary_large_image';
  schemaSoort?: SchemaSoort;
  jsonLdData?: Record<string, unknown>;
  alternates?: SeoAlternate[];
}

const CONTROL_RE = /[\u0000-\u001f\u007f]/g;
const SCHOON_TEKST = (v: unknown, max = 300) => String(v ?? '').replace(CONTROL_RE, '').replace(/\s+/g, ' ').trim().slice(0, max);

/** Безпечне екранування JSON-LD для вставки всередину <script type="application/ld+json"> (блокує </script>). */
export function veiligJsonLd(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function bouwCanonicalUrl(baseUrlRaw: string | undefined, pad: string): string {
  const schoonPad = pad === '/' ? '/' : `/${pad.replace(/^\/+|\/+$/g, '')}`;
  const base = SCHOON_TEKST(baseUrlRaw || '', 500).replace(/\/+$/, '');
  if (!base || /\s/.test(base)) return '';
  if (/^https?:\/\//i.test(base)) {
    try {
      const parsed = new URL(base);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
      const basisZonderSlash = `${parsed.origin}${parsed.pathname.replace(/\/+$/, '')}`;
      return `${basisZonderSlash}${schoonPad === '/' ? '' : schoonPad}`;
    } catch {
      return '';
    }
  }
  return '';
}

function verzamelFaqUitSecties(secties: readonly SiteSectie[]): Array<{ '@type': 'Question'; name: string; acceptedAnswer: { '@type': 'Answer'; text: string } }> {
  const items: Array<{ '@type': 'Question'; name: string; acceptedAnswer: { '@type': 'Answer'; text: string } }> = [];
  const verzamelElementen = (lijst: readonly SiteElement[]) => {
    for (const el of lijst) {
      if (el.soort === 'kaart' && el.tekst && el.subtekst) {
        items.push({
          '@type': 'Question',
          name: SCHOON_TEKST(el.tekst, 200),
          acceptedAnswer: {
            '@type': 'Answer',
            text: SCHOON_TEKST(el.subtekst, 600),
          },
        });
      }
      if (el.kinderen?.length) verzamelElementen(el.kinderen);
    }
  };
  for (const s of secties) {
    if (!/faq|питан|vraag|vragen/i.test(s.naam)) continue;
    verzamelElementen(s.kinderen);
  }
  return items;
}

/** Будує повний набір SEO-тегів: title, description, canonical, robots, OpenGraph, Twitter, hreflang та JSON-LD. */
export function bouwPaginaSeoMetaHtml(invoer: {
  doc: SiteDocument;
  pagina: SitePagina;
  seo?: SeoUitgebreid;
  basisUrl?: string;
  alternates?: SeoAlternate[];
}): string {
  const { doc, pagina, seo } = invoer;
  const paginaSeoExtra = pagina.seo as SitePagina['seo'] & Partial<SeoUitgebreid>;
  const titel = SCHOON_TEKST(seo?.titel || pagina.seo.titel || pagina.titel || doc.site.titel, 140);
  const beschrijving = SCHOON_TEKST(seo?.beschrijving || pagina.seo.beschrijving || doc.site.beschrijving, 320);
  const noIndex = seo?.noIndex ?? pagina.seo.noIndex ?? false;
  const robots = SCHOON_TEKST(seo?.robots || paginaSeoExtra.robots || (noIndex ? 'noindex, nofollow' : 'index, follow'), 80);
  const canonical = bouwCanonicalUrl(seo?.canonicalBaseUrl || paginaSeoExtra.canonicalBaseUrl || invoer.basisUrl, pagina.pad);
  const ogType = SCHOON_TEKST(seo?.ogType || paginaSeoExtra.ogType || 'website', 40) || 'website';
  const ogImage = veiligeAfbeeldingSrc(seo?.ogImage || paginaSeoExtra.ogImage || '');
  const twitterCard = (seo?.twitterCard || paginaSeoExtra.twitterCard) === 'summary' ? 'summary' : (ogImage ? 'summary_large_image' : 'summary');
  const schemaSoort: SchemaSoort = SCHEMA_SOORTEN.includes((seo?.schemaSoort || paginaSeoExtra.schemaSoort) as SchemaSoort)
    ? ((seo?.schemaSoort || paginaSeoExtra.schemaSoort) as SchemaSoort)
    : 'WebSite';

  const regels: string[] = [
    `<title>${escHtml(titel)}</title>`,
    `<meta name="description" content="${escHtml(beschrijving)}" />`,
    `<meta name="robots" content="${escHtml(robots)}" />`,
  ];

  if (canonical) {
    regels.push(`<link rel="canonical" href="${escHtml(canonical)}" />`);
  }

  regels.push(`<meta property="og:title" content="${escHtml(titel)}" />`);
  regels.push(`<meta property="og:description" content="${escHtml(beschrijving)}" />`);
  regels.push(`<meta property="og:type" content="${escHtml(ogType)}" />`);
  regels.push(`<meta property="og:site_name" content="${escHtml(doc.site.titel)}" />`);
  regels.push(`<meta property="og:locale" content="${doc.site.taal === 'nl' ? 'nl_NL' : 'uk_UA'}" />`);
  if (canonical) {
    regels.push(`<meta property="og:url" content="${escHtml(canonical)}" />`);
  }
  if (ogImage) {
    regels.push(`<meta property="og:image" content="${escHtml(ogImage)}" />`);
  }

  regels.push(`<meta name="twitter:card" content="${escHtml(twitterCard)}" />`);
  regels.push(`<meta name="twitter:title" content="${escHtml(titel)}" />`);
  regels.push(`<meta name="twitter:description" content="${escHtml(beschrijving)}" />`);
  if (ogImage) {
    regels.push(`<meta name="twitter:image" content="${escHtml(ogImage)}" />`);
  }

  const altLijst = invoer.alternates || seo?.alternates || paginaSeoExtra.alternates || [];
  for (const alt of altLijst) {
    const code = SCHOON_TEKST(alt.taalCode, 20).replace(/[^a-zA-Z0-9-]/g, '');
    const href = veiligeHref(alt.href);
    if (code && href && href !== '#') {
      regels.push(`<link rel="alternate" hreflang="${escHtml(code)}" href="${escHtml(href)}" />`);
    }
  }

  const ruwExtraLd = seo?.jsonLdData ?? paginaSeoExtra.jsonLdData;
  const extraLd = ruwExtraLd && typeof ruwExtraLd === 'object' && !Array.isArray(ruwExtraLd)
    ? (ruwExtraLd as Record<string, unknown>)
    : {};
  const jsonLd: Record<string, unknown> = {
    '@type': schemaSoort,
    name: titel,
    description: beschrijving,
    inLanguage: doc.site.taal,
    ...(canonical ? { url: canonical } : {}),
    ...extraLd,
    '@context': 'https://schema.org',
  };
  if (schemaSoort === 'FAQPage' && !jsonLd.mainEntity) {
    const faq = verzamelFaqUitSecties(pagina.secties);
    if (faq.length) jsonLd.mainEntity = faq;
  }

  regels.push(`<script type="application/ld+json">${veiligJsonLd(jsonLd)}</script>`);
  return regels.join('\n');
}

// ---------------------------------------------------------------------------
// Рушій перенаправлень (301 / 302) із захистом від самопетель, циклів і ланцюжків
// ---------------------------------------------------------------------------

export interface RedirectRegel {
  id: string;
  vanPad: string;
  naarPad: string;
  statusCode: 301 | 302;
  taalCode?: string;
  isPrefix?: boolean;
  actief: boolean;
}

export type RedirectValidatieUitkomst =
  | { ok: true; regel: RedirectRegel; ketenAfgeplat?: boolean }
  | { ok: false; code: 'REDIRECT_PAD_ONGELDIG' | 'REDIRECT_DOEL_ONGELDIG' | 'REDIRECT_ZELFLUS' | 'REDIRECT_LUS' | 'REDIRECT_KETEN' | 'REDIRECT_DUBBEL_PAD'; fout: { uk: string; nl: string } };

/** Нормалізує шлях перенаправлення (без завершальної косої риски, окрім «/», без query/hash). */
export function normaliseerRedirectPad(raw: unknown): string {
  const s = String(raw ?? '').replace(CONTROL_RE, '').trim();
  if (!s) return '';
  const zonderQuery = s.split('?')[0].split('#')[0];
  if (!zonderQuery.startsWith('/') || zonderQuery.startsWith('//')) return '';
  const collapsed = zonderQuery.replace(/\/{2,}/g, '/');
  if (collapsed === '/') return '/';
  return collapsed.replace(/\/+$/, '');
}

function normaliseerRedirectDoel(raw: unknown): string {
  const s = String(raw ?? '').replace(CONTROL_RE, '').trim();
  if (!s) return '';
  if (s.startsWith('/') && !s.startsWith('//')) {
    return normaliseerRedirectPad(s);
  }
  if (/^https?:\/\//i.test(s)) {
    const veilig = veiligeHref(s);
    return veilig === '#' ? '' : veilig;
  }
  return '';
}

function padValtOnderPrefix(pad: string, prefix: string): boolean {
  if (!pad.startsWith('/') || !prefix || prefix === '/') return false;
  return pad === prefix || pad.startsWith(`${prefix}/`);
}

function vindLusOfKeten(
  kandidaat: RedirectRegel,
  bestaande: readonly RedirectRegel[],
): { soort: 'ok' } | { soort: 'lus' | 'keten' | 'dubbel'; eindDoel?: string } {
  const anderen = bestaande.filter((r) => r.id !== kandidaat.id && r.actief);
  if (anderen.some((r) => normaliseerRedirectPad(r.vanPad) === kandidaat.vanPad && Boolean(r.isPrefix) === Boolean(kandidaat.isPrefix))) {
    return { soort: 'dubbel' };
  }
  if (!kandidaat.actief) return { soort: 'ok' };

  if (kandidaat.isPrefix && padValtOnderPrefix(kandidaat.naarPad, kandidaat.vanPad)) {
    return { soort: 'lus' };
  }

  const kaart = new Map<string, string>();
  const prefixRegels: Array<{ van: string; naar: string }> = [];
  for (const r of anderen) {
    const v = normaliseerRedirectPad(r.vanPad);
    const n = normaliseerRedirectDoel(r.naarPad);
    if (r.isPrefix) prefixRegels.push({ van: v, naar: n });
    else kaart.set(v, n);
  }
  if (!kandidaat.isPrefix) kaart.set(kandidaat.vanPad, kandidaat.naarPad);
  else prefixRegels.push({ van: kandidaat.vanPad, naar: kandidaat.naarPad });

  // Перевірка на цикл від kandidaat.vanPad і виявлення ланцюжка A -> B -> C
  const bezocht = new Set<string>([kandidaat.vanPad]);
  let cur = kandidaat.naarPad;
  let stappen = 0;
  while (cur.startsWith('/') && stappen < 20) {
    let volgend: string | undefined = kaart.get(cur);
    if (!volgend) {
      const pMatch = prefixRegels.find((pr) => padValtOnderPrefix(cur, pr.van));
      if (pMatch) {
        const rest = cur.slice(pMatch.van.length);
        volgend = pMatch.naar.startsWith('/') ? (pMatch.naar === '/' ? (rest || '/') : `${pMatch.naar}${rest}`) : pMatch.naar;
      }
    }
    if (!volgend) break;
    if (bezocht.has(cur) || bezocht.has(volgend)) return { soort: 'lus' };
    bezocht.add(cur);
    cur = volgend;
    stappen += 1;
  }
  if (stappen > 0) {
    return { soort: 'keten', eindDoel: cur };
  }
  // Перевірка, чи інше правило веде на vanPad (тоді виникає ланцюжок X -> A -> B)
  if (anderen.some((r) => {
    const d = normaliseerRedirectDoel(r.naarPad);
    return d === kandidaat.vanPad || (kandidaat.isPrefix && padValtOnderPrefix(d, kandidaat.vanPad));
  })) {
    return { soort: 'keten', eindDoel: kandidaat.vanPad };
  }
  return { soort: 'ok' };
}

/** Перевіряє правило перенаправлення та виявляє самопетлі, цикли й ланцюжки. */
export function valideerRedirectRegel(
  invoer: Partial<RedirectRegel>,
  bestaande: readonly RedirectRegel[] = [],
): RedirectValidatieUitkomst {
  const vanPad = normaliseerRedirectPad(invoer.vanPad);
  const isPrefix = invoer.isPrefix === true;
  if (!vanPad || /\s/.test(vanPad) || (isPrefix && vanPad === '/')) {
    return {
      ok: false,
      code: 'REDIRECT_PAD_ONGELDIG',
      fout: {
        uk: isPrefix && vanPad === '/'
          ? 'Префіксне перенаправлення не може мати корінь «/».'
          : 'Вихідний шлях має починатися з «/» і не містити пробілів.',
        nl: isPrefix && vanPad === '/'
          ? 'Een prefix-omleiding mag niet op de hoofdmap «/» staan.'
          : 'Het bronpad moet beginnen met «/» en mag geen spaties bevatten.',
      },
    };
  }
  const naarPad = normaliseerRedirectDoel(invoer.naarPad);
  if (!naarPad || /\s/.test(naarPad)) {
    return {
      ok: false,
      code: 'REDIRECT_DOEL_ONGELDIG',
      fout: {
        uk: 'Цільова адреса має бути шляхом «/...» або безпечним посиланням https://.',
        nl: 'Het doelpad moet een pad «/...» of een veilige https://-URL zijn.',
      },
    };
  }
  if (vanPad === naarPad || (isPrefix && padValtOnderPrefix(naarPad, vanPad))) {
    return {
      ok: false,
      code: 'REDIRECT_ZELFLUS',
      fout: {
        uk: 'Вихідний і цільовий шляхи збігаються або утворюють самопетлю.',
        nl: 'Bron- en doelpad zijn gelijk of vormen een zelflus.',
      },
    };
  }
  const statusCode: 301 | 302 = invoer.statusCode === 302 ? 302 : 301;
  const regel: RedirectRegel = {
    id: typeof invoer.id === 'string' && invoer.id.trim() ? invoer.id.trim() : maakId('rdr'),
    vanPad,
    naarPad,
    statusCode,
    taalCode: typeof invoer.taalCode === 'string' ? SCHOON_TEKST(invoer.taalCode, 16).replace(/[^a-zA-Z0-9-]/g, '') : '',
    ...(isPrefix ? { isPrefix: true } : {}),
    actief: invoer.actief !== false,
  };

  const chk = vindLusOfKeten(regel, bestaande);
  if (chk.soort === 'dubbel') {
    return {
      ok: false,
      code: 'REDIRECT_DUBBEL_PAD',
      fout: {
        uk: `Для шляху «${vanPad}» уже існує активне перенаправлення.`,
        nl: `Voor het pad «${vanPad}» bestaat al een actieve omleiding.`,
      },
    };
  }
  if (chk.soort === 'lus') {
    return {
      ok: false,
      code: 'REDIRECT_LUS',
      fout: {
        uk: `Виявлено циклічне перенаправлення (петля через «${vanPad}»).`,
        nl: `Cyclische omleiding gedetecteerd (lus via «${vanPad}»).`,
      },
    };
  }
  if (chk.soort === 'keten') {
    return {
      ok: false,
      code: 'REDIRECT_KETEN',
      fout: {
        uk: `Ланцюжок перенаправлень через «${vanPad}» → «${naarPad}» погіршує SEO. Вкажіть кінцевий шлях напряму.`,
        nl: `Omleidingsketen via «${vanPad}» → «${naarPad}» schaadt SEO. Verwijs direct naar het einddoel.`,
      },
    };
  }
  return { ok: true, regel };
}

/** Безпечно додає або оновлює правило перенаправлення. З opties.platSlaan = true автоматично випрямляє ланцюжок (але завжди блокує петлі). */
export function voegRedirectVeiligToe(
  bestaande: readonly RedirectRegel[],
  nieuw: Partial<RedirectRegel>,
  opties: { platSlaan?: boolean } = {},
): { ok: true; regels: RedirectRegel[]; regel: RedirectRegel; ketenAfgeplat: boolean } | { ok: false; code: string; fout: { uk: string; nl: string } } {
  const res = valideerRedirectRegel(nieuw, bestaande);
  if (res.ok) {
    const zonder = bestaande.filter((r) => r.id !== res.regel.id);
    return { ok: true, regels: [...zonder, res.regel], regel: res.regel, ketenAfgeplat: false };
  }
  if (!opties.platSlaan || res.code !== 'REDIRECT_KETEN') {
    return { ok: false, code: res.code, fout: res.fout };
  }

  // Режим випрямлення ланцюжка A -> B + B -> C => A -> C
  const vanPad = normaliseerRedirectPad(nieuw.vanPad);
  let naarPad = normaliseerRedirectDoel(nieuw.naarPad);
  const statusCode: 301 | 302 = nieuw.statusCode === 302 ? 302 : 301;
  const isPrefix = nieuw.isPrefix === true;
  const id = typeof nieuw.id === 'string' && nieuw.id.trim() ? nieuw.id.trim() : maakId('rdr');
  const anderen = bestaande.filter((r) => r.id !== id);
  const kaart = new Map<string, string>();
  for (const r of anderen) {
    if (r.actief && !r.isPrefix) kaart.set(normaliseerRedirectPad(r.vanPad), normaliseerRedirectDoel(r.naarPad));
  }
  const bezocht = new Set<string>([vanPad]);
  while (naarPad.startsWith('/') && kaart.has(naarPad)) {
    if (bezocht.has(naarPad)) {
      return {
        ok: false,
        code: 'REDIRECT_LUS',
        fout: {
          uk: `Виявлено цикл перенаправлень для «${vanPad}».`,
          nl: `Omleidingslus gedetecteerd voor «${vanPad}».`,
        },
      };
    }
    bezocht.add(naarPad);
    naarPad = kaart.get(naarPad) || naarPad;
  }
  if (vanPad === naarPad || (isPrefix && padValtOnderPrefix(naarPad, vanPad))) {
    return {
      ok: false,
      code: 'REDIRECT_LUS',
      fout: {
        uk: 'Випрямлення ланцюжка призвело до самопетлі.',
        nl: 'Het rechttrekken van de keten leidde tot een zelflus.',
      },
    };
  }
  const platRegel: RedirectRegel = {
    id,
    vanPad,
    naarPad,
    statusCode,
    taalCode: typeof nieuw.taalCode === 'string' ? SCHOON_TEKST(nieuw.taalCode, 16).replace(/[^a-zA-Z0-9-]/g, '') : '',
    ...(isPrefix ? { isPrefix: true } : {}),
    actief: nieuw.actief !== false,
  };
  const bijgewerkt = anderen.map((r) =>
    r.actief && !r.isPrefix && normaliseerRedirectDoel(r.naarPad) === vanPad
      ? { ...r, naarPad }
      : r,
  );
  return { ok: true, regels: [...bijgewerkt, platRegel], regel: platRegel, ketenAfgeplat: true };
}

/** Шукає активне перенаправлення для вхідного шляху (спершу точний збіг, потім найдовший префікс). */
export function zoekRedirectVoorPad(redirects: readonly RedirectRegel[], pad: string): RedirectRegel | null {
  const norm = normaliseerRedirectPad(pad);
  if (!norm) return null;
  for (const r of redirects) {
    if (r.actief && !r.isPrefix && normaliseerRedirectPad(r.vanPad) === norm) {
      return r;
    }
  }
  const prefixHits = redirects
    .filter((r) => r.actief && r.isPrefix)
    .map((r) => ({ r, prefix: normaliseerRedirectPad(r.vanPad) }))
    .filter(({ prefix }) => padValtOnderPrefix(norm, prefix))
    .sort((a, b) => b.prefix.length - a.prefix.length);

  if (prefixHits.length > 0) {
    const { r, prefix } = prefixHits[0];
    const rest = norm.slice(prefix.length);
    const basis = normaliseerRedirectDoel(r.naarPad);
    const doel = basis.startsWith('/')
      ? (basis === '/' ? (rest || '/') : `${basis}${rest}`)
      : `${basis.replace(/\/+$/, '')}${rest}`;
    return { ...r, naarPad: doel };
  }
  return null;
}

// ---------------------------------------------------------------------------
// Детерміновані SEO-пропозиції «До / Після» (Wix-style Before / After Optimizer)
// ---------------------------------------------------------------------------

export interface SeoVoorstel {
  id: string;
  soort: 'titel' | 'beschrijving' | 'alt' | 'kop-structuur';
  doelPaginaId: string;
  elementId?: string;
  sectieId?: string;
  label: { uk: string; nl: string };
  voor: string;
  na: string;
  reden: { uk: string; nl: string };
  voorgesteldeNiveau?: 1 | 2 | 3 | 4 | 5 | 6;
}

function verzamelTekstenEnElementen(pagina: SitePagina) {
  const koppen: Array<{ sectieId: string; el: SiteElement }> = [];
  const afbeeldingen: Array<{ sectieId: string; el: SiteElement }> = [];
  const teksten: string[] = [];

  const loop = (sectieId: string, lijst: readonly SiteElement[]) => {
    for (const el of lijst) {
      if (el.soort === 'kop') {
        koppen.push({ sectieId, el });
        if (el.tekst) teksten.push(el.tekst);
      } else if (el.soort === 'tekst' || el.soort === 'kaart') {
        if (el.tekst) teksten.push(el.tekst);
        if (el.subtekst) teksten.push(el.subtekst);
      } else if (el.soort === 'afbeelding') {
        afbeeldingen.push({ sectieId, el });
      }
      if (el.kinderen?.length) loop(sectieId, el.kinderen);
    }
  };
  for (const s of pagina.secties) loop(s.id, s.kinderen);
  return { koppen, afbeeldingen, teksten };
}

function maakOptimaleTitel(doc: SiteDocument, pagina: SitePagina, eersteKop: string, taal: BouwerTaal): string {
  const basis = SCHOON_TEKST(pagina.seo.titel || pagina.titel || doc.site.titel, 80);
  const merk = SCHOON_TEKST(doc.site.titel, 40);
  const toevoeging = SCHOON_TEKST(eersteKop || (taal === 'uk' ? 'Офіційна сторінка та послуги' : 'Officiële pagina en diensten'), 50);
  let kandidaat = basis;
  if (kandidaat.length < 30) {
    const deel = merk && !kandidaat.toLowerCase().includes(merk.toLowerCase()) ? merk : toevoeging;
    kandidaat = kandidaat ? `${kandidaat} — ${deel}` : deel;
  }
  if (kandidaat.length < 30) {
    kandidaat = `${kandidaat} | ${taal === 'uk' ? 'Сучасні рішення та деталі' : 'Diensten en meer informatie'}`;
  }
  if (kandidaat.length > 60) {
    const ingekort = kandidaat.slice(0, 57).replace(/\s+\S*$/, '').trim();
    kandidaat = ingekort.length >= 30 ? ingekort : kandidaat.slice(0, 57).trim();
  }
  if (kandidaat.length < 30) {
    const uitbreiding = taal === 'uk' ? 'Офіційний сайт та послуги' : 'Officiële site en diensten';
    kandidaat = `${kandidaat} — ${uitbreiding}`.slice(0, 60).trim();
  }
  return kandidaat.slice(0, 60).trim();
}

function maakOptimaleBeschrijving(doc: SiteDocument, pagina: SitePagina, teksten: readonly string[], taal: BouwerTaal): string {
  const huidig = SCHOON_TEKST(pagina.seo.beschrijving, 240);
  const bron = [huidig, ...teksten, doc.site.beschrijving, doc.site.titel]
    .map((x) => SCHOON_TEKST(x, 200))
    .filter(Boolean)
    .join('. ')
    .replace(/\.{2,}/g, '.');
  let uit = bron;
  if (uit.length < 90) {
    const staart = taal === 'uk'
      ? ' Дізнайтеся про ключові переваги, актуальні тарифи та швидкий зв’язок безпосередньо на сайті.'
      : ' Ontdek alle diensten, transparante tarieven en neem direct contact op via de officiële website.';
    uit = `${uit}${uit.endsWith('.') ? '' : '.'}${staart}`.trim();
  }
  if (uit.length > 160) {
    uit = uit.slice(0, 157).replace(/\s+\S*$/, '').trim();
    if (!uit.endsWith('.')) uit = `${uit}.`;
  }
  while (uit.length < 90) {
    uit += taal === 'uk' ? ' Зручно та надійно.' : ' Snel en betrouwbaar.';
  }
  return uit.slice(0, 160).trim();
}

/** Генерує оптимізаційні SEO-пропозиції у форматі «До / Після» (заголовок 30–60, опис 90–160, alt-тексти до 20, ієрархія H1–H6). */
export function genereerSeoOptimalisatieVoorstellen(
  doc: SiteDocument,
  pagina: SitePagina,
  taal: BouwerTaal = doc.site.taal,
): SeoVoorstel[] {
  const voorstellen: SeoVoorstel[] = [];
  const { koppen, afbeeldingen, teksten } = verzamelTekstenEnElementen(pagina);
  const huidigeTitel = SCHOON_TEKST(pagina.seo.titel || pagina.titel, 200);
  const eersteKop = SCHOON_TEKST(koppen[0]?.el.tekst || '', 80);

  if (huidigeTitel.length < 30 || huidigeTitel.length > 60) {
    const nieuw = maakOptimaleTitel(doc, pagina, eersteKop, taal);
    if (nieuw !== huidigeTitel) {
      voorstellen.push({
        id: `seo-titel-${pagina.id}`,
        soort: 'titel',
        doelPaginaId: pagina.id,
        label: { uk: 'SEO-заголовок (Title)', nl: 'SEO-titel' },
        voor: huidigeTitel || (taal === 'uk' ? '(порожньо)' : '(leeg)'),
        na: nieuw,
        reden: {
          uk: `Оптимальна довжина заголовка для Google — 30–60 символів (зараз ${huidigeTitel.length}).`,
          nl: `Optimale lengte voor Google is 30–60 tekens (nu ${huidigeTitel.length}).`,
        },
      });
    }
  }

  const huidigeBeschr = SCHOON_TEKST(pagina.seo.beschrijving, 320);
  if (huidigeBeschr.length < 90 || huidigeBeschr.length > 160) {
    const nieuw = maakOptimaleBeschrijving(doc, pagina, teksten, taal);
    if (nieuw !== huidigeBeschr) {
      voorstellen.push({
        id: `seo-beschr-${pagina.id}`,
        soort: 'beschrijving',
        doelPaginaId: pagina.id,
        label: { uk: 'Мета-опис (Description)', nl: 'Meta-omschrijving' },
        voor: huidigeBeschr || (taal === 'uk' ? '(порожньо)' : '(leeg)'),
        na: nieuw,
        reden: {
          uk: `Рекомендована довжина опису — 90–160 символів (зараз ${huidigeBeschr.length}).`,
          nl: `Aanbevolen lengte is 90–160 tekens (nu ${huidigeBeschr.length}).`,
        },
      });
    }
  }

  let altAantal = 0;
  for (const { sectieId, el } of afbeeldingen) {
    if (altAantal >= 20) break;
    if (!el.alt || !el.alt.trim()) {
      altAantal += 1;
      const contextNaam = SCHOON_TEKST(el.naam || eersteKop || pagina.titel || doc.site.titel, 80);
      const voorstelAlt = taal === 'uk'
        ? `Ілюстрація: ${contextNaam}`
        : `Illustratie: ${contextNaam}`;
      voorstellen.push({
        id: `seo-alt-${el.id}`,
        soort: 'alt',
        doelPaginaId: pagina.id,
        elementId: el.id,
        sectieId,
        label: { uk: 'Атрибут alt зображення', nl: 'Alt-tekst afbeelding' },
        voor: '',
        na: voorstelAlt,
        reden: {
          uk: 'Пошукові системи та екранні зчитувачі потребують опису зображення (alt).',
          nl: 'Zoekmachines en schermlezers hebben een beschrijvende alt-tekst nodig.',
        },
      });
    }
  }

  let heeftH1 = false;
  let vorigNiv = 0;
  for (let i = 0; i < koppen.length; i += 1) {
    const { sectieId, el } = koppen[i];
    const niv = el.niveau ?? 2;
    let doelNiv: 1 | 2 | 3 | 4 | 5 | 6 | null = null;
    let redenUk = '';
    let redenNl = '';

    if (i === 0 && !koppen.some((k) => (k.el.niveau ?? 2) === 1)) {
      doelNiv = 1;
      heeftH1 = true;
      redenUk = 'На сторінці потрібен один головний заголовок H1 у першому блоці.';
      redenNl = 'De pagina heeft één hoofdkop (H1) in de bovenste sectie nodig.';
    } else if (niv === 1) {
      if (!heeftH1) {
        heeftH1 = true;
      } else {
        doelNiv = 2;
        redenUk = 'Зайвий H1 знижує чіткість структури — рекомендовано H2.';
        redenNl = 'Een tweede H1 verzwakt de structuur — gebruik H2.';
      }
    } else if (vorigNiv > 0 && niv > vorigNiv + 1) {
      doelNiv = Math.min(6, vorigNiv + 1) as 1 | 2 | 3 | 4 | 5 | 6;
      redenUk = `Пропущено рівень ієрархії (H${vorigNiv} → H${niv}).`;
      redenNl = `Kopniveau overgeslagen (H${vorigNiv} → H${niv}).`;
    }

    if (doelNiv && doelNiv !== niv) {
      voorstellen.push({
        id: `seo-kop-${el.id}`,
        soort: 'kop-structuur',
        doelPaginaId: pagina.id,
        elementId: el.id,
        sectieId,
        label: { uk: `Рівень заголовка «${SCHOON_TEKST(el.tekst, 28)}»`, nl: `Kopniveau «${SCHOON_TEKST(el.tekst, 28)}»` },
        voor: `H${niv}`,
        na: `H${doelNiv}`,
        reden: { uk: redenUk, nl: redenNl },
        voorgesteldeNiveau: doelNiv,
      });
      vorigNiv = doelNiv;
    } else {
      vorigNiv = niv;
    }
  }

  return voorstellen;
}

/** Застосовує одну SEO-пропозицію «До / Після» без мутації вихідної сторінки. */
export function pasSeoVoorstelToe(pagina: SitePagina, voorstel: SeoVoorstel): SitePagina {
  if (voorstel.soort === 'titel') {
    return { ...pagina, seo: { ...pagina.seo, titel: voorstel.na } };
  }
  if (voorstel.soort === 'beschrijving') {
    return { ...pagina, seo: { ...pagina.seo, beschrijving: voorstel.na } };
  }
  if (voorstel.soort === 'alt' && voorstel.elementId) {
    return {
      ...pagina,
      secties: wijzigElement(pagina.secties, voorstel.elementId, (el) => ({ ...el, alt: voorstel.na })),
    };
  }
  if (voorstel.soort === 'kop-structuur' && voorstel.elementId && voorstel.voorgesteldeNiveau) {
    const niv = voorstel.voorgesteldeNiveau;
    return {
      ...pagina,
      secties: wijzigElement(pagina.secties, voorstel.elementId, (el) => ({ ...el, niveau: niv })),
    };
  }
  return pagina;
}

/** Застосовує всі SEO-пропозиції «До / Після» одним кроком. */
export function pasAlleSeoVoorstellenToe(
  pagina: SitePagina,
  voorstellen: readonly SeoVoorstel[],
): { pagina: SitePagina; toegepastAantal: number } {
  let volgend = pagina;
  let toegepastAantal = 0;
  for (const v of voorstellen) {
    const na = pasSeoVoorstelToe(volgend, v);
    if (na !== volgend) {
      volgend = na;
      toegepastAantal += 1;
    }
  }
  return { pagina: volgend, toegepastAantal };
}

// ---------------------------------------------------------------------------
// SEO-асистент (% + перевірки) та GEO / AI Discovery / WebMCP (Блок 6, SB-VNEXT-38..39)
// ---------------------------------------------------------------------------

export interface SeoCheckItem {
  id: string;
  label: { uk: string; nl: string };
  status: 'ok' | 'waarschuwing' | 'fout';
  punten: number;
  maxPunten: number;
  advies: { uk: string; nl: string };
  autoFixBeschikbaar: boolean;
}

export interface SeoBlogBericht {
  id: string;
  siteId?: string;
  slug: string;
  titel: string;
  samenvatting: string;
  inhoudHtml?: string;
  omslagUrl?: string;
  auteurNaam?: string;
  categorie?: string;
  tags?: string[];
  status?: 'concept' | 'gepubliceerd';
  leestijdMin?: number;
  gepubliceerdOp?: string | null;
}

/** Обчислює загальну оцінку SEO сторінки у відсотках (0..100%) та список перевірок. */
export function berekenSeoScorePercentage(
  doc: SiteDocument,
  pagina: SitePagina,
): { scorePct: number; checks: SeoCheckItem[] } {
  const { koppen, afbeeldingen } = verzamelTekstenEnElementen(pagina);
  const paginaSeoExtra = (pagina.seoUitgebreid ?? pagina.seo) as Partial<SeoUitgebreid>;
  const checks: SeoCheckItem[] = [];

  const titel = SCHOON_TEKST(pagina.seo.titel || pagina.titel || '', 200);
  const titelOk = titel.length >= 30 && titel.length <= 60;
  checks.push({
    id: 'seo-titel',
    label: { uk: 'SEO-заголовок (30–60 символів)', nl: 'SEO-titel (30–60 tekens)' },
    status: titelOk ? 'ok' : titel.length >= 10 ? 'waarschuwing' : 'fout',
    punten: titelOk ? 20 : titel.length >= 10 ? 8 : 0,
    maxPunten: 20,
    advies: titelOk
      ? { uk: `Оптимальна довжина (${titel.length} симв.).`, nl: `Optimale lengte (${titel.length} tekens).` }
      : { uk: `Зараз ${titel.length} симв. (рекомендовано 30–60).`, nl: `Nu ${titel.length} tekens (aanbevolen 30–60).` },
    autoFixBeschikbaar: !titelOk,
  });

  const beschr = SCHOON_TEKST(pagina.seo.beschrijving || '', 320);
  const beschrOk = beschr.length >= 90 && beschr.length <= 160;
  checks.push({
    id: 'seo-beschrijving',
    label: { uk: 'Мета-опис (90–160 символів)', nl: 'Meta-omschrijving (90–160 tekens)' },
    status: beschrOk ? 'ok' : beschr.length >= 30 ? 'waarschuwing' : 'fout',
    punten: beschrOk ? 20 : beschr.length >= 30 ? 8 : 0,
    maxPunten: 20,
    advies: beschrOk
      ? { uk: `Оптимальна довжина (${beschr.length} симв.).`, nl: `Optimale lengte (${beschr.length} tekens).` }
      : { uk: `Зараз ${beschr.length} симв. (рекомендовано 90–160).`, nl: `Nu ${beschr.length} tekens (aanbevolen 90–160).` },
    autoFixBeschikbaar: !beschrOk,
  });

  const h1Aantal = koppen.filter((k) => (k.el.niveau ?? 2) === 1).length;
  const h1Ok = h1Aantal === 1;
  checks.push({
    id: 'seo-h1',
    label: { uk: 'Один головний заголовок H1', nl: 'Eén hoofdkop H1' },
    status: h1Ok ? 'ok' : h1Aantal > 1 ? 'waarschuwing' : 'fout',
    punten: h1Ok ? 15 : h1Aantal > 1 ? 6 : 0,
    maxPunten: 15,
    advies: h1Ok
      ? { uk: 'На сторінці є рівно один H1.', nl: 'De pagina heeft precies één H1.' }
      : { uk: `Знайдено H1: ${h1Aantal}. Має бути 1.`, nl: `Aantal H1 gevonden: ${h1Aantal}. Moet 1 zijn.` },
    autoFixBeschikbaar: !h1Ok && koppen.length > 0,
  });

  let structuurOk = true;
  let vorigNiv = 0;
  for (const { el } of koppen) {
    const niv = el.niveau ?? 2;
    if (vorigNiv > 0 && niv > vorigNiv + 1) {
      structuurOk = false;
      break;
    }
    vorigNiv = niv;
  }
  checks.push({
    id: 'seo-kop-hierarchie',
    label: { uk: 'Ієрархія заголовків H1–H6', nl: 'Kophiërarchie H1–H6' },
    status: structuurOk ? 'ok' : 'waarschuwing',
    punten: structuurOk ? 10 : 4,
    maxPunten: 10,
    advies: structuurOk
      ? { uk: 'Рівні заголовків не пропускаються.', nl: 'Geen overgeslagen kopniveaus.' }
      : { uk: 'Виявлено пропуск рівня заголовків.', nl: 'Er is een kopniveau overgeslagen.' },
    autoFixBeschikbaar: !structuurOk,
  });

  const zonderAlt = afbeeldingen.filter(({ el }) => !el.alt || !el.alt.trim()).length;
  const altOk = zonderAlt === 0;
  checks.push({
    id: 'seo-alt',
    label: { uk: 'Alt-тексти зображень', nl: 'Alt-teksten van afbeeldingen' },
    status: altOk ? 'ok' : zonderAlt <= 2 ? 'waarschuwing' : 'fout',
    punten: altOk ? 15 : Math.max(0, 15 - zonderAlt * 5),
    maxPunten: 15,
    advies: altOk
      ? { uk: 'Усі зображення мають опис alt.', nl: 'Alle afbeeldingen hebben een alt-tekst.' }
      : { uk: `${zonderAlt} зображ. без alt-тексту.`, nl: `${zonderAlt} afbeelding(en) zonder alt-tekst.` },
    autoFixBeschikbaar: !altOk,
  });

  const ogImg = veiligeAfbeeldingSrc(paginaSeoExtra.ogImage || '');
  const schemaOk = Boolean(paginaSeoExtra.schemaSoort);
  const ogScore = (ogImg ? 5 : 0) + (schemaOk ? 5 : 2);
  checks.push({
    id: 'seo-og-schema',
    label: { uk: 'OpenGraph та Schema.org JSON-LD', nl: 'OpenGraph en Schema.org JSON-LD' },
    status: ogImg && schemaOk ? 'ok' : 'waarschuwing',
    punten: ogScore,
    maxPunten: 10,
    advies: ogImg && schemaOk
      ? { uk: 'Прев’ю соцмереж і JSON-LD налаштовано.', nl: 'Sociaal voorbeeld en JSON-LD zijn ingesteld.' }
      : { uk: 'Додайте og:image та оберіть тип Schema.org.', nl: 'Voeg een og:image toe en kies een Schema.org-type.' },
    autoFixBeschikbaar: false,
  });

  const indexeerbaar = pagina.seo.noIndex !== true && Boolean(doc.site.slug);
  checks.push({
    id: 'seo-indexatie',
    label: { uk: 'Індексація та канонічний URL', nl: 'Indexatie en canonieke URL' },
    status: indexeerbaar ? 'ok' : 'waarschuwing',
    punten: indexeerbaar ? 10 : 3,
    maxPunten: 10,
    advies: indexeerbaar
      ? { uk: 'Сторінка відкрита для пошукової індексації.', nl: 'De pagina staat open voor zoekindexatie.' }
      : { uk: 'Увімкнено noindex — сторінка прихована від пошуку.', nl: 'noindex staat aan — pagina is verborgen voor zoekmachines.' },
    autoFixBeschikbaar: false,
  });

  const totaal = checks.reduce((acc, c) => acc + c.punten, 0);
  const max = checks.reduce((acc, c) => acc + c.maxPunten, 0);
  const scorePct = max > 0 ? Math.max(0, Math.min(100, Math.round((totaal / max) * 100))) : 100;
  return { scorePct, checks };
}

function schoneBasisUrl(raw: string): string {
  const s = SCHOON_TEKST(raw, 500).replace(/\/+$/, '');
  if (/^https?:\/\//i.test(s)) return s;
  return 'https://tarasevych.com';
}

export function genereerPaginasSitemapXml(doc: SiteDocument, basisUrl: string): string {
  const base = schoneBasisUrl(basisUrl);
  const urls = doc.paginas
    .filter((p) => !p.seo.noIndex && !p.is404)
    .map((p) => {
      const pad = p.pad === '/' ? '' : (p.pad.startsWith('/') ? p.pad : `/${p.pad}`);
      return `  <url><loc>${escHtml(`${base}${pad}` || base)}</loc><changefreq>weekly</changefreq><priority>${p.isHome ? '1.0' : '0.8'}</priority></url>`;
    });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;
}

export function genereerBlogSitemapXml(
  _doc: SiteDocument,
  basisUrl: string,
  posts: readonly SeoBlogBericht[] = [],
): string {
  const base = schoneBasisUrl(basisUrl);
  const urls = posts
    .filter((p) => !p.status || p.status === 'gepubliceerd')
    .map((p) => {
      const slug = SCHOON_TEKST(p.slug, 120).replace(/^\/+|\/+$/g, '');
      const lastmod = p.gepubliceerdOp ? `<lastmod>${escHtml(String(p.gepubliceerdOp).slice(0, 10))}</lastmod>` : '';
      return `  <url><loc>${escHtml(`${base}/post/${slug}`)}</loc>${lastmod}<changefreq>weekly</changefreq><priority>0.7</priority></url>`;
    });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;
}

export function genereerSitemapIndexXml(
  _doc: SiteDocument,
  basisUrl: string,
  posts: readonly SeoBlogBericht[] = [],
): string {
  const base = schoneBasisUrl(basisUrl);
  const items = [
    `  <sitemap><loc>${escHtml(`${base}/sitemap-paginas.xml`)}</loc></sitemap>`,
  ];
  const pubPosts = posts.filter((p) => !p.status || p.status === 'gepubliceerd');
  if (pubPosts.length > 0) {
    items.push(`  <sitemap><loc>${escHtml(`${base}/sitemap-blog.xml`)}</loc></sitemap>`);
  }
  return `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${items.join('\n')}\n</sitemapindex>\n`;
}

export function genereerRobotsTxt(doc: SiteDocument, basisUrl: string): string {
  const base = schoneBasisUrl(basisUrl);
  const home = doc.paginas.find((p) => p.isHome) || doc.paginas[0];
  const aangepast = home?.seoUitgebreid?.robotsTxtRegels;
  const regels = typeof aangepast === 'string' && aangepast.trim()
    ? aangepast.replace(/\r/g, '').trim()
    : 'User-agent: *\nAllow: /';
  const metSitemap = /sitemap:/i.test(regels)
    ? regels
    : `${regels}\nSitemap: ${base}/sitemap_index.xml\nSitemap: ${base}/sitemap.xml`;
  return `${metSitemap}\n`;
}

export function genereerLlmsTxt(
  doc: SiteDocument,
  basisUrl: string,
  posts: readonly SeoBlogBericht[] = [],
): string {
  const base = schoneBasisUrl(basisUrl);
  const titel = SCHOON_TEKST(doc.site.titel, 140);
  const beschr = SCHOON_TEKST(doc.site.beschrijving || titel, 400);
  const regels: string[] = [
    `# ${titel}`,
    '',
    `> ${beschr}`,
    '',
    '## Pagina’s / Сторінки',
    ...doc.paginas
      .filter((p) => !p.seo.noIndex && !p.is404)
      .map((p) => {
        const pad = p.pad === '/' ? '' : p.pad;
        const pDesc = SCHOON_TEKST(p.seo.beschrijving || p.titel, 160);
        return `- [${SCHOON_TEKST(p.titel, 80)}](${base}${pad}): ${pDesc}`;
      }),
  ];
  const pubPosts = posts.filter((p) => !p.status || p.status === 'gepubliceerd');
  if (pubPosts.length > 0) {
    regels.push('', '## Blog / Блог');
    for (const post of pubPosts.slice(0, 50)) {
      const slug = SCHOON_TEKST(post.slug, 120).replace(/^\/+|\/+$/g, '');
      regels.push(`- [${SCHOON_TEKST(post.titel, 100)}](${base}/post/${slug}): ${SCHOON_TEKST(post.samenvatting, 180)}`);
    }
  }
  regels.push('', '## AI & Machine Discovery', `- WebMCP Manifest: ${base}/.well-known/site-mcp.json`, `- Agent Skill: ${base}/SKILL.md`, `- Sitemap Index: ${base}/sitemap_index.xml`);
  return `${regels.join('\n')}\n`;
}

export function genereerSiteSkillMd(doc: SiteDocument, basisUrl: string, mcpBasisUrl?: string): string {
  const base = schoneBasisUrl(basisUrl);
  const mcpBase = mcpBasisUrl ? schoneBasisUrl(mcpBasisUrl) : base;
  const veiligeNaam = SCHOON_TEKST(doc.site.slug || 'site', 60).replace(/[^a-z0-9-]/gi, '-').toLowerCase();
  const titel = SCHOON_TEKST(doc.site.titel, 120);
  const beschr = SCHOON_TEKST(doc.site.beschrijving || titel, 240);
  return [
    '---',
    `name: site-${veiligeNaam}`,
    `description: ${JSON.stringify(beschr)}`,
    `homepage: ${JSON.stringify(base)}`,
    '---',
    '',
    `# ${titel}`,
    '',
    beschr,
    '',
    '## Publieke eindpunten / Публічні точки доступу',
    `- WebMCP JSON: \`${base}/.well-known/site-mcp.json\``,
    `- MCP RPC: \`${mcpBase}/api/vitrine/mcp/${veiligeNaam}\``,
    `- LLMs index: \`${base}/llms.txt\``,
    `- Sitemap index: \`${base}/sitemap_index.xml\``,
    `- RSS feed: \`${base}/rss.xml\``,
    '',
    '## Pagina’s / Сторінки',
    ...doc.paginas
      .filter((p) => !p.is404 && !p.seo.noIndex)
      .map((p) => `- \`${p.pad}\` — ${SCHOON_TEKST(p.titel, 80)}`),
    '',
  ].join('\n');
}

export function genereerWebMcpManifest(doc: SiteDocument, basisUrl: string, mcpBasisUrl?: string): Record<string, unknown> {
  const base = schoneBasisUrl(basisUrl);
  const mcpBase = mcpBasisUrl ? schoneBasisUrl(mcpBasisUrl) : base;
  const slug = SCHOON_TEKST(doc.site.slug, 64);
  return {
    schema: 'https://modelcontextprotocol.io/site-mcp/v1',
    site: {
      id: doc.site.id,
      slug,
      titel: SCHOON_TEKST(doc.site.titel, 140),
      beschrijving: SCHOON_TEKST(doc.site.beschrijving, 320),
      taal: doc.site.taal,
      url: base,
    },
    endpoints: {
      mcp: `${mcpBase}/api/vitrine/mcp/${slug}`,
      llmsTxt: `${base}/llms.txt`,
      skillMd: `${base}/SKILL.md`,
      sitemapIndex: `${base}/sitemap_index.xml`,
    },
    paginas: doc.paginas
      .filter((p) => !p.is404 && !p.seo.noIndex)
      .map((p) => ({
        pad: p.pad,
        titel: SCHOON_TEKST(p.titel, 100),
        beschrijving: SCHOON_TEKST(p.seo.beschrijving, 240),
      })),
    tools: [
      {
        name: 'site_paginas_lijst',
        description: 'Повертає перелік опублікованих сторінок сайту / Geeft gepubliceerde pagina’s terug.',
        inputSchema: { type: 'object', properties: {} },
      },
      {
        name: 'site_pagina_lezen',
        description: 'Читає текстовий вміст сторінки за шляхом / Leest tekstinhoud van een pagina op pad.',
        inputSchema: { type: 'object', properties: { pad: { type: 'string' } }, required: ['pad'] },
      },
      {
        name: 'site_zoeken',
        description: 'Шукає по сторінках і контенту сайту / Zoekt door pagina’s en inhoud.',
        inputSchema: { type: 'object', properties: { vraag: { type: 'string' } }, required: ['vraag'] },
      },
    ],
  };
}
