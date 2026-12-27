// Cloud vNext — de pagina (vlag cloud-vnext, migratie 0130), binnen de bestaande CanonicalChrome; de onderdelen zijn de
// tabbladen van de dienst cloud (public/canonical-service.js). De oude pagina (src/CloudFunctioneelWeergave.tsx) blijft achter
// de vlag UIT volledig bestaan; beide lezen dezelfde records. Agenda en Foto's hergebruiken de bestaande Google-weergaven.
import IntegratieStrook from '../integraties/IntegratieStrook'; // UI-013 fase 2: gedeelde verbindingenstrook (vlag integraties-catalogus-v2)
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays, Clock3, Cloud, FolderOpen, FolderPlus, Images, Inbox, Link2, LayoutDashboard, MoreHorizontal, Plus, RefreshCw, Search, Settings2, Share2, Star, Upload, Users } from 'lucide-react';
import { MaquetteAnkerRail, abonneerOpenLaag, type MaquetteAnkerItem } from '../maquette-kern';
import SectieKop, { type SectieKopStatistiek } from '../ontwerp/SectieKop';
import IcoonActieKnop from '../ontwerp/IcoonActieKnop';
import { useIsMaquette } from '../thema/gebruikThema';
import { cloudClient, CloudFout, type Overzicht as OverzichtUit } from './cloud-client';
import { bytesTekst, foutTekst, tr, useSmal, type Lang } from './tekst';
import { paginaVerborgen } from '../foto/foto-vlaggen';
import { DIEPE_PARAMS, diepeWaarde, wisDiepeParams } from '../../shared/zoek-diepe-link';
import { sessieZet } from './hulp';
import './cloud-vnext.css';
import './cloud-vnext-integraties.css';
import './cloud-vnext-delen.css';

const Overzicht = lazy(() => import('./onderdelen/Overzicht'));
const Bestanden = lazy(() => import('./onderdelen/Bestanden'));
const Gedeeld = lazy(() => import('./onderdelen/Gedeeld'));
const Werkruimtes = lazy(() => import('./onderdelen/Werkruimtes'));
const Vastleggen = lazy(() => import('./onderdelen/Vastleggen'));
const PostvakIn = lazy(() => import('./onderdelen/PostvakIn'));
const Zoeken = lazy(() => import('./onderdelen/Zoeken'));
const Recent = lazy(() => import('./onderdelen/Recent'));
const VerbindingenCentrum = lazy(() => import('../verbindingen/VerbindingenCentrum'));
const Bron = lazy(() => import('./onderdelen/Bron'));
const AgendaFotos = lazy(() => import('./onderdelen/AgendaFotos'));

export type CloudTab = 'overview' | 'files' | 'shared' | 'workspaces' | 'capture' | 'inbox' | 'search' | 'recent' | 'calendar' | 'photos' | 'accounts' | 'google' | 'onedrive' | 'dropbox';
const TABS: readonly CloudTab[] = ['overview', 'files', 'shared', 'workspaces', 'capture', 'inbox', 'search', 'recent', 'calendar', 'photos', 'accounts', 'google', 'onedrive', 'dropbox'];
const OVERLAP_SELECTOR = '.cvn-laag, [data-cvn-mapkiezer], [data-cvn-upload-scherm], .cvn-uploads.is-scherm, .drive-viewer-backdrop, .cloud-dialog-backdrop, [data-universeel-bestand-open], .universeel-bestand-venster:not([hidden])';

export type OnderdeelProps = {
  lang: Lang; smal: boolean; userEmail: string; sourceOrigin: string; tabContext: string;
  ov: OverzichtUit | null; vernieuw: () => Promise<void>; toon: (t: string) => void; naarTab: (t: CloudTab) => void;
};
const LABEL: Record<CloudTab, [string, string]> = {
  overview: ['Огляд', 'Overzicht'], files: ['Мої файли', 'Mijn bestanden'], shared: ['Спільний доступ', 'Gedeeld'],
  workspaces: ['Робочі простори', 'Werkruimtes'], capture: ['Швидко зберегти', 'Snel opslaan'],
  inbox: ['Швидкий вхід', 'Snelle invoer'], search: ['Пошук', 'Zoeken'], recent: ['Останні', 'Recent'], calendar: ['Календар', 'Agenda'], photos: ['Фото', 'Foto’s'],
  accounts: ['Інтеграції', 'Integraties'], google: ['Google Drive', 'Google Drive'], onedrive: ['OneDrive', 'OneDrive'], dropbox: ['Dropbox', 'Dropbox'],
};

