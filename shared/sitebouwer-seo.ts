// SITEBOUWER-001 (Етап 3) — SEO-рушій, OpenGraph/Twitter/JSON-LD, перенаправлення 301/302 (захист від петель і ланцюжків) та оптимізація «До / Після».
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
  actief: boolean;
  isPrefix?: boolean;
}

export interface AangepasteCodeSlots {
  head?: string;
  bodyStart?: string;
  bodyEnd?: string;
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

const isPrefixInvoer = (r: Partial<RedirectRegel>): boolean =>
  r.isPrefix === true || String(r.vanPad ?? '').trim().endsWith('/*');

function normaliseerPrefixVanPad(raw: unknown, isPrefix: boolean): { pad: string; basis: string } {
  const s = String(raw ?? '').replace(CONTROL_RE, '').trim().split('?')[0].split('#')[0];
  if (!s || !s.startsWith('/') || s.startsWith('//')) return { pad: '', basis: '' };
  const hadWildcard = s.endsWith('/*');
  const ruwBasis = hadWildcard ? (s.slice(0, -2) || '/') : s;
  const normBasis = normaliseerRedirectPad(ruwBasis);
  if (!normBasis) return { pad: '', basis: '' };
  if (isPrefix && normBasis === '/') {
    // Префікс «/*» на корінь заборонено, щоб уникнути самопетлі на всьому сайті
    return { pad: '', basis: '' };
  }
  const pad = isPrefix && hadWildcard ? `${normBasis}/*` : normBasis;
  return { pad, basis: normBasis };
}

function normaliseerRedirectDoel(raw: unknown): string {
  const s = String(raw ?? '').replace(CONTROL_RE, '').trim();
  if (!s) return '';
  const hadWildcard = s.endsWith('/*');
  const kern = hadWildcard ? (s.slice(0, -2) || '/') : s;
  if (kern.startsWith('/') && !kern.startsWith('//')) {
    const norm = normaliseerRedirectPad(kern);
    if (!norm) return '';
    return hadWildcard ? `${norm === '/' ? '' : norm}/*` : norm;
  }
  if (/^https?:\/\//i.test(kern)) {
    const veilig = veiligeHref(kern);
    if (veilig === '#') return '';
    return hadWildcard ? `${veilig.replace(/\/+$/, '')}/*` : veilig;
  }
  return '';
}

const stripWildcard = (s: string): string => (s.endsWith('/*') ? (s.slice(0, -2) || '/') : s);

function losVolgendDoelOp(
  pad: string,
  exacteKaart: Map<string, { doel: string; isPrefix: boolean }>,
  prefixLijst: Array<{ basis: string; doelBasis: string; rawDoel: string }>,
): string | null {
  const exact = exacteKaart.get(pad);
  if (exact) return exact.doel;
  for (const p of prefixLijst) {
    if (pad === p.basis || pad.startsWith(`${p.basis}/`)) {
      const staart = pad.slice(p.basis.length);
      if (p.doelBasis.startsWith('/')) {
        return p.doelBasis === '/' ? (staart || '/') : `${p.doelBasis}${staart}`;
      }
      return `${p.doelBasis.replace(/\/+$/, '')}${staart}`;
    }
  }
  return null;
}

function vindLusOfKeten(
  kandidaat: RedirectRegel,
  bestaande: readonly RedirectRegel[],
): { soort: 'ok' } | { soort: 'lus' | 'keten' | 'dubbel'; eindDoel?: string } {
  const kandBasis = stripWildcard(kandidaat.vanPad);
  const kandDoelBasis = stripWildcard(kandidaat.naarPad);
  const kandPrefix = Boolean(kandidaat.isPrefix || kandidaat.vanPad.endsWith('/*'));
  const anderen = bestaande.filter((r) => r.id !== kandidaat.id && r.actief);

  if (anderen.some((r) => stripWildcard(normaliseerPrefixVanPad(r.vanPad, isPrefixInvoer(r)).basis) === kandBasis && isPrefixInvoer(r) === kandPrefix)) {
    return { soort: 'dubbel' };
  }
  if (!kandidaat.actief) return { soort: 'ok' };

  const exacteKaart = new Map<string, { doel: string; isPrefix: boolean }>();
  const prefixLijst: Array<{ basis: string; doelBasis: string; rawDoel: string }> = [];

  const registreer = (van: string, naar: string, pref: boolean) => {
    const basis = stripWildcard(van);
    const doelBasis = stripWildcard(naar);
    if (pref) {
      prefixLijst.push({ basis, doelBasis, rawDoel: naar });
    } else {
      exacteKaart.set(basis, { doel: doelBasis, isPrefix: false });
    }
  };

  for (const r of anderen) {
    const pref = isPrefixInvoer(r);
    const vp = normaliseerPrefixVanPad(r.vanPad, pref);
    const np = normaliseerRedirectDoel(r.naarPad);
    if (vp.basis && np) registreer(vp.basis, np, pref);
  }
  registreer(kandBasis, kandidaat.naarPad, kandPrefix);
  prefixLijst.sort((a, b) => b.basis.length - a.basis.length);

  // Перевірка на цикл і ланцюжок від kandBasis (або тестового підшляху для префікса)
  const startTestPad = kandPrefix ? `${kandBasis}/test-item` : kandBasis;
  const bezocht = new Set<string>([kandBasis, startTestPad]);
  let cur = kandPrefix && kandDoelBasis.startsWith('/')
    ? (kandDoelBasis === '/' ? '/test-item' : `${kandDoelBasis}/test-item`)
    : kandDoelBasis;
  let stappen = 0;

  while (cur.startsWith('/') && stappen < 20) {
    if (bezocht.has(cur) || (kandPrefix && (cur === kandBasis || cur.startsWith(`${kandBasis}/`)))) {
      return { soort: 'lus' };
    }
    const volgende = losVolgendDoelOp(cur, exacteKaart, prefixLijst);
    if (!volgende) break;
    bezocht.add(cur);
    cur = volgende;
    stappen += 1;
    if (bezocht.has(cur) || (kandPrefix && (cur === kandBasis || cur.startsWith(`${kandBasis}/`)))) {
      return { soort: 'lus' };
    }
  }
  if (stappen > 0) {
    return { soort: 'keten', eindDoel: cur };
  }
  // Перевірка, чи інше правило веде на kandBasis (або в межі префікса kandBasis/*)
  if (
    anderen.some((r) => {
      const doelBasis = stripWildcard(normaliseerRedirectDoel(r.naarPad));
      return doelBasis === kandBasis || (kandPrefix && doelBasis.startsWith(`${kandBasis}/`));
    })
  ) {
    return { soort: 'keten', eindDoel: kandidaat.vanPad };
  }
  return { soort: 'ok' };
}

/** Перевіряє правило перенаправлення (точне або групове префіксне `/*`) та блокує самопетлі, цикли й ланцюжки. */
export function valideerRedirectRegel(
  invoer: Partial<RedirectRegel>,
  bestaande: readonly RedirectRegel[] = [],
): RedirectValidatieUitkomst {
  const isPrefix = isPrefixInvoer(invoer);
  const vanParsed = normaliseerPrefixVanPad(invoer.vanPad, isPrefix);
  if (!vanParsed.pad || !vanParsed.basis || /\s/.test(vanParsed.pad)) {
    return {
      ok: false,
      code: 'REDIRECT_PAD_ONGELDIG',
      fout: {
        uk: isPrefix
          ? 'Префіксний шлях має починатися з «/» і містити щонайменше один сегмент (напр. /staryj-blog/*).'
          : 'Вихідний шлях має починатися з «/» і не містити пробілів.',
        nl: isPrefix
          ? 'Een prefixpad moet beginnen met «/» en minstens één segment bevatten (bijv. /oud-blog/*).'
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
  const naarBasis = stripWildcard(naarPad);
  if (
    vanParsed.basis === naarBasis
    || (isPrefix && naarBasis.startsWith(`${vanParsed.basis}/`))
  ) {
    return {
      ok: false,
      code: 'REDIRECT_ZELFLUS',
      fout: {
        uk: 'Вихідний і цільовий шляхи збігаються або вкладаються один в одного (самопетля заборонена).',
        nl: 'Bron- en doelpad zijn gelijk of overlappen elkaar (zelflus is niet toegestaan).',
      },
    };
  }
  const statusCode: 301 | 302 = invoer.statusCode === 302 ? 302 : 301;
  const regel: RedirectRegel = {
    id: typeof invoer.id === 'string' && invoer.id.trim() ? invoer.id.trim() : maakId('rdr'),
    vanPad: vanParsed.pad,
    naarPad,
    statusCode,
    taalCode: typeof invoer.taalCode === 'string' ? SCHOON_TEKST(invoer.taalCode, 16).replace(/[^a-zA-Z0-9-]/g, '') : '',
    actief: invoer.actief !== false,
    ...(isPrefix ? { isPrefix: true } : {}),
  };

  const chk = vindLusOfKeten(regel, bestaande);
  if (chk.soort === 'dubbel') {
    return {
      ok: false,
      code: 'REDIRECT_DUBBEL_PAD',
      fout: {
        uk: `Для шляху «${vanParsed.pad}» уже існує активне перенаправлення.`,
        nl: `Voor het pad «${vanParsed.pad}» bestaat al een actieve omleiding.`,
      },
    };
  }
  if (chk.soort === 'lus') {
    return {
      ok: false,
      code: 'REDIRECT_LUS',
      fout: {
        uk: `Виявлено циклічне перенаправлення (петля через «${vanParsed.pad}»).`,
        nl: `Cyclische omleiding gedetecteerd (lus via «${vanParsed.pad}»).`,
      },
    };
  }
  if (chk.soort === 'keten') {
    return {
      ok: false,
      code: 'REDIRECT_KETEN',
      fout: {
        uk: `Ланцюжок перенаправлень через «${vanParsed.pad}» → «${naarPad}» погіршує SEO. Вкажіть кінцевий шлях напряму.`,
        nl: `Omleidingsketen via «${vanParsed.pad}» → «${naarPad}» schaadt SEO. Verwijs direct naar het einddoel.`,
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

  // Режим випрямлення ланцюжка A -> B + B -> C => A -> C (для точних і префіксних правил)
  const isPrefix = isPrefixInvoer(nieuw);
  const vanParsed = normaliseerPrefixVanPad(nieuw.vanPad, isPrefix);
  let naarPad = normaliseerRedirectDoel(nieuw.naarPad);
  const statusCode: 301 | 302 = nieuw.statusCode === 302 ? 302 : 301;
  const id = typeof nieuw.id === 'string' && nieuw.id.trim() ? nieuw.id.trim() : maakId('rdr');
  const anderen = bestaande.filter((r) => r.id !== id);
  const kaart = new Map<string, string>();
  for (const r of anderen) {
    if (r.actief) {
      const rp = normaliseerPrefixVanPad(r.vanPad, isPrefixInvoer(r));
      const rd = normaliseerRedirectDoel(r.naarPad);
      if (rp.basis && rd) kaart.set(rp.basis, rd);
    }
  }
  const bezocht = new Set<string>([vanParsed.basis]);
  while (stripWildcard(naarPad).startsWith('/') && kaart.has(stripWildcard(naarPad))) {
    const doelBasis = stripWildcard(naarPad);
    if (bezocht.has(doelBasis)) {
      return {
        ok: false,
        code: 'REDIRECT_LUS',
        fout: {
          uk: `Виявлено цикл перенаправлень для «${vanParsed.pad}».`,
          nl: `Omleidingslus gedetecteerd voor «${vanParsed.pad}».`,
        },
      };
    }
    bezocht.add(doelBasis);
    const volgende = kaart.get(doelBasis) || naarPad;
    naarPad = isPrefix && !volgende.endsWith('/*') && nieuw.naarPad?.trim().endsWith('/*')
      ? `${stripWildcard(volgende)}/*`
      : volgende;
  }
  if (vanParsed.basis === stripWildcard(naarPad)) {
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
    vanPad: vanParsed.pad,
    naarPad,
    statusCode,
    taalCode: typeof nieuw.taalCode === 'string' ? SCHOON_TEKST(nieuw.taalCode, 16).replace(/[^a-zA-Z0-9-]/g, '') : '',
    actief: nieuw.actief !== false,
    ...(isPrefix ? { isPrefix: true } : {}),
  };
  const bijgewerkt = anderen.map((r) =>
    r.actief && stripWildcard(normaliseerRedirectDoel(r.naarPad)) === vanParsed.basis
      ? { ...r, naarPad }
      : r,
  );
  return { ok: true, regels: [...bijgewerkt, platRegel], regel: platRegel, ketenAfgeplat: true };
}

/** Шукає активне перенаправлення (спочатку точне, потім найдовше префіксне `/*`) для вхідного шляху. */
export function zoekRedirectVoorPad(redirects: readonly RedirectRegel[], pad: string): RedirectRegel | null {
  const norm = normaliseerRedirectPad(pad);
  if (!norm) return null;

  // 1. Точний збіг має вищий пріоритет
  for (const r of redirects) {
    if (!r.actief || isPrefixInvoer(r)) continue;
    if (normaliseerRedirectPad(r.vanPad) === norm) {
      return r;
    }
  }

  // 2. Префіксне зіставлення (сортуємо за спаданням довжини префікса)
  const prefixRegels = redirects
    .filter((r) => r.actief && isPrefixInvoer(r))
    .map((r) => ({
      regel: r,
      parsed: normaliseerPrefixVanPad(r.vanPad, true),
    }))
    .filter((x) => Boolean(x.parsed.basis))
    .sort((a, b) => b.parsed.basis.length - a.parsed.basis.length);

  for (const { regel, parsed } of prefixRegels) {
    if (norm === parsed.basis || norm.startsWith(`${parsed.basis}/`)) {
      const staart = norm.slice(parsed.basis.length);
      const ruwDoel = normaliseerRedirectDoel(regel.naarPad);
      if (!ruwDoel) continue;
      const doelBasis = stripWildcard(ruwDoel);
      const berekend = doelBasis === '/' && staart
        ? staart
        : `${doelBasis.replace(/\/+$/, '')}${staart}` || '/';
      return {
        ...regel,
        naarPad: berekend,
      };
    }
  }

  return null;
}

// ---------------------------------------------------------------------------
// Санітизовані слоти власного коду (`head`, `bodyStart`, `bodyEnd`) без платних заглушок
// ---------------------------------------------------------------------------

function schoonCssInSlot(cssRaw: string): string {
  return cssRaw
    .replace(/<\/style/gi, '')
    .replace(/@import\b[^;]*;?/gi, '')
    .replace(/expression\s*\([^)]*\)/gi, '')
    .replace(/javascript\s*:/gi, '')
    .replace(/!important/gi, '')
    .trim();
}

/** Очищує користувацький слот коду (`head` / `bodyStart` / `bodyEnd`) від XSS без жодних тарифних блоків. */
export function sanitiseerAangepasteCodeSlot(
  raw: unknown,
  plaats: 'head' | 'bodyStart' | 'bodyEnd',
): { html: string; waarschuwingen: string[] } {
  const waarschuwingen: string[] = [];
  let s = String(raw ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').slice(0, 24_000);
  if (!s.trim()) return { html: '', waarschuwingen };

  // Зберігаємо валідний JSON-LD лише у head
  const jsonLdBlokken: string[] = [];
  if (plaats === 'head') {
    s = s.replace(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi, (_hele, attrs: string, inhoud: string) => {
      if (/type\s*=\s*["']application\/ld\+json["']/i.test(attrs)) {
        try {
          const parsed = JSON.parse(inhoud.trim());
          jsonLdBlokken.push(`<script type="application/ld+json">${veiligJsonLd(parsed)}</script>`);
        } catch {
          waarschuwingen.push('INVALID_JSON_LD');
        }
      } else {
        waarschuwingen.push('STRIPPED_SCRIPT');
      }
      return '';
    });
  } else if (/<script\b/i.test(s)) {
    waarschuwingen.push('STRIPPED_SCRIPT');
    s = s.replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, '');
  }

  s = s.replace(/<script\b[^>]*\/?>/gi, () => {
    waarschuwingen.push('STRIPPED_SCRIPT');
    return '';
  });

  if (/<\s*(iframe|object|embed|applet|base|form|input|button|textarea|select|template|svg)\b/i.test(s)) {
    waarschuwingen.push('STRIPPED_UNSAFE_TAG');
    s = s.replace(/<\s*(iframe|object|embed|applet|base|form|textarea|select|template|svg)\b[^>]*>[\s\S]*?<\/\s*\1\s*>/gi, '');
    s = s.replace(/<\s*\/?\s*(iframe|object|embed|applet|base|form|input|button|textarea|select|template|svg)\b[^>]*\/?>/gi, '');
  }

  if (/<\s*meta\b[^>]*\bhttp-equiv\s*=/i.test(s)) {
    waarschuwingen.push('STRIPPED_HTTP_EQUIV');
    s = s.replace(/<\s*meta\b[^>]*\bhttp-equiv\s*=[^>]*\/?>/gi, '');
  }

  s = s.replace(/<\s*link\b([^>]*)\/?>/gi, (hele: string, attrs: string) => {
    const relMatch = /\brel\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(attrs);
    const rel = String(relMatch?.[1] ?? relMatch?.[2] ?? relMatch?.[3] ?? '').toLowerCase();
    const tokens = rel.split(/\s+/).filter(Boolean);
    const toegestaan = tokens.length > 0 && tokens.every((tk) => ['canonical', 'icon', 'shortcut', 'alternate', 'preconnect', 'dns-prefetch', 'apple-touch-icon'].includes(tk));
    if (!toegestaan) {
      waarschuwingen.push('STRIPPED_UNSAFE_LINK');
      return '';
    }
    return hele;
  });

  if (/(?:^|[\s"'/])on[a-z0-9_-]+\s*=/i.test(s)) {
    waarschuwingen.push('STRIPPED_EVENT_HANDLER');
    s = s.replace(/(^|[\s"'/])on[a-z0-9_-]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '$1');
  }

  if (/(?:^|[\s"'/])style\s*=/i.test(s)) {
    waarschuwingen.push('STRIPPED_INLINE_STYLE');
    s = s.replace(/(^|[\s"'/])style\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '$1');
  }

  s = s.replace(/<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi, (_m, cssInhoud: string) => {
    const schoon = schoonCssInSlot(cssInhoud);
    return schoon ? `<style>${schoon}</style>` : '';
  });

  s = s.replace(/(^|[\s"'/])(href|src)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi, (_m, pfx: string, attr: string, q1?: string, q2?: string, q3?: string) => {
    const val = (q1 ?? q2 ?? q3 ?? '').trim();
    if (attr.toLowerCase() === 'src') {
      const veilig = veiligeAfbeeldingSrc(val);
      if (!veilig) waarschuwingen.push('STRIPPED_SRC');
      return `${pfx}src="${escHtml(veilig)}"`;
    }
    const veilig = veiligeHref(val);
    if (val && veilig === '#' && !val.startsWith('#')) waarschuwingen.push('STRIPPED_HREF');
    return `${pfx}href="${escHtml(veilig)}"`;
  });

  const delen = [s.trim(), ...jsonLdBlokken].filter(Boolean);
  return { html: delen.join('\n'), waarschuwingen: [...new Set(waarschuwingen)] };
}

export function sanitiseerAangepasteCode(
  invoer?: AangepasteCodeSlots | null,
): { slots: Required<AangepasteCodeSlots>; waarschuwingen: string[] } {
  const head = sanitiseerAangepasteCodeSlot(invoer?.head ?? '', 'head');
  const bodyStart = sanitiseerAangepasteCodeSlot(invoer?.bodyStart ?? '', 'bodyStart');
  const bodyEnd = sanitiseerAangepasteCodeSlot(invoer?.bodyEnd ?? '', 'bodyEnd');
  return {
    slots: {
      head: head.html,
      bodyStart: bodyStart.html,
      bodyEnd: bodyEnd.html,
    },
    waarschuwingen: [...new Set([...head.waarschuwingen, ...bodyStart.waarschuwingen, ...bodyEnd.waarschuwingen])],
  };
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
