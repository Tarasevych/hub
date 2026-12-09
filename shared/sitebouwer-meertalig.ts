// SITEBOUWER-004 (Етап 4) — багатомовні відвідувацькі сайти: варіанти сторінок, перемикач мов, hreflang та структурований переклад.
// Чистий модуль: без node:*, без DOM, сумісний із базовою ES-бібліотекою.
import {
  SITEBOUWER_LIMIETEN,
  veiligeAfbeeldingSrc,
  veiligeHref,
  type SiteDocument,
  type SiteElement,
  type SitePagina,
  type SiteSectie,
} from './sitebouwer-model';

export const BEZOEKER_TALEN = ['uk', 'nl', 'en', 'de', 'fr', 'pl'] as const;
export type BezoekerTaal = (typeof BEZOEKER_TALEN)[number];

export const TAAL_LABELS: Readonly<Record<BezoekerTaal, { code: string; naam: string; kort: string }>> = {
  uk: { code: 'uk', naam: 'Українська', kort: 'UK' },
  nl: { code: 'nl', naam: 'Nederlands', kort: 'NL' },
  en: { code: 'en', naam: 'English', kort: 'EN' },
  de: { code: 'de', naam: 'Deutsch', kort: 'DE' },
  fr: { code: 'fr', naam: 'Français', kort: 'FR' },
  pl: { code: 'pl', naam: 'Polski', kort: 'PL' },
};

export interface ElementVertaling {
  tekst?: string;
  subtekst?: string;
  alt?: string;
  items?: Record<string, { titel?: string; tekst?: string }>;
}

export interface SectieVertaling {
  naam?: string;
  elementen?: Record<string, ElementVertaling>;
}

export interface PaginaVertaling {
  titel?: string;
  seoTitel?: string;
  seoBeschrijving?: string;
  secties?: Record<string, SectieVertaling>;
}

export interface SiteTaalVariant {
  taal: BezoekerTaal;
  actief: boolean;
  siteTitel?: string;
  siteBeschrijving?: string;
  paginas: Record<string, PaginaVertaling>;
}

export interface MeertaligConfig {
  hoofdTaal: BezoekerTaal;
  talen: BezoekerTaal[];
  varianten: Partial<Record<BezoekerTaal, SiteTaalVariant>>;
}

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s: unknown): string => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c] || c);

const knipVeiligTekst = (raw: unknown, max: number = SITEBOUWER_LIMIETEN.maxTekstLengte): string =>
  String(raw ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);

export const isBezoekerTaal = (v: unknown): v is BezoekerTaal =>
  typeof v === 'string' && (BEZOEKER_TALEN as readonly string[]).includes(v);

export function normaliseerMeertaligConfig(
  raw: unknown,
  standaardTaal: BezoekerTaal = 'uk',
): MeertaligConfig {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const hoofdTaal: BezoekerTaal = isBezoekerTaal(obj.hoofdTaal) ? obj.hoofdTaal : standaardTaal;
  const talenSet = new Set<BezoekerTaal>([hoofdTaal]);
  if (Array.isArray(obj.talen)) {
    for (const t of obj.talen) {
      if (isBezoekerTaal(t)) talenSet.add(t);
    }
  }
  const varianten: Partial<Record<BezoekerTaal, SiteTaalVariant>> = {};
  const ruwVar = obj.varianten && typeof obj.varianten === 'object'
    ? (obj.varianten as Record<string, unknown>)
    : {};
  for (const t of talenSet) {
    const v = ruwVar[t] && typeof ruwVar[t] === 'object' ? (ruwVar[t] as Record<string, unknown>) : null;
    if (v) {
      varianten[t] = {
        taal: t,
        actief: v.actief !== false,
        siteTitel: typeof v.siteTitel === 'string' ? knipVeiligTekst(v.siteTitel, 180) : undefined,
        siteBeschrijving: typeof v.siteBeschrijving === 'string' ? knipVeiligTekst(v.siteBeschrijving, 400) : undefined,
        paginas: v.paginas && typeof v.paginas === 'object' && !Array.isArray(v.paginas) ? (v.paginas as Record<string, PaginaVertaling>) : {},
      };
    }
  }
  return { hoofdTaal, talen: [...talenSet], varianten };
}

