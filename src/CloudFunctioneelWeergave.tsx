import { api } from './platform/client';
import { Brain, Check, ChevronRight, Cloud, File, FileText, FolderKanban, Inbox, Link2, LoaderCircle, Pause, Play, Plus, RefreshCw, Search, Settings2, ShieldCheck, Sparkles, Unplug, Upload, X, Zap } from 'lucide-react';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import DriveBrowser,{CloudFileWorkbench,loadCloudFilePreview,type CloudRawFile} from './DriveBrowser';import{revokeMailAttachmentPreview,type MailAttachmentPreview}from'./MailBijlageVoorbeeld';
import {GoogleCalendarView,GooglePhotosView} from './GoogleSuiteMediaWeergave';
import GlobalSearchPanel from './GlobaalZoekPaneel';
import { zoekPaginaUrl } from './zoek/ZoekGlobaal'; // Z4 22.10.2026: de kapotte SearchPage (403 zonder service) is weg; knop → hub /zoek?bron=cloud
import{emitCanonicalNotice}from'./canoniek-meldingen';
import { MaquetteHeld, MaquetteAnkerRail, abonneerOpenLaag, type MaquetteAnkerItem } from './maquette-kern';
import { useIsMaquette } from './thema/useThema';
import './cloud-functioneel.css';
import './cloud-klassiek-maquette.css';
const CloudM10Verkenner=lazy(()=>import('./cloud/CloudM10Verkenner'));
const CloudVerbindingCentrumM4=lazy(()=>import('./cloud/CloudVerbindingCentrum').then(m=>({default:m.CloudVerbindingCentrum})));
const CloudAanbiedersM5=lazy(()=>import('./cloud/CloudAanbiedersM5').then(m=>({default:m.CloudAanbiedersM5})));
const CLOUD_M10_STAGE = (import.meta as ImportMeta & { env?: Record<string,string> }).env?.VITE_CLOUD_FULL_STAGING === 'enabled';

// 21.10.2026: schema's (.mmd) van het hulpmiddel diagram_generate tekenen met de eigen gebundelde Mermaid (src/media/MermaidSchema.tsx).
import MermaidSchema from './media/MermaidSchema';
import { isMermaidBestand } from '../shared/mermaid-schema';
import { RuimteGeslotenVlak } from './RuimteStrook';
import { ruimteGeslotenUit } from '../shared/ruimte-weergave';
import { isLeesfout, leesBase64 } from '../shared/bestand-lezen';
import { bestandLeesUitleg, bestandLeesfoutCode } from '../shared/foutuitleg';
import { foutTekst as cloudFoutTekst } from './cloud-vnext/tekst';
import { SkeletBlok } from './platform/SkeletBlok';
import { LegeStaatKaart } from './platform/LegeStaatKaart';

type Lang = 'uk' | 'nl';
type Energy = 'low' | 'medium' | 'high';
type Workspace = { id: string; title: string; description: string; template: 'project' | 'documentation' | 'meeting' | 'personal'; sections: Array<{ id: string; labelUk: string; labelNl: string }>; itemCount: number; createdAt: number; updatedAt: number };
type CloudItem = { id: string; workspaceId: string; suggestedWorkspaceId: string; kind: 'file' | 'note' | 'link'; title: string; originalName: string; description: string; sourceUrl: string; mimeType: string; sizeBytes: number; tags: string[]; people: string[]; status: 'captured' | 'waiting_review' | 'in_progress' | 'done'; aiState: 'suggested' | 'fallback'; aiConfidence: number; createdAt: number; updatedAt: number; openedAt: number; excerpt: string; downloadable: boolean };
type Resume = { currentWorkspaceId: string; currentItemId: string; focus: boolean; energy: Energy; updatedAt: number };
type ProviderAccount = { id: string; principalId: string; accountRole: 'primary' | 'additional'; email: string; displayName: string; picture: string; status: string; grantedScopes: string[]; connectionStage: string; lastErrorCode: string; storageLimit: string; storageUsage: string; storageUsageInDrive: string; tokenName: string; updatedAt: number };
type Provider = { id: string; name: string; status: string; connectEnabled: boolean; scopeMode: string; scope: string; scopeClassification: string; serviceTokenName: string; accountModel: string; automaticUseAfterConsent: boolean; silentNewScopeGrant: boolean; missing: string[]; reasonCode: string; account: ProviderAccount | null; primaryAccount: ProviderAccount | null; accounts: ProviderAccount[]; activeAccountId: string; destructivePolicy: { automaticDelete: boolean; automaticOverwrite: boolean; explicitConfirmationRequired: boolean } };
type SuiteService = { id: 'mail' | 'drive' | 'calendar' | 'photos'; order: number; title: string; status: 'granted' | 'configuration_missing' | 'consent_required' | 'waiting_previous_consent'; granted: boolean; priorComplete: boolean; connectEnabled: boolean; tokenName: string; oauthClientName: string; scopes: string[]; scopeClassification: string; runtimeBinding: string; missing: string[]; automaticUseAfterConsent: boolean; accessTokensPersisted: boolean; refreshMode: string };
type DrivePreviewFile = { id: string; name: string; mimeType: string; modifiedAt: number; webViewLink: string; parentIds: string[]; size: string };
type SuiteOnboarding = { architecture: string; primaryAccount: { email: string; principalId: string; identityLinked: boolean }; services: SuiteService[]; nextService: SuiteService['id'] | ''; completedServices: SuiteService['id'][]; completedCount: number; totalServices: number; complete: boolean; tokenPolicy: { canonicalGrantTable: string; singleRefreshTokenPerPrincipal: boolean; refreshTokenCopies: number; serviceHandles: boolean; scopeGuard: string; accessTokensPersisted: boolean; refreshMode: string; clientRef: string; tokenNames: string[]; grantedScopes: string[] }; additionalAccounts: { mode: string; includedInPrimarySequence: boolean }; runtimeBoundaries: Record<string, string> };
/**
 * GESCHEIDEN GEGEVENSRUIMTES (backend/ruimte-cloud-agenda.ts): in welke lade kijkt deze mens.
 *  ok: true  -> `ruimte` zegt persoonlijk of technisch, `gedeeld` of de technische ruimte bewust de PERSOONLIJKE
 *               bestanden gebruikt; `uitleg` staat in beide talen klaar voor het scherm;
 *  ok: false -> de hmara staat hier uit, is bevroren, of er is nog niets gekozen. Het overzicht komt dan met status
 *               200 terug MET deze uitleg (ZACHTE_ROUTES), zodat de pagina de reden toont in plaats van «0 bestanden».
 */
type CloudRuimte =
  | { ok: true; ruimte: 'prive' | 'technisch'; stand: string; gedeeld: boolean; dienst: string; naam: { uk: string; nl: string }; uitleg: { uk: string; nl: string } }
  | { ok: false; dienst: string; dienstNaam?: { uk: string; nl: string }; code: string; uitleg: { uk: string; nl: string } };
type Bootstrap = { architecture: string; ruimte?: CloudRuimte; workspaces: Workspace[]; items: CloudItem[]; inbox: CloudItem[]; recent: CloudItem[]; resume: Resume | null; summary: { workspaces: number; inbox: number; active: number; done: number }; providers: Provider[]; onboarding: SuiteOnboarding; capabilities: Record<string, string> }; 
type Props = { lang: Lang; tab: string; userEmail: string; sourceOrigin: string; tabContext: string; onFocusChange: (active: boolean) => void; onNavigateTab: (tab: string) => void };

const EMPTY_ONBOARDING: SuiteOnboarding = { architecture: 'primary_google_suite_onboarding_bplus_v1', primaryAccount: { email: '', principalId: '', identityLinked: false }, services: [], nextService: '', completedServices: [], completedCount: 0, totalServices: 4, complete: false, tokenPolicy: { canonicalGrantTable: 'google_oauth_grant_v1', singleRefreshTokenPerPrincipal: true, refreshTokenCopies: 0, serviceHandles: true, scopeGuard: 'requiredScopes_subset_of_grantedScopes', accessTokensPersisted: false, refreshMode: 'on_demand_from_canonical_grant', clientRef: 'google_suite_web_oauth_client', tokenNames: [], grantedScopes: [] }, additionalAccounts: { mode: 'explicit_optional_isolated_per_principal_grant', includedInPrimarySequence: false }, runtimeBoundaries: {} };
const EMPTY: Bootstrap = { architecture: 'workspace-functional-v1', workspaces: [], items: [], inbox: [], recent: [], resume: null, summary: { workspaces: 0, inbox: 0, active: 0, done: 0 }, providers: [], onboarding: EMPTY_ONBOARDING, capabilities: {} };
/**
 * KLACHT 3 VAN DE EIGENAAR (20.10.2026): «https://cloud.tarasevych.com/ при технічному немає робочої — навіть меню пропало.»
 *
 * Wat er gebeurde, en waarom het meer dan een leeg scherm was: staat de hmara in de technische ruimte uit (of bevroren, of
 * is de eenmalige keuze nog niet gemaakt), dan geeft /api/owner/cloud/bootstrap status 200 met de UITLEG erin en een leeg
 * lichaam (ZACHTE_ROUTES in backend/ruimte-cloud-agenda.ts). In dat lichaam stonden `providers: null` en `onboarding: null`,
 * en hieronder werd meteen `data.onboarding.services` en `data.providers.find(...)` gelezen. Dat is een TypeError TIJDENS
 * HET RENDEREN; React gooit dan de HELE boom weg, dus ook CanonicalChrome — en daarmee de zijbalk, de shapka en de tabbladen.
 * Vandaar «навіть меню пропало».
 *
 * Twee sloten, want één is er één te weinig: de server geeft nu een lichaam met dezelfde VORM (alleen leeg), en hier wordt
 * ELK antwoord genormaliseerd voordat het in de staat komt. Een oude server, een afgekapt antwoord of een veld dat morgen
 * verdwijnt kan de pagina daarna niet meer slopen; zij blijft een pagina met menu en zegt in de werkruimte waarom er niets
 * staat. Pure functie, zodat de eenheidstest haar los kan nameten.
 */
export const normaliseerBootstrap = (ruw: unknown): Bootstrap => {
  const o = (ruw && typeof ruw === 'object' ? ruw as Record<string, unknown> : {});
  const lijst = <T,>(v: unknown): T[] => (Array.isArray(v) ? v as T[] : []);
  const ob = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {});
  const sum = ob(o.summary);
  const onb = ob(o.onboarding);
  return {
    ...EMPTY, ...o,
    architecture: String(o.architecture || EMPTY.architecture),
    workspaces: lijst<Workspace>(o.workspaces), items: lijst<CloudItem>(o.items), inbox: lijst<CloudItem>(o.inbox), recent: lijst<CloudItem>(o.recent),
    resume: (o.resume && typeof o.resume === 'object' ? o.resume as Resume : null),
    summary: {
      workspaces: Number(sum.workspaces) || 0, inbox: Number(sum.inbox) || 0,
      active: Number(sum.active) || 0, done: Number(sum.done) || 0,
    },
    providers: lijst<Provider>(o.providers),
    onboarding: { ...EMPTY_ONBOARDING, ...onb, services: lijst<SuiteService>(onb.services), completedServices: lijst<SuiteService['id']>(onb.completedServices) },
    capabilities: ob(o.capabilities) as Record<string, string>,
    ruimte: (o.ruimte && typeof o.ruimte === 'object' ? o.ruimte as CloudRuimte : undefined),
  };
};
const statusOrder: CloudItem['status'][] = ['captured', 'waiting_review', 'in_progress', 'done'];
// Lezen van de schijf gaat door shared/bestand-lezen.ts: een DOMException van de File API (NotReadableError…) kwam hier als
// kale code «read» bij de gebruiker terecht. Eigenaar 20.10.2026.
const fileBase64 = (file: File) => leesBase64(file);
const errorCode = (caught: unknown) => String((caught as { response?: { data?: { error?: string } } })?.response?.data?.error || (caught as Error)?.message || 'UNKNOWN');
// SEC-002 (g03): weigeringen met een eigen uitleg (rol alleen-lezen, account nog niet goedgekeurd, bestand te groot om te openen)
// krijgen die uitleg in plaats van «Спробуйте ще раз» — opnieuw proberen verandert daar niets aan. Anders: ''.
const WEIGERING_MET_UITLEG = /^(RBAC_FORBIDDEN|RBAC_PENDING_CANNOT_MUTATE|CLOUD_ITEM_TE_GROOT)$/;
const weigeringTekst = (lang: 'uk' | 'nl', caught: unknown) => { const code = errorCode(caught); return WEIGERING_MET_UITLEG.test(code) ? cloudFoutTekst(lang, code) : ''; };
const suiteServiceId = (value: string | null): SuiteService['id'] | '' => value && ['mail', 'drive', 'calendar', 'photos'].includes(value) ? value as SuiteService['id'] : '';

