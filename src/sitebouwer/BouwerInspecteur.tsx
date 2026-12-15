// SITEBOUWER-011 — детальний інспектор із числовим макетом (сітка/ряди/стовпці по пристроях),
// повним конструктором кнопок (4 стани × 6 акордеонів), 45 SVG-масками із живим прев’ю фото, 22 анімаціями та ефектами прокрутки.
import { useId, useState } from 'react';
import { Check, Layers, Monitor, Paintbrush, Pointer, X } from 'lucide-react';
import {
  sectieNaarWerkbladBlok,
  stijlVoorApparaat,
  veiligeAfbeeldingSrc,
  type BouwerApparaat,
  type BouwerTaal,
  type ElementStijl,
  type SiteElement,
  type SiteElementSoort,
  type SitePagina,
  type SiteSectie,
  type SiteThemaTokens,
} from '../../shared/sitebouwer-model';
import {
  normaliseerAnimatie,
  normaliseerScrollEffect,
  type AnimatieInstelling,
  type AnimatieSoort,
  type ScrollEffectSoort,
  type SectieVerdeler,
  type VerdelerSoort,
} from '../../shared/sitebouwer-animaties';
import {
  AFBEELDING_MASKERS,
  ANIMATIE_UITGEBREID_PRESETS,
  SCROLL_EFFECT_PRESETS,
  maakNormalizedClipPathD,
} from '../../shared/sitebouwer-maskers-en-catalogus';
import { bouwVitrineMediaProxyUrl } from '../../shared/sitebouwer-fotostudio-en-geo';
import {
  KNOP_INDELINGEN,
  KNOP_STATEN,
  TYPOGRAFIE_TOKENS_VOLGORDE,
  type KnopIndelingModus,
  type KnopStaatNaam,
  type KnopStaatStijl,
  type TekstTransformSoort,
  type TypografieTokenId,
} from '../../shared/sitebouwer-merk';
import {
  losRoosterItemOp,
  zetRoosterItemDeltaVoorApparaat,
  type GridItemLayoutBasis,
} from '../../shared/sitebouwer-rooster';
import type { CmsCollectie, CmsRepeaterBinding, SiteFormulierSchema } from '../../shared/sitebouwer-cms';
import { SCHEMA_SOORTEN, type SchemaSoort } from '../../shared/sitebouwer-seo';

export interface BouwerInspecteurProps {
  taal: BouwerTaal;
  thema: SiteThemaTokens;
  apparaat: BouwerApparaat;
  sectie: SiteSectie | null;
  element: SiteElement | null;
  actiefPagina?: SitePagina | null;
  cmsCollecties?: CmsCollectie[];
  formulieren?: SiteFormulierSchema[];
  onUpdateSectie: (patch: Partial<SiteSectie>) => void;
  onUpdateElement: (patch: Partial<SiteElement> & { stijlPatch?: Partial<ElementStijl> }) => void;
  onUpdatePagina?: (patch: Partial<SitePagina>) => void;
  onSluiten?: () => void;
}

type InspecteurTab = 'maket' | 'ontwerp' | 'staten' | 'apparaten';

const VERDELER_OPTIES: ReadonlyArray<{ waarde: VerdelerSoort; uk: string; nl: string }> = [
  { waarde: 'geen', uk: 'Без роздільника', nl: 'Geen verdeler' },
  { waarde: 'golf', uk: 'Хвиля (SVG)', nl: 'Golf (SVG)' },
  { waarde: 'schuin', uk: 'Діагональ (SVG)', nl: 'Schuin (SVG)' },
  { waarde: 'boog', uk: 'Дуга (SVG)', nl: 'Boog (SVG)' },
  { waarde: 'zigzag', uk: 'Зигзаг (SVG)', nl: 'Zigzag (SVG)' },
];

const KNOP_STAAT_LABELS: Record<KnopStaatNaam, { uk: string; nl: string }> = {
  standaard: { uk: 'Стандартний', nl: 'Standaard' },
  zweven: { uk: 'Наведення', nl: 'Zweven' },
  actief: { uk: 'Активний', nl: 'Actief' },
  uitgeschakeld: { uk: 'Вимкнено', nl: 'Uitgeschakeld' },
};

const KNOP_INDELING_LABELS: Record<KnopIndelingModus, { uk: string; nl: string }> = {
  tekst: { uk: 'Текст', nl: 'Tekst' },
  tekst_en_icoon: { uk: 'Текст і значок', nl: 'Tekst & icoon' },
  icoon: { uk: 'Значок', nl: 'Icoon' },
};

const SOORT_LABELS: Record<SiteElementSoort, { uk: string; nl: string }> = {
  kop: { uk: 'Заголовок', nl: 'Kop' },
  tekst: { uk: 'Текст', nl: 'Tekst' },
  knop: { uk: 'Кнопка', nl: 'Knop' },
  afbeelding: { uk: 'Зображення', nl: 'Afbeelding' },
  vorm: { uk: 'Фігура', nl: 'Vorm' },
  container: { uk: 'Контейнер', nl: 'Container' },
  kaart: { uk: 'Картка', nl: 'Kaart' },
  menu: { uk: 'Меню', nl: 'Menu' },
  galerij: { uk: 'Галерея', nl: 'Galerij' },
  formulier: { uk: 'Форма', nl: 'Formulier' },
  repeater: { uk: 'Список даних', nl: 'Herhaler' },
  'widget-zandbak': { uk: 'Віджет', nl: 'Widget' },
  icoon: { uk: 'Значок', nl: 'Icoon' },
  verdeler: { uk: 'Розділювач', nl: 'Verdeler' },
  diashow: { uk: 'Слайдшоу', nl: 'Diashow' },
  tabs: { uk: 'Вкладки', nl: 'Tabbladen' },
  accordeon: { uk: 'Акордеон', nl: 'Accordeon' },
  video: { uk: 'Відео', nl: 'Video' },
  audio: { uk: 'Аудіо', nl: 'Audio' },
  lottie: { uk: 'Векторна анімація', nl: 'Vectoranimatie' },
  'kaart-osm': { uk: 'Карта', nl: 'Kaart' },
  zoekbalk: { uk: 'Пошук', nl: 'Zoekbalk' },
  sociaal: { uk: 'Соцмережі', nl: 'Sociaal' },
  'blog-lijst': { uk: 'Блог', nl: 'Blog' },
  aanbod: { uk: 'Пропозиції', nl: 'Aanbod' },
  boeking: { uk: 'Бронювання', nl: 'Boeking' },
};

const veiligeHex = (raw: string | undefined, fallback: string): string => {
  const s = String(raw || '').trim();
  return /^#[0-9a-f]{6}$/i.test(s) ? s : fallback;
};

