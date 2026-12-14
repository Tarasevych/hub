// SITEBOUWER-009 (Блок 5) — чистий рушій вбудованого блогу: статті, чернетки, категорії, теги, автори,
// час читання, перегляди, вподобання, модерація коментарів та експорт RSS 2.0 / Atom XML.
// Pure shared module for blog posts, RSS/Atom feeds and SSR rendering.
import { sanitiseerRijkTekst } from './sitebouwer-cms';
import {
  normaliseerSlug,
  veiligeAfbeeldingSrc,
  veiligeHref,
  type BouwerTaal,
  type SiteDocument,
} from './sitebouwer-model';

export type BlogBerichtStatus = 'concept' | 'gepubliceerd';
export type BlogReactieStatus = 'wacht' | 'goedgekeurd' | 'geweigerd' | 'spam';

export interface BlogBericht {
  id: string;
  siteId: string;
  slug: string;
  titel: string;
  samenvatting: string;
  inhoudHtml: string;
  omslagUrl: string;
  auteurNaam: string;
  categorie: string;
  tags: string[];
  status: BlogBerichtStatus;
  leestijdMin: number;
  weergaven: number;
  likes: number;
  gepubliceerdOp: string | null;
  aangemaaktOp?: string;
  bijgewerktOp?: string;
  aanbodSlugs?: string[];
  afspraakSlug?: string;
}

export interface BlogReactie {
  id: string;
  berichtId: string;
  siteId: string;
  auteurNaam: string;
  auteurEmail?: string;
  inhoud: string;
  beoordeling?: number | null;
  status: BlogReactieStatus;
  aangemaaktOp: string;
}

export interface BlogInstellingen {
  commentsEnabled: boolean;
  anonymousComments: boolean;
  membersOnlyComments: boolean;
  ratingsEnabled: boolean;
  categorieen: string[];
  auteurs: string[];
  standaardCategorie?: string;
}

export const STANDAARD_BLOG_INSTELLINGEN: BlogInstellingen = {
  commentsEnabled: true,
  anonymousComments: true,
  membersOnlyComments: false,
  ratingsEnabled: true,
  categorieen: ['algemeen', 'gids', 'nieuws', 'case'],
  auteurs: ['Редакція'],
  standaardCategorie: 'algemeen',
};

