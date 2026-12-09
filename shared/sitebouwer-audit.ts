// SITEBOUWER-001 — живий WCAG 2.2 AA/AAA + DOM + LCP аудит сторінки та 1-клік автовиправлення контрасту й цілей.
// Pure module (без node:* і DOM): працює однаково в браузері (інспектор/студія) та на сервері.
import {
  type BouwerTaal,
  type SiteElement,
  type SitePagina,
  type SiteSectie,
  type SiteThemaTokens,
} from './sitebouwer-model';

export type AuditErnst = 'kritiek' | 'waarschuwing' | 'advies';

export interface AuditBevinding {
  id: string;
  regel: 'WCAG_CONTRAST' | 'KOP_HIERARCHIE' | 'AFBEELDING_ALT' | 'TIKDOEL_KLEIN' | 'LCP_BUDGET';
  ernst: AuditErnst;
  doelId?: string;
  sectieId?: string;
  titel: { uk: string; nl: string };
  uitleg: { uk: string; nl: string };
  autoHerstelbaar: boolean;
}

export interface KwaliteitRapport {
  score: number;
  bevindingen: AuditBevinding[];
  statistiek: {
    secties: number;
    knopen: number;
    h1Aantal: number;
    laagContrastAantal: number;
  };
}

function hexNaarRgb(raw: string): [number, number, number] | null {
  const s = String(raw || '').trim();
  const m3 = /^#([0-9a-f]{3})$/i.exec(s);
  if (m3) {
    const h = m3[1];
    return [parseInt(h[0] + h[0], 16), parseInt(h[1] + h[1], 16), parseInt(h[2] + h[2], 16)];
  }
  const m6 = /^#([0-9a-f]{6})(?:[0-9a-f]{2})?$/i.exec(s);
  if (m6) {
    const h = m6[1];
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  const rgb = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/i.exec(s);
  if (rgb) {
    return [Math.min(255, Number(rgb[1])), Math.min(255, Number(rgb[2])), Math.min(255, Number(rgb[3]))];
  }
  return null;
}

function rgbNaarHex(r: number, g: number, b: number): string {
  const f = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${f(r)}${f(g)}${f(b)}`;
}

function luminantie([r, g, b]: [number, number, number]): number {
  const kanaal = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * kanaal(r) + 0.7152 * kanaal(g) + 0.0722 * kanaal(b);
}

/** Розрахунок контрасту WCAG 2.2 (1.0 .. 21.0) між двома кольорами. */
export function berekenContrast(voorgrond: string, achtergrond: string): number {
  const fg = hexNaarRgb(voorgrond);
  const bg = hexNaarRgb(achtergrond);
  if (!fg || !bg) return 21;
  const l1 = luminantie(fg);
  const l2 = luminantie(bg);
  const licht = Math.max(l1, l2);
  const donker = Math.min(l1, l2);
  return (licht + 0.05) / (donker + 0.05);
}

/** Підбирає найближчий контрастний відтінок переднього плану або безпечний темний/світлий колір для ≥ minRatio. */
export function kiesContrastKleur(voorgrond: string, achtergrond: string, minRatio = 4.6): string {
  if (berekenContrast(voorgrond, achtergrond) >= minRatio) return voorgrond;
  const bg = hexNaarRgb(achtergrond);
  const fg = hexNaarRgb(voorgrond) ?? [15, 23, 42];
  if (!bg) return '#0f172a';
  const bgLum = luminantie(bg);
  const naarWit = bgLum < 0.4;
  const doel: [number, number, number] = naarWit ? [248, 250, 252] : [15, 23, 42];
  for (let stap = 1; stap <= 20; stap++) {
    const t = stap / 20;
    const kandidaat = rgbNaarHex(
      fg[0] + (doel[0] - fg[0]) * t,
      fg[1] + (doel[1] - fg[1]) * t,
      fg[2] + (doel[2] - fg[2]) * t,
    );
    if (berekenContrast(kandidaat, achtergrond) >= minRatio) return kandidaat;
  }
  return naarWit ? '#ffffff' : '#0f172a';
}

export function controleerPaginaKwaliteit(
  pagina: SitePagina,
  thema: SiteThemaTokens,
  _taal: BouwerTaal = 'uk',
): KwaliteitRapport {
  const bevindingen: AuditBevinding[] = [];
  let knopen = 0;
  let h1Aantal = 0;
  let laagContrastAantal = 0;
  let vorigKopNiveau = 0;

  const inspecteerElementen = (lijst: readonly SiteElement[], sectie: SiteSectie, ouderBg: string, ouderFg: string) => {
    for (const el of lijst) {
      knopen += 1;
      const bg = el.stijl.achtergrond && el.stijl.achtergrond !== 'transparent' ? el.stijl.achtergrond : ouderBg;
      const fg = el.stijl.tekstKleur || (el.soort === 'knop' ? '#ffffff' : ouderFg);

      if (el.soort === 'kop' || el.soort === 'tekst' || el.soort === 'knop' || el.soort === 'kaart') {
        const verhouding = berekenContrast(fg, bg);
        const min = el.soort === 'kop' && (el.stijl.groottePx ?? 24) >= 24 ? 3.0 : 4.5;
        if (verhouding < min) {
          laagContrastAantal += 1;
          bevindingen.push({
            id: `contrast-${el.id}`,
            regel: 'WCAG_CONTRAST',
            ernst: 'kritiek',
            doelId: el.id,
            sectieId: sectie.id,
            titel: {
              uk: `Низький контраст (${verhouding.toFixed(2)}:1) у «${el.tekst?.slice(0, 28) || el.soort}»`,
              nl: `Laag contrast (${verhouding.toFixed(2)}:1) bij «${el.tekst?.slice(0, 28) || el.soort}»`,
            },
            uitleg: {
              uk: `Текст (${fg}) на тлі (${bg}) має контраст ${verhouding.toFixed(2)}:1 при мінімумі WCAG ${min}:1.`,
              nl: `Tekst (${fg}) op achtergrond (${bg}) heeft contrast ${verhouding.toFixed(2)}:1; minimum WCAG is ${min}:1.`,
            },
            autoHerstelbaar: true,
          });
        }
      }

      if (el.soort === 'kop') {
        const niv = el.niveau ?? 2;
        if (niv === 1) h1Aantal += 1;
        if (vorigKopNiveau > 0 && niv > vorigKopNiveau + 1) {
          bevindingen.push({
            id: `kop-sprong-${el.id}`,
            regel: 'KOP_HIERARCHIE',
            ernst: 'waarschuwing',
            doelId: el.id,
            sectieId: sectie.id,
            titel: { uk: `Пропущено рівень заголовка (h${vorigKopNiveau} → h${niv})`, nl: `Kopniveau overgeslagen (h${vorigKopNiveau} → h${niv})` },
            uitleg: { uk: 'Послідовні рівні заголовків покращують навігацію екранних зчитувачів та SEO.', nl: 'Opeenvolgende kopniveaus verbeteren toegankelijkheid en SEO.' },
            autoHerstelbaar: true,
          });
        }
        vorigKopNiveau = niv;
      }

      if (el.soort === 'afbeelding' && (!el.alt || !el.alt.trim())) {
        bevindingen.push({
          id: `alt-${el.id}`,
          regel: 'AFBEELDING_ALT',
          ernst: 'waarschuwing',
          doelId: el.id,
          sectieId: sectie.id,
          titel: { uk: 'Зображення без опису (alt)', nl: 'Afbeelding zonder alt-tekst' },
          uitleg: { uk: 'Додайте короткий опис зображення для доступності та пошуку.', nl: 'Voeg een korte beschrijving toe voor toegankelijkheid en SEO.' },
          autoHerstelbaar: true,
        });
      }

      if (el.soort === 'knop') {
        const minH = el.stijl.minHoogte ?? (el.stijl.paddingPx !== undefined ? el.stijl.paddingPx * 2 + 20 : 44);
        if (minH < 44) {
          bevindingen.push({
            id: `tikdoel-${el.id}`,
            regel: 'TIKDOEL_KLEIN',
            ernst: 'waarschuwing',
            doelId: el.id,
            sectieId: sectie.id,
            titel: { uk: `Замала сенсорна ціль кнопки (${minH} px < 44 px)`, nl: `Te klein tikdoel bij knop (${minH} px < 44 px)` },
            uitleg: { uk: 'Для зручного натискання на смартфоні висота кнопки має бути щонайменше 44 px.', nl: 'Voor mobiele bediening moet de knop minimaal 44 px hoog zijn.' },
            autoHerstelbaar: true,
          });
        }
      }

      if (el.kinderen?.length) inspecteerElementen(el.kinderen, sectie, bg, fg);
    }
  };

  for (const s of pagina.secties) {
    knopen += 1;
    inspecteerElementen(s.kinderen, s, s.achtergrond || thema.achtergrond, s.tekstKleur || thema.tekst);
  }

  if (pagina.secties.length > 0 && h1Aantal === 0) {
    bevindingen.push({
      id: 'geen-h1',
      regel: 'KOP_HIERARCHIE',
      ernst: 'waarschuwing',
      titel: { uk: 'На сторінці немає головного заголовка H1', nl: 'Pagina mist een hoofdkop (H1)' },
      uitleg: { uk: 'Додайте один заголовок рівня H1 у першому розділі для чіткої структури й SEO.', nl: 'Gebruik één H1-kop in de bovenste sectie voor structuur en SEO.' },
      autoHerstelbaar: true,
    });
  } else if (h1Aantal > 1) {
    bevindingen.push({
      id: 'te-veel-h1',
      regel: 'KOP_HIERARCHIE',
      ernst: 'waarschuwing',
      titel: { uk: `Знайдено кілька H1 (${h1Aantal}) — бажано залишити один`, nl: `Meerdere H1-koppen (${h1Aantal}) gevonden` },
      uitleg: { uk: 'Лише перший головний заголовок варто позначати як H1, інші — як H2.', nl: 'Gebruik bij voorkeur één H1 en markeer vervolgkoppen als H2.' },
      autoHerstelbaar: true,
    });
  }

  if (knopen > 250) {
    bevindingen.push({
      id: 'lcp-knopen',
      regel: 'LCP_BUDGET',
      ernst: 'advies',
      titel: { uk: `Велика кількість елементів на сторінці (${knopen})`, nl: `Veel elementen op de pagina (${knopen})` },
      uitleg: { uk: 'Надмірна кількість блоків може уповільнювати рендеринг на мобільних пристроях.', nl: 'Een groot aantal knopen kan de mobiele laadtijd verhogen.' },
      autoHerstelbaar: false,
    });
  }

  const straf = bevindingen.reduce((acc, b) => acc + (b.ernst === 'kritiek' ? 14 : b.ernst === 'waarschuwing' ? 7 : 3), 0);
  const score = Math.max(0, Math.min(100, 100 - straf));
  return {
    score,
    bevindingen,
    statistiek: { secties: pagina.secties.length, knopen, h1Aantal, laagContrastAantal },
  };
}

/** Автоматично виправляє контраст (<4.5:1), сенсорні цілі кнопок (<44 px), alt-описи та єдиний H1. */
export function herstelPaginaAutomatisch(
  pagina: SitePagina,
  thema: SiteThemaTokens,
  taal: BouwerTaal = 'uk',
): { pagina: SitePagina; hersteldAantal: number } {
  let hersteldAantal = 0;
  let eersteH1Gebruikt = false;

  const herstelEl = (el: SiteElement, ouderBg: string, ouderFg: string): SiteElement => {
    let kopie: SiteElement = { ...el, stijl: { ...el.stijl } };
    const bg = kopie.stijl.achtergrond && kopie.stijl.achtergrond !== 'transparent' ? kopie.stijl.achtergrond : ouderBg;
    const fg = kopie.stijl.tekstKleur || (kopie.soort === 'knop' ? '#ffffff' : ouderFg);

    if (kopie.soort === 'kop' || kopie.soort === 'tekst' || kopie.soort === 'knop' || kopie.soort === 'kaart') {
      const min = kopie.soort === 'kop' && (kopie.stijl.groottePx ?? 24) >= 24 ? 3.2 : 4.6;
      if (berekenContrast(fg, bg) < min) {
        kopie.stijl.tekstKleur = kiesContrastKleur(fg, bg, min);
        hersteldAantal += 1;
      }
    }

    if (kopie.soort === 'kop') {
      if (!eersteH1Gebruikt) {
        if (kopie.niveau !== 1) { kopie.niveau = 1; hersteldAantal += 1; }
        eersteH1Gebruikt = true;
      } else if (kopie.niveau === 1) {
        kopie.niveau = 2;
        hersteldAantal += 1;
      }
    }

    if (kopie.soort === 'afbeelding' && (!kopie.alt || !kopie.alt.trim())) {
      kopie.alt = taal === 'uk' ? 'Ілюстрація сторінки' : 'Illustratie op de pagina';
      hersteldAantal += 1;
    }

    if (kopie.soort === 'knop') {
      const minH = kopie.stijl.minHoogte ?? (kopie.stijl.paddingPx !== undefined ? kopie.stijl.paddingPx * 2 + 20 : 44);
      if (minH < 44) {
        kopie.stijl.minHoogte = 44;
        hersteldAantal += 1;
      }
    }

    if (kopie.kinderen?.length) {
      const childFg = kopie.stijl.tekstKleur || fg;
      kopie.kinderen = kopie.kinderen.map((k) => herstelEl(k, bg, childFg));
    }
    return kopie;
  };

  const secties = pagina.secties.map((s) => ({
    ...s,
    kinderen: s.kinderen.map((el) => herstelEl(el, s.achtergrond || thema.achtergrond, s.tekstKleur || thema.tekst)),
  }));

  return { pagina: { ...pagina, secties }, hersteldAantal };
}
