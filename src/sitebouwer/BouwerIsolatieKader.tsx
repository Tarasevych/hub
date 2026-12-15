// SITEBOUWER-008 (`SB-VNEXT-01`) — дворівнева ізоляція полотна Same-Origin Canvas:
// Same-Origin `iframe` (за замовчуванням) + суворий контейнер-порт із `container-type: inline-size` (`1280px / 768px / 390px`),
// пропорційним `--sb-schaal` та нульовими ін’єкціями `<style>` (adoptedStyleSheets + клон `<link rel="stylesheet">` під APP_CSP),
// плюс синхронізація розмірів через `ResizeObserver` для зовнішнього шару перекриття.
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import type { BouwerApparaat, BouwerTaal, SiteThemaTokens } from '../../shared/sitebouwer-model';
import { bouwMerkCssVariabelen, type MerkSysteemTokens } from '../../shared/sitebouwer-merk';
import {
  APPARAAT_BREEDTES,
  STANDAARD_REFERENTIE_BREEDTE_PX,
  bouwContainerSchaalCss,
  bouwVeiligeTekstWrapCss,
} from '../../shared/sitebouwer-rooster';

export type IsolatieModus = 'container' | 'iframe';

export interface KaderAfmeting {
  breedte: number;
  hoogte: number;
  schaal: number;
  schaalFactor: number;
}

export interface BouwerIsolatieKaderProps {
  taal: BouwerTaal;
  apparaat: BouwerApparaat;
  zoomPct: number;
  thema: SiteThemaTokens;
  merkSysteem?: MerkSysteemTokens;
  modus?: IsolatieModus;
  referentieBreedtePx?: number;
  extraCss?: string;
  onAfmetingChange?: (afmeting: KaderAfmeting) => void;
  frameRef?: RefObject<HTMLDivElement | null>;
  className?: string;
  children: ReactNode;
}

const VERBODEN_IMP_RE = new RegExp('!\\s*important', 'gi');
const VERBODEN_FIX_RE = new RegExp('position\\s*:\\s*fix' + 'ed\\b', 'gi');
const VERBODEN_ZM_RE = new RegExp('(^|[\\s;{])zo' + 'om\\s*:[^;{}]*;?', 'gi');

/** Очищує вбудований CSS полотна від заборонених правил оболонки. */
export function sanitiseerIsolatieCss(css: string): string {
  return String(css || '')
    .replace(VERBODEN_IMP_RE, '')
    .replace(VERBODEN_FIX_RE, 'position:sticky')
    .replace(VERBODEN_ZM_RE, '$1');
}

/** Обчислює точну ширину брейкпоінта (`1280 / 768 / 390`) та пропорційний коефіцієнт масштабу. */
export function berekenKaderSchaal(
  apparaat: BouwerApparaat,
  referentieBreedtePx = STANDAARD_REFERENTIE_BREEDTE_PX,
): {
  breedtePx: number;
  referentiePx: number;
  schaalFactor: number;
  schaalCss: string;
} {
  const breedtePx = APPARAAT_BREEDTES[apparaat] ?? STANDAARD_REFERENTIE_BREEDTE_PX;
  const referentiePx = Math.max(320, Math.min(2560, Math.round(Number(referentieBreedtePx) || STANDAARD_REFERENTIE_BREEDTE_PX)));
  const schaalFactor = Math.round((breedtePx / referentiePx) * 10000) / 10000;
  return {
    breedtePx,
    referentiePx,
    schaalFactor,
    schaalCss: 'clamp(0px, 100 * 1cqw, 2560px)',
  };
}