function bouwStandaardKnopStaat(thema: SiteThemaTokens, stijl: Partial<ElementStijl>): KnopStaatStijl {
  return {
    vulling: {
      achtergrond: stijl.achtergrond || thema.primair,
      tekstKleur: stijl.tekstKleur || '#ffffff',
      verloop: stijl.verloop,
      doorzichtigheid: stijl.doorzichtigheid ?? 1,
    },
    rand: {
      kleur: stijl.randKleur || thema.primair,
      diktePx: stijl.randDiktePx ?? 1,
      stijl: stijl.randDiktePx === 0 ? 'none' : 'solid',
    },
    hoeken: { straalPx: stijl.straalPx ?? thema.straalPx },
    schaduw: { soort: stijl.schaduw ?? 'geen' },
    afstand: {
      paddingY: stijl.paddingPx ?? 12,
      paddingX: 20,
      gapPx: stijl.gapPx ?? 8,
      minHoogtePx: stijl.minHoogte ?? 44,
    },
    indeling: 'tekst',
  };
}

export default function BouwerInspecteur({
  taal, thema, apparaat, sectie, element, actiefPagina, cmsCollecties, formulieren,
  onUpdateSectie, onUpdateElement, onUpdatePagina, onSluiten,
}: BouwerInspecteurProps) {
  const uk = taal === 'uk';
  const inspClipPrefix = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const [tab, setTab] = useState<InspecteurTab>('maket');
  const [knopStaat, setKnopStaat] = useState<KnopStaatNaam>('standaard');
  const [werkbladGekopieerd, setWerkbladGekopieerd] = useState(false);

  if (!sectie && !element) return null;

  const stijl = element ? stijlVoorApparaat(element.stijl, apparaat) : null;
  const rooster = element ? losRoosterItemOp(element.stijl.rooster, apparaat) : null;

  const zetStijl = (patch: Partial<ElementStijl>) => {
    if (!element) return;
    if (apparaat === 'computer') {
      onUpdateElement({ stijlPatch: patch });
      return;
    }
    const prev = element.stijl.perApparaat ?? {};
    onUpdateElement({
      stijlPatch: {
        perApparaat: {
          ...prev,
          [apparaat]: { ...(prev[apparaat] ?? {}), ...patch },
        },
      },
    });
  };

  const zetRooster = (delta: Partial<GridItemLayoutBasis>) => {
    if (!element) return;
    const gemarkeerd: Partial<GridItemLayoutBasis> = apparaat === 'computer'
      ? delta
      : { ...delta, handmatigAangepast: true };
    const nextRooster = zetRoosterItemDeltaVoorApparaat(element.stijl.rooster, apparaat, gemarkeerd);
    onUpdateElement({ stijlPatch: { rooster: nextRooster } });
  };

  const zetKnopStaat = (staat: KnopStaatNaam, updater: (cur: KnopStaatStijl) => KnopStaatStijl) => {
    if (!element || !stijl) return;
    const basis = element.stijl.knopStaten?.[staat] ?? bouwStandaardKnopStaat(thema, stijl);
    const volgend = updater(basis);
    const volgendeStaten = { ...(element.stijl.knopStaten ?? {}), [staat]: volgend };
    const syncStijl: Partial<ElementStijl> = { knopStaten: volgendeStaten };
    if (staat === 'standaard') {
      syncStijl.achtergrond = volgend.vulling.achtergrond;
      syncStijl.tekstKleur = volgend.vulling.tekstKleur;
      syncStijl.verloop = volgend.vulling.verloop;
      syncStijl.doorzichtigheid = volgend.vulling.doorzichtigheid;
      syncStijl.randKleur = volgend.rand.stijl === 'none' ? undefined : volgend.rand.kleur;
      syncStijl.randDiktePx = volgend.rand.stijl === 'none' ? 0 : volgend.rand.diktePx;
      syncStijl.straalPx = volgend.hoeken.straalPx;
      syncStijl.schaduw = volgend.schaduw.soort;
      syncStijl.paddingPx = Math.round((volgend.afstand.paddingY + volgend.afstand.paddingX) / 2);
      syncStijl.gapPx = volgend.afstand.gapPx;
      syncStijl.minHoogte = volgend.afstand.minHoogtePx;
    } else if (staat === 'zweven') {
      syncStijl.hoverAchtergrond = volgend.vulling.achtergrond;
      syncStijl.hoverTekstKleur = volgend.vulling.tekstKleur;
      syncStijl.hoverRandKleur = volgend.rand.stijl === 'none' ? undefined : volgend.rand.kleur;
    } else if (staat === 'uitgeschakeld') {
      syncStijl.disabled = true;
    }
    onUpdateElement({ stijlPatch: syncStijl });
  };

  const kopieerWerkbladBlok = async () => {
    if (!sectie) return;
    const blok = sectieNaarWerkbladBlok(sectie);
    try {
      await navigator.clipboard?.writeText(JSON.stringify(blok, null, 2));
    } catch {
      /* без буфера обміну все одно показуємо підтвердження */
    }
    setWerkbladGekopieerd(true);
    setTimeout(() => setWerkbladGekopieerd(false), 2400);
  };

  const videoBron = sectie?.achtergrondVideo
    ? (typeof sectie.achtergrondVideo === 'string' ? sectie.achtergrondVideo : sectie.achtergrondVideo.src)
    : '';

  return (
    <aside className='sb-inspecteur' aria-label={uk ? 'Детальний інспектор' : 'Gedetailleerde inspecteur'}>
      <header className='sb-insp-kop'>
        <div>
          <strong>
            {element
              ? (element.naam || SOORT_LABELS[element.soort]?.[taal] || element.soort)
              : sectie?.naam}
          </strong>
          <small>
            {' · '}
            {apparaat === 'computer'
              ? (uk ? 'Комп’ютер' : 'Computer')
              : apparaat === 'tablet'
                ? (uk ? 'Планшет' : 'Tablet')
                : (uk ? 'Телефон' : 'Telefoon')}
          </small>
        </div>
        {onSluiten && (
          <button type='button' className='sb-icon-btn' aria-label={uk ? 'Закрити' : 'Sluiten'} onClick={onSluiten}><X size={16} /></button>
        )}
      </header>

      <div className='sb-insp-tabs'>
        <button type='button' className={tab === 'maket' ? 'is-actief' : ''} onClick={() => setTab('maket')}><Layers size={14} /> {uk ? 'Макет' : 'Indeling'}</button>
        <button type='button' className={tab === 'ontwerp' ? 'is-actief' : ''} onClick={() => setTab('ontwerp')}><Paintbrush size={14} /> {uk ? 'Дизайн' : 'Vormgeving'}</button>
        <button type='button' className={tab === 'staten' ? 'is-actief' : ''} onClick={() => setTab('staten')}><Pointer size={14} /> {uk ? 'Стани' : 'Interactie'}</button>
        <button type='button' className={tab === 'apparaten' ? 'is-actief' : ''} onClick={() => setTab('apparaten')}><Monitor size={14} /> {uk ? 'Екрани' : 'Apparaten'}</button>
      </div>

      <div className='sb-insp-inhoud'>
        {tab === 'maket' && sectie && !element && (
          <div className='sb-insp-veldengroep'>
            <label>{uk ? 'Назва розділу' : 'Sectienaam'}
              <input value={sectie.naam} onChange={(e) => onUpdateSectie({ naam: e.target.value })} />
            </label>
            <label>{uk ? 'Режим розміщення' : 'Indelingsmodus'}
              <select value={sectie.indeling} onChange={(e) => onUpdateSectie({ indeling: e.target.value as SiteSectie['indeling'] })}>
                <option value='kolom'>{uk ? 'Колонка (вертикально)' : 'Kolom'}</option>
                <option value='rij'>{uk ? 'Рядок (горизонтально)' : 'Rij'}</option>
                <option value='raster'>{uk ? 'Сітка' : 'Rooster'}</option>
                <option value='vrij'>{uk ? 'Вільне полотно (перетягування X/Y)' : 'Vrij canvas (X/Y)'}</option>
              </select>
            </label>
            {sectie.indeling === 'raster' && (
              <label>{uk ? 'Кількість колонок' : 'Aantal kolommen'}
                <input type='number' min={1} max={12} value={sectie.kolommen ?? 3} onChange={(e) => onUpdateSectie({ kolommen: Math.max(1, Math.min(12, Number(e.target.value) || 3)) })} />
              </label>
            )}
            <div className='sb-insp-grid2'>
              <label>{uk ? 'Макс. ширина (пкс)' : 'Max. breedte (px)'}
                <input type='number' min={320} max={1920} value={sectie.maxBreedtePx} onChange={(e) => onUpdateSectie({ maxBreedtePx: Number(e.target.value) || 1140 })} />
              </label>
              <label>{uk ? 'Мін. висота (пкс)' : 'Min. hoogte (px)'}
                <input type='number' min={60} max={1600} value={sectie.minHoogtePx} onChange={(e) => onUpdateSectie({ minHoogtePx: Number(e.target.value) || 120 })} />
              </label>
            </div>
            <div className='sb-insp-grid2'>
              <label>{uk ? 'Відступ по вертикалі (пкс)' : 'Binnenruimte Y (px)'}
                <input type='number' min={0} max={240} value={sectie.paddingY} onChange={(e) => onUpdateSectie({ paddingY: Math.max(0, Number(e.target.value) || 0) })} />
              </label>
              <label>{uk ? 'Відступ по горизонталі (пкс)' : 'Binnenruimte X (px)'}
                <input type='number' min={0} max={240} value={sectie.paddingX} onChange={(e) => onUpdateSectie({ paddingX: Math.max(0, Number(e.target.value) || 0) })} />
              </label>
            </div>
            <label>{uk ? 'Проміжок між елементами (пкс)' : 'Tussenruimte (px)'}
              <input type='number' min={0} max={120} value={sectie.gapPx} onChange={(e) => onUpdateSectie({ gapPx: Math.max(0, Number(e.target.value) || 0) })} />
            </label>
            <label className='sb-check'>
              <input type='checkbox' checked={Boolean(sectie.isMaster || sectie.isGlobaal)} onChange={(e) => onUpdateSectie({ isMaster: e.target.checked, isGlobaal: e.target.checked })} />
              <span>{uk ? 'Наскрізний блок (спільний для сторінок)' : 'Globaal blok (overal op de site)'}</span>
            </label>
          </div>
        )}

        {tab === 'maket' && element && stijl && rooster && (
          <div className='sb-insp-veldengroep'>
            <strong className='sb-insp-subkop'>{uk ? 'Сітка і порядок' : 'Rooster & volgorde'}</strong>
            <div className='sb-insp-grid2'>
              <label>{uk ? 'Стовпець сітки' : 'Kolomstart'}
                <input
                  type='number'
                  min={1}
                  max={12}
                  value={rooster.kolomStart ?? 1}
                  onChange={(e) => zetRooster({ kolomStart: Math.max(1, Math.min(12, Number(e.target.value) || 1)) })}
                />
              </label>
              <label>{uk ? 'Ширина в клітинках' : 'Kolombreedte'}
                <input
                  type='number'
                  min={1}
                  max={12}
                  value={rooster.kolomSpan ?? 1}
                  onChange={(e) => zetRooster({ kolomSpan: Math.max(1, Math.min(12, Number(e.target.value) || 1)) })}
                />
              </label>
            </div>
            <div className='sb-insp-grid2'>
              <label>{uk ? 'Рядок сітки' : 'Rijstart'}
                <input
                  type='number'
                  min={1}
                  max={60}
                  value={rooster.rijStart ?? 1}
                  onChange={(e) => zetRooster({ rijStart: Math.max(1, Math.min(60, Number(e.target.value) || 1)) })}
                />
              </label>
              <label>{uk ? 'Висота в рядках' : 'Rijhoogte'}
                <input
                  type='number'
                  min={1}
                  max={24}
                  value={rooster.rijSpan ?? 1}
                  onChange={(e) => zetRooster({ rijSpan: Math.max(1, Math.min(24, Number(e.target.value) || 1)) })}
                />
              </label>
            </div>
            <label>{uk ? `Порядок виводу (${apparaat})` : `Volgorde op ${apparaat}`}
              <input
                type='number'
                min={-12}
                max={120}
                value={rooster.volgorde ?? 0}
                onChange={(e) => zetRooster({ volgorde: Number(e.target.value) || 0 })}
              />
            </label>

            <strong className='sb-insp-subkop'>{uk ? 'Розміри (Ш / В / Мін / Макс)' : 'Afmetingen (B / H / Min / Max)'}</strong>
            <div className='sb-insp-grid2'>
              <label>{uk ? 'Ширина W (px)' : 'Breedte W (px)'}
                <input
                  type='number'
                  min={16}
                  max={2000}
                  value={stijl.w ?? rooster.vasteBreedtePx ?? ''}
                  placeholder='auto'
                  onChange={(e) => {
                    const v = e.target.value ? Math.max(16, Number(e.target.value)) : undefined;
                    zetStijl({ w: v });
                    zetRooster({ vasteBreedtePx: v });
                  }}
                />
              </label>
              <label>{uk ? 'Мін. висота H (px)' : 'Min. hoogte H (px)'}
                <input
                  type='number'
                  min={20}
                  max={1600}
                  value={stijl.minHoogte ?? 44}
                  onChange={(e) => zetStijl({ minHoogte: Math.max(20, Number(e.target.value) || 44) })}
                />
              </label>
            </div>
            <div className='sb-insp-grid2'>
              <label>{uk ? 'Мін. ширина (px)' : 'Min. breedte (px)'}
                <input
                  type='number'
                  min={0}
                  max={1600}
                  value={stijl.minBreedtePx ?? 0}
                  onChange={(e) => zetStijl({ minBreedtePx: Math.max(0, Number(e.target.value) || 0) })}
                />
              </label>
              <label>{uk ? 'Макс. ширина (px)' : 'Max. breedte (px)'}
                <input
                  type='number'
                  min={0}
                  max={2400}
                  value={stijl.maxBreedtePx ?? ''}
                  placeholder='100%'
                  onChange={(e) => zetStijl({ maxBreedtePx: e.target.value ? Math.max(16, Number(e.target.value)) : undefined })}
                />
              </label>
            </div>
            <label>{uk ? 'CSS-ширина (auto / 100% / 320px)' : 'Breedte (auto / 100% / px)'}
              <input value={stijl.breedte ?? ''} placeholder='auto' onChange={(e) => zetStijl({ breedte: e.target.value || undefined })} />
            </label>

            <strong className='sb-insp-subkop'>{uk ? 'Внутрішні та зовнішні відступи' : 'Binnen- en buitenruimte'}</strong>
            <div className='sb-insp-grid2'>
              <label>{uk ? 'Внутр. відступ (пкс)' : 'Binnenruimte (px)'}
                <input type='number' min={0} max={160} value={stijl.paddingPx ?? 0} onChange={(e) => zetStijl({ paddingPx: Math.max(0, Number(e.target.value) || 0) })} />
              </label>
              <label>{uk ? 'Проміжок (пкс)' : 'Tussenruimte (px)'}
                <input type='number' min={0} max={120} value={stijl.gapPx ?? 12} onChange={(e) => zetStijl({ gapPx: Math.max(0, Number(e.target.value) || 0) })} />
              </label>
            </div>
            <div className='sb-insp-grid2'>
              <label>{uk ? 'Зовнішній зверху (пкс)' : 'Buitenruimte boven (px)'}
                <input type='number' min={0} max={160} value={stijl.marginBovenPx ?? 0} onChange={(e) => zetStijl({ marginBovenPx: Math.max(0, Number(e.target.value) || 0) })} />
              </label>
              <label>{uk ? 'Зовнішній знизу (пкс)' : 'Buitenruimte onder (px)'}
                <input type='number' min={0} max={160} value={stijl.marginOnderPx ?? 0} onChange={(e) => zetStijl({ marginOnderPx: Math.max(0, Number(e.target.value) || 0) })} />
              </label>
            </div>

            <strong className='sb-insp-subkop'>{uk ? 'Трансформація, шар і фіксація' : 'Rotatie, laag & vastzetten'}</strong>
            <div className='sb-insp-grid2'>
              <label>{uk ? 'Поворот (°)' : 'Rotatie (°)'}
                <input
                  type='number'
                  min={-180}
                  max={180}
                  value={stijl.rotatie ?? rooster.rotatieGraden ?? 0}
                  onChange={(e) => {
                    const g = Math.max(-180, Math.min(180, Number(e.target.value) || 0));
                    zetStijl({ rotatie: g });
                    zetRooster({ rotatieGraden: g });
                  }}
                />
              </label>
              <label>{uk ? 'Шар (порядок накладання)' : 'Laagvolgorde'}
                <input
                  type='number'
                  min={0}
                  max={999}
                  value={stijl.z ?? rooster.zIndex ?? 1}
                  onChange={(e) => {
                    const z = Math.max(0, Math.min(999, Number(e.target.value) || 0));
                    zetStijl({ z });
                    zetRooster({ zIndex: z });
                  }}
                />
              </label>
            </div>
            <label>{uk ? 'Фіксовано при прокрутці' : 'Vastgezet bij scrollen'}
              <select
                value={stijl.vastgezet === 'boven' ? 'boven' : stijl.vastgezet === 'onder' ? 'onder' : 'geen'}
                onChange={(e) => {
                  const val = e.target.value;
                  zetStijl({ vastgezet: val === 'boven' || val === 'onder' ? val : false });
                }}
              >
                <option value='geen'>{uk ? 'Звичайне положення' : 'Normaal'}</option>
                <option value='boven'>{uk ? 'Фіксовано згори' : 'Vastgezet boven'}</option>
                <option value='onder'>{uk ? 'Фіксовано знизу' : 'Vastgezet onder'}</option>
              </select>
            </label>

            {sectie?.indeling === 'vrij' && (
              <div className='sb-insp-grid2'>
                <label>X (px)<input type='number' value={stijl.x ?? 24} onChange={(e) => zetStijl({ x: Number(e.target.value) || 0 })} /></label>
                <label>Y (px)<input type='number' value={stijl.y ?? 24} onChange={(e) => zetStijl({ y: Number(e.target.value) || 0 })} /></label>
              </div>
            )}
          </div>
        )}

        {tab === 'ontwerp' && element && stijl && (
          <div className='sb-insp-veldengroep'>
            {element.soort === 'knop' && (() => {
              const actiefKnop = element.stijl.knopStaten?.[knopStaat] ?? bouwStandaardKnopStaat(thema, stijl);
              return (
                <div className='sb-insp-knop-bouwer'>
                  <strong>{uk ? 'Конструктор кнопки (4 стани × 6 секцій)' : 'Knopontwerper (4 staten × 6 blokken)'}</strong>
                  <div className='sb-insp-knop-staten'>
                    {KNOP_STATEN.map((st) => (
                      <button
                        key={st}
                        type='button'
                        className={knopStaat === st ? 'is-actief' : ''}
                        onClick={() => setKnopStaat(st)}
                      >
                        {KNOP_STAAT_LABELS[st][taal]}
                      </button>
                    ))}
                  </div>

                  <details open className='sb-insp-accordeon'>
                    <summary>{uk ? '1. Заповнення' : '1. Vulling'}</summary>
                    <div className='sb-insp-veldengroep'>
                      <div className='sb-insp-grid2'>
                        <label>{uk ? 'Колір тла' : 'Achtergrond'}
                          <input type='color' value={veiligeHex(actiefKnop.vulling.achtergrond, thema.primair)} onChange={(e) => zetKnopStaat(knopStaat, (c) => ({ ...c, vulling: { ...c.vulling, achtergrond: e.target.value } }))} />
                        </label>
                        <label>{uk ? 'Колір тексту' : 'Tekstkleur'}
                          <input type='color' value={veiligeHex(actiefKnop.vulling.tekstKleur, '#ffffff')} onChange={(e) => zetKnopStaat(knopStaat, (c) => ({ ...c, vulling: { ...c.vulling, tekstKleur: e.target.value } }))} />
                        </label>
                      </div>
                      <label>{uk ? 'Градієнт' : 'Kleurverloop'}
                        <input value={actiefKnop.vulling.verloop ?? ''} placeholder='linear-gradient(...)' onChange={(e) => zetKnopStaat(knopStaat, (c) => ({ ...c, vulling: { ...c.vulling, verloop: e.target.value || undefined } }))} />
                      </label>
                    </div>
                  </details>

                  <details className='sb-insp-accordeon'>
                    <summary>{uk ? '2. Контури' : '2. Rand'}</summary>
                    <div className='sb-insp-grid3'>
                      <label>{uk ? 'Колір' : 'Kleur'}
                        <input type='color' value={veiligeHex(actiefKnop.rand.kleur, thema.primair)} onChange={(e) => zetKnopStaat(knopStaat, (c) => ({ ...c, rand: { ...c.rand, kleur: e.target.value } }))} />
                      </label>
                      <label>{uk ? 'Товщина' : 'Dikte'}
                        <input type='number' min={0} max={12} value={actiefKnop.rand.diktePx} onChange={(e) => zetKnopStaat(knopStaat, (c) => ({ ...c, rand: { ...c.rand, diktePx: Math.max(0, Number(e.target.value) || 0) } }))} />
                      </label>
                      <label>{uk ? 'Стиль' : 'Stijl'}
                        <select value={actiefKnop.rand.stijl} onChange={(e) => zetKnopStaat(knopStaat, (c) => ({ ...c, rand: { ...c.rand, stijl: e.target.value as 'solid' | 'dashed' | 'none' } }))}>
                          <option value='solid'>{uk ? 'Суцільна' : 'Doorlopend'}</option>
                          <option value='dashed'>{uk ? 'Штрихова' : 'Gestreept'}</option>
                          <option value='none'>{uk ? 'Немає' : 'Geen'}</option>
                        </select>
                      </label>
                    </div>
                  </details>

                  <details className='sb-insp-accordeon'>
                    <summary>{uk ? '3. Кути' : '3. Hoeken'}</summary>
                    <label>{uk ? 'Заокруглення кутів (px)' : 'Hoekstraal (px)'}
                      <input type='number' min={0} max={999} value={actiefKnop.hoeken.straalPx} onChange={(e) => zetKnopStaat(knopStaat, (c) => ({ ...c, hoeken: { straalPx: Math.max(0, Number(e.target.value) || 0) } }))} />
                    </label>
                  </details>

                  <details className='sb-insp-accordeon'>
                    <summary>{uk ? '4. Тінь' : '4. Schaduw'}</summary>
                    <label>{uk ? 'Інтенсивність тіні' : 'Schaduwsterkte'}
                      <select value={actiefKnop.schaduw.soort} onChange={(e) => zetKnopStaat(knopStaat, (c) => ({ ...c, schaduw: { ...c.schaduw, soort: e.target.value as 'geen' | 'zacht' | 'sterk' } }))}>
                        <option value='geen'>{uk ? 'Без тіні' : 'Geen'}</option>
                        <option value='zacht'>{uk ? 'М’яка тінь' : 'Zacht'}</option>
                        <option value='sterk'>{uk ? 'Виразна тінь' : 'Sterk'}</option>
                      </select>
                    </label>
                  </details>

                  <details className='sb-insp-accordeon'>
                    <summary>{uk ? '5. Відступи кнопки' : '5. Knopafstand'}</summary>
                    <div className='sb-insp-grid2'>
                      <label>{uk ? 'Горизонтальний відступ (пкс)' : 'Horizontale ruimte (px)'}
                        <input type='number' min={4} max={80} value={actiefKnop.afstand.paddingX} onChange={(e) => zetKnopStaat(knopStaat, (c) => ({ ...c, afstand: { ...c.afstand, paddingX: Math.max(4, Number(e.target.value) || 12) } }))} />
                      </label>
                      <label>{uk ? 'Вертикальний відступ (пкс)' : 'Verticale ruimte (px)'}
                        <input type='number' min={4} max={48} value={actiefKnop.afstand.paddingY} onChange={(e) => zetKnopStaat(knopStaat, (c) => ({ ...c, afstand: { ...c.afstand, paddingY: Math.max(4, Number(e.target.value) || 8) } }))} />
                      </label>
                      <label>{uk ? 'Проміжок (пкс)' : 'Tussenruimte (px)'}
                        <input type='number' min={0} max={32} value={actiefKnop.afstand.gapPx} onChange={(e) => zetKnopStaat(knopStaat, (c) => ({ ...c, afstand: { ...c.afstand, gapPx: Math.max(0, Number(e.target.value) || 0) } }))} />
                      </label>
                      <label>{uk ? 'Мін. висота (пкс)' : 'Min. hoogte (px)'}
                        <input type='number' min={36} max={96} value={actiefKnop.afstand.minHoogtePx} onChange={(e) => zetKnopStaat(knopStaat, (c) => ({ ...c, afstand: { ...c.afstand, minHoogtePx: Math.max(36, Number(e.target.value) || 44) } }))} />
                      </label>
                    </div>
                  </details>

                  <details className='sb-insp-accordeon'>
                    <summary>{uk ? '6. Макет (Текст / Значок)' : '6. Indeling (Tekst / Icoon)'}</summary>
                    <select value={actiefKnop.indeling} onChange={(e) => zetKnopStaat(knopStaat, (c) => ({ ...c, indeling: e.target.value as KnopIndelingModus }))}>
                      {KNOP_INDELINGEN.map((m) => (
                        <option key={m} value={m}>{KNOP_INDELING_LABELS[m][taal]}</option>
                      ))}
                    </select>
                  </details>
                </div>
              );
            })()}

            {element.soort === 'afbeelding' && (() => {
              const focusPunt = element.focalPoint ?? stijl.maskerFocus ?? { x: 50, y: 50 };
              const thumbSrc = veiligeAfbeeldingSrc(element.src)
                || (element.mediaId
                  ? bouwVitrineMediaProxyUrl(element.mediaId, { w: 160, h: 160, focusX: focusPunt.x, focusY: focusPunt.y })
                  : '');
              return (
                <div className='sb-insp-masker-blok'>
                  <strong>{uk ? `Маска зображення (${AFBEELDING_MASKERS.length} форм)` : `Afbeeldingsmasker (${AFBEELDING_MASKERS.length} vormen)`}</strong>
                  <label>{uk ? 'Режим кадрування' : 'Uitsnedemodus'}
                    <select
                      value={stijl.afbeeldingModus ?? 'cover'}
                      onChange={(e) => zetStijl({ afbeeldingModus: e.target.value as ElementStijl['afbeeldingModus'] })}
                    >
                      <option value='cover'>{uk ? 'Заповнити кадр' : 'Vullen'}</option>
                      <option value='contain'>{uk ? 'Умістити повністю' : 'Passend'}</option>
                      <option value='none'>{uk ? 'Пропорційно' : 'Proportioneel'}</option>
                    </select>
                  </label>

                  <div className='sb-insp-grid2'>
                    <label>{uk ? 'Точка фокусу X (%)' : 'Focuspunt X (%)'}
                      <input
                        type='number'
                        min={0}
                        max={100}
                        value={focusPunt.x}
                        onChange={(e) => {
                          const volgende = { x: Math.max(0, Math.min(100, Number(e.target.value) || 0)), y: focusPunt.y };
                          zetStijl({ maskerFocus: volgende });
                          onUpdateElement({ focalPoint: volgende });
                        }}
                      />
                    </label>
                    <label>{uk ? 'Точка фокусу Y (%)' : 'Focuspunt Y (%)'}
                      <input
                        type='number'
                        min={0}
                        max={100}
                        value={focusPunt.y}
                        onChange={(e) => {
                          const volgende = { x: focusPunt.x, y: Math.max(0, Math.min(100, Number(e.target.value) || 0)) };
                          zetStijl({ maskerFocus: volgende });
                          onUpdateElement({ focalPoint: volgende });
                        }}
                      />
                    </label>
                  </div>

                  <label className='sb-check'>
                    <input
                      type='checkbox'
                      checked={Boolean(element.lcpPrioriteit)}
                      onChange={(e) => onUpdateElement({ lcpPrioriteit: e.target.checked })}
                    />
                    <span>{uk ? 'Пріоритетне завантаження головного фото' : 'Prioriteit bij laden van hoofdfoto'}</span>
                  </label>

                  <div className='sb-insp-masker-rooster' role='radiogroup' aria-label={uk ? '45 фігурних масок фото' : '45 fotomaskers'}>
                    <button
                      type='button'
                      className={!stijl.maskerId ? 'is-actief' : ''}
                      title={uk ? 'Без маски (прямокутник)' : 'Geen masker'}
                      aria-label={uk ? 'Без маски' : 'Geen masker'}
                      onClick={() => zetStijl({ maskerId: undefined })}
                    >
                      {thumbSrc ? (
                        <img src={thumbSrc} alt='' className='sb-insp-masker-thumb' />
                      ) : (
                        <span>×</span>
                      )}
                    </button>
                    {AFBEELDING_MASKERS.map((m) => {
                      const clipTileId = `sb-insp-clip-${inspClipPrefix}-${m.id}`;
                      return (
                        <button
                          key={m.id}
                          type='button'
                          className={stijl.maskerId === m.id ? 'is-actief' : ''}
                          title={m.naam[taal]}
                          aria-label={m.naam[taal]}
                          onClick={() => zetStijl({ maskerId: m.id })}
                        >
                          <svg viewBox='0 0 64 64' width='40' height='40' aria-hidden='true' className='sb-insp-masker-svg'>
                            <defs>
                              <clipPath id={clipTileId} clipPathUnits='objectBoundingBox'>
                                <path d={maakNormalizedClipPathD(m.pathD)} />
                              </clipPath>
                            </defs>
                            {thumbSrc ? (
                              <image
                                href={thumbSrc}
                                x='0'
                                y='0'
                                width='64'
                                height='64'
                                preserveAspectRatio='xMidYMid slice'
                                clipPath={`url(#${clipTileId})`}
                              />
                            ) : (
                              <rect
                                x='0'
                                y='0'
                                width='64'
                                height='64'
                                fill='currentColor'
                                opacity='0.82'
                                clipPath={`url(#${clipTileId})`}
                              />
                            )}
                          </svg>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })()}

            {(element.soort === 'kop' || element.soort === 'tekst') && (
              <>
                <div className='sb-insp-grid2'>
                  <label>{uk ? 'Токен типографіки' : 'Typografietoken'}
                    <select
                      value={stijl.typografieToken ?? ''}
                      onChange={(e) => zetStijl({ typografieToken: (e.target.value || undefined) as TypografieTokenId | undefined })}
                    >
                      <option value=''>{uk ? 'Автоматично' : 'Automatisch'}</option>
                      {TYPOGRAFIE_TOKENS_VOLGORDE.map((tid) => (
                        <option key={tid} value={tid}>{tid.toUpperCase()}</option>
                      ))}
                    </select>
                  </label>
                  <label>{uk ? 'Регістр' : 'Teksttransformatie'}
                    <select
                      value={stijl.tekstTransform ?? 'none'}
                      onChange={(e) => zetStijl({ tekstTransform: e.target.value as TekstTransformSoort, handmatigeTypografieOverride: true })}
                    >
                      <option value='none'>{uk ? 'Звичайний' : 'Normaal'}</option>
                      <option value='uppercase'>{uk ? 'ВЕЛИКІ' : 'HOOFDLETTERS'}</option>
                      <option value='lowercase'>{uk ? 'малі' : 'kleine letters'}</option>
                      <option value='capitalize'>{uk ? 'З Великої' : 'Beginhoofdletter'}</option>
                    </select>
                  </label>
                </div>
                <div className='sb-insp-grid2'>
                  <label>{uk ? 'Міжлітерний (px)' : 'Letterafstand (px)'}
                    <input
                      type='number'
                      min={-4}
                      max={16}
                      step={0.2}
                      value={stijl.letterAfstandPx ?? 0}
                      onChange={(e) => zetStijl({ letterAfstandPx: Number(e.target.value) || 0, handmatigeTypografieOverride: true })}
                    />
                  </label>
                  <label>{uk ? 'Напрямок письма' : 'Schrijfrichting'}
                    <select
                      value={stijl.schriftRichting ?? 'auto'}
                      onChange={(e) => zetStijl({ schriftRichting: e.target.value as 'ltr' | 'rtl' | 'auto' })}
                    >
                      <option value='auto'>{uk ? 'Автоматично' : 'Automatisch'}</option>
                      <option value='ltr'>{uk ? 'Зліва направо' : 'Links naar rechts'}</option>
                      <option value='rtl'>{uk ? 'Справа наліво' : 'Rechts naar links'}</option>
                    </select>
                  </label>
                </div>
                <label className='sb-check'>
                  <input
                    type='checkbox'
                    checked={Boolean(stijl.handmatigeTypografieOverride)}
                    onChange={(e) => zetStijl({ handmatigeTypografieOverride: e.target.checked })}
                  />
                  <span>{uk ? 'Захистити від каскаду (ручна правка)' : 'Handmatige override behouden bij cascade'}</span>
                </label>
              </>
            )}

            <div className='sb-insp-grid2'>
              <label>{uk ? 'Товщина рамки (px)' : 'Randdikte (px)'}
                <input type='number' min={0} max={12} value={stijl.randDiktePx ?? 0} onChange={(e) => zetStijl({ randDiktePx: Math.max(0, Number(e.target.value) || 0) })} />
              </label>
              <label>{uk ? 'Заокруглення (px)' : 'Hoekstraal (px)'}
                <input type='number' min={0} max={999} value={stijl.straalPx ?? 0} onChange={(e) => zetStijl({ straalPx: Math.max(0, Number(e.target.value) || 0) })} />
              </label>
            </div>
            <label>{uk ? 'Колір рамки' : 'Randkleur'}
              <input type='color' value={veiligeHex(stijl.randKleur, thema.rand)} onChange={(e) => zetStijl({ randKleur: e.target.value })} />
            </label>
            <div className='sb-insp-grid2'>
              <label>{uk ? 'Тінь' : 'Schaduw'}
                <select value={stijl.schaduw ?? 'geen'} onChange={(e) => zetStijl({ schaduw: e.target.value as ElementStijl['schaduw'] })}>
                  <option value='geen'>{uk ? 'Без тіні' : 'Geen'}</option>
                  <option value='zacht'>{uk ? 'М’яка тінь' : 'Zacht'}</option>
                  <option value='sterk'>{uk ? 'Глибока тінь' : 'Sterk'}</option>
                </select>
              </label>
              <label>{uk ? 'Розмиття тла (px)' : 'Achtergrond-blur (px)'}
                <input type='number' min={0} max={32} value={stijl.achtergrondBlurPx ?? 0} onChange={(e) => zetStijl({ achtergrondBlurPx: Math.max(0, Number(e.target.value) || 0) })} />
              </label>
            </div>
            <label>{uk ? 'Прозорість (0.2 – 1.0)' : 'Doorzichtigheid (0.2 – 1.0)'}
              <input type='range' min={0.2} max={1} step={0.05} value={stijl.doorzichtigheid ?? 1} onChange={(e) => zetStijl({ doorzichtigheid: Number(e.target.value) })} />
            </label>
          </div>
        )}

        {tab === 'ontwerp' && sectie && !element && (
          <div className='sb-insp-veldengroep'>
            <label>{uk ? 'Колір тла секції' : 'Achtergrondkleur'}
              <input type='color' value={veiligeHex(sectie.achtergrond, thema.achtergrond)} onChange={(e) => onUpdateSectie({ achtergrond: e.target.value })} />
            </label>
            <label>{uk ? 'Градієнт (необов’язково)' : 'Kleurverloop (optioneel)'}
              <input value={sectie.verloop ?? ''} placeholder='linear-gradient(135deg, #0f766e, #115e59)' onChange={(e) => onUpdateSectie({ verloop: e.target.value || undefined })} />
            </label>
            <label>{uk ? 'Фонове відео (https:// .mp4/.webm)' : 'Achtergrondvideo (https://)'}
              <input
                value={videoBron}
                placeholder='https://…'
                onChange={(e) => onUpdateSectie({ achtergrondVideo: e.target.value.trim() || undefined })}
              />
            </label>
            {(() => {
              const verdelerOnder: SectieVerdeler = typeof sectie.verdelerOnder === 'object' && sectie.verdelerOnder
                ? sectie.verdelerOnder
                : { soort: sectie.verdelerOnder ? 'golf' : 'geen', kleur: thema.achtergrond, hoogtePx: 44 };
              const verdelerBoven: SectieVerdeler = sectie.verdelerBoven ?? { soort: 'geen', kleur: thema.achtergrond, hoogtePx: 44 };
              const anim: AnimatieInstelling = normaliseerAnimatie(sectie.animatie);
              return (
                <>
                  <label>{uk ? 'Верхній SVG-роздільник' : 'Bovenste SVG-verdeler'}
                    <select
                      value={verdelerBoven.soort}
                      onChange={(e) => {
                        const soort = e.target.value as VerdelerSoort;
                        onUpdateSectie({ verdelerBoven: soort === 'geen' ? undefined : { ...verdelerBoven, soort } });
                      }}
                    >
                      {VERDELER_OPTIES.map((o) => <option key={o.waarde} value={o.waarde}>{uk ? o.uk : o.nl}</option>)}
                    </select>
                  </label>
                  <label>{uk ? 'Нижній SVG-роздільник' : 'Onderste SVG-verdeler'}
                    <select
                      value={verdelerOnder.soort}
                      onChange={(e) => {
                        const soort = e.target.value as VerdelerSoort;
                        onUpdateSectie({ verdelerOnder: soort === 'geen' ? undefined : { ...verdelerOnder, soort } });
                      }}
                    >
                      {VERDELER_OPTIES.map((o) => <option key={o.waarde} value={o.waarde}>{uk ? o.uk : o.nl}</option>)}
                    </select>
                  </label>
                  {verdelerOnder.soort !== 'geen' && (
                    <div className='sb-insp-grid2'>
                      <label>{uk ? 'Колір хвилі' : 'Verdelerkleur'}
                        <input type='color' value={veiligeHex(verdelerOnder.kleur, thema.achtergrond)} onChange={(e) => onUpdateSectie({ verdelerOnder: { ...verdelerOnder, kleur: e.target.value } })} />
                      </label>
                      <label>{uk ? 'Висота (px)' : 'Hoogte (px)'}
                        <input type='number' min={16} max={180} value={verdelerOnder.hoogtePx} onChange={(e) => onUpdateSectie({ verdelerOnder: { ...verdelerOnder, hoogtePx: Math.max(16, Math.min(180, Number(e.target.value) || 44)) } })} />
                      </label>
                    </div>
                  )}
                  <label>{uk ? 'Анімація появи секції (22 пресети)' : 'Sectie-animatie (22 presets)'}
                    <select
                      value={anim.soort}
                      onChange={(e) => {
                        const soort = e.target.value as AnimatieSoort;
                        onUpdateSectie({ animatie: soort === 'geen' && !anim.scrollEffect ? undefined : { ...anim, soort } });
                      }}
                    >
                      <option value='geen'>{uk ? 'Без анімації' : 'Geen animatie'}</option>
                      {ANIMATIE_UITGEBREID_PRESETS.map((o) => (
                        <option key={o.id} value={o.id}>{o.naam[taal]}</option>
                      ))}
                    </select>
                  </label>
                </>
              );
            })()}
          </div>
        )}

        {tab === 'staten' && element && (
          <div className='sb-insp-veldengroep'>
            <label>{uk ? 'Колір тла при наведенні' : 'Achtergrond bij aanwijzen'}
              <input type='color' value={veiligeHex(element.stijl.hoverAchtergrond, thema.secundair)} onChange={(e) => onUpdateElement({ stijlPatch: { hoverAchtergrond: e.target.value } })} />
            </label>
            <label>{uk ? 'Колір тексту при наведенні' : 'Tekstkleur bij aanwijzen'}
              <input type='color' value={veiligeHex(element.stijl.hoverTekstKleur, '#ffffff')} onChange={(e) => onUpdateElement({ stijlPatch: { hoverTekstKleur: e.target.value } })} />
            </label>
            <label>{uk ? 'Анімація появи (22 ефекти)' : 'Elementanimatie (22 effecten)'}
              <select
                value={element.animatie?.soort ?? 'geen'}
                onChange={(e) => {
                  const soort = e.target.value as AnimatieSoort;
                  const base = normaliseerAnimatie(element.animatie);
                  onUpdateElement({ animatie: soort === 'geen' && !base.scrollEffect ? undefined : { ...base, soort } });
                }}
              >
                <option value='geen'>{uk ? 'Без анімації' : 'Geen animatie'}</option>
                {ANIMATIE_UITGEBREID_PRESETS.map((o) => (
                  <option key={o.id} value={o.id}>{o.naam[taal]}</option>
                ))}
              </select>
            </label>
            <label>{uk ? 'Ефект при прокрутці' : 'Scrolleffect'}
              <select
                value={element.animatie?.scrollEffect?.soort ?? 'geen'}
                onChange={(e) => {
                  const sSoort = e.target.value as ScrollEffectSoort;
                  const base = normaliseerAnimatie(element.animatie);
                  const nextScroll = normaliseerScrollEffect({ ...base.scrollEffect, soort: sSoort });
                  onUpdateElement({
                    animatie: {
                      ...base,
                      trigger: sSoort === 'geen' ? base.trigger : 'scroll',
                      scrollEffect: nextScroll,
                    },
                  });
                }}
              >
                {SCROLL_EFFECT_PRESETS.map((sc) => (
                  <option key={sc.id} value={sc.id}>{sc.naam[taal]}</option>
                ))}
              </select>
            </label>

            {element.soort === 'afbeelding' && (
              <>
                <label>{uk ? 'Адреса зображення (https:// або /)' : 'Afbeeldings-URL'}
                  <input value={element.src ?? ''} placeholder='https://…' onChange={(e) => onUpdateElement({ src: e.target.value })} />
                </label>
                <label>{uk ? 'Опис зображення (alt)' : 'Alt-tekst'}
                  <input value={element.alt ?? ''} onChange={(e) => onUpdateElement({ alt: e.target.value })} />
                </label>
              </>
            )}
            {(element.soort === 'video' || element.soort === 'audio') && (
              <label>{uk ? 'Джерело медіа (https://)' : 'Mediabron (https://)'}
                <input value={element.src ?? ''} placeholder='https://…' onChange={(e) => onUpdateElement({ src: e.target.value })} />
              </label>
            )}
            {element.soort === 'lottie' && (
              <label>{uk ? 'Дані векторної анімації Lottie JSON' : 'Lottie-JSON-animatiegegevens'}
                <textarea
                  rows={5}
                  value={element.lottieJson ?? element.src ?? ''}
                  placeholder='{"v":"5.7.4","fr":30,"ip":0,"op":60,...}'
                  onChange={(e) => onUpdateElement({ lottieJson: e.target.value, src: e.target.value })}
                />
              </label>
            )}
            {element.soort === 'kaart-osm' && (
              <label>{uk ? 'Координати (lat, lon · zoom · Назва)' : 'Coördinaten (lat, lon · zoom · Naam)'}
                <input value={element.subtekst ?? ''} placeholder='52.3676, 4.9041 · 13 · Amsterdam' onChange={(e) => onUpdateElement({ subtekst: e.target.value })} />
              </label>
            )}
            {element.soort === 'formulier' && (
              <label>{uk ? 'Прив’язана форма (Form v4)' : 'Gekoppeld formulier (Form v4)'}
                <select
                  value={element.formulierId ?? ''}
                  onChange={(e) => onUpdateElement({ formulierId: e.target.value || undefined })}
                >
                  <option value=''>{uk ? 'Базова контактна форма' : 'Standaard contactformulier'}</option>
                  {(formulieren ?? []).map((f) => (
                    <option key={f.id} value={f.id}>{f.titel}</option>
                  ))}
                </select>
              </label>
            )}
            {element.soort === 'repeater' && (() => {
              const binding: CmsRepeaterBinding = element.cmsBinding ?? {
                id: `rep-${element.id}`,
                collectieSleutel: cmsCollecties?.[0]?.sleutel ?? 'catalogus',
                indeling: 'kaarten',
                kolommen: 3,
                limiet: 12,
                alleenGepubliceerd: true,
                veldMapping: { titelVeld: 'titel', subtekstVeld: 'omschrijving' },
              };
              const wijzigBinding = (patch: Partial<CmsRepeaterBinding>) => onUpdateElement({ cmsBinding: { ...binding, ...patch } });
              return (
                <>
                  <label>{uk ? 'CMS-колекція' : 'CMS-collectie'}
                    <select
                      value={binding.collectieSleutel}
                      onChange={(e) => wijzigBinding({ collectieSleutel: e.target.value })}
                    >
                      {(cmsCollecties ?? []).length === 0 && <option value={binding.collectieSleutel}>{binding.collectieSleutel}</option>}
                      {(cmsCollecties ?? []).map((c) => <option key={c.id} value={c.sleutel}>{c.naam} ({c.sleutel})</option>)}
                    </select>
                  </label>
                  <div className='sb-insp-grid2'>
                    <label>{uk ? 'Вигляд списку' : 'Indeling'}
                      <select value={binding.indeling} onChange={(e) => wijzigBinding({ indeling: e.target.value as CmsRepeaterBinding['indeling'] })}>
                        <option value='kaarten'>{uk ? 'Картки' : 'Kaarten'}</option>
                        <option value='rooster'>{uk ? 'Сітка' : 'Rooster'}</option>
                        <option value='lijst'>{uk ? 'Список' : 'Lijst'}</option>
                        <option value='tabel'>{uk ? 'Таблиця' : 'Tabel'}</option>
                      </select>
                    </label>
                    <label>{uk ? 'Макс. записів' : 'Limiet'}
                      <input type='number' min={1} max={100} value={binding.limiet ?? 12} onChange={(e) => wijzigBinding({ limiet: Math.max(1, Math.min(100, Number(e.target.value) || 12)) })} />
                    </label>
                  </div>
                </>
              );
            })()}
          </div>
        )}

        {tab === 'apparaten' && (
          <div className='sb-insp-veldengroep'>
            {element && rooster && (
              <>
                <label className='sb-check'>
                  <input
                    type='checkbox'
                    checked={Boolean(element.stijl.verborgenOp?.includes(apparaat))}
                    onChange={(e) => {
                      const cur = new Set(element.stijl.verborgenOp ?? []);
                      if (e.target.checked) cur.add(apparaat); else cur.delete(apparaat);
                      onUpdateElement({ stijlPatch: { verborgenOp: [...cur] } });
                    }}
                  />
                  <span>{uk ? `Приховати елемент на «${apparaat}»` : `Element verbergen op «${apparaat}»`}</span>
                </label>

                <label>{uk ? `Порядок елемента (${apparaat})` : `Volgorde op «${apparaat}»`}
                  <input
                    type='number'
                    min={-12}
                    max={120}
                    value={rooster.volgorde ?? 0}
                    onChange={(e) => zetRooster({ volgorde: Number(e.target.value) || 0 })}
                  />
                </label>
              </>
            )}
            {actiefPagina && onUpdatePagina && (
              <>
                <label>{uk ? 'Доступ до сторінки' : 'Paginatoegang'}
                  <select
                    value={actiefPagina.toegang?.modus ?? 'iedereen'}
                    onChange={(e) => onUpdatePagina({
                      toegang: {
                        modus: e.target.value as 'iedereen' | 'ingelogd' | 'wachtwoord',
                        label: actiefPagina.toegang?.label,
                      },
                    })}
                  >
                    <option value='iedereen'>{uk ? 'Публічна (для всіх)' : 'Openbaar (iedereen)'}</option>
                    <option value='ingelogd'>{uk ? 'Лише для учасників' : 'Alleen ingelogd'}</option>
                    <option value='wachtwoord'>{uk ? 'За кодом доступу' : 'Wachtwoordbeveiligd'}</option>
                  </select>
                </label>
                <label>{uk ? 'Тип Schema.org (JSON-LD)' : 'Schema.org-type (JSON-LD)'}
                  <select
                    value={actiefPagina.seoUitgebreid?.schemaSoort ?? 'WebSite'}
                    onChange={(e) => onUpdatePagina({
                      seoUitgebreid: {
                        ...(actiefPagina.seoUitgebreid ?? {}),
                        schemaSoort: e.target.value as SchemaSoort,
                      },
                    })}
                  >
                    {SCHEMA_SOORTEN.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </label>
                <label>{uk ? 'Соціальне зображення (og:image)' : 'Sociaal delen-afbeelding (og:image)'}
                  <input
                    value={actiefPagina.seoUitgebreid?.ogImage ?? ''}
                    placeholder='https://…'
                    onChange={(e) => onUpdatePagina({
                      seoUitgebreid: {
                        ...(actiefPagina.seoUitgebreid ?? {}),
                        ogImage: e.target.value || undefined,
                      },
                    })}
                  />
                </label>
              </>
            )}
            {sectie && (
              <div className='sb-insp-werkblad-kaart'>
                <p>{uk ? 'Міст у робочий простір Mijn Ruimte:' : 'Koppeling naar Mijn Ruimte-werkblad:'}</p>
                <button type='button' className='secondary' onClick={() => void kopieerWerkbladBlok()}>
                  {werkbladGekopieerd ? <><Check size={14} /> {uk ? 'Скопійовано структуру блоку' : 'Blokstructuur gekopieerd'}</> : (uk ? 'Експортувати блок для робочого аркуша' : 'Blok exporteren naar werkblad')}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
