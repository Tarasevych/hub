// SITEBOUWER-008 — рендерер вставлених розділів (5 слотів + каталог блоків: форми, блог, колекції, акордеон, вкладки, пропозиції, віджети)
// наживо на сторінках Mijn Ruimte з нульовим витоком редакторських контролів і порожніх рамок у режимі відвідувача.
import { useEffect, useMemo, useState } from 'react';
import DOMPurify from 'dompurify';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Calendar,
  Check,
  Database,
  ExternalLink,
  Mail,
  MapPin,
  Pause,
  Play,
  Plus,
  Search,
  ShoppingBag,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { parseerLottieNaarSvgFrame } from '../../shared/sitebouwer-animaties';
import { HOST_SLOT_LABELS, HOST_SLOT_VOLGORDE, type HostInvoegSectie, type HostSlotPlaats } from '../../shared/sitebouwer-host-model';
import {
  sectieVoorApparaat,
  stijlVoorApparaat,
  veiligeHref,
  type BouwerApparaat,
  type BouwerTaal,
  type SemantischeTekstTag,
  type SiteElement,
  type SiteSectie,
  type SiteThemaTokens,
} from '../../shared/sitebouwer-model';
import { BouwerRijkOnderdeel, SectieAchtergrondVideo } from './BouwerRijkeOnderdelen';
import { sanitiseerVeiligeRijkHtml } from './HostDomApplicator';
import WidgetZandbak from './OnderdeelZandbak';

export interface HostSectieSlotProps {
  plaats: HostSlotPlaats;
  secties: HostInvoegSectie[];
  taal: BouwerTaal;
  thema: SiteThemaTokens;
  apparaat: BouwerApparaat;
  bewerkModus: boolean;
  geselecteerdSectieId: string | null;
  geselecteerdElementId: string | null;
  onSelectSectie: (sectieId: string) => void;
  onSelectElement: (sectieId: string, elementId: string) => void;
  onCommitElementTekst: (sectieId: string, elementId: string, tekst: string) => void;
  onVerplaatsSectie: (sectieId: string, dir: -1 | 1) => void;
  onVerplaatsSectieNaarPlaats?: (sectieId: string, nieuwePlaats: HostSlotPlaats) => void;
  onVerwijderSectie: (sectieId: string) => void;
  onVerwijderElement: (sectieId: string, elementId: string) => void;
  onOpenToevoegenInSlot: (plaats: HostSlotPlaats, sectieId?: string) => void;
  onOpenAiVoorSlot: (plaats: HostSlotPlaats, sectieId?: string) => void;
  onStartInlineEdit?: (sectieId: string, elementId: string) => void;
}

const TOEGESTANE_SEMANTISCHE_TAGS = new Set<SemantischeTekstTag>([
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'span', 'blockquote',
]);

function sanitiseerSvgInnerVeilig(rawInner: string): string {
  if (!rawInner) return '';
  if (typeof window !== 'undefined' && typeof DOMPurify?.sanitize === 'function' && DOMPurify.isSupported) {
    return String(DOMPurify.sanitize(`<svg xmlns="http://www.w3.org/2000/svg">${rawInner}</svg>`, {
      USE_PROFILES: { svg: true },
      FORBID_TAGS: ['script', 'foreignObject'],
    })).replace(/^<svg[^>]*>/i, '').replace(/<\/svg>$/i, '');
  }
  return rawInner;
}

