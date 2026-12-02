// Розумний цифровий простір Mijn Ruimte Cloud (CLOUD-002) — єдиний чистий контракт сутностей без залежностей Node.js чи оглядача.
// Slimme digitale werkruimte Mijn Ruimte Cloud (CLOUD-002) — puur gedeeld contract zonder Node.js- of browserafhankelijkheden.

import {
  CLOUD_SLIMME_RUIMTE_VLAG,
  type CloudBelangReden,
  type CloudBelangrijkheid,
  type CloudBestand,
  type CloudDeelDoelSoort,
  type CloudDeelRechten,
  type CloudSoort,
  type CloudSortering,
  type CloudVeiligheidStatus,
  type Tweetalig,
} from './cloud-vnext-model';

export { CLOUD_SLIMME_RUIMTE_VLAG };
export type { CloudBelangReden, CloudBelangrijkheid, CloudVeiligheidStatus, Tweetalig };

export type TweetaligVeld = { uk: string; nl: string };

/** 11 основних розділів розумного простору Cloud у бічній навігації. */
export const CLOUD_HOOFDSECTIES = Object.freeze([
  'overview',
  'files',
  'inbox',
  'workspaces',
  'search',
  'assistant',
  'accounts',
  'automations',
  'shared',
  'activity',
  'settings',
] as const);
export type CloudHoofdsectie = (typeof CLOUD_HOOFDSECTIES)[number];

export const CLOUD_HOOFDSECTIE_PAD: Readonly<Record<CloudHoofdsectie, string>> = Object.freeze({
  overview: '/overzicht',
  files: '/bestanden',
  inbox: '/postvak-in',
  workspaces: '/werkruimtes',
  search: '/zoeken',
  assistant: '/assistent',
  accounts: '/accounts',
  automations: '/automatiseringen',
  shared: '/gedeeld',
  activity: '/activiteit',
  settings: '/instellingen',
});

export const CLOUD_HOOFDSECTIE_LABEL: Readonly<Record<CloudHoofdsectie, TweetaligVeld>> = Object.freeze({
  overview: { uk: 'Огляд', nl: 'Overzicht' },
  files: { uk: 'Файли', nl: 'Bestanden' },
  inbox: { uk: 'Вхідні', nl: 'Postvak In' },
  workspaces: { uk: 'Справи', nl: 'Zaken' },
  search: { uk: 'Пошук', nl: 'Zoeken' },
  assistant: { uk: 'ШІ', nl: 'AI' },
  accounts: { uk: 'Зовнішні служби', nl: 'Externe diensten' },
  automations: { uk: 'Автоматизації', nl: 'Automatiseringen' },
  shared: { uk: 'Спільний доступ', nl: 'Gedeeld' },
  activity: { uk: 'Події та історія', nl: 'Activiteit en geschiedenis' },
  settings: { uk: 'Налаштування', nl: 'Instellingen' },
});

/** 8 швидких фільтрів головного меню файлів. */
export const CLOUD_SNELFILTERS = Object.freeze([
  'alle',
  'favorieten',
  'recent',
  'archief',
  'inkomend',
  'gedeeld',
  'externe-diensten',
  'prullenbak',
] as const);
export type CloudSnelfilter = (typeof CLOUD_SNELFILTERS)[number];

export const CLOUD_SNELFILTER_LABEL: Readonly<Record<CloudSnelfilter, TweetaligVeld>> = Object.freeze({
  alle: { uk: 'Усі файли', nl: 'Alle bestanden' },
  favorieten: { uk: 'Обране', nl: 'Favorieten' },
  recent: { uk: 'Нещодавні', nl: 'Recent' },
  archief: { uk: 'Архів', nl: 'Archief' },
  inkomend: { uk: 'Вхідні матеріали', nl: 'Inkomend materiaal' },
  gedeeld: { uk: 'Спільний доступ', nl: 'Gedeeld' },
  'externe-diensten': { uk: 'Зовнішні служби', nl: 'Externe diensten' },
  prullenbak: { uk: 'Кошик', nl: 'Prullenbak' },
});

/** 8 режимів відображення файлів. */
export const CLOUD_WEERGAVE_MODI = Object.freeze([
  'lijst',
  'raster',
  'galerij',
  'op-datum',
  'op-categorie',
  'op-zaak',
  'op-bron',
  'op-label',
] as const);
export type CloudWeergaveModus = (typeof CLOUD_WEERGAVE_MODI)[number];