const ESC_HTML: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escHtml = (v: unknown): string => String(v ?? '').replace(/[&<>"']/g, (c) => ESC_HTML[c] || c);
const escXml = (v: unknown): string =>
  String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');

const CTRL_RE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;
const BLOG_SLUG_RE = /^[a-z0-9]([a-z0-9_-]{0,98}[a-z0-9])?$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function normaliseerBlogSlug(invoer: unknown, fallback = 'bericht'): string {
  const s = normaliseerSlug(String(invoer ?? '').trim() || fallback)
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^[-_]+|[-_]+$/g, '')
    .slice(0, 100);
  if (!s) return fallback;
  if (s.length === 1) return `${s}-1`;
  return BLOG_SLUG_RE.test(s) ? s : fallback;
}

/** Обчислює орієнтовний час читання статті в хвилинах (200 слів/хв). */
export function berekenLeestijdMinuten(inhoudHtml: string): number {
  const kaal = String(inhoudHtml || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!kaal) return 1;
  const woorden = kaal.split(' ').filter(Boolean).length;
  return Math.max(1, Math.ceil(woorden / 200));
}

export function normaliseerBlogInstellingen(raw: unknown): BlogInstellingen {
  const obj = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const lijst = (bron: unknown, fallback: string[]) => {
    if (!Array.isArray(bron)) return [...fallback];
    const schoon = [...new Set(bron.map((x) => String(x || '').replace(CTRL_RE, '').trim().slice(0, 60)).filter(Boolean))];
    return schoon.length > 0 ? schoon : [...fallback];
  };
  return {
    commentsEnabled: obj.commentsEnabled !== false,
    anonymousComments: obj.anonymousComments !== false,
    membersOnlyComments: obj.membersOnlyComments === true,
    ratingsEnabled: obj.ratingsEnabled !== false,
    categorieen: lijst(obj.categorieen, STANDAARD_BLOG_INSTELLINGEN.categorieen),
    auteurs: lijst(obj.auteurs, STANDAARD_BLOG_INSTELLINGEN.auteurs),
  };
}

export function valideerBlogBericht(invoer: Partial<BlogBericht>): {
  ok: boolean;
  fouten: string[];
  genormaliseerd: {
    slug: string;
    titel: string;
    samenvatting: string;
    inhoudHtml: string;
    omslagUrl: string;
    auteurNaam: string;
    categorie: string;
    tags: string[];
    status: BlogBerichtStatus;
    leestijdMin: number;
    aanbodSlugs: string[];
    afspraakSlug: string;
  };
} {
  const fouten: string[] = [];
  const titel = String(invoer.titel ?? '').replace(CTRL_RE, '').trim().slice(0, 220);
  if (!titel) fouten.push('BLOG_TITEL_ONTBREEKT');

  const slug = invoer.slug?.trim()
    ? normaliseerBlogSlug(invoer.slug, '')
    : normaliseerBlogSlug(titel, 'bericht-1');
  if (!slug || !BLOG_SLUG_RE.test(slug)) fouten.push('BLOG_SLUG_ONGELDIG');

  const samenvatting = String(invoer.samenvatting ?? '').replace(CTRL_RE, '').trim().slice(0, 600);
  const inhoudHtml = sanitiseerRijkTekst(invoer.inhoudHtml ?? '');
  if (!inhoudHtml) fouten.push('BLOG_INHOUD_ONTBREEKT');

  let omslagUrl = '';
  if (invoer.omslagUrl && String(invoer.omslagUrl).trim()) {
    const rawUrl = String(invoer.omslagUrl).trim();
    const veilig = rawUrl.startsWith('/api/vitrine/media/') ? rawUrl : veiligeAfbeeldingSrc(rawUrl);
    if (!veilig) fouten.push('BLOG_OMSLAG_ONGELDIG');
    else omslagUrl = veilig;
  }

  const auteurNaam = String(invoer.auteurNaam ?? 'Редакція').replace(CTRL_RE, '').trim().slice(0, 120) || 'Редакція';
  const categorie = String(invoer.categorie ?? 'algemeen').replace(CTRL_RE, '').trim().slice(0, 80) || 'algemeen';
  const tags = Array.isArray(invoer.tags)
    ? [...new Set(invoer.tags.map((t) => String(t || '').replace(CTRL_RE, '').trim().slice(0, 48)).filter(Boolean))]
    : [];
  const aanbodSlugs = Array.isArray(invoer.aanbodSlugs)
    ? [...new Set(invoer.aanbodSlugs.map((s) => normaliseerBlogSlug(s, '')).filter(Boolean))]
    : [];
  const afspraakSlug = invoer.afspraakSlug ? normaliseerBlogSlug(invoer.afspraakSlug, '') : '';
  const status: BlogBerichtStatus = invoer.status === 'gepubliceerd' ? 'gepubliceerd' : 'concept';
  const leestijdMin = berekenLeestijdMinuten(inhoudHtml);

  return {
    ok: fouten.length === 0,
    fouten,
    genormaliseerd: {
      slug,
      titel,
      samenvatting,
      inhoudHtml,
      omslagUrl,
      auteurNaam,
      categorie,
      tags,
      status,
      leestijdMin,
      aanbodSlugs,
      afspraakSlug,
    },
  };
}

export function valideerBlogReactie(
  invoer: Record<string, unknown>,
  instellingen: BlogInstellingen,
  opties: { isLid?: boolean } = {},
):
  | {
      ok: true;
      isSpam: false;
      genormaliseerd: { auteurNaam: string; auteurEmail: string; inhoud: string; beoordeling: number | null };
    }
  | { ok: false; isSpam: boolean; code: string; fouten: string[] } {
  const hp = String(invoer.honeypot ?? invoer.__hp_website ?? invoer.website ?? '').trim();
  if (hp) {
    return { ok: false, isSpam: true, code: 'HONEYPOT_GETRIGGERD', fouten: ['HONEYPOT_GETRIGGERD'] };
  }
  if (!instellingen.commentsEnabled) {
    return { ok: false, isSpam: false, code: 'REACTIES_UITGESCHAKELD', fouten: ['REACTIES_UITGESCHAKELD'] };
  }
  if (instellingen.membersOnlyComments && !opties.isLid) {
    return { ok: false, isSpam: false, code: 'ALLEEN_LEDEN_REACTIES', fouten: ['ALLEEN_LEDEN_REACTIES'] };
  }

  const fouten: string[] = [];
  const rawNaam = String(invoer.auteurNaam ?? invoer.naam ?? '').replace(CTRL_RE, '').trim().slice(0, 120);
  const auteurNaam = rawNaam || (instellingen.anonymousComments ? 'Гість / Gast' : '');
  if (!auteurNaam) fouten.push('AUTEUR_NAAM_ONTBREEKT');

  const auteurEmail = String(invoer.auteurEmail ?? invoer.email ?? '').trim().toLowerCase().slice(0, 254);
  if (auteurEmail && !EMAIL_RE.test(auteurEmail)) fouten.push('EMAIL_ONGELDIG');
  if (!instellingen.anonymousComments && !auteurEmail) fouten.push('EMAIL_VEREIST');

  const inhoud = String(invoer.inhoud ?? invoer.tekst ?? '').replace(CTRL_RE, '').trim().slice(0, 4000);
  if (inhoud.length < 2) fouten.push('REACTIE_INHOUD_TE_KORT');

  let beoordeling: number | null = null;
  if (instellingen.ratingsEnabled && invoer.beoordeling !== undefined && invoer.beoordeling !== null && invoer.beoordeling !== '') {
    const num = Number(invoer.beoordeling);
    if (!Number.isInteger(num) || num < 1 || num > 5) fouten.push('BEOORDELING_ONGELDIG');
    else beoordeling = num;
  }

  if (fouten.length > 0) {
    return { ok: false, isSpam: false, code: fouten[0], fouten };
  }
  return {
    ok: true,
    isSpam: false,
    genormaliseerd: { auteurNaam, auteurEmail, inhoud, beoordeling },
  };
}

/** Детерміновані демо-статті блогу для попереднього перегляду та миттєвого старту без 404 на /post/{slug}. */
export function demoBlogBerichtenVoorSite(siteId: string, taal: BouwerTaal = 'uk'): BlogBericht[] {
  const uk = taal === 'uk';
  return [
    {
      id: `demo-post-1-${siteId}`,
      siteId,
      slug: 'start-met-eigen-site',
      titel: uk ? 'Як запустити власний сайт без прив’язки до платформи' : 'Een eigen website lanceren zonder platformbinding',
      samenvatting: uk
        ? 'Покроковий план запуску: структура сторінок, швидке оформлення бренду, форми та відкритий експорт.'
        : 'Stappenplan voor lancering: paginastructuur, merkstijl, formulieren en open export.',
      inhoudHtml: uk
        ? '<p>Відкрита архітектура Mijn Ruimte дозволяє керувати контентом, блогом і заявками в єдиному просторі та будь-коли експортувати статичний сайт у ZIP.</p><h2>Ключові кроки перед публікацією</h2><ul><li>Перевірте контраст і мобільну адаптацію (390 px).</li><li>Підключіть форму v4 до CRM та сповіщень.</li><li>Опублікуйте перші статті блогу для органічного пошуку та ШІ-індексації.</li></ul>'
        : '<p>Met de open architectuur van Mijn Ruimte beheert u pagina’s, blog en formulieren op één plek en exporteert u op elk moment naar statische HTML/CSS/JS.</p><h2>Belangrijkste stappen voor publicatie</h2><ul><li>Controleer contrast en mobiele weergave (390 px).</li><li>Koppel formulier v4 aan CRM en meldingen.</li><li>Publiceer uw eerste blogartikelen voor zoekmachines en AI-indexering.</li></ul>',
      omslagUrl: '',
      auteurNaam: uk ? 'Редакція студії' : 'Redactie',
      categorie: 'gids',
      tags: uk ? ['запуск', 'дизайн', 'seo'] : ['lancering', 'ontwerp', 'seo'],
      status: 'gepubliceerd',
      leestijdMin: 3,
      weergaven: 124,
      likes: 18,
      gepubliceerdOp: '2026-12-01T10:00:00.000Z',
    },
    {
      id: `demo-post-2-${siteId}`,
      siteId,
      slug: 'seo-en-ai-vindbaarheid',
      titel: uk ? 'Видимість у пошуку та для ШІ-асистентів (SEO + llms.txt)' : 'Vindbaarheid in zoekmachines en AI-assistenten (SEO + llms.txt)',
      samenvatting: uk
        ? 'Як структуровані статті, RSS-стрічка та метадані Schema.org допомагають залучати клієнтів.'
        : 'Hoe gestructureerde artikelen, RSS en Schema.org-metagegevens nieuwe bezoekers aantrekken.',
      inhoudHtml: uk
        ? '<p>Кожна стаття блогу автоматично отримує розмітку <strong>BlogPosting</strong>, чисту адресу <code>/post/…</code> та потрапляє до карт сайту <code>sitemap-blog.xml</code>, <code>rss.xml</code> і <code>llms.txt</code>.</p><blockquote>Якісний контент без прихованих платних обмежень працює на вас роками.</blockquote>'
        : '<p>Elk blogartikel krijgt automatisch <strong>BlogPosting</strong>-opmaak, een nette URL <code>/post/…</code> en verschijnt in <code>sitemap-blog.xml</code>, <code>rss.xml</code> en <code>llms.txt</code>.</p><blockquote>Goede inhoud zonder betaalmuren werkt jarenlang voor uw merk.</blockquote>',
      omslagUrl: '',
      auteurNaam: uk ? 'Редакція студії' : 'Redactie',
      categorie: 'nieuws',
      tags: ['seo', 'rss', 'geo'],
      status: 'gepubliceerd',
      leestijdMin: 2,
      weergaven: 87,
      likes: 11,
      gepubliceerdOp: '2026-12-05T14:30:00.000Z',
    },
  ];
}

export function renderBlogLijstHtml(
  doc: SiteDocument,
  posts: readonly BlogBericht[],
  instellingenOfOpties: BlogInstellingen | { basisPad?: string; basisUrl?: string; categorie?: string } = {},
  optiesArg?: { basisPad?: string; basisUrl?: string; categorie?: string },
): string {
  const isInstellingen =
    instellingenOfOpties &&
    typeof instellingenOfOpties === 'object' &&
    'commentsEnabled' in instellingenOfOpties;
  const opties = isInstellingen
    ? (optiesArg || {})
    : (instellingenOfOpties as { basisPad?: string; basisUrl?: string; categorie?: string });
  const taal: BouwerTaal = doc.site.taal === 'nl' ? 'nl' : 'uk';
  const uk = taal === 'uk';
  const basis = opties.basisPad ? opties.basisPad.replace(/\/+$/, '') : '';
  const gefilterd = posts.filter((p) => !opties.categorie || p.categorie === opties.categorie);
  const roosterHtml = gefilterd.length === 0
    ? `<p class="sb-blog-leeg">${escHtml(uk ? 'Поки що немає опублікованих статей.' : 'Nog geen gepubliceerde artikelen.')}</p>`
    : `<div class="sb-blog-rooster">${gefilterd
        .map((post) => {
          const href = `${basis}/post/${encodeURIComponent(post.slug)}`;
          const img = post.omslagUrl ? veiligeAfbeeldingSrc(post.omslagUrl) : '';
          const imgHtml = img ? `<img class="sb-blog-kaart-img" src="${escHtml(img)}" alt="${escHtml(post.titel)}" loading="lazy" />` : '';
          return `<article class="sb-blog-kaart" data-post-slug="${escHtml(post.slug)}">${imgHtml}<div class="sb-blog-meta"><span class="sb-blog-cat">${escHtml(post.categorie)}</span> · <span>${post.leestijdMin} ${escHtml(uk ? 'хв читання' : 'min leestijd')}</span></div><h3><a href="${escHtml(href)}">${escHtml(post.titel)}</a></h3>${post.samenvatting ? `<p>${escHtml(post.samenvatting)}</p>` : ''}<div class="sb-blog-kaart-voet"><span>${escHtml(post.auteurNaam)}</span> · <span>♥ ${post.likes}</span></div></article>`;
        })
        .join('\n')}</div>`;

  if (!isInstellingen) return roosterHtml;

  const thema = doc.site.thema;
  const basisUrl = opties.basisUrl ? opties.basisUrl.replace(/\/+$/, '') : '';
  const canonicalUrl = basisUrl ? `${basisUrl}/blog` : '';
  const terugHref = basis || '/';
  return `<!DOCTYPE html>
<html lang="${taal}">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escHtml(uk ? 'Блог' : 'Blog')} — ${escHtml(doc.site.titel)}</title>
${canonicalUrl ? `<link rel="canonical" href="${escHtml(canonicalUrl)}" />` : ''}
<style>:root{--sb-bg:${escHtml(thema.achtergrond)};--sb-surf:${escHtml(thema.oppervlak)};--sb-fg:${escHtml(thema.tekst)};--sb-muted:${escHtml(thema.gedempt)};--sb-pri:${escHtml(thema.primair)};--sb-line:${escHtml(thema.rand)};--sb-r:${thema.straalPx}px}*{box-sizing:border-box}body{margin:0;background:var(--sb-bg);color:var(--sb-fg);font-family:${thema.tekstLettertype};line-height:1.6}.sb-blog-wrap{max-width:980px;margin:0 auto;padding:32px 20px;display:grid;gap:24px}.sb-blog-nav a{color:var(--sb-pri);text-decoration:none;font-weight:600}.sb-blog-rooster{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:18px}.sb-blog-kaart{background:var(--sb-surf);border:1px solid var(--sb-line);border-radius:var(--sb-r);padding:18px;display:grid;gap:10px}.sb-blog-kaart-img{width:100%;height:170px;object-fit:cover;border-radius:8px}.sb-blog-kaart h3{margin:0;font-family:${thema.kopLettertype}}.sb-blog-kaart h3 a{color:var(--sb-fg);text-decoration:none}.sb-blog-meta,.sb-blog-kaart-voet{font-size:13px;color:var(--sb-muted)}.sb-blog-cat{display:inline-block;padding:2px 9px;border-radius:999px;background:var(--sb-pri);color:#fff;font-weight:600}</style>
</head>
<body>
<main class="sb-blog-wrap">
  <nav class="sb-blog-nav"><a href="${escHtml(terugHref)}">&larr; ${escHtml(doc.site.titel)}</a></nav>
  <h1>${escHtml(uk ? 'Блог' : 'Blog')}</h1>
  ${roosterHtml}
</main>
</body>
</html>`;
}

export function renderBlogPostBodyHtml(
  doc: SiteDocument,
  post: BlogBericht,
  reacties: readonly BlogReactie[],
  instellingen: BlogInstellingen,
  opties: { basisPad?: string; actieUrlReactie?: string; actieUrlInteractie?: string } = {},
): string {
  const taal: BouwerTaal = doc.site.taal === 'nl' ? 'nl' : 'uk';
  const uk = taal === 'uk';
  const basis = opties.basisPad ? opties.basisPad.replace(/\/+$/, '') : '';
  const terugHref = basis || '/';
  const actieReactie = opties.actieUrlReactie || '/api/vitrine/blog/reactie';
  const actieInteractie = opties.actieUrlInteractie || '/api/vitrine/blog/interactie';
  const omslag = post.omslagUrl ? veiligeAfbeeldingSrc(post.omslagUrl) : '';
  const omslagHtml = omslag ? `<figure class="sb-blog-omslag"><img src="${escHtml(omslag)}" alt="${escHtml(post.titel)}" loading="eager" /></figure>` : '';
  const schoneInhoud = sanitiseerRijkTekst(post.inhoudHtml);
  const datumStr = post.gepubliceerdOp ? post.gepubliceerdOp.slice(0, 10) : '';
  const tagsHtml = post.tags.length
    ? `<div class="sb-blog-tags">${post.tags.map((t) => `<span class="sb-blog-tag">#${escHtml(t)}</span>`).join(' ')}</div>`
    : '';

  const aanbodLinks = (post.aanbodSlugs || [])
    .map((s) => `<a class="sb-knop sb-blog-cta" href="${escHtml(basis)}/#aanbod-${encodeURIComponent(s)}">${escHtml(uk ? 'Переглянути пропозицію' : 'Bekijk aanbod')}: ${escHtml(s)}</a>`)
    .join(' ');
  const afspraakLink = post.afspraakSlug
    ? `<a class="sb-knop sb-blog-cta" href="/afspraak/${encodeURIComponent(post.afspraakSlug)}">${escHtml(uk ? 'Записатися на зустріч' : 'Afspraak maken')}</a>`
    : '';

  const goedgekeurd = reacties.filter((r) => r.status === 'goedgekeurd');
  const reactiesLijstHtml = goedgekeurd.length
    ? goedgekeurd
        .map(
          (r) =>
            `<li class="sb-blog-reactie-item"><strong>${escHtml(r.auteurNaam)}</strong>${r.beoordeling ? ` <span class="sb-blog-sterren">${'★'.repeat(r.beoordeling)}</span>` : ''} <time>${escHtml(r.aangemaaktOp.slice(0, 10))}</time><p>${escHtml(r.inhoud)}</p></li>`,
        )
        .join('')
    : `<li class="sb-blog-reactie-leeg">${escHtml(uk ? 'Коментарів ще немає. Будьте першим!' : 'Nog geen reacties. Wees de eerste!')}</li>`;

  const reactieFormHtml = instellingen.commentsEnabled
    ? `<form class="sb-blog-reactie-form" method="post" action="${escHtml(veiligeHref(actieReactie))}" data-sb-blog-reactie="true">
        <input type="hidden" name="siteId" value="${escHtml(post.siteId)}" />
        <input type="hidden" name="berichtId" value="${escHtml(post.id)}" />
        <input type="hidden" name="postSlug" value="${escHtml(post.slug)}" />
        <input type="text" name="__hp_website" value="" tabindex="-1" autocomplete="off" aria-hidden="true" style="position:absolute;left:-9999px;width:1px;height:1px;opacity:0" />
        <label><span>${escHtml(uk ? 'Ваше ім’я' : 'Uw naam')}</span><input type="text" name="auteurNaam" maxlength="120" ${instellingen.anonymousComments ? '' : 'required'} /></label>
        ${instellingen.anonymousComments ? '' : `<label><span>${escHtml(uk ? 'Ел. пошта' : 'E-mailadres')}</span><input type="email" name="auteurEmail" maxlength="254" required /></label>`}
        ${instellingen.ratingsEnabled ? `<label><span>${escHtml(uk ? 'Оцінка (1–5)' : 'Beoordeling (1–5)')}</span><select name="beoordeling"><option value="">—</option><option value="5">5 ★</option><option value="4">4 ★</option><option value="3">3 ★</option><option value="2">2 ★</option><option value="1">1 ★</option></select></label>` : ''}
        <label><span>${escHtml(uk ? 'Коментар' : 'Reactie')}</span><textarea name="inhoud" rows="3" required maxlength="4000"></textarea></label>
        <button type="submit" class="sb-knop">${escHtml(uk ? 'Надіслати коментар' : 'Reactie plaatsen')}</button>
      </form>`
    : `<p class="sb-blog-uit">${escHtml(uk ? 'Коментарі для цього сайту вимкнено.' : 'Reacties zijn uitgeschakeld voor deze site.')}</p>`;

  return `<main class="sb-blog-wrap" data-post-id="${escHtml(post.id)}" data-post-slug="${escHtml(post.slug)}">
  <nav class="sb-blog-nav"><a href="${escHtml(terugHref)}">&larr; ${escHtml(doc.site.titel)}</a></nav>
  <article class="sb-blog-artikel">
    <div class="sb-blog-meta">
      <span class="sb-blog-cat">${escHtml(post.categorie)}</span>
      ${datumStr ? ` · <time datetime="${escHtml(datumStr)}">${escHtml(datumStr)}</time>` : ''}
      · <span>${escHtml(post.auteurNaam)}</span>
      · <span>${post.leestijdMin} ${escHtml(uk ? 'хв читання' : 'min leestijd')}</span>
    </div>
    <h1 class="sb-blog-titel">${escHtml(post.titel)}</h1>
    ${post.samenvatting ? `<p class="sb-blog-lead">${escHtml(post.samenvatting)}</p>` : ''}
    ${omslagHtml}
    <div class="sb-blog-inhoud">${schoneInhoud}</div>
    ${tagsHtml}
    ${aanbodLinks || afspraakLink ? `<div class="sb-blog-acties">${aanbodLinks} ${afspraakLink}</div>` : ''}
    <div class="sb-blog-interactie">
      <span class="sb-blog-teller">${escHtml(uk ? 'Переглядів' : 'Weergaven')}: <strong>${post.weergaven}</strong></span>
      <form method="post" action="${escHtml(veiligeHref(actieInteractie))}" data-sb-blog-like="true">
        <input type="hidden" name="siteId" value="${escHtml(post.siteId)}" />
        <input type="hidden" name="berichtId" value="${escHtml(post.id)}" />
        <input type="hidden" name="postSlug" value="${escHtml(post.slug)}" />
        <input type="hidden" name="actie" value="like" />
        <button type="submit" class="sb-knop sb-like-knop">♥ ${escHtml(uk ? 'Подобається' : 'Vind ik leuk')} (<span>${post.likes}</span>)</button>
      </form>
    </div>
  </article>
  <section class="sb-blog-reacties" aria-label="${escHtml(uk ? 'Коментарі' : 'Reacties')}">
    <h2>${escHtml(uk ? 'Коментарі' : 'Reacties')} (${goedgekeurd.length})</h2>
    <ul class="sb-blog-reacties-lijst">${reactiesLijstHtml}</ul>
    ${reactieFormHtml}
  </section>
</main>`;
}

/** Рендерить повний HTML5-документ статті блогу з BlogPosting JSON-LD та без жодного inline <script>. */
export function renderBlogPostHtml(
  doc: SiteDocument,
  post: BlogBericht,
  reacties: readonly BlogReactie[],
  instellingen: BlogInstellingen,
  opties: { basisPad?: string; basisUrl?: string; actieUrlReactie?: string; actieUrlInteractie?: string } = {},
): string {
  const taal: BouwerTaal = doc.site.taal === 'nl' ? 'nl' : 'uk';
  const thema = doc.site.thema;
  const basisPad = opties.basisPad ? opties.basisPad.replace(/\/+$/, '') : '';
  const basisUrl = opties.basisUrl ? opties.basisUrl.replace(/\/+$/, '') : '';
  const canonicalUrl = basisUrl ? `${basisUrl}/post/${encodeURIComponent(post.slug)}` : '';
  const jsonLd = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    headline: post.titel,
    description: post.samenvatting,
    author: { '@type': 'Person', name: post.auteurNaam },
    datePublished: post.gepubliceerdOp || post.aangemaaktOp || new Date().toISOString(),
    ...(canonicalUrl ? { mainEntityOfPage: canonicalUrl } : {}),
    ...(post.omslagUrl ? { image: post.omslagUrl } : {}),
  }).replace(/<\//g, '<\\/');

  const body = renderBlogPostBodyHtml(doc, post, reacties, instellingen, {
    basisPad,
    actieUrlReactie: opties.actieUrlReactie,
    actieUrlInteractie: opties.actieUrlInteractie,
  });
  const externScript = basisPad !== '' || basisUrl !== ''
    ? `<script defer src="${escHtml(basisPad ? `${basisPad}/assets/site.js` : '/assets/site.js')}"></script>`
    : '';

  return `<!DOCTYPE html>
<html lang="${taal}">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escHtml(post.titel)} — ${escHtml(doc.site.titel)}</title>
<meta name="description" content="${escHtml(post.samenvatting || post.titel)}" />
${canonicalUrl ? `<link rel="canonical" href="${escHtml(canonicalUrl)}" />` : ''}
<script type="application/ld+json">${jsonLd}</script>
<style>:root{--sb-bg:${escHtml(thema.achtergrond)};--sb-surf:${escHtml(thema.oppervlak)};--sb-fg:${escHtml(thema.tekst)};--sb-muted:${escHtml(thema.gedempt)};--sb-pri:${escHtml(thema.primair)};--sb-line:${escHtml(thema.rand)};--sb-r:${thema.straalPx}px}*{box-sizing:border-box}body{margin:0;background:var(--sb-bg);color:var(--sb-fg);font-family:${thema.tekstLettertype};line-height:1.65}.sb-blog-wrap{max-width:820px;margin:0 auto;padding:32px 20px;display:grid;gap:28px}.sb-blog-nav a{color:var(--sb-pri);text-decoration:none;font-weight:600}.sb-blog-artikel,.sb-blog-reacties{background:var(--sb-surf);border:1px solid var(--sb-line);border-radius:var(--sb-r);padding:24px;display:grid;gap:14px}.sb-blog-titel{margin:0;font-family:${thema.kopLettertype};font-size:clamp(1.6rem,3.5vw,2.3rem)}.sb-blog-meta{font-size:13px;color:var(--sb-muted)}.sb-blog-cat{display:inline-block;padding:2px 9px;border-radius:999px;background:var(--sb-pri);color:#fff;font-weight:600}.sb-blog-omslag img{max-width:100%;border-radius:var(--sb-r)}.sb-blog-tags{display:flex;flex-wrap:wrap;gap:8px}.sb-blog-tag{padding:2px 10px;border-radius:999px;border:1px solid var(--sb-line);font-size:12px}.sb-blog-interactie{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;padding-top:12px;border-top:1px solid var(--sb-line)}.sb-knop{display:inline-flex;align-items:center;gap:6px;padding:9px 16px;border:0;border-radius:var(--sb-r);background:var(--sb-pri);color:#fff;font-weight:600;cursor:pointer;text-decoration:none}.sb-blog-reacties-lijst{list-style:none;margin:0;padding:0;display:grid;gap:10px}.sb-blog-reactie-item{padding:12px;border:1px solid var(--sb-line);border-radius:8px;background:var(--sb-bg)}.sb-blog-reactie-form{display:grid;gap:10px}.sb-blog-reactie-form label{display:grid;gap:4px;font-size:14px;font-weight:600}.sb-blog-reactie-form input,.sb-blog-reactie-form textarea,.sb-blog-reactie-form select{padding:9px 11px;border-radius:8px;border:1px solid var(--sb-line);font:inherit;background:var(--sb-bg);color:var(--sb-fg)}</style>
</head>
<body>
${body}
${externScript}
</body>
</html>`;
}

