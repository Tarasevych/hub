// SITEBOUWER-008 — повноцінний живий візуальний редактор нашого існуючого сайту Mijn Ruimte.
// Працює поверх будь-якої служби та вкладки (hub, ai, mail, cloud, github, crm, huis, identity, api, admin, mcp…):
// безпечне редагування складених заголовків і кнопок, 6-акордеонні швидкі стилі, перетягування X/Y, порядок,
// 5 слотів вставки з каталогом готових розділів, власні сторінки порталу, каскад палітри бренду, інспектор правок,
// історія ревізій, плаваюча панель інлайн-редагування та чистий режим «Очима відвідувача».
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import './sitebouwer.css';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Check,
  Code2,
  Columns3,
  Crosshair,
  Eye,
  EyeOff,
  History,
  Italic,
  Layers,
  LayoutGrid,
  Link2,
  Monitor,
  Move,
  Paintbrush,
  PanelLeft,
  Pencil,
  Plus,
  Redo2,
  Rocket,
  RotateCcw,
  Rows3,
  Save,
  Search,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Tablet,
  Trash2,
  Undo2,
  Wand2,
  X,
} from 'lucide-react';
import { berekenContrast, kiesContrastKleur } from '../../shared/sitebouwer-audit';
import { evalueerMerkContrast, herstelKleurContrastEenKlik, themaNaarMerkSysteem } from '../../shared/sitebouwer-merk';
import { MENU_CATALOG } from '../menu-voorkeuren';
import { serviceTabLabel } from '../dienst-tab-labels';
import {
  HOST_SLOT_LABELS,
  HOST_SLOT_VOLGORDE,
  HOST_VNEXT_SECTIE_CATALOGUS,
  haalHostPagina,
  herstelHostPagina,
  maakHostPaginaSleutel,
  maakHostSectieVanCatalogus,
  maakLeegHostOntwerp,
  pasHostElementOverrideToe,
  pasHostThemaEnMerkToe,
  schakelHostOverrideUit,
  telHostWijzigingen,
  updateHostAangepastePagina,
  updateHostSectie,
  verplaatsHostSectie,
  verplaatsHostSectieNaarPlaats,
  verwijderHostAangepastePagina,
  verwijderHostElementOverride,
  verwijderHostSectie,
  voegHostAangepastePaginaToe,
  voegHostSectieToe,
  type HostElementOverride,
  type HostRevisieInfo,
  type HostSectieCategorie,
  type HostSiteOntwerp,
  type HostSlotPlaats,
} from '../../shared/sitebouwer-host-model';
import {
  maakId,
  veiligeAfbeeldingSrc,
  veiligeHref,
  voegElementToeAanSectie,
  verwijderElement as verwijderSectieElement,
  wijzigElement,
  zoekElement,
  type BouwerApparaat,
  type BouwerTaal,
  type ElementStijl,
  type SiteElement,
  type SiteElementSoort,
  type SiteSectie,
  type SiteThemaTokens,
} from '../../shared/sitebouwer-model';
import {
  BRAND_KITS,
  maakNieuwElement,
  themaVoor,
} from '../../shared/sitebouwer-sjablonen';
import {
  bepaalDomHrefInvoerActie,
  berekenElementSleutel,
  berekenSelectieKaderRect,
  bouwCustomPaginaUrl,
  bouwUrlZonderSbEdit,
  isHostUiElement,
  leesElementLabel,
  magTekstInlineVervangen,
  pasHostHighlightToe,
  pasHostOverridesOpDomToe,
  pasHostThemaToe,
  sanitiseerVeiligeRijkHtml,
  stripHtmlNaarPlatteTekst,
  vindKlikDoelElement,
  zoekDoelElementenOpSleutel,
  type HostRijkOverride,
} from './HostDomApplicator';
import HostSectieSlot from './HostSectieSlot';
import { hostSiteKlant } from './sitebouwer-client';

export interface HostEditorOverlayProps {
  lang: BouwerTaal;
  current: string;
  activeTab: string;
  signedOut: boolean;
  vlagAan: boolean;
  tabContext: string;
  workspaceEl: HTMLElement | null;
  bewerkModus: boolean;
  onSetBewerkModus: (v: boolean) => void;
  onKanBewerkenChange?: (kan: boolean) => void;
  children: ReactNode;
}

type ZijPaneel = 'toevoegen' | 'lagen' | 'paginas' | 'thema' | 'revisies' | 'ai' | null;
type StijlAccordeonId = 'vulling' | 'randen' | 'hoeken' | 'schaduw' | 'afstand' | 'indeling';
type SelectieZone = 'inhoud' | 'topbar' | 'sidebar';
type InlineTagKeuze = 'h1' | 'h2' | 'h3' | 'h4' | 'p';

const MAX_UNDO = 30;
const ELEMENT_SOORTEN: Array<{ soort: SiteElementSoort; uk: string; nl: string }> = [
  { soort: 'kop', uk: 'Заголовок', nl: 'Koptekst' },
  { soort: 'tekst', uk: 'Текст', nl: 'Tekst' },
  { soort: 'knop', uk: 'Кнопка', nl: 'Knop' },
  { soort: 'kaart', uk: 'Картка', nl: 'Kaart' },
  { soort: 'afbeelding', uk: 'Зображення', nl: 'Afbeelding' },
  { soort: 'galerij', uk: 'Галерея', nl: 'Galerij' },
  { soort: 'diashow', uk: 'Слайдшоу', nl: 'Diashow' },
  { soort: 'vorm', uk: 'Фігура', nl: 'Vorm' },
  { soort: 'icoon', uk: 'Значок', nl: 'Icoon' },
  { soort: 'verdeler', uk: 'Розділювач', nl: 'Verdeler' },
  { soort: 'formulier', uk: 'Форма', nl: 'Formulier' },
  { soort: 'repeater', uk: 'Колекція записів', nl: 'Dynamische collectie' },
  { soort: 'blog-lijst', uk: 'Стрічка блогу', nl: 'Bloglijst' },
  { soort: 'aanbod', uk: 'Пропозиція', nl: 'Aanbod' },
  { soort: 'boeking', uk: 'Онлайн-запис', nl: 'Afspraak' },
  { soort: 'accordeon', uk: 'Акордеон запитань', nl: 'Uitklapblok' },
  { soort: 'tabs', uk: 'Вкладки', nl: 'Tabbladen' },
  { soort: 'zoekbalk', uk: 'Пошук по сайту', nl: 'Zoekbalk' },
  { soort: 'sociaal', uk: 'Соцмережі', nl: 'Sociaal' },
  { soort: 'video', uk: 'Відео', nl: 'Video' },
  { soort: 'audio', uk: 'Аудіо', nl: 'Audio' },
  { soort: 'lottie', uk: 'Векторна анімація', nl: 'Vectoranimatie' },
  { soort: 'kaart-osm', uk: 'Інтерактивна мапа', nl: 'Interactieve kaart' },
  { soort: 'menu', uk: 'Меню навігації', nl: 'Navigatiemenu' },
  { soort: 'container', uk: 'Контейнер', nl: 'Container' },
  { soort: 'widget-zandbak', uk: 'Інтерактивний віджет', nl: 'Codewidget' },
];

const SECTIE_CATEGORIE_LABELS: ReadonlyArray<{ id: HostSectieCategorie; uk: string; nl: string }> = [
  { id: 'alles', uk: 'Усі', nl: 'Alles' },
  { id: 'held', uk: 'Зачин і заклик', nl: 'Kop & actie' },
  { id: 'inhoud', uk: 'Вміст', nl: 'Inhoud' },
  { id: 'formulieren', uk: 'Форми', nl: 'Formulieren' },
  { id: 'blog_cms', uk: 'Блог і колекції', nl: 'Blog & collecties' },
  { id: 'aanbod', uk: 'Пропозиції', nl: 'Aanbod' },
];

const STIJL_ACCORDEONS: ReadonlyArray<{ id: StijlAccordeonId; uk: string; nl: string }> = [
  { id: 'vulling', uk: '1. Заповнення', nl: '1. Vulling' },
  { id: 'randen', uk: '2. Контури', nl: '2. Randen' },
  { id: 'hoeken', uk: '3. Кути', nl: '3. Hoeken' },
  { id: 'schaduw', uk: '4. Тінь', nl: '4. Schaduw' },
  { id: 'afstand', uk: '5. Інтервал', nl: '5. Afstand' },
  { id: 'indeling', uk: '6. Макет і порядок', nl: '6. Indeling & orde' },
];

const LETTERTYPE_OPTIES: ReadonlyArray<{ uk: string; nl: string; waarde: string }> = [
  { uk: 'Системний шрифт', nl: 'Systeemlettertype', waarde: '"Segoe UI", system-ui, -apple-system, sans-serif' },
  { uk: 'Класичний шрифт (Georgia)', nl: 'Klassieke schreef (Georgia)', waarde: 'Georgia, "Times New Roman", serif' },
  { uk: 'Сучасний без засічок (Inter)', nl: 'Schreefloos (Inter)', waarde: 'Inter, system-ui, sans-serif' },
  { uk: 'Моноширинний шрифт', nl: 'Monospace', waarde: '"Cascadia Mono", ui-monospace, monospace' },
];

function schoonCatalogusLabel(tekst: string, uk: boolean): string {
  let uit = String(tekst || '').replace(/\s*\(vNext\)/gi, '').replace(/\bvNext\b/gi, '').trim();
  if (uk) {
    uit = uit
      .replace(/Вітрина/g, 'Добірка')
      .replace(/вітрина/g, 'добірка')
      .replace(/CMS-повторювач/g, 'Колекція записів')
      .replace(/\bCMS\b/g, 'колекцій')
      .replace(/\bFAQ\b/g, 'запитань')
      .replace(/\bCTA\b/g, 'заклик');
  }
  return uit.replace(/\s{2,}/g, ' ').trim();
}

function renderElementMiniSvg(soort: SiteElementSoort, primair: string): ReactNode {
  const accent = primair || '#0f766e';
  return (
    <svg viewBox='0 0 64 38' width='64' height='38' aria-hidden='true' style={{ flex: 'none', borderRadius: '6px', background: 'var(--bg)', border: '1px solid var(--line)' }}>
      {soort === 'kop' && (
        <>
          <rect x='8' y='10' width='38' height='7' rx='2' fill='currentColor' opacity='0.85' />
          <rect x='8' y='22' width='24' height='4' rx='2' fill='currentColor' opacity='0.3' />
        </>
      )}
      {soort === 'tekst' && (
        <>
          <rect x='8' y='9' width='48' height='4' rx='2' fill='currentColor' opacity='0.65' />
          <rect x='8' y='17' width='42' height='4' rx='2' fill='currentColor' opacity='0.45' />
          <rect x='8' y='25' width='30' height='4' rx='2' fill='currentColor' opacity='0.35' />
        </>
      )}
      {soort === 'knop' && (
        <>
          <rect x='12' y='11' width='40' height='16' rx='8' fill={accent} />
          <rect x='20' y='17.5' width='18' height='3' rx='1.5' fill='#ffffff' />
          <circle cx='44' cy='19' r='2' fill='#ffffff' opacity='0.85' />
        </>
      )}
      {soort === 'kaart' && (
        <>
          <rect x='8' y='6' width='48' height='26' rx='5' fill='var(--panel)' stroke='currentColor' strokeOpacity='0.24' />
          <rect x='13' y='11' width='22' height='4' rx='1.5' fill={accent} />
          <rect x='13' y='19' width='34' height='3' rx='1.5' fill='currentColor' opacity='0.45' />
          <rect x='13' y='25' width='26' height='3' rx='1.5' fill='currentColor' opacity='0.3' />
        </>
      )}
      {soort === 'afbeelding' && (
        <>
          <rect x='8' y='6' width='48' height='26' rx='5' fill='currentColor' opacity='0.08' stroke='currentColor' strokeOpacity='0.22' />
          <circle cx='21' cy='14' r='3.5' fill={accent} opacity='0.75' />
          <path d='M12 28 L25 18 L34 25 L43 16 L52 28 Z' fill={accent} opacity='0.55' />
        </>
      )}
      {(soort === 'galerij' || soort === 'repeater') && (
        <>
          <rect x='7' y='8' width='14' height='22' rx='3' fill={accent} opacity='0.25' stroke={accent} strokeOpacity='0.5' />
          <rect x='25' y='8' width='14' height='22' rx='3' fill={accent} opacity='0.25' stroke={accent} strokeOpacity='0.5' />
          <rect x='43' y='8' width='14' height='22' rx='3' fill={accent} opacity='0.25' stroke={accent} strokeOpacity='0.5' />
        </>
      )}
      {soort === 'diashow' && (
        <>
          <rect x='10' y='7' width='44' height='19' rx='4' fill={accent} opacity='0.22' stroke={accent} strokeOpacity='0.5' />
          <circle cx='26' cy='31' r='2' fill={accent} />
          <circle cx='32' cy='31' r='2' fill='currentColor' opacity='0.3' />
          <circle cx='38' cy='31' r='2' fill='currentColor' opacity='0.3' />
        </>
      )}
      {(soort === 'vorm' || soort === 'icoon') && (
        <>
          <path d='M32 7 L43 12 L41 24 C39 29 32 32 32 32 C32 32 25 29 23 24 L21 12 Z' fill={accent} opacity='0.82' />
          <circle cx='32' cy='19' r='3.5' fill='#ffffff' />
        </>
      )}
      {soort === 'verdeler' && (
        <path d='M8 19 Q20 11 32 19 T56 19' fill='none' stroke={accent} strokeWidth='2.4' strokeLinecap='round' />
      )}
      {soort === 'formulier' && (
        <>
          <rect x='10' y='7' width='44' height='6' rx='2' fill='none' stroke='currentColor' strokeOpacity='0.35' />
          <rect x='10' y='16' width='44' height='6' rx='2' fill='none' stroke='currentColor' strokeOpacity='0.35' />
          <rect x='10' y='25' width='22' height='6' rx='3' fill={accent} />
        </>
      )}
      {(soort === 'blog-lijst' || soort === 'aanbod') && (
        <>
          <rect x='7' y='7' width='23' height='24' rx='4' fill='var(--panel)' stroke='currentColor' strokeOpacity='0.25' />
          <rect x='10' y='10' width='17' height='8' rx='2' fill={accent} opacity='0.55' />
          <rect x='10' y='22' width='14' height='3' rx='1.5' fill='currentColor' opacity='0.5' />
          <rect x='34' y='7' width='23' height='24' rx='4' fill='var(--panel)' stroke='currentColor' strokeOpacity='0.25' />
          <rect x='37' y='10' width='17' height='8' rx='2' fill={accent} opacity='0.35' />
          <rect x='37' y='22' width='14' height='3' rx='1.5' fill='currentColor' opacity='0.5' />
        </>
      )}
      {soort === 'boeking' && (
        <>
          <rect x='10' y='7' width='44' height='24' rx='4' fill='var(--panel)' stroke='currentColor' strokeOpacity='0.25' />
          <rect x='10' y='7' width='44' height='6' rx='2' fill={accent} opacity='0.8' />
          <rect x='14' y='17' width='10' height='5' rx='2' fill={accent} opacity='0.45' />
          <rect x='27' y='17' width='10' height='5' rx='2' fill='currentColor' opacity='0.2' />
          <rect x='40' y='17' width='10' height='5' rx='2' fill='currentColor' opacity='0.2' />
        </>
      )}
      {soort === 'accordeon' && (
        <>
          <rect x='10' y='7' width='44' height='7' rx='2' fill={accent} opacity='0.25' stroke={accent} strokeOpacity='0.5' />
          <rect x='10' y='16' width='44' height='6' rx='2' fill='currentColor' opacity='0.14' />
          <rect x='10' y='24' width='44' height='6' rx='2' fill='currentColor' opacity='0.14' />
        </>
      )}
      {soort === 'tabs' && (
        <>
          <rect x='10' y='7' width='13' height='6' rx='2' fill={accent} />
          <rect x='25' y='7' width='13' height='6' rx='2' fill='currentColor' opacity='0.2' />
          <rect x='40' y='7' width='14' height='6' rx='2' fill='currentColor' opacity='0.2' />
          <rect x='10' y='15' width='44' height='16' rx='3' fill='none' stroke='currentColor' strokeOpacity='0.3' />
        </>
      )}
      {soort === 'zoekbalk' && (
        <>
          <rect x='8' y='12' width='48' height='14' rx='7' fill='var(--panel)' stroke={accent} strokeOpacity='0.65' />
          <circle cx='17' cy='19' r='3.5' fill='none' stroke={accent} strokeWidth='1.5' />
          <line x1='19.5' y1='21.5' x2='22' y2='24' stroke={accent} strokeWidth='1.5' />
        </>
      )}
      {soort === 'sociaal' && (
        <>
          <circle cx='18' cy='19' r='5' fill={accent} opacity='0.75' />
          <circle cx='32' cy='19' r='5' fill={accent} opacity='0.5' />
          <circle cx='46' cy='19' r='5' fill={accent} opacity='0.35' />
        </>
      )}
      {soort === 'video' && (
        <>
          <rect x='9' y='7' width='46' height='24' rx='4' fill='currentColor' opacity='0.16' />
          <circle cx='32' cy='19' r='7' fill={accent} />
          <polygon points='30,15.5 36,19 30,22.5' fill='#ffffff' />
        </>
      )}
      {soort === 'audio' && (
        <>
          <circle cx='16' cy='19' r='6' fill={accent} />
          <rect x='26' y='14' width='3' height='10' rx='1.5' fill={accent} />
          <rect x='32' y='10' width='3' height='18' rx='1.5' fill={accent} opacity='0.8' />
          <rect x='38' y='13' width='3' height='12' rx='1.5' fill={accent} opacity='0.6' />
          <rect x='44' y='16' width='3' height='6' rx='1.5' fill={accent} opacity='0.4' />
        </>
      )}
      {soort === 'lottie' && (
        <>
          <circle cx='32' cy='19' r='12' fill='none' stroke={accent} strokeOpacity='0.35' strokeWidth='1.5' />
          <circle cx='32' cy='19' r='7' fill={accent} opacity='0.75' />
          <circle cx='43' cy='14' r='3' fill={accent} />
        </>
      )}
      {soort === 'kaart-osm' && (
        <>
          <rect x='9' y='7' width='46' height='24' rx='4' fill={accent} opacity='0.12' stroke='currentColor' strokeOpacity='0.22' />
          <path d='M9 22 L55 15 M24 7 L34 31' stroke='currentColor' strokeOpacity='0.2' strokeWidth='1.5' />
          <circle cx='32' cy='16' r='4.5' fill={accent} />
          <circle cx='32' cy='16' r='1.8' fill='#ffffff' />
        </>
      )}
      {soort === 'menu' && (
        <>
          <rect x='8' y='11' width='48' height='16' rx='4' fill='var(--panel)' stroke='currentColor' strokeOpacity='0.25' />
          <circle cx='15' cy='19' r='3' fill={accent} />
          <rect x='24' y='17.5' width='8' height='3' rx='1.5' fill='currentColor' opacity='0.6' />
          <rect x='35' y='17.5' width='8' height='3' rx='1.5' fill='currentColor' opacity='0.45' />
          <rect x='46' y='17.5' width='6' height='3' rx='1.5' fill='currentColor' opacity='0.45' />
        </>
      )}
      {soort === 'container' && (
        <>
          <rect x='8' y='7' width='48' height='24' rx='4' fill='none' stroke={accent} strokeDasharray='3 2' />
          <rect x='12' y='11' width='18' height='16' rx='3' fill={accent} opacity='0.22' />
          <rect x='34' y='11' width='18' height='16' rx='3' fill={accent} opacity='0.22' />
        </>
      )}
      {soort === 'widget-zandbak' && (
        <>
          <rect x='8' y='7' width='48' height='24' rx='4' fill='currentColor' opacity='0.08' stroke='currentColor' strokeOpacity='0.25' />
          <path d='M22 14 L16 19 L22 24 M42 14 L48 19 L42 24 M34 13 L30 25' fill='none' stroke={accent} strokeWidth='2' strokeLinecap='round' strokeLinejoin='round' />
        </>
      )}
    </svg>
  );
}

