// SITEBOUWER-009 — контекстне меню правого кліку для розділів та елементів (SB-VNEXT-08).
// Використовує лише абсолютне позиціювання всередині полотна.
import { useEffect } from 'react';
import {
  AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical,
  AlignStartHorizontal, AlignStartVertical, ArrowDown, ArrowUp, ClipboardCopy,
  ClipboardPaste, Copy, EyeOff, Group, Layers, Pencil, Pin, Scissors, Sparkles,
  Trash2, Ungroup,
} from 'lucide-react';
import type { BouwerTaal, SiteElement, UitlijnAs } from '../../shared/sitebouwer-model';

export interface BouwerSnelMenuProps {
  taal: BouwerTaal;
  x: number;
  y: number;
  sectieId: string;
  elementId?: string;
  elementSoort?: SiteElement['soort'];
  sectieIndex?: number;
  totaalSecties?: number;
  sectieVerborgenOpApparaat?: boolean;
  sectieVastgepind?: boolean;
  elementVerborgenOpApparaat?: boolean;
  elementVastgepind?: boolean;
  geselecteerdeAantal?: number;
  heeftElementKopie?: boolean;
  heeftStijlKopie?: boolean;
  onSluiten: () => void;
  onBewerkTekst?: (elId: string) => void;
  onKnippen?: (elId: string) => void;
  onKopieerElement?: (elId: string) => void;
  onPlakElement?: (sectieId: string) => void;
  onDupliceerElement?: (elId: string) => void;
  onGroepeer?: (sectieId: string) => void;
  onDegroepeer?: (containerId: string) => void;
  onUitlijnen?: (sectieId: string, as: UitlijnAs) => void;
  onKopieerStijl?: (elId: string) => void;
  onPlakStijl?: (elId: string) => void;
  onZIndexStap?: (elId: string, delta: 1 | -1) => void;
  onTogglePinElement?: (elId: string) => void;
  onToggleVerbergElement?: (elId: string) => void;
  onVerwijderElement?: (elId: string) => void;
  onDupliceerSectie?: (sectieId: string) => void;
  onVerplaatsSectie?: (sectieId: string, dir: -1 | 1) => void;
  onToggleVerbergSectie?: (sectieId: string) => void;
  onTogglePinSectie?: (sectieId: string) => void;
  onVerwijderSectie?: (sectieId: string) => void;
  onVraagAi?: (sectieId: string, elId?: string) => void;
}

export function kanSectieVerwijderen(totaalSecties?: number): boolean {
  return (totaalSecties ?? 2) > 1;
}

