import {leesCacheAccount} from './lees-cache';
import {werkstaatVanServer} from './platform/werkstaat-opslag';
import {WerkruimteFoutGrens} from './platform/WerkruimteFoutGrens';
import {lazy,Suspense,useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {doorverwijzing,paginaVerborgen,useFotoVlaggen} from './foto/foto-vlaggen';
import {canonicalNavigationUrl as fotoNavUrl} from './canoniek-navigatie';
import {beheerWeigering,deelWeigering,fotoLinkWeigering,foutNaarTekst} from './weigeringen';
import {api,image as appImage} from './platform/client';
import {uitnodigingsLink,type DelenPost} from './delen/gebruikDelen'; // IDENTITEIT-014
import {LINK_GEMAAKT,PER_ADRES_GELUKT} from './delen/delen-logica'; // IDENTITEIT-014 (herstel): dezelfde eerlijke teksten als in de hub
import {type DeelWerkruimte} from '../shared/werkruimte-rechten';
import {setAccountClaim} from './account-claim';
import {ArchiveRestore,ArrowLeft,ChevronRight,Handshake,KeyRound,LockKeyhole,Mail,Plus,ShieldCheck,Wifi} from 'lucide-react';
import {useVlag,useVlagStaat,vlagNu,vlaggenVernieuwen} from './functievlag-lezen';
import './verenigd-dienst-inhoud.css';
import type {SettingsShareInput,SettingsWidgetInput} from './InstellingencentrumWeergave';
// PERF-001 (09.11.2026): GitHub- en API-weergave lui geladen — samen ~150 KB die vroeger in de startbundel van ELK subdomein zaten.
const GitHubServiceView=lazy(()=>import('./GitHubWeergave'));
const ApiServiceView=lazy(()=>import('./ApiPlatformWeergave'));
import type {IdentityRequest,IdentityState,IdentityUser,IdentityWorkspace} from './IdentiteitBeheerWeergave';
import type {SecuritySession} from './BeveiligingSessiesPaneel';
const AfstemmingWissel=lazy(()=>import('./AfstemmingWissel')); /* vlag afstemming-vnext (UI-014) kiest oud/nieuw; PERF-001: lui, alleen op api.* nodig */
import {useThemaPresentatie} from './thema/gebruikThema';
import {applyDocumentPresentationTheme,cachedRouteView,clearCachedAvatar,clearRouteView,migrateLegacyPresentationStorage,readSharedPreferences,rememberAvatarUrl,rememberRouteView,themePreferenceFromValue,watchSharedPreferences,weergaveRuimteNu,writeSharedPreferences,zetWeergaveAccount,type CachedRouteView,type ThemePreference} from './gedeelde-voorkeuren';
import {chooseExplicitLanguage,persistBrowserLanguage,resolveAccountLanguage,resolveInitialLanguage} from './taal-controller';
import {canonicalNavigationUrl,defaults,normalizeCurrentRoute,railNavigationUrl,rememberedTabForService,routeOnbekend,serviceFromLocation,tabFromLocation,writeLocalTab,type ServiceId,type TargetService} from './canoniek-navigatie';
import NietGevonden from './NietGevonden';
import {retainEqual} from './stabiel-toestand';
import {cacheAccountKey,clearDomainViewCache,clearViewAccounts,forgetViewAccount,forgetViewAccountEverywhere,readCachedViewModel,rememberViewAccountEverywhere,viewAccountForService,type DomainViewAddress} from './domein-weergave-cache';
import {useStableViewModel} from './gebruikStabielWeergaveModel';
import {clearEcosystemDeviceSessionHint,ecosystemSessionHint,ecosystemSessionLikely,ecosystemTabContext,ecosystemTabMenu,prepareEcosystemSidebarNavigation,setEcosystemSessionLikely,setEcosystemTabMenu} from './tab-context';
import {consumeSessionHandoff} from './sessie-overdracht';
import {huidigeModus,useWeergave} from './weergave/weergave-opslag';
import {zichtbaar} from '../shared/weergave';
import CanonicalAccountMenu,{rememberedAccountStatus,rememberedAccountStatusLabel,type AccountMenuSnapshot,type RememberedAccount} from './CanoniekAccountMenu';
const MailTopProfielEnKanalenHub = lazy(() => import('./mail/MailTopProfielEnKanalenHub'));
import { MAIL_NAVIGEER_TAB_EVENT } from './platform/navigatie-gebeurtenissen';
import {forgetAccountPreviewHistory} from './account-voorbeeld-geschiedenis';
import StableAvatar from './StabielAvatar';
import {useSessieGebruiker} from './tech/sessie-gebruiker';
import {TechBundelGrens,lazyTech} from './tech/tech-bundel';
import {techActief,techRuimteBijLaden,techVernieuwen,useTech} from './tech/tech-opslag';
import {ruimtesVernieuwen} from './tech/ruimtes/ruimtes-opslag';
import TechPoort from './tech/TechPoort';
import {accountRechten,dienstToegestaan} from './account-rechten';
import CanonicalChrome,{SignedOutCenter,type ShellTheme} from './CanoniekOmlijsting';
import type {CanonicalServerNotification} from './canoniek-meldingen';
import {isBeheerPagina} from '../shared/beheer-paginas';
import {MENU_CATALOG,accountMenuIds,isSiteBeheer,menuPreferencesForRole,menuPreferencesFromPresentation,menuVoorOppervlak,normalizeMenuPreferences,type MenuItemId,type MenuPreferenceItem} from './menu-voorkeuren';
import ProductEmptyState from './ProductLegeToestand';
const MailSidebarNavigation=lazy(()=>import('./MailZijbalkNavigatie'));
const MailComposeFloat=lazy(()=>import('./MailOpstelZwevend'));
import {zijbalkVanServer} from './zijbalk-voorkeuren';
import {weergaveVanServer} from './weergave-uiterlijk';
import {leesGedeeldKoppelingUitPadOfZoek} from '../shared/cloud-vnext-model';
import {MENU_PAGINAS} from '../shared/menu-model';
import {serviceTabLabel} from './dienst-tab-labels';
import {idForTab,tabSlug} from './canoniek-dienst';

const Klantrelatiebeheer=lazy(()=>import('./klantrelatiebeheer/Klantrelatiebeheer'));
const AIServiceView=lazy(()=>import('./AIDienstWeergave'));
const CloudFunctionalView=lazy(()=>import('./cloud-vnext/CloudPagina')); /* OPRUIM-001: altijd Cloud vNext */
const CloudGedeeldWeergave=lazy(()=>import('./cloud-vnext/GedeeldWeergave'));
const AdminConsoleView=lazyTech(()=>import('./BeheerConsoleWeergave'));
const SmartHomeView=lazy(()=>import('./DomoticaWeergave'));
const IdentityAdminView=lazy(()=>import('./IdentiteitBeheerWeergave'));
const McpServiceView=lazy(()=>import('./McpDienstWeergave'));
const MailFunctionalView=lazy(()=>import('./MailFunctioneelWeergave'));
const SettingsCenterView=lazy(()=>import('./InstellingencentrumWeergave'));
const SocialOverzicht=lazy(()=>import('./sociaal/SociaalOverzicht'));
const EigenDomeinenDns=lazy(()=>import('./domeinen/EigenDomeinenDns')); /* DOMEIN-001 4.9: lui, alleen met de vlag eigen-domeinen-v1 */
const VerbindenFamiliePagina=lazy(()=>import('./verbinden/VerbindenFamiliePagina')); /* CONNECT-001: lui, alleen met de vlag connect-familie-v1 */

// Het blok van de dienst die nu open is alvast ophalen, parallel aan de eerste weergave (anders volgt het pas na de hoofdbundel).
// Alleen voor een bekende sessie; anoniem toont alleen het aanmeldscherm; en vlaggestuurde pagina's nooit blind als legacy voorladen.
const preloadCurrentView=()=>{
  try{
    if((window as unknown as {__TSV_PRESENTATION__?:{session?:string}}).__TSV_PRESENTATION__?.session!=='known')return;
    const s=serviceFromLocation();
    if(s==='mail'){void import('./MailFunctioneelWeergave');void import('./MailZijbalkNavigatie');void import('./MailOpstelZwevend')}
    else if(s==='identity')void import('./InstellingencentrumWeergave');
    else if(s==='ai')void import('./AIDienstWeergave');
    else if(s==='cloud'){
      void import('./cloud-vnext/CloudPagina');
    }
    else if(s==='huis'){
      void import('./huis/HuisPagina');
    }
    else if(s==='connect'&&vlagNu('connect-familie-v1',false)){
      void import('./verbinden/VerbindenFamiliePagina');
    }
    else if(s==='api'&&tabFromLocation('api')==='reconciliation'){
      void import('./afstemming-vnext/AfstemmingPagina');
    }
    else if(s==='mcp')void import('./McpDienstWeergave');
  }catch{/* voorladen is optioneel */}
};
preloadCurrentView();

import {redirectStartReason,startPrimaryRedirectLogin} from './aanmeld-omleiding';
import {aanmeldPauzeBericht,aanmeldStartFoutTekst,leesAanmeldPauze,leesActieveAanmeldPauze,wisAanmeldPauze,zetAanmeldPauze} from './aanmeld-pauze';
import {releaseBootShell} from './opstart-schil';
import {CANONICAL_AUTH_CHANGE,broadcastCanonicalAuthChange,listenCanonicalAuthChanges} from './canoniek-gebeurtenissen';
const heeftLokaleMailCacheSporen=()=>{try{for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i)||'';if(k.startsWith('tsv-mail-cache-')||k.startsWith('tsv:mail-'))return true}}catch{}return false};
const invalidateMailAccountsSwrCache=()=>{if(serviceFromLocation()==='mail'||heeftLokaleMailCacheSporen())void import('./mail-aanbieder-toestand').then(m=>m.invalidateMailAccountsSwrCache())};
const setMailPrivateCacheRemembered=async(ownerUserId:string,remembered:boolean)=>{if(serviceFromLocation()==='mail'||heeftLokaleMailCacheSporen())await(await import('./mail-bijlage-cache')).setMailPrivateCacheRemembered(ownerUserId,remembered)};
const endMailPrivateCacheSession=async(ownerUserId:string)=>(await import('./mail-bijlage-cache')).endMailPrivateCacheSession(ownerUserId);
const forgetMailPrivateCacheOwner=async(ownerUserId:string)=>(await import('./mail-bijlage-cache')).forgetMailPrivateCacheOwner(ownerUserId);
const clearAllMailPrivateCaches=async()=>(await import('./mail-bijlage-cache')).clearAllMailPrivateCaches();
import {leesAanmeldenOnthouden,leesOnthoudenVanafVolgende,zetAanmeldenOnthouden} from './aanmelden-onthouden';
import {haalMeldingNaHerladen} from './platform/melding-na-herladen'; // IDENTITEIT-015
import {isPoortWeigering} from './geheim/tweede-factor-poort-brug'; // IDENTITEIT-015 (aanmelden-sleutels): ворота — не помилка завантаження

type Lang='uk'|'nl';
type Theme=ThemePreference;
type Tab={id:string;label:string;count?:number};
type Workspace={id:string;name:string;shared?:boolean;workspaceRole?:string};
type LocalMessage={uk:string;nl:string};
type OwnerSecurityItem={
  id:string;kind:'session'|'tab'|'grant';service:string;fingerprint:string;createdAt:number;lastSeenAt:number;expiresAt:number;
  ip?:string;userAgent?:string;deviceLabel?:string;browser?:string;browserVersion?:string;os?:string;osVersion?:string;deviceType?:string;
  approximateLocation?:{city?:string;region?:string;country?:string};authMethod?:string;current?:boolean;onthoudTot?:number;
  tech?:{activatie:string;modus:'tijd'|'tot-uitloggen'|'tot-verlaten';begin:number;eind:number;reden:string}|null;
};
type UnifiedViewKind='signed-out'|'ai-empty'|'mail-empty'|'cloud-empty'|'github-empty'|'crm'|'huis'|'connect'|'mcp'|'api-empty'|'admin'|'identity';
type UnifiedBootstrapViewModel={
  state:IdentityState;user:IdentityUser|null;sessionStartedAt:number;menu:MenuPreferenceItem[];language?:Lang;
  workspaces:Workspace[];activeWorkspaces:IdentityWorkspace[];archivedWorkspaces:IdentityWorkspace[];deelWerkruimtes:DeelWerkruimte[];
  notifications:number;notificationItems:CanonicalServerNotification[];knownAccounts:RememberedAccount[];viewKind:UnifiedViewKind;rememberedBrowser:boolean;
  connectFamilieIngeschakeld?:boolean;
};
type IdentityParticipantsViewModel={requests:IdentityRequest[];users:IdentityUser[]};
type IdentitySessionsViewModel={sessions:SecuritySession[]};

const stateForUser=(user:IdentityUser|null):IdentityState=>
  !user?'signed_out':user.status==='new'?'new':user.status==='pending'?'pending':user.status==='blocked'?'blocked':user.status==='deleted'?'recoverable':'authorized';

