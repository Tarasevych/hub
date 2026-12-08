// Paginabouwer — open BYOS-pakket (export/import) en statische HTML+CSS+zandbak-uitvoercompiler.
// Zuiver TypeScript zonder DOM-, React- of Node-afhankelijkheden.

import {
  COLLECTIE_SLUG_RE,
  PAGINABOUWER_LIMIETEN,
  RUIMTE_SLUG_RE,
  isVeiligeKleur,
  isVeiligeUrl,
  normaliseerBladBoom,
  normaliseerSiteThema,
  schoonTekst,
  type BladBoom,
  type BouwerActie,
  type BouwerKleurVlak,
  type BouwerKnoop,
  type BouwerStijl,
  type SiteThema,
} from './paginabouwer-model';
import type { BouwerTaal } from './paginabouwer-sjablonen';

export interface PaginabouwerPakketBlad {
  padSlug: string;
  titel: string;
  isStartpagina: boolean;
  volgorde: number;
  boom: BladBoom;
  seo?: Record<string, string>;
}

export interface PaginabouwerPakketCollectie {
  slug: string;
  naam: string;
  soort: 'collectie' | 'inzendingen';
  velden: unknown[];
  rijen: Array<{
    waarden: Record<string, unknown>;
    gepubliceerd: boolean;
    volgorde: number;
  }>;
}

export interface PaginabouwerPakket {
  formaat: 'mijn-ruimte-paginabouwer-v1';
  geexporteerdOp: string;
  titel: string;
  beschrijving: string;
  slug: string;
  thema: SiteThema;
  seo: Record<string, string>;
  bladen: PaginabouwerPakketBlad[];
  collecties: PaginabouwerPakketCollectie[];
}

export const ZANDBAK_HULP_SCRIPT = `(() => {
  const slots = document.querySelectorAll('.pb-zandbak-slot');
  const urls = [];
  for (const slot of slots) {
    const dataEl = slot.querySelector('.pb-zandbak-data');
    const frame = slot.querySelector('.pb-zandbak-frame');
    if (!dataEl || !frame) continue;
    let payload;
    try {
      payload = JSON.parse(dataEl.textContent || '{}');
    } catch {
      continue;
    }
    const css = String(payload.css || '').replace(/<\\/style/gi, '<\\\\/style');
    const html = String(payload.html || '');
    const js = String(payload.js || '').replace(/<\\/script/gi, '<\\\\/script');
    const doc = [
      '<!doctype html><html><head><meta charset="utf-8">',
      '<meta http-equiv="Content-Security-Policy" content="default-src \\'none\\'; style-src \\'unsafe-inline\\'; script-src \\'unsafe-inline\\'; img-src data: https:; font-src data: https:;">',
      '<style>' + css + '</style></head><body>',
      html,
      js ? '<script>' + js + '</scr' + 'ipt>' : '',
      '</body></html>',
    ].join('');
    const blob = new Blob([doc], { type: 'text/html;charset=utf-8' });
    const blobUrl = URL.createObjectURL(blob);
    urls.push(blobUrl);
    frame.setAttribute('src', blobUrl);
  }
  window.addEventListener('pagehide', () => {
    for (const u of urls) URL.revokeObjectURL(u);
  });
})();
`;

export function escapeHtml(waarde: unknown): string {
  const s = typeof waarde === 'string' ? waarde : String(waarde ?? '');
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function schoonPadSlug(raw: unknown, terug = 'start'): string {
  if (typeof raw !== 'string') return terug;
  const s = raw.trim().toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/^-+|-+$/g, '').slice(0, 62);
  return /^[a-z0-9][a-z0-9-]{0,62}$/.test(s) ? s : terug;
}

export function schoonCollectieSlug(raw: unknown, fallback = 'collectie'): string {
  const veiligTerug = COLLECTIE_SLUG_RE.test(fallback) ? fallback : 'collectie';
  if (typeof raw !== 'string') return veiligTerug;
  const s = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '-')
    .replace(/^[_-]+|[_-]+$/g, '')
    .slice(0, 63);
  return COLLECTIE_SLUG_RE.test(s) ? s : veiligTerug;
}

export function schoonRuimteSlug(raw: unknown, fallback = 'mijn-site'): string {
  const veiligTerug = RUIMTE_SLUG_RE.test(fallback) ? fallback : 'mijn-site';
  if (typeof raw !== 'string') return veiligTerug;
  const s = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 63);
  return RUIMTE_SLUG_RE.test(s) ? s : veiligTerug;
}

function schoonSeoRecord(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const uit: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!/^[a-zA-Z0-9_-]{1,40}$/.test(k)) continue;
    if (typeof v === 'string') {
      const s = schoonTekst(v, 500);
      if (s) uit[k] = s;
    }
  }
  return uit;
}

function schoonWaardenRecord(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const uit: Record<string, unknown> = {};
  let teller = 0;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (teller >= 40) break;
    if (!/^[a-zA-Z0-9_-]{1,40}$/.test(k) || k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
    if (typeof v === 'string') uit[k] = schoonTekst(v, 4000);
    else if (typeof v === 'number' && Number.isFinite(v)) uit[k] = v;
    else if (typeof v === 'boolean') uit[k] = v;
    teller += 1;
  }
  return uit;
}