type HeldInhoud = {
  voor: [string, string];
  cursief: [string, string];
};

const HELD_TEKST: Record<CloudTab, HeldInhoud> = {
  overview: {
    voor: ['Ваші файли у', 'Uw bestanden in'],
    cursief: ['спокійному ладі', 'rustige orde'],
  },
  files: {
    voor: ['Теки, документи та', 'Mappen, documenten en'],
    cursief: ['живі архіви', 'levende archieven'],
  },
  shared: {
    voor: ['Захищені посилання та', 'Beschermde koppelingen en'],
    cursief: ['спільні теки', 'gedeelde mappen'],
  },
  workspaces: {
    voor: ['Тематичні полиці для', 'Themaplanken voor'],
    cursief: ['спільного задуму', 'elk vraagstuk'],
  },
  capture: {
    voor: ['Миттєво збережіть', 'Leg een gedachte'],
    cursief: ['думку чи файл', 'of bestand vast'],
  },
  inbox: {
    voor: ['Нерозкладені знахідки', 'Onverdeelde vangst'],
    cursief: ['чекають на місце', 'klaar voor ordening'],
  },
  search: {
    voor: ['Пошук за назвами та', 'Zoeken op naam en'],
    cursief: ['вмістом документів', 'herkende inhoud'],
  },
  recent: {
    voor: ['Нещодавно відкриті й', 'Onlangs geopende en'],
    cursief: ['оновлені файли', 'bijgewerkte bestanden'],
  },
  calendar: {
    voor: ['Розклад зустрічей і', 'Planning van afspraken en'],
    cursief: ['спільний ритм дня', 'dagelijks ritme'],
  },
  photos: {
    voor: ['Галерея спогадів і', 'Galerij van beelden en'],
    cursief: ['візуальних добірок', 'visuele collecties'],
  },
  accounts: {
    voor: ['Узгоджені джерела під', 'Verbonden bronnen onder'],
    cursief: ['вашим наглядом', 'uw regie'],
  },
  google: {
    voor: ['Перегляд файлів із', 'Bestanden bekijken uit'],
    cursief: ['Google Drive', 'Google Drive'],
  },
  onedrive: {
    voor: ['Огляд з’єднання з', 'Overzicht van koppeling met'],
    cursief: ['OneDrive', 'OneDrive'],
  },
  dropbox: {
    voor: ['Огляд з’єднання з', 'Overzicht van koppeling met'],
    cursief: ['Dropbox', 'Dropbox'],
  },
};

/**
 * ZOEKDIEP-001 (05.11.2026): een diepe link uit de zoekindex (?open_item_id= of ?open_file_id=&open_drive_principal=) gaat naar de
 * bestaande overdracht tussen onderdelen (sessionStorage 'cvn-open' / 'cvn-drive-open'), en de parameters verdwijnen uit het adres.
 * Geeft het tabblad terug dat de overdracht oppakt. Draait tijdens de render; gooit React die render weg (Suspense), dan staat
 * de uitkomst nog in diepWachtend, want het adres is dan al schoon. Het effect van de pagina wist haar.
 */
let diepWachtend: CloudTab | '' = '';
function neemDiepeLink(): CloudTab | '' {
  if (typeof location === 'undefined') return '';
  const item = diepeWaarde(location.search, DIEPE_PARAMS.item);
  const bestand = diepeWaarde(location.search, DIEPE_PARAMS.bestand);
  if (item) { sessieZet('cvn-open', item); wisDiepeParams(DIEPE_PARAMS.item); return (diepWachtend = 'files'); }
  if (bestand) {
    sessieZet('cvn-drive-open', JSON.stringify({ bestand, principal: diepeWaarde(location.search, DIEPE_PARAMS.drivePrincipal) }));
    wisDiepeParams(DIEPE_PARAMS.bestand, DIEPE_PARAMS.drivePrincipal); return (diepWachtend = 'google');
  }
  return diepWachtend;
}
const ICOON: Record<CloudTab, typeof Cloud> = { overview: LayoutDashboard, files: FolderOpen, shared: Share2, workspaces: Users, capture: Upload, inbox: Inbox, search: Search, recent: CalendarDays, calendar: CalendarDays, photos: Images, accounts: Link2, google: Cloud, onedrive: Cloud, dropbox: Cloud };

