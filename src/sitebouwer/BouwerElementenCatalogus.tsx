// SITEBOUWER-011 — візуальна шухляда додавання елементів (16 категорій) та розділів (15 категорій)
// із векторними міні-прев’ю кожного блоку, перетягуванням на полотно (Drag & Drop) і двомовним пошуком uk/nl.
import { useMemo, useState, type DragEvent } from 'react';
import { Layers, LayoutGrid, Plus, Search, Sparkles, X } from 'lucide-react';
import {
  ELEMENT_CATEGORIEEN,
  SECTIE_CATEGORIEEN,
  zoekInElementCatalogus,
  type ElementCatalogusItem,
  type ElementCategorieId,
  type SectieCategorieId,
} from '../../shared/sitebouwer-maskers-en-catalogus';
import {
  SECTIE_SJABLONEN,
  maakNieuwElement,
  type SectieSjabloonDef,
} from '../../shared/sitebouwer-sjablonen';
import type {
  BouwerTaal,
  SiteElement,
  SiteElementSoort,
  SiteThemaTokens,
} from '../../shared/sitebouwer-model';

export const SB_CATALOGUS_MIME = 'application/x-sb-catalog';

export interface CatalogusSleepPayload {
  kind: 'element' | 'sectie';
  soort?: SiteElementSoort;
  presetId?: string;
  sjabloonId?: string;
}

export interface BouwerElementenCatalogusProps {
  taal: BouwerTaal;
  thema: SiteThemaTokens;
  actiefTab?: 'elementen' | 'secties';
  onVoegElementToe: (soort: SiteElementSoort, preset?: ElementCatalogusItem) => void;
  onVoegSectieToe: (sjabloonId: string) => void;
  onSluiten?: () => void;
}

/** Створює готовий `SiteElement` з урахуванням передналаштувань вибраної картки каталогу. */
export function maakElementUitCatalogus(
  item: ElementCatalogusItem,
  taal: BouwerTaal,
  thema: SiteThemaTokens,
): SiteElement {
  const basis = maakNieuwElement(item.soort, taal, thema);
  if (!item.standaardPatch) return basis;
  const { stijlPatch, ...elementPatch } = item.standaardPatch;
  return {
    ...basis,
    ...elementPatch,
    stijl: stijlPatch ? { ...basis.stijl, ...stijlPatch } : basis.stijl,
  };
}