export function exporteerPakket(invoer: {
  titel: string;
  beschrijving?: string;
  slug: string;
  thema: SiteThema;
  seo?: Record<string, string>;
  bladen: Array<{
    padSlug: string;
    titel: string;
    isStartpagina: boolean;
    volgorde: number;
    boom: BladBoom;
    seo?: Record<string, string>;
  }>;
  collecties?: Array<{
    slug: string;
    naam: string;
    soort: 'collectie' | 'inzendingen';
    velden: unknown[];
    rijen: Array<{ waarden: Record<string, unknown>; gepubliceerd: boolean; volgorde: number }>;
  }>;
}): PaginabouwerPakket {
  const bladen: PaginabouwerPakketBlad[] = invoer.bladen
    .slice(0, PAGINABOUWER_LIMIETEN.maxBladenPerRuimte)
    .map((b, idx) => ({
      padSlug: schoonPadSlug(b.padSlug, idx === 0 ? 'start' : `blad-${idx + 1}`),
      titel: schoonTekst(b.titel, 160) || `Blad ${idx + 1}`,
      isStartpagina: b.isStartpagina === true,
      volgorde: typeof b.volgorde === 'number' && Number.isFinite(b.volgorde) ? Math.round(b.volgorde) : idx,
      boom: normaliseerBladBoom(b.boom),
      ...(b.seo ? { seo: schoonSeoRecord(b.seo) } : {}),
    }));

  if (bladen.length > 0 && !bladen.some((b) => b.isStartpagina)) {
    bladen[0].isStartpagina = true;
  }

  const collecties: PaginabouwerPakketCollectie[] = (invoer.collecties ?? [])
    .slice(0, PAGINABOUWER_LIMIETEN.maxCollectiesPerRuimte)
    .map((c, idx) => ({
      slug: schoonCollectieSlug(c.slug, `collectie-${idx + 1}`),
      naam: schoonTekst(c.naam, 120) || `Collectie ${idx + 1}`,
      soort: c.soort === 'inzendingen' ? 'inzendingen' : 'collectie',
      velden: Array.isArray(c.velden) ? c.velden.slice(0, 30) : [],
      rijen: Array.isArray(c.rijen)
        ? c.rijen.slice(0, 500).map((r, rIdx) => ({
            waarden: schoonWaardenRecord(r.waarden),
            gepubliceerd: r.gepubliceerd !== false,
            volgorde: typeof r.volgorde === 'number' && Number.isFinite(r.volgorde) ? Math.round(r.volgorde) : rIdx,
          }))
        : [],
    }));

  return {
    formaat: 'mijn-ruimte-paginabouwer-v1',
    geexporteerdOp: new Date().toISOString(),
    titel: schoonTekst(invoer.titel, 160) || 'Paginabouwer-site',
    beschrijving: schoonTekst(invoer.beschrijving ?? '', 500),
    slug: schoonRuimteSlug(invoer.slug, 'mijn-site'),
    thema: normaliseerSiteThema(invoer.thema),
    seo: schoonSeoRecord(invoer.seo),
    bladen,
    collecties,
  };
}

export function importeerPakket(
  raw: unknown,
): { ok: true; pakket: PaginabouwerPakket } | { ok: false; fout: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, fout: 'Ongeldig pakket: JSON-object verwacht.' };
  }
  const o = raw as Record<string, unknown>;
  if (o.formaat !== 'mijn-ruimte-paginabouwer-v1') {
    return { ok: false, fout: 'Niet-ondersteund pakketformaat (mijn-ruimte-paginabouwer-v1 verwacht).' };
  }
  if (!Array.isArray(o.bladen) || o.bladen.length === 0) {
    return { ok: false, fout: 'Het pakket bevat geen bladen.' };
  }
  if (o.bladen.length > PAGINABOUWER_LIMIETEN.maxBladenPerRuimte) {
    return { ok: false, fout: `Maximaal ${PAGINABOUWER_LIMIETEN.maxBladenPerRuimte} bladen toegestaan.` };
  }

  const gezieneBladen = new Set<string>();
  const bladen: PaginabouwerPakketBlad[] = [];
  for (let i = 0; i < o.bladen.length; i += 1) {
    const bRaw = o.bladen[i];
    if (!bRaw || typeof bRaw !== 'object' || Array.isArray(bRaw)) {
      return { ok: false, fout: `Ongeldig blad op positie ${i + 1}.` };
    }
    const b = bRaw as Record<string, unknown>;
    const padSlug = schoonPadSlug(b.padSlug, i === 0 ? 'start' : `blad-${i + 1}`);
    if (gezieneBladen.has(padSlug)) {
      return { ok: false, fout: `Dubbele blad-slug «${padSlug}» in pakket.` };
    }
    gezieneBladen.add(padSlug);
    bladen.push({
      padSlug,
      titel: schoonTekst(b.titel, 160) || padSlug,
      isStartpagina: b.isStartpagina === true,
      volgorde: typeof b.volgorde === 'number' && Number.isFinite(b.volgorde) ? Math.round(b.volgorde) : i,
      boom: normaliseerBladBoom(b.boom),
      ...(b.seo ? { seo: schoonSeoRecord(b.seo) } : {}),
    });
  }

  // Zorg dat exact één blad startpagina is
  let heeftStart = false;
  for (const b of bladen) {
    if (b.isStartpagina && !heeftStart) heeftStart = true;
    else b.isStartpagina = false;
  }
  if (!heeftStart && bladen.length > 0) bladen[0].isStartpagina = true;

  const collectiesRaw = Array.isArray(o.collecties) ? o.collecties : [];
  if (collectiesRaw.length > PAGINABOUWER_LIMIETEN.maxCollectiesPerRuimte) {
    return { ok: false, fout: `Maximaal ${PAGINABOUWER_LIMIETEN.maxCollectiesPerRuimte} collecties toegestaan.` };
  }

  const gezieneCollecties = new Set<string>();
  const collecties: PaginabouwerPakketCollectie[] = [];
  for (let idx = 0; idx < collectiesRaw.length; idx += 1) {
    const c = collectiesRaw[idx];
    if (!c || typeof c !== 'object' || Array.isArray(c)) {
      return { ok: false, fout: `Ongeldige collectie op positie ${idx + 1}.` };
    }
    const co = c as Record<string, unknown>;
    const slug = schoonCollectieSlug(co.slug, `collectie-${idx + 1}`);
    if (gezieneCollecties.has(slug)) {
      return { ok: false, fout: `Dubbele collectie-slug «${slug}» in pakket.` };
    }
    gezieneCollecties.add(slug);
    collecties.push({
      slug,
      naam: typeof co.naam === 'string' ? co.naam : `Collectie ${idx + 1}`,
      soort: co.soort === 'inzendingen' ? 'inzendingen' : 'collectie',
      velden: Array.isArray(co.velden) ? co.velden : [],
      rijen: Array.isArray(co.rijen)
        ? co.rijen
            .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object' && !Array.isArray(r)))
            .map((r, rIdx) => ({
              waarden: schoonWaardenRecord(r.waarden),
              gepubliceerd: r.gepubliceerd !== false,
              volgorde: typeof r.volgorde === 'number' && Number.isFinite(r.volgorde) ? Math.round(r.volgorde) : rIdx,
            }))
        : [],
    });
  }

  const pakket = exporteerPakket({
    titel: typeof o.titel === 'string' ? o.titel : 'Geïmporteerde site',
    beschrijving: typeof o.beschrijving === 'string' ? o.beschrijving : '',
    slug: schoonRuimteSlug(o.slug, 'mijn-site'),
    thema: normaliseerSiteThema(o.thema),
    seo: schoonSeoRecord(o.seo),
    bladen,
    collecties,
  });

  return { ok: true, pakket };
}

