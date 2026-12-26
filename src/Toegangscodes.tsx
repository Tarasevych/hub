// «Коди доступу для інших / Toegangscodes voor anderen» op id.tarasevych.com/methods (RUNBOOK §13.11). De eigenaar van de site, en
// (IDENTITEIT-015) een goedgekeurd account met de vlag gastcodes-iedereen — de server beslist; zonder recht een uitleg + weg naar «Delen».
// Maken (sterke bevestiging): naam, privénotitie, scope uit de allowlist van de server (alleen lezen), verloop (безстроково / 1 год /
// 1 день / 7 днів / 30 днів / eigen datum en tijd), eenmalig of herbruikbaar met optioneel maximum. De code verschijnt één keer
// (kopiëren, QR, deellink). Lijst met status, verloop, gebruik, laatste gebruik en uitklapbare geschiedenis van elk gebruik en elke
// actie. Intrekken met reden (gastsessies meteen weg), verloop korter (vrij) of langer (sterke bevestiging). Alleen UA + NL.
import {useEffect,useRef,useState} from 'react';
import {verborgenVoorAi} from './menselijke-actie'; // SEC-002 extensie-09 (g10a-3): eenmalige geheimen leest de AI-extensie niet
import {Check,ChevronDown,Clock,Copy,History,KeyRound,Link2,Plus,Share2,Ticket,Users,X} from 'lucide-react';
import IcoonActieKnop from './ontwerp/IcoonActieKnop';
import {Qr} from './platform/Qr'; // IDENTITEIT-014: спільний QR (той самий і для ключа автентифікатора)
import {api} from './platform/client';
import {swrPost} from './lees-cache';
import {foutCode} from './platform/webauthn';
import {InfoTip} from './InfoTip';
import {NotitieVeld,RedenVeld,apparaatTekst,redenOk,tijdTekst,useNotities} from './ToegangContext';
import type {Lang} from './toegangslaag-teksten';
import {weigeringZin} from '../shared/weigering-tekst';

const tr=(lang:Lang,uk:string,nl:string)=>lang==='nl'?nl:uk;
type Scope={id:string;uk:string;nl:string};
type Log={soort:string;op:string;detail:Record<string,unknown>;apparaat:string|null;ipKort:string|null;sessie:string|null};
type Sessie={id:string;gestartOp:string;laatstActiefOp:string;verlooptOp:string;apparaat:string|null;ipKort:string|null;actief:boolean};
export type Code={id:string;naam:string;codeHint:string;scopes:string[];eenmalig:boolean;maxGebruik:number|null;gebruikt:number;verlooptOp:string|null;aangemaaktOp:string;
  laatstGebruiktOp:string|null;laatstApparaat:string|null;laatstIpKort:string|null;ingetrokkenOp:string|null;ingetrokkenReden:string|null;ingetrokkenDoor:string|null;
  status:'actief'|'gebruikt'|'verlopen'|'ingetrokken';geschiedenis:Log[];sessies:Sessie[]};
type Lijst={codes:Code[];scopes:Scope[];nooit:Array<{uk:string;nl:string}>;presets:string[]};
type Verloop={soort:'nooit'}|{soort:'preset';preset:string}|{soort:'datum';tot:string};