export const CLOUD_WEERGAVE_MODUS_LABEL: Readonly<Record<CloudWeergaveModus, TweetaligVeld>> = Object.freeze({
  lijst: { uk: 'Список', nl: 'Lijst' },
  raster: { uk: 'Сітка', nl: 'Raster' },
  galerij: { uk: 'Галерея', nl: 'Galerij' },
  'op-datum': { uk: 'За датою', nl: 'Op datum' },
  'op-categorie': { uk: 'За категорією', nl: 'Op categorie' },
  'op-zaak': { uk: 'За справами', nl: 'Op zaak' },
  'op-bron': { uk: 'За джерелом', nl: 'Op bron' },
  'op-label': { uk: 'За мітками', nl: 'Op label' },
});

/** Розширене сортування (сумісне з базовим CloudSortering). */
export type CloudSlimmeSortering = CloudSortering | 'belangrijkheid' | 'termijn';
export const CLOUD_SLIMME_SORTERING: readonly CloudSlimmeSortering[] = Object.freeze([
  'naam',
  'datum',
  'grootte',
  'soort',
  'belangrijkheid',
  'termijn',
]);

/** Розширені типи цілі та прав спільного доступу (включно зі Справами та спільним редагуванням). */
export type CloudSlimmeDeelDoelSoort = CloudDeelDoelSoort | 'zaak';
export type CloudSlimmeDeelRechten = CloudDeelRechten | 'bewerken';

/** 12 родин форматів для Універсальної оболонки роботи з файлами (CloudBestandWerkbank). */
export const CLOUD_WERKBANK_FAMILIES = Object.freeze([
  'pdf',
  'document',
  'werkblad',
  'presentatie',
  'tekst',
  'afbeelding',
  'raw',
  'media',
  'archief',
  'code',
  'ebook',
  'cad',
] as const);
export type CloudWerkbankFamilie = (typeof CLOUD_WERKBANK_FAMILIES)[number];

export const CLOUD_WERKBANK_FAMILIE_LABEL: Readonly<Record<CloudWerkbankFamilie, TweetaligVeld>> = Object.freeze({
  pdf: { uk: 'Документ PDF', nl: 'PDF-document' },
  document: { uk: 'Текстовий документ', nl: 'Tekstdocument' },
  werkblad: { uk: 'Електронна таблиця', nl: 'Werkblad' },
  presentatie: { uk: 'Презентація', nl: 'Presentatie' },
  tekst: { uk: 'Текст і нотатки', nl: 'Tekst en notities' },
  afbeelding: { uk: 'Зображення', nl: 'Afbeelding' },
  raw: { uk: 'Фотонегатив RAW', nl: 'RAW-camerabestand' },
  media: { uk: 'Аудіо та відео', nl: 'Audio en video' },
  archief: { uk: 'Архів', nl: 'Archief' },
  code: { uk: 'Вихідний код і дані', nl: 'Broncode en gegevens' },
  ebook: { uk: 'Електронна книга', nl: 'E-boek' },
  cad: { uk: 'Креслення та тривимірна модель', nl: 'Tekening en driedimensionaal model' },
});

