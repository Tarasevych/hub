// SITEBOUWER-009 — панель «+ Додати / Toevoegen» (3 вкладки: 16 категорій елементів, 15+ категорій розділів, Сторінки).
import { useMemo, useState } from 'react';
import { Plus, Search, Trash2, X } from 'lucide-react';
import {
  ELEMENT_CATEGORIEEN,
  maakStandaardElementVoorCategorie,
} from '../../shared/sitebouwer-elementen-catalogus';
import {
  SECTIE_CATEGORIEEN,
  SECTIE_SJABLONEN,
  type SectieCategorieId,
} from '../../shared/sitebouwer-sjablonen';
import type {
  BouwerTaal,
  SiteElement,
  SitePagina,
  SiteThemaTokens,
} from '../../shared/sitebouwer-model';

export type ToevoegenTabId = 'elementen' | 'secties' | 'paginas';

export interface BouwerToevoegenPaneelProps {
  taal: BouwerTaal;
  thema: SiteThemaTokens;
  paginas: readonly SitePagina[];
  actiefPaginaId: string;
  actiefTab?: ToevoegenTabId;
  onChangeTab?: (tab: ToevoegenTabId) => void;
  onVoegElementToe: (element: SiteElement) => void;
  onVoegSectieToe: (sjabloonId: string) => void;
  onSelectPagina: (paginaId: string) => void;
  onNieuwePagina: () => void;
  onVerwijderPagina?: (paginaId: string) => void;
  onSluiten?: () => void;
}

