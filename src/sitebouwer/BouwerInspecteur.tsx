// SITEBOUWER-001 + SITEBOUWER-009 — детальний інспектор геометрії (Grid Row/Col, W/H, Min/Max, Padding/Margin, Gap, Rot°, Z-index),
// перевизначень за брейкпоїнтами + «Авто-стек», масок зображень (48+), режимів Fill/Fit/Proportional і станів кнопок.
import { useState } from 'react';
import { Check, Layers, Monitor, Paintbrush, Pointer, Sparkles, X } from 'lucide-react';
import {
  autoStackSectieNaarApparaat,
  layoutVoorApparaat,
  stijlVoorApparaat,
  sectieNaarWerkbladBlok,
  type BouwerApparaat,
  type BouwerTaal,
  type ElementStijl,
  type LayoutBreakpointDelta,
  type SiteElement,
  type SitePagina,
  type SiteSectie,
  type SiteThemaTokens,
  type UitlijnAs,
} from '../../shared/sitebouwer-model';
import { AFBEELDING_MASKERS, REVEAL_ANIMATIES_V2 } from '../../shared/sitebouwer-maskers';
import {
  KNOP_ACCORDEONS,
  KNOP_STATEN,
  KNOP_VARIANTEN,
  TYPO_TOKEN_VOLGORDE,
  maakStandaardMerkSysteem,
  type KnopStaat,
  type KnopVariant,
  type MerkOntwerpSysteem,
  type TypoTokenId,
} from '../../shared/sitebouwer-merk';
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
  // vNext опційні розширення (зворотно сумісні з Wave 1)
  selectieIds?: string[];
  onAutoStack?: (sectieId: string, apparaat: 'tablet' | 'telefoon') => void;
  onGroepeer?: (sectieId: string, elementIds: string[]) => void;
  onDegroepeer?: (containerId: string) => void;
  onUitlijnen?: (sectieId: string, elementIds: string[], as: UitlijnAs) => void;
  merkSysteem?: MerkOntwerpSysteem;
}

type InspecteurTab = 'maket' | 'ontwerp' | 'staten' | 'apparaten';

const VERDELER_OPTIES: ReadonlyArray<{ waarde: VerdelerSoort; uk: string; nl: string }> = [
  { waarde: 'geen', uk: 'Без роздільника', nl: 'Geen verdeler' },
  { waarde: 'golf', uk: 'Хвиля (SVG)', nl: 'Golf (SVG)' },
  { waarde: 'schuin', uk: 'Діагональ (SVG)', nl: 'Schuin (SVG)' },
  { waarde: 'boog', uk: 'Дуга (SVG)', nl: 'Boog (SVG)' },
  { waarde: 'zigzag', uk: 'Зигзаг (SVG)', nl: 'Zigzag (SVG)' },
];

export function klemInspecteurNummer(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, Math.round(val)));
}

