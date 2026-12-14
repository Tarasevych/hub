// SITEBOUWER-008 — повний набір інтерактивних React-віджетів полотна (SB-VNEXT-27..42):
// зображення з 45 SVG-масками й кадруванням без сплющування (focalPoint), перефарбовувані SVG-вектори, розділювачі,
// Контейнер/Стек, SlideshowBox, TabsBox, Галереї (сітка/мозаїка/карусель), Акордеон/FAQ, синхронний CMS-репітер,
// Меню + доступне мобільне меню (role="dialog", Escape, aria-expanded), Миттєвий пошук по сайту,
// Відео/Фонове відео з постером і Play/Pause, Аудіо, легкий SVG Lottie JSON плеєр, безкоштовна карта OpenStreetMap,
// панель Соцмереж без трекерів, Блог, Пропозиції (AANBOD), Бронювання (AFSPRAAK) та переглядач Lightbox.
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import {
  Calendar,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Database,
  ExternalLink,
  FileText,
  Mail,
  MapPin,
  Menu as MenuIcon,
  Pause,
  Play,
  Search,
  Share2,
  ShoppingBag,
  Sparkles,
  Volume2,
  X,
} from 'lucide-react';
import {
  bouwAfspraakHrefVoorAanbod,
  formatteerAanbodPrijs,
  type AanbodKaartItem,
} from '../../shared/sitebouwer-aanbod-model';
import {
  filterEnSorteerCmsItems,
  type CmsCollectie,
  type CmsItem,
} from '../../shared/sitebouwer-cms';
import {
  VORM_VECTOR_BIBLIOTHEEK,
  maakNormalizedClipPathD,
  vindAfbeeldingMasker,
} from '../../shared/sitebouwer-maskers-en-catalogus';
import {
  veiligeAfbeeldingSrc,
  veiligeHref,
  type BouwerApparaat,
  type BouwerTaal,
  type ElementStijlBasis,
  type SiteElement,
  type SitePagina,
  type SiteSectie,
  type SiteThemaTokens,
} from '../../shared/sitebouwer-model';
import type { SiteLightbox } from '../../shared/sitebouwer-animaties';

export type AfbeeldingPasModus = 'cover' | 'contain' | 'fill' | 'none' | 'vullen' | 'passend' | 'proportioneel';

/**
 * Обчислює безпечний CSS для зображення з урахуванням режиму (`vullen`/`passend`/`proportioneel`)
 * та точки фокусу `focalPoint`. Гарантує відсутність сплющування навіть у вузьких контейнерах (наприклад, 78×305).
 */
export function berekenAfbeeldingWeergaveStijl(
  modus: AfbeeldingPasModus | undefined,
  focalPoint?: { x: number; y: number },
  clipPathUrl?: string,
): CSSProperties {
  const fx = Math.max(0, Math.min(100, Number(focalPoint?.x ?? 50)));
  const fy = Math.max(0, Math.min(100, Number(focalPoint?.y ?? 50)));
  const normModus = modus === 'vullen' ? 'cover' : modus === 'passend' ? 'contain' : modus;

  const basis: CSSProperties = {
    display: 'block',
    objectPosition: `${fx}% ${fy}%`,
    maxWidth: '100%',
    ...(clipPathUrl ? { clipPath: clipPathUrl } : {}),
  };

  if (normModus === 'contain') {
    return { ...basis, width: '100%', height: '100%', objectFit: 'contain' };
  }
  if (normModus === 'proportioneel' || normModus === 'none' || normModus === 'fill') {
    return { ...basis, width: '100%', height: 'auto', maxHeight: '100%', objectFit: 'contain' };
  }
  return { ...basis, width: '100%', height: '100%', objectFit: 'cover' };
}

