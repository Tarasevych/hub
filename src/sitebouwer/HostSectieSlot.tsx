// SITEBOUWER-008 — рендерер вставлених розділів (5 слотів + каталог vNext: форми, Блог, CMS-повторювачі, акордеон, вкладки, вітрина, ШІ-віджети)
// наживо на сторінках Mijn Ruimte з нульовим витоком редакторських контролів у режимі відвідувача.
import { useState } from 'react';
import { ArrowDown, ArrowUp, Calendar, ChevronDown, Database, FileText, MapPin, Plus, Search, Sparkles, Tag, Trash2 } from 'lucide-react';
import WidgetZandbak from './WidgetZandbak';
import { HOST_SLOT_LABELS, HOST_SLOT_VOLGORDE, type HostInvoegSectie, type HostSlotPlaats } from '../../shared/sitebouwer-host-model';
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
  onVerplaatsSectieNaarPlaats?: (sectieId: string, nieuwePlaats: HostSlotPlaats) => void;
  onVerwijderSectie: (sectieId: string) => void;
  onVerwijderElement: (sectieId: string, elementId: string) => void;
  onOpenToevoegenInSlot: (plaats: HostSlotPlaats, sectieId?: string) => void;
  onOpenAiVoorSlot: (plaats: HostSlotPlaats, sectieId?: string) => void;
}