function ElementMiniPreview({ item, thema }: { item: ElementCatalogusItem; thema: SiteThemaTokens }) {
  const accent = thema.primair || '#0f766e';
  const sec = thema.secundair || '#0284c7';
  const soort = item.soort;

  switch (soort) {
    case 'kop':
      return (
        <svg viewBox='0 0 120 44' className='sb-cat-preview-svg' aria-hidden='true'>
          <rect x='10' y='10' width='82' height='10' rx='3' fill={accent} />
          <rect x='10' y='26' width='54' height='5' rx='2' fill='#94a3b8' opacity='0.6' />
        </svg>
      );
    case 'tekst':
      return (
        <svg viewBox='0 0 120 44' className='sb-cat-preview-svg' aria-hidden='true'>
          <rect x='10' y='8' width='96' height='5' rx='2' fill='#475569' opacity='0.75' />
          <rect x='10' y='18' width='88' height='5' rx='2' fill='#64748b' opacity='0.6' />
          <rect x='10' y='28' width='64' height='5' rx='2' fill='#94a3b8' opacity='0.5' />
        </svg>
      );
    case 'knop':
      return (
        <svg viewBox='0 0 120 44' className='sb-cat-preview-svg' aria-hidden='true'>
          <rect x='22' y='10' width='76' height='24' rx='12' fill={accent} />
          <rect x='38' y='20' width='44' height='4' rx='2' fill='#ffffff' />
        </svg>
      );
    case 'afbeelding':
      return (
        <svg viewBox='0 0 120 44' className='sb-cat-preview-svg' aria-hidden='true'>
          <rect x='14' y='5' width='92' height='34' rx='5' fill='#e2e8f0' stroke={accent} strokeWidth='1.5' />
          <circle cx='34' cy='16' r='5' fill={sec} opacity='0.8' />
          <path d='M18,36 L44,20 L66,31 L82,22 L102,36 Z' fill={accent} opacity='0.72' />
        </svg>
      );
    case 'vorm':
    case 'icoon':
      return (
        <svg viewBox='0 0 120 44' className='sb-cat-preview-svg' aria-hidden='true'>
          <polygon points='60,5 68,18 82,20 71,29 74,41 60,34 46,41 49,29 38,20 52,18' fill={accent} opacity='0.88' />
          <circle cx='96' cy='14' r='6' fill={sec} opacity='0.45' />
        </svg>
      );
    case 'verdeler':
      return (
        <svg viewBox='0 0 120 44' className='sb-cat-preview-svg' aria-hidden='true'>
          <path d='M8,22 Q34,8 60,22 T112,22' fill='none' stroke={accent} strokeWidth='3' strokeLinecap='round' />
        </svg>
      );
    case 'kaart':
    case 'container':
      return (
        <svg viewBox='0 0 120 44' className='sb-cat-preview-svg' aria-hidden='true'>
          <rect x='10' y='5' width='100' height='34' rx='6' fill='#f8fafc' stroke={accent} strokeWidth='1.4' strokeDasharray={soort === 'container' ? '4 2' : undefined} />
          <rect x='18' y='12' width='44' height='6' rx='2' fill={accent} opacity='0.8' />
          <rect x='18' y='22' width='80' height='4' rx='2' fill='#94a3b8' opacity='0.6' />
          <rect x='18' y='29' width='56' height='4' rx='2' fill='#94a3b8' opacity='0.45' />
        </svg>
      );
    case 'diashow':
      return (
        <svg viewBox='0 0 120 44' className='sb-cat-preview-svg' aria-hidden='true'>
          <rect x='16' y='5' width='88' height='26' rx='5' fill={sec} opacity='0.22' stroke={accent} strokeWidth='1.2' />
          <path d='M24,18 L29,14 M24,18 L29,22 M96,18 L91,14 M96,18 L91,22' stroke={accent} strokeWidth='2' strokeLinecap='round' />
          <circle cx='52' cy='37' r='2.5' fill={accent} />
          <circle cx='60' cy='37' r='2.5' fill='#94a3b8' />
          <circle cx='68' cy='37' r='2.5' fill='#94a3b8' />
        </svg>
      );
    case 'tabs':
      return (
        <svg viewBox='0 0 120 44' className='sb-cat-preview-svg' aria-hidden='true'>
          <rect x='12' y='6' width='28' height='10' rx='3' fill={accent} />
          <rect x='44' y='6' width='28' height='10' rx='3' fill='#cbd5e1' />
          <rect x='76' y='6' width='28' height='10' rx='3' fill='#cbd5e1' />
          <rect x='12' y='19' width='96' height='19' rx='4' fill='#f1f5f9' stroke='#cbd5e1' />
        </svg>
      );
    case 'accordeon':
      return (
        <svg viewBox='0 0 120 44' className='sb-cat-preview-svg' aria-hidden='true'>
          <rect x='12' y='6' width='96' height='9' rx='3' fill='#e2e8f0' />
          <rect x='12' y='18' width='96' height='10' rx='3' fill={accent} opacity='0.2' stroke={accent} strokeWidth='1' />
          <rect x='12' y='31' width='96' height='8' rx='3' fill='#e2e8f0' />
        </svg>
      );
    case 'galerij':
      return (
        <svg viewBox='0 0 120 44' className='sb-cat-preview-svg' aria-hidden='true'>
          <rect x='12' y='6' width='28' height='32' rx='4' fill={accent} opacity='0.28' />
          <rect x='46' y='6' width='28' height='15' rx='4' fill={sec} opacity='0.35' />
          <rect x='46' y='24' width='28' height='14' rx='4' fill={accent} opacity='0.5' />
          <rect x='80' y='6' width='28' height='32' rx='4' fill={sec} opacity='0.28' />
        </svg>
      );
    case 'repeater':
      return (
        <svg viewBox='0 0 120 44' className='sb-cat-preview-svg' aria-hidden='true'>
          {[12, 46, 80].map((x) => (
            <g key={x}>
              <rect x={x} y='6' width='28' height='32' rx='4' fill='#f8fafc' stroke={accent} strokeWidth='1.2' />
              <rect x={x + 4} y='10' width='20' height='10' rx='2' fill={accent} opacity='0.3' />
              <rect x={x + 4} y='24' width='18' height='3' rx='1.5' fill='#64748b' />
              <rect x={x + 4} y='30' width='14' height='3' rx='1.5' fill='#94a3b8' />
            </g>
          ))}
        </svg>
      );
    case 'menu':
      return (
        <svg viewBox='0 0 120 44' className='sb-cat-preview-svg' aria-hidden='true'>
          <rect x='10' y='12' width='100' height='20' rx='5' fill='#f8fafc' stroke='#cbd5e1' />
          <circle cx='22' cy='22' r='4' fill={accent} />
          <rect x='38' y='20' width='18' height='4' rx='2' fill='#475569' />
          <rect x='62' y='20' width='18' height='4' rx='2' fill='#64748b' />
          <rect x='86' y='19' width='18' height='6' rx='3' fill={accent} />
        </svg>
      );
    case 'zoekbalk':
      return (
        <svg viewBox='0 0 120 44' className='sb-cat-preview-svg' aria-hidden='true'>
          <rect x='12' y='12' width='96' height='20' rx='10' fill='#ffffff' stroke={accent} strokeWidth='1.5' />
          <circle cx='26' cy='22' r='5' fill='none' stroke={accent} strokeWidth='1.8' />
          <line x1='30' y1='26' x2='34' y2='30' stroke={accent} strokeWidth='1.8' strokeLinecap='round' />
          <rect x='40' y='20' width='48' height='4' rx='2' fill='#94a3b8' opacity='0.65' />
        </svg>
      );
    case 'video':
      return (
        <svg viewBox='0 0 120 44' className='sb-cat-preview-svg' aria-hidden='true'>
          <rect x='14' y='5' width='92' height='34' rx='6' fill='#0f172a' opacity='0.85' />
          <circle cx='60' cy='22' r='10' fill={accent} />
          <polygon points='57,17 67,22 57,27' fill='#ffffff' />
        </svg>
      );
    case 'audio':
      return (
        <svg viewBox='0 0 120 44' className='sb-cat-preview-svg' aria-hidden='true'>
          <rect x='12' y='10' width='96' height='24' rx='12' fill='#f1f5f9' stroke={accent} strokeWidth='1.2' />
          <circle cx='25' cy='22' r='7' fill={accent} />
          {[40, 48, 56, 64, 72, 80, 88, 96].map((x, idx) => (
            <rect key={x} x={x} y={22 - ((idx % 3) + 2) * 3} width='3.5' height={((idx % 3) + 2) * 6} rx='1.5' fill={sec} />
          ))}
        </svg>
      );
    case 'lottie':
      return (
        <svg viewBox='0 0 120 44' className='sb-cat-preview-svg' aria-hidden='true'>
          <circle cx='46' cy='22' r='13' fill={accent} opacity='0.24' />
          <circle cx='60' cy='22' r='10' fill={accent} opacity='0.72' />
          <circle cx='78' cy='22' r='5' fill={sec} />
        </svg>
      );
    case 'kaart-osm':
      return (
        <svg viewBox='0 0 120 44' className='sb-cat-preview-svg' aria-hidden='true'>
          <rect x='12' y='5' width='96' height='34' rx='5' fill='#e6f4f1' stroke={accent} strokeWidth='1.2' />
          <path d='M12,26 L108,16 M48,5 L62,39' stroke='#ffffff' strokeWidth='3' />
          <path d='M60,26 C55,20 55,14 60,12 C65,14 65,20 60,26 Z' fill={accent} />
        </svg>
      );
    case 'sociaal':
      return (
        <svg viewBox='0 0 120 44' className='sb-cat-preview-svg' aria-hidden='true'>
          <circle cx='34' cy='22' r='9' fill={accent} opacity='0.85' />
          <circle cx='60' cy='22' r='9' fill={sec} opacity='0.85' />
          <circle cx='86' cy='22' r='9' fill={accent} opacity='0.55' />
        </svg>
      );
    case 'blog-lijst':
    case 'aanbod':
    case 'boeking':
      return (
        <svg viewBox='0 0 120 44' className='sb-cat-preview-svg' aria-hidden='true'>
          <rect x='12' y='6' width='45' height='32' rx='5' fill='#ffffff' stroke={accent} strokeWidth='1.3' />
          <rect x='63' y='6' width='45' height='32' rx='5' fill='#ffffff' stroke='#cbd5e1' strokeWidth='1.3' />
          <rect x='17' y='11' width='35' height='9' rx='2' fill={accent} opacity='0.3' />
          <rect x='68' y='11' width='35' height='9' rx='2' fill={sec} opacity='0.3' />
          <rect x='17' y='24' width='28' height='4' rx='2' fill='#64748b' />
          <rect x='68' y='24' width='28' height='4' rx='2' fill='#64748b' />
        </svg>
      );
    case 'formulier':
      return (
        <svg viewBox='0 0 120 44' className='sb-cat-preview-svg' aria-hidden='true'>
          <rect x='18' y='6' width='84' height='9' rx='3' fill='#ffffff' stroke='#94a3b8' />
          <rect x='18' y='18' width='84' height='9' rx='3' fill='#ffffff' stroke='#94a3b8' />
          <rect x='18' y='30' width='46' height='9' rx='4' fill={accent} />
        </svg>
      );
    default:
      return (
        <svg viewBox='0 0 120 44' className='sb-cat-preview-svg' aria-hidden='true'>
          <rect x='14' y='7' width='92' height='30' rx='5' fill='#f8fafc' stroke={accent} strokeWidth='1.3' />
          <rect x='24' y='16' width='72' height='4' rx='2' fill={accent} opacity='0.7' />
          <rect x='24' y='24' width='48' height='4' rx='2' fill='#94a3b8' />
        </svg>
      );
  }
}