/** Застосовує мовний варіант до SiteDocument без мутації вхідного документа та зі збереженням усіх ID і безпечних URL. */
export function pasTaalVariantToeOpDocument(
  doc: SiteDocument,
  variant: SiteTaalVariant,
): SiteDocument {
  const pasElementToe = (el: SiteElement, sectieVar?: SectieVertaling): SiteElement => {
    const ev = sectieVar?.elementen?.[el.id];
    const nextEl: SiteElement = {
      ...el,
      ...(ev?.tekst !== undefined ? { tekst: knipVeiligTekst(ev.tekst) } : {}),
      ...(ev?.subtekst !== undefined ? { subtekst: knipVeiligTekst(ev.subtekst) } : {}),
      ...(ev?.alt !== undefined ? { alt: knipVeiligTekst(ev.alt, 300) } : {}),
      ...(el.src ? { src: veiligeAfbeeldingSrc(el.src) } : {}),
      ...(el.actie ? {
        actie: {
          ...el.actie,
          doel: el.actie.soort === 'url' ? veiligeHref(el.actie.doel) : el.actie.doel,
        },
      } : {}),
      ...(el.items ? {
        items: el.items.map((it) => {
          const iv = ev?.items?.[it.id];
          return {
            ...it,
            ...(iv?.titel !== undefined ? { titel: knipVeiligTekst(iv.titel, 200) } : {}),
            ...(iv?.tekst !== undefined ? { tekst: el.soort === 'menu' ? veiligeHref(it.tekst || '#') : knipVeiligTekst(iv.tekst, 600) } : {}),
          };
        }),
      } : {}),
      ...(el.kinderen ? {
        kinderen: el.kinderen.map((k) => pasElementToe(k, sectieVar)),
      } : {}),
    };
    return nextEl;
  };

  const pasSectieToe = (sec: SiteSectie, pagVar?: PaginaVertaling): SiteSectie => {
    const sv = pagVar?.secties?.[sec.id];
    return {
      ...sec,
      naam: sv?.naam !== undefined ? knipVeiligTekst(sv.naam, 120) : sec.naam,
      kinderen: sec.kinderen.map((k) => pasElementToe(k, sv)),
    };
  };

  const nextPaginas: SitePagina[] = doc.paginas.map((p) => {
    const pv = variant.paginas[p.id] ?? variant.paginas[p.pad];
    if (!pv) return p;
    return {
      ...p,
      titel: pv.titel !== undefined ? knipVeiligTekst(pv.titel, 180) : p.titel,
      seo: {
        ...p.seo,
        titel: pv.seoTitel !== undefined ? knipVeiligTekst(pv.seoTitel, 180) : p.seo.titel,
        beschrijving: pv.seoBeschrijving !== undefined ? knipVeiligTekst(pv.seoBeschrijving, 400) : p.seo.beschrijving,
      },
      secties: p.secties.map((s) => pasSectieToe(s, pv)),
    };
  });

  return {
    ...doc,
    site: {
      ...doc.site,
      taal: variant.taal === 'nl' ? 'nl' : variant.taal === 'uk' ? 'uk' : doc.site.taal,
      titel: variant.siteTitel ? knipVeiligTekst(variant.siteTitel, 180) : doc.site.titel,
      beschrijving: variant.siteBeschrijving ? knipVeiligTekst(variant.siteBeschrijving, 400) : doc.site.beschrijving,
    },
    paginas: nextPaginas,
  };
}

/** Будує доступний HTML/CSS-перемикач мов для відвідувачів сайту без <script> та !important. */
export function bouwTaalWisselaarHtmlEnCss(opties: {
  actieveTaal: BezoekerTaal;
  beschikbareTalen: readonly BezoekerTaal[];
  padPerTaal?: Partial<Record<BezoekerTaal, string>>;
  basisPad?: string;
}): { html: string; css: string } {
  const talen = opties.beschikbareTalen.length ? [...new Set(opties.beschikbareTalen)] : [opties.actieveTaal];
  const basisPad = (opties.basisPad || '').replace(/\/+$/, '');
  const ariaLabel = opties.actieveTaal === 'uk' ? 'Вибір мови сайту' : 'Taalkeuze van de site';

  const links = talen.map((t) => {
    const info = TAAL_LABELS[t];
    const doel = opties.padPerTaal?.[t] ?? (basisPad ? `${basisPad}/${t}/` : `/${t}/`);
    const href = veiligeHref(doel);
    const actief = t === opties.actieveTaal;
    return `<a class="sb-taal-link${actief ? ' is-actief' : ''}" href="${esc(href)}" hreflang="${esc(info.code)}" lang="${esc(info.code)}"${actief ? ' aria-current="page"' : ''}>${esc(info.kort)} · ${esc(info.naam)}</a>`;
  });

  const css = [
    '.sb-taal-wisselaar{display:inline-flex;flex-wrap:wrap;align-items:center;gap:6px}',
    '.sb-taal-link{display:inline-flex;align-items:center;padding:5px 10px;border-radius:999px;border:1px solid rgba(148,163,184,.4);font-size:13px;font-weight:600;text-decoration:none;color:inherit;opacity:.82}',
    '.sb-taal-link:hover,.sb-taal-link.is-actief{opacity:1;border-color:currentColor}',
  ].join('\n');

  return {
    html: `<nav class="sb-taal-wisselaar" aria-label="${esc(ariaLabel)}">${links.join('')}</nav>`,
    css,
  };
}

