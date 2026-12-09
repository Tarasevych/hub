// SITEBOUWER-001 — детальний висувний інспектор («Усі варіанти») для макета, стилів, станів Hover, адаптивності й мосту до Werkblad v3.
import { useState } from 'react';
import { Check, Layers, Monitor, Paintbrush, Pointer, X } from 'lucide-react';
import {
  sectieNaarWerkbladBlok,
  stijlVoorApparaat,
  type BouwerApparaat,
  type BouwerTaal,
  type ElementStijl,
  type SiteElement,
  type SitePagina,
  type SiteSectie,
  type SiteThemaTokens,
} from '../../shared/sitebouwer-model';
import type { AnimatieInstelling, AnimatieSoort, SectieVerdeler, VerdelerSoort } from '../../shared/sitebouwer-animaties';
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
  onSluiten: () => void;
}

type InspecteurTab = 'maket' | 'ontwerp' | 'staten' | 'apparaten';

const ANIMATIE_OPTIES: ReadonlyArray<{ waarde: AnimatieSoort; uk: string; nl: string }> = [
  { waarde: 'geen', uk: 'Без анімації', nl: 'Geen animatie' },
  { waarde: 'fade-in', uk: 'Плавна поява', nl: 'Fade in' },
  { waarde: 'fade-up', uk: 'Поява знизу', nl: 'Fade up' },
  { waarde: 'zoom-in', uk: 'Наближення', nl: 'Zoom in' },
  { waarde: 'slide-links', uk: 'Зсув ліворуч', nl: 'Slide links' },
  { waarde: 'slide-rechts', uk: 'Зсув праворуч', nl: 'Slide rechts' },
];

const VERDELER_OPTIES: ReadonlyArray<{ waarde: VerdelerSoort; uk: string; nl: string }> = [
  { waarde: 'geen', uk: 'Без роздільника', nl: 'Geen verdeler' },
  { waarde: 'golf', uk: 'Хвиля (SVG)', nl: 'Golf (SVG)' },
  { waarde: 'schuin', uk: 'Діагональ (SVG)', nl: 'Schuin (SVG)' },
  { waarde: 'boog', uk: 'Дуга (SVG)', nl: 'Boog (SVG)' },
  { waarde: 'zigzag', uk: 'Зигзаг (SVG)', nl: 'Zigzag (SVG)' },
];