export default function HostSectieSlot({
  plaats, secties, taal, thema, apparaat, bewerkModus,
  geselecteerdSectieId, geselecteerdElementId,
  onSelectSectie, onSelectElement, onCommitElementTekst,
  onVerplaatsSectie, onVerplaatsSectieNaarPlaats, onVerwijderSectie, onVerwijderElement,
  onOpenToevoegenInSlot, onOpenAiVoorSlot,
}: HostSectieSlotProps) {
  const uk = taal === 'uk';
  const [inlineId, setInlineId] = useState<string | null>(null);
  const [inlineTekst, setInlineTekst] = useState('');
  const [verzondenForms, setVerzondenForms] = useState<Record<string, boolean>>({});
  const [actieveTabs, setActieveTabs] = useState<Record<string, number>>({});
  const [openAccordeon, setOpenAccordeon] = useState<Record<string, string | null>>({});
  const [geopendeBlogId, setGeopendeBlogId] = useState<string | null>(null);
  const [zoekTerm, setZoekTerm] = useState<Record<string, string>>({});
  const [geboektIds, setGeboektIds] = useState<Record<string, boolean>>({});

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
      fontSize: s.groottePx !== undefined ? `${s.groottePx}px` : undefined,
      fontWeight: s.gewicht,
      lineHeight: s.regelhoogte,
      textAlign: s.tekstUitlijning,
      width: s.w ? `${s.w}px` : undefined,
      minHeight: s.minHoogte ? `${s.minHoogte}px` : undefined,
      opacity: verborgen ? 0.38 : s.doorzichtigheid,
      boxShadow: s.schaduw === 'zacht' ? '0 8px 22px rgba(15,23,42,.1)' : s.schaduw === 'sterk' ? '0 16px 38px rgba(15,23,42,.2)' : undefined,
      ...(sectie.indeling === 'vrij' ? { position: 'absolute', left: `${s.x ?? 24}px`, top: `${s.y ?? 24}px` } : { position: 'relative' }),
    };

    const isInline = bewerkModus && inlineId === el.id;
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
    } else if (el.soort === 'kop') {
      const Tag = (`h${Math.min(6, Math.max(1, el.niveau ?? 2))}`) as 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6';
      body = <Tag style={{ margin: 0, fontFamily: thema.kopLettertype }}>{el.tekst}</Tag>;
    } else if (el.soort === 'tekst') {
      body = <p style={{ margin: 0 }}>{el.tekst}</p>;
    } else if (el.soort === 'knop') {
      const href = el.actie?.doel ? veiligeHref(el.actie.doel) : '#';
      body = bewerkModus ? (
        <span className='sb-canvas-knop-inner'>{el.tekst}</span>
      ) : (
        <a
          className='sb-canvas-knop-inner'
          href={href}
          target={el.actie?.nieuwTabblad ? '_blank' : undefined}
          rel={el.actie?.nieuwTabblad ? 'noopener noreferrer' : undefined}
        >
          {el.tekst}
        </a>
      );
    } else if (el.soort === 'kaart') {
      body = (
        <div className='sb-canvas-kaart'>
          <strong>{el.tekst}</strong>
          {el.subtekst && <span>{el.subtekst}</span>}
        </div>
      );
    } else if (el.soort === 'galerij' || el.soort === 'diashow') {
      body = (
        <div className='sb-canvas-galerij'>
          {(el.items || []).map((it) => (
            <div key={it.id} className='sb-canvas-gal-item'>
              <strong>{it.titel}</strong>
              {it.tekst && <small>{it.tekst}</small>}
            </div>
          ))}
        </div>
      );
    } else if (el.soort === 'repeater') {
      const b = el.cmsBinding;
      const items = (el.items && el.items.length > 0)
        ? el.items
        : [
            { id: `${el.id}-1`, titel: uk ? 'Позиція каталогу 1' : 'Catalogusitem 1', tekst: uk ? 'Динамічний запис колекції CMS' : 'Dynamisch CMS-collectie-item' },
            { id: `${el.id}-2`, titel: uk ? 'Позиція каталогу 2' : 'Catalogusitem 2', tekst: uk ? 'Автоматично оновлюється зі сховища' : 'Wordt automatisch bijgewerkt vanuit opslag' },
            { id: `${el.id}-3`, titel: uk ? 'Позиція каталогу 3' : 'Catalogusitem 3', tekst: uk ? 'Чистий рендер без сторонніх скриптів' : 'Schone weergave zonder externe trackers' },
          ];
      body = (
        <div style={{ display: 'grid', gap: '12px', width: '100%' }}>
          {(b?.titel || el.tekst) && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
              <strong style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                <Database size={14} aria-hidden='true' /> {b?.titel || el.tekst}
              </strong>
              {bewerkModus && b?.collectieSleutel && <span className='sb-domein-badge'>CMS: {b.collectieSleutel}</span>}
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
    } else if (el.soort === 'blog-lijst') {
      const posts = (el.items && el.items.length > 0)
        ? el.items
        : [
            { id: `${el.id}-p1`, titel: uk ? 'Перша публікація блогу' : 'Eerste blogbericht', tekst: uk ? 'Огляд новин та практичних порад · 3 хв читання' : 'Overzicht van nieuws en tips · 3 min leestijd' },
            { id: `${el.id}-p2`, titel: uk ? 'Оновлення та нотатки' : 'Updates en notities', tekst: uk ? 'Детальний розбір можливостей порталу · 4 хв читання' : 'Uitgebreide toelichting op de mogelijkheden · 4 min leestijd' },
          ];
      body = (
        <div style={{ display: 'grid', gap: '12px', width: '100%' }}>
          {el.tekst && (
            <strong style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
              <FileText size={14} aria-hidden='true' /> {el.tekst}
            </strong>
          )}
          <div className='sb-canvas-galerij'>
            {posts.map((post) => {
              const isOpen = !bewerkModus && geopendeBlogId === post.id;
              return (
                <article key={post.id} className='sb-canvas-gal-item'>
                  <strong>{post.titel}</strong>
                  {post.tekst && <small>{post.tekst}</small>}
                  {!bewerkModus && (
                    <button
                      type='button'
                      className='sb-actie-btn'
                      style={{ justifySelf: 'start', marginTop: '4px' }}
                      onClick={() => setGeopendeBlogId(isOpen ? null : post.id)}
                    >
                      {isOpen ? (uk ? 'Згорнути' : 'Inklappen') : (uk ? 'Читати далі' : 'Lees meer')}
                    </button>
                  )}
                  {isOpen && (
                    <p style={{ margin: '6px 0 0', fontSize: '0.86rem', color: 'var(--muted)' }}>
                      {post.tekst || (uk ? 'Повний текст статті доступний на сторінці блогу.' : 'Volledige artikeltekst is beschikbaar op de blogpagina.')}
                    </p>
                  )}
                </article>
              );
            })}
          </div>
        </div>
      );
    } else if (el.soort === 'accordeon') {
      const lijst = (el.items && el.items.length > 0)
        ? el.items
        : [{ id: `${el.id}-a1`, titel: el.tekst || (uk ? 'Запитання' : 'Vraag'), tekst: el.subtekst || '' }];
      const huidige = openAccordeon[el.id] ?? null;
      body = (
        <div style={{ display: 'grid', gap: '8px', width: '100%' }}>
          {lijst.map((it) => {
            const open = bewerkModus ? false : huidige === it.id;
            return (
              <div key={it.id} style={{ border: '1px solid var(--line, #cbd5e1)', borderRadius: '10px', padding: '10px 12px' }}>
                {bewerkModus ? (
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontWeight: 600 }}>
                    <span>{it.titel}</span>
                    <ChevronDown size={14} aria-hidden='true' />
                  </div>
                ) : (
                  <button
                    type='button'
                    aria-expanded={open}
                    onClick={() => setOpenAccordeon((prev) => ({ ...prev, [el.id]: open ? null : it.id }))}
                    style={{
                      width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                      border: 0, background: 'transparent', color: 'inherit', font: 'inherit', fontWeight: 600, cursor: 'pointer', textAlign: 'left', padding: 0,
                    }}
                  >
                    <span>{it.titel}</span>
                    <ChevronDown size={14} aria-hidden='true' style={{ transform: open ? 'rotate(180deg)' : undefined }} />
                  </button>
                )}
                {(open || bewerkModus) && it.tekst && (
                  <p style={{ margin: '6px 0 0', fontSize: '0.88rem', opacity: 0.85 }}>{it.tekst}</p>
                )}
              </div>
            );
          })}
        </div>
      );
    } else if (el.soort === 'tabs') {
      const lijst = (el.items && el.items.length > 0)
        ? el.items
        : [{ id: `${el.id}-t1`, titel: el.tekst || (uk ? 'Вкладка 1' : 'Tabblad 1'), tekst: el.subtekst || '' }];
      const actiefIdx = Math.min(actieveTabs[el.id] ?? 0, lijst.length - 1);
      const actiefItem = lijst[actiefIdx];
      body = (
        <div style={{ display: 'grid', gap: '10px', width: '100%' }}>
          <div role='tablist' style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
            {lijst.map((it, idx) => {
              const geselect = idx === actiefIdx;
              return bewerkModus ? (
                <span key={it.id} className={`sb-actie-btn ${geselect ? 'is-actief' : ''}`}>{it.titel}</span>
              ) : (
                <button
                  key={it.id}
                  type='button'
                  role='tab'
                  aria-selected={geselect}
                  className={`sb-actie-btn ${geselect ? 'is-actief' : ''}`}
                  onClick={() => setActieveTabs((prev) => ({ ...prev, [el.id]: idx }))}
                >
                  {it.titel}
                </button>
              );
            })}
          </div>
          {actiefItem && (
            <div role='tabpanel' style={{ padding: '10px 12px', borderRadius: '8px', border: '1px solid var(--line, #cbd5e1)' }}>
              <strong>{actiefItem.titel}</strong>
              {actiefItem.tekst && <p style={{ margin: '6px 0 0' }}>{actiefItem.tekst}</p>}
            </div>
          )}
        </div>
      );
    } else if (el.soort === 'aanbod' || el.soort === 'boeking') {
      const isBoeking = el.soort === 'boeking';
      const geboekt = Boolean(geboektIds[el.id]);
      body = (
        <div className='sb-canvas-kaart'>
          <span className='sb-domein-badge' style={{ justifySelf: 'start', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
            {isBoeking ? <Calendar size={12} aria-hidden='true' /> : <Tag size={12} aria-hidden='true' />}
            {isBoeking ? (uk ? 'Запис' : 'Afspraak') : (uk ? 'Пропозиція' : 'Aanbod')}
          </span>
          <strong>{el.tekst}</strong>
          {el.subtekst && <span>{el.subtekst}</span>}
          {!bewerkModus && (
            geboekt ? (
              <p className='sb-status-toast' style={{ margin: '4px 0 0' }}>
                {isBoeking
                  ? (uk ? 'Запит на запис надіслано!' : 'Afspraakverzoek verzonden!')
                  : (uk ? 'Заявку на пропозицію оформлено!' : 'Aanvraag ontvangen!')}
              </p>
            ) : (
              <button
                type='button'
                className='sb-canvas-form-submit'
                style={{ border: 0, cursor: 'pointer', marginTop: '4px' }}
                onClick={() => setGeboektIds((prev) => ({ ...prev, [el.id]: true }))}
              >
                {isBoeking ? (uk ? 'Записатися' : 'Afspraak maken') : (uk ? 'Обрати' : 'Selecteren')}
              </button>
            )
          )}
        </div>
      );
    } else if (el.soort === 'zoekbalk') {
      const q = (zoekTerm[el.id] ?? '').trim().toLowerCase();
      const treffers = q && !bewerkModus
        ? secties
            .flatMap((sItem) => sItem.sectie.kinderen.map((k) => k.tekst || k.naam || ''))
            .filter((txt) => txt && txt.toLowerCase().includes(q))
            .slice(0, 5)
        : [];
      body = (
        <div style={{ display: 'grid', gap: '8px', width: '100%' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Search size={15} aria-hidden='true' />
            <input
              type='search'
              className='sb-canvas-form-vak'
              style={{ flex: 1, padding: '6px 10px' }}
              placeholder={el.tekst || (uk ? 'Пошук по сайту…' : 'Zoeken op de site…')}
              readOnly={bewerkModus}
              value={zoekTerm[el.id] ?? ''}
              onChange={(e) => setZoekTerm((prev) => ({ ...prev, [el.id]: e.target.value }))}
              aria-label={uk ? 'Пошук по сайту' : 'Zoeken op de site'}
            />
          </div>
          {!bewerkModus && q.length > 0 && (
            <div style={{ fontSize: '0.84rem', display: 'grid', gap: '4px' }}>
              {treffers.length === 0 ? (
                <span style={{ opacity: 0.75 }}>{uk ? 'Збігів на сторінці не знайдено.' : 'Geen resultaten op deze pagina.'}</span>
              ) : (
                treffers.map((t, i) => <div key={i}>{t}</div>)
              )}
            </div>
          )}
        </div>
      );
    } else if (el.soort === 'verdeler') {
      body = <hr style={{ width: '100%', border: 0, borderTop: `2px solid ${s.randKleur || thema.rand}`, margin: '6px 0' }} />;
    } else if (el.soort === 'sociaal') {
      const links = (el.items && el.items.length > 0)
        ? el.items
        : [{ id: `${el.id}-s1`, titel: 'Mijn Ruimte', src: '/' }];
      body = (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
          {links.map((it) => (bewerkModus ? (
            <span key={it.id} className='sb-actie-btn'>{it.titel}</span>
          ) : (
            <a key={it.id} className='sb-actie-btn' href={veiligeHref(it.src || '#')} target='_blank' rel='noopener noreferrer'>
              {it.titel}
            </a>
          )))}
        </div>
      );
    } else if (el.soort === 'kaart-osm') {
      body = (
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <MapPin size={16} aria-hidden='true' />
          <span>{el.tekst || (uk ? 'Інтерактивна мапа OpenStreetMap' : 'OpenStreetMap-kaart')}</span>
        </div>
      );
    } else if (el.soort === 'afbeelding') {
      const src = veiligeAfbeeldingSrc(el.src);
      body = src
        ? <img src={src} alt={el.alt || ''} className='sb-canvas-img' />
        : <div className='sb-canvas-img-placeholder'>{el.alt || (uk ? 'Зображення' : 'Afbeelding')}</div>;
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
    } else if (el.soort === 'menu') {
      body = (
        <nav className='sb-canvas-menu' aria-label={el.naam || (uk ? 'Навігація' : 'Menu')}>
          {(el.items || []).map((it) => (bewerkModus ? (
            <span key={it.id}>{it.titel}</span>
          ) : (
            <a key={it.id} href={veiligeHref(it.src || it.tekst || '#')}>
              {it.titel}
            </a>
          )))}
        </nav>
      );
    } else if (el.soort === 'vorm') {
      body = <span style={{ display: 'inline-block' }}>{el.tekst || el.naam}</span>;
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
    } else {
      body = <span>{el.tekst || el.naam || el.soort}</span>;
    }

    return (
      <div
        key={el.id}
        data-sb-host-ui={bewerkModus ? 'element' : undefined}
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
    <div
      className={`sb-host-slot ${bewerkModus ? 'is-bewerken' : ''}`}
      data-sb-host-slot={plaats}
      data-sb-host-ui={bewerkModus ? 'slot' : undefined}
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
              background: s.verloop || s.achtergrond,
              color: s.tekstKleur,
              padding: `${s.paddingY}px ${s.paddingX ?? 24}px`,
              minHeight: s.minHoogtePx ? `${s.minHoogtePx}px` : undefined,
              borderRadius: '14px',
            }}
            onClick={(e) => {
              if (!bewerkModus) return;
              e.stopPropagation();
              onSelectSectie(s.id);
            }}
          >
            {bewerkModus && (
              <div className='sb-sectie-kop' data-sb-host-ui='sectie-kop'>
                <span>{s.naam} · {HOST_SLOT_LABELS[plaats]?.[taal] ?? plaats}</span>
                <div className='sb-sectie-kop-acties'>
                  {onVerplaatsSectieNaarPlaats && (
                    <select
                      aria-label={uk ? 'Слот секції' : 'Sectieslot'}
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
                  <button type='button' aria-label={uk ? 'Змінити через ШІ' : 'AI voor sectie'} title={uk ? 'Змінити через ШІ' : 'AI voor sectie'} onClick={(e) => { e.stopPropagation(); onOpenAiVoorSlot(plaats, s.id); }}>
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
      {bewerkModus && zichtbareOpPlaats.length === 0 && (
        <div className='sb-host-slot-leeg' data-sb-host-ui='slot-leeg'>
          <button type='button' className='sb-invoeg-knop' onClick={() => onOpenToevoegenInSlot(plaats)}>
            <Plus size={13} /> {uk ? `Додати секцію (${HOST_SLOT_LABELS[plaats]?.[taal] ?? plaats})` : `Sectie toevoegen (${HOST_SLOT_LABELS[plaats]?.[taal] ?? plaats})`}
          </button>
          <button type='button' className='sb-invoeg-knop' onClick={() => onOpenAiVoorSlot(plaats)}>
            <Sparkles size={13} /> {uk ? 'Згенерувати через ШІ' : 'Met AI maken'}
          </button>
        </div>
      )}
    </div>
  );
}
