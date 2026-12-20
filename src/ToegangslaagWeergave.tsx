import {useEffect,useMemo,useRef,useState} from 'react';
import {api} from './platform/client';
import {leesVergeten,swrPost} from './lees-cache';
import {ecosystemTabContext} from './tab-context';
import './toegangslaag.css';

import {t,type Lang} from './toegangslaag-teksten';
import {AccessPlanePanels} from './toegangslaag-panelen';
import {lazy,Suspense} from 'react';
import {magHerstelcodesHervatten} from './herstel/hervat-plek'; /* IDENTITEIT-015 (C2) */
import {useAanmeldVnextStaat} from './aanmeld-vnext/aanmeld-vlag'; /* UI-015: de vlag kiest alleen de PRESENTATIE van het methods-tabblad */
const AanmeldVnextPanelen=lazy(()=>import('./aanmeld-vnext/AanmeldVnextPanelen'));
const TelegramSectie=lazy(()=>import('./telegram-aanmelden/TelegramSectie')); /* TELEGRAM-AANMELDEN v1: alleen met vlag telegram-aanmelden-v1 */
const ApparaatSectie=lazy(()=>import('./apparaat-bevestiging/InstellingenSectie')); /* APPARAAT-001: alleen met vlag apparaat-bevestiging-v1 */
import {useTelegramVlag} from './telegram-aanmelden/vlag';
import {useApparaatVlag} from './apparaat-bevestiging/vlag'; /* APPARAAT-001 */
import {bevestigToegang,metHervat,neemHervat,stapOpUitleg} from './platform/stap-op';
import {aanmeldPauzeBericht,leesAanmeldPauze} from './aanmeld-pauze';
import {foutNaarTekst} from './weigeringen'; /* IDENTITEIT-014: зрозумілі відмови замість одного загального тексту */
import {meldToegangGewijzigd,opToegangGewijzigd} from './toegang-gewijzigd'; /* IDENTITEIT-015: окремі екземпляри панелі не розходяться */
type Method={id:string;enabled:boolean;configured:boolean;bound?:boolean;status:string;honest?:string};
type Factor={id:string;enabled:boolean;enrolled:boolean;status:string;honest?:string;remaining?:number;phone?:string;count?:number;createdAt?:number;bekekenOp?:number};
type Binding={id:string;method:string;email:string;status:string;providerSubject?:string};
type Snapshot={
  architecture:string;
  contour:{clientId:string;redirectUri:string;credentialsConfigured:boolean;source:string;hasVaultOverride:boolean;hasPlatformSecret:boolean;missing:string[];lockProtected:boolean;updatedAt:number};
  policy:{enabled:Record<string,boolean>;mfa:'optional'|'required'};
  methods:Method[];
  factors:Factor[];
  bindings:Binding[];
  webauthn?:Array<{id:string;label:string}>;
  usableCount:number;
  lockout:{protected:boolean;reason:string};
  password:{configured:boolean;mustChange:boolean};
  phone?:{configured:boolean;verified:boolean;value:string};
  totp:{enrolled:boolean};
  admin?:boolean;
};

const blank=():Snapshot=>({
  architecture:'access-plane-v1',
  contour:{clientId:'',redirectUri:'https://id.tarasevych.com/',credentialsConfigured:false,source:'missing',hasVaultOverride:false,hasPlatformSecret:false,missing:['GOOGLE_OAUTH_CLIENT_SECRET'],lockProtected:false,updatedAt:0},
  policy:{enabled:{google:true,password:true},mfa:'optional'},
  methods:[
    {id:'google',enabled:true,configured:false,bound:false,status:'not_configured'},
    {id:'password',enabled:true,configured:false,bound:false,status:'not_configured'},
    {id:'email_code',enabled:true,configured:false,bound:false,status:'not_configured',honest:'needs_email_contour'},
    {id:'microsoft',enabled:false,configured:false,bound:false,status:'not_configured',honest:'needs_provider_contour'},
    {id:'apple',enabled:false,configured:false,bound:false,status:'not_configured',honest:'needs_provider_contour'},
    {id:'facebook',enabled:false,configured:false,bound:false,status:'not_configured',honest:'needs_provider_contour'},
    {id:'phone',enabled:false,configured:false,bound:false,status:'not_configured',honest:'needs_sms_contour'}
  ],
  factors:[
    {id:'totp',enabled:true,enrolled:false,status:'not_enrolled'},
    {id:'recovery',enabled:true,enrolled:false,status:'not_enrolled',remaining:0},
    {id:'passkey',enabled:true,enrolled:false,status:'not_enrolled',count:0},
    {id:'sms',enabled:false,enrolled:false,status:'not_configured',honest:'needs_sms_contour'},
    {id:'push',enabled:false,enrolled:false,status:'not_configured',honest:'needs_push_channel'},
    {id:'webauthn',enabled:false,enrolled:false,status:'disabled_until_verified',honest:'webauthn_verification_not_implemented'}
  ],
  bindings:[],
  usableCount:0,
  lockout:{protected:true,reason:'LAST_LOGIN_METHOD_PROTECTED'},
  password:{configured:false,mustChange:false},
  totp:{enrolled:false}
});

