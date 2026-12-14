// SITEBOUWER-008 (`SB-VNEXT-01`) — дворівнева ізоляція полотна Same-Origin Canvas:
// суворий контейнер-порт із `container-type: inline-size` (`1280px / 768px / 390px`),
// пропорційним `--sb-schaal` та опційним ізольованим `iframe`-порталом без витоку стилів студії,
// плюс синхронізація розмірів через `ResizeObserver` для зовнішнього шару перекриття.
import {
  useEffect,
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

function bouwIframeBasisDocument(taal: BouwerTaal, stijlCss: string, thema: SiteThemaTokens): string {
  return [
    '<!DOCTYPE html>',
    `<html lang="${taal}">`,
    '<head>',
    '<meta charset="utf-8" />',
    `<style id="sb-iframe-basis-stijl">html,body{margin:0;padding:0;min-height:100%;background:${thema.achtergrond};color:${thema.tekst};font-family:${thema.tekstLettertype};}body{overflow-x:hidden;}</style>`,
    `<style id="sb-iframe-isolatie-stijl">${stijlCss}</style>`,
    '</head>',
    '<body><div id="sb-iframe-wortel" class="sb-isolatie-poort is-iframe-wortel"></div></body>',
    '</html>',
  ].join('');
}

export default function BouwerIsolatieKader({
  taal,
  apparaat,
  zoomPct,
  thema,
  merkSysteem,
  modus = 'container',
  referentieBreedtePx = STANDAARD_REFERENTIE_BREEDTE_PX,
  extraCss,
  onAfmetingChange,
  frameRef,
  className = '',
  children,
}: BouwerIsolatieKaderProps) {
  const uk = taal === 'uk';
  const internePortRef = useRef<HTMLDivElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [iframeWortel, setIframeWortel] = useState<HTMLElement | null>(null);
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
      wortelSelector: '.sb-isolatie-poort',
    }),
    [referentiePx, thema, merkSysteem, extraCss],
  );

  const basisIframeHtml = useMemo(
    () => bouwIframeBasisDocument(taal, geisoleerdeCss, thema),
    [taal, geisoleerdeCss, thema],
  );

  // Синхронізуємо переданий frameRef з портом контейнера
  useEffect(() => {
    if (frameRef && internePortRef.current) {
      (frameRef as { current: HTMLDivElement | null }).current = internePortRef.current;
    }
  }, [frameRef, modus]);

  // Ініціалізуємо портал усередині Same-Origin iframe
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
        const mount = doc?.getElementById('sb-iframe-wortel') ?? null;
        if (mount) {
          setIframeWortel(mount);
        }
      } catch {
        setIframeWortel(null);
      }
    };

    koppelWortel();
    frameEl.addEventListener('load', koppelWortel);
    return () => {
      frameEl.removeEventListener('load', koppelWortel);
    };
  }, [modus, basisIframeHtml]);

  // ResizeObserver синхронізація координат і розмірів для зовнішнього Host Overlay
  useEffect(() => {
    const doel = modus === 'iframe' && iframeWortel ? iframeWortel : internePortRef.current;
    if (!doel) return;

    const meldAfmeting = () => {
      const rect = doel.getBoundingClientRect();
      const b = Math.max(breedtePx, Math.round(rect.width || breedtePx));
      const h = Math.max(320, Math.round(doel.scrollHeight || rect.height || 520));
      if (modus === 'iframe') {
        setIframeHoogte(h);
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
        <span>{modus === 'iframe' ? 'iframe' : (uk ? 'Ізольований порт' : 'Geïsoleerde poort')}</span>
      </div>

      {modus === 'iframe' ? (
        <>
          <iframe
            ref={iframeRef}
            className='sb-isolatie-iframe'
            title={uk ? 'Ізольоване полотно сайту' : 'Geïsoleerd sitedoek'}
            srcDoc={basisIframeHtml}
            style={{ width: `${breedtePx}px`, height: `${iframeHoogte}px` }}
          />
          {iframeWortel
            ? createPortal(children, iframeWortel)
            : (
              <div
                ref={internePortRef}
                className={`sb-doek-kader sb-isolatie-poort is-${apparaat}`}
                data-sb-isolatie='container-fallback'
                style={poortStijl}
              >
                <style data-sb-isolatie-stijl='1'>{geisoleerdeCss}</style>
                {children}
              </div>
            )}
        </>
      ) : (
        <div
          ref={internePortRef}
          className={`sb-doek-kader sb-isolatie-poort is-${apparaat}`}
          data-sb-isolatie='container'
          style={poortStijl}
        >
          <style data-sb-isolatie-stijl='1'>{geisoleerdeCss}</style>
          {children}
        </div>
      )}
    </div>
  );
}