// ---------- CSS- en HTML-compiler ----------

function kleurVlakNaarCss(vlak?: string | BouwerKleurVlak): string | null {
  if (!vlak) return null;
  if (typeof vlak === 'string') return isVeiligeKleur(vlak) ? vlak : null;
  if (vlak.soort === 'effen' && isVeiligeKleur(vlak.kleur)) return vlak.kleur;
  if (vlak.soort === 'verloop' && isVeiligeKleur(vlak.van) && isVeiligeKleur(vlak.naar)) {
    const hoek = Math.round(vlak.hoek);
    return `linear-gradient(${hoek}deg, ${vlak.van}, ${vlak.naar})`;
  }
  return null;
}

const SCHADUW_CSS: Record<string, string> = {
  geen: 'none',
  licht: '0 2px 8px rgba(15, 23, 42, 0.08)',
  middel: '0 8px 24px rgba(15, 23, 42, 0.12)',
  diep: '0 18px 42px rgba(15, 23, 42, 0.18)',
};

const UITLIJNING_CSS: Record<string, string> = {
  start: 'flex-start',
  midden: 'center',
  eind: 'flex-end',
  uitgerekt: 'stretch',
};

const VERDELING_CSS: Record<string, string> = {
  start: 'flex-start',
  midden: 'center',
  eind: 'flex-end',
  tussen: 'space-between',
};

const TEKST_UITLIJNING_CSS: Record<string, string> = {
  links: 'left',
  midden: 'center',
  rechts: 'right',
};

function stijlNaarCssRegels(s: Partial<BouwerStijl>): string[] {
  const r: string[] = [];
  if (s.breedte !== undefined) r.push(`max-width: 100%; width: ${s.breedte}px`);
  if (s.hoogte !== undefined) r.push(`height: ${s.hoogte}px`);
  if (s.minHoogte !== undefined) r.push(`min-height: ${s.minHoogte}px`);
  if (s.z !== undefined) r.push(`z-index: ${s.z}`);

  if (s.indeling === 'rij') {
    r.push('display: flex', 'flex-direction: row', 'flex-wrap: wrap');
  } else if (s.indeling === 'kolom') {
    r.push('display: flex', 'flex-direction: column');
  } else if (s.indeling === 'raster') {
    const kol = Math.max(1, Math.min(12, s.kolommen ?? 3));
    r.push('display: grid', `grid-template-columns: repeat(${kol}, minmax(0, 1fr))`);
  }

  if (s.gat !== undefined) r.push(`gap: ${s.gat}px`);
  if (s.uitlijning) r.push(`align-items: ${UITLIJNING_CSS[s.uitlijning] ?? 'stretch'}`);
  if (s.verdeling) r.push(`justify-content: ${VERDELING_CSS[s.verdeling] ?? 'flex-start'}`);
  if (s.opvulling) r.push(`padding: ${s.opvulling.map((n) => `${n}px`).join(' ')}`);
  if (s.marge) r.push(`margin: ${s.marge.map((n) => `${n}px`).join(' ')}`);
  if (s.x !== undefined || s.y !== undefined) {
    r.push('position: relative');
    if (s.x !== undefined) r.push(`margin-left: ${Math.max(0, s.x)}px`);
    if (s.y !== undefined) {
      if (s.y >= 0) r.push(`margin-top: ${s.y}px`);
      else r.push(`top: ${s.y}px`);
    }
  }

  const bg = kleurVlakNaarCss(s.achtergrond);
  if (bg) r.push(`background: ${bg}`);
  if (s.dekking !== undefined) r.push(`opacity: ${s.dekking}`);
  if (s.kleur && isVeiligeKleur(s.kleur)) r.push(`color: ${s.kleur}`);
  if (s.lettertype) r.push(`font-family: ${s.lettertype}`);
  if (s.tekstgrootte !== undefined) r.push(`font-size: ${s.tekstgrootte}px`);
  if (s.lettergewicht !== undefined) r.push(`font-weight: ${s.lettergewicht}`);
  if (s.regelhoogte !== undefined) r.push(`line-height: ${s.regelhoogte}`);
  if (s.letterafstand !== undefined) r.push(`letter-spacing: ${s.letterafstand}px`);
  if (s.tekstUitlijning) r.push(`text-align: ${TEKST_UITLIJNING_CSS[s.tekstUitlijning] ?? 'left'}`);

  if (s.straal !== undefined) r.push(`border-radius: ${s.straal}px`);
  if (s.randBreedte !== undefined && s.randBreedte > 0) {
    const kleur = s.randKleur && isVeiligeKleur(s.randKleur) ? s.randKleur : '#cbd5e1';
    const stijl = s.randStijl ?? 'solid';
    r.push(`border: ${s.randBreedte}px ${stijl} ${kleur}`);
  }
  if (s.schaduw && SCHADUW_CSS[s.schaduw]) {
    r.push(`box-shadow: ${SCHADUW_CSS[s.schaduw]}`);
  }
  return r;
}

