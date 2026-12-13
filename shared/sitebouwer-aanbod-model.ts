// AANBOD-001 — чиста модель карток вітрини товарів та послуг у SiteBouwer (без окремого магазину чи кошика).
// Pure module (geen node:*, geen DOM, geen vlaggen-import): працює в браузері, на сервері та в тестах.
import { normaliseerSlug, type BouwerTaal } from './sitebouwer-model';

export const SITEBOUWER_AANBOD_VLAG = 'sitebouwer-aanbod-v1';

export const AANBOD_SOORTEN = ['product', 'dienst'] as const;
export type AanbodSoort = (typeof AANBOD_SOORTEN)[number];

export const AANBOD_BESTEL_DOELEN = ['crm', 'afspraak'] as const;
export type AanbodBestelDoel = (typeof AANBOD_BESTEL_DOELEN)[number];

export interface AanbodKaartItem {
  id: string;
  siteId: string;
  slug: string;
  titel: string;
  samenvatting: string;
  soort: AanbodSoort;
  prijsCent: number;
  valuta: string;
  bestelDoel: AanbodBestelDoel;
  afspraakSlug: string;
  actief: boolean;
  volgorde: number;
  aangemaaktOp?: string;
  bijgewerktOp?: string;
}

export interface AanbodKaartInvoer {
  id?: string;
  slug?: string;
  titel: string;
  samenvatting?: string;
  soort?: AanbodSoort;
  prijsCent?: number;
  valuta?: string;
  bestelDoel?: AanbodBestelDoel;
  afspraakSlug?: string;
  actief?: boolean;
  volgorde?: number;
}

export interface AanbodBestellingInvoer {
  siteId?: string;
  siteSlug?: string;
  itemId?: string;
  itemSlug?: string;
  klantNaam?: string;
  klantEmail?: string;
  klantTelefoon?: string;
  organisatie?: string;
  opmerking?: string;
  bronPad?: string;
  honeypot?: string;
}

