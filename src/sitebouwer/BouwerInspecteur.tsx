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
  type SiteSectie,
  type SiteThemaTokens,
} from '../../shared/sitebouwer-model';

export interface BouwerInspecteurProps {
  taal: BouwerTaal;
  thema: SiteThemaTokens;
  apparaat: BouwerApparaat;
  sectie: SiteSectie | null;
  element: SiteElement | null;
  onUpdateSectie: (patch: Partial<SiteSectie>) => void;
  onUpdateElement: (patch: Partial<SiteElement> & { stijlPatch?: Partial<ElementStijl> }) => void;
  onSluiten: () => void;
}

type InspecteurTab = 'maket' | 'ontwerp' | 'staten' | 'apparaten';

export default function BouwerInspecteur({
  taal, thema, apparaat, sectie, element, onUpdateSectie, onUpdateElement, onSluiten,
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
