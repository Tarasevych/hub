// AANBOD-001 — панель керування простими картками товарів/послуг у SiteBouwer без окремого магазину чи кошика.
// Кожна картка напряму підключена до CRM (клієнт + угода) або переводить у бронювання `/afspraak/<slug>`.
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Briefcase,
  CalendarClock,
  ExternalLink,
  Layers,
  Package,
  Plus,
  Trash2,
  Users,
} from 'lucide-react';
import { siteBouwerKlant } from './sitebouwer-client';
import {
  bouwAfspraakHrefVoorAanbod,
  formatteerAanbodPrijs,
  normaliseerAanbodSlug,
  normaliseerAfspraakSlug,
  type AanbodBestelDoel,
  type AanbodKaartItem,
  type AanbodSoort,
} from '../../shared/sitebouwer-aanbod-model';
import type { BouwerTaal, SiteThemaTokens } from '../../shared/sitebouwer-model';

export interface BouwerAanbodPaneelProps {
  taal: BouwerTaal;
  tabContext: string;
  siteId: string;
  thema?: SiteThemaTokens;
  onPlaatsAanbodKaart?: (item: AanbodKaartItem) => void;
  onItemsBijgewerkt?: (items: AanbodKaartItem[]) => void;
  onSluiten?: () => void;
}

function bouwCrmHref(): string {
  if (typeof window === 'undefined') return '/klanten';
  const host = window.location.hostname || '';
  if (host === 'tarasevych.com' || host.endsWith('.tarasevych.com')) {
    const basis = host === 'tarasevych.com' ? host : host.split('.').slice(1).join('.');
    return `https://crm.${basis}/klanten`;
  }
  return '/klanten';
}