function verzamelCssVoorKnoop(
  knoop: BouwerKnoop,
  regels: string[],
  tabletRegels: string[],
  telefoonRegels: string[],
): void {
  const kl = `.pb-n-${knoop.id}`;
  const basis = stijlNaarCssRegels(knoop.stijl);
  if (knoop.verborgen) basis.push('display: none');
  if (basis.length) {
    regels.push(`${kl} { ${basis.join('; ')}; }`);
  }

  if (knoop.zweefStijl) {
    const z: string[] = [];
    const bg = kleurVlakNaarCss(knoop.zweefStijl.achtergrond);
    if (bg) z.push(`background: ${bg}`);
    if (knoop.zweefStijl.kleur && isVeiligeKleur(knoop.zweefStijl.kleur)) z.push(`color: ${knoop.zweefStijl.kleur}`);
    if (knoop.zweefStijl.randKleur && isVeiligeKleur(knoop.zweefStijl.randKleur)) {
      z.push(`border-color: ${knoop.zweefStijl.randKleur}`);
    }
    if (knoop.zweefStijl.schaduw && SCHADUW_CSS[knoop.zweefStijl.schaduw]) {
      z.push(`box-shadow: ${SCHADUW_CSS[knoop.zweefStijl.schaduw]}`);
    }
    if (knoop.zweefStijl.dekking !== undefined) z.push(`opacity: ${knoop.zweefStijl.dekking}`);
    const tr: string[] = [];
    if (knoop.zweefStijl.schaal !== undefined) tr.push(`scale(${knoop.zweefStijl.schaal})`);
    if (knoop.zweefStijl.verschuivingY !== undefined) tr.push(`translateY(${knoop.zweefStijl.verschuivingY}px)`);
    if (tr.length) z.push(`transform: ${tr.join(' ')}`);
    if (z.length) {
      regels.push(`${kl} { transition: transform 180ms ease, box-shadow 180ms ease, background 180ms ease, opacity 180ms ease; }`);
      regels.push(`${kl}:hover { ${z.join('; ')}; }`);
    }
  }

  if (knoop.animatie && knoop.animatie.soort !== 'geen') {
    const duur = knoop.animatie.duurMs ?? 400;
    const vertraging = knoop.animatie.vertragingMs ?? 0;
    const naam = `pb-anim-${knoop.animatie.soort}`;
    regels.push(`${kl} { animation: ${naam} ${duur}ms ease ${vertraging}ms both; }`);
  }

  const tabOv = knoop.perApparaat?.tablet;
  if (tabOv) {
    const tr: string[] = [];
    if (tabOv.verborgen === true) tr.push('display: none');
    else if (tabOv.verborgen === false && knoop.verborgen) tr.push('display: block');
    if (tabOv.stijl) tr.push(...stijlNaarCssRegels(tabOv.stijl));
    if (tr.length) tabletRegels.push(`${kl} { ${tr.join('; ')}; }`);
  }

  const telOv = knoop.perApparaat?.telefoon;
  if (telOv) {
    const fr: string[] = [];
    if (telOv.verborgen === true) fr.push('display: none');
    else if (telOv.verborgen === false && (knoop.verborgen || tabOv?.verborgen)) fr.push('display: block');
    if (telOv.stijl) fr.push(...stijlNaarCssRegels(telOv.stijl));
    if (fr.length) telefoonRegels.push(`${kl} { ${fr.join('; ')}; }`);
  }

  for (const kind of knoop.kinderen ?? []) {
    verzamelCssVoorKnoop(kind, regels, tabletRegels, telefoonRegels);
  }
}

function vervangSjabloonVelden(tekst: string, rij: Record<string, unknown>): string {
  return tekst.replace(/\{\{\s*([a-zA-Z0-9_-]{1,40})\s*\}\}/g, (_, sleutel: string) => {
    if (!Object.prototype.hasOwnProperty.call(rij, sleutel)) return '';
    const val = rij[sleutel];
    return val === undefined || val === null ? '' : String(val);
  });
}

function pasRijToeOpKnoop(knoop: BouwerKnoop, rij: Record<string, unknown>): BouwerKnoop {
  return {
    ...knoop,
    inhoud: {
      ...knoop.inhoud,
      ...(typeof knoop.inhoud.tekst === 'string'
        ? { tekst: vervangSjabloonVelden(knoop.inhoud.tekst, rij) }
        : {}),
      ...(typeof knoop.inhoud.label === 'string'
        ? { label: vervangSjabloonVelden(knoop.inhoud.label, rij) }
        : {}),
      ...(typeof knoop.inhoud.prijs === 'string'
        ? { prijs: vervangSjabloonVelden(knoop.inhoud.prijs, rij) }
        : {}),
      ...(typeof knoop.inhoud.knopTekst === 'string'
        ? { knopTekst: vervangSjabloonVelden(knoop.inhoud.knopTekst, rij) }
        : {}),
    },
    ...(knoop.kinderen
      ? { kinderen: knoop.kinderen.map((k) => pasRijToeOpKnoop(k, rij)) }
      : {}),
  };
}

