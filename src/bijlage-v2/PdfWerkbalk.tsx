// Bijlageviewer v2 — compacte PDF-balk (vlag `bijlage-viewer-v2`):
// 1. De functionele knoppen voor schaal en passend maken ([Ширина | Сторінка | 100%] en [− 135% +]) worden rechtstreeks in de
//    ene bovenste knoppenrij van de kop (.bv2-werkbalk-pdf-slot) geplaatst, zodat er nooit een derde kopregel ontstaat.
// 2. De paginateller en paginasprong ([‹ [ 1 ] / N ›]) staan als een kleine, halftransparante capsule onderaan in het midden
//    van het scherm (.bv2-pagina-onderpil). De capsule verschijnt bij openen, bladeren, muisbeweging of aanraking, verbergt
//    zich automatisch na ~3,8 s stilte, maar blijft gegarandeerd zichtbaar zolang de gebruiker een paginanummer invoert of
//    de capsule aanraakt/aanwijst. Het ingevoerde nummer wordt altijd begrensd tot 1..totaal.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, ChevronLeft, ChevronRight, ChevronsUp, Columns2, MoveHorizontal, RectangleVertical } from 'lucide-react';
import { IconKnop, Segmenten, ZoomGroep } from './Knoppen';
import { schrijfVoorkeur } from './vlag';
import './bijlage-v2.css';

type Fit = 'width' | 'page' | 'actual';
const ZICHT_DUUR_MS = 3800;

export function begrensPaginaNummer(ruw: string | number, totaal: number, terugval: number): number {
  const max = Math.max(1, Math.floor(Number(totaal) || 1));
  const schoon = typeof ruw === 'number' ? ruw : Number(String(ruw).replace(/\D/g, ''));
  if (!Number.isFinite(schoon) || schoon <= 0) return Math.min(max, Math.max(1, Math.floor(terugval || 1)));
  return Math.min(max, Math.max(1, Math.round(schoon)));
}

