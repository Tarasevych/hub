import {lazy,Suspense,useCallback,useEffect,useMemo,useState} from 'react';
import {api} from './platform/client';
import {ArrowUp,Bell,FileText,Inbox,ListChecks,Plus,RefreshCw,ShieldCheck,Sparkles,Star,Upload,X} from 'lucide-react';
import MailAccountsHub from './MailAccountsHub';import{mailKoppelenOpenen}from'./platform/VensterHerstel';import{mailAanbieder}from'../shared/mail-aanbieders';import{invalidateMailAccountsSwrCache,loadMailBootstrapCached,seedMailAccountsListCache,seedMailGoogleAccountsCache}from'./mail-aanbieder-toestand';
import MailWerkruimte from './MailWerkruimte';const ContactenWeergave=lazy(()=>import('./afzenders/ContactenWeergave'));const ContactenScanMelding=lazy(()=>import('./afzenders/ContactenScanMelding'));import{emitCanonicalNotice,openMeldingInstellingenVenster}from'./canoniek-meldingen';
import {MaquetteHeld,MaquetteAnkerRail,useIsKlassiekMaquette,type MaquetteAnkerItem} from './maquette-kern';
import {useIsMaquette} from './thema/gebruikThema';
import {useVensters} from './platform/vensters';
import {useOnthoudenVensters} from './platform/vensters-onthouden';
import {huidigeRuimte,opRuimteWissel} from './tech/ruimtes/ruimte-signaal';
import {ruimteSleutel} from './tech/ruimtes/ruimte-sleutel';
import {retainEqual} from './stabiel-toestand';

import './mail-functioneel.css';import './mail-ux-beoordeling-20261021.css';import './mailfix-001-accounts.css';
import './mail/mail-panelen-maquette.css';

type Lang='uk'|'nl';
type Triage='action'|'waiting'|'info'|'later';
type Energy='low'|'medium'|'high';
type ReplyStyle='short'|'warm'|'formal';
type NotificationLevel='all'|'info'|'waiting'|'action'|'none';
type Citation={id:string;excerpt:string};
type CitedSummary={who:string;what:string;when:number;next:string;confidence:number;sources:Citation[];mode:'deterministic-cited-v1';requiresReview:true};
type MailItem={id:string;source:'manual'|'qa'|'provider';senderName:string;senderEmail:string;subject:string;receivedAt:number;body:string;unread:boolean;triage:Triage;triageSuggested:Triage;triageConfirmed:boolean;noise:boolean;snoozedUntil:number;taskTitle:string;draftStyle:ReplyStyle|'';draftBody:string;sendLaterAt:number;createdAt:number;updatedAt:number;firstOpenedAt:number;firstActionAt:number;notificationEligible:boolean;summary:CitedSummary};
type ResumeState={currentItemId:string;focus:boolean;energy:Energy;updatedAt:number}|null;
type Metrics={firstImportAt:number;firstActionAt:number;focusViews:number;taskConversions:number;snoozes:number;drafts:number;triageChanges:number};
type NotificationPreference={minimum:NotificationLevel;updatedAt:number};
type MailAccount={id:string;provider:'google'|'microsoft';email:string;primary:boolean;identityLinked:boolean;status:'authorization_required'|'connecting'|'initial_sync'|'connected'|'degraded'|'reauth_required'|'revoked'|'disconnected';createdAt:number;updatedAt:number};
type ProviderReadiness={provider:'google_gmail'|'microsoft_graph';oauthConfigured:boolean;encryptionConfigured:boolean;pushConfigured:boolean;pushEndpointVerified:boolean;oauthImplemented:boolean;workersImplemented:boolean;runtimeEnabled:boolean;oauthStartAvailable:boolean;connectEnabled:boolean;syncEnabled:boolean;missing:string[];scopes:string[]};
type SuiteService={id:'mail'|'drive'|'calendar'|'photos';status:'granted'|'configuration_missing'|'consent_required'|'waiting_previous_consent';granted:boolean;connectEnabled:boolean;tokenName:string;scopes:string[];missing:string[];runtimeBinding:string};
type GoogleSuiteStatus={architecture:'primary_google_suite_onboarding_bplus_v1';primaryAccount:{email:string;principalId:string;identityLinked:boolean};services:SuiteService[];nextService:string;tokenPolicy:{canonicalGrantTable:string;clientRef:string;singleRefreshTokenPerPrincipal:boolean;accessTokensPersisted:boolean};runtimeBoundaries:{mailMigration:string}};
type GoogleMailAccount={id:string;principalId:string;email:string;displayName:string;picture:string;accountRole:'primary'|'additional';status:'connected'};type GoogleMailSnapshot={provider:'google_gmail';connectEnabled:boolean;activeAccountId:string;account:GoogleMailAccount|null;accounts:GoogleMailAccount[];runtime:string};
type MailPlatformStatus={architecture:'provider_foundation_v1';runtime:'phase1_manual_only'|'provider_runtime_verified';tokenVault:{algorithm:'AES-256-GCM';keySecret:'server_side_only';configured?:boolean;selfTestPassed:boolean};queue:{table:'mail_jobs_v2';jobTypes:string[];idempotency:string;workersActive:boolean};providers:{google:ProviderReadiness;microsoft:ProviderReadiness};selfTests:Array<{id:string;passed:boolean}>};
type Bootstrap={items:MailItem[];resume:ResumeState;metrics:Metrics;notificationPreference:NotificationPreference;mailAccounts:MailAccount[];accountPolicy:{autoLinkPrimaryMail:boolean;allowAdditionalMailAccounts:boolean;mailboxAuthorization:'required'};provider:{connected:boolean;manualImport:true;analysis:'deterministic-cited-v1';highRiskSend:false;notificationDelivery:'not_connected'};platform:MailPlatformStatus;googleSuite?:GoogleSuiteStatus;googleMail?:GoogleMailSnapshot};
type Props={lang:Lang;tab:string;userId:string;/** Naam uit de sessie (audit 19.10 U-01: niet meer «Власник» voor iedereen). */userName?:string;sourceOrigin:string;tabContext:string;homeSignal:number;sessionReady:boolean;onFocusChange:(value:boolean)=>void};