const viewKindFor=(service:ServiceId,state:IdentityState):UnifiedViewKind=>
  state==='signed_out'?'signed-out':service==='ai'?'ai-empty':service==='mail'?'mail-empty':service==='cloud'?'cloud-empty':service==='github'?'github-empty':service==='crm'?'crm':service==='huis'?'huis':service==='connect'?'connect':service==='mcp'?'mcp':service==='api'?'api-empty':service==='admin'?'admin':'identity';

const normalizeUnifiedViewModel=(data:Record<string,unknown>,service:ServiceId,knownAccounts:RememberedAccount[]=[]):UnifiedBootstrapViewModel=>{
  const user=(data.user||null)as IdentityUser|null;
  const effective=(data.activeTabSession||data.session||{})as{createdAt?:number;authenticatedAt?:number};
  const ui=(data.uiPreferences||{})as{menu?:unknown;language?:Lang};
  const policy=(data.sessionPolicy||{})as{rememberedBrowser?:boolean};
  const approved=user?.status==='approved';
  const state=stateForUser(user);
  leesCacheAccount(approved?String((user as {id?:unknown}).id||''):'');
  zijbalkVanServer((ui as {sidebar?:unknown}).sidebar,approved?{service,scope:String((user as {id?:unknown})?.id||'')}:null);
  weergaveVanServer((ui as {weergave?:unknown}).weergave,approved?{service,scope:String((user as {id?:unknown})?.id||'')}:null);
  werkstaatVanServer((ui as {werkstaat?:unknown}).werkstaat,approved?{service,scope:String((user as {id?:unknown})?.id||'')}:null);
  return{
    state,
    user,
    sessionStartedAt:Number(effective.authenticatedAt||effective.createdAt||0),
    menu:menuPreferencesForRole(normalizeMenuPreferences(approved?ui.menu:null),user?.role),
    language:ui.language,
    workspaces:approved?(data.workspaces||[])as Workspace[]:[],
    activeWorkspaces:approved?(data.activeWorkspaces||[])as IdentityWorkspace[]:[],
    archivedWorkspaces:approved?(data.archivedWorkspaces||[])as IdentityWorkspace[]:[],
    deelWerkruimtes:approved?(data.deelWerkruimtes||[])as DeelWerkruimte[]:[],
    notifications:approved?Number(data.notifications||0):0,
    notificationItems:approved?(data.notificationItems||[])as CanonicalServerNotification[]:[],
    knownAccounts,
    viewKind:viewKindFor(service,state),
    rememberedBrowser:Boolean(policy.rememberedBrowser),
    connectFamilieIngeschakeld:Boolean(data.connectFamilieIngeschakeld),
  };
};

const loadLang=():Lang=>resolveInitialLanguage();
const loadTheme=():Theme=>{migrateLegacyPresentationStorage();return themePreferenceFromValue(readSharedPreferences().theme,'device')};
const tabContext=ecosystemTabContext;
const statusOf=(caught:unknown)=>Number((caught as{response?:{status?:number};status?:number})?.response?.status||(caught as{status?:number})?.status||0);
const transientMailOwnerId=(accountKey:string)=>{
  if(typeof window==='undefined'||accountKey==='anon')return'';
  try{
    const prefix='tsv:mail-ui-context-v3:';
    for(let index=0;index<sessionStorage.length;index+=1){
      const key=sessionStorage.key(index)||'';
      if(!key.startsWith(prefix))continue;
      const id=key.slice(prefix.length);
      if(id&&cacheAccountKey(id)===accountKey)return id;
    }
  }catch{}
  return'';
};