// Before the snapshot arrives nothing is known yet, so the seed must not claim
// a method is missing. A failed first load falls back to blank() in the catch.
const pending=():Snapshot=>{
  const base=blank();
  return {...base,methods:base.methods.map(item=>({...item,status:'loading'})),factors:base.factors.map(item=>({...item,status:'loading'}))};
};

const sessionBody=()=>({service:new URLSearchParams(location.search).get('service')||'identity',tabContext:ecosystemTabContext(),sourceOrigin:location.origin});
// IDENTITEIT-014: onKies — перехід до іншого розділу облікового запису з огляду й сценаріїв відновлення (onNavigate центру налаштувань).
export default function AccessPlaneView({tab,lang,mode='identity',onKies}:{tab:string;lang:Lang;mode?:'identity'|'admin';onKies?:(sectie:string)=>void}){
  const alleen=mode==='identity'&&['methods','security','recovery'].includes(tab)?tab as 'methods'|'security'|'recovery':undefined;
  const telegramAan=useTelegramVlag();
  const apparaatAan=useApparaatVlag(); /* APPARAAT-001 */
  const {aan:aanmeldVnext,klaar:aanmeldVnextKlaar}=useAanmeldVnextStaat(); /* alleen 'methods'; «Безпека» en «Відновлення» blijven op het bestaande formulier */
  const[data,setData]=useState<Snapshot>(pending());
  const[notice,setNotice]=useState('');
  const[busy,setBusy]=useState(false);
  const[password,setPassword]=useState('');
  const[otpauth,setOtpauth]=useState('');
  const[secret,setSecret]=useState('');
  const[code,setCode]=useState('');
  const[recovery,setRecovery]=useState<string[]>([]);
  const[tempPassword,setTempPassword]=useState('');
  // IDENTITEIT-014: один і той самий об'єкт контексту між рендерами — інакше каталог способів входу перезапитував стан на кожен клік.
  const context=useMemo(()=>sessionBody(),[tab,mode]);

  const actiefRef=useRef(true);
  useEffect(()=>{actiefRef.current=true;return()=>{actiefRef.current=false;};},[]);

  const load=async(alleenVers=false)=>{
    try{
      if(mode==='identity'){
        await swrPost<Partial<Snapshot>>(
          '/api/owner/access/snapshot',
          sessionBody(),
          vers=>{if(actiefRef.current&&vers){setData({...blank(),...vers});setNotice('');}},
          {alleenVers}
        );
        return;
      }
      const[snap,contour]=await Promise.all([
        api.post('/api/owner/access/snapshot',sessionBody()),
        api.post('/api/owner/google-contour',sessionBody()).catch(()=>null)
      ]);
      if(!actiefRef.current)return;
      if(snap?.data)setData({...blank(),...snap.data,contour:contour?.data?.contour||snap.data.contour});
      setNotice('');
    }catch{
      if(!actiefRef.current)return;
      setData(current=>current.methods.some(item=>item.status==='loading')?blank():current);
      setNotice(t(lang,'t13'));
    }
  };

  useEffect(()=>{void load();},[tab,mode,lang]);
  // IDENTITEIT-015 (aanmelden-sleutels): «Безпека», «Вхід» і «Відновлення» — окремі екземпляри; зміна в одному → інші перечитують стан.
  // Andere instanties lezen vers na een wijziging elders (bv. herstelcodes na het instellen van de authenticator in «Beveiliging»).
  const eigenId=useRef(`toegang-${Math.random().toString(36).slice(2)}`);
  const loadRef=useRef(load);loadRef.current=load;
  useEffect(()=>opToegangGewijzigd(eigenId.current,()=>{leesVergeten('/api/owner/access/snapshot');void loadRef.current(true);}),[]);

  const write=async(route:string,payload:Record<string,unknown>={})=>{
    setBusy(true);
    setNotice('');
    try{
      const response=await api.post(route,{...sessionBody(),...payload});
      if(response?.data?.otpauth){setOtpauth(String(response.data.otpauth));setSecret(String(response.data.secret||''));}
      if(Array.isArray(response?.data?.recoveryCodes))setRecovery(response.data.recoveryCodes);
      /* IDENTITEIT-014 (давня вада): ключ і otpauth лишалися в пам'яті й на екрані після підтвердження чи вимкнення. */
      if(/\/totp\/(confirm|disable)$/.test(route)){setOtpauth('');setSecret('');}
      if(response?.data?.temporaryPassword)setTempPassword(String(response.data.temporaryPassword));
      if(response?.data?.methods||response?.data?.contour)setData(current=>({...current,...response.data,contour:response.data.contour||current.contour}));
      leesVergeten('/api/owner/access/snapshot');
      leesVergeten('/api/owner/access/recovery/overzicht');
      await load(true);
      meldToegangGewijzigd(eigenId.current,route);
      setPassword('');
      setCode('');
    }catch(caught){
      const pauze=leesAanmeldPauze(caught);
      if(pauze.isPauze){
        setNotice(aanmeldPauzeBericht(pauze.seconden,lang,'bevestig',{maxAttempts:pauze.maxAttempts,windowSec:pauze.windowSec}).melding);
      }else{
        const message=String((caught as{response?:{data?:{error?:string}}})?.response?.data?.error||'');
        const paar=foutNaarTekst(caught);
        setNotice(
          message==='LAST_LOGIN_METHOD_PROTECTED'?t(lang,'t14'):
          message==='GOOGLE_CONTOUR_LAST_SECRET_PROTECTED'?t(lang,'t15'):
          message==='STEP_UP_REQUIRED'?stapOpUitleg():
          paar?(lang==='nl'?paar[1]:paar[0]):
          /TOTP|CODE/.test(message)?t(lang,'t20'):
          t(lang,'t16')
        );
      }
    }
    setBusy(false);
  };

  // Nieuwe herstelcodes. Met TOTP: venster «Підтвердіть доступ» met alleen passkey of de huidige TOTP-code (de server eist dat
  // zelf: Google of een herstelcode tellen hier niet). Zonder TOTP: gewone step-up via client.ts; kiest de gebruiker Google,
  // dan wordt «herstelcodes maken» na terugkeer automatisch hervat.
  const nieuweHerstelcodes=async()=>{
    setNotice('');
    const ctx=sessionBody();
    if(data.totp?.enrolled||data.factors.find(item=>item.id==='totp')?.enrolled){
      const uit=await bevestigToegang({service:ctx.service,tabContext:ctx.tabContext,post:(url,body)=>api.post(url,body),toegestaan:['passkey','totp'],codeTerug:true,actie:'herstelcodes-nieuw'});
      if(!uit.ok)return;
      await write('/api/owner/access/recovery/rotate',uit.methode==='totp'&&uit.code?{code:uit.code}:{});
      return;
    }
    await metHervat({actie:'herstelcodes-maken'},()=>write('/api/owner/access/recovery/rotate',{}));
  };
  // TOTP uitschakelen: de server eist de huidige TOTP-code of een ongebruikte herstelcode (geen passkey, geen Google).
  const totpUitschakelen=async()=>{
    setNotice('');
    const ctx=sessionBody();
    const uit=await bevestigToegang({service:ctx.service,tabContext:ctx.tabContext,post:(url,body)=>api.post(url,body),toegestaan:['totp','herstelcode'],codeTerug:true,actie:'totp-uitschakelen'});
    if(uit.ok&&uit.code)await write('/api/owner/access/totp/disable',{code:uit.code});
  };
  // IDENTITEIT-014: автентифікатор замінити (новий телефон). Маршрут сам перевіряє чинний код або код відновлення, тож вікно лише
  // повертає код; сильне підтвердження доступу client.ts попросить окремо (403 STEP_UP_STRONG_REQUIRED) і повторить запит із тим самим тілом.
  // Authenticator vervangen: eerst de huidige code (de route controleert hem zelf), daarna vraagt client.ts de sterke bevestiging.
  const totpVervangen=async()=>{
    setNotice('');
    const ctx=sessionBody();
    const uit=await bevestigToegang({service:ctx.service,tabContext:ctx.tabContext,post:(url,body)=>api.post(url,body),toegestaan:['totp','herstelcode'],codeTerug:true,actie:'totp-wijzigen'});
    if(uit.ok&&uit.code)await write('/api/owner/access/totp/start',{currentCode:uit.code});
  };
  // Заміну не підтверджено: прибрати новий ключ з екрана; старий автентифікатор діє далі, недороблений новий сервер забуде за 15 хв.
  const totpVervangenStoppen=()=>{setOtpauth('');setSecret('');setCode('');};
  const hervat=useRef(false);
  useEffect(()=>{
    /* IDENTITEIT-015 (C2): лише екземпляр із секцією «Коди відновлення» — інакше нові коди губилися в стані «Способів входу» */
    if(hervat.current||!magHerstelcodesHervatten(alleen)||data.factors.some(item=>item.status==='loading'))return;
    hervat.current=true;
    if(neemHervat('herstelcodes-maken'))void nieuweHerstelcodes();
  },[data]);// eslint-disable-line react-hooks/exhaustive-deps
  const recoverySaved=async()=>{await write('/api/owner/access/recovery/bekeken');setRecovery([]);};
  const telegram=tab==='methods'&&mode==='identity'&&(telegramAan||apparaatAan)?<Suspense fallback={null}>{telegramAan&&<TelegramSectie lang={lang}/>}{apparaatAan&&<ApparaatSectie lang={lang}/>}</Suspense>:null;
  const skelet=<div className='tsv-skelet' role='status' aria-live='polite' aria-busy='true' style={{padding:'16px'}}>{lang==='nl'?'Laden…':'Завантаження…'}</div>;
  if(tab==='methods'&&mode==='identity'&&!aanmeldVnextKlaar){
    return <div className='ia-methoden-stapel'>{skelet}</div>;
  }
  if(tab==='methods'&&aanmeldVnext&&mode==='identity'){
    return <div className='ia-methoden-stapel'><Suspense fallback={skelet}><AanmeldVnextPanelen alleen={alleen} tab={tab} lang={lang} data={data} busy={busy} notice={notice} password={password} setPassword={setPassword} otpauth={otpauth} secret={secret} code={code} setCode={setCode} recovery={recovery} tempPassword={tempPassword} context={context} load={load} write={write} nieuweHerstelcodes={nieuweHerstelcodes} totpUitschakelen={totpUitschakelen} recoverySaved={recoverySaved} telegramSectie={telegramAan&&tab==='methods'&&mode==='identity'} onKies={onKies} adminWeergave={false}/></Suspense>{telegram}</div>;
  }
  const panelen=<AccessPlanePanels alleen={alleen} tab={tab} lang={lang} data={data} busy={busy} notice={notice} password={password} setPassword={setPassword} otpauth={otpauth} secret={secret} code={code} setCode={setCode} recovery={recovery} tempPassword={tempPassword} context={context} load={load} write={write} nieuweHerstelcodes={nieuweHerstelcodes} totpUitschakelen={totpUitschakelen} recoverySaved={recoverySaved} totpVervangen={totpVervangen} totpVervangenStoppen={totpVervangenStoppen} adminWeergave={mode!=='identity'} telegramSectie={telegramAan&&tab==='methods'&&mode==='identity'} onKies={onKies}/>;
  return telegram?<div className='ia-methoden-stapel'>{panelen}{telegram}</div>:panelen;
}