export default function BouwerAanbodPaneel({
  taal,
  tabContext,
  siteId,
  thema,
  onPlaatsAanbodKaart,
  onItemsBijgewerkt,
}: BouwerAanbodPaneelProps) {
  const t = (ukTekst: string, nlTekst: string) => (taal === 'uk' ? ukTekst : nlTekst);
  const [items, setItems] = useState<AanbodKaartItem[]>([]);
  const [laden, setLaden] = useState(true);
  const [bezig, setBezig] = useState(false);
  const [fout, setFout] = useState<string | null>(null);
  const [melding, setMelding] = useState<string | null>(null);

  const [bewerkId, setBewerkId] = useState<string | null>(null);
  const [titel, setTitel] = useState('');
  const [slug, setSlug] = useState('');
  const [samenvatting, setSamenvatting] = useState('');
  const [soort, setSoort] = useState<AanbodSoort>('dienst');
  const [prijsEuro, setPrijsEuro] = useState('0');
  const [valuta, setValuta] = useState('EUR');
  const [bestelDoel, setBestelDoel] = useState<AanbodBestelDoel>('crm');
  const [afspraakSlug, setAfspraakSlug] = useState('');
  const [actief, setActief] = useState(true);
  const [volgorde, setVolgorde] = useState(0);

  const crmHref = useMemo(() => bouwCrmHref(), []);

  const laadItems = useCallback(async () => {
    setLaden(true);
    setFout(null);
    try {
      const res = await siteBouwerKlant.aanbodLijst(tabContext, siteId);
      const lijst = res.items || [];
      setItems(lijst);
      onItemsBijgewerkt?.(lijst);
    } catch (err) {
      setFout(err instanceof Error ? err.message : String(err));
    } finally {
      setLaden(false);
    }
  }, [tabContext, siteId, onItemsBijgewerkt]);

  useEffect(() => {
    void laadItems();
  }, [laadItems]);

  const resetFormulier = () => {
    setBewerkId(null);
    setTitel('');
    setSlug('');
    setSamenvatting('');
    setSoort('dienst');
    setPrijsEuro('0');
    setValuta('EUR');
    setBestelDoel('crm');
    setAfspraakSlug('');
    setActief(true);
    setVolgorde(items.length);
  };

  const kiesItem = (it: AanbodKaartItem) => {
    setBewerkId(it.id);
    setTitel(it.titel);
    setSlug(it.slug);
    setSamenvatting(it.samenvatting);
    setSoort(it.soort);
    setPrijsEuro((it.prijsCent / 100).toFixed(2));
    setValuta(it.valuta);
    setBestelDoel(it.bestelDoel);
    setAfspraakSlug(it.afspraakSlug);
    setActief(it.actief);
    setVolgorde(it.volgorde);
    setFout(null);
    setMelding(null);
  };

  const previewItem: AanbodKaartItem = useMemo(() => {
    const cent = Math.max(0, Math.round((Number(String(prijsEuro).replace(',', '.')) || 0) * 100));
    const schoneSlug = normaliseerAanbodSlug(slug || titel, 'voorbeeld');
    return {
      id: bewerkId || 'voorbeeld',
      siteId,
      slug: schoneSlug,
      titel: titel.trim() || (taal === 'uk' ? 'Консультація або товар' : 'Consult of product'),
      samenvatting: samenvatting.trim() || (taal === 'uk' ? 'Короткий опис пропозиції на картці сайту.' : 'Korte omschrijving op de sitekaart.'),
      soort,
      prijsCent: cent,
      valuta: valuta.toUpperCase() || 'EUR',
      bestelDoel,
      afspraakSlug: normaliseerAfspraakSlug(afspraakSlug),
      actief,
      volgorde,
    };
  }, [bewerkId, siteId, slug, titel, samenvatting, soort, prijsEuro, valuta, bestelDoel, afspraakSlug, actief, volgorde, taal]);

  const previewAfspraakHref = useMemo(() => bouwAfspraakHrefVoorAanbod(previewItem), [previewItem]);

  const opslaan = async () => {
    setBezig(true);
    setFout(null);
    setMelding(null);
    try {
      const prijsCent = Math.max(0, Math.round((Number(String(prijsEuro).replace(',', '.')) || 0) * 100));
      const res = await siteBouwerKlant.aanbodOpslaan(tabContext, {
        siteId,
        id: bewerkId || undefined,
        slug: slug.trim() || undefined,
        titel: titel.trim(),
        samenvatting: samenvatting.trim(),
        soort,
        prijsCent,
        valuta,
        bestelDoel,
        afspraakSlug: bestelDoel === 'afspraak' ? afspraakSlug.trim() : '',
        actief,
        volgorde,
      });
      await laadItems();
      if (res.item) kiesItem(res.item);
      setMelding(t('Картку пропозиції збережено.', 'Aanbodkaart opgeslagen.'));
    } catch (err) {
      setFout(err instanceof Error ? err.message : String(err));
    } finally {
      setBezig(false);
    }
  };

  const verwijderen = async (itemId: string) => {
    setBezig(true);
    setFout(null);
    setMelding(null);
    try {
      await siteBouwerKlant.aanbodVerwijderen(tabContext, siteId, itemId);
      if (bewerkId === itemId) resetFormulier();
      await laadItems();
      setMelding(t('Картку пропозиції видалено.', 'Aanbodkaart verwijderd.'));
    } catch (err) {
      setFout(err instanceof Error ? err.message : String(err));
    } finally {
      setBezig(false);
    }
  };

  return (
    <div className='sb-aanbod-paneel'>
      <div className='sb-aanbod-paneel-kop'>
        <h3>{t('Каталог товарів і послуг', 'Aanbodkaarten voor producten en diensten')}</h3>
        <p className='sb-aanbod-uitleg'>
          {t(
            'Прості картки товарів і послуг без окремого магазину: кнопка «Замовити» створює клієнта й угоду в CRM або переводить у бронювання.',
            'Eenvoudige kaarten voor producten en diensten zonder aparte webwinkel: «Bestellen» maakt een klant en kans in CRM of opent een afspraak.',
          )}
        </p>
        <div className='sb-aanbod-snelkoppelingen'>
          <a className='sb-btn-ghost' href={crmHref} target='_blank' rel='noreferrer'>
            <Users size={13} /> {t('Відкрити CRM', 'Open CRM')} <ExternalLink size={12} />
          </a>
          <button type='button' className='sb-btn-ghost' onClick={resetFormulier}>
            <Plus size={13} /> {t('Нова картка', 'Nieuwe kaart')}
          </button>
        </div>
      </div>

      {fout && <div className='sb-aanbod-fout' role='alert'>{fout}</div>}
      {melding && <div className='sb-aanbod-ok' role='status'>{melding}</div>}

      <div className='sb-aanbod-form-kaart'>
        <h3>{bewerkId ? t('Редагування картки пропозиції', 'Aanbodkaart bewerken') : t('Додати товар або послугу', 'Product of dienst toevoegen')}</h3>
        <div className='sb-aanbod-grid-2'>
          <label>
            <span>{t('Назва позиції', 'Titel')}</span>
            <input
              value={titel}
              maxLength={140}
              placeholder={t('Наприклад: Аудит безпеки сайту', 'Bijv. Website-audit')}
              onChange={(e) => setTitel(e.target.value)}
            />
          </label>
          <label>
            <span>{t('Короткий ключ (slug)', 'Korte sleutel (slug)')}</span>
            <input
              value={slug}
              maxLength={64}
              placeholder='audit-saitu'
              onChange={(e) => setSlug(e.target.value)}
            />
          </label>
        </div>

        <label>
          <span>{t('Короткий опис', 'Korte omschrijving')}</span>
          <textarea
            rows={2}
            maxLength={600}
            value={samenvatting}
            placeholder={t('Що входить у послугу чи товар…', 'Wat is inbegrepen…')}
            onChange={(e) => setSamenvatting(e.target.value)}
          />
        </label>

        <div className='sb-aanbod-grid-3'>
          <label>
            <span>{t('Тип', 'Soort')}</span>
            <select value={soort} onChange={(e) => setSoort(e.target.value as AanbodSoort)}>
              <option value='dienst'>{t('Послуга', 'Dienst')}</option>
              <option value='product'>{t('Товар', 'Product')}</option>
            </select>
          </label>
          <label>
            <span>{t('Ціна', 'Prijs')}</span>
            <input
              type='number'
              min={0}
              step='0.01'
              value={prijsEuro}
              onChange={(e) => setPrijsEuro(e.target.value)}
            />
          </label>
          <label>
            <span>{t('Валюта', 'Valuta')}</span>
            <select value={valuta} onChange={(e) => setValuta(e.target.value)}>
              <option value='EUR'>EUR</option>
              <option value='UAH'>UAH</option>
              <option value='USD'>USD</option>
            </select>
          </label>
        </div>

        <div className='sb-aanbod-grid-2'>
          <label>
            <span>{t('Дія кнопки «Замовити»', 'Actie van knop «Bestellen»')}</span>
            <select value={bestelDoel} onChange={(e) => setBestelDoel(e.target.value as AanbodBestelDoel)}>
              <option value='crm'>{t('У CRM (клієнт + угода)', 'Naar CRM (klant + kans)')}</option>
              <option value='afspraak'>{t('У бронювання (/afspraak/...)', 'Naar afspraak (/afspraak/...)')}</option>
            </select>
          </label>
          {bestelDoel === 'afspraak' ? (
            <label>
              <span>{t('Slug сторінки бронювання', 'Slug van afspraakpagina')}</span>
              <input
                value={afspraakSlug}
                maxLength={64}
                placeholder='konsultaciia'
                onChange={(e) => setAfspraakSlug(e.target.value)}
              />
            </label>
          ) : (
            <label>
              <span>{t('Порядок у каталозі', 'Volgorde')}</span>
              <input
                type='number'
                value={volgorde}
                onChange={(e) => setVolgorde(Number(e.target.value) || 0)}
              />
            </label>
          )}
        </div>

        <label className='sb-check'>
          <input type='checkbox' checked={actief} onChange={(e) => setActief(e.target.checked)} />
          <span>{t('Показувати на опублікованому сайті (активна)', 'Actief tonen op etalage')}</span>
        </label>

        <div className='sb-aanbod-acties'>
          <button type='button' className='primary' disabled={bezig || !titel.trim()} onClick={() => void opslaan()}>
            {t('Зберегти картку пропозиції', 'Aanbodkaart opslaan')}
          </button>
          {bewerkId && (
            <button type='button' className='sb-btn-ghost' onClick={resetFormulier}>
              {t('Скинути форму', 'Formulier wissen')}
            </button>
          )}
        </div>
      </div>

      {/* Живий попередній перегляд картки */}
      <div className='sb-aanbod-preview-blok'>
        <div className='sb-aanbod-preview-kop'>
          <strong>{t('Живий перегляд картки', 'Live voorbeeld van de kaart')}</strong>
          {previewAfspraakHref && (
            <a className='sb-aanbod-link-pil' href={previewAfspraakHref} target='_blank' rel='noreferrer'>
              <CalendarClock size={12} /> {previewAfspraakHref}
            </a>
          )}
        </div>
        <article
          className='sb-aanbod-live-kaart'
          style={thema ? {
            background: thema.oppervlak,
            color: thema.tekst,
            borderColor: thema.rand,
            borderRadius: `${thema.straalPx}px`,
          } : undefined}
        >
          <div className='sb-aanbod-live-top'>
            <span className='sb-aanbod-live-badge' style={thema ? { background: thema.primair } : undefined}>
              {previewItem.soort === 'product'
                ? <><Package size={12} /> {t('Товар', 'Product')}</>
                : <><Briefcase size={12} /> {t('Послуга', 'Dienst')}</>}
            </span>
            <strong style={thema ? { color: thema.primair } : undefined}>
              {formatteerAanbodPrijs(previewItem.prijsCent, previewItem.valuta, taal)}
            </strong>
          </div>
          <h5>{previewItem.titel}</h5>
          <p>{previewItem.samenvatting}</p>
          <div className='sb-aanbod-live-knoprij'>
            <span className='sb-aanbod-live-knop' style={thema ? { background: thema.primair } : undefined}>
              {previewItem.bestelDoel === 'afspraak'
                ? t('Забронювати', 'Afspraak maken')
                : t('Замовити', 'Bestellen')}
            </span>
            <small>
              {previewItem.bestelDoel === 'afspraak'
                ? (previewAfspraakHref || t('Вкажіть slug бронювання', 'Geef een afspraak-slug op'))
                : t('Прямо в CRM (клієнт + угода)', 'Direct naar CRM (klant + kans)')}
            </small>
          </div>
        </article>
      </div>

      {/* Перелік збережених карток */}
      <div className='sb-aanbod-lijst-blok'>
        <h3>{t('Збережені картки каталогу', 'Opgeslagen aanbodkaarten')} ({items.length})</h3>
        {laden ? (
          <p className='sb-aanbod-leeg'>{t('Завантаження…', 'Laden…')}</p>
        ) : items.length === 0 ? (
          <p className='sb-aanbod-leeg'>
            {t('Ще немає карток у каталозі. Додайте першу послугу чи товар вище.', 'Nog geen aanbodkaarten. Voeg er hierboven een toe.')}
          </p>
        ) : (
          <div className='sb-aanbod-lijst'>
            {items.map((it) => {
              const afspraakLink = bouwAfspraakHrefVoorAanbod(it);
              return (
                <div key={it.id} className={`sb-aanbod-rij ${bewerkId === it.id ? 'is-actief' : ''}`}>
                  <div className='sb-aanbod-rij-info' onClick={() => kiesItem(it)}>
                    <strong>{it.titel}</strong>
                    <small>
                      {it.soort === 'product' ? t('Товар', 'Product') : t('Послуга', 'Dienst')}
                      {' · '}
                      {formatteerAanbodPrijs(it.prijsCent, it.valuta, taal)}
                      {' · '}
                      {it.bestelDoel === 'afspraak' ? `/afspraak/${it.afspraakSlug}` : 'CRM'}
                      {!it.actief ? t(' · приховано', ' · verborgen') : ''}
                    </small>
                  </div>
                  <div className='sb-aanbod-rij-knoppen'>
                    {onPlaatsAanbodKaart && (
                      <button
                        type='button'
                        className='sb-btn-ghost'
                        title={t('Розмістити картку на полотні сторінки', 'Kaart op pagina plaatsen')}
                        onClick={() => onPlaatsAanbodKaart(it)}
                      >
                        <Layers size={13} /> {t('Розмістити на полотні', 'Op doek plaatsen')}
                      </button>
                    )}
                    {it.bestelDoel === 'crm' ? (
                      <a className='sb-btn-ghost' href={crmHref} target='_blank' rel='noreferrer' title='CRM'>
                        <Users size={13} />
                      </a>
                    ) : afspraakLink ? (
                      <a className='sb-btn-ghost' href={afspraakLink} target='_blank' rel='noreferrer' title={afspraakLink}>
                        <CalendarClock size={13} />
                      </a>
                    ) : null}
                    <button
                      type='button'
                      className='sb-icon-btn'
                      aria-label={t('Видалити картку пропозиції', 'Aanbodkaart verwijderen')}
                      onClick={() => void verwijderen(it.id)}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