function renderKnopIcoon(naam?: string) {
  const sleutel = String(naam || '').trim().toLowerCase();
  if (sleutel.includes('pijl') || sleutel.includes('arrow')) return <ArrowRight size={14} aria-hidden='true' />;
  if (sleutel.includes('kalender') || sleutel.includes('calendar')) return <Calendar size={14} aria-hidden='true' />;
  if (sleutel.includes('vink') || sleutel.includes('check')) return <Check size={14} aria-hidden='true' />;
  if (sleutel.includes('mail')) return <Mail size={14} aria-hidden='true' />;
  if (sleutel.includes('zoek') || sleutel.includes('search')) return <Search size={14} aria-hidden='true' />;
  if (sleutel.includes('mand') || sleutel.includes('shop')) return <ShoppingBag size={14} aria-hidden='true' />;
  if (sleutel.includes('kaart') || sleutel.includes('map')) return <MapPin size={14} aria-hidden='true' />;
  if (sleutel.includes('extern') || sleutel.includes('link')) return <ExternalLink size={14} aria-hidden='true' />;
  return <Sparkles size={14} aria-hidden='true' />;
}

function LottieSlotSpeler({
  element,
  taal,
  thema,
}: {
  element: SiteElement;
  taal: BouwerTaal;
  thema: SiteThemaTokens;
}) {
  const uk = taal === 'uk';
  const ruwJson = element.lottieJson || (element.src && element.src.trim().startsWith('{') ? element.src : '');
  const initMeta = useMemo(
    () => parseerLottieNaarSvgFrame(ruwJson, undefined, { primair: thema.primair, secundair: thema.secundair }),
    [ruwJson, thema.primair, thema.secundair],
  );
  const [speelt, setSpeelt] = useState(true);
  const [frameNr, setFrameNr] = useState(initMeta.ip);

  useEffect(() => {
    setFrameNr(initMeta.ip);
  }, [initMeta.ip, ruwJson]);

  useEffect(() => {
    if (!speelt) return;
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      return;
    }
    const span = Math.max(1, initMeta.op - initMeta.ip);
    const stapMs = Math.max(24, Math.round(1000 / Math.min(30, initMeta.fr || 24)));
    const timer = window.setInterval(() => {
      setFrameNr((f) => {
        const volgende = f + 1;
        return volgende > initMeta.op ? initMeta.ip + (volgende - initMeta.ip) % span : volgende;
      });
    }, stapMs);
    return () => window.clearInterval(timer);
  }, [speelt, initMeta.ip, initMeta.op, initMeta.fr]);

  const frame = useMemo(
    () => parseerLottieNaarSvgFrame(ruwJson, frameNr, { primair: thema.primair, secundair: thema.secundair }),
    [ruwJson, frameNr, thema.primair, thema.secundair],
  );
  const veiligInner = useMemo(() => sanitiseerSvgInnerVeilig(frame.innerHtml), [frame.innerHtml]);

  return (
    <div className='sb-rijk-lottie' style={{ display: 'grid', gap: '8px', justifyItems: 'center', width: '100%' }}>
      <svg
        className='sb-lottie-svg'
        viewBox={`0 0 ${frame.breedte} ${frame.hoogte}`}
        width={frame.breedte}
        height={frame.hoogte}
        role='img'
        aria-label={element.alt || element.tekst || (uk ? 'Векторна анімація' : 'Vectoranimatie')}
        style={{ maxWidth: '100%', height: 'auto' }}
        dangerouslySetInnerHTML={{ __html: veiligInner }}
      />
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        <button
          type='button'
          aria-pressed={speelt}
          onClick={(e) => { e.stopPropagation(); setSpeelt((v) => !v); }}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '5px',
            padding: '5px 10px',
            borderRadius: '999px',
            border: `1px solid ${thema.rand}`,
            background: thema.achtergrond,
            color: thema.tekst,
            cursor: 'pointer',
            fontSize: '12px',
          }}
        >
          {speelt ? <Pause size={12} /> : <Play size={12} />}
          <span>{speelt ? (uk ? 'Пауза' : 'Pauze') : (uk ? 'Пуск' : 'Start')}</span>
        </button>
        <small style={{ opacity: 0.78 }}>
          {uk ? 'Вектор' : 'Vector'}{frame.geldig ? ` · ${frame.lagenAantal} ${uk ? 'шарів' : 'lagen'}` : ''}
        </small>
      </div>
    </div>
  );
}