export default function PdfWerkbalk({ lang, pagina, totaal, fit, zoom, effectief, onSpring, onFit, onZoom, ingeklapt, onInklappen }: {
  lang: 'uk' | 'nl'; pagina: number; totaal: number; fit: Fit; zoom: number; effectief: number;
  onSpring: (n: number) => void; onFit: (f: Fit) => void; onZoom: (fit: Fit, zoom: number) => void; ingeklapt: boolean; onInklappen: (v: boolean) => void;
}) {
  const t = (uk: string, nl: string) => (lang === 'uk' ? uk : nl);
  const [invoer, setInvoer] = useState(String(pagina));
  const [kopSlot, setKopSlot] = useState<HTMLElement | null>(null);
  const [pilZichtbaar, setPilZichtbaar] = useState(true);
  const [invoerFocus, setInvoerFocus] = useState(false);
  const [pilActief, setPilActief] = useState(false);
  const anker = useRef<HTMLSpanElement | null>(null);
  const invoerRef = useRef<HTMLInputElement | null>(null);
  const verbergTimer = useRef<number | undefined>(undefined);
  const focusRef = useRef(false);
  const actiefRef = useRef(false);
  focusRef.current = invoerFocus;
  actiefRef.current = pilActief;

  const naarBegin = () => {
    const h = anker.current?.closest('.mail-viewer-preview-cache') as HTMLElement | null;
    if (!h) { onSpring(1); return; }
    h.scrollTo({ top: 0, behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };

  useEffect(() => {
    if (!focusRef.current) setInvoer(String(pagina));
  }, [pagina]);

  // Zoek de PDF-slot in de ene bovenste knoppenrij (.bv2-werkbalk-pdf-slot) zodat alle functieknoppen op één rij staan.
  useLayoutEffect(() => {
    const el = anker.current;
    if (!el) return;
    const preview = el.closest('.google-mail-attachment-preview, [data-weergave-drager]') as HTMLElement | null;
    const slot = preview?.querySelector<HTMLElement>('.bv2-werkbalk-pdf-slot') || null;
    setKopSlot(slot);
  }, []);

  // Slim automatisch tonen en verbergen van de onderste paginacapsule:
  // zolang invoerFocus of pilActief waar is, verdwijnt de capsule NOOIT tijdens het typen.
  const planVerbergen = () => {
    window.clearTimeout(verbergTimer.current);
    if (focusRef.current || actiefRef.current) {
      setPilZichtbaar(true);
      return;
    }
    verbergTimer.current = window.setTimeout(() => {
      if (!focusRef.current && !actiefRef.current) setPilZichtbaar(false);
    }, ZICHT_DUUR_MS);
  };

  const wekPil = () => {
    setPilZichtbaar(true);
    planVerbergen();
  };

  useEffect(() => {
    if (invoerFocus || pilActief) {
      window.clearTimeout(verbergTimer.current);
      setPilZichtbaar(true);
      return;
    }
    planVerbergen();
    return () => window.clearTimeout(verbergTimer.current);
  }, [invoerFocus, pilActief, pagina, totaal]);

  useEffect(() => {
    const el = anker.current;
    const cache = (el?.closest('.mail-viewer-preview-cache') as HTMLElement | null) || null;
    const preview = (el?.closest('.google-mail-attachment-preview, [data-weergave-drager]') as HTMLElement | null) || null;
    const bijActiviteit = () => wekPil();
    cache?.addEventListener('scroll', bijActiviteit, { passive: true });
    preview?.addEventListener('pointermove', bijActiviteit, { passive: true });
    preview?.addEventListener('pointerdown', bijActiviteit, { passive: true });
    preview?.addEventListener('touchstart', bijActiviteit, { passive: true });
    preview?.addEventListener('wheel', bijActiviteit, { passive: true });
    window.addEventListener('keydown', bijActiviteit, { passive: true });
    planVerbergen();
    return () => {
      window.clearTimeout(verbergTimer.current);
      cache?.removeEventListener('scroll', bijActiviteit);
      preview?.removeEventListener('pointermove', bijActiviteit);
      preview?.removeEventListener('pointerdown', bijActiviteit);
      preview?.removeEventListener('touchstart', bijActiviteit);
      preview?.removeEventListener('wheel', bijActiviteit);
      window.removeEventListener('keydown', bijActiviteit);
    };
  }, []);

  const procent = Math.round(effectief * 100);
  const segment: Fit | null = fit === 'actual' ? (Math.abs(zoom - 1) < 0.001 ? 'actual' : null) : fit;
  const zetProcent = (v: number) => onZoom('actual', Math.min(4, Math.max(0.25, v / 100)));
  const stap = (d: number) => zetProcent(Math.round((procent + d) / 10) * 10);
  useEffect(() => { schrijfVoorkeur({ fit, zoom }); }, [fit, zoom]);

  const bevestigPaginaInvoer = (ruw: string) => {
    const doel = begrensPaginaNummer(ruw, totaal, pagina);
    setInvoer(String(doel));
    if (doel !== pagina) onSpring(doel);
  };

  const bovenGereedschap = ingeklapt ? (
    <nav className='bv2-pdfbalk is-ingeklapt' role='toolbar' aria-label={t('Керування PDF', 'PDF-bediening')} data-bv2='pdfbalk'>
      <IconKnop label={t('Показати інструменти PDF', 'PDF-gereedschap tonen')} onClick={() => { onInklappen(false); schrijfVoorkeur({ balkIngeklapt: false }); }} data='pdf-uitklappen'><ChevronDown size={16} /></IconKnop>
    </nav>
  ) : (
    <nav className={`bv2-pdfbalk${kopSlot ? ' is-in-kop' : ''}`} role='toolbar' aria-label={t('Керування PDF', 'PDF-bediening')} data-bv2='pdfbalk'>
      <Segmenten<Fit> label={t('Режим масштабу', 'Zoommodus')} waarde={segment} onKies={onFit} data='pdf-modus' keuzes={[
        { waarde: 'width', label: t('По ширині', 'Breedte'), pict: <MoveHorizontal size={17} /> },
        { waarde: 'page', label: t('Вся сторінка', 'Hele pagina'), pict: <RectangleVertical size={17} /> },
        { waarde: 'actual', label: t('Справжній розмір 100%', 'Werkelijke grootte 100%'), pict: <span className='bv2-pict-tekst'>1:1</span> },
      ]} />
      <ZoomGroep lang={lang} procent={procent} onZet={zetProcent} onMin={() => stap(-10)} onPlus={() => stap(10)} onPassend={() => onFit('width')} data='pdf-zoom' />
      <div className='bv2-groep bv2-pdf-extra'>
        <IconKnop label={t('На початок документа', 'Naar het begin')} uit={pagina <= 1} onClick={naarBegin} data='pdf-begin'><ChevronsUp size={17} /></IconKnop>
        <IconKnop label={t('Сховати інструменти PDF', 'PDF-gereedschap verbergen')} onClick={() => { onInklappen(true); schrijfVoorkeur({ balkIngeklapt: true }); }} data='pdf-inklappen'><Columns2 size={16} /></IconKnop>
      </div>
    </nav>
  );

  const zichtbaar = pilZichtbaar || invoerFocus || pilActief;

  const onderPaginaPil = (
    <div
      className='bv2-pagina-onderpil'
      data-bv2='pdf-pagina-onderpil'
      data-zichtbaar={zichtbaar ? 'ja' : 'nee'}
      data-invoer-actief={invoerFocus ? 'ja' : 'nee'}
      role='group'
      aria-label={t('Сторінки документа', 'Documentpagina’s')}
      onPointerEnter={() => { setPilActief(true); setPilZichtbaar(true); }}
      onPointerLeave={() => { setPilActief(false); }}
      onPointerDown={(e) => { e.stopPropagation(); setPilActief(true); setPilZichtbaar(true); }}
      onTouchStart={(e) => { e.stopPropagation(); setPilActief(true); setPilZichtbaar(true); }}
    >
      <button
        type='button'
        className='bv2-onderpil-knop'
        disabled={pagina <= 1}
        aria-label={t('Попередня сторінка', 'Vorige pagina')}
        onClick={() => { wekPil(); if (pagina > 1) onSpring(pagina - 1); }}
        data-bv2='pdf-vorige'
      >
        <ChevronLeft size={15} />
      </button>
      <form
        className='bv2-pagina bv2-onderpil-form'
        onSubmit={(e) => {
          e.preventDefault();
          bevestigPaginaInvoer(invoer);
          setInvoerFocus(false);
          setPilActief(false);
          invoerRef.current?.blur();
        }}
      >
        <input
          ref={invoerRef}
          aria-label={t(`Сторінка ${pagina} з ${totaal}. Введіть номер від 1 до ${totaal}`, `Pagina ${pagina} van ${totaal}. Typ een nummer van 1 tot ${totaal}`)}
          inputMode='numeric'
          min={1}
          max={totaal}
          value={invoer}
          onChange={(e) => {
            setPilZichtbaar(true);
            const cijfers = e.target.value.replace(/\D/g, '').slice(0, 4);
            if (!cijfers) { setInvoer(''); return; }
            const n = Number(cijfers);
            setInvoer(String(n > totaal ? totaal : n < 1 ? 1 : n));
          }}
          onFocus={(e) => {
            setInvoerFocus(true);
            setPilActief(true);
            setPilZichtbaar(true);
            e.currentTarget.select();
          }}
          onBlur={() => {
            setInvoerFocus(false);
            setPilActief(false);
            if (invoer.trim() !== '') bevestigPaginaInvoer(invoer);
            else setInvoer(String(pagina));
          }}
          data-bv2='pdf-pagina'
        />
        <span className='bv2-onderpil-totaal' aria-hidden='true'>/ {totaal}</span>
      </form>
      <button
        type='button'
        className='bv2-onderpil-knop'
        disabled={pagina >= totaal}
        aria-label={t('Наступна сторінка', 'Volgende pagina')}
        onClick={() => { wekPil(); if (pagina < totaal) onSpring(pagina + 1); }}
        data-bv2='pdf-volgende'
      >
        <ChevronRight size={15} />
      </button>
    </div>
  );

  return <>
    <span ref={anker} className='bv2-pdfbalk-anker' hidden aria-hidden='true' />
    {kopSlot ? createPortal(bovenGereedschap, kopSlot) : bovenGereedschap}
    {onderPaginaPil}
  </>;
}