const MAQUETTE_MAIL_TEKSTEN={
 uk:{
  accountsBoven:'ПОШТА · ОГЛЯД ПІДКЛЮЧЕНЬ',
  accountsVoor:'Усі поштові скриньки.',
  accountsCursief:'У спокійній рівновазі.',
  accountsBeschrijving:'Керуйте основними й додатковими скриньками, порогами важливих сповіщень і приватним додаванням листів у єдиному студійному просторі.',
  accountsPrimair:'Нова скринька',
  accountsSecundair:'До вхідних листів',
  statSkrinky:'Скриньок активних',
  statLokalni:'Локальних листів',
  statPorih:'Поріг сповіщень',
  railTitel:'На цій сторінці',
  railOndertitel:'Перетягніть до зручного краю',
  ankerGroepSecties:'Розділи сторінки',
  ankerGroepActies:'Швидкі дії',
  ankerBoven:'На початок',
  ankerAanbieders:'Постачальники',
  ankerGekoppeld:'Підключені скриньки',
  ankerImport:'Приватне додавання',
  ankerMeldingen:'Сповіщення',
  ankerUitleg:'Як це працює',
  ankerActieImport:'Додати лист вручну',
  ankerActieVernieuw:'Оновити список',
  ankerActieClassic:'Звичайна пошта',
  localBoven:'ПОШТА · КЕРОВАНИЙ ФРОНТ',
  localVoor:'Один лист за раз.',
  localCursief:'Без тиску й поспіху.',
  localBeschrijving:'Локальний простір спокійного опрацювання пошти з цитованим викладом, вибором рівня сил і збереженням чернеток.',
  localPrimair:'Додати лист',
  localSecundair:'Звичайна пошта',
  statCherga:'У черзі зараз',
  statZadachi:'Завдань створено',
  contactsBoven:'ПОШТА · ДОВІРА ДО АДРЕС',
  contactsVoor:'Контакти й відправники.',
  contactsCursief:'Прозора перевірка джерел.',
  contactsBeschrijving:'Перевіряйте походження листів за підписами доставки, офіційними доменами й власною базою підтверджених адрес.',
  contactsSecundair:'До вхідних листів',
 },
 nl:{
  accountsBoven:'E-MAIL · OVERZICHT VAN KOPPELINGEN',
  accountsVoor:'Al uw postbussen.',
  accountsCursief:'In rustige samenhang.',
  accountsBeschrijving:'Beheer uw primaire en extra postbussen, meldingsdrempels en eigen berichtinvoer in één heldere studioruimte.',
  accountsPrimair:'Nieuwe postbus',
  accountsSecundair:'Naar postvak IN',
  statSkrinky:'Actieve postbussen',
  statLokalni:'Lokale berichten',
  statPorih:'Meldingsdrempel',
  railTitel:'Op deze pagina',
  railOndertitel:'Sleep naar een gewenste rand',
  ankerGroepSecties:'Onderdelen',
  ankerGroepActies:'Snelle acties',
  ankerBoven:'Naar boven',
  ankerAanbieders:'Aanbieders',
  ankerGekoppeld:'Gekoppelde postbussen',
  ankerImport:'Eigen berichtinvoer',
  ankerMeldingen:'Meldingen',
  ankerUitleg:'Hoe het werkt',
  ankerActieImport:'Bericht toevoegen',
  ankerActieVernieuw:'Lijst vernieuwen',
  ankerActieClassic:'Gewone e-mail',
  localBoven:'E-MAIL · BEHEERSBARE WERKSTROOM',
  localVoor:'Eén bericht tegelijk.',
  localCursief:'Zonder druk of haast.',
  localBeschrijving:'Lokale ruimte voor rustige verwerking met brongedragen samenvatting, energiekeuze en veilige conceptopslag.',
  localPrimair:'Bericht toevoegen',
  localSecundair:'Gewone e-mail',
  statCherga:'Nu in de rij',
  statZadachi:'Taken bewaard',
  contactsBoven:'E-MAIL · AFZENDERVERTROUWEN',
  contactsVoor:'Contacten en afzenders.',
  contactsCursief:'Heldere broncontrole.',
  contactsBeschrijving:'Controleer de herkomst van berichten via bezorghandtekeningen, officiële domeinen en uw eigen lijst van bevestigde adressen.',
  contactsSecundair:'Naar postvak IN',
 },
} as const;