export default function BouwerSnelMenu({
  taal,
  x,
  y,
  sectieId,
  elementId,
  elementSoort,
  sectieIndex = 0,
  totaalSecties = 2,
  sectieVerborgenOpApparaat = false,
  sectieVastgepind = false,
  elementVerborgenOpApparaat = false,
  elementVastgepind = false,
  geselecteerdeAantal = 1,
  heeftElementKopie = false,
  heeftStijlKopie = false,
  onSluiten,
  onBewerkTekst,
  onKnippen,
  onKopieerElement,
  onPlakElement,
  onDupliceerElement,
  onGroepeer,
  onDegroepeer,
  onUitlijnen,
  onKopieerStijl,
  onPlakStijl,
  onZIndexStap,
  onTogglePinElement,
  onToggleVerbergElement,
  onVerwijderElement,
  onDupliceerSectie,
  onVerplaatsSectie,
  onToggleVerbergSectie,
  onTogglePinSectie,
  onVerwijderSectie,
  onVraagAi,
}: BouwerSnelMenuProps) {
  const uk = taal === 'uk';
  const magSectieWeg = kanSectieVerwijderen(totaalSecties);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onSluiten();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onSluiten]);

  const sluitEn = (fn?: () => void) => {
    if (fn) fn();
    onSluiten();
  };

  return (
    <div
      className='sb-ctx-menu sb-snelmenu'
      role='menu'
      aria-label={elementId ? (uk ? 'Меню елемента' : 'Elementmenu') : (uk ? 'Меню розділу' : 'Sectiemenu')}
      style={{ left: `${Math.max(8, x)}px`, top: `${Math.max(8, y)}px` }}
      onClick={(e) => e.stopPropagation()}
    >
      {elementId ? (
        <>
          {onBewerkTekst && (
            <button type='button' role='menuitem' onClick={() => sluitEn(() => onBewerkTekst(elementId))}>
              <Pencil size={13} /> <span>{uk ? 'Редагувати текст' : 'Tekst bewerken'}</span>
            </button>
          )}
          {onKnippen && (
            <button type='button' role='menuitem' onClick={() => sluitEn(() => onKnippen(elementId))}>
              <Scissors size={13} /> <span>{uk ? 'Вирізати' : 'Knippen'}</span>
            </button>
          )}
          {onKopieerElement && (
            <button type='button' role='menuitem' onClick={() => sluitEn(() => onKopieerElement(elementId))}>
              <Copy size={13} /> <span>{uk ? 'Копіювати' : 'Kopiëren'}</span>
            </button>
          )}
          {onPlakElement && (
            <button
              type='button'
              role='menuitem'
              disabled={!heeftElementKopie}
              onClick={() => sluitEn(() => onPlakElement(sectieId))}
            >
              <ClipboardPaste size={13} /> <span>{uk ? 'Вставити' : 'Plakken'}</span>
            </button>
          )}
          {onDupliceerElement && (
            <button type='button' role='menuitem' onClick={() => sluitEn(() => onDupliceerElement(elementId))}>
              <Copy size={13} /> <span>{uk ? 'Дублювати' : 'Dupliceren'}</span>
            </button>
          )}

          {(onGroepeer || (elementSoort === 'container' && onDegroepeer)) && (
            <div className='sb-snelmenu-scheiding' />
          )}

          {onGroepeer && geselecteerdeAantal >= 2 && (
            <button type='button' role='menuitem' onClick={() => sluitEn(() => onGroepeer(sectieId))}>
              <Group size={13} /> <span>{uk ? 'Згрупувати вибране' : 'Groeperen'}</span>
            </button>
          )}
          {elementSoort === 'container' && onDegroepeer && (
            <button type='button' role='menuitem' onClick={() => sluitEn(() => onDegroepeer(elementId))}>
              <Ungroup size={13} /> <span>{uk ? 'Розгрупувати' : 'Degroeperen'}</span>
            </button>
          )}

          {onUitlijnen && (
            <div className='sb-snelmenu-uitlijn' role='group' aria-label={uk ? 'Вирівнювання' : 'Uitlijnen'}>
              <span className='sb-snelmenu-kop'>{uk ? 'Вирівняти (6 осей)' : 'Uitlijnen (6 assen)'}</span>
              <div className='sb-snelmenu-knoppenrij'>
                <button type='button' title={uk ? 'Ліворуч' : 'Links'} onClick={() => sluitEn(() => onUitlijnen(sectieId, 'links'))}><AlignStartHorizontal size={12} /></button>
                <button type='button' title={uk ? 'Центр X' : 'Midden X'} onClick={() => sluitEn(() => onUitlijnen(sectieId, 'middenX'))}><AlignCenterHorizontal size={12} /></button>
                <button type='button' title={uk ? 'Праворуч' : 'Rechts'} onClick={() => sluitEn(() => onUitlijnen(sectieId, 'rechts'))}><AlignEndHorizontal size={12} /></button>
                <button type='button' title={uk ? 'Зверху' : 'Boven'} onClick={() => sluitEn(() => onUitlijnen(sectieId, 'boven'))}><AlignStartVertical size={12} /></button>
                <button type='button' title={uk ? 'Центр Y' : 'Midden Y'} onClick={() => sluitEn(() => onUitlijnen(sectieId, 'middenY'))}><AlignCenterVertical size={12} /></button>
                <button type='button' title={uk ? 'Знизу' : 'Onder'} onClick={() => sluitEn(() => onUitlijnen(sectieId, 'onder'))}><AlignEndVertical size={12} /></button>
              </div>
            </div>
          )}

          <div className='sb-snelmenu-scheiding' />

          {onKopieerStijl && (
            <button type='button' role='menuitem' onClick={() => sluitEn(() => onKopieerStijl(elementId))}>
              <ClipboardCopy size={13} /> <span>{uk ? 'Копіювати стиль' : 'Kopieer stijl'}</span>
            </button>
          )}
          {onPlakStijl && (
            <button
              type='button'
              role='menuitem'
              disabled={!heeftStijlKopie}
              onClick={() => sluitEn(() => onPlakStijl(elementId))}
            >
              <ClipboardPaste size={13} /> <span>{uk ? 'Вставити стиль' : 'Plak stijl'}</span>
            </button>
          )}
          {onZIndexStap && (
            <>
              <button type='button' role='menuitem' onClick={() => sluitEn(() => onZIndexStap(elementId, 1))}>
                <Layers size={13} /> <span>{uk ? 'На передній план' : 'Naar voren'}</span>
              </button>
              <button type='button' role='menuitem' onClick={() => sluitEn(() => onZIndexStap(elementId, -1))}>
                <Layers size={13} /> <span>{uk ? 'На задній план' : 'Naar achteren'}</span>
              </button>
            </>
          )}
          {onTogglePinElement && (
            <button type='button' role='menuitem' onClick={() => sluitEn(() => onTogglePinElement(elementId))}>
              <Pin size={13} />
              <span>
                {elementVastgepind
                  ? (uk ? 'Відкріпити (Sticky)' : 'Losmaken (Sticky)')
                  : (uk ? 'Закріпити (Sticky/Pin)' : 'Vastpinnen (Sticky/Pin)')}
              </span>
            </button>
          )}
          {onToggleVerbergElement && (
            <button type='button' role='menuitem' onClick={() => sluitEn(() => onToggleVerbergElement(elementId))}>
              <EyeOff size={13} />
              <span>
                {elementVerborgenOpApparaat
                  ? (uk ? 'Показати на екрані' : 'Toon op apparaat')
                  : (uk ? 'Приховати на екрані' : 'Verberg op apparaat')}
              </span>
            </button>
          )}
          {onVraagAi && (
            <button type='button' role='menuitem' onClick={() => sluitEn(() => onVraagAi(sectieId, elementId))}>
              <Sparkles size={13} /> <span>{uk ? 'Запитати ШІ-асистента' : 'Vraag AI-assistent'}</span>
            </button>
          )}
          {onVerwijderElement && (
            <>
              <div className='sb-snelmenu-scheiding' />
              <button type='button' role='menuitem' className='is-gevaar' onClick={() => sluitEn(() => onVerwijderElement(elementId))}>
                <Trash2 size={13} /> <span>{uk ? 'Видалити' : 'Verwijder'}</span>
              </button>
            </>
          )}
        </>
      ) : (
        <>
          {onDupliceerSectie && (
            <button type='button' role='menuitem' onClick={() => sluitEn(() => onDupliceerSectie(sectieId))}>
              <Copy size={13} /> <span>{uk ? 'Дублювати розділ' : 'Dupliceer sectie'}</span>
            </button>
          )}
          {onVerplaatsSectie && (
            <>
              <button
                type='button'
                role='menuitem'
                disabled={sectieIndex <= 0}
                onClick={() => sluitEn(() => onVerplaatsSectie(sectieId, -1))}
              >
                <ArrowUp size={13} /> <span>{uk ? 'Перемістити вгору' : 'Omhoog'}</span>
              </button>
              <button
                type='button'
                role='menuitem'
                disabled={sectieIndex >= totaalSecties - 1}
                onClick={() => sluitEn(() => onVerplaatsSectie(sectieId, 1))}
              >
                <ArrowDown size={13} /> <span>{uk ? 'Перемістити вниз' : 'Omlaag'}</span>
              </button>
            </>
          )}
          {onToggleVerbergSectie && (
            <button type='button' role='menuitem' onClick={() => sluitEn(() => onToggleVerbergSectie(sectieId))}>
              <EyeOff size={13} />
              <span>
                {sectieVerborgenOpApparaat
                  ? (uk ? 'Показати на екрані' : 'Toon op apparaat')
                  : (uk ? 'Приховати на екрані' : 'Verberg op apparaat')}
              </span>
            </button>
          )}
          {onTogglePinSectie && (
            <button type='button' role='menuitem' onClick={() => sluitEn(() => onTogglePinSectie(sectieId))}>
              <Pin size={13} />
              <span>
                {sectieVastgepind
                  ? (uk ? 'Відкріпити розділ' : 'Sectie losmaken')
                  : (uk ? 'Закріпити на екрані (Pin/Sticky)' : 'Vastpinnen op scherm (Pin/Sticky)')}
              </span>
            </button>
          )}
          {onPlakElement && (
            <button
              type='button'
              role='menuitem'
              disabled={!heeftElementKopie}
              onClick={() => sluitEn(() => onPlakElement(sectieId))}
            >
              <ClipboardPaste size={13} /> <span>{uk ? 'Вставити елемент' : 'Plakken'}</span>
            </button>
          )}
          {onVraagAi && (
            <button type='button' role='menuitem' onClick={() => sluitEn(() => onVraagAi(sectieId))}>
              <Sparkles size={13} /> <span>{uk ? 'Запитати ШІ-асистента' : 'Vraag AI-assistent'}</span>
            </button>
          )}
          {onVerwijderSectie && (
            <>
              <div className='sb-snelmenu-scheiding' />
              <button
                type='button'
                role='menuitem'
                className='is-gevaar'
                disabled={!magSectieWeg}
                title={!magSectieWeg
                  ? (uk ? 'Не можна видалити єдиний розділ на сторінці' : 'De laatste sectie op een pagina kan niet worden verwijderd')
                  : (uk ? 'Видалити розділ' : 'Verwijder sectie')}
                onClick={() => magSectieWeg && sluitEn(() => onVerwijderSectie(sectieId))}
              >
                <Trash2 size={13} /> <span>{uk ? 'Видалити розділ' : 'Verwijder sectie'}</span>
              </button>
            </>
          )}
        </>
      )}
    </div>
  );
}