const MAQUETTE_CLOUD_TEKSTEN = {
  uk: {
    railTitel: 'Розділи хмари',
    railOndertitel: 'Перетягніть до зручного краю',
    ankerVolgendeStap: 'Наступний крок',
    ankerDriveStatus: 'Стан підключення',
    ankerDriveMaterialen: 'Останні матеріали',
    ankerSamenvatting: 'Підсумок простору',
    ankerWerkruimtes: 'Робочі простори',
    ankerHoofdAccount: 'Основний запис',
    ankerExtraAccounts: 'Додаткові записи',
    ankerAndereDiensten: 'Інші сховища',
    ankerOverzicht: 'Огляд хмари',
    ankerSnelOpslaan: 'Швидке збереження',
    ankerSnelleInvoer: 'Швидкий вхід',
    ankerZoeken: 'Пошук за змістом',
    ankerRecent: 'Нещодавні',
    ankerAgenda: 'Календар',
    ankerFotos: 'Світлини',
    statSnelleInvoer: 'У швидкому вході',
    statWerkruimtes: 'Робочих просторів',
    statAandacht: 'Потребують уваги',
    statAfgerond: 'Завершено',
    statVerbonden: 'Підключених записів',
    overviewBoven: 'ХМАРА · ОГЛЯД ПРОСТОРУ',
    overviewVoor: 'Зберігайте зараз.',
    overviewCursief: 'Впорядковуйте спокійно.',
    overviewBeschrijving: 'Єдина студійна зала для ваших файлів, робочих контекстів, нотаток і перевірених підключень без примусу до негайного сортування.',
    overviewPrimair: 'Швидко зберегти',
    overviewSecundair: 'Новий простір',
    accountsBoven: 'ХМАРА · КЕРУВАННЯ ПІДКЛЮЧЕННЯМИ',
    accountsVoor: 'Хмарні сховища.',
    accountsCursief: 'Прозорі межі доступу.',
    accountsBeschrijving: 'Керуйте основним і додатковими підключеннями, переглядайте теки наживо та перевіряйте стан згоди для кожної служби окремо.',
    accountsPrimair: 'До підключень',
    accountsSecundair: 'До огляду хмари',
    workspacesBoven: 'ХМАРА · РОБОЧІ ПРОСТОРИ',
    workspacesVoor: 'Ваші контексти.',
    workspacesCursief: 'Без глибоких дерев тек.',
    workspacesBeschrijving: 'Один простір об’єднує файли, посилання й нотатки навколо спільної справи та зберігає місце зупинки.',
    workspacesPrimair: 'Новий простір',
    workspacesSecundair: 'Швидко зберегти',
    captureBoven: 'ХМАРА · ШВИДКЕ ЗБЕРЕЖЕННЯ',
    captureVoor: 'Зафіксуйте думку чи файл.',
    captureCursief: 'Організація зачекає.',
    captureBeschrijving: 'Додайте нотатку, посилання або документ одним рухом — назву та відповідний простір можна підтвердити пізніше.',
    captureSecundair: 'До швидкого входу',
    inboxBoven: 'ХМАРА · ШВИДКИЙ ВХІД',
    inboxVoor: 'Збережене без поспіху.',
    inboxCursief: 'Розбирайте за власним ритмом.',
    inboxBeschrijving: 'Усе, що ви відклали без негайного рішення, спокійно чекає тут до зручної нагоди.',
    inboxPrimair: 'Додати ще',
    inboxSecundair: 'Робочі простори',
    searchBoven: 'ХМАРА · ПОШУК ЗА ЗМІСТОМ',
    searchVoor: 'Шукайте за спогадом.',
    searchCursief: 'А не за точною назвою.',
    searchBeschrijving: 'Пошук охоплює заголовки, вміст нотаток, мітки, згаданих людей і вибраний робочий контекст.',
    searchSecundair: 'Усі простори',
    recentBoven: 'ХМАРА · НЕЩОДАВНІ МАТЕРІАЛИ',
    recentVoor: 'Останні збереження.',
    recentCursief: 'Одразу під рукою.',
    recentBeschrijving: 'Швидке повернення до файлів, посилань і нотаток, з якими ви працювали останнім часом.',
    recentPrimair: 'Швидко зберегти',
    calendarBoven: 'ХМАРА · РОЗКЛАД І ПОДІЇ',
    calendarVoor: 'Ваш календар.',
    calendarCursief: 'Усередині власного простору.',
    calendarBeschrijving: 'Переглядайте зустрічі й шукайте події напряму з підключеного облікового запису в спокійному студійному вигляді.',
    calendarSecundair: 'Підключення',
    photosBoven: 'ХМАРА · ВИБРАНІ СВІТЛИНИ',
    photosVoor: 'Світлини за вибором.',
    photosCursief: 'Без фонового збору зайвого.',
    photosBeschrijving: 'Обирайте лише потрібні кадри в захищеному вікні та зберігайте їх у власному робочому просторі.',
    photosSecundair: 'Підключення',
  },
  nl: {
    railTitel: 'Onderdelen',
    railOndertitel: 'Sleep naar een gewenste rand',
    ankerVolgendeStap: 'Volgende stap',
    ankerDriveStatus: 'Koppelingsstatus',
    ankerDriveMaterialen: 'Recente materialen',
    ankerSamenvatting: 'Overzicht',
    ankerWerkruimtes: 'Werkruimtes',
    ankerHoofdAccount: 'Hoofdkoppeling',
    ankerExtraAccounts: 'Extra koppelingen',
    ankerAndereDiensten: 'Andere opslag',
    ankerOverzicht: 'Overzicht',
    ankerSnelOpslaan: 'Snel opslaan',
    ankerSnelleInvoer: 'Snelle invoer',
    ankerZoeken: 'Inhoudelijk zoeken',
    ankerRecent: 'Recent bewaard',
    ankerAgenda: 'Agenda',
    ankerFotos: 'Beeldmateriaal',
    statSnelleInvoer: 'In snelle invoer',
    statWerkruimtes: 'Werkruimtes',
    statAandacht: 'Vragen aandacht',
    statAfgerond: 'Afgerond',
    statVerbonden: 'Actieve koppelingen',
    overviewBoven: 'OPSLAG · OVERZICHT VAN DE RUIMTE',
    overviewVoor: 'Bewaar direct.',
    overviewCursief: 'Orden in alle rust.',
    overviewBeschrijving: 'Eén rustige studioruimte voor uw bestanden, werkcontexten, notities en gecontroleerde koppelingen zonder dwang om meteen te sorteren.',
    overviewPrimair: 'Snel opslaan',
    overviewSecundair: 'Nieuwe werkruimte',
    accountsBoven: 'OPSLAG · BEHEER VAN KOPPELINGEN',
    accountsVoor: 'Opslagdiensten.',
    accountsCursief: 'Heldere grenzen per dienst.',
    accountsBeschrijving: 'Beheer uw primaire en aanvullende koppelingen, blader rechtstreeks door mappen en controleer de toestemming per onderdeel.',
    accountsPrimair: 'Naar koppelingen',
    accountsSecundair: 'Naar overzicht',
    workspacesBoven: 'OPSLAG · WERKRUIMTES',
    workspacesVoor: 'Uw contexten.',
    workspacesCursief: 'Zonder diepe mappenbomen.',
    workspacesBeschrijving: 'Eén werkruimte bundelt bestanden, verwijzingen en notities rond één onderwerp en bewaart waar u gebleven bent.',
    workspacesPrimair: 'Nieuwe werkruimte',
    workspacesSecundair: 'Snel opslaan',
    captureBoven: 'OPSLAG · SNEL OPSLAAN',
    captureVoor: 'Leg direct vast.',
    captureCursief: 'Ordenen kan altijd later.',
    captureBeschrijving: 'Voeg in één handeling een notitie, verwijzing of document toe — naam en passende werkruimte kunt u later bevestigen.',
    captureSecundair: 'Naar snelle invoer',
    inboxBoven: 'OPSLAG · SNELLE INVOER',
    inboxVoor: 'Rustig bewaard.',
    inboxCursief: 'Verwerk op uw eigen tempo.',
    inboxBeschrijving: 'Alles wat u zonder onmiddellijke keuze hebt vastgelegd, wacht hier overzichtelijk tot u er ruimte voor hebt.',
    inboxPrimair: 'Nieuw vastleggen',
    inboxSecundair: 'Werkruimtes',
    searchBoven: 'OPSLAG · INHOUDELIJK ZOEKEN',
    searchVoor: 'Zoek op herinnering.',
    searchCursief: 'Niet op exacte bestandsnaam.',
    searchBeschrijving: 'De zoekopdracht doorzoekt titels, notitie-inhoud, trefwoorden, genoemde personen en de gekozen werkruimte.',
    searchSecundair: 'Alle werkruimtes',
    recentBoven: 'OPSLAG · RECENT BEWAARD',
    recentVoor: 'Laatste toevoegingen.',
    recentCursief: 'Meteen binnen handbereik.',
    recentBeschrijving: 'Keer snel terug naar de bestanden, verwijzingen en notities waarmee u onlangs hebt gewerkt.',
    recentPrimair: 'Snel opslaan',
    calendarBoven: 'OPSLAG · PLANNING EN AFSPRAKEN',
    calendarVoor: 'Uw agenda.',
    calendarCursief: 'Binnen uw eigen ruimte.',
    calendarBeschrijving: 'Bekijk afspraken en doorzoek uw planning rechtstreeks vanuit de gekoppelde dienst in een rustige studioweergave.',
    calendarSecundair: 'Koppelingen',
    photosBoven: 'OPSLAG · GEKOZEN BEELDMATERIAAL',
    photosVoor: 'Beelden op eigen keuze.',
    photosCursief: 'Zonder ongevraagde synchronisatie.',
    photosBeschrijving: 'Kies uitsluitend de gewenste opnamen in een afgeschermd keuzevenster en bewaar ze in uw eigen werkruimte.',
    photosSecundair: 'Koppelingen',
  },
} as const;

