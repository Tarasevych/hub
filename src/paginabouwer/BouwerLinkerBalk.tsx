// Paginabouwer — linker gereedschapspaneel met 7 tabbladen:
// Elementen (15 soorten), Secties (13+), Pagina's en SEO, Thema, Lagen, CMS en AI-assistent.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Box,
  ChevronDown,
  Code2,
  Columns3,
  CreditCard,
  Database,
  Eye,
  EyeOff,
  FileText,
  FormInput,
  Heading,
  Image as ImageIcon,
  Layers,
  LayoutTemplate,
  Lock,
  Minus,
  MousePointerClick,
  Navigation,
  Palette,
  Plus,
  Repeat,
  Shapes,
  Sparkles,
  Trash2,
  Type,
  Unlock,
} from 'lucide-react';
import {
  PAGINABOUWER_KNOOP_SOORTEN,
  maakKnoopId,
  type BladBoom,
  type BouwerKnoop,
  type BouwerKnoopSoort,
  type SiteThema,
} from '../../shared/paginabouwer-model';
import { PAGINABOUWER_SECTIES, type BouwerTaal } from '../../shared/paginabouwer-sjablonen';
import type { AiVoorstel } from '../../shared/paginabouwer-ai';
import type {
  PaginabouwerBladRij,
  PaginabouwerCollectieRij,
  PaginabouwerGegevenRij,
  PaginabouwerRuimteRij,
} from './paginabouwer-klant';

const tr = (taal: BouwerTaal, uk: string, nl: string) => (taal === 'uk' ? uk : nl);

interface MerkPakket {
  id: string;
  uk: string;
  nl: string;
  thema: SiteThema;
}

const MERK_PAKKETTEN: MerkPakket[] = [
  {
    id: 'oceaan',
    uk: 'Мій простір · Океан',
    nl: 'Mijn Ruimte · Oceaan',
    thema: {
      modus: 'licht',
      primair: '#0f766e',
      secundair: '#0ea5e9',
      achtergrond: '#ffffff',
      oppervlak: '#f8fafc',
      tekst: '#0f172a',
      gedempt: '#475569',
      kopFont: 'Inter, system-ui, -apple-system, sans-serif',
      tekstFont: 'Inter, system-ui, -apple-system, sans-serif',
      basisStraal: 12,
    },
  },
  {
    id: 'harmonie',
    uk: 'Редакційна гармонія',
    nl: 'Redactionele harmonie',
    thema: {
      modus: 'licht',
      primair: '#12824c',
      secundair: '#47b07d',
      achtergrond: '#ffffff',
      oppervlak: '#f4f8f5',
      tekst: '#111827',
      gedempt: '#4b5563',
      kopFont: "Georgia, 'Times New Roman', serif",
      tekstFont: 'Inter, system-ui, -apple-system, sans-serif',
      basisStraal: 10,
    },
  },
  {
    id: 'smaragd',
    uk: 'Смарагдова студія',
    nl: 'Smaragden studio',
    thema: {
      modus: 'licht',
      primair: '#047857',
      secundair: '#10b981',
      achtergrond: '#fcfdfb',
      oppervlak: '#ecfdf5',
      tekst: '#064e3b',
      gedempt: '#374151',
      kopFont: 'Inter, system-ui, -apple-system, sans-serif',
      tekstFont: 'Inter, system-ui, -apple-system, sans-serif',
      basisStraal: 16,
    },
  },
  {
    id: 'grafiet',
    uk: 'Графітовий мінімалізм',
    nl: 'Grafiet minimalisme',
    thema: {
      modus: 'licht',
      primair: '#18181b',
      secundair: '#3f3f46',
      achtergrond: '#ffffff',
      oppervlak: '#f4f4f5',
      tekst: '#09090b',
      gedempt: '#52525b',
      kopFont: 'Inter, system-ui, -apple-system, sans-serif',
      tekstFont: 'Inter, system-ui, -apple-system, sans-serif',
      basisStraal: 6,
    },
  },
  {
    id: 'terracotta',
    uk: 'Тепла теракота',
    nl: 'Warme terracotta',
    thema: {
      modus: 'licht',
      primair: '#b45309',
      secundair: '#d97706',
      achtergrond: '#fffdf9',
      oppervlak: '#fef3c7',
      tekst: '#292524',
      gedempt: '#57534e',
      kopFont: "Georgia, 'Times New Roman', serif",
      tekstFont: 'Inter, system-ui, -apple-system, sans-serif',
      basisStraal: 14,
    },
  },
  {
    id: 'nacht',
    uk: 'Нічний індиго',
    nl: 'Nachtelijk indigo',
    thema: {
      modus: 'donker',
      primair: '#38bdf8',
      secundair: '#818cf8',
      achtergrond: '#0f172a',
      oppervlak: '#1e293b',
      tekst: '#f8fafc',
      gedempt: '#cbd5e1',
      kopFont: 'Inter, system-ui, -apple-system, sans-serif',
      tekstFont: 'Inter, system-ui, -apple-system, sans-serif',
      basisStraal: 14,
    },
  },
];

export type LinkerTab = 'elementen' | 'secties' | 'paginas' | 'thema' | 'lagen' | 'cms' | 'ai';

const KNOOP_LABELS: Record<BouwerKnoopSoort, { uk: string; nl: string }> = {
  kop: { uk: 'Заголовок', nl: 'Koptekst' },
  tekst: { uk: 'Текст', nl: 'Tekstblok' },
  knop: { uk: 'Кнопка', nl: 'Knop' },
  afbeelding: { uk: 'Зображення', nl: 'Afbeelding' },
  vorm: { uk: 'Фігура', nl: 'Vorm' },
  doos: { uk: 'Контейнер', nl: 'Doos / vak' },
  kolommen: { uk: 'Колонки', nl: 'Kolommen' },
  kaart: { uk: 'Картка', nl: 'Kaart' },
  herhaler: { uk: 'Повторювач CMS', nl: 'CMS-herhaler' },
  formulier: { uk: 'Форма', nl: 'Formulier' },
  navigatie: { uk: 'Меню навігації', nl: 'Navigatie' },
  accordeon: { uk: 'Акордеон (FAQ)', nl: 'Accordeon' },
  prijzen: { uk: 'Тарифи', nl: 'Prijzen' },
  scheider: { uk: 'Роздільник', nl: 'Scheider' },
  zandbak: { uk: 'Пісочниця JS/HTML', nl: 'Zandbakmodule' },
};