const STATUS:Record<Code['status'],[string,string,string]>={
  actief:['Діє','Actief','good'],gebruikt:['Використано','Gebruikt','muted'],verlopen:['Закінчився','Verlopen','muted'],ingetrokken:['Відкликано','Ingetrokken','warn'],
};
const PRESET:Record<string,[string,string]>={'1u':['1 година','1 uur'],'1d':['1 день','1 dag'],'7d':['7 днів','7 dagen'],'30d':['30 днів','30 dagen']};
const LOG:Record<string,[string,string]>={
  aangemaakt:['Код створено','Code gemaakt'],ingewisseld:['Гість увійшов із кодом','Gast kwam binnen met de code'],actie:['Гість переглянув','Gast bekeek'],
  geweigerd:['Відмовлено','Geweigerd'],gewijzigd:['Строк змінено','Verloop gewijzigd'],ingetrokken:['Код відкликано','Code ingetrokken'],
  'sessie-ingetrokken':['Гостьову сесію завершено','Gastsessie beëindigd'],uitgelogd:['Гість вийшов','Gast uitgelogd'],
};
const FOUT:Record<string,[string,string]>={
  NAAM_VEREIST:['Вкажіть назву, наприклад «Для Олени».','Geef een naam, bijvoorbeeld «Voor Olena».'],NAAM_TE_LANG:['Назва задовга (максимум 80 символів).','De naam is te lang (maximaal 80 tekens).'],
  SCOPE_VEREIST:['Оберіть, що людина зможе переглядати.','Kies wat de persoon mag bekijken.'],SCOPE_NIET_TOEGESTAAN:['Такий доступ не дозволено.','Deze toegang is niet toegestaan.'],
  VERLOOP_TE_KORT:['Дата має бути щонайменше через 5 хвилин.','De datum moet minstens 5 minuten in de toekomst liggen.'],VERLOOP_TE_LANG:['Не довше ніж на рік.','Niet langer dan een jaar.'],
  VERLOOP_ONGELDIG:['Оберіть строк дії.','Kies een geldigheid.'],MAX_GEBRUIK_ONGELDIG:['Кількість використань: від 1 до 1000.','Aantal keer: van 1 tot 1000.'],
  TE_VEEL_CODES:['Забагато активних кодів (максимум 50). Відкличте непотрібні.','Te veel actieve codes (maximaal 50). Trek overbodige in.'],
  STEP_UP_STRONG_REQUIRED:['Потрібне підтвердження ключем доступу, кодом із застосунку або кодом відновлення.','Bevestiging met passkey, app-code of herstelcode is nodig.'],
  STEP_UP_REQUIRED:['Потрібне додаткове підтвердження.','Extra bevestiging is nodig.'],REDEN_TE_KORT:['Причина: щонайменше 10 символів.','Reden: minstens 10 tekens.'],
  AL_INGETROKKEN:['Код уже відкликано.','De code is al ingetrokken.'],RATE_LIMITED:['Забагато спроб. Зачекайте.','Te veel pogingen. Even wachten.'],
};
const foutTekst=(lang:Lang,c:string)=>FOUT[c]?tr(lang,FOUT[c][0],FOUT[c][1]):weigeringZin(lang,c)??tr(lang,`Не вдалося (${c||'немає зв’язку'}).`,`Mislukt (${c||'geen verbinding'}).`);
const lokaal=(d:Date)=>{const p=(n:number)=>String(n).padStart(2,'0');return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;};
const scopeTekst=(lang:Lang,scopes:Scope[],id:string)=>{const s=scopes.find(x=>x.id===id);return s?tr(lang,s.uk,s.nl):id;};
const gebruikTekst=(lang:Lang,c:Code)=>{const max=c.eenmalig?1:c.maxGebruik;return max?tr(lang,`${c.gebruikt} з ${max}`,`${c.gebruikt} van ${max}`):tr(lang,`${c.gebruikt} раз(и)`,`${c.gebruikt}×`);};

function VerloopKiezer({lang,waarde,zet,presets,metNooit=true,groep='verloop'}:{lang:Lang;waarde:Verloop;zet:(v:Verloop)=>void;presets:string[];metNooit?:boolean;groep?:string}){
  const min=lokaal(new Date(Date.now()+6*60000)),max=lokaal(new Date(Date.now()+365*86400000));
  return <div className='toegangscode-verloop' role='radiogroup' aria-label={tr(lang,'Строк дії','Geldigheid')}>
    {metNooit&&<label className='toegangscode-keuze'><input type='radio' name={groep} checked={waarde.soort==='nooit'} onChange={()=>zet({soort:'nooit'})}/><span>{tr(lang,'Безстроково','Onbeperkt')}</span></label>}
    {presets.map(p=><label key={p} className='toegangscode-keuze'><input type='radio' name={groep} checked={waarde.soort==='preset'&&waarde.preset===p} onChange={()=>zet({soort:'preset',preset:p})}/><span>{PRESET[p]?tr(lang,PRESET[p][0],PRESET[p][1]):p}</span></label>)}
    <label className='toegangscode-keuze'><input type='radio' name={groep} checked={waarde.soort==='datum'} onChange={()=>zet({soort:'datum',tot:lokaal(new Date(Date.now()+86400000))})}/><span>{tr(lang,'Своя дата й час','Eigen datum en tijd')}</span></label>
    {waarde.soort==='datum'&&<input type='datetime-local' data-verloop-datum min={min} max={max} value={waarde.tot} onChange={e=>zet({soort:'datum',tot:e.target.value})} aria-label={tr(lang,'Діє до','Geldig tot')}/>}
  </div>;
}
const verloopVoorServer=(v:Verloop)=>v.soort==='datum'?{soort:'datum',tot:new Date(v.tot).toISOString()}:v;

