// Головна оболонка розумного простору Mijn Ruimte Cloud (прапорець cloud-vnext, міграції 0130 + 0349) усередині CanonicalChrome:
// 18 вкладок (11 предметних розділів + сумісні перегляди), згортана бічна панель CloudZijbalk із 8 швидкими фільтрами та повна підтримка палітри «Макет».
// Hoofdschil van Mijn Ruimte Cloud met alle 18 tabbladen, inklapbare CloudZijbalk en Maquette-compatibiliteit.
import IntegratieStrook from '../integraties/IntegratieStrook';
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity, BrainCircuit, CalendarDays, Clock3, Cloud, FolderOpen, FolderPlus,
  Images, Inbox, LayoutDashboard, Link2, MoreHorizontal, Plus, RefreshCw,
  Search, Settings2, Share2, Star, Upload, Users, Workflow,
} from 'lucide-react';
import { MaquetteAnkerRail, MaquetteHeld, abonneerOpenLaag, type MaquetteAnkerItem, type MaquetteHeldStatistiek } from '../maquette-kern';
import { useIsMaquette } from '../thema/useThema';
import type { CloudSnelfilter } from '../../shared/cloud-slimme-model';
import { cloudClient, CloudFout, type Overzicht as OverzichtUit } from './cloud-client';
import CloudZijbalk from './CloudZijbalk';
import { bytesTekst, foutTekst, tr, useSmal, type Lang } from './tekst';
import { paginaVerborgen } from '../foto/foto-vlaggen';
import { DIEPE_PARAMS, diepeWaarde, wisDiepeParams } from '../../shared/zoek-diepe-link';
import { sessieLees, sessieZet } from './hulp';
import './cloud-vnext.css';
import './cloud-vnext-integraties.css';
import './cloud-vnext-delen.css';
import './cloud-vnext-werkbank.css';
import './cloud-vnext-mobiel.css';
import './cloud-kern-maquette.css';

const Overzicht = lazy(() => import('./onderdelen/Overzicht'));
const Bestanden = lazy(() => import('./onderdelen/Bestanden'));
const Gedeeld = lazy(() => import('./onderdelen/Gedeeld'));
const Werkruimtes = lazy(() => import('./onderdelen/Werkruimtes'));
const Vastleggen = lazy(() => import('./onderdelen/Vastleggen'));
const PostvakIn = lazy(() => import('./onderdelen/PostvakIn'));
const Zoeken = lazy(() => import('./onderdelen/Zoeken'));
const Recent = lazy(() => import('./onderdelen/Recent'));
const Integraties = lazy(() => import('./onderdelen/Integraties'));
const Bron = lazy(() => import('./onderdelen/Bron'));
const AgendaFotos = lazy(() => import('./onderdelen/AgendaFotos'));
const AiRuimte = lazy(() => import('./onderdelen/AiRuimte'));
const Automatiseringen = lazy(() => import('./onderdelen/Automatiseringen'));
const Activiteit = lazy(() => import('./onderdelen/Activiteit'));
const Instellingen = lazy(() => import('./onderdelen/Instellingen'));

export type CloudTab =
  | 'overview' | 'files' | 'shared' | 'workspaces' | 'capture' | 'inbox' | 'search'
  | 'recent' | 'calendar' | 'photos' | 'accounts' | 'google' | 'onedrive' | 'dropbox'
  | 'assistant' | 'automations' | 'activity' | 'settings';

const TABS: readonly CloudTab[] = [
  'overview', 'files', 'shared', 'workspaces', 'capture', 'inbox', 'search',
  'recent', 'calendar', 'photos', 'accounts', 'google', 'onedrive', 'dropbox',
  'assistant', 'automations', 'activity', 'settings',
];
const VOLLEDIG_HELD_TABS: ReadonlySet<CloudTab> = new Set(['overview', 'workspaces', 'accounts', 'assistant']);
const OVERLAP_SELECTOR = '.cvn-laag, [data-cvn-mapkiezer], [data-cvn-upload-scherm], .cvn-uploads.is-scherm, .drive-viewer-backdrop, .cloud-dialog-backdrop, [data-universeel-bestand-open], .universeel-bestand-venster:not([hidden])';

export type OnderdeelProps = {
  lang: Lang; smal: boolean; userEmail: string; sourceOrigin: string; tabContext: string;
  ov: OverzichtUit | null; vernieuw: () => Promise<void>; toon: (t: string) => void; naarTab: (t: CloudTab) => void;
  zaakId?: string; zetZaakId?: (id: string) => void;
};