export default function HostSectieSlot({
  plaats, secties, taal, thema, apparaat, bewerkModus,
  geselecteerdSectieId, geselecteerdElementId,
  onSelectSectie, onSelectElement, onCommitElementTekst,
  onVerplaatsSectie, onVerplaatsSectieNaarPlaats, onVerwijderSectie, onVerwijderElement,
  onOpenToevoegenInSlot, onOpenAiVoorSlot, onStartInlineEdit,
}: HostSectieSlotProps) {
  const uk = taal === 'uk';
  const [inlineId, setInlineId] = useState<string | null>(null);
  const [inlineTekst, setInlineTekst] = useState('');
  const [verzondenForms, setVerzondenForms] = useState<Record<string, boolean>>({});
  const [leegActief, setLeegActief] = useState(false);

  const opPlaats = secties
    .filter((s) => s.plaats === plaats)
    .sort((a, b) => a.volgorde - b.volgorde);

  const zichtbareOpPlaats = bewerkModus
    ? opPlaats
    : opPlaats.filter((inv) => !inv.sectie.verborgenOp?.includes(apparaat));

  if (!zichtbareOpPlaats.length && !bewerkModus) return null;

  const renderEl = (sectie: SiteSectie, el: SiteElement) => {
    const s = stijlVoorApparaat(el.stijl, apparaat);
    const verborgen = el.stijl.verborgenOp?.includes(apparaat);
    if (verborgen && !bewerkModus) return null;
    const isSel = bewerkModus && geselecteerdElementId === el.id;

    const stijl: React.CSSProperties = {
      background: s.verloop || s.achtergrond,
      color: s.tekstKleur,
      border: s.randDiktePx === 0
        ? 'none'
        : s.randKleur || s.randDiktePx !== undefined
          ? `${s.randDiktePx ?? 1}px solid ${s.randKleur || 'currentColor'}`
          : undefined,
      borderRadius: s.straalPx !== undefined ? `${s.straalPx}px` : undefined,
      padding: s.paddingPx !== undefined ? `${s.paddingPx}px` : undefined,
      fontFamily: s.lettertype,
      fontSize: s.groottePx !== undefined ? `${s.groottePx}px` : undefined,
      fontWeight: s.gewicht,
      lineHeight: s.regelhoogte,
      letterSpacing: s.letterAfstandPx !== undefined ? `${s.letterAfstandPx}px` : undefined,
      textTransform: s.tekstTransform,
      textAlign: s.tekstUitlijning,
      width: s.w ? `${s.w}px` : undefined,
      minHeight: s.minHoogte ? `${s.minHoogte}px` : undefined,
      opacity: verborgen ? 0.38 : s.doorzichtigheid,
      boxShadow: s.schaduw === 'zacht' ? '0 8px 22px rgba(15,23,42,.1)' : s.schaduw === 'sterk' ? '0 16px 38px rgba(15,23,42,.2)' : undefined,
      transform: (s.x || s.y) ? `translate3d(${Math.round(s.x ?? 0)}px, ${Math.round(s.y ?? 0)}px, 0)` : undefined,
      ...(sectie.indeling === 'vrij' ? { position: 'absolute', left: `${s.x ?? 24}px`, top: `${s.y ?? 24}px` } : { position: 'relative' }),
    };

    const isInline = bewerkModus && !onStartInlineEdit && inlineId === el.id;
    let body: React.ReactNode = null;
    if (isInline) {
      body = (
        <input
          type='text'
          className='sb-inline-edit'
          autoFocus
          value={inlineTekst}
          onChange={(e) => setInlineTekst(e.target.value)}
          onBlur={() => { setInlineId(null); onCommitElementTekst(sectie.id, el.id, inlineTekst); }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') { e.preventDefault(); setInlineId(null); onCommitElementTekst(sectie.id, el.id, inlineTekst); }
            if (e.key === 'Escape') { e.preventDefault(); setInlineId(null); }
          }}
        />
      );
    } else if (el.soort === 'kop') {
      const Tag = (el.semantischeTag && TOEGESTANE_SEMANTISCHE_TAGS.has(el.semantischeTag))
        ? el.semantischeTag
        : (`h${Math.min(6, Math.max(1, el.niveau ?? 2))}`) as 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6';
      const schoonHtml = el.rijkTekstHtml ? sanitiseerVeiligeRijkHtml(el.rijkTekstHtml) : '';
      body = schoonHtml ? (
        <Tag
          className='sb-tekst-veilig'
          style={{ margin: 0, fontFamily: s.lettertype || thema.kopLettertype }}
          dangerouslySetInnerHTML={{ __html: schoonHtml }}
        />
      ) : (
        <Tag className='sb-tekst-veilig' style={{ margin: 0, fontFamily: s.lettertype || thema.kopLettertype }}>{el.tekst}</Tag>
      );
    } else if (el.soort === 'tekst') {
      const Tag = (el.semantischeTag && TOEGESTANE_SEMANTISCHE_TAGS.has(el.semantischeTag))
        ? el.semantischeTag
        : 'p';
      const schoonHtml = el.rijkTekstHtml ? sanitiseerVeiligeRijkHtml(el.rijkTekstHtml) : '';
      body = schoonHtml ? (
        <Tag
          className='sb-tekst-veilig'
          style={{ margin: 0 }}
          dangerouslySetInnerHTML={{ __html: schoonHtml }}
        />
      ) : (
        <Tag className='sb-tekst-veilig' style={{ margin: 0 }}>{el.tekst}</Tag>
      );
    } else if (el.soort === 'knop') {
      const href = el.actie?.doel ? veiligeHref(el.actie.doel) : '#';
      const knopStaat = s.knopStaten?.standaard;
      const indeling = knopStaat?.indeling ?? (el.knopIcoon ? 'tekst_en_icoon' : 'tekst');
      const toonIcoon = Boolean(el.knopIcoon) || indeling !== 'tekst';
      const toonTekst = indeling !== 'icoon';
      const isUitgeschakeld = Boolean(el.disabled || s.disabled);
      const inhoud = (
        <span
          className='sb-canvas-knop-inner'
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: `${knopStaat?.afstand.gapPx ?? 8}px`,
            opacity: isUitgeschakeld ? 0.55 : undefined,
          }}
        >
          {toonTekst && <span>{el.tekst}</span>}
          {toonIcoon && renderKnopIcoon(el.knopIcoon)}
        </span>
      );
      body = bewerkModus || isUitgeschakeld ? (
        <span aria-disabled={isUitgeschakeld ? 'true' : undefined}>{inhoud}</span>
      ) : (
        <a
          className='sb-canvas-knop-inner'
          href={href}
          target={el.actie?.nieuwTabblad ? '_blank' : undefined}
          rel={el.actie?.nieuwTabblad ? 'noopener noreferrer' : undefined}
          aria-label={!toonTekst ? (el.tekst || el.naam || (uk ? 'Кнопка дії' : 'Actieknop')) : undefined}
        >
          {inhoud}
        </a>
      );
    } else if (el.soort === 'kaart') {
      const schoonHtml = el.rijkTekstHtml ? sanitiseerVeiligeRijkHtml(el.rijkTekstHtml) : '';
      body = (
        <div className='sb-canvas-kaart'>
          {el.aanbodSlug && (
            <span className='sb-domein-badge'>
              {uk ? 'Пропозиція' : 'Aanbod'}: {el.aanbodSlug}
            </span>
          )}
          <strong>{el.tekst}</strong>
          {schoonHtml
            ? <span className='sb-tekst-veilig' dangerouslySetInnerHTML={{ __html: schoonHtml }} />
            : (el.subtekst && <span>{el.subtekst}</span>)}
        </div>
      );
    } else if (el.soort === 'lottie') {
      body = <LottieSlotSpeler element={el} taal={taal} thema={thema} />;
    } else if (el.soort === 'repeater') {
      const b = el.cmsBinding;
      const items = (el.items && el.items.length > 0)
        ? el.items
        : [
            { id: `${el.id}-1`, titel: uk ? 'Позиція каталогу 1' : 'Catalogusitem 1', tekst: uk ? 'Динамічний запис колекції' : 'Dynamisch collectie-item' },
            { id: `${el.id}-2`, titel: uk ? 'Позиція каталогу 2' : 'Catalogusitem 2', tekst: uk ? 'Автоматично оновлюється зі сховища' : 'Wordt automatisch bijgewerkt vanuit opslag' },
            { id: `${el.id}-3`, titel: uk ? 'Позиція каталогу 3' : 'Catalogusitem 3', tekst: uk ? 'Чистий рендер без сторонніх трекерів' : 'Schone weergave zonder externe trackers' },
          ];
      body = (
        <div style={{ display: 'grid', gap: '12px', width: '100%' }}>
          {(b?.titel || el.tekst) && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
              <strong style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                <Database size={14} aria-hidden='true' /> {b?.titel || el.tekst}
              </strong>
              {bewerkModus && b?.collectieSleutel && (
                <span className='sb-domein-badge'>{uk ? 'Колекція' : 'Collectie'}: {b.collectieSleutel}</span>
              )}
            </div>
          )}
          <div className='sb-canvas-galerij'>
            {items.slice(0, b?.limiet ?? 6).map((it) => (
              <article key={it.id} className='sb-canvas-gal-item'>
                <strong>{it.titel}</strong>
                {it.tekst && <small>{it.tekst}</small>}
                {it.prijs && <b>{it.prijs}</b>}
              </article>
            ))}
          </div>
        </div>
      );
    } else if (el.soort === 'formulier') {
      const alVerzonden = Boolean(verzondenForms[el.id]);
      if (bewerkModus) {
        body = (
          <div className='sb-canvas-form'>
            <strong>{el.tekst}</strong>
            {(el.velden || []).map((v) => (
              <div key={v.id} className='sb-canvas-form-veld'>
                <span>{v.label}</span>
                <input className='sb-canvas-form-vak' type={v.type === 'textarea' ? 'text' : v.type} readOnly />
              </div>
            ))}
            <span className='sb-canvas-form-submit'>{el.subtekst || (uk ? 'Надіслати' : 'Verzenden')}</span>
          </div>
        );
      } else {
        body = (
          <form
            className='sb-canvas-form'
            aria-label={el.tekst || (uk ? 'Контактна форма' : 'Contactformulier')}
            onSubmit={(ev) => {
              ev.preventDefault();
              const fd = new FormData(ev.currentTarget);
              if (String(fd.get('_sb_hp') || '').trim()) return;
              setVerzondenForms((prev) => ({ ...prev, [el.id]: true }));
            }}
          >
            <strong>{el.tekst}</strong>
            {alVerzonden ? (
              <p className='sb-status-toast' role='status' aria-live='polite'>
                {uk ? 'Дякуємо! Заявку прийнято.' : 'Bedankt! Uw inzending is ontvangen.'}
              </p>
            ) : (
              <>
                <input type='text' name='_sb_hp' tabIndex={-1} autoComplete='off' aria-hidden='true' style={{ display: 'none' }} />
                {(el.velden || []).map((v) => (
                  <label key={v.id} className='sb-canvas-form-veld'>
                    <span>{v.label}{v.verplicht ? ' *' : ''}</span>
                    {v.type === 'textarea' ? (
                      <textarea className='sb-canvas-form-vak' name={v.id} required={v.verplicht} placeholder={v.label} rows={3} />
                    ) : (
                      <input className='sb-canvas-form-vak' name={v.id} type={v.type || 'text'} required={v.verplicht} placeholder={v.label} />
                    )}
                  </label>
                ))}
                <button type='submit' className='sb-canvas-form-submit'>
                  {el.subtekst || (uk ? 'Надіслати' : 'Verzenden')}
                </button>
              </>
            )}
          </form>
        );
      }
    } else if (el.soort === 'container') {
      body = (
        <div className='sb-canvas-container' style={{ gap: `${s.gapPx ?? 12}px` }}>
          {(el.kinderen || []).map((k) => renderEl(sectie, k))}
        </div>
      );
    } else if (el.soort === 'widget-zandbak' && el.zandbak) {
      body = (
        <WidgetZandbak
          id={el.id}
          titel={el.naam || (uk ? 'Віджет' : 'Widget')}
          html={el.zandbak.html}
          css={el.zandbak.css}
          js={el.zandbak.js}
          startHoogte={el.zandbak.hoogtePx}
        />
      );
    } else if (el.soort === 'vorm' && el.rijkTekstHtml) {
      const schoonHtml = sanitiseerVeiligeRijkHtml(el.rijkTekstHtml);
      body = (
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
          <BouwerRijkOnderdeel
            element={{ ...el, tekst: '' }}
            stijl={s}
            apparaat={apparaat}
            taal={taal}
            thema={thema}
          />
          {schoonHtml && <span className='sb-tekst-veilig' dangerouslySetInnerHTML={{ __html: schoonHtml }} />}
        </div>
      );
    } else {
      body = (
        <BouwerRijkOnderdeel
          element={el}
          stijl={s}
          apparaat={apparaat}
          taal={taal}
          thema={thema}
          onSelectPaginaPad={(pad) => {
            if (pad && typeof window !== 'undefined') window.location.assign(pad);
          }}
          renderKind={(k) => renderEl(sectie, k)}
        />
      );
    }

    return (
      <div
        key={el.id}
        data-sb-invoeg-el-id={el.id}
        data-sb-host-ui={bewerkModus ? 'element' : undefined}
        dir={s.schriftRichting}
        className={bewerkModus ? `sb-el ${isSel ? 'is-geselecteerd' : ''}` : 'sb-host-el-pub'}
        style={stijl}
        onClick={(e) => {
          if (!bewerkModus) return;
          e.stopPropagation();
          onSelectElement(sectie.id, el.id);
        }}
        onDoubleClick={(e) => {
          if (!bewerkModus) return;
          e.stopPropagation();
          if (['kop', 'tekst', 'knop', 'kaart', 'vorm', 'aanbod', 'boeking'].includes(el.soort)) {
            if (onStartInlineEdit) {
              onStartInlineEdit(sectie.id, el.id);
            } else {
              setInlineTekst(el.tekst || '');
              setInlineId(el.id);
            }
          }
        }}
      >
        {isSel && (
          <div className='sb-host-el-chip' data-sb-host-ui='chip'>
            <span>{el.naam || el.soort}</span>
            <button type='button' onClick={(e) => { e.stopPropagation(); onVerwijderElement(sectie.id, el.id); }} aria-label={uk ? 'Прибрати елемент' : 'Verwijderen'}>
              <Trash2 size={11} />
            </button>
          </div>
        )}
        {body}
      </div>
    );
  };

  const slotNaam = HOST_SLOT_LABELS[plaats]?.[taal] ?? plaats;
  const isLeegSlot = zichtbareOpPlaats.length === 0;

  return (
    <div
      className={`sb-host-slot ${bewerkModus ? 'is-bewerken' : ''}${isLeegSlot ? ' is-leeg' : ''}`}
      data-sb-host-slot={plaats}
      data-sb-host-ui={bewerkModus ? 'slot' : undefined}
      style={isLeegSlot ? { margin: 0, gap: 0 } : undefined}
    >
      {zichtbareOpPlaats.map((inv, idx) => {
        const s = sectieVoorApparaat(inv.sectie, apparaat);
        const selSect = bewerkModus && geselecteerdSectieId === s.id;
        return (
          <section
            key={inv.id}
            data-sb-host-ui={bewerkModus ? 'sectie' : undefined}
            className={bewerkModus ? `sb-sectie sb-host-sectie ${selSect ? 'is-geselecteerd' : ''}` : 'sb-host-sectie'}
            style={{
              position: 'relative',
              background: s.verloop || s.achtergrond,
              color: s.tekstKleur,
              padding: `${s.paddingY}px ${s.paddingX ?? 24}px`,
              minHeight: s.minHoogtePx ? `${s.minHoogtePx}px` : undefined,
              borderRadius: '14px',
              overflow: 'hidden',
            }}
            onClick={(e) => {
              if (!bewerkModus) return;
              e.stopPropagation();
              onSelectSectie(s.id);
            }}
          >
            {s.achtergrondVideo && (
              <SectieAchtergrondVideo achtergrondVideo={s.achtergrondVideo} taal={taal} />
            )}
            {bewerkModus && (
              <div className='sb-sectie-kop' data-sb-host-ui='sectie-kop' style={{ position: 'relative', zIndex: 2 }}>
                <span>{s.naam} · {HOST_SLOT_LABELS[plaats]?.[taal] ?? plaats}</span>
                <div className='sb-sectie-kop-acties'>
                  {onVerplaatsSectieNaarPlaats && (
                    <select
                      aria-label={uk ? 'Розміщення розділу' : 'Sectieslot'}
                      value={plaats}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => onVerplaatsSectieNaarPlaats(s.id, e.target.value as HostSlotPlaats)}
                      style={{ fontSize: '0.72rem', padding: '2px 4px', borderRadius: '6px' }}
                    >
                      {HOST_SLOT_VOLGORDE.map((pl) => (
                        <option key={pl} value={pl}>{HOST_SLOT_LABELS[pl][taal]}</option>
                      ))}
                    </select>
                  )}
                  <button type='button' aria-label={uk ? 'Додати елемент сюди' : 'Element toevoegen'} title={uk ? 'Додати елемент сюди' : 'Element toevoegen'} onClick={(e) => { e.stopPropagation(); onOpenToevoegenInSlot(plaats, s.id); }}>
                    <Plus size={12} />
                  </button>
                  <button type='button' aria-label={uk ? 'Змінити через ШІ' : 'Met AI aanpassen'} title={uk ? 'Змінити через ШІ' : 'Met AI aanpassen'} onClick={(e) => { e.stopPropagation(); onOpenAiVoorSlot(plaats, s.id); }}>
                    <Sparkles size={12} />
                  </button>
                  {idx > 0 && (
                    <button type='button' aria-label={uk ? 'Перемістити розділ вгору' : 'Sectie omhoog'} title={uk ? 'Вгору' : 'Omhoog'} onClick={(e) => { e.stopPropagation(); onVerplaatsSectie(s.id, -1); }}>
                      <ArrowUp size={12} />
                    </button>
                  )}
                  {idx < zichtbareOpPlaats.length - 1 && (
                    <button type='button' aria-label={uk ? 'Перемістити розділ вниз' : 'Sectie omlaag'} title={uk ? 'Вниз' : 'Omlaag'} onClick={(e) => { e.stopPropagation(); onVerplaatsSectie(s.id, 1); }}>
                      <ArrowDown size={12} />
                    </button>
                  )}
                  <button type='button' aria-label={uk ? 'Видалити розділ' : 'Sectie verwijderen'} title={uk ? 'Видалити розділ' : 'Sectie verwijderen'} onClick={(e) => { e.stopPropagation(); onVerwijderSectie(s.id); }}>
                    <Trash2 size={12} />
                  </button>
                </div>
              </div>
            )}
            <div
              className={`sb-sectie-binnen sb-indeling-${s.indeling}`}
              style={{
                position: 'relative',
                zIndex: 1,
                maxWidth: `${s.maxBreedtePx}px`,
                gap: `${s.gapPx}px`,
                gridTemplateColumns: s.indeling === 'raster' ? `repeat(${apparaat === 'telefoon' ? 1 : (s.kolommen ?? 3)}, minmax(0, 1fr))` : undefined,
              }}
            >
              {s.kinderen.map((el) => renderEl(s, el))}
            </div>
          </section>
        );
      })}
      {bewerkModus && isLeegSlot && (
        <div
          className='sb-host-slot-haar'
          data-sb-host-ui='slot-leeg'
          onMouseEnter={() => setLeegActief(true)}
          onMouseLeave={() => setLeegActief(false)}
          onFocus={() => setLeegActief(true)}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
              setLeegActief(false);
            }
          }}
          onDragEnter={() => setLeegActief(true)}
          onDragOver={(e) => { e.preventDefault(); setLeegActief(true); }}
          onDragLeave={() => setLeegActief(false)}
          onDrop={(e) => {
            e.preventDefault();
            setLeegActief(false);
            onOpenToevoegenInSlot(plaats);
          }}
          style={{
            position: 'relative',
            minHeight: '6px',
            height: '6px',
            padding: 0,
            margin: 0,
            border: 'none',
            background: 'transparent',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            overflow: 'visible',
          }}
        >
          <span
            aria-hidden='true'
            style={{
              display: 'block',
              width: '100%',
              height: leegActief ? '2px' : '1px',
              borderRadius: '999px',
              background: leegActief ? 'rgba(37, 99, 235, 0.72)' : 'rgba(148, 163, 184, 0.25)',
              transition: 'background-color 140ms ease, height 140ms ease',
            }}
          />
          <div
            style={{
              position: 'absolute',
              top: '50%',
              left: '50%',
              transform: 'translate(-50%, -50%)',
              zIndex: 18,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
              padding: '2px 4px',
              borderRadius: '999px',
              background: 'var(--panel)',
              border: '1px solid rgba(37, 99, 235, 0.45)',
              boxShadow: '0 6px 18px rgba(15, 23, 42, 0.14)',
              opacity: leegActief ? 1 : 0,
              pointerEvents: leegActief ? 'auto' : 'none',
              transition: 'opacity 140ms ease',
            }}
          >
            <button
              type='button'
              className='sb-invoeg-knop'
              title={slotNaam}
              aria-label={uk ? `Додати розділ: ${slotNaam}` : `Sectie toevoegen: ${slotNaam}`}
              onClick={() => onOpenToevoegenInSlot(plaats)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                padding: '3px 9px',
                borderRadius: '999px',
                border: 0,
                background: 'var(--accent, #2563eb)',
                color: 'var(--accentText, #ffffff)',
                fontSize: '0.74rem',
                fontWeight: 600,
                whiteSpace: 'nowrap',
                cursor: 'pointer',
              }}
            >
              <Plus size={12} aria-hidden='true' /> {uk ? 'Додати розділ' : 'Sectie toevoegen'}
            </button>
            <button
              type='button'
              className='sb-invoeg-knop'
              title={uk ? `Згенерувати через ШІ: ${slotNaam}` : `Met AI maken: ${slotNaam}`}
              aria-label={uk ? `Згенерувати через ШІ: ${slotNaam}` : `Met AI maken: ${slotNaam}`}
              onClick={() => onOpenAiVoorSlot(plaats)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: '24px',
                height: '24px',
                padding: 0,
                borderRadius: '999px',
                border: '1px solid var(--line)',
                background: 'var(--surface)',
                color: 'var(--text)',
                cursor: 'pointer',
              }}
            >
              <Sparkles size={12} aria-hidden='true' />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