export function Toegangscodes({lang,context}:{lang:Lang;context:Record<string,unknown>}){
  const[data,setData]=useState<Lijst|null>(null);
  const[geenToegang,setGeenToegang]=useState(false);
  const[fout,setFout]=useState('');
  const[bezig,setBezig]=useState('');
  const[nieuw,setNieuw]=useState<null|{naam:string;notitie:string;scopes:string[];verloop:Verloop;gebruik:'eenmalig'|'herbruikbaar';max:string}>(null);
  const[getoond,setGetoond]=useState<null|{code:string;link:string;naam:string}>(null);
  const[melding,setMelding]=useState('');
  const handmatig=useRef<string[]>([]); /* IDENTITEIT-015: ручний вибір розділів, щоб «Лише вибрані» повертало саме його */
  const notities=useNotities(context);
  // Fase B1: bewaarde lijst meteen tonen, dan vers ophalen (alleen geheugen, per account); afbreken als de pagina verdwijnt.
  const laden=async(o:{signal?:AbortSignal;alleenVers?:boolean}={alleenVers:true})=>{try{await swrPost<Lijst&{beschikbaar?:boolean}>('/api/owner/access/toegangscodes/lijst',context,d=>{if(!d||typeof d!=='object')return;if(d.beschikbaar===false){setGeenToegang(true);return;}if(Array.isArray(d.codes))setData({...d,scopes:Array.isArray(d.scopes)?d.scopes:[],nooit:Array.isArray(d.nooit)?d.nooit:[],presets:Array.isArray(d.presets)?d.presets:[]});},o);}catch(c){if(foutCode(c)==='OWNER_REQUIRED')setGeenToegang(true);else setFout(foutTekst(lang,foutCode(c)));}};
  useEffect(()=>{const a=new AbortController();void laden({signal:a.signal});return()=>a.abort();},[]);// eslint-disable-line react-hooks/exhaustive-deps
  useEffect(()=>{if(location.hash==='#toegangscodes'&&data)window.setTimeout(()=>document.getElementById('toegangscodes')?.scrollIntoView({block:'start'}),80);},[!!data]);// eslint-disable-line react-hooks/exhaustive-deps
  // IDENTITEIT-015 (sleutels-gasten): не мовчки зникати — пояснити, чому блоку немає, і куди піти замість нього.
  if(geenToegang)return <section className='access-plane-section' id='toegangscodes' data-access-section='toegangscodes' data-toegangscodes-niet-beschikbaar>
    <header className='access-plane-section-head'><h2>{tr(lang,'Коди доступу для інших','Toegangscodes voor anderen')}</h2></header>
    <div className='access-plane-box'><p className='access-plane-hint-line'>{tr(lang,'Гостьові коди для вашого облікового запису не ввімкнено: код відкриває перегляд ваших даних без входу, тому цю функцію вмикає власник сайту (перемикач «Коди доступу для гостей — і для інших облікових записів»). Поділитися простором з конкретною людиною можна вже зараз — запрошенням або приватним посиланням.','Gastcodes staan voor uw account niet aan: een code opent het bekijken van uw gegevens zonder aanmelding, daarom zet de site-eigenaar deze functie aan (schakelaar «Gastcodes — ook voor andere accounts»). Een werkruimte met een bepaalde persoon delen kan nu al — met een uitnodiging of een privélink.')}</p>
      <div className='access-plane-actions'><a className='secondary' href='/sharing' data-naar-delen><Users/>{tr(lang,'До «Доступу до простору»','Naar «Toegang tot werkruimte»')}</a></div></div>
  </section>;
  const maken=async()=>{
    if(!nieuw)return;
    setBezig('maken');setFout('');
    try{
      const r=(await api.post('/api/owner/access/toegangscodes/maken',{...context,naam:nieuw.naam,notitie:nieuw.notitie,scopes:nieuw.scopes,verloop:verloopVoorServer(nieuw.verloop),eenmalig:nieuw.gebruik==='eenmalig',maxGebruik:nieuw.gebruik==='herbruikbaar'&&nieuw.max?Number(nieuw.max):null})).data as {code:string;link:string;item:Code};
      setGetoond({code:r.code,link:r.link,naam:r.item.naam});setNieuw(null);await notities.laden();await laden();
    }catch(c){setFout(foutTekst(lang,foutCode(c)));}
    finally{setBezig('');}
  };
  const kopieer=async(t:string,wat:string)=>{try{await navigator.clipboard.writeText(t);setMelding(wat);}catch{setMelding(tr(lang,'Не вдалося скопіювати — виділіть і скопіюйте вручну.','Kopiëren mislukt — selecteer en kopieer handmatig.'));}};
  const delen=async()=>{if(!getoond)return;try{await navigator.share({title:getoond.naam,text:tr(lang,`Код доступу: ${getoond.code}`,`Toegangscode: ${getoond.code}`),url:getoond.link});}catch{/* geannuleerd */}};
  const kanMaken=!!nieuw&&nieuw.naam.trim().length>0&&nieuw.scopes.length>0&&(nieuw.gebruik==='eenmalig'||!nieuw.max||(/^\d+$/.test(nieuw.max)&&Number(nieuw.max)>=1&&Number(nieuw.max)<=1000));
  return <section className='access-plane-section' id='toegangscodes' data-access-section='toegangscodes'>
    <header className='access-plane-section-head'><h2>{tr(lang,'Коди доступу для інших','Toegangscodes voor anderen')}</h2>
      <InfoTip label={tr(lang,'Про коди доступу','Over toegangscodes')}><p>{tr(lang,'Дайте іншій людині обмежений доступ лише для перегляду. Вона вводить код на id.tarasevych.com/toegang і отримує окрему гостьову сесію — не ваш обліковий запис. Код показується один раз; ви бачите кожне використання й можете будь-коли відкликати.','Geef iemand anders beperkte toegang, alleen om te bekijken. Die persoon voert de code in op id.tarasevych.com/toegang en krijgt een aparte gastsessie — niet uw account. De code wordt één keer getoond; u ziet elk gebruik en kunt altijd intrekken.')}</p></InfoTip></header>
    <div className='access-plane-box'>
      {fout&&<p className='access-plane-warn' role='alert'>{fout}</p>}
      {melding&&<p className='access-plane-notice' role='status'>{melding}</p>}
      {getoond&&<div className='access-plane-subrow toegangscode-getoond' data-code-getoond {...verborgenVoorAi}>
        <strong>{tr(lang,`Код для «${getoond.naam}» — показано лише один раз`,`Code voor «${getoond.naam}» — wordt maar één keer getoond`)}</strong>
        <div className='toegangscode-getoond-inhoud'>
          <Qr tekst={getoond.link} label={tr(lang,'QR-код із посиланням','QR-code met de link')}/>
          <div>
            <code className='access-plane-mono toegangscode-code' data-code>{getoond.code}</code>
            <small>{tr(lang,'Людина відкриває посилання або вводить код на id.tarasevych.com/toegang. Ми зберігаємо лише відбиток коду — пізніше його не показати.','De persoon opent de link of voert de code in op id.tarasevych.com/toegang. We bewaren alleen een vingerafdruk van de code — later tonen kan niet.')}</small>
            <div className='access-plane-actions'>
              <button type='button' onClick={()=>void kopieer(getoond.code,tr(lang,'Код скопійовано.','Code gekopieerd.'))}><Copy/>{tr(lang,'Копіювати код','Code kopiëren')}</button>
              <IcoonActieKnop icoon={<Link2 size={15}/>} className='secondary' label={tr(lang,'Копіювати посилання','Link kopiëren')} onClick={()=>void kopieer(getoond.link,tr(lang,'Посилання скопійовано.','Link gekopieerd.'))}/>
              {typeof navigator.share==='function'&&<IcoonActieKnop icoon={<Share2 size={15}/>} className='secondary' label={tr(lang,'Поділитися','Delen')} onClick={()=>void delen()}/>}
              <IcoonActieKnop icoon={<Check size={15}/>} className='secondary' label={tr(lang,'Готово','Klaar')} onClick={()=>{setGetoond(null);setMelding('');}}/>
            </div>
          </div>
        </div>
      </div>}
      {!nieuw&&!getoond&&<div className='access-plane-row'>
        <Ticket className='access-plane-row-icon'/>
        <div className='access-plane-row-main'><span className='access-plane-row-title'><strong>{tr(lang,'Обмежений доступ для іншої людини','Beperkte toegang voor iemand anders')}</strong></span>
          <small>{tr(lang,'Лише перегляд вибраних розділів. Ніколи: способи входу, ключі, права, адміністрування, маркери доступу, оновлення сервера, видалення чи експорт.','Alleen bekijken van gekozen onderdelen. Nooit: aanmeldmethoden, sleutels, rechten, beheer, tokens, serverupdates, verwijderen of exporteren.')}</small></div>
        <div className='access-plane-row-actions'><button type='button' disabled={!data} onClick={()=>{setFout('');handmatig.current=[];setNieuw({naam:'',notitie:'',scopes:[],verloop:{soort:'preset',preset:'7d'},gebruik:'herbruikbaar',max:''});}}><Plus/>{tr(lang,'Створити код доступу','Toegangscode maken')}</button></div>
      </div>}
      {nieuw&&data&&<form className='access-plane-subrow toegangscode-form' data-code-form onSubmit={e=>{e.preventDefault();void maken();}}>
        <label htmlFor='toegangscode-naam'>{tr(lang,'Назва','Naam')}</label>
        <input id='toegangscode-naam' type='text' autoFocus maxLength={80} value={nieuw.naam} placeholder={tr(lang,'Наприклад: Для Олени','Bijvoorbeeld: Voor Olena')} onChange={e=>setNieuw({...nieuw,naam:e.target.value})}/>
        <label htmlFor='toegangscode-notitie'>{tr(lang,'Приватна нотатка (бачите лише ви)','Privénotitie (alleen u ziet dit)')}</label>
        <textarea id='toegangscode-notitie' data-concept='toegangscode-notitie' rows={2} maxLength={500} value={nieuw.notitie} onChange={e=>setNieuw({...nieuw,notitie:e.target.value})}/>
        <fieldset className='toegangscode-scopes-kiezer'><legend>{tr(lang,'Що людина зможе переглядати','Wat de persoon mag bekijken')}</legend>
          {/* IDENTITEIT-015: «Усі дозволені» позначає весь перелік сервера (лише перегляд); «Лише вибрані» лишає ручний вибір. */}
          <div className='toegangscode-scope-modus' role='radiogroup' aria-label={tr(lang,'Обсяг перегляду','Omvang van het bekijken')}>
            <label className='toegangscode-keuze'><input type='radio' name='scope-modus' data-scope-modus='alle' checked={data.scopes.length>0&&data.scopes.every(s=>nieuw.scopes.includes(s.id))} onChange={()=>setNieuw({...nieuw,scopes:data.scopes.map(s=>s.id)})}/><span>{tr(lang,'Усі дозволені розділи','Alle toegestane onderdelen')}</span></label>
            <label className='toegangscode-keuze'><input type='radio' name='scope-modus' data-scope-modus='gekozen' checked={!(data.scopes.length>0&&data.scopes.every(s=>nieuw.scopes.includes(s.id)))} onChange={()=>{const terug=handmatig.current.filter(id=>data.scopes.some(s=>s.id===id));setNieuw({...nieuw,scopes:terug.length<data.scopes.length?terug:[]});}}/><span>{tr(lang,'Лише вибрані','Alleen gekozen')}</span></label>
            <small className='access-plane-hint-line'>{tr(lang,'«Усі» — це лише перелік нижче, тільки перегляд; заборонене гостю не відкривається ніколи.','«Alle» is alleen de lijst hieronder, alleen bekijken; wat verboden is voor een gast, opent nooit.')}</small>
          </div>
          {data.scopes.map(s=><label key={s.id} className='toegangscode-scope'><input type='checkbox' data-scope={s.id} checked={nieuw.scopes.includes(s.id)} onChange={e=>{const scopes=e.target.checked?[...nieuw.scopes,s.id]:nieuw.scopes.filter(x=>x!==s.id);handmatig.current=scopes;setNieuw({...nieuw,scopes});}}/><span>{tr(lang,s.uk,s.nl)}</span></label>)}
          <small className='toegangscode-nooit'><strong>{tr(lang,'Ніколи не доступно гостю:','Nooit beschikbaar voor een gast:')}</strong> {data.nooit.map(n=>tr(lang,n.uk,n.nl)).join(' · ')}</small>
        </fieldset>
        <fieldset><legend>{tr(lang,'Строк дії','Geldigheid')}</legend><VerloopKiezer lang={lang} waarde={nieuw.verloop} zet={v=>setNieuw({...nieuw,verloop:v})} presets={data.presets}/></fieldset>
        <fieldset className='toegangscode-gebruik'><legend>{tr(lang,'Використання','Gebruik')}</legend>
          <label className='toegangscode-keuze'><input type='radio' name='gebruik' checked={nieuw.gebruik==='eenmalig'} onChange={()=>setNieuw({...nieuw,gebruik:'eenmalig'})}/><span>{tr(lang,'Одноразовий','Eenmalig')}</span></label>
          <label className='toegangscode-keuze'><input type='radio' name='gebruik' checked={nieuw.gebruik==='herbruikbaar'} onChange={()=>setNieuw({...nieuw,gebruik:'herbruikbaar'})}/><span>{tr(lang,'Багаторазовий до закінчення строку','Herbruikbaar tot het verloopt')}</span></label>
          {nieuw.gebruik==='herbruikbaar'&&<label className='toegangscode-max'>{tr(lang,'Не більше ніж (необов’язково):','Maximaal (optioneel):')}<input type='number' min={1} max={1000} inputMode='numeric' value={nieuw.max} onChange={e=>setNieuw({...nieuw,max:e.target.value})}/>{tr(lang,'разів','keer')}</label>}
        </fieldset>
        <small className='access-plane-hint-line'>{tr(lang,'Далі потрібне підтвердження ключем доступу, кодом із застосунку або кодом відновлення.','Daarna is bevestiging met passkey, app-code of herstelcode nodig.')}</small>
        <div className='access-plane-actions'>
          <button type='submit' disabled={!!bezig||!kanMaken}><KeyRound/>{bezig==='maken'?tr(lang,'Створення…','Bezig…'):tr(lang,'Створити код','Code maken')}</button>
          <IcoonActieKnop icoon={<X size={15}/>} className='secondary' label={tr(lang,'Скасувати','Annuleren')} onClick={()=>setNieuw(null)}/>
        </div>
      </form>}
      {data?.codes.map(c=><CodeRij key={c.id} lang={lang} c={c} scopes={data.scopes} presets={data.presets} context={context} notities={notities} onChange={()=>laden()}/>)}
      {data&&!data.codes.length&&!nieuw&&!getoond&&<p className='access-plane-hint-line'>{tr(lang,'Ще немає кодів доступу.','Nog geen toegangscodes.')}</p>}
    </div>
  </section>;
}

