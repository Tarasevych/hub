// SITEBOUWER-008 (`SB-VNEXT-09`, `SB-VNEXT-10`) — повне контекстне меню правої кнопки миші (`ПКМ`)
// для елемента й розділу з повним набором дій та захищеним блокуванням видалення/вирізання останнього розділу.
import { useEffect } from 'react';
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignStartHorizontal,
  AlignStartVertical,
  ArrowDown,
  ArrowUp,
  BringToFront,
  ClipboardCopy,
  ClipboardPaste,
  Copy,
  CopyPlus,
  Group,
  Pencil,
  Pin,
  PinOff,
  Scissors,
  SendToBack,
  Trash2,
  Ungroup,
} from 'lucide-react';
import type { BouwerTaal, SiteElement, SiteSectie } from '../../shared/sitebouwer-model';
import {
  verwijderSectieMetBescherming,
  type UitlijnAs,
} from '../../shared/sitebouwer-transacties';

export interface RechterMenuStaat {
  x: number;
  y: number;
  sectieId: string;
  elementId?: string;
}

export interface SectieVerwijderStaat {
  magVerwijderen: boolean;
  code?: 'MAG_LAATSTE_SECTIE_NIET_VERWIJDEREN' | 'SECTIE_NIET_GEVONDEN';
  reden: string;
  redenUk: string;
  redenNl: string;
}

/** Визначає через `verwijderSectieMetBescherming`, чи дозволено видаляти або вирізати розділ, із двомовною підказкою. */
export function bepaalSectieVerwijderStaat(
  secties: readonly SiteSectie[],
  sectieId: string,
  taal: BouwerTaal,
): SectieVerwijderStaat {
  const probeer = verwijderSectieMetBescherming(secties, sectieId);
  if (probeer.ok) {
    return {
      magVerwijderen: true,
      reden: '',
      redenUk: '',
      redenNl: '',
    };
  }
  return {
    magVerwijderen: false,
    code: probeer.code,
    reden: probeer.melding[taal],
    redenUk: probeer.melding.uk,
    redenNl: probeer.melding.nl,
  };
}

/** Обмежує координати контекстного меню всередині видимої рамки полотна. */
export function klemContextMenuPositie(
  x: number,
  y: number,
  containerBreedte = 960,
  containerHoogte = 640,
): { x: number; y: number } {
  const maxX = Math.max(24, containerBreedte - 252);
  const maxY = Math.max(24, containerHoogte - 340);
  return {
    x: Math.max(8, Math.min(maxX, Math.round(x))),
    y: Math.max(8, Math.min(maxY, Math.round(y))),
  };
}

export interface BouwerRechterMenuProps {
  taal: BouwerTaal;
  menu: RechterMenuStaat;
  secties: readonly SiteSectie[];
  actieveSectie: SiteSectie | null;
  actiefElement: SiteElement | null;
  geselecteerdeIds: readonly string[];
  heeftElementKlembord: boolean;
  heeftStijlKopie: boolean;
  containerBreedte?: number;
  containerHoogte?: number;
  onSluiten: () => void;
  onStartInlineEdit?: (elId: string) => void;
  onKnipElement: (elId: string) => void;
  onKopieerElement: (elId: string) => void;
  onPlakElement: (sectieId: string) => void;
  onDupliceerElement: (elId: string) => void;
  onVerwijderElement: (elId: string) => void;
  onKopieerStijl: (elId: string) => void;
  onPlakStijl: (elId: string) => void;
  onToggleVastzetten: (elId: string) => void;
  onLaagNaarVoren: (sectieId: string, elId: string) => void;
  onLaagNaarAchteren: (sectieId: string, elId: string) => void;
  onUitlijn: (as: UitlijnAs) => void;
  onGroepeer: () => void;
  onOntgroepeer: (containerId: string) => void;
  onVerplaatsSectie: (sectieId: string, richting: -1 | 1) => void;
  onDupliceerSectie: (sectieId: string) => void;
  onKnipSectie?: (sectieId: string) => void;
  onVerwijderSectie: (sectieId: string) => void;
}