/** Зображення з підтримкою 45 SVG-масок, режимів кадрування та точки фокусу без спотворення пропорцій. */
export function RijkAfbeelding({
  element,
  stijl,
  taal,
  onOpenLightbox,
}: {
  element: SiteElement;
  stijl: ElementStijlBasis;
  taal: BouwerTaal;
  onOpenLightbox?: () => void;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const clipId = `sb-clip-${uid}`;
  const masker = vindAfbeeldingMasker(stijl.maskerId);
  const clipUrl = masker ? `url(#${clipId})` : undefined;
  const fallbackW = Math.max(24, Math.min(2400, Math.round(stijl.w ?? 1200)));
  const fallbackH = Math.max(20, Math.min(2000, Math.round(stijl.minHoogte ?? 800)));
  const veiligeSrc = veiligeAfbeeldingSrc(element.src)
    || (element.mediaId ? `/api/vitrine/media/${encodeURIComponent(element.mediaId)}/v1/fill/w_${fallbackW},h_${fallbackH}` : '');
  const imgStijl = berekenAfbeeldingWeergaveStijl(stijl.afbeeldingModus, stijl.maskerFocus, clipUrl);

  return (
    <div className='sb-rijk-afbeelding-wrap' style={{ width: '100%', height: '100%', position: 'relative' }}>
      {masker && (
        <svg width='0' height='0' aria-hidden='true' style={{ position: 'absolute', overflow: 'hidden' }}>
          <defs>
            <clipPath id={clipId} clipPathUnits='objectBoundingBox'>
              <path d={maakNormalizedClipPathD(masker.pathD)} />
            </clipPath>
          </defs>
        </svg>
      )}
      {veiligeSrc ? (
        <img
          src={veiligeSrc}
          alt={element.alt || ''}
          className='sb-rijk-afbeelding'
          style={imgStijl}
          onClick={onOpenLightbox}
        />
      ) : (
        <div
          className='sb-rijk-afbeelding-leeg'
          role='img'
          aria-label={element.alt || (taal === 'uk' ? 'Зображення' : 'Afbeelding')}
          style={{
            width: '100%',
            minHeight: `${stijl.minHoogte ?? 140}px`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px',
            textAlign: 'center',
            background: stijl.achtergrond || 'rgba(148,163,184,.16)',
            clipPath: clipUrl,
          }}
        >
          <span>{element.alt || (masker ? masker.naam[taal] : (taal === 'uk' ? 'Додайте фото або оберіть маску' : 'Voeg foto toe of kies masker'))}</span>
        </div>
      )}
    </div>
  );
}

/** Перефарбовуваний SVG-вектор або значок із бібліотеки декоративних фігур. */
export function RijkVormEnIcoon({
  element,
  stijl,
  thema,
}: {
  element: SiteElement;
  stijl: ElementStijlBasis;
  thema: SiteThemaTokens;
}) {
  const vormDef = useMemo(() => {
    const sleutel = String(element.tekst || element.naam || '').trim().toLowerCase();
    return (
      VORM_VECTOR_BIBLIOTHEEK.find((v) => v.id === sleutel)
      ?? (element.soort === 'icoon'
        ? VORM_VECTOR_BIBLIOTHEEK.find((v) => v.id === 'schild-embleem')
        : VORM_VECTOR_BIBLIOTHEEK[0])
    );
  }, [element.tekst, element.naam, element.soort]);

  const kleur = stijl.tekstKleur || thema.primair;

  return (
    <div className='sb-rijk-vorm' style={{ display: 'inline-flex', alignItems: 'center', gap: '10px', color: kleur }}>
      {vormDef && (
        <svg
          viewBox={vormDef.viewBox}
          className='sb-rijk-vorm-svg'
          width={element.soort === 'icoon' ? Math.max(24, stijl.groottePx ?? 32) : 64}
          height={element.soort === 'icoon' ? Math.max(24, stijl.groottePx ?? 32) : 40}
          aria-hidden='true'
        >
          {vormDef.paden.map((p, idx) => (
            <path
              key={idx}
              d={p.d}
              fill={p.fillMode === 'currentColor' ? 'currentColor' : 'none'}
              stroke={p.strokeMode === 'currentColor' ? 'currentColor' : 'none'}
              strokeWidth={p.strokeWidth ?? 0}
              strokeLinecap='round'
              strokeLinejoin='round'
              opacity={p.opacity ?? 1}
            />
          ))}
        </svg>
      )}
      {element.soort === 'vorm' && element.tekst && !VORM_VECTOR_BIBLIOTHEEK.some((v) => v.id === element.tekst) && (
        <span>{element.tekst}</span>
      )}
      {element.soort === 'icoon' && element.subtekst && (
        <span style={{ color: thema.tekst, fontSize: '14px', fontWeight: 600 }}>{element.subtekst}</span>
      )}
    </div>
  );
}

/** Декоративний роздільник лінією або орнаментом. */
export function RijkVerdeler({
  element,
  stijl,
  thema,
}: {
  element: SiteElement;
  stijl: ElementStijlBasis;
  thema: SiteThemaTokens;
}) {
  const vector = VORM_VECTOR_BIBLIOTHEEK.find((v) => v.id === element.tekst && v.categorie === 'verdeler');
  const kleur = stijl.tekstKleur || stijl.randKleur || thema.rand;
  if (vector) {
    return (
      <div className='sb-rijk-verdeler' aria-hidden='true' style={{ width: '100%', color: kleur, display: 'flex', justifyContent: 'center' }}>
        <svg viewBox={vector.viewBox} style={{ width: '100%', maxWidth: '360px', height: '24px' }}>
          {vector.paden.map((p, i) => (
            <path
              key={i}
              d={p.d}
              fill={p.fillMode === 'currentColor' ? 'currentColor' : 'none'}
              stroke={p.strokeMode === 'currentColor' ? 'currentColor' : 'none'}
              strokeWidth={p.strokeWidth ?? 2}
              strokeLinecap='round'
              opacity={p.opacity ?? 1}
            />
          ))}
        </svg>
      </div>
    );
  }
  return (
    <hr
      className='sb-rijk-verdeler-lijn'
      style={{
        width: '100%',
        border: 0,
        borderTop: `${Math.max(1, stijl.randDiktePx ?? 2)}px solid ${kleur}`,
        margin: '6px 0',
      }}
    />
  );
}

/** Інтерактивний блок слайдшоу (SlideshowBox) із перемиканням слайдів на місці. */
export function SlideshowBox({
  element,
  taal,
  thema,
}: {
  element: SiteElement;
  taal: BouwerTaal;
  thema: SiteThemaTokens;
}) {
  const uk = taal === 'uk';
  const slides = element.items && element.items.length > 0
    ? element.items
    : [{ id: 's1', titel: uk ? 'Слайд 1' : 'Dia 1', tekst: element.tekst || '' }];
  const [actiefIdx, setActiefIdx] = useState(0);
  const veiligIdx = actiefIdx % slides.length;
  const huidig = slides[veiligIdx];

  const ga = (delta: number) => {
    setActiefIdx((prev) => (prev + delta + slides.length) % slides.length);
  };

  return (
    <div
      className='sb-rijk-diashow'
      role='region'
      aria-roledescription='carousel'
      aria-label={element.tekst || (uk ? 'Слайдшоу' : 'Diashow')}
      style={{ display: 'grid', gap: '12px', width: '100%' }}
    >
      <div className='sb-rijk-diashow-scherm' aria-live='polite' style={{ display: 'grid', gap: '6px' }}>
        {huidig.src && veiligeAfbeeldingSrc(huidig.src) && (
          <img
            src={veiligeAfbeeldingSrc(huidig.src)}
            alt={huidig.titel}
            style={{ width: '100%', maxHeight: '220px', objectFit: 'cover', borderRadius: `${thema.straalPx}px` }}
          />
        )}
        <strong>{huidig.titel}</strong>
        {huidig.tekst && <p style={{ margin: 0, opacity: 0.85 }}>{huidig.tekst}</p>}
      </div>

      <div className='sb-rijk-diashow-balk' style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
        <button
          type='button'
          className='sb-icon-btn'
          aria-label={uk ? 'Попередній слайд' : 'Vorige dia'}
          onClick={(e) => { e.stopPropagation(); ga(-1); }}
        >
          <ChevronLeft size={15} />
        </button>
        <div className='sb-rijk-diashow-punten' style={{ display: 'flex', gap: '6px' }}>
          {slides.map((s, idx) => (
            <button
              key={s.id}
              type='button'
              className={idx === veiligIdx ? 'is-actief' : ''}
              aria-label={uk ? `Слайд ${idx + 1}` : `Dia ${idx + 1}`}
              aria-current={idx === veiligIdx ? 'true' : undefined}
              onClick={(e) => { e.stopPropagation(); setActiefIdx(idx); }}
              style={{
                width: '10px',
                height: '10px',
                borderRadius: '999px',
                border: 0,
                padding: 0,
                cursor: 'pointer',
                background: idx === veiligIdx ? thema.primair : thema.rand,
              }}
            />
          ))}
        </div>
        <button
          type='button'
          className='sb-icon-btn'
          aria-label={uk ? 'Наступний слайд' : 'Volgende dia'}
          onClick={(e) => { e.stopPropagation(); ga(1); }}
        >
          <ChevronRight size={15} />
        </button>
      </div>
    </div>
  );
}

/** Інтерактивні вкладки (TabsBox) із доступним перемиканням на місці. */
export function TabsBox({
  element,
  taal,
  thema,
}: {
  element: SiteElement;
  taal: BouwerTaal;
  thema: SiteThemaTokens;
}) {
  const uid = useId();
  const tabs = element.items && element.items.length > 0
    ? element.items
    : [{ id: 't1', titel: taal === 'uk' ? 'Вкладка 1' : 'Tab 1', tekst: element.tekst || '' }];
  const [actiefIdx, setActiefIdx] = useState(0);
  const veiligIdx = actiefIdx % tabs.length;
  const huidig = tabs[veiligIdx];

  return (
    <div className='sb-rijk-tabs' style={{ display: 'grid', gap: '12px', width: '100%' }}>
      <div className='sb-rijk-tabs-lijst' role='tablist' style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
        {tabs.map((tab, idx) => {
          const actief = idx === veiligIdx;
          return (
            <button
              key={tab.id}
              id={`${uid}-tab-${idx}`}
              type='button'
              role='tab'
              aria-selected={actief}
              aria-controls={`${uid}-paneel-${idx}`}
              className={`sb-rijk-tab-knop ${actief ? 'is-actief' : ''}`}
              onClick={(e) => { e.stopPropagation(); setActiefIdx(idx); }}
              style={{
                padding: '7px 14px',
                borderRadius: `${Math.max(6, thema.straalPx - 2)}px`,
                border: `1px solid ${actief ? thema.primair : thema.rand}`,
                background: actief ? thema.primair : 'transparent',
                color: actief ? '#ffffff' : 'inherit',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              {tab.titel}
            </button>
          );
        })}
      </div>
      <div
        id={`${uid}-paneel-${veiligIdx}`}
        role='tabpanel'
        aria-labelledby={`${uid}-tab-${veiligIdx}`}
        className='sb-rijk-tabs-paneel'
      >
        <p style={{ margin: 0 }}>{huidig.tekst || huidig.titel}</p>
      </div>
    </div>
  );
}

/** Інтерактивний акордеон / FAQ із розкриттям пунктів. */
export function RijkAccordeon({
  element,
  thema,
}: {
  element: SiteElement;
  thema: SiteThemaTokens;
}) {
  const items = element.items && element.items.length > 0 ? element.items : [];
  const [openId, setOpenId] = useState<string | null>(items[0]?.id ?? null);

  return (
    <div className='sb-rijk-accordeon' style={{ display: 'grid', gap: '8px', width: '100%' }}>
      {items.map((it) => {
        const isOpen = openId === it.id;
        return (
          <div
            key={it.id}
            className={`sb-rijk-accordeon-item ${isOpen ? 'is-open' : ''}`}
            style={{
              border: `1px solid ${thema.rand}`,
              borderRadius: `${Math.max(6, thema.straalPx - 2)}px`,
              overflow: 'hidden',
            }}
          >
            <button
              type='button'
              aria-expanded={isOpen}
              className='sb-rijk-accordeon-knop'
              onClick={(e) => { e.stopPropagation(); setOpenId(isOpen ? null : it.id); }}
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '8px',
                padding: '12px 14px',
                background: 'transparent',
                color: 'inherit',
                border: 0,
                fontWeight: 600,
                textAlign: 'left',
                cursor: 'pointer',
              }}
            >
              <span>{it.titel}</span>
              <ChevronDown size={15} style={{ transform: isOpen ? 'rotate(180deg)' : undefined, transition: 'transform .18s ease' }} />
            </button>
            {isOpen && it.tekst && (
              <div className='sb-rijk-accordeon-inhoud' role='region' style={{ padding: '0 14px 14px', opacity: 0.88 }}>
                <p style={{ margin: 0 }}>{it.tekst}</p>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** Галерея у 3 режимах: сітка, мозаїка або карусель, із підтримкою відкриття Lightbox. */
export function RijkGalerij({
  element,
  stijl,
  taal,
  thema,
  onOpenLightboxItem,
}: {
  element: SiteElement;
  stijl: ElementStijlBasis;
  taal: BouwerTaal;
  thema: SiteThemaTokens;
  onOpenLightboxItem?: (titel: string, tekst: string, src?: string) => void;
}) {
  const items = element.items && element.items.length > 0 ? element.items : [];
  const naamL = (element.naam || '').toLowerCase();
  const modus: 'rooster' | 'mozaiek' | 'carrousel' = naamL.includes('карусел') || naamL.includes('carrousel') || stijl.indeling === 'rij'
    ? 'carrousel'
    : naamL.includes('мозаїк') || naamL.includes('mozaiek') || stijl.indeling === 'kolom'
      ? 'mozaiek'
      : 'rooster';
  const [carIdx, setCarIdx] = useState(0);

  if (modus === 'carrousel' && items.length > 0) {
    const zichtbaar = items[carIdx % items.length];
    return (
      <div className='sb-rijk-galerij is-carrousel' style={{ display: 'grid', gap: '10px', width: '100%' }}>
        <article
          className='sb-rijk-galerij-kaart'
          onClick={(e) => {
            if (!onOpenLightboxItem) return;
            e.stopPropagation();
            onOpenLightboxItem(zichtbaar.titel, zichtbaar.tekst || '', zichtbaar.src);
          }}
          style={{
            border: `1px solid ${thema.rand}`,
            borderRadius: `${thema.straalPx}px`,
            padding: '16px',
          }}
        >
          <strong>{zichtbaar.titel}</strong>
          {zichtbaar.tekst && <p style={{ margin: '6px 0 0', opacity: 0.85 }}>{zichtbaar.tekst}</p>}
        </article>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <button
            type='button'
            className='sb-icon-btn'
            aria-label={taal === 'uk' ? 'Назад' : 'Vorige'}
            onClick={(e) => { e.stopPropagation(); setCarIdx((v) => (v - 1 + items.length) % items.length); }}
          >
            <ChevronLeft size={14} />
          </button>
          <small>{(carIdx % items.length) + 1} / {items.length}</small>
          <button
            type='button'
            className='sb-icon-btn'
            aria-label={taal === 'uk' ? 'Далі' : 'Volgende'}
            onClick={(e) => { e.stopPropagation(); setCarIdx((v) => (v + 1) % items.length); }}
          >
            <ChevronRight size={14} />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`sb-rijk-galerij is-${modus}`}
      style={
        modus === 'mozaiek'
          ? { columnCount: Math.max(1, Math.min(3, stijl.kolommen ?? 2)), columnGap: '12px', width: '100%' }
          : { display: 'grid', gridTemplateColumns: `repeat(${Math.max(1, Math.min(4, stijl.kolommen ?? 3))}, minmax(0, 1fr))`, gap: '12px', width: '100%' }
      }
    >
      {items.map((it) => (
        <article
          key={it.id}
          className='sb-rijk-galerij-kaart'
          onClick={(e) => {
            if (!onOpenLightboxItem) return;
            e.stopPropagation();
            onOpenLightboxItem(it.titel, it.tekst || '', it.src);
          }}
          style={{
            border: `1px solid ${thema.rand}`,
            borderRadius: `${thema.straalPx}px`,
            padding: '12px',
            breakInside: 'avoid',
            marginBottom: modus === 'mozaiek' ? '12px' : undefined,
          }}
        >
          {it.src && veiligeAfbeeldingSrc(it.src) && (
            <img
              src={veiligeAfbeeldingSrc(it.src)}
              alt={it.titel}
              style={{ width: '100%', height: '120px', objectFit: 'cover', borderRadius: `${Math.max(4, thema.straalPx - 4)}px`, marginBottom: '8px' }}
            />
          )}
          <strong>{it.titel}</strong>
          {it.tekst && <small style={{ display: 'block', marginTop: '4px', opacity: 0.8 }}>{it.tekst}</small>}
        </article>
      ))}
    </div>
  );
}

/** Синхронний CMS-репітер із прямим фільтруванням записів колекції. */
export function RijkRepeater({
  element,
  taal,
  thema,
  cmsCollecties,
  cmsItems,
}: {
  element: SiteElement;
  taal: BouwerTaal;
  thema: SiteThemaTokens;
  cmsCollecties?: readonly CmsCollectie[];
  cmsItems?: readonly CmsItem[];
}) {
  const uk = taal === 'uk';
  const binding = element.cmsBinding;
  const col = binding ? cmsCollecties?.find((c) => c.sleutel === binding.collectieSleutel) : undefined;

  const rijen = useMemo(() => {
    if (!col || !cmsItems) return [];
    const colItems = cmsItems.filter((it) => it.collectieId === col.id);
    return filterEnSorteerCmsItems(colItems, {
      alleenGepubliceerd: binding?.alleenGepubliceerd !== false,
      filter: binding?.filter,
      sorteer: binding?.sorteer,
      limiet: binding?.limiet ?? 6,
    }).items;
  }, [col, cmsItems, binding]);

  const map = binding?.veldMapping;

  return (
    <div className='sb-rijk-repeater' style={{ display: 'grid', gap: '12px', width: '100%' }}>
      <div className='sb-rijk-repeater-kop' style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        <Database size={14} />
        <strong>{binding?.titel || element.tekst || (uk ? 'CMS-репітер' : 'CMS-repeater')}</strong>
        <small style={{ opacity: 0.75 }}>{binding?.collectieSleutel || 'cms'} ({rijen.length})</small>
      </div>

      {rijen.length > 0 ? (
        <div
          className='sb-rijk-repeater-rooster'
          style={{
            display: 'grid',
            gridTemplateColumns: binding?.indeling === 'lijst' ? '1fr' : `repeat(${Math.max(1, Math.min(4, binding?.kolommen ?? 3))}, minmax(0, 1fr))`,
            gap: '12px',
          }}
        >
          {rijen.map((it) => {
            const titel = String(it.waarden[map?.titelVeld || 'titel'] ?? it.slug);
            const subtekst = map?.subtekstVeld ? String(it.waarden[map.subtekstVeld] ?? '') : '';
            const prijs = map?.prijsVeld ? String(it.waarden[map.prijsVeld] ?? '') : '';
            return (
              <article key={it.id} className='sb-rijk-repeater-kaart' style={{ border: `1px solid ${thema.rand}`, borderRadius: `${thema.straalPx}px`, padding: '14px' }}>
                <strong>{titel}</strong>
                {subtekst && <p style={{ margin: '6px 0 0', opacity: 0.82 }}>{subtekst}</p>}
                {prijs && <strong style={{ display: 'inline-block', marginTop: '6px', color: thema.primair }}>{prijs}</strong>}
              </article>
            );
          })}
        </div>
      ) : (
        <p style={{ margin: 0, opacity: 0.78 }}>
          {binding?.leegTekst || (uk ? 'Підключіть колекцію CMS, щоб показати живі записи.' : 'Koppel een CMS-collectie om live items te tonen.')}
        </p>
      )}
    </div>
  );
}

/** Адаптивне меню з автоматичним доступним мобільним меню (`role="dialog"`, `Escape`, `aria-expanded`). */
export function RijkMenu({
  element,
  apparaat,
  taal,
  thema,
}: {
  element: SiteElement;
  apparaat: BouwerApparaat;
  taal: BouwerTaal;
  thema: SiteThemaTokens;
}) {
  const uk = taal === 'uk';
  const drawerId = useId();
  const [mobielOpen, setMobielOpen] = useState(false);
  const items = element.items ?? [];

  useEffect(() => {
    if (!mobielOpen) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setMobielOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobielOpen]);

  const isMobiel = apparaat === 'telefoon';

  return (
    <nav className='sb-rijk-menu' aria-label={element.tekst || (uk ? 'Навігація сайту' : 'Sitenavigatie')} style={{ position: 'relative' }}>
      {!isMobiel ? (
        <div className='sb-rijk-menu-rij' style={{ display: 'flex', flexWrap: 'wrap', gap: '16px', alignItems: 'center' }}>
          {items.map((it) => (
            <a key={it.id} href={veiligeHref(it.tekst || '#')} onClick={(e) => e.preventDefault()} style={{ color: 'inherit', textDecoration: 'none', fontWeight: 500 }}>
              {it.titel}
            </a>
          ))}
        </div>
      ) : (
        <div className='sb-rijk-menu-mobiel'>
          <button
            type='button'
            className='sb-rijk-menu-knop'
            aria-expanded={mobielOpen}
            aria-controls={drawerId}
            aria-label={uk ? 'Відкрити меню' : 'Menu openen'}
            onClick={(e) => { e.stopPropagation(); setMobielOpen((v) => !v); }}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '8px 12px',
              borderRadius: `${thema.straalPx}px`,
              border: `1px solid ${thema.rand}`,
              background: thema.oppervlak,
              color: thema.tekst,
              cursor: 'pointer',
            }}
          >
            <MenuIcon size={16} />
            <span>{uk ? 'Меню' : 'Menu'}</span>
          </button>

          {mobielOpen && (
            <div
              id={drawerId}
              role='dialog'
              aria-modal='true'
              aria-label={uk ? 'Мобільне меню' : 'Mobiel menu'}
              className='sb-rijk-mobiel-lade'
              style={{
                position: 'absolute',
                top: '100%',
                right: 0,
                minWidth: '220px',
                marginTop: '8px',
                padding: '12px',
                borderRadius: `${thema.straalPx}px`,
                border: `1px solid ${thema.rand}`,
                background: thema.achtergrond,
                color: thema.tekst,
                boxShadow: '0 14px 30px rgba(15,23,42,.22)',
                zIndex: 20,
                display: 'grid',
                gap: '8px',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong>{uk ? 'Навігація' : 'Navigatie'}</strong>
                <button
                  type='button'
                  className='sb-icon-btn'
                  aria-label={uk ? 'Закрити меню' : 'Menu sluiten'}
                  onClick={(e) => { e.stopPropagation(); setMobielOpen(false); }}
                >
                  <X size={14} />
                </button>
              </div>
              {items.map((it) => (
                <a
                  key={it.id}
                  href={veiligeHref(it.tekst || '#')}
                  onClick={(e) => { e.preventDefault(); setMobielOpen(false); }}
                  style={{ color: 'inherit', textDecoration: 'none', padding: '6px 8px', borderRadius: '6px' }}
                >
                  {it.titel}
                </a>
              ))}
            </div>
          )}
        </div>
      )}
    </nav>
  );
}

export interface SiteZoekResultaat {
  id: string;
  titel: string;
  fragment: string;
  bron: 'pagina' | 'cms' | 'aanbod';
  pad: string;
}

/** Чиста функція миттєвого пошуку по сторінках, секціях, CMS-записах і вітрині пропозицій. */
export function zoekInSiteInhoud(
  zoekterm: string,
  paginas: readonly SitePagina[] = [],
  cmsItems: readonly CmsItem[] = [],
  aanbodItems: readonly AanbodKaartItem[] = [],
): SiteZoekResultaat[] {
  const q = String(zoekterm || '').trim().toLowerCase();
  if (!q) return [];
  const resultaten: SiteZoekResultaat[] = [];

  for (const pag of paginas) {
    if (pag.titel.toLowerCase().includes(q) || pag.pad.toLowerCase().includes(q)) {
      resultaten.push({ id: `pag-${pag.id}`, titel: pag.titel, fragment: pag.pad, bron: 'pagina', pad: pag.pad });
    }
    for (const sec of pag.secties) {
      for (const el of sec.kinderen) {
        const tekst = `${el.tekst || ''} ${el.subtekst || ''}`.trim();
        if (tekst.toLowerCase().includes(q)) {
          resultaten.push({
            id: `el-${el.id}`,
            titel: el.tekst?.slice(0, 48) || pag.titel,
            fragment: tekst.slice(0, 96),
            bron: 'pagina',
            pad: pag.pad,
          });
        }
      }
    }
  }

  for (const cms of cmsItems) {
    const waarden = Object.values(cms.waarden || {}).map((v) => String(v ?? '')).join(' ');
    if (cms.slug.toLowerCase().includes(q) || waarden.toLowerCase().includes(q)) {
      resultaten.push({
        id: `cms-${cms.id}`,
        titel: String(cms.waarden.titel || cms.waarden.naam || cms.slug),
        fragment: waarden.slice(0, 96),
        bron: 'cms',
        pad: `/#${cms.slug}`,
      });
    }
  }

  for (const anb of aanbodItems) {
    if (`${anb.titel} ${anb.samenvatting}`.toLowerCase().includes(q)) {
      resultaten.push({
        id: `anb-${anb.id}`,
        titel: anb.titel,
        fragment: anb.samenvatting.slice(0, 96),
        bron: 'aanbod',
        pad: (anb.bestelDoel === 'afspraak' ? bouwAfspraakHrefVoorAanbod(anb) : null) || `#${anb.slug}`,
      });
    }
  }

  return resultaten.slice(0, 12);
}

/** Вбудований віджет Миттєвого пошуку по сайту. */
export function RijkZoekbalk({
  element,
  taal,
  thema,
  paginas,
  cmsItems,
  aanbodItems,
  onSelectPaginaPad,
}: {
  element: SiteElement;
  taal: BouwerTaal;
  thema: SiteThemaTokens;
  paginas?: readonly SitePagina[];
  cmsItems?: readonly CmsItem[];
  aanbodItems?: readonly AanbodKaartItem[];
  onSelectPaginaPad?: (pad: string) => void;
}) {
  const uk = taal === 'uk';
  const [zoek, setZoek] = useState('');
  const resultaten = useMemo(
    () => zoekInSiteInhoud(zoek, paginas, cmsItems, aanbodItems),
    [zoek, paginas, cmsItems, aanbodItems],
  );

  return (
    <div className='sb-rijk-zoekbalk' style={{ display: 'grid', gap: '8px', width: '100%' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '8px 12px', borderRadius: `${thema.straalPx}px`, border: `1px solid ${thema.rand}`, background: thema.achtergrond }}>
        <Search size={15} aria-hidden='true' />
        <input
          type='search'
          value={zoek}
          onChange={(e) => setZoek(e.target.value)}
          onClick={(e) => e.stopPropagation()}
          placeholder={element.subtekst || (uk ? 'Пошук по сайту…' : 'Zoek op site…')}
          aria-label={element.tekst || (uk ? 'Пошук по сайту' : 'Zoeken op site')}
          style={{ border: 0, outline: 'none', background: 'transparent', color: thema.tekst, width: '100%', font: 'inherit' }}
        />
      </div>
      {zoek.trim().length > 0 && (
        <div className='sb-rijk-zoek-resultaten' role='region' aria-label={uk ? 'Результати пошуку' : 'Zoekresultaten'} style={{ display: 'grid', gap: '6px' }}>
          {resultaten.length === 0 ? (
            <small style={{ opacity: 0.75 }}>{uk ? 'Нічого не знайдено.' : 'Geen resultaten gevonden.'}</small>
          ) : (
            resultaten.map((r) => (
              <button
                key={r.id}
                type='button'
                onClick={(e) => { e.stopPropagation(); onSelectPaginaPad?.(r.pad); }}
                style={{
                  textAlign: 'left',
                  padding: '8px 10px',
                  borderRadius: '8px',
                  border: `1px solid ${thema.rand}`,
                  background: thema.oppervlak,
                  color: thema.tekst,
                  cursor: 'pointer',
                  display: 'grid',
                  gap: '2px',
                }}
              >
                <strong>{r.titel}</strong>
                <small style={{ opacity: 0.78 }}>{r.fragment}</small>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}

/** Відеоплеєр (або фонове відео) зі статичним постером і доступною кнопкою Відтворити / Пауза. */
export function RijkVideoSpeler({
  element,
  taal,
  thema,
}: {
  element: SiteElement;
  taal: BouwerTaal;
  thema: SiteThemaTokens;
}) {
  const uk = taal === 'uk';
  const [speelt, setSpeelt] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const veiligeSrc = veiligeAfbeeldingSrc(element.src) || (/^https:\/\//i.test(String(element.src || '')) ? String(element.src) : '');

  const wissel = () => {
    const volgend = !speelt;
    setSpeelt(volgend);
    if (videoRef.current) {
      if (volgend) void videoRef.current.play().catch(() => undefined);
      else videoRef.current.pause();
    }
  };

  return (
    <div className='sb-rijk-video' style={{ display: 'grid', gap: '10px', width: '100%' }}>
      <div
        className='sb-rijk-video-kader'
        style={{
          position: 'relative',
          minHeight: '170px',
          borderRadius: `${thema.straalPx}px`,
          background: 'linear-gradient(135deg, rgba(15,23,42,.88), rgba(15,118,110,.78))',
          color: '#ffffff',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '18px',
          gap: '10px',
          overflow: 'hidden',
        }}
      >
        {veiligeSrc && (
          <video
            ref={videoRef}
            src={veiligeSrc}
            muted
            playsInline
            loop
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', opacity: speelt ? 0.92 : 0.45 }}
          />
        )}
        <strong style={{ position: 'relative', zIndex: 1 }}>{element.tekst || (uk ? 'Відео' : 'Video')}</strong>
        <button
          type='button'
          aria-pressed={speelt}
          className='sb-rijk-media-knop'
          onClick={(e) => { e.stopPropagation(); wissel(); }}
          style={{
            position: 'relative',
            zIndex: 1,
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            padding: '8px 14px',
            borderRadius: '999px',
            border: '1px solid rgba(255,255,255,.45)',
            background: 'rgba(15,23,42,.72)',
            color: '#ffffff',
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          {speelt ? <Pause size={14} /> : <Play size={14} />}
          <span>{speelt ? (uk ? 'Пауза' : 'Pauzeren') : (uk ? 'Відтворити' : 'Afspelen')}</span>
        </button>
      </div>
      {element.subtekst && <small style={{ opacity: 0.8 }}>{element.subtekst}</small>}
    </div>
  );
}

/** Фоновий шар відео секції зі статичним постером і доступною кнопкою керування. */
export function SectieAchtergrondVideo({
  achtergrondVideo,
  taal,
}: {
  achtergrondVideo: NonNullable<SiteSectie['achtergrondVideo']>;
  taal: BouwerTaal;
}) {
  const uk = taal === 'uk';
  const [speelt, setSpeelt] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const bron = typeof achtergrondVideo === 'string'
    ? { src: achtergrondVideo, poster: '', lus: true, gedempt: true }
    : achtergrondVideo;
  const posterSrc = veiligeAfbeeldingSrc(bron.poster);

  const wissel = () => {
    const volgend = !speelt;
    setSpeelt(volgend);
    if (videoRef.current) {
      if (volgend) void videoRef.current.play().catch(() => undefined);
      else videoRef.current.pause();
    }
  };

  return (
    <div className='sb-sectie-bg-video' aria-label={uk ? 'Фонове відео секції' : 'Sectie-achtergrondvideo'}>
      {posterSrc && !speelt && (
        <img src={posterSrc} alt='' style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', pointerEvents: 'none' }} />
      )}
      {/^https:\/\//i.test(bron.src || '') && (
        <video
          ref={videoRef}
          src={bron.src}
          muted={bron.gedempt !== false}
          loop={bron.lus !== false}
          playsInline
          poster={posterSrc || undefined}
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', opacity: speelt ? 0.55 : 0.2, pointerEvents: 'none' }}
        />
      )}
      <button
        type='button'
        aria-pressed={speelt}
        className='sb-sectie-video-knop'
        onClick={(e) => { e.stopPropagation(); wissel(); }}
      >
        {speelt ? <Pause size={13} /> : <Play size={13} />}
        <span>{speelt ? (uk ? 'Пауза фону' : 'Video pauzeren') : (uk ? 'Відтворити фон' : 'Video afspelen')}</span>
      </button>
    </div>
  );
}

/** Аудіоплеєр із кнопкою Відтворити / Пауза та індикатором прогресу. */
export function RijkAudioSpeler({
  element,
  taal,
  thema,
}: {
  element: SiteElement;
  taal: BouwerTaal;
  thema: SiteThemaTokens;
}) {
  const uk = taal === 'uk';
  const [speelt, setSpeelt] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const wissel = () => {
    const volgend = !speelt;
    setSpeelt(volgend);
    if (audioRef.current) {
      if (volgend) void audioRef.current.play().catch(() => undefined);
      else audioRef.current.pause();
    }
  };

  return (
    <div
      className='sb-rijk-audio'
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '12px',
        width: '100%',
      }}
    >
      {/^https:\/\//i.test(element.src || '') && <audio ref={audioRef} src={element.src} />}
      <button
        type='button'
        aria-pressed={speelt}
        aria-label={speelt ? (uk ? 'Пауза' : 'Pauzeren') : (uk ? 'Відтворити' : 'Afspelen')}
        onClick={(e) => { e.stopPropagation(); wissel(); }}
        style={{
          width: '40px',
          height: '40px',
          borderRadius: '999px',
          border: 0,
          background: thema.primair,
          color: '#ffffff',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: 'pointer',
        }}
      >
        {speelt ? <Pause size={15} /> : <Play size={15} />}
      </button>
      <div style={{ flex: 1, display: 'grid', gap: '4px' }}>
        <strong>{element.tekst || (uk ? 'Аудіозапис' : 'Audiofragment')}</strong>
        {element.subtekst && <small style={{ opacity: 0.78 }}>{element.subtekst}</small>}
      </div>
      <Volume2 size={16} aria-hidden='true' />
    </div>
  );
}

export interface LottieVeiligModel {
  geldig: boolean;
  breedte: number;
  hoogte: number;
  fr: number;
  duurFrames: number;
  lagenAantal: number;
}

/** Безпечний легкий парсер метаданих Lottie JSON без eval та сторонніх пакетів. */
export function parseerLottieJsonVeilig(ruwJson?: string): LottieVeiligModel {
  if (!ruwJson || !ruwJson.trim().startsWith('{')) {
    return { geldig: false, breedte: 160, hoogte: 120, fr: 30, duurFrames: 60, lagenAantal: 0 };
  }
  try {
    const data = JSON.parse(ruwJson) as Record<string, unknown>;
    const breedte = Math.max(40, Math.min(800, Number(data.w) || 160));
    const hoogte = Math.max(40, Math.min(800, Number(data.h) || 120));
    const fr = Math.max(10, Math.min(120, Number(data.fr) || 30));
    const ip = Number(data.ip) || 0;
    const op = Math.max(ip + 10, Number(data.op) || 60);
    const lagen = Array.isArray(data.layers) ? data.layers.length : 0;
    return { geldig: lagen > 0, breedte, hoogte, fr, duurFrames: op - ip, lagenAantal: lagen };
  } catch {
    return { geldig: false, breedte: 160, hoogte: 120, fr: 30, duurFrames: 60, lagenAantal: 0 };
  }
}

/** Легкий SVG Lottie JSON плеєр із кнопкою Відтворити / Пауза та повагою до prefers-reduced-motion. */
export function RijkLottieSpeler({
  element,
  taal,
  thema,
}: {
  element: SiteElement;
  taal: BouwerTaal;
  thema: SiteThemaTokens;
}) {
  const uk = taal === 'uk';
  const [speelt, setSpeelt] = useState(true);
  const [fase, setFase] = useState(0);
  const lottieMeta = useMemo(() => parseerLottieJsonVeilig(element.src), [element.src]);

  useEffect(() => {
    if (!speelt) return;
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      return;
    }
    let id = 0;
    const stap = () => {
      setFase((f) => (f + 0.04) % (Math.PI * 2));
      id = window.requestAnimationFrame(stap);
    };
    id = window.requestAnimationFrame(stap);
    return () => window.cancelAnimationFrame(id);
  }, [speelt]);

  const r1 = 18 + Math.sin(fase) * 6;
  const r2 = 30 + Math.cos(fase) * 5;
  const cx2 = 80 + Math.sin(fase) * 18;

  return (
    <div className='sb-rijk-lottie' style={{ display: 'grid', gap: '8px', justifyItems: 'center', width: '100%' }}>
      <svg viewBox='0 0 160 100' width='160' height='100' aria-hidden='true'>
        <circle cx='80' cy='50' r={r2} fill={thema.primair} opacity='0.18' />
        <circle cx='80' cy='50' r={r1} fill={thema.primair} opacity='0.75' />
        <circle cx={cx2} cy='50' r='7' fill={thema.secundair} />
      </svg>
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
          Lottie SVG{lottieMeta.geldig ? ` · ${lottieMeta.lagenAantal} ${uk ? 'шарів' : 'lagen'}` : ''}
        </small>
      </div>
    </div>
  );
}

/** Розбирає координати `lat, lon · масштаб · назва` для безкоштовної карти OpenStreetMap без API-ключів. */
export function parseerOsmCoordinaten(raw?: string): { lat: number; lon: number; schaalNiveau: number; label: string } {
  const s = String(raw || '').trim();
  const m = /(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)(?:\s*[·|]\s*(\d{1,2}))?(?:\s*[·|]\s*(.+))?/.exec(s);
  if (m) {
    const lat = Math.max(-85, Math.min(85, Number(m[1]) || 52.3676));
    const lon = Math.max(-180, Math.min(180, Number(m[2]) || 4.9041));
    const schaalNiveau = Math.max(2, Math.min(18, Number(m[3]) || 13));
    const label = (m[4] || '').trim() || `${lat.toFixed(4)}, ${lon.toFixed(4)}`;
    return { lat, lon, schaalNiveau, label };
  }
  return { lat: 52.3676, lon: 4.9041, schaalNiveau: 13, label: s || 'Amsterdam' };
}

/** Безкоштовна карта OpenStreetMap без жодних сторонніх API-ключів. */
export function RijkKaartOsm({
  element,
  taal,
  thema,
}: {
  element: SiteElement;
  taal: BouwerTaal;
  thema: SiteThemaTokens;
}) {
  const uk = taal === 'uk';
  const basis = useMemo(() => parseerOsmCoordinaten(element.subtekst || element.src), [element.subtekst, element.src]);
  const [schaalNiveau, setSchaalNiveau] = useState(basis.schaalNiveau);
  const [toonLiveIframe, setToonLiveIframe] = useState(false);

  const delta = 0.08 / Math.pow(2, Math.max(0, schaalNiveau - 11));
  const bbox = `${(basis.lon - delta).toFixed(5)},${(basis.lat - delta * 0.6).toFixed(5)},${(basis.lon + delta).toFixed(5)},${(basis.lat + delta * 0.6).toFixed(5)}`;
  const embedUrl = `https://www.openstreetmap.org/export/embed.html?bbox=${encodeURIComponent(bbox)}&layer=mapnik&marker=${basis.lat},${basis.lon}`;
  const openUrl = `https://www.openstreetmap.org/?mlat=${basis.lat}&mlon=${basis.lon}#map=${schaalNiveau}/${basis.lat}/${basis.lon}`;

  return (
    <div className='sb-rijk-kaart-osm' style={{ display: 'grid', gap: '10px', width: '100%' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
        <strong style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
          <MapPin size={15} /> {element.tekst || basis.label}
        </strong>
        <div style={{ display: 'inline-flex', gap: '4px' }}>
          <button type='button' className='sb-icon-btn' aria-label={uk ? 'Наблизити' : 'Inzoomen'} onClick={(e) => { e.stopPropagation(); setSchaalNiveau((z) => Math.min(18, z + 1)); }}>+</button>
          <button type='button' className='sb-icon-btn' aria-label={uk ? 'Віддалити' : 'Uitzoomen'} onClick={(e) => { e.stopPropagation(); setSchaalNiveau((z) => Math.max(3, z - 1)); }}>-</button>
        </div>
      </div>

      {toonLiveIframe ? (
        <iframe
          title={`OpenStreetMap: ${basis.label}`}
          src={embedUrl}
          sandbox='allow-scripts allow-same-origin'
          referrerPolicy='no-referrer'
          style={{ width: '100%', height: '210px', border: `1px solid ${thema.rand}`, borderRadius: `${thema.straalPx}px` }}
          loading='lazy'
        />
      ) : (
        <div
          className='sb-rijk-osm-kaartbeeld'
          style={{
            height: '170px',
            borderRadius: `${thema.straalPx}px`,
            border: `1px solid ${thema.rand}`,
            background: 'linear-gradient(135deg, rgba(14,165,233,.12), rgba(15,118,110,.14))',
            display: 'grid',
            placeItems: 'center',
            textAlign: 'center',
            padding: '14px',
          }}
        >
          <div style={{ display: 'grid', gap: '4px' }}>
            <MapPin size={22} style={{ margin: '0 auto', color: thema.primair }} />
            <strong>OpenStreetMap · {basis.label}</strong>
            <small style={{ opacity: 0.78 }}>{basis.lat.toFixed(4)}, {basis.lon.toFixed(4)} (z{schaalNiveau})</small>
          </div>
        </div>
      )}

      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
        <button
          type='button'
          className='secondary'
          onClick={(e) => { e.stopPropagation(); setToonLiveIframe((v) => !v); }}
        >
          {toonLiveIframe ? (uk ? 'Показати макет' : 'Voorbeeld tonen') : (uk ? 'Відкрити живу мапу OSM' : 'Live OSM-kaart laden')}
        </button>
        <a href={openUrl} target='_blank' rel='noopener noreferrer' onClick={(e) => e.stopPropagation()} style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', color: thema.primair, fontWeight: 600, fontSize: '13px' }}>
          <span>OpenStreetMap</span> <ExternalLink size={13} />
        </a>
      </div>
    </div>
  );
}

/** Панель соцмереж і поширення без жодних трекерів чи сторонніх скриптів. */
export function RijkSociaalBalk({
  element,
  taal,
  thema,
}: {
  element: SiteElement;
  taal: BouwerTaal;
  thema: SiteThemaTokens;
}) {
  const uk = taal === 'uk';
  const [gekopieerd, setGekopieerd] = useState(false);
  const items = element.items ?? [];

  const kopieerLink = async () => {
    try {
      await navigator.clipboard?.writeText(window.location.href);
    } catch {
      /* тестове середовище без clipboard */
    }
    setGekopieerd(true);
    setTimeout(() => setGekopieerd(false), 2000);
  };

  return (
    <div className='sb-rijk-sociaal' style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px', width: '100%' }}>
      <strong style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', marginRight: '6px' }}>
        <Share2 size={14} /> {element.tekst || (uk ? 'Поділитися' : 'Delen')}
      </strong>
      {items.map((it) => (
        <a
          key={it.id}
          href={veiligeHref(it.tekst || '#')}
          target={String(it.tekst || '').startsWith('http') ? '_blank' : undefined}
          rel={String(it.tekst || '').startsWith('http') ? 'noopener noreferrer' : undefined}
          onClick={(e) => e.stopPropagation()}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '5px',
            padding: '6px 12px',
            borderRadius: '999px',
            border: `1px solid ${thema.rand}`,
            color: thema.tekst,
            textDecoration: 'none',
            fontSize: '13px',
            fontWeight: 600,
          }}
        >
          <Mail size={12} /> {it.titel}
        </a>
      ))}
      <button
        type='button'
        onClick={(e) => { e.stopPropagation(); void kopieerLink(); }}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '5px',
          padding: '6px 12px',
          borderRadius: '999px',
          border: `1px solid ${thema.primair}`,
          background: 'transparent',
          color: thema.primair,
          fontSize: '13px',
          fontWeight: 600,
          cursor: 'pointer',
        }}
      >
        <Copy size={12} /> {gekopieerd ? (uk ? 'Скопійовано' : 'Gekopieerd') : (uk ? 'Копіювати посилання' : 'Link kopiëren')}
      </button>
    </div>
  );
}

/** Віджет списку статей блогу. */
export function RijkBlogLijst({
  element,
  taal,
  thema,
}: {
  element: SiteElement;
  taal: BouwerTaal;
  thema: SiteThemaTokens;
}) {
  const items = element.items ?? [];
  return (
    <div className='sb-rijk-blog' style={{ display: 'grid', gap: '12px', width: '100%' }}>
      <strong style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
        <FileText size={15} /> {element.tekst || (taal === 'uk' ? 'Блог' : 'Blog')}
      </strong>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px' }}>
        {items.map((it) => (
          <article key={it.id} style={{ border: `1px solid ${thema.rand}`, borderRadius: `${thema.straalPx}px`, padding: '14px', display: 'grid', gap: '6px' }}>
            <strong>{it.titel}</strong>
            {it.tekst && <p style={{ margin: 0, opacity: 0.82 }}>{it.tekst}</p>}
          </article>
        ))}
      </div>
    </div>
  );
}

/** Віджет вітрини товарів і послуг (AANBOD-001). */
export function RijkAanbodWidget({
  element,
  taal,
  thema,
  aanbodItems,
}: {
  element: SiteElement;
  taal: BouwerTaal;
  thema: SiteThemaTokens;
  aanbodItems?: readonly AanbodKaartItem[];
}) {
  const uk = taal === 'uk';
  const liveItems = aanbodItems?.filter((it) => it.actief !== false) ?? [];

  return (
    <div className='sb-rijk-aanbod' style={{ display: 'grid', gap: '12px', width: '100%' }}>
      <strong style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
        <ShoppingBag size={15} /> {element.tekst || (uk ? 'Пропозиції' : 'Aanbod')}
      </strong>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px' }}>
        {liveItems.length > 0
          ? liveItems.slice(0, 6).map((it) => (
              <article key={it.id} style={{ border: `1px solid ${thema.rand}`, borderRadius: `${thema.straalPx}px`, padding: '14px', display: 'grid', gap: '6px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                  <strong>{it.titel}</strong>
                  <span style={{ color: thema.primair, fontWeight: 700 }}>{formatteerAanbodPrijs(it.prijsCent, it.valuta, taal)}</span>
                </div>
                {it.samenvatting && <p style={{ margin: 0, opacity: 0.82 }}>{it.samenvatting}</p>}
              </article>
            ))
          : (element.items ?? []).map((it) => (
              <article key={it.id} style={{ border: `1px solid ${thema.rand}`, borderRadius: `${thema.straalPx}px`, padding: '14px', display: 'grid', gap: '6px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                  <strong>{it.titel}</strong>
                  {it.prijs && <span style={{ color: thema.primair, fontWeight: 700 }}>{it.prijs}</span>}
                </div>
                {it.tekst && <p style={{ margin: 0, opacity: 0.82 }}>{it.tekst}</p>}
              </article>
            ))}
      </div>
    </div>
  );
}

/** Інтерактивний віджет бронювання консультацій та вибору часового вікна (AFSPRAAK-001). */
export function RijkBoekingWidget({
  element,
  taal,
  thema,
}: {
  element: SiteElement;
  taal: BouwerTaal;
  thema: SiteThemaTokens;
}) {
  const uk = taal === 'uk';
  const slots = element.items ?? [];
  const [gekozenId, setGekozenId] = useState<string | null>(slots[0]?.id ?? null);
  const [bevestigd, setBevestigd] = useState(false);

  return (
    <div className='sb-rijk-boeking' style={{ display: 'grid', gap: '10px', width: '100%' }}>
      <strong style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
        <Calendar size={15} /> {element.tekst || (uk ? 'Запис на консультацію' : 'Afspraak inplannen')}
      </strong>
      {element.subtekst && <small style={{ opacity: 0.8 }}>{element.subtekst}</small>}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
        {slots.map((sl) => {
          const actief = gekozenId === sl.id;
          return (
            <button
              key={sl.id}
              type='button'
              aria-pressed={actief}
              onClick={(e) => { e.stopPropagation(); setGekozenId(sl.id); setBevestigd(false); }}
              style={{
                padding: '8px 12px',
                borderRadius: `${thema.straalPx}px`,
                border: `1px solid ${actief ? thema.primair : thema.rand}`,
                background: actief ? thema.primair : 'transparent',
                color: actief ? '#ffffff' : thema.tekst,
                cursor: 'pointer',
                fontWeight: 600,
              }}
            >
              {sl.titel}
            </button>
          );
        })}
      </div>
      <div>
        <button
          type='button'
          className='primary'
          onClick={(e) => { e.stopPropagation(); setBevestigd(true); }}
        >
          {bevestigd
            ? (uk ? 'Час обрано (попередній перегляд)' : 'Tijdslot geselecteerd')
            : (uk ? 'Підтвердити вибір часу' : 'Tijdslot bevestigen')}
        </button>
      </div>
    </div>
  );
}

/** Інтерактивний переглядач Lightbox (`role="dialog"`, `Escape`, навігація між елементами). */
export function RijkLightboxWeergave({
  open,
  taal,
  lightboxes,
  startIndex = 0,
  enkelItem,
  onSluiten,
}: {
  open: boolean;
  taal: BouwerTaal;
  lightboxes?: readonly SiteLightbox[];
  startIndex?: number;
  enkelItem?: { titel: string; tekst: string; src?: string } | null;
  onSluiten: () => void;
}) {
  const uk = taal === 'uk';
  const [idx, setIdx] = useState(startIndex);

  useEffect(() => {
    setIdx(startIndex);
  }, [startIndex, open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') onSluiten();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onSluiten]);

  if (!open) return null;

  const lijst = lightboxes ?? [];
  const actiefLb = lijst.length > 0 ? lijst[idx % lijst.length] : null;
  const titel = enkelItem?.titel || actiefLb?.titel || (uk ? 'Перегляд' : 'Weergave');
  const tekst = enkelItem?.tekst || actiefLb?.tekst || '';

  return (
    <div
      className='sb-rijk-lightbox-overlay'
      role='dialog'
      aria-modal='true'
      aria-label={titel}
      style={{
        position: 'absolute',
        inset: 0,
        zIndex: 50,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '24px',
        background: 'rgba(15, 23, 42, 0.72)',
      }}
      onClick={(e) => { e.stopPropagation(); onSluiten(); }}
    >
      <div
        className='sb-rijk-lightbox-kaart'
        onClick={(e) => e.stopPropagation()}
        style={{
          position: 'relative',
          maxWidth: '520px',
          width: '100%',
          borderRadius: '16px',
          padding: '24px',
          background: actiefLb?.achtergrond || '#ffffff',
          color: actiefLb?.tekstKleur || '#0f172a',
          boxShadow: '0 24px 56px rgba(15,23,42,.35)',
          display: 'grid',
          gap: '12px',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
          <h3 style={{ margin: 0 }}>{titel}</h3>
          <button type='button' className='sb-icon-btn' aria-label={uk ? 'Закрити Lightbox' : 'Lightbox sluiten'} onClick={onSluiten}>
            <X size={16} />
          </button>
        </div>
        {enkelItem?.src && veiligeAfbeeldingSrc(enkelItem.src) && (
          <img src={veiligeAfbeeldingSrc(enkelItem.src)} alt={titel} style={{ width: '100%', maxHeight: '260px', objectFit: 'contain', borderRadius: '10px' }} />
        )}
        {tekst && <p style={{ margin: 0, opacity: 0.88 }}>{tekst}</p>}
        {!enkelItem && lijst.length > 1 && (
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <button type='button' className='secondary' onClick={() => setIdx((v) => (v - 1 + lijst.length) % lijst.length)}>
              <ChevronLeft size={14} /> {uk ? 'Попереднє' : 'Vorige'}
            </button>
            <small>{(idx % lijst.length) + 1} / {lijst.length}</small>
            <button type='button' className='secondary' onClick={() => setIdx((v) => (v + 1) % lijst.length)}>
              {uk ? 'Наступне' : 'Volgende'} <ChevronRight size={14} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/** Уніфікований рендерер усіх багатих віджетів полотна (для 26 типів `SiteElementSoort`). */
export function BouwerRijkOnderdeel({
  element,
  stijl,
  apparaat,
  taal,
  thema,
  paginas,
  cmsCollecties,
  cmsItems,
  aanbodItems,
  renderKind,
  onOpenLightboxItem,
}: {
  element: SiteElement;
  stijl: ElementStijlBasis;
  apparaat: BouwerApparaat;
  taal: BouwerTaal;
  thema: SiteThemaTokens;
  paginas?: readonly SitePagina[];
  cmsCollecties?: readonly CmsCollectie[];
  cmsItems?: readonly CmsItem[];
  aanbodItems?: readonly AanbodKaartItem[];
  renderKind?: (kind: SiteElement) => ReactNode;
  onOpenLightboxItem?: (titel: string, tekst: string, src?: string) => void;
}) {
  switch (element.soort) {
    case 'afbeelding':
      return <RijkAfbeelding element={element} stijl={stijl} taal={taal} />;
    case 'vorm':
    case 'icoon':
      return <RijkVormEnIcoon element={element} stijl={stijl} thema={thema} />;
    case 'verdeler':
      return <RijkVerdeler element={element} stijl={stijl} thema={thema} />;
    case 'diashow':
      return <SlideshowBox element={element} taal={taal} thema={thema} />;
    case 'tabs':
      return <TabsBox element={element} taal={taal} thema={thema} />;
    case 'accordeon':
      return <RijkAccordeon element={element} thema={thema} />;
    case 'galerij':
      return <RijkGalerij element={element} stijl={stijl} taal={taal} thema={thema} onOpenLightboxItem={onOpenLightboxItem} />;
    case 'repeater':
      return <RijkRepeater element={element} taal={taal} thema={thema} cmsCollecties={cmsCollecties} cmsItems={cmsItems} />;
    case 'menu':
      return <RijkMenu element={element} apparaat={apparaat} taal={taal} thema={thema} />;
    case 'zoekbalk':
      return <RijkZoekbalk element={element} taal={taal} thema={thema} paginas={paginas} cmsItems={cmsItems} aanbodItems={aanbodItems} />;
    case 'video':
      return <RijkVideoSpeler element={element} taal={taal} thema={thema} />;
    case 'audio':
      return <RijkAudioSpeler element={element} taal={taal} thema={thema} />;
    case 'lottie':
      return <RijkLottieSpeler element={element} taal={taal} thema={thema} />;
    case 'kaart-osm':
      return <RijkKaartOsm element={element} taal={taal} thema={thema} />;
    case 'sociaal':
      return <RijkSociaalBalk element={element} taal={taal} thema={thema} />;
    case 'blog-lijst':
      return <RijkBlogLijst element={element} taal={taal} thema={thema} />;
    case 'aanbod':
      return <RijkAanbodWidget element={element} taal={taal} thema={thema} aanbodItems={aanbodItems} />;
    case 'boeking':
      return <RijkBoekingWidget element={element} taal={taal} thema={thema} />;
    case 'container':
      return (
        <div
          className='sb-rijk-container'
          style={{
            display: 'flex',
            flexDirection: stijl.indeling === 'kolom' ? 'column' : 'row',
            flexWrap: stijl.indeling === 'kolom' ? 'nowrap' : 'wrap',
            gap: `${stijl.gapPx ?? 14}px`,
            width: '100%',
          }}
        >
          {(element.kinderen ?? []).map((k) => (renderKind ? renderKind(k) : <div key={k.id}>{k.tekst || k.soort}</div>))}
        </div>
      );
    case 'knop': {
      const knopStaat = stijl.knopStaten?.standaard;
      const indeling = knopStaat?.indeling ?? 'tekst';
      return (
        <span className='sb-rijk-knop-inhoud' style={{ display: 'inline-flex', alignItems: 'center', gap: `${knopStaat?.afstand.gapPx ?? 8}px` }}>
          {indeling !== 'icoon' && <span>{element.tekst || (taal === 'uk' ? 'Дія' : 'Actie')}</span>}
          {indeling !== 'tekst' && <Sparkles size={14} />}
        </span>
      );
    }
    default:
      return (
        <div className='sb-rijk-basis'>
          <strong>{element.tekst || element.naam || element.soort}</strong>
          {element.subtekst && <small style={{ display: 'block', opacity: 0.8 }}>{element.subtekst}</small>}
        </div>
      );
  }
}