const LABEL: Record<CloudTab, [string, string]> = {
  overview: ['Огляд', 'Overzicht'],
  files: ['Мої файли', 'Mijn bestanden'],
  shared: ['Спільний доступ', 'Gedeeld'],
  workspaces: ['Справи й простори', 'Zaken en werkruimtes'],
  capture: ['Швидко зберегти', 'Snel opslaan'],
  inbox: ['Центр вхідних', 'Inkomend centrum'],
  search: ['Пошук', 'Zoeken'],
  recent: ['Останні', 'Recent'],
  calendar: ['Календар', 'Agenda'],
  photos: ['Фото', 'Foto’s'],
  accounts: ['Зовнішні служби', 'Externe diensten'],
  google: ['Google Drive', 'Google Drive'],
  onedrive: ['OneDrive', 'OneDrive'],
  dropbox: ['Dropbox', 'Dropbox'],
  assistant: ['ШІ та контекст', 'AI en context'],
  automations: ['Автоматизації', 'Automatiseringen'],
  activity: ['Історія й події', 'Activiteit'],
  settings: ['Налаштування', 'Instellingen'],
};

type HeldInhoud = {
  boven: [string, string];
  voor: [string, string];
  cursief: [string, string];
  beschrijving: [string, string];
};

const HELD_TEKST: Record<CloudTab, HeldInhoud> = {
  overview: {
    boven: ['РОЗУМНИЙ ПРОСТІР · ОГЛЯД', 'SLIMME RUIMTE · OVERZICHT'],
    voor: ['Ваші документи й справи у', 'Uw documenten en zaken in'],
    cursief: ['живому ладі', 'heldere orde'],
    beschrijving: [
      'Розумний цифровий простір без посередників: нові надходження на розгляд, термінові строки, життєві справи, контекстний ШІ та захищене сховище.',
      'Slimme digitale werkruimte zonder tussenpersonen: nieuwe stukken ter beoordeling, vervaldatums, zaken, contextuele AI en versleutelde opslag.',
    ],
  },
  files: {
    boven: ['ХМАРНЕ СХОВИЩЕ · МОЇ ФАЙЛИ', 'CLOUDOPSLAG · MIJN BESTANDEN'],
    voor: ['Теки, документи та', 'Mappen, documenten en'],
    cursief: ['живі архіви', 'levende archieven'],
    beschrijving: [
      'Повноцінне робоче полотно: 8 режимів відображення, перетягування цілих дерев тек, вбудовані редактори, версії файлів та захищені посилання.',
      'Volwaardig werkvlak: 8 weergavemodi, volledige mappenbomen slepen, ingebouwde bewerkers, bestandsgeschiedenis en beschermde deellinks.',
    ],
  },
  shared: {
    boven: ['ХМАРНЕ СХОВИЩЕ · СПІЛЬНИЙ ДОСТУП', 'CLOUDOPSLAG · GEDEELD'],
    voor: ['Захищені посилання та', 'Beschermde koppelingen en'],
    cursief: ['спільні теки й справи', 'gedeelde mappen en zaken'],
    beschrijving: [
      'Створюйте керовані посилання з попередженням про чутливі дані, терміном дії, паролем і лічильником переглядів та миттєво відкликайте доступ.',
      'Maak beheerde koppelingen met gevoeligheidswaarschuwing, vervaldatum, wachtwoord en weergaveteller en trek toegang op elk moment direct in.',
    ],
  },
  workspaces: {
    boven: ['РОЗУМНИЙ ПРОСТІР · СПРАВИ', 'SLIMME RUIMTE · ZAKEN'],
    voor: ['Життєві справи та', 'Levenszaken en'],
    cursief: ['тематичні простори', 'thematische dossiers'],
    beschrijving: [
      'Збирайте документи, листи, платежі, строки, нотатки та перевірені підсумки ШІ у єдині життєві Справи — оселя, податки, медицина, робота.',
      'Bundel documenten, brieven, betalingen, termijnen, notities en gecontroleerde AI-samenvattingen in overzichtelijke Zaken.',
    ],
  },
  capture: {
    boven: ['ХМАРНЕ СХОВИЩЕ · ШВИДКИЙ ЗАПИС', 'CLOUDOPSLAG · SNEL OPSLAAN'],
    voor: ['Миттєво збережіть', 'Leg een gedachte'],
    cursief: ['думку чи файл', 'of bestand vast'],
    beschrijving: [
      'Додайте нотатку, перевірене посилання або файл будь-якого обсягу одразу до справи чи центру вхідних.',
      'Bewaar een notitie, gecontroleerde koppeling of bestand van elke omvang rechtstreeks in een zaak of het inkomend centrum.',
    ],
  },
  inbox: {
    boven: ['РОЗУМНИЙ ПРОСТІР · ЦЕНТР ВХІДНИХ', 'SLIMME RUIMTE · INKOMEND CENTRUM'],
    voor: ['Нові надходження з пошти та', 'Nieuwe binnenkomsten uit e-mail en'],
    cursief: ['підключених служб', 'gekoppelde diensten'],
    beschrijving: [
      'Єдина черга надходжень із пошти, GitHub, сканера та зовнішніх служб: розкладіть у Справу, створіть нагадування або підготуйте чернетку відповіді.',
      'Eén wachtrij van nieuwe stukken uit e-mail, GitHub, scanner en externe diensten met directe plaatsing in een Zaak of herinnering.',
    ],
  },
  search: {
    boven: ['ХМАРНЕ СХОВИЩЕ · ЄДИНИЙ ПОШУК', 'CLOUDOPSLAG · FACETZOEKEN'],
    voor: ['Пошук за змістом, сумами та', 'Zoeken op inhoud, bedrag en'],
    cursief: ['реквізитами документів', 'herkende documentvelden'],
    beschrijving: [
      'Шукайте за назвою, текстом, установою, діапазоном суми, валютою, категорією та Справою одночасно у власному сховищі та підключених джерелах.',
      'Doorzoek gelijktijdig uw eigen opslag en gekoppelde bronnen op naam, tekst, instelling, bedrag, valuta, categorie en Zaak.',
    ],
  },
  recent: {
    boven: ['ХМАРНЕ СХОВИЩЕ · ОСТАННІ', 'CLOUDOPSLAG · RECENT'],
    voor: ['Нещодавно відкриті й', 'Onlangs geopende en'],
    cursief: ['оновлені файли', 'bijgewerkte bestanden'],
    beschrijving: [
      'Поверніться до останніх документів, зображень або архівів зі швидким відбором за типом файла.',
      'Keer snel terug naar uw laatste documenten, afbeeldingen of archieven met directe filtering op soort.',
    ],
  },
  calendar: {
    boven: ['ХМАРНИЙ ПРОСТІР · КАЛЕНДАР', 'CLOUDRUIMTE · AGENDA'],
    voor: ['Розклад зустрічей і', 'Planning van afspraken en'],
    cursief: ['нагадування справ', 'zaakherinneringen'],
    beschrijving: [
      'Перегляд подій і строків підключеного календаря в єдиній оболонці вашого хмарного простору.',
      'Overzicht van afspraken en termijnen uit uw gekoppelde agenda binnen dezelfde omgeving.',
    ],
  },
  photos: {
    boven: ['ХМАРНИЙ ПРОСТІР · СВІТЛИНИ', 'CLOUDRUIMTE · FOTO’S'],
    voor: ['Галерея спогадів і', 'Galerij van beelden en'],
    cursief: ['візуальних добірок', 'visuele collecties'],
    beschrijving: [
      'Перегляд світлин і медіафайлів підключеного облікового запису без дублювання даних.',
      'Bekijk foto’s en mediabestanden uit uw gekoppelde account zonder dubbele opslag.',
    ],
  },
  accounts: {
    boven: ['РОЗУМНИЙ ПРОСТІР · ЗОВНІШНІ СЛУЖБИ', 'SLIMME RUIMTE · EXTERNE DIENSTEN'],
    voor: ['7 предметних груп джерел під', '7 vakgroepen van diensten onder'],
    cursief: ['вашим наглядом', 'uw regie'],
    beschrijving: [
      'Керуйте хмарними дисками, поштою, кодом, банківськими виписками, державними документами України й Бельгії та захищеними серверами WebDAV/SFTP.',
      'Beheer clouddisks, e-mail, code, bankafschriften, officiële documenten (UA/BE) en beveiligde WebDAV/SFTP-koppelingen zonder sleutellekken.',
    ],
  },
  google: {
    boven: ['ЗОВНІШНЄ ДЖЕРЕЛО · GOOGLE DRIVE', 'EXTERNE BRON · GOOGLE DRIVE'],
    voor: ['Робота з файлами у', 'Werken met bestanden in'],
    cursief: ['Google Drive', 'Google Drive'],
    beschrijving: [
      'Переглядайте теки й документи зовнішнього диска та передавайте потрібні файли до власного сховища у фоновому режимі.',
      'Blader door mappen en documenten op uw externe schijf en zet gewenste bestanden op de achtergrond over naar uw eigen opslag.',
    ],
  },
  onedrive: {
    boven: ['ЗОВНІШНЄ ДЖЕРЕЛО · ONEDRIVE', 'EXTERNE BRON · ONEDRIVE'],
    voor: ['Огляд з’єднання з', 'Overzicht van koppeling met'],
    cursief: ['OneDrive', 'OneDrive'],
    beschrijving: [
      'Перевірте готовність серверних ключів та умови з’єднання із зовнішнім сховищем Microsoft OneDrive.',
      'Controleer de beschikbaarheid van serversleutels en koppelingsvoorwaarden voor externe opslag bij Microsoft OneDrive.',
    ],
  },
  dropbox: {
    boven: ['ЗОВНІШНЄ ДЖЕРЕЛО · DROPBOX', 'EXTERNE BRON · DROPBOX'],
    voor: ['Огляд з’єднання з', 'Overzicht van koppeling met'],
    cursief: ['Dropbox', 'Dropbox'],
    beschrijving: [
      'Перевірте готовність серверних ключів та умови з’єднання із зовнішнім сховищем Dropbox.',
      'Controleer de beschikbaarheid van serversleutels en koppelingsvoorwaarden voor externe opslag bij Dropbox.',
    ],
  },
  assistant: {
    boven: ['РОЗУМНИЙ ПРОСТІР · ШІ ТА КОНТЕКСТ', 'SLIMME RUIMTE · AI EN CONTEXT'],
    voor: ['Контекстна допомога ШІ над', 'Contextuele AI-hulp bij'],
    cursief: ['обраними документами', 'gekozen bronnen'],
    beschrijving: [
      'Аналізуйте вибрані файли й справи з точними цитатами, вилучайте конфіденційні джерела одним натисканням та створюйте похідні документи без зміни оригіналів.',
      'Analyseer geselecteerde bestanden en zaken met broncitaten, sluit gevoelige stukken fysiek uit en maak afgeleide documenten zonder originelen te wijzigen.',
    ],
  },
  automations: {
    boven: ['РОЗУМНИЙ ПРОСТІР · АВТОМАТИЗАЦІЇ', 'SLIMME RUIMTE · AUTOMATISERINGEN'],
    voor: ['Прозорі правила сортування із', 'Transparante sorteerregels met'],
    cursief: ['пробним прогоном', 'veilige proefloop'],
    beschrijving: [
      'Налаштовуйте правила класифікації за установою, сумою та категорією, перевіряйте їх без жодних мутацій і контролюйте кожне виконання.',
      'Stel regels in op instelling, bedrag en categorie, toets ze vooraf zonder mutaties en behoud volledige regie over elke uitvoering.',
    ],
  },
  activity: {
    boven: ['РОЗУМНИЙ ПРОСТІР · ІСТОРІЯ Й ПОДІЇ', 'SLIMME RUIMTE · ACTIVITEIT'],
    voor: ['Прозора хронологія всіх дій у', 'Volledige chronologie van acties in'],
    cursief: ['вашому просторі', 'uw ruimte'],
    beschrijving: [
      'Відстежуйте дії людини, ШІ, правил автоматизації та зовнішніх служб за кожним файлом і кожною Справою.',
      'Volg handelingen van mens, AI, automatiseringsregels en externe diensten voor elk bestand en elke Zaak.',
    ],
  },
  settings: {
    boven: ['РОЗУМНИЙ ПРОСТІР · НАЛАШТУВАННЯ', 'SLIMME RUIMTE · INSTELLINGEN'],
    voor: ['Життєві категорії та', 'Levenscategorieën en'],
    cursief: ['межі дозволів', 'toegangsgrenzen'],
    beschrijving: [
      'Керуйте власними життєвими категоріями, автоматичним розпізнаванням реквізитів, межами читання ШІ та попередженнями конфіденційності.',
      'Beheer eigen levenscategorieën, automatische documentherkenning, AI-leesgrenzen en waarschuwingen bij gevoelige gegevens.',
    ],
  },
};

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