/** Визначає точну родину верстата файла за назвою та MIME-типом. */
export function cloudWerkbankFamilie(naam = '', mime = ''): CloudWerkbankFamilie {
  const m = String(mime || '').split(';')[0].trim().toLowerCase();
  const n = String(naam || '').trim().toLowerCase();
  const ext = (/\.([a-z0-9]{1,12})$/.exec(n)?.[1] || '').toLowerCase();
  if (ext === 'pdf' || m === 'application/pdf') return 'pdf';
  if (['epub', 'fb2', 'mobi', 'azw', 'azw3', 'cbz', 'cbr', 'djvu', 'djv'].includes(ext) || m === 'application/epub+zip') return 'ebook';
  if (['stl', 'obj', 'gltf', 'glb', 'dxf', 'step', 'stp', 'iges', 'igs'].includes(ext) || m.startsWith('model/') || m === 'image/vnd.dxf' || m === 'application/step') return 'cad';
  if (['dng', 'cr2', 'cr3', 'nef', 'arw', 'orf', 'rw2'].includes(ext) || /^image\/x-(?:adobe-dng|canon-cr[23]|nikon-nef|sony-arw|olympus-orf|panasonic-rw2)$/.test(m)) return 'raw';
  if (/\.(tar\.gz|tgz|tar\.xz|txz|tar\.bz2|tbz2|tar\.zst)$/.test(n) || ['zip', 'tar', 'gz', 'tgz', '7z', 'rar', 'xz', 'bz2', 'zst'].includes(ext)) return 'archief';
  if (['xlsx', 'xls', 'ods', 'csv', 'tsv'].includes(ext) || /spreadsheet|excel|^text\/(?:csv|tab-separated-values)$/.test(m)) return 'werkblad';
  if (['pptx', 'ppt', 'odp'].includes(ext) || /presentation|powerpoint/.test(m)) return 'presentatie';
  if (['docx', 'doc', 'odt', 'rtf'].includes(ext) || /wordprocessingml|msword|opendocument\.text|rtf/.test(m)) return 'document';
  if (['mp4', 'webm', 'mov', 'm4v', 'mkv', 'mp3', 'm4a', 'wav', 'ogg', 'flac', 'aac', 'opus'].includes(ext) || m.startsWith('video/') || m.startsWith('audio/')) return 'media';
  if (['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif', 'heic', 'heif', 'bmp', 'tiff', 'tif', 'ico', 'svg'].includes(ext) || m.startsWith('image/')) return 'afbeelding';
  if (['json', 'yaml', 'yml', 'toml', 'xml', 'html', 'htm', 'xhtml', 'css', 'scss', 'less', 'js', 'mjs', 'cjs', 'jsx', 'ts', 'tsx', 'mts', 'cts', 'vue', 'svelte', 'astro', 'sql', 'sh', 'py', 'go', 'rs', 'java', 'c', 'cpp'].includes(ext)) return 'code';
  return 'tekst';
}

// ---------------------------------------------------------------- 4 рівні важливості та 8 базових життєвих категорій
export const CLOUD_BELANGRIJKHEID_VOLGORDE: Readonly<Record<CloudBelangrijkheid, number>> = Object.freeze({
  dringend: 0,
  belangrijk: 1,
  aandacht: 2,
  gewoon: 3,
});

export const CLOUD_BELANGRIJKHEID_LABEL: Readonly<Record<CloudBelangrijkheid, TweetaligVeld>> = Object.freeze({
  dringend: { uk: 'Терміново', nl: 'Dringend' },
  belangrijk: { uk: 'Важливо', nl: 'Belangrijk' },
  aandacht: { uk: 'До уваги', nl: 'Aandacht' },
  gewoon: { uk: 'Звичайне', nl: 'Gewoon' },
});

export type CloudStandaardCategorieId =
  | 'gezondheid'
  | 'financien'
  | 'overheid'
  | 'wonen'
  | 'auto'
  | 'onderwijs'
  | 'werk'
  | 'persoonlijk';

export interface CloudCategorie {
  id: string;
  slug: string;
  naam: TweetaligVeld;
  icoon: string;
  kleurToken: string;
  gevoelig: boolean;
  systeem: boolean;
  volgorde: number;
  actief: boolean;
}

export const STANDAARD_CLOUD_CATEGORIEEN: readonly CloudCategorie[] = Object.freeze([
  { id: 'gezondheid', slug: 'gezondheid', naam: { uk: 'Здоров’я', nl: 'Gezondheid' }, icoon: 'heart-pulse', kleurToken: 'var(--fout)', gevoelig: true, systeem: true, volgorde: 10, actief: true },
  { id: 'financien', slug: 'financien', naam: { uk: 'Фінанси та податки', nl: 'Financiën en belastingen' }, icoon: 'landmark', kleurToken: 'var(--warn)', gevoelig: true, systeem: true, volgorde: 20, actief: true },
  { id: 'overheid', slug: 'overheid', naam: { uk: 'Державні справи та документи', nl: 'Overheid en bewijsstukken' }, icoon: 'shield-check', kleurToken: 'var(--info)', gevoelig: true, systeem: true, volgorde: 30, actief: true },
  { id: 'wonen', slug: 'wonen', naam: { uk: 'Житло та комунальні послуги', nl: 'Wonen en nutsvoorzieningen' }, icoon: 'home', kleurToken: 'var(--ok)', gevoelig: false, systeem: true, volgorde: 40, actief: true },
  { id: 'auto', slug: 'auto', naam: { uk: 'Автомобіль та поїздки', nl: 'Auto en vervoer' }, icoon: 'car', kleurToken: 'var(--accent)', gevoelig: false, systeem: true, volgorde: 50, actief: true },
  { id: 'onderwijs', slug: 'onderwijs', naam: { uk: 'Навчання та розвиток', nl: 'Onderwijs en studie' }, icoon: 'graduation-cap', kleurToken: 'var(--info)', gevoelig: false, systeem: true, volgorde: 60, actief: true },
  { id: 'werk', slug: 'werk', naam: { uk: 'Робота та проєкти', nl: 'Werk en projecten' }, icoon: 'briefcase', kleurToken: 'var(--accent)', gevoelig: false, systeem: true, volgorde: 70, actief: true },
  { id: 'persoonlijk', slug: 'persoonlijk', naam: { uk: 'Особисте та родина', nl: 'Persoonlijk en gezin' }, icoon: 'user', kleurToken: 'var(--muted)', gevoelig: false, systeem: true, volgorde: 80, actief: true },
]);