function actieHref(actie: BouwerActie | undefined, basisPad: string): { href: string; targetBlank: boolean } | null {
  if (!actie || actie.soort === 'geen') return null;
  if (actie.soort === 'url' && isVeiligeUrl(actie.doel, true)) {
    return { href: actie.doel, targetBlank: actie.nieuwTabblad === true };
  }
  if (actie.soort === 'anker' && /^#[a-zA-Z0-9_-]{1,64}$/.test(actie.doel)) {
    return { href: actie.doel, targetBlank: false };
  }
  if (actie.soort === 'blad') {
    const slug = schoonPadSlug(actie.doel, '');
    if (!slug) return null;
    const prefix = basisPad.endsWith('/') ? basisPad.slice(0, -1) : basisPad;
    const href = prefix ? `${prefix}/${slug}` : `${slug}.html`;
    return { href, targetBlank: false };
  }
  return null;
}

interface CompileerContext {
  basisPad: string;
  cmsGegevens: Record<string, Array<Record<string, unknown>>>;
  formulierActie: string;
  heeftZandbak: boolean;
  eersteAfbeeldingGezien: boolean;
  taal: BouwerTaal;
}

function renderKnoopHtml(knoop: BouwerKnoop, ctx: CompileerContext): string {
  const kl = `pb-knoop pb-soort-${escapeHtml(knoop.soort)} pb-n-${escapeHtml(knoop.id)}`;
  const kinderenHtml = (knoop.kinderen ?? []).map((k) => renderKnoopHtml(k, ctx)).join('');

  switch (knoop.soort) {
    case 'kop': {
      const niv = knoop.inhoud.kopNiveau ?? 2;
      const tag = `h${niv}`;
      return `<${tag} class="${kl}">${escapeHtml(knoop.inhoud.tekst ?? knoop.inhoud.label ?? '')}</${tag}>`;
    }
    case 'tekst': {
      return `<p class="${kl}">${escapeHtml(knoop.inhoud.tekst ?? '')}</p>`;
    }
    case 'knop': {
      const label = escapeHtml(knoop.inhoud.label ?? knoop.inhoud.tekst ?? 'Actie');
      const link = actieHref(knoop.actie, ctx.basisPad)
        ?? (knoop.inhoud.url && isVeiligeUrl(knoop.inhoud.url, true)
          ? { href: knoop.inhoud.url, targetBlank: false }
          : null);
      if (link) {
        const relAttr = link.targetBlank ? ' target="_blank" rel="noopener noreferrer"' : '';
        return `<a class="${kl} pb-knop" href="${escapeHtml(link.href)}"${relAttr}>${label}</a>`;
      }
      return `<button type="button" class="${kl} pb-knop">${label}</button>`;
    }
    case 'afbeelding': {
      const src = knoop.inhoud.url && isVeiligeUrl(knoop.inhoud.url, true) ? knoop.inhoud.url : '';
      if (!src) {
        return `<div class="${kl} pb-afbeelding-leeg" role="img" aria-label="${escapeHtml(knoop.inhoud.alt ?? 'Afbeelding')}"></div>`;
      }
      const isLcp = !ctx.eersteAfbeeldingGezien;
      ctx.eersteAfbeeldingGezien = true;
      const laadAttr = isLcp ? 'fetchpriority="high" decoding="async"' : 'loading="lazy" decoding="async"';
      return `<img class="${kl} pb-afbeelding" src="${escapeHtml(src)}" alt="${escapeHtml(knoop.inhoud.alt ?? '')}" ${laadAttr} />`;
    }
    case 'vorm': {
      const vorm = knoop.inhoud.vorm ?? 'rechthoek';
      return `<div class="${kl} pb-vorm pb-vorm-${escapeHtml(vorm)}" aria-hidden="true">${kinderenHtml}</div>`;
    }
    case 'scheider': {
      return `<hr class="${kl} pb-scheider" />`;
    }
    case 'kaart': {
      const kop = knoop.inhoud.label ? `<h3 class="pb-kaart-titel">${escapeHtml(knoop.inhoud.label)}</h3>` : '';
      const prijs = knoop.inhoud.prijs ? `<div class="pb-kaart-prijs">${escapeHtml(knoop.inhoud.prijs)}</div>` : '';
      const tekst = knoop.inhoud.tekst ? `<p class="pb-kaart-tekst">${escapeHtml(knoop.inhoud.tekst)}</p>` : '';
      return `<article class="${kl} pb-kaart">${kop}${prijs}${tekst}${kinderenHtml}</article>`;
    }
    case 'navigatie': {
      const merk = escapeHtml(knoop.inhoud.label ?? 'Site');
      const links = (knoop.inhoud.items ?? [])
        .map((it) => {
          const href = it.url && isVeiligeUrl(it.url, true) ? it.url : '#';
          return `<a class="pb-nav-link" href="${escapeHtml(href)}">${escapeHtml(it.titel)}</a>`;
        })
        .join('');
      const cta = knoop.inhoud.knopTekst
        ? `<a class="pb-knop pb-nav-cta" href="#contact">${escapeHtml(knoop.inhoud.knopTekst)}</a>`
        : '';
      return `<nav class="${kl} pb-navigatie" aria-label="${merk}"><strong class="pb-nav-merk">${merk}</strong><div class="pb-nav-links">${links}${cta}</div></nav>`;
    }
    case 'accordeon': {
      const items = (knoop.inhoud.items ?? [])
        .map(
          (it) =>
            `<details class="pb-acc-item"><summary>${escapeHtml(it.titel)}</summary><div class="pb-acc-inhoud">${escapeHtml(it.tekst ?? '')}</div></details>`,
        )
        .join('');
      return `<div class="${kl} pb-accordeon">${items}</div>`;
    }
    case 'prijzen': {
      const kaarten = (knoop.inhoud.items ?? [])
        .map((it) => {
          const uitgelicht = it.uitgelicht ? ' pb-prijs-uitgelicht' : '';
          const kenmerken = (it.kenmerken ?? []).map((f) => `<li>${escapeHtml(f)}</li>`).join('');
          return `<article class="pb-kaart pb-prijs-kaart${uitgelicht}"><h3>${escapeHtml(it.titel)}</h3><div class="pb-prijs-bedrag">${escapeHtml(it.prijs ?? '')}</div><p>${escapeHtml(it.tekst ?? '')}</p>${kenmerken ? `<ul>${kenmerken}</ul>` : ''}</article>`;
        })
        .join('');
      return `<div class="${kl} pb-prijzen">${kaarten}</div>`;
    }
    case 'formulier': {
      const velden = (knoop.inhoud.velden ?? []).map((v) => {
        const req = v.verplicht ? ' required' : '';
        const naamAttr = escapeHtml(v.sleutel);
        const lbl = escapeHtml(v.label);
        if (v.soort === 'lang_tekst') {
          return `<label class="pb-veld"><span>${lbl}</span><textarea name="${naamAttr}" rows="4"${req}></textarea></label>`;
        }
        if (v.soort === 'keuze') {
          const opts = (v.opties ?? [])
            .map((o) => `<option value="${escapeHtml(o)}">${escapeHtml(o)}</option>`)
            .join('');
          return `<label class="pb-veld"><span>${lbl}</span><select name="${naamAttr}"${req}>${opts}</select></label>`;
        }
        const typeAttr = v.soort === 'email' ? 'email' : v.soort === 'telefoon' ? 'tel' : 'text';
        return `<label class="pb-veld"><span>${lbl}</span><input type="${typeAttr}" name="${naamAttr}"${req} /></label>`;
      }).join('');
      const actie = ctx.formulierActie && isVeiligeUrl(ctx.formulierActie, true) ? ctx.formulierActie : '#';
      const knop = escapeHtml(knoop.inhoud.knopTekst ?? (ctx.taal === 'uk' ? 'Надіслати' : 'Versturen'));
      const valstrik =
        '<div class="pb-valstrik-doos" aria-hidden="true"><label>Website<input type="text" name="_valstrik" tabindex="-1" autocomplete="off" /></label></div>';
      return `<form class="${kl} pb-formulier" method="post" action="${escapeHtml(actie)}">${valstrik}${velden}<button type="submit" class="pb-knop">${knop}</button></form>`;
    }
    case 'herhaler': {
      const slug = knoop.cmsKoppeling?.collectieSlug ?? '';
      const rijen = slug ? ctx.cmsGegevens[slug] ?? [] : [];
      const limiet = knoop.cmsKoppeling?.limiet ?? 12;
      const sjabloon = knoop.kinderen ?? [];
      if (!rijen.length || !sjabloon.length) {
        const leeg = knoop.inhoud.tekst ? `<p class="pb-herhaler-leeg">${escapeHtml(knoop.inhoud.tekst)}</p>` : '';
        return `<div class="${kl} pb-herhaler">${leeg}${kinderenHtml}</div>`;
      }
      const herhaald = rijen
        .slice(0, limiet)
        .map((rij) => sjabloon.map((kind) => renderKnoopHtml(pasRijToeOpKnoop(kind, rij), ctx)).join(''))
        .join('');
      return `<div class="${kl} pb-herhaler">${herhaald}</div>`;
    }
    case 'zandbak': {
      ctx.heeftZandbak = true;
      const zb = knoop.inhoud.zandbak ?? { html: '', css: '', js: '', hoogte: 280 };
      const titel = zb.titel || knoop.naam || 'Interactieve module';
      const hoogte = zb.hoogte ?? 280;
      const jsonVeilig = JSON.stringify({
        titel,
        html: zb.html,
        css: zb.css,
        js: zb.js,
      })
        .replace(/<\/script/gi, '<\\/script')
        .replace(/<!--/g, '\\u003c!--');
      return `<div class="${kl} pb-zandbak-slot"><script type="application/json" class="pb-zandbak-data">${jsonVeilig}</script><iframe class="pb-zandbak-frame" sandbox="allow-scripts" title="${escapeHtml(titel)}" height="${hoogte}"></iframe></div>`;
    }
    case 'doos':
    case 'kolommen':
    default: {
      return `<section class="${kl}">${kinderenHtml}</section>`;
    }
  }
}