function renderSectieMiniSvg(id: string, categorie: HostSectieCategorie, primair: string): ReactNode {
  const accent = primair || '#0f766e';
  return (
    <svg viewBox='0 0 88 46' width='88' height='46' aria-hidden='true' style={{ flex: 'none', borderRadius: '6px', background: 'var(--bg)', border: '1px solid var(--line)' }}>
      {categorie === 'held' && (
        id.includes('voet') ? (
          <>
            <rect x='6' y='24' width='76' height='16' rx='3' fill='currentColor' opacity='0.14' />
            <rect x='12' y='29' width='18' height='3' rx='1.5' fill={accent} />
            <rect x='38' y='29' width='14' height='3' rx='1.5' fill='currentColor' opacity='0.4' />
            <rect x='58' y='29' width='16' height='3' rx='1.5' fill='currentColor' opacity='0.4' />
          </>
        ) : (
          <>
            <rect x='8' y='10' width='36' height='6' rx='2' fill='currentColor' opacity='0.82' />
            <rect x='8' y='20' width='28' height='3.5' rx='1.5' fill='currentColor' opacity='0.35' />
            <rect x='8' y='28' width='20' height='8' rx='4' fill={accent} />
            <rect x='52' y='9' width='28' height='28' rx='5' fill={accent} opacity='0.22' stroke={accent} strokeOpacity='0.45' />
          </>
        )
      )}
      {categorie === 'formulieren' && (
        <>
          <rect x='14' y='7' width='60' height='32' rx='5' fill='var(--panel)' stroke='currentColor' strokeOpacity='0.22' />
          <rect x='20' y='12' width='48' height='5' rx='2' fill='currentColor' opacity='0.16' />
          <rect x='20' y='20' width='48' height='5' rx='2' fill='currentColor' opacity='0.16' />
          <rect x='20' y='28' width='24' height='6' rx='3' fill={accent} />
        </>
      )}
      {categorie === 'blog_cms' && (
        <>
          <rect x='7' y='8' width='22' height='30' rx='4' fill='var(--panel)' stroke='currentColor' strokeOpacity='0.24' />
          <rect x='10' y='11' width='16' height='10' rx='2' fill={accent} opacity='0.45' />
          <rect x='10' y='25' width='14' height='3' rx='1.5' fill='currentColor' opacity='0.5' />
          <rect x='33' y='8' width='22' height='30' rx='4' fill='var(--panel)' stroke='currentColor' strokeOpacity='0.24' />
          <rect x='36' y='11' width='16' height='10' rx='2' fill={accent} opacity='0.3' />
          <rect x='36' y='25' width='14' height='3' rx='1.5' fill='currentColor' opacity='0.5' />
          <rect x='59' y='8' width='22' height='30' rx='4' fill='var(--panel)' stroke='currentColor' strokeOpacity='0.24' />
          <rect x='62' y='11' width='16' height='10' rx='2' fill={accent} opacity='0.2' />
          <rect x='62' y='25' width='14' height='3' rx='1.5' fill='currentColor' opacity='0.5' />
        </>
      )}
      {categorie === 'aanbod' && (
        <>
          <rect x='8' y='8' width='32' height='30' rx='4' fill='var(--panel)' stroke={accent} strokeOpacity='0.55' />
          <rect x='13' y='13' width='16' height='4' rx='2' fill={accent} />
          <rect x='13' y='21' width='22' height='3' rx='1.5' fill='currentColor' opacity='0.4' />
          <rect x='13' y='28' width='18' height='6' rx='3' fill={accent} opacity='0.85' />
          <rect x='48' y='8' width='32' height='30' rx='4' fill='var(--panel)' stroke='currentColor' strokeOpacity='0.25' />
          <rect x='53' y='13' width='16' height='4' rx='2' fill='currentColor' opacity='0.55' />
          <rect x='53' y='21' width='22' height='3' rx='1.5' fill='currentColor' opacity='0.35' />
          <rect x='53' y='28' width='18' height='6' rx='3' fill='currentColor' opacity='0.25' />
        </>
      )}
      {categorie === 'inhoud' && (
        <>
          <rect x='8' y='8' width='32' height='4' rx='2' fill='currentColor' opacity='0.75' />
          <rect x='8' y='16' width='22' height='22' rx='4' fill={accent} opacity='0.18' stroke='currentColor' strokeOpacity='0.2' />
          <rect x='33' y='16' width='22' height='22' rx='4' fill={accent} opacity='0.18' stroke='currentColor' strokeOpacity='0.2' />
          <rect x='58' y='16' width='22' height='22' rx='4' fill={accent} opacity='0.18' stroke='currentColor' strokeOpacity='0.2' />
        </>
      )}
    </svg>
  );
}

interface FloatingInlineTekstBalkProps {
  uk: boolean;
  dataUi: 'tekst-editor' | 'invoeg-tekst-editor';
  titel: string;
  rect: { left: number; top: number; width: number; height: number };
  containerWidth: number;
  zone: SelectieZone;
  beginTekst: string;
  beginHtml?: string;
  beginTag: InlineTagKeuze;
  beginBold: boolean;
  beginItalic: boolean;
  beginKleur: string;
  beginHref: string;
  toonHref: boolean;
  beginOffsetX: number;
  beginOffsetY: number;
  onLiveOffset?: (x: number, y: number) => void;
  onSave: (res: {
    tekst: string;
    rijkTekstHtml: string;
    tag: InlineTagKeuze;
    bold: boolean;
    italic: boolean;
    kleur: string;
    href: string;
    x: number;
    y: number;
  }) => void;
  onReset: () => void;
  onCancel: () => void;
}