export default function BouwerInspecteur({
  taal, thema, apparaat, sectie, element, actiefPagina, cmsCollecties, formulieren,
  onUpdateSectie, onUpdateElement, onUpdatePagina, onSluiten,
  selectieIds, onAutoStack, onGroepeer, onDegroepeer, merkSysteem,
}: BouwerInspecteurProps) {
  const uk = taal === 'uk';
  const [tab, setTab] = useState<InspecteurTab>('maket');
  const [werkbladGekopieerd, setWerkbladGekopieerd] = useState(false);
  const [actiefKnopStaat, setActiefKnopStaat] = useState<KnopStaat>('regulier');
  const [openKnopAcc, setOpenKnopAcc] = useState<string>('vulling');

  if (!sectie && !element) return null;

  const stijl = element ? stijlVoorApparaat(element.stijl, apparaat) : null;
  const bpLayout = element ? layoutVoorApparaat(element, apparaat) : null;
  const merk = merkSysteem ?? maakStandaardMerkSysteem(thema);

  const zetStijl = (patch: Partial<ElementStijl>, layoutDeltaPatch?: Partial<LayoutBreakpointDelta>) => {
    if (!element) return;
    if (apparaat === 'computer') {
      onUpdateElement({ stijlPatch: patch });
      return;
    }
    const prevApp = element.stijl.perApparaat ?? {};
    const prevBp = element.layoutByBreakpoint ?? {};
    onUpdateElement({
      stijlPatch: {
        perApparaat: {
          ...prevApp,
          [apparaat]: { ...(prevApp[apparaat] ?? {}), ...patch },
        },
      },
      ...(layoutDeltaPatch ? {
        layoutByBreakpoint: {
          ...prevBp,
          [apparaat]: { ...(prevBp[apparaat] ?? {}), ...layoutDeltaPatch },
        },
      } : {}),
    });
  };

  const zetVierKanten = (sleutel: 'padding' | 'margin', index: 0 | 1 | 2 | 3, waarde: number) => {
    const huidig: [number, number, number, number] = bpLayout?.[sleutel] ?? [0, 0, 0, 0];
    const nieuw: [number, number, number, number] = [...huidig] as [number, number, number, number];
    nieuw[index] = klemInspecteurNummer(waarde, sleutel === 'margin' ? -200 : 0, 320);
    zetStijl({ [sleutel]: nieuw }, { [sleutel]: nieuw });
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

  const voerAutoStackUit = () => {
    if (!sectie || apparaat === 'computer') return;
    if (onAutoStack) {
      onAutoStack(sectie.id, apparaat);
      return;
    }
    const gestapeld = autoStackSectieNaarApparaat(sectie, apparaat);
    onUpdateSectie({
      kinderen: gestapeld.kinderen,
      perApparaat: gestapeld.perApparaat,
      layoutByBreakpoint: gestapeld.layoutByBreakpoint,
    });
  };

  return (
    <aside className='sb-inspecteur' aria-label={uk ? 'Детальний інспектор' : 'Gedetailleerde inspecteur'}>
      <header className='sb-insp-kop'>
        <div>
          <strong>{element ? (element.naam || element.soort) : sectie?.naam}</strong>
          <small>{apparaat === 'computer' ? (uk ? 'Комп’ютер (1280px)' : 'Computer (1280px)') : apparaat === 'tablet' ? (uk ? 'Планшет (768px)' : 'Tablet (768px)') : (uk ? 'Телефон (390px)' : 'Telefoon (390px)')}</small>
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
                <input type='number' min={1} max={12} value={sectie.kolommen ?? 3} onChange={(e) => onUpdateSectie({ kolommen: klemInspecteurNummer(Number(e.target.value) || 3, 1, 12) })} />
              </label>
            )}
            <div className='sb-insp-grid2'>
              <label>{uk ? 'Макс. ширина (px)' : 'Max. breedte (px)'}
                <input type='number' min={320} max={1920} value={sectie.maxBreedtePx} onChange={(e) => onUpdateSectie({ maxBreedtePx: klemInspecteurNummer(Number(e.target.value) || 1140, 320, 1920) })} />
              </label>
              <label>{uk ? 'Мін. висота (px)' : 'Min. hoogte (px)'}
                <input type='number' min={60} max={1600} value={sectie.minHoogtePx} onChange={(e) => onUpdateSectie({ minHoogtePx: klemInspecteurNummer(Number(e.target.value) || 120, 60, 1600) })} />
              </label>
            </div>
            <div className='sb-insp-grid2'>
              <label>{uk ? 'Відступ Y (px)' : 'Padding Y (px)'}
                <input type='number' min={0} max={240} value={sectie.paddingY} onChange={(e) => onUpdateSectie({ paddingY: klemInspecteurNummer(Number(e.target.value), 0, 240) })} />
              </label>
              <label>{uk ? 'Проміжок Gap (px)' : 'Tussenruimte Gap (px)'}
                <input type='number' min={0} max={120} value={sectie.gapPx} onChange={(e) => onUpdateSectie({ gapPx: klemInspecteurNummer(Number(e.target.value), 0, 120) })} />
              </label>
            </div>
            <label className='sb-check'>
              <input type='checkbox' checked={Boolean(sectie.vastgepind)} onChange={(e) => onUpdateSectie({ vastgepind: e.target.checked })} />
              <span>{uk ? 'Закріпити секцію (Pin / Sticky)' : 'Sectie vastpinnen (Pin / Sticky)'}</span>
            </label>
            <label className='sb-check'>
              <input type='checkbox' checked={Boolean(sectie.isMaster)} onChange={(e) => onUpdateSectie({ isMaster: e.target.checked })} />
              <span>{uk ? 'Позначити як Master-секцію' : 'Markeren als Master-sectie'}</span>
            </label>
          </div>
        )}

        {tab === 'maket' && element && stijl && bpLayout && (
          <div className='sb-insp-veldengroep'>
            {/* Grid Row / Col */}
            <div className='sb-insp-grid2'>
              <label>{uk ? 'Колонка Grid (Start)' : 'Grid Kolom Start'}
                <input type='number' min={1} max={12} value={bpLayout.gridKolomStart ?? 1} onChange={(e) => { const v = klemInspecteurNummer(Number(e.target.value), 1, 12); zetStijl({ gridKolomStart: v }, { gridKolomStart: v }); }} />
              </label>
              <label>{uk ? 'Охоплення колонок' : 'Grid Kolom Span'}
                <input type='number' min={1} max={12} value={bpLayout.gridKolomSpan ?? 1} onChange={(e) => { const v = klemInspecteurNummer(Number(e.target.value), 1, 12); zetStijl({ gridKolomSpan: v }, { gridKolomSpan: v }); }} />
              </label>
              <label>{uk ? 'Рядок Grid (Start)' : 'Grid Rij Start'}
                <input type='number' min={1} max={40} value={bpLayout.gridRijStart ?? 1} onChange={(e) => { const v = klemInspecteurNummer(Number(e.target.value), 1, 40); zetStijl({ gridRijStart: v }, { gridRijStart: v }); }} />
              </label>
              <label>{uk ? 'Охоплення рядків' : 'Grid Rij Span'}
                <input type='number' min={1} max={20} value={bpLayout.gridRijSpan ?? 1} onChange={(e) => { const v = klemInspecteurNummer(Number(e.target.value), 1, 20); zetStijl({ gridRijSpan: v }, { gridRijSpan: v }); }} />
              </label>
            </div>

            {/* W / H & Min / Max */}
            <div className='sb-insp-grid2'>
              <label>W ({uk ? 'ширина' : 'breedte'})
                <input value={bpLayout.breedte ?? ''} placeholder='auto / 320px / 100%' onChange={(e) => zetStijl({ breedte: e.target.value || undefined }, { breedte: e.target.value || undefined })} />
              </label>
              <label>H ({uk ? 'висота' : 'hoogte'})
                <input value={bpLayout.hoogte ?? ''} placeholder='auto / 220px' onChange={(e) => zetStijl({ hoogte: e.target.value || undefined }, { hoogte: e.target.value || undefined })} />
              </label>
              <label>Min W
                <input value={bpLayout.minBreedte ?? ''} placeholder='0px' onChange={(e) => zetStijl({ minBreedte: e.target.value || undefined }, { minBreedte: e.target.value || undefined })} />
              </label>
              <label>Max W
                <input value={bpLayout.maxBreedte ?? ''} placeholder='100%' onChange={(e) => zetStijl({ maxBreedte: e.target.value || undefined }, { maxBreedte: e.target.value || undefined })} />
              </label>
              <label>{uk ? 'Мін. висота (px)' : 'Min H (px)'}
                <input type='number' min={20} max={1200} value={stijl.minHoogte ?? 44} onChange={(e) => { const v = klemInspecteurNummer(Number(e.target.value) || 44, 20, 1200); zetStijl({ minHoogte: v }, { minHoogte: `${v}px` }); }} />
              </label>
              <label>Max H
                <input value={bpLayout.maxHoogte ?? ''} placeholder='none' onChange={(e) => zetStijl({ maxHoogte: e.target.value || undefined }, { maxHoogte: e.target.value || undefined })} />
              </label>
            </div>

            {/* Padding 4-side */}
            <label>{uk ? 'Внутрішні відступи Padding (T / R / B / L px)' : 'Padding (T / R / B / L px)'}
              <div className='sb-insp-grid4'>
                {([0, 1, 2, 3] as const).map((i) => (
                  <input key={i} type='number' min={0} max={200} value={bpLayout.padding?.[i] ?? stijl.paddingPx ?? 0} onChange={(e) => zetVierKanten('padding', i, Number(e.target.value))} />
                ))}
              </div>
            </label>

            {/* Margin 4-side */}
            <label>{uk ? 'Зовнішні відступи Margin (T / R / B / L px)' : 'Margin (T / R / B / L px)'}
              <div className='sb-insp-grid4'>
                {([0, 1, 2, 3] as const).map((i) => (
                  <input key={i} type='number' min={-200} max={200} value={bpLayout.margin?.[i] ?? 0} onChange={(e) => zetVierKanten('margin', i, Number(e.target.value))} />
                ))}
              </div>
            </label>

            {/* Gap, Rot, Z-index, Order */}
            <div className='sb-insp-grid2'>
              <label>Gap (px)
                <input type='number' min={0} max={120} value={bpLayout.gapPx ?? stijl.gapPx ?? 12} onChange={(e) => { const v = klemInspecteurNummer(Number(e.target.value), 0, 120); zetStijl({ gapPx: v }, { gapPx: v }); }} />
              </label>
              <label>{uk ? 'Обертання (°)' : 'Rotatie (°)'}
                <input type='number' min={-360} max={360} value={bpLayout.rotatieGraden ?? 0} onChange={(e) => { const v = klemInspecteurNummer(Number(e.target.value), -360, 360); zetStijl({ rotatieGraden: v, rotatie: v }, { rotatieGraden: v }); }} />
              </label>
              <label>Z-index
                <input type='number' min={0} max={999} value={bpLayout.zIndex ?? 1} onChange={(e) => { const v = klemInspecteurNummer(Number(e.target.value), 0, 999); zetStijl({ zIndex: v, z: v }, { zIndex: v }); }} />
              </label>
              <label>Order
                <input type='number' min={-20} max={200} value={bpLayout.order ?? 0} onChange={(e) => { const v = klemInspecteurNummer(Number(e.target.value), -20, 200); zetStijl({ order: v }, { order: v }); }} />
              </label>
            </div>

            {sectie?.indeling === 'vrij' && (
              <div className='sb-insp-grid2'>
                <label>X (px)<input type='number' value={bpLayout.vrijX ?? stijl.x ?? 24} onChange={(e) => { const v = Number(e.target.value) || 0; zetStijl({ x: v }, { vrijX: v }); }} /></label>
                <label>Y (px)<input type='number' value={bpLayout.vrijY ?? stijl.y ?? 24} onChange={(e) => { const v = Number(e.target.value) || 0; zetStijl({ y: v }, { vrijY: v }); }} /></label>
              </div>
            )}

            <label className='sb-check'>
              <input type='checkbox' checked={Boolean(bpLayout.vastgepind)} onChange={(e) => zetStijl({ vastgepind: e.target.checked }, { vastgepind: e.target.checked })} />
              <span>{uk ? 'Закріпити (Sticky / Pin)' : 'Vastpinnen (Sticky / Pin)'}</span>
            </label>

            {sectie && selectieIds && selectieIds.length >= 2 && onGroepeer && (
              <button type='button' className='secondary' onClick={() => onGroepeer(sectie.id, selectieIds)}>
                {uk ? `Згрупувати (${selectieIds.length})` : `Groeperen (${selectieIds.length})`}
              </button>
            )}
            {element.soort === 'container' && onDegroepeer && (
              <button type='button' className='secondary' onClick={() => onDegroepeer(element.id)}>
                {uk ? 'Розгрупувати контейнер' : 'Container degroeperen'}
              </button>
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
            <label>{uk ? 'Прозорість (0.0 – 1.0)' : 'Doorzichtigheid (0.0 – 1.0)'}
              <input type='range' min={0} max={1} step={0.05} value={stijl.opacity ?? stijl.doorzichtigheid ?? 1} onChange={(e) => { const v = Number(e.target.value); zetStijl({ doorzichtigheid: v, opacity: v }, { opacity: v }); }} />
            </label>

            {(element.soort === 'kop' || element.soort === 'tekst') && (
              <>
                <label>{uk ? 'Токен типографіки Бренду' : 'Merk-typografietoken'}
                  <select
                    value={stijl.typoToken ?? ''}
                    onChange={(e) => zetStijl({ typoToken: (e.target.value || undefined) as TypoTokenId | undefined })}
                  >
                    <option value=''>{uk ? 'Авто за тегом' : 'Automatisch'}</option>
                    {TYPO_TOKEN_VOLGORDE.map((tok) => <option key={tok} value={tok}>{tok}</option>)}
                  </select>
                </label>
                <label className='sb-check'>
                  <input
                    type='checkbox'
                    checked={Boolean(stijl.lokaleTypoOverschrijving)}
                    onChange={(e) => zetStijl({ lokaleTypoOverschrijving: e.target.checked })}
                  />
                  <span>{uk ? 'Захистити локальний стиль від каскаду Бренду' : 'Lokale stijl beschermen tegen merk-cascade'}</span>
                </label>
              </>
            )}

            {element.soort === 'afbeelding' && (
              <>
                <label>{uk ? 'Режим вписування (Fill / Fit / Proportional)' : 'Passen (Fill / Fit / Proportional)'}
                  <select
                    value={stijl.afbeeldingPassen ?? 'fill'}
                    onChange={(e) => zetStijl({ afbeeldingPassen: e.target.value as 'fill' | 'fit' | 'proportional' })}
                  >
                    <option value='fill'>{uk ? 'Заповнити (Fill / Cover)' : 'Vullen (Fill / Cover)'}</option>
                    <option value='fit'>{uk ? 'Вмістити (Fit / Contain)' : 'Passen (Fit / Contain)'}</option>
                    <option value='proportional'>{uk ? 'Пропорційно (Auto H)' : 'Proportioneel'}</option>
                  </select>
                </label>
                <div className='sb-insp-grid2'>
                  <label>{uk ? 'Фокус X (%)' : 'Focus X (%)'}
                    <input type='number' min={0} max={100} value={stijl.focalPoint?.x ?? 50} onChange={(e) => zetStijl({ focalPoint: { x: klemInspecteurNummer(Number(e.target.value), 0, 100), y: stijl.focalPoint?.y ?? 50 } })} />
                  </label>
                  <label>{uk ? 'Фокус Y (%)' : 'Focus Y (%)'}
                    <input type='number' min={0} max={100} value={stijl.focalPoint?.y ?? 50} onChange={(e) => zetStijl({ focalPoint: { x: stijl.focalPoint?.x ?? 50, y: klemInspecteurNummer(Number(e.target.value), 0, 100) } })} />
                  </label>
                </div>
                <label>{uk ? `SVG-маска зображення (${AFBEELDING_MASKERS.length})` : `SVG-masker (${AFBEELDING_MASKERS.length})`}
                  <div className='sb-masker-rooster'>
                    {AFBEELDING_MASKERS.map((m) => (
                      <button
                        key={m.id}
                        type='button'
                        className={`sb-masker-knop ${(stijl.maskerId ?? 'geen') === m.id ? 'is-actief' : ''}`}
                        title={uk ? m.naam.uk : m.naam.nl}
                        onClick={() => zetStijl({ maskerId: m.id })}
                      >
                        <svg viewBox='0 0 100 100' width='26' height='26' aria-hidden='true'>
                          <path d={m.svgPad} fill='currentColor' />
                        </svg>
                        <span>{uk ? m.naam.uk.slice(0, 9) : m.naam.nl.slice(0, 9)}</span>
                      </button>
                    ))}
                  </div>
                </label>
              </>
            )}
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
                      {REVEAL_ANIMATIES_V2.map((o) => <option key={o.id} value={o.id}>{uk ? o.naam.uk : o.naam.nl}</option>)}
                    </select>
                  </label>
                </>
              );
            })()}
          </div>
        )}

        {tab === 'staten' && element && (
          <div className='sb-insp-veldengroep'>
            {element.soort === 'knop' && (
              <>
                <label>{uk ? 'Варіант кнопки Бренду' : 'Merk-knopvariant'}
                  <select
                    value={element.stijl.knopVariant ?? 'primair'}
                    onChange={(e) => zetStijl({ knopVariant: e.target.value as KnopVariant })}
                  >
                    {KNOP_VARIANTEN.map((v) => <option key={v} value={v}>{v}</option>)}
                  </select>
                </label>
                <div className='sb-merk-typo-chips'>
                  {KNOP_STATEN.map((st) => (
                    <button key={st} type='button' className={actiefKnopStaat === st ? 'is-actief' : ''} onClick={() => setActiefKnopStaat(st)}>
                      {st}
                    </button>
                  ))}
                </div>
                <div className='sb-merk-accordeons'>
                  {KNOP_ACCORDEONS.map((acc) => {
                    const variantKey: KnopVariant = element.stijl.knopVariant ?? 'primair';
                    const gegevens = merk.knoppen[variantKey][actiefKnopStaat][acc];
                    return (
                      <div key={acc} className='sb-merk-acc'>
                        <button type='button' className='sb-merk-acc-kop' onClick={() => setOpenKnopAcc(acc)}>
                          <span>{acc}</span>
                          <small>{Object.values(gegevens).slice(0, 2).join(' · ')}</small>
                        </button>
                        {openKnopAcc === acc && (
                          <div className='sb-merk-acc-body'>
                            {Object.entries(gegevens).map(([k, v]) => (
                              <div key={k} className='sb-insp-grid2'>
                                <span>{k}</span>
                                <code>{v}</code>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </>
            )}

            <label>{uk ? 'Колір тла при наведенні (Hover)' : 'Hover-achtergrond'}
              <input type='color' value={/^#[0-9a-f]{6}$/i.test(element.stijl.hoverAchtergrond || '') ? element.stijl.hoverAchtergrond : thema.secundair} onChange={(e) => onUpdateElement({ stijlPatch: { hoverAchtergrond: e.target.value } })} />
            </label>
            <label>{uk ? 'Колір тексту при наведенні (Hover)' : 'Hover-tekstkleur'}
              <input type='color' value={/^#[0-9a-f]{6}$/i.test(element.stijl.hoverTekstKleur || '') ? element.stijl.hoverTekstKleur : '#ffffff'} onChange={(e) => onUpdateElement({ stijlPatch: { hoverTekstKleur: e.target.value } })} />
            </label>
            <label>{uk ? `Анімація появи елемента (${REVEAL_ANIMATIES_V2.length})` : `Elementanimatie (${REVEAL_ANIMATIES_V2.length})`}
              <select
                value={element.animatie?.soort ?? 'geen'}
                onChange={(e) => {
                  const soort = e.target.value as AnimatieSoort;
                  onUpdateElement({ animatie: soort === 'geen' ? undefined : { soort, duurMs: element.animatie?.duurMs ?? 450, vertragingMs: element.animatie?.vertragingMs ?? 0 } });
                }}
              >
                {REVEAL_ANIMATIES_V2.map((o) => <option key={o.id} value={o.id}>{uk ? o.naam.uk : o.naam.nl}</option>)}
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
            {sectie && apparaat !== 'computer' && (
              <button type='button' className='sb-btn-pub' onClick={voerAutoStackUit}>
                <Sparkles size={14} /> {uk ? 'Авто-стек для поточного екрану' : 'Auto-stapel voor dit scherm'}
              </button>
            )}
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