/** Генерує метадані <link rel="alternate" hreflang="..." /> для пошукової індексації багатомовних сторінок. */
export function bouwHreflangLinksHtml(opties: {
  talen: readonly BezoekerTaal[];
  basisUrl: string;
  paginaPad: string;
  hoofdTaal?: BezoekerTaal;
}): string {
  const ruweBasis = String(opties.basisUrl || '').replace(/\/+$/, '');
  const basis = ruweBasis && /^https?:\/\//i.test(ruweBasis) ? ruweBasis : '';
  const schoonPad = opties.paginaPad === '/' ? '/' : `/${String(opties.paginaPad || '').replace(/^\/+|\/+$/g, '')}/`;
  const hoofd = opties.hoofdTaal ?? opties.talen[0] ?? 'uk';
  const uniek = [...new Set(opties.talen)];
  if (!uniek.length) return '';

  const maakUrl = (t: BezoekerTaal) => {
    const rel = t === hoofd ? schoonPad : `/${t}${schoonPad === '/' ? '/' : schoonPad}`;
    return basis ? `${basis}${rel}` : rel;
  };

  const regels = uniek.map(
    (t) => `<link rel="alternate" hreflang="${esc(t)}" href="${esc(maakUrl(t))}" />`,
  );
  regels.push(`<link rel="alternate" hreflang="x-default" href="${esc(maakUrl(hoofd))}" />`);
  return regels.join('\n');
}

const OFFLINE_TERMEN: ReadonlyArray<Record<BezoekerTaal, string>> = [
  { uk: 'Головна', nl: 'Start', en: 'Home', de: 'Startseite', fr: 'Accueil', pl: 'Strona główna' },
  { uk: 'Послуги', nl: 'Diensten', en: 'Services', de: 'Leistungen', fr: 'Services', pl: 'Usługi' },
  { uk: 'Тарифи', nl: 'Tarieven', en: 'Pricing', de: 'Preise', fr: 'Tarifs', pl: 'Cennik' },
  { uk: 'Контакти', nl: 'Contact', en: 'Contact', de: 'Kontakt', fr: 'Contact', pl: 'Kontakt' },
  { uk: 'Про нас', nl: 'Over ons', en: 'About us', de: 'Über uns', fr: 'À propos', pl: 'O nas' },
  { uk: 'Галерея', nl: 'Galerij', en: 'Gallery', de: 'Galerie', fr: 'Galerie', pl: 'Galeria' },
  { uk: 'Часті запитання', nl: 'Veelgestelde vragen', en: 'FAQ', de: 'Häufige Fragen', fr: 'FAQ', pl: 'Pytania i odpowiedzi' },
  { uk: 'Розпочати зараз', nl: 'Nu starten', en: 'Get started', de: 'Jetzt starten', fr: 'Commencer', pl: 'Zacznij teraz' },
  { uk: 'Зв’язатися', nl: 'Contact', en: 'Contact us', de: 'Kontaktieren', fr: 'Nous contacter', pl: 'Skontaktuj się' },
  { uk: 'Надіслати', nl: 'Verzenden', en: 'Send', de: 'Senden', fr: 'Envoyer', pl: 'Wyślij' },
  { uk: 'Залишити заявку', nl: 'Aanvraag versturen', en: 'Send request', de: 'Anfrage senden', fr: 'Envoyer une demande', pl: 'Wyślij zgłoszenie' },
  { uk: 'Надіслати повідомлення', nl: 'Bericht verzenden', en: 'Send message', de: 'Nachricht senden', fr: 'Envoyer le message', pl: 'Wyślij wiadomość' },
  { uk: 'Ваше ім’я', nl: 'Uw naam', en: 'Your name', de: 'Ihr Name', fr: 'Votre nom', pl: 'Twoje imię' },
  { uk: 'Електронна пошта', nl: 'E-mailadres', en: 'Email address', de: 'E-Mail-Adresse', fr: 'Adresse e-mail', pl: 'Adres e-mail' },
  { uk: 'Повідомлення', nl: 'Bericht', en: 'Message', de: 'Nachricht', fr: 'Message', pl: 'Wiadomość' },
  { uk: 'Нова сторінка', nl: 'Nieuwe pagina', en: 'New page', de: 'Neue Seite', fr: 'Nouvelle page', pl: 'Nowa strona' },
];

