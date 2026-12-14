// SITEBOUWER-008 (Трек 5B: SB-VNEXT-48 .. SB-VNEXT-54) — маршрутизатор динамічних сторінок CMS,
// повноцінний рушій Блогу (RSS 2.0, Atom, BlogPosting JSON-LD, коментарі з модерацією)
// та безлімітні Форми v4 v2 (12-колонкова сітка, умовна логіка, стани доступності, тестовий режим Preview).
// Pure module (geen node:*, geen DOM, geen Array.at, geen String.replaceAll, geen vlaggen-import).
import { escHtml } from './sitebouwer-compiler';
import {
  filterEnSorteerCmsItems,
  normaliseerCmsSleutel,
  sanitiseerRijkTekst,
  valideerFormulierInzending,
  type CmsCollectie,
  type CmsItem,
  type FormulierInzending,
  type FormulierVeldV4,
  type SiteFormulierSchema,
} from './sitebouwer-cms';
import {
  isVeiligeKleur,
  maakId,
  veiligeAfbeeldingSrc,
  veiligeHref,
  type BouwerTaal,
  type SiteThemaTokens,
} from './sitebouwer-model';
import { veiligJsonLd } from './sitebouwer-seo';

// ---------------------------------------------------------------------------
// Допоміжні функції очищення й транслітерації (без node:* і без .replaceAll)
// ---------------------------------------------------------------------------
const CTRL_RE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;
const EMAIL_RE = /^[^\s@<>()[\]\\,;:"']+@[^\s@<>()[\]\\,;:"']+\.[^\s@<>()[\]\\,;:"']{2,}$/;
const XML_ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' };
const escXml = (s: unknown): string => String(s ?? '').replace(/[&<>"']/g, (c) => XML_ESC[c] || c);

const UK_SLUG_MAP: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'h', ґ: 'g', д: 'd', е: 'e', є: 'ye', ж: 'zh', з: 'z',
  и: 'y', і: 'i', ї: 'yi', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p',
  р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'shch',
  ь: '', ю: 'yu', я: 'ya', '’': '', "'": '',
};

function schoonTekst(raw: unknown, max = 320): string {
  return String(raw ?? '').replace(CTRL_RE, '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function stripTags(html: string): string {
  return String(html || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normaliseerBlogSlug(invoer: string, fallback = 'bericht'): string {
  const s = String(invoer || '')
    .toLowerCase()
    .replace(/[а-яґєії’']/g, (ch) => (ch in UK_SLUG_MAP ? UK_SLUG_MAP[ch] : ''))
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 180);
  return s || fallback;
}

// ---------------------------------------------------------------------------
// 1. Повноцінний двигун Блогу (SB-VNEXT-49)
// ---------------------------------------------------------------------------
export type BlogBerichtStatus = 'concept' | 'gepubliceerd';
export type BlogReactieStatus = 'in_afwachting' | 'goedgekeurd' | 'spam';

export const BLOG_CATEGORIE_LABELS: Readonly<Record<string, { uk: string; nl: string }>> = {
  algemeen: { uk: 'Загальне', nl: 'Algemeen' },
  gids: { uk: 'Посібник', nl: 'Gids' },
  nieuws: { uk: 'Новини', nl: 'Nieuws' },
  case: { uk: 'Кейс', nl: 'Case' },
  tips: { uk: 'Поради', nl: 'Tips' },
  betaling: { uk: 'Оплата', nl: 'Betaling' },
  levering: { uk: 'Доставка', nl: 'Levering' },
  support: { uk: 'Підтримка', nl: 'Support' },
};

/** Локалізує стандартні ключі категорій блогу (`algemeen`, `gids`, `nieuws`, `case`, `tips`) двома мовами. */
export function vertaalBlogCategorie(categorie: unknown, taal: BouwerTaal = 'uk'): string {
  const schoon = String(categorie ?? '').trim();
  if (!schoon) return '';
  const hit = BLOG_CATEGORIE_LABELS[schoon.toLowerCase()];
  return hit ? hit[taal] : schoon;
}

export interface BlogBericht {
  id: string;
  siteId: string;
  slug: string;
  titel: string;
  samenvatting: string;
  inhoudHtml: string;
  omslagMediaUrl: string;
  auteurNaam: string;
  categorie: string;
  tags: string[];
  leestijdMin: number;
  weergaven: number;
  likes: number;
  status: BlogBerichtStatus;
  gepubliceerdOp: string | null;
  versie: number;
  aangemaaktOp: string;
  bijgewerktOp: string;
}

export interface BlogReactie {
  id: string;
  siteId: string;
  berichtId: string;
  auteurNaam: string;
  auteurEmail: string;
  inhoud: string;
  status: BlogReactieStatus;
  aangemaaktOp: string;
}

/** Обчислює оцінку часу читання статті блогу в хвилинах (мінімум 1 хвилина). */
export function berekenLeestijdMinuten(inhoudHtml: string, woordenPerMinuut = 200): number {
  const tekst = stripTags(inhoudHtml);
  if (!tekst) return 1;
  const woorden = tekst.split(/\s+/).filter(Boolean).length;
  const tempo = Math.max(80, Math.min(500, Math.floor(woordenPerMinuut)));
  return Math.max(1, Math.ceil(woorden / tempo));
}

export function valideerEnNormaliseerBlogBericht(
  invoer: Partial<BlogBericht>,
): {
  ok: boolean;
  fouten: string[];
  genormaliseerd: {
    slug: string;
    titel: string;
    samenvatting: string;
    inhoudHtml: string;
    omslagMediaUrl: string;
    auteurNaam: string;
    categorie: string;
    tags: string[];
    leestijdMin: number;
    status: BlogBerichtStatus;
  };
} {
  const fouten: string[] = [];
  const titel = schoonTekst(invoer.titel, 240);
  if (!titel) fouten.push('BLOG_TITEL_ONTBREEKT');

  const slugBron = typeof invoer.slug === 'string' && invoer.slug.trim() ? invoer.slug : titel;
  const slug = normaliseerBlogSlug(slugBron, 'bericht');
  if (!slug || slug.length > 180) fouten.push('BLOG_SLUG_ONGELDIG');

  const inhoudHtml = sanitiseerRijkTekst(invoer.inhoudHtml ?? '');
  const samenvattingRuw = schoonTekst(invoer.samenvatting, 500);
  const samenvatting = samenvattingRuw || stripTags(inhoudHtml).slice(0, 220);

  const ruweOmslag = String(invoer.omslagMediaUrl ?? '').trim();
  let omslagMediaUrl = '';
  if (ruweOmslag) {
    const veilig = veiligeAfbeeldingSrc(ruweOmslag);
    if (!veilig) fouten.push('ONVEILIGE_OMSLAG_URL');
    else omslagMediaUrl = veilig;
  }

  const auteurNaam = schoonTekst(invoer.auteurNaam, 120);
  const categorie = schoonTekst(invoer.categorie, 80);
  const ruweTags = Array.isArray(invoer.tags)
    ? invoer.tags
    : typeof invoer.tags === 'string'
      ? String(invoer.tags).split(/[;,]/)
      : [];
  const tags = [...new Set(
    ruweTags
      .map((t) => schoonTekst(t, 64).replace(/[<>]/g, ''))
      .filter(Boolean),
  )];

  const berekendeLeestijd = berekenLeestijdMinuten(inhoudHtml);
  const leestijdMin = typeof invoer.leestijdMin === 'number' && Number.isFinite(invoer.leestijdMin) && invoer.leestijdMin >= 1
    ? Math.min(240, Math.round(invoer.leestijdMin))
    : berekendeLeestijd;

  const status: BlogBerichtStatus = invoer.status === 'gepubliceerd' ? 'gepubliceerd' : 'concept';

  return {
    ok: fouten.length === 0,
    fouten,
    genormaliseerd: {
      slug,
      titel,
      samenvatting,
      inhoudHtml,
      omslagMediaUrl,
      auteurNaam,
      categorie,
      tags,
      leestijdMin,
      status,
    },
  };
}

export function valideerBlogReactieInvoer(invoer: {
  auteurNaam?: unknown;
  auteurEmail?: unknown;
  inhoud?: unknown;
  __hp_website?: unknown;
  hp_field?: unknown;
}): {
  ok: boolean;
  isSpam: boolean;
  fouten: string[];
  genormaliseerd: { auteurNaam: string; auteurEmail: string; inhoud: string };
} {
  const hp1 = String(invoer.__hp_website ?? '').trim();
  const hp2 = String(invoer.hp_field ?? '').trim();
  if (hp1.length > 0 || hp2.length > 0) {
    return {
      ok: false,
      isSpam: true,
      fouten: ['HONEYPOT_GETRIGGERD'],
      genormaliseerd: { auteurNaam: '', auteurEmail: '', inhoud: '' },
    };
  }

  const fouten: string[] = [];
  const auteurNaam = schoonTekst(invoer.auteurNaam, 100).replace(/[<>]/g, '');
  if (auteurNaam.length < 2) fouten.push('REACTIE_AUTEUR_TE_KORT');

  const auteurEmail = String(invoer.auteurEmail ?? '').replace(CTRL_RE, '').trim().toLowerCase();
  if (auteurEmail && (!EMAIL_RE.test(auteurEmail) || auteurEmail.length > 254)) {
    fouten.push('REACTIE_EMAIL_ONGELDIG');
  }

  const inhoud = String(invoer.inhoud ?? '')
    .replace(CTRL_RE, '')
    .replace(/<[^>]+>/g, '')
    .trim()
    .slice(0, 3000);
  if (inhoud.length < 2) fouten.push('REACTIE_INHOUD_TE_KORT');

  return {
    ok: fouten.length === 0,
    isSpam: false,
    fouten,
    genormaliseerd: { auteurNaam, auteurEmail, inhoud },
  };
}

export function filterBlogBerichten(
  berichten: readonly BlogBericht[],
  opties: {
    alleenGepubliceerd?: boolean;
    categorie?: string;
    tag?: string;
    zoek?: string;
    pagina?: number;
    limiet?: number;
  } = {},
): { berichten: BlogBericht[]; totaal: number } {
  const alleenPub = opties.alleenGepubliceerd !== false;
  const cat = schoonTekst(opties.categorie, 80).toLowerCase();
  const tag = schoonTekst(opties.tag, 64).toLowerCase();
  const zoek = schoonTekst(opties.zoek, 120).toLowerCase();

  let lijst = berichten.filter((b) => {
    if (alleenPub && b.status !== 'gepubliceerd') return false;
    if (cat && b.categorie.toLowerCase() !== cat) return false;
    if (tag && !b.tags.some((t) => t.toLowerCase() === tag)) return false;
    if (zoek) {
      const tekst = `${b.titel} ${b.samenvatting} ${stripTags(b.inhoudHtml)} ${b.auteurNaam} ${b.categorie} ${b.tags.join(' ')}`.toLowerCase();
      if (!tekst.includes(zoek)) return false;
    }
    return true;
  });

  lijst = [...lijst].sort((a, b) => {
    const ad = a.gepubliceerdOp || a.aangemaaktOp;
    const bd = b.gepubliceerdOp || b.aangemaaktOp;
    return bd.localeCompare(ad);
  });

  const totaal = lijst.length;
  if (opties.limiet && opties.limiet > 0) {
    const pagina = Math.max(1, Math.floor(opties.pagina ?? 1));
    const start = (pagina - 1) * opties.limiet;
    lijst = lijst.slice(start, start + opties.limiet);
  }
  return { berichten: lijst, totaal };
}

export function bouwBlogPostingJsonLd(
  bericht: BlogBericht,
  opties: { siteTitel: string; siteUrl?: string; basisPad?: string; taal?: BouwerTaal } = { siteTitel: 'Site' },
): Record<string, unknown> {
  const basisUrl = String(opties.siteUrl || '').replace(/\/+$/, '');
  const basisPad = String(opties.basisPad || '').replace(/\/+$/, '');
  const berichtPad = `${basisPad}/bericht/${bericht.slug}`;
  const url = basisUrl ? `${basisUrl}${berichtPad}` : berichtPad;
  const gepubliceerd = bericht.gepubliceerdOp || bericht.aangemaaktOp;
  const gewijzigd = bericht.bijgewerktOp || gepubliceerd;

  return {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    headline: bericht.titel,
    description: bericht.samenvatting || stripTags(bericht.inhoudHtml).slice(0, 220),
    datePublished: gepubliceerd,
    dateModified: gewijzigd,
    inLanguage: opties.taal === 'nl' ? 'nl' : 'uk',
    timeRequired: `PT${Math.max(1, bericht.leestijdMin)}M`,
    ...(bericht.omslagMediaUrl ? { image: [bericht.omslagMediaUrl] } : {}),
    ...(bericht.categorie ? { articleSection: bericht.categorie } : {}),
    ...(bericht.tags.length > 0 ? { keywords: bericht.tags.join(', ') } : {}),
    author: {
      '@type': 'Person',
      name: bericht.auteurNaam || opties.siteTitel,
    },
    publisher: {
      '@type': 'Organization',
      name: opties.siteTitel,
    },
    mainEntityOfPage: {
      '@type': 'WebPage',
      '@id': url,
    },
    url,
  };
}

export function bouwBlogPostingJsonLdScript(
  bericht: BlogBericht,
  opties: { siteTitel: string; siteUrl?: string; basisPad?: string; taal?: BouwerTaal } = { siteTitel: 'Site' },
): string {
  return `<script type="application/ld+json">${veiligJsonLd(bouwBlogPostingJsonLd(bericht, opties))}</script>`;
}

/** Генерує валідну стрічку RSS 2.0 XML для опублікованих статей блогу. */
export function genereerBlogRssXml(opties: {
  siteTitel: string;
  siteBeschrijving?: string;
  siteUrl: string;
  basisPad?: string;
  taal?: BouwerTaal;
  berichten: readonly BlogBericht[];
}): string {
  const basisUrl = String(opties.siteUrl || 'https://example.com').replace(/\/+$/, '');
  const basisPad = String(opties.basisPad || '').replace(/\/+$/, '');
  const taalCode = opties.taal === 'nl' ? 'nl-NL' : 'uk-UA';
  const { berichten } = filterBlogBerichten(opties.berichten, { alleenGepubliceerd: true });
  const rssHref = `${basisUrl}${basisPad}/api/vitrine/blog/rss`;
  const blogHref = `${basisUrl}${basisPad}/blog`;

  const itemsXml = berichten
    .map((b) => {
      const link = `${basisUrl}${basisPad}/bericht/${encodeURIComponent(b.slug)}`;
      const datum = new Date(b.gepubliceerdOp || b.aangemaaktOp);
      const pubDate = Number.isNaN(datum.getTime()) ? new Date().toUTCString() : datum.toUTCString();
      const catXml = b.categorie ? `\n      <category>${escXml(b.categorie)}</category>` : '';
      const auteurXml = b.auteurNaam ? `\n      <author>${escXml(b.auteurNaam)}</author>` : '';
      return `    <item>
      <title>${escXml(b.titel)}</title>
      <link>${escXml(link)}</link>
      <guid isPermaLink="true">${escXml(link)}</guid>
      <pubDate>${escXml(pubDate)}</pubDate>${catXml}${auteurXml}
      <description>${escXml(b.samenvatting || stripTags(b.inhoudHtml).slice(0, 300))}</description>
    </item>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${escXml(opties.siteTitel)}</title>
    <link>${escXml(blogHref)}</link>
    <description>${escXml(opties.siteBeschrijving || opties.siteTitel)}</description>
    <language>${escXml(taalCode)}</language>
    <atom:link href="${escXml(rssHref)}" rel="self" type="application/rss+xml" />
${itemsXml}
  </channel>
</rss>
`;
}

/** Генерує валідну стрічку Atom 1.0 XML для опублікованих статей блогу. */
export function genereerBlogAtomXml(opties: {
  siteTitel: string;
  siteBeschrijving?: string;
  siteUrl: string;
  basisPad?: string;
  taal?: BouwerTaal;
  berichten: readonly BlogBericht[];
}): string {
  const basisUrl = String(opties.siteUrl || 'https://example.com').replace(/\/+$/, '');
  const basisPad = String(opties.basisPad || '').replace(/\/+$/, '');
  const { berichten } = filterBlogBerichten(opties.berichten, { alleenGepubliceerd: true });
  const bijgewerkt = berichten[0]?.bijgewerktOp || berichten[0]?.gepubliceerdOp || new Date().toISOString();
  const atomHref = `${basisUrl}${basisPad}/api/vitrine/blog/rss?formaat=atom`;
  const blogHref = `${basisUrl}${basisPad}/blog`;

  const entriesXml = berichten
    .map((b) => {
      const link = `${basisUrl}${basisPad}/bericht/${encodeURIComponent(b.slug)}`;
      const pubIso = b.gepubliceerdOp || b.aangemaaktOp;
      const updIso = b.bijgewerktOp || pubIso;
      const catXml = b.categorie ? `\n    <category term="${escXml(b.categorie)}" />` : '';
      return `  <entry>
    <id>${escXml(link)}</id>
    <title>${escXml(b.titel)}</title>
    <link href="${escXml(link)}" />
    <published>${escXml(pubIso)}</published>
    <updated>${escXml(updIso)}</updated>
    <author><name>${escXml(b.auteurNaam || opties.siteTitel)}</name></author>${catXml}
    <summary>${escXml(b.samenvatting || stripTags(b.inhoudHtml).slice(0, 300))}</summary>
    <content type="html">${escXml(sanitiseerRijkTekst(b.inhoudHtml))}</content>
  </entry>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <id>${escXml(blogHref)}</id>
  <title>${escXml(opties.siteTitel)}</title>
  <subtitle>${escXml(opties.siteBeschrijving || opties.siteTitel)}</subtitle>
  <updated>${escXml(bijgewerkt)}</updated>
  <link href="${escXml(atomHref)}" rel="self" type="application/atom+xml" />
  <link href="${escXml(blogHref)}" rel="alternate" type="text/html" />
${entriesXml}
</feed>
`;
}

export function renderBlogOverzichtHtml(
  berichten: readonly BlogBericht[],
  opties: {
    siteTitel?: string;
    basisPad?: string;
    taal?: BouwerTaal;
    thema?: SiteThemaTokens;
    categorie?: string;
    tag?: string;
    voorbeeldModus?: boolean;
  } = {},
): string {
  const taal = opties.taal ?? 'uk';
  const uk = taal === 'uk';
  const basisPad = String(opties.basisPad || '').replace(/\/+$/, '');
  const { berichten: gefilterd } = filterBlogBerichten(berichten, {
    alleenGepubliceerd: opties.voorbeeldModus !== true,
    categorie: opties.categorie,
    tag: opties.tag,
  });

  const titel = opties.siteTitel
    ? `${escHtml(opties.siteTitel)} — ${uk ? 'Блог' : 'Blog'}`
    : (uk ? 'Публікації блогу' : 'Blogartikelen');
  const accent = isVeiligeKleur(opties.thema?.primair) ? ` style="--sb-blog-pri:${escHtml(opties.thema!.primair)}"` : '';
  const rssLink = `${basisPad}/api/vitrine/blog/rss`;

  if (gefilterd.length === 0) {
    return `<section class="sb-blog-overzicht"${accent}><header class="sb-blog-kop"><h1>${titel}</h1><a class="sb-blog-rss" href="${escHtml(rssLink)}">RSS 2.0</a></header><p class="sb-blog-leeg">${escHtml(uk ? 'Поки що немає опублікованих статей.' : 'Nog geen gepubliceerde artikelen.')}</p></section>`;
  }

  const kaarten = gefilterd
    .map((b) => {
      const img = veiligeAfbeeldingSrc(b.omslagMediaUrl);
      const href = `${basisPad}/bericht/${encodeURIComponent(b.slug)}`;
      const datum = (b.gepubliceerdOp || b.aangemaaktOp).slice(0, 10);
      const tagsHtml = b.tags.length
        ? `<div class="sb-blog-tags">${b.tags.map((t) => `<span class="sb-blog-tag">${escHtml(t)}</span>`).join('')}</div>`
        : '';
  const catLabel = vertaalBlogCategorie(b.categorie, taal);
      return `<article class="sb-blog-kaart" data-bericht-id="${escHtml(b.id)}">
  ${img ? `<a href="${escHtml(href)}"><img class="sb-blog-omslag" src="${escHtml(img)}" alt="${escHtml(b.titel)}" loading="lazy" /></a>` : ''}
  <div class="sb-blog-meta">${catLabel ? `<span class="sb-blog-cat">${escHtml(catLabel)}</span>` : ''}<time datetime="${escHtml(datum)}">${escHtml(datum)}</time><span>${b.leestijdMin} ${uk ? 'хв читання' : 'min leestijd'}</span></div>
  <h2><a href="${escHtml(href)}">${escHtml(b.titel)}</a></h2>
  <p>${escHtml(b.samenvatting)}</p>
  ${tagsHtml}
  <div class="sb-blog-teller"><span>${uk ? 'Перегляди' : 'Weergaven'}: ${b.weergaven}</span><span>${uk ? 'Вподобання' : 'Waarderingen'}: ${b.likes}</span></div>
</article>`;
    })
    .join('\n');

  return `<section class="sb-blog-overzicht"${accent}>
  <header class="sb-blog-kop"><h1>${titel}</h1><a class="sb-blog-rss" href="${escHtml(rssLink)}">RSS 2.0</a></header>
  <div class="sb-blog-rooster">${kaarten}</div>
</section>`;
}

export function renderBlogBerichtHtml(
  bericht: BlogBericht,
  reacties: readonly BlogReactie[] = [],
  opties: {
    siteTitel?: string;
    siteUrl?: string;
    basisPad?: string;
    taal?: BouwerTaal;
    thema?: SiteThemaTokens;
    reactieActieUrl?: string;
    likeActieUrl?: string;
    voorbeeldModus?: boolean;
  } = {},
): string {
  const taal = opties.taal ?? 'uk';
  const uk = taal === 'uk';
  const basisPad = String(opties.basisPad || '').replace(/\/+$/, '');
  const img = veiligeAfbeeldingSrc(bericht.omslagMediaUrl);
  const datum = (bericht.gepubliceerdOp || bericht.aangemaaktOp).slice(0, 10);
  const goedgekeurde = reacties.filter((r) => r.berichtId === bericht.id && r.status === 'goedgekeurd');
  const reactieActie = veiligeHref(opties.reactieActieUrl || '/api/vitrine/blog/reactie');
  const likeActie = veiligeHref(opties.likeActieUrl || '/api/vitrine/blog/like');
  const accent = isVeiligeKleur(opties.thema?.primair) ? ` style="--sb-blog-pri:${escHtml(opties.thema!.primair)}"` : '';
  const terugHref = `${basisPad}/blog`;
  const jsonLdScript = bouwBlogPostingJsonLdScript(bericht, {
    siteTitel: opties.siteTitel || 'Site',
    siteUrl: opties.siteUrl,
    basisPad,
    taal,
  });

  const reactiesHtml = goedgekeurde.length
    ? goedgekeurde
        .map(
          (r) => `<li class="sb-blog-reactie-item"><strong>${escHtml(r.auteurNaam)}</strong> <time datetime="${escHtml(r.aangemaaktOp)}">${escHtml(r.aangemaaktOp.slice(0, 10))}</time><p>${escHtml(r.inhoud)}</p></li>`,
        )
        .join('')
    : `<li class="sb-blog-reactie-leeg">${escHtml(uk ? 'Поки що немає схвалених коментарів.' : 'Nog geen goedgekeurde reacties.')}</li>`;

  const tagsHtml = bericht.tags.length
    ? `<div class="sb-blog-tags">${bericht.tags.map((t) => `<span class="sb-blog-tag">${escHtml(t)}</span>`).join('')}</div>`
    : '';

  return `<article class="sb-blog-artikel" data-bericht-id="${escHtml(bericht.id)}"${accent}>
  ${jsonLdScript}
  <nav class="sb-blog-broodkruimels" aria-label="${escHtml(uk ? 'Навігація блогу' : 'Blognavigatie')}"><a href="${escHtml(terugHref)}">← ${escHtml(uk ? 'Усі публікації' : 'Alle artikelen')}</a></nav>
  <header class="sb-blog-artikel-kop">
    ${bericht.categorie ? `<span class="sb-blog-cat">${escHtml(vertaalBlogCategorie(bericht.categorie, taal))}</span>` : ''}
    <h1>${escHtml(bericht.titel)}</h1>
    <div class="sb-blog-meta">
      ${bericht.auteurNaam ? `<span>${escHtml(bericht.auteurNaam)}</span>` : ''}
      <time datetime="${escHtml(datum)}">${escHtml(datum)}</time>
      <span>${bericht.leestijdMin} ${uk ? 'хв читання' : 'min leestijd'}</span>
      <span>${uk ? 'Перегляди' : 'Weergaven'}: ${bericht.weergaven}</span>
    </div>
  </header>
  ${img ? `<img class="sb-blog-artikel-omslag" src="${escHtml(img)}" alt="${escHtml(bericht.titel)}" />` : ''}
  <div class="sb-blog-inhoud">${sanitiseerRijkTekst(bericht.inhoudHtml)}</div>
  ${tagsHtml}
  <form class="sb-blog-like-form" method="post" action="${escHtml(likeActie)}">
    <input type="hidden" name="berichtId" value="${escHtml(bericht.id)}" />
    <input type="hidden" name="berichtSlug" value="${escHtml(bericht.slug)}" />
    ${opties.voorbeeldModus ? '<input type="hidden" name="voorbeeldModus" value="true" />' : ''}
    <button type="submit" class="sb-blog-like-knop">♥ ${escHtml(uk ? 'Вподобати' : 'Waarderen')} (${bericht.likes})</button>
  </form>
  <section class="sb-blog-reacties" aria-live="polite">
    <h2>${escHtml(uk ? 'Коментарі' : 'Reacties')} (${goedgekeurde.length})</h2>
    <ul class="sb-blog-reacties-lijst">${reactiesHtml}</ul>
    <form class="sb-blog-reactie-form" method="post" action="${escHtml(reactieActie)}">
      <input type="hidden" name="berichtId" value="${escHtml(bericht.id)}" />
      <input type="hidden" name="berichtSlug" value="${escHtml(bericht.slug)}" />
      <div class="sb-hp-veld" aria-hidden="true" style="position:absolute;left:-9999px;width:1px;height:1px;overflow:hidden"><label>Website<input type="text" name="__hp_website" tabindex="-1" autocomplete="off" /></label></div>
      <label class="sb-form-veld"><span>${escHtml(uk ? 'Ваше ім’я *' : 'Uw naam *')}</span><input type="text" name="auteurNaam" required minlength="2" maxlength="100" /></label>
      <label class="sb-form-veld"><span>${escHtml(uk ? 'Ел. пошта (не публікується)' : 'E-mail (wordt niet getoond)')}</span><input type="email" name="auteurEmail" maxlength="254" /></label>
      <label class="sb-form-veld"><span>${escHtml(uk ? 'Коментар *' : 'Reactie *')}</span><textarea name="inhoud" rows="3" required minlength="2" maxlength="3000"></textarea></label>
      <button type="submit" class="sb-knop sb-form-submit">${escHtml(uk ? 'Надіслати на перевірку' : 'Plaatsen (na moderatie)')}</button>
    </form>
  </section>
</article>`;
}

// ---------------------------------------------------------------------------
// 2. Маршрутизатор динамічних сторінок CMS та Preview-підмаршрутів (SB-VNEXT-48, 50)
// ---------------------------------------------------------------------------
export interface DynamischeSeoMeta {
  titel: string;
  beschrijving: string;
  ogImage?: string;
  canonicalPad: string;
  jsonLd: Record<string, unknown>;
  metaHtml: string;
}

export interface DynamischeRouteResultaat {
  gevonden: true;
  soort: 'cms-overzicht' | 'cms-detail' | 'blog-overzicht' | 'blog-bericht';
  pad: string;
  voorbeeldModus: boolean;
  collectie?: CmsCollectie;
  item?: CmsItem;
  items?: CmsItem[];
  blogBericht?: BlogBericht;
  blogBerichten?: BlogBericht[];
  variabelen: Record<string, string>;
  seo: DynamischeSeoMeta;
  html: string;
}

export interface DynamischeRouteOpties {
  siteTitel?: string;
  siteUrl?: string;
  basisPad?: string;
  taal?: BouwerTaal;
  thema?: SiteThemaTokens;
  voorbeeldModus?: boolean;
  ingelogd?: boolean;
  isEigenaar?: boolean;
  blogBerichten?: readonly BlogBericht[];
  blogReacties?: readonly BlogReactie[];
  sjabloonTitel?: string;
  sjabloonBeschrijving?: string;
}

/** Нормалізує шлях без query/hash, подвійних слешів і завершальної косої риски (крім «/»). */
export function normaliseerDynamischPad(raw: unknown): string {
  const s = String(raw ?? '').replace(CTRL_RE, '').trim();
  if (!s) return '/';
  const zonderQuery = s.split('?')[0].split('#')[0];
  const metSlash = zonderQuery.startsWith('/') ? zonderQuery : `/${zonderQuery}`;
  if (metSlash.startsWith('//')) return '/';
  const collapsed = metSlash.replace(/\/{2,}/g, '/');
  if (collapsed === '/') return '/';
  return collapsed.replace(/\/+$/, '');
}

/** Видаляє префікс `/s/<siteSlug>` і `/preview` або `/voorvertoning` та повертає чистий внутрішній шлях сторінки. */
export function normaliseerPreviewSubpad(volledigPad: string, siteSlug?: string): string {
  let norm = normaliseerDynamischPad(volledigPad);
  if (siteSlug) {
    const schoonSlug = normaliseerBlogSlug(siteSlug, '');
    if (schoonSlug) {
      const prefix = `/s/${schoonSlug}`;
      if (norm === prefix) return '/';
      if (norm.startsWith(`${prefix}/`)) {
        norm = norm.slice(prefix.length) || '/';
      }
    }
  }
  const sMatch = /^\/s\/[a-z0-9-]+(\/.*)?$/i.exec(norm);
  if (sMatch) norm = sMatch[1] || '/';
  const previewMatch = /^\/(?:preview|voorvertoning)(\/.*)?$/i.exec(norm);
  if (previewMatch) norm = previewMatch[1] || '/';
  return norm;
}

/** Безпечно підставляє змінні `{{veld}}`, `{{item.veld}}`, `{{collectie.naam}}` у рядок шаблону або SEO. */
export function vulDynamischeTemplateVariabelen(
  sjabloon: string,
  variabelen: Record<string, unknown>,
  opties: { escapeHtml?: boolean } = {},
): string {
  const raw = String(sjabloon || '');
  return raw.replace(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g, (_m, sleutel: string) => {
    const direct = variabelen[sleutel];
    const kort = sleutel.startsWith('item.') ? variabelen[sleutel.slice(5)] : undefined;
    const w = direct !== undefined ? direct : kort;
    if (w === null || w === undefined) return '';
    const str = Array.isArray(w) ? w.join(', ') : typeof w === 'object' ? JSON.stringify(w) : String(w);
    return opties.escapeHtml ? escHtml(str) : schoonTekst(str, 500);
  });
}

function collectieRoutePrefixen(col: CmsCollectie): string[] {
  const prefixen: string[] = [`/${col.sleutel}`];
  const dyn = String(col.dynamischeRoute || '').trim();
  if (dyn) {
    const norm = normaliseerDynamischPad(dyn)
      .replace(/\/\{[a-zA-Z0-9_.-]+\}/g, '')
      .replace(/\/:[a-zA-Z0-9_.-]+/g, '')
      .replace(/\/+$/, '');
    if (norm && norm !== '/' && !prefixen.includes(norm)) {
      prefixen.unshift(norm);
    }
  }
  return prefixen;
}

function magCollectieLezenInRoute(col: CmsCollectie, opties: DynamischeRouteOpties): boolean {
  if (opties.voorbeeldModus || opties.isEigenaar) return true;
  if (col.rechten.lezen === 'iedereen') return true;
  if (col.rechten.lezen === 'ingelogd') return Boolean(opties.ingelogd);
  return false;
}

function extraheerVariabelenUitItem(col: CmsCollectie, item: CmsItem): Record<string, string> {
  const vars: Record<string, string> = {
    slug: item.slug,
    collectie: col.sleutel,
    'collectie.sleutel': col.sleutel,
    'collectie.naam': col.naam,
  };
  for (const [k, v] of Object.entries(item.waarden || {})) {
    if (v === null || v === undefined) continue;
    const tekst = Array.isArray(v) ? v.join(', ') : typeof v === 'object' ? JSON.stringify(v) : stripTags(String(v));
    vars[k] = tekst.slice(0, 500);
    vars[`item.${k}`] = vars[k];
  }
  if (!vars.titel) {
    vars.titel = vars.naam || vars.vraag || item.slug;
  }
  if (!vars.beschrijving) {
    vars.beschrijving = vars.samenvatting || vars.antwoord || vars.resultaat || col.omschrijving || '';
  }
  if (!vars.afbeelding) {
    vars.afbeelding = vars.omslag || '';
  }
  return vars;
}

function bouwDynamischeSeo(invoer: {
  titel: string;
  beschrijving: string;
  ogImage?: string;
  canonicalPad: string;
  siteTitel: string;
  siteUrl?: string;
  taal: BouwerTaal;
  schemaType: 'CollectionPage' | 'ItemPage' | 'Blog' | 'BlogPosting';
  jsonLdExtra?: Record<string, unknown>;
}): DynamischeSeoMeta {
  const titel = schoonTekst(invoer.titel, 140) || invoer.siteTitel;
  const beschrijving = schoonTekst(invoer.beschrijving, 320) || titel;
  const ogImage = veiligeAfbeeldingSrc(invoer.ogImage || '');
  const basisUrl = String(invoer.siteUrl || '').replace(/\/+$/, '');
  const fullUrl = basisUrl ? `${basisUrl}${invoer.canonicalPad}` : invoer.canonicalPad;
  const jsonLd: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': invoer.schemaType,
    name: titel,
    description: beschrijving,
    inLanguage: invoer.taal === 'nl' ? 'nl' : 'uk',
    url: fullUrl,
    ...(invoer.jsonLdExtra || {}),
  };
  const metaRegels = [
    `<title>${escHtml(titel)}</title>`,
    `<meta name="description" content="${escHtml(beschrijving)}" />`,
    ...(basisUrl ? [`<link rel="canonical" href="${escHtml(fullUrl)}" />`] : []),
    `<meta property="og:title" content="${escHtml(titel)}" />`,
    `<meta property="og:description" content="${escHtml(beschrijving)}" />`,
    `<meta property="og:type" content="${invoer.schemaType === 'BlogPosting' ? 'article' : 'website'}" />`,
    ...(ogImage ? [`<meta property="og:image" content="${escHtml(ogImage)}" />`] : []),
    `<script type="application/ld+json">${veiligJsonLd(jsonLd)}</script>`,
  ];
  return {
    titel,
    beschrijving,
    ...(ogImage ? { ogImage } : {}),
    canonicalPad: invoer.canonicalPad,
    jsonLd,
    metaHtml: metaRegels.join('\n'),
  };
}

export function renderDynamischeCmsPaginaHtml(
  soort: 'overzicht' | 'detail',
  collectie: CmsCollectie,
  gegevens: { item?: CmsItem; items?: readonly CmsItem[] },
  opties: { basisPad?: string; taal?: BouwerTaal; thema?: SiteThemaTokens; prefix?: string } = {},
): string {
  const taal = opties.taal ?? 'uk';
  const uk = taal === 'uk';
  const basisPad = String(opties.basisPad || '').replace(/\/+$/, '');
  const prefix = opties.prefix || `/${collectie.sleutel}`;
  const accent = isVeiligeKleur(opties.thema?.primair) ? ` style="--sb-cms-pri:${escHtml(opties.thema!.primair)}"` : '';

  if (soort === 'detail' && gegevens.item) {
    const it = gegevens.item;
    const vars = extraheerVariabelenUitItem(collectie, it);
    const titel = vars.titel || it.slug;
    const imgSrc = veiligeAfbeeldingSrc(it.waarden.afbeelding ?? it.waarden.omslag ?? '');
    const terugHref = `${basisPad}${prefix}`;

    const veldenHtml = collectie.velden
      .map((v) => {
        const val = it.waarden[v.sleutel];
        if (val === null || val === undefined || val === '') return '';
        if (v.soort === 'rijk_tekst') {
          return `<div class="sb-cms-detail-veld"><strong>${escHtml(v.label)}</strong><div>${sanitiseerRijkTekst(val)}</div></div>`;
        }
        if (v.soort === 'afbeelding') {
          const s = veiligeAfbeeldingSrc(val);
          return s ? `<figure class="sb-cms-detail-veld"><img src="${escHtml(s)}" alt="${escHtml(v.label)}" loading="lazy" /></figure>` : '';
        }
        if (v.soort === 'galerij' && Array.isArray(val)) {
          const imgs = val
            .map((u) => veiligeAfbeeldingSrc(u))
            .filter(Boolean)
            .map((s) => `<img src="${escHtml(s)}" alt="${escHtml(v.label)}" loading="lazy" />`)
            .join('');
          return imgs ? `<div class="sb-cms-detail-galerij"><strong>${escHtml(v.label)}</strong><div>${imgs}</div></div>` : '';
        }
        if (v.soort === 'url') {
          const href = veiligeHref(val);
          return href !== '#' ? `<div class="sb-cms-detail-veld"><strong>${escHtml(v.label)}</strong><a href="${escHtml(href)}">${escHtml(href)}</a></div>` : '';
        }
        if (v.soort === 'json') {
          return `<div class="sb-cms-detail-veld"><strong>${escHtml(v.label)}</strong><pre>${escHtml(JSON.stringify(val, null, 2))}</pre></div>`;
        }
        return `<div class="sb-cms-detail-veld"><strong>${escHtml(v.label)}:</strong> <span>${escHtml(Array.isArray(val) ? val.join(', ') : val)}</span></div>`;
      })
      .filter(Boolean)
      .join('\n');

    return `<article class="sb-cms-detail" data-collectie="${escHtml(collectie.sleutel)}" data-item-slug="${escHtml(it.slug)}"${accent}>
  <nav class="sb-cms-broodkruimels"><a href="${escHtml(terugHref)}">← ${escHtml(collectie.naam)}</a></nav>
  <h1>${escHtml(titel)}</h1>
  ${imgSrc ? `<img class="sb-cms-detail-omslag" src="${escHtml(imgSrc)}" alt="${escHtml(titel)}" />` : ''}
  <div class="sb-cms-detail-velden">${veldenHtml}</div>
</article>`;
  }

  const lijst = gegevens.items || [];
  if (lijst.length === 0) {
    return `<section class="sb-cms-overzicht" data-collectie="${escHtml(collectie.sleutel)}"${accent}><h1>${escHtml(collectie.naam)}</h1><p class="sb-cms-leeg">${escHtml(uk ? 'Записів поки що немає.' : 'Nog geen items.')}</p></section>`;
  }

  const kaarten = lijst
    .map((it) => {
      const vars = extraheerVariabelenUitItem(collectie, it);
      const href = `${basisPad}${prefix}/${encodeURIComponent(it.slug)}`;
      const img = veiligeAfbeeldingSrc(it.waarden.afbeelding ?? it.waarden.omslag ?? '');
      return `<article class="sb-cms-kaart" data-item-slug="${escHtml(it.slug)}">
  ${img ? `<img class="sb-cms-img" src="${escHtml(img)}" alt="${escHtml(vars.titel)}" loading="lazy" />` : ''}
  <h2 class="sb-cms-titel"><a href="${escHtml(href)}">${escHtml(vars.titel)}</a></h2>
  ${vars.beschrijving ? `<p class="sb-cms-tekst">${escHtml(vars.beschrijving.slice(0, 180))}</p>` : ''}
  <a class="sb-cms-link" href="${escHtml(href)}">${escHtml(uk ? 'Детальніше' : 'Meer info')}</a>
</article>`;
    })
    .join('\n');

  return `<section class="sb-cms-overzicht" data-collectie="${escHtml(collectie.sleutel)}"${accent}>
  <h1>${escHtml(collectie.naam)}</h1>
  ${collectie.omschrijving ? `<p>${escHtml(collectie.omschrijving)}</p>` : ''}
  <div class="sb-cms-rooster">${kaarten}</div>
</section>`;
}

/**
 * Розпізнає динамічні маршрути `/{collectie}`, `/{collectie}/{slug}`, `/blog`, `/bericht/{slug}`, `/post/{slug}`,
 * підставляє поля запису у змінні шаблону та мета-теги SEO і гарантує роботу в Preview (`voorbeeldModus`) після F5.
 */
export function losDynamischeCmsRouteOp(
  pad: string,
  collecties: readonly CmsCollectie[],
  items: readonly CmsItem[],
  opties: DynamischeRouteOpties = {},
): DynamischeRouteResultaat | null {
  const schoonPad = normaliseerPreviewSubpad(pad);
  const taal: BouwerTaal = opties.taal ?? 'uk';
  const siteTitel = schoonTekst(opties.siteTitel || 'Mijn Ruimte', 120);
  const basisPad = String(opties.basisPad || '').replace(/\/+$/, '');
  const voorbeeldModus = Boolean(opties.voorbeeldModus);
  const delen = schoonPad.split('/').filter(Boolean);
  if (delen.length === 0) return null;

  // 1) Підмаршрути Блогу (/blog, /bericht/:slug, /post/:slug, /blog/:slug)
  const isBlogIndex = delen.length === 1 && delen[0] === 'blog';
  const isBlogDetailPad = delen.length === 2 && (delen[0] === 'bericht' || delen[0] === 'post' || delen[0] === 'blog');

  if (isBlogIndex && opties.blogBerichten) {
    const { berichten } = filterBlogBerichten(opties.blogBerichten, { alleenGepubliceerd: !voorbeeldModus });
    const seo = bouwDynamischeSeo({
      titel: `${siteTitel} — ${taal === 'uk' ? 'Блог' : 'Blog'}`,
      beschrijving: taal === 'uk' ? `Публікації та статті блогу ${siteTitel}` : `Artikelen en nieuws van ${siteTitel}`,
      canonicalPad: `${basisPad}/blog`,
      siteTitel,
      siteUrl: opties.siteUrl,
      taal,
      schemaType: 'Blog',
    });
    return {
      gevonden: true,
      soort: 'blog-overzicht',
      pad: '/blog',
      voorbeeldModus,
      blogBerichten: berichten,
      variabelen: { titel: seo.titel, beschrijving: seo.beschrijving, aantal: String(berichten.length) },
      seo,
      html: renderBlogOverzichtHtml(berichten, {
        siteTitel,
        basisPad,
        taal,
        thema: opties.thema,
        voorbeeldModus,
      }),
    };
  }

  if (isBlogDetailPad && opties.blogBerichten) {
    const slug = delen[1];
    const bericht = opties.blogBerichten.find(
      (b) => b.slug === slug && (voorbeeldModus || b.status === 'gepubliceerd'),
    );
    if (bericht) {
      const variabelen: Record<string, string> = {
        slug: bericht.slug,
        titel: bericht.titel,
        samenvatting: bericht.samenvatting,
        beschrijving: bericht.samenvatting,
        auteur: bericht.auteurNaam,
        categorie: bericht.categorie,
        afbeelding: bericht.omslagMediaUrl,
        leestijd: String(bericht.leestijdMin),
      };
      const titel = opties.sjabloonTitel
        ? vulDynamischeTemplateVariabelen(opties.sjabloonTitel, variabelen)
        : `${bericht.titel} — ${siteTitel}`;
      const beschrijving = opties.sjabloonBeschrijving
        ? vulDynamischeTemplateVariabelen(opties.sjabloonBeschrijving, variabelen)
        : bericht.samenvatting;
      const canonicalPad = `${basisPad}/bericht/${encodeURIComponent(bericht.slug)}`;
      const seo = bouwDynamischeSeo({
        titel,
        beschrijving,
        ogImage: bericht.omslagMediaUrl,
        canonicalPad,
        siteTitel,
        siteUrl: opties.siteUrl,
        taal,
        schemaType: 'BlogPosting',
        jsonLdExtra: bouwBlogPostingJsonLd(bericht, {
          siteTitel,
          siteUrl: opties.siteUrl,
          basisPad,
          taal,
        }),
      });
      return {
        gevonden: true,
        soort: 'blog-bericht',
        pad: `/bericht/${bericht.slug}`,
        voorbeeldModus,
        blogBericht: bericht,
        variabelen,
        seo,
        html: renderBlogBerichtHtml(bericht, opties.blogReacties ?? [], {
          siteTitel,
          siteUrl: opties.siteUrl,
          basisPad,
          taal,
          thema: opties.thema,
          voorbeeldModus,
        }),
      };
    }
  }

  // 2) Динамічні маршрути CMS-колекцій (/{collectie}, /{collectie}/{slug}, або кастомний col.dynamischeRoute)
  for (const col of collecties) {
    if (!magCollectieLezenInRoute(col, opties)) continue;
    const prefixen = collectieRoutePrefixen(col);
    const matchPrefix = prefixen.find((p) => {
      const pDelen = p.split('/').filter(Boolean);
      if (delen.length === pDelen.length) {
        return pDelen.every((seg, i) => seg === delen[i]);
      }
      if (delen.length === pDelen.length + 1) {
        return pDelen.every((seg, i) => seg === delen[i]);
      }
      return false;
    });
    if (!matchPrefix) continue;

    const pDelen = matchPrefix.split('/').filter(Boolean);
    const colItemsRuwe = items.filter((it) => it.collectieId === col.id);
    const { items: colItems } = filterEnSorteerCmsItems(colItemsRuwe, {
      alleenGepubliceerd: !voorbeeldModus,
      gebruikGepubliceerdeWaarden: !voorbeeldModus,
    });

    if (delen.length === pDelen.length) {
      const titel = opties.sjabloonTitel
        ? vulDynamischeTemplateVariabelen(opties.sjabloonTitel, {
            collectie: col.sleutel,
            'collectie.naam': col.naam,
            titel: col.naam,
            beschrijving: col.omschrijving,
          })
        : `${col.naam} — ${siteTitel}`;
      const beschrijving = opties.sjabloonBeschrijving
        ? vulDynamischeTemplateVariabelen(opties.sjabloonBeschrijving, {
            collectie: col.sleutel,
            'collectie.naam': col.naam,
            beschrijving: col.omschrijving,
          })
        : (col.omschrijving || col.naam);
      const seo = bouwDynamischeSeo({
        titel,
        beschrijving,
        canonicalPad: `${basisPad}${matchPrefix}`,
        siteTitel,
        siteUrl: opties.siteUrl,
        taal,
        schemaType: 'CollectionPage',
      });
      return {
        gevonden: true,
        soort: 'cms-overzicht',
        pad: matchPrefix,
        voorbeeldModus,
        collectie: col,
        items: colItems,
        variabelen: {
          collectie: col.sleutel,
          'collectie.naam': col.naam,
          titel: col.naam,
          beschrijving: col.omschrijving,
        },
        seo,
        html: renderDynamischeCmsPaginaHtml('overzicht', col, { items: colItems }, {
          basisPad,
          taal,
          thema: opties.thema,
          prefix: matchPrefix,
        }),
      };
    }

    const itemSlug = delen[pDelen.length];
    const item = colItems.find((it) => it.slug === itemSlug);
    if (!item) return null;

    const variabelen = extraheerVariabelenUitItem(col, item);
    const titel = opties.sjabloonTitel
      ? vulDynamischeTemplateVariabelen(opties.sjabloonTitel, variabelen)
      : `${variabelen.titel} — ${col.naam}`;
    const beschrijving = opties.sjabloonBeschrijving
      ? vulDynamischeTemplateVariabelen(opties.sjabloonBeschrijving, variabelen)
      : (variabelen.beschrijving || `${variabelen.titel} (${col.naam})`);
    const canonicalPad = `${basisPad}${matchPrefix}/${encodeURIComponent(item.slug)}`;
    const seo = bouwDynamischeSeo({
      titel,
      beschrijving,
      ogImage: variabelen.afbeelding,
      canonicalPad,
      siteTitel,
      siteUrl: opties.siteUrl,
      taal,
      schemaType: 'ItemPage',
    });
    return {
      gevonden: true,
      soort: 'cms-detail',
      pad: `${matchPrefix}/${item.slug}`,
      voorbeeldModus,
      collectie: col,
      item,
      variabelen,
      seo,
      html: renderDynamischeCmsPaginaHtml('detail', col, { item }, {
        basisPad,
        taal,
        thema: opties.thema,
        prefix: matchPrefix,
      }),
    };
  }

  return null;
}

// ---------------------------------------------------------------------------
// 3. Безлімітні Форми v4 v2: 12-колонкова сітка, умовна логіка, стани доступності (SB-VNEXT-51..54)
// ---------------------------------------------------------------------------
export const FORMULIER_V2_ONBEPERKT = {
  maxFormulieren: Number.POSITIVE_INFINITY,
  maxVelden: Number.POSITIVE_INFINITY,
  maxStappen: Number.POSITIVE_INFINITY,
  maxVoorwaardelijkeRegels: Number.POSITIVE_INFINITY,
  maxEmails: Number.POSITIVE_INFINITY,
  maxInzendingen: Number.POSITIVE_INFINITY,
} as const;

export type FormulierRegelOperator =
  | 'is_gelijk'
  | 'is_niet_gelijk'
  | 'bevat'
  | 'is_leeg'
  | 'is_niet_leeg'
  | 'groter_dan'
  | 'kleiner_dan';

export type FormulierRegelActie = 'toon' | 'verberg' | 'spring_naar_stap';

export interface FormulierVoorwaardelijkeRegel {
  id: string;
  bronVeldSleutel: string;
  operator: FormulierRegelOperator;
  waarde?: string | number | boolean;
  actie: FormulierRegelActie;
  doelVeldSleutel?: string;
  doelStapId?: string;
  actief?: boolean;
}

export interface FormulierRegelEvaluatie {
  verborgenVelden: Set<string>;
  zichtbareVelden: Set<string>;
  gesprongenNaarStapId: string | null;
  actieveRegelIds: string[];
}

export type FormulierToegankelijkheidStaat =
  | 'default'
  | 'focus'
  | 'hover'
  | 'empty'
  | 'error'
  | 'loading'
  | 'success';

export type FormulierStaatGebeurtenis =
  | 'focus'
  | 'hover'
  | 'blur_leeg'
  | 'blur_gevuld'
  | 'valideer_fout'
  | 'verzend'
  | 'geslaagd'
  | 'mislukt'
  | 'reset';

function isWaardeLeeg(w: unknown): boolean {
  if (w === null || w === undefined) return true;
  if (typeof w === 'string') return w.trim() === '';
  if (Array.isArray(w)) return w.length === 0;
  return false;
}

function controleerRegelVoorwaarde(regel: FormulierVoorwaardelijkeRegel, waarden: Record<string, unknown>): boolean {
  const bron = waarden[regel.bronVeldSleutel];
  const doelNorm = String(regel.waarde ?? '').trim().toLowerCase();

  switch (regel.operator) {
    case 'is_leeg':
      return isWaardeLeeg(bron);
    case 'is_niet_leeg':
      return !isWaardeLeeg(bron);
    case 'is_gelijk': {
      if (Array.isArray(bron)) return bron.some((x) => String(x).trim().toLowerCase() === doelNorm);
      if (typeof bron === 'boolean') return String(bron) === doelNorm;
      return String(bron ?? '').trim().toLowerCase() === doelNorm;
    }
    case 'is_niet_gelijk': {
      if (Array.isArray(bron)) return !bron.some((x) => String(x).trim().toLowerCase() === doelNorm);
      if (typeof bron === 'boolean') return String(bron) !== doelNorm;
      return String(bron ?? '').trim().toLowerCase() !== doelNorm;
    }
    case 'bevat': {
      if (Array.isArray(bron)) return bron.some((x) => String(x).toLowerCase().includes(doelNorm));
      return String(bron ?? '').toLowerCase().includes(doelNorm);
    }
    case 'groter_dan': {
      const a = Number(bron);
      const b = Number(regel.waarde);
      return Number.isFinite(a) && Number.isFinite(b) && a > b;
    }
    case 'kleiner_dan': {
      const a = Number(bron);
      const b = Number(regel.waarde);
      return Number.isFinite(a) && Number.isFinite(b) && a < b;
    }
  }
}

/** Оцінює правила умовної логіки форми v4 (`ALS veld operator waarde -> toon | verberg | spring_naar_stap`). */
export function evalueerFormulierRegels(
  regels: readonly FormulierVoorwaardelijkeRegel[],
  waarden: Record<string, unknown>,
  alleVeldSleutels?: readonly string[],
): FormulierRegelEvaluatie {
  const verborgenVelden = new Set<string>();
  const zichtbareVelden = new Set<string>(alleVeldSleutels || []);
  const actieveRegelIds: string[] = [];
  let gesprongenNaarStapId: string | null = null;

  const actieveRegels = (regels || []).filter((r) => r && r.actief !== false);
  const heeftToonRegelVoorVeld = new Set<string>();
  const getoondDoorRegel = new Set<string>();
  const verborgenDoorRegel = new Set<string>();

  for (const r of actieveRegels) {
    if (r.actie === 'toon' && r.doelVeldSleutel) {
      heeftToonRegelVoorVeld.add(r.doelVeldSleutel);
      zichtbareVelden.add(r.doelVeldSleutel);
    } else if (r.actie === 'verberg' && r.doelVeldSleutel) {
      zichtbareVelden.add(r.doelVeldSleutel);
    }
    if (r.bronVeldSleutel) zichtbareVelden.add(r.bronVeldSleutel);
  }

  for (const r of actieveRegels) {
    if (!controleerRegelVoorwaarde(r, waarden || {})) continue;
    actieveRegelIds.push(r.id);
    if (r.actie === 'toon' && r.doelVeldSleutel) {
      getoondDoorRegel.add(r.doelVeldSleutel);
    } else if (r.actie === 'verberg' && r.doelVeldSleutel) {
      verborgenDoorRegel.add(r.doelVeldSleutel);
    } else if (r.actie === 'spring_naar_stap' && r.doelStapId && !gesprongenNaarStapId) {
      gesprongenNaarStapId = r.doelStapId;
    }
  }

  for (const sleutel of heeftToonRegelVoorVeld) {
    if (!getoondDoorRegel.has(sleutel)) {
      verborgenVelden.add(sleutel);
      zichtbareVelden.delete(sleutel);
    }
  }
  for (const sleutel of verborgenDoorRegel) {
    verborgenVelden.add(sleutel);
    zichtbareVelden.delete(sleutel);
  }

  return { verborgenVelden, zichtbareVelden, gesprongenNaarStapId, actieveRegelIds };
}

export function normaliseerKolomBreedte(raw?: number): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return 12;
  return Math.max(1, Math.min(12, Math.round(raw)));
}

export function berekenFormulierVeldGridKlassen(veld: FormulierVeldV4): {
  kolomBreedte: number;
  mobielVolleBreedte: boolean;
  cssKlassen: string;
} {
  const kolomBreedte = normaliseerKolomBreedte(veld.kolomBreedte);
  const mobielVolleBreedte = veld.mobielVolleBreedte !== false;
  const mobielKlasse = mobielVolleBreedte ? 'sb-form-mobiel-12' : 'sb-form-mobiel-vast';
  return {
    kolomBreedte,
    mobielVolleBreedte,
    cssKlassen: `sb-form-kol-${kolomBreedte} ${mobielKlasse}`,
  };
}

/** Чистий CSS для 12-колонкової сітки полів Форм v4 з автоматичним згортанням `6+6 -> 12` на смартфоні `390px` (без `!important`). */
export function bouwFormulierV2Css(): string {
  const kolRegels: string[] = [];
  for (let k = 1; k <= 12; k += 1) {
    kolRegels.push(`.sb-form-kol-${k}{grid-column:span ${k} / span ${k};min-width:0}`);
  }
  return [
    `.sb-form-v4-rooster{display:grid;grid-template-columns:repeat(12,minmax(0,1fr));gap:14px;width:100%}`,
    ...kolRegels,
    `.sb-form-veld input:hover,.sb-form-veld textarea:hover,.sb-form-veld select:hover{border-color:var(--sb-pri,#2563eb)}`,
    `.sb-form-veld input:focus-visible,.sb-form-veld textarea:focus-visible,.sb-form-veld select:focus-visible,.sb-form-submit:focus-visible{outline:2px solid var(--sb-pri,#2563eb);outline-offset:2px}`,
    `.sb-form-veld.is-fout input,.sb-form-veld.is-fout textarea,.sb-form-veld.is-fout select,.sb-form-groep.is-fout{border-color:#b91c1c;background:#fef2f2}`,
    `.sb-form-veld-fout{margin:2px 0 0;font-size:12px;font-weight:600;color:#b91c1c}`,
    `.sb-form-live{padding:10px 12px;border-radius:8px;font-size:14px;font-weight:600}`,
    `.sb-form-live.is-loading{background:#eff6ff;color:#1e40af;border:1px solid #93c5fd}`,
    `.sb-form-live.is-success{background:#ecfdf5;color:#065f46;border:1px solid #6ee7b7}`,
    `.sb-form-live.is-error{background:#fef2f2;color:#991b1b;border:1px solid #fca5a5}`,
    `.sb-form-voorbeeld-banner{padding:8px 12px;border-radius:8px;background:#fffbeb;border:1px dashed #d97706;color:#92400e;font-size:13px;font-weight:600}`,
    `@media(max-width:640px){.sb-form-mobiel-12{grid-column:span 12 / span 12}}`,
  ].join('\n');
}

/** Машина станів доступності форми (`default / focus / hover / empty / error / loading / success`). */
export function volgendeFormulierStaat(
  huidige: FormulierToegankelijkheidStaat,
  gebeurtenis: FormulierStaatGebeurtenis,
): FormulierToegankelijkheidStaat {
  switch (gebeurtenis) {
    case 'reset':
      return 'default';
    case 'focus':
      return huidige === 'loading' ? 'loading' : 'focus';
    case 'hover':
      return huidige === 'default' || huidige === 'empty' ? 'hover' : huidige;
    case 'blur_leeg':
      return 'empty';
    case 'blur_gevuld':
      return 'default';
    case 'valideer_fout':
    case 'mislukt':
      return 'error';
    case 'verzend':
      return 'loading';
    case 'geslaagd':
      return 'success';
  }
}

export function valideerFormulierInzendingV2(
  form: SiteFormulierSchema,
  rawInvoer: Record<string, unknown>,
): {
  ok: boolean;
  fouten: Array<{ veld: string; code: string; bericht: string }>;
  genormaliseerd: Record<string, unknown>;
  contact: FormulierInzending['contact'];
  isSpam: boolean;
  evaluatie: FormulierRegelEvaluatie;
  staat: FormulierToegankelijkheidStaat;
} {
  const evaluatie = evalueerFormulierRegels(
    form.voorwaardelijkeRegels || [],
    rawInvoer || {},
    form.velden.map((v) => v.sleutel),
  );
  const val = valideerFormulierInzending(form, rawInvoer, { verborgenVelden: evaluatie.verborgenVelden });
  return {
    ...val,
    evaluatie,
    staat: val.ok ? 'success' : 'error',
  };
}

function renderVeldV2Html(
  veld: FormulierVeldV4,
  formulierId: string,
  opties: {
    foutBericht?: string;
    waarde?: unknown;
    staat?: FormulierToegankelijkheidStaat;
  } = {},
): string {
  const grid = berekenFormulierVeldGridKlassen(veld);
  const req = veld.verplicht ? ' required' : '';
  const inputId = `sb-f-${escHtml(formulierId)}-${escHtml(veld.sleutel)}`;
  const foutId = `sb-fout-${escHtml(formulierId)}-${escHtml(veld.sleutel)}`;
  const naam = escHtml(veld.sleutel);
  const ph = veld.placeholder ? ` placeholder="${escHtml(veld.placeholder)}"` : '';
  const help = veld.helptekst ? `<small class="sb-form-help">${escHtml(veld.helptekst)}</small>` : '';
  const heeftFout = Boolean(opties.foutBericht);
  const ariaFout = heeftFout ? ` aria-invalid="true" aria-describedby="${foutId}"` : '';
  const foutKlasse = heeftFout ? ' is-fout' : '';
  const foutHtml = heeftFout ? `<p id="${foutId}" class="sb-form-veld-fout" role="alert">${escHtml(opties.foutBericht)}</p>` : '';
  const strVal = opties.waarde !== undefined && opties.waarde !== null ? String(opties.waarde) : '';
  const staatAttr = opties.staat ? ` data-veld-staat="${escHtml(heeftFout ? 'error' : opties.staat)}"` : '';

  switch (veld.soort) {
    case 'TEXT_INPUT':
      return `<label class="sb-form-veld ${grid.cssKlassen}${foutKlasse}"${staatAttr} for="${inputId}"><span>${escHtml(veld.label)}${veld.verplicht ? ' *' : ''}</span><input id="${inputId}" name="${naam}" type="text" value="${escHtml(strVal)}"${ph}${req}${ariaFout} />${help}${foutHtml}</label>`;
    case 'TEXT_AREA':
      return `<label class="sb-form-veld ${grid.cssKlassen}${foutKlasse}"${staatAttr} for="${inputId}"><span>${escHtml(veld.label)}${veld.verplicht ? ' *' : ''}</span><textarea id="${inputId}" name="${naam}" rows="4"${ph}${req}${ariaFout}>${escHtml(strVal)}</textarea>${help}${foutHtml}</label>`;
    case 'EMAIL':
      return `<label class="sb-form-veld ${grid.cssKlassen}${foutKlasse}"${staatAttr} for="${inputId}"><span>${escHtml(veld.label)}${veld.verplicht ? ' *' : ''}</span><input id="${inputId}" name="${naam}" type="email" value="${escHtml(strVal)}"${ph}${req}${ariaFout} />${help}${foutHtml}</label>`;
    case 'PHONE':
      return `<label class="sb-form-veld ${grid.cssKlassen}${foutKlasse}"${staatAttr} for="${inputId}"><span>${escHtml(veld.label)}${veld.verplicht ? ' *' : ''}</span><input id="${inputId}" name="${naam}" type="tel" value="${escHtml(strVal)}"${ph}${req}${ariaFout} />${help}${foutHtml}</label>`;
    case 'URL':
      return `<label class="sb-form-veld ${grid.cssKlassen}${foutKlasse}"${staatAttr} for="${inputId}"><span>${escHtml(veld.label)}${veld.verplicht ? ' *' : ''}</span><input id="${inputId}" name="${naam}" type="url" value="${escHtml(strVal)}"${ph}${req}${ariaFout} />${help}${foutHtml}</label>`;
    case 'NUMBER': {
      const minA = veld.min !== undefined && Number.isFinite(veld.min) ? ` min="${veld.min}"` : '';
      const maxA = veld.max !== undefined && Number.isFinite(veld.max) ? ` max="${veld.max}"` : '';
      return `<label class="sb-form-veld ${grid.cssKlassen}${foutKlasse}"${staatAttr} for="${inputId}"><span>${escHtml(veld.label)}${veld.verplicht ? ' *' : ''}</span><input id="${inputId}" name="${naam}" type="number" value="${escHtml(strVal)}"${minA}${maxA}${ph}${req}${ariaFout} />${help}${foutHtml}</label>`;
    }
    case 'RATING_1_5': {
      const sterren = [1, 2, 3, 4, 5]
        .map((n) => `<label class="sb-form-optie"><input type="radio" name="${naam}" value="${n}"${String(n) === strVal ? ' checked' : ''}${req} /><span>${n} ★</span></label>`)
        .join('');
      return `<fieldset class="sb-form-groep ${grid.cssKlassen}${foutKlasse}"${ariaFout}${staatAttr}><legend>${escHtml(veld.label)}${veld.verplicht ? ' *' : ''}</legend><div class="sb-form-rating">${sterren}</div>${help}${foutHtml}</fieldset>`;
    }
    case 'DATE':
      return `<label class="sb-form-veld ${grid.cssKlassen}${foutKlasse}"${staatAttr} for="${inputId}"><span>${escHtml(veld.label)}${veld.verplicht ? ' *' : ''}</span><input id="${inputId}" name="${naam}" type="date" value="${escHtml(strVal)}"${req}${ariaFout} />${help}${foutHtml}</label>`;
    case 'TIME':
      return `<label class="sb-form-veld ${grid.cssKlassen}${foutKlasse}"${staatAttr} for="${inputId}"><span>${escHtml(veld.label)}${veld.verplicht ? ' *' : ''}</span><input id="${inputId}" name="${naam}" type="time" value="${escHtml(strVal)}"${req}${ariaFout} />${help}${foutHtml}</label>`;
    case 'DROPDOWN': {
      const opts = (veld.opties || [])
        .map((o) => `<option value="${escHtml(o.waarde)}"${o.waarde === strVal ? ' selected' : ''}>${escHtml(o.label)}</option>`)
        .join('');
      return `<label class="sb-form-veld ${grid.cssKlassen}${foutKlasse}"${staatAttr} for="${inputId}"><span>${escHtml(veld.label)}${veld.verplicht ? ' *' : ''}</span><select id="${inputId}" name="${naam}"${req}${ariaFout}><option value="">—</option>${opts}</select>${help}${foutHtml}</label>`;
    }
    case 'RADIO_GROUP': {
      const opts = (veld.opties || [])
        .map((o) => `<label class="sb-form-optie"><input type="radio" name="${naam}" value="${escHtml(o.waarde)}"${o.waarde === strVal ? ' checked' : ''}${req} /><span>${escHtml(o.label)}</span></label>`)
        .join('');
      return `<fieldset class="sb-form-groep ${grid.cssKlassen}${foutKlasse}"${ariaFout}${staatAttr}><legend>${escHtml(veld.label)}${veld.verplicht ? ' *' : ''}</legend>${opts}${help}${foutHtml}</fieldset>`;
    }
    case 'CHECKBOX_GROUP': {
      const arr = Array.isArray(opties.waarde) ? opties.waarde.map(String) : [];
      const opts = (veld.opties || [])
        .map((o) => `<label class="sb-form-optie"><input type="checkbox" name="${naam}" value="${escHtml(o.waarde)}"${arr.includes(o.waarde) ? ' checked' : ''} /><span>${escHtml(o.label)}</span></label>`)
        .join('');
      return `<fieldset class="sb-form-groep ${grid.cssKlassen}${foutKlasse}"${ariaFout}${staatAttr}><legend>${escHtml(veld.label)}${veld.verplicht ? ' *' : ''}</legend>${opts}${help}${foutHtml}</fieldset>`;
    }
    case 'GDPR_CONSENT': {
      const checked = opties.waarde === true || opties.waarde === 'true' ? ' checked' : '';
      return `<div class="${grid.cssKlassen}${foutKlasse}"${staatAttr}><label class="sb-form-gdpr"><input id="${inputId}" name="${naam}" type="checkbox" value="true"${checked}${req}${ariaFout} /><span>${escHtml(veld.gdprTekst || veld.label)}${veld.verplicht ? ' *' : ''}</span></label>${foutHtml}</div>`;
    }
  }
}

/** Рендерить форму v4 із 12-колонковою адаптивною сіткою, умовною логікою, ARIA-станами та підтримкою voorbeeldModus. */
export function renderFormulierV2Html(
  form: SiteFormulierSchema,
  opties: {
    taal?: BouwerTaal;
    actieUrl?: string;
    siteSlug?: string;
    waarden?: Record<string, unknown>;
    fouten?: Record<string, string>;
    staat?: FormulierToegankelijkheidStaat;
    statusBericht?: string;
    voorbeeldModus?: boolean;
  } = {},
): string {
  const taal = opties.taal ?? 'uk';
  const uk = taal === 'uk';
  const actie = opties.actieUrl ? veiligeHref(opties.actieUrl) : '/api/vitrine/inzending';
  const hpNaam = form.instellingen?.honeypotVeld || '__hp_website';
  const waarden = opties.waarden || {};
  const fouten = opties.fouten || {};
  const staat = opties.staat ?? 'default';
  const voorbeeldModus = opties.voorbeeldModus ?? Boolean(form.voorbeeldModus);
  const evaluatie = evalueerFormulierRegels(form.voorwaardelijkeRegels || [], waarden, form.velden.map((v) => v.sleutel));
  const zichtbareVelden = form.velden.filter((v) => !evaluatie.verborgenVelden.has(v.sleutel));

  const hpHtml = `<div class="sb-hp-veld" aria-hidden="true" style="position:absolute;left:-9999px;width:1px;height:1px;overflow:hidden"><label>Website<input type="text" name="${escHtml(hpNaam)}" tabindex="-1" autocomplete="off" /></label></div>`;
  const hiddenSite = opties.siteSlug ? `<input type="hidden" name="siteSlug" value="${escHtml(opties.siteSlug)}" />` : '';
  const hiddenForm = `<input type="hidden" name="formulierId" value="${escHtml(form.id)}" /><input type="hidden" name="formulierSleutel" value="${escHtml(form.sleutel)}" />`;
  const hiddenPreview = voorbeeldModus ? '<input type="hidden" name="voorbeeldModus" value="true" />' : '';
  const previewBanner = voorbeeldModus
    ? `<p class="sb-form-voorbeeld-banner">${escHtml(uk ? 'Тестовий режим попереднього перегляду: заявки не потрапляють у CRM.' : 'Voorbeeldmodus: inzendingen worden niet opgeslagen in CRM.')}</p>`
    : '';

  const renderVeldenBlok = (velden: FormulierVeldV4[]) =>
    `<div class="sb-form-v4-rooster">${velden
      .map((f) => renderVeldV2Html(f, form.id, { foutBericht: fouten[f.sleutel], waarde: waarden[f.sleutel], staat }))
      .join('')}</div>`;

  let bodyHtml = '';
  if (form.stappen.length > 0) {
    const perStap = form.stappen.map((stap, idx) => {
      const stapVelden = zichtbareVelden.filter((f) => f.stapId === stap.id || (idx === 0 && !f.stapId));
      if (stapVelden.length === 0) return '';
      const isSprong = evaluatie.gesprongenNaarStapId === stap.id;
      return `<fieldset class="sb-form-stap" data-stap-id="${escHtml(stap.id)}"${isSprong ? ' data-actieve-stap="true"' : ''}><legend>${escHtml(stap.titel)}</legend>${stap.omschrijving ? `<p class="sb-form-stap-tekst">${escHtml(stap.omschrijving)}</p>` : ''}${renderVeldenBlok(stapVelden)}</fieldset>`;
    });
    const overig = zichtbareVelden.filter((f) => f.stapId && !form.stappen.some((s) => s.id === f.stapId));
    bodyHtml = perStap.join('') + (overig.length ? renderVeldenBlok(overig) : '');
  } else {
    bodyHtml = renderVeldenBlok(zichtbareVelden);
  }

  const knop = form.instellingen?.knopTekst || (uk ? 'Надіслати' : 'Verzenden');
  const beschrijving = form.omschrijving ? `<p class="sb-form-beschr">${escHtml(form.omschrijving)}</p>` : '';
  const liveBericht = opties.statusBericht
    || (staat === 'loading'
      ? (uk ? 'Надсилаємо заявку…' : 'Aanvraag wordt verzonden…')
      : staat === 'success'
        ? (form.instellingen?.succesBericht || (uk ? 'Дякуємо! Заявку отримано.' : 'Bedankt! Uw aanvraag is ontvangen.'))
        : staat === 'error'
          ? (uk ? 'Перевірте виділені поля форми.' : 'Controleer de gemarkeerde velden.')
          : '');
  const liveKlasse = staat === 'loading' ? ' is-loading' : staat === 'success' ? ' is-success' : staat === 'error' ? ' is-error' : '';
  const liveHtml = `<div class="sb-form-live${liveKlasse}" role="status" aria-live="polite">${escHtml(liveBericht)}</div>`;
  const busyAttr = staat === 'loading' ? ' aria-busy="true"' : '';
  const disabledAttr = staat === 'loading' ? ' disabled' : '';

  return `<form class="sb-form-v4" method="post" action="${escHtml(actie)}" data-form-id="${escHtml(form.id)}" data-schema-versie="4" data-staat="${escHtml(staat)}" data-voorbeeld-modus="${voorbeeldModus ? 'true' : 'false'}"${busyAttr}>
  <h3 class="sb-form-titel">${escHtml(form.titel)}</h3>
  ${beschrijving}${previewBanner}${hiddenSite}${hiddenForm}${hiddenPreview}${hpHtml}${bodyHtml}
  ${liveHtml}
  <button type="submit" class="sb-knop sb-form-submit"${disabledAttr}>${escHtml(knop)}</button>
</form>`;
}

export function maakStandaardVoorwaardelijkeRegel(
  bronVeldSleutel: string,
  doelVeldSleutel: string,
  waarde = '',
): FormulierVoorwaardelijkeRegel {
  return {
    id: maakId('regel'),
    bronVeldSleutel,
    operator: 'is_gelijk',
    waarde,
    actie: 'toon',
    doelVeldSleutel,
    actief: true,
  };
}

export function isGeldigeDynamicCollectieSleutel(s: string): boolean {
  return normaliseerCmsSleutel(s, '') === s && s.length > 0;
}