const ICOON: Record<CloudTab, typeof Cloud> = {
  overview: LayoutDashboard,
  files: FolderOpen,
  shared: Share2,
  workspaces: Users,
  capture: Upload,
  inbox: Inbox,
  search: Search,
  recent: Clock3,
  calendar: CalendarDays,
  photos: Images,
  accounts: Link2,
  google: Cloud,
  onedrive: Cloud,
  dropbox: Cloud,
  assistant: BrainCircuit,
  automations: Workflow,
  activity: Activity,
  settings: Settings2,
};

export default function CloudPagina({
  lang,
  tab,
  userEmail,
  sourceOrigin,
  tabContext,
  onNavigateTab,
}: {
  lang: Lang;
  tab: string;
  userEmail: string;
  sourceOrigin: string;
  tabContext: string;
  onNavigateTab: (id: string) => void;
}) {
  const smal = useSmal();
  const isMaquette = useIsMaquette();
  const huidig: CloudTab = (TABS as readonly string[]).includes(tab) ? (tab as CloudTab) : 'overview';
  const diep = useRef<CloudTab | '' | null>(null);
  if (diep.current === null) diep.current = neemDiepeLink();

  const [ov, setOv] = useState<OverzichtUit | null>(null);
  const [fout, setFout] = useState('');
  const [melding, setMelding] = useState('');
  const [overlaptOpen, setOverlaptOpen] = useState<boolean>(false);
  const [zijbalkIngeklapt, setZijbalkIngeklapt] = useState<boolean>(() => sessieLees('cvn-zijbalk-ingeklapt') === '1');
  const [snelfilter, setSnelfilter] = useState<CloudSnelfilter>('alle');
  const [zaakId, zetZaakId] = useState<string>('');

  const toon = useCallback((t: string) => { setMelding(t); window.setTimeout(() => setMelding(''), 4500); }, []);
  const vernieuw = useCallback(async () => {
    try { setOv(await cloudClient.overzicht()); setFout(''); }
    catch (e) { const code = e instanceof CloudFout ? e.code : 'FOUT'; if (code !== 'NOG_NIET_GEBOUWD') setFout(foutTekst(lang, code)); }
  }, [lang]);
  useEffect(() => { void vernieuw(); }, [vernieuw]);
  const naarTab = useCallback((t: CloudTab) => onNavigateTab(t), [onNavigateTab]);
  useEffect(() => { const d = diep.current; diepWachtend = ''; if (d && d !== huidig) naarTab(d); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const wisselZijbalk = useCallback(() => {
    setZijbalkIngeklapt((oud) => {
      const nieuw = !oud;
      sessieZet('cvn-zijbalk-ingeklapt', nieuw ? '1' : '0');
      return nieuw;
    });
  }, []);

  const kiesSnelfilter = useCallback((f: CloudSnelfilter) => {
    setSnelfilter(f);
    if (f === 'recent') { naarTab('recent'); return; }
    if (f === 'inkomend') { naarTab('inbox'); return; }
    if (f === 'gedeeld') { naarTab('shared'); return; }
    if (f === 'externe-diensten') { naarTab('accounts'); return; }
    if (f === 'favorieten') sessieZet('cvn-favoriet', '1');
    else if (f === 'archief') sessieZet('cvn-archief', '1');
    else if (f === 'prullenbak') sessieZet('cvn-prullenbak', '1');
    naarTab('files');
    window.dispatchEvent(new CustomEvent('cvn:snelfilter', { detail: f }));
  }, [naarTab]);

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

  const props: OnderdeelProps = useMemo(
    () => ({ lang, smal, userEmail, sourceOrigin, tabContext, ov, vernieuw, toon, naarTab, zaakId, zetZaakId }),
    [lang, smal, userEmail, sourceOrigin, tabContext, ov, vernieuw, toon, naarTab, zaakId],
  );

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
          label: trLabel('Огляд простору', 'Ruimteoverzicht'),
          soort: 'groep',
          openStandaard: true,
          kiesbaar: false,
          icoon: LayoutDashboard,
          kinderen: [
            { id: 'cvn-ov-beoordeling', label: trLabel('На розгляд', 'Ter beoordeling'), icoon: Inbox },
            { id: 'cvn-ov-zaken', label: trLabel('Мої справи', 'Mijn zaken'), icoon: Users },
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
            { id: 'cvi-beschikbaar-kop', label: trLabel('Доступні постачальники', 'Beschikbare aanbieders'), icoon: Cloud },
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
          label: trLabel('Справи й простори', 'Zaken en werkruimtes'),
          soort: 'groep',
          openStandaard: true,
          kiesbaar: false,
          icoon: Users,
          kinderen: [
            { id: 'cvn-kop', label: trLabel('Заголовок і зведення', 'Kop en overzicht'), icoon: LayoutDashboard },
            { id: 'cvn-inhoud', label: trLabel('Усі справи й простори', 'Alle zaken en werkruimtes'), icoon: Users, badge: ov?.workspaces.length || undefined },
          ],
        },
        sectieActies([
          { id: 'cvn-actie-ws-nieuw', label: trLabel('Створити простір', 'Werkruimte aanmaken'), soort: 'actie', icoon: Plus, onActie: () => document.querySelector<HTMLButtonElement>('[data-cvn-ws-nieuw]')?.click() },
        ]),
      ];
    }
    const sectieIcoon = ICOON[huidig] || Cloud;
    const labelPaar = LABEL[huidig] ?? LABEL.overview;
    return [
      {
        id: `groep-cloud-${huidig}`,
        label: tr(lang, labelPaar[0], labelPaar[1]),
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

  const heldStatistieken = useMemo<ReadonlyArray<MaquetteHeldStatistiek> | undefined>(() => {
    if (!isMaquette || !ov) return undefined;
    if (huidig === 'overview' || huidig === 'files') {
      return [
        { waarde: ov.stats.aantal, label: tr(lang, 'файлів', 'bestanden') },
        { waarde: bytesTekst(lang, ov.stats.bytes), label: tr(lang, 'зайнято', 'in gebruik') },
        { waarde: ov.favorieten.length, label: tr(lang, 'в обраному', 'favorieten') },
        { waarde: ov.workspaces.length, label: tr(lang, 'справ', 'zaken') },
      ];
    }
    if (huidig === 'workspaces') {
      return [
        { waarde: ov.workspaces.length, label: tr(lang, 'справ', 'zaken') },
        { waarde: ov.stats.aantal, label: tr(lang, 'файлів у сховищі', 'bestanden in opslag') },
      ];
    }
    if (huidig === 'recent') {
      return [
        { waarde: ov.recent.length, label: tr(lang, 'нещодавніх', 'recent') },
        { waarde: ov.favorieten.length, label: tr(lang, 'в обраному', 'favorieten') },
      ];
    }
    if (huidig === 'accounts' || huidig === 'assistant' || huidig === 'automations' || huidig === 'activity' || huidig === 'settings') {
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
            label: tr(lang, 'Створити справу', 'Zaak aanmaken'),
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
          secundair: { label: tr(lang, 'Центр вхідних', 'Inkomend centrum'), onClick: () => naarTab('inbox') },
        };
      case 'inbox':
        return {
          primair: { label: tr(lang, 'Швидко зберегти', 'Snel opslaan'), icoon: '+', onClick: () => naarTab('capture') },
          secundair: { label: tr(lang, 'Мої файли', 'Mijn bestanden'), onClick: () => naarTab('files') },
        };
      case 'search':
      case 'recent':
      case 'assistant':
      case 'automations':
      case 'activity':
      case 'settings':
        return {
          primair: undefined,
          secundair: { label: tr(lang, 'Мої файли', 'Mijn bestanden'), onClick: () => naarTab('files') },
        };
      default:
        return {
          primair: undefined,
          secundair: { label: tr(lang, 'Зовнішні служби', 'Externe diensten'), onClick: () => naarTab('accounts') },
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
      case 'accounts': return <><IntegratieStrook lang={props.lang} dienst='cloud' /><Integraties {...props} /></>;
      case 'google': return <Bron {...props} bron='google-drive' />;
      case 'onedrive': return <Bron {...props} bron='onedrive' />;
      case 'dropbox': return <Bron {...props} bron='dropbox' />;
      case 'assistant': return <AiRuimte {...props} />;
      case 'automations': return <Automatiseringen {...props} />;
      case 'activity': return <Activiteit {...props} />;
      case 'settings': return <Instellingen {...props} />;
      default: return <Overzicht {...props} />;
    }
  };
  const Titel = ICOON[huidig] ?? Cloud;
  const heldTekst = HELD_TEKST[huidig] ?? HELD_TEKST.overview;
  const labelPaar = LABEL[huidig] ?? LABEL.overview;
  const heldModus = VOLLEDIG_HELD_TABS.has(huidig) ? 'volledig' : 'compact';

  return (
    <section
      className={`cvn${smal ? ' is-smal' : ''}${isMaquette ? ' mq-schil' : ''}`}
      data-cvn-pagina={huidig}
      data-mq-dienst={isMaquette ? 'cloud' : undefined}
      aria-labelledby='cvn-kop'
    >
      {isMaquette ? (
        <>
          <MaquetteHeld
            key={`cloud-held-${huidig}`}
            id='cvn-kop'
            dienst='cloud'
            lang={lang}
            modus={heldModus}
            opslagSleutel={`cloud-${huidig}`}
            bovenregel={tr(lang, heldTekst.boven[0], heldTekst.boven[1])}
            titelVoor={tr(lang, heldTekst.voor[0], heldTekst.voor[1])}
            titelCursief={tr(lang, heldTekst.cursief[0], heldTekst.cursief[1])}
            beschrijving={tr(lang, heldTekst.beschrijving[0], heldTekst.beschrijving[1])}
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
          <h2 id='cvn-kop'><Titel aria-hidden='true' />{tr(lang, labelPaar[0], labelPaar[1])}</h2>
        </header>
      )}
      {fout ? <p className='cvn-melding is-fout' role='alert'>{fout}</p> : null}
      {melding ? <p className='cvn-toost' role='status' aria-live='polite'>{melding}</p> : null}
      <div className={`cvn-schil-met-zijbalk${zijbalkIngeklapt ? ' is-zijbalk-ingeklapt' : ''}`}>
        {!smal ? (
          <CloudZijbalk
            lang={lang}
            huidig={huidig}
            ingeklapt={zijbalkIngeklapt}
            actiefSnelfilter={snelfilter}
            inkomendAantal={ov?.terBeoordeling?.length || 0}
            prullenbakAantal={ov?.prullenbak || 0}
            onWisselIngeklapt={wisselZijbalk}
            onKiesTab={naarTab}
            onKiesSnelfilter={kiesSnelfilter}
          />
        ) : null}
        <div id='cvn-inhoud' className='cvn-inhoud'>
          <Suspense fallback={<p className='cvn-hint' role='status' aria-busy='true'>{tr(lang, 'Завантаження…', 'Laden…')}</p>}>{onderdeel()}</Suspense>
        </div>
      </div>
      {smal ? (
        <nav className='cvn-onderbalk' aria-label={tr(lang, 'Розділи', 'Onderdelen')}>
          {(['overview', 'files', 'shared', 'search'] as CloudTab[]).map((t) => { const I = ICOON[t]; return <button key={t} type='button' className={huidig === t ? 'is-actief' : ''} aria-current={huidig === t ? 'page' : undefined} onClick={() => naarTab(t)} data-cvn-onderbalk={t}><I aria-hidden='true' /><span>{tr(lang, LABEL[t][0], LABEL[t][1])}</span></button>; })}
          <button type='button' className='cvn-plus' onClick={() => naarTab('capture')} aria-label={tr(lang, 'Швидко зберегти', 'Snel opslaan')} data-cvn-onderbalk='capture'><Plus aria-hidden='true' /></button>
          <details className='cvn-onderbalk-meer'>
            <summary aria-label={tr(lang, 'Інші розділи', 'Meer onderdelen')}><MoreHorizontal aria-hidden='true' /><span>{tr(lang, 'Ще', 'Meer')}</span></summary>
            <div className='cvn-onderbalk-menu'>
              {(['workspaces', 'inbox', 'assistant', 'accounts', 'automations', 'activity', 'settings', 'recent', 'calendar', 'photos', 'google'] as CloudTab[])
                .filter((t) => !paginaVerborgen('cloud', t))
                .map((t) => {
                  const I = ICOON[t];
                  return (
                    <button key={t} type='button' onClick={(e) => { naarTab(t); (e.currentTarget.closest('details') as HTMLDetailsElement).open = false; }}>
                      <I aria-hidden='true' />{tr(lang, LABEL[t][0], LABEL[t][1])}
                    </button>
                  );
                })}
            </div>
          </details>
        </nav>
      ) : null}
    </section>
  );
}