function vertaalTerm(
  tekst: string,
  bronTaal: BezoekerTaal,
  doelTaal: BezoekerTaal,
  extra?: Record<string, string>,
): string {
  const schoon = tekst.trim();
  if (!schoon || bronTaal === doelTaal) return tekst;
  if (extra && Object.prototype.hasOwnProperty.call(extra, schoon) && typeof extra[schoon] === 'string') return extra[schoon];
  const laag = schoon.toLowerCase();
  for (const rij of OFFLINE_TERMEN) {
    if (rij[bronTaal].toLowerCase() === laag) return rij[doelTaal];
  }
  return tekst;
}

/** Витягує текстову структуру сторінки для перекладу (офлайн-словник + payload для ШІ) без втрати ID і URL. */
export function vertaalPaginaStructuur(
  pagina: SitePagina,
  bronTaal: BezoekerTaal,
  doelTaal: BezoekerTaal,
  opties: { extraWoordenboek?: Record<string, string> } = {},
): {
  vertaling: PaginaVertaling;
  tekstLijst: Array<{ sleutel: string; bron: string }>;
  aiOpdrachtPayload: {
    bronTaal: BezoekerTaal;
    doelTaal: BezoekerTaal;
    paginaId: string;
    items: Array<{ sleutel: string; tekst: string }>;
  };
} {
  const extra = opties.extraWoordenboek;
  const tekstLijst: Array<{ sleutel: string; bron: string }> = [];
  const sectiesVar: Record<string, SectieVertaling> = {};

  const voegItem = (sleutel: string, bron: string): string => {
    if (bron.trim()) tekstLijst.push({ sleutel, bron });
    return vertaalTerm(bron, bronTaal, doelTaal, extra);
  };

  const vertaalEl = (el: SiteElement, elMap: Record<string, ElementVertaling>) => {
    const ev: ElementVertaling = {};
    if (el.tekst) ev.tekst = voegItem(`el:${el.id}:tekst`, el.tekst);
    if (el.subtekst) ev.subtekst = voegItem(`el:${el.id}:subtekst`, el.subtekst);
    if (el.alt) ev.alt = voegItem(`el:${el.id}:alt`, el.alt);
    if (el.items?.length) {
      const itemsMap: Record<string, { titel?: string; tekst?: string }> = {};
      for (const it of el.items) {
        const iv: { titel?: string; tekst?: string } = {};
        if (it.titel) iv.titel = voegItem(`item:${el.id}:${it.id}:titel`, it.titel);
        if (it.tekst && el.soort !== 'menu') {
          iv.tekst = voegItem(`item:${el.id}:${it.id}:tekst`, it.tekst);
        }
        itemsMap[it.id] = iv;
      }
      ev.items = itemsMap;
    }
    elMap[el.id] = ev;
    if (el.kinderen?.length) {
      for (const k of el.kinderen) vertaalEl(k, elMap);
    }
  };

  for (const sec of pagina.secties) {
    const elMap: Record<string, ElementVertaling> = {};
    for (const el of sec.kinderen) vertaalEl(el, elMap);
    sectiesVar[sec.id] = {
      naam: voegItem(`sec:${sec.id}:naam`, sec.naam),
      elementen: elMap,
    };
  }

  const vertaling: PaginaVertaling = {
    titel: voegItem('pagina:titel', pagina.titel),
    seoTitel: voegItem('pagina:seoTitel', pagina.seo.titel || pagina.titel),
    seoBeschrijving: voegItem('pagina:seoBeschrijving', pagina.seo.beschrijving || ''),
    secties: sectiesVar,
  };

  return {
    vertaling,
    tekstLijst,
    aiOpdrachtPayload: {
      bronTaal,
      doelTaal,
      paginaId: pagina.id,
      items: tekstLijst.map((t) => ({ sleutel: t.sleutel, tekst: t.bron })),
    },
  };
}