export default function CloudFunctionalView({ lang, tab, userEmail, sourceOrigin, tabContext, onFocusChange, onNavigateTab }: Props) {
  const isMaquette = useIsMaquette();
  const mqTekst = MAQUETTE_CLOUD_TEKSTEN[lang];
  const t = (uk: string, nl: string) => lang === 'uk' ? uk : nl;
  const notify=(text:string,kind:'info'|'success'|'warning'|'error'='info')=>emitCanonicalNotice({text,kind,source:'cloud'});
  const effectiveTab = ['google', 'onedrive', 'dropbox'].includes(tab) ? 'accounts' : tab;
  const [data, setData] = useState<Bootstrap>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [providerBusy, setProviderBusy] = useState('');
  const [workspaceError, setWorkspaceError] = useState('');
  const [captureError, setCaptureError] = useState('');
  const [searchError, setSearchError] = useState('');
  const [activeWorkspaceId, setActiveWorkspaceId] = useState('');
  const [focus, setFocus] = useState(false);
  const [energy, setEnergy] = useState<Energy>('medium');
  const [createOpen, setCreateOpen] = useState(false);
  const [workspaceTitle, setWorkspaceTitle] = useState('');
  const [workspaceDescription, setWorkspaceDescription] = useState('');
  const [workspaceTemplate, setWorkspaceTemplate] = useState<Workspace['template']>('project');
  const [captureKind, setCaptureKind] = useState<CloudItem['kind']>('note');
  const [captureText, setCaptureText] = useState('');
  const [captureUrl, setCaptureUrl] = useState('');
  const [captureWorkspaceId, setCaptureWorkspaceId] = useState('');
  const [captureFile, setCaptureFile] = useState<File | null>(null);
  const initialGlobalQuery = (() => { try { return new URL(location.href).searchParams.get('global_search') || ''; } catch { return ''; } })();
  const [searchQuery, setSearchQuery] = useState(initialGlobalQuery);
  const [searchWorkspaceId, setSearchWorkspaceId] = useState('');
  const [searchResults, setSearchResults] = useState<CloudItem[]>([]);
  const [drivePreview, setDrivePreview] = useState<DrivePreviewFile[] | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [openedNote, setOpenedNote] = useState<{ title: string; text: string } | null>(null);const[openedFile,setOpenedFile]=useState<MailAttachmentPreview|null>(null);const [openedSchema, setOpenedSchema] = useState<{ title: string; code: string } | null>(null);
  const [globalSearchOpen, setGlobalSearchOpen] = useState(false);
  const globalSearchConsumed = useRef(false);
  const firstLoad = useRef(true);
  const resumeFingerprint = useRef('');
  const post = <T,>(path: string, payload: Record<string, unknown> = {}) => api.post(path, { service: 'cloud', tabContext, sourceOrigin, ...payload }) as Promise<{ data: T }>;
  const activeWorkspace = data.workspaces.find(item => item.id === activeWorkspaceId) || null;
  const workspaceItems = useMemo(() => activeWorkspaceId ? data.items.filter(item => item.workspaceId === activeWorkspaceId) : [], [data.items, activeWorkspaceId]);

  /** De weigering van de poort in de vorm die het hele huis al kent (shared/ruimte-weergave.ts), zodat hmara, dosjka en
   *  GitHub precies dezelfde uitleg en dezelfde knop tonen. `null` = de lade is open. */
  const gesloten = useMemo(() => (data.ruimte && data.ruimte.ok === false
    ? ruimteGeslotenUit({ error: data.ruimte.code, dienst: data.ruimte.dienst || 'cloud', dienstNaam: data.ruimte.dienstNaam, uitleg: data.ruimte.uitleg })
    : null), [data.ruimte]);
  // Twee regels die de pagina ooit sloopten (klacht 3): `?.` hoort hier ook te staan, ook nu het lichaam genormaliseerd wordt.
  const suiteDrive = data.onboarding?.services?.find(service => service.id === 'drive');
  const googleProvider = data.providers?.find(provider => provider.id === 'google');
  const drivePrimary = googleProvider?.primaryAccount || googleProvider?.accounts.find(account => account.accountRole === 'primary') || null;
  const driveAccess = Boolean(suiteDrive?.granted || drivePrimary?.status === 'connected');

  const load = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const response = await post<Bootstrap>('/api/owner/cloud/bootstrap');
      const veilig = normaliseerBootstrap(response.data);
      setData(veilig);
      if (firstLoad.current) {
        const resumedFocus = Boolean(veilig.resume?.focus && veilig.resume?.currentWorkspaceId && effectiveTab === 'workspaces');
        setEnergy(veilig.resume?.energy || 'medium');
        setActiveWorkspaceId(veilig.resume?.currentWorkspaceId || '');
        setFocus(resumedFocus);
        onFocusChange(resumedFocus);
        firstLoad.current = false;
      }
    } catch (caught) {
      notify(t('Не вдалося відкрити Cloud. Дані не змінено.', 'Cloud kon niet worden geopend. Er zijn geen gegevens gewijzigd.'),'error');
    }
    setLoading(false);
  };

  const loadDrivePreview = async () => { setPreviewLoading(true); try { const response = await post<{ files: DrivePreviewFile[] }>('/api/owner/cloud/google-suite/drive/preview'); setDrivePreview(response.data.files || []); } catch { setDrivePreview([]); notify(t('Доступ збережено, але список файлів зараз не завантажився. Спробуйте ще раз.', 'De toegang is opgeslagen, maar de bestandslijst kon nu niet worden geladen. Probeer het opnieuw.'),'warning'); } setPreviewLoading(false); };
  useEffect(() => { const current = new URL(location.href), connected = suiteServiceId(current.searchParams.get('google_suite_connected')), callbackSuccess = current.searchParams.get('google_suite_callback') === 'success'; if (callbackSuccess && connected) { current.searchParams.delete('google_suite_connected'); current.searchParams.delete('google_suite_callback'); history.replaceState({}, '', `${current.pathname}${current.search}${current.hash}`); notify(connected === 'drive' ? t('Google Drive підключено. Можна переглянути останні файли без запуску повної синхронізації.', 'Google Drive is gekoppeld. U kunt recente bestanden bekijken zonder volledige synchronisatie te starten.') : t('Доступ до сервісу надано.', 'Toegang tot de dienst is verleend.'),'success'); if (connected === 'drive') void loadDrivePreview(); } void load(); return () => onFocusChange(false); }, []);
  useEffect(() => { if ((effectiveTab === 'overview' || effectiveTab === 'accounts') && driveAccess && drivePreview === null && !previewLoading) void loadDrivePreview(); }, [effectiveTab, driveAccess, drivePreview, previewLoading]);
  useEffect(() => { if (!activeWorkspaceId && focus) { setFocus(false); onFocusChange(false); } }, [activeWorkspaceId, focus]);

  // ZOEKDIEP-001: een item dat via een diepe link of zoekresultaat buiten de bootstrap is geopend, staat niet in data.items.
  // Het resume heeft het dan al (gezet door openItem en door /items/:id/open op de server) — dat item mag een energie-, focus-
  // of tabwissel niet stilletjes wissen. De server controleert de eigenaar opnieuw (ownerItem).
  const saveResume = async (patch: Partial<Resume>) => {
    const requestedItemId = patch.currentItemId ?? data.resume?.currentItemId ?? '', item = requestedItemId ? data.items.find(value => value.id === requestedItemId) : undefined, uitResume = !item && Boolean(requestedItemId) && requestedItemId === data.resume?.currentItemId, requestedWorkspaceId = patch.currentWorkspaceId ?? (activeWorkspaceId || data.resume?.currentWorkspaceId || ''), workspaceId = item ? item.workspaceId : uitResume ? data.resume?.currentWorkspaceId || '' : data.workspaces.some(value => value.id === requestedWorkspaceId) ? requestedWorkspaceId : '', itemId = item?.id || (uitResume ? requestedItemId : ''), next = { currentWorkspaceId: workspaceId, currentItemId: itemId, focus: Boolean((patch.focus ?? focus) && workspaceId), energy: patch.energy ?? energy }, fingerprint = JSON.stringify([next.currentWorkspaceId, next.currentItemId, next.focus, next.energy]);
    if (resumeFingerprint.current === fingerprint) return;
    resumeFingerprint.current = fingerprint;
    setData(current => ({ ...current, resume: { ...next, updatedAt: Date.now() } }));
    try { const response = await post<{ resume: Resume }>('/api/owner/cloud/resume', next); setData(current => ({ ...current, resume: response.data.resume })); } catch { resumeFingerprint.current = ''; notify(t('Контекст залишився на екрані, але сервер не зміг його зберегти.', 'De context bleef op het scherm, maar kon niet op de server worden opgeslagen.'),'warning'); }
  };

  const toggleFocus = () => {
    const next = !focus;
    setFocus(next);
    onFocusChange(next);
    void saveResume({ focus: next });
  };

  const changeEnergy = (next: Energy) => {
    setEnergy(next);
    void saveResume({ energy: next });
  };

  useEffect(() => { if (effectiveTab !== 'workspaces' && focus) { setFocus(false); onFocusChange(false); void saveResume({ focus: false }); } }, [effectiveTab, focus]);

  const createWorkspace = async () => {
    if (workspaceTitle.trim().length < 2) { setWorkspaceError(t('Додайте коротку назву робочого простору.', 'Voeg een korte naam voor de werkruimte toe.')); return; }
    setBusy(true); setWorkspaceError('');
    try {
      const response = await post<{ workspace: Workspace }>('/api/owner/cloud/workspaces/create', { title: workspaceTitle, description: workspaceDescription, template: workspaceTemplate });
      setWorkspaceTitle(''); setWorkspaceDescription(''); setCreateOpen(false); setActiveWorkspaceId(response.data.workspace.id);
      notify(t('Робочий простір готовий. Базову структуру вже створено.', 'De werkruimte is klaar. De basisstructuur is al aangemaakt.'),'success');
      await load(true);
    } catch (caught) { setWorkspaceError(weigeringTekst(lang, caught) || t(`Не вдалося створити простір (${errorCode(caught)}).`, `De werkruimte kon niet worden gemaakt (${errorCode(caught)}).`)); }
    setBusy(false);
  };

  const resetCapture = () => { setCaptureText(''); setCaptureUrl(''); setCaptureFile(null); };
  const capture = async () => {
    setBusy(true); setCaptureError('');
    try {
      const payload: Record<string, unknown> = { kind: captureKind, workspaceId: captureWorkspaceId };
      if (captureKind === 'note') payload.text = captureText;
      if (captureKind === 'link') payload.url = captureUrl;
      if (captureKind === 'file') {
        if (!captureFile) throw new Error('FILE_REQUIRED');
        if (captureFile.size > 6 * 1024 * 1024) throw new Error('FILE_TOO_LARGE');
        payload.fileName = captureFile.name;
        payload.mimeType = captureFile.type || 'application/octet-stream';
        payload.fileData = await fileBase64(captureFile);
      }
      const response = await post<{ item: CloudItem; ai: { state: string } }>('/api/owner/cloud/capture', payload);
      resetCapture();
      notify(response.data.ai.state === 'suggested' ? t('Збережено. Назву й можливий простір підказано автоматично.', 'Opgeslagen. Naam en mogelijke werkruimte zijn automatisch voorgesteld.') : t('Збережено без зайвих кроків. ШІ не відповів, тому використано безпечну назву.', 'Zonder extra stappen opgeslagen. AI reageerde niet, daarom is een veilige naam gebruikt.'),'success');
      await load(true);
    } catch (caught) {
      const code = errorCode(caught);
      // Een leesfout van de schijf is geen serverfout: oorzaak en handeling komen uit shared/foutuitleg.ts.
      if (isLeesfout(caught)) { const u = bestandLeesUitleg(lang, bestandLeesfoutCode(caught)); setCaptureError(`${u.waarom} ${u.doen}`); setBusy(false); return; }
      setCaptureError(weigeringTekst(lang, caught) || (code === 'FILE_TOO_LARGE' ? t('На першому етапі файл має бути не більшим за 6 МБ.', 'In deze eerste fase mag een bestand niet groter zijn dan 6 MB.') : t(`Не вдалося зберегти (${code}). Ваш вибір залишився у формі.`, `Opslaan lukte niet (${code}). Uw invoer blijft in het formulier staan.`)));
    }
    setBusy(false);
  };

  const placeItem = async (itemId: string, workspaceId: string) => {
    setBusy(true);
    try { await post(`/api/owner/cloud/items/${itemId}/place`, { workspaceId }); notify(t('Готово. Елемент тепер у робочому просторі.', 'Klaar. Het item staat nu in de werkruimte.'),'success'); await load(true); }
    catch (caught) { notify(weigeringTekst(lang, caught) || t(`Не вдалося перемістити (${errorCode(caught)}).`, `Verplaatsen lukte niet (${errorCode(caught)}).`),'error'); }
    setBusy(false);
  };

  const updateStatus = async (itemId: string, status: CloudItem['status']) => {
    try { await post(`/api/owner/cloud/items/${itemId}/status`, { status }); setData(current => ({ ...current, items: current.items.map(item => item.id === itemId ? { ...item, status } : item), inbox: current.inbox.map(item => item.id === itemId ? { ...item, status } : item), recent: current.recent.map(item => item.id === itemId ? { ...item, status } : item) })); }
    catch (caught) { notify(weigeringTekst(lang, caught) || t(`Статус не збережено (${errorCode(caught)}).`, `De status is niet opgeslagen (${errorCode(caught)}).`),'error'); }
  };

  // ZOEKDIEP-001: uitZoek = een diepe link naar een item dat niet in de bootstrap zat (grote bibliotheek). Dan komen titel en
  // werkruimte uit het antwoord van de server (die controleert de eigenaar), en «niet gevonden» krijgt een eigen melding.
  const openItem = async (gegeven: CloudItem, uitZoek = false) => {
    try {
      const response = await post<{ kind: 'file' | 'link' | 'note'; url?: string; text?: string; name?:string; mimeType?:string; sizeBytes?:number; data?:string; title?: string; workspaceId?: string }>(`/api/owner/cloud/items/${encodeURIComponent(gegeven.id)}/open`);
      const item: CloudItem = { ...gegeven, title: gegeven.title || response.data.title || response.data.name || '', workspaceId: gegeven.workspaceId || response.data.workspaceId || '' };
      const localResume = { currentWorkspaceId: item.workspaceId, currentItemId: item.id, focus, energy, updatedAt: Date.now() }; resumeFingerprint.current = JSON.stringify([localResume.currentWorkspaceId, localResume.currentItemId, localResume.focus, localResume.energy]); setData(current => ({ ...current, resume: localResume }));
      if (response.data.kind === 'note') setOpenedNote({ title: item.title, text: response.data.text || '' });
      else if (response.data.kind === 'file' && response.data.data && isMermaidBestand(response.data.name || item.originalName)) setOpenedSchema({ title: item.title, code: new TextDecoder().decode(Uint8Array.from(atob(response.data.data), (c) => c.charCodeAt(0))) });
      else if(response.data.kind==='file'&&response.data.data){const raw:CloudRawFile={name:response.data.name||item.originalName||item.title,mimeType:response.data.mimeType||item.mimeType||'application/octet-stream',sizeBytes:Number(response.data.sizeBytes||item.sizeBytes||0),data:response.data.data};setOpenedFile(await loadCloudFilePreview(raw))}else if (response.data.url) window.open(response.data.url, '_blank', 'noopener,noreferrer');
    } catch (caught) {
      if (uitZoek && /NOT_FOUND|ANDERE_RUIMTE/.test(errorCode(caught))) notify(t('Елемент із пошуку не знайдено в хмарі: можливо, його вже видалено або переміщено.', 'Het item uit de zoekresultaten staat niet in de cloud: misschien is het verwijderd of verplaatst.'),'error');
      else notify(weigeringTekst(lang, caught) || t(`Не вдалося відкрити (${errorCode(caught)}).`, `Openen lukte niet (${errorCode(caught)}).`),'error');
    }
  };

  const openItemConsumed = useRef(false);
  useEffect(() => {
    if (openItemConsumed.current || loading) return;
    let requested = '';
    try { requested = new URL(location.href).searchParams.get('open_item_id') || ''; } catch { requested = ''; }
    if (!requested) return;
    const known = [...data.items, ...data.inbox, ...data.recent].find(value => value.id === requested);
    openItemConsumed.current = true;
    // ZOEKDIEP-001: staat het item niet in de bootstrap (die bevat alleen een deel van een grote bibliotheek), dan vraagt de pagina
    // het bij de server op via /items/:id/open (eigenaar gecontroleerd). Pas als de server het niet kent: een eerlijke melding.
    if (!known) {
      try { const current = new URL(location.href); current.searchParams.delete('open_item_id'); history.replaceState({}, '', `${current.pathname}${current.search}${current.hash}`); } catch {}
      if (!/^[\x21-\x7e]{1,200}$/.test(requested)) { notify(t('Елемент із пошуку не знайдено в хмарі: можливо, його вже видалено або переміщено.', 'Het item uit de zoekresultaten staat niet in de cloud: misschien is het verwijderd of verplaatst.'), 'error'); return; }
      const stub: CloudItem = { id: requested, workspaceId: '', suggestedWorkspaceId: '', kind: 'file', title: '', originalName: '', description: '', sourceUrl: '', mimeType: '', sizeBytes: 0, tags: [], people: [], status: 'captured', aiState: 'fallback', aiConfidence: 0, createdAt: 0, updatedAt: 0, openedAt: 0, excerpt: '', downloadable: false };
      void openItem(stub, true); return;
    }
    try { const current = new URL(location.href); current.searchParams.delete('open_item_id'); history.replaceState({}, '', `${current.pathname}${current.search}${current.hash}`); } catch {}
    void openItem(known);
  }, [loading, data.items, data.inbox, data.recent]);

  const runSearch = async () => {
    if (searchQuery.trim().length < 2) { setSearchError(t('Введіть щонайменше два символи.', 'Voer minstens twee tekens in.')); return; }
    setBusy(true); setSearchError('');
    try { const response = await post<{ results: CloudItem[] }>('/api/owner/cloud/search', { query: searchQuery, workspaceId: searchWorkspaceId }); setSearchResults(response.data.results); }
    catch (caught) { setSearchError(t(`Пошук не виконано (${errorCode(caught)}).`, `Zoeken lukte niet (${errorCode(caught)}).`)); }
    setBusy(false);
  };

  useEffect(() => { if (!globalSearchConsumed.current && effectiveTab === 'search' && initialGlobalQuery.trim().length >= 2 && !loading) { globalSearchConsumed.current = true; void runSearch(); } }, [effectiveTab, loading]);


  const startSuiteService = async (service: SuiteService) => {
    if (!service.connectEnabled || data.onboarding.nextService !== service.id) return;
    setProviderBusy(`suite:${service.id}`);
    try { const response = await post<{ authUrl?: string; alreadyGranted?: boolean }>('/api/owner/cloud/google-suite/onboarding/start', { locale: lang, returnTo: location.href, suiteService: service.id }); if (response.data.alreadyGranted) { await load(true); return; } if (!response.data.authUrl) throw new Error('GOOGLE_SUITE_AUTH_URL_MISSING'); location.assign(response.data.authUrl); }
    catch (caught) { notify(weigeringTekst(lang, caught) || t('Не вдалося розпочати підключення Google Drive. Спробуйте ще раз.', 'Google Drive koppelen kon niet worden gestart. Probeer het opnieuw.'),'error'); setProviderBusy(''); }
  };

  // Live-audit 19.10 (F16): «Додати обліковий запис» stuurde zonder uitleg meteen naar Google. Eerst een korte bevestiging: wat er gebeurt en waarom.
  const [connectVraag, setConnectVraag] = useState<{ provider: Provider; accountRole: 'primary' | 'additional' } | null>(null);
  const connectProvider = async (provider: Provider, accountRole: 'primary' | 'additional' = 'primary') => {
    if (provider.id !== 'google' || !provider.connectEnabled) return;
    setConnectVraag({ provider, accountRole });
  };
  const connectProviderNu = async (provider: Provider, accountRole: 'primary' | 'additional' = 'primary') => {
    setConnectVraag(null);
    if (provider.id !== 'google' || !provider.connectEnabled) return;
    setProviderBusy(`${provider.id}:${accountRole}`);
    try { const response = await post<{ authUrl: string }>('/api/owner/cloud/providers/google/connect/start', { locale: lang, returnTo: location.href, accountRole }); if (!response.data.authUrl) throw new Error('CLOUD_GOOGLE_AUTH_URL_MISSING'); location.assign(response.data.authUrl); }
    catch (caught) { notify(weigeringTekst(lang, caught) || t('Не вдалося розпочати підключення облікового запису. Спробуйте ще раз.', 'Het koppelen van het account kon niet worden gestart. Probeer het opnieuw.'),'error'); setProviderBusy(''); }
  };

  const selectProviderAccount = async (provider: Provider, account: ProviderAccount) => {
    if (provider.id !== 'google' || account.status !== 'connected') return;
    setProviderBusy(`${provider.id}:${account.id}`);
    try { await post('/api/owner/cloud/providers/google/account/select', { accountId: account.id }); notify(t('Активний обліковий запис змінено.', 'Het actieve account is gewijzigd.'),'success'); await load(true); }
    catch (caught) { notify(weigeringTekst(lang, caught) || t('Не вдалося змінити активний обліковий запис.', 'Het actieve account kon niet worden gewijzigd.'),'error'); }
    setProviderBusy('');
  };

  const [ontkoppelVraag, setOntkoppelVraag] = useState<{ provider: Provider; account: ProviderAccount } | null>(null);
  const disconnectProvider = async (provider: Provider, account: ProviderAccount) => {
    if (provider.id !== 'google') return;
    setOntkoppelVraag({ provider, account });
  };
  const disconnectProviderNu = async (provider: Provider, account: ProviderAccount) => {
    setOntkoppelVraag(null);
    if (provider.id !== 'google') return;
    setProviderBusy(`${provider.id}:${account.id}`);
    try { await post('/api/owner/cloud/providers/google/disconnect', { accountId: account.id, confirmation: 'DISCONNECT_GOOGLE_DRIVE', retainLocalCopies: true }); notify(t('Обліковий запис відключено. Локальні копії збережено.', 'Het account is losgekoppeld. Lokale kopieën zijn bewaard.'),'success'); await load(true); }
    catch (caught) { notify(weigeringTekst(lang, caught) || t('Не вдалося відключити обліковий запис.', 'Het account kon niet worden losgekoppeld.'),'error'); }
    setProviderBusy('');
  };

  const [actiefAnker, setActiefAnker] = useState('cloud-sectie-volgende');
  const [externeViewerOpen, setExterneViewerOpen] = useState(() => typeof document !== 'undefined' && Boolean(document.documentElement.dataset.universeelBestandOpen || document.documentElement.dataset.driveViewerOpen || document.querySelector('.drive-viewer-backdrop, .cloud-dialog-backdrop')));

  useEffect(() => abonneerOpenLaag('.drive-viewer-backdrop, .cloud-dialog-backdrop', setExterneViewerOpen, {
    wortel: 'beide',
    subtree: false,
    htmlAttributeFilter: ['data-universeel-bestand-open', 'data-drive-viewer-open'],
    extraControle: () => Boolean(document.documentElement.dataset.universeelBestandOpen || document.documentElement.dataset.driveViewerOpen),
    extraEvents: ['tsv:universeel-bestand-open', 'tsv:cloud-viewer-open'],
  }), []);

  useEffect(() => {
    if (effectiveTab === 'overview') setActiefAnker('cloud-sectie-volgende');
    else if (effectiveTab === 'accounts') setActiefAnker('cloud-sectie-hoofdaccount');
    else if (effectiveTab === 'capture') setActiefAnker('cloud-quick-capture');
    else setActiefAnker('cloud-werkvlak');
  }, [effectiveTab]);

  const kiesAnker = useCallback((id: string) => {
    if (id === 'cloud-boven') {
      setActiefAnker(id);
      document.querySelector<HTMLElement>('.canonical-workspace')?.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    setActiefAnker(id);
    const sectie = document.getElementById(id) ?? document.querySelector<HTMLElement>(`[data-cloud-anker="${id}"]`);
    if (sectie) sectie.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);

  const verbondenGoogleAantal = useMemo(() => (googleProvider?.accounts || []).filter(acc => acc.status === 'connected').length + (driveAccess && !(googleProvider?.accounts || []).some(acc => acc.status === 'connected') ? 1 : 0), [googleProvider, driveAccess]);

  const ankerItems = useMemo<MaquetteAnkerItem[]>(() => {
    const energieGroep: MaquetteAnkerItem = {
      id: 'groep-cloud-energie',
      label: t('Енергія та пошук', 'Energie en zoeken'),
      soort: 'groep',
      openStandaard: true,
      kiesbaar: false,
      icoon: Zap,
      kinderen: [
        { id: 'cloud-actie-energie-low', label: `${t('Мінімум', 'Minimum')}${energy === 'low' ? ' ✓' : ''}`, soort: 'actie', icoon: Zap, onActie: () => changeEnergy('low') },
        { id: 'cloud-actie-energie-med', label: `${t('Звично', 'Normaal')}${energy === 'medium' ? ' ✓' : ''}`, soort: 'actie', icoon: Zap, onActie: () => changeEnergy('medium') },
        { id: 'cloud-actie-energie-high', label: `${t('Більше', 'Meer')}${energy === 'high' ? ' ✓' : ''}`, soort: 'actie', icoon: Zap, onActie: () => changeEnergy('high') },
        { id: 'cloud-actie-globaal-zoek', label: t('Пошук усюди', 'Overal zoeken'), soort: 'actie', icoon: Search, onActie: () => setGlobalSearchOpen(true) },
      ],
    };

    if (effectiveTab === 'overview') {
      return [
        {
          id: 'groep-cloud-fn-drive',
          label: t('Поточний хід і Drive', 'Voortgang en Drive'),
          soort: 'groep',
          openStandaard: true,
          kiesbaar: false,
          icoon: Cloud,
          kinderen: [
            { id: 'cloud-sectie-volgende', label: mqTekst.ankerVolgendeStap, badge: data.summary.inbox || undefined, icoon: Sparkles },
            { id: 'cloud-sectie-drive-status', label: mqTekst.ankerDriveStatus, icoon: Link2 },
            { id: 'cloud-sectie-drive-materialen', label: mqTekst.ankerDriveMaterialen, icoon: File },
          ],
        },
        {
          id: 'groep-cloud-fn-overzicht',
          label: t('Простори й підсумок', 'Ruimtes en overzicht'),
          soort: 'groep',
          openStandaard: true,
          kiesbaar: false,
          icoon: FolderKanban,
          kinderen: [
            { id: 'cloud-sectie-samenvatting', label: mqTekst.ankerSamenvatting, icoon: Brain },
            { id: 'cloud-sectie-werkruimtes', label: mqTekst.ankerWerkruimtes, badge: data.summary.workspaces || undefined, icoon: FolderKanban },
          ],
        },
        {
          id: 'groep-cloud-fn-acties',
          label: t('Дії огляду', 'Overzichtsacties'),
          soort: 'groep',
          openStandaard: true,
          kiesbaar: false,
          icoon: Settings2,
          kinderen: [
            { id: 'cloud-actie-capture', label: t('Швидко зберегти', 'Snel opslaan'), soort: 'actie', icoon: Upload, onActie: () => onNavigateTab('capture') },
            { id: 'cloud-actie-nieuw-ws', label: t('Новий простір', 'Nieuwe werkruimte'), soort: 'actie', icoon: Plus, onActie: () => setCreateOpen(true) },
          ],
        },
        energieGroep,
      ];
    }
    if (effectiveTab === 'accounts') {
      return [
        {
          id: 'groep-cloud-fn-accounts',
          label: t('Підключення хмари', 'Cloudkoppelingen'),
          soort: 'groep',
          openStandaard: true,
          kiesbaar: false,
          icoon: Link2,
          kinderen: [
            { id: 'cloud-sectie-hoofdaccount', label: mqTekst.ankerHoofdAccount, badge: verbondenGoogleAantal || undefined, icoon: Cloud },
            { id: 'cloud-sectie-extra-accounts', label: mqTekst.ankerExtraAccounts, icoon: Plus },
            { id: 'cloud-sectie-andere-diensten', label: mqTekst.ankerAndereDiensten, icoon: Unplug },
          ],
        },
        energieGroep,
      ];
    }
    const tabAnchors: MaquetteAnkerItem[] =
      effectiveTab === 'capture'
        ? [
            { id: 'cloud-boven', label: t('Початок сторінки', 'Bovenaan pagina'), icoon: Cloud },
            { id: 'cloud-quick-capture', label: t('Форма швидкого запису', 'Invoerformulier'), icoon: Upload },
          ]
        : [
            { id: 'cloud-boven', label: t('Початок сторінки', 'Bovenaan pagina'), icoon: Cloud },
            { id: 'cloud-werkvlak', label: t('Основна секція', 'Hoofdsectie'), icoon: effectiveTab === 'workspaces' ? FolderKanban : effectiveTab === 'inbox' ? Inbox : FileText },
          ];
    return [
      {
        id: `groep-cloud-fn-${effectiveTab}`,
        label: t('На цій сторінці', 'Op deze pagina'),
        soort: 'groep',
        openStandaard: true,
        kiesbaar: false,
        icoon: FolderKanban,
        kinderen: tabAnchors,
      },
      {
        id: 'groep-cloud-fn-tabacties',
        label: t('Дії розділу', 'Onderdeelacties'),
        soort: 'groep',
        openStandaard: true,
        kiesbaar: false,
        icoon: Settings2,
        kinderen: [
          ...(effectiveTab === 'workspaces' ? [
            { id: 'cloud-actie-ws-create', label: t('Новий простір', 'Nieuwe werkruimte'), soort: 'actie' as const, icoon: Plus, onActie: () => setCreateOpen(true) },
            ...(activeWorkspace ? [{ id: 'cloud-actie-ws-focus', label: focus ? t('Вийти з фокусу', 'Focus verlaten') : t('Режим фокусу', 'Focusmodus'), soort: 'actie' as const, icoon: Play, onActie: toggleFocus }] : []),
          ] : []),
          ...(effectiveTab === 'inbox' ? [{ id: 'cloud-actie-inbox-cap', label: t('Швидко зберегти', 'Snel opslaan'), soort: 'actie' as const, icoon: Upload, onActie: () => onNavigateTab('capture') }] : []),
          { id: 'cloud-actie-reload-tab', label: t('Поновити дані', 'Gegevens bijwerken'), soort: 'actie' as const, icoon: RefreshCw, onActie: () => { void load(true); } },
        ],
      },
      energieGroep,
    ];
  }, [effectiveTab, mqTekst, data.summary.inbox, data.summary.workspaces, verbondenGoogleAantal, energy, activeWorkspace, focus, onNavigateTab]);

  const dialoogOfViewerOpen = createOpen || Boolean(connectVraag) || Boolean(openedNote) || Boolean(openedFile) || Boolean(openedSchema) || globalSearchOpen || externeViewerOpen;

  const maquetteHeldProps = useMemo(() => {
    if (effectiveTab === 'accounts') {
      return {
        bovenregel: mqTekst.accountsBoven,
        titelVoor: mqTekst.accountsVoor,
        titelCursief: mqTekst.accountsCursief,
        beschrijving: mqTekst.accountsBeschrijving,
        primair: { label: mqTekst.accountsPrimair, onClick: () => kiesAnker('cloud-sectie-hoofdaccount') },
        secundair: { label: mqTekst.accountsSecundair, onClick: () => onNavigateTab('overview') },
        statistieken: [
          { waarde: verbondenGoogleAantal, label: mqTekst.statVerbonden },
          { waarde: data.summary.workspaces, label: mqTekst.statWerkruimtes },
        ],
      };
    }
    if (effectiveTab === 'workspaces') {
      return {
        bovenregel: mqTekst.workspacesBoven,
        titelVoor: mqTekst.workspacesVoor,
        titelCursief: mqTekst.workspacesCursief,
        beschrijving: mqTekst.workspacesBeschrijving,
        primair: { label: mqTekst.workspacesPrimair, onClick: () => setCreateOpen(true), icoon: '+' },
        secundair: { label: mqTekst.workspacesSecundair, onClick: () => onNavigateTab('capture') },
        statistieken: [
          { waarde: data.summary.workspaces, label: mqTekst.statWerkruimtes },
          { waarde: data.summary.active, label: mqTekst.statAandacht },
        ],
      };
    }
    if (effectiveTab === 'capture') {
      return {
        bovenregel: mqTekst.captureBoven,
        titelVoor: mqTekst.captureVoor,
        titelCursief: mqTekst.captureCursief,
        beschrijving: mqTekst.captureBeschrijving,
        secundair: { label: mqTekst.captureSecundair, onClick: () => onNavigateTab('inbox') },
        statistieken: [
          { waarde: data.summary.inbox, label: mqTekst.statSnelleInvoer },
          { waarde: data.summary.workspaces, label: mqTekst.statWerkruimtes },
        ],
      };
    }
    if (effectiveTab === 'inbox') {
      return {
        bovenregel: mqTekst.inboxBoven,
        titelVoor: mqTekst.inboxVoor,
        titelCursief: mqTekst.inboxCursief,
        beschrijving: mqTekst.inboxBeschrijving,
        primair: { label: mqTekst.inboxPrimair, onClick: () => onNavigateTab('capture'), icoon: '+' },
        secundair: { label: mqTekst.inboxSecundair, onClick: () => onNavigateTab('workspaces') },
        statistieken: [
          { waarde: data.inbox.length, label: mqTekst.statSnelleInvoer },
          { waarde: data.summary.active, label: mqTekst.statAandacht },
        ],
      };
    }
    if (effectiveTab === 'search') {
      return {
        bovenregel: mqTekst.searchBoven,
        titelVoor: mqTekst.searchVoor,
        titelCursief: mqTekst.searchCursief,
        beschrijving: mqTekst.searchBeschrijving,
        secundair: { label: mqTekst.searchSecundair, onClick: () => onNavigateTab('workspaces') },
      };
    }
    if (effectiveTab === 'recent') {
      return {
        bovenregel: mqTekst.recentBoven,
        titelVoor: mqTekst.recentVoor,
        titelCursief: mqTekst.recentCursief,
        beschrijving: mqTekst.recentBeschrijving,
        primair: { label: mqTekst.recentPrimair, onClick: () => onNavigateTab('capture'), icoon: '+' },
      };
    }
    if (effectiveTab === 'calendar') {
      return {
        bovenregel: mqTekst.calendarBoven,
        titelVoor: mqTekst.calendarVoor,
        titelCursief: mqTekst.calendarCursief,
        beschrijving: mqTekst.calendarBeschrijving,
        secundair: { label: mqTekst.calendarSecundair, onClick: () => onNavigateTab('accounts') },
      };
    }
    if (effectiveTab === 'photos') {
      return {
        bovenregel: mqTekst.photosBoven,
        titelVoor: mqTekst.photosVoor,
        titelCursief: mqTekst.photosCursief,
        beschrijving: mqTekst.photosBeschrijving,
        secundair: { label: mqTekst.photosSecundair, onClick: () => onNavigateTab('accounts') },
      };
    }
    return {
      bovenregel: mqTekst.overviewBoven,
      titelVoor: mqTekst.overviewVoor,
      titelCursief: mqTekst.overviewCursief,
      beschrijving: mqTekst.overviewBeschrijving,
      primair: { label: mqTekst.overviewPrimair, onClick: () => onNavigateTab('capture'), icoon: '+' },
      secundair: { label: mqTekst.overviewSecundair, onClick: () => setCreateOpen(true) },
      statistieken: [
        { waarde: data.summary.inbox, label: mqTekst.statSnelleInvoer },
        { waarde: data.summary.workspaces, label: mqTekst.statWerkruimtes },
        { waarde: data.summary.active, label: mqTekst.statAandacht },
        { waarde: data.summary.done, label: mqTekst.statAfgerond },
      ],
    };
  }, [effectiveTab, mqTekst, verbondenGoogleAantal, data.summary.inbox, data.summary.workspaces, data.summary.active, data.summary.done, data.inbox.length, kiesAnker, onNavigateTab]);

  if (loading) return <section className={`cloud-functional-loading${isMaquette ? ' mq-schil' : ''}`} data-mq-dienst={isMaquette ? 'cloud' : undefined} aria-busy='true'><SkeletBlok lang={lang} variant='kaarten' aantal={4} hoogte={108} label={t('Відновлюємо ваш контекст…', 'Uw context wordt hersteld…')} /></section>;

  return <div className={`cloud-functional energy-${energy}${focus ? ' is-focus' : ''}${isMaquette ? ' mq-schil' : ''}`} data-cloud-architecture='workspace-functional-v1' data-mq-dienst={isMaquette ? 'cloud' : undefined}>
    {/* Gesloten lade: een VOLLE uitleg met de volgende stap, in de werkruimte — en de pagina blijft een pagina (menu, shapka
        en tabbladen staan erbuiten, in CanonicalChrome). Klacht 3 van de eigenaar, 20.10.2026. */}
    {gesloten ? (
      <div className='cloud-ruimte-melding' data-cloud-ruimte='gesloten' data-cloud-ruimte-code={gesloten.code}>
        <RuimteGeslotenVlak gesloten={gesloten} lang={lang} />
      </div>
    ) : null}
    {data.ruimte && data.ruimte.ok === true && (data.ruimte.ruimte === 'technisch' || data.ruimte.gedeeld) ? (
      <p className='cloud-ruimte-melding' role='status' data-cloud-ruimte={data.ruimte.gedeeld ? 'gedeeld' : 'technisch'}>
        {data.ruimte.ruimte === 'technisch' ? t('Технічний простір: ', 'Technische ruimte: ') : ''}{t(data.ruimte.uitleg.uk, data.ruimte.uitleg.nl)}
      </p>
    ) : null}
    {isMaquette && !gesloten ? (
      <>
        <MaquetteHeld
          id='mq-cloud-klassiek-held'
          dienst='cloud'
          modus={effectiveTab === 'overview' || effectiveTab === 'accounts' ? 'volledig' : 'compact'}
          lang={lang}
          opslagSleutel={`cloud-klassiek-${effectiveTab}`}
          {...maquetteHeldProps}
        />
        {!dialoogOfViewerOpen && !focus ? (
          <MaquetteAnkerRail
            lang={lang}
            titel={t('На цій сторінці', 'Op deze pagina')}
            ondertitel={mqTekst.railOndertitel}
            items={ankerItems}
            actief={actiefAnker}
            onKies={kiesAnker}
            opslagSleutel='cloud-klassiek'
          />
        ) : null}
      </>
    ) : null}
    <header className='cloud-functional-hero'>
      <div><span><Cloud/>{t('Ваш простір файлів', 'Uw bestandsruimte')}</span><h1>{t('Розумне хмарне сховище', 'Slimme cloudopslag')}</h1><p>{t('Зберігайте зараз. Організувати можна пізніше — система збереже контекст і запропонує наступний крок.', 'Sla nu op. Ordenen kan later — het systeem bewaart de context en stelt een volgende stap voor.')}</p></div>
      <aside><small>{t('Обліковий запис', 'Account')}</small><strong>{userEmail}</strong><button className='global-search-trigger' onClick={()=>setGlobalSearchOpen(true)}><Search/>{t('Пошук усюди','Overal zoeken')}</button><div className='cloud-energy' role='group' aria-label={t('Рівень енергії', 'Energieniveau')}>{(['low', 'medium', 'high'] as Energy[]).map(value => <button key={value} className={energy === value ? 'active' : ''} onClick={() => changeEnergy(value)}>{value === 'low' ? t('Мінімум', 'Minimum') : value === 'medium' ? t('Звично', 'Normaal') : t('Більше', 'Meer')}</button>)}</div></aside>
    </header>
    {effectiveTab === 'overview' && <Overview t={t} lang={lang} data={data} drivePreview={drivePreview} previewLoading={previewLoading} onCapture={() => onNavigateTab('capture')} onAccounts={() => onNavigateTab('accounts')} onWorkspace={id => { setActiveWorkspaceId(id); void saveResume({ currentWorkspaceId: id, currentItemId: '' }); onNavigateTab('workspaces'); }} onCreate={() => setCreateOpen(true)} />}
    <div id={effectiveTab !== 'overview' && effectiveTab !== 'accounts' && effectiveTab !== 'capture' ? 'cloud-werkvlak' : undefined} className='cloud-werkvlak-doel'>
    {effectiveTab === 'workspaces' && <WorkspacePanel t={t} lang={lang} workspaces={data.workspaces} activeWorkspace={activeWorkspace} items={workspaceItems} focus={focus} onFocus={toggleFocus} onSelect={id => { setActiveWorkspaceId(id); void saveResume({ currentWorkspaceId: id, currentItemId: '' }); }} onCreate={() => setCreateOpen(true)} onCapture={() => onNavigateTab('capture')} onOpen={openItem} onStatus={updateStatus} />}
    {effectiveTab === 'capture' && <CapturePanel t={t} id='cloud-quick-capture' error={captureError} kind={captureKind} setKind={setCaptureKind} text={captureText} setText={setCaptureText} url={captureUrl} setUrl={setCaptureUrl} file={captureFile} setFile={setCaptureFile} workspaceId={captureWorkspaceId} setWorkspaceId={setCaptureWorkspaceId} workspaces={data.workspaces} busy={busy} onCapture={capture} />}
    {effectiveTab === 'inbox' && <InboxPanel t={t} items={data.inbox} workspaces={data.workspaces} busy={busy} onPlace={placeItem} onCapture={() => onNavigateTab('capture')} onOpen={openItem} onStatus={updateStatus} />}
    {effectiveTab === 'search' && <SearchPanel t={t} error={searchError} query={searchQuery} setQuery={setSearchQuery} workspaceId={searchWorkspaceId} setWorkspaceId={setSearchWorkspaceId} workspaces={data.workspaces} results={searchResults} busy={busy} onSearch={runSearch} onOpen={openItem} />}
    {effectiveTab === 'recent' && <ItemList t={t} items={data.recent} workspaces={data.workspaces} empty={t('Щойно збережені елементи з’являться тут.', 'Recent opgeslagen items verschijnen hier.')} emptyAction={{ label: t('Швидко зберегти', 'Snel opslaan'), onClick: () => onNavigateTab('capture') }} onOpen={openItem} onStatus={updateStatus} />}
    {effectiveTab === 'calendar' && <GoogleCalendarView lang={lang} sourceOrigin={sourceOrigin} tabContext={tabContext} service={data.onboarding.services.find(service=>service.id==='calendar')||null} onStart={service=>{void startSuiteService(service as SuiteService)}}/>} 
    {effectiveTab === 'photos' && <GooglePhotosView lang={lang} sourceOrigin={sourceOrigin} tabContext={tabContext} service={data.onboarding.services.find(service=>service.id==='photos')||null} onStart={service=>{void startSuiteService(service as SuiteService)}} workspaces={data.workspaces}/>} 
    {effectiveTab === 'accounts' && <CloudAccountsPanel lang={lang} sourceOrigin={sourceOrigin} tabContext={tabContext} onboarding={data.onboarding} providers={data.providers} busyProvider={providerBusy} drivePreview={drivePreview} previewLoading={previewLoading} onPreview={loadDrivePreview} onStart={startSuiteService} onConnect={connectProvider} onSelect={selectProviderAccount} onDisconnect={disconnectProvider}/>} 
    {CLOUD_M10_STAGE&&effectiveTab === 'accounts'&&<Suspense fallback={<SkeletBlok lang={lang} variant='lijst' aantal={3} hoogte={56} />}><CloudVerbindingCentrumM4/><CloudAanbiedersM5/></Suspense>}
    {CLOUD_M10_STAGE&&effectiveTab === 'files'&&<Suspense fallback={<SkeletBlok lang={lang} variant='kaarten' aantal={4} hoogte={104} />}><CloudM10Verkenner lang={lang} sourceOrigin={sourceOrigin} tabContext={tabContext} googleAccounts={(googleProvider?.accounts||[]).map(a=>({id:a.id,provider:'google-drive',displayName:a.displayName||a.email,email:a.email,status:a.status}))}/></Suspense>}
    </div>
    <a className='knop knop-stil is-klein' href={zoekPaginaUrl(lang, '', { bron: 'cloud' })} data-zoek-link='cloud'>{t('Пошук у файлах', 'Zoeken in bestanden')}</a>
      <GlobalSearchPanel lang={lang} sourceOrigin={sourceOrigin} tabContext={tabContext} service='cloud' tab={effectiveTab} open={globalSearchOpen} onClose={()=>setGlobalSearchOpen(false)}/>
    {createOpen && <WorkspaceDialog t={t} error={workspaceError} title={workspaceTitle} setTitle={setWorkspaceTitle} description={workspaceDescription} setDescription={setWorkspaceDescription} template={workspaceTemplate} setTemplate={setWorkspaceTemplate} busy={busy} onClose={() => setCreateOpen(false)} onCreate={createWorkspace} />}
    {connectVraag && <div className='cloud-dialog-backdrop' role='presentation' onMouseDown={() => setConnectVraag(null)}><section className='cloud-note-dialog cloud-connect-dialog' role='dialog' aria-modal='true' aria-labelledby='cloud-connect-title' onMouseDown={event => event.stopPropagation()} onKeyDown={event => { if (event.key === 'Escape') setConnectVraag(null); }}>
      <header><h2 id='cloud-connect-title'>{connectVraag.accountRole === 'additional' ? t('Додати обліковий запис Google', 'Google-account toevoegen') : t('Підключити Google Drive', 'Google Drive koppelen')}</h2><button type='button' onClick={() => setConnectVraag(null)} aria-label={t('Закрити', 'Sluiten')}><X/></button></header>
      <p>{t('Зараз ви перейдете на сторінку Google, щоб обрати обліковий запис і дозволити «Мій простір» працювати з файлами цього Диска. Після підтвердження Google поверне вас сюди.', 'U gaat zo naar de pagina van Google om een account te kiezen en «Mijn Ruimte» toegang te geven tot de bestanden van die Drive. Na bevestiging brengt Google u hier terug.')}</p>
      <p className='cloud-calm-empty'>{t('Пароль ви вводите лише на сторінці Google; тут він не зберігається. Доступ можна відкликати будь-коли кнопкою «Відключити».', 'Uw wachtwoord typt u alleen op de pagina van Google; hier wordt het niet bewaard. U kunt de toegang altijd intrekken met «Loskoppelen».')}</p>
      <footer className='cloud-connect-dialog-knoppen'><button type='button' onClick={() => setConnectVraag(null)}>{t('Скасувати', 'Annuleren')}</button><button type='button' className='cloud-primary' autoFocus onClick={() => void connectProviderNu(connectVraag.provider, connectVraag.accountRole)}><ShieldCheck/>{t('Перейти до Google', 'Naar Google')}</button></footer>
    </section></div>}
    {ontkoppelVraag && <div className='cloud-dialog-backdrop' role='presentation' onMouseDown={() => setOntkoppelVraag(null)}><section className='cloud-note-dialog cloud-connect-dialog' role='dialog' aria-modal='true' aria-labelledby='cloud-disconnect-title' onMouseDown={event => event.stopPropagation()} onKeyDown={event => { if (event.key === 'Escape') setOntkoppelVraag(null); }}>
      <header><h2 id='cloud-disconnect-title'>{t('Відключити обліковий запис Google', 'Google-account loskoppelen')}</h2><button type='button' onClick={() => setOntkoppelVraag(null)} aria-label={t('Закрити', 'Sluiten')}><X/></button></header>
      <p>{t('Відключити цей обліковий запис? Локальні копії буде збережено.', 'Dit account loskoppelen? Lokale kopieën blijven bewaard.')}</p>
      <footer className='cloud-connect-dialog-knoppen'><button type='button' onClick={() => setOntkoppelVraag(null)}>{t('Скасувати', 'Annuleren')}</button><button type='button' className='cloud-primary' autoFocus onClick={() => void disconnectProviderNu(ontkoppelVraag.provider, ontkoppelVraag.account)}>{t('Відключити', 'Loskoppelen')}</button></footer>
    </section></div>}
    {openedNote && <div className='cloud-dialog-backdrop' role='presentation' onMouseDown={() => setOpenedNote(null)}><section className='cloud-note-dialog' role='dialog' aria-modal='true' aria-labelledby='cloud-note-title' onMouseDown={event => event.stopPropagation()}><header><h2 id='cloud-note-title'>{openedNote.title}</h2><button onClick={() => setOpenedNote(null)} aria-label={t('Закрити', 'Sluiten')}><X/></button></header><pre>{openedNote.text}</pre></section></div>}{openedFile&&<CloudFileWorkbench preview={openedFile} lang={lang} onClose={()=>setOpenedFile(current=>{if(current)revokeMailAttachmentPreview(current);return null})}/>}{openedSchema && <MermaidSchema titel={openedSchema.title} code={openedSchema.code} lang={lang} onClose={() => setOpenedSchema(null)} />}
  </div>;
}

function Overview({ t, lang, data, drivePreview, previewLoading, onCapture, onAccounts, onWorkspace, onCreate }: { t: (uk: string, nl: string) => string; lang: Lang; data: Bootstrap; drivePreview: DrivePreviewFile[] | null; previewLoading: boolean; onCapture: () => void; onAccounts: () => void; onWorkspace: (id: string) => void; onCreate: () => void }) {
  return <main className='cloud-overview'>
    <section id='cloud-sectie-volgende' className='cloud-next-action'><div><Sparkles/><span>{t('Найменший наступний крок', 'Kleinste volgende stap')}</span><h2>{data.summary.inbox ? t('Розберіть один елемент — не весь список', 'Plaats één item — niet de hele lijst') : t('Збережіть те, що зараз перед вами', 'Sla op wat nu voor u ligt')}</h2><p>{data.summary.inbox ? t(`У швидкому вході ${data.summary.inbox}. Можна почати лише з одного.`, `Er staan ${data.summary.inbox} items in de snelle invoer. Eén is genoeg om te beginnen.`) : t('Назву й робочий простір можна не вигадувати.', 'U hoeft geen naam of werkruimte te bedenken.')}</p></div><button onClick={onCapture}><Upload/>{t('Швидко зберегти', 'Snel opslaan')}</button></section>
    <DriveConnectionOverview t={t} onboarding={data.onboarding} providers={data.providers} onOpen={onAccounts}/><section id='cloud-sectie-drive-materialen' className='cloud-account-section' data-cloud-drive-materials='overview'><header><div><span>{t('Google Drive','Google Drive')}</span><h3>{t('Останні матеріали','Recente materialen')}</h3><p>{t('Матеріали з підключеного облікового запису показуються тут без пошуку.','Materiaal van het gekoppelde account wordt hier zonder zoeken getoond.')}</p></div><button onClick={onAccounts}>{t('Переглянути всі файли','Alle bestanden bekijken')}</button></header>{previewLoading?<SkeletBlok lang={lang} variant='lijst' aantal={3} hoogte={54} label={t('Завантажуємо матеріали…','Materialen laden…')} />:drivePreview?.length?<div className='cloud-account-list'>{drivePreview.slice(0,6).map(file=><article key={file.id}><div><strong>{file.name||t('Файл без назви','Naamloos bestand')}</strong><small>{file.modifiedAt?new Date(file.modifiedAt).toLocaleString():file.mimeType}</small></div></article>)}</div>:<LegeStaatKaart className='cloud-calm-empty' icoon={<File/>} uitleg={t('У підключеному Google Drive поки немає матеріалів для цього огляду.','Er zijn nog geen materialen beschikbaar in het gekoppelde Google Drive-overzicht.')} actie={{ label: t('Відкрити Google Drive','Google Drive openen'), onClick: onAccounts }} />}</section>

    <section id='cloud-sectie-samenvatting' className='cloud-summary-row'><article><Inbox/><strong>{data.summary.inbox}</strong><span>{t('у швидкому вході', 'in snelle invoer')}</span></article><article><FolderKanban/><strong>{data.summary.workspaces}</strong><span>{t('робочих просторів', 'werkruimtes')}</span></article><article><Brain/><strong>{data.summary.active}</strong><span>{t('потребують уваги', 'vragen aandacht')}</span></article><article><Check/><strong>{data.summary.done}</strong><span>{t('завершено', 'afgerond')}</span></article></section>
    <section id='cloud-sectie-werkruimtes' className='cloud-workspace-preview'><header><div><span>{t('Ваші контексти', 'Uw contexten')}</span><h2>{t('Робочі простори', 'Werkruimtes')}</h2></div><button onClick={onCreate}><Plus/>{t('Новий простір', 'Nieuwe werkruimte')}</button></header>{data.workspaces.length ? <div className='cloud-workspace-grid'>{data.workspaces.slice(0, 6).map(workspace => <button key={workspace.id} className='cloud-workspace-card' onClick={() => onWorkspace(workspace.id)}><FolderKanban/><span><strong>{workspace.title}</strong><small>{workspace.itemCount} · {workspace.sections.length} {t('орієнтири', 'ankers')}</small></span><ChevronRight/></button>)}</div> : <LegeStaatKaart className='cloud-empty-calm' icoon={<FolderKanban/>} titel={t('Просторів ще немає — це нормально', 'Er zijn nog geen werkruimtes — dat is prima')} uitleg={t('Створіть один, коли з’явиться конкретний проєкт або тема.', 'Maak er één zodra er een concreet project of onderwerp is.')} actie={{ label: t('Створити перший', 'Eerste maken'), icoon: <Plus/>, onClick: onCreate }} />}</section>
  </main>;
}

function CapturePanel({ t, id, error, kind, setKind, text, setText, url, setUrl, file, setFile, workspaceId, setWorkspaceId, workspaces, busy, onCapture }: { t: (uk: string, nl: string) => string; id?: string; error: string; kind: CloudItem['kind']; setKind: (value: CloudItem['kind']) => void; text: string; setText: (value: string) => void; url: string; setUrl: (value: string) => void; file: File | null; setFile: (value: File | null) => void; workspaceId: string; setWorkspaceId: (value: string) => void; workspaces: Workspace[]; busy: boolean; onCapture: () => void }) {
  return <main className='cloud-capture-page' id={id}><section className='cloud-capture-card'><header><Upload/><div><span>{t('Smart Capture', 'Smart Capture')}</span><h2>{t('Зберегти без організації', 'Opslaan zonder te ordenen')}</h2><p>{t('Робочий простір необов’язковий. ШІ запропонує назву та контекст, а ви зможете підтвердити пізніше.', 'Een werkruimte is niet verplicht. AI stelt een naam en context voor; u kunt later bevestigen.')}</p></div></header><div className='cloud-kind-switch' role='group' aria-label={t('Тип збереження', 'Type opslag')}>{([{ id: 'note', icon: FileText, uk: 'Нотатка', nl: 'Notitie' }, { id: 'link', icon: Link2, uk: 'Посилання', nl: 'Link' }, { id: 'file', icon: File, uk: 'Файл', nl: 'Bestand' }] as const).map(option => <button key={option.id} className={kind === option.id ? 'active' : ''} onClick={() => setKind(option.id)}><option.icon/>{t(option.uk, option.nl)}</button>)}</div>{kind === 'note' && <label><span>{t('Що потрібно зберегти?', 'Wat wilt u opslaan?')}</span><textarea value={text} onChange={event => setText(event.target.value)} rows={8} placeholder={t('Вставте текст або коротку нотатку…', 'Plak tekst of schrijf een korte notitie…')}/></label>}{kind === 'link' && <label><span>{t('Посилання', 'Link')}</span><input type='url' value={url} onChange={event => setUrl(event.target.value)} placeholder='https://…'/></label>}{kind === 'file' && <label className='cloud-file-picker'><Upload/><span>{file?.name || t('Оберіть безпечний документ або зображення до 6 МБ', 'Kies een veilig document of beeld tot 6 MB')}</span><input type='file' accept='image/jpeg,image/png,image/webp,image/gif,application/pdf,text/plain,text/csv,text/markdown,application/zip,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.openxmlformats-officedocument.presentationml.presentation' onChange={event => setFile(event.target.files?.[0] || null)}/></label>}<label><span>{t('Робочий простір — необов’язково', 'Werkruimte — optioneel')}</span><select value={workspaceId} onChange={event => setWorkspaceId(event.target.value)}><option value=''>{t('Залишити у швидкому вході', 'In snelle invoer laten')}</option>{workspaces.map(workspace => <option key={workspace.id} value={workspace.id}>{workspace.title}</option>)}</select></label>{error&&<p id='cloud-capture-error' className='cloud-context-error' role='alert'>{error}</p>}<button className='cloud-primary' disabled={busy} onClick={onCapture} aria-describedby={error?'cloud-capture-error':undefined}>{busy ? <LoaderCircle className='spin'/> : <Sparkles/>}{t('Зберегти зараз', 'Nu opslaan')}</button></section></main>;
}

function WorkspacePanel({ t, lang, workspaces, activeWorkspace, items, focus, onFocus, onSelect, onCreate, onCapture, onOpen, onStatus }: { t: (uk: string, nl: string) => string; lang: Lang; workspaces: Workspace[]; activeWorkspace: Workspace | null; items: CloudItem[]; focus: boolean; onFocus: () => void; onSelect: (id: string) => void; onCreate: () => void; onCapture: () => void; onOpen: (item: CloudItem) => void; onStatus: (id: string, status: CloudItem['status']) => void }) {
  if (activeWorkspace) return <main className='cloud-workspace-detail'><header><button className='cloud-back' onClick={() => onSelect('')}><ChevronRight/>{t('Усі простори', 'Alle werkruimtes')}</button><div><span>{t('Робочий простір', 'Werkruimte')}</span><h2>{activeWorkspace.title}</h2><p>{activeWorkspace.description || t('Контекст уже створено. Додавайте матеріали без глибоких тек.', 'De context staat klaar. Voeg materiaal toe zonder diepe mappen.')}</p></div><button className={focus ? 'active cloud-focus-toggle' : 'cloud-focus-toggle'} onClick={onFocus}>{focus ? <Pause/> : <Play/>}{focus ? t('Вийти з фокусу', 'Focus verlaten') : t('Режим фокусу', 'Focusmodus')}</button></header><section className='cloud-section-strip' aria-label={t('Орієнтири простору', 'Ankers van de werkruimte')}>{activeWorkspace.sections.map(section => <span key={section.id}>{lang === 'uk' ? section.labelUk : section.labelNl}</span>)}</section><ItemList t={t} items={items} workspaces={workspaces} empty={t('Тут ще немає матеріалів. Швидко збережіть перший — структура вже готова.', 'Er is hier nog geen materiaal. Sla het eerste item op — de structuur staat al klaar.')} emptyAction={{ label: t('Швидко зберегти', 'Snel opslaan'), onClick: onCapture }} onOpen={onOpen} onStatus={onStatus}/></main>;
  return <main className='cloud-workspaces-page'><header><div><span>{t('Проєкти, теми й сфери життя', 'Projecten, onderwerpen en levensdomeinen')}</span><h2>{t('Робочі простори', 'Werkruimtes')}</h2><p>{t('Один простір замінює складне дерево тек і зберігає контекст.', 'Eén werkruimte vervangt een ingewikkelde mappenboom en bewaart de context.')}</p></div><button onClick={onCreate}><Plus/>{t('Новий простір', 'Nieuwe werkruimte')}</button></header>{workspaces.length ? <div className='cloud-workspace-grid large'>{workspaces.map(workspace => <button key={workspace.id} className='cloud-workspace-card' onClick={() => onSelect(workspace.id)}><FolderKanban/><span><strong>{workspace.title}</strong><small>{workspace.description || `${workspace.itemCount} ${t('елементів', 'items')}`}</small></span><em>{workspace.itemCount}</em><ChevronRight/></button>)}</div> : <LegeStaatKaart className='cloud-empty-calm' icoon={<FolderKanban/>} titel={t('Почніть з одного контексту', 'Begin met één context')} uitleg={t('Назва може бути простою: «Податки 2026», «Ремонт», «Документи лікаря».', 'Een eenvoudige naam is genoeg: «Belastingen 2026», «Renovatie», «Doktersdocumenten».')} actie={{ label: t('Створити простір', 'Werkruimte maken'), icoon: <Plus/>, onClick: onCreate }} />}</main>;
}

function InboxPanel({ t, items, workspaces, busy, onPlace, onCapture, onOpen, onStatus }: { t: (uk: string, nl: string) => string; items: CloudItem[]; workspaces: Workspace[]; busy: boolean; onPlace: (itemId: string, workspaceId: string) => void; onCapture: () => void; onOpen: (item: CloudItem) => void; onStatus: (id: string, status: CloudItem['status']) => void }) {
  return <main className='cloud-inbox-page'><header><div><span>{t('Без провини й дедлайнів', 'Zonder schuld of deadlines')}</span><h2>{t('Швидкий вхід', 'Snelle invoer')}</h2><p>{t('Це місце для всього, що ви зберегли без рішення. Розбирайте лише тоді, коли є ресурс.', 'Hier staat alles wat u zonder beslissing hebt opgeslagen. Plaats alleen iets wanneer u daar ruimte voor hebt.')}</p></div><strong>{items.length}</strong></header>{items.length ? <div className='cloud-inbox-list'>{items.map(item => { const suggested = workspaces.find(workspace => workspace.id === item.suggestedWorkspaceId); return <article key={item.id} className='cloud-inbox-item'><ItemIcon item={item}/><div className='cloud-item-copy'><span>{item.aiState === 'suggested' ? t('ШІ підказка', 'AI-voorstel') : t('Безпечна назва', 'Veilige naam')}</span><h3>{item.title}</h3><p>{item.description || item.excerpt || item.originalName || item.sourceUrl}</p><ItemMeta t={t} item={item}/></div><div className='cloud-inbox-actions'>{suggested && <button className='cloud-suggestion' disabled={busy} onClick={() => onPlace(item.id, suggested.id)}><Sparkles/><span>{t('Запропоновано', 'Voorgesteld')}</span><strong>{suggested.title}</strong></button>}<label><span>{t('Інший простір', 'Andere werkruimte')}</span><select defaultValue='' onChange={event => { if (event.target.value) onPlace(item.id, event.target.value); event.currentTarget.value = ''; }}><option value=''>{t('Обрати…', 'Kiezen…')}</option>{workspaces.map(workspace => <option key={workspace.id} value={workspace.id}>{workspace.title}</option>)}</select></label><button onClick={() => onOpen(item)}>{t('Відкрити', 'Openen')}</button><StatusSelect t={t} item={item} onStatus={onStatus}/></div></article>; })}</div> : <LegeStaatKaart className='cloud-empty-calm' icoon={<Inbox/>} titel={t('Швидкий вхід порожній', 'Snelle invoer is leeg')} uitleg={t('Усе розібрано — збережіть новий файл, посилання чи нотатку, коли буде нагода.', 'Alles is verwerkt — sla een nieuw bestand, een link of een notitie op wanneer het uitkomt.')} actie={{ label: t('Швидко зберегти', 'Snel opslaan'), icoon: <Upload/>, onClick: onCapture }} />}</main>;
}

function SearchPanel({ t, error, query, setQuery, workspaceId, setWorkspaceId, workspaces, results, busy, onSearch, onOpen }: { t: (uk: string, nl: string) => string; error: string; query: string; setQuery: (value: string) => void; workspaceId: string; setWorkspaceId: (value: string) => void; workspaces: Workspace[]; results: CloudItem[]; busy: boolean; onSearch: () => void; onOpen: (item: CloudItem) => void }) {
  return <main className='cloud-search-page'><section className='cloud-search-box'><header><Search/><div><span>{t('Context-Aware Search', 'Context-Aware Search')}</span><h2>{t('Шукайте так, як пам’ятаєте', 'Zoek zoals u het zich herinnert')}</h2><p>{t('Пошук враховує назву, зміст нотаток, теги, людей і робочий простір.', 'Zoeken gebruikt naam, notitie-inhoud, tags, personen en werkruimte.')}</p></div></header><div><input value={query} onChange={event => setQuery(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') void onSearch(); }} placeholder={t('Наприклад: рахунок від лікаря у липні', 'Bijvoorbeeld: doktersfactuur in juli')}/><select value={workspaceId} onChange={event => setWorkspaceId(event.target.value)}><option value=''>{t('У всіх просторах', 'In alle werkruimtes')}</option>{workspaces.map(workspace => <option key={workspace.id} value={workspace.id}>{workspace.title}</option>)}</select><button disabled={busy} onClick={onSearch} aria-describedby={error?'cloud-search-error':undefined}>{busy ? <LoaderCircle className='spin'/> : <Search/>}{t('Знайти', 'Zoeken')}</button></div>{error&&<p id='cloud-search-error' className='cloud-context-error' role='alert'>{error}</p>}</section><ItemList t={t} items={results} workspaces={workspaces} empty={query ? t('Збігів поки немає. Спробуйте слова з контексту, а не точну назву.', 'Nog geen overeenkomsten. Probeer woorden uit de context in plaats van de exacte naam.') : t('Результати з’являться тут.', 'Resultaten verschijnen hier.')} onOpen={onOpen}/></main>;
}

function DriveConnectionOverview({ t, onboarding, providers, onOpen }: { t: (uk: string, nl: string) => string; onboarding: SuiteOnboarding; providers: Provider[]; onOpen: () => void }) {
  const drive = onboarding.services.find(service => service.id === 'drive');
  const google = providers.find(provider => provider.id === 'google');
  const primary = google?.primaryAccount || google?.accounts.find(account => account.accountRole === 'primary') || null;
  const connected = primary?.status === 'connected';
  const access = connected || Boolean(drive?.granted);
  return <section id='cloud-sectie-drive-status' className='cloud-connection-overview' data-cloud-drive-state={connected ? 'connected' : access ? 'access' : 'not-connected'}><Cloud/><div><span>{t('Google Drive', 'Google Drive')}</span><strong>{connected ? t('Підключено', 'Gekoppeld') : access ? t('Доступ надано', 'Toegang verleend') : t('Підключити Google Drive', 'Google Drive koppelen')}</strong><p>{connected ? t('Файли доступні через підключений обліковий запис.', 'Bestanden zijn beschikbaar via het gekoppelde account.') : access ? t('Синхронізація файлів ще не запущена.', 'De synchronisatie van bestanden is nog niet gestart.') : t('Підключіть свій основний обліковий запис Google, коли будете готові.', 'Koppel uw primaire Google-account wanneer u klaar bent.')}</p></div><button onClick={onOpen}>{access ? t('Переглянути обліковий запис', 'Account bekijken') : t('Підключити', 'Koppelen')}</button></section>;
}

function CloudAccountsPanel({ lang, sourceOrigin, tabContext, onboarding, providers, busyProvider, drivePreview, previewLoading, onPreview, onStart, onConnect, onSelect, onDisconnect }: { lang: Lang; sourceOrigin: string; tabContext: string; onboarding: SuiteOnboarding; providers: Provider[]; busyProvider: string; drivePreview: DrivePreviewFile[] | null; previewLoading: boolean; onPreview: () => void; onStart: (service: SuiteService) => void; onConnect: (provider: Provider, accountRole?: 'primary' | 'additional') => void; onSelect: (provider: Provider, account: ProviderAccount) => Promise<void> | void; onDisconnect: (provider: Provider, account: ProviderAccount) => void }) {
  const t = (uk: string, nl: string) => lang === 'uk' ? uk : nl;
  const drive = onboarding.services.find(service => service.id === 'drive');
  const google = providers.find(provider => provider.id === 'google');
  const primary = google?.primaryAccount || google?.accounts.find(account => account.accountRole === 'primary') || null;
  const additional = (google?.accounts || []).filter(account => account.accountRole === 'additional');
  const connected = primary?.status === 'connected';
  const access = connected || Boolean(drive?.granted);
  const state = connected ? 'connected' : access ? 'access' : 'not-connected';
  const busy = busyProvider === 'suite:drive';
  const openMail = () => location.assign('https://mail.tarasevych.com/accounts');
  return <main className='cloud-account-layout' data-cloud-human-accounts='v1'><header><div><span>{t('Підключення','Koppelingen')}</span><h2>{t('Облікові записи хмарного сховища','Accounts voor cloudopslag')}</h2><p>{t('Основний обліковий запис і додаткові сховища керуються окремо.','Het primaire account en extra opslagaccounts worden afzonderlijk beheerd.')}</p></div></header><section id='cloud-sectie-hoofdaccount' className='cloud-account-section'><header><div><span>{t('Основний обліковий запис','Primair account')}</span><h3>{state === 'not-connected' ? t('Підключити Google Drive','Google Drive koppelen') : onboarding.primaryAccount.email || primary?.email || 'Google Drive'}</h3></div><span className={`cloud-human-status ${state}`}>{connected ? t('Підключено','Gekoppeld') : access ? t('Доступ надано','Toegang verleend') : t('Не підключено','Niet gekoppeld')}</span></header><article className='cloud-human-card'><Cloud/><div><strong>{onboarding.primaryAccount.email || primary?.email || t('Ваш обліковий запис Google','Uw Google-account')}</strong><p>{connected ? t('Файли доступні через цей обліковий запис.','Bestanden zijn beschikbaar via dit account.') : access ? t('Синхронізація файлів ще не запущена.','De synchronisatie van bestanden is nog niet gestart.') : drive?.status === 'waiting_previous_consent' ? t('Спочатку надайте доступ до Gmail у розділі Пошта → Облікові записи.','Verleen eerst toegang tot Gmail via E-mail → Accounts.') : t('Надайте доступ, щоб бачити файли у вашому приватному просторі.','Verleen toegang om bestanden in uw privéruimte te bekijken.')}</p>{state === 'not-connected' && drive?.status === 'configuration_missing' && <small>{t('Підключення тимчасово недоступне. Адміністратор завершує налаштування.','Koppelen is tijdelijk niet beschikbaar. De beheerder rondt de configuratie af.')}</small>}</div>{state === 'not-connected' && drive?.status === 'waiting_previous_consent' ? <button onClick={openMail}>{t('Відкрити Пошту','E-mail openen')}</button> : state === 'not-connected' ? <button className='cloud-primary' disabled={!drive?.connectEnabled || onboarding.nextService !== 'drive' || busy} onClick={() => drive && onStart(drive)}>{busy ? <LoaderCircle className='spin'/> : <ShieldCheck/>}{t('Надати доступ','Toegang verlenen')}</button> : primary && connected ? <button className='cloud-provider-account-disconnect' disabled={Boolean(busyProvider)} aria-label={t('Відключити','Loskoppelen')} onClick={() => google && onDisconnect(google, primary)}><Unplug/>{t('Відключити','Loskoppelen')}</button> : null}</article>{access&&google&&<DriveBrowser lang={lang} sourceOrigin={sourceOrigin} tabContext={tabContext} provider={google} ownerKey={google?.account?.email||google?.primaryAccount?.email||''} startAtRoot onSelect={account=>onSelect(google,account as unknown as Parameters<typeof onSelect>[1])}/>} {access&&drivePreview!==null&&<div className='cloud-account-list' data-cloud-live-preview='on-demand'><header><div><strong>{t('Останні файли з Google Drive','Recente Google Drive-bestanden')}</strong><small>{t('Показано напряму з Google. Індексацію та фонову синхронізацію не запущено.','Rechtstreeks van Google getoond. Indexering en achtergrondsynchronisatie zijn niet gestart.')}</small></div><button disabled={previewLoading} onClick={onPreview}>{previewLoading?t('Завантажуємо…','Laden…'):t('Оновити список','Lijst vernieuwen')}</button></header>{drivePreview.length?drivePreview.map(file=><article key={file.id}><File/><div><strong>{file.name||t('Файл без назви','Naamloos bestand')}</strong><small>{file.modifiedAt?new Date(file.modifiedAt).toLocaleString(lang==='uk'?'uk-UA':'nl-BE'):t('Дата не вказана','Datum niet vermeld')}</small></div>{file.webViewLink&&<button onClick={()=>window.open(file.webViewLink,'_blank','noopener,noreferrer')}>{t('Відкрити','Openen')}</button>}</article>):<p className='cloud-calm-empty'>{t('Google не повернув файлів для цього перегляду.','Google heeft geen bestanden voor dit overzicht teruggegeven.')}</p>}</div>}</section><section id='cloud-sectie-extra-accounts' className='cloud-account-section'><header><div><span>{t('За потреби','Indien nodig')}</span><h3>{t('Додаткові облікові записи','Extra accounts')}</h3></div>{google && <button disabled={!google.connectEnabled || Boolean(busyProvider)} onClick={() => onConnect(google, 'additional')}><Plus/>{t('Додати обліковий запис','Account toevoegen')}</button>}</header>{additional.length ? <div className='cloud-account-list'>{additional.map(account => <article key={account.id} className={google?.activeAccountId === account.id ? 'active' : ''}><button disabled={account.status !== 'connected' || Boolean(busyProvider)} onClick={() => google && onSelect(google, account)}><Cloud/><span><strong>{account.displayName || account.email}</strong><small>{account.email}</small></span>{google?.activeAccountId === account.id && <em><Check/>{t('Активний','Actief')}</em>}</button><button className='cloud-provider-account-disconnect' disabled={Boolean(busyProvider)} aria-label={t('Відключити','Loskoppelen')} onClick={() => google && onDisconnect(google, account)}><Unplug/></button></article>)}</div> : <p className='cloud-calm-empty'>{t('Додаткових облікових записів ще немає.','Er zijn nog geen extra accounts.')}</p>}<small className='cloud-privacy-note'><ShieldCheck/>{t('Паролі не зберігаються. Відключення не видаляє локальні копії файлів.','Wachtwoorden worden niet opgeslagen. Loskoppelen verwijdert geen lokale bestandskopieën.')}</small></section><section id='cloud-sectie-andere-diensten' className='cloud-other-services'><h3>{t('Інші сховища','Andere opslagdiensten')}</h3>{providers.filter(provider => provider.id !== 'google').map(provider => <article key={provider.id}><span className={`cloud-provider-mark provider-${provider.id}`}>{provider.id === 'onedrive' ? '1D' : 'DB'}</span><div><strong>{provider.name}</strong><small>{t('Ще не доступно','Nog niet beschikbaar')}</small></div><button disabled>{t('Підключити','Koppelen')}</button></article>)}</section></main>;
}

function ItemList({ t, items, workspaces, empty, emptyAction, onOpen, onStatus }: { t: (uk: string, nl: string) => string; items: CloudItem[]; workspaces: Workspace[]; empty: string; emptyAction?: { label: string; onClick: () => void }; onOpen: (item: CloudItem) => void; onStatus?: (id: string, status: CloudItem['status']) => void }) {
  if (!items.length) return <LegeStaatKaart className='cloud-empty-calm' icoon={<File/>} uitleg={empty} actie={emptyAction ? { label: emptyAction.label, icoon: <Upload/>, onClick: emptyAction.onClick } : undefined} />;
  return <section className='cloud-item-list'>{items.map(item => <article key={item.id}><ItemIcon item={item}/><div className='cloud-item-copy'><h3>{item.title}</h3><p>{item.description || item.excerpt || item.originalName || item.sourceUrl}</p><ItemMeta t={t} item={item}/>{item.workspaceId && <small className='cloud-workspace-chip'><FolderKanban/>{workspaces.find(workspace => workspace.id === item.workspaceId)?.title || t('Робочий простір', 'Werkruimte')}</small>}</div><div className='cloud-item-actions'><button onClick={() => onOpen(item)}>{t('Відкрити', 'Openen')}</button>{onStatus && <StatusSelect t={t} item={item} onStatus={onStatus}/>}</div></article>)}</section>;
}

function ItemIcon({ item }: { item: CloudItem }) { return <span className={`cloud-item-icon kind-${item.kind}`}>{item.kind === 'file' ? <File/> : item.kind === 'link' ? <Link2/> : <FileText/>}</span>; }
function ItemMeta({ t, item }: { t: (uk: string, nl: string) => string; item: CloudItem }) { return <div className='cloud-item-meta'><span>{new Date(item.updatedAt).toLocaleDateString()}</span>{item.tags.slice(0, 3).map(tag => <span key={tag}>#{tag}</span>)}<span>{item.status === 'captured' ? t('Збережено', 'Opgeslagen') : item.status === 'waiting_review' ? t('Очікує перегляду', 'Wacht op controle') : item.status === 'in_progress' ? t('В роботі', 'In uitvoering') : t('Завершено', 'Afgerond')}</span></div>; }
function StatusSelect({ t, item, onStatus }: { t: (uk: string, nl: string) => string; item: CloudItem; onStatus: (id: string, status: CloudItem['status']) => void }) { return <label className='cloud-status-select'><span className='sr-only'>{t('Статус', 'Status')}</span><select value={item.status} onChange={event => onStatus(item.id, event.target.value as CloudItem['status'])}>{statusOrder.map(status => <option key={status} value={status}>{status === 'captured' ? t('Збережено', 'Opgeslagen') : status === 'waiting_review' ? t('Очікує перегляду', 'Wacht op controle') : status === 'in_progress' ? t('В роботі', 'In uitvoering') : t('Завершено', 'Afgerond')}</option>)}</select></label>; }

function WorkspaceDialog({ t, error, title, setTitle, description, setDescription, template, setTemplate, busy, onClose, onCreate }: { t: (uk: string, nl: string) => string; error: string; title: string; setTitle: (value: string) => void; description: string; setDescription: (value: string) => void; template: Workspace['template']; setTemplate: (value: Workspace['template']) => void; busy: boolean; onClose: () => void; onCreate: () => void }) {
  return <div className='cloud-dialog-backdrop' role='presentation' onMouseDown={onClose}><section className='cloud-workspace-dialog' role='dialog' aria-modal='true' aria-labelledby='cloud-workspace-dialog-title' onMouseDown={event => event.stopPropagation()}><header><div><span>{t('Project Starter', 'Project Starter')}</span><h2 id='cloud-workspace-dialog-title'>{t('Новий робочий простір', 'Nieuwe werkruimte')}</h2></div><button onClick={onClose} aria-label={t('Закрити', 'Sluiten')}><X/></button></header><label><span>{t('Проста назва', 'Eenvoudige naam')}</span><input autoFocus value={title} onChange={event => setTitle(event.target.value)} placeholder={t('Наприклад: Податки 2026', 'Bijvoorbeeld: Belastingen 2026')} aria-invalid={Boolean(error)} aria-describedby={error?'cloud-workspace-error':undefined}/></label>{error&&<p id='cloud-workspace-error' className='cloud-context-error' role='alert'>{error}</p>}<label><span>{t('Короткий контекст — необов’язково', 'Korte context — optioneel')}</span><textarea rows={3} value={description} onChange={event => setDescription(event.target.value)}/></label><fieldset><legend>{t('Шаблон базової структури', 'Sjabloon voor basisstructuur')}</legend>{([{ id: 'project', uk: 'Проєкт', nl: 'Project' }, { id: 'documentation', uk: 'Документація', nl: 'Documentatie' }, { id: 'meeting', uk: 'Зустріч', nl: 'Vergadering' }, { id: 'personal', uk: 'Особисте', nl: 'Persoonlijk' }] as const).map(option => <label key={option.id} className={template === option.id ? 'active' : ''}><input type='radio' name='cloud-template' checked={template === option.id} onChange={() => setTemplate(option.id)}/><FolderKanban/><span>{t(option.uk, option.nl)}</span></label>)}</fieldset><footer><button onClick={onClose}>{t('Не зараз', 'Niet nu')}</button><button className='cloud-primary' disabled={busy} onClick={onCreate}>{busy ? <LoaderCircle className='spin'/> : <Plus/>}{t('Створити простір', 'Werkruimte maken')}</button></footer></section></div>;
}
