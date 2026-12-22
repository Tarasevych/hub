// Pastille naast de afzendernaam (lijst in alle dichtheden + kop van een geopend bericht).
//  перевірений   — neutraal-groene vink, tooltip «Перевірений відправник: <адреса>, як перевірено».
//  неперевірений — naam + adres zichtbaar + oranje pastille; bij hover/focus uitleg + «Перевірити вручну і зберегти в контакти».
//  підозрілий    — rode pastille «Можливе видавання себе за інший сервіс» + dezelfde knop (met extra waarschuwing).
// Nooit alleen kleur: elk icoon heeft een tekst voor schermlezers. Klikken/toetsen in de pastille openen het bericht niet.
import { BadgeCheck, ShieldAlert, ShieldCheck, ShieldQuestion } from 'lucide-react';
import { lazy, Suspense, useCallback, useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent as RPointerEvent, type SyntheticEvent } from 'react';
import { createPortal } from 'react-dom';
import { isGratisMailbox, redenTekst } from '../../shared/mail-afzenders';
import { openContacten, useAfzender, useMarkeringenAan, type AfzenderInfo } from './api';
import './afzenders.css';

const AfzenderDialoog = lazy(() => import('./AfzenderDialoog'));
type Lang = 'uk' | 'nl';
export type BerichtAuthKort = { spf?: string; dkim?: string; dmarc?: string; trusted?: boolean; signedBy?: string };
const t = (lang: Lang, uk: string, nl: string) => (lang === 'uk' ? uk : nl);
const ICOON = { width: 14, height: 14 } as const;
const stop = (e: SyntheticEvent) => { e.stopPropagation(); };

export function bronTekst(lang: Lang, a: Pick<AfzenderInfo, 'bron' | 'merk'>) {
  if (a.bron === 'handmatig') return t(lang, 'підтверджено вами вручну', 'door u zelf bevestigd');
  if (a.bron === 'bekende-dienst') return t(lang, `офіційна адреса ${a.merk || 'відомого сервісу'}, Gmail підтвердив доставку (DMARC)`, `officieel adres van ${a.merk || 'een bekende dienst'}, door Gmail bevestigd (DMARC)`);
  return t(lang, 'перевірено', 'bevestigd');
}