/** Генерує валідну RSS 2.0 XML-стрічку блогу. */
export function genereerRssXml(doc: SiteDocument, posts: readonly BlogBericht[], basisUrl: string): string {
  const basis = String(basisUrl || 'https://example.com').replace(/\/+$/, '');
  const gepubliceerd = posts.filter((p) => p.status === 'gepubliceerd');
  const itemsXml = gepubliceerd
    .map((p) => {
      const link = `${basis}/post/${encodeURIComponent(p.slug)}`;
      const pubDate = new Date(p.gepubliceerdOp || p.aangemaaktOp || Date.now()).toUTCString();
      return `<item><title>${escXml(p.titel)}</title><link>${escXml(link)}</link><guid isPermaLink="true">${escXml(link)}</guid><pubDate>${escXml(pubDate)}</pubDate><category>${escXml(p.categorie)}</category><description>${escXml(p.samenvatting || p.titel)}</description></item>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
<channel>
  <title>${escXml(doc.site.titel)}</title>
  <link>${escXml(basis)}/</link>
  <description>${escXml(doc.site.beschrijving || doc.site.titel)}</description>
  <language>${escXml(doc.site.taal === 'nl' ? 'nl' : 'uk')}</language>
  ${itemsXml}
</channel>
</rss>
`;
}

/** Генерує валідну Atom 1.0 XML-стрічку блогу. */
export function genereerAtomXml(doc: SiteDocument, posts: readonly BlogBericht[], basisUrl: string): string {
  const basis = String(basisUrl || 'https://example.com').replace(/\/+$/, '');
  const gepubliceerd = posts.filter((p) => p.status === 'gepubliceerd');
  const updated = gepubliceerd[0]?.gepubliceerdOp || new Date().toISOString();
  const entriesXml = gepubliceerd
    .map((p) => {
      const link = `${basis}/post/${encodeURIComponent(p.slug)}`;
      const upd = p.bijgewerktOp || p.gepubliceerdOp || new Date().toISOString();
      return `<entry><title>${escXml(p.titel)}</title><id>${escXml(link)}</id><link href="${escXml(link)}" /><updated>${escXml(upd)}</updated><author><name>${escXml(p.auteurNaam)}</name></author><summary>${escXml(p.samenvatting || p.titel)}</summary></entry>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>${escXml(doc.site.titel)}</title>
  <id>${escXml(basis)}/</id>
  <link href="${escXml(basis)}/atom.xml" rel="self" />
  <link href="${escXml(basis)}/" />
  <updated>${escXml(updated)}</updated>
  ${entriesXml}
</feed>
`;
}
