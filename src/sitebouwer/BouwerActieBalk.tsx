// SITEBOUWER-008 (`SB-VNEXT-08`, `SB-VNEXT-15`, `SB-VNEXT-44`) — контекстна верхня підпанель дій
// зі швидкими налаштуваннями вибраного розділу, елемента, мульти-виділення (Group/Ungroup, 6 осей вирівнювання,
// розподіл X/Y), 3 брейкпоінтами (`1280px / 768px / 390px`) з авто-стеком, сітками/лінійками,
// індикаторами глобальних `Master` Шапки/Футера, захистом видалення останнього розділу та адаптацією < 820px.
import { useState } from 'react';
import {
  AlignCenter,
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalDistributeCenter,
  AlignLeft,
  AlignRight,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalDistributeCenter,
  CheckCircle2,
  ClipboardCopy,
  ClipboardPaste,
  Columns3,
  Crop,
  Group,
  Layers,
  LayoutGrid,
  Monitor,
  Move,
  Paintbrush,
  Pencil,
  Pin,
  PinOff,
  RotateCw,
  Rows3,
  Ruler,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Tablet,
  Trash2,
  Ungroup,
  Wand2,
} from 'lucide-react';
import { berekenContrast, kiesContrastKleur } from '../../shared/sitebouwer-audit';
import {
  APPARAAT_BREEDTES,
  berekenAutoStapelVoorApparaat,
} from '../../shared/sitebouwer-rooster';
import {
  veiligeHref,
  type BouwerApparaat,
  type BouwerTaal,
  type ElementStijl,
  type SiteElement,
  type SiteSectie,
  type SiteThemaTokens,
} from '../../shared/sitebouwer-model';
import type { UitlijnAs, VerdeelRichting } from '../../shared/sitebouwer-transacties';
import type { OverlegRasterMoment, OverlegRasterSoort } from './BouwerOverlegLaag';

export interface BouwerActieBalkProps {
  taal: BouwerTaal;
  thema: SiteThemaTokens;
  sectie: SiteSectie | null;
  element: SiteElement | null;
  heeftStijlKopie: boolean;
  onUpdateSectie: (patch: Partial<SiteSectie>) => void;
  onUpdateElement: (patch: Partial<SiteElement> & { stijlPatch?: Partial<ElementStijl> }) => void;
  onStartInlineEdit: () => void;
  onOpenAiVoorSelectie: (voorgedefinieerd?: string) => void;
  onKopieerStijl: () => void;
  onPlakStijl: () => void;
  onOpenVolledigeInspecteur: () => void;
  // Необов’язкові vNext-розширення (повна зворотна сумісність)
  apparaat?: BouwerApparaat;
  onChangeApparaat?: (apparaat: BouwerApparaat) => void;
  geselecteerdeElementen?: SiteElement[];
  rasterWeergave?: OverlegRasterSoort;
  onChangeRasterWeergave?: (soort: OverlegRasterSoort) => void;
  rasterTonenWanneer?: OverlegRasterMoment;
  onChangeRasterTonenWanneer?: (moment: OverlegRasterMoment) => void;
  toonLinialen?: boolean;
  onToggleLinialen?: () => void;
  onAutoStapel?: (apparaat: 'tablet' | 'telefoon') => void;
  onGroepeer?: () => void;
  onOntgroepeer?: () => void;
  onUitlijn?: (as: UitlijnAs) => void;
  onVerdeel?: (richting: VerdeelRichting) => void;
  onVerwijderSectie?: (sectieId: string) => void;
  aantalSectiesOpPagina?: number;
  smalScherm?: boolean;
  actieveSmalSchermLade?: 'geen' | 'lagen' | 'inspecteur' | 'toevoegen';
  onToggleSmalSchermLade?: (lade: 'geen' | 'lagen' | 'inspecteur' | 'toevoegen') => void;
}