function SectieMiniPreview({ sectie, thema }: { sectie: SectieSjabloonDef; thema: SiteThemaTokens }) {
  const accent = thema.primair || '#0f766e';
  const sec = thema.secundair || '#0284c7';
  const cat = sectie.categorie;

  if (cat === 'hero' || cat === 'over-ons') {
    return (
      <svg viewBox='0 0 160 52' className='sb-cat-sectie-preview-svg' aria-hidden='true'>
        <rect x='8' y='10' width='64' height='8' rx='3' fill={accent} />
        <rect x='8' y='22' width='56' height='4' rx='2' fill='#64748b' opacity='0.65' />
        <rect x='8' y='29' width='44' height='4' rx='2' fill='#94a3b8' opacity='0.5' />
        <rect x='8' y='37' width='34' height='9' rx='4' fill={accent} />
        <rect x='86' y='8' width='66' height='36' rx='6' fill={sec} opacity='0.22' stroke={accent} strokeWidth='1.2' />
      </svg>
    );
  }
  if (cat === 'kopbalk' || cat === 'voetbalk') {
    const isFooter = cat === 'voetbalk';
    return (
      <svg viewBox='0 0 160 52' className='sb-cat-sectie-preview-svg' aria-hidden='true'>
        <rect x='6' y={isFooter ? 12 : 16} width='148' height='22' rx='5' fill={isFooter ? '#0f172a' : '#f8fafc'} stroke='#cbd5e1' />
        <circle cx='20' cy={isFooter ? 23 : 27} r='5' fill={accent} />
        <rect x='46' y={isFooter ? 21 : 25} width='22' height='4' rx='2' fill={isFooter ? '#cbd5e1' : '#475569'} />
        <rect x='74' y={isFooter ? 21 : 25} width='22' height='4' rx='2' fill={isFooter ? '#94a3b8' : '#64748b'} />
        <rect x='116' y={isFooter ? 19 : 23} width='28' height='8' rx='4' fill={accent} />
      </svg>
    );
  }
  if (cat === 'sticky-kaarten') {
    return (
      <svg viewBox='0 0 160 52' className='sb-cat-sectie-preview-svg' aria-hidden='true'>
        <rect x='12' y='6' width='120' height='24' rx='5' fill='#f8fafc' stroke='#cbd5e1' />
        <rect x='22' y='14' width='120' height='24' rx='5' fill='#ffffff' stroke={sec} />
        <rect x='32' y='22' width='120' height='24' rx='5' fill='#ffffff' stroke={accent} strokeWidth='1.5' />
      </svg>
    );
  }
  return (
    <svg viewBox='0 0 160 52' className='sb-cat-sectie-preview-svg' aria-hidden='true'>
      {[10, 58, 106].map((x) => (
        <g key={x}>
          <rect x={x} y='8' width='42' height='36' rx='5' fill='#f8fafc' stroke='#cbd5e1' />
          <rect x={x + 6} y='14' width='30' height='10' rx='3' fill={accent} opacity='0.26' />
          <rect x={x + 6} y='28' width='26' height='4' rx='2' fill='#475569' opacity='0.75' />
          <rect x={x + 6} y='35' width='18' height='3' rx='1.5' fill='#94a3b8' />
        </g>
      ))}
    </svg>
  );
}