export default function UnifiedServiceApp({active=true}:{active?:boolean}){
  const initial=serviceFromLocation();
  const initialTab=tabFromLocation(initial);
  const initialLang=loadLang();
  const initialSessionHint=ecosystemSessionHint();
  const initialCached=initialSessionHint!=='out'?readCachedViewModel<UnifiedBootstrapViewModel>({accountKey:viewAccountForService(initial),service:initial,path:`/${initialTab}`,locale:initialLang})?.model||null:null;
  const[lang,setLang]=useState<Lang>(initialLang);
  const[theme,setTheme]=useState<Theme>(loadTheme);
  const[deviceDark,setDeviceDark]=useState(()=>matchMedia('(prefers-color-scheme: dark)').matches);
  const[mailFocus,setMailFocus]=useState(false);
  const[mailHomeSignal,setMailHomeSignal]=useState(0);
  const[cloudFocus,setCloudFocus]=useState(false);
  const[service,setService]=useState<ServiceId>(initial);
  const[tab,setTab]=useState(initialTab);
  const[state,setState]=useState<IdentityState>(()=>initialCached?.state??(initialSessionHint==='out'?'signed_out':'checking'));
  const[user,setUser]=useState<IdentityUser|null>(()=>initialCached?.user||null);
  const[sessionStartedAt,setSessionStartedAt]=useState(()=>initialCached?.sessionStartedAt||Date.now());
  const[menuPreferences,setMenuPreferences]=useState<MenuPreferenceItem[]>(()=>initialCached?.menu?.length?initialCached.menu:initialSessionHint==='out'?normalizeMenuPreferences(null):menuPreferencesFromPresentation(ecosystemTabMenu()));
  const tech=useTech();
  /* F5: technisch blijven tot de eerste status er is (tech-opslag → techRuimteBijLaden) */
  const techRuimte=techRuimteBijLaden(tech,weergaveRuimteNu(),state!=='authorized'&&state!=='checking');
  const { aan: klantVlag, klaar: klantVlagKlaar }=useVlagStaat('klantrelatiebeheer-v1',false);
  const { aan: connectVlag, klaar: connectVlagKlaar }=useVlagStaat('connect-familie-v1',false);
  const[connectFamilieIngeschakeld,setConnectFamilieIngeschakeld]=useState(()=>Boolean(initialCached?.connectFamilieIngeschakeld));
  const socialVlag=useVlag('social-overzicht-v1',false);
  const domeinVlag=useVlag('eigen-domeinen-v1',false);/* DOMEIN-001 4.9: tabblad «Власні домени» alleen met de vlag */
  const[knownAccounts,setKnownAccounts]=useState<RememberedAccount[]>(()=>initialCached?.knownAccounts||[]);
  const[sessionLikely,setSessionLikely]=useState(()=>Boolean(initialCached?.user)||ecosystemSessionLikely());
  const[workspaces,setWorkspaces]=useState<Workspace[]>(()=>initialCached?.workspaces||[]);
  const[activeWorkspaces,setActiveWorkspaces]=useState<IdentityWorkspace[]>(()=>initialCached?.activeWorkspaces||[]);
  const[archivedWorkspaces,setArchivedWorkspaces]=useState<IdentityWorkspace[]>(()=>initialCached?.archivedWorkspaces||[]);
  const[deelWerkruimtes,setDeelWerkruimtes]=useState<DeelWerkruimte[]>(()=>initialCached?.deelWerkruimtes||[]);
  const[notifications,setNotifications]=useState(()=>initialCached?.notifications||0);
  const[notificationItems,setNotificationItems]=useState<CanonicalServerNotification[]>(()=>initialCached?.notificationItems||[]);
  const[requests,setRequests]=useState<IdentityRequest[]>([]);
  const[users,setUsers]=useState<IdentityUser[]>([]);
  const[securitySessions,setSecuritySessions]=useState<SecuritySession[]>([]);
  const[securityLoading,setSecurityLoading]=useState(false);
  const[busy,setBusy]=useState(false);
  const[message,setMessage]=useState<LocalMessage|null>(null);
  const[,setChooserOpen]=useState(false);
  const[accountOpenRequest,setAccountOpenRequest]=useState(0);
  const[accountCloseRequest,setAccountCloseRequest]=useState(0);
  useEffect(()=>{if(accountOpenRequest<=0)return;const id=window.setTimeout(()=>setAccountOpenRequest(0),0);return()=>window.clearTimeout(id)},[accountOpenRequest]);
  const[authActive,setAuthActive]=useState(false);
  const[rememberBrowser,setRememberBrowser]=useState(leesAanmeldenOnthouden);
  const[sessionRemembered,setSessionRemembered]=useState(leesAanmeldenOnthouden);
  const loginStartInFlight=useRef(false);
  const hasBootstrapped=useRef(false);
  const laatsteSync=useRef(0);
  const sourceOrigin=location.origin;
  const tr=(uk:string,nl:string)=>lang==='uk'?uk:nl;
  const say=(uk:string,nl:string)=>setMessage({uk,nl});
  /* IDENTITEIT-015 (рецензія delen): підсумок «Вийти з простору» переживає перезавантаження сторінки */
  useEffect(()=>{if(state!=='authorized')return;const m=haalMeldingNaHerladen();if(m)setMessage({uk:m[0],nl:m[1]})},[state]);
  const clearSessionHint=()=>{setEcosystemSessionLikely(false);setSessionLikely(false)};
  /* De keuze van het vinkje wordt bewaard op het APPARAAT (src/aanmelden-onthouden.ts), niet in dit tabblad. */
  const kiesOnthouden=(waarde:boolean)=>{setRememberBrowser(zetAanmeldenOnthouden(waarde))};
  const[gateFotoFout,setGateFotoFout]=useState('');
  const[connectAanvaardCode,setConnectAanvaardCode]=useState(()=>{
    try{return new URLSearchParams(location.search).get('uitnodiging')||''}catch{return''}
  });
  const[connectAanvaardBezig,setConnectAanvaardBezig]=useState(false);
  const huidigUserIdRef=useRef<string|null>(user?.id??null);
  huidigUserIdRef.current=user?.id??null;
  const stateRef=useRef<IdentityState>(state);
  stateRef.current=state;
  const serviceRef=useRef<ServiceId>(service);
  serviceRef.current=service;

  const applyViewModel=(model:UnifiedBootstrapViewModel)=>{
    const nextUser=model.user;
    /* IDENTITEIT-013: явне локальне «не зберігати» має перевагу — сервер може лише вимкнути збереження, але не ввімкнути його знову */
    const remembered=model.rememberedBrowser!==false&&leesAanmeldenOnthouden();
    if(nextUser){
      setSessionRemembered(remembered);
      /* IDENTITEIT-015: «діятиме з наступного входу» не скидаємо, доки вхід ще не запам'ятовано; після входу із запам'ятовуванням це звичайне «увімкнено» */
      if(model.rememberedBrowser===true&&leesOnthoudenVanafVolgende())zetAanmeldenOnthouden(true);
      setRememberBrowser(model.rememberedBrowser===false?(leesOnthoudenVanafVolgende()||zetAanmeldenOnthouden(false)):remembered);
      void setMailPrivateCacheRemembered(nextUser.id,remembered);
    }
    if(nextUser?.picture)rememberAvatarUrl(nextUser.picture);
    else if(nextUser)clearCachedAvatar();
    setEcosystemSessionLikely(Boolean(nextUser));
    setSessionLikely(Boolean(nextUser));
    setUser(current=>retainEqual(current,nextUser));
    setSessionStartedAt(current=>model.sessionStartedAt||current);
    setMenuPreferences(current=>retainEqual(current,model.menu));
    if(nextUser)setLang(resolveAccountLanguage(lang,model.language));
    setWorkspaces(current=>retainEqual(current,model.workspaces));
    setActiveWorkspaces(current=>retainEqual(current,model.activeWorkspaces));
    setArchivedWorkspaces(current=>retainEqual(current,model.archivedWorkspaces));
    setDeelWerkruimtes(current=>retainEqual(current,model.deelWerkruimtes||[]));
    setNotifications(model.notifications);
    setNotificationItems(current=>retainEqual(current,model.notificationItems));
    setKnownAccounts(current=>retainEqual(current,model.knownAccounts));
    setConnectFamilieIngeschakeld(Boolean(model.connectFamilieIngeschakeld));
    setState(model.state);
  };

  const stableView=useStableViewModel<UnifiedBootstrapViewModel>(applyViewModel);
  const stableParticipants=useStableViewModel<IdentityParticipantsViewModel>(model=>{setRequests(current=>retainEqual(current,model.requests));setUsers(current=>retainEqual(current,model.users))});
  const stableSecurity=useStableViewModel<IdentitySessionsViewModel>(model=>setSecuritySessions(current=>retainEqual(current,model.sessions)));
  const viewAddress=(accountKey=viewAccountForService(service),serviceValue=service,tabValue=tab,locale=lang):DomainViewAddress=>({accountKey,service:serviceValue,path:`/${tabValue}`,locale});
  const identityDataAddress=(kind:'participants'|'sessions',accountKey=user?.id||viewAccountForService('identity')):DomainViewAddress=>({accountKey,service:'identity',path:`/${kind}-data`,locale:lang});
  const applyStable=(data:Record<string,unknown>,force=false,accounts=knownAccounts)=>{
    const model=normalizeUnifiedViewModel(data,service,accounts);
    const accountKey=model.user?rememberViewAccountEverywhere(model.user.id):(forgetViewAccount(service),'anon');
    zetWeergaveAccount(accountKey);
    return stableView.commit(viewAddress(accountKey),model,force);
  };
  const clearUnifiedCache=(all=false,keepActive=false)=>{
    const account=user?.id||viewAccountForService(service);
    if(all){clearViewAccounts();clearDomainViewCache()}
    else{forgetViewAccountEverywhere(account);if(account!=='anon')clearDomainViewCache(account)}
    if(!keepActive)zetWeergaveAccount('anon');
    stableView.reset();
    stableParticipants.reset();
    stableSecurity.reset();
  };

  useEffect(()=>{setAccountClaim(user?.id??null,sessionStartedAt)},[user?.id,sessionStartedAt]);
  /* KLUIS-APPARAAT-001: bij het openen van een dienst meteen kijken of de gegevenssleutel dicht is (na afmelden of een serverupdate) — stil open op een bekend apparaat, anders de kaart met één knop op deze pagina (src/platform/kluis-poort.tsx) */
  useEffect(()=>{
    if(state!=='authorized'||!user?.id)return;
    const t=window.setTimeout(()=>{void import('./platform/kluis-poort').then(m=>m.kluisVoorbereiden({service,tabContext:tabContext(),sourceOrigin})).catch(()=>undefined)},300);
    return()=>window.clearTimeout(t);
  },[state,user?.id,service]); /* accountclaim voor de browserextensie (0.4) */

  const resolvedTheme:ShellTheme=useThemaPresentatie(theme,deviceDark,!(state==='signed_out'||(state==='authorized'&&user&&user.role!=='owner'&&!user.entitlements?.includes('plum-theme'))));
  useEffect(()=>{
    const syncRoute=()=>{loginStartInFlight.current=false;setAuthActive(false);const nextService=serviceFromLocation();setService(nextService);setTab(tabFromLocation(nextService))};
    window.addEventListener('pageshow',syncRoute);
    window.addEventListener('popstate',syncRoute);
    return()=>{window.removeEventListener('pageshow',syncRoute);window.removeEventListener('popstate',syncRoute)};
  },[]);
  useEffect(()=>{persistBrowserLanguage(lang)},[lang]);
  useEffect(()=>{
    const media=matchMedia('(prefers-color-scheme: dark)'),update=()=>setDeviceDark(media.matches);
    update();
    media.addEventListener?.('change',update);
    return()=>media.removeEventListener?.('change',update);
  },[]);
  useLayoutEffect(()=>{applyDocumentPresentationTheme(resolvedTheme)},[resolvedTheme]);
  /* Alleen schrijven als het echt anders is: «niets gekozen» blijft niets gekozen (technisch profiel houdt zijn eigen standaard, punt 4). */
  useEffect(()=>{if(themePreferenceFromValue(readSharedPreferences().theme,'device')!==theme)writeSharedPreferences({theme})},[theme]);
  useEffect(()=>watchSharedPreferences(value=>{
    const next=themePreferenceFromValue(value.theme,theme);
    if(next!==theme)setTheme(next);
    const verwacht=value.accountKeyByService?.[serviceRef.current]||'anon';
    const huidig=huidigUserIdRef.current?cacheAccountKey(huidigUserIdRef.current):'anon';
    if((stateRef.current==='authorized'||stateRef.current==='signed_out')&&verwacht!==huidig&&Date.now()-laatsteSync.current>1500){
      laatsteSync.current=Date.now();
      void bootstrap(true);
      void techVernieuwen();
      void ruimtesVernieuwen();
    }
  }),[theme]);
  useEffect(()=>{if(theme.startsWith('plum-')&&((state==='authorized'&&user?.role!=='owner'&&!user?.entitlements?.includes('plum-theme'))||state==='signed_out'))setTheme('light')},[theme,state,user?.id,user?.role,user?.entitlements]);
  useEffect(()=>{if(active)normalizeCurrentRoute(service,tab,lang)},[service,tab,lang,active]);
  useEffect(()=>{
    if(service!=='mail')return;
    const onNav=(e:Event)=>{
      const doel=String((e as CustomEvent<{tab?:string}>).detail?.tab||'').trim();
      if(!doel||doel===tab)return;
      setTab(doel);
      writeLocalTab('mail',doel,lang);
    };
    window.addEventListener(MAIL_NAVIGEER_TAB_EVENT,onNav);
    return()=>window.removeEventListener(MAIL_NAVIGEER_TAB_EVENT,onNav);
  },[service,tab,lang]);
  useEffect(()=>{if(state==='authorized')setEcosystemTabMenu(accountMenuIds(menuPreferences));else if(state==='signed_out')setEcosystemTabMenu(['hub','ai','mail','cloud','github','huis','mcp'])},[menuPreferences,state]);
  useLayoutEffect(()=>{if(ecosystemSessionHint()!=='out')stableView.hydrate(viewAddress())},[service,tab,lang]);
  useEffect(()=>{
    if(state==='checking')return;
    stableView.remember(viewAddress(user?.id||'anon'),{state,user,sessionStartedAt,menu:menuPreferences,language:lang,workspaces,activeWorkspaces,archivedWorkspaces,deelWerkruimtes,notifications,notificationItems,knownAccounts,viewKind:viewKindFor(service,state),rememberedBrowser:sessionRemembered,connectFamilieIngeschakeld});
  },[state,user,sessionStartedAt,menuPreferences,lang,workspaces,activeWorkspaces,archivedWorkspaces,deelWerkruimtes,notifications,notificationItems,knownAccounts,service,tab,connectFamilieIngeschakeld]);
  useLayoutEffect(()=>{if(active)releaseBootShell()},[active]);
  useEffect(()=>{
    if(!active||state==='checking'||routeOnbekend())return;
    const dienstTitels:Record<ServiceId,[string,string]>={
      ai:['ШІ — Мій простір','AI — Mijn Ruimte'],
      mail:['Пошта — Мій простір','E-mail — Mijn Ruimte'],
      cloud:['Хмарне сховище — Мій простір','Cloudopslag — Mijn Ruimte'],
      github:['GitHub — Мій простір','GitHub — Mijn Ruimte'],
      crm:['Клієнтські взаємини — Мій простір','Klantrelatiebeheer — Mijn Ruimte'],
      huis:['Розумний будинок — Мій простір','Slim huis — Mijn Ruimte'],
      connect:['Родинний зв’язок — Мій простір','Gezinsverbinding — Mijn Ruimte'],
      mcp:['Міст ШІ — Мій простір','Brug AI — Mijn Ruimte'],
      identity:['Налаштування — Мій простір','Instellingen — Mijn Ruimte'],
      api:['Програмні інтеграції — Мій простір','API en integraties — Mijn Ruimte'],
      admin:['Адміністрування — Мій простір','Beheer — Mijn Ruimte'],
    };
    const aanmeld=service==='identity'&&state==='signed_out'&&(location.pathname||'/')==='/';
    const paar=aanmeld?['Вхід — Мій простір','Aanmelden — Mijn Ruimte']:dienstTitels[service];
    const basis=lang==='nl'?paar[1]:paar[0];
    const techAan=document.documentElement.dataset.tech==='aan';
    const wens=(techAan?(lang==='nl'?'[TECH] ':'[ТЕХ] '):'')+basis;
    if(document.title!==wens)document.title=wens;
  },[active,service,state,lang]);

  const names:Record<ServiceId,string>={
    ai:tr('ШІ для вас','AI voor u'),
    mail:tr('Пошта','E-mail'),
    cloud:tr('Хмарне сховище','Cloudopslag'),
    github:tr('GitHub та код','GitHub en code'),
    crm:tr('Клієнтські взаємини','Klantrelatiebeheer'),
    huis:tr('Розумний будинок','Slim huis'),
    connect:tr('Родинний зв’язок','Gezinsverbinding'),
    mcp:tr('Міст ШІ → сайт','Brug AI → site'),
    identity:tr('Налаштування','Instellingen'),
    api:tr('Програмні інтеграції','API en integraties'),
    admin:tr('Адміністрування','Beheer'),
  };
  const weergave=useWeergave();
  const fotoVlaggen=useFotoVlaggen();
  const tabs=useMemo<Tab[]>(()=>{
    const catalog:Record<ServiceId,Tab[]>={
      ai:[{id:'workspace',label:serviceTabLabel('workspace',lang,'ai')},{id:'agents',label:serviceTabLabel('agents',lang,'ai')},{id:'runs',label:serviceTabLabel('runs',lang,'ai')},{id:'workflows',label:serviceTabLabel('workflows',lang,'ai')},{id:'verbindingen',label:serviceTabLabel('verbindingen',lang,'ai')}],
      mail:[{id:'mailboxes',label:serviceTabLabel('mailboxes',lang,'mail')},{id:'inbox',label:serviceTabLabel('inbox',lang,'mail')},{id:'unread',label:serviceTabLabel('unread',lang,'mail')},{id:'starred',label:serviceTabLabel('starred',lang,'mail')},{id:'snoozed',label:serviceTabLabel('snoozed',lang,'mail')},{id:'scheduled',label:serviceTabLabel('scheduled',lang,'mail')},{id:'sent',label:serviceTabLabel('sent',lang,'mail')},{id:'drafts',label:serviceTabLabel('drafts',lang,'mail')},{id:'all',label:serviceTabLabel('all',lang,'mail')},{id:'important',label:serviceTabLabel('important',lang,'mail')},{id:'spam',label:serviceTabLabel('spam',lang,'mail')},{id:'trash',label:serviceTabLabel('trash',lang,'mail')},{id:'subscriptions',label:serviceTabLabel('subscriptions',lang,'mail')},{id:'archive',label:serviceTabLabel('archive',lang,'mail')},{id:'labels',label:serviceTabLabel('labels',lang,'mail')},{id:'accounts',label:serviceTabLabel('accounts',lang,'mail')},{id:'contacts',label:serviceTabLabel('contacts',lang,'mail')},{id:'local',label:serviceTabLabel('local',lang,'mail')},{id:'settings',label:serviceTabLabel('settings',lang,'mail')}],
      cloud:[{id:'overview',label:serviceTabLabel('overview',lang,'cloud')},{id:'files',label:serviceTabLabel('files',lang,'cloud')},{id:'shared',label:serviceTabLabel('shared',lang,'cloud')},{id:'workspaces',label:serviceTabLabel('workspaces',lang,'cloud')},{id:'capture',label:serviceTabLabel('capture',lang,'cloud')},{id:'inbox',label:serviceTabLabel('inbox',lang,'cloud')},{id:'search',label:serviceTabLabel('search',lang,'cloud')},{id:'recent',label:serviceTabLabel('recent',lang,'cloud')},{id:'calendar',label:serviceTabLabel('calendar',lang,'cloud')},{id:'photos',label:serviceTabLabel('photos',lang,'cloud')},{id:'accounts',label:serviceTabLabel('accounts',lang,'cloud')},{id:'google',label:serviceTabLabel('google',lang,'cloud')},{id:'onedrive',label:serviceTabLabel('onedrive',lang,'cloud')},{id:'dropbox',label:serviceTabLabel('dropbox',lang,'cloud')}],
      crm:MENU_PAGINAS.crm.map(id=>({id,label:serviceTabLabel(id,lang,'crm')})),
      huis:[{id:'overview',label:serviceTabLabel('overview',lang,'huis')},{id:'rooms',label:serviceTabLabel('rooms',lang,'huis')},{id:'devices',label:serviceTabLabel('devices',lang,'huis')},{id:'scenes',label:serviceTabLabel('scenes',lang,'huis')},{id:'automations',label:serviceTabLabel('automations',lang,'huis')},{id:'security',label:serviceTabLabel('security',lang,'huis')},{id:'energy',label:serviceTabLabel('energy',lang,'huis')},{id:'activity',label:serviceTabLabel('activity',lang,'huis')},{id:'integrations',label:serviceTabLabel('integrations',lang,'huis')},{id:'assistant',label:serviceTabLabel('assistant',lang,'huis')},{id:'settings',label:serviceTabLabel('settings',lang,'huis')},{id:'showroom',label:tr('Вітрина','Toonzaal')},{id:'planner',label:serviceTabLabel('planner',lang,'huis')}],
      connect:connectVlag?MENU_PAGINAS.connect.map(id=>({id,label:serviceTabLabel(id,lang,'connect')})):[],
      mcp:[{id:'overview',label:serviceTabLabel('overview',lang,'mcp')},{id:'dashboard',label:serviceTabLabel('dashboard',lang,'mcp')},{id:'services',label:serviceTabLabel('services',lang,'mcp')},{id:'tools',label:serviceTabLabel('tools',lang,'mcp')},{id:'board',label:serviceTabLabel('board',lang,'mcp')},{id:'agents',label:serviceTabLabel('agents',lang,'mcp')},{id:'apps',label:serviceTabLabel('apps',lang,'mcp')},{id:'playground',label:serviceTabLabel('playground',lang,'mcp')},{id:'traffic',label:serviceTabLabel('traffic',lang,'mcp')},{id:'connect',label:serviceTabLabel('connect',lang,'mcp')},{id:'roadmap',label:serviceTabLabel('roadmap',lang,'mcp')},{id:'download',label:serviceTabLabel('download',lang,'mcp')},{id:'verbindingen',label:serviceTabLabel('verbindingen',lang,'mcp')}],
      github:[{id:'overview',label:serviceTabLabel('overview',lang,'github')},{id:'repositories',label:serviceTabLabel('repositories',lang,'github')},{id:'code',label:serviceTabLabel('code',lang,'github')},{id:'issues',label:serviceTabLabel('issues',lang,'github')},{id:'pulls',label:serviceTabLabel('pulls',lang,'github')},{id:'actions',label:serviceTabLabel('actions',lang,'github')},{id:'releases',label:serviceTabLabel('releases',lang,'github')},{id:'sync',label:serviceTabLabel('sync',lang,'github')},{id:'projects',label:serviceTabLabel('projects',lang,'github')},{id:'documentation',label:serviceTabLabel('documentation',lang,'github')},{id:'research',label:serviceTabLabel('research',lang,'github')},{id:'activity',label:serviceTabLabel('activity',lang,'github')},{id:'accounts',label:serviceTabLabel('accounts',lang,'github')}],
      identity:[{id:'personalization',label:serviceTabLabel('personalization',lang,'identity')},{id:'menu',label:serviceTabLabel('menu',lang,'identity')},{id:'themes',label:serviceTabLabel('themes',lang,'identity')},{id:'languages',label:serviceTabLabel('languages',lang,'identity')},{id:'widgets',label:serviceTabLabel('widgets',lang,'identity')},{id:'melding',label:serviceTabLabel('melding',lang,'identity')},{id:'sharing',label:serviceTabLabel('sharing',lang,'identity')},{id:'identity',label:serviceTabLabel('identity',lang,'identity')},{id:'account',label:serviceTabLabel('account',lang,'identity')},{id:'sessions',label:serviceTabLabel('sessions',lang,'identity')},{id:'methods',label:serviceTabLabel('methods',lang,'identity')},{id:'security',label:serviceTabLabel('security',lang,'identity')},{id:'recovery',label:serviceTabLabel('recovery',lang,'identity')},{id:'netwerken',label:serviceTabLabel('netwerken',lang,'identity')},...(domeinVlag?[{id:'domeinen',label:serviceTabLabel('domeinen',lang,'identity')}]:[])],
      api:[{id:'verbindingen',label:serviceTabLabel('verbindingen',lang,'api')},{id:'vault',label:serviceTabLabel('vault',lang,'api')},{id:'access',label:serviceTabLabel('access',lang,'api')},{id:'reconciliation',label:serviceTabLabel('reconciliation',lang,'api')}],
      admin:[{id:'overview',label:serviceTabLabel('overview',lang,'admin')},{id:'access',label:serviceTabLabel('access',lang,'admin')},{id:'ai',label:serviceTabLabel('ai',lang,'admin')},{id:'contour',label:serviceTabLabel('contour',lang,'admin')},{id:'updates',label:serviceTabLabel('updates',lang,'admin')},{id:'apps',label:serviceTabLabel('apps',lang,'admin')},{id:'devices',label:serviceTabLabel('devices',lang,'admin')},{id:'sso',label:serviceTabLabel('sso',lang,'admin')},{id:'directories',label:serviceTabLabel('directories',lang,'admin')},{id:'roles',label:serviceTabLabel('roles',lang,'admin')},{id:'diagnostics',label:serviceTabLabel('diagnostics',lang,'admin')},{id:'audit',label:serviceTabLabel('audit',lang,'admin')}],
    };
    // Twee webruimtes: in de technische ruimte (admin, api, of een beheerpagina met actief profiel) alleen beheertabbladen en geen modus простий/розширений; in de accountruimte nooit beheertabbladen.
    if(isSiteBeheer(service))return catalog[service];
    const techRuimte=isBeheerPagina(service,tab)&&techRuimteBijLaden(tech,weergaveRuimteNu(),state!=='authorized'&&state!=='checking'),lijst=catalog[service].filter(item=>isBeheerPagina(service,item.id)===techRuimte&&!paginaVerborgen(service,item.id)/* UI-002 */);
    if(techRuimte)return lijst;
    const modus=huidigeModus(weergave);
    return modus?lijst.filter(item=>zichtbaar(service,item.id,modus)):lijst;
  },[service,tab,lang,weergave,tech,fotoVlaggen,domeinVlag,connectVlag]);

  /* UI-002: oude adressen cloud/calendar en cloud/photos sturen door naar «Мій простір» zodra de menuvlag aan staat. */
  useEffect(()=>{const doel=doorverwijzing(service,tab,fotoVlaggen.menu);if(doel)location.replace(fotoNavUrl('hub',doel.pagina,lang))},[service,tab,lang,fotoVlaggen.menu]);

  const bootstrap=async(silent=false)=>{
    await consumeSessionHandoff();
    const cached=ecosystemSessionHint()!=='out'&&Boolean(stableView.hydrate(viewAddress()));
    if(!silent&&!cached&&ecosystemSessionHint()!=='out')setState('checking');
    try{
      const response=await api.post('/api/owner/session/bootstrap',{service,tabContext:tabContext(),sourceOrigin});
      const data=response.data as Record<string,unknown>;
      if(!data.user){
        let accounts:RememberedAccount[]=[];
        try{
          const accountResponse=await api.post('/api/owner/session/accounts',{service,tabContext:tabContext(),sourceOrigin});
          accounts=(accountResponse.data.accounts||[])as RememberedAccount[];
        }catch{}
        applyStable({...data,user:null},true,accounts);
        if(!accounts.length)clearEcosystemDeviceSessionHint();
        clearSessionHint();
        clearCachedAvatar();
        setMessage(null);
        return;
      }
      laatsteSync.current=Date.now();
      applyStable(data);
      setMessage(null);
    }catch(caught){
      const status=statusOf(caught);
      if(cached&&![401,403,410].includes(status))return;
      const account=viewAccountForService(service);
      forgetViewAccount(service);
      zetWeergaveAccount('anon');
      if(account!=='anon')clearDomainViewCache(account);
      stableView.reset();
      clearSessionHint();
      clearCachedAvatar();
      let accounts:RememberedAccount[]=[];
      try{
        const accountResponse=await api.post('/api/owner/session/accounts',{service,tabContext:tabContext(),sourceOrigin});
        accounts=(accountResponse.data.accounts||[])as RememberedAccount[];
      }catch{}
      stableView.commit(viewAddress('anon'),normalizeUnifiedViewModel({user:null},service,accounts),true);
      if(status===410)say('Сесія завершилася. Оберіть профіль знову.','De sessie is verlopen. Kies opnieuw een profiel.');
    }
  };

  useEffect(()=>{const silent=hasBootstrapped.current;hasBootstrapped.current=true;void bootstrap(silent)},[service]);
  useEffect(()=>{
    listenCanonicalAuthChanges();
    const sync=()=>{laatsteSync.current=Date.now();void bootstrap(true);void techVernieuwen();void ruimtesVernieuwen()};
    /* Tabblad weer naar voren gehaald: bij een ander actief browseraccount direct bijwerken, anders hoogstens één keer per 5 min. */
    const zichtbaar=()=>{
      if(document.visibilityState!=='visible')return;
      const nu=Date.now(),verwacht=viewAccountForService(serviceRef.current),huidig=huidigUserIdRef.current?cacheAccountKey(huidigUserIdRef.current):'anon',gewisseld=verwacht!==huidig;
      if(!gewisseld&&nu-laatsteSync.current<300000)return;
      laatsteSync.current=nu;
      void bootstrap(true);
      if(gewisseld){void techVernieuwen();void ruimtesVernieuwen()}
    };
    const meldingVervers=()=>{if(!huidigUserIdRef.current)return;laatsteSync.current=Date.now();void bootstrap(true)};
    // P2-5 (QA-004): CanoniekMeldingencentrum volgt meldingen al zelfstandig; volledige bootstrap op de achtergrond hoogstens eens per 5 min (zoals zichtbaar() hierboven belooft).
    const meldingInterval=window.setInterval(()=>{if(document.visibilityState==='visible'&&huidigUserIdRef.current&&Date.now()-laatsteSync.current>=300_000)meldingVervers()},60_000);
    window.addEventListener(CANONICAL_AUTH_CHANGE,sync);
    window.addEventListener('mijn-ruimte:meldingen-ververs',meldingVervers);
    document.addEventListener('visibilitychange',zichtbaar);
    return()=>{window.removeEventListener(CANONICAL_AUTH_CHANGE,sync);window.removeEventListener('mijn-ruimte:meldingen-ververs',meldingVervers);document.removeEventListener('visibilitychange',zichtbaar);window.clearInterval(meldingInterval)};
  },[]);

  const clearFlow=()=>{loginStartInFlight.current=false;setAuthActive(false)};
  const cancelFlow=async()=>{clearFlow();say('Вибір профілю скасовано.','De profielkeuze is geannuleerd.')};
  const connect=async(intent:'login'|'replace-tab'='replace-tab',hintGrantId?:string):Promise<{ok:boolean;foutUk?:string;foutNl?:string}>=>{
    if(loginStartInFlight.current)return{ok:false,foutUk:'Вхід уже виконується…',foutNl:'Aanmelden is al bezig…'};
    const wacht=leesActieveAanmeldPauze();
    if(wacht.actief){
      clearFlow();
      setAccountCloseRequest(v=>v+1);
      const foutUk=aanmeldPauzeBericht(wacht.resterend,'uk','google',wacht.limiet).melding,foutNl=aanmeldPauzeBericht(wacht.resterend,'nl','google',wacht.limiet).melding;
      if(state!=='signed_out')say(foutUk,foutNl);
      return{ok:false,foutUk,foutNl};
    }
    loginStartInFlight.current=true;
    setChooserOpen(false);
    setAccountCloseRequest(v=>v+1);
    setAuthActive(true);
    setMessage(null);
    try{
      const result=await startPrimaryRedirectLogin({service,tabContext:tabContext(),sourceOrigin,locale:lang,intent,remember:rememberBrowser,hintGrantId});
      wisAanmeldPauze();
      void result;
      return{ok:true};
    }catch(caught){
      const reason=redirectStartReason(caught);
      console.warn('Canonical login start failed',{reason});
      clearFlow();
      const pauze=leesAanmeldPauze(caught);
      if(pauze.isPauze){
        const limiet={maxAttempts:pauze.maxAttempts,windowSec:pauze.windowSec};
        const foutUk=aanmeldPauzeBericht(pauze.seconden,'uk','google',limiet).melding,foutNl=aanmeldPauzeBericht(pauze.seconden,'nl','google',limiet).melding;
        zetAanmeldPauze(pauze.seconden,'google',pauze.code,limiet);
        if(state==='signed_out')setMessage(null);
        else say(foutUk,foutNl);
        return{ok:false,foutUk,foutNl};
      }
      const foutUk=aanmeldStartFoutTekst(caught,'uk'),foutNl=aanmeldStartFoutTekst(caught,'nl');
      say(foutUk,foutNl);
      return{ok:false,foutUk,foutNl};
    }
  };
  const openSignedOutChooser=()=>{if(state==='checking'||knownAccounts.length){setAccountOpenRequest(value=>value+1);return}void connect('login')};

  const loadAccountMenuSnapshot=async():Promise<AccountMenuSnapshot>=>{
    const response=await api.post('/api/owner/session/accounts',{service,tabContext:tabContext(),sourceOrigin});
    const snapshot:AccountMenuSnapshot={
      accounts:(response.data.accounts||[])as RememberedAccount[],
      previews:(response.data.previews||[])as RememberedAccount[],
      externalCandidates:(response.data.externalCandidates||[])as AccountMenuSnapshot['externalCandidates'],
    };
    setKnownAccounts(current=>retainEqual(current,snapshot.accounts));
    return snapshot;
  };
  const loadKnownAccounts=async():Promise<RememberedAccount[]>=>(await loadAccountMenuSnapshot()).accounts;
  const forgetKnownAccount=async(grantId:string):Promise<AccountMenuSnapshot>=>{
    const doel=knownAccounts.find(item=>item.grantId===grantId)?.user,forgottenUserId=doel?.id||'';
    const response=await api.post(`/api/owner/session/accounts/${grantId}/forget`,{service,tabContext:tabContext(),sourceOrigin});
    const snapshot:AccountMenuSnapshot={
      accounts:(response.data.accounts||[])as RememberedAccount[],
      previews:(response.data.previews||[])as RememberedAccount[],
      externalCandidates:(response.data.externalCandidates||[])as AccountMenuSnapshot['externalCandidates'],
    };
    setKnownAccounts(current=>retainEqual(current,snapshot.accounts));
    if(doel&&!snapshot.accounts.some(item=>item.user.email===doel.email))forgetAccountPreviewHistory(doel);
    invalidateMailAccountsSwrCache();
    if(forgottenUserId)await forgetMailPrivateCacheOwner(forgottenUserId);
    if(!user&&!snapshot.accounts.length)clearEcosystemDeviceSessionHint();
    return snapshot;
  };
  const refreshKnownAccounts=async()=>{try{const accounts=await loadKnownAccounts();setKnownAccounts(current=>retainEqual(current,accounts))}catch{setKnownAccounts([])}};
  const changeLanguage=(next:Lang)=>{chooseExplicitLanguage(next);setLang(next);if(state==='authorized'&&user?.status==='approved')void api.post('/api/owner/ui/preferences/save',{service,tabContext:tabContext(),sourceOrigin,menu:menuPreferences,language:next})};

  const selectKnownAccount=async(grantId:string)=>{
    const wacht=leesActieveAanmeldPauze();
    if(wacht.actief){
      const ukTxt=aanmeldPauzeBericht(wacht.resterend,'uk',wacht.soort,wacht.limiet).melding,nlTxt=aanmeldPauzeBericht(wacht.resterend,'nl',wacht.soort,wacht.limiet).melding;
      if(state!=='signed_out')say(ukTxt,nlTxt);
      return{ok:false as const,fout:lang==='uk'?ukTxt:nlTxt};
    }
    const hint=knownAccounts.find(item=>item.grantId===grantId);
    if(hint?.silentAllowed===false){
      const c=await connect(state==='signed_out'?'login':'replace-tab',grantId);
      if(c.ok)return{ok:false as const,redirected:true};
      return{ok:false as const,fout:lang==='uk'?c.foutUk:c.foutNl,reauth:!leesActieveAanmeldPauze().actief};
    }
    const vorigeUserId=huidigUserIdRef.current;
    try{
      const response=await api.post('/api/owner/session/replace-tab-remembered',{service,tabContext:tabContext(),sourceOrigin,grantId});
      wisAanmeldPauze();
      const nieuwId=String((response.data as{user?:{id?:unknown}})?.user?.id||'');
      invalidateMailAccountsSwrCache();
      if(vorigeUserId&&nieuwId&&vorigeUserId!==nieuwId){stableParticipants.reset();stableSecurity.reset();setRequests([]);setUsers([]);setSecuritySessions([])}
      laatsteSync.current=Date.now();
      applyStable(response.data as Record<string,unknown>,true);
      setMessage(null);
      if(Number(response.data?.techBeeindigd||0)>0)say('Технічний профіль попереднього облікового запису завершено під час перемикання. Щоб увімкнути його знову, потрібне повторне підтвердження.','Het technisch profiel van het vorige account is bij het wisselen beëindigd. Opnieuw aanzetten vraagt een nieuwe bevestiging.');
      broadcastCanonicalAuthChange();
      void techVernieuwen();
      void ruimtesVernieuwen();
      void loadAccountMenuSnapshot().catch(()=>undefined);
      /* Klacht 2 (20.10.2026): het accountmenu blijft open en zegt zelf in welk profiel de mens uitkwam — daarvoor moet het WETEN of het technische profiel van het vorige account is beëindigd. */
      return{techBeeindigd:Number(response.data?.techBeeindigd||0)};
    }catch(caught){
      const pauze=leesAanmeldPauze(caught);
      if(pauze.isPauze){
        const limiet={maxAttempts:pauze.maxAttempts,windowSec:pauze.windowSec},soort=state==='signed_out'?'google':'wissel';
        const ukTxt=aanmeldPauzeBericht(pauze.seconden,'uk','wissel',limiet).melding,nlTxt=aanmeldPauzeBericht(pauze.seconden,'nl','wissel',limiet).melding;
        zetAanmeldPauze(pauze.seconden,soort,pauze.code,limiet);
        if(state==='signed_out')setMessage(null);
        else say(ukTxt,nlTxt);
        return{ok:false as const,fout:lang==='uk'?ukTxt:nlTxt};
      }
      const foutCode=String((caught as{response?:{data?:{error?:unknown;code?:unknown}}})?.response?.data?.error||(caught as{response?:{data?:{code?:unknown}}})?.response?.data?.code||'');
      const reauth=foutCode==='OWNER_REPLACE_TAB_ANCHOR_REQUIRED'||foutCode==='OWNER_REMEMBERED_REAUTH_REQUIRED';
      if(reauth){
        void refreshKnownAccounts();
        const c=await connect(state==='signed_out'?'login':'replace-tab',grantId);
        if(c.ok)return{ok:false as const,redirected:true};
        return{ok:false as const,fout:lang==='uk'?c.foutUk:c.foutNl,reauth:!leesActieveAanmeldPauze().actief};
      }
      const ukTxt='Цей запам’ятаний обліковий запис більше недоступний. Оберіть інший або додайте новий.',nlTxt='Dit onthouden account is niet meer beschikbaar. Kies een ander account of voeg een nieuw toe.';
      say(ukTxt,nlTxt);
      await refreshKnownAccounts();
      return{ok:false as const,fout:lang==='uk'?ukTxt:nlTxt,reauth};
    }
  };

  /* IDENTITEIT-015 (profiel-blokken): 'geen' = «Без фото» */
  const changeProfilePhoto=async(file:File|null|'geen')=>{
    const payload=file==='geen'?{geenFoto:true}:file?await(async()=>{const prepared=await appImage.resizeIfNeeded(file,{maxDimension:512,maxPixels:262144,quality:.86,mimeType:'image/jpeg',square:true,maxBase64Length:240_000});return{data:prepared.data,mimeType:prepared.mimeType}})():{reset:true};
    const response=await api.post('/api/owner/profile/photo',{service,tabContext:tabContext(),sourceOrigin,...payload});
    if(!response.data?.user?.picture)clearCachedAvatar();
    applyStable(response.data as Record<string,unknown>,true);
    broadcastCanonicalAuthChange();
    return response.data.user as IdentityUser;
  };
  /* IDENTITEIT-015 (profiel-blokken): світлина за посиланням — сервер завантажує сам (без CORS, із захистом від SSRF) і повертає байти; далі звичайний перегляд і збереження. */
  const fotoVanLink=async(url:string):Promise<File|readonly [string,string]>=>{
    try{
      const r=await api.post('/api/owner/profile/photo/link',{service,tabContext:tabContext(),sourceOrigin,url});
      const type=String(r.data?.mimeType||''),ruw=atob(String(r.data?.data||''));
      if(!/^image\/(jpeg|png|webp)$/.test(type)||!ruw.length)return fotoLinkWeigering(null);
      const bytes=new Uint8Array(ruw.length);
      for(let i=0;i<ruw.length;i++)bytes[i]=ruw.charCodeAt(i);
      return new File([bytes],`foto-${Date.now()}.${type==='image/jpeg'?'jpg':type.slice(6)}`,{type});
    }catch(e){return fotoLinkWeigering(e)}
  };

  const logoutAll=async()=>{
    clearFlow();
    setBusy(true);
    try{
      const response=await api.post('/api/owner/session/logout-browser-all',{service,tabContext:tabContext(),sourceOrigin});
      setKnownAccounts((response.data.accounts||[])as RememberedAccount[]);
      invalidateMailAccountsSwrCache();
      await clearAllMailPrivateCaches();
      clearUnifiedCache(true);
      clearEcosystemDeviceSessionHint();
      clearSessionHint();
      clearCachedAvatar();
      setUser(null);
      setState('signed_out');
      setSecuritySessions([]);
      broadcastCanonicalAuthChange();
      say('Усі облікові записи в цьому браузері вийшли із сайту. Для наступного входу потрібен Google.','Alle accounts in deze browser zijn afgemeld. Voor de volgende aanmelding is Google vereist.');
    }catch{
      setKnownAccounts([]);
      say('Не вдалося завершити всі входи.','Niet alle aanmeldingen konden worden beëindigd.');
    }
    setBusy(false);
  };

  const saveMenuPreferences=async(items:MenuPreferenceItem[])=>{
    const effective=menuPreferencesForRole(items,user?.role),response=await api.post('/api/owner/ui/preferences/save',{service,tabContext:tabContext(),sourceOrigin,menu:effective});
    setMenuPreferences(current=>retainEqual(current,menuPreferencesForRole(normalizeMenuPreferences(response.data.menu),user?.role)));
  };
  const addSettingsWidget=async(workspaceId:string,input:SettingsWidgetInput)=>{/* IDENTITEIT-013: відмову сервера показуємо, а форму не очищаємо */
    try{
      const toegevoegd=await api.post('/api/blocks/add',{service,tabContext:tabContext(),sourceOrigin,workspaceId,...input});
      say('Блок додано до робочого простору.','Het blok is aan de werkruimte toegevoegd.');
      broadcastCanonicalAuthChange();
      return String((toegevoegd.data as {block?:{id?:unknown}})?.block?.id||'')||true;
    }catch(e){
      const w=foutNaarTekst(e);
      if(w)say(w[0],w[1]);
      else say('Блок не додано. Перевірте поля й спробуйте ще раз.','Het blok is niet toegevoegd. Controleer de velden en probeer het opnieuw.');
      return false;
    }
  };
  /* IDENTITEIT-014: één POST voor useDelen (leden, rol, intrekken) met hetzelfde lichaam als de rest van dit scherm */
  const delenPost:DelenPost=async(pad,lichaam)=>(await api.post(pad,{service,tabContext:tabContext(),sourceOrigin,...lichaam})).data as Record<string,unknown>;
  const hubOrigin=()=>new URL(canonicalNavigationUrl('hub')).origin;
  const shareSettingsEmail=async(input:SettingsShareInput)=>{
    try{
      await api.post('/api/share/email',{service,tabContext:tabContext(),sourceOrigin,...input});
      /* IDENTITEIT-014 (herstel): de server meldt alleen een bestaand account en alleen bij nieuwe/gewijzigde toegang */
      say(PER_ADRES_GELUKT[0],PER_ADRES_GELUKT[1]);
      return true;
    }catch(e){
      /* SEC-002 (g02 opm. 13): de mens hoort waarom (bv. grens van uitnodigingen), niet niets */
      const w=deelWeigering(e);if(w){say(w[0],w[1]);return false}
      {const v=foutNaarTekst(e);if(v){say(v[0],v[1]);return false}}
      say('Доступ не надано. Перевірте адресу й спробуйте ще раз.','Er is geen toegang gegeven. Controleer het adres en probeer het opnieuw.');
      return false;
    }
  };
  const createSettingsShareLink=async(input:Omit<SettingsShareInput,'email'>)=>{
    try{
      const response=await api.post('/api/share/link',{service,tabContext:tabContext(),sourceOrigin,...input});
      /* IDENTITEIT-014: de link wijst naar de HUB — alleen die leest de code en sluit aan; een link naar id.* werd stil genegeerd */
      say(LINK_GEMAAKT[0],LINK_GEMAAKT[1]);
      return uitnodigingsLink(String(response.data.code||''),hubOrigin());
    }catch(e){
      /* IDENTITEIT-013 */
      const w=foutNaarTekst(e);
      if(w)say(w[0],w[1]);
      else say('Посилання не створено. Спробуйте ще раз.','De link is niet gemaakt. Probeer het opnieuw.');
      return '';
    }
  };

  const navigate=(target:TargetService,targetTab='',rememberLast=false)=>{
    const fallback=target==='hub'?(targetTab||'overview'):(targetTab||defaults[target as ServiceId]);
    const nextTab=rememberLast?rememberedTabForService(target,fallback):fallback;
    if(target!=='hub'&&target===service&&nextTab===tab)return;
    if(target===service){setTab(nextTab);writeLocalTab(service,nextTab,lang);return}
    const menu=accountMenuIds(menuPreferences);
    setEcosystemTabMenu(menu);
    writeSharedPreferences({lang,theme,menu});
    prepareEcosystemSidebarNavigation(target);
    location.assign(rememberLast?railNavigationUrl(target,fallback,lang):canonicalNavigationUrl(target,nextTab,lang));
  };
  const logout=async()=>{
    clearFlow();
    setBusy(true);
    if(state==='checking'||state==='signed_out'||state==='error'){say('У цій вкладці немає активної сесії.','Dit tabblad heeft geen actieve sessie.');setBusy(false);return}
    try{
      const response=await api.post('/api/owner/session/logout-account-browser',{service,tabContext:tabContext(),sourceOrigin});
      setKnownAccounts((response.data.accounts||[])as RememberedAccount[]);
      invalidateMailAccountsSwrCache();
      if(user?.id)await endMailPrivateCacheSession(user.id);
      clearUnifiedCache(false,response.data?.otherAccountsPreserved===true);
      if(response.data?.otherAccountsPreserved!==true)clearEcosystemDeviceSessionHint();
      clearSessionHint();
      clearCachedAvatar();
      setUser(null);
      setState('signed_out');
      setSecuritySessions([]);
      broadcastCanonicalAuthChange();
      say('Вихід із цього облікового запису виконано в усьому браузері. Інші облікові записи не змінено.','Dit account is in de hele browser afgemeld. Andere accounts zijn niet gewijzigd.');
    }catch{
      say('Не вдалося вийти з цього облікового запису. Дані не втрачено; спробуйте ще раз.','Afmelden bij dit account is niet gelukt. Er zijn geen gegevens verloren; probeer opnieuw.');
    }
    setBusy(false);
  };
  const refresh=async()=>{
    setBusy(true);
    try{
      const response=await api.post('/api/owner/session/refresh',{service,tabContext:tabContext(),sourceOrigin});
      if(response.data.raced)say('Паралельні запити узгоджено без створення другої сесії.','Gelijktijdige verzoeken zijn afgestemd zonder een tweede sessie te maken.');
      else say('Сесію безпечно оновлено.','De sessie is veilig vernieuwd.');
      await bootstrap();
    }catch{
      clearSessionHint();
      clearCachedAvatar();
      setUser(null);
      setState('signed_out');
      say('Сесія завершилася. Оберіть профіль знову.','De sessie is verlopen. Kies opnieuw een profiel.');
    }
    setBusy(false);
  };
  const markRead=async()=>{
    try{
      await api.post('/api/owner/notifications/read',{service,tabContext:tabContext(),sourceOrigin});
      setNotifications(0);
      /* UI-014: gelezen ≠ weg — de lijst «Усі» houdt ze, alleen de status wijzigt */
      const readAt=Date.now();
      setNotificationItems(current=>current.map(item=>item.read?item:{...item,read:true,readAt}));
    }catch{}
  };
  const readNotification=async(id:string)=>{
    await api.post('/api/owner/notifications/read',{service,tabContext:tabContext(),sourceOrigin,notificationId:id});
    const readAt=Date.now();
    setNotificationItems(current=>current.map(item=>item.id===id?{...item,read:true,readAt}:item));
    setNotifications(value=>Math.max(0,value-1));
  };

  const loadAdmin=async()=>{
    if(service!=='identity'||state!=='authorized'||user?.role!=='owner')return;
    const address=identityDataAddress('participants'),cached=stableParticipants.hydrate(address);
    try{
      const response=await api.post('/api/owner/admin/bootstrap',{service:'admin',tabContext:tabContext(),sourceOrigin});
      stableParticipants.commit(address,{requests:(response.data.requests||[])as IdentityRequest[],users:(response.data.users||[])as IdentityUser[]});
    }catch{
      if(!cached)say('Не вдалося оновити учасників.','De deelnemers konden niet worden vernieuwd.');
    }
  };
  useEffect(()=>{if(service==='identity'&&tab==='participants'&&state==='authorized'&&user?.role==='owner')void loadAdmin()},[service,tab,state,user?.role]);
  const runAdmin=async(action:()=>Promise<unknown>)=>{
    setBusy(true);
    try{await action();await loadAdmin();setMessage(null)}
    catch(e){
      /* SEC-002: weigeringen van het beheer met hun eigen uitleg */
      const w=beheerWeigering(e);if(w){say(w[0],w[1]);await loadAdmin().catch(()=>undefined)}
      else say('Не вдалося зберегти зміну.','De wijziging kon niet worden opgeslagen.');
    }
    setBusy(false);
  };
  const loadSessions=async()=>{
    if(service!=='identity'||state!=='authorized')return;
    const address=identityDataAddress('sessions'),cached=stableSecurity.hydrate(address);
    if(!cached)setSecurityLoading(true);
    try{
      const response=await api.post('/api/owner/identity/security/overview',{service,tabContext:tabContext(),sourceOrigin});
      const items=(response.data.items||[])as OwnerSecurityItem[];
      const sessions:SecuritySession[]=items.map(item=>({
        id:item.id,fingerprint:item.fingerprint,kind:(item.kind==='grant'?'remembered':item.kind==='tab'?'tab':'service')as SecuritySession['kind'],
        service:item.service,createdAt:item.createdAt,lastSeenAt:item.lastSeenAt,expiresAt:item.expiresAt,ip:item.ip||'unknown',userAgent:item.userAgent||'',
        deviceLabel:item.deviceLabel||'',browser:item.browser||'',browserVersion:item.browserVersion||'',os:item.os||'',osVersion:item.osVersion||'',
        deviceType:item.deviceType||'',approximateLocation:item.approximateLocation,authMethod:item.authMethod||'google',
        current:Boolean(item.current),onthoudTot:Number(item.onthoudTot||0),tech:item.tech||null,
      }));
      stableSecurity.commit(address,{sessions});
    }catch(e){/* IDENTITEIT-015: відмова воріт другого кроку — не збій (вікно воріт уже пояснює) */if(!cached&&!isPoortWeigering(e))say('Не вдалося завантажити сесії.','De sessies konden niet worden geladen.')}
    setSecurityLoading(false);
  };
  useEffect(()=>{if(service==='identity'&&tab==='sessions'&&state==='authorized')void loadSessions()},[service,tab,state]);
  const revokeSession=async(item:SecuritySession)=>{
    setBusy(true);
    try{
      const kind=item.kind==='remembered'?'grant':item.kind==='tab'?'tab':'session';
      const response=await api.post(`/api/owner/identity/security/items/${item.id}/revoke`,{service,tabContext:tabContext(),sourceOrigin,kind});
      if(response.data.currentRevoked){
        clearSessionHint();clearCachedAvatar();setUser(null);setState('signed_out');setSecuritySessions([]);
        say('Цей вхід завершено. Інші вкладки не змінено.','Deze aanmelding is beëindigd. Andere tabbladen zijn niet gewijzigd.');
      }else await loadSessions();
    }catch{say('Не вдалося відкликати цей вхід. Дані не втрачено.','Deze aanmelding kon niet worden ingetrokken. Er zijn geen gegevens verloren.')}
    setBusy(false);
  };
  const revokeAll=async()=>{
    setBusy(true);
    try{
      await api.post('/api/owner/identity/security/revoke-all',{service,tabContext:tabContext(),sourceOrigin});
      invalidateMailAccountsSwrCache();
      await clearAllMailPrivateCaches();
      void import('./platform/kluis-apparaat').then(m=>m.apparaatVergetenLokaal()).catch(()=>undefined); /* 0277: «overal intrekken» (verdacht verlies) = ook de browserhelft van de sleutel weg; de server vergat de zijne al */
      clearUnifiedCache(true);clearEcosystemDeviceSessionHint();clearSessionHint();clearCachedAvatar();setUser(null);setState('signed_out');setSecuritySessions([]);
      say('Усі канонічні входи відкликано.','Alle canonieke aanmeldingen zijn ingetrokken.');
    }catch{say('Не вдалося відкликати всі входи. Дані не втрачено.','Niet alle aanmeldingen konden worden ingetrokken. Er zijn geen gegevens verloren.')}
    setBusy(false);
  };
  const deleteSelf=async(email:string,codewoord?:string)=>{
    const dagenHerstel=Number((user as {recoveryDays?:number}|null)?.recoveryDays)||30;
    setBusy(true);
    try{
      await api.post('/api/owner/identity/account/delete',{service,tabContext:tabContext(),sourceOrigin,confirmEmail:email,codewoord:codewoord||''});
      invalidateMailAccountsSwrCache();
      if(user?.id)await forgetMailPrivateCacheOwner(user.id);
      clearUnifiedCache(false);clearSessionHint();clearCachedAvatar();setUser(null);setState('signed_out');setSecuritySessions([]);
      /* IDENTITEIT-013: правда про 30 днів на відновлення і зрозуміла причина відмови */
      say(`Обліковий запис вимкнено. Протягом ${dagenHerstel} днів його можна відновити, просто увійшовши знову; потім дані буде стерто остаточно.`,`Het account is uitgeschakeld. Binnen ${dagenHerstel} dagen kunt u het herstellen door opnieuw aan te melden; daarna worden de gegevens definitief gewist.`);
    }catch(e){
      const w=foutNaarTekst(e);
      if(w){say(w[0],w[1]);setBusy(false);return}
      say('Не вдалося видалити обліковий запис. Перевірте підтвердження.','Het account kon niet worden verwijderd. Controleer de bevestiging.');
    }
    setBusy(false);
  };
  const restoreWorkspace=async(id:string)=>{
    setBusy(true);
    try{await api.post(`/api/owner/identity/account/workspaces/${id}/restore`,{service,tabContext:tabContext(),sourceOrigin});await bootstrap()}
    catch{say('Не вдалося відновити робочий простір.','De werkruimte kon niet worden hersteld.')}
    setBusy(false);
  };
  /* IDENTITEIT-015 (етап 1.1): самостійне відновлення видаленого облікового запису протягом 30 днів — тепер і в новому інтерфейсі (раніше лише старий hub через /api/account/recover, тепер 410). Повторне натискання після успіху сервер приймає без змін. */
  const recoverSelf=async(mode:'restore'|'fresh')=>{
    setBusy(true);
    try{
      await api.post('/api/owner/identity/account/recover',{service,tabContext:tabContext(),sourceOrigin,mode});
      await bootstrap();
      say(
        mode==='restore'?'Обліковий запис і простори відновлено.':'Обліковий запис відновлено з новим простором; старі простори лишилися в архіві («Обліковий запис» → «Ваші робочі простори»).',
        mode==='restore'?'Het account en de ruimtes zijn hersteld.':'Het account is hersteld met een nieuwe ruimte; de oude ruimtes staan in het archief («Account» → «Uw werkruimtes»).',
      );
    }catch(e){
      const w=foutNaarTekst(e);
      if(w)say(w[0],w[1]);
      else say('Не вдалося відновити обліковий запис. Нічого не змінено — спробуйте ще раз.','Het account kon niet worden hersteld. Er is niets gewijzigd — probeer het opnieuw.');
    }
    setBusy(false);
  };

  const navigateMenu=(id:MenuItemId)=>{
    const item=MENU_CATALOG.find(entry=>entry.id===id);
    if(!item||item.planned)return;
    if(item.id==='mail'){
      if(service==='mail'&&tab==='inbox'){setMailHomeSignal(value=>value+1);return}
      navigate('mail','inbox',false);
      return;
    }
    const exactLeaf=item.id==='tasks'||item.id==='calendar'||item.id==='notes'||item.id==='social';
    if(item.target==='hub'){navigate('hub',item.tab||'overview',!exactLeaf);return}
    navigate(item.target as TargetService,item.tab||'',!exactLeaf);
  };
  const requestAccess=async()=>{
    try{
      const response=await api.post('/api/owner/access/request',{service,tabContext:tabContext(),sourceOrigin});
      applyStable(response.data as Record<string,unknown>);
      say('Запит на доступ надіслано. Після схвалення простір відкриється на всіх сервісах.','De toegangsaanvraag is verzonden. Na goedkeuring wordt de ruimte in alle diensten geopend.');
    }catch{say('Не вдалося надіслати запит. Дані не втрачено.','De aanvraag kon niet worden verzonden. Er zijn geen gegevens verloren.')}
  };
  const aanvaardConnectUitnodiging=async()=>{
    const code=connectAanvaardCode.trim();
    if(!code||connectAanvaardBezig)return;
    setConnectAanvaardBezig(true);
    try{
      await api.post('/api/verbinden/familie/aanvaarden',{
        service,
        tabContext:tabContext(),
        sourceOrigin,
        code,
        uitnodigingCode:code,
      });
      setConnectAanvaardCode('');
      await vlaggenVernieuwen().catch(()=>undefined);
      await bootstrap();
      say('Запрошення до Родинного зв’язку прийнято. Простір відкрито.','De gezinsuitnodiging voor Gezinsverbinding is aanvaard. De ruimte is geopend.');
      if(service!=='connect'){
        navigate('connect','overview',false);
      }
    }catch{
      say('Код запрошення Родинного зв’язку недійсний, прострочений або призначений для іншої електронної адреси.','De uitnodigingscode voor Gezinsverbinding is ongeldig, verlopen of bestemd voor een ander e-mailadres.');
    }finally{
      setConnectAanvaardBezig(false);
    }
  };

  const cachedView:CachedRouteView|''=state==='checking'&&initialSessionHint==='known'?cachedRouteView(service,tab):'';
  const rememberedMailKey=viewAccountForService('mail');
  const mailOwnerId=user?.id||initialCached?.user?.id||knownAccounts.find(item=>cacheAccountKey(item.user.id)===rememberedMailKey)?.user.id||transientMailOwnerId(rememberedMailKey);
  const checkingMailShell=state==='checking'&&service==='mail'&&tab!=='accounts'&&tab!=='local'&&tab!=='contacts'&&Boolean(mailOwnerId)&&(sessionLikely||initialSessionHint==='known'||initialCached?.state==='authorized');
  const mailNavigationReady=service==='mail'&&Boolean(mailOwnerId)&&(state==='authorized'||checkingMailShell);

  const gate=()=>state==='checking'
    ? <section className='session-bootstrap-silent' aria-label={tr('Тихо відновлюємо сесію','Sessie stil herstellen')} aria-busy='true'><i/><i/><i/></section>
    : (
      <section className='service-gate'>
        <span className='canonical-glyph glyph-lock' aria-hidden='true'/>
        <h1>{names[service]}</h1>
        <p>{tr('У цій вкладці немає активної сесії.','Dit tabblad heeft geen actieve sessie.')}</p>
        {knownAccounts.length ? (
          <div className='signed-out-account-list'>
            <span>{tr('Увійти в інший обліковий запис','Aanmelden met een ander account')}</span>
            {knownAccounts.map(item=>(
              <button key={item.grantId} className='remembered-account' onClick={()=>void selectKnownAccount(item.grantId)}>
                <StableAvatar src={item.user.picture} fallback={<KeyRound/>} alt=''/>
                <span>
                  <strong>{item.user.name}</strong>
                  <small>{item.user.email}</small>
                  <em className={`account-presence status-${rememberedAccountStatus(item)}`}>{rememberedAccountStatusLabel(rememberedAccountStatus(item),lang)}</em>
                </span>
                <b aria-hidden='true'><ChevronRight aria-hidden='true'/></b>
              </button>
            ))}
            <button className='signed-out-add-account' onClick={()=>connect('replace-tab')}><span className='canonical-glyph glyph-key' aria-hidden='true'/>{tr('Додати новий обліковий запис','Nieuw account toevoegen')}</button>
          </div>
        ) : (
          <button onClick={()=>connect('replace-tab')}><span className='canonical-glyph glyph-key' aria-hidden='true'/>{tr('Увійти','Aanmelden')}</button>
        )}
      </section>
    );

  const accessGate=()=>{
    if(!user)return gate();
    const title=state==='new'?tr('Потрібне схвалення доступу','Goedkeuring voor toegang vereist'):state==='pending'?tr('Очікує схвалення','Wacht op goedkeuring'):state==='blocked'?tr('Доступ обмежено','Toegang beperkt'):tr('Обліковий запис потребує відновлення','Account moet worden hersteld');
    const body=state==='new'
      ? tr('Надішліть один запит. До рішення адміністратора Hub і всі сервіси залишаються закритими.','Verstuur één aanvraag. Tot de beslissing van de beheerder blijven Hub en alle diensten gesloten.')
      : state==='pending'
        ? tr('Запит уже надіслано. До схвалення жоден робочий простір або сервісні дані недоступні.','De aanvraag is al verzonden. Tot goedkeuring zijn geen werkruimte- of dienstgegevens beschikbaar.')
        : state==='blocked'
          ? tr('Адміністратор поки не дозволив доступ цьому обліковому запису.','De beheerder heeft dit account momenteel geen toegang gegeven.')
          : (()=>{
              const tot=Number((user as {recoverableUntil?:number}).recoverableUntil||0);
              const datum=tot?new Date(tot).toLocaleDateString(lang==='uk'?'uk-UA':'nl-BE',{day:'numeric',month:'long',year:'numeric'}):'';
              return tr(
                `Обліковий запис видалено, але дані ще збережено${datum?` до ${datum}`:' протягом 30 днів'}. Відновіть його або почніть із чистого простору; після строку дані буде стерто остаточно.`,
                `Het account is verwijderd, maar de gegevens zijn nog bewaard${datum?` tot ${datum}`:' gedurende 30 dagen'}. Herstel het of begin met een schone ruimte; daarna worden de gegevens definitief gewist.`,
              );
            })();
    return (
      <section className='service-gate access-gate'>
        <LockKeyhole/>
        {user.picture&&gateFotoFout!==user.picture&&<img className='access-gate-avatar' src={user.picture} alt='' decoding='async' referrerPolicy='no-referrer' onError={()=>setGateFotoFout(user.picture||'')}/>}
        <h1>{title}</h1>
        <strong>{user.name}</strong>
        <small>{user.email}</small>
        <p>{body}</p>
        {(service==='connect'||service==='identity'||(service as TargetService)==='hub')&&(connectVlag||connectFamilieIngeschakeld)&&(state==='new'||state==='pending')&&(
          <form
            className='access-gate-herstel'
            data-connect-poort-aanvaarden='1'
            onSubmit={e=>{
              e.preventDefault();
              void aanvaardConnectUitnodiging();
            }}
          >
            <strong>{tr('Маєте код родинного запрошення?','Hebt u een gezinsuitnodigingscode?')}</strong>
            <small>{tr('Введіть одноразовий код від власника родини, щоб підтвердити участь і відкрити кабінет Родинного зв’язку.','Voer de eenmalige code van de gezinseigenaar in om uw deelname te bevestigen en Gezinsverbinding te openen.')}</small>
            <input
              value={connectAanvaardCode}
              aria-label={tr('Код родинного запрошення','Uitnodigingscode voor Gezinsverbinding')}
              placeholder={tr('Вставте одноразовий код','Plak de eenmalige code')}
              onChange={e=>setConnectAanvaardCode(e.target.value)}
              data-connect-aanvaard-invoer='1'
            />
            <button
              type='submit'
              disabled={!connectAanvaardCode.trim()||connectAanvaardBezig}
              data-connect-uitnodiging-aanvaarden='1'
            >
              <KeyRound/>
              {tr('Прийняти запрошення','Uitnodiging aanvaarden')}
            </button>
          </form>
        )}
        {state==='new'&&<button onClick={()=>void requestAccess()}><KeyRound/>{tr('Запитати доступ','Toegang aanvragen')}</button>}
        {state==='pending'&&<button onClick={()=>void bootstrap()}><ShieldCheck/>{tr('Перевірити статус','Status controleren')}</button>}
        {state==='recoverable'&&(
          <div className='access-gate-herstel' data-account-herstel>
            <button type='button' disabled={busy} data-account-herstel-knop='restore' onClick={()=>void recoverSelf('restore')}><ArchiveRestore/>{tr('Відновити старий простір','Oude ruimte herstellen')}</button>
            <small>{tr('Повертає всі попередні блоки, налаштування й спільні дані.','Zet alle eerdere blokken, instellingen en gedeelde gegevens terug.')}</small>
            <button type='button' className='secondary' disabled={busy} data-account-herstel-knop='fresh' onClick={()=>void recoverSelf('fresh')}><Plus/>{tr('Створити новий простір','Nieuwe ruimte maken')}</button>
            <small>{tr('Чистий простір; старий лишається в архіві, його можна відновити пізніше.','Een schone ruimte; de oude blijft in het archief en is later te herstellen.')}</small>
          </div>
        )}
        <button className='signed-out-add-account' onClick={()=>void logout()}>{tr('Вийти з цього облікового запису','Afmelden bij dit account')}</button>
      </section>
    );
  };

  const mailEmpty=()=> <ProductEmptyState icon={Mail} title={names.mail} description={tr('Відновлюємо ваш керований поштовий фронт.','Uw beheersbare mailwerkruimte wordt hersteld.')}/>;
  const mail=()=>mailOwnerId?<MailFunctionalView lang={lang} tab={tab} userId={mailOwnerId} userName={user?.name||''} sourceOrigin={sourceOrigin} tabContext={tabContext()} homeSignal={mailHomeSignal} sessionReady={state==='authorized'} onFocusChange={setMailFocus}/>:mailEmpty();
  const cachedContent=()=>cachedView==='mail-empty'?mailEmpty():cachedView==='github-empty'?<GitHubServiceView lang={lang} tab={tab} tr={tr}/>:cachedView==='api-empty'?<ApiServiceView lang={lang} tab={tab} tr={tr}/>:null;

  const content=()=>{
    if(routeOnbekend())return <NietGevonden lang={lang}/>;
    if(state==='checking'){const stale=cachedContent();if(stale)return stale}
    if(['new','pending','blocked','recoverable'].includes(state))return accessGate();
    const beheerPoort=()=>{
      if(service!=='api'&&service!=='admin'&&!isBeheerPagina(service,tab))return null;
      if(state!=='authorized'||!user)return null;
      if(!tech.geladen)return <section className='tech-poort' aria-busy='true' data-tech-poort='wacht'><p>{tr('Перевіряємо технічний профіль…','Technisch profiel controleren…')}</p></section>;
      if(!techActief(tech))return <TechPoort lang={lang} heeftProfiel={!!tech.profiel} onAccount={()=>navigate('hub','overview')}/>;
      return null;
    };
    if(service==='api'&&tab==='reconciliation'){
      const poort=beheerPoort();
      if(poort)return poort;
      return <AfstemmingWissel lang={lang} sourceOrigin={sourceOrigin} tabContext={tabContext()}/>;
    }
    if(state!=='authorized'||!user)return gate();
    {const poort=beheerPoort();if(poort)return poort}
    if(service!=='identity'&&!dienstToegestaan(service,accountRechten(user),techActief(tech))){
      return (
        <section className='service-gate access-gate' data-dienst-toegang-geweigerd={service}>
          <span className='access-gate-icoon' aria-hidden='true'><LockKeyhole/></span>
          <h1>{tr('Доступ до цієї служби не відкрито','Toegang tot deze dienst is niet vrijgegeven')}</h1>
          <div className='access-gate-identiteit'>
            <strong>{user.name}</strong>
            <small>{user.email}</small>
          </div>
          <p>
            {tr(
              'Для вашого родинного облікового запису відкрито лише погоджені власником служби. Ви завжди можете користуватися дозволеними службами та керувати своїм профілем у налаштуваннях облікового запису.',
              'Voor uw gezinsaccount zijn uitsluitend de door de eigenaar goedgekeurde diensten geopend. U kunt altijd uw toegestane diensten gebruiken en uw profiel beheren in uw accountinstellingen.',
            )}
          </p>
          <div className='access-gate-acties'>
            {connectVlag&&dienstToegestaan('connect',accountRechten(user),techActief(tech))&&(
              <button type='button' onClick={()=>navigate('connect','overview')}>
                <Wifi aria-hidden='true'/>
                <span>{tr('Перейти в Родинний зв’язок','Naar Gezinsverbinding')}</span>
              </button>
            )}
            <button type='button' className='signed-out-add-account' onClick={()=>navigate('identity','account')}>
              <KeyRound aria-hidden='true'/>
              <span>{tr('Відкрити налаштування облікового запису','Accountinstellingen openen')}</span>
            </button>
          </div>
        </section>
      );
    }
    if(service==='ai')return <AIServiceView tab={tab} tr={tr} userName={user.name} workspaceName={workspaces[0]?.name||tr('Особистий простір','Persoonlijke ruimte')} eigenaar={user.role==='owner'}/>;
    if(service==='mail')return mail();
    if(service==='cloud')return <CloudFunctionalView lang={lang} tab={tab} userEmail={user.email} sourceOrigin={sourceOrigin} tabContext={tabContext()} onFocusChange={setCloudFocus} onNavigateTab={id=>{setTab(id);writeLocalTab(service,id,lang)}}/>;
    if(service==='github')return <GitHubServiceView lang={lang} tab={tab} tr={tr}/>;
    if(service==='crm'){
      if(!klantVlagKlaar){
        return <section className='service-lazy-loading' aria-busy='true' aria-label={tr('Завантаження...','Laden...')}><p role='status'>{tr('Завантаження...','Laden...')}</p><i/><i/><i/></section>;
      }
      if(!klantVlag){
        return (
          <ProductEmptyState
            icon={Handshake}
            title={names.crm}
            description={tr('Службу клієнтських взаємин наразі вимкнено в перемикачах можливостей.','Klantrelatiebeheer staat momenteel uit in de functieschakelaars.')}
          />
        );
      }
      return (
        <Klantrelatiebeheer
          key={user.id+':'+techRuimte}
          lang={lang}
          tab={tabSlug(tab)}
          naarTab={naam=>navigate('crm',idForTab(naam))}
          tabContext={tabContext()}
          sourceOrigin={sourceOrigin}
        />
      );
    }
    if(service==='huis')return <SmartHomeView lang={lang} tab={tab} onNavigateTab={id=>{setTab(id);writeLocalTab(service,id,lang)}}/>;
    if(service==='connect'){
      if(!connectVlagKlaar){
        return <section className='service-lazy-loading' aria-busy='true' aria-label={tr('Завантаження...','Laden...')}><p role='status'>{tr('Завантаження...','Laden...')}</p><i/><i/><i/></section>;
      }
      if(!connectVlag){
        return (
          <ProductEmptyState
            icon={Wifi}
            title={names.connect}
            description={tr('Кабінет Родинного зв’язку наразі вимкнено в перемикачах можливостей.','Gezinsverbinding staat momenteel uit in de functieschakelaars.')}
          />
        );
      }
      return (
        <VerbindenFamiliePagina
          lang={lang}
          tab={tab}
          user={user}
          sourceOrigin={sourceOrigin}
          tabContext={tabContext()}
          onNavigateTab={id=>{const p=new URLSearchParams(location.search).get('periode')||'';setTab(id);writeLocalTab('connect',id,lang);if(/^\d{4}-(0[1-9]|1[0-2])$/.test(p)){const u=new URL(location.href);u.searchParams.set('periode',p);history.replaceState({},'',`${u.pathname}${u.search}${u.hash}`)}}}
          onNavigateService={(doel,doelTab)=>navigate(doel,doelTab)}
        />
      );
    }
    if(service==='mcp')return <McpServiceView lang={lang} tab={tab}/>;
    if(service==='api')return <ApiServiceView lang={lang} tab={tab} tr={tr}/>;
    if(service==='admin')return <TechBundelGrens lang={lang}><AdminConsoleView lang={lang} tab={tab} userId={user.id} sourceOrigin={sourceOrigin} tabContext={tabContext()}/></TechBundelGrens>;
    if(service==='identity'&&tab==='domeinen'&&domeinVlag)return <EigenDomeinenDns lang={lang} tabContext={tabContext()} sourceOrigin={sourceOrigin} vlagAan={domeinVlag}/>;
    if(service==='identity'&&tab==='netwerken'){
      return (
        <div className='ia-account'>
          <div className='ia-terug-balk'>
            <button type='button' className='ia-buur-knop' onClick={()=>navigate('identity','account')} data-terug-naar-instellingen='1'>
              <ArrowLeft aria-hidden='true'/>
              <span>{tr('До налаштувань облікового запису','Terug naar accountinstellingen')}</span>
            </button>
          </div>
          <SocialOverzicht
            key={user.id+':'+techRuimte}
            lang={lang}
            vlagAan={socialVlag}
            tabContext={tabContext()}
            sourceOrigin={sourceOrigin}
            onNavigate={(doelDienst,doelTab)=>navigate(doelDienst as TargetService,doelTab,false)}
          />
        </div>
      );
    }
    if(service==='identity')return <SettingsCenterView tab={tab} lang={lang} theme={theme} plumEnabled={Boolean(user?.role==='owner'||user?.entitlements?.includes('plum-theme'))} user={user} activeWorkspaces={activeWorkspaces} archivedWorkspaces={archivedWorkspaces} menuPreferences={menuPreferences} securitySessions={securitySessions} securityLoading={securityLoading} busy={busy} onNavigate={next=>navigate('identity',next)} onSaveMenuPreferences={saveMenuPreferences} onLanguage={changeLanguage} onTheme={setTheme} onAddWidget={addSettingsWidget} onShareEmail={shareSettingsEmail} onCreateShareLink={createSettingsShareLink} deelWerkruimtes={deelWerkruimtes} lidWerkruimtes={/* IDENTITEIT-015: спільні простори, де людина лише учасник/глядач — щоб «Вийти з простору» було досяжне й тут */workspaces.filter(w=>w.shared&&!deelWerkruimtes.some(d=>d.id===w.id)).map(w=>({id:w.id,name:w.name,rol:w.workspaceRole==='member'?'member' as const:'viewer' as const}))} delenPost={delenPost} onDelenMelding={pr=>say(pr[0],pr[1])} hubOrigin={hubOrigin()} onDeleteSelf={(email: string, codewoord?: string)=>void deleteSelf(email, codewoord)} onRestoreWorkspace={id=>void restoreWorkspace(id)} onRefreshSessions={()=>void loadSessions()} onRevokeSession={item=>void revokeSession(item)} onRevokeAll={()=>void revokeAll()} onFoto={changeProfilePhoto} onFotoLink={fotoVanLink}/>;
    return <IdentityAdminView tab={tab} tr={tr} state={state} user={user} requests={requests} users={users} activeWorkspaces={activeWorkspaces} archivedWorkspaces={archivedWorkspaces} busy={busy} message={message?.[lang]||''} securitySessions={securitySessions} securityLoading={securityLoading} menuPreferences={menuPreferences} onSaveMenuPreferences={saveMenuPreferences} onConnect={connect} onRefresh={()=>void refresh()} onRefreshSessions={()=>void loadSessions()} onRevokeSession={item=>void revokeSession(item)} onRevokeAll={()=>void revokeAll()} onShareLocation={()=>{}} onDecision={(id,value)=>void runAdmin(()=>api.post(`/api/owner/admin/access-requests/${id}`,{service:'admin',tabContext:tabContext(),sourceOrigin,decision:value,confirmation:'ADMIN_POLICY_CHANGE'}))} onChangeAccess={(item,status,level,role)=>void runAdmin(()=>api.post(`/api/owner/admin/users/${item.id}`,{service:'admin',tabContext:tabContext(),sourceOrigin,status,accessLevel:level,role,workspaceRole:role,confirmation:'ADMIN_POLICY_CHANGE'}))} onDeleteUser={(item,email)=>void runAdmin(()=>api.post(`/api/owner/identity/admin/users/${item.id}/delete`,{service,tabContext:tabContext(),sourceOrigin,confirmEmail:email}))} onRecoverUser={(item,mode)=>void runAdmin(()=>api.post(`/api/owner/identity/admin/users/${item.id}/recover`,{service,tabContext:tabContext(),sourceOrigin,mode}))} onDeleteSelf={(email: string, codewoord?: string)=>void deleteSelf(email, codewoord)} onRestoreWorkspace={id=>void restoreWorkspace(id)} onChangeEntitlements={(item,entitlements)=>void runAdmin(()=>api.post(`/api/owner/admin/users/${item.id}`,{service:'admin',tabContext:tabContext(),sourceOrigin,status:item.status,accessLevel:item.accessLevel,entitlements,confirmation:'ADMIN_POLICY_CHANGE'}))}/>;
  };

  const isAfgemeldInfo=(s:string)=>/^(?:Вихід із цього|Усі облікові записи|Усі канонічні|Цей вхід завершено|Вибір профілю скасовано|Обліковий запис видалено|Dit account is|Alle accounts|Alle canonieke|Deze aanmelding is|De profielkeuze is|Het account is definitief)/.test(s);
  useSessieGebruiker(state==='checking'?undefined:(user?.id??null));
  useEffect(()=>{
    if(state==='checking')return;
    let view:CachedRouteView|''='';
    if(state==='signed_out')view='signed-out';
    else if(state==='authorized'&&service==='mail')view='';
    else if(state==='authorized'&&service==='github')view='github-empty';
    else if(state==='authorized'&&service==='api'&&tab!=='reconciliation')view='api-empty';
    if(view)rememberRouteView(service,tab,view);
    else clearRouteView(service,tab);
  },[state,service,tab]);

  const gedeeldCode=service==='cloud'&&tab==='shared'?leesGedeeldKoppelingUitPadOfZoek(location.pathname,location.search):'';
  const plumEnabled=Boolean(user?.role==='owner'||user?.entitlements?.includes('plum-theme'));
  const siteAccountMenu=(
      <CanonicalAccountMenu
        lang={lang}
        theme={theme}
        plumEnabled={plumEnabled}
        user={state==='checking'?null:user}
        busy={busy}
        openRequest={accountOpenRequest}
        closeRequest={accountCloseRequest}
        sessionStartedAt={sessionStartedAt}
        onManage={()=>navigate('identity','account')}
        onSettings={()=>navigate('identity','personalization')}
        onThemeColors={()=>navigate('identity','themes')}
        onAddAccount={()=>void connect(user?'replace-tab':'login')}
        onLogout={()=>void logout()}
        onLogoutAll={()=>void logoutAll()}
        onLanguage={changeLanguage}
        onTheme={setTheme}
        onLoadAccounts={loadAccountMenuSnapshot}
        onSelectAccount={selectKnownAccount}
        onForgetAccount={forgetKnownAccount}
        onProfilePhotoChange={changeProfilePhoto}
      />
  );
  const mailHubActief=service==='mail'&&state==='authorized';
  const accountMenu=mailHubActief?(
    <Suspense fallback={siteAccountMenu}>
    <MailTopProfielEnKanalenHub
      enabled
      lang={lang}
      siteUser={user}
      mailAccounts={knownAccounts.map(k=>({id:String(k.user.id||k.user.email||''),email:String(k.user.email||''),displayName:String(k.user.name||''),picture:k.user.picture||k.user.customPhoto||k.user.providerPicture||''}))}
      onOpenSiteAccount={()=>setAccountOpenRequest(v=>v+1)}
      knownSiteAccounts={knownAccounts}
      theme={theme}
      busy={busy}
      onTheme={setTheme}
      onLanguage={changeLanguage}
      onManageSite={()=>navigate('identity','account')}
      onSiteSettings={()=>navigate('identity','personalization')}
      onThemeColors={()=>navigate('identity','themes')}
      onAddSiteAccount={()=>void connect(user?'replace-tab':'login')}
      onSelectSiteAccount={id=>void selectKnownAccount(id)}
      onForgetSiteAccount={id=>void forgetKnownAccount(id)}
      onLogoutSite={()=>void logout()}
      onLogoutAllSite={()=>void logoutAll()}
    >
        {siteAccountMenu}
    </MailTopProfielEnKanalenHub>
    </Suspense>
  ):siteAccountMenu;

  // SITE-001 (пункт 15): невідома адреса без входу — сторінка 404 сама, а не вхід чи меню служб. nl: onbekend adres zonder aanmelding → losse 404-pagina.
  if(routeOnbekend()&&state==='signed_out')return <NietGevonden lang={lang} los/>;
  return (
    <>
      <CanonicalChrome
        lang={lang}
        theme={resolvedTheme}
        signedOut={state==='signed_out'||(state==='checking'&&!checkingMailShell)}
        current={service}
        focusMode={(service==='mail'&&mailFocus)||(service==='cloud'&&cloudFocus)}
        oppervlak={techRuimte?'technisch':'account'}
        rechten={accountRechten(user)}
        items={!['new','pending','blocked','recoverable'].includes(state)?menuVoorOppervlak(menuPreferences,techRuimte?'technisch':'account'):[]}
        tabs={!['new','pending','blocked','recoverable'].includes(state)&&!(isSiteBeheer(service)&&tech.geladen&&!tech.profiel)?tabs:[]}
        localNavigation={mailNavigationReady?<Suspense fallback={null}><MailSidebarNavigation lang={lang} activeTab={tab} sourceOrigin={sourceOrigin} tabContext={tabContext()} ownerUserId={mailOwnerId} sessionReady={state==='authorized'} onNavigate={id=>{if(id===tab)return;setTab(id);writeLocalTab(service,id,lang)}}/></Suspense>:undefined}
        activeTab={tab}
        onNavigateService={id=>navigateMenu(id)}
        onNavigateTab={id=>{if(id===tab&&!gedeeldCode)return;const p=service==='connect'?new URLSearchParams(location.search).get('periode')||'':'';setTab(id);writeLocalTab(service,id,lang);if(p&&/^\d{4}-(0[1-9]|1[0-2])$/.test(p)){const u=new URL(location.href);u.searchParams.set('periode',p);history.replaceState({},'',`${u.pathname}${u.search}${u.hash}`)}}}
        account={accountMenu}
        notice={message?{text:message[lang],kind:state==='signed_out'&&!isAfgemeldInfo(message[lang])?'error':'info',source:service,action:authActive?{label:tr('Скасувати','Annuleren'),onAction:()=>void cancelFlow()}:undefined}:null}
        notificationScope={user?.id||'anon'}
        serverNotifications={notificationItems}
        onDismissNotice={text=>setMessage(current=>current&&current[lang]===text?null:current)}
        onReadNotification={readNotification}
        onReadAllNotifications={markRead}
      >
        <WerkruimteFoutGrens naam={`dienst-${service}`} sleutel={`${service}:${tab}:${gedeeldCode}`} lang={lang}>
          {gedeeldCode
            ? <Suspense fallback={<section className='service-lazy-loading' aria-busy='true' aria-label={tr('Завантаження...','Laden...')}><p role='status'>{tr('Завантаження...','Laden...')}</p><i/><i/><i/></section>}><CloudGedeeldWeergave code={gedeeldCode} lang={lang} aangemeldEmail={state==='authorized'?user?.email||'':''} onAanmelden={openSignedOutChooser} onNaarBestanden={()=>{setTab('files');writeLocalTab('cloud','files',lang)}} onSluitKoppeling={()=>{writeLocalTab('cloud','shared',lang);setTab('shared');setMessage(null)}}/></Suspense>
            : state==='signed_out'
              ? <SignedOutCenter lang={lang} checking={false} rememberBrowser={rememberBrowser} accounts={knownAccounts} preferredAccount={knownAccounts[0]?.user} onRememberBrowser={kiesOnthouden} onSelectAccount={selectKnownAccount} onForgetAccount={forgetKnownAccount} onGoogle={()=>connect('login')} foutMelding={message&&!isAfgemeldInfo(message[lang])?message[lang]:''} onOpenAccount={openSignedOutChooser}/>
              : checkingMailShell
                ? mail()
                : state==='checking'
                  ? <SignedOutCenter lang={lang} checking rememberBrowser={rememberBrowser} accounts={knownAccounts} preferredAccount={knownAccounts[0]?.user} onRememberBrowser={kiesOnthouden} onSelectAccount={selectKnownAccount} onForgetAccount={forgetKnownAccount} onGoogle={()=>connect('login')} onOpenAccount={openSignedOutChooser}/>
                  : service==='mail'
                    ? content()
                    : <Suspense fallback={<section className='service-lazy-loading' aria-busy='true' aria-label={tr('Завантаження...','Laden...')}><p role='status'>{tr('Завантаження...','Laden...')}</p><i/><i/><i/></section>}>{content()}</Suspense>}
        </WerkruimteFoutGrens>
      </CanonicalChrome>
      {service==='mail'&&state==='authorized'&&<Suspense fallback={null}><MailComposeFloat lang={lang} sourceOrigin={sourceOrigin} tabContext={tabContext()} ownerUserId={user?.id||''} sessionReady={true}/></Suspense>}
    </>
  );
}
