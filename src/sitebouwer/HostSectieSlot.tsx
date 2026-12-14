// SITEBOUWER-006 / SITEBOUWER-009 — рендерер вставлених розділів (секцій, кнопок, карток, форм, CMS, ШІ-віджетів) наживо на сторінках Mijn Ruimte.
import { useState } from 'react';
import { ArrowDown, ArrowUp, GripVertical, Plus, Sparkles, Trash2 } from 'lucide-react';
import BouwerKaartRenderer from './BouwerKaartRenderer';
import WidgetZandbak from './WidgetZandbak';
import { HOST_SLOT_LABELS, type HostInvoegSectie, type HostSlotPlaats } from '../../shared/sitebouwer-host-model';
import {
  sectieVoorApparaat,
  stijlVoorApparaat,
  veiligeAfbeeldingSrc,
  veiligeHref,
  type BouwerApparaat,
  type BouwerTaal,
  type SiteElement,
  type SiteSectie,
  type SiteThemaTokens,
} from '../../shared/sitebouwer-model';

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
  onHerordenSectie?: (bronSectieId: string, doelSectieId: string) => void;
  onVerwijderSectie: (sectieId: string) => void;
  onVerwijderElement: (sectieId: string, elementId: string) => void;
  onOpenToevoegenInSlot: (plaats: HostSlotPlaats, sectieId?: string) => void;
  onOpenAiVoorSlot: (plaats: HostSlotPlaats, sectieId?: string) => void;
}

const SPECIAL_KAART_VARIANTEN = new Set([
  'osm-kaart',
  'lottie',
  'tabs',
  'slideshow',
  'accordeon',
  'site-zoeken',
  'mobiel-dialog',
  'achtergrond-video',
  'video',
  'audio',
  'lightbox-trigger',
]);