const TEKST_BEWERKBAAR = new Set<SiteElement['soort']>(['kop', 'tekst', 'knop', 'kaart', 'vorm']);

export default function BouwerRechterMenu({
  taal,
  menu,
  secties,
  actieveSectie,
  actiefElement,
  geselecteerdeIds,
  heeftElementKlembord,
  heeftStijlKopie,
  containerBreedte,
  containerHoogte,
  onSluiten,
  onStartInlineEdit,
  onKnipElement,
  onKopieerElement,
  onPlakElement,
  onDupliceerElement,
  onVerwijderElement,
  onKopieerStijl,
  onPlakStijl,
  onToggleVastzetten,
  onLaagNaarVoren,
  onLaagNaarAchteren,
  onUitlijn,
  onGroepeer,
  onOntgroepeer,
  onVerplaatsSectie,
  onDupliceerSectie,
  onKnipSectie,
  onVerwijderSectie,
}: BouwerRechterMenuProps) {
  const uk = taal === 'uk';
  const sectieIdx = secties.findIndex((s) => s.id === menu.sectieId);
  const bescherming = bepaalSectieVerwijderStaat(secties, menu.sectieId, taal);
  const pos = klemContextMenuPositie(menu.x, menu.y, containerBreedte, containerHoogte);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onSluiten();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onSluiten]);

  const kanGroepeer = geselecteerdeIds.length >= 2;
  const kanOntgroepeer = actiefElement?.soort === 'container' && Boolean(actiefElement.kinderen?.length);
  const isVastgezet = Boolean(actiefElement?.stijl.vastgezet);

  return (
    <div
      className='sb-ctx-menu is-vnext'
      role='menu'
      aria-label={menu.elementId ? (uk ? 'Контекстне меню елемента' : 'Contextmenu element') : (uk ? 'Контекстне меню розділу' : 'Contextmenu sectie')}
      style={{ left: `${pos.x}px`, top: `${pos.y}px` }}
      onClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className='sb-ctx-kop'>
        <strong>
          {menu.elementId && actiefElement
            ? (actiefElement.naam || actiefElement.soort)
            : (actieveSectie?.naam || (uk ? 'Розділ' : 'Sectie'))}
        </strong>
        {(actieveSectie?.isMaster || actieveSectie?.isGlobaal) && (
          <em className='sb-master-pil'>{uk ? 'Наскрізний блок' : 'Globaal blok'}</em>
        )}
      </div>

      {menu.elementId && actiefElement ? (
        <>
          {TEKST_BEWERKBAAR.has(actiefElement.soort) && onStartInlineEdit && (
            <button
              type='button'
              role='menuitem'
              onClick={() => { onStartInlineEdit(actiefElement.id); onSluiten(); }}
            >
              <Pencil size={13} />
              <span>{uk ? 'Редагувати текст' : 'Tekst bewerken'}</span>
            </button>
          )}

          <button type='button' role='menuitem' onClick={() => { onKnipElement(actiefElement.id); onSluiten(); }}>
            <Scissors size={13} />
            <span>{uk ? 'Вирізати' : 'Knippen'}</span>
            <kbd className='sb-ctx-korting'>Ctrl+X</kbd>
          </button>

          <button type='button' role='menuitem' onClick={() => { onKopieerElement(actiefElement.id); onSluiten(); }}>
            <Copy size={13} />
            <span>{uk ? 'Копіювати' : 'Kopiëren'}</span>
            <kbd className='sb-ctx-korting'>Ctrl+C</kbd>
          </button>

          <button
            type='button'
            role='menuitem'
            disabled={!heeftElementKlembord}
            onClick={() => { onPlakElement(menu.sectieId); onSluiten(); }}
          >
            <ClipboardPaste size={13} />
            <span>{uk ? 'Вставити' : 'Plakken'}</span>
            <kbd className='sb-ctx-korting'>Ctrl+V</kbd>
          </button>

          <button type='button' role='menuitem' onClick={() => { onDupliceerElement(actiefElement.id); onSluiten(); }}>
            <CopyPlus size={13} />
            <span>{uk ? 'Дублювати' : 'Dupliceren'}</span>
            <kbd className='sb-ctx-korting'>Ctrl+D</kbd>
          </button>

          <hr className='sb-ctx-scheider' />

          <button type='button' role='menuitem' onClick={() => { onKopieerStijl(actiefElement.id); onSluiten(); }}>
            <ClipboardCopy size={13} />
            <span>{uk ? 'Копіювати стиль' : 'Stijl kopiëren'}</span>
            <kbd className='sb-ctx-korting'>Alt+Shift+C</kbd>
          </button>

          <button
            type='button'
            role='menuitem'
            disabled={!heeftStijlKopie}
            onClick={() => { onPlakStijl(actiefElement.id); onSluiten(); }}
          >
            <ClipboardPaste size={13} />
            <span>{uk ? 'Вставити стиль' : 'Stijl plakken'}</span>
          </button>

          <button type='button' role='menuitem' onClick={() => { onToggleVastzetten(actiefElement.id); onSluiten(); }}>
            {isVastgezet ? <PinOff size={13} /> : <Pin size={13} />}
            <span>
              {isVastgezet
                ? (uk ? 'Відкріпити з екрана' : 'Losmaken van scherm')
                : (uk ? 'Закріпити на екрані' : 'Vastzetten op scherm')}
            </span>
          </button>

          <hr className='sb-ctx-scheider' />

          <div className='sb-ctx-rij-sub' role='group' aria-label={uk ? 'Упорядкувати шари' : 'Lagen ordenen'}>
            <button
              type='button'
              title={uk ? 'Перемістити вперед' : 'Naar voren'}
              onClick={() => { onLaagNaarVoren(menu.sectieId, actiefElement.id); onSluiten(); }}
            >
              <BringToFront size={13} /> {uk ? 'Вперед' : 'Voor'}
            </button>
            <button
              type='button'
              title={uk ? 'Перемістити назад' : 'Naar achteren'}
              onClick={() => { onLaagNaarAchteren(menu.sectieId, actiefElement.id); onSluiten(); }}
            >
              <SendToBack size={13} /> {uk ? 'Назад' : 'Achter'}
            </button>
          </div>

          <div className='sb-ctx-rij-sub' role='group' aria-label={uk ? 'Вирівняти' : 'Uitlijnen'}>
            <button type='button' title={uk ? 'Вирівняти ліворуч' : 'Links'} onClick={() => { onUitlijn('links'); onSluiten(); }}><AlignStartVertical size={12} /></button>
            <button type='button' title={uk ? 'По центру по горизонталі' : 'Midden X'} onClick={() => { onUitlijn('midden_x'); onSluiten(); }}><AlignCenterVertical size={12} /></button>
            <button type='button' title={uk ? 'Вирівняти праворуч' : 'Rechts'} onClick={() => { onUitlijn('rechts'); onSluiten(); }}><AlignEndVertical size={12} /></button>
            <button type='button' title={uk ? 'Вирівняти зверху' : 'Boven'} onClick={() => { onUitlijn('boven'); onSluiten(); }}><AlignStartHorizontal size={12} /></button>
            <button type='button' title={uk ? 'По центру по вертикалі' : 'Midden Y'} onClick={() => { onUitlijn('midden_y'); onSluiten(); }}><AlignCenterHorizontal size={12} /></button>
            <button type='button' title={uk ? 'Вирівняти знизу' : 'Onder'} onClick={() => { onUitlijn('onder'); onSluiten(); }}><AlignEndHorizontal size={12} /></button>
          </div>

          {kanGroepeer && (
            <button type='button' role='menuitem' onClick={() => { onGroepeer(); onSluiten(); }}>
              <Group size={13} />
              <span>{uk ? 'Згрупувати виділене' : 'Selectie groeperen'}</span>
            </button>
          )}
          {kanOntgroepeer && (
            <button type='button' role='menuitem' onClick={() => { onOntgroepeer(actiefElement.id); onSluiten(); }}>
              <Ungroup size={13} />
              <span>{uk ? 'Розгрупувати контейнер' : 'Container degroeperen'}</span>
            </button>
          )}

          <hr className='sb-ctx-scheider' />

          <button type='button' role='menuitem' className='is-gevaar' onClick={() => { onVerwijderElement(actiefElement.id); onSluiten(); }}>
            <Trash2 size={13} />
            <span>{uk ? 'Видалити елемент' : 'Element verwijderen'}</span>
            <kbd className='sb-ctx-korting'>Del</kbd>
          </button>
        </>
      ) : (
        <>
          <button
            type='button'
            role='menuitem'
            disabled={!heeftElementKlembord}
            onClick={() => { onPlakElement(menu.sectieId); onSluiten(); }}
          >
            <ClipboardPaste size={13} />
            <span>{uk ? 'Вставити елемент' : 'Element plakken'}</span>
            <kbd className='sb-ctx-korting'>Ctrl+V</kbd>
          </button>

          <button
            type='button'
            role='menuitem'
            disabled={sectieIdx <= 0}
            onClick={() => { onVerplaatsSectie(menu.sectieId, -1); onSluiten(); }}
          >
            <ArrowUp size={13} />
            <span>{uk ? 'Перемістити розділ угору' : 'Sectie omhoog'}</span>
          </button>

          <button
            type='button'
            role='menuitem'
            disabled={sectieIdx < 0 || sectieIdx >= secties.length - 1}
            onClick={() => { onVerplaatsSectie(menu.sectieId, 1); onSluiten(); }}
          >
            <ArrowDown size={13} />
            <span>{uk ? 'Перемістити розділ униз' : 'Sectie omlaag'}</span>
          </button>

          <button type='button' role='menuitem' onClick={() => { onDupliceerSectie(menu.sectieId); onSluiten(); }}>
            <CopyPlus size={13} />
            <span>{uk ? 'Дублювати розділ' : 'Sectie dupliceren'}</span>
          </button>

          <hr className='sb-ctx-scheider' />

          <button
            type='button'
            role='menuitem'
            className={!bescherming.magVerwijderen ? 'sb-ctx-geblokkeerd' : ''}
            disabled={!bescherming.magVerwijderen}
            title={!bescherming.magVerwijderen ? `${bescherming.redenUk} / ${bescherming.redenNl}` : undefined}
            onClick={() => {
              if (!bescherming.magVerwijderen) return;
              if (onKnipSectie) onKnipSectie(menu.sectieId);
              else onVerwijderSectie(menu.sectieId);
              onSluiten();
            }}
          >
            <Scissors size={13} />
            <span>{uk ? 'Вирізати розділ' : 'Sectie knippen'}</span>
          </button>

          <button
            type='button'
            role='menuitem'
            className={`is-gevaar ${!bescherming.magVerwijderen ? 'sb-ctx-geblokkeerd' : ''}`}
            disabled={!bescherming.magVerwijderen}
            title={!bescherming.magVerwijderen ? `${bescherming.redenUk} / ${bescherming.redenNl}` : undefined}
            onClick={() => {
              if (!bescherming.magVerwijderen) return;
              onVerwijderSectie(menu.sectieId);
              onSluiten();
            }}
          >
            <Trash2 size={13} />
            <span>{uk ? 'Видалити розділ' : 'Sectie verwijderen'}</span>
          </button>

          {!bescherming.magVerwijderen && (
            <div className='sb-ctx-waarschuwing' role='note'>
              {bescherming.reden}
            </div>
          )}
        </>
      )}
    </div>
  );
}
