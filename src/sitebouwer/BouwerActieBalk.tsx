// SITEBOUWER-001 + SITEBOUWER-009 — контекстна підпанель дій (групування/розгрупування, 6-осьове вирівнювання + розподіл,
// режими накладеної сітки 4×2, лінійки, Авто-стек для мобільних екранів, швидкі налаштування стилю та WCAG-контраст).
import {
  AlignCenter, AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical,
  AlignHorizontalSpaceAround, AlignLeft, AlignRight, AlignStartHorizontal, AlignStartVertical,
  AlignVerticalSpaceAround, CheckCircle2, ClipboardCopy, ClipboardPaste, Columns3, Grid3x3,
  Group, LayoutGrid, Move, Paintbrush, Pencil, Rows3, Ruler, SlidersHorizontal, Sparkles,
  Ungroup, Wand2,
} from 'lucide-react';
import { berekenContrast, kiesContrastKleur } from '../../shared/sitebouwer-audit';
import {
  stijlVoorApparaat,
  veiligeHref,
  type BouwerApparaat,
  type BouwerTaal,
  type ElementStijl,
  type ElementStijlBasis,
  type OverlayRasterModus,
  type OverlayRasterZichtbaarheid,
  type OverlayRoosterInstelling,
  type SiteElement,
  type SiteSectie,
  type SiteThemaTokens,
  type UitlijnAs,
} from '../../shared/sitebouwer-model';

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
  // vNext опційні розширення (зворотно сумісні з Wave 1)
  apparaat?: BouwerApparaat;
  geselecteerdeElementIds?: string[];
  onGroepeer?: (sectieId: string, elementIds: string[]) => void;
  onDegroepeer?: (containerId: string) => void;
  onUitlijnen?: (sectieId: string, elementIds: string[], as: UitlijnAs) => void;
  onAutoStack?: (sectieId: string, apparaat: 'tablet' | 'telefoon') => void;
  overlayRooster?: OverlayRoosterInstelling;
  onChangeOverlayRooster?: (r: OverlayRoosterInstelling) => void;
  toonLinealen?: boolean;
  onToggleLinealen?: () => void;
}