function icoonVoorSoort(soort: BouwerKnoopSoort) {
  switch (soort) {
    case 'kop': return <Heading size={16} aria-hidden="true" />;
    case 'tekst': return <Type size={16} aria-hidden="true" />;
    case 'knop': return <MousePointerClick size={16} aria-hidden="true" />;
    case 'afbeelding': return <ImageIcon size={16} aria-hidden="true" />;
    case 'vorm': return <Shapes size={16} aria-hidden="true" />;
    case 'doos': return <Box size={16} aria-hidden="true" />;
    case 'kolommen': return <Columns3 size={16} aria-hidden="true" />;
    case 'kaart': return <CreditCard size={16} aria-hidden="true" />;
    case 'herhaler': return <Repeat size={16} aria-hidden="true" />;
    case 'formulier': return <FormInput size={16} aria-hidden="true" />;
    case 'navigatie': return <Navigation size={16} aria-hidden="true" />;
    case 'accordeon': return <ChevronDown size={16} aria-hidden="true" />;
    case 'prijzen': return <LayoutTemplate size={16} aria-hidden="true" />;
    case 'scheider': return <Minus size={16} aria-hidden="true" />;
    case 'zandbak': return <Code2 size={16} aria-hidden="true" />;
  }
}

export function maakStandaardKnoop(soort: BouwerKnoopSoort, taal: BouwerTaal, thema: SiteThema): BouwerKnoop {
  const id = maakKnoopId(soort.slice(0, 4));
  const label = KNOOP_LABELS[soort][taal];
  switch (soort) {
    case 'kop':
      return {
        id,
        soort,
        naam: label,
        stijl: { tekstgrootte: 32, lettergewicht: 700, kleur: thema.tekst },
        inhoud: { kopNiveau: 2, tekst: tr(taal, 'Новий заголовок', 'Nieuwe koptekst') },
      };
    case 'tekst':
      return {
        id,
        soort,
        naam: label,
        stijl: { tekstgrootte: 16, regelhoogte: 1.6, kleur: thema.gedempt },
        inhoud: { tekst: tr(taal, 'Натисніть двічі, щоб змінити цей текст.', 'Dubbelklik om deze tekst aan te passen.') },
      };
    case 'knop':
      return {
        id,
        soort,
        naam: label,
        stijl: {
          achtergrond: thema.primair,
          kleur: '#ffffff',
          opvulling: [12, 24, 12, 24],
          straal: thema.basisStraal,
          lettergewicht: 600,
          breedte: 200,
        },
        zweefStijl: { schaal: 1.03, schaduw: 'middel' },
        inhoud: { label: tr(taal, 'Дія', 'Actieknop') },
      };
    case 'afbeelding':
      return {
        id,
        soort,
        naam: label,
        stijl: { breedte: 420, hoogte: 240, straal: thema.basisStraal, achtergrond: thema.oppervlak },
        inhoud: { alt: tr(taal, 'Опис зображення', 'Beschrijving afbeelding') },
      };
    case 'vorm':
      return {
        id,
        soort,
        naam: label,
        stijl: {
          breedte: 160,
          hoogte: 160,
          achtergrond: { soort: 'verloop', hoek: 135, van: thema.primair, naar: thema.secundair },
          straal: 24,
        },
        inhoud: { vorm: 'rechthoek' },
      };
    case 'doos':
      return {
        id,
        soort,
        naam: label,
        stijl: {
          indeling: 'kolom',
          gat: 12,
          opvulling: [24, 24, 24, 24],
          achtergrond: thema.oppervlak,
          straal: thema.basisStraal,
          minHoogte: 120,
        },
        inhoud: {},
        kinderen: [],
      };
    case 'kolommen':
      return {
        id,
        soort,
        naam: label,
        stijl: { indeling: 'raster', kolommen: 2, gat: 20, opvulling: [16, 16, 16, 16] },
        inhoud: {},
        kinderen: [
          maakStandaardKnoop('kaart', taal, thema),
          maakStandaardKnoop('kaart', taal, thema),
        ],
      };
    case 'kaart':
      return {
        id,
        soort,
        naam: label,
        stijl: {
          achtergrond: thema.oppervlak,
          kleur: thema.tekst,
          opvulling: [20, 20, 20, 20],
          straal: thema.basisStraal,
          randBreedte: 1,
          randKleur: '#cbd5e1',
          randStijl: 'solid',
          schaduw: 'licht',
        },
        inhoud: {
          label: tr(taal, 'Назва картки', 'Kaarttitel'),
          tekst: tr(taal, 'Короткий опис або ключова інформація.', 'Korte toelichting of kerninformatie.'),
        },
      };
    case 'herhaler':
      return {
        id,
        soort,
        naam: label,
        stijl: { indeling: 'raster', kolommen: 3, gat: 16 },
        cmsKoppeling: { collectieSlug: 'diensten', limiet: 9, sortering: 'volgorde' },
        inhoud: { tekst: tr(taal, 'Елементи з колекції CMS', 'Items uit CMS-collectie') },
        kinderen: [
          {
            id: maakKnoopId('krt'),
            soort: 'kaart',
            naam: tr(taal, 'Шаблон картки', 'Kaartsjabloon'),
            stijl: {
              achtergrond: thema.oppervlak,
              kleur: thema.tekst,
              opvulling: [18, 18, 18, 18],
              straal: thema.basisStraal,
              randBreedte: 1,
              randKleur: '#cbd5e1',
              randStijl: 'solid',
            },
            inhoud: { label: '{{titel}}', tekst: '{{beschrijving}}', prijs: '{{prijs}}' },
          },
        ],
      };
    case 'formulier':
      return {
        id,
        soort,
        naam: label,
        stijl: {
          achtergrond: thema.oppervlak,
          opvulling: [20, 20, 20, 20],
          straal: thema.basisStraal,
          randBreedte: 1,
          randKleur: '#cbd5e1',
          randStijl: 'solid',
        },
        cmsKoppeling: { collectieSlug: 'inzendingen' },
        inhoud: {
          velden: [
            { sleutel: 'naam', label: tr(taal, 'Ім’я', 'Naam'), soort: 'tekst', verplicht: true },
            { sleutel: 'email', label: tr(taal, 'Ел. пошта', 'E-mail'), soort: 'email', verplicht: true },
            { sleutel: 'bericht', label: tr(taal, 'Повідомлення', 'Bericht'), soort: 'lang_tekst', verplicht: true },
          ],
          knopTekst: tr(taal, 'Надіслати', 'Versturen'),
          succesTekst: tr(taal, 'Дякуємо! Заявку збережено.', 'Bedankt! Uw bericht is opgeslagen.'),
        },
      };
    case 'navigatie':
      return {
        id,
        soort,
        naam: label,
        stijl: {
          indeling: 'rij',
          verdeling: 'tussen',
          uitlijning: 'midden',
          opvulling: [14, 24, 14, 24],
          achtergrond: thema.achtergrond,
          kleur: thema.tekst,
          randBreedte: 1,
          randKleur: '#e2e8f0',
          randStijl: 'solid',
        },
        inhoud: {
          label: tr(taal, 'Бренд', 'Merknaam'),
          knopTekst: tr(taal, 'Контакт', 'Contact'),
          items: [
            { id: 'n1', titel: tr(taal, 'Головна', 'Start'), url: '#start' },
            { id: 'n2', titel: tr(taal, 'Послуги', 'Diensten'), url: '#diensten' },
          ],
        },
      };
    case 'accordeon':
      return {
        id,
        soort,
        naam: label,
        stijl: { achtergrond: thema.oppervlak, opvulling: [14, 16, 14, 16], straal: thema.basisStraal },
        inhoud: {
          items: [
            {
              id: 'a1',
              titel: tr(taal, 'Перше запитання', 'Eerste vraag'),
              tekst: tr(taal, 'Зрозуміла відповідь для відвідувачів.', 'Duidelijk antwoord voor bezoekers.'),
            },
          ],
        },
      };
    case 'prijzen':
      return {
        id,
        soort,
        naam: label,
        stijl: { indeling: 'raster', kolommen: 3, gat: 16 },
        inhoud: {
          items: [
            { id: 'p1', titel: tr(taal, 'Старт', 'Basis'), prijs: '€ 0', tekst: tr(taal, 'Для початку', 'Om te starten'), kenmerken: ['BYOS JSON'] },
            { id: 'p2', titel: tr(taal, 'Про', 'Pro'), prijs: '€ 19', tekst: tr(taal, 'Для команди', 'Voor teams'), uitgelicht: true, kenmerken: ['CMS + SEO'] },
            { id: 'p3', titel: tr(taal, 'Свій сервер', 'Eigen server'), prijs: 'BYOS', tekst: tr(taal, 'Повний контроль', 'Volledige controle'), kenmerken: ['HTML + CSS'] },
          ],
        },
      };
    case 'scheider':
      return {
        id,
        soort,
        naam: label,
        stijl: { randBreedte: 1, randKleur: '#cbd5e1', marge: [8, 0, 8, 0] },
        inhoud: {},
      };
    case 'zandbak':
      return {
        id,
        soort,
        naam: label,
        stijl: { minHoogte: 220, straal: thema.basisStraal },
        inhoud: {
          zandbak: {
            titel: tr(taal, 'Інтерактивний віджет', 'Interactieve module'),
            hoogte: 220,
            html: `<div class="demo"><strong id="c">0</strong> <button id="b">${tr(taal, 'Натисни +1', 'Klik +1')}</button></div>`,
            css: 'body{margin:0;font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;min-height:180px;background:#f8fafc}.demo{display:flex;gap:12px;align-items:center;font-size:20px}button{padding:8px 16px;border-radius:8px;border:0;background:#2563eb;color:#fff;font-weight:600;cursor:pointer}',
            js: 'let n=0;const c=document.getElementById("c");document.getElementById("b").onclick=()=>{n++;c.textContent=n;};',
          },
        },
      };
  }
}

