// Vertaalstrook in de brief (pakket 3 «Adaptive Mail Canvas», 24.10.2026). Макет: «смуга перекладу: перемикач «Оригінал / Переклад /
// Порівняти»». Oorspronkelijk = de brief zoals hij kwam (met al zijn opmaak, altijd bereikbaar); Переклад = de bestaande vertaling op de
// plaats zelf (src/mail/AiVertalingBalk.tsx doet het verzoek); Порівняти = de tabel per alinea (src/mail/VergelijkTabel.tsx).
// Zonder privé-agent met mail.read: alleen «Оригінал» kan, en dat staat erbij — er wordt niets weggestuurd.
import { ChevronDown, Info, Languages, LoaderCircle, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { taalLabel } from '../../shared/ai-vertaling';
import { useLeesVenster } from './LeesVenster';
import './ai-blok.css';

export type VertaalModus = 'origineel' | 'vertaling' | 'vergelijk';
type Props = {
  lang: 'uk' | 'nl';
  modus: VertaalModus;
  bronTaal: string;
  doelTaal: string;
  /** Er is een privé-agent die mag vertalen. */
  kan: boolean;
  bezig: boolean;
  /** «Перекладено … рушієм …» staat al op de plaat boven de tekst; hier alleen de talen. */
  onModus: (m: VertaalModus) => void;
  /** STROOK-001: ✕ — verbergt alleen de strook voor deze brief (src/mail/stroken-sluiten.ts); de weergave blijft. */
  onSluit?: () => void;
  /** STROOK-002: een regel verbergt deze strook normaal; hier toch getoond — «… · Показувати завжди» (src/mail/StrookNazorg.tsx RegelHint). */
  regelHint?: ReactNode;
  /** UPD-010: слот верхньої панелі переглядача; коли передано, смуга перекладу займає повноцінну смугу в шапці вікна. */
  kopHost?: HTMLElement | null;
};

const KEUZES: Array<{ id: VertaalModus; uk: string; nl: string }> = [
  { id: 'origineel', uk: 'Оригінал', nl: 'Origineel' },
  { id: 'vertaling', uk: 'Переклад', nl: 'Vertaling' },
  { id: 'vergelijk', uk: 'Порівняти', nl: 'Vergelijken' },
];

const EIGEN_TAAL_NAMEN: Record<string, { uk: string; nl: string }> = {
  uk: { uk: 'Українська', nl: 'Oekraïens' },
  nl: { uk: 'Нідерландська', nl: 'Nederlands' },
  en: { uk: 'Англійська', nl: 'Engels' },
  de: { uk: 'Німецька', nl: 'Duits' },
  fr: { uk: 'Французька', nl: 'Frans' },
  pl: { uk: 'Польська', nl: 'Pools' },
  es: { uk: 'Іспанська', nl: 'Spaans' },
  it: { uk: 'Італійська', nl: 'Italiaans' },
  pt: { uk: 'Португальська', nl: 'Portugees' },
};
const weergaveTaalNaam = (lang: 'uk' | 'nl', code: string) => {
  const k = String(code || '').trim().toLowerCase();
  return EIGEN_TAAL_NAMEN[k]?.[lang] || taalLabel(lang, k) || k.toUpperCase();
};

export default function VertaalStrook({ lang, modus, bronTaal, doelTaal, kan, bezig, onModus, onSluit, regelHint, kopHost }: Props) {
  const t = (uk: string, nl: string) => (lang === 'uk' ? uk : nl);
  const id = useId();
  const lv = useLeesVenster();
  const kopActief = kopHost && (!lv || (lv.modus !== 'telefoon' && lv.breedte !== 'smal')) ? kopHost : null;
  const alsPil = Boolean(kopActief) && lv?.breedte === 'midden';
  const inKop = Boolean(kopActief) && !alsPil;
  const [open, setOpen] = useState(false);
  const kopWrapRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!alsPil || !open) return;
    const toets = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const buiten = (e: PointerEvent) => {
      const wrap = kopWrapRef.current;
      if (wrap && e.target instanceof Node && !wrap.contains(e.target)) setOpen(false);
    };
    const inBrief = () => {
      window.setTimeout(() => {
        const wrap = kopWrapRef.current;
        const actief = document.activeElement;
        if (wrap && actief instanceof HTMLIFrameElement && !wrap.contains(actief)) setOpen(false);
      }, 0);
    };
    document.addEventListener('keydown', toets);
    document.addEventListener('pointerdown', buiten);
    window.addEventListener('blur', inBrief);
    return () => {
      document.removeEventListener('keydown', toets);
      document.removeEventListener('pointerdown', buiten);
      window.removeEventListener('blur', inBrief);
    };
  }, [alsPil, open]);
  useEffect(() => {
    if (!alsPil && open) setOpen(false);
  }, [alsPil, open]);
  const zonderTekst = t('Переклад потребує ШІ-агента («Доступ ШІ»); без нього лист нікуди не надсилається.', 'Vertalen vraagt een AI-agent («AI-toegang»); zonder agent gaat het bericht nergens heen.');
  const bronNaam = weergaveTaalNaam(lang, bronTaal);
  const doelNaam = weergaveTaalNaam(lang, doelTaal);
  const inhoud = (
    <div className='vertaal-strook' data-vertaal-strook data-in-kop={inKop ? 'ja' : undefined} data-in-paneel={alsPil ? 'ja' : undefined} data-modus={modus} role='group' aria-labelledby={`${id}-kop`} data-mail-translation-skip='true'>
      <span className='vertaal-strook-talen' id={`${id}-kop`}>
        <Languages aria-hidden='true' />
        <span><span className='vertaal-strook-voorvoegsel'>{t('Мова листа', 'Taal van het bericht')}: </span>{bronNaam} → {doelNaam}</span>
      </span>
      <span className='lz-segment vertaal-strook-keuze'>
        {KEUZES.map((k) => (
          <label key={k.id} data-modus={k.id} title={k.id !== 'origineel' && !kan ? t('Потрібен ШІ-агент у «Доступ ШІ»', 'Er is een AI-agent nodig in «AI-toegang»') : undefined}>
            <input type='radio' name={`${id}-m`} checked={modus === k.id} disabled={k.id !== 'origineel' && !kan} onChange={() => onModus(k.id)} />
            <span>{t(k.uk, k.nl)}</span>
          </label>
        ))}
      </span>
      {bezig && <LoaderCircle className='spin vertaal-strook-bezig' aria-label={t('Перекладаємо…', 'Bezig met vertalen…')} />}
      {!kan && inKop && <button type='button' className='vertaal-strook-info' aria-label={zonderTekst} data-tooltip={zonderTekst} title={zonderTekst}><Info aria-hidden='true' /></button>}
      {onSluit && <button type='button' className='mail-strook-sluit' data-strook-sluit='taal' aria-label={t('Сховати смугу мови для цього листа', 'Taalstrook verbergen voor dit bericht')} title={t('Сховати смугу для цього листа. Лист лишиться в поточному вигляді (оригінал, переклад чи порівняння). Повернути смугу — кнопка з літерами в шапці листа, поруч з ⓘ.', 'Verbergt de strook voor dit bericht. Het bericht blijft in de huidige weergave (origineel, vertaling of vergelijking). Terughalen — de knop met letters in de kop van het bericht, naast ⓘ.')} onClick={() => { setOpen(false); onSluit(); }}><X aria-hidden='true' /></button>}
      {regelHint}
      {!kan && !inKop && <small className='vertaal-strook-zonder'>{zonderTekst}</small>}
    </div>
  );
  if (kopActief && alsPil) {
    const bronCode = String(bronTaal || 'auto').trim().toUpperCase();
    const doelCode = String(doelTaal || lang).trim().toUpperCase();
    const huidigeNaam = KEUZES.find((k) => k.id === modus);
    const knopTip = `${bronNaam} → ${doelNaam}${huidigeNaam ? ` · ${t(huidigeNaam.uk, huidigeNaam.nl)}` : ''}`;
    return createPortal(
      <div ref={kopWrapRef} className='mail-kop-dropdown' data-kop-soort='taal' data-mail-translation-skip='true'>
        <button
          type='button'
          className={`mail-kop-pil${modus !== 'origineel' ? ' is-actief' : ''}`}
          data-kop-soort='taal'
          data-modus={modus}
          aria-expanded={open}
          aria-controls={`${id}-taal-paneel`}
          aria-label={knopTip}
          data-tooltip={knopTip}
          onClick={() => setOpen((v) => !v)}
        >
          <Languages aria-hidden='true' />
          <span className='mail-kop-pil-code'>{`${bronCode}→${doelCode}`}</span>
          {modus !== 'origineel' && (
            <span className='mail-kop-pil-teller'>{modus === 'vertaling' ? t('П', 'V') : t('П/О', 'V/O')}</span>
          )}
          <ChevronDown aria-hidden='true' className='mail-kop-pil-pijl' />
        </button>
        {open && (
          <div id={`${id}-taal-paneel`} className='mail-kop-paneel' data-kop-soort='taal' role='dialog' aria-label={t('Переклад листа', 'Berichtvertaling')}>
            {inhoud}
          </div>
        )}
      </div>,
      kopActief,
    );
  }
  return kopActief ? createPortal(inhoud, kopActief) : inhoud;
}