// ---------------------------------------------------------------- Розпізнавання документів (Україна / Бельгія / ЄС)
export type CloudHerkenningStand = 'wacht' | 'voorstel' | 'bevestigd' | 'afgewezen';
export type CloudDocumentSoort =
  | 'factuur'
  | 'rekening'
  | 'overeenkomst'
  | 'identiteitsbewijs'
  | 'medisch'
  | 'belasting'
  | 'bankafschrift'
  | 'verzekering'
  | 'garantie'
  | 'brief'
  | 'pakketbon'
  | 'studie'
  | 'code_of_technisch'
  | 'algemeen';

export interface CloudHerkenningDatums {
  aangemaakt?: string;
  ontvangen?: string;
  geldigTot?: string;
  uitersteDatum?: string;
}

export interface CloudHerkenningContact {
  naam: string;
  email?: string;
  telefoon?: string;
  rol?: string;
}

export interface CloudHerkenningResultaat {
  bestandId: string;
  stand: CloudHerkenningStand;
  documentSoort: CloudDocumentSoort;
  taal: 'uk' | 'nl' | 'en' | 'gemengd' | 'onbekend';
  titelVoorstel: string;
  samenvatting: string;
  instelling: string;
  landCode: 'UA' | 'BE' | 'EU' | '';
  afzender: string;
  documentNummer: string;
  bedragCenten: number | null;
  valuta: string;
  iban: string;
  gestructureerdeMededeling: string; // Бельгійське структуроване призначення платежу +++XXX/XXXX/XXXXX+++
  ogmGeldig: boolean;
  codaOfCamt: 'coda' | 'camt053' | '';
  digitaalOndertekend: boolean; // .p7s / ASiC-E / кваліфікований електронний підпис
  datums: CloudHerkenningDatums;
  contacten: CloudHerkenningContact[];
  vereisten: string[];
  categorieId: string | null;
  voorgesteldeZaakId: string | null;
  voorgesteldeMapId: string | null;
  belangrijkheid: CloudBelangrijkheid;
  belangRedenen: CloudBelangReden[];
  duplicaatVanId: string | null;
  actieNodig: boolean;
  vertrouwen: number;
  bijgewerktOp: string;
}

// ---------------------------------------------------------------- Справи (Zaken / Dossiers)
export type CloudZaakStatus = 'actief' | 'wacht' | 'afgerond' | 'gearchiveerd';
export type CloudZaakKoppelingSoort =
  | 'cloud_bestand'
  | 'mail_bericht'
  | 'agenda_afspraak'
  | 'bord_taak'
  | 'notitie'
  | 'github_item'
  | 'externe_bron';
export type CloudZaakLidRol = 'eigenaar' | 'bewerker' | 'lezer';

export interface CloudZaak {
  id: string;
  titel: string;
  beschrijving: string;
  categorieId: string | null;
  status: CloudZaakStatus;
  belangrijkheid: CloudBelangrijkheid;
  belangRedenen: CloudBelangReden[];
  volgendeTermijnOp: string | null;
  aantalBestanden: number;
  aantalOpenTaken: number;
  openstaandCenten: number;
  valuta: string;
  workspaceIdCompat: string | null;
  aangemaaktOp: string;
  bijgewerktOp: string;
}

export interface CloudZaakKoppeling {
  id: string;
  zaakId: string;
  soort: CloudZaakKoppelingSoort;
  doelId: string;
  titel: string;
  metadata: Record<string, unknown>;
  toegevoegdOp: string;
}

export interface CloudZaakTermijn {
  id: string;
  zaakId: string;
  titel: string;
  op: string;
  belangrijkheid: CloudBelangrijkheid;
  afgevinktOp: string | null;
  agendaAfspraakId: string | null;
  bestandId: string | null;
}