export default function BouwerActieBalk({
  taal, thema, sectie, element, heeftStijlKopie,
  onUpdateSectie, onUpdateElement, onStartInlineEdit,
  onOpenAiVoorSelectie, onKopieerStijl, onPlakStijl, onOpenVolledigeInspecteur,
  apparaat = 'computer', geselecteerdeElementIds = [],
  onGroepeer, onDegroepeer, onUitlijnen, onAutoStack,
  overlayRooster, onChangeOverlayRooster, toonLinealen = false, onToggleLinealen,
}: BouwerActieBalkProps) {
  const uk = taal === 'uk';
  const multiIds = geselecteerdeElementIds.length > 0 ? geselecteerdeElementIds : (element ? [element.id] : []);

  const renderGridEnLineaalKnoppen = () => (
    <>
      {onChangeOverlayRooster && overlayRooster && (
        <div className='sb-actie-groep' title={uk ? 'Сітка полотна (4 режими × 2 видимості)' : 'Overlay-raster (4 modi × 2 zichtbaarheid)'}>
          <Grid3x3 size={13} />
          <select
            className='sb-actie-select'
            aria-label={uk ? 'Режим сітки' : 'Rastermodus'}
            value={overlayRooster.modus}
            onChange={(e) => onChangeOverlayRooster({ ...overlayRooster, modus: e.target.value as OverlayRasterModus })}
          >
            <option value='geen'>{uk ? 'Без сітки' : 'Geen raster'}</option>
            <option value='kolommen'>{uk ? 'Колонки (12)' : 'Kolommen (12)'}</option>
            <option value='blokken'>{uk ? 'Клітинка (24px)' : 'Blokken (24px)'}</option>
            <option value='stippen'>{uk ? 'Крапки (16px)' : 'Stippen (16px)'}</option>
          </select>
          <select
            className='sb-actie-select'
            aria-label={uk ? 'Видимість сітки' : 'Rasterzichtbaarheid'}
            value={overlayRooster.zichtbaarheid}
            onChange={(e) => onChangeOverlayRooster({ ...overlayRooster, zichtbaarheid: e.target.value as OverlayRasterZichtbaarheid })}
          >
            <option value='altijd'>{uk ? 'Завжди' : 'Altijd'}</option>
            <option value='tijdens_slepen'>{uk ? 'Під час перетягування' : 'Tijdens slepen'}</option>
          </select>
        </div>
      )}
      {onToggleLinealen && (
        <button
          type='button'
          className={`sb-actie-icon ${toonLinealen ? 'is-actief' : ''}`}
          title={uk ? 'Лінійки та напрямні (Rulers)' : 'Linialen en hulplijnen'}
          onClick={onToggleLinealen}
        >
          <Ruler size={14} />
        </button>
      )}
    </>
  );

  if (!sectie && !element) {
    return (
      <div className='sb-actiebalk is-leeg'>
        <span className='sb-actiebalk-hint'>
          {uk
            ? 'Клацніть будь-який розділ або елемент на полотні (або протягніть ласо), щоб змінити стиль, сітку чи макет.'
            : 'Klik op een sectie of element (of sleep een selectiekader) om stijl, raster of indeling te wijzigen.'}
        </span>
        {renderGridEnLineaalKnoppen()}
      </div>
    );
  }

  // Контекст вибраного елемента (або групи елементів)
  if (element) {
    const effStijl = stijlVoorApparaat(element.stijl, apparaat);
    const zetStijl = (patch: Partial<ElementStijlBasis>) => {
      if (!apparaat || apparaat === 'computer') {
        onUpdateElement({ stijlPatch: patch });
      } else {
        const prevPer = element.stijl.perApparaat ?? {};
        onUpdateElement({
          stijlPatch: {
            perApparaat: {
              ...prevPer,
              [apparaat]: { ...(prevPer[apparaat] ?? {}), ...patch },
            },
          },
        });
      }
    };
    const bg = effStijl.achtergrond && effStijl.achtergrond !== 'transparent'
      ? effStijl.achtergrond
      : (sectie?.achtergrond || thema.achtergrond);
    const fg = effStijl.tekstKleur || (element.soort === 'knop' ? '#ffffff' : (sectie?.tekstKleur || thema.tekst));
    const ratio = berekenContrast(fg, bg);
    const contrastOk = ratio >= 4.5;

    return (
      <div className='sb-actiebalk' role='toolbar' aria-label={uk ? 'Контекстна панель елемента' : 'Elementwerkbalk'}>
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
            min={11}
            max={120}
            value={effStijl.groottePx ?? 16}
            onChange={(e) => zetStijl({ groottePx: Math.max(11, Math.min(120, Number(e.target.value) || 16)) })}
          />
        </label>

        <label className='sb-actie-kleur' title={uk ? 'Колір тексту' : 'Tekstkleur'}>
          <span>A</span>
          <input
            type='color'
            value={/^#[0-9a-f]{6}$/i.test(fg) ? fg : '#0f172a'}
            onChange={(e) => zetStijl({ tekstKleur: e.target.value })}
          />
        </label>

        <label className='sb-actie-kleur' title={uk ? 'Колір тла' : 'Achtergrondkleur'}>
          <Paintbrush size={13} />
          <input
            type='color'
            value={/^#[0-9a-f]{6}$/i.test(bg) ? bg : '#ffffff'}
            onChange={(e) => zetStijl({ achtergrond: e.target.value })}
          />
        </label>

        <button
          type='button'
          className={`sb-contrast-pil ${contrastOk ? 'is-ok' : 'is-laag'}`}
          title={contrastOk
            ? (uk ? `Контраст WCAG ${ratio.toFixed(1)}:1 у нормі` : `WCAG-contrast ${ratio.toFixed(1)}:1 is goed`)
            : (uk ? `Контраст ${ratio.toFixed(1)}:1 занизький — натисніть для автовиправлення` : `Contrast ${ratio.toFixed(1)}:1 te laag — klik om te herstellen`)}
          onClick={() => {
            if (!contrastOk) zetStijl({ tekstKleur: kiesContrastKleur(fg, bg, 4.6) });
          }}
        >
          {contrastOk ? <CheckCircle2 size={13} /> : <Wand2 size={13} />}
          <span>{ratio.toFixed(1)}:1</span>
        </button>

        <div className='sb-actie-groep'>
          <button
            type='button'
            className={`sb-actie-icon ${effStijl.tekstUitlijning === 'left' ? 'is-actief' : ''}`}
            aria-label={uk ? 'Ліворуч' : 'Links'}
            onClick={() => zetStijl({ tekstUitlijning: 'left' })}
          ><AlignLeft size={14} /></button>
          <button
            type='button'
            className={`sb-actie-icon ${effStijl.tekstUitlijning === 'center' ? 'is-actief' : ''}`}
            aria-label={uk ? 'По центру' : 'Gecentreerd'}
            onClick={() => zetStijl({ tekstUitlijning: 'center' })}
          ><AlignCenter size={14} /></button>
          <button
            type='button'
            className={`sb-actie-icon ${effStijl.tekstUitlijning === 'right' ? 'is-actief' : ''}`}
            aria-label={uk ? 'Праворуч' : 'Rechts'}
            onClick={() => zetStijl({ tekstUitlijning: 'right' })}
          ><AlignRight size={14} /></button>
        </div>

        {/* Групування / Розгрупування та 6-осьове вирівнювання + розподіл X/Y */}
        {sectie && multiIds.length >= 2 && onGroepeer && (
          <button type='button' className='sb-actie-btn' onClick={() => onGroepeer(sectie.id, multiIds)}>
            <Group size={14} /> {uk ? `Група (${multiIds.length})` : `Groep (${multiIds.length})`}
          </button>
        )}
        {element.soort === 'container' && onDegroepeer && (
          <button type='button' className='sb-actie-btn' onClick={() => onDegroepeer(element.id)}>
            <Ungroup size={14} /> {uk ? 'Розгрупувати' : 'Degroeperen'}
          </button>
        )}
        {sectie && onUitlijnen && (
          <div className='sb-actie-groep' role='group' aria-label={uk ? 'Вирівнювання і розподіл' : 'Uitlijnen en verdelen'}>
            <button type='button' className='sb-actie-icon' title={uk ? 'Лівий край' : 'Links uitlijnen'} onClick={() => onUitlijnen(sectie.id, multiIds, 'links')}><AlignStartHorizontal size={13} /></button>
            <button type='button' className='sb-actie-icon' title={uk ? 'Центр X' : 'Midden X'} onClick={() => onUitlijnen(sectie.id, multiIds, 'middenX')}><AlignCenterHorizontal size={13} /></button>
            <button type='button' className='sb-actie-icon' title={uk ? 'Правий край' : 'Rechts uitlijnen'} onClick={() => onUitlijnen(sectie.id, multiIds, 'rechts')}><AlignEndHorizontal size={13} /></button>
            <button type='button' className='sb-actie-icon' title={uk ? 'Верхній край' : 'Boven uitlijnen'} onClick={() => onUitlijnen(sectie.id, multiIds, 'boven')}><AlignStartVertical size={13} /></button>
            <button type='button' className='sb-actie-icon' title={uk ? 'Центр Y' : 'Midden Y'} onClick={() => onUitlijnen(sectie.id, multiIds, 'middenY')}><AlignCenterVertical size={13} /></button>
            <button type='button' className='sb-actie-icon' title={uk ? 'Нижній край' : 'Onder uitlijnen'} onClick={() => onUitlijnen(sectie.id, multiIds, 'onder')}><AlignEndVertical size={13} /></button>
            {multiIds.length >= 2 && (
              <>
                <button type='button' className='sb-actie-icon' title={uk ? 'Розподілити по X' : 'Verdelen X'} onClick={() => onUitlijnen(sectie.id, multiIds, 'verdeelX')}><AlignHorizontalSpaceAround size={13} /></button>
                <button type='button' className='sb-actie-icon' title={uk ? 'Розподілити по Y' : 'Verdelen Y'} onClick={() => onUitlijnen(sectie.id, multiIds, 'verdeelY')}><AlignVerticalSpaceAround size={13} /></button>
              </>
            )}
          </div>
        )}

        <label className='sb-actie-field' title={uk ? 'Скруглення кутів (px)' : 'Hoekradius (px)'}>
          <span>R</span>
          <input
            type='number'
            min={0}
            max={999}
            value={effStijl.straalPx ?? 12}
            onChange={(e) => zetStijl({ straalPx: Math.max(0, Math.min(999, Number(e.target.value) || 0)) })}
          />
        </label>

        {element.soort === 'knop' && (
          <input
            type='text'
            className='sb-actie-url'
            placeholder={uk ? 'Посилання (#contact або https://…)' : 'Link (#contact of https://…)'}
            value={element.actie?.doel ?? ''}
            onChange={(e) => onUpdateElement({
              actie: {
                soort: e.target.value.startsWith('#') ? 'anker' : e.target.value.startsWith('/') ? 'pagina' : 'url',
                doel: e.target.value.startsWith('http') ? veiligeHref(e.target.value) : e.target.value,
              },
            })}
          />
        )}

        <button type='button' className='sb-actie-icon' title={uk ? 'Копіювати стиль' : 'Stijl kopiëren'} onClick={onKopieerStijl}>
          <ClipboardCopy size={14} />
        </button>
        {heeftStijlKopie && (
          <button type='button' className='sb-actie-icon' title={uk ? 'Вставити стиль' : 'Stijl plakken'} onClick={onPlakStijl}>
            <ClipboardPaste size={14} />
          </button>
        )}

        {renderGridEnLineaalKnoppen()}

        <button type='button' className='sb-actie-btn' onClick={onOpenVolledigeInspecteur}>
          <SlidersHorizontal size={14} /> {uk ? 'Усі варіанти' : 'Alle opties'}
        </button>
      </div>
    );
  }

  // Контекст вибраного розділу
  return (
    <div className='sb-actiebalk' role='toolbar' aria-label={uk ? 'Контекстна панель розділу' : 'Sectiewerkbalk'}>
      <button type='button' className='sb-actie-ai-chip' onClick={() => onOpenAiVoorSelectie()}>
        <Sparkles size={14} /> {uk ? 'Чат із ШІ' : 'AI voor sectie'}
      </button>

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

      <label className='sb-actie-kleur' title={uk ? 'Замінити тло розділу' : 'Sectie-achtergrond'}>
        <Paintbrush size={13} />
        <input
          type='color'
          value={/^#[0-9a-f]{6}$/i.test(sectie!.achtergrond) ? sectie!.achtergrond : '#ffffff'}
          onChange={(e) => onUpdateSectie({ achtergrond: e.target.value })}
        />
      </label>

      <label className='sb-actie-field' title={uk ? 'Вертикальний відступ (px)' : 'Verticale ruimte (px)'}>
        <span>Y</span>
        <input
          type='number'
          min={8}
          max={220}
          value={sectie!.paddingY}
          onChange={(e) => onUpdateSectie({ paddingY: Math.max(8, Math.min(220, Number(e.target.value) || 24)) })}
        />
      </label>

      {apparaat !== 'computer' && onAutoStack && (
        <button type='button' className='sb-actie-btn' onClick={() => onAutoStack(sectie!.id, apparaat)}>
          <Sparkles size={14} /> {uk ? 'Авто-стек' : 'Auto-stapel'}
        </button>
      )}

      <button
        type='button'
        className={`sb-actie-btn ${sectie!.verdelerOnder ? 'is-actief' : ''}`}
        onClick={() => onUpdateSectie({ verdelerOnder: !sectie!.verdelerOnder })}
      >
        {uk ? 'Розділювач' : 'Scheidingslijn'}
      </button>

      <button
        type='button'
        className='sb-actie-btn'
        onClick={() => onOpenAiVoorSelectie(uk ? 'Покращити макет і вирівнювання вибраного розділу' : 'Verbeter de indeling en uitlijning van deze sectie')}
      >
        <Wand2 size={14} /> {uk ? 'Покращити макет' : 'Indeling verbeteren'}
      </button>

      {renderGridEnLineaalKnoppen()}

      <button type='button' className='sb-actie-btn' onClick={onOpenVolledigeInspecteur}>
        <SlidersHorizontal size={14} /> {uk ? 'Усі варіанти' : 'Alle opties'}
      </button>
    </div>
  );
}