export function compileerBladCss(
  boom: BladBoom,
  thema: SiteThema,
  opties?: { bladSlug?: string; zonderBasis?: boolean },
): string {
  const t = normaliseerSiteThema(thema);
  const b = normaliseerBladBoom(boom);
  const maxB = b.maximaleBreedte ?? 1200;
  const paginaBg = kleurVlakNaarCss(b.achtergrond) ?? t.achtergrond;
  const safeSlug = opties?.bladSlug ? schoonPadSlug(opties.bladSlug, '') : '';

  const basisRegels: string[] = opties?.zonderBasis
    ? []
    : [
        `:root { --pb-primair: ${t.primair}; --pb-secundair: ${t.secundair}; --pb-achtergrond: ${t.achtergrond}; --pb-oppervlak: ${t.oppervlak}; --pb-tekst: ${t.tekst}; --pb-gedempt: ${t.gedempt}; --pb-straal: ${t.basisStraal}px; }`,
        `*, *::before, *::after { box-sizing: border-box; }`,
        `body { margin: 0; font-family: ${t.tekstFont}; background: ${safeSlug ? t.achtergrond : paginaBg}; color: ${t.tekst}; line-height: 1.55; }`,
        `h1, h2, h3, h4 { font-family: ${t.kopFont}; margin: 0; }`,
        `p { margin: 0; }`,
        `.pb-hoofd { max-width: ${maxB}px; margin: 0 auto; padding: 16px; display: flex; flex-direction: column; gap: 16px; }`,
        `.pb-blad-menu { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; justify-content: space-between; max-width: ${maxB}px; margin: 0 auto; padding: 14px 16px; border-bottom: 1px solid #e2e8f0; }`,
        `.pb-blad-menu-links { display: flex; flex-wrap: wrap; gap: 12px; }`,
        `.pb-blad-menu a { color: inherit; text-decoration: none; font-weight: 600; }`,
        `.pb-blad-menu a:hover { color: ${t.primair}; }`,
        `.pb-knop { display: inline-flex; align-items: center; justify-content: center; border: 0; cursor: pointer; text-decoration: none; font: inherit; background: ${t.primair}; color: #ffffff; padding: 10px 20px; border-radius: ${t.basisStraal}px; }`,
        `.pb-kaart { background: ${t.oppervlak}; border-radius: ${t.basisStraal}px; padding: 20px; display: flex; flex-direction: column; gap: 8px; }`,
        `.pb-kaart-prijs, .pb-prijs-bedrag { font-size: 24px; font-weight: 800; color: ${t.primair}; }`,
        `.pb-prijs-uitgelicht { border: 2px solid ${t.primair}; }`,
        `.pb-navigatie { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 16px; }`,
        `.pb-nav-links { display: flex; flex-wrap: wrap; align-items: center; gap: 16px; }`,
        `.pb-nav-link { color: inherit; text-decoration: none; font-weight: 500; }`,
        `.pb-accordeon { display: flex; flex-direction: column; gap: 10px; }`,
        `.pb-acc-item { border: 1px solid #cbd5e1; border-radius: 10px; padding: 12px 14px; }`,
        `.pb-acc-item summary { cursor: pointer; font-weight: 600; }`,
        `.pb-acc-inhoud { margin-top: 8px; color: ${t.gedempt}; }`,
        `.pb-formulier { display: flex; flex-direction: column; gap: 14px; }`,
        `.pb-veld { display: flex; flex-direction: column; gap: 6px; font-weight: 500; }`,
        `.pb-veld input, .pb-veld textarea, .pb-veld select { font: inherit; padding: 10px 12px; border: 1px solid #cbd5e1; border-radius: 8px; background: #ffffff; color: #0f172a; }`,
        `.pb-valstrik-doos { position: absolute; left: -9999px; width: 1px; height: 1px; overflow: hidden; }`,
        `.pb-afbeelding { max-width: 100%; height: auto; display: block; border-radius: ${t.basisStraal}px; }`,
        `.pb-scheider { border: 0; border-top: 1px solid #cbd5e1; width: 100%; margin: 8px 0; }`,
        `.pb-zandbak-frame { width: 100%; border: 1px solid #cbd5e1; border-radius: ${t.basisStraal}px; background: #ffffff; }`,
        `@keyframes pb-anim-opkomen { from { opacity: 0; } to { opacity: 1; } }`,
        `@keyframes pb-anim-schuif_omhoog { from { opacity: 0; transform: translateY(16px); } to { opacity: 1; transform: translateY(0); } }`,
        `@keyframes pb-anim-inzoomen { from { opacity: 0; transform: scale(0.95); } to { opacity: 1; transform: scale(1); } }`,
        `@keyframes pb-anim-zweef_puls { 0%, 100% { transform: scale(1); } 50% { transform: scale(1.02); } }`,
      ];

  const regels: string[] = [...basisRegels];
  if (safeSlug) {
    regels.push(`body.pb-blad-${safeSlug} { background: ${paginaBg}; }`);
    regels.push(`.pb-blad-${safeSlug}-hoofd { max-width: ${maxB}px; }`);
  }

  const tabletRegels: string[] = [];
  const telefoonRegels: string[] = opties?.zonderBasis
    ? []
    : ['.pb-soort-kolommen, .pb-prijzen, .pb-herhaler { grid-template-columns: 1fr !important; }'];

  for (const w of b.wortels) {
    verzamelCssVoorKnoop(w, regels, tabletRegels, telefoonRegels);
  }

  if (tabletRegels.length) {
    regels.push(`@media (max-width: 900px) {\n  ${tabletRegels.join('\n  ')}\n}`);
  }
  if (telefoonRegels.length) {
    regels.push(`@media (max-width: 600px) {\n  ${telefoonRegels.join('\n  ')}\n}`);
  }

  return regels.join('\n');
}