export interface CloudZaakBetaling {
  id: string;
  zaakId: string;
  bestandId: string | null;
  begunstigde: string;
  bedragCenten: number;
  valuta: string;
  iban: string;
  gestructureerdeMededeling: string;
  uitersteDatum: string | null;
  status: 'open' | 'betaald' | 'geannuleerd';
  betaaldOp: string | null;
}

export interface CloudZaakLid {
  id: string;
  zaakId: string;
  email: string;
  naam: string;
  lidUserId: string | null;
  rol: CloudZaakLidRol;
  toegevoegdOp: string;
}

export interface CloudZaakAiSamenvatting {
  tekst: string;
  bronnen: CloudAiBronRef[];
  gegenereerdOp: string;
}

export interface CloudZaakDetail extends CloudZaak {
  koppelingen: CloudZaakKoppeling[];
  termijnen: CloudZaakTermijn[];
  betalingen: CloudZaakBetaling[];
  notities: Array<{ id: string; tekst: string; bijgewerktOp: string }>;
  leden: CloudZaakLid[];
  aiSamenvatting: CloudZaakAiSamenvatting | null;
  gebeurtenissen: CloudGebeurtenis[];
}

// ---------------------------------------------------------------- Центр вхідних матеріалів (Postvak In)
export type CloudInkomendBron =
  | 'upload'
  | 'mail'
  | 'telegram'
  | 'scanner'
  | 'apparaat'
  | 'github'
  | 'gedeeld'
  | 'webdav'
  | 'sftp'
  | 'externe_dienst';

export const CLOUD_INKOMEND_ACTIES = Object.freeze([
  'plaats-in-zaak',
  'bewaar-in-map',
  'maak-taak',
  'maak-herinnering',
  'maak-mail-concept',
  'voeg-samen',
  'stel-uit',
  'archiveer',
  'verwijder',
] as const);
export type CloudInkomendActie = (typeof CLOUD_INKOMEND_ACTIES)[number];

export interface CloudInkomendItem {
  id: string;
  bestandId: string | null;
  bron: CloudInkomendBron;
  bronRefId: string;
  titel: string;
  afzender: string;
  status: 'nieuw' | 'uitgesteld' | 'verwerkt' | 'gearchiveerd';
  uitgesteldTot: string | null;
  voorstelCategorieId: string | null;
  voorstelZaakId: string | null;
  voorstelMapId: string | null;
  belangrijkheid: CloudBelangrijkheid;
  belangRedenen: CloudBelangReden[];
  ontvangenOp: string;
  bestand?: CloudBestand | null;
}

// ---------------------------------------------------------------- Редагування, версії та коментарі
export interface CloudOpmerkingAnker {
  soort: 'algemeen' | 'pagina' | 'regels' | 'cel' | 'tijdstip';
  pagina?: number;
  vanRegel?: number;
  totRegel?: number;
  werkblad?: string;
  cel?: string;
  seconde?: number;
}

export interface CloudOpmerking {
  id: string;
  bestandId: string;
  auteurNaam: string;
  tekst: string;
  anker: CloudOpmerkingAnker;
  opgelostOp: string | null;
  aangemaaktOp: string;
  bijgewerktOp: string;
}

export interface CloudVersieMeta {
  id: string;
  bestandId: string;
  versieNummer: number;
  sha256: string;
  bytes: number;
  opmerking: string;
  aangemaaktOp: string;
}

export interface CloudBewerkenConcept {
  bestandId: string;
  basisSha256: string;
  inhoudTekst: string;
  metadata: Record<string, unknown>;
  bijgewerktOp: string;
}

// ---------------------------------------------------------------- Контекстний ШІ у просторі Cloud
export interface CloudAiBronRef {
  bronId: string;
  bronSoort: 'bestand' | 'zaak' | 'notitie' | 'mail';
  naam: string;
}

export interface CloudAiCitaat {
  bronId: string;
  naam: string;
  paginaOfRegel: string;
  fragment: string;
}

export interface CloudAiVraag {
  vraag: string;
  bronIds: string[];
  uitgeslotenBronIds?: string[];
  zaakId?: string | null;
  mapId?: string | null;
  aanbieder?: string;
  model?: string;
  taal?: 'uk' | 'nl';
}

export interface CloudAiAntwoord {
  antwoord: string;
  citaten: CloudAiCitaat[];
  gebruikteBronnen: CloudAiBronRef[];
  uitgeslotenAantal: number;
  model: string;
  aanbieder: string;
}