const emptyMetrics:Metrics={firstImportAt:0,firstActionAt:0,focusViews:0,taskConversions:0,snoozes:0,drafts:0,triageChanges:0};
const INITIAL_BOOTSTRAP:Bootstrap={items:[],resume:null,metrics:emptyMetrics,notificationPreference:{minimum:'action',updatedAt:0},mailAccounts:[],accountPolicy:{autoLinkPrimaryMail:true,allowAdditionalMailAccounts:true,mailboxAuthorization:'required'},provider:{connected:false,manualImport:true,analysis:'deterministic-cited-v1',highRiskSend:false,notificationDelivery:'not_connected'},platform:{architecture:'provider_foundation_v1',runtime:'phase1_manual_only',tokenVault:{algorithm:'AES-256-GCM',keySecret:'server_side_only',selfTestPassed:false},queue:{table:'mail_jobs_v2',jobTypes:[],idempotency:'sha256_owner_account_type_fingerprint',workersActive:false},providers:{google:{provider:'google_gmail',oauthConfigured:false,encryptionConfigured:false,pushConfigured:false,pushEndpointVerified:false,oauthImplemented:false,workersImplemented:false,runtimeEnabled:false,oauthStartAvailable:false,connectEnabled:false,syncEnabled:false,missing:['loading'],scopes:[]},microsoft:{provider:'microsoft_graph',oauthConfigured:false,encryptionConfigured:false,pushConfigured:false,pushEndpointVerified:false,oauthImplemented:false,workersImplemented:false,runtimeEnabled:false,oauthStartAvailable:false,connectEnabled:false,syncEnabled:false,missing:['loading'],scopes:[]}},selfTests:[]}};
const text=(lang:Lang,uk:string,nl:string)=>lang==='uk'?uk:nl;
const notificationName=(lang:Lang,value:NotificationLevel)=>value==='all'?text(lang,'Усі листи','Alle berichten'):value==='info'?text(lang,'Інфо, Чекаю та Дія','Info, Wachten en Actie'):value==='waiting'?text(lang,'Чекаю та Дія','Wachten en Actie'):value==='action'?text(lang,'Лише Дія — рекомендовано','Alleen Actie — aanbevolen'):text(lang,'Не показувати','Niet tonen');

const BOOTSTRAP_CACHE_PREFIX='tsv:mail-bootstrap-cache-v1:';
const mailBootstrapCacheSleutel=(userId:string)=>{if(!userId)return'';const r=huidigeRuimte();return`${BOOTSTRAP_CACHE_PREFIX}${r==='prive'?userId:ruimteSleutel(r,userId)}`};
const leesMailBootstrapCache=(userId:string):Bootstrap|null=>{const k=mailBootstrapCacheSleutel(userId);if(!k)return null;try{const raw=(typeof sessionStorage!=='undefined'&&sessionStorage.getItem(k))||(typeof localStorage!=='undefined'&&localStorage.getItem(k))||'';if(!raw)return null;const parsed=JSON.parse(raw)as Bootstrap;return parsed&&Array.isArray(parsed.items)?parsed:null}catch{return null}};
const schrijfMailBootstrapCache=(userId:string,waarde:Bootstrap)=>{const k=mailBootstrapCacheSleutel(userId);if(!k)return;try{const payload=JSON.stringify(waarde);if(typeof sessionStorage!=='undefined')sessionStorage.setItem(k,payload);if(typeof localStorage!=='undefined')localStorage.setItem(k,payload)}catch{}};