export default function BouwerToevoegenPaneel({
  taal,
  thema,
  paginas,
  actiefPaginaId,
  actiefTab,
  onChangeTab,
  onVoegElementToe,
  onVoegSectieToe,
  onSelectPagina,
  onNieuwePagina,
  onVerwijderPagina,
  onSluiten,
}: BouwerToevoegenPaneelProps) {
  const uk = taal === 'uk';
  const [internTab, setInternTab] = useState<ToevoegenTabId>(actiefTab ?? 'elementen');
  const huidigTab = actiefTab ?? internTab;

  const [zoekElementTerm, setZoekElementTerm] = useState('');
  const [gekozenElCat, setGekozenElCat] = useState<string>('alle');

  const [zoekSectieTerm, setZoekSectieTerm] = useState('');
  const [gekozenSecCat, setGekozenSecCat] = useState<SectieCategorieId | 'alle'>('alle');

  const wisselTab = (t: ToevoegenTabId) => {
    setInternTab(t);
    onChangeTab?.(t);
  };

  const gefilterdeCategorieen = useMemo(() => {
    const q = zoekElementTerm.trim().toLowerCase();
    return ELEMENT_CATEGORIEEN
      .filter((cat) => gekozenElCat === 'alle' || cat.id === gekozenElCat)
      .map((cat) => {
        const matchendeVarianten = cat.varianten.filter((v) => {
          if (!q) return true;
          const hooi = `${cat.titel.uk} ${cat.titel.nl} ${cat.id} ${v.id} ${v.titel.uk} ${v.titel.nl} ${v.beschrijving.uk} ${v.beschrijving.nl}`.toLowerCase();
          return hooi.includes(q);
        });
        return { ...cat, varianten: matchendeVarianten };
      })
      .filter((cat) => cat.varianten.length > 0);
  }, [zoekElementTerm, gekozenElCat]);

  const gefilterdeSecties = useMemo(() => {
    const q = zoekSectieTerm.trim().toLowerCase();
    return SECTIE_SJABLONEN.filter((sj) => {
      if (gekozenSecCat !== 'alle' && sj.categorie !== gekozenSecCat) return false;
      if (!q) return true;
      const hooi = `${sj.id} ${sj.categorie} ${sj.titel.uk} ${sj.titel.nl} ${sj.beschrijving.uk} ${sj.beschrijving.nl}`.toLowerCase();
      return hooi.includes(q);
    });
  }, [zoekSectieTerm, gekozenSecCat]);

  return (
    <div className='sb-toevoegen-lade' data-testid='sb-toevoegen-paneel' role='region' aria-label={uk ? 'Додати елемент, розділ або сторінку' : 'Element, sectie of pagina toevoegen'}>
      <div className='sb-toevoegen-tabs'>
        <button
          type='button'
          className={huidigTab === 'elementen' ? 'is-actief' : ''}
          onClick={() => wisselTab('elementen')}
        >
          {uk ? `Елементи (${ELEMENT_CATEGORIEEN.length})` : `Elementen (${ELEMENT_CATEGORIEEN.length})`}
        </button>
        <button
          type='button'
          className={huidigTab === 'secties' ? 'is-actief' : ''}
          onClick={() => wisselTab('secties')}
        >
          {uk ? `Розділи (${SECTIE_SJABLONEN.length})` : `Secties (${SECTIE_SJABLONEN.length})`}
        </button>
        <button
          type='button'
          className={huidigTab === 'paginas' ? 'is-actief' : ''}
          onClick={() => wisselTab('paginas')}
        >
          {uk ? `Сторінки (${paginas.length})` : `Pagina’s (${paginas.length})`}
        </button>
        {onSluiten && (
          <button
            type='button'
            className='sb-icon-btn'
            aria-label={uk ? 'Закрити панель додавання' : 'Paneel sluiten'}
            onClick={onSluiten}
          >
            <X size={14} />
          </button>
        )}
      </div>

      {huidigTab === 'elementen' && (
        <div className='sb-toevoegen-inhoud'>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <Search size={14} aria-hidden='true' />
            <input
              className='sb-zoek-invoer'
              type='search'
              aria-label={uk ? 'Пошук елементів' : 'Elementen zoeken'}
              placeholder={uk ? 'Пошук серед 16 категорій…' : 'Zoeken in 16 categorieën…'}
              value={zoekElementTerm}
              onChange={(e) => setZoekElementTerm(e.target.value)}
            />
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }} role='tablist' aria-label={uk ? 'Категорії елементів' : 'Elementcategorieën'}>
            <button
              type='button'
              className={`sb-actie-btn ${gekozenElCat === 'alle' ? 'is-actief' : ''}`}
              onClick={() => setGekozenElCat('alle')}
            >
              {uk ? 'Усі (16)' : 'Alle (16)'}
            </button>
            {ELEMENT_CATEGORIEEN.map((cat) => (
              <button
                key={cat.id}
                type='button'
                className={`sb-actie-btn ${gekozenElCat === cat.id ? 'is-actief' : ''}`}
                onClick={() => setGekozenElCat(cat.id)}
              >
                {cat.titel[taal]}
              </button>
            ))}
          </div>

          <div style={{ display: 'grid', gap: '10px', maxHeight: '380px', overflowY: 'auto' }}>
            {gefilterdeCategorieen.map((cat) => (
              <div key={cat.id} style={{ display: 'grid', gap: '6px' }}>
                <strong style={{ fontSize: '0.78rem', opacity: 0.78 }}>{cat.titel[taal]}</strong>
                <div className='sb-element-rooster'>
                  {cat.varianten.map((variant) => (
                    <button
                      key={`${cat.id}-${variant.id}`}
                      type='button'
                      className='sb-element-tegel'
                      data-sb-add-element={`${cat.id}:${variant.id}`}
                      onClick={() => onVoegElementToe(maakStandaardElementVoorCategorie(cat.id, variant.id, taal, thema))}
                    >
                      <strong>{variant.titel[taal]}</strong>
                      <small style={{ display: 'block', opacity: 0.75, fontSize: '0.72rem' }}>{variant.beschrijving[taal]}</small>
                    </button>
                  ))}
                </div>
              </div>
            ))}
            {gefilterdeCategorieen.length === 0 && (
              <p style={{ margin: 0, fontSize: '0.82rem', opacity: 0.75 }}>
                {uk ? 'За запитом елементів не знайдено.' : 'Geen elementen gevonden voor deze zoekopdracht.'}
              </p>
            )}
          </div>
        </div>
      )}

      {huidigTab === 'secties' && (
        <div className='sb-toevoegen-inhoud'>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <Search size={14} aria-hidden='true' />
            <input
              className='sb-zoek-invoer'
              type='search'
              aria-label={uk ? 'Пошук розділів' : 'Secties zoeken'}
              placeholder={uk ? 'Пошук розділів…' : 'Secties zoeken…'}
              value={zoekSectieTerm}
              onChange={(e) => setZoekSectieTerm(e.target.value)}
            />
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
            <button
              type='button'
              className={`sb-actie-btn ${gekozenSecCat === 'alle' ? 'is-actief' : ''}`}
              onClick={() => setGekozenSecCat('alle')}
            >
              {uk ? 'Усі категорії' : 'Alle categorieën'}
            </button>
            {SECTIE_CATEGORIEEN.map((sc) => (
              <button
                key={sc.id}
                type='button'
                className={`sb-actie-btn ${gekozenSecCat === sc.id ? 'is-actief' : ''}`}
                onClick={() => setGekozenSecCat(sc.id)}
              >
                {sc.titel[taal]}
              </button>
            ))}
          </div>

          <div className='sb-sectie-lijst' style={{ maxHeight: '360px', overflowY: 'auto' }}>
            {gefilterdeSecties.map((sj) => (
              <button
                key={sj.id}
                type='button'
                className='sb-sectie-kaart'
                data-sb-add-sectie={sj.id}
                onClick={() => onVoegSectieToe(sj.id)}
              >
                <strong>{sj.titel[taal]}</strong>
                <span>{sj.beschrijving[taal]}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {huidigTab === 'paginas' && (
        <div className='sb-toevoegen-inhoud sb-pag-lijst'>
          {paginas.map((p) => (
            <div key={p.id} className={`sb-pag-rij ${p.id === actiefPaginaId ? 'is-actief' : ''}`}>
              <button type='button' onClick={() => onSelectPagina(p.id)}>
                <strong>{p.titel}</strong>
                <small>{p.pad}</small>
              </button>
              {!p.isHome && onVerwijderPagina && (
                <button
                  type='button'
                  className='sb-icon-btn'
                  aria-label={uk ? 'Видалити сторінку' : 'Pagina verwijderen'}
                  onClick={() => onVerwijderPagina(p.id)}
                >
                  <Trash2 size={13} />
                </button>
              )}
            </div>
          ))}
          <button type='button' className='primary' onClick={onNieuwePagina}>
            <Plus size={14} /> {uk ? 'Нова сторінка' : 'Nieuwe pagina'}
          </button>
        </div>
      )}
    </div>
  );
}
