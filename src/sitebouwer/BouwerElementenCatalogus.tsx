// SITEBOUWER-008 — шухляда додавання елементів (16 категорій) та розділів (15 категорій) з миттєвим двомовним пошуком uk/nl
// та вставленням у 1 клік (SB-VNEXT-26..43).
import { useMemo, useState } from 'react';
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

export default function BouwerElementenCatalogus({
  taal,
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
              ? `${ELEMENT_CATEGORIEEN.length} категорій елементів · ${SECTIE_CATEGORIEEN.length} категорій розділів`
              : `${ELEMENT_CATEGORIEEN.length} elementcategorieën · ${SECTIE_CATEGORIEEN.length} sectiecategorieën`}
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
                        className='sb-cat-tegel'
                        onClick={() => onVoegElementToe(item.soort, item)}
                      >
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
                        className='sb-cat-sectie-kaart'
                        onClick={() => onVoegSectieToe(sj.id)}
                      >
                        <div className='sb-cat-sectie-kop'>
                          <strong>{sj.titel[taal]}</strong>
                          {sj.categorie === 'sticky-kaarten' && (
                            <span className='sb-cat-badge'><Sparkles size={11} /> Sticky</span>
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