export default function BouwerActieBalk({
  taal,
  thema,
  sectie,
  element,
  heeftStijlKopie,
  onUpdateSectie,
  onUpdateElement,
  onStartInlineEdit,
  onOpenAiVoorSelectie,
  onKopieerStijl,
  onPlakStijl,
  onOpenVolledigeInspecteur,
  apparaat = 'computer',
  onChangeApparaat,
  geselecteerdeElementen,
  rasterWeergave,
  onChangeRasterWeergave,
  rasterTonenWanneer,
  onChangeRasterTonenWanneer,
  toonLinialen,
  onToggleLinialen,
  onAutoStapel,
  onGroepeer,
  onOntgroepeer,
  onUitlijn,
  onVerdeel,
  onVerwijderSectie,
  aantalSectiesOpPagina,
  smalScherm = false,
  actieveSmalSchermLade = 'geen',
  onToggleSmalSchermLade,
}: BouwerActieBalkProps) {
  const uk = taal === 'uk';
  const [smalUitgeklapt, setSmalUitgeklapt] = useState(false);

  const renderApparaatEnOverlayBalk = () => (
    <>
      {onChangeApparaat && (
        <div className='sb-actie-groep' role='group' aria-label={uk ? 'Екрани 1280 / 768 / 390' : 'Breekpunten 1280 / 768 / 390'}>
          <button
            type='button'
            className={`sb-actie-icon ${apparaat === 'computer' ? 'is-actief' : ''}`}
            title={uk ? `Комп’ютер (${APPARAAT_BREEDTES.computer}px)` : `Computer (${APPARAAT_BREEDTES.computer}px)`}
            onClick={() => onChangeApparaat('computer')}
          >
            <Monitor size={13} />
          </button>
          <button
            type='button'
            className={`sb-actie-icon ${apparaat === 'tablet' ? 'is-actief' : ''}`}
            title={uk ? `Планшет (${APPARAAT_BREEDTES.tablet}px)` : `Tablet (${APPARAAT_BREEDTES.tablet}px)`}
            onClick={() => onChangeApparaat('tablet')}
          >
            <Tablet size={13} />
          </button>
          <button
            type='button'
            className={`sb-actie-icon ${apparaat === 'telefoon' ? 'is-actief' : ''}`}
            title={uk ? `Телефон (${APPARAAT_BREEDTES.telefoon}px)` : `Telefoon (${APPARAAT_BREEDTES.telefoon}px)`}
            onClick={() => onChangeApparaat('telefoon')}
          >
            <Smartphone size={13} />
          </button>
        </div>
      )}

      {onChangeRasterWeergave && (
        <select
          className='sb-actie-select'
          aria-label={uk ? 'Сітка перекриття' : 'Overlegraster'}
          value={rasterWeergave ?? 'geen'}
          onChange={(e) => onChangeRasterWeergave(e.target.value as OverlegRasterSoort)}
        >
          <option value='geen'>{uk ? 'Сітка: Немає' : 'Raster: Geen'}</option>
          <option value='kolommen'>{uk ? 'Сітка: Стовпчики' : 'Raster: Kolommen'}</option>
          <option value='blokken'>{uk ? 'Сітка: Блоки' : 'Raster: Blokken'}</option>
          <option value='punten'>{uk ? 'Сітка: Крапки' : 'Raster: Punten'}</option>
        </select>
      )}

      {onChangeRasterTonenWanneer && (
        <button
          type='button'
          className={`sb-actie-btn ${rasterTonenWanneer === 'slepen' ? 'is-actief' : ''}`}
          onClick={() => onChangeRasterTonenWanneer(rasterTonenWanneer === 'altijd' ? 'slepen' : 'altijd')}
        >
          {rasterTonenWanneer === 'slepen'
            ? (uk ? 'При перетягуванні' : 'Bij slepen')
            : (uk ? 'Постійно' : 'Altijd')}
        </button>
      )}

      {onToggleLinialen && (
        <button
          type='button'
          className={`sb-actie-icon ${toonLinialen ? 'is-actief' : ''}`}
          title={uk ? 'Лінійки X/Y' : 'Linialen X/Y'}
          aria-pressed={Boolean(toonLinialen)}
          onClick={onToggleLinialen}
        >
          <Ruler size={13} />
        </button>
      )}

      {smalScherm && onToggleSmalSchermLade && (
        <div className='sb-actie-smal-schakelaar' role='group' aria-label={uk ? 'Перемикач шухляд' : 'Lade-schakelaar'}>
          <button
            type='button'
            className={`sb-actie-btn ${actieveSmalSchermLade === 'lagen' ? 'is-actief' : ''}`}
            onClick={() => onToggleSmalSchermLade(actieveSmalSchermLade === 'lagen' ? 'geen' : 'lagen')}
          >
            <Layers size={13} /> {uk ? 'Шари' : 'Lagen'}
          </button>
          <button
            type='button'
            className={`sb-actie-btn ${actieveSmalSchermLade === 'inspecteur' ? 'is-actief' : ''}`}
            onClick={() => onToggleSmalSchermLade(actieveSmalSchermLade === 'inspecteur' ? 'geen' : 'inspecteur')}
          >
            <SlidersHorizontal size={13} /> {uk ? 'Інспектор' : 'Inspecteur'}
          </button>
        </div>
      )}
    </>
  );

  // Порожнє виділення
  if (!sectie && !element && (!geselecteerdeElementen || geselecteerdeElementen.length === 0)) {
    return (
      <div className={`sb-actiebalk is-leeg ${smalScherm ? 'is-smal-scherm' : ''}`}>
        <span className='sb-actiebalk-hint'>
          {uk
            ? 'Клацніть будь-який розділ або елемент на полотні (або протягніть рамку для мульти-виділення), щоб миттєво змінити стиль чи макет.'
            : 'Klik op een sectie of element (of sleep een selectiekader) om stijl, kleur, lettertype of indeling direct te wijzigen.'}
        </span>
        {renderApparaatEnOverlayBalk()}
      </div>
    );
  }

  // Мульти-виділення (2+ елементи)
  if (geselecteerdeElementen && geselecteerdeElementen.length >= 2) {
    return (
      <div
        className={`sb-actiebalk sb-actie-multigroep ${smalScherm ? 'is-smal-scherm' : ''}`}
        role='toolbar'
        aria-label={uk ? 'Панель мульти-виділення' : 'Multi-selectiewerkbalk'}
      >
        <span className='sb-domein-badge'>
          {uk ? `${geselecteerdeElementen.length} елементів обрано` : `${geselecteerdeElementen.length} elementen geselecteerd`}
        </span>

        {onGroepeer && (
          <button type='button' className='sb-actie-btn' onClick={onGroepeer}>
            <Group size={14} /> {uk ? 'Згрупувати' : 'Groeperen'}
          </button>
        )}

        {onUitlijn && (
          <div className='sb-actie-groep' role='group' aria-label={uk ? 'Вирівнювання по 6 осях' : 'Uitlijning over 6 assen'}>
            <button type='button' className='sb-actie-icon' title={uk ? 'Ліворуч' : 'Links'} onClick={() => onUitlijn('links')}><AlignStartVertical size={13} /></button>
            <button type='button' className='sb-actie-icon' title={uk ? 'По центру X' : 'Midden X'} onClick={() => onUitlijn('midden_x')}><AlignCenterVertical size={13} /></button>
            <button type='button' className='sb-actie-icon' title={uk ? 'Праворуч' : 'Rechts'} onClick={() => onUitlijn('rechts')}><AlignEndVertical size={13} /></button>
            <button type='button' className='sb-actie-icon' title={uk ? 'Зверху' : 'Boven'} onClick={() => onUitlijn('boven')}><AlignStartHorizontal size={13} /></button>
            <button type='button' className='sb-actie-icon' title={uk ? 'По центру Y' : 'Midden Y'} onClick={() => onUitlijn('midden_y')}><AlignCenterHorizontal size={13} /></button>
            <button type='button' className='sb-actie-icon' title={uk ? 'Знизу' : 'Onder'} onClick={() => onUitlijn('onder')}><AlignEndHorizontal size={13} /></button>
          </div>
        )}

        {onVerdeel && geselecteerdeElementen.length >= 3 && (
          <div className='sb-actie-groep' role='group' aria-label={uk ? 'Розподіл X/Y' : 'Verdelen X/Y'}>
            <button type='button' className='sb-actie-icon' title={uk ? 'Розподілити горизонтально' : 'Horizontaal verdelen'} onClick={() => onVerdeel('horizontaal')}>
              <AlignHorizontalDistributeCenter size={13} />
            </button>
            <button type='button' className='sb-actie-icon' title={uk ? 'Розподілити вертикально' : 'Verticaal verdelen'} onClick={() => onVerdeel('verticaal')}>
              <AlignVerticalDistributeCenter size={13} />
            </button>
          </div>
        )}

        {renderApparaatEnOverlayBalk()}
      </div>
    );
  }

  // Контекст вибраного елемента
  if (element) {
    const bg = element.stijl.achtergrond && element.stijl.achtergrond !== 'transparent'
      ? element.stijl.achtergrond
      : (sectie?.achtergrond || thema.achtergrond);
    const fg = element.stijl.tekstKleur || (element.soort === 'knop' ? '#ffffff' : (sectie?.tekstKleur || thema.tekst));
    const ratio = berekenContrast(fg, bg);
    const contrastOk = ratio >= 4.5;
    const isGroep = element.soort === 'container' && Boolean(element.kinderen?.length);

    return (
      <div className={`sb-actiebalk ${smalScherm ? 'is-smal-scherm' : ''}`} role='toolbar' aria-label={uk ? 'Контекстна панель елемента' : 'Elementwerkbalk'}>
        <button type='button' className='sb-actie-ai-chip' onClick={() => onOpenAiVoorSelectie()}>
          <Sparkles size={14} /> {uk ? 'Чат із ШІ' : 'AI voor element'}
        </button>

        {(element.soort === 'kop' || element.soort === 'tekst' || element.soort === 'knop' || element.soort === 'kaart') && (
          <button type='button' className='sb-actie-btn' onClick={onStartInlineEdit}>
            <Pencil size={14} /> {uk ? 'Редагувати' : 'Bewerken'}
          </button>
        )}

        {element.soort === 'kop' && (
          <select
            className='sb-actie-select'
            aria-label={uk ? 'Рівень заголовка' : 'Kopniveau'}
            value={element.niveau ?? 2}
            onChange={(e) => onUpdateElement({ niveau: Number(e.target.value) as 1 | 2 | 3 | 4 | 5 | 6 })}
          >
            {[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>H{n}</option>)}
          </select>
        )}

        <label className='sb-actie-field' title={uk ? 'Розмір тексту (px)' : 'Tekstgrootte (px)'}>
          <span>px</span>
          <input
            type='number'
            className='sb-actie-num'
            aria-label={uk ? 'Розмір тексту (px)' : 'Tekstgrootte (px)'}
            min={11}
            max={120}
            value={element.stijl.groottePx ?? 16}
            onChange={(e) => onUpdateElement({ stijlPatch: { groottePx: Math.max(11, Math.min(120, Number(e.target.value) || 16)) } })}
          />
        </label>

        <label className='sb-actie-kleur' title={uk ? 'Колір тексту' : 'Tekstkleur'}>
          <span>A</span>
          <input
            type='color'
            aria-label={uk ? 'Колір тексту' : 'Tekstkleur'}
            value={/^#[0-9a-f]{6}$/i.test(fg) ? fg : '#0f172a'}
            onChange={(e) => onUpdateElement({ stijlPatch: { tekstKleur: e.target.value } })}
          />
        </label>

        <label className='sb-actie-kleur' title={uk ? 'Колір тла' : 'Achtergrondkleur'}>
          <Paintbrush size={13} />
          <input
            type='color'
            aria-label={uk ? 'Колір тла' : 'Achtergrondkleur'}
            value={/^#[0-9a-f]{6}$/i.test(bg) ? bg : '#ffffff'}
            onChange={(e) => onUpdateElement({ stijlPatch: { achtergrond: e.target.value } })}
          />
        </label>

        <button
          type='button'
          className={`sb-contrast-pil ${contrastOk ? 'is-ok' : 'is-laag'}`}
          title={contrastOk
            ? (uk ? `Контраст WCAG ${ratio.toFixed(1)}:1 у нормі` : `WCAG-contrast ${ratio.toFixed(1)}:1 is goed`)
            : (uk ? `Контраст ${ratio.toFixed(1)}:1 занизький — натисніть для автовиправлення` : `Contrast ${ratio.toFixed(1)}:1 te laag — klik om te herstellen`)}
          onClick={() => {
            if (!contrastOk) onUpdateElement({ stijlPatch: { tekstKleur: kiesContrastKleur(fg, bg, 4.6) } });
          }}
        >
          {contrastOk ? <CheckCircle2 size={13} /> : <Wand2 size={13} />}
          <span>{ratio.toFixed(1)}:1</span>
        </button>

        <div className='sb-actie-groep'>
          <button
            type='button'
            className={`sb-actie-icon ${element.stijl.tekstUitlijning === 'left' ? 'is-actief' : ''}`}
            aria-label={uk ? 'Ліворуч' : 'Links'}
            onClick={() => onUpdateElement({ stijlPatch: { tekstUitlijning: 'left' } })}
          ><AlignLeft size={14} /></button>
          <button
            type='button'
            className={`sb-actie-icon ${element.stijl.tekstUitlijning === 'center' ? 'is-actief' : ''}`}
            aria-label={uk ? 'По центру' : 'Gecentreerd'}
            onClick={() => onUpdateElement({ stijlPatch: { tekstUitlijning: 'center' } })}
          ><AlignCenter size={14} /></button>
          <button
            type='button'
            className={`sb-actie-icon ${element.stijl.tekstUitlijning === 'right' ? 'is-actief' : ''}`}
            aria-label={uk ? 'Праворуч' : 'Rechts'}
            onClick={() => onUpdateElement({ stijlPatch: { tekstUitlijning: 'right' } })}
          ><AlignRight size={14} /></button>
        </div>

        <label className='sb-actie-field' title={uk ? 'Заокруглення кутів (px)' : 'Hoekradius (px)'}>
          <span>R</span>
          <input
            type='number'
            className='sb-actie-num'
            aria-label={uk ? 'Заокруглення кутів (px)' : 'Hoekradius (px)'}
            min={0}
            max={999}
            value={element.stijl.straalPx ?? 12}
            onChange={(e) => onUpdateElement({ stijlPatch: { straalPx: Math.max(0, Math.min(999, Number(e.target.value) || 0)) } })}
          />
        </label>

        {(!smalScherm || smalUitgeklapt) && (
          <>
            <label className='sb-actie-field' title={uk ? 'Кут обертання (°)' : 'Rotatiehoek (°)'}>
              <RotateCw size={12} />
              <input
                type='number'
                className='sb-actie-num'
                aria-label={uk ? 'Кут обертання (°)' : 'Rotatiehoek (°)'}
                min={-180}
                max={180}
                value={element.stijl.rotatie ?? 0}
                onChange={(e) => onUpdateElement({ stijlPatch: { rotatie: Math.max(-180, Math.min(180, Number(e.target.value) || 0)) } })}
              />
            </label>

            {element.soort === 'afbeelding' && (
              <label className='sb-actie-field' title={uk ? 'Режим кадрування зображення' : 'Afbeelding bijsnijden'}>
                <Crop size={12} />
                <select
                  className='sb-actie-select'
                  aria-label={uk ? 'Режим кадрування' : 'Bijsnijmodus'}
                  value={element.stijl.afbeeldingModus ?? 'cover'}
                  onChange={(e) => onUpdateElement({ stijlPatch: { afbeeldingModus: e.target.value as ElementStijl['afbeeldingModus'] } })}
                >
                  <option value='cover'>{uk ? 'Кадрувати' : 'Cover'}</option>
                  <option value='contain'>{uk ? 'Вмістити' : 'Contain'}</option>
                  <option value='fill'>{uk ? 'Заповнити' : 'Fill'}</option>
                </select>
              </label>
            )}

            <button
              type='button'
              className={`sb-actie-icon ${element.stijl.vastgezet ? 'is-actief' : ''}`}
              title={element.stijl.vastgezet ? (uk ? 'Відкріпити з екрана' : 'Losmaken') : (uk ? 'Закріпити на екрані' : 'Vastzetten op scherm')}
              onClick={() => onUpdateElement({ stijlPatch: { vastgezet: element.stijl.vastgezet ? false : 'boven' } })}
            >
              {element.stijl.vastgezet ? <PinOff size={13} /> : <Pin size={13} />}
            </button>

            {isGroep && onOntgroepeer && (
              <button type='button' className='sb-actie-btn' onClick={onOntgroepeer}>
                <Ungroup size={13} /> {uk ? 'Розгрупувати' : 'Degroeperen'}
              </button>
            )}
          </>
        )}

        {element.soort === 'knop' && (
          <input
            type='text'
            className='sb-actie-url'
            placeholder={uk ? 'Посилання (#contact або https://…)' : 'Link (#contact of https://…)'}
            value={element.actie?.doel ?? ''}
            onChange={(e) => {
              const raw = e.target.value;
              const schoon = /^\s*(?:javascript|data|vbscript)\s*:/i.test(raw) ? '' : raw;
              onUpdateElement({
                actie: {
                  soort: schoon.startsWith('#') ? 'anker' : schoon.startsWith('/') ? 'pagina' : 'url',
                  doel: schoon.startsWith('http') ? veiligeHref(schoon) : schoon,
                },
              });
            }}
          />
        )}

        <button type='button' className='sb-actie-icon' title={uk ? 'Копіювати стиль (Alt+Shift+C)' : 'Stijl kopiëren (Alt+Shift+C)'} onClick={onKopieerStijl}>
          <ClipboardCopy size={14} />
        </button>
        {heeftStijlKopie && (
          <button type='button' className='sb-actie-icon' title={uk ? 'Вставити стиль' : 'Stijl plakken'} onClick={onPlakStijl}>
            <ClipboardPaste size={14} />
          </button>
        )}

        {smalScherm && (
          <button type='button' className='sb-actie-btn' onClick={() => setSmalUitgeklapt((v) => !v)}>
            {smalUitgeklapt ? (uk ? 'Менше' : 'Minder') : (uk ? 'Більше' : 'Meer')}
          </button>
        )}

        {renderApparaatEnOverlayBalk()}

        <button type='button' className='sb-actie-btn' onClick={onOpenVolledigeInspecteur}>
          <SlidersHorizontal size={14} /> {uk ? 'Усі варіанти' : 'Alle opties'}
        </button>
      </div>
    );
  }

  // Контекст вибраного розділу
  const kanVerwijderen = aantalSectiesOpPagina === undefined ? true : aantalSectiesOpPagina > 1;
  const isMaster = Boolean(sectie!.isMaster || sectie!.isGlobaal || sectie!.semantiek === 'header' || sectie!.semantiek === 'footer');

  return (
    <div className={`sb-actiebalk ${smalScherm ? 'is-smal-scherm' : ''}`} role='toolbar' aria-label={uk ? 'Контекстна панель розділу' : 'Sectiewerkbalk'}>
      <button type='button' className='sb-actie-ai-chip' onClick={() => onOpenAiVoorSelectie()}>
        <Sparkles size={14} /> {uk ? 'Чат із ШІ' : 'AI voor sectie'}
      </button>

      {isMaster && (
        <span className='sb-master-pil'>
          {sectie!.semantiek === 'header'
            ? (uk ? 'Шапка · Master' : 'Kop · Master')
            : sectie!.semantiek === 'footer'
              ? (uk ? 'Футер · Master' : 'Voettekst · Master')
              : 'Master'}
        </span>
      )}

      <div className='sb-actie-groep'>
        <button
          type='button'
          className={`sb-actie-icon ${sectie!.indeling === 'kolom' ? 'is-actief' : ''}`}
          title={uk ? 'Колонка' : 'Kolom'}
          onClick={() => onUpdateSectie({ indeling: 'kolom' })}
        ><Rows3 size={14} /></button>
        <button
          type='button'
          className={`sb-actie-icon ${sectie!.indeling === 'rij' ? 'is-actief' : ''}`}
          title={uk ? 'Рядок' : 'Rij'}
          onClick={() => onUpdateSectie({ indeling: 'rij' })}
        ><Columns3 size={14} /></button>
        <button
          type='button'
          className={`sb-actie-icon ${sectie!.indeling === 'raster' ? 'is-actief' : ''}`}
          title={uk ? 'Сітка карток' : 'Raster'}
          onClick={() => onUpdateSectie({ indeling: 'raster', kolommen: sectie!.kolommen ?? 3 })}
        ><LayoutGrid size={14} /></button>
        <button
          type='button'
          className={`sb-actie-icon ${sectie!.indeling === 'vrij' ? 'is-actief' : ''}`}
          title={uk ? 'Вільне полотно (перетягування будь-куди)' : 'Vrij doek (overal slepen)'}
          onClick={() => onUpdateSectie({ indeling: 'vrij' })}
        ><Move size={14} /></button>
      </div>

      {sectie!.indeling === 'raster' && (
        <label className='sb-actie-field' title={uk ? 'Кількість колонок' : 'Aantal kolommen'}>
          <span>{uk ? 'Кол.' : 'Kol.'}</span>
          <select
            className='sb-actie-select'
            aria-label={uk ? 'Кількість колонок' : 'Aantal kolommen'}
            value={sectie!.kolommen ?? 3}
            onChange={(e) => onUpdateSectie({ kolommen: Number(e.target.value) })}
          >
            {[1, 2, 3, 4, 5, 6].map((k) => <option key={k} value={k}>{k}</option>)}
          </select>
        </label>
      )}

      {(apparaat === 'tablet' || apparaat === 'telefoon') && (
        <button
          type='button'
          className='sb-actie-btn'
          title={uk ? `Авто-стек для ${APPARAAT_BREEDTES[apparaat]}px` : `Auto-stapel voor ${APPARAAT_BREEDTES[apparaat]}px`}
          onClick={() => {
            if (onAutoStapel) {
              onAutoStapel(apparaat);
            } else {
              const gestapeld = berekenAutoStapelVoorApparaat(sectie!, apparaat);
              onUpdateSectie(gestapeld);
            }
          }}
        >
          <Wand2 size={13} /> {uk ? 'Авто-стек' : 'Auto-stapel'} ({APPARAAT_BREEDTES[apparaat]}px)
        </button>
      )}

      <label className='sb-actie-kleur' title={uk ? 'Замінити тло розділу' : 'Sectie-achtergrond'}>
        <Paintbrush size={13} />
        <input
          type='color'
          aria-label={uk ? 'Колір тла розділу' : 'Sectie-achtergrondkleur'}
          value={/^#[0-9a-f]{6}$/i.test(sectie!.achtergrond) ? sectie!.achtergrond : '#ffffff'}
          onChange={(e) => onUpdateSectie({ achtergrond: e.target.value })}
        />
      </label>

      <label className='sb-actie-field' title={uk ? 'Вертикальний відступ (px)' : 'Verticale ruimte (px)'}>
        <span>Y</span>
        <input
          type='number'
          className='sb-actie-num'
          aria-label={uk ? 'Вертикальний відступ (px)' : 'Verticale ruimte (px)'}
          min={8}
          max={220}
          value={sectie!.paddingY}
          onChange={(e) => onUpdateSectie({ paddingY: Math.max(8, Math.min(220, Number(e.target.value) || 24)) })}
        />
      </label>

      <button
        type='button'
        className={`sb-actie-btn ${sectie!.verdelerOnder ? 'is-actief' : ''}`}
        onClick={() => onUpdateSectie({ verdelerOnder: !sectie!.verdelerOnder })}
      >
        {uk ? 'Роздільник' : 'Scheidingslijn'}
      </button>

      <button
        type='button'
        className='sb-actie-btn'
        onClick={() => onOpenAiVoorSelectie(uk ? 'Покращити макет і вирівнювання вибраного розділу' : 'Verbeter de indeling en uitlijning van deze sectie')}
      >
        <Wand2 size={14} /> {uk ? 'Покращити макет' : 'Indeling verbeteren'}
      </button>

      {onVerwijderSectie && (
        <button
          type='button'
          className='sb-actie-icon'
          disabled={!kanVerwijderen}
          title={kanVerwijderen
            ? (uk ? 'Видалити розділ' : 'Sectie verwijderen')
            : (uk
              ? 'Неможливо видалити або вирізати останній розділ сторінки.'
              : 'De laatste sectie van de pagina kan niet worden verwijderd of geknipt.')}
          onClick={() => kanVerwijderen && onVerwijderSectie(sectie!.id)}
        >
          <Trash2 size={13} />
        </button>
      )}

      {renderApparaatEnOverlayBalk()}

      <button type='button' className='sb-actie-btn' onClick={onOpenVolledigeInspecteur}>
        <SlidersHorizontal size={14} /> {uk ? 'Усі варіанти' : 'Alle opties'}
      </button>
    </div>
  );
}