export default function MailFunctionalView({lang,tab,userId,userName,sourceOrigin,tabContext,homeSignal,sessionReady,onFocusChange}:Props){
 const isMaquette=useIsMaquette();
 const isKlassiek=useIsKlassiekMaquette();
 const taal:'uk'|'nl'=lang==='nl'?'nl':'uk';
 const mqTekst=MAQUETTE_MAIL_TEKSTEN[taal];
 const onthoudenStand=useOnthoudenVensters();
 const openVensters=useVensters();
 const koppelVensterOpen=onthoudenStand.vensters.some(v=>v.soort==='mail-koppelen'&&!(openVensters.find(x=>x.id===v.id)?.klein??v.klein));
 const [afzenderDialoogOpen,setAfzenderDialoogOpen]=useState(()=>typeof document!=='undefined'&&Boolean(document.documentElement.dataset.afzenderDialoogOpen));
 const [hubLeeg,setHubLeeg]=useState<boolean|null>(null);
 const [hubAantal,setHubAantal]=useState(0);
 const [actiefAnker,setActiefAnker]=useState('mail-sectie-aanbieders');

 const notify=(message:string,kind:'info'|'success'|'warning'|'error'='info')=>emitCanonicalNotice({text:message,kind,source:'mail'});
 const initialBootstrapCache=useMemo(()=>leesMailBootstrapCache(userId),[userId]);
 const [data,setData]=useState<Bootstrap>(initialBootstrapCache||INITIAL_BOOTSTRAP);/*useState<Bootstrap>(INITIAL_BOOTSTRAP)*/
 const [loading,setLoading]=useState(()=>!initialBootstrapCache);
 const [busy,setBusy]=useState(false);

 const [importOpen,setImportOpen]=useState(false);
 const [form,setForm]=useState({senderName:'',senderEmail:'',subject:'',body:''});
 const context={service:'mail',tabContext,sourceOrigin};

 useEffect(()=>{if(!userId)return;const gecachet=leesMailBootstrapCache(userId);if(gecachet){setData(current=>retainEqual(current,gecachet));setLoading(false)}},[userId]);

 useEffect(()=>{
  if(typeof window==='undefined')return;
  const bijAfzenderDialoog=()=>setAfzenderDialoogOpen(Boolean(document.documentElement.dataset.afzenderDialoogOpen));
  window.addEventListener('tsv:afzender-dialoog',bijAfzenderDialoog);
  return ()=>window.removeEventListener('tsv:afzender-dialoog',bijAfzenderDialoog);
 },[]);

 useEffect(()=>{if(tab!=='accounts')setHubLeeg(null)},[tab]);

 const springNaarSectie=useCallback((sectieId:string)=>{
  setActiefAnker(sectieId);
  if(sectieId==='actie:import'){setImportOpen(true);return;}
  if(sectieId==='actie:vernieuw'){invalidateMailAccountsSwrCache();void load(false,true);return;}
  if(sectieId==='actie:classic'){openClassicMail();return;}
  if(typeof document==='undefined')return;
  const doel=document.getElementById(sectieId);
  if(doel)doel.scrollIntoView({behavior:'smooth',block:'start'});
 },[]);

 const load=async(stil=false,force=false)=>{
  const gecachet=force?null:leesMailBootstrapCache(userId);
  if(gecachet){
   if(gecachet.googleMail)seedMailGoogleAccountsCache(context,gecachet.googleMail,userId);
   if(Array.isArray(gecachet.mailAccounts))seedMailAccountsListCache(context,{accounts:gecachet.mailAccounts,platform:gecachet.platform},userId);
  }
  if(!stil&&!gecachet&&!data.googleMail?.accounts?.length)setLoading(true);
  try{
   const raw=await loadMailBootstrapCached<Partial<Bootstrap>>(userId,context,async()=>{const response=await api.post('/api/owner/mail/bootstrap',context);return(response.data||{})as Partial<Bootstrap>;},force);
   const next:Bootstrap={
    ...INITIAL_BOOTSTRAP,
    ...raw,
    items:Array.isArray(raw.items)?raw.items:[],
    mailAccounts:Array.isArray(raw.mailAccounts)?raw.mailAccounts:[],
    metrics:{...emptyMetrics,...(raw.metrics||{})},
    notificationPreference:{minimum:raw.notificationPreference?.minimum??'action',updatedAt:Number(raw.notificationPreference?.updatedAt||0)},
    accountPolicy:{...INITIAL_BOOTSTRAP.accountPolicy,...(raw.accountPolicy||{})},
    provider:{...INITIAL_BOOTSTRAP.provider,...(raw.provider||{})},
    platform:{...INITIAL_BOOTSTRAP.platform,...(raw.platform||{})},
   };
   schrijfMailBootstrapCache(userId,next);
   setData(current=>retainEqual(current,next));
  }catch{
   if(!gecachet&&!data.googleMail?.accounts?.length)notify(text(lang,'Не вдалося відкрити поштовий фронт. Дані не втрачено.','De mailwerkruimte kon niet worden geopend. Er zijn geen gegevens verloren.'),'error');
  }finally{setLoading(false)}
 };
 useEffect(()=>{try{const url=new URL(location.href);if(url.searchParams.get('google_suite_callback')==='success'&&url.searchParams.get('google_suite_connected')==='mail'){invalidateMailAccountsSwrCache();notify(text(lang,'Gmail підключено. Останній лист — у картці облікового запису, без теми.','Gmail is gekoppeld. Het laatste bericht staat op de accountkaart, zonder onderwerp.'),'success');url.searchParams.delete('google_suite_callback');url.searchParams.delete('google_suite_connected');history.replaceState({},'',`${url.pathname}${url.search}${url.hash}`)}}catch{}},[lang]);
 useEffect(()=>{if(sessionReady)void load()},[userId,sessionReady]);useEffect(()=>{if(!sessionReady)return;return opRuimteWissel(()=>{const gecachet=leesMailBootstrapCache(userId);setData(gecachet||({...INITIAL_BOOTSTRAP,googleMail:undefined}));setLoading(!gecachet);void load(Boolean(gecachet))})},[sessionReady,userId]);useEffect(()=>()=>{onFocusChange(false)},[onFocusChange]);
 useEffect(()=>{onFocusChange(false)},[onFocusChange]);

 const importMail=async()=>{
  if(!form.body.trim())return;
  setBusy(true);
  try{
   const response=await api.post('/api/owner/mail/import',{...context,...form,receivedAt:Date.now()});
   const item=response.data.item as MailItem;
   setData(value=>({...value,items:[item,...value.items],metrics:(response.data.metrics||value.metrics) as Metrics}));
   setForm({senderName:'',senderEmail:'',subject:'',body:''});setImportOpen(false);
   notify(text(lang,'Один лист додано. Почати можна з найменшого кроку.','Eén bericht is toegevoegd. U kunt met de kleinste stap beginnen.'),'success');
  }catch{notify(text(lang,'Лист не вдалося додати.','Het bericht kon niet worden toegevoegd.'),'error')}finally{setBusy(false)}
 };
 // 20.10.2026 (opdracht van de eigenaar): elke tegel opent nu een ECHT venster uit de gezamenlijke laag — te minimaliseren,
 // en het blijft in het dok staan als de mens naar hub of cloud gaat (src/platform/VensterHerstel.tsx + migratie 0089).
 // Wat er IN dat venster gebeurt, bepaalt shared/mail-aanbieders.ts: Google-OAuth, Microsoft-OAuth, IMAP met app-wachtwoord,
 // of — zonder knop — de lijst van wat nog ontbreekt. Geen melding «ще не підтримується» meer waar een knop stond.
 const connectProvider=(provider:string)=>{const dienstNaam=mailAanbieder(provider)?.naam||provider;mailKoppelenOpenen(provider,`${text(lang,'Підключення','Koppelen')}: ${dienstNaam}`,'mail')};
 /* 21.10.2026: de aparte Microsoft-sectie voor extra accounts (select + e-mailveld + «Додати обліковий запис») was een dubbel van de tegel Outlook en is weg. De
    Microsoft-stromen (startMicrosoftConnection, disconnectMicrosoftAccount) staan nu in src/MailAccountsHub.tsx, bij «Підключені облікові записи»,
    met dezelfde routes (accounts/:id/connect/start, accounts/:id/disconnect) — en het koppelen zelf in het venster van de tegel Outlook. */

 const saveNotificationLevel=async(value:NotificationLevel)=>{setBusy(true);try{const response=await api.post('/api/owner/mail/notification-preferences/save',{...context,minimum:value});setData(current=>({...current,notificationPreference:response.data.notificationPreference as NotificationPreference,items:current.items.map(item=>({...item,notificationEligible:Boolean((response.data.eligibility||{})[item.id])}))}));notify(text(lang,'Поріг важливості збережено й синхронізовано з панеллю сповіщень.','De belangrijkheidsdrempel is bewaard en gesynchroniseerd met het meldingenpaneel.'),'success')}catch{notify(text(lang,'Не вдалося зберегти поріг сповіщень.','De meldingsdrempel kon niet worden bewaard.'),'error')}finally{setBusy(false)}};
 const openClassicMail=()=>{try{const url=new URL(location.href);url.pathname='/inbox';url.search='';url.hash='';history.pushState({},'',`${url.pathname}${url.search}${url.hash}`);window.dispatchEvent(new PopStateEvent('popstate'))}catch{}};

 const bootstrapAccountsAantal=(data.googleMail?.accounts?.length||0)+(data.mailAccounts?.filter(a=>a.status!=='disconnected').length||0);
 const accountsEmpty=hubLeeg!==null?hubLeeg:bootstrapAccountsAantal===0;
 const gekoppeldeTotaal=hubLeeg!==null?hubAantal:bootstrapAccountsAantal;
 const localOnboarded=!loading&&data.items.length>0;
 const modaalOpen=koppelVensterOpen||afzenderDialoogOpen||importOpen;

 const accountsAnkerItems=useMemo<ReadonlyArray<MaquetteAnkerItem>>(()=>[
  {
   id:'mail-groep-secties',
   label:mqTekst.ankerGroepSecties,
   icoon:<Inbox/>,
   kinderen:[
    {id:'mail-boven',label:mqTekst.ankerBoven,icoon:<ArrowUp/>},
    {id:'mail-sectie-aanbieders',label:mqTekst.ankerAanbieders,icoon:<Sparkles/>},
    {id:'mail-sectie-gekoppeld',label:mqTekst.ankerGekoppeld,icoon:<ShieldCheck/>,badge:gekoppeldeTotaal},
    {id:'mail-sectie-import',label:mqTekst.ankerImport,icoon:<Upload/>},
    {id:'mail-sectie-meldingen',label:mqTekst.ankerMeldingen,icoon:<Bell/>},
    {id:'mail-sectie-uitleg',label:mqTekst.ankerUitleg,icoon:<FileText/>},
   ],
  },
  {
   id:'mail-groep-acties',
   label:mqTekst.ankerGroepActies,
   icoon:<ListChecks/>,
   kinderen:[
    {id:'actie:import',label:mqTekst.ankerActieImport,icoon:<Plus/>},
    {id:'actie:vernieuw',label:mqTekst.ankerActieVernieuw,icoon:<RefreshCw/>},
    {id:'actie:classic',label:mqTekst.ankerActieClassic,icoon:<Inbox/>},
   ],
  },
 ],[mqTekst,gekoppeldeTotaal]);

 const onboarding=(
  <section className='mail-onboarding' data-compassionate-onboarding='three-steps'>
   <div className='mail-kicker'><Sparkles/>{text(lang,'Керована пошта','Beheerde post')}</div>
   {isMaquette && !isKlassiek && !modaalOpen && localOnboarded
     ? <h2>{text(lang,'Почнімо з одного листа','Laten we met één bericht beginnen')}</h2>
     : <h1>{text(lang,'Почнімо з одного листа','Laten we met één bericht beginnen')}</h1>}
   <p>{text(lang,'Не потрібно очищати всю пошту. Достатньо створити керований фронт роботи.','U hoeft niet uw hele mailbox leeg te maken. Eén beheersbare werkstroom is genoeg.')}</p>
   <ol>
    <li><Upload/><span><b>{text(lang,'Додайте один реальний лист','Voeg één echt bericht toe')}</b><small>{text(lang,'Текст зберігається у вашому приватному просторі.','De tekst wordt in uw privéruimte bewaard.')}</small></span></li>
    <li><Star/><span><b>{text(lang,'Оберіть рівень енергії','Kies uw energieniveau')}</b><small>{text(lang,'Інтерфейс не вимагатиме більше, ніж зараз посильно.','De interface vraagt niet meer dan nu haalbaar is.')}</small></span></li>
    <li><ListChecks/><span><b>{text(lang,'Побачте лише наступний крок','Zie alleen de volgende stap')}</b><small>{text(lang,'Без червоних лічильників і мови провини.','Zonder rode tellers of schuldtaal.')}</small></span></li>
   </ol>
   <div className='mail-onboarding-actions'>
    <button className='mail-primary' onClick={()=>setImportOpen(true)}><Upload/>{text(lang,'Додати один лист','Eén bericht toevoegen')}</button>
    <button type='button' onClick={openClassicMail}><Inbox/>{text(lang,'Повернутися до звичайної пошти','Terug naar gewone e-mail')}</button>
    
   </div>
  </section>
 );

 const accountView=(
  <section className='mail-provider-view' data-mail-provider-foundation='v1'>
   <div className='mail-kicker'><ShieldCheck/>{text(lang,'Підключення','Koppelingen')}</div>
   <div className='mail-account-intro'>{isMaquette && !isKlassiek && !modaalOpen && !accountsEmpty ? <h2>{text(lang,'Поштові облікові записи','E-mailaccounts')}</h2> : <h1>{text(lang,'Поштові облікові записи','E-mailaccounts')}</h1>}<p>{text(lang,'Керуйте основною поштою та додатковими адресами в одному місці.','Beheer uw primaire mailbox en extra adressen op één plek.')}</p></div><div className='mail-account-manager' data-mail-account-manager='canonical-v1'><MailAccountsHub lang={lang} userName={userName||''} ownerUserId={userId} onConnect={connectProvider} accounts={(data.googleMail?.accounts||[]).map(a=>({id:a.id,email:a.email,provider:'Google',status:a.status,accountRole:a.accountRole}))} tabContext={tabContext} sourceOrigin={sourceOrigin} onVeranderd={()=>{invalidateMailAccountsSwrCache();void load(false,true)}} onLeegVeranderd={setHubLeeg} onAantalVeranderd={setHubAantal} />
   {/* 05.11.2026 (ZOEKDIEP-001, стара помилка): de beheerweergave van MailWerkruimte (mode='accounts') werd nergens gerenderd. Alleen daar
       staan «Оновити доступ» (zoektoestemming van Gmail, mailSearchConsentRequired) en «Обрати» (actieve Gmail-postbus) — dus wie de zoektoegang
       moest bijwerken, kon dat nergens. Ingeklapt; vanzelf open als een account de toegang moet bijwerken. */}
   {data.googleMail?.accounts?.length?<details className='mail-gmail-beheer' data-mail-gmail-beheer='v1' open={(data.googleMail.accounts as Array<{mailSearchConsentRequired?:boolean}>).some(a=>a.mailSearchConsentRequired)||undefined}><summary title={text(lang,'Тут обирають активну Gmail-скриньку (її показує вкладка «Вхідні») і оновлюють доступ Google для пошуку в листах. Без оновленого доступу пошук у цій скриньці лишається неповним.','Hier kiest u de actieve Gmail-postbus (die toont het tabblad «Postvak IN») en werkt u de Google-toegang voor zoeken in berichten bij. Zonder bijgewerkte toegang blijft zoeken in deze postbus onvolledig.')}>{text(lang,'Gmail: активна скринька і доступ для пошуку','Gmail: actieve postbus en zoektoegang')}</summary><MailWerkruimte lang={lang} tab='inbox' mode='accounts' sourceOrigin={sourceOrigin} tabContext={tabContext} ownerUserId={userId} initialSnapshot={data.googleMail||null} bootstrapPending={loading}/></details>:null}
   </div>
   <div id='mail-sectie-import' className='mail-provider-card available'><Upload/><div><b>{text(lang,'Приватний ручний імпорт','Privé handmatige import')}</b><p>{text(lang,'Усі підключені скриньки, ручний імпорт і групування працюють в єдиному просторі пошти.','Alle gekoppelde postbussen, handmatige import en groepering werken in één gezamenlijke mailruimte.')}</p></div><button onClick={()=>setImportOpen(true)}>{text(lang,'Додати лист','Bericht toevoegen')}</button></div>
   <div id='mail-sectie-meldingen' className='mail-notification-card' data-mail-notification-threshold={data.notificationPreference?.minimum??'action'}><Bell/><div><b>{text(lang,'Сповіщення для цієї пошти','Meldingen voor deze mailbox')}</b><p>{text(lang,'Виберіть рівень важливості та детальні правила сповіщень про відповіді, вкладення і спливання у єдиній панелі.', 'Kies het belangrijkheidsniveau en gedetailleerde meldingen voor antwoorden, bijlagen en pop-ups in het meldingenpaneel.')}</p><label>{text(lang,'Мінімальний рівень','Minimum niveau')}<select value={data.notificationPreference?.minimum??'action'} disabled={busy} onChange={event=>void saveNotificationLevel(event.target.value as NotificationLevel)}>{(['all','info','waiting','action','none'] as NotificationLevel[]).map(value=><option key={value} value={value}>{notificationName(lang,value)}</option>)}</select></label><button type='button' className='mail-notification-flex-btn' data-qa-id='mail-open-flex-instellingen' onClick={()=>openMeldingInstellingenVenster('mail')}>{text(lang,'Гнучкі налаштування сповіщень пошти','Flexibele e-mailmeldingen instellen')}</button><small><ShieldCheck/>{text(lang,'Детальні сповіщення про вхідні листи та відповіді працюють через загальний центр сповіщень.', 'Gedetailleerde meldingen voor inkomende berichten en antwoorden werken via het centrale meldingenpaneel.')}</small></div></div>
   <details className='mail-metrics'><summary>{text(lang,'Мій спокійний прогрес','Mijn rustige voortgang')}</summary><div><span>{text(lang,'Focus відкрито','Focus geopend')}<b>{data.metrics?.focusViews??0}</b></span><span>{text(lang,'Створено задач','Taken gemaakt')}<b>{data.metrics?.taskConversions??0}</b></span><span>{text(lang,'Збережено чернеток','Concepten bewaard')}<b>{data.metrics?.drafts??0}</b></span><span>{text(lang,'Відкладено','Uitgesteld')}<b>{data.metrics?.snoozes??0}</b></span></div></details>
  </section>
 );

 // Інваріант маршрутизації робочої поверхні: єдиний поштовий контур для всіх підключених провайдерів без окремої вкладки local.
 let body;
 const standardMailSurface=tab!=='accounts'&&tab!=='contacts';
 if(tab==='accounts')body=accountView;
 else if(tab==='contacts')body=<Suspense fallback={null}><ContactenWeergave lang={lang}/></Suspense>;
 else if(standardMailSurface)body=<MailWerkruimte lang={lang} tab={tab==='local'?'inbox':tab} sourceOrigin={sourceOrigin} tabContext={tabContext} ownerUserId={userId} homeSignal={homeSignal} initialSnapshot={data.googleMail||null} bootstrapPending={loading} onSnapshotChange={next=>setData(current=>{const bijgewerkt:Bootstrap={...current,googleMail:{...(current.googleMail||next),...next,runtime:current.googleMail?.runtime||'verified'}};schrijfMailBootstrapCache(userId,bijgewerkt);return retainEqual(current,bijgewerkt)})}/>;

 const maquetteSpeciaal=isMaquette&&!standardMailSurface;
 const maquetteBoven=!maquetteSpeciaal||isKlassiek||modaalOpen?null:tab==='accounts'?(
  accountsEmpty?null:(
   <>
    <MaquetteHeld
     id='mq-mail-accounts-held'
     dienst='mail'
     modus='volledig'
     lang={taal}
     opslagSleutel='mail-accounts'
     bovenregel={mqTekst.accountsBoven}
     titelVoor={mqTekst.accountsVoor}
     titelCursief={mqTekst.accountsCursief}
     beschrijving={mqTekst.accountsBeschrijving}
     primair={{label:mqTekst.accountsPrimair,onClick:()=>springNaarSectie('mail-sectie-aanbieders'),icoon:'+'}}
     secundair={{label:mqTekst.accountsSecundair,onClick:openClassicMail}}
     statistieken={[
      {waarde:gekoppeldeTotaal,label:mqTekst.statSkrinky},
      {waarde:data.items.length,label:mqTekst.statLokalni},
      {waarde:notificationName(lang,data.notificationPreference?.minimum??'action'),label:mqTekst.statPorih},
     ]}
    />
    <MaquetteAnkerRail
     lang={taal}
     titel={mqTekst.railTitel}
     ondertitel={mqTekst.railOndertitel}
     items={accountsAnkerItems}
     actief={actiefAnker}
     onKies={springNaarSectie}
     opslagSleutel='mail-accounts'
    />
   </>
  )
 ):tab==='contacts'?(
  <MaquetteHeld
   id='mq-mail-contacts-held'
   dienst='mail'
   modus='compact'
   kopNiveau={2}
   lang={taal}
   opslagSleutel='mail-contacts'
   bovenregel={mqTekst.contactsBoven}
   titelVoor={mqTekst.contactsVoor}
   titelCursief={mqTekst.contactsCursief}
   beschrijving={mqTekst.contactsBeschrijving}
   secundair={{label:mqTekst.contactsSecundair,onClick:openClassicMail}}
  />
 ):null;

 return <div id='mail-boven' className={`mail-functional${loading?' mail-initial-loading':''}${standardMailSurface?' google-workspace-active':''}${maquetteSpeciaal?' mq-schil':''}`} data-mq-dienst={maquetteSpeciaal?'mail':undefined}>
  {maquetteBoven}
  {body}
  {/* «Контакти й відправники»: start de volledige controle automatisch één keer en toont de voortgang (Пауза / Зупинити). */}
  <Suspense fallback={null}>{sessionReady&&<ContactenScanMelding lang={lang} actief={tab!=='contacts'}/>}</Suspense>

  {importOpen&&<div className='mail-dialog-backdrop' role='presentation'><section className='mail-import-dialog' role='dialog' aria-modal='true' aria-labelledby='mail-import-title'><header><div><small>{text(lang,'Приватний ручний імпорт','Privé handmatige import')}</small><h2 id='mail-import-title'>{text(lang,'Додати один лист','Eén bericht toevoegen')}</h2></div><button onClick={()=>setImportOpen(false)}><X/></button></header><label>{text(lang,'Ім’я відправника','Naam afzender')}<input value={form.senderName} onChange={event=>setForm(value=>({...value,senderName:event.target.value}))} maxLength={200}/></label><label>{text(lang,'Email відправника','E-mail afzender')}<input type='email' value={form.senderEmail} onChange={event=>setForm(value=>({...value,senderEmail:event.target.value}))} maxLength={320}/></label><label>{text(lang,'Тема','Onderwerp')}<input value={form.subject} onChange={event=>setForm(value=>({...value,subject:event.target.value}))} maxLength={500}/></label><label>{text(lang,'Текст листа','Tekst van het bericht')}<textarea value={form.body} onChange={event=>setForm(value=>({...value,body:event.target.value}))} rows={12} maxLength={80000} required/></label><p><ShieldCheck/>{text(lang,'Текст зберігається як plain text у вашому приватному обліковому записі. Він не надсилається зовнішній AI-моделі.','De tekst wordt als platte tekst in uw privéaccount bewaard en niet naar een extern AI-model gestuurd.')}</p><button className='mail-primary' disabled={busy||!form.body.trim()} onClick={()=>void importMail()}><Upload/>{text(lang,'Зберегти й розібрати','Bewaren en analyseren')}</button></section></div>}
 </div>;
}