function FloatingInlineTekstBalk({
  uk,
  dataUi,
  titel,
  rect,
  containerWidth,
  zone,
  beginTekst,
  beginHtml,
  beginTag,
  beginBold,
  beginItalic,
  beginKleur,
  beginHref,
  toonHref,
  beginOffsetX,
  beginOffsetY,
  onLiveOffset,
  onSave,
  onReset,
  onCancel,
}: FloatingInlineTekstBalkProps) {
  const [tag, setTag] = useState<InlineTagKeuze>(beginTag);
  const [bold, setBold] = useState(beginBold);
  const [italic, setItalic] = useState(beginItalic);
  const [kleur, setKleur] = useState(beginKleur);
  const [href, setHref] = useState(beginHref);
  const [linkOpen, setLinkOpen] = useState(false);
  const [offsetX, setOffsetX] = useState(beginOffsetX);
  const [offsetY, setOffsetY] = useState(beginOffsetY);
  const editorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = editorRef.current;
    if (!node) return;
    const initHtml = sanitiseerVeiligeRijkHtml(beginHtml || beginTekst);
    node.innerHTML = initHtml || beginTekst;
    node.focus();
  }, [beginHtml, beginTekst]);

  const pasInlineOpdracht = (cmd: 'bold' | 'italic' | 'createLink', arg?: string) => {
    const node = editorRef.current;
    if (!node || typeof window === 'undefined' || typeof document === 'undefined') return;
    node.focus();
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    if (!node.contains(range.commonAncestorContainer)) return;
    const tagNaam = cmd === 'bold' ? 'strong' : cmd === 'italic' ? 'em' : 'a';
    if (range.collapsed) {
      if (cmd === 'createLink' && arg) {
        const a = document.createElement('a');
        a.href = veiligeHref(arg);
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.textContent = arg;
        range.insertNode(a);
        range.setStartAfter(a);
        sel.removeAllRanges();
        sel.addRange(range);
      }
      return;
    }
    const wrapper = document.createElement(tagNaam);
    if (tagNaam === 'a') {
      const veilig = veiligeHref(arg || '#');
      (wrapper as HTMLAnchorElement).href = veilig;
      (wrapper as HTMLAnchorElement).target = '_blank';
      (wrapper as HTMLAnchorElement).rel = 'noopener noreferrer';
    }
    try {
      wrapper.appendChild(range.extractContents());
      range.insertNode(wrapper);
      const nieuw = document.createRange();
      nieuw.selectNodeContents(wrapper);
      sel.removeAllRanges();
      sel.addRange(nieuw);
    } catch {
      const schoon = sanitiseerVeiligeRijkHtml(node.innerHTML);
      node.innerHTML = schoon;
    }
  };

  const commit = () => {
    const ruw = editorRef.current ? editorRef.current.innerHTML : beginTekst;
    const schoonHtml = sanitiseerVeiligeRijkHtml(ruw);
    const plat = stripHtmlNaarPlatteTekst(schoonHtml) || (editorRef.current?.textContent || '').trim() || beginTekst;
    onSave({
      tekst: plat,
      rijkTekstHtml: schoonHtml,
      tag,
      bold,
      italic,
      kleur,
      href: href ? veiligeHref(href) : '',
      x: offsetX,
      y: offsetY,
    });
  };

  const wijzigOffset = (as: 'x' | 'y', val: number) => {
    const klem = Math.max(-480, Math.min(480, Math.round(val) || 0));
    const nx = as === 'x' ? klem : offsetX;
    const ny = as === 'y' ? klem : offsetY;
    setOffsetX(nx);
    setOffsetY(ny);
    onLiveOffset?.(nx, ny);
  };

  const barBreedte = Math.min(480, Math.max(290, containerWidth - 16));
  const leftPx = Math.max(8, Math.min(Math.max(8, containerWidth - barBreedte - 8), Math.round(rect.left)));
  const bovenPlaatsen = zone === 'inhoud' && rect.top > 190;
  const topPx = zone === 'inhoud'
    ? (bovenPlaatsen ? Math.round(rect.top - 10) : Math.round(rect.top + rect.height + 10))
    : 8;

  const previewFontPx = tag === 'h1' ? 24 : tag === 'h2' ? 20 : tag === 'h3' ? 17 : tag === 'h4' ? 15 : 14;

  return (
    <div
      className='sb-host-tekst-editor'
      data-sb-host-ui={dataUi}
      role='dialog'
      aria-label={uk ? 'Плаваюча панель редагування тексту' : 'Zwevende tekstbewerker'}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      style={{
        position: 'absolute',
        left: `${leftPx}px`,
        top: `${topPx}px`,
        transform: bovenPlaatsen ? 'translate3d(0, -100%, 0)' : 'translate3d(0, 0, 0)',
        width: `${barBreedte}px`,
        zIndex: 70,
        marginBottom: 0,
        boxShadow: '0 18px 42px rgba(15, 23, 42, 0.24)',
        borderRadius: '12px',
      }}
    >
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '6px' }}>
        <strong style={{ fontSize: '0.76rem', color: 'var(--muted)', maxWidth: '160px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {titel}
        </strong>
        <div className='sb-host-balk-groep'>
          <select
            aria-label={uk ? 'Тег заголовка або абзацу' : 'Kop- of alineatag'}
            value={tag}
            onChange={(e) => setTag(e.target.value as InlineTagKeuze)}
            style={{ fontSize: '0.76rem', padding: '3px 6px', minHeight: '28px', borderRadius: '6px', border: '1px solid var(--line)', background: 'var(--surface)', color: 'var(--text)' }}
          >
            <option value='h1'>H1</option>
            <option value='h2'>H2</option>
            <option value='h3'>H3</option>
            <option value='h4'>H4</option>
            <option value='p'>P</option>
          </select>

          <button
            type='button'
            className={`sb-actie-icon ${bold ? 'is-actief' : ''}`}
            aria-pressed={bold}
            aria-label={uk ? 'Жирний' : 'Vet'}
            title={uk ? 'Жирний' : 'Vet'}
            onClick={() => { setBold((b) => !b); pasInlineOpdracht('bold'); }}
          >
            <Bold size={13} />
          </button>
          <button
            type='button'
            className={`sb-actie-icon ${italic ? 'is-actief' : ''}`}
            aria-pressed={italic}
            aria-label={uk ? 'Курсив' : 'Cursief'}
            title={uk ? 'Курсив' : 'Cursief'}
            onClick={() => { setItalic((v) => !v); pasInlineOpdracht('italic'); }}
          >
            <Italic size={13} />
          </button>
          <button
            type='button'
            className={`sb-actie-icon ${linkOpen ? 'is-actief' : ''}`}
            aria-pressed={linkOpen}
            aria-label={uk ? 'Посилання' : 'Link'}
            title={uk ? 'Посилання' : 'Link'}
            onClick={() => setLinkOpen((v) => !v)}
          >
            <Link2 size={13} />
          </button>

          <label className='sb-actie-kleur' title={uk ? 'Колір тексту' : 'Tekstkleur'}>
            <span>A</span>
            <input
              type='color'
              aria-label={uk ? 'Колір тексту' : 'Tekstkleur'}
              value={/^#[0-9a-f]{6}$/i.test(kleur) ? kleur : '#1f2937'}
              onChange={(e) => setKleur(e.target.value)}
            />
          </label>
        </div>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px', fontSize: '0.75rem' }}>
        <div className='sb-actie-field' title={uk ? 'Зсув X (пікселі)' : 'Verschuiving X (px)'}>
          <span>X</span>
          <button type='button' className='sb-actie-icon' style={{ width: '20px', height: '20px', border: 0 }} aria-label={uk ? 'Зменшити зсув X' : 'X verkleinen'} onClick={() => wijzigOffset('x', offsetX - 4)}>−</button>
          <input
            type='text'
            inputMode='numeric'
            role='spinbutton'
            aria-valuenow={offsetX}
            aria-label={uk ? 'Зсув по осі X (px)' : 'Verschuiving X (px)'}
            className='sb-actie-num'
            value={String(offsetX)}
            onChange={(e) => {
              const raw = e.target.value.trim();
              if (raw === '' || raw === '-') return;
              const num = Number(raw);
              if (Number.isFinite(num)) wijzigOffset('x', num);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowUp') { e.preventDefault(); wijzigOffset('x', offsetX + (e.shiftKey ? 10 : 1)); }
              if (e.key === 'ArrowDown') { e.preventDefault(); wijzigOffset('x', offsetX - (e.shiftKey ? 10 : 1)); }
            }}
            style={{ width: '44px', minWidth: '44px', textAlign: 'center' }}
          />
          <button type='button' className='sb-actie-icon' style={{ width: '20px', height: '20px', border: 0 }} aria-label={uk ? 'Збільшити зсув X' : 'X vergroten'} onClick={() => wijzigOffset('x', offsetX + 4)}>+</button>
        </div>

        <div className='sb-actie-field' title={uk ? 'Зсув Y (пікселі)' : 'Verschuiving Y (px)'}>
          <span>Y</span>
          <button type='button' className='sb-actie-icon' style={{ width: '20px', height: '20px', border: 0 }} aria-label={uk ? 'Зменшити зсув Y' : 'Y verkleinen'} onClick={() => wijzigOffset('y', offsetY - 4)}>−</button>
          <input
            type='text'
            inputMode='numeric'
            role='spinbutton'
            aria-valuenow={offsetY}
            aria-label={uk ? 'Зсув по осі Y (px)' : 'Verschuiving Y (px)'}
            className='sb-actie-num'
            value={String(offsetY)}
            onChange={(e) => {
              const raw = e.target.value.trim();
              if (raw === '' || raw === '-') return;
              const num = Number(raw);
              if (Number.isFinite(num)) wijzigOffset('y', num);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowUp') { e.preventDefault(); wijzigOffset('y', offsetY + (e.shiftKey ? 10 : 1)); }
              if (e.key === 'ArrowDown') { e.preventDefault(); wijzigOffset('y', offsetY - (e.shiftKey ? 10 : 1)); }
            }}
            style={{ width: '44px', minWidth: '44px', textAlign: 'center' }}
          />
          <button type='button' className='sb-actie-icon' style={{ width: '20px', height: '20px', border: 0 }} aria-label={uk ? 'Збільшити зсув Y' : 'Y vergroten'} onClick={() => wijzigOffset('y', offsetY + 4)}>+</button>
        </div>
      </div>

      {(linkOpen || toonHref) && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <input
            type='url'
            className='sb-actie-url'
            style={{ flex: 1 }}
            aria-label={uk ? 'Адреса посилання' : 'Linkadres'}
            placeholder={uk ? 'https://… або #розділ' : 'https://… of #sectie'}
            value={href}
            onChange={(e) => setHref(e.target.value)}
          />
          {linkOpen && (
            <button
              type='button'
              className='secondary small'
              onClick={() => {
                if (href.trim()) pasInlineOpdracht('createLink', veiligeHref(href));
                setLinkOpen(false);
              }}
            >
              {uk ? 'Вставити' : 'Invoegen'}
            </button>
          )}
        </div>
      )}

      <div
        ref={editorRef}
        contentEditable
        suppressContentEditableWarning
        aria-label={uk ? 'Поле редагування тексту' : 'Tekstbewerkingsveld'}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey || (!e.shiftKey && tag !== 'p'))) {
            e.preventDefault();
            commit();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            onCancel();
          }
        }}
        style={{
          minHeight: '44px',
          maxHeight: '160px',
          overflowY: 'auto',
          padding: '8px 10px',
          borderRadius: '8px',
          border: '1px solid var(--line)',
          background: 'var(--surface)',
          color: kleur || 'var(--text)',
          fontSize: `${previewFontPx}px`,
          fontWeight: bold ? 700 : 400,
          fontStyle: italic ? 'italic' : 'normal',
          lineHeight: 1.4,
          outline: 'none',
        }}
      />

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
        <button type='button' className='secondary small' onClick={onReset}>
          <RotateCcw size={13} /> {uk ? 'Скинути' : 'Herstellen'}
        </button>
        <div className='sb-host-balk-groep'>
          <button type='button' className='secondary small' onClick={onCancel}>
            <X size={13} /> {uk ? 'Скасувати' : 'Annuleren'}
          </button>
          <button type='button' className='primary small' onClick={commit}>
            <Check size={13} /> {uk ? 'Зберегти' : 'Opslaan'}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function HostEditorOverlay({
  lang, current, activeTab, signedOut, vlagAan, tabContext, workspaceEl,
  bewerkModus, onSetBewerkModus, onKanBewerkenChange, children,
}: HostEditorOverlayProps) {
  const uk = lang === 'uk';
  const paginaSleutel = useMemo(
    () => maakHostPaginaSleutel(current || 'hub', activeTab || 'overview'),
    [current, activeTab],
  );
  const paginaBadgeTekst = useMemo(() => {
    const dienstId = current || 'hub';
    const tabId = activeTab || 'overview';
    const dienstNaam = MENU_CATALOG.find((e) => e.id === dienstId || e.target === dienstId)?.[lang] || dienstId;
    const tabNaam = serviceTabLabel(tabId, lang, dienstId) || tabId;
    return tabNaam && tabNaam.toLowerCase() !== dienstNaam.toLowerCase() ? `${dienstNaam} · ${tabNaam}` : dienstNaam;
  }, [current, activeTab, lang]);

  const [magBewerken, setMagBewerken] = useState(false);
  const [actief, setActief] = useState(false);
  const [concept, setConcept] = useState<HostSiteOntwerp>(() => maakLeegHostOntwerp());
  const [gepubliceerd, setGepubliceerd] = useState<HostSiteOntwerp | null>(null);
  const [revisies, setRevisies] = useState<HostRevisieInfo[]>([]);

  const [undoStack, setUndoStack] = useState<HostSiteOntwerp[]>([]);
  const [redoStack, setRedoStack] = useState<HostSiteOntwerp[]>([]);
  const [bewaarStatus, setBewaarStatus] = useState<'idle' | 'concept' | 'bezig' | 'opgeslagen' | 'fout'>('idle');
  const [melding, setMelding] = useState<string | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const conceptRef = useRef<HostSiteOntwerp>(concept);
  const undoRef = useRef<HostSiteOntwerp[]>([]);
  const redoRef = useRef<HostSiteOntwerp[]>([]);
  const editSeqRef = useRef(0);
  conceptRef.current = concept;
  undoRef.current = undoStack;
  redoRef.current = redoStack;

  const clearPendingSave = useCallback(() => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
  }, []);

  // Режим редагування: вибір DOM-елемента або вставленої секції
  const [voorbeeldModus, setVoorbeeldModus] = useState(false);
  const [bewerkZijbalk, setBewerkZijbalk] = useState(false);
  const [doelScope, setDoelScope] = useState<'pagina' | 'globaal'>('pagina');
  const [apparaat, setApparaat] = useState<BouwerApparaat>('computer');
  const [zijPaneel, setZijPaneel] = useState<ZijPaneel>(null);
  const [toevoegenZoek, setToevoegenZoek] = useState('');
  const [sectieCatFilter, setSectieCatFilter] = useState<HostSectieCategorie>('alles');
  const [stijlAccordeonOpen, setStijlAccordeonOpen] = useState(false);
  const [actiefStijlAccordeon, setActiefStijlAccordeon] = useState<StijlAccordeonId | null>('vulling');
  const [lagenBereik, setLagenBereik] = useState<'pagina' | 'alle'>('pagina');
  const [highlightSleutel, setHighlightSleutel] = useState<string | null>(null);
  const [doelSlot, setDoelSlot] = useState<HostSlotPlaats>('onder-held');
  const [doelSectieVoorEl, setDoelSectieVoorEl] = useState<string | null>(null);

  const inhoudSchilRef = useRef<HTMLDivElement | null>(null);
  const kaderRef = useRef<HTMLDivElement | null>(null);
  const selectedElRef = useRef<HTMLElement | null>(null);

  const [geselecteerdDom, setGeselecteerdDom] = useState<{
    sleutel: string;
    label: string;
    zone: SelectieZone;
    inTopbar: boolean;
    rect: { left: number; top: number; width: number; height: number };
    kanTekst: boolean;
    huidigTekst: string;
    huidigHref: string;
  } | null>(null);
  const [inlineDomTekst, setInlineDomTekst] = useState<string | null>(null);
  const [domHrefTekst, setDomHrefTekst] = useState<string | null>(null);
  const [geselecteerdSectieId, setGeselecteerdSectieId] = useState<string | null>(null);
  const [geselecteerdElementId, setGeselecteerdElementId] = useState<string | null>(null);
  const [inlineInvoegTekst, setInlineInvoegTekst] = useState<string | null>(null);
  const [zandbakCodeOpen, setZandbakCodeOpen] = useState(false);
  const sbEditVerwerktRef = useRef(false);
  const prevBewerkModusRef = useRef(bewerkModus);

  // Власні сторінки + синхронізація ?sb_pag у URL без поломки звичайних вкладок hub
  const [actiefCustomPagId, setActiefCustomPagId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const p = new URLSearchParams(window.location.search).get('sb_pag');
    return p || null;
  });
  const [nieuwePaginaTitel, setNieuwePaginaTitel] = useState('');
  const [nieuwePaginaPad, setNieuwePaginaPad] = useState('');
  const [nieuwePaginaSjabloon, setNieuwePaginaSjabloon] = useState('held-modern');
  const [nieuwePaginaSeo, setNieuwePaginaSeo] = useState('');

  const kiesCustomPagina = useCallback((nextId: string | null) => {
    setActiefCustomPagId(nextId);
    selectedElRef.current = null;
    setGeselecteerdDom(null);
    setGeselecteerdSectieId(null);
    setGeselecteerdElementId(null);
    setInlineDomTekst(null);
    setDomHrefTekst(null);
    setInlineInvoegTekst(null);
    setZandbakCodeOpen(false);
    if (typeof window !== 'undefined') {
      const volgendeUrl = bouwCustomPaginaUrl(window.location.href, nextId);
      if (volgendeUrl !== null) {
        window.history.replaceState(window.history.state, '', volgendeUrl);
      }
    }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onSluit = () => kiesCustomPagina(null);
    window.addEventListener('sb:host-sluit-custom-pag', onSluit);
    return () => window.removeEventListener('sb:host-sluit-custom-pag', onSluit);
  }, [kiesCustomPagina]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const volgendeUrl = bouwCustomPaginaUrl(window.location.href, actiefCustomPagId);
    if (volgendeUrl !== null) {
      window.history.replaceState(window.history.state, '', volgendeUrl);
    }
  }, [actiefCustomPagId]);

  const prevPaginaSleutelRef = useRef(paginaSleutel);
  useEffect(() => {
    if (prevPaginaSleutelRef.current === paginaSleutel) return;
    prevPaginaSleutelRef.current = paginaSleutel;
    if (typeof window === 'undefined') return;
    const qp = new URLSearchParams(window.location.search).get('sb_pag') || null;
    if (qp !== actiefCustomPagId) {
      setActiefCustomPagId(qp);
      setGeselecteerdDom(null);
      setGeselecteerdSectieId(null);
      setGeselecteerdElementId(null);
      setInlineDomTekst(null);
      setDomHrefTekst(null);
      setInlineInvoegTekst(null);
      setZandbakCodeOpen(false);
    }
  }, [paginaSleutel, actiefCustomPagId]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onPopState = () => {
      const qp = new URLSearchParams(window.location.search).get('sb_pag') || null;
      setActiefCustomPagId(qp);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // ШІ-майстер
  const [aiOpdracht, setAiOpdracht] = useState('');
  const [aiModus, setAiModus] = useState<'pagina' | 'widget' | 'thema'>('pagina');
  const [aiBezig, setAiBezig] = useState(false);
  const [aiPreview, setAiPreview] = useState<{
    samenvatting: string;
    bron: string;
    origineel: HostSiteOntwerp;
    kandidaat: HostSiteOntwerp;
  } | null>(null);

  const herlaad = useCallback(async () => {
    if (!vlagAan) return;
    try {
      const res = await hostSiteKlant.actief(tabContext);
      setActief(Boolean(res.actief));
      const kan = Boolean(res.magBewerken);
      setMagBewerken(kan);
      onKanBewerkenChange?.(kan);
      setGepubliceerd(res.gepubliceerd ?? null);
      if (kan && res.concept) {
        conceptRef.current = res.concept;
        setConcept(res.concept);
      }
      if (Array.isArray(res.revisies)) setRevisies(res.revisies);
    } catch {
      // Публічний або тимчасовий збій мережі не ламає основний сайт
    }
  }, [vlagAan, tabContext, onKanBewerkenChange]);

  useEffect(() => {
    void herlaad();
  }, [herlaad]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!sbEditVerwerktRef.current) {
      const qp = new URLSearchParams(window.location.search);
      if (qp.get('sb_edit') === '1' && magBewerken) {
        sbEditVerwerktRef.current = true;
        if (!bewerkModus) onSetBewerkModus(true);
      }
    }
    if (prevBewerkModusRef.current && !bewerkModus) {
      setVoorbeeldModus(false);
      const zonder = bouwUrlZonderSbEdit(window.location.href);
      if (zonder !== null) {
        window.history.replaceState(window.history.state, '', zonder);
      }
    }
    prevBewerkModusRef.current = bewerkModus;
  }, [magBewerken, bewerkModus, onSetBewerkModus]);

  const zichtbaarOntwerp = useMemo<HostSiteOntwerp | null>(() => {
    if (aiPreview) return aiPreview.kandidaat;
    if (magBewerken && bewerkModus) return concept;
    return gepubliceerd;
  }, [aiPreview, magBewerken, bewerkModus, concept, gepubliceerd]);

  const basisThema: SiteThemaTokens = useMemo(
    () => ({ ...themaVoor('harmony-warm'), ...(zichtbaarOntwerp?.thema || {}) }),
    [zichtbaarOntwerp?.thema],
  );

  // Накладаємо тему та перевизначення DOM наживо і стежимо за змінами React-дерева
  useEffect(() => {
    if (!actief || !zichtbaarOntwerp) return;
    const globaalOv = zichtbaarOntwerp.paginas.globaal?.elementen ?? {};
    const paginaOv = zichtbaarOntwerp.paginas[paginaSleutel]?.elementen ?? {};
    const alleOv = { ...globaalOv, ...paginaOv };

    const cleanupThema = pasHostThemaToe(zichtbaarOntwerp.thema, zichtbaarOntwerp.merkSysteem);
    let cleanupDom = pasHostOverridesOpDomToe(alleOv, apparaat, bewerkModus && !voorbeeldModus);

    let raf = 0;
    const rootTarget = workspaceEl ?? document.body;
    const topbarNode = document.querySelector<HTMLElement>('.canonical-topbar');
    const sidebarNode = document.querySelector<HTMLElement>('.canonical-sidebar');
    const observers: MutationObserver[] = [];
    const herpas = () => {
      raf = 0;
      for (const o of observers) o.disconnect();
      cleanupDom();
      cleanupDom = pasHostOverridesOpDomToe(alleOv, apparaat, bewerkModus && !voorbeeldModus);
      observeAlle();
    };
    const observeAlle = () => {
      for (const o of observers) o.disconnect();
      observers.length = 0;
      if (Object.keys(alleOv).length === 0) return;
      const targets = new Set<HTMLElement>([rootTarget]);
      if (topbarNode) targets.add(topbarNode);
      if (sidebarNode) targets.add(sidebarNode);
      for (const target of targets) {
        const obs = new MutationObserver(() => {
          if (!raf) raf = window.requestAnimationFrame(herpas);
        });
        obs.observe(target, { childList: true, subtree: true });
        observers.push(obs);
      }
    };
    observeAlle();

    return () => {
      if (raf) window.cancelAnimationFrame(raf);
      for (const o of observers) o.disconnect();
      cleanupDom();
      cleanupThema();
    };
  }, [actief, zichtbaarOntwerp, paginaSleutel, apparaat, bewerkModus, voorbeeldModus, workspaceEl]);

  useEffect(() => {
    if (!bewerkModus || voorbeeldModus || !magBewerken) return () => {};
    return pasHostHighlightToe(highlightSleutel);
  }, [bewerkModus, voorbeeldModus, magBewerken, highlightSleutel]);

  const bewaarConceptNu = useCallback(async (doelDoc: HostSiteOntwerp, bron: 'handmatig' | 'ai' = 'handmatig', omschrijving?: string): Promise<boolean> => {
    if (!magBewerken) return false;
    clearPendingSave();
    const seqAtSend = editSeqRef.current;
    setBewaarStatus('bezig');
    try {
      const ant = await hostSiteKlant.bewaren(tabContext, {
        doc: doelDoc,
        verwachteVersie: doelDoc.versie,
        bron,
        omschrijving,
      });
      if (editSeqRef.current === seqAtSend) {
        conceptRef.current = ant.concept;
        setConcept(ant.concept);
        setBewaarStatus('opgeslagen');
      } else {
        const merged = { ...conceptRef.current, versie: ant.concept.versie, status: ant.concept.status };
        conceptRef.current = merged;
        setConcept(merged);
        setBewaarStatus('concept');
        saveTimerRef.current = window.setTimeout(() => {
          void bewaarConceptNu(conceptRef.current);
        }, 450);
      }
      if (ant.revisie) setRevisies((r) => [ant.revisie!, ...r]);
      return true;
    } catch (err) {
      setBewaarStatus('fout');
      setMelding(err instanceof Error ? err.message : String(err));
      return false;
    }
  }, [magBewerken, tabContext, clearPendingSave]);

  const commitConcept = useCallback((updater: (prev: HostSiteOntwerp) => HostSiteOntwerp) => {
    const prev = conceptRef.current;
    const next = updater(prev);
    editSeqRef.current += 1;
    conceptRef.current = next;
    setConcept(next);
    const nextUndo = [...undoRef.current.slice(-(MAX_UNDO - 1)), prev];
    undoRef.current = nextUndo;
    redoRef.current = [];
    setUndoStack(nextUndo);
    setRedoStack([]);
    setBewaarStatus('concept');
    clearPendingSave();
    saveTimerRef.current = window.setTimeout(() => {
      void bewaarConceptNu(conceptRef.current);
    }, 650);
  }, [bewaarConceptNu, clearPendingSave]);

  const undo = useCallback(() => {
    const u = undoRef.current;
    if (!u.length) return;
    const huidig = conceptRef.current;
    const vorig = { ...u[u.length - 1], versie: huidig.versie };
    const nextUndo = u.slice(0, -1);
    const nextRedo = [huidig, ...redoRef.current.slice(0, MAX_UNDO - 1)];
    editSeqRef.current += 1;
    conceptRef.current = vorig;
    undoRef.current = nextUndo;
    redoRef.current = nextRedo;
    setUndoStack(nextUndo);
    setRedoStack(nextRedo);
    setConcept(vorig);
    setBewaarStatus('concept');
    clearPendingSave();
    saveTimerRef.current = window.setTimeout(() => { void bewaarConceptNu(conceptRef.current); }, 650);
  }, [bewaarConceptNu, clearPendingSave]);

  const redo = useCallback(() => {
    const r = redoRef.current;
    if (!r.length) return;
    const huidig = conceptRef.current;
    const volgend = { ...r[0], versie: huidig.versie };
    const nextRedo = r.slice(1);
    const nextUndo = [...undoRef.current.slice(-(MAX_UNDO - 1)), huidig];
    editSeqRef.current += 1;
    conceptRef.current = volgend;
    undoRef.current = nextUndo;
    redoRef.current = nextRedo;
    setUndoStack(nextUndo);
    setRedoStack(nextRedo);
    setConcept(volgend);
    setBewaarStatus('concept');
    clearPendingSave();
    saveTimerRef.current = window.setTimeout(() => { void bewaarConceptNu(conceptRef.current); }, 650);
  }, [bewaarConceptNu, clearPendingSave]);

  useEffect(() => () => clearPendingSave(), [clearPendingSave]);

  const berekenDomRect = useCallback((el: HTMLElement, zone: SelectieZone) => {
    const r = el.getBoundingClientRect();
    if (zone === 'inhoud') {
      const schil = inhoudSchilRef.current;
      if (schil) {
        const sr = schil.getBoundingClientRect();
        return berekenSelectieKaderRect(r, sr, {
          scrollLeft: schil.scrollLeft,
          scrollTop: schil.scrollTop,
          clientLeft: schil.clientLeft,
          clientTop: schil.clientTop,
        });
      }
      return { left: r.left, top: r.top, width: r.width, height: r.height };
    }

    const zoneSelector = zone === 'sidebar' ? '.canonical-sidebar' : '.canonical-topbar';
    const zoneClass = zone === 'sidebar' ? 'is-sidebar' : 'is-topbar';
    let container: HTMLElement | null = (
      kaderRef.current?.classList.contains(zoneClass)
        ? (kaderRef.current.offsetParent as HTMLElement | null)
        : null
    ) ?? null;
    if (!container && typeof window !== 'undefined') {
      if (zone === 'sidebar') {
        container = el.closest<HTMLElement>('.canonical-sidebar') ?? document.documentElement;
      } else {
        let p = el.closest(zoneSelector)?.parentElement ?? null;
        while (p && p !== document.documentElement) {
          const cs = window.getComputedStyle(p);
          const heeftContainingBlock = cs.position !== 'static'
            || (cs.transform && cs.transform !== 'none')
            || (cs.perspective && cs.perspective !== 'none')
            || (cs.filter && cs.filter !== 'none')
            || (cs.contain && /(layout|paint|strict|content)/.test(cs.contain));
          if (heeftContainingBlock) {
            container = p;
            break;
          }
          p = p.parentElement;
        }
        if (!container) container = document.documentElement;
      }
    }
    if (container) {
      const cr = container.getBoundingClientRect();
      return berekenSelectieKaderRect(r, cr, {
        scrollLeft: container.scrollLeft,
        scrollTop: container.scrollTop,
        clientLeft: container.clientLeft,
        clientTop: container.clientTop,
      });
    }
    return { left: r.left, top: r.top, width: r.width, height: r.height };
  }, []);

  const bepaalZone = useCallback((el: HTMLElement): SelectieZone => {
    if (el.closest('.canonical-topbar')) return 'topbar';
    if (el.closest('.canonical-sidebar')) return 'sidebar';
    return 'inhoud';
  }, []);

  // Перехоплювач кліків наживо по реальній сторінці у режимі редагування
  useEffect(() => {
    if (!bewerkModus || voorbeeldModus || !magBewerken) {
      selectedElRef.current = null;
      setGeselecteerdDom(null);
      setInlineDomTekst(null);
      setDomHrefTekst(null);
      setStijlAccordeonOpen(false);
      setHighlightSleutel(null);
      return;
    }
    const zoneSelector = bewerkZijbalk
      ? '.canonical-content, .canonical-topbar, .canonical-sidebar'
      : '.canonical-content, .canonical-topbar';
    const onKlik = (e: MouseEvent) => {
      const doel = vindKlikDoelElement(e.target as Element | null);
      if (!doel || isHostUiElement(doel)) return;
      if (!doel.closest(zoneSelector)) return;
      e.preventDefault();
      e.stopPropagation();

      const sleutel = berekenElementSleutel(doel);
      const zone = bepaalZone(doel);
      const inTopbar = zone === 'topbar';
      selectedElRef.current = doel;
      const rect = berekenDomRect(doel, zone);
      const heeftPagOv = haalHostPagina(concept, paginaSleutel).elementen[sleutel];
      const heeftGlobOv = haalHostPagina(concept, 'globaal').elementen[sleutel];
      const bestaande = heeftPagOv ?? heeftGlobOv;
      if (!heeftPagOv && heeftGlobOv) {
        setDoelScope('globaal');
      } else {
        setDoelScope('pagina');
      }

      setGeselecteerdSectieId(null);
      setGeselecteerdElementId(null);
      setInlineDomTekst(null);
      setDomHrefTekst(null);
      setInlineInvoegTekst(null);
      setZandbakCodeOpen(false);
      setGeselecteerdDom({
        sleutel,
        label: bestaande?.label || leesElementLabel(doel),
        zone,
        inTopbar,
        rect,
        kanTekst: magTekstInlineVervangen(doel),
        huidigTekst: (doel.textContent || '').trim(),
        huidigHref: doel.tagName === 'A' ? (doel.getAttribute('href') || '') : '',
      });
    };
    const onDbl = (e: MouseEvent) => {
      const doel = vindKlikDoelElement(e.target as Element | null);
      if (!doel || isHostUiElement(doel) || !magTekstInlineVervangen(doel)) return;
      if (!doel.closest(zoneSelector)) return;
      e.preventDefault();
      e.stopPropagation();
      const sleutel = berekenElementSleutel(doel);
      const zone = bepaalZone(doel);
      selectedElRef.current = doel;
      const bestaande = haalHostPagina(concept, paginaSleutel).elementen[sleutel]
        ?? haalHostPagina(concept, 'globaal').elementen[sleutel];
      setGeselecteerdSectieId(null);
      setGeselecteerdElementId(null);
      setInlineInvoegTekst(null);
      setZandbakCodeOpen(false);
      setGeselecteerdDom({
        sleutel,
        label: bestaande?.label || leesElementLabel(doel),
        zone,
        inTopbar: zone === 'topbar',
        rect: berekenDomRect(doel, zone),
        kanTekst: true,
        huidigTekst: (doel.textContent || '').trim(),
        huidigHref: doel.tagName === 'A' ? (doel.getAttribute('href') || '') : '',
      });
      setInlineDomTekst(bestaande?.tekst ?? (doel.textContent || '').trim());
    };
    document.addEventListener('click', onKlik, true);
    document.addEventListener('dblclick', onDbl, true);
    return () => {
      document.removeEventListener('click', onKlik, true);
      document.removeEventListener('dblclick', onDbl, true);
    };
  }, [bewerkModus, voorbeeldModus, magBewerken, bewerkZijbalk, concept, paginaSleutel, berekenDomRect, bepaalZone]);

  // Синхронізуємо координати рамки виділення DOM-елемента після змін, відкриття панелей, прокрутки або зміни вікна
  useLayoutEffect(() => {
    if (!bewerkModus || voorbeeldModus || !geselecteerdDom) {
      if (!geselecteerdDom) selectedElRef.current = null;
      return;
    }
    const sleutel = geselecteerdDom.sleutel;
    const vindDoelEl = (): HTMLElement | null => {
      const refEl = selectedElRef.current;
      if (refEl && refEl.isConnected && !isHostUiElement(refEl)) return refEl;
      return zoekDoelElementenOpSleutel(sleutel)[0] ?? null;
    };
    const herbereken = () => {
      const el = vindDoelEl();
      if (!el) return;
      const zone = bepaalZone(el);
      const inTopbar = zone === 'topbar';
      const nextRect = berekenDomRect(el, zone);
      setGeselecteerdDom((prev) => {
        if (!prev || prev.sleutel !== sleutel) return prev;
        if (
          prev.zone === zone
          && prev.inTopbar === inTopbar
          && Math.abs(prev.rect.left - nextRect.left) < 1
          && Math.abs(prev.rect.top - nextRect.top) < 1
          && Math.abs(prev.rect.width - nextRect.width) < 1
          && Math.abs(prev.rect.height - nextRect.height) < 1
        ) {
          return prev;
        }
        return { ...prev, zone, inTopbar, rect: nextRect };
      });
    };
    herbereken();
    const raf = window.requestAnimationFrame(herbereken);
    window.addEventListener('resize', herbereken);
    workspaceEl?.addEventListener('scroll', herbereken, { passive: true });
    document.addEventListener('scroll', herbereken, { capture: true, passive: true });
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(herbereken);
      if (inhoudSchilRef.current) ro.observe(inhoudSchilRef.current);
      if (workspaceEl) ro.observe(workspaceEl);
      const el = vindDoelEl();
      if (el) ro.observe(el);
    }
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', herbereken);
      workspaceEl?.removeEventListener('scroll', herbereken);
      document.removeEventListener('scroll', herbereken, true);
      ro?.disconnect();
    };
  }, [bewerkModus, voorbeeldModus, geselecteerdDom?.sleutel, geselecteerdDom?.zone, concept, apparaat, zijPaneel, stijlAccordeonOpen, melding, aiPreview, actiefCustomPagId, workspaceEl, berekenDomRect, bepaalZone]);

  const pagOntwerp = useMemo(
    () => (zichtbaarOntwerp ? haalHostPagina(zichtbaarOntwerp, paginaSleutel) : null),
    [zichtbaarOntwerp, paginaSleutel],
  );
  const effectieveDoelSleutel = doelScope === 'globaal' ? 'globaal' : paginaSleutel;
  const geselecteerdDomOv = geselecteerdDom
    ? (haalHostPagina(concept, effectieveDoelSleutel).elementen[geselecteerdDom.sleutel]
      ?? haalHostPagina(concept, paginaSleutel).elementen[geselecteerdDom.sleutel]
      ?? haalHostPagina(concept, 'globaal').elementen[geselecteerdDom.sleutel])
    : undefined;

  const updateDomOverride = (patch: Partial<HostRijkOverride> & { stijlPatch?: Partial<ElementStijl> }) => {
    if (!geselecteerdDom) return;
    const { stijlPatch, ...rest } = patch;
    const opgeschoond = {
      ...rest,
      ...(typeof rest.tekst === 'string' ? { tekst: rest.tekst.slice(0, 12000) } : {}),
      ...(typeof rest.rijkTekstHtml === 'string' ? { rijkTekstHtml: sanitiseerVeiligeRijkHtml(rest.rijkTekstHtml) } : {}),
    };
    commitConcept((prev) => pasHostElementOverrideToe(prev, effectieveDoelSleutel, {
      sleutel: geselecteerdDom.sleutel,
      label: geselecteerdDom.label,
      scope: doelScope,
      ...(opgeschoond as Partial<HostElementOverride>),
      ...(stijlPatch ? { stijl: { ...(geselecteerdDomOv?.stijl ?? {}), ...stijlPatch } } : {}),
    } as HostElementOverride));
  };

  const startDomDrag = (ev: React.PointerEvent) => {
    if (!geselecteerdDom || ev.button !== 0) return;
    ev.preventDefault();
    ev.stopPropagation();
    const knop = ev.currentTarget as HTMLElement;
    try { knop.setPointerCapture(ev.pointerId); } catch { /* тестове середовище */ }
    const startX = ev.clientX;
    const startY = ev.clientY;
    const origDx = geselecteerdDomOv?.stijl?.x ?? 0;
    const origDy = geselecteerdDomOv?.stijl?.y ?? 0;
    let laatstDx = origDx;
    let laatstDy = origDy;

    const onMove = (m: PointerEvent) => {
      laatstDx = Math.round(origDx + (m.clientX - startX));
      laatstDy = Math.round(origDy + (m.clientY - startY));
      try {
        const refEl = selectedElRef.current;
        const el = (refEl && refEl.isConnected && !isHostUiElement(refEl) ? refEl : null)
          ?? zoekDoelElementenOpSleutel(geselecteerdDom.sleutel)[0]
          ?? null;
        if (el) {
          const ds = el.dataset as Record<string, string | undefined> | undefined;
          if (ds) ds.sbOrigTransform ??= el.style.transform || '';
          const basisTransform = ds?.sbOrigTransform ?? '';
          el.style.transform = basisTransform
            ? `${basisTransform} translate3d(${laatstDx}px, ${laatstDy}px, 0)`
            : `translate3d(${laatstDx}px, ${laatstDy}px, 0)`;
          const zone = bepaalZone(el);
          const nextRect = berekenDomRect(el, zone);
          setGeselecteerdDom((prev) => (prev && prev.sleutel === geselecteerdDom.sleutel
            ? { ...prev, zone, inTopbar: zone === 'topbar', rect: nextRect }
            : prev));
        }
      } catch { /* ігноруємо тимчасово */ }
    };
    const onEnd = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onEnd);
      window.removeEventListener('pointercancel', onEnd);
      if (laatstDx !== origDx || laatstDy !== origDy) {
        updateDomOverride({ stijlPatch: { x: laatstDx, y: laatstDy } });
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onEnd);
    window.addEventListener('pointercancel', onEnd);
  };

  const publiceerNu = async () => {
    clearPendingSave();
    setBewaarStatus('bezig');
    setMelding(null);
    try {
      const ok = await bewaarConceptNu(conceptRef.current);
      if (!ok) return;
      const res = await hostSiteKlant.publiceren(tabContext);
      conceptRef.current = res.concept;
      setConcept(res.concept);
      setGepubliceerd(res.gepubliceerd);
      setRevisies((r) => [res.revisie, ...r]);
      setBewaarStatus('opgeslagen');
      setMelding(uk ? 'Зміни опубліковано для всіх відвідувачів сайту.' : 'Wijzigingen gepubliceerd voor alle bezoekers.');
    } catch (err) {
      setBewaarStatus('fout');
      setMelding(err instanceof Error ? err.message : String(err));
    }
  };

  const resetNu = async (ookPublicatie: boolean) => {
    clearPendingSave();
    setMelding(null);
    try {
      const res = await hostSiteKlant.reset(tabContext, ookPublicatie);
      editSeqRef.current += 1;
      conceptRef.current = res.concept;
      undoRef.current = [];
      redoRef.current = [];
      setUndoStack([]);
      setRedoStack([]);
      setConcept(res.concept);
      setGepubliceerd(res.gepubliceerd);
      setRevisies((r) => [res.revisie, ...r]);
      setGeselecteerdDom(null);
      setGeselecteerdSectieId(null);
      setGeselecteerdElementId(null);
      kiesCustomPagina(null);
      setBewaarStatus('opgeslagen');
      setMelding(uk ? 'Скидання виконано успішно.' : 'Ontwerp teruggezet naar standaard.');
    } catch (err) {
      setMelding(err instanceof Error ? err.message : String(err));
    }
  };

  const customPaginas = zichtbaarOntwerp?.aangepastePaginas ?? [];
  const actieveCustomPagina = customPaginas.find((p) => p.id === actiefCustomPagId || p.pad === actiefCustomPagId) ?? null;

  const vraagAi = async () => {
    const prompt = aiOpdracht.trim();
    if (!prompt) return;
    setAiBezig(true);
    setMelding(null);
    try {
      const basis = aiPreview ? aiPreview.origineel : conceptRef.current;
      const res = await hostSiteKlant.ai(tabContext, {
        opdracht: prompt,
        paginaSleutel,
        doc: basis,
        customPaginaId: actieveCustomPagina?.id ?? null,
        geselecteerdSectieId,
        geselecteerdElementId,
        plaats: doelSlot,
        modus: aiModus,
        taal: lang,
      });
      setAiPreview({
        samenvatting: res.samenvatting,
        bron: res.bron,
        origineel: basis,
        kandidaat: res.voorbeeldDoc,
      });
    } catch (err) {
      setMelding(err instanceof Error ? err.message : String(err));
    } finally {
      setAiBezig(false);
    }
  };

  const voegSectieInSlotToe = (sjabloonId: string) => {
    const sec = maakHostSectieVanCatalogus(sjabloonId, lang, basisThema);
    if (actieveCustomPagina) {
      const targetId = actieveCustomPagina.id;
      commitConcept((prev) => ({
        ...prev,
        aangepastePaginas: prev.aangepastePaginas.map((pg) => (pg.id === targetId ? { ...pg, secties: [...pg.secties, sec] } : pg)),
      }));
    } else {
      commitConcept((prev) => voegHostSectieToe(prev, paginaSleutel, doelSlot, sec));
    }
    setGeselecteerdSectieId(sec.id);
    setGeselecteerdElementId(null);
    setGeselecteerdDom(null);
    setZijPaneel(null);
  };

  const voegElementInSlotToe = (soort: SiteElementSoort) => {
    const el = maakNieuwElement(soort, lang, basisThema);
    if (actieveCustomPagina) {
      const targetId = actieveCustomPagina.id;
      if (doelSectieVoorEl) {
        commitConcept((prev) => ({
          ...prev,
          aangepastePaginas: prev.aangepastePaginas.map((pg) => (pg.id === targetId ? {
            ...pg,
            secties: voegElementToeAanSectie(pg.secties, doelSectieVoorEl, el),
          } : pg)),
        }));
        setGeselecteerdSectieId(doelSectieVoorEl);
        setDoelSectieVoorEl(null);
      } else {
        const nieuweSec: SiteSectie = {
          id: maakId('sec'),
          naam: uk ? 'Блок сторінки' : 'Paginablok',
          semantiek: 'section',
          indeling: 'kolom',
          achtergrond: basisThema.oppervlak,
          tekstKleur: basisThema.tekst,
          minHoogtePx: 140,
          paddingY: 28,
          paddingX: 24,
          maxBreedtePx: 1100,
          gapPx: 16,
          kinderen: [el],
        };
        commitConcept((prev) => ({
          ...prev,
          aangepastePaginas: prev.aangepastePaginas.map((pg) => (pg.id === targetId ? { ...pg, secties: [...pg.secties, nieuweSec] } : pg)),
        }));
        setGeselecteerdSectieId(nieuweSec.id);
      }
    } else if (doelSectieVoorEl) {
      commitConcept((prev) => updateHostSectie(prev, paginaSleutel, doelSectieVoorEl, (s) => ({
        ...s,
        kinderen: voegElementToeAanSectie([s], s.id, el)[0].kinderen,
      })));
      setGeselecteerdSectieId(doelSectieVoorEl);
      setDoelSectieVoorEl(null);
    } else {
      const nieuweSec: SiteSectie = {
        id: maakId('sec'),
        naam: uk ? 'Блок на сторінці' : 'Paginablok',
        semantiek: 'section',
        indeling: 'kolom',
        achtergrond: basisThema.oppervlak,
        tekstKleur: basisThema.tekst,
        minHoogtePx: 140,
        paddingY: 28,
        paddingX: 24,
        maxBreedtePx: 1100,
        gapPx: 16,
        kinderen: [el],
      };
      commitConcept((prev) => voegHostSectieToe(prev, paginaSleutel, doelSlot, nieuweSec));
      setGeselecteerdSectieId(nieuweSec.id);
    }
    setGeselecteerdDom(null);
    setGeselecteerdElementId(el.id);
    setZijPaneel(null);
  };

  // Визначення вибраної вставленої секції та елемента (на основній або власній сторінці)
  const actieveSectieLijst: SiteSectie[] = useMemo(() => {
    if (actieveCustomPagina) return actieveCustomPagina.secties;
    return pagOntwerp ? pagOntwerp.secties.map((s) => s.sectie) : [];
  }, [actieveCustomPagina, pagOntwerp]);

  const geselecteerdInvoegSectie = useMemo(
    () => (geselecteerdSectieId ? actieveSectieLijst.find((s) => s.id === geselecteerdSectieId) ?? null : null),
    [actieveSectieLijst, geselecteerdSectieId],
  );
  const geselecteerdInvoegElement = useMemo(
    () => (geselecteerdInvoegSectie && geselecteerdElementId
      ? zoekElement([geselecteerdInvoegSectie], geselecteerdElementId)?.element ?? null
      : null),
    [geselecteerdInvoegSectie, geselecteerdElementId],
  );

  const updateInvoegSectie = (sectieId: string, patch: Partial<SiteSectie>) => {
    if (actieveCustomPagina) {
      const targetId = actieveCustomPagina.id;
      commitConcept((prev) => ({
        ...prev,
        aangepastePaginas: prev.aangepastePaginas.map((pg) => (pg.id === targetId ? {
          ...pg,
          secties: pg.secties.map((s) => (s.id === sectieId ? { ...s, ...patch } : s)),
        } : pg)),
      }));
    } else {
      commitConcept((prev) => updateHostSectie(prev, paginaSleutel, sectieId, (s) => ({ ...s, ...patch })));
    }
  };

  const updateInvoegElement = (sectieId: string, elId: string, patch: Partial<SiteElement> & { stijlPatch?: Partial<ElementStijl> }) => {
    const { stijlPatch, ...rest } = patch;
    const opgeschoond: Partial<SiteElement> = {
      ...rest,
      ...(typeof rest.tekst === 'string' ? { tekst: rest.tekst.slice(0, 12000) } : {}),
      ...(typeof rest.rijkTekstHtml === 'string' ? { rijkTekstHtml: sanitiseerVeiligeRijkHtml(rest.rijkTekstHtml) } : {}),
    };
    const pasToe = (s: SiteSectie): SiteSectie => ({
      ...s,
      kinderen: wijzigElement([s], elId, (el) => ({
        ...el,
        ...opgeschoond,
        stijl: stijlPatch ? { ...el.stijl, ...stijlPatch } : el.stijl,
      }))[0]?.kinderen ?? s.kinderen,
    });
    if (actieveCustomPagina) {
      const targetId = actieveCustomPagina.id;
      commitConcept((prev) => ({
        ...prev,
        aangepastePaginas: prev.aangepastePaginas.map((pg) => (pg.id === targetId ? {
          ...pg,
          secties: pg.secties.map((s) => (s.id === sectieId ? pasToe(s) : s)),
        } : pg)),
      }));
    } else {
      commitConcept((prev) => updateHostSectie(prev, paginaSleutel, sectieId, pasToe));
    }
  };

  const sectieSlots = (plaats: HostSlotPlaats) => pagOntwerp ? (
    <HostSectieSlot
      plaats={plaats}
      secties={pagOntwerp.secties}
      taal={lang}
      thema={basisThema}
      apparaat={apparaat}
      bewerkModus={bewerkModus && !voorbeeldModus && magBewerken}
      geselecteerdSectieId={geselecteerdSectieId}
      geselecteerdElementId={geselecteerdElementId}
      onSelectSectie={(sId) => { setGeselecteerdSectieId(sId); setGeselecteerdElementId(null); setGeselecteerdDom(null); setInlineInvoegTekst(null); setZandbakCodeOpen(false); }}
      onSelectElement={(sId, eId) => { setGeselecteerdSectieId(sId); setGeselecteerdElementId(eId); setGeselecteerdDom(null); setInlineInvoegTekst(null); setZandbakCodeOpen(false); }}
      onCommitElementTekst={(sId, eId, tekst) => updateInvoegElement(sId, eId, { tekst: tekst.slice(0, 12000), rijkTekstHtml: undefined })}
      onStartInlineEdit={(sId, eId) => {
        const sec = actieveSectieLijst.find((item) => item.id === sId)
          ?? pagOntwerp.secties.find((inv) => inv.sectie.id === sId)?.sectie;
        const found = sec ? zoekElement([sec], eId)?.element : null;
        setGeselecteerdSectieId(sId);
        setGeselecteerdElementId(eId);
        setGeselecteerdDom(null);
        setInlineDomTekst(null);
        setZandbakCodeOpen(false);
        setInlineInvoegTekst(found?.tekst ?? '');
      }}
      onVerplaatsSectie={(sId, dir) => commitConcept((prev) => verplaatsHostSectie(prev, paginaSleutel, sId, dir))}
      onVerplaatsSectieNaarPlaats={(sId, nieuwePlaats) => commitConcept((prev) => verplaatsHostSectieNaarPlaats(prev, paginaSleutel, sId, nieuwePlaats))}
      onVerwijderSectie={(sId) => {
        commitConcept((prev) => verwijderHostSectie(prev, paginaSleutel, sId));
        if (geselecteerdSectieId === sId) { setGeselecteerdSectieId(null); setGeselecteerdElementId(null); }
      }}
      onVerwijderElement={(sId, eId) => {
        commitConcept((prev) => updateHostSectie(prev, paginaSleutel, sId, (s) => ({
          ...s,
          kinderen: verwijderSectieElement([s], eId)[0]?.kinderen ?? s.kinderen,
        })));
        setGeselecteerdElementId(null);
      }}
      onOpenToevoegenInSlot={(pl, sId) => {
        setDoelSlot(pl);
        setDoelSectieVoorEl(sId ?? null);
        setZijPaneel('toevoegen');
      }}
      onOpenAiVoorSlot={(pl, sId) => {
        setDoelSlot(pl);
        if (sId) setGeselecteerdSectieId(sId);
        setZijPaneel('ai');
      }}
    />
  ) : null;

  const isEditVisueel = bewerkModus && magBewerken && !signedOut;
  const apparaatBreedte = apparaat === 'telefoon' ? '410px' : apparaat === 'tablet' ? '820px' : undefined;
  const wijzigingStats = useMemo(
    () => telHostWijzigingen(concept, lagenBereik === 'pagina' ? paginaSleutel : undefined),
    [concept, lagenBereik, paginaSleutel],
  );
  const paginaStats = useMemo(
    () => telHostWijzigingen(concept, paginaSleutel),
    [concept, paginaSleutel],
  );
  const lagenEntries = useMemo(() => {
    if (lagenBereik === 'pagina') {
      const pag = haalHostPagina(concept, paginaSleutel);
      return Object.values(pag.elementen).map((ov) => ({ pagSleutel: paginaSleutel, ov }));
    }
    const uit: Array<{ pagSleutel: string; ov: HostElementOverride }> = [];
    for (const [pSl, pag] of Object.entries(concept.paginas || {})) {
      for (const ov of Object.values(pag?.elementen || {})) {
        uit.push({ pagSleutel: pSl, ov });
      }
    }
    return uit;
  }, [concept, lagenBereik, paginaSleutel]);

  const contrastFg = geselecteerdDomOv?.stijl?.tekstKleur || basisThema.tekst;
  const contrastBg = geselecteerdDomOv?.stijl?.achtergrond || basisThema.achtergrond;
  const contrastRatio = berekenContrast(contrastFg, contrastBg);
  const merkThemaPreview = useMemo(() => themaNaarMerkSysteem(basisThema), [basisThema]);
  const themaContrast = useMemo(
    () => evalueerMerkContrast(basisThema.tekst, basisThema.achtergrond, false),
    [basisThema.tekst, basisThema.achtergrond],
  );
  const gefilterdeElementSoorten = useMemo(() => {
    const q = toevoegenZoek.trim().toLowerCase();
    if (!q) return ELEMENT_SOORTEN;
    return ELEMENT_SOORTEN.filter((item) => (
      item.uk.toLowerCase().includes(q) || item.nl.toLowerCase().includes(q) || item.soort.toLowerCase().includes(q)
    ));
  }, [toevoegenZoek]);

  const gefilterdeSecties = useMemo(() => {
    const q = toevoegenZoek.trim().toLowerCase();
    return HOST_VNEXT_SECTIE_CATALOGUS.filter((s) => {
      if (sectieCatFilter !== 'alles' && s.categorie !== sectieCatFilter) return false;
      if (!q) return true;
      const t = schoonCatalogusLabel(s.titel[lang], uk).toLowerCase();
      const b = schoonCatalogusLabel(s.beschrijving[lang], uk).toLowerCase();
      return t.includes(q) || b.includes(q) || s.id.toLowerCase().includes(q);
    });
  }, [sectieCatFilter, toevoegenZoek, lang, uk]);

  const topbarEl = typeof document !== 'undefined' ? document.querySelector<HTMLElement>('.canonical-topbar') : null;
  const sidebarEl = typeof document !== 'undefined' ? document.querySelector<HTMLElement>('.canonical-sidebar') : null;
  const selectieKaderNode = isEditVisueel && !voorbeeldModus && geselecteerdDom ? (
    <div
      ref={kaderRef}
      className={`sb-host-selectie-kader${geselecteerdDom.zone === 'topbar' ? ' is-topbar' : ''}${geselecteerdDom.zone === 'sidebar' ? ' is-sidebar' : ''}`}
      data-sb-host-ui='selectie-kader'
      style={{
        left: `${geselecteerdDom.rect.left - 3}px`,
        top: `${geselecteerdDom.rect.top - 3}px`,
        width: `${Math.max(24, geselecteerdDom.rect.width + 6)}px`,
        height: `${Math.max(20, geselecteerdDom.rect.height + 6)}px`,
      }}
    />
  ) : null;

  const bronLabel = (bron: HostRevisieInfo['bron']) => {
    if (bron === 'ai') return uk ? 'ШІ-майстер' : 'AI-assistent';
    if (bron === 'publicatie') return uk ? 'Публікація' : 'Publicatie';
    if (bron === 'reset') return uk ? 'Скидання' : 'Herstel';
    return uk ? 'Ручне збереження' : 'Handmatig';
  };

  const scrollEnSelecteerDom = (doelPagSleutel: string, ov: HostElementOverride) => {
    setHighlightSleutel(ov.sleutel);
    if (typeof document === 'undefined') return;
    try {
      const el = zoekDoelElementenOpSleutel(ov.sleutel)[0] ?? null;
      if (!el || isHostUiElement(el)) {
        setMelding(uk
          ? `Елемент належить сторінці «${doelPagSleutel}» і зараз поза поточним екраном.`
          : `Element hoort bij pagina «${doelPagSleutel}» en is buiten dit scherm.`);
        return;
      }
      el.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
      const zone = bepaalZone(el);
      selectedElRef.current = el;
      setDoelScope(doelPagSleutel === 'globaal' ? 'globaal' : 'pagina');
      setGeselecteerdSectieId(null);
      setGeselecteerdElementId(null);
      setGeselecteerdDom({
        sleutel: ov.sleutel,
        label: ov.label || leesElementLabel(el),
        zone,
        inTopbar: zone === 'topbar',
        rect: berekenDomRect(el, zone),
        kanTekst: magTekstInlineVervangen(el),
        huidigTekst: (el.textContent || '').trim(),
        huidigHref: el.tagName === 'A' ? (el.getAttribute('href') || '') : '',
      });
    } catch { /* ігноруємо невалідний селектор */ }
  };

  useEffect(() => {
    if (!isEditVisueel || voorbeeldModus || typeof window === 'undefined') return;
    const onEscape = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape') return;
      if (inlineDomTekst !== null) { setInlineDomTekst(null); return; }
      if (inlineInvoegTekst !== null) { setInlineInvoegTekst(null); return; }
      if (zandbakCodeOpen) { setZandbakCodeOpen(false); return; }
      if (zijPaneel !== null) { setZijPaneel(null); return; }
      if (aiPreview !== null) { setAiPreview(null); return; }
      if (stijlAccordeonOpen) { setStijlAccordeonOpen(false); return; }
      if (geselecteerdDom || geselecteerdElementId || geselecteerdSectieId) {
        setGeselecteerdDom(null);
        setGeselecteerdElementId(null);
        setGeselecteerdSectieId(null);
      }
    };
    window.addEventListener('keydown', onEscape);
    return () => window.removeEventListener('keydown', onEscape);
  }, [
    isEditVisueel, voorbeeldModus, inlineDomTekst, inlineInvoegTekst, zandbakCodeOpen,
    zijPaneel, aiPreview, stijlAccordeonOpen, geselecteerdDom, geselecteerdElementId, geselecteerdSectieId,
  ]);

  return (
    <div
      className={`sb-host-root ${isEditVisueel && !voorbeeldModus ? 'is-bewerken' : ''}`}
      data-sb-bezoeker-modus={isEditVisueel && voorbeeldModus ? 'aan' : undefined}
    >
      {/* Верхня студійна панель Wix Harmony усередині сайту (липка у межах робочої області) */}
      {isEditVisueel && (
        <div
          className='sb-host-balk'
          data-sb-host-ui={voorbeeldModus ? 'bezoeker-balk' : 'balk'}
          role='toolbar'
          aria-label={uk ? 'Редактор сайту Mijn Ruimte' : 'Site-editor Mijn Ruimte'}
        >
          <div className='sb-host-balk-groep'>
            <span className='sb-host-merk'>
              <Sparkles size={14} />
              {voorbeeldModus
                ? (uk ? 'Очима відвідувача' : 'Als bezoeker bekijken')
                : (uk ? 'Живий редактор сайту' : 'Live site-editor')}
            </span>
            <span className='sb-host-pagbadge' data-sb-pagina-sleutel={paginaSleutel}>{paginaBadgeTekst}</span>
          </div>

          <div className='sb-host-balk-groep'>
            <button type='button' className={apparaat === 'computer' ? 'is-actief' : ''} aria-label={uk ? 'Перегляд для комп’ютера' : 'Desktopweergave'} title={uk ? 'Комп’ютер' : 'Desktop'} onClick={() => setApparaat('computer')}><Monitor size={14} /></button>
            <button type='button' className={apparaat === 'tablet' ? 'is-actief' : ''} aria-label={uk ? 'Перегляд для планшета' : 'Tabletweergave'} title={uk ? 'Планшет' : 'Tablet'} onClick={() => setApparaat('tablet')}><Tablet size={14} /></button>
            <button type='button' className={apparaat === 'telefoon' ? 'is-actief' : ''} aria-label={uk ? 'Перегляд для смартфона' : 'Mobiele weergave'} title={uk ? 'Смартфон' : 'Mobiel'} onClick={() => setApparaat('telefoon')}><Smartphone size={14} /></button>
          </div>

          {!voorbeeldModus && (
            <div className='sb-host-balk-groep'>
              <button
                type='button'
                data-sb-host-ui='sidebar-edit-toggle'
                className={bewerkZijbalk ? 'is-actief' : ''}
                aria-pressed={bewerkZijbalk}
                title={uk ? 'Дозволити редагування бічної панелі навігації' : 'Zijbalkbewerking in- of uitschakelen'}
                onClick={() => setBewerkZijbalk((v) => !v)}
              >
                <PanelLeft size={14} /> {uk ? 'Бічна панель' : 'Zijbalk'}
              </button>
              <button type='button' className={zijPaneel === 'toevoegen' ? 'is-actief' : ''} onClick={() => setZijPaneel(zijPaneel === 'toevoegen' ? null : 'toevoegen')}>
                <Plus size={14} /> {uk ? 'Додати' : 'Toevoegen'}
              </button>
              <button type='button' className={zijPaneel === 'thema' ? 'is-actief' : ''} onClick={() => setZijPaneel(zijPaneel === 'thema' ? null : 'thema')}>
                <Paintbrush size={14} /> {uk ? 'Бренд і тема' : 'Merk & thema'}
              </button>
              <button type='button' className={zijPaneel === 'paginas' ? 'is-actief' : ''} onClick={() => setZijPaneel(zijPaneel === 'paginas' ? null : 'paginas')}>
                {uk ? `Сторінки (${customPaginas.length})` : `Pagina’s (${customPaginas.length})`}
              </button>
              <button type='button' className={zijPaneel === 'lagen' ? 'is-actief' : ''} onClick={() => setZijPaneel(zijPaneel === 'lagen' ? null : 'lagen')}>
                <Layers size={14} /> {uk ? `Правки (${paginaStats.paginaTotaal})` : `Aanpassingen (${paginaStats.paginaTotaal})`}
              </button>
              <button type='button' className={zijPaneel === 'revisies' ? 'is-actief' : ''} onClick={() => setZijPaneel(zijPaneel === 'revisies' ? null : 'revisies')}>
                <History size={14} /> {uk ? `Історія (${revisies.length})` : `Revisies (${revisies.length})`}
              </button>
              <button type='button' className={`sb-host-ai-knop ${zijPaneel === 'ai' ? 'is-actief' : ''}`} onClick={() => setZijPaneel(zijPaneel === 'ai' ? null : 'ai')}>
                <Sparkles size={14} /> {uk ? 'ШІ-помічник' : 'AI-assistent'}
              </button>
            </div>
          )}

          <div className='sb-host-balk-groep'>
            {!voorbeeldModus && (
              <>
                <button type='button' disabled={!undoStack.length} aria-label={uk ? 'Скасувати зміну' : 'Ongedaan maken'} title={uk ? 'Скасувати' : 'Ongedaan'} onClick={undo}><Undo2 size={14} /></button>
                <button type='button' disabled={!redoStack.length} aria-label={uk ? 'Повторити зміну' : 'Opnieuw uitvoeren'} title={uk ? 'Повернути' : 'Opnieuw'} onClick={redo}><Redo2 size={14} /></button>
              </>
            )}
            <button type='button' data-sb-host-ui='bezoeker-toggle' className={voorbeeldModus ? 'is-actief' : ''} onClick={() => setVoorbeeldModus((v) => !v)}>
              <Eye size={14} /> {voorbeeldModus ? (uk ? 'Повернутися до редагування' : 'Terug naar bewerken') : (uk ? 'Очима відвідувача' : 'Ogen van bezoeker')}
            </button>
            {!voorbeeldModus && (
              <>
                <button type='button' onClick={() => void bewaarConceptNu(concept)}>
                  <Save size={14} /> {bewaarStatus === 'bezig' ? '…' : bewaarStatus === 'opgeslagen' ? (uk ? 'Збережено' : 'Opgeslagen') : (uk ? 'Зберегти' : 'Opslaan')}
                </button>
                <button type='button' className='primary' onClick={() => void publiceerNu()}>
                  <Rocket size={14} /> {uk ? 'Опублікувати' : 'Publiceren'}
                </button>
              </>
            )}
            <button type='button' title={uk ? 'Закрити редактор' : 'Editor sluiten'} onClick={() => {
              setVoorbeeldModus(false);
              onSetBewerkModus(false);
              if (typeof window !== 'undefined') {
                const zonder = bouwUrlZonderSbEdit(window.location.href);
                if (zonder !== null) {
                  window.history.replaceState(window.history.state, '', zonder);
                }
              }
            }}>
              <X size={14} /> {uk ? 'Готово' : 'Klaar'}
            </button>
          </div>
        </div>
      )}

      {isEditVisueel && !voorbeeldModus && melding && (
        <div className='sb-host-melding' data-sb-host-ui='melding'>
          <span>{melding}</span>
          <button type='button' aria-label={uk ? 'Закрити сповіщення' : 'Melding sluiten'} title={uk ? 'Закрити сповіщення' : 'Melding sluiten'} onClick={() => setMelding(null)}><X size={13} /></button>
        </div>
      )}

      {/* Попередній перегляд ШІ наживо */}
      {isEditVisueel && !voorbeeldModus && aiPreview && (
        <div className='sb-host-ai-preview' data-sb-host-ui='ai-preview'>
          <span><Sparkles size={14} /> <strong>{aiPreview.bron}</strong> · {aiPreview.samenvatting}</span>
          <div className='sb-host-balk-groep'>
            <button type='button' className='primary small' onClick={() => {
              const samenvatting = aiPreview.samenvatting;
              const origineel = aiPreview.origineel;
              const volgende: HostSiteOntwerp = { ...aiPreview.kandidaat, versie: conceptRef.current.versie };
              clearPendingSave();
              editSeqRef.current += 1;
              conceptRef.current = volgende;
              const nextUndo = [...undoRef.current.slice(-(MAX_UNDO - 1)), origineel];
              undoRef.current = nextUndo;
              redoRef.current = [];
              setUndoStack(nextUndo);
              setRedoStack([]);
              setConcept(volgende);
              setAiPreview(null);
              setAiOpdracht('');
              void bewaarConceptNu(volgende, 'ai', samenvatting);
            }}>
              <Check size={13} /> {uk ? 'Застосувати зміни' : 'Toepassen'}
            </button>
            <button type='button' className='secondary small' onClick={() => setAiPreview(null)}>
              <X size={13} /> {uk ? 'Скасувати' : 'Annuleren'}
            </button>
          </div>
        </div>
      )}

      {/* Бокова висувна панель конструктора наживо */}
      {isEditVisueel && !voorbeeldModus && zijPaneel && (
        <aside className='sb-host-lade' data-sb-host-ui='lade' aria-label={uk ? 'Інструменти редактора' : 'Editorpaneel'}>
          <header className='sb-host-lade-kop'>
            <strong>
              {zijPaneel === 'toevoegen' ? (uk ? 'Додати на сторінку' : 'Toevoegen aan pagina')
                : zijPaneel === 'thema' ? (uk ? 'Бренд, кольори й токени сайту' : 'Merk, kleuren en sitetokens')
                  : zijPaneel === 'paginas' ? (uk ? 'Власні сторінки порталу' : 'Eigen portaalpagina’s')
                    : zijPaneel === 'lagen' ? (uk ? 'Інспектор шарів «Правки»' : 'Lageninspecteur «Aanpassingen»')
                      : zijPaneel === 'revisies' ? (uk ? 'Історія ревізій і скидання' : 'Revisiegeschiedenis & herstel')
                        : (uk ? 'ШІ-майстер на льоту' : 'Live AI-assistent')}
            </strong>
            <button type='button' className='sb-icon-btn' aria-label={uk ? 'Закрити панель інструментів' : 'Paneel sluiten'} title={uk ? 'Закрити панель інструментів' : 'Paneel sluiten'} onClick={() => setZijPaneel(null)}><X size={14} /></button>
          </header>

          {zijPaneel === 'toevoegen' && (
            <div className='sb-host-lade-body'>
              <label className='sb-veld'>
                <span>{uk ? 'Пошук елементів і розділів' : 'Elementen en secties zoeken'}</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <Search size={14} aria-hidden='true' />
                  <input
                    type='search'
                    value={toevoegenZoek}
                    placeholder={uk ? 'Наприклад: кнопка, форма, мапа, відео…' : 'Bijv. knop, formulier, kaart, video…'}
                    onChange={(e) => setToevoegenZoek(e.target.value)}
                    style={{ flex: 1 }}
                  />
                  {toevoegenZoek && (
                    <button type='button' className='secondary small' onClick={() => setToevoegenZoek('')}>
                      {uk ? 'Очистити' : 'Wissen'}
                    </button>
                  )}
                </div>
              </label>

              <label className='sb-veld'>
                <span>{uk ? 'Місце вставки на сторінці (5 слотів):' : 'Invoegplek op pagina (5 slots):'}</span>
                <select value={doelSlot} onChange={(e) => setDoelSlot(e.target.value as HostSlotPlaats)}>
                  {HOST_SLOT_VOLGORDE.map((pl) => (
                    <option key={pl} value={pl}>{HOST_SLOT_LABELS[pl][lang]}</option>
                  ))}
                </select>
              </label>

              <h4>{uk ? `Окремі елементи (${gefilterdeElementSoorten.length})` : `Losse elementen (${gefilterdeElementSoorten.length})`}</h4>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '8px' }}>
                {gefilterdeElementSoorten.map((item) => (
                  <button
                    key={item.soort}
                    type='button'
                    className='secondary small'
                    onClick={() => voegElementInSlotToe(item.soort)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      padding: '6px 8px',
                      textAlign: 'left',
                      justifyContent: 'flex-start',
                      minHeight: '50px',
                    }}
                  >
                    {renderElementMiniSvg(item.soort, basisThema.primair)}
                    <span style={{ fontSize: '0.78rem', fontWeight: 600, lineHeight: 1.2 }}>{uk ? item.uk : item.nl}</span>
                  </button>
                ))}
              </div>

              <h4>{uk ? `Готові розділи (${gefilterdeSecties.length})` : `Kant-en-klare secties (${gefilterdeSecties.length})`}</h4>
              <div className='sb-host-chipgrid'>
                {SECTIE_CATEGORIE_LABELS.map((cat) => (
                  <button
                    key={cat.id}
                    type='button'
                    className={sectieCatFilter === cat.id ? 'primary small' : 'secondary small'}
                    onClick={() => setSectieCatFilter(cat.id)}
                  >
                    {uk ? cat.uk : cat.nl}
                  </button>
                ))}
              </div>
              <div className='sb-host-sectielijst'>
                {gefilterdeSecties.map((sj) => (
                  <button
                    key={sj.id}
                    type='button'
                    className='sb-host-sjabloon-knop'
                    onClick={() => voegSectieInSlotToe(sj.id)}
                    style={{ display: 'flex', alignItems: 'center', gap: '10px', textAlign: 'left' }}
                  >
                    {renderSectieMiniSvg(sj.id, sj.categorie, basisThema.primair)}
                    <span style={{ display: 'grid', gap: '2px', minWidth: 0 }}>
                      <strong>{schoonCatalogusLabel(sj.titel[lang], uk)}</strong>
                      <small>{schoonCatalogusLabel(sj.beschrijving[lang], uk)}</small>
                    </span>
                  </button>
                ))}
              </div>
              {gefilterdeElementSoorten.length === 0 && gefilterdeSecties.length === 0 && (
                <p>{uk ? 'За вашим запитом нічого не знайдено.' : 'Niets gevonden voor uw zoekopdracht.'}</p>
              )}
            </div>
          )}

          {zijPaneel === 'thema' && (
            <div className='sb-host-lade-body'>
              <p>{uk ? 'Оберіть фірмовий набір «Бренд» або налаштуйте палітру й токени CSS для всього сайту:' : 'Kies een merkset of pas het palet en CSS-tokens voor de hele site aan:'}</p>
              <div className='sb-merk-chips'>
                {BRAND_KITS.map((k) => (
                  <button
                    key={k.merkId}
                    type='button'
                    className={basisThema.merkId === k.merkId ? 'is-actief' : ''}
                    onClick={() => commitConcept((prev) => pasHostThemaEnMerkToe(prev, k))}
                  >
                    <i style={{ background: k.primair }} /> {k.naam.split('·')[uk ? 0 : 1]?.trim() || k.naam}
                  </button>
                ))}
              </div>

              <div className='sb-host-kleuren'>
                {([
                  ['primair', uk ? 'Основний 1 (Акцент)' : 'Primair 1 (Accent)'],
                  ['secundair', uk ? 'Основний 2' : 'Primair 2'],
                  ['achtergrond', uk ? 'Тло сайту' : 'Achtergrond'],
                  ['oppervlak', uk ? 'Панелі та картки' : 'Panelen'],
                  ['tekst', uk ? 'Основний текст' : 'Tekstkleur'],
                  ['gedempt', uk ? 'Другорядний текст' : 'Gedempte tekst'],
                  ['rand', uk ? 'Лінії та межі' : 'Randen'],
                ] as const).map(([key, label]) => (
                  <label key={key} className='sb-host-kleurrij'>
                    <span>{label}</span>
                    <input
                      type='color'
                      value={/^#[0-9a-f]{6}$/i.test(String(basisThema[key] || '')) ? String(basisThema[key]) : '#1f2937'}
                      onChange={(e) => commitConcept((prev) => pasHostThemaEnMerkToe(prev, { [key]: e.target.value }))}
                    />
                  </label>
                ))}
              </div>

              <div className='sb-host-rij'>
                <span>{uk ? 'Похідні відтінки бренду:' : 'Afgeleide merktinten:'}</span>
                <div className='sb-host-balk-groep'>
                  <span style={{ display: 'inline-block', width: '16px', height: '16px', borderRadius: '50%', background: merkThemaPreview.palet.afgeleidLicht.kleur, border: '1px solid var(--line)' }} title={uk ? 'Світлий відтінок' : 'Lichte tint'} />
                  <span style={{ display: 'inline-block', width: '16px', height: '16px', borderRadius: '50%', background: merkThemaPreview.palet.afgeleidZacht.kleur, border: '1px solid var(--line)' }} title={uk ? 'М’який відтінок' : 'Zachte tint'} />
                  <span style={{ display: 'inline-block', width: '16px', height: '16px', borderRadius: '50%', background: merkThemaPreview.palet.afgeleidDonker.kleur, border: '1px solid var(--line)' }} title={uk ? 'Темний відтінок' : 'Donkere tint'} />
                </div>
              </div>

              <div className='sb-host-rij'>
                <span>
                  {uk ? 'Контраст тексту й тла:' : 'Tekstcontrast:'} <strong>{themaContrast.label[lang]}</strong>
                </span>
                {!themaContrast.geldig && (
                  <button
                    type='button'
                    className='sb-contrast-pil is-laag'
                    onClick={() => {
                      const hersteld = herstelKleurContrastEenKlik(basisThema.tekst, basisThema.achtergrond, 4.6);
                      commitConcept((prev) => pasHostThemaEnMerkToe(prev, {
                        tekst: hersteld.voorgrond,
                        achtergrond: hersteld.achtergrond,
                      }));
                    }}
                  >
                    <Wand2 size={12} /> {uk ? 'Виправити в 1 клік' : 'In 1 klik herstellen'}
                  </button>
                )}
              </div>

              <div className='sb-host-kleuren'>
                <label className='sb-veld'>
                  <span>{uk ? 'Шрифт заголовків' : 'Koplettertype'}</span>
                  <select
                    value={basisThema.kopLettertype}
                    onChange={(e) => commitConcept((prev) => pasHostThemaEnMerkToe(prev, { kopLettertype: e.target.value }))}
                  >
                    {LETTERTYPE_OPTIES.map((o) => <option key={o.waarde} value={o.waarde}>{uk ? o.uk : o.nl}</option>)}
                  </select>
                </label>
                <label className='sb-veld'>
                  <span>{uk ? 'Шрифт тексту' : 'Tekstlettertype'}</span>
                  <select
                    value={basisThema.tekstLettertype}
                    onChange={(e) => commitConcept((prev) => pasHostThemaEnMerkToe(prev, { tekstLettertype: e.target.value }))}
                  >
                    {LETTERTYPE_OPTIES.map((o) => <option key={o.waarde} value={o.waarde}>{uk ? o.uk : o.nl}</option>)}
                  </select>
                </label>
                <label className='sb-veld'>
                  <span>{uk ? `Заокруглення кутів: ${basisThema.straalPx}px` : `Hoekradius: ${basisThema.straalPx}px`}</span>
                  <input
                    type='range'
                    min={0}
                    max={32}
                    value={basisThema.straalPx ?? 14}
                    onChange={(e) => commitConcept((prev) => pasHostThemaEnMerkToe(prev, { straalPx: Number(e.target.value) }))}
                  />
                </label>
                <label className='sb-veld'>
                  <span>{uk ? 'Тінь карток і кнопок' : 'Schaduwdiepte'}</span>
                  <select
                    value={basisThema.schaduw}
                    onChange={(e) => commitConcept((prev) => pasHostThemaEnMerkToe(prev, { schaduw: e.target.value as SiteThemaTokens['schaduw'] }))}
                  >
                    <option value='geen'>{uk ? 'Без тіні' : 'Geen'}</option>
                    <option value='zacht'>{uk ? 'М’яка тінь' : 'Zacht'}</option>
                    <option value='sterk'>{uk ? 'Глибока тінь' : 'Sterk'}</option>
                  </select>
                </label>
              </div>

              <button type='button' className='secondary small' onClick={() => commitConcept((prev) => ({ ...prev, thema: {}, merkSysteem: undefined }))}>
                <RotateCcw size={13} /> {uk ? 'Скинути тему сайту' : 'Thema herstellen'}
              </button>
            </div>
          )}

          {zijPaneel === 'paginas' && (
            <div className='sb-host-lade-body'>
              <div className='sb-host-kleuren'>
                <label className='sb-veld'>
                  <span>{uk ? 'Назва нової сторінки' : 'Titel nieuwe pagina'}</span>
                  <input
                    value={nieuwePaginaTitel}
                    placeholder={uk ? 'Наприклад: Послуги або Блог…' : 'Bijv. Diensten of Blog…'}
                    onChange={(e) => setNieuwePaginaTitel(e.target.value)}
                  />
                </label>
                <label className='sb-veld'>
                  <span>{uk ? 'Шлях (необов’язково)' : 'Pad (optioneel)'}</span>
                  <input
                    value={nieuwePaginaPad}
                    placeholder='/poslugy'
                    onChange={(e) => setNieuwePaginaPad(e.target.value)}
                  />
                </label>
                <label className='sb-veld'>
                  <span>{uk ? 'Початковий макет' : 'Startindeling'}</span>
                  <select value={nieuwePaginaSjabloon} onChange={(e) => setNieuwePaginaSjabloon(e.target.value)}>
                    <option value='held-modern'>{uk ? 'Головний екран' : 'Hoofdbanner'}</option>
                    <option value='blog'>{uk ? 'Сторінка блогу' : 'Blogpagina'}</option>
                    <option value='contact'>{uk ? 'Контакти і форма' : 'Contactpagina'}</option>
                    <option value='leeg'>{uk ? 'Порожня сторінка' : 'Lege pagina'}</option>
                  </select>
                </label>
                <label className='sb-veld'>
                  <span>{uk ? 'Короткий опис для пошуку' : 'Zoekbeschrijving'}</span>
                  <input
                    value={nieuwePaginaSeo}
                    placeholder={uk ? 'Опис для пошуковиків…' : 'Beschrijving voor zoekmachines…'}
                    onChange={(e) => setNieuwePaginaSeo(e.target.value)}
                  />
                </label>
              </div>
              <button type='button' className='primary small' onClick={() => {
                const res = voegHostAangepastePaginaToe(conceptRef.current, {
                  titel: nieuwePaginaTitel,
                  pad: nieuwePaginaPad || undefined,
                  sjabloonId: nieuwePaginaSjabloon,
                  taal: lang,
                  seoBeschrijving: nieuwePaginaSeo,
                });
                commitConcept(() => res.ontwerp);
                setNieuwePaginaTitel('');
                setNieuwePaginaPad('');
                setNieuwePaginaSeo('');
                kiesCustomPagina(res.pagina.id);
              }}>
                <Plus size={13} /> {uk ? 'Створити сторінку порталу' : 'Portaalpagina maken'}
              </button>

              {customPaginas.map((p) => (
                <div key={p.id} className='sb-host-rij'>
                  <button type='button' className={actiefCustomPagId === p.id ? 'is-actief' : ''} onClick={() => kiesCustomPagina(actiefCustomPagId === p.id ? null : p.id)}>
                    {p.titel} ({p.pad}) · {p.secties.length} {uk ? 'розд.' : 'sect.'}
                  </button>
                  <button type='button' className='sb-icon-btn' aria-label={uk ? 'Видалити сторінку' : 'Verwijderen'} title={uk ? 'Видалити сторінку' : 'Verwijderen'} onClick={() => {
                    commitConcept((prev) => verwijderHostAangepastePagina(prev, p.id));
                    if (actiefCustomPagId === p.id) kiesCustomPagina(null);
                  }}>
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}

              {actieveCustomPagina && (
                <div style={{ display: 'grid', gap: '6px', padding: '8px', border: '1px solid var(--line)', borderRadius: '8px' }}>
                  <strong>{uk ? 'Налаштування відкритої сторінки' : 'Instellingen van actieve pagina'}</strong>
                  <input
                    aria-label={uk ? 'Заголовок сторінки' : 'Paginatitel'}
                    value={actieveCustomPagina.titel}
                    onChange={(e) => commitConcept((prev) => updateHostAangepastePagina(prev, actieveCustomPagina.id, { titel: e.target.value }))}
                  />
                  <button type='button' className='secondary small' onClick={() => kiesCustomPagina(null)}>
                    {uk ? 'Повернутися до основної сторінки' : 'Terug naar hoofdpagina'}
                  </button>
                </div>
              )}
            </div>
          )}

          {zijPaneel === 'lagen' && (
            <div className='sb-host-lade-body'>
              <div className='sb-host-rij'>
                <span>
                  {uk
                    ? `Елементів: ${wijzigingStats.elementen} · прихованих: ${wijzigingStats.verborgen} · призупинених: ${wijzigingStats.uitgeschakeld} · розділів: ${wijzigingStats.secties}`
                    : `Elementen: ${wijzigingStats.elementen} · verborgen: ${wijzigingStats.verborgen} · gepauzeerd: ${wijzigingStats.uitgeschakeld} · secties: ${wijzigingStats.secties}`}
                </span>
                <div className='sb-host-balk-groep'>
                  <button type='button' className={lagenBereik === 'pagina' ? 'primary small' : 'secondary small'} onClick={() => setLagenBereik('pagina')}>
                    {uk ? 'Ця сторінка' : 'Deze pagina'}
                  </button>
                  <button type='button' className={lagenBereik === 'alle' ? 'primary small' : 'secondary small'} onClick={() => setLagenBereik('alle')}>
                    {uk ? `Усі (${wijzigingStats.allePaginasTotaal})` : `Alle (${wijzigingStats.allePaginasTotaal})`}
                  </button>
                </div>
              </div>

              {lagenEntries.length === 0 && (!pagOntwerp || pagOntwerp.secties.length === 0) ? (
                <p>{uk ? 'Натисніть на будь-який заголовок, кнопку, картку чи текст на сторінці, щоб відредагувати їх наживо.' : 'Klik op een kop, knop, kaart of tekst op de pagina om deze live te bewerken.'}</p>
              ) : (
                <>
                  {lagenEntries.map(({ pagSleutel: doelSl, ov }) => {
                    const badges: string[] = [];
                    if (ov.tekst !== undefined) badges.push(uk ? 'Текст' : 'Tekst');
                    if (ov.stijl && Object.keys(ov.stijl).length > 0) badges.push(uk ? 'Стиль' : 'Stijl');
                    if (ov.href !== undefined) badges.push(uk ? 'Посилання' : 'Link');
                    if (ov.volgorde !== undefined) badges.push(`#${ov.volgorde}`);
                    if (ov.verborgen) badges.push(uk ? 'Приховано' : 'Verborgen');
                    if (ov.uitgeschakeld) badges.push(uk ? 'Призупинено' : 'Gepauzeerd');

                    return (
                      <div
                        key={`${doelSl}::${ov.sleutel}`}
                        className='sb-host-rij'
                        style={ov.uitgeschakeld ? { opacity: 0.6 } : undefined}
                        onMouseEnter={() => setHighlightSleutel(ov.sleutel)}
                        onMouseLeave={() => setHighlightSleutel(null)}
                      >
                        <div style={{ display: 'grid', gap: '2px', minWidth: 0 }}>
                          <strong style={{ fontSize: '0.8rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {ov.label || ov.sleutel}
                          </strong>
                          <small style={{ color: 'var(--muted)', fontSize: '0.72rem' }}>
                            {doelSl} · {badges.join(' · ') || (uk ? 'Правка' : 'Aanpassing')}
                          </small>
                        </div>
                        <div className='sb-host-balk-groep'>
                          <button
                            type='button'
                            className='sb-icon-btn'
                            aria-label={uk ? 'Знайти й підсвітити елемент' : 'Element zoeken en markeren'}
                            title={uk ? 'Підсвітити на сторінці' : 'Op pagina markeren'}
                            onClick={() => scrollEnSelecteerDom(doelSl, ov)}
                          >
                            <Crosshair size={12} />
                          </button>
                          <button
                            type='button'
                            className={`sb-icon-btn ${ov.uitgeschakeld ? 'is-actief' : ''}`}
                            aria-label={ov.uitgeschakeld ? (uk ? 'Увімкнути правку' : 'Aanpassing tonen') : (uk ? 'Тимчасово приховати правку' : 'Aanpassing pauzeren')}
                            title={ov.uitgeschakeld ? (uk ? 'Показати правку' : 'Aanpassing tonen') : (uk ? 'Приховати правку' : 'Aanpassing pauzeren')}
                            onClick={() => commitConcept((prev) => schakelHostOverrideUit(prev, doelSl, ov.sleutel))}
                          >
                            {ov.uitgeschakeld ? <EyeOff size={12} /> : <Eye size={12} />}
                          </button>
                          {ov.verborgen && (
                            <button type='button' className='secondary small' onClick={() => commitConcept((prev) => pasHostElementOverrideToe(prev, doelSl, { sleutel: ov.sleutel, verborgen: false }))}>
                              {uk ? 'Показати вузол' : 'Element tonen'}
                            </button>
                          )}
                          <button type='button' className='sb-icon-btn' aria-label={uk ? 'Скинути правку елемента' : 'Element herstellen'} title={uk ? 'Точкове скидання' : 'Element herstellen'} onClick={() => commitConcept((prev) => verwijderHostElementOverride(prev, doelSl, ov.sleutel))}>
                            <RotateCcw size={12} />
                          </button>
                        </div>
                      </div>
                    );
                  })}

                  {pagOntwerp && pagOntwerp.secties.length > 0 && (
                    <>
                      <h4 style={{ margin: '6px 0 0' }}>{uk ? `Вставлені розділи (${pagOntwerp.secties.length})` : `Ingevoegde secties (${pagOntwerp.secties.length})`}</h4>
                      {pagOntwerp.secties.map((inv) => (
                        <div key={inv.id} className='sb-host-rij'>
                          <div>
                            <strong style={{ fontSize: '0.8rem' }}>{inv.sectie.naam}</strong>
                            <small style={{ display: 'block', color: 'var(--muted)', fontSize: '0.72rem' }}>
                              {HOST_SLOT_LABELS[inv.plaats]?.[lang] ?? inv.plaats}
                            </small>
                          </div>
                          <div className='sb-host-balk-groep'>
                            <button type='button' className='secondary small' onClick={() => {
                              setGeselecteerdDom(null);
                              setGeselecteerdSectieId(inv.sectie.id);
                              setGeselecteerdElementId(null);
                            }}>
                              {uk ? 'Обрати' : 'Selecteren'}
                            </button>
                            <button type='button' className='sb-icon-btn' aria-label={uk ? 'Видалити розділ' : 'Sectie verwijderen'} onClick={() => commitConcept((prev) => verwijderHostSectie(prev, paginaSleutel, inv.sectie.id))}>
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </div>
                      ))}
                    </>
                  )}

                  {lagenEntries.length > 0 && (
                    <button type='button' className='secondary small' onClick={() => commitConcept((prev) => herstelHostPagina(prev, paginaSleutel))}>
                      <RotateCcw size={13} /> {uk ? 'Скинути всі правки цієї сторінки' : 'Alle wijzigingen van deze pagina herstellen'}
                    </button>
                  )}
                </>
              )}
            </div>
          )}

          {zijPaneel === 'revisies' && (
            <div className='sb-host-lade-body'>
              <div className='sb-host-balk-groep'>
                <button type='button' className='secondary small' onClick={() => void herlaad()}>
                  <History size={13} /> {uk ? 'Оновити історію' : 'Geschiedenis vernieuwen'}
                </button>
                <button type='button' className='secondary small' onClick={() => void resetNu(false)}>
                  <RotateCcw size={13} /> {uk ? 'Скинути чернетку' : 'Concept herstellen'}
                </button>
                <button type='button' className='secondary small' onClick={() => void resetNu(true)}>
                  <Trash2 size={13} /> {uk ? 'Повне скидання (і публікації)' : 'Volledig herstellen'}
                </button>
              </div>
              {revisies.length === 0 ? (
                <p>{uk ? 'Ревізії з’являться одразу після першого збереження чи публікації.' : 'Revisies verschijnen zodra u wijzigingen opslaat of publiceert.'}</p>
              ) : (
                revisies.map((rev) => (
                  <div key={rev.id} className='sb-host-rij'>
                    <div>
                      <strong>{rev.omschrijving}</strong>
                      <small style={{ display: 'block', color: 'var(--muted)' }}>
                        {bronLabel(rev.bron)} · {new Date(rev.aangemaaktOp).toLocaleString(uk ? 'uk-UA' : 'nl-NL')}
                      </small>
                    </div>
                    <button type='button' className='secondary small' onClick={async () => {
                      clearPendingSave();
                      setMelding(null);
                      try {
                        const ant = await hostSiteKlant.herstelRevisie(tabContext, rev.id);
                        editSeqRef.current += 1;
                        conceptRef.current = ant.concept;
                        undoRef.current = [];
                        redoRef.current = [];
                        setUndoStack([]);
                        setRedoStack([]);
                        setConcept(ant.concept);
                        setRevisies((r) => [ant.revisie, ...r]);
                        setGeselecteerdDom(null);
                        setGeselecteerdSectieId(null);
                        setGeselecteerdElementId(null);
                        setHighlightSleutel(null);
                        setStijlAccordeonOpen(false);
                        if (actiefCustomPagId && !ant.concept.aangepastePaginas.some((p) => p.id === actiefCustomPagId || p.pad === actiefCustomPagId)) {
                          kiesCustomPagina(null);
                        }
                        setBewaarStatus('opgeslagen');
                        setMelding(uk ? 'Ревізію відновлено в чернетку.' : 'Revisie hersteld naar concept.');
                      } catch (err) {
                        setMelding(err instanceof Error ? err.message : String(err));
                      }
                    }}>
                      {uk ? 'Відновити' : 'Herstellen'}
                    </button>
                  </div>
                ))
              )}
            </div>
          )}

          {zijPaneel === 'ai' && (
            <div className='sb-host-lade-body'>
              <div className='sb-host-chipgrid'>
                {(['pagina', 'widget', 'thema'] as const).map((m) => (
                  <button key={m} type='button' className={aiModus === m ? 'primary small' : 'secondary small'} onClick={() => setAiModus(m)}>
                    {m === 'pagina' ? (uk ? 'Розділ / Блок' : 'Sectie') : m === 'widget' ? (uk ? 'Інтерактивний віджет' : 'Widgetcode') : (uk ? 'Палітра теми' : 'Thema')}
                  </button>
                ))}
              </div>
              <textarea
                rows={4}
                value={aiOpdracht}
                placeholder={uk
                  ? 'Опишіть, що створити або змінити прямо тут (наприклад: «Додай блок послуг із 3 картками та кнопкою запису» або «Створи інтерактивний калькулятор ціни»)...'
                  : 'Beschrijf wat u hier wilt maken of wijzigen…'}
                onChange={(e) => setAiOpdracht(e.target.value)}
              />
              <button type='button' className='primary' disabled={aiBezig || !aiOpdracht.trim()} onClick={() => void vraagAi()}>
                <Sparkles size={14} /> {aiBezig ? (uk ? 'Генерую…' : 'Bezig…') : (uk ? 'Згенерувати на місці' : 'Live genereren')}
              </button>
            </div>
          )}
        </aside>
      )}

      {/* Контекстна панель вибраного існуючого DOM-елемента */}
      {isEditVisueel && !voorbeeldModus && geselecteerdDom && (
        <div className='sb-host-el-balk' data-sb-host-ui='el-balk' role='toolbar' aria-label={uk ? 'Властивості елемента' : 'Elementeigenschappen'}>
          <strong className='sb-host-el-naam'>{geselecteerdDom.label}</strong>
          <button
            type='button'
            className={`sb-actie-btn ${doelScope === 'globaal' ? 'is-actief' : ''}`}
            title={uk ? 'Перемкнути область правки: поточна сторінка або весь сайт' : 'Bereik wisselen: deze pagina of hele site'}
            onClick={() => setDoelScope((s) => (s === 'pagina' ? 'globaal' : 'pagina'))}
          >
            {doelScope === 'globaal' ? (uk ? 'Весь сайт' : 'Hele site') : (uk ? 'Ця сторінка' : 'Deze pagina')}
          </button>
          <button type='button' className='sb-actie-btn' onPointerDown={startDomDrag} title={uk ? 'Затисніть і перетягніть елемент' : 'Vasthouden en slepen'}>
            <Move size={13} /> {uk ? 'Пересунути' : 'Verplaatsen'}
            {(geselecteerdDomOv?.stijl?.x || geselecteerdDomOv?.stijl?.y) ? ` (${geselecteerdDomOv?.stijl?.x ?? 0}, ${geselecteerdDomOv?.stijl?.y ?? 0})` : ''}
          </button>
          {geselecteerdDom.kanTekst && (
            <button type='button' className='sb-actie-btn' onClick={() => setInlineDomTekst(geselecteerdDomOv?.tekst ?? geselecteerdDom.huidigTekst)}>
              <Pencil size={13} /> {uk ? 'Текст' : 'Tekst'}
            </button>
          )}
          <label className='sb-actie-field' title={uk ? 'Розмір тексту (px)' : 'Tekstgrootte'}>
            <span>px</span>
            <input
              type='number'
              className='sb-actie-num'
              aria-label={uk ? 'Розмір шрифту (px)' : 'Tekstgrootte (px)'}
              min={10}
              max={96}
              value={geselecteerdDomOv?.stijl?.groottePx ?? 16}
              onChange={(e) => updateDomOverride({ stijlPatch: { groottePx: Math.max(10, Math.min(96, Number(e.target.value) || 16)) } })}
            />
          </label>
          <label className='sb-actie-kleur' title={uk ? 'Колір тексту' : 'Tekstkleur'}>
            <span>A</span>
            <input
              type='color'
              value={/^#[0-9a-f]{6}$/i.test(contrastFg) ? contrastFg : '#1f2937'}
              onChange={(e) => updateDomOverride({ stijlPatch: { tekstKleur: e.target.value } })}
            />
          </label>
          <label className='sb-actie-kleur' title={uk ? 'Колір тла' : 'Achtergrond'}>
            <span>■</span>
            <input
              type='color'
              value={/^#[0-9a-f]{6}$/i.test(contrastBg) ? contrastBg : '#ffffff'}
              onChange={(e) => updateDomOverride({ stijlPatch: { achtergrond: e.target.value } })}
            />
          </label>
          {contrastRatio < 4.5 && (
            <button type='button' className='sb-contrast-pil is-laag' onClick={() => updateDomOverride({ stijlPatch: { tekstKleur: kiesContrastKleur(contrastFg, contrastBg, 4.6) } })}>
              <Wand2 size={12} /> {contrastRatio.toFixed(1)}:1
            </button>
          )}
          <label className='sb-actie-field' title={uk ? 'Заокруглення (px)' : 'Hoekradius'}>
            <span>R</span>
            <input
              type='number'
              className='sb-actie-num'
              aria-label={uk ? 'Заокруглення кутів (px)' : 'Hoekradius (px)'}
              min={0}
              max={99}
              value={geselecteerdDomOv?.stijl?.straalPx ?? 8}
              onChange={(e) => updateDomOverride({ stijlPatch: { straalPx: Math.max(0, Math.min(99, Number(e.target.value) || 0)) } })}
            />
          </label>
          {geselecteerdDom.huidigHref !== '' && (
            <input
              type='text'
              className='sb-actie-url'
              placeholder='https://…'
              value={domHrefTekst ?? geselecteerdDomOv?.href ?? geselecteerdDom.huidigHref}
              onChange={(e) => {
                const actie = bepaalDomHrefInvoerActie(e.target.value);
                setDomHrefTekst(actie.draft);
                if (actie.commitHref !== undefined) {
                  updateDomOverride({ href: actie.commitHref });
                }
              }}
              onBlur={() => {
                if (domHrefTekst === null) return;
                updateDomOverride({ href: veiligeHref(domHrefTekst) });
                setDomHrefTekst(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && domHrefTekst !== null) {
                  updateDomOverride({ href: veiligeHref(domHrefTekst) });
                  setDomHrefTekst(null);
                  (e.currentTarget as HTMLInputElement).blur();
                }
              }}
            />
          )}
          <button type='button' className='sb-actie-icon' aria-label={uk ? 'Посунути раніше' : 'Eerder plaatsen'} title={uk ? 'Посунути раніше' : 'Eerder plaatsen'} onClick={() => updateDomOverride({ volgorde: (geselecteerdDomOv?.volgorde ?? 0) - 1 })}>↑</button>
          <button type='button' className='sb-actie-icon' aria-label={uk ? 'Посунути пізніше' : 'Later plaatsen'} title={uk ? 'Посунути пізніше' : 'Later plaatsen'} onClick={() => updateDomOverride({ volgorde: (geselecteerdDomOv?.volgorde ?? 0) + 1 })}>↓</button>
          <button
            type='button'
            className={`sb-actie-btn ${stijlAccordeonOpen ? 'is-actief' : ''}`}
            data-sb-host-ui='stijl-accordeon-knop'
            onClick={() => setStijlAccordeonOpen((v) => !v)}
          >
            <SlidersHorizontal size={13} /> {uk ? 'Швидкі стилі (6)' : 'Snelle stijlen (6)'}
          </button>
          <button type='button' className='sb-actie-btn' onClick={() => updateDomOverride({ verborgen: !geselecteerdDomOv?.verborgen })}>
            {geselecteerdDomOv?.verborgen ? <Eye size={13} /> : <EyeOff size={13} />}
            {geselecteerdDomOv?.verborgen ? (uk ? 'Показати' : 'Tonen') : (uk ? 'Сховати' : 'Verbergen')}
          </button>
          <button type='button' className='sb-actie-icon' aria-label={uk ? 'Скинути цей елемент' : 'Element herstellen'} title={uk ? 'Скинути цей елемент' : 'Element herstellen'} onClick={() => {
            commitConcept((prev) => verwijderHostElementOverride(prev, effectieveDoelSleutel, geselecteerdDom.sleutel));
            setGeselecteerdDom(null);
          }}>
            <RotateCcw size={13} />
          </button>
          <button type='button' className='sb-actie-icon' aria-label={uk ? 'Зняти виділення елемента' : 'Selectie sluiten'} title={uk ? 'Зняти виділення елемента' : 'Selectie sluiten'} onClick={() => setGeselecteerdDom(null)}><X size={13} /></button>
        </div>
      )}

      {/* 6-акордеонні швидкі стилі вибраного DOM-елемента */}
      {isEditVisueel && !voorbeeldModus && geselecteerdDom && stijlAccordeonOpen && (
        <div className='sb-host-tekst-editor' data-sb-host-ui='stijl-accordeon' role='region' aria-label={uk ? 'Швидкі стилі (6 секцій)' : 'Snelle stijlen (6 secties)'}>
          <div className='sb-host-chipgrid'>
            {STIJL_ACCORDEONS.map((acc) => (
              <button
                key={acc.id}
                type='button'
                className={actiefStijlAccordeon === acc.id ? 'primary small' : 'secondary small'}
                onClick={() => setActiefStijlAccordeon(actiefStijlAccordeon === acc.id ? null : acc.id)}
              >
                {uk ? acc.uk : acc.nl}
              </button>
            ))}
          </div>

          {actiefStijlAccordeon === 'vulling' && (
            <div className='sb-host-kleuren'>
              <label className='sb-host-kleurrij'>
                <span>{uk ? 'Тло елемента' : 'Achtergrond'}</span>
                <input
                  type='color'
                  value={/^#[0-9a-f]{6}$/i.test(contrastBg) ? contrastBg : '#ffffff'}
                  onChange={(e) => updateDomOverride({ stijlPatch: { achtergrond: e.target.value } })}
                />
              </label>
              <label className='sb-host-kleurrij'>
                <span>{uk ? 'Колір тексту' : 'Tekstkleur'}</span>
                <input
                  type='color'
                  value={/^#[0-9a-f]{6}$/i.test(contrastFg) ? contrastFg : '#1f2937'}
                  onChange={(e) => updateDomOverride({ stijlPatch: { tekstKleur: e.target.value } })}
                />
              </label>
              <label className='sb-veld'>
                <span>{uk ? `Прозорість: ${Math.round((geselecteerdDomOv?.stijl?.doorzichtigheid ?? 1) * 100)}%` : `Dekking: ${Math.round((geselecteerdDomOv?.stijl?.doorzichtigheid ?? 1) * 100)}%`}</span>
                <input
                  type='range'
                  min={0.2}
                  max={1}
                  step={0.05}
                  value={geselecteerdDomOv?.stijl?.doorzichtigheid ?? 1}
                  onChange={(e) => updateDomOverride({ stijlPatch: { doorzichtigheid: Number(e.target.value) } })}
                />
              </label>
            </div>
          )}

          {actiefStijlAccordeon === 'randen' && (
            <div className='sb-host-kleuren'>
              <label className='sb-veld'>
                <span>{uk ? `Товщина рамки: ${geselecteerdDomOv?.stijl?.randDiktePx ?? 0}px` : `Randdikte: ${geselecteerdDomOv?.stijl?.randDiktePx ?? 0}px`}</span>
                <input
                  type='range'
                  min={0}
                  max={12}
                  value={geselecteerdDomOv?.stijl?.randDiktePx ?? 0}
                  onChange={(e) => updateDomOverride({ stijlPatch: { randDiktePx: Number(e.target.value) } })}
                />
              </label>
              <label className='sb-host-kleurrij'>
                <span>{uk ? 'Колір контуру' : 'Randkleur'}</span>
                <input
                  type='color'
                  value={/^#[0-9a-f]{6}$/i.test(String(geselecteerdDomOv?.stijl?.randKleur || '')) ? String(geselecteerdDomOv?.stijl?.randKleur) : basisThema.rand}
                  onChange={(e) => updateDomOverride({ stijlPatch: { randKleur: e.target.value, randDiktePx: geselecteerdDomOv?.stijl?.randDiktePx ?? 1 } })}
                />
              </label>
            </div>
          )}

          {actiefStijlAccordeon === 'hoeken' && (
            <div className='sb-host-kleuren'>
              <label className='sb-veld'>
                <span>{uk ? `Радіус кутів: ${geselecteerdDomOv?.stijl?.straalPx ?? 8}px` : `Hoekradius: ${geselecteerdDomOv?.stijl?.straalPx ?? 8}px`}</span>
                <input
                  type='range'
                  min={0}
                  max={64}
                  value={geselecteerdDomOv?.stijl?.straalPx ?? 8}
                  onChange={(e) => updateDomOverride({ stijlPatch: { straalPx: Number(e.target.value) } })}
                />
              </label>
              <div className='sb-host-balk-groep'>
                {[0, 8, 16, 99].map((rPx) => (
                  <button key={rPx} type='button' className='secondary small' onClick={() => updateDomOverride({ stijlPatch: { straalPx: rPx } })}>
                    {rPx}px
                  </button>
                ))}
              </div>
            </div>
          )}

          {actiefStijlAccordeon === 'schaduw' && (
            <div className='sb-host-chipgrid'>
              {([
                ['geen', uk ? 'Без тіні' : 'Geen schaduw'],
                ['zacht', uk ? 'М’яка тінь' : 'Zachte schaduw'],
                ['sterk', uk ? 'Глибока тінь' : 'Sterke schaduw'],
              ] as const).map(([val, label]) => (
                <button
                  key={val}
                  type='button'
                  className={(geselecteerdDomOv?.stijl?.schaduw ?? 'geen') === val ? 'primary small' : 'secondary small'}
                  onClick={() => updateDomOverride({ stijlPatch: { schaduw: val } })}
                >
                  {label}
                </button>
              ))}
            </div>
          )}

          {actiefStijlAccordeon === 'afstand' && (
            <div className='sb-host-kleuren'>
              <label className='sb-veld'>
                <span>{uk ? `Внутрішній відступ: ${geselecteerdDomOv?.stijl?.paddingPx ?? 0}px` : `Binnenruimte: ${geselecteerdDomOv?.stijl?.paddingPx ?? 0}px`}</span>
                <input
                  type='range'
                  min={0}
                  max={64}
                  value={geselecteerdDomOv?.stijl?.paddingPx ?? 0}
                  onChange={(e) => updateDomOverride({ stijlPatch: { paddingPx: Number(e.target.value) } })}
                />
              </label>
              <label className='sb-veld'>
                <span>{uk ? `Мін. висота: ${geselecteerdDomOv?.stijl?.minHoogte ?? 0}px` : `Min. hoogte: ${geselecteerdDomOv?.stijl?.minHoogte ?? 0}px`}</span>
                <input
                  type='range'
                  min={0}
                  max={360}
                  step={4}
                  value={geselecteerdDomOv?.stijl?.minHoogte ?? 0}
                  onChange={(e) => updateDomOverride({ stijlPatch: { minHoogte: Number(e.target.value) || undefined } })}
                />
              </label>
              <label className='sb-veld'>
                <span>{uk ? `Міжрядковий інтервал: ${geselecteerdDomOv?.stijl?.regelhoogte ?? 1.4}` : `Regelhoogte: ${geselecteerdDomOv?.stijl?.regelhoogte ?? 1.4}`}</span>
                <input
                  type='range'
                  min={1}
                  max={2.4}
                  step={0.05}
                  value={geselecteerdDomOv?.stijl?.regelhoogte ?? 1.4}
                  onChange={(e) => updateDomOverride({ stijlPatch: { regelhoogte: Number(e.target.value) } })}
                />
              </label>
            </div>
          )}

          {actiefStijlAccordeon === 'indeling' && (
            <div className='sb-host-kleuren'>
              <div className='sb-actie-groep'>
                <button type='button' className={`sb-actie-icon ${geselecteerdDomOv?.stijl?.tekstUitlijning === 'left' ? 'is-actief' : ''}`} aria-label={uk ? 'Ліворуч' : 'Links'} onClick={() => updateDomOverride({ stijlPatch: { tekstUitlijning: 'left' } })}><AlignLeft size={13} /></button>
                <button type='button' className={`sb-actie-icon ${geselecteerdDomOv?.stijl?.tekstUitlijning === 'center' ? 'is-actief' : ''}`} aria-label={uk ? 'По центру' : 'Gecentreerd'} onClick={() => updateDomOverride({ stijlPatch: { tekstUitlijning: 'center' } })}><AlignCenter size={13} /></button>
                <button type='button' className={`sb-actie-icon ${geselecteerdDomOv?.stijl?.tekstUitlijning === 'right' ? 'is-actief' : ''}`} aria-label={uk ? 'Праворуч' : 'Rechts'} onClick={() => updateDomOverride({ stijlPatch: { tekstUitlijning: 'right' } })}><AlignRight size={13} /></button>
              </div>
              <label className='sb-veld'>
                <span>{uk ? 'Насиченість шрифту' : 'Lettergewicht'}</span>
                <select
                  value={geselecteerdDomOv?.stijl?.gewicht ?? 400}
                  onChange={(e) => updateDomOverride({ stijlPatch: { gewicht: Number(e.target.value) as ElementStijl['gewicht'] } })}
                >
                  {[400, 500, 600, 700, 800].map((w) => <option key={w} value={w}>{w}</option>)}
                </select>
              </label>
              <label className='sb-veld'>
                <span>{uk ? `Зсув X: ${geselecteerdDomOv?.stijl?.x ?? 0}px` : `Verschuiving X: ${geselecteerdDomOv?.stijl?.x ?? 0}px`}</span>
                <input
                  type='range'
                  min={-240}
                  max={240}
                  value={geselecteerdDomOv?.stijl?.x ?? 0}
                  onChange={(e) => updateDomOverride({ stijlPatch: { x: Number(e.target.value) } })}
                />
              </label>
              <label className='sb-veld'>
                <span>{uk ? `Зсув Y: ${geselecteerdDomOv?.stijl?.y ?? 0}px` : `Verschuiving Y: ${geselecteerdDomOv?.stijl?.y ?? 0}px`}</span>
                <input
                  type='range'
                  min={-240}
                  max={240}
                  value={geselecteerdDomOv?.stijl?.y ?? 0}
                  onChange={(e) => updateDomOverride({ stijlPatch: { y: Number(e.target.value) } })}
                />
              </label>
              <div className='sb-host-balk-groep'>
                <span style={{ fontSize: '0.78rem' }}>{uk ? `Порядок: ${geselecteerdDomOv?.volgorde ?? 0}` : `Volgorde: ${geselecteerdDomOv?.volgorde ?? 0}`}</span>
                <button type='button' className='secondary small' onClick={() => updateDomOverride({ stijlPatch: { x: 0, y: 0 }, volgorde: undefined })}>
                  {uk ? 'Скинути зсув' : 'Positie herstellen'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Контекстна панель вибраної вставленої секції або елемента */}
      {isEditVisueel && !voorbeeldModus && !geselecteerdDom && geselecteerdInvoegSectie && (
        <div className='sb-host-el-balk' data-sb-host-ui='invoeg-balk' role='toolbar' aria-label={uk ? 'Властивості блока' : 'Blokeigenschappen'}>
          {geselecteerdInvoegElement ? (() => {
            const el = geselecteerdInvoegElement;
            const sId = geselecteerdInvoegSectie.id;
            const fg = el.stijl.tekstKleur || basisThema.tekst;
            const bg = el.stijl.achtergrond && el.stijl.achtergrond !== 'transparent' ? el.stijl.achtergrond : geselecteerdInvoegSectie.achtergrond;
            const elRatio = berekenContrast(fg, bg);
            const isVerborgenOp = Boolean(el.stijl.verborgenOp?.includes(apparaat));
            return (
              <>
                <strong className='sb-host-el-naam'>{el.naam || el.soort}</strong>
                {['kop', 'tekst', 'knop', 'kaart', 'vorm', 'formulier', 'aanbod', 'boeking'].includes(el.soort) && (
                  <button type='button' className='sb-actie-btn' onClick={() => setInlineInvoegTekst(el.tekst || '')}>
                    <Pencil size={13} /> {uk ? 'Текст' : 'Tekst'}
                  </button>
                )}
                {el.soort === 'widget-zandbak' && (
                  <button type='button' className={`sb-actie-btn ${zandbakCodeOpen ? 'is-actief' : ''}`} onClick={() => setZandbakCodeOpen((v) => !v)}>
                    <Code2 size={13} /> {uk ? 'Код віджета' : 'Widgetcode'}
                  </button>
                )}
                <label className='sb-actie-field' title={uk ? 'Розмір тексту (px)' : 'Tekstgrootte'}>
                  <span>px</span>
                  <input
                    type='number'
                    className='sb-actie-num'
                    aria-label={uk ? 'Розмір шрифту (px)' : 'Tekstgrootte (px)'}
                    min={10}
                    max={96}
                    value={el.stijl.groottePx ?? 16}
                    onChange={(e) => updateInvoegElement(sId, el.id, { stijlPatch: { groottePx: Math.max(10, Math.min(96, Number(e.target.value) || 16)) } })}
                  />
                </label>
                <label className='sb-actie-kleur' title={uk ? 'Колір тексту' : 'Tekstkleur'}>
                  <span>A</span>
                  <input
                    type='color'
                    value={/^#[0-9a-f]{6}$/i.test(fg) ? fg : '#1f2937'}
                    onChange={(e) => updateInvoegElement(sId, el.id, { stijlPatch: { tekstKleur: e.target.value } })}
                  />
                </label>
                <label className='sb-actie-kleur' title={uk ? 'Колір тла' : 'Achtergrond'}>
                  <span>■</span>
                  <input
                    type='color'
                    value={/^#[0-9a-f]{6}$/i.test(bg) ? bg : '#ffffff'}
                    onChange={(e) => updateInvoegElement(sId, el.id, { stijlPatch: { achtergrond: e.target.value } })}
                  />
                </label>
                {elRatio < 4.5 && (
                  <button type='button' className='sb-contrast-pil is-laag' onClick={() => updateInvoegElement(sId, el.id, { stijlPatch: { tekstKleur: kiesContrastKleur(fg, bg, 4.6) } })}>
                    <Wand2 size={12} /> {elRatio.toFixed(1)}:1
                  </button>
                )}
                <label className='sb-actie-field' title={uk ? 'Заокруглення (px)' : 'Hoekradius'}>
                  <span>R</span>
                  <input
                    type='number'
                    className='sb-actie-num'
                    aria-label={uk ? 'Заокруглення кутів (px)' : 'Hoekradius (px)'}
                    min={0}
                    max={99}
                    value={el.stijl.straalPx ?? 8}
                    onChange={(e) => updateInvoegElement(sId, el.id, { stijlPatch: { straalPx: Math.max(0, Math.min(99, Number(e.target.value) || 0)) } })}
                  />
                </label>
                <div className='sb-actie-groep'>
                  <button type='button' className={`sb-actie-icon ${el.stijl.tekstUitlijning === 'left' ? 'is-actief' : ''}`} aria-label={uk ? 'Вирівняти ліворуч' : 'Links uitlijnen'} title={uk ? 'Вирівняти ліворуч' : 'Links uitlijnen'} onClick={() => updateInvoegElement(sId, el.id, { stijlPatch: { tekstUitlijning: 'left' } })}><AlignLeft size={13} /></button>
                  <button type='button' className={`sb-actie-icon ${el.stijl.tekstUitlijning === 'center' ? 'is-actief' : ''}`} aria-label={uk ? 'Вирівняти по центру' : 'Centreren'} title={uk ? 'Вирівняти по центру' : 'Centreren'} onClick={() => updateInvoegElement(sId, el.id, { stijlPatch: { tekstUitlijning: 'center' } })}><AlignCenter size={13} /></button>
                  <button type='button' className={`sb-actie-icon ${el.stijl.tekstUitlijning === 'right' ? 'is-actief' : ''}`} aria-label={uk ? 'Вирівняти праворуч' : 'Rechts uitlijnen'} title={uk ? 'Вирівняти праворуч' : 'Rechts uitlijnen'} onClick={() => updateInvoegElement(sId, el.id, { stijlPatch: { tekstUitlijning: 'right' } })}><AlignRight size={13} /></button>
                </div>
                {el.soort === 'knop' && (
                  <input
                    type='text'
                    className='sb-actie-url'
                    placeholder={uk ? 'https://… / #якір' : 'https://… / #anker'}
                    value={el.actie?.doel ?? ''}
                    onChange={(e) => {
                      const raw = e.target.value;
                      const schoon = /^\s*(?:javascript|data|vbscript)\s*:/i.test(raw) ? '' : raw;
                      updateInvoegElement(sId, el.id, {
                        actie: {
                          soort: schoon.startsWith('#') ? 'anker' : schoon.startsWith('/') ? 'pagina' : 'url',
                          doel: schoon.startsWith('http') ? veiligeHref(schoon) : schoon,
                        },
                      });
                    }}
                  />
                )}
                {el.soort === 'afbeelding' && (
                  <input
                    type='text'
                    className='sb-actie-url'
                    placeholder={uk ? 'https://…/foto.webp' : 'https://…/afbeelding.webp'}
                    value={el.src ?? ''}
                    onChange={(e) => updateInvoegElement(sId, el.id, { src: veiligeAfbeeldingSrc(e.target.value) })}
                  />
                )}
                <button
                  type='button'
                  className='sb-actie-btn'
                  onClick={() => {
                    const prevLijst = el.stijl.verborgenOp ?? [];
                    const nextLijst = isVerborgenOp ? prevLijst.filter((a) => a !== apparaat) : [...prevLijst, apparaat];
                    updateInvoegElement(sId, el.id, { stijlPatch: { verborgenOp: nextLijst } });
                  }}
                >
                  {isVerborgenOp ? <Eye size={13} /> : <EyeOff size={13} />}
                  {isVerborgenOp ? (uk ? 'Показати' : 'Tonen') : (uk ? 'Сховати' : 'Verbergen')}
                </button>
                <button type='button' className='sb-actie-icon' aria-label={uk ? 'Закрити властивості елемента' : 'Elementeigenschappen sluiten'} title={uk ? 'Закрити властивості елемента' : 'Elementeigenschappen sluiten'} onClick={() => { setGeselecteerdElementId(null); setInlineInvoegTekst(null); setZandbakCodeOpen(false); }}><X size={13} /></button>
              </>
            );
          })() : (
            <>
              <strong className='sb-host-el-naam'>{geselecteerdInvoegSectie.naam}</strong>
              <div className='sb-actie-groep'>
                <button type='button' className={`sb-actie-icon ${geselecteerdInvoegSectie.indeling === 'kolom' ? 'is-actief' : ''}`} aria-label={uk ? 'Розміщення колонкою' : 'Kolomindeling'} title={uk ? 'Колонка' : 'Kolom'} onClick={() => updateInvoegSectie(geselecteerdInvoegSectie.id, { indeling: 'kolom' })}><Rows3 size={13} /></button>
                <button type='button' className={`sb-actie-icon ${geselecteerdInvoegSectie.indeling === 'rij' ? 'is-actief' : ''}`} aria-label={uk ? 'Розміщення рядком' : 'Rij-indeling'} title={uk ? 'Рядок' : 'Rij'} onClick={() => updateInvoegSectie(geselecteerdInvoegSectie.id, { indeling: 'rij' })}><Columns3 size={13} /></button>
                <button type='button' className={`sb-actie-icon ${geselecteerdInvoegSectie.indeling === 'raster' ? 'is-actief' : ''}`} aria-label={uk ? 'Розміщення сіткою' : 'Rasterindeling'} title={uk ? 'Сітка' : 'Raster'} onClick={() => updateInvoegSectie(geselecteerdInvoegSectie.id, { indeling: 'raster', kolommen: geselecteerdInvoegSectie.kolommen ?? 3 })}><LayoutGrid size={13} /></button>
              </div>
              <label className='sb-actie-kleur' title={uk ? 'Тло секції' : 'Sectie-achtergrond'}>
                <span>■</span>
                <input
                  type='color'
                  value={/^#[0-9a-f]{6}$/i.test(geselecteerdInvoegSectie.achtergrond) ? geselecteerdInvoegSectie.achtergrond : '#ffffff'}
                  onChange={(e) => updateInvoegSectie(geselecteerdInvoegSectie.id, { achtergrond: e.target.value })}
                />
              </label>
              <label className='sb-actie-field' title={uk ? 'Вертикальний відступ (px)' : 'Verticale ruimte'}>
                <span>Y</span>
                <input
                  type='number'
                  className='sb-actie-num'
                  aria-label={uk ? 'Вертикальний відступ (px)' : 'Verticale ruimte (px)'}
                  min={8}
                  max={220}
                  value={geselecteerdInvoegSectie.paddingY}
                  onChange={(e) => updateInvoegSectie(geselecteerdInvoegSectie.id, { paddingY: Math.max(8, Math.min(220, Number(e.target.value) || 24)) })}
                />
              </label>
              <button type='button' className='sb-actie-icon' aria-label={uk ? 'Закрити властивості розділу' : 'Sectie-eigenschappen sluiten'} title={uk ? 'Закрити властивості розділу' : 'Sectie-eigenschappen sluiten'} onClick={() => setGeselecteerdSectieId(null)}><X size={13} /></button>
            </>
          )}
        </div>
      )}

      {/* Редактор коду інтерактивного віджета на льоту */}
      {isEditVisueel && !voorbeeldModus && zandbakCodeOpen && geselecteerdInvoegSectie && geselecteerdInvoegElement?.soort === 'widget-zandbak' && geselecteerdInvoegElement.zandbak && (
        <div className='sb-host-tekst-editor' data-sb-host-ui='zandbak-code-editor'>
          <strong><Code2 size={14} /> {uk ? 'Код інтерактивного віджета' : 'Interactieve widgetcode'}</strong>
          <label className='sb-veld'><span>HTML</span>
            <textarea
              rows={3}
              value={geselecteerdInvoegElement.zandbak.html}
              onChange={(e) => updateInvoegElement(geselecteerdInvoegSectie.id, geselecteerdInvoegElement.id, {
                zandbak: { ...geselecteerdInvoegElement.zandbak!, html: e.target.value },
              })}
            />
          </label>
          <label className='sb-veld'><span>CSS</span>
            <textarea
              rows={3}
              value={geselecteerdInvoegElement.zandbak.css}
              onChange={(e) => updateInvoegElement(geselecteerdInvoegSectie.id, geselecteerdInvoegElement.id, {
                zandbak: { ...geselecteerdInvoegElement.zandbak!, css: e.target.value },
              })}
            />
          </label>
          <label className='sb-veld'><span>JavaScript</span>
            <textarea
              rows={3}
              value={geselecteerdInvoegElement.zandbak.js}
              onChange={(e) => updateInvoegElement(geselecteerdInvoegSectie.id, geselecteerdInvoegElement.id, {
                zandbak: { ...geselecteerdInvoegElement.zandbak!, js: e.target.value },
              })}
            />
          </label>
          <div className='sb-host-balk-groep'>
            <button type='button' className='secondary small' onClick={() => setZandbakCodeOpen(false)}>
              <Check size={13} /> {uk ? 'Готово' : 'Klaar'}
            </button>
          </div>
        </div>
      )}

      {/* Панель перемикання власних сторінок, якщо їх додано в наш сайт */}
      {customPaginas.length > 0 && !signedOut && (
        <nav className='sb-host-pag-balk' data-sb-host-ui='custom-pages-nav' aria-label={uk ? 'Власні сторінки сайту' : 'Eigen pagina’s'}>
          <button type='button' className={!actieveCustomPagina ? 'is-actief' : ''} onClick={() => kiesCustomPagina(null)}>
            {uk ? 'Основна сторінка' : 'Hoofdpagina'}
          </button>
          {customPaginas.map((p) => (
            <button key={p.id} type='button' className={actieveCustomPagina?.id === p.id ? 'is-actief' : ''} onClick={() => kiesCustomPagina(p.id)}>
              {p.titel}
            </button>
          ))}
        </nav>
      )}

      {geselecteerdDom?.zone === 'topbar' && topbarEl && selectieKaderNode ? createPortal(selectieKaderNode, topbarEl) : null}
      {geselecteerdDom?.zone === 'sidebar' && sidebarEl && selectieKaderNode ? createPortal(selectieKaderNode, sidebarEl) : null}

      <div
        ref={inhoudSchilRef}
        className='sb-host-inhoud-schil'
        style={isEditVisueel && apparaatBreedte ? { maxWidth: apparaatBreedte, margin: '0 auto' } : undefined}
      >
        {/* Рамка підсвітки вибраного елемента поверх сторінки */}
        {geselecteerdDom?.zone === 'inhoud' ? selectieKaderNode : null}

        {/* Плаваюча панель інлайн-редагування вибраного DOM-елемента */}
        {isEditVisueel && !voorbeeldModus && geselecteerdDom && inlineDomTekst !== null && (() => {
          const domOvRijk = geselecteerdDomOv as HostRijkOverride | undefined;
          const domEl = (selectedElRef.current && selectedElRef.current.isConnected && !isHostUiElement(selectedElRef.current)
            ? selectedElRef.current
            : null) ?? zoekDoelElementenOpSleutel(geselecteerdDom.sleutel)[0] ?? null;
          const ruwTag = domOvRijk?.semantischeTag || domEl?.tagName?.toLowerCase() || 'p';
          const beginTag: InlineTagKeuze = (ruwTag === 'h1' || ruwTag === 'h2' || ruwTag === 'h3' || ruwTag === 'h4') ? ruwTag : 'p';
          const beginBold = domOvRijk?.stijl?.gewicht !== undefined
            ? domOvRijk.stijl.gewicht >= 600
            : /^H[1-4]$/.test(domEl?.tagName || '');
          const beginKleur = /^#[0-9a-f]{6}$/i.test(contrastFg) ? contrastFg : '#1f2937';
          const beginOffsetX = domOvRijk?.stijl?.x ?? 0;
          const beginOffsetY = domOvRijk?.stijl?.y ?? 0;
          const containerBreedte = inhoudSchilRef.current?.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 960);
          return (
            <FloatingInlineTekstBalk
              key={`dom:${geselecteerdDom.sleutel}:${doelScope}`}
              uk={uk}
              dataUi='tekst-editor'
              titel={geselecteerdDom.label}
              rect={geselecteerdDom.rect}
              containerWidth={containerBreedte}
              zone={geselecteerdDom.zone}
              beginTekst={inlineDomTekst}
              beginHtml={domOvRijk?.rijkTekstHtml}
              beginTag={beginTag}
              beginBold={beginBold}
              beginItalic={false}
              beginKleur={beginKleur}
              beginHref={domHrefTekst ?? domOvRijk?.href ?? geselecteerdDom.huidigHref}
              toonHref={geselecteerdDom.huidigHref !== ''}
              beginOffsetX={beginOffsetX}
              beginOffsetY={beginOffsetY}
              onLiveOffset={(nx, ny) => {
                if (!domEl) return;
                const ds = domEl.dataset as Record<string, string | undefined> | undefined;
                if (ds) ds.sbOrigTransform ??= domEl.style.transform || '';
                const orig = ds?.sbOrigTransform ?? '';
                domEl.style.transform = orig ? `${orig} translate3d(${nx}px, ${ny}px, 0)` : `translate3d(${nx}px, ${ny}px, 0)`;
              }}
              onSave={(res) => {
                const stijlPatch: Partial<ElementStijl> = {};
                if (res.bold !== beginBold) stijlPatch.gewicht = res.bold ? 700 : 400;
                if (res.kleur && res.kleur !== beginKleur) stijlPatch.tekstKleur = res.kleur;
                if (res.x !== beginOffsetX || res.y !== beginOffsetY) {
                  stijlPatch.x = res.x;
                  stijlPatch.y = res.y;
                }
                updateDomOverride({
                  tekst: res.tekst.slice(0, 12000),
                  rijkTekstHtml: res.rijkTekstHtml,
                  semantischeTag: res.tag,
                  ...(geselecteerdDom.huidigHref !== '' && res.href ? { href: res.href } : {}),
                  ...(Object.keys(stijlPatch).length > 0 ? { stijlPatch } : {}),
                });
                setInlineDomTekst(null);
              }}
              onReset={() => {
                updateDomOverride({
                  tekst: undefined,
                  rijkTekstHtml: undefined,
                  semantischeTag: undefined,
                  stijlPatch: { x: 0, y: 0 },
                });
                setInlineDomTekst(null);
              }}
              onCancel={() => {
                if (domEl) {
                  const ds = domEl.dataset as Record<string, string | undefined> | undefined;
                  const orig = ds?.sbOrigTransform ?? '';
                  domEl.style.transform = (beginOffsetX !== 0 || beginOffsetY !== 0)
                    ? (orig ? `${orig} translate3d(${beginOffsetX}px, ${beginOffsetY}px, 0)` : `translate3d(${beginOffsetX}px, ${beginOffsetY}px, 0)`)
                    : orig;
                }
                setInlineDomTekst(null);
              }}
            />
          );
        })()}

        {/* Плаваюча панель інлайн-редагування вставленого елемента */}
        {isEditVisueel && !voorbeeldModus && !geselecteerdDom && geselecteerdInvoegSectie && geselecteerdInvoegElement && inlineInvoegTekst !== null && (() => {
          const sId = geselecteerdInvoegSectie.id;
          const el = geselecteerdInvoegElement;
          const schil = inhoudSchilRef.current;
          const elNode = schil?.querySelector<HTMLElement>(`[data-sb-invoeg-el-id="${el.id.replace(/"/g, '')}"]`) ?? null;
          const rect = elNode ? berekenDomRect(elNode, 'inhoud') : { left: 24, top: 80, width: 320, height: 48 };
          const containerBreedte = schil?.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 960);
          const ruwTag = el.semantischeTag || (el.soort === 'kop' ? `h${Math.min(4, Math.max(1, el.niveau ?? 2))}` : 'p');
          const beginTag: InlineTagKeuze = (ruwTag === 'h1' || ruwTag === 'h2' || ruwTag === 'h3' || ruwTag === 'h4') ? ruwTag : 'p';
          const beginBold = el.stijl.gewicht !== undefined ? el.stijl.gewicht >= 600 : el.soort === 'kop';
          const beginKleur = /^#[0-9a-f]{6}$/i.test(el.stijl.tekstKleur || '') ? String(el.stijl.tekstKleur) : (basisThema.tekst || '#1f2937');
          const beginOffsetX = el.stijl.x ?? 0;
          const beginOffsetY = el.stijl.y ?? 0;
          return (
            <FloatingInlineTekstBalk
              key={`invoeg:${sId}:${el.id}`}
              uk={uk}
              dataUi='invoeg-tekst-editor'
              titel={el.naam || el.soort}
              rect={rect}
              containerWidth={containerBreedte}
              zone='inhoud'
              beginTekst={inlineInvoegTekst}
              beginHtml={el.rijkTekstHtml}
              beginTag={beginTag}
              beginBold={beginBold}
              beginItalic={false}
              beginKleur={beginKleur}
              beginHref={el.actie?.doel ?? ''}
              toonHref={el.soort === 'knop'}
              beginOffsetX={beginOffsetX}
              beginOffsetY={beginOffsetY}
              onLiveOffset={(nx, ny) => {
                if (!elNode) return;
                const ds = elNode.dataset as Record<string, string | undefined> | undefined;
                if (ds) ds.sbOrigTransform ??= elNode.style.transform || '';
                const orig = ds?.sbOrigTransform ?? '';
                elNode.style.transform = orig ? `${orig} translate3d(${nx}px, ${ny}px, 0)` : `translate3d(${nx}px, ${ny}px, 0)`;
              }}
              onSave={(res) => {
                const stijlPatch: Partial<ElementStijl> = {};
                if (res.bold !== beginBold) stijlPatch.gewicht = res.bold ? 700 : 400;
                if (res.kleur && res.kleur !== beginKleur) stijlPatch.tekstKleur = res.kleur;
                if (res.x !== beginOffsetX || res.y !== beginOffsetY) {
                  stijlPatch.x = res.x;
                  stijlPatch.y = res.y;
                }
                updateInvoegElement(sId, el.id, {
                  tekst: res.tekst.slice(0, 12000),
                  rijkTekstHtml: res.rijkTekstHtml,
                  semantischeTag: res.tag,
                  ...(el.soort === 'knop' && res.href ? {
                    actie: {
                      ...(el.actie ?? { soort: 'url', doel: '' }),
                      soort: res.href.startsWith('#') ? 'anker' : res.href.startsWith('/') ? 'pagina' : 'url',
                      doel: res.href,
                    },
                  } : {}),
                  ...(Object.keys(stijlPatch).length > 0 ? { stijlPatch } : {}),
                });
                setInlineInvoegTekst(null);
              }}
              onReset={() => {
                updateInvoegElement(sId, el.id, {
                  rijkTekstHtml: undefined,
                  semantischeTag: undefined,
                  stijlPatch: { x: 0, y: 0 },
                });
                setInlineInvoegTekst(null);
              }}
              onCancel={() => {
                if (elNode) {
                  const ds = elNode.dataset as Record<string, string | undefined> | undefined;
                  const orig = ds?.sbOrigTransform ?? '';
                  elNode.style.transform = (beginOffsetX !== 0 || beginOffsetY !== 0)
                    ? (orig ? `${orig} translate3d(${beginOffsetX}px, ${beginOffsetY}px, 0)` : `translate3d(${beginOffsetX}px, ${beginOffsetY}px, 0)`)
                    : orig;
                }
                setInlineInvoegTekst(null);
              }}
            />
          );
        })()}

        {actieveCustomPagina ? (
          <div className='sb-host-custom-pag' data-sb-host-ui={isEditVisueel && !voorbeeldModus ? 'custom-page' : undefined}>
            <HostSectieSlot
              plaats='boven-inhoud'
              secties={actieveCustomPagina.secties.map((sec, idx) => ({ id: sec.id, plaats: 'boven-inhoud', volgorde: idx, sectie: sec }))}
              taal={lang}
              thema={basisThema}
              apparaat={apparaat}
              bewerkModus={isEditVisueel && !voorbeeldModus}
              geselecteerdSectieId={geselecteerdSectieId}
              geselecteerdElementId={geselecteerdElementId}
              onSelectSectie={(sId) => { setGeselecteerdSectieId(sId); setGeselecteerdElementId(null); setGeselecteerdDom(null); setInlineInvoegTekst(null); setZandbakCodeOpen(false); }}
              onSelectElement={(sId, eId) => { setGeselecteerdSectieId(sId); setGeselecteerdElementId(eId); setGeselecteerdDom(null); setInlineInvoegTekst(null); setZandbakCodeOpen(false); }}
              onCommitElementTekst={(sId, eId, tekst) => updateInvoegElement(sId, eId, { tekst: tekst.slice(0, 12000), rijkTekstHtml: undefined })}
              onStartInlineEdit={(sId, eId) => {
                const sec = actieveCustomPagina.secties.find((item) => item.id === sId);
                const found = sec ? zoekElement([sec], eId)?.element : null;
                setGeselecteerdSectieId(sId);
                setGeselecteerdElementId(eId);
                setGeselecteerdDom(null);
                setInlineDomTekst(null);
                setZandbakCodeOpen(false);
                setInlineInvoegTekst(found?.tekst ?? '');
              }}
              onVerplaatsSectie={(sId, dir) => commitConcept((prev) => ({
                ...prev,
                aangepastePaginas: prev.aangepastePaginas.map((pg) => {
                  if (pg.id !== actieveCustomPagina.id) return pg;
                  const idx = pg.secties.findIndex((s) => s.id === sId);
                  const nieuwIdx = idx + dir;
                  if (idx < 0 || nieuwIdx < 0 || nieuwIdx >= pg.secties.length) return pg;
                  const lijst = [...pg.secties];
                  const [item] = lijst.splice(idx, 1);
                  lijst.splice(nieuwIdx, 0, item);
                  return { ...pg, secties: lijst };
                }),
              }))}
              onVerwijderSectie={(sId) => {
                commitConcept((prev) => ({
                  ...prev,
                  aangepastePaginas: prev.aangepastePaginas.map((pg) => (pg.id === actieveCustomPagina.id ? {
                    ...pg,
                    secties: pg.secties.filter((sec) => sec.id !== sId),
                  } : pg)),
                }));
                if (geselecteerdSectieId === sId) { setGeselecteerdSectieId(null); setGeselecteerdElementId(null); }
              }}
              onVerwijderElement={(sId, eId) => {
                commitConcept((prev) => ({
                  ...prev,
                  aangepastePaginas: prev.aangepastePaginas.map((pg) => (pg.id === actieveCustomPagina.id ? {
                    ...pg,
                    secties: pg.secties.map((sec) => (sec.id === sId ? { ...sec, kinderen: verwijderSectieElement([sec], eId)[0]?.kinderen ?? sec.kinderen } : sec)),
                  } : pg)),
                }));
                if (geselecteerdElementId === eId) setGeselecteerdElementId(null);
              }}
              onOpenToevoegenInSlot={(_pl, sId) => {
                setDoelSectieVoorEl(sId ?? null);
                setZijPaneel('toevoegen');
              }}
              onOpenAiVoorSlot={(_pl, sId) => {
                if (sId) setGeselecteerdSectieId(sId);
                setZijPaneel('ai');
              }}
            />
          </div>
        ) : (
          <>
            {sectieSlots('boven-held')}
            {sectieSlots('onder-held')}
            {sectieSlots('boven-inhoud')}
            <div className='sb-host-pagina-kern'>
              {children}
            </div>
            {sectieSlots('onder-inhoud')}
            {sectieSlots('voet')}
          </>
        )}
      </div>
    </div>
  );
}