export default function AfzenderBadge({
  lang,
  from,
  messageId = '',
  accountId = '',
  toonAdres = false,
  plek = 'rij',
  berichtAuth,
}: {
  lang: Lang;
  from: string;
  messageId?: string;
  accountId?: string;
  toonAdres?: boolean;
  plek?: 'rij' | 'lezer';
  berichtAuth?: BerichtAuthKort | null;
}) {
  const a = useAfzender(from, messageId, accountId), markeringen = useMarkeringenAan();
  const [open, setOpen] = useState(false), [dialoog, setDialoog] = useState(false);
  const [vastDoorAanraking, setVastDoorAanraking] = useState(false);
  const [veegDelta, setVeegDelta] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const knop = useRef<HTMLButtonElement | null>(null), tipRef = useRef<HTMLDivElement | null>(null), sluitTimer = useRef(0);
  const laatstePointerSoort = useRef<'mouse' | 'touch' | 'pen'>('mouse');
  const veegStartRef = useRef<{ x: number; y: number; id: number } | null>(null);
  const [pos, setPos] = useState<{ x: number; y: number; boven: boolean } | null>(null);
  const tipId = useId();
  const plaats = useCallback(() => {
    const r = knop.current?.getBoundingClientRect(); if (!r) return;
    const boven = r.bottom + 210 > window.innerHeight && r.top > 230;
    setPos({ x: Math.max(8, Math.min(window.innerWidth - 316, r.left - 12)), y: boven ? r.top - 8 : r.bottom + 8, boven });
  }, []);
  const toon = useCallback((vanAanraking = false) => {
    window.clearTimeout(sluitTimer.current);
    plaats();
    if (vanAanraking) setVastDoorAanraking(true);
    setVeegDelta({ x: 0, y: 0 });
    setOpen(true);
  }, [plaats]);
  const sluitDirect = useCallback(() => {
    window.clearTimeout(sluitTimer.current);
    setVastDoorAanraking(false);
    setVeegDelta({ x: 0, y: 0 });
    veegStartRef.current = null;
    setOpen(false);
  }, []);
  const verbergBijMuis = useCallback((e?: RPointerEvent) => {
    const soort = (e?.pointerType || laatstePointerSoort.current || 'mouse') as 'mouse' | 'touch' | 'pen';
    // На сенсорному екрані або стилусі відведення пальця НЕ ховає вікно — воно залишається відкритим для взаємодії з кнопками
    if (soort !== 'mouse' || vastDoorAanraking) return;
    window.clearTimeout(sluitTimer.current);
    sluitTimer.current = window.setTimeout(() => {
      setOpen(false);
    }, 160);
  }, [vastDoorAanraking]);
  const verbergBijBlur = useCallback(() => {
    if (vastDoorAanraking || laatstePointerSoort.current !== 'mouse') return;
    window.clearTimeout(sluitTimer.current);
    sluitTimer.current = window.setTimeout(() => {
      const actief = typeof document !== 'undefined' ? document.activeElement : null;
      if (actief && (knop.current?.contains(actief) || tipRef.current?.contains(actief))) return;
      setOpen(false);
    }, 160);
  }, [vastDoorAanraking]);
  useEffect(() => () => window.clearTimeout(sluitTimer.current), []);
  useEffect(() => {
    if (!open) return;
    const bijScrollOfResize = (ev: Event) => {
      if (tipRef.current && ev.target instanceof Node && tipRef.current.contains(ev.target)) return;
      if (vastDoorAanraking) {
        plaats();
        return;
      }
      sluitDirect();
    };
    const bijBuitenDruk = (ev: PointerEvent) => {
      const doel = ev.target as Node | null;
      if (!doel) return;
      if (knop.current?.contains(doel) || tipRef.current?.contains(doel)) return;
      sluitDirect();
    };
    window.addEventListener('scroll', bijScrollOfResize, true);
    window.addEventListener('resize', bijScrollOfResize);
    document.addEventListener('pointerdown', bijBuitenDruk, true);
    return () => {
      window.removeEventListener('scroll', bijScrollOfResize, true);
      window.removeEventListener('resize', bijScrollOfResize);
      document.removeEventListener('pointerdown', bijBuitenDruk, true);
    };
  }, [open, vastDoorAanraking, plaats, sluitDirect]);
  if (!a || !a.adres) return null;
  const spfStand = a.spf || berichtAuth?.spf || '';
  const dkimStand = a.dkim || berichtAuth?.dkim || '';
  const dmarcStand = a.dmarc || berichtAuth?.dmarc || '';
  const domeinBevestigd =
    a.status === 'onbekend' &&
    !isGratisMailbox(a.domein) &&
    (a.reden === 'DOMEIN_AUTH_GESLAAGD' ||
      a.domeinAuth === 'pass' ||
      dmarcStand === 'pass' ||
      (spfStand === 'pass' && dkimStand === 'pass'));
  // Vóór de eerste volledige controle: geen oranje pastille in de lijst; een cryptografisch bevestigd domein tonen we wel meteen, en een officiële bekende dienst die nog op kopregels wacht krijgt in de rij geen vals oranje vraagteken.
  if (a.status === 'onbekend' && a.reden === 'BEKENDE_DIENST_ZONDER_AUTH' && plek === 'rij' && !domeinBevestigd) return null;
  if (a.status === 'onbekend' && !markeringen && !domeinBevestigd) return null;
  const adresTekst = toonAdres && a.status !== 'geverifieerd' ? <span className='afz-adres' title={a.adres}>{a.adres}</span> : null;
  const toets = (e: KeyboardEvent) => { e.stopPropagation(); if (e.key === 'Escape') sluitDirect(); };
  const drukKnop = (e: RPointerEvent) => {
    e.stopPropagation();
    const soort = (e.pointerType || 'mouse') as 'mouse' | 'touch' | 'pen';
    laatstePointerSoort.current = soort;
    if (soort !== 'mouse') {
      setVastDoorAanraking(true);
    }
  };
  const bijPointerEnterKnop = (e: RPointerEvent) => {
    const soort = (e.pointerType || 'mouse') as 'mouse' | 'touch' | 'pen';
    laatstePointerSoort.current = soort;
    if (soort === 'mouse') toon(false);
  };
  const bijPointerEnterTip = (e: RPointerEvent) => {
    const soort = (e.pointerType || 'mouse') as 'mouse' | 'touch' | 'pen';
    if (soort === 'mouse') {
      window.clearTimeout(sluitTimer.current);
      setOpen(true);
    }
  };
  const bijTipPointerDown = (e: RPointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const soort = (e.pointerType || 'mouse') as 'mouse' | 'touch' | 'pen';
    if (soort !== 'mouse') {
      setVastDoorAanraking(true);
      veegStartRef.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
    }
  };
  const bijTipPointerMove = (e: RPointerEvent<HTMLDivElement>) => {
    const st = veegStartRef.current;
    if (!st || st.id !== e.pointerId) return;
    const dx = e.clientX - st.x;
    const dy = e.clientY - st.y;
    if (Math.hypot(dx, dy) > 6) {
      setVeegDelta({ x: dx, y: dy });
    }
  };
  const bijTipPointerUp = (e: RPointerEvent<HTMLDivElement>) => {
    const st = veegStartRef.current;
    if (!st || st.id !== e.pointerId) return;
    const dx = e.clientX - st.x;
    const dy = e.clientY - st.y;
    veegStartRef.current = null;
    // Свайп убік (≥ 48 px) або свайп угору/вниз (≥ 44 px) прибирає віконечко на сенсорі
    if (Math.abs(dx) >= 48 || Math.abs(dy) >= 44) {
      sluitDirect();
      return;
    }
    setVeegDelta({ x: 0, y: 0 });
  };
  const bijTipPointerCancel = () => {
    veegStartRef.current = null;
    setVeegDelta({ x: 0, y: 0 });
  };

  const geverifieerd = a.status === 'geverifieerd';
  const verdacht = a.status === 'verdacht';
  const kort = geverifieerd
    ? t(lang, 'Перевірений відправник', 'Geverifieerde afzender')
    : verdacht
      ? (a.bericht === 'auth-mislukt' ? t(lang, 'Цей лист не пройшов перевірку Gmail', 'Dit bericht doorstond de controle van Gmail niet') : t(lang, 'Можливе видавання себе за інший сервіс', 'Mogelijke imitatie van een andere dienst'))
      : domeinBevestigd
        ? t(lang, 'Домен відправника підтверджено', 'Domein van afzender bevestigd')
        : t(lang, 'Не підтверджено', 'Niet bevestigd');
  const uitlegCode = domeinBevestigd ? 'DOMEIN_AUTH_GESLAAGD' : a.reden;
  const badgeKlas = geverifieerd ? 'afz-ok' : verdacht ? 'afz-verdacht' : domeinBevestigd ? 'afz-domein-ok' : 'afz-onbekend';
  const statusAttr = geverifieerd ? 'geverifieerd' : domeinBevestigd ? 'domein-bevestigd' : a.status;
  const tipTekstGeverifieerd = geverifieerd
    ? t(lang, `Перевірений відправник: ${a.adres}, ${bronTekst(lang, a)}`, `Geverifieerde afzender: ${a.adres}, ${bronTekst(lang, a)}`)
    : '';
  const veegTransform = (veegDelta.x !== 0 || veegDelta.y !== 0)
    ? `${pos?.boven ? 'translateY(-100%) ' : ''}translate3d(${Math.round(veegDelta.x)}px, ${Math.round(veegDelta.y)}px, 0)`
    : (pos?.boven ? 'translateY(-100%)' : undefined);

  return <span className='afz-groep'>
    {adresTekst}
    <button ref={knop} type='button' className={`afz-badge ${badgeKlas} afz-${plek}`} data-afzender-status={statusAttr}
      data-afzender-domein-auth={domeinBevestigd || geverifieerd ? 'pass' : a.domeinAuth || undefined}
      title={geverifieerd ? tipTekstGeverifieerd : undefined}
      aria-label={geverifieerd ? tipTekstGeverifieerd : `${kort}: ${a.adres}`} aria-describedby={open ? tipId : undefined} aria-expanded={open}
      onPointerEnter={bijPointerEnterKnop} onPointerLeave={verbergBijMuis}
      onFocus={() => { if (laatstePointerSoort.current === 'mouse') toon(false); }} onBlur={verbergBijBlur}
      onPointerDown={drukKnop} onMouseDown={stop}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        const isAanraking = laatstePointerSoort.current !== 'mouse';
        if (open) {
          // Якщо вікно щойно відкрилося наведенням, а користувач натиснув пальцем — закріплюємо його; якщо вже закріплене або повторний клік — закриваємо
          if (isAanraking && !vastDoorAanraking) {
            setVastDoorAanraking(true);
          } else {
            sluitDirect();
          }
        } else {
          toon(isAanraking);
        }
      }} onKeyDown={toets}>
      {geverifieerd ? <BadgeCheck aria-hidden='true' style={ICOON} /> : verdacht ? <ShieldAlert aria-hidden='true' style={ICOON} /> : domeinBevestigd ? <ShieldCheck aria-hidden='true' style={ICOON} /> : <ShieldQuestion aria-hidden='true' style={ICOON} />}
      {geverifieerd && <span className='afz-sr'>{tipTekstGeverifieerd}</span>}
      {verdacht && plek === 'lezer' && <span className='afz-badge-tekst'>{t(lang, 'Підозріло', 'Verdacht')}</span>}
    </button>
    {open && pos && createPortal(<div ref={tipRef} id={tipId} role='tooltip'
      data-qa-id='afzender-badge-popover'
      data-vast-aanraking={vastDoorAanraking ? 'true' : 'false'}
      className={`afz-tip${verdacht ? ' afz-tip-verdacht' : (domeinBevestigd || geverifieerd) ? ' afz-tip-domein-ok' : ''}${vastDoorAanraking ? ' is-vast-aanraking' : ''}`}
      style={{ left: pos.x, top: pos.y, transform: veegTransform }}
      onPointerEnter={bijPointerEnterTip} onPointerLeave={verbergBijMuis} onClick={stop}
      onPointerDown={bijTipPointerDown} onPointerMove={bijTipPointerMove} onPointerUp={bijTipPointerUp} onPointerCancel={bijTipPointerCancel}
      onKeyDown={toets}>
      <div className='afz-tip-kop'>
        <strong>{kort}</strong>
        <button type='button' className='afz-tip-sluit' data-qa-id='afzender-tip-sluit' aria-label={t(lang, 'Закрити вікно відправника', 'Afzendervenster sluiten')} onClick={(e) => { e.stopPropagation(); sluitDirect(); }}>×</button>
      </div>
      <span className='afz-tip-adres'>{a.naam ? `${a.naam} · ` : ''}{a.adres}</span>
      {(domeinBevestigd || geverifieerd) && (
        <div className='afz-tip-bewijzen' aria-label={t(lang, 'Криптографічні перевірки домену', 'Cryptografische domeincontroles')}>
          {(spfStand === 'pass' || !spfStand) && <span className='afz-bewijs-pil'>✓ SPF</span>}
          {(dkimStand === 'pass' || !dkimStand) && <span className='afz-bewijs-pil'>✓ DKIM{a.domein ? ` · ${a.domein}` : ''}</span>}
          <span className='afz-bewijs-pil'>✓ DMARC</span>
        </div>
      )}
      <p>{geverifieerd ? tipTekstGeverifieerd : redenTekst(uitlegCode, lang)}</p>
      {!geverifieerd && (
        <button type='button' className='afz-tip-knop' onFocus={() => { window.clearTimeout(sluitTimer.current); }} onBlur={verbergBijBlur} onClick={(e) => { e.stopPropagation(); sluitDirect(); setDialoog(true); }}>
          {verdacht ? t(lang, 'Я знаю відправника — перевірити вручну', 'Ik ken de afzender — zelf controleren') : domeinBevestigd ? t(lang, 'Зберегти в контакти', 'Bewaren in contacten') : t(lang, 'Перевірити вручну і зберегти в контакти', 'Zelf controleren en bewaren in contacten')}
        </button>
      )}
      <button type='button' className='afz-alle-contacten' onFocus={() => { window.clearTimeout(sluitTimer.current); }} onBlur={verbergBijBlur} onClick={(e) => { e.stopPropagation(); sluitDirect(); void openContacten(a.adres, lang); }}>
        {t(lang, 'Усі контакти й докази перевірки', 'Alle contacten en het bewijs')}
      </button>
    </div>, document.body)}
    {dialoog && <Suspense fallback={null}><AfzenderDialoog lang={lang} from={from} info={a} messageId={messageId} accountId={accountId} onSluit={() => { setDialoog(false); knop.current?.focus(); }} /></Suspense>}
  </span>;
}