// ---------------------------------------------------------------- Розумні автоматизації з пробним прогоном (proef)
export interface CloudAutomatiseringVoorwaarden {
  bron?: CloudInkomendBron | 'alle';
  soort?: CloudSoort | 'alle';
  categorieId?: string;
  instellingBevat?: string;
  naamBevat?: string;
  bedragMinCenten?: number;
  belangrijkheidIn?: CloudBelangrijkheid[];
  heeftTermijn?: boolean;
}

export interface CloudAutomatiseringActies {
  zetCategorieId?: string;
  plaatsInZaakId?: string;
  verplaatsNaarMapId?: string;
  voegTagsToe?: string[];
  zetBelangrijkheid?: CloudBelangrijkheid;
  maakAgendaHerinneringDagenVoor?: number;
  kopieNaarDriveAccountId?: string;
  stuurMelding?: boolean;
}

export interface CloudSlimmeAutomatisering {
  id: string;
  naam: string;
  actief: boolean;
  uitvoerModus: 'automatisch' | 'bevestiging_vereist';
  voorwaarden: CloudAutomatiseringVoorwaarden;
  acties: CloudAutomatiseringActies;
  laatstUitgevoerdOp: string | null;
  aantalUitvoeringen: number;
  aangemaaktOp: string;
  bijgewerktOp: string;
}

export interface CloudAutomatiseringRun {
  id: string;
  automatiseringId: string;
  proef: boolean; // true = пробний прогін без жодних змін у базі даних чи на диску
  status: 'voorgesteld' | 'uitgevoerd' | 'geweigerd' | 'mislukt';
  getroffenBestandIds: string[];
  geplandeWijzigingen: Array<{ bestandId: string; bestandNaam: string; samenvatting: TweetaligVeld }>;
  foutCode: string;
  uitgevoerdOp: string;
}

// ---------------------------------------------------------------- Фасетний пошук, події, налаштування та чутливість
export interface CloudZoekFilter {
  q?: string;
  categorieId?: string;
  zaakId?: string;
  instelling?: string;
  bedragMinCenten?: number;
  bedragMaxCenten?: number;
  valuta?: string;
  documentNummer?: string;
  datumVan?: string;
  datumTot?: string;
  belangrijkheid?: CloudBelangrijkheid;
  bron?: string;
  soort?: CloudSoort;
  tag?: string;
  gearchiveerd?: boolean;
}

export interface CloudZoekFacetten {
  categorie: Record<string, number>;
  belangrijkheid: Record<string, number>;
  soort: Record<string, number>;
  bron: Record<string, number>;
  valuta: Record<string, number>;
}

export interface CloudGebeurtenis {
  id: string;
  actieCode: string;
  doelSoort: 'bestand' | 'map' | 'zaak' | 'deel_koppeling' | 'automatisering' | 'dienst' | 'instelling';
  doelId: string;
  doelNaam: string;
  zaakId: string | null;
  uitvoerderSoort: 'eigenaar' | 'lid' | 'gast' | 'automatisering' | 'ai';
  metadata: Record<string, unknown>;
  op: string;
}

export interface CloudInstellingen {
  standaardWeergave: CloudWeergaveModus;
  standaardSnelfilter: CloudSnelfilter;
  zijbalkIngeklapt: boolean;
  autoHerkenningAan: boolean;
  autoCategoriestellingAan: boolean;
  aiContextToegestaan: boolean;
  aiStandaardModel: string;
  duplicaatWaarschuwingAan: boolean;
  gevoeligDelenWaarschuwingAan: boolean;
  delenStandaardDagen: number;
  delenStandaardRechten: CloudSlimmeDeelRechten;
  herinneringDagenVoor: number;
  prullenbakBewaarDagen: number;
}

export type CloudGevoeligCode =
  | 'IBAN_GEVONDEN'
  | 'RRN_BE_GEVONDEN'
  | 'RNOKPP_UA_GEVONDEN'
  | 'BETAALKAART_GEVONDEN'
  | 'GEHEIM_PATROON'
  | 'GEVOELIGE_CATEGORIE'
  | 'IDENTITEITSDOCUMENT'
  | 'MEDISCH_GEGEVEN';

export interface CloudGevoeligReden {
  code: CloudGevoeligCode;
  tekst: TweetaligVeld;
}

export interface CloudGevoeligWaarschuwing {
  gevoelig: boolean;
  redenen: CloudGevoeligReden[];
  aanbevolenProfiel: {
    termijn: '7d';
    rechten: 'bekijken';
    wachtwoordAanbevolen: true;
  };
}