export function compileerBladNaarHtml(invoer: {
  titel: string;
  beschrijving?: string;
  taal: BouwerTaal;
  thema: SiteThema;
  boom: BladBoom;
  bladSlug?: string;
  padSlug?: string;
  bladenMenu?: Array<{ padSlug: string; titel: string; isStartpagina?: boolean }>;
  basisPad?: string;
  cmsGegevens?: Record<string, Array<Record<string, unknown>>>;
  inlineStijl?: boolean;
  stijlHref?: string;
  zandbakScriptHref?: string;
  formulierActie?: string;
}): { html: string; css: string } {
  const boom = normaliseerBladBoom(invoer.boom);
  const thema = normaliseerSiteThema(invoer.thema);
  const rawSlug = invoer.bladSlug ?? invoer.padSlug;
  const safeSlug = rawSlug ? schoonPadSlug(rawSlug, '') : '';
  const css = compileerBladCss(boom, thema, safeSlug ? { bladSlug: safeSlug } : undefined);
  const basisPad = invoer.basisPad ?? '';
  const prefix = basisPad.endsWith('/') ? basisPad.slice(0, -1) : basisPad;

  const ctx: CompileerContext = {
    basisPad,
    cmsGegevens: invoer.cmsGegevens ?? {},
    formulierActie: invoer.formulierActie ?? '#',
    heeftZandbak: false,
    eersteAfbeeldingGezien: false,
    taal: invoer.taal,
  };

  const inhoudHtml = boom.wortels.map((k) => renderKnoopHtml(k, ctx)).join('\n');

  const menuHtml =
    invoer.bladenMenu && invoer.bladenMenu.length > 1
      ? `<header class="pb-blad-menu"><strong>${escapeHtml(invoer.titel)}</strong><nav class="pb-blad-menu-links" aria-label="${invoer.taal === 'uk' ? 'Сторінки' : 'Pagina’s'}">${invoer.bladenMenu
          .map((m) => {
            const slug = schoonPadSlug(m.padSlug, 'start');
            const href = prefix
              ? m.isStartpagina
                ? prefix
                : `${prefix}/${slug}`
              : m.isStartpagina
                ? 'index.html'
                : `${slug}.html`;
            return `<a href="${escapeHtml(href)}">${escapeHtml(m.titel)}</a>`;
          })
          .join('')}</nav></header>`
      : '';

  const stijlTag = invoer.inlineStijl
    ? `<style>\n${css.replace(/<\/style/gi, '<\\/style')}\n</style>`
    : `<link rel="stylesheet" href="${escapeHtml(invoer.stijlHref ?? 'stijl.css')}" />`;

  const zandbakTag = ctx.heeftZandbak
    ? `\n  <script src="${escapeHtml(invoer.zandbakScriptHref ?? 'zandbak.js')}" defer></script>`
    : '';

  const metaBeschrijving = invoer.beschrijving
    ? `\n  <meta name="description" content="${escapeHtml(invoer.beschrijving)}" />`
    : '';

  const bodyAttr = safeSlug ? ` class="pb-blad-${escapeHtml(safeSlug)}"` : '';
  const mainKl = safeSlug ? `pb-hoofd pb-blad-${escapeHtml(safeSlug)}-hoofd` : 'pb-hoofd';

  const html = `<!doctype html>
<html lang="${escapeHtml(invoer.taal)}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(invoer.titel)}</title>${metaBeschrijving}
  ${stijlTag}
</head>
<body${bodyAttr}>
${menuHtml}
<main class="${mainKl}">
${inhoudHtml}
</main>${zandbakTag}
</body>
</html>
`;

  return { html, css };
}