function startCatalogusSleep(e: DragEvent<HTMLElement>, payload: CatalogusSleepPayload) {
  try {
    e.dataTransfer.setData(SB_CATALOGUS_MIME, JSON.stringify(payload));
    e.dataTransfer.setData('text/plain', payload.presetId || payload.sjabloonId || payload.soort || '');
    e.dataTransfer.effectAllowed = 'copy';
  } catch {
    // Ігноруємо обмеження середовища
  }
}

export default function BouwerElementenCatalogus({
  taal,
  thema,
  actiefTab = 'elementen',
  onVoegElementToe,
  onVoegSectieToe,
  onSluiten,
}: BouwerElementenCatalogusProps) {
  const uk = taal === 'uk';
  const [tab, setTab] = useState<'elementen' | 'secties'>(actiefTab);
  const [zoek, setZoek] = useState('');
  const [actieveElCat, setActieveElCat] = useState<ElementCategorieId | 'alle'>('alle');
  const [actieveSecCat, setActieveSecCat] = useState<SectieCategorieId | 'alle'>('alle');

  const gefilterdeElementen = useMemo(
    () => zoekInElementCatalogus(zoek, actieveElCat),
    [zoek, actieveElCat],
  );

  const gegroepeerdeElementen = useMemo(() => {
    const groepen: Array<{ categorie: (typeof ELEMENT_CATEGORIEEN)[number]; items: ElementCatalogusItem[] }> = [];
    for (const cat of ELEMENT_CATEGORIEEN) {
      if (actieveElCat !== 'alle' && actieveElCat !== cat.id) continue;
      const items = gefilterdeElementen.filter((it) => it.categorie === cat.id);
      if (items.length > 0) groepen.push({ categorie: cat, items });
    }
    return groepen;
  }, [gefilterdeElementen, actieveElCat]);

  const gefilterdeSecties = useMemo(() => {
    const q = zoek.trim().toLowerCase();
    return SECTIE_SJABLONEN.filter((sj) => {
      if (actieveSecCat !== 'alle' && sj.categorie !== actieveSecCat) return false;
      if (!q) return true;
      const cat = SECTIE_CATEGORIEEN.find((c) => c.id === sj.categorie);
      const hooi = `${sj.titel.uk} ${sj.titel.nl} ${sj.beschrijving.uk} ${sj.beschrijving.nl} ${sj.id} ${sj.categorie} ${cat?.naam.uk ?? ''} ${cat?.naam.nl ?? ''}`.toLowerCase();
      return hooi.includes(q);
    });
  }, [zoek, actieveSecCat]);

  const gegroepeerdeSecties = useMemo(() => {
    const groepen: Array<{ categorie: (typeof SECTIE_CATEGORIEEN)[number]; items: SectieSjabloonDef[] }> = [];
    for (const cat of SECTIE_CATEGORIEEN) {
      if (actieveSecCat !== 'alle' && actieveSecCat !== cat.id) continue;
      const items = gefilterdeSecties.filter((sj) => sj.categorie === cat.id);
      if (items.length > 0) groepen.push({ categorie: cat, items });
    }
    return groepen;
  }, [gefilterdeSecties, actieveSecCat]);

  return (
    <section className='sb-cat-lade' aria-label={uk ? 'Каталог елементів і розділів' : 'Elementen- en sectiecatalogus'}>
      <header className='sb-cat-kop'>
        <div>
          <h3><Plus size={16} /> {uk ? 'Додати на сторінку' : 'Toevoegen aan pagina'}</h3>
          <small>
            {uk
              ? `${ELEMENT_CATEGORIEEN.length} категорій елементів · ${SECTIE_CATEGORIEEN.length} категорій розділів · перетягніть або натисніть`
              : `${ELEMENT_CATEGORIEEN.length} elementcategorieën · ${SECTIE_CATEGORIEEN.length} sectiecategorieën · sleep of klik`}
          </small>
        </div>
        {onSluiten && (
          <button type='button' className='sb-icon-btn' aria-label={uk ? 'Закрити' : 'Sluiten'} onClick={onSluiten}>
            <X size={15} />
          </button>
        )}
      </header>

      <div className='sb-cat-tabs' role='tablist'>
        <button
          type='button'
          role='tab'
          aria-selected={tab === 'elementen'}
          className={tab === 'elementen' ? 'is-actief' : ''}
          onClick={() => setTab('elementen')}
        >
          <LayoutGrid size={14} />
          <span>{uk ? `Елементи (${ELEMENT_CATEGORIEEN.length})` : `Elementen (${ELEMENT_CATEGORIEEN.length})`}</span>
        </button>
        <button
          type='button'
          role='tab'
          aria-selected={tab === 'secties'}
          className={tab === 'secties' ? 'is-actief' : ''}
          onClick={() => setTab('secties')}
        >
          <Layers size={14} />
          <span>{uk ? `Розділи (${SECTIE_CATEGORIEEN.length})` : `Secties (${SECTIE_CATEGORIEEN.length})`}</span>
        </button>
      </div>

      <div className='sb-cat-zoekvak'>
        <Search size={14} aria-hidden='true' />
        <input
          className='sb-cat-zoek'
          type='search'
          value={zoek}
          onChange={(e) => setZoek(e.target.value)}
          placeholder={uk ? 'Швидкий пошук (укр. або nl)…' : 'Direct zoeken (uk of nl)…'}
          aria-label={uk ? 'Пошук елементів і розділів' : 'Elementen en secties zoeken'}
        />
      </div>

      {tab === 'elementen' && (
        <div className='sb-cat-inhoud'>
          <div className='sb-cat-chips' role='group' aria-label={uk ? 'Категорії елементів' : 'Elementcategorieën'}>
            <button
              type='button'
              className={actieveElCat === 'alle' ? 'is-actief' : ''}
              onClick={() => setActieveElCat('alle')}
            >
              {uk ? 'Усі (16)' : 'Alle (16)'}
            </button>
            {ELEMENT_CATEGORIEEN.map((cat) => (
              <button
                key={cat.id}
                type='button'
                className={actieveElCat === cat.id ? 'is-actief' : ''}
                onClick={() => setActieveElCat(cat.id)}
              >
                {cat.naam[taal]}
              </button>
            ))}
          </div>

          {gegroepeerdeElementen.length === 0 ? (
            <p className='sb-cat-leeg'>
              {uk ? 'За цим запитом елементів не знайдено.' : 'Geen elementen gevonden voor deze zoekopdracht.'}
            </p>
          ) : (
            <div className='sb-cat-groepen'>
              {gegroepeerdeElementen.map(({ categorie, items }) => (
                <div key={categorie.id} className='sb-cat-groep'>
                  <div className='sb-cat-groepkop'>
                    <strong>{categorie.naam[taal]}</strong>
                    <small>{items.length}</small>
                  </div>
                  <div className='sb-cat-rooster'>
                    {items.map((item) => (
                      <button
                        key={item.id}
                        type='button'
                        draggable
                        data-sb-catalogus-item={item.id}
                        className='sb-cat-tegel'
                        onDragStart={(e) => startCatalogusSleep(e, { kind: 'element', soort: item.soort, presetId: item.id })}
                        onClick={() => onVoegElementToe(item.soort, item)}
                      >
                        <div className='sb-cat-preview'>
                          <ElementMiniPreview item={item} thema={thema} />
                        </div>
                        <strong>{item.titel[taal]}</strong>
                        <span>{item.beschrijving[taal]}</span>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'secties' && (
        <div className='sb-cat-inhoud'>
          <div className='sb-cat-chips' role='group' aria-label={uk ? 'Категорії розділів' : 'Sectiecategorieën'}>
            <button
              type='button'
              className={actieveSecCat === 'alle' ? 'is-actief' : ''}
              onClick={() => setActieveSecCat('alle')}
            >
              {uk ? 'Усі (15)' : 'Alle (15)'}
            </button>
            {SECTIE_CATEGORIEEN.map((cat) => (
              <button
                key={cat.id}
                type='button'
                className={actieveSecCat === cat.id ? 'is-actief' : ''}
                onClick={() => setActieveSecCat(cat.id)}
              >
                {cat.naam[taal]}
              </button>
            ))}
          </div>

          {gegroepeerdeSecties.length === 0 ? (
            <p className='sb-cat-leeg'>
              {uk ? 'За цим запитом розділів не знайдено.' : 'Geen secties gevonden voor deze zoekopdracht.'}
            </p>
          ) : (
            <div className='sb-cat-groepen'>
              {gegroepeerdeSecties.map(({ categorie, items }) => (
                <div key={categorie.id} className='sb-cat-groep'>
                  <div className='sb-cat-groepkop'>
                    <strong>{categorie.naam[taal]}</strong>
                    <small>{items.length}</small>
                  </div>
                  <div className='sb-cat-sectie-lijst'>
                    {items.map((sj) => (
                      <button
                        key={sj.id}
                        type='button'
                        draggable
                        data-sb-catalogus-sectie={sj.id}
                        className='sb-cat-sectie-kaart'
                        onDragStart={(e) => startCatalogusSleep(e, { kind: 'sectie', sjabloonId: sj.id })}
                        onClick={() => onVoegSectieToe(sj.id)}
                      >
                        <div className='sb-cat-sectie-preview'>
                          <SectieMiniPreview sectie={sj} thema={thema} />
                        </div>
                        <div className='sb-cat-sectie-kop'>
                          <strong>{sj.titel[taal]}</strong>
                          {sj.categorie === 'sticky-kaarten' && (
                            <span className='sb-cat-badge'><Sparkles size={11} /> {uk ? 'Фіксовано при прокрутці' : 'Vastgezet bij scrollen'}</span>
                          )}
                        </div>
                        <span>{sj.beschrijving[taal]}</span>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