export default function CloudPagina({ lang, tab, userEmail, sourceOrigin, tabContext, onNavigateTab }: { lang: Lang; tab: string; userEmail: string; sourceOrigin: string; tabContext: string; onNavigateTab: (id: string) => void }) {
  const smal = useSmal();
  const isMaquette = useIsMaquette();
  const huidig: CloudTab = (TABS as readonly string[]).includes(tab) ? (tab as CloudTab) : 'overview';
  // Tijdens de eerste render (vóór de effecten van de onderdelen), zodat «Мої файли» de overdracht bij binnenkomst al vindt.
  const diep = useRef<CloudTab | '' | null>(null);
  if (diep.current === null) diep.current = neemDiepeLink();
  const [ov, setOv] = useState<OverzichtUit | null>(null);
  const [fout, setFout] = useState('');
  const [melding, setMelding] = useState('');
  const [overlaptOpen, setOverlaptOpen] = useState<boolean>(false);
  const toon = useCallback((t: string) => { setMelding(t); window.setTimeout(() => setMelding(''), 4500); }, []);
  const vernieuw = useCallback(async () => {
    try { setOv(await cloudClient.overzicht()); setFout(''); }
    catch (e) { const code = e instanceof CloudFout ? e.code : 'FOUT'; if (code !== 'NOG_NIET_GEBOUWD') setFout(foutTekst(lang, code)); }
  }, [lang]);
  useEffect(() => { void vernieuw(); }, [vernieuw]);
  const naarTab = useCallback((t: CloudTab) => onNavigateTab(t), [onNavigateTab]);
  useEffect(() => { const d = diep.current; diepWachtend = ''; if (d && d !== huidig) naarTab(d); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Приховуємо якірну рейку Макета, коли відкрито портальний шар .cvn-laag, діалог вибору теки або переглядач файлів.
  useEffect(() => {
    if (!isMaquette || typeof document === 'undefined') {
      setOverlaptOpen(false);
      return;
    }
    return abonneerOpenLaag(OVERLAP_SELECTOR, setOverlaptOpen, {
      wortel: 'beide',
      attributeFilter: ['class', 'open', 'hidden', 'data-universeel-bestand-open'],
      htmlAttributeFilter: ['data-universeel-bestand-open'],
    });
  }, [isMaquette, huidig]);

  const props: OnderdeelProps = useMemo(() => ({ lang, smal, userEmail, sourceOrigin, tabContext, ov, vernieuw, toon, naarTab }), [lang, smal, userEmail, sourceOrigin, tabContext, ov, vernieuw, toon, naarTab]);

  const [actiefAnker, setActiefAnker] = useState('cvn-ov-statistiek');
  useEffect(() => {
    if (huidig === 'overview') setActiefAnker('cvn-ov-statistiek');
    else if (huidig === 'accounts') setActiefAnker('cvi-gekoppeld-kop');
    else setActiefAnker('cvn-inhoud');
  }, [huidig]);

  const springNaarSectie = useCallback((id: string) => {
    setActiefAnker(id);
    if (id === 'cvn-boven') {
      document.querySelector<HTMLElement>('.canonical-workspace')?.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);

  const ankerItems = useMemo<ReadonlyArray<MaquetteAnkerItem>>(() => {
    if (!isMaquette) return [];
    const trLabel = (uk: string, nl: string) => tr(lang, uk, nl);
    const verversActie: MaquetteAnkerItem = {
      id: 'cvn-actie-vernieuw',
      label: trLabel('Оновити дані', 'Gegevens vernieuwen'),
      soort: 'actie',
      icoon: RefreshCw,
      onActie: () => { void vernieuw(); },
    };
    const sectieActies = (acties: MaquetteAnkerItem[]): MaquetteAnkerItem => ({
      id: `groep-cloud-acties-${huidig}`,
      label: trLabel('Дії сторінки', 'Pagina-acties'),
      soort: 'groep',
      openStandaard: true,
      kiesbaar: false,
      icoon: Settings2,
      kinderen: [...acties, verversActie],
    });

    if (huidig === 'overview') {
      return [
        {
          id: 'groep-cloud-ov',
          label: trLabel('Огляд сховища', 'Opslagoverzicht'),
          soort: 'groep',
          openStandaard: true,
          kiesbaar: false,
          icoon: LayoutDashboard,
          kinderen: [
            { id: 'cvn-ov-statistiek', label: trLabel('Обсяги й типи', 'Omvang en typen'), icoon: FolderOpen, badge: ov?.stats.aantal || undefined },
            { id: 'cvn-ov-acties', label: trLabel('Швидкі переходи', 'Snelle acties'), icoon: Upload },
            { id: 'cvn-ov-recent', label: trLabel('Останні файли', 'Recente bestanden'), icoon: Clock3, badge: ov?.recent.length || undefined },
            { id: 'cvn-ov-favorieten', label: trLabel('Обрані файли', 'Favorieten'), icoon: Star, badge: ov?.favorieten.length || undefined },
          ],
        },
        sectieActies([
          { id: 'cvn-actie-upload', label: trLabel('До файлів і завантаження', 'Naar uploaden'), soort: 'actie', icoon: Upload, onActie: () => naarTab('files') },
          { id: 'cvn-actie-nieuwemap', label: trLabel('Створити теку', 'Nieuwe map'), soort: 'actie', icoon: FolderPlus, onActie: () => { sessieZet('cvn-nieuwe-map', '1'); naarTab('files'); } },
          { id: 'cvn-actie-zoek', label: trLabel('Пошук у хмарі', 'Zoeken in cloud'), soort: 'actie', icoon: Search, onActie: () => naarTab('search') },
        ]),
      ];
    }
    if (huidig === 'files') {
      return [
        {
          id: 'groep-cloud-files',
          label: trLabel('Файловий простір', 'Bestandsruimte'),
          soort: 'groep',
          openStandaard: true,
          kiesbaar: false,
          icoon: FolderOpen,
          kinderen: [
            { id: 'cvn-kop', label: trLabel('Верхня панель', 'Bovenbalk'), icoon: LayoutDashboard },
            { id: 'cvn-inhoud', label: trLabel('Список файлів і тек', 'Lijst van bestanden en mappen'), icoon: FolderOpen, badge: ov?.stats.aantal || undefined },
          ],
        },
        sectieActies([
          { id: 'cvn-actie-f-upload', label: trLabel('Завантажити файл', 'Bestand uploaden'), soort: 'actie', icoon: Upload, onActie: () => document.querySelector<HTMLButtonElement>('[data-cvn-upload="knop"]')?.click() },
          { id: 'cvn-actie-f-map', label: trLabel('Нова тека', 'Nieuwe map'), soort: 'actie', icoon: FolderPlus, onActie: () => document.querySelector<HTMLButtonElement>('[data-cvn-nieuwe-map]')?.click() },
          { id: 'cvn-actie-f-zoek', label: trLabel('Пошук у хмарі', 'Zoeken in cloud'), soort: 'actie', icoon: Search, onActie: () => naarTab('search') },
        ]),
      ];
    }
    if (huidig === 'accounts') {
      return [
        {
          id: 'groep-cloud-acc',
          label: trLabel('Секції інтеграцій', 'Integratiesecties'),
          soort: 'groep',
          openStandaard: true,
          kiesbaar: false,
          icoon: Link2,
          kinderen: [
            { id: 'cvi-gekoppeld-kop', label: trLabel('Підключені облікові записи', 'Gekoppelde accounts'), icoon: Link2 },
            { id: 'cvi-beschikbaar-kop', label: trLabel('Доступні провайдери', 'Beschikbare aanbieders'), icoon: Cloud },
            { id: 'cvi-sync-kop', label: trLabel('Стан синхронізації', 'Synchronisatiestatus'), icoon: RefreshCw },
          ],
        },
        sectieActies([
          { id: 'cvn-actie-bestanden', label: trLabel('Мої файли', 'Mijn bestanden'), soort: 'actie', icoon: FolderOpen, onActie: () => naarTab('files') },
        ]),
      ];
    }
    if (huidig === 'workspaces') {
      return [
        {
          id: 'groep-cloud-ws',
          label: trLabel('Робочі простори', 'Werkruimtes'),
          soort: 'groep',
          openStandaard: true,
          kiesbaar: false,
          icoon: Users,
          kinderen: [
            { id: 'cvn-kop', label: trLabel('Заголовок і зведення', 'Kop en overzicht'), icoon: LayoutDashboard },
            { id: 'cvn-inhoud', label: trLabel('Усі простори', 'Alle werkruimtes'), icoon: Users, badge: ov?.workspaces.length || undefined },
          ],
        },
        sectieActies([
          { id: 'cvn-actie-ws-nieuw', label: trLabel('Створити простір', 'Werkruimte aanmaken'), soort: 'actie', icoon: Plus, onActie: () => document.querySelector<HTMLButtonElement>('[data-cvn-ws-nieuw]')?.click() },
        ]),
      ];
    }
    const sectieIcoon = ICOON[huidig] || Cloud;
    return [
      {
        id: `groep-cloud-${huidig}`,
        label: tr(lang, LABEL[huidig][0], LABEL[huidig][1]),
        soort: 'groep',
        openStandaard: true,
        kiesbaar: false,
        icoon: sectieIcoon,
        kinderen: [
          { id: 'cvn-boven', label: trLabel('Початок сторінки', 'Bovenaan pagina'), icoon: LayoutDashboard },
          { id: 'cvn-inhoud', label: trLabel('Робоча область', 'Werkvlak'), icoon: sectieIcoon },
        ],
      },
      sectieActies([
        ...(huidig !== 'capture' ? [{ id: 'cvn-actie-capture', label: trLabel('Швидко зберегти', 'Snel opslaan'), soort: 'actie' as const, icoon: Upload, onActie: () => naarTab('capture') }] : []),
        ...(huidig !== 'search' ? [{ id: 'cvn-actie-zoek-nav', label: trLabel('Пошук у хмарі', 'Zoeken in cloud'), soort: 'actie' as const, icoon: Search, onActie: () => naarTab('search') }] : []),
      ]),
    ];
  }, [isMaquette, huidig, lang, ov, vernieuw, naarTab]);

  const heldStatistieken = useMemo<ReadonlyArray<SectieKopStatistiek> | undefined>(() => {
    if (!isMaquette || !ov) return undefined;
    if (huidig === 'overview' || huidig === 'files') {
      return [
        { waarde: ov.stats.aantal, label: tr(lang, 'файлів', 'bestanden') },
        { waarde: bytesTekst(lang, ov.stats.bytes), label: tr(lang, 'зайнято', 'in gebruik') },
        { waarde: ov.favorieten.length, label: tr(lang, 'в обраному', 'favorieten') },
        { waarde: ov.workspaces.length, label: tr(lang, 'просторів', 'werkruimtes') },
      ];
    }
    if (huidig === 'workspaces') {
      return [
        { waarde: ov.workspaces.length, label: tr(lang, 'просторів', 'werkruimtes') },
        { waarde: ov.stats.aantal, label: tr(lang, 'файлів у сховищі', 'bestanden in opslag') },
      ];
    }
    if (huidig === 'recent') {
      return [
        { waarde: ov.recent.length, label: tr(lang, 'нещодавніх', 'recent') },
        { waarde: ov.favorieten.length, label: tr(lang, 'в обраному', 'favorieten') },
      ];
    }
    if (huidig === 'accounts') {
      return [
        { waarde: ov.stats.aantal, label: tr(lang, 'власних файлів', 'eigen bestanden') },
        { waarde: bytesTekst(lang, ov.stats.bytes), label: tr(lang, 'обсяг на сервері', 'serveromvang') },
      ];
    }
    if (huidig === 'shared' || huidig === 'capture' || huidig === 'inbox' || huidig === 'search') {
      return [
        { waarde: ov.stats.aantal, label: tr(lang, 'файлів', 'bestanden') },
        { waarde: bytesTekst(lang, ov.stats.bytes), label: tr(lang, 'зайнято', 'in gebruik') },
      ];
    }
    return undefined;
  }, [isMaquette, ov, huidig, lang]);

  const heldActies = useMemo(() => {
    if (!isMaquette) return { primair: undefined, secundair: undefined };
    const nieuweMapViaSessie = () => {
      sessieZet('cvn-nieuwe-map', '1');
      naarTab('files');
    };
    switch (huidig) {
      case 'overview':
        return {
          primair: { label: tr(lang, 'Завантажити файли', 'Bestanden uploaden'), icoon: '↑', onClick: () => naarTab('files') },
          secundair: { label: tr(lang, 'Нова тека', 'Nieuwe map'), onClick: nieuweMapViaSessie },
        };
      case 'files':
        return {
          primair: {
            label: tr(lang, 'Завантажити', 'Uploaden'),
            icoon: '↑',
            onClick: () => document.querySelector<HTMLButtonElement>('[data-cvn-upload="knop"]')?.click(),
          },
          secundair: {
            label: tr(lang, 'Нова тека', 'Nieuwe map'),
            onClick: () => document.querySelector<HTMLButtonElement>('[data-cvn-nieuwe-map]')?.click(),
          },
        };
      case 'workspaces':
        return {
          primair: {
            label: tr(lang, 'Створити простір', 'Werkruimte aanmaken'),
            icoon: '+',
            onClick: () => document.querySelector<HTMLButtonElement>('[data-cvn-ws-nieuw]')?.click(),
          },
          secundair: { label: tr(lang, 'Мої файли', 'Mijn bestanden'), onClick: () => naarTab('files') },
        };
      case 'accounts':
        return {
          primair: { label: tr(lang, 'Мої файли', 'Mijn bestanden'), icoon: '↗', onClick: () => naarTab('files') },
          secundair: { label: tr(lang, 'Пошук у хмарі', 'Zoeken in cloud'), onClick: () => naarTab('search') },
        };
      case 'shared':
        return {
          primair: { label: tr(lang, 'Поділитися з файлів', 'Delen vanuit bestanden'), icoon: '↗', onClick: () => naarTab('files') },
          secundair: { label: tr(lang, 'Огляд сховища', 'Opslagoverzicht'), onClick: () => naarTab('overview') },
        };
      case 'capture':
        return {
          primair: undefined,
          secundair: { label: tr(lang, 'Швидкий вхід', 'Snelle invoer'), onClick: () => naarTab('inbox') },
        };
      case 'inbox':
        return {
          primair: { label: tr(lang, 'Швидко зберегти', 'Snel opslaan'), icoon: '+', onClick: () => naarTab('capture') },
          secundair: { label: tr(lang, 'Мої файли', 'Mijn bestanden'), onClick: () => naarTab('files') },
        };
      case 'search':
      case 'recent':
        return {
          primair: undefined,
          secundair: { label: tr(lang, 'Мої файли', 'Mijn bestanden'), onClick: () => naarTab('files') },
        };
      default:
        return {
          primair: undefined,
          secundair: { label: tr(lang, 'З’єднання', 'Koppelingen'), onClick: () => naarTab('accounts') },
        };
    }
  }, [isMaquette, huidig, lang, naarTab]);

  const onderdeel = () => {
    switch (huidig) {
      case 'files': return <Bestanden {...props} />;
      case 'shared': return <Gedeeld {...props} />;
      case 'workspaces': return <Werkruimtes {...props} />;
      case 'capture': return <Vastleggen {...props} />;
      case 'inbox': return <PostvakIn {...props} />;
      case 'search': return <Zoeken {...props} />;
      case 'recent': return <Recent {...props} />;
      case 'calendar': return <><IntegratieStrook lang={props.lang} dienst='agenda' /><AgendaFotos {...props} deel='calendar' /></>;
      case 'photos': return <><IntegratieStrook lang={props.lang} dienst='foto' /><AgendaFotos {...props} deel='photos' /></>;
      case 'accounts': return <><IntegratieStrook lang={props.lang} dienst='cloud' /><VerbindingenCentrum lang={props.lang} naarTab={(t) => props.naarTab(t as CloudTab)} /></>;
      case 'google': return <Bron {...props} bron='google-drive' />;
      case 'onedrive': return <Bron {...props} bron='onedrive' />;
      case 'dropbox': return <Bron {...props} bron='dropbox' />;
      default: return <Overzicht {...props} />;
    }
  };
  const Titel = ICOON[huidig];
  const heldTekst = HELD_TEKST[huidig];

  return (
    <section
      className={`cvn${smal ? ' is-smal' : ''}${isMaquette ? ' mq-schil' : ''}`}
      data-cvn-pagina={huidig}
      data-mq-dienst={isMaquette ? 'cloud' : undefined}
      aria-labelledby='cvn-kop'
    >
      {isMaquette ? (
        <>
          <SectieKop
            key={`cloud-held-${huidig}`}
            id='cvn-kop'
            dienst='cloud'
            lang={lang}
            titelVoor={tr(lang, heldTekst.voor[0], heldTekst.voor[1])}
            titelCursief={tr(lang, heldTekst.cursief[0], heldTekst.cursief[1])}
            primair={heldActies.primair}
            secundair={heldActies.secundair}
            statistieken={heldStatistieken}
          />
          {!overlaptOpen && !smal ? (
            <MaquetteAnkerRail
              lang={lang}
              titel={tr(lang, 'На цій сторінці', 'Op deze pagina')}
              ondertitel={tr(lang, 'Перетягніть до краю', 'Sleep naar een rand')}
              items={ankerItems}
              actief={actiefAnker}
              onKies={springNaarSectie}
              opslagSleutel='cloud-vnext'
            />
          ) : null}
        </>
      ) : (
        <header className='cvn-kop'>
          <h1 id='cvn-kop'><Titel aria-hidden='true' />{tr(lang, LABEL[huidig][0], LABEL[huidig][1])}</h1>
          <IcoonActieKnop label={tr(lang, 'Оновити дані', 'Gegevens vernieuwen')} icoon={<RefreshCw size={16} aria-hidden='true' />} onClick={() => void vernieuw()} data-cvn-vernieuw='1' />
        </header>
      )}
      {fout ? <p className='cvn-melding is-fout' role='alert'>{fout}</p> : null}
      {melding ? <p className='cvn-toost' role='status' aria-live='polite'>{melding}</p> : null}
      <div id='cvn-inhoud' className='cvn-inhoud'>
        <Suspense fallback={<p className='cvn-hint' role='status' aria-busy='true'>{tr(lang, 'Завантаження…', 'Laden…')}</p>}>{onderdeel()}</Suspense>
      </div>
      {smal ? (
        <nav className='cvn-onderbalk' aria-label={tr(lang, 'Розділи', 'Onderdelen')}>
          {(['overview', 'files', 'shared', 'search'] as CloudTab[]).map((t) => { const I = ICOON[t]; return <button key={t} type='button' className={huidig === t ? 'is-actief' : ''} aria-current={huidig === t ? 'page' : undefined} onClick={() => naarTab(t)} data-cvn-onderbalk={t}><I aria-hidden='true' /><span>{tr(lang, LABEL[t][0], LABEL[t][1])}</span></button>; })}
          <button type='button' className='cvn-plus' onClick={() => naarTab('capture')} aria-label={tr(lang, 'Швидко зберегти', 'Snel opslaan')} data-cvn-onderbalk='capture'><Plus aria-hidden='true' /></button>
          <details className='cvn-onderbalk-meer'>
            <summary aria-label={tr(lang, 'Інші розділи', 'Meer onderdelen')}><MoreHorizontal aria-hidden='true' /><span>{tr(lang, 'Ще', 'Meer')}</span></summary>
            <div className='cvn-onderbalk-menu'>
              {(['accounts', 'workspaces', 'inbox', 'recent', 'calendar', 'photos', 'google'] as CloudTab[]).filter((t) => !paginaVerborgen('cloud', t)/* UI-002 */).map((t) => { const I = ICOON[t]; return <button key={t} type='button' onClick={(e) => { naarTab(t); (e.currentTarget.closest('details') as HTMLDetailsElement).open = false; }}><I aria-hidden='true' />{tr(lang, LABEL[t][0], LABEL[t][1])}</button>; })}
            </div>
          </details>
        </nav>
      ) : null}
    </section>
  );
}