const SLUG_RE = /^[a-z0-9]([a-z0-9_-]{0,62}[a-z0-9])?$/;
const VALUTA_RE = /^[A-Z]{3}$/;
const CTRL_RE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;
const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export const escAanbodHtml = (v: unknown): string => String(v ?? '').replace(/[&<>"']/g, (c) => ESC[c] || c);

function schoonTekst(ruw: unknown, maxLen: number): string {
  return String(ruw ?? '')
    .replace(CTRL_RE, '')
    .trim()
    .slice(0, maxLen);
}

/** Нормалізує безпечний ідентифікатор картки чи сторінки бронювання (лише a-z, 0-9, -, _). */
export function normaliseerAanbodSlug(ruw: unknown, fallback = 'aanbod'): string {
  const bron = String(ruw ?? '').trim();
  if (!bron) return fallback;
  const genorm = normaliseerSlug(bron).replace(/[^a-z0-9_-]+/g, '-').replace(/^[-_]+|[-_]+$/g, '').slice(0, 64);
  if (!genorm) return fallback;
  if (genorm.length === 1) return `${genorm}-1`;
  return SLUG_RE.test(genorm) ? genorm : fallback;
}

/** Перевіряє і нормалізує slug сторінки бронювання (лише безпечний сегмент без шляхів або параметрів). */
export function normaliseerAfspraakSlug(ruw: unknown): string {
  const schoon = String(ruw ?? '').trim().toLowerCase();
  if (!schoon) return '';
  if (/[/?#\\\s:]|\.\./.test(schoon)) return '';
  return SLUG_RE.test(schoon) ? schoon : '';
}

export function isGeldigAanbodSlug(slug: unknown): slug is string {
  return typeof slug === 'string' && SLUG_RE.test(slug);
}

/** Форматує ціну в центах для інтерфейсу й картки вітрини. */
export function formatteerAanbodPrijs(prijsCent: number, valuta = 'EUR', taal: BouwerTaal = 'uk'): string {
  const cent = Number.isFinite(prijsCent) ? Math.max(0, Math.round(prijsCent)) : 0;
  if (cent === 0) {
    return taal === 'uk' ? 'За домовленістю' : 'Op aanvraag';
  }
  const bedrag = (cent / 100).toFixed(2).replace('.', ',');
  const code = VALUTA_RE.test(String(valuta || '').toUpperCase()) ? String(valuta).toUpperCase() : 'EUR';
  if (code === 'EUR') return `€ ${bedrag}`;
  if (code === 'UAH') return `${bedrag} ₴`;
  if (code === 'USD') return `$ ${bedrag}`;
  return `${bedrag} ${code}`;
}

export type AanbodValidatieUitkomst =
  | {
      ok: true;
      waarde: {
        slug: string;
        titel: string;
        samenvatting: string;
        soort: AanbodSoort;
        prijsCent: number;
        valuta: string;
        bestelDoel: AanbodBestelDoel;
        afspraakSlug: string;
        actief: boolean;
        volgorde: number;
      };
    }
  | { ok: false; code: string; fouten: string[] };

/** Перевіряє й нормалізує картку пропозиції перед збереженням на сервері або в студії. */
export function valideerAanbodInvoer(invoer: AanbodKaartInvoer): AanbodValidatieUitkomst {
  const fouten: string[] = [];
  const titel = schoonTekst(invoer?.titel, 140);
  if (!titel) {
    fouten.push('TITEL_VEREIST');
  }

  const samenvatting = schoonTekst(invoer?.samenvatting ?? '', 600);
  const soort: AanbodSoort = invoer?.soort === 'product' ? 'product' : invoer?.soort === 'dienst' || invoer?.soort === undefined ? 'dienst' : 'dienst';
  if (invoer?.soort !== undefined && invoer.soort !== 'product' && invoer.soort !== 'dienst') {
    fouten.push('SOORT_ONGELDIG');
  }

  const bestelDoel: AanbodBestelDoel = invoer?.bestelDoel === 'afspraak' ? 'afspraak' : 'crm';
  if (invoer?.bestelDoel !== undefined && invoer.bestelDoel !== 'crm' && invoer.bestelDoel !== 'afspraak') {
    fouten.push('BESTEL_DOEL_ONGELDIG');
  }

  const rawPrijs = invoer?.prijsCent ?? 0;
  const prijsCent = typeof rawPrijs === 'number' && Number.isFinite(rawPrijs) ? Math.round(rawPrijs) : NaN;
  if (!Number.isInteger(prijsCent) || prijsCent < 0 || prijsCent > 100_000_000) {
    fouten.push('PRIJS_ONGELDIG');
  }

  const valuta = String(invoer?.valuta || 'EUR').trim().toUpperCase();
  if (!VALUTA_RE.test(valuta)) {
    fouten.push('VALUTA_ONGELDIG');
  }

  const slug = invoer?.slug?.trim()
    ? normaliseerAanbodSlug(invoer.slug, '')
    : normaliseerAanbodSlug(titel, 'aanbod-1');
  if (!slug || !SLUG_RE.test(slug)) {
    fouten.push('SLUG_ONGELDIG');
  }

  let afspraakSlug = '';
  if (bestelDoel === 'afspraak') {
    afspraakSlug = normaliseerAfspraakSlug(invoer?.afspraakSlug);
    if (!afspraakSlug) {
      fouten.push('AFSPRAAK_SLUG_ONGELDIG');
    }
  } else if (invoer?.afspraakSlug) {
    afspraakSlug = normaliseerAfspraakSlug(invoer.afspraakSlug);
  }

  const rawVolgorde = invoer?.volgorde ?? 0;
  const volgorde = typeof rawVolgorde === 'number' && Number.isFinite(rawVolgorde) ? Math.trunc(rawVolgorde) : 0;

  if (fouten.length > 0) {
    return { ok: false, code: fouten[0], fouten };
  }

  return {
    ok: true,
    waarde: {
      slug,
      titel,
      samenvatting,
      soort,
      prijsCent,
      valuta,
      bestelDoel,
      afspraakSlug,
      actief: invoer?.actief !== false,
      volgorde,
    },
  };
}

export type BestellingValidatieUitkomst =
  | {
      ok: true;
      isSpam: false;
      waarde: {
        klantNaam: string;
        klantEmail: string;
        klantTelefoon: string;
        organisatie: string;
        opmerking: string;
        bronPad: string;
      };
    }
  | { ok: false; isSpam: boolean; code: string; fouten: string[] };

/** Перевіряє вхідні контактні дані відвідувача при замовленні з картки вітрини. */
export function valideerAanbodBestelling(invoer: Record<string, unknown>): BestellingValidatieUitkomst {
  const hp = schoonTekst(invoer.honeypot ?? invoer.website ?? invoer._hp ?? '', 120);
  if (hp) {
    return { ok: false, isSpam: true, code: 'HONEYPOT_GETRIGGERD', fouten: ['HONEYPOT_GETRIGGERD'] };
  }

  const fouten: string[] = [];
  const klantNaam = schoonTekst(invoer.klantNaam ?? invoer.naam, 180);
  if (!klantNaam) fouten.push('KLANT_NAAM_VEREIST');

  const klantEmail = schoonTekst(invoer.klantEmail ?? invoer.email ?? invoer.mail, 254).toLowerCase();
  if (klantEmail && !EMAIL_RE.test(klantEmail)) {
    fouten.push('KLANT_EMAIL_ONGELDIG');
  }

  const klantTelefoon = schoonTekst(invoer.klantTelefoon ?? invoer.telefoon, 80);
  const organisatie = schoonTekst(invoer.organisatie, 200);
  const opmerking = schoonTekst(invoer.opmerking ?? invoer.tekst, 2000);
  const bronPadRaw = schoonTekst(invoer.bronPad ?? '/', 240);
  const bronPad = bronPadRaw.startsWith('/') && !bronPadRaw.startsWith('//') ? bronPadRaw : '/';

  if (fouten.length > 0) {
    return { ok: false, isSpam: false, code: fouten[0], fouten };
  }

  return {
    ok: true,
    isSpam: false,
    waarde: {
      klantNaam,
      klantEmail,
      klantTelefoon,
      organisatie,
      opmerking,
      bronPad,
    },
  };
}

/** Будує безпечний шлях переходу в модуль бронювання (підзадача A) для картки з bestelDoel = 'afspraak'. */
export function bouwAfspraakHrefVoorAanbod(item: Pick<AanbodKaartItem, 'bestelDoel' | 'afspraakSlug' | 'slug'>): string | null {
  if (item.bestelDoel !== 'afspraak') return null;
  const afspraakSlug = normaliseerAfspraakSlug(item.afspraakSlug);
  const itemSlug = isGeldigAanbodSlug(item.slug) ? item.slug : normaliseerAanbodSlug(item.slug, '');
  if (!afspraakSlug || !itemSlug) return null;
  return `/afspraak/${encodeURIComponent(afspraakSlug)}?aanbod=${encodeURIComponent(itemSlug)}`;
}

export interface RenderAanbodOpties {
  taal?: BouwerTaal;
  siteId?: string;
  siteSlug?: string;
  actieUrl?: string;
  bronPad?: string;
}

/**
 * Рендерить безпечну статичну HTML-картку товару/послуги без XSS, без inline JS і в межах суворого VITRINE_CSP.
 * Картка не дублює магазин/кошик: для 'afspraak' веде прямо на /afspraak/<slug>, для 'crm' — надсилає форму в CRM.
 */
export function renderAanbodKaartHtml(item: AanbodKaartItem, opties: RenderAanbodOpties = {}): string {
  const taal: BouwerTaal = opties.taal === 'nl' ? 'nl' : 'uk';
  const uk = taal === 'uk';
  const soortLabel = item.soort === 'product'
    ? (uk ? 'Товар' : 'Product')
    : (uk ? 'Послуга' : 'Dienst');
  const prijsLabel = formatteerAanbodPrijs(item.prijsCent, item.valuta, taal);
  const knopTekst = item.bestelDoel === 'afspraak'
    ? (uk ? 'Забронювати' : 'Afspraak maken')
    : (uk ? 'Замовити' : 'Bestellen');

  const afspraakHref = bouwAfspraakHrefVoorAanbod(item);
  const actieUrl = opties.actieUrl && opties.actieUrl.startsWith('/') && !opties.actieUrl.startsWith('//')
    ? opties.actieUrl
    : '/api/vitrine/aanbod/bestellen';

  let actieHtml = '';
  if (item.bestelDoel === 'afspraak' && afspraakHref) {
    actieHtml = `<a class="sb-knop sb-aanbod-knop" href="${escAanbodHtml(afspraakHref)}">${escAanbodHtml(knopTekst)}</a>`;
  } else {
    actieHtml = [
      `<form class="sb-aanbod-form" method="post" action="${escAanbodHtml(actieUrl)}">`,
      opties.siteId ? `<input type="hidden" name="siteId" value="${escAanbodHtml(opties.siteId)}" />` : '',
      opties.siteSlug ? `<input type="hidden" name="siteSlug" value="${escAanbodHtml(opties.siteSlug)}" />` : '',
      `<input type="hidden" name="itemSlug" value="${escAanbodHtml(item.slug)}" />`,
      `<input type="hidden" name="bronPad" value="${escAanbodHtml(opties.bronPad || '/')}" />`,
      `<input type="text" name="website" value="" tabindex="-1" autocomplete="off" aria-hidden="true" style="position:absolute;left:-9999px;width:1px;height:1px;opacity:0" />`,
      `<label class="sb-aanbod-veld"><span>${escAanbodHtml(uk ? 'Ваше ім’я' : 'Uw naam')}</span><input type="text" name="klantNaam" required maxlength="180" /></label>`,
      `<label class="sb-aanbod-veld"><span>${escAanbodHtml(uk ? 'Ел. пошта' : 'E-mailadres')}</span><input type="email" name="klantEmail" maxlength="254" /></label>`,
      `<label class="sb-aanbod-veld"><span>${escAanbodHtml(uk ? 'Телефон або коментар' : 'Telefoon of opmerking')}</span><input type="text" name="opmerking" maxlength="600" /></label>`,
      `<button type="submit" class="sb-knop sb-aanbod-knop">${escAanbodHtml(knopTekst)}</button>`,
      `</form>`,
    ].join('');
  }

  return `<article class="sb-kaart sb-aanbod-kaart" data-aanbod-slug="${escAanbodHtml(item.slug)}" data-bestel-doel="${escAanbodHtml(item.bestelDoel)}">
  <div class="sb-aanbod-kop">
    <span class="sb-aanbod-badge">${escAanbodHtml(soortLabel)}</span>
    <strong class="sb-aanbod-prijs">${escAanbodHtml(prijsLabel)}</strong>
  </div>
  <h3 class="sb-aanbod-titel">${escAanbodHtml(item.titel)}</h3>
  ${item.samenvatting ? `<p class="sb-aanbod-tekst">${escAanbodHtml(item.samenvatting)}</p>` : ''}
  ${actieHtml}
</article>`;
}

/** Рендерить сітку активних карток вітрини товарів/послуг. */
export function renderAanbodLijstHtml(items: readonly AanbodKaartItem[], opties: RenderAanbodOpties = {}): string {
  const actief = items.filter((it) => it.actief !== false);
  if (actief.length === 0) return '';
  return `<div class="sb-aanbod-rooster">${actief.map((it) => renderAanbodKaartHtml(it, opties)).join('\n')}</div>`;
}