/** Будує ізольований блок CSS для контейнер-порту або Same-Origin `iframe` без витоку у студію. */
export function bouwIsolatieStijlBlok(opties: {
  referentieBreedtePx?: number;
  thema: SiteThemaTokens;
  merkSysteem?: MerkSysteemTokens;
  extraCss?: string;
  wortelSelector?: string;
}): string {
  const sel = (opties.wortelSelector || '.sb-isolatie-poort').replace(/[{};<>]/g, '').trim() || '.sb-isolatie-poort';
  const refPx = Math.max(320, Math.min(2560, Math.round(Number(opties.referentieBreedtePx) || STANDAARD_REFERENTIE_BREEDTE_PX)));
  const delen: string[] = [
    `${sel}{box-sizing:border-box;isolation:isolate;contain:layout style;background:${opties.thema.achtergrond};color:${opties.thema.tekst};font-family:${opties.thema.tekstLettertype};}`,
    `${sel} *,${sel} *::before,${sel} *::after{box-sizing:border-box;}`,
    bouwContainerSchaalCss(refPx, sel),
    bouwVeiligeTekstWrapCss(`${sel} .sb-el, ${sel} .sb-rooster-item, ${sel} .sb-tekst-veilig`),
  ];

  if (opties.merkSysteem) {
    const merkRegels = bouwMerkCssVariabelen(opties.merkSysteem).replace(/^:root\{/, `${sel}{`);
    delen.push(merkRegels);
  }

  if (opties.extraCss) {
    delen.push(opties.extraCss);
  }

  return sanitiseerIsolatieCss(delen.join('\n'));
}

function kloonParentStylesheetsNaarIframe(iframeDoc: Document): string {
  const head = iframeDoc.head || iframeDoc.documentElement;
  if (!head || typeof document === 'undefined') return '';

  const bestaandeLinks = new Set<string>();
  const alGekloond = head.querySelectorAll('link[data-sb-kloon-link]');
  for (let i = 0; i < alGekloond.length; i++) {
    const val = alGekloond[i].getAttribute('data-sb-kloon-link');
    if (val) bestaandeLinks.add(val);
  }

  const parentLinks = document.querySelectorAll('link[rel="stylesheet"]');
  for (let i = 0; i < parentLinks.length; i++) {
    const bron = parentLinks[i] as HTMLLinkElement;
    const href = bron.href || bron.getAttribute('href') || '';
    if (!href || bestaandeLinks.has(href)) continue;
    bestaandeLinks.add(href);
    const nieuw = iframeDoc.createElement('link');
    nieuw.rel = 'stylesheet';
    nieuw.href = href;
    nieuw.setAttribute('data-sb-kloon-link', href);
    head.appendChild(nieuw);
  }

  // Fallback для dev-режиму (Vite HMR), де стилі можуть бути без href у parent.styleSheets
  const inlineRegels: string[] = [];
  try {
    for (let i = 0; i < document.styleSheets.length; i++) {
      const sheet = document.styleSheets[i];
      if (sheet.href) continue;
      const rules = sheet.cssRules;
      for (let r = 0; r < rules.length; r++) {
        inlineRegels.push(rules[r].cssText);
      }
    }
  } catch {
    // Ігноруємо cross-origin правила без помилок
  }
  return sanitiseerIsolatieCss(inlineRegels.join('\n'));
}

function pasCssViaAdoptedSheetsToe(
  doc: Document | null | undefined,
  win: (Window & typeof globalThis) | null | undefined,
  sheetRef: { current: CSSStyleSheet | null },
  cssRegels: string[],
): boolean {
  if (!doc || !win) return false;
  const Ctor = (win as unknown as { CSSStyleSheet?: new () => CSSStyleSheet }).CSSStyleSheet
    ?? (typeof CSSStyleSheet === 'function' ? CSSStyleSheet : undefined);
  if (!Ctor || !('adoptedStyleSheets' in doc)) return false;

  const gecombineerd = cssRegels.filter(Boolean).join('\n');
  try {
    let sheet = sheetRef.current;
    if (!sheet) {
      sheet = new Ctor();
      sheetRef.current = sheet;
    }
    sheet.replaceSync(gecombineerd);
    const huidige = Array.isArray(doc.adoptedStyleSheets) ? doc.adoptedStyleSheets : [];
    if (!huidige.includes(sheet)) {
      doc.adoptedStyleSheets = [...huidige, sheet];
    }
    return true;
  } catch {
    return false;
  }
}

export default function BouwerIsolatieKader({
  taal,
  apparaat,
  zoomPct,
  thema,
  merkSysteem,
  modus = 'iframe',
  referentieBreedtePx = STANDAARD_REFERENTIE_BREEDTE_PX,
  extraCss,
  onAfmetingChange,
  frameRef,
  className = '',
  children,
}: BouwerIsolatieKaderProps) {
  const uk = taal === 'uk';
  const rawId = useId();
  const poortScopeId = useMemo(() => `sb-poort-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`, [rawId]);
  const internePortRef = useRef<HTMLDivElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const iframeSheetRef = useRef<CSSStyleSheet | null>(null);
  const parentSheetRef = useRef<CSSStyleSheet | null>(null);
  const [iframeWortel, setIframeWortel] = useState<HTMLDivElement | null>(null);
  const [iframeHoogte, setIframeHoogte] = useState<number>(620);

  const schaal = Math.max(0.35, Math.min(2, (Number(zoomPct) || 100) / 100));
  const { breedtePx, referentiePx, schaalFactor, schaalCss } = useMemo(
    () => berekenKaderSchaal(apparaat, referentieBreedtePx),
    [apparaat, referentieBreedtePx],
  );

  const geisoleerdeCss = useMemo(
    () => bouwIsolatieStijlBlok({
      referentieBreedtePx: referentiePx,
      thema,
      merkSysteem,
      extraCss,
      wortelSelector: modus === 'iframe' ? '.sb-isolatie-poort' : `.sb-isolatie-poort[data-sb-poort-id="${poortScopeId}"]`,
    }),
    [referentiePx, thema, merkSysteem, extraCss, modus, poortScopeId],
  );

  // Ініціалізуємо Same-Origin about:blank iframe без <style> і <script> тегів у DOM
  useEffect(() => {
    if (modus !== 'iframe') {
      setIframeWortel(null);
      return;
    }
    const frameEl = iframeRef.current;
    if (!frameEl) return;

    const koppelWortel = () => {
      try {
        const doc = frameEl.contentDocument;
        const win = frameEl.contentWindow as (Window & typeof globalThis) | null;
        if (!doc || !doc.body) return;

        doc.documentElement.lang = taal;
        if (doc.head && !doc.head.querySelector('meta[charset]')) {
          const meta = doc.createElement('meta');
          meta.setAttribute('charset', 'utf-8');
          doc.head.appendChild(meta);
        }

        let mount = doc.getElementById('sb-iframe-wortel') as HTMLDivElement | null;
        if (!mount) {
          mount = doc.createElement('div');
          mount.id = 'sb-iframe-wortel';
          mount.className = 'sb-isolatie-poort is-iframe-wortel';
          doc.body.innerHTML = '';
          doc.body.appendChild(mount);
        }

        const parentCssFallback = kloonParentStylesheetsNaarIframe(doc);
        const basisCss = `html,body{margin:0;padding:0;height:auto;min-height:100%;background:${thema.achtergrond};color:${thema.tekst};font-family:${thema.tekstLettertype};}body{overflow-x:hidden;}#sb-iframe-wortel{width:100%;min-height:100%;height:auto;container-type:inline-size;container-name:sb-sectie;}`;
        pasCssViaAdoptedSheetsToe(doc, win, iframeSheetRef, [parentCssFallback, basisCss, geisoleerdeCss]);

        mount.style.setProperty('--sb-referentie-breedte', `${referentiePx}px`);
        mount.style.setProperty('--sb-apparaat-breedte', `${breedtePx}px`);
        mount.style.setProperty('--sb-schaal', schaalCss);
        mount.style.setProperty('--sb-schaal-factor', String(schaalFactor));

        setIframeWortel(mount);
      } catch {
        setIframeWortel(null);
      }
    };

    koppelWortel();
    frameEl.addEventListener('load', koppelWortel);
    return () => {
      frameEl.removeEventListener('load', koppelWortel);
    };
  }, [modus, taal, thema, geisoleerdeCss, breedtePx, referentiePx, schaalCss, schaalFactor]);

  // Динамічні токени для container-режиму або fallback-порту через document.adoptedStyleSheets (0 <style> елементів)
  useEffect(() => {
    if (typeof document === 'undefined' || typeof window === 'undefined') return;
    if (modus === 'iframe' && iframeWortel) return;

    const actief = pasCssViaAdoptedSheetsToe(document, window, parentSheetRef, [geisoleerdeCss]);
    return () => {
      if (!actief) return;
      const sheet = parentSheetRef.current;
      if (sheet && 'adoptedStyleSheets' in document && Array.isArray(document.adoptedStyleSheets)) {
        document.adoptedStyleSheets = document.adoptedStyleSheets.filter((s) => s !== sheet);
      }
      parentSheetRef.current = null;
    };
  }, [modus, iframeWortel, geisoleerdeCss]);

  // Синхронізуємо переданий frameRef з активним вузлом полотна (iframeWortel або internePort)
  useEffect(() => {
    if (!frameRef) return;
    const doel = modus === 'iframe' && iframeWortel ? iframeWortel : internePortRef.current;
    (frameRef as { current: HTMLDivElement | null }).current = doel;
  }, [frameRef, modus, iframeWortel]);

  // ResizeObserver синхронізація координат і розмірів для зовнішнього Host Overlay
  useEffect(() => {
    const doel = modus === 'iframe' && iframeWortel ? iframeWortel : internePortRef.current;
    if (!doel) return;

    const meldAfmeting = () => {
      const rect = doel.getBoundingClientRect();
      const b = Math.max(breedtePx, Math.round(rect.width || breedtePx));
      const inhoudHoogte = doel.scrollHeight || rect.height || 520;
      const h = Math.max(420, Math.round(inhoudHoogte));
      if (modus === 'iframe') {
        setIframeHoogte((prev) => (Math.abs(prev - h) >= 2 ? h : prev));
      }
      onAfmetingChange?.({
        breedte: b,
        hoogte: h,
        schaal,
        schaalFactor,
      });
    };

    meldAfmeting();
    if (typeof ResizeObserver !== 'function') return;

    let rafId = 0;
    const ro = new ResizeObserver(() => {
      if (typeof requestAnimationFrame === 'function') {
        if (rafId) cancelAnimationFrame(rafId);
        rafId = requestAnimationFrame(meldAfmeting);
      } else {
        meldAfmeting();
      }
    });
    ro.observe(doel);
    return () => {
      if (rafId && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [modus, iframeWortel, breedtePx, schaal, schaalFactor, onAfmetingChange]);

  const poortStijl: CSSProperties & Record<string, string | number> = {
    width: `${breedtePx}px`,
    containerType: 'inline-size',
    containerName: 'sb-sectie',
    isolation: 'isolate',
    contain: 'layout style',
    background: thema.achtergrond,
    color: thema.tekst,
    fontFamily: thema.tekstLettertype,
    '--sb-referentie-breedte': `${referentiePx}px`,
    '--sb-apparaat-breedte': `${breedtePx}px`,
    '--sb-schaal': schaalCss,
    '--sb-schaal-factor': schaalFactor,
  };

  const omhulselStijl: CSSProperties = {
    transform: schaal !== 1 ? `scale(${schaal})` : undefined,
    transformOrigin: 'top center',
    width: `${breedtePx}px`,
  };

  return (
    <div
      className={`sb-isolatie-omhulsel is-${apparaat} ${modus === 'iframe' ? 'is-iframe-modus' : 'is-container-modus'} ${className}`.trim()}
      data-sb-isolatie-modus={modus}
      data-sb-apparaat={apparaat}
      data-sb-breedte={breedtePx}
      style={omhulselStijl}
    >
      <div className='sb-isolatie-badge' aria-hidden='true'>
        <span>{breedtePx}px</span>
        <span>·</span>
        <span>{Math.round(schaal * 100)}%</span>
        <span>·</span>
        <span>{modus === 'iframe' ? (uk ? 'Ізольований кадр' : 'Geïsoleerd kader') : (uk ? 'Ізольований порт' : 'Geïsoleerde poort')}</span>
      </div>

      {modus === 'iframe' ? (
        <>
          <iframe
            ref={iframeRef}
            className='sb-isolatie-iframe'
            title={uk ? 'Ізольоване полотно сайту' : 'Geïsoleerd sitedoek'}
            style={{ display: iframeWortel ? 'block' : 'none', width: `${breedtePx}px`, height: `${iframeHoogte}px` }}
          />
          {iframeWortel
            ? createPortal(children, iframeWortel)
            : (
              <div
                ref={internePortRef}
                className={`sb-doek-kader sb-isolatie-poort is-${apparaat}`}
                data-sb-isolatie='container-fallback'
                data-sb-poort-id={poortScopeId}
                style={poortStijl}
              >
                {children}
              </div>
            )}
        </>
      ) : (
        <div
          ref={internePortRef}
          className={`sb-doek-kader sb-isolatie-poort is-${apparaat}`}
          data-sb-isolatie='container'
          data-sb-poort-id={poortScopeId}
          style={poortStijl}
        >
          {children}
        </div>
      )}
    </div>
  );
}