export interface BouwerLinkerBalkProps {
  taal: BouwerTaal;
  tab: LinkerTab;
  onTab: (tab: LinkerTab) => void;
  ruimte: PaginabouwerRuimteRij;
  bladen: PaginabouwerBladRij[];
  actiefBlad: PaginabouwerBladRij;
  boom: BladBoom;
  thema: SiteThema;
  geselecteerdId: string | null;
  collecties: PaginabouwerCollectieRij[];
  gegevens: PaginabouwerGegevenRij[];
  magBewerken: boolean;
  onVoegKnoopToe: (knoop: BouwerKnoop) => void;
  onVoegSectieToe: (sectieId: string) => void;
  onSelecteerKnoop: (knoopId: string | null) => void;
  onToggleVerberg: (knoopId: string) => void;
  onToggleVergrendel: (knoopId: string) => void;
  onVerplaatsKnoop: (knoopId: string, richting: -1 | 1) => void;
  onVerwijderKnoop: (knoopId: string) => void;
  onWijzigThema: (volgend: SiteThema) => void;
  onKiesBlad: (bladId: string) => void;
  onBewerkBlad: (invoer: {
    actie: 'toevoegen' | 'herbenoemen' | 'volgorde' | 'verwijderen';
    bladId?: string;
    titel?: string;
    padSlug?: string;
    isStartpagina?: boolean;
    volgordeIds?: string[];
    seo?: Record<string, string>;
  }) => Promise<void>;
  onUpdateRuimteMeta: (invoer: { titel?: string; beschrijving?: string; slug?: string; seo?: Record<string, string> }) => Promise<void>;
  onBewerkCollectie: (invoer: {
    actie: 'toevoegen' | 'bijwerken' | 'verwijderen';
    collectieId?: string;
    slug?: string;
    naam?: string;
    soort?: 'collectie' | 'inzendingen';
    velden?: Array<{ sleutel: string; label: string; soort: string; verplicht?: boolean }>;
  }) => Promise<void>;
  onBewerkCmsRij: (invoer: {
    collectieId: string;
    actie: 'toevoegen' | 'bijwerken' | 'verwijderen';
    rijId?: string;
    waarden?: Record<string, unknown>;
    gepubliceerd?: boolean;
  }) => Promise<void>;
  aiBezig: boolean;
  aiVoorstel: {
    bron: 'ai' | 'offline_synthese';
    voorstel: AiVoorstel;
    voorbeeldBoom: BladBoom;
    voorbeeldThema: SiteThema;
  } | null;
  onVraagAi: (opdracht: string) => Promise<void>;
  onPasAiToe: () => void;
  onVerwerpAi: () => void;
}