export default function HostSectieSlot({
  plaats, secties, taal, thema, apparaat, bewerkModus,
  geselecteerdSectieId, geselecteerdElementId,
  onSelectSectie, onSelectElement, onCommitElementTekst,
  onVerplaatsSectie, onHerordenSectie, onVerwijderSectie, onVerwijderElement,
  onOpenToevoegenInSlot, onOpenAiVoorSlot,
}: HostSectieSlotProps) {
  const uk = taal === 'uk';
  const [inlineId, setInlineId] = useState<string | null>(null);
  const [inlineTekst, setInlineTekst] = useState('');
  const [verzondenForms, setVerzondenForms] = useState<Record<string, boolean>>({});
  const [sleepBronId, setSleepBronId] = useState<string | null>(null);
  const [sleepDoelId, setSleepDoelId] = useState<string | null>(null);

  const opPlaats = secties
    .filter((s) => s.plaats === plaats)
    .sort((a, b) => a.volgorde - b.volgorde);

  if (!opPlaats.length && !bewerkModus) return null;

  const renderEl = (sectie: SiteSectie, el: SiteElement) => {
    const s = stijlVoorApparaat(el.stijl, apparaat);
    const verborgen = el.stijl.verborgenOp?.includes(apparaat);
    if (verborgen && !bewerkModus) return null;
    const isSel = bewerkModus && geselecteerdElementId === el.id;

    const stijl: React.CSSProperties = {
      background: s.verloop || s.achtergrond,
      color: s.tekstKleur,
      border: s.randKleur || s.randDiktePx !== undefined ? `${s.randDiktePx ?? 1}px solid ${s.randKleur || 'currentColor'}` : undefined,
      borderRadius: s.straalPx !== undefined ? `${s.straalPx}px` : undefined,
      padding: s.paddingPx !== undefined ? `${s.paddingPx}px` : undefined,
      fontSize: s.groottePx !== undefined ? `${s.groottePx}px` : undefined,
      fontWeight: s.gewicht,
      lineHeight: s.regelhoogte,
      textAlign: s.tekstUitlijning,
      width: s.w ? `${s.w}px` : undefined,
      minHeight: s.minHoogte ? `${s.minHoogte}px` : undefined,
      opacity: verborgen ? 0.38 : s.doorzichtigheid,
      boxShadow: s.schaduw === 'zacht' ? '0 8px 22px rgba(15,23,42,.1)' : s.schaduw === 'sterk' ? '0 16px 38px rgba(15,23,42,.2)' : undefined,
      minWidth: 0,
      maxWidth: '100%',
      overflowWrap: 'break-word',
      wordBreak: 'normal',
      ...(sectie.indeling === 'vrij' ? { position: 'absolute', left: `${s.x ?? 24}px`, top: `${s.y ?? 24}px` } : { position: 'relative' }),
    };

    const isInline = bewerkModus && inlineId === el.id;
    const variant = el.variantSoort || '';
    const gebruikKaartRenderer =
      el.soort === 'repeater'
      || (el.soort === 'vorm' && (variant === 'icoon' || variant === 'vector') && Boolean(el.svgBron))
      || SPECIAL_KAART_VARIANTEN.has(variant);

    let body: React.ReactNode = null;
    if (isInline) {
      body = (
        <textarea
          className='sb-inline-edit'
          autoFocus
          value={inlineTekst}
          onChange={(e) => setInlineTekst(e.target.value)}
          onBlur={() => { setInlineId(null); onCommitElementTekst(sectie.id, el.id, inlineTekst); }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); setInlineId(null); onCommitElementTekst(sectie.id, el.id, inlineTekst); }
            if (e.key === 'Escape') { e.preventDefault(); setInlineId(null); }
          }}
        />
      );
    } else if (gebruikKaartRenderer) {
      body = <BouwerKaartRenderer element={el} taal={taal} thema={thema} />;
    } else if (el.soort === 'kop') {
      const Tag = (`h${Math.min(6, Math.max(1, el.niveau ?? 2))}`) as 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6';
      body = <Tag style={{ margin: 0, fontFamily: thema.kopLettertype, overflowWrap: 'break-word' }}>{el.tekst}</Tag>;
    } else if (el.soort === 'tekst') {
      body = <p style={{ margin: 0, overflowWrap: 'break-word' }}>{el.tekst}</p>;
    } else if (el.soort === 'knop') {
      const href = el.actie?.doel ? veiligeHref(el.actie.doel) : '#';
      body = bewerkModus ? (
        <span className='sb-canvas-knop-inner' style={{ overflowWrap: 'break-word' }}>{el.tekst}</span>
      ) : (
        <a
          className='sb-canvas-knop-inner'
          style={{ overflowWrap: 'break-word' }}
          href={href}
          target={el.actie?.nieuwTabblad ? '_blank' : undefined}
          rel={el.actie?.nieuwTabblad ? 'noreferrer' : undefined}
        >
          {el.tekst}
        </a>
      );
    } else if (el.soort === 'kaart') {
      body = (
        <div className='sb-canvas-kaart' style={{ overflowWrap: 'break-word', minWidth: 0 }}>
          <strong>{el.tekst}</strong>
          {el.subtekst && <span>{el.subtekst}</span>}
        </div>
      );
    } else if (el.soort === 'galerij') {
      body = (
        <div className='sb-canvas-galerij'>
          {(el.items || []).map((it) => (
            <div key={it.id} className='sb-canvas-gal-item' style={{ overflowWrap: 'break-word', minWidth: 0 }}>
              <strong>{it.titel}</strong>
              {it.tekst && <small>{it.tekst}</small>}
            </div>
          ))}
        </div>
      );
    } else if (el.soort === 'afbeelding') {
      const src = veiligeAfbeeldingSrc(el.src);
      body = src ? <img src={src} alt={el.alt || ''} className='sb-canvas-img' /> : <div className='sb-canvas-img-placeholder'>{el.alt || (uk ? 'Зображення' : 'Afbeelding')}</div>;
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
            onSubmit={(ev) => {
              ev.preventDefault();
              setVerzondenForms((prev) => ({ ...prev, [el.id]: true }));
            }}
          >
            <strong>{el.tekst}</strong>
            {alVerzonden ? (
              <p className='sb-status-toast'>
                {uk ? 'Дякуємо! Заявку прийнято.' : 'Bedankt! Uw inzending is ontvangen.'}
              </p>
            ) : (
              <>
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
    } else if (el.soort === 'menu') {
      body = (
        <nav className='sb-canvas-menu' aria-label={el.naam || 'Menu'}>
          {(el.items || []).map((it) => (
            <a key={it.id} href={veiligeHref(it.src || it.tekst || '#')}>
              {it.titel}
            </a>
          ))}
        </nav>
      );
    } else if (el.soort === 'vorm') {
      body = <span style={{ display: 'inline-block', overflowWrap: 'break-word' }}>{el.tekst || el.naam}</span>;
    } else if (el.soort === 'container') {
      body = (
        <div className='sb-canvas-container' style={{ gap: `${s.gapPx ?? 12}px`, minWidth: 0 }}>
          {(el.kinderen || []).map((k) => renderEl(sectie, k))}
        </div>
      );
    } else if (el.soort === 'widget-zandbak' && el.zandbak) {
      body = (
        <WidgetZandbak
          id={el.id}
          titel={el.naam || 'Widget'}
          html={el.zandbak.html}
          css={el.zandbak.css}
          js={el.zandbak.js}
          startHoogte={el.zandbak.hoogtePx}
        />
      );
    } else {
      body = <span style={{ overflowWrap: 'break-word' }}>{el.tekst || el.naam || el.soort}</span>;
    }

    return (
      <div
        key={el.id}
        data-sb-host-ui='element'
        className={`sb-el ${isSel ? 'is-geselecteerd' : ''}`}
        style={stijl}
        onClick={(e) => {
          if (!bewerkModus) return;
          e.stopPropagation();
          onSelectElement(sectie.id, el.id);
        }}
        onDoubleClick={(e) => {
          if (!bewerkModus) return;
          e.stopPropagation();
          if (['kop', 'tekst', 'knop', 'kaart', 'vorm'].includes(el.soort)) {
            setInlineTekst(el.tekst || '');
            setInlineId(el.id);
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

  return (
    <div className={`sb-host-slot ${bewerkModus ? 'is-bewerken' : ''}`} data-sb-host-slot={plaats} data-sb-host-ui='slot'>
      {opPlaats.map((inv, idx) => {
        const s = sectieVoorApparaat(inv.sectie, apparaat);
        const selSect = bewerkModus && geselecteerdSectieId === s.id;
        const isDragging = sleepBronId === s.id;
        const isDragOver = sleepDoelId === s.id && sleepBronId !== s.id;
        return (
          <section
            key={inv.id}
            data-sb-host-ui='sectie'
            draggable={bewerkModus}
            className={`sb-sectie sb-host-sectie ${selSect ? 'is-geselecteerd' : ''} ${isDragging ? 'is-dragging' : ''} ${isDragOver ? 'is-drag-over' : ''}`}
            style={{
              background: s.verloop || s.achtergrond,
              color: s.tekstKleur,
              padding: `${s.paddingY}px ${s.paddingX ?? 24}px`,
              minHeight: s.minHoogtePx ? `${s.minHoogtePx}px` : undefined,
              borderRadius: '14px',
              minWidth: 0,
              maxWidth: '100%',
              overflowWrap: 'break-word',
              wordBreak: 'normal',
            }}
            onDragStart={(e) => {
              if (!bewerkModus) return;
              setSleepBronId(s.id);
              e.dataTransfer.effectAllowed = 'move';
              try { e.dataTransfer.setData('text/plain', s.id); } catch { /* ignore */ }
            }}
            onDragOver={(e) => {
              if (!bewerkModus || !sleepBronId || sleepBronId === s.id) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = 'move';
              if (sleepDoelId !== s.id) setSleepDoelId(s.id);
            }}
            onDragLeave={() => {
              if (sleepDoelId === s.id) setSleepDoelId(null);
            }}
            onDrop={(e) => {
              if (!bewerkModus) return;
              e.preventDefault();
              const bronId = sleepBronId || (() => { try { return e.dataTransfer.getData('text/plain'); } catch { return ''; } })();
              setSleepBronId(null);
              setSleepDoelId(null);
              if (!bronId || bronId === s.id) return;
              if (onHerordenSectie) {
                onHerordenSectie(bronId, s.id);
              } else {
                const bronIdx = opPlaats.findIndex((x) => x.sectie.id === bronId);
                if (bronIdx >= 0 && bronIdx !== idx) {
                  onVerplaatsSectie(bronId, bronIdx < idx ? 1 : -1);
                }
              }
            }}
            onDragEnd={() => {
              setSleepBronId(null);
              setSleepDoelId(null);
            }}
            onClick={(e) => {
              if (!bewerkModus) return;
              e.stopPropagation();
              onSelectSectie(s.id);
            }}
          >
            {bewerkModus && (
              <div className='sb-sectie-kop' data-sb-host-ui='sectie-kop'>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <GripVertical size={12} aria-hidden='true' />
                  {s.naam}
                </span>
                <div className='sb-sectie-kop-acties'>
                  <button type='button' aria-label={uk ? 'Додати елемент сюди' : 'Element toevoegen'} title={uk ? 'Додати елемент сюди' : 'Element toevoegen'} onClick={(e) => { e.stopPropagation(); onOpenToevoegenInSlot(plaats, s.id); }}>
                    <Plus size={12} />
                  </button>
                  <button type='button' aria-label={uk ? 'Змінити через ШІ' : 'AI voor sectie'} title={uk ? 'Змінити через ШІ' : 'AI voor sectie'} onClick={(e) => { e.stopPropagation(); onOpenAiVoorSlot(plaats, s.id); }}>
                    <Sparkles size={12} />
                  </button>
                  {idx > 0 && (
                    <button type='button' aria-label={uk ? 'Перемістити розділ вгору' : 'Sectie omhoog'} title={uk ? 'Вгору' : 'Omhoog'} onClick={(e) => { e.stopPropagation(); onVerplaatsSectie(s.id, -1); }}>
                      <ArrowUp size={12} />
                    </button>
                  )}
                  {idx < opPlaats.length - 1 && (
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
                maxWidth: `${s.maxBreedtePx}px`,
                gap: `${s.gapPx}px`,
                gridTemplateColumns: s.indeling === 'raster' ? `repeat(${s.kolommen ?? 3}, minmax(0, 1fr))` : undefined,
                minWidth: 0,
                overflowWrap: 'break-word',
              }}
            >
              {s.kinderen.map((el) => renderEl(s, el))}
            </div>
          </section>
        );
      })}
      {bewerkModus && opPlaats.length === 0 && (
        <div className='sb-host-slot-leeg' data-sb-host-ui='slot-leeg'>
          <button type='button' className='sb-invoeg-knop' onClick={() => onOpenToevoegenInSlot(plaats)}>
            <Plus size={13} /> {uk ? `Додати секцію (${HOST_SLOT_LABELS[plaats]?.[taal] ?? plaats})` : `Sectie toevoegen (${HOST_SLOT_LABELS[plaats]?.[taal] ?? plaats})`}
          </button>
          <button type='button' className='sb-invoeg-knop' onClick={() => onOpenAiVoorSlot(plaats)}>
            <Sparkles size={13} /> {uk ? 'Згенерувати через ШІ' : 'Met AI maken'}
          </button>
        </div>
      )}
      {bewerkModus && opPlaats.length > 0 && (
        <div className='sb-host-slot-actie-voet' data-sb-host-ui='slot-voet'>
          <button type='button' className='sb-invoeg-knop' onClick={() => onOpenToevoegenInSlot(plaats)}>
            <Plus size={13} /> {uk ? `Додати ще секцію (${HOST_SLOT_LABELS[plaats]?.[taal] ?? plaats})` : `Sectie toevoegen (${HOST_SLOT_LABELS[plaats]?.[taal] ?? plaats})`}
          </button>
        </div>
      )}
    </div>
  );
}