export default function BouwerInspecteur({
  taal, thema, apparaat, sectie, element, actiefPagina, cmsCollecties, formulieren,
  onUpdateSectie, onUpdateElement, onUpdatePagina, onSluiten,
}: BouwerInspecteurProps) {
  const uk = taal === 'uk';
  const [tab, setTab] = useState<InspecteurTab>('maket');
  const [werkbladGekopieerd, setWerkbladGekopieerd] = useState(false);

  if (!sectie && !element) return null;

  const stijl = element ? stijlVoorApparaat(element.stijl, apparaat) : null;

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

  return (
    <aside className='sb-inspecteur' aria-label={uk ? 'Детальний інспектор' : 'Gedetailleerde inspecteur'}>
      <header className='sb-insp-kop'>
        <div>
          <strong>{element ? (element.naam || element.soort) : sectie?.naam}</strong>
          <small>{apparaat === 'computer' ? (uk ? 'Комп’ютер' : 'Computer') : apparaat === 'tablet' ? (uk ? 'Планшет' : 'Tablet') : (uk ? 'Телефон' : 'Telefoon')}</small>
        </div>
        <button type='button' className='sb-icon-btn' aria-label={uk ? 'Закрити' : 'Sluiten'} onClick={onSluiten}><X size={16} /></button>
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
                <option value='raster'>{uk ? 'Сітка (Grid)' : 'Raster'}</option>
                <option value='vrij'>{uk ? 'Вільне полотно (Drag X/Y)' : 'Vrij canvas (X/Y)'}</option>
              </select>
            </label>
            {sectie.indeling === 'raster' && (
              <label>{uk ? 'Кількість колонок' : 'Aantal kolommen'}
                <input type='number' min={1} max={6} value={sectie.kolommen ?? 3} onChange={(e) => onUpdateSectie({ kolommen: Math.max(1, Math.min(6, Number(e.target.value) || 3)) })} />
              </label>
            )}
            <label>{uk ? 'Макс. ширина контенту (px)' : 'Max. breedte (px)'}
              <input type='number' min={480} max={1600} value={sectie.maxBreedtePx} onChange={(e) => onUpdateSectie({ maxBreedtePx: Number(e.target.value) || 1140 })} />
            </label>
            <label>{uk ? 'Мінімальна висота (px)' : 'Minimale hoogte (px)'}
              <input type='number' min={60} max={1200} value={sectie.minHoogtePx} onChange={(e) => onUpdateSectie({ minHoogtePx: Number(e.target.value) || 120 })} />
            </label>
            <label>{uk ? 'Відступ між елементами (px)' : 'Tussenruimte (px)'}
              <input type='number' min={0} max={120} value={sectie.gapPx} onChange={(e) => onUpdateSectie({ gapPx: Number(e.target.value) || 16 })} />
            </label>
            <label className='sb-check'>
              <input type='checkbox' checked={Boolean(sectie.isMaster)} onChange={(e) => onUpdateSectie({ isMaster: e.target.checked })} />
              <span>{uk ? 'Позначити як Master-секцію' : 'Markeren als Master-sectie'}</span>
            </label>
          </div>
        )}

        {tab === 'maket' && element && stijl && (
          <div className='sb-insp-veldengroep'>
            <label>{uk ? 'Внутрішній відступ (padding px)' : 'Binnenrand (px)'}
              <input type='number' min={0} max={120} value={stijl.paddingPx ?? 0} onChange={(e) => zetStijl({ paddingPx: Math.max(0, Number(e.target.value) || 0) })} />
            </label>
            <label>{uk ? 'Мін. висота (px)' : 'Minimale hoogte (px)'}
              <input type='number' min={20} max={1200} value={stijl.minHoogte ?? 44} onChange={(e) => zetStijl({ minHoogte: Math.max(20, Number(e.target.value) || 44) })} />
            </label>
            <label>{uk ? 'Ширина (auto або 320px / 100%)' : 'Breedte (auto of px/%)'}
              <input value={stijl.breedte ?? ''} placeholder='auto' onChange={(e) => zetStijl({ breedte: e.target.value || undefined })} />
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
            <label>{uk ? 'Товщина рамки (px)' : 'Randdikte (px)'}
              <input type='number' min={0} max={12} value={stijl.randDiktePx ?? 0} onChange={(e) => zetStijl({ randDiktePx: Math.max(0, Number(e.target.value) || 0) })} />
            </label>
            <label>{uk ? 'Колір рамки' : 'Randkleur'}
              <input type='color' value={/^#[0-9a-f]{6}$/i.test(stijl.randKleur || '') ? stijl.randKleur : thema.rand} onChange={(e) => zetStijl({ randKleur: e.target.value })} />
            </label>
            <label>{uk ? 'Тінь' : 'Schaduw'}
              <select value={stijl.schaduw ?? 'geen'} onChange={(e) => zetStijl({ schaduw: e.target.value as ElementStijl['schaduw'] })}>
                <option value='geen'>{uk ? 'Без тіні' : 'Geen'}</option>
                <option value='zacht'>{uk ? 'М’яка тінь' : 'Zacht'}</option>
                <option value='sterk'>{uk ? 'Глибока тінь' : 'Sterk'}</option>
              </select>
            </label>
            <label>{uk ? 'Прозорість (0.2 – 1.0)' : 'Doorzichtigheid (0.2 – 1.0)'}
              <input type='range' min={0.2} max={1} step={0.05} value={stijl.doorzichtigheid ?? 1} onChange={(e) => zetStijl({ doorzichtigheid: Number(e.target.value) })} />
            </label>
          </div>
        )}

        {tab === 'ontwerp' && sectie && !element && (
          <div className='sb-insp-veldengroep'>
            <label>{uk ? 'Колір тла секції' : 'Achtergrondkleur'}
              <input type='color' value={/^#[0-9a-f]{6}$/i.test(sectie.achtergrond) ? sectie.achtergrond : thema.achtergrond} onChange={(e) => onUpdateSectie({ achtergrond: e.target.value })} />
            </label>
            <label>{uk ? 'Градієнт (необов’язково)' : 'Kleurverloop (optioneel)'}
              <input value={sectie.verloop ?? ''} placeholder='linear-gradient(135deg, #0f766e, #115e59)' onChange={(e) => onUpdateSectie({ verloop: e.target.value || undefined })} />
            </label>
            {(() => {
              const verdelerOnder: SectieVerdeler = typeof sectie.verdelerOnder === 'object' && sectie.verdelerOnder
                ? sectie.verdelerOnder
                : { soort: sectie.verdelerOnder ? 'golf' : 'geen', kleur: thema.achtergrond, hoogtePx: 44 };
              const verdelerBoven: SectieVerdeler = sectie.verdelerBoven ?? { soort: 'geen', kleur: thema.achtergrond, hoogtePx: 44 };
              const anim: AnimatieInstelling = sectie.animatie ?? { soort: 'geen', duurMs: 450, vertragingMs: 0 };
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
                        <input type='color' value={/^#[0-9a-f]{6}$/i.test(verdelerOnder.kleur) ? verdelerOnder.kleur : thema.achtergrond} onChange={(e) => onUpdateSectie({ verdelerOnder: { ...verdelerOnder, kleur: e.target.value } })} />
                      </label>
                      <label>{uk ? 'Висота (px)' : 'Hoogte (px)'}
                        <input type='number' min={16} max={180} value={verdelerOnder.hoogtePx} onChange={(e) => onUpdateSectie({ verdelerOnder: { ...verdelerOnder, hoogtePx: Math.max(16, Math.min(180, Number(e.target.value) || 44)) } })} />
                      </label>
                    </div>
                  )}
                  <label>{uk ? 'Анімація появи секції' : 'Sectie-animatie'}
                    <select
                      value={anim.soort}
                      onChange={(e) => {
                        const soort = e.target.value as AnimatieSoort;
                        onUpdateSectie({ animatie: soort === 'geen' ? undefined : { ...anim, soort } });
                      }}
                    >
                      {ANIMATIE_OPTIES.map((o) => <option key={o.waarde} value={o.waarde}>{uk ? o.uk : o.nl}</option>)}
                    </select>
                  </label>
                </>
              );
            })()}
          </div>
        )}

        {tab === 'staten' && element && (
          <div className='sb-insp-veldengroep'>
            <label>{uk ? 'Колір тла при наведенні (Hover)' : 'Hover-achtergrond'}
              <input type='color' value={/^#[0-9a-f]{6}$/i.test(element.stijl.hoverAchtergrond || '') ? element.stijl.hoverAchtergrond : thema.secundair} onChange={(e) => onUpdateElement({ stijlPatch: { hoverAchtergrond: e.target.value } })} />
            </label>
            <label>{uk ? 'Колір тексту при наведенні (Hover)' : 'Hover-tekstkleur'}
              <input type='color' value={/^#[0-9a-f]{6}$/i.test(element.stijl.hoverTekstKleur || '') ? element.stijl.hoverTekstKleur : '#ffffff'} onChange={(e) => onUpdateElement({ stijlPatch: { hoverTekstKleur: e.target.value } })} />
            </label>
            <label>{uk ? 'Анімація появи елемента' : 'Elementanimatie'}
              <select
                value={element.animatie?.soort ?? 'geen'}
                onChange={(e) => {
                  const soort = e.target.value as AnimatieSoort;
                  onUpdateElement({ animatie: soort === 'geen' ? undefined : { soort, duurMs: element.animatie?.duurMs ?? 450, vertragingMs: element.animatie?.vertragingMs ?? 0 } });
                }}
              >
                {ANIMATIE_OPTIES.map((o) => <option key={o.waarde} value={o.waarde}>{uk ? o.uk : o.nl}</option>)}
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
            {element && (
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
                <p>{uk ? 'Міст у робочий стіл Mijn Ruimte (Werkblad v3):' : 'Brug naar Mijn Ruimte Werkblad v3:'}</p>
                <button type='button' className='secondary' onClick={() => void kopieerWerkbladBlok()}>
                  {werkbladGekopieerd ? <><Check size={14} /> {uk ? 'Скопійовано JSON для Werkblad v3' : 'JSON gekopieerd'}</> : (uk ? 'Експортувати блок для Werkblad v3' : 'Exporteren naar Werkblad v3')}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