export default function BouwerLinkerBalk({
  taal,
  tab,
  onTab,
  ruimte,
  bladen,
  actiefBlad,
  boom,
  thema,
  geselecteerdId,
  collecties,
  gegevens,
  magBewerken,
  onVoegKnoopToe,
  onVoegSectieToe,
  onSelecteerKnoop,
  onToggleVerberg,
  onToggleVergrendel,
  onVerplaatsKnoop,
  onVerwijderKnoop,
  onWijzigThema,
  onKiesBlad,
  onBewerkBlad,
  onUpdateRuimteMeta,
  onBewerkCollectie,
  onBewerkCmsRij,
  aiBezig,
  aiVoorstel,
  onVraagAi,
  onPasAiToe,
  onVerwerpAi,
}: BouwerLinkerBalkProps) {
  const [sectieFilter, setSectieFilter] = useState<string>('alle');
  const [nieuwBladTitel, setNieuwBladTitel] = useState('');
  const [nieuwBladSlug, setNieuwBladSlug] = useState('');
  const [seoBeschrijving, setSeoBeschrijving] = useState(actiefBlad.seo?.description || ruimte.beschrijving || '');
  const [siteTitel, setSiteTitel] = useState(ruimte.titel);
  const [siteSlug, setSiteSlug] = useState(ruimte.slug);

  useEffect(() => {
    setSiteTitel(ruimte.titel);
    setSiteSlug(ruimte.slug);
    setSeoBeschrijving(actiefBlad.seo?.description || ruimte.beschrijving || '');
  }, [ruimte.id, ruimte.versie, ruimte.titel, ruimte.slug, ruimte.beschrijving, actiefBlad.id, actiefBlad.seo?.description]);

  const [actieveCollectieId, setActieveCollectieId] = useState<string>(() => collecties[0]?.id || '');
  const [nieuweColNaam, setNieuweColNaam] = useState('');
  const [nieuweColSlug, setNieuweColSlug] = useState('');
  const [nieuweRijTitel, setNieuweRijTitel] = useState('');
  const [nieuweRijTekst, setNieuweRijTekst] = useState('');
  const [nieuweRijPrijs, setNieuweRijPrijs] = useState('');

  const [aiOpdracht, setAiOpdracht] = useState('');
  const [aiCategorie, setAiCategorie] = useState<'genereer' | 'toevoegen' | 'ontwerp' | 'zandbak'>('genereer');
  const [aiHistorie, setAiHistorie] = useState<string[]>([]);

  const actieveCollectie = useMemo(
    () => collecties.find((c) => c.id === actieveCollectieId) ?? collecties[0] ?? null,
    [collecties, actieveCollectieId],
  );
  const actieveRijen = useMemo(
    () => (actieveCollectie ? gegevens.filter((g) => g.collectieId === actieveCollectie.id) : []),
    [actieveCollectie, gegevens],
  );

  const gefilterdeSecties = useMemo(
    () => (sectieFilter === 'alle' ? PAGINABOUWER_SECTIES : PAGINABOUWER_SECTIES.filter((s) => s.categorie === sectieFilter)),
    [sectieFilter],
  );

  const platteLagen = useMemo(() => {
    const uit: Array<{ knoop: BouwerKnoop; diepte: number; zustersAantal: number; index: number }> = [];
    const loop = (lijst: BouwerKnoop[], diepte: number) => {
      lijst.forEach((k, idx) => {
        uit.push({ knoop: k, diepte, zustersAantal: lijst.length, index: idx });
        if (k.kinderen?.length) loop(k.kinderen, diepte + 1);
      });
    };
    loop(boom.wortels, 0);
    return uit;
  }, [boom.wortels]);

  const spoorItems: Array<{ id: LinkerTab; label: string; icoon: ReactNode }> = [
    { id: 'elementen', label: tr(taal, 'Елементи', 'Elementen'), icoon: <Plus size={16} aria-hidden="true" /> },
    { id: 'secties', label: tr(taal, 'Секції', 'Secties'), icoon: <LayoutTemplate size={16} aria-hidden="true" /> },
    { id: 'paginas', label: tr(taal, 'Сторінки', 'Pagina’s'), icoon: <FileText size={16} aria-hidden="true" /> },
    { id: 'thema', label: tr(taal, 'Тема', 'Thema'), icoon: <Palette size={16} aria-hidden="true" /> },
    { id: 'lagen', label: tr(taal, 'Шари', 'Lagen'), icoon: <Layers size={16} aria-hidden="true" /> },
    { id: 'cms', label: 'CMS', icoon: <Database size={16} aria-hidden="true" /> },
    { id: 'ai', label: tr(taal, 'ШІ', 'AI'), icoon: <Sparkles size={16} aria-hidden="true" /> },
  ];

  return (
    <aside className="pb-linkerbalk" aria-label={tr(taal, 'Інструменти конструктора', 'Gereedschap van de bouwer')} data-pb-linkerbalk="1">
      <div className="pb-spoor-tabs" role="tablist" aria-orientation="vertical">
        {spoorItems.map((it) => (
          <button
            key={it.id}
            type="button"
            role="tab"
            aria-selected={tab === it.id}
            className={`pb-spoor-tab ${tab === it.id ? 'is-actief' : ''}`}
            onClick={() => onTab(it.id)}
            data-pb-linker-tab={it.id}
          >
            {it.icoon}
            <span>{it.label}</span>
          </button>
        ))}
      </div>

      <div className="pb-paneel-inhoud">
        {tab === 'elementen' ? (
          <>
            <div className="pb-paneel-kop">
              <h3>{tr(taal, 'Додати елементи', 'Elementen toevoegen')}</h3>
            </div>
            <div className="pb-element-raster">
              {PAGINABOUWER_KNOOP_SOORTEN.map((soort) => (
                <button
                  key={soort}
                  type="button"
                  className="pb-element-knop"
                  disabled={!magBewerken}
                  onClick={() => onVoegKnoopToe(maakStandaardKnoop(soort, taal, thema))}
                  data-pb-voeg-element={soort}
                >
                  {icoonVoorSoort(soort)}
                  <span>{KNOOP_LABELS[soort][taal]}</span>
                </button>
              ))}
            </div>
          </>
        ) : null}

        {tab === 'secties' ? (
          <>
            <div className="pb-paneel-kop">
              <h3>{tr(taal, 'Готові секції', 'Kant-en-klare secties')}</h3>
            </div>
            <label className="pb-veld">
              <span>{tr(taal, 'Категорія', 'Categorie')}</span>
              <select value={sectieFilter} onChange={(e) => setSectieFilter(e.target.value)}>
                <option value="alle">{tr(taal, 'Усі секції', 'Alle secties')}</option>
                <option value="held">{tr(taal, 'Перший екран', 'Held-secties')}</option>
                <option value="inhoud">{tr(taal, 'Вміст і картки', 'Inhoud en kaarten')}</option>
                <option value="handel">{tr(taal, 'Тарифи й форми', 'Prijzen en formulieren')}</option>
                <option value="navigatie">{tr(taal, 'Навігація та футер', 'Navigatie en voettekst')}</option>
                <option value="cms">CMS</option>
                <option value="portaal">{tr(taal, 'Портал «Мій простір»', 'Mijn Ruimte-portaal')}</option>
              </select>
            </label>
            {gefilterdeSecties.map((s) => (
              <button
                key={s.id}
                type="button"
                className="pb-sectie-item"
                disabled={!magBewerken}
                onClick={() => onVoegSectieToe(s.id)}
                data-pb-voeg-sectie={s.id}
              >
                <strong>{s.titel[taal]}</strong>
                <small>{s.beschrijving[taal]}</small>
              </button>
            ))}
          </>
        ) : null}

        {tab === 'paginas' ? (
          <>
            <div className="pb-paneel-kop">
              <h3>{tr(taal, 'Сторінки й SEO', 'Pagina’s en SEO')}</h3>
            </div>
            <div className="pb-lagen-lijst">
              {bladen.map((b, idx) => (
                <div key={b.id} className={`pb-laag-rij ${b.id === actiefBlad.id ? 'is-actief' : ''}`}>
                  <button
                    type="button"
                    className="pb-laag-naam"
                    onClick={() => onKiesBlad(b.id)}
                  >
                    {b.titel} (/{b.padSlug}) {b.isStartpagina ? '★' : ''}
                  </button>
                  {magBewerken && !b.isStartpagina ? (
                    <button
                      type="button"
                      className="pb-ikoon-knop"
                      title={tr(taal, 'Зробити головною', 'Instellen als startpagina')}
                      onClick={() => void onBewerkBlad({ actie: 'herbenoemen', bladId: b.id, isStartpagina: true })}
                    >
                      ★
                    </button>
                  ) : null}
                  {magBewerken && idx > 0 ? (
                    <button
                      type="button"
                      className="pb-ikoon-knop"
                      title={tr(taal, 'Вище', 'Omhoog')}
                      onClick={() => {
                        const ids = bladen.map((x) => x.id);
                        [ids[idx - 1], ids[idx]] = [ids[idx], ids[idx - 1]];
                        void onBewerkBlad({ actie: 'volgorde', volgordeIds: ids });
                      }}
                    >
                      <ArrowUp size={13} aria-hidden="true" />
                    </button>
                  ) : null}
                  {magBewerken && bladen.length > 1 ? (
                    <button
                      type="button"
                      className="pb-ikoon-knop"
                      title={tr(taal, 'Видалити сторінку', 'Pagina verwijderen')}
                      onClick={() => void onBewerkBlad({ actie: 'verwijderen', bladId: b.id })}
                    >
                      <Trash2 size={13} aria-hidden="true" />
                    </button>
                  ) : null}
                </div>
              ))}
            </div>

            {magBewerken ? (
              <form
                className="pb-sectie-kaart"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!nieuwBladTitel.trim()) return;
                  void onBewerkBlad({
                    actie: 'toevoegen',
                    titel: nieuwBladTitel.trim(),
                    padSlug: nieuwBladSlug.trim() || undefined,
                  });
                  setNieuwBladTitel('');
                  setNieuwBladSlug('');
                }}
              >
                <label className="pb-veld">
                  <span>{tr(taal, 'Нова сторінка', 'Nieuwe pagina')}</span>
                  <input
                    value={nieuwBladTitel}
                    onChange={(e) => setNieuwBladTitel(e.target.value)}
                    placeholder={tr(taal, 'Наприклад: Про нас', 'Bijv. Over ons')}
                  />
                </label>
                <label className="pb-veld">
                  <span>{tr(taal, 'URL-адреса (slug)', 'Pad-slug')}</span>
                  <input
                    value={nieuwBladSlug}
                    onChange={(e) => setNieuwBladSlug(e.target.value)}
                    placeholder="over-ons"
                  />
                </label>
                <button type="submit" className="pb-knop-primair pb-knop-klein">
                  <Plus size={14} aria-hidden="true" />
                  <span>{tr(taal, 'Додати сторінку', 'Pagina toevoegen')}</span>
                </button>
              </form>
            ) : null}

            <div className="pb-sectie-kaart">
              <label className="pb-veld">
                <span>{tr(taal, 'Назва сайту', 'Titel van site')}</span>
                <input value={siteTitel} onChange={(e) => setSiteTitel(e.target.value)} disabled={!magBewerken} />
              </label>
              <label className="pb-veld">
                <span>{tr(taal, 'Публічний slug (/p/…)', 'Publieke slug (/p/…)')}</span>
                <input value={siteSlug} onChange={(e) => setSiteSlug(e.target.value)} disabled={!magBewerken} />
              </label>
              <label className="pb-veld">
                <span>{tr(taal, 'SEO-опис сторінки', 'SEO-beschrijving')}</span>
                <textarea rows={2} value={seoBeschrijving} onChange={(e) => setSeoBeschrijving(e.target.value)} disabled={!magBewerken} />
              </label>
              {magBewerken ? (
                <button
                  type="button"
                  className="pb-knop-secundair pb-knop-klein"
                  onClick={() => void onUpdateRuimteMeta({ titel: siteTitel, beschrijving: seoBeschrijving, slug: siteSlug })}
                >
                  {tr(taal, 'Оновити SEO й адресу', 'SEO en slug bijwerken')}
                </button>
              ) : null}
            </div>
          </>
        ) : null}

        {tab === 'thema' ? (
          <>
            <div className="pb-paneel-kop">
              <h3>{tr(taal, 'Дизайн і тема', 'Ontwerp en thema')}</h3>
            </div>
            <div className="pb-twee-kol">
              <label className="pb-veld">
                <span>{tr(taal, 'Основний', 'Primair')}</span>
                <input
                  type="color"
                  disabled={!magBewerken}
                  value={thema.primair}
                  onChange={(e) => onWijzigThema({ ...thema, primair: e.target.value })}
                />
              </label>
              <label className="pb-veld">
                <span>{tr(taal, 'Додатковий', 'Secundair')}</span>
                <input
                  type="color"
                  disabled={!magBewerken}
                  value={thema.secundair}
                  onChange={(e) => onWijzigThema({ ...thema, secundair: e.target.value })}
                />
              </label>
              <label className="pb-veld">
                <span>{tr(taal, 'Фон', 'Achtergrond')}</span>
                <input
                  type="color"
                  disabled={!magBewerken}
                  value={thema.achtergrond}
                  onChange={(e) => onWijzigThema({ ...thema, achtergrond: e.target.value })}
                />
              </label>
              <label className="pb-veld">
                <span>{tr(taal, 'Поверхня', 'Oppervlak')}</span>
                <input
                  type="color"
                  disabled={!magBewerken}
                  value={thema.oppervlak}
                  onChange={(e) => onWijzigThema({ ...thema, oppervlak: e.target.value })}
                />
              </label>
              <label className="pb-veld">
                <span>{tr(taal, 'Текст', 'Tekst')}</span>
                <input
                  type="color"
                  disabled={!magBewerken}
                  value={thema.tekst}
                  onChange={(e) => onWijzigThema({ ...thema, tekst: e.target.value })}
                />
              </label>
              <label className="pb-veld">
                <span>{tr(taal, 'Приглушений', 'Gedempt')}</span>
                <input
                  type="color"
                  disabled={!magBewerken}
                  value={thema.gedempt}
                  onChange={(e) => onWijzigThema({ ...thema, gedempt: e.target.value })}
                />
              </label>
            </div>

            <label className="pb-veld">
              <span>{tr(taal, 'Шрифт заголовків', 'Lettertype koppen')}</span>
              <select
                disabled={!magBewerken}
                value={thema.kopFont}
                onChange={(e) => onWijzigThema({ ...thema, kopFont: e.target.value })}
              >
                <option value="Inter, system-ui, -apple-system, sans-serif">Inter / Sans</option>
                <option value="Georgia, 'Times New Roman', serif">Georgia Serif</option>
                <option value="'JetBrains Mono', monospace">Monospace</option>
              </select>
            </label>

            <label className="pb-veld">
              <span>{tr(taal, 'Базове заокруглення', 'Basisstraal')} ({thema.basisStraal} px)</span>
              <input
                type="range"
                min={0}
                max={28}
                disabled={!magBewerken}
                value={thema.basisStraal}
                onChange={(e) => onWijzigThema({ ...thema, basisStraal: Number(e.target.value) })}
              />
            </label>

            <div className="pb-segment">
              <button
                type="button"
                className={thema.modus === 'licht' ? 'is-actief' : ''}
                disabled={!magBewerken}
                onClick={() =>
                  onWijzigThema({
                    ...thema,
                    modus: 'licht',
                    achtergrond: '#ffffff',
                    oppervlak: '#f8fafc',
                    tekst: '#0f172a',
                    gedempt: '#475569',
                  })
                }
              >
                {tr(taal, 'Світла палітра', 'Licht')}
              </button>
              <button
                type="button"
                className={thema.modus === 'donker' ? 'is-actief' : ''}
                disabled={!magBewerken}
                onClick={() =>
                  onWijzigThema({
                    ...thema,
                    modus: 'donker',
                    achtergrond: '#0f172a',
                    oppervlak: '#1e293b',
                    tekst: '#f8fafc',
                    gedempt: '#cbd5e1',
                  })
                }
              >
                {tr(taal, 'Темна палітра', 'Donker')}
              </button>
            </div>

            <div className="pb-paneel-kop">
              <strong>{tr(taal, 'Бренд-набори в один клік', 'Merksets met één klik')}</strong>
            </div>
            <div className="pb-merk-lijst" data-pb-merk-pakketten="1">
              {MERK_PAKKETTEN.map((mp) => (
                <button
                  key={mp.id}
                  type="button"
                  className="pb-merk-kaart"
                  disabled={!magBewerken}
                  onClick={() => onWijzigThema(mp.thema)}
                  data-pb-merk-pakket={mp.id}
                >
                  <div className="pb-merk-stalen" aria-hidden="true">
                    <span style={{ background: mp.thema.achtergrond }} />
                    <span style={{ background: mp.thema.primair }} />
                    <span style={{ background: mp.thema.secundair }} />
                    <span style={{ background: mp.thema.tekst }} />
                  </div>
                  <div className="pb-merk-info">
                    <strong>{tr(taal, mp.uk, mp.nl)}</strong>
                    <small style={{ fontFamily: mp.thema.kopFont }}>AaБб · {mp.thema.basisStraal} px</small>
                  </div>
                </button>
              ))}
            </div>
          </>
        ) : null}

        {tab === 'lagen' ? (
          <>
            <div className="pb-paneel-kop">
              <h3>{tr(taal, 'Шари сторінки', 'Paginalagen')}</h3>
            </div>
            {platteLagen.length === 0 ? (
              <p>{tr(taal, 'Полотно поки порожнє.', 'Het canvas is nog leeg.')}</p>
            ) : (
              <div className="pb-lagen-lijst">
                {platteLagen.map(({ knoop, diepte, index, zustersAantal }) => (
                  <div
                    key={knoop.id}
                    className={`pb-laag-rij ${geselecteerdId === knoop.id ? 'is-actief' : ''}`}
                    style={{ paddingLeft: `${6 + diepte * 12}px` }}
                    data-pb-laag-id={knoop.id}
                  >
                    <button
                      type="button"
                      className="pb-laag-naam"
                      onClick={() => onSelecteerKnoop(knoop.id)}
                    >
                      {knoop.naam || KNOOP_LABELS[knoop.soort][taal]}
                    </button>
                    {magBewerken ? (
                      <>
                        <button
                          type="button"
                          className="pb-ikoon-knop"
                          onClick={() => onToggleVerberg(knoop.id)}
                          title={knoop.verborgen ? tr(taal, 'Показати', 'Tonen') : tr(taal, 'Сховати', 'Verbergen')}
                        >
                          {knoop.verborgen ? <EyeOff size={13} aria-hidden="true" /> : <Eye size={13} aria-hidden="true" />}
                        </button>
                        <button
                          type="button"
                          className="pb-ikoon-knop"
                          onClick={() => onToggleVergrendel(knoop.id)}
                          title={knoop.vergrendeld ? tr(taal, 'Розблокувати', 'Ontgrendelen') : tr(taal, 'Заблокувати', 'Vergrendelen')}
                        >
                          {knoop.vergrendeld ? <Lock size={13} aria-hidden="true" /> : <Unlock size={13} aria-hidden="true" />}
                        </button>
                        {index > 0 ? (
                          <button
                            type="button"
                            className="pb-ikoon-knop"
                            onClick={() => onVerplaatsKnoop(knoop.id, -1)}
                            title={tr(taal, 'Вище', 'Omhoog')}
                          >
                            <ArrowUp size={13} aria-hidden="true" />
                          </button>
                        ) : null}
                        {index < zustersAantal - 1 ? (
                          <button
                            type="button"
                            className="pb-ikoon-knop"
                            onClick={() => onVerplaatsKnoop(knoop.id, 1)}
                            title={tr(taal, 'Нижче', 'Omlaag')}
                          >
                            <ArrowDown size={13} aria-hidden="true" />
                          </button>
                        ) : null}
                        <button
                          type="button"
                          className="pb-ikoon-knop"
                          onClick={() => onVerwijderKnoop(knoop.id)}
                          title={tr(taal, 'Видалити', 'Verwijderen')}
                        >
                          <Trash2 size={13} aria-hidden="true" />
                        </button>
                      </>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </>
        ) : null}

        {tab === 'cms' ? (
          <>
            <div className="pb-paneel-kop">
              <h3>{tr(taal, 'База даних CMS', 'CMS-collecties')}</h3>
            </div>
            <label className="pb-veld">
              <span>{tr(taal, 'Колекція', 'Collectie')}</span>
              <select
                value={actieveCollectie?.id || ''}
                onChange={(e) => setActieveCollectieId(e.target.value)}
              >
                {collecties.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.naam} ({c.slug}) · {c.soort === 'inzendingen' ? tr(taal, 'Заявки', 'Inzendingen') : 'CMS'}
                  </option>
                ))}
              </select>
            </label>

            {actieveCollectie ? (
              <div className="pb-sectie-kaart">
                <strong>
                  {actieveCollectie.naam} ({actieveRijen.length})
                </strong>
                <div className="pb-lagen-lijst">
                  {actieveRijen.map((r) => (
                    <div key={r.id} className="pb-laag-rij">
                      <span className="pb-laag-naam">
                        {String(r.waarden.titel || r.waarden.naam || r.waarden.email || r.id.slice(0, 8))}
                        {r.waarden.prijs ? ` · ${String(r.waarden.prijs)}` : ''}
                      </span>
                      {magBewerken ? (
                        <button
                          type="button"
                          className="pb-ikoon-knop"
                          title={tr(taal, 'Видалити запис', 'Rij verwijderen')}
                          onClick={() =>
                            void onBewerkCmsRij({
                              collectieId: actieveCollectie.id,
                              actie: 'verwijderen',
                              rijId: r.id,
                            })
                          }
                        >
                          <Trash2 size={13} aria-hidden="true" />
                        </button>
                      ) : null}
                    </div>
                  ))}
                  {!actieveRijen.length ? (
                    <small>{tr(taal, 'Записів поки немає.', 'Nog geen rijen.')}</small>
                  ) : null}
                </div>

                {magBewerken && actieveCollectie.soort === 'collectie' ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!nieuweRijTitel.trim()) return;
                      void onBewerkCmsRij({
                        collectieId: actieveCollectie.id,
                        actie: 'toevoegen',
                        waarden: {
                          titel: nieuweRijTitel.trim(),
                          beschrijving: nieuweRijTekst.trim(),
                          prijs: nieuweRijPrijs.trim(),
                        },
                        gepubliceerd: true,
                      });
                      setNieuweRijTitel('');
                      setNieuweRijTekst('');
                      setNieuweRijPrijs('');
                    }}
                  >
                    <label className="pb-veld">
                      <span>{tr(taal, 'Назва запису', 'Titel')}</span>
                      <input value={nieuweRijTitel} onChange={(e) => setNieuweRijTitel(e.target.value)} />
                    </label>
                    <label className="pb-veld">
                      <span>{tr(taal, 'Опис', 'Beschrijving')}</span>
                      <input value={nieuweRijTekst} onChange={(e) => setNieuweRijTekst(e.target.value)} />
                    </label>
                    <label className="pb-veld">
                      <span>{tr(taal, 'Ціна / мітка', 'Prijs / label')}</span>
                      <input value={nieuweRijPrijs} onChange={(e) => setNieuweRijPrijs(e.target.value)} />
                    </label>
                    <button type="submit" className="pb-knop-primair pb-knop-klein">
                      <Plus size={14} aria-hidden="true" />
                      <span>{tr(taal, 'Додати запис', 'Rij toevoegen')}</span>
                    </button>
                  </form>
                ) : null}
              </div>
            ) : null}

            {magBewerken ? (
              <form
                className="pb-sectie-kaart"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!nieuweColNaam.trim()) return;
                  void onBewerkCollectie({
                    actie: 'toevoegen',
                    naam: nieuweColNaam.trim(),
                    slug: nieuweColSlug.trim() || undefined,
                    soort: 'collectie',
                    velden: [
                      { sleutel: 'titel', label: tr(taal, 'Назва', 'Titel'), soort: 'tekst' },
                      { sleutel: 'beschrijving', label: tr(taal, 'Опис', 'Beschrijving'), soort: 'lang_tekst' },
                      { sleutel: 'prijs', label: tr(taal, 'Ціна', 'Prijs'), soort: 'tekst' },
                    ],
                  });
                  setNieuweColNaam('');
                  setNieuweColSlug('');
                }}
              >
                <label className="pb-veld">
                  <span>{tr(taal, 'Нова колекція CMS', 'Nieuwe CMS-collectie')}</span>
                  <input
                    value={nieuweColNaam}
                    onChange={(e) => setNieuweColNaam(e.target.value)}
                    placeholder={tr(taal, 'Каталог товарів', 'Productcatalogus')}
                  />
                </label>
                <label className="pb-veld">
                  <span>Slug</span>
                  <input
                    value={nieuweColSlug}
                    onChange={(e) => setNieuweColSlug(e.target.value)}
                    placeholder="diensten"
                  />
                </label>
                <button type="submit" className="pb-knop-secundair pb-knop-klein">
                  <Plus size={14} aria-hidden="true" />
                  <span>{tr(taal, 'Створити колекцію', 'Collectie aanmaken')}</span>
                </button>
              </form>
            ) : null}
          </>
        ) : null}

        {tab === 'ai' ? (() => {
          const geselecteerdeLaag = geselecteerdId ? platteLagen.find((x) => x.knoop.id === geselecteerdId)?.knoop ?? null : null;
          const aiVoorbeelden: Record<'genereer' | 'toevoegen' | 'ontwerp' | 'zandbak', Array<{ label: string; prompt: string }>> = {
            genereer: [
              { label: tr(taal, 'Герой', 'Held-sectie'), prompt: tr(taal, 'Додай перший екран (герой)', 'Voeg een held-sectie toe') },
              { label: tr(taal, 'Тарифи', 'Prijzen'), prompt: tr(taal, 'Додай таблицю тарифів', 'Voeg een prijstabel toe') },
              { label: 'FAQ', prompt: tr(taal, 'Додай блок частих запитань FAQ', 'Voeg veelgestelde vragen toe') },
            ],
            toevoegen: [
              { label: tr(taal, 'Форма заявки', 'Formulier'), prompt: tr(taal, 'Додай форму зворотного зв’язку', 'Voeg een contactformulier toe') },
              { label: tr(taal, 'Переваги (3 картки)', 'Voordelen'), prompt: tr(taal, 'Додай сітку з 3 карток переваг', 'Voeg een 3-kaarten sectie toe') },
              { label: tr(taal, 'Заклик до дії', 'CTA-balk'), prompt: tr(taal, 'Додай фінальний банер із кнопкою дії', 'Voeg een CTA-sectie toe') },
            ],
            ontwerp: [
              { label: tr(taal, 'Темна палітра', 'Donker thema'), prompt: tr(taal, 'Увімкни темну палітру', 'Zet donker kleurenpalet aan') },
              { label: tr(taal, 'Світла палітра', 'Licht thema'), prompt: tr(taal, 'Увімкни світлу палітру бренду', 'Zet licht kleurenpalet aan') },
              { label: tr(taal, 'Оновити текст блоку', 'Tekst herschrijven'), prompt: tr(taal, 'Покращ і скороти текст вибраного блоку', 'Herschrijf de tekst van dit blok') },
            ],
            zandbak: [
              { label: tr(taal, 'Калькулятор', 'Calculator'), prompt: tr(taal, 'Створи інтерактивний калькулятор вартості', 'Maak een interactieve kostencalculator') },
              { label: tr(taal, 'Таймер', 'Timer'), prompt: tr(taal, 'Створи інтерактивний таймер', 'Maak een afteltimer') },
              { label: tr(taal, 'Квіз-опитувальник', 'Quiz'), prompt: tr(taal, 'Створи інтерактивний віджет-опитувальник у пісочниці', 'Maak een interactieve quiz in zandbak') },
            ],
          };

          return (
            <>
              <div className="pb-paneel-kop">
                <h3>{tr(taal, 'ШІ-майстер на льоту', 'AI-assistent')}</h3>
                {aiHistorie.length > 0 ? (
                  <button
                    type="button"
                    className="pb-knop-pil-klein"
                    onClick={() => {
                      setAiHistorie([]);
                      setAiOpdracht('');
                      onVerwerpAi();
                    }}
                  >
                    {tr(taal, 'Новий діалог', 'Nieuwe chat')}
                  </button>
                ) : null}
              </div>
              <p className="pb-meta-rij">
                {tr(
                  taal,
                  'Опишіть потрібну секцію, дизайн або JS-віджет — спершу ви побачите попередній перегляд.',
                  'Beschrijf een sectie, ontwerp of JS-widget — u bekijkt altijd eerst een voorstel.',
                )}
              </p>

              <div className="pb-segment pb-ai-categorieen" role="tablist" aria-label={tr(taal, 'Категорії підказок ШІ', 'AI-categorieën')}>
                {(
                  [
                    { id: 'genereer', uk: 'Створити', nl: 'Genereer' },
                    { id: 'toevoegen', uk: 'Додати', nl: 'Voeg toe' },
                    { id: 'ontwerp', uk: 'Дизайн', nl: 'Ontwerp' },
                    { id: 'zandbak', uk: 'JS-віджет', nl: 'Zandbak' },
                  ] as const
                ).map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    role="tab"
                    aria-selected={aiCategorie === c.id}
                    className={aiCategorie === c.id ? 'is-actief' : ''}
                    onClick={() => setAiCategorie(c.id)}
                  >
                    {tr(taal, c.uk, c.nl)}
                  </button>
                ))}
              </div>

              <div className="pb-ai-chips">
                {aiVoorbeelden[aiCategorie].map((chip) => (
                  <button
                    key={chip.label}
                    type="button"
                    className="pb-chip"
                    disabled={!magBewerken || aiBezig}
                    onClick={() => setAiOpdracht(chip.prompt)}
                  >
                    {chip.label}
                  </button>
                ))}
              </div>

              {geselecteerdeLaag ? (
                <div className="pb-ai-context-chip" data-pb-ai-context-chip="1">
                  <span>
                    {tr(taal, 'Ціль', 'Doel')}: <strong>{geselecteerdeLaag.naam || geselecteerdeLaag.soort}</strong>
                  </span>
                  <button
                    type="button"
                    className="pb-ikoon-knop"
                    aria-label={tr(taal, 'Прибрати прив’язку блоку', 'Blokdoel wissen')}
                    onClick={() => onSelecteerKnoop(null)}
                  >
                    ×
                  </button>
                </div>
              ) : null}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const txt = aiOpdracht.trim();
                  if (!txt || !magBewerken) return;
                  setAiHistorie((h) => [txt, ...h.filter((x) => x !== txt)].slice(0, 5));
                  void onVraagAi(txt);
                }}
              >
                <label className="pb-veld">
                  <span>{tr(taal, 'Запит до ШІ-майстра', 'Opdracht voor AI')}</span>
                  <textarea
                    rows={3}
                    disabled={!magBewerken || aiBezig}
                    value={aiOpdracht}
                    onChange={(e) => setAiOpdracht(e.target.value)}
                    placeholder={tr(
                      taal,
                      'Наприклад: «Додай калькулятор вартості послуг»',
                      'Bijv.: «Maak een interactieve kostencalculator»',
                    )}
                    data-pb-ai-invoer="1"
                  />
                </label>
                <button
                  type="submit"
                  className="pb-knop-primair pb-knop-klein"
                  disabled={!magBewerken || aiBezig || !aiOpdracht.trim()}
                  data-pb-ai-genereer="1"
                >
                  <Sparkles size={14} aria-hidden="true" />
                  <span>
                    {aiBezig
                      ? tr(taal, 'Генерую…', 'Bezig met genereren…')
                      : tr(taal, 'Показати пропозицію', 'Voorstel maken')}
                  </span>
                </button>
              </form>

              {aiVoorstel ? (
                <div className="pb-ai-voorstel-kaart" data-pb-ai-voorstel="1">
                  <div className="pb-paneel-kop">
                    <strong>{tr(taal, 'Попередній перегляд ШІ', 'AI-voorstel')}</strong>
                    <span className="pb-badge is-accent">
                      {aiVoorstel.bron === 'ai'
                        ? 'BYOK / AI'
                        : tr(taal, 'Автономний синтез', 'Offline synthese')}
                    </span>
                  </div>
                  <p>{aiVoorstel.voorstel.uitleg}</p>
                  <small>
                    {tr(taal, 'Операцій у плані', 'Aantal bewerkingen')}: {aiVoorstel.voorstel.operaties.length}
                  </small>
                  <div className="pb-actie-rij">
                    <button
                      type="button"
                      className="pb-knop-primair pb-knop-klein"
                      onClick={onPasAiToe}
                      data-pb-ai-toepassen="1"
                    >
                      {tr(taal, 'Застосувати', 'Toepassen')}
                    </button>
                    <button
                      type="button"
                      className="pb-knop-secundair pb-knop-klein"
                      onClick={onVerwerpAi}
                      data-pb-ai-verwerpen="1"
                    >
                      {tr(taal, 'Скасувати', 'Verwerpen')}
                    </button>
                  </div>
                </div>
              ) : null}

              {aiHistorie.length > 0 ? (
                <div className="pb-lagen-lijst" aria-label={tr(taal, 'Нещодавні запити ШІ', 'Recente AI-opdrachten')}>
                  <small className="pb-meta-rij">{tr(taal, 'Історія сеансу', 'Sessiegeschiedenis')}:</small>
                  {aiHistorie.map((item) => (
                    <button
                      key={item}
                      type="button"
                      className="pb-laag-rij"
                      onClick={() => setAiOpdracht(item)}
                    >
                      <span className="pb-laag-naam">{item}</span>
                    </button>
                  ))}
                </div>
              ) : null}
            </>
          );
        })() : null}
      </div>
    </aside>
  );
}