function CodeRij({lang,c,scopes,presets,context,notities,onChange}:{lang:Lang;c:Code;scopes:Scope[];presets:string[];context:Record<string,unknown>;notities:ReturnType<typeof useNotities>;onChange:()=>Promise<void>}){
  const[modus,setModus]=useState<''|'intrekken'|'verloop'>('');
  const[reden,setReden]=useState('');
  const[verloop,setVerloop]=useState<Verloop>({soort:'preset',preset:'1d'});
  const[open,setOpen]=useState(false);
  const[bezig,setBezig]=useState(false);
  const[fout,setFout]=useState('');
  const st=STATUS[c.status];
  const actieveSessies=c.sessies.filter(s=>s.actief).length;
  const doe=async(pad:string,body:Record<string,unknown>)=>{setBezig(true);setFout('');try{await api.post(pad,{...context,...body});setModus('');setReden('');await onChange();}catch(e){setFout(foutTekst(lang,foutCode(e)));}finally{setBezig(false);}};
  const huidig=c.verlooptOp?new Date(c.verlooptOp).getTime():null;
  const nieuwMs=verloop.soort==='nooit'?null:verloop.soort==='preset'?Date.now()+({'1u':3600e3,'1d':86400e3,'7d':7*86400e3,'30d':30*86400e3}[verloop.preset]||0):new Date(verloop.tot).getTime();
  const verlenging=huidig!==null&&(nieuwMs===null||nieuwMs>huidig);
  return <div className='access-plane-row toegangscode-rij' data-toegangscode={c.id} data-status={c.status}>
    <Ticket className='access-plane-row-icon'/>
    <div className='access-plane-row-main'>
      <span className='access-plane-row-title'><strong>{c.naam}</strong><span className={`access-plane-badge tone-${st[2]}`} data-code-status>{tr(lang,st[0],st[1])}</span>
        <small className='access-plane-mono'>••••-{c.codeHint}</small></span>
      <span className='toegangscode-scope-rij'>{c.scopes.map(s=><span key={s} className='toegangscode-scope-pil'>{scopeTekst(lang,scopes,s)}</span>)}</span>
      <small data-code-info><Clock aria-hidden='true'/>{c.verlooptOp?tr(lang,`Діє до ${tijdTekst(lang,c.verlooptOp)}`,`Geldig tot ${tijdTekst(lang,c.verlooptOp)}`):tr(lang,'Безстроково','Onbeperkt')}
        {' · '}{c.eenmalig?tr(lang,'одноразовий','eenmalig'):tr(lang,'багаторазовий','herbruikbaar')}{' · '}{tr(lang,'використано ','gebruikt ')}{gebruikTekst(lang,c)}
        {actieveSessies>0&&<> · <Users aria-hidden='true'/>{tr(lang,`активних гостьових сесій: ${actieveSessies}`,`actieve gastsessies: ${actieveSessies}`)}</>}</small>
      {c.laatstGebruiktOp&&<small data-code-laatst>{tr(lang,'Останнє використання: ','Laatst gebruikt: ')}{tijdTekst(lang,c.laatstGebruiktOp)} · {apparaatTekst(lang,c.laatstApparaat)}{c.laatstIpKort?` · IP #${c.laatstIpKort}`:''}</small>}
      {c.ingetrokkenOp&&<small className='access-plane-warn'>{tr(lang,'Відкликано ','Ingetrokken op ')}{tijdTekst(lang,c.ingetrokkenOp)}{c.ingetrokkenDoor?` · ${c.ingetrokkenDoor}`:''}{c.ingetrokkenReden?` — ${c.ingetrokkenReden}`:''}</small>}
      <NotitieVeld lang={lang} soort='toegangscode' sleutel={c.id} notities={notities}/>
      {modus==='intrekken'&&<div className='access-plane-confirm' role='group' data-bevestig='code-intrekken'>
        <span>{tr(lang,`Відкликати «${c.naam}»? Усі гостьові сесії з цим кодом завершаться одразу.`,`«${c.naam}» intrekken? Alle gastsessies met deze code eindigen meteen.`)}</span>
        <RedenVeld lang={lang} id={`reden-code-${c.id}`} waarde={reden} zet={setReden} disabled={bezig}/>
        <div className='access-plane-actions'>
          <button type='button' className='danger' disabled={bezig||!redenOk(reden)} onClick={()=>void doe('/api/owner/access/toegangscodes/intrekken',{id:c.id,reden})}><X/>{tr(lang,'Відкликати код','Code intrekken')}</button>
          <IcoonActieKnop icoon={<X size={15}/>} className='secondary' label={tr(lang,'Скасувати','Annuleren')} onClick={()=>setModus('')}/>
        </div>
      </div>}
      {modus==='verloop'&&<div className='access-plane-confirm' role='group' data-bevestig='code-verloop'>
        <VerloopKiezer lang={lang} waarde={verloop} zet={setVerloop} presets={presets} groep={`verloop-${c.id}`}/>
        <small className='access-plane-hint-line'>{verlenging?tr(lang,'Це продовження: потрібне підтвердження ключем доступу, кодом із застосунку або кодом відновлення.','Dit is een verlenging: bevestiging met passkey, app-code of herstelcode is nodig.'):tr(lang,'Скоротити строк можна без додаткового підтвердження; активні гостьові сесії теж скоротяться.','Inkorten kan zonder extra bevestiging; actieve gastsessies worden ook korter.')}</small>
        <div className='access-plane-actions'>
          <button type='button' disabled={bezig} onClick={()=>void doe('/api/owner/access/toegangscodes/wijzigen',{id:c.id,verloop:verloopVoorServer(verloop)})}><Check/>{tr(lang,'Зберегти строк','Geldigheid opslaan')}</button>
          <IcoonActieKnop icoon={<X size={15}/>} className='secondary' label={tr(lang,'Скасувати','Annuleren')} onClick={()=>setModus('')}/>
        </div>
      </div>}
      {fout&&<small className='toegang-fout' role='alert'>{fout}</small>}
      {c.geschiedenis.length>0&&<div className='toegang-geschiedenis' data-code-geschiedenis={c.id}>
        <button type='button' className='toegang-uitklap' aria-expanded={open} onClick={()=>setOpen(!open)}><History aria-hidden='true'/><span>{tr(lang,`Історія (${c.geschiedenis.length})`,`Geschiedenis (${c.geschiedenis.length})`)}</span><ChevronDown className='toegang-chevron' aria-hidden='true'/></button>
        {open&&<ol className='toegang-geschiedenis-lijst'>{c.geschiedenis.map((g,i)=>{const t=LOG[g.soort];const d=g.detail||{};return <li key={`${g.op}-${i}`} data-soort={g.soort==='ingetrokken'||g.soort==='geweigerd'?`code-${g.soort}`:g.soort}>
          <strong>{t?tr(lang,t[0],t[1]):g.soort}</strong>
          {g.soort==='actie'&&typeof d.scope==='string'?<span>: {scopeTekst(lang,scopes,d.scope)}</span>:null}
          {g.soort==='geweigerd'?<span>: {typeof d.wat==='string'?d.wat:typeof d.reden==='string'?d.reden:''}</span>:null}
          {g.soort==='ingetrokken'&&typeof d.reden==='string'?<span> — {d.reden}</span>:null}
          {g.soort==='gewijzigd'?<span>: {d.naar?tijdTekst(lang,String(d.naar)):tr(lang,'безстроково','onbeperkt')}</span>:null}
          <small>{tijdTekst(lang,g.op)} · {apparaatTekst(lang,g.apparaat)}{g.ipKort?` · IP #${g.ipKort}`:''}{g.sessie?` · ${tr(lang,'сесія','sessie')} ${g.sessie}…`:''}</small>
        </li>;})}</ol>}
      </div>}
    </div>
    {/* ID-05: een verlopen code heeft geen acties meer (niets te verlengen of in te trekken); alleen actief/gebruikt. */}
    {c.status==='verlopen'&&!modus&&<p className='access-plane-hint-line' data-code-verlopen={c.id}>{tr(lang,'Строк минув — код більше не діє. Створіть новий код, якщо доступ ще потрібен.','Verlopen — de code werkt niet meer. Maak een nieuwe code als toegang nog nodig is.')}</p>}
    {c.status!=='ingetrokken'&&c.status!=='verlopen'&&!modus&&<div className='access-plane-row-actions'>
      <IcoonActieKnop icoon={<Clock size={15}/>} className='secondary' disabled={bezig} label={tr(lang,'Змінити строк','Geldigheid wijzigen')} onClick={()=>{setFout('');setModus('verloop');}}/>
      <IcoonActieKnop icoon={<X size={15}/>} toon='primair-fout' className='secondary' disabled={bezig} label={tr(lang,'Відкликати','Intrekken')} onClick={()=>{setFout('');setReden('');setModus('intrekken');}}/>
    </div>}
  </div>;
}