export function compileerSiteNaarStatisch(invoer: {
  titel: string;
  beschrijving?: string;
  slug: string;
  taal: BouwerTaal;
  thema: SiteThema;
  bladen: Array<{ padSlug: string; titel: string; isStartpagina: boolean; boom: BladBoom }>;
  cmsGegevens?: Record<string, Array<Record<string, unknown>>>;
  publiekeBasisUrl?: string;
}): { bestanden: Record<string, string> } {
  const bestanden: Record<string, string> = {};
  const cssDelen: string[] = [];
  let gebruiktZandbak = false;

  const menu = invoer.bladen.map((b) => ({
    padSlug: b.padSlug,
    titel: b.titel,
    isStartpagina: b.isStartpagina,
  }));

  for (let i = 0; i < invoer.bladen.length; i += 1) {
    const blad = invoer.bladen[i];
    const safeSlug = schoonPadSlug(blad.padSlug, i === 0 ? 'start' : `blad-${i + 1}`);
    const bestandsnaam = blad.isStartpagina || (i === 0 && !invoer.bladen.some((x) => x.isStartpagina))
      ? 'index.html'
      : `${safeSlug}.html`;
    const { html } = compileerBladNaarHtml({
      titel: `${blad.titel} — ${invoer.titel}`,
      beschrijving: invoer.beschrijving,
      taal: invoer.taal,
      thema: invoer.thema,
      boom: blad.boom,
      bladSlug: safeSlug,
      bladenMenu: menu,
      cmsGegevens: invoer.cmsGegevens,
      inlineStijl: false,
      stijlHref: 'stijl.css',
      zandbakScriptHref: 'zandbak.js',
    });
    bestanden[bestandsnaam] = html;
    cssDelen.push(
      compileerBladCss(blad.boom, invoer.thema, {
        bladSlug: safeSlug,
        zonderBasis: i > 0,
      }),
    );
    if (html.includes('pb-zandbak-slot')) gebruiktZandbak = true;
  }

  bestanden['stijl.css'] = cssDelen.join('\n\n');
  if (gebruiktZandbak) {
    bestanden['zandbak.js'] = ZANDBAK_HULP_SCRIPT;
  }

  const basisUrl = (invoer.publiekeBasisUrl ?? `https://example.invalid/p/${schoonRuimteSlug(invoer.slug, 'mijn-site')}`).replace(/\/+$/, '');
  const urls = invoer.bladen.map((b, idx) => {
    const pad = b.isStartpagina || idx === 0 ? '' : `/${schoonPadSlug(b.padSlug, `blad-${idx + 1}`)}`;
    return `  <url><loc>${escapeHtml(`${basisUrl}${pad}`)}</loc></url>`;
  });
  bestanden['sitemap.xml'] = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;

  return { bestanden };
}
